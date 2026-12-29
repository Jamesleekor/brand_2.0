-- 격리된 복제 DB 전용 (supabase/tests/replica/build.sh + 20261229_01). 운영 DB에서 실행하지 말 것.
-- 사용: psql -v ON_ERROR_STOP=1 -v path=close|finalize -f 이파일
\set ON_ERROR_STOP 1
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true), set_config('test.path', :'path', true);
DO $t$
DECLARE
  v_class int; v_pid bigint; v_sid int; v_sess bigint; v_run bigint; v_rv bigint; v_i int; v_a bigint;
  v_prov bigint[] := ARRAY[1000,1000,1000,1000,NULL,NULL,1000]::bigint[];
  v_att  bigint[] := ARRAY[NULL,900,500,1500,300,NULL,NULL]::bigint[];
  v_want bigint[] := ARRAY[NULL,1000,500,1500,300,NULL,NULL]::bigint[];
  v_st int[] := '{}'; v_got bigint; v_prev jsonb; v_proj text; v_final text; v_teacher uuid := '00000000-0000-0000-0000-000000000001';
BEGIN
  INSERT INTO classrooms(teacher_user_id,is_active,name) VALUES (v_teacher,true,'rule test') RETURNING id INTO v_class;
  INSERT INTO arcade_ranking_periods(classroom_id,period_kind,display_name,contribution_year_month,starts_at,ends_at_exclusive,status,created_by_user_id)
  VALUES (v_class,'MONTHLY','rule','2026-10',now()-interval '25 days',now()-interval '6 days','ACTIVE',v_teacher) RETURNING id INTO v_pid;
  SELECT id INTO v_rv FROM arcade_game_rule_versions WHERE game_id=1 AND is_active;
  FOR v_i IN 1..7 LOOP
    INSERT INTO students(user_id,classroom_id,role,name,brand_name) VALUES (gen_random_uuid(),v_class,'STUDENT','S'||v_i,'B'||v_i) RETURNING id INTO v_sid;
    v_st := v_st || v_sid;
    IF v_prov[v_i] IS NOT NULL THEN
      INSERT INTO arcade_runs(classroom_id,student_id,game_id,rule_version_id,status,schedule_seed,countdown_started_at,play_started_at,game_over_at,submitted_at,verified_at,official_score,official_duration_ms,stats)
      SELECT v_class,v_sid,g.game_id,g.id,'VERIFIED',1,t,t,t,t,t,v_prov[v_i],60000,'{}' FROM arcade_game_rule_versions g, (SELECT now()-interval '10 days' t) x WHERE g.game_id IN (1,7) AND g.is_active;
    END IF;
  END LOOP;
  PERFORM teacher_freeze_arcade_monthly_period(v_pid);
  FOR v_i IN 1..7 LOOP
    v_sess := (teacher_start_arcade_verification_session(v_pid,'focus_reaction_01',v_st[v_i])->>'session_id')::bigint;
    IF v_att[v_i] IS NOT NULL OR v_i=7 THEN
      INSERT INTO arcade_runs(classroom_id,student_id,game_id,rule_version_id,status,schedule_seed,countdown_started_at,play_started_at,game_over_at,submitted_at,verified_at,official_score,official_duration_ms,stats,run_context,verification_session_id)
      VALUES (v_class,v_st[v_i],1,v_rv,CASE WHEN v_i=7 THEN 'PLAYING' ELSE 'VERIFIED' END,1,now(),now(),CASE WHEN v_i<7 THEN now() END,CASE WHEN v_i<7 THEN now() END,CASE WHEN v_i<7 THEN now() END,v_att[v_i],CASE WHEN v_i<7 THEN 60000 END,'{}','VERIFICATION',v_sess) RETURNING id INTO v_run;
      INSERT INTO arcade_verification_attempts(session_id,issue_number,opportunity_number,run_id,idempotency_key,status,consumed,valid_run) VALUES (v_sess,1,1,v_run,gen_random_uuid(),'ISSUED',false,false);
      IF v_i<7 THEN PERFORM arcade_capture_verification_attempt(v_run); END IF;
    END IF;
  END LOOP;
  v_prev := teacher_get_arcade_force_finalize_preview(v_pid);
  SELECT string_agg((x->>'student_id')||':'||(x->>'score'),',' ORDER BY (x->>'rank')::int) INTO v_proj FROM jsonb_array_elements(v_prev->'games') g, jsonb_array_elements(g->'projected_top10') x WHERE g->>'game_code'='focus_reaction_01';
  IF current_setting('test.path')='close' THEN
    PERFORM teacher_force_close_arcade_game_verification(v_pid,'focus_reaction_01','rule test');
    PERFORM teacher_force_close_arcade_game_verification(v_pid,'pure_reaction_02','rule test');
    IF (SELECT status FROM arcade_ranking_periods WHERE id=v_pid)<>'READY_TO_FINALIZE' THEN RAISE EXCEPTION 'not ready'; END IF;
    PERFORM teacher_finalize_arcade_monthly_snapshot(v_pid);
  ELSE
    PERFORM teacher_force_finalize_arcade_period(v_pid,'rule test');
  END IF;
  FOR v_i IN 1..7 LOOP
    SELECT r.official_score INTO v_got FROM arcade_resolve_period_student_ranks(v_class,v_pid,1) r WHERE r.student_id=v_st[v_i];
    IF NOT FOUND THEN v_got := NULL; END IF;
    IF v_got IS DISTINCT FROM v_want[v_i] THEN RAISE EXCEPTION 'case % expected % got %',v_i,v_want[v_i],v_got; END IF;
  END LOOP;
  SELECT string_agg(r.student_id||':'||r.official_score,',' ORDER BY r.rank) INTO v_final FROM arcade_resolve_period_student_ranks(v_class,v_pid,1) r;
  IF v_final IS DISTINCT FROM v_proj THEN RAISE EXCEPTION 'preview mismatch: % vs %',v_proj,v_final; END IF;
  IF (SELECT count(*) FROM arcade_resolve_period_student_ranks(v_class,v_pid,7))<>5 THEN RAISE EXCEPTION 'never-opened game must keep frozen records'; END IF;
  IF EXISTS (SELECT 1 FROM arcade_verification_sessions WHERE period_id=v_pid AND status='ACTIVE') THEN RAISE EXCEPTION 'active session remains'; END IF;
  RAISE NOTICE 'PASS % : %', current_setting('test.path'), v_final;
END $t$;
ROLLBACK;
