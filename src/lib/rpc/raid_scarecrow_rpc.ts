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
  /** RAID_PASSIVE_GROW_20261222 — 선봉의 기세·차오르는 노래: 0초→60초 동안 차오르는 값 */
  ramp60?: number;
  /** RAID_PASSIVE_GROW_20261222 — 초고가 편린 시그니처(시간·방벽·보스 체력에 따라 자라는 값) */
  grow?: RaidScarecrowGrow[];
  /** RAID_PASSIVE_GROW_20261222 — 연격이 터지는 공격 횟수 간격(기본 25) */
  combo_every?: number;
  /** RAID_MORGANA_BARAKAS_20261225 — 바라카스 '단 한 번의 발검': 보스 체력이 처음 50% 아래로 내려간 뒤 더해지는 공명력 */
  draw?: number;
  /** RAID_MORGANA_BARAKAS_20261225 — 모르가나 '앙코르': 그로기가 끝난 뒤 10초 동안 모르가나에게 더해지는 공명력 */
  encore_self?: number;
  /** RAID_MORGANA_BARAKAS_20261225 — 바라카스 '종언의 선고': 바라카스를 가진 모험가만 받는 보스 피해 증가(발검 뒤) */
  verdict_owner?: number;
}

/** 시그니처 성장 항목 (서버 raid_passive_v1_batch 와 같은 규칙) */
export interface RaidScarecrowGrow {
  mode: 'TIME_STEP' | 'BARRIER_LOSS' | 'COMPOUND' | 'BOSS_HP' | 'DELAY';
  key?: string;
  /** 최대치일 때 더해지는 공명력(보유 보너스 포함) */
  amt: number;
  step?: number;
  steps?: number;
  rate?: number;
  cap?: number;
  at?: number;
  crit_bp?: number;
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
