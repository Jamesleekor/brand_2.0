-- B.R.A.N.D 2.0 — 엘리제아 필살기 「장미의 종막」 시점 조정 (2026-12-12)
-- 필살기 전용 영상 V11b(8.0초, 꽃잎이 렌즈를 덮는 순간에서 자름)에 맞춰
-- 「엘리제아 패턴 세트 넣기」의 기본값을 시전 7초 → 8초, 지속 11초 → 12초로 바꾼다.
-- 함수 본문 중 해당 한 줄만 교체한다 (brand_backup.replace_once: 백업 후 교체, 이미 적용됐으면 건너뜀).

select brand_backup.replace_once(
  'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure,
  'FINALE_V11B_TIMING',
  $n$25::numeric,  11::numeric, 0::numeric,    jsonb_build_object('special_kind','FINALE','cast_seconds',7,$n$,
  $r$25::numeric,  12::numeric /* FINALE_V11B_TIMING */, 0::numeric,    jsonb_build_object('special_kind','FINALE','cast_seconds',8,$r$
);
