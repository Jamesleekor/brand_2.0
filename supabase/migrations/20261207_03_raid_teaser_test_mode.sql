-- B.R.A.N.D 2.0 — 특별 보스 예고: 테스트 모드 (2026-12-07)
-- * 테스트로 활성화한 스텝은 테스트 계정(students.is_test_account = true)에게만 보인다. 우편도 테스트 계정에게만 간다.
-- * 실제 활성화 기록(step_states)과 따로 저장한다(test_step_states). 테스트 기록은 한 번에 지울 수 있다.
-- * 중계 화면 MOMENT는 테스트 활성화도 재생한다(교사만 보는 화면이라 리허설용).
-- 여러 번 실행해도 안전하다. 기존 함수는 지우지 않고, 테스트 인자가 있는 _v2 함수를 새로 만든다(화면은 _v2를 씀).

ALTER TABLE public.raid_teaser_events ADD COLUMN IF NOT EXISTS test_step_states jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 1) 교사: 목록(테스트 기록·테스트 계정 수 추가)
CREATE OR REPLACE FUNCTION public.teacher_get_raid_teasers(p_classroom_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
BEGIN
  PERFORM public.raid_teacher_require_classroom(p_classroom_id);
  RETURN jsonb_build_object(
    'classroom_id', p_classroom_id,
    'student_count', (SELECT count(*) FROM public.students s
                       WHERE s.classroom_id = p_classroom_id AND s.transferred_at IS NULL
                         AND s.role IN ('STUDENT','STUDENT_LEADER','GUARD')),
    'test_student_count', (SELECT count(*) FROM public.students s
                       WHERE s.classroom_id = p_classroom_id AND s.transferred_at IS NULL
                         AND s.role IN ('STUDENT','STUDENT_LEADER','GUARD') AND COALESCE(s.is_test_account, false)),
    'events', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', e.id, 'event_key', e.event_key, 'title', e.title, 'config', e.config,
        'step_states', e.step_states, 'test_step_states', e.test_step_states,
        'current_step', e.current_step, 'ended_at', e.ended_at,
        'created_at', e.created_at, 'updated_at', e.updated_at) ORDER BY e.created_at DESC)
      FROM public.raid_teaser_events e WHERE e.classroom_id = p_classroom_id), '[]'::jsonb));
END;
$fn$;

-- 2) 교사: 스텝 활성화(p_test = true면 테스트 계정에게만)
CREATE OR REPLACE FUNCTION public.teacher_activate_raid_teaser_step_v2(p_event_id bigint, p_step integer, p_force boolean, p_test boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_e public.raid_teaser_events%ROWTYPE; v_step jsonb; v_kind text; v_prev jsonb; v_now timestamptz := clock_timestamp();
        v_sender text; v_title text; v_body text; v_sent integer := 0; v_dispatch varchar(96); v_st record; v_test boolean := COALESCE(p_test, false);
        v_entry jsonb;
BEGIN
  SELECT * INTO v_e FROM public.raid_teaser_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '예고를 찾을 수 없습니다' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_e.classroom_id);
  IF v_e.ended_at IS NOT NULL THEN RAISE EXCEPTION '끝난 예고입니다. 다시 열고 활성화해 주세요' USING ERRCODE = 'P0215'; END IF;
  v_step := public.raid_teaser_step_config(v_e.config, p_step);
  IF v_step IS NULL THEN RAISE EXCEPTION 'Step %이 없습니다', p_step USING ERRCODE = 'P0213'; END IF;
  v_kind := v_step->>'kind';
  v_prev := CASE WHEN v_test THEN v_e.test_step_states ELSE v_e.step_states END -> (p_step::text);

  IF v_kind = 'MAIL' THEN
    IF NOT v_test AND v_prev IS NOT NULL AND NOT COALESCE(p_force, false) THEN
      RAISE EXCEPTION '이 우편은 이미 보냈습니다 (%)', to_char((v_prev->>'activated_at')::timestamptz AT TIME ZONE 'Asia/Seoul', 'MM/DD HH24:MI') USING ERRCODE = 'P0215';
    END IF;
    v_sender := btrim(COALESCE(v_step#>>'{mail,sender_name}', ''));
    v_title := btrim(COALESCE(v_step#>>'{mail,title}', ''));
    v_body := btrim(COALESCE(v_step#>>'{mail,body}', ''));
    IF char_length(v_sender) NOT BETWEEN 1 AND 60 OR char_length(v_title) NOT BETWEEN 1 AND 200 OR char_length(v_body) NOT BETWEEN 1 AND 4900 THEN
      RAISE EXCEPTION '우편의 보내는 이(1~60자)·제목(1~200자)·내용(1~4900자)을 확인해 주세요' USING ERRCODE = 'P0213';
    END IF;
    v_dispatch := CASE WHEN v_test THEN 'TEASERTEST_' ELSE 'TEASER_' END || v_e.id || '_' || p_step || '_' || extract(epoch from v_now)::bigint;
    FOR v_st IN SELECT s.id, s.name FROM public.students s
                 WHERE s.classroom_id = v_e.classroom_id AND s.transferred_at IS NULL
                   AND s.role IN ('STUDENT','STUDENT_LEADER','GUARD')
                   AND (NOT v_test OR COALESCE(s.is_test_account, false))
                 ORDER BY s.id LOOP
      INSERT INTO public.mail_messages(message_uid, dispatch_uid, classroom_id, recipient_id, sender_type, sender_user_id,
                                       sender_name, title, body, message_type)
      VALUES (CASE WHEN v_test THEN 'TEASERTEST_' ELSE 'TEASER_' END || v_e.id || '_' || p_step || '_' || v_st.id || '_' || substr(md5(random()::text), 1, 6),
              v_dispatch, v_e.classroom_id, v_st.id, 'TEACHER', auth.uid(),
              v_sender, replace(v_title, '{name}', COALESCE(v_st.name, '')), replace(v_body, '{name}', COALESCE(v_st.name, '')),
              'TEACHER_MESSAGE');
      v_sent := v_sent + 1;
    END LOOP;
    IF v_test AND v_sent = 0 THEN
      RAISE EXCEPTION '이 학급에 테스트 계정이 없어 테스트 우편을 보낼 곳이 없습니다' USING ERRCODE = 'P0215';
    END IF;
  END IF;

  v_entry := jsonb_build_object(p_step::text, jsonb_build_object(
               'activated_at', v_now,
               'count', COALESCE((v_prev->>'count')::integer, 0) + 1,
               'mail_sent', CASE WHEN v_kind = 'MAIL' THEN v_sent ELSE (v_prev->>'mail_sent')::integer END));
  IF v_test THEN
    UPDATE public.raid_teaser_events SET test_step_states = test_step_states || v_entry, updated_at = now() WHERE id = v_e.id;
  ELSE
    UPDATE public.raid_teaser_events
       SET step_states = step_states || v_entry, current_step = GREATEST(current_step, p_step), updated_at = now()
     WHERE id = v_e.id;
  END IF;
  RETURN public.teacher_get_raid_teasers(v_e.classroom_id) || jsonb_build_object('activated_step', p_step, 'mail_sent', v_sent, 'test', v_test);
END;
$fn$;

-- 3) 교사: 활성화 되돌리기(p_test = true면 테스트 기록만)
CREATE OR REPLACE FUNCTION public.teacher_reset_raid_teaser_step_v2(p_event_id bigint, p_step integer, p_test boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_e public.raid_teaser_events%ROWTYPE;
BEGIN
  SELECT * INTO v_e FROM public.raid_teaser_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '예고를 찾을 수 없습니다' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_e.classroom_id);
  IF COALESCE(p_test, false) THEN
    UPDATE public.raid_teaser_events SET test_step_states = test_step_states - p_step::text, updated_at = now() WHERE id = v_e.id;
  ELSE
    UPDATE public.raid_teaser_events
       SET step_states = step_states - p_step::text,
           current_step = COALESCE((SELECT max(k::integer) FROM jsonb_object_keys(step_states - p_step::text) k WHERE k ~ '^[0-9]+$'), 0),
           updated_at = now()
     WHERE id = v_e.id;
  END IF;
  RETURN public.teacher_get_raid_teasers(v_e.classroom_id);
END;
$fn$;

-- 4) 교사: 테스트 기록 모두 지우기
CREATE OR REPLACE FUNCTION public.teacher_clear_raid_teaser_tests(p_event_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_classroom integer;
BEGIN
  SELECT classroom_id INTO v_classroom FROM public.raid_teaser_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '예고를 찾을 수 없습니다' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_classroom);
  UPDATE public.raid_teaser_events SET test_step_states = '{}'::jsonb, updated_at = now() WHERE id = p_event_id;
  RETURN public.teacher_get_raid_teasers(v_classroom);
END;
$fn$;

-- 5) 중계 화면: 실제 + 테스트 MOMENT 중 최근 3분 안의 것
CREATE OR REPLACE FUNCTION public.teacher_get_raid_teaser_moment(p_raid_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_classroom integer; v_out jsonb;
BEGIN
  v_classroom := public.raid_teacher_require_raid(p_raid_id);
  SELECT jsonb_build_object(
           'event_id', e.id, 'step', k.key::integer, 'test', k.test,
           'activated_at', k.value->>'activated_at',
           'moment', public.raid_teaser_step_config(e.config, k.key::integer)->'moment')
    INTO v_out
    FROM public.raid_teaser_events e
    CROSS JOIN LATERAL (
      SELECT j.key, j.value, false AS test FROM jsonb_each(e.step_states) j
      UNION ALL
      SELECT j.key, j.value, true AS test FROM jsonb_each(e.test_step_states) j
    ) k
   WHERE e.classroom_id = v_classroom AND e.ended_at IS NULL AND k.key ~ '^[0-9]+$'
     AND public.raid_teaser_step_config(e.config, k.key::integer)->>'kind' = 'MOMENT'
     AND (k.value->>'activated_at')::timestamptz > now() - interval '3 minutes'
   ORDER BY (k.value->>'activated_at')::timestamptz DESC
   LIMIT 1;
  RETURN jsonb_build_object('server_now', clock_timestamp(), 'moment', v_out);
END;
$fn$;

-- 6) 학생: 테스트 계정은 실제 + 테스트 활성화를 함께 본다
CREATE OR REPLACE FUNCTION public.student_get_raid_teaser_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_student integer; v_classroom integer; v_is_test boolean; v_e public.raid_teaser_events%ROWTYPE; v_states jsonb;
BEGIN
  v_student := public.current_student_id();
  IF v_student IS NULL THEN RETURN jsonb_build_object('active', false); END IF;
  SELECT classroom_id, COALESCE(is_test_account, false) INTO v_classroom, v_is_test FROM public.students WHERE id = v_student;
  SELECT * INTO v_e FROM public.raid_teaser_events
   WHERE classroom_id = v_classroom AND ended_at IS NULL
     AND (step_states <> '{}'::jsonb OR (v_is_test AND test_step_states <> '{}'::jsonb))
   ORDER BY updated_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('active', false, 'server_now', clock_timestamp()); END IF;
  v_states := CASE WHEN v_is_test THEN v_e.step_states || v_e.test_step_states ELSE v_e.step_states END;
  RETURN jsonb_build_object(
    'active', true,
    'server_now', clock_timestamp(),
    'event_id', v_e.id,
    'event_key', v_e.event_key,
    'current_step', COALESCE((SELECT max(k::integer) FROM jsonb_object_keys(v_states) k WHERE k ~ '^[0-9]+$'), 0),
    'test_account', v_is_test,
    'petals', EXISTS (SELECT 1 FROM jsonb_object_keys(v_states) k
                       WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' IN ('AMBIENT','GATE')),
    'rose', CASE
      WHEN EXISTS (SELECT 1 FROM jsonb_object_keys(v_states) k
                    WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' = 'GATE') THEN 'OPEN'
      WHEN EXISTS (SELECT 1 FROM jsonb_object_keys(v_states) k
                    WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' = 'AMBIENT') THEN 'CLOSED'
      ELSE NULL END,
    'gate_label', (SELECT public.raid_teaser_step_config(v_e.config, k::integer)->>'gate_label'
                     FROM jsonb_object_keys(v_states) k
                    WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' IN ('AMBIENT','GATE')
                    ORDER BY k::integer DESC LIMIT 1),
    'cards', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'step', k.key::integer, 'activated_at', k.value->>'activated_at',
                 'revisitable', COALESCE((c.cfg->>'revisitable')::boolean, false),
                 'card', c.cfg->'card') ORDER BY k.key::integer)
               FROM jsonb_each(v_states) k
               CROSS JOIN LATERAL (SELECT public.raid_teaser_step_config(v_e.config, k.key::integer) AS cfg) c
              WHERE k.key ~ '^[0-9]+$' AND c.cfg->>'kind' = 'CARD'), '[]'::jsonb),
    'moment', (SELECT jsonb_build_object(
                 'step', k.key::integer, 'activated_at', k.value->>'activated_at',
                 'image_url', c.cfg#>>'{moment,image_url}', 'text', c.cfg#>>'{moment,text}', 'kicker', c.cfg#>>'{moment,kicker}')
               FROM jsonb_each(v_states) k
               CROSS JOIN LATERAL (SELECT public.raid_teaser_step_config(v_e.config, k.key::integer) AS cfg) c
              WHERE k.key ~ '^[0-9]+$' AND c.cfg->>'kind' = 'MOMENT'
                AND (k.value->>'activated_at')::timestamptz > now() - interval '10 minutes'
              ORDER BY (k.value->>'activated_at')::timestamptz DESC LIMIT 1));
END;
$fn$;

REVOKE ALL ON FUNCTION public.teacher_activate_raid_teaser_step_v2(bigint, integer, boolean, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_reset_raid_teaser_step_v2(bigint, integer, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_clear_raid_teaser_tests(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_activate_raid_teaser_step_v2(bigint, integer, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_reset_raid_teaser_step_v2(bigint, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_clear_raid_teaser_tests(bigint) TO authenticated;
