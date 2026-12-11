-- B.R.A.N.D 2.0 — 환상의 장미 분신 얼굴 그림 (2026-12-11)
-- 엘리제아 패턴 세트의 「환상의 장미」 설정에 분신 얼굴 그림 주소(portrait_url)를 넣는다. 중계 화면이 이 그림으로 분신 6명을 그린다.
SELECT brand_backup.replace_once('public.teacher_apply_raid_special_pattern_set(bigint)'::regprocedure, $m$'portrait_url'$m$,
$n$jsonb_build_object('special_kind','DECOY','show_seconds',1.5,'shuffle_seconds',6,'damage_ratio',0.01,'corruption_seconds',15)$n$,
$r$jsonb_build_object('special_kind','DECOY','show_seconds',1.5,'shuffle_seconds',6,'damage_ratio',0.01,'corruption_seconds',15,'portrait_url','https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/decoy_portrait.webp')$r$);
