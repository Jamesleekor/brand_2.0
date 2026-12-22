-- GM_ASCENSION_VOICE_20261222
-- 그랜드마스터 전직 연출: 찬가 목소리 버전(4종)을 학생마다 교사가 고른다 + 연출 정보에 '올해(학년도)'를 넣는다
--   sage    = 중후하고 묵직한 남성 (부희주)
--   knight  = 젊은 기사왕 — 패기 넘치고 용기 있는 남성
--   goddess = 아름다운 여신 — 깨끗하고 성스러운 여성
--   mercy   = 부드럽고 자애로운 여성
-- 고르지 않으면 순서대로: 7번째 sage → 8번째 knight → 9번째 goddess → 10번째 mercy
alter table public.grandmaster_trials
  add column if not exists ascension_voice text
  check (ascension_voice is null or ascension_voice in ('sage', 'knight', 'goddess', 'mercy'));

create or replace function public.teacher_set_gm_ascension_voice(p_trial_id bigint, p_voice text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare t public.grandmaster_trials%rowtype;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if p_voice is not null and p_voice not in ('sage', 'knight', 'goddess', 'mercy') then
    raise exception '알 수 없는 목소리 버전입니다.' using errcode = 'PGM20';
  end if;
  update public.grandmaster_trials set ascension_voice = p_voice, updated_at = now() where id = t.id;
  return jsonb_build_object('ok', true, 'trial_id', t.id, 'voice', p_voice);
end $function$;

revoke all on function public.teacher_set_gm_ascension_voice(bigint, text) from public, anon;
grant execute on function public.teacher_set_gm_ascension_voice(bigint, text) to authenticated;

-- 연출 정보: 기존 내용 그대로 + voice(목소리 버전), year(학년도) 추가
CREATE OR REPLACE FUNCTION public._gm_ascension_payload(p_trial_id bigint, p_is_preview boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  t public.grandmaster_trials%rowtype;
  v_s public.students%rowtype;
  v_ordinal integer;
  c_prior_grandmasters constant integer := 6;
  v_lineage jsonb;
  v_year integer;
begin
  select * into t from public.grandmaster_trials where id = p_trial_id;
  if t.id is null then return null; end if;
  select * into v_s from public.students where id = t.student_id;
  select school_year into v_year from public.classrooms where id = t.classroom_id;

  if t.status = 'PASSED' then
    select c_prior_grandmasters + count(*) into v_ordinal
    from public.grandmaster_trials g
    where g.classroom_id = t.classroom_id and g.status = 'PASSED'
      and g.promoted_at <= t.promoted_at;
  else
    select c_prior_grandmasters + count(*) + 1 into v_ordinal
    from public.grandmaster_trials g
    where g.classroom_id = t.classroom_id and g.status = 'PASSED';
  end if;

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
    'lineage', v_lineage,
    -- GM_ASCENSION_VOICE_20261222
    'voice', coalesce(t.ascension_voice, case v_ordinal when 7 then 'sage' when 8 then 'knight'
                                                      when 9 then 'goddess' when 10 then 'mercy' else 'sage' end),
    'voice_chosen', t.ascension_voice is not null,
    'year', coalesce(v_year, extract(year from coalesce(t.promoted_at, now()) at time zone 'Asia/Seoul')::int)
  );
end $function$;
