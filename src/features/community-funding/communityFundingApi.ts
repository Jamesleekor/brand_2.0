// =====================================================================
// B.R.A.N.D 2.0 — 공동 펀딩 「연합의 등불」 API
// COMMUNITY_FUNDING_V1_20261212
// =====================================================================
// 모든 읽기/쓰기는 서버 RPC로만 처리한다. (잔액 검증·단계 해금은 서버 계산)
// SQL: supabase/migrations/20261212_03_community_funding_v1.sql
// =====================================================================

import { supabase } from "@/lib/supabase/client";

export interface FundingStage {
  stage_no: number;
  target_total: number;
  reward_title: string;
  reward_description: string | null;
  unlocked_at?: string | null;
}

export interface FundingCampaign {
  id: number;
  title: string;
  status: "OPEN" | "CLOSED";
  created_at?: string;
  closed_at?: string | null;
}

export interface StudentFundingBoard {
  campaign: FundingCampaign | null;
  total?: number;
  participant_count?: number;
  my_total?: number;
  opened_stages?: FundingStage[];
  current_stage?: FundingStage | null;
}

export interface FundingContributeResult {
  contribution_id: number;
  transaction_id: number;
  new_gold_balance: number;
  total: number;
  newly_unlocked: Array<{ stage_no: number; reward_title: string }>;
}

export interface TeacherFundingStudent {
  student_id: number;
  student_name: string;
  brand_name: string | null;
  current_gold: number;
  funded_total: number;
  funded_count: number;
  last_funded_at: string | null;
}

export interface TeacherFundingBoard {
  campaign: FundingCampaign | null;
  total?: number;
  participant_count?: number;
  stages?: FundingStage[];
  students?: TeacherFundingStudent[];
  recent?: Array<{ id: number; student_name: string; amount: number; created_at: string }>;
}

export interface FundingStageDraft {
  target_total: number;
  reward_title: string;
  reward_description: string;
}

/** 선생님이 처음 펀딩을 만들 때 미리 채워 둘 기본 단계 */
export const DEFAULT_FUNDING_STAGES: FundingStageDraft[] = [
  { target_total: 5000, reward_title: "보드게임 1시간", reward_description: "반 전체가 함께 보드게임 1시간" },
  { target_total: 25000, reward_title: "교실 영화 상영", reward_description: "교실에서 다 함께 영화 한 편" },
  { target_total: 45000, reward_title: "영화 상영 중 과자 파티", reward_description: "영화를 보며 과자 파티" },
  { target_total: 100000, reward_title: "마지막 문", reward_description: "보상 준비 중" },
];

function toError(error: { message?: string } | null): Error {
  return new Error(error?.message || "서버 요청에 실패했습니다.");
}

function num(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export async function fetchStudentFundingBoard(): Promise<StudentFundingBoard> {
  const { data, error } = await supabase.rpc("student_get_community_funding");
  if (error) throw toError(error);
  const board = (data ?? { campaign: null }) as StudentFundingBoard;
  return {
    ...board,
    total: num(board.total),
    participant_count: num(board.participant_count),
    my_total: num(board.my_total),
    opened_stages: (board.opened_stages ?? []).map((s) => ({ ...s, target_total: num(s.target_total) })),
    current_stage: board.current_stage
      ? { ...board.current_stage, target_total: num(board.current_stage.target_total) }
      : null,
  };
}

export async function contributeToFunding(amount: number): Promise<FundingContributeResult> {
  const { data, error } = await supabase.rpc("student_contribute_community_funding", {
    p_amount: amount,
  });
  if (error) throw toError(error);
  const result = data as FundingContributeResult;
  return {
    ...result,
    total: num(result.total),
    new_gold_balance: num(result.new_gold_balance),
    newly_unlocked: result.newly_unlocked ?? [],
  };
}

export async function fetchTeacherFundingBoard(): Promise<TeacherFundingBoard> {
  const { data, error } = await supabase.rpc("teacher_get_community_funding");
  if (error) throw toError(error);
  const board = (data ?? { campaign: null }) as TeacherFundingBoard;
  return {
    ...board,
    total: num(board.total),
    participant_count: num(board.participant_count),
    stages: (board.stages ?? []).map((s) => ({ ...s, target_total: num(s.target_total) })),
    students: (board.students ?? []).map((s) => ({
      ...s,
      current_gold: num(s.current_gold),
      funded_total: num(s.funded_total),
      funded_count: num(s.funded_count),
    })),
    recent: (board.recent ?? []).map((r) => ({ ...r, amount: num(r.amount) })),
  };
}

export async function createFunding(title: string, stages: FundingStageDraft[]): Promise<void> {
  const { error } = await supabase.rpc("teacher_create_community_funding", {
    p_title: title,
    p_stages: stages,
  });
  if (error) throw toError(error);
}

export async function saveFundingStage(
  stageNo: number,
  draft: FundingStageDraft,
): Promise<{ newly_unlocked?: Array<{ stage_no: number; reward_title: string }> }> {
  const { data, error } = await supabase.rpc("teacher_save_community_funding_stage", {
    p_stage_no: stageNo,
    p_target_total: draft.target_total,
    p_reward_title: draft.reward_title,
    p_reward_description: draft.reward_description,
  });
  if (error) throw toError(error);
  return (data ?? {}) as { newly_unlocked?: Array<{ stage_no: number; reward_title: string }> };
}

export async function setFundingStatus(status: "OPEN" | "CLOSED"): Promise<void> {
  const { error } = await supabase.rpc("teacher_set_community_funding_status", {
    p_status: status,
  });
  if (error) throw toError(error);
}
