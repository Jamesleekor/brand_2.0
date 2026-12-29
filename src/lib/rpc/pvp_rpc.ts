// PVP_LEAGUE_V1_20261227 — PVP 편성 대결(길드 대항전) RPC
import type { SupabaseClient } from '@supabase/supabase-js';

export interface PvpSlot { slot: number; character_id: number }
export interface PvpOrderItem { student_id: number; squad_no: number }
export interface PvpGuild { id: number; name: string; logo_url: string | null }
export type PvpPhase = 'WAIT' | 'OPEN' | 'LOCKED' | 'DONE';
export interface PvpDay { id: number; day_no: number; label: string; phase: PvpPhase; due_at: string | null;
  /** 같은 값이면 같은 하루의 라운드 */
  grp?: number }
export interface PvpMember {
  student_id: number; name: string; owned: number; usable: number; completed: number; value: number; present: boolean; rnk: number;
  /** 교사 화면만 */
  guild_id?: number;
}
export interface PvpFighter { student_id: number; name: string; squad_no: number; slots: PvpSlot[] }
export interface PvpBout {
  id: number; no: number; status: 'WAIT' | 'LIVE' | 'DONE';
  /** 전투 계산이 끝났는지 */
  ready: boolean;
  /** 0 = a 승리, 1 = b 승리. 공개된 경기만 */
  win: 0 | 1 | null; end: number | null;
  /** 교사 화면만 */
  seed: number | null;
  /** 편성을 내지 않은 쪽(부전패). BOTH 면 승자 없음. 학생에게는 공개된 경기만 */
  forfeit: 'A' | 'B' | 'BOTH' | null;
  /** 시작하지 않은 상대 편성은 null, 내지 않은 편성은 빈 칸 */
  a: PvpFighter | null; b: PvpFighter | null;
}
export interface PvpMatchup {
  id: number; day_id: number; day_no: number; seq: number; a: number; b: number; bouts: number; bouts_pick: number | null;
  order_a: PvpOrderItem[] | null; order_b: PvpOrderItem[] | null; ordered_a: boolean; ordered_b: boolean;
  /** 결석이나 경기 수가 바뀌어 냈던 순서가 지워졌는지(우리 길드 것만) */
  reset_a: boolean; reset_b: boolean;
  list: PvpBout[];
}
export interface PvpSquad { day_id: number; student_id: number; squad_no: number; slots: PvpSlot[]; auto: boolean; submitted_at?: string }
export interface PvpEvent { id: number; title: string; match_type: 'A'; audience: 'TEST' | 'ALL'; status: 'LIVE' | 'FINISHED' }

interface PvpCommon { event: PvpEvent; server_now: string; days: PvpDay[]; guilds: PvpGuild[]; matchups: PvpMatchup[] }
export interface PvpState extends PvpCommon {
  /** 지금 볼 날짜 */
  day_id: number;
  me: { id: number; name: string; guild_id: number } | null;
  /** 선생님·테스트 계정: 다른 학생의 화면으로 볼 수 있다 */
  can_pick: boolean;
  pick?: { id: number; name: string; guild_id: number }[];
  owned?: number[]; members?: PvpMember[]; squads?: PvpSquad[];
  /** 대표가 순서를 내지 않았을 때의 기본 순서 */
  defaults?: Record<string, PvpOrderItem[]>;
}
export interface PvpTeacherState extends PvpCommon {
  events: { id: number; title: string; audience: 'TEST' | 'ALL'; status: 'LIVE' | 'FINISHED' }[];
  rosters: Record<string, PvpMember[]>;
  squads: PvpSquad[];
}
export interface PvpTeacherEmpty { event: null; events: PvpTeacherState['events']; guilds: PvpGuild[] }
export interface PvpUnitStat { dmg: number; sup: number; take: number; block: number; heal: number; ko: number }
export interface PvpBoutResult {
  end: number; judge: boolean; alive: [number, number]; pc: [number, number];
  units: { id: number; team: 0 | 1; dead: boolean }[]; stats: PvpUnitStat[];
}
export interface PvpReport { id: number; win: 0 | 1; result: PvpBoutResult }
export interface PvpDayInput { label: string; due_at: string | null; pairs: [number, number][]; grp?: number }
export type PvpAction = 'OPEN' | 'DUE' | 'ABSENT' | 'BOUTS' | 'LOCK' | 'REOPEN' | 'START' | 'REVEAL' | 'DAY_DONE' | 'PUBLISH' | 'FINISH' | 'DELETE';

/** 서버에 PVP 기능(SQL)이 아직 없을 때 */
const isMissing = (code: string | undefined) => code === 'PGRST202' || code === '42883';

async function call<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(isMissing(error.code) ? 'PVP_NOT_INSTALLED' : error.message);
  return data as T;
}

export const pvpRpc = {
  /** 열려 있는 대회가 없으면 null */
  state: async (supabase: SupabaseClient, asStudent: number | null = null): Promise<PvpState | null> => {
    try { return await call<PvpState | null>(supabase, 'pvp_state', { p_as: asStudent }); } catch (e) {
      if (e instanceof Error && e.message === 'PVP_NOT_INSTALLED') return null;
      throw e;
    }
  },
  submitSquad: (supabase: SupabaseClient, dayId: number, squadNo: number, slots: PvpSlot[], asStudent: number | null) =>
    call<PvpState>(supabase, 'pvp_submit_squad', { p_day_id: dayId, p_squad_no: squadNo, p_slots: slots, p_as: asStudent }),
  submitOrder: (supabase: SupabaseClient, matchupId: number, order: PvpOrderItem[] | null, asStudent: number | null) =>
    call<PvpState>(supabase, 'pvp_submit_order', { p_matchup_id: matchupId, p_order: order, p_as: asStudent }),
  report: (supabase: SupabaseClient, boutId: number) => call<PvpReport>(supabase, 'pvp_bout_report', { p_bout_id: boutId }),
  teacherState: (supabase: SupabaseClient, eventId: number | null = null) =>
    call<PvpTeacherState | PvpTeacherEmpty>(supabase, 'pvp_teacher_state', { p_event_id: eventId }),
  teacherCreate: (supabase: SupabaseClient, title: string, audience: 'TEST' | 'ALL', days: PvpDayInput[]) =>
    call<PvpTeacherState>(supabase, 'pvp_teacher_create', { p_title: title, p_audience: audience, p_days: days }),
  teacherControl: (supabase: SupabaseClient, eventId: number, action: PvpAction, id: number | null = null, value: unknown = null) =>
    call<PvpTeacherState | PvpTeacherEmpty>(supabase, 'pvp_teacher_control', { p_event_id: eventId, p_action: action, p_id: id, p_value: value }),
  saveResults: (supabase: SupabaseClient, eventId: number, results: { id: number; win: 0 | 1; result: PvpBoutResult }[]) =>
    call<PvpTeacherState>(supabase, 'pvp_teacher_save_results', { p_event_id: eventId, p_results: results }),
};
