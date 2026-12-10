-- 천공 미궁 #05 — 공개 전 테스트요원(is_test_account) 계정에만 사전 테스트를 연다.
-- 사전 테스트 기록은 서버에서 검증되지만 순위·월간 확정·Guild 2에는 들어가지 않는다. 다시 실행해도 안전.
INSERT INTO public.arcade_prerelease_test_access(classroom_id, student_id, game_id, is_enabled, created_by_user_id, updated_by_user_id)
SELECT s.classroom_id, s.id, g.id, true, c.teacher_user_id, c.teacher_user_id
FROM public.students s
JOIN public.classrooms c ON c.id = s.classroom_id AND c.is_active
CROSS JOIN (SELECT id FROM public.arcade_games WHERE code = 'cheongong_05') g
WHERE s.is_test_account AND s.transferred_at IS NULL AND c.teacher_user_id IS NOT NULL
ON CONFLICT (student_id, game_id) DO UPDATE SET is_enabled = true, updated_at = now();
SELECT s.id, s.name, s.classroom_id, a.is_enabled FROM public.arcade_prerelease_test_access a JOIN public.students s ON s.id = a.student_id
WHERE a.game_id = (SELECT id FROM public.arcade_games WHERE code = 'cheongong_05');
