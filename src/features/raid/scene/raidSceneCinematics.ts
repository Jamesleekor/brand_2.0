// RAID_SCENE_CINEMATICS_V1_20261205
// 범용 「시네마틱 연출」 설정.
// 레이드 metadata.scene_cinematics_v1 에 저장한다. (DB 구조 변경 없음)
// "어떤 순간에 → 어떤 영상·음성·자막을 순서대로" 재생할지 정의한다.
// 기존 cinematic_v2(카메라·화면 효과)와는 별개의 기능이다.

export const RAID_SCENE_CINEMATICS_KEY = 'scene_cinematics_v1';

export const RAID_SCENE_EVENTS = [
  'BATTLE_START',
  'PHASE_ENTER',
  'PATTERN_START',
  'INSCRIPTION_START',
  'INSCRIPTION_SUCCESS',
  'INSCRIPTION_FAIL',
  'CLASH_START',
  'CORRUPTION_START',
  'GROGGY_START',
  'ENRAGE_START',
  'BATTLE_END_SUCCESS',
  'BATTLE_END_FAILURE',
  // RAID_SPECIAL_PATTERNS_20261211: 스페셜 보스 전용 패턴 결과 · 스페셜 보스 마지막 경고
  'PATTERN_SUCCESS',
  'PATTERN_FAIL',
  'TIME_WARNING',
] as const;

export type RaidSceneEvent = (typeof RAID_SCENE_EVENTS)[number];

export const RAID_SCENE_EVENT_LABELS: Record<RaidSceneEvent, string> = {
  BATTLE_START: '전투 시작',
  PHASE_ENTER: '페이즈 진입 (2페이즈부터)',
  PATTERN_START: '패턴 시작',
  INSCRIPTION_START: '주문 각인 시작',
  INSCRIPTION_SUCCESS: '주문 각인 성공',
  INSCRIPTION_FAIL: '주문 각인 실패',
  CLASH_START: '격돌 시작',
  CORRUPTION_START: '타락 발생',
  GROGGY_START: '그로기 시작',
  ENRAGE_START: '광폭화 시작',
  BATTLE_END_SUCCESS: '전투 종료 · 토벌 성공',
  BATTLE_END_FAILURE: '전투 종료 · 토벌 실패',
  PATTERN_SUCCESS: '전용 패턴 성공 (스페셜 보스)',
  PATTERN_FAIL: '전용 패턴 실패 (스페셜 보스)',
  TIME_WARNING: '남은 시간 경고 (스페셜 보스)',
};

/** RAID_SPECIAL_PATTERNS_20261211: 패턴 종류를 고를 수 있는 순간 */
export function raidSceneEventUsesPattern(event: RaidSceneEvent): boolean {
  return event === 'PATTERN_START' || event === 'PATTERN_SUCCESS' || event === 'PATTERN_FAIL';
}

/** 이 순간에는 다른 연출을 끊고 바로 재생한다. */
export const RAID_SCENE_INTERRUPT_EVENTS: ReadonlySet<RaidSceneEvent> = new Set([
  'BATTLE_END_SUCCESS',
  'BATTLE_END_FAILURE',
]);

/** 대기열에서 오래 기다려도 버리지 않는 순간 (이야기 흐름상 꼭 보여야 하는 장면). */
export const RAID_SCENE_STORY_EVENTS: ReadonlySet<RaidSceneEvent> = new Set([
  'BATTLE_START',
  'PHASE_ENTER',
  'BATTLE_END_SUCCESS',
  'BATTLE_END_FAILURE',
]);

/** 패턴 편집기에 있는 패턴 종류. 목록에 없는 새 패턴도 직접 입력해 쓸 수 있다. */
export const RAID_SCENE_KNOWN_PATTERN_TYPES = [
  'WEAK_POINT',
  'BREAK',
  'ENRAGE',
  'ABSORB',
  'REFLECT',
  'BOSS_STRIKE',
  'ULTIMATE',
  'DOT',
  'SHIELD',
  'MULTI_CORE',
  'SPLIT_TARGET',
  'REGEN',
  'SEAL',
  'DAMAGE_CHECK',
  // RAID_SPECIAL_PATTERNS_20261211: 스페셜 보스 전용 패턴
  'WALTZ',
  'TEMPT',
  'DECOY',
  'FEAST',
  'THORN',
  'FINALE',
] as const;

export const RAID_SCENE_VIDEO_BASE_URL = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/boss_videos/';
export const RAID_SCENE_VOICE_BASE_URL = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/voices/';

export interface RaidSceneStep {
  /** 영상 주소 또는 boss_videos 폴더의 파일 이름. 비우면 음성·자막만 나온다. */
  video_url: string | null;
  /** 음성 주소 또는 voices 폴더의 파일 이름. */
  voice_url: string | null;
  subtitle: string | null;
  /** 영상이 없는 단계에서 자막을 보여 줄 최소 시간(초). 음성이 더 길면 음성이 끝날 때까지. */
  hold_seconds: number | null;
}

export interface RaidSceneCue {
  id: string;
  label: string;
  enabled: boolean;
  event: RaidSceneEvent;
  /** null 이면 모든 페이즈 */
  phase_no: number | null;
  /** PATTERN_START 전용. null 이면 모든 패턴 */
  pattern_type: string | null;
  steps: RaidSceneStep[];
}

export interface RaidSceneCinematicsConfig {
  version: 1;
  cues: RaidSceneCue[];
}

export const RAID_SCENE_MAX_CUES = 60;
export const RAID_SCENE_MAX_STEPS = 12;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value: unknown, max = 400): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function cleanPositiveInt(value: unknown, max: number): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(max, Math.floor(n));
}

function cleanHoldSeconds(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(60, Math.round(n * 10) / 10);
}

export function newRaidSceneId(): string {
  return `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyRaidSceneStep(): RaidSceneStep {
  return { video_url: null, voice_url: null, subtitle: null, hold_seconds: null };
}

export function emptyRaidSceneCue(event: RaidSceneEvent = 'BATTLE_START'): RaidSceneCue {
  return {
    id: newRaidSceneId(),
    label: '',
    enabled: true,
    event,
    phase_no: null,
    pattern_type: null,
    steps: [emptyRaidSceneStep()],
  };
}

function normalizeStep(raw: unknown): RaidSceneStep | null {
  if (!isRecord(raw)) return null;
  const step: RaidSceneStep = {
    video_url: cleanText(raw.video_url, 600),
    voice_url: cleanText(raw.voice_url, 600),
    subtitle: cleanText(raw.subtitle, 300),
    hold_seconds: cleanHoldSeconds(raw.hold_seconds),
  };
  return step.video_url || step.voice_url || step.subtitle ? step : null;
}

function normalizeCue(raw: unknown): RaidSceneCue | null {
  if (!isRecord(raw)) return null;
  const event = RAID_SCENE_EVENTS.find((item) => item === raw.event);
  if (!event) return null;
  const steps = (Array.isArray(raw.steps) ? raw.steps : [])
    .map(normalizeStep)
    .filter((step): step is RaidSceneStep => step !== null)
    .slice(0, RAID_SCENE_MAX_STEPS);
  if (steps.length === 0) return null;
  const patternType = raidSceneEventUsesPattern(event) ? cleanText(raw.pattern_type, 40)?.toUpperCase() ?? null : null;
  return {
    id: cleanText(raw.id, 60) ?? newRaidSceneId(),
    label: cleanText(raw.label, 60) ?? '',
    enabled: raw.enabled !== false,
    event,
    phase_no: cleanPositiveInt(raw.phase_no, 20),
    pattern_type: patternType,
    steps,
  };
}

export function normalizeRaidSceneCinematics(raw: unknown): RaidSceneCinematicsConfig {
  const root = isRecord(raw) ? raw : {};
  const cues = (Array.isArray(root.cues) ? root.cues : [])
    .map(normalizeCue)
    .filter((cue): cue is RaidSceneCue => cue !== null)
    .slice(0, RAID_SCENE_MAX_CUES);
  return { version: 1, cues };
}

export function readRaidSceneCinematics(metadata: Record<string, unknown> | null | undefined): RaidSceneCinematicsConfig {
  const root = isRecord(metadata) ? metadata : {};
  return normalizeRaidSceneCinematics(root[RAID_SCENE_CINEMATICS_KEY]);
}

/** 기존 metadata의 다른 값은 그대로 두고 시네마틱 설정만 바꾼다. */
export function mergeRaidSceneCinematicsMetadata(
  metadata: Record<string, unknown> | null | undefined,
  config: RaidSceneCinematicsConfig,
): Record<string, unknown> {
  const base = isRecord(metadata) ? metadata : {};
  return { ...base, [RAID_SCENE_CINEMATICS_KEY]: normalizeRaidSceneCinematics(config) };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** 주소면 그대로, 파일 이름만 적었으면 brand-assets 기본 폴더 주소로 바꾼다. 잘못된 값은 null. */
export function resolveRaidSceneMediaUrl(value: string | null | undefined, kind: 'video' | 'voice'): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return null;
  if (isHttpUrl(trimmed)) return trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || /[\\?#]/.test(trimmed) || trimmed.includes('..')) return null;
  const base = kind === 'video' ? RAID_SCENE_VIDEO_BASE_URL : RAID_SCENE_VOICE_BASE_URL;
  try {
    return new URL(trimmed.replace(/^\/+/, ''), base).toString();
  } catch {
    return null;
  }
}

export function isValidRaidSceneMediaInput(value: string | null | undefined, kind: 'video' | 'voice'): boolean {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return !trimmed || resolveRaidSceneMediaUrl(trimmed, kind) !== null;
}

export interface RaidSceneTrigger {
  event: RaidSceneEvent;
  phase_no: number | null;
  pattern_type: string | null;
}

function specificity(cue: RaidSceneCue): number {
  return (cue.phase_no !== null ? 2 : 0) + (cue.pattern_type !== null ? 1 : 0);
}

/** 순간에 맞는 연출 하나를 고른다. 페이즈·패턴이 정확히 지정된 연출이 우선. */
export function findRaidSceneCue(config: RaidSceneCinematicsConfig, trigger: RaidSceneTrigger): RaidSceneCue | null {
  let best: RaidSceneCue | null = null;
  for (const cue of config.cues) {
    if (!cue.enabled || cue.event !== trigger.event) continue;
    if (cue.phase_no !== null && cue.phase_no !== trigger.phase_no) continue;
    if (cue.pattern_type !== null && cue.pattern_type !== (trigger.pattern_type ?? '').toUpperCase()) continue;
    if (!best || specificity(cue) > specificity(best)) best = cue;
  }
  return best;
}

/** 영상이 하나라도 있으면 화면 전체를 덮는 연출, 없으면 음성·자막만 얹는 연출. */
export function isRaidSceneFullscreen(cue: RaidSceneCue): boolean {
  return cue.steps.some((step) => resolveRaidSceneMediaUrl(step.video_url, 'video') !== null);
}
