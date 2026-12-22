// RAID_SCARECROW_V1_20261218 — 허수아비 시뮬레이터: 편성 중인 스쿼드의 패시브 계산(레이드 엔진과 같은 함수) + 내 치명타율
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';

export interface RaidScarecrowProfile {
  F: number;
  bench_bonus: number;
  static_add: number;
  low_hp: number;
  groggy: number;
  enrage: number;
  stack: number;
  front30: number;
  weak: number;
  drum: number;
  early30: number;
  lucifera: number;
  rafinea: number;
  petal: number;
  bloom: boolean;
  combo: number;
  crit_bp: number;
  crit_dmg: number;
  groggy_crit_dmg: number;
  ember: number;
  thorns: number;
  shield_mult: number;
  elem: Record<string, number>;
  class: { k: string; v: number }[];
  chars: number[];
}

export interface RaidScarecrowResponse {
  version: 'SCARECROW_V1';
  profile: RaidScarecrowProfile | null;
  crit_bp: number;
  crit_multiplier: number;
}

export interface RaidScarecrowEffect {
  squads: { squad_no: number; members: { slot: number; character_id: number; effective_power: number }[] }[];
  final_power: number;
  squad_power: number;
  bench_bonus: number;
  bench_count: number;
  rules: Record<string, unknown>;
}

export const raidScarecrowRpc = {
  profile: async (supabase: SupabaseClient, effect: RaidScarecrowEffect): Promise<RpcResult<RaidScarecrowResponse>> => {
    const { data, error } = await supabase.rpc('student_raid_scarecrow_profile', { p_effect: effect });
    if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
    return { success: true, data: data as RaidScarecrowResponse };
  },
};
