// RAID_PASSIVE_V1_20261213 — 편린 패시브(1단계: 편성 화면 표시용)
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';

export type RaidPassiveRole = 'MAIN_DEALER' | 'SUB_DEALER' | 'BUFFER' | 'DEBUFFER' | 'GUARDIAN' | 'UNIQUE';

/** 3×3 칸 번호(1~9) 기준 범위. star = 이 편린 자리(대표 위치) */
export interface RaidPassiveRange {
  kind: 'GRID' | 'CLASS';
  star?: number;
  green?: number[];
  red?: number[];
  yellow?: number[];
  note?: string;
  /** CENTER(5번 칸에서만) · FRONT(앞줄 어디든) · BACK(뒷줄 어디든) */
  anchor?: 'CENTER' | 'FRONT' | 'BACK';
}

export interface RaidPassive {
  slot_no: number;
  kind: 'STANDARD' | 'UNIQUE';
  skill_code: string | null;
  tier: string | null;
  series: string | null;
  display_name: string;
  skill_name: string;
  role: RaidPassiveRole;
  description: string;
  range: RaidPassiveRange;
  class_wide: boolean;
  attack_type: string | null;
}

export interface RaidPassiveCatalog {
  version: string;
  /** false면 아직 전투 계산에 쓰지 않는다(1단계) */
  battle_enabled: boolean;
  characters: Record<string, RaidPassive[]>;
}

export const raidPassiveRpc = {
  catalog: async (supabase: SupabaseClient): Promise<RpcResult<RaidPassiveCatalog>> => {
    const { data, error } = await supabase.rpc('get_raid_passive_catalog');
    if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
    return { success: true, data: data as RaidPassiveCatalog };
  },
};
