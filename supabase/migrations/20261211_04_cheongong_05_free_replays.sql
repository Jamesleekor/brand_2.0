-- =============================================================================
-- 천공 미궁 #05 — 이미 통과한 층 재도전은 하루 횟수에서 빼기 (2026-12-11 사용자 결정).
--
--   * 하루 25회(dailyAttemptLimit)는 "아직 통과하지 못한 층" 도전에만 센다.
--   * 이번 기간에 이미 통과한 층(최고 통과 층 이하)을 기록을 줄이려고 다시 하는 도전은 횟수 차감 없이 무제한.
--   * 셈은 저장하지 않고 매번 계산한다: 오늘 만든 도전마다 "그 도전을 만들기 직전(서버 확정 시각 기준)의 최고 통과 층"보다
--     높은 층이었으면 1회로 센다. 그래서 오늘 이미 한 재도전도 소급해서 횟수에서 빠진다.
--   * 층 기록이 없는 run(정상 화면이 아닌 경로로 만든 run)은 안전하게 1회로 센다.
-- 함수 이름·인자는 그대로(CREATE OR REPLACE). 다시 실행해도 안전.
-- =============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_daily_used(
  p_student_id integer,
  p_classroom_id integer,
  p_period_from timestamptz,
  p_day_start timestamptz,
  p_day_end timestamptz
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::integer
  FROM public.arcade_runs r
  LEFT JOIN public.arcade_cheongong_05_run_floors f ON f.run_id = r.id
  WHERE r.student_id = p_student_id
    AND r.game_id = public.arcade_cheongong_05_game_id()
    AND r.run_context = 'STANDARD'
    AND r.created_at >= p_day_start AND r.created_at < p_day_end
    AND (
      f.floor IS NULL
      OR f.floor > coalesce((
        SELECT max((v.official_score / 1000000)::integer)
        FROM public.arcade_runs v
        WHERE v.student_id = r.student_id
          AND v.classroom_id = p_classroom_id
          AND v.game_id = r.game_id
          AND v.run_context = 'STANDARD'
          AND v.status = 'VERIFIED'
          AND v.game_over_at >= p_period_from
          AND v.verified_at < r.created_at   -- 이 도전을 만들기 전에 서버가 확정한 통과만
      ), 0)
    )
$$;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_daily_used(integer, integer, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;

-- 기간 시작 시각 (활성 기간이 없으면 한국 달력 이번 달 1일)
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_period_from(p_classroom_id integer)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (public.arcade_cheongong_05_active_period(p_classroom_id)).starts_at,
    date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')
$$;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_period_from(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.student_get_cheongong_05_state()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_student_id integer := public.current_student_id();
  v_classroom_id integer := public.current_classroom_id();
  v_game public.arcade_games%ROWTYPE;
  v_rule jsonb;
  v_today date := (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_mode text := 'CLOSED';
  v_is_test boolean;
  v_used integer := 0;
  v_limit integer;
  v_max_open integer;
  v_max_cleared integer;
  v_period public.arcade_ranking_periods%ROWTYPE;
  v_from timestamptz;
  v_until timestamptz;
  v_best jsonb;
  v_new_ok boolean;
BEGIN
  IF v_student_id IS NULL OR v_classroom_id IS NULL THEN
    RAISE EXCEPTION '[ARCADE] active student context is required.' USING ERRCODE = 'P0195';
  END IF;
  SELECT * INTO v_game FROM public.arcade_games WHERE code = 'cheongong_05' AND is_active;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('mode', 'CLOSED', 'can_start', false, 'can_start_new_floor', false);
  END IF;
  SELECT config INTO v_rule FROM public.arcade_game_rule_versions
  WHERE game_id = v_game.id AND is_active ORDER BY id DESC LIMIT 1;
  v_limit := coalesce((v_rule ->> 'dailyAttemptLimit')::integer, 25);
  v_max_open := coalesce((v_rule ->> 'maxOpenFloor')::integer, 30);
  v_day_start := v_today::timestamp AT TIME ZONE 'Asia/Seoul';
  v_day_end := (v_today + 1)::timestamp AT TIME ZONE 'Asia/Seoul';

  IF v_game.available_from <= v_today AND (v_game.available_until IS NULL OR v_game.available_until >= v_today) THEN
    v_mode := 'PUBLIC';
  ELSIF v_today < v_game.available_from AND EXISTS (
    SELECT 1 FROM public.arcade_prerelease_test_access a
    WHERE a.classroom_id = v_classroom_id AND a.student_id = v_student_id AND a.game_id = v_game.id AND a.is_enabled
  ) THEN
    v_mode := 'PRERELEASE_TEST';
  END IF;

  v_is_test := public.is_live_test_agent(v_student_id);
  v_period := public.arcade_cheongong_05_active_period(v_classroom_id);
  IF v_period.id IS NOT NULL THEN
    v_from := v_period.starts_at; v_until := v_period.ends_at_exclusive;
  ELSE
    v_from := date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';
    v_until := v_from + interval '1 month';
  END IF;
  v_used := public.arcade_cheongong_05_daily_used(v_student_id, v_classroom_id, v_from, v_day_start, v_day_end);
  v_max_cleared := public.arcade_cheongong_05_max_cleared(v_student_id, v_classroom_id);
  v_new_ok := v_mode <> 'CLOSED' AND (v_is_test OR v_used < v_limit);

  SELECT coalesce(jsonb_agg(jsonb_build_object('floor', b.floor, 'clear_ms', b.clear_ms, 'achieved_at', b.game_over_at) ORDER BY b.floor), '[]'::jsonb)
  INTO v_best
  FROM (
    SELECT DISTINCT ON ((r.official_score / 1000000)::integer)
      (r.official_score / 1000000)::integer AS floor, r.official_duration_ms AS clear_ms, r.game_over_at
    FROM public.arcade_runs r
    WHERE r.student_id = v_student_id AND r.classroom_id = v_classroom_id AND r.game_id = v_game.id
      AND r.run_context = 'STANDARD' AND r.status = 'VERIFIED'
      AND r.game_over_at >= v_from AND r.game_over_at < v_until
    ORDER BY (r.official_score / 1000000)::integer, r.official_duration_ms, r.game_over_at
  ) b;

  RETURN jsonb_build_object(
    'mode', v_mode,
    -- 무엇이든 시작할 수 있는가 (통과한 층 재도전은 횟수와 무관)
    'can_start', v_new_ok OR (v_mode <> 'CLOSED' AND v_max_cleared >= 1),
    -- 아직 통과하지 못한 층(새 층)에 도전할 수 있는가
    'can_start_new_floor', v_new_ok,
    'replays_are_free', true,
    'available_from', v_game.available_from,
    'is_live_test_agent', v_is_test,
    'daily_attempt_limit', CASE WHEN v_is_test THEN NULL ELSE v_limit END,
    'daily_attempt_used', CASE WHEN v_is_test THEN NULL ELSE v_used END,
    'daily_attempt_remaining', CASE WHEN v_is_test THEN NULL ELSE greatest(v_limit - v_used, 0) END,
    'daily_attempt_resets_at', v_day_end,
    'max_open_floor', v_max_open,
    'max_cleared_floor', v_max_cleared,
    'unlocked_floor', CASE WHEN v_is_test THEN v_max_open ELSE least(v_max_open, v_max_cleared + 1) END,
    'period_id', v_period.id,
    'period_name', v_period.display_name,
    'best', v_best
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.student_create_cheongong_05_run(p_floor integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_student_id integer := public.current_student_id();
  v_classroom_id integer := public.current_classroom_id();
  v_game_id bigint := public.arcade_cheongong_05_game_id();
  v_rule jsonb;
  v_today date := (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_is_test boolean;
  v_used integer := 0;
  v_limit integer;
  v_max_open integer;
  v_max_cleared integer;
  v_counts boolean;
  v_create jsonb;
  v_run_id bigint;
BEGIN
  IF v_student_id IS NULL OR v_classroom_id IS NULL THEN
    RAISE EXCEPTION '[ARCADE] active student context is required.' USING ERRCODE = 'P0195';
  END IF;
  IF v_game_id IS NULL THEN
    RAISE EXCEPTION '[ARCADE] this game is not currently available.' USING ERRCODE = 'P0197';
  END IF;
  SELECT config INTO v_rule FROM public.arcade_game_rule_versions
  WHERE game_id = v_game_id AND is_active ORDER BY id DESC LIMIT 1;
  v_limit := coalesce((v_rule ->> 'dailyAttemptLimit')::integer, 25);
  v_max_open := coalesce((v_rule ->> 'maxOpenFloor')::integer, 30);
  IF p_floor IS NULL OR p_floor < 1 OR p_floor > v_max_open THEN
    RAISE EXCEPTION '[CHEONGONG 05] this floor is not open.' USING ERRCODE = 'P05M1';
  END IF;

  -- 같은 학생의 동시 생성을 한 줄로 세운다 (하루 횟수 경쟁 방지)
  PERFORM 1 FROM public.students WHERE id = v_student_id FOR UPDATE;

  -- 새로고침 등으로 끊겨 6분 넘게 진행 중으로 남은 내 천공 미궁 일반 플레이는 기록 없이 닫는다.
  UPDATE public.arcade_runs r
  SET status = 'EXPIRED',
      rejection_code = 'ABANDONED_REFRESH',
      rejection_reason = '도전 중 화면이 새로고침되거나 닫혀 기록 없이 종료되었습니다.'
  WHERE r.student_id = v_student_id
    AND r.game_id = v_game_id
    AND r.run_context = 'STANDARD'
    AND r.status IN ('READY', 'COUNTDOWN', 'PLAYING')
    AND r.submitted_at IS NULL
    AND r.created_at < clock_timestamp() - interval '6 minutes'
    AND NOT EXISTS (SELECT 1 FROM public.arcade_run_submissions s WHERE s.run_id = r.id);

  v_is_test := public.is_live_test_agent(v_student_id);
  v_day_start := v_today::timestamp AT TIME ZONE 'Asia/Seoul';
  v_day_end := (v_today + 1)::timestamp AT TIME ZONE 'Asia/Seoul';
  v_max_cleared := public.arcade_cheongong_05_max_cleared(v_student_id, v_classroom_id);
  v_counts := p_floor > v_max_cleared;   -- 아직 통과하지 못한 층만 하루 횟수에 센다
  v_used := public.arcade_cheongong_05_daily_used(v_student_id, v_classroom_id,
              public.arcade_cheongong_05_period_from(v_classroom_id), v_day_start, v_day_end);

  IF NOT v_is_test THEN
    IF p_floor > least(v_max_open, v_max_cleared + 1) THEN
      RAISE EXCEPTION '[CHEONGONG 05] this floor is still locked.' USING ERRCODE = 'P05M1';
    END IF;
    IF v_counts AND v_used >= v_limit THEN
      RAISE EXCEPTION '[CHEONGONG 05] daily challenge limit reached (%/KST day).', v_limit USING ERRCODE = 'P05M2';
    END IF;
  END IF;

  -- 공개 여부·사전 테스트 권한·규칙 버전은 공용 함수가 확인한다
  v_create := public.student_create_arcade_run('cheongong_05');
  v_run_id := (v_create ->> 'run_id')::bigint;
  INSERT INTO public.arcade_cheongong_05_run_floors(run_id, floor) VALUES (v_run_id, p_floor);

  IF v_counts THEN v_used := v_used + 1; END IF;
  RETURN v_create || jsonb_build_object(
    'floor', p_floor,
    'counts_daily', v_counts AND NOT v_is_test,
    'daily_attempt_limit', CASE WHEN v_is_test THEN NULL ELSE v_limit END,
    'daily_attempt_used', CASE WHEN v_is_test THEN NULL ELSE v_used END,
    'daily_attempt_remaining', CASE WHEN v_is_test THEN NULL ELSE greatest(v_limit - v_used, 0) END,
    'daily_attempt_resets_at', v_day_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.student_get_cheongong_05_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_create_cheongong_05_run(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_get_cheongong_05_state() TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_create_cheongong_05_run(integer) TO authenticated;

COMMIT;
