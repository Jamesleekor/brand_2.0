-- B.R.A.N.D 2.0 — 엘리제아 3페이즈 「광폭화」 음악 전환 (2026-12-12)
-- 중계 화면의 광폭화 BGM은 ENRAGE 패턴이 실행되어야(enrage_active) 바뀐다.
-- 「엘리제아 패턴 세트 넣기」는 ELYSIA:* 이외 패턴을 모두 끄므로, 세트 안에 광폭화 패턴을 하나 추가한다.
--  · 3페이즈 진입 체력(40%)에 맞춰 HP_RATIO 0.40에서 실행
--  · 보스/학생 피해 배율은 1.0 → 전투 수치는 그대로, 음악과 「광폭화」 알림만 바뀐다
-- 함수 본문 중 해당 한 곳만 교체한다 (brand_backup.replace_once: 백업 후 교체, 이미 적용됐으면 건너뜀).

select brand_backup.replace_once(
  'public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure,
  'ELYSIA_ENRAGE_BGM',
  $n$'damage_display',9999999))
    ) AS t(ord$n$,
  $r$'damage_display',9999999)),
      (7, 'ELYSIA:ENRAGE', '만개하는 절망', 'ENRAGE', 'HP_RATIO', 0.40::numeric, 2::numeric, 0::numeric, /* ELYSIA_ENRAGE_BGM */ jsonb_build_object('boss_damage_multiplier',1.0,'player_damage_multiplier',1.0))
    ) AS t(ord$r$
);
