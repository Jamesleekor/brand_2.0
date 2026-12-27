-- Publish a champion crest and roster from the final locked season month.
-- The historical records, point calculations, caller scope and RPC grants are preserved.
do $$
begin
  if md5(pg_get_functiondef('public.student_get_records_guild_hall()'::regprocedure))
      <> '22f360ac29da2de7b1b1986990a47d53' then
    raise exception 'Records guild hall function changed since preflight.';
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.student_get_records_guild_hall()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_student_id integer := public.current_student_id();
  v_entries jsonb;
begin
  if auth.uid() is null or v_classroom_id is null or v_student_id is null then
    raise exception '[RECORDS] authenticated classroom member context is required.' using errcode='P0930';
  end if;

  with curated as (
    select
      h.id,h.record_key,h.hall_key,h.record_type,h.title,h.subtitle,h.description,
      h.subject_kind,h.subject_display_name,h.subject_brand_name,h.school_year,h.season_label,
      h.period_label,h.occurred_on,h.rank_position,h.value_primary,h.value_secondary,h.denominator,
      h.unit,h.comparison_value,h.source_kind,h.metadata,h.sort_order
    from public.records_historical_entries h
    where h.status='ACTIVE' and h.hall_key='GUILD_HEGEMONY'
  ),
  finalized_months as (
    select
      c.id closure_id,c.season_id,c.year_month,c.current_version_id version_id,
      v.version_no,v.finalized_at,
      gs.school_year,coalesce(gs.display_name,gs.name) season_label,
      greatest((c.year_month||'-01')::date,coalesce(gs.starts_on,gs.start_date)) period_start,
      least(((c.year_month||'-01')::date + interval '1 month - 1 day')::date,coalesce(gs.ends_on,gs.end_date)) period_end
    from public.guild5_month_closures c
    join public.guild5_closure_versions v on v.id=c.current_version_id
    join public.guild_seasons gs on gs.id=c.season_id
    where c.classroom_id=v_classroom_id
      and c.lifecycle_state='FINALIZED'
      and c.current_version_id is not null
  ),
  live_month_guild as (
    select
      (-1000000000000::bigint - fm.version_id*10000 - g.guild_id)::bigint id,
      format('G5_MONTH_RATE_%s_%s_V%s',fm.year_month,g.guild_id,fm.version_no) record_key,
      'GUILD_HEGEMONY'::text hall_key,'BEST_MONTHLY_GS_RATE'::text record_type,
      '역대 최고 단일 월 GS'::text title,
      fm.year_month::text subtitle,null::text description,
      'GUILD'::text subject_kind,g.guild_name_at_close::text subject_display_name,null::text subject_brand_name,
      fm.school_year,fm.season_label,fm.year_month::text period_label,
      (fm.finalized_at at time zone 'Asia/Seoul')::date occurred_on,
      null::integer rank_position,g.total_gs::numeric value_primary,null::numeric value_secondary,
      g.monthly_max_gs::numeric denominator,'GS'::text unit,g.monthly_gs_rate::numeric comparison_value,
      'PRODUCTION_DERIVED'::text source_kind,
      jsonb_build_object('source','GUILD5_FINALIZED','closure_id',fm.closure_id,'version_id',fm.version_id,
        'version_no',fm.version_no,'formula_version',g.formula_version_at_close,'rate_percent',g.monthly_gs_rate) metadata,
      20::integer sort_order
    from finalized_months fm
    join public.guild5_guild_snapshots g on g.version_id=fm.version_id
    where g.monthly_max_gs is not null and g.monthly_gs_rate is not null
  ),
  month_rate_candidates as (
    select * from curated where record_type='BEST_MONTHLY_GS_RATE'
    union all
    select * from live_month_guild
  ),
  month_rate_ranked as (
    select c.*,rank() over(order by c.comparison_value desc nulls last)::integer new_rank
    from month_rate_candidates c
  ),
  month_rate_best as (
    select id,record_key,hall_key,record_type,title,subtitle,description,subject_kind,subject_display_name,
      subject_brand_name,school_year,season_label,period_label,occurred_on,new_rank rank_position,
      value_primary,value_secondary,denominator,unit,comparison_value,source_kind,metadata,
      20 + new_rank - 1 sort_order
    from month_rate_ranked where new_rank<=5
  ),
  live_month_student as (
    select
      (-2000000000000::bigint - fm.version_id*100000 - s.student_id)::bigint id,
      format('G5_MONTH_CONTRIB_RATE_%s_%s_V%s',fm.year_month,s.student_id,fm.version_no) record_key,
      'GUILD_HEGEMONY'::text hall_key,'BEST_MONTHLY_CONTRIBUTION_RATE'::text record_type,
      '역대 최고 월간 개인 기여도'::text title,fm.year_month::text subtitle,null::text description,
      'STUDENT'::text subject_kind,s.student_name_at_close::text subject_display_name,s.brand_name_at_close::text subject_brand_name,
      fm.school_year,fm.season_label,fm.year_month::text period_label,
      (fm.finalized_at at time zone 'Asia/Seoul')::date occurred_on,
      null::integer rank_position,s.final_contribution::numeric value_primary,null::numeric value_secondary,
      990::numeric denominator,'점'::text unit,round((s.final_contribution/990::numeric)*100,8) comparison_value,
      'PRODUCTION_DERIVED'::text source_kind,
      jsonb_build_object('source','GUILD5_FINALIZED','closure_id',fm.closure_id,'version_id',fm.version_id,
        'version_no',fm.version_no,'guild',s.guild_name_at_close,'rate_percent',round((s.final_contribution/990::numeric)*100,8)) metadata,
      30::integer sort_order
    from finalized_months fm
    join public.guild5_student_snapshots s on s.version_id=fm.version_id
    where s.source_flags->>'formula_version'='GUILD_CONTRIBUTION_V2_2026'
      and not exists (
        select 1
        from generate_series(fm.period_start,fm.period_end,interval '1 day') d(day)
        where not exists (
          select 1 from public.guild_members gm
          where gm.season_id=fm.season_id
            and gm.student_id=s.student_id
            and gm.joined_at::date<=d.day::date
            and (gm.left_at is null or gm.left_at::date>d.day::date)
        )
      )
  ),
  month_contrib_candidates as (
    select * from curated where record_type='BEST_MONTHLY_CONTRIBUTION_RATE'
    union all
    select * from live_month_student
  ),
  month_contrib_ranked as (
    select c.*,rank() over(order by c.value_primary desc nulls last)::integer new_rank
    from month_contrib_candidates c
  ),
  month_contrib_best as (
    select id,record_key,hall_key,record_type,title,subtitle,description,subject_kind,subject_display_name,
      subject_brand_name,school_year,season_label,period_label,occurred_on,new_rank rank_position,
      value_primary,value_secondary,denominator,unit,comparison_value,source_kind,metadata,30::integer sort_order
    from month_contrib_ranked where new_rank=1
  ),
  locked_seasons as (
    select gs.id season_id,gs.school_year,coalesce(gs.display_name,gs.name) season_label,
      coalesce(gs.starts_on,gs.start_date) season_start,coalesce(gs.ends_on,gs.end_date) season_end
    from public.guild_seasons gs
    where gs.classroom_id=v_classroom_id
      and gs.lifecycle_status='CLOSED'
      and exists(select 1 from public.guild5_season_locks sl where sl.classroom_id=v_classroom_id and sl.season_id=gs.id)
  ),
  locked_months as (
    select ls.*,c.year_month,c.current_version_id version_id,v.finalized_at
    from locked_seasons ls
    join public.guild5_month_closures c on c.season_id=ls.season_id and c.classroom_id=v_classroom_id
    join public.guild5_closure_versions v on v.id=c.current_version_id
    where c.lifecycle_state='FINALIZED' and c.current_version_id is not null
  ),
  season_guild_totals as (
    select lm.season_id,lm.school_year,lm.season_label,g.guild_id,
      (array_agg(g.guild_name_at_close order by lm.year_month desc))[1] guild_name,
      sum(g.total_gs)::numeric season_total
    from locked_months lm
    join public.guild5_guild_snapshots g on g.version_id=lm.version_id
    group by lm.season_id,lm.school_year,lm.season_label,g.guild_id
  ),
  season_guild_ranked as (
    select sgt.*,rank() over(partition by sgt.season_id order by sgt.season_total desc)::integer rank_position
    from season_guild_totals sgt
  ),
  last_locked_month as (
    select distinct on (season_id) season_id,season_end,year_month,version_id
    from locked_months
    order by season_id,year_month desc
  ),
  live_season_champion as (
    select
      (-3000000000000::bigint - winner.season_id*10000 - winner.guild_id)::bigint id,
      format('G5_SEASON_CHAMPION_%s_%s',winner.season_id,winner.guild_id) record_key,
      'GUILD_HEGEMONY'::text hall_key,'SEASON_CHAMPION'::text record_type,
      '시즌 최종 우승 길드'::text title,winner.season_label::text subtitle,null::text description,
      'GUILD'::text subject_kind,winner.guild_name::text subject_display_name,null::text subject_brand_name,
      winner.school_year,winner.season_label,winner.season_label::text period_label,null::date occurred_on,
      winner.rank_position,winner.season_total value_primary,null::numeric value_secondary,null::numeric denominator,
      'GS'::text unit,winner.season_total comparison_value,'PRODUCTION_DERIVED'::text source_kind,
      jsonb_build_object(
        'source','GUILD5_LOCKED_SEASON','season_id',winner.season_id,'normalization','none',
        'season_end',lm.season_end,'roster_period',lm.year_month,
        'guild_logo_url_at_close',guild.guild_logo_url_at_close,
        'champion_roster',coalesce(roster.names,'[]'::jsonb)
      ) metadata,
      10::integer sort_order
    from season_guild_ranked winner
    join last_locked_month lm on lm.season_id=winner.season_id
    left join public.guild5_guild_snapshots guild on guild.version_id=lm.version_id and guild.guild_id=winner.guild_id
    left join lateral (
      select jsonb_agg(btrim(s.student_name_at_close) order by s.student_id) names
      from public.guild5_student_snapshots s
      where s.version_id=lm.version_id
        and s.guild_id=winner.guild_id
        and s.role_at_close='STUDENT'
        and nullif(btrim(s.student_name_at_close),'') is not null
    ) roster on true
    where winner.rank_position=1
  ),
  season_champion_lineage as (
    select * from curated where record_type='SEASON_CHAMPION'
    union all
    select * from live_season_champion
  ),
  season_total_candidates as (
    select * from curated where record_type='SEASON_TOTAL_GS'
    union all
    select
      (-3100000000000::bigint - sgt.season_id*10000 - sgt.guild_id)::bigint,
      format('G5_SEASON_TOTAL_%s_%s',sgt.season_id,sgt.guild_id),'GUILD_HEGEMONY','SEASON_TOTAL_GS',
      '역대 최고 시즌 누적 GS',sgt.season_label,null,'GUILD',sgt.guild_name,null,sgt.school_year,
      sgt.season_label,sgt.season_label,null,null,sgt.season_total,null,null,'GS',sgt.season_total,
      'PRODUCTION_DERIVED',jsonb_build_object('source','GUILD5_LOCKED_SEASON','season_id',sgt.season_id,'normalization','none'),45
    from season_guild_totals sgt
  ),
  season_total_ranked as (
    select c.*,rank() over(order by c.comparison_value desc nulls last)::integer new_rank from season_total_candidates c
  ),
  season_total_best as (
    select id,record_key,hall_key,record_type,title,subtitle,description,subject_kind,subject_display_name,
      subject_brand_name,school_year,season_label,period_label,occurred_on,new_rank rank_position,value_primary,
      value_secondary,denominator,unit,comparison_value,source_kind,metadata,45::integer sort_order
    from season_total_ranked where new_rank=1
  ),
  season_two as (
    select sgt.*,row_number() over(partition by sgt.season_id order by sgt.season_total desc,sgt.guild_id)::integer rn
    from season_guild_totals sgt
  ),
  live_closest as (
    select
      (-5000000000000::bigint - a.season_id)::bigint id,
      format('G5_CLOSEST_SEASON_%s',a.season_id) record_key,'GUILD_HEGEMONY'::text hall_key,
      'CLOSEST_SEASON_WIN'::text record_type,'가장 근소한 시즌 우승'::text title,a.season_label::text subtitle,
      null::text description,'GUILD'::text subject_kind,a.guild_name::text subject_display_name,null::text subject_brand_name,
      a.school_year,a.season_label,a.season_label::text period_label,null::date occurred_on,null::integer rank_position,
      (a.season_total-b.season_total)::numeric value_primary,b.season_total::numeric value_secondary,null::numeric denominator,
      'GS'::text unit,case when a.season_total>0 then round(((a.season_total-b.season_total)/a.season_total)*100,8) end comparison_value,
      'PRODUCTION_DERIVED'::text source_kind,
      jsonb_build_object('source','GUILD5_LOCKED_SEASON','season_id',a.season_id,'runner_up',b.guild_name,
        'runner_up_gs',b.season_total,'margin_percent',case when a.season_total>0 then round(((a.season_total-b.season_total)/a.season_total)*100,8) end) metadata,
      50::integer sort_order
    from season_two a join season_two b on b.season_id=a.season_id and b.rn=2
    where a.rn=1
  ),
  closest_candidates as (
    select * from curated where record_type='CLOSEST_SEASON_WIN'
    union all
    select * from live_closest where comparison_value is not null
  ),
  closest_ranked as (
    select c.*,rank() over(order by c.comparison_value asc nulls last)::integer new_rank from closest_candidates c
  ),
  closest_best as (
    select id,record_key,hall_key,record_type,title,subtitle,description,subject_kind,subject_display_name,
      subject_brand_name,school_year,season_label,period_label,occurred_on,new_rank rank_position,value_primary,
      value_secondary,denominator,unit,comparison_value,source_kind,metadata,50::integer sort_order
    from closest_ranked where new_rank=1
  ),
  season_student_totals as (
    select lm.season_id,lm.school_year,lm.season_label,lm.season_start,lm.season_end,s.student_id,
      (array_agg(s.student_name_at_close order by lm.year_month desc))[1] student_name,
      (array_agg(s.brand_name_at_close order by lm.year_month desc))[1] brand_name,
      sum(s.final_contribution)::numeric raw_total,count(*)::integer total_months,
      bool_and(s.source_flags->>'formula_version'='GUILD_CONTRIBUTION_V2_2026') all_v2
    from locked_months lm
    join public.guild5_student_snapshots s on s.version_id=lm.version_id
    group by lm.season_id,lm.school_year,lm.season_label,lm.season_start,lm.season_end,s.student_id
  ),
  live_season_contrib_champion as (
    select * from (
      select
        (-4000000000000::bigint - sst.season_id*100000 - sst.student_id)::bigint id,
        format('G5_SEASON_CONTRIB_CHAMP_%s_%s',sst.season_id,sst.student_id) record_key,
        'GUILD_HEGEMONY'::text hall_key,'SEASON_CONTRIBUTION_CHAMPION'::text record_type,
        '시즌 개인 기여도 1위'::text title,sst.season_label::text subtitle,null::text description,
        'STUDENT'::text subject_kind,sst.student_name::text subject_display_name,sst.brand_name::text subject_brand_name,
        sst.school_year,sst.season_label,sst.season_label::text period_label,null::date occurred_on,
        rank() over(partition by sst.season_id order by sst.raw_total desc)::integer rank_position,
        sst.raw_total value_primary,null::numeric value_secondary,
        case when sst.all_v2 then sst.total_months*990::numeric else null end denominator,
        '점'::text unit,
        case when sst.all_v2 and sst.total_months>0 then round((sst.raw_total/(sst.total_months*990::numeric))*100,8) end comparison_value,
        'PRODUCTION_DERIVED'::text source_kind,
        jsonb_build_object('source','GUILD5_LOCKED_SEASON','season_id',sst.season_id,'normalization','none') metadata,
        40::integer sort_order
      from season_student_totals sst
    ) q where rank_position=1
  ),
  season_contrib_lineage as (
    select * from curated where record_type='SEASON_CONTRIBUTION_CHAMPION'
    union all
    select * from live_season_contrib_champion
  ),
  season_record_totals as (
    select
      fm.season_id,fm.school_year,fm.season_label,s.student_id,
      (array_agg(s.student_name_at_close order by fm.year_month desc))[1] student_name,
      (array_agg(s.brand_name_at_close order by fm.year_month desc))[1] brand_name,
      sum(s.final_contribution)::numeric raw_total,
      count(*)::integer finalized_month_count,
      max(fm.year_month) finalized_through_month,
      bool_and((s.source_flags->>'formula_version'='GUILD_CONTRIBUTION_V2_2026') is true) all_v2
    from finalized_months fm
    join public.guild5_student_snapshots s on s.version_id=fm.version_id
    where s.role_at_close='STUDENT'
    group by fm.season_id,fm.school_year,fm.season_label,s.student_id
  ),
  season_record_candidates as (
    -- Keep the existing record type on the wire for older clients.
    select * from curated where record_type='BEST_SEASON_CONTRIBUTION_RATE'
    union all
    select
      (-4100000000000::bigint - srt.season_id*100000 - srt.student_id)::bigint,
      format('G5_SEASON_CONTRIB_RATE_%s_%s',srt.season_id,srt.student_id),'GUILD_HEGEMONY','BEST_SEASON_CONTRIBUTION_RATE',
      '역대 최고 시즌 개인 기여도',srt.season_label,null,'STUDENT',srt.student_name,srt.brand_name,srt.school_year,
      srt.season_label,srt.season_label,null,null,srt.raw_total,null,
      case when srt.all_v2 then srt.finalized_month_count*990::numeric end,'점',
      srt.raw_total,'PRODUCTION_DERIVED',
      jsonb_build_object(
        'source','GUILD5_FINALIZED_SEASON_TOTAL','season_id',srt.season_id,'normalization','none',
        'finalized_month_count',srt.finalized_month_count,'finalized_through_month',srt.finalized_through_month
      ),46
    from season_record_totals srt
  ),
  season_record_ranked as (
    select c.*,rank() over(order by c.value_primary desc)::integer new_rank
    from season_record_candidates c
    where c.value_primary is not null
  ),
  season_record_best as (
    select id,record_key,hall_key,record_type,title,subtitle,description,subject_kind,subject_display_name,
      subject_brand_name,school_year,season_label,period_label,occurred_on,new_rank rank_position,value_primary,
      value_secondary,denominator,unit,comparison_value,source_kind,metadata,46::integer sort_order
    from season_record_ranked where new_rank=1
  ),
  passthrough as (
    select * from curated
    where record_type not in (
      'SEASON_CHAMPION','BEST_MONTHLY_GS_RATE','BEST_MONTHLY_CONTRIBUTION_RATE',
      'SEASON_CONTRIBUTION_CHAMPION','SEASON_TOTAL_GS','BEST_SEASON_CONTRIBUTION_RATE','CLOSEST_SEASON_WIN'
    )
  ),
  merged as (
    select * from passthrough
    union all select * from season_champion_lineage
    union all select * from month_rate_best
    union all select * from month_contrib_best
    union all select * from season_contrib_lineage
    union all select * from season_total_best
    union all select * from season_record_best
    union all select * from closest_best
  )
  select coalesce(jsonb_agg(to_jsonb(m) order by m.sort_order,m.record_type,m.rank_position nulls last,m.id),'[]'::jsonb)
    into v_entries
  from merged m;

  return jsonb_build_object('entries',v_entries);
end;
$function$;
