-- =====================================================================
-- B.R.A.N.D 2.0 — 공동 펀딩 「연합의 등불」 v1
-- 2026-12-12
-- =====================================================================
-- 학생이 반 전체 공동 목표(단계별 문)에 GOLD를 모으는 기능.
--  - 학생: 자산 > 펀딩 버튼에서 보유 GOLD 이하로만 참여 (서버에서 잔액 검증)
--  - 누적액이 단계 목표에 닿으면 그 단계의 문이 자동으로 열림
--  - 학생 화면에는 열린 문 + 지금 도전 중인 문 하나만 보임 (다음 문은 숨김)
--  - 낸 GOLD는 학생 지갑에서 빠지고 펀딩 기록으로만 남음 (복지기금으로 가지 않음)
--  - 거래 종류는 COMMUNITY_FUNDING 으로 따로 기록 → 기존 기부(DONATION) 집계·MVP 기부 지표와 분리
--
-- 안전 원칙
--  - 기존 테이블/함수를 수정·삭제하지 않음 (새 테이블 3개 + 새 함수 6개 + enum 값 1개 추가)
--  - 잔액 검증·차감은 기존 public.create_transaction 을 그대로 사용
--    (경매 예약 GOLD, 균형발전 분담금 미납 예약분 보호 로직 포함)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 거래 종류 추가 (이미 있으면 건너뜀)
-- ---------------------------------------------------------------------
alter type public.transaction_source_type add value if not exists 'COMMUNITY_FUNDING';

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------
create table if not exists public.community_funding_campaigns (
  id            bigserial primary key,
  classroom_id  integer not null references public.classrooms(id),
  title         text not null default '연합의 등불',
  status        text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  closed_at     timestamptz
);

create unique index if not exists community_funding_one_open_per_classroom
  on public.community_funding_campaigns (classroom_id)
  where status = 'OPEN';

create table if not exists public.community_funding_stages (
  id                  bigserial primary key,
  campaign_id         bigint not null references public.community_funding_campaigns(id),
  stage_no            integer not null check (stage_no between 1 and 20),
  target_total        bigint not null check (target_total > 0),
  reward_title        text not null,
  reward_description  text,
  unlocked_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (campaign_id, stage_no)
);

create table if not exists public.community_funding_contributions (
  id              bigserial primary key,
  campaign_id     bigint not null references public.community_funding_campaigns(id),
  student_id      integer not null references public.students(id),
  amount          bigint not null check (amount > 0),
  transaction_id  bigint,
  created_at      timestamptz not null default now()
);

create index if not exists community_funding_contributions_campaign_idx
  on public.community_funding_contributions (campaign_id, created_at desc);
create index if not exists community_funding_contributions_student_idx
  on public.community_funding_contributions (campaign_id, student_id);

-- 직접 접근 차단: 모든 읽기/쓰기는 아래 RPC로만
alter table public.community_funding_campaigns enable row level security;
alter table public.community_funding_stages enable row level security;
alter table public.community_funding_contributions enable row level security;
revoke all on public.community_funding_campaigns from anon, authenticated;
revoke all on public.community_funding_stages from anon, authenticated;
revoke all on public.community_funding_contributions from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. 내부 도우미: 누적액에 맞춰 단계 해금
-- ---------------------------------------------------------------------
create or replace function public._community_funding_unlock_stages(p_campaign_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_total bigint;
  v_unlocked jsonb;
begin
  select coalesce(sum(c.amount), 0)::bigint
    into v_total
  from public.community_funding_contributions c
  where c.campaign_id = p_campaign_id;

  -- 문은 순서대로만 열린다: 앞 단계가 모두 열린 경우에만 다음 단계가 열림
  with ordered as (
    select s.id, s.stage_no, s.target_total, s.unlocked_at,
           bool_and(s.target_total <= v_total) over (order by s.stage_no rows between unbounded preceding and current row) as reachable
    from public.community_funding_stages s
    where s.campaign_id = p_campaign_id
  ), upd as (
    update public.community_funding_stages s
       set unlocked_at = now(), updated_at = now()
      from ordered o
     where s.id = o.id
       and o.unlocked_at is null
       and o.reachable
    returning s.stage_no, s.reward_title
  )
  select coalesce(jsonb_agg(jsonb_build_object('stage_no', upd.stage_no, 'reward_title', upd.reward_title) order by upd.stage_no), '[]'::jsonb)
    into v_unlocked
  from upd;

  return v_unlocked;
end;
$function$;

revoke all on function public._community_funding_unlock_stages(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. 학생: 펀딩 현황 보기
-- ---------------------------------------------------------------------
create or replace function public.student_get_community_funding()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_student_id integer := public.current_student_id();
  v_campaign public.community_funding_campaigns%rowtype;
  v_total bigint := 0;
  v_participants integer := 0;
  v_my_total bigint := 0;
  v_opened jsonb := '[]'::jsonb;
  v_current jsonb := null;
begin
  if auth.uid() is null or v_classroom_id is null then
    raise exception '로그인이 필요합니다.' using errcode = 'P0610';
  end if;

  select * into v_campaign
  from public.community_funding_campaigns cp
  where cp.classroom_id = v_classroom_id
  order by (cp.status = 'OPEN') desc, cp.created_at desc
  limit 1;

  if v_campaign.id is null then
    return jsonb_build_object('campaign', null);
  end if;

  select coalesce(sum(c.amount), 0)::bigint,
         count(distinct c.student_id)::integer,
         coalesce(sum(c.amount) filter (where c.student_id = v_student_id), 0)::bigint
    into v_total, v_participants, v_my_total
  from public.community_funding_contributions c
  where c.campaign_id = v_campaign.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'stage_no', s.stage_no,
           'target_total', s.target_total,
           'reward_title', s.reward_title,
           'reward_description', s.reward_description,
           'unlocked_at', s.unlocked_at
         ) order by s.stage_no), '[]'::jsonb)
    into v_opened
  from public.community_funding_stages s
  where s.campaign_id = v_campaign.id
    and s.unlocked_at is not null;

  -- 지금 도전 중인 문은 '아직 안 열린 가장 앞 단계' 하나만 공개
  select jsonb_build_object(
           'stage_no', s.stage_no,
           'target_total', s.target_total,
           'reward_title', s.reward_title,
           'reward_description', s.reward_description
         )
    into v_current
  from public.community_funding_stages s
  where s.campaign_id = v_campaign.id
    and s.unlocked_at is null
  order by s.stage_no
  limit 1;

  return jsonb_build_object(
    'campaign', jsonb_build_object('id', v_campaign.id, 'title', v_campaign.title, 'status', v_campaign.status),
    'total', v_total,
    'participant_count', v_participants,
    'my_total', v_my_total,
    'opened_stages', v_opened,
    'current_stage', v_current
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 4. 학생: 펀딩 참여
-- ---------------------------------------------------------------------
create or replace function public.student_contribute_community_funding(p_amount bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public.current_student_id();
  v_classroom_id integer;
  v_campaign_id bigint;
  v_tx_id bigint;
  v_contribution_id bigint;
  v_new_gold bigint;
  v_total bigint;
  v_unlocked jsonb;
begin
  if auth.uid() is null or v_student_id is null then
    raise exception '학생 로그인이 필요합니다.' using errcode = 'P0610';
  end if;

  if not public.is_official_participant(v_student_id) then
    raise exception '테스트요원은 공동 펀딩에 참여할 수 없습니다.' using errcode = 'P0614';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception '펀딩 금액은 1 이상 1,000,000 이하이어야 합니다.' using errcode = 'P0612';
  end if;

  select s.classroom_id into v_classroom_id
  from public.students s
  where s.id = v_student_id
    and s.transferred_at is null;

  if v_classroom_id is null then
    raise exception '활성 학생 정보를 찾을 수 없습니다.' using errcode = 'P0022';
  end if;

  if public.is_asset_freeze_active(v_classroom_id) then
    raise exception '자산동결 중에는 펀딩에 참여할 수 없습니다.' using errcode = 'P0611';
  end if;

  -- 진행 중인 펀딩을 잠가서 동시에 여러 명이 내도 단계 해금이 꼬이지 않게 함
  select cp.id into v_campaign_id
  from public.community_funding_campaigns cp
  where cp.classroom_id = v_classroom_id
    and cp.status = 'OPEN'
  for update;

  if v_campaign_id is null then
    raise exception '지금은 진행 중인 공동 펀딩이 없습니다.' using errcode = 'P0612';
  end if;

  -- 잔액 검증·차감: 보유 GOLD보다 많이 낼 수 없음 (경매 예약금·분담금 미납 예약분도 보호)
  v_tx_id := public.create_transaction(
    v_student_id, 'GOLD', -p_amount, 'COMMUNITY_FUNDING'::public.transaction_source_type, null, 0,
    format('[공동 펀딩] 연합의 등불 · %s골드', p_amount)
  );

  insert into public.community_funding_contributions (campaign_id, student_id, amount, transaction_id)
  values (v_campaign_id, v_student_id, p_amount, v_tx_id)
  returning id into v_contribution_id;

  update public.transactions
     set source_id = v_contribution_id
   where id = v_tx_id;

  v_unlocked := public._community_funding_unlock_stages(v_campaign_id);

  update public.community_funding_campaigns
     set updated_at = now()
   where id = v_campaign_id;

  select coalesce(sum(c.amount), 0)::bigint into v_total
  from public.community_funding_contributions c
  where c.campaign_id = v_campaign_id;

  select w.gold into v_new_gold
  from public.wallets w
  where w.student_id = v_student_id;

  return jsonb_build_object(
    'contribution_id', v_contribution_id,
    'transaction_id', v_tx_id,
    'new_gold_balance', v_new_gold,
    'total', v_total,
    'newly_unlocked', v_unlocked
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 5. 교사: 펀딩 전체 현황
-- ---------------------------------------------------------------------
create or replace function public.teacher_get_community_funding()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_campaign public.community_funding_campaigns%rowtype;
  v_total bigint := 0;
  v_participants integer := 0;
  v_stages jsonb := '[]'::jsonb;
  v_students jsonb := '[]'::jsonb;
  v_recent jsonb := '[]'::jsonb;
begin
  perform public.ensure_teacher_role();
  if v_classroom_id is null then
    raise exception '교사 학급 정보를 찾을 수 없습니다.' using errcode = 'P0022';
  end if;

  select * into v_campaign
  from public.community_funding_campaigns cp
  where cp.classroom_id = v_classroom_id
  order by (cp.status = 'OPEN') desc, cp.created_at desc
  limit 1;

  if v_campaign.id is null then
    return jsonb_build_object('campaign', null);
  end if;

  select coalesce(sum(c.amount), 0)::bigint, count(distinct c.student_id)::integer
    into v_total, v_participants
  from public.community_funding_contributions c
  where c.campaign_id = v_campaign.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'stage_no', s.stage_no,
           'target_total', s.target_total,
           'reward_title', s.reward_title,
           'reward_description', s.reward_description,
           'unlocked_at', s.unlocked_at
         ) order by s.stage_no), '[]'::jsonb)
    into v_stages
  from public.community_funding_stages s
  where s.campaign_id = v_campaign.id;

  select coalesce(jsonb_agg(x order by x->>'student_name'), '[]'::jsonb)
    into v_students
  from (
    select jsonb_build_object(
             'student_id', st.id,
             'student_name', st.name,
             'brand_name', st.brand_name,
             'current_gold', coalesce(w.gold, 0),
             'funded_total', coalesce(agg.total, 0),
             'funded_count', coalesce(agg.cnt, 0),
             'last_funded_at', agg.last_at
           ) as x
    from public.students st
    left join public.wallets w on w.student_id = st.id
    left join (
      select c.student_id, sum(c.amount)::bigint as total, count(*)::integer as cnt, max(c.created_at) as last_at
      from public.community_funding_contributions c
      where c.campaign_id = v_campaign.id
      group by c.student_id
    ) agg on agg.student_id = st.id
    where st.classroom_id = v_classroom_id
      and public.is_official_participant(st.id)
  ) t;

  select coalesce(jsonb_agg(r order by (r->>'created_at') desc), '[]'::jsonb)
    into v_recent
  from (
    select jsonb_build_object(
             'id', c.id,
             'student_name', st.name,
             'amount', c.amount,
             'created_at', c.created_at
           ) as r
    from public.community_funding_contributions c
    join public.students st on st.id = c.student_id
    where c.campaign_id = v_campaign.id
    order by c.created_at desc
    limit 40
  ) q;

  return jsonb_build_object(
    'campaign', jsonb_build_object(
      'id', v_campaign.id, 'title', v_campaign.title, 'status', v_campaign.status,
      'created_at', v_campaign.created_at, 'closed_at', v_campaign.closed_at
    ),
    'total', v_total,
    'participant_count', v_participants,
    'stages', v_stages,
    'students', v_students,
    'recent', v_recent
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 6. 교사: 펀딩 만들기 (진행 중인 펀딩이 없을 때만)
--    p_stages 예: [{"stage_no":1,"target_total":5000,"reward_title":"보드게임 1시간","reward_description":"..."}]
-- ---------------------------------------------------------------------
create or replace function public.teacher_create_community_funding(p_title text, p_stages jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_campaign_id bigint;
  v_prev bigint := 0;
  v_item jsonb;
  v_no integer := 0;
  v_target bigint;
  v_title text;
begin
  perform public.ensure_teacher_role();
  if v_classroom_id is null then
    raise exception '교사 학급 정보를 찾을 수 없습니다.' using errcode = 'P0022';
  end if;

  if exists (
    select 1 from public.community_funding_campaigns cp
    where cp.classroom_id = v_classroom_id and cp.status = 'OPEN'
  ) then
    raise exception '이미 진행 중인 공동 펀딩이 있습니다.' using errcode = 'P0612';
  end if;

  if p_stages is null or jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages) = 0 then
    raise exception '단계를 1개 이상 입력해 주세요.' using errcode = 'P0612';
  end if;

  insert into public.community_funding_campaigns (classroom_id, title)
  values (v_classroom_id, coalesce(nullif(btrim(p_title), ''), '연합의 등불'))
  returning id into v_campaign_id;

  for v_item in select value from jsonb_array_elements(p_stages)
  loop
    v_no := v_no + 1;
    v_target := (v_item->>'target_total')::bigint;
    v_title := nullif(btrim(coalesce(v_item->>'reward_title', '')), '');
    if v_target is null or v_target <= v_prev then
      raise exception '%단계 목표 금액은 앞 단계보다 커야 합니다.', v_no using errcode = 'P0612';
    end if;
    if v_title is null then
      raise exception '%단계 보상 이름을 입력해 주세요.', v_no using errcode = 'P0612';
    end if;
    insert into public.community_funding_stages (campaign_id, stage_no, target_total, reward_title, reward_description)
    values (v_campaign_id, v_no, v_target, v_title, nullif(btrim(coalesce(v_item->>'reward_description', '')), ''));
    v_prev := v_target;
  end loop;

  return jsonb_build_object('campaign_id', v_campaign_id);
end;
$function$;

-- ---------------------------------------------------------------------
-- 7. 교사: 단계 수정 / 추가
--    - 열린 단계는 보상 문구만 수정 가능 (목표 금액 고정)
--    - 목표 금액은 앞 단계보다 크고 뒤 단계보다 작아야 함
--    - p_stage_no 가 마지막 단계+1 이면 새 단계 추가
-- ---------------------------------------------------------------------
create or replace function public.teacher_save_community_funding_stage(
  p_stage_no integer,
  p_target_total bigint,
  p_reward_title text,
  p_reward_description text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_campaign_id bigint;
  v_stage public.community_funding_stages%rowtype;
  v_prev bigint;
  v_next bigint;
  v_max_no integer;
  v_title text := nullif(btrim(coalesce(p_reward_title, '')), '');
  v_unlocked jsonb;
begin
  perform public.ensure_teacher_role();

  select cp.id into v_campaign_id
  from public.community_funding_campaigns cp
  where cp.classroom_id = v_classroom_id and cp.status = 'OPEN'
  for update;

  if v_campaign_id is null then
    raise exception '진행 중인 공동 펀딩이 없습니다.' using errcode = 'P0612';
  end if;
  if v_title is null then
    raise exception '보상 이름을 입력해 주세요.' using errcode = 'P0612';
  end if;

  select coalesce(max(s.stage_no), 0) into v_max_no
  from public.community_funding_stages s where s.campaign_id = v_campaign_id;

  if p_stage_no is null or p_stage_no < 1 or p_stage_no > v_max_no + 1 then
    raise exception '단계 번호가 올바르지 않습니다.' using errcode = 'P0612';
  end if;

  select * into v_stage
  from public.community_funding_stages s
  where s.campaign_id = v_campaign_id and s.stage_no = p_stage_no;

  if v_stage.id is not null and v_stage.unlocked_at is not null then
    update public.community_funding_stages
       set reward_title = v_title,
           reward_description = nullif(btrim(coalesce(p_reward_description, '')), ''),
           updated_at = now()
     where id = v_stage.id;
    return jsonb_build_object('stage_no', p_stage_no, 'target_locked', true);
  end if;

  select s.target_total into v_prev
  from public.community_funding_stages s
  where s.campaign_id = v_campaign_id and s.stage_no = p_stage_no - 1;
  select s.target_total into v_next
  from public.community_funding_stages s
  where s.campaign_id = v_campaign_id and s.stage_no = p_stage_no + 1;

  if p_target_total is null or p_target_total <= coalesce(v_prev, 0) then
    raise exception '목표 금액은 앞 단계(%)보다 커야 합니다.', coalesce(v_prev, 0) using errcode = 'P0612';
  end if;
  if v_next is not null and p_target_total >= v_next then
    raise exception '목표 금액은 다음 단계(%)보다 작아야 합니다.', v_next using errcode = 'P0612';
  end if;

  if v_stage.id is null then
    insert into public.community_funding_stages (campaign_id, stage_no, target_total, reward_title, reward_description)
    values (v_campaign_id, p_stage_no, p_target_total, v_title, nullif(btrim(coalesce(p_reward_description, '')), ''));
  else
    update public.community_funding_stages
       set target_total = p_target_total,
           reward_title = v_title,
           reward_description = nullif(btrim(coalesce(p_reward_description, '')), ''),
           updated_at = now()
     where id = v_stage.id;
  end if;

  -- 목표를 낮춰 이미 도달한 경우 바로 열림
  v_unlocked := public._community_funding_unlock_stages(v_campaign_id);

  return jsonb_build_object('stage_no', p_stage_no, 'target_locked', false, 'newly_unlocked', v_unlocked);
end;
$function$;

-- ---------------------------------------------------------------------
-- 8. 교사: 펀딩 마감 / 다시 열기
-- ---------------------------------------------------------------------
create or replace function public.teacher_set_community_funding_status(p_status text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_campaign_id bigint;
begin
  perform public.ensure_teacher_role();

  if p_status not in ('OPEN', 'CLOSED') then
    raise exception '상태 값이 올바르지 않습니다.' using errcode = 'P0612';
  end if;

  select cp.id into v_campaign_id
  from public.community_funding_campaigns cp
  where cp.classroom_id = v_classroom_id
  order by cp.created_at desc
  limit 1
  for update;

  if v_campaign_id is null then
    raise exception '공동 펀딩이 없습니다.' using errcode = 'P0612';
  end if;

  update public.community_funding_campaigns
     set status = p_status,
         closed_at = case when p_status = 'CLOSED' then now() else null end,
         updated_at = now()
   where id = v_campaign_id;

  return jsonb_build_object('campaign_id', v_campaign_id, 'status', p_status);
end;
$function$;

-- ---------------------------------------------------------------------
-- 9. 실행 권한
-- ---------------------------------------------------------------------
revoke all on function public.student_get_community_funding() from public, anon;
revoke all on function public.student_contribute_community_funding(bigint) from public, anon;
revoke all on function public.teacher_get_community_funding() from public, anon;
revoke all on function public.teacher_create_community_funding(text, jsonb) from public, anon;
revoke all on function public.teacher_save_community_funding_stage(integer, bigint, text, text) from public, anon;
revoke all on function public.teacher_set_community_funding_status(text) from public, anon;

grant execute on function public.student_get_community_funding() to authenticated;
grant execute on function public.student_contribute_community_funding(bigint) to authenticated;
grant execute on function public.teacher_get_community_funding() to authenticated;
grant execute on function public.teacher_create_community_funding(text, jsonb) to authenticated;
grant execute on function public.teacher_save_community_funding_stage(integer, bigint, text, text) to authenticated;
grant execute on function public.teacher_set_community_funding_status(text) to authenticated;

notify pgrst, 'reload schema';
