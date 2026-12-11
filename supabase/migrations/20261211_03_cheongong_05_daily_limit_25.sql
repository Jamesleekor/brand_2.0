-- 천공 미궁 #05 — 하루 도전 횟수 50 → 25 (2026-12-11 사용자 결정).
-- 규칙 설정(dailyAttemptLimit)만 바꾼다. 채점·층 규칙은 그대로. 다시 실행해도 안전.
UPDATE public.arcade_game_rule_versions rv
SET config = rv.config || jsonb_build_object('dailyAttemptLimit', 25)
FROM public.arcade_games g
WHERE g.id = rv.game_id AND g.code = 'cheongong_05' AND rv.is_active
RETURNING rv.id, rv.version_code, rv.config->>'dailyAttemptLimit' AS daily_attempt_limit;
