// =====================================================================
// B.R.A.N.D 2.0 — 회고의 망루 API
// WATCHTOWER_P1_20261216
// =====================================================================
// 모든 읽기/쓰기는 서버 RPC로만 처리한다. (개방 시간·상한·채점·보상은 서버 계산)
// SQL: supabase/APPLY_WATCHTOWER_P1.sql
// =====================================================================
import type { SupabaseClient } from '@supabase/supabase-js';

export type WtKind = 'MCQ5' | 'OX' | 'SHORT';
export type WtGrade = 'EMBER' | 'BLAZE' | 'PHOENIX';
export type WtQuestionStatus = 'PENDING' | 'NEEDS_CHECK' | 'APPROVED' | 'REJECTED' | 'RETIRED';

export const WT_SUBJECTS = ['국어', '수학', '사회', '과학', '영어', '도덕', '음악', '미술', '체육', '실과', '생활', 'BRAND 세계관'] as const;
export type WtSubject = (typeof WT_SUBJECTS)[number];

export const WT_GRADE_LABEL: Record<WtGrade, string> = { EMBER: '불씨', BLAZE: '불길', PHOENIX: '불사조' };
export const WT_KIND_LABEL: Record<WtKind, string> = { MCQ5: '5지선다', OX: 'OX', SHORT: '단답형' };

export interface WtStatus {
  enabled: boolean;
  is_open: boolean;
  next_open_at: string | null;
  open_time: string;
  close_time: string;
  daily_limit: number;
  today_used: number;
  has_open_attempt: boolean;
  available_count: number;
  weekly_cap: number;
  weekly_approved: number;
  weekly_pending: number;
  my_beacon: number;
  beacon_cap: number;
  beacon_total: number;
  beacon_thresholds: number[];
  beacon_first_reward: string;
  beacon_contributors: Array<{ name: string; count: number }>;
  beacon_contributor_count: number;
  unspent_tickets: number;
  rejected_count: number;
  solve_reward: number;
  grade_rewards: Record<WtGrade, number>;
  short_answer_extra_chars: number;
  roulette_until?: string;
  roulette_open?: boolean;
}

export interface WtQuestion {
  attempt_id: number;
  question_id: number;
  subject: WtSubject;
  kind: WtKind;
  grade: WtGrade | null;
  prompt: string;
  choices: Array<{ key: number; text: string }> | null;
  max_length: number | null;
}

export type WtDrawResult =
  | { state: 'QUESTION'; question: WtQuestion }
  | { state: 'LIMIT' }
  | { state: 'EMPTY' };

export interface WtAnswerResult {
  is_correct: boolean;
  correct_answer: string | null;
  explanation: string | null;
  reward_net: number;
  reward_tax: number;
}

export interface WtSubmitInput {
  subject: WtSubject;
  kind: WtKind;
  prompt: string;
  choices: string[] | null;
  correctChoice: number | null;
  correctOx: boolean | null;
  accepted: string[] | null;
  explanation: string;
  pasteCount: number;
  typingMs: number | null;
  questionId?: number | null;
}

export interface WtMyQuestion {
  id: number;
  subject: WtSubject;
  kind: WtKind;
  prompt: string;
  choices: string[] | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETIRED';
  grade: WtGrade | null;
  reject_reason: string | null;
  retire_reason: string | null;
  submitted_at: string;
  approved_at: string | null;
  opens_at: string | null;
  solver_count: number;
  correct_choice: number | null;
  correct_ox: boolean | null;
  accepted_answers: string[] | null;
  explanation: string | null;
}

export interface WtQueueItem {
  id: number;
  status: 'PENDING' | 'NEEDS_CHECK';
  subject: WtSubject;
  kind: WtKind;
  prompt: string;
  choices: string[] | null;
  correct_choice: number | null;
  correct_ox: boolean | null;
  accepted_answers: string[] | null;
  explanation: string | null;
  author_student_id: number;
  author_name: string;
  submitted_at: string;
  resubmit_count: number;
  paste_count: number | null;
  typing_ms: number | null;
  author_weekly_approved: number;
}

export interface WtQueue {
  queue: WtQueueItem[];
  open_reports: number;
  approved_total: number;
  weekly_cap: number;
  grade_rewards: Record<WtGrade, number>;
}

export interface WtReviewResult {
  status: 'APPROVED' | 'REJECTED' | 'NEEDS_CHECK';
  grade?: WtGrade;
  reward_net?: number;
  reward_tax?: number;
  opens_at?: string;
  beacon_added?: boolean;
  ticket_granted?: boolean;
}

export interface WtReport {
  id: number;
  reason: string;
  created_at: string;
  reporter_name: string;
  reporter_answer: string | null;
  question_id: number;
  question_status: WtQuestionStatus;
  subject: WtSubject;
  kind: WtKind;
  prompt: string;
  choices: string[] | null;
  author_name: string;
  correct_choice: number | null;
  correct_ox: boolean | null;
  accepted_answers: string[] | null;
}

export interface WtBankItem {
  id: number;
  status: 'APPROVED' | 'RETIRED';
  subject: WtSubject;
  kind: WtKind;
  grade: WtGrade | null;
  has_class_clue: boolean;
  prompt: string;
  author_name: string;
  approved_at: string | null;
  opens_at: string | null;
  solve_count: number;
  correct_count: number;
}

export interface WtBank {
  questions: WtBankItem[];
  beacon_total: number;
  tickets: { granted: number; unspent: number };
}

export interface WtSettings {
  classroom_id: number;
  is_enabled: boolean;
  force_closed: boolean;
  open_time: string;
  close_time: string;
  daily_solve_limit: number;
  weekly_approval_cap: number;
  solve_reward: number;
  reward_ember: number;
  reward_blaze: number;
  reward_phoenix: number;
  beacon_cap_per_student: number;
  beacon_thresholds: number[];
  roulette_until: string;
  is_open_now: boolean;
  is_school_day_today: boolean;
}

// ---------------------------------------------------------------------
// 룰렛 (WATCHTOWER_P2_20261216)
// ---------------------------------------------------------------------
export type WtSlotKey = 'WOOD' | 'WELFARE' | 'AD_PASS' | 'FRAGMENT4' | 'SNACK' | 'ONE_MORE' | 'SPECIAL';
export type WtOutcome = WtSlotKey | 'SPECIAL_DUP';

export interface WtSlot {
  key: WtSlotKey;
  label: string;
  weight: number;
  tier: string;
}

export interface WtSpecialCharacter {
  id: number;
  name: string;
  epithet: string | null;
  resource_kind: string;
  emoji: string | null;
  image_url: string | null;
  owned: boolean;
}

export interface WtSpinDetail {
  test_account?: boolean;
  reason?: 'WOOD_CAPPED' | 'NO_SNACK_COUPON_ITEM';
  my_beacon?: number;
  amount?: number;
  balance?: number;
  item_name?: string;
  character_name?: string;
  character_id?: number;
  all_owned?: boolean;
}

export interface WtRoulette {
  open: boolean;
  until: string;
  ready: boolean;
  tickets: number;
  wood_capped: boolean;
  slots: WtSlot[];
  special: WtSpecialCharacter | null;
  /** 특별 편린 목록 (WATCHTOWER_P3_20261216) — 없는 쪽이 먼저 나옴 */
  specials?: WtSpecialCharacter[];
  ad_passes: Array<{
    id: number;
    created_at: string;
    target_ad: { id: number; fee_gold: number; duration_days: number; service_title: string } | null;
  }>;
  recent: Array<{ id: number; slot: WtSlotKey; outcome: WtOutcome; detail: WtSpinDetail; created_at: string }>;
}

export interface WtSpinResult {
  spin_id: number;
  slot: WtSlotKey;
  outcome: WtOutcome;
  detail: WtSpinDetail;
  tickets_left: number;
}

export interface WtTeacherRoulette {
  until: string;
  special_character_id: number | null;
  special_character_ids?: number[];
  characters: Array<{ id: number; uid: string; name: string; epithet: string | null }>;
  tickets: { granted: number; unspent: number };
  outcome_counts: Partial<Record<WtOutcome, number>>;
  ad_passes: { unused: number; used: number };
  recent: Array<{ id: number; student_name: string; slot: WtSlotKey; outcome: WtOutcome; detail: WtSpinDetail; created_at: string }>;
}

export const WT_OUTCOME_LABEL: Record<WtOutcome, string> = {
  WOOD: '봉화 장작 1개',
  WELFARE: '복지기금 기부권',
  AD_PASS: '2차직업 광고 게시권',
  FRAGMENT4: '편린 조각 ×4',
  SNACK: '간식 쿠폰',
  ONE_MORE: '한 번 더',
  SPECIAL: '망루 특별 편린',
  SPECIAL_DUP: '특별 편린 모두 보유 → 편린 조각 ×5',
};

async function rpc<T>(client: SupabaseClient, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const watchtowerRpc = {
  status: (c: SupabaseClient) => rpc<WtStatus>(c, 'wt_get_status'),
  draw: (c: SupabaseClient) => rpc<WtDrawResult>(c, 'wt_draw_question'),
  answer: (c: SupabaseClient, attemptId: number, answer: string) =>
    rpc<WtAnswerResult>(c, 'wt_submit_answer', { p_attempt_id: attemptId, p_answer: answer }),
  submitQuestion: (c: SupabaseClient, input: WtSubmitInput) =>
    rpc<{ question_id: number; weekly_approved: number; weekly_pending: number }>(c, 'wt_submit_question', {
      p_subject: input.subject,
      p_kind: input.kind,
      p_prompt: input.prompt,
      p_choices: input.kind === 'MCQ5' ? input.choices : null,
      p_correct_choice: input.kind === 'MCQ5' ? input.correctChoice : null,
      p_correct_ox: input.kind === 'OX' ? input.correctOx : null,
      p_accepted: input.kind === 'SHORT' ? input.accepted : null,
      p_explanation: input.explanation,
      p_paste_count: input.pasteCount,
      p_typing_ms: input.typingMs,
      p_question_id: input.questionId ?? null,
    }),
  myQuestions: (c: SupabaseClient) => rpc<{ questions: WtMyQuestion[] }>(c, 'wt_get_my_questions'),
  report: (c: SupabaseClient, attemptId: number, reason: string) =>
    rpc<{ report_id: number | null; duplicate: boolean }>(c, 'wt_report_question', { p_attempt_id: attemptId, p_reason: reason }),

  teacherQueue: (c: SupabaseClient) => rpc<WtQueue>(c, 'wt_teacher_get_queue'),
  teacherReview: (
    c: SupabaseClient,
    input: { questionId: number; action: 'APPROVE' | 'REJECT' | 'NEEDS_CHECK'; grade?: WtGrade | null; hasClassClue?: boolean; reason?: string | null },
  ) =>
    rpc<WtReviewResult>(c, 'wt_teacher_review', {
      p_question_id: input.questionId,
      p_action: input.action,
      p_grade: input.grade ?? null,
      p_has_class_clue: input.hasClassClue ?? false,
      p_reason: input.reason ?? null,
    }),
  teacherReports: (c: SupabaseClient) => rpc<{ reports: WtReport[] }>(c, 'wt_teacher_get_reports'),
  teacherResolveReport: (c: SupabaseClient, reportId: number, accept: boolean, retireReason?: string | null) =>
    rpc<{ status: string }>(c, 'wt_teacher_resolve_report', { p_report_id: reportId, p_accept: accept, p_retire_reason: retireReason ?? null }),
  teacherBank: (c: SupabaseClient) => rpc<WtBank>(c, 'wt_teacher_get_bank'),
  teacherRetire: (c: SupabaseClient, questionId: number, reason: string) =>
    rpc<{ status: string }>(c, 'wt_teacher_retire_question', { p_question_id: questionId, p_reason: reason }),
  teacherSettings: (c: SupabaseClient) => rpc<WtSettings>(c, 'wt_teacher_get_settings'),
  teacherSetOperation: (c: SupabaseClient, isEnabled: boolean | null, forceClosed: boolean | null) =>
    rpc<WtSettings>(c, 'wt_teacher_set_operation', { p_is_enabled: isEnabled, p_force_closed: forceClosed }),

  roulette: (c: SupabaseClient) => rpc<WtRoulette>(c, 'wt_get_roulette'),
  spin: (c: SupabaseClient) => rpc<WtSpinResult>(c, 'wt_spin_roulette'),
  useAdPass: (c: SupabaseClient, passId: number) =>
    rpc<{ refunded_gold: number; ad_id: number }>(c, 'wt_use_ad_pass', { p_pass_id: passId }),
  teacherRoulette: (c: SupabaseClient) => rpc<WtTeacherRoulette>(c, 'wt_teacher_get_roulette'),
  teacherSetSpecial: (c: SupabaseClient, characterId: number | null) =>
    rpc<WtTeacherRoulette>(c, 'wt_teacher_set_roulette_special', { p_character_id: characterId }),
  teacherSetSpecials: (c: SupabaseClient, characterIds: number[]) =>
    rpc<WtTeacherRoulette>(c, 'wt_teacher_set_roulette_specials', { p_character_ids: characterIds }),
};

/** 정답 표시용 문자열 (내 문제·교사 화면) */
export function wtAnswerText(q: {
  kind: WtKind;
  choices: string[] | null;
  correct_choice: number | null;
  correct_ox: boolean | null;
  accepted_answers: string[] | null;
}): string {
  if (q.kind === 'MCQ5') {
    const idx = (q.correct_choice ?? 0) - 1;
    return q.choices && idx >= 0 ? `${q.correct_choice}번 · ${q.choices[idx]}` : '-';
  }
  if (q.kind === 'OX') return q.correct_ox === null ? '-' : q.correct_ox ? 'O' : 'X';
  return (q.accepted_answers ?? []).join(' / ') || '-';
}

/** "다음 개방일 아침 8시 30분" 같은 안내 문구 */
export function wtNextOpenText(iso: string | null): string {
  if (!iso) return '다음 개방일 아침';
  const d = new Date(iso);
  const fmt = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return fmt.format(d);
}
