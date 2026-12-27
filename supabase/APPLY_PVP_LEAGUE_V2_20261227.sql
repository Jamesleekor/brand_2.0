-- =====================================================================
-- B.R.A.N.D 2.0 — PVP 편성 대결 2차 (부전패 · 순서 초기화 알림 · 다시 열기)
-- PVP_LEAGUE_V2_20261227  (먼저 APPLY_PVP_LEAGUE_V1_20261227.sql 이 적용되어 있어야 한다)
-- =====================================================================
-- pvp_matchups 에 칸 2개를 더하고, PVP 함수 3개만 새 내용으로 바꾼다. 다른 표와 함수는 건드리지 않는다.
-- 1) 편성을 내지 않은 경기는 자동으로 채우지 않고 부전패로 처리한다.
-- 2) 결석·경기 수가 바뀌어 출전 순서가 지워지면 대표에게 알릴 수 있게 표시를 남긴다.
-- 3) 마감을 취소하고 다시 열 때 이미 지난 마감 시각은 지운다.
-- 여러 번 실행해도 안전하다.
-- =====================================================================
begin;
set local lock_timeout = '3s';
alter table public.pvp_matchups add column if not exists reset_a boolean not null default false, add column if not exists reset_b boolean not null default false;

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
      'reset_a', m.reset_a and m.order_a is null and (p_teacher or p_guild = m.guild_a), 'reset_b', m.reset_b and m.order_b is null and (p_teacher or p_guild = m.guild_b),
      'ordered_a', m.order_a is not null, 'ordered_b', m.order_b is not null,
      'list', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', b.id, 'no', b.bout_no, 'status', b.status, 'ready', b.result is not null,
                  'win', case when b.status = 'DONE' then b.win end,
                  'forfeit', case when p_teacher or b.status = 'DONE' then b.result->>'forfeit' end,
                  'end', case when b.status = 'DONE' then b.result->'end' end,
                  'seed', case when p_teacher then b.seed end,
                  'a', case when p_teacher or b.status <> 'WAIT' or p_guild = m.guild_a then jsonb_build_object('student_id', b.student_a, 'name', (select name from public.students where id = b.student_a), 'squad_no', b.squad_a, 'slots', b.slots_a) end,
                  'b', case when p_teacher or b.status <> 'WAIT' or p_guild = m.guild_b then jsonb_build_object('student_id', b.student_b, 'name', (select name from public.students where id = b.student_b), 'squad_no', b.squad_b, 'slots', b.slots_b) end
                ) order by b.bout_no), '[]'::jsonb) from public.pvp_bouts b where b.matchup_id = m.id)
    ) order by d.day_no, m.seq), '[]'::jsonb)
  from public.pvp_matchups m join public.pvp_days d on d.id = m.day_id where d.event_id = p_event.id;
$function$;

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
  if v_guild = v_m.guild_a then update public.pvp_matchups set order_a = v_order, reset_a = false where id = v_m.id;
  else update public.pvp_matchups set order_b = v_order, reset_b = false where id = v_m.id; end if;
  return public.pvp_state(p_as);
end;
$function$;

create or replace function public.pvp_teacher_control(p_event_id bigint, p_action text, p_id bigint default null, p_value jsonb default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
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
        v_slots := public._pvp_auto_squad(v_class, r.sid, r.sq, v_skip);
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

revoke all on function public._pvp_matchups(public.pvp_events,integer,boolean), public.pvp_submit_order(bigint,jsonb,integer), public.pvp_teacher_control(bigint,text,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.pvp_submit_order(bigint,jsonb,integer), public.pvp_teacher_control(bigint,text,bigint,jsonb) to authenticated;
commit;
notify pgrst, 'reload schema';
