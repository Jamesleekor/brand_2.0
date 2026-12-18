-- RAID_SCARECROW_V1_20261218 — 허수아비 시뮬레이터: 편성 중인(저장 전) 스쿼드의 패시브 계산 결과 + 내 치명타율
-- 기록·보상 없음. 레이드 엔진과 같은 raid_passive_v1_profile 을 그대로 씀.
CREATE OR REPLACE FUNCTION public.student_raid_scarecrow_profile(p_effect jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_me public.students%ROWTYPE;
  v_squads jsonb := '[]'::jsonb;
  v_sq jsonb;
  v_members jsonb;
  v_effect jsonb;
  v_shard_crit bigint := 0;
  v_collection_crit integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '로그인이 필요합니다.' USING ERRCODE = 'P0P01';
  END IF;
  SELECT * INTO v_me FROM public.students
   WHERE user_id = auth.uid() AND transferred_at IS NULL
   ORDER BY id LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION '학생 정보를 찾을 수 없어요.' USING ERRCODE = 'P0P02';
  END IF;
  IF p_effect IS NULL OR jsonb_typeof(p_effect->'squads') <> 'array' THEN
    RAISE EXCEPTION '편성 정보가 없어요.' USING ERRCODE = 'P0P03';
  END IF;

  -- 스쿼드 최대 3개 · 스쿼드당 최대 5명 · 칸 1~9 · 공명력은 0 이상으로만 받기
  FOR v_sq IN SELECT value FROM jsonb_array_elements(p_effect->'squads') WITH ORDINALITY AS a(value, n) WHERE n <= 3 LOOP
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'slot', (m->>'slot')::int,
             'character_id', (m->>'character_id')::bigint,
             'effective_power', GREATEST(0, LEAST(1000000, COALESCE((m->>'effective_power')::numeric, 0))))), '[]'::jsonb)
      INTO v_members
      FROM (SELECT value AS m FROM jsonb_array_elements(COALESCE(v_sq->'members', '[]'::jsonb)) WITH ORDINALITY AS b(value, k) WHERE k <= 5) x
     WHERE (m->>'slot')::int BETWEEN 1 AND 9 AND (m->>'character_id') IS NOT NULL;
    v_squads := v_squads || jsonb_build_array(jsonb_build_object('squad_no', COALESCE((v_sq->>'squad_no')::int, jsonb_array_length(v_squads) + 1), 'members', v_members));
  END LOOP;

  v_effect := jsonb_build_object(
    'squads', v_squads,
    'final_power', GREATEST(0, COALESCE((p_effect->>'final_power')::numeric, 0)),
    'squad_power', GREATEST(0, COALESCE((p_effect->>'squad_power')::numeric, 0)),
    'bench_bonus', GREATEST(0, LEAST(1, COALESCE((p_effect->>'bench_bonus')::numeric, 0))),
    'bench_count', GREATEST(0, COALESCE((p_effect->>'bench_count')::int, 0)),
    'rules', COALESCE(p_effect->'rules', '{}'::jsonb));

  SELECT COALESCE(sum(c.raid_crit_bonus_bp), 0)::bigint INTO v_shard_crit
    FROM public.student_characters sc
    JOIN public.characters c ON c.id = sc.character_id
   WHERE sc.student_id = v_me.id AND sc.is_owned = true AND c.is_active = true;
  v_collection_crit := round(public.collection_buff_value(v_me.id, 'RAID_CRIT_RATE_BONUS_PP') * 100)::integer;

  RETURN jsonb_build_object(
    'version', 'SCARECROW_V1',
    'profile', public.raid_passive_v1_profile(v_effect),
    'crit_bp', LEAST(10000, 500 + v_shard_crit + v_collection_crit),
    'crit_multiplier', 2.0);
END;
$function$;

REVOKE ALL ON FUNCTION public.student_raid_scarecrow_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_raid_scarecrow_profile(jsonb) TO authenticated;
