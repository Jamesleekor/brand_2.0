-- MVP 기초 데이터의 길드 점수: '기록된 날짜'의 GS 원장 합계 -> '해당 월의 확정 마감 점수'
-- 원인: 11월 GS 원장이 12/2~12/4 에 기록되어 12월 MVP 길드 점수에 더해졌다(와사비 14,631 = 11월분 6,424 + 12월분 8,207).
-- 규칙: 1) 평가기간과 겹치는 월이 FINALIZED 이면 그 현재 확정 버전의 길드 총점
--       2) 아직 확정되지 않은(재오픈 포함) 월은 월간 임시 집계 점수
-- 길드 점수 외 계산(BV·일일퀘스트·업적·개인 기여도·기부·2차직업)은 바꾸지 않는다.
-- 운영 DB 적용 완료: 2026-12-29 (version 20261229144649). 다시 실행하면 anchor 검사에서 멈춘다.
DO $mig$
DECLARE
  v_fn regprocedure := 'public._mvp_foundation_calculate_payload(integer,date,date,date,date)'::regprocedure;
  v_def text := pg_get_functiondef(v_fn);
  v_start integer := position('guild_score_by_guild as (' in v_def);
  v_end integer := position('guild_score_agg as (' in v_def);
  v_new text := $new$guild_score_months as (
    -- 확정 마감된 월: 현재 확정 버전의 길드 총점
    select ss.student_id,ss.guild_id,gs.guild_name_at_close as guild_name,c.year_month,gs.total_gs::numeric as points
    from public.guild5_month_closures c
    join public.guild5_student_snapshots ss on ss.version_id=c.current_version_id
    join public.guild5_guild_snapshots gs on gs.version_id=c.current_version_id and gs.guild_id=ss.guild_id
    join eligible_students es on es.id=ss.student_id
    where c.classroom_id=p_classroom_id
      and c.lifecycle_state='FINALIZED'
      and to_date(c.year_month||'-01','YYYY-MM-DD') <= p_evaluation_end
      and (to_date(c.year_month||'-01','YYYY-MM-DD') + interval '1 month')::date > p_evaluation_start
    union all
    -- 아직 확정되지 않은 월: 월간 임시 집계 점수
    select ic.student_id,ic.scoring_guild_id,g.name::text,ic.year_month,ms.draft_gs_total::numeric
    from public.guild2_individual_contributions ic
    join eligible_students es on es.id=ic.student_id
    join public.guilds g on g.id=ic.scoring_guild_id
    join public.guild2_monthly_gs_summaries ms
      on ms.classroom_id=ic.classroom_id and ms.season_id=ic.season_id
     and ms.year_month=ic.year_month and ms.guild_id=ic.scoring_guild_id
    where ic.classroom_id=p_classroom_id
      and to_date(ic.year_month||'-01','YYYY-MM-DD') <= p_evaluation_end
      and (to_date(ic.year_month||'-01','YYYY-MM-DD') + interval '1 month')::date > p_evaluation_start
      and not exists (
        select 1 from public.guild5_month_closures c
        where c.classroom_id=ic.classroom_id and c.season_id=ic.season_id
          and c.year_month=ic.year_month and c.lifecycle_state='FINALIZED'
      )
  ),
  guild_score_by_guild as (
    select m.student_id,m.guild_id,m.guild_name,
      coalesce(sum(m.points),0)::numeric as guild_points,
      count(*)::integer as event_count
    from guild_score_months m
    group by m.student_id,m.guild_id,m.guild_name
  ),
  $new$;
  v_s record; v_before jsonb := '{}'::jsonb; v_a jsonb; v_b jsonb;
BEGIN
  IF v_start = 0 OR v_end <= v_start
     OR (length(v_def)-length(replace(v_def,'GUILD2_GS_EVENT_LEDGER_EXACT_PERIOD','')))/length('GUILD2_GS_EVENT_LEDGER_EXACT_PERIOD') <> 1 THEN
    RAISE EXCEPTION 'patch anchor mismatch';
  END IF;

  FOR v_s IN SELECT * FROM public.mvp_foundation_sessions LOOP
    v_before := v_before || jsonb_build_object(v_s.id::text, public._mvp_foundation_calculate_payload(
      v_s.classroom_id,v_s.evaluation_start_date,v_s.evaluation_end_date,v_s.comparison_start_date,v_s.comparison_end_date));
  END LOOP;

  EXECUTE replace(left(v_def,v_start-1) || v_new || substr(v_def,v_end),
                  'GUILD2_GS_EVENT_LEDGER_EXACT_PERIOD','GUILD5_FINALIZED_MONTH_TOTAL_GS_OR_DRAFT_SUMMARY');

  -- 길드 점수 외의 값이 하나라도 달라지면 전체 취소
  FOR v_s IN SELECT * FROM public.mvp_foundation_sessions LOOP
    SELECT jsonb_agg((x - 'guild_score') #- '{evidence,guild_score}' ORDER BY (x->>'student_id')::int) INTO v_a
      FROM jsonb_array_elements(v_before->(v_s.id::text)->'students') x;
    SELECT jsonb_agg((x - 'guild_score') #- '{evidence,guild_score}' ORDER BY (x->>'student_id')::int) INTO v_b
      FROM jsonb_array_elements(public._mvp_foundation_calculate_payload(
        v_s.classroom_id,v_s.evaluation_start_date,v_s.evaluation_end_date,v_s.comparison_start_date,v_s.comparison_end_date)->'students') x;
    IF v_a IS DISTINCT FROM v_b THEN RAISE EXCEPTION 'non-guild values changed in session %', v_s.id; END IF;
  END LOOP;
END $mig$;
