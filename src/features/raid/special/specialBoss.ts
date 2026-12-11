// RAID_SPECIAL_BOSS_V1_20261208
// 「스페셜 보스 규칙」(엘리제아 같은 단 한 번의 보스용).
// 레이드 metadata.special_boss_v1 에 저장한다. (DB 구조 변경 없음 · 서버도 같은 값을 읽는다)
// - 고정 제한 시간: 시간이 다 되면 토벌 실패(TIME_UP)
// - 단계: 보스 HP 비율로 1·2·3단계를 나눈다 (페이즈가 1개뿐인 레이드도 가능)
// - 단계별 가호: 그 단계 동안 보스가 받는 모든 피해를 줄인다
// - HP 하한: 보스 HP가 이 아래로 내려가지 않는다 (토벌 성공 없음)
// - 실패 후 전리품: 실패해도 전리품 획득식을 열 수 있다

export const RAID_SPECIAL_BOSS_KEY = 'special_boss_v1';

export interface RaidSpecialBossConfig {
  enabled: boolean;
  /** 전투 제한 시간(초) 60~3600 */
  time_limit_seconds: number;
  /** HP 하한 비율 0~0.5 (0.01 = 1%) */
  hp_floor_ratio: number;
  /** 단계 번호 → 받는 피해 감소율 0~0.95 (0.5 = −50%) */
  phase_wards: Record<string, number>;
  /** 단계 번호(2~10) → 보스 HP가 이 비율 이하가 되면 그 단계 (0.7 = 70%). 비우면 레이드의 실제 페이즈 번호를 쓴다. */
  phase_hp_ratios: Record<string, number>;
  loot_on_failure: boolean;
  /** 실패 엔딩 이름 (예: 매혹) */
  ending_title: string;
  /** 가호 이름 (예: 매혹의 가호) */
  ward_name: string;
  /** RAID_SPECIAL_BOSS_V2_20261210: 전투 시작 후 등장 연출 동안 공격을 막는 시간(초) 0~60. 이만큼 제한 시간도 늦게 시작한다. */
  intro_hold_seconds: number;
  /** RAID_SPECIAL_BOSS_V2_20261210: 단계가 바뀔 때 학생 화면에 「중계 화면을 바라봐 주세요」를 띄우는 시간(초) 0~30 */
  stage_watch_seconds: number;
  /** RAID_SPECIAL_BOSS_V2_20261210: 단계 번호(2~10) → 그 단계의 대기(IDLE) 영상 주소. 없으면 기본 대기 영상. */
  stage_idle_videos: Record<string, string>;
  /** RAID_SPECIAL_BOSS_V3_20261211: 지금까지 도달한 가장 높은 단계 (서버가 보내 줌, 회복해도 내려가지 않음). 저장하지 않는다. */
  stage_reached?: number;
}

export const RAID_SPECIAL_BOSS_DEFAULT: RaidSpecialBossConfig = {
  enabled: false,
  time_limit_seconds: 600,
  hp_floor_ratio: 0.01,
  phase_wards: {},
  phase_hp_ratios: {},
  loot_on_failure: true,
  ending_title: '매혹',
  ward_name: '매혹의 가호',
  intro_hold_seconds: 0,
  stage_watch_seconds: 0,
  stage_idle_videos: {},
};

const ELYSIA_ASSET_BASE = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/';

/** 엘리제아 기본값: 10분 · HP 1% 하한 · HP 70%부터 2단계(−50%) · 40%부터 3단계(−70%) · 실패 후 전리품 */
export const ELYSIA_SPECIAL_BOSS_PRESET: RaidSpecialBossConfig = {
  enabled: true,
  time_limit_seconds: 600,
  hp_floor_ratio: 0.01,
  phase_wards: { '2': 0.5, '3': 0.7 },
  phase_hp_ratios: { '2': 0.7, '3': 0.4 },
  loot_on_failure: true,
  ending_title: '매혹',
  ward_name: '매혹의 가호',
  intro_hold_seconds: 20,
  stage_watch_seconds: 8,
  stage_idle_videos: { '2': `${ELYSIA_ASSET_BASE}V02.mp4`, '3': `${ELYSIA_ASSET_BASE}V03.mp4` },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanLabel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 20);
  return trimmed || fallback;
}

/** 서버의 raid_special_config 와 같은 규칙으로 값을 정리한다. */
export function normalizeRaidSpecialBoss(raw: unknown): RaidSpecialBossConfig {
  const root = isRecord(raw) ? raw : {};
  const wards: Record<string, number> = {};
  if (isRecord(root.phase_wards)) {
    for (const [key, value] of Object.entries(root.phase_wards)) {
      if (!/^[0-9]{1,2}$/.test(key) || typeof value !== 'number' || !Number.isFinite(value)) continue;
      wards[key] = Math.round(Math.min(0.95, Math.max(0, value)) * 10000) / 10000;
    }
  }
  const videos: Record<string, string> = {};
  if (isRecord(root.stage_idle_videos)) {
    for (const [key, value] of Object.entries(root.stage_idle_videos)) {
      if (!/^([2-9]|10)$/.test(key) || typeof value !== 'string') continue;
      const url = value.trim();
      if (/^https?:\/\//i.test(url) && url.length <= 600) videos[key] = url;
    }
  }
  const ratios: Record<string, number> = {};
  if (isRecord(root.phase_hp_ratios)) {
    for (const [key, value] of Object.entries(root.phase_hp_ratios)) {
      if (!/^([2-9]|10)$/.test(key) || typeof value !== 'number' || !Number.isFinite(value)) continue;
      ratios[key] = Math.round(Math.min(0.99, Math.max(0.01, value)) * 10000) / 10000;
    }
  }
  return {
    enabled: root.enabled === true,
    time_limit_seconds: Math.round(clampNumber(root.time_limit_seconds, 60, 3600, 600)),
    hp_floor_ratio: clampNumber(root.hp_floor_ratio, 0, 0.5, 0.01),
    phase_wards: wards,
    phase_hp_ratios: ratios,
    loot_on_failure: typeof root.loot_on_failure === 'boolean' ? root.loot_on_failure : true,
    ending_title: cleanLabel(root.ending_title, '매혹'),
    ward_name: cleanLabel(root.ward_name, '매혹의 가호'),
    intro_hold_seconds: Math.round(clampNumber(root.intro_hold_seconds, 0, 60, 0)),
    stage_watch_seconds: Math.round(clampNumber(root.stage_watch_seconds, 0, 30, 0)),
    stage_idle_videos: videos,
    ...(typeof root.stage_reached === 'number' && Number.isFinite(root.stage_reached)
      ? { stage_reached: Math.round(Math.min(10, Math.max(1, root.stage_reached))) }
      : {}),
  };
}

export function readRaidSpecialBoss(metadata: Record<string, unknown> | null | undefined): RaidSpecialBossConfig {
  const root = isRecord(metadata) ? metadata : {};
  return normalizeRaidSpecialBoss(root[RAID_SPECIAL_BOSS_KEY]);
}

/** 기존 metadata의 다른 값은 그대로 두고 스페셜 보스 규칙만 바꾼다. */
export function mergeRaidSpecialBossMetadata(
  metadata: Record<string, unknown> | null | undefined,
  config: RaidSpecialBossConfig,
): Record<string, unknown> {
  const base = isRecord(metadata) ? metadata : {};
  return { ...base, [RAID_SPECIAL_BOSS_KEY]: normalizeRaidSpecialBoss(config) };
}

/** 서버가 보내 준 special_v1 (꺼져 있으면 null) */
export function publicRaidSpecialBoss(raw: unknown): RaidSpecialBossConfig | null {
  if (!isRecord(raw)) return null;
  const config = normalizeRaidSpecialBoss(raw);
  return config.enabled ? config : null;
}

/** 지금 단계 (서버 raid_special_stage 와 같은 규칙) */
export function raidSpecialStage(
  config: RaidSpecialBossConfig | null,
  hpRatio: number,
  phaseNo: number | null | undefined,
): number {
  if (!config) return phaseNo ?? 1;
  // RAID_SPECIAL_BOSS_V3_20261211: 한 번 올라간 단계는 회복해도 내려가지 않는다 (서버 stage_reached)
  const reached = config.stage_reached ?? 1;
  const entries = Object.entries(config.phase_hp_ratios);
  if (entries.length === 0) return Math.max(phaseNo ?? 1, reached);
  let stage = 1;
  for (const [key, ratio] of entries) {
    if (Number.isFinite(hpRatio) && hpRatio <= ratio) stage = Math.max(stage, Number(key));
  }
  return Math.max(stage, reached);
}

export function raidSpecialWardFor(config: RaidSpecialBossConfig | null, stage: number | null | undefined): number {
  if (!config || stage == null) return 0;
  return config.phase_wards[String(stage)] ?? 0;
}

/** RAID_SPECIAL_BOSS_V2_20261210: 지금 단계의 대기 영상 (없으면 null → 기본 대기 영상) */
export function raidSpecialStageIdleVideo(config: RaidSpecialBossConfig | null, stage: number | null | undefined): string | null {
  if (!config || stage == null) return null;
  for (let s = stage; s >= 2; s -= 1) {
    const url = config.stage_idle_videos[String(s)];
    if (url) return url;
  }
  return null;
}

const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];

/** 가호가 있는 페이즈를 순서대로 Ⅰ, Ⅱ… 로 부른다. (2페이즈 −50% → Ⅰ, 3페이즈 −70% → Ⅱ) */
export function raidSpecialWardLabel(config: RaidSpecialBossConfig | null, stage: number | null | undefined): string | null {
  const ward = raidSpecialWardFor(config, stage);
  if (!config || ward <= 0 || stage == null) return null;
  const order = Object.entries(config.phase_wards)
    .filter(([, value]) => value > 0)
    .map(([key]) => Number(key))
    .sort((a, b) => a - b);
  const index = order.indexOf(stage);
  const roman = index >= 0 ? ROMAN[index] ?? String(index + 1) : '';
  return `${config.ward_name}${roman ? ` ${roman}` : ''}`;
}

export function formatRaidSpecialClock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}
