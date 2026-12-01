BEGIN;

CREATE OR REPLACE FUNCTION public._homework_trust_rows(p_session_id bigint)
RETURNS TABLE (
  student_id integer, student_name text, homework_count bigint, homework_pct numeric,
  mission_count bigint, pending_missions bigint, mission_penalty_pct numeric,
  trust_pct numeric, ready boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
WITH session AS (
  SELECT s.*, date_trunc('month', s.evaluation_end_date::timestamp)::date AS month_start,
    least(s.evaluation_end_date, (now() AT TIME ZONE 'Asia/Seoul')::date) AS through_date
  FROM public.mvp_foundation_sessions s
  WHERE s.id = p_session_id
), eligible AS (
  SELECT DISTINCT st.id AS student_id, st.name::text AS student_name
  FROM session s
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.draft_data->'students', '[]'::jsonb)) AS x
  JOIN public.students st ON st.id = (x->>'student_id')::integer AND st.classroom_id = s.classroom_id
), previous_session AS (
  SELECT prev.id, prev.status
  FROM session s
  JOIN public.mvp_foundation_sessions prev ON prev.classroom_id = s.classroom_id
    AND prev.evaluation_end_date >= (s.month_start - interval '1 month')::date
    AND prev.evaluation_end_date < s.month_start
  ORDER BY (prev.status = 'FINALIZED') DESC, prev.evaluation_end_date DESC, prev.id DESC
  LIMIT 1
), baseline AS (
  SELECT i.student_id, i.operational_trust_pct AS pct
  FROM previous_session p
  JOIN public.mvp_foundation_teacher_inputs i ON i.session_id = p.id
  WHERE p.status = 'DRAFT'
  UNION ALL
  SELECT ss.student_id, ss.operational_trust_pct
  FROM previous_session p
  JOIN public.mvp_foundation_student_snapshots ss ON ss.session_id = p.id
  WHERE p.status = 'FINALIZED'
), homework AS (
  SELECT r.student_id, count(*) AS n,
    sum(CASE r.result WHEN 'DONE' THEN 100 WHEN 'LATE' THEN 70 ELSE 0 END)::numeric AS points
  FROM public.homework_check_results r
  JOIN public.homework_check_tasks t ON t.id = r.task_id
  JOIN session s ON s.classroom_id = t.classroom_id
  WHERE t.status = 'SUBMITTED' AND t.due_on BETWEEN s.evaluation_start_date AND s.through_date
    AND r.result IN ('DONE', 'LATE', 'MISSING')
  GROUP BY r.student_id
), jobs AS (
  SELECT c.student_id, count(*) AS n, count(*) FILTER (WHERE c.result = 'PASS') AS passed
  FROM public.daily_quest_checks c
  JOIN public.daily_quest_reports d ON d.id = c.report_id
  JOIN session s ON s.classroom_id = d.classroom_id
  WHERE d.quest_date BETWEEN s.evaluation_start_date AND s.through_date
    AND d.status IN ('SUBMITTED', 'SETTLED')
    AND c.quest_code = 'PRIMARY_JOB' AND c.result IN ('PASS', 'FAIL')
  GROUP BY c.student_id
), mission_scores AS (
  SELECT p.student_id,
    CASE i.current_guild_result
      WHEN 'FAILED' THEN 0
      WHEN 'CLEARED' THEN CASE g.grade
        WHEN 'S' THEN 100 WHEN 'A' THEN 90 WHEN 'B' THEN 80
        WHEN 'C' THEN 70 WHEN 'D' THEN 60 WHEN 'F' THEN 0
      END
    END AS points
  FROM public.guild3_mission_participants p
  JOIN public.guild3_missions m ON m.id = p.mission_id
  JOIN public.guild3_mission_instances i ON i.id = p.mission_instance_id AND i.mission_id = m.id
  JOIN session s ON s.classroom_id = m.classroom_id
  LEFT JOIN LATERAL (
    SELECT ge.grade FROM public.guild3_mission_grade_events ge
    WHERE ge.participant_id = p.id
    ORDER BY ge.graded_at DESC, ge.id DESC
    LIMIT 1
  ) g ON true
  WHERE m.lifecycle_state = 'FINALIZED'
    AND m.contribution_year_month BETWEEN to_char(s.evaluation_start_date, 'YYYY-MM') AND to_char(s.through_date, 'YYYY-MM')
), missions AS (
  SELECT ms.student_id, count(*) AS n, count(*) FILTER (WHERE ms.points IS NULL) AS pending,
    count(ms.points) AS scored, sum(ms.points)::numeric AS points
  FROM mission_scores ms
  GROUP BY ms.student_id
), records AS (
  SELECT e.student_id, e.student_name, b.pct AS baseline_pct, coalesce(h.n, 0) AS homework_count,
    round(h.points / h.n, 1) AS homework_pct, coalesce(m.n, 0) AS mission_count,
    coalesce(m.pending, 0) AS pending_missions,
    -- Keep the weighted average as a fraction until the final ceiling.
    h.points * 5 * j.n * m.scored + j.passed * 400::numeric * h.n * m.scored
      + m.points * h.n * j.n AS record_num,
    10::numeric * h.n * j.n * m.scored AS record_den,
    (b.pct IS NOT NULL AND coalesce(h.n >= 5, false) AND coalesce(j.n > 0, false)
      AND coalesce(m.scored > 0 AND m.pending = 0, false)) AS ready
  FROM eligible e
  LEFT JOIN baseline b ON b.student_id = e.student_id
  LEFT JOIN homework h ON h.student_id = e.student_id
  LEFT JOIN jobs j ON j.student_id = e.student_id
  LEFT JOIN missions m ON m.student_id = e.student_id
), adjusted AS (
  SELECT r.*,
    greatest(-100 * r.record_den, least(50 * r.record_den, (r.record_num - 80 * r.record_den) * 3)) AS adjustment_num
  FROM records r
)
SELECT a.student_id, a.student_name, a.homework_count, a.homework_pct, a.mission_count, a.pending_missions,
  0::numeric AS mission_penalty_pct, -- Retained for existing preview clients.
  CASE WHEN a.ready THEN
    ceil(greatest(0, least(1000, a.baseline_pct * 10 + a.adjustment_num / a.record_den))) / 10
  END AS trust_pct,
  a.ready
FROM adjusted a
ORDER BY a.student_name;
$$;

REVOKE ALL ON FUNCTION public._homework_trust_rows(bigint) FROM PUBLIC, anon, authenticated;

COMMIT;
