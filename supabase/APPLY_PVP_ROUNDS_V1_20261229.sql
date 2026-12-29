-- =====================================================================
-- B.R.A.N.D 2.0 — PVP 편성 대결: 상대가 바뀔 때마다 편성 새로 받기 (라운드)
-- PVP_ROUNDS_V1_20261229  (먼저 LEAGUE_V1, V2, BOUTS_1TO5 가 적용되어 있어야 한다)
-- =====================================================================
-- 서버에는 2026-12-29 에 이미 적용했다. 다시 실행해도 결과는 같다.
-- 표와 기록은 지우지 않는다. 칸 1개(pvp_days.grp)를 더하고, 스쿼드 번호를 3까지 넓히고, PVP 함수를 새 내용으로 바꾼다.
-- 1) 같은 grp 의 날(라운드)들은 하루로 친다. 한 라운드를 마치면 같은 하루의 다음 라운드가 바로 열린다.
-- 2) 편린은 하루 동안 '한 상대와 붙을 때 내가 나가는 횟수'만큼 쓸 수 있다. 부전승으로 싸우지 않은 편성은 세지 않는다.
-- 3) 더 쓸 수 있는 편린이 5명보다 적으면 모자란 만큼만 이미 다 쓴 편린을 다시 쓸 수 있다.
-- 4) 똑같은 5명으로 된 스쿼드는 하루에 한 번만 낼 수 있다(쓸 수 있는 편린이 5명뿐이면 예외).
-- 5) 인원이 많이 모자라면 한 사람이 세 번까지 나갈 수 있다. 두 번 이상 나가려면 편린 6명이 필요하다(전에는 10명).

alter table public.pvp_days add column if not exists grp integer;
comment on column public.pvp_days.grp is '같은 값이면 같은 하루의 라운드. 비어 있으면 day_no 로 본다';
alter table public.pvp_squads drop constraint if exists pvp_squads_squad_no_check, add constraint pvp_squads_squad_no_check check (squad_no between 1 and 3);

-- 이 날 한 상대와 붙을 때 이 학생이 나가는 횟수(순서를 아직 내지 않았으면 기본 순서 기준)
create or replace function public._pvp_times(p_class integer, p_day public.pvp_days, p_student integer)
returns integer
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(max((select count(*) from jsonb_array_elements(coalesce(z.o, public._pvp_default_order(p_class, z.g, p_day.absent, public._pvp_bout_count(p_class, p_day.absent, z.a, z.b, z.p)))) x where (x->>'student_id')::int = p_student)), 0)::int
    from (select m.guild_a a, m.guild_b b, m.bouts_pick p, gm.guild_id g, case when gm.guild_id = m.guild_a then m.order_a else m.order_b end o
            from public.pvp_matchups m join public.guild_members gm on gm.guild_id in (m.guild_a, m.guild_b) and gm.student_id = p_student and gm.left_at is null
           where m.day_id = p_day.id) z;
$function$;

-- 낼 수 있는 편성이면 null, 아니면 이유. 화면(src/features/pvp/pvpModel.ts 의 squadUse)과 같은 규칙이다
create or replace function public._pvp_squad_problem(p_class integer, p_student integer, p_day public.pvp_days, p_no integer, p_slots jsonb)
returns text
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_times integer := public._pvp_times(p_class, p_day, p_student); v_limit integer; v_ids bigint[]; v_own bigint[]; v_full bigint[]; v_sets jsonb; v_bad integer; v_left integer;
begin
  select array_agg((x->>'character_id')::bigint order by (x->>'character_id')::bigint) into v_ids from jsonb_array_elements(p_slots) x;
  select coalesce(array_agg(c.id), '{}') into v_own from public.student_characters sc join public.characters c on c.id = sc.character_id and c.is_active and c.raid_power > 0 and c.character_uid <> 'CHAR-094'
   where sc.student_id = p_student and sc.classroom_id = p_class and sc.is_owned;
  with past as (  -- 같은 하루의 앞 라운드에서 실제로 싸운 편성
    select b.matchup_id mid, case when b.student_a = p_student then b.slots_a else b.slots_b end s, b.result->>'forfeit' f
      from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id join public.pvp_days d on d.id = m.day_id
     where d.event_id = p_day.event_id and d.id <> p_day.id and coalesce(d.grp, d.day_no) = coalesce(p_day.grp, p_day.day_no) and d.phase in ('LOCKED','DONE') and p_student in (b.student_a, b.student_b)),
  other as (  -- 이번에 함께 나갈 내 다른 스쿼드
    select q.slots s from public.pvp_squads q where q.day_id = p_day.id and q.student_id = p_student and q.squad_no <> p_no and q.squad_no <= v_times),
  sets as (select s from past where f is null union all select s from other),
  lim as (select greatest(v_times, p_no, coalesce((select max(n) from (select count(*) n from past group by mid) t), 1)) n)
  select lim.n,
         (select coalesce(array_agg(cid), '{}') from (select (x->>'character_id')::bigint cid from sets, jsonb_array_elements(sets.s) x group by 1 having count(*) >= lim.n) u),
         (select coalesce(jsonb_agg((select jsonb_agg((x->>'character_id')::bigint order by (x->>'character_id')::bigint) from jsonb_array_elements(sets.s) x)), '[]'::jsonb) from sets)
    into v_limit, v_full, v_sets from lim;
  select count(*) into v_bad from unnest(v_ids) i where i = any(v_full);
  select count(*) into v_left from unnest(v_own) i where not (i = any(v_full));
  if v_bad > greatest(0, 5 - v_left) then
    if v_left >= 5 then return format('오늘 이미 %s 쓴 편린이 있어요. 다른 편린으로 바꿔 주세요.', case v_limit when 1 then '한 번' when 2 then '두 번' else '세 번' end); end if;
    return format('아직 더 쓸 수 있는 편린 %s명을 모두 넣어야, 이미 쓴 편린으로 남은 자리를 채울 수 있어요.', v_left);
  end if;
  if cardinality(v_own) > 5 and not (v_left = 5 and v_bad = 0) and v_sets @> jsonb_build_array(to_jsonb(v_ids)) then return '오늘 이미 쓴 스쿼드와 똑같은 5명이에요. 한 명 이상 바꿔 주세요.'; end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public._pvp_common(p_event pvp_events)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'event', jsonb_build_object('id', p_event.id, 'title', p_event.title, 'match_type', p_event.match_type, 'audience', p_event.audience, 'status', p_event.status),
    'server_now', clock_timestamp(),
    'days', (select jsonb_agg(jsonb_build_object('id', d.id, 'day_no', d.day_no, 'label', d.label, 'grp', coalesce(d.grp, d.day_no), 'phase', d.phase, 'due_at', d.due_at) order by d.day_no) from public.pvp_days d where d.event_id = p_event.id),
    'guilds', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'logo_url', g.logo_url) order by g.id), '[]'::jsonb) from public.guilds g
                where g.id in (select unnest(array[m.guild_a, m.guild_b]) from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where d.event_id = p_event.id)));
$function$;

-- 기본 순서: 모자란 자리는 순위 높은 사람부터 한 번씩 더, 그래도 모자라면 한 번 더
create or replace function public._pvp_default_order(p_classroom_id integer, p_guild_id integer, p_absent integer[], p_bouts integer)
returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with r as (select x.*, row_number() over (order by x.rnk) k from public._pvp_roster(p_classroom_id, p_guild_id, p_absent) x where x.present),
  e as (select student_id, row_number() over (order by rnk) x, count(*) over () n from r where usable >= 6),
  q as (
    select 3 - s.sq grp, -x ord, student_id sid, s.sq from e, (values (2), (3)) s(sq) where (s.sq - 2) * n + x <= p_bouts - (select count(*) from r)
    union all select 2, -rnk, student_id, 1 from r where k <= p_bouts)
  select coalesce(jsonb_agg(jsonb_build_object('student_id', sid, 'squad_no', sq) order by grp, ord), '[]'::jsonb) from q;
$function$;

-- 순서 검사: 스쿼드는 1번부터 차례로 쓰고, 세 번 출전은 두 번씩으로도 자리가 모자랄 때만
create or replace function public._pvp_order_ok(p_classroom_id integer, p_guild_id integer, p_absent integer[], p_bouts integer, p_order jsonb)
returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with r as (select * from public._pvp_roster(p_classroom_id, p_guild_id, p_absent) where present),
  o as (select (x->>'student_id')::int sid, (x->>'squad_no')::int sq from jsonb_array_elements(case when jsonb_typeof(p_order) = 'array' then p_order else '[]'::jsonb end) x),
  w as (select case when p_bouts > (select count(*) from r) + (select count(*) from r where usable >= 6) then 3 else 2 end mx)
  select (select count(*) from o) = p_bouts
     and (select count(distinct (sid, sq)) from o) = p_bouts
     and not exists (select 1 from o cross join w left join r on r.student_id = o.sid where r.student_id is null or o.sq is null or o.sq not between 1 and w.mx or (o.sq > 1 and r.usable < 6))
     and not exists (select 1 from o where o.sq > 1 and not exists (select 1 from o p where p.sid = o.sid and p.sq = o.sq - 1))
     and case when p_bouts < (select count(*) from r) then not exists (select 1 from o where o.sq > 1)
              else not exists (select 1 from r where not exists (select 1 from o where o.sid = r.student_id and o.sq = 1)) end;
$function$;

CREATE OR REPLACE FUNCTION public.pvp_submit_order(p_matchup_id bigint, p_order jsonb, p_as integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      raise exception '출전 순서를 다시 확인해 주세요. 모두 한 번씩은 나가야 하고, 두 번 이상 나가려면 편린이 6명 이상 필요해요.' using errcode = 'P0001';
    end if;
    select jsonb_agg(jsonb_build_object('student_id', (x->>'student_id')::int, 'squad_no', (x->>'squad_no')::int) order by n) into v_order from jsonb_array_elements(p_order) with ordinality t(x, n);
  end if;
  if v_guild = v_m.guild_a then update public.pvp_matchups set order_a = v_order, reset_a = false where id = v_m.id;
  else update public.pvp_matchups set order_b = v_order, reset_b = false where id = v_m.id; end if;
  return public.pvp_state(p_as);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pvp_submit_squad(p_day_id bigint, p_squad_no integer, p_slots jsonb, p_as integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a record; v_e public.pvp_events; v_d public.pvp_days; v_slots jsonb; v_guild integer; v_why text;
begin
  select * into a from public._pvp_actor(p_as);
  select * into v_e from public._pvp_event_for(a.o_class, a.o_can_pick);
  if a.o_can_pick and v_e.audience <> 'TEST' then raise exception '실제 대회에서는 다른 학생의 편성을 대신 낼 수 없어요.' using errcode = 'P0001'; end if;
  v_d := public._pvp_open_day(v_e, p_day_id);
  select gm.guild_id into v_guild from public.guild_members gm join public.pvp_matchups m on m.day_id = v_d.id and gm.guild_id in (m.guild_a, m.guild_b)
   where gm.student_id = a.o_student and gm.left_at is null limit 1;
  if v_guild is null then raise exception '이 대회에 나가는 길드원이 아니에요.' using errcode = 'P0001'; end if;
  if p_squad_no is null or p_squad_no not in (1,2,3) then raise exception '스쿼드 번호가 잘못되었어요.' using errcode = 'P0001'; end if;
  v_slots := public._pvp_clean_slots(a.o_class, a.o_student, p_slots);
  if v_slots is null then raise exception '내가 가진 편린 5명을 서로 다른 칸에 배치해 주세요.' using errcode = 'P0001'; end if;
  v_why := public._pvp_squad_problem(a.o_class, a.o_student, v_d, p_squad_no, v_slots);
  if v_why is not null then raise exception '%', v_why using errcode = 'P0001'; end if;
  insert into public.pvp_squads (day_id, student_id, squad_no, slots) values (v_d.id, a.o_student, p_squad_no, v_slots)
  on conflict (day_id, student_id, squad_no) do update set slots = excluded.slots, auto = false, submitted_at = now();
  return public.pvp_state(p_as);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pvp_teacher_create(p_title text, p_audience text, p_days jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_class integer := public.current_classroom_id(); v_id bigint; v_day bigint; d jsonb; p jsonb; i integer := 0; k integer;
begin
  perform public.ensure_teacher_role();
  if exists (select 1 from public.pvp_events where classroom_id = v_class and audience = p_audience and status = 'LIVE') then
    raise exception '이미 진행 중인 대회가 있어요. 먼저 끝내거나 지워 주세요.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 10 then raise exception '대회 날짜를 정해 주세요.' using errcode = 'P0001'; end if;
  insert into public.pvp_events (classroom_id, title, audience, created_by) values (v_class, coalesce(nullif(trim(p_title), ''), 'PVP 대회'), p_audience, auth.uid()) returning id into v_id;
  for d in select * from jsonb_array_elements(p_days) loop
    i := i + 1; k := 0;
    insert into public.pvp_days (event_id, day_no, label, due_at, grp) values (v_id, i, coalesce(nullif(d->>'label', ''), i || '일차'), (d->>'due_at')::timestamptz, (d->>'grp')::int) returning id into v_day;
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

CREATE OR REPLACE FUNCTION public.pvp_teacher_control(p_event_id bigint, p_action text, p_id bigint DEFAULT NULL::bigint, p_value jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_e public.pvp_events%rowtype; v_d public.pvp_days%rowtype; v_m public.pvp_matchups%rowtype; v_b public.pvp_bouts%rowtype;
  v_class integer := public.current_classroom_id(); v_n integer; v_oa jsonb; v_ob jsonb; v_abs integer[]; r record; v_slots jsonb; v_skip bigint[];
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
    -- 이 라운드에 나오지 않는 길드의 결석은 그대로 둔다(다음 라운드가 이어받는다)
    select coalesce(array_agg(distinct x), '{}') into v_abs from (select unnest(v_abs) x union select y from unnest(v_d.absent) y where not exists (select 1 from public.guild_members gm join public.pvp_matchups m on m.day_id = v_d.id and gm.guild_id in (m.guild_a, m.guild_b) where gm.student_id = y and gm.left_at is null)) z;
    update public.pvp_days set absent = v_abs where id = v_d.id;
    -- 인원이 달라져 맞지 않게 된 출전 순서는 다시 받는다
    for v_m in select * from public.pvp_matchups where day_id = v_d.id loop
      v_n := public._pvp_bout_count(v_class, v_abs, v_m.guild_a, v_m.guild_b, v_m.bouts_pick);
      v_oa := case when v_m.order_a is not null and public._pvp_order_ok(v_class, v_m.guild_a, v_abs, v_n, v_m.order_a) then v_m.order_a end;
      v_ob := case when v_m.order_b is not null and public._pvp_order_ok(v_class, v_m.guild_b, v_abs, v_n, v_m.order_b) then v_m.order_b end;
      update public.pvp_matchups set order_a = v_oa, order_b = v_ob, reset_a = reset_a or (v_m.order_a is not null and v_oa is null), reset_b = reset_b or (v_m.order_b is not null and v_ob is null) where id = v_m.id;
    end loop;
  elsif p_action = 'BOUTS' then
    select m.* into v_m from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where m.id = p_id and d.event_id = v_e.id and d.phase in ('WAIT','OPEN') for update of m;
    if v_m.id is null then raise exception '지금은 경기 수를 바꿀 수 없어요.' using errcode = 'P0001'; end if;
    update public.pvp_matchups set bouts_pick = (p_value #>> '{}')::int, reset_a = reset_a or order_a is not null, reset_b = reset_b or order_b is not null, order_a = null, order_b = null where id = v_m.id;
  elsif p_action = 'LOCK' then
    if v_d.phase <> 'OPEN' then raise exception '편성을 받고 있는 날이 아니에요.' using errcode = 'P0001'; end if;
    for v_m in select * from public.pvp_matchups where day_id = v_d.id order by seq loop
      v_n := public._pvp_bout_count(v_class, v_d.absent, v_m.guild_a, v_m.guild_b, v_m.bouts_pick);
      v_oa := case when v_m.order_a is not null and public._pvp_order_ok(v_class, v_m.guild_a, v_d.absent, v_n, v_m.order_a) then v_m.order_a else public._pvp_default_order(v_class, v_m.guild_a, v_d.absent, v_n) end;
      v_ob := case when v_m.order_b is not null and public._pvp_order_ok(v_class, v_m.guild_b, v_d.absent, v_n, v_m.order_b) then v_m.order_b else public._pvp_default_order(v_class, v_m.guild_b, v_d.absent, v_n) end;
      if jsonb_array_length(v_oa) <> v_n or jsonb_array_length(v_ob) <> v_n then
        raise exception '% 대 % 경기에 나갈 사람이 모자라요. 결석과 경기 수를 확인해 주세요.', (select name from public.guilds where id = v_m.guild_a), (select name from public.guilds where id = v_m.guild_b) using errcode = 'P0001';
      end if;
      -- 낸 편성 가운데 더 이상 쓸 수 없는 편린이 있으면 그 자리만 다른 편린으로 바꾼다. 내지 않은 편성은 채우지 않는다(부전패)
      for r in select s.id, s.student_id sid, s.squad_no sq from public.pvp_squads s where s.day_id = v_d.id and public._pvp_clean_slots(v_class, s.student_id, s.slots) is null
          and exists (select 1 from jsonb_array_elements(v_oa || v_ob) x where (x->>'student_id')::int = s.student_id and (x->>'squad_no')::int = s.squad_no) loop
        select coalesce(array_agg((y->>'character_id')::bigint), '{}') into v_skip from public.pvp_squads s, jsonb_array_elements(s.slots) y where s.day_id = v_d.id and s.student_id = r.sid and s.squad_no <> r.sq;
        v_slots := coalesce(public._pvp_auto_squad(v_class, r.sid, r.sq, v_skip), public._pvp_auto_squad(v_class, r.sid, r.sq, '{}'));
        if v_slots is not null then update public.pvp_squads set slots = v_slots where id = r.id; end if;
      end loop;
      -- 한쪽만 냈으면 낸 쪽이 부전승, 둘 다 내지 않았으면 승자 없음
      insert into public.pvp_bouts (matchup_id, bout_no, student_a, squad_a, student_b, squad_b, slots_a, slots_b, seed, win, result)
      select v_m.id, z.i, z.sa, z.qa, z.sb, z.qb, coalesce(z.la, '[]'::jsonb), coalesce(z.lb, '[]'::jsonb), floor(random() * 2000000000)::bigint + 1,
             case when z.la is null and z.lb is not null then 1 when z.la is not null and z.lb is null then 0 end,
             case when z.la is null and z.lb is null then '{"forfeit":"BOTH"}'::jsonb when z.la is null then '{"forfeit":"A"}'::jsonb when z.lb is null then '{"forfeit":"B"}'::jsonb end
        from (select y.*, (select public._pvp_clean_slots(v_class, y.sa, s.slots) from public.pvp_squads s where s.day_id = v_d.id and s.student_id = y.sa and s.squad_no = y.qa) la,
                          (select public._pvp_clean_slots(v_class, y.sb, s.slots) from public.pvp_squads s where s.day_id = v_d.id and s.student_id = y.sb and s.squad_no = y.qb) lb
                from (select n i, (v_oa->(n-1)->>'student_id')::int sa, (v_oa->(n-1)->>'squad_no')::int qa, (v_ob->(n-1)->>'student_id')::int sb, (v_ob->(n-1)->>'squad_no')::int qb from generate_series(1, v_n) n) y) z;
    end loop;
    update public.pvp_days set phase = 'LOCKED', locked_at = now() where id = v_d.id;
  elsif p_action = 'REOPEN' then
    if v_d.phase <> 'LOCKED' or exists (select 1 from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id where m.day_id = v_d.id and b.status <> 'WAIT') then
      raise exception '이미 경기를 시작해서 되돌릴 수 없어요.' using errcode = 'P0001';
    end if;
    delete from public.pvp_bouts b using public.pvp_matchups m where m.id = b.matchup_id and m.day_id = v_d.id;
    delete from public.pvp_squads where day_id = v_d.id and auto;
    update public.pvp_days set phase = 'OPEN', locked_at = null, due_at = case when due_at > now() then due_at end where id = v_d.id;   -- 지난 마감 시각은 지운다(다시 자동 마감되지 않게)
  elsif p_action = 'DAY_DONE' then
    if v_d.phase <> 'LOCKED' or exists (select 1 from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id where m.day_id = v_d.id and b.status <> 'DONE') then
      raise exception '아직 끝나지 않은 경기가 있어요.' using errcode = 'P0001';
    end if;
    update public.pvp_days set phase = 'DONE' where id = v_d.id;
    -- 같은 하루의 다음 라운드는 결석을 이어받아 바로 편성을 받기 시작한다
    update public.pvp_days set phase = 'OPEN', absent = v_d.absent
     where id = (select d.id from public.pvp_days d where d.event_id = v_e.id and d.phase = 'WAIT' and coalesce(d.grp, d.day_no) = coalesce(v_d.grp, v_d.day_no) and d.day_no > v_d.day_no order by d.day_no limit 1);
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

revoke all on function public._pvp_times(integer, public.pvp_days, integer), public._pvp_squad_problem(integer, integer, public.pvp_days, integer, jsonb) from public, anon, authenticated;
