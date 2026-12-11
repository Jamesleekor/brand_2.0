-- B.R.A.N.D 2.0 — 스페셜 보스 전용 패턴 (엘리제아 전투 B) (2026-12-11)
-- 새 패턴 4종: 달빛 왈츠(WALTZ) · 유혹의 거래(TEMPT) · 환상의 장미(DECOY) · 장미의 만찬(FEAST)
--
-- 저장 방식 (기존 구조를 바꾸지 않는다)
--   · 패턴 종류 목록(CHECK)은 그대로 두고, 기존 종류 'REFLECT' 칸에 config.special_kind 를 적어 둔다.
--   · special_kind 가 있는 패턴은 기존 반사 계산을 타지 않는다.
--       - 시작할 때: 전용 상태(state)를 만든다
--       - 진행 중:   일반 터치 공격을 받지 않는다 (학생은 전용 화면으로 참여)
--       - 끝날 때:   전용 정산(raid_special_pattern_resolve)을 한다
--   · 학생·중계 화면에는 pattern_type 대신 special_kind(WALTZ 등)를 보낸다. 학생에게는 정답 정보를 보내지 않는다.
-- 그 밖의 레이드·패턴 동작은 바뀌지 않는다. 여러 번 실행해도 안전하다.

DO $guard$
BEGIN
  IF to_regprocedure('public.raid_special_timeout(bigint)') IS NULL THEN
    RAISE EXCEPTION '스페셜 보스 규칙(20261208_01) SQL이 먼저 적용되어 있어야 합니다.';
  END IF;
END
$guard$;

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261211_raid_special_patterns', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_advance_patterns(bigint)'::regprocedure,
                'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
                'public.get_raid_battle_state(bigint)'::regprocedure,
                'public.teacher_get_raid_broadcast_state(bigint)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261211_raid_special_patterns' AND s.signature = p.oid::regprocedure::text);

-- 「타락」은 주문 각인 말고 환상의 장미에서도 생긴다 → 각인 기록 번호 없이도 저장할 수 있게 한다 (기존 기록은 그대로)
ALTER TABLE public.raid_corruptions ALTER COLUMN session_id DROP NOT NULL;

-- 학생 선택·결과 기록 (학생 1명은 패턴 1번에 1번만)
CREATE TABLE IF NOT EXISTS public.raid_special_pattern_entries (
  id bigserial PRIMARY KEY,
  raid_id bigint NOT NULL REFERENCES public.raids(id) ON DELETE CASCADE,
  run_id bigint NOT NULL REFERENCES public.raid_pattern_runs(id) ON DELETE CASCADE,
  participant_id bigint NOT NULL REFERENCES public.raid_participants(id) ON DELETE CASCADE,
  special_kind text NOT NULL CHECK (special_kind IN ('WALTZ','TEMPT','DECOY')),
  choice jsonb NOT NULL DEFAULT '{}'::jsonb,
  boss_damage bigint NOT NULL DEFAULT 0,
  boss_heal bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, participant_id)
);
CREATE INDEX IF NOT EXISTS raid_special_pattern_entries_raid_kind_idx ON public.raid_special_pattern_entries(raid_id, special_kind);
ALTER TABLE public.raid_special_pattern_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raid_special_pattern_entries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.raid_special_pattern_entries_id_seq FROM PUBLIC, anon, authenticated;

-- ── 작은 도우미 ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.raid_special_kind(p_config jsonb)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE WHEN upper(btrim(COALESCE(p_config->>'special_kind',''))) IN ('WALTZ','TEMPT','DECOY','FEAST')
              THEN upper(btrim(p_config->>'special_kind')) ELSE NULL END;
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_num(p jsonb, k text, p_default numeric, p_min numeric, p_max numeric)
 RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT LEAST(p_max, GREATEST(p_min, COALESCE(
    CASE WHEN jsonb_typeof(p->k) = 'number' THEN (p->>k)::numeric
         WHEN jsonb_typeof(p->k) = 'string' AND (p->>k) ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (p->>k)::numeric
         ELSE NULL END, p_default)));
$fn$;

-- 시작할 때 만드는 전용 상태
CREATE OR REPLACE FUNCTION public.raid_special_pattern_init_state(p_raid_id bigint, p_pattern_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_p public.raid_patterns%ROWTYPE; v_kind text; c jsonb; v_measure numeric; v_beats integer;
        v_show numeric; v_shuffle numeric; v_start integer; v_pos integer; v_swaps jsonb := '[]'::jsonb;
        v_count integer; v_a integer; v_b integer; i integer;
BEGIN
  SELECT * INTO v_p FROM public.raid_patterns WHERE id = p_pattern_id AND raid_id = p_raid_id;
  IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;
  v_kind := public.raid_special_kind(v_p.config);
  IF v_kind IS NULL THEN RETURN '{}'::jsonb; END IF;
  c := v_p.config;

  IF v_kind = 'WALTZ' THEN
    v_measure := public.raid_special_num(c, 'measure_seconds', 2, 1.2, 4);
    v_beats := LEAST(GREATEST(1, floor(v_p.duration_seconds / v_measure)::integer),
                     public.raid_special_num(c, 'strong_beats', 10, 1, 30)::integer);
    RETURN jsonb_build_object('special_kind', v_kind,
      'warning_seconds', public.raid_special_num(c, 'warning_seconds', 3, 0, 10),
      'measure_seconds', v_measure, 'strong_beats', v_beats, 'sub_beats', 3,
      'perfect_window', public.raid_special_num(c, 'perfect_window', 0.15, 0.05, 0.5),
      'good_window', public.raid_special_num(c, 'good_window', 0.30, 0.1, 0.6),
      'perfect_multiplier', public.raid_special_num(c, 'perfect_multiplier', 10, 0, 50),
      'good_multiplier', public.raid_special_num(c, 'good_multiplier', 5, 0, 50),
      'offbeat_heal_ratio', public.raid_special_num(c, 'offbeat_heal_ratio', 0.01, 0, 0.05),
      'offbeat_cap', public.raid_special_num(c, 'offbeat_cap', 3, 0, 20)::integer);
  ELSIF v_kind = 'TEMPT' THEN
    RETURN jsonb_build_object('special_kind', v_kind,
      'warning_seconds', public.raid_special_num(c, 'warning_seconds', 3, 0, 10),
      'heal_ratio', public.raid_special_num(c, 'heal_ratio', 0.01, 0, 0.05),
      'prompt', COALESCE(NULLIF(btrim(c->>'prompt'), ''), '제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요'));
  ELSIF v_kind = 'DECOY' THEN
    v_show := public.raid_special_num(c, 'show_seconds', 1.5, 0.5, 5);
    v_shuffle := public.raid_special_num(c, 'shuffle_seconds', 6, 2, 15);
    v_count := GREATEST(3, round(v_shuffle / 0.75)::integer);
    v_start := floor(random() * 6)::integer;
    v_pos := v_start;
    FOR i IN 1..v_count LOOP
      v_a := floor(random() * 6)::integer;
      v_b := (v_a + 1 + floor(random() * 5)::integer) % 6;
      v_swaps := v_swaps || jsonb_build_array(jsonb_build_array(v_a, v_b));
      IF v_pos = v_a THEN v_pos := v_b; ELSIF v_pos = v_b THEN v_pos := v_a; END IF;
    END LOOP;
    RETURN jsonb_build_object('special_kind', v_kind,
      'warning_seconds', v_show + v_shuffle, 'show_seconds', v_show, 'shuffle_seconds', v_shuffle,
      'slots', 6, 'start_slot', v_start, 'swaps', v_swaps, 'answer_slot', v_pos,
      'damage_ratio', public.raid_special_num(c, 'damage_ratio', 0.01, 0, 0.05),
      'corruption_seconds', public.raid_special_num(c, 'corruption_seconds', 15, 5, 60)::integer);
  ELSE -- FEAST
    RETURN jsonb_build_object('special_kind', v_kind, 'warning_seconds', 0,
      'base_heal_ratio', public.raid_special_num(c, 'base_heal_ratio', 0.03, 0, 0.2),
      'per_corrupted_ratio', public.raid_special_num(c, 'per_corrupted_ratio', 0.005, 0, 0.05));
  END IF;
END;
$fn$;

-- 학생에게 보내는 상태: 환상의 장미 정답·섞는 순서는 빼고 보낸다 (학생은 중계 화면을 보고 고른다)
CREATE OR REPLACE FUNCTION public.raid_special_public_pattern_state(p_config jsonb, p_state jsonb)
 RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE WHEN public.raid_special_kind(p_config) = 'DECOY'
              THEN COALESCE(p_state, '{}'::jsonb) - 'answer_slot' - 'start_slot' - 'swaps'
              ELSE p_state END;
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_my_entry(p_run_id bigint, p_participant_id bigint)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT jsonb_build_object('choice', e.choice, 'boss_damage', e.boss_damage, 'boss_heal', e.boss_heal, 'created_at', e.created_at)
    FROM public.raid_special_pattern_entries e
   WHERE e.run_id = p_run_id AND e.participant_id = p_participant_id;
$fn$;

-- 중계 화면용 실시간 숫자 (이름은 보내지 않는다)
CREATE OR REPLACE FUNCTION public.raid_special_live_counts(p_run_id bigint, p_config jsonb)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE WHEN public.raid_special_kind(p_config) IS NULL THEN NULL ELSE jsonb_build_object(
    'submitted', count(e.id),
    'accepted', count(e.id) FILTER (WHERE (e.choice->>'accept') = 'true'),
    'perfect', COALESCE(sum(NULLIF(e.choice->>'perfect','')::integer), 0),
    'good', COALESCE(sum(NULLIF(e.choice->>'good','')::integer), 0),
    'offbeat', COALESCE(sum(NULLIF(e.choice->>'offbeat','')::integer), 0),
    'boss_damage', COALESCE(sum(e.boss_damage), 0),
    'boss_heal', COALESCE(sum(e.boss_heal), 0)) END
    FROM public.raid_special_pattern_entries e
   WHERE e.run_id = p_run_id;
$fn$;

-- 방금 끝난 전용 패턴 결과 (20초 동안). 학생에게는 자기 기록도 함께
CREATE OR REPLACE FUNCTION public.raid_special_last_result(p_raid_id bigint, p_participant_id bigint)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT jsonb_build_object('run_id', pr.id, 'special_kind', public.raid_special_kind(p.config), 'name', p.name,
           'status', pr.status, 'result', pr.result - 'tempt_participant_ids', 'resolved_at', pr.resolved_at,
           'my_entry', CASE WHEN p_participant_id IS NULL THEN NULL ELSE public.raid_special_my_entry(pr.id, p_participant_id) END)
    FROM public.raid_pattern_runs pr JOIN public.raid_patterns p ON p.id = pr.pattern_id
   WHERE pr.raid_id = p_raid_id AND pr.status IN ('SUCCESS','FAILED','EXPIRED')
     AND pr.resolved_at > clock_timestamp() - interval '20 seconds'
     AND public.raid_special_kind(p.config) IS NOT NULL
   ORDER BY pr.resolved_at DESC, pr.id DESC
   LIMIT 1;
$fn$;

-- 보스 피해: 매혹의 가호(단계별)와 최소 체력을 지킨다. 넣은 피해는 그 학생의 누적 피해에 더한다
CREATE OR REPLACE FUNCTION public.raid_special_boss_damage(p_raid_id bigint, p_amount bigint, p_participant_id bigint)
 RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_cfg jsonb; v_ward numeric := 0; v_floor bigint := 1; v_damage bigint;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN 0; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN 0; END IF;
  v_cfg := public.raid_special_config(v_raid.metadata);
  IF COALESCE((v_cfg->>'enabled')::boolean, false) THEN
    v_ward := COALESCE((v_cfg->'phase_wards'->>(public.raid_special_stage(v_cfg, v_raid.current_hp, v_raid.max_hp, NULL)::text))::numeric, 0);
    v_floor := public.raid_special_floor_hp(v_raid.max_hp, v_cfg);
  END IF;
  v_damage := GREATEST(0::bigint, ROUND(p_amount::numeric * (1 - LEAST(0.95, GREATEST(0, v_ward))))::bigint);
  v_damage := LEAST(v_damage, GREATEST(0::bigint, v_raid.current_hp - v_floor));
  IF v_damage <= 0 THEN RETURN 0; END IF;
  UPDATE public.raids SET current_hp = current_hp - v_damage, updated_at = now() WHERE id = p_raid_id;
  IF p_participant_id IS NOT NULL THEN
    UPDATE public.raid_participants SET total_damage = total_damage + v_damage, updated_at = now()
     WHERE id = p_participant_id AND raid_id = p_raid_id;
  END IF;
  RETURN v_damage;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_boss_heal(p_raid_id bigint, p_amount bigint)
 RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_heal bigint;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN 0; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN 0; END IF;
  v_heal := LEAST(p_amount, GREATEST(0::bigint, v_raid.max_hp - v_raid.current_hp));
  IF v_heal <= 0 THEN RETURN 0; END IF;
  UPDATE public.raids SET current_hp = current_hp + v_heal, updated_at = now() WHERE id = p_raid_id;
  RETURN v_heal;
END;
$fn$;

-- 끝날 때 정산
CREATE OR REPLACE FUNCTION public.raid_special_pattern_resolve(p_run_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_run public.raid_pattern_runs%ROWTYPE; v_p public.raid_patterns%ROWTYPE; v_raid public.raids%ROWTYPE;
        v_kind text; s jsonb; v_now timestamptz := clock_timestamp(); v_status text := 'EXPIRED'; v_result jsonb := '{}'::jsonb;
        v_n integer := 0; v_hits integer := 0; v_off integer := 0; v_damage bigint := 0; v_heal bigint := 0;
        v_accepters integer := 0; v_ids bigint[]; v_correct integer := 0; v_active integer := 0; v_corrupted integer := 0;
        v_per bigint; v_one bigint; e record;
BEGIN
  SELECT * INTO v_run FROM public.raid_pattern_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'ACTIVE' THEN RETURN NULL; END IF;
  SELECT * INTO v_p FROM public.raid_patterns WHERE id = v_run.pattern_id;
  v_kind := public.raid_special_kind(v_p.config);
  IF v_kind IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = v_run.raid_id;
  s := COALESCE(v_run.state, '{}'::jsonb);

  IF v_kind = 'WALTZ' THEN
    SELECT count(*), COALESCE(sum(COALESCE(NULLIF(choice->>'perfect','')::integer,0) + COALESCE(NULLIF(choice->>'good','')::integer,0)),0),
           COALESCE(sum(COALESCE(NULLIF(choice->>'offbeat','')::integer,0)),0), COALESCE(sum(boss_damage),0), COALESCE(sum(boss_heal),0)
      INTO v_n, v_hits, v_off, v_damage, v_heal
      FROM public.raid_special_pattern_entries WHERE run_id = v_run.id;
    v_status := CASE WHEN v_n > 0 AND v_damage >= v_heal THEN 'SUCCESS' ELSE 'FAILED' END;
    v_result := jsonb_build_object('participants', v_n, 'hits', v_hits, 'offbeat', v_off);

  ELSIF v_kind = 'TEMPT' THEN
    SELECT count(*), array_agg(participant_id ORDER BY participant_id) INTO v_accepters, v_ids
      FROM public.raid_special_pattern_entries WHERE run_id = v_run.id AND (choice->>'accept') = 'true';
    SELECT count(*) INTO v_n FROM public.raid_special_pattern_entries WHERE run_id = v_run.id;
    IF v_accepters > 0 THEN
      v_per := ROUND(v_raid.max_hp::numeric * public.raid_special_num(s, 'heal_ratio', 0.01, 0, 0.05))::bigint;
      v_heal := public.raid_special_boss_heal(v_run.raid_id, v_per * v_accepters);
      UPDATE public.raid_special_pattern_entries
         SET boss_heal = CASE WHEN v_accepters > 0 THEN v_heal / v_accepters ELSE 0 END
       WHERE run_id = v_run.id AND (choice->>'accept') = 'true';
    END IF;
    v_status := CASE WHEN v_accepters = 0 THEN 'SUCCESS' ELSE 'FAILED' END;
    v_result := jsonb_build_object('participants', v_n, 'accepted', v_accepters, 'refused', v_n - v_accepters,
                                   'tempt_participant_ids', COALESCE(to_jsonb(v_ids), '[]'::jsonb));

  ELSIF v_kind = 'DECOY' THEN
    v_one := ROUND(v_raid.max_hp::numeric * public.raid_special_num(s, 'damage_ratio', 0.01, 0, 0.05))::bigint;
    FOR e IN SELECT id, participant_id FROM public.raid_special_pattern_entries
              WHERE run_id = v_run.id AND (choice->>'slot') = (s->>'answer_slot') ORDER BY created_at, id LOOP
      v_per := public.raid_special_boss_damage(v_run.raid_id, v_one, e.participant_id);
      UPDATE public.raid_special_pattern_entries SET boss_damage = v_per WHERE id = e.id;
      v_damage := v_damage + v_per; v_correct := v_correct + 1;
    END LOOP;
    -- 지금 전투에 함께하는 학생(최근 공격했거나 이번에 고른 학생) 중 틀렸거나 고르지 않은 학생 → 타락
    WITH active AS (
      SELECT rp.id FROM public.raid_participants rp
       WHERE rp.raid_id = v_run.raid_id
         AND (rp.last_attack_at >= v_run.started_at - interval '90 seconds'
              OR EXISTS (SELECT 1 FROM public.raid_special_pattern_entries x WHERE x.run_id = v_run.id AND x.participant_id = rp.id))
    ), losers AS (
      SELECT a.id FROM active a
       WHERE NOT EXISTS (SELECT 1 FROM public.raid_special_pattern_entries x
                          WHERE x.run_id = v_run.id AND x.participant_id = a.id AND (x.choice->>'slot') = (s->>'answer_slot'))
         AND NOT public.raid_corruption_active(v_run.raid_id, a.id)
    ), ins AS (
      INSERT INTO public.raid_corruptions(raid_id, session_id, participant_id, starts_at, until)
      SELECT v_run.raid_id, NULL, l.id, v_now, v_now + make_interval(secs => public.raid_special_num(s, 'corruption_seconds', 15, 5, 60)::double precision)
        FROM losers l
      RETURNING 1
    )
    SELECT (SELECT count(*) FROM active), (SELECT count(*) FROM ins) INTO v_active, v_corrupted;
    v_status := CASE WHEN v_correct > 0 AND v_correct * 2 >= GREATEST(1, v_active) THEN 'SUCCESS' ELSE 'FAILED' END;
    v_result := jsonb_build_object('participants', v_active, 'correct', v_correct, 'corrupted', v_corrupted,
                                   'answer_slot', (s->>'answer_slot')::integer);

  ELSE -- FEAST
    SELECT count(DISTINCT c.participant_id) INTO v_corrupted FROM public.raid_corruptions c
     WHERE c.raid_id = v_run.raid_id AND c.starts_at <= v_now AND c.until > v_now;
    v_heal := public.raid_special_boss_heal(v_run.raid_id,
      ROUND(v_raid.max_hp::numeric * (public.raid_special_num(s, 'base_heal_ratio', 0.03, 0, 0.2)
                                      + public.raid_special_num(s, 'per_corrupted_ratio', 0.005, 0, 0.05) * v_corrupted))::bigint);
    v_status := 'EXPIRED';
    v_result := jsonb_build_object('corrupted', v_corrupted);
  END IF;

  v_result := v_result || jsonb_build_object('special_kind', v_kind, 'reason', 'SPECIAL_RESOLVED',
                                             'boss_damage', v_damage, 'boss_heal', v_heal,
                                             'boss_damage_ratio', CASE WHEN v_raid.max_hp > 0 THEN v_damage::numeric / v_raid.max_hp ELSE 0 END,
                                             'boss_heal_ratio', CASE WHEN v_raid.max_hp > 0 THEN v_heal::numeric / v_raid.max_hp ELSE 0 END);
  UPDATE public.raid_pattern_runs SET status = v_status, result = v_result, resolved_at = v_now WHERE id = v_run.id;
  UPDATE public.raid_combat_states SET active_pattern_run_id = NULL, updated_at = now()
   WHERE raid_id = v_run.raid_id AND active_pattern_run_id = v_run.id;
  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (v_run.raid_id, 'SPECIAL_PATTERN_RESOLVED', GREATEST(v_damage, v_heal),
          jsonb_build_object('pattern_id', v_p.id, 'pattern_run_id', v_run.id, 'pattern_name', v_p.name, 'status', v_status)
          || (v_result - 'tempt_participant_ids'));
  RETURN v_result - 'tempt_participant_ids';
END;
$fn$;

-- 학생 참여 공통 확인: 실행 중인 전용 패턴과 그 학생
CREATE OR REPLACE FUNCTION public.raid_special_entry_context(p_raid_id bigint, p_run_id bigint, p_kind text, p_grace_seconds numeric)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_student integer; v_part public.raid_participants%ROWTYPE; v_raid public.raids%ROWTYPE;
        v_run public.raid_pattern_runs%ROWTYPE; v_p public.raid_patterns%ROWTYPE; v_now timestamptz := clock_timestamp(); v_open timestamptz;
BEGIN
  v_student := public.raid_current_student_for_raid(p_raid_id);
  SELECT * INTO v_part FROM public.raid_participants WHERE raid_id = p_raid_id AND student_id = v_student;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid participant snapshot not found' USING ERRCODE = 'P0202'; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF v_raid.status <> 'ACTIVE' THEN RETURN jsonb_build_object('ok', false, 'reason', 'RAID_NOT_ACTIVE'); END IF;
  IF public.raid_inscription_is_active(p_raid_id) OR public.raid_clash_is_frozen(p_raid_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'FROZEN');
  END IF;
  SELECT * INTO v_run FROM public.raid_pattern_runs WHERE id = p_run_id AND raid_id = p_raid_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'RUN_NOT_FOUND'); END IF;
  SELECT * INTO v_p FROM public.raid_patterns WHERE id = v_run.pattern_id;
  IF public.raid_special_kind(v_p.config) IS DISTINCT FROM p_kind THEN RETURN jsonb_build_object('ok', false, 'reason', 'WRONG_PATTERN'); END IF;
  v_open := v_run.started_at + make_interval(secs => GREATEST(0, COALESCE(NULLIF(v_run.state->>'warning_seconds','')::numeric, 0) - 0.5)::double precision);
  IF v_now < v_open THEN RETURN jsonb_build_object('ok', false, 'reason', 'NOT_OPEN'); END IF;
  IF v_run.status = 'ACTIVE' THEN
    IF v_now > v_run.ends_at + make_interval(secs => p_grace_seconds::double precision) THEN RETURN jsonb_build_object('ok', false, 'reason', 'CLOSED'); END IF;
  ELSIF p_grace_seconds <= 0 OR v_now > v_run.ends_at + make_interval(secs => p_grace_seconds::double precision) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'CLOSED');
  END IF;
  IF EXISTS (SELECT 1 FROM public.raid_special_pattern_entries WHERE run_id = p_run_id AND participant_id = v_part.id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY', 'entry', public.raid_special_my_entry(p_run_id, v_part.id));
  END IF;
  RETURN jsonb_build_object('ok', true, 'participant_id', v_part.id, 'state', v_run.state,
    'base_damage', GREATEST(1::numeric, v_part.snapshot_raid_power::numeric * (COALESCE(v_part.snapshot_element_multiplier_bp, 10000)::numeric / 10000.0) * v_raid.damage_coefficient),
    'max_hp', v_raid.max_hp);
END;
$fn$;

-- 달빛 왈츠: 학생 화면이 박자 판정을 마치고 결과를 한 번 보낸다 (서버는 박자 수 안으로 자른다)
CREATE OR REPLACE FUNCTION public.student_submit_raid_waltz(p_raid_id bigint, p_run_id bigint, p_perfect integer, p_good integer, p_offbeat integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE ctx jsonb; s jsonb; v_beats integer; v_perfect integer; v_good integer; v_off integer; v_heal_taps integer;
        v_raw bigint; v_damage bigint; v_heal bigint; v_pid bigint;
BEGIN
  ctx := public.raid_special_entry_context(p_raid_id, p_run_id, 'WALTZ', 3);
  IF NOT (ctx->>'ok')::boolean THEN RETURN ctx; END IF;
  s := ctx->'state'; v_pid := (ctx->>'participant_id')::bigint;
  v_beats := GREATEST(1, COALESCE(NULLIF(s->>'strong_beats','')::integer, 10));
  v_perfect := LEAST(v_beats, GREATEST(0, COALESCE(p_perfect, 0)));
  v_good := LEAST(v_beats - v_perfect, GREATEST(0, COALESCE(p_good, 0)));
  v_off := LEAST(60, GREATEST(0, COALESCE(p_offbeat, 0)));
  v_heal_taps := LEAST(v_off, COALESCE(NULLIF(s->>'offbeat_cap','')::integer, 3));
  v_raw := ROUND((ctx->>'base_damage')::numeric * (v_perfect * COALESCE(NULLIF(s->>'perfect_multiplier','')::numeric, 10)
                                                  + v_good * COALESCE(NULLIF(s->>'good_multiplier','')::numeric, 5)))::bigint;
  v_damage := public.raid_special_boss_damage(p_raid_id, v_raw, v_pid);
  v_heal := public.raid_special_boss_heal(p_raid_id,
              ROUND((ctx->>'max_hp')::numeric * COALESCE(NULLIF(s->>'offbeat_heal_ratio','')::numeric, 0.01) * v_heal_taps)::bigint);
  INSERT INTO public.raid_special_pattern_entries(raid_id, run_id, participant_id, special_kind, choice, boss_damage, boss_heal)
  VALUES (p_raid_id, p_run_id, v_pid, 'WALTZ', jsonb_build_object('perfect', v_perfect, 'good', v_good, 'offbeat', v_off), v_damage, v_heal);
  RETURN jsonb_build_object('ok', true, 'perfect', v_perfect, 'good', v_good, 'offbeat', v_off,
                            'boss_damage', v_damage, 'boss_heal', v_heal, 'raw_damage', v_raw);
END;
$fn$;

-- 유혹의 거래: 받는다 / 거절한다 (한 번만, 고르지 않으면 거절)
CREATE OR REPLACE FUNCTION public.student_choose_raid_tempt(p_raid_id bigint, p_run_id bigint, p_accept boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE ctx jsonb;
BEGIN
  ctx := public.raid_special_entry_context(p_raid_id, p_run_id, 'TEMPT', 0);
  IF NOT (ctx->>'ok')::boolean THEN RETURN ctx; END IF;
  INSERT INTO public.raid_special_pattern_entries(raid_id, run_id, participant_id, special_kind, choice)
  VALUES (p_raid_id, p_run_id, (ctx->>'participant_id')::bigint, 'TEMPT', jsonb_build_object('accept', COALESCE(p_accept, false)));
  RETURN jsonb_build_object('ok', true, 'accept', COALESCE(p_accept, false));
END;
$fn$;

-- 환상의 장미: 6자리 중 하나 (정답 여부는 패턴이 끝날 때 알려 준다)
CREATE OR REPLACE FUNCTION public.student_choose_raid_decoy(p_raid_id bigint, p_run_id bigint, p_slot integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE ctx jsonb;
BEGIN
  IF p_slot IS NULL OR p_slot < 0 OR p_slot > 5 THEN RAISE EXCEPTION 'Invalid slot' USING ERRCODE = 'P0213'; END IF;
  ctx := public.raid_special_entry_context(p_raid_id, p_run_id, 'DECOY', 0);
  IF NOT (ctx->>'ok')::boolean THEN RETURN ctx; END IF;
  INSERT INTO public.raid_special_pattern_entries(raid_id, run_id, participant_id, special_kind, choice)
  VALUES (p_raid_id, p_run_id, (ctx->>'participant_id')::bigint, 'DECOY', jsonb_build_object('slot', p_slot));
  RETURN jsonb_build_object('ok', true, 'slot', p_slot);
END;
$fn$;

-- 교사: 엘리제아 패턴 세트 넣기 (기존 패턴은 지우지 않고 「미사용」으로 바꾼다. 다시 누르면 같은 세트를 고쳐 쓴다)
CREATE OR REPLACE FUNCTION public.teacher_apply_raid_special_pattern_set(p_raid_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_limit numeric; v_scale numeric; v_disabled integer := 0; v_seq integer;
        v_id bigint; v_t numeric; v_prev_end numeric := 0; v_decoy_seq integer; r record; v_out jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid not found' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_raid.classroom_id);
  IF v_raid.status NOT IN ('DRAFT','LOBBY_OPEN') THEN RAISE EXCEPTION 'Combat patterns cannot be edited after battle starts' USING ERRCODE = 'P0215'; END IF;
  IF EXISTS (SELECT 1 FROM public.raid_pattern_runs WHERE raid_id = p_raid_id) THEN
    RAISE EXCEPTION 'Pattern runtime history exists; clone the Raid before editing patterns' USING ERRCODE = 'P0215';
  END IF;
  PERFORM public.raid_seed_v15_defaults(p_raid_id);
  v_limit := COALESCE((public.raid_special_config(v_raid.metadata)->>'time_limit_seconds')::numeric, 600);
  v_scale := v_limit / 600.0;

  UPDATE public.raid_patterns SET is_enabled = false, updated_at = now()
   WHERE raid_id = p_raid_id AND is_enabled AND COALESCE(config->>'set_key','') NOT LIKE 'ELYSIA:%';
  GET DIAGNOSTICS v_disabled = ROW_COUNT;

  FOR r IN SELECT * FROM (VALUES
      (1, 'ELYSIA:WALTZ',  '달빛 왈츠',     'REFLECT', 160, 20::numeric, 3::numeric,   jsonb_build_object('special_kind','WALTZ','warning_seconds',3,'measure_seconds',2,'strong_beats',10)),
      (2, 'ELYSIA:THORN',  '가시 장막', 'ABSORB',  240, 12::numeric, 0::numeric,   jsonb_build_object('heal_ratio',1)),
      (3, 'ELYSIA:TEMPT',  '유혹의 거래',   'REFLECT', 380, 10::numeric, 3::numeric,   jsonb_build_object('special_kind','TEMPT','warning_seconds',3,'heal_ratio',0.01,'prompt','제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요')),
      (4, 'ELYSIA:DECOY',  '환상의 장미',   'REFLECT', 500, 8::numeric,  7.5::numeric, jsonb_build_object('special_kind','DECOY','show_seconds',1.5,'shuffle_seconds',6,'damage_ratio',0.01,'corruption_seconds',15)),
      (5, 'ELYSIA:FEAST',  '장미의 만찬',   'REFLECT', NULL, 5::numeric, 0::numeric,   jsonb_build_object('special_kind','FEAST','base_heal_ratio',0.03,'per_corrupted_ratio',0.005))
    ) AS t(ord, set_key, name, ptype, base_t, dur, warn, cfg) ORDER BY ord
  LOOP
    SELECT id, seq INTO v_id, v_seq FROM public.raid_patterns WHERE raid_id = p_raid_id AND config->>'set_key' = r.set_key ORDER BY id LIMIT 1;
    IF r.base_t IS NOT NULL THEN
      v_t := GREATEST(round(r.base_t * v_scale), CASE WHEN v_prev_end > 0 THEN ceil(v_prev_end + 3) ELSE 15 END);
      v_prev_end := v_t + r.dur + r.warn;
    END IF;
    IF v_id IS NULL THEN
      SELECT COALESCE(max(seq), 0) + 1 INTO v_seq FROM public.raid_patterns WHERE raid_id = p_raid_id;
      INSERT INTO public.raid_patterns(raid_id, seq, name, pattern_type, trigger_kind, trigger_value, duration_seconds, config, is_enabled, updated_at)
      VALUES (p_raid_id, v_seq, r.name, r.ptype,
              CASE WHEN r.base_t IS NULL THEN 'AFTER_PATTERN' ELSE 'TIME_SECONDS' END,
              CASE WHEN r.base_t IS NULL THEN v_decoy_seq ELSE v_t END,
              r.dur, r.cfg || jsonb_build_object('set_key', r.set_key), true, now())
      RETURNING id INTO v_id;
    ELSE
      UPDATE public.raid_patterns
         SET name = r.name, pattern_type = r.ptype,
             trigger_kind = CASE WHEN r.base_t IS NULL THEN 'AFTER_PATTERN' ELSE 'TIME_SECONDS' END,
             trigger_value = CASE WHEN r.base_t IS NULL THEN v_decoy_seq ELSE v_t END,
             duration_seconds = r.dur, config = r.cfg || jsonb_build_object('set_key', r.set_key), is_enabled = true, updated_at = now()
       WHERE id = v_id;
    END IF;
    IF r.set_key = 'ELYSIA:DECOY' THEN v_decoy_seq := v_seq; END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object('seq', v_seq, 'name', r.name,
               'trigger', CASE WHEN r.base_t IS NULL THEN 'AFTER_PATTERN' ELSE 'TIME_SECONDS' END,
               'at_seconds', CASE WHEN r.base_t IS NULL THEN NULL ELSE v_t END, 'duration_seconds', r.dur + r.warn));
  END LOOP;
  PERFORM public.raid_validate_pattern_graph(p_raid_id);
  RETURN jsonb_build_object('installed', jsonb_array_length(v_out), 'disabled', v_disabled,
                            'time_limit_seconds', v_limit, 'patterns', v_out);
END;
$fn$;

-- 교사: 유혹을 받아들인 학생 명단 (중계 화면에는 보내지 않는다 · 시든 장미 반전용)
CREATE OR REPLACE FUNCTION public.teacher_get_raid_special_entries(p_raid_id bigint)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_classroom integer;
BEGIN
  SELECT classroom_id INTO v_classroom FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid not found' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_classroom);
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('run_id', e.run_id, 'special_kind', e.special_kind, 'participant_id', e.participant_id,
             'student_id', rp.student_id, 'name', rp.snapshot_student_name, 'choice', e.choice,
             'boss_damage', e.boss_damage, 'boss_heal', e.boss_heal, 'created_at', e.created_at) ORDER BY e.run_id, rp.student_id)
      FROM public.raid_special_pattern_entries e JOIN public.raid_participants rp ON rp.id = e.participant_id
     WHERE e.raid_id = p_raid_id), '[]'::jsonb);
END;
$fn$;

-- ── 기존 함수에 연결 (표시가 이미 있으면 건너뛴다) ─────────────────
-- 패턴 진행: 끝날 때 전용 정산
SELECT brand_backup.replace_once('public.raid_advance_patterns(bigint)'::regprocedure, '/*SPECIAL_PATTERN:resolve*/',
$n$        IF v_run.ends_at<=v_now THEN
          v_objective_incomplete:=$n$,
$r$        /*SPECIAL_PATTERN:resolve*/
        IF v_run.ends_at<=v_now AND public.raid_special_kind(v_pattern.config) IS NOT NULL THEN
          v_damage_result:=public.raid_special_pattern_resolve(v_run.id);
          RETURN jsonb_build_object('raid_id',p_raid_id,'changed',true,'event','SPECIAL_PATTERN_RESOLVED','special',v_damage_result,'server_now',v_now);
        END IF;
        IF v_run.ends_at<=v_now THEN
          v_objective_incomplete:=$r$);

-- 패턴 진행: 시작할 때 전용 상태
SELECT brand_backup.replace_once('public.raid_advance_patterns(bigint)'::regprocedure, '/*SPECIAL_PATTERN:init*/',
$n$  END IF;
  INSERT INTO public.raid_pattern_runs(raid_id,pattern_id,started_at,ends_at,status,state) VALUES(p_raid_id,v_next.id,v_now,$n$,
$r$  END IF;
  /*SPECIAL_PATTERN:init*/
  IF public.raid_special_kind(v_next.config) IS NOT NULL THEN v_state_patch:=public.raid_special_pattern_init_state(p_raid_id,v_next.id); END IF;
  INSERT INTO public.raid_pattern_runs(raid_id,pattern_id,started_at,ends_at,status,state) VALUES(p_raid_id,v_next.id,v_now,$r$);

-- 학생 공격: 전용 패턴 중에는 일반 터치를 받지 않는다
SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_PATTERN:block*/',
$n$  /*CLASH_TRIGGER_RATIO:armed*/$n$,
$r$  /*SPECIAL_PATTERN:block*/
  IF EXISTS (SELECT 1 FROM public.raid_combat_states scs
               JOIN public.raid_pattern_runs spr ON spr.id=scs.active_pattern_run_id
               JOIN public.raid_patterns spp ON spp.id=spr.pattern_id
              WHERE scs.raid_id=p_raid_id AND spr.status='ACTIVE' AND spr.ends_at>clock_timestamp()
                AND public.raid_special_kind(spp.config) IS NOT NULL) THEN
    RETURN jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','SPECIAL_PATTERN')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','ACTIVE','barrier_collapsed',false,
      'special_pattern_active',true,'clash_triggered',false,'pattern',NULL);
  END IF;
  /*CLASH_TRIGGER_RATIO:armed*/$r$);

-- 학생 상태: 전용 패턴 종류·내 선택·방금 결과 (정답은 빼고)
SELECT brand_backup.replace_once('public.get_raid_battle_state(bigint)'::regprocedure, '/*SPECIAL_PATTERN:type*/',
$n$'pattern_type',ap.pattern_type,'started_at',ar.started_at$n$,
$r$'pattern_type',/*SPECIAL_PATTERN:type*/COALESCE(public.raid_special_kind(ap.config),ap.pattern_type),'started_at',ar.started_at$r$);

SELECT brand_backup.replace_once('public.get_raid_battle_state(bigint)'::regprocedure, '/*SPECIAL_PATTERN:pstate*/',
$n$'config',ap.config,'state',ar.state) END$n$,
$r$'config',ap.config,'state',public.raid_special_public_pattern_state(ap.config,ar.state),/*SPECIAL_PATTERN:pstate*/'my_entry',public.raid_special_my_entry(ar.id,part.id)) END$r$);

SELECT brand_backup.replace_once('public.get_raid_battle_state(bigint)'::regprocedure, '/*SPECIAL_PATTERN:last*/',
$n$    /*INSCRIPTION:state*/'inscription'$n$,
$r$    /*SPECIAL_PATTERN:last*/'special_last',public.raid_special_last_result(r.id,part.id),
    /*INSCRIPTION:state*/'inscription'$r$);

-- 중계 상태: 전용 패턴 종류·실시간 숫자·방금 결과
SELECT brand_backup.replace_once('public.teacher_get_raid_broadcast_state(bigint)'::regprocedure, '/*SPECIAL_PATTERN:btype*/',
$n$          'pattern_type', case when ap.pattern_type='BOSS_STRIKE' then 'ULTIMATE' else ap.pattern_type end,$n$,
$r$          'pattern_type', /*SPECIAL_PATTERN:btype*/ coalesce(public.raid_special_kind(ap.config), case when ap.pattern_type='BOSS_STRIKE' then 'ULTIMATE' else ap.pattern_type end),$r$);

SELECT brand_backup.replace_once('public.teacher_get_raid_broadcast_state(bigint)'::regprocedure, '/*SPECIAL_PATTERN:blive*/',
$n$          'state', coalesce(ar.state,'{}'::jsonb)
$n$,
$r$          'state', coalesce(ar.state,'{}'::jsonb), /*SPECIAL_PATTERN:blive*/ 'special_live', public.raid_special_live_counts(ar.id, ap.config)
$r$);

SELECT brand_backup.replace_once('public.teacher_get_raid_broadcast_state(bigint)'::regprocedure, '/*SPECIAL_PATTERN:blast*/',
$n$    /*INSCRIPTION:broadcast*/ 'inscription'$n$,
$r$    /*SPECIAL_PATTERN:blast*/ 'special_last', public.raid_special_last_result(r.id,NULL),
    /*INSCRIPTION:broadcast*/ 'inscription'$r$);

-- ── 권한 ───────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.raid_special_kind(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_num(jsonb,text,numeric,numeric,numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_pattern_init_state(bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_public_pattern_state(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_my_entry(bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_live_counts(bigint,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_last_result(bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_boss_damage(bigint,bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_boss_heal(bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_pattern_resolve(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_entry_context(bigint,bigint,text,numeric) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.student_submit_raid_waltz(bigint,bigint,integer,integer,integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_choose_raid_tempt(bigint,bigint,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_choose_raid_decoy(bigint,bigint,integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_apply_raid_special_pattern_set(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_get_raid_special_entries(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_submit_raid_waltz(bigint,bigint,integer,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_choose_raid_tempt(bigint,bigint,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_choose_raid_decoy(bigint,bigint,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_apply_raid_special_pattern_set(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_get_raid_special_entries(bigint) TO authenticated;
