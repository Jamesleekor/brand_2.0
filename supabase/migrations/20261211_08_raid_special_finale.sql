-- B.R.A.N.D 2.0 — 엘리제아 전투 마무리 (2026-12-11 밤)
-- 1) 환상의 장미: 시작 전 5초 전조(omen) — 학생들이 중계 화면을 볼 시간을 준다. 분신 얼굴 그림 교체(D01).
-- 2) 마지막 필살기 「장미의 종막」(FINALE): 남은 시간 25초에 시작 → 전용 영상(7초) → 9,999,999 피해·전멸(4초)
--    → 레이드 실패(엔딩 이유 FINALE) → 실패 엔딩 시네마틱
-- 3) 단계(페이즈)는 한 번 올라가면 내려가지 않는다: 회복으로 HP가 다시 올라가도 대기 영상·가호가 이전 단계로 돌아가지 않음
-- 스페셜 보스 규칙이 꺼진 레이드의 동작은 바뀌지 않는다. 여러 번 실행해도 안전하다.

DO $guard$
BEGIN
  IF to_regprocedure('public.raid_special_quiet_block(bigint)') IS NULL THEN
    RAISE EXCEPTION '엘리제아 보완(20261211_06) SQL이 먼저 적용되어 있어야 합니다.';
  END IF;
END
$guard$;

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261211_08_raid_special_finale', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_special_config(jsonb)'::regprocedure,
                'public.raid_special_stage(jsonb,bigint,bigint,integer)'::regprocedure,
                'public.raid_combat_tick(bigint)'::regprocedure,
                'public.teacher_start_raid(bigint)'::regprocedure,
                'public.raid_special_kind(jsonb)'::regprocedure,
                'public.raid_special_pattern_init_state(bigint,bigint)'::regprocedure,
                'public.raid_special_pattern_resolve(bigint)'::regprocedure,
                'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261211_08_raid_special_finale' AND s.signature = p.oid::regprocedure::text);


-- ── 단계는 내려가지 않는다 ─────────────────────────────────
-- 지금까지 도달한 가장 높은 단계를 raids.metadata.special_stage_reached 에 기록하고, 설정값(stage_reached)으로 내보낸다
SELECT brand_backup.replace_once('public.raid_special_config(jsonb)'::regprocedure, '/*SPECIAL_V3:stage_reached*/',
$n$    'stage_idle_videos', v_videos);$n$,
$r$    'stage_idle_videos', v_videos,
    /*SPECIAL_V3:stage_reached*/ 'stage_reached', CASE WHEN jsonb_typeof(p_metadata->'special_stage_reached') = 'number'
                                                    THEN LEAST(10, GREATEST(1, (p_metadata->>'special_stage_reached')::integer)) ELSE 1 END);$r$);

CREATE OR REPLACE FUNCTION public.raid_special_stage(p_cfg jsonb, p_current_hp bigint, p_max_hp bigint, p_phase_no integer)
 RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT GREATEST(
    CASE
      WHEN COALESCE(p_cfg->'phase_hp_ratios', '{}'::jsonb) = '{}'::jsonb THEN COALESCE(p_phase_no, 1)
      ELSE GREATEST(1, COALESCE((
        SELECT max(k.key::integer) FROM jsonb_each(p_cfg->'phase_hp_ratios') k
         WHERE p_max_hp > 0 AND (p_current_hp::numeric / p_max_hp::numeric) <= (k.value #>> '{}')::numeric), 1))
    END,
    CASE WHEN jsonb_typeof(p_cfg->'stage_reached') = 'number' THEN (p_cfg->>'stage_reached')::integer ELSE 1 END);
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_track_stage(p_raid_id bigint)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_cfg jsonb; v_stage integer; v_reached integer;
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN NULL; END IF;
  v_cfg := public.raid_special_config(v_raid.metadata);
  IF NOT COALESCE((v_cfg->>'enabled')::boolean, false) THEN RETURN NULL; END IF;
  v_reached := COALESCE((v_cfg->>'stage_reached')::integer, 1);
  v_stage := public.raid_special_stage(v_cfg, v_raid.current_hp, v_raid.max_hp, NULL);
  IF v_stage > v_reached THEN
    UPDATE public.raids SET metadata = metadata || jsonb_build_object('special_stage_reached', v_stage), updated_at = now()
     WHERE id = p_raid_id AND status = 'ACTIVE';
  END IF;
  RETURN v_stage;
END;
$fn$;

SELECT brand_backup.replace_once('public.raid_combat_tick(bigint)'::regprocedure, '/*SPECIAL_V3:track_stage*/',
$n$  v_pattern_result:=public.raid_advance_patterns(p_raid_id); v_now:=clock_timestamp();$n$,
$r$  /*SPECIAL_V3:track_stage*/ PERFORM public.raid_special_track_stage(p_raid_id);
  v_pattern_result:=public.raid_advance_patterns(p_raid_id); v_now:=clock_timestamp();$r$);

SELECT brand_backup.replace_once('public.teacher_start_raid(bigint)'::regprocedure, '/*SPECIAL_V3:stage_reset*/',
$n$/*SPECIAL_V2:intro*/$n$,
$r$/*SPECIAL_V3:stage_reset*/ UPDATE public.raids SET metadata = metadata - 'special_stage_reached' WHERE id = p_raid_id;
  /*SPECIAL_V2:intro*/$r$);

CREATE OR REPLACE FUNCTION public.raid_special_kind(p_config jsonb)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE WHEN upper(btrim(COALESCE(p_config->>'special_kind',''))) IN ('WALTZ','TEMPT','DECOY','FEAST','THORN','FINALE')
              THEN upper(btrim(p_config->>'special_kind')) ELSE NULL END;
$fn$;

CREATE OR REPLACE FUNCTION public.raid_special_pattern_init_state(p_raid_id bigint, p_pattern_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_p public.raid_patterns%ROWTYPE; v_kind text; c jsonb; v_measure numeric; v_beats integer;
        v_show numeric; v_shuffle numeric; v_omen numeric; v_start integer; v_pos integer; v_swaps jsonb := '[]'::jsonb;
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
    v_omen := public.raid_special_num(c, 'omen_seconds', 5, 0, 10);  -- 전조: 학생들이 중계 화면을 볼 시간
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
      'warning_seconds', v_omen + v_show + v_shuffle, 'omen_seconds', v_omen, 'show_seconds', v_show, 'shuffle_seconds', v_shuffle,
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
  ELSIF v_kind = 'FINALE' THEN
    -- 필살기: 전용 영상(cast) → 9,999,999 피해·전멸(impact) → 끝나면 레이드 종료(엔딩)
    RETURN jsonb_build_object('special_kind', v_kind, 'warning_seconds', 0,
      'cast_seconds', public.raid_special_num(c, 'cast_seconds', 7, 1, 60),
      'impact_seconds', public.raid_special_num(c, 'impact_seconds', 4, 1, 20),
      'damage_display', public.raid_special_num(c, 'damage_display', 9999999, 1, 999999999)::bigint,
      'name', COALESCE(NULLIF(btrim(c->>'finale_name'), ''), v_p.name));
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

  ELSIF v_kind = 'FINALE' THEN
    -- 필살기 종료: 공명방벽 0, 레이드 실패(엔딩 이유 FINALE) — 시간 초과 종료와 같은 마무리
    UPDATE public.raid_combat_states SET barrier_current_hp = 0, next_boss_attack_at = NULL, updated_at = now() WHERE raid_id = v_run.raid_id;
    UPDATE public.raids
       SET status = 'FAILED', completed_at = COALESCE(completed_at, now()),
           metadata = metadata || jsonb_build_object('end_reason', 'FINALE'), updated_at = now()
     WHERE id = v_run.raid_id AND status = 'ACTIVE';
    UPDATE public.raid_pattern_runs SET status = 'INTERRUPTED', result = jsonb_build_object('reason', 'FINALE', 'final_state', state), resolved_at = v_now
     WHERE raid_id = v_run.raid_id AND status = 'ACTIVE' AND id <> v_run.id;
    INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
    VALUES (v_run.raid_id, 'SPECIAL_FINALE', COALESCE(NULLIF(s->>'damage_display','')::bigint, 9999999),
            jsonb_build_object('pattern_name', v_p.name, 'boss_hp', v_raid.current_hp, 'boss_max_hp', v_raid.max_hp));
    v_status := 'SUCCESS';
    v_result := jsonb_build_object('damage_display', COALESCE(NULLIF(s->>'damage_display','')::bigint, 9999999), 'wiped', true);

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
  IF v_kind = 'FINALE' THEN PERFORM public.raid_finalize_results(v_run.raid_id); END IF;
  RETURN v_result - 'tempt_participant_ids';
END;
$fn$;

CREATE OR REPLACE FUNCTION public.teacher_apply_raid_special_pattern_set(p_raid_id bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_limit numeric; v_scale numeric; v_disabled integer := 0; v_seq integer;
        v_id bigint; v_t numeric; v_prev_end numeric := 0; v_decoy_seq integer; r record; v_out jsonb := '[]'::jsonb;
        v_kind text; v_value numeric;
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

  -- 10분 기준 시각(초). 짧은 전투에서는 비율로 줄이되, 앞 패턴이 끝난 뒤 3초는 띄운다.
  -- 환상의 장미는 마지막 필살기(남은 시간 25초)와 만찬이 들어갈 자리를 남기도록 「전투 시간 - 60초」를 넘기지 않는다.
  FOR r IN SELECT * FROM (VALUES
      (1, 'ELYSIA:WALTZ',  '달빛 왈츠',   'REFLECT', 'TIME_SECONDS',   150::numeric, 20::numeric, 3::numeric,    jsonb_build_object('special_kind','WALTZ','warning_seconds',3,'measure_seconds',2,'strong_beats',10)),
      (2, 'ELYSIA:THORN',  '가시 장막',   'ABSORB',  'TIME_SECONDS',   225::numeric, 15::numeric, 0::numeric,    jsonb_build_object('special_kind','THORN','heal_ratio',1,'hits_per_student',3,'min_hits_per_bud',12,'groggy_seconds',6,'groggy_multiplier',1.3,'fail_barrier_ratio',0.12)),
      (3, 'ELYSIA:TEMPT',  '유혹의 거래', 'REFLECT', 'TIME_SECONDS',   340::numeric, 10::numeric, 3::numeric,    jsonb_build_object('special_kind','TEMPT','warning_seconds',3,'heal_ratio',0.01,'prompt','제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요')),
      (4, 'ELYSIA:DECOY',  '환상의 장미', 'REFLECT', 'TIME_SECONDS',   450::numeric, 8::numeric,  12.5::numeric, jsonb_build_object('special_kind','DECOY','omen_seconds',5,'show_seconds',1.5,'shuffle_seconds',6,'damage_ratio',0.01,'corruption_seconds',15,
                                                                                                                  'portrait_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/D01_decoy_clone.webp',
                                                                                                                  'portrait_fallback_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/decoy_portrait.webp')),
      (5, 'ELYSIA:FEAST',  '장미의 만찬', 'REFLECT', 'AFTER_PATTERN',  NULL::numeric, 5::numeric,  0::numeric,    jsonb_build_object('special_kind','FEAST','base_heal_ratio',0.03,'per_corrupted_ratio',0.005)),
      (6, 'ELYSIA:FINALE', '장미의 종막', 'REFLECT', 'TIME_REMAINING', 25::numeric,  11::numeric, 0::numeric,    jsonb_build_object('special_kind','FINALE','cast_seconds',7,'impact_seconds',4,'damage_display',9999999))
    ) AS t(ord, set_key, name, ptype, tk, base_t, dur, warn, cfg) ORDER BY ord
  LOOP
    SELECT id, seq INTO v_id, v_seq FROM public.raid_patterns WHERE raid_id = p_raid_id AND config->>'set_key' = r.set_key ORDER BY id LIMIT 1;
    v_kind := r.tk;
    IF r.tk = 'TIME_SECONDS' THEN
      v_t := round(r.base_t * v_scale);
      IF r.set_key = 'ELYSIA:DECOY' THEN v_t := LEAST(v_t, v_limit - 60); END IF;
      v_t := GREATEST(v_t, CASE WHEN v_prev_end > 0 THEN ceil(v_prev_end + 3) ELSE 15 END);
      v_prev_end := v_t + r.dur + r.warn;
      v_value := v_t;
    ELSIF r.tk = 'AFTER_PATTERN' THEN
      v_value := v_decoy_seq;
    ELSE
      v_value := r.base_t;
    END IF;
    IF v_id IS NULL THEN
      SELECT COALESCE(max(seq), 0) + 1 INTO v_seq FROM public.raid_patterns WHERE raid_id = p_raid_id;
      INSERT INTO public.raid_patterns(raid_id, seq, name, pattern_type, trigger_kind, trigger_value, duration_seconds, config, is_enabled, updated_at)
      VALUES (p_raid_id, v_seq, r.name, r.ptype, v_kind, v_value, r.dur, r.cfg || jsonb_build_object('set_key', r.set_key), true, now())
      RETURNING id INTO v_id;
    ELSE
      UPDATE public.raid_patterns
         SET name = r.name, pattern_type = r.ptype, trigger_kind = v_kind, trigger_value = v_value,
             duration_seconds = r.dur, config = r.cfg || jsonb_build_object('set_key', r.set_key), is_enabled = true, updated_at = now()
       WHERE id = v_id;
    END IF;
    IF r.set_key = 'ELYSIA:DECOY' THEN v_decoy_seq := v_seq; END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object('seq', v_seq, 'name', r.name, 'trigger', v_kind,
               'at_seconds', CASE WHEN v_kind = 'TIME_SECONDS' THEN v_value ELSE NULL END,
               'remaining_seconds', CASE WHEN v_kind = 'TIME_REMAINING' THEN v_value ELSE NULL END,
               'duration_seconds', r.dur + r.warn));
  END LOOP;
  PERFORM public.raid_validate_pattern_graph(p_raid_id);
  RETURN jsonb_build_object('installed', jsonb_array_length(v_out), 'disabled', v_disabled,
                            'time_limit_seconds', v_limit, 'patterns', v_out);
END;
$fn$;

REVOKE ALL ON FUNCTION public.raid_special_kind(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_pattern_init_state(bigint,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_pattern_resolve(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_track_stage(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.teacher_apply_raid_special_pattern_set(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_apply_raid_special_pattern_set(bigint) TO authenticated;
