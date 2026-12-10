-- 천공 미궁 #05 적용 전 점검 (읽기 전용). 모든 줄이 ok = true 여야 적용한다.
SELECT 'game code not registered yet (or already hidden-registered)' AS check_name,
       NOT EXISTS (SELECT 1 FROM public.arcade_games WHERE code = 'cheongong_05' AND available_from <= (now() AT TIME ZONE 'Asia/Seoul')::date) AS ok
UNION ALL SELECT 'shared arcade functions exist',
       to_regprocedure('public.student_create_arcade_run(text)') IS NOT NULL
   AND to_regprocedure('public.student_begin_arcade_run(bigint)') IS NOT NULL
   AND to_regprocedure('public.arcade_capture_verification_attempt(bigint)') IS NOT NULL
   AND to_regprocedure('public.arcade_sha256_hex(text)') IS NOT NULL
   AND to_regprocedure('public.is_live_test_agent(integer)') IS NOT NULL
UNION ALL SELECT 'gen_random_uuid available', to_regprocedure('gen_random_uuid()') IS NOT NULL
UNION ALL SELECT 'error codes P05M* unused',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname NOT LIKE '%cheongong%' AND pg_get_functiondef(p.oid) LIKE '%P05M%')
UNION ALL SELECT 'verification config table has unique game_id',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.arcade_verification_game_configs'::regclass AND contype IN ('u','p') AND pg_get_constraintdef(oid) LIKE '%game_id%')
UNION ALL SELECT 'semantics table has unique game_id',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.arcade_analytics_game_semantics'::regclass AND contype IN ('u','p') AND pg_get_constraintdef(oid) LIKE '%game_id%');
