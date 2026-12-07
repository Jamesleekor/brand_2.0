// RAID_INSCRIPTION_V1_20261118 — 주문 각인 공통 규칙(학생 전투 화면 · 연습 모드 · 교사 리허설이 함께 씀)
// 서버(raid_inscription_profile / raid_inscription_make_sequence)와 같은 숫자·규칙을 쓴다.
import type { RaidInscriptionDifficulty, RaidInscriptionKeySet, RaidInscriptionPublicState } from '@/lib/rpc/raid_student_rpc';

/** 기본 키 7개(왼손 A S D F · 오른손 J K L) */
export const INSCRIPTION_BASE_KEYS = ['A', 'S', 'D', 'F', 'J', 'K', 'L'] as const;
/** 어려움 이상: 가운데 G H 추가 → 9개 */
export const INSCRIPTION_GH_KEYS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'] as const;

export function inscriptionKeys(useGh: boolean | null | undefined): string[] {
  return [...(useGh ? INSCRIPTION_GH_KEYS : INSCRIPTION_BASE_KEYS)];
}

// INSCRIPTION_LEVELS_20261203 — 난이도 7부터는 알파벳 26개 전체
export const INSCRIPTION_FULL_KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function inscriptionKeysForSet(keySet: RaidInscriptionKeySet | null | undefined): string[] {
  if (keySet === 'FULL') return [...INSCRIPTION_FULL_KEYS];
  if (keySet === 'GH') return [...INSCRIPTION_GH_KEYS];
  return [...INSCRIPTION_BASE_KEYS];
}

/** 서버 상태(key_set · use_gh)에서 키 목록. key_set이 없으면(예전 각인) use_gh로 판단 */
export function inscriptionKeysOf(source: { key_set?: RaidInscriptionKeySet | null; use_gh?: boolean | null } | null | undefined): string[] {
  if (source?.key_set) return inscriptionKeysForSet(source.key_set);
  return inscriptionKeys(source?.use_gh);
}

/** 화면에 보여 줄 키 안내(26개면 '알파벳 전체') */
export function inscriptionKeysLabel(keys: string[]): string {
  return keys.length >= 26 ? '알파벳 26자 전체' : keys.join(' ');
}

/** 서버 기본값과 같은 고정 시간(ms) */
export const INSCRIPTION_DEFAULTS = {
  missLockMs: 400,
  revealMs: 2600,
  countdownMs: 3000,
  latencySlackMs: 1500,
  minMsPerLetter: 120,
  sequencePool: 40,
  volunteerButtonDelayMs: 1000,
} as const;

/** INSCRIPTION_TIME20_20261119: 기본 제한 시간 20초(연습 모드 기준).
 *  INSCRIPTION_LEVELS_20261203: 실전 시간은 선생님이 설정에서 정한다(10~60초). 난이도는 글자 수·키 종류로만 올라간다. */
export const INSCRIPTION_TIME_LIMIT_MS = 20000;

/** INSCRIPTION_STAGES_20261207: 커스텀 난이도 글자 수 범위(서버와 같음) */
export const INSCRIPTION_MIN_LETTERS = 8;
export const INSCRIPTION_MAX_LETTERS = 80;

export interface InscriptionPreset {
  /** 'L1' ~ 'L10' (연습 기록 저장 키) */
  key: string;
  level: number;
  label: string;
  letterCount: number;
  keySet: RaidInscriptionKeySet;
  /** 연습 기본 시간(실전 시간은 선생님이 정함) */
  timeLimitMs: number;
  note: string;
}

/** INSCRIPTION_LEVELS_20261203 — 서버 raid_inscription_level_profile과 같은 난이도 1~10 표 */
export const INSCRIPTION_LEVEL_TABLE: Array<{ level: number; letterCount: number; keySet: RaidInscriptionKeySet }> = [
  { level: 1, letterCount: 8, keySet: 'BASE' },
  { level: 2, letterCount: 10, keySet: 'BASE' },
  { level: 3, letterCount: 12, keySet: 'BASE' },
  { level: 4, letterCount: 12, keySet: 'GH' },
  { level: 5, letterCount: 20, keySet: 'GH' },
  { level: 6, letterCount: 24, keySet: 'GH' },
  { level: 7, letterCount: 20, keySet: 'FULL' },
  { level: 8, letterCount: 24, keySet: 'FULL' },
  { level: 9, letterCount: 32, keySet: 'FULL' },
  { level: 10, letterCount: 40, keySet: 'FULL' },
];

export function inscriptionKeySetLabel(keySet: RaidInscriptionKeySet): string {
  if (keySet === 'FULL') return '알파벳 26개';
  if (keySet === 'GH') return '키 9개(G·H)';
  return '키 7개';
}

/** 연습 모드 난이도(시간은 기본 20초) */
export const INSCRIPTION_PRESETS: InscriptionPreset[] = INSCRIPTION_LEVEL_TABLE.map((row) => ({
  key: `L${row.level}`,
  level: row.level,
  label: `난이도 ${row.level}`,
  letterCount: row.letterCount,
  keySet: row.keySet,
  timeLimitMs: INSCRIPTION_TIME_LIMIT_MS,
  note: `${row.letterCount}글자 · ${inscriptionKeySetLabel(row.keySet)}`,
}));

export function inscriptionDifficultyLabel(difficulty: RaidInscriptionDifficulty | null | undefined, level?: number | null): string {
  if (difficulty === 'LEVEL' || (level != null && Number(level) > 0)) return `난이도 ${Number(level ?? 1)}`;
  if (difficulty === 'HARD') return '어려움';
  if (difficulty === 'NORMAL') return '보통';
  if (difficulty === 'CUSTOM') return '특수';
  return '쉬움';
}

/**
 * 연습용 문자열 하나. 서버와 같은 규칙: 같은 글자가 세 번 연속으로 나오지 않는다.
 */
export function makeInscriptionSequence(letterCount: number, keys: boolean | RaidInscriptionKeySet): string {
  // INSCRIPTION_LEVELS_20261203: 키 종류(BASE/GH/FULL)도 받는다(예전처럼 true/false도 가능).
  // INSCRIPTION_STAGES_20261207: 커스텀 난이도를 위해 최대 40 → 80글자.
  const keyList = typeof keys === 'boolean' ? inscriptionKeys(keys) : inscriptionKeysForSet(keys);
  const length = Math.max(1, Math.min(INSCRIPTION_MAX_LETTERS, Math.round(letterCount)));
  let out = '';
  for (let i = 0; i < length; i += 1) {
    let next = keyList[Math.floor(Math.random() * keyList.length)];
    while (out.length >= 2 && out[out.length - 1] === next && out[out.length - 2] === next) {
      next = keyList[Math.floor(Math.random() * keyList.length)];
    }
    out += next;
  }
  return out;
}

export function makeInscriptionPool(letterCount: number, keys: boolean | RaidInscriptionKeySet, size: number = INSCRIPTION_DEFAULTS.sequencePool): string[] {
  return Array.from({ length: Math.max(1, size) }, () => makeInscriptionSequence(letterCount, keys));
}

/**
 * 키보드 이벤트 → 글자. event.code(KeyA…)로 읽어서 한글 입력 상태·Caps Lock과 상관없이 같은 글자가 나온다.
 * 알파벳 키가 아니면 null(무시).
 */
export function inscriptionLetterFromEvent(event: KeyboardEvent): string | null {
  const code = event.code ?? '';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  return null;
}

/** 글자를 쓰는 칸(입력창·선택상자 등)에서 누른 키인지 — 그런 키는 각인 입력으로 가로채지 않는다 */
export function isTypingIntoField(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  if (!target || typeof target.tagName !== 'string') return false;
  const tag = target.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

export function parseServerMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 지금 이 화면이 전투를 멈추고 각인 화면을 띄워야 하는지(결과 화면 3초 포함) */
export function inscriptionShowsOverlay(state: RaidInscriptionPublicState | null | undefined, serverNow: number): boolean {
  if (!state) return false;
  if (state.phase === 'VOLUNTEERING' || state.phase === 'SELECTED' || state.phase === 'PLAYING') return true;
  if (state.phase === 'RESOLVED' || state.phase === 'CANCELLED') {
    const resumeAt = parseServerMs(state.resume_at);
    return resumeAt != null && serverNow < resumeAt;
  }
  return false;
}

export function formatSeconds(ms: number, digits = 1): string {
  return (Math.max(0, ms) / 1000).toFixed(digits);
}
