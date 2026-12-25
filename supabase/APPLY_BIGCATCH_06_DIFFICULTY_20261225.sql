-- 월척의 바다 난이도 조정: 기본 버티는 시간 21초 → 16초, 빗나갈 때 줄어드는 시간 노을 바다 1.1 → 1.25초, 달빛 심해 1.3 → 1.5초
-- 화면의 bigcatchEngine.ts와 함께 바꿔야 한다. 숫자 세 개만 바꾸며, 이미 바뀌어 있으면 아무 일도 하지 않는다.
DO $$
DECLARE d text := pg_get_functiondef('public.arcade_bigcatch_06_const()'::regprocedure);
BEGIN
  IF position('"base":{"ms":16000' IN d) > 0 AND position('"miss":125,"dy":9' IN d) > 0 AND position('"miss":150,"dy":15' IN d) > 0 THEN RETURN; END IF;
  IF position('"base":{"ms":21000' IN d) = 0 OR position('"miss":110,"dy":9' IN d) = 0 OR position('"miss":130,"dy":15' IN d) = 0 THEN RAISE EXCEPTION '월척의 바다 규칙이 예상과 달라 멈췄습니다. 아무것도 바뀌지 않았습니다.'; END IF;
  EXECUTE replace(replace(replace(d, '"base":{"ms":21000', '"base":{"ms":16000'), '"miss":110,"dy":9', '"miss":125,"dy":9'), '"miss":130,"dy":15', '"miss":150,"dy":15');
END $$;

-- 월척의 바다 난이도 조정: 끌어올 거리를 모든 바다에서 30% 늘린다 (바다별 비율 100/120/128 → 130/156/166)
-- 화면의 bigcatchEngine.ts와 함께 바꿔야 한다. 숫자 세 개만 바꾸며, 이미 바뀌어 있으면 아무 일도 하지 않는다.
DO $$
DECLARE d text := pg_get_functiondef('public.arcade_bigcatch_06_const()'::regprocedure);
BEGIN
  IF position('"sp":92,"dist":130' IN d) > 0 AND position('"sp":130,"dist":156' IN d) > 0 AND position('"sp":156,"dist":166' IN d) > 0 THEN RETURN; END IF;
  IF position('"sp":92,"dist":100' IN d) = 0 OR position('"sp":130,"dist":120' IN d) = 0 OR position('"sp":156,"dist":128' IN d) = 0 THEN RAISE EXCEPTION '월척의 바다 규칙이 예상과 달라 멈췄습니다. 아무것도 바뀌지 않았습니다.'; END IF;
  EXECUTE replace(replace(replace(d, '"sp":92,"dist":100', '"sp":92,"dist":130'), '"sp":130,"dist":120', '"sp":130,"dist":156'), '"sp":156,"dist":128', '"sp":156,"dist":166');
END $$;
