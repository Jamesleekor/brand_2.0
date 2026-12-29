-- =====================================================================
-- 진행 중인 공개 대회의 2일차(아직 열지 않은 날)를 3라운드로 나눈다 — PVP_ROUNDS_V1_20261229
-- =====================================================================
-- 지우는 것은 없다. 날 2개를 더하고, 2일차 대진 5개 가운데 3개의 소속 날만 옮긴다. 대진과 순서, 1일차 기록은 그대로다.
-- 조건이 하나라도 맞지 않으면 아무것도 바꾸지 않고 멈춘다. 이미 나누었으면 아무 일도 하지 않는다.
do $do$
declare e public.pvp_events%rowtype; d public.pvp_days%rowtype; r2 bigint; r3 bigint;
begin
  select * into strict e from public.pvp_events where audience = 'ALL' and status = 'LIVE' for update;
  if exists (select 1 from public.pvp_days where event_id = e.id and grp is not null) then raise notice '이미 나누었음'; return; end if;
  if (select count(*) from public.pvp_days where event_id = e.id) <> 2 then raise exception '날이 2개가 아님'; end if;
  select * into strict d from public.pvp_days where event_id = e.id and day_no = 2 for update;
  if d.phase <> 'WAIT' or exists (select 1 from public.pvp_squads where day_id = d.id) or exists (select 1 from public.pvp_bouts b join public.pvp_matchups m on m.id = b.matchup_id where m.day_id = d.id)
     or (select array_agg(seq order by seq) from public.pvp_matchups where day_id = d.id) is distinct from array[1,2,3,4,5] then raise exception '2일차가 이미 시작되었거나 대진이 다름'; end if;
  update public.pvp_days set label = '2일차 1라운드', grp = 2 where id = d.id;
  insert into public.pvp_days (event_id, day_no, label, grp) values (e.id, 3, '2일차 2라운드', 2) returning id into r2;
  insert into public.pvp_days (event_id, day_no, label, grp) values (e.id, 4, '2일차 3라운드', 2) returning id into r3;
  update public.pvp_matchups set day_id = r2 where day_id = d.id and seq in (3,4);
  update public.pvp_matchups set day_id = r3 where day_id = d.id and seq = 5;
  -- 한 라운드에서 두 번 싸우는 길드가 있으면 되돌린다
  if exists (select 1 from public.pvp_matchups m, unnest(array[m.guild_a, m.guild_b]) g where m.day_id in (d.id, r2, r3) group by m.day_id, g having count(*) > 1) then raise exception '한 라운드에 같은 길드가 두 번 있음'; end if;
end;
$do$;
