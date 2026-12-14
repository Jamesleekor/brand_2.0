-- ============================================================================
-- B.R.A.N.D 2.0 — 우리 반 별자리 (반 전체 효과 현황) (2026-12-14)
--   반 전체(🌐) 효과는 전투가 시작될 때 반에서 가장 센 것 하나만 켜진다.
--   학생이 편성하면서 "반에 이미 더 센 효과가 있는지"를 볼 수 있도록,
--   반 친구들의 지금 저장된 편성(빈칸 자동 채움 포함)에서 반 전체 효과를 모아 보여 준다.
--   · 나 자신은 빼고 돌려준다(내 편성은 화면에서 저장 전 상태로 바로 비교).
--   · 테스트 계정은 빠진다.
-- ============================================================================

BEGIN;

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5, captured_at)
SELECT 'RAID_CLASS_PASSIVE_BOARD_20261214:before', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid)), now()
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('get_raid_passive_catalog');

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
    -- 서버 전투 계산(raid_passive_v1_profile)의 반 전체 목록과 같은 기준
    SELECT CASE
             WHEN cp.skill_code = 'D2' THEN 'D2:' || (cp.params->>'element')
             WHEN cp.params->>'effect' = 'LUCIFERA_WINGS' THEN 'WINGS'
             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 'CHARM'
             ELSE cp.skill_code END AS key,
           CASE
             WHEN cp.skill_code = 'D2' THEN COALESCE(cp.series, '') || ' 낙인'
             WHEN cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM') THEN cp.skill_name
             ELSE cp.skill_name END AS label,
           CASE WHEN cp.passive_kind = 'UNIQUE' THEN 'UNIQUE' ELSE cp.role END AS role,
           CASE
             WHEN cp.params->>'effect' = 'LUCIFERA_WINGS' THEN 0.05
             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 0.20
             ELSE COALESCE(cp.value, 0) END AS value,
           cp.character_id
      FROM public.character_raid_passives cp
     WHERE cp.skill_code IN ('D1','D2','D3','D4','D5','G1','G2','G3','G5','G6')
        OR cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM')
  ),
  keys AS (
    -- 지금 출시된 편린에 있는 반 전체 효과 종류 (아무도 안 가진 '빈 별자리'도 보여 주려고)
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
REVOKE ALL ON FUNCTION public.student_get_class_passive_board() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_get_class_passive_board() TO authenticated;

-- 편성 화면용: 패시브의 속성(element)과 고유 효과 이름(effect)도 도감에 함께 보냄
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.get_raid_passive_catalog()'::regprocedure);
  v_old text := E'''value'', p.value) ORDER BY p.slot_no) AS passives /*PASSIVE_V1:overlap*/';
  v_new text := E'''value'', p.value, ''element'', p.params->>''element'', ''effect'', p.params->>''effect'') ORDER BY p.slot_no) AS passives /*PASSIVE_V1:overlap*/ /*PASSIVE_V1:class_board*/';
BEGIN
  IF position('/*PASSIVE_V1:class_board*/' in v_def) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'catalog anchor mismatch';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;

COMMIT;
