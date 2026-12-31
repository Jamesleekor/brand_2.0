-- PVP_PICKS_V1_20261230 — PVP 승부 예측. 대결마다 무료 예측권 1장, 맞히면 '무료 간식 교환권' 1장
-- 추가만 한다. 기존 PVP 함수와 표는 바꾸지 않는다(예측에 문제가 생겨도 경기는 그대로 진행된다)
-- 끄기: 운영 화면의 '승부 예측 꺼짐' 단추. 완전히 멈추려면 drop trigger pvp_picks_settle on public.pvp_bouts;

create table if not exists public.pvp_pick_events (
  event_id bigint primary key references public.pvp_events(id) on delete cascade,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists public.pvp_picks (
  id bigint generated always as identity primary key,
  matchup_id bigint not null references public.pvp_matchups(id) on delete cascade,
  student_id integer not null references public.students(id) on delete cascade,
  pick text not null check (pick in ('A', 'B', 'D')),           -- A·B = 그 팀 승리, D = 무승부
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  hit boolean,                                                  -- 대결이 끝나면 정해진다
  lot_id bigint,                                                -- 지급한 교환권(테스트 대회는 비어 있다)
  settled_at timestamptz,
  unique (matchup_id, student_id)
);
create index if not exists pvp_picks_student_idx on public.pvp_picks (student_id);
alter table public.pvp_pick_events enable row level security;
alter table public.pvp_picks enable row level security;
revoke all on public.pvp_pick_events, public.pvp_picks from public, anon, authenticated;

-- 상품. 상점에 보이지 않게 하고(is_active=false), 영화 감상 전까지 교환을 잠가 둔다(is_usable=false)
-- is_active=true 로 두면 망루 룰렛의 간식 쿠폰 지급이 이 교환권을 집어 가므로 켜지 않는다
insert into public.market_items (classroom_id, name, description, item_type, use_mode, pricing_mode, base_price_gold, base_stock, current_stock, max_price_multiplier, curve_exponent, is_sellable, is_usable, is_active, is_archived, metadata)
select distinct e.classroom_id, '무료 간식 교환권', 'PVP 승부 예측을 맞혀 받은 교환권. 영화 감상 시간 직전에 남아 있는 간식 1개와 바꿀 수 있어요.', 'TICKET', 'SNACK_EXCHANGE', 'FIXED', 1, 999999, 0, 1, 1, false, false, false, false, '{"pvp_pick": true}'::jsonb
  from public.pvp_events e
 where not exists (select 1 from public.market_items i where i.classroom_id = e.classroom_id and i.name = '무료 간식 교환권');

create or replace function public._pvp_pick_enabled(p_event_id bigint) returns boolean
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce((select enabled from public.pvp_pick_events where event_id = p_event_id), true);
$$;

-- 지금 예측을 받는 대결: 마감한 날에서 아직 끝나지 않은 첫 대결. 첫 경기가 시작되면 닫힌다
create or replace function public._pvp_pick_open(p_event_id bigint) returns bigint
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select case when z.fresh and public._pvp_pick_enabled(p_event_id) then z.id end
    from (select m.id, bool_and(b.status = 'WAIT') fresh, d.day_no, m.seq
            from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id join public.pvp_events e on e.id = d.event_id join public.pvp_bouts b on b.matchup_id = m.id
           where e.id = p_event_id and e.status = 'LIVE' and d.phase = 'LOCKED'
           group by m.id, d.day_no, m.seq having not bool_and(b.status = 'DONE')) z
   order by z.day_no, z.seq limit 1;
$$;

-- 대결 결과. 아직 끝나지 않았으면 null
create or replace function public._pvp_pick_result(p_matchup_id bigint) returns text
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select case when count(*) = 0 or not bool_and(status = 'DONE') then null
              when count(*) filter (where win = 0) > count(*) filter (where win = 1) then 'A'
              when count(*) filter (where win = 0) < count(*) filter (where win = 1) then 'B' else 'D' end
    from public.pvp_bouts where matchup_id = p_matchup_id;
$$;

-- 맞힌 학생에게 교환권을 준다. 이미 처리한 예측은 건너뛰므로 여러 번 불러도 한 번만 지급된다
create or replace function public._pvp_pick_settle(p_matchup_id bigint) returns integer
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_res text := public._pvp_pick_result(p_matchup_id); v_e public.pvp_events%rowtype; v_item bigint; v_lot bigint; v_n integer := 0; r record;
begin
  if v_res is null then return 0; end if;
  select e.* into v_e from public.pvp_events e join public.pvp_days d on d.event_id = e.id join public.pvp_matchups m on m.day_id = d.id where m.id = p_matchup_id;
  select id into v_item from public.market_items where classroom_id = v_e.classroom_id and name = '무료 간식 교환권' order by id limit 1;
  for r in select * from public.pvp_picks where matchup_id = p_matchup_id and settled_at is null order by id for update loop
    v_lot := null;
    if r.pick = v_res and v_e.audience = 'ALL' then
      if v_item is null then raise exception '무료 간식 교환권 상품을 찾을 수 없어요.' using errcode = 'P0001'; end if;
      insert into public.student_inventory (classroom_id, student_id, item_id, owned_quantity, reserved_quantity) values (v_e.classroom_id, r.student_id, v_item, 1, 0)
      on conflict (student_id, item_id) do update set owned_quantity = public.student_inventory.owned_quantity + 1, updated_at = now();
      insert into public.inventory_purchase_lots (classroom_id, student_id, item_id, acquisition_source, original_quantity, remaining_quantity, reserved_quantity, unit_paid_gold, resale_eligible, source_ref_type, source_ref_id, metadata)
      values (v_e.classroom_id, r.student_id, v_item, 'EVENT_REWARD', 1, 1, 0, null, false, 'PVP_PICK', r.id, jsonb_build_object('source', 'PVP_PICK', 'matchup_id', p_matchup_id)) returning id into v_lot;
      insert into public.inventory_events (classroom_id, student_id, item_id, event_type, quantity_delta, reserved_delta, purchase_lot_id, metadata)
      values (v_e.classroom_id, r.student_id, v_item, 'CORRECTION', 1, 0, v_lot, jsonb_build_object('event_subtype', 'PVP_PICK', 'source_ref_type', 'PVP_PICK', 'source_ref_id', r.id));
    end if;
    update public.pvp_picks set hit = (r.pick = v_res), lot_id = v_lot, settled_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- 대결의 마지막 경기 결과가 공개되는 순간 지급한다. 지급이 실패해도 경기 진행은 막지 않는다(운영 화면에서 다시 보낸다)
create or replace function public._pvp_pick_on_done() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if exists (select 1 from public.pvp_bouts where matchup_id = new.matchup_id and status <> 'DONE') then return null; end if;
  begin perform public._pvp_pick_settle(new.matchup_id); exception when others then raise warning 'pvp pick settle failed for matchup %: %', new.matchup_id, sqlerrm; end;
  return null;
end;
$$;
drop trigger if exists pvp_picks_settle on public.pvp_bouts;
create trigger pvp_picks_settle after update of status on public.pvp_bouts for each row when (new.status = 'DONE' and old.status is distinct from 'DONE') execute function public._pvp_pick_on_done();

-- 마감을 취소하면 편성이 달라질 수 있으므로 그 예측은 다시 받는다
create or replace function public._pvp_pick_on_reopen() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  delete from public.pvp_picks p where p.settled_at is null and p.matchup_id in (select distinct matchup_id from gone);
  return null;
end;
$$;
drop trigger if exists pvp_picks_reopen on public.pvp_bouts;
create trigger pvp_picks_reopen after delete on public.pvp_bouts referencing old table as gone for each statement execute function public._pvp_pick_on_reopen();

-- 학생·교사 화면이 함께 쓰는 예측 정보. 예측을 받는 동안 분포는 숨기고 참여 인원만 보여 준다
create or replace function public._pvp_pick_common(p_event public.pvp_events, p_me integer) returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select jsonb_build_object('event_id', p_event.id, 'enabled', public._pvp_pick_enabled(p_event.id), 'open', o.id,
    'total', (select count(*) from public.students s where s.classroom_id = p_event.classroom_id and s.role::text in ('STUDENT','STUDENT_LEADER','GUARD') and s.transferred_at is null and not coalesce(s.is_test_account, false)
                 and not exists (select 1 from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where m.id = o.id and s.id = any (d.absent))),
    'lineup', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'no', b.bout_no, 'status', b.status, 'ready', b.result is not null, 'win', null, 'forfeit', null, 'end', null, 'seed', null,
                  'a', jsonb_build_object('student_id', b.student_a, 'name', (select name from public.students where id = b.student_a), 'squad_no', b.squad_a, 'slots', b.slots_a),
                  'b', jsonb_build_object('student_id', b.student_b, 'name', (select name from public.students where id = b.student_b), 'squad_no', b.squad_b, 'slots', b.slots_b)) order by b.bout_no), '[]'::jsonb)
                 from public.pvp_bouts b where b.matchup_id = o.id),
    'matchups', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'result', public._pvp_pick_result(m.id), 'count', k.n,
                   'draw_ok', (select count(*) filter (where b.result->>'forfeit' is distinct from 'BOTH') % 2 = 0 from public.pvp_bouts b where b.matchup_id = m.id),
                   'votes', case when m.id is distinct from o.id then jsonb_build_object('A', k.a, 'D', k.d, 'B', k.b) end,
                   'hits', k.hits, 'unsettled', k.left_n,
                   'mine', (select p.pick from public.pvp_picks p where p.matchup_id = m.id and p.student_id = p_me),
                   'hit', (select p.hit from public.pvp_picks p where p.matchup_id = m.id and p.student_id = p_me)) order by d.day_no, m.seq), '[]'::jsonb)
                 from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id,
                 lateral (select count(*) n, count(*) filter (where p.pick = 'A') a, count(*) filter (where p.pick = 'D') d, count(*) filter (where p.pick = 'B') b, count(*) filter (where p.settled_at is null) left_n,
                            coalesce(jsonb_agg(s.name order by s.name) filter (where p.hit), '[]'::jsonb) hits from public.pvp_picks p join public.students s on s.id = p.student_id where p.matchup_id = m.id) k
                where d.event_id = p_event.id and d.phase in ('LOCKED','DONE')))
    from (select public._pvp_pick_open(p_event.id) id) o;
$$;

create or replace function public.pvp_pick_state(p_as integer default null) returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare a record; v_e public.pvp_events;
begin
  select * into a from public._pvp_actor(p_as);
  select * into v_e from public._pvp_event_for(a.o_class, a.o_can_pick);
  if v_e.id is null then return null; end if;
  return public._pvp_pick_common(v_e, a.o_student);
end;
$$;

create or replace function public.pvp_pick_submit(p_matchup_id bigint, p_pick text, p_as integer default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare a record; v_e public.pvp_events; v_guild integer; v_m public.pvp_matchups%rowtype;
begin
  select * into a from public._pvp_actor(p_as);
  select * into v_e from public._pvp_event_for(a.o_class, a.o_can_pick);
  if v_e.id is null then raise exception '지금 열려 있는 대회가 없어요.' using errcode = 'P0001'; end if;
  if a.o_can_pick and v_e.audience <> 'TEST' then raise exception '실제 대회에서는 다른 학생의 예측을 대신 낼 수 없어요.' using errcode = 'P0001'; end if;
  if a.o_student is null then raise exception '학생을 먼저 골라 주세요.' using errcode = 'P0001'; end if;
  if p_pick is null or p_pick not in ('A','B','D') then raise exception '승리, 무승부, 패배 가운데 하나를 골라 주세요.' using errcode = 'P0001'; end if;
  perform 1 from public.pvp_events where id = v_e.id for share;      -- 첫 경기를 시작하는 순간과 겹치지 않게 한다
  if p_matchup_id is distinct from public._pvp_pick_open(v_e.id) then raise exception '예측이 마감되었어요.' using errcode = 'P0001'; end if;
  select * into v_m from public.pvp_matchups where id = p_matchup_id;
  if p_pick = 'D' and (select count(*) filter (where b.result->>'forfeit' is distinct from 'BOTH') % 2 = 1 from public.pvp_bouts b where b.matchup_id = v_m.id) then
    raise exception '이 대결은 경기 수가 홀수라 무승부가 나오지 않아요.' using errcode = 'P0001';
  end if;
  select gm.guild_id into v_guild from public.pvp_side_members gm where gm.student_id = a.o_student and gm.left_at is null and gm.guild_id in (v_m.guild_a, v_m.guild_b) limit 1;
  if (v_guild = v_m.guild_a and p_pick = 'B') or (v_guild = v_m.guild_b and p_pick = 'A') then raise exception '우리 팀이 지는 쪽에는 걸 수 없어요.' using errcode = 'P0001'; end if;
  insert into public.pvp_picks (matchup_id, student_id, pick) values (v_m.id, a.o_student, p_pick)
  on conflict (matchup_id, student_id) do update set pick = excluded.pick, updated_at = now() where public.pvp_picks.settled_at is null;
  return public._pvp_pick_common(v_e, a.o_student);
end;
$$;

-- 교사: STATE 보기, ENABLE 켜고 끄기, TICKET 교환 열고 잠그기, SETTLE 지급하지 못한 교환권 다시 보내기
create or replace function public.pvp_pick_teacher(p_event_id bigint, p_action text default 'STATE', p_on boolean default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_e public.pvp_events; v_class integer := public.current_classroom_id(); v_open bigint; r record;
begin
  perform public.ensure_teacher_role();
  select * into v_e from public.pvp_events where id = p_event_id and classroom_id = v_class;
  if v_e.id is null then return null; end if;
  if p_action = 'ENABLE' and p_on is not null then
    insert into public.pvp_pick_events (event_id, enabled) values (v_e.id, p_on) on conflict (event_id) do update set enabled = excluded.enabled, updated_at = now();
  elsif p_action = 'TICKET' and p_on is not null then
    update public.market_items set is_usable = p_on where classroom_id = v_class and name = '무료 간식 교환권' and metadata->>'pvp_pick' = 'true';
  elsif p_action = 'SETTLE' then
    for r in select distinct p.matchup_id from public.pvp_picks p join public.pvp_matchups m on m.id = p.matchup_id join public.pvp_days d on d.id = m.day_id where d.event_id = v_e.id and p.settled_at is null loop perform public._pvp_pick_settle(r.matchup_id); end loop;
  elsif p_action <> 'STATE' then raise exception '알 수 없는 동작이에요.' using errcode = 'P0001';
  end if;
  v_open := public._pvp_pick_open(v_e.id);
  return public._pvp_pick_common(v_e, null) || jsonb_build_object(
    'late', (select coalesce(jsonb_agg(s.name order by s.name), '[]'::jsonb) from public.students s, public.pvp_matchups m join public.pvp_days d on d.id = m.day_id
              where m.id = v_open and s.classroom_id = v_class and s.role::text in ('STUDENT','STUDENT_LEADER','GUARD') and s.transferred_at is null and not coalesce(s.is_test_account, false) and not s.id = any (d.absent)
                and not exists (select 1 from public.pvp_picks p where p.matchup_id = m.id and p.student_id = s.id)),
    'ticket', (select jsonb_build_object('open', i.is_usable, 'given', (select count(*) from public.pvp_picks p join public.pvp_matchups m on m.id = p.matchup_id join public.pvp_days d on d.id = m.day_id where d.event_id = v_e.id and p.lot_id is not null),
                 'left', (select coalesce(sum(si.owned_quantity), 0) from public.student_inventory si where si.item_id = i.id),
                 'snacks', (select coalesce(sum(x.current_stock), 0) from public.market_items x where x.classroom_id = v_class and x.item_type = 'SNACK' and x.is_active and not x.is_archived))
                 from public.market_items i where i.classroom_id = v_class and i.name = '무료 간식 교환권' order by i.id limit 1));
end;
$$;

revoke all on function public._pvp_pick_enabled(bigint), public._pvp_pick_open(bigint), public._pvp_pick_result(bigint), public._pvp_pick_settle(bigint), public._pvp_pick_on_done(), public._pvp_pick_on_reopen(), public._pvp_pick_common(public.pvp_events, integer),
  public.pvp_pick_state(integer), public.pvp_pick_submit(bigint, text, integer), public.pvp_pick_teacher(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.pvp_pick_state(integer), public.pvp_pick_submit(bigint, text, integer), public.pvp_pick_teacher(bigint, text, boolean) to authenticated;
