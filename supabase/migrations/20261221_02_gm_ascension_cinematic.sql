-- =====================================================================
-- B.R.A.N.D 2.0 — 그랜드마스터 전직 공통 연출 「N번째 각인」 데이터 조회
-- 2026-12-21
--
-- 기존 승급 로직(_gm_promote 등)은 수정하지 않는다. 읽기 전용 함수만 추가.
--  · student_get_gm_ascension(trial_id)   : 학생 — 전직 완료(PASSED)된 같은 반 시련만
--  · teacher_preview_gm_ascension(trial_id): 교사 — 전직 전이라도 미리보기용 데이터
-- 화면은 이미 나가는 전역 알림(related_source_type = 'GRANDMASTER_TRIAL')을 신호로 연출을 띄운다.
-- =====================================================================

create or replace function public._gm_ascension_payload(p_trial_id bigint, p_is_preview boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  t public.grandmaster_trials%rowtype;
  v_s public.students%rowtype;
  v_ordinal integer;
  -- _gm_promote의 c_prior_grandmasters(2023년 그랜드마스터 수)와 같은 값
  c_prior_grandmasters constant integer := 6;
  v_lineage jsonb;
begin
  select * into t from public.grandmaster_trials where id = p_trial_id;
  if t.id is null then return null; end if;
  select * into v_s from public.students where id = t.student_id;

  if t.status = 'PASSED' then
    select c_prior_grandmasters + count(*) into v_ordinal
    from public.grandmaster_trials g
    where g.classroom_id = t.classroom_id and g.status = 'PASSED'
      and g.promoted_at <= t.promoted_at;
  else
    -- 미리보기: 지금 통과하면 몇 번째가 되는지
    select c_prior_grandmasters + count(*) + 1 into v_ordinal
    from public.grandmaster_trials g
    where g.classroom_id = t.classroom_id and g.status = 'PASSED';
  end if;

  -- 선대 계보(이 학생보다 앞선 그랜드마스터) — 영광의 전당 명예록 기준
  select coalesce(jsonb_agg(jsonb_build_object(
           'order', (e.metadata->>'attained_order')::int,
           'name', e.subject_display_name,
           'year', e.school_year,
           'date', e.occurred_on
         ) order by (e.metadata->>'attained_order')::int), '[]'::jsonb)
    into v_lineage
  from public.records_historical_entries e
  where e.hall_key = 'PIONEERS' and e.record_type = 'GRANDMASTER_ROLL' and e.status = 'ACTIVE'
    and coalesce(e.subject_student_id, -1) <> t.student_id
    and (e.metadata->>'attained_order')::int < v_ordinal;

  return jsonb_build_object(
    'trial_id', t.id,
    'student_id', t.student_id,
    'student_name', v_s.name,
    'brand_name', v_s.brand_name,
    'ordinal', v_ordinal,
    'promoted_at', t.promoted_at,
    'is_preview', p_is_preview,
    'inscription', case when t.inscription is null then null else jsonb_build_object(
      'name', nullif(btrim(replace(replace(t.inscription->>'name','「',''),'」','')), ''),
      'condition', nullif(btrim(t.inscription->>'condition'), ''),
      'origin_quote', nullif(btrim(t.inscription->>'origin_quote'), '')
    ) end,
    'lineage', v_lineage
  );
end $$;

revoke all on function public._gm_ascension_payload(bigint, boolean) from public, anon, authenticated;

-- 학생용: 같은 반, 전직 완료된 시련만
create or replace function public.student_get_gm_ascension(p_trial_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_classroom integer := public.current_classroom_id(); t public.grandmaster_trials%rowtype;
begin
  if v_classroom is null or not public.is_classroom_member(v_classroom) then return null; end if;
  select * into t from public.grandmaster_trials where id = p_trial_id;
  if t.id is null or t.classroom_id <> v_classroom or t.status <> 'PASSED' then return null; end if;
  return public._gm_ascension_payload(t.id, false);
end $$;

-- 교사용 미리보기: 전직 전이어도 가능 (학생 화면에는 아무것도 나가지 않음)
create or replace function public.teacher_preview_gm_ascension(p_trial_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype;
begin
  t := public._gm_teacher_trial(p_trial_id);
  return public._gm_ascension_payload(t.id, true);
end $$;

revoke all on function public.student_get_gm_ascension(bigint) from public, anon;
revoke all on function public.teacher_preview_gm_ascension(bigint) from public, anon;
grant execute on function public.student_get_gm_ascension(bigint) to authenticated;
grant execute on function public.teacher_preview_gm_ascension(bigint) to authenticated;
