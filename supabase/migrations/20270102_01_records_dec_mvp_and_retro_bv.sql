-- 기록실 정정 (2027-01-02 담임 요청)
--  1) 늦게 지급된 지난달 보상은 '한 달 최대 BV 상승량' 기록에서만 뺀다 (부희주 12월 7건, 4,000 BV)
--  2) 월간 MVP 대적자를 5명까지 등록할 수 있게 한다
--  3) 2026년 12월 월간 MVP 등록
-- 학생의 실제 BV, 거래 내역, MVP 기초 데이터는 바뀌지 않는다.

-- 기존 범위(MONTHLY_BV_GAIN)는 MVP 기초 데이터·신규 지원 계산도 함께 쓰므로 기록실 전용 범위를 따로 둔다.
ALTER TABLE private.transaction_record_exclusions
  DROP CONSTRAINT transaction_record_exclusions_scope_ck,
  ADD CONSTRAINT transaction_record_exclusions_scope_ck CHECK (record_scope IN ('MONTHLY_BV_GAIN', 'RECORDS_HALL_BV_GAIN')),
  DROP CONSTRAINT transaction_record_exclusions_reason_ck,
  ADD CONSTRAINT transaction_record_exclusions_reason_ck CHECK (
    (record_scope = 'MONTHLY_BV_GAIN' AND reason_code = 'NEWBIE_SETTLEMENT_RESTORATION')
    OR (record_scope = 'RECORDS_HALL_BV_GAIN' AND reason_code = 'LATE_PAID_FOR_EARLIER_MONTH'));

CREATE OR REPLACE FUNCTION public.internal_refresh_records_monthly_bv_gain(p_month_start date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_written integer;
BEGIN
  IF p_month_start <> date_trunc('month', p_month_start::timestamp)::date
     OR (p_month_start + interval '1 month')::date > (now() AT TIME ZONE 'Asia/Seoul')::date THEN
    RAISE EXCEPTION 'only a finished month can be captured';
  END IF;
  INSERT INTO public.records_monthly_bv_gain_snapshots(classroom_id, student_id, month_start, school_year, student_name, brand_name, net_gain)
  SELECT s.classroom_id, s.id, p_month_start, c.school_year, s.name, s.brand_name,
         private.compute_official_monthly_bv_gain(s.id, p_month_start)
         - coalesce((SELECT sum(t.amount) FROM public.transactions t
             JOIN private.transaction_record_exclusions x ON x.transaction_id = t.id AND x.record_scope = 'RECORDS_HALL_BV_GAIN'
             WHERE t.student_id = s.id AND t.value_token = 'BV'::public.value_token_type
               AND t.created_at >= private.newbie_support_start_ts(p_month_start)
               AND t.created_at < private.newbie_support_start_ts((p_month_start + interval '1 month')::date)
               AND NOT EXISTS (SELECT 1 FROM private.transaction_record_exclusions m
                 WHERE m.transaction_id = t.id AND m.record_scope = 'MONTHLY_BV_GAIN')), 0)::bigint
  FROM public.students s
  JOIN public.classrooms c ON c.id = s.classroom_id
  WHERE c.is_active AND c.school_year = extract(year FROM p_month_start)::integer
    AND c.name NOT IN ('B.R.A.N.D TEST', 'B.R.A.N.D LOADTEST')
    AND public.is_official_participant(s.id)
  ON CONFLICT (student_id, month_start) DO UPDATE SET
    net_gain = excluded.net_gain, student_name = excluded.student_name,
    brand_name = excluded.brand_name, captured_at = now();
  GET DIAGNOSTICS v_written = ROW_COUNT;
  RETURN v_written;
END $$;

-- 9·10·11월 전담 타이틀 6건(각 500)과 11월 길드 1위 1건(1,000)
INSERT INTO private.transaction_record_exclusions(transaction_id, record_scope, reason_code)
SELECT t.id, 'RECORDS_HALL_BV_GAIN', 'LATE_PAID_FOR_EARLIER_MONTH'
FROM public.transactions t
WHERE t.id IN (32687, 33926, 33938, 33960, 33964, 33982, 33986)
  AND t.student_id = 12 AND t.value_token = 'BV'::public.value_token_type AND NOT t.is_reversed
  AND t.memo ~ '(\[MVP\] (9|10|11)월 (영어|과학|체육) MVP|\[길드\] 11월 길드 1위)$';

SELECT public.internal_refresh_records_monthly_bv_gain('2026-12-01');

DO $$
DECLARE v_def text := pg_get_functiondef('public.teacher_save_records_monthly_mvp(integer,integer,integer[],text,text,text)'::regprocedure);
BEGIN
  IF strpos(v_def, 'cardinality(v_ids) > 3') = 0 OR strpos(v_def, '서로 다른 학생 3명까지') = 0 THEN RAISE EXCEPTION 'patch anchor mismatch'; END IF;
  EXECUTE replace(replace(v_def, 'cardinality(v_ids) > 3', 'cardinality(v_ids) > 5'), '서로 다른 학생 3명까지', '서로 다른 학생 5명까지');
END $$;

INSERT INTO public.records_monthly_mvp_archive(period_key, school_year, month_no, period_label, winner_display_name, winner_student_id,
  finalists, source_kind, source_ref, metadata, status)
VALUES ('2026-12', 2026, 12, '2026년 12월', '부희주', 12,
  '["부희주","김서영","한서현","이준혁","정민준","이태우"]', 'CURATED', 'DECEMBER_2026_MVP_CONFIRMED',
  jsonb_build_object('incarnation_title', '새벽 앞에 선 자', 'incarnation_theme', 'DAWN_CALLER', 'finalist_count', 6,
    'rival_order', jsonb_build_array('김서영','한서현','이준혁','정민준','이태우'),
    'portrait_url', 'https://jamesleekor.github.io/brand_2.0/records/mvp/2026/December_MVP.webp'), 'ACTIVE');

-- 검증: 하나라도 다르면 전체가 취소된다.
DO $$
BEGIN
  IF (SELECT net_gain FROM public.records_monthly_bv_gain_snapshots WHERE student_id = 12 AND month_start = '2026-12-01') <> 13800 THEN
    RAISE EXCEPTION 'unexpected December gain'; END IF;
  IF (SELECT array_agg(x.n || ':' || x.c ORDER BY x.n) FROM (
        SELECT f.n, count(*) c FROM public.records_monthly_mvp_archive a, jsonb_array_elements_text(a.finalists) f(n)
        WHERE a.status = 'ACTIVE' AND a.school_year = 2026 AND f.n IN ('김서영','한서현','류은우') GROUP BY f.n) x)
     <> ARRAY['김서영:7','류은우:5','한서현:6'] THEN RAISE EXCEPTION 'unexpected finalist counts'; END IF;
END $$;
