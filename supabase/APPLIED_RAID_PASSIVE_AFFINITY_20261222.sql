-- =====================================================================
-- RAID PASSIVE 리뉴얼 3차 (2026-12-22) — ※ 이미 Supabase에 적용됨. 다시 실행하지 마세요. ※
--  마이그레이션 이름: raid_passive_v1_buff_affinity_20261222
--   · 버퍼 '인연 보너스': 버프를 받는 편린이 주는 편린과
--       같은 주 속성이면 ×1.3, 같은 콜렉션(그 반 기준)이면 ×1.3, 둘 다면 ×1.69 (자기 자신은 ×1)
--     적용 스킬: B1 응원가(시리즈 포함) · B2 전장의 북소리 · B3 공명 · B4 집중 포화 · B5 전열 지휘 · B6 차오르는 노래
--   · 노래·북소리가 한 스쿼드에 겹치면 '적힌 %'가 아니라 '이 스쿼드에서 실제로 올려 주는 양'이 큰 쪽을 고름
--   · 배율은 레이드 규칙(rules.affinity_element / rules.affinity_collection)으로 바꿀 수 있음 (기본 1.3)
--   · raid_squad_v1_compute / student_raid_scarecrow_profile 결과에 classroom_id 추가 (콜렉션 판정용)
-- =====================================================================
DO $mig$
DECLARE v_def text; v_cnt int;
BEGIN
  SELECT pg_get_functiondef('public.raid_passive_v1_profile(jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o1$    LEFT JOIN public.character_element_profiles ep ON ep.character_id = (mem->>'character_id')::bigint
  ),
  s_all AS ($o1$, ''))) / length($o1$    LEFT JOIN public.character_element_profiles ep ON ep.character_id = (mem->>'character_id')::bigint
  ),
  s_all AS ($o1$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 1번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o1$    LEFT JOIN public.character_element_profiles ep ON ep.character_id = (mem->>'character_id')::bigint
  ),
  s_all AS ($o1$, $n1$    LEFT JOIN public.character_element_profiles ep ON ep.character_id = (mem->>'character_id')::bigint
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
  s_all AS ($n1$);
  v_cnt := (length(v_def) - length(replace(v_def, $o2$                 (CASE WHEN x.code = 'S2' THEN x.v * 25 / GREATEST(1, COALESCE(NULLIF(x.params->>'every','')::numeric, 25)) ELSE x.v END) DESC,$o2$, ''))) / length($o2$                 (CASE WHEN x.code = 'S2' THEN x.v * 25 / GREATEST(1, COALESCE(NULLIF(x.params->>'every','')::numeric, 25)) ELSE x.v END) DESC,$o2$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 2번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o2$                 (CASE WHEN x.code = 'S2' THEN x.v * 25 / GREATEST(1, COALESCE(NULLIF(x.params->>'every','')::numeric, 25)) ELSE x.v END) DESC,$o2$, $n2$                 (CASE WHEN x.code = 'S2' THEN x.v * 25 / GREATEST(1, COALESCE(NULLIF(x.params->>'every','')::numeric, 25))
                       WHEN x.code IN ('B2','B6') THEN x.v * COALESCE((SELECT sum(t.p * bm.mult) FROM m t JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE t.squad = x.squad), 0) /*PASSIVE_V1:affinity_20261222*/
                       ELSE x.v END) DESC,$n2$);
  v_cnt := (length(v_def) - length(replace(v_def, $o3$    SELECT t.squad, t.slot, t.p, s.v b
    FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot$o3$, ''))) / length($o3$    SELECT t.squad, t.slot, t.p, s.v b
    FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot$o3$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 3번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o3$    SELECT t.squad, t.slot, t.p, s.v b
    FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot$o3$, $n3$    SELECT t.squad, t.slot, t.p, s.v * COALESCE((SELECT bm.mult FROM bm WHERE bm.squad = s.squad AND bm.gslot = s.slot AND bm.tslot = t.slot), 1) b /*PASSIVE_V1:affinity_20261222*/
    FROM s JOIN m t ON t.squad = s.squad AND t.slot <> s.slot$n3$);
  v_cnt := (length(v_def) - length(replace(v_def, $o4$    SELECT t.squad, t.slot, t.p, s.v
    FROM s JOIN m t ON t.squad = s.squad AND t.pe = s.params->>'element'$o4$, ''))) / length($o4$    SELECT t.squad, t.slot, t.p, s.v
    FROM s JOIN m t ON t.squad = s.squad AND t.pe = s.params->>'element'$o4$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 4번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o4$    SELECT t.squad, t.slot, t.p, s.v
    FROM s JOIN m t ON t.squad = s.squad AND t.pe = s.params->>'element'$o4$, $n4$    SELECT t.squad, t.slot, t.p, s.v * COALESCE((SELECT bm.mult FROM bm WHERE bm.squad = s.squad AND bm.gslot = s.slot AND bm.tslot = t.slot), 1) /*PASSIVE_V1:affinity_20261222*/
    FROM s JOIN m t ON t.squad = s.squad AND t.pe = s.params->>'element'$n4$);
  v_cnt := (length(v_def) - length(replace(v_def, $o5$    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B2'), 0) AS drum,$o5$, ''))) / length($o5$    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B2'), 0) AS drum,$o5$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 5번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o5$    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B2'), 0) AS drum,$o5$, $n5$    COALESCE((SELECT sum(x.v * t.p * bm.mult) FROM s x JOIN m t ON t.squad = x.squad
               JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE x.code = 'B2'), 0) AS drum, /*PASSIVE_V1:affinity_20261222*/$n5$);
  v_cnt := (length(v_def) - length(replace(v_def, $o6$      + COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS ramp60,$o6$, ''))) / length($o6$      + COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS ramp60,$o6$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 6번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o6$      + COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS ramp60,$o6$, $n6$      + COALESCE((SELECT sum(x.v * t.p * bm.mult) FROM s x JOIN m t ON t.squad = x.squad
                   JOIN bm ON bm.squad = x.squad AND bm.gslot = x.slot AND bm.tslot = t.slot WHERE x.code = 'B6'), 0) AS ramp60, /*PASSIVE_V1:affinity_20261222*/$n6$);
  EXECUTE v_def;
  SELECT pg_get_functiondef('public.raid_squad_v1_compute(integer, text, jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o7$    'version', 'SQUAD_V1',$o7$, ''))) / length($o7$    'version', 'SQUAD_V1',$o7$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_squad_v1_compute 수정 7번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o7$    'version', 'SQUAD_V1',$o7$, $n7$    'version', 'SQUAD_V1',
    'classroom_id', (select st.classroom_id from public.students st where st.id = p_student_id), /*PASSIVE_V1:affinity_20261222*/$n7$);
  EXECUTE v_def;
  SELECT pg_get_functiondef('public.student_raid_scarecrow_profile(jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o8$    'rules', COALESCE(p_effect->'rules', '{}'::jsonb));$o8$, ''))) / length($o8$    'rules', COALESCE(p_effect->'rules', '{}'::jsonb));$o8$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'student_raid_scarecrow_profile 수정 8번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o8$    'rules', COALESCE(p_effect->'rules', '{}'::jsonb));$o8$, $n8$    'rules', COALESCE(p_effect->'rules', '{}'::jsonb),
    'classroom_id', v_me.classroom_id); /*PASSIVE_V1:affinity_20261222*/$n8$);
  EXECUTE v_def;
END
$mig$;
UPDATE public.character_raid_passives
   SET description = description || $d$ (인연 보너스: 같은 주 속성 ×1.3 · 같은 콜렉션 ×1.3 · 둘 다 ×1.69)$d$, updated_at = now()
 WHERE skill_code IN ('B1','B2','B3','B4','B5','B6') AND description NOT LIKE '%인연 보너스%';
