-- =============================================================================
-- B.R.A.N.D 2.0 — GAME 5 천공 미궁 (cheongong_05) — 일반 플레이 + 일반 기록. 2026-12-11.
--
-- 범위
--   * 1~30층만 공개. 층은 이번 Arcade 기간(월) 안에서 1층부터 차례로 열린다.
--   * 하루 50회(한국 날짜). 라이브 테스트요원은 횟수·층 제한 없음(기존 규칙대로 사전 테스트 기록).
--   * 점수 = 층 × 1,000,000 + (999,999 − 통과 ms)  → 높은 층이 먼저, 같은 층은 빠른 기록이 먼저.
--     공용 순위 함수(official_score DESC)를 그대로 쓴다.
--   * 공인도전(인증)은 아직 열지 않는다: 인증 run은 PLAYING 단계에서 막힌다(P05M7).
--     인증 설정 행은 스타링크와 같은 이유(월간 동결 P0260 방지)로 ENABLED로 둔다.
--
-- 보안 (스타링크 #04와 같은 구조, 공용 Arcade 함수는 하나도 바꾸지 않는다)
--   * 미로는 미리 만든 "미로 은행"(arcade_cheongong_05_mazes)에서 고른다.
--   * 어떤 미로인지는 run이 PLAYING이 되는 순간 트리거가 숨은 테이블에 묶는다.
--   * 제출 시 서버가 그 미로 위에서 입력(방향, 시각)을 다시 움직여
--     도착 여부·통과 시간·걸음 수를 직접 확인한다. 클라이언트 점수는 쓰지 않는다.
--   * nonce 위조 거절(run 변경 없음), 같은 내용 재제출은 같은 결과, 다른 내용 재제출 거절,
--     서버 경과 시간이 게임 시간보다 짧으면 거절.
--
-- 이 파일은 숨김 등록(available_from = 2099-12-31)까지만 한다. 공개는
-- ACTIVATE_CHEONGONG_05_PUBLIC.sql 한 줄로 따로 한다.
-- 미로 데이터는 20261211_02_cheongong_05_maze_bank_v1.sql 에서 넣는다.
-- 재실행해도 안전하다(게임 행·규칙·기록을 덮어쓰지 않는다).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. 게임 등록 (숨김) + 규칙 + 인증 설정 + 분석 의미
-- -----------------------------------------------------------------------------
INSERT INTO public.arcade_games(code, internal_name, is_active, available_from, available_until)
VALUES ('cheongong_05', '천공 미궁', true, DATE '2099-12-31', NULL)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.arcade_game_rule_versions(game_id, version_code, config, is_active)
SELECT g.id, 'v1.0', jsonb_build_object(
  'game_code', 'cheongong_05',
  'ruleVersion', 'cheongong_05_v1.0',
  'engineVersion', 'cheongong_05_engine_v1',
  'countdown_ms', 3000,
  'maxOpenFloor', 30,
  'dailyAttemptLimit', 50,
  'planMs', 10000,
  'minInputGapMs', 110,
  'serverMinInputGapMs', 100,
  'maxInputEvents', 3000,
  'submissionEarlyToleranceMs', 500,
  'server_elapsed_tolerance_ms', 20000,
  'scoreFloorMultiplier', 1000000,
  'visualTheme', 'CELESTIAL_TOWER_MAZE'
), true
FROM public.arcade_games g
WHERE g.code = 'cheongong_05'
  AND NOT EXISTS (SELECT 1 FROM public.arcade_game_rule_versions rv WHERE rv.game_id = g.id);

INSERT INTO public.arcade_verification_game_configs(game_id, is_enabled, target_rank_count, threshold_percent, max_attempts)
SELECT g.id, true, 10, 80, 3
FROM public.arcade_games g
WHERE g.code = 'cheongong_05'
ON CONFLICT (game_id) DO NOTHING;

INSERT INTO public.arcade_analytics_game_semantics(game_id, comparison_mode, notes)
SELECT g.id, 'HIGHER_SCORE_BETTER',
  'Cheongong #05: official_score = floor*1,000,000 + (999,999 - clear_ms); higher is better (server replay).'
FROM public.arcade_games g
WHERE g.code = 'cheongong_05'
ON CONFLICT (game_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. 테이블 (학생 직접 접근 없음)
-- -----------------------------------------------------------------------------
-- 미로 은행: 브라우저 엔진(cheongong_05_engine_v1)이 (층, 시드)로 똑같이 다시 만들 수 있는 미로.
--   grid  : 칸마다 16진수 2자리 = [열린 방향 4비트][일방통행 막힘 4비트] (방향 비트 0위 1오른 2아래 3왼)
--   items : '칸:종류:값' 을 ';'로 이은 것. 종류 1얼음 2열쇠 3문 4순간이동 5스위치 6빨강문 7파랑문
CREATE TABLE IF NOT EXISTS public.arcade_cheongong_05_mazes (
  id bigserial PRIMARY KEY,
  engine_version text NOT NULL,
  pool text NOT NULL DEFAULT 'GENERAL',
  floor smallint NOT NULL,
  seed bigint NOT NULL,
  n smallint NOT NULL,
  start_cell integer NOT NULL,
  exit_cell integer NOT NULL,
  par smallint NOT NULL,
  step_limit smallint NOT NULL,
  limit_ms integer NOT NULL,
  grid text NOT NULL,
  items text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT arcade_cheongong_05_mazes_unique UNIQUE (engine_version, floor, seed),
  CONSTRAINT arcade_cheongong_05_mazes_pool_check CHECK (pool IN ('GENERAL', 'VERIFY')),
  CONSTRAINT arcade_cheongong_05_mazes_floor_check CHECK (floor BETWEEN 1 AND 50),
  CONSTRAINT arcade_cheongong_05_mazes_seed_check CHECK (seed BETWEEN 0 AND 4294967295),
  CONSTRAINT arcade_cheongong_05_mazes_n_check CHECK (n BETWEEN 5 AND 41),
  CONSTRAINT arcade_cheongong_05_mazes_grid_check CHECK (length(grid) = 2 * n * n AND grid ~ '^[0-9a-f]+$'),
  CONSTRAINT arcade_cheongong_05_mazes_cells_check CHECK (start_cell >= 0 AND exit_cell >= 0 AND start_cell < n * n AND exit_cell < n * n AND start_cell <> exit_cell),
  CONSTRAINT arcade_cheongong_05_mazes_par_check CHECK (par > 0 AND step_limit >= par AND limit_ms BETWEEN 5000 AND 300000)
);
CREATE INDEX IF NOT EXISTS ix_arcade_cheongong_05_mazes_pick ON public.arcade_cheongong_05_mazes(engine_version, pool, floor);

-- run을 만들 때 고른 층 (학생 RPC만 씀)
CREATE TABLE IF NOT EXISTS public.arcade_cheongong_05_run_floors (
  run_id bigint PRIMARY KEY REFERENCES public.arcade_runs(id),
  floor smallint NOT NULL CHECK (floor BETWEEN 1 AND 50),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- PLAYING 순간에 묶인 미로 + nonce
CREATE TABLE IF NOT EXISTS public.arcade_cheongong_05_run_bindings (
  run_id bigint PRIMARY KEY REFERENCES public.arcade_runs(id),
  maze_id bigint NOT NULL REFERENCES public.arcade_cheongong_05_mazes(id),
  floor smallint NOT NULL,
  run_nonce uuid NOT NULL,
  bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT arcade_cheongong_05_run_bindings_nonce_unique UNIQUE (run_nonce)
);
CREATE INDEX IF NOT EXISTS ix_arcade_cheongong_05_run_bindings_maze ON public.arcade_cheongong_05_run_bindings(maze_id);

ALTER TABLE public.arcade_cheongong_05_mazes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_cheongong_05_run_floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_cheongong_05_run_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.arcade_cheongong_05_mazes, public.arcade_cheongong_05_run_floors,
  public.arcade_cheongong_05_run_bindings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.arcade_cheongong_05_mazes_id_seq FROM PUBLIC, anon, authenticated;

-- 기록 보존: 미로·층·바인딩은 추가만 가능
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '[CHEONGONG 05] % is immutable (% blocked).', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P05M0';
END;
$$;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS arcade_cheongong_05_mazes_guard ON public.arcade_cheongong_05_mazes;
CREATE TRIGGER arcade_cheongong_05_mazes_guard BEFORE UPDATE OR DELETE ON public.arcade_cheongong_05_mazes
  FOR EACH ROW EXECUTE FUNCTION public.arcade_cheongong_05_block_mutation();
DROP TRIGGER IF EXISTS arcade_cheongong_05_run_floors_guard ON public.arcade_cheongong_05_run_floors;
CREATE TRIGGER arcade_cheongong_05_run_floors_guard BEFORE UPDATE OR DELETE ON public.arcade_cheongong_05_run_floors
  FOR EACH ROW EXECUTE FUNCTION public.arcade_cheongong_05_block_mutation();
DROP TRIGGER IF EXISTS arcade_cheongong_05_run_bindings_guard ON public.arcade_cheongong_05_run_bindings;
CREATE TRIGGER arcade_cheongong_05_run_bindings_guard BEFORE UPDATE OR DELETE ON public.arcade_cheongong_05_run_bindings
  FOR EACH ROW EXECUTE FUNCTION public.arcade_cheongong_05_block_mutation();

-- -----------------------------------------------------------------------------
-- 3. 내부 도우미
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_game_id()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$ SELECT id FROM public.arcade_games WHERE code = 'cheongong_05' $$;

CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_engine_version()
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 'cheongong_05_engine_v1'::text $$;

-- 지금 진행 중인 이 학급의 Arcade 기간 (없으면 NULL)
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_active_period(p_classroom_id integer)
RETURNS public.arcade_ranking_periods
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.*
  FROM public.arcade_ranking_periods p
  WHERE p.classroom_id = p_classroom_id
    AND p.status = 'ACTIVE'
    AND clock_timestamp() >= p.starts_at
    AND clock_timestamp() < p.ends_at_exclusive
  ORDER BY p.starts_at DESC, p.id DESC
  LIMIT 1
$$;

-- 이번 기간에 통과한 가장 높은 층 (기간이 없으면 한국 달력 이번 달)
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_max_cleared(p_student_id integer, p_classroom_id integer)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_game_id bigint := public.arcade_cheongong_05_game_id();
  v_period public.arcade_ranking_periods%ROWTYPE;
  v_from timestamptz;
  v_until timestamptz;
  v_floor integer;
BEGIN
  v_period := public.arcade_cheongong_05_active_period(p_classroom_id);
  IF v_period.id IS NOT NULL THEN
    v_from := v_period.starts_at; v_until := v_period.ends_at_exclusive;
  ELSE
    v_from := date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';
    v_until := v_from + interval '1 month';
  END IF;
  SELECT max((r.official_score / 1000000)::integer) INTO v_floor
  FROM public.arcade_runs r
  WHERE r.student_id = p_student_id
    AND r.classroom_id = p_classroom_id
    AND r.game_id = v_game_id
    AND r.run_context = 'STANDARD'
    AND r.status = 'VERIFIED'
    AND r.game_over_at >= v_from AND r.game_over_at < v_until;
  RETURN coalesce(v_floor, 0);
END;
$$;

-- 서버 재생: 미로 위에서 입력을 그대로 움직여 본다 (브라우저 엔진 step()과 같은 규칙).
--   p_events = [[방향, 타이머 시작 후 ms], ...]   방향 0위 1오른 2아래 3왼
--   통과하지 못했거나 규칙상 불가능한 입력이면 예외.
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_replay(p_maze_id bigint, p_events jsonb, p_min_gap_ms integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m public.arcade_cheongong_05_mazes%ROWTYPE;
  v_n integer; v_nn integer;
  v_open integer[]; v_block integer[]; v_t integer[]; v_v integer[]; v_partner integer[];
  v_hex constant text := '0123456789abcdef';
  v_item text; v_parts text[]; v_cell integer;
  v_first integer[];
  i integer; v_len integer;
  v_ev jsonb; v_d integer; v_ms integer; v_prev integer := NULL;
  v_p integer; v_k integer := 0; v_s integer := 0;
  v_cur integer; v_q integer; v_tq integer; v_moved boolean; v_guard integer;
  v_steps integer := 0; v_inputs integer := 0; v_cleared boolean := false; v_clear_ms integer := NULL;
  v_dx constant integer[] := ARRAY[0, 1, 0, -1];
  v_dy constant integer[] := ARRAY[-1, 0, 1, 0];
BEGIN
  SELECT * INTO m FROM public.arcade_cheongong_05_mazes WHERE id = p_maze_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'MAZE_NOT_FOUND'; END IF;
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN RAISE EXCEPTION 'EVENTS_NOT_ARRAY'; END IF;
  v_len := jsonb_array_length(p_events);
  IF v_len < 1 OR v_len > 3000 THEN RAISE EXCEPTION 'EVENT_COUNT_INVALID'; END IF;

  v_n := m.n; v_nn := v_n * v_n;
  v_open := array_fill(0, ARRAY[v_nn]); v_block := array_fill(0, ARRAY[v_nn]);
  v_t := array_fill(0, ARRAY[v_nn]); v_v := array_fill(0, ARRAY[v_nn]); v_partner := array_fill(-1, ARRAY[v_nn]);
  FOR i IN 0 .. v_nn - 1 LOOP
    v_open[i + 1] := position(substr(m.grid, i * 2 + 1, 1) IN v_hex) - 1;
    v_block[i + 1] := position(substr(m.grid, i * 2 + 2, 1) IN v_hex) - 1;
  END LOOP;
  v_first := array_fill(-1, ARRAY[16]);
  IF m.items <> '' THEN
    FOREACH v_item IN ARRAY string_to_array(m.items, ';') LOOP
      v_parts := string_to_array(v_item, ':');
      v_cell := v_parts[1]::integer;
      v_t[v_cell + 1] := v_parts[2]::integer;
      v_v[v_cell + 1] := v_parts[3]::integer;
      IF v_parts[2]::integer = 4 THEN
        IF v_first[v_parts[3]::integer + 1] < 0 THEN
          v_first[v_parts[3]::integer + 1] := v_cell;
        ELSE
          v_partner[v_cell + 1] := v_first[v_parts[3]::integer + 1];
          v_partner[v_first[v_parts[3]::integer + 1] + 1] := v_cell;
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_p := m.start_cell;
  FOR i IN 0 .. v_len - 1 LOOP
    v_ev := p_events -> i;
    IF jsonb_typeof(v_ev) <> 'array' OR jsonb_array_length(v_ev) <> 2
       OR jsonb_typeof(v_ev -> 0) <> 'number' OR jsonb_typeof(v_ev -> 1) <> 'number' THEN
      RAISE EXCEPTION 'EVENT_SHAPE_INVALID';
    END IF;
    v_d := (v_ev ->> 0)::integer;
    v_ms := (v_ev ->> 1)::integer;
    IF v_d NOT BETWEEN 0 AND 3 OR v_ms < 0 OR v_ms > 600000 THEN RAISE EXCEPTION 'EVENT_VALUE_INVALID'; END IF;
    IF v_prev IS NOT NULL AND v_ms < v_prev + p_min_gap_ms THEN RAISE EXCEPTION 'INPUT_TOO_FAST'; END IF;
    IF v_cleared THEN RAISE EXCEPTION 'EVENT_AFTER_CLEAR'; END IF;

    -- step(): 브라우저 엔진과 같은 순서
    v_cur := v_p; v_moved := false;
    FOR v_guard IN 1 .. 400 LOOP
      EXIT WHEN (v_open[v_cur + 1] & (1 << v_d)) = 0 OR (v_block[v_cur + 1] & (1 << v_d)) <> 0;
      v_q := ((v_cur / v_n) + v_dy[v_d + 1]) * v_n + ((v_cur % v_n) + v_dx[v_d + 1]);
      IF v_q < 0 OR v_q >= v_nn THEN RAISE EXCEPTION 'GRID_CORRUPT'; END IF;
      v_tq := v_t[v_q + 1];
      EXIT WHEN v_tq = 3 AND (v_k & (1 << v_v[v_q + 1])) = 0;
      EXIT WHEN v_tq = 6 AND v_s <> 0;
      EXIT WHEN v_tq = 7 AND v_s <> 1;
      v_cur := v_q; v_moved := true;
      IF v_tq = 2 THEN v_k := v_k | (1 << v_v[v_q + 1]);
      ELSIF v_tq = 5 THEN v_s := v_s # 1;
      ELSIF v_tq = 4 THEN
        IF v_partner[v_q + 1] < 0 THEN RAISE EXCEPTION 'PORTAL_UNPAIRED'; END IF;
        v_cur := v_partner[v_q + 1];
      END IF;
      EXIT WHEN v_cur = m.exit_cell;
      EXIT WHEN v_t[v_cur + 1] <> 1;
    END LOOP;
    v_p := v_cur;
    v_inputs := v_inputs + 1;
    IF v_moved THEN v_steps := v_steps + 1; END IF;
    IF v_steps > m.step_limit THEN RAISE EXCEPTION 'STEP_LIMIT_EXCEEDED'; END IF;
    IF v_p = m.exit_cell THEN v_cleared := true; v_clear_ms := v_ms; END IF;
    v_prev := v_ms;
  END LOOP;

  IF NOT v_cleared THEN RAISE EXCEPTION 'NOT_CLEARED'; END IF;
  IF v_clear_ms > m.limit_ms THEN RAISE EXCEPTION 'TIME_LIMIT_EXCEEDED'; END IF;
  RETURN jsonb_build_object('cleared', true, 'clear_ms', v_clear_ms, 'steps', v_steps, 'inputs', v_inputs);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. PLAYING 순간 미로 묶기 (일반 플레이만. 공인도전은 아직 열지 않음)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arcade_cheongong_05_bind_on_playing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_game_id bigint;
  v_floor smallint;
  v_maze_id bigint;
BEGIN
  v_game_id := public.arcade_cheongong_05_game_id();
  IF v_game_id IS NULL OR NEW.game_id IS DISTINCT FROM v_game_id THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.arcade_cheongong_05_run_bindings b WHERE b.run_id = NEW.id) THEN
    RETURN NULL;
  END IF;
  IF NEW.run_context = 'VERIFICATION' THEN
    RAISE EXCEPTION '[CHEONGONG 05] verification challenge is not open yet.' USING ERRCODE = 'P05M7';
  END IF;

  SELECT floor INTO v_floor FROM public.arcade_cheongong_05_run_floors WHERE run_id = NEW.id;
  IF v_floor IS NULL THEN
    RETURN NULL;   -- 층 없이 만든 run: begin 래퍼가 P05M5로 거절(트랜잭션 전체 취소)
  END IF;

  -- 같은 층에서 최근 30판에 나온 미로는 되도록 피한다
  SELECT mz.id INTO v_maze_id
  FROM public.arcade_cheongong_05_mazes mz
  WHERE mz.engine_version = public.arcade_cheongong_05_engine_version()
    AND mz.pool = 'GENERAL'
    AND mz.floor = v_floor
    AND mz.id NOT IN (
      SELECT b.maze_id FROM public.arcade_cheongong_05_run_bindings b
      JOIN public.arcade_runs r ON r.id = b.run_id
      WHERE r.student_id = NEW.student_id AND b.floor = v_floor
      ORDER BY b.bound_at DESC LIMIT 30)
  ORDER BY random()
  LIMIT 1;
  IF v_maze_id IS NULL THEN
    SELECT mz.id INTO v_maze_id
    FROM public.arcade_cheongong_05_mazes mz
    WHERE mz.engine_version = public.arcade_cheongong_05_engine_version()
      AND mz.pool = 'GENERAL' AND mz.floor = v_floor
    ORDER BY random() LIMIT 1;
  END IF;
  IF v_maze_id IS NULL THEN
    RAISE EXCEPTION '[CHEONGONG 05] maze bank is empty for floor %.', v_floor USING ERRCODE = 'P05M6';
  END IF;

  INSERT INTO public.arcade_cheongong_05_run_bindings(run_id, maze_id, floor, run_nonce)
  VALUES (NEW.id, v_maze_id, v_floor, gen_random_uuid());
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_bind_on_playing() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS arcade_cheongong_05_bind_on_playing ON public.arcade_runs;
CREATE TRIGGER arcade_cheongong_05_bind_on_playing
  AFTER UPDATE OF status ON public.arcade_runs
  FOR EACH ROW
  WHEN (NEW.status = 'PLAYING' AND OLD.status IS DISTINCT FROM 'PLAYING')
  EXECUTE FUNCTION public.arcade_cheongong_05_bind_on_playing();

-- -----------------------------------------------------------------------------
-- 5. 학생 RPC
-- -----------------------------------------------------------------------------
-- 로비 상태: 공개 여부, 오늘 남은 횟수, 이번 기간 진행(층별 최고 기록)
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
BEGIN
  IF v_student_id IS NULL OR v_classroom_id IS NULL THEN
    RAISE EXCEPTION '[ARCADE] active student context is required.' USING ERRCODE = 'P0195';
  END IF;
  SELECT * INTO v_game FROM public.arcade_games WHERE code = 'cheongong_05' AND is_active;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('mode', 'CLOSED', 'can_start', false);
  END IF;
  SELECT config INTO v_rule FROM public.arcade_game_rule_versions
  WHERE game_id = v_game.id AND is_active ORDER BY id DESC LIMIT 1;
  v_limit := coalesce((v_rule ->> 'dailyAttemptLimit')::integer, 50);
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
  SELECT count(*)::integer INTO v_used
  FROM public.arcade_runs r
  WHERE r.student_id = v_student_id AND r.game_id = v_game.id AND r.run_context = 'STANDARD'
    AND r.created_at >= v_day_start AND r.created_at < v_day_end;

  v_max_cleared := public.arcade_cheongong_05_max_cleared(v_student_id, v_classroom_id);
  v_period := public.arcade_cheongong_05_active_period(v_classroom_id);
  IF v_period.id IS NOT NULL THEN
    v_from := v_period.starts_at; v_until := v_period.ends_at_exclusive;
  ELSE
    v_from := date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';
    v_until := v_from + interval '1 month';
  END IF;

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
    'can_start', v_mode <> 'CLOSED' AND (v_is_test OR v_used < v_limit),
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

-- 도전 만들기: 층 확인 + 하루 50회 확인 후 공용 run 생성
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
  v_unlocked integer;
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
  v_limit := coalesce((v_rule ->> 'dailyAttemptLimit')::integer, 50);
  v_max_open := coalesce((v_rule ->> 'maxOpenFloor')::integer, 30);
  IF p_floor IS NULL OR p_floor < 1 OR p_floor > v_max_open THEN
    RAISE EXCEPTION '[CHEONGONG 05] this floor is not open.' USING ERRCODE = 'P05M1';
  END IF;

  -- 같은 학생의 동시 생성을 한 줄로 세운다 (하루 횟수 경쟁 방지)
  PERFORM 1 FROM public.students WHERE id = v_student_id FOR UPDATE;

  -- 새로고침 등으로 끊겨 6분 넘게 진행 중으로 남은 "내 천공 미궁 일반 플레이"는 기록 없이 닫는다.
  -- (가장 긴 층도 작전 10초 + 제한 시간 2분 안쪽이므로 6분이 지난 run은 정상적으로 끝날 수 없다.
  --  남겨 두면 월간 확정 때 미완료 run으로 걸린다.) 도전 횟수는 이미 세어졌고 돌려주지 않는다.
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

  IF NOT v_is_test THEN
    SELECT count(*)::integer INTO v_used
    FROM public.arcade_runs r
    WHERE r.student_id = v_student_id AND r.game_id = v_game_id AND r.run_context = 'STANDARD'
      AND r.created_at >= v_day_start AND r.created_at < v_day_end;
    IF v_used >= v_limit THEN
      RAISE EXCEPTION '[CHEONGONG 05] daily challenge limit reached (%/KST day).', v_limit USING ERRCODE = 'P05M2';
    END IF;
    v_unlocked := least(v_max_open, public.arcade_cheongong_05_max_cleared(v_student_id, v_classroom_id) + 1);
    IF p_floor > v_unlocked THEN
      RAISE EXCEPTION '[CHEONGONG 05] this floor is still locked.' USING ERRCODE = 'P05M1';
    END IF;
  END IF;

  -- 공개 여부·사전 테스트 권한·규칙 버전은 공용 함수가 확인한다
  v_create := public.student_create_arcade_run('cheongong_05');
  v_run_id := (v_create ->> 'run_id')::bigint;
  INSERT INTO public.arcade_cheongong_05_run_floors(run_id, floor) VALUES (v_run_id, p_floor);

  RETURN v_create || jsonb_build_object(
    'floor', p_floor,
    'daily_attempt_limit', CASE WHEN v_is_test THEN NULL ELSE v_limit END,
    'daily_attempt_used', CASE WHEN v_is_test THEN NULL ELSE v_used + 1 END,
    'daily_attempt_remaining', CASE WHEN v_is_test THEN NULL ELSE greatest(v_limit - v_used - 1, 0) END,
    'daily_attempt_resets_at', v_day_end
  );
END;
$$;

-- 시작: 카운트다운 확인 + PLAYING 표시(공용) → 그때 묶인 미로를 처음 알려 준다
CREATE OR REPLACE FUNCTION public.student_begin_cheongong_05_run(p_run_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_game_id bigint := public.arcade_cheongong_05_game_id();
  v_run public.arcade_runs%ROWTYPE;
  v_begin jsonb;
  v_binding public.arcade_cheongong_05_run_bindings%ROWTYPE;
  v_maze public.arcade_cheongong_05_mazes%ROWTYPE;
BEGIN
  SELECT * INTO v_run FROM public.arcade_runs WHERE id = p_run_id;
  IF NOT FOUND OR v_game_id IS NULL OR v_run.game_id IS DISTINCT FROM v_game_id
     OR v_run.student_id IS DISTINCT FROM public.current_student_id()
     OR v_run.classroom_id IS DISTINCT FROM public.current_classroom_id() THEN
    RAISE EXCEPTION '[ARCADE] run not found for this student.' USING ERRCODE = 'P0199';
  END IF;

  v_begin := public.student_begin_arcade_run(p_run_id);

  SELECT * INTO v_binding FROM public.arcade_cheongong_05_run_bindings WHERE run_id = p_run_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[CHEONGONG 05] maze binding failed.' USING ERRCODE = 'P05M5';
  END IF;
  SELECT * INTO v_maze FROM public.arcade_cheongong_05_mazes WHERE id = v_binding.maze_id;

  RETURN (v_begin - 'schedule_seed') || jsonb_build_object(
    'run_nonce', v_binding.run_nonce,
    'run_context', v_run.run_context,
    'floor', v_binding.floor,
    'maze', jsonb_build_object(
      'engine_version', v_maze.engine_version,
      'floor', v_maze.floor,
      'seed', v_maze.seed,
      'n', v_maze.n,
      'start_cell', v_maze.start_cell,
      'exit_cell', v_maze.exit_cell,
      'par', v_maze.par,
      'step_limit', v_maze.step_limit,
      'limit_ms', v_maze.limit_ms,
      'grid', v_maze.grid,
      'items', v_maze.items
    )
  );
END;
$$;

-- 제출: 통과(CLEAR)는 서버 재생으로 채점, 실패(TIME/STEPS/QUIT)는 기록 없이 종료
CREATE OR REPLACE FUNCTION public.student_submit_cheongong_05_run(
  p_run_id bigint,
  p_run_nonce uuid,
  p_result text,
  p_plan_ms integer,
  p_input_events jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_student_id integer := public.current_student_id();
  v_classroom_id integer := public.current_classroom_id();
  v_game_id bigint := public.arcade_cheongong_05_game_id();
  v_run public.arcade_runs%ROWTYPE;
  v_binding public.arcade_cheongong_05_run_bindings%ROWTYPE;
  v_maze public.arcade_cheongong_05_mazes%ROWTYPE;
  v_config jsonb;
  v_submitted_at timestamptz := clock_timestamp();
  v_payload_hash text;
  v_existing public.arcade_run_submissions%ROWTYPE;
  v_replay jsonb;
  v_error text;
  v_server_elapsed_ms integer;
  v_game_ms integer;
  v_clear_ms integer;
  v_event_count integer;
  v_min_gap integer;
  v_early integer;
  v_tolerance integer;
  v_prev_best integer;
  v_capture jsonb;
  v_reason text;
BEGIN
  IF v_student_id IS NULL OR v_classroom_id IS NULL THEN
    RAISE EXCEPTION '[ARCADE] active student context is required.' USING ERRCODE = 'P0195';
  END IF;
  SELECT * INTO v_run FROM public.arcade_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND OR v_run.student_id IS DISTINCT FROM v_student_id OR v_run.classroom_id IS DISTINCT FROM v_classroom_id
     OR v_game_id IS NULL OR v_run.game_id IS DISTINCT FROM v_game_id THEN
    RAISE EXCEPTION '[ARCADE] run not found for this student.' USING ERRCODE = 'P0199';
  END IF;

  SELECT * INTO v_binding FROM public.arcade_cheongong_05_run_bindings WHERE run_id = v_run.id;
  IF NOT FOUND OR p_run_nonce IS NULL OR v_binding.run_nonce IS DISTINCT FROM p_run_nonce THEN
    RAISE EXCEPTION '[CHEONGONG 05] run nonce does not match this run.' USING ERRCODE = 'P05M3';
  END IF;

  v_payload_hash := public.arcade_sha256_hex(
    coalesce(p_result, '') || '|' || coalesce(p_plan_ms::text, '') || '|'
    || coalesce(p_input_events::text, 'null') || '|' || p_run_nonce::text);

  SELECT * INTO v_existing FROM public.arcade_run_submissions WHERE run_id = v_run.id;
  IF FOUND THEN
    IF v_existing.payload_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION '[CHEONGONG 05] this run was already submitted with a different payload.' USING ERRCODE = 'P05M4';
    END IF;
    RETURN jsonb_build_object(
      'accepted', v_run.status = 'VERIFIED', 'idempotent_replay', true, 'run_id', v_run.id,
      'official_score', v_run.official_score, 'official_duration_ms', v_run.official_duration_ms,
      'game_over_at', v_run.game_over_at, 'stats', v_run.stats,
      'code', v_run.rejection_code, 'message', v_run.rejection_reason,
      'run_context', v_run.run_context, 'floor', v_binding.floor, 'verification_capture', NULL);
  END IF;

  IF v_run.status <> 'PLAYING' OR v_run.play_started_at IS NULL THEN
    RAISE EXCEPTION '[ARCADE] this run is not ready for submission.' USING ERRCODE = 'P0202';
  END IF;

  SELECT config INTO v_config FROM public.arcade_game_rule_versions WHERE id = v_run.rule_version_id;
  IF v_config ->> 'game_code' IS DISTINCT FROM 'cheongong_05' THEN
    RAISE EXCEPTION '[CHEONGONG 05] this run does not use Cheongong rules.' USING ERRCODE = 'P0203';
  END IF;
  SELECT * INTO v_maze FROM public.arcade_cheongong_05_mazes WHERE id = v_binding.maze_id;
  v_min_gap := coalesce((v_config ->> 'serverMinInputGapMs')::integer, 100);
  v_early := coalesce((v_config ->> 'submissionEarlyToleranceMs')::integer, 500);
  v_tolerance := coalesce((v_config ->> 'server_elapsed_tolerance_ms')::integer, 20000);

  IF p_result IS NULL OR p_result NOT IN ('CLEAR', 'TIME', 'STEPS', 'QUIT')
     OR p_input_events IS NULL OR jsonb_typeof(p_input_events) <> 'array'
     OR jsonb_array_length(p_input_events) > coalesce((v_config ->> 'maxInputEvents')::integer, 3000)
     OR p_plan_ms IS NULL OR p_plan_ms < 0 OR p_plan_ms > 15000 THEN
    UPDATE public.arcade_runs SET status = 'REJECTED', submitted_at = v_submitted_at,
      rejection_code = 'INPUT_EVENTS_INVALID', rejection_reason = '입력 기록 형식이 올바르지 않습니다.'
    WHERE id = v_run.id RETURNING * INTO v_run;
    RETURN jsonb_build_object('accepted', false, 'run_id', v_run.id, 'code', 'INPUT_EVENTS_INVALID',
      'message', '입력 기록 형식이 올바르지 않습니다.', 'run_context', v_run.run_context, 'floor', v_binding.floor);
  END IF;
  v_event_count := jsonb_array_length(p_input_events);
  v_server_elapsed_ms := least(floor(extract(epoch FROM (v_submitted_at - v_run.play_started_at)) * 1000), 3600000)::integer;

  UPDATE public.arcade_runs SET status = 'SUBMITTING', submitted_at = v_submitted_at WHERE id = v_run.id;

  -- 통과하지 못한 도전: 정상적인 게임 결과다. 순위에는 들어가지 않는다.
  IF p_result <> 'CLEAR' THEN
    v_reason := CASE p_result
      WHEN 'TIME' THEN '제한 시간 안에 계단에 닿지 못했어요.'
      WHEN 'STEPS' THEN '정해진 걸음 안에 계단에 닿지 못했어요.'
      ELSE '도전을 멈췄어요.' END;
    INSERT INTO public.arcade_run_submissions(run_id, input_events, input_event_count, client_game_over_elapsed_ms, payload_hash, validation_metadata, submitted_at)
    VALUES (v_run.id, p_input_events, v_event_count, least(v_server_elapsed_ms, 3600000), v_payload_hash,
      jsonb_build_object('valid', false, 'engine', v_maze.engine_version, 'result', p_result, 'plan_ms', p_plan_ms,
        'maze_id', v_maze.id, 'floor', v_binding.floor, 'server_elapsed_ms', v_server_elapsed_ms),
      v_submitted_at);
    UPDATE public.arcade_runs SET status = 'REJECTED',
      game_over_at = v_submitted_at,
      rejection_code = 'NOT_CLEARED_' || p_result,
      rejection_reason = v_reason,
      stats = jsonb_build_object('floor', v_binding.floor, 'result', p_result, 'maze_id', v_maze.id)
    WHERE id = v_run.id RETURNING * INTO v_run;
    IF v_run.run_context = 'VERIFICATION' THEN v_capture := public.arcade_capture_verification_attempt(v_run.id); END IF;
    RETURN jsonb_build_object('accepted', false, 'run_id', v_run.id, 'code', v_run.rejection_code,
      'message', v_reason, 'run_context', v_run.run_context, 'floor', v_binding.floor, 'verification_capture', v_capture);
  END IF;

  BEGIN
    v_replay := public.arcade_cheongong_05_replay(v_maze.id, p_input_events, v_min_gap);
  EXCEPTION WHEN others THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    v_replay := NULL;
  END;

  v_clear_ms := (v_replay ->> 'clear_ms')::integer;
  v_game_ms := p_plan_ms + coalesce(v_clear_ms, 0);

  INSERT INTO public.arcade_run_submissions(run_id, input_events, input_event_count, client_game_over_elapsed_ms, payload_hash, validation_metadata, submitted_at)
  VALUES (v_run.id, p_input_events, v_event_count, least(greatest(v_game_ms, 0), 3600000), v_payload_hash,
    jsonb_build_object(
      'valid', v_replay IS NOT NULL,
      'engine', v_maze.engine_version,
      'result', p_result,
      'maze_id', v_maze.id,
      'floor', v_binding.floor,
      'plan_ms', p_plan_ms,
      'replay_error', v_error,
      'server_elapsed_ms', v_server_elapsed_ms,
      'clear_ms', v_clear_ms,
      'steps', v_replay -> 'steps'),
    v_submitted_at);

  IF v_replay IS NULL THEN
    UPDATE public.arcade_runs SET status = 'REJECTED',
      rejection_code = 'REPLAY_REJECTED',
      rejection_reason = '게임 규칙상 불가능한 입력이 있어 공식 기록으로 인정되지 않았습니다.'
    WHERE id = v_run.id RETURNING * INTO v_run;
    IF v_run.run_context = 'VERIFICATION' THEN v_capture := public.arcade_capture_verification_attempt(v_run.id); END IF;
    RETURN jsonb_build_object('accepted', false, 'run_id', v_run.id, 'code', v_run.rejection_code,
      'message', v_run.rejection_reason, 'run_context', v_run.run_context, 'floor', v_binding.floor, 'verification_capture', v_capture);
  END IF;

  IF v_server_elapsed_ms < v_game_ms - v_early OR v_server_elapsed_ms > v_game_ms + v_tolerance THEN
    UPDATE public.arcade_runs SET status = 'REJECTED',
      rejection_code = CASE WHEN v_server_elapsed_ms < v_game_ms - v_early THEN 'SERVER_TIME_TOO_EARLY' ELSE 'SERVER_TIME_MISMATCH' END,
      rejection_reason = '서버 시간과 게임 진행 시간이 크게 달라 공식 기록으로 인정되지 않았습니다.'
    WHERE id = v_run.id RETURNING * INTO v_run;
    UPDATE public.arcade_run_submissions SET validation_metadata = validation_metadata || jsonb_build_object('server_time_valid', false) WHERE run_id = v_run.id;
    IF v_run.run_context = 'VERIFICATION' THEN v_capture := public.arcade_capture_verification_attempt(v_run.id); END IF;
    RETURN jsonb_build_object('accepted', false, 'run_id', v_run.id, 'code', v_run.rejection_code,
      'message', '게임 시간 검증에 실패했습니다. 다시 시도해 주세요.', 'run_context', v_run.run_context, 'floor', v_binding.floor, 'verification_capture', v_capture);
  END IF;

  -- 이번 기간에 이 층을 이미 통과했는지(정복 표시용)
  SELECT min(r.official_duration_ms) INTO v_prev_best
  FROM public.arcade_runs r
  WHERE r.student_id = v_student_id AND r.classroom_id = v_classroom_id AND r.game_id = v_game_id
    AND r.run_context = 'STANDARD' AND r.status = 'VERIFIED' AND r.id <> v_run.id
    AND (r.official_score / 1000000)::integer = v_binding.floor
    AND r.game_over_at >= coalesce((public.arcade_cheongong_05_active_period(v_classroom_id)).starts_at,
                                   date_trunc('month', clock_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul');

  UPDATE public.arcade_runs SET status = 'VERIFIED',
    game_over_at = v_run.play_started_at + (v_game_ms * interval '1 millisecond'),
    verified_at = v_submitted_at,
    official_score = v_binding.floor::bigint * 1000000 + (999999 - v_clear_ms),
    official_duration_ms = v_clear_ms,
    stats = jsonb_build_object(
      'floor', v_binding.floor,
      'clear_ms', v_clear_ms,
      'steps', (v_replay ->> 'steps')::integer,
      'par', v_maze.par,
      'step_limit', v_maze.step_limit,
      'limit_ms', v_maze.limit_ms,
      'inputs', (v_replay ->> 'inputs')::integer,
      'plan_ms', p_plan_ms,
      'maze_id', v_maze.id),
    rejection_code = NULL, rejection_reason = NULL
  WHERE id = v_run.id RETURNING * INTO v_run;
  UPDATE public.arcade_run_submissions SET validation_metadata = validation_metadata || jsonb_build_object('server_time_valid', true) WHERE run_id = v_run.id;
  IF v_run.run_context = 'VERIFICATION' THEN v_capture := public.arcade_capture_verification_attempt(v_run.id); END IF;

  RETURN jsonb_build_object(
    'accepted', true, 'run_id', v_run.id,
    'official_score', v_run.official_score, 'official_duration_ms', v_run.official_duration_ms,
    'game_over_at', v_run.game_over_at, 'stats', v_run.stats, 'run_context', v_run.run_context,
    'floor', v_binding.floor,
    'first_clear_this_period', v_prev_best IS NULL,
    'previous_best_ms', v_prev_best,
    'new_best', v_prev_best IS NULL OR v_clear_ms < v_prev_best,
    'verification_capture', v_capture);
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. 권한
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_game_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_engine_version() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_active_period(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_max_cleared(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.arcade_cheongong_05_replay(bigint, jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.student_get_cheongong_05_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_create_cheongong_05_run(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_begin_cheongong_05_run(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_submit_cheongong_05_run(bigint, uuid, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_get_cheongong_05_state() TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_create_cheongong_05_run(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_begin_cheongong_05_run(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_submit_cheongong_05_run(bigint, uuid, text, integer, jsonb) TO authenticated;

COMMIT;
