-- =====================================================================
-- B.R.A.N.D 2.0 — 그랜드마스터 '전직 실행' 버튼 (자동 전직 → 교사 실행)
-- 2026-12-21
--
-- 이전: 세 시련 중 마지막 시련이 통과되는 순간 자동으로 전직(_gm_try_promote → _gm_promote)
-- 이후: 세 시련을 모두 통과하면 '전직 대기' 상태로 머물고,
--       교사가 [전직 실행]을 누르는 순간 전직 + 우편 + 전역 알림(= 학생 전원 전직 연출)이 나간다.
--  · _gm_promote(실제 전직 처리)는 수정하지 않는다.
--  · _gm_try_promote: 이제 '세 시련 모두 통과했는가'만 알려 준다 (호출하는 4곳은 모두 perform이라 영향 없음)
--  · _gm_expire_all : 전직 대기 중인 시련은 마감일이 지나도 실패 처리하지 않는다
-- =====================================================================

create or replace function public._gm_try_promote(p_trial_id bigint)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare t public.grandmaster_trials%rowtype;
begin
  -- GM_MANUAL_PROMOTION_20261221: 자동 전직 중단 — 준비 여부만 반환 (전직은 teacher_execute_gm_promotion)
  select * into t from public.grandmaster_trials where id = p_trial_id;
  return t.status = 'IN_PROGRESS' and t.memory_passed_at is not null
     and t.inscription_passed_at is not null and t.apex_passed_at is not null;
end $function$;

create or replace function public._gm_expire_all()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare t record; v_name text; n integer := 0;
begin
  for t in select * from public.grandmaster_trials where status = 'IN_PROGRESS' and now() > deadline_at
             -- GM_MANUAL_PROMOTION_20261221: 세 시련을 모두 통과하고 전직 의식을 기다리는 중이면 제외
             and not (memory_passed_at is not null and inscription_passed_at is not null and apex_passed_at is not null)
           for update
  loop
    update public.grandmaster_trials set status = 'FAILED_FINAL', updated_at = now() where id = t.id;
    insert into public.grandmaster_trial_events(trial_id, event_type, week_no) values (t.id, 'EXPIRED', public._gm_week_no(t.started_at, t.deadline_at));
    select name into v_name from public.students where id = t.student_id;
    perform public._gm_send_mail(t.student_id, '천상의 마스터, ' || v_name,
      v_name || ' 모험가님, 그랜드마스터의 시련이 닫혔습니다.' || E'\n'
      || '당신은 이 세계에서 브랜드가치 100,000에 닿은 몇 안 되는 모험가였고, 끝까지 시련에 맞섰습니다.' || E'\n'
      || '당신의 이름은 「천상의 마스터」로 이 세계의 기록에 남습니다.' || E'\n' || '— B.R.A.N.D 운영국', t.id);
    n := n + 1;
  end loop;
  return n;
end $function$;

-- 교사: [전직 실행]
create or replace function public.teacher_execute_gm_promotion(p_trial_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare t public.grandmaster_trials%rowtype;
begin
  t := public._gm_teacher_trial(p_trial_id); -- 교사 권한·같은 반 확인
  if t.status = 'PASSED' then
    raise exception '이미 전직한 학생입니다.' using errcode = 'PGM02';
  end if;
  if t.status <> 'IN_PROGRESS' or t.memory_passed_at is null or t.inscription_passed_at is null or t.apex_passed_at is null then
    raise exception '세 개의 시련을 모두 통과해야 전직할 수 있습니다.' using errcode = 'PGM03';
  end if;
  perform public._gm_promote(p_trial_id);
  select * into t from public.grandmaster_trials where id = p_trial_id;
  if t.status <> 'PASSED' then
    raise exception '전직 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.' using errcode = 'PGM04';
  end if;
  return jsonb_build_object('ok', true, 'trial_id', t.id, 'promoted_at', t.promoted_at);
end $function$;

revoke all on function public.teacher_execute_gm_promotion(bigint) from public, anon;
grant execute on function public.teacher_execute_gm_promotion(bigint) to authenticated;
