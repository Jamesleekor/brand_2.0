-- 천공 미궁 #05 — 모든 학생에게 공개 (한국 날짜 오늘부터). 프런트엔드 배포를 마친 뒤 실행한다.
UPDATE public.arcade_games
SET available_from = (now() AT TIME ZONE 'Asia/Seoul')::date
WHERE code = 'cheongong_05' AND available_from > (now() AT TIME ZONE 'Asia/Seoul')::date
RETURNING code, available_from;
