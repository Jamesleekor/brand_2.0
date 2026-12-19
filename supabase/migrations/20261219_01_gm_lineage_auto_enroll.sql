-- [이미 운영 DB에 적용됨 · 2026-12-19 · gm_auto_enroll_records_lineage] 다시 실행하지 마세요. 기록 보관용입니다.
-- 그랜드마스터 전직(PASSED) 시 기록실 계보(GRANDMASTER_ROLL)에 자동 등재. 실패해도 전직은 막지 않는다.
create function public._gm_enroll_lineage() returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare v_s public.students%rowtype; v_year integer; v_order integer; v_day date; v_label text; v_ins text;
begin
  if new.status <> 'PASSED' or old.status = 'PASSED' then return new; end if;
  if not public.is_official_participant(new.student_id) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('records_grandmaster_roll'));
  select * into v_s from public.students where id = new.student_id;
  select school_year into v_year from public.classrooms where id = new.classroom_id;
  v_day := (coalesce(new.promoted_at, now()) at time zone 'Asia/Seoul')::date;
  v_label := extract(year from v_day)::int || '년 ' || extract(month from v_day)::int || '월 ' || extract(day from v_day)::int || '일';
  v_ins := nullif(btrim(replace(replace(new.inscription->>'name','「',''),'」','')), '');
  select coalesce(max((metadata->>'attained_order')::int),0) + 1 into v_order
    from public.records_historical_entries where hall_key='PIONEERS' and record_type='GRANDMASTER_ROLL' and status='ACTIVE';
  insert into public.records_historical_entries(record_key,hall_key,record_type,title,subject_kind,subject_display_name,subject_brand_name,
    subject_student_id,school_year,period_label,occurred_on,source_kind,source_ref,metadata,status,sort_order)
  values ('GRANDMASTER_ROLL_' || coalesce(v_year, extract(year from v_day)::int) || '_STUDENT_' || new.student_id,'PIONEERS','GRANDMASTER_ROLL','역대 그랜드마스터 명예록','STUDENT',
    v_s.name, v_s.brand_name, new.student_id, coalesce(v_year, extract(year from v_day)::int), v_label, v_day,'PRODUCTION_SNAPSHOT','grandmaster_trials:' || new.id,
    jsonb_strip_nulls(jsonb_build_object('attained_on', v_day, 'attained_order', v_order, 'lineage_not_ranking', true, 'inscription_name', v_ins)),
    'ACTIVE', 119 + v_order)
  on conflict (record_key) do nothing;
  return new;
exception when others then
  raise warning '[GM_LINEAGE] trial % enroll failed: %', new.id, sqlerrm;
  return new;
end $f$;
revoke all on function public._gm_enroll_lineage() from public, anon, authenticated;
create trigger trg_gm_enroll_lineage after update of status on public.grandmaster_trials
  for each row execute function public._gm_enroll_lineage();
