-- =====================================================================
-- B.R.A.N.D 2.0 — 회고의 망루 3차: 특별 편린 여러 개 (없는 쪽 우선)
-- WATCHTOWER_P3_20261216
-- =====================================================================
-- 먼저 APPLY_WATCHTOWER_P2_ROULETTE.sql 이 적용되어 있어야 함
--
-- 바뀌는 것
--  1) 룰렛 특별 편린을 여러 개(최대 3개) 지정할 수 있음
--     특별 편린 칸(10%)에 당첨되면 아직 없는 편린 중에서 무작위로 하나,
--     모두 가지고 있으면 편린 조각 5개
--  2) 5-4반(학급 1) 특별 편린을 바라카스(CHAR-096) · 모르가나(CHAR-095)로 지정
--     두 편린은 영입 경로가 EVENT_ONLY라 상점에서 살 수 없고 레이드 전리품에도 나오지 않음
--  3) 바뀌는 함수: wt_spin_roulette(특별 편린 부분만), wt_get_roulette(목록 추가),
--     wt_teacher_get_roulette(목록 추가), wt_teacher_set_roulette_special(목록도 함께 저장)
--     새 함수: _wt_special_ids, wt_teacher_set_roulette_specials
--
-- 기존 B.R.A.N.D 테이블·함수는 수정하지 않음 (watchtower_settings 에 칸 1개 추가)
-- 여러 번 실행해도 안전함
-- =====================================================================

-- 아래 전체를 한 묶음으로 적용 (중간에 오류가 나면 아무것도 바뀌지 않음)
begin;

alter table public.watchtower_settings
  add column if not exists roulette_special_character_ids bigint[] not null default '{}'::bigint[];

-- 특별 편린 목록 (새 칸이 비어 있으면 예전 한 칸 값을 사용), 활성 편린만
create or replace function public._wt_special_ids(p_s public.watchtower_settings)
returns bigint[]
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(array_agg(x.id order by x.ord), '{}'::bigint[])
  from (
    select u.id, u.ord
    from unnest(case when coalesce(array_length(p_s.roulette_special_character_ids, 1), 0) > 0
                     then p_s.roulette_special_character_ids
                     when p_s.roulette_special_character_id is not null
                     then array[p_s.roulette_special_character_id]
                     else '{}'::bigint[] end) with ordinality as u(id, ord)
    join public.characters c on c.id = u.id and c.is_active
  ) x;
$function$;

-- 교사: 특별 편린 여러 개 지정 (최대 3개)
create or replace function public.wt_teacher_set_roulette_specials(p_character_ids bigint[])
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_ids bigint[];
begin
  perform public.ensure_teacher_role();
  perform public._wt_settings(v_classroom_id);
  select coalesce(array_agg(distinct_id order by first_ord), '{}'::bigint[]) into v_ids
  from (select u.id as distinct_id, min(u.ord) as first_ord
        from unnest(coalesce(p_character_ids, '{}'::bigint[])) with ordinality as u(id, ord)
        where u.id is not null group by u.id) d;
  if coalesce(array_length(v_ids, 1), 0) > 3 then
    raise exception '특별 편린은 3개까지 지정할 수 있어요.' using errcode = 'P0612';
  end if;
  if exists (select 1 from unnest(v_ids) i where not exists (select 1 from public.characters c where c.id = i and c.is_active)) then
    raise exception '사용할 수 있는 편린이 아니에요.' using errcode = 'P0612';
  end if;
  update public.watchtower_settings
     set roulette_special_character_ids = v_ids,
         roulette_special_character_id = v_ids[1],
         updated_at = now()
   where classroom_id = v_classroom_id;
  return public.wt_teacher_get_roulette();
end;
$function$;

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
  v_special_ids bigint[];
  v_pick_id bigint;
  r jsonb;
begin
  select classroom_id, name into v_classroom_id, v_name from public.students where id = v_student_id;
  v_official := public.is_official_participant(v_student_id);
  v_s := public._wt_settings(v_classroom_id);

  if v_today > v_s.roulette_until then
    raise exception '룰렛은 끝났어요.' using errcode = 'P0612';
  end if;
  v_special_ids := public._wt_special_ids(v_s);
  if coalesce(array_length(v_special_ids, 1), 0) = 0 then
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
    -- 특별 편린이 여러 개면 '아직 없는 편린'부터 무작위로 하나. 모두 가지고 있으면 편린 조각 5개
    select c.id, c.name into v_pick_id, v_char_name
    from unnest(v_special_ids) as sid
    join public.characters c on c.id = sid
    where not exists (select 1 from public.student_characters sc
                      where sc.student_id = v_student_id and sc.character_id = c.id and sc.is_owned)
    order by random()
    limit 1;

    if v_pick_id is not null then
      insert into public.student_characters(classroom_id, student_id, character_id, is_owned, acquired_at, acquired_via, revoked_at, revoke_reason)
      values (v_classroom_id, v_student_id, v_pick_id, true, now(), 'WATCHTOWER_ROULETTE', null, null)
      on conflict (student_id, character_id) do update
        set classroom_id = excluded.classroom_id, is_owned = true, acquired_at = now(),
            acquired_via = 'WATCHTOWER_ROULETTE', revoked_at = null, revoke_reason = null
        where public.student_characters.is_owned = false
      returning id into v_sc_id;
    end if;

    if v_sc_id is null then
      v_outcome := 'SPECIAL_DUP';
      select string_agg(c.name, ' · ' order by array_position(v_special_ids, c.id)) into v_char_name
      from public.characters c where c.id = any(v_special_ids);
      v_frag := public._wt_credit_fragments(v_student_id, v_classroom_id, 5, v_spin_id, '회고의 망루 룰렛 · 특별 편린 모두 보유');
      v_detail := jsonb_build_object('character_name', v_char_name, 'amount', 5, 'balance', v_frag, 'all_owned', true);
    else
      insert into public.character_acquisition_events(classroom_id, student_id, character_id, event_type, actor_user_id, reason, metadata)
      values (v_classroom_id, v_student_id, v_pick_id, 'TEACHER_GRANT', auth.uid(),
              '회고의 망루 룰렛', jsonb_build_object('source', 'WATCHTOWER_ROULETTE', 'spin_id', v_spin_id));
      v_detail := jsonb_build_object('character_id', v_pick_id, 'character_name', v_char_name);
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
  v_specials jsonb;
  v_special_ids bigint[];
begin
  select classroom_id into v_classroom_id from public.students where id = v_student_id;
  v_s := public._wt_settings(v_classroom_id);

  select count(*)::integer into v_tickets
  from public.watchtower_tickets t where t.student_id = v_student_id and t.spun_at is null;
  select count(*)::integer into v_my_beacon from public.watchtower_beacon_logs b where b.student_id = v_student_id;

  v_special_ids := public._wt_special_ids(v_s);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'name', c.name, 'epithet', c.epithet,
           'resource_kind', c.resource_kind, 'emoji', c.emoji,
           'image_url', coalesce(c.card_image_url, c.resource_url, c.full_image_url),
           'owned', exists (select 1 from public.student_characters sc
                            where sc.student_id = v_student_id and sc.character_id = c.id and sc.is_owned))
           order by array_position(v_special_ids, c.id)), '[]'::jsonb)
    into v_specials
  from public.characters c where c.id = any(v_special_ids);

  select jsonb_build_object(
           'id', c.id, 'name', c.name, 'epithet', c.epithet,
           'resource_kind', c.resource_kind, 'emoji', c.emoji,
           'image_url', coalesce(c.card_image_url, c.resource_url, c.full_image_url),
           'owned', exists (select 1 from public.student_characters sc
                            where sc.student_id = v_student_id and sc.character_id = c.id and sc.is_owned))
    into v_special
  from public.characters c where c.id = v_special_ids[1];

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
    'ready', coalesce(array_length(v_special_ids, 1), 0) > 0,
    'tickets', v_tickets,
    'wood_capped', v_my_beacon >= v_s.beacon_cap_per_student,
    'slots', public._wt_roulette_slots(),
    'special', v_special,
    'specials', v_specials,
    'ad_passes', v_passes,
    'recent', v_recent
  );
end;
$function$;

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
    'special_character_ids', to_jsonb(public._wt_special_ids(v_s)),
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
     set roulette_special_character_id = p_character_id,
         roulette_special_character_ids = case when p_character_id is null then '{}'::bigint[] else array[p_character_id] end,
         updated_at = now()
   where classroom_id = v_classroom_id;
  return public.wt_teacher_get_roulette();
end;
$function$;

-- 5-4반 특별 편린 지정: 바라카스 · 모르가나 (이름과 번호로 한 번 더 확인)
update public.watchtower_settings s
   set roulette_special_character_ids = array[105, 104]::bigint[],
       roulette_special_character_id = 105,
       updated_at = now()
 where s.classroom_id = 1
   and exists (select 1 from public.characters where id = 105 and character_uid = 'CHAR-096' and name = '바라카스')
   and exists (select 1 from public.characters where id = 104 and character_uid = 'CHAR-095' and name = '모르가나');

revoke all on function public._wt_special_ids(public.watchtower_settings) from public, anon, authenticated;
revoke all on function public.wt_teacher_set_roulette_specials(bigint[]) from public, anon;
grant execute on function public.wt_teacher_set_roulette_specials(bigint[]) to authenticated;

commit;

notify pgrst, 'reload schema';
-- =====================================================================
-- 끝
-- =====================================================================
