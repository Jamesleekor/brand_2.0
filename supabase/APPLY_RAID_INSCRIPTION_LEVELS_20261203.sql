-- B.R.A.N.D 2.0 — 주문 각인 난이도 1~10단계 + 알파벳 전체 키 + 제한 시간 선생님 설정 (2026-12-03)
-- ※ 운영 DB(tnsmjyzbjgfepubxvstw)에는 2026-12-03에 이미 적용되었습니다. 기록용 파일이며 다시 실행해도 안전합니다.
-- * 난이도는 '난이도 1~10'(difficulty = 'LEVEL', level = 1~10)으로 고른다. 옛 쉬움/보통/어려움/직접 설정도 계속 읽을 수 있다.
--   1: 8글자·키 7개 / 2: 10글자·키 7개 / 3: 12글자·키 7개 / 4: 12글자·키 9개(옛 어려움)
--   5: 20글자·키 9개 / 6: 24글자·키 9개 / 7: 20글자·알파벳 26개 / 8: 24글자·26개 / 9: 32글자·26개 / 10: 40글자·26개
-- * 키 종류(key_set): BASE = A S D F J K L, GH = A S D F G H J K L, FULL = 알파벳 26개
-- * 제한 시간은 난이도와 상관없이 선생님이 정한다(10~60초, 기본 20초).
-- 여러 번 실행해도 안전하다.

-- 0) 바꾸기 전 함수 백업
INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261203_inscription_levels', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_inscription_effective_config(bigint)'::regprocedure,
                'public.raid_inscription_begin(bigint,text,numeric)'::regprocedure,
                'public.raid_inscription_draw(bigint)'::regprocedure,
                'public.raid_inscription_public_state(bigint,bigint)'::regprocedure,
                'public.teacher_get_raid_inscription_config(bigint)'::regprocedure,
                'public.teacher_save_raid_inscription_config(bigint,jsonb)'::regprocedure,
                'public.teacher_get_raid_inscription_pick_state(bigint)'::regprocedure,
                'public.teacher_get_raid_inscription_history(bigint)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261203_inscription_levels' AND s.signature = p.oid::regprocedure::text);

-- 1) 설정 표: 난이도 단계·키 종류 칸 추가, 글자 수 8~40, difficulty에 LEVEL 추가
ALTER TABLE public.raid_inscription_configs ADD COLUMN IF NOT EXISTS level smallint;
ALTER TABLE public.raid_inscription_configs ADD COLUMN IF NOT EXISTS key_set text;
ALTER TABLE public.raid_inscription_configs DROP CONSTRAINT IF EXISTS raid_inscription_configs_level_check;
ALTER TABLE public.raid_inscription_configs ADD CONSTRAINT raid_inscription_configs_level_check CHECK (level IS NULL OR level BETWEEN 1 AND 10);
ALTER TABLE public.raid_inscription_configs DROP CONSTRAINT IF EXISTS raid_inscription_configs_key_set_check;
ALTER TABLE public.raid_inscription_configs ADD CONSTRAINT raid_inscription_configs_key_set_check CHECK (key_set IS NULL OR key_set IN ('BASE','GH','FULL'));
ALTER TABLE public.raid_inscription_configs DROP CONSTRAINT IF EXISTS raid_inscription_configs_letter_count_check;
ALTER TABLE public.raid_inscription_configs ADD CONSTRAINT raid_inscription_configs_letter_count_check CHECK (letter_count BETWEEN 8 AND 40);
ALTER TABLE public.raid_inscription_configs DROP CONSTRAINT IF EXISTS raid_inscription_configs_difficulty_check;
ALTER TABLE public.raid_inscription_configs ADD CONSTRAINT raid_inscription_configs_difficulty_check CHECK (difficulty IN ('EASY','NORMAL','HARD','CUSTOM','LEVEL'));

-- 2) 난이도 단계표
CREATE OR REPLACE FUNCTION public.raid_inscription_level_profile(p_level integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $fn$
  SELECT public.raid_inscription_profile('EASY') || jsonb_build_object(
           'difficulty', 'LEVEL', 'level', t.lv, 'letter_count', t.letters, 'key_set', t.keys, 'use_gh', t.keys <> 'BASE',
           'time_limit_ms', 20000, 'boss_damage_ratio', t.dmg, 'barrier_heal_ratio', t.heal,
           'corruption_count', t.ccount, 'corruption_seconds', t.csec)
  FROM (VALUES
    (1,  8, 'BASE', 0.03, 0.15, 2, 10),
    (2, 10, 'BASE', 0.04, 0.20, 3, 12),
    (3, 12, 'BASE', 0.05, 0.25, 3, 12),
    (4, 12, 'GH',   0.06, 0.30, 3, 15),
    (5, 20, 'GH',   0.07, 0.32, 3, 15),
    (6, 24, 'GH',   0.08, 0.35, 4, 15),
    (7, 20, 'FULL', 0.09, 0.38, 4, 18),
    (8, 24, 'FULL', 0.10, 0.40, 4, 18),
    (9, 32, 'FULL', 0.12, 0.45, 4, 20),
    (10, 40, 'FULL', 0.15, 0.50, 5, 20)
  ) AS t(lv, letters, keys, dmg, heal, ccount, csec)
  WHERE t.lv = GREATEST(1, LEAST(10, COALESCE(p_level, 1)));
$fn$;
REVOKE ALL ON FUNCTION public.raid_inscription_level_profile(integer) FROM PUBLIC, anon, authenticated;

-- 3) 키 종류를 받는 문자열 생성기(최대 40글자). 같은 글자 세 번 연속 금지는 그대로.
CREATE OR REPLACE FUNCTION public.raid_inscription_make_sequence(p_len integer, p_key_set text)
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp AS $fn$
DECLARE
  v_keys text := CASE upper(COALESCE(p_key_set, 'BASE')) WHEN 'FULL' THEN 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' WHEN 'GH' THEN 'ASDFGHJKL' ELSE 'ASDFJKL' END;
  v_out text := ''; v_c text; i integer; v_len integer := GREATEST(1, LEAST(40, COALESCE(p_len, 8)));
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
REVOKE ALL ON FUNCTION public.raid_inscription_make_sequence(integer, text) FROM PUBLIC, anon, authenticated;

-- 4) 실제로 쓰는 설정: 난이도 단계 지원 + 제한 시간은 저장된 값(선생님 설정)
CREATE OR REPLACE FUNCTION public.raid_inscription_effective_config(p_raid_id bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $fn$
DECLARE v_cfg public.raid_inscription_configs%ROWTYPE; v_base jsonb;
BEGIN
  /*INSCRIPTION_LEVELS:effective*/
  SELECT * INTO v_cfg FROM public.raid_inscription_configs WHERE raid_id = p_raid_id;
  IF NOT FOUND THEN
    RETURN public.raid_inscription_level_profile(1) || jsonb_build_object('player_count', 8, 'corruption_label', '타락');
  END IF;
  v_base := CASE WHEN v_cfg.difficulty = 'LEVEL' THEN public.raid_inscription_level_profile(COALESCE(v_cfg.level, 1))
                 ELSE public.raid_inscription_profile(CASE WHEN v_cfg.difficulty = 'CUSTOM' THEN 'EASY' ELSE v_cfg.difficulty END) END;
  RETURN v_base || jsonb_build_object(
           'difficulty', v_cfg.difficulty, 'level', v_cfg.level,
           'letter_count', v_cfg.letter_count, 'use_gh', v_cfg.use_gh,
           'key_set', COALESCE(v_cfg.key_set, CASE WHEN v_cfg.use_gh THEN 'GH' ELSE 'BASE' END),
           'time_limit_ms', v_cfg.time_limit_ms,
           'player_count', v_cfg.player_count,
           'boss_damage_ratio', v_cfg.boss_damage_ratio, 'barrier_heal_ratio', v_cfg.barrier_heal_ratio,
           'corruption_count', v_cfg.corruption_count, 'corruption_seconds', v_cfg.corruption_seconds,
           'corruption_label', v_cfg.corruption_label);
END;
$fn$;

-- 5) 문자열 만들 때 키 종류 사용(옛 세션은 use_gh로 판단)
SELECT brand_backup.replace_once('public.raid_inscription_begin(bigint,text,numeric)'::regprocedure, '/*INSCRIPTION_LEVELS:begin*/',
  $n$public.raid_inscription_make_sequence((v_conf->>'letter_count')::integer, (v_conf->>'use_gh')::boolean)$n$,
  $r$public.raid_inscription_make_sequence((v_conf->>'letter_count')::integer, COALESCE(v_conf->>'key_set', CASE WHEN (v_conf->>'use_gh')::boolean THEN 'GH' ELSE 'BASE' END)) /*INSCRIPTION_LEVELS:begin*/$r$);
SELECT brand_backup.replace_once('public.raid_inscription_draw(bigint)'::regprocedure, '/*INSCRIPTION_LEVELS:draw*/',
  $n$public.raid_inscription_make_sequence((v_cfg->>'letter_count')::integer, (v_cfg->>'use_gh')::boolean)$n$,
  $r$public.raid_inscription_make_sequence((v_cfg->>'letter_count')::integer, COALESCE(v_cfg->>'key_set', CASE WHEN (v_cfg->>'use_gh')::boolean THEN 'GH' ELSE 'BASE' END)) /*INSCRIPTION_LEVELS:draw*/$r$);

-- 6) 학생·중계·교사 화면에 난이도 단계와 키 종류 전달
SELECT brand_backup.replace_once('public.raid_inscription_public_state(bigint,bigint)'::regprocedure, '/*INSCRIPTION_LEVELS:public*/',
  $n$'difficulty', v_cfg->>'difficulty', 'letter_count', v_len, 'use_gh', (v_cfg->>'use_gh')::boolean,$n$,
  $r$'difficulty', v_cfg->>'difficulty', 'letter_count', v_len, 'use_gh', (v_cfg->>'use_gh')::boolean,
    'level', (v_cfg->>'level')::integer, 'key_set', COALESCE(v_cfg->>'key_set', CASE WHEN (v_cfg->>'use_gh')::boolean THEN 'GH' ELSE 'BASE' END), /*INSCRIPTION_LEVELS:public*/$r$);
SELECT brand_backup.replace_once('public.teacher_get_raid_inscription_pick_state(bigint)'::regprocedure, '/*INSCRIPTION_LEVELS:pick*/',
  $n$'use_gh', (v_eff->>'use_gh')::boolean, 'time_limit_ms', (v_eff->>'time_limit_ms')::integer,$n$,
  $r$'use_gh', (v_eff->>'use_gh')::boolean, 'time_limit_ms', (v_eff->>'time_limit_ms')::integer,
      'level', (v_eff->>'level')::integer, 'key_set', v_eff->>'key_set', /*INSCRIPTION_LEVELS:pick*/$r$);
SELECT brand_backup.replace_once('public.teacher_get_raid_inscription_history(bigint)'::regprocedure, '/*INSCRIPTION_LEVELS:history*/',
  $n$'difficulty', s.config->>'difficulty', 'letter_count', (s.config->>'letter_count')::integer,$n$,
  $r$'difficulty', s.config->>'difficulty', 'letter_count', (s.config->>'letter_count')::integer,
           'level', (s.config->>'level')::integer, 'key_set', COALESCE(s.config->>'key_set', CASE WHEN (s.config->>'use_gh')::boolean THEN 'GH' ELSE 'BASE' END), /*INSCRIPTION_LEVELS:history*/$r$);

-- 7) 선생님 설정 읽기: 난이도 단계·키 종류·단계표(levels) 추가
CREATE OR REPLACE FUNCTION public.teacher_get_raid_inscription_config(p_raid_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_cfg public.raid_inscription_configs%ROWTYPE; v_found boolean; v_eff jsonb;
BEGIN
  /*INSCRIPTION_LEVELS:get*/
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

-- 8) 선생님 설정 저장: 난이도 단계(LEVEL) + 제한 시간 선생님 설정(10~60초, 기본 20초)
CREATE OR REPLACE FUNCTION public.teacher_save_raid_inscription_config(p_raid_id bigint, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_diff text; v_pre jsonb; v_len integer; v_gh boolean; v_keyset text; v_level integer; v_ms integer; v_players integer;
        v_ratios numeric[]; v_dmg numeric; v_heal numeric; v_ccount integer; v_csec integer; v_label text; v_mode text;
        v_old public.raid_inscription_configs%ROWTYPE; v_p jsonb := COALESCE(p_payload, '{}'::jsonb);
BEGIN
  /*INSCRIPTION_LEVELS:save*/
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
    -- 제한 시간: 난이도와 상관없이 선생님이 정한 값(기본 20초)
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
  IF v_len NOT BETWEEN 8 AND 40 THEN RAISE EXCEPTION '글자 수는 8~40자로 정할 수 있습니다' USING ERRCODE = 'P0213'; END IF;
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
  INSERT INTO public.raid_inscription_configs(raid_id, enabled, difficulty, level, letter_count, use_gh, key_set, time_limit_ms, player_count,
         auto_trigger_ratios, boss_damage_ratio, barrier_heal_ratio, corruption_count, corruption_seconds, corruption_label,
         selection_mode, updated_by, updated_at)
  VALUES (p_raid_id, COALESCE((v_p->>'enabled')::boolean, false), v_diff, v_level, v_len, v_gh, v_keyset, v_ms, v_players,
          v_ratios, v_dmg, v_heal, v_ccount, v_csec, v_label, v_mode, auth.uid(), now())
  ON CONFLICT (raid_id) DO UPDATE SET
    enabled = excluded.enabled, difficulty = excluded.difficulty, level = excluded.level, letter_count = excluded.letter_count,
    use_gh = excluded.use_gh, key_set = excluded.key_set, time_limit_ms = excluded.time_limit_ms, player_count = excluded.player_count,
    auto_trigger_ratios = excluded.auto_trigger_ratios, boss_damage_ratio = excluded.boss_damage_ratio,
    barrier_heal_ratio = excluded.barrier_heal_ratio, corruption_count = excluded.corruption_count,
    corruption_seconds = excluded.corruption_seconds, corruption_label = excluded.corruption_label,
    selection_mode = excluded.selection_mode, updated_by = excluded.updated_by, updated_at = now();
  RETURN public.teacher_get_raid_inscription_config(p_raid_id);
END;
$fn$;
