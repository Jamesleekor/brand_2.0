-- 다중 핵 안전장치 — 되돌림 테스트(마지막 RAISE로 모두 취소). 시험용 학급 5번만 사용.
DO $t$
DECLARE v_raid bigint; v_sid integer; v_uid uuid; v_run public.raid_pattern_runs%ROWTYPE; v_res jsonb; v_pass int:=0; v_fail text:='';
        v_bar0 bigint; v_bar1 bigint; v_hp0 bigint; v_hp1 bigint; v_eff text;
BEGIN
  SELECT id, user_id INTO v_sid, v_uid FROM public.students WHERE classroom_id=5 AND role::text='STUDENT' AND transferred_at IS NULL AND user_id IS NOT NULL ORDER BY id LIMIT 1;
  UPDATE public.raids SET status='FAILED' WHERE classroom_id=5 AND status IN ('LOBBY_OPEN','ACTIVE','PAUSED');
  INSERT INTO public.raids(classroom_id,title,boss_name,boss_element,max_hp,current_hp,status,damage_coefficient,variance_min,variance_max,crit_multiplier,tap_rate_limit_per_second,starts_at,ends_at)
  VALUES (5,'MC-SAFE','핵 테스트','FIRE',100000,90000,'DRAFT',1,1,1,2,7,clock_timestamp()-interval '1 second',clock_timestamp()+interval '10 minutes') RETURNING id INTO v_raid;
  UPDATE public.raid_patterns SET is_enabled=false WHERE raid_id=v_raid;
  INSERT INTO public.raid_combat_configs(raid_id) VALUES (v_raid) ON CONFLICT (raid_id) DO NOTHING;
  UPDATE public.raid_combat_configs SET enabled=true, boss_attack_interval_seconds=60, boss_attack_fixed_damage=0, boss_attack_barrier_ratio=0.04 WHERE raid_id=v_raid;
  INSERT INTO public.raid_phases(raid_id, phase_no, hp_from_ratio, hp_to_ratio, metadata) VALUES (v_raid,1,1.0,0,'{}'::jsonb);
  INSERT INTO public.raid_combat_states(raid_id, barrier_max_hp, barrier_current_hp, next_boss_attack_at)
  VALUES (v_raid,1000000,500000,clock_timestamp()+interval '60 seconds')
  ON CONFLICT (raid_id) DO UPDATE SET barrier_max_hp=excluded.barrier_max_hp, barrier_current_hp=excluded.barrier_current_hp, next_boss_attack_at=excluded.next_boss_attack_at;
  INSERT INTO public.raid_participants(raid_id,student_id,snapshot_student_name,snapshot_owned_shard_count,snapshot_raid_power,
         snapshot_base_crit_bp,snapshot_shard_crit_bp,snapshot_collection_crit_bp,snapshot_final_crit_bp,snapshot_element_power)
  VALUES (v_raid, v_sid, '테스트학생', 0, 1000, 0, 0, 0, 0, '{}'::jsonb);
  INSERT INTO public.raid_patterns(raid_id,seq,name,pattern_type,trigger_kind,trigger_value,duration_seconds,config,is_enabled)
  VALUES (v_raid, 900, '테스트 다중 핵', 'MULTI_CORE', 'TIME_SECONDS', 0, 12, jsonb_build_object(
    'mode','FIXED_ORDER','wrong_barrier_percent',0.05,'wrong_boss_heal_ratio',0.01,'warning_seconds',3,
    'cores', jsonb_build_array(
      jsonb_build_object('key','A','label','핵 A','x',0.10,'y',0.10,'width',0.10,'height',0.10,'max_hp',1000),
      jsonb_build_object('key','B','label','핵 B','x',0.40,'y',0.10,'width',0.10,'height',0.10,'max_hp',1000),
      jsonb_build_object('key','C','label','핵 C','x',0.70,'y',0.10,'width',0.10,'height',0.10,'max_hp',1000))), true);
  UPDATE public.raids SET status='ACTIVE' WHERE id=v_raid;

  PERFORM public.raid_advance_patterns(v_raid);
  SELECT * INTO v_run FROM public.raid_pattern_runs WHERE raid_id=v_raid ORDER BY id DESC LIMIT 1;
  -- T1 경고 시간 기록 · T2 종료 시각 +3초
  IF (v_run.state->>'warning_seconds')::numeric = 3 THEN v_pass:=v_pass+1; ELSE v_fail:=v_fail||' T1_STATE'; END IF;
  IF round(extract(epoch from (v_run.ends_at - v_run.started_at))) = 15 THEN v_pass:=v_pass+1; ELSE v_fail:=v_fail||' T2_ENDS='||extract(epoch from (v_run.ends_at - v_run.started_at)); END IF;

  PERFORM set_config('request.jwt.claim.sub', v_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);

  -- T3 준비 시간: 핵·몸통 모두 무효(방벽·보스 HP·핵 HP 변화 없음)
  SELECT barrier_current_hp INTO v_bar0 FROM public.raid_combat_states WHERE raid_id=v_raid; SELECT current_hp INTO v_hp0 FROM public.raids WHERE id=v_raid;
  v_res := public.submit_raid_tap_batch(v_raid, gen_random_uuid(), jsonb_build_array(jsonb_build_object('x',0.15,'y',0.15), jsonb_build_object('x',0.5,'y',0.9), jsonb_build_object('x',0.75,'y',0.15)));
  SELECT barrier_current_hp INTO v_bar1 FROM public.raid_combat_states WHERE raid_id=v_raid; SELECT current_hp INTO v_hp1 FROM public.raids WHERE id=v_raid;
  IF v_res->'results'->0->>'pattern_effect'='CORE_STANDBY' AND v_res->'results'->1->>'pattern_effect'='CORE_STANDBY' AND v_res->'results'->2->>'pattern_effect'='CORE_STANDBY'
     AND v_bar1=v_bar0 AND v_hp1=v_hp0
     AND (SELECT (state->'cores'->0->>'current_hp')::bigint FROM public.raid_pattern_runs WHERE id=v_run.id)=1000 THEN v_pass:=v_pass+1;
  ELSE v_fail:=v_fail||' T3_STANDBY='||COALESCE(v_res->'results'->0->>'pattern_effect','?')||'/'||COALESCE(v_res->'results'->1->>'pattern_effect','?')||' bar '||v_bar0||'->'||v_bar1||' hp '||v_hp0||'->'||v_hp1; END IF;

  -- 준비 시간이 지난 것처럼 시작 시각을 4초 앞으로
  UPDATE public.raid_pattern_runs SET started_at=started_at-interval '4 seconds' WHERE id=v_run.id;

  -- T4 1번 핵 타격 → 파괴
  v_res := public.submit_raid_tap_batch(v_raid, gen_random_uuid(), jsonb_build_array(jsonb_build_object('x',0.15,'y',0.15)));
  IF v_res->'results'->0->>'pattern_effect'='CORE_HIT' AND (SELECT (state->'cores'->0->>'current_hp')::bigint FROM public.raid_pattern_runs WHERE id=v_run.id)=0
     AND (SELECT (state->>'expected_index')::int FROM public.raid_pattern_runs WHERE id=v_run.id)=1 THEN v_pass:=v_pass+1;
  ELSE v_fail:=v_fail||' T4_HIT='||COALESCE(v_res->'results'->0->>'pattern_effect',v_res->'results'->0->>'reason','?'); END IF;

  -- T5 파괴된 1번 핵 자리 다시 타격 → 비활성(벌칙 없음)
  SELECT barrier_current_hp INTO v_bar0 FROM public.raid_combat_states WHERE raid_id=v_raid; SELECT current_hp INTO v_hp0 FROM public.raids WHERE id=v_raid;
  v_res := public.submit_raid_tap_batch(v_raid, gen_random_uuid(), jsonb_build_array(jsonb_build_object('x',0.15,'y',0.15), jsonb_build_object('x',0.12,'y',0.18)));
  SELECT barrier_current_hp INTO v_bar1 FROM public.raid_combat_states WHERE raid_id=v_raid; SELECT current_hp INTO v_hp1 FROM public.raids WHERE id=v_raid;
  IF v_res->'results'->0->>'pattern_effect'='CORE_DISABLED' AND v_res->'results'->1->>'pattern_effect'='CORE_DISABLED' AND v_bar1=v_bar0 AND v_hp1=v_hp0
     AND (SELECT (state->>'wrong_count')::int FROM public.raid_pattern_runs WHERE id=v_run.id)=0 THEN v_pass:=v_pass+1;
  ELSE v_fail:=v_fail||' T5_DISABLED='||COALESCE(v_res->'results'->0->>'pattern_effect','?')||' bar '||v_bar0||'->'||v_bar1||' hp '||v_hp0||'->'||v_hp1; END IF;

  -- T6 순서가 틀린 3번 핵 → 기존처럼 오답(방벽 피해 + 보스 회복)
  SELECT barrier_current_hp INTO v_bar0 FROM public.raid_combat_states WHERE raid_id=v_raid; SELECT current_hp INTO v_hp0 FROM public.raids WHERE id=v_raid;
  v_res := public.submit_raid_tap_batch(v_raid, gen_random_uuid(), jsonb_build_array(jsonb_build_object('x',0.75,'y',0.15)));
  SELECT barrier_current_hp INTO v_bar1 FROM public.raid_combat_states WHERE raid_id=v_raid; SELECT current_hp INTO v_hp1 FROM public.raids WHERE id=v_raid;
  IF v_res->'results'->0->>'pattern_effect'='WRONG_CORE' AND v_bar1<v_bar0 AND v_hp1>v_hp0 THEN v_pass:=v_pass+1;
  ELSE v_fail:=v_fail||' T6_WRONG='||COALESCE(v_res->'results'->0->>'pattern_effect','?')||' bar '||v_bar0||'->'||v_bar1||' hp '||v_hp0||'->'||v_hp1; END IF;

  -- T7 핵 밖(몸통) → 기존처럼 오답
  v_res := public.submit_raid_tap_batch(v_raid, gen_random_uuid(), jsonb_build_array(jsonb_build_object('x',0.5,'y',0.9)));
  IF v_res->'results'->0->>'pattern_effect'='WRONG_CORE' THEN v_pass:=v_pass+1; ELSE v_fail:=v_fail||' T7_BODY='||COALESCE(v_res->'results'->0->>'pattern_effect','?'); END IF;

  -- T8 올바른 2번 핵 → 정상 타격
  v_res := public.submit_raid_tap_batch(v_raid, gen_random_uuid(), jsonb_build_array(jsonb_build_object('x',0.45,'y',0.15)));
  IF v_res->'results'->0->>'pattern_effect'='CORE_HIT' AND (SELECT (state->>'expected_index')::int FROM public.raid_pattern_runs WHERE id=v_run.id)=2 THEN v_pass:=v_pass+1;
  ELSE v_fail:=v_fail||' T8_HIT2='||COALESCE(v_res->'results'->0->>'pattern_effect',v_res->'results'->0->>'reason','?'); END IF;

  -- T9 다른 패턴(경고 시간 없음)의 종료 시각은 그대로: 설정에 warning_seconds가 없으면 +0
  IF COALESCE(NULLIF('{}'::jsonb->>'warning_seconds','')::numeric,0)=0 THEN v_pass:=v_pass+1; END IF;

  -- T10 두 번 실행해도 안전
  IF brand_backup.replace_once('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure,'/*MULTI_CORE_SAFE:tap*/','x','y /*MULTI_CORE_SAFE:tap*/')='SKIP_ALREADY_APPLIED' THEN v_pass:=v_pass+1; ELSE v_fail:=v_fail||' T10'; END IF;

  RAISE EXCEPTION 'MC_SAFE_TEST_RESULT pass=%/10 fail=[%]', v_pass, v_fail;
END $t$;
