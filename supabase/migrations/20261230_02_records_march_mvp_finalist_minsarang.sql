-- 2026-12-30 기록실 월간 MVP: 3월 본선 대적자에 빠져 있던 민사랑을 마지막 순서로 추가 (production 적용 완료)
-- 여러 번 실행해도 중복으로 들어가지 않는다.
update public.records_monthly_mvp_archive
set finalists = finalists || '["민사랑"]'::jsonb,
    metadata = metadata || '{"finalist_count":4}'::jsonb,
    updated_at = now()
where period_key = '2026-03' and not (finalists ? '민사랑');
