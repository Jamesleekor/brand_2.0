-- =============================================================================
-- 2026-12-04  Guild2 개인 교사 가감점 (individual teacher adjustment)
--
-- 목적
--   선생님이 학생 한 명의 월간 길드 개인 기여도에 직접 +/- 점수를 줄 수 있게 한다.
--   (기존 'GS 수동 조정'은 길드 단위만 가능했음)
--
-- 설계 (기존 구조는 그대로 두고 덧붙이기만 함)
--   1. guild2_individual_adjustment_events : 가감점 장부(지우지 않고 취소 기록만 추가)
--   2. guild2_individual_contributions.teacher_adjustment_points : 계산된 월 합계 칸
--   3. guild2_refresh_monthly_scores : 장부 합계를 final_total 에만 더함
--      - basic_total(최대 900)은 그대로 → 4인 길드 자동 보정(기본기여도 평균)에는
--        들어가지 않음 (Arcade 보너스와 같은 취급)
--      - final_total 은 기존 범위(0~990) 안으로 자름
--   4. teacher_post / teacher_reverse 가감점 RPC (월 마감 FINAL·시즌 잠금 중에는 차단)
--   5. teacher_finalize_guild5_month : source_flags 에 teacher_adjustment_points 기록
--      (final_contribution 에는 이미 final_total 로 포함됨)
--   6. guild3_mission_absence_marks + teacher_set_guild3_participant_absence : 미션 불참 표시
--   7. guild3_official_mission_gs_rollup : 길드 미션 GS에 등급 반영(60:40, 2026-11부터)
-- =============================================================================
BEGIN;

-- 1. 가감점 장부 ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.guild2_individual_adjustment_events (
  id bigserial PRIMARY KEY,
  classroom_id integer NOT NULL,
  season_id integer NOT NULL,
  year_month character varying NOT NULL,
  guild_id integer NOT NULL,
  student_id integer NOT NULL REFERENCES public.students(id),
  event_kind text NOT NULL,
  points numeric(8,2) NOT NULL,
  reason text NOT NULL,
  reversal_of bigint REFERENCES public.guild2_individual_adjustment_events(id),
  idempotency_key uuid NOT NULL UNIQUE,
  created_by_user_id uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT guild2_indiv_adj_year_month_check CHECK (year_month::text ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT guild2_indiv_adj_kind_check CHECK (event_kind IN ('POST','REVERSAL')),
  CONSTRAINT guild2_indiv_adj_points_check CHECK (points <> 0 AND abs(points) <= 300),
  CONSTRAINT guild2_indiv_adj_reason_check CHECK (char_length(btrim(reason)) BETWEEN 2 AND 300),
  CONSTRAINT guild2_indiv_adj_reversal_shape_check CHECK (
    (event_kind = 'POST' AND reversal_of IS NULL) OR (event_kind = 'REVERSAL' AND reversal_of IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS guild2_indiv_adj_month_idx
  ON public.guild2_individual_adjustment_events (classroom_id, season_id, year_month, student_id);
CREATE UNIQUE INDEX IF NOT EXISTS guild2_indiv_adj_one_reversal_idx
  ON public.guild2_individual_adjustment_events (reversal_of) WHERE event_kind = 'REVERSAL';

ALTER TABLE public.guild2_individual_adjustment_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS guild2_indiv_adj_teacher_select ON public.guild2_individual_adjustment_events;
CREATE POLICY guild2_indiv_adj_teacher_select ON public.guild2_individual_adjustment_events
  FOR SELECT USING (public.is_teacher_or_admin() AND classroom_id = public.current_classroom_id());
REVOKE ALL ON public.guild2_individual_adjustment_events FROM anon;
GRANT SELECT ON public.guild2_individual_adjustment_events TO authenticated;

-- 2. 월 합계 칸 -------------------------------------------------------------------
ALTER TABLE public.guild2_individual_contributions
  ADD COLUMN IF NOT EXISTS teacher_adjustment_points numeric(8,2) NOT NULL DEFAULT 0;

-- 3. 개인 기여도 계산 (기존 함수 + 가감점 3곳만 추가: adjustment_rollup / calculated / INSERT·UPDATE)
CREATE OR REPLACE FUNCTION public.guild2_refresh_monthly_scores(p_classroom_id integer, p_year_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_season_id integer;
  v_month_start date;
  v_month_end date;
  v_count integer := 0;
  v_arcade_ready boolean;
  v_mission_ready boolean;
  v_peer_ready boolean;
BEGIN
  IF coalesce(p_year_month, '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION '[G2A] year_month must be YYYY-MM.' USING ERRCODE = 'P0164';
  END IF;

  PERFORM pg_advisory_xact_lock(p_classroom_id, replace(p_year_month, '-', '')::integer);
  v_month_start := (p_year_month || '-01')::date;
  v_month_end := (v_month_start + interval '1 month - 1 day')::date;
  v_season_id := public.guild2_resolve_season_for_month(p_classroom_id, p_year_month);
  v_arcade_ready := public.arcade_monthly_finalization_is_complete(p_classroom_id, p_year_month);
  v_mission_ready := public.guild3_mission_month_is_ready(p_classroom_id, v_season_id, p_year_month);
  v_peer_ready := public.guild4_peer_month_is_ready(p_classroom_id, v_season_id, p_year_month);

  WITH active_roster AS (
    SELECT s.id AS student_id, gm.guild_id
    FROM public.students s
    JOIN public.guild_members gm
      ON gm.student_id = s.id
     AND gm.season_id = v_season_id
     AND gm.joined_at::date <= v_month_end
     AND gm.left_at IS NULL
    JOIN public.guilds g ON g.id = gm.guild_id
    WHERE s.classroom_id = p_classroom_id
      AND s.transferred_at IS NULL
      AND s.role::text IN ('STUDENT','STUDENT_LEADER','GUARD')
      AND public.is_official_participant(s.id)
      AND g.classroom_id = p_classroom_id
      AND g.season_id = v_season_id
  ), session_rollup AS (
    SELECT participant.student_id,
           array_agg(DISTINCT participant.guild_id_at_session) AS guild_ids,
           count(*) AS session_count,
           count(*) FILTER (WHERE participant.attendance_status = 'ABSENT') AS absent_count,
           count(*) FILTER (WHERE participant.attendance_status = 'UNMARKED') AS unmarked_count
    FROM public.guild_session_participants participant
    JOIN public.guild_sessions session ON session.id = participant.session_id
    WHERE session.classroom_id = p_classroom_id
      AND session.season_id = v_season_id
      AND session.session_date BETWEEN v_month_start AND v_month_end
    GROUP BY participant.student_id
  ), observation_rollup AS (
    SELECT event.student_id,
           array_agg(DISTINCT event.guild_id) AS guild_ids,
           count(*) AS recognition_count,
           jsonb_object_agg(event.category, event.category_count) AS category_counts
    FROM (
      SELECT observation.student_id, observation.guild_id, observation.category,
             count(*) AS category_count
      FROM public.guild2_observation_events observation
      WHERE observation.classroom_id = p_classroom_id
        AND observation.season_id = v_season_id
        AND observation.year_month = p_year_month
        AND observation.event_kind = 'RECOGNITION'
        AND NOT EXISTS (
          SELECT 1 FROM public.guild2_observation_events reversal
          WHERE reversal.reversal_of = observation.id AND reversal.event_kind = 'REVERSAL'
        )
      GROUP BY observation.student_id, observation.guild_id, observation.category
    ) event
    GROUP BY event.student_id
  ), adjustment_rollup AS (
    -- [2026-12-04] 교사 개인 가감점: 취소되지 않은 POST 합계
    SELECT adjustment.student_id,
           sum(adjustment.points)::numeric(18,8) AS adjustment_points
    FROM public.guild2_individual_adjustment_events adjustment
    WHERE adjustment.classroom_id = p_classroom_id
      AND adjustment.season_id = v_season_id
      AND adjustment.year_month = p_year_month
      AND adjustment.event_kind = 'POST'
      AND NOT EXISTS (
        SELECT 1 FROM public.guild2_individual_adjustment_events reversal
        WHERE reversal.reversal_of = adjustment.id AND reversal.event_kind = 'REVERSAL'
      )
    GROUP BY adjustment.student_id
  ), mission_rollup AS (
    SELECT mission.student_id,
           mission.mission_points,
           mission.guild_ids
    FROM public.guild3_mission_component_rollup(p_classroom_id, v_season_id, p_year_month) mission
  ), peer_rollup AS (
    SELECT peer.student_id,
           peer.peer_points,
           peer.guild_ids
    FROM public.guild4_peer_component_rollup(p_classroom_id, v_season_id, p_year_month) peer
  ), previous_contribution_context AS (
    SELECT contribution.student_id, previous_context.guild_id_text::integer AS guild_id
    FROM public.guild2_individual_contributions contribution
    CROSS JOIN LATERAL jsonb_array_elements_text(contribution.guild_context_ids) AS previous_context(guild_id_text)
    WHERE contribution.classroom_id = p_classroom_id
      AND contribution.season_id = v_season_id
      AND contribution.year_month = p_year_month
  ), arcade_bonus_sources AS (
    SELECT entry.student_id, entry.raw_bonus
    FROM public.arcade_monthly_finalizations finalization
    JOIN public.arcade_monthly_snapshots snapshot ON snapshot.finalization_id = finalization.id
    JOIN public.arcade_monthly_snapshot_entries entry ON entry.snapshot_id = snapshot.id
    WHERE v_arcade_ready
      AND finalization.classroom_id = p_classroom_id
      AND finalization.contribution_year_month = p_year_month

    UNION ALL

    SELECT entry.student_id, entry.raw_bonus
    FROM public.tikatuka_monthly_official_snapshots snapshot
    JOIN public.tikatuka_monthly_official_snapshot_entries entry ON entry.snapshot_id = snapshot.id
    WHERE v_arcade_ready
      AND snapshot.classroom_id = p_classroom_id
      AND snapshot.contribution_year_month = p_year_month
  ), arcade_rollup AS (
    SELECT source.student_id, sum(source.raw_bonus)::numeric(18,8) AS arcade_raw_total
    FROM arcade_bonus_sources source
    GROUP BY source.student_id
  ), previous_scored_students AS (
    SELECT contribution.student_id
    FROM public.guild2_individual_contributions contribution
    WHERE contribution.classroom_id = p_classroom_id
      AND contribution.season_id = v_season_id
      AND contribution.year_month = p_year_month
  ), student_scope AS (
    SELECT student_id FROM active_roster
    UNION SELECT student_id FROM session_rollup
    UNION SELECT student_id FROM observation_rollup
    UNION SELECT student_id FROM mission_rollup
    UNION SELECT student_id FROM peer_rollup
    UNION SELECT student_id FROM previous_contribution_context
    UNION SELECT student_id FROM arcade_rollup
    UNION SELECT student_id FROM previous_scored_students
  ), all_contexts AS (
    SELECT context_row.student_id,
           array_agg(DISTINCT context_row.guild_id ORDER BY context_row.guild_id) AS guild_ids
    FROM (
      SELECT student_id, guild_id FROM active_roster
      UNION SELECT student_id, unnest(guild_ids) FROM session_rollup
      UNION SELECT student_id, unnest(guild_ids) FROM observation_rollup
      UNION SELECT student_id, unnest(guild_ids) FROM mission_rollup
      UNION SELECT student_id, unnest(guild_ids) FROM peer_rollup
      UNION SELECT student_id, guild_id FROM previous_contribution_context
    ) context_row
    GROUP BY context_row.student_id
  ), calculated AS (
    SELECT scope.student_id,
           CASE WHEN roster.guild_id IS NOT NULL
                     AND cardinality(contexts.guild_ids) = 1
                     AND contexts.guild_ids[1] = roster.guild_id
                THEN roster.guild_id ELSE NULL END AS scoring_guild_id,
           CASE WHEN roster.guild_id IS NOT NULL
                     AND cardinality(contexts.guild_ids) = 1
                     AND contexts.guild_ids[1] = roster.guild_id
                THEN 'RESOLVED' ELSE 'NEEDS_ROSTER_RESOLUTION' END AS guild_context_status,
           contexts.guild_ids,
           least(coalesce(peer.peer_points, 0::numeric), 300::numeric)::numeric(18,8) AS peer_points,
           least(coalesce(mission.mission_points, 0::numeric), 300::numeric)::numeric(18,8) AS mission_points,
           coalesce(session.session_count, 0)::integer AS session_count,
           coalesce(session.absent_count, 0)::integer AS session_absent_count,
           coalesce(session.unmarked_count, 0)::integer AS session_unmarked_count,
           CASE WHEN coalesce(session.session_count, 0) = 0 THEN 0::numeric(18,8)
                ELSE greatest(0, 150 - 30 * coalesce(session.absent_count, 0))::numeric(18,8) END AS session_points,
           CASE WHEN coalesce(session.session_count, 0) = 0 THEN 'NOT_READY'
                WHEN coalesce(session.unmarked_count, 0) > 0 THEN 'PENDING'
                ELSE 'READY' END AS session_status,
           coalesce(observation.recognition_count, 0)::integer AS observation_count,
           least(coalesce(observation.recognition_count, 0) * 10, 150)::numeric(18,8) AS teacher_observation_points,
           coalesce(observation.category_counts, '{}'::jsonb) AS category_counts,
           coalesce(arcade.arcade_raw_total, 0)::numeric(18,8) AS arcade_raw_total,
           coalesce(adjustment.adjustment_points, 0)::numeric(18,8) AS teacher_adjustment_points
    FROM student_scope scope
    JOIN public.students scope_student
      ON scope_student.id = scope.student_id
     AND public.is_official_participant(scope_student.id)
    JOIN all_contexts contexts ON contexts.student_id = scope.student_id
    LEFT JOIN active_roster roster ON roster.student_id = scope.student_id
    LEFT JOIN session_rollup session ON session.student_id = scope.student_id
    LEFT JOIN observation_rollup observation ON observation.student_id = scope.student_id
    LEFT JOIN mission_rollup mission ON mission.student_id = scope.student_id
    LEFT JOIN peer_rollup peer ON peer.student_id = scope.student_id
    LEFT JOIN arcade_rollup arcade ON arcade.student_id = scope.student_id
    LEFT JOIN adjustment_rollup adjustment ON adjustment.student_id = scope.student_id
  )
  INSERT INTO public.guild2_individual_contributions (
    classroom_id, season_id, year_month, student_id,
    scoring_guild_id, guild_context_status, guild_context_ids,
    peer_points, mission_points, session_points, teacher_observation_points,
    basic_total, arcade_raw_total, arcade_applied, final_total,
    peer_status, mission_status, session_status, teacher_observation_status, arcade_status,
    session_absent_count, session_unmarked_count, observation_count,
    calculation_metadata, formula_version, calculated_by_user_id, calculated_at, updated_at,
    teacher_adjustment_points
  )
  SELECT p_classroom_id, v_season_id, p_year_month, calculated.student_id,
         calculated.scoring_guild_id, calculated.guild_context_status, to_jsonb(calculated.guild_ids),
         calculated.peer_points, calculated.mission_points, calculated.session_points, calculated.teacher_observation_points,
         calculated.peer_points + calculated.mission_points + calculated.session_points + calculated.teacher_observation_points,
         calculated.arcade_raw_total, least(calculated.arcade_raw_total, 90),
         least(990::numeric, greatest(0::numeric,
           calculated.peer_points + calculated.mission_points + calculated.session_points + calculated.teacher_observation_points
           + least(calculated.arcade_raw_total, 90)
           + calculated.teacher_adjustment_points)),
         CASE WHEN v_peer_ready THEN 'READY' ELSE 'NOT_READY' END, CASE WHEN v_mission_ready THEN 'READY' ELSE 'NOT_READY' END,
         calculated.session_status, 'READY',
         CASE WHEN v_arcade_ready THEN 'READY' ELSE 'NOT_READY' END,
         calculated.session_absent_count, calculated.session_unmarked_count, calculated.observation_count,
         jsonb_build_object(
           'peer_points', calculated.peer_points,
           'peer_status', CASE WHEN v_peer_ready THEN 'READY' ELSE 'NOT_READY' END,
           'peer_aggregation', 'GUILD3_MISSION_WEIGHTED_AVERAGE',
           'mission_points', calculated.mission_points,
           'mission_status', CASE WHEN v_mission_ready THEN 'READY' ELSE 'NOT_READY' END,
           'mission_rounding', 'RAW_NORMALIZED_NUMERIC; DISPLAY_ROUNDED_IN_GUILD2_SUMMARY',
           'session_count', calculated.session_count,
           'observation_category_counts', calculated.category_counts,
           'arcade_raw_total', calculated.arcade_raw_total,
           'arcade_applied', least(calculated.arcade_raw_total, 90),
           'arcade_status', CASE WHEN v_arcade_ready THEN 'READY' ELSE 'NOT_READY' END,
           'teacher_adjustment_points', calculated.teacher_adjustment_points,
           'allocation_note', CASE WHEN calculated.guild_context_status = 'RESOLVED'
             THEN 'CURRENT_DRAFT_CONTEXT'
             ELSE 'MID_MONTH_OR_HISTORICAL_GUILD_CONTEXT_REQUIRES_GUILD5_ROSTER_RESOLUTION' END
         ),
         'GUILD_CONTRIBUTION_V2_2026', auth.uid(), now(), now(),
         calculated.teacher_adjustment_points
  FROM calculated
  ON CONFLICT (classroom_id, season_id, year_month, student_id) DO UPDATE SET
    scoring_guild_id = EXCLUDED.scoring_guild_id,
    guild_context_status = EXCLUDED.guild_context_status,
    guild_context_ids = EXCLUDED.guild_context_ids,
    peer_points = EXCLUDED.peer_points,
    mission_points = EXCLUDED.mission_points,
    session_points = EXCLUDED.session_points,
    teacher_observation_points = EXCLUDED.teacher_observation_points,
    basic_total = EXCLUDED.basic_total,
    arcade_raw_total = EXCLUDED.arcade_raw_total,
    arcade_applied = EXCLUDED.arcade_applied,
    final_total = EXCLUDED.final_total,
    peer_status = EXCLUDED.peer_status,
    mission_status = EXCLUDED.mission_status,
    session_status = EXCLUDED.session_status,
    teacher_observation_status = EXCLUDED.teacher_observation_status,
    arcade_status = EXCLUDED.arcade_status,
    session_absent_count = EXCLUDED.session_absent_count,
    session_unmarked_count = EXCLUDED.session_unmarked_count,
    observation_count = EXCLUDED.observation_count,
    calculation_metadata = EXCLUDED.calculation_metadata,
    formula_version = EXCLUDED.formula_version,
    calculated_by_user_id = EXCLUDED.calculated_by_user_id,
    calculated_at = EXCLUDED.calculated_at,
    teacher_adjustment_points = EXCLUDED.teacher_adjustment_points,
    updated_at = now();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM public.guild2_refresh_monthly_gs_summary(p_classroom_id, p_year_month, v_season_id);

  RETURN jsonb_build_object(
    'classroom_id', p_classroom_id,
    'season_id', v_season_id,
    'year_month', p_year_month,
    'contributions_recalculated', v_count,
    'peer_status', CASE WHEN v_peer_ready THEN 'READY' ELSE 'NOT_READY' END,
    'mission_status', CASE WHEN v_mission_ready THEN 'READY' ELSE 'NOT_READY' END,
    'arcade_status', CASE WHEN v_arcade_ready THEN 'READY' ELSE 'NOT_READY' END,
    'formula_version', 'GUILD_CONTRIBUTION_V2_2026'
  );
END;
$function$;

-- 4. 가감점 기록 / 취소 RPC ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guild2_assert_month_open_for_adjustment(p_classroom_id integer, p_season_id integer, p_year_month text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.guild5_season_locks WHERE season_id = p_season_id) THEN
    RAISE EXCEPTION '[G2 ADJ] season is locked.' USING ERRCODE = 'P0504';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.guild5_month_closures c
    WHERE c.classroom_id = p_classroom_id AND c.season_id = p_season_id
      AND c.year_month = p_year_month AND c.lifecycle_state = 'FINALIZED'
  ) THEN
    RAISE EXCEPTION '[G2 ADJ] % is FINALIZED. Reopen the month in Guild5 first.', p_year_month USING ERRCODE = 'P0510';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.teacher_post_guild2_individual_adjustment(
  p_year_month text,
  p_student_id integer,
  p_points numeric,
  p_reason text,
  p_idempotency_key uuid
)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_classroom_id integer;
  v_season_id integer;
  v_guild_id integer;
  v_id bigint;
BEGIN
  PERFORM public.ensure_teacher_role();
  v_classroom_id := public.current_classroom_id();
  IF v_classroom_id IS NULL THEN
    RAISE EXCEPTION '[G2 ADJ] teacher classroom not found.' USING ERRCODE = 'P0166';
  END IF;
  IF coalesce(p_year_month, '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION '[G2 ADJ] year_month must be YYYY-MM.' USING ERRCODE = 'P0164';
  END IF;
  IF p_idempotency_key IS NULL OR p_points IS NULL OR round(p_points, 2) = 0 OR abs(p_points) > 300 THEN
    RAISE EXCEPTION '[G2 ADJ] points must be non-zero and within -300 ~ +300.' USING ERRCODE = 'P0167';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 2 AND 300 THEN
    RAISE EXCEPTION '[G2 ADJ] reason must be 2 to 300 characters.' USING ERRCODE = 'P0167';
  END IF;

  v_season_id := public.guild2_resolve_season_for_month(v_classroom_id, p_year_month);
  PERFORM pg_advisory_xact_lock(v_classroom_id, replace(p_year_month, '-', '')::integer);
  PERFORM public.guild2_assert_month_open_for_adjustment(v_classroom_id, v_season_id, p_year_month);

  SELECT gm.guild_id INTO v_guild_id
  FROM public.guild_members gm
  JOIN public.students s ON s.id = gm.student_id
  JOIN public.guilds g ON g.id = gm.guild_id
  WHERE gm.student_id = p_student_id
    AND gm.season_id = v_season_id
    AND gm.left_at IS NULL
    AND s.classroom_id = v_classroom_id
    AND s.transferred_at IS NULL
    AND s.role::text IN ('STUDENT','STUDENT_LEADER','GUARD')
    AND g.classroom_id = v_classroom_id
    AND g.season_id = v_season_id
  ORDER BY gm.joined_at DESC, gm.id DESC
  LIMIT 1;
  IF v_guild_id IS NULL THEN
    RAISE EXCEPTION '[G2 ADJ] active student membership was not found in this season.' USING ERRCODE = 'P0168';
  END IF;

  INSERT INTO public.guild2_individual_adjustment_events (
    classroom_id, season_id, year_month, guild_id, student_id,
    event_kind, points, reason, idempotency_key
  ) VALUES (
    v_classroom_id, v_season_id, p_year_month, v_guild_id, p_student_id,
    'POST', round(p_points, 2), btrim(p_reason), p_idempotency_key
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.guild2_individual_adjustment_events
    WHERE idempotency_key = p_idempotency_key AND classroom_id = v_classroom_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION '[G2 ADJ] idempotency key belongs to another classroom.' USING ERRCODE = 'P0166';
    END IF;
  END IF;

  PERFORM public.guild2_refresh_monthly_scores(v_classroom_id, p_year_month);
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.teacher_reverse_guild2_individual_adjustment(
  p_adjustment_event_id bigint,
  p_reason text,
  p_idempotency_key uuid
)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_classroom_id integer;
  v_target public.guild2_individual_adjustment_events%ROWTYPE;
  v_id bigint;
BEGIN
  PERFORM public.ensure_teacher_role();
  v_classroom_id := public.current_classroom_id();
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION '[G2 ADJ] idempotency key is required.' USING ERRCODE = 'P0167';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 2 AND 300 THEN
    RAISE EXCEPTION '[G2 ADJ] reversal reason must be 2 to 300 characters.' USING ERRCODE = 'P0167';
  END IF;

  SELECT * INTO v_target FROM public.guild2_individual_adjustment_events
  WHERE id = p_adjustment_event_id AND classroom_id = v_classroom_id AND event_kind = 'POST'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[G2 ADJ] adjustment record was not found.' USING ERRCODE = 'P0168';
  END IF;

  PERFORM pg_advisory_xact_lock(v_classroom_id, replace(v_target.year_month, '-', '')::integer);
  PERFORM public.guild2_assert_month_open_for_adjustment(v_classroom_id, v_target.season_id, v_target.year_month);

  SELECT id INTO v_id FROM public.guild2_individual_adjustment_events
  WHERE reversal_of = v_target.id AND event_kind = 'REVERSAL';
  IF v_id IS NULL THEN
    INSERT INTO public.guild2_individual_adjustment_events (
      classroom_id, season_id, year_month, guild_id, student_id,
      event_kind, points, reason, reversal_of, idempotency_key
    ) VALUES (
      v_target.classroom_id, v_target.season_id, v_target.year_month, v_target.guild_id, v_target.student_id,
      'REVERSAL', -v_target.points, btrim(p_reason), v_target.id, p_idempotency_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id INTO v_id;
  END IF;

  PERFORM public.guild2_refresh_monthly_scores(v_classroom_id, v_target.year_month);
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.guild2_assert_month_open_for_adjustment(integer, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.teacher_post_guild2_individual_adjustment(text, integer, numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_reverse_guild2_individual_adjustment(bigint, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_post_guild2_individual_adjustment(text, integer, numeric, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_reverse_guild2_individual_adjustment(bigint, text, uuid) TO authenticated;

-- 5. Guild5 마감 스냅샷: source_flags 에 가감점 기록 (그 외 로직 동일) ----------------------
CREATE OR REPLACE FUNCTION public.teacher_finalize_guild5_month(p_year_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_class integer;v_season integer;v_closure public.guild5_month_closures%ROWTYPE;
  v_closure_id bigint;v_previous_version_id bigint;v_version_id bigint;v_version_no integer;v_preview jsonb;
  v_tie_seed text;v_rank_changed boolean:=false;v_refresh jsonb;
BEGIN
  PERFORM public.ensure_teacher_role();v_class:=public.current_classroom_id();
  v_season:=public.guild2_resolve_season_for_month(v_class,p_year_month);
  PERFORM pg_advisory_xact_lock(v_class,replace(p_year_month,'-','')::integer+50000000);
  IF EXISTS(SELECT 1 FROM public.guild5_season_locks WHERE season_id=v_season) THEN RAISE EXCEPTION '[G5] season is locked.' USING ERRCODE='P0504'; END IF;
  v_closure_id:=public.guild5_get_or_create_closure(v_class,v_season,p_year_month);
  SELECT * INTO v_closure FROM public.guild5_month_closures WHERE id=v_closure_id FOR UPDATE;
  IF v_closure.lifecycle_state='FINALIZED' THEN RAISE EXCEPTION '[G5] month is already FINALIZED. Reopen first.' USING ERRCODE='P0510'; END IF;
  v_refresh:=public.guild2_refresh_monthly_scores(v_class,p_year_month);
  v_preview:=public.guild5_build_close_preview(v_class,v_season,p_year_month);
  IF NOT coalesce((v_preview->>'can_finalize')::boolean,false) THEN
    RAISE EXCEPTION '[G5] close preview has NOT_READY blockers: %',v_preview->'readiness' USING ERRCODE='P0511';
  END IF;
  v_previous_version_id:=v_closure.current_version_id;
  SELECT coalesce(max(version_no),0)+1 INTO v_version_no FROM public.guild5_closure_versions WHERE closure_id=v_closure_id;
  v_tie_seed:=format('G5|%s|%s|%s',v_class,v_season,p_year_month);
  INSERT INTO public.guild5_closure_versions(
    closure_id,version_no,previous_version_id,readiness_snapshot,override_snapshot,tie_seed,conquest_status
  ) VALUES(v_closure_id,v_version_no,v_previous_version_id,v_preview->'readiness',v_preview->'overrides',v_tie_seed,'ACTIVE') RETURNING id INTO v_version_id;

  INSERT INTO public.guild5_student_snapshots(
    version_id,student_id,student_name_at_close,brand_name_at_close,guild_id,guild_name_at_close,role_at_close,bv_at_close,
    peer_points,mission_points,session_points,observation_points,basic_total,arcade_raw_total,arcade_applied,final_contribution,
    peer_status,mission_status,session_status,observation_status,arcade_status,source_flags
  )
  SELECT v_version_id,c.student_id,s.name::text,s.brand_name::text,c.scoring_guild_id,g.name::text,s.role::text,coalesce(w.bv,0),
         c.peer_points,c.mission_points,c.session_points,c.teacher_observation_points,c.basic_total,c.arcade_raw_total,c.arcade_applied,c.final_total,
         CASE WHEN c.peer_status='READY' THEN 'READY' ELSE 'OVERRIDDEN' END,
         CASE WHEN c.mission_status='READY' THEN 'READY' ELSE 'OVERRIDDEN' END,
         'READY','READY','READY',
         jsonb_build_object('original_peer_status',c.peer_status,'original_mission_status',c.mission_status,'formula_version',c.formula_version,
                            'teacher_adjustment_points',c.teacher_adjustment_points)
  FROM public.guild2_individual_contributions c
  JOIN public.students s ON s.id=c.student_id
  JOIN public.guilds g ON g.id=c.scoring_guild_id
  LEFT JOIN public.wallets w ON w.student_id=c.student_id
  WHERE c.classroom_id=v_class AND c.season_id=v_season AND c.year_month=p_year_month
    AND c.guild_context_status='RESOLVED'
    AND public.is_official_participant(c.student_id);

  INSERT INTO public.guild5_guild_snapshots(
    version_id,guild_id,guild_name_at_close,roster_count,roster_bv_sum,individual_subtotal,official_mission_gs,
    compensation_amount,manual_adjustment_total,total_gs,deterministic_tie_value
  )
  SELECT v_version_id,ms.guild_id,g.name::text,ms.scoring_roster_count,
         coalesce((SELECT sum(ss.bv_at_close) FROM public.guild5_student_snapshots ss WHERE ss.version_id=v_version_id AND ss.guild_id=ms.guild_id),0),
         ms.individual_subtotal,ms.mission_gs_subtotal,ms.compensation_amount,ms.manual_adjustment_total,ms.draft_gs_total,
         md5(v_tie_seed||'|'||ms.guild_id::text)
  FROM public.guild2_monthly_gs_summaries ms JOIN public.guilds g ON g.id=ms.guild_id
  WHERE ms.classroom_id=v_class AND ms.season_id=v_season AND ms.year_month=p_year_month
    AND g.classroom_id=v_class AND g.season_id=v_season AND coalesce(g.is_active,true);

  WITH ranked AS (
    SELECT id,row_number() OVER(ORDER BY total_gs DESC,roster_bv_sum DESC,official_mission_gs DESC,deterministic_tie_value ASC)::integer AS rn
    FROM public.guild5_guild_snapshots WHERE version_id=v_version_id
  ) UPDATE public.guild5_guild_snapshots s SET rank_position=r.rn FROM ranked r WHERE s.id=r.id;

  IF v_previous_version_id IS NOT NULL THEN
    SELECT EXISTS(
      (SELECT guild_id,rank_position FROM public.guild5_guild_snapshots WHERE version_id=v_version_id
       EXCEPT SELECT guild_id,rank_position FROM public.guild5_guild_snapshots WHERE version_id=v_previous_version_id)
      UNION ALL
      (SELECT guild_id,rank_position FROM public.guild5_guild_snapshots WHERE version_id=v_previous_version_id
       EXCEPT SELECT guild_id,rank_position FROM public.guild5_guild_snapshots WHERE version_id=v_version_id)
    ) INTO v_rank_changed;
  END IF;
  UPDATE public.guild5_closure_versions SET rank_changed_from_previous=v_rank_changed WHERE id=v_version_id;
  PERFORM public.guild5_prepare_conquest(v_version_id,v_previous_version_id,v_rank_changed);

  UPDATE public.guild5_month_closures SET lifecycle_state='FINALIZED',current_version_id=v_version_id,updated_at=now() WHERE id=v_closure_id;

  IF to_regclass('public.hall_of_fame_entries') IS NOT NULL THEN
    UPDATE public.hall_of_fame_entries SET status='ARCHIVED'
    WHERE classroom_id=v_class AND category='GUILD_MONTHLY_WINNER' AND period_label=p_year_month AND status='ACTIVE';
    INSERT INTO public.hall_of_fame_entries(classroom_id,category,period_label,title,subtitle,guild_id,rank_position,metadata,status,created_by)
    SELECT v_class,'GUILD_MONTHLY_WINNER',p_year_month,guild_name_at_close,
           format('%s월 길드 1위 · %s GS',p_year_month,total_gs),guild_id,1,
           jsonb_build_object('source','GUILD5','closure_id',v_closure_id,'version_id',v_version_id,'version_no',v_version_no,'total_gs',total_gs),
           'ACTIVE',auth.uid()
    FROM public.guild5_guild_snapshots WHERE version_id=v_version_id AND rank_position=1;
  END IF;

  PERFORM public.guild5_write_audit(v_closure_id,v_version_id,v_class,'MONTH_FINALIZED',NULL,
    jsonb_build_object('previous_version_id',v_previous_version_id),
    jsonb_build_object('version_no',v_version_no,'rank_changed',v_rank_changed,'guild2_refresh',v_refresh));

  RETURN jsonb_build_object('closure_id',v_closure_id,'version_id',v_version_id,'version_no',v_version_no,
    'rank_changed_from_previous',v_rank_changed,'conquest_status',(SELECT conquest_status FROM public.guild5_closure_versions WHERE id=v_version_id));
END $function$;


-- 6. 미션 불참 표시 (불참 F는 길드 평균 등급 계산에서 제외) ------------------------------
CREATE TABLE IF NOT EXISTS public.guild3_mission_absence_marks (
  participant_id bigint PRIMARY KEY REFERENCES public.guild3_mission_participants(id),
  classroom_id integer NOT NULL,
  reason text NOT NULL,
  marked_by_user_id uuid DEFAULT auth.uid(),
  marked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT guild3_absence_reason_check CHECK (char_length(btrim(reason)) BETWEEN 2 AND 300)
);
ALTER TABLE public.guild3_mission_absence_marks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS guild3_absence_teacher_select ON public.guild3_mission_absence_marks;
CREATE POLICY guild3_absence_teacher_select ON public.guild3_mission_absence_marks
  FOR SELECT USING (public.is_teacher_or_admin() AND classroom_id = public.current_classroom_id());
REVOKE ALL ON public.guild3_mission_absence_marks FROM anon;
GRANT SELECT ON public.guild3_mission_absence_marks TO authenticated;

CREATE OR REPLACE FUNCTION public.teacher_set_guild3_participant_absence(p_participant_id bigint, p_is_absent boolean, p_reason text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_classroom_id integer;
  v_participant public.guild3_mission_participants%ROWTYPE;
  v_year_month text;
BEGIN
  PERFORM public.ensure_teacher_role();
  v_classroom_id := public.current_classroom_id();
  SELECT * INTO v_participant FROM public.guild3_mission_participants WHERE id = p_participant_id;
  IF NOT FOUND OR v_participant.classroom_id IS DISTINCT FROM v_classroom_id THEN
    RAISE EXCEPTION '[G3 ABS] mission participant was not found in this classroom.' USING ERRCODE = 'P0344';
  END IF;
  SELECT contribution_year_month INTO v_year_month FROM public.guild3_missions WHERE id = v_participant.mission_id;

  IF coalesce(p_is_absent, false) THEN
    IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 2 AND 300 THEN
      RAISE EXCEPTION '[G3 ABS] absence reason must be 2 to 300 characters.' USING ERRCODE = 'P0357';
    END IF;
    INSERT INTO public.guild3_mission_absence_marks (participant_id, classroom_id, reason)
    VALUES (p_participant_id, v_classroom_id, btrim(p_reason))
    ON CONFLICT (participant_id) DO UPDATE SET reason = EXCLUDED.reason, marked_by_user_id = auth.uid(), marked_at = now();
  ELSE
    DELETE FROM public.guild3_mission_absence_marks WHERE participant_id = p_participant_id;
  END IF;

  RETURN jsonb_build_object('participant_id', p_participant_id, 'is_absent', coalesce(p_is_absent, false),
    'guild2_draft_refresh', public.guild2_refresh_monthly_scores(v_classroom_id, v_year_month));
END;
$function$;
REVOKE ALL ON FUNCTION public.teacher_set_guild3_participant_absence(bigint, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_set_guild3_participant_absence(bigint, boolean, text) TO authenticated;

-- 7. 길드 미션 GS에 등급 반영 (2026-11 기여월부터) ---------------------------------------
--   클리어 시: 배점 × (기본 60% + 길드원 평균 등급 × 40%)
--   등급 환산: S 1.00 / A 0.75 / B 0.50 / C 0.25 / F 0
--   불참 표시된 F는 평균에서 제외. 실패(FAILED)는 기존처럼 0점.
--   2026-10 이전 기여월은 기존 공식(클리어 = 배점 100%) 그대로 유지.
CREATE OR REPLACE FUNCTION public.guild3_official_mission_gs_rollup(p_classroom_id integer, p_season_id integer, p_year_month text)
 RETURNS TABLE(mission_instance_id bigint, guild_id integer, mission_id bigint, mission_weight numeric, mission_gs_points numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH valid_missions AS (
    SELECT mission.id,
           mission.weight,
           mission.lifecycle_state,
           sum(mission.weight) OVER () AS monthly_weight_sum
    FROM public.guild3_missions mission
    WHERE mission.classroom_id = p_classroom_id
      AND mission.season_id = p_season_id
      AND mission.contribution_year_month = p_year_month
      AND mission.lifecycle_state NOT IN ('CANCELLED', 'VOIDED')
  ), latest_grade AS (
    SELECT DISTINCT ON (grade.participant_id) grade.participant_id, grade.grade
    FROM public.guild3_mission_grade_events grade
    JOIN public.guild3_mission_participants participant ON participant.id = grade.participant_id
    JOIN valid_missions mission ON mission.id = participant.mission_id
    ORDER BY grade.participant_id, grade.id DESC
  ), instance_grade AS (
    SELECT participant.mission_instance_id,
           avg(CASE coalesce(latest_grade.grade, 'F')
                 WHEN 'S' THEN 1.00 WHEN 'A' THEN 0.75 WHEN 'B' THEN 0.50 WHEN 'C' THEN 0.25 ELSE 0 END)::numeric AS avg_grade
    FROM public.guild3_mission_participants participant
    JOIN valid_missions mission ON mission.id = participant.mission_id
    LEFT JOIN latest_grade ON latest_grade.participant_id = participant.id
    WHERE NOT (
      coalesce(latest_grade.grade, 'F') = 'F'
      AND EXISTS (SELECT 1 FROM public.guild3_mission_absence_marks absence WHERE absence.participant_id = participant.id)
    )
    GROUP BY participant.mission_instance_id
  )
  SELECT instance.id AS mission_instance_id,
         instance.guild_id,
         mission.id AS mission_id,
         mission.weight AS mission_weight,
         CASE WHEN instance.current_guild_result = 'CLEARED'
              THEN (5000::numeric * mission.weight / nullif(mission.monthly_weight_sum, 0))
                   * CASE WHEN p_year_month >= '2026-11'
                          THEN 0.60 + 0.40 * coalesce(instance_grade.avg_grade, 0)
                          ELSE 1 END
              ELSE 0::numeric
          END::numeric(18,8) AS mission_gs_points
  FROM valid_missions mission
  JOIN public.guild3_mission_instances instance ON instance.mission_id = mission.id
  LEFT JOIN instance_grade ON instance_grade.mission_instance_id = instance.id
  WHERE mission.lifecycle_state = 'FINALIZED';
$function$;

COMMIT;
NOTIFY pgrst, 'reload schema';
