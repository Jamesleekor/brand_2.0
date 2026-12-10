-- B.R.A.N.D 2.0 — 스페셜 보스 규칙(엘리제아 전투 A) (2026-12-08)
-- 레이드 metadata.special_boss_v1 에 규칙을 저장한다. (표 구조 변경 없음 · 규칙을 켠 레이드만 동작이 바뀐다)
--   {enabled, time_limit_seconds(60~3600, 기본 600), hp_floor_ratio(0~0.5, 기본 0.01),
--    phase_hp_ratios {"2":0.7,"3":0.4} (보스 HP가 이 비율 이하가 되면 그 단계 — 페이즈 1개짜리 레이드도 단계를 나눌 수 있다),
--    phase_wards {"2":0.5,"3":0.7} (단계별 받는 피해 감소 0~0.95), loot_on_failure(기본 true),
--    ending_title(기본 '매혹'), ward_name(기본 '매혹의 가호')}
--   단계(phase_hp_ratios)를 비워 두면 레이드의 실제 페이즈 번호를 단계로 쓴다.
-- * 고정 제한 시간: 전투 시작 때 ends_at = 시작 + 제한 시간. (선생님 일시정지·격돌·주문 각인 동안은 기존 기능이 ends_at을 뒤로 미뤄 시간이 멈춘다)
--   시간이 다 되면 토벌 실패(end_reason = TIME_UP)로 끝낸다.
-- * 매혹의 가호: 지금 단계의 감소율만큼 모든 피해(일반 공격·주문 각인 성공 피해)를 줄인다.
-- * HP 하한: 보스 HP가 하한(기본 1%) 아래로 내려가지 않는다. → 이 규칙을 켠 레이드는 토벌 성공이 없다.
-- * 실패 후 전리품: loot_on_failure 이면 실패한 레이드에서도 전리품 획득식을 열 수 있다.
-- 여러 번 실행해도 안전하다. 기존 함수는 지우지 않고, 표시된 자리만 고친다.

-- 0) 안전 확인
DO $guard$
BEGIN
  IF to_regprocedure('brand_backup.replace_once(regprocedure,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'brand_backup.replace_once not found.';
  END IF;
  IF to_regprocedure('public.raid_clash_trigger_ratio(bigint)') IS NULL THEN
    RAISE EXCEPTION '격돌 발동 HP(20261207_01) SQL이 먼저 적용되어 있어야 합니다.';
  END IF;
END
$guard$;

-- 1) 바꾸기 전 함수 백업
INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261208_raid_special_boss_rules', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,
                'public.raid_combat_tick(bigint)'::regprocedure,
                'public.raid_inscription_resolve(bigint,text,text)'::regprocedure,
                'public.teacher_start_raid(bigint)'::regprocedure,
                'public.get_raid_battle_state(bigint)'::regprocedure,
                'public.teacher_get_raid_broadcast_state(bigint)'::regprocedure,
                'public._raid_loot_admin_state(bigint)'::regprocedure,
                'public._raid_loot_public_state(bigint,integer)'::regprocedure,
                'public.teacher_prepare_raid_loot(bigint,uuid)'::regprocedure,
                'public.teacher_advance_raid_loot(bigint,text,uuid)'::regprocedure,
                'public.teacher_rehearse_raid_loot(bigint,text,bigint,jsonb)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261208_raid_special_boss_rules' AND s.signature = p.oid::regprocedure::text);

-- 2) 도우미 함수
-- 2-1) 규칙 읽기(값 범위 정리 · 없으면 꺼짐)
CREATE OR REPLACE FUNCTION public.raid_special_config(p_metadata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v jsonb; v_wards jsonb := '{}'::jsonb; v_ratios jsonb := '{}'::jsonb; r record; v_limit numeric; v_floor numeric; v_title text; v_ward_name text;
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
    'ward_name', v_ward_name);
END;
$fn$;

-- 2-2) 화면에 보낼 규칙(꺼져 있으면 null)
CREATE OR REPLACE FUNCTION public.raid_special_public(p_metadata jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE WHEN (c->>'enabled')::boolean THEN c ELSE NULL END
    FROM (SELECT public.raid_special_config(p_metadata) AS c) x;
$fn$;

-- 2-3) HP 하한(최소 1)
CREATE OR REPLACE FUNCTION public.raid_special_floor_hp(p_max_hp bigint, p_cfg jsonb)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT GREATEST(1::bigint, CEIL(GREATEST(0, COALESCE(p_max_hp, 0))::numeric * COALESCE((p_cfg->>'hp_floor_ratio')::numeric, 0.01))::bigint);
$fn$;

-- 2-3b) 지금 단계: phase_hp_ratios 가 있으면 HP 비율로, 없으면 레이드의 실제 페이즈 번호
CREATE OR REPLACE FUNCTION public.raid_special_stage(p_cfg jsonb, p_current_hp bigint, p_max_hp bigint, p_phase_no integer)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT CASE
    WHEN COALESCE(p_cfg->'phase_hp_ratios', '{}'::jsonb) = '{}'::jsonb THEN COALESCE(p_phase_no, 1)
    ELSE GREATEST(1, COALESCE((
      SELECT max(k.key::integer) FROM jsonb_each(p_cfg->'phase_hp_ratios') k
       WHERE p_max_hp > 0 AND (p_current_hp::numeric / p_max_hp::numeric) <= (k.value #>> '{}')::numeric), 1))
  END;
$fn$;

-- 2-4) 실패한 레이드에서도 전리품을 열 수 있는지
CREATE OR REPLACE FUNCTION public.raid_special_loot_on_failure(p_status text, p_metadata jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT p_status = 'FAILED'
     AND COALESCE((public.raid_special_config(p_metadata)->>'enabled')::boolean, false)
     AND COALESCE((public.raid_special_config(p_metadata)->>'loot_on_failure')::boolean, false);
$fn$;

-- 2-5) 보스 HP에 들어갈 피해를 가호·하한으로 줄인다(주문 각인 성공 피해용)
CREATE OR REPLACE FUNCTION public.raid_special_cap_damage(p_raid_id bigint, p_damage bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_cfg jsonb; v_phase smallint; v_ward numeric := 0; v_dmg bigint;
BEGIN
  IF p_damage IS NULL OR p_damage <= 0 THEN RETURN GREATEST(COALESCE(p_damage, 0), 0); END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND OR v_raid.max_hp <= 0 THEN RETURN p_damage; END IF;
  v_cfg := public.raid_special_config(v_raid.metadata);
  IF NOT (v_cfg->>'enabled')::boolean THEN RETURN p_damage; END IF;
  SELECT rp.phase_no INTO v_phase FROM public.raid_phases rp
   WHERE rp.raid_id = p_raid_id
     AND (v_raid.current_hp::numeric / v_raid.max_hp::numeric) <= rp.hp_from_ratio
     AND ((v_raid.current_hp::numeric / v_raid.max_hp::numeric) > rp.hp_to_ratio OR (v_raid.current_hp = 0 AND rp.hp_to_ratio = 0))
   ORDER BY rp.phase_no LIMIT 1;
  v_ward := COALESCE((v_cfg->'phase_wards'->>(public.raid_special_stage(v_cfg, v_raid.current_hp, v_raid.max_hp, v_phase)::text))::numeric, 0);
  v_dmg := GREATEST(0::bigint, ROUND(p_damage::numeric * (1 - v_ward))::bigint);
  RETURN LEAST(v_dmg, GREATEST(0::bigint, v_raid.current_hp - public.raid_special_floor_hp(v_raid.max_hp, v_cfg)));
END;
$fn$;

-- 2-6) 제한 시간이 끝났으면 토벌 실패로 끝낸다. 끝냈으면 true.
--      격돌·주문 각인이 진행 중이면 기다린다(끝나면 그 시간만큼 ends_at이 뒤로 밀린다).
CREATE OR REPLACE FUNCTION public.raid_special_timeout(p_raid_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_raid public.raids%ROWTYPE; v_cfg jsonb; v_now timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' OR v_raid.ends_at IS NULL OR v_raid.ends_at > v_now THEN RETURN false; END IF;
  v_cfg := public.raid_special_config(v_raid.metadata);
  IF NOT (v_cfg->>'enabled')::boolean THEN RETURN false; END IF;
  IF public.raid_clash_is_frozen(p_raid_id) OR public.raid_inscription_is_active(p_raid_id) THEN RETURN false; END IF;

  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF v_raid.status <> 'ACTIVE' OR v_raid.ends_at IS NULL OR v_raid.ends_at > clock_timestamp() THEN RETURN false; END IF;

  UPDATE public.raids
     SET status = 'FAILED',
         completed_at = COALESCE(completed_at, now()),
         metadata = metadata || jsonb_build_object('end_reason', 'TIME_UP'),
         updated_at = now()
   WHERE id = p_raid_id;

  UPDATE public.raid_pattern_runs
     SET status = 'INTERRUPTED', result = jsonb_build_object('reason', 'TIME_UP', 'final_state', state), resolved_at = clock_timestamp()
   WHERE raid_id = p_raid_id AND status = 'ACTIVE';
  UPDATE public.raid_combat_states
     SET active_pattern_run_id = NULL, next_boss_attack_at = NULL, updated_at = now()
   WHERE raid_id = p_raid_id;

  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (p_raid_id, 'SPECIAL_TIME_UP', 0, jsonb_build_object(
    'ends_at', v_raid.ends_at, 'ending_title', v_cfg->>'ending_title',
    'boss_hp', v_raid.current_hp, 'boss_max_hp', v_raid.max_hp));

  PERFORM public.raid_finalize_results(p_raid_id);
  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.raid_special_cap_damage(bigint, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_special_timeout(bigint) FROM PUBLIC, anon, authenticated;

-- 2-7) 중계 화면 안전장치: 학생 화면이 모두 닫혀 있어도 시간이 끝나면 선생님 화면이 끝낼 수 있게
CREATE OR REPLACE FUNCTION public.teacher_check_raid_special_timeout(p_raid_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_ended boolean := false;
BEGIN
  PERFORM public.raid_teacher_require_raid(p_raid_id);
  IF NOT pg_try_advisory_xact_lock(77116, (p_raid_id % 2147483647)::integer) THEN
    RETURN jsonb_build_object('raid_id', p_raid_id, 'ended', false, 'busy', true);
  END IF;
  v_ended := public.raid_special_timeout(p_raid_id);
  RETURN jsonb_build_object('raid_id', p_raid_id, 'ended', v_ended,
                            'status', (SELECT status FROM public.raids WHERE id = p_raid_id));
END;
$fn$;
REVOKE ALL ON FUNCTION public.teacher_check_raid_special_timeout(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_check_raid_special_timeout(bigint) TO authenticated;

-- 3) 학생 공격: 시간 종료 · 가호 · HP 하한
SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_V1:vars*/',
$n$v_corrupted boolean:=false; v_corruption_heal bigint:=0;$n$,
$r$v_corrupted boolean:=false; v_corruption_heal bigint:=0; /*SPECIAL_V1:vars*/ v_special jsonb:='{}'::jsonb; v_special_ward numeric:=0; v_special_floor bigint:=0;$r$);

SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_V1:timeout*/',
$n$  /*CLASH_TRIGGER_RATIO:armed*/$n$,
$r$  /*SPECIAL_V1:timeout*/
  IF public.raid_special_timeout(p_raid_id) THEN
    RETURN jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','TIME_UP')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','FAILED','barrier_collapsed',false,
      'time_up',true,'clash_triggered',false,'pattern',NULL);
  END IF;
  /*CLASH_TRIGGER_RATIO:armed*/$r$);

SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_V1:setup*/',
$n$IF NOT FOUND THEN RAISE EXCEPTION 'Current Raid phase could not be resolved' USING ERRCODE='P0215'; END IF;$n$,
$r$IF NOT FOUND THEN RAISE EXCEPTION 'Current Raid phase could not be resolved' USING ERRCODE='P0215'; END IF;
  /*SPECIAL_V1:setup*/
  v_special:=public.raid_special_config(v_raid.metadata);
  IF (v_special->>'enabled')::boolean THEN
    v_special_ward:=COALESCE((v_special->'phase_wards'->>(public.raid_special_stage(v_special,v_raid.current_hp,v_raid.max_hp,v_phase.phase_no)::text))::numeric,0);
    v_special_floor:=public.raid_special_floor_hp(v_raid.max_hp,v_special);
  END IF;$r$);

SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_V1:ward*/',
$n$CASE WHEN v_is_crit THEN v_raid.crit_multiplier ELSE 1 END
    )::bigint);$n$,
$r$CASE WHEN v_is_crit THEN v_raid.crit_multiplier ELSE 1 END
    )::bigint);
    /*SPECIAL_V1:ward*/ IF v_special_ward>0 THEN v_damage:=GREATEST(1::bigint,ROUND(v_damage::numeric*(1-v_special_ward))::bigint); END IF;$r$);

SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*SPECIAL_V1:floor*/',
$n$    /*CLASH_V1:detect*/$n$,
$r$    /*SPECIAL_V1:floor*/
    IF v_special_floor>0 AND v_hp_working<v_special_floor THEN
      v_boss_damage:=GREATEST(0::bigint,v_boss_damage-(v_special_floor-v_hp_working));
      v_hp_working:=v_special_floor;
    END IF;
    /*CLASH_V1:detect*/$r$);

-- 4) 전투 틱: 시간 종료
SELECT brand_backup.replace_once('public.raid_combat_tick(bigint)'::regprocedure, '/*SPECIAL_V1:tick*/',
$n$  v_pattern_result:=public.raid_advance_patterns(p_raid_id); v_now:=clock_timestamp();$n$,
$r$  /*SPECIAL_V1:tick*/
  IF public.raid_special_timeout(p_raid_id) THEN
    RETURN jsonb_build_object('raid_id',p_raid_id,'attack_applied',false,'reason','TIME_UP','time_up',true,'raid_status','FAILED','server_now',clock_timestamp());
  END IF;
  v_pattern_result:=public.raid_advance_patterns(p_raid_id); v_now:=clock_timestamp();$r$);

-- 5) 주문 각인 성공 피해도 가호·하한을 따른다
SELECT brand_backup.replace_once('public.raid_inscription_resolve(bigint,text,text)'::regprocedure, '/*SPECIAL_V1:inscription*/',
$n$    IF v_dmg > 0 THEN
      UPDATE public.raids SET current_hp = current_hp - v_dmg$n$,
$r$    /*SPECIAL_V1:inscription*/ v_dmg := public.raid_special_cap_damage(v_s.raid_id, v_dmg);
    IF v_dmg > 0 THEN
      UPDATE public.raids SET current_hp = current_hp - v_dmg$r$);

-- 6) 전투 시작: 제한 시간 설정
SELECT brand_backup.replace_once('public.teacher_start_raid(bigint)'::regprocedure, '/*SPECIAL_V1:guard*/',
$n$IF v_raid.ends_at IS NOT NULL AND v_raid.ends_at <= now() THEN$n$,
$r$IF /*SPECIAL_V1:guard*/ NOT COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false) AND v_raid.ends_at IS NOT NULL AND v_raid.ends_at <= now() THEN$r$);

SELECT brand_backup.replace_once('public.teacher_start_raid(bigint)'::regprocedure, '/*SPECIAL_V1:ends*/',
$n$starts_at=v_started_at,completed_at=NULL$n$,
$r$starts_at=v_started_at,ends_at=CASE WHEN /*SPECIAL_V1:ends*/ COALESCE((public.raid_special_config(metadata)->>'enabled')::boolean,false) THEN v_started_at+make_interval(secs=>(public.raid_special_config(metadata)->>'time_limit_seconds')::double precision) ELSE ends_at END,completed_at=NULL$r$);

-- 7) 학생·중계 화면에 규칙과 끝나는 시각 보내기
SELECT brand_backup.replace_once('public.get_raid_battle_state(bigint)'::regprocedure, '/*SPECIAL_V1:state*/',
$n$'end_reason',NULLIF(r.metadata->>'end_reason',''),$n$,
$r$'end_reason',NULLIF(r.metadata->>'end_reason',''),/*SPECIAL_V1:state*/'ends_at',r.ends_at,'pause_started_at',NULLIF(r.metadata->>'raid_pause_started_at',''),'special_v1',public.raid_special_public(r.metadata),$r$);

SELECT brand_backup.replace_once('public.teacher_get_raid_broadcast_state(bigint)'::regprocedure, '/*SPECIAL_V1:broadcast*/',
$n$'end_reason', nullif(r.metadata->>'end_reason',''),$n$,
$r$'end_reason', nullif(r.metadata->>'end_reason',''), /*SPECIAL_V1:broadcast*/ 'special_v1', public.raid_special_public(r.metadata),$r$);

-- 8) 실패 후 전리품 (loot_on_failure 인 스페셜 보스만)
SELECT brand_backup.replace_once('public._raid_loot_admin_state(bigint)'::regprocedure, '/*SPECIAL_V1:loot_admin*/',
$n$    IF v_raid.status = 'COMPLETED' THEN
      v_preview$n$,
$r$    IF v_raid.status = 'COMPLETED' OR /*SPECIAL_V1:loot_admin*/ public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) THEN
      v_preview$r$);

SELECT brand_backup.replace_once('public._raid_loot_admin_state(bigint)'::regprocedure, '/*SPECIAL_V1:loot_reason*/',
$n$      WHEN v_raid.status = 'FAILED' THEN 'RAID_FAILED'$n$,
$r$      WHEN v_raid.status = 'FAILED' AND NOT public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) /*SPECIAL_V1:loot_reason*/ THEN 'RAID_FAILED'$r$);

SELECT brand_backup.replace_once('public._raid_loot_admin_state(bigint)'::regprocedure, '/*SPECIAL_V1:loot_nc*/',
$n$      WHEN v_raid.status <> 'COMPLETED' THEN 'NOT_COMPLETED'$n$,
$r$      WHEN v_raid.status <> 'COMPLETED' AND NOT public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) /*SPECIAL_V1:loot_nc*/ THEN 'NOT_COMPLETED'$r$);

SELECT brand_backup.replace_once('public._raid_loot_public_state(bigint,integer)'::regprocedure, '/*SPECIAL_V1:loot_public*/',
$n$      WHEN v_raid.status = 'FAILED' THEN 'RAID_FAILED'$n$,
$r$      WHEN v_raid.status = 'FAILED' AND NOT public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) /*SPECIAL_V1:loot_public*/ THEN 'RAID_FAILED'$r$);

-- (획득식 기록의 raid_original_status 칸은 'COMPLETED'만 허용하는 제약이 있어 그대로 'COMPLETED'로 남긴다)
SELECT brand_backup.replace_once('public.teacher_prepare_raid_loot(bigint,uuid)'::regprocedure, '/*SPECIAL_V1:loot_prepare*/',
$n$IF v_raid.status <> 'COMPLETED' THEN$n$,
$r$IF v_raid.status <> 'COMPLETED' AND NOT public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) /*SPECIAL_V1:loot_prepare*/ THEN$r$);

SELECT brand_backup.replace_once('public.teacher_advance_raid_loot(bigint,text,uuid)'::regprocedure, '/*SPECIAL_V1:loot_advance*/',
$n$IF v_raid.status NOT IN ('COMPLETED','ARCHIVED') THEN$n$,
$r$IF v_raid.status NOT IN ('COMPLETED','ARCHIVED') AND NOT public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) /*SPECIAL_V1:loot_advance*/ THEN$r$);

SELECT brand_backup.replace_once('public.teacher_rehearse_raid_loot(bigint,text,bigint,jsonb)'::regprocedure, '/*SPECIAL_V1:loot_rehearse*/',
$n$IF v_raid.status <> 'COMPLETED' THEN$n$,
$r$IF v_raid.status <> 'COMPLETED' AND NOT public.raid_special_loot_on_failure(v_raid.status, v_raid.metadata) /*SPECIAL_V1:loot_rehearse*/ THEN$r$);
