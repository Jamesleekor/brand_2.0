-- B.R.A.N.D 2.0 — 특별 보스 예고(스텝별 활성화) (2026-12-07)
-- * 학급마다 예고 이벤트(예: 엘리제아)를 만들고, Step 1~N을 교사가 원하는 때에 버튼으로 활성화한다.
-- * 스텝 종류(kind)
--     AMBIENT : 홈 화면 장미 꽃잎 + 레이드관문 닫힌 장미(이벤트가 끝날 때까지 유지)
--     CARD    : 학생 화면에 예고 카드가 한 번 뜬다(revisitable이면 레이드 관문에서 다시 볼 수 있음)
--     MAIL    : 학급 학생 전원에게 우편(본문의 {name}은 학생 이름으로 바뀜). 한 번만 보낼 수 있음
--     MOMENT  : 활성화한 순간 중계 화면(이미지+음성+자막)과 학생 화면(이미지+글)에 동시에 한 번 나온다. 다시 볼 수 없음
--     GATE    : 레이드관문 장미가 피어난다(결전의 날)
-- * 내용(config)은 교사 화면에서 만들고 고칠 수 있다. 이 SQL은 표와 함수만 만든다.
-- 여러 번 실행해도 안전하다.

-- 1) 표
CREATE TABLE IF NOT EXISTS public.raid_teaser_events (
  id bigserial PRIMARY KEY,
  classroom_id integer NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  title text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  step_states jsonb NOT NULL DEFAULT '{}'::jsonb,
  current_step smallint NOT NULL DEFAULT 0,
  ended_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT raid_teaser_events_key_check CHECK (event_key ~ '^[A-Z0-9_]{2,40}$'),
  CONSTRAINT raid_teaser_events_title_check CHECK (char_length(btrim(title)) BETWEEN 1 AND 60),
  CONSTRAINT raid_teaser_events_config_check CHECK (jsonb_typeof(config) = 'object'),
  CONSTRAINT raid_teaser_events_unique UNIQUE (classroom_id, event_key)
);
ALTER TABLE public.raid_teaser_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.raid_teaser_events FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.raid_teaser_events_id_seq FROM anon, authenticated;

-- 2) 내부 도우미: 스텝 하나의 설정
CREATE OR REPLACE FUNCTION public.raid_teaser_step_config(p_config jsonb, p_step integer)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $fn$
  SELECT s FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_config->'steps') = 'array' THEN p_config->'steps' ELSE '[]'::jsonb END) s
   WHERE jsonb_typeof(s) = 'object' AND (s->>'no') ~ '^[0-9]{1,2}$' AND (s->>'no')::integer = p_step
   LIMIT 1;
$fn$;
REVOKE ALL ON FUNCTION public.raid_teaser_step_config(jsonb, integer) FROM PUBLIC, anon;

-- 3) 교사: 목록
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
    'events', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', e.id, 'event_key', e.event_key, 'title', e.title, 'config', e.config,
        'step_states', e.step_states, 'current_step', e.current_step, 'ended_at', e.ended_at,
        'created_at', e.created_at, 'updated_at', e.updated_at) ORDER BY e.created_at DESC)
      FROM public.raid_teaser_events e WHERE e.classroom_id = p_classroom_id), '[]'::jsonb));
END;
$fn$;

-- 4) 교사: 만들기 · 내용 저장(활성화 기록은 건드리지 않는다)
CREATE OR REPLACE FUNCTION public.teacher_save_raid_teaser(p_classroom_id integer, p_event_key text, p_title text, p_config jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_key text := upper(btrim(COALESCE(p_event_key, ''))); v_title text := btrim(COALESCE(p_title, ''));
BEGIN
  PERFORM public.raid_teacher_require_classroom(p_classroom_id);
  IF v_key !~ '^[A-Z0-9_]{2,40}$' THEN RAISE EXCEPTION '예고 이름(영문 키)이 올바르지 않습니다' USING ERRCODE = 'P0213'; END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION '예고 제목은 1~60자로 정해 주세요' USING ERRCODE = 'P0213'; END IF;
  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' OR jsonb_typeof(p_config->'steps') <> 'array' THEN
    RAISE EXCEPTION '예고 내용 형식이 올바르지 않습니다' USING ERRCODE = 'P0213';
  END IF;
  IF jsonb_array_length(p_config->'steps') > 12 OR octet_length(p_config::text) > 60000 THEN
    RAISE EXCEPTION '예고 스텝은 12개, 내용은 60KB까지 저장할 수 있습니다' USING ERRCODE = 'P0213';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_config->'steps') s
              WHERE jsonb_typeof(s) <> 'object' OR COALESCE(s->>'no', '') !~ '^[0-9]{1,2}$'
                 OR COALESCE(s->>'kind', '') NOT IN ('AMBIENT','CARD','MAIL','MOMENT','GATE')) THEN
    RAISE EXCEPTION '스텝마다 번호(no)와 종류(kind)가 필요합니다' USING ERRCODE = 'P0213';
  END IF;
  INSERT INTO public.raid_teaser_events(classroom_id, event_key, title, config, created_by)
  VALUES (p_classroom_id, v_key, v_title, p_config, auth.uid())
  ON CONFLICT (classroom_id, event_key) DO UPDATE SET title = excluded.title, config = excluded.config, updated_at = now();
  RETURN public.teacher_get_raid_teasers(p_classroom_id);
END;
$fn$;

-- 5) 교사: 스텝 활성화
--    MAIL은 한 번만(p_force = true면 다시 보냄). 나머지는 다시 누르면 활성화 시각만 새로 바뀐다(MOMENT는 다시 재생됨).
CREATE OR REPLACE FUNCTION public.teacher_activate_raid_teaser_step(p_event_id bigint, p_step integer, p_force boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_e public.raid_teaser_events%ROWTYPE; v_step jsonb; v_kind text; v_prev jsonb; v_now timestamptz := clock_timestamp();
        v_sender text; v_title text; v_body text; v_sent integer := 0; v_dispatch varchar(96); v_st record;
BEGIN
  SELECT * INTO v_e FROM public.raid_teaser_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '예고를 찾을 수 없습니다' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_e.classroom_id);
  IF v_e.ended_at IS NOT NULL THEN RAISE EXCEPTION '끝난 예고입니다. 다시 열고 활성화해 주세요' USING ERRCODE = 'P0215'; END IF;
  v_step := public.raid_teaser_step_config(v_e.config, p_step);
  IF v_step IS NULL THEN RAISE EXCEPTION 'Step %이 없습니다', p_step USING ERRCODE = 'P0213'; END IF;
  v_kind := v_step->>'kind';
  v_prev := v_e.step_states->(p_step::text);

  IF v_kind = 'MAIL' THEN
    IF v_prev IS NOT NULL AND NOT COALESCE(p_force, false) THEN
      RAISE EXCEPTION '이 우편은 이미 보냈습니다 (%)', to_char((v_prev->>'activated_at')::timestamptz AT TIME ZONE 'Asia/Seoul', 'MM/DD HH24:MI') USING ERRCODE = 'P0215';
    END IF;
    v_sender := btrim(COALESCE(v_step#>>'{mail,sender_name}', ''));
    v_title := btrim(COALESCE(v_step#>>'{mail,title}', ''));
    v_body := btrim(COALESCE(v_step#>>'{mail,body}', ''));
    IF char_length(v_sender) NOT BETWEEN 1 AND 60 OR char_length(v_title) NOT BETWEEN 1 AND 200 OR char_length(v_body) NOT BETWEEN 1 AND 4900 THEN
      RAISE EXCEPTION '우편의 보내는 이(1~60자)·제목(1~200자)·내용(1~4900자)을 확인해 주세요' USING ERRCODE = 'P0213';
    END IF;
    v_dispatch := 'TEASER_' || v_e.id || '_' || p_step || '_' || extract(epoch from v_now)::bigint;
    FOR v_st IN SELECT s.id, s.name FROM public.students s
                 WHERE s.classroom_id = v_e.classroom_id AND s.transferred_at IS NULL
                   AND s.role IN ('STUDENT','STUDENT_LEADER','GUARD')
                 ORDER BY s.id LOOP
      INSERT INTO public.mail_messages(message_uid, dispatch_uid, classroom_id, recipient_id, sender_type, sender_user_id,
                                       sender_name, title, body, message_type)
      VALUES ('TEASER_' || v_e.id || '_' || p_step || '_' || v_st.id || '_' || substr(md5(random()::text), 1, 6),
              v_dispatch, v_e.classroom_id, v_st.id, 'TEACHER', auth.uid(),
              v_sender, replace(v_title, '{name}', COALESCE(v_st.name, '')), replace(v_body, '{name}', COALESCE(v_st.name, '')),
              'TEACHER_MESSAGE');
      v_sent := v_sent + 1;
    END LOOP;
  END IF;

  UPDATE public.raid_teaser_events
     SET step_states = step_states || jsonb_build_object(p_step::text, jsonb_build_object(
           'activated_at', v_now,
           'count', COALESCE((v_prev->>'count')::integer, 0) + 1,
           'mail_sent', CASE WHEN v_kind = 'MAIL' THEN v_sent ELSE (v_prev->>'mail_sent')::integer END)),
         current_step = GREATEST(current_step, p_step),
         updated_at = now()
   WHERE id = v_e.id;
  RETURN public.teacher_get_raid_teasers(v_e.classroom_id) || jsonb_build_object('activated_step', p_step, 'mail_sent', v_sent);
END;
$fn$;

-- 6) 교사: 예고 끝내기 / 다시 열기 (끝내면 학생 화면의 꽃잎·장미·카드가 사라진다)
CREATE OR REPLACE FUNCTION public.teacher_set_raid_teaser_ended(p_event_id bigint, p_ended boolean)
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
  UPDATE public.raid_teaser_events SET ended_at = CASE WHEN p_ended THEN now() ELSE NULL END, updated_at = now() WHERE id = p_event_id;
  RETURN public.teacher_get_raid_teasers(v_classroom);
END;
$fn$;

-- 7) 교사: 활성화 기록 되돌리기(우편은 회수되지 않음 — 우편함 관리에서 회수)
CREATE OR REPLACE FUNCTION public.teacher_reset_raid_teaser_step(p_event_id bigint, p_step integer)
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
  UPDATE public.raid_teaser_events
     SET step_states = step_states - p_step::text,
         current_step = COALESCE((SELECT max(k::integer) FROM jsonb_object_keys(step_states - p_step::text) k WHERE k ~ '^[0-9]+$'), 0),
         updated_at = now()
   WHERE id = v_e.id;
  RETURN public.teacher_get_raid_teasers(v_e.classroom_id);
END;
$fn$;

-- 8) 중계 화면: 최근 3분 안에 활성화된 MOMENT (레이드 → 학급)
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
           'event_id', e.id, 'step', k.key::integer,
           'activated_at', k.value->>'activated_at',
           'moment', public.raid_teaser_step_config(e.config, k.key::integer)->'moment')
    INTO v_out
    FROM public.raid_teaser_events e
    CROSS JOIN LATERAL jsonb_each(e.step_states) k
   WHERE e.classroom_id = v_classroom AND e.ended_at IS NULL AND k.key ~ '^[0-9]+$'
     AND public.raid_teaser_step_config(e.config, k.key::integer)->>'kind' = 'MOMENT'
     AND (k.value->>'activated_at')::timestamptz > now() - interval '3 minutes'
   ORDER BY (k.value->>'activated_at')::timestamptz DESC
   LIMIT 1;
  RETURN jsonb_build_object('server_now', clock_timestamp(), 'moment', v_out);
END;
$fn$;

-- 9) 학생: 지금 보여 줄 예고 상태
CREATE OR REPLACE FUNCTION public.student_get_raid_teaser_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE v_student integer; v_classroom integer; v_e public.raid_teaser_events%ROWTYPE;
BEGIN
  v_student := public.current_student_id();
  IF v_student IS NULL THEN RETURN jsonb_build_object('active', false); END IF;
  SELECT classroom_id INTO v_classroom FROM public.students WHERE id = v_student;
  SELECT * INTO v_e FROM public.raid_teaser_events
   WHERE classroom_id = v_classroom AND ended_at IS NULL AND step_states <> '{}'::jsonb
   ORDER BY updated_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('active', false, 'server_now', clock_timestamp()); END IF;
  RETURN jsonb_build_object(
    'active', true,
    'server_now', clock_timestamp(),
    'event_id', v_e.id,
    'event_key', v_e.event_key,
    'current_step', v_e.current_step,
    'petals', EXISTS (SELECT 1 FROM jsonb_object_keys(v_e.step_states) k
                       WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' IN ('AMBIENT','GATE')),
    'rose', CASE
      WHEN EXISTS (SELECT 1 FROM jsonb_object_keys(v_e.step_states) k
                    WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' = 'GATE') THEN 'OPEN'
      WHEN EXISTS (SELECT 1 FROM jsonb_object_keys(v_e.step_states) k
                    WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' = 'AMBIENT') THEN 'CLOSED'
      ELSE NULL END,
    'gate_label', (SELECT public.raid_teaser_step_config(v_e.config, k::integer)->>'gate_label'
                     FROM jsonb_object_keys(v_e.step_states) k
                    WHERE k ~ '^[0-9]+$' AND public.raid_teaser_step_config(v_e.config, k::integer)->>'kind' IN ('AMBIENT','GATE')
                    ORDER BY k::integer DESC LIMIT 1),
    'cards', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'step', k.key::integer, 'activated_at', k.value->>'activated_at',
                 'revisitable', COALESCE((c.cfg->>'revisitable')::boolean, false),
                 'card', c.cfg->'card') ORDER BY k.key::integer)
               FROM jsonb_each(v_e.step_states) k
               CROSS JOIN LATERAL (SELECT public.raid_teaser_step_config(v_e.config, k.key::integer) AS cfg) c
              WHERE k.key ~ '^[0-9]+$' AND c.cfg->>'kind' = 'CARD'), '[]'::jsonb),
    'moment', (SELECT jsonb_build_object(
                 'step', k.key::integer, 'activated_at', k.value->>'activated_at',
                 'image_url', c.cfg#>>'{moment,image_url}', 'text', c.cfg#>>'{moment,text}', 'kicker', c.cfg#>>'{moment,kicker}')
               FROM jsonb_each(v_e.step_states) k
               CROSS JOIN LATERAL (SELECT public.raid_teaser_step_config(v_e.config, k.key::integer) AS cfg) c
              WHERE k.key ~ '^[0-9]+$' AND c.cfg->>'kind' = 'MOMENT'
                AND (k.value->>'activated_at')::timestamptz > now() - interval '10 minutes'
              ORDER BY (k.value->>'activated_at')::timestamptz DESC LIMIT 1));
END;
$fn$;

-- 10) 권한
REVOKE ALL ON FUNCTION public.teacher_get_raid_teasers(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_save_raid_teaser(integer, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_activate_raid_teaser_step(bigint, integer, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_set_raid_teaser_ended(bigint, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_reset_raid_teaser_step(bigint, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.teacher_get_raid_teaser_moment(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_get_raid_teaser_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_get_raid_teasers(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_save_raid_teaser(integer, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_activate_raid_teaser_step(bigint, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_set_raid_teaser_ended(bigint, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_reset_raid_teaser_step(bigint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_get_raid_teaser_moment(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_get_raid_teaser_state() TO authenticated;

SELECT 'raid_teaser_events_20261207' AS applied;
