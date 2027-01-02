-- Preserve official snapshot data; enrich monthly champion details and measure reigns within guild seasons.
CREATE OR REPLACE FUNCTION public.student_get_records_arcade_hall()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_classroom_id integer := public.current_classroom_id();
  v_student_id integer := public.current_student_id();
  v_school_year integer;
  v_entries jsonb;
begin
  if auth.uid() is null or v_classroom_id is null or v_student_id is null then
    raise exception '[RECORDS] authenticated classroom member context is required.' using errcode='P0930';
  end if;
  select classroom.school_year into v_school_year from public.classrooms classroom where classroom.id = v_classroom_id;
  if v_school_year is null then
    raise exception '[RECORDS] classroom school year is required.' using errcode='P0931';
  end if;

  with finalized as (
    select finalization.id as finalization_id, finalization.period_id, finalization.contribution_year_month,
           finalization.eligible_game_count, finalization.finalized_at,
           season.id as reign_season_id,
           season.season_number as reign_season_number,
           season.school_year as reign_school_year,
           coalesce(season.display_name, season.name) as reign_season_label,
           (coalesce(season.starts_on, season.start_date)::timestamp at time zone 'Asia/Seoul') as season_starts_at,
           ((coalesce(season.ends_on, season.end_date) + 1)::timestamp at time zone 'Asia/Seoul') as season_ends_at
    from public.arcade_monthly_finalizations finalization
    join public.arcade_ranking_periods period on period.id = finalization.period_id
    left join public.guild_seasons season on season.id = period.guild_season_id
      and season.classroom_id = v_classroom_id
    where finalization.classroom_id = v_classroom_id
      and period.classroom_id = v_classroom_id
      and period.period_kind = 'MONTHLY'
      and period.status = 'FINALIZED'
  ),
  snapshots as (
    select snapshot.id as snapshot_id, snapshot.finalization_id, snapshot.game_id,
           coalesce(snapshot.game_code_at_close, game.code) as game_code,
           coalesce(snapshot.game_name_at_close, game.internal_name) as game_name,
           game.available_until as game_available_until,
           finalized.contribution_year_month, finalized.eligible_game_count, finalized.finalized_at,
           finalized.reign_season_id, finalized.reign_season_number, finalized.reign_school_year,
           finalized.reign_season_label, finalized.season_starts_at, finalized.season_ends_at
    from public.arcade_monthly_snapshots snapshot
    join finalized on finalized.finalization_id = snapshot.finalization_id
    join public.arcade_games game on game.id = snapshot.game_id
    where snapshot.classroom_id = v_classroom_id
  ),
  scores as (
    select snapshot.snapshot_id, snapshot.finalization_id, snapshot.game_id, snapshot.game_code, snapshot.game_name,
           snapshot.game_available_until, snapshot.contribution_year_month, snapshot.eligible_game_count, snapshot.finalized_at,
           snapshot.reign_season_id, snapshot.season_starts_at, snapshot.season_ends_at,
           entry.student_id, coalesce(entry.student_name_at_close, student.name, '알 수 없는 학생') as student_name,
           coalesce(entry.brand_name_at_close, student.brand_name) as brand_name,
           entry.rank, entry.official_score, entry.achieved_at
    from snapshots snapshot
    join public.arcade_monthly_snapshot_entries entry on entry.snapshot_id = snapshot.snapshot_id
    left join public.students student on student.id = entry.student_id
  ),
  champions as (select * from scores where rank = 1),
  first_champions as (
    select distinct on (champion.game_id) champion.*
    from champions champion
    order by champion.game_id, champion.finalized_at, champion.snapshot_id
  ),
  game_max as (select game_id, max(official_score) as max_score from scores group by game_id),
  high_holders as (
    select distinct on (score.game_id, score.student_id) score.*
    from scores score
    join game_max maximum on maximum.game_id = score.game_id and maximum.max_score = score.official_score
    order by score.game_id, score.student_id, score.finalized_at, score.achieved_at, score.snapshot_id
  ),
  champion_counts as (
    select champion.game_id, champion.game_code, champion.game_name, champion.student_id,
           min(champion.student_name) as student_name, min(champion.brand_name) as brand_name,
           count(*)::integer as win_count, min(champion.finalized_at) as first_win_finalized_at
    from champions champion
    group by champion.game_id, champion.game_code, champion.game_name, champion.student_id
  ),
  max_champion_count as (select max(win_count) as max_wins from champion_counts),
  champion_count_leaders as (
    select count_row.* from champion_counts count_row cross join max_champion_count maximum
    where count_row.win_count = maximum.max_wins
  ),
  different_game_counts as (
    select champion.student_id, min(champion.student_name) as student_name, min(champion.brand_name) as brand_name,
           count(distinct champion.game_id)::integer as game_count, min(champion.finalized_at) as first_win_finalized_at
    from champions champion group by champion.student_id
  ),
  wins_by_game as (
    select champion.student_id, champion.game_id,
           (array_agg(champion.game_code order by champion.finalized_at desc, champion.snapshot_id desc))[1] as game_code,
           (array_agg(champion.game_name order by champion.finalized_at desc, champion.snapshot_id desc))[1] as game_name,
           jsonb_agg(jsonb_build_object(
             'month', champion.contribution_year_month,
             'finalized_on', (champion.finalized_at at time zone 'Asia/Seoul')::date,
             'achieved_on', (champion.achieved_at at time zone 'Asia/Seoul')::date
           ) order by champion.contribution_year_month, champion.finalized_at, champion.snapshot_id) as wins
    from champions champion
    group by champion.student_id, champion.game_id
  ),
  max_different_game_count as (select max(game_count) as max_games from different_game_counts),
  different_game_leaders as (
    select count_row.* from different_game_counts count_row cross join max_different_game_count maximum
    where count_row.game_count = maximum.max_games
  ),
  top3_all_games as (
    select score.finalization_id, score.student_id, score.student_name, score.brand_name, score.game_id::bigint as game_key
    from scores score where score.rank <= 3
    union all
    select raka.finalization_id, entry.student_id, coalesce(entry.student_name_at_close, student.name, '알 수 없는 학생'),
           coalesce(entry.brand_name_at_close, student.brand_name), -1::bigint
    from public.tikatuka_monthly_official_snapshots raka
    join finalized on finalized.finalization_id = raka.finalization_id
    join public.tikatuka_monthly_official_snapshot_entries entry on entry.snapshot_id = raka.id and entry.rank <= 3
    left join public.students student on student.id = entry.student_id
  ),
  grand_slammers as (
    select finalized.finalization_id, finalized.contribution_year_month, finalized.finalized_at,
           score.student_id, min(score.student_name) as student_name, min(score.brand_name) as brand_name,
           count(distinct score.game_key)::integer as top3_game_count
    from finalized
    join top3_all_games score on score.finalization_id = finalized.finalization_id
    where finalized.eligible_game_count + (select count(*) from public.tikatuka_monthly_official_snapshots raka
                                           where raka.finalization_id = finalized.finalization_id) = 6
    group by finalized.finalization_id, finalized.contribution_year_month, finalized.finalized_at, score.student_id
    having count(distinct score.game_key) = 6
  ),
  -- A reign is a continuous record within an official guild season. Its clock
  -- stops at the exclusive season end; the January/February intermission does
  -- not belong to either season. A new season gets its own official events.
  game_events as (
    select snapshot.*,
           row_number() over (partition by snapshot.reign_season_id, snapshot.game_id
             order by snapshot.finalized_at, snapshot.finalization_id, snapshot.snapshot_id)::integer as event_no,
           case when snapshot.game_available_until is null then null::timestamptz
                else ((snapshot.game_available_until + 1)::timestamp at time zone 'Asia/Seoul') end as retired_at
    from snapshots snapshot
    where snapshot.reign_season_id is not null
      and snapshot.finalized_at >= snapshot.season_starts_at
      and snapshot.finalized_at < snapshot.season_ends_at
      -- Explicit 2027 intermission, including any administrative late finalization.
      and not (snapshot.finalized_at >= timestamptz '2027-01-06 00:00:00+09'
           and snapshot.finalized_at < timestamptz '2027-03-02 00:00:00+09')
  ),
  game_students as (
    select distinct on (score.reign_season_id, score.game_id, score.student_id)
           score.reign_season_id, score.game_id, score.student_id, score.student_name, score.brand_name
    from scores score
    order by score.reign_season_id, score.game_id, score.student_id, score.finalized_at, score.achieved_at, score.snapshot_id
  ),
  holder_scores as (
    select event.game_id, event.game_code, event.game_name, event.event_no, event.finalized_at, event.retired_at,
           event.reign_season_id, event.reign_season_number, event.reign_school_year, event.reign_season_label,
           event.season_starts_at, event.season_ends_at,
           game_student.student_id, game_student.student_name, game_student.brand_name,
           (select max(student_score.official_score) from scores student_score
             where student_score.reign_season_id = event.reign_season_id
               and student_score.game_id = event.game_id and student_score.student_id = game_student.student_id
               and student_score.finalized_at >= event.season_starts_at
               and student_score.finalized_at <= event.finalized_at) as student_best,
           (select max(global_score.official_score) from scores global_score
             where global_score.reign_season_id = event.reign_season_id
               and global_score.game_id = event.game_id
               and global_score.finalized_at >= event.season_starts_at
               and global_score.finalized_at <= event.finalized_at) as global_best
    from game_events event
    join game_students game_student on game_student.game_id = event.game_id
      and game_student.reign_season_id = event.reign_season_id
  ),
  holder_state as (
    select holder_score.*, (holder_score.student_best is not null and holder_score.student_best = holder_score.global_best) as is_holder
    from holder_scores holder_score
  ),
  holder_with_prev as (
    select holder_state.*,
           lag(holder_state.is_holder, 1, false) over (partition by holder_state.reign_season_id, holder_state.game_id, holder_state.student_id order by holder_state.event_no) as was_holder
    from holder_state
  ),
  reign_starts as (select * from holder_with_prev where is_holder and not was_holder),
  reigns as (
    select reign_start.*,
           greatest(reign_start.finalized_at, least(
             now(), reign_start.season_ends_at, reign_start.retired_at,
             (select min(later.finalized_at) from holder_with_prev later
               where later.reign_season_id = reign_start.reign_season_id
                 and later.game_id = reign_start.game_id and later.student_id = reign_start.student_id
                 and later.event_no > reign_start.event_no and not later.is_holder),
             case when reign_start.finalized_at < timestamptz '2027-01-06 00:00:00+09'
                  then timestamptz '2027-01-06 00:00:00+09' end
           )) as ended_at
    from reign_starts reign_start
  ),
  reign_durations as (
    select reign.*, greatest(0::numeric, extract(epoch from (reign.ended_at - reign.finalized_at))::numeric) as duration_seconds
    from reigns reign
  ),
  max_reign_duration as (select max(duration_seconds) as max_seconds from reign_durations),
  longest_reigns as (
    select reign.* from reign_durations reign cross join max_reign_duration maximum
    where reign.duration_seconds = maximum.max_seconds
  ),
  generated as (
    select 'ARCADE_FIRST_CHAMPION_' || first_champion.game_code as record_key,
      'PIONEERS'::text as hall_key,
      'FIRST_ARCADE_MONTHLY_CHAMPION__' || first_champion.game_code as record_type,
      '최초 월간 챔피언 · ' || first_champion.game_name as title,
      first_champion.contribution_year_month as subtitle, null::text as description,
      'STUDENT'::text as subject_kind, first_champion.student_name::text as subject_display_name,
      first_champion.brand_name::text as subject_brand_name, v_school_year as school_year,
      null::text as season_label, first_champion.contribution_year_month::text as period_label,
      (first_champion.finalized_at at time zone 'Asia/Seoul')::date as occurred_on,
      1::integer as rank_position, first_champion.official_score::numeric as value_primary,
      null::numeric as value_secondary, null::numeric as denominator, '점'::text as unit,
      first_champion.official_score::numeric as comparison_value, 'PRODUCTION_SNAPSHOT'::text as source_kind,
      jsonb_build_object('game_id',first_champion.game_id,'game_code',first_champion.game_code,'game_name',first_champion.game_name,'finalized_at',first_champion.finalized_at,'achieved_at',first_champion.achieved_at) as metadata,
      (200 + first_champion.game_id)::integer as sort_order
    from first_champions first_champion
    union all
    select 'ARCADE_HIGH_'||high_holder.game_code||'_'||high_holder.student_id::text,'ARCADE_RULERS',
      'ALL_TIME_HIGH_SCORE__'||high_holder.game_code,high_holder.game_name||' 역대 최고 점수',high_holder.contribution_year_month,null,
      'STUDENT',high_holder.student_name,high_holder.brand_name,v_school_year,null,high_holder.contribution_year_month,
      (high_holder.finalized_at at time zone 'Asia/Seoul')::date,1,high_holder.official_score::numeric,null,null,'점',high_holder.official_score::numeric,
      'PRODUCTION_DERIVED',jsonb_build_object('game_id',high_holder.game_id,'game_code',high_holder.game_code,'game_name',high_holder.game_name,'record_first_finalized_at',high_holder.finalized_at,'record_achieved_at',high_holder.achieved_at,'joint_record',(select count(*)>1 from high_holders tied where tied.game_id=high_holder.game_id)),(10+high_holder.game_id)::integer
    from high_holders high_holder
    union all
    select 'ARCADE_MOST_WINS_ONE_GAME_'||leader.game_id::text||'_'||leader.student_id::text,'ARCADE_RULERS','MOST_MONTHLY_WINS_ONE_GAME',
      '한 게임 최다 월간 우승',leader.game_name,null,'STUDENT',leader.student_name,leader.brand_name,v_school_year,null,leader.game_name,
      (leader.first_win_finalized_at at time zone 'Asia/Seoul')::date,1,leader.win_count::numeric,null,null,'회',leader.win_count::numeric,
      'PRODUCTION_DERIVED',jsonb_build_object('game_id',leader.game_id,'game_code',leader.game_code,'game_name',leader.game_name),100
    from champion_count_leaders leader
    union all
    select 'ARCADE_MOST_GAMES_WON_'||leader.student_id::text,'ARCADE_RULERS','MOST_DIFFERENT_GAMES_WON','서로 다른 게임 최다 우승',null,null,
      'STUDENT',leader.student_name,leader.brand_name,v_school_year,null,null,(leader.first_win_finalized_at at time zone 'Asia/Seoul')::date,1,
      leader.game_count::numeric,null,null,'종',leader.game_count::numeric,'PRODUCTION_DERIVED',
      jsonb_build_object('games_won',coalesce((
        select jsonb_agg(jsonb_build_object('game_code',won.game_code,'game_name',won.game_name,'wins',won.wins)
          order by won.wins->0->>'month', won.game_id)
        from wins_by_game won where won.student_id=leader.student_id
      ),'[]'::jsonb)),110
    from different_game_leaders leader
    union all
    select 'ARCADE_GRAND_SLAM_'||replace(grand_slammer.contribution_year_month,'-','')||'_'||grand_slammer.student_id::text,'ARCADE_RULERS',
      'GRAND_SLAMMER__'||replace(grand_slammer.contribution_year_month,'-','_'),'그랜드 슬래머',grand_slammer.contribution_year_month||' · 6종 전체 TOP3',null,
      'STUDENT',grand_slammer.student_name,grand_slammer.brand_name,v_school_year,null,grand_slammer.contribution_year_month,
      (grand_slammer.finalized_at at time zone 'Asia/Seoul')::date,1,6::numeric,null,6::numeric,'게임',100::numeric,'PRODUCTION_SNAPSHOT',
      jsonb_build_object('finalization_id',grand_slammer.finalization_id,'finalized_at',grand_slammer.finalized_at),120
    from grand_slammers grand_slammer
    union all
    select 'ARCADE_LONGEST_THRONE_'||longest_reign.reign_season_id::text||'_'||longest_reign.game_id::text||'_'||longest_reign.student_id::text||'_'||longest_reign.event_no::text,
      'ARCADE_RULERS','LONGEST_OVERALL_THRONE','최장 아케이드 왕좌',longest_reign.game_name,null,'STUDENT',longest_reign.student_name,longest_reign.brand_name,
      coalesce(longest_reign.reign_school_year,v_school_year),longest_reign.reign_season_label,longest_reign.game_name,(longest_reign.finalized_at at time zone 'Asia/Seoul')::date,1,
      round(longest_reign.duration_seconds/86400::numeric,2),longest_reign.student_best::numeric,null,'일',longest_reign.duration_seconds,'PRODUCTION_DERIVED',
      jsonb_build_object('game_id',longest_reign.game_id,'game_code',longest_reign.game_code,'game_name',longest_reign.game_name,'started_at',longest_reign.finalized_at,'ended_at',longest_reign.ended_at,'starting_record_score',longest_reign.student_best,'season_id',longest_reign.reign_season_id,'season_number',longest_reign.reign_season_number,'season_ends_at',longest_reign.season_ends_at,'ongoing',longest_reign.ended_at>=now()-interval '1 second' and now()<longest_reign.season_ends_at and (now()<timestamptz '2027-01-06 00:00:00+09' or now()>=timestamptz '2027-03-02 00:00:00+09')),130
    from longest_reigns longest_reign
  ),
  numbered as (
    select (-10000000 - row_number() over(order by generated.hall_key,generated.sort_order,generated.record_type,generated.record_key))::bigint as id,
           generated.*
    from generated
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',numbered.id,'record_key',numbered.record_key,'hall_key',numbered.hall_key,'record_type',numbered.record_type,'title',numbered.title,
    'subtitle',numbered.subtitle,'description',numbered.description,'subject_kind',numbered.subject_kind,'subject_display_name',numbered.subject_display_name,
    'subject_brand_name',numbered.subject_brand_name,'school_year',numbered.school_year,'season_label',numbered.season_label,'period_label',numbered.period_label,
    'occurred_on',numbered.occurred_on,'rank_position',numbered.rank_position,'value_primary',numbered.value_primary,'value_secondary',numbered.value_secondary,
    'denominator',numbered.denominator,'unit',numbered.unit,'comparison_value',numbered.comparison_value,'source_kind',numbered.source_kind,
    'metadata',numbered.metadata,'sort_order',numbered.sort_order
  ) order by numbered.hall_key,numbered.sort_order,numbered.record_type,numbered.rank_position nulls last,numbered.record_key),'[]'::jsonb)
  into v_entries from numbered;

  return jsonb_build_object('entries',v_entries);
end;
$function$
;
