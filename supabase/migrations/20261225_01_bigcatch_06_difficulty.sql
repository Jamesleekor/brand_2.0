-- 월척의 바다 난이도 조정: 기본 버티는 시간 21초 → 16초, 빗나갈 때 줄어드는 시간 노을 바다 1.1 → 1.25초, 달빛 심해 1.3 → 1.5초
-- 화면의 bigcatchEngine.ts와 함께 바꿔야 한다. 숫자 세 개만 바꾸며, 이미 바뀌어 있으면 아무 일도 하지 않는다.
DO $$
DECLARE d text := pg_get_functiondef('public.arcade_bigcatch_06_const()'::regprocedure);
BEGIN
  IF position('"base":{"ms":16000' IN d) > 0 AND position('"miss":125,"dy":9' IN d) > 0 AND position('"miss":150,"dy":15' IN d) > 0 THEN RETURN; END IF;
  IF position('"base":{"ms":21000' IN d) = 0 OR position('"miss":110,"dy":9' IN d) = 0 OR position('"miss":130,"dy":15' IN d) = 0 THEN RAISE EXCEPTION '월척의 바다 규칙이 예상과 달라 멈췄습니다. 아무것도 바뀌지 않았습니다.'; END IF;
  EXECUTE replace(replace(replace(d, '"base":{"ms":21000', '"base":{"ms":16000'), '"miss":110,"dy":9', '"miss":125,"dy":9'), '"miss":130,"dy":15', '"miss":150,"dy":15');
END $$;
