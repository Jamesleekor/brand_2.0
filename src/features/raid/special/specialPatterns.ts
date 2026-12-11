// RAID_SPECIAL_PATTERNS_20261211
// 스페셜 보스 전용 패턴 4종의 시간표·판정 계산 (학생 화면과 중계 화면이 함께 쓴다).
// 실제 피해·회복·정답 판정은 서버가 한다. 여기서는 "언제 무엇을 보여 줄지"만 계산한다.

export const RAID_SPECIAL_PATTERN_KINDS = ['WALTZ', 'TEMPT', 'DECOY', 'FEAST', 'THORN', 'FINALE'] as const;
export type RaidSpecialPatternKindName = (typeof RAID_SPECIAL_PATTERN_KINDS)[number];

export const RAID_SPECIAL_PATTERN_LABELS: Record<RaidSpecialPatternKindName, string> = {
  WALTZ: '달빛 왈츠',
  TEMPT: '유혹의 거래',
  DECOY: '환상의 장미',
  FEAST: '장미의 만찬',
  THORN: '가시 장막',
  FINALE: '장미의 종막',
};

// ── 필살기 (RAID_SPECIAL_PATTERNS_V3_20261211) ────────────────────
export function finaleTimeline(pattern: PatternTimes) {
  const started = Date.parse(pattern.started_at);
  const castMs = specialNumber(pattern.state, 'cast_seconds', 7) * 1000;
  return {
    impactMs: started + castMs,
    endsAtMs: Date.parse(pattern.ends_at),
    damage: Math.round(specialNumber(pattern.state, 'damage_display', 9999999)),
  };
}

// ── 가시 장막 (RAID_SPECIAL_PATTERNS_V2_20261211) ─────────────────
export interface ThornBud {
  id: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  max_hp: number;
}

export function readThornBuds(state: Record<string, unknown> | null | undefined): ThornBud[] {
  const raw = state?.buds;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const bud = item as Record<string, unknown>;
      return {
        id: Number(bud.id),
        x: Number(bud.x),
        y: Number(bud.y),
        radius: Number(bud.radius ?? 0.075),
        hp: Number(bud.hp ?? 0),
        max_hp: Math.max(1, Number(bud.max_hp ?? 1)),
      };
    })
    .filter((bud) => Number.isFinite(bud.id) && Number.isFinite(bud.x) && Number.isFinite(bud.y));
}

// ── 달빛 왈츠 노트 (RAID_SPECIAL_PATTERNS_V2_20261211) ─────────────
/** 화면에 흘러가는 노트 하나: 강박(누르기) 또는 약박(누르지 않기) */
export interface WaltzNote {
  key: string;
  strong: boolean;
  /** 판정선에 닿는 서버 시각(ms) */
  hitMs: number;
}

/** 지금 화면에 보일 노트들. leadMs = 노트가 나타나서 판정선에 닿기까지 걸리는 시간 */
export function waltzVisibleNotes(timeline: WaltzTimeline, nowMs: number, leadMs = 2200): WaltzNote[] {
  const notes: WaltzNote[] = [];
  for (let measure = 0; measure < timeline.beats; measure += 1) {
    for (let sub = 0; sub < 3; sub += 1) {
      const hitMs = timeline.beatStartMs + measure * timeline.measureMs + (sub * timeline.measureMs) / 3;
      if (hitMs < nowMs - 400 || hitMs > nowMs + leadMs) continue;
      notes.push({ key: `${measure}-${sub}`, strong: sub === 0, hitMs });
    }
  }
  return notes;
}

export function isRaidSpecialPatternKind(type: unknown): type is RaidSpecialPatternKindName {
  return typeof type === 'string' && (RAID_SPECIAL_PATTERN_KINDS as readonly string[]).includes(type);
}

export function specialNumber(source: Record<string, unknown> | null | undefined, key: string, fallback: number): number {
  const value = Number(source?.[key]);
  return Number.isFinite(value) ? value : fallback;
}

interface PatternTimes {
  started_at: string;
  ends_at: string;
  state: Record<string, unknown>;
}

// ── 달빛 왈츠 ────────────────────────────────────────────
export interface WaltzTimeline {
  beatStartMs: number;
  measureMs: number;
  beats: number;
  perfectMs: number;
  goodMs: number;
  /** 마지막 강박의 판정 시간이 끝나는 순간 (이때 결과를 보낸다) */
  inputEndMs: number;
  endsAtMs: number;
}

export function waltzTimeline(pattern: PatternTimes): WaltzTimeline {
  const started = Date.parse(pattern.started_at);
  const state = pattern.state ?? {};
  const measureMs = specialNumber(state, 'measure_seconds', 2) * 1000;
  const beats = Math.max(1, Math.round(specialNumber(state, 'strong_beats', 10)));
  const perfectMs = specialNumber(state, 'perfect_window', 0.15) * 1000;
  const goodMs = specialNumber(state, 'good_window', 0.3) * 1000;
  const beatStartMs = started + specialNumber(state, 'warning_seconds', 3) * 1000;
  const endsAtMs = Date.parse(pattern.ends_at);
  return {
    beatStartMs,
    measureMs,
    beats,
    perfectMs,
    goodMs,
    inputEndMs: Math.min(endsAtMs - 200, beatStartMs + (beats - 1) * measureMs + goodMs + 350),
    endsAtMs,
  };
}

export type WaltzJudgment = 'PERFECT' | 'GOOD' | 'OFFBEAT';

/** 가장 가까운 강박을 찾아 판정한다. 이미 판정한 강박을 또 누르면 엇박으로 본다. */
export function judgeWaltzTap(
  timeline: WaltzTimeline,
  serverNowMs: number,
  judgedBeats: Set<number>,
): { judgment: WaltzJudgment; beat: number | null } {
  const raw = (serverNowMs - timeline.beatStartMs) / timeline.measureMs;
  const beat = Math.round(raw);
  if (beat < 0 || beat >= timeline.beats) return { judgment: 'OFFBEAT', beat: null };
  const delta = Math.abs(serverNowMs - (timeline.beatStartMs + beat * timeline.measureMs));
  if (judgedBeats.has(beat)) return { judgment: 'OFFBEAT', beat };
  if (delta <= timeline.perfectMs) return { judgment: 'PERFECT', beat };
  if (delta <= timeline.goodMs) return { judgment: 'GOOD', beat };
  return { judgment: 'OFFBEAT', beat: null };
}

/** 지금 박자 위치: 몇 번째 마디인지, 마디 안에서 몇 % 지났는지 (0~1) */
export function waltzPosition(timeline: WaltzTimeline, serverNowMs: number) {
  const elapsed = serverNowMs - timeline.beatStartMs;
  const measure = Math.floor(elapsed / timeline.measureMs);
  const within = (elapsed - measure * timeline.measureMs) / timeline.measureMs;
  return { elapsed, measure, within };
}

// ── 유혹의 거래 ──────────────────────────────────────────
export function temptTimeline(pattern: PatternTimes) {
  const started = Date.parse(pattern.started_at);
  return {
    chooseStartMs: started + specialNumber(pattern.state, 'warning_seconds', 3) * 1000,
    endsAtMs: Date.parse(pattern.ends_at),
  };
}

// ── 환상의 장미 ──────────────────────────────────────────
export function decoyTimeline(pattern: PatternTimes) {
  const started = Date.parse(pattern.started_at);
  // RAID_SPECIAL_PATTERNS_V3_20261211: 전조(omen) 동안 학생들이 중계 화면을 보게 한 뒤 진짜를 보여 준다
  const omenMs = specialNumber(pattern.state, 'omen_seconds', 0) * 1000;
  const showMs = specialNumber(pattern.state, 'show_seconds', 1.5) * 1000;
  const shuffleMs = specialNumber(pattern.state, 'shuffle_seconds', 6) * 1000;
  return {
    startedMs: started,
    showStartMs: started + omenMs,
    showEndMs: started + omenMs + showMs,
    chooseStartMs: started + omenMs + showMs + shuffleMs,
    shuffleMs,
    endsAtMs: Date.parse(pattern.ends_at),
  };
}

/** 육각형 자리(0~5): 0번이 맨 위, 시계 방향. 화면 비율(%) 좌표 */
export function decoySlotPoint(slot: number, radiusX = 30, radiusY = 30, centerX = 50, centerY = 50) {
  const angle = (-90 + slot * 60) * (Math.PI / 180);
  return { x: centerX + Math.cos(angle) * radiusX, y: centerY + Math.sin(angle) * radiusY };
}

/**
 * 섞는 동안 분신 6명의 자리. 분신 i는 처음에 i번 자리에 있다.
 * swaps[j] = [a, b] 는 a번·b번 자리에 있는 분신 둘이 자리를 바꾼다는 뜻이다.
 * 반환: 분신마다 { from, to, t } (지금 이동 중인 자리와 진행률 0~1)
 */
export function decoyClonePositions(swaps: Array<[number, number]>, progress: number) {
  const occupant = [0, 1, 2, 3, 4, 5]; // 자리 → 분신
  const count = swaps.length;
  const clamped = Math.max(0, Math.min(1, progress));
  const done = count === 0 ? 0 : Math.min(count, Math.floor(clamped * count));
  for (let index = 0; index < done; index += 1) {
    const [a, b] = swaps[index];
    [occupant[a], occupant[b]] = [occupant[b], occupant[a]];
  }
  const result = Array.from({ length: 6 }, (_, clone) => ({ from: occupant.indexOf(clone), to: occupant.indexOf(clone), t: 1 }));
  if (done < count) {
    const [a, b] = swaps[done];
    const t = clamped * count - done;
    const cloneA = occupant[a];
    const cloneB = occupant[b];
    result[cloneA] = { from: a, to: b, t };
    result[cloneB] = { from: b, to: a, t };
  }
  return result;
}

export function readDecoySwaps(state: Record<string, unknown>): Array<[number, number]> {
  const raw = state?.swaps;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((pair) => (Array.isArray(pair) ? [Number(pair[0]), Number(pair[1])] : null))
    .filter((pair): pair is [number, number] => !!pair && pair.every((value) => Number.isInteger(value) && value >= 0 && value <= 5));
}

/** 스페셜 보스 마지막 경고 음성(S15)을 낼 남은 시간(ms): 제한 시간의 5%, 최소 8초 */
export function raidSpecialTimeWarningMs(limitSeconds: number) {
  return Math.max(8, Math.round(limitSeconds * 0.05)) * 1000;
}
