-- 주문 각인 난이도 1~10 — 되돌림 테스트(마지막 RAISE로 모두 취소). 시험용 학급 5번만 사용.
DO $t$
DECLARE v_teacher uuid; v_raid bigint; v_cfg jsonb; v_eff jsonb; v_pass int := 0; v_fail text := ''; v_seq text; v_sid bigint; v_ps jsonb; i int; v_bad int := 0; v_letters text := '';
BEGIN
  -- T1 단계표: 4단계 = 12글자·GH(옛 어려움), 5=20·GH, 6=24·GH, 7=20·FULL, 10=40·FULL
  IF (public.raid_inscription_level_profile(4)->>'letter_count')::int = 12 AND public.raid_inscription_level_profile(4)->>'key_set' = 'GH'
     AND (public.raid_inscription_level_profile(5)->>'letter_count')::int = 20 AND (public.raid_inscription_level_profile(6)->>'letter_count')::int = 24
     AND (public.raid_inscription_level_profile(7)->>'letter_count')::int = 20 AND public.raid_inscription_level_profile(7)->>'key_set' = 'FULL'
     AND (public.raid_inscription_level_profile(8)->>'letter_count')::int = 24 AND (public.raid_inscription_level_profile(9)->>'letter_count')::int = 32
     AND (public.raid_inscription_level_profile(10)->>'letter_count')::int = 40 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T1_TABLE'; END IF;

  -- T2 FULL 문자열: 40글자, A~Z만, 세 글자 연속 없음, 홈 줄 밖 글자도 나옴
  FOR i IN 1..200 LOOP
    v_seq := public.raid_inscription_make_sequence(40, 'FULL');
    IF length(v_seq) <> 40 OR v_seq !~ '^[A-Z]+$' OR v_seq ~ '(.)\1\1' THEN v_bad := v_bad + 1; END IF;
    v_letters := v_letters || v_seq;
  END LOOP;
  IF v_bad = 0 AND v_letters ~ '[QWERTYUIOPZXCVBNM]' AND (SELECT count(DISTINCT c) FROM regexp_split_to_table(v_letters, '') c) = 26 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T2_FULL bad=' || v_bad; END IF;
  -- T3 BASE/GH 문자열은 기존 키만
  IF public.raid_inscription_make_sequence(20, 'BASE') ~ '^[ASDFJKL]{20}$' AND public.raid_inscription_make_sequence(24, 'GH') ~ '^[ASDFGHJKL]{24}$'
     AND public.raid_inscription_make_sequence(12, true) ~ '^[ASDFGHJKL]{12}$' THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T3_KEYS'; END IF;

  SELECT teacher_user_id INTO v_teacher FROM public.classrooms WHERE id = 5;
  PERFORM set_config('request.jwt.claim.sub', v_teacher::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_teacher, 'role', 'authenticated')::text, true);
  UPDATE public.raids SET status = 'FAILED' WHERE classroom_id = 5 AND status IN ('LOBBY_OPEN','ACTIVE','PAUSED');
  INSERT INTO public.raids(classroom_id,title,boss_name,boss_element,max_hp,current_hp,status,damage_coefficient,variance_min,variance_max,crit_multiplier,tap_rate_limit_per_second)
  VALUES (5,'LV','난이도 테스트','FIRE',10000,10000,'DRAFT',1,1,1,2,7) RETURNING id INTO v_raid;

  -- T4 설정 전: 기본은 난이도 1, 단계표 10개
  v_cfg := public.teacher_get_raid_inscription_config(v_raid);
  IF v_cfg->>'difficulty' = 'LEVEL' AND (v_cfg->>'level')::int = 1 AND jsonb_array_length(v_cfg->'levels') = 10 AND (v_cfg->>'time_limit_seconds')::numeric = 20
  THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T4_DEFAULT=' || COALESCE(v_cfg->>'difficulty','?'); END IF;

  -- T5 난이도 10 + 제한 시간 45초 저장 → 40글자·FULL·45초
  v_cfg := public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('enabled', true, 'difficulty', 'LEVEL', 'level', 10, 'time_limit_seconds', 45,
           'player_count', 6, 'auto_trigger_percents', jsonb_build_array(70), 'corruption_count', 3, 'selection_mode', 'RANDOM'));
  IF (v_cfg->>'level')::int = 10 AND (v_cfg->>'letter_count')::int = 40 AND v_cfg->>'key_set' = 'FULL' AND (v_cfg->>'time_limit_seconds')::numeric = 45
     AND (v_cfg->>'boss_damage_percent')::numeric = 15 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T5_SAVE10=' || v_cfg::text; END IF;

  -- T6 난이도 4 + 시간 미입력 → 12글자·GH·20초
  v_cfg := public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('enabled', true, 'difficulty', 'LEVEL', 'level', 4, 'player_count', 8, 'corruption_count', 3));
  IF (v_cfg->>'letter_count')::int = 12 AND v_cfg->>'key_set' = 'GH' AND (v_cfg->>'use_gh')::boolean AND (v_cfg->>'time_limit_seconds')::numeric = 20
  THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T6_SAVE4'; END IF;

  -- T7 옛 방식(어려움) 저장도 그대로 동작
  v_cfg := public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('enabled', true, 'difficulty', 'HARD', 'player_count', 8, 'corruption_count', 3, 'time_limit_seconds', 30));
  IF v_cfg->>'difficulty' = 'HARD' AND (v_cfg->>'letter_count')::int = 12 AND v_cfg->>'key_set' = 'GH' AND (v_cfg->>'time_limit_seconds')::numeric = 30
  THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T7_LEGACY'; END IF;

  -- T8 잘못된 값 거절(난이도 11, 시간 70초)
  BEGIN
    PERFORM public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('difficulty', 'LEVEL', 'level', 11));
    v_fail := v_fail || ' T8_LEVEL11_ACCEPTED';
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      PERFORM public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('difficulty', 'LEVEL', 'level', 3, 'time_limit_seconds', 70));
      v_fail := v_fail || ' T8_TIME70_ACCEPTED';
    EXCEPTION WHEN OTHERS THEN v_pass := v_pass + 1; END;
  END;

  -- T9 실제 각인 시작: 난이도 9(32글자·FULL) → 첫 문자열 32글자, 학생 화면 상태에 level·key_set
  PERFORM public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('enabled', true, 'difficulty', 'LEVEL', 'level', 9, 'time_limit_seconds', 40, 'player_count', 4, 'corruption_count', 2));
  UPDATE public.raids SET status = 'ACTIVE', starts_at = now(), ends_at = now() + interval '10 minutes' WHERE id = v_raid;
  v_sid := public.raid_inscription_begin(v_raid, 'TEACHER', NULL);
  SELECT first_sequence INTO v_seq FROM public.raid_inscription_sessions WHERE id = v_sid;
  v_ps := public.raid_inscription_public_state(v_raid, NULL);
  IF length(v_seq) = 32 AND v_seq ~ '^[A-Z]+$' AND (v_ps->>'level')::int = 9 AND v_ps->>'key_set' = 'FULL' AND (v_ps->>'letter_count')::int = 32
     AND (v_ps->>'time_limit_ms')::int = 40000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T9_SESSION seq=' || COALESCE(v_seq,'null') || ' ps=' || COALESCE(v_ps::text,'null'); END IF;

  -- T10 교사 진행 패널 상태에도 level·key_set
  v_ps := public.teacher_get_raid_inscription_pick_state(v_raid);
  IF (v_ps->'config'->>'level')::int = 9 AND v_ps->'config'->>'key_set' = 'FULL' THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' T10_PICK'; END IF;

  RAISE EXCEPTION 'LEVELS_TEST_RESULT pass=%/10 fail=[%]', v_pass, v_fail;
END $t$;
