-- 주문 각인 20초 고정 — 되돌림 테스트 (마지막 RAISE로 모두 취소)
DO $t$
DECLARE v_teacher uuid; v_raid bigint; v_cfg jsonb; v_pass int := 0; v_fail text := '';
BEGIN
  IF (public.raid_inscription_profile('EASY')->>'time_limit_ms')::int = 20000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' EASY'; END IF;
  IF (public.raid_inscription_profile('NORMAL')->>'time_limit_ms')::int = 20000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' NORMAL'; END IF;
  IF (public.raid_inscription_profile('HARD')->>'time_limit_ms')::int = 20000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' HARD'; END IF;
  -- 다른 값은 그대로인지
  IF (public.raid_inscription_profile('HARD')->>'letter_count')::int = 12 AND (public.raid_inscription_profile('HARD')->>'use_gh')::boolean
     AND (public.raid_inscription_profile('NORMAL')->>'letter_count')::int = 10 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' OTHER_VALUES'; END IF;

  SELECT teacher_user_id INTO v_teacher FROM public.classrooms WHERE id = 5;
  PERFORM set_config('request.jwt.claim.sub', v_teacher::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_teacher, 'role', 'authenticated')::text, true);
  UPDATE public.raids SET status = 'FAILED' WHERE classroom_id = 5 AND status IN ('LOBBY_OPEN','ACTIVE','PAUSED');
  INSERT INTO public.raids(classroom_id,title,boss_name,boss_element,max_hp,current_hp,status,damage_coefficient,variance_min,variance_max,crit_multiplier,tap_rate_limit_per_second)
  VALUES (5,'T20','시간 테스트','FIRE',10000,10000,'DRAFT',1,1,1,2,7) RETURNING id INTO v_raid;

  -- 직접 설정 16글자에 45초를 보내도 20초로 저장
  v_cfg := public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('enabled', true, 'difficulty', 'CUSTOM', 'letter_count', 16, 'use_gh', true,
           'time_limit_seconds', 45, 'player_count', 8, 'auto_trigger_percents', jsonb_build_array(70), 'boss_damage_percent', 6, 'barrier_heal_percent', 30,
           'corruption_count', 3, 'corruption_seconds', 15, 'corruption_label', '타락', 'selection_mode', 'RANDOM'));
  IF (v_cfg->>'time_limit_seconds')::numeric = 20 AND (v_cfg->>'letter_count')::int = 16 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' CUSTOM_SAVE=' || (v_cfg->>'time_limit_seconds'); END IF;
  IF (SELECT time_limit_ms FROM public.raid_inscription_configs WHERE raid_id = v_raid) = 20000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' CUSTOM_ROW'; END IF;

  -- 보통 저장 → 20초
  v_cfg := public.teacher_save_raid_inscription_config(v_raid, jsonb_build_object('enabled', true, 'difficulty', 'NORMAL', 'player_count', 8, 'corruption_count', 3));
  IF (v_cfg->>'time_limit_seconds')::numeric = 20 AND (v_cfg->>'letter_count')::int = 10 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' NORMAL_SAVE'; END IF;

  -- 예전 방식으로 다른 값이 들어 있어도 실제 적용값은 20초
  UPDATE public.raid_inscription_configs SET time_limit_ms = 33000 WHERE raid_id = v_raid;
  IF (public.raid_inscription_effective_config(v_raid)->>'time_limit_ms')::int = 20000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' EFFECTIVE'; END IF;

  -- 선생님 화면 프리셋 값
  IF (v_cfg->'presets'->'HARD'->>'time_limit_ms')::int = 20000 AND (v_cfg->'presets'->'NORMAL'->>'time_limit_ms')::int = 20000 THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' PRESETS'; END IF;

  -- 두 번 실행해도 안전(SKIP)
  IF brand_backup.replace_once('public.raid_inscription_profile(text)'::regprocedure, '/*INSCRIPTION:time20_hard*/', 'x', 'y /*INSCRIPTION:time20_hard*/') = 'SKIP_ALREADY_APPLIED' THEN v_pass := v_pass + 1; ELSE v_fail := v_fail || ' IDEMPOTENT'; END IF;

  RAISE EXCEPTION 'T20_TEST_RESULT pass=%/10 fail=[%]', v_pass, v_fail;
END $t$;
