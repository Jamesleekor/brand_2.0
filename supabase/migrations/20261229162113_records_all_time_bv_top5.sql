-- 기록실 「가장 높은 숫자에 허락된 자리」: 역대 최고 BV 를 1위만 -> TOP 5 로 (2026-12-30 담임 요청)
-- 1) 2023년 기록 4건 추가 (기존 김승현 115,300 은 그대로)
-- 2) 현재 학급 학생의 최고 BV 와 합쳐 순위를 매긴 뒤 5위까지 내보낸다. 순위 계산 방식은 바꾸지 않는다.
-- 운영 DB 적용 완료 (version 20261229162113). 다시 실행하지 않는다.
INSERT INTO public.records_historical_entries(
  record_key,hall_key,record_type,title,subject_kind,subject_display_name,school_year,period_label,
  rank_position,value_primary,comparison_value,unit,source_kind,metadata,status,sort_order)
SELECT v.k,'THRONE','ALL_TIME_BV','역대 최고 BV','STUDENT',v.nm,2023,'2023',v.rk,v.bv,v.bv,'BV','CURATED',v.md,'ACTIVE',9+v.rk
FROM (VALUES
  ('THRONE_BV_2023_2_CHOIMINJAE','최민재',2,106907::numeric,'{}'::jsonb),
  ('THRONE_BV_2023_3_LEEJUNHYEOK','이준혁(2023)',3,104262::numeric,'{"display_name_note":"2026년 이준혁과 동명이인"}'::jsonb),
  ('THRONE_BV_2023_4_GONGYESEON','공예선',4,102223::numeric,'{}'::jsonb),
  ('THRONE_BV_2023_5_MINSEOHONG','민서홍',5,101860::numeric,'{}'::jsonb)
) v(k,nm,rk,bv,md);

DO $mig$
DECLARE
  v_fn regprocedure := 'public.student_get_records_hall_of_glory()'::regprocedure;
  v_def text := pg_get_functiondef(v_fn);
  v_old text := $a$b.source_kind,b.metadata,10::integer
    from bv_ranked b where b.computed_rank=1$a$;
  v_new text := $b$b.source_kind,b.metadata,(9+b.computed_rank)::integer
    from bv_ranked b where b.computed_rank<=5$b$;
BEGIN
  IF (length(v_def)-length(replace(v_def,v_old,'')))/length(v_old) <> 1 THEN
    RAISE EXCEPTION 'patch anchor mismatch';
  END IF;
  EXECUTE replace(v_def,v_old,v_new);
END $mig$;
