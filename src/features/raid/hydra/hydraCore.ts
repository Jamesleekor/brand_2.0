// RAID_HYDRA_V1_20261224 — 트리니티 히드라 기믹 공통 계산 (학생 화면 · 중계 화면이 같이 쓴다)
import type {
  RaidHydraBreathPlanEntry,
  RaidHydraBreathResult,
  RaidHydraHead,
  RaidHydraPublicState,
} from '@/lib/rpc/raid_student_rpc';

export const HYDRA_PATTERN_TYPES = new Set(['HYDRA_CAUTERIZE', 'HYDRA_FATE']);

export function isHydraPatternType(type: string | null | undefined): boolean {
  return HYDRA_PATTERN_TYPES.has(String(type ?? ''));
}

export const HYDRA_HEAD_STYLE: Record<string, { color: string; glow: string; name: string; breath: string; afflict: string; rgb: string }> = {
  GREEN: { color: '#7CFF6B', glow: 'rgba(124,255,107,0.75)', name: '독룡', breath: '독룡의 산성 숨결', afflict: '중독', rgb: '124,255,107' },
  BLUE: { color: '#5CC8FF', glow: 'rgba(92,200,255,0.8)', name: '뇌룡', breath: '뇌룡의 낙뢰', afflict: '감전', rgb: '92,200,255' },
  PURPLE: { color: '#C77DFF', glow: 'rgba(199,125,255,0.8)', name: '허룡', breath: '허룡의 공허', afflict: '공허에 삼켜짐', rgb: '199,125,255' },
};

export function hydraHeadStyle(key: string | null | undefined) {
  return HYDRA_HEAD_STYLE[String(key ?? '').toUpperCase()] ?? HYDRA_HEAD_STYLE.PURPLE;
}

export function publicHydra(value: unknown): RaidHydraPublicState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const hydra = value as RaidHydraPublicState;
  return hydra.enabled ? hydra : null;
}

export function hydraHead(hydra: RaidHydraPublicState | null, key: string | null | undefined): RaidHydraHead | null {
  if (!hydra || !Array.isArray(hydra.heads)) return null;
  return hydra.heads.find((head) => head.key === key) ?? null;
}

function ms(value: string | null | undefined): number {
  if (!value) return Number.NaN;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/** 지금 전조(눈이 빛나는 중)인 브레스. 없으면 null */
export function hydraActiveTelegraph(hydra: RaidHydraPublicState | null, serverNowMs: number): (RaidHydraBreathPlanEntry & { leftMs: number; totalMs: number }) | null {
  if (!hydra?.breath?.enabled || !Array.isArray(hydra.breath.plan)) return null;
  for (const entry of hydra.breath.plan) {
    const tel = ms(entry.telegraph_at);
    const fire = ms(entry.fire_at);
    if (!Number.isFinite(tel) || !Number.isFinite(fire)) continue;
    if (serverNowMs >= tel && serverNowMs < fire + 250) {
      return { ...entry, leftMs: Math.max(0, fire - serverNowMs), totalMs: Math.max(1, fire - tel) };
    }
  }
  return null;
}

/** 다음 브레스가 쏘아지는 시각(서버 시계, ms). 없으면 NaN */
export function hydraNextFireMs(hydra: RaidHydraPublicState | null): number {
  const entry = hydra?.breath?.plan?.[0];
  return entry ? ms(entry.fire_at) : Number.NaN;
}

/** 방금 쏜 브레스 결과 (fired_at 뒤 windowMs 안에만) */
export function hydraRecentBreath(hydra: RaidHydraPublicState | null, serverNowMs: number, windowMs = 2600): RaidHydraBreathResult | null {
  const last = hydra?.breath?.last ?? null;
  if (!last) return null;
  const fired = ms(last.fired_at);
  if (!Number.isFinite(fired) || serverNowMs - fired > windowMs || serverNowMs < fired - 500) return null;
  return last;
}

export function hydraAfflictedLeftMs(hydra: RaidHydraPublicState | null, serverNowMs: number): number {
  const until = ms(hydra?.me?.afflicted_until ?? null);
  return Number.isFinite(until) ? Math.max(0, until - serverNowMs) : 0;
}

export function hydraFateLockedLeftMs(hydra: RaidHydraPublicState | null, serverNowMs: number): number {
  const until = ms(hydra?.me?.fate_locked_until ?? null);
  return Number.isFinite(until) ? Math.max(0, until - serverNowMs) : 0;
}

/** 머리가 다시 자란 직후(영상·알림 표시 구간)인지 */
export function hydraRegrowActive(hydra: RaidHydraPublicState | null, serverNowMs: number): boolean {
  const at = ms(hydra?.last_regrow?.at ?? null);
  const seconds = Math.max(1, Number(hydra?.regrow_video_seconds ?? 6));
  return Number.isFinite(at) && serverNowMs >= at - 500 && serverNowMs - at < seconds * 1000;
}

export function hydraRecentBurn(hydra: RaidHydraPublicState | null, serverNowMs: number, windowMs = 4200) {
  const burn = hydra?.last_burn ?? null;
  const at = ms(burn?.at ?? null);
  if (!burn || !Number.isFinite(at) || serverNowMs - at > windowMs || serverNowMs < at - 500) return null;
  return burn;
}

// ── 패턴 상태 읽기 ──

export interface HydraRuntimeTarget {
  key: string;
  label: string;
  color?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  max_hp: number;
  current_hp: number;
  members?: number;
  open?: boolean;
}

export function hydraTarget(value: unknown): HydraRuntimeTarget | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const num = (key: string, fallback = 0) => {
    const parsed = Number(row[key]);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  return {
    key: String(row.key ?? ''),
    label: String(row.label ?? row.key ?? ''),
    color: typeof row.color === 'string' ? row.color : undefined,
    x: num('x'),
    y: num('y'),
    width: num('width', 0.1),
    height: num('height', 0.1),
    max_hp: Math.max(1, num('max_hp', 1)),
    current_hp: Math.max(0, num('current_hp', 0)),
    members: row.members == null ? undefined : num('members'),
    open: row.open === true,
  };
}

export function hydraTargets(value: unknown): HydraRuntimeTarget[] {
  return Array.isArray(value) ? value.map(hydraTarget).filter((item): item is HydraRuntimeTarget => item !== null) : [];
}

export function insideHydraTarget(target: HydraRuntimeTarget | null, x: number, y: number): boolean {
  return Boolean(target && x >= target.x && x <= target.x + target.width && y >= target.y && y <= target.y + target.height);
}

interface PatternLike {
  pattern_type: string;
  started_at?: string | null;
  ends_at?: string | null;
  state: Record<string, unknown>;
  config?: Record<string, unknown> | null;
  run_id?: number;
}

/** 히드라 패턴 시작 직후 준비 시간(공격 무효)이 남았는지, 남은 초 */
export function hydraStandbyLeftSeconds(pattern: PatternLike | null | undefined, serverNowMs: number): number {
  if (!pattern || !isHydraPatternType(pattern.pattern_type)) return 0;
  const started = ms(pattern.started_at ?? null);
  const warning = Number(pattern.state?.warning_seconds ?? 0);
  if (!Number.isFinite(started) || !Number.isFinite(warning) || warning <= 0) return 0;
  return Math.max(0, (started + warning * 1000 - serverNowMs) / 1000);
}

export function hydraMyFateKey(pattern: PatternLike | null | undefined, participantId: number | null | undefined): string | null {
  if (!pattern || pattern.pattern_type !== 'HYDRA_FATE' || participantId == null) return null;
  const assign = pattern.state?.assign;
  if (!assign || typeof assign !== 'object' || Array.isArray(assign)) return null;
  const key = (assign as Record<string, unknown>)[String(participantId)];
  return typeof key === 'string' ? key : null;
}

export function hydraMyFireMultiplier(pattern: PatternLike | null | undefined, participantId: number | null | undefined): number {
  if (!pattern || pattern.pattern_type !== 'HYDRA_CAUTERIZE' || participantId == null) return 1;
  const map = pattern.state?.fire_bonus;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return 1;
  const value = Number((map as Record<string, unknown>)[String(participantId)]);
  return Number.isFinite(value) && value > 1 ? value : 1;
}

/**
 * 학생 화면에서 보내기 전에 막을 공격. 서버도 같은 규칙으로 무효 처리한다.
 * - 브레스에 맞은 동안 / 표식을 어겨 봉인된 동안 / 히드라 패턴 준비 시간
 */
export function hydraLocalTapBlock(
  hydra: RaidHydraPublicState | null,
  pattern: PatternLike | null | undefined,
  serverNowMs: number,
): string | null {
  const afflicted = hydraAfflictedLeftMs(hydra, serverNowMs);
  if (afflicted > 0) {
    const style = hydraHeadStyle(hydra?.me?.afflict_kind);
    return `${style.afflict} · ${(afflicted / 1000).toFixed(1)}초 공격 불가`;
  }
  const locked = hydraFateLockedLeftMs(hydra, serverNowMs);
  if (locked > 0) return `표식 위반 · ${(locked / 1000).toFixed(1)}초 봉인`;
  const standby = hydraStandbyLeftSeconds(pattern, serverNowMs);
  if (standby > 0) return `준비 중 · ${standby.toFixed(1)}초`;
  return null;
}

/** 이 공격이 피해 없이 끝나는지(예상 피해 숫자를 띄우지 않기 위해) */
export function hydraTapDealsNoDamage(pattern: PatternLike | null | undefined, participantId: number | null | undefined, x: number, y: number): boolean {
  if (!pattern || pattern.pattern_type !== 'HYDRA_FATE') return false;
  const heads = hydraTargets(pattern.state?.heads);
  const myKey = hydraMyFateKey(pattern, participantId);
  const hit = heads.find((head) => insideHydraTarget(head, x, y));
  if (hit) return hit.current_hp <= 0 || (myKey != null && hit.key !== myKey && !hit.open);
  const mine = heads.find((head) => head.key === myKey);
  return !(mine && mine.current_hp <= 0);
}

// ── 공허의 장막: 번개가 칠 때만 잠깐 보인다 (학생·중계 화면이 같은 순간에 번쩍이도록 run_id로 시각을 정한다) ──

export interface HydraVeilConfig {
  enabled: boolean;
  revealMs: number;
  minGapMs: number;
  maxGapMs: number;
  darkness: number;
}

export function hydraVeilConfig(pattern: PatternLike | null | undefined): HydraVeilConfig | null {
  const raw = pattern?.config?.void_veil;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (row.enabled === false) return null;
  const num = (key: string, fallback: number, min: number, max: number) => {
    const value = Number(row[key]);
    return Math.max(min, Math.min(max, Number.isFinite(value) ? value : fallback));
  };
  return {
    enabled: true,
    revealMs: num('reveal_ms', 520, 150, 2000),
    minGapMs: num('min_gap_ms', 1300, 400, 8000),
    maxGapMs: num('max_gap_ms', 2500, 500, 10000),
    darkness: num('darkness', 0.93, 0.5, 1),
  };
}

function seeded(runId: number, index: number): number {
  let x = (runId * 2654435761 + index * 40503 + 12345) >>> 0;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  return (x % 10000) / 10000;
}

/** 장막 상태: 'OFF'(아직 준비 시간) · 'DARK' · 'FLASH' */
export function hydraVeilPhase(pattern: PatternLike | null | undefined, serverNowMs: number): { phase: 'OFF' | 'DARK' | 'FLASH'; config: HydraVeilConfig | null } {
  const config = hydraVeilConfig(pattern);
  if (!config || !pattern) return { phase: 'OFF', config: null };
  const started = ms(pattern.started_at ?? null);
  const warning = Math.max(0, Number(pattern.state?.warning_seconds ?? 0));
  if (!Number.isFinite(started)) return { phase: 'OFF', config };
  const begin = started + warning * 1000;
  if (serverNowMs < begin) return { phase: 'OFF', config };
  const runId = Number(pattern.run_id ?? 1) || 1;
  let t = begin + 700;
  for (let index = 0; index < 400 && t <= serverNowMs + 10; index += 1) {
    if (serverNowMs >= t && serverNowMs < t + config.revealMs) return { phase: 'FLASH', config };
    t += config.revealMs + config.minGapMs + seeded(runId, index) * Math.max(0, config.maxGapMs - config.minGapMs);
  }
  return { phase: 'DARK', config };
}

export const HYDRA_LANE_LABEL: Record<number, string> = { 1: '왼쪽', 2: '가운데', 3: '오른쪽' };
