-- =====================================================================
-- B.R.A.N.D 2.0 — PVP 편성 대결: 1~5경기 선택 (연습 경기용)
-- PVP_BOUTS_1TO5_20261228  (먼저 APPLY_PVP_LEAGUE_V1, V2 가 적용되어 있어야 한다)
-- =====================================================================
-- 서버에는 2026-12-28 에 이미 적용했다. 다시 실행해도 결과는 같다.
-- 경기 수 제한을 4·5 에서 1~5 로 넓히고, PVP 함수 2개만 새 내용으로 바꾼다. 다른 표와 기록은 건드리지 않는다.
-- 4·5경기의 동작은 그대로다. 나온 사람보다 경기 수가 적을 때만 새 규칙(고른 사람만 한 번씩 출전)을 쓴다.

alter table public.pvp_matchups
  drop constraint if exists pvp_matchups_bouts_pick_check,
  add constraint pvp_matchups_bouts_pick_check check (bouts_pick between 1 and 5);

-- 기본 순서: 경기 수가 나온 사람보다 적으면 순위 높은 사람부터 그 수만큼만 나간다
create or replace function public._pvp_default_order(p_classroom_id integer, p_guild_id integer, p_absent integer[], p_bouts integer)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with r as (select x.*, row_number() over (order by x.rnk) k from public._pvp_roster(p_classroom_id, p_guild_id, p_absent) x where x.present),
  e as (select student_id, row_number() over (order by rnk) x from r where usable >= 10),
  q as (
    select 0 grp, -x ord, student_id sid, 2 sq from e where x <= p_bouts - (select count(*) from r)
    union all select 1, -rnk, student_id, 1 from r where k <= p_bouts)
  select coalesce(jsonb_agg(jsonb_build_object('student_id', sid, 'squad_no', sq) order by grp, ord), '[]'::jsonb) from q;
$function$;

-- 순서 검사: 경기 수가 충분하면 전처럼 모두 한 번씩, 모자라면 두 번 출전 없이 고른 사람만
create or replace function public._pvp_order_ok(p_classroom_id integer, p_guild_id integer, p_absent integer[], p_bouts integer, p_order jsonb)
returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with r as (select * from public._pvp_roster(p_classroom_id, p_guild_id, p_absent) where present),
  o as (select (x->>'student_id')::int sid, (x->>'squad_no')::int sq from jsonb_array_elements(case when jsonb_typeof(p_order) = 'array' then p_order else '[]'::jsonb end) x)
  select (select count(*) from o) = p_bouts
     and (select count(distinct (sid, sq)) from o) = p_bouts
     and not exists (select 1 from o left join r on r.student_id = o.sid where r.student_id is null or o.sq not in (1,2) or (o.sq = 2 and r.usable < 10))
     and case when p_bouts < (select count(*) from r) then not exists (select 1 from o where o.sq = 2)
              else not exists (select 1 from r where not exists (select 1 from o where o.sid = r.student_id and o.sq = 1)) end;
$function$;
