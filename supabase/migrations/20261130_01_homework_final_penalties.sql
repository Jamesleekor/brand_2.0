-- Daily teacher finalization. No historical marks or assets are changed on install.
BEGIN;

CREATE SCHEMA IF NOT EXISTS brand_homework_penalty;
REVOKE ALL ON SCHEMA brand_homework_penalty FROM PUBLIC, anon, authenticated;

CREATE TABLE brand_homework_penalty.finalizations (
  classroom_id integer NOT NULL REFERENCES public.classrooms(id),
  due_on date NOT NULL,
  finalized_by uuid NOT NULL,
  finalized_at timestamptz NOT NULL DEFAULT now(),
  receipt jsonb NOT NULL,
  PRIMARY KEY (classroom_id, due_on)
);
CREATE TABLE brand_homework_penalty.student_days (
  classroom_id integer NOT NULL,
  due_on date NOT NULL,
  student_id integer NOT NULL REFERENCES public.students(id),
  student_name text NOT NULL,
  result text NOT NULL CHECK (result IN ('DONE','LATE','MISSING','EXEMPT')),
  missing_streak integer NOT NULL CHECK (missing_streak >= 0),
  penalty_amount bigint NOT NULL CHECK (penalty_amount = 500::bigint * missing_streak),
  bv_details jsonb,
  gold_details jsonb,
  PRIMARY KEY (classroom_id, due_on, student_id),
  FOREIGN KEY (classroom_id, due_on) REFERENCES brand_homework_penalty.finalizations(classroom_id, due_on)
);
ALTER TABLE brand_homework_penalty.finalizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_homework_penalty.student_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA brand_homework_penalty FROM PUBLIC, anon, authenticated;

-- All existing writes and finalization acquire the same lock BEFORE task row locks.
CREATE FUNCTION brand_homework_penalty.lock_classroom(p_classroom_id integer) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_classroom_id IS NULL THEN RAISE EXCEPTION '담당 학급을 확인할 수 없습니다.'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(731130, p_classroom_id);
END;
$$;

CREATE FUNCTION brand_homework_penalty.lock_task(p_task_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_cid integer; v_day date;
BEGIN
  SELECT classroom_id, due_on INTO v_cid, v_day FROM public.homework_check_tasks WHERE id=p_task_id;
  IF NOT FOUND THEN RAISE EXCEPTION '과제를 찾을 수 없습니다.'; END IF;
  PERFORM brand_homework_penalty.lock_classroom(v_cid);
  IF EXISTS (SELECT 1 FROM brand_homework_penalty.finalizations WHERE classroom_id=v_cid AND due_on=v_day) THEN
    RAISE EXCEPTION '최종 확정된 날짜의 검사 결과는 수정하거나 반려할 수 없습니다.';
  END IF;
END;
$$;

-- Deliberately incremental: inject guards into the actual live definitions,
-- keeping all existing validations, signatures and ACLs.
DO $$
DECLARE v_sig text; v_def text; v_guard text; v_pos integer;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.homework_check_set_result(bigint,integer,text,text)',
    'public.homework_check_mark_unchecked_done(bigint)',
    'public.homework_check_submit(bigint)',
    'public.homework_teacher_return_task(bigint,text)',
    'public.homework_check_create_task(date,text,text,text,time without time zone)'
  ] LOOP
    v_def := pg_get_functiondef(v_sig::regprocedure);
    v_pos := strpos(v_def, E'BEGIN\n');
    IF v_pos=0 OR strpos(v_def, 'brand_homework_penalty.')>0 THEN
      RAISE EXCEPTION '과제 검수대 함수 기준선이 다릅니다: %',v_sig;
    END IF;
    IF v_sig LIKE '%create_task%' THEN
      v_guard := E'  PERFORM brand_homework_penalty.lock_classroom(public.current_classroom_id());\n'
        || E'  IF p_due_on <= (SELECT max(due_on) FROM brand_homework_penalty.finalizations WHERE classroom_id=public.current_classroom_id()) THEN\n'
        || E'    RAISE EXCEPTION ''이미 최종 확정한 날짜 또는 그 이전에는 새 과제를 등록할 수 없습니다.'';\n  END IF;\n';
    ELSE
      v_guard := E'  PERFORM brand_homework_penalty.lock_task(p_task_id);\n';
    END IF;
    EXECUTE substr(v_def,1,v_pos+5) || v_guard || substr(v_def,v_pos+6);
  END LOOP;
END;
$$;

CREATE FUNCTION brand_homework_penalty.build_preview(p_cid integer, p_due_on date) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_last date; v_block text; v_tasks jsonb; v_marks jsonb; v_rows jsonb;
  v_receipt jsonb; v_first boolean; v_total bigint; v_missing integer;
BEGIN
  SELECT receipt INTO v_receipt FROM brand_homework_penalty.finalizations
  WHERE classroom_id=p_cid AND due_on=p_due_on;
  IF FOUND THEN RETURN v_receipt; END IF;

  SELECT max(due_on) INTO v_last FROM brand_homework_penalty.finalizations WHERE classroom_id=p_cid;
  v_first := v_last IS NULL;
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) INTO v_tasks
  FROM public.homework_check_tasks t WHERE t.classroom_id=p_cid AND t.due_on=p_due_on AND t.status<>'VOID';
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.task_id,r.student_id),'[]'::jsonb) INTO v_marks
  FROM public.homework_check_results r JOIN public.homework_check_tasks t ON t.id=r.task_id
  WHERE t.classroom_id=p_cid AND t.due_on=p_due_on AND t.status<>'VOID';

  IF p_due_on IS NULL THEN v_block := '확정할 날짜를 선택하세요.';
  ELSIF p_due_on > (now() AT TIME ZONE 'Asia/Seoul')::date THEN v_block := '미래 날짜는 확정할 수 없습니다.';
  ELSIF v_last IS NOT NULL AND p_due_on<v_last THEN v_block := '최종 확정은 날짜순으로 진행합니다. 이미 확정한 날짜 이전은 소급 확정할 수 없습니다.';
  ELSIF jsonb_array_length(v_tasks)=0 THEN v_block := '이 날짜에 등록된 과제가 없습니다.';
  ELSIF EXISTS (SELECT 1 FROM public.homework_check_tasks WHERE classroom_id=p_cid AND due_on=p_due_on AND status NOT IN ('SUBMITTED','VOID')) THEN
    v_block := '이 날짜의 모든 과제를 검사 제출한 후 최종 확정할 수 있습니다.';
  ELSIF jsonb_array_length(v_marks)=0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_marks) r WHERE r->>'result'='UNKNOWN') THEN
    v_block := '미확인 학생을 모두 검사하고 제출한 후 최종 확정하세요.';
  ELSIF v_last IS NOT NULL AND EXISTS (SELECT 1 FROM public.homework_check_tasks WHERE classroom_id=p_cid AND due_on>v_last AND due_on<p_due_on AND status<>'VOID') THEN
    v_block := '이전 날짜의 미확정 과제를 먼저 확정하세요. 연속 미제출을 날짜순으로 계산합니다.';
  END IF;

  WITH daily AS (
    SELECT r.student_id, max(r.student_name) AS student_name,
      count(*) FILTER (WHERE r.result='MISSING')::integer AS missing_count,
      CASE WHEN bool_or(r.result='MISSING') THEN 'MISSING'
        WHEN bool_or(r.result='UNKNOWN') THEN 'UNKNOWN'
        WHEN bool_or(r.result='LATE') THEN 'LATE'
        WHEN bool_or(r.result='DONE') THEN 'DONE' ELSE 'EXEMPT' END AS result
    FROM public.homework_check_results r JOIN public.homework_check_tasks t ON t.id=r.task_id
    WHERE t.classroom_id=p_cid AND t.due_on=p_due_on AND t.status<>'VOID'
    GROUP BY r.student_id
  ), streaks AS (
    SELECT d.*, CASE WHEN d.result='MISSING' THEN coalesce(prev.missing_streak,0)+1 ELSE 0 END AS missing_streak,
      (s.classroom_id=p_cid AND s.role::text='STUDENT' AND s.transferred_at IS NULL AND NOT coalesce(s.is_test_account,false) AND w.student_id IS NOT NULL) AS eligible
    FROM daily d LEFT JOIN brand_homework_penalty.student_days prev
      ON prev.classroom_id=p_cid AND prev.due_on=v_last AND prev.student_id=d.student_id
    LEFT JOIN public.students s ON s.id=d.student_id LEFT JOIN public.wallets w ON w.student_id=d.student_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('student_id',student_id,'student_name',student_name,
    'result',result,'missing_count',missing_count,'missing_streak',missing_streak,
    'penalty_amount',500::bigint*missing_streak,'eligible',coalesce(eligible,false)) ORDER BY student_name,student_id),'[]'::jsonb)
  INTO v_rows FROM streaks;

  IF v_block IS NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_rows) r WHERE r->>'result'='MISSING' AND NOT (r->>'eligible')::boolean) THEN
    v_block := '미제출 대상에 전출·테스트 계정 또는 지갑이 없는 학생이 있습니다. 검사 결과와 학생 상태를 확인하세요.';
  END IF;
  SELECT coalesce(sum((r->>'penalty_amount')::bigint),0),count(*) FILTER (WHERE r->>'result'='MISSING')
    INTO v_total,v_missing FROM jsonb_array_elements(v_rows) r;
  RETURN jsonb_build_object('due_on',p_due_on,'finalized',false,'finalized_at',NULL,
    'ready',v_block IS NULL,'blocked_reason',v_block,'first_finalization',v_first,
    'task_count',jsonb_array_length(v_tasks),'students',v_rows,'total_penalty',v_total,'missing_students',v_missing,
    'fingerprint',md5(jsonb_build_object('tasks',v_tasks,'marks',v_marks,'previous_date',v_last,'rows',v_rows)::text));
END;
$$;

CREATE FUNCTION public.homework_teacher_penalty_preview(p_due_on date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cid integer := public.current_classroom_id();
BEGIN
  IF public._homework_check_actor(v_cid)<>'TEACHER' THEN RAISE EXCEPTION '운영국 전용 작업입니다.'; END IF;
  RETURN brand_homework_penalty.build_preview(v_cid,p_due_on);
END;
$$;

CREATE FUNCTION public.homework_teacher_finalize_day(p_due_on date, p_fingerprint text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cid integer := public.current_classroom_id(); v_preview jsonb; v_rows jsonb := '[]'::jsonb;
  v_row jsonb; v_bv jsonb; v_gold jsonb; v_amount bigint; v_id integer; v_reason text;
BEGIN
  IF public._homework_check_actor(v_cid)<>'TEACHER' THEN RAISE EXCEPTION '운영국 전용 작업입니다.'; END IF;
  PERFORM brand_homework_penalty.lock_classroom(v_cid);
  v_preview := brand_homework_penalty.build_preview(v_cid,p_due_on);
  IF (v_preview->>'finalized')::boolean THEN RETURN v_preview; END IF;
  IF NOT (v_preview->>'ready')::boolean THEN RAISE EXCEPTION '%',v_preview->>'blocked_reason'; END IF;
  IF p_fingerprint IS DISTINCT FROM v_preview->>'fingerprint' THEN
    RAISE EXCEPTION '검사 결과가 변경되었습니다. 차감 미리보기를 새로 확인한 후 확정하세요.';
  END IF;

  INSERT INTO brand_homework_penalty.finalizations(classroom_id,due_on,finalized_by,receipt)
  VALUES(v_cid,p_due_on,auth.uid(),v_preview);
  -- Deterministic wallet order also matches the existing combined adjustment RPC.
  FOR v_row IN SELECT value FROM jsonb_array_elements(v_preview->'students') ORDER BY (value->>'student_id')::integer LOOP
    v_amount := (v_row->>'penalty_amount')::bigint;
    v_id := (v_row->>'student_id')::integer; v_bv := NULL; v_gold := NULL;
    IF v_amount>0 THEN
      v_reason := format('[과제 최종 확정 %s] 연속 %s일 미제출',p_due_on,v_row->>'missing_streak');
      v_bv := public._teacher_apply_asset_deduction(v_id,'BV'::public.value_token_type,v_amount,v_reason);
      v_gold := public._teacher_apply_asset_deduction(v_id,'GOLD'::public.value_token_type,v_amount,v_reason);
    END IF;
    INSERT INTO brand_homework_penalty.student_days(classroom_id,due_on,student_id,student_name,result,missing_streak,penalty_amount,bv_details,gold_details)
    VALUES(v_cid,p_due_on,v_id,v_row->>'student_name',v_row->>'result',(v_row->>'missing_streak')::integer,v_amount,v_bv,v_gold);
    v_rows := v_rows || jsonb_build_array(v_row || jsonb_build_object('bv_details',v_bv,'gold_details',v_gold));
  END LOOP;
  v_preview := v_preview || jsonb_build_object('finalized',true,'finalized_at',now(),'ready',false,'students',v_rows);
  UPDATE brand_homework_penalty.finalizations SET receipt=v_preview WHERE classroom_id=v_cid AND due_on=p_due_on;
  INSERT INTO public.homework_check_audit(task_id,event_kind,reason,actor)
  SELECT id,'FINALIZE_PENALTY','날짜별 최종 확정 · 학생별 하루 1회 · 연속 미제출 500 × 일수',auth.uid()
  FROM public.homework_check_tasks WHERE classroom_id=v_cid AND due_on=p_due_on AND status<>'VOID';
  RETURN v_preview;
END;
$$;

-- Preserve the existing task status vocabulary and trust calculation contract.
DO $$
DECLARE v_def text; v_old text := 'submitted_at,returned_reason FROM public.homework_check_tasks';
BEGIN
  v_def := pg_get_functiondef('public.homework_check_board(date)'::regprocedure);
  IF strpos(v_def,v_old)=0 THEN RAISE EXCEPTION '과제 검수대 조회 함수 기준선이 다릅니다.'; END IF;
  EXECUTE replace(v_def,v_old,
    'submitted_at,returned_reason,EXISTS(SELECT 1 FROM brand_homework_penalty.finalizations f WHERE f.classroom_id=homework_check_tasks.classroom_id AND f.due_on=homework_check_tasks.due_on) AS penalty_finalized FROM public.homework_check_tasks');
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA brand_homework_penalty FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.homework_teacher_penalty_preview(date),public.homework_teacher_finalize_day(date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.homework_teacher_penalty_preview(date),public.homework_teacher_finalize_day(date,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
