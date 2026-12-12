-- RAID_SQUAD_GRID_3X3_20261212
-- 스쿼드 편성을 3×3 배치판(9칸 중 최대 5칸)으로 바꾼다.
--   칸 번호: 앞줄 1·2·3 / 가운데줄 4·5·6 / 뒷줄 7·8·9 (왼쪽부터)
--   빈 칸 자동 채우기 순서(5명이 될 때까지): 5 → 4 → 6 → 2 → 8 → 1 → 3 → 7 → 9
--   기존 1~5칸 편성은 옮기지 않고 모두 비운다.

-- 0) 백업
insert into brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5, captured_at)
select 'RAID_SQUAD_GRID_3X3_20261212:before', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid)), now()
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('raid_squad_v1_compute', 'student_save_raid_squads');

-- 1) 기존 편성 비우기 + 칸 번호 1~9 허용
delete from public.student_raid_squad_slots;
alter table public.student_raid_squad_slots drop constraint if exists student_raid_squad_slots_slot_no_check;
alter table public.student_raid_squad_slots add constraint student_raid_squad_slots_slot_no_check check (slot_no between 1 and 9);

-- 2) 저장: 스쿼드마다 9칸 배열, 편린은 최대 5명
create or replace function public.student_save_raid_squads(p_squads jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student public.students%rowtype;
  v_sq integer;
  v_slot integer;
  v_val jsonb;
  v_cid bigint;
  v_seen bigint[] := '{}'::bigint[];
  v_in_squad integer;
begin
  select * into v_student from public.students where user_id = auth.uid() and transferred_at is null and role::text = 'STUDENT';
  if not found then raise exception '학생 계정을 확인할 수 없습니다.' using errcode = '42501'; end if;
  if jsonb_typeof(p_squads) <> 'array' or jsonb_array_length(p_squads) > 3 then
    raise exception 'SQUAD_PAYLOAD_INVALID' using errcode = 'P0S01';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('RAID_SQUAD|' || v_student.id::text, 0));
  delete from public.student_raid_squad_slots where student_id = v_student.id;

  for v_sq in 1 .. jsonb_array_length(p_squads) loop
    if jsonb_typeof(p_squads->(v_sq-1)) <> 'array' or jsonb_array_length(p_squads->(v_sq-1)) > 9 then
      raise exception 'SQUAD_PAYLOAD_INVALID' using errcode = 'P0S01';
    end if;
    v_in_squad := 0;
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
      v_in_squad := v_in_squad + 1;
      if v_in_squad > 5 then
        raise exception 'SQUAD_TOO_MANY %', v_sq using errcode = 'P0S05';
      end if;
      v_seen := v_seen || v_cid;
      insert into public.student_raid_squad_slots(student_id, classroom_id, squad_no, slot_no, character_id, updated_at)
      values (v_student.id, v_student.classroom_id, v_sq, v_slot, v_cid, now());
    end loop;
  end loop;

  return jsonb_build_object('saved', true, 'count', coalesce(array_length(v_seen,1),0));
end;
$function$;

-- 3) 계산: 1차 저장한 칸(스쿼드당 최대 5명) → 2차 빈 칸을 가운데부터 공명력 순 자동 채우기
create or replace function public.raid_squad_v1_compute(p_student_id integer, p_boss text, p_rules jsonb default null::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rules jsonb := coalesce(p_rules, public.raid_squad_v1_rules(jsonb_build_object('squad_rules', jsonb_build_object('version','SQUAD_V1'))));
  v_fill_order smallint[] := array[5,4,6,2,8,1,3,7,9]::smallint[];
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
  v_count integer;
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

  -- 1차: 학생이 직접 놓은 칸
  foreach v_sq in array v_unlocked loop
    v_members := '[]'::jsonb;
    v_count := 0;
    for v_slot in 1..9 loop
      exit when v_count >= 5;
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
        v_count := v_count + 1;
      end if;
    end loop;
    v_squads := v_squads || jsonb_build_array(jsonb_build_object('squad_no', v_sq, 'members', v_members));
  end loop;

  -- 2차: 5명이 될 때까지 빈 칸을 가운데부터, 남은 편린 중 공명력 높은 순으로
  for v_i in 0 .. jsonb_array_length(v_squads) - 1 loop
    v_members := v_squads->v_i->'members';
    v_count := jsonb_array_length(v_members);
    foreach v_slot in array v_fill_order loop
      exit when v_count >= 5;
      if not exists (select 1 from jsonb_array_elements(v_members) m where (m->>'slot')::int = v_slot) then
        v_o := null;
        select o into v_o from jsonb_array_elements(v_owned) with ordinality t(o, i)
        where not ((o->>'character_id')::bigint = any(v_used))
        order by i limit 1;
        exit when v_o is null;
        v_used := v_used || (v_o->>'character_id')::bigint;
        v_members := v_members || jsonb_build_array(v_o || jsonb_build_object('slot', v_slot, 'auto_filled', true));
        v_count := v_count + 1;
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
    'grid', '3x3',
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
$function$;
