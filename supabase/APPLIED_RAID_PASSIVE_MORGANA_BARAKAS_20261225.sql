-- 이미 적용됨 (2026-12-25, Supabase 마이그레이션 raid_passive_v1_morgana_barakas_20261225 + raid_passive_v1_morgana_encore_guard_20261225). 다시 실행하지 마세요. 기록용.
-- 모르가나: 꼭두각시 실(앞줄일 때 왼쪽·오른쪽·바로 아래 동료 공명력 25% 흡수, 동료 -5%), 앙코르(그로기 끝난 뒤 10초: 보스 피해 +25%, 모르가나 +50%)
-- 바라카스: 단 한 번의 발검(보스 체력 처음 50% 아래부터 +120%), 종언의 선고(같은 때부터 반 전체 보스 피해 +10%, 바라카스 모험가 +20% 더)
-- 반 전체 효과(앙코르·종언의 선고)는 반에 여러 명이 있어도 가장 센 1개만 적용 (raid_passive_v1_class의 키별 최댓값)
-- 마지막 수정: 앙코르 그로기 종료 기록을 찾을 때 e.created_at<=v_now 조건 추가

-- PASSIVE_V1 morgana_barakas_20261225: 모르가나(꼭두각시 실·앙코르), 바라카스(단 한 번의 발검·종언의 선고) 레이드 엔진 구현

DO $do0$
DECLARE d text; BEGIN
  d := pg_get_functiondef('public.raid_passive_v1_profile(jsonb)'::regprocedure);
  IF (length(d) - length(replace(d, $a$      WHEN s.code = 'M2' THEN s.p * s.v * ($a$, ''))) / length($a$      WHEN s.code = 'M2' THEN s.p * s.v * ($a$) <> 1 THEN RAISE EXCEPTION 'anchor 0.0 not unique in public.raid_passive_v1_profile(jsonb)'; END IF;
  d := replace(d, $a$      WHEN s.code = 'M2' THEN s.p * s.v * ($a$, $r$      WHEN s.params->>'effect' = 'MORGANA_STRINGS' THEN /*PASSIVE_V1:morgana_barakas_20261225*/ -- 모르가나 꼭두각시 실: 앞줄이면 왼쪽·오른쪽·바로 아래 동료의 힘을 빼앗음 (빼앗은 25% - 동료가 잃는 5%)
        CASE WHEN s.r = 1 THEN (COALESCE((s.params->>'steal')::numeric, 0.25) - COALESCE((s.params->>'cost')::numeric, 0.05))
          * COALESCE((SELECT sum(o.p) FROM m o WHERE o.squad = s.squad AND ((o.r = s.r AND abs(o.c - s.c) = 1) OR (o.c = s.c AND o.r = s.r + 1))), 0)
          ELSE 0 END
      WHEN s.code = 'M2' THEN s.p * s.v * ($r$);
  IF (length(d) - length(replace(d, $a$    COALESCE((SELECT sum(v) FROM s WHERE code = 'S2'), 0)                            AS combo,$a$, ''))) / length($a$    COALESCE((SELECT sum(v) FROM s WHERE code = 'S2'), 0)                            AS combo,$a$) <> 1 THEN RAISE EXCEPTION 'anchor 0.1 not unique in public.raid_passive_v1_profile(jsonb)'; END IF;
  d := replace(d, $a$    COALESCE((SELECT sum(v) FROM s WHERE code = 'S2'), 0)                            AS combo,$a$, $r$    COALESCE((SELECT sum(COALESCE((params->>'self_bonus')::numeric, 1.2) * p) FROM s WHERE params->>'effect' = 'BARAKAS_DRAW'), 0) AS draw, /*PASSIVE_V1:morgana_barakas_20261225*/
    COALESCE((SELECT sum(COALESCE((params->>'self_bonus')::numeric, 0.5) * p) FROM s WHERE params->>'effect' = 'MORGANA_ENCORE'), 0) AS encore_self,
    COALESCE((SELECT max(COALESCE((params->>'owner_bonus')::numeric, 0.20)) FROM s WHERE params->>'effect' = 'BARAKAS_VERDICT'), 0) AS verdict_owner,
    COALESCE((SELECT sum(v) FROM s WHERE code = 'S2'), 0)                            AS combo,$r$);
  IF (length(d) - length(replace(d, $a$       UNION ALL SELECT 'CHARM', 0.20 FROM s WHERE params->>'effect' = 'ELYSIA_CHARM') c)$a$, ''))) / length($a$       UNION ALL SELECT 'CHARM', 0.20 FROM s WHERE params->>'effect' = 'ELYSIA_CHARM') c)$a$) <> 1 THEN RAISE EXCEPTION 'anchor 0.2 not unique in public.raid_passive_v1_profile(jsonb)'; END IF;
  d := replace(d, $a$       UNION ALL SELECT 'CHARM', 0.20 FROM s WHERE params->>'effect' = 'ELYSIA_CHARM') c)$a$, $r$       UNION ALL SELECT 'CHARM', 0.20 FROM s WHERE params->>'effect' = 'ELYSIA_CHARM'
       UNION ALL SELECT 'ENCORE', COALESCE((params->>'boss_vuln')::numeric, 0.25) FROM s WHERE params->>'effect' = 'MORGANA_ENCORE' /*PASSIVE_V1:morgana_barakas_20261225*/
       UNION ALL SELECT 'ENCORE_S', COALESCE((params->>'duration_s')::numeric, 10) FROM s WHERE params->>'effect' = 'MORGANA_ENCORE'
       UNION ALL SELECT 'VERDICT', COALESCE((params->>'class_bonus')::numeric, 0.10) FROM s WHERE params->>'effect' = 'BARAKAS_VERDICT') c)$r$);
  IF (length(d) - length(replace(d, $a$    'ramp60', round(v_r.ramp60 * v_k, 2), /*PASSIVE_V1:grow_20261222*/$a$, ''))) / length($a$    'ramp60', round(v_r.ramp60 * v_k, 2), /*PASSIVE_V1:grow_20261222*/$a$) <> 1 THEN RAISE EXCEPTION 'anchor 0.3 not unique in public.raid_passive_v1_profile(jsonb)'; END IF;
  d := replace(d, $a$    'ramp60', round(v_r.ramp60 * v_k, 2), /*PASSIVE_V1:grow_20261222*/$a$, $r$    'ramp60', round(v_r.ramp60 * v_k, 2), /*PASSIVE_V1:grow_20261222*/
    'draw', round(v_r.draw * v_k, 2), /*PASSIVE_V1:morgana_barakas_20261225*/
    'encore_self', round(v_r.encore_self * v_k, 2),
    'verdict_owner', round(v_r.verdict_owner, 4),$r$);
  EXECUTE d;
END $do0$;

DO $do1$
DECLARE d text; BEGIN
  d := pg_get_functiondef('public.raid_passive_v1_batch(jsonb,jsonb,numeric,numeric,boolean,boolean,numeric)'::regprocedure);
  IF (length(d) - length(replace(d, $a$  v_crit_extra integer := 0;$a$, ''))) / length($a$  v_crit_extra integer := 0;$a$) <> 1 THEN RAISE EXCEPTION 'anchor 1.0 not unique in public.raid_passive_v1_batch(jsonb,jsonb,numeric,numeric,boolean,boolean,numeric)'; END IF;
  d := replace(d, $a$  v_crit_extra integer := 0;$a$, $r$  v_crit_extra integer := 0;
  v_used jsonb := COALESCE(p_class->'used', '{}'::jsonb); /*PASSIVE_V1:morgana_barakas_20261225*/
  v_since_ge numeric := NULLIF(p_class->'ctx'->>'since_groggy_end', '')::numeric;
  v_encore numeric := 0;
  v_verdict numeric := 0;$r$);
  IF (length(d) - length(replace(d, $a$  IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN$a$, ''))) / length($a$  IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN$a$) <> 1 THEN RAISE EXCEPTION 'anchor 1.1 not unique in public.raid_passive_v1_batch(jsonb,jsonb,numeric,numeric,boolean,boolean,numeric)'; END IF;
  d := replace(d, $a$  IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN$a$, $r$  /*PASSIVE_V1:morgana_barakas_20261225*/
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
  IF cv ? 'CHARM' AND t >= 30 AND mod(t, 30) < 10 THEN$r$);
  IF (length(d) - length(replace(d, $a$'vuln', 1 + v_vuln + v_charm,$a$, ''))) / length($a$'vuln', 1 + v_vuln + v_charm,$a$) <> 1 THEN RAISE EXCEPTION 'anchor 1.2 not unique in public.raid_passive_v1_batch(jsonb,jsonb,numeric,numeric,boolean,boolean,numeric)'; END IF;
  d := replace(d, $a$'vuln', 1 + v_vuln + v_charm,$a$, $r$'vuln', 1 + v_vuln + v_charm + v_encore + v_verdict,$r$);
  IF (length(d) - length(replace(d, $a$    'charm', v_charm > 0);$a$, ''))) / length($a$    'charm', v_charm > 0);$a$) <> 1 THEN RAISE EXCEPTION 'anchor 1.3 not unique in public.raid_passive_v1_batch(jsonb,jsonb,numeric,numeric,boolean,boolean,numeric)'; END IF;
  d := replace(d, $a$    'charm', v_charm > 0);$a$, $r$    'charm', v_charm > 0, 'encore', v_encore > 0, 'drawn', v_used ? 'DRAW');$r$);
  EXECUTE d;
END $do1$;

DO $do2$
DECLARE d text; BEGIN
  d := pg_get_functiondef('public.submit_raid_tap_batch(bigint,uuid,jsonb)'::regprocedure);
  IF (length(d) - length(replace(d, $a$/*PASSIVE_V1:grow_20261222*/ v_pv_combo_every integer:=25;$a$, ''))) / length($a$/*PASSIVE_V1:grow_20261222*/ v_pv_combo_every integer:=25;$a$) <> 1 THEN RAISE EXCEPTION 'anchor 2.0 not unique in public.submit_raid_tap_batch(bigint,uuid,jsonb)'; END IF;
  d := replace(d, $a$/*PASSIVE_V1:grow_20261222*/ v_pv_combo_every integer:=25;$a$, $r$/*PASSIVE_V1:grow_20261222*/ v_pv_combo_every integer:=25; /*PASSIVE_V1:morgana_barakas_20261225*/ v_pv_since_ge numeric;$r$);
  IF (length(d) - length(replace(d, $a$  /*PASSIVE_V1:setup*/
  IF v_participant.snapshot_passive IS NOT NULL THEN$a$, ''))) / length($a$  /*PASSIVE_V1:setup*/
  IF v_participant.snapshot_passive IS NOT NULL THEN$a$) <> 1 THEN RAISE EXCEPTION 'anchor 2.1 not unique in public.submit_raid_tap_batch(bigint,uuid,jsonb)'; END IF;
  d := replace(d, $a$  /*PASSIVE_V1:setup*/
  IF v_participant.snapshot_passive IS NOT NULL THEN$a$, $r$  /*PASSIVE_V1:morgana_barakas_20261225*/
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
       WHERE e.raid_id=p_raid_id AND e.event_type='GROGGY_ENDED' AND e.created_at>v_now-interval '60 seconds';
    END IF;
  END IF;
  /*PASSIVE_V1:setup*/
  IF v_participant.snapshot_passive IS NOT NULL THEN$r$);
  IF (length(d) - length(replace(d, $a$      v_participant.snapshot_passive, v_combat.passive_class,$a$, ''))) / length($a$      v_participant.snapshot_passive, v_combat.passive_class,$a$) <> 1 THEN RAISE EXCEPTION 'anchor 2.2 not unique in public.submit_raid_tap_batch(bigint,uuid,jsonb)'; END IF;
  d := replace(d, $a$      v_participant.snapshot_passive, v_combat.passive_class,$a$, $r$      v_participant.snapshot_passive, CASE WHEN v_pv_since_ge IS NULL THEN v_combat.passive_class ELSE v_combat.passive_class||jsonb_build_object('ctx',jsonb_build_object('since_groggy_end',v_pv_since_ge)) END,$r$);
  EXECUTE d;
END $do2$;

DO $do3$
DECLARE d text; BEGIN
  d := pg_get_functiondef('public.student_get_class_passive_board()'::regprocedure);
  IF (length(d) - length(replace(d, $a$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 'CHARM'
             ELSE cp.skill_code END AS key,$a$, ''))) / length($a$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 'CHARM'
             ELSE cp.skill_code END AS key,$a$) <> 1 THEN RAISE EXCEPTION 'anchor 3.0 not unique in public.student_get_class_passive_board()'; END IF;
  d := replace(d, $a$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 'CHARM'
             ELSE cp.skill_code END AS key,$a$, $r$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 'CHARM'
             WHEN cp.params->>'effect' = 'MORGANA_ENCORE' THEN 'ENCORE' /*PASSIVE_V1:morgana_barakas_20261225*/
             WHEN cp.params->>'effect' = 'BARAKAS_VERDICT' THEN 'VERDICT'
             ELSE cp.skill_code END AS key,$r$);
  IF (length(d) - length(replace(d, $a$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 0.20
             ELSE COALESCE(cp.value, 0) END AS value,$a$, ''))) / length($a$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 0.20
             ELSE COALESCE(cp.value, 0) END AS value,$a$) <> 1 THEN RAISE EXCEPTION 'anchor 3.1 not unique in public.student_get_class_passive_board()'; END IF;
  d := replace(d, $a$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 0.20
             ELSE COALESCE(cp.value, 0) END AS value,$a$, $r$             WHEN cp.params->>'effect' = 'ELYSIA_CHARM' THEN 0.20
             WHEN cp.params->>'effect' = 'MORGANA_ENCORE' THEN COALESCE((cp.params->>'boss_vuln')::numeric, 0.25)
             WHEN cp.params->>'effect' = 'BARAKAS_VERDICT' THEN COALESCE((cp.params->>'class_bonus')::numeric, 0.10)
             ELSE COALESCE(cp.value, 0) END AS value,$r$);
  IF (length(d) - length(replace(d, $a$        OR cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM')$a$, ''))) / length($a$        OR cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM')$a$) <> 1 THEN RAISE EXCEPTION 'anchor 3.2 not unique in public.student_get_class_passive_board()'; END IF;
  d := replace(d, $a$        OR cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM')$a$, $r$        OR cp.params->>'effect' IN ('LUCIFERA_WINGS', 'ELYSIA_CHARM', 'MORGANA_ENCORE', 'BARAKAS_VERDICT')$r$);
  EXECUTE d;
END $do3$;

DO $do4$
DECLARE d text; BEGIN
  d := pg_get_functiondef('public._scarecrow_contest_simulate(integer,jsonb,text,bigint,integer)'::regprocedure);
  IF (length(d) - length(replace(d, $a$  c_elem double precision := 0;$a$, ''))) / length($a$  c_elem double precision := 0;$a$) <> 1 THEN RAISE EXCEPTION 'anchor 4.0 not unique in public._scarecrow_contest_simulate(integer,jsonb,text,bigint,integer)'; END IF;
  d := replace(d, $a$  c_elem double precision := 0;$a$, $r$  c_elem double precision := 0;
  c_draw double precision := 0; c_vown double precision := 0; c_verdict double precision := 0; drawn boolean := false; /*PASSIVE_V1:morgana_barakas_20261225*/$r$);
  IF (length(d) - length(replace(d, $a$  c_wings := coalesce((cv->>'WINGS')::double precision, 0);$a$, ''))) / length($a$  c_wings := coalesce((cv->>'WINGS')::double precision, 0);$a$) <> 1 THEN RAISE EXCEPTION 'anchor 4.1 not unique in public._scarecrow_contest_simulate(integer,jsonb,text,bigint,integer)'; END IF;
  d := replace(d, $a$  c_wings := coalesce((cv->>'WINGS')::double precision, 0);$a$, $r$  c_wings := coalesce((cv->>'WINGS')::double precision, 0);
  c_draw := coalesce((pv->>'draw')::double precision, 0); c_vown := coalesce((pv->>'verdict_owner')::double precision, 0); c_verdict := coalesce((cv->>'VERDICT')::double precision, 0);$r$);
  IF (length(d) - length(replace(d, $a$    v_vuln := case when t >= 20 and t % 20 < 6 then least(0.3, c_d1) else 0 end;$a$, ''))) / length($a$    v_vuln := case when t >= 20 and t % 20 < 6 then least(0.3, c_d1) else 0 end;$a$) <> 1 THEN RAISE EXCEPTION 'anchor 4.2 not unique in public._scarecrow_contest_simulate(integer,jsonb,text,bigint,integer)'; END IF;
  d := replace(d, $a$    v_vuln := case when t >= 20 and t % 20 < 6 then least(0.3, c_d1) else 0 end;$a$, $r$    v_vuln := case when t >= 20 and t % 20 < 6 then least(0.3, c_d1) else 0 end;
    if c_verdict > 0 and hp_ratio < 0.5 then drawn := true; end if; /*PASSIVE_V1:morgana_barakas_20261225*/
    if drawn then v_add := v_add + c_draw; v_vuln := v_vuln + c_verdict + c_vown; end if;$r$);
  EXECUTE d;
END $do4$;
