-- =====================================================================
-- B.R.A.N.D 2.0 — PVP 편성 대결 (길드 대항전)
-- PVP_LEAGUE_V1_20261227
-- =====================================================================
-- 새 표 5개(pvp_events, pvp_days, pvp_matchups, pvp_squads, pvp_bouts)와 새 함수만 추가한다.
-- 기존 자산·편린·레이드·길드 표와 함수는 수정하지 않는다(읽기만 한다).
-- 예외 하나: 아스텔의 PVP 설명 문장에 '5번 칸 +37.5%'를 덧붙인다(맨 아래).
-- 승패를 정하는 난수(seed)는 편성 마감 때 서버가 뽑아 고정한다. 학생 기기에서는 결과를 만들거나 바꿀 수 없다.
-- 여러 번 실행해도 안전하다. 중간에 오류가 나면 아무것도 바뀌지 않는다(한 묶음).
-- =====================================================================
begin;
set local lock_timeout = '3s';

create table if not exists public.pvp_events (
  id bigint generated always as identity primary key,
  classroom_id integer not null,
  title text not null,
  match_type text not null default 'A' check (match_type in ('A')),
  audience text not null default 'TEST' check (audience in ('TEST','ALL')),   -- TEST: 선생님과 테스트 계정에만 보임
  status text not null default 'LIVE' check (status in ('LIVE','FINISHED')),
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index if not exists pvp_events_one_live on public.pvp_events (classroom_id, audience) where status = 'LIVE';

create table if not exists public.pvp_days (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.pvp_events(id) on delete cascade,
  day_no integer not null,
  label text not null,
  phase text not null default 'WAIT' check (phase in ('WAIT','OPEN','LOCKED','DONE')),
  due_at timestamptz,
  absent integer[] not null default '{}',
  locked_at timestamptz,
  unique (event_id, day_no)
);

create table if not exists public.pvp_matchups (
  id bigint generated always as identity primary key,
  day_id bigint not null references public.pvp_days(id) on delete cascade,
  seq integer not null,
  guild_a integer not null,
  guild_b integer not null,
  bouts_pick integer check (bouts_pick in (4,5)),   -- 교사가 직접 고른 경기 수(없으면 규칙대로)
  order_a jsonb,
  order_b jsonb,
  unique (day_id, seq),
  check (guild_a <> guild_b)
);

create table if not exists public.pvp_squads (
  id bigint generated always as identity primary key,
  day_id bigint not null references public.pvp_days(id) on delete cascade,
  student_id integer not null,
  squad_no integer not null check (squad_no in (1,2)),
  slots jsonb not null,
  auto boolean not null default false,
  submitted_at timestamptz not null default now(),
  unique (day_id, student_id, squad_no)
);

create table if not exists public.pvp_bouts (
  id bigint generated always as identity primary key,
  matchup_id bigint not null references public.pvp_matchups(id) on delete cascade,
  bout_no integer not null,
  student_a integer not null,
  student_b integer not null,
  squad_a integer not null,
  squad_b integer not null,
  slots_a jsonb not null,
  slots_b jsonb not null,
  seed bigint not null,
  status text not null default 'WAIT' check (status in ('WAIT','LIVE','DONE')),
  win integer check (win in (0,1)),
  result jsonb,
  started_at timestamptz,
  revealed_at timestamptz,
  unique (matchup_id, bout_no)
);

-- 직접 읽기·쓰기는 막고 아래 함수로만 드나든다
alter table public.pvp_events enable row level security;
alter table public.pvp_days enable row level security;
alter table public.pvp_matchups enable row level security;
alter table public.pvp_squads enable row level security;
alter table public.pvp_bouts enable row level security;
revoke all on public.pvp_events, public.pvp_days, public.pvp_matchups, public.pvp_squads, public.pvp_bouts from public, anon, authenticated;

-- ── 길드원과 대표 순위: 보유 편린 수 → 완성한 콜렉션 수 → 보유 편린의 가치(랭킹 화면과 같은 계산) ──
create or replace function public._pvp_roster(p_classroom_id integer, p_guild_id integer, p_absent integer[])
returns table (student_id integer, name text, owned integer, usable integer, completed integer, value bigint, present boolean, rnk integer)
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with m as (
    select s.id, s.name::text nm from public.guild_members gm join public.students s on s.id = gm.student_id
     where gm.guild_id = p_guild_id and gm.left_at is null and s.classroom_id = p_classroom_id and s.transferred_at is null
       and s.role::text in ('STUDENT','STUDENT_LEADER','GUARD') and not coalesce(s.is_test_account, false)
  ), o as (
    select m.id sid, sc.character_id cid, c.is_active and c.raid_power > 0 and c.character_uid <> 'CHAR-094' ok
      from m join public.student_characters sc on sc.student_id = m.id and sc.classroom_id = p_classroom_id and sc.is_owned
      join public.characters c on c.id = sc.character_id
  ), v as (
    select o.sid, count(*)::int n, count(*) filter (where o.ok)::int u,
           coalesce(sum((select case when ro.acquisition_mode = 'CRYSTAL' then ro.base_price_crystal else 0 end
                           from public.character_recruitment_offers ro where ro.classroom_id = p_classroom_id and ro.character_id = o.cid order by ro.id desc limit 1)), 0)::bigint val
      from o group by o.sid
  ), need as (
    select cc.id, count(*) c from public.character_collections cc join public.character_collection_members cm on cm.collection_id = cc.id and cm.is_active
     where cc.classroom_id = p_classroom_id and cc.is_active and cc.is_visible group by cc.id
  ), got as (
    select o.sid, cm.collection_id cid, count(*) c from o join public.character_collection_members cm on cm.character_id = o.cid and cm.is_active
      join need on need.id = cm.collection_id group by 1, 2
  ), k as (select got.sid, count(*)::int c from got join need on need.id = got.cid and need.c = got.c group by 1)
  select m.id, m.nm, coalesce(v.n,0), coalesce(v.u,0), coalesce(k.c,0), coalesce(v.val,0), not (m.id = any(p_absent)),
         (row_number() over (order by (m.id = any(p_absent)), coalesce(v.n,0) desc, coalesce(k.c,0) desc, coalesce(v.val,0) desc, m.nm, m.id))::int
    from m left join v on v.sid = m.id left join k on k.sid = m.id;
$function$;

-- 경기 수: 5명이 모두 나온 길드가 있으면 5경기 고정 → 교사가 고른 값 → 두 길드 정원이 모두 4명이면 4경기 → 5경기
create or replace function public._pvp_bout_count(p_classroom_id integer, p_absent integer[], p_a integer, p_b integer, p_pick integer)
returns integer
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with c as (
    select gm.guild_id g, count(*) n, count(*) filter (where not (s.id = any(p_absent))) here
      from public.guild_members gm join public.students s on s.id = gm.student_id
     where gm.guild_id in (p_a, p_b) and gm.left_at is null and s.classroom_id = p_classroom_id and s.transferred_at is null
       and s.role::text in ('STUDENT','STUDENT_LEADER','GUARD') and not coalesce(s.is_test_account, false) group by 1)
  select case when max(here) >= 5 then 5 when p_pick is not null then p_pick when max(n) <= 4 then 4 else 5 end from c;
$function$;

-- 대표가 순서를 내지 않았을 때 쓰는 기본 순서: 두 번 출전(순위 높은 사람부터) → 순위 낮은 사람부터 → 대표가 대장
create or replace function public._pvp_default_order(p_classroom_id integer, p_guild_id integer, p_absent integer[], p_bouts integer)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with r as (select * from public._pvp_roster(p_classroom_id, p_guild_id, p_absent) where present),
  e as (select student_id, row_number() over (order by rnk) x from r where usable >= 10),
  q as (
    select 0 grp, -x ord, student_id sid, 2 sq from e where x <= p_bouts - (select count(*) from r)
    union all select 1, -rnk, student_id, 1 from r)
  select coalesce(jsonb_agg(jsonb_build_object('student_id', sid, 'squad_no', sq) order by grp, ord), '[]'::jsonb) from q;
$function$;

create or replace function public._pvp_order_ok(p_classroom_id integer, p_guild_id integer, p_absent integer[], p_bouts integer, p_order jsonb)
returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with r as (select * from public._pvp_roster(p_classroom_id, p_guild_id, p_absent) where present),
  o as (select (x->>'student_id')::int sid, (x->>'squad_no')::int sq from jsonb_array_elements(case when jsonb_typeof(p_order) = 'array' then p_order else '[]'::jsonb end) x)
  select (select count(*) from o) = p_bouts
     and (select count(distinct (sid, sq)) from o) = p_bouts
     and not exists (select 1 from o left join r on r.student_id = o.sid where r.student_id is null or o.sq not in (1,2) or (o.sq = 2 and r.usable < 10))
     and not exists (select 1 from r where not exists (select 1 from o where o.sid = r.student_id and o.sq = 1));
$function$;

-- 편성 검사: 다섯 명, 칸과 편린이 겹치지 않고, 모두 본인이 가진 편린(미니 엘리제아 제외). 정리한 편성을 돌려주고, 잘못되면 null
create or replace function public._pvp_clean_slots(p_classroom_id integer, p_student_id integer, p_slots jsonb)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with x as (
    select (s->>'slot')::int slot, c.id cid
      from jsonb_array_elements(case when jsonb_typeof(p_slots) = 'array' then p_slots else '[]'::jsonb end) s
      join public.characters c on c.id = (s->>'character_id')::bigint and c.is_active and c.raid_power > 0 and c.character_uid <> 'CHAR-094'
      join public.student_characters sc on sc.character_id = c.id and sc.student_id = p_student_id and sc.classroom_id = p_classroom_id and sc.is_owned
     where (s->>'slot')::int between 1 and 9)
  select case when count(*) = 5 and count(distinct slot) = 5 and count(distinct cid) = 5 and jsonb_array_length(p_slots) = 5
              then jsonb_agg(jsonb_build_object('slot', slot, 'character_id', cid) order by slot) end from x;
$function$;

-- 편성을 내지 않은 사람: 지난 대결 편성 → 저장해 둔 레이드 스쿼드 → 부족한 칸은 공명력이 높은 편린으로 채운다
create or replace function public._pvp_auto_squad(p_classroom_id integer, p_student_id integer, p_squad_no integer, p_skip bigint[])
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_src jsonb; v_out jsonb := '[]'::jsonb; v_ids bigint[] := '{}'; v_cells integer[] := '{}'; r record; v_cell integer;
begin
  select s.slots into v_src from public.pvp_squads s join public.pvp_days d on d.id = s.day_id join public.pvp_events e on e.id = d.event_id
   where e.classroom_id = p_classroom_id and s.student_id = p_student_id and s.squad_no = p_squad_no and not s.auto order by s.submitted_at desc limit 1;
  if v_src is null then
    select jsonb_agg(jsonb_build_object('slot', q.slot_no, 'character_id', q.character_id)) into v_src from public.student_raid_squad_slots q
     where q.classroom_id = p_classroom_id and q.student_id = p_student_id and q.squad_no = p_squad_no;
  end if;
  for r in
    select z.slot, z.cid from (
      select (s->>'slot')::int slot, (s->>'character_id')::bigint cid, 0 grp, 0::bigint pw from jsonb_array_elements(coalesce(v_src, '[]'::jsonb)) s
      union all select null, c.id, 1, c.raid_power from public.student_characters sc join public.characters c on c.id = sc.character_id
       where sc.student_id = p_student_id and sc.classroom_id = p_classroom_id and sc.is_owned) z
    join public.characters c on c.id = z.cid and c.is_active and c.raid_power > 0 and c.character_uid <> 'CHAR-094'
    join public.student_characters o on o.character_id = z.cid and o.student_id = p_student_id and o.classroom_id = p_classroom_id and o.is_owned
    order by z.grp, z.pw desc, z.slot, z.cid
  loop
    exit when cardinality(v_ids) >= 5;
    continue when r.cid = any(v_ids) or r.cid = any(p_skip);
    if r.slot between 1 and 9 and not (r.slot = any(v_cells)) then v_cell := r.slot;
    else select x into v_cell from unnest(array[5,2,8,4,6,1,3,7,9]) with ordinality t(x, n) where not (x = any(v_cells)) order by n limit 1; end if;
    v_ids := v_ids || r.cid; v_cells := v_cells || v_cell;
    v_out := v_out || jsonb_build_object('slot', v_cell, 'character_id', r.cid);
  end loop;
  return case when cardinality(v_ids) = 5 then v_out end;
end;
$function$;

-- ── 화면 자료: 대결 목록. p_guild 가 있으면 학생용(시작하지 않은 상대 편성은 숨김), 없으면 교사용 ──
create or replace function public._pvp_matchups(p_event public.pvp_events, p_guild integer, p_teacher boolean)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'day_id', d.id, 'day_no', d.day_no, 'seq', m.seq, 'a', m.guild_a, 'b', m.guild_b,
      'bouts', case when d.phase in ('LOCKED','DONE') then (select count(*) from public.pvp_bouts b where b.matchup_id = m.id)
                    else public._pvp_bout_count(p_event.classroom_id, d.absent, m.guild_a, m.guild_b, m.bouts_pick) end,
      'bouts_pick', case when p_teacher then m.bouts_pick end,
      'order_a', case when p_teacher or p_guild = m.guild_a then m.order_a end,
      'order_b', case when p_teacher or p_guild = m.guild_b then m.order_b end,
      'ordered_a', m.order_a is not null, 'ordered_b', m.order_b is not null,
      'list', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', b.id, 'no', b.bout_no, 'status', b.status, 'ready', b.result is not null,
                  'win', case when b.status = 'DONE' then b.win end,
                  'end', case when b.status = 'DONE' then b.result->'end' end,
                  'seed', case when p_teacher then b.seed end,
                  'a', case when p_teacher or b.status <> 'WAIT' or p_guild = m.guild_a then jsonb_build_object('student_id', b.student_a, 'name', (select name from public.students where id = b.student_a), 'squad_no', b.squad_a, 'slots', b.slots_a) end,
                  'b', case when p_teacher or b.status <> 'WAIT' or p_guild = m.guild_b then jsonb_build_object('student_id', b.student_b, 'name', (select name from public.students where id = b.student_b), 'squad_no', b.squad_b, 'slots', b.slots_b) end
                ) order by b.bout_no), '[]'::jsonb) from public.pvp_bouts b where b.matchup_id = m.id)
    ) order by d.day_no, m.seq), '[]'::jsonb)
  from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where d.event_id = p_event.id;
$function$;

create or replace function public._pvp_common(p_event public.pvp_events)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'event', jsonb_build_object('id', p_event.id, 'title', p_event.title, 'match_type', p_event.match_type, 'audience', p_event.audience, 'status', p_event.status),
    'server_now', clock_timestamp(),
    'days', (select jsonb_agg(jsonb_build_object('id', d.id, 'day_no', d.day_no, 'label', d.label, 'phase', d.phase, 'due_at', d.due_at) order by d.day_no) from public.pvp_days d where d.event_id = p_event.id),
    'guilds', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'logo_url', g.logo_url) order by g.id), '[]'::jsonb) from public.guilds g
                where g.id in (select unnest(array[m.guild_a, m.guild_b]) from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where d.event_id = p_event.id)));
$function$;

-- 학생(또는 학생으로 미리 보는 선생님·테스트 계정)이 누구인지, 어느 대회인지 정한다
create or replace function public._pvp_actor(p_as integer, out o_student integer, out o_class integer, out o_can_pick boolean, out o_teacher boolean)
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_me public.students%rowtype;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = 'P0P01'; end if;
  o_teacher := public.is_teacher_or_admin();
  o_class := public.current_classroom_id();
  select * into v_me from public.students where user_id = auth.uid() and transferred_at is null order by id limit 1;
  o_can_pick := o_teacher or coalesce(v_me.is_test_account, false);
  if o_can_pick then
    select s.id into o_student from public.students s where s.id = p_as and s.classroom_id = o_class and s.transferred_at is null and not coalesce(s.is_test_account, false);
  else o_student := v_me.id; end if;
  if o_class is null then raise exception '학급 정보를 찾을 수 없어요.' using errcode = 'P0P02'; end if;
end;
$function$;

create or replace function public._pvp_event_for(p_class integer, p_can_pick boolean)
returns public.pvp_events
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select e from public.pvp_events e where e.classroom_id = p_class and (e.audience = 'ALL' or p_can_pick)
     and (e.status = 'LIVE' or (e.audience = 'ALL' and e.finished_at > now() - interval '7 days'))
   order by (e.status = 'LIVE') desc, (e.audience = 'TEST') desc, e.id desc limit 1;
$function$;

create or replace function public.pvp_state(p_as integer default null)
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare a record; v_e public.pvp_events; v_guild integer; v_day public.pvp_days%rowtype; v_out jsonb;
begin
  select * into a from public._pvp_actor(p_as);
  select * into v_e from public._pvp_event_for(a.o_class, a.o_can_pick);
  if v_e.id is null then return null; end if;
  v_out := public._pvp_common(v_e) || jsonb_build_object('can_pick', a.o_can_pick);
  if a.o_can_pick then
    v_out := v_out || jsonb_build_object('pick', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'guild_id', gm.guild_id) order by gm.guild_id, s.name), '[]'::jsonb)
      from public.guild_members gm join public.students s on s.id = gm.student_id
     where gm.left_at is null and s.classroom_id = a.o_class and s.transferred_at is null and not coalesce(s.is_test_account, false)
       and gm.guild_id in (select (g->>'id')::int from jsonb_array_elements(v_out->'guilds') g)));
  end if;
  select gm.guild_id into v_guild from public.guild_members gm where gm.student_id = a.o_student and gm.left_at is null
     and gm.guild_id in (select (g->>'id')::int from jsonb_array_elements(v_out->'guilds') g) order by gm.id desc limit 1;
  -- 지금 볼 날짜: 진행 중인 날 → 다음에 열릴 날 → 마지막 날
  select * into v_day from public.pvp_days d where d.event_id = v_e.id
   order by case d.phase when 'LOCKED' then 0 when 'OPEN' then 1 when 'WAIT' then 2 else 3 end, case when d.phase = 'DONE' then -d.day_no else d.day_no end limit 1;
  v_out := v_out || jsonb_build_object('day_id', v_day.id, 'matchups', public._pvp_matchups(v_e, v_guild, false),
    'me', case when v_guild is not null then jsonb_build_object('id', a.o_student, 'name', (select name from public.students where id = a.o_student), 'guild_id', v_guild) end);
  if v_guild is not null then
    v_out := v_out || jsonb_build_object(
      'owned', (select coalesce(jsonb_agg(c.id), '[]'::jsonb) from public.student_characters sc join public.characters c on c.id = sc.character_id and c.is_active and c.raid_power > 0 and c.character_uid <> 'CHAR-094'
                 where sc.student_id = a.o_student and sc.classroom_id = a.o_class and sc.is_owned),
      'members', (select jsonb_agg(to_jsonb(r) order by r.rnk) from public._pvp_roster(a.o_class, v_guild, v_day.absent) r),
      'squads', (select coalesce(jsonb_agg(jsonb_build_object('day_id', s.day_id, 'student_id', s.student_id, 'squad_no', s.squad_no, 'slots', s.slots, 'auto', s.auto, 'submitted_at', s.submitted_at)), '[]'::jsonb)
                   from public.pvp_squads s join public.pvp_days d on d.id = s.day_id
                  where d.event_id = v_e.id and s.student_id in (select gm.student_id from public.guild_members gm where gm.guild_id = v_guild and gm.left_at is null)),
      'defaults', (select coalesce(jsonb_object_agg(m.id, public._pvp_default_order(a.o_class, v_guild, v_day.absent, public._pvp_bout_count(a.o_class, v_day.absent, m.guild_a, m.guild_b, m.bouts_pick))), '{}'::jsonb)
                     from public.pvp_matchups m where m.day_id = v_day.id and v_guild in (m.guild_a, m.guild_b) and v_day.phase = 'OPEN'));
  end if;
  return v_out;
end;
$function$;

create or replace function public._pvp_open_day(p_event public.pvp_events, p_day_id bigint)
returns public.pvp_days
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_d public.pvp_days%rowtype;
begin
  select * into v_d from public.pvp_days where id = p_day_id and event_id = p_event.id for share;
  if v_d.id is null or p_event.status <> 'LIVE' then raise exception '대회를 찾을 수 없어요.' using errcode = 'P0001'; end if;
  if v_d.phase <> 'OPEN' then raise exception '지금은 편성을 받는 시간이 아니에요.' using errcode = 'P0001'; end if;
  if v_d.due_at is not null and now() > v_d.due_at + interval '5 seconds' then raise exception '편성 마감 시각이 지났어요.' using errcode = 'P0001'; end if;
  return v_d;
end;
$function$;

create or replace function public.pvp_submit_squad(p_day_id bigint, p_squad_no integer, p_slots jsonb, p_as integer default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare a record; v_e public.pvp_events; v_d public.pvp_days; v_slots jsonb; v_guild integer;
begin
  select * into a from public._pvp_actor(p_as);
  select * into v_e from public._pvp_event_for(a.o_class, a.o_can_pick);
  if a.o_can_pick and v_e.audience <> 'TEST' then raise exception '실제 대회에서는 다른 학생의 편성을 대신 낼 수 없어요.' using errcode = 'P0001'; end if;
  v_d := public._pvp_open_day(v_e, p_day_id);
  select gm.guild_id into v_guild from public.guild_members gm join public.pvp_matchups m on m.day_id = v_d.id and gm.guild_id in (m.guild_a, m.guild_b)
   where gm.student_id = a.o_student and gm.left_at is null limit 1;
  if v_guild is null then raise exception '이 대회에 나가는 길드원이 아니에요.' using errcode = 'P0001'; end if;
  if p_squad_no not in (1,2) then raise exception '스쿼드 번호가 잘못되었어요.' using errcode = 'P0001'; end if;
  v_slots := public._pvp_clean_slots(a.o_class, a.o_student, p_slots);
  if v_slots is null then raise exception '내가 가진 편린 5명을 서로 다른 칸에 배치해 주세요.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.pvp_squads s, jsonb_array_elements(s.slots) x, jsonb_array_elements(v_slots) y
              where s.day_id = v_d.id and s.student_id = a.o_student and s.squad_no <> p_squad_no and x->>'character_id' = y->>'character_id') then
    raise exception '다른 스쿼드에 넣은 편린은 다시 출전할 수 없어요.' using errcode = 'P0001';
  end if;
  insert into public.pvp_squads (day_id, student_id, squad_no, slots) values (v_d.id, a.o_student, p_squad_no, v_slots)
  on conflict (day_id, student_id, squad_no) do update set slots = excluded.slots, auto = false, submitted_at = now();
  return public.pvp_state(p_as);
end;
$function$;

-- p_order 가 null 이면 제출을 취소하고 다시 고친다
create or replace function public.pvp_submit_order(p_matchup_id bigint, p_order jsonb, p_as integer default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare a record; v_e public.pvp_events; v_d public.pvp_days; v_m public.pvp_matchups%rowtype; v_guild integer; v_n integer; v_order jsonb;
begin
  select * into a from public._pvp_actor(p_as);
  select * into v_e from public._pvp_event_for(a.o_class, a.o_can_pick);
  if a.o_can_pick and v_e.audience <> 'TEST' then raise exception '실제 대회에서는 다른 학생의 순서를 대신 낼 수 없어요.' using errcode = 'P0001'; end if;
  select * into v_m from public.pvp_matchups where id = p_matchup_id;
  v_d := public._pvp_open_day(v_e, v_m.day_id);
  select gm.guild_id into v_guild from public.guild_members gm where gm.student_id = a.o_student and gm.left_at is null and gm.guild_id in (v_m.guild_a, v_m.guild_b) limit 1;
  if v_guild is null then raise exception '우리 길드의 대결이 아니에요.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public._pvp_roster(a.o_class, v_guild, v_d.absent) r where r.student_id = a.o_student and r.rnk = 1 and r.present) then
    raise exception '출전 순서는 길드 대표만 낼 수 있어요.' using errcode = 'P0001';
  end if;
  if p_order is not null and jsonb_typeof(p_order) <> 'null' then
    v_n := public._pvp_bout_count(a.o_class, v_d.absent, v_m.guild_a, v_m.guild_b, v_m.bouts_pick);
    if not public._pvp_order_ok(a.o_class, v_guild, v_d.absent, v_n, p_order) then
      raise exception '출전 순서를 다시 확인해 주세요. 모두 한 번씩은 나가야 하고, 두 번 나가려면 편린이 10명 이상 필요해요.' using errcode = 'P0001';
    end if;
    select jsonb_agg(jsonb_build_object('student_id', (x->>'student_id')::int, 'squad_no', (x->>'squad_no')::int) order by n) into v_order from jsonb_array_elements(p_order) with ordinality t(x, n);
  end if;
  if v_guild = v_m.guild_a then update public.pvp_matchups set order_a = v_order where id = v_m.id;
  else update public.pvp_matchups set order_b = v_order where id = v_m.id; end if;
  return public.pvp_state(p_as);
end;
$function$;

-- 끝난 경기의 전투 기록
create or replace function public.pvp_bout_report(p_bout_id bigint)
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare a record; v jsonb;
begin
  select * into a from public._pvp_actor(null);
  select jsonb_build_object('id', b.id, 'win', b.win, 'result', b.result) into v
    from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id join public.pvp_days d on d.id = m.day_id join public.pvp_events e on e.id = d.event_id
   where b.id = p_bout_id and b.status = 'DONE' and e.classroom_id = a.o_class and (e.audience = 'ALL' or a.o_can_pick);
  if v is null then raise exception '아직 공개되지 않은 경기예요.' using errcode = 'P0001'; end if;
  return v;
end;
$function$;

-- ── 교사 ──
create or replace function public.pvp_teacher_state(p_event_id bigint default null)
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_e public.pvp_events; v_class integer := public.current_classroom_id(); v_list jsonb;
begin
  perform public.ensure_teacher_role();
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'audience', e.audience, 'status', e.status) order by e.id desc), '[]'::jsonb) into v_list from public.pvp_events e where e.classroom_id = v_class;
  select * into v_e from public.pvp_events e where e.classroom_id = v_class and (p_event_id is null or e.id = p_event_id) order by (e.status = 'LIVE') desc, e.id desc limit 1;
  if v_e.id is null then
    return jsonb_build_object('events', v_list, 'event', null, 'guilds', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'logo_url', g.logo_url) order by g.id), '[]'::jsonb)
      from public.guilds g join public.guild_seasons gs on gs.id = g.season_id and gs.is_active where g.classroom_id = v_class and g.is_active
       and exists (select 1 from public.guild_members m join public.students s on s.id = m.student_id where m.guild_id = g.id and m.left_at is null and s.transferred_at is null and not coalesce(s.is_test_account, false))));
  end if;
  return public._pvp_common(v_e) || jsonb_build_object('events', v_list, 'matchups', public._pvp_matchups(v_e, null, true),
    'rosters', (select coalesce(jsonb_object_agg(d.id::text, (select jsonb_agg(to_jsonb(r) || jsonb_build_object('guild_id', g.id) order by g.id, r.rnk)
                   from (select distinct unnest(array[m.guild_a, m.guild_b]) id from public.pvp_matchups m where m.day_id = d.id) g, lateral public._pvp_roster(v_class, g.id, d.absent) r)), '{}'::jsonb)
                  from public.pvp_days d where d.event_id = v_e.id),
    'squads', (select coalesce(jsonb_agg(jsonb_build_object('day_id', s.day_id, 'student_id', s.student_id, 'squad_no', s.squad_no, 'auto', s.auto, 'slots', s.slots)), '[]'::jsonb)
                 from public.pvp_squads s join public.pvp_days d on d.id = s.day_id where d.event_id = v_e.id));
end;
$function$;

-- p_days: [{"label":"1일차","due_at":"...","pairs":[[12,13],[14,15]]}, ...]
create or replace function public.pvp_teacher_create(p_title text, p_audience text, p_days jsonb)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_class integer := public.current_classroom_id(); v_id bigint; v_day bigint; d jsonb; p jsonb; i integer := 0; k integer;
begin
  perform public.ensure_teacher_role();
  if exists (select 1 from public.pvp_events where classroom_id = v_class and audience = p_audience and status = 'LIVE') then
    raise exception '이미 진행 중인 대회가 있어요. 먼저 끝내거나 지워 주세요.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 5 then raise exception '대회 날짜를 정해 주세요.' using errcode = 'P0001'; end if;
  insert into public.pvp_events (classroom_id, title, audience, created_by) values (v_class, coalesce(nullif(trim(p_title), ''), 'PVP 대회'), p_audience, auth.uid()) returning id into v_id;
  for d in select * from jsonb_array_elements(p_days) loop
    i := i + 1; k := 0;
    insert into public.pvp_days (event_id, day_no, label, due_at) values (v_id, i, coalesce(nullif(d->>'label', ''), i || '일차'), (d->>'due_at')::timestamptz) returning id into v_day;
    for p in select * from jsonb_array_elements(d->'pairs') loop
      k := k + 1;
      if (select count(*) from public.guilds g where g.classroom_id = v_class and g.is_active and g.id in ((p->>0)::int, (p->>1)::int)) <> 2 then raise exception '대진의 길드를 찾을 수 없어요.' using errcode = 'P0001'; end if;
      insert into public.pvp_matchups (day_id, seq, guild_a, guild_b) values (v_day, k, (p->>0)::int, (p->>1)::int);
    end loop;
    if k = 0 then raise exception '대진이 비어 있는 날이 있어요.' using errcode = 'P0001'; end if;
  end loop;
  return public.pvp_teacher_state(v_id);
end;
$function$;

-- OPEN 편성 받기 시작 · DUE 마감 시각 · ABSENT 결석 · BOUTS 경기 수 · LOCK 마감 · REOPEN 마감 취소 · START 중계 시작 · REVEAL 결과 공개
-- DAY_DONE 하루 끝 · PUBLISH 학생에게 공개 · FINISH 대회 끝 · DELETE 지우기
create or replace function public.pvp_teacher_control(p_event_id bigint, p_action text, p_id bigint default null, p_value jsonb default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_e public.pvp_events%rowtype; v_d public.pvp_days%rowtype; v_m public.pvp_matchups%rowtype; v_b public.pvp_bouts%rowtype;
  v_class integer := public.current_classroom_id(); v_n integer; v_oa jsonb; v_ob jsonb; v_abs integer[]; r record; v_slots jsonb; v_skip bigint[]; i integer;
begin
  perform public.ensure_teacher_role();
  select * into v_e from public.pvp_events where id = p_event_id and classroom_id = v_class for update;
  if v_e.id is null then raise exception '대회를 찾을 수 없어요.' using errcode = 'P0001'; end if;
  if p_action = 'DELETE' then delete from public.pvp_events where id = v_e.id; return public.pvp_teacher_state(null); end if;
  if v_e.status <> 'LIVE' then raise exception '이미 끝난 대회예요.' using errcode = 'P0001'; end if;

  if p_action in ('OPEN','DUE','ABSENT','LOCK','REOPEN','DAY_DONE') then
    select * into v_d from public.pvp_days where id = p_id and event_id = v_e.id for update;
    if v_d.id is null then raise exception '대회 날짜를 찾을 수 없어요.' using errcode = 'P0001'; end if;
  end if;

  if p_action = 'PUBLISH' then
    if exists (select 1 from public.pvp_events where classroom_id = v_class and audience = 'ALL' and status = 'LIVE' and id <> v_e.id) then raise exception '학생에게 공개된 다른 대회가 있어요. 먼저 끝내 주세요.' using errcode = 'P0001'; end if;
    update public.pvp_events set audience = 'ALL' where id = v_e.id;
  elsif p_action = 'FINISH' then
    update public.pvp_events set status = 'FINISHED', finished_at = now() where id = v_e.id;
  elsif p_action = 'OPEN' then
    if v_d.phase <> 'WAIT' then raise exception '이미 시작한 날이에요.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.pvp_days where event_id = v_e.id and phase in ('OPEN','LOCKED')) then raise exception '진행 중인 날을 먼저 끝내 주세요.' using errcode = 'P0001'; end if;
    update public.pvp_days set phase = 'OPEN' where id = v_d.id;
  elsif p_action = 'DUE' then
    update public.pvp_days set due_at = (p_value #>> '{}')::timestamptz where id = v_d.id;
  elsif p_action = 'ABSENT' then
    if v_d.phase not in ('WAIT','OPEN') then raise exception '편성을 마감한 뒤에는 결석을 바꿀 수 없어요. 먼저 마감을 취소해 주세요.' using errcode = 'P0001'; end if;
    select coalesce(array_agg(distinct x::int), '{}') into v_abs from jsonb_array_elements_text(p_value) x;
    update public.pvp_days set absent = v_abs where id = v_d.id;
    -- 인원이 달라져 맞지 않게 된 출전 순서는 다시 받는다
    for v_m in select * from public.pvp_matchups where day_id = v_d.id loop
      v_n := public._pvp_bout_count(v_class, v_abs, v_m.guild_a, v_m.guild_b, v_m.bouts_pick);
      update public.pvp_matchups set order_a = case when order_a is not null and public._pvp_order_ok(v_class, guild_a, v_abs, v_n, order_a) then order_a end,
                                     order_b = case when order_b is not null and public._pvp_order_ok(v_class, guild_b, v_abs, v_n, order_b) then order_b end where id = v_m.id;
    end loop;
  elsif p_action = 'BOUTS' then
    select m.* into v_m from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where m.id = p_id and d.event_id = v_e.id and d.phase in ('WAIT','OPEN') for update of m;
    if v_m.id is null then raise exception '지금은 경기 수를 바꿀 수 없어요.' using errcode = 'P0001'; end if;
    update public.pvp_matchups set bouts_pick = (p_value #>> '{}')::int, order_a = null, order_b = null where id = v_m.id;
  elsif p_action = 'LOCK' then
    if v_d.phase <> 'OPEN' then raise exception '편성을 받고 있는 날이 아니에요.' using errcode = 'P0001'; end if;
    for v_m in select * from public.pvp_matchups where day_id = v_d.id order by seq loop
      v_n := public._pvp_bout_count(v_class, v_d.absent, v_m.guild_a, v_m.guild_b, v_m.bouts_pick);
      v_oa := case when v_m.order_a is not null and public._pvp_order_ok(v_class, v_m.guild_a, v_d.absent, v_n, v_m.order_a) then v_m.order_a else public._pvp_default_order(v_class, v_m.guild_a, v_d.absent, v_n) end;
      v_ob := case when v_m.order_b is not null and public._pvp_order_ok(v_class, v_m.guild_b, v_d.absent, v_n, v_m.order_b) then v_m.order_b else public._pvp_default_order(v_class, v_m.guild_b, v_d.absent, v_n) end;
      if jsonb_array_length(v_oa) <> v_n or jsonb_array_length(v_ob) <> v_n then
        raise exception '% 대 % 경기에 나갈 사람이 모자라요. 결석과 경기 수를 확인해 주세요.', (select name from public.guilds where id = v_m.guild_a), (select name from public.guilds where id = v_m.guild_b) using errcode = 'P0001';
      end if;
      -- 내지 않은 편성을 채운다(스쿼드 1부터)
      for r in select distinct (x->>'student_id')::int sid, (x->>'squad_no')::int sq from jsonb_array_elements(v_oa || v_ob) x order by 2, 1 loop
        select s.slots into v_slots from public.pvp_squads s where s.day_id = v_d.id and s.student_id = r.sid and s.squad_no = r.sq;
        if v_slots is null or public._pvp_clean_slots(v_class, r.sid, v_slots) is null then
          select coalesce(array_agg((y->>'character_id')::bigint), '{}') into v_skip from public.pvp_squads s, jsonb_array_elements(s.slots) y where s.day_id = v_d.id and s.student_id = r.sid and s.squad_no <> r.sq;
          v_slots := public._pvp_auto_squad(v_class, r.sid, r.sq, v_skip);
          if v_slots is null then raise exception '% 학생은 출전할 편린이 모자라요.', (select name from public.students where id = r.sid) using errcode = 'P0001'; end if;
          insert into public.pvp_squads (day_id, student_id, squad_no, slots, auto) values (v_d.id, r.sid, r.sq, v_slots, true)
          on conflict (day_id, student_id, squad_no) do update set slots = excluded.slots, auto = true;
        end if;
      end loop;
      for i in 1..v_n loop
        insert into public.pvp_bouts (matchup_id, bout_no, student_a, squad_a, student_b, squad_b, slots_a, slots_b, seed)
        select v_m.id, i, a.sid, a.sq, b.sid, b.sq, sa.slots, sb.slots, floor(random() * 2000000000)::bigint + 1
          from (select (v_oa->(i-1)->>'student_id')::int sid, (v_oa->(i-1)->>'squad_no')::int sq) a, (select (v_ob->(i-1)->>'student_id')::int sid, (v_ob->(i-1)->>'squad_no')::int sq) b,
               public.pvp_squads sa, public.pvp_squads sb
         where sa.day_id = v_d.id and sa.student_id = a.sid and sa.squad_no = a.sq and sb.day_id = v_d.id and sb.student_id = b.sid and sb.squad_no = b.sq;
      end loop;
    end loop;
    update public.pvp_days set phase = 'LOCKED', locked_at = now() where id = v_d.id;
  elsif p_action = 'REOPEN' then
    if v_d.phase <> 'LOCKED' or exists (select 1 from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id where m.day_id = v_d.id and b.status <> 'WAIT') then
      raise exception '이미 경기를 시작해서 되돌릴 수 없어요.' using errcode = 'P0001';
    end if;
    delete from public.pvp_bouts b using public.pvp_matchups m where m.id = b.matchup_id and m.day_id = v_d.id;
    delete from public.pvp_squads where day_id = v_d.id and auto;
    update public.pvp_days set phase = 'OPEN', locked_at = null where id = v_d.id;
  elsif p_action = 'DAY_DONE' then
    if v_d.phase <> 'LOCKED' or exists (select 1 from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id where m.day_id = v_d.id and b.status <> 'DONE') then
      raise exception '아직 끝나지 않은 경기가 있어요.' using errcode = 'P0001';
    end if;
    update public.pvp_days set phase = 'DONE' where id = v_d.id;
  elsif p_action in ('START','REVEAL') then
    select b.* into v_b from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id join public.pvp_days d on d.id = m.day_id
     where b.id = p_id and d.event_id = v_e.id and d.phase = 'LOCKED' for update of b;
    if v_b.id is null then raise exception '진행할 수 있는 경기가 아니에요.' using errcode = 'P0001'; end if;
    if v_b.result is null then raise exception '아직 전투를 계산하지 못했어요. 잠시 뒤 다시 눌러 주세요.' using errcode = 'P0001'; end if;
    if v_b.status = 'WAIT' or (p_action = 'REVEAL' and v_b.status = 'LIVE') then
      update public.pvp_bouts set status = case when p_action = 'START' then 'LIVE' else 'DONE' end, started_at = coalesce(started_at, now()),
             revealed_at = case when p_action = 'REVEAL' then now() end where id = v_b.id;
    end if;
  else raise exception '알 수 없는 동작이에요.' using errcode = 'P0001';
  end if;
  return public.pvp_teacher_state(v_e.id);
end;
$function$;

-- 선생님 화면이 서버의 난수와 편성으로 계산한 결과를 한 번만 저장한다. 이미 저장된 경기는 바뀌지 않는다
create or replace function public.pvp_teacher_save_results(p_event_id bigint, p_results jsonb)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  perform public.ensure_teacher_role();
  update public.pvp_bouts b set win = (x->>'win')::int, result = x->'result'
    from jsonb_array_elements(p_results) x, public.pvp_matchups m, public.pvp_days d, public.pvp_events e
   where b.id = (x->>'id')::bigint and m.id = b.matchup_id and d.id = m.day_id and e.id = d.event_id and e.id = p_event_id
     and e.classroom_id = public.current_classroom_id() and d.phase = 'LOCKED' and b.result is null
     and (x->>'win')::int in (0,1) and jsonb_typeof(x->'result') = 'object';
  return public.pvp_teacher_state(p_event_id);
end;
$function$;

do $acl$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'pvp\_%' or p.proname like '\_pvp\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'pvp\_%' loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$acl$;

-- 아스텔: PVP에서도 5번 칸 +37.5% 유지(2026-12-26 확정)
update public.character_raid_passives
   set pvp_description = pvp_description || ' 아스텔이 5번 칸(한가운데)에 있으면 아스텔의 공명력이 37.5% 증가합니다.', updated_at = now()
 where character_id = 22 and skill_name = '중심의 별' and pvp_description is not null and pvp_description not like '%37.5%';

commit;
notify pgrst, 'reload schema';
