-- B.R.A.N.D 2.0 — 주문 각인 제한 시간 20초 고정 (2026-11-19)
-- 난이도(쉬움·보통·어려움·직접 설정/극한)와 상관없이 제한 시간은 항상 20초.
-- 난이도는 글자 수와 키 개수(G·H)로만 올라간다. 이미 적용된 곳은 SKIP(여러 번 실행해도 안전).

INSERT INTO brand_backup.function_snapshots(snapshot_label, signature, definition, definition_md5)
SELECT '20261119_inscription_fixed_time', p.oid::regprocedure::text, pg_get_functiondef(p.oid), md5(pg_get_functiondef(p.oid))
FROM pg_proc p
WHERE p.oid IN ('public.raid_inscription_profile(text)'::regprocedure,
                'public.raid_inscription_effective_config(bigint)'::regprocedure,
                'public.teacher_save_raid_inscription_config(bigint,jsonb)'::regprocedure)
  AND NOT EXISTS (SELECT 1 FROM brand_backup.function_snapshots s
                  WHERE s.snapshot_label = '20261119_inscription_fixed_time' AND s.signature = p.oid::regprocedure::text);

-- 1) 난이도 기본값: 보통 22초 → 20초, 어려움 26초 → 20초 (쉬움은 원래 20초)
SELECT brand_backup.replace_once('public.raid_inscription_profile(text)'::regprocedure, '/*INSCRIPTION:time20_normal*/',
  $n$'time_limit_ms',22000$n$,
  $r$'time_limit_ms',20000 /*INSCRIPTION:time20_normal*/$r$);
SELECT brand_backup.replace_once('public.raid_inscription_profile(text)'::regprocedure, '/*INSCRIPTION:time20_hard*/',
  $n$'time_limit_ms',26000$n$,
  $r$'time_limit_ms',20000 /*INSCRIPTION:time20_hard*/$r$);

-- 2) 직접 설정(극한 16글자 포함)도 시간 입력을 받지 않고 20초로 저장
SELECT brand_backup.replace_once('public.teacher_save_raid_inscription_config(bigint,jsonb)'::regprocedure, '/*INSCRIPTION:time20_save*/',
  $n$v_ms := ROUND(COALESCE(NULLIF(v_p->>'time_limit_seconds', '')::numeric, (v_pre->>'time_limit_ms')::numeric / 1000.0) * 1000)::integer;$n$,
  $r$v_ms := 20000; /*INSCRIPTION:time20_save*/ -- 제한 시간은 난이도와 상관없이 20초 고정$r$);

-- 3) 실제로 쓰는 값도 항상 20초(예전에 다른 값으로 저장된 설정이 있어도)
SELECT brand_backup.replace_once('public.raid_inscription_effective_config(bigint)'::regprocedure, '/*INSCRIPTION:time20_effective*/',
  $n$'time_limit_ms', v_cfg.time_limit_ms$n$,
  $r$'time_limit_ms', 20000 /*INSCRIPTION:time20_effective*/$r$);

UPDATE public.raid_inscription_configs SET time_limit_ms = 20000, updated_at = now() WHERE time_limit_ms <> 20000;
