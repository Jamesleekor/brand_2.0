// SCARECROW_CONTEST_V1_20261224 — 천하제일 허수아비 때리기 대회 RPC
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RaidElement } from './raid_student_rpc';

export interface ContestSlot { slot: number; character_id: number }
export interface ContestResult {
  guild_id: number; rank: number; points: number; killed: boolean; time: number; avg_dps: number;
  student_name: string | null;
  /** 라운드가 끝난 뒤에만 들어온다 */
  slots: ContestSlot[] | null;
}
export interface ContestRound { round_no: number; element: RaidElement; open: boolean; results: ContestResult[] }
export interface ContestGuild { id: number; name: string; logo_url: string | null }
export type ContestPhase = 'READY' | 'OPEN' | 'CLOSED' | 'FINISHED';
export interface ContestState {
  id: number; title: string; phase: ContestPhase; boss_hp: number; taps_per_sec: number;
  round_seconds: number; total_rounds: number; current_round: number;
  round_ends_at: string | null; server_now: string;
  guilds: ContestGuild[]; rounds: ContestRound[];
  /** 학생 화면만 */
  my_guild_id?: number | null;
  my_guild_best?: { time: number; killed: boolean; avg_dps: number; slots: ContestSlot[]; student_name: string | null } | null;
  /** 교사 화면만: 이번 라운드에 때린 횟수 */
  attempts?: number;
}
export interface ContestSubmitResult { killed: boolean; time: number; avg_dps: number; guild_best: boolean }
export type ContestAction = 'NEXT' | 'EXTEND' | 'CLOSE' | 'FINISH' | 'DELETE';

/** 서버에 대회 기능(SQL)이 아직 없을 때 */
function isMissing(code: string | undefined) { return code === 'PGRST202' || code === '42883'; }

async function call<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(isMissing(error.code) ? 'CONTEST_NOT_INSTALLED' : error.message);
  return data as T;
}

export const scarecrowContestRpc = {
  state: async (supabase: SupabaseClient): Promise<ContestState | null> => {
    try { return await call<ContestState | null>(supabase, 'scarecrow_contest_state'); } catch (e) {
      if (e instanceof Error && e.message === 'CONTEST_NOT_INSTALLED') return null;
      throw e;
    }
  },
  submit: (supabase: SupabaseClient, contestId: number, roundNo: number, slots: ContestSlot[]) =>
    call<ContestSubmitResult>(supabase, 'scarecrow_contest_submit', { p_contest_id: contestId, p_round_no: roundNo, p_slots: slots }),
  teacherState: (supabase: SupabaseClient) => call<ContestState | null>(supabase, 'scarecrow_contest_teacher_state'),
  teacherCreate: (supabase: SupabaseClient, elements: RaidElement[], roundSeconds: number, bossHp: number, taps: number) =>
    call<ContestState>(supabase, 'scarecrow_contest_teacher_create', { p_elements: elements, p_round_seconds: roundSeconds, p_boss_hp: bossHp, p_taps: taps }),
  teacherControl: (supabase: SupabaseClient, contestId: number, action: ContestAction) =>
    call<ContestState | null>(supabase, 'scarecrow_contest_teacher_control', { p_contest_id: contestId, p_action: action }),
};
