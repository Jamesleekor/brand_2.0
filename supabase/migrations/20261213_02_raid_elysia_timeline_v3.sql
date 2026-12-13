-- B.R.A.N.D 2.0 — 엘리제아 7분 타임라인 V3 + 복제 시 격돌·주문 각인 설정 복사 (2026-12-13)
-- 1) 「엘리제아 패턴 세트 넣기」: 7분(420초) 기준 타임라인으로 교체 (V2는 10분 기준)
--    · 일반 패턴 16개를 10종으로 다양화(약점 노출은 2번만), 위치 표시는 모두 얼굴 밖
--    · 패턴 사이 8초 → 격돌·주문 각인이 들어갈 자리
--    · 환상의 장미: 진짜를 보여 주는 시간 1.5초 → 3초
--    · 필살기: 남은 13초 (마지막 경고 대사 S15가 남은 21초에 나온 뒤)
-- 2) 시각 배율 기준 600초 → 420초 (전투 시간이 7분이면 적힌 시각 그대로)
-- 3) teacher_clone_raid: 복제할 때 격돌·주문 각인 설정도 함께 복사 (지금까지는 빠져서 새로 설정해야 했음)
-- 모두 brand_backup.replace_once(백업 후 한 곳만 교체, 이미 적용됐으면 건너뜀)로 바꾼다.

DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure);
  v_start int; v_end int; v_needle text;
BEGIN
  IF strpos(v_def, 'ELYSIA_TIMELINE_V3') = 0 THEN
    v_start := strpos(v_def, 'FOR r IN SELECT * FROM (VALUES');
    v_end := strpos(v_def, ') AS t(ord');
    IF v_start = 0 OR v_end = 0 OR v_end < v_start THEN RAISE EXCEPTION 'pattern set VALUES block not found'; END IF;
    v_needle := substr(v_def, v_start, v_end + length(') AS t(ord') - v_start);
    PERFORM brand_backup.replace_once(
      'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure,
      'ELYSIA_TIMELINE_V3',
      v_needle,
      $r$FOR r IN SELECT * FROM (VALUES /* ELYSIA_TIMELINE_V3 */
      (1, 'ELYSIA:G01', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 15::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (2, 'ELYSIA:G02', '가시 결계', 'BREAK', 'TIME_SECONDS', 33::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.012,'fail_damage_percent',0.05,'fail_damage_fixed',0)),
      (3, 'ELYSIA:G03', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 51::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (4, 'ELYSIA:WALTZ',  '달빛 왈츠',   'REFLECT', 'TIME_SECONDS', 65::numeric, 20::numeric, 3::numeric, jsonb_build_object('special_kind','WALTZ','warning_seconds',3,'measure_seconds',2,'strong_beats',10)),
      (5, 'ELYSIA:G04', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 96::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.1,'y',0.5,'width',0.16,'height',0.2,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.5,'width',0.16,'height',0.2,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (6, 'ELYSIA:G05', '거울 장미', 'REFLECT', 'TIME_SECONDS', 116::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (7, 'ELYSIA:G06', '장미 봉인진', 'SEAL', 'TIME_SECONDS', 129::numeric, 12::numeric, 0::numeric, jsonb_build_object('seals',jsonb_build_array(jsonb_build_object('key','SEAL_L','label','봉인석 Ⅰ','x',0.1,'y',0.52,'width',0.14,'height',0.18,'hp_ratio',0.006),jsonb_build_object('key','SEAL_C','label','봉인석 Ⅱ','x',0.44,'y',0.64,'width',0.14,'height',0.18,'hp_ratio',0.006),jsonb_build_object('key','SEAL_R','label','봉인석 Ⅲ','x',0.76,'y',0.52,'width',0.14,'height',0.18,'hp_ratio',0.006)),'damage_reduction',0.7,'groggy_seconds',4,'groggy_multiplier',1.2)),
      (8, 'ELYSIA:THORN',  '가시 장막',   'ABSORB',  'TIME_SECONDS', 149::numeric, 15::numeric, 0::numeric, jsonb_build_object('special_kind','THORN','heal_ratio',1,'hits_per_student',3,'min_hits_per_bud',12,'groggy_seconds',6,'groggy_multiplier',1.3,'fail_barrier_ratio',0.12)),
      (9, 'ELYSIA:G07', '가시 결계', 'BREAK', 'TIME_SECONDS', 172::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.012,'fail_damage_percent',0.05,'fail_damage_fixed',0)),
      (10, 'ELYSIA:G08', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 190::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (11, 'ELYSIA:G09', '세 개의 가시핵', 'MULTI_CORE', 'TIME_SECONDS', 204::numeric, 14::numeric, 0::numeric, jsonb_build_object('mode','RANDOM_ORDER','cores',jsonb_build_array(jsonb_build_object('key','CORE_L','label','가시핵 Ⅰ','x',0.1,'y',0.52,'width',0.14,'height',0.18,'hp_ratio',0.004),jsonb_build_object('key','CORE_C','label','가시핵 Ⅱ','x',0.44,'y',0.64,'width',0.14,'height',0.18,'hp_ratio',0.004),jsonb_build_object('key','CORE_R','label','가시핵 Ⅲ','x',0.76,'y',0.52,'width',0.14,'height',0.18,'hp_ratio',0.004)),'reset_on_wrong',false,'warning_seconds',3,'wrong_barrier_fixed',0,'wrong_barrier_percent',0.01,'wrong_boss_heal_ratio',0,'wrong_time_penalty_seconds',0)),
      (12, 'ELYSIA:TEMPT',  '유혹의 거래', 'REFLECT', 'TIME_SECONDS', 226::numeric, 10::numeric, 3::numeric, jsonb_build_object('special_kind','TEMPT','warning_seconds',3,'heal_ratio',0.01,'prompt','제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요')),
      (13, 'ELYSIA:G10', '장미 갑주', 'SHIELD', 'TIME_SECONDS', 247::numeric, 10::numeric, 0::numeric, jsonb_build_object('shield_hp_ratio',0.015,'groggy_seconds',5,'groggy_multiplier',1.3,'boss_damage_while_shield',0)),
      (14, 'ELYSIA:G11', '거울 장미', 'REFLECT', 'TIME_SECONDS', 265::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (15, 'ELYSIA:G12', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 278::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (16, 'ELYSIA:DECOY',  '환상의 장미', 'REFLECT', 'TIME_SECONDS', 296::numeric, 8::numeric, 14::numeric, jsonb_build_object('special_kind','DECOY','omen_seconds',5,'show_seconds',3,'shuffle_seconds',6,'damage_ratio',0.01,'corruption_seconds',15,'portrait_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/D01_decoy_clone.webp','portrait_fallback_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/decoy_portrait.webp')),
      (17, 'ELYSIA:G13', '피어나는 장미', 'REGEN', 'TIME_SECONDS', 334::numeric, 10::numeric, 0::numeric, jsonb_build_object('core',jsonb_build_object('key','BLOOM_CORE','label','피어나는 장미','x',0.44,'y',0.58,'width',0.12,'height',0.16),'core_hp_ratio',0.008,'heal_per_tick_percent',0.003,'heal_per_tick_fixed',0,'tick_interval_seconds',1)),
      (18, 'ELYSIA:G14', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 352::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.1,'y',0.5,'width',0.16,'height',0.2,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.5,'width',0.16,'height',0.2,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (19, 'ELYSIA:G15', '가시 소용돌이', 'DOT', 'TIME_SECONDS', 372::numeric, 10::numeric, 0::numeric, jsonb_build_object('interrupt_target',jsonb_build_object('key','THORN_HEART','label','가시 심장','x',0.44,'y',0.6,'width',0.12,'height',0.16,'hp_ratio',0.008),'tick_barrier_percent',0.004,'tick_fixed_damage',0,'tick_interval_seconds',1)),
      (20, 'ELYSIA:G16', '거울 장미', 'REFLECT', 'TIME_SECONDS', 390::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (21, 'ELYSIA:FEAST',  '장미의 만찬', 'REFLECT', 'AFTER_PATTERN',  NULL::numeric, 5::numeric,  0::numeric, jsonb_build_object('special_kind','FEAST','base_heal_ratio',0.03,'per_corrupted_ratio',0.005)),
      (22, 'ELYSIA:FINALE', '장미의 종막', 'REFLECT', 'TIME_REMAINING', 13::numeric,  12::numeric, 0::numeric, jsonb_build_object('special_kind','FINALE','cast_seconds',8,'impact_seconds',4,'damage_display',9999999)),
      (23, 'ELYSIA:ENRAGE', '만개하는 절망', 'ENRAGE', 'HP_RATIO', 0.40::numeric, 2::numeric, 0::numeric, jsonb_build_object('boss_damage_multiplier',1.0,'player_damage_multiplier',1.0))
    ) AS t(ord$r$);
  END IF;
END
$do$;

select brand_backup.replace_once(
  'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure,
  'ELYSIA_TIMELINE_V3_SCALE',
  $n$v_scale := v_limit / 600.0;$n$,
  $r$v_scale := v_limit / 420.0; /* ELYSIA_TIMELINE_V3_SCALE */$r$
);

-- 4) 세트를 다시 넣을 때, 이번 목록에 없는 예전 엘리제아 패턴(V2의 ELYSIA:G17~G26 등)도 「미사용」으로 바꾼다
select brand_backup.replace_once(
  'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure,
  'ELYSIA_TIMELINE_V3_DISABLE',
  $n$COALESCE(config->>'set_key','') NOT LIKE 'ELYSIA:%';$n$,
  $r$COALESCE(config->>'set_key','') NOT IN ( /* ELYSIA_TIMELINE_V3_DISABLE */
       SELECT 'ELYSIA:G' || lpad(g::text, 2, '0') FROM generate_series(1, 16) g
       UNION ALL SELECT unnest(ARRAY['ELYSIA:WALTZ','ELYSIA:THORN','ELYSIA:TEMPT','ELYSIA:DECOY','ELYSIA:FEAST','ELYSIA:FINALE','ELYSIA:ENRAGE']));$r$
);

select brand_backup.replace_once(
  'public.teacher_clone_raid(bigint,text)'::regprocedure,
  'CLONE_V2:clash_insc',
  $n$  return v_new_raid_id;
end;$n$,
  $r$  /*CLONE_V2:clash_insc*/
  insert into public.raid_clash_configs(raid_id,enabled,difficulty,player_count,selection_mode,trigger_ratio,updated_by,created_at,updated_at)
  select v_new_raid_id,c.enabled,c.difficulty,c.player_count,c.selection_mode,c.trigger_ratio,c.updated_by,now(),now()
    from public.raid_clash_configs c where c.raid_id=p_source_raid_id
  on conflict (raid_id) do nothing;
  insert into public.raid_inscription_configs(raid_id,enabled,difficulty,letter_count,use_gh,time_limit_ms,player_count,auto_trigger_ratios,boss_damage_ratio,barrier_heal_ratio,corruption_count,corruption_seconds,corruption_label,selection_mode,updated_by,created_at,updated_at,level,key_set,trigger_stages)
  select v_new_raid_id,i.enabled,i.difficulty,i.letter_count,i.use_gh,i.time_limit_ms,i.player_count,i.auto_trigger_ratios,i.boss_damage_ratio,i.barrier_heal_ratio,i.corruption_count,i.corruption_seconds,i.corruption_label,i.selection_mode,i.updated_by,now(),now(),i.level,i.key_set,i.trigger_stages
    from public.raid_inscription_configs i where i.raid_id=p_source_raid_id
  on conflict (raid_id) do nothing;
  return v_new_raid_id;
end;$r$
);
