-- =============================================================================
-- 2026-12-04  Guild5 재마감(REOPEN → 다시 FINAL) 시 영토 자금이 0이 되는 버그 수정
--
-- 원인
--   guild5_build_territory_auction_economy 는 "아직 어떤 마감 버전에서도 쓰지 않은
--   가장 오래된 경매"를 고른다. 같은 달을 다시 마감하면, 그 달의 경매(예: 9회차)는
--   이전 버전(v1)이 이미 썼기 때문에 건너뛰고, 남은 경매가 없어서 0골드가 된다.
--
-- 수정 (기존 함수는 그대로 두고 트리거만 보강)
--   1. 새 마감 버전에 previous_version_id 가 있고, 이전 버전이 경매 자금을 갖고 있으면
--      → 같은 경매 수치를 그대로 이어받는다 (영토 이름·세율은 현재 설정 기준으로 다시 계산)
--      → 이전 버전이 없거나 경매가 비어 있으면 기존 방식 그대로
--   2. 이미 0으로 잘못 만들어진 재마감 버전의 영토 자금을 이전 버전 값으로 복구
--      (아직 그 경매로 세금이 매겨지지 않은 경우에만)
-- =============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.guild5_capture_territory_auction_economy_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_closure public.guild5_month_closures%rowtype;
  v_item jsonb;
begin
  select * into v_closure
  from public.guild5_month_closures c
  where c.id=NEW.closure_id;

  if v_closure.id is null then
    raise exception '[G5 ECON] closure not found for version %.',NEW.id;
  end if;

  -- [2026-12-04] 같은 달 재마감: 이전 버전이 쓴 경매를 그대로 이어받는다.
  if NEW.previous_version_id is not null and exists (
    select 1 from public.guild5_territory_economy_snapshots prev
    where prev.version_id=NEW.previous_version_id and prev.auction_id is not null
  ) then
    insert into public.guild5_territory_economy_snapshots(
      version_id,classroom_id,season_id,year_month,slot_no,
      territory_id,territory_name_snapshot,territory_description_snapshot,
      tax_rate_percent_snapshot,auction_category,
      auction_id,auction_round_number,auction_school_year,auction_ended_at,
      settled_item_count,auction_gold_spend,super_pass_consumed_count,
      super_pass_equivalent_value,gross_spend,projected_revenue
    )
    select
      NEW.id,
      v_closure.classroom_id,
      v_closure.season_id,
      v_closure.year_month,
      prev.slot_no,
      coalesce(t.id,prev.territory_id),
      coalesce(t.territory_name,prev.territory_name_snapshot),
      coalesce(t.description,prev.territory_description_snapshot),
      coalesce(t.tax_rate_percent,prev.tax_rate_percent_snapshot,0),
      prev.auction_category,
      prev.auction_id,prev.auction_round_number,prev.auction_school_year,prev.auction_ended_at,
      prev.settled_item_count,prev.auction_gold_spend,prev.super_pass_consumed_count,
      prev.super_pass_equivalent_value,prev.gross_spend,
      round(prev.auction_gold_spend::numeric * coalesce(t.tax_rate_percent,prev.tax_rate_percent_snapshot,0)::numeric / 100, 2)
    from public.guild5_territory_economy_snapshots prev
    left join public.guild5_territories t
      on t.classroom_id=v_closure.classroom_id
     and t.season_id=v_closure.season_id
     and t.slot_no=prev.slot_no
    where prev.version_id=NEW.previous_version_id
    on conflict(version_id,slot_no) do nothing;

    return NEW;
  end if;

  for v_item in
    select value
    from jsonb_array_elements(
      public.guild5_build_territory_auction_economy(v_closure.classroom_id,v_closure.season_id)
    )
  loop
    insert into public.guild5_territory_economy_snapshots(
      version_id,classroom_id,season_id,year_month,slot_no,
      territory_id,territory_name_snapshot,territory_description_snapshot,
      tax_rate_percent_snapshot,auction_category,
      auction_id,auction_round_number,auction_school_year,auction_ended_at,
      settled_item_count,auction_gold_spend,super_pass_consumed_count,
      super_pass_equivalent_value,gross_spend,projected_revenue
    )
    values(
      NEW.id,
      v_closure.classroom_id,
      v_closure.season_id,
      v_closure.year_month,
      (v_item->>'slot_no')::smallint,
      nullif(v_item->>'territory_id','')::bigint,
      v_item->>'territory_name',
      v_item->>'territory_description',
      coalesce((v_item->>'tax_rate_percent')::numeric,0),
      v_item->>'auction_category',
      nullif(v_item->>'auction_id','')::integer,
      nullif(v_item->>'auction_round_number','')::integer,
      nullif(v_item->>'auction_school_year','')::integer,
      nullif(v_item->>'auction_ended_at','')::timestamptz,
      coalesce((v_item->>'settled_item_count')::integer,0),
      coalesce((v_item->>'auction_gold_spend')::bigint,0),
      coalesce((v_item->>'super_pass_consumed_count')::integer,0),
      coalesce((v_item->>'super_pass_equivalent_value')::bigint,0),
      coalesce((v_item->>'gross_spend')::bigint,0),
      coalesce((v_item->>'projected_revenue')::numeric,0)
    )
    on conflict(version_id,slot_no) do nothing;
  end loop;

  return NEW;
end;
$function$;

-- 2. 이미 0으로 만들어진 재마감 버전 복구 (세금이 아직 매겨지지 않은 버전만)
UPDATE public.guild5_territory_economy_snapshots cur
SET auction_id = prev.auction_id,
    auction_round_number = prev.auction_round_number,
    auction_school_year = prev.auction_school_year,
    auction_ended_at = prev.auction_ended_at,
    settled_item_count = prev.settled_item_count,
    auction_gold_spend = prev.auction_gold_spend,
    super_pass_consumed_count = prev.super_pass_consumed_count,
    super_pass_equivalent_value = prev.super_pass_equivalent_value,
    gross_spend = prev.gross_spend,
    projected_revenue = round(prev.auction_gold_spend::numeric * cur.tax_rate_percent_snapshot::numeric / 100, 2)
FROM public.guild5_closure_versions v,
     public.guild5_territory_economy_snapshots prev
WHERE v.id = cur.version_id
  AND v.previous_version_id IS NOT NULL
  AND prev.version_id = v.previous_version_id
  AND prev.slot_no = cur.slot_no
  AND cur.auction_id IS NULL
  AND prev.auction_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.guild5_territory_tax_assessments a
    WHERE a.version_id = cur.version_id AND a.voided_at IS NULL
  );

COMMIT;
NOTIFY pgrst, 'reload schema';
