-- B.R.A.N.D 2.0 — 엘리제아 전투 보완 (2026-12-11 저녁 테스트 피드백)
-- 1) 패턴이 서로 겹치지 않게: 스페셜 보스 레이드에서는
--    · 패턴이 진행 중이거나 막 끝난 5초 동안은 주문 각인·격돌이 시작되지 않고 기다렸다가 다음 공격 때 시작한다
--    · 주문 각인·격돌이 끝난 뒤 6초, 다른 패턴이 끝난 뒤 3초 동안은 다음 패턴을 시작하지 않는다
--    · 전용 패턴의 피해로 격돌 HP를 건너뛰어도, 그다음 공격 때 격돌이 시작된다 (지난 테스트에서 격돌이 사라진 문제)
-- 2) 「가시 장막」(THORN): 기존 흡수(몸을 치면 회복)에 가시 봉오리 4개를 더한다.
--    봉오리를 모두 끊으면 장막이 찢어지며 그로기, 시간 안에 못 끊으면 공명방벽 피해.
-- 기존 레이드(스페셜 보스 규칙이 꺼진 레이드)의 동작은 바뀌지 않는다. 여러 번 실행해도 안전하다.

DO $guard$
BEGIN
  IF to_regprocedure('public.raid_special_pattern_resolve(bigint)') IS NULL THEN
    RAISE EXCEPTION '엘리제아 전용 패턴(20261211_01) SQL이 먼저 적용되어 있어야 합니다.';
  END IF;
END
$guard$;

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261211_06_raid_special_patterns_v2', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_advance_patterns(bigint)'::regprocedure,
                'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
                'public.raid_inscription_check_auto(bigint)'::regprocedure,
                'public.raid_special_kind(jsonb)'::regprocedure,
                'public.raid_special_pattern_init_state(bigint,bigint)'::regprocedure,
                'public.raid_special_pattern_resolve(bigint)'::regprocedure,
                'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261211_06_raid_special_patterns_v2' AND s.signature = p.oid::regprocedure::text);

-- 가시 봉오리 공격 기록 (학생별 초당 공격 수 제한용 토큰)
CREATE TABLE IF NOT EXISTS public.raid_special_thorn_hits (
  run_id bigint NOT NULL REFERENCES public.raid_pattern_runs(id) ON DELETE CASCADE,
  participant_id bigint NOT NULL REFERENCES public.raid_participants(id) ON DELETE CASCADE,
  hits integer NOT NULL DEFAULT 0,
  tokens numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, participant_id)
);
ALTER TABLE public.raid_special_thorn_hits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raid_special_thorn_hits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.raid_special_kind(p_config jsonb)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE WHEN upper(btrim(COALESCE(p_config->>'special_kind',''))) IN ('WALTZ','TEMPT','DECOY','FEAST','THORN')
              THEN upper(btrim(p_config->>'special_kind')) ELSE NULL END;
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_pattern_init_state(p_raid_id bigint, p_pattern_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_p public.raid_patterns%ROWTYPE; v_kind text; c jsonb; v_measure numeric; v_beats integer;
        v_show numeric; v_shuffle numeric; v_start integer; v_pos integer; v_swaps jsonb := '[]'::jsonb;
        v_count integer; v_a integer; v_b integer; i integer; v_active integer; v_hp integer;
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
  ELSIF v_kind = 'THORN' THEN
    -- 가시 장막: 몸을 치면 흡수(회복), 얼굴을 피한 가장자리의 가시 봉오리 4개를 모두 끊으면 장막이 찢어지며 그로기
    SELECT count(*) INTO v_active FROM public.raid_participants rp
     WHERE rp.raid_id = p_raid_id AND (rp.is_barrier_contributor OR rp.last_attack_at > clock_timestamp() - interval '90 seconds');
    v_hp := GREATEST(public.raid_special_num(c, 'min_hits_per_bud', 12, 1, 500)::integer,
                     ceil(GREATEST(1, v_active) * public.raid_special_num(c, 'hits_per_student', 3, 0.5, 50))::integer);
    RETURN jsonb_build_object('special_kind', v_kind, 'warning_seconds', 0,
      'heal_ratio', public.raid_special_num(c, 'heal_ratio', 1, 0, 3), 'absorbed_damage', 0, 'boss_healed', 0,
      'buds', jsonb_build_array(
        jsonb_build_object('id', 0, 'x', 0.20, 'y', 0.44, 'radius', 0.075, 'hp', v_hp, 'max_hp', v_hp),
        jsonb_build_object('id', 1, 'x', 0.80, 'y', 0.44, 'radius', 0.075, 'hp', v_hp, 'max_hp', v_hp),
        jsonb_build_object('id', 2, 'x', 0.30, 'y', 0.80, 'radius', 0.075, 'hp', v_hp, 'max_hp', v_hp),
        jsonb_build_object('id', 3, 'x', 0.70, 'y', 0.80, 'radius', 0.075, 'hp', v_hp, 'max_hp', v_hp)),
      'groggy_seconds', public.raid_special_num(c, 'groggy_seconds', 6, 0, 20),
      'groggy_multiplier', public.raid_special_num(c, 'groggy_multiplier', 1.3, 1, 3),
      'fail_barrier_ratio', public.raid_special_num(c, 'fail_barrier_ratio', 0.12, 0, 0.5));
  ELSE -- FEAST
    RETURN jsonb_build_object('special_kind', v_kind, 'warning_seconds', 0,
      'base_heal_ratio', public.raid_special_num(c, 'base_heal_ratio', 0.03, 0, 0.2),
      'per_corrupted_ratio', public.raid_special_num(c, 'per_corrupted_ratio', 0.005, 0, 0.05));
  END IF;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_pattern_resolve(p_run_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_run public.raid_pattern_runs%ROWTYPE; v_p public.raid_patterns%ROWTYPE; v_raid public.raids%ROWTYPE;
        v_kind text; s jsonb; v_now timestamptz := clock_timestamp(); v_status text := 'EXPIRED'; v_result jsonb := '{}'::jsonb;
        v_n integer := 0; v_hits integer := 0; v_off integer := 0; v_damage bigint := 0; v_heal bigint := 0;
        v_accepters integer := 0; v_ids bigint[]; v_correct integer := 0; v_active integer := 0; v_corrupted integer := 0;
        v_per bigint; v_one bigint; e record; v_left integer := 0; v_barrier jsonb;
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

  ELSIF v_kind = 'THORN' THEN
    -- 시간 안에 봉오리를 다 끊지 못함 (다 끊으면 그 순간 student_hit_raid_thorn 이 성공 처리한다)
    SELECT count(*) INTO v_left FROM jsonb_array_elements(COALESCE(s->'buds', '[]'::jsonb)) b WHERE COALESCE((b->>'hp')::integer, 0) > 0;
    v_heal := COALESCE(NULLIF(s->>'boss_healed','')::bigint, 0);
    v_status := CASE WHEN v_left = 0 THEN 'SUCCESS' ELSE 'FAILED' END;
    IF v_left > 0 AND public.raid_special_num(s, 'fail_barrier_ratio', 0.12, 0, 0.5) > 0 THEN
      v_barrier := public.raid_apply_barrier_damage(v_run.raid_id, 0, public.raid_special_num(s, 'fail_barrier_ratio', 0.12, 0, 0.5), 'THORN_FAILED',
                     jsonb_build_object('pattern_id', v_p.id, 'pattern_run_id', v_run.id, 'pattern_name', v_p.name));
    END IF;
    v_result := jsonb_build_object('buds_left', v_left, 'buds_total', jsonb_array_length(COALESCE(s->'buds', '[]'::jsonb)),
                                   'barrier_ratio', CASE WHEN v_left > 0 THEN public.raid_special_num(s, 'fail_barrier_ratio', 0.12, 0, 0.5) ELSE 0 END);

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


-- 스페셜 보스 레이드에서 「지금은 주문 각인·격돌을 시작하면 안 되는 때」인지
CREATE OR REPLACE FUNCTION public.raid_special_quiet_block(p_raid_id bigint)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT COALESCE((SELECT (public.raid_special_config(r.metadata)->>'enabled')::boolean FROM public.raids r WHERE r.id = p_raid_id), false)
     AND (EXISTS (SELECT 1 FROM public.raid_pattern_runs pr
                   WHERE pr.raid_id = p_raid_id
                     AND ((pr.status = 'ACTIVE' AND pr.ends_at > clock_timestamp())
                          OR pr.resolved_at > clock_timestamp() - interval '5 seconds')));
$fn$;

-- 가시 장막: 봉오리 공격 (학생 화면이 0.25초마다 모아서 보낸다)
CREATE OR REPLACE FUNCTION public.student_hit_raid_thorn(p_raid_id bigint, p_run_id bigint, p_bud integer, p_hits integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_student integer; v_part public.raid_participants%ROWTYPE; v_raid public.raids%ROWTYPE;
        v_run public.raid_pattern_runs%ROWTYPE; v_p public.raid_patterns%ROWTYPE; v_now timestamptz := clock_timestamp();
        v_rate numeric; v_prev public.raid_special_thorn_hits%ROWTYPE; v_tokens numeric; v_allowed integer; v_hp integer; v_new integer;
        v_applied integer := 0; v_buds jsonb; v_left integer; v_found boolean := false; v_result jsonb;
BEGIN
  IF p_bud IS NULL OR p_bud < 0 OR p_bud > 9 OR p_hits IS NULL OR p_hits < 1 THEN RAISE EXCEPTION 'Invalid thorn hit' USING ERRCODE = 'P0213'; END IF;
  v_student := public.raid_current_student_for_raid(p_raid_id);
  SELECT * INTO v_part FROM public.raid_participants WHERE raid_id = p_raid_id AND student_id = v_student;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid participant snapshot not found' USING ERRCODE = 'P0202'; END IF;
  IF v_part.attack_blocked THEN RETURN jsonb_build_object('ok', false, 'reason', 'BLOCKED'); END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF v_raid.status <> 'ACTIVE' THEN RETURN jsonb_build_object('ok', false, 'reason', 'RAID_NOT_ACTIVE'); END IF;
  IF public.raid_inscription_is_active(p_raid_id) OR public.raid_clash_is_frozen(p_raid_id) THEN RETURN jsonb_build_object('ok', false, 'reason', 'FROZEN'); END IF;
  SELECT * INTO v_run FROM public.raid_pattern_runs WHERE id = p_run_id AND raid_id = p_raid_id FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'ACTIVE' OR v_run.ends_at <= v_now THEN RETURN jsonb_build_object('ok', false, 'reason', 'CLOSED'); END IF;
  SELECT * INTO v_p FROM public.raid_patterns WHERE id = v_run.pattern_id;
  IF public.raid_special_kind(v_p.config) IS DISTINCT FROM 'THORN' THEN RETURN jsonb_build_object('ok', false, 'reason', 'WRONG_PATTERN'); END IF;

  -- 초당 공격 수 제한 (일반 공격과 같은 속도, 1초 분량까지 모아 둘 수 있음)
  v_rate := GREATEST(1, COALESCE(v_raid.tap_rate_limit_per_second, 10)::numeric);
  SELECT * INTO v_prev FROM public.raid_special_thorn_hits WHERE run_id = p_run_id AND participant_id = v_part.id FOR UPDATE;
  IF FOUND THEN
    v_tokens := LEAST(v_rate, v_prev.tokens + v_rate * GREATEST(0, EXTRACT(EPOCH FROM (v_now - v_prev.updated_at))));
  ELSE
    v_tokens := v_rate;
  END IF;
  v_allowed := LEAST(LEAST(p_hits, 40), floor(v_tokens)::integer);

  SELECT jsonb_agg(CASE WHEN (b->>'id')::integer = p_bud THEN b || jsonb_build_object('hp', GREATEST(0, (b->>'hp')::integer - v_allowed)) ELSE b END ORDER BY ord),
         bool_or((b->>'id')::integer = p_bud),
         max(CASE WHEN (b->>'id')::integer = p_bud THEN (b->>'hp')::integer END)
    INTO v_buds, v_found, v_hp
    FROM jsonb_array_elements(COALESCE(v_run.state->'buds', '[]'::jsonb)) WITH ORDINALITY AS t(b, ord);
  IF NOT COALESCE(v_found, false) THEN RETURN jsonb_build_object('ok', false, 'reason', 'NO_BUD'); END IF;
  v_new := GREATEST(0, COALESCE(v_hp, 0) - v_allowed);
  v_applied := COALESCE(v_hp, 0) - v_new;

  INSERT INTO public.raid_special_thorn_hits(run_id, participant_id, hits, tokens, updated_at)
  VALUES (p_run_id, v_part.id, v_applied, v_tokens - v_applied, v_now)
  ON CONFLICT (run_id, participant_id) DO UPDATE SET hits = raid_special_thorn_hits.hits + v_applied, tokens = v_tokens - v_applied, updated_at = v_now;

  IF v_applied > 0 THEN
    UPDATE public.raid_pattern_runs SET state = state || jsonb_build_object('buds', v_buds) WHERE id = v_run.id;
  END IF;
  SELECT count(*) INTO v_left FROM jsonb_array_elements(v_buds) b WHERE (b->>'hp')::integer > 0;

  IF v_left = 0 AND v_applied > 0 THEN
    v_result := jsonb_build_object('special_kind', 'THORN', 'reason', 'ALL_BUDS_CUT', 'buds_left', 0,
                  'buds_total', jsonb_array_length(v_buds),
                  'boss_heal', COALESCE(NULLIF(v_run.state->>'boss_healed','')::bigint, 0),
                  'boss_heal_ratio', CASE WHEN v_raid.max_hp > 0 THEN COALESCE(NULLIF(v_run.state->>'boss_healed','')::bigint, 0)::numeric / v_raid.max_hp ELSE 0 END,
                  'boss_damage', 0, 'boss_damage_ratio', 0,
                  'groggy_seconds', public.raid_special_num(v_run.state, 'groggy_seconds', 6, 0, 20));
    PERFORM public.raid_e3_finish_pattern_success(p_raid_id, v_run.id, v_p.id, 'THORN', v_p.name, v_result,
              public.raid_special_num(v_run.state, 'groggy_seconds', 6, 0, 20), public.raid_special_num(v_run.state, 'groggy_multiplier', 1.3, 1, 3));
  END IF;
  RETURN jsonb_build_object('ok', true, 'applied', v_applied, 'bud_hp', v_new, 'buds_left', v_left, 'all_cut', v_left = 0);
END;
$fn$;


-- ── 기존 함수에 연결 (표시가 이미 있으면 건너뛴다) ─────────────────
-- 가시 장막은 일반 터치를 막지 않는다 (몸을 치면 흡수 = 회복)
SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_PATTERN:thorn_taps*/',
$n$AND public.raid_special_kind(spp.config) IS NOT NULL) THEN$n$,
$r$AND public.raid_special_kind(spp.config) IS NOT NULL AND public.raid_special_kind(spp.config)<>'THORN' /*SPECIAL_PATTERN:thorn_taps*/) THEN$r$);

-- 격돌: 스페셜 보스는 HP를 건너뛰어도 다음 공격 때 시작, 패턴 진행 중·직후에는 기다린다
SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_PATTERN:clash_defer*/',
$n$AND v_raid.max_hp>0 AND v_raid.current_hp>v_raid.max_hp*v_clash_ratio;$n$,
$r$AND v_raid.max_hp>0 AND (v_raid.current_hp>v_raid.max_hp*v_clash_ratio OR COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false)) AND NOT public.raid_special_quiet_block(p_raid_id) /*SPECIAL_PATTERN:clash_defer*/;$r$);

-- 주문 각인 자동 시작: 스페셜 보스는 패턴 진행 중·직후에는 기다린다 (다음 공격 때 다시 확인)
SELECT brand_backup.replace_once('public.raid_inscription_check_auto(bigint)'::regprocedure, '/*SPECIAL_PATTERN:inscription_defer*/',
$n$v_raid.current_hp <= 0 THEN RETURN NULL; END IF;$n$,
$r$v_raid.current_hp <= 0 THEN RETURN NULL; END IF;
  /*SPECIAL_PATTERN:inscription_defer*/ IF public.raid_special_quiet_block(p_raid_id) THEN RETURN NULL; END IF;$r$);

-- 패턴 시작: 스페셜 보스는 주문 각인·격돌이 끝난 뒤 6초, 다른 패턴이 끝난 뒤 3초 동안 쉬었다가 시작
SELECT brand_backup.replace_once('public.raid_advance_patterns(bigint)'::regprocedure, '/*SPECIAL_PATTERN:cooldown*/',
$n$  v_elapsed:=GREATEST(0::numeric,EXTRACT(EPOCH FROM (v_now-COALESCE(v_raid.starts_at,v_now))));$n$,
$r$  /*SPECIAL_PATTERN:cooldown*/
  IF COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false) AND (
       EXISTS (SELECT 1 FROM public.raid_inscription_sessions s WHERE s.raid_id=p_raid_id AND s.resolved_at>v_now-interval '6 seconds')
    OR EXISTS (SELECT 1 FROM public.raid_clash_sessions s WHERE s.raid_id=p_raid_id AND s.resolved_at>v_now-interval '6 seconds')
    OR EXISTS (SELECT 1 FROM public.raid_pattern_runs pr WHERE pr.raid_id=p_raid_id AND pr.resolved_at>v_now-interval '3 seconds')) THEN
    RETURN jsonb_build_object('raid_id',p_raid_id,'changed',v_changed,'event',v_event,'reason','SPECIAL_COOLDOWN','server_now',v_now);
  END IF;
  v_elapsed:=GREATEST(0::numeric,EXTRACT(EPOCH FROM (v_now-COALESCE(v_raid.starts_at,v_now))));$r$);

-- 엘리제아 패턴 세트: 가시 장막을 전용 패턴(THORN)으로, 15초
SELECT brand_backup.replace_once('public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure, $m$'special_kind','THORN'$m$,
$n$(2, 'ELYSIA:THORN',  '가시 장막', 'ABSORB',  240, 12::numeric, 0::numeric,   jsonb_build_object('heal_ratio',1)),$n$,
$r$(2, 'ELYSIA:THORN',  '가시 장막', 'ABSORB',  240, 15::numeric, 0::numeric,   jsonb_build_object('special_kind','THORN','heal_ratio',1,'hits_per_student',3,'min_hits_per_bud',12,'groggy_seconds',6,'groggy_multiplier',1.3,'fail_barrier_ratio',0.12)),$r$);

-- ── 권한 ───────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.raid_special_kind(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_pattern_init_state(bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_pattern_resolve(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_quiet_block(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.student_hit_raid_thorn(bigint,bigint,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_hit_raid_thorn(bigint,bigint,integer,integer) TO authenticated;
