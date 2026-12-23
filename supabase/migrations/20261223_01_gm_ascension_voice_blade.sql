-- GM_ASCENSION_VOICE_20261223
-- 찬가 목소리 버전: 다섯 번째 'blade'(고독한 검사 · 남성) 추가 + 기본 배정 변경
--   7번째 sage(중후한 남성) · 8번째 goddess(여신) · 9번째 knight(젊은 기사왕) · 10번째 blade(고독한 검사)
--   (mercy 자애로운 여성은 선택지로만 남겨 둠)
alter table public.grandmaster_trials drop constraint if exists grandmaster_trials_ascension_voice_check;
alter table public.grandmaster_trials
  add constraint grandmaster_trials_ascension_voice_check
  check (ascension_voice is null or ascension_voice in ('sage', 'knight', 'goddess', 'mercy', 'blade'));

create or replace function public.teacher_set_gm_ascension_voice(p_trial_id bigint, p_voice text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare t public.grandmaster_trials%rowtype;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if p_voice is not null and p_voice not in ('sage', 'knight', 'goddess', 'mercy', 'blade') then
    raise exception '알 수 없는 목소리 버전입니다.' using errcode = 'PGM20';
  end if;
  update public.grandmaster_trials set ascension_voice = p_voice, updated_at = now() where id = t.id;
  return jsonb_build_object('ok', true, 'trial_id', t.id, 'voice', p_voice);
end $function$;

-- 연출 정보: 기본 목소리 배정만 바뀜 (나머지는 20261222_02 와 같다)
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
    -- GM_ASCENSION_VOICE_20261223: 8번째 여신 · 9번째 기사왕 · 10번째 고독한 검사 전용
    'voice', coalesce(t.ascension_voice, case v_ordinal when 7 then 'sage' when 8 then 'goddess'
                                                      when 9 then 'knight' when 10 then 'blade' else 'sage' end),
    'voice_chosen', t.ascension_voice is not null,
    'year', coalesce(v_year, extract(year from coalesce(t.promoted_at, now()) at time zone 'Asia/Seoul')::int)
  );
end $function$;
