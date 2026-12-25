-- 월척의 바다 교사용 낚시 횟수: 기간 안에서 학생마다 몇 번 던져 몇 마리를 잡았는지 센다 (읽기만 한다)
-- 연습 항해만 센다. 공인 도전 15번, 테스트요원, 무효 처리한 항해는 빼고, 창을 닫아 10분 넘게 끝나지 않은 던지기는 놓친 것으로 센다.
CREATE OR REPLACE FUNCTION public.teacher_get_bigcatch_06_period_stats(p_period_id bigint) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $f$
DECLARE v_classroom_id integer; p public.arcade_ranking_periods; v_rows jsonb;
BEGIN
  PERFORM public.ensure_teacher_role();
  v_classroom_id := public.current_classroom_id();
  SELECT * INTO p FROM public.arcade_ranking_periods WHERE id = p_period_id AND classroom_id = v_classroom_id;
  IF NOT FOUND THEN RAISE EXCEPTION '[ARCADE] ranking period not found in this classroom.' USING ERRCODE = 'P0205'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.student_id), '[]'::jsonb) INTO v_rows FROM (
    SELECT c.student_id, count(DISTINCT v.id)::integer AS voyages, count(*)::integer AS casts,
      count(*) FILTER (WHERE c.status = 'CAUGHT')::integer AS caught, count(*) FILTER (WHERE c.status <> 'CAUGHT')::integer AS lost,
      count(DISTINCT c.k) FILTER (WHERE c.status = 'CAUGHT')::integer AS species,
      jsonb_build_array(count(*) FILTER (WHERE c.sea = 1), count(*) FILTER (WHERE c.sea = 2), count(*) FILTER (WHERE c.sea = 3)) AS sea_casts,
      jsonb_build_array(count(*) FILTER (WHERE c.sea = 1 AND c.status = 'CAUGHT'), count(*) FILTER (WHERE c.sea = 2 AND c.status = 'CAUGHT'), count(*) FILTER (WHERE c.sea = 3 AND c.status = 'CAUGHT')) AS sea_caught,
      max(c.cast_at) AS last_cast_at
    FROM public.arcade_bigcatch_06_casts c JOIN public.arcade_bigcatch_06_voyages v ON v.id = c.voyage_id
    WHERE v.classroom_id = v_classroom_id AND public.is_official_participant(c.student_id)
      AND c.cast_at >= p.starts_at AND c.cast_at < p.ends_at_exclusive
      AND (c.status <> 'PENDING' OR c.cast_at < now() - interval '10 minutes')
      AND NOT EXISTS (SELECT 1 FROM public.arcade_run_moderation_events m WHERE m.run_id = v.run_id AND m.event_kind = 'INVALIDATE')
    GROUP BY c.student_id) t;
  RETURN jsonb_build_object('period_id', p.id, 'rows', v_rows);
END $f$;
REVOKE ALL ON FUNCTION public.teacher_get_bigcatch_06_period_stats(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_get_bigcatch_06_period_stats(bigint) TO authenticated;
