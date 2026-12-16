-- =====================================================================
-- B.R.A.N.D 2.0 — 회고의 망루 2차: 룰렛 + 단답형 정확히 일치 채점
-- WATCHTOWER_P2_20261216
-- =====================================================================
-- 먼저 APPLY_WATCHTOWER_P1.sql, APPLY_WATCHTOWER_P1B_SUBJECT.sql 이 적용되어 있어야 함
--
-- 바뀌는 것
--  1) 단답형: 학생 답이 허용 정답과 '똑같을 때만' 정답 (띄어쓰기·대소문자만 무시)
--     → wt_submit_answer 의 비교 한 줄만 바뀜 (나머지 그대로)
--  2) 룰렛 (12월 31일까지, 닫힌 시간에도 돌릴 수 있음)
--     봉화 장작 30 · 복지기금 기부권 15 · 광고 게시권 15 · 편린 조각×4 12
--     간식 쿠폰 8 · 한 번 더 10 · 망루 특별 편린 10  (합 100)
--     - 장작 10개를 다 보탠 학생은 장작 칸이 '한 번 더'로 바뀜
--     - '한 번 더'는 뽑기권을 쓰지 않음
--     - 특별 편린 중복이면 편린 조각 5개
--     - 테스트 계정은 봉화 장작·복지기금에 실제로 반영하지 않음, 전체 알림도 없음
--     - 특별 편린은 선생님이 망루 운영 > 룰렛에서 지정해야 룰렛이 열림
--  3) 광고 게시권: 기존 광고 신청·승인 함수는 그대로. 광고가 승인되어
--     광고비가 빠진 뒤 게시권을 쓰면 그 광고비를 돌려받음 (광고 1개당 1번)
--  4) wt_get_status 에 룰렛 운영 날짜(roulette_until, roulette_open)만 추가
--
-- 안전 원칙
--  - 기존 B.R.A.N.D 테이블·함수는 수정하지 않음
--    (watchtower_settings 에 칸 1개 추가, 새 테이블 2개, 새 함수, 거래 종류 1개 추가)
--  - 여러 번 실행해도 안전함
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 거래 종류 추가 (이미 있으면 건너뜀)
-- ---------------------------------------------------------------------
alter type public.transaction_source_type add value if not exists 'WATCHTOWER_ROULETTE';

-- 아래 전체를 한 묶음으로 적용 (중간에 오류가 나면 아무것도 바뀌지 않음)
begin;

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------
alter table public.watchtower_settings
  add column if not exists roulette_special_character_id bigint references public.characters(id);

create table if not exists public.watchtower_roulette_spins (
  id            bigserial primary key,
  classroom_id  integer not null references public.classrooms(id),
  student_id    integer not null references public.students(id),
  ticket_id     bigint not null references public.watchtower_tickets(id),
  slot          text not null check (slot in ('WOOD','WELFARE','AD_PASS','FRAGMENT4','SNACK','ONE_MORE','SPECIAL')),
  outcome       text not null,
  detail        jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists watchtower_roulette_spins_student_idx on public.watchtower_roulette_spins (student_id, created_at desc);
create index if not exists watchtower_roulette_spins_class_idx on public.watchtower_roulette_spins (classroom_id, created_at desc);

create table if not exists public.watchtower_reward_passes (
  id            bigserial primary key,
  classroom_id  integer not null references public.classrooms(id),
  student_id    integer not null references public.students(id),
  spin_id       bigint references public.watchtower_roulette_spins(id),
  kind          text not null check (kind in ('AD_PASS')),
  status        text not null default 'UNUSED' check (status in ('UNUSED','USED')),
  used_ad_id    bigint unique references public.secondary_job_service_ads(id),
  refund_tx_id  bigint,
  created_at    timestamptz not null default now(),
  used_at       timestamptz
);
create index if not exists watchtower_reward_passes_student_idx on public.watchtower_reward_passes (student_id, status);

alter table public.watchtower_roulette_spins enable row level security;
alter table public.watchtower_reward_passes enable row level security;
revoke all on public.watchtower_roulette_spins from anon, authenticated;
revoke all on public.watchtower_reward_passes from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. 기존 망루 함수 교체 (단답형 채점, 상태에 룰렛 날짜)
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
    'short_answer_extra_chars', v_s.short_answer_extra_chars,
    'roulette_until', v_s.roulette_until,
    'roulette_open', v_today <= v_s.roulette_until
  );
end;
$function$;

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
      raise exception '답이 너무 길어요. 정답만 적어 주세요.' using errcode = 'P0612';
    end if;
    -- 허용 정답과 똑같을 때만 정답 (띄어쓰기·대소문자만 무시)
    select exists (
      select 1 from unnest(v_k.accepted_answers) x
      where public._wt_norm(x) <> '' and public._wt_norm(x) = public._wt_norm(v_answer)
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
-- 3. 룰렛 칸 (확률 합 100) — 서버가 결과를 정한다
-- ---------------------------------------------------------------------
create or replace function public._wt_roulette_slots()
returns jsonb
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_array(
    jsonb_build_object('key','WOOD',      'label','봉화 장작 1개',          'weight',30, 'tier','일반'),
    jsonb_build_object('key','WELFARE',   'label','복지기금 기부권 +1,000골드','weight',15, 'tier','일반'),
    jsonb_build_object('key','AD_PASS',   'label','2차직업 광고 게시권',     'weight',15, 'tier','일반'),
    jsonb_build_object('key','FRAGMENT4', 'label','편린 조각 ×4',           'weight',12, 'tier','희귀'),
    jsonb_build_object('key','SNACK',     'label','간식 쿠폰',              'weight',8,  'tier','희귀'),
    jsonb_build_object('key','ONE_MORE',  'label','한 번 더!',              'weight',10, 'tier','보너스'),
    jsonb_build_object('key','SPECIAL',   'label','망루 특별 편린',          'weight',10, 'tier','전설')
  );
$function$;

-- 편린 조각 지급 (원정대 조각 잔액에 더하고 기록을 남김)
create or replace function public._wt_credit_fragments(
  p_student_id integer, p_classroom_id integer, p_amount integer, p_spin_id bigint, p_reason text)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_balance integer;
  v_new integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('EXPEDITION_FRAGMENT|' || p_student_id::text, 0));
  insert into public.expedition_fragment_balances(student_id, classroom_id, balance)
  values (p_student_id, p_classroom_id, 0)
  on conflict (student_id) do nothing;
  select balance into v_balance from public.expedition_fragment_balances
  where student_id = p_student_id for update;
  v_new := v_balance + p_amount;
  update public.expedition_fragment_balances set balance = v_new where student_id = p_student_id;
  insert into public.expedition_fragment_ledger(
    classroom_id, student_id, delta, balance_after, event_type,
    source_run_id, source_character_id, request_id, actor_user_id, metadata)
  values (
    p_classroom_id, p_student_id, p_amount, v_new, 'TEACHER_ADJUST',
    null, null, gen_random_uuid(), auth.uid(),
    jsonb_build_object('source', 'WATCHTOWER_ROULETTE', 'spin_id', p_spin_id, 'reason', p_reason));
  return v_new;
end;
$function$;

-- 간식 쿠폰 지급 (학급의 '[원정] 간식 쿠폰' 같은 간식 교환권 상품). 없으면 null
create or replace function public._wt_grant_snack_coupon(p_student_id integer, p_classroom_id integer, p_spin_id bigint)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_item public.market_items%rowtype;
  v_lot_id bigint;
begin
  select * into v_item from public.market_items
  where classroom_id = p_classroom_id and item_type = 'TICKET' and use_mode = 'SNACK_EXCHANGE'
    and is_active = true and is_archived = false
  order by id desc limit 1;
  if v_item.id is null then
    return null;
  end if;

  insert into public.student_inventory(classroom_id, student_id, item_id, owned_quantity, reserved_quantity)
  values (p_classroom_id, p_student_id, v_item.id, 1, 0)
  on conflict (student_id, item_id) do update
    set owned_quantity = public.student_inventory.owned_quantity + 1,
        classroom_id = excluded.classroom_id,
        updated_at = now();

  insert into public.inventory_purchase_lots(
    classroom_id, student_id, item_id, acquisition_source,
    original_quantity, remaining_quantity, reserved_quantity,
    unit_paid_gold, resale_eligible, source_ref_type, source_ref_id, metadata)
  values (
    p_classroom_id, p_student_id, v_item.id, 'EVENT_REWARD',
    1, 1, 0, null, false, 'WATCHTOWER_ROULETTE', p_spin_id,
    jsonb_build_object('source', 'WATCHTOWER_ROULETTE', 'spin_id', p_spin_id))
  returning id into v_lot_id;

  insert into public.inventory_events(
    classroom_id, student_id, item_id, event_type, quantity_delta, reserved_delta, purchase_lot_id, metadata)
  values (
    p_classroom_id, p_student_id, v_item.id, 'CORRECTION', 1, 0, v_lot_id,
    jsonb_build_object('event_subtype', 'WATCHTOWER_ROULETTE', 'source_ref_type', 'WATCHTOWER_ROULETTE', 'source_ref_id', p_spin_id));

  return v_item.name;
end;
$function$;

-- 광고비를 돌려받을 수 있는 내 광고 (승인되어 광고비가 빠졌고, 아직 돌려받지 않은 것)
create or replace function public._wt_ad_pass_target(p_student_id integer, p_pass_created_at timestamptz)
returns bigint
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select a.id
  from public.secondary_job_service_ads a
  where a.student_id = p_student_id
    and a.fee_transaction_id is not null
    and a.status in ('ACTIVE', 'EXPIRED')
    and a.reviewed_at >= p_pass_created_at - interval '7 days'
    and not exists (select 1 from public.watchtower_reward_passes p where p.used_ad_id = a.id)
  order by a.reviewed_at desc, a.id desc
  limit 1;
$function$;

-- ---------------------------------------------------------------------
-- 4. 학생: 룰렛 화면 정보
-- ---------------------------------------------------------------------
create or replace function public.wt_get_roulette()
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
  v_tickets integer;
  v_my_beacon integer;
  v_special jsonb;
  v_passes jsonb;
  v_recent jsonb;
begin
  select classroom_id into v_classroom_id from public.students where id = v_student_id;
  v_s := public._wt_settings(v_classroom_id);

  select count(*)::integer into v_tickets
  from public.watchtower_tickets t where t.student_id = v_student_id and t.spun_at is null;
  select count(*)::integer into v_my_beacon from public.watchtower_beacon_logs b where b.student_id = v_student_id;

  select jsonb_build_object(
           'id', c.id, 'name', c.name, 'epithet', c.epithet,
           'resource_kind', c.resource_kind, 'emoji', c.emoji,
           'image_url', coalesce(c.card_image_url, c.resource_url, c.full_image_url),
           'owned', exists (select 1 from public.student_characters sc
                            where sc.student_id = v_student_id and sc.character_id = c.id and sc.is_owned))
    into v_special
  from public.characters c where c.id = v_s.roulette_special_character_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'created_at', p.created_at,
           'target_ad', (select jsonb_build_object('id', a.id, 'fee_gold', a.fee_gold_snapshot,
                                                   'duration_days', a.duration_days, 'service_title', sv.title)
                         from public.secondary_job_service_ads a
                         join public.secondary_job_services sv on sv.id = a.service_id
                         where a.id = public._wt_ad_pass_target(v_student_id, p.created_at)))
           order by p.created_at), '[]'::jsonb)
    into v_passes
  from public.watchtower_reward_passes p
  where p.student_id = v_student_id and p.kind = 'AD_PASS' and p.status = 'UNUSED';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'slot', x.slot, 'outcome', x.outcome, 'detail', x.detail, 'created_at', x.created_at)
           order by x.created_at desc), '[]'::jsonb)
    into v_recent
  from (select * from public.watchtower_roulette_spins r
        where r.student_id = v_student_id order by r.created_at desc limit 10) x;

  return jsonb_build_object(
    'open', v_today <= v_s.roulette_until,
    'until', v_s.roulette_until,
    'ready', v_s.roulette_special_character_id is not null,
    'tickets', v_tickets,
    'wood_capped', v_my_beacon >= v_s.beacon_cap_per_student,
    'slots', public._wt_roulette_slots(),
    'special', v_special,
    'ad_passes', v_passes,
    'recent', v_recent
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 5. 학생: 룰렛 돌리기 (뽑기권 1장, '한 번 더'면 뽑기권이 그대로 남음)
-- ---------------------------------------------------------------------
create or replace function public.wt_spin_roulette()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_classroom_id integer;
  v_name text;
  v_official boolean;
  v_s public.watchtower_settings%rowtype;
  v_today date := public._wt_now_kst()::date;
  v_ticket public.watchtower_tickets%rowtype;
  v_slots jsonb := public._wt_roulette_slots();
  v_roll numeric := random() * 100;
  v_acc numeric := 0;
  v_slot text;
  v_outcome text;
  v_detail jsonb := '{}'::jsonb;
  v_spin_id bigint;
  v_my_beacon integer;
  v_sc_id bigint;
  v_item_name text;
  v_frag integer;
  v_char_name text;
  r jsonb;
begin
  select classroom_id, name into v_classroom_id, v_name from public.students where id = v_student_id;
  v_official := public.is_official_participant(v_student_id);
  v_s := public._wt_settings(v_classroom_id);

  if v_today > v_s.roulette_until then
    raise exception '룰렛은 끝났어요.' using errcode = 'P0612';
  end if;
  if v_s.roulette_special_character_id is null then
    raise exception '룰렛을 준비하고 있어요. 조금만 기다려 주세요.' using errcode = 'P0612';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('WATCHTOWER_ROULETTE|' || v_student_id::text, 0));

  select * into v_ticket from public.watchtower_tickets
  where student_id = v_student_id and spun_at is null
  order by granted_at, id limit 1
  for update;
  if v_ticket.id is null then
    raise exception '룰렛 뽑기권이 없어요.' using errcode = 'P0612';
  end if;

  -- 확률표에서 칸 고르기
  for r in select * from jsonb_array_elements(v_slots) loop
    v_acc := v_acc + (r ->> 'weight')::numeric;
    if v_roll < v_acc then
      v_slot := r ->> 'key';
      exit;
    end if;
  end loop;
  v_slot := coalesce(v_slot, 'ONE_MORE');
  v_outcome := v_slot;

  insert into public.watchtower_roulette_spins (classroom_id, student_id, ticket_id, slot, outcome)
  values (v_classroom_id, v_student_id, v_ticket.id, v_slot, v_slot)
  returning id into v_spin_id;

  if v_slot = 'WOOD' then
    select count(*)::integer into v_my_beacon from public.watchtower_beacon_logs where student_id = v_student_id;
    if v_my_beacon >= v_s.beacon_cap_per_student then
      v_outcome := 'ONE_MORE';
      v_detail := jsonb_build_object('reason', 'WOOD_CAPPED');
    elsif v_official then
      insert into public.watchtower_beacon_logs (classroom_id, student_id, source)
      values (v_classroom_id, v_student_id, 'ROULETTE');
      v_detail := jsonb_build_object('my_beacon', v_my_beacon + 1);
    else
      v_detail := jsonb_build_object('test_account', true);
    end if;

  elsif v_slot = 'WELFARE' then
    if v_official then
      perform public.collect_to_welfare_fund(v_classroom_id, 1000, 'WATCHTOWER_ROULETTE'::public.transaction_source_type, null);
      v_detail := jsonb_build_object('amount', 1000);
    else
      v_detail := jsonb_build_object('amount', 1000, 'test_account', true);
    end if;

  elsif v_slot = 'AD_PASS' then
    insert into public.watchtower_reward_passes (classroom_id, student_id, spin_id, kind)
    values (v_classroom_id, v_student_id, v_spin_id, 'AD_PASS');

  elsif v_slot = 'FRAGMENT4' then
    v_frag := public._wt_credit_fragments(v_student_id, v_classroom_id, 4, v_spin_id, '회고의 망루 룰렛');
    v_detail := jsonb_build_object('amount', 4, 'balance', v_frag);

  elsif v_slot = 'SNACK' then
    v_item_name := public._wt_grant_snack_coupon(v_student_id, v_classroom_id, v_spin_id);
    if v_item_name is null then
      v_outcome := 'ONE_MORE';
      v_detail := jsonb_build_object('reason', 'NO_SNACK_COUPON_ITEM');
    else
      v_detail := jsonb_build_object('item_name', v_item_name);
    end if;

  elsif v_slot = 'SPECIAL' then
    select name into v_char_name from public.characters where id = v_s.roulette_special_character_id;
    insert into public.student_characters(
      classroom_id, student_id, character_id, is_owned, acquired_at, acquired_via, revoked_at, revoke_reason)
    values (v_classroom_id, v_student_id, v_s.roulette_special_character_id, true, now(), 'WATCHTOWER_ROULETTE', null, null)
    on conflict (student_id, character_id) do update
      set classroom_id = excluded.classroom_id, is_owned = true, acquired_at = now(),
          acquired_via = 'WATCHTOWER_ROULETTE', revoked_at = null, revoke_reason = null
      where public.student_characters.is_owned = false
    returning id into v_sc_id;

    if v_sc_id is null then
      v_outcome := 'SPECIAL_DUP';
      v_frag := public._wt_credit_fragments(v_student_id, v_classroom_id, 5, v_spin_id, '회고의 망루 룰렛 · 특별 편린 중복');
      v_detail := jsonb_build_object('character_name', v_char_name, 'amount', 5, 'balance', v_frag);
    else
      insert into public.character_acquisition_events(
        classroom_id, student_id, character_id, event_type, actor_user_id, reason, metadata)
      values (v_classroom_id, v_student_id, v_s.roulette_special_character_id, 'TEACHER_GRANT', auth.uid(),
              '회고의 망루 룰렛', jsonb_build_object('source', 'WATCHTOWER_ROULETTE', 'spin_id', v_spin_id));
      v_detail := jsonb_build_object('character_name', v_char_name);
      if v_official then
        perform public.broadcast_global_alert(
          v_classroom_id, 'GENERAL'::public.global_alert_category,
          format('%s 님이 회고의 망루 룰렛에서 특별 편린 「%s」을(를) 얻었어요!', v_name, v_char_name),
          '🔥', v_student_id, 'WATCHTOWER_ROULETTE', v_spin_id, 24);
      end if;
    end if;
  end if;

  if v_outcome <> 'ONE_MORE' then
    update public.watchtower_tickets set spun_at = now() where id = v_ticket.id;
  end if;

  update public.watchtower_roulette_spins set outcome = v_outcome, detail = v_detail where id = v_spin_id;

  return jsonb_build_object(
    'spin_id', v_spin_id,
    'slot', v_slot,
    'outcome', v_outcome,
    'detail', v_detail,
    'tickets_left', (select count(*) from public.watchtower_tickets t where t.student_id = v_student_id and t.spun_at is null)
  );
end;
$function$;

-- ---------------------------------------------------------------------
-- 6. 학생: 2차직업 광고 게시권 사용 = 승인된 내 광고의 광고비 돌려받기
--    (기존 광고 신청·승인 함수는 그대로 두고, 승인 뒤에 돌려줌)
-- ---------------------------------------------------------------------
create or replace function public.wt_use_ad_pass(p_pass_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_student_id integer := public._wt_require_student();
  v_pass public.watchtower_reward_passes%rowtype;
  v_ad_id bigint;
  v_ad public.secondary_job_service_ads%rowtype;
  v_tx_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('WATCHTOWER_ROULETTE|' || v_student_id::text, 0));
  select * into v_pass from public.watchtower_reward_passes
  where id = p_pass_id and student_id = v_student_id for update;
  if v_pass.id is null or v_pass.kind <> 'AD_PASS' then
    raise exception '광고 게시권을 찾을 수 없어요.' using errcode = 'P0612';
  end if;
  if v_pass.status <> 'UNUSED' then
    raise exception '이미 쓴 광고 게시권이에요.' using errcode = 'P0612';
  end if;

  v_ad_id := public._wt_ad_pass_target(v_student_id, v_pass.created_at);
  if v_ad_id is null then
    raise exception '돌려받을 광고비가 없어요. 2차직업 광고가 승인된 뒤에 써 주세요.' using errcode = 'P0612';
  end if;
  select * into v_ad from public.secondary_job_service_ads where id = v_ad_id for update;

  v_tx_id := public.create_transaction(
    v_student_id, 'GOLD', v_ad.fee_gold_snapshot,
    'WATCHTOWER_ROULETTE'::public.transaction_source_type, v_ad.id, 0,
    format('[회고의 망루] 광고 게시권 사용 · 광고비 %s골드 돌려받음 · ad=%s', v_ad.fee_gold_snapshot, v_ad.id));

  update public.watchtower_reward_passes
     set status = 'USED', used_ad_id = v_ad.id, refund_tx_id = v_tx_id, used_at = now()
   where id = v_pass.id;

  return jsonb_build_object('refunded_gold', v_ad.fee_gold_snapshot, 'ad_id', v_ad.id);
end;
$function$;

-- ---------------------------------------------------------------------
-- 7. 교사: 룰렛 운영 (특별 편린 지정, 기록 보기)
-- ---------------------------------------------------------------------
create or replace function public.wt_teacher_get_roulette()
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
  return jsonb_build_object(
    'until', v_s.roulette_until,
    'special_character_id', v_s.roulette_special_character_id,
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'uid', c.character_uid, 'name', c.name, 'epithet', c.epithet)
                       order by c.sort_order desc, c.id desc)
      from public.characters c where c.is_active), '[]'::jsonb),
    'tickets', jsonb_build_object(
      'granted', (select count(*) from public.watchtower_tickets t where t.classroom_id = v_classroom_id),
      'unspent', (select count(*) from public.watchtower_tickets t where t.classroom_id = v_classroom_id and t.spun_at is null)),
    'outcome_counts', coalesce((
      select jsonb_object_agg(x.outcome, x.cnt)
      from (select outcome, count(*) cnt from public.watchtower_roulette_spins
            where classroom_id = v_classroom_id group by outcome) x), '{}'::jsonb),
    'ad_passes', jsonb_build_object(
      'unused', (select count(*) from public.watchtower_reward_passes p where p.classroom_id = v_classroom_id and p.status = 'UNUSED'),
      'used', (select count(*) from public.watchtower_reward_passes p where p.classroom_id = v_classroom_id and p.status = 'USED')),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'student_name', x.name, 'slot', x.slot,
                                          'outcome', x.outcome, 'detail', x.detail, 'created_at', x.created_at)
                       order by x.created_at desc)
      from (select r.*, st.name from public.watchtower_roulette_spins r
            join public.students st on st.id = r.student_id
            where r.classroom_id = v_classroom_id order by r.created_at desc limit 30) x), '[]'::jsonb)
  );
end;
$function$;

create or replace function public.wt_teacher_set_roulette_special(p_character_id bigint)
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
  if p_character_id is not null and not exists (select 1 from public.characters where id = p_character_id and is_active) then
    raise exception '사용할 수 있는 편린이 아니에요.' using errcode = 'P0612';
  end if;
  update public.watchtower_settings
     set roulette_special_character_id = p_character_id, updated_at = now()
   where classroom_id = v_classroom_id;
  return public.wt_teacher_get_roulette();
end;
$function$;


-- ---------------------------------------------------------------------
-- 8. 실행 권한
-- ---------------------------------------------------------------------
revoke all on function public._wt_roulette_slots() from public, anon, authenticated;
revoke all on function public._wt_credit_fragments(integer, integer, integer, bigint, text) from public, anon, authenticated;
revoke all on function public._wt_grant_snack_coupon(integer, integer, bigint) from public, anon, authenticated;
revoke all on function public._wt_ad_pass_target(integer, timestamptz) from public, anon, authenticated;

revoke all on function public.wt_get_roulette() from public, anon;
revoke all on function public.wt_spin_roulette() from public, anon;
revoke all on function public.wt_use_ad_pass(bigint) from public, anon;
revoke all on function public.wt_teacher_get_roulette() from public, anon;
revoke all on function public.wt_teacher_set_roulette_special(bigint) from public, anon;

grant execute on function public.wt_get_roulette() to authenticated;
grant execute on function public.wt_spin_roulette() to authenticated;
grant execute on function public.wt_use_ad_pass(bigint) to authenticated;
grant execute on function public.wt_teacher_get_roulette() to authenticated;
grant execute on function public.wt_teacher_set_roulette_special(bigint) to authenticated;

commit;

notify pgrst, 'reload schema';
-- =====================================================================
-- 끝
-- =====================================================================
