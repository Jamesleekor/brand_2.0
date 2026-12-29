-- RAID_HYDRA_V1_1_20261229 + INSCRIPTION_DROP_20261229
-- 1) 히드라: 특수패턴·그로기·광폭화 변신과 브레스가 서로 겹치지 않게 한다 (히드라 레이드에만 적용)
-- 2) 주문 각인: 입력을 시작하지도 못하고 접속이 끊긴 각인자는 성공 판정에서 뺀다 (모든 레이드)
-- 3) 주문 각인: 선발 직후 글자를 미리 내려보내, 화면이 서버 응답을 못 받아도 제시간에 입력을 시작한다

ALTER TABLE public.raid_inscription_entries
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS dropped_at timestamptz;

-- 브레스를 미뤄야 하는 때인가
CREATE OR REPLACE FUNCTION public.raid_hydra_breath_hold(p_raid_id bigint)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE((SELECT cs.active_pattern_run_id IS NOT NULL OR COALESCE(cs.groggy_until > clock_timestamp(), false)
                     FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id), false)
      OR EXISTS (SELECT 1 FROM public.raid_pattern_runs pr JOIN public.raid_patterns p ON p.id = pr.pattern_id
                  WHERE pr.raid_id = p_raid_id AND p.pattern_type = 'ENRAGE' AND pr.started_at > clock_timestamp() - interval '7500 milliseconds');
$function$;

-- 새 특수패턴을 아직 시작하면 안 되는 이유. 시작해도 되면 NULL
CREATE OR REPLACE FUNCTION public.raid_hydra_pattern_gate(p_raid_id bigint)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_now timestamptz := clock_timestamp(); v_meta jsonb; v_cs public.raid_combat_states%ROWTYPE; v_b jsonb; v_last jsonb;
BEGIN
  SELECT r.metadata INTO v_meta FROM public.raids r WHERE r.id = p_raid_id;
  IF NOT COALESCE((public.raid_hydra_config(v_meta)->>'enabled')::boolean, false) THEN RETURN NULL; END IF;
  SELECT * INTO v_cs FROM public.raid_combat_states WHERE raid_id = p_raid_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_cs.groggy_until > v_now THEN RETURN 'GROGGY'; END IF;
  IF EXISTS (SELECT 1 FROM public.raid_pattern_runs pr JOIN public.raid_patterns p ON p.id = pr.pattern_id
              WHERE pr.raid_id = p_raid_id
                AND pr.resolved_at > v_now - CASE WHEN p.pattern_type = 'ENRAGE' THEN interval '7500 milliseconds' ELSE interval '6 seconds' END)
    THEN RETURN 'PATTERN_GAP'; END IF;
  v_b := v_cs.metadata->'hydra_breath';
  IF (v_b#>>'{plan,0,telegraph_at}')::timestamptz <= v_now + interval '1 second' THEN RETURN 'BREATH_TELEGRAPH'; END IF;
  v_last := v_b->'last';
  IF COALESCE((v_last->>'hit_count')::integer, 0) > 0
     AND (v_last->>'fired_at')::timestamptz + make_interval(secs => (v_last->>'afflict_seconds')::double precision) > v_now
    THEN RETURN 'BREATH_AFFLICT'; END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'raid_hydra_pattern_gate(%) failed: %', p_raid_id, SQLERRM;
  RETURN NULL;
END;
$function$;

-- 각인 중 이 학생이 접속해 있다는 표시
CREATE OR REPLACE FUNCTION public.raid_inscription_touch(p_raid_id bigint, p_student_id integer)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.raid_inscription_entries e SET last_seen_at = clock_timestamp()
    FROM public.raid_inscription_sessions s, public.raid_participants p
   WHERE s.raid_id = p_raid_id AND s.phase IN ('VOLUNTEERING','SELECTED','PLAYING')
     AND p.raid_id = p_raid_id AND p.student_id = p_student_id
     AND e.session_id = s.id AND e.participant_id = p.id;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'raid_inscription_touch(%) failed: %', p_raid_id, SQLERRM;
END;
$function$;

-- 한 글자도 치지 못한 채 10초 넘게 신호가 없는 각인자를 '연결 끊김'으로 표시 (입력 시작 6초 뒤부터)
CREATE OR REPLACE FUNCTION public.raid_inscription_mark_dropped(p_session_id bigint)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  UPDATE public.raid_inscription_entries e SET dropped_at = clock_timestamp()
    FROM public.raid_inscription_sessions s
   WHERE s.id = p_session_id AND e.session_id = s.id AND s.phase = 'PLAYING'
     AND clock_timestamp() >= s.play_starts_at + interval '6 seconds'
     AND e.slot IS NOT NULL AND e.completed_at IS NULL AND e.dropped_at IS NULL
     AND e.typed_count = 0 AND e.mistakes = 0 AND e.attempt_index = 0
     AND COALESCE(e.last_seen_at, e.volunteered_at) < clock_timestamp() - interval '10 seconds';
$function$;

REVOKE ALL ON FUNCTION public.raid_hydra_breath_hold(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_hydra_pattern_gate(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_inscription_touch(bigint, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raid_inscription_mark_dropped(bigint) FROM PUBLIC, anon, authenticated;

-- 기존 함수에 필요한 줄만 끼워 넣는다. 위치를 정확히 한 곳 찾지 못하면 전체를 취소한다.
DO $patch$
DECLARE v_edits text[][] := ARRAY[
  ARRAY['raid_advance_patterns(bigint)', 'HYDRA_V1_1:gate',
    $a$  v_elapsed:=GREATEST(0::numeric,EXTRACT(EPOCH FROM (v_now-COALESCE(v_raid.starts_at,v_now))));$a$,
    $b$  /*HYDRA_V1_1:gate*/ IF public.raid_hydra_pattern_gate(p_raid_id) IS NOT NULL THEN RETURN jsonb_build_object('raid_id',p_raid_id,'changed',v_changed,'event',v_event,'reason','HYDRA_GATE','server_now',v_now); END IF;
  v_elapsed:=GREATEST(0::numeric,EXTRACT(EPOCH FROM (v_now-COALESCE(v_raid.starts_at,v_now))));$b$],
  ARRAY['raid_hydra_breath_tick(bigint)', 'HYDRA_V1_1:hold',
    $a$  IF jsonb_array_length(v_plan) = 0 THEN
    IF v_seq = 0 AND$a$,
    $b$  /*HYDRA_V1_1:hold*/
  IF jsonb_array_length(v_plan) > 0 AND (v_plan#>>'{0,telegraph_at}')::timestamptz > v_now
     AND (v_plan#>>'{0,telegraph_at}')::timestamptz < v_now + interval '5 seconds' AND public.raid_hydra_breath_hold(p_raid_id) THEN
    v_plan := public.raid_hydra_shift_plan(v_plan, 4);
  END IF;
  IF jsonb_array_length(v_plan) = 0 THEN
    IF v_seq = 0 AND$b$],
  ARRAY['raid_combat_tick(bigint)', 'INSCRIPTION_DROP:touch',
    $a$  -- V1.5 concurrency guard: at most one heavy combat tick per Raid at a time.$a$,
    $b$  /*INSCRIPTION_DROP:touch*/ PERFORM public.raid_inscription_touch(p_raid_id, v_student_id);
  -- V1.5 concurrency guard: at most one heavy combat tick per Raid at a time.$b$],
  ARRAY['student_report_raid_inscription_progress(bigint,integer,integer)', 'INSCRIPTION_DROP:report',
    $a$  UPDATE public.raid_inscription_entries e
     SET mistakes$a$,
    $b$  /*INSCRIPTION_DROP:report*/ PERFORM public.raid_inscription_touch(p_raid_id, v_student);
  UPDATE public.raid_inscription_entries e
     SET mistakes$b$],
  ARRAY['raid_inscription_advance(bigint)', 'INSCRIPTION_DROP:advance',
    $a$      SELECT count(*) FILTER (WHERE slot IS NOT NULL), count(*) FILTER (WHERE slot IS NOT NULL AND completed_at IS NOT NULL)
        INTO v_total, v_done FROM public.raid_inscription_entries WHERE session_id = v_s.id;
      IF v_total > 0 AND v_done >= v_total THEN
        PERFORM public.raid_inscription_resolve(v_s.id, 'SUCCESS', 'ALL_COMPLETED');$a$,
    $b$      /*INSCRIPTION_DROP:advance*/ PERFORM public.raid_inscription_mark_dropped(v_s.id);
      SELECT count(*) FILTER (WHERE slot IS NOT NULL), count(*) FILTER (WHERE slot IS NOT NULL AND completed_at IS NOT NULL)
        INTO v_total, v_done FROM public.raid_inscription_entries WHERE session_id = v_s.id;
      IF v_total > 0 AND v_done >= v_total THEN
        PERFORM public.raid_inscription_resolve(v_s.id, 'SUCCESS', 'ALL_COMPLETED');
      ELSIF v_done > 0 AND v_done * 2 >= v_total AND NOT EXISTS (
              SELECT 1 FROM public.raid_inscription_entries e
               WHERE e.session_id = v_s.id AND e.slot IS NOT NULL AND e.completed_at IS NULL AND e.dropped_at IS NULL) THEN
        PERFORM public.raid_inscription_resolve(v_s.id, 'SUCCESS', 'DISCONNECT_EXEMPTED');$b$],
  ARRAY['raid_inscription_public_state(bigint,bigint)', 'INSCRIPTION_DROP:state',
    $a$             'corrupted', e.corrupted) ORDER BY e.slot)$a$,
    $b$             'dropped', e.dropped_at IS NOT NULL AND e.completed_at IS NULL /*INSCRIPTION_DROP:state*/,
             'corrupted', e.corrupted) ORDER BY e.slot)$b$],
  ARRAY['raid_inscription_public_state(bigint,bigint)', 'INSCRIPTION_EARLY:sequences',
    $a$v_e.slot IS NOT NULL AND v_s.phase = 'PLAYING' AND v_e.completed_at IS NULL$a$,
    $b$v_e.slot IS NOT NULL AND v_s.phase IN ('SELECTED','PLAYING') /*INSCRIPTION_EARLY:sequences*/ AND v_e.completed_at IS NULL$b$]
  ];
  v_i integer; v_def text; v_n integer;
BEGIN
  FOR v_i IN 1..array_length(v_edits, 1) LOOP
    v_def := pg_get_functiondef(('public.' || v_edits[v_i][1])::regprocedure);
    CONTINUE WHEN position(v_edits[v_i][2] IN v_def) > 0;
    v_n := (length(v_def) - length(replace(v_def, v_edits[v_i][3], ''))) / length(v_edits[v_i][3]);
    IF v_n <> 1 THEN RAISE EXCEPTION '% / % 위치를 %곳 찾음', v_edits[v_i][1], v_edits[v_i][2], v_n; END IF;
    EXECUTE replace(v_def, v_edits[v_i][3], v_edits[v_i][4]);
  END LOOP;
END;
$patch$;
