-- 주문 각인: 지원자가 각인 인원보다 적으면 바로 실패 (INSCRIPTION_SHORTAGE_20261224)
-- 2026-12-24 운영 서버에 이미 적용됨(기록용). 다시 실행해도 안전함(이미 들어 있으면 건너뜀).
-- · 모집이 끝났을 때 지원자(공격 막힌 학생 제외) < 각인 인원 → FAILED / NOT_ENOUGH_VOLUNTEERS (0명은 기존 NO_VOLUNTEERS)
-- · '선생님이 선택' 방식에서도 고르는 시간을 기다리지 않음
-- · 타락 대상은 기존 0명일 때와 같이 참가자 전체 중 무작위
DO $mig$
DECLARE d text; o text; n text;
BEGIN
  SET LOCAL lock_timeout = '5s';
  d := pg_get_functiondef('public.raid_inscription_draw(bigint)'::regprocedure);
  IF position('INSCRIPTION_SHORTAGE_20261224' IN d) = 0 THEN
    o := E'  WITH cand AS (\n';
    n := E'  /*INSCRIPTION_SHORTAGE_20261224:draw*/\n  SELECT count(*) INTO v_count\n    FROM public.raid_inscription_entries e JOIN public.raid_participants p ON p.id = e.participant_id\n   WHERE e.session_id = v_s.id AND NOT COALESCE(p.attack_blocked, false);\n  IF v_count < v_planned THEN\n    PERFORM public.raid_inscription_resolve(v_s.id, ''FAILED'', CASE WHEN v_count = 0 THEN ''NO_VOLUNTEERS'' ELSE ''NOT_ENOUGH_VOLUNTEERS'' END);\n    RETURN;\n  END IF;\n' || o;
    IF (length(d)-length(replace(d,o,'')))/length(o) <> 1 THEN RAISE EXCEPTION 'draw anchor mismatch'; END IF;
    EXECUTE replace(d,o,n);
  END IF;
  d := pg_get_functiondef('public.raid_inscription_advance(bigint)'::regprocedure);
  IF position('INSCRIPTION_SHORTAGE_20261224' IN d) = 0 THEN
    o := 'AND (v_s.teacher_pick IS NOT NULL';
    n := E'AND (v_s.teacher_pick IS NOT NULL\n                        /*INSCRIPTION_SHORTAGE_20261224:advance*/\n                        OR (SELECT count(*) FROM public.raid_inscription_entries e JOIN public.raid_participants p ON p.id = e.participant_id\n                             WHERE e.session_id = v_s.id AND NOT COALESCE(p.attack_blocked, false))\n                           < GREATEST(1, LEAST(12, COALESCE((v_cfg->>''player_count'')::integer, 8)))';
    IF (length(d)-length(replace(d,o,'')))/length(o) <> 1 THEN RAISE EXCEPTION 'advance anchor mismatch'; END IF;
    EXECUTE replace(d,o,n);
  END IF;
END $mig$;
