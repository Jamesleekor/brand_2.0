-- =====================================================================
-- RAID PASSIVE 리뉴얼 1차 (2026-12-22) — ※ 이미 Supabase에 적용됨. 다시 실행하지 마세요. ※
--  Claude가 Supabase 마이그레이션으로 직접 적용한 내용의 기록용 사본입니다.
--   1) raid_passive_v1_buff_cap_600        : 한 편린이 받는 버프 상한 60% → 600%
--   2) raid_passive_v1_grow_signatures_20261222
--      · 선봉 → 선봉의 기세, 각성의 노래 → 차오르는 노래 (0→60초 차오르고 유지)
--      · 시안·피피 연격: 공격 10회마다 1회 피해의 2배
--      · 초고가 8종 시그니처(2번 칸 고유 패시브) 추가
--      · 바뀐 함수: raid_passive_v1_profile / raid_passive_v1_batch / submit_raid_tap_batch(연격 주기 한 줄)
--  다시 실행하면 '원문을 정확히 1번 찾지 못했습니다' 오류로 스스로 멈춥니다.
-- =====================================================================

-- 1) 버프 상한 60% → 600%
DO $mig$
DECLARE
  v_def text;
  v_old text := 'LEAST(0.60, sum(b)) b';
  v_new text := 'LEAST(6.00, sum(b)) b /*PASSIVE_V1:buff_cap_600_20261221*/';
  v_cnt int;
BEGIN
  SELECT pg_get_functiondef('public.raid_passive_v1_profile(jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION '버프 상한 줄을 정확히 1개 찾지 못했습니다 (찾은 개수: %)', v_cnt;
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$mig$;

-- 2) 성장형 패시브 + 시그니처
DO $mig$
DECLARE v_def text; v_cnt int;
BEGIN
  SELECT pg_get_functiondef('public.raid_passive_v1_profile(jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o1$                 x.v DESC, x.p DESC, x.squad, x.slot) AS rn$o1$, ''))) / length($o1$                 x.v DESC, x.p DESC, x.squad, x.slot) AS rn$o1$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 1번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o1$                 x.v DESC, x.p DESC, x.squad, x.slot) AS rn$o1$, $n1$                 (CASE WHEN x.code = 'S2' THEN x.v * 25 / GREATEST(1, COALESCE(NULLIF(x.params->>'every','')::numeric, 25)) ELSE x.v END) DESC, /*PASSIVE_V1:grow_20261222*/
                 x.p DESC, x.squad, x.slot) AS rn$n1$);
  v_cnt := (length(v_def) - length(replace(v_def, $o2$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M5'), 0)                        AS stack,$o2$, ''))) / length($o2$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M5'), 0)                        AS stack,$o2$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 2번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o2$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M5'), 0)                        AS stack,$o2$, $n2$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'M5'), 0)
      + COALESCE((SELECT sum(COALESCE((x.params->>'per_stack')::numeric, 0.02) * q.p) FROM s x JOIN sqp q ON q.squad = x.squad
                   WHERE x.params->>'effect' = 'SIG_STREAM'), 0)                   AS stack, /*PASSIVE_V1:grow_20261222*/$n2$);
  v_cnt := (length(v_def) - length(replace(v_def, $o3$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S4' AND r = 1), 0)              AS front30,$o3$, ''))) / length($o3$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S4' AND r = 1), 0)              AS front30,$o3$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 3번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o3$    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S4' AND r = 1), 0)              AS front30,$o3$, $n3$    0::numeric                                                                       AS front30, /*PASSIVE_V1:grow_20261222*/ -- 선봉은 ramp60으로 옮김$n3$);
  v_cnt := (length(v_def) - length(replace(v_def, $o4$    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS early30,$o4$, ''))) / length($o4$    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS early30,$o4$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 4번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o4$    COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS early30,$o4$, $n4$    0::numeric                                                                       AS early30, /*PASSIVE_V1:grow_20261222*/ -- 각성의 노래는 ramp60으로 옮김
    COALESCE((SELECT sum(p * v) FROM s WHERE code = 'S4' AND r = 1), 0)
      + COALESCE((SELECT sum(x.v * q.p) FROM s x JOIN sqp q ON q.squad = x.squad WHERE x.code = 'B6'), 0) AS ramp60,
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
    COALESCE((SELECT min(GREATEST(1, COALESCE(NULLIF(params->>'every','')::int, 25))) FROM s WHERE code = 'S2'), 25) AS combo_every,$n4$);
  v_cnt := (length(v_def) - length(replace(v_def, $o5$    'early30', round(v_r.early30 * v_k, 2),$o5$, ''))) / length($o5$    'early30', round(v_r.early30 * v_k, 2),$o5$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_profile 수정 5번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o5$    'early30', round(v_r.early30 * v_k, 2),$o5$, $n5$    'early30', round(v_r.early30 * v_k, 2),
    'ramp60', round(v_r.ramp60 * v_k, 2), /*PASSIVE_V1:grow_20261222*/
    'grow', v_r.grow,
    'combo_every', v_r.combo_every,$n5$);
  EXECUTE v_def;
  SELECT pg_get_functiondef('public.raid_passive_v1_batch(jsonb, jsonb, numeric, numeric, boolean, boolean, numeric)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o6$  v_e record;$o6$, ''))) / length($o6$  v_e record;$o6$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_batch 수정 6번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o6$  v_e record;$o6$, $n6$  v_e record;
  v_g record; /*PASSIVE_V1:grow_20261222*/
  v_crit_extra integer := 0;$n6$);
  v_cnt := (length(v_def) - length(replace(v_def, $o7$  IF t < 30 THEN v_add := v_add + COALESCE((p_pv->>'front30')::numeric, 0) + COALESCE((p_pv->>'early30')::numeric, 0); END IF;$o7$, ''))) / length($o7$  IF t < 30 THEN v_add := v_add + COALESCE((p_pv->>'front30')::numeric, 0) + COALESCE((p_pv->>'early30')::numeric, 0); END IF;$o7$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_batch 수정 7번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o7$  IF t < 30 THEN v_add := v_add + COALESCE((p_pv->>'front30')::numeric, 0) + COALESCE((p_pv->>'early30')::numeric, 0); END IF;$o7$, $n7$  IF t < 30 THEN v_add := v_add + COALESCE((p_pv->>'front30')::numeric, 0) + COALESCE((p_pv->>'early30')::numeric, 0); END IF;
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
  END LOOP;$n7$);
  v_cnt := (length(v_def) - length(replace(v_def, $o8$    'combo', COALESCE((p_pv->>'combo')::numeric, 0), 'crit_bp', COALESCE((p_pv->>'crit_bp')::integer, 0),$o8$, ''))) / length($o8$    'combo', COALESCE((p_pv->>'combo')::numeric, 0), 'crit_bp', COALESCE((p_pv->>'crit_bp')::integer, 0),$o8$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'raid_passive_v1_batch 수정 8번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o8$    'combo', COALESCE((p_pv->>'combo')::numeric, 0), 'crit_bp', COALESCE((p_pv->>'crit_bp')::integer, 0),$o8$, $n8$    'combo', COALESCE((p_pv->>'combo')::numeric, 0), 'combo_every', GREATEST(1, COALESCE((p_pv->>'combo_every')::integer, 25)), /*PASSIVE_V1:grow_20261222*/
    'crit_bp', COALESCE((p_pv->>'crit_bp')::integer, 0) + v_crit_extra,$n8$);
  EXECUTE v_def;
  SELECT pg_get_functiondef('public.submit_raid_tap_batch(bigint, uuid, jsonb)'::regprocedure) INTO v_def;
  v_cnt := (length(v_def) - length(replace(v_def, $o9$v_pv_petals integer:=0;$o9$, ''))) / length($o9$v_pv_petals integer:=0;$o9$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'submit_raid_tap_batch 수정 9번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o9$v_pv_petals integer:=0;$o9$, $n9$v_pv_petals integer:=0; /*PASSIVE_V1:grow_20261222*/ v_pv_combo_every integer:=25;$n9$);
  v_cnt := (length(v_def) - length(replace(v_def, $o10$v_pv_combo:=(v_pvb->>'combo')::numeric;$o10$, ''))) / length($o10$v_pv_combo:=(v_pvb->>'combo')::numeric;$o10$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'submit_raid_tap_batch 수정 10번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o10$v_pv_combo:=(v_pvb->>'combo')::numeric;$o10$, $n10$v_pv_combo:=(v_pvb->>'combo')::numeric; v_pv_combo_every:=GREATEST(1,COALESCE((v_pvb->>'combo_every')::integer,25));$n10$);
  v_cnt := (length(v_def) - length(replace(v_def, $o11$v_pv_tapno%25=0$o11$, ''))) / length($o11$v_pv_tapno%25=0$o11$);
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'submit_raid_tap_batch 수정 11번: 원문을 정확히 1번 찾지 못했습니다 (%)', v_cnt; END IF;
  v_def := replace(v_def, $o11$v_pv_tapno%25=0$o11$, $n11$v_pv_tapno%v_pv_combo_every=0$n11$);
  EXECUTE v_def;
END
$mig$;
UPDATE public.raid_passive_skills SET name = '선봉의 기세', base_value = 0.30,
  trigger_text = '앞줄(1·2·3번 칸)에 있을 때 · 0초부터 60초까지 차오르고 그 뒤 끝까지 유지', timing = '탭 계산 때'
 WHERE code = 'S4';
UPDATE public.raid_passive_skills SET name = '차오르는 노래', base_value = 0.08,
  trigger_text = '0초부터 60초까지 차오르고 그 뒤 끝까지 유지', timing = '탭 계산 때'
 WHERE code = 'B6';
UPDATE public.character_raid_passives SET skill_name = '선봉의 기세', display_name = '중급 선봉의 기세',
  value = 0.345, description = $d$라그나가 앞줄(1·2·3번 칸)에 있으면, 전투 시작 후 공명력이 조금씩 올라 60초에 34.5% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$, updated_at = now()
 WHERE character_id = 35 AND slot_no = 1 AND skill_code = 'S4';
UPDATE public.character_raid_passives SET skill_name = '선봉의 기세', display_name = '상급 선봉의 기세',
  value = 0.39, description = $d$제피르가 앞줄(1·2·3번 칸)에 있으면, 전투 시작 후 공명력이 조금씩 올라 60초에 39% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$, updated_at = now()
 WHERE character_id = 47 AND slot_no = 1 AND skill_code = 'S4';
UPDATE public.character_raid_passives SET skill_name = '선봉의 기세', display_name = '최상급 선봉의 기세',
  value = 0.45, description = $d$마르셀라가 앞줄(1·2·3번 칸)에 있으면, 전투 시작 후 공명력이 조금씩 올라 60초에 45% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$, updated_at = now()
 WHERE character_id = 78 AND slot_no = 1 AND skill_code = 'S4';
UPDATE public.character_raid_passives SET skill_name = '차오르는 노래', display_name = '중급 차오르는 노래',
  value = 0.092, description = $d$전투 시작 후 같은 스쿼드 편린 모두의 공명력이 조금씩 올라 60초에 9.2% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$, updated_at = now()
 WHERE character_id = 4 AND slot_no = 1 AND skill_code = 'B6';
UPDATE public.character_raid_passives SET skill_name = '차오르는 노래', display_name = '상급 차오르는 노래',
  value = 0.104, description = $d$전투 시작 후 같은 스쿼드 편린 모두의 공명력이 조금씩 올라 60초에 10.4% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$, updated_at = now()
 WHERE character_id = 68 AND slot_no = 1 AND skill_code = 'B6';
UPDATE public.character_raid_passives SET skill_name = '차오르는 노래', display_name = '최상급 차오르는 노래',
  value = 0.12, description = $d$전투 시작 후 같은 스쿼드 편린 모두의 공명력이 조금씩 올라 60초에 12% 증가하고, 그 뒤로는 끝까지 유지됩니다.$d$, updated_at = now()
 WHERE character_id = 88 AND slot_no = 1 AND skill_code = 'B6';
UPDATE public.character_raid_passives SET value = 2.0, params = '{"every": 10}'::jsonb,
  description = $d$공격을 10회 할 때마다, 내 공격 1회 피해의 2배만큼 추가 피해를 1번 줍니다.$d$, updated_at = now()
 WHERE character_id = 5 AND slot_no = 1 AND skill_code = 'S2';
UPDATE public.character_raid_passives SET value = 2.0, params = '{"every": 10}'::jsonb,
  description = $d$공격을 10회 할 때마다, 내 공격 1회 피해의 2배만큼 추가 피해를 1번 줍니다.$d$, updated_at = now()
 WHERE character_id = 7 AND slot_no = 1 AND skill_code = 'S2';
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (67, 2, 'UNIQUE', NULL, NULL, NULL, $n$전교 회의$n$, $n$전교 회의$n$, 'UNIQUE', $d$전투 시작 후 20초마다 같은 스쿼드 편린 모두의 공명력이 3%씩 증가합니다. (최대 24%, 160초부터 끝까지 유지)$d$,
  $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 20초마다 3%씩 차올라요", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_COUNCIL", "per_step": 0.03, "step_s": 20, "steps": 8}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (78, 2, 'UNIQUE', NULL, NULL, NULL, $n$변신 완료!$n$, $n$변신 완료!$n$, 'UNIQUE', $d$전투 시작 후 10초마다 마르셀라의 공명력이 10%씩 증가합니다. (최대 100%, 100초부터 끝까지 유지) 최대에 도달하면 변신 완료! — 그때부터 내 모든 공격의 치명타 확률이 10% 증가합니다.$d$,
  $j${"kind": "GRID", "star": 5, "note": "마르셀라 자신 · 10초마다 10%씩, 100초에 변신 완료"}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_TRANSFORM", "per_step": 0.1, "step_s": 10, "steps": 10, "max_crit_bp": 1000}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (60, 2, 'UNIQUE', NULL, NULL, NULL, $n$구독자 폭주$n$, $n$구독자 폭주$n$, 'UNIQUE', $d$공격을 60회 할 때마다 구독자가 몰려와, 같은 스쿼드 편린 모두의 공명력이 2%씩 증가합니다. (최대 10단계 20%, 레이드가 끝날 때까지 유지)$d$,
  $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 공격 60회마다 2%씩 쌓여요", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_STREAM", "per_stack": 0.02}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (55, 2, 'UNIQUE', NULL, NULL, NULL, $n$궁극의 파르페$n$, $n$궁극의 파르페$n$, 'UNIQUE', $d$전투 시작 후 15초마다, 같은 스쿼드에서 공명력이 가장 높은 편린 1명의 공명력이 6%씩 증가합니다. (최대 60%, 150초부터 끝까지 유지)$d$,
  $j${"kind": "GRID", "note": "같은 스쿼드에서 가장 센 편린 1명 · 15초마다 6%씩", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_PARFAIT", "per_step": 0.06, "step_s": 15, "steps": 10}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (65, 2, 'UNIQUE', NULL, NULL, NULL, $n$사라지지 않는 무대$n$, $n$사라지지 않는 무대$n$, 'UNIQUE', $d$공명 방벽이 10% 줄어들 때마다 같은 스쿼드 편린 모두의 공명력이 4%씩 증가합니다. (최대 32%, 방벽이 20% 아래일 때) 방벽이 회복되면 그만큼 다시 줄어듭니다.$d$,
  $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 방벽이 줄수록 강해져요", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_STAGE", "per_step": 0.04, "steps": 8}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (63, 2, 'UNIQUE', NULL, NULL, NULL, $n$복리의 마법$n$, $n$복리의 마법$n$, 'UNIQUE', $d$전투 시작 후 10초마다 오베론의 공명력이 지금보다 5%씩 불어납니다(복리). (최대 100%, 150초부터 끝까지 유지)$d$,
  $j${"kind": "GRID", "star": 5, "note": "오베론 자신 · 10초마다 복리 5%"}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_COMPOUND", "rate": 0.05, "step_s": 10, "cap": 1.0}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (79, 2, 'UNIQUE', NULL, NULL, NULL, $n$바람을 거스르는 마법$n$, $n$바람을 거스르는 마법$n$, 'UNIQUE', $d$보스 체력이 10% 줄어들 때마다 에스메랄다의 공명력이 12%씩 증가합니다. (최대 108%, 보스 체력이 10% 아래일 때)$d$,
  $j${"kind": "GRID", "star": 5, "note": "에스메랄다 자신 · 보스 체력이 줄수록 강해져요"}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_HEADWIND", "per_step": 0.12, "steps": 9}$j$::jsonb, 'PASSIVE_V1');
INSERT INTO public.character_raid_passives
  (character_id, slot_no, passive_kind, skill_code, tier, series, display_name, skill_name, role, description, range_spec, class_wide, value, unit, attack_type, params, version)
VALUES (77, 2, 'UNIQUE', NULL, NULL, NULL, $n$늦게 피는 기적$n$, $n$늦게 피는 기적$n$, 'UNIQUE', $d$전투 시작 후 90초가 지나면 같은 스쿼드 편린 모두의 공명력이 20% 증가합니다. (끝까지 유지) 같은 스쿼드에 '은퇴한 마법소녀 프시엘'이 있으면 60초로 앞당겨집니다.$d$,
  $j${"kind": "GRID", "note": "같은 스쿼드 전체 · 90초부터 (은퇴한 프시엘과 함께면 60초)", "star": 5, "green": [1, 2, 3, 4, 6, 7, 8, 9]}$j$::jsonb, false, NULL, NULL, NULL, $j${"effect": "SIG_MIRACLE", "squad_bonus": 0.2, "at_s": 90, "bond_cid": 49, "bond_at_s": 60}$j$::jsonb, 'PASSIVE_V1');
