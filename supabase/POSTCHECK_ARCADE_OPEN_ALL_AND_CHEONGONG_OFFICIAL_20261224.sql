-- 읽기 전용 점검. APPLY_ARCADE_OPEN_ALL_AND_CHEONGONG_OFFICIAL_20261224.sql 을 실행한 뒤 한 번 돌린다. 모든 행의 ok가 true면 정상.
SELECT '01. 전체 열기 함수' AS item, to_regprocedure('public.teacher_start_all_arcade_verification_sessions(bigint,text)') IS NOT NULL AS ok
UNION ALL SELECT '02. 로그인하지 않은 접근 차단', NOT has_function_privilege('anon', 'public.teacher_start_all_arcade_verification_sessions(bigint,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.student_create_cheongong_05_verification_run(bigint,uuid,integer)', 'EXECUTE')
UNION ALL SELECT '03. 화면에서 부를 수 있음', has_function_privilege('authenticated', 'public.teacher_start_all_arcade_verification_sessions(bigint,text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.student_create_cheongong_05_verification_run(bigint,uuid,integer)', 'EXECUTE')
UNION ALL SELECT '04. 미로 고르는 내부 함수는 직접 못 부름', NOT has_function_privilege('authenticated', 'public.arcade_cheongong_05_verify_maze(integer,bigint,integer,integer,integer)', 'EXECUTE')
UNION ALL SELECT '05. 새 표를 화면에서 직접 못 읽음', NOT has_table_privilege('authenticated', 'public.arcade_cheongong_05_verify_slots', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.arcade_cheongong_05_verify_orders', 'SELECT')
UNION ALL SELECT '06. 공인 도전 차단 해제', position('P05M7' IN pg_get_functiondef('public.arcade_cheongong_05_bind_on_playing()'::regprocedure)) = 0
UNION ALL SELECT '07. 기간 기록 표에 천공 미궁 포함', position('cheongong_05' IN pg_get_functiondef('public.teacher_get_arcade_period_records(bigint)'::regprocedure)) > 0
UNION ALL SELECT '08. 미공개 미로 1~30층 모두 12개', (SELECT count(*) = 30 AND min(c) = 12 AND max(c) = 12 FROM (
    SELECT floor, count(*) AS c FROM public.arcade_cheongong_05_mazes WHERE pool = 'VERIFY' GROUP BY floor) f)
UNION ALL SELECT '09. 일반 미로 1,800개 그대로', (SELECT count(*) = 1800 FROM public.arcade_cheongong_05_mazes WHERE pool = 'GENERAL')
UNION ALL SELECT '10. 인증 기준: 30층 20초 → 30층 25초 이내', public.arcade_cheongong_05_verify_threshold(30979999, 80) = 30974999
  AND position('arcade_cheongong_05_verify_threshold' IN pg_get_functiondef('public.teacher_start_arcade_verification_session(bigint,text,integer)'::regprocedure)) > 0
ORDER BY item;
