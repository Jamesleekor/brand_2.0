-- 편린 원정 적합도 목표치 상향 (2026-12-11)
-- 주속성 목표 14 -> 20, 부속성 목표 8 -> 11.
-- 넘침 상한(1.2배), 특기·대장·부대장 보너스, 등급 경계, 흔적은 그대로 둔다.
--
-- 적용 방식
-- * expedition_settings에 목표치 칸을 추가하고, 주차를 공개할 때 config_snapshot에 기록한다.
-- * 계산 함수는 그 주차의 config_snapshot 값을 읽는다. 값이 없는 과거 주차는 14/8 그대로 계산된다.
-- * 계산 버전 이름(ELEM_70_30_ROLES_V3)은 바꾸지 않는다. 배포된 학생 화면이 이 이름으로
--   역할 슬롯을 켜기 때문에, 이름을 바꾸면 화면 재배포가 필요해진다.
-- * 기존 함수는 문자열 치환으로 고치며, 찾는 문장이 정확히 1번(또는 2번) 나오지 않으면 전체를 중단한다.

alter table public.expedition_settings
  add column if not exists fit_major_target smallint not null default 14,
  add column if not exists fit_minor_target smallint not null default 8;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'expedition_settings_fit_targets_check') then
    alter table public.expedition_settings
      add constraint expedition_settings_fit_targets_check
      check (fit_major_target between 1 and 60 and fit_minor_target between 1 and 60);
  end if;
end $$;

update public.expedition_settings
   set fit_major_target = 20,
       fit_minor_target = 11,
       updated_at = now();

do $$
declare
  v_src text;
  v_new text;
  v_cnt integer;
begin
  ---------------------------------------------------------------------------
  -- 1) 적합도 계산: 주차 config_snapshot의 목표치를 읽는다 (없으면 14/8)
  ---------------------------------------------------------------------------
  v_src := pg_get_functiondef('public._expedition_compute_fit_v1(bigint,text,bigint[])'::regprocedure);

  if position('v_major_target_points' in v_src) > 0 then
    raise notice 'compute_fit already patched';
  else
    select count(*) into v_cnt from regexp_matches(v_src, '/ 14\.0', 'g');
    if v_cnt <> 2 then raise exception 'compute_fit: expected 2 x "/ 14.0", found %', v_cnt; end if;
    select count(*) into v_cnt from regexp_matches(v_src, '/ 8\.0', 'g');
    if v_cnt <> 2 then raise exception 'compute_fit: expected 2 x "/ 8.0", found %', v_cnt; end if;
    select count(*) into v_cnt from regexp_matches(v_src,
      'select w\.fit_formula_version into v_formula\s+from public\.expedition_weeks w where w\.id=v_ws\.week_id;', 'g');
    if v_cnt <> 1 then raise exception 'compute_fit: formula lookup anchor found % times', v_cnt; end if;
    select count(*) into v_cnt from regexp_matches(v_src, '  v_members jsonb := ''\[\]''::jsonb;', 'g');
    if v_cnt <> 1 then raise exception 'compute_fit: declare anchor found % times', v_cnt; end if;

    v_new := regexp_replace(v_src,
      '(  v_members jsonb := ''\[\]''::jsonb;)',
      E'\\1\n  v_major_target_points numeric := 14;\n  v_minor_target_points numeric := 8;');

    v_new := regexp_replace(v_new,
      '(select w\.fit_formula_version into v_formula\s+from public\.expedition_weeks w where w\.id=v_ws\.week_id;)',
      E'select w.fit_formula_version,\n         coalesce(nullif(w.config_snapshot->>''fit_major_target'','''')::numeric,14),\n         coalesce(nullif(w.config_snapshot->>''fit_minor_target'','''')::numeric,8)\n    into v_formula,v_major_target_points,v_minor_target_points\n  from public.expedition_weeks w where w.id=v_ws.week_id;');

    v_new := replace(v_new, '/ 14.0', '/ v_major_target_points');
    v_new := replace(v_new, '/ 8.0', '/ v_minor_target_points');

    -- 결과 JSON에 목표치를 함께 돌려준다 (기존 키는 그대로)
    select count(*) into v_cnt from regexp_matches(v_new, '''fit_cap'',130,', 'g');
    if v_cnt <> 1 then raise exception 'compute_fit: fit_cap key found % times', v_cnt; end if;
    v_new := replace(v_new, '''fit_cap'',130,',
      '''fit_cap'',130,'||E'\n    '||'''fit_major_target'',v_major_target_points,'||E'\n    '||'''fit_minor_target'',v_minor_target_points,');

    execute v_new;
  end if;

  ---------------------------------------------------------------------------
  -- 2) 자동 공개(스케줄러): config_snapshot에 목표치 기록
  ---------------------------------------------------------------------------
  v_src := pg_get_functiondef('brand_expedition_scheduler.publish_week(bigint)'::regprocedure);
  if position('fit_major_target' in v_src) > 0 then
    raise notice 'scheduler publish_week already patched';
  else
    select count(*) into v_cnt from regexp_matches(v_src, '''fit_cap'',130,', 'g');
    if v_cnt <> 1 then raise exception 'publish_week: fit_cap key found % times', v_cnt; end if;
    execute replace(v_src, '''fit_cap'',130,',
      '''fit_cap'',130,'||E'\n        '||'''fit_major_target'',v_settings.fit_major_target,'||E'\n        '||'''fit_minor_target'',v_settings.fit_minor_target,');
  end if;

  ---------------------------------------------------------------------------
  -- 3) 교사 수동 공개: 같은 방식으로 기록
  ---------------------------------------------------------------------------
  v_src := pg_get_functiondef('public.teacher_publish_expedition_week(bigint)'::regprocedure);
  if position('fit_major_target' in v_src) > 0 then
    raise notice 'teacher_publish_expedition_week already patched';
  else
    select count(*) into v_cnt from regexp_matches(v_src, '''fit_cap'',130,', 'g');
    if v_cnt <> 1 then raise exception 'teacher_publish: fit_cap key found % times', v_cnt; end if;
    execute replace(v_src, '''fit_cap'',130,',
      '''fit_cap'',130,'||E'\n        '||'''fit_major_target'',v_settings.fit_major_target,'||E'\n        '||'''fit_minor_target'',v_settings.fit_minor_target,');
  end if;
end $$;
