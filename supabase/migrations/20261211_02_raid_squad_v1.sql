-- RAID_SQUAD_V1 (2026-12-11) — 레이드 스쿼드 V1
-- 명세: docs/RAID_SQUAD_V1_SPEC_20261211.md
--
-- * 레이드 metadata.squad_rules.version = 'SQUAD_V1' 인 레이드에만 적용한다. 기존 레이드·기록은 그대로.
-- * 탭 데미지 함수(submit_raid_tap_batch)와 방벽·치명타 계산은 손대지 않는다.
--   참가 스냅샷의 snapshot_element_multiplier_bp 에
--   (스쿼드 최종 공격력 × 계수 배율) / 전체 보유 공명력 을 담는다.
--   → 탭 데미지 = 전체 공명력 × bp/10000 × 0.02 = 스쿼드 최종 공격력 × 0.04
--   → 방벽(전체 공명력 기준)과 치명타(전체 보유 편린 기준)는 지금과 같다.
-- * 속성 배율: V1 계산의 상성 보너스를 유리 ×3, 불리 ×1.5 (순수 유리 1.30 / 순수 불리 0.85) + 등급 보너스.
-- * 보유 편린 보너스: 1 + min(30%, 스쿼드 밖 편린 수 × 1%).
-- * 빈 칸(또는 더 이상 보유하지 않는 편린 칸)은 남은 편린 중 공명력(속성 무시)이 높은 순으로 채운다.
--   빈 칸은 손해만 되므로 자동으로 채우되, 속성을 맞추는 판단은 학생 몫으로 남긴다.
-- * 2번 스쿼드: BV 65,000 이상 + 업적 50개 이상, 500 크리스탈 / 3번: 2번 보유 + 명품관 Lv2 이상, 1000 크리스탈.

------------------------------------------------------------------------------
-- 1) 표
------------------------------------------------------------------------------
create table if not exists public.student_raid_squad_slots (
  student_id integer not null references public.students(id) on delete cascade,
  classroom_id integer not null,
  squad_no smallint not null check (squad_no between 1 and 3),
  slot_no smallint not null check (slot_no between 1 and 5),
  character_id bigint not null references public.characters(id),
  updated_at timestamptz not null default now(),
  primary key (student_id, squad_no, slot_no),
  unique (student_id, character_id)
);

create table if not exists public.student_raid_squad_unlocks (
  student_id integer not null references public.students(id) on delete cascade,
  squad_no smallint not null check (squad_no in (2,3)),
  classroom_id integer not null,
  price_crystal integer not null,
  transaction_id bigint,
  request_id uuid not null,
  unlocked_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  primary key (student_id, squad_no),
  unique (student_id, request_id)
);

alter table public.student_raid_squad_slots enable row level security;
alter table public.student_raid_squad_unlocks enable row level security;
revoke all on public.student_raid_squad_slots from anon, authenticated;
revoke all on public.student_raid_squad_unlocks from anon, authenticated;

------------------------------------------------------------------------------
-- 2) 참가 스냅샷 규칙 버전·배율 범위 확장 (SQUAD_V1 만 넓은 범위 허용)
------------------------------------------------------------------------------
alter table public.raid_participants drop constraint if exists raid_element_v1_snapshot_version_chk;
alter table public.raid_participants add constraint raid_element_v1_snapshot_version_chk
  check (snapshot_element_rules_version = any (array['OFF'::text,'V1'::text,'SQUAD_V1'::text]));
alter table public.raid_participants drop constraint if exists raid_element_v1_multiplier_chk;
alter table public.raid_participants add constraint raid_element_v1_multiplier_chk
  check (
    (snapshot_element_rules_version = 'SQUAD_V1' and snapshot_element_multiplier_bp between 0 and 1000000)
    or (snapshot_element_multiplier_bp between 8000 and 13000)
  );

------------------------------------------------------------------------------
-- 3) 규칙 설정 읽기
------------------------------------------------------------------------------
create or replace function public.raid_squad_v1_rules(p_metadata jsonb)
returns jsonb
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select case
    when coalesce(p_metadata->'squad_rules'->>'version','') = 'SQUAD_V1' then
      jsonb_build_object(
        'enabled', true,
        'version', 'SQUAD_V1',
        'coef_scale', coalesce(nullif(p_metadata->'squad_rules'->>'coef_scale','')::numeric, 2.0),
        'adv_scale', coalesce(nullif(p_metadata->'squad_rules'->>'adv_scale','')::numeric, 3.0),
        'disadv_scale', coalesce(nullif(p_metadata->'squad_rules'->>'disadv_scale','')::numeric, 1.5),
        'bench_bonus_per', coalesce(nullif(p_metadata->'squad_rules'->>'bench_bonus_per','')::numeric, 0.01),
        'bench_bonus_cap', coalesce(nullif(p_metadata->'squad_rules'->>'bench_bonus_cap','')::numeric, 0.30))
    else jsonb_build_object('enabled', false)
  end;
$$;

------------------------------------------------------------------------------
-- 4) 편린 하나의 스쿼드 속성 배율(bp)
------------------------------------------------------------------------------
create or replace function public.raid_squad_v1_char_bp(p_character_id bigint, p_boss text, p_adv numeric default 3.0, p_disadv numeric default 1.5)
returns integer
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $$
declare v_e jsonb; v_g numeric; v_m numeric;
begin
  if p_boss is null then return 10000; end if;
  begin
    v_e := public.raid_element_v1_from_character(p_character_id, p_boss);
  exception when others then
    return 10000;
  end;
  v_g := coalesce((v_e->>'grade_bonus_bp')::numeric, 0);
  v_m := coalesce((v_e->>'matchup_bonus_bp')::numeric, 0);
  return greatest(0, round(10000 + v_g + case when v_m > 0 then v_m * p_adv else v_m * p_disadv end))::integer;
end;
$$;

------------------------------------------------------------------------------
-- 5) 학생 스쿼드 계산 (저장된 편성 + 빈 칸 자동 채움)
------------------------------------------------------------------------------
create or replace function public.raid_squad_v1_compute(p_student_id integer, p_boss text, p_rules jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_rules jsonb := coalesce(p_rules, public.raid_squad_v1_rules(jsonb_build_object('squad_rules', jsonb_build_object('version','SQUAD_V1'))));
  v_unlocked smallint[];
  v_owned jsonb;
  v_total numeric := 0;
  v_owned_count integer := 0;
  v_fielded integer := 0;
  v_squad_power numeric := 0;
  v_bonus numeric;
  v_final numeric;
  v_bp integer;
  v_squads jsonb := '[]'::jsonb;
  v_used bigint[] := '{}'::bigint[];
  v_sq smallint;
  v_slot smallint;
  v_cid bigint;
  v_o jsonb;
  v_members jsonb;
  v_sq_power numeric;
  v_i integer;
begin
  select array_agg(x order by x) into v_unlocked
  from (select 1::smallint x
        union all select u.squad_no from public.student_raid_squad_unlocks u where u.student_id = p_student_id) q;

  select coalesce(jsonb_agg(o order by (o->>'raid_power')::numeric desc, (o->>'character_id')::bigint), '[]'::jsonb),
         coalesce(sum((o->>'raid_power')::numeric),0), count(*)
    into v_owned, v_total, v_owned_count
  from (
    select jsonb_build_object(
      'character_id', c.id, 'name', c.name::text,
      'image_url', coalesce(c.avatar_image_url, c.card_image_url, c.full_image_url, c.resource_url),
      'raid_power', coalesce(c.raid_power,0),
      'element_bp', x.bp,
      'effective_power', round(coalesce(c.raid_power,0)::numeric * x.bp / 10000.0, 2)) o
    from public.student_characters sc
    join public.characters c on c.id = sc.character_id and c.is_active = true
    cross join lateral (select public.raid_squad_v1_char_bp(c.id, p_boss, (v_rules->>'adv_scale')::numeric, (v_rules->>'disadv_scale')::numeric) bp) x
    where sc.student_id = p_student_id and sc.is_owned = true
  ) q;

  -- 1차: 저장된 편성을 모든 해제 스쿼드에 먼저 배치한다(중복·미보유 칸은 빈 칸으로 둔다)
  foreach v_sq in array v_unlocked loop
    v_members := '[]'::jsonb;
    for v_slot in 1..5 loop
      v_o := null;
      select s.character_id into v_cid
      from public.student_raid_squad_slots s
      where s.student_id = p_student_id and s.squad_no = v_sq and s.slot_no = v_slot;
      if found and not (v_cid = any(v_used)) then
        select o into v_o from jsonb_array_elements(v_owned) o where (o->>'character_id')::bigint = v_cid limit 1;
      end if;
      if v_o is not null then
        v_used := v_used || (v_o->>'character_id')::bigint;
        v_members := v_members || jsonb_build_array(v_o || jsonb_build_object('slot', v_slot, 'auto_filled', false));
      end if;
    end loop;
    v_squads := v_squads || jsonb_build_array(jsonb_build_object('squad_no', v_sq, 'members', v_members));
  end loop;

  -- 2차: 빈 칸을 남은 편린 중 공명력(속성 무시) 높은 순으로 채운다
  for v_i in 0 .. jsonb_array_length(v_squads) - 1 loop
    v_members := v_squads->v_i->'members';
    for v_slot in 1..5 loop
      if not exists (select 1 from jsonb_array_elements(v_members) m where (m->>'slot')::int = v_slot) then
        v_o := null;
        select o into v_o from jsonb_array_elements(v_owned) with ordinality t(o, i)
        where not ((o->>'character_id')::bigint = any(v_used))
        order by i limit 1;
        if v_o is not null then
          v_used := v_used || (v_o->>'character_id')::bigint;
          v_members := v_members || jsonb_build_array(v_o || jsonb_build_object('slot', v_slot, 'auto_filled', true));
        end if;
      end if;
    end loop;
    select coalesce(sum((m->>'effective_power')::numeric),0),
           coalesce(jsonb_agg(m order by (m->>'slot')::int), '[]'::jsonb)
      into v_sq_power, v_members
    from jsonb_array_elements(v_members) m;
    v_squad_power := v_squad_power + v_sq_power;
    v_squads := jsonb_set(v_squads, array[v_i::text], (v_squads->v_i) || jsonb_build_object('members', v_members, 'power', round(v_sq_power,2)));
  end loop;

  v_fielded := coalesce(array_length(v_used,1),0);
  v_bonus := least((v_rules->>'bench_bonus_cap')::numeric, (v_rules->>'bench_bonus_per')::numeric * greatest(0, v_owned_count - v_fielded));
  v_final := v_squad_power * (1 + v_bonus);
  v_bp := case when v_total > 0 then least(1000000, round(v_final * (v_rules->>'coef_scale')::numeric * 10000 / v_total))::integer else 0 end;

  return jsonb_build_object(
    'version', 'SQUAD_V1',
    'type', 'SQUAD',
    'boss_element', p_boss,
    'unlocked_squads', to_jsonb(v_unlocked),
    'squads', v_squads,
    'owned_count', v_owned_count,
    'fielded_count', v_fielded,
    'bench_count', greatest(0, v_owned_count - v_fielded),
    'bench_bonus', round(v_bonus, 4),
    'squad_power', round(v_squad_power, 2),
    'final_power', round(v_final, 2),
    'total_raid_power', v_total,
    'coef_scale', (v_rules->>'coef_scale')::numeric,
    'total_multiplier_bp', v_bp,
    'rules', v_rules);
end;
$$;

revoke all on function public.raid_squad_v1_rules(jsonb) from public;
revoke all on function public.raid_squad_v1_char_bp(bigint,text,numeric,numeric) from public, anon, authenticated;
revoke all on function public.raid_squad_v1_compute(integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.raid_squad_v1_rules(jsonb) to authenticated;

------------------------------------------------------------------------------
-- 6) 참가 스냅샷 트리거: SQUAD_V1 레이드면 스쿼드 배율을 기록
------------------------------------------------------------------------------
do $$
declare v_src text; v_cnt integer;
begin
  v_src := pg_get_functiondef('public.raid_element_v1_participant_snapshot()'::regprocedure);
  if position('RAID_SQUAD_V1' in v_src) > 0 then
    raise notice 'participant snapshot already patched';
    return;
  end if;
  select count(*) into v_cnt from regexp_matches(v_src, 'SELECT \* INTO v_raid FROM public\.raids WHERE id=NEW\.raid_id;', 'g');
  if v_cnt <> 1 then raise exception 'participant snapshot anchor found % times', v_cnt; end if;
  execute replace(v_src,
    'SELECT * INTO v_raid FROM public.raids WHERE id=NEW.raid_id;',
    'SELECT * INTO v_raid FROM public.raids WHERE id=NEW.raid_id;
  /*RAID_SQUAD_V1:snapshot*/
  IF COALESCE((public.raid_squad_v1_rules(v_raid.metadata)->>''enabled'')::boolean,false) THEN
    v_effect := public.raid_squad_v1_compute(NEW.student_id, v_raid.boss_element, public.raid_squad_v1_rules(v_raid.metadata));
    NEW.snapshot_element_rules_version := ''SQUAD_V1'';
    NEW.snapshot_element_multiplier_bp := (v_effect->>''total_multiplier_bp'')::integer;
    NEW.snapshot_element_effect := v_effect;
    RETURN NEW;
  END IF;');
end $$;

------------------------------------------------------------------------------
-- 7) 학생: 스쿼드 화면 상태
------------------------------------------------------------------------------
create or replace function public.student_get_raid_squads(p_raid_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_student public.students%rowtype;
  v_raid public.raids%rowtype;
  v_rules jsonb;
  v_boss text;
  v_bv bigint;
  v_crystal bigint;
  v_ach integer;
  v_lux integer;
  v_has2 boolean;
  v_has3 boolean;
  v_preview jsonb;
  v_locked jsonb;
  v_chars jsonb;
  v_saved jsonb;
begin
  select * into v_student from public.students where user_id = auth.uid() and transferred_at is null and role::text = 'STUDENT';
  if not found then raise exception '학생 계정을 확인할 수 없습니다.' using errcode = '42501'; end if;

  if p_raid_id is not null then
    select * into v_raid from public.raids where id = p_raid_id and classroom_id = v_student.classroom_id;
    if not found then raise exception 'Raid not found' using errcode = 'P0202'; end if;
    v_rules := public.raid_squad_v1_rules(v_raid.metadata);
    v_boss := v_raid.boss_element;
  else
    v_rules := public.raid_squad_v1_rules(jsonb_build_object('squad_rules', jsonb_build_object('version','SQUAD_V1')));
  end if;

  select coalesce(w.bv,0), coalesce(w.crystal,0) into v_bv, v_crystal from public.wallets w where w.student_id = v_student.id;
  select count(*) into v_ach from public.student_achievements a where a.student_id = v_student.id and not coalesce(a.is_revoked,false);
  v_lux := public._expedition_current_cosmetic_access_level(v_student.classroom_id, clock_timestamp());
  v_has2 := exists(select 1 from public.student_raid_squad_unlocks where student_id = v_student.id and squad_no = 2);
  v_has3 := exists(select 1 from public.student_raid_squad_unlocks where student_id = v_student.id and squad_no = 3);

  select coalesce(jsonb_agg(jsonb_build_object(
      'character_id', c.id, 'name', c.name,
      'image_url', coalesce(c.avatar_image_url, c.card_image_url, c.full_image_url, c.resource_url),
      'raid_power', coalesce(c.raid_power,0),
      'primary_element', ep.primary_element, 'primary_points', ep.primary_points,
      'secondary_element', ep.secondary_element, 'secondary_points', ep.secondary_points,
      'element_bp', public.raid_squad_v1_char_bp(c.id, v_boss, (v_rules->>'adv_scale')::numeric, (v_rules->>'disadv_scale')::numeric))
      order by coalesce(c.raid_power,0) desc, c.id), '[]'::jsonb)
    into v_chars
  from public.student_characters sc
  join public.characters c on c.id = sc.character_id and c.is_active = true
  left join public.character_element_profiles ep on ep.character_id = c.id
  where sc.student_id = v_student.id and sc.is_owned = true;

  select coalesce(jsonb_agg(jsonb_build_object('squad_no', s.squad_no, 'slot_no', s.slot_no, 'character_id', s.character_id)
      order by s.squad_no, s.slot_no), '[]'::jsonb)
    into v_saved
  from public.student_raid_squad_slots s where s.student_id = v_student.id;

  if coalesce((v_rules->>'enabled')::boolean, false) then
    v_preview := public.raid_squad_v1_compute(v_student.id, v_boss, v_rules);
    if v_raid.id is not null and v_raid.status not in ('DRAFT','LOBBY_OPEN') then
      select rp.snapshot_element_effect into v_locked
      from public.raid_participants rp
      where rp.raid_id = v_raid.id and rp.student_id = v_student.id and rp.snapshot_element_rules_version = 'SQUAD_V1';
    end if;
  end if;

  return jsonb_build_object(
    'squad_rules_enabled', coalesce((v_rules->>'enabled')::boolean, false) and p_raid_id is not null,
    'rules', v_rules,
    'raid_id', p_raid_id,
    'raid_status', v_raid.status,
    'boss_element', v_boss,
    'editable', true,
    'wallet', jsonb_build_object('crystal', v_crystal, 'bv', v_bv),
    'achievement_count', v_ach,
    'unlocked', jsonb_build_object('1', true, '2', v_has2, '3', v_has3),
    'unlock_info', jsonb_build_object(
      'squad2', jsonb_build_object('price', 500, 'bv_required', 65000, 'achievements_required', 50,
         'bv_ok', v_bv >= 65000, 'achievements_ok', v_ach >= 50, 'eligible', v_bv >= 65000 and v_ach >= 50, 'owned', v_has2),
      'squad3', jsonb_build_object('price', 1000, 'luxury_level', v_lux, 'luxury_level_required', 2,
         'requires_squad2', true, 'squad2_ok', v_has2, 'luxury_ok', v_lux >= 2, 'eligible', v_has2 and v_lux >= 2, 'owned', v_has3)),
    'saved_slots', v_saved,
    'characters', v_chars,
    'preview', v_preview,
    'locked', v_locked);
end;
$$;

------------------------------------------------------------------------------
-- 8) 학생: 스쿼드 저장
--    p_squads = [[id,id,null,...],[...],[...]] (스쿼드 순서, 칸 순서). 칸은 최대 5.
------------------------------------------------------------------------------
create or replace function public.student_save_raid_squads(p_squads jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_student public.students%rowtype;
  v_sq integer;
  v_slot integer;
  v_val jsonb;
  v_cid bigint;
  v_seen bigint[] := '{}'::bigint[];
begin
  select * into v_student from public.students where user_id = auth.uid() and transferred_at is null and role::text = 'STUDENT';
  if not found then raise exception '학생 계정을 확인할 수 없습니다.' using errcode = '42501'; end if;
  if jsonb_typeof(p_squads) <> 'array' or jsonb_array_length(p_squads) > 3 then
    raise exception 'SQUAD_PAYLOAD_INVALID' using errcode = 'P0S01';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('RAID_SQUAD|' || v_student.id::text, 0));
  delete from public.student_raid_squad_slots where student_id = v_student.id;

  for v_sq in 1 .. jsonb_array_length(p_squads) loop
    if jsonb_typeof(p_squads->(v_sq-1)) <> 'array' or jsonb_array_length(p_squads->(v_sq-1)) > 5 then
      raise exception 'SQUAD_PAYLOAD_INVALID' using errcode = 'P0S01';
    end if;
    for v_slot in 1 .. jsonb_array_length(p_squads->(v_sq-1)) loop
      v_val := p_squads->(v_sq-1)->(v_slot-1);
      continue when v_val is null or jsonb_typeof(v_val) = 'null';
      v_cid := (v_val #>> '{}')::bigint;
      if v_sq > 1 and not exists(select 1 from public.student_raid_squad_unlocks u where u.student_id = v_student.id and u.squad_no = v_sq) then
        raise exception 'SQUAD_LOCKED %', v_sq using errcode = 'P0S02';
      end if;
      if v_cid = any(v_seen) then
        raise exception 'SQUAD_DUPLICATE_CHARACTER' using errcode = 'P0S03';
      end if;
      if not exists(select 1 from public.student_characters sc join public.characters c on c.id = sc.character_id and c.is_active
                    where sc.student_id = v_student.id and sc.character_id = v_cid and sc.is_owned) then
        raise exception 'SQUAD_CHARACTER_NOT_OWNED' using errcode = 'P0S04';
      end if;
      v_seen := v_seen || v_cid;
      insert into public.student_raid_squad_slots(student_id, classroom_id, squad_no, slot_no, character_id, updated_at)
      values (v_student.id, v_student.classroom_id, v_sq, v_slot, v_cid, now());
    end loop;
  end loop;

  return jsonb_build_object('saved', true, 'count', coalesce(array_length(v_seen,1),0));
end;
$$;

------------------------------------------------------------------------------
-- 9) 학생: 스쿼드 확장 구매
------------------------------------------------------------------------------
create or replace function public.student_unlock_raid_squad(p_squad_no integer, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_student public.students%rowtype;
  v_existing public.student_raid_squad_unlocks%rowtype;
  v_price integer;
  v_bv bigint;
  v_ach integer;
  v_lux integer;
  v_tx bigint;
begin
  select * into v_student from public.students where user_id = auth.uid() and transferred_at is null and role::text = 'STUDENT';
  if not found then raise exception '학생 계정을 확인할 수 없습니다.' using errcode = '42501'; end if;
  if p_squad_no not in (2,3) then raise exception 'SQUAD_NO_INVALID' using errcode = 'P0S10'; end if;
  if p_request_id is null then raise exception 'SQUAD_REQUEST_ID_REQUIRED' using errcode = 'P0S11'; end if;

  perform pg_advisory_xact_lock(hashtextextended('RAID_SQUAD_UNLOCK|' || v_student.id::text, 0));

  select * into v_existing from public.student_raid_squad_unlocks where student_id = v_student.id and squad_no = p_squad_no;
  if found then
    return jsonb_build_object('unlocked', true, 'already_owned', true, 'squad_no', p_squad_no);
  end if;

  select coalesce(bv,0) into v_bv from public.wallets where student_id = v_student.id;
  select count(*) into v_ach from public.student_achievements a where a.student_id = v_student.id and not coalesce(a.is_revoked,false);

  if p_squad_no = 2 then
    v_price := 500;
    if v_bv < 65000 then raise exception '2번 스쿼드는 영원의 결정 티어(BV 65,000) 이상부터 살 수 있습니다.' using errcode = 'P0S12'; end if;
    if v_ach < 50 then raise exception '2번 스쿼드는 업적 50개 이상부터 살 수 있습니다.' using errcode = 'P0S13'; end if;
  else
    v_price := 1000;
    if not exists(select 1 from public.student_raid_squad_unlocks where student_id = v_student.id and squad_no = 2) then
      raise exception '3번 스쿼드는 2번 스쿼드를 가진 학생만 살 수 있습니다.' using errcode = 'P0S14';
    end if;
    v_lux := public._expedition_current_cosmetic_access_level(v_student.classroom_id, clock_timestamp());
    if v_lux < 2 then raise exception '3번 스쿼드는 명품관 Lv2 이상이 열렸을 때만 살 수 있습니다.' using errcode = 'P0S15'; end if;
  end if;

  v_tx := public.create_transaction(
    v_student.id, 'CRYSTAL'::public.value_token_type, -v_price, 'OTHER'::public.transaction_source_type, null, 0,
    format('[스쿼드 확장] 레이드 %s번 스쿼드', p_squad_no));

  insert into public.student_raid_squad_unlocks(student_id, squad_no, classroom_id, price_crystal, transaction_id, request_id, metadata)
  values (v_student.id, p_squad_no, v_student.classroom_id, v_price, v_tx, p_request_id,
          jsonb_build_object('bv', v_bv, 'achievements', v_ach, 'luxury_level', v_lux));

  return jsonb_build_object('unlocked', true, 'already_owned', false, 'squad_no', p_squad_no, 'price', v_price, 'transaction_id', v_tx);
end;
$$;

------------------------------------------------------------------------------
-- 10) 교사: 레이드별 스쿼드 규칙 켜기/끄기 (초안·로비 상태에서만)
------------------------------------------------------------------------------
create or replace function public.teacher_set_raid_squad_rules(p_raid_id bigint, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_raid public.raids%rowtype;
begin
  select * into v_raid from public.raids where id = p_raid_id for update;
  if not found then raise exception 'Raid not found' using errcode = 'P0202'; end if;
  perform public.raid_teacher_require_classroom(v_raid.classroom_id);
  if v_raid.status not in ('DRAFT','LOBBY_OPEN') then
    raise exception '시작한 레이드는 스쿼드 규칙을 바꿀 수 없습니다.' using errcode = 'P0215';
  end if;
  update public.raids
     set metadata = case when p_enabled
           then coalesce(metadata,'{}'::jsonb) || jsonb_build_object('squad_rules', jsonb_build_object(
                  'version','SQUAD_V1','coef_scale',2.0,'adv_scale',3.0,'disadv_scale',1.5,
                  'bench_bonus_per',0.01,'bench_bonus_cap',0.30,'set_at',now()))
           else coalesce(metadata,'{}'::jsonb) - 'squad_rules' end,
         updated_at = now()
   where id = p_raid_id;
  return public.raid_squad_v1_rules((select metadata from public.raids where id = p_raid_id));
end;
$$;

revoke all on function public.student_get_raid_squads(bigint) from public, anon;
revoke all on function public.student_save_raid_squads(jsonb) from public, anon;
revoke all on function public.student_unlock_raid_squad(integer,uuid) from public, anon;
revoke all on function public.teacher_set_raid_squad_rules(bigint,boolean) from public, anon;
grant execute on function public.student_get_raid_squads(bigint) to authenticated;
grant execute on function public.student_save_raid_squads(jsonb) to authenticated;
grant execute on function public.student_unlock_raid_squad(integer,uuid) to authenticated;
grant execute on function public.teacher_set_raid_squad_rules(bigint,boolean) to authenticated;
