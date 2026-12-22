// RAID_SQUAD_V1_20261211 — 레이드 스쿼드(편성·확장 구매·교사 규칙 켜기) RPC
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';
import type { RaidElement, RaidStatus } from './raid_student_rpc';

async function callRpc<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
  return { success: true, data: data as T };
}

export interface RaidSquadRules {
  enabled: boolean;
  version?: 'SQUAD_V1';
  coef_scale?: number;
  adv_scale?: number;
  disadv_scale?: number;
  bench_bonus_per?: number;
  bench_bonus_cap?: number;
  /** SQUAD_NO_AUTOFILL_20261222 — true일 때만 빈 칸을 공명력 순으로 자동 채움(기본: 채우지 않음) */
  auto_fill?: boolean;
}

export interface RaidSquadCharacter {
  character_id: number;
  name: string;
  image_url: string | null;
  raid_power: number;
  primary_element: RaidElement | null;
  primary_points: number | null;
  secondary_element: RaidElement | null;
  secondary_points: number | null;
  /** 이번 보스에 대한 이 편린의 속성 배율(10000 = 1.00배) */
  element_bp: number;
}

export interface RaidSquadMember {
  slot: number;
  character_id: number;
  name: string;
  image_url: string | null;
  raid_power: number;
  element_bp: number;
  effective_power: number;
  auto_filled: boolean;
}

export interface RaidSquadComputed {
  version: 'SQUAD_V1';
  boss_element: RaidElement | null;
  unlocked_squads: number[];
  squads: { squad_no: number; members: RaidSquadMember[]; power: number }[];
  owned_count: number;
  fielded_count: number;
  bench_count: number;
  bench_bonus: number;
  squad_power: number;
  final_power: number;
  total_raid_power: number;
  coef_scale: number;
  total_multiplier_bp: number;
}

export interface RaidSquadState {
  squad_rules_enabled: boolean;
  rules: RaidSquadRules;
  raid_id: number | null;
  raid_status: RaidStatus | null;
  boss_element: RaidElement | null;
  wallet: { crystal: number; bv: number };
  achievement_count: number;
  unlocked: { '1': boolean; '2': boolean; '3': boolean };
  unlock_info: {
    squad2: {
      price: number; bv_required: number; achievements_required: number;
      bv_ok: boolean; achievements_ok: boolean; eligible: boolean; owned: boolean;
    };
    squad3: {
      price: number; luxury_level: number; luxury_level_required: number; requires_squad2: boolean;
      squad2_ok: boolean; luxury_ok: boolean; eligible: boolean; owned: boolean;
    };
  };
  saved_slots: { squad_no: number; slot_no: number; character_id: number }[];
  characters: RaidSquadCharacter[];
  preview: RaidSquadComputed | null;
  /** 전투가 시작된 뒤에는 시작 순간 고정된 스쿼드 */
  locked: RaidSquadComputed | null;
}

export const raidSquadRpc = {
  state: (supabase: SupabaseClient, raidId: number | null) =>
    callRpc<RaidSquadState>(supabase, 'student_get_raid_squads', { p_raid_id: raidId }),

  /** squads: [[편린 id 또는 null × 5], [...], [...]] */
  save: (supabase: SupabaseClient, squads: (number | null)[][]) =>
    callRpc<{ saved: boolean; count: number }>(supabase, 'student_save_raid_squads', { p_squads: squads }),

  unlock: (supabase: SupabaseClient, squadNo: 2 | 3, requestId: string) =>
    callRpc<{ unlocked: boolean; already_owned: boolean; squad_no: number; price?: number }>(
      supabase, 'student_unlock_raid_squad', { p_squad_no: squadNo, p_request_id: requestId }),

  teacherSetRules: (supabase: SupabaseClient, raidId: number, enabled: boolean) =>
    callRpc<RaidSquadRules>(supabase, 'teacher_set_raid_squad_rules', { p_raid_id: raidId, p_enabled: enabled }),
};

export function friendlySquadError(message: string): string {
  if (message.includes('SQUAD_LOCKED')) return '아직 열리지 않은 스쿼드에는 편린을 넣을 수 없어요.';
  if (message.includes('SQUAD_TOO_MANY')) return '한 스쿼드에는 편린을 5명까지만 배치할 수 있어요.';
  if (message.includes('SQUAD_DUPLICATE_CHARACTER')) return '같은 편린을 두 칸에 넣을 수 없어요.';
  if (message.includes('SQUAD_CHARACTER_NOT_OWNED')) return '보유하지 않은 편린이 들어 있어요. 새로고침 후 다시 편성해 주세요.';
  if (message.includes('잔액이 부족')) return '크리스탈이 부족해요.';
  return message;
}
