-- B.R.A.N.D 2.0 — 다중 핵(MULTI_CORE) 안전장치 (2026-12-03)
-- 1) 시작 경고: 패턴이 시작되면 처음 N초(기본 3초, 0~10초)는 "준비 시간" — 이때의 타격은 핵 피해도, 오답 벌칙도 없다.
--    준비 시간만큼 패턴 종료 시각을 늘려서 실제로 핵을 칠 수 있는 시간은 그대로다.
-- 2) 파괴된 핵 비활성: 이미 파괴된 핵 자리를 때려도 오답(방벽 피해·보스 회복)이 아니라 아무 효과가 없다.
-- 나머지 규칙(순서가 틀린 핵·핵 밖을 때리면 오답)은 그대로. 여러 번 실행해도 안전(이미 적용되면 SKIP).

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261203_multi_core_safe', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_advance_patterns(bigint)'::regprocedure,
                'public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261203_multi_core_safe' AND s.signature = p.oid::regprocedure::text);

-- (1-a) 다중 핵 상태에 경고 시간 기록
SELECT brand_backup.replace_once('public.raid_advance_patterns(bigint)'::regprocedure, '/*MULTI_CORE_SAFE:warning_state*/',
  $n$'wrong_time_penalty_seconds',GREATEST(0::numeric,COALESCE(NULLIF(v_next.config->>'wrong_time_penalty_seconds','')::numeric,0)));$n$,
  $r$'wrong_time_penalty_seconds',GREATEST(0::numeric,COALESCE(NULLIF(v_next.config->>'wrong_time_penalty_seconds','')::numeric,0)),'warning_seconds',LEAST(10::numeric,GREATEST(0::numeric,COALESCE(NULLIF(v_next.config->>'warning_seconds','')::numeric,3))) /*MULTI_CORE_SAFE:warning_state*/);$r$);

-- (1-b) 경고 시간만큼 패턴 종료 시각 연장(다른 패턴은 warning_seconds가 없으므로 +0)
SELECT brand_backup.replace_once('public.raid_advance_patterns(bigint)'::regprocedure, '/*MULTI_CORE_SAFE:warning_ends*/',
  $n$INSERT INTO public.raid_pattern_runs(raid_id,pattern_id,started_at,ends_at,status,state) VALUES(p_raid_id,v_next.id,v_now,v_now+make_interval(secs=>v_next.duration_seconds::double precision),'ACTIVE',v_state_patch)$n$,
  $r$INSERT INTO public.raid_pattern_runs(raid_id,pattern_id,started_at,ends_at,status,state) VALUES(p_raid_id,v_next.id,v_now,v_now+make_interval(secs=>(v_next.duration_seconds+COALESCE(NULLIF(v_state_patch->>'warning_seconds','')::numeric,0))::double precision) /*MULTI_CORE_SAFE:warning_ends*/,'ACTIVE',v_state_patch)$r$);

-- (1-c)(2) 타격 판정: 준비 시간 → CORE_STANDBY, 파괴된 핵 자리 → CORE_DISABLED (둘 다 효과 없음)
SELECT brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure, '/*MULTI_CORE_SAFE:tap*/',
  $n$    ELSIF v_pattern_type='MULTI_CORE' THEN
      v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
      IF v_target_index<0 OR COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)<=0 THEN
        v_wrong:=true;
      ELSIF v_mode IN ('FIXED_ORDER','RANDOM_ORDER') AND v_target_index<>v_expected_index THEN
        v_wrong:=true;
      END IF;
      IF v_wrong THEN
$n$,
  $r$    ELSIF v_pattern_type='MULTI_CORE' THEN
      v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
      /*MULTI_CORE_SAFE:tap*/
      IF v_now < v_pattern_run.started_at+make_interval(secs=>LEAST(10::numeric,GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'warning_seconds','')::numeric,0)))::double precision) THEN
        -- 경고(준비) 시간: 핵 피해도, 오답 벌칙도 없다
        v_pattern_effect:='CORE_STANDBY';
      ELSIF v_target_index>=0 AND COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)<=0 THEN
        -- 이미 파괴된 핵 자리: 비활성(아무 효과 없음)
        v_pattern_effect:='CORE_DISABLED';
      ELSIF v_target_index<0 OR COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)<=0 THEN
        v_wrong:=true;
      ELSIF v_mode IN ('FIXED_ORDER','RANDOM_ORDER') AND v_target_index<>v_expected_index THEN
        v_wrong:=true;
      END IF;
      IF v_pattern_effect IN ('CORE_STANDBY','CORE_DISABLED') THEN
        NULL; -- 아무 효과 없음(방벽 피해·보스 회복·핵 피해 모두 없음)
      ELSIF v_wrong THEN
$r$);
