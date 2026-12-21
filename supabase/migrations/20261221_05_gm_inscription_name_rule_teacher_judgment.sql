-- GM_INSCRIPTION_NAME_RULE_20261221
-- 각인의 시련: 업적 이름에 학생 '성+이름'이 그대로 들어가 있지 않아도 교사가 통과시킬 수 있게 한다.
-- (학생들은 보통 성을 빼고 이름만 쓴다 → 이름 규칙은 교사 체크박스 'name_rule'로 판단)
-- 바뀐 점: 학생 이름 포함 여부 검사(PGM13) 한 덩어리만 삭제. 나머지는 그대로.
CREATE OR REPLACE FUNCTION public.teacher_review_gm_inscription(p_trial_id bigint, p_checklist jsonb, p_inscription jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t public.grandmaster_trials%rowtype; v_week integer; v_pass boolean;
begin
  t := public._gm_teacher_trial(p_trial_id);
  if t.status <> 'IN_PROGRESS' then raise exception '진행 중인 시련이 아닙니다.' using errcode = 'PGM03'; end if;
  if now() > t.deadline_at then raise exception '시련 마감이 지났습니다.' using errcode = 'PGM04'; end if;
  if t.inscription_passed_at is not null then raise exception '이미 각인의 시련을 통과했습니다.' using errcode = 'PGM10'; end if;
  v_week := public._gm_week_no(t.started_at, now());
  if public._gm_attempt_used(t.id, 'INSCRIPTION_REVIEW', v_week) then
    raise exception '이번 시련 주간에는 이미 각인 설계서를 판정했습니다.' using errcode = 'PGM11';
  end if;
  -- GM_INSCRIPTION_DIRECT_INPUT_20261221: 비어 있는 '한 문장'은 저장하지 않는다
  if coalesce(btrim(p_inscription->>'origin_quote'), '') = '' then
    p_inscription := p_inscription - 'origin_quote';
  end if;
  v_pass := coalesce((p_checklist->>'clear')::boolean,false) and coalesce((p_checklist->>'factual')::boolean,false)
        and coalesce((p_checklist->>'repeatable')::boolean,false) and coalesce((p_checklist->>'name_rule')::boolean,false);
  if v_pass then
    -- GM_INSCRIPTION_DIRECT_INPUT_20261221: 필수 = 업적 이름 + 달성 조건 ('한 문장'은 선택)
    if coalesce(btrim(p_inscription->>'name'),'') = '' or coalesce(btrim(p_inscription->>'condition'),'') = '' then
      raise exception '통과 처리에는 업적 이름과 달성 조건이 필요합니다.' using errcode = 'PGM12';
    end if;
    -- GM_INSCRIPTION_NAME_RULE_20261221: 학생 이름 포함 여부는 교사 판단(name_rule 체크)에 맡긴다
  end if;
  insert into public.grandmaster_trial_events(trial_id, event_type, week_no, result, detail, actor_user_id)
  values (t.id, 'INSCRIPTION_REVIEW', v_week, case when v_pass then 'PASS' else 'FAIL' end,
          jsonb_build_object('checklist', p_checklist, 'inscription', p_inscription, 'note', p_note), auth.uid());
  if v_pass then
    update public.grandmaster_trials set inscription_passed_at = now(), inscription = p_inscription, updated_at = now() where id = t.id;
  end if;
  perform public._gm_result_mail(t.id, '각인의 시련', v_pass, case when v_pass then null else '반려 사유: ' || nullif(btrim(p_note),'') end);
  perform public._gm_try_promote(t.id);
  return jsonb_build_object('ok', true, 'passed', v_pass, 'week_no', v_week);
end $function$;
