// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터의 시련 RPC
// 2026-12-07 · DB: supabase/migrations/20261207_01_grandmaster_trials.sql
// =====================================================================
import type { SupabaseClient } from '@supabase/supabase-js';

export type GmTrialStatus = 'IN_PROGRESS' | 'PASSED' | 'FAILED_FINAL';

export interface MyGmTrial {
  status: GmTrialStatus;
  started_at: string;
  deadline_at: string;
  week_no: number;
  week_end: string;
  memory_passed: boolean;
  inscription_passed: boolean;
  apex_passed: boolean;
  promoted_at: string | null;
  memory_used_this_week: boolean;
  inscription_used_this_week: boolean;
  my_weekly_delta: number;
  is_top_now: boolean;
  /** 정점의 시련 최소 기준(최근 7일 BV). 2026-12-17 추가, SQL 적용 전에는 없을 수 있음 */
  apex_min_delta?: number;
}

export interface GmInscription {
  name: string;
  condition: string;
  origin_quote: string;
  record?: string;
  verify?: string;
  why?: string;
  student?: string;
}

export interface GmTrialEvent {
  id: number;
  type: string;
  week_no: number | null;
  result: 'PASS' | 'FAIL' | null;
  score: number | null;
  set_no: number | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export interface TeacherGmTrial {
  trial_id: number;
  student_id: number;
  student_name: string;
  brand_name: string | null;
  status: GmTrialStatus;
  started_at: string;
  deadline_at: string;
  week_no: number;
  week_start: string;
  week_end: string;
  memory_passed_at: string | null;
  inscription_passed_at: string | null;
  apex_passed_at: string | null;
  apex_evidence: Record<string, unknown> | null;
  promoted_at: string | null;
  inscription: GmInscription | null;
  created_achievement_id: number | null;
  memory_used_this_week: boolean;
  inscription_used_this_week: boolean;
  weekly_delta: number | null;
  class_top_delta: number;
  used_memory_sets: number[];
  events: GmTrialEvent[];
}

export interface TeacherGmBoard {
  classroom_id: number;
  now: string;
  trials: TeacherGmTrial[];
}

export interface GmChecklist {
  clear: boolean;
  factual: boolean;
  repeatable: boolean;
  name_rule: boolean;
}

export type GmAchievementGrade = '희귀' | '유니크' | '에픽' | '초월' | '유일' | '히든';

/** GM_ASCENSION_CINEMATIC_20261221 — 그랜드마스터 전직 공통 연출 데이터 */
export interface GmAscensionLineageEntry {
  order: number;
  name: string;
  year: number | null;
  date: string | null;
}

export interface GmAscensionPayload {
  trial_id: number;
  student_id: number;
  student_name: string;
  brand_name: string | null;
  /** 역대 몇 번째 그랜드마스터인지 (2023년 6명 포함) */
  ordinal: number;
  promoted_at: string | null;
  is_preview: boolean;
  inscription: { name: string | null; condition: string | null; origin_quote: string | null } | null;
  /** 이 학생보다 앞선 그랜드마스터 계보 */
  lineage: GmAscensionLineageEntry[];
  /** GM_ASCENSION_VOICE_20261222 — 찬가 목소리 버전 (교사가 고르지 않으면 순서대로 기본값) */
  voice?: GmAscensionVoice;
  voice_chosen?: boolean;
  /** 학년도 (같은 해의 그랜드마스터 = 동시대 별) */
  year?: number;
}

/** 찬가 목소리 버전: 중후한 남성 · 젊은 기사왕 · 여신 · 자애로운 여성 · 고독한 검사 */
export type GmAscensionVoice = 'sage' | 'knight' | 'goddess' | 'mercy' | 'blade';

async function call<T>(supabase: SupabaseClient, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message || '요청을 처리하지 못했습니다.');
  return data as T;
}

export const grandmasterTrialRpc = {
  getMine: (supabase: SupabaseClient) => call<MyGmTrial | null>(supabase, 'student_get_my_gm_trial'),
  getBadges: (supabase: SupabaseClient) =>
    call<Array<{ student_id: number; status: GmTrialStatus }>>(supabase, 'get_classroom_gm_trial_badges'),
  teacherBoard: (supabase: SupabaseClient, classroomId: number | null) =>
    call<TeacherGmBoard>(supabase, 'teacher_get_gm_trials', { p_classroom_id: classroomId }),
  recordMemory: (supabase: SupabaseClient, trialId: number, score: number, setNo: number, note?: string) =>
    call<{ ok: boolean; passed: boolean }>(supabase, 'teacher_record_gm_memory', {
      p_trial_id: trialId, p_score: score, p_set_no: setNo, p_note: note?.trim() || null,
    }),
  reviewInscription: (supabase: SupabaseClient, trialId: number, checklist: GmChecklist, inscription: GmInscription, note?: string) =>
    call<{ ok: boolean; passed: boolean }>(supabase, 'teacher_review_gm_inscription', {
      p_trial_id: trialId, p_checklist: checklist, p_inscription: inscription, p_note: note?.trim() || null,
    }),
  correct: (supabase: SupabaseClient, trialId: number, action: 'PASS_APEX' | 'VOID_ATTEMPT', reason: string, eventId?: number) =>
    call<{ ok: boolean }>(supabase, 'teacher_correct_gm_trial', {
      p_trial_id: trialId, p_action: action, p_reason: reason, p_event_id: eventId ?? null,
    }),
  registerAchievement: (supabase: SupabaseClient, trialId: number, grade: GmAchievementGrade) =>
    call<{ ok: boolean; achievement_id: number; achievement_uid: string }>(supabase, 'teacher_register_gm_achievement', {
      p_trial_id: trialId, p_grade: grade,
    }),
  // GM_ASCENSION_CINEMATIC_20261221
  studentAscension: (supabase: SupabaseClient, trialId: number) =>
    call<GmAscensionPayload | null>(supabase, 'student_get_gm_ascension', { p_trial_id: trialId }),
  teacherPreviewAscension: (supabase: SupabaseClient, trialId: number) =>
    call<GmAscensionPayload | null>(supabase, 'teacher_preview_gm_ascension', { p_trial_id: trialId }),
  // GM_MANUAL_PROMOTION_20261221 — 세 시련 통과 후 교사가 전직 실행
  executePromotion: (supabase: SupabaseClient, trialId: number) =>
    call<{ ok: boolean; trial_id: number; promoted_at: string }>(supabase, 'teacher_execute_gm_promotion', { p_trial_id: trialId }),
  // GM_ASCENSION_SEEN_20261222 — 학생이 전직 연출을 '본 것'으로 DB에 기록 (건너뛰기·끝까지 보기·닫기)
  markAscensionSeen: (supabase: SupabaseClient, trialId: number) =>
    call<null>(supabase, 'student_mark_gm_ascension_seen', { p_trial_id: trialId }),
  seenAscensionTrials: (supabase: SupabaseClient) =>
    call<number[] | null>(supabase, 'student_gm_ascension_seen_trials', {}),
  // GM_ASCENSION_VOICE_20261222 — 교사가 학생별 찬가 목소리 버전 선택 (null = 순서대로 기본값)
  setAscensionVoice: (supabase: SupabaseClient, trialId: number, voice: GmAscensionVoice | null) =>
    call<{ ok: boolean; trial_id: number; voice: GmAscensionVoice | null }>(supabase, 'teacher_set_gm_ascension_voice', { p_trial_id: trialId, p_voice: voice }),
};
