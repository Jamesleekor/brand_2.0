-- RAID_PASSIVE_V2_20261226 되돌리기: 문제가 생겼을 때만 사용 (예전 함수 8개 + 예전 패시브 값)
-- 칸(passive_state, pvp_description)과 새 스킬 이름표는 남겨 둬도 아무 영향이 없어서 지우지 않는다.
begin;
CREATE OR REPLACE FUNCTION public.raid_squad_v1_compute(p_student_id integer, p_boss text, p_rules jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

  for v_i in 0 .. jsonb_array_length(v_squads) - 1 loop
    v_members := v_squads->v_i->'members';
    v_count := jsonb_array_length(v_members);
    /*SQUAD_NO_AUTOFILL_20261222: 빈 칸 자동 채우기 끔 — rules.auto_fill = true 일 때만 채움*/
    if coalesce((v_rules->>'auto_fill')::boolean, false) then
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
    end if; /*SQUAD_NO_AUTOFILL_20261222*/

    /*PASSIVE_V1:elysia_charm_adv_20261216*/
    if p_boss is not null and exists (
      select 1 from jsonb_array_elements(v_members) mm
      join public.character_raid_passives cp on cp.character_id = (mm->>'character_id')::bigint
      where cp.params->>'effect' = 'ELYSIA_CHARM'
        and coalesce((cp.params->>'squad_adv_element')::boolean, false)) then
      select coalesce(jsonb_agg(mm || jsonb_build_object(
               'element_bp', x.bp,
               'effective_power', round(coalesce((mm->>'raid_power')::numeric,0) * x.bp / 10000.0, 2),
               'element_bp_base', (mm->>'element_bp')::integer,
               'charm_adv_element', public.raid_element_v1_adv_element(p_boss))), '[]'::jsonb)
        into v_members
      from jsonb_array_elements(v_members) mm
      cross join lateral (select public.raid_squad_v1_char_bp_charmed((mm->>'character_id')::bigint, p_boss,
                           (v_rules->>'adv_scale')::numeric, (v_rules->>'disadv_scale')::numeric) bp) x;
    end if;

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
    'classroom_id', (select st.classroom_id from public.students st where st.id = p_student_id), /*PASSIVE_V1:affinity_20261222*/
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
CREATE OR REPLACE FUNCTION public.raid_passive_v1_profile(p_effect jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_F         numeric := COALESCE((p_effect->>'final_power')::numeric, 0);
  v_sq_power  numeric := COALESCE((p_effect->>'squad_power')::numeric, 0);
  v_bench     numeric := COALESCE((p_effect->>'bench_bonus')::numeric, 0);
  v_per       numeric := COALESCE((p_effect->'rules'->>'bench_bonus_per')::numeric, 0.015);
  v_cap       numeric := COALESCE((p_effect->'rules'->>'bench_bonus_cap')::numeric, 0.60);
  v_bench_cnt integer := COALESCE((p_effect->>'bench_count')::integer, 0);
  v_greed     boolean;
  v_bench2    numeric;
  v_k         numeric;
  v_r         record;
BEGIN
  IF v_F <= 0 OR jsonb_typeof(p_effect->'squads') <> 'array' THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_effect->'squads') sq
    CROSS JOIN jsonb_array_elements(COALESCE(sq->'members','[]'::jsonb)) mem
    JOIN public.character_raid_passives cp ON cp.character_id = (mem->>'character_id')::bigint
    WHERE cp.params->>'effect' = 'NARTAS_GREED') INTO v_greed;
  v_bench2 := CASE WHEN v_greed THEN LEAST(v_cap + 0.20, v_per * v_bench_cnt) ELSE v_bench END;
  v_bench2 := GREATEST(v_bench2, v_bench);
  v_k := 1 + v_bench2;

  WITH m AS (
    SELECT (sq->>'squad_no')::int squad, (mem->>'slot')::int slot, (mem->>'character_id')::bigint cid,
           COALESCE((mem->>'effective_power')::numeric, 0) p,
           ((mem->>'slot')::int - 1) / 3 + 1 r, ((mem->>'slot')::int - 1) % 3 + 1 c,
           ep.primary_element pe, ep.secondary_element se /*PASSIVE_V1:v3_20261215*/,
           (SELECT cp1.attack_type FROM public.character_raid_passives cp1
             WHERE cp1.character_id = (mem->>'character_id')::bigint AND cp1.slot_no = 1) atk
    FROM jsonb_array_elements(p_effect->'squads') sq
    CROSS JOIN jsonb_array_elements(COALESCE(sq->'members','[]'::jsonb)) mem
    LEFT JOIN public.character_element_profiles ep ON ep.character_id = (mem->>'character_id')::bigint
  ),
  cm AS ( /*PASSIVE_V1:affinity_20261222*/ -- 이 반의 콜렉션 소속
    SELECT DISTINCT mm.character_id cid, mm.collection_id col
    FROM public.character_collection_members mm
    JOIN public.character_collections cc ON cc.id = mm.collection_id
    WHERE mm.is_active AND cc.is_active
      AND cc.classroom_id = NULLIF(p_effect->>'classroom_id', '')::int
      AND mm.character_id IN (SELECT cid FROM m)
  ),
  bm AS ( -- 인연 배율: 버프를 주는 편린(g) → 받는 편린(t). 같은 주 속성 ×1.3, 같은 콜렉션 ×1.3, 자기 자신은 ×1
    SELECT a.squad, a.slot gslot, b.slot tslot,
      CASE WHEN a.slot = b.slot THEN 1::numeric ELSE
        (CASE WHEN a.pe IS NOT NULL AND a.pe = b.pe THEN COALESCE((p_effect->'rules'->>'affinity_element')::numeric, 1.3) ELSE 1 END)
      * (CASE WHEN EXISTS (SELECT 1 FROM cm x JOIN cm y ON y.col = x.col WHERE x.cid = a.cid AND y.cid = b.cid)
              THEN COALESCE((p_effect->'rules'->>'affinity_collection')::numeric, 1.3) ELSE 1 END) END mult
    FROM m a JOIN m b ON b.squad = a.squad
  ),
  s_all AS (
    SELECT m.*, cp.slot_no pslot, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params,
           CASE WHEN cp.params->>'scope' = 'SQUAD' THEN (SELECT sum(o.p) FROM m o WHERE o.squad = m.squad) ELSE m.p END pb /*PASSIVE_V1:bond_20261222*/
    FROM m JOIN public.character_raid_passives cp ON cp.character_id = m.cid
  ),
  s AS (   -- 몰아넣기 막기 (OVERLAP_V1): 같은 패시브는 가장 센 것 1개만
           --  · 자기 자신만 강해지는 효과 → 학생 1명당 1개
           --  · 칸 조건이 있는 자기 강화 / 스쿼드 전체 강화 → 스쿼드마다 1개
           --  · 칸으로 옆을 돕는 효과(B1·B3·B4·B5), 반 전체 효과(D·G) → 그대로
           --  고르는 순서: 칸 조건을 채운 것 → 수치가 높은 것 → 공명력이 높은 것 → 앞 스쿼드 → 작은 칸 번호
    SELECT y.* FROM (
      SELECT x.*, row_number() OVER (
        PARTITION BY CASE
          WHEN x.code IN ('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4') THEN 'U#' || x.code || COALESCE('#' || (x.params->>'scope'), '') || COALESCE('#' || (x.params->>'effect'), '') /*PASSIVE_V1:bond_20261222*/
          WHEN x.code IN ('M1','M2','M6','S4','B2','B6') THEN 'Q#' || x.code || COALESCE('#' || (x.params->>'scope'), '') || COALESCE('#' || (x.params->>'effect'), '') || '#' || x.squad
          ELSE 'K#' || x.squad || '#' || x.slot || '#' || x.pslot END
        ORDER BY (CASE WHEN x.code = 'M6' THEN x.slot = 5
                       WHEN x.code = 'S4' THEN x.r = 1
                       WHEN x.code = 'M2' THEN EXISTS (
                         SELECT 1 FROM (VALUES (-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)) d(dr, dc)
                          WHERE x.r + d.dr BETWEEN 1 AND 3 AND x.c + d.dc BETWEEN 1 AND 3
                            AND NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = x.squad AND o.r = x.r + d.dr AND o.c = x.c + d.dc))
                       ELSE true END) DESC,
                 (CASE WHEN x.code = 'S2' THEN x.v * 25 / GREATEST(1, COALESCE(NULLIF(x.params->>'every','')::numeric, 25))
                       WHEN x.code IN ('B2','B6') THEN x.v * COALESCE((SELECT sum(t.p * bm.mult) FROM m t JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE t.squad = x.squad), 0) /*PASSIVE_V1:affinity_20261222*/
                       ELSE x.v END) DESC, /*PASSIVE_V1:grow_20261222*/
                 x.p DESC, x.squad, x.slot) AS rn
      FROM s_all x) y
    WHERE y.rn = 1
  ),
  buf AS (
    SELECT t.squad, t.slot, t.p, s.v * COALESCE((SELECT bm.mult FROM bm WHERE bm.squad = s.squad AND bm.gslot = s.slot AND bm.tslot = t.slot), 1) b /*PASSIVE_V1:affinity_20261222*/
    FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot
    WHERE (s.code = 'B1'
           AND (CASE WHEN s.series = '가로의' THEN t.r = s.r AND abs(t.c - s.c) = 1
                     WHEN s.series = '대각의' THEN abs(t.r - s.r) = 1 AND abs(t.c - s.c) = 1
                     WHEN s.series = '포위의' THEN greatest(abs(t.r - s.r), abs(t.c - s.c)) = 1
                     ELSE abs(t.r - s.r) + abs(t.c - s.c) = 1 END)
           AND (s.params->>'element' IS NULL OR t.pe = s.params->>'element'))
       OR (s.code = 'B4' AND t.c = s.c AND t.r = s.r - 1)
       OR (s.code = 'B5' AND s.r = 3 AND t.r = 1)
    UNION ALL
    SELECT t.squad, t.slot, t.p, s.v * COALESCE((SELECT bm.mult FROM bm WHERE bm.squad = s.squad AND bm.gslot = s.slot AND bm.tslot = t.slot), 1) /*PASSIVE_V1:affinity_20261222*/
    FROM s JOIN m t ON t.squad = s.squad AND t.pe = s.params->>'element'
    WHERE s.code = 'B3'
      AND (SELECT count(*) FROM m x WHERE x.squad = s.squad AND x.pe = s.params->>'element') >= 3
  ),
  recv AS (
    SELECT squad, slot, max(p) p, LEAST(6.00, sum(b)) b /*PASSIVE_V1:buff_cap_600_20261221*/ FROM buf GROUP BY squad, slot
  ),
  pen AS (
    SELECT t.p * 0.06 x
    FROM s JOIN m t ON t.squad = s.squad AND t.r = s.r AND abs(t.c - s.c) = 1
    WHERE s.code = 'M1'
  ),
  greed AS (
    SELECT t.p * COALESCE((s.params->>'squad_bonus')::numeric, 0.10) x
    FROM s JOIN m t ON t.squad = s.squad
    WHERE s.params->>'effect' = 'NARTAS_GREED' AND (s.params->>'attack_type' IS NULL OR t.atk = s.params->>'attack_type')
  ),
  selfs AS (
    SELECT CASE
      WHEN s.code = 'M1' THEN s.p * s.v
      WHEN s.params->>'effect' = 'SHADOW_STRIKE' THEN /*PASSIVE_V1:bond_20261222*/
        CASE WHEN NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = s.squad AND abs(o.r - s.r) + abs(o.c - s.c) = 1)
             THEN COALESCE((s.params->>'borrow')::numeric, 0.5) * COALESCE((SELECT max(o.p) FROM m o WHERE o.squad = s.squad AND o.slot <> s.slot), 0)
             ELSE 0 END
      WHEN s.params->>'effect' = 'MORGANA_STRINGS' THEN /*PASSIVE_V1:morgana_barakas_20261225*/ -- 모르가나 꼭두각시 실: 앞줄이면 왼쪽·오른쪽·바로 아래 동료의 힘을 빼앗음 (빼앗은 25% - 동료가 잃는 5%)
        CASE WHEN s.r = 1 THEN (COALESCE((s.params->>'steal')::numeric, 0.25) - COALESCE((s.params->>'cost')::numeric, 0.05))
          * COALESCE((SELECT sum(o.p) FROM m o WHERE o.squad = s.squad AND ((o.r = s.r AND abs(o.c - s.c) = 1) OR (o.c = s.c AND o.r = s.r + 1))), 0)
          ELSE 0 END
      WHEN s.code = 'M2' THEN s.p * s.v * (
        SELECT count(*) FROM (VALUES (-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)) d(dr, dc)
        WHERE s.r + d.dr BETWEEN 1 AND 3 AND s.c + d.dc BETWEEN 1 AND 3
          AND NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = s.squad AND o.r = s.r + d.dr AND o.c = s.c + d.dc))
      WHEN s.code = 'M6' AND s.slot = 5 THEN s.p * s.v
      WHEN s.code = 'S3' THEN s.pb * s.v
      WHEN s.params->>'effect' = 'ELYSIA_THRONE' AND s.slot = 5 THEN
        0.30 * (SELECT COALESCE(sum(o.p), 0) FROM m o WHERE o.squad = s.squad AND o.slot <> s.slot)
      WHEN s.params->>'effect' = 'LUCIFERA_BLADE' THEN /*PASSIVE_V1:lucifera_v2*/
        s.p * (COALESCE((s.params->>'self_bonus')::numeric, 0.30)
               + COALESCE((s.params->>'per_ally')::numeric, 0.10)
                 * (SELECT count(*) FROM m o WHERE o.squad = s.squad AND o.slot <> s.slot
                     AND COALESCE(s.params->>'element', 'DARK') IN (o.pe, o.se)))
      ELSE 0 END x
    FROM s
  ),
  sqp AS (SELECT squad, sum(p) p FROM m GROUP BY squad)
  SELECT
    COALESCE((SELECT sum(p * b) FROM recv), 0)
      + COALESCE((SELECT sum(x) FROM greed), 0)
      - COALESCE((SELECT sum(x) FROM pen), 0)
      + COALESCE((SELECT sum(x) FROM selfs), 0)                                     AS static_raw,
    COALESCE((SELECT sum(pb * v) FROM s WHERE code = 'M3'), 0)                        AS low_hp,
    COALESCE((SELECT sum(pb * v) FROM s WHERE code = 'M4'), 0)                        AS groggy,
    COALESCE((SELECT sum(pb * v) FROM s WHERE code = 'M7'), 0)                        AS enrage,
    COALESCE((SELECT sum(pb * v) FROM s WHERE code = 'M5'), 0)
      + COALESCE((SELECT sum(COALESCE((x.params->>'per_stack')::numeric, 0.02) * q.p) FROM s x JOIN sqp q ON q.squad = x.squad
                   WHERE x.params->>'effect' = 'SIG_STREAM'), 0)                   AS stack, /*PASSIVE_V1:grow_20261222*/
    0::numeric                                                                       AS front30, /*PASSIVE_V1:grow_20261222*/ -- 선봉은 ramp60으로 옮김
    COALESCE((SELECT sum(pb * v) FROM s WHERE code = 'S5'), 0)                        AS weak,
    COALESCE((SELECT sum(x.v * t.p * bm.mult) FROM s x JOIN m t ON t.squad = x.squad
               JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE x.code = 'B2'), 0) AS drum, /*PASSIVE_V1:affinity_20261222*/
    0::numeric                                                                       AS early30, /*PASSIVE_V1:grow_20261222*/ -- 각성의 노래는 ramp60으로 옮김
    COALESCE((SELECT sum(pb * v) FROM s WHERE code = 'S4' AND r = 1), 0)
      + COALESCE((SELECT sum(x.v * t.p * bm.mult) FROM s x JOIN m t ON t.squad = x.squad
                   JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE x.code = 'B6'), 0) AS ramp60, /*PASSIVE_V1:affinity_20261222*/
    COALESCE((SELECT jsonb_agg(z.g) FROM (
       SELECT jsonb_build_object('mode','TIME_STEP','key','SIG_COUNCIL','step',COALESCE((x.params->>'step_s')::numeric,20),'steps',COALESCE((x.params->>'steps')::numeric,8),
                'amt', COALESCE((x.params->>'per_step')::numeric,0.03) * COALESCE((x.params->>'steps')::numeric,8) * q.p * v_k) g
         FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.params->>'effect' = 'SIG_COUNCIL'
       UNION ALL
       SELECT jsonb_build_object('mode','TIME_STEP','key','SIG_TRANSFORM','step',COALESCE((x.params->>'step_s')::numeric,10),'steps',COALESCE((x.params->>'steps')::numeric,10),
                'amt', COALESCE((x.params->>'per_step')::numeric,0.10) * COALESCE((x.params->>'steps')::numeric,10) * x.p * v_k,
                'crit_bp', COALESCE((x.params->>'max_crit_bp')::int,1000))
         FROM s x WHERE x.params->>'effect' = 'SIG_TRANSFORM'
       UNION ALL
       SELECT jsonb_build_object('mode','TIME_STEP','key','SIG_PARFAIT','step',COALESCE((x.params->>'step_s')::numeric,15),'steps',COALESCE((x.params->>'steps')::numeric,10),
                'amt', COALESCE((x.params->>'per_step')::numeric,0.06) * COALESCE((x.params->>'steps')::numeric,10) * (SELECT max(o.p) FROM m o WHERE o.squad = x.squad) * v_k)
         FROM s x WHERE x.params->>'effect' = 'SIG_PARFAIT'
       UNION ALL
       SELECT jsonb_build_object('mode','BARRIER_LOSS','key','SIG_STAGE','steps',COALESCE((x.params->>'steps')::numeric,8),
                'amt', COALESCE((x.params->>'per_step')::numeric,0.04) * COALESCE((x.params->>'steps')::numeric,8) * q.p * v_k)
         FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.params->>'effect' = 'SIG_STAGE'
       UNION ALL
       SELECT jsonb_build_object('mode','COMPOUND','key','SIG_COMPOUND','step',COALESCE((x.params->>'step_s')::numeric,10),
                'rate',COALESCE((x.params->>'rate')::numeric,0.05),'cap',COALESCE((x.params->>'cap')::numeric,1.0),'amt', x.p * v_k)
         FROM s x WHERE x.params->>'effect' = 'SIG_COMPOUND'
       UNION ALL
       SELECT jsonb_build_object('mode','BOSS_HP','key','SIG_HEADWIND','steps',COALESCE((x.params->>'steps')::numeric,9),
                'amt', COALESCE((x.params->>'per_step')::numeric,0.12) * COALESCE((x.params->>'steps')::numeric,9) * x.p * v_k)
         FROM s x WHERE x.params->>'effect' = 'SIG_HEADWIND'
       UNION ALL
       SELECT jsonb_build_object('mode','DELAY','key','SIG_MIRACLE',
                'at', CASE WHEN EXISTS (SELECT 1 FROM m o WHERE o.squad = x.squad AND o.cid = COALESCE((x.params->>'bond_cid')::bigint, 0))
                           THEN COALESCE((x.params->>'bond_at_s')::numeric,60) ELSE COALESCE((x.params->>'at_s')::numeric,90) END,
                'amt', COALESCE((x.params->>'squad_bonus')::numeric,0.20) * q.p * v_k)
         FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.params->>'effect' = 'SIG_MIRACLE'
    ) z), '[]'::jsonb)                                                                AS grow,
    COALESCE((SELECT min(GREATEST(1, COALESCE(NULLIF(params->>'every','')::int, 25))) FROM s WHERE code = 'S2'), 25) AS combo_every,
    COALESCE((SELECT sum(COALESCE((x.params->>'squad_bonus')::numeric, 0.25) * q.p + COALESCE((x.params->>'self_bonus')::numeric, 0) * x.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.params->>'effect' = 'LUCIFERA_WINGS'), 0) AS lucifera,
    COALESCE((SELECT sum(5.0 * p) FROM s WHERE params->>'effect' = 'RAFINEA_UNSEAL'), 0) AS rafinea,
    COALESCE((SELECT sum(COALESCE((params->>'per_petal')::numeric, 0.003) * p) FROM s WHERE params->>'effect' = 'ELYSIA_PETALS'), 0) AS petal,
    EXISTS (SELECT 1 FROM s WHERE params->>'effect' = 'ELYSIA_PETALS')               AS bloom,
    COALESCE((SELECT sum(COALESCE((params->>'self_bonus')::numeric, 1.2) * p) FROM s WHERE params->>'effect' = 'BARAKAS_DRAW'), 0) AS draw, /*PASSIVE_V1:morgana_barakas_20261225*/
    COALESCE((SELECT sum(COALESCE((params->>'self_bonus')::numeric, 0.5) * p) FROM s WHERE params->>'effect' = 'MORGANA_ENCORE'), 0) AS encore_self,
    COALESCE((SELECT max(COALESCE((params->>'owner_bonus')::numeric, 0.20)) FROM s WHERE params->>'effect' = 'BARAKAS_VERDICT'), 0) AS verdict_owner,
    COALESCE((SELECT sum(v) FROM s WHERE code = 'S2'), 0)                            AS combo,
    COALESCE((SELECT sum(COALESCE((params->>'crit_bp')::int, 300)) FROM s WHERE code = 'S3'), 0)                    AS crit_bp,
    COALESCE((SELECT sum(v) FROM s WHERE code = 'S6'), 0)                            AS crit_dmg,
    COALESCE((SELECT sum(v) FROM s WHERE code = 'B7'), 0)                            AS groggy_crit_dmg,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S1'), 0)                        AS ember,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'G4'), 0)                        AS thorns,
    EXISTS (SELECT 1 FROM s WHERE params->>'effect' = 'SHIELD_DAMAGE_MULT')          AS shield2,
    COALESCE((SELECT jsonb_object_agg(pe, round(sp * (1 + v_bench2), 2))
                FROM (SELECT pe, sum(p) sp FROM m WHERE pe IS NOT NULL GROUP BY pe) e), '{}'::jsonb) AS elem,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('k', k, 'v', v)) FROM (
       SELECT CASE WHEN code = 'D2' THEN 'D2:' || (params->>'element') ELSE code END k, v
         FROM s WHERE code IN ('D1','D2','D3','D4','D5','G1','G2','G3','G5','G6')
       UNION ALL SELECT 'WINGS', 0.05 FROM s WHERE params->>'effect' = 'LUCIFERA_WINGS'
       UNION ALL SELECT 'CHARM', 0.20 FROM s WHERE params->>'effect' = 'ELYSIA_CHARM'
       UNION ALL SELECT 'ENCORE', COALESCE((params->>'boss_vuln')::numeric, 0.25) FROM s WHERE params->>'effect' = 'MORGANA_ENCORE' /*PASSIVE_V1:morgana_barakas_20261225*/
       UNION ALL SELECT 'ENCORE_S', COALESCE((params->>'duration_s')::numeric, 10) FROM s WHERE params->>'effect' = 'MORGANA_ENCORE'
       UNION ALL SELECT 'VERDICT', COALESCE((params->>'class_bonus')::numeric, 0.10) FROM s WHERE params->>'effect' = 'BARAKAS_VERDICT') c), '[]'::jsonb) AS cls,
    COALESCE((SELECT jsonb_agg(DISTINCT cid) FROM s), '[]'::jsonb)                   AS chars
  INTO v_r;

  RETURN jsonb_build_object(
    'version', 'PASSIVE_V1',
    'F', round(v_F, 2),
    'bench_bonus', round(v_bench2, 4),
    'static_add', round(v_r.static_raw * v_k + v_sq_power * (v_bench2 - v_bench), 2),
    'low_hp', round(v_r.low_hp * v_k, 2),
    'groggy', round(v_r.groggy * v_k, 2),
    'enrage', round(v_r.enrage * v_k, 2),
    'stack', round(v_r.stack * v_k, 2),
    'front30', round(v_r.front30 * v_k, 2),
    'weak', round(v_r.weak * v_k, 2),
    'drum', round(v_r.drum * v_k, 2),
    'early30', round(v_r.early30 * v_k, 2),
    'ramp60', round(v_r.ramp60 * v_k, 2), /*PASSIVE_V1:grow_20261222*/
    'draw', round(v_r.draw * v_k, 2), /*PASSIVE_V1:morgana_barakas_20261225*/
    'encore_self', round(v_r.encore_self * v_k, 2),
    'verdict_owner', round(v_r.verdict_owner, 4),
    'grow', v_r.grow,
    'combo_every', v_r.combo_every,
    'lucifera', round(v_r.lucifera * v_k, 2),
    'rafinea', round(v_r.rafinea * v_k, 2),
    'petal', round(v_r.petal * v_k, 2),
    'bloom', v_r.bloom,
    'combo', round(v_r.combo, 4),
    'crit_bp', v_r.crit_bp,
    'crit_dmg', round(v_r.crit_dmg, 4),
    'groggy_crit_dmg', round(v_r.groggy_crit_dmg, 4),
    'ember', round(v_r.ember * v_k, 2),
    'thorns', round(v_r.thorns * v_k, 2),
    'shield_mult', CASE WHEN v_r.shield2 THEN 2 ELSE 1 END,
    'elem', v_r.elem,
    'class', v_r.cls,
    'chars', v_r.chars);
END;
$function$;
CREATE OR REPLACE FUNCTION public.raid_passive_v1_batch(p_pv jsonb, p_class jsonb, p_t numeric, p_hp_ratio numeric, p_groggy boolean, p_enrage boolean, p_barrier_ratio numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  cv jsonb := COALESCE(p_class->'v', '{}'::jsonb);
  t  numeric := GREATEST(0, COALESCE(p_t, 0));
  v_add numeric := COALESCE((p_pv->>'static_add')::numeric, 0);
  v_vuln numeric := 0;
  v_charm numeric := 0;
  v_e record;
  v_g record; /*PASSIVE_V1:grow_20261222*/
  v_crit_extra integer := 0;
  v_used jsonb := COALESCE(p_class->'used', '{}'::jsonb); /*PASSIVE_V1:morgana_barakas_20261225*/
  v_since_ge numeric := NULLIF(p_class->'ctx'->>'since_groggy_end', '')::numeric;
  v_encore numeric := 0;
  v_verdict numeric := 0;
BEGIN
  IF COALESCE(p_hp_ratio, 1) <= 0.30 THEN v_add := v_add + COALESCE((p_pv->>'low_hp')::numeric, 0); END IF;
  IF p_groggy THEN v_add := v_add + COALESCE((p_pv->>'groggy')::numeric, 0); END IF;
  IF p_enrage THEN v_add := v_add + COALESCE((p_pv->>'enrage')::numeric, 0); END IF;
  IF t < 30 THEN v_add := v_add + COALESCE((p_pv->>'front30')::numeric, 0) + COALESCE((p_pv->>'early30')::numeric, 0); END IF;
  /*PASSIVE_V1:grow_20261222*/ -- 선봉의 기세·차오르는 노래: 0초→60초 동안 차오르고 그 뒤 유지
  v_add := v_add + COALESCE((p_pv->>'ramp60')::numeric, 0) * LEAST(1, t / 60.0);
  -- 초고가 편린 시그니처: 시간·방벽·보스 체력에 따라 자라는 값
  FOR v_g IN SELECT value FROM jsonb_array_elements(COALESCE(p_pv->'grow', '[]'::jsonb)) LOOP
    v_add := v_add + COALESCE((v_g.value->>'amt')::numeric, 0) * CASE v_g.value->>'mode'
      WHEN 'TIME_STEP' THEN LEAST(1, floor(t / GREATEST(1, (v_g.value->>'step')::numeric)) / GREATEST(1, (v_g.value->>'steps')::numeric))
      WHEN 'BARRIER_LOSS' THEN CASE WHEN p_barrier_ratio IS NULL THEN 0
        ELSE LEAST(1, floor(GREATEST(0, 1 - p_barrier_ratio) * 10 + 0.000001) / GREATEST(1, (v_g.value->>'steps')::numeric)) END
      WHEN 'COMPOUND' THEN LEAST(COALESCE((v_g.value->>'cap')::numeric, 1),
        power(1 + COALESCE((v_g.value->>'rate')::numeric, 0), floor(t / GREATEST(1, (v_g.value->>'step')::numeric))) - 1)
      WHEN 'BOSS_HP' THEN LEAST(1, floor(GREATEST(0, 1 - COALESCE(p_hp_ratio, 1)) * 10 + 0.000001) / GREATEST(1, (v_g.value->>'steps')::numeric))
      WHEN 'DELAY' THEN CASE WHEN t >= COALESCE((v_g.value->>'at')::numeric, 90) THEN 1 ELSE 0 END
      ELSE 0 END;
    IF (v_g.value->>'crit_bp') IS NOT NULL
       AND floor(t / GREATEST(1, (v_g.value->>'step')::numeric)) >= COALESCE((v_g.value->>'steps')::numeric, 1) THEN
      v_crit_extra := v_crit_extra + (v_g.value->>'crit_bp')::integer;
    END IF;
  END LOOP;
  IF t >= 24 AND mod(t, 24) < 8 THEN v_add := v_add + COALESCE((p_pv->>'drum')::numeric, 0); END IF;
  IF p_barrier_ratio IS NOT NULL AND p_barrier_ratio <= 0.50 THEN v_add := v_add + COALESCE((p_pv->>'rafinea')::numeric, 0); END IF;
  IF (p_barrier_ratio IS NOT NULL AND p_barrier_ratio < 0.60) OR (COALESCE(p_class->'used', '{}'::jsonb) ? 'WINGS') THEN v_add := v_add + COALESCE((p_pv->>'lucifera')::numeric, 0); END IF;
  FOR v_e IN SELECT key, value FROM jsonb_each_text(COALESCE(p_pv->'elem', '{}'::jsonb)) LOOP
    v_add := v_add + v_e.value::numeric * COALESCE((cv->>('D2:' || v_e.key))::numeric, 0);
  END LOOP;
  IF t >= 20 AND mod(t, 20) < 6 THEN v_vuln := v_vuln + COALESCE((cv->>'D1')::numeric, 0); END IF;
  IF p_groggy THEN v_vuln := v_vuln + COALESCE((cv->>'D5')::numeric, 0); END IF;
  v_vuln := LEAST(0.30, v_vuln);
  /*PASSIVE_V1:morgana_barakas_20261225*/
  -- 바라카스 발검·종언의 선고: 보스 체력이 처음 50% 아래로 내려간 뒤(전투 기록 used.DRAW)부터 끝까지
  IF v_used ? 'DRAW' THEN
    v_add := v_add + COALESCE((p_pv->>'draw')::numeric, 0);
    v_verdict := COALESCE((cv->>'VERDICT')::numeric, 0) + COALESCE((p_pv->>'verdict_owner')::numeric, 0);
  END IF;
  -- 모르가나 앙코르: 그로기가 끝난 뒤 10초 동안 (반 전체 효과는 가장 센 1개만)
  IF cv ? 'ENCORE' AND v_since_ge IS NOT NULL AND v_since_ge >= 0 AND v_since_ge < COALESCE((cv->>'ENCORE_S')::numeric, 10) THEN
    v_encore := COALESCE((cv->>'ENCORE')::numeric, 0.25);
    v_add := v_add + COALESCE((p_pv->>'encore_self')::numeric, 0);
  END IF;
  IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN v_charm := COALESCE((cv->>'CHARM')::numeric, 0.20); END IF;
  RETURN jsonb_build_object(
    'F', GREATEST(1, COALESCE((p_pv->>'F')::numeric, 1)), 'add', v_add, 'vuln', 1 + v_vuln + v_charm + v_encore + v_verdict,
    'weak', COALESCE((p_pv->>'weak')::numeric, 0), 'stack', COALESCE((p_pv->>'stack')::numeric, 0),
    'petal', COALESCE((p_pv->>'petal')::numeric, 0), 'bloom', COALESCE((p_pv->>'bloom')::boolean, false),
    'combo', COALESCE((p_pv->>'combo')::numeric, 0), 'combo_every', GREATEST(1, COALESCE((p_pv->>'combo_every')::integer, 25)), /*PASSIVE_V1:grow_20261222*/
    'crit_bp', COALESCE((p_pv->>'crit_bp')::integer, 0) + v_crit_extra,
    'crit_dmg', 1 + COALESCE((p_pv->>'crit_dmg')::numeric, 0)
                  + CASE WHEN p_groggy THEN COALESCE((p_pv->>'groggy_crit_dmg')::numeric, 0) ELSE 0 END,
    'break', 1 + COALESCE((cv->>'D3')::numeric, 0),
    'shield', COALESCE((p_pv->>'shield_mult')::numeric, 1) * (1 + COALESCE((cv->>'D3')::numeric, 0)),
    'heal_cut', LEAST(0.90, COALESCE((cv->>'D4')::numeric, 0)),
    'reflect_cut', LEAST(0.90, COALESCE((cv->>'G6')::numeric, 0)),
    'charm', v_charm > 0, 'encore', v_encore > 0, 'drawn', v_used ? 'DRAW');
END;
$function$;
CREATE OR REPLACE FUNCTION public.submit_raid_tap_batch(p_raid_id bigint, p_batch_id uuid, p_taps jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_student_id integer;
  v_participant public.raid_participants%ROWTYPE;
  v_existing jsonb;
  v_raid public.raids%ROWTYPE;
  v_phase public.raid_phases%ROWTYPE;
  v_combat public.raid_combat_states%ROWTYPE;
  v_pattern_run public.raid_pattern_runs%ROWTYPE;
  v_pattern public.raid_patterns%ROWTYPE;
  v_pattern_active boolean:=false;
  v_pattern_type text:=NULL;
  v_pattern_state jsonb:='{}'::jsonb;

  v_requested integer;
  v_recent_accepted integer:=0;
  v_rate_available integer:=0;
  v_rate_tokens numeric:=0;
  v_rate_capacity numeric:=0;
  v_rate_elapsed numeric:=0;
  v_tap jsonb;
  v_x numeric;
  v_y numeric;
  v_zone_key text;
  v_zone_multiplier numeric:=1;
  v_pattern_multiplier numeric:=1;
  v_groggy_multiplier numeric:=1;
  v_enrage_multiplier numeric:=1;
  v_player_multiplier numeric:=1;
  v_roll numeric;
  v_damage bigint;
  v_boss_damage bigint;
  v_objective_damage bigint;
  v_is_crit boolean;
  v_accepted integer:=0;
  v_rejected integer:=0;
  v_crit_count integer:=0;
  v_batch_damage bigint:=0;
  v_min_damage bigint;
  v_max_damage bigint:=0;
  v_hp_before bigint;
  v_hp_working bigint;
  v_results jsonb:='[]'::jsonb;
  v_result jsonb;
  v_my_total bigint;
  v_now timestamptz;

  v_objective_max bigint:=0;
  v_objective_before bigint:=0;
  v_objective_after bigint:=0;
  v_objective_progress bigint:=0;
  v_pattern_success boolean:=false;
  v_success_type text:=NULL;
  v_success_result jsonb:='{}'::jsonb;
  v_success_groggy_seconds numeric:=0;
  v_success_groggy_multiplier numeric:=1;

  v_targets jsonb:='[]'::jsonb;
  v_target_result jsonb;
  v_target_index integer:=-1;
  v_target_key text:=NULL;
  v_target_label text:=NULL;
  v_target_destroyed boolean:=false;
  v_expected_index integer:=0;
  v_mode text:=NULL;
  v_all_destroyed boolean:=false;

  v_heal_ratio numeric:=0;
  v_heal_amount bigint:=0;
  v_absorbed_damage bigint:=0;
  v_reflect_ratio numeric:=0;
  v_reflected_damage bigint:=0;
  v_batch_barrier_fixed bigint:=0;
  v_batch_barrier_ratio numeric:=0;
  v_barrier_result jsonb;
  v_barrier_collapsed boolean:=false;
  v_reflect_boss_multiplier numeric:=1;

  v_boss_pattern_multiplier numeric:=1;
  v_damage_reduction numeric:=0;
  v_efficiency_multiplier numeric:=1;
  v_max_difference_percent numeric:=25;
  v_min_target_damage bigint:=0;
  v_selected_target_damage bigint:=0;
  v_selected_target_max bigint:=1;
  v_unbalanced_efficiency numeric:=0.35;
  v_wrong boolean:=false;
  v_wrong_count integer:=0;
  v_wrong_fixed bigint:=0;
  v_wrong_ratio numeric:=0;
  v_wrong_heal_ratio numeric:=0;
  v_wrong_time_penalty numeric:=0;
  v_total_time_penalty numeric:=0;
  v_reset_on_wrong boolean:=false;
  v_bonus_damage bigint:=0;

  v_pattern_effect text:=NULL;
  v_tap_boss_heal bigint:=0;
  v_tap_reflect bigint:=0;

  v_break_damage bigint:=0;
  v_break_before bigint:=0;
  v_break_after bigint:=0;
  v_break_max bigint:=0;
  v_break_success boolean:=false;
  /*CLASH_V1:vars*/ v_clash_ctx jsonb:='{}'::jsonb; /*CLASH_TRIGGER_RATIO:vars*/ v_clash_ratio numeric:=0.5; v_clash_armed boolean:=false; v_clash_trigger boolean:=false; /*INSCRIPTION:vars*/ v_corrupted boolean:=false; v_corruption_heal bigint:=0; /*HP_LOCK_V1:vars*/ v_lock_floor bigint:=0; v_lock_unlocked boolean:=false; /*SPECIAL_V1:vars*/ v_special jsonb:='{}'::jsonb; v_special_ward numeric:=0; v_special_floor bigint:=0; /*PASSIVE_V1:vars*/ v_pv boolean:=false; v_pvb jsonb; v_pv_F numeric:=1; v_pv_add numeric:=0; v_pv_vuln numeric:=1; v_pv_weak numeric:=0; v_pv_stack numeric:=0; v_pv_petal numeric:=0; v_pv_bloom boolean:=false; v_pv_combo numeric:=0; v_pv_critbp integer:=0; v_pv_critdmg numeric:=1; v_pv_break numeric:=1; v_pv_shield numeric:=1; v_pv_tapno bigint:=0; v_pv_mult numeric:=1; v_pv_petals integer:=0; /*PASSIVE_V1:grow_20261222*/ v_pv_combo_every integer:=25; /*PASSIVE_V1:morgana_barakas_20261225*/ v_pv_since_ge numeric;
BEGIN
  IF p_batch_id IS NULL THEN RAISE EXCEPTION 'Batch id is required' USING ERRCODE='P0213'; END IF;
  IF jsonb_typeof(p_taps)<>'array' THEN RAISE EXCEPTION 'Tap payload must be an array' USING ERRCODE='P0213'; END IF;
  v_requested:=jsonb_array_length(p_taps);
  IF v_requested<1 OR v_requested>25 THEN RAISE EXCEPTION 'Tap batch size must be between 1 and 25' USING ERRCODE='P0213'; END IF;

  v_student_id:=public.raid_current_student_for_raid(p_raid_id);
  SELECT * INTO v_participant FROM public.raid_participants rp WHERE rp.raid_id=p_raid_id AND rp.student_id=v_student_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid participant snapshot not found' USING ERRCODE='P0202'; END IF;

  SELECT rab.result_payload INTO v_existing FROM public.raid_attack_batches rab
   WHERE rab.participant_id=v_participant.id AND rab.client_batch_id=p_batch_id;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  -- V1.5 performance V2: never queue dozens of attack transactions behind one Raid lock.
  IF NOT pg_try_advisory_xact_lock(77116, (p_raid_id % 2147483647)::integer) THEN
    RETURN jsonb_build_object('busy',true,'retry_after_ms',120 + floor(random()*220)::integer,'raid_id',p_raid_id,'batch_id',p_batch_id::text);
  END IF;

  BEGIN
    SELECT * INTO v_raid FROM public.raids r WHERE r.id=p_raid_id FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('busy',true,'retry_after_ms',160 + floor(random()*260)::integer,'raid_id',p_raid_id,'batch_id',p_batch_id::text);
  END;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid not found' USING ERRCODE='P0202'; END IF;

  SELECT rab.result_payload INTO v_existing FROM public.raid_attack_batches rab
   WHERE rab.participant_id=v_participant.id AND rab.client_batch_id=p_batch_id;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
  IF v_raid.status<>'ACTIVE' THEN RAISE EXCEPTION 'Raid is not accepting attacks' USING ERRCODE='P0215'; END IF;
  /*INSCRIPTION:frozen*/
  IF public.raid_inscription_is_active(p_raid_id) THEN
    v_result:=jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','INSCRIPTION_ACTIVE')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','ACTIVE','barrier_collapsed',false,
      'inscription_active',true,'clash_triggered',false,'pattern',NULL);
    INSERT INTO public.raid_attack_batches(
      raid_id,participant_id,client_batch_id,requested_taps,accepted_taps,rejected_taps,total_damage,crit_count,
      zone_summary,damage_summary,result_payload,raid_hp_before,raid_hp_after,created_at
    ) VALUES (
      p_raid_id,v_participant.id,p_batch_id,v_requested,0,v_requested,0,0,
      jsonb_build_object('inscription_active',true),jsonb_build_object('min',0,'max',0,'avg',0),
      v_result,v_raid.current_hp,v_raid.current_hp,clock_timestamp()
    );
    RETURN v_result;
  END IF;
  /*CLASH_V1:frozen_guard*/
  v_clash_ctx:=public.raid_clash_attack_context(p_raid_id);
  IF COALESCE((v_clash_ctx->>'frozen')::boolean,false) THEN
    v_result:=jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','CLASH_ACTIVE')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','ACTIVE','barrier_collapsed',false,
      'clash_active',true,'clash_triggered',false,'pattern',NULL);
    INSERT INTO public.raid_attack_batches(
      raid_id,participant_id,client_batch_id,requested_taps,accepted_taps,rejected_taps,total_damage,crit_count,
      zone_summary,damage_summary,result_payload,raid_hp_before,raid_hp_after,created_at
    ) VALUES (
      p_raid_id,v_participant.id,p_batch_id,v_requested,0,v_requested,0,0,
      jsonb_build_object('clash_active',true),jsonb_build_object('min',0,'max',0,'avg',0),
      v_result,v_raid.current_hp,v_raid.current_hp,clock_timestamp()
    );
    RETURN v_result;
  END IF;
  /*SPECIAL_V1:timeout*/
  IF public.raid_special_timeout(p_raid_id) THEN
    RETURN jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','TIME_UP')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','FAILED','barrier_collapsed',false,
      'time_up',true,'clash_triggered',false,'pattern',NULL);
  END IF;
  /*SPECIAL_V2:intro*/
  IF v_raid.starts_at IS NOT NULL AND v_raid.starts_at > clock_timestamp()
     AND COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false) THEN
    RETURN jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','INTRO')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','ACTIVE','barrier_collapsed',false,
      'intro_active',true,'clash_triggered',false,'pattern',NULL);
  END IF;
  /*SPECIAL_PATTERN:block*/
  IF EXISTS (SELECT 1 FROM public.raid_combat_states scs
               JOIN public.raid_pattern_runs spr ON spr.id=scs.active_pattern_run_id
               JOIN public.raid_patterns spp ON spp.id=spr.pattern_id
              WHERE scs.raid_id=p_raid_id AND spr.status='ACTIVE' AND spr.ends_at>clock_timestamp()
                AND public.raid_special_kind(spp.config) IS NOT NULL AND public.raid_special_kind(spp.config)<>'THORN' /*SPECIAL_PATTERN:thorn_taps*/) THEN
    RETURN jsonb_build_object(
      'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',0,'rejected',v_requested,
      'results',(SELECT COALESCE(jsonb_agg(jsonb_build_object('accepted',false,'reason','SPECIAL_PATTERN')),'[]'::jsonb) FROM generate_series(1,v_requested)),
      'raid_hp',v_raid.current_hp,
      'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 0 END,
      'my_total_damage',v_participant.total_damage,'raid_status','ACTIVE','barrier_collapsed',false,
      'special_pattern_active',true,'clash_triggered',false,'pattern',NULL);
  END IF;
  /*CLASH_TRIGGER_RATIO:armed*/ v_clash_ratio:=public.raid_clash_trigger_ratio(p_raid_id); v_clash_armed:=COALESCE((v_clash_ctx->>'armed')::boolean,false) AND v_raid.max_hp>0 AND (v_raid.current_hp>v_raid.max_hp*v_clash_ratio OR COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean,false)) AND NOT public.raid_special_quiet_block(p_raid_id) /*SPECIAL_PATTERN:clash_defer*/;

  SELECT * INTO v_participant FROM public.raid_participants rp WHERE rp.id=v_participant.id FOR UPDATE;
  v_now:=clock_timestamp();
  IF v_participant.attack_blocked THEN RAISE EXCEPTION 'Raid attacks are blocked for this participant' USING ERRCODE='42501'; END IF;
  /*INSCRIPTION:corrupted_flag*/ v_corrupted:=public.raid_corruption_active(p_raid_id,v_participant.id);

  SELECT * INTO v_combat FROM public.raid_combat_states WHERE raid_id=p_raid_id FOR UPDATE;
  IF FOUND THEN
    v_enrage_multiplier:=CASE WHEN v_combat.enrage_active THEN GREATEST(0,COALESCE(v_combat.enrage_player_damage_multiplier,1)) ELSE 1 END;
    v_groggy_multiplier:=CASE WHEN v_combat.groggy_until IS NOT NULL AND v_combat.groggy_until>v_now THEN GREATEST(0,COALESCE(v_combat.groggy_damage_multiplier,1)) ELSE 1 END;
    v_player_multiplier:=v_enrage_multiplier*v_groggy_multiplier;
    IF v_combat.active_pattern_run_id IS NOT NULL THEN
      SELECT * INTO v_pattern_run FROM public.raid_pattern_runs
       WHERE id=v_combat.active_pattern_run_id AND raid_id=p_raid_id FOR UPDATE;
      IF FOUND AND v_pattern_run.status='ACTIVE' AND v_pattern_run.ends_at>v_now THEN
        SELECT * INTO v_pattern FROM public.raid_patterns WHERE id=v_pattern_run.pattern_id;
        v_pattern_active:=FOUND;
        IF v_pattern_active THEN
          v_pattern_type:=CASE WHEN v_pattern.pattern_type='BOSS_STRIKE' THEN 'ULTIMATE' ELSE v_pattern.pattern_type END;
          v_pattern_state:=v_pattern_run.state;
        END IF;
      END IF;
    END IF;
  END IF;

  IF v_pattern_active THEN
    IF v_pattern_type IN ('BREAK','ULTIMATE') THEN
      v_objective_max:=GREATEST(1::bigint,COALESCE(NULLIF(v_pattern_state->>'objective_max_hp','')::bigint,1));
      v_objective_before:=GREATEST(0::bigint,COALESCE(NULLIF(v_pattern_state->>'objective_current_hp','')::bigint,v_objective_max));
      v_objective_after:=v_objective_before;
      IF v_pattern_type='BREAK' THEN v_break_max:=v_objective_max; v_break_before:=v_objective_before; v_break_after:=v_objective_before; END IF;
    ELSIF v_pattern_type='ABSORB' THEN
      v_heal_ratio:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'heal_ratio','')::numeric,1));
    ELSIF v_pattern_type='REFLECT' THEN
      v_reflect_ratio:=LEAST(1::numeric,GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'reflect_ratio','')::numeric,0.30)));
      v_reflect_boss_multiplier:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'boss_damage_multiplier','')::numeric,1));
    ELSIF v_pattern_type='SHIELD' THEN
      v_objective_max:=GREATEST(1::bigint,COALESCE(NULLIF(v_pattern_state->>'shield_max_hp','')::bigint,1));
      v_objective_before:=GREATEST(0::bigint,COALESCE(NULLIF(v_pattern_state->>'shield_current_hp','')::bigint,v_objective_max));
      v_objective_after:=v_objective_before;
      v_boss_pattern_multiplier:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'boss_damage_while_shield','')::numeric,0));
    ELSIF v_pattern_type='MULTI_CORE' THEN
      v_targets:=COALESCE(v_pattern_state->'cores','[]'::jsonb);
      v_mode:=upper(COALESCE(NULLIF(v_pattern_state->>'mode',''),'FIXED_ORDER'));
      v_expected_index:=GREATEST(0,COALESCE(NULLIF(v_pattern_state->>'expected_index','')::integer,0));
      v_wrong_count:=GREATEST(0,COALESCE(NULLIF(v_pattern_state->>'wrong_count','')::integer,0));
      v_reset_on_wrong:=COALESCE((v_pattern_state->>'reset_on_wrong')::boolean,false);
      v_wrong_fixed:=GREATEST(0::bigint,COALESCE(NULLIF(v_pattern_state->>'wrong_barrier_fixed','')::bigint,0));
      v_wrong_ratio:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'wrong_barrier_percent','')::numeric,0)); IF v_wrong_ratio>1 THEN v_wrong_ratio:=v_wrong_ratio/100.0; END IF;
      v_wrong_heal_ratio:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'wrong_boss_heal_ratio','')::numeric,0)); IF v_wrong_heal_ratio>1 THEN v_wrong_heal_ratio:=v_wrong_heal_ratio/100.0; END IF;
      v_wrong_time_penalty:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'wrong_time_penalty_seconds','')::numeric,0));
    ELSIF v_pattern_type='SPLIT_TARGET' THEN
      v_targets:=COALESCE(v_pattern_state->'targets','[]'::jsonb);
      v_max_difference_percent:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'max_difference_percent','')::numeric,25));
      v_unbalanced_efficiency:=LEAST(1::numeric,GREATEST(0.05::numeric,COALESCE(NULLIF(v_pattern_state->>'unbalanced_efficiency','')::numeric,0.35)));
    ELSIF v_pattern_type='SEAL' THEN
      v_targets:=COALESCE(v_pattern_state->'seals','[]'::jsonb);
      v_damage_reduction:=LEAST(0.99::numeric,GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'damage_reduction','')::numeric,0.70)));
    ELSIF v_pattern_type='DAMAGE_CHECK' THEN
      v_objective_max:=GREATEST(1::bigint,COALESCE(NULLIF(v_pattern_state->>'target_damage','')::bigint,1));
      v_objective_before:=GREATEST(0::bigint,COALESCE(NULLIF(v_pattern_state->>'damage_dealt','')::bigint,0));
      v_objective_after:=v_objective_before;
    END IF;
  END IF;

  -- Token bucket: permits larger, less frequent client batches while preserving the configured average tap rate.
  v_rate_capacity:=GREATEST(v_raid.tap_rate_limit_per_second::numeric, v_raid.tap_rate_limit_per_second::numeric*3);
  IF v_participant.attack_token_updated_at IS NULL THEN
    v_rate_tokens:=v_rate_capacity;
  ELSE
    v_rate_elapsed:=GREATEST(0::numeric,extract(epoch from (v_now-v_participant.attack_token_updated_at))::numeric);
    v_rate_tokens:=LEAST(v_rate_capacity, GREATEST(0::numeric,COALESCE(v_participant.attack_token_balance,0)) + v_rate_elapsed*v_raid.tap_rate_limit_per_second::numeric);
  END IF;
  v_rate_available:=GREATEST(0,floor(v_rate_tokens)::integer);
  v_hp_before:=v_raid.current_hp;
  v_hp_working:=v_raid.current_hp;

  SELECT rp.* INTO v_phase FROM public.raid_phases rp
   WHERE rp.raid_id=p_raid_id
     AND (v_raid.current_hp::numeric/v_raid.max_hp::numeric)<=rp.hp_from_ratio
     AND ((v_raid.current_hp::numeric/v_raid.max_hp::numeric)>rp.hp_to_ratio OR (v_raid.current_hp=0 AND rp.hp_to_ratio=0))
   ORDER BY rp.phase_no LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Current Raid phase could not be resolved' USING ERRCODE='P0215'; END IF;
  /*HP_LOCK_V1:setup*/
  v_lock_floor:=public.raid_hp_lock_floor(p_raid_id);
  /*SPECIAL_V1:setup*/
  v_special:=public.raid_special_config(v_raid.metadata);
  IF (v_special->>'enabled')::boolean THEN
    v_special_ward:=COALESCE((v_special->'phase_wards'->>(public.raid_special_stage(v_special,v_raid.current_hp,v_raid.max_hp,v_phase.phase_no)::text))::numeric,0);
    v_special_floor:=public.raid_special_floor_hp(v_raid.max_hp,v_special);
  END IF;

  /*PASSIVE_V1:morgana_barakas_20261225*/
  -- 종언의 선고: 반에 바라카스가 있으면, 보스 체력이 처음 50% 아래로 내려간 순간을 기록(한 번만)
  IF v_combat.passive_class IS NOT NULL AND (v_combat.passive_class->'v') ? 'VERDICT'
     AND NOT (COALESCE(v_combat.passive_class->'used','{}'::jsonb) ? 'DRAW')
     AND v_raid.max_hp>0 AND v_raid.current_hp::numeric/v_raid.max_hp::numeric<0.5 THEN
    v_combat.passive_class:=jsonb_set(v_combat.passive_class,'{used}',COALESCE(v_combat.passive_class->'used','{}'::jsonb)||jsonb_build_object('DRAW',v_now),true);
    UPDATE public.raid_combat_states SET passive_class=v_combat.passive_class WHERE raid_id=p_raid_id;
  END IF;
  -- 앙코르: 그로기가 끝난 지 몇 초 지났는지
  v_pv_since_ge:=NULL;
  IF v_combat.passive_class IS NOT NULL AND (v_combat.passive_class->'v') ? 'ENCORE'
     AND NOT (v_combat.groggy_until IS NOT NULL AND v_combat.groggy_until>v_now) THEN
    IF v_combat.groggy_until IS NOT NULL THEN
      v_pv_since_ge:=extract(epoch from (v_now-v_combat.groggy_until))::numeric;
    ELSE
      SELECT extract(epoch from (v_now-max(e.created_at)))::numeric INTO v_pv_since_ge FROM public.raid_combat_events e
       WHERE e.raid_id=p_raid_id AND e.event_type='GROGGY_ENDED' AND e.created_at>v_now-interval '60 seconds' AND e.created_at<=v_now;
    END IF;
  END IF;
  /*PASSIVE_V1:setup*/
  IF v_participant.snapshot_passive IS NOT NULL THEN
    v_pvb:=public.raid_passive_v1_batch(
      v_participant.snapshot_passive, CASE WHEN v_pv_since_ge IS NULL THEN v_combat.passive_class ELSE v_combat.passive_class||jsonb_build_object('ctx',jsonb_build_object('since_groggy_end',v_pv_since_ge)) END,
      extract(epoch from (v_now-COALESCE(v_raid.starts_at,v_now)))::numeric,
      CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 1 END,
      (v_combat.groggy_until IS NOT NULL AND v_combat.groggy_until>v_now), COALESCE(v_combat.enrage_active,false),
      CASE WHEN COALESCE(v_combat.barrier_max_hp,0)>0 THEN v_combat.barrier_current_hp::numeric/v_combat.barrier_max_hp::numeric ELSE NULL END);
    v_pv:=true; v_pv_F:=(v_pvb->>'F')::numeric; v_pv_add:=(v_pvb->>'add')::numeric; v_pv_vuln:=(v_pvb->>'vuln')::numeric;
    v_pv_weak:=(v_pvb->>'weak')::numeric; v_pv_stack:=(v_pvb->>'stack')::numeric; v_pv_petal:=(v_pvb->>'petal')::numeric;
    v_pv_bloom:=(v_pvb->>'bloom')::boolean; v_pv_petals:=COALESCE(v_participant.elysia_petals,0); v_pv_combo:=(v_pvb->>'combo')::numeric; v_pv_combo_every:=GREATEST(1,COALESCE((v_pvb->>'combo_every')::integer,25)); v_pv_critbp:=(v_pvb->>'crit_bp')::integer;
    v_pv_critdmg:=(v_pvb->>'crit_dmg')::numeric; v_pv_break:=(v_pvb->>'break')::numeric; v_pv_shield:=(v_pvb->>'shield')::numeric;
    v_heal_ratio:=v_heal_ratio*(1-(v_pvb->>'heal_cut')::numeric); v_wrong_heal_ratio:=v_wrong_heal_ratio*(1-(v_pvb->>'heal_cut')::numeric);
    v_reflect_ratio:=v_reflect_ratio*(1-(v_pvb->>'reflect_cut')::numeric);
  END IF;
  FOR v_tap IN SELECT value FROM jsonb_array_elements(p_taps) LOOP
    /*CLASH_V1:loop_guard*/
    IF v_clash_trigger THEN
      v_rejected:=v_rejected+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object('accepted',false,'reason','CLASH'));
      CONTINUE;
    END IF;
    IF v_hp_working<=0 THEN
      v_rejected:=v_rejected+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object('accepted',false,'reason','RAID_COMPLETED'));
      CONTINUE;
    END IF;
    IF v_accepted>=v_rate_available THEN
      v_rejected:=v_rejected+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object('accepted',false,'reason','RATE_LIMIT'));
      CONTINUE;
    END IF;
    BEGIN
      IF jsonb_typeof(v_tap)<>'object' THEN RAISE EXCEPTION 'invalid tap'; END IF;
      v_x:=(v_tap->>'x')::numeric; v_y:=(v_tap->>'y')::numeric;
    EXCEPTION WHEN OTHERS THEN
      v_rejected:=v_rejected+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object('accepted',false,'reason','INVALID_COORDINATE'));
      CONTINUE;
    END;
    IF v_x IS NULL OR v_y IS NULL OR v_x<0 OR v_x>1 OR v_y<0 OR v_y>1 THEN
      v_rejected:=v_rejected+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object('accepted',false,'reason','INVALID_COORDINATE'));
      CONTINUE;
    END IF;
    IF NOT /*CLASH_WZ_TARGET:tap*/public.raid_clash_weak_zone_hit(v_clash_ctx,v_x,v_y) AND NOT public.raid_targeting_allows_tap(
      v_phase.id,v_phase.metadata,v_pattern_type,v_pattern_state,v_x,v_y
    ) THEN
      v_rejected:=v_rejected+1;
      v_results:=v_results||jsonb_build_array(
        jsonb_build_object('accepted',false,'reason','OUTSIDE_TARGET_ZONE','x',v_x,'y',v_y)
      );
      CONTINUE;
    END IF;

    v_zone_key:='BODY'; v_zone_multiplier:=1.0000;
    SELECT hz.zone_key,hz.damage_multiplier INTO v_zone_key,v_zone_multiplier
      FROM public.raid_hit_zones hz
     WHERE hz.raid_phase_id=v_phase.id AND hz.is_active=true
       AND v_x>=hz.x AND v_x<=hz.x+hz.width AND v_y>=hz.y AND v_y<=hz.y+hz.height
     ORDER BY hz.priority DESC,hz.id LIMIT 1;
    IF v_zone_key IS NULL THEN v_zone_key:='BODY'; v_zone_multiplier:=1.0000; END IF;

    v_pattern_multiplier:=1;
    IF v_pattern_active AND v_pattern_type='WEAK_POINT' THEN
      IF v_x>=COALESCE(NULLIF(v_pattern_state->>'x','')::numeric,0.42)
         AND v_x<=COALESCE(NULLIF(v_pattern_state->>'x','')::numeric,0.42)+COALESCE(NULLIF(v_pattern_state->>'width','')::numeric,0.16)
         AND v_y>=COALESCE(NULLIF(v_pattern_state->>'y','')::numeric,0.30)
         AND v_y<=COALESCE(NULLIF(v_pattern_state->>'y','')::numeric,0.30)+COALESCE(NULLIF(v_pattern_state->>'height','')::numeric,0.22)
      THEN v_pattern_multiplier:=GREATEST(0,COALESCE(NULLIF(v_pattern_state->>'multiplier','')::numeric,2)); v_zone_key:='WEAK_POINT';
      ELSE v_pattern_multiplier:=GREATEST(0,COALESCE(NULLIF(v_pattern_state->>'body_multiplier','')::numeric,1)); END IF;
    END IF;

    v_roll:=v_raid.variance_min+random()*(v_raid.variance_max-v_raid.variance_min);
    /*PASSIVE_V1:tap*/
    IF v_pv THEN
      v_pv_tapno:=v_participant.accepted_tap_count+v_accepted+1;
      v_pv_mult:=(v_pv_F+v_pv_add
        +CASE WHEN v_pv_weak>0 AND (v_zone_key='WEAK_POINT' OR public.raid_clash_weak_zone_hit(v_clash_ctx,v_x,v_y)) THEN v_pv_weak ELSE 0 END
        +LEAST(10,floor(v_pv_tapno/60.0))*v_pv_stack+LEAST(1000,v_pv_petals)*v_pv_petal)/v_pv_F*v_pv_vuln;
    END IF;
    v_is_crit:=(v_pv AND v_pv_bloom AND v_pv_petals>=1000) OR floor(random()*10000)::integer<v_participant.snapshot_final_crit_bp+v_pv_critbp;
    /*PASSIVE_V1:petals_v2*/ IF v_pv AND v_pv_bloom AND v_pv_petals<1000 THEN v_pv_petals:=LEAST(1000,v_pv_petals+CASE WHEN v_is_crit THEN 5 ELSE 2 END); END IF;
    v_damage:=GREATEST(1::bigint,ROUND(
      v_participant.snapshot_raid_power::numeric*(v_participant.snapshot_element_multiplier_bp::numeric/10000.0)*v_raid.damage_coefficient*v_roll*v_zone_multiplier*/*CLASH_V1:damage*/public.raid_clash_hit_factor(v_clash_ctx,v_x,v_y,v_pattern_multiplier,v_groggy_multiplier)*v_enrage_multiplier*
      CASE WHEN v_is_crit THEN v_raid.crit_multiplier*v_pv_critdmg ELSE 1 END*v_pv_mult
    )::bigint);
    /*PASSIVE_V1:combo*/ IF v_pv AND v_pv_combo>0 AND v_pv_tapno%v_pv_combo_every=0 THEN v_damage:=v_damage+ROUND(v_damage::numeric*v_pv_combo)::bigint; END IF;
    /*SPECIAL_V1:ward*/ IF v_special_ward>0 THEN v_damage:=GREATEST(1::bigint,ROUND(v_damage::numeric*(1-v_special_ward))::bigint); END IF;

    v_boss_damage:=0;
    v_objective_damage:=0;
    v_pattern_effect:=NULL;
    v_target_key:=NULL;
    v_target_label:=NULL;
    v_target_destroyed:=false;
    v_efficiency_multiplier:=1;
    v_tap_boss_heal:=0;
    v_tap_reflect:=0;
    v_wrong:=false;

    IF /*INSCRIPTION:corruption*/ v_corrupted THEN
      v_tap_boss_heal:=LEAST(GREATEST(0::bigint,v_raid.max_hp-v_hp_working),v_damage);
      v_hp_working:=LEAST(v_raid.max_hp,v_hp_working+v_tap_boss_heal);
      v_corruption_heal:=v_corruption_heal+v_tap_boss_heal;
      v_pattern_effect:='CORRUPTED';
    ELSIF NOT v_pattern_active OR v_pattern_type IN ('WEAK_POINT','DOT') THEN
      IF v_pattern_active AND v_pattern_type='DOT' AND jsonb_typeof(v_pattern_state->'interrupt_target')='object' THEN
        v_targets:=jsonb_build_array(v_pattern_state->'interrupt_target');
        v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
        IF v_target_index>=0 AND COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)>0 THEN
          v_target_result:=public.raid_e3_damage_target(v_targets,v_target_index,v_damage);
          v_targets:=v_target_result->'targets';
          v_objective_damage:=COALESCE((v_target_result->>'effective_damage')::bigint,0);
          v_target_key:=v_target_result->>'key'; v_target_label:=v_target_result->>'label'; v_target_destroyed:=COALESCE((v_target_result->>'destroyed')::boolean,false);
          v_pattern_state:=jsonb_set(v_pattern_state,'{interrupt_target}',v_targets->0,false);
          v_pattern_effect:='DOT_INTERRUPT_TARGET';
          IF v_target_destroyed THEN
            v_pattern_success:=true; v_success_type:='DOT';
            v_success_result:=jsonb_build_object('reason','INTERRUPT_TARGET_DESTROYED','target_key',v_target_key,'target_label',v_target_label);
            v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern.config->>'groggy_seconds','')::numeric,0));
            v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern.config->>'groggy_multiplier','')::numeric,1));
            v_pattern_active:=false;
          END IF;
        ELSE
          v_boss_damage:=LEAST(v_damage,v_hp_working);
          v_hp_working:=v_hp_working-v_boss_damage;
        END IF;
      ELSE
        v_boss_damage:=LEAST(v_damage,v_hp_working);
        v_hp_working:=v_hp_working-v_boss_damage;
      END IF;

    ELSIF v_pattern_type IN ('BREAK','ULTIMATE') THEN
      v_boss_damage:=LEAST(v_damage,v_hp_working);
      v_hp_working:=v_hp_working-v_boss_damage;
      v_objective_damage:=LEAST(ROUND(v_damage::numeric*v_pv_break)::bigint,v_objective_after);
      v_objective_after:=GREATEST(0::bigint,v_objective_after-v_objective_damage);
      v_objective_progress:=v_objective_progress+v_objective_damage;
      v_pattern_effect:=v_pattern_type||'_PROGRESS';
      IF v_pattern_type='BREAK' THEN v_break_damage:=v_break_damage+v_objective_damage; v_break_after:=v_objective_after; END IF;
      IF v_objective_after=0 THEN
        v_pattern_success:=true; v_success_type:=v_pattern_type;
        v_success_groggy_seconds:=GREATEST(0.5::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_seconds','')::numeric,7));
        v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_multiplier','')::numeric,1.4));
        v_success_result:=jsonb_build_object('objective_max_hp',v_objective_max,'objective_current_hp',0,'damage_dealt',v_objective_max,'groggy_seconds',v_success_groggy_seconds,'groggy_multiplier',v_success_groggy_multiplier);
        IF v_pattern_type='BREAK' THEN v_break_success:=true; END IF;
        v_pattern_active:=false;
      END IF;

    ELSIF v_pattern_type='ABSORB' THEN
      v_absorbed_damage:=v_absorbed_damage+v_damage;
      v_tap_boss_heal:=LEAST(GREATEST(0::bigint,v_raid.max_hp-v_hp_working),ROUND(v_damage::numeric*v_heal_ratio)::bigint);
      v_hp_working:=LEAST(v_raid.max_hp,v_hp_working+v_tap_boss_heal);
      v_heal_amount:=v_heal_amount+v_tap_boss_heal;
      v_pattern_effect:='ABSORB';

    ELSIF v_pattern_type='REFLECT' THEN
      v_boss_damage:=LEAST(v_hp_working,GREATEST(0::bigint,ROUND(v_damage::numeric*v_reflect_boss_multiplier)::bigint));
      v_hp_working:=v_hp_working-v_boss_damage;
      v_tap_reflect:=GREATEST(0::bigint,ROUND(v_damage::numeric*v_reflect_ratio)::bigint);
      v_reflected_damage:=v_reflected_damage+v_tap_reflect;
      v_batch_barrier_fixed:=v_batch_barrier_fixed+v_tap_reflect;
      v_pattern_effect:='REFLECT';

    ELSIF v_pattern_type='SHIELD' THEN
      v_objective_damage:=LEAST(ROUND(v_damage::numeric*v_pv_shield)::bigint,v_objective_after);
      v_objective_after:=GREATEST(0::bigint,v_objective_after-v_objective_damage);
      v_boss_damage:=LEAST(v_hp_working,GREATEST(0::bigint,ROUND(v_damage::numeric*v_boss_pattern_multiplier)::bigint));
      v_hp_working:=v_hp_working-v_boss_damage;
      v_pattern_effect:='SHIELD';
      IF v_objective_after=0 THEN
        v_pattern_success:=true; v_success_type:='SHIELD';
        v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_seconds','')::numeric,4));
        v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_multiplier','')::numeric,1.2));
        v_success_result:=jsonb_build_object('shield_max_hp',v_objective_max,'shield_current_hp',0,'damage_dealt',v_objective_max);
        v_pattern_active:=false;
      END IF;

    ELSIF v_pattern_type='MULTI_CORE' THEN
      v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
      /*MULTI_CORE_SAFE:tap*/
      IF v_now < v_pattern_run.started_at+make_interval(secs=>LEAST(10::numeric,GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'warning_seconds','')::numeric,0)))::double precision) THEN
        -- 경고(준비) 시간: 핵 피해도, 오답 벌칙도 없다
        v_pattern_effect:='CORE_STANDBY';
      ELSIF v_target_index>=0 AND COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)<=0 THEN
        -- 이미 파괴된 핵 자리: 비활성(아무 효과 없음)
        v_pattern_effect:='CORE_DISABLED';
      ELSIF v_target_index<0 OR COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)<=0 THEN
        v_wrong:=true;
      ELSIF v_mode IN ('FIXED_ORDER','RANDOM_ORDER') AND v_target_index<>v_expected_index THEN
        v_wrong:=true;
      END IF;
      IF v_pattern_effect IN ('CORE_STANDBY','CORE_DISABLED') THEN
        NULL; -- 아무 효과 없음(방벽 피해·보스 회복·핵 피해 모두 없음)
      ELSIF v_wrong THEN
        v_wrong_count:=v_wrong_count+1;
        v_pattern_effect:='WRONG_CORE';
        v_batch_barrier_fixed:=v_batch_barrier_fixed+v_wrong_fixed;
        v_batch_barrier_ratio:=LEAST(1::numeric,v_batch_barrier_ratio+v_wrong_ratio);
        IF v_wrong_heal_ratio>0 THEN
          v_tap_boss_heal:=LEAST(GREATEST(0::bigint,v_raid.max_hp-v_hp_working),ROUND(v_raid.max_hp::numeric*v_wrong_heal_ratio)::bigint);
          v_hp_working:=LEAST(v_raid.max_hp,v_hp_working+v_tap_boss_heal); v_heal_amount:=v_heal_amount+v_tap_boss_heal;
        END IF;
        v_total_time_penalty:=v_total_time_penalty+v_wrong_time_penalty;
        IF v_reset_on_wrong THEN v_targets:=public.raid_e3_reset_targets(v_targets); v_expected_index:=0; END IF;
      ELSE
        v_target_result:=public.raid_e3_damage_target(v_targets,v_target_index,v_damage);
        v_targets:=v_target_result->'targets';
        v_objective_damage:=COALESCE((v_target_result->>'effective_damage')::bigint,0);
        v_target_key:=v_target_result->>'key'; v_target_label:=v_target_result->>'label'; v_target_destroyed:=COALESCE((v_target_result->>'destroyed')::boolean,false);
        v_pattern_effect:='CORE_HIT';
        IF v_target_destroyed AND v_mode IN ('FIXED_ORDER','RANDOM_ORDER') THEN
          v_expected_index:=v_expected_index+1;
          WHILE v_expected_index<jsonb_array_length(v_targets) AND COALESCE(NULLIF((v_targets->v_expected_index)->>'current_hp','')::bigint,0)<=0 LOOP v_expected_index:=v_expected_index+1; END LOOP;
        END IF;
        v_all_destroyed:=public.raid_e3_targets_destroyed(v_targets);
        IF v_all_destroyed THEN
          v_pattern_success:=true; v_success_type:='MULTI_CORE';
          v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern.config->>'groggy_seconds','')::numeric,3));
          v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern.config->>'groggy_multiplier','')::numeric,1.15));
          v_success_result:=jsonb_build_object('cores',v_targets,'wrong_count',v_wrong_count,'mode',v_mode);
          v_pattern_active:=false;
        END IF;
      END IF;

    ELSIF v_pattern_type='SPLIT_TARGET' THEN
      v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
      IF v_target_index>=0 AND COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)>0 THEN
        SELECT COALESCE(min(COALESCE(NULLIF(t.value->>'damage_dealt','')::bigint,0)),0)
          INTO v_min_target_damage FROM jsonb_array_elements(v_targets) t(value);
        v_selected_target_damage:=GREATEST(0::bigint,COALESCE(NULLIF((v_targets->v_target_index)->>'damage_dealt','')::bigint,0));
        v_selected_target_max:=GREATEST(1::bigint,COALESCE(NULLIF((v_targets->v_target_index)->>'max_hp','')::bigint,1));
        IF (v_selected_target_damage-v_min_target_damage)::numeric > v_selected_target_max::numeric*(v_max_difference_percent/100.0) THEN v_efficiency_multiplier:=v_unbalanced_efficiency; /*HP_LOCK_V1:strict*/ IF COALESCE((v_pattern.config->>'strict_balance')::boolean,false) THEN v_total_time_penalty:=v_total_time_penalty+100000; v_pattern_active:=false; END IF; END IF;
        v_target_result:=public.raid_e3_damage_target(v_targets,v_target_index,GREATEST(1::bigint,ROUND(v_damage::numeric*v_efficiency_multiplier)::bigint));
        v_targets:=v_target_result->'targets';
        v_objective_damage:=COALESCE((v_target_result->>'effective_damage')::bigint,0);
        v_target_key:=v_target_result->>'key'; v_target_label:=v_target_result->>'label'; v_target_destroyed:=COALESCE((v_target_result->>'destroyed')::boolean,false);
        v_pattern_effect:=CASE WHEN v_efficiency_multiplier<1 THEN 'SPLIT_UNBALANCED' ELSE 'SPLIT_HIT' END;
        v_all_destroyed:=public.raid_e3_targets_destroyed(v_targets);
        IF v_all_destroyed THEN
          v_bonus_damage:=LEAST(v_hp_working,GREATEST(0::bigint,ROUND(v_raid.max_hp::numeric*GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'success_bonus_damage_ratio','')::numeric,0.02)))::bigint));
          v_hp_working:=v_hp_working-v_bonus_damage;
          v_pattern_success:=true; v_success_type:='SPLIT_TARGET';
          v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_seconds','')::numeric,4));
          v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_multiplier','')::numeric,1.2));
          v_success_result:=jsonb_build_object('targets',v_targets,'bonus_boss_damage',v_bonus_damage);
          v_pattern_active:=false;
        END IF;
      ELSE v_pattern_effect:='SPLIT_MISS'; END IF;

    ELSIF v_pattern_type='REGEN' THEN
      IF jsonb_typeof(v_pattern_state->'core')='object' THEN
        v_targets:=jsonb_build_array(v_pattern_state->'core');
        v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
      ELSE v_target_index:=-1; END IF;
      IF v_target_index>=0 AND COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)>0 THEN
        v_target_result:=public.raid_e3_damage_target(v_targets,v_target_index,v_damage);
        v_targets:=v_target_result->'targets'; v_objective_damage:=COALESCE((v_target_result->>'effective_damage')::bigint,0);
        v_target_key:=v_target_result->>'key'; v_target_label:=v_target_result->>'label'; v_target_destroyed:=COALESCE((v_target_result->>'destroyed')::boolean,false);
        v_pattern_state:=jsonb_set(v_pattern_state,'{core}',v_targets->0,false); v_pattern_effect:='REGEN_CORE';
        IF v_target_destroyed THEN
          v_pattern_success:=true; v_success_type:='REGEN';
          v_success_result:=jsonb_build_object('reason','REGEN_CORE_DESTROYED','core',v_targets->0,'boss_healed',COALESCE(NULLIF(v_pattern_state->>'boss_healed','')::bigint,0));
          v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern.config->>'groggy_seconds','')::numeric,0));
          v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern.config->>'groggy_multiplier','')::numeric,1));
          v_pattern_active:=false;
        END IF;
      ELSE
        v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;
      END IF;

    ELSIF v_pattern_type='SEAL' THEN
      v_target_index:=public.raid_e3_find_target_index(v_targets,v_x,v_y);
      IF v_target_index>=0 AND COALESCE(NULLIF((v_targets->v_target_index)->>'current_hp','')::bigint,0)>0 THEN
        v_target_result:=public.raid_e3_damage_target(v_targets,v_target_index,v_damage);
        v_targets:=v_target_result->'targets'; v_objective_damage:=COALESCE((v_target_result->>'effective_damage')::bigint,0);
        v_target_key:=v_target_result->>'key'; v_target_label:=v_target_result->>'label'; v_target_destroyed:=COALESCE((v_target_result->>'destroyed')::boolean,false);
        v_pattern_effect:='SEAL_HIT';
        v_all_destroyed:=public.raid_e3_targets_destroyed(v_targets);
        IF v_all_destroyed THEN
          v_pattern_success:=true; v_success_type:='SEAL';
          v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_seconds','')::numeric,3));
          v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_multiplier','')::numeric,1.15));
          v_success_result:=jsonb_build_object('seals',v_targets,'damage_reduction_removed',v_damage_reduction);
          v_pattern_active:=false;
        END IF;
      ELSE
        v_boss_damage:=LEAST(v_hp_working,GREATEST(0::bigint,ROUND(v_damage::numeric*(1-v_damage_reduction))::bigint));
        v_hp_working:=v_hp_working-v_boss_damage; v_pattern_effect:='SEALED_BOSS';
      END IF;

    ELSIF v_pattern_type='DAMAGE_CHECK' THEN
      v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;
      v_objective_after:=v_objective_after+v_boss_damage; v_objective_progress:=v_objective_progress+v_boss_damage; v_pattern_effect:='DAMAGE_CHECK';
      IF v_objective_after>=v_objective_max THEN
        v_pattern_success:=true; v_success_type:='DAMAGE_CHECK';
        v_success_groggy_seconds:=GREATEST(0::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_seconds','')::numeric,3));
        v_success_groggy_multiplier:=GREATEST(1::numeric,COALESCE(NULLIF(v_pattern_state->>'groggy_multiplier','')::numeric,1.15));
        v_success_result:=jsonb_build_object('target_damage',v_objective_max,'damage_dealt',v_objective_after);
        v_pattern_active:=false;
      END IF;

    ELSE
      v_boss_damage:=LEAST(v_damage,v_hp_working); v_hp_working:=v_hp_working-v_boss_damage;
    END IF;

    /*HP_LOCK_V1:floor*/
    IF v_lock_floor>0 AND v_pattern_success AND COALESCE((v_pattern.config->>'hp_lock_unlock')::boolean,false) THEN
      v_lock_floor:=0; v_lock_unlocked:=true;
    END IF;
    IF v_lock_floor>0 AND v_hp_working<v_lock_floor THEN
      v_boss_damage:=GREATEST(0::bigint,v_boss_damage-(v_lock_floor-v_hp_working));
      v_hp_working:=v_lock_floor;
    END IF;
    /*SPECIAL_V1:floor*/
    IF v_special_floor>0 AND v_hp_working<v_special_floor THEN
      v_boss_damage:=GREATEST(0::bigint,v_boss_damage-(v_special_floor-v_hp_working));
      v_hp_working:=v_special_floor;
    END IF;
    /*CLASH_V1:detect*/
    IF v_clash_armed AND NOT v_clash_trigger AND v_hp_working>0 AND v_hp_working<=v_raid.max_hp*v_clash_ratio /*CLASH_TRIGGER_RATIO:cross*/ THEN v_clash_trigger:=true; END IF;
    v_batch_damage:=v_batch_damage+v_boss_damage;
    v_accepted:=v_accepted+1;
    IF v_is_crit THEN v_crit_count:=v_crit_count+1; END IF;
    IF v_min_damage IS NULL OR v_boss_damage<v_min_damage THEN v_min_damage:=v_boss_damage; END IF;
    IF v_boss_damage>v_max_damage THEN v_max_damage:=v_boss_damage; END IF;

    v_results:=v_results||jsonb_build_array(jsonb_build_object(
      'accepted',true,'damage',v_boss_damage,'raw_damage',v_damage,'objective_damage',v_objective_damage,
      'crit',v_is_crit,'x',v_x,'y',v_y,'zone_key',v_zone_key,
      'pattern_type',CASE WHEN v_pattern_type IS NOT NULL THEN v_pattern_type ELSE NULL END,
      'pattern_effect',v_pattern_effect,'pattern_multiplier',v_pattern_multiplier,
      'groggy_multiplier',v_groggy_multiplier,'enrage_multiplier',v_enrage_multiplier,
      'target_key',v_target_key,'target_label',v_target_label,'target_destroyed',v_target_destroyed,
      'efficiency_multiplier',v_efficiency_multiplier,'boss_heal',v_tap_boss_heal,'reflected_damage',v_tap_reflect,'petals',CASE WHEN v_pv AND v_pv_bloom THEN v_pv_petals END
    ));
  END LOOP;

  IF v_accepted+v_rejected<v_requested THEN v_rejected:=v_requested-v_accepted; END IF;
  v_my_total:=v_participant.total_damage+v_batch_damage;

  UPDATE public.raid_participants
     SET accepted_tap_count=accepted_tap_count+v_accepted,
         rejected_tap_count=rejected_tap_count+v_rejected,
         crit_count=crit_count+v_crit_count,
         elysia_petals=CASE WHEN v_pv AND v_pv_bloom THEN v_pv_petals ELSE elysia_petals END,
         total_damage=total_damage+v_batch_damage,
         first_attack_at=CASE WHEN v_accepted>0 THEN COALESCE(first_attack_at,v_now) ELSE first_attack_at END,
         last_attack_at=CASE WHEN v_accepted>0 THEN v_now ELSE last_attack_at END,
         attack_token_balance=GREATEST(0::numeric,v_rate_tokens-v_accepted),
         attack_token_updated_at=v_now,
         updated_at=now()
   WHERE id=v_participant.id;

  UPDATE public.raids SET current_hp=v_hp_working,updated_at=now() WHERE id=p_raid_id;
  /*HP_LOCK_V1:unlock*/ IF v_lock_unlocked THEN PERFORM public.raid_hp_lock_unlock(p_raid_id); END IF;
  /*CLASH_V1:begin*/
  IF v_clash_trigger AND v_hp_working>0 THEN PERFORM public.raid_clash_begin(p_raid_id); END IF;
  /*INSCRIPTION:after_batch*/
  IF v_corruption_heal>0 THEN
    UPDATE public.raid_corruptions SET healed_amount=healed_amount+v_corruption_heal
     WHERE id=(SELECT c.id FROM public.raid_corruptions c
                WHERE c.raid_id=p_raid_id AND c.participant_id=v_participant.id
                  AND c.starts_at<=clock_timestamp() AND c.until>v_now - interval '5 seconds'
                ORDER BY c.until DESC LIMIT 1);
  END IF;
  IF v_accepted>0 AND v_hp_working>0 THEN PERFORM public.raid_inscription_check_auto(p_raid_id); END IF;

  IF v_pattern_run.id IS NOT NULL THEN
    IF v_pattern_type IN ('BREAK','ULTIMATE') THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('objective_current_hp',v_objective_after,'damage_dealt',COALESCE(NULLIF(v_pattern_state->>'damage_dealt','')::bigint,0)+v_objective_progress,'last_damage_at',v_now);
    ELSIF v_pattern_type='ABSORB' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('absorbed_damage',COALESCE(NULLIF(v_pattern_state->>'absorbed_damage','')::bigint,0)+v_absorbed_damage,'boss_healed',COALESCE(NULLIF(v_pattern_state->>'boss_healed','')::bigint,0)+v_heal_amount,'last_absorb_at',v_now);
    ELSIF v_pattern_type='REFLECT' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('reflected_damage',COALESCE(NULLIF(v_pattern_state->>'reflected_damage','')::bigint,0)+v_reflected_damage,'last_reflect_at',v_now);
    ELSIF v_pattern_type='SHIELD' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('shield_current_hp',v_objective_after,'damage_dealt',COALESCE(NULLIF(v_pattern_state->>'damage_dealt','')::bigint,0)+(v_objective_before-v_objective_after),'last_damage_at',v_now);
    ELSIF v_pattern_type='MULTI_CORE' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('cores',v_targets,'expected_index',v_expected_index,'wrong_count',v_wrong_count,'last_damage_at',v_now);
    ELSIF v_pattern_type='SPLIT_TARGET' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('targets',v_targets,'last_damage_at',v_now);
    ELSIF v_pattern_type='SEAL' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('seals',v_targets,'last_damage_at',v_now);
    ELSIF v_pattern_type='DAMAGE_CHECK' THEN
      v_pattern_state:=v_pattern_state||jsonb_build_object('damage_dealt',v_objective_after,'last_damage_at',v_now);
    END IF;

    UPDATE public.raid_pattern_runs
       SET state=v_pattern_state,
           ends_at=CASE WHEN v_total_time_penalty>0 THEN GREATEST(v_now,ends_at-make_interval(secs=>v_total_time_penalty::double precision)) ELSE ends_at END
     WHERE id=v_pattern_run.id AND status='ACTIVE';
  END IF;

  IF v_pattern_success AND v_pattern_run.id IS NOT NULL THEN
    PERFORM public.raid_e3_finish_pattern_success(
      p_raid_id,v_pattern_run.id,v_pattern.id,v_success_type,v_pattern.name,
      v_success_result,v_success_groggy_seconds,v_success_groggy_multiplier
    );
  END IF;

  IF v_pattern_type IS NOT NULL AND v_accepted>0 THEN
    INSERT INTO public.raid_combat_events(raid_id,event_type,amount,payload)
    VALUES (
      p_raid_id,'PATTERN_ATTACK_BATCH',v_batch_damage,
      jsonb_build_object(
        'pattern_id',v_pattern.id,'pattern_run_id',v_pattern_run.id,'pattern_type',v_pattern_type,
        'participant_id',v_participant.id,'accepted_taps',v_accepted,'boss_damage',v_batch_damage,
        'objective_progress',v_objective_progress,'absorbed_damage',v_absorbed_damage,
        'boss_healed',v_heal_amount,'reflected_damage',v_reflected_damage,
        'barrier_penalty_fixed',v_batch_barrier_fixed,'barrier_penalty_ratio',v_batch_barrier_ratio,
        'pattern_success',v_pattern_success
      )
    );
  END IF;

  IF v_batch_barrier_fixed>0 OR v_batch_barrier_ratio>0 THEN
    v_barrier_result:=public.raid_apply_barrier_damage(
      p_raid_id,
      v_batch_barrier_fixed,
      LEAST(1::numeric,GREATEST(0::numeric,v_batch_barrier_ratio)),
      CASE WHEN v_pattern_type='REFLECT' THEN 'REFLECT' ELSE 'PATTERN_PENALTY' END,
      jsonb_build_object('pattern_id',v_pattern.id,'pattern_run_id',v_pattern_run.id,'pattern_type',v_pattern_type,'participant_id',v_participant.id)
    );
    v_barrier_collapsed:=COALESCE((v_barrier_result->>'collapsed')::boolean,false);
  END IF;

  IF NOT v_barrier_collapsed AND v_hp_working=0 THEN
    UPDATE public.raids
       SET status='COMPLETED',completed_at=COALESCE(completed_at,now()),updated_at=now()
     WHERE id=p_raid_id AND status='ACTIVE';
    IF v_pattern_run.id IS NOT NULL AND NOT v_pattern_success THEN
      UPDATE public.raid_pattern_runs
         SET status='INTERRUPTED',result=jsonb_build_object('reason','RAID_COMPLETED','final_state',state),resolved_at=v_now
       WHERE id=v_pattern_run.id AND status='ACTIVE';
      UPDATE public.raid_combat_states SET active_pattern_run_id=NULL,updated_at=now()
       WHERE raid_id=p_raid_id AND active_pattern_run_id=v_pattern_run.id;
    END IF;
    PERFORM public.raid_finalize_results(p_raid_id);
  END IF;

  v_result:=jsonb_build_object(
    'raid_id',p_raid_id,'batch_id',p_batch_id,'requested',v_requested,'accepted',v_accepted,'rejected',v_rejected,
    'results',v_results,'raid_hp',v_hp_working,
    'raid_hp_ratio',CASE WHEN v_raid.max_hp>0 THEN v_hp_working::numeric/v_raid.max_hp::numeric ELSE 0 END,
    'my_total_damage',v_my_total,
    'raid_status',CASE WHEN v_barrier_collapsed THEN 'FAILED' WHEN v_hp_working=0 THEN 'COMPLETED' ELSE 'ACTIVE' END,
    'barrier_collapsed',v_barrier_collapsed,
    /*CLASH_V1:result*/ 'clash_triggered',v_clash_trigger AND v_hp_working>0,
    'pattern',CASE WHEN v_pattern_run.id IS NOT NULL THEN jsonb_build_object(
      'pattern_type',v_pattern_type,'pattern_run_id',v_pattern_run.id,'pattern_success',v_pattern_success,
      'break_damage',CASE WHEN v_pattern_type='BREAK' THEN v_break_damage ELSE 0 END,
      'break_current_hp',CASE WHEN v_pattern_type='BREAK' THEN v_break_after ELSE NULL END,
      'break_max_hp',CASE WHEN v_pattern_type='BREAK' THEN v_break_max ELSE NULL END,
      'break_success',CASE WHEN v_pattern_type='BREAK' THEN v_break_success ELSE false END,
      'objective_damage',v_objective_progress,
      'objective_current_hp',CASE WHEN v_pattern_type IN('BREAK','ULTIMATE','SHIELD') THEN v_objective_after ELSE NULL END,
      'objective_max_hp',CASE WHEN v_pattern_type IN('BREAK','ULTIMATE','SHIELD') THEN v_objective_max ELSE NULL END,
      'boss_healed',v_heal_amount,'reflected_damage',v_reflected_damage
    ) ELSE NULL END
  );

  INSERT INTO public.raid_attack_batches(
    raid_id,participant_id,client_batch_id,requested_taps,accepted_taps,rejected_taps,total_damage,crit_count,
    zone_summary,damage_summary,result_payload,raid_hp_before,raid_hp_after,created_at
  ) VALUES (
    p_raid_id,v_participant.id,p_batch_id,v_requested,v_accepted,v_rejected,v_batch_damage,v_crit_count,
    jsonb_build_object('phase_no',v_phase.phase_no,'default_zone','BODY','active_pattern',v_pattern_type,'player_damage_multiplier',v_player_multiplier),
    jsonb_build_object('min',COALESCE(v_min_damage,0),'max',COALESCE(v_max_damage,0),'avg',CASE WHEN v_accepted>0 THEN ROUND(v_batch_damage::numeric/v_accepted::numeric,4) ELSE 0 END),
    v_result,v_hp_before,v_hp_working,v_now
  );

  RETURN v_result;
END;
$function$;
CREATE OR REPLACE FUNCTION public.raid_passive_v1_after_boss_attack(p_raid_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_raid public.raids%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_total numeric; v_allowed bigint; v_scale numeric := 1; v_floor bigint := 1; v_applied bigint := 0; v_top jsonb;
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN 0; END IF;
  SELECT COALESCE(sum(d.dmg), 0) INTO v_total
  FROM (SELECT COALESCE((rp.snapshot_passive->>'thorns')::numeric, 0)
               + CASE WHEN rp.last_attack_at > v_now - interval '10 seconds'
                      THEN COALESCE((rp.snapshot_passive->>'ember')::numeric, 0) ELSE 0 END AS dmg
        FROM public.raid_participants rp
        WHERE rp.raid_id = p_raid_id AND rp.snapshot_passive IS NOT NULL) d;
  IF v_total <= 0 THEN RETURN 0; END IF;
  IF COALESCE((public.raid_special_config(v_raid.metadata)->>'enabled')::boolean, false) THEN
    v_floor := public.raid_special_floor_hp(v_raid.max_hp, public.raid_special_config(v_raid.metadata));
  END IF;
  /*HP_LOCK_V1:passive*/ v_floor := GREATEST(v_floor, public.raid_hp_lock_floor(p_raid_id));
  v_allowed := GREATEST(0::bigint, v_raid.current_hp - GREATEST(1::bigint, v_floor));
  IF v_allowed <= 0 THEN RETURN 0; END IF;
  IF v_total > v_allowed THEN v_scale := v_allowed / v_total; END IF;
  WITH d AS (
    SELECT rp.id, rp.snapshot_student_name nm,
           ROUND((COALESCE((rp.snapshot_passive->>'thorns')::numeric, 0)
                  + CASE WHEN rp.last_attack_at > v_now - interval '10 seconds'
                         THEN COALESCE((rp.snapshot_passive->>'ember')::numeric, 0) ELSE 0 END) * v_scale)::bigint AS dmg
    FROM public.raid_participants rp
    WHERE rp.raid_id = p_raid_id AND rp.snapshot_passive IS NOT NULL
  ), u AS (
    UPDATE public.raid_participants rp SET total_damage = rp.total_damage + d.dmg, updated_at = now()
      FROM d WHERE rp.id = d.id AND d.dmg > 0
    RETURNING d.nm, d.dmg
  )
  SELECT COALESCE(sum(dmg), 0), (SELECT jsonb_agg(jsonb_build_object('name', t.nm, 'damage', t.dmg))
                                   FROM (SELECT nm, dmg FROM u ORDER BY dmg DESC LIMIT 3) t)
    INTO v_applied, v_top FROM u;
  v_applied := LEAST(v_allowed, v_applied);
  IF v_applied <= 0 THEN RETURN 0; END IF;
  UPDATE public.raids SET current_hp = current_hp - v_applied, updated_at = now() WHERE id = p_raid_id;
  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (p_raid_id, 'PASSIVE_BOSS_ATTACK_DAMAGE', v_applied, jsonb_build_object('top', COALESCE(v_top, '[]'::jsonb)));
  RETURN v_applied;
END;
$function$;
CREATE OR REPLACE FUNCTION public.student_get_class_passive_board()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_me public.students%ROWTYPE;
  v_effects jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '로그인이 필요합니다.' USING ERRCODE = 'P0P01';
  END IF;
  SELECT * INTO v_me FROM public.students
   WHERE user_id = auth.uid() AND transferred_at IS NULL
   ORDER BY id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('version', 'CLASS_BOARD_V1', 'me', NULL, 'effects', '[]'::jsonb, 'generated_at', now());
  END IF;

  WITH st AS (
    SELECT s.id, s.name::text AS name
      FROM public.students s
     WHERE s.classroom_id = v_me.classroom_id
       AND s.transferred_at IS NULL
       AND s.role::text IN ('STUDENT', 'STUDENT_LEADER', 'GUARD')
       AND NOT COALESCE(s.is_test_account, false)
       AND s.id <> v_me.id
  ),
  ef AS (
    SELECT st.id, st.name, public.raid_squad_v1_compute(st.id, 'EARTH', NULL) AS e FROM st
  ),
  mem AS (
    SELECT ef.id AS student_id, ef.name, (sq->>'squad_no')::int AS squad_no,
           (m->>'character_id')::bigint AS character_id, (m->>'name') AS character_name
      FROM ef
      CROSS JOIN jsonb_array_elements(COALESCE(ef.e->'squads', '[]'::jsonb)) sq
      CROSS JOIN jsonb_array_elements(COALESCE(sq->'members', '[]'::jsonb)) m
  ),
  cw AS (
    SELECT CASE
             WHEN cp.skill_code = 'D2' THEN 'D2:' || (cp.params->>'element')
             WHEN cp.params->>'effect' = 'LUCIFERA_WINGS' THEN 'WINGS'
             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 'CHARM'
             WHEN cp.params->>'effect' = 'MORGANA_ENCORE' THEN 'ENCORE' /*PASSIVE_V1:morgana_barakas_20261225*/
             WHEN cp.params->>'effect' = 'BARAKAS_VERDICT' THEN 'VERDICT'
             ELSE cp.skill_code END AS key,
           CASE
             WHEN cp.skill_code = 'D2' THEN COALESCE(cp.series, '') || ' 낙인'
             WHEN cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM') THEN cp.skill_name
             ELSE cp.skill_name END AS label,
           CASE WHEN cp.passive_kind = 'UNIQUE' THEN 'UNIQUE' ELSE cp.role END AS role,
           CASE
             WHEN cp.params->>'effect' = 'LUCIFERA_WINGS' THEN 0.05
             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 0.20
             WHEN cp.params->>'effect' = 'MORGANA_ENCORE' THEN COALESCE((cp.params->>'boss_vuln')::numeric, 0.25)
             WHEN cp.params->>'effect' = 'BARAKAS_VERDICT' THEN COALESCE((cp.params->>'class_bonus')::numeric, 0.10)
             ELSE COALESCE(cp.value, 0) END AS value,
           cp.character_id
      FROM public.character_raid_passives cp
     WHERE cp.skill_code IN ('D1','D2','D3','D4','D5','G1','G2','G3','G5','G6')
        OR cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM', 'MORGANA_ENCORE', 'BARAKAS_VERDICT')
  ),
  keys AS (
    SELECT DISTINCT ON (cw.key) cw.key, cw.label, cw.role
      FROM cw JOIN public.characters c ON c.id = cw.character_id AND c.is_active
     ORDER BY cw.key, cw.value DESC
  ),
  holders AS (
    SELECT cw.key, mem.student_id, mem.name, mem.squad_no, mem.character_id, mem.character_name, cw.value
      FROM mem JOIN cw ON cw.character_id = mem.character_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'key', k.key,
           'label', k.label,
           'role', k.role,
           'best', (SELECT max(h.value) FROM holders h WHERE h.key = k.key),
           'holders', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                         'student_id', h.student_id, 'name', h.name, 'squad_no', h.squad_no,
                         'character_id', h.character_id, 'character_name', h.character_name, 'value', h.value)
                       ORDER BY h.value DESC, h.name)
                       FROM holders h WHERE h.key = k.key), '[]'::jsonb))
         ORDER BY k.key), '[]'::jsonb)
    INTO v_effects
    FROM keys k;

  RETURN jsonb_build_object('version', 'CLASS_BOARD_V1', 'me', v_me.id, 'effects', v_effects, 'generated_at', now());
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_raid_passive_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_teacher boolean := public.is_teacher_or_admin();
  v_chars jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '로그인이 필요합니다.' USING ERRCODE='P0P01';
  END IF;
  SELECT coalesce(jsonb_object_agg(t.character_id::text, t.passives), '{}'::jsonb)
    INTO v_chars
  FROM (
    SELECT p.character_id,
           jsonb_agg(jsonb_build_object(
             'slot_no', p.slot_no,
             'kind', p.passive_kind,
             'skill_code', p.skill_code,
             'tier', p.tier,
             'series', p.series,
             'display_name', p.display_name,
             'skill_name', p.skill_name,
             'role', p.role,
             'description', p.description,
             'range', p.range_spec,
             'class_wide', p.class_wide,
             'attack_type', p.attack_type, 'value', p.value, 'element', p.params->>'element', 'effect', p.params->>'effect') ORDER BY p.slot_no) AS passives /*PASSIVE_V1:overlap*/ /*PASSIVE_V1:class_board*/
      FROM public.character_raid_passives p
      JOIN public.characters c ON c.id = p.character_id
     WHERE c.is_active OR v_teacher
     GROUP BY p.character_id
  ) t;
  RETURN jsonb_build_object(
    'version', 'PASSIVE_V1',
    'battle_enabled', EXISTS (SELECT 1 FROM public.raids r /*PASSIVE_V1:battle_flag*/
                              WHERE r.status IN ('DRAFT','LOBBY_OPEN','ACTIVE')
                                AND public.raid_passive_v1_enabled(r.metadata)
                                AND public.is_classroom_member(r.classroom_id)),
    'characters', v_chars,
    'overlap_rules', jsonb_build_object(
      'student', jsonb_build_array('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4'),
      'squad', jsonb_build_array('M1','M2','M6','S4','B2','B6')));
END;
$function$;
CREATE OR REPLACE FUNCTION public._scarecrow_contest_simulate(p_classroom_id integer, p_slots jsonb, p_element text, p_hp bigint, p_taps integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rules jsonb := public.raid_squad_v1_rules(jsonb_build_object('squad_rules', jsonb_build_object('version','SQUAD_V1')));
  v_members jsonb; v_power numeric; v_fielded integer; v_total integer; v_crit_bp double precision;
  v_bench numeric; pv jsonb; cv jsonb;
  f double precision; base double precision; hp double precision := p_hp; left_hp double precision := p_hp;
  c_static double precision; c_low double precision; c_early double precision; c_ramp double precision; c_drum double precision;
  c_raf double precision; c_luc double precision; c_stack double precision; c_critbp double precision; c_critdmg double precision;
  c_combo double precision; c_every double precision; c_boss double precision; c_d1 double precision; c_wings double precision;
  c_elem double precision := 0;
  c_draw double precision := 0; c_vown double precision := 0; c_verdict double precision := 0; drawn boolean := false; /*PASSIVE_V1:morgana_barakas_20261225*/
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
  c_draw := coalesce((pv->>'draw')::double precision, 0); c_vown := coalesce((pv->>'verdict_owner')::double precision, 0); c_verdict := coalesce((cv->>'VERDICT')::double precision, 0);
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
    if c_verdict > 0 and hp_ratio < 0.5 then drawn := true; end if; /*PASSIVE_V1:morgana_barakas_20261225*/
    if drawn then v_add := v_add + c_draw; v_vuln := v_vuln + c_verdict + c_vown; end if;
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
delete from public.character_raid_passives where character_id=46 and slot_no=3 and params->>'effect'='COUNT_STRIKE';
update public.character_raid_passives p set skill_code=r.skill_code,tier=r.tier,series=r.series,display_name=r.display_name,skill_name=r.skill_name,role=r.role,description=r.description,range_spec=r.range_spec,class_wide=r.class_wide,value=r.value,unit=r.unit,params=r.params,updated_at=now()
from jsonb_populate_recordset(null::public.character_raid_passives,$J$[{"role": "DEBUFFER", "tier": "초급", "unit": "PCT", "value": 0.08, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D1", "skill_name": "균열 표식", "attack_type": "물리", "description": "(반 전체 효과) 20초마다 6초 동안, 보스가 받는 모든 피해가 8% 증가합니다.", "character_id": 2, "display_name": "초급 균열 표식", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "초급", "unit": "X", "value": 2, "params": {"every": 10}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S2", "skill_name": "연격", "attack_type": "물리", "description": "공격을 10회 할 때마다, 내 공격 1회 피해의 2배만큼 추가 피해를 1번 줍니다.", "character_id": 5, "display_name": "초급 연격", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "중급", "unit": "PCT", "value": 0.092, "params": {}, "series": "대각의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5, "green": [1, 3, 7, 9]}, "skill_code": "B1", "skill_name": "응원가", "attack_type": "마법", "description": "유이의 대각선 네 칸(↖↗↙↘) 편린의 공명력이 9.2% 증가합니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 10, "display_name": "중급 대각의 응원가", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "중급", "unit": "X", "value": 0.23, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S1", "skill_name": "불씨", "attack_type": "물리", "description": "보스가 일반 공격을 할 때마다, 연화 공명력의 23%만큼 보스에게 추가 피해를 줍니다. (최근 10초 안에 공격했을 때)", "character_id": 32, "display_name": "중급 불씨", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "최상급", "unit": "PCT", "value": 0.12, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D1", "skill_name": "균열 표식", "attack_type": "마법", "description": "(반 전체 효과) 20초마다 6초 동안, 보스가 받는 모든 피해가 12% 증가합니다.", "character_id": 49, "display_name": "최상급 균열 표식", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "상급", "unit": "X", "value": 1.95, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S2", "skill_name": "연격", "attack_type": "마법", "description": "공격을 25회 할 때마다, 내 공격 1회 피해의 1.95배만큼 추가 피해를 1번 줍니다.", "character_id": 50, "display_name": "상급 연격", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "초급", "unit": "PCT", "value": 0.6, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S6", "skill_name": "치명 일격", "attack_type": "마법", "description": "내 공격이 치명타로 터질 때 피해가 60% 더 커집니다.", "character_id": 33, "display_name": "초급 치명 일격", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "최상급", "unit": "PCT", "value": 0.75, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "M3", "skill_name": "마무리 일격", "attack_type": "물리", "description": "보스의 체력이 30% 아래로 떨어지면 릴리스의 공명력이 75% 증가합니다.", "character_id": 53, "display_name": "최상급 마무리 일격", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "최상급", "unit": "PCT", "value": 0.18, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D5", "skill_name": "약점 폭로", "attack_type": "물리", "description": "(반 전체 효과) 보스가 그로기(무력화) 상태일 때, 보스가 받는 모든 피해가 18% 증가합니다.", "character_id": 54, "display_name": "최상급 약점 폭로", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "상급", "unit": "PCT", "value": 0.78, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "B7", "skill_name": "붉은 두건", "attack_type": "물리", "description": "보스가 그로기(무력화) 상태일 때, 내 공격이 치명타로 터지면 피해가 78% 더 커집니다.", "character_id": 57, "display_name": "상급 붉은 두건", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "상급", "unit": "PCT", "value": 0.39, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S5", "skill_name": "약점 저격", "attack_type": "물리", "description": "보스의 약점 부위를 공격할 때 라피나의 공명력이 39% 증가합니다.", "character_id": 58, "display_name": "상급 약점 저격", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "최상급", "unit": "PCT", "value": 0.45, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S5", "skill_name": "약점 저격", "attack_type": "물리", "description": "보스의 약점 부위를 공격할 때 리쥬의 공명력이 45% 증가합니다.", "character_id": 59, "display_name": "최상급 약점 저격", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "최상급", "unit": "X", "value": 2.25, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S2", "skill_name": "연격", "attack_type": "물리", "description": "공격을 25회 할 때마다, 내 공격 1회 피해의 2.25배만큼 추가 피해를 1번 줍니다.", "character_id": 62, "display_name": "최상급 연격", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "최상급", "unit": "PCT", "value": 0.75, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "M7", "skill_name": "광폭화 돌파", "attack_type": "물리", "description": "보스가 광폭화 상태일 때 드레이븐의 공명력이 75% 증가합니다.", "character_id": 72, "display_name": "최상급 광폭화 돌파", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "상급", "unit": "PCT", "value": 0.156, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D5", "skill_name": "약점 폭로", "attack_type": "물리", "description": "(반 전체 효과) 보스가 그로기(무력화) 상태일 때, 보스가 받는 모든 피해가 15.6% 증가합니다.", "character_id": 75, "display_name": "상급 약점 폭로", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "최상급", "unit": "PCT", "value": 0.09, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "주변이 비어 있을수록 강해져요", "star": 5}, "skill_code": "M2", "skill_name": "고독한 검", "attack_type": "마법", "description": "라피네아 주변 8칸 중 비어 있는 칸 1개마다 라피네아의 공명력이 9% 증가합니다. (최대 8칸)", "character_id": 81, "display_name": "최상급 고독한 검", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "최상급", "unit": "PCT", "value": 0.0375, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "M5", "skill_name": "쌓이는 힘", "attack_type": "마법", "description": "공격을 60회 할 때마다 힘이 1칸 쌓여, 나르타스의 공명력이 3.8%씩 증가합니다. (최대 10칸, 레이드가 끝날 때까지 유지)", "character_id": 82, "display_name": "최상급 쌓이는 힘", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "초급", "unit": "PCT", "value": 0.12, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D5", "skill_name": "약점 폭로", "attack_type": "마법", "description": "(반 전체 효과) 보스가 그로기(무력화) 상태일 때, 보스가 받는 모든 피해가 12% 증가합니다.", "character_id": 84, "display_name": "초급 약점 폭로", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "상급", "unit": "PCT", "value": 0.0325, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "M5", "skill_name": "쌓이는 힘", "attack_type": "물리", "description": "공격을 60회 할 때마다 힘이 1칸 쌓여, 해루의 공명력이 3.3%씩 증가합니다. (최대 10칸, 레이드가 끝날 때까지 유지)", "character_id": 91, "display_name": "상급 쌓이는 힘", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "상급", "unit": "X", "value": 0.26, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S1", "skill_name": "불씨", "attack_type": "마법", "description": "보스가 일반 공격을 할 때마다, 해까망 공명력의 26%만큼 보스에게 추가 피해를 줍니다. (최근 10초 안에 공격했을 때)", "character_id": 93, "display_name": "상급 불씨", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "상급", "unit": "PCT", "value": 0.39, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"red": [4, 6], "kind": "GRID", "note": "빨간 칸은 공명력 -6%", "star": 5}, "skill_code": "M1", "skill_name": "핏빛 각성", "attack_type": "물리", "description": "바르칸의 공명력이 39% 증가합니다. 대신 바르칸의 바로 왼쪽·오른쪽 칸 편린은 공명력이 6% 줄어듭니다.", "character_id": 97, "display_name": "상급 핏빛 각성", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "상급", "unit": "PCT", "value": 0.325, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "5번 칸에 둘 때만", "star": 5, "anchor": "CENTER"}, "skill_code": "M6", "skill_name": "중심의 별", "attack_type": "물리", "description": "유스티나가 5번 칸(한가운데)에 있으면 유스티나의 공명력이 32.5% 증가합니다.", "character_id": 100, "display_name": "상급 중심의 별", "passive_kind": "STANDARD"}, {"role": "UNIQUE", "tier": null, "unit": null, "value": null, "params": {"effect": "RAFINEA_UNSEAL", "threshold": 0.5, "self_bonus": 5}, "series": null, "slot_no": 2, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": null, "skill_name": "봉인 해제", "attack_type": null, "description": "공명 방벽이 50% 아래로 떨어지면 라피네아의 공명력이 500% 증가합니다.", "character_id": 81, "display_name": "봉인 해제", "passive_kind": "UNIQUE"}, {"role": "DEBUFFER", "tier": "중급", "unit": "PCT", "value": 0.115, "params": {"element": "WATER"}, "series": "물결의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D2", "skill_name": "낙인", "attack_type": "마법", "description": "(반 전체 효과) 우리 반 모두의 스쿼드에서 수 속성 편린의 피해량이 11.5% 증가합니다.", "character_id": 12, "display_name": "중급 물결의 낙인", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "초급", "unit": "PCT", "value": 0.1, "params": {"element": "FIRE"}, "series": "화염의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D2", "skill_name": "낙인", "attack_type": "마법", "description": "(반 전체 효과) 우리 반 모두의 스쿼드에서 화 속성 편린의 피해량이 10% 증가합니다.", "character_id": 19, "display_name": "초급 화염의 낙인", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "최상급", "unit": "PCT", "value": 0.15, "params": {"element": "DARK"}, "series": "암흑의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D2", "skill_name": "낙인", "attack_type": "마법", "description": "(반 전체 효과) 우리 반 모두의 스쿼드에서 암 속성 편린의 피해량이 15% 증가합니다.", "character_id": 63, "display_name": "최상급 암흑의 낙인", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "상급", "unit": "PCT", "value": 0.13, "params": {"element": "LIGHT"}, "series": "성광의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D2", "skill_name": "낙인", "attack_type": "마법", "description": "(반 전체 효과) 우리 반 모두의 스쿼드에서 성 속성 편린의 피해량이 13% 증가합니다.", "character_id": 89, "display_name": "상급 성광의 낙인", "passive_kind": "STANDARD"}, {"role": "DEBUFFER", "tier": "상급", "unit": "PCT", "value": 0.13, "params": {"element": "WATER"}, "series": "물결의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "반 친구 모두에게 적용"}, "skill_code": "D2", "skill_name": "낙인", "attack_type": "마법", "description": "(반 전체 효과) 우리 반 모두의 스쿼드에서 수 속성 편린의 피해량이 13% 증가합니다.", "character_id": 95, "display_name": "상급 물결의 낙인", "passive_kind": "STANDARD"}, {"role": "UNIQUE", "tier": null, "unit": null, "value": null, "params": {"effect": "NARTAS_GREED", "attack_type": "마법", "squad_bonus": 0.2, "bench_cap_bonus": 0.2}, "series": null, "slot_no": 2, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "같은 공격 타입 편린", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}, "skill_code": null, "skill_name": "끝없는 탐욕", "attack_type": null, "description": "같은 스쿼드에서 마법 타입 편린 모두(나르타스 포함)의 공명력이 20% 증가합니다. 그리고 내 보유 보너스의 최대치가 60%에서 80%로 늘어납니다.", "character_id": 82, "display_name": "끝없는 탐욕", "passive_kind": "UNIQUE"}, {"role": "SUB_DEALER", "tier": null, "unit": "PCT", "value": 0.25, "params": {"cost": 0.05, "steal": 0.25, "effect": "MORGANA_STRINGS"}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"red": [1, 3, 5], "kind": "GRID", "note": "앞줄에 둘 때만 · 빨간 칸 동료를 실로 묶어 힘을 빼앗아요(동료 -5%)", "star": 2, "anchor": "FRONT"}, "skill_code": null, "skill_name": "꼭두각시 실", "attack_type": "마법", "description": "모르가나가 앞줄(1·2·3번 칸)에 있으면, 바로 아래·왼쪽·오른쪽 칸 편린을 실로 묶습니다. 묶인 편린 1명마다 그 편린 공명력의 25%를 빼앗아 모르가나의 공명력에 더합니다. 대신 묶인 편린은 공명력이 5% 줄어듭니다.", "character_id": 104, "display_name": "꼭두각시 실", "passive_kind": "UNIQUE"}, {"role": "UNIQUE", "tier": null, "unit": null, "value": null, "params": {"effect": "MORGANA_ENCORE", "boss_vuln": 0.25, "duration_s": 10, "self_bonus": 0.5}, "series": null, "slot_no": 2, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "그로기가 끝날 때마다 10초 · 반 친구 모두에게 적용"}, "skill_code": null, "skill_name": "앙코르", "attack_type": null, "description": "(반 전체 효과) 보스의 그로기가 끝날 때마다 \"앙코르!\" — 10초 동안 보스가 받는 피해가 25% 증가하고, 그동안 모르가나의 공명력이 50% 증가합니다. (그로기마다 1번)", "character_id": 104, "display_name": "앙코르", "passive_kind": "UNIQUE"}, {"role": "MAIN_DEALER", "tier": null, "unit": "PCT", "value": 1.2, "params": {"effect": "BARAKAS_DRAW", "threshold": 0.5, "self_bonus": 1.2}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "바라카스 자신 · 보스 체력 50% 아래부터 끝까지", "star": 5}, "skill_code": null, "skill_name": "단 한 번의 발검", "attack_type": "물리", "description": "바라카스는 검을 뽑지 않고 때를 기다립니다. 보스 체력이 처음으로 50% 아래로 떨어지는 순간 검을 뽑아, 그때부터 전투가 끝날 때까지 바라카스의 공명력이 120% 증가합니다. (한 번 뽑은 검은 다시 넣지 않습니다)", "character_id": 105, "display_name": "단 한 번의 발검", "passive_kind": "UNIQUE"}, {"role": "SUB_DEALER", "tier": "상급", "unit": "PCT", "value": 0.39, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "앞줄(1·2·3번) 어디든", "star": 2, "anchor": "FRONT"}, "skill_code": "S4", "skill_name": "선봉의 기세", "attack_type": "물리", "description": "제피르가 앞줄(1·2·3번 칸)에 있으면, 전투 시작 후 공명력이 조금씩 올라 60초에 39% 증가하고, 그 뒤로는 끝까지 유지됩니다.", "character_id": 47, "display_name": "상급 선봉의 기세", "passive_kind": "STANDARD"}, {"role": "SUB_DEALER", "tier": "중급", "unit": "X", "value": 2, "params": {"every": 10}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5}, "skill_code": "S2", "skill_name": "연격", "attack_type": "마법", "description": "공격을 10회 할 때마다, 내 공격 1회 피해의 2배만큼 추가 피해를 1번 줍니다.", "character_id": 7, "display_name": "중급 연격", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "상급", "unit": "PCT", "value": 0.104, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "같은 스쿼드 전체", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}, "skill_code": "B6", "skill_name": "차오르는 노래", "attack_type": "마법", "description": "전투 시작 후 같은 스쿼드 편린 모두의 공명력이 조금씩 올라 60초에 10.4% 증가하고, 그 뒤로는 끝까지 유지됩니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 68, "display_name": "상급 차오르는 노래", "passive_kind": "STANDARD"}, {"role": "UNIQUE", "tier": null, "unit": null, "value": null, "params": {"effect": "BARAKAS_VERDICT", "trigger": "DRAW", "threshold": 0.5, "class_bonus": 0.1, "owner_bonus": 0.2}, "series": null, "slot_no": 2, "version": "PASSIVE_V1", "class_wide": true, "range_spec": {"kind": "CLASS", "note": "검을 뽑은 순간부터 끝까지 · 반 친구 모두 +10% · 바라카스의 모험가는 +20% 더"}, "skill_code": null, "skill_name": "종언의 선고", "attack_type": null, "description": "(반 전체 효과) 무너진 제국의 마지막 근위기사가 검을 뽑는 순간, 종언이 선고됩니다. 보스 체력이 처음으로 50% 아래로 떨어진 때부터 전투가 끝날 때까지, 반 친구 모두가 보스에게 주는 피해가 10% 증가합니다. 바라카스를 가진 모험가는 보스에게 주는 피해가 20% 더 증가합니다.", "character_id": 105, "display_name": "종언의 선고", "passive_kind": "UNIQUE"}, {"role": "UNIQUE", "tier": null, "unit": null, "value": null, "params": {"cap": 1, "rate": 0.05, "effect": "SIG_COMPOUND", "step_s": 10}, "series": null, "slot_no": 2, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "오베론 자신 · 10초마다 복리 5%", "star": 5}, "skill_code": null, "skill_name": "복리의 마법", "attack_type": null, "description": "전투 시작 후 10초마다 오베론의 공명력이 지금보다 5%씩 불어납니다(복리). (최대 100%, 150초부터 끝까지 유지)", "character_id": 63, "display_name": "복리의 마법", "passive_kind": "UNIQUE"}, {"role": "BUFFER", "tier": "상급", "unit": "PCT", "value": 0.1664, "params": {}, "series": "가로의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "star": 5, "green": [4, 6]}, "skill_code": "B1", "skill_name": "응원가", "attack_type": "물리", "description": "유리의 바로 왼쪽·오른쪽 칸 편린의 공명력이 16.6% 증가합니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 69, "display_name": "상급 가로의 응원가", "passive_kind": "STANDARD"}, {"role": "MAIN_DEALER", "tier": "초급", "unit": "PCT", "value": 0.02, "params": {"scope": "SQUAD"}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "같은 스쿼드 전체 · 공격 60회마다 2%씩", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}, "skill_code": "M5", "skill_name": "결속의 쌓이는 힘", "attack_type": "물리", "description": "공격을 60회 할 때마다 힘이 1칸 쌓여, 같은 스쿼드 편린 모두의 공명력이 2%씩 증가합니다. (최대 10칸 20%, 레이드가 끝날 때까지 유지)", "character_id": 17, "display_name": "초급 결속의 쌓이는 힘", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "중급", "unit": "PCT", "value": 0.23, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "같은 스쿼드 전체", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}, "skill_code": "B2", "skill_name": "전장의 북소리", "attack_type": "마법", "description": "24초마다 8초 동안, 같은 스쿼드 편린 모두의 피해가 23% 증가합니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 20, "display_name": "중급 전장의 북소리", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "상급", "unit": "PCT", "value": 0.13, "params": {}, "series": null, "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "뒷줄(7·8·9번) 어디든", "star": 8, "green": [1, 2, 3], "anchor": "BACK"}, "skill_code": "B5", "skill_name": "전열 지휘", "attack_type": "마법", "description": "운현이 뒷줄(7·8·9번 칸)에 있으면, 앞줄(1·2·3번 칸) 편린 모두의 공명력이 13% 증가합니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 64, "display_name": "상급 전열 지휘", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "최상급", "unit": "PCT", "value": 0.168, "params": {"element": "FIRE"}, "series": "화염의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "초록 칸의 화 속성 편린만", "star": 5, "green": [2, 4, 6, 8]}, "skill_code": "B1", "skill_name": "응원가", "attack_type": "마법", "description": "솔레이유의 바로 위·아래·왼쪽·오른쪽 칸에 있는 화 속성 편린의 공명력이 16.8% 증가합니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 71, "display_name": "최상급 화염의 응원가", "passive_kind": "STANDARD"}, {"role": "BUFFER", "tier": "최상급", "unit": "PCT", "value": 0.18, "params": {"element": "WATER"}, "series": "물결의", "slot_no": 1, "version": "PASSIVE_V1", "class_wide": false, "range_spec": {"kind": "GRID", "note": "스쿼드의 같은 속성 편린", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}, "skill_code": "B3", "skill_name": "공명", "attack_type": "마법", "description": "같은 스쿼드에 주 속성이 수인 편린이 3명 이상이면, 수 속성 편린 모두의 공명력이 18% 증가합니다. (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)", "character_id": 73, "display_name": "최상급 물결의 공명", "passive_kind": "STANDARD"}]$J$::jsonb) r where p.character_id=r.character_id and p.slot_no=r.slot_no;
update public.raid_passive_skills set class_wide=true where code in ('D1','D2','D5');
commit;
