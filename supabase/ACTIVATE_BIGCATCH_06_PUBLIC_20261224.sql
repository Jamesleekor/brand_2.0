-- 월척의 바다를 학생 모두에게 엽니다. 테스트요원 확인이 끝난 뒤에만 실행하세요.
-- 이날(한국 날짜)부터 아케이드 화면에 나타나고, 낚시로 번 골드가 실제로 지급됩니다.
UPDATE public.arcade_games SET available_from = (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date, updated_at = now() WHERE code = 'bigcatch_06' RETURNING code, internal_name, available_from;
