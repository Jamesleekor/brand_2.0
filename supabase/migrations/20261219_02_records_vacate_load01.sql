-- [이미 운영 DB에 적용됨 · 2026-12-19 · records_first_gold_100000_vacate_load01] 다시 실행하지 마세요. 기록 보관용입니다.
-- '최초 GOLD 100,000 도달'을 부하 시험 계정 LOAD01이 자동으로 차지한 것을 공석으로 되돌리고,
-- 시험 학급(B.R.A.N.D TEST / B.R.A.N.D LOADTEST)은 이 기록의 후보에서 제외한다.
do $mig$
declare v_def text; v_new text; v_n integer;
begin
  v_def := pg_get_functiondef('brand_runtime_internal.sync_empty_thrones_for_source(text)'::regprocedure);
  v_new := regexp_replace(v_def, '(where public\.is_official_participant\(s\.id\))(\s*\), candidates as \()',
    E'\\1\n        and c.name not in (''B.R.A.N.D TEST'',''B.R.A.N.D LOADTEST'')\\2');
  if v_new = v_def then raise exception 'sync_empty_thrones_for_source: 예상한 위치를 찾지 못했습니다.'; end if;
  execute v_new;
  update public.records_historical_entries
     set subject_kind='EMPTY_THRONE',subject_display_name='아직 주인이 없는 자리',subject_brand_name=null,subject_student_id=null,
         school_year=null,period_label=null,occurred_on=null,value_primary=100000,denominator=null,comparison_value=100000,
         source_kind='CURATED',source_ref=null,metadata=jsonb_build_object('unclaimed',true),updated_at=now()
   where record_key='PIONEER_FIRST_GOLD_100000_EMPTY' and subject_display_name='LOAD01';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'LOAD01 기록이 예상과 다릅니다 (%).', v_n; end if;
end $mig$;
