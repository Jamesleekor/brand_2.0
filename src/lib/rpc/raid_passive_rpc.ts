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
  /** RAID_PASSIVE_V2_20261226: PVP 설명. undefined/null = 서버가 아직 보내지 않음(대결이 열리기 전 학생), 비어 있으면 PVE와 같음 */
  pvp_description?: string | null;
  range: RaidPassiveRange;
  class_wide: boolean;
  attack_type: string | null;
  /** RAID_PASSIVE_V1_OVERLAP_20261214: 겹침 판정용 수치 */
  value?: number | null;
  /** RAID_CLASS_PASSIVE_BOARD_20261214: 낙인 등의 속성, 고유 효과 이름 */
  element?: string | null;
  effect?: string | null;
}

/** RAID_CLASS_PASSIVE_BOARD_20261214: 우리 반 별자리 — 반 친구들(나 제외)의 반 전체 효과 */
export interface ClassBoardHolder {
  student_id: number;
  name: string;
  squad_no: number;
  character_id: number;
  character_name: string;
  value: number;
}
export interface ClassBoardEffect {
  key: string;
  label: string;
  role: RaidPassiveRole;
  best: number | null;
  holders: ClassBoardHolder[];
}
export interface ClassPassiveBoard {
  version: string;
  me: number | null;
  effects: ClassBoardEffect[];
  generated_at: string;
}

export interface RaidPassiveCatalog {
  version: string;
  /** 우리 반에 패시브가 켜진(준비·로비·전투 중) 레이드가 있으면 true */
  battle_enabled: boolean;
  /** RAID_PASSIVE_V2_20261226: PVP 설명을 보여 줄지 (지금은 선생님만 true, 대결을 열 때 학생에게도 true) */
  pvp_visible?: boolean;
  characters: Record<string, RaidPassive[]>;
  /** RAID_PASSIVE_V1_OVERLAP_20261214: 같은 패시브는 가장 센 것 1개만 (student = 학생당 1개, squad = 스쿼드마다 1개) */
  overlap_rules?: { student: string[]; squad: string[] };
}

export const raidPassiveRpc = {
  /** RAID_PASSIVE_V1_BATTLE_20261214: 교사 — 레이드별 패시브 켜기/끄기 */
  teacherSetRules: async (supabase: SupabaseClient, raidId: number, enabled: boolean): Promise<RpcResult<{ raid_id: number; enabled: boolean }>> => {
    const { data, error } = await supabase.rpc('teacher_set_raid_passive_rules', { p_raid_id: raidId, p_enabled: enabled });
    if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
    return { success: true, data: data as { raid_id: number; enabled: boolean } };
  },
  /** RAID_CLASS_PASSIVE_BOARD_20261214: 반 친구들이 지금 저장한 편성의 반 전체 효과 */
  classBoard: async (supabase: SupabaseClient): Promise<RpcResult<ClassPassiveBoard>> => {
    const { data, error } = await supabase.rpc('student_get_class_passive_board');
    if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
    return { success: true, data: data as ClassPassiveBoard };
  },
  catalog: async (supabase: SupabaseClient): Promise<RpcResult<RaidPassiveCatalog>> => {
    const { data, error } = await supabase.rpc('get_raid_passive_catalog');
    if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
    return { success: true, data: data as RaidPassiveCatalog };
  },
};
