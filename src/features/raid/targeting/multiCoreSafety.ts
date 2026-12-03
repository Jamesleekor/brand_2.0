// MULTI_CORE_SAFE_20261203 — 다중 핵(MULTI_CORE) 안전장치: 화면 쪽 공통 규칙
// 서버(submit_raid_tap_batch / raid_advance_patterns)와 같은 규칙을 쓴다.
// 1) 시작 경고: 패턴이 시작되고 처음 warning_seconds초(기본 3초)는 준비 시간 — 이때의 타격은 무효(벌칙 없음).
//    서버는 준비 시간만큼 패턴 종료 시각을 늘려 두었으므로, 실제로 핵을 칠 수 있는 시간은 줄지 않는다.
// 2) 파괴된 핵 비활성: 이미 파괴된 핵 자리를 때려도 아무 효과가 없다(예전에는 오답 벌칙이었음).

export interface MultiCorePatternLike {
  pattern_type?: string | null;
  started_at?: string | null;
  ends_at?: string | null;
  state?: Record<string, unknown> | null;
}

function finite(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 이 패턴의 준비(경고) 시간 — 서버가 기록한 값만 믿는다(예전 패턴은 0초) */
export function multiCoreWarningSeconds(pattern: MultiCorePatternLike | null | undefined): number {
  if (String(pattern?.pattern_type ?? '').toUpperCase() !== 'MULTI_CORE') return 0;
  return Math.max(0, Math.min(10, finite(pattern?.state?.warning_seconds, 0)));
}

/**
 * 준비 시간이 몇 초 남았는지. secondsRemaining은 패턴 전체(준비 시간 포함)의 남은 시간.
 * 패턴 시작·종료 시각으로 "지금까지 지난 시간"을 구하므로 기기 시계가 조금 틀려도 안전하다.
 */
export function multiCoreWarningLeftSeconds(pattern: MultiCorePatternLike | null | undefined, secondsRemaining: number): number {
  const warning = multiCoreWarningSeconds(pattern);
  if (warning <= 0) return 0;
  const started = Date.parse(String(pattern?.started_at ?? ''));
  const ends = Date.parse(String(pattern?.ends_at ?? ''));
  if (!Number.isFinite(started) || !Number.isFinite(ends)) return 0;
  const total = Math.max(0, (ends - started) / 1000);
  const elapsed = total - Math.max(0, secondsRemaining);
  return Math.max(0, warning - elapsed);
}

/** 준비 시간을 뺀 "핵을 칠 수 있는 시간"의 남은 초 */
export function multiCoreLiveSecondsRemaining(pattern: MultiCorePatternLike | null | undefined, secondsRemaining: number): number {
  return multiCoreWarningLeftSeconds(pattern, secondsRemaining) > 0
    ? Math.max(0, secondsRemaining - multiCoreWarningLeftSeconds(pattern, secondsRemaining))
    : Math.max(0, secondsRemaining);
}

/** 서버의 raid_e3_find_target_index와 같은 규칙: 이 점을 품은 첫 번째 핵의 번호(없으면 -1) */
function coreIndexAt(cores: unknown, x: number, y: number): number {
  if (!Array.isArray(cores)) return -1;
  for (let i = 0; i < cores.length; i += 1) {
    const core = (cores[i] ?? {}) as Record<string, unknown>;
    const cx = finite(core.x, 0);
    const cy = finite(core.y, 0);
    const cw = finite(core.width, 0);
    const ch = finite(core.height, 0);
    if (x >= cx && x <= cx + cw && y >= cy && y <= cy + ch) return i;
  }
  return -1;
}

/**
 * 이 타격을 서버로 보내지 않아도 되는지(보내도 효과가 없는 타격).
 * 'STANDBY' = 준비 시간, 'DISABLED' = 이미 파괴된 핵 자리, null = 평소처럼 보낸다.
 */
export function multiCoreLocalTapBlock(
  pattern: MultiCorePatternLike | null | undefined,
  x: number,
  y: number,
  secondsRemaining: number,
): 'STANDBY' | 'DISABLED' | null {
  if (String(pattern?.pattern_type ?? '').toUpperCase() !== 'MULTI_CORE') return null;
  if (multiCoreWarningLeftSeconds(pattern, secondsRemaining) > 0) return 'STANDBY';
  const cores = pattern?.state?.cores;
  const index = coreIndexAt(cores, x, y);
  if (index >= 0 && Array.isArray(cores)) {
    const core = (cores[index] ?? {}) as Record<string, unknown>;
    if (finite(core.current_hp, 0) <= 0) return 'DISABLED';
  }
  return null;
}
