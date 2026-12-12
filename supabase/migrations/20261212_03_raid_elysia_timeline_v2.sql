-- B.R.A.N.D 2.0 — 엘리제아 10분 패턴 타임라인 V2 (2026-12-12)
-- 「엘리제아 패턴 세트 넣기」가 10분 전투 전체를 약 20초 간격의 패턴으로 채우도록 세트 목록을 교체한다.
--  · 모든 일반 패턴은 「전투 시작 n초 후」(TIME_SECONDS)로만 등장 → 체력 기반 패턴과 겹치지 않음
--  · 패턴 사이에는 8초씩 비워 둠 → 격돌·주문 각인(체력 기반)이 그 틈에서 시작할 수 있음
--    (격돌·주문 각인이 진행되는 동안에는 전투 시계가 멈추므로 뒤 패턴과 겹치지 않는다)
--  · 일반 패턴의 위치 표시(가슴의 장미·두 송이 장미)는 얼굴 영역 밖(가슴·양손)에 둔다
--  · 일반 패턴 set_key는 ELYSIA:Gnn → 버튼을 다시 눌러도 꺼지지 않고 같은 시각으로 다시 맞춰진다
--  · 필살기는 남은 21초(마지막 경고 대사 S15 7초가 끝난 뒤)에 시작
-- 함수 본문 중 VALUES 목록 한 곳만 교체한다 (brand_backup.replace_once: 백업 후 교체, 이미 적용됐으면 건너뜀).

DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure);
  v_start int; v_end int; v_needle text;
BEGIN
  IF strpos(v_def, 'ELYSIA_TIMELINE_V2') > 0 THEN RETURN; END IF;
  v_start := strpos(v_def, 'FOR r IN SELECT * FROM (VALUES');
  v_end := strpos(v_def, ') AS t(ord');
  IF v_start = 0 OR v_end = 0 OR v_end < v_start THEN RAISE EXCEPTION 'pattern set VALUES block not found'; END IF;
  v_needle := substr(v_def, v_start, v_end + length(') AS t(ord') - v_start);
  PERFORM brand_backup.replace_once(
    'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure,
    'ELYSIA_TIMELINE_V2',
    v_needle,
    $r$FOR r IN SELECT * FROM (VALUES /* ELYSIA_TIMELINE_V2 */
      (1, 'ELYSIA:G01', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 15::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (2, 'ELYSIA:G02', '가시 결계', 'BREAK', 'TIME_SECONDS', 33::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (3, 'ELYSIA:G03', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 51::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (4, 'ELYSIA:G04', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 65::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.10,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (5, 'ELYSIA:WALTZ',  '달빛 왈츠',   'REFLECT', 'TIME_SECONDS', 85::numeric, 20::numeric, 3::numeric, jsonb_build_object('special_kind','WALTZ','warning_seconds',3,'measure_seconds',2,'strong_beats',10)),
      (6, 'ELYSIA:G05', '가시 결계', 'BREAK', 'TIME_SECONDS', 116::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (7, 'ELYSIA:G06', '거울 장미', 'REFLECT', 'TIME_SECONDS', 134::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (8, 'ELYSIA:G07', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 147::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (9, 'ELYSIA:G08', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 165::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (10, 'ELYSIA:G09', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 179::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.10,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (11, 'ELYSIA:THORN',  '가시 장막',   'ABSORB',  'TIME_SECONDS', 199::numeric, 15::numeric, 0::numeric, jsonb_build_object('special_kind','THORN','heal_ratio',1,'hits_per_student',3,'min_hits_per_bud',12,'groggy_seconds',6,'groggy_multiplier',1.3,'fail_barrier_ratio',0.12)),
      (12, 'ELYSIA:G10', '가시 결계', 'BREAK', 'TIME_SECONDS', 222::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (13, 'ELYSIA:G11', '거울 장미', 'REFLECT', 'TIME_SECONDS', 240::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (14, 'ELYSIA:G12', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 253::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (15, 'ELYSIA:G13', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 271::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (16, 'ELYSIA:G14', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 285::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.10,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (17, 'ELYSIA:TEMPT',  '유혹의 거래', 'REFLECT', 'TIME_SECONDS', 305::numeric, 10::numeric, 3::numeric, jsonb_build_object('special_kind','TEMPT','warning_seconds',3,'heal_ratio',0.01,'prompt','제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요')),
      (18, 'ELYSIA:G15', '가시 결계', 'BREAK', 'TIME_SECONDS', 326::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (19, 'ELYSIA:G16', '거울 장미', 'REFLECT', 'TIME_SECONDS', 344::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (20, 'ELYSIA:G17', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 357::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (21, 'ELYSIA:G18', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 375::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (22, 'ELYSIA:G19', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 389::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.10,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (23, 'ELYSIA:G20', '가시 결계', 'BREAK', 'TIME_SECONDS', 409::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (24, 'ELYSIA:DECOY',  '환상의 장미', 'REFLECT', 'TIME_SECONDS', 427::numeric, 8::numeric, 12.5::numeric, jsonb_build_object('special_kind','DECOY','omen_seconds',5,'show_seconds',1.5,'shuffle_seconds',6,'damage_ratio',0.01,'corruption_seconds',15,'portrait_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/D01_decoy_clone.webp','portrait_fallback_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/decoy_portrait.webp')),
      (25, 'ELYSIA:G21', '거울 장미', 'REFLECT', 'TIME_SECONDS', 464::numeric, 5::numeric, 0::numeric, jsonb_build_object('reflect_ratio',0.02,'boss_damage_multiplier',0.5)),
      (26, 'ELYSIA:G22', '가슴의 장미', 'WEAK_POINT', 'TIME_SECONDS', 477::numeric, 10::numeric, 0::numeric, jsonb_build_object('x',0.44,'y',0.54,'width',0.12,'height',0.16,'multiplier',2.0,'body_multiplier',1.0)),
      (27, 'ELYSIA:G23', '가시 결계', 'BREAK', 'TIME_SECONDS', 495::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (28, 'ELYSIA:G24', '장미의 갈증', 'ABSORB', 'TIME_SECONDS', 513::numeric, 6::numeric, 0::numeric, jsonb_build_object('heal_ratio',0.5)),
      (29, 'ELYSIA:G25', '두 송이 장미', 'SPLIT_TARGET', 'TIME_SECONDS', 527::numeric, 12::numeric, 0::numeric, jsonb_build_object('targets',jsonb_build_array(jsonb_build_object('key','LEFT_ROSE','label','왼손의 장미','x',0.10,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01),jsonb_build_object('key','RIGHT_ROSE','label','오른손의 장미','x',0.74,'y',0.50,'width',0.16,'height',0.20,'hp_ratio',0.01)),'groggy_seconds',4,'groggy_multiplier',1.2,'unbalanced_efficiency',0.35,'max_difference_percent',30,'success_bonus_damage_ratio',0.02)),
      (30, 'ELYSIA:G26', '가시 결계', 'BREAK', 'TIME_SECONDS', 547::numeric, 10::numeric, 0::numeric, jsonb_build_object('groggy_seconds',6,'groggy_multiplier',1.3,'objective_hp_ratio',0.015,'fail_damage_percent',0.04,'fail_damage_fixed',0)),
      (31, 'ELYSIA:FEAST',  '장미의 만찬', 'REFLECT', 'AFTER_PATTERN',  NULL::numeric, 5::numeric,  0::numeric, jsonb_build_object('special_kind','FEAST','base_heal_ratio',0.03,'per_corrupted_ratio',0.005)),
      (32, 'ELYSIA:FINALE', '장미의 종막', 'REFLECT', 'TIME_REMAINING', 21::numeric,  12::numeric, 0::numeric, jsonb_build_object('special_kind','FINALE','cast_seconds',8,'impact_seconds',4,'damage_display',9999999)),
      (33, 'ELYSIA:ENRAGE', '만개하는 절망', 'ENRAGE', 'HP_RATIO', 0.40::numeric, 2::numeric, 0::numeric, jsonb_build_object('boss_damage_multiplier',1.0,'player_damage_multiplier',1.0))
    ) AS t(ord$r$);
END
$do$;
