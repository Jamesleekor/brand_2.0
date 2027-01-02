-- 그랜드마스터 업적 정리 (2027-01-02 담임 요청)
--  LEGACY-001 BV헌터(최초 달성 부희주) / LEGACY-002 BV마스터(최초 달성 김서영), 달성일 = 전직일
--  앞으로 시련에서 등록하는 업적도 이름에 학생 이름을 넣지 않고, 전직일에 설계자가 최초 달성자가 된다.

-- 시련이 자동으로 만들었던 중복 업적(사용 중지)은 기록 보존을 위해 지우지 않고 번호만 비켜 둔다.
UPDATE public.achievements SET achievement_uid = 'RETIRED-002' WHERE id = 201 AND classroom_id = 1 AND achievement_uid = 'LEGACY-001' AND NOT is_active;
UPDATE public.achievements SET achievement_uid = 'RETIRED-001' WHERE id = 202 AND classroom_id = 1 AND achievement_uid = 'LEGACY-002' AND NOT is_active;

WITH moved AS (
  UPDATE public.achievements a SET achievement_uid = v.new_uid
  FROM (VALUES (199, 'CHAL-016', 'LEGACY-001', 'BV헌터'), (200, 'CHAL-017', 'LEGACY-002', 'BV마스터')) v(id, old_uid, new_uid, nm)
  WHERE a.id = v.id AND a.classroom_id = 1 AND a.achievement_uid = v.old_uid AND a.name = v.nm
  RETURNING a.id, v.old_uid, v.new_uid
)
INSERT INTO public.achievement_master_events(classroom_id, achievement_id, event_type, reason, before_data, after_data)
SELECT 1, id, 'UPDATE', '그랜드마스터 업적 ID를 LEGACY로 변경(2027-01-02 담임 요청)',
  jsonb_build_object('achievement_uid', old_uid), jsonb_build_object('achievement_uid', new_uid) FROM moved;

-- 부희주: BV헌터 달성일을 전직일로
UPDATE public.student_achievements sa SET achieved_at = t.promoted_at
FROM public.grandmaster_trials t
WHERE sa.id = 1473 AND sa.student_id = 12 AND sa.achievement_id = 199 AND t.id = 3 AND t.student_id = 12;

-- 김서영: 중복 업적에 걸려 있던 보유 기록(칭호 장착 포함)을 BV마스터로 옮기고 달성일을 전직일로
UPDATE public.student_achievements sa SET achievement_id = 200, achieved_at = t.promoted_at
FROM public.grandmaster_trials t
WHERE sa.id = 1474 AND sa.student_id = 3 AND sa.achievement_id = 201 AND t.id = 4 AND t.student_id = 3
  AND NOT EXISTS (SELECT 1 FROM public.student_achievements x WHERE x.student_id = 3 AND x.achievement_id = 200 AND NOT x.is_revoked);

-- 이미 보유하게 됐으므로 대기 중이던 김서영의 BV마스터 신청은 승인으로 정리
UPDATE public.achievement_applications SET status = 'APPROVED', evaluated_at = now(), granted_student_achievement_id = 1474
WHERE id = 1875 AND student_id = 3 AND achievement_id = 200 AND status = 'PENDING_REVIEW';

UPDATE public.grandmaster_trials SET created_achievement_id = 199, updated_at = now() WHERE id = 3 AND created_achievement_id = 202;
UPDATE public.grandmaster_trials SET created_achievement_id = 200, updated_at = now() WHERE id = 4 AND created_achievement_id = 201;

UPDATE public.achievements SET condition_text = replace(condition_text, '자신의 이름을 딴 업적 하나를', '자신만의 업적 하나를')
WHERE classroom_id = 1 AND achievement_uid = 'CHAL-015';

-- 앞으로의 등록 규칙
CREATE FUNCTION pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $patch$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
  IF (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 THEN RAISE EXCEPTION 'patch anchor mismatch in %: [%]', p_fn, left(p_old, 60); END IF;
  EXECUTE replace(v_def, p_old, p_new);
END $patch$;
SELECT pg_temp.patch_fn('public._gm_promote(bigint)', '자신의 이름을 딴 업적 하나를', '자신만의 업적 하나를');
SELECT pg_temp.patch_fn(p.oid::regprocedure, '나의 이름을 딴 업적을 설계하는', '나만의 업적을 설계하는') FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = '_gm_start_trial';
SELECT pg_temp.patch_fn('public.teacher_register_gm_achievement(bigint,achievement_grade)',
  $a$select count(*) + 1 into v_n from public.achievements where classroom_id = t.classroom_id and achievement_uid like 'LEGACY-%';$a$,
  $b$select coalesce(max(substring(achievement_uid from '^LEGACY-([0-9]+)$')::integer), 0) + 1 into v_n from public.achievements where classroom_id = t.classroom_id;$b$);
SELECT pg_temp.patch_fn('public.teacher_register_gm_achievement(bigint,achievement_grade)',
  'reward_gold, reward_bv, reward_crystal, is_active, sort_order,', 'reward_gold, reward_bv, reward_crystal, achievement_score, is_active, sort_order,');
SELECT pg_temp.patch_fn('public.teacher_register_gm_achievement(bigint,achievement_grade)',
  $a$'QUALITATIVE', 0, 0, 0, true,$a$, $b$'QUALITATIVE', 0, 0, 0, case when p_grade::text = '초월' then 72 else 0 end, true,$b$);
SELECT pg_temp.patch_fn('public.teacher_register_gm_achievement(bigint,achievement_grade)',
  $a$  insert into public.grandmaster_trial_events($a$,
  $b$  -- 설계자가 전직한 날의 최초 달성자로 남는다.
  update public.student_achievements set achieved_at = t.promoted_at
  where student_id = t.student_id and achievement_id = v_ach_id and not is_revoked and t.promoted_at is not null;
  insert into public.grandmaster_trial_events($b$);

-- 검증: 하나라도 다르면 전체가 취소된다.
DO $$
DECLARE v text;
BEGIN
  SELECT string_agg(a.achievement_uid || ' ' || a.name || ' ' || f.name || ' ' || f.d, ' / ' ORDER BY a.achievement_uid) INTO v
  FROM public.achievements a CROSS JOIN LATERAL (
    SELECT s.name, to_char(sa.achieved_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') d FROM public.student_achievements sa JOIN public.students s ON s.id = sa.student_id
    WHERE sa.achievement_id = a.id AND NOT sa.is_revoked ORDER BY sa.achieved_at LIMIT 1) f
  WHERE a.classroom_id = 1 AND a.achievement_uid LIKE 'LEGACY-%' AND a.is_active;
  IF v IS DISTINCT FROM 'LEGACY-001 BV헌터 부희주 2026-12-22 / LEGACY-002 BV마스터 김서영 2026-12-30' THEN RAISE EXCEPTION 'unexpected: %', v; END IF;
END $$;
