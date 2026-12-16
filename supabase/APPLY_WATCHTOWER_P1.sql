-- =====================================================================
-- B.R.A.N.D 2.0 — 회고의 망루 (베타) 1차
-- WATCHTOWER_P1_20261216
-- =====================================================================
-- 학생이 배운 내용으로 문제를 내고, 교사가 승인한 문제를 다른 학생이 푼다.
--  - 풀이·출제: 학교 오는 날(평일, 휴업일 달력 제외) 08:30~15:00에만
--  - 하루 풀이 3문제, 주간 승인 상한 7문제(승인 + 검토 중 합계로 제출 제한)
--  - 보상: 풀이 정답 20골드 / 승인 불씨 80·불길 100·불사조 150골드 (소득세 적용)
--  - 승인 1문제마다 봉화 장작 1개 (학생당 최대 10개, 룰렛 장작 포함)
--  - 그 주 7번째 승인 때 룰렛 뽑기권 1장 적립 (룰렛 화면은 2차 패치)
--  - 정답은 학생 화면에 미리 보내지 않고 서버에서 채점
--  - 붙여넣기 횟수·작성 시간은 교사만 볼 수 있음
--
-- 안전 원칙
--  - 기존 테이블/함수를 수정·삭제하지 않음
--    (새 테이블 8개 + 새 함수 + transaction_source_type 값 2개 추가)
--  - 골드 지급은 기존 public.create_transaction, 세금은 기존 소득세 계산과
--    public.collect_to_welfare_fund 를 그대로 사용 (예금 만기와 같은 방식)
--  - 처음 적용하면 망루는 '닫힘(운영 시작 전)' 상태. 교사 화면 > 설정에서 운영 시작
--  - 여러 번 실행해도 안전함 (if not exists / create or replace)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 거래 종류 추가 (이미 있으면 건너뜀)
-- ---------------------------------------------------------------------
alter type public.transaction_source_type add value if not exists 'WATCHTOWER_SOLVE';
alter type public.transaction_source_type add value if not exists 'WATCHTOWER_AUTHOR';

-- 아래 전체를 한 묶음으로 적용 (중간에 오류가 나면 아무것도 바뀌지 않음)
begin;

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------
create table if not exists public.watchtower_settings (
  classroom_id            integer primary key references public.classrooms(id),
  is_enabled              boolean not null default false,
  force_closed            boolean not null default false,
  open_time               time not null default '08:30',
  close_time              time not null default '15:00',
  daily_solve_limit       integer not null default 3 check (daily_solve_limit between 1 and 20),
  weekly_approval_cap     integer not null default 7 check (weekly_approval_cap between 1 and 50),
  solve_reward            integer not null default 20 check (solve_reward between 0 and 10000),
  reward_ember            integer not null default 80 check (reward_ember between 0 and 10000),
  reward_blaze            integer not null default 100 check (reward_blaze between 0 and 10000),
  reward_phoenix          integer not null default 150 check (reward_phoenix between 0 and 10000),
  short_answer_extra_chars integer not null default 5 check (short_answer_extra_chars between 0 and 50),
  beacon_cap_per_student  integer not null default 10 check (beacon_cap_per_student between 0 and 1000),
  beacon_thresholds       integer[] not null default array[100, 200, 300],
  beacon_first_reward     text not null default '전원 편린 조각 10개',
  roulette_until          date not null default '2026-12-31',
  updated_at              timestamptz not null default now()
);

create table if not exists public.watchtower_questions (
  id                  bigserial primary key,
  classroom_id        integer not null references public.classrooms(id),
  author_student_id   integer not null references public.students(id),
  subject             text not null check (subject in ('국어','수학','사회','과학','영어','도덕','음악','미술','체육','실과','생활','BRAND 세계관')),
  kind                text not null check (kind in ('MCQ5','OX','SHORT')),
  prompt              text not null check (char_length(prompt) between 5 and 500),
  choices             jsonb,
  status              text not null default 'PENDING' check (status in ('PENDING','NEEDS_CHECK','APPROVED','REJECTED','RETIRED')),
  grade               text check (grade in ('EMBER','BLAZE','PHOENIX')),
  has_class_clue      boolean not null default false,
  reject_reason       text,
  retire_reason       text,
  resubmit_count      integer not null default 0,
  submitted_at        timestamptz not null default now(),
  reviewed_at         timestamptz,
  reviewed_by         uuid,
  approved_at         timestamptz,
  opens_at            timestamptz,
  author_reward_tx_id bigint,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists watchtower_questions_class_status_idx on public.watchtower_questions (classroom_id, status);
create index if not exists watchtower_questions_author_idx on public.watchtower_questions (author_student_id, status);

-- 정답은 별도 테이블: 학생 화면으로 절대 미리 나가지 않음
create table if not exists public.watchtower_question_keys (
  question_id       bigint primary key references public.watchtower_questions(id),
  correct_choice    smallint check (correct_choice between 1 and 5),
  correct_ox        boolean,
  accepted_answers  text[],
  explanation       text check (explanation is null or char_length(explanation) <= 500),
  updated_at        timestamptz not null default now()
);

-- 교사 전용 신호 (제출·재제출마다 한 줄)
create table if not exists public.watchtower_submission_signals (
  id             bigserial primary key,
  question_id    bigint not null references public.watchtower_questions(id),
  submission_no  integer not null default 1,
  paste_count    integer not null default 0 check (paste_count >= 0),
  typing_ms      integer check (typing_ms is null or typing_ms >= 0),
  created_at     timestamptz not null default now()
);
create index if not exists watchtower_submission_signals_q_idx on public.watchtower_submission_signals (question_id, submission_no desc);

create table if not exists public.watchtower_attempts (
  id             bigserial primary key,
  classroom_id   integer not null references public.classrooms(id),
  student_id     integer not null references public.students(id),
  question_id    bigint not null references public.watchtower_questions(id),
  kst_date       date not null,
  served_at      timestamptz not null default now(),
  choice_order   smallint[],
  answered_at    timestamptz,
  answer_text    text,
  is_correct     boolean,
  reward_tx_id   bigint,
  unique (student_id, question_id)
);
create index if not exists watchtower_attempts_student_day_idx on public.watchtower_attempts (student_id, kst_date);
create index if not exists watchtower_attempts_question_idx on public.watchtower_attempts (question_id);

create table if not exists public.watchtower_reports (
  id                   bigserial primary key,
  classroom_id         integer not null references public.classrooms(id),
  question_id          bigint not null references public.watchtower_questions(id),
  reporter_student_id  integer not null references public.students(id),
  attempt_id           bigint references public.watchtower_attempts(id),
  reason               text not null check (char_length(reason) between 2 and 300),
  status               text not null default 'OPEN' check (status in ('OPEN','ACCEPTED','DISMISSED')),
  created_at           timestamptz not null default now(),
  resolved_at          timestamptz,
  resolved_by          uuid,
  unique (question_id, reporter_student_id)
);
create index if not exists watchtower_reports_class_status_idx on public.watchtower_reports (classroom_id, status);

-- 룰렛 뽑기권: 학생당 한 주에 1장 (룰렛 화면은 2차 패치에서 사용)
create table if not exists public.watchtower_tickets (
  id            bigserial primary key,
  classroom_id  integer not null references public.classrooms(id),
  student_id    integer not null references public.students(id),
  week_start    date not null,
  granted_at    timestamptz not null default now(),
  spun_at       timestamptz,
  unique (student_id, week_start)
);

-- 봉화 장작 적립 기록: 현재 장작 수 = 이 기록의 개수
create table if not exists public.watchtower_beacon_logs (
  id            bigserial primary key,
  classroom_id  integer not null references public.classrooms(id),
  student_id    integer not null references public.students(id),
  source        text not null check (source in ('APPROVAL','ROULETTE')),
  question_id   bigint references public.watchtower_questions(id),
  created_at    timestamptz not null default now()
);
create unique index if not exists watchtower_beacon_logs_question_uq
  on public.watchtower_beacon_logs (question_id) where source = 'APPROVAL';
create index if not exists watchtower_beacon_logs_class_idx on public.watchtower_beacon_logs (classroom_id);
create index if not exists watchtower_beacon_logs_student_idx on public.watchtower_beacon_logs (student_id);

-- 직접 접근 차단: 모든 읽기/쓰기는 아래 RPC로만
alter table public.watchtower_settings enable row level security;
alter table public.watchtower_questions enable row level security;
alter table public.watchtower_question_keys enable row level security;
alter table public.watchtower_submission_signals enable row level security;
alter table public.watchtower_attempts enable row level security;
alter table public.watchtower_reports enable row level security;
alter table public.watchtower_tickets enable row level security;
alter table public.watchtower_beacon_logs enable row level security;
revoke all on public.watchtower_settings from anon, authenticated;
revoke all on public.watchtower_questions from anon, authenticated;
revoke all on public.watchtower_question_keys from anon, authenticated;
revoke all on public.watchtower_submission_signals from anon, authenticated;
revoke all on public.watchtower_attempts from anon, authenticated;
revoke all on public.watchtower_reports from anon, authenticated;
revoke all on public.watchtower_tickets from anon, authenticated;
revoke all on public.watchtower_beacon_logs from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. 내부 도우미
-- ---------------------------------------------------------------------

-- 학급 설정 (없으면 기본값으로 만들어 돌려줌)
create or replace function public._wt_settings(p_classroom_id integer)
returns public.watchtower_settings
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_row public.watchtower_settings%rowtype;
begin
  insert into public.watchtower_settings (classroom_id) values (p_classroom_id)
  on conflict (classroom_id) do nothing;
  select * into v_row from public.watchtower_settings where classroom_id = p_classroom_id;
  return v_row;
end;
$function$;

-- 한국 시간 기준 지금
create or replace function public._wt_now_kst()
returns timestamp
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select (now() at time zone 'Asia/Seoul');
$function$;

-- 한국 시간 기준 이번 주 월요일
create or replace function public._wt_week_start()
returns date
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select date_trunc('week', (now() at time zone 'Asia/Seoul'))::date;
$function$;

-- 지금 열려 있는가 (학교 오는 날 + 개방 시간 + 운영 중)
-- p_bypass_enabled: 테스트요원은 '운영 시작 전'이어도 시간 안에서는 써 볼 수 있음
create or replace function public._wt_is_open(p_classroom_id integer, p_bypass_enabled boolean default false)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_s public.watchtower_settings%rowtype := public._wt_settings(p_classroom_id);
  v_now timestamp := public._wt_now_kst();
begin
  if v_s.force_closed then return false; end if;
  if not v_s.is_enabled and not p_bypass_enabled then return false; end if;
  if not public._is_school_day(p_classroom_id, v_now::date) then return false; end if;
  return v_now::time >= v_s.open_time and v_now::time < v_s.close_time;
end;
$function$;

-- 다음 개방 시각 (한국 시간 기준 다음 학교 오는 날 open_time)
create or replace function public._wt_next_open_at(p_classroom_id integer, p_after_today boolean)
returns timestamptz
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_s public.watchtower_settings%rowtype := public._wt_settings(p_classroom_id);
  v_now timestamp := public._wt_now_kst();
  v_day date := v_now::date;
  i integer := 0;
begin
  -- 오늘 개방 시작 전이고 오늘이 학교 오는 날이면 오늘 아침, 아니면 다음 날부터 찾음
  if p_after_today or v_now::time >= v_s.open_time or not public._is_school_day(p_classroom_id, v_day) then
    v_day := v_day + 1;
    while not public._is_school_day(p_classroom_id, v_day) and i < 60 loop
      v_day := v_day + 1;
      i := i + 1;
    end loop;
  end if;
  return (v_day + v_s.open_time) at time zone 'Asia/Seoul';
end;
$function$;

-- 단답형 비교용: 띄어쓰기 제거 + 영문 소문자
create or replace function public._wt_norm(p_text text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select lower(regexp_replace(coalesce(p_text, ''), '\s+', '', 'g'));
$function$;

-- 학생이 정상 참여자인지 (봉화 장작은 공식 참여자만 적립)
create or replace function public._wt_require_student()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public.current_student_id();
begin
  if auth.uid() is null or v_student_id is null then
    raise exception '학생 로그인이 필요합니다.' using errcode = 'P0610';
  end if;
  return v_student_id;
end;
$function$;

-- 출제 보상 금액
create or replace function public._wt_grade_reward(p_s public.watchtower_settings, p_grade text)
returns integer
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case p_grade
    when 'EMBER' then p_s.reward_ember
    when 'BLAZE' then p_s.reward_blaze
    when 'PHOENIX' then p_s.reward_phoenix
    else 0 end;
$function$;

-- 세금 떼고 골드 지급 (세금은 복지기금으로)
create or replace function public._wt_pay_gold(
  p_student_id integer, p_classroom_id integer, p_amount integer,
  p_source public.transaction_source_type, p_source_id bigint, p_memo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_tax bigint;
  v_net bigint;
  v_tx_id bigint;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('transaction_id', null, 'net', 0, 'tax', 0);
  end if;
  v_tax := public.calculate_income_tax_for_student(p_amount::bigint, p_student_id);
  v_net := p_amount - v_tax;
  if v_net <= 0 then
    return jsonb_build_object('transaction_id', null, 'net', 0, 'tax', 0);
  end if;
  v_tx_id := public.create_transaction(
    p_student_id, 'GOLD', v_net, p_source, p_source_id, v_tax,
    format('%s · %s골드 (세금 %s)', p_memo, v_net, v_tax)
  );
  if v_tax > 0 then
    perform public.collect_to_welfare_fund(p_classroom_id, v_tax, 'INCOME_TAX'::public.transaction_source_type, v_tx_id);
  end if;
  return jsonb_build_object('transaction_id', v_tx_id, 'net', v_net, 'tax', v_tax);
end;
$function$;

-- 학생 한 명의 이번 주 승인 수 / 검토 중 수
create or replace function public._wt_week_counts(p_student_id integer)
returns table (approved integer, pending integer)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select
    count(*) filter (where q.status in ('APPROVED','RETIRED')
                       and q.approved_at is not null
                       and (q.approved_at at time zone 'Asia/Seoul')::date >= public._wt_week_start())::integer,
    count(*) filter (where q.status in ('PENDING','NEEDS_CHECK'))::integer
  from public.watchtower_questions q
  where q.author_student_id = p_student_id;
$function$;

revoke all on function public._wt_settings(integer) from public, anon, authenticated;
revoke all on function public._wt_now_kst() from public, anon, authenticated;
revoke all on function public._wt_week_start() from public, anon, authenticated;
revoke all on function public._wt_is_open(integer, boolean) from public, anon, authenticated;
revoke all on function public._wt_next_open_at(integer, boolean) from public, anon, authenticated;
revoke all on function public._wt_norm(text) from public, anon, authenticated;
revoke all on function public._wt_require_student() from public, anon, authenticated;
revoke all on function public._wt_grade_reward(public.watchtower_settings, text) from public, anon, authenticated;
revoke all on function public._wt_pay_gold(integer, integer, integer, public.transaction_source_type, bigint, text) from public, anon, authenticated;
revoke all on function public._wt_week_counts(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. 학생: 현황 (망루 화면 + 홈 알림 띠 공용, 가벼운 조회)
-- ---------------------------------------------------------------------
create or replace function public.wt_get_status()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_classroom_id integer;
  v_official boolean;
  v_s public.watchtower_settings%rowtype;
  v_open boolean;
  v_today date := public._wt_now_kst()::date;
  v_used integer;
  v_has_open_attempt boolean;
  v_approved integer;
  v_pending integer;
  v_my_beacon integer;
  v_beacon_total integer;
  v_tickets integer;
  v_rejected integer;
  v_available integer;
  v_contributors jsonb;
  v_contributor_count integer;
begin
  select classroom_id into v_classroom_id from public.students where id = v_student_id;
  v_official := public.is_official_participant(v_student_id);
  v_s := public._wt_settings(v_classroom_id);
  v_open := public._wt_is_open(v_classroom_id, not v_official);

  select count(*)::integer into v_used
  from public.watchtower_attempts a
  where a.student_id = v_student_id and a.kst_date = v_today;

  select exists(select 1 from public.watchtower_attempts a
                where a.student_id = v_student_id and a.answered_at is null)
    into v_has_open_attempt;

  select w.approved, w.pending into v_approved, v_pending from public._wt_week_counts(v_student_id) w;

  select count(*)::integer into v_my_beacon from public.watchtower_beacon_logs b where b.student_id = v_student_id;
  select count(*)::integer into v_beacon_total from public.watchtower_beacon_logs b where b.classroom_id = v_classroom_id;

  select count(*)::integer into v_tickets
  from public.watchtower_tickets t where t.student_id = v_student_id and t.spun_at is null;

  -- 봉화대에 장작을 보탠 사람 (많이 보탠 순 5명 + 전체 인원)
  select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'count', x.cnt) order by x.cnt desc, x.first_at), '[]'::jsonb)
    into v_contributors
  from (
    select st.name, count(*)::integer as cnt, min(b.created_at) as first_at
    from public.watchtower_beacon_logs b
    join public.students st on st.id = b.student_id
    where b.classroom_id = v_classroom_id
    group by st.id, st.name
    order by count(*) desc, min(b.created_at)
    limit 5
  ) x;
  select count(distinct b.student_id)::integer into v_contributor_count
  from public.watchtower_beacon_logs b where b.classroom_id = v_classroom_id;

  select count(*)::integer into v_rejected
  from public.watchtower_questions q where q.author_student_id = v_student_id and q.status = 'REJECTED';

  select count(*)::integer into v_available
  from public.watchtower_questions q
  where q.classroom_id = v_classroom_id
    and q.status = 'APPROVED'
    and q.opens_at <= now()
    and q.author_student_id <> v_student_id
    and not exists (select 1 from public.watchtower_attempts a where a.student_id = v_student_id and a.question_id = q.id);

  return jsonb_build_object(
    'enabled', v_s.is_enabled or not v_official,
    'is_open', v_open,
    'next_open_at', case when v_open then null else public._wt_next_open_at(v_classroom_id, false) end,
    'close_time', to_char(v_s.close_time, 'HH24:MI'),
    'open_time', to_char(v_s.open_time, 'HH24:MI'),
    'daily_limit', v_s.daily_solve_limit,
    'today_used', v_used,
    'has_open_attempt', v_has_open_attempt,
    'available_count', v_available,
    'weekly_cap', v_s.weekly_approval_cap,
    'weekly_approved', v_approved,
    'weekly_pending', v_pending,
    'my_beacon', v_my_beacon,
    'beacon_cap', v_s.beacon_cap_per_student,
    'beacon_total', v_beacon_total,
    'beacon_thresholds', to_jsonb(v_s.beacon_thresholds),
    'beacon_first_reward', v_s.beacon_first_reward,
    'beacon_contributors', v_contributors,
    'beacon_contributor_count', v_contributor_count,
    'unspent_tickets', v_tickets,
    'rejected_count', v_rejected,
    'solve_reward', v_s.solve_reward,
    'grade_rewards', jsonb_build_object('EMBER', v_s.reward_ember, 'BLAZE', v_s.reward_blaze, 'PHOENIX', v_s.reward_phoenix),
    'short_answer_extra_chars', v_s.short_answer_extra_chars
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 4. 학생: 문제 받기 (무작위, 받는 순간 하루 3문제 중 1개로 셈)
-- ---------------------------------------------------------------------
create or replace function public._wt_question_payload(p_attempt_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_a public.watchtower_attempts%rowtype;
  v_q public.watchtower_questions%rowtype;
  v_choices jsonb := null;
  v_max_len integer := null;
  v_extra integer;
begin
  select * into v_a from public.watchtower_attempts where id = p_attempt_id;
  select * into v_q from public.watchtower_questions where id = v_a.question_id;
  if v_q.kind = 'MCQ5' then
    select jsonb_agg(jsonb_build_object('key', o.k, 'text', v_q.choices ->> (o.k - 1)) order by o.pos)
      into v_choices
    from unnest(v_a.choice_order) with ordinality as o(k, pos);
  elsif v_q.kind = 'SHORT' then
    select s.short_answer_extra_chars into v_extra from public.watchtower_settings s where s.classroom_id = v_q.classroom_id;
    select max(char_length(public._wt_norm(x))) + coalesce(v_extra, 5)
      into v_max_len
    from public.watchtower_question_keys k, unnest(k.accepted_answers) x
    where k.question_id = v_q.id;
  end if;
  return jsonb_build_object(
    'attempt_id', v_a.id,
    'question_id', v_q.id,
    'subject', v_q.subject,
    'kind', v_q.kind,
    'grade', v_q.grade,
    'prompt', v_q.prompt,
    'choices', v_choices,
    'max_length', v_max_len
  );
end;
$function$;
revoke all on function public._wt_question_payload(bigint) from public, anon, authenticated;

create or replace function public.wt_draw_question()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_classroom_id integer;
  v_s public.watchtower_settings%rowtype;
  v_today date := public._wt_now_kst()::date;
  v_attempt_id bigint;
  v_used integer;
  v_qid bigint;
  v_kind text;
  v_order smallint[];
begin
  select classroom_id into v_classroom_id from public.students where id = v_student_id;
  v_s := public._wt_settings(v_classroom_id);
  if not public._wt_is_open(v_classroom_id, not public.is_official_participant(v_student_id)) then
    raise exception '지금은 망루가 닫혀 있어요.' using errcode = 'P0612';
  end if;

  -- 같은 학생이 동시에 두 번 누르는 것을 막음
  perform pg_advisory_xact_lock(hashtextextended('WATCHTOWER_DRAW|' || v_student_id::text, 0));

  -- 받아 두고 아직 답하지 않은 문제가 있으면 그 문제를 다시 보여 줌 (새로고침으로 바꾸기 방지)
  select a.id into v_attempt_id
  from public.watchtower_attempts a
  where a.student_id = v_student_id and a.answered_at is null
  order by a.served_at
  limit 1;
  if v_attempt_id is not null then
    return jsonb_build_object('state', 'QUESTION', 'question', public._wt_question_payload(v_attempt_id));
  end if;

  select count(*)::integer into v_used
  from public.watchtower_attempts a
  where a.student_id = v_student_id and a.kst_date = v_today;
  if v_used >= v_s.daily_solve_limit then
    return jsonb_build_object('state', 'LIMIT');
  end if;

  select q.id, q.kind into v_qid, v_kind
  from public.watchtower_questions q
  where q.classroom_id = v_classroom_id
    and q.status = 'APPROVED'
    and q.opens_at <= now()
    and q.author_student_id <> v_student_id
    and not exists (select 1 from public.watchtower_attempts a where a.student_id = v_student_id and a.question_id = q.id)
  order by random()
  limit 1;
  if v_qid is null then
    return jsonb_build_object('state', 'EMPTY');
  end if;

  if v_kind = 'MCQ5' then
    select array_agg(g::smallint order by random()) into v_order from generate_series(1, 5) g;
  end if;

  insert into public.watchtower_attempts (classroom_id, student_id, question_id, kst_date, choice_order)
  values (v_classroom_id, v_student_id, v_qid, v_today, v_order)
  returning id into v_attempt_id;

  return jsonb_build_object('state', 'QUESTION', 'question', public._wt_question_payload(v_attempt_id));
end;
$function$;

-- ---------------------------------------------------------------------
-- 5. 학생: 답 제출 (서버 채점 + 정답이면 골드)
-- ---------------------------------------------------------------------
create or replace function public.wt_submit_answer(p_attempt_id bigint, p_answer text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_a public.watchtower_attempts%rowtype;
  v_q public.watchtower_questions%rowtype;
  v_k public.watchtower_question_keys%rowtype;
  v_s public.watchtower_settings%rowtype;
  v_now timestamp := public._wt_now_kst();
  v_answer text := btrim(coalesce(p_answer, ''));
  v_correct boolean := false;
  v_correct_text text;
  v_max_len integer;
  v_pay jsonb := jsonb_build_object('net', 0, 'tax', 0, 'transaction_id', null);
begin
  select * into v_a from public.watchtower_attempts
  where id = p_attempt_id and student_id = v_student_id
  for update;
  if v_a.id is null then
    raise exception '문제를 찾을 수 없어요.' using errcode = 'P0612';
  end if;
  if v_a.answered_at is not null then
    raise exception '이미 답한 문제예요.' using errcode = 'P0612';
  end if;
  v_s := public._wt_settings(v_a.classroom_id);

  -- 개방 시간 안이거나, 받은 날 마감 뒤 10분 이내면 답할 수 있음
  if not public._wt_is_open(v_a.classroom_id, not public.is_official_participant(v_student_id))
     and not (v_now::date = v_a.kst_date and v_now::time < v_s.close_time + interval '10 minutes') then
    raise exception '지금은 망루가 닫혀 있어요.' using errcode = 'P0612';
  end if;
  if v_answer = '' then
    raise exception '답을 입력해 주세요.' using errcode = 'P0612';
  end if;

  select * into v_q from public.watchtower_questions where id = v_a.question_id;
  select * into v_k from public.watchtower_question_keys where question_id = v_q.id;

  if v_q.kind = 'MCQ5' then
    v_correct := case when v_answer ~ '^[1-5]$' then v_answer::smallint = v_k.correct_choice else false end;
    v_correct_text := v_q.choices ->> (v_k.correct_choice - 1);
  elsif v_q.kind = 'OX' then
    v_correct := upper(v_answer) in ('O','X') and ((upper(v_answer) = 'O') = v_k.correct_ox);
    v_correct_text := case when v_k.correct_ox then 'O' else 'X' end;
  else
    select max(char_length(public._wt_norm(x))) + v_s.short_answer_extra_chars into v_max_len
    from unnest(v_k.accepted_answers) x;
    if char_length(public._wt_norm(v_answer)) > coalesce(v_max_len, 50) then
      raise exception '답이 너무 길어요. 핵심 단어만 적어 주세요.' using errcode = 'P0612';
    end if;
    select exists (
      select 1 from unnest(v_k.accepted_answers) x
      where public._wt_norm(x) <> '' and position(public._wt_norm(x) in public._wt_norm(v_answer)) > 0
    ) into v_correct;
    v_correct_text := array_to_string(v_k.accepted_answers, ' / ');
  end if;

  if v_correct then
    v_pay := public._wt_pay_gold(v_student_id, v_a.classroom_id, v_s.solve_reward,
               'WATCHTOWER_SOLVE'::public.transaction_source_type, v_a.id, '[회고의 망루] 정답');
  end if;

  update public.watchtower_attempts
     set answered_at = now(),
         answer_text = left(v_answer, 200),
         is_correct = v_correct,
         reward_tx_id = (v_pay ->> 'transaction_id')::bigint
   where id = v_a.id;

  return jsonb_build_object(
    'is_correct', v_correct,
    'correct_answer', v_correct_text,
    'explanation', v_k.explanation,
    'reward_net', (v_pay ->> 'net')::integer,
    'reward_tax', (v_pay ->> 'tax')::integer
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 6. 학생: 출제 / 반려된 문제 고쳐서 다시 내기
-- ---------------------------------------------------------------------
create or replace function public.wt_submit_question(
  p_subject text,
  p_kind text,
  p_prompt text,
  p_choices jsonb,
  p_correct_choice integer,
  p_correct_ox boolean,
  p_accepted text[],
  p_explanation text,
  p_paste_count integer,
  p_typing_ms integer,
  p_question_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_classroom_id integer;
  v_s public.watchtower_settings%rowtype;
  v_prompt text := btrim(coalesce(p_prompt, ''));
  v_explanation text := nullif(btrim(coalesce(p_explanation, '')), '');
  v_accepted text[];
  v_choices jsonb := null;
  v_approved integer;
  v_pending integer;
  v_qid bigint;
  v_existing public.watchtower_questions%rowtype;
  v_submission_no integer := 1;
begin
  select classroom_id into v_classroom_id from public.students where id = v_student_id;
  v_s := public._wt_settings(v_classroom_id);
  if not public._wt_is_open(v_classroom_id, not public.is_official_participant(v_student_id)) then
    raise exception '출제는 망루가 열려 있을 때만 할 수 있어요.' using errcode = 'P0612';
  end if;

  if p_subject is null or p_subject not in ('국어','수학','사회','과학','영어','도덕','음악','미술','체육','실과','생활','BRAND 세계관') then
    raise exception '교과를 골라 주세요.' using errcode = 'P0612';
  end if;
  if p_kind is null or p_kind not in ('MCQ5','OX','SHORT') then
    raise exception '문제 형식을 골라 주세요.' using errcode = 'P0612';
  end if;
  if char_length(v_prompt) < 5 or char_length(v_prompt) > 500 then
    raise exception '문제는 5자 이상 500자 이하로 써 주세요.' using errcode = 'P0612';
  end if;
  if v_explanation is not null and char_length(v_explanation) > 500 then
    raise exception '해설은 500자 이하로 써 주세요.' using errcode = 'P0612';
  end if;

  if p_kind = 'MCQ5' then
    if p_choices is null or jsonb_typeof(p_choices) <> 'array' or jsonb_array_length(p_choices) <> 5 then
      raise exception '선지 5개를 모두 써 주세요.' using errcode = 'P0612';
    end if;
    select jsonb_agg(to_jsonb(btrim(x)) order by o) into v_choices
    from jsonb_array_elements_text(p_choices) with ordinality as t(x, o);
    if exists (select 1 from jsonb_array_elements_text(v_choices) x where x = '' or char_length(x) > 100) then
      raise exception '선지는 비워 둘 수 없고 100자 이하로 써 주세요.' using errcode = 'P0612';
    end if;
    if (select count(distinct x) from jsonb_array_elements_text(v_choices) x) < 5 then
      raise exception '선지 5개가 모두 달라야 해요.' using errcode = 'P0612';
    end if;
    if p_correct_choice is null or p_correct_choice not between 1 and 5 then
      raise exception '정답 선지를 골라 주세요.' using errcode = 'P0612';
    end if;
  elsif p_kind = 'OX' then
    if p_correct_ox is null then
      raise exception '정답(O 또는 X)을 골라 주세요.' using errcode = 'P0612';
    end if;
  else
    select array_agg(btrim(x)) into v_accepted
    from unnest(coalesce(p_accepted, array[]::text[])) x
    where btrim(x) <> '';
    if v_accepted is null or array_length(v_accepted, 1) < 1 or array_length(v_accepted, 1) > 3 then
      raise exception '허용 정답을 1개에서 3개까지 써 주세요.' using errcode = 'P0612';
    end if;
    if exists (select 1 from unnest(v_accepted) x where char_length(x) > 30) then
      raise exception '정답은 30자 이하로 써 주세요.' using errcode = 'P0612';
    end if;
  end if;

  -- 주간 상한: 이번 주 승인 + 검토 중 합계가 상한보다 작아야 함
  perform pg_advisory_xact_lock(hashtextextended('WATCHTOWER_AUTHOR|' || v_student_id::text, 0));
  select w.approved, w.pending into v_approved, v_pending from public._wt_week_counts(v_student_id) w;

  if p_question_id is not null then
    select * into v_existing from public.watchtower_questions
    where id = p_question_id and author_student_id = v_student_id
    for update;
    if v_existing.id is null then
      raise exception '고칠 문제를 찾을 수 없어요.' using errcode = 'P0612';
    end if;
    if v_existing.status <> 'REJECTED' then
      raise exception '반려된 문제만 고쳐서 다시 낼 수 있어요.' using errcode = 'P0612';
    end if;
  end if;

  if v_approved + v_pending >= v_s.weekly_approval_cap then
    raise exception '이번 주에는 더 낼 수 없어요. (승인 %개 + 검토 중 %개 / 주 %개)', v_approved, v_pending, v_s.weekly_approval_cap
      using errcode = 'P0612';
  end if;

  if p_question_id is null then
    insert into public.watchtower_questions (classroom_id, author_student_id, subject, kind, prompt, choices)
    values (v_classroom_id, v_student_id, p_subject, p_kind, v_prompt, v_choices)
    returning id into v_qid;
    insert into public.watchtower_question_keys (question_id, correct_choice, correct_ox, accepted_answers, explanation)
    values (v_qid,
            case when p_kind = 'MCQ5' then p_correct_choice::smallint end,
            case when p_kind = 'OX' then p_correct_ox end,
            case when p_kind = 'SHORT' then v_accepted end,
            v_explanation);
  else
    v_qid := v_existing.id;
    update public.watchtower_questions
       set subject = p_subject, kind = p_kind, prompt = v_prompt, choices = v_choices,
           status = 'PENDING', grade = null, reject_reason = null, has_class_clue = false,
           resubmit_count = resubmit_count + 1, submitted_at = now(), reviewed_at = null,
           reviewed_by = null, updated_at = now()
     where id = v_qid;
    update public.watchtower_question_keys
       set correct_choice = case when p_kind = 'MCQ5' then p_correct_choice::smallint end,
           correct_ox = case when p_kind = 'OX' then p_correct_ox end,
           accepted_answers = case when p_kind = 'SHORT' then v_accepted end,
           explanation = v_explanation,
           updated_at = now()
     where question_id = v_qid;
    v_submission_no := v_existing.resubmit_count + 2;
  end if;

  insert into public.watchtower_submission_signals (question_id, submission_no, paste_count, typing_ms)
  values (v_qid, v_submission_no, greatest(coalesce(p_paste_count, 0), 0), case when p_typing_ms is null then null else greatest(p_typing_ms, 0) end);

  return jsonb_build_object('question_id', v_qid, 'weekly_approved', v_approved, 'weekly_pending', v_pending + 1);
end;
$function$;

-- ---------------------------------------------------------------------
-- 7. 학생: 내 문제 (닫힌 시간에도 볼 수 있음, 내 문제의 정답은 고치기용으로 보여 줌)
-- ---------------------------------------------------------------------
create or replace function public.wt_get_my_questions()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id,
           'subject', q.subject,
           'kind', q.kind,
           'prompt', q.prompt,
           'choices', q.choices,
           'status', case when q.status = 'NEEDS_CHECK' then 'PENDING' else q.status end,
           'grade', q.grade,
           'reject_reason', q.reject_reason,
           'retire_reason', q.retire_reason,
           'submitted_at', q.submitted_at,
           'approved_at', q.approved_at,
           'opens_at', q.opens_at,
           'solver_count', (select count(*) from public.watchtower_attempts a where a.question_id = q.id and a.answered_at is not null),
           'correct_choice', k.correct_choice,
           'correct_ox', k.correct_ox,
           'accepted_answers', to_jsonb(k.accepted_answers),
           'explanation', k.explanation
         ) order by q.submitted_at desc), '[]'::jsonb)
    into v_rows
  from public.watchtower_questions q
  left join public.watchtower_question_keys k on k.question_id = q.id
  where q.author_student_id = v_student_id;
  return jsonb_build_object('questions', v_rows);
end;
$function$;

-- ---------------------------------------------------------------------
-- 8. 학생: 오류 제보 (내가 답한 문제만)
-- ---------------------------------------------------------------------
create or replace function public.wt_report_question(p_attempt_id bigint, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_a public.watchtower_attempts%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id bigint;
begin
  select * into v_a from public.watchtower_attempts where id = p_attempt_id and student_id = v_student_id;
  if v_a.id is null or v_a.answered_at is null then
    raise exception '답한 문제만 제보할 수 있어요.' using errcode = 'P0612';
  end if;
  if char_length(v_reason) < 2 or char_length(v_reason) > 300 then
    raise exception '무엇이 이상한지 2자 이상 300자 이하로 써 주세요.' using errcode = 'P0612';
  end if;
  insert into public.watchtower_reports (classroom_id, question_id, reporter_student_id, attempt_id, reason)
  values (v_a.classroom_id, v_a.question_id, v_student_id, v_a.id, v_reason)
  on conflict (question_id, reporter_student_id) do nothing
  returning id into v_id;
  return jsonb_build_object('report_id', v_id, 'duplicate', v_id is null);
end;
$function$;

-- ---------------------------------------------------------------------
-- 9. 교사: 검토 대기 목록 (교사 전용 신호 포함)
-- ---------------------------------------------------------------------
create or replace function public.wt_teacher_get_queue()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_s public.watchtower_settings%rowtype;
  v_rows jsonb;
  v_open_reports integer;
  v_approved_total integer;
begin
  perform public.ensure_teacher_role();
  if v_classroom_id is null then
    raise exception '교사 학급 정보를 찾을 수 없습니다.' using errcode = 'P0022';
  end if;
  v_s := public._wt_settings(v_classroom_id);

  select coalesce(jsonb_agg(row_data order by sort_status, submitted_at), '[]'::jsonb) into v_rows
  from (
    select
      case when q.status = 'PENDING' then 0 else 1 end as sort_status,
      q.submitted_at,
      jsonb_build_object(
        'id', q.id,
        'status', q.status,
        'subject', q.subject,
        'kind', q.kind,
        'prompt', q.prompt,
        'choices', q.choices,
        'correct_choice', k.correct_choice,
        'correct_ox', k.correct_ox,
        'accepted_answers', to_jsonb(k.accepted_answers),
        'explanation', k.explanation,
        'author_student_id', q.author_student_id,
        'author_name', st.name,
        'submitted_at', q.submitted_at,
        'resubmit_count', q.resubmit_count,
        'paste_count', sig.paste_count,
        'typing_ms', sig.typing_ms,
        'author_weekly_approved', (select w.approved from public._wt_week_counts(q.author_student_id) w)
      ) as row_data
    from public.watchtower_questions q
    join public.students st on st.id = q.author_student_id
    left join public.watchtower_question_keys k on k.question_id = q.id
    left join lateral (
      select s2.paste_count, s2.typing_ms
      from public.watchtower_submission_signals s2
      where s2.question_id = q.id
      order by s2.submission_no desc, s2.id desc
      limit 1
    ) sig on true
    where q.classroom_id = v_classroom_id
      and q.status in ('PENDING','NEEDS_CHECK')
  ) t;

  select count(*)::integer into v_open_reports
  from public.watchtower_reports r where r.classroom_id = v_classroom_id and r.status = 'OPEN';
  select count(*)::integer into v_approved_total
  from public.watchtower_questions q where q.classroom_id = v_classroom_id and q.status = 'APPROVED';

  return jsonb_build_object(
    'queue', v_rows,
    'open_reports', v_open_reports,
    'approved_total', v_approved_total,
    'weekly_cap', v_s.weekly_approval_cap,
    'grade_rewards', jsonb_build_object('EMBER', v_s.reward_ember, 'BLAZE', v_s.reward_blaze, 'PHOENIX', v_s.reward_phoenix)
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 10. 교사: 승인 / 반려 / 확인 필요
-- ---------------------------------------------------------------------
create or replace function public.wt_teacher_review(
  p_question_id bigint,
  p_action text,
  p_grade text default null,
  p_has_class_clue boolean default false,
  p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_s public.watchtower_settings%rowtype;
  v_q public.watchtower_questions%rowtype;
  v_reward integer;
  v_pay jsonb;
  v_opens timestamptz;
  v_approved integer;
  v_pending integer;
  v_beacon_added boolean := false;
  v_ticket_granted boolean := false;
  v_my_beacon integer;
  v_week date := public._wt_week_start();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.ensure_teacher_role();
  if v_classroom_id is null then
    raise exception '교사 학급 정보를 찾을 수 없습니다.' using errcode = 'P0022';
  end if;
  v_s := public._wt_settings(v_classroom_id);

  select * into v_q from public.watchtower_questions
  where id = p_question_id and classroom_id = v_classroom_id
  for update;
  if v_q.id is null then
    raise exception '문제를 찾을 수 없습니다.' using errcode = 'P0612';
  end if;
  if v_q.status not in ('PENDING','NEEDS_CHECK') then
    raise exception '이미 처리된 문제입니다.' using errcode = 'P0612';
  end if;

  if p_action = 'NEEDS_CHECK' then
    update public.watchtower_questions
       set status = 'NEEDS_CHECK', reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
     where id = v_q.id;
    return jsonb_build_object('status', 'NEEDS_CHECK');
  end if;

  if p_action = 'REJECT' then
    if v_reason is null then
      raise exception '반려 사유를 써 주세요.' using errcode = 'P0612';
    end if;
    update public.watchtower_questions
       set status = 'REJECTED', reject_reason = left(v_reason, 300),
           reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
     where id = v_q.id;
    return jsonb_build_object('status', 'REJECTED');
  end if;

  if p_action <> 'APPROVE' then
    raise exception '알 수 없는 처리입니다: %', p_action using errcode = 'P0612';
  end if;
  if p_grade not in ('EMBER','BLAZE','PHOENIX') then
    raise exception '등급을 골라 주세요.' using errcode = 'P0612';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('WATCHTOWER_AUTHOR|' || v_q.author_student_id::text, 0));
  select w.approved, w.pending into v_approved, v_pending from public._wt_week_counts(v_q.author_student_id) w;
  if v_approved >= v_s.weekly_approval_cap then
    raise exception '이 학생은 이번 주 승인 상한(%개)에 이미 닿았습니다.', v_s.weekly_approval_cap using errcode = 'P0612';
  end if;

  v_opens := public._wt_next_open_at(v_classroom_id, true);
  v_reward := public._wt_grade_reward(v_s, p_grade);
  v_pay := public._wt_pay_gold(v_q.author_student_id, v_classroom_id, v_reward,
             'WATCHTOWER_AUTHOR'::public.transaction_source_type, v_q.id,
             format('[회고의 망루] 출제 승인 · %s', case p_grade when 'EMBER' then '불씨' when 'BLAZE' then '불길' else '불사조' end));

  update public.watchtower_questions
     set status = 'APPROVED', grade = p_grade, has_class_clue = coalesce(p_has_class_clue, false),
         reviewed_at = now(), reviewed_by = auth.uid(), approved_at = now(), opens_at = v_opens,
         author_reward_tx_id = (v_pay ->> 'transaction_id')::bigint, updated_at = now()
   where id = v_q.id;

  -- 봉화 장작: 승인 1문제당 1개, 학생당 상한까지, 공식 참여자만
  if public.is_official_participant(v_q.author_student_id) then
    select count(*)::integer into v_my_beacon from public.watchtower_beacon_logs b where b.student_id = v_q.author_student_id;
    if v_my_beacon < v_s.beacon_cap_per_student then
      insert into public.watchtower_beacon_logs (classroom_id, student_id, source, question_id)
      values (v_classroom_id, v_q.author_student_id, 'APPROVAL', v_q.id)
      on conflict do nothing;
      v_beacon_added := found;
    end if;
  end if;

  -- 그 주 상한(7번째) 승인 때 뽑기권 1장
  if v_approved + 1 >= v_s.weekly_approval_cap and v_s.roulette_until >= public._wt_now_kst()::date then
    insert into public.watchtower_tickets (classroom_id, student_id, week_start)
    values (v_classroom_id, v_q.author_student_id, v_week)
    on conflict (student_id, week_start) do nothing;
    v_ticket_granted := found;
  end if;

  return jsonb_build_object(
    'status', 'APPROVED',
    'grade', p_grade,
    'reward_net', (v_pay ->> 'net')::integer,
    'reward_tax', (v_pay ->> 'tax')::integer,
    'opens_at', v_opens,
    'beacon_added', v_beacon_added,
    'ticket_granted', v_ticket_granted
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 11. 교사: 오류 제보 목록 / 처리
-- ---------------------------------------------------------------------
create or replace function public.wt_teacher_get_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_rows jsonb;
begin
  perform public.ensure_teacher_role();
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'reason', r.reason,
           'created_at', r.created_at,
           'reporter_name', rs.name,
           'reporter_answer', a.answer_text,
           'question_id', q.id,
           'question_status', q.status,
           'subject', q.subject,
           'kind', q.kind,
           'prompt', q.prompt,
           'choices', q.choices,
           'author_name', au.name,
           'correct_choice', k.correct_choice,
           'correct_ox', k.correct_ox,
           'accepted_answers', to_jsonb(k.accepted_answers)
         ) order by r.created_at), '[]'::jsonb)
    into v_rows
  from public.watchtower_reports r
  join public.watchtower_questions q on q.id = r.question_id
  join public.students rs on rs.id = r.reporter_student_id
  join public.students au on au.id = q.author_student_id
  left join public.watchtower_attempts a on a.id = r.attempt_id
  left join public.watchtower_question_keys k on k.question_id = q.id
  where r.classroom_id = v_classroom_id and r.status = 'OPEN';
  return jsonb_build_object('reports', v_rows);
end;
$function$;

create or replace function public.wt_teacher_resolve_report(p_report_id bigint, p_accept boolean, p_retire_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_r public.watchtower_reports%rowtype;
begin
  perform public.ensure_teacher_role();
  select * into v_r from public.watchtower_reports
  where id = p_report_id and classroom_id = v_classroom_id
  for update;
  if v_r.id is null or v_r.status <> 'OPEN' then
    raise exception '처리할 제보를 찾을 수 없습니다.' using errcode = 'P0612';
  end if;
  if p_accept then
    update public.watchtower_questions
       set status = 'RETIRED',
           retire_reason = coalesce(nullif(btrim(coalesce(p_retire_reason, '')), ''), '친구의 오류 제보로 내려갔어요.'),
           updated_at = now()
     where id = v_r.question_id and status = 'APPROVED';
    -- 같은 문제의 다른 제보도 함께 인정 처리
    update public.watchtower_reports
       set status = 'ACCEPTED', resolved_at = now(), resolved_by = auth.uid()
     where question_id = v_r.question_id and status = 'OPEN';
  else
    update public.watchtower_reports
       set status = 'DISMISSED', resolved_at = now(), resolved_by = auth.uid()
     where id = v_r.id;
  end if;
  return jsonb_build_object('status', case when p_accept then 'ACCEPTED' else 'DISMISSED' end);
end;
$function$;

-- ---------------------------------------------------------------------
-- 12. 교사: 문제 은행 / 내리기
-- ---------------------------------------------------------------------
create or replace function public.wt_teacher_get_bank()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_rows jsonb;
  v_beacon_total integer;
  v_tickets jsonb;
begin
  perform public.ensure_teacher_role();
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id,
           'status', q.status,
           'subject', q.subject,
           'kind', q.kind,
           'grade', q.grade,
           'has_class_clue', q.has_class_clue,
           'prompt', q.prompt,
           'author_name', st.name,
           'approved_at', q.approved_at,
           'opens_at', q.opens_at,
           'solve_count', coalesce(st2.solve_count, 0),
           'correct_count', coalesce(st2.correct_count, 0)
         ) order by q.approved_at desc nulls last), '[]'::jsonb)
    into v_rows
  from public.watchtower_questions q
  join public.students st on st.id = q.author_student_id
  left join lateral (
    select count(*) filter (where a.answered_at is not null) as solve_count,
           count(*) filter (where a.is_correct) as correct_count
    from public.watchtower_attempts a where a.question_id = q.id
  ) st2 on true
  where q.classroom_id = v_classroom_id and q.status in ('APPROVED','RETIRED');

  select count(*)::integer into v_beacon_total from public.watchtower_beacon_logs b where b.classroom_id = v_classroom_id;
  select jsonb_build_object(
           'granted', count(*),
           'unspent', count(*) filter (where t.spun_at is null))
    into v_tickets
  from public.watchtower_tickets t where t.classroom_id = v_classroom_id;

  return jsonb_build_object('questions', v_rows, 'beacon_total', v_beacon_total, 'tickets', v_tickets);
end;
$function$;

create or replace function public.wt_teacher_retire_question(p_question_id bigint, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
begin
  perform public.ensure_teacher_role();
  update public.watchtower_questions
     set status = 'RETIRED',
         retire_reason = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), '선생님이 내렸어요.'),
         updated_at = now()
   where id = p_question_id and classroom_id = v_classroom_id and status = 'APPROVED';
  if not found then
    raise exception '내릴 수 있는 문제가 아닙니다.' using errcode = 'P0612';
  end if;
  return jsonb_build_object('status', 'RETIRED');
end;
$function$;

-- ---------------------------------------------------------------------
-- 13. 교사: 설정 보기 / 운영 시작·멈춤
-- ---------------------------------------------------------------------
create or replace function public.wt_teacher_get_settings()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_s public.watchtower_settings%rowtype;
begin
  perform public.ensure_teacher_role();
  v_s := public._wt_settings(v_classroom_id);
  return to_jsonb(v_s) || jsonb_build_object(
    'open_time', to_char(v_s.open_time, 'HH24:MI'),
    'close_time', to_char(v_s.close_time, 'HH24:MI'),
    'is_open_now', public._wt_is_open(v_classroom_id, false),
    'is_school_day_today', public._is_school_day(v_classroom_id, public._wt_now_kst()::date)
  );
end;
$function$;

create or replace function public.wt_teacher_set_operation(p_is_enabled boolean, p_force_closed boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
begin
  perform public.ensure_teacher_role();
  perform public._wt_settings(v_classroom_id);
  update public.watchtower_settings
     set is_enabled = coalesce(p_is_enabled, is_enabled),
         force_closed = coalesce(p_force_closed, force_closed),
         updated_at = now()
   where classroom_id = v_classroom_id;
  return public.wt_teacher_get_settings();
end;
$function$;

-- ---------------------------------------------------------------------
-- 14. 실행 권한
-- ---------------------------------------------------------------------
revoke all on function public.wt_get_status() from public, anon;
revoke all on function public.wt_draw_question() from public, anon;
revoke all on function public.wt_submit_answer(bigint, text) from public, anon;
revoke all on function public.wt_submit_question(text, text, text, jsonb, integer, boolean, text[], text, integer, integer, bigint) from public, anon;
revoke all on function public.wt_get_my_questions() from public, anon;
revoke all on function public.wt_report_question(bigint, text) from public, anon;
revoke all on function public.wt_teacher_get_queue() from public, anon;
revoke all on function public.wt_teacher_review(bigint, text, text, boolean, text) from public, anon;
revoke all on function public.wt_teacher_get_reports() from public, anon;
revoke all on function public.wt_teacher_resolve_report(bigint, boolean, text) from public, anon;
revoke all on function public.wt_teacher_get_bank() from public, anon;
revoke all on function public.wt_teacher_retire_question(bigint, text) from public, anon;
revoke all on function public.wt_teacher_get_settings() from public, anon;
revoke all on function public.wt_teacher_set_operation(boolean, boolean) from public, anon;

grant execute on function public.wt_get_status() to authenticated;
grant execute on function public.wt_draw_question() to authenticated;
grant execute on function public.wt_submit_answer(bigint, text) to authenticated;
grant execute on function public.wt_submit_question(text, text, text, jsonb, integer, boolean, text[], text, integer, integer, bigint) to authenticated;
grant execute on function public.wt_get_my_questions() to authenticated;
grant execute on function public.wt_report_question(bigint, text) to authenticated;
grant execute on function public.wt_teacher_get_queue() to authenticated;
grant execute on function public.wt_teacher_review(bigint, text, text, boolean, text) to authenticated;
grant execute on function public.wt_teacher_get_reports() to authenticated;
grant execute on function public.wt_teacher_resolve_report(bigint, boolean, text) to authenticated;
grant execute on function public.wt_teacher_get_bank() to authenticated;
grant execute on function public.wt_teacher_retire_question(bigint, text) to authenticated;
grant execute on function public.wt_teacher_get_settings() to authenticated;
grant execute on function public.wt_teacher_set_operation(boolean, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
-- =====================================================================
-- 끝
-- =====================================================================
