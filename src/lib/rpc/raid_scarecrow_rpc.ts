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
  // ── RAID_PASSIVE_V2_20261226: 새 패시브 (서버 raid_passive_v1_profile 과 같은 이름) ──
  /** 디버퍼(균열 표식 D1 · 낙인 D2:속성 · 약점 폭로 D5) — 나의 스쿼드에만 적용 */
  own?: Record<string, number>;
  /** 렌: 동료 수만큼 길어지는 북소리 */
  drum_ex?: { amt: number; len: number }[];
  /** 유이: step초마다 앞줄 → 가운데 줄 → 뒷줄 */
  door?: { step: number; rows: number[] }[];
  /** 알렉·해루: every번 공격할 때마다 amt 피해 */
  bursts?: { every: number; amt: number; key: string }[];
  /** 연화: 꽃 1송이 피해 */
  flow?: number;
  /** 제피르: 보스 공격 직후 3초 */
  win?: number;
  /** 라피나: 패턴 성공 1번마다 */
  patt?: number;
  /** 나르타스: 보스 공격 1번마다(최대 10번) */
  steal?: number;
  /** 해랑: 보스 공격 1번마다(최대 10번) */
  judge?: number;
  /** 백설 릴리스: 체력 30%에서 한 번 */
  once?: number;
  /** 리쥬: 치명타가 안 터질 때마다 오르는 확률(bp) */
  pity_bp?: number;
  /** 네리아: 공격 60회마다 보스가 받는 피해(최대 8번) */
  vstk?: number;
  /** 메리벨: 그로기가 끝날 때마다(최대 3번) */
  bask?: number;
  /** 엘레노아: 20초 전 / 뒤 */
  note0?: number;
  note1?: number;
  /** 종언의 재회(라피네아 + 바라카스): 50% 대신 60% */
  reunion?: boolean;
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
