-- =====================================================================
-- RAID PASSIVE 리뉴얼 2차 (2026-12-22) — ※ 이미 Supabase에 적용됨. 다시 실행하지 마세요. ※
--  마이그레이션 이름: raid_passive_v1_bond_squad_noautofill_20261222
--   · 결속(스쿼드 전체) 방식: params.scope = 'SQUAD' 이면 그 스쿼드 전체 공명력 기준으로 계산
--     (결속의 그로기 사냥꾼/광폭화 돌파/약점 저격/쌓이는 힘/선봉/날 세우기)
--   · 그림자 일격(리리안): 상하좌우가 비면 가장 센 동료 공명력의 50%
--   · 치명 일격 40% → 60% (도운)
--   · 스쿼드 빈 칸 자동 채우기 끔 (raid_squad_v1_compute: rules.auto_fill = true 일 때만 채움)
--  다시 실행하면 '원문을 정확히 1번 찾지 못했습니다' 오류로 스스로 멈춥니다.
-- =====================================================================
DO $mig$
DECLARE v_def text; v_cnt int;
BEGIN
  SELECT pg_get_functiondef('public.raid_passive_v1_profile(jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o1$    SELECT m.*, cp.slot_no pslot, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params$o1$, ''))) / length($o1$    SELECT m.*, cp.slot_no pslot, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params$o1$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 1번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o1$    SELECT m.*, cp.slot_no pslot, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params$o1$, $n1$    SELECT m.*, cp.slot_no pslot, cp.skill_code code, cp.passive_kind kind, cp.series, COALESCE(cp.value, 0) v, COALESCE(cp.params, '{}'::jsonb) params,
           CASE WHEN cp.params->>'scope' = 'SQUAD' THEN (SELECT sum(o.p) FROM m o WHERE o.squad = m.squad) ELSE m.p END pb /*PASSIVE_V1:bond_20261222*/$n1$);
  v_cnt := (length(v_def) - length(replace(v_def, $o2$          WHEN x.code IN ('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4') THEN 'U#' || x.code$o2$, ''))) / length($o2$          WHEN x.code IN ('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4') THEN 'U#' || x.code$o2$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 2번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o2$          WHEN x.code IN ('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4') THEN 'U#' || x.code$o2$, $n2$          WHEN x.code IN ('S1','S2','S3','S5','S6','B7','M3','M4','M5','M7','G4') THEN 'U#' || x.code || COALESCE('#' || (x.params->>'scope'), '') || COALESCE('#' || (x.params->>'effect'), '') /*PASSIVE_V1:bond_20261222*/$n2$);
  v_cnt := (length(v_def) - length(replace(v_def, $o3$          WHEN x.code IN ('M1','M2','M6','S4','B2','B6') THEN 'Q#' || x.code || '#' || x.squad$o3$, ''))) / length($o3$          WHEN x.code IN ('M1','M2','M6','S4','B2','B6') THEN 'Q#' || x.code || '#' || x.squad$o3$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 3번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o3$          WHEN x.code IN ('M1','M2','M6','S4','B2','B6') THEN 'Q#' || x.code || '#' || x.squad$o3$, $n3$          WHEN x.code IN ('M1','M2','M6','S4','B2','B6') THEN 'Q#' || x.code || COALESCE('#' || (x.params->>'scope'), '') || COALESCE('#' || (x.params->>'effect'), '') || '#' || x.squad$n3$);
  v_cnt := (length(v_def) - length(replace(v_def, $o4$      WHEN s.code = 'M2' THEN s.p * s.v * ($o4$, ''))) / length($o4$      WHEN s.code = 'M2' THEN s.p * s.v * ($o4$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 4번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o4$      WHEN s.code = 'M2' THEN s.p * s.v * ($o4$, $n4$      WHEN s.params->>'effect' = 'SHADOW_STRIKE' THEN /*PASSIVE_V1:bond_20261222*/
        CASE WHEN NOT EXISTS (SELECT 1 FROM m o WHERE o.squad = s.squad AND abs(o.r - s.r) + abs(o.c - s.c) = 1)
             THEN COALESCE((s.params->>'borrow')::numeric, 0.5) * COALESCE((SELECT max(o.p) FROM m o WHERE o.squad = s.squad AND o.slot <> s.slot), 0)
             ELSE 0 END
      WHEN s.code = 'M2' THEN s.p * s.v * ($n4$);
  v_cnt := (length(v_def) - length(replace(v_def, $o5$      WHEN s.code = 'S3' THEN s.p * s.v$o5$, ''))) / length($o5$      WHEN s.code = 'S3' THEN s.p * s.v$o5$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 5번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o5$      WHEN s.code = 'S3' THEN s.p * s.v$o5$, $n5$      WHEN s.code = 'S3' THEN s.pb * s.v$n5$);
  v_cnt := (length(v_def) - length(replace(v_def, $o6$sum(p * v) FROM s WHERE code = 'M3'$o6$, ''))) / length($o6$sum(p * v) FROM s WHERE code = 'M3'$o6$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 6번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o6$sum(p * v) FROM s WHERE code = 'M3'$o6$, $n6$sum(pb * v) FROM s WHERE code = 'M3'$n6$);
  v_cnt := (length(v_def) - length(replace(v_def, $o7$sum(p * v) FROM s WHERE code = 'M4'$o7$, ''))) / length($o7$sum(p * v) FROM s WHERE code = 'M4'$o7$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 7번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o7$sum(p * v) FROM s WHERE code = 'M4'$o7$, $n7$sum(pb * v) FROM s WHERE code = 'M4'$n7$);
  v_cnt := (length(v_def) - length(replace(v_def, $o8$sum(p * v) FROM s WHERE code = 'M7'$o8$, ''))) / length($o8$sum(p * v) FROM s WHERE code = 'M7'$o8$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 8번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o8$sum(p * v) FROM s WHERE code = 'M7'$o8$, $n8$sum(pb * v) FROM s WHERE code = 'M7'$n8$);
  v_cnt := (length(v_def) - length(replace(v_def, $o9$sum(p * v) FROM s WHERE code = 'M5'$o9$, ''))) / length($o9$sum(p * v) FROM s WHERE code = 'M5'$o9$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 9번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o9$sum(p * v) FROM s WHERE code = 'M5'$o9$, $n9$sum(pb * v) FROM s WHERE code = 'M5'$n9$);
  v_cnt := (length(v_def) - length(replace(v_def, $o10$sum(p * v) FROM s WHERE code = 'S5'$o10$, ''))) / length($o10$sum(p * v) FROM s WHERE code = 'S5'$o10$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 10번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o10$sum(p * v) FROM s WHERE code = 'S5'$o10$, $n10$sum(pb * v) FROM s WHERE code = 'S5'$n10$);
  v_cnt := (length(v_def) - length(replace(v_def, $o11$sum(p * v) FROM s WHERE code = 'S4' AND r = 1$o11$, ''))) / length($o11$sum(p * v) FROM s WHERE code = 'S4' AND r = 1$o11$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 11번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o11$sum(p * v) FROM s WHERE code = 'S4' AND r = 1$o11$, $n11$sum(pb * v) FROM s WHERE code = 'S4' AND r = 1$n11$);
  v_cnt := (length(v_def) - length(replace(v_def, $o12$COALESCE((SELECT count(*) * 300 FROM s WHERE code = 'S3'), 0)$o12$, ''))) / length($o12$COALESCE((SELECT count(*) * 300 FROM s WHERE code = 'S3'), 0)$o12$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 12번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o12$COALESCE((SELECT count(*) * 300 FROM s WHERE code = 'S3'), 0)$o12$, $n12$COALESCE((SELECT sum(COALESCE((params->>'crit_bp')::int, 300)) FROM s WHERE code = 'S3'), 0)$n12$);
  EXECUTE v_def;
  SELECT pg_get_functiondef('public.raid_squad_v1_compute(integer, text, jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o13$    foreach v_slot in array v_fill_order loop
      exit when v_count >= 5;$o13$, ''))) / length($o13$    foreach v_slot in array v_fill_order loop
      exit when v_count >= 5;$o13$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_squad_v1_compute 수정 13번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o13$    foreach v_slot in array v_fill_order loop
      exit when v_count >= 5;$o13$, $n13$    /*SQUAD_NO_AUTOFILL_20261222: 빈 칸 자동 채우기 끔 — rules.auto_fill = true 일 때만 채움*/
    if coalesce((v_rules->>'auto_fill')::boolean, false) then
    foreach v_slot in array v_fill_order loop
      exit when v_count >= 5;$n13$);
  v_cnt := (length(v_def) - length(replace(v_def, $o14$    end loop;

    /*PASSIVE_V1:elysia_charm_adv_20261216*/$o14$, ''))) / length($o14$    end loop;

    /*PASSIVE_V1:elysia_charm_adv_20261216*/$o14$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_squad_v1_compute 수정 14번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o14$    end loop;

    /*PASSIVE_V1:elysia_charm_adv_20261216*/$o14$, $n14$    end loop;
    end if; /*SQUAD_NO_AUTOFILL_20261222*/

    /*PASSIVE_V1:elysia_charm_adv_20261216*/$n14$);
  EXECUTE v_def;
END
$mig$;
UPDATE public.character_raid_passives SET skill_name = $n$결속의 그로기 사냥꾼$n$, display_name = $n$초급 결속의 그로기 사냥꾼$n$,
  value = 0.3, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$보스가 그로기(무력화) 상태일 때 같은 스쿼드 편린 모두의 공명력이 30% 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 그로기 중에만", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 31 AND slot_no = 1 AND skill_code = 'M4';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 광폭화 돌파$n$, display_name = $n$초급 결속의 광폭화 돌파$n$,
  value = 0.25, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$보스가 광폭화 상태일 때 같은 스쿼드 편린 모두의 공명력이 25% 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 광폭화 중에만", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 18 AND slot_no = 1 AND skill_code = 'M7';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 광폭화 돌파$n$, display_name = $n$중급 결속의 광폭화 돌파$n$,
  value = 0.2875, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$보스가 광폭화 상태일 때 같은 스쿼드 편린 모두의 공명력이 28.75% 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 광폭화 중에만", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 34 AND slot_no = 1 AND skill_code = 'M7';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 약점 저격$n$, display_name = $n$초급 결속의 약점 저격$n$,
  value = 0.2, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$보스의 약점 부위를 공격할 때 같은 스쿼드 편린 모두의 공명력이 20% 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 약점 부위를 칠 때", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 8 AND slot_no = 1 AND skill_code = 'S5';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 약점 저격$n$, display_name = $n$중급 결속의 약점 저격$n$,
  value = 0.23, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$보스의 약점 부위를 공격할 때 같은 스쿼드 편린 모두의 공명력이 23% 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 약점 부위를 칠 때", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 28 AND slot_no = 1 AND skill_code = 'S5';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 쌓이는 힘$n$, display_name = $n$초급 결속의 쌓이는 힘$n$,
  value = 0.02, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$공격을 60회 할 때마다 힘이 1칸 쌓여, 같은 스쿼드 편린 모두의 공명력이 2%씩 증가합니다. (최대 10칸 20%, 레이드가 끝날 때까지 유지)$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 공격 60회마다 2%씩", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 17 AND slot_no = 1 AND skill_code = 'M5';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 선봉$n$, display_name = $n$중급 결속의 선봉$n$,
  value = 0.184, params = $j${"scope": "SQUAD"}$j$::jsonb, description = $d$라그나가 앞줄(1·2·3번 칸)에 있으면, 전투 시작 후 같은 스쿼드 편린 모두의 공명력이 조금씩 올라 60초에 18.4% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "앞줄에 있을 때 · 같은 스쿼드 전체", "star": 2, "anchor": "FRONT", "green": [1, 3, 4, 5, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 35 AND slot_no = 1 AND skill_code = 'S4';
UPDATE public.character_raid_passives SET skill_name = $n$결속의 날 세우기$n$, display_name = $n$초급 결속의 날 세우기$n$,
  value = 0.04, params = $j${"scope": "SQUAD", "crit_bp": 500}$j$::jsonb, description = $d$같은 스쿼드 편린 모두의 공명력이 4% 증가하고, 내 모든 공격의 치명타 확률이 5% 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "note": "같은 스쿼드 전체", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, updated_at = now()
 WHERE character_id = 38 AND slot_no = 1 AND skill_code = 'S3';
UPDATE public.character_raid_passives SET skill_name = $n$그림자 일격$n$, display_name = $n$초급 그림자 일격$n$,
  value = 0.5, params = $j${"effect": "SHADOW_STRIKE", "borrow": 0.5}$j$::jsonb, description = $d$리리안의 바로 위·아래·왼쪽·오른쪽 칸이 모두 비어 있으면, 같은 스쿼드에서 공명력이 가장 높은 편린의 50%만큼 리리안의 공명력이 증가합니다.$d$,
  range_spec = $j${"kind": "GRID", "star": 5, "note": "상하좌우가 비어 있을 때 · 가장 센 동료의 힘을 50% 빌려요"}$j$::jsonb, updated_at = now()
 WHERE character_id = 6 AND slot_no = 1 AND skill_code = 'M2';
UPDATE public.raid_passive_skills SET base_value = 0.60 WHERE code = 'S6';
UPDATE public.character_raid_passives SET value = 0.6,
  description = $d$내 공격이 치명타로 터질 때 피해가 60% 더 커집니다.$d$, updated_at = now()
 WHERE character_id = 33 AND slot_no = 1 AND skill_code = 'S6';
