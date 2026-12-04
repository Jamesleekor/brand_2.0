BEGIN;

ALTER TABLE public.mvp_foundation_teacher_inputs
  ADD COLUMN IF NOT EXISTS operational_trust_manual boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public._homework_trust_rows(p_session_id bigint)
 RETURNS TABLE(student_id integer, student_name text, homework_count bigint, homework_pct numeric, mission_count bigint, pending_missions bigint, mission_penalty_pct numeric, trust_pct numeric, ready boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    greatest(-100 * r.record_den, least(30 * r.record_den, (r.record_num - 90 * r.record_den) * 3)) AS adjustment_num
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
$function$;

CREATE OR REPLACE FUNCTION public.homework_teacher_trust_preview(p_session_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_cid integer; v_json jsonb;
BEGIN
  SELECT classroom_id INTO v_cid FROM public.mvp_foundation_sessions WHERE id=p_session_id;
  IF NOT FOUND OR public._homework_check_actor(v_cid)<>'TEACHER' THEN RAISE EXCEPTION '조회 권한이 없습니다.'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object(
    'manual_override', coalesce(i.operational_trust_manual, false)
  ) ORDER BY x.student_name),'[]'::jsonb)
  INTO v_json
  FROM public._homework_trust_rows(p_session_id) x
  LEFT JOIN public.mvp_foundation_teacher_inputs i
    ON i.session_id = p_session_id AND i.student_id = x.student_id;
  RETURN v_json;
END;
$function$;

CREATE OR REPLACE FUNCTION public.homework_teacher_apply_trust(p_session_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_session public.mvp_foundation_sessions%rowtype; v_applied integer;
BEGIN
  SELECT * INTO v_session FROM public.mvp_foundation_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR public._homework_check_actor(v_session.classroom_id)<>'TEACHER' THEN RAISE EXCEPTION '접근 권한이 없습니다.'; END IF;
  IF v_session.status<>'DRAFT' THEN RAISE EXCEPTION '확정된 MVP 회차에는 자동 산정할 수 없습니다.'; END IF;
  INSERT INTO public.mvp_foundation_teacher_inputs(session_id,student_id,operational_trust_pct,updated_by,updated_at)
  SELECT p_session_id,r.student_id,r.trust_pct,auth.uid(),now() FROM public._homework_trust_rows(p_session_id) r WHERE r.ready AND r.trust_pct IS NOT NULL
  ON CONFLICT(session_id,student_id) DO UPDATE
    SET operational_trust_pct=excluded.operational_trust_pct, updated_by=auth.uid(), updated_at=now()
    WHERE NOT mvp_foundation_teacher_inputs.operational_trust_manual;
  GET DIAGNOSTICS v_applied=ROW_COUNT;
  RETURN jsonb_build_object('applied',v_applied);
END;
$function$;

CREATE OR REPLACE FUNCTION public.teacher_set_mvp_foundation_operational_trust(p_session_id bigint, p_student_id integer, p_pct numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_session public.mvp_foundation_sessions%rowtype;
begin
  perform public.ensure_teacher_role();
  select * into v_session
    from public.mvp_foundation_sessions
    where id = p_session_id
    for update;
  if v_session.id is null or v_session.classroom_id is distinct from public.current_classroom_id() then
    raise exception 'MVP 회차를 찾을 수 없습니다.';
  end if;
  if v_session.status <> 'DRAFT' then
    raise exception '확정된 MVP 회차는 수정할 수 없습니다.';
  end if;
  if p_pct is not null and
     (p_pct < 0 or p_pct > 100 or p_pct <> round(p_pct, 1)) then
    raise exception '운영국 신뢰도는 0.0~100.0 사이, 소수점 한 자리까지 입력해주세요.';
  end if;
  if not exists (
    select 1
    from jsonb_array_elements(coalesce(v_session.draft_data->'students', '[]'::jsonb)) s
    where (s->>'student_id')::integer = p_student_id
  ) then
    raise exception '이 회차의 학생이 아닙니다. 먼저 기초 데이터 계산을 완료해주세요.';
  end if;

  insert into public.mvp_foundation_teacher_inputs
    (session_id, student_id, operational_trust_pct, operational_trust_manual, updated_by, updated_at)
  values
    (p_session_id, p_student_id, p_pct, p_pct IS NOT NULL, auth.uid(), now())
  on conflict (session_id, student_id) do update
    set operational_trust_pct = excluded.operational_trust_pct,
        operational_trust_manual = excluded.operational_trust_manual,
        updated_by = auth.uid(),
        updated_at = now();
end;
$function$;

REVOKE ALL ON FUNCTION public._homework_trust_rows(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.homework_teacher_trust_preview(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homework_teacher_apply_trust(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_set_mvp_foundation_operational_trust(bigint, integer, numeric) FROM PUBLIC, anon;

COMMIT;
