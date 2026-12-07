-- B.R.A.N.D 2.0 — 격돌 발동 HP 지정 + 주문 각인 지점별 난이도 · 커스텀 난이도 (2026-12-07)
-- * 격돌: 레이드마다 발동 HP(5~95%, 기본 50%)를 정한다. 이미 있는 레이드는 50% 그대로라 동작이 바뀌지 않는다.
--   (주문 각인 성공 피해가 격돌 선을 넘지 않게 줄이는 규칙도 정한 HP를 따른다)
-- * 주문 각인: 자동 발동 지점마다 난이도를 따로 정할 수 있다. 지점별 설정이 없으면 지금처럼 기본 설정을 쓴다.
--   지점별 난이도 = 난이도 1~10(+제한 시간) 또는 커스텀(글자 수 8~80 · 키 종류 · 제한 시간 10~60초).
-- * 기본 난이도에도 커스텀을 쓸 수 있게 글자 수 상한을 40 → 80으로 올린다.
-- 여러 번 실행해도 안전하다.

-- 0) 안전 확인
DO $guard$
BEGIN
  IF to_regprocedure('brand_backup.replace_once(regprocedure,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'brand_backup.replace_once not found.';
  END IF;
  IF to_regprocedure('public.raid_inscription_level_profile(integer)') IS NULL THEN
    RAISE EXCEPTION '주문 각인 난이도 1~10(20261203) SQL이 먼저 적용되어 있어야 합니다.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.raid_clash_sessions WHERE phase IN ('VOLUNTEERING','SELECTED','PLAYING'))
     OR EXISTS (SELECT 1 FROM public.raid_inscription_sessions WHERE phase IN ('PENDING','VOLUNTEERING','SELECTED','PLAYING')) THEN
    RAISE EXCEPTION '격돌 또는 주문 각인이 진행 중입니다. 끝난 뒤 다시 실행해 주세요.';
  END IF;
END
$guard$;

-- 1) 바꾸기 전 함수 백업
INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261207_clash_trigger_inscription_stages', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
                'public.raid_inscription_resolve(bigint,text,text)'::regprocedure,
                'public.teacher_get_raid_clash_config(bigint)'::regprocedure,
                'public.teacher_save_raid_clash_config(bigint,jsonb)'::regprocedure,
                'public.raid_inscription_make_sequence(integer,text)'::regprocedure,
                'public.raid_inscription_begin(bigint,text,numeric)'::regprocedure,
                'public.teacher_get_raid_inscription_config(bigint)'::regprocedure,
                'public.teacher_save_raid_inscription_config(bigint,jsonb)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261207_clash_trigger_inscription_stages' AND s.signature = p.oid::regprocedure::text);

-- 2) 설정 표
-- 2-1) 격돌 발동 HP 비율(기본 0.5 = 50%)
ALTER TABLE public.raid_clash_configs ADD COLUMN IF NOT EXISTS trigger_ratio numeric NOT NULL DEFAULT 0.5;
ALTER TABLE public.raid_clash_configs DROP CONSTRAINT IF EXISTS raid_clash_configs_trigger_ratio_check;
ALTER TABLE public.raid_clash_configs ADD CONSTRAINT raid_clash_configs_trigger_ratio_check CHECK (trigger_ratio >= 0.05 AND trigger_ratio <= 0.95);

-- 2-2) 주문 각인 지점별 난이도 [{ratio, difficulty: LEVEL|CUSTOM, level, letter_count, key_set, time_limit_ms}]
ALTER TABLE public.raid_inscription_configs ADD COLUMN IF NOT EXISTS trigger_stages jsonb NOT NULL DEFAULT '[]'::jsonb;
-- 2-3) 글자 수 8~40 → 8~80
ALTER TABLE public.raid_inscription_configs DROP CONSTRAINT IF EXISTS raid_inscription_configs_letter_count_check;
ALTER TABLE public.raid_inscription_configs ADD CONSTRAINT raid_inscription_configs_letter_count_check CHECK (letter_count BETWEEN 8 AND 80);

-- 3) 격돌 발동 HP 비율을 읽는 도우미(설정이 없으면 0.5)
CREATE OR REPLACE FUNCTION public.raid_clash_trigger_ratio(p_raid_id bigint)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT COALESCE((SELECT c.trigger_ratio FROM public.raid_clash_configs c WHERE c.raid_id = p_raid_id), 0.5)::numeric;
$fn$;
REVOKE ALL ON FUNCTION public.raid_clash_trigger_ratio(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.raid_clash_trigger_ratio(bigint) TO authenticated;

-- 4) 공격: 「HP 50%」 고정 → 레이드에서 정한 HP
SELECT brand_backup.replace_once(
  'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
  '/*CLASH_TRIGGER_RATIO:vars*/',
  $n$/*CLASH_V1:vars*/ v_clash_ctx jsonb:='{}'::jsonb;$n$,
  $r$/*CLASH_V1:vars*/ v_clash_ctx jsonb:='{}'::jsonb; /*CLASH_TRIGGER_RATIO:vars*/ v_clash_ratio numeric:=0.5;$r$
);
SELECT brand_backup.replace_once(
  'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
  '/*CLASH_TRIGGER_RATIO:armed*/',
  $n$v_clash_armed:=COALESCE((v_clash_ctx->>'armed')::boolean,false) AND v_raid.max_hp>0 AND v_raid.current_hp*2>v_raid.max_hp;$n$,
  $r$/*CLASH_TRIGGER_RATIO:armed*/ v_clash_ratio:=public.raid_clash_trigger_ratio(p_raid_id); v_clash_armed:=COALESCE((v_clash_ctx->>'armed')::boolean,false) AND v_raid.max_hp>0 AND v_raid.current_hp>v_raid.max_hp*v_clash_ratio;$r$
);
SELECT brand_backup.replace_once(
  'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
  '/*CLASH_TRIGGER_RATIO:cross*/',
  $n$v_hp_working*2<=v_raid.max_hp$n$,
  $r$v_hp_working<=v_raid.max_hp*v_clash_ratio /*CLASH_TRIGGER_RATIO:cross*/$r$
);

-- 5) 주문 각인 성공 피해가 격돌 선을 넘지 않게 줄이는 규칙도 정한 HP를 따른다
SELECT brand_backup.replace_once(
  'public.raid_inscription_resolve(bigint,text,text)'::regprocedure,
  '/*CLASH_TRIGGER_RATIO:resolve*/',
  $n$       AND v_raid.current_hp * 2 > v_raid.max_hp
       AND (v_raid.current_hp - v_dmg) * 2 <= v_raid.max_hp THEN
      v_dmg := GREATEST(0, v_raid.current_hp - (v_raid.max_hp / 2 + 1));$n$,
  $r$       AND v_raid.current_hp > v_raid.max_hp * public.raid_clash_trigger_ratio(v_s.raid_id) /*CLASH_TRIGGER_RATIO:resolve*/
       AND (v_raid.current_hp - v_dmg) <= v_raid.max_hp * public.raid_clash_trigger_ratio(v_s.raid_id) THEN
      v_dmg := GREATEST(0, v_raid.current_hp - (floor(v_raid.max_hp * public.raid_clash_trigger_ratio(v_s.raid_id))::bigint + 1));$r$
);

-- 6) 격돌 설정 읽기/저장: 발동 HP 추가
CREATE OR REPLACE FUNCTION public.teacher_get_raid_clash_config(p_raid_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_classroom integer; v_raid public.raids%ROWTYPE; v_cfg public.raid_clash_configs%ROWTYPE; v_barrier boolean; v_ratio numeric;
BEGIN
  v_classroom := public.raid_teacher_require_raid(p_raid_id);
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  SELECT * INTO v_cfg FROM public.raid_clash_configs WHERE raid_id = p_raid_id;
  SELECT COALESCE(enabled,false) INTO v_barrier FROM public.raid_combat_configs WHERE raid_id = p_raid_id;
  v_ratio := COALESCE(v_cfg.trigger_ratio, 0.5); /*CLASH_TRIGGER_RATIO:get*/
  RETURN jsonb_build_object(
    'raid_id', p_raid_id, 'raid_status', v_raid.status,
    'enabled', COALESCE(v_cfg.enabled,false), 'difficulty', COALESCE(v_cfg.difficulty,'EASY'),
    /*CLASH_V3:get*/ 'player_count', COALESCE(v_cfg.player_count, 3), 'max_player_count', 12, /*CLASH_V4:get*/ 'selection_mode', COALESCE(v_cfg.selection_mode, 'RANDOM'),
    'trigger_percent', ROUND(v_ratio * 100)::integer, 'min_trigger_percent', 5, 'max_trigger_percent', 95,
    'editable', v_raid.status IN ('DRAFT','LOBBY_OPEN'),
    'barrier_enabled', COALESCE(v_barrier,false),
    'profiles', jsonb_build_object('EASY', public.raid_clash_profile('EASY'), 'NORMAL', public.raid_clash_profile('NORMAL'), 'HARD', public.raid_clash_profile('HARD')),
    'hp_ratio_warnings', COALESCE((SELECT jsonb_agg(jsonb_build_object('seq', p.seq, 'name', p.name, 'pattern_type', p.pattern_type, 'trigger_value', p.trigger_value) ORDER BY p.seq)
                                   FROM public.raid_patterns p WHERE p.raid_id = p_raid_id AND p.is_enabled AND p.trigger_kind = 'HP_RATIO'
                                     AND p.trigger_value BETWEEN v_ratio - 0.05 AND v_ratio + 0.05), '[]'::jsonb),
    'clash', public.raid_clash_public_state(p_raid_id, NULL));
END;
$fn$;

CREATE OR REPLACE FUNCTION public.teacher_save_raid_clash_config(p_raid_id bigint, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_enabled boolean; v_difficulty text; v_barrier boolean;
  v_players integer; v_players_text text; /*CLASH_V3:save_vars*/
  v_ratio numeric; v_trigger_text text; /*CLASH_TRIGGER_RATIO:save_vars*/
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid not found' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_raid.classroom_id);
  IF v_raid.status NOT IN ('DRAFT','LOBBY_OPEN') THEN
    RAISE EXCEPTION '격돌 설정은 전투 시작 전에만 바꿀 수 있습니다' USING ERRCODE = 'P0215';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN RAISE EXCEPTION 'Invalid CLASH configuration' USING ERRCODE = 'P0213'; END IF;
  v_enabled := COALESCE((p_payload->>'enabled')::boolean, false);
  v_difficulty := upper(COALESCE(NULLIF(btrim(p_payload->>'difficulty'),''),'EASY'));
  IF v_difficulty NOT IN ('EASY','NORMAL','HARD') THEN RAISE EXCEPTION 'CLASH difficulty must be EASY, NORMAL or HARD' USING ERRCODE = 'P0213'; END IF;
  /*CLASH_V3:save_players*/
  v_players_text := NULLIF(btrim(COALESCE(p_payload->>'player_count','')),'');
  IF v_players_text IS NULL THEN
    -- old screens do not send player_count: keep what is saved (3 for a new config)
    SELECT player_count INTO v_players FROM public.raid_clash_configs WHERE raid_id = p_raid_id;
    v_players := COALESCE(v_players, 3);
  ELSIF v_players_text !~ '^[0-9]{1,3}$' THEN
    RAISE EXCEPTION '격돌 인원은 1명부터 12명까지 정할 수 있습니다' USING ERRCODE = 'P0213';
  ELSE
    v_players := v_players_text::integer;
  END IF;
  IF v_players NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION '격돌 인원은 1명부터 12명까지 정할 수 있습니다' USING ERRCODE = 'P0213';
  END IF;
  /*CLASH_TRIGGER_RATIO:save*/
  v_trigger_text := NULLIF(btrim(COALESCE(p_payload->>'trigger_percent','')),'');
  IF v_trigger_text IS NULL THEN
    -- old screens do not send trigger_percent: keep what is saved (50% for a new config)
    SELECT trigger_ratio INTO v_ratio FROM public.raid_clash_configs WHERE raid_id = p_raid_id;
    v_ratio := COALESCE(v_ratio, 0.5);
  ELSIF v_trigger_text !~ '^[0-9]{1,2}$' THEN
    RAISE EXCEPTION '격돌 발동 지점은 보스 HP 5~95%% 사이의 정수로 정할 수 있습니다' USING ERRCODE = 'P0213';
  ELSE
    v_ratio := v_trigger_text::integer / 100.0;
  END IF;
  IF v_ratio < 0.05 OR v_ratio > 0.95 THEN
    RAISE EXCEPTION '격돌 발동 지점은 보스 HP 5~95%% 사이의 정수로 정할 수 있습니다' USING ERRCODE = 'P0213';
  END IF;
  SELECT COALESCE(enabled,false) INTO v_barrier FROM public.raid_combat_configs WHERE raid_id = p_raid_id;
  IF v_enabled AND NOT COALESCE(v_barrier,false) THEN
    RAISE EXCEPTION '격돌은 공명방벽이 켜진 레이드에서만 사용할 수 있습니다' USING ERRCODE = 'P0215';
  END IF;
  INSERT INTO public.raid_clash_configs(raid_id, enabled, difficulty, player_count, trigger_ratio, updated_by, updated_at) /*CLASH_V3:save_upsert*/
  VALUES (p_raid_id, v_enabled, v_difficulty, v_players, v_ratio, auth.uid(), now())
  ON CONFLICT (raid_id) DO UPDATE SET enabled = excluded.enabled, difficulty = excluded.difficulty,
                                      player_count = excluded.player_count, trigger_ratio = excluded.trigger_ratio,
                                      updated_by = excluded.updated_by, updated_at = now();
  RETURN public.teacher_get_raid_clash_config(p_raid_id);
END;
$fn$;

-- 7) 주문 각인
-- 7-1) 주문 문자열: 최대 40 → 80글자
CREATE OR REPLACE FUNCTION public.raid_inscription_make_sequence(p_len integer, p_key_set text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  v_keys text := CASE upper(COALESCE(p_key_set, 'BASE')) WHEN 'FULL' THEN 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' WHEN 'GH' THEN 'ASDFGHJKL' ELSE 'ASDFJKL' END;
  v_out text := ''; v_c text; i integer; v_len integer := GREATEST(1, LEAST(80, COALESCE(p_len, 8))); /*INSCRIPTION_STAGES:len80*/
BEGIN
  FOR i IN 1..v_len LOOP
    LOOP
      v_c := substr(v_keys, 1 + floor(random() * length(v_keys))::integer, 1);
      EXIT WHEN length(v_out) < 2 OR NOT (right(v_out, 1) = v_c AND substr(v_out, length(v_out) - 1, 1) = v_c);
    END LOOP;
    v_out := v_out || v_c;
  END LOOP;
  RETURN v_out;
END;
$fn$;

-- 7-2) 발동: 자동 발동 지점에 따로 정한 난이도가 있으면 그 난이도로 시작한다(이번 각인 설정에 저장)
CREATE OR REPLACE FUNCTION public.raid_inscription_begin(p_raid_id bigint, p_source text, p_ratio numeric)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_cfg public.raid_inscription_configs%ROWTYPE; v_raid public.raids%ROWTYPE; v_conf jsonb; v_seq integer; v_id bigint; v_stage jsonb;
BEGIN
  SELECT * INTO v_cfg FROM public.raid_inscription_configs WHERE raid_id = p_raid_id AND enabled = true;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' OR v_raid.current_hp <= 0 THEN RETURN NULL; END IF;
  IF public.raid_inscription_is_active(p_raid_id)
     OR EXISTS (SELECT 1 FROM public.raid_inscription_sessions
                 WHERE raid_id = p_raid_id AND phase IN ('PENDING','VOLUNTEERING','SELECTED','PLAYING')) THEN
    RETURN NULL;
  END IF;
  v_conf := public.raid_inscription_effective_config(p_raid_id);
  /*INSCRIPTION_STAGES:begin*/
  IF p_source = 'AUTO' AND p_ratio IS NOT NULL THEN
    SELECT st INTO v_stage
      FROM jsonb_array_elements(COALESCE(v_cfg.trigger_stages, '[]'::jsonb)) st
     WHERE jsonb_typeof(st) = 'object' AND (st->>'ratio')::numeric = p_ratio
     LIMIT 1;
    IF v_stage IS NOT NULL THEN
      v_conf := v_conf || jsonb_build_object(
        'difficulty', v_stage->>'difficulty',
        'level', CASE WHEN v_stage->>'difficulty' = 'LEVEL' THEN (v_stage->>'level')::integer ELSE NULL END,
        'letter_count', (v_stage->>'letter_count')::integer,
        'key_set', v_stage->>'key_set',
        'use_gh', (v_stage->>'key_set') <> 'BASE',
        'time_limit_ms', (v_stage->>'time_limit_ms')::integer,
        'stage_ratio', p_ratio);
    END IF;
  END IF;
  SELECT COALESCE(max(seq_no), 0) + 1 INTO v_seq FROM public.raid_inscription_sessions WHERE raid_id = p_raid_id;
  INSERT INTO public.raid_inscription_sessions(raid_id, seq_no, phase, trigger_source, trigger_ratio, config, first_sequence)
  VALUES (p_raid_id, v_seq, 'PENDING', CASE WHEN p_source = 'AUTO' THEN 'AUTO' ELSE 'TEACHER' END, p_ratio, v_conf,
          public.raid_inscription_make_sequence((v_conf->>'letter_count')::integer, COALESCE(v_conf->>'key_set', CASE WHEN (v_conf->>'use_gh')::boolean THEN 'GH' ELSE 'BASE' END)) /*INSCRIPTION_LEVELS:begin*/)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  IF public.raid_inscription_clash_busy(p_raid_id) THEN
    INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
    VALUES (p_raid_id, 'INSCRIPTION_PENDING', 0, jsonb_build_object('inscription_session_id', v_id, 'seq_no', v_seq));
  ELSE
    PERFORM public.raid_inscription_open_volunteering(v_id);
  END IF;
  RETURN v_id;
END;
$fn$;

-- 7-3) 설정 읽기: 지점별 난이도 · 최대 글자 수 추가
CREATE OR REPLACE FUNCTION public.teacher_get_raid_inscription_config(p_raid_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_cfg public.raid_inscription_configs%ROWTYPE; v_found boolean; v_eff jsonb;
BEGIN
  /*INSCRIPTION_LEVELS:get*/ /*INSCRIPTION_STAGES:get*/
  PERFORM public.raid_teacher_require_raid(p_raid_id);
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  SELECT * INTO v_cfg FROM public.raid_inscription_configs WHERE raid_id = p_raid_id;
  v_found := FOUND;
  v_eff := public.raid_inscription_effective_config(p_raid_id);
  RETURN jsonb_build_object(
    'raid_id', p_raid_id, 'raid_status', v_raid.status,
    'editable', v_raid.status IN ('DRAFT','LOBBY_OPEN'),
    'configured', v_found,
    'enabled', CASE WHEN v_found THEN v_cfg.enabled ELSE false END,
    'difficulty', v_eff->>'difficulty',
    'level', (v_eff->>'level')::integer,
    'letter_count', (v_eff->>'letter_count')::integer,
    'use_gh', (v_eff->>'use_gh')::boolean,
    'key_set', v_eff->>'key_set',
    'time_limit_seconds', ROUND((v_eff->>'time_limit_ms')::numeric / 1000.0, 1),
    'player_count', (v_eff->>'player_count')::integer,
    'auto_trigger_percents', CASE WHEN v_found
        THEN (SELECT COALESCE(jsonb_agg(ROUND(r * 100)::integer ORDER BY r DESC), '[]'::jsonb) FROM unnest(v_cfg.auto_trigger_ratios) r)
        ELSE '[]'::jsonb END,
    'trigger_stages', CASE WHEN v_found
        THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'percent', ROUND((e->>'ratio')::numeric * 100)::integer,
                       'difficulty', e->>'difficulty',
                       'level', (e->>'level')::integer,
                       'letter_count', (e->>'letter_count')::integer,
                       'key_set', e->>'key_set',
                       'time_limit_seconds', ROUND((e->>'time_limit_ms')::numeric / 1000.0, 1))
                     ORDER BY (e->>'ratio')::numeric DESC), '[]'::jsonb)
                FROM jsonb_array_elements(COALESCE(v_cfg.trigger_stages, '[]'::jsonb)) e
               WHERE jsonb_typeof(e) = 'object' AND (e->>'ratio')::numeric = ANY(v_cfg.auto_trigger_ratios))
        ELSE '[]'::jsonb END,
    'max_letter_count', 80,
    'boss_damage_percent', ROUND((v_eff->>'boss_damage_ratio')::numeric * 100, 1),
    'barrier_heal_percent', ROUND((v_eff->>'barrier_heal_ratio')::numeric * 100, 1),
    'corruption_count', (v_eff->>'corruption_count')::integer,
    'corruption_seconds', (v_eff->>'corruption_seconds')::integer,
    'corruption_label', v_eff->>'corruption_label',
    'selection_mode', CASE WHEN v_found THEN v_cfg.selection_mode ELSE 'RANDOM' END,
    'presets', jsonb_build_object(
       'EASY', public.raid_inscription_profile('EASY'),
       'NORMAL', public.raid_inscription_profile('NORMAL'),
       'HARD', public.raid_inscription_profile('HARD')),
    'levels', (SELECT jsonb_agg(public.raid_inscription_level_profile(g) ORDER BY g) FROM generate_series(1, 10) g));
END;
$fn$;

-- 7-4) 설정 저장: 커스텀 글자 수 8~80, 지점별 난이도(trigger_stages) 저장
--      trigger_stages를 보내지 않는 예전 화면은 저장된 지점별 난이도를 그대로 둔다(없어진 지점은 정리)
CREATE OR REPLACE FUNCTION public.teacher_save_raid_inscription_config(p_raid_id bigint, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_diff text; v_pre jsonb; v_len integer; v_gh boolean; v_keyset text; v_level integer; v_ms integer; v_players integer;
        v_ratios numeric[]; v_dmg numeric; v_heal numeric; v_ccount integer; v_csec integer; v_label text; v_mode text;
        v_old public.raid_inscription_configs%ROWTYPE; v_p jsonb := COALESCE(p_payload, '{}'::jsonb);
        v_stages jsonb := '[]'::jsonb; v_st jsonb; v_st_ratio numeric; v_st_diff text; v_st_level integer; v_st_len integer; v_st_keys text; v_st_ms integer;
BEGIN
  /*INSCRIPTION_LEVELS:save*/ /*INSCRIPTION_STAGES:save*/
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid not found' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_raid(p_raid_id);
  IF v_raid.status NOT IN ('DRAFT','LOBBY_OPEN') THEN
    RAISE EXCEPTION '주문 각인 설정은 전투 시작 전에만 바꿀 수 있습니다 (선발 방식은 전투 중에도 바꿀 수 있어요)' USING ERRCODE = 'P0215';
  END IF;
  IF jsonb_typeof(v_p) <> 'object' THEN RAISE EXCEPTION 'Invalid INSCRIPTION configuration' USING ERRCODE = 'P0213'; END IF;
  SELECT * INTO v_old FROM public.raid_inscription_configs WHERE raid_id = p_raid_id;
  BEGIN
    v_diff := upper(COALESCE(NULLIF(btrim(v_p->>'difficulty'), ''), 'LEVEL'));
    IF v_diff NOT IN ('EASY','NORMAL','HARD','CUSTOM','LEVEL') THEN RAISE EXCEPTION 'bad difficulty'; END IF;
    v_level := NULL;
    IF v_diff = 'LEVEL' THEN
      v_level := COALESCE(NULLIF(v_p->>'level', '')::integer, 1);
      IF v_level NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'bad level'; END IF;
      v_pre := public.raid_inscription_level_profile(v_level);
      v_len := (v_pre->>'letter_count')::integer; v_keyset := v_pre->>'key_set';
    ELSE
      v_pre := public.raid_inscription_profile(CASE WHEN v_diff = 'CUSTOM' THEN 'EASY' ELSE v_diff END);
      IF v_diff = 'CUSTOM' THEN
        v_len := COALESCE(NULLIF(v_p->>'letter_count', '')::integer, (v_pre->>'letter_count')::integer);
        v_keyset := upper(COALESCE(NULLIF(btrim(v_p->>'key_set'), ''), CASE WHEN COALESCE((v_p->>'use_gh')::boolean, false) THEN 'GH' ELSE 'BASE' END));
      ELSE
        v_len := (v_pre->>'letter_count')::integer;
        v_keyset := CASE WHEN (v_pre->>'use_gh')::boolean THEN 'GH' ELSE 'BASE' END;
      END IF;
    END IF;
    v_gh := v_keyset <> 'BASE';
    v_ms := ROUND(COALESCE(NULLIF(v_p->>'time_limit_seconds', '')::numeric, 20) * 1000)::integer;
    v_players := COALESCE(NULLIF(v_p->>'player_count', '')::integer, 8);
    v_dmg := COALESCE(NULLIF(v_p->>'boss_damage_percent', '')::numeric / 100.0, (v_pre->>'boss_damage_ratio')::numeric);
    v_heal := COALESCE(NULLIF(v_p->>'barrier_heal_percent', '')::numeric / 100.0, (v_pre->>'barrier_heal_ratio')::numeric);
    v_ccount := COALESCE(NULLIF(v_p->>'corruption_count', '')::integer, (v_pre->>'corruption_count')::integer);
    v_csec := COALESCE(NULLIF(v_p->>'corruption_seconds', '')::integer, (v_pre->>'corruption_seconds')::integer);
    v_label := COALESCE(NULLIF(btrim(v_p->>'corruption_label'), ''), '타락');
    v_mode := upper(COALESCE(NULLIF(btrim(v_p->>'selection_mode'), ''), v_old.selection_mode, 'RANDOM'));
    IF jsonb_typeof(v_p->'auto_trigger_percents') = 'array' THEN
      SELECT COALESCE(array_agg(DISTINCT (x::numeric / 100.0) ORDER BY (x::numeric / 100.0) DESC), ARRAY[]::numeric[])
        INTO v_ratios FROM jsonb_array_elements_text(v_p->'auto_trigger_percents') x;
    ELSE
      v_ratios := COALESCE(v_old.auto_trigger_ratios, ARRAY[]::numeric[]);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION '주문 각인 설정 값을 읽을 수 없습니다. 숫자로 입력해 주세요.' USING ERRCODE = 'P0213';
  END;
  IF v_keyset NOT IN ('BASE','GH','FULL') THEN RAISE EXCEPTION '키 종류는 BASE·GH·FULL 중 하나입니다' USING ERRCODE = 'P0213'; END IF;
  IF v_len NOT BETWEEN 8 AND 80 THEN RAISE EXCEPTION '글자 수는 8~80자로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
  IF v_ms NOT BETWEEN 10000 AND 60000 THEN RAISE EXCEPTION '제한 시간은 10~60초로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
  IF v_players NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION '각인 인원은 1~12명으로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
  IF cardinality(v_ratios) > 3 OR EXISTS (SELECT 1 FROM unnest(v_ratios) r WHERE r <= 0 OR r >= 1) THEN
    RAISE EXCEPTION '자동 발동 지점은 1~99%% 사이로 최대 3개까지 정할 수 있습니다' USING ERRCODE = 'P0213';
  END IF;
  IF v_dmg < 0 OR v_dmg > 0.15 THEN RAISE EXCEPTION '성공 보스 피해는 최대 체력의 0~15%%로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
  IF v_heal < 0 OR v_heal > 0.5 THEN RAISE EXCEPTION '공명방벽 회복은 0~50%%로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
  IF v_ccount < 1 OR v_ccount > v_players THEN RAISE EXCEPTION '타락 인원은 1명부터 각인 인원(%명)까지 정할 수 있습니다', v_players USING ERRCODE = 'P0213'; END IF;
  IF v_csec NOT BETWEEN 5 AND 30 THEN RAISE EXCEPTION '타락 시간은 5~30초로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
  IF char_length(v_label) > 6 THEN RAISE EXCEPTION '타락 표시 이름은 6자 이내로 정해 주세요' USING ERRCODE = 'P0213'; END IF;
  IF v_mode NOT IN ('RANDOM','TEACHER') THEN RAISE EXCEPTION '선발 방식은 RANDOM 또는 TEACHER입니다' USING ERRCODE = 'P0213'; END IF;

  -- 지점별 난이도
  IF jsonb_typeof(v_p->'trigger_stages') = 'array' THEN
    FOR v_st IN SELECT value FROM jsonb_array_elements(v_p->'trigger_stages') LOOP
      IF jsonb_typeof(v_st) <> 'object' THEN CONTINUE; END IF;
      BEGIN
        v_st_ratio := (v_st->>'percent')::numeric / 100.0;
        v_st_diff := upper(COALESCE(NULLIF(btrim(v_st->>'difficulty'), ''), 'BASE'));
        v_st_level := CASE WHEN v_st_diff = 'LEVEL' THEN COALESCE(NULLIF(v_st->>'level', '')::integer, 1) ELSE NULL END;
        v_st_len := NULLIF(v_st->>'letter_count', '')::integer;
        v_st_keys := upper(COALESCE(NULLIF(btrim(v_st->>'key_set'), ''), 'FULL'));
        v_st_ms := ROUND(COALESCE(NULLIF(v_st->>'time_limit_seconds', '')::numeric, v_ms / 1000.0) * 1000)::integer;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION '지점별 난이도 값을 읽을 수 없습니다. 숫자로 입력해 주세요.' USING ERRCODE = 'P0213';
      END;
      -- 기본 설정을 따르는 지점, 자동 발동 지점에 없는 값은 저장하지 않는다
      IF v_st_diff = 'BASE' OR v_st_ratio IS NULL OR NOT (v_st_ratio = ANY(v_ratios)) THEN CONTINUE; END IF;
      IF v_st_diff NOT IN ('LEVEL','CUSTOM') THEN
        RAISE EXCEPTION '지점별 난이도는 기본 설정·난이도 1~10·커스텀 중에서 고를 수 있습니다' USING ERRCODE = 'P0213';
      END IF;
      IF v_st_diff = 'LEVEL' THEN
        IF v_st_level NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION '지점별 난이도는 1~10 중에서 고를 수 있습니다' USING ERRCODE = 'P0213'; END IF;
        v_st_len := (public.raid_inscription_level_profile(v_st_level)->>'letter_count')::integer;
        v_st_keys := public.raid_inscription_level_profile(v_st_level)->>'key_set';
      END IF;
      IF v_st_keys NOT IN ('BASE','GH','FULL') THEN RAISE EXCEPTION '지점별 키 종류는 BASE·GH·FULL 중 하나입니다' USING ERRCODE = 'P0213'; END IF;
      IF v_st_len IS NULL OR v_st_len NOT BETWEEN 8 AND 80 THEN RAISE EXCEPTION '지점별 글자 수는 8~80자로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
      IF v_st_ms NOT BETWEEN 10000 AND 60000 THEN RAISE EXCEPTION '지점별 제한 시간은 10~60초로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_stages) e WHERE (e->>'ratio')::numeric = v_st_ratio) THEN CONTINUE; END IF;
      v_stages := v_stages || jsonb_build_array(jsonb_build_object(
        'ratio', v_st_ratio, 'difficulty', v_st_diff, 'level', v_st_level,
        'letter_count', v_st_len, 'key_set', v_st_keys, 'time_limit_ms', v_st_ms));
    END LOOP;
  ELSE
    SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_stages
      FROM jsonb_array_elements(COALESCE(v_old.trigger_stages, '[]'::jsonb)) e
     WHERE jsonb_typeof(e) = 'object' AND (e->>'ratio')::numeric = ANY(v_ratios);
  END IF;

  INSERT INTO public.raid_inscription_configs(raid_id, enabled, difficulty, level, letter_count, use_gh, key_set, time_limit_ms, player_count,
         auto_trigger_ratios, trigger_stages, boss_damage_ratio, barrier_heal_ratio, corruption_count, corruption_seconds, corruption_label,
         selection_mode, updated_by, updated_at)
  VALUES (p_raid_id, COALESCE((v_p->>'enabled')::boolean, false), v_diff, v_level, v_len, v_gh, v_keyset, v_ms, v_players,
          v_ratios, v_stages, v_dmg, v_heal, v_ccount, v_csec, v_label, v_mode, auth.uid(), now())
  ON CONFLICT (raid_id) DO UPDATE SET
    enabled = excluded.enabled, difficulty = excluded.difficulty, level = excluded.level, letter_count = excluded.letter_count,
    use_gh = excluded.use_gh, key_set = excluded.key_set, time_limit_ms = excluded.time_limit_ms, player_count = excluded.player_count,
    auto_trigger_ratios = excluded.auto_trigger_ratios, trigger_stages = excluded.trigger_stages,
    boss_damage_ratio = excluded.boss_damage_ratio,
    barrier_heal_ratio = excluded.barrier_heal_ratio, corruption_count = excluded.corruption_count,
    corruption_seconds = excluded.corruption_seconds, corruption_label = excluded.corruption_label,
    selection_mode = excluded.selection_mode, updated_by = excluded.updated_by, updated_at = now();
  RETURN public.teacher_get_raid_inscription_config(p_raid_id);
END;
$fn$;

-- 8) 확인용
SELECT 'raid_clash_trigger_inscription_stages_20261207' AS applied,
       (SELECT count(*) FROM public.raid_clash_configs) AS clash_configs,
       (SELECT count(*) FROM public.raid_inscription_configs) AS inscription_configs;
