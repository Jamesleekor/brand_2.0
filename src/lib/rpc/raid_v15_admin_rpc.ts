// RAID_V15_E5_ADMIN_RPC
// RAID_V15_DETAIL_EDITOR_AUDIO_DEFAULT_20260918
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';
import type { RaidClashDifficulty, RaidClashProfile, RaidClashPublicState } from './raid_student_rpc';

export type RaidV15PatternType =
  | 'WEAK_POINT' | 'BREAK' | 'ENRAGE'
  | 'ABSORB' | 'REFLECT' | 'ULTIMATE' | 'BOSS_STRIKE'
  | 'DOT' | 'SHIELD' | 'MULTI_CORE' | 'SPLIT_TARGET'
  | 'REGEN' | 'SEAL' | 'DAMAGE_CHECK';

export type RaidV15TriggerKind =
  | 'TIME_SECONDS' | 'HP_RATIO' | 'BARRIER_RATIO'
  | 'TIME_REMAINING' | 'AFTER_PATTERN' | 'RANDOM_WINDOW' | 'MANUAL';

export interface RaidV15CombatConfig {
  enabled: boolean;
  barrier_base_per_adventurer: number;
  barrier_resonance_factor: number;
  presence_window_seconds: number;
  default_groggy_seconds: number;
  default_groggy_multiplier: number;
  enrage_boss_damage_multiplier: number;
  enrage_player_damage_multiplier: number;
  boss_attack_interval_seconds: number;
  boss_attack_telegraph_seconds: number;
  boss_attack_fixed_damage: number;
  boss_attack_barrier_ratio: number;
  boss_attack_name: string;
  metadata?: Record<string, unknown>;
}

export interface RaidV15Pattern {
  id?: number;
  client_key?: string;
  seq: number;
  name: string;
  pattern_type: RaidV15PatternType;
  trigger_kind: RaidV15TriggerKind;
  trigger_value: number;
  duration_seconds: number;
  config: Record<string, unknown>;
  is_enabled: boolean;
}

export interface RaidV15CombatResponse {
  config: RaidV15CombatConfig | null;
  patterns: RaidV15Pattern[];
}

export interface RaidV15AudioProfile {
  raid_id: number;
  lobby_bgm_url: string | null;
  battle_bgm_url: string | null;
  enrage_bgm_url: string | null;
  raid_start_sfx_url: string | null;
  raid_success_bgm_url: string | null;
  raid_failure_bgm_url: string | null;
  normal_hit_sfx_url: string | null;
  crit_hit_sfx_url: string | null;
  powerful_hit_sfx_url: string | null;
  devastating_hit_sfx_url: string | null;
  break_start_sfx_url: string | null;
  break_success_sfx_url: string | null;
  break_fail_sfx_url: string | null;
  barrier_hit_sfx_url: string | null;
  barrier_critical_sfx_url: string | null;
  clash_perfect_sfx_url: string | null;
  clash_good_sfx_url: string | null;
  clash_bad_sfx_url: string | null;
  clash_great_sfx_url: string | null;
  clash_success_sfx_url: string | null;
  clash_fail_sfx_url: string | null;
  master_volume: number;
  bgm_volume: number;
  sfx_volume: number;
  configured: boolean;
}

export type RaidV15AudioUrlProfile = Pick<RaidV15AudioProfile,
  'lobby_bgm_url'|'battle_bgm_url'|'enrage_bgm_url'|'raid_start_sfx_url'|'raid_success_bgm_url'|'raid_failure_bgm_url'|
  'normal_hit_sfx_url'|'crit_hit_sfx_url'|'powerful_hit_sfx_url'|'devastating_hit_sfx_url'|'break_start_sfx_url'|'break_success_sfx_url'|'break_fail_sfx_url'|'barrier_hit_sfx_url'|'barrier_critical_sfx_url'|
  'clash_perfect_sfx_url'|'clash_good_sfx_url'|'clash_bad_sfx_url'|'clash_great_sfx_url'|'clash_success_sfx_url'|'clash_fail_sfx_url'>;
export interface RaidV15DefaultAudioProfile extends RaidV15AudioUrlProfile { configured: boolean; }
export interface RaidV15AudioConfiguration {
  raid_id:number; classroom_id:number; default_profile:RaidV15DefaultAudioProfile; override_profile:RaidV15AudioProfile; effective_profile:RaidV15AudioProfile;
}

// RAID_CLASH_V1_20261028 — 격돌 설정(교사)
export interface RaidClashTeacherConfig {
  raid_id: number;
  raid_status: string;
  enabled: boolean;
  difficulty: RaidClashDifficulty;
  editable: boolean;
  barrier_enabled: boolean;
  profiles: Record<RaidClashDifficulty, RaidClashProfile & { effects?: Record<string, unknown> }>;
  hp_ratio_warnings: Array<{ seq: number; name: string; pattern_type: string; trigger_value: number }>;
  clash: RaidClashPublicState;
  /** RAID_CLASH_V3_20261104: 이 레이드의 격돌 대표 인원(1~12). V3 서버 적용 전에는 없음 → 3명으로 본다. */
  player_count?: number;
  max_player_count?: number;
  /** CLASH_V4_20261109: 격돌잡이 선택 방식(교사 전용). V4 서버 적용 전에는 없음 → RANDOM */
  selection_mode?: RaidClashSelectionMode;
  /** CLASH_TRIGGER_RATIO_20261207: 격돌이 일어나는 보스 HP(%). 서버 적용 전에는 없음 → 50 */
  trigger_percent?: number;
  min_trigger_percent?: number;
  max_trigger_percent?: number;
}

// CLASH_V4_20261109 — 선생님이 격돌잡이 선택
export type RaidClashSelectionMode = 'RANDOM' | 'TEACHER';

export interface RaidClashPickVolunteer {
  participant_id: number;
  student_id: number;
  student_name: string;
  guild_name: string | null;
  guild_logo_url: string | null;
  character_image_url: string | null;
  attack_blocked: boolean;
  volunteered_at: string;
  /** 전체 레이드에서 격돌잡이를 한 횟수(이번 격돌 제외) */
  clash_count_total: number;
}

export interface RaidClashPickState {
  raid_id: number;
  raid_status: string;
  enabled: boolean;
  configured: boolean;
  selection_mode: RaidClashSelectionMode;
  planned_player_count: number;
  server_now: string;
  session: null | {
    id: number;
    phase: string;
    volunteer_closes_at: string;
    volunteer_accept_until: string;
    pick_deadline_at: string;
    teacher_pick: number[] | null;
    picked: boolean;
    volunteers: RaidClashPickVolunteer[];
    players: number[];
  };
}

async function callRpc<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
  return { success: true, data: data as T };
}

export interface RaidGeneratorPowerProfileResponse {
  raid_id: number;
  eligible_count: number;
  total_raid_power: number;
  average_raid_power: number;
}

export const raidV15AdminRpc = {
  generatorPower: (supabase: SupabaseClient, raidId: number) =>
    callRpc<RaidGeneratorPowerProfileResponse>(supabase, 'teacher_get_raid_generator_power_profile', { p_raid_id: raidId }),

  combat: (supabase: SupabaseClient, raidId: number) =>
    callRpc<RaidV15CombatResponse>(supabase, 'teacher_get_raid_combat_config', { p_raid_id: raidId }),

  saveCombat: (supabase: SupabaseClient, raidId: number, payload: { config?: RaidV15CombatConfig; patterns?: RaidV15Pattern[] }) =>
    callRpc<RaidV15CombatResponse>(supabase, 'teacher_save_raid_combat_config', { p_raid_id: raidId, p_payload: payload }),

  audio: (supabase: SupabaseClient, raidId: number) =>
    callRpc<RaidV15AudioConfiguration>(supabase, 'teacher_get_raid_audio_configuration', { p_raid_id: raidId }),

  saveAudio: (supabase: SupabaseClient, raidId: number, payload: Omit<RaidV15AudioProfile, 'raid_id' | 'configured'>) =>
    callRpc<RaidV15AudioProfile>(supabase, 'teacher_save_raid_audio_profile', { p_raid_id: raidId, p_payload: payload }),

  saveDefaultAudio: (supabase: SupabaseClient, raidId: number, payload: RaidV15AudioUrlProfile) =>
    callRpc<RaidV15AudioConfiguration>(supabase, 'teacher_save_default_raid_audio_profile', { p_raid_id: raidId, p_payload: payload }),

  clashConfig: (supabase: SupabaseClient, raidId: number) =>
    callRpc<RaidClashTeacherConfig>(supabase, 'teacher_get_raid_clash_config', { p_raid_id: raidId }),

  saveClashConfig: (supabase: SupabaseClient, raidId: number, payload: { enabled: boolean; difficulty: RaidClashDifficulty; player_count?: number; trigger_percent?: number }) =>
    callRpc<RaidClashTeacherConfig>(supabase, 'teacher_save_raid_clash_config', { p_raid_id: raidId, p_payload: payload }),

  forceFinishClash: (supabase: SupabaseClient, raidId: number, reason?: string) =>
    callRpc<{ forced: boolean; reason?: string; clash: RaidClashPublicState }>(supabase, 'teacher_force_finish_raid_clash', {
      p_raid_id: raidId,
      p_reason: reason ?? null,
    }),

  // RAID_CLASH_V1_20261028 — 교사 테스트용: HP와 관계없이 지금 격돌을 발동(레이드당 1회, 전투 중에만)
  triggerClash: (supabase: SupabaseClient, raidId: number) =>
    callRpc<{ triggered: boolean; clash: RaidClashPublicState }>(supabase, 'teacher_trigger_raid_clash', { p_raid_id: raidId }),

  // CLASH_V4_20261109 — 선생님이 격돌잡이 선택(교사 전용)
  clashPickState: (supabase: SupabaseClient, raidId: number) =>
    callRpc<RaidClashPickState>(supabase, 'teacher_get_raid_clash_pick_state', { p_raid_id: raidId }),

  pickClashPlayers: (supabase: SupabaseClient, raidId: number, participantIds: number[]) =>
    callRpc<RaidClashPickState>(supabase, 'teacher_pick_raid_clash_players', { p_raid_id: raidId, p_participant_ids: participantIds }),

  setClashSelectionMode: (supabase: SupabaseClient, raidId: number, mode: RaidClashSelectionMode) =>
    callRpc<RaidClashPickState>(supabase, 'teacher_set_raid_clash_selection_mode', { p_raid_id: raidId, p_mode: mode }),

  triggerPattern: (supabase: SupabaseClient, raidId: number, patternId: number) =>
    callRpc<{ event?: string; pattern_run_id?: number; pattern_type?: string; pattern_name?: string }>(
      supabase,
      'teacher_trigger_raid_pattern',
      { p_raid_id: raidId, p_pattern_id: patternId },
    ),
};
