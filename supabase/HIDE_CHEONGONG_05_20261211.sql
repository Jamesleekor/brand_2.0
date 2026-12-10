-- 천공 미궁 #05 — 다시 숨김 (문제가 생겼을 때 되돌리기). 기록은 지우지 않는다.
-- 숨긴 뒤에도 이미 진행 중인 도전은 제출할 수 있고, 새 도전만 시작되지 않는다(테스트요원 사전 테스트는 계속 가능).
UPDATE public.arcade_games SET available_from = DATE '2099-12-31'
WHERE code = 'cheongong_05'
RETURNING code, available_from;
