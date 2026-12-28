import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';
import type { RaidVisualConfigV1 } from '@/features/raid/visual/raidVisualTypes';
import type { RaidTargetingPublicConfig, RaidTargetingSavePayload } from '@/features/raid/targeting/raidTargeting';
// RAID_TARGETING_V1_20261103
import type { RaidClashPublicState } from './raid_student_rpc';
import type { RaidCorruptionPublicState, RaidInscriptionPublicState } from './raid_student_rpc';
import type { RaidSpecialPatternLastResult } from './raid_student_rpc';
import type { RaidHydraPublicState } from './raid_student_rpc'; // RAID_HYDRA_V1_20261224

export type RaidElement = 'FIRE' | 'WATER' | 'WIND' | 'EARTH' | 'LIGHT' | 'DARK';
export type RaidStatus =
  | 'DRAFT'
  | 'LOBBY_OPEN'
  | 'ACTIVE'
  | 'PAUSED'
  | 'COMPLETED'
  | 'FAILED'
  | 'ARCHIVED';

export interface TeacherRaidSummary {
  id: number;
  title: string;
  boss_name: string;
  boss_element: RaidElement;
  status: RaidStatus;
  max_hp: number;
  current_hp: number;
  lobby_open_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  completed_at: string | null;
  created_at: string;
  phase_count: number;
  participant_count: number;
}

export interface TeacherRaidControlBoard {
  raids: TeacherRaidSummary[];
}

export interface TeacherRaidHitZone {
  id: number;
  zone_key: string;
  name: string;
  shape: 'RECT' | 'CIRCLE';
  x: number;
  y: number;
  width: number;
  height: number;
  damage_multiplier: number;
  weak_element: RaidElement | null;
  element_multiplier: number;
  is_active: boolean;
  is_visible_to_student: boolean;
  priority: number;
}

export interface TeacherRaidPhase {
  id: number;
  phase_no: number;
  hp_from_ratio: number;
  hp_to_ratio: number;
  boss_element: RaidElement | null;
  image_url: string | null;
  loop_video_url: string | null;
  damage_config: Record<string, unknown>;
  metadata: Record<string, unknown>;
  hit_zones: TeacherRaidHitZone[];
}

export interface TeacherRaidDetailRow {
  id: number;
  classroom_id: number;
  title: string;
  boss_name: string;
  boss_description: string | null;
  boss_element: RaidElement;
  status: RaidStatus;
  max_hp: number;
  current_hp: number;
  lobby_open_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  completed_at: string | null;
  damage_coefficient: number;
  variance_min: number;
  variance_max: number;
  crit_multiplier: number;
  tap_rate_limit_per_second: number;
  chat_enabled: boolean;
  chat_slow_mode_seconds: number;
  include_test_accounts: boolean;
  reward_config: Record<string, unknown>;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface TeacherRaidDetail {
  raid: TeacherRaidDetailRow;
  phases: TeacherRaidPhase[];
}

export interface TeacherRaidLiveStudent {
  student_id: number;
  name: string;
  brand_name: string | null;
  guild_name: string | null;
  raid_power: number;
  final_crit_bp: number;
  total_damage: number;
  accepted_taps: number;
  crit_count: number;
  attack_blocked: boolean;
  last_attack_at: string | null;
}

export interface TeacherRaidLiveDashboard {
  raid: {
    id: number;
    title: string;
    boss_name: string;
    status: RaidStatus;
    max_hp: number;
    current_hp: number;
    hp_ratio: number;
    starts_at: string | null;
    ends_at: string | null;
    completed_at: string | null;
  };
  summary: {
    participant_count: number;
    attack_participant_count: number;
    total_damage: number;
    accepted_taps: number;
    rejected_taps: number;
    crit_count: number;
  };
  students: TeacherRaidLiveStudent[];
}

export interface TeacherRaidE3TestPresetResult {
  raid_id: number;
  status: RaidStatus;
  pattern_count: number;
  first_trigger_seconds: number;
  last_trigger_seconds: number;
  preset_version: number;
}

// RAID_V15_E4A_BROADCAST_RPC
// RAID_V15_E4B_BROADCAST_PARTICIPANTS
export interface TeacherRaidBroadcastParticipant {
  participant_id: number;
  student_id: number;
  name: string;
  brand_name: string | null;
  guild_id: number | null;
  guild_name: string | null;
  guild_logo_url: string | null;
  character_id: number | null;
  character_name: string | null;
  character_image_url: string | null;
  raid_power: number;
  final_crit_bp: number;
  total_damage: number;
  accepted_taps: number;
  crit_count: number;
  last_attack_at: string | null;
  attack_blocked: boolean;
  barrier_contributor: boolean;
  latest_batch: { id: number; created_at: string; accepted_taps: number; total_damage: number; crit_count: number } | null;
}

export interface TeacherRaidBroadcastState {
  server_now: string;
  // RAID_CLASH_V1_20261028: 격돌 마이그레이션 전 서버에는 없을 수 있다.
  clash?: RaidClashPublicState | null;
  // RAID_INSCRIPTION_BROADCAST_20261126: 서버는 이미 보내고 있었지만 중계 화면 타입에 빠져 있었다.
  inscription?: RaidInscriptionPublicState | null;
  corruption?: RaidCorruptionPublicState | null;
  // RAID_SPECIAL_PATTERNS_20261211: 방금(20초 안) 끝난 스페셜 보스 전용 패턴 결과
  special_last?: RaidSpecialPatternLastResult | null;
  // RAID_HYDRA_V1_20261224: 트리니티 히드라 기믹 (히드라가 아니면 null)
  hydra?: RaidHydraPublicState | null;
  raid: {
    id: number; title: string; boss_name: string; boss_element: RaidElement; status: RaidStatus;
    max_hp: number; current_hp: number; hp_ratio: number; damage_coefficient: number;
    lobby_open_at: string | null; starts_at: string | null; ends_at: string | null; completed_at: string | null; end_reason: string | null;
    // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스 규칙(꺼져 있으면 null)
    special_v1?: Record<string, unknown> | null;
    phase: { id: number; phase_no: number; image_url: string | null; loop_video_url: string | null; visual: RaidVisualConfigV1 | null; targeting?: RaidTargetingPublicConfig | null } | null;
  };
  combat: {
    barrier_enabled: boolean; barrier_max_hp: number; barrier_current_hp: number; barrier_ratio: number;
    barrier_state: 'DISABLED' | 'STABLE' | 'CRACKED' | 'DANGER' | 'CRITICAL' | 'COLLAPSED';
    barrier_contributor_count: number; barrier_resonance_sum: number; enrage_active: boolean;
    groggy_until: string | null; groggy_active: boolean; groggy_damage_multiplier: number; active_pattern_run_id: number | null;
    active_pattern: { run_id: number; pattern_id: number; seq: number; name: string; pattern_type: string; started_at: string; ends_at: string; seconds_remaining: number; config: Record<string, unknown>; state: Record<string, unknown>; special_live?: TeacherRaidSpecialLiveCounts | null } | null;
    boss_attack: { name: string; seq: number; telegraph_seconds: number; next_attack_at: string | null; seconds_until_next_attack: number | null; last_attack_at: string | null; last_damage: number } | null;
    updated_at: string | null;
  };
  summary: { participant_count: number; active_attacker_count: number; total_damage: number; accepted_taps: number; crit_count: number };
  participants: TeacherRaidBroadcastParticipant[];
}

// RAID_BROADCAST_LOBBY_20261211: 전투 시작 전 중계 화면 로비
export interface TeacherRaidBroadcastLobbyMember {
  student_id: number;
  name: string;
  brand_name: string | null;
  character_image_url: string | null;
  guild_id: number | null;
  guild_name: string | null;
  guild_logo_url: string | null;
  present: boolean;
  joined_at: string | null;
}

export interface TeacherRaidBroadcastLobby {
  server_now: string;
  raid: { id: number; title: string; boss_name: string; status: RaidStatus; lobby_open_at: string | null };
  roster: TeacherRaidBroadcastLobbyMember[];
  messages: Array<{ id: number; student_id: number; student_name: string; message: string; created_at: string }>;
}

// RAID_SPECIAL_PATTERNS_20261211: 전용 패턴 진행 중 실시간 숫자 (학생 이름은 없다)
export interface TeacherRaidSpecialLiveCounts {
  submitted: number;
  accepted: number;
  perfect: number;
  good: number;
  offbeat: number;
  boss_damage: number;
  boss_heal: number;
}

export interface TeacherRaidSpecialPatternSetResult {
  installed: number;
  disabled: number;
  time_limit_seconds: number;
  patterns: Array<{ seq: number; name: string; trigger: string; at_seconds: number | null; remaining_seconds?: number | null; duration_seconds: number }>;
}

// RAID_V15_E4D_AUDIO_PROFILE_RPC
export interface TeacherRaidAudioProfile {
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

export interface RaidEditorPayload {
  title: string;
  boss_name: string;
  boss_description: string | null;
  boss_element: RaidElement;
  max_hp: number;
  ends_at: string | null;
  damage_coefficient: number;
  variance_min: number;
  variance_max: number;
  crit_multiplier: number;
  tap_rate_limit_per_second: number;
  chat_enabled: boolean;
  chat_slow_mode_seconds: number;
  include_test_accounts: boolean;
  image_url?: string | null;
  loop_video_url?: string | null;
  reward_config?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

async function callRpc<T>(
  supabase: SupabaseClient,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<RpcResult<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    return {
      success: false,
      type: 'SERVER',
      error: error.message,
      code: error.code,
    };
  }
  return { success: true, data: data as T };
}

export const raidAdminRpc = {
  board: (supabase: SupabaseClient, classroomId: number) =>
    callRpc<TeacherRaidControlBoard>(supabase, 'teacher_get_raid_control_board', {
      p_classroom_id: classroomId,
    }),

  detail: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidDetail>(supabase, 'teacher_get_raid_detail', {
      p_raid_id: raidId,
    }),

  create: (
    supabase: SupabaseClient,
    classroomId: number,
    payload: RaidEditorPayload,
  ) =>
    callRpc<number>(supabase, 'teacher_create_raid', {
      p_classroom_id: classroomId,
      p_payload: payload,
    }),

  update: (
    supabase: SupabaseClient,
    raidId: number,
    payload: RaidEditorPayload,
  ) =>
    callRpc<void>(supabase, 'teacher_update_raid', {
      p_raid_id: raidId,
      p_payload: payload,
    }),

  // RAID_SCENE_CINEMATICS_V1_20261205: metadata만 바꾼다 (teacher_update_raid는 보낸 칸만 수정한다).
  // metadata는 통째로 교체되므로, 반드시 기존 metadata에 합친 값을 보낸다.
  updateMetadata: (
    supabase: SupabaseClient,
    raidId: number,
    metadata: Record<string, unknown>,
  ) =>
    callRpc<void>(supabase, 'teacher_update_raid', {
      p_raid_id: raidId,
      p_payload: { metadata },
    }),

  clone: (
    supabase: SupabaseClient,
    sourceRaidId: number,
    newTitle: string | null,
  ) =>
    callRpc<number>(supabase, 'teacher_clone_raid', {
      p_source_raid_id: sourceRaidId,
      p_new_title: newTitle,
    }),

  savePhase: (
    supabase: SupabaseClient,
    raidId: number,
    phaseNo: number,
    payload: Record<string, unknown>,
  ) =>
    callRpc<number>(supabase, 'teacher_save_raid_phase', {
      p_raid_id: raidId,
      p_phase_no: phaseNo,
      p_payload: payload,
    }),

  saveTargeting: (
    supabase: SupabaseClient,
    raidId: number,
    phaseNo: number,
    payload: RaidTargetingSavePayload,
  ) =>
    callRpc<RaidTargetingPublicConfig>(supabase, 'teacher_save_raid_targeting', {
      p_raid_id: raidId,
      p_phase_no: phaseNo,
      p_payload: payload,
    }),

  // RAID_HUD_V3_20261106: 보스 얼굴 영역 + HUD 배치 저장 (화면 표시 전용)
  saveHudLayout: (
    supabase: SupabaseClient,
    raidId: number,
    phaseNo: number,
    payload: { face_zone: { x: number; y: number; width: number; height: number } | null; preset: 'AUTO' | 'A' | 'B' | 'C' | 'D' },
  ) =>
    callRpc<RaidTargetingPublicConfig>(supabase, 'teacher_save_raid_hud_layout', {
      p_raid_id: raidId,
      p_phase_no: phaseNo,
      p_payload: payload,
    }),


  audioProfile: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidAudioProfile>(supabase, 'teacher_get_raid_audio_profile', {
      p_raid_id: raidId,
    }),

  broadcastState: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidBroadcastState>(supabase, 'teacher_get_raid_broadcast_state', {
      p_raid_id: raidId,
    }),

  // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스 제한 시간이 끝났으면 토벌 실패로 끝낸다 (학생 화면이 모두 닫혀 있을 때 대비)
  checkSpecialTimeout: (supabase: SupabaseClient, raidId: number) =>
    callRpc<{ raid_id: number; ended: boolean; busy?: boolean; status?: RaidStatus }>(supabase, 'teacher_check_raid_special_timeout', {
      p_raid_id: raidId,
    }),

  // RAID_SPECIAL_PATTERNS_20261211: 엘리제아 패턴 세트 넣기 (기존 패턴은 지우지 않고 미사용으로 바꾼다)
  applySpecialPatternSet: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidSpecialPatternSetResult>(supabase, 'teacher_apply_raid_special_pattern_set', {
      p_raid_id: raidId,
    }),

  applyE3TestPreset: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidE3TestPresetResult>(supabase, 'teacher_apply_raid_e3_test_preset', {
      p_raid_id: raidId,
    }),

  openLobby: (supabase: SupabaseClient, raidId: number) =>
    callRpc<void>(supabase, 'teacher_open_raid_lobby', { p_raid_id: raidId }),

  // RAID_BROADCAST_LOBBY_20261211: 전투 시작 전 중계 화면 로비 (읽기 전용)
  getBroadcastLobby: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidBroadcastLobby>(supabase, 'teacher_get_raid_broadcast_lobby', { p_raid_id: raidId }),

  start: (supabase: SupabaseClient, raidId: number) =>
    callRpc<{
      raid_id: number;
      status: RaidStatus;
      participant_count: number;
      max_hp: number;
    }>(supabase, 'teacher_start_raid', { p_raid_id: raidId }),

  pause: (supabase: SupabaseClient, raidId: number) =>
    callRpc<void>(supabase, 'teacher_pause_raid', { p_raid_id: raidId }),

  resume: (supabase: SupabaseClient, raidId: number) =>
    callRpc<void>(supabase, 'teacher_resume_raid', { p_raid_id: raidId }),

  end: (supabase: SupabaseClient, raidId: number, reason: string | null) =>
    callRpc<RaidStatus>(supabase, 'teacher_end_raid', {
      p_raid_id: raidId,
      p_reason: reason,
    }),

  live: (supabase: SupabaseClient, raidId: number) =>
    callRpc<TeacherRaidLiveDashboard>(supabase, 'teacher_get_raid_live_dashboard', {
      p_raid_id: raidId,
    }),

  setChatEnabled: (
    supabase: SupabaseClient,
    raidId: number,
    enabled: boolean,
  ) =>
    callRpc<void>(supabase, 'teacher_set_raid_chat_enabled', {
      p_raid_id: raidId,
      p_enabled: enabled,
    }),
};
