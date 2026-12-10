-- B.R.A.N.D 2.0 — 스페셜 보스 규칙 보완 (엘리제아 전투 A-2) (2026-12-10)
-- 1) intro_hold_seconds (0~60): 전투 시작 후 등장 연출 동안 공격을 막는다.
--    전투 시작 직후 시간표 전체(시작·끝나는 시각, 보스 공격, 패턴)를 이만큼 뒤로 민다. → 제한 시간은 연출이 끝난 뒤부터 흐른다.
-- 2) stage_watch_seconds (0~30): 단계가 바뀔 때 학생 화면에 「중계 화면을 바라봐 주세요」를 띄우는 시간 (화면 전용 값)
-- 3) stage_idle_videos {"2": 주소, "3": 주소}: 단계별 대기 영상 (화면 전용 값)
-- 규칙을 켠 레이드만 동작이 바뀐다. 여러 번 실행해도 안전하다.

DO $guard$
BEGIN
  IF to_regprocedure('public.raid_special_timeout(bigint)') IS NULL THEN
    RAISE EXCEPTION '스페셜 보스 규칙(20261208_01) SQL이 먼저 적용되어 있어야 합니다.';
  END IF;
END
$guard$;

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261210_raid_special_boss_intro', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_special_config(jsonb)'::regprocedure,
                'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
                'public.teacher_start_raid(bigint)'::regprocedure,
                'public.get_raid_battle_state(bigint)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261210_raid_special_boss_intro' AND s.signature = p.oid::regprocedure::text);

-- 규칙 읽기: 새 값 3개를 더한다 (기존 값 처리는 그대로)
CREATE OR REPLACE FUNCTION public.raid_special_config(p_metadata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v jsonb; v_wards jsonb := '{}'::jsonb; v_ratios jsonb := '{}'::jsonb; v_videos jsonb := '{}'::jsonb; r record;
        v_limit numeric; v_floor numeric; v_title text; v_ward_name text; v_intro numeric; v_watch numeric; v_url text;
BEGIN
  v := CASE WHEN jsonb_typeof(p_metadata->'special_boss_v1') = 'object' THEN p_metadata->'special_boss_v1' ELSE '{}'::jsonb END;
  v_limit := CASE WHEN jsonb_typeof(v->'time_limit_seconds') = 'number' THEN (v->>'time_limit_seconds')::numeric ELSE 600 END;
  v_limit := LEAST(3600, GREATEST(60, round(v_limit)));
  v_floor := CASE WHEN jsonb_typeof(v->'hp_floor_ratio') = 'number' THEN (v->>'hp_floor_ratio')::numeric ELSE 0.01 END;
  v_floor := LEAST(0.5, GREATEST(0, v_floor));
  IF jsonb_typeof(v->'phase_wards') = 'object' THEN
    FOR r IN SELECT key, value FROM jsonb_each(v->'phase_wards') LOOP
      IF r.key ~ '^[0-9]{1,2}$' AND jsonb_typeof(r.value) = 'number' THEN
        v_wards := v_wards || jsonb_build_object(r.key, round(LEAST(0.95, GREATEST(0, (r.value #>> '{}')::numeric)), 4));
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(v->'phase_hp_ratios') = 'object' THEN
    FOR r IN SELECT key, value FROM jsonb_each(v->'phase_hp_ratios') LOOP
      IF r.key ~ '^([2-9]|10)$' AND jsonb_typeof(r.value) = 'number' THEN
        v_ratios := v_ratios || jsonb_build_object(r.key, round(LEAST(0.99, GREATEST(0.01, (r.value #>> '{}')::numeric)), 4));
      END IF;
    END LOOP;
  END IF;
  -- SPECIAL_V2: 단계별 대기 영상 (http/https 주소만)
  IF jsonb_typeof(v->'stage_idle_videos') = 'object' THEN
    FOR r IN SELECT key, value FROM jsonb_each(v->'stage_idle_videos') LOOP
      IF r.key ~ '^([2-9]|10)$' AND jsonb_typeof(r.value) = 'string' THEN
        v_url := btrim(r.value #>> '{}');
        IF v_url ~* '^https?://' AND char_length(v_url) <= 600 THEN
          v_videos := v_videos || jsonb_build_object(r.key, v_url);
        END IF;
      END IF;
    END LOOP;
  END IF;
  v_intro := CASE WHEN jsonb_typeof(v->'intro_hold_seconds') = 'number' THEN (v->>'intro_hold_seconds')::numeric ELSE 0 END;
  v_intro := LEAST(60, GREATEST(0, round(v_intro)));
  v_watch := CASE WHEN jsonb_typeof(v->'stage_watch_seconds') = 'number' THEN (v->>'stage_watch_seconds')::numeric ELSE 0 END;
  v_watch := LEAST(30, GREATEST(0, round(v_watch)));
  v_title := left(btrim(COALESCE(v->>'ending_title', '')), 20);
  IF v_title = '' THEN v_title := '매혹'; END IF;
  v_ward_name := left(btrim(COALESCE(v->>'ward_name', '')), 20);
  IF v_ward_name = '' THEN v_ward_name := '매혹의 가호'; END IF;
  RETURN jsonb_build_object(
    'enabled', COALESCE(jsonb_typeof(v->'enabled') = 'boolean' AND (v->>'enabled')::boolean, false),
    'time_limit_seconds', v_limit::integer,
    'hp_floor_ratio', v_floor,
    'phase_wards', v_wards,
    'phase_hp_ratios', v_ratios,
    'loot_on_failure', CASE WHEN jsonb_typeof(v->'loot_on_failure') = 'boolean' THEN (v->>'loot_on_failure')::boolean ELSE true END,
    'ending_title', v_title,
    'ward_name', v_ward_name,
    'intro_hold_seconds', v_intro::integer,
    'stage_watch_seconds', v_watch::integer,
    'stage_idle_videos', v_videos);
END;
$fn$;

-- 전투 시작: 등장 연출 시간만큼 시간표 전체를 뒤로 민다 (격돌·주문 각인이 쓰는 기존 함수를 그대로 사용)
SELECT brand_backup.replace_once('public.teacher_start_raid(bigint)'::regprocedure, '/*SPECIAL_V2:intro*/',
$n$  RETURN jsonb_build_object(
    'raid_id',p_raid_id,'status','ACTIVE'$n$,
$r$  /*SPECIAL_V2:intro*/
  IF COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false)
     AND COALESCE((public.raid_special_config(v_raid.metadata)->>'intro_hold_seconds')::integer,0) > 0 THEN
    PERFORM public.raid_clash_shift_timeline(p_raid_id,
      make_interval(secs => (public.raid_special_config(v_raid.metadata)->>'intro_hold_seconds')::double precision));
  END IF;
  RETURN jsonb_build_object(
    'raid_id',p_raid_id,'status','ACTIVE'$r$);

-- 학생 공격: 등장 연출(시작 시각 전)에는 받지 않는다
SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_V2:intro*/',
$n$  /*CLASH_TRIGGER_RATIO:armed*/$n$,
$r$  /*SPECIAL_V2:intro*/
  IF v_raid.starts_at IS NOT NULL AND v_raid.starts_at > clock_timestamp()
     AND COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false) THEN
    RETURN jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','INTRO')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','ACTIVE','barrier_collapsed',false,
      'intro_active',true,'clash_triggered',false,'pattern',NULL);
  END IF;
  /*CLASH_TRIGGER_RATIO:armed*/$r$);

-- 학생 화면에 시작 시각도 보낸다 (등장 연출 카운트다운용)
SELECT brand_backup.replace_once('public.get_raid_battle_state(bigint)'::regprocedure, '/*SPECIAL_V2:state*/',
$n$/*SPECIAL_V1:state*/'ends_at',r.ends_at,$n$,
$r$/*SPECIAL_V1:state*/'ends_at',r.ends_at,/*SPECIAL_V2:state*/'starts_at',r.starts_at,$r$);
