-- =====================================================================
-- 20261207_01_grandmaster_trials.sql
-- 그랜드마스터의 시련 (12월 엔딩)
--
-- 1) BV 100,000 도달 = 그랜드마스터 '자격'. 시련 3개(기억·각인·정점)를 모두 통과해야 전직.
-- 2) 22티어 이름·기준값과 calculate_tier_from_bv는 바꾸지 않는다.
--    effective_tier()가 "시련 미통과면 그랜드마스터 대신 천상의 마스터"를 한 겹 얹는다.
-- 3) 기존 함수 3개는 문자열 치환으로 해당 부분만 바꾼다(치환 횟수가 다르면 중단).
-- 4) 마감: 2026-12-31 23:59:59 KST. 이후 IN_PROGRESS → FAILED_FINAL.
-- 5) 전직 순번은 2023년 그랜드마스터 6명 이후로 이어서 센다(첫 전직자 = 일곱 번째).
--
-- production 적용 이력(2026-12-07, Supabase MCP): 같은 내용을 3개로 나눠 적용함
--   grandmaster_trials_a_schema_tier_20261207 / _b_engine_20261207 / _c_rpc_20261207
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. 테이블
-- ---------------------------------------------------------------------
create table if not exists public.grandmaster_trials (
  id bigserial primary key,
  classroom_id integer not null references public.classrooms(id),
  student_id integer not null unique references public.students(id),
  started_at timestamptz not null,
  deadline_at timestamptz not null default '2026-12-31 23:59:59+09',
  status text not null default 'IN_PROGRESS'
    check (status in ('IN_PROGRESS','PASSED','FAILED_FINAL')),
  memory_passed_at timestamptz,
  inscription_passed_at timestamptz,
  inscription jsonb,
  apex_passed_at timestamptz,
  apex_evidence jsonb,
  promoted_at timestamptz,
  created_achievement_id integer references public.achievements(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.grandmaster_trials is
  '그랜드마스터의 시련. 학생당 1행. BV 100,000 최초 도달 시각이 started_at. 7일 단위 시련 주간, 통과한 시련은 유지.';

create table if not exists public.grandmaster_trial_events (
  id bigserial primary key,
  trial_id bigint not null references public.grandmaster_trials(id),
  event_type text not null check (event_type in
    ('STARTED','MEMORY_ATTEMPT','INSCRIPTION_REVIEW','APEX_REACHED','PROMOTED','EXPIRED','TEACHER_CORRECTION','ACHIEVEMENT_REGISTERED')),
  week_no integer,
  result text check (result in ('PASS','FAIL') or result is null),
  score integer,
  set_no integer,
  detail jsonb,
  actor_user_id uuid,
  created_at timestamptz not null default now()
);
comment on table public.grandmaster_trial_events is
  '그랜드마스터의 시련 append-only 기록. 정정은 TEACHER_CORRECTION 행을 추가하고 기존 행은 고치지 않는다.';
create index if not exists idx_gm_trial_events_trial on public.grandmaster_trial_events(trial_id, event_type, week_no);

alter table public.grandmaster_trials enable row level security;
alter table public.grandmaster_trial_events enable row level security;
-- 정책 없음: 직접 읽기/쓰기 불가, 아래 RPC로만 접근.
revoke all on public.grandmaster_trials from anon, authenticated;
revoke all on public.grandmaster_trial_events from anon, authenticated;

alter table public.achievements add column if not exists origin_quote text;
comment on column public.achievements.origin_quote is '각인 업적의 "업적 설명 아래 한 문장"(유래 문구).';

-- ---------------------------------------------------------------------
-- B. 티어 판정
-- ---------------------------------------------------------------------
create or replace function public.effective_tier(p_student_id integer, p_bv bigint)
returns text
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select case
    when public.calculate_tier_from_bv(p_bv) = '그랜드마스터'
     and not exists (
       select 1 from public.grandmaster_trials t
        where t.student_id = p_student_id and t.status = 'PASSED')
    then '천상의 마스터'
    else public.calculate_tier_from_bv(p_bv)
  end;
$$;
comment on function public.effective_tier(integer,bigint) is
  '실제 티어. BV 기준 티어가 그랜드마스터여도 시련을 통과(PASSED)하지 않았으면 천상의 마스터.';

-- 기존 함수의 정확한 부분만 치환하는 도우미(마이그레이션 중에만 사용)
create or replace function pg_temp._gm_patch_function(p_sig text, p_old text, p_new text, p_expected integer)
returns void language plpgsql as $$
declare d text; n integer;
begin
  d := pg_get_functiondef(p_sig::regprocedure);
  n := (length(d) - length(replace(d, p_old, ''))) / length(p_old);
  if n <> p_expected then
    raise exception 'patch % : expected % occurrence(s) of [%], found %', p_sig, p_expected, p_old, n;
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- B-1. 티어 저장 트리거: calculate_tier_from_bv(NEW.bv) 2곳 → effective_tier
select pg_temp._gm_patch_function(
  'public.sync_student_cached_tier_from_wallet()',
  'public.calculate_tier_from_bv(NEW.bv)',
  'public.effective_tier(NEW.student_id, NEW.bv)', 2);

-- B-2. 편린 모집 티어 조건
select pg_temp._gm_patch_function(
  'public.character_requirement_met(integer,bigint)',
  'public.calculate_tier_from_bv(COALESCE(v_bv,0))',
  'public.effective_tier(p_student_id, COALESCE(v_bv,0))', 1);

-- B-3. RANK-007(초월자) 증빙: BV 도달일이 아니라 전직일 기준
select pg_temp._gm_patch_function(
  'public._achievement_helper_rank_evidence_v5(integer,text)',
  '  with crossings as (',
  $patch$  if v_uid='RANK-007' then
    select (t.promoted_at at time zone 'Asia/Seoul')::date
      into v_target_cross_date
      from public.grandmaster_trials t
     where t.student_id=p_student_id and t.status='PASSED';
    select min((t.promoted_at at time zone 'Asia/Seoul')::date)
      into v_first_cross_date
      from public.grandmaster_trials t
      join public.students s on s.id=t.student_id
     where t.status='PASSED'
       and s.classroom_id=(select classroom_id from public.students where id=p_student_id)
       and s.transferred_at is null
       and coalesce(s.is_test_account,false)=false;
    select string_agg(coalesce(nullif(s.brand_name,''),s.name),' · ' order by s.id)
      into v_first_student_names
      from public.grandmaster_trials t
      join public.students s on s.id=t.student_id
     where t.status='PASSED'
       and (t.promoted_at at time zone 'Asia/Seoul')::date=v_first_cross_date
       and s.classroom_id=(select classroom_id from public.students where id=p_student_id);
    return jsonb_build_object(
      'available',true,'source','HELPER_V5_RANK','metric_code',v_uid,
      'measured_value',v_current_bv,'target_value',v_threshold,'op','>=',
      'result',case when v_target_cross_date is null then 'FAIL'
                    when v_target_cross_date=v_first_cross_date then 'PASS' else 'FAIL' end,
      'details',jsonb_build_array(
        jsonb_build_object('label','대상 티어','value',v_target_name),
        jsonb_build_object('label','본인 전직일','value',v_target_cross_date),
        jsonb_build_object('label','학급 최초 전직일','value',v_first_cross_date),
        jsonb_build_object('label','공동 최초 전직자','value',v_first_student_names)),
      'verification_mode','SYSTEM_RECORD',
      'record_sections',jsonb_build_array('OVERVIEW','ECONOMY'),
      'note','그랜드마스터는 BV 100,000 도달 후 「그랜드마스터의 시련」을 모두 통과해 전직한 날을 기준으로 판정합니다.');
  end if;

  with crossings as ($patch$, 1);

-- ---------------------------------------------------------------------
-- C. 내부 도우미
-- ---------------------------------------------------------------------
create or replace function public._gm_week_no(p_started timestamptz, p_at timestamptz default now())
returns integer language sql immutable as $$
  select floor(extract(epoch from (p_at - p_started)) / 604800)::integer + 1;
$$;

create or replace function public._gm_kst_label(p_at timestamptz)
returns text language sql immutable as $$
  select to_char(p_at at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일" HH24"시" MI"분"');
$$;

create or replace function public._gm_send_mail(p_student_id integer, p_title text, p_body text, p_trial_id bigint default null)
returns bigint
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare v_classroom integer; v_teacher uuid; v_id bigint;
begin
  select s.classroom_id, c.teacher_user_id into v_classroom, v_teacher
    from public.students s left join public.classrooms c on c.id = s.classroom_id
   where s.id = p_student_id;
  if v_classroom is null then return null; end if;
  insert into public.mail_messages(message_uid, classroom_id, recipient_id, sender_type, sender_user_id,
                                   title, body, message_type, sender_name)
  values ('MSG_GM_' || extract(epoch from now())::bigint || '_' || substring(md5(random()::text) from 1 for 5),
          v_classroom, p_student_id, 'TEACHER', v_teacher, p_title, p_body, 'TEACHER_MESSAGE', 'B.R.A.N.D 운영국')
  returning id into v_id;
  return v_id;
end $$;

-- 이번 시련 주간에 해당 시도가 이미 있는지(정정으로 무효 처리된 시도는 제외)
create or replace function public._gm_attempt_used(p_trial_id bigint, p_event_type text, p_week_no integer)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select exists (
    select 1 from public.grandmaster_trial_events e
     where e.trial_id = p_trial_id and e.event_type = p_event_type and e.week_no = p_week_no
       and not exists (
         select 1 from public.grandmaster_trial_events v
          where v.trial_id = p_trial_id and v.event_type = 'TEACHER_CORRECTION'
            and v.detail->>'action' = 'VOID_ATTEMPT'
            and (v.detail->>'voided_event_id')::bigint = e.id));
$$;

-- 랭킹 페이지(get_classroom_ranking_v2)와 같은 규칙으로 계산한 '최근 7일 +BV'
create or replace function public._gm_weekly_deltas(p_classroom_id integer, p_at timestamptz default now())
returns table(student_id integer, weekly_delta bigint)
language sql stable security definer set search_path to 'public', 'pg_temp'
as $$
  with scope as (
    select s.id as student_id, coalesce(w.bv,0)::bigint as current_bv
      from public.students s
      left join public.wallets w on w.student_id = s.id
     where s.classroom_id = p_classroom_id
       and s.transferred_at is null
       and s.role::text in ('STUDENT','STUDENT_LEADER','GUARD')
       and not coalesce(s.is_test_account,false)
  )
  select sc.student_id,
         (sc.current_bv - coalesce(
            (select t.balance_after::bigint from public.transactions t
              where t.student_id = sc.student_id and t.value_token = 'BV'
                and t.created_at <= p_at - interval '7 days'
              order by t.created_at desc, t.id desc limit 1),
            sc.current_bv - coalesce((select sum(t.amount)::bigint from public.transactions t
                                       where t.student_id = sc.student_id and t.value_token = 'BV'
                                         and t.created_at > p_at - interval '7 days'), 0)
          ))::bigint as weekly_delta
    from scope sc;
$$;

-- ---------------------------------------------------------------------
-- D. 시련 시작 (BV 100,000 최초 도달)
-- ---------------------------------------------------------------------
create or replace function public._gm_start_trial(p_student_id integer, p_started_at timestamptz default now())
returns bigint
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_s public.students%rowtype;
  v_trial_id bigint;
  v_deadline timestamptz := '2026-12-31 23:59:59+09';
  v_body text;
begin
  if p_started_at > v_deadline then return null; end if;
  select * into v_s from public.students where id = p_student_id;
  if v_s.id is null or v_s.transferred_at is not null or coalesce(v_s.is_test_account,false)
     or v_s.role::text not in ('STUDENT','STUDENT_LEADER','GUARD') then
    return null;
  end if;
  if exists (select 1 from public.grandmaster_trials where student_id = p_student_id) then
    return null;
  end if;

  insert into public.grandmaster_trials(classroom_id, student_id, started_at, deadline_at)
  values (v_s.classroom_id, p_student_id, p_started_at, v_deadline)
  returning id into v_trial_id;

  insert into public.grandmaster_trial_events(trial_id, event_type, week_no, detail)
  values (v_trial_id, 'STARTED', 1, jsonb_build_object('started_at', p_started_at));

  v_body := v_s.name || ' 모험가님, 브랜드가치 100,000에 도달한 것을 축하합니다.' || E'\n'
    || '하지만 그랜드마스터는 숫자만으로 오르는 자리가 아닙니다. 지금 이 순간부터 「그랜드마스터의 시련」이 시작됩니다.' || E'\n\n'
    || '세 개의 시련' || E'\n'
    || '① 기억의 시련: 이 세계의 역사와 규칙을 묻는 10문제 중 8문제 이상을 맞히세요. 시련 주간마다 한 번 응시할 수 있습니다. 응시는 선생님께 신청하면 수업 종료 후 정해진 시간에 치러집니다.' || E'\n'
    || '② 각인의 시련: 나의 이름을 딴 업적을 설계하는 「각인 설계서」를 써서 제출하세요. 시련 주간마다 한 번 낼 수 있고, 기준을 하나라도 채우지 못하면 반려됩니다.' || E'\n'
    || '③ 정점의 시련: 랭킹 페이지의 「최근 7일 +BV」가 우리 반 1위가 되는 순간을 만드세요. 공동 1위도 인정합니다. 그 순간은 운영국이 자동으로 기록합니다.' || E'\n\n'
    || '이 내용을 다른 사람들과 공유할 지 비밀로 할 지는 당신의 자유입니다.' || E'\n\n'
    || '규칙' || E'\n'
    || '· 1주차 시련 주간: ' || public._gm_kst_label(p_started_at) || ' ~ ' || public._gm_kst_label(p_started_at + interval '7 days') || '. 그 뒤로 7일씩 이어집니다.' || E'\n'
    || '· 통과한 시련은 사라지지 않습니다. 실패한 시련은 다음 주에 한 번 더 도전합니다.' || E'\n'
    || '· 마감: 12월 31일 23시 59분. 그때까지 세 시련을 모두 넘지 못하면, 당신의 이야기는 「천상의 마스터」로 마무리됩니다.' || E'\n\n'
    || '세 시련을 모두 넘는 순간 최종 티어인 그랜드마스터로 전직합니다. 그 보상으로 초월 업적 「세계의 각인자」와 함께, 당신의 이름을 딴 업적이 이 세계에 영원히 새겨집니다. 무운을 빕니다.' || E'\n'
    || '— B.R.A.N.D 운영국';

  perform public._gm_send_mail(p_student_id, '그랜드마스터의 시련 안내', v_body, v_trial_id);

  perform public.broadcast_global_alert(
    v_s.classroom_id, 'GENERAL'::public.global_alert_category,
    '⚔️ ' || v_s.name || '님의 그랜드마스터로 전직하기 위한 시련 기간이 시작됩니다.',
    '⚔️', p_student_id, 'GRANDMASTER_TRIAL', v_trial_id, 48);

  return v_trial_id;
end $$;

create or replace function public._gm_wallet_bv_trigger()
returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  if NEW.bv >= 100000 and (TG_OP = 'INSERT' or coalesce(OLD.bv,0) < 100000) then
    begin
      perform public._gm_start_trial(NEW.student_id, now());
    exception when others then
      -- 시련 시작 처리 실패가 BV 지급 자체를 막지 않게 한다(티어는 effective_tier가 계속 막는다).
      raise warning 'grandmaster trial start failed for student %: %', NEW.student_id, sqlerrm;
    end;
  end if;
  return NEW;
end $$;

drop trigger if exists trg_wallet_gm_trial_start on public.wallets;
create trigger trg_wallet_gm_trial_start
  after insert or update of bv on public.wallets
  for each row execute function public._gm_wallet_bv_trigger();

-- ---------------------------------------------------------------------
-- E. 결과 우편 · 전직
-- ---------------------------------------------------------------------
create or replace function public._gm_remaining_label(p_trial public.grandmaster_trials)
returns text language sql stable as $$
  select coalesce(nullif(concat_ws(', ',
           case when p_trial.memory_passed_at is null then '기억의 시련' end,
           case when p_trial.inscription_passed_at is null then '각인의 시련' end,
           case when p_trial.apex_passed_at is null then '정점의 시련' end), ''), '없음');
$$;

create or replace function public._gm_result_mail(p_trial_id bigint, p_trial_name text, p_pass boolean, p_extra text default null)
returns void
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  t public.grandmaster_trials%rowtype; v_name text; v_week integer; v_next timestamptz; v_body text;
begin
  select * into t from public.grandmaster_trials where id = p_trial_id;
  select name into v_name from public.students where id = t.student_id;
  v_week := public._gm_week_no(t.started_at, now());
  v_next := t.started_at + (v_week * interval '7 days');
  if p_pass then
    v_body := v_name || ' 모험가님, ' || p_trial_name || '을 통과했습니다.' || coalesce(' (' || p_extra || ')', '') || E'\n'
      || '남은 시련: ' || public._gm_remaining_label(t) || '. 마감(12월 31일 23시 59분)까지 '
      || greatest(0, ceil(extract(epoch from (t.deadline_at - now())) / 86400))::int || '일 남았습니다.' || E'\n'
      || '— B.R.A.N.D 운영국';
    perform public._gm_send_mail(t.student_id, '[시련 통과] ' || p_trial_name, v_body, p_trial_id);
  else
    v_body := v_name || ' 모험가님, 이번 주 ' || p_trial_name || '은 통과하지 못했습니다.' || coalesce(' (' || p_extra || ')', '') || E'\n'
      || case when v_next <= t.deadline_at
              then '다음 도전은 ' || public._gm_kst_label(v_next) || '부터 할 수 있습니다.'
              else '이번이 마지막 기회였습니다.' end || E'\n'
      || '— B.R.A.N.D 운영국';
    perform public._gm_send_mail(t.student_id, '[시련 결과] ' || p_trial_name, v_body, p_trial_id);
  end if;
end $$;

create or replace function public._gm_promote(p_trial_id bigint)
returns void
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  t public.grandmaster_trials%rowtype;
  v_s public.students%rowtype;
  v_order integer;
  v_lineage integer;
  v_ach_world integer; v_ach_rank7 integer;
  v_bv bigint;
  v_ach_name text;
  v_ordinal text;
  c_prior_grandmasters constant integer := 6;  -- 2023년에 등장한 그랜드마스터 수
begin
  select * into t from public.grandmaster_trials where id = p_trial_id for update;
  if t.status <> 'IN_PROGRESS' or t.memory_passed_at is null or t.inscription_passed_at is null
     or t.apex_passed_at is null then
    return;
  end if;

  update public.grandmaster_trials set status = 'PASSED', promoted_at = now(), updated_at = now()
   where id = p_trial_id;
  insert into public.grandmaster_trial_events(trial_id, event_type, week_no)
  values (p_trial_id, 'PROMOTED', public._gm_week_no(t.started_at, now()));

  select * into v_s from public.students where id = t.student_id;
  select coalesce(bv,0) into v_bv from public.wallets where student_id = t.student_id;
  update public.students set cached_tier = public.effective_tier(t.student_id, v_bv), updated_at = now()
   where id = t.student_id;

  select count(*) into v_order from public.grandmaster_trials
   where classroom_id = t.classroom_id and status = 'PASSED';
  v_lineage := c_prior_grandmasters + v_order;

  select id into v_ach_world from public.achievements
   where classroom_id = t.classroom_id and achievement_uid = 'CHAL-015' and is_active;
  select id into v_ach_rank7 from public.achievements
   where classroom_id = t.classroom_id and achievement_uid = 'RANK-007' and is_active;

  if v_order = 1 and v_ach_world is not null then
    update public.achievements
       set condition_text = '그랜드마스터의 시련(기억·각인·정점)을 모두 통과하고 그랜드마스터로 전직한다. 전직한 자는 자신의 이름을 딴 업적 하나를 세계에 새긴다.',
           updated_at = now()
     where id = v_ach_world;
  end if;

  if v_ach_world is not null and not exists (
       select 1 from public.student_achievements
        where student_id = t.student_id and achievement_id = v_ach_world and not coalesce(is_revoked,false)) then
    perform public._grant_achievement_internal(t.student_id, v_ach_world, null, 'AUTOMATIC',
      jsonb_build_object('source','GRANDMASTER_TRIAL','trial_id',p_trial_id));
  end if;
  if v_order = 1 and v_ach_rank7 is not null and not exists (
       select 1 from public.student_achievements
        where student_id = t.student_id and achievement_id = v_ach_rank7 and not coalesce(is_revoked,false)) then
    perform public._grant_achievement_internal(t.student_id, v_ach_rank7, null, 'AUTOMATIC',
      jsonb_build_object('source','GRANDMASTER_TRIAL','trial_id',p_trial_id));
  end if;

  v_ach_name := coalesce(nullif(btrim(replace(replace(t.inscription->>'name','「',''),'」','')), ''), v_s.name || '의 각인');
  v_ordinal := case v_lineage when 7 then '일곱' when 8 then '여덟' when 9 then '아홉' when 10 then '열'
                              when 11 then '열한' when 12 then '열두' when 13 then '열세' when 14 then '열네'
                              else v_lineage::text end;

  perform public._gm_send_mail(t.student_id, '세계가 당신의 이름을 기억합니다',
    v_s.name || ' 모험가님, 세 개의 시련을 모두 넘었습니다.' || E'\n'
    || '지금 이 순간부터 당신은 B.R.A.N.D의 ' || v_ordinal || ' 번째 그랜드마스터입니다.' || E'\n'
    || '초월 업적 「세계의 각인자」가 수여되었고, 당신이 설계한 업적 「' || v_ach_name || '」이 이 세계에 새겨집니다. 그 업적의 첫 번째 보유자는 당신입니다.' || E'\n'
    || '다음 세대 누군가가 이 업적을 달성하는 날, 그 사람은 당신의 이름을 이어받게 됩니다.' || E'\n'
    || '— B.R.A.N.D 운영국', p_trial_id);

  perform public.broadcast_global_alert(
    t.classroom_id, 'GENERAL'::public.global_alert_category,
    '🌌 세계에 ' || v_ordinal || ' 번째 각인이 새겨졌습니다. [' || v_s.name || '] 모험가가 세 개의 시련을 모두 넘고 그랜드마스터로 전직했습니다. '
    || '새 업적 「' || v_ach_name || '」이 이 세계에 영원히 남습니다. 이 업적을 달성하는 자, ' || v_s.name || '의 이름을 잇습니다.',
    '🌌', t.student_id, 'GRANDMASTER_TRIAL', p_trial_id, 72);
end $$;

create or replace function public._gm_try_promote(p_trial_id bigint)
returns boolean
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype;
begin
  select * into t from public.grandmaster_trials where id = p_trial_id;
  if t.status = 'IN_PROGRESS' and t.memory_passed_at is not null and t.inscription_passed_at is not null
     and t.apex_passed_at is not null then
    perform public._gm_promote(p_trial_id);
    return true;
  end if;
  return false;
end $$;

-- ---------------------------------------------------------------------
-- F. 정점의 시련 자동 판정 (1분마다)
-- ---------------------------------------------------------------------
create or replace function public._gm_check_apex_all()
returns integer
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  c record; t record; v_mine bigint; v_top_other bigint; v_hits integer := 0;
begin
  for c in
    select distinct classroom_id from public.grandmaster_trials
     where status = 'IN_PROGRESS' and apex_passed_at is null and now() between started_at and deadline_at
  loop
    create temp table if not exists _gm_deltas(student_id integer, weekly_delta bigint) on commit drop;
    truncate _gm_deltas;
    insert into _gm_deltas select * from public._gm_weekly_deltas(c.classroom_id, now());

    for t in
      select * from public.grandmaster_trials
       where classroom_id = c.classroom_id and status = 'IN_PROGRESS' and apex_passed_at is null
         and now() between started_at and deadline_at
       for update skip locked
    loop
      select weekly_delta into v_mine from _gm_deltas where student_id = t.student_id;
      select coalesce(max(weekly_delta), 0) into v_top_other from _gm_deltas where student_id <> t.student_id;
      if coalesce(v_mine,0) > 0 and v_mine >= v_top_other then
        update public.grandmaster_trials
           set apex_passed_at = now(),
               apex_evidence = jsonb_build_object('weekly_delta', v_mine, 'runner_up_delta', v_top_other,
                                                  'checked_at', now(), 'tie', v_mine = v_top_other),
               updated_at = now()
         where id = t.id;
        insert into public.grandmaster_trial_events(trial_id, event_type, week_no, result, detail)
        values (t.id, 'APEX_REACHED', public._gm_week_no(t.started_at, now()), 'PASS',
                jsonb_build_object('weekly_delta', v_mine, 'runner_up_delta', v_top_other));
        perform public._gm_result_mail(t.id, '정점의 시련', true,
          '최근 7일 +' || to_char(v_mine, 'FM999,999,990') || ' BV' || case when v_mine = v_top_other then ', 공동 1위' else ', 1위' end);
        perform public._gm_try_promote(t.id);
        v_hits := v_hits + 1;
      end if;
    end loop;
  end loop;
  return v_hits;
end $$;

-- ---------------------------------------------------------------------
-- G. 마감 (2027-01-01 00:05 KST)
-- ---------------------------------------------------------------------
create or replace function public._gm_expire_all()
returns integer
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare t record; v_name text; n integer := 0;
begin
  for t in select * from public.grandmaster_trials where status = 'IN_PROGRESS' and now() > deadline_at for update
  loop
    update public.grandmaster_trials set status = 'FAILED_FINAL', updated_at = now() where id = t.id;
    insert into public.grandmaster_trial_events(trial_id, event_type, week_no)
    values (t.id, 'EXPIRED', public._gm_week_no(t.started_at, t.deadline_at));
    select name into v_name from public.students where id = t.student_id;
    perform public._gm_send_mail(t.student_id, '천상의 마스터, ' || v_name,
      v_name || ' 모험가님, 그랜드마스터의 시련이 닫혔습니다.' || E'\n'
      || '당신은 이 세계에서 브랜드가치 100,000에 닿은 몇 안 되는 모험가였고, 끝까지 시련에 맞섰습니다.' || E'\n'
      || '당신의 이름은 「천상의 마스터」로 이 세계의 기록에 남습니다.' || E'\n'
      || '— B.R.A.N.D 운영국', t.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- H. 교사 RPC
-- ---------------------------------------------------------------------
create or replace function public._gm_teacher_trial(p_trial_id bigint)
returns public.grandmaster_trials
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype;
begin
  perform public.ensure_teacher_role();
  select * into t from public.grandmaster_trials where id = p_trial_id;
  if t.id is null or not public.is_classroom_member(t.classroom_id) then
    raise exception '시련 정보를 찾을 수 없습니다.' using errcode = 'PGM01';
  end if;
  return t;
end $$;

create or replace function public.teacher_get_gm_trials(p_classroom_id integer default null)
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $$
declare v_classroom integer := coalesce(p_classroom_id, public.current_classroom_id()); v_top bigint; v_result jsonb;
begin
  perform public.ensure_teacher_role();
  if v_classroom is null or not public.is_classroom_member(v_classroom) then
    raise exception '학급 정보를 확인할 수 없습니다.' using errcode = 'PGM02';
  end if;

  select coalesce(max(weekly_delta),0) into v_top from public._gm_weekly_deltas(v_classroom, now());

  select coalesce(jsonb_agg(jsonb_build_object(
    'trial_id', t.id, 'student_id', t.student_id, 'student_name', s.name, 'brand_name', s.brand_name,
    'status', t.status, 'started_at', t.started_at, 'deadline_at', t.deadline_at,
    'week_no', public._gm_week_no(t.started_at, least(now(), t.deadline_at)),
    'week_start', t.started_at + (public._gm_week_no(t.started_at, least(now(), t.deadline_at)) - 1) * interval '7 days',
    'week_end', least(t.deadline_at, t.started_at + public._gm_week_no(t.started_at, least(now(), t.deadline_at)) * interval '7 days'),
    'memory_passed_at', t.memory_passed_at, 'inscription_passed_at', t.inscription_passed_at,
    'apex_passed_at', t.apex_passed_at, 'apex_evidence', t.apex_evidence,
    'promoted_at', t.promoted_at, 'inscription', t.inscription, 'created_achievement_id', t.created_achievement_id,
    'memory_used_this_week', public._gm_attempt_used(t.id, 'MEMORY_ATTEMPT', public._gm_week_no(t.started_at, now())),
    'inscription_used_this_week', public._gm_attempt_used(t.id, 'INSCRIPTION_REVIEW', public._gm_week_no(t.started_at, now())),
    'weekly_delta', d.weekly_delta, 'class_top_delta', v_top,
    'used_memory_sets', (select coalesce(jsonb_agg(distinct e.set_no), '[]'::jsonb)
                           from public.grandmaster_trial_events e
                           join public.grandmaster_trials t2 on t2.id = e.trial_id
                          where t2.classroom_id = v_classroom and e.event_type = 'MEMORY_ATTEMPT' and e.set_no is not null),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'type', e.event_type, 'week_no', e.week_no,
                                  'result', e.result, 'score', e.score, 'set_no', e.set_no, 'detail', e.detail,
                                  'created_at', e.created_at) order by e.id), '[]'::jsonb)
                 from public.grandmaster_trial_events e where e.trial_id = t.id)
  ) order by t.started_at), '[]'::jsonb)
  into v_result
  from public.grandmaster_trials t
  join public.students s on s.id = t.student_id
  left join public._gm_weekly_deltas(v_classroom, now()) d on d.student_id = t.student_id
  where t.classroom_id = v_classroom;

  return jsonb_build_object('classroom_id', v_classroom, 'now', now(), 'trials', v_result);
end $$;

create or replace function public.teacher_record_gm_memory(p_trial_id bigint, p_score integer, p_set_no integer, p_note text default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype; v_week integer; v_pass boolean;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if t.status <> 'IN_PROGRESS' then raise exception '진행 중인 시련이 아닙니다.' using errcode = 'PGM03'; end if;
  if now() > t.deadline_at then raise exception '시련 마감이 지났습니다.' using errcode = 'PGM04'; end if;
  if t.memory_passed_at is not null then raise exception '이미 기억의 시련을 통과했습니다.' using errcode = 'PGM05'; end if;
  if p_score is null or p_score < 0 or p_score > 10 then raise exception '점수는 0~10 사이여야 합니다.' using errcode = 'PGM06'; end if;
  if p_set_no is null or p_set_no < 1 or p_set_no > 14 then raise exception '세트 번호는 1~14입니다.' using errcode = 'PGM07'; end if;
  v_week := public._gm_week_no(t.started_at, now());
  if public._gm_attempt_used(t.id, 'MEMORY_ATTEMPT', v_week) then
    raise exception '이번 시련 주간에는 이미 기억의 시련에 응시했습니다.' using errcode = 'PGM08';
  end if;
  if exists (select 1 from public.grandmaster_trial_events e join public.grandmaster_trials t2 on t2.id = e.trial_id
              where t2.classroom_id = t.classroom_id and e.event_type = 'MEMORY_ATTEMPT' and e.set_no = p_set_no) then
    raise exception '%세트는 이미 사용했습니다. 다른 세트를 고르세요.', p_set_no using errcode = 'PGM09';
  end if;

  v_pass := p_score >= 8;
  insert into public.grandmaster_trial_events(trial_id, event_type, week_no, result, score, set_no, detail, actor_user_id)
  values (t.id, 'MEMORY_ATTEMPT', v_week, case when v_pass then 'PASS' else 'FAIL' end, p_score, p_set_no,
          case when p_note is null then null else jsonb_build_object('note', p_note) end, auth.uid());
  if v_pass then
    update public.grandmaster_trials set memory_passed_at = now(), updated_at = now() where id = t.id;
  end if;
  perform public._gm_result_mail(t.id, '기억의 시련', v_pass, p_score || '/10');
  perform public._gm_try_promote(t.id);
  return jsonb_build_object('ok', true, 'passed', v_pass, 'week_no', v_week);
end $$;

create or replace function public.teacher_review_gm_inscription(
  p_trial_id bigint, p_checklist jsonb, p_inscription jsonb, p_note text default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype; v_week integer; v_pass boolean; v_name text;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if t.status <> 'IN_PROGRESS' then raise exception '진행 중인 시련이 아닙니다.' using errcode = 'PGM03'; end if;
  if now() > t.deadline_at then raise exception '시련 마감이 지났습니다.' using errcode = 'PGM04'; end if;
  if t.inscription_passed_at is not null then raise exception '이미 각인의 시련을 통과했습니다.' using errcode = 'PGM10'; end if;
  v_week := public._gm_week_no(t.started_at, now());
  if public._gm_attempt_used(t.id, 'INSCRIPTION_REVIEW', v_week) then
    raise exception '이번 시련 주간에는 이미 각인 설계서를 판정했습니다.' using errcode = 'PGM11';
  end if;

  v_pass := coalesce((p_checklist->>'clear')::boolean,false) and coalesce((p_checklist->>'factual')::boolean,false)
        and coalesce((p_checklist->>'repeatable')::boolean,false) and coalesce((p_checklist->>'name_rule')::boolean,false);
  if v_pass then
    select name into v_name from public.students where id = t.student_id;
    if coalesce(btrim(p_inscription->>'name'),'') = '' or coalesce(btrim(p_inscription->>'condition'),'') = ''
       or coalesce(btrim(p_inscription->>'origin_quote'),'') = '' then
      raise exception '통과 처리에는 업적 이름·달성 조건·한 문장이 모두 필요합니다.' using errcode = 'PGM12';
    end if;
    if position(v_name in p_inscription->>'name') = 0 then
      raise exception '업적 이름에 학생 이름(%)이 들어가 있지 않습니다.', v_name using errcode = 'PGM13';
    end if;
  end if;

  insert into public.grandmaster_trial_events(trial_id, event_type, week_no, result, detail, actor_user_id)
  values (t.id, 'INSCRIPTION_REVIEW', v_week, case when v_pass then 'PASS' else 'FAIL' end,
          jsonb_build_object('checklist', p_checklist, 'inscription', p_inscription, 'note', p_note), auth.uid());
  if v_pass then
    update public.grandmaster_trials set inscription_passed_at = now(), inscription = p_inscription, updated_at = now()
     where id = t.id;
  end if;
  perform public._gm_result_mail(t.id, '각인의 시련', v_pass,
    case when v_pass then null else '반려 사유: ' || nullif(btrim(p_note),'') end);
  perform public._gm_try_promote(t.id);
  return jsonb_build_object('ok', true, 'passed', v_pass, 'week_no', v_week);
end $$;

-- 정정: PASS_APEX(화면 캡처 근거 등), VOID_ATTEMPT(잘못 입력한 이번 주 시도 무효화)
create or replace function public.teacher_correct_gm_trial(p_trial_id bigint, p_action text, p_reason text, p_event_id bigint default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype; e public.grandmaster_trial_events%rowtype; v_week integer;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if coalesce(btrim(p_reason),'') = '' then raise exception '정정 사유를 입력하세요.' using errcode = 'PGM14'; end if;
  if t.status <> 'IN_PROGRESS' then raise exception '진행 중인 시련만 정정할 수 있습니다.' using errcode = 'PGM03'; end if;
  v_week := public._gm_week_no(t.started_at, now());

  if p_action = 'PASS_APEX' then
    if t.apex_passed_at is not null then raise exception '이미 정점의 시련을 통과했습니다.' using errcode = 'PGM15'; end if;
    update public.grandmaster_trials set apex_passed_at = now(),
           apex_evidence = jsonb_build_object('teacher_correction', true, 'reason', p_reason, 'checked_at', now()),
           updated_at = now() where id = t.id;
    insert into public.grandmaster_trial_events(trial_id, event_type, week_no, result, detail, actor_user_id)
    values (t.id, 'TEACHER_CORRECTION', v_week, 'PASS', jsonb_build_object('action', p_action, 'reason', p_reason), auth.uid());
    perform public._gm_result_mail(t.id, '정점의 시련', true, '선생님 확인');
    perform public._gm_try_promote(t.id);
  elsif p_action = 'VOID_ATTEMPT' then
    select * into e from public.grandmaster_trial_events where id = p_event_id and trial_id = t.id
       and event_type in ('MEMORY_ATTEMPT','INSCRIPTION_REVIEW');
    if e.id is null then raise exception '무효로 할 시도를 찾을 수 없습니다.' using errcode = 'PGM16'; end if;
    if e.result = 'PASS' then raise exception '통과한 시도는 무효로 할 수 없습니다.' using errcode = 'PGM17'; end if;
    insert into public.grandmaster_trial_events(trial_id, event_type, week_no, detail, actor_user_id)
    values (t.id, 'TEACHER_CORRECTION', v_week,
            jsonb_build_object('action', p_action, 'reason', p_reason, 'voided_event_id', e.id), auth.uid());
  else
    raise exception '알 수 없는 정정 종류입니다.' using errcode = 'PGM18';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 전직 후: 각인 설계서로 새 업적 등록 + 창시자에게 1호 지급
create or replace function public.teacher_register_gm_achievement(p_trial_id bigint, p_grade public.achievement_grade)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare t public.grandmaster_trials%rowtype; v_uid text; v_ach_id integer; v_n integer; v_name text;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if t.status <> 'PASSED' then raise exception '전직을 마친 학생만 업적을 등록할 수 있습니다.' using errcode = 'PGM19'; end if;
  if t.created_achievement_id is not null then raise exception '이미 등록했습니다.' using errcode = 'PGM20'; end if;
  if t.inscription is null then raise exception '각인 설계서가 없습니다.' using errcode = 'PGM21'; end if;

  select count(*) + 1 into v_n from public.achievements where classroom_id = t.classroom_id and achievement_uid like 'LEGACY-%';
  v_uid := 'LEGACY-' || lpad(v_n::text, 3, '0');
  v_name := btrim(replace(replace(t.inscription->>'name','「',''),'」',''));

  insert into public.achievements(achievement_uid, classroom_id, name, condition_text, grade, is_hidden, evaluation_type,
                                  reward_gold, reward_bv, reward_crystal, is_active, sort_order, origin_quote, created_by)
  values (v_uid, t.classroom_id, v_name, t.inscription->>'condition', p_grade, false, 'QUALITATIVE',
          0, 0, 0, true, (select coalesce(max(sort_order),0) + 1 from public.achievements where classroom_id = t.classroom_id),
          t.inscription->>'origin_quote', auth.uid())
  returning id into v_ach_id;

  update public.grandmaster_trials set created_achievement_id = v_ach_id, updated_at = now() where id = t.id;
  perform public._grant_achievement_internal(t.student_id, v_ach_id, null, 'MANUAL',
    jsonb_build_object('source','GRANDMASTER_TRIAL','role','FOUNDER','trial_id',t.id));
  insert into public.grandmaster_trial_events(trial_id, event_type, detail, actor_user_id)
  values (t.id, 'ACHIEVEMENT_REGISTERED', jsonb_build_object('achievement_id', v_ach_id, 'uid', v_uid, 'grade', p_grade), auth.uid());
  return jsonb_build_object('ok', true, 'achievement_id', v_ach_id, 'achievement_uid', v_uid);
end $$;

-- ---------------------------------------------------------------------
-- I. 학생 RPC
-- ---------------------------------------------------------------------
create or replace function public.student_get_my_gm_trial()
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $$
declare v_sid integer := public.current_student_id(); t public.grandmaster_trials%rowtype; v_week integer;
        v_mine bigint; v_top bigint;
begin
  if v_sid is null then return null; end if;
  select * into t from public.grandmaster_trials where student_id = v_sid;
  if t.id is null then return null; end if;
  v_week := public._gm_week_no(t.started_at, least(now(), t.deadline_at));
  select weekly_delta into v_mine from public._gm_weekly_deltas(t.classroom_id, now()) where student_id = v_sid;
  select coalesce(max(weekly_delta),0) into v_top from public._gm_weekly_deltas(t.classroom_id, now()) where student_id <> v_sid;
  return jsonb_build_object(
    'status', t.status, 'started_at', t.started_at, 'deadline_at', t.deadline_at, 'week_no', v_week,
    'week_end', least(t.deadline_at, t.started_at + v_week * interval '7 days'),
    'memory_passed', t.memory_passed_at is not null, 'inscription_passed', t.inscription_passed_at is not null,
    'apex_passed', t.apex_passed_at is not null, 'promoted_at', t.promoted_at,
    'memory_used_this_week', public._gm_attempt_used(t.id, 'MEMORY_ATTEMPT', public._gm_week_no(t.started_at, now())),
    'inscription_used_this_week', public._gm_attempt_used(t.id, 'INSCRIPTION_REVIEW', public._gm_week_no(t.started_at, now())),
    'my_weekly_delta', coalesce(v_mine,0), 'is_top_now', coalesce(v_mine,0) > 0 and coalesce(v_mine,0) >= v_top);
end $$;

-- 같은 학급 구성원에게 「시련 중」/전직 표시용 상태만 공개
create or replace function public.get_classroom_gm_trial_badges()
returns jsonb
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $$
declare v_classroom integer := public.current_classroom_id();
begin
  if v_classroom is null or not public.is_classroom_member(v_classroom) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('student_id', t.student_id, 'status', t.status))
                     from public.grandmaster_trials t
                    where t.classroom_id = v_classroom and t.status in ('IN_PROGRESS','PASSED')), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- J. 권한
-- ---------------------------------------------------------------------
revoke all on function public.effective_tier(integer,bigint) from public, anon, authenticated;
revoke all on function public._gm_week_no(timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public._gm_kst_label(timestamptz) from public, anon, authenticated;
revoke all on function public._gm_send_mail(integer,text,text,bigint) from public, anon, authenticated;
revoke all on function public._gm_attempt_used(bigint,text,integer) from public, anon, authenticated;
revoke all on function public._gm_weekly_deltas(integer,timestamptz) from public, anon, authenticated;
revoke all on function public._gm_start_trial(integer,timestamptz) from public, anon, authenticated;
revoke all on function public._gm_wallet_bv_trigger() from public, anon, authenticated;
revoke all on function public._gm_remaining_label(public.grandmaster_trials) from public, anon, authenticated;
revoke all on function public._gm_result_mail(bigint,text,boolean,text) from public, anon, authenticated;
revoke all on function public._gm_promote(bigint) from public, anon, authenticated;
revoke all on function public._gm_try_promote(bigint) from public, anon, authenticated;
revoke all on function public._gm_check_apex_all() from public, anon, authenticated;
revoke all on function public._gm_expire_all() from public, anon, authenticated;
revoke all on function public._gm_teacher_trial(bigint) from public, anon, authenticated;

revoke all on function public.teacher_get_gm_trials(integer) from public, anon;
revoke all on function public.teacher_record_gm_memory(bigint,integer,integer,text) from public, anon;
revoke all on function public.teacher_review_gm_inscription(bigint,jsonb,jsonb,text) from public, anon;
revoke all on function public.teacher_correct_gm_trial(bigint,text,text,bigint) from public, anon;
revoke all on function public.teacher_register_gm_achievement(bigint,public.achievement_grade) from public, anon;
revoke all on function public.student_get_my_gm_trial() from public, anon;
revoke all on function public.get_classroom_gm_trial_badges() from public, anon;
grant execute on function public.teacher_get_gm_trials(integer) to authenticated;
grant execute on function public.teacher_record_gm_memory(bigint,integer,integer,text) to authenticated;
grant execute on function public.teacher_review_gm_inscription(bigint,jsonb,jsonb,text) to authenticated;
grant execute on function public.teacher_correct_gm_trial(bigint,text,text,bigint) to authenticated;
grant execute on function public.teacher_register_gm_achievement(bigint,public.achievement_grade) to authenticated;
grant execute on function public.student_get_my_gm_trial() to authenticated;
grant execute on function public.get_classroom_gm_trial_badges() to authenticated;

-- ---------------------------------------------------------------------
-- K. 스케줄러
-- ---------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname in ('brand_gm_apex_check', 'brand_gm_trial_expire');
select cron.schedule('brand_gm_apex_check', '* * * * *', 'SELECT public._gm_check_apex_all();');
select cron.schedule('brand_gm_trial_expire', '5 15 31 12 *', 'SELECT public._gm_expire_all();');

-- ---------------------------------------------------------------------
-- L. 배포 시점에 이미 100,000 이상인 학생 처리 (2026-12-07 기준 0명)
-- ---------------------------------------------------------------------
do $$
declare r record; v_at timestamptz;
begin
  for r in
    select w.student_id, w.bv from public.wallets w join public.students s on s.id = w.student_id
     where w.bv >= 100000 and s.transferred_at is null and not coalesce(s.is_test_account,false)
       and s.role::text in ('STUDENT','STUDENT_LEADER','GUARD')
       and not exists (select 1 from public.grandmaster_trials t where t.student_id = w.student_id)
  loop
    select min(created_at) into v_at from public.transactions
     where student_id = r.student_id and value_token = 'BV' and balance_after >= 100000 and not coalesce(is_reversed,false);
    perform public._gm_start_trial(r.student_id, coalesce(v_at, now()));
    update public.students set cached_tier = public.effective_tier(r.student_id, r.bv), updated_at = now()
     where id = r.student_id;
  end loop;
end $$;
