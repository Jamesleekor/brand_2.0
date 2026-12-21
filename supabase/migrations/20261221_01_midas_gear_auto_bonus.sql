-- =====================================================================
-- B.R.A.N.D 2.0 — 미다스 기어: 효과 기간 중 GOLD·CRYSTAL 보상 즉시 2배 자동 정산
-- 2026-12-21 · (DB에는 이미 적용됨 — 저장소 기록용)
-- 기존 함수(create_transaction 등)는 수정하지 않고, transactions에 AFTER INSERT 트리거만 추가.
-- =====================================================================

-- 1) 이 거래가 '보상'인지 판정 (환급·복구·교환·P2P·예금 등은 제외)
create or replace function public._midas_gear_is_reward(
  p_source_type public.transaction_source_type,
  p_memo text
) returns boolean
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select case
    when p_source_type = any(array[
        'DAILY_QUEST','CLASS_PARTICIPATION','ATTENDANCE_BONUS','ATTENDANCE_STREAK',
        'PRIMARY_JOB_WAGE','ASSIGNMENT_SUBMIT','ASSIGNMENT_EXCELLENCE','GUILD_MISSION_REWARD',
        'ACHIEVEMENT_RECOGNITION','ACHIEVEMENT_REWARD','RAID_REWARD','RAID_LOOT',
        'DIMENSIONAL_GATE_REWARD','EXPEDITION_REWARD',
        'WATCHTOWER_SOLVE','WATCHTOWER_AUTHOR','WATCHTOWER_ROULETTE'
      ]::public.transaction_source_type[])
      then true
    -- 교사 지급은 '보상' 카테고리만 (면세의 칙서 환급, 복구, 전달, 시장, 미다스 기어 자체 등은 제외)
    when p_source_type = 'TEACHER_GRANT'::public.transaction_source_type
      then coalesce(p_memo,'') ~ '^\[교사 (지급|크리스탈 지급)\] \[(수업|MVP|길드|생활|과제|미술|이벤트|일일퀘스트|랜덤박스)\]'
    -- 기타 중에서는 업적 마일스톤 자동 보상만
    when p_source_type = 'OTHER'::public.transaction_source_type
      then coalesce(p_memo,'') like '[업적 마일스톤]%'
    else false
  end;
$$;

-- 2) 해당 시각에 학생의 미다스 기어 효과가 켜져 있는지 (사용 기록 metadata의 시작·종료 시각 기준, KST)
create or replace function public._midas_gear_active(
  p_student_id integer,
  p_at timestamptz
) returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select exists(
    select 1
    from public.inventory_events e
    join public.market_items m on m.id = e.item_id
    where e.student_id = p_student_id
      and e.event_type = 'USE'
      and m.name like '%미다스 기어%'
      and e.metadata ? 'effect_start_kst'
      and e.metadata ? 'effect_end_kst'
      and p_at >= ((e.metadata->>'effect_start_kst')::timestamp at time zone 'Asia/Seoul')
      and p_at <  ((e.metadata->>'effect_end_kst')::timestamp at time zone 'Asia/Seoul')
  );
$$;

-- 3) 트리거 함수: 보상이 기록되는 순간 같은 금액을 한 번 더 지급
create or replace function public.trg_midas_gear_auto_bonus()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if new.amount <= 0
     or new.value_token not in ('GOLD'::public.value_token_type, 'CRYSTAL'::public.value_token_type)
     or coalesce(new.is_reversed, false) then
    return null;
  end if;

  if not public._midas_gear_is_reward(new.source_type, new.memo) then
    return null;
  end if;

  if not public._midas_gear_active(new.student_id, new.created_at) then
    return null;
  end if;

  begin
    perform public.create_transaction(
      new.student_id,
      new.value_token,
      new.amount,
      'TEACHER_GRANT'::public.transaction_source_type,
      null,
      0,
      format('[미다스 기어 자동 정산] 보상 2배 · 원거래 #%s · %s', new.id, left(coalesce(new.memo,''), 120))
    );
  exception when others then
    raise warning '[미다스 기어] 자동 정산 실패 tx=% : %', new.id, sqlerrm;
  end;

  return null;
end;
$$;

drop trigger if exists trg_90_midas_gear_auto_bonus on public.transactions;
create trigger trg_90_midas_gear_auto_bonus
after insert on public.transactions
for each row
execute function public.trg_midas_gear_auto_bonus();

revoke all on function public.trg_midas_gear_auto_bonus() from public, anon, authenticated;
revoke all on function public._midas_gear_active(integer, timestamptz) from public, anon, authenticated;
