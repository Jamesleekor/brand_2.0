-- =====================================================================
-- B.R.A.N.D 2.0 — 회고의 망루: 교과에 'BRAND 세계관' 추가
-- WATCHTOWER_P1B_20261216
-- =====================================================================
-- 바뀌는 것
--  1) watchtower_questions.subject 허용 목록에 'BRAND 세계관' 추가
--     (같은 이름의 검사 조건을 새 목록으로 교체 — 데이터는 지우지 않음)
--  2) wt_submit_question 의 교과 확인 목록에 'BRAND 세계관' 추가
--     (나머지 내용은 APPLY_WATCHTOWER_P1.sql 과 똑같음, 권한도 그대로 유지)
-- 여러 번 실행해도 안전함
-- =====================================================================
begin;

alter table public.watchtower_questions drop constraint if exists watchtower_questions_subject_check;
alter table public.watchtower_questions add constraint watchtower_questions_subject_check
  check (subject in ('국어','수학','사회','과학','영어','도덕','음악','미술','체육','실과','생활','BRAND 세계관'));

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

commit;

notify pgrst, 'reload schema';
