-- Isolated regression harness: only temporary tables/functions; always ROLLBACK.
-- Core function bodies below are copied from the migration, with dependencies
-- redirected to pg_temp. This is not a teacher-session E2E test.
BEGIN;
SET LOCAL statement_timeout='20s';
CREATE TEMP TABLE homework_check_tasks(id bigint PRIMARY KEY,classroom_id integer,due_on date,status text);
CREATE TEMP TABLE homework_check_results(task_id bigint,student_id integer,student_name text,result text);
CREATE TEMP TABLE students(id integer,classroom_id integer,role text,transferred_at date,is_test_account boolean);
CREATE TEMP TABLE wallets(student_id integer,bv bigint,gold bigint);
CREATE TEMP TABLE finalizations(classroom_id integer,due_on date,finalized_by uuid,finalized_at timestamptz DEFAULT now(),receipt jsonb,PRIMARY KEY(classroom_id,due_on));
CREATE TEMP TABLE student_days(classroom_id integer,due_on date,student_id integer,student_name text,result text,missing_streak integer,penalty_amount bigint,bv_details jsonb,gold_details jsonb,PRIMARY KEY(classroom_id,due_on,student_id));
CREATE TEMP TABLE homework_check_audit(task_id bigint,event_kind text,reason text,actor uuid);
CREATE TEMP TABLE deductions(student_id integer,token text,requested bigint,collected bigint,outstanding bigint);
CREATE FUNCTION pg_temp.actor_uid() RETURNS uuid LANGUAGE sql AS $$ SELECT CASE WHEN current_setting('brand.test_role',true)='ANON' THEN NULL ELSE '00000000-0000-4000-8000-000000000001'::uuid END $$;
CREATE FUNCTION pg_temp.current_classroom_id() RETURNS integer LANGUAGE sql AS $$ SELECT -731130 $$;
CREATE FUNCTION pg_temp._homework_check_actor(p_cid integer) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 IF pg_temp.actor_uid() IS NULL OR p_cid<>-731130 THEN RAISE EXCEPTION 'denied'; END IF;
 RETURN current_setting('brand.test_role',true);
END; $$;
CREATE FUNCTION pg_temp._teacher_apply_asset_deduction(p_student_id integer,p_token text,p_amount bigint,p_reason text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_current bigint; v_collected bigint;
BEGIN
 IF current_setting('brand.test_fail_gold',true)='yes' AND p_token='GOLD' THEN RAISE EXCEPTION 'simulated gold failure'; END IF;
 SELECT CASE WHEN p_token='BV' THEN bv ELSE gold END INTO v_current FROM pg_temp.wallets WHERE student_id=p_student_id;
 v_collected:=least(v_current,p_amount);
 UPDATE pg_temp.wallets SET bv=bv-CASE WHEN p_token='BV' THEN v_collected ELSE 0 END,gold=gold-CASE WHEN p_token='GOLD' THEN v_collected ELSE 0 END WHERE student_id=p_student_id;
 INSERT INTO pg_temp.deductions VALUES(p_student_id,p_token,p_amount,v_collected,p_amount-v_collected);
 RETURN jsonb_build_object('transaction_id',1,'arrear_id',CASE WHEN p_amount>v_collected THEN 1 ELSE NULL END,'collected_amount',v_collected,'outstanding_amount',p_amount-v_collected);
END; $$;
SELECT set_config('brand.test_role','TEACHER',true);
CREATE FUNCTION pg_temp.lock_classroom(p_classroom_id integer) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_classroom_id IS NULL THEN RAISE EXCEPTION '담당 학급을 확인할 수 없습니다.'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(731130, p_classroom_id);
END;
$$;
CREATE FUNCTION pg_temp.lock_task(p_task_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_cid integer; v_day date;
BEGIN
  SELECT classroom_id, due_on INTO v_cid, v_day FROM pg_temp.homework_check_tasks WHERE id=p_task_id;
  IF NOT FOUND THEN RAISE EXCEPTION '과제를 찾을 수 없습니다.'; END IF;
  PERFORM pg_temp.lock_classroom(v_cid);
  IF EXISTS (SELECT 1 FROM pg_temp.finalizations WHERE classroom_id=v_cid AND due_on=v_day) THEN
    RAISE EXCEPTION '최종 확정된 날짜의 검사 결과는 수정하거나 반려할 수 없습니다.';
  END IF;
END;
$$;
CREATE FUNCTION pg_temp.build_preview(p_cid integer, p_due_on date) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_last date; v_block text; v_tasks jsonb; v_marks jsonb; v_rows jsonb;
  v_receipt jsonb; v_first boolean; v_total bigint; v_missing integer;
BEGIN
  SELECT receipt INTO v_receipt FROM pg_temp.finalizations
  WHERE classroom_id=p_cid AND due_on=p_due_on;
  IF FOUND THEN RETURN v_receipt; END IF;

  SELECT max(due_on) INTO v_last FROM pg_temp.finalizations WHERE classroom_id=p_cid;
  v_first := v_last IS NULL;
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) INTO v_tasks
  FROM pg_temp.homework_check_tasks t WHERE t.classroom_id=p_cid AND t.due_on=p_due_on AND t.status<>'VOID';
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.task_id,r.student_id),'[]'::jsonb) INTO v_marks
  FROM pg_temp.homework_check_results r JOIN pg_temp.homework_check_tasks t ON t.id=r.task_id
  WHERE t.classroom_id=p_cid AND t.due_on=p_due_on AND t.status<>'VOID';

  IF p_due_on IS NULL THEN v_block := '확정할 날짜를 선택하세요.';
  ELSIF p_due_on > (now() AT TIME ZONE 'Asia/Seoul')::date THEN v_block := '미래 날짜는 확정할 수 없습니다.';
  ELSIF v_last IS NOT NULL AND p_due_on<v_last THEN v_block := '최종 확정은 날짜순으로 진행합니다. 이미 확정한 날짜 이전은 소급 확정할 수 없습니다.';
  ELSIF jsonb_array_length(v_tasks)=0 THEN v_block := '이 날짜에 등록된 과제가 없습니다.';
  ELSIF EXISTS (SELECT 1 FROM pg_temp.homework_check_tasks WHERE classroom_id=p_cid AND due_on=p_due_on AND status NOT IN ('SUBMITTED','VOID')) THEN
    v_block := '이 날짜의 모든 과제를 검사 제출한 후 최종 확정할 수 있습니다.';
  ELSIF jsonb_array_length(v_marks)=0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_marks) r WHERE r->>'result'='UNKNOWN') THEN
    v_block := '미확인 학생을 모두 검사하고 제출한 후 최종 확정하세요.';
  ELSIF v_last IS NOT NULL AND EXISTS (SELECT 1 FROM pg_temp.homework_check_tasks WHERE classroom_id=p_cid AND due_on>v_last AND due_on<p_due_on AND status<>'VOID') THEN
    v_block := '이전 날짜의 미확정 과제를 먼저 확정하세요. 연속 미제출을 날짜순으로 계산합니다.';
  END IF;

  WITH daily AS (
    SELECT r.student_id, max(r.student_name) AS student_name,
      count(*) FILTER (WHERE r.result='MISSING')::integer AS missing_count,
      CASE WHEN bool_or(r.result='MISSING') THEN 'MISSING'
        WHEN bool_or(r.result='UNKNOWN') THEN 'UNKNOWN'
        WHEN bool_or(r.result='LATE') THEN 'LATE'
        WHEN bool_or(r.result='DONE') THEN 'DONE' ELSE 'EXEMPT' END AS result
    FROM pg_temp.homework_check_results r JOIN pg_temp.homework_check_tasks t ON t.id=r.task_id
    WHERE t.classroom_id=p_cid AND t.due_on=p_due_on AND t.status<>'VOID'
    GROUP BY r.student_id
  ), streaks AS (
    SELECT d.*, CASE WHEN d.result='MISSING' THEN coalesce(prev.missing_streak,0)+1 ELSE 0 END AS missing_streak,
      (s.classroom_id=p_cid AND s.role::text='STUDENT' AND s.transferred_at IS NULL AND NOT coalesce(s.is_test_account,false) AND w.student_id IS NOT NULL) AS eligible
    FROM daily d LEFT JOIN pg_temp.student_days prev
      ON prev.classroom_id=p_cid AND prev.due_on=v_last AND prev.student_id=d.student_id
    LEFT JOIN pg_temp.students s ON s.id=d.student_id LEFT JOIN pg_temp.wallets w ON w.student_id=d.student_id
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
CREATE FUNCTION pg_temp.homework_teacher_finalize_day(p_due_on date, p_fingerprint text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cid integer := pg_temp.current_classroom_id(); v_preview jsonb; v_rows jsonb := '[]'::jsonb;
  v_row jsonb; v_bv jsonb; v_gold jsonb; v_amount bigint; v_id integer; v_reason text;
BEGIN
  IF pg_temp._homework_check_actor(v_cid)<>'TEACHER' THEN RAISE EXCEPTION '운영국 전용 작업입니다.'; END IF;
  PERFORM pg_temp.lock_classroom(v_cid);
  v_preview := pg_temp.build_preview(v_cid,p_due_on);
  IF (v_preview->>'finalized')::boolean THEN RETURN v_preview; END IF;
  IF NOT (v_preview->>'ready')::boolean THEN RAISE EXCEPTION '%',v_preview->>'blocked_reason'; END IF;
  IF p_fingerprint IS DISTINCT FROM v_preview->>'fingerprint' THEN
    RAISE EXCEPTION '검사 결과가 변경되었습니다. 차감 미리보기를 새로 확인한 후 확정하세요.';
  END IF;

  INSERT INTO pg_temp.finalizations(classroom_id,due_on,finalized_by,receipt)
  VALUES(v_cid,p_due_on,pg_temp.actor_uid(),v_preview);
  -- Deterministic wallet order also matches the existing combined adjustment RPC.
  FOR v_row IN SELECT value FROM jsonb_array_elements(v_preview->'students') ORDER BY (value->>'student_id')::integer LOOP
    v_amount := (v_row->>'penalty_amount')::bigint;
    v_id := (v_row->>'student_id')::integer; v_bv := NULL; v_gold := NULL;
    IF v_amount>0 THEN
      v_reason := format('[과제 최종 확정 %s] 연속 %s일 미제출',p_due_on,v_row->>'missing_streak');
      v_bv := pg_temp._teacher_apply_asset_deduction(v_id,'BV'::text,v_amount,v_reason);
      v_gold := pg_temp._teacher_apply_asset_deduction(v_id,'GOLD'::text,v_amount,v_reason);
    END IF;
    INSERT INTO pg_temp.student_days(classroom_id,due_on,student_id,student_name,result,missing_streak,penalty_amount,bv_details,gold_details)
    VALUES(v_cid,p_due_on,v_id,v_row->>'student_name',v_row->>'result',(v_row->>'missing_streak')::integer,v_amount,v_bv,v_gold);
    v_rows := v_rows || jsonb_build_array(v_row || jsonb_build_object('bv_details',v_bv,'gold_details',v_gold));
  END LOOP;
  v_preview := v_preview || jsonb_build_object('finalized',true,'finalized_at',now(),'ready',false,'students',v_rows);
  UPDATE pg_temp.finalizations SET receipt=v_preview WHERE classroom_id=v_cid AND due_on=p_due_on;
  INSERT INTO pg_temp.homework_check_audit(task_id,event_kind,reason,actor)
  SELECT id,'FINALIZE_PENALTY','날짜별 최종 확정 · 학생별 하루 1회 · 연속 미제출 500 × 일수',pg_temp.actor_uid()
  FROM pg_temp.homework_check_tasks WHERE classroom_id=v_cid AND due_on=p_due_on AND status<>'VOID';
  RETURN v_preview;
END;
$$;
INSERT INTO pg_temp.students SELECT i,-731130,'STUDENT',NULL,false FROM generate_series(1,4)i;
INSERT INTO pg_temp.wallets SELECT i,10000,10000 FROM generate_series(1,4)i;
INSERT INTO pg_temp.homework_check_tasks VALUES
 (1,-731130,'2026-10-30','SUBMITTED'),(2,-731130,'2026-10-30','SUBMITTED'),
 (3,-731130,'2026-11-02','SUBMITTED'),(4,-731130,'2026-11-03','SUBMITTED'),
 (5,-731130,'2026-11-04','SUBMITTED'),(6,-731130,'2026-11-05','SUBMITTED'),
 (7,-731130,'2026-11-06','DRAFT'),(8,-731130,'2026-11-09','SUBMITTED');
INSERT INTO pg_temp.homework_check_results
SELECT t.id,s.id,'학생'||s.id,CASE WHEN s.id=1 AND t.id NOT IN(5) THEN 'MISSING' WHEN s.id=3 THEN 'LATE' WHEN s.id=4 THEN 'EXEMPT' ELSE 'DONE' END
FROM pg_temp.homework_check_tasks t CROSS JOIN pg_temp.students s;
DO $$
DECLARE p jsonb; r jsonb; amount bigint; n integer; caught boolean; before_bv bigint;
BEGIN
 p:=pg_temp.build_preview(-731130,'2026-10-30');
 ASSERT (p->>'ready')::boolean AND (p->>'first_finalization')::boolean,'first day ready';
 ASSERT (p->>'missing_students')::int=1 AND (p->>'total_penalty')::int=500,'same day multiple tasks charge once';
 -- Both preview and finalization must use the identical mark snapshot.
 UPDATE pg_temp.homework_check_results SET result='DONE' WHERE task_id=2 AND student_id=1;
 caught:=false;
 BEGIN PERFORM pg_temp.homework_teacher_finalize_day('2026-10-30',p->>'fingerprint'); EXCEPTION WHEN OTHERS THEN caught:=true; END;
 ASSERT caught AND (SELECT count(*)=0 FROM pg_temp.deductions),'stale preview no deduction';
 p:=pg_temp.build_preview(-731130,'2026-10-30');
 r:=pg_temp.homework_teacher_finalize_day('2026-10-30',p->>'fingerprint');
 ASSERT (r->>'finalized')::boolean,'first finalization succeeds';
 ASSERT (SELECT count(*)=2 FROM pg_temp.deductions),'only missing receives BV and gold deductions';
 PERFORM pg_temp.homework_teacher_finalize_day('2026-10-30','old retry');
 ASSERT (SELECT count(*)=2 FROM pg_temp.deductions),'retry is idempotent';
 p:=pg_temp.build_preview(-731130,'2026-11-03');
 ASSERT NOT (p->>'ready')::boolean,'cannot skip pending earlier date';
 p:=pg_temp.build_preview(-731130,'2026-11-02');
 ASSERT (p->>'total_penalty')::int=1000,'weekend and month boundary keep streak';
 PERFORM pg_temp.homework_teacher_finalize_day('2026-11-02',p->>'fingerprint');
 p:=pg_temp.build_preview(-731130,'2026-11-03');
 ASSERT (p->>'total_penalty')::int=1500,'third day 1500';
 PERFORM pg_temp.homework_teacher_finalize_day('2026-11-03',p->>'fingerprint');
 ASSERT (SELECT bv=7000 AND gold=7000 FROM pg_temp.wallets WHERE student_id=1),'three days total 3000 each';
 ASSERT (SELECT bool_and(bv=10000 AND gold=10000) FROM pg_temp.wallets WHERE student_id<>1),'DONE LATE EXEMPT no deduction';
 p:=pg_temp.build_preview(-731130,'2026-11-04');
 PERFORM pg_temp.homework_teacher_finalize_day('2026-11-04',p->>'fingerprint');
 p:=pg_temp.build_preview(-731130,'2026-11-05');
 ASSERT (p->>'total_penalty')::int=500,'DONE resets streak';
 -- Simulate a failure after BV processing: the entire finalization rolls back.
 SELECT bv INTO before_bv FROM pg_temp.wallets WHERE student_id=1;
 PERFORM set_config('brand.test_fail_gold','yes',true); caught:=false;
 BEGIN PERFORM pg_temp.homework_teacher_finalize_day('2026-11-05',p->>'fingerprint'); EXCEPTION WHEN OTHERS THEN caught:=true; END;
 ASSERT caught AND (SELECT bv=before_bv FROM pg_temp.wallets WHERE student_id=1),'atomic rollback BV';
 ASSERT NOT EXISTS(SELECT 1 FROM pg_temp.finalizations WHERE due_on='2026-11-05'),'atomic rollback finalization';
 PERFORM set_config('brand.test_fail_gold','no',true);
 UPDATE pg_temp.wallets SET bv=100,gold=50 WHERE student_id=1;
 r:=pg_temp.homework_teacher_finalize_day('2026-11-05',p->>'fingerprint');
 ASSERT (SELECT bv=0 AND gold=0 FROM pg_temp.wallets WHERE student_id=1),'insufficient assets collected only available';
 ASSERT (SELECT sum(outstanding)=850 FROM pg_temp.deductions WHERE requested=500 AND outstanding>0),'remaining BV400 gold450 as arrears';
 p:=pg_temp.build_preview(-731130,'2026-11-06');
 ASSERT NOT (p->>'ready')::boolean,'DRAFT blocks finalization';
 UPDATE pg_temp.homework_check_tasks SET status='SUBMITTED' WHERE id=7;
 UPDATE pg_temp.homework_check_results SET result='UNKNOWN' WHERE task_id=7 AND student_id=1;
 p:=pg_temp.build_preview(-731130,'2026-11-06');
 ASSERT NOT (p->>'ready')::boolean,'UNKNOWN blocks finalization';
 UPDATE pg_temp.homework_check_results SET result='MISSING' WHERE task_id=7 AND student_id=1;
 UPDATE pg_temp.students SET transferred_at='2026-11-06' WHERE id=1;
 p:=pg_temp.build_preview(-731130,'2026-11-06');
 ASSERT NOT (p->>'ready')::boolean,'inactive missing student blocked';
 UPDATE pg_temp.students SET transferred_at=NULL WHERE id=1;
 caught:=false;
 BEGIN PERFORM pg_temp.lock_task(1); EXCEPTION WHEN OTHERS THEN caught:=true; END;
 ASSERT caught,'finalized results immutable';
 PERFORM set_config('brand.test_role','MANAGER',true); caught:=false;
 BEGIN PERFORM pg_temp.homework_teacher_finalize_day('2026-11-06',''); EXCEPTION WHEN OTHERS THEN caught:=true; END;
 ASSERT caught,'manager cannot finalize';
 PERFORM set_config('brand.test_role','ANON',true); caught:=false;
 BEGIN PERFORM pg_temp.homework_teacher_finalize_day('2026-11-06',''); EXCEPTION WHEN OTHERS THEN caught:=true; END;
 ASSERT caught,'anonymous cannot finalize';
 PERFORM set_config('brand.test_role','TEACHER',true);
 ASSERT NOT (pg_temp.build_preview(-731130,'2026-10-29')->>'ready')::boolean,'older than latest blocked';
 ASSERT NOT (pg_temp.build_preview(-731130,'2027-01-01')->>'ready')::boolean,'future blocked';
END;
$$;
SELECT 'PASS: 24 regression assertions; only temporary fixtures; rolling back' AS result;
ROLLBACK;
