-- ============================================================================
-- B.R.A.N.D 2.0 — 레이드 패시브 V1 · 2단계: 전투에 실제 적용 (2026-12-14)
--
-- 켜는 방법: 레이드마다 교사가 [패시브 켜기] (raids.metadata.passive_rules.enabled = true)
--            스쿼드 규칙 V1이 켜진 레이드에서만 동작. 끄여 있으면 지금과 100% 같은 계산.
--
-- 계산 구조 (서버 부담을 줄이는 방식)
--   1) 학생 스냅샷(전투 시작) : 편성·패시브를 보고 '패시브 프로필'을 한 번 계산 → raid_participants.snapshot_passive
--   2) 반 전체 효과           : 전투 시작 때 반 전체 목록을 한 번 계산(같은 이름은 가장 센 것 1개) → raid_combat_states.passive_class
--   3) 공격 묶음(최대 25탭)   : 묶음마다 1번 시계·보스 상태로 배율 계산 → 탭마다는 덧셈·곱셈만
--   4) 보스 일반 공격(약 8~10초): 방벽 피해 감소·회복, 불씨·가시 갑옷 피해를 한 번에 처리
--
-- 단위: 프로필의 모든 '추가 공명력'은 최종 공격력 단위(편린 공명력 × 속성 배율 × (1+보유 보너스))
--       탭 피해 배율 = (최종 공격력 + 추가) / 최종 공격력 × 보스 취약 배율
-- ============================================================================

BEGIN;

-- 0. 백업 -------------------------------------------------------------------------
INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5, captured_at)
SELECT 'RAID_PASSIVE_V1_BATTLE_20261214:before', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid)), now()
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('submit_raid_tap_batch','raid_apply_barrier_damage','raid_special_boss_heal',
                    'raid_element_v1_participant_snapshot','get_raid_passive_catalog');

-- 1. 저장 칸 ------------------------------------------------------------------------
ALTER TABLE public.raid_participants   ADD COLUMN IF NOT EXISTS snapshot_passive jsonb;
ALTER TABLE public.raid_combat_states  ADD COLUMN IF NOT EXISTS passive_class jsonb;

-- 2. 규칙 ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_passive_v1_enabled(p_metadata jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE((p_metadata->'passive_rules'->>'enabled')::boolean, false)
     AND COALESCE(p_metadata->'squad_rules'->>'version','') = 'SQUAD_V1';
$function$;

-- 3. 학생 패시브 프로필 (전투 시작 때 1번) ----------------------------------------------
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
           ep.primary_element pe
    FROM jsonb_array_elements(p_effect->'squads') sq
    CROSS JOIN jsonb_array_elements(COALESCE(sq->'members','[]'::jsonb)) mem
    LEFT JOIN public.character_element_profiles ep ON ep.character_id = (mem->>'character_id')::bigint
  ),
  s AS (
    SELECT m.*, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params
    FROM m JOIN public.character_raid_passives cp ON cp.character_id = m.cid
  ),
  buf AS (   -- 칸 위치로 닿는 강화 (B1 응원가 계열, B4 집중 포화, B5 전열 지휘)
    SELECT t.squad, t.slot, t.p, s.v b
    FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot
    WHERE (s.code = 'B1'
           AND (CASE WHEN s.series = '가로의' THEN t.r = s.r AND abs(t.c - s.c) = 1
                     WHEN s.series = '대각의' THEN abs(t.r - s.r) = 1 AND abs(t.c - s.c) = 1
                     WHEN s.series = '포위의' THEN greatest(abs(t.r - s.r), abs(t.c - s.c)) = 1
                     ELSE abs(t.r - s.r) + abs(t.c - s.c) = 1 END)
           AND (s.params->>'element' IS NULL OR t.pe = s.params->>'element'))
       OR (s.code = 'B4' AND t.c = s.c AND t.r = s.r - 1)
       OR (s.code = 'B5' AND s.r = 3 AND t.r = 1)
    UNION ALL       -- B3 공명: 같은 속성 3명 이상이면 그 속성 모두(자신 포함)
    SELECT t.squad, t.slot, t.p, s.v
    FROM s JOIN m t ON t.squad = s.squad AND t.pe = s.params->>'element'
    WHERE s.code = 'B3'
      AND (SELECT count(*) FROM m x WHERE x.squad = s.squad AND x.pe = s.params->>'element') >= 3
  ),
  recv AS (       -- 강화 상한: 편린 한 명당 +60%
    SELECT squad, slot, max(p) p, LEAST(0.60, sum(b)) b FROM buf GROUP BY squad, slot
  ),
  pen AS (        -- 핏빛 각성 대가: 왼쪽·오른쪽 -6%
    SELECT t.p * 0.06 x
    FROM s JOIN m t ON t.squad = s.squad AND t.r = s.r AND abs(t.c - s.c) = 1
    WHERE s.code = 'M1'
  ),
  greed AS (      -- 끝없는 탐욕: 같은 스쿼드 모두 +10% (공격 타입 확정 전)
    SELECT t.p * 0.10 x
    FROM s JOIN m t ON t.squad = s.squad
    WHERE s.params->>'effect' = 'NARTAS_GREED'
  ),
  selfs AS (
    SELECT CASE
      WHEN s.code = 'M1' THEN s.p * s.v
      WHEN s.code = 'M2' THEN s.p * s.v * (
        SELECT count(*) FROM (VALUES (-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)) d(dr, dc)
        WHERE s.r + d.dr BETWEEN 1 AND 3 AND s.c + d.dc BETWEEN 1 AND 3
          AND NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = s.squad AND o.r = s.r + d.dr AND o.c = s.c + d.dc))
      WHEN s.code = 'M6' AND s.slot = 5 THEN s.p * s.v
      WHEN s.code = 'S3' THEN s.p * s.v
      WHEN s.params->>'effect' = 'ELYSIA_THRONE' AND s.slot = 5 THEN
        0.30 * (SELECT COALESCE(sum(o.p), 0) FROM m o WHERE o.squad = s.squad AND o.slot <> s.slot)
      ELSE 0 END x
    FROM s
  ),
  sqp AS (SELECT squad, sum(p) p FROM m GROUP BY squad)
  SELECT
    COALESCE((SELECT sum(p * b) FROM recv), 0)
      + COALESCE((SELECT sum(x) FROM greed), 0)
      - COALESCE((SELECT sum(x) FROM pen), 0)
      + COALESCE((SELECT sum(x) FROM selfs), 0)                                     AS static_raw,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M3'), 0)                        AS low_hp,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M4'), 0)                        AS groggy,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M7'), 0)                        AS enrage,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M5'), 0)                        AS stack,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S4' AND r = 1), 0)              AS front30,
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S5'), 0)                        AS weak,
    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B2'), 0) AS drum,
    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS early30,
    COALESCE((SELECT sum(0.25 * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.params->>'effect' = 'LUCIFERA_WINGS'), 0) AS lucifera,
    COALESCE((SELECT sum(5.0 * p) FROM s WHERE params->>'effect' = 'RAFINEA_UNSEAL'), 0) AS rafinea,
    COALESCE((SELECT sum(0.03 * p) FROM s WHERE params->>'effect' = 'ELYSIA_PETALS'), 0) AS petal,
    EXISTS (SELECT 1 FROM s WHERE params->>'effect' = 'ELYSIA_PETALS')               AS bloom,
    COALESCE((SELECT sum(v) FROM s WHERE code = 'S2'), 0)                            AS combo,
    COALESCE((SELECT count(*) * 300 FROM s WHERE code = 'S3'), 0)                    AS crit_bp,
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
       UNION ALL SELECT 'CHARM', 0.20 FROM s WHERE params->>'effect' = 'ELYSIA_CHARM') c), '[]'::jsonb) AS cls,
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
REVOKE ALL ON FUNCTION public.raid_passive_v1_profile(jsonb) FROM PUBLIC, anon, authenticated;

-- 4. 반 전체 효과 (같은 이름은 가장 센 것 1개) -------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_passive_v1_class(p_raid_id bigint)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH e AS (
    SELECT rp.snapshot_student_name nm, x->>'k' k, (x->>'v')::numeric v
    FROM public.raid_participants rp
    CROSS JOIN jsonb_array_elements(COALESCE(rp.snapshot_passive->'class', '[]'::jsonb)) x
    WHERE rp.raid_id = p_raid_id AND rp.snapshot_passive IS NOT NULL
  ), best AS (
    SELECT DISTINCT ON (k) k, v, nm FROM e ORDER BY k, v DESC, nm
  )
  SELECT jsonb_build_object(
    'version', 'PASSIVE_V1',
    'v',  COALESCE((SELECT jsonb_object_agg(k, v) FROM best), '{}'::jsonb),
    'by', COALESCE((SELECT jsonb_object_agg(k, nm) FROM best), '{}'::jsonb),
    'used', '{}'::jsonb);
$function$;
REVOKE ALL ON FUNCTION public.raid_passive_v1_class(bigint) FROM PUBLIC, anon, authenticated;

-- 5. 공격 묶음마다 1번: 시계·보스 상태로 배율 계산 -----------------------------------------
CREATE OR REPLACE FUNCTION public.raid_passive_v1_batch(
  p_pv jsonb, p_class jsonb, p_t numeric, p_hp_ratio numeric,
  p_groggy boolean, p_enrage boolean, p_barrier_ratio numeric)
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
BEGIN
  IF COALESCE(p_hp_ratio, 1) <= 0.30 THEN v_add := v_add + COALESCE((p_pv->>'low_hp')::numeric, 0); END IF;
  IF p_groggy THEN v_add := v_add + COALESCE((p_pv->>'groggy')::numeric, 0); END IF;
  IF p_enrage THEN v_add := v_add + COALESCE((p_pv->>'enrage')::numeric, 0); END IF;
  IF t < 30 THEN v_add := v_add + COALESCE((p_pv->>'front30')::numeric, 0) + COALESCE((p_pv->>'early30')::numeric, 0); END IF;
  IF t >= 24 AND mod(t, 24) < 8 THEN v_add := v_add + COALESCE((p_pv->>'drum')::numeric, 0); END IF;
  IF p_barrier_ratio IS NOT NULL AND p_barrier_ratio <= 0.50 THEN v_add := v_add + COALESCE((p_pv->>'rafinea')::numeric, 0); END IF;
  IF p_barrier_ratio IS NOT NULL AND p_barrier_ratio < 0.40 THEN v_add := v_add + COALESCE((p_pv->>'lucifera')::numeric, 0); END IF;
  FOR v_e IN SELECT key, value FROM jsonb_each_text(COALESCE(p_pv->'elem', '{}'::jsonb)) LOOP
    v_add := v_add + v_e.value::numeric * COALESCE((cv->>('D2:' || v_e.key))::numeric, 0);
  END LOOP;

  IF t >= 20 AND mod(t, 20) < 6 THEN v_vuln := v_vuln + COALESCE((cv->>'D1')::numeric, 0); END IF;
  IF p_groggy THEN v_vuln := v_vuln + COALESCE((cv->>'D5')::numeric, 0); END IF;
  v_vuln := LEAST(0.30, v_vuln);
  IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN v_charm := COALESCE((cv->>'CHARM')::numeric, 0.20); END IF;

  RETURN jsonb_build_object(
    'F', GREATEST(1, COALESCE((p_pv->>'F')::numeric, 1)),
    'add', v_add,
    'vuln', 1 + v_vuln + v_charm,
    'weak', COALESCE((p_pv->>'weak')::numeric, 0),
    'stack', COALESCE((p_pv->>'stack')::numeric, 0),
    'petal', COALESCE((p_pv->>'petal')::numeric, 0),
    'bloom', COALESCE((p_pv->>'bloom')::boolean, false),
    'combo', COALESCE((p_pv->>'combo')::numeric, 0),
    'crit_bp', COALESCE((p_pv->>'crit_bp')::integer, 0),
    'crit_dmg', 1 + COALESCE((p_pv->>'crit_dmg')::numeric, 0)
                  + CASE WHEN p_groggy THEN COALESCE((p_pv->>'groggy_crit_dmg')::numeric, 0) ELSE 0 END,
    'break', 1 + COALESCE((cv->>'D3')::numeric, 0),
    'shield', COALESCE((p_pv->>'shield_mult')::numeric, 1) * (1 + COALESCE((cv->>'D3')::numeric, 0)),
    'heal_cut', LEAST(0.90, COALESCE((cv->>'D4')::numeric, 0)),
    'reflect_cut', LEAST(0.90, COALESCE((cv->>'G6')::numeric, 0)),
    'charm', v_charm > 0);
END;
$function$;

-- 6. 방벽 피해 줄이기 / 회복 / 보스 공격 때 추가 피해 --------------------------------------
CREATE OR REPLACE FUNCTION public.raid_passive_v1_barrier_cut(p_class jsonb, p_source text, p_t numeric, p_damage bigint)
RETURNS bigint
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  cv jsonb := COALESCE(p_class->'v', '{}'::jsonb);
  t numeric := GREATEST(0, COALESCE(p_t, 0));
  f numeric := 1;
BEGIN
  IF COALESCE(p_damage, 0) <= 0 THEN RETURN COALESCE(p_damage, 0); END IF;
  IF p_source = 'BOSS_BASIC_ATTACK' THEN
    f := 1 - LEAST(0.25, COALESCE((cv->>'G1')::numeric, 0));
    IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN f := f * 0.5; END IF;
  ELSIF p_source IN ('PATTERN_PENALTY','CLASH_FAILED') OR p_source LIKE '%\_FAILED' THEN
    f := 1 - LEAST(0.50, COALESCE((cv->>'G5')::numeric, 0));
  END IF;
  RETURN GREATEST(0::bigint, ROUND(p_damage::numeric * f)::bigint);
END;
$function$;

CREATE OR REPLACE FUNCTION public.raid_passive_v1_barrier_heal(
  p_raid_id bigint, p_class jsonb, p_source text, p_after bigint, p_max bigint)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  cv jsonb := COALESCE(p_class->'v', '{}'::jsonb);
  used jsonb := COALESCE(p_class->'used', '{}'::jsonb);
  v_after bigint := GREATEST(0, COALESCE(p_after, 0));
  v_changed boolean := false;
BEGIN
  IF COALESCE(p_max, 0) <= 0 OR v_after <= 0 THEN RETURN v_after; END IF;
  IF p_source = 'BOSS_BASIC_ATTACK' AND COALESCE((cv->>'G2')::numeric, 0) > 0 THEN
    v_after := LEAST(p_max, v_after + ROUND(p_max::numeric * LEAST(0.015, (cv->>'G2')::numeric))::bigint);
  END IF;
  IF cv ? 'WINGS' AND NOT (used ? 'WINGS') AND v_after::numeric <= p_max * 0.40 THEN
    v_after := LEAST(p_max, v_after + ROUND(p_max::numeric * 0.05)::bigint);
    used := used || jsonb_build_object('WINGS', now()); v_changed := true;
  END IF;
  IF cv ? 'G3' AND NOT (used ? 'G3') AND v_after::numeric <= p_max * 0.20 THEN
    v_after := LEAST(p_max, v_after + ROUND(p_max::numeric * (cv->>'G3')::numeric)::bigint);
    used := used || jsonb_build_object('G3', now()); v_changed := true;
  END IF;
  IF v_changed THEN
    UPDATE public.raid_combat_states
       SET passive_class = jsonb_set(passive_class, '{used}', used, true)
     WHERE raid_id = p_raid_id;
  END IF;
  RETURN v_after;
END;
$function$;
REVOKE ALL ON FUNCTION public.raid_passive_v1_barrier_heal(bigint, jsonb, text, bigint, bigint) FROM PUBLIC, anon, authenticated;

-- 보스 일반 공격 때: 가시 갑옷(항상) + 불씨(최근 10초 안에 공격한 학생) → 보스 피해
CREATE OR REPLACE FUNCTION public.raid_passive_v1_after_boss_attack(p_raid_id bigint)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_raid public.raids%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_total numeric;
  v_allowed bigint;
  v_scale numeric := 1;
  v_floor bigint := 1;
  v_applied bigint := 0;
  v_top jsonb;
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
    UPDATE public.raid_participants rp
       SET total_damage = rp.total_damage + d.dmg, updated_at = now()
      FROM d
     WHERE rp.id = d.id AND d.dmg > 0
    RETURNING d.nm, d.dmg
  )
  SELECT COALESCE(sum(dmg), 0), (SELECT jsonb_agg(jsonb_build_object('name', t.nm, 'damage', t.dmg))
                                   FROM (SELECT nm, dmg FROM u ORDER BY dmg DESC LIMIT 3) t)
    INTO v_applied, v_top
  FROM u;
  v_applied := LEAST(v_allowed, v_applied);
  IF v_applied <= 0 THEN RETURN 0; END IF;
  UPDATE public.raids SET current_hp = current_hp - v_applied, updated_at = now() WHERE id = p_raid_id;

  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (p_raid_id, 'PASSIVE_BOSS_ATTACK_DAMAGE', v_applied, jsonb_build_object('top', COALESCE(v_top, '[]'::jsonb)));
  RETURN v_applied;
END;
$function$;
REVOKE ALL ON FUNCTION public.raid_passive_v1_after_boss_attack(bigint) FROM PUBLIC, anon, authenticated;

-- 7. 전투 시작 때 프로필·반 전체 효과 만들기 ------------------------------------------------
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.raid_element_v1_participant_snapshot()'::regprocedure);
  v_old text := E'    NEW.snapshot_element_effect := v_effect;\n    RETURN NEW;\n  END IF;';
  v_new text := E'    NEW.snapshot_element_effect := v_effect;\n    /*PASSIVE_V1:snapshot*/ IF public.raid_passive_v1_enabled(v_raid.metadata) THEN NEW.snapshot_passive := public.raid_passive_v1_profile(v_effect); END IF;\n    RETURN NEW;\n  END IF;';
BEGIN
  IF position('/*PASSIVE_V1:snapshot*/' in v_def) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'participant_snapshot anchor mismatch';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;

CREATE OR REPLACE FUNCTION public.raid_passive_v1_on_combat_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.raid_passive_v1_enabled((SELECT r.metadata FROM public.raids r WHERE r.id = NEW.raid_id)) THEN
    UPDATE public.raid_combat_states
       SET passive_class = public.raid_passive_v1_class(NEW.raid_id)
     WHERE raid_id = NEW.raid_id;
  END IF;
  RETURN NULL;
END;
$function$;
DROP TRIGGER IF EXISTS trg_raid_passive_v1_combat_state ON public.raid_combat_states;
CREATE TRIGGER trg_raid_passive_v1_combat_state
  AFTER INSERT ON public.raid_combat_states
  FOR EACH ROW EXECUTE FUNCTION public.raid_passive_v1_on_combat_state();

-- 8. 공격 묶음 계산에 끼워 넣기 ----------------------------------------------------------
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.submit_raid_tap_batch(bigint, uuid, jsonb)'::regprocedure);
  a text[] := ARRAY[
    -- 1) 변수
    E'v_special_floor bigint:=0;\nBEGIN',
    -- 2) 묶음 준비 (탭 반복 직전)
    E'  FOR v_tap IN SELECT value FROM jsonb_array_elements(p_taps) LOOP',
    -- 3) 치명타 판정
    E'    v_is_crit:=floor(random()*10000)::integer<v_participant.snapshot_final_crit_bp;',
    -- 4) 피해 공식 끝
    E'      CASE WHEN v_is_crit THEN v_raid.crit_multiplier ELSE 1 END\n    )::bigint);',
    -- 5) 브레이크(무력화 게이지)
    E'      v_objective_damage:=LEAST(v_damage,v_objective_after);\n      v_objective_after:=GREATEST(0::bigint,v_objective_after-v_objective_damage);\n      v_objective_progress:=v_objective_progress+v_objective_damage;',
    -- 6) 보호막
    E'      v_objective_damage:=LEAST(v_damage,v_objective_after);\n      v_objective_after:=GREATEST(0::bigint,v_objective_after-v_objective_damage);\n      v_boss_damage:='
  ];
  b text[] := ARRAY[
    E'v_special_floor bigint:=0; /*PASSIVE_V1:vars*/ v_pv boolean:=false; v_pvb jsonb; v_pv_F numeric:=1; v_pv_add numeric:=0; v_pv_vuln numeric:=1; v_pv_weak numeric:=0; v_pv_stack numeric:=0; v_pv_petal numeric:=0; v_pv_bloom boolean:=false; v_pv_combo numeric:=0; v_pv_critbp integer:=0; v_pv_critdmg numeric:=1; v_pv_break numeric:=1; v_pv_shield numeric:=1; v_pv_tapno bigint:=0; v_pv_mult numeric:=1;\nBEGIN',
    E'  /*PASSIVE_V1:setup*/\n  IF v_participant.snapshot_passive IS NOT NULL THEN\n    v_pvb:=public.raid_passive_v1_batch(\n      v_participant.snapshot_passive, v_combat.passive_class,\n      extract(epoch from (v_now-COALESCE(v_raid.starts_at,v_now)))::numeric,\n      CASE WHEN v_raid.max_hp>0 THEN v_raid.current_hp::numeric/v_raid.max_hp::numeric ELSE 1 END,\n      (v_combat.groggy_until IS NOT NULL AND v_combat.groggy_until>v_now), COALESCE(v_combat.enrage_active,false),\n      CASE WHEN COALESCE(v_combat.barrier_max_hp,0)>0 THEN v_combat.barrier_current_hp::numeric/v_combat.barrier_max_hp::numeric ELSE NULL END);\n    v_pv:=true; v_pv_F:=(v_pvb->>''F'')::numeric; v_pv_add:=(v_pvb->>''add'')::numeric; v_pv_vuln:=(v_pvb->>''vuln'')::numeric;\n    v_pv_weak:=(v_pvb->>''weak'')::numeric; v_pv_stack:=(v_pvb->>''stack'')::numeric; v_pv_petal:=(v_pvb->>''petal'')::numeric;\n    v_pv_bloom:=(v_pvb->>''bloom'')::boolean; v_pv_combo:=(v_pvb->>''combo'')::numeric; v_pv_critbp:=(v_pvb->>''crit_bp'')::integer;\n    v_pv_critdmg:=(v_pvb->>''crit_dmg'')::numeric; v_pv_break:=(v_pvb->>''break'')::numeric; v_pv_shield:=(v_pvb->>''shield'')::numeric;\n    v_heal_ratio:=v_heal_ratio*(1-(v_pvb->>''heal_cut'')::numeric); v_wrong_heal_ratio:=v_wrong_heal_ratio*(1-(v_pvb->>''heal_cut'')::numeric);\n    v_reflect_ratio:=v_reflect_ratio*(1-(v_pvb->>''reflect_cut'')::numeric);\n  END IF;\n  FOR v_tap IN SELECT value FROM jsonb_array_elements(p_taps) LOOP',
    E'    /*PASSIVE_V1:tap*/\n    IF v_pv THEN\n      v_pv_tapno:=v_participant.accepted_tap_count+v_accepted+1;\n      v_pv_mult:=(v_pv_F+v_pv_add\n        +CASE WHEN v_pv_weak>0 AND (v_zone_key=''WEAK_POINT'' OR public.raid_clash_weak_zone_hit(v_clash_ctx,v_x,v_y)) THEN v_pv_weak ELSE 0 END\n        +LEAST(10,floor(v_pv_tapno/60.0))*v_pv_stack+LEAST(100,floor(v_pv_tapno/10.0))*v_pv_petal)/v_pv_F*v_pv_vuln;\n    END IF;\n    v_is_crit:=(v_pv AND v_pv_bloom AND v_pv_tapno>=1000) OR floor(random()*10000)::integer<v_participant.snapshot_final_crit_bp+v_pv_critbp;',
    E'      CASE WHEN v_is_crit THEN v_raid.crit_multiplier*v_pv_critdmg ELSE 1 END*v_pv_mult\n    )::bigint);\n    /*PASSIVE_V1:combo*/ IF v_pv AND v_pv_combo>0 AND v_pv_tapno%25=0 THEN v_damage:=v_damage+ROUND(v_damage::numeric*v_pv_combo)::bigint; END IF;',
    E'      v_objective_damage:=LEAST(ROUND(v_damage::numeric*v_pv_break)::bigint,v_objective_after);\n      v_objective_after:=GREATEST(0::bigint,v_objective_after-v_objective_damage);\n      v_objective_progress:=v_objective_progress+v_objective_damage;',
    E'      v_objective_damage:=LEAST(ROUND(v_damage::numeric*v_pv_shield)::bigint,v_objective_after);\n      v_objective_after:=GREATEST(0::bigint,v_objective_after-v_objective_damage);\n      v_boss_damage:='
  ];
  i int;
BEGIN
  IF position('/*PASSIVE_V1:vars*/' in v_def) > 0 THEN RETURN; END IF;
  FOR i IN 1 .. array_length(a, 1) LOOP
    IF (length(v_def) - length(replace(v_def, a[i], ''))) / length(a[i]) <> 1 THEN
      RAISE EXCEPTION 'submit_raid_tap_batch anchor % mismatch', i;
    END IF;
    v_def := replace(v_def, a[i], b[i]);
  END LOOP;
  EXECUTE v_def;
END $$;

-- 9. 방벽 계산에 끼워 넣기 --------------------------------------------------------------
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.raid_apply_barrier_damage(bigint, bigint, numeric, text, jsonb)'::regprocedure);
  a text[] := ARRAY[
    E'  v_source text;\nBEGIN',
    E'  v_effective_damage := LEAST(v_before,v_requested_damage);',
    E'  v_collapsed := v_before > 0 AND v_after = 0;\n',
    E'  IF v_collapsed THEN\n    UPDATE public.raids'
  ];
  b text[] := ARRAY[
    E'  v_source text;\n  v_pv_on boolean := false;\nBEGIN',
    E'  /*PASSIVE_V1:barrier_cut*/\n  v_pv_on := v_state.passive_class IS NOT NULL;\n  IF v_pv_on THEN\n    v_requested_damage := public.raid_passive_v1_barrier_cut(v_state.passive_class, v_source, extract(epoch from (clock_timestamp()-COALESCE(v_raid.starts_at,clock_timestamp())))::numeric, v_requested_damage);\n  END IF;\n  v_effective_damage := LEAST(v_before,v_requested_damage);',
    E'  v_collapsed := v_before > 0 AND v_after = 0;\n  /*PASSIVE_V1:barrier_heal*/\n  IF v_pv_on AND NOT v_collapsed THEN\n    v_after := public.raid_passive_v1_barrier_heal(p_raid_id, v_state.passive_class, v_source, v_after, v_state.barrier_max_hp);\n  END IF;\n',
    E'  /*PASSIVE_V1:boss_attack*/\n  IF v_pv_on AND NOT v_collapsed AND v_source = ''BOSS_BASIC_ATTACK'' THEN\n    PERFORM public.raid_passive_v1_after_boss_attack(p_raid_id);\n  END IF;\n  IF v_collapsed THEN\n    UPDATE public.raids'
  ];
  i int;
BEGIN
  IF position('/*PASSIVE_V1:barrier_cut*/' in v_def) > 0 THEN RETURN; END IF;
  FOR i IN 1 .. array_length(a, 1) LOOP
    IF (length(v_def) - length(replace(v_def, a[i], ''))) / length(a[i]) <> 1 THEN
      RAISE EXCEPTION 'raid_apply_barrier_damage anchor % mismatch', i;
    END IF;
    v_def := replace(v_def, a[i], b[i]);
  END LOOP;
  EXECUTE v_def;
END $$;

-- 10. 보스 회복 줄이기(회복 봉인) — 특수 패턴의 보스 회복 ---------------------------------
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.raid_special_boss_heal(bigint, bigint)'::regprocedure);
  v_old text := E'  v_heal := LEAST(p_amount, GREATEST(0::bigint, v_raid.max_hp - v_raid.current_hp));';
  v_new text := E'  /*PASSIVE_V1:heal_cut*/ p_amount := ROUND(p_amount::numeric * (1 - LEAST(0.90, COALESCE((SELECT (cs.passive_class->''v''->>''D4'')::numeric FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id), 0))))::bigint;\n  v_heal := LEAST(p_amount, GREATEST(0::bigint, v_raid.max_hp - v_raid.current_hp));';
BEGIN
  IF position('/*PASSIVE_V1:heal_cut*/' in v_def) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'raid_special_boss_heal anchor mismatch';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;

-- 11. 교사: 레이드별 패시브 켜기/끄기 ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.teacher_set_raid_passive_rules(p_raid_id bigint, p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_raid public.raids%ROWTYPE;
BEGIN
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Raid not found' USING ERRCODE = 'P0202'; END IF;
  PERFORM public.raid_teacher_require_classroom(v_raid.classroom_id);
  IF v_raid.status NOT IN ('DRAFT','LOBBY_OPEN') THEN
    RAISE EXCEPTION '시작한 레이드는 패시브 설정을 바꿀 수 없습니다.' USING ERRCODE = 'P0215';
  END IF;
  IF p_enabled AND COALESCE(v_raid.metadata->'squad_rules'->>'version','') <> 'SQUAD_V1' THEN
    RAISE EXCEPTION '패시브는 스쿼드 규칙 V1을 먼저 켜야 쓸 수 있습니다.' USING ERRCODE = 'P0213';
  END IF;
  UPDATE public.raids
     SET metadata = CASE WHEN p_enabled
           THEN COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('passive_rules',
                  jsonb_build_object('enabled', true, 'version', 'PASSIVE_V1', 'set_at', now()))
           ELSE COALESCE(metadata, '{}'::jsonb) - 'passive_rules' END,
         updated_at = now()
   WHERE id = p_raid_id;
  RETURN jsonb_build_object('raid_id', p_raid_id,
    'enabled', public.raid_passive_v1_enabled((SELECT metadata FROM public.raids WHERE id = p_raid_id)));
END;
$function$;
REVOKE ALL ON FUNCTION public.teacher_set_raid_passive_rules(bigint, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_set_raid_passive_rules(bigint, boolean) TO authenticated;

-- 12. 편성 화면 안내: 우리 반에 패시브가 켜진 레이드가 있으면 battle_enabled = true ---------------
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.get_raid_passive_catalog()'::regprocedure);
  v_old text := E'    ''battle_enabled'', false,';
  v_new text := E'    ''battle_enabled'', EXISTS (SELECT 1 FROM public.raids r /*PASSIVE_V1:battle_flag*/\n                              WHERE r.status IN (''DRAFT'',''LOBBY_OPEN'',''ACTIVE'')\n                                AND public.raid_passive_v1_enabled(r.metadata)\n                                AND public.is_classroom_member(r.classroom_id)),';
BEGIN
  IF position('/*PASSIVE_V1:battle_flag*/' in v_def) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'catalog anchor mismatch';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;

COMMIT;
