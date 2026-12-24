-- =====================================================================
-- B.R.A.N.D 2.0 — 천하제일 허수아비 때리기 대회 (길드 대항, 라운드마다 속성 변경)
-- SCARECROW_CONTEST_V1_20261224
-- =====================================================================
-- 새 표 2개(scarecrow_contests, scarecrow_contest_entries)와 새 함수만 추가한다.
-- 기존 레이드·편린·길드 표와 함수는 수정하지 않는다(raid_passive_v1_profile, raid_squad_v1_char_bp 는 읽어 쓰기만).
-- 학생은 편성(칸·편린)만 보내고, 기록은 서버가 허수아비 시뮬레이터와 같은 식으로 직접 계산한다.
-- 적용 방법: Supabase > SQL Editor 에 전체를 붙여넣고 Run 한 번. 여러 번 실행해도 안전함
-- 중간에 오류가 나면 아무것도 바뀌지 않는다(한 묶음으로 적용)
-- =====================================================================
begin;
set local lock_timeout = '3s';

create table if not exists public.scarecrow_contests (
  id bigint generated always as identity primary key,
  classroom_id integer not null,
  title text not null default '천하제일 허수아비 때리기 대회',
  status text not null default 'LIVE' check (status in ('LIVE','FINISHED')),
  elements text[] not null,
  round_seconds integer not null check (round_seconds between 30 and 3600),
  boss_hp bigint not null check (boss_hp between 10000 and 100000000),
  taps_per_sec integer not null default 5 check (taps_per_sec between 1 and 10),
  current_round integer not null default 0,
  round_ends_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index if not exists scarecrow_contests_one_live on public.scarecrow_contests (classroom_id) where status = 'LIVE';

create table if not exists public.scarecrow_contest_entries (
  id bigint generated always as identity primary key,
  contest_id bigint not null references public.scarecrow_contests(id) on delete cascade,
  round_no integer not null,
  student_id integer not null,
  guild_id integer not null,
  slots jsonb not null,
  killed boolean not null,
  time_sec double precision not null,
  avg_dps double precision not null,
  attempts integer not null default 1,
  submitted_at timestamptz not null default now(),
  unique (contest_id, round_no, student_id)
);

-- 직접 읽기·쓰기는 막고 아래 함수로만 드나든다
alter table public.scarecrow_contests enable row level security;
alter table public.scarecrow_contest_entries enable row level security;
revoke all on public.scarecrow_contests, public.scarecrow_contest_entries from public, anon, authenticated;

-- ── 기록 계산: src/features/raid/squad/raidScarecrowSim.ts 의 simulateScarecrow 와 같은 식 ──
-- 조건: 모든 편린 보유(미니 엘리제아 제외), 스쿼드 1개, 반 친구 효과 없음
create or replace function public._scarecrow_contest_simulate(
  p_classroom_id integer, p_slots jsonb, p_element text, p_hp bigint, p_taps integer)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rules jsonb := public.raid_squad_v1_rules(jsonb_build_object('squad_rules', jsonb_build_object('version','SQUAD_V1')));
  v_members jsonb; v_power numeric; v_fielded integer; v_total integer; v_crit_bp double precision;
  v_bench numeric; pv jsonb; cv jsonb;
  f double precision; base double precision; hp double precision := p_hp; left_hp double precision := p_hp;
  c_static double precision; c_low double precision; c_early double precision; c_ramp double precision; c_drum double precision;
  c_raf double precision; c_luc double precision; c_stack double precision; c_critbp double precision; c_critdmg double precision;
  c_combo double precision; c_every double precision; c_boss double precision; c_d1 double precision; c_wings double precision;
  c_elem double precision := 0;
  barrier double precision := 1; wings_used boolean := false; tap_no integer := 0; t integer := 0;
  hp_ratio double precision; v_add double precision; v_vuln double precision; v_extra double precision; dealt double precision;
  g_mode text[]; g_amt double precision[]; g_step double precision[]; g_steps double precision[]; g_rate double precision[];
  g_cap double precision[]; g_at double precision[]; g_crit double precision[]; g_n integer; i integer; k double precision;
  p double precision; per_tap double precision; mult double precision; kill_time double precision := 600;
begin
  select jsonb_agg(jsonb_build_object('slot', x.slot, 'character_id', x.cid, 'effective_power', x.ep) order by x.slot), sum(x.raw), count(*)
    into v_members, v_power, v_fielded
  from (
    select (s->>'slot')::int slot, c.id cid,
           coalesce(c.raid_power,0)::numeric * b.bp / 10000 raw,
           round(coalesce(c.raid_power,0)::numeric * b.bp / 10000, 2) ep
    from jsonb_array_elements(p_slots) s
    join public.characters c on c.id = (s->>'character_id')::bigint
    cross join lateral (select public.raid_squad_v1_char_bp(c.id, p_element, (v_rules->>'adv_scale')::numeric, (v_rules->>'disadv_scale')::numeric) bp) b
  ) x;
  select count(*), least(10000, 500 + coalesce(sum(c.raid_crit_bonus_bp),0)) into v_total, v_crit_bp
  from public.characters c where c.is_active and c.character_uid <> 'CHAR-094';
  v_bench := least((v_rules->>'bench_bonus_cap')::numeric, (v_rules->>'bench_bonus_per')::numeric * greatest(0, v_total - v_fielded));

  pv := public.raid_passive_v1_profile(jsonb_build_object(
    'squads', jsonb_build_array(jsonb_build_object('squad_no', 1, 'members', v_members)),
    'final_power', round(v_power * (1 + v_bench), 2), 'squad_power', round(v_power, 2),
    'bench_bonus', v_bench, 'bench_count', greatest(0, v_total - v_fielded),
    'rules', jsonb_build_object('bench_bonus_per', (v_rules->>'bench_bonus_per')::numeric, 'bench_bonus_cap', (v_rules->>'bench_bonus_cap')::numeric),
    'classroom_id', p_classroom_id));
  if pv is null then raise exception '편성을 계산할 수 없어요.' using errcode = 'P0001'; end if;

  select coalesce(jsonb_object_agg(z.k, z.v), '{}'::jsonb) into cv
  from (select e->>'k' k, max((e->>'v')::numeric) v from jsonb_array_elements(coalesce(pv->'class','[]'::jsonb)) e group by 1) z;

  f := greatest(1, (pv->>'F')::double precision);
  base := f * 0.02 * coalesce((v_rules->>'coef_scale')::double precision, 2);
  c_static := coalesce((pv->>'static_add')::double precision, 0);
  c_low := coalesce((pv->>'low_hp')::double precision, 0);
  c_early := coalesce((pv->>'front30')::double precision, 0) + coalesce((pv->>'early30')::double precision, 0);
  c_ramp := coalesce((pv->>'ramp60')::double precision, 0);
  c_drum := coalesce((pv->>'drum')::double precision, 0);
  c_raf := coalesce((pv->>'rafinea')::double precision, 0);
  c_luc := coalesce((pv->>'lucifera')::double precision, 0);
  c_stack := coalesce((pv->>'stack')::double precision, 0);
  c_critbp := v_crit_bp + coalesce((pv->>'crit_bp')::double precision, 0);
  c_critdmg := coalesce((pv->>'crit_dmg')::double precision, 0);
  c_combo := coalesce((pv->>'combo')::double precision, 0);
  c_every := greatest(1, coalesce(nullif((pv->>'combo_every')::double precision, 0), 25));
  c_boss := coalesce((pv->>'thorns')::double precision, 0) + coalesce((pv->>'ember')::double precision, 0);
  c_d1 := coalesce((cv->>'D1')::double precision, 0);
  c_wings := coalesce((cv->>'WINGS')::double precision, 0);
  select coalesce(sum(e.value::double precision * coalesce((cv->>('D2:' || e.key))::double precision, 0)), 0) into c_elem
  from jsonb_each_text(coalesce(pv->'elem', '{}'::jsonb)) e;

  select coalesce(array_agg(g->>'mode'), '{}'), array_agg(coalesce((g->>'amt')::double precision,0)),
         array_agg(greatest(1, coalesce(nullif((g->>'step')::double precision,0),1))), array_agg(greatest(1, coalesce(nullif((g->>'steps')::double precision,0),1))),
         array_agg(coalesce((g->>'rate')::double precision,0)), array_agg(coalesce((g->>'cap')::double precision,1)),
         array_agg(coalesce(nullif((g->>'at')::double precision,0),90)), array_agg((g->>'crit_bp')::double precision)
    into g_mode, g_amt, g_step, g_steps, g_rate, g_cap, g_at, g_crit
  from jsonb_array_elements(coalesce(pv->'grow','[]'::jsonb)) g;
  g_n := coalesce(array_length(g_mode, 1), 0);

  while t < 600 loop
    hp_ratio := left_hp / hp;
    v_add := c_static + c_elem + c_ramp * least(1, t / 60.0::double precision);
    if hp_ratio <= 0.3 then v_add := v_add + c_low; end if;
    if t < 30 then v_add := v_add + c_early; end if;
    v_extra := 0;
    for i in 1..g_n loop
      k := case g_mode[i]
        when 'TIME_STEP' then least(1, floor(t / g_step[i]) / g_steps[i])
        when 'BARRIER_LOSS' then least(1, floor(greatest(0, 1 - barrier) * 10 + 0.000001) / g_steps[i])
        when 'COMPOUND' then least(g_cap[i], power(1 + g_rate[i], floor(t / g_step[i])) - 1)
        when 'BOSS_HP' then least(1, floor(greatest(0, 1 - hp_ratio) * 10 + 0.000001) / g_steps[i])
        when 'DELAY' then case when t >= g_at[i] then 1 else 0 end
        else 0 end;
      v_add := v_add + g_amt[i] * k;
      if g_crit[i] is not null and floor(t / g_step[i]) >= g_steps[i] then v_extra := v_extra + g_crit[i]; end if;
    end loop;
    if t >= 24 and t % 24 < 8 then v_add := v_add + c_drum; end if;
    if barrier <= 0.5 then v_add := v_add + c_raf; end if;
    if barrier < 0.6 then v_add := v_add + c_luc; end if;
    v_vuln := case when t >= 20 and t % 20 < 6 then least(0.3, c_d1) else 0 end;
    p := least(1, (c_critbp + v_extra) / 10000);
    per_tap := base * ((1 - p) + p * 2 * (1 + c_critdmg)) * (1 + c_combo / c_every);
    dealt := 0;
    for i in 1..p_taps loop
      tap_no := tap_no + 1;
      mult := (f + v_add + least(10, tap_no / 60) * c_stack) / f * (1 + v_vuln);
      dealt := dealt + per_tap * mult;
    end loop;
    if t % 9 = 8 then
      dealt := dealt + c_boss;
      barrier := greatest(0, barrier - 0.035);
      if barrier < 0.6 and not wings_used and c_wings > 0 then wings_used := true; barrier := least(1, barrier + 0.05); end if;
    end if;
    if dealt >= left_hp then
      kill_time := t + left_hp / greatest(1, dealt);
      left_hp := 0;
      exit;
    end if;
    left_hp := left_hp - dealt;
    t := t + 1;
  end loop;

  return jsonb_build_object('killed', left_hp <= 0, 'time', kill_time, 'avg_dps', (hp - left_hp) / greatest(1, kill_time));
end;
$function$;

-- ── 길드별 최고 기록으로 순위 매기기 (1위 5점 … 5위 1점, 기록 같으면 먼저 낸 길드가 앞) ──
create or replace function public._scarecrow_contest_rank(p_contest_id bigint, p_round_no integer, p_with_slots boolean)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  with best as (
    select distinct on (e.guild_id) e.* from public.scarecrow_contest_entries e
    where e.contest_id = p_contest_id and e.round_no = p_round_no
    order by e.guild_id, e.avg_dps desc, e.submitted_at
  ), r as (select b.*, row_number() over (order by b.avg_dps desc, b.submitted_at) rnk from best b)
  select coalesce(jsonb_agg(jsonb_build_object(
      'guild_id', r.guild_id, 'rank', r.rnk, 'points', greatest(0, 6 - r.rnk),
      'killed', r.killed, 'time', r.time_sec, 'avg_dps', r.avg_dps,
      'student_name', (select s.name from public.students s where s.id = r.student_id),
      'slots', case when p_with_slots then r.slots end) order by r.rnk), '[]'::jsonb)
  from r;
$function$;

-- 대회 한 개의 화면용 자료. 진행 중인 라운드에는 다른 길드의 편성을 넣지 않고, 아직 시작하지 않은 라운드의 속성도 알려 주지 않는다
create or replace function public._scarecrow_contest_view(p_c public.scarecrow_contests)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'id', p_c.id, 'title', p_c.title, 'boss_hp', p_c.boss_hp, 'taps_per_sec', p_c.taps_per_sec,
    'round_seconds', p_c.round_seconds, 'total_rounds', array_length(p_c.elements, 1), 'current_round', p_c.current_round,
    'phase', case when p_c.status = 'FINISHED' then 'FINISHED' when p_c.current_round = 0 then 'READY'
                  when now() < p_c.round_ends_at then 'OPEN' else 'CLOSED' end,
    'round_ends_at', p_c.round_ends_at, 'server_now', clock_timestamp(),
    'guilds', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'logo_url', g.logo_url) order by g.id), '[]'::jsonb)
                 from public.guilds g join public.guild_seasons gs on gs.id = g.season_id and gs.is_active
                where g.classroom_id = p_c.classroom_id and g.is_active
                  and (exists (select 1 from public.guild_members m join public.students s on s.id = m.student_id
                                where m.guild_id = g.id and m.left_at is null and s.transferred_at is null and not coalesce(s.is_test_account, false))
                       or exists (select 1 from public.scarecrow_contest_entries e where e.contest_id = p_c.id and e.guild_id = g.id))),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object(
                   'round_no', n, 'element', p_c.elements[n],
                   'open', n = p_c.current_round and p_c.status = 'LIVE' and now() < p_c.round_ends_at,
                   'results', public._scarecrow_contest_rank(p_c.id, n, not (n = p_c.current_round and p_c.status = 'LIVE' and now() < p_c.round_ends_at)))
                 order by n), '[]'::jsonb)
                 from generate_series(1, p_c.current_round) n));
$function$;

-- ── 학생: 지금 대회 상태 (없으면 null) ──
create or replace function public.scarecrow_contest_state()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_me public.students%rowtype; v_c public.scarecrow_contests%rowtype; v_guild integer; v_mine jsonb;
begin
  select * into v_me from public.students where user_id = auth.uid() and transferred_at is null order by id limit 1;
  if not found then raise exception '학생 정보를 찾을 수 없어요.' using errcode = 'P0P02'; end if;
  -- 진행 중인 대회, 없으면 끝난 지 1시간이 안 된 대회(최종 결과 보기)
  select * into v_c from public.scarecrow_contests
   where classroom_id = v_me.classroom_id and (status = 'LIVE' or finished_at > now() - interval '1 hour')
   order by (status = 'LIVE') desc, id desc limit 1;
  if not found then return null; end if;
  select m.guild_id into v_guild from public.guild_members m
    join public.guilds g on g.id = m.guild_id and g.is_active join public.guild_seasons gs on gs.id = g.season_id and gs.is_active
   where m.student_id = v_me.id and m.left_at is null order by m.id desc limit 1;
  select jsonb_build_object('time', e.time_sec, 'killed', e.killed, 'avg_dps', e.avg_dps, 'slots', e.slots,
           'student_name', (select s.name from public.students s where s.id = e.student_id)) into v_mine
    from public.scarecrow_contest_entries e
   where e.contest_id = v_c.id and e.round_no = v_c.current_round and e.guild_id = v_guild
   order by e.avg_dps desc, e.submitted_at limit 1;
  return public._scarecrow_contest_view(v_c) || jsonb_build_object('my_guild_id', v_guild, 'my_guild_best', v_mine);
end;
$function$;

-- ── 학생: 허수아비를 때릴 때마다 편성을 보낸다. 서버가 직접 계산해 내 최고 기록만 남긴다 ──
create or replace function public.scarecrow_contest_submit(p_contest_id bigint, p_round_no integer, p_slots jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_me public.students%rowtype; v_c public.scarecrow_contests%rowtype; v_guild integer;
  v_slots jsonb; v_n integer; v_ok integer; v_res jsonb; v_before double precision; v_dps double precision;
begin
  select * into v_me from public.students where user_id = auth.uid() and transferred_at is null order by id limit 1;
  if not found then raise exception '학생 정보를 찾을 수 없어요.' using errcode = 'P0P02'; end if;
  select * into v_c from public.scarecrow_contests where id = p_contest_id and classroom_id = v_me.classroom_id;
  if not found or v_c.status <> 'LIVE' or v_c.current_round <> p_round_no or v_c.current_round = 0
     or now() > v_c.round_ends_at + interval '2 seconds' then
    raise exception '라운드가 끝나서 기록할 수 없어요.' using errcode = 'P0001';
  end if;
  select m.guild_id into v_guild from public.guild_members m
    join public.guilds g on g.id = m.guild_id and g.is_active join public.guild_seasons gs on gs.id = g.season_id and gs.is_active
   where m.student_id = v_me.id and m.left_at is null order by m.id desc limit 1;
  if v_guild is null then raise exception '길드가 없어서 기록할 수 없어요.' using errcode = 'P0001'; end if;

  if p_slots is null or jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) not between 1 and 5 then
    raise exception '편린을 1명에서 5명까지 배치해 주세요.' using errcode = 'P0001';
  end if;
  select jsonb_agg(jsonb_build_object('slot', x.slot, 'character_id', x.cid) order by x.slot), count(*),
         count(distinct x.slot) + count(distinct x.cid)
    into v_slots, v_n, v_ok
  from (select (s->>'slot')::int slot, c.id cid from jsonb_array_elements(p_slots) s
          join public.characters c on c.id = (s->>'character_id')::bigint and c.is_active and c.character_uid <> 'CHAR-094'
         where (s->>'slot')::int between 1 and 9) x;
  if v_n <> jsonb_array_length(p_slots) or v_ok <> 2 * v_n then
    raise exception '편성에 쓸 수 없는 편린이 있어요.' using errcode = 'P0001';
  end if;

  v_res := public._scarecrow_contest_simulate(v_c.classroom_id, v_slots, v_c.elements[v_c.current_round], v_c.boss_hp, v_c.taps_per_sec);
  v_dps := (v_res->>'avg_dps')::double precision;
  select max(e.avg_dps) into v_before from public.scarecrow_contest_entries e
   where e.contest_id = v_c.id and e.round_no = p_round_no and e.guild_id = v_guild;

  insert into public.scarecrow_contest_entries as e (contest_id, round_no, student_id, guild_id, slots, killed, time_sec, avg_dps)
  values (v_c.id, p_round_no, v_me.id, v_guild, v_slots, (v_res->>'killed')::boolean, (v_res->>'time')::double precision, v_dps)
  on conflict (contest_id, round_no, student_id) do update set
    attempts = e.attempts + 1,
    slots = case when excluded.avg_dps > e.avg_dps then excluded.slots else e.slots end,
    killed = case when excluded.avg_dps > e.avg_dps then excluded.killed else e.killed end,
    time_sec = case when excluded.avg_dps > e.avg_dps then excluded.time_sec else e.time_sec end,
    submitted_at = case when excluded.avg_dps > e.avg_dps then excluded.submitted_at else e.submitted_at end,
    avg_dps = greatest(excluded.avg_dps, e.avg_dps);
  return v_res || jsonb_build_object('guild_best', v_before is null or v_dps > v_before);
end;
$function$;

-- ── 교사 ──
create or replace function public.scarecrow_contest_teacher_state()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare v_c public.scarecrow_contests%rowtype;
begin
  perform public.ensure_teacher_role();
  select * into v_c from public.scarecrow_contests where classroom_id = public.current_classroom_id()
   order by (status = 'LIVE') desc, id desc limit 1;
  if not found then return null; end if;
  return public._scarecrow_contest_view(v_c) || jsonb_build_object('attempts',
    (select coalesce(sum(attempts), 0) from public.scarecrow_contest_entries where contest_id = v_c.id and round_no = v_c.current_round));
end;
$function$;

create or replace function public.scarecrow_contest_teacher_create(p_elements text[], p_round_seconds integer, p_boss_hp bigint, p_taps integer)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  perform public.ensure_teacher_role();
  if coalesce(array_length(p_elements, 1), 0) not between 1 and 12
     or exists (select 1 from unnest(p_elements) e where e is null or e not in ('EARTH','WATER','FIRE','WIND','LIGHT','DARK')) then
    raise exception '라운드 속성을 1개 이상 골라 주세요.' using errcode = 'P0001';
  end if;
  insert into public.scarecrow_contests (classroom_id, elements, round_seconds, boss_hp, taps_per_sec, created_by)
  values (public.current_classroom_id(), p_elements, p_round_seconds, p_boss_hp, p_taps, auth.uid());
  return public.scarecrow_contest_teacher_state();
end;
$function$;

-- NEXT 다음 라운드 시작 · EXTEND 1분 늘리기 · CLOSE 라운드 바로 마감 · FINISH 최종 결과 · DELETE 대회 지우기
create or replace function public.scarecrow_contest_teacher_control(p_contest_id bigint, p_action text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare v_c public.scarecrow_contests%rowtype; v_open boolean;
begin
  perform public.ensure_teacher_role();
  select * into v_c from public.scarecrow_contests where id = p_contest_id and classroom_id = public.current_classroom_id() for update;
  if not found then raise exception '대회를 찾을 수 없어요.' using errcode = 'P0001'; end if;
  if p_action = 'DELETE' then
    delete from public.scarecrow_contests where id = v_c.id;
    return public.scarecrow_contest_teacher_state();
  end if;
  if v_c.status <> 'LIVE' then raise exception '이미 끝난 대회예요.' using errcode = 'P0001'; end if;
  v_open := v_c.current_round > 0 and now() < v_c.round_ends_at;
  if p_action = 'NEXT' then
    if v_open then raise exception '지금 라운드가 아직 진행 중이에요.' using errcode = 'P0001'; end if;
    if v_c.current_round >= array_length(v_c.elements, 1) then raise exception '마지막 라운드까지 끝났어요.' using errcode = 'P0001'; end if;
    update public.scarecrow_contests set current_round = v_c.current_round + 1, round_ends_at = now() + make_interval(secs => v_c.round_seconds) where id = v_c.id;
  elsif p_action = 'EXTEND' then
    if not v_open then raise exception '진행 중인 라운드가 없어요.' using errcode = 'P0001'; end if;
    update public.scarecrow_contests set round_ends_at = v_c.round_ends_at + interval '1 minute' where id = v_c.id;
  elsif p_action = 'CLOSE' then
    if not v_open then raise exception '진행 중인 라운드가 없어요.' using errcode = 'P0001'; end if;
    update public.scarecrow_contests set round_ends_at = now() where id = v_c.id;
  elsif p_action = 'FINISH' then
    if v_open then raise exception '라운드를 먼저 마감해 주세요.' using errcode = 'P0001'; end if;
    update public.scarecrow_contests set status = 'FINISHED', finished_at = now() where id = v_c.id;
  else
    raise exception '알 수 없는 동작이에요.' using errcode = 'P0001';
  end if;
  return public.scarecrow_contest_teacher_state();
end;
$function$;

revoke all on function public._scarecrow_contest_simulate(integer, jsonb, text, bigint, integer) from public, anon, authenticated;
revoke all on function public._scarecrow_contest_rank(bigint, integer, boolean) from public, anon, authenticated;
revoke all on function public._scarecrow_contest_view(public.scarecrow_contests) from public, anon, authenticated;
revoke all on function public.scarecrow_contest_state() from public, anon;
revoke all on function public.scarecrow_contest_submit(bigint, integer, jsonb) from public, anon;
revoke all on function public.scarecrow_contest_teacher_state() from public, anon;
revoke all on function public.scarecrow_contest_teacher_create(text[], integer, bigint, integer) from public, anon;
revoke all on function public.scarecrow_contest_teacher_control(bigint, text) from public, anon;
grant execute on function public.scarecrow_contest_state() to authenticated;
grant execute on function public.scarecrow_contest_submit(bigint, integer, jsonb) to authenticated;
grant execute on function public.scarecrow_contest_teacher_state() to authenticated;
grant execute on function public.scarecrow_contest_teacher_create(text[], integer, bigint, integer) to authenticated;
grant execute on function public.scarecrow_contest_teacher_control(bigint, text) to authenticated;

commit;
notify pgrst, 'reload schema';
