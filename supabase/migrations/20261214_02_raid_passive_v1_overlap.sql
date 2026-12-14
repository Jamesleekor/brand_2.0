-- ============================================================================
-- B.R.A.N.D 2.0 — 레이드 패시브 V1 · 몰아넣기 막기 + 공격 타입 표시 (2026-12-14)
--   같은 패시브를 여러 편린에 넣어도 가장 센 것 1개만 적용 (자기 강화: 학생당 1개 / 칸 조건·스쿼드 강화: 스쿼드마다 1개)
--   칸으로 옆을 돕는 효과와 반 전체 효과는 그대로. 편성 화면이 겹침을 표시할 수 있도록 도감에 수치·규칙을 함께 보냄.
-- ============================================================================

BEGIN;

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5, captured_at)
SELECT 'RAID_PASSIVE_V1_OVERLAP_20261214:before', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid)), now()
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('raid_passive_v1_profile','get_raid_passive_catalog');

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
  s_all AS (
    SELECT m.*, cp.slot_no pslot, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params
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
          WHEN x.code IN ('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4') THEN 'U#' || x.code
          WHEN x.code IN ('M1','M2','M6','S4','B2','B6') THEN 'Q#' || x.code || '#' || x.squad
          ELSE 'K#' || x.squad || '#' || x.slot || '#' || x.pslot END
        ORDER BY (CASE WHEN x.code = 'M6' THEN x.slot = 5
                       WHEN x.code = 'S4' THEN x.r = 1
                       WHEN x.code = 'M2' THEN EXISTS (
                         SELECT 1 FROM (VALUES (-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)) d(dr, dc)
                          WHERE x.r + d.dr BETWEEN 1 AND 3 AND x.c + d.dc BETWEEN 1 AND 3
                            AND NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = x.squad AND o.r = x.r + d.dr AND o.c = x.c + d.dc))
                       ELSE true END) DESC,
                 x.v DESC, x.p DESC, x.squad, x.slot) AS rn
      FROM s_all x) y
    WHERE y.rn = 1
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

-- 편성 화면용: 패시브 수치(value)와 겹침 규칙을 도감에 함께 보냄
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.get_raid_passive_catalog()'::regprocedure);
  a text[] := ARRAY[
    E'             ''attack_type'', p.attack_type) ORDER BY p.slot_no) AS passives',
    E'    ''characters'', v_chars);'
  ];
  b text[] := ARRAY[
    E'             ''attack_type'', p.attack_type, ''value'', p.value) ORDER BY p.slot_no) AS passives /*PASSIVE_V1:overlap*/',
    E'    ''characters'', v_chars,\n    ''overlap_rules'', jsonb_build_object(\n      ''student'', jsonb_build_array(''S1'',''S2'',''S3'',''S5'',''S6'',''B7'',''M3'',''M4'',''M5'',''M7'',''G4''),\n      ''squad'', jsonb_build_array(''M1'',''M2'',''M6'',''S4'',''B2'',''B6'')));'
  ];
  i int;
BEGIN
  IF position('/*PASSIVE_V1:overlap*/' in v_def) > 0 THEN RETURN; END IF;
  FOR i IN 1 .. array_length(a, 1) LOOP
    IF (length(v_def) - length(replace(v_def, a[i], ''))) / length(a[i]) <> 1 THEN
      RAISE EXCEPTION 'catalog anchor % mismatch', i;
    END IF;
    v_def := replace(v_def, a[i], b[i]);
  END LOOP;
  EXECUTE v_def;
END $$;

COMMIT;
