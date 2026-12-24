-- 월척의 바다를 다시 테스트요원에게만 보이게 합니다. 도감·기록·골드는 그대로 남습니다.
UPDATE public.arcade_games SET available_from = DATE '2099-12-31', updated_at = now() WHERE code = 'bigcatch_06' RETURNING code, internal_name, available_from;
