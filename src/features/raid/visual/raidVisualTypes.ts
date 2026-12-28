import type { RaidCinematicConfig } from './raidCinematicPresets';

// Legacy 3-slot metadata compatibility only. New saves use the 7-slot model below.
export type RaidVisualStateVideoTrigger = 'GROGGY' | 'ENRAGE' | 'BOTH';
export type RaidVisualPlaybackState =
  | 'IDLE'
  | 'BASIC_ATTACK'
  | 'ENRAGE_BASIC_ATTACK'
  | 'SPECIAL_PATTERN'
  | 'ENRAGE_SPECIAL_PATTERN'
  | 'GROGGY'
  | 'ENRAGE'
  // RAID_ULTIMATE_VIDEO_V1_20261221: 필살기 전용 영상 (한 번만 재생하고 마지막 장면에서 멈춘다)
  | 'ULTIMATE'
  | 'ENRAGE_ULTIMATE'
  // RAID_HYDRA_V1_20261224: 히드라 머리가 다시 자라는 영상 (한 번만 재생)
  | 'REGROW'
  // RAID_VISUAL_EXTRA_20261228: 광폭 그로기 · 노멀→광폭화 전환(한 번만 재생)
  | 'ENRAGE_GROGGY'
  | 'ENRAGE_TRANSITION';

export type RaidVisualFxPreset = 'NONE' | 'WIND_FEATHER' | 'FIRE_EMBER' | 'WATER_SPRAY' | 'LIGHT_PRISM' | 'DARK_VOID';
export type RaidVisualFxIntensity = 'LOW' | 'MEDIUM' | 'HIGH';
export type RaidVisualCameraPreset = 'LOCKED' | 'MAJESTIC_PUSH' | 'HEAVY_BREATH' | 'TIDAL_FLOAT' | 'VOID_UNSTABLE';

export interface RaidVisualCameraConfig {
  preset: RaidVisualCameraPreset;
  event_reactions: boolean;
}

export interface RaidVisualFxConfig {
  preset: RaidVisualFxPreset;
  intensity: RaidVisualFxIntensity;
}

export interface RaidVisualMediaConfig {
  // 7-slot media model. IDLE continues to live in raid_phases.loop_video_url.
  video_slot_version?: number;
  basic_attack_video_url: string | null;
  enrage_basic_attack_video_url: string | null;
  special_pattern_video_url: string | null;
  enrage_special_pattern_video_url: string | null;
  groggy_video_url: string | null;
  enrage_video_url: string | null;
  // RAID_ULTIMATE_VIDEO_V1_20261221: 필살기(BOSS_STRIKE/ULTIMATE) 전용 영상. 없으면 기존 특수패턴 영상 규칙을 따른다.
  ultimate_video_url?: string | null;
  enrage_ultimate_video_url?: string | null;
  // RAID_HYDRA_V1_20261224: 히드라 「불로 지지는 목」 실패 때 한 번 재생하는 영상
  regrow_video_url?: string | null;
  // RAID_VISUAL_EXTRA_20261228: 아래 값은 모두 선택. 없으면 기존과 똑같이 동작한다.
  /** 광폭화 중 그로기 영상. 없으면 groggy_video_url */
  enrage_groggy_video_url?: string | null;
  /** 광폭화가 시작되는 순간 한 번 재생하는 영상과 그 길이(초) */
  enrage_transition_video_url?: string | null;
  enrage_transition_seconds?: number | null;
  /** 보스 공격이 들어간 뒤에도 일반 공격 영상을 이어서 보여 줄 시간(초) */
  attack_tail_seconds?: number | null;
  /** true 이면 그로기 영상을 반복하지 않고 마지막 장면에서 멈춘다 */
  groggy_play_once?: boolean;
  /** 영상을 몇 초 지점부터 시작할지 (예: { IDLE: 3.5 }) */
  start_seconds?: Partial<Record<RaidVisualPlaybackState, number>>;
  crossfade_ms: number;

  // Legacy 3-slot keys are retained so old Raid metadata remains readable.
  action_video_url?: string | null;
  state_video_url?: string | null;
  state_video_trigger?: RaidVisualStateVideoTrigger;
}

export interface RaidVisualConfigV1 {
  version: 1;
  media: RaidVisualMediaConfig;
  fx?: RaidVisualFxConfig;
  camera?: RaidVisualCameraConfig;
  cinematic_v2?: RaidCinematicConfig;
  preset_key?: string | null;
  [key: string]: unknown;
}
