-- =====================================================================
-- RAID_HP_LOCK_V1 (2026-12-24)
-- 「세 머리를 함께 쓰러뜨리지 않으면 죽지 않는 보스」를 위한 체력 잠금.
--
-- 켜는 방법(레이드별): raids.metadata 에
--   "hp_lock_v1": {"enabled": true, "floor_ratio": 0.04, "regrow_heal_ratio": 0.03}
-- 잠금을 푸는 패턴: raid_patterns.config 에 "hp_lock_unlock": true
--   (같은 패턴을 여러 개 만들어 두면 실패할 때마다 다음 도전 기회가 된다)
--
-- 동작
--   1) 잠금이 걸린 동안 보스 체력은 floor_ratio(예: 4%) 밑으로 내려가지 않는다.
--      (일반 공격·패턴·주문 각인 성공 피해·패시브 피해 모두)
--   2) hp_lock_unlock 패턴이 성공하면 잠금이 풀리고, 그 패턴의 성공 보너스 피해로 토벌된다.
--   3) 실패하면 "머리가 다시 자란다": 보스 체력이 regrow_heal_ratio 만큼 회복되고,
--      그 패턴의 실행 기록을 지워 다시 floor 까지 깎으면 같은 패턴이 또 시작된다(무한 반복).
--      (실패 횟수는 raid_combat_states.metadata.hp_lock_fail_count 와 HP_LOCK_REGROW 이벤트에 남는다)
--   4) 분산 공격(SPLIT_TARGET) 패턴 config 에 "strict_balance": true 를 넣으면,
--      머리 사이 피해 차이가 max_difference_percent 를 넘는 순간 피해 감소가 아니라 즉시 실패한다.
--
-- hp_lock_v1 이 없는 레이드는 기존과 완전히 똑같이 동작한다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 도우미 함수
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.raid_hp_lock_config(p_metadata jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN COALESCE((p_metadata->'hp_lock_v1'->>'enabled')::boolean, false) THEN
      jsonb_build_object(
        'enabled', true,
        'floor_ratio', LEAST(0.5, GREATEST(0.001, COALESCE(NULLIF(p_metadata->'hp_lock_v1'->>'floor_ratio','')::numeric, 0.04))),
        'regrow_heal_ratio', LEAST(0.5, GREATEST(0, COALESCE(NULLIF(p_metadata->'hp_lock_v1'->>'regrow_heal_ratio','')::numeric, 0.03))))
    ELSE jsonb_build_object('enabled', false)
  END;
$function$;

-- 잠금이 걸려 있으면 보스가 버티는 최소 체력, 아니면 0
CREATE OR REPLACE FUNCTION public.raid_hp_lock_floor(p_raid_id bigint)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_max bigint; v_meta jsonb; v_cfg jsonb; v_unlocked text;
BEGIN
  SELECT r.max_hp, r.metadata INTO v_max, v_meta FROM public.raids r WHERE r.id = p_raid_id;
  IF NOT FOUND OR COALESCE(v_max, 0) <= 0 THEN RETURN 0; END IF;
  v_cfg := public.raid_hp_lock_config(v_meta);
  IF NOT (v_cfg->>'enabled')::boolean THEN RETURN 0; END IF;
  SELECT cs.metadata->>'hp_lock_unlocked_at' INTO v_unlocked FROM public.raid_combat_states cs WHERE cs.raid_id = p_raid_id;
  IF v_unlocked IS NOT NULL THEN RETURN 0; END IF;
  -- FLOOR 로 계산해야 체력 비율 트리거(현재 체력 <= 비율)가 정확히 이 지점에서 발동한다
  RETURN GREATEST(1::bigint, FLOOR(v_max::numeric * (v_cfg->>'floor_ratio')::numeric)::bigint);
END;
$function$;

-- 잠금 해제(잠금 해제 패턴 성공 시)
CREATE OR REPLACE FUNCTION public.raid_hp_lock_unlock(p_raid_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.raid_combat_states
     SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('hp_lock_unlocked_at', clock_timestamp()),
         updated_at = now()
   WHERE raid_id = p_raid_id AND (metadata->>'hp_lock_unlocked_at') IS NULL;
  IF FOUND THEN
    INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
    VALUES (p_raid_id, 'HP_LOCK_RELEASED', 0, jsonb_build_object('released_at', clock_timestamp()));
  END IF;
END;
$function$;

-- 잠금 해제 패턴이 시간 안에 실패했을 때: 머리가 다시 자란다(보스 체력 회복)
CREATE OR REPLACE FUNCTION public.raid_hp_lock_on_fail(p_raid_id bigint, p_pattern_id bigint)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_raid public.raids%ROWTYPE; v_cfg jsonb; v_is_lock boolean := false; v_heal bigint := 0; v_after bigint; v_fails integer := 0;
BEGIN
  SELECT COALESCE((p.config->>'hp_lock_unlock')::boolean, false) INTO v_is_lock FROM public.raid_patterns p WHERE p.id = p_pattern_id AND p.raid_id = p_raid_id;
  IF NOT COALESCE(v_is_lock, false) THEN RETURN 0; END IF;
  IF public.raid_hp_lock_floor(p_raid_id) <= 0 THEN RETURN 0; END IF;
  SELECT * INTO v_raid FROM public.raids WHERE id = p_raid_id FOR UPDATE;
  IF NOT FOUND OR v_raid.status <> 'ACTIVE' THEN RETURN 0; END IF;
  v_cfg := public.raid_hp_lock_config(v_raid.metadata);
  v_after := LEAST(v_raid.max_hp, v_raid.current_hp + ROUND(v_raid.max_hp::numeric * (v_cfg->>'regrow_heal_ratio')::numeric)::bigint);
  v_heal := GREATEST(0::bigint, v_after - v_raid.current_hp);
  IF v_heal > 0 THEN
    UPDATE public.raids SET current_hp = v_after, updated_at = now() WHERE id = p_raid_id;
  END IF;
  UPDATE public.raid_combat_states
     SET metadata = COALESCE(metadata, '{}'::jsonb)
                    || jsonb_build_object('hp_lock_fail_count', COALESCE(NULLIF(metadata->>'hp_lock_fail_count','')::integer, 0) + 1),
         updated_at = now()
   WHERE raid_id = p_raid_id
  RETURNING (metadata->>'hp_lock_fail_count')::integer INTO v_fails;
  INSERT INTO public.raid_combat_events(raid_id, event_type, amount, payload)
  VALUES (p_raid_id, 'HP_LOCK_REGROW', v_heal,
          jsonb_build_object('pattern_id', p_pattern_id, 'boss_hp_before', v_raid.current_hp, 'boss_hp_after', v_after, 'fail_count', v_fails));
  -- 한 패턴은 실행 기록이 하나만 있을 수 있으므로, 실패한 기록을 지워야 같은 패턴이 다시 발동한다
  DELETE FROM public.raid_pattern_runs WHERE raid_id = p_raid_id AND pattern_id = p_pattern_id AND status = 'FAILED';
  RETURN v_heal;
END;
$function$;

-- ---------------------------------------------------------------------
-- 2) 기존 함수에 잠금 연결 (문자열 위치를 정확히 1번씩 찾아 끼워 넣는다)
-- ---------------------------------------------------------------------
DO $patch$
DECLARE
  v_src text; v_new text;
BEGIN
  -- 2-1) submit_raid_tap_batch: 학생 공격
  v_src := pg_get_functiondef('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure);
  IF position('/*HP_LOCK_V1:' in v_src) > 0 THEN
    RAISE NOTICE 'submit_raid_tap_batch: 이미 적용됨, 건너뜀';
  ELSE
    IF (length(v_src) - length(replace(v_src, '/*SPECIAL_V1:vars*/', ''))) / length('/*SPECIAL_V1:vars*/') <> 1
       OR (length(v_src) - length(replace(v_src, '  /*SPECIAL_V1:setup*/', ''))) / length('  /*SPECIAL_V1:setup*/') <> 1
       OR (length(v_src) - length(replace(v_src, '    /*SPECIAL_V1:floor*/', ''))) / length('    /*SPECIAL_V1:floor*/') <> 1
       OR (length(v_src) - length(replace(v_src, 'THEN v_efficiency_multiplier:=v_unbalanced_efficiency; END IF;', '')))
          / length('THEN v_efficiency_multiplier:=v_unbalanced_efficiency; END IF;') <> 1
       OR (length(v_src) - length(replace(v_src, '  UPDATE public.raids SET current_hp=v_hp_working,updated_at=now() WHERE id=p_raid_id;', '')))
          / length('  UPDATE public.raids SET current_hp=v_hp_working,updated_at=now() WHERE id=p_raid_id;') <> 1 THEN
      RAISE EXCEPTION 'submit_raid_tap_batch: 끼워 넣을 위치를 정확히 찾지 못했습니다. 아무것도 바꾸지 않았습니다.';
    END IF;
    v_new := replace(v_src, '/*SPECIAL_V1:vars*/',
      '/*HP_LOCK_V1:vars*/ v_lock_floor bigint:=0; v_lock_unlocked boolean:=false; /*SPECIAL_V1:vars*/');
    v_new := replace(v_new, '  /*SPECIAL_V1:setup*/',
      E'  /*HP_LOCK_V1:setup*/\n  v_lock_floor:=public.raid_hp_lock_floor(p_raid_id);\n  /*SPECIAL_V1:setup*/');
    v_new := replace(v_new, '    /*SPECIAL_V1:floor*/',
      E'    /*HP_LOCK_V1:floor*/\n'
      || E'    IF v_lock_floor>0 AND v_pattern_success AND COALESCE((v_pattern.config->>''hp_lock_unlock'')::boolean,false) THEN\n'
      || E'      v_lock_floor:=0; v_lock_unlocked:=true;\n'
      || E'    END IF;\n'
      || E'    IF v_lock_floor>0 AND v_hp_working<v_lock_floor THEN\n'
      || E'      v_boss_damage:=GREATEST(0::bigint,v_boss_damage-(v_lock_floor-v_hp_working));\n'
      || E'      v_hp_working:=v_lock_floor;\n'
      || E'    END IF;\n'
      || E'    /*SPECIAL_V1:floor*/');
    -- 엄격한 균형: 차이가 허용치를 넘으면 그 즉시 패턴 시간을 0으로 만들어 다음 진행 때 실패 처리한다.
    -- 같은 공격 묶음의 나머지 탭은 일반 공격으로 처리되어(잠금 체력에서 멈춤) 실패한 판에서 성공이 나올 수 없다.
    v_new := replace(v_new, 'THEN v_efficiency_multiplier:=v_unbalanced_efficiency; END IF;',
      'THEN v_efficiency_multiplier:=v_unbalanced_efficiency;'
      || ' /*HP_LOCK_V1:strict*/ IF COALESCE((v_pattern.config->>''strict_balance'')::boolean,false) THEN'
      || ' v_total_time_penalty:=v_total_time_penalty+100000; v_pattern_active:=false; END IF;'
      || ' END IF;');
    v_new := replace(v_new, '  UPDATE public.raids SET current_hp=v_hp_working,updated_at=now() WHERE id=p_raid_id;',
      E'  UPDATE public.raids SET current_hp=v_hp_working,updated_at=now() WHERE id=p_raid_id;\n'
      || E'  /*HP_LOCK_V1:unlock*/ IF v_lock_unlocked THEN PERFORM public.raid_hp_lock_unlock(p_raid_id); END IF;');
    EXECUTE v_new;
    RAISE NOTICE 'submit_raid_tap_batch: 적용 완료';
  END IF;

  -- 2-2) raid_advance_patterns: 잠금 해제 패턴이 실패하면 머리가 다시 자란다
  v_src := pg_get_functiondef('public.raid_advance_patterns(bigint)'::regprocedure);
  IF position('/*HP_LOCK_V1:' in v_src) > 0 THEN
    RAISE NOTICE 'raid_advance_patterns: 이미 적용됨, 건너뜀';
  ELSE
    IF (length(v_src) - length(replace(v_src, '            IF v_major_attack THEN UPDATE public.raid_combat_states SET next_boss_attack_at', '')))
       / length('            IF v_major_attack THEN UPDATE public.raid_combat_states SET next_boss_attack_at') <> 1 THEN
      RAISE EXCEPTION 'raid_advance_patterns: 끼워 넣을 위치를 정확히 찾지 못했습니다. 아무것도 바꾸지 않았습니다.';
    END IF;
    v_new := replace(v_src, '            IF v_major_attack THEN UPDATE public.raid_combat_states SET next_boss_attack_at',
      E'            /*HP_LOCK_V1:regrow*/ PERFORM public.raid_hp_lock_on_fail(p_raid_id,v_pattern.id);'
      || E' v_raid.current_hp:=(SELECT r2.current_hp FROM public.raids r2 WHERE r2.id=p_raid_id);\n'
      || '            IF v_major_attack THEN UPDATE public.raid_combat_states SET next_boss_attack_at');
    EXECUTE v_new;
    RAISE NOTICE 'raid_advance_patterns: 적용 완료';
  END IF;

  -- 2-3) raid_special_cap_damage: 주문 각인 성공 피해도 잠금 체력 밑으로 못 내려가게
  v_src := pg_get_functiondef('public.raid_special_cap_damage(bigint,bigint)'::regprocedure);
  IF position('/*HP_LOCK_V1:' in v_src) > 0 THEN
    RAISE NOTICE 'raid_special_cap_damage: 이미 적용됨, 건너뜀';
  ELSE
    IF (length(v_src) - length(replace(v_src, '  v_cfg := public.raid_special_config(v_raid.metadata);', '')))
       / length('  v_cfg := public.raid_special_config(v_raid.metadata);') <> 1 THEN
      RAISE EXCEPTION 'raid_special_cap_damage: 끼워 넣을 위치를 정확히 찾지 못했습니다. 아무것도 바꾸지 않았습니다.';
    END IF;
    v_new := replace(v_src, '  v_cfg := public.raid_special_config(v_raid.metadata);',
      E'  /*HP_LOCK_V1:cap*/ IF public.raid_hp_lock_floor(p_raid_id) > 0 THEN p_damage := LEAST(p_damage, GREATEST(0::bigint, v_raid.current_hp - public.raid_hp_lock_floor(p_raid_id))); END IF;\n'
      || '  v_cfg := public.raid_special_config(v_raid.metadata);');
    EXECUTE v_new;
    RAISE NOTICE 'raid_special_cap_damage: 적용 완료';
  END IF;

  -- 2-4) raid_passive_v1_after_boss_attack: 패시브 피해도 잠금 체력 밑으로 못 내려가게
  v_src := pg_get_functiondef('public.raid_passive_v1_after_boss_attack(bigint)'::regprocedure);
  IF position('/*HP_LOCK_V1:' in v_src) > 0 THEN
    RAISE NOTICE 'raid_passive_v1_after_boss_attack: 이미 적용됨, 건너뜀';
  ELSE
    IF (length(v_src) - length(replace(v_src, '  v_allowed := GREATEST(0::bigint, v_raid.current_hp - GREATEST(1::bigint, v_floor));', '')))
       / length('  v_allowed := GREATEST(0::bigint, v_raid.current_hp - GREATEST(1::bigint, v_floor));') <> 1 THEN
      RAISE EXCEPTION 'raid_passive_v1_after_boss_attack: 끼워 넣을 위치를 정확히 찾지 못했습니다. 아무것도 바꾸지 않았습니다.';
    END IF;
    v_new := replace(v_src, '  v_allowed := GREATEST(0::bigint, v_raid.current_hp - GREATEST(1::bigint, v_floor));',
      E'  /*HP_LOCK_V1:passive*/ v_floor := GREATEST(v_floor, public.raid_hp_lock_floor(p_raid_id));\n'
      || '  v_allowed := GREATEST(0::bigint, v_raid.current_hp - GREATEST(1::bigint, v_floor));');
    EXECUTE v_new;
    RAISE NOTICE 'raid_passive_v1_after_boss_attack: 적용 완료';
  END IF;
END
$patch$;
