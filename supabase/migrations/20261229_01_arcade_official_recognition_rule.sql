-- 공인도전 인정 규칙을 "인증 종료 / 월간 강제 확정"에도 똑같이 적용한다. (2026-12-29 담임 확정 규칙)
--   1) 유효한 공인도전 기록이 없음            -> 공식 기록 없음(0점)
--   2) 일반 기록 없음                         -> 공인도전 최고 기록
--   3) 공인도전 최고 > 일반 최고              -> 공인도전 최고 기록
--   4) 공인도전 최고가 일반 최고의 80% 이상   -> 일반 최고 기록
--   5) 80% 미만                               -> 공인도전 최고 기록
-- 80% 기준값은 기존과 같이 세션의 verification_threshold / success_achieved 를 쓴다.
-- 해당 게임의 공인도전이 한 번도 열리지 않았던 기간은 기존 동작(동결 기록 채택)을 유지한다.
-- 운영 함수 본문을 읽어 필요한 줄만 바꾼다. 기준 문구가 정확히 예상 횟수가 아니면 전체 취소된다.
BEGIN;

CREATE FUNCTION pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text, p_times integer)
RETURNS void LANGUAGE plpgsql AS $patch$
DECLARE v_def text := pg_get_functiondef(p_fn); v_found integer;
BEGIN
  v_found := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  IF v_found <> p_times THEN
    RAISE EXCEPTION 'patch anchor mismatch in %: expected %, found % [%]', p_fn, p_times, v_found, left(p_old, 80);
  END IF;
  EXECUTE replace(v_def, p_old, p_new);
END $patch$;

-- 1. 종료 계획(미리보기·강제 확정 공용)
SELECT pg_temp.patch_fn('public.arcade_force_finalize_session_plan(integer,bigint)',
  $a$WHEN coalesce(rg.in_range,false) THEN 'ADOPT_FROZEN_RECORD'$a$,
  $b$WHEN b.run_id IS NOT NULL THEN 'ADOPT_BEST_VERIFICATION'$b$, 1);
SELECT pg_temp.patch_fn('public.arcade_force_finalize_session_plan(integer,bigint)',
  $a$ELSE 'CLOSE_KEEP_FROZEN_RANK'$a$, $b$ELSE 'NO_RECORD'$b$, 1);

-- 2. 게임별 인증 종료
SELECT pg_temp.patch_fn('public.teacher_force_close_arcade_game_verification(bigint,text,text)',
  $a$  v_period_status text;$a$,
  $b$  v_period_status text;
  v_plan record;
  v_no_record_count integer := 0;$b$, 1);
SELECT pg_temp.patch_fn('public.teacher_force_close_arcade_game_verification(bigint,text,text)',
  $a$  -- Preserve every result already officially decided.$a$,
  $b$  -- [2026-12-29] 공인도전 인정 규칙: 미완료 세션도 실제 공인도전 기록으로 판정한다.
  FOR v_plan IN
    SELECT p.* FROM public.arcade_force_finalize_session_plan(v_classroom_id, v_period.id) p
    WHERE p.game_id=v_game_id AND p.plan IN ('FINALIZE_SUCCESS','ADOPT_BEST_VERIFICATION')
    ORDER BY p.session_id
  LOOP
    IF v_plan.plan='FINALIZE_SUCCESS' THEN
      PERFORM public.arcade_finalize_verification_session(v_plan.session_id);
    ELSE
      INSERT INTO public.arcade_verification_official_results(
        classroom_id,period_id,game_id,student_id,session_id,decision_kind,source_run_id,official_score,
        official_duration_ms,stats,achieved_at,ranking_eligible,decided_by_user_id)
      VALUES (v_classroom_id,v_period.id,v_game_id,v_plan.student_id,v_plan.session_id,
        CASE WHEN v_plan.has_provisional THEN 'SESSION_FAILURE_VERIFICATION' ELSE 'SESSION_SUCCESS_VERIFICATION' END,
        v_plan.best_valid_run_id,v_plan.best_valid_score,v_plan.best_valid_duration_ms,v_plan.best_valid_stats,
        v_plan.best_valid_achieved_at,true,auth.uid())
      ON CONFLICT (period_id,game_id,student_id) DO NOTHING;
      UPDATE public.arcade_verification_sessions
      SET status='COMPLETED', result_status=CASE WHEN v_plan.has_provisional THEN 'FAILURE_VALID' ELSE 'SUCCESS' END, ended_at=now()
      WHERE id=v_plan.session_id AND status='ACTIVE';
      INSERT INTO public.arcade_verification_audit_events(
        classroom_id,period_id,game_id,student_id,session_id,event_kind,reason,metadata,actor_user_id)
      VALUES (v_classroom_id,v_period.id,v_game_id,v_plan.student_id,v_plan.session_id,
        'SESSION_FORCE_COMPLETED_BEST_VERIFICATION',btrim(p_reason),
        jsonb_build_object('source_run_id',v_plan.best_valid_run_id,'official_score',v_plan.best_valid_score,'used_attempts',v_plan.used_attempts),auth.uid());
    END IF;
  END LOOP;

  -- 유효한 공인도전 기록이 없는 학생은 일반 기록이 있어도 공식 기록 없음(0점).
  IF EXISTS (SELECT 1 FROM public.arcade_verification_sessions s WHERE s.period_id=v_period.id AND s.game_id=v_game_id) THEN
    WITH none_rows AS (
      INSERT INTO public.arcade_verification_official_results(
        classroom_id,period_id,game_id,student_id,session_id,decision_kind,source_run_id,official_score,
        official_duration_ms,stats,achieved_at,ranking_eligible,decided_by_user_id)
      SELECT v_classroom_id,v_period.id,v_game_id,p.student_id,NULL,'MANUAL_NONE',NULL,NULL,NULL,'{}'::jsonb,NULL,false,auth.uid()
      FROM public.arcade_verification_provisional_entries p
      WHERE p.classroom_id=v_classroom_id AND p.period_id=v_period.id AND p.game_id=v_game_id
      ON CONFLICT (period_id,game_id,student_id) DO NOTHING
      RETURNING student_id
    ), logged AS (
      INSERT INTO public.arcade_verification_corrections(classroom_id,period_id,game_id,student_id,action_kind,source_run_id,reason)
      SELECT v_classroom_id,v_period.id,v_game_id,n.student_id,'NO_RECORD',NULL,btrim(p_reason) FROM none_rows n
      RETURNING 1
    ) SELECT count(*)::integer INTO v_no_record_count FROM logged;
  END IF;

  -- Preserve every result already officially decided.$b$, 1);
SELECT pg_temp.patch_fn('public.teacher_force_close_arcade_game_verification(bigint,text,text)',
  $a$'overridden_active_sessions',v_overridden_session_count,$a$,
  $b$'overridden_active_sessions',v_overridden_session_count,'no_record_results',v_no_record_count,$b$, 2);

-- 3. 월간 강제 확정: 80% 미만으로 공인 최고점을 채택한 경우 결과 종류를 정확히 남긴다.
SELECT pg_temp.patch_fn('public.teacher_force_finalize_arcade_period(bigint,text,boolean)',
  $a$v_plan.session_id,'SESSION_SUCCESS_VERIFICATION',$a$,
  $b$v_plan.session_id,CASE WHEN v_plan.has_provisional THEN 'SESSION_FAILURE_VERIFICATION' ELSE 'SESSION_SUCCESS_VERIFICATION' END,$b$, 1);
SELECT pg_temp.patch_fn('public.teacher_force_finalize_arcade_period(bigint,text,boolean)',
  $a$SET status='COMPLETED', result_status='SUCCESS', ended_at=now()$a$,
  $b$SET status='COMPLETED', result_status=CASE WHEN v_plan.has_provisional THEN 'FAILURE_VALID' ELSE 'SUCCESS' END, ended_at=now()$b$, 1);

-- 4. 미리보기의 예상 순위도 같은 규칙으로 계산한다.
SELECT pg_temp.patch_fn('public.teacher_get_arcade_force_finalize_preview(bigint)',
  $a$FROM ranks rk LEFT JOIN plan pl ON pl.student_id=rk.student_id$a$,
  $b$FROM ranks rk LEFT JOIN plan pl ON pl.student_id=rk.student_id
          WHERE pl.plan='FINALIZE_SUCCESS'
             OR EXISTS (SELECT 1 FROM public.arcade_verification_official_results o WHERE o.period_id=v_period.id AND o.game_id=v_game.game_id AND o.student_id=rk.student_id)
             OR NOT EXISTS (SELECT 1 FROM public.arcade_verification_sessions s WHERE s.period_id=v_period.id AND s.game_id=v_game.game_id)$b$, 1);

COMMIT;
