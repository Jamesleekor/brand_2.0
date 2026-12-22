-- GM_ASCENSION_SEEN_20261222
-- 그랜드마스터 전직 연출: 학생이 한 번 '건너뛰기'(또는 끝까지 보기·닫기)를 하면 다시 뜨지 않게
-- 본 기록을 기기(브라우저)가 아니라 DB에 남긴다 → 새로고침·다른 크롬북으로 로그인해도 다시 안 뜬다.
create table if not exists public.grandmaster_ascension_views (
  student_id integer not null references public.students(id) on delete cascade,
  trial_id bigint not null references public.grandmaster_trials(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (student_id, trial_id)
);
alter table public.grandmaster_ascension_views enable row level security;
-- 정책 없음: 아래 함수로만 읽고 쓴다

-- 본 것으로 기록 (로그인한 학생 본인)
create or replace function public.student_mark_gm_ascension_seen(p_trial_id bigint)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare v_student integer := public.current_student_id();
begin
  if v_student is null then return; end if;
  if not exists (select 1 from public.grandmaster_trials t
                 where t.id = p_trial_id and t.classroom_id = public.current_classroom_id()) then
    return;
  end if;
  insert into public.grandmaster_ascension_views(student_id, trial_id) values (v_student, p_trial_id)
  on conflict (student_id, trial_id) do nothing;
end $function$;

-- 이미 본 전직 연출 목록 (시련 id)
create or replace function public.student_gm_ascension_seen_trials()
returns bigint[]
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(array_agg(v.trial_id), '{}'::bigint[])
  from public.grandmaster_ascension_views v
  where v.student_id = public.current_student_id();
$function$;

revoke all on function public.student_mark_gm_ascension_seen(bigint) from public, anon;
revoke all on function public.student_gm_ascension_seen_trials() from public, anon;
grant execute on function public.student_mark_gm_ascension_seen(bigint) to authenticated;
grant execute on function public.student_gm_ascension_seen_trials() to authenticated;
