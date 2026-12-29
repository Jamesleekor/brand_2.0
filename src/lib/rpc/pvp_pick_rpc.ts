// PVP_PICKS_V1_20261230 — PVP 승부 예측 RPC. 경기 진행 RPC(pvp_rpc)와 나누어, 예측에 문제가 생겨도 경기는 그대로 돌아가게 한다
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PvpBout } from './pvp_rpc';

/** A·B = 그 길드 승리, D = 무승부 */
export type PvpPick = 'A' | 'B' | 'D';
export interface PvpPickMatchup {
  id: number; result: PvpPick | null; count: number; draw_ok: boolean;
  /** 예측을 받는 동안에는 null */
  votes: Record<PvpPick, number> | null;
  hits: string[]; unsettled: number; mine: PvpPick | null; hit: boolean | null;
}
export interface PvpPickState {
  event_id: number; enabled: boolean;
  /** 지금 예측을 받는 대결 */
  open: number | null;
  total: number; lineup: PvpBout[]; matchups: PvpPickMatchup[];
}
export interface PvpPickTeacher extends PvpPickState {
  late: string[];
  ticket: { open: boolean; given: number; left: number; snacks: number } | null;
}

async function call<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error?.code === 'PGRST202' || error?.code === '42883') return null;   // 서버에 아직 없으면 예측만 숨긴다
  if (error) throw new Error(error.message);
  return data as T;
}

export const pvpPickRpc = {
  state: (supabase: SupabaseClient, asStudent: number | null) => call<PvpPickState>(supabase, 'pvp_pick_state', { p_as: asStudent }),
  submit: (supabase: SupabaseClient, matchupId: number, pick: PvpPick, asStudent: number | null) =>
    call<PvpPickState>(supabase, 'pvp_pick_submit', { p_matchup_id: matchupId, p_pick: pick, p_as: asStudent }),
  teacher: (supabase: SupabaseClient, eventId: number, action: 'STATE' | 'ENABLE' | 'TICKET' | 'SETTLE' = 'STATE', on: boolean | null = null) =>
    call<PvpPickTeacher>(supabase, 'pvp_pick_teacher', { p_event_id: eventId, p_action: action, p_on: on }),
};
