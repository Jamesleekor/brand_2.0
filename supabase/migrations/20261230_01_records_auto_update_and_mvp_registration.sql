-- 기록실 자동화 (2026-12-30 담임 요청)
--  1) 한 달 최대 BV 상승량: 월말 자동 집계 후 역대 TOP 5에 자동 반영
--  2) 시즌의 황제 / 삼중왕관: 시즌 잠금 시 자동 심사·등록
--  3) 그랜드 슬래머: 라카루카를 포함해 6종을 센다
--  4) 월간 MVP 등록·수정·내리기 RPC (교사 전용)
BEGIN;

CREATE FUNCTION pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text)
RETURNS void LANGUAGE plpgsql AS $patch$
DECLARE v_def text := pg_get_functiondef(p_fn); v_found integer;
BEGIN
  v_found := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  IF v_found <> 1 THEN
    RAISE EXCEPTION 'patch anchor mismatch in %: found % [%]', p_fn, v_found, left(p_old, 80);
  END IF;
  EXECUTE replace(v_def, p_old, p_new);
END $patch$;

-- ───────────────────────── 1) 한 달 최대 BV 상승량
-- 역대 기록이므로 학급이 바뀌어도 남도록 이름을 함께 보존한다(학생 FK 없음).
CREATE TABLE public.records_monthly_bv_gain_snapshots (
  classroom_id integer NOT NULL,
  student_id integer NOT NULL,
  month_start date NOT NULL CHECK (month_start = date_trunc('month', month_start::timestamp)::date),
  school_year integer NOT NULL,
  student_name text NOT NULL,
  brand_name text,
  net_gain bigint NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, month_start)
);
ALTER TABLE public.records_monthly_bv_gain_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.records_monthly_bv_gain_snapshots FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.internal_refresh_records_monthly_bv_gain(p_month_start date)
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

SELECT pg_temp.patch_fn('public.student_get_records_hall_of_glory()',
$a$      and not ((h.hall_key='THRONE' and h.record_type in ('ALL_TIME_BV','ALL_TIME_GOLD_BALANCE'))$a$,
$b$      and not ((h.hall_key='ASCENT' and h.record_type='MONTHLY_BV_GAIN')
        or (h.hall_key='THRONE' and h.record_type in ('ALL_TIME_BV','ALL_TIME_GOLD_BALANCE'))$b$);
SELECT pg_temp.patch_fn('public.student_get_records_hall_of_glory()',
$a$  all_entries as ($a$,
$b$  bv_gain_candidates as (
    select h.id,h.record_key,h.subject_kind,h.subject_display_name,h.subject_brand_name,h.school_year,h.period_label,h.occurred_on,
      h.value_primary,coalesce(h.comparison_value,h.value_primary) as comparison_value,h.source_kind,h.metadata
    from public.records_historical_entries h
    where h.status='ACTIVE' and h.hall_key='ASCENT' and h.record_type='MONTHLY_BV_GAIN'
    union all
    select (-18000000000 - g.student_id::bigint*1000000 - to_char(g.month_start,'YYYYMM')::bigint)::bigint,
      ('AUTO_ASCENT_MONTH_BV_'||to_char(g.month_start,'YYYYMM')||'_'||g.student_id)::text,'STUDENT'::text,g.student_name,g.brand_name,g.school_year,
      (extract(year from g.month_start)::int||'년 '||extract(month from g.month_start)::int||'월')::text,
      (g.month_start+interval '1 month - 1 day')::date,g.net_gain::numeric,g.net_gain::numeric,'PRODUCTION_SNAPSHOT'::text,
      jsonb_build_object('derivation','private.compute_official_monthly_bv_gain','student_id',g.student_id,'month_start',g.month_start)
    from public.records_monthly_bv_gain_snapshots g where g.net_gain>0
  ),
  bv_gain_ranked as (select b.*,rank() over(order by b.comparison_value desc) as computed_rank from bv_gain_candidates b),
  bv_gain_entries as (
    select b.id,b.record_key,'ASCENT'::text,'MONTHLY_BV_GAIN'::text,'한 달 최대 BV 상승량'::text,b.period_label as subtitle,
      null::text,b.subject_kind,b.subject_display_name,b.subject_brand_name,b.school_year,null::text,b.period_label,b.occurred_on,
      b.computed_rank::integer,b.value_primary,null::numeric,null::numeric,'BV'::text,b.comparison_value,b.source_kind,b.metadata,(9+b.computed_rank)::integer
    from bv_gain_ranked b where b.computed_rank<=5
  ),
  all_entries as ($b$);
SELECT pg_temp.patch_fn('public.student_get_records_hall_of_glory()',
$a$    union all select * from bv_entries$a$,
$b$    union all select * from bv_entries
    union all select * from bv_gain_entries$b$);

-- ───────────────────────── 2) 시즌의 황제 · 삼중왕관
CREATE TABLE public.records_season_honor_runs (
  season_id integer PRIMARY KEY REFERENCES public.guild_seasons(id) ON DELETE CASCADE,
  processed_at timestamptz NOT NULL DEFAULT now(),
  result jsonb NOT NULL
);
ALTER TABLE public.records_season_honor_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.records_season_honor_runs FROM PUBLIC, anon, authenticated;

-- 우승 길드원 전원의 조건별 판정(읽기 전용). 시즌 우승·기여도 기준은 기록실 길드 패권 전당과 같다.
CREATE FUNCTION public.internal_season_honor_review(p_season_id integer)
RETURNS TABLE(student_id integer, student_name text, brand_name text, guild_id integer, guild_name text,
  contribution_total numeric, contribution_rank integer, mission_total integer, mission_done integer,
  session_total integer, session_present integer, season_mvp_count integer, achievement_valid integer, achievement_catalog integer,
  is_emperor boolean, is_triple_crown boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  WITH season AS (
    SELECT gs.id, gs.classroom_id, coalesce(gs.starts_on, gs.start_date) AS s_start, coalesce(gs.ends_on, gs.end_date) AS s_end
    FROM public.guild_seasons gs WHERE gs.id = p_season_id
  ), months AS (
    SELECT c.year_month, c.current_version_id AS version_id
    FROM public.guild5_month_closures c JOIN season ON season.id = c.season_id AND season.classroom_id = c.classroom_id
    WHERE c.lifecycle_state = 'FINALIZED' AND c.current_version_id IS NOT NULL
  ), guild_rank AS (
    SELECT g.guild_id, rank() OVER (ORDER BY sum(g.total_gs) DESC) AS rk
    FROM months m JOIN public.guild5_guild_snapshots g ON g.version_id = m.version_id GROUP BY g.guild_id
  ), contribution AS (
    SELECT s.student_id, sum(s.final_contribution)::numeric AS total, rank() OVER (ORDER BY sum(s.final_contribution) DESC)::integer AS rk
    FROM months m JOIN public.guild5_student_snapshots s ON s.version_id = m.version_id
    WHERE public.is_official_participant(s.student_id) GROUP BY s.student_id
  ), roster AS (
    SELECT s.student_id, s.student_name_at_close, s.brand_name_at_close, s.guild_id, s.guild_name_at_close
    FROM public.guild5_student_snapshots s
    WHERE s.version_id = (SELECT m.version_id FROM months m ORDER BY m.year_month DESC LIMIT 1)
      AND s.guild_id IN (SELECT gr.guild_id FROM guild_rank gr WHERE gr.rk = 1)
      AND public.is_official_participant(s.student_id)
  ), missions AS (
    SELECT m.id FROM public.guild3_missions m JOIN season ON season.id = m.season_id AND season.classroom_id = m.classroom_id
    WHERE m.lifecycle_state NOT IN ('CANCELLED', 'VOIDED')
  ), done AS (
    SELECT p.student_id, count(DISTINCT p.mission_id)::integer AS n
    FROM public.guild3_mission_participants p
    JOIN missions ON missions.id = p.mission_id
    JOIN public.guild3_mission_instances i ON i.id = p.mission_instance_id AND i.current_guild_result = 'CLEARED'
    WHERE (SELECT e.grade FROM public.guild3_mission_grade_events e WHERE e.participant_id = p.id ORDER BY e.id DESC LIMIT 1) IN ('S', 'A', 'B', 'C')
    GROUP BY p.student_id
  ), sessions AS (
    SELECT gs.id FROM public.guild_sessions gs JOIN season ON season.id = gs.season_id AND season.classroom_id = gs.classroom_id
  ), present AS (
    SELECT p.student_id, count(DISTINCT p.session_id)::integer AS n
    FROM public.guild_session_participants p JOIN sessions ON sessions.id = p.session_id
    WHERE p.attendance_status = 'PRESENT' GROUP BY p.student_id
  ), judged AS (
    SELECT r.student_id, r.student_name_at_close AS student_name, r.brand_name_at_close AS brand_name, r.guild_id, r.guild_name_at_close AS guild_name,
      coalesce(c.total, 0) AS contribution_total, c.rk AS contribution_rank,
      (SELECT count(*) FROM missions)::integer AS mission_total, coalesce(d.n, 0) AS mission_done,
      (SELECT count(*) FROM sessions)::integer AS session_total, coalesce(pr.n, 0) AS session_present,
      (SELECT count(*) FROM public.records_monthly_mvp_archive a, season
        WHERE a.status = 'ACTIVE' AND a.metadata->>'winner_identity_key' = format('CLASSROOM:%s:STUDENT:%s', season.classroom_id, r.student_id)
          AND make_date(a.school_year, a.month_no, 1) BETWEEN date_trunc('month', season.s_start::timestamp)::date AND season.s_end)::integer AS season_mvp_count,
      (SELECT count(*) FROM public.student_achievements sa JOIN public.achievements a ON a.id = sa.achievement_id AND a.is_active, season
        WHERE sa.student_id = r.student_id AND sa.classroom_id = season.classroom_id AND a.classroom_id = season.classroom_id AND NOT sa.is_revoked
          AND sa.achieved_at < ((season.s_end + 1)::timestamp AT TIME ZONE 'Asia/Seoul'))::integer AS achievement_valid,
      (SELECT count(*) FROM public.achievements a, season WHERE a.classroom_id = season.classroom_id AND a.is_active)::integer AS achievement_catalog
    FROM roster r
    LEFT JOIN contribution c ON c.student_id = r.student_id
    LEFT JOIN done d ON d.student_id = r.student_id
    LEFT JOIN present pr ON pr.student_id = r.student_id
  )
  SELECT j.*,
    coalesce(j.contribution_rank <= 3 AND j.mission_total > 0 AND j.mission_done = j.mission_total
      AND j.session_total > 0 AND j.session_present = j.session_total, false),
    (j.season_mvp_count >= 1 AND j.achievement_catalog > 0 AND j.achievement_valid * 100 >= j.achievement_catalog * 90)
  FROM judged j ORDER BY j.contribution_rank NULLS LAST, j.student_id
$$;

CREATE FUNCTION public.internal_award_season_honors(p_season_id integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_s record; v_label text; v_review jsonb; v_inserted integer; v_result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('records_season_honors'), p_season_id);
  SELECT gs.id, gs.classroom_id, coalesce(gs.display_name, gs.name) AS label, coalesce(gs.ends_on, gs.end_date) AS s_end,
         coalesce(gs.school_year, c.school_year) AS school_year, c.name AS classroom_name INTO v_s
  FROM public.guild_seasons gs JOIN public.classrooms c ON c.id = gs.classroom_id WHERE gs.id = p_season_id;
  IF NOT FOUND OR v_s.classroom_name IN ('B.R.A.N.D TEST', 'B.R.A.N.D LOADTEST') THEN RETURN jsonb_build_object('status', 'SKIPPED'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.guild5_season_locks l WHERE l.season_id = p_season_id) THEN RETURN jsonb_build_object('status', 'NOT_LOCKED'); END IF;
  IF EXISTS (SELECT 1 FROM public.records_season_honor_runs r WHERE r.season_id = p_season_id) THEN RETURN jsonb_build_object('status', 'ALREADY_PROCESSED'); END IF;
  -- 미션이나 월 마감이 끝나지 않았으면 등록하지 않고 다음 날 다시 심사한다.
  IF EXISTS (SELECT 1 FROM public.guild3_missions m WHERE m.season_id = p_season_id AND m.classroom_id = v_s.classroom_id
               AND m.lifecycle_state NOT IN ('FINALIZED', 'CANCELLED', 'VOIDED'))
     OR EXISTS (SELECT 1 FROM public.guild5_month_closures c WHERE c.season_id = p_season_id AND c.lifecycle_state <> 'FINALIZED')
     OR NOT EXISTS (SELECT 1 FROM public.guild5_month_closures c WHERE c.season_id = p_season_id AND c.lifecycle_state = 'FINALIZED') THEN
    RETURN jsonb_build_object('status', 'PENDING');
  END IF;

  v_label := btrim(regexp_replace(v_s.label, '\s*\(.*\)\s*$', ''));
  SELECT coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO v_review FROM public.internal_season_honor_review(p_season_id) r;

  INSERT INTO public.records_historical_entries(record_key, hall_key, record_type, title, subtitle, subject_kind, subject_display_name, subject_brand_name,
    subject_student_id, school_year, season_label, period_label, occurred_on, rank_position, source_kind, source_ref, metadata, status, sort_order)
  SELECT 'SOVEREIGN_' || k.kind || '_SEASON_' || p_season_id || '_STUDENT_' || (r->>'student_id'), 'SOVEREIGN_PROOF',
    CASE k.kind WHEN 'EMPEROR' THEN 'SEASON_EMPEROR' ELSE 'TRIPLE_CROWN' END,
    CASE k.kind WHEN 'EMPEROR' THEN '시즌의 황제' ELSE '삼중왕관' END,
    v_label, 'STUDENT', r->>'student_name', r->>'brand_name', (r->>'student_id')::integer, v_s.school_year, v_label, v_label, v_s.s_end, 1,
    'PRODUCTION_SNAPSHOT', 'guild5_season_locks:season:' || p_season_id,
    r || jsonb_build_object('season_id', p_season_id, 'auto_awarded', true),
    'ACTIVE', p_season_id * 100 + coalesce((r->>'contribution_rank')::integer, 99)
  FROM jsonb_array_elements(v_review) r CROSS JOIN (VALUES ('EMPEROR'), ('TRIPLE_CROWN')) k(kind)
  WHERE (k.kind = 'EMPEROR' AND (r->>'is_emperor')::boolean) OR (k.kind = 'TRIPLE_CROWN' AND (r->>'is_triple_crown')::boolean)
  ON CONFLICT (record_key) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  v_result := jsonb_build_object('status', 'PROCESSED', 'inserted', v_inserted, 'review', v_review);
  INSERT INTO public.records_season_honor_runs(season_id, result) VALUES (p_season_id, v_result);
  RETURN v_result;
END $$;

-- 기록실 처리 오류가 교사의 시즌 잠금을 막지 않게 한다. 실패하면 매일 작업이 다시 시도한다.
CREATE FUNCTION public.records_season_honors_on_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  PERFORM public.internal_award_season_honors(NEW.season_id);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '[RECORDS] season honors for season % failed: %', NEW.season_id, SQLERRM;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_records_season_honors AFTER INSERT ON public.guild5_season_locks
FOR EACH ROW EXECUTE FUNCTION public.records_season_honors_on_lock();

-- 매일 00:04(KST): 매월 1~7일에는 지난달 BV 상승량을 다시 집계(늦은 정정 반영), 미처리 시즌은 재심사.
CREATE FUNCTION public.internal_records_daily_sync()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date; v_bv integer; v_season integer; v_seasons jsonb := '[]'::jsonb;
BEGIN
  IF extract(day FROM v_today) <= 7 THEN
    v_bv := public.internal_refresh_records_monthly_bv_gain((date_trunc('month', v_today::timestamp) - interval '1 month')::date);
  END IF;
  FOR v_season IN SELECT l.season_id FROM public.guild5_season_locks l
    WHERE NOT EXISTS (SELECT 1 FROM public.records_season_honor_runs r WHERE r.season_id = l.season_id) ORDER BY 1 LOOP
    BEGIN
      v_seasons := v_seasons || jsonb_build_object('season_id', v_season, 'status', public.internal_award_season_honors(v_season)->>'status');
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING '[RECORDS] season honors retry for season % failed: %', v_season, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('bv_rows', v_bv, 'seasons', v_seasons);
END $$;
SELECT cron.schedule('brand_records_daily_sync', '4 15 * * *', 'SELECT public.internal_records_daily_sync();');

-- 9월은 이미 MVP 평가기간 기준으로 직접 등록되어 있으므로 10월부터 채운다.
SELECT public.internal_refresh_records_monthly_bv_gain('2026-10-01');
SELECT public.internal_refresh_records_monthly_bv_gain('2026-11-01');

-- ───────────────────────── 3) 그랜드 슬래머: 라카루카 포함 6종
SELECT pg_temp.patch_fn('public.student_get_records_arcade_hall()',
$a$  grand_slammers as ($a$,
$b$  top3_all_games as (
    select score.finalization_id, score.student_id, score.student_name, score.brand_name, score.game_id::bigint as game_key
    from scores score where score.rank <= 3
    union all
    select raka.finalization_id, entry.student_id, coalesce(entry.student_name_at_close, student.name, '알 수 없는 학생'),
           coalesce(entry.brand_name_at_close, student.brand_name), -1::bigint
    from public.tikatuka_monthly_official_snapshots raka
    join finalized on finalized.finalization_id = raka.finalization_id
    join public.tikatuka_monthly_official_snapshot_entries entry on entry.snapshot_id = raka.id and entry.rank <= 3
    left join public.students student on student.id = entry.student_id
  ),
  grand_slammers as ($b$);
SELECT pg_temp.patch_fn('public.student_get_records_arcade_hall()',
$a$           count(distinct score.game_id)::integer as top3_game_count
    from finalized
    join snapshots snapshot on snapshot.finalization_id = finalized.finalization_id
    join scores score on score.snapshot_id = snapshot.snapshot_id and score.rank <= 3
    where finalized.eligible_game_count = 6$a$,
$b$           count(distinct score.game_key)::integer as top3_game_count
    from finalized
    join top3_all_games score on score.finalization_id = finalized.finalization_id
    where finalized.eligible_game_count + (select count(*) from public.tikatuka_monthly_official_snapshots raka
                                           where raka.finalization_id = finalized.finalization_id) = 6$b$);
SELECT pg_temp.patch_fn('public.student_get_records_arcade_hall()',
$a$    having count(distinct score.game_id) = 6$a$, $b$    having count(distinct score.game_key) = 6$b$);

-- ───────────────────────── 4) 월간 MVP 등록
CREATE FUNCTION public.internal_records_mvp_teacher_classroom()
RETURNS public.classrooms LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_c public.classrooms;
BEGIN
  PERFORM public.ensure_teacher_role();
  SELECT * INTO v_c FROM public.classrooms WHERE id = public.current_classroom_id();
  IF v_c.id IS NULL OR v_c.school_year IS NULL THEN RAISE EXCEPTION '학급 정보를 찾을 수 없습니다.' USING ERRCODE = 'P0980'; END IF;
  -- 전시관은 모든 학급이 함께 보므로 테스트 학급에서는 등록할 수 없다.
  IF v_c.name IN ('B.R.A.N.D TEST', 'B.R.A.N.D LOADTEST') THEN RAISE EXCEPTION '테스트 학급에서는 월간 MVP를 등록할 수 없습니다.' USING ERRCODE = 'P0981'; END IF;
  RETURN v_c;
END $$;

CREATE FUNCTION public.teacher_get_records_monthly_mvp_admin()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_c public.classrooms := public.internal_records_mvp_teacher_classroom();
BEGIN
  RETURN jsonb_build_object(
    'school_year', v_c.school_year,
    'students', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) ORDER BY s.name, s.id), '[]'::jsonb)
                 FROM public.students s WHERE s.classroom_id = v_c.id AND public.is_official_participant(s.id)),
    'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'month_no', a.month_no, 'period_label', a.period_label, 'status', a.status,
               'winner_name', a.winner_display_name, 'finalists', a.finalists, 'metadata', a.metadata, 'updated_at', a.updated_at) ORDER BY a.month_no), '[]'::jsonb)
             FROM public.records_monthly_mvp_archive a WHERE a.school_year = v_c.school_year));
END $$;

-- 우승자가 바뀌거나 내려간 뒤에도 "최초 월간 MVP 3회"가 맞도록 자동 등록분만 비우고 다시 판정한다.
CREATE FUNCTION public.internal_records_recheck_mvp_third_crown()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  UPDATE public.records_historical_entries h
  SET subject_kind = 'EMPTY_THRONE', subject_display_name = '아직 주인이 없는 자리', subject_brand_name = NULL, subject_student_id = NULL,
      school_year = NULL, period_label = NULL, occurred_on = NULL, value_primary = 3, denominator = NULL, comparison_value = 3,
      source_kind = 'CURATED', source_ref = NULL, metadata = jsonb_build_object('unclaimed', true), updated_at = now()
  WHERE h.record_key = 'CROWN_MVP_FIRST_3_EMPTY' AND h.status = 'ACTIVE' AND h.subject_kind = 'STUDENT'
    AND coalesce((h.metadata->>'auto_claimed')::boolean, false);
  PERFORM brand_runtime_internal.sync_empty_thrones_for_source('records_monthly_mvp_archive');
END $$;

CREATE FUNCTION public.teacher_save_records_monthly_mvp(
  p_month_no integer, p_winner_student_id integer, p_rival_student_ids integer[],
  p_incarnation_title text, p_incarnation_theme text, p_portrait_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_c public.classrooms := public.internal_records_mvp_teacher_classroom();
  v_winner text; v_rivals jsonb; v_ids integer[] := coalesce(p_rival_student_ids, '{}'::integer[]);
  v_title text := nullif(btrim(coalesce(p_incarnation_title, '')), ''); v_url text := nullif(btrim(coalesce(p_portrait_url, '')), '');
  v_meta jsonb;
BEGIN
  IF p_month_no IS NULL OR p_month_no NOT BETWEEN 3 AND 12 THEN RAISE EXCEPTION '3월부터 12월까지만 등록할 수 있습니다.' USING ERRCODE = '22023'; END IF;
  IF make_date(v_c.school_year, p_month_no, 1) > (now() AT TIME ZONE 'Asia/Seoul')::date THEN
    RAISE EXCEPTION '아직 시작하지 않은 달은 등록할 수 없습니다.' USING ERRCODE = '22023'; END IF;
  SELECT s.name INTO v_winner FROM public.students s WHERE s.id = p_winner_student_id AND s.classroom_id = v_c.id AND public.is_official_participant(s.id);
  IF v_winner IS NULL THEN RAISE EXCEPTION 'MVP 학생을 선택해 주세요.' USING ERRCODE = '22023'; END IF;
  IF cardinality(v_ids) > 3 OR array_position(v_ids, NULL) IS NOT NULL OR p_winner_student_id = ANY(v_ids)
     OR (SELECT count(DISTINCT x) FROM unnest(v_ids) x) <> cardinality(v_ids) THEN
    RAISE EXCEPTION '본선 진출자는 MVP를 뺀 서로 다른 학생 3명까지 선택할 수 있습니다.' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(jsonb_agg(s.name ORDER BY u.ord), '[]'::jsonb) INTO v_rivals
  FROM unnest(v_ids) WITH ORDINALITY u(id, ord) JOIN public.students s ON s.id = u.id AND s.classroom_id = v_c.id AND public.is_official_participant(s.id);
  IF jsonb_array_length(v_rivals) <> cardinality(v_ids) THEN RAISE EXCEPTION '본선 진출자 중 우리 반 학생이 아닌 사람이 있습니다.' USING ERRCODE = '22023'; END IF;
  IF v_title IS NULL OR char_length(v_title) > 30 THEN RAISE EXCEPTION '화신 이름을 30자 안으로 입력해 주세요.' USING ERRCODE = '22023'; END IF;
  IF p_incarnation_theme IS NULL OR p_incarnation_theme NOT IN ('DAWN_CALLER','EMBER_CORE','BLOOM_POTENTIAL','PATHFINDER_TIDE','PROCESSION_LINK','AURORA_REBIRTH','PROVEN_TRUST','GOLDEN_DRAGON') THEN
    RAISE EXCEPTION '전시 색상을 선택해 주세요.' USING ERRCODE = '22023'; END IF;
  IF v_url IS NOT NULL AND (v_url !~ '^https://[^[:space:]"''<>]+$' OR char_length(v_url) > 500) THEN
    RAISE EXCEPTION '초상화 주소는 https:// 로 시작하는 이미지 주소여야 합니다.' USING ERRCODE = '22023'; END IF;

  v_meta := jsonb_strip_nulls(jsonb_build_object('incarnation_title', v_title, 'incarnation_theme', p_incarnation_theme,
    'portrait_url', v_url, 'rival_order', v_rivals, 'finalist_count', cardinality(v_ids) + 1));

  INSERT INTO public.records_monthly_mvp_archive AS a(period_key, school_year, month_no, period_label, winner_display_name, winner_student_id,
    finalists, source_kind, source_ref, metadata, status)
  VALUES (format('%s-%s', v_c.school_year, lpad(p_month_no::text, 2, '0')), v_c.school_year, p_month_no, format('%s년 %s월', v_c.school_year, p_month_no),
    v_winner, p_winner_student_id, jsonb_build_array(v_winner) || v_rivals, 'CURATED', 'TEACHER_REGISTERED', v_meta, 'ACTIVE')
  ON CONFLICT (period_key) DO UPDATE SET
    winner_display_name = excluded.winner_display_name, winner_student_id = excluded.winner_student_id, finalists = excluded.finalists,
    source_ref = excluded.source_ref, status = 'ACTIVE', updated_at = now(),
    -- 우승자 식별값은 비워서 기존 트리거가 다시 채우게 하고, 그 밖의 기존 값은 보존한다.
    metadata = (a.metadata - ARRAY['winner_identity_key','winner_identity_source','winner_student_id_snapshot','winner_classroom_id_snapshot','portrait_url','image_url','mvp_portrait_url'])
               || excluded.metadata - ARRAY['winner_identity_key','winner_identity_source','winner_student_id_snapshot','winner_classroom_id_snapshot'];
  PERFORM public.internal_records_recheck_mvp_third_crown();
  RETURN public.teacher_get_records_monthly_mvp_admin();
END $$;

CREATE FUNCTION public.teacher_hide_records_monthly_mvp(p_month_no integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_c public.classrooms := public.internal_records_mvp_teacher_classroom();
BEGIN
  UPDATE public.records_monthly_mvp_archive SET status = 'ARCHIVED', updated_at = now()
  WHERE school_year = v_c.school_year AND month_no = p_month_no AND status = 'ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION '전시 중인 기록이 없습니다.' USING ERRCODE = 'P0982'; END IF;
  PERFORM public.internal_records_recheck_mvp_third_crown();
  RETURN public.teacher_get_records_monthly_mvp_admin();
END $$;

-- ───────────────────────── 권한
REVOKE ALL ON FUNCTION public.internal_refresh_records_monthly_bv_gain(date), public.internal_season_honor_review(integer),
  public.internal_award_season_honors(integer), public.records_season_honors_on_lock(), public.internal_records_daily_sync(),
  public.internal_records_mvp_teacher_classroom(), public.internal_records_recheck_mvp_third_crown(),
  public.teacher_get_records_monthly_mvp_admin(), public.teacher_hide_records_monthly_mvp(integer),
  public.teacher_save_records_monthly_mvp(integer,integer,integer[],text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_get_records_monthly_mvp_admin(), public.teacher_hide_records_monthly_mvp(integer),
  public.teacher_save_records_monthly_mvp(integer,integer,integer[],text,text,text) TO authenticated;

COMMIT;
