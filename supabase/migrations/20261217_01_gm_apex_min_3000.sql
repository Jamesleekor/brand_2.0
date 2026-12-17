-- =====================================================================
-- B.R.A.N.D 2.0 — 그랜드마스터의 시련 ③ 정점의 시련: 최소 기준 +3,000 BV
-- 2026-12-17
--
-- 바뀌는 것 (이 두 함수만 교체, 다른 시련·테이블은 그대로)
--   1) _gm_check_apex_all(): 통과 조건
--        이전: 최근 7일 BV 증가량 > 0  그리고  반 1위(공동 1위 포함)
--        이후: 최근 7일 BV 증가량 >= +3,000  그리고  반 1위(공동 1위 포함)
--      → 반 전체가 마이너스이거나 소폭 플러스여도 +3,000 미만이면 통과되지 않는다.
--      통과 기록(apex_evidence)에 기준값 min_required 를 함께 남긴다.
--   2) student_get_my_gm_trial(): 학생 화면용으로 'apex_min_delta'(3000) 값을 추가로 돌려준다.
--      (기존 값은 모두 그대로)
-- 이미 통과한 학생(apex_passed_at 있음)의 기록은 건드리지 않는다.
-- =====================================================================

create or replace function public._gm_check_apex_all()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare c record; t record; v_mine bigint; v_top_other bigint; v_hits integer := 0;
        v_min_required constant bigint := 3000;  -- 정점의 시련 최소 기준: 최근 7일 +3,000 BV 이상
begin
  for c in select distinct classroom_id from public.grandmaster_trials where status = 'IN_PROGRESS' and apex_passed_at is null and now() between started_at and deadline_at
  loop
    create temp table if not exists _gm_deltas(student_id integer, weekly_delta bigint) on commit drop;
    truncate _gm_deltas;
    insert into _gm_deltas select * from public._gm_weekly_deltas(c.classroom_id, now());
    for t in select * from public.grandmaster_trials where classroom_id = c.classroom_id and status = 'IN_PROGRESS' and apex_passed_at is null and now() between started_at and deadline_at for update skip locked
    loop
      select weekly_delta into v_mine from _gm_deltas where student_id = t.student_id;
      select coalesce(max(weekly_delta), 0) into v_top_other from _gm_deltas where student_id <> t.student_id;
      if coalesce(v_mine,0) >= v_min_required and v_mine >= v_top_other then
        update public.grandmaster_trials set apex_passed_at = now(),
               apex_evidence = jsonb_build_object('weekly_delta', v_mine, 'runner_up_delta', v_top_other, 'checked_at', now(), 'tie', v_mine = v_top_other, 'min_required', v_min_required),
               updated_at = now() where id = t.id;
        insert into public.grandmaster_trial_events(trial_id, event_type, week_no, result, detail)
        values (t.id, 'APEX_REACHED', public._gm_week_no(t.started_at, now()), 'PASS', jsonb_build_object('weekly_delta', v_mine, 'runner_up_delta', v_top_other, 'min_required', v_min_required));
        perform public._gm_result_mail(t.id, '정점의 시련', true,
          '최근 7일 +' || to_char(v_mine, 'FM999,999,990') || ' BV' || case when v_mine = v_top_other then ', 공동 1위' else ', 1위' end);
        perform public._gm_try_promote(t.id);
        v_hits := v_hits + 1;
      end if;
    end loop;
  end loop;
  return v_hits;
end $function$;

create or replace function public.student_get_my_gm_trial()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare v_sid integer := public.current_student_id(); t public.grandmaster_trials%rowtype; v_week integer; v_mine bigint; v_top bigint;
begin
  if v_sid is null then return null; end if;
  select * into t from public.grandmaster_trials where student_id = v_sid;
  if t.id is null then return null; end if;
  v_week := public._gm_week_no(t.started_at, least(now(), t.deadline_at));
  select weekly_delta into v_mine from public._gm_weekly_deltas(t.classroom_id, now()) where student_id = v_sid;
  select coalesce(max(weekly_delta),0) into v_top from public._gm_weekly_deltas(t.classroom_id, now()) where student_id <> v_sid;
  return jsonb_build_object(
    'status', t.status, 'started_at', t.started_at, 'deadline_at', t.deadline_at, 'week_no', v_week,
    'week_end', least(t.deadline_at, t.started_at + v_week * interval '7 days'),
    'memory_passed', t.memory_passed_at is not null, 'inscription_passed', t.inscription_passed_at is not null,
    'apex_passed', t.apex_passed_at is not null, 'promoted_at', t.promoted_at,
    'memory_used_this_week', public._gm_attempt_used(t.id, 'MEMORY_ATTEMPT', public._gm_week_no(t.started_at, now())),
    'inscription_used_this_week', public._gm_attempt_used(t.id, 'INSCRIPTION_REVIEW', public._gm_week_no(t.started_at, now())),
    'my_weekly_delta', coalesce(v_mine,0), 'is_top_now', coalesce(v_mine,0) > 0 and coalesce(v_mine,0) >= v_top,
    'apex_min_delta', 3000);
end $function$;

notify pgrst, 'reload schema';
