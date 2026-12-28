-- =====================================================================
-- RAID_HYDRA_V1 (2026-12-24) 트리니티 히드라 전용 기믹
--
--  1) 세 갈래 브레스 (주기 공격, raids.metadata.hydra_v1.breath)
--     - 학생은 화면 아래 세 칸(1·2·3) 중 한 곳에 선다 (raid_hydra_set_lane)
--     - 브레스 몇 초 전, 어느 머리의 눈이 빛나는지만 보여 준다(전조)
--       GREEN(독룡)  : 왼쪽+가운데 칸을 덮는다
--       BLUE(뇌룡)   : 한 칸에 사람이 너무 많이 몰리면(crowd_ratio) 그 칸에 떨어진다
--       PURPLE(허룡) : 전조가 시작된 뒤 한 번도 움직이지 않은 사람을 삼킨다
--     - 맞은 학생은 afflict_seconds 동안 공격할 수 없다(개인 벌칙, 전멸 없음)
--     - 광폭화 중에는 두 머리가 연달아 쏜다
--  2) 불로 지지는 목 (raid_patterns.config.hydra_kind = 'CAUTERIZE')
--     - 무작위 머리 하나를 베고(CUT) → 잘린 목을 burn_seconds 안에 지진다(BURN)
--     - 불 속성 편린 비중이 높은 학생일수록 잘린 목에 더 큰 피해
--     - 실패하면 머리가 다시 자란다(regrow 스택 +1, 보스 회복, 보스 공격 강화)
--     - 성공하면 그로기 + 추가 피해, 자라난 머리가 있으면 하나를 태워 없앤다(스택 -1)
--  3) 운명의 표식 (raid_patterns.config.hydra_kind = 'FATE_MARK')
--     - 서버가 학생마다 머리 하나를 정해 준다(공명력이 고르게 나뉘도록)
--     - 자기 머리만 때려야 하고, 다른 머리를 치면 그 학생만 lock_seconds 동안 공격 불가
--
-- hydra_v1 이 없는 레이드는 기존과 완전히 똑같이 동작한다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0) 학생별 히드라 상태 (서 있는 칸, 브레스 피해, 표식 위반 봉인)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.raid_hydra_players (
  participant_id bigint PRIMARY KEY REFERENCES public.raid_participants(id) ON DELETE CASCADE,
  raid_id bigint NOT NULL REFERENCES public.raids(id) ON DELETE CASCADE,
  lane smallint NOT NULL DEFAULT 2 CHECK (lane BETWEEN 1 AND 3),
  lane_changed_at timestamptz,
  afflicted_until timestamptz,
  afflict_kind text,
  fate_locked_until timestamptz,
  breath_hits integer NOT NULL DEFAULT 0,
  breath_dodges integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS raid_hydra_players_raid_idx ON public.raid_hydra_players(raid_id);
ALTER TABLE public.raid_hydra_players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raid_hydra_players FROM anon, authenticated;

-- ---------------------------------------------------------------------
-- 1) 설정 읽기
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hydra_num(p_value text, p_default numeric, p_min numeric, p_max numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT LEAST(p_max, GREATEST(p_min, COALESCE(CASE WHEN p_value ~ '^-?[0-9]+(\.[0-9]+)?$' THEN p_value::numeric END, p_default)));
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_default_heads()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT '[
    {"key":"GREEN","label":"독룡","color":"#7CFF6B","x":0.12,"y":0.20,"width":0.15,"height":0.20},
    {"key":"BLUE","label":"뇌룡","color":"#5CC8FF","x":0.47,"y":0.05,"width":0.14,"height":0.18},
    {"key":"PURPLE","label":"허룡","color":"#C77DFF","x":0.76,"y":0.24,"width":0.15,"height":0.19}
  ]'::jsonb;
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_config(p_metadata jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN COALESCE((p_metadata->'hydra_v1'->>'enabled')::boolean, false) THEN
    jsonb_build_object(
      'enabled', true,
      'breath_enabled', COALESCE((p_metadata#>>'{hydra_v1,breath,enabled}')::boolean, true),
      'interval', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,interval_seconds}', 22, 8, 120),
      'first_delay', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,first_delay_seconds}', 30, 3, 300),
      'telegraph', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,telegraph_seconds}', 2.2, 0.8, 6),
      'enrage_telegraph', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,enrage_telegraph_seconds}', 1.7, 0.6, 6),
      'enrage_double', COALESCE((p_metadata#>>'{hydra_v1,breath,enrage_double}')::boolean, true),
      'double_gap', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,double_gap_seconds}', 1.2, 0.3, 6),
      'afflict_seconds', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,afflict_seconds}', 6, 1, 20),
      'crowd_ratio', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,crowd_ratio}', 0.4, 0.2, 0.9),
      'present_seconds', public.raid_hydra_num(p_metadata#>>'{hydra_v1,breath,present_seconds}', 25, 5, 120),
      'regrow_attack_bonus', public.raid_hydra_num(p_metadata#>>'{hydra_v1,regrow,boss_attack_bonus}', 0.15, 0, 1),
      'regrow_max_stacks', public.raid_hydra_num(p_metadata#>>'{hydra_v1,regrow,max_stacks}', 2, 0, 5),
      'regrow_heal_ratio', public.raid_hydra_num(p_metadata#>>'{hydra_v1,regrow,heal_ratio}', 0.02, 0, 0.2),
      'regrow_afflict_bonus', public.raid_hydra_num(p_metadata#>>'{hydra_v1,regrow,afflict_bonus_seconds}', 1, 0, 10),
      'regrow_video_seconds', public.raid_hydra_num(p_metadata#>>'{hydra_v1,regrow,video_seconds}', 6, 1, 30),
      'heads', CASE WHEN jsonb_typeof(p_metadata#>'{hydra_v1,heads}')='array' THEN p_metadata#>'{hydra_v1,heads}' ELSE public.raid_hydra_default_heads() END)
  ELSE jsonb_build_object('enabled', false) END;
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_kind(p_config jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE upper(btrim(COALESCE(p_config->>'hydra_kind','')))
    WHEN 'CAUTERIZE' THEN 'HYDRA_CAUTERIZE'
    WHEN 'FATE_MARK' THEN 'HYDRA_FATE'
    ELSE NULL END;
$function$;

-- 자라난 머리 수만큼 보스 일반 공격이 세진다
CREATE OR REPLACE FUNCTION public.raid_hydra_attack_factor(p_raid_id bigint)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_meta jsonb; v_cfg jsonb; v_stacks integer;
BEGIN
  SELECT r.metadata INTO v_meta FROM public.raids r WHERE r.id = p_raid_id;
  v_cfg := public.raid_hydra_config(v_meta);
  IF NOT (v_cfg->>'enabled')::boolean THEN RETURN 1; END IF;
  SELECT COALESCE(NULLIF(cs.metadata->>'hydra_regrow_stacks','')::integer, 0) INTO v_stacks FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id;
  RETURN 1 + GREATEST(0, COALESCE(v_stacks, 0)) * (v_cfg->>'regrow_attack_bonus')::numeric;
END;
$function$;

-- ---------------------------------------------------------------------
-- 2) 서 있는 칸 바꾸기 (학생)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hydra_set_lane(p_raid_id bigint, p_lane integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_student integer; v_pid bigint; v_lane smallint; v_changed timestamptz;
BEGIN
  IF p_lane IS NULL OR p_lane < 1 OR p_lane > 3 THEN RAISE EXCEPTION 'Lane must be 1, 2 or 3' USING ERRCODE = 'P0213'; END IF;
  v_student := public.raid_current_student_for_raid(p_raid_id);
  SELECT rp.id INTO v_pid FROM public.raid_participants rp WHERE rp.raid_id = p_raid_id AND rp.student_id = v_student;
  IF v_pid IS NULL THEN RAISE EXCEPTION 'Raid participant snapshot not found' USING ERRCODE = 'P0202'; END IF;
  INSERT INTO public.raid_hydra_players(participant_id, raid_id, lane, lane_changed_at)
  VALUES (v_pid, p_raid_id, p_lane, clock_timestamp())
  ON CONFLICT (participant_id) DO UPDATE
     SET lane = EXCLUDED.lane,
         lane_changed_at = CASE WHEN public.raid_hydra_players.lane <> EXCLUDED.lane THEN EXCLUDED.lane_changed_at ELSE public.raid_hydra_players.lane_changed_at END,
         updated_at = now()
  RETURNING lane, lane_changed_at INTO v_lane, v_changed;
  RETURN jsonb_build_object('lane', v_lane, 'lane_changed_at', v_changed, 'server_now', clock_timestamp());
END;
$function$;
GRANT EXECUTE ON FUNCTION public.raid_hydra_set_lane(bigint, integer) TO authenticated;

-- ---------------------------------------------------------------------
-- 3) 세 갈래 브레스 진행 (raid_combat_tick 안에서 호출)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hydra_plan_breaths(p_cfg jsonb, p_first_telegraph timestamptz, p_enrage boolean, p_last_head text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_heads text[] := ARRAY['GREEN','BLUE','PURPLE']; v_h1 text; v_h2 text; v_tel numeric; v_plan jsonb; v_t2 timestamptz;
BEGIN
  SELECT h INTO v_h1 FROM unnest(v_heads) h WHERE h IS DISTINCT FROM p_last_head ORDER BY random() LIMIT 1;
  v_tel := CASE WHEN p_enrage THEN (p_cfg->>'enrage_telegraph')::numeric ELSE (p_cfg->>'telegraph')::numeric END;
  v_plan := jsonb_build_array(jsonb_build_object('head', v_h1, 'telegraph_at', p_first_telegraph,
              'fire_at', p_first_telegraph + make_interval(secs => v_tel::double precision), 'telegraph_seconds', v_tel));
  IF p_enrage AND COALESCE((p_cfg->>'enrage_double')::boolean, true) THEN
    SELECT h INTO v_h2 FROM unnest(v_heads) h WHERE h <> v_h1 ORDER BY random() LIMIT 1;
    v_t2 := p_first_telegraph + make_interval(secs => (v_tel + (p_cfg->>'double_gap')::numeric)::double precision);
    v_plan := v_plan || jsonb_build_array(jsonb_build_object('head', v_h2, 'telegraph_at', v_t2,
              'fire_at', v_t2 + make_interval(secs => v_tel::double precision), 'telegraph_seconds', v_tel));
  END IF;
  RETURN v_plan;
END;
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_shift_plan(p_plan jsonb, p_secs numeric)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(jsonb_agg(e || jsonb_build_object(
           'telegraph_at', (e->>'telegraph_at')::timestamptz + make_interval(secs => p_secs::double precision),
           'fire_at', (e->>'fire_at')::timestamptz + make_interval(secs => p_secs::double precision)) ORDER BY ord), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE(p_plan, '[]'::jsonb)) WITH ORDINALITY t(e, ord);
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_breath_tick(p_raid_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_raid public.raids%ROWTYPE; v_cs public.raid_combat_states%ROWTYPE; v_cfg jsonb; v_st jsonb; v_plan jsonb; v_e jsonb;
  v_now timestamptz := clock_timestamp(); v_last_seen timestamptz; v_gap numeric; v_head text; v_fire_at timestamptz; v_tel_at timestamptz;
  v_present integer := 0; v_threshold integer := 0; v_lanes integer[] := ARRAY[]::integer[]; v_hit_ids bigint[] := ARRAY[]::bigint[];
  v_c1 integer := 0; v_c2 integer := 0; v_c3 integer := 0; v_afflict numeric; v_stacks integer := 0; v_seq integer := 0;
  v_result jsonb := NULL; v_enrage boolean := false; v_i integer;
  v_ids bigint[]; v_lns integer[]; v_chg timestamptz[]; v_aff boolean[]; v_dodge_ids bigint[] := ARRAY[]::bigint[];
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN NULL; END IF;
  v_cfg := public.raid_hydra_config(v_raid.metadata);
  IF NOT (v_cfg->>'enabled')::boolean OR NOT (v_cfg->>'breath_enabled')::boolean THEN RETURN NULL; END IF;
  IF v_raid.starts_at IS NOT NULL AND v_raid.starts_at > v_now THEN RETURN NULL; END IF;
  SELECT * INTO v_cs FROM public.raid_combat_states WHERE raid_id = p_raid_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_enrage := COALESCE(v_cs.enrage_active, false);
  v_stacks := GREATEST(0, COALESCE(NULLIF(v_cs.metadata->>'hydra_regrow_stacks','')::integer, 0));
  v_st := COALESCE(v_cs.metadata->'hydra_breath', '{}'::jsonb);
  v_plan := CASE WHEN jsonb_typeof(v_st->'plan') = 'array' THEN v_st->'plan' ELSE '[]'::jsonb END;
  v_seq := COALESCE(NULLIF(v_st->>'seq','')::integer, 0);

  -- 격돌·주문 각인·일시정지로 틱이 멈춰 있던 만큼 일정을 뒤로 민다
  v_last_seen := NULLIF(v_st->>'last_seen','')::timestamptz;
  IF v_last_seen IS NOT NULL THEN
    v_gap := EXTRACT(EPOCH FROM (v_now - v_last_seen));
    IF v_gap > 6 AND jsonb_array_length(v_plan) > 0 THEN v_plan := public.raid_hydra_shift_plan(v_plan, v_gap - 1); END IF;
  END IF;

  IF jsonb_array_length(v_plan) = 0 THEN
    IF v_seq = 0 AND NOT (v_st ? 'last') THEN
      v_tel_at := GREATEST(v_now + interval '2 seconds', COALESCE(v_raid.starts_at, v_now) + make_interval(secs => (v_cfg->>'first_delay')::double precision));
    ELSE
      v_tel_at := v_now + make_interval(secs => GREATEST(3, (v_cfg->>'interval')::numeric - (v_cfg->>'telegraph')::numeric)::double precision);
    END IF;
    v_plan := public.raid_hydra_plan_breaths(v_cfg, v_tel_at, v_enrage, v_st->>'last_head');
  ELSE
    v_e := v_plan->0;
    v_fire_at := (v_e->>'fire_at')::timestamptz;
    IF v_now >= v_fire_at THEN
      IF v_now > v_fire_at + interval '4 seconds' THEN
        -- 오래 밀린 브레스는 쏘지 않고 전조부터 다시 보여 준다
        v_plan := public.raid_hydra_shift_plan(v_plan, EXTRACT(EPOCH FROM (v_now - (v_e->>'telegraph_at')::timestamptz)));
      ELSE
        v_head := v_e->>'head';
        v_tel_at := (v_e->>'telegraph_at')::timestamptz;
        v_afflict := (v_cfg->>'afflict_seconds')::numeric + v_stacks * (v_cfg->>'regrow_afflict_bonus')::numeric;
        SELECT COALESCE(array_agg(rp.id ORDER BY rp.id), ARRAY[]::bigint[]),
               COALESCE(array_agg(COALESCE(hp.lane, 2)::integer ORDER BY rp.id), ARRAY[]::integer[]),
               COALESCE(array_agg(hp.lane_changed_at ORDER BY rp.id), ARRAY[]::timestamptz[]),
               COALESCE(array_agg(COALESCE(hp.afflicted_until > v_now, false) ORDER BY rp.id), ARRAY[]::boolean[])
          INTO v_ids, v_lns, v_chg, v_aff
          FROM public.raid_participants rp
          LEFT JOIN public.raid_hydra_players hp ON hp.participant_id = rp.id
         WHERE rp.raid_id = p_raid_id AND NOT COALESCE(rp.attack_blocked, false)
           AND (rp.last_attack_at > v_now - make_interval(secs => (v_cfg->>'present_seconds')::double precision)
             OR hp.lane_changed_at > v_now - make_interval(secs => (v_cfg->>'present_seconds')::double precision));
        v_present := COALESCE(cardinality(v_ids), 0);
        FOR v_i IN 1..v_present LOOP
          IF v_lns[v_i] = 1 THEN v_c1 := v_c1 + 1; ELSIF v_lns[v_i] = 2 THEN v_c2 := v_c2 + 1; ELSE v_c3 := v_c3 + 1; END IF;
        END LOOP;
        v_threshold := GREATEST(2, CEIL(v_present * (v_cfg->>'crowd_ratio')::numeric)::integer);
        IF v_head = 'GREEN' THEN
          v_lanes := ARRAY[1, 2];
        ELSIF v_head = 'BLUE' THEN
          v_lanes := ARRAY[]::integer[];
          IF v_c1 >= v_threshold THEN v_lanes := v_lanes || 1; END IF;
          IF v_c2 >= v_threshold THEN v_lanes := v_lanes || 2; END IF;
          IF v_c3 >= v_threshold THEN v_lanes := v_lanes || 3; END IF;
        ELSE
          v_lanes := ARRAY[]::integer[];
        END IF;
        FOR v_i IN 1..v_present LOOP
          IF NOT v_aff[v_i] AND (
               (v_head = 'PURPLE' AND (v_chg[v_i] IS NULL OR v_chg[v_i] < v_tel_at))
            OR (v_head <> 'PURPLE' AND v_lns[v_i] = ANY(v_lanes))) THEN
            v_hit_ids := v_hit_ids || v_ids[v_i];
          ELSIF NOT v_aff[v_i] THEN
            v_dodge_ids := v_dodge_ids || v_ids[v_i];
          END IF;
        END LOOP;
        IF cardinality(v_hit_ids) > 0 THEN
          INSERT INTO public.raid_hydra_players(participant_id, raid_id, afflicted_until, afflict_kind, breath_hits)
          SELECT h, p_raid_id, v_now + make_interval(secs => v_afflict::double precision), v_head, 1 FROM unnest(v_hit_ids) h
          ON CONFLICT (participant_id) DO UPDATE
             SET afflicted_until = EXCLUDED.afflicted_until, afflict_kind = EXCLUDED.afflict_kind,
                 breath_hits = public.raid_hydra_players.breath_hits + 1, updated_at = now();
        END IF;
        IF cardinality(v_dodge_ids) > 0 THEN
          UPDATE public.raid_hydra_players hp SET breath_dodges = hp.breath_dodges + 1, updated_at = now()
           WHERE hp.participant_id = ANY(v_dodge_ids);
        END IF;
        v_seq := v_seq + 1;
        v_result := jsonb_build_object('seq', v_seq, 'head', v_head, 'lanes', to_jsonb(v_lanes), 'hit_ids', to_jsonb(v_hit_ids),
          'hit_count', cardinality(v_hit_ids), 'present', v_present, 'threshold', v_threshold,
          'counts', jsonb_build_object('1', v_c1, '2', v_c2, '3', v_c3), 'telegraph_at', v_tel_at, 'fired_at', v_now,
          'afflict_seconds', v_afflict);
        INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
        VALUES (p_raid_id, 'HYDRA_BREATH', cardinality(v_hit_ids), v_result - 'hit_ids');
        v_st := v_st || jsonb_build_object('seq', v_seq, 'last', v_result, 'last_head', v_head);
        v_plan := v_plan - 0;
        IF jsonb_array_length(v_plan) = 0 THEN
          v_plan := public.raid_hydra_plan_breaths(v_cfg,
            v_now + make_interval(secs => GREATEST(3, (v_cfg->>'interval')::numeric - (v_cfg->>'telegraph')::numeric)::double precision),
            v_enrage, v_head);
        END IF;
      END IF;
    END IF;
  END IF;

  v_st := v_st || jsonb_build_object('plan', v_plan, 'last_seen', v_now);
  UPDATE public.raid_combat_states SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('hydra_breath', v_st)
   WHERE raid_id = p_raid_id;
  RETURN v_result;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'raid_hydra_breath_tick(%) failed: %', p_raid_id, SQLERRM;
  RETURN jsonb_build_object('error', SQLERRM);
END;
$function$;

-- ---------------------------------------------------------------------
-- 4) 패턴 시작 상태 (raid_advance_patterns 에서 호출)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hydra_fire_bonus(p_raid_id bigint, p_scale numeric, p_cap numeric)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH m AS (
    SELECT rp.id AS pid, (mem->>'character_id')::bigint AS cid, GREATEST(0, COALESCE(NULLIF(mem->>'effective_power','')::numeric, NULLIF(mem->>'raid_power','')::numeric, 0)) AS ep
      FROM public.raid_participants rp
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(rp.snapshot_element_effect->'squads') = 'array' THEN rp.snapshot_element_effect->'squads' ELSE '[]'::jsonb END) sq
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(sq->'members') = 'array' THEN sq->'members' ELSE '[]'::jsonb END) mem
     WHERE rp.raid_id = p_raid_id
    UNION ALL
    SELECT rp.id, rp.snapshot_equipped_character_id, 1
      FROM public.raid_participants rp
     WHERE rp.raid_id = p_raid_id AND jsonb_typeof(rp.snapshot_element_effect->'squads') IS DISTINCT FROM 'array'
       AND rp.snapshot_equipped_character_id IS NOT NULL
  ), s AS (
    SELECT m.pid,
           SUM(m.ep * CASE WHEN p.primary_element = 'FIRE' THEN 1 WHEN p.secondary_element = 'FIRE' THEN 0.5 ELSE 0 END) / NULLIF(SUM(m.ep), 0) AS share
      FROM m LEFT JOIN public.character_element_profiles p ON p.character_id = m.cid
     GROUP BY m.pid
  )
  SELECT COALESCE(jsonb_object_agg(pid::text, ROUND(LEAST(p_cap, 1 + p_scale * share), 2)) FILTER (WHERE share > 0.001), '{}'::jsonb)
    FROM s;
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_pattern_init_state(p_raid_id bigint, p_pattern_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_p public.raid_patterns%ROWTYPE; v_raid public.raids%ROWTYPE; v_kind text; v_cfg jsonb; v_heads jsonb; v_h jsonb;
  v_head jsonb; v_stump jsonb; v_targets jsonb; v_assign jsonb := '{}'::jsonb; v_now timestamptz := clock_timestamp();
  v_keys text[]; v_power jsonb := '{}'::jsonb; v_count jsonb := '{}'::jsonb; v_i integer := 0; v_k text; v_avg numeric; v_base numeric;
  v_row record; v_n integer := 0; v_out jsonb := '[]'::jsonb; v_item jsonb; v_gp numeric; v_gc integer;
BEGIN
  SELECT * INTO v_p FROM public.raid_patterns WHERE id = p_pattern_id AND raid_id = p_raid_id;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  v_kind := public.raid_hydra_kind(v_p.config);
  v_cfg := COALESCE(v_p.config, '{}'::jsonb);
  v_heads := CASE WHEN jsonb_typeof(v_cfg->'heads') = 'array' AND jsonb_array_length(v_cfg->'heads') > 0 THEN v_cfg->'heads'
                  ELSE public.raid_hydra_config(v_raid.metadata)->'heads' END;

  IF v_kind = 'HYDRA_CAUTERIZE' THEN
    SELECT value INTO v_h FROM jsonb_array_elements(v_heads) ORDER BY random() LIMIT 1;
    v_head := public.raid_e3_build_targets(jsonb_build_array((v_h - 'stump') || jsonb_build_object('hp_ratio', public.raid_hydra_num(v_cfg->>'head_hp_ratio', 0.015, 0.0005, 0.2))),
                v_raid.max_hp, 0.015, false)->0;
    v_stump := public.raid_e3_build_targets(jsonb_build_array(
                 COALESCE(v_h->'stump', jsonb_build_object('x', (v_h->>'x')::numeric, 'y', (v_h->>'y')::numeric + 0.1, 'width', v_h->'width', 'height', v_h->'height'))
                 || jsonb_build_object('key', (v_h->>'key') || '_STUMP', 'label', COALESCE(v_h#>>'{stump,label}', '잘린 목'),
                                       'hp_ratio', public.raid_hydra_num(v_cfg->>'stump_hp_ratio', 0.012, 0.0005, 0.2))),
                 v_raid.max_hp, 0.012, false)->0;
    RETURN jsonb_build_object('hydra_kind', 'CAUTERIZE', 'stage', 'CUT', 'head', v_head, 'stump', v_stump,
      'head_key', v_h->>'key', 'head_color', v_h->>'color',
      'burn_seconds', public.raid_hydra_num(v_cfg->>'burn_seconds', 5, 1, 30),
      'warning_seconds', public.raid_hydra_num(v_cfg->>'warning_seconds', 1.5, 0, 10),
      'success_bonus_damage_ratio', public.raid_hydra_num(v_cfg->>'success_bonus_damage_ratio', 0.015, 0, 0.2),
      'groggy_seconds', public.raid_hydra_num(v_cfg->>'groggy_seconds', 4, 0, 20),
      'groggy_multiplier', public.raid_hydra_num(v_cfg->>'groggy_multiplier', 1.3, 1, 5),
      'fire_bonus', public.raid_hydra_fire_bonus(p_raid_id, public.raid_hydra_num(v_cfg->>'fire_bonus_scale', 2.5, 0, 20), public.raid_hydra_num(v_cfg->>'fire_bonus_cap', 2, 1, 10)),
      'fire_bonus_cap', public.raid_hydra_num(v_cfg->>'fire_bonus_cap', 2, 1, 10));
  END IF;

  IF v_kind = 'HYDRA_FATE' THEN
    SELECT array_agg(value->>'key' ORDER BY ord) INTO v_keys FROM jsonb_array_elements(v_heads) WITH ORDINALITY t(value, ord);
    FOREACH v_k IN ARRAY v_keys LOOP
      v_power := v_power || jsonb_build_object(v_k, 0); v_count := v_count || jsonb_build_object(v_k, 0);
    END LOOP;
    -- 지금 싸우고 있는 학생을 공명력 순으로 뱀 모양(1·2·3·3·2·1…)으로 나눠 머리마다 힘이 비슷하게
    FOR v_row IN
      SELECT rp.id, GREATEST(1, rp.snapshot_raid_power) AS pw
        FROM public.raid_participants rp
       WHERE rp.raid_id = p_raid_id AND NOT COALESCE(rp.attack_blocked, false)
         AND (rp.last_attack_at > v_now - interval '40 seconds'
              OR NOT EXISTS (SELECT 1 FROM public.raid_participants x WHERE x.raid_id = p_raid_id AND x.last_attack_at > v_now - interval '40 seconds'))
       ORDER BY rp.snapshot_raid_power DESC, random()
    LOOP
      v_k := v_keys[CASE WHEN (v_i / array_length(v_keys, 1)) % 2 = 0 THEN (v_i % array_length(v_keys, 1)) + 1
                         ELSE array_length(v_keys, 1) - (v_i % array_length(v_keys, 1)) END];
      v_assign := v_assign || jsonb_build_object(v_row.id::text, v_k);
      v_power := jsonb_set(v_power, ARRAY[v_k], to_jsonb((v_power->>v_k)::numeric + v_row.pw));
      v_count := jsonb_set(v_count, ARRAY[v_k], to_jsonb((v_count->>v_k)::integer + 1));
      v_i := v_i + 1;
    END LOOP;
    v_n := v_i;
    SELECT AVG((value)::numeric) INTO v_avg FROM jsonb_each_text(v_power) WHERE (value)::numeric > 0;
    v_base := v_raid.max_hp::numeric * public.raid_hydra_num(v_cfg->>'head_hp_ratio', 0.01, 0.0005, 0.2);
    v_targets := public.raid_e3_build_targets(v_heads, v_raid.max_hp, 0.01, false);
    FOR v_item IN SELECT value FROM jsonb_array_elements(v_targets) LOOP
      v_k := v_item->>'key';
      v_gp := COALESCE((v_power->>v_k)::numeric, 0); v_gc := COALESCE((v_count->>v_k)::integer, 0);
      v_item := v_item || jsonb_build_object(
        'max_hp', GREATEST(1, ROUND(v_base * CASE WHEN v_gp > 0 AND v_avg > 0 THEN v_gp / v_avg ELSE 1 END))::bigint,
        'current_hp', GREATEST(1, ROUND(v_base * CASE WHEN v_gp > 0 AND v_avg > 0 THEN v_gp / v_avg ELSE 1 END))::bigint,
        'members', v_gc, 'open', v_gc = 0);
      v_out := v_out || jsonb_build_array(v_item);
    END LOOP;
    RETURN jsonb_build_object('hydra_kind', 'FATE_MARK', 'heads', v_out, 'assign', v_assign, 'assigned_count', v_n,
      'lock_seconds', public.raid_hydra_num(v_cfg->>'lock_seconds', 3, 0.5, 15),
      'warning_seconds', public.raid_hydra_num(v_cfg->>'warning_seconds', 3, 0, 10),
      'success_bonus_damage_ratio', public.raid_hydra_num(v_cfg->>'success_bonus_damage_ratio', 0.015, 0, 0.2),
      'groggy_seconds', public.raid_hydra_num(v_cfg->>'groggy_seconds', 4, 0, 20),
      'groggy_multiplier', public.raid_hydra_num(v_cfg->>'groggy_multiplier', 1.3, 1, 5));
  END IF;
  RETURN '{}'::jsonb;
END;
$function$;

-- ---------------------------------------------------------------------
-- 5) 목이 다시 자라거나(실패) 태워 없앰(성공)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hydra_on_fail(p_raid_id bigint, p_pattern_id bigint, p_run_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_raid public.raids%ROWTYPE; v_p public.raid_patterns%ROWTYPE; v_cfg jsonb; v_stacks integer; v_new integer; v_heal bigint; v_after bigint; v_run_state jsonb;
BEGIN
  SELECT * INTO v_p FROM public.raid_patterns WHERE id = p_pattern_id;
  IF public.raid_hydra_kind(v_p.config) IS DISTINCT FROM 'HYDRA_CAUTERIZE' THEN RETURN; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN; END IF;
  v_cfg := public.raid_hydra_config(v_raid.metadata);
  IF NOT (v_cfg->>'enabled')::boolean THEN RETURN; END IF;
  SELECT state INTO v_run_state FROM public.raid_pattern_runs WHERE id = p_run_id;
  SELECT COALESCE(NULLIF(cs.metadata->>'hydra_regrow_stacks','')::integer, 0) INTO v_stacks FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id FOR UPDATE;
  v_new := LEAST((v_cfg->>'regrow_max_stacks')::integer, COALESCE(v_stacks, 0) + 1);
  v_after := LEAST(v_raid.max_hp, v_raid.current_hp + ROUND(v_raid.max_hp::numeric * (v_cfg->>'regrow_heal_ratio')::numeric)::bigint);
  v_heal := GREATEST(0, v_after - v_raid.current_hp);
  IF v_heal > 0 THEN UPDATE public.raids SET current_hp = v_after, updated_at = now() WHERE id = p_raid_id; END IF;
  UPDATE public.raid_combat_states
     SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('hydra_regrow_stacks', v_new,
           'hydra_last_regrow', jsonb_build_object('at', clock_timestamp(), 'stacks', v_new, 'heal', v_heal,
             'head_key', v_run_state->>'head_key', 'stage', v_run_state->>'stage')),
         updated_at = now()
   WHERE raid_id = p_raid_id;
  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (p_raid_id, 'HYDRA_REGROW', v_heal, jsonb_build_object('pattern_id', p_pattern_id, 'pattern_run_id', p_run_id,
    'stacks_before', COALESCE(v_stacks, 0), 'stacks', v_new, 'head_count', 3 + v_new, 'boss_hp_before', v_raid.current_hp, 'boss_hp_after', v_after,
    'head_key', v_run_state->>'head_key', 'stage', v_run_state->>'stage'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.raid_hydra_on_burn(p_raid_id bigint, p_pattern_id bigint, p_run_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_stacks integer; v_new integer; v_state jsonb;
BEGIN
  SELECT state INTO v_state FROM public.raid_pattern_runs WHERE id = p_run_id;
  SELECT COALESCE(NULLIF(cs.metadata->>'hydra_regrow_stacks','')::integer, 0) INTO v_stacks FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id FOR UPDATE;
  v_new := GREATEST(0, COALESCE(v_stacks, 0) - 1);
  UPDATE public.raid_combat_states
     SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('hydra_regrow_stacks', v_new,
           'hydra_last_burn', jsonb_build_object('at', clock_timestamp(), 'stacks', v_new, 'removed', COALESCE(v_stacks, 0) > 0, 'head_key', v_state->>'head_key')),
         updated_at = now()
   WHERE raid_id = p_raid_id;
  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (p_raid_id, 'HYDRA_HEAD_BURNED', 0, jsonb_build_object('pattern_id', p_pattern_id, 'pattern_run_id', p_run_id,
    'stacks_before', COALESCE(v_stacks, 0), 'stacks', v_new, 'head_count', 3 + v_new, 'removed_regrown', COALESCE(v_stacks, 0) > 0, 'head_key', v_state->>'head_key'));
END;
$function$;

-- ---------------------------------------------------------------------
-- 6) 화면용 공개 상태 (학생: 내 칸·내 상태 포함 / 중계: NULL)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hydra_public_state(p_raid_id bigint, p_participant_id bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_meta jsonb; v_cfg jsonb; v_cs jsonb; v_now timestamptz := clock_timestamp(); v_me jsonb := NULL;
        v_c1 integer := 0; v_c2 integer := 0; v_c3 integer := 0; v_n integer := 0; v_stacks integer := 0;
BEGIN
  SELECT r.metadata INTO v_meta FROM public.raids r WHERE r.id = p_raid_id;
  v_cfg := public.raid_hydra_config(v_meta);
  IF NOT (v_cfg->>'enabled')::boolean THEN RETURN NULL; END IF;
  SELECT cs.metadata INTO v_cs FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id;
  v_cs := COALESCE(v_cs, '{}'::jsonb);
  v_stacks := GREATEST(0, COALESCE(NULLIF(v_cs->>'hydra_regrow_stacks','')::integer, 0));
  SELECT count(*), count(*) FILTER (WHERE COALESCE(hp.lane, 2) = 1), count(*) FILTER (WHERE COALESCE(hp.lane, 2) = 2), count(*) FILTER (WHERE COALESCE(hp.lane, 2) = 3)
    INTO v_n, v_c1, v_c2, v_c3
    FROM public.raid_participants rp LEFT JOIN public.raid_hydra_players hp ON hp.participant_id = rp.id
   WHERE rp.raid_id = p_raid_id AND NOT COALESCE(rp.attack_blocked, false)
     AND (rp.last_attack_at > v_now - make_interval(secs => (v_cfg->>'present_seconds')::double precision)
       OR hp.lane_changed_at > v_now - make_interval(secs => (v_cfg->>'present_seconds')::double precision));
  IF p_participant_id IS NOT NULL THEN
    SELECT jsonb_build_object('participant_id', p_participant_id, 'lane', COALESCE(hp.lane, 2), 'lane_changed_at', hp.lane_changed_at,
             'afflicted_until', hp.afflicted_until, 'afflict_kind', hp.afflict_kind, 'fate_locked_until', hp.fate_locked_until,
             'breath_hits', COALESCE(hp.breath_hits, 0), 'breath_dodges', COALESCE(hp.breath_dodges, 0))
      INTO v_me FROM (SELECT 1) one LEFT JOIN public.raid_hydra_players hp ON hp.participant_id = p_participant_id;
  END IF;
  RETURN jsonb_build_object(
    'enabled', true, 'heads', v_cfg->'heads', 'regrow_stacks', v_stacks, 'head_count', 3 + v_stacks,
    'attack_factor', 1 + v_stacks * (v_cfg->>'regrow_attack_bonus')::numeric,
    'last_regrow', v_cs->'hydra_last_regrow', 'last_burn', v_cs->'hydra_last_burn',
    'regrow_video_seconds', (v_cfg->>'regrow_video_seconds')::numeric,
    'breath', jsonb_build_object('enabled', (v_cfg->>'breath_enabled')::boolean,
       'plan', COALESCE(v_cs#>'{hydra_breath,plan}', '[]'::jsonb), 'last', v_cs#>'{hydra_breath,last}',
       'seq', COALESCE(NULLIF(v_cs#>>'{hydra_breath,seq}','')::integer, 0),
       'crowd_ratio', (v_cfg->>'crowd_ratio')::numeric,
       'crowd_threshold', GREATEST(2, CEIL(v_n * (v_cfg->>'crowd_ratio')::numeric)::integer)),
    'lanes', jsonb_build_object('1', v_c1, '2', v_c2, '3', v_c3, 'present', v_n),
    'me', v_me,
    'server_now', v_now);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('enabled', true, 'error', SQLERRM);
END;
$function$;

-- ---------------------------------------------------------------------
-- 7) 기존 함수에 연결 (문자열 위치를 정확히 1번씩 찾아 끼워 넣는다)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.hydra_patch(p_src text, p_old text, p_new text, p_name text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE v_count integer;
BEGIN
  v_count := (length(p_src) - length(replace(p_src, p_old, ''))) / NULLIF(length(p_old), 0);
  IF v_count IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION '%: 끼워 넣을 위치를 정확히 찾지 못했습니다(찾은 수 %). 아무것도 바꾸지 않았습니다. [%]', p_name, v_count, left(p_old, 80);
  END IF;
  RETURN replace(p_src, p_old, p_new);
END;
$f$;

DO $patch$
DECLARE v_src text;
BEGIN
  -- 7-1) submit_raid_tap_batch
  v_src := pg_get_functiondef('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure);
  IF position('/*HYDRA_V1:' in v_src) = 0 THEN
    v_src := pg_temp.hydra_patch(v_src, '/*HP_LOCK_V1:vars*/',
      '/*HYDRA_V1:vars*/ v_hydra_afflicted boolean:=false; v_hydra_fate_locked boolean:=false; v_hydra_lock_me boolean:=false; v_hydra_ends timestamptz:=NULL; v_hydra_cut boolean:=false; v_hydra_burned boolean:=false; v_hydra_fire numeric:=1; v_hydra_mykey text:=NULL; v_hydra_mine_hp bigint:=NULL; v_hydra_standby boolean:=false; /*HP_LOCK_V1:vars*/', 'tap:vars');
    v_src := pg_temp.hydra_patch(v_src,
      '          v_pattern_type:=CASE WHEN v_pattern.pattern_type=''BOSS_STRIKE'' THEN ''ULTIMATE'' ELSE v_pattern.pattern_type END;',
      '          v_pattern_type:=COALESCE(public.raid_hydra_kind(v_pattern.config) /*HYDRA_V1:type*/,CASE WHEN v_pattern.pattern_type=''BOSS_STRIKE'' THEN ''ULTIMATE'' ELSE v_pattern.pattern_type END);', 'tap:type');
    v_src := pg_temp.hydra_patch(v_src, '  /*HP_LOCK_V1:setup*/',
      E'  /*HYDRA_V1:setup*/\n'
      || E'  IF COALESCE((v_raid.metadata->''hydra_v1''->>''enabled'')::boolean,false) THEN\n'
      || E'    SELECT COALESCE(hp.afflicted_until>v_now,false),COALESCE(hp.fate_locked_until>v_now,false) INTO v_hydra_afflicted,v_hydra_fate_locked FROM public.raid_hydra_players hp WHERE hp.participant_id=v_participant.id;\n'
      || E'    v_hydra_afflicted:=COALESCE(v_hydra_afflicted,false); v_hydra_fate_locked:=COALESCE(v_hydra_fate_locked,false);\n'
      || E'  END IF;\n'
      || E'  IF v_pattern_active AND v_pattern_type IN (''HYDRA_CAUTERIZE'',''HYDRA_FATE'') THEN\n'
      || E'    v_hydra_standby:=v_now<v_pattern_run.started_at+make_interval(secs=>COALESCE(NULLIF(v_pattern_state->>''warning_seconds'','''')::numeric,0)::double precision);\n'
      || E'    v_hydra_mykey:=v_pattern_state->''assign''->>(v_participant.id::text);\n'
      || E'    v_hydra_fire:=COALESCE(NULLIF(v_pattern_state->''fire_bonus''->>(v_participant.id::text),'''')::numeric,1);\n'
      || E'  END IF;\n'
      || '  /*HP_LOCK_V1:setup*/', 'tap:setup');
    v_src := pg_temp.hydra_patch(v_src, '    IF v_accepted>=v_rate_available THEN',
      E'    /*HYDRA_V1:blocked*/\n'
      || E'    IF v_hydra_afflicted OR v_hydra_fate_locked THEN\n'
      || E'      v_rejected:=v_rejected+1;\n'
      || E'      v_results:=v_results||jsonb_build_array(jsonb_build_object(''accepted'',false,''reason'',CASE WHEN v_hydra_afflicted THEN ''HYDRA_BREATH'' ELSE ''HYDRA_FATE_LOCKED'' END));\n'
      || E'      CONTINUE;\n'
      || E'    END IF;\n'
      || '    IF v_accepted>=v_rate_available THEN', 'tap:blocked');
    v_src := pg_temp.hydra_patch(v_src,
      E'    ELSE\n      v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;\n    END IF;\n\n    /*HP_LOCK_V1:floor*/',
      E'    /*HYDRA_V1:cauterize*/\n'
      || E'    ELSIF v_pattern_type=''HYDRA_CAUTERIZE'' THEN\n'
      || E'      IF v_hydra_standby THEN\n'
      || E'        v_pattern_effect:=''HYDRA_STANDBY'';\n'
      || E'      ELSIF COALESCE(v_pattern_state->>''stage'',''CUT'')=''CUT'' THEN\n'
      || E'        v_targets:=jsonb_build_array(v_pattern_state->''head'');\n'
      || E'        v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);\n'
      || E'        IF v_target_index>=0 AND COALESCE(NULLIF((v_targets->0)->>''current_hp'','''')::bigint,0)>0 THEN\n'
      || E'          v_target_result:=public.raid_e3_damage_target(v_targets,0,v_damage);\n'
      || E'          v_targets:=v_target_result->''targets''; v_objective_damage:=COALESCE((v_target_result->>''effective_damage'')::bigint,0);\n'
      || E'          v_target_key:=v_target_result->>''key''; v_target_label:=v_target_result->>''label''; v_target_destroyed:=COALESCE((v_target_result->>''destroyed'')::boolean,false);\n'
      || E'          v_pattern_state:=jsonb_set(v_pattern_state,''{head}'',v_targets->0,false); v_pattern_effect:=''HYDRA_HEAD_HIT'';\n'
      || E'          IF v_target_destroyed THEN\n'
      || E'            v_hydra_ends:=v_now+make_interval(secs=>GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>''burn_seconds'','''')::numeric,5))::double precision);\n'
      || E'            v_pattern_state:=v_pattern_state||jsonb_build_object(''stage'',''BURN'',''cut_at'',v_now,''burn_until'',v_hydra_ends);\n'
      || E'            v_hydra_cut:=true; v_pattern_effect:=''HYDRA_HEAD_CUT'';\n'
      || E'          END IF;\n'
      || E'        ELSE\n'
      || E'          v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;\n'
      || E'        END IF;\n'
      || E'      ELSE\n'
      || E'        v_targets:=jsonb_build_array(v_pattern_state->''stump'');\n'
      || E'        v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);\n'
      || E'        IF v_target_index>=0 AND COALESCE(NULLIF((v_targets->0)->>''current_hp'','''')::bigint,0)>0 THEN\n'
      || E'          v_target_result:=public.raid_e3_damage_target(v_targets,0,GREATEST(1::bigint,ROUND(v_damage::numeric*v_hydra_fire)::bigint));\n'
      || E'          v_targets:=v_target_result->''targets''; v_objective_damage:=COALESCE((v_target_result->>''effective_damage'')::bigint,0);\n'
      || E'          v_target_key:=v_target_result->>''key''; v_target_label:=v_target_result->>''label''; v_target_destroyed:=COALESCE((v_target_result->>''destroyed'')::boolean,false);\n'
      || E'          v_pattern_state:=jsonb_set(v_pattern_state,''{stump}'',v_targets->0,false);\n'
      || E'          v_pattern_effect:=CASE WHEN v_hydra_fire>1.001 THEN ''HYDRA_BURN_FIRE'' ELSE ''HYDRA_BURN'' END; v_pattern_multiplier:=v_hydra_fire;\n'
      || E'          IF v_target_destroyed THEN\n'
      || E'            v_bonus_damage:=LEAST(v_hp_working,GREATEST(0::bigint,ROUND(v_raid.max_hp::numeric*GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>''success_bonus_damage_ratio'','''')::numeric,0.015)))::bigint));\n'
      || E'            v_hp_working:=v_hp_working-v_bonus_damage;\n'
      || E'            v_pattern_success:=true; v_success_type:=''HYDRA_CAUTERIZE''; v_hydra_burned:=true;\n'
      || E'            v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>''groggy_seconds'','''')::numeric,4));\n'
      || E'            v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>''groggy_multiplier'','''')::numeric,1.3));\n'
      || E'            v_success_result:=jsonb_build_object(''head_key'',v_pattern_state->>''head_key'',''bonus_boss_damage'',v_bonus_damage);\n'
      || E'            v_pattern_active:=false;\n'
      || E'          END IF;\n'
      || E'        ELSE\n'
      || E'          v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;\n'
      || E'        END IF;\n'
      || E'      END IF;\n'
      || E'    /*HYDRA_V1:fate*/\n'
      || E'    ELSIF v_pattern_type=''HYDRA_FATE'' THEN\n'
      || E'      v_targets:=COALESCE(v_pattern_state->''heads'',''[]''::jsonb);\n'
      || E'      IF v_hydra_standby THEN\n'
      || E'        v_pattern_effect:=''HYDRA_STANDBY'';\n'
      || E'      ELSE\n'
      || E'        v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);\n'
      || E'        IF v_target_index>=0 THEN\n'
      || E'          IF COALESCE(NULLIF((v_targets->v_target_index)->>''current_hp'','''')::bigint,0)<=0 THEN\n'
      || E'            v_pattern_effect:=''HYDRA_FATE_DONE'';\n'
      || E'          ELSIF v_hydra_mykey IS NULL OR (v_targets->v_target_index)->>''key''=v_hydra_mykey OR COALESCE(((v_targets->v_target_index)->>''open'')::boolean,false) THEN\n'
      || E'            v_target_result:=public.raid_e3_damage_target(v_targets,v_target_index,v_damage);\n'
      || E'            v_targets:=v_target_result->''targets''; v_objective_damage:=COALESCE((v_target_result->>''effective_damage'')::bigint,0);\n'
      || E'            v_target_key:=v_target_result->>''key''; v_target_label:=v_target_result->>''label''; v_target_destroyed:=COALESCE((v_target_result->>''destroyed'')::boolean,false);\n'
      || E'            v_pattern_effect:=''HYDRA_FATE_HIT'';\n'
      || E'            IF public.raid_e3_targets_destroyed(v_targets) THEN\n'
      || E'              v_bonus_damage:=LEAST(v_hp_working,GREATEST(0::bigint,ROUND(v_raid.max_hp::numeric*GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>''success_bonus_damage_ratio'','''')::numeric,0.015)))::bigint));\n'
      || E'              v_hp_working:=v_hp_working-v_bonus_damage;\n'
      || E'              v_pattern_success:=true; v_success_type:=''HYDRA_FATE'';\n'
      || E'              v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>''groggy_seconds'','''')::numeric,4));\n'
      || E'              v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>''groggy_multiplier'','''')::numeric,1.3));\n'
      || E'              v_success_result:=jsonb_build_object(''heads'',v_targets,''bonus_boss_damage'',v_bonus_damage);\n'
      || E'              v_pattern_active:=false;\n'
      || E'            END IF;\n'
      || E'          ELSE\n'
      || E'            v_pattern_effect:=''HYDRA_FATE_WRONG''; v_hydra_fate_locked:=true; v_hydra_lock_me:=true;\n'
      || E'          END IF;\n'
      || E'        ELSE\n'
      || E'          SELECT COALESCE(NULLIF(t.value->>''current_hp'','''')::bigint,0) INTO v_hydra_mine_hp FROM jsonb_array_elements(v_targets) t(value) WHERE t.value->>''key''=v_hydra_mykey LIMIT 1;\n'
      || E'          IF v_hydra_mykey IS NOT NULL AND COALESCE(v_hydra_mine_hp,1)<=0 THEN\n'
      || E'            v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;\n'
      || E'          ELSE\n'
      || E'            v_pattern_effect:=''HYDRA_FATE_MISS'';\n'
      || E'          END IF;\n'
      || E'        END IF;\n'
      || E'      END IF;\n'
      || E'      v_pattern_state:=jsonb_set(v_pattern_state,''{heads}'',v_targets,false);\n'
      || E'    ELSE\n      v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;\n    END IF;\n\n    /*HP_LOCK_V1:floor*/', 'tap:dispatch');
    v_src := pg_temp.hydra_patch(v_src,
      '  /*HP_LOCK_V1:unlock*/ IF v_lock_unlocked THEN PERFORM public.raid_hp_lock_unlock(p_raid_id); END IF;',
      E'  /*HP_LOCK_V1:unlock*/ IF v_lock_unlocked THEN PERFORM public.raid_hp_lock_unlock(p_raid_id); END IF;\n'
      || E'  /*HYDRA_V1:after*/\n'
      || E'  IF v_hydra_lock_me THEN\n'
      || E'    INSERT INTO public.raid_hydra_players(participant_id,raid_id,fate_locked_until)\n'
      || E'    VALUES(v_participant.id,p_raid_id,v_now+make_interval(secs=>GREATEST(0.5::numeric,COALESCE(NULLIF(v_pattern_state->>''lock_seconds'','''')::numeric,3))::double precision))\n'
      || E'    ON CONFLICT (participant_id) DO UPDATE SET fate_locked_until=EXCLUDED.fate_locked_until,updated_at=now();\n'
      || E'  END IF;\n'
      || E'  IF v_hydra_cut THEN\n'
      || E'    INSERT INTO public.raid_combat_events(raid_id,event_type,amount,payload) VALUES(p_raid_id,''HYDRA_HEAD_CUT'',0,jsonb_build_object(''pattern_id'',v_pattern.id,''pattern_run_id'',v_pattern_run.id,''head_key'',v_pattern_state->>''head_key'',''burn_until'',v_hydra_ends,''participant_id'',v_participant.id));\n'
      || E'  END IF;', 'tap:after');
    v_src := pg_temp.hydra_patch(v_src,
      '           ends_at=CASE WHEN v_total_time_penalty>0 THEN',
      '           ends_at=CASE WHEN v_hydra_ends IS NOT NULL /*HYDRA_V1:ends*/ THEN v_hydra_ends WHEN v_total_time_penalty>0 THEN', 'tap:ends');
    v_src := pg_temp.hydra_patch(v_src,
      E'  IF v_pattern_success AND v_pattern_run.id IS NOT NULL THEN\n    PERFORM public.raid_e3_finish_pattern_success(\n      p_raid_id,v_pattern_run.id,v_pattern.id,v_success_type,v_pattern.name,\n      v_success_result,v_success_groggy_seconds,v_success_groggy_multiplier\n    );\n  END IF;',
      E'  IF v_pattern_success AND v_pattern_run.id IS NOT NULL THEN\n    PERFORM public.raid_e3_finish_pattern_success(\n      p_raid_id,v_pattern_run.id,v_pattern.id,v_success_type,v_pattern.name,\n      v_success_result,v_success_groggy_seconds,v_success_groggy_multiplier\n    );\n    /*HYDRA_V1:burned*/ IF v_hydra_burned THEN PERFORM public.raid_hydra_on_burn(p_raid_id,v_pattern.id,v_pattern_run.id); END IF;\n  END IF;', 'tap:burned');
    EXECUTE v_src;
  END IF;

  -- 7-2) raid_advance_patterns
  v_src := pg_get_functiondef('public.raid_advance_patterns(bigint)'::regprocedure);
  IF position('/*HYDRA_V1:' in v_src) = 0 THEN
    v_src := pg_temp.hydra_patch(v_src,
      '        v_runtime_type:=CASE WHEN v_pattern.pattern_type=''BOSS_STRIKE'' THEN ''ULTIMATE'' ELSE v_pattern.pattern_type END;',
      '        v_runtime_type:=COALESCE(public.raid_hydra_kind(v_pattern.config) /*HYDRA_V1:type*/,CASE WHEN v_pattern.pattern_type=''BOSS_STRIKE'' THEN ''ULTIMATE'' ELSE v_pattern.pattern_type END);', 'adv:type');
    v_src := pg_temp.hydra_patch(v_src,
      '''REGEN'',''SEAL'',''DAMAGE_CHECK'');',
      '''REGEN'',''SEAL'',''DAMAGE_CHECK'',''HYDRA_CAUTERIZE'',''HYDRA_FATE'' /*HYDRA_V1:objective*/);', 'adv:objective');
    v_src := pg_temp.hydra_patch(v_src,
      '            /*HP_LOCK_V1:regrow*/',
      E'            /*HYDRA_V1:fail*/ PERFORM public.raid_hydra_on_fail(p_raid_id,v_pattern.id,v_run.id);\n            /*HP_LOCK_V1:regrow*/', 'adv:fail');
    v_src := pg_temp.hydra_patch(v_src,
      '  v_runtime_type:=CASE WHEN v_next.pattern_type=''BOSS_STRIKE'' THEN ''ULTIMATE'' ELSE v_next.pattern_type END;',
      '  v_runtime_type:=COALESCE(public.raid_hydra_kind(v_next.config) /*HYDRA_V1:next_type*/,CASE WHEN v_next.pattern_type=''BOSS_STRIKE'' THEN ''ULTIMATE'' ELSE v_next.pattern_type END);', 'adv:next_type');
    v_src := pg_temp.hydra_patch(v_src,
      '  IF public.raid_special_kind(v_next.config) IS NOT NULL THEN v_state_patch:=public.raid_special_pattern_init_state(p_raid_id,v_next.id); END IF;',
      E'  IF public.raid_special_kind(v_next.config) IS NOT NULL THEN v_state_patch:=public.raid_special_pattern_init_state(p_raid_id,v_next.id); END IF;\n'
      || '  /*HYDRA_V1:init*/ IF public.raid_hydra_kind(v_next.config) IS NOT NULL THEN v_state_patch:=public.raid_hydra_pattern_init_state(p_raid_id,v_next.id); END IF;', 'adv:init');
    EXECUTE v_src;
  END IF;

  -- 7-3) raid_combat_tick: 브레스 진행 + 자라난 머리만큼 보스 공격 강화
  v_src := pg_get_functiondef('public.raid_combat_tick(bigint)'::regprocedure);
  IF position('/*HYDRA_V1:' in v_src) = 0 THEN
    v_src := pg_temp.hydra_patch(v_src,
      '  SELECT r.status,cs.next_boss_attack_at,cs.boss_attack_seq INTO v_preview_status',
      E'  /*HYDRA_V1:breath*/ PERFORM public.raid_hydra_breath_tick(p_raid_id); v_now:=clock_timestamp();\n'
      || '  SELECT r.status,cs.next_boss_attack_at,cs.boss_attack_seq INTO v_preview_status', 'tick:breath');
    v_src := pg_temp.hydra_patch(v_src,
      'v_multiplier:=GREATEST(0,COALESCE(v_state.enrage_boss_damage_multiplier,1));',
      'v_multiplier:=GREATEST(0,COALESCE(v_state.enrage_boss_damage_multiplier,1))*public.raid_hydra_attack_factor(p_raid_id) /*HYDRA_V1:attack*/;', 'tick:attack');
    EXECUTE v_src;
  END IF;

  -- 7-4) get_raid_battle_state (학생 화면)
  v_src := pg_get_functiondef('public.get_raid_battle_state(bigint)'::regprocedure);
  IF position('/*HYDRA_V1:' in v_src) = 0 THEN
    v_src := pg_temp.hydra_patch(v_src,
      'COALESCE(public.raid_special_kind(ap.config),ap.pattern_type)',
      'COALESCE(public.raid_special_kind(ap.config),public.raid_hydra_kind(ap.config) /*HYDRA_V1:type*/,ap.pattern_type)', 'state:type');
    v_src := pg_temp.hydra_patch(v_src,
      '''corruption'',public.raid_corruption_public_state(r.id,part.id),',
      '''corruption'',public.raid_corruption_public_state(r.id,part.id),/*HYDRA_V1:state*/''hydra'',public.raid_hydra_public_state(r.id,part.id),', 'state:hydra');
    EXECUTE v_src;
  END IF;

  -- 7-5) teacher_get_raid_broadcast_state (중계 화면)
  v_src := pg_get_functiondef('public.teacher_get_raid_broadcast_state(bigint)'::regprocedure);
  IF position('/*HYDRA_V1:' in v_src) = 0 THEN
    v_src := pg_temp.hydra_patch(v_src,
      'coalesce(public.raid_special_kind(ap.config), case when',
      'coalesce(public.raid_special_kind(ap.config), public.raid_hydra_kind(ap.config) /*HYDRA_V1:type*/, case when', 'broadcast:type');
    v_src := pg_temp.hydra_patch(v_src,
      '''corruption'', public.raid_corruption_public_state(r.id,NULL),',
      '''corruption'', public.raid_corruption_public_state(r.id,NULL), /*HYDRA_V1:broadcast*/ ''hydra'', public.raid_hydra_public_state(r.id,NULL),', 'broadcast:hydra');
    EXECUTE v_src;
  END IF;
END
$patch$;
