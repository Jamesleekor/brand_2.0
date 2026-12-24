-- 월척의 바다 #06 설치 확인. 모든 칸이 true여야 합니다. 읽기만 하며 아무것도 바꾸지 않습니다.
SELECT
  (SELECT count(*) = 48 FROM public.arcade_bigcatch_06_species) AS species_48,
  (SELECT count(*) = 9 AND bool_and(c.relrowsecurity) FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname LIKE 'arcade\_bigcatch\_06\_%') AS tables_9_rls,
  (SELECT count(*) = 0 FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name LIKE 'arcade\_bigcatch\_06\_%' AND grantee IN ('anon', 'authenticated')) AS no_direct_table_access,
  (SELECT count(*) = 8 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'student\_%bigcatch\_06%' AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')) AS student_functions_8,
  (SELECT bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'arcade\_bigcatch\_06\_%') AS helpers_locked,
  (SELECT is_active AND available_from = DATE '2099-12-31' FROM public.arcade_games WHERE code = 'bigcatch_06') AS hidden_from_students,
  (SELECT max_attempts = 1 AND target_rank_count = 10 AND is_enabled FROM public.arcade_verification_game_configs c JOIN public.arcade_games g ON g.id = c.game_id WHERE g.code = 'bigcatch_06') AS official_once,
  (SELECT count(*) >= 1 FROM public.arcade_prerelease_test_access a JOIN public.arcade_games g ON g.id = a.game_id WHERE g.code = 'bigcatch_06' AND a.is_enabled) AS test_agent_ready,
  (SELECT position('bigcatch_06' IN pg_get_functiondef('public.teacher_freeze_arcade_monthly_period(bigint)'::regprocedure)) > 0) AS freeze_separated,
  (SELECT bool_and((public.arcade_bigcatch_06_build(s, 1 + (s % 3)::int, 'oak', 'crew', 50)->>'k') IS NOT NULL) FROM generate_series(1, 60) s) AS engine_runs;
