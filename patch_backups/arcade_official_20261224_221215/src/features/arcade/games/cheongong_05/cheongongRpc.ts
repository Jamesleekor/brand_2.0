import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { validateInput } from '@/lib/zod_schemas/student_schemas';
import type { RpcResult } from '@/lib/rpc/student_rpc';
import { arcadeErrorMessage, type ArcadeRunBootstrap } from '@/lib/rpc/arcade_rpc';

/** GAME 5 천공 미궁 (cheongong_05) — 학생 RPC. 점수는 서버가 미로 위에서 입력을 다시 움직여 계산한다. */
export const CHEONGONG_CODE = 'cheongong_05';
export const CHEONGONG_SCORE_FLOOR = 1_000_000;

const RunId = z.number().int().positive();
const CreateSchema = z.object({ p_floor: z.number().int().min(1).max(50) });
const CreateVerificationSchema = z.object({ p_session_id: z.number().int().positive(), p_idempotency_key: z.string().uuid(), p_floor: z.number().int().min(1).max(50) });
const BeginSchema = z.object({ p_run_id: RunId });
const SubmitSchema = z.object({
  p_run_id: RunId,
  p_run_nonce: z.string().uuid(),
  p_result: z.enum(['CLEAR', 'TIME', 'STEPS', 'QUIT']),
  p_plan_ms: z.number().int().min(0).max(15000),
  p_input_events: z.array(z.tuple([z.number().int().min(0).max(3), z.number().int().min(0).max(600000)])).max(3000),
});

export interface CheongongState {
  mode: 'CLOSED' | 'PUBLIC' | 'PRERELEASE_TEST';
  can_start: boolean;
  /** 아직 통과하지 못한 층(새 층)에 도전할 수 있는가. 통과한 층 재도전은 하루 횟수와 무관. */
  can_start_new_floor?: boolean;
  replays_are_free?: boolean;
  available_from?: string;
  is_live_test_agent?: boolean;
  daily_attempt_limit?: number | null;
  daily_attempt_used?: number | null;
  daily_attempt_remaining?: number | null;
  daily_attempt_resets_at?: string;
  max_open_floor?: number;
  max_cleared_floor?: number;
  unlocked_floor?: number;
  period_id?: number | null;
  period_name?: string | null;
  best?: Array<{ floor: number; clear_ms: number; achieved_at: string }>;
}

export interface CheongongMazePayload {
  engine_version: string;
  floor: number;
  seed: number;
  n: number;
  start_cell: number;
  exit_cell: number;
  par: number;
  step_limit: number;
  limit_ms: number;
  grid: string;
  items: string;
}

export interface CheongongRunStarted {
  run_id: number;
  play_started_at: string;
  config: Record<string, unknown>;
  run_nonce: string;
  run_context: 'STANDARD' | 'VERIFICATION';
  floor: number;
  maze: CheongongMazePayload;
}

export type CheongongRunBootstrap = ArcadeRunBootstrap & { floor: number };

export interface CheongongSubmitResult {
  accepted: boolean;
  idempotent_replay?: boolean;
  run_id: number;
  official_score?: number | null;
  official_duration_ms?: number | null;
  game_over_at?: string | null;
  stats?: Record<string, unknown> | null;
  code?: string | null;
  message?: string | null;
  run_context?: 'STANDARD' | 'VERIFICATION';
  floor: number;
  first_clear_this_period?: boolean;
  previous_best_ms?: number | null;
  new_best?: boolean;
  /** 공인 도전일 때만: 서버가 이번 기회를 기록한 결과 */
  verification_capture?: { captured?: boolean; consumed_attempts?: number; success_achieved?: boolean } | null;
}

async function rpc<TOutput>(client: SupabaseClient, fn: string, schema: z.ZodTypeAny | null, input: Record<string, unknown>): Promise<RpcResult<TOutput>> {
  if (schema) {
    const validation = validateInput(schema, input);
    if (validation.success === false) return { success: false, type: 'VALIDATION', error: validation.error, details: validation.details };
  }
  const { data, error } = await client.rpc(fn, input);
  if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
  return { success: true, data: data as TOutput };
}

export const cheongongRpc = {
  getState: (client: SupabaseClient) => rpc<CheongongState>(client, 'student_get_cheongong_05_state', null, {}),
  createRun: (client: SupabaseClient, input: { p_floor: number }) => rpc<CheongongRunBootstrap>(client, 'student_create_cheongong_05_run', CreateSchema, input),
  /** 공인 도전: 이번 달 최고 층을 1회 시작(기회는 학생당 3회). 일반 기록이 없으면 1~5층. */
  createVerificationRun: (client: SupabaseClient, input: z.infer<typeof CreateVerificationSchema>) => rpc<CheongongRunBootstrap>(client, 'student_create_cheongong_05_verification_run', CreateVerificationSchema, input),
  beginRun: (client: SupabaseClient, input: { p_run_id: number }) => rpc<CheongongRunStarted>(client, 'student_begin_cheongong_05_run', BeginSchema, input),
  submitRun: (client: SupabaseClient, input: z.infer<typeof SubmitSchema>) => rpc<CheongongSubmitResult>(client, 'student_submit_cheongong_05_run', SubmitSchema, input),
};

const CHEONGONG_MESSAGES: Record<string, string> = {
  P05M1: '아직 열리지 않은 층이에요. 아래 층부터 차례로 올라가요.',
  P05M2: '오늘 새 층 도전 25회를 모두 사용했어요. 새 층은 내일 00:00(한국 시간)에 다시 열려요. 이미 통과한 층은 횟수 차감 없이 계속 도전할 수 있어요.',
  P05M3: '이 도전 정보가 맞지 않아요. 새로고침한 뒤 다시 도전해 주세요.',
  P05M4: '이미 제출한 도전이에요.',
  P05M5: '미궁을 준비하지 못했어요. 다시 도전해 주세요.',
  P05M6: '이 층의 미궁을 준비하지 못했어요. 운영국에 알려 주세요.',
  P05M7: '천공 미궁 공인도전은 아직 열리지 않았어요.',
  P05M8: '공인 도전은 이번 달에 통과한 가장 높은 층만 도전할 수 있어요.',
  P0269: '남은 기회가 없거나 진행 중인 공인 도전이 있어요. 새로고침한 뒤 다시 확인해 주세요.',
};

export function cheongongErrorMessage(error: { type: string; code?: string; error: string }): string {
  if (error.code && CHEONGONG_MESSAGES[error.code]) return CHEONGONG_MESSAGES[error.code];
  return arcadeErrorMessage(error);
}

/** 이 층을 얼마 안에 통과해야 인증 기준을 넘는지(ms). null = 이 층으로는 기준을 넘을 수 없음. */
export function verificationNeedMs(floor: number, limitMs: number, threshold: number | null | undefined): number | null {
  if (threshold === null || threshold === undefined) return limitMs;
  const need = floor * CHEONGONG_SCORE_FLOOR + 999_999 - Number(threshold);
  return need < 0 ? null : Math.min(limitMs, need);
}

/** 순위 점수(층 × 1,000,000 + (999,999 − 통과ms))를 "23층 · 41.27초"로 풀어 쓴다. */
export function decodeCheongongScore(score: number | null | undefined): { floor: number; clearMs: number } | null {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) return null;
  const value = Number(score);
  const floor = Math.floor(value / CHEONGONG_SCORE_FLOOR);
  const clearMs = 999_999 - (value - floor * CHEONGONG_SCORE_FLOOR);
  return { floor, clearMs };
}

export function formatCheongongSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)}초`;
}

export function formatCheongongScore(score: number | null | undefined): string {
  const decoded = decodeCheongongScore(score);
  if (!decoded || decoded.floor <= 0) return '—';
  return `${decoded.floor}층 · ${formatCheongongSeconds(decoded.clearMs)}`;
}

/** 인증 기준: 같은 층을 (최고 기록 ÷ 0.8) 안에. 예: "30층 · 25.00초 이내". */
export function formatCheongongThreshold(threshold: number | null | undefined): string {
  const decoded = decodeCheongongScore(threshold);
  if (!decoded || decoded.floor <= 0) return '—';
  return `${decoded.floor}층 · ${formatCheongongSeconds(decoded.clearMs)} 이내`;
}
