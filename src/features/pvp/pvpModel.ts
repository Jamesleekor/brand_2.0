// PVP_LEAGUE_V1_20261227 — PVP 화면들이 함께 쓰는 계산
import type { PvpBout, PvpBoutResult, PvpGuild, PvpMatchup, PvpSlot, PvpTeacherState, PvpUnitStat, PvpDay, PvpState } from '@/lib/rpc/pvp_rpc';

const BOUT_NAMES: Record<number, string[]> = { 1: ['대장'], 2: ['선봉', '대장'], 3: ['선봉', '중견', '대장'], 4: ['선봉', '차봉', '중견', '대장'] };
export const boutNames = (n: number) => BOUT_NAMES[n] ?? ['선봉', '차봉', '중견', '부장', '대장'];
export const num = (v: number) => Math.round(v).toLocaleString('ko-KR');

export function dueText(due: string | null): string {
  if (!due) return '마감 시각 없음';
  const d = new Date(due);
  const min = d.getMinutes() ? ` ${d.getMinutes()}분` : '';
  return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]}) ${d.getHours() < 12 ? '오전' : '오후'} ${d.getHours() % 12 || 12}시${min}`;
}

/** [a가 이긴 판, b가 이긴 판] */
export function scoreOf(m: PvpMatchup): [number, number] {
  const v: [number, number] = [0, 0];
  m.list.forEach((b) => { if (b.status === 'DONE' && b.win !== null) v[b.win] += 1; });
  return v;
}
/** 남은 경기를 모두 중계하는 데 걸리는 시간(분). 한 경기 평균 100초(고유 모션 포함), 부전승 10초 */
export const leftMinutes = (list: PvpBout[]) => Math.max(1, Math.round(list.reduce((a, b) => a + (b.forfeit ? 10 : 100), 0) / 60));
export const isDone = (m: PvpMatchup) => m.list.length > 0 && m.list.every((b) => b.status === 'DONE');

export interface Standing { guild: PvpGuild; win: number; draw: number; lose: number; points: number; diff: number; rank: number }
/** 이기면 3점, 비기면 1점. 승점이 같으면 (이긴 판 - 진 판)으로 가른다. 그래도 같으면 공동 순위 */
export function standingsOf(guilds: PvpGuild[], matchups: PvpMatchup[]): Standing[] {
  const map = new Map(guilds.map((g) => [g.id, { guild: g, win: 0, draw: 0, lose: 0, points: 0, diff: 0, rank: 0 }]));
  matchups.filter(isDone).forEach((m) => {
    const v = scoreOf(m);
    ([[m.a, 0], [m.b, 1]] as const).forEach(([id, t]) => {
      const s = map.get(id);
      if (!s) return;
      const d = v[t] - v[1 - t];
      s.diff += d;
      if (d > 0) { s.win += 1; s.points += 3; } else if (d === 0) { s.draw += 1; s.points += 1; } else s.lose += 1;
    });
  });
  const out = [...map.values()].sort((x, y) => y.points - x.points || y.diff - x.diff || x.guild.id - y.guild.id);
  out.forEach((s, i) => { const p = out[i - 1]; s.rank = p && p.points === s.points && p.diff === s.diff ? p.rank : i + 1; });
  return out;
}

/** 모든 길드가 한 번씩 만나는 대진을 정한 날 수로 고르게 나눈다(남는 대진은 앞날부터). 길드가 다섯이면 같은 길드가 잇달아 나오지 않는다 */
export function leaguePairs(ids: number[], days: number): [number, number][][] {
  const n = ids.length;
  // 이 순서는 앞뒤로 이어진 두 대진에 같은 길드가 없다
  if (n === 5) return shareDays([[0, 1], [2, 3], [4, 0], [1, 2], [3, 4], [0, 2], [1, 3], [4, 2], [3, 0], [1, 4]].map(([a, b]) => [ids[a], ids[b]] as [number, number]), days);
  const all: [number, number][] = [];
  const seat = n % 2 ? [...ids, -1] : [...ids];
  for (let r = 0; r < seat.length - 1; r += 1) {
    for (let i = 0; i < seat.length / 2; i += 1) { const a = seat[i]; const b = seat[seat.length - 1 - i]; if (a >= 0 && b >= 0) all.push([a, b]); }
    seat.splice(1, 0, seat.pop() as number);
  }
  return shareDays(all, days);
}
function shareDays(all: [number, number][], days: number): [number, number][][] {
  const small = Math.floor(all.length / days); const extra = all.length % days; let at = 0;
  return Array.from({ length: days }, (_, i) => { const from = at; at += small + (i < extra ? 1 : 0); return all.slice(from, at); }).filter((d) => d.length > 0);
}

// ── 전투 계산기 ── public/pvp/sim.js 하나를 중계 화면과 함께 쓴다(계산이 서로 달라지지 않게)
export interface PvpEngine {
  simulate: (seed: number, teams: [number, number][][]) => {
    win: 0 | 1; end: number; judge: boolean; alive: [number, number]; pc: [number, number];
    units: { id: number; team: 0 | 1 }[]; stats: PvpUnitStat[]; log: { ty: string; u?: number }[];
  };
  /** r: 0 메인 딜러, 1 서브 딜러, 2 버퍼, 3 디버퍼, 4 수호자 */
  CH: Record<string, { pw: number; cr: number; r: number; pe: PvpElement }>;
  prep: (team: [number, number][]) => {
    sum: number;
    u: { id: number; s: number; r: number; pw: number; cr: number; mx: number; c: { r: number; pe: PvpElement } }[];
    sk: { t: string; i: number; v: number; q?: string; w: Float64Array | null }[];
  };
  /** 기록 배열을 넘기면 편린별 통계까지 센다. kk: 경기 체급 배율 */
  battle: (a: ReturnType<PvpEngine['prep']>, b: ReturnType<PvpEngine['prep']>, seed: number, log?: unknown[]) => { win: 0 | 1; t: number; kk: number; stats: PvpUnitStat[] };
  winrate: (teams: [number, number][][], n: number, seed: number) => { win: number; time: number; judge: number };
}
export type PvpElement = 'EARTH' | 'WATER' | 'FIRE' | 'WIND' | 'LIGHT' | 'DARK';
let engine: Promise<PvpEngine> | null = null;
export const pvpBase = `${import.meta.env.BASE_URL}pvp/`;
const loadScript = (src: string) => new Promise<void>((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = () => ok(); s.onerror = () => { s.remove(); no(new Error('전투 계산기를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); };
  document.head.appendChild(s);
});
export function loadEngine(): Promise<PvpEngine> {
  engine ??= (async () => {
    await loadScript(`${pvpBase}data.js?v=1`);
    await loadScript(`${pvpBase}sim.js?v=2`);
    return (window as unknown as { PVP: PvpEngine }).PVP;
  })().catch((e) => { engine = null; throw e; });
  return engine;
}
export const teamOf = (slots: PvpSlot[]) => slots.map((s) => [s.character_id, s.slot] as [number, number]);

/** 아직 계산하지 않은 경기를 서버가 정한 난수(seed)와 편성으로 계산한다 */
export async function computeResults(state: PvpTeacherState): Promise<{ id: number; win: 0 | 1; result: PvpBoutResult }[]> {
  const todo = state.matchups.flatMap((m) => m.list).filter((b): b is PvpBout & { seed: number } => !b.ready && !b.forfeit && b.seed !== null && Boolean(b.a && b.b));
  if (todo.length === 0) return [];
  const e = await loadEngine();
  return todo.map((b) => {
    const r = e.simulate(b.seed, [teamOf(b.a!.slots), teamOf(b.b!.slots)]);
    const dead = new Set(r.log.filter((x) => x.ty === 'ko').map((x) => x.u));
    const round = (s: PvpUnitStat): PvpUnitStat => ({ dmg: Math.round(s.dmg), sup: Math.round(s.sup), take: Math.round(s.take), block: Math.round(s.block), heal: Math.round(s.heal), ko: s.ko });
    return { id: b.id, win: r.win, result: { end: Math.round(r.end * 10) / 10, judge: r.judge, alive: r.alive, pc: r.pc, units: r.units.map((u, i) => ({ id: u.id, team: u.team, dead: dead.has(i) })), stats: r.stats.map(round) } };
  });
}

// ── 편성 종합 정보 ── 전투 계산기가 쓰는 값을 그대로 읽어 정리한다
/** 이 속성이 강한 상대 (지 → 수 → 화 → 풍 → 지, 성 ↔ 암) */
export const BEATS: Record<PvpElement, PvpElement> = { EARTH: 'WATER', WATER: 'FIRE', FIRE: 'WIND', WIND: 'EARTH', LIGHT: 'DARK', DARK: 'LIGHT' };
export const LOSES: Partial<Record<PvpElement, PvpElement>> = { WATER: 'EARTH', FIRE: 'WATER', WIND: 'FIRE', EARTH: 'WIND' };
export interface SquadSummary {
  power: number;
  /** 편린 한 명의 평균 체력. 100이 기준 */
  hp: number;
  crit: number;
  /** 메인 딜러, 서브 딜러, 버퍼, 디버퍼, 수호자 */
  roles: number[];
  elements: [PvpElement, number][];
  frontGuard: number[];
  buffer: boolean; debuffer: boolean;
  /** 같은 이름의 강화가 겹치는 편린 두 명 */
  overlaps: [number, number][];
  /** 지금 자리에서는 강화를 받는 동료가 없는 편린 */
  idle: number[];
  /** 전투 내내 이어지는 강화를 가장 크게 받는 편린 */
  boost: { id: number; pct: number } | null;
}
export function summarize(engine: PvpEngine, slots: PvpSlot[]): SquadSummary {
  const p = engine.prep(teamOf(slots));
  const roles = [0, 0, 0, 0, 0];
  p.u.forEach((x) => { roles[x.c.r] += 1; });
  const count = new Map<PvpElement, number>();
  p.u.forEach((x) => count.set(x.c.pe, (count.get(x.c.pe) ?? 0) + 1));
  const deal = roles[0] + roles[1] > 0;
  const overlaps: [number, number][] = [];
  p.sk.forEach((a, i) => p.sk.slice(i + 1).forEach((b) => {
    if (!a.q || a.q !== b.q || a.t !== b.t || a.i === b.i) return;
    if (a.w && b.w && !Array.from(a.w).some((v, j) => v !== 0 && b.w![j] !== 0)) return;   // 받는 동료가 다르면 겹치지 않는다
    const pair: [number, number] = [p.u[a.i].id, p.u[b.i].id];
    if (!overlaps.some((o) => o.includes(pair[0]) && o.includes(pair[1]))) overlaps.push(pair);
  }));
  const always = p.sk.filter((k) => (k.t === 'st' || k.t === 'dm') && k.w && k.v > 0);
  const idle = [...new Set(always.filter((k) => Array.from(k.w!).every((v) => v === 0)).map((k) => p.u[k.i].id))];
  const best = new Map<string, number[]>();
  always.forEach((k) => {
    const key = `${k.t}${k.q ?? k.i}`; const row = best.get(key) ?? p.u.map(() => 0);
    k.w!.forEach((v, j) => { if (v > row[j]) row[j] = v; });
    best.set(key, row);
  });
  const gain = p.u.map((_, j) => [...best.values()].reduce((m, row) => m * (1 + row[j]), 1) - 1);
  const top = gain.reduce((k, v, i) => (v > gain[k] ? i : k), 0);
  const n = Math.max(1, p.u.length);
  return {
    power: p.sum, hp: p.u.reduce((a, x) => a + x.mx, 0) / n / 1000, crit: p.u.reduce((a, x) => a + x.cr, 0) / n * 100,
    roles, elements: [...count.entries()].sort((a, b) => b[1] - a[1]),
    frontGuard: p.u.filter((x) => x.c.r === 4 && x.r === 0).map((x) => x.id),
    buffer: deal && roles[2] > 0, debuffer: deal && roles[3] > 0, overlaps, idle,
    boost: p.u.length && gain[top] > 0.005 ? { id: p.u[top].id, pct: gain[top] * 100 } : null,
  };
}

/** 하루 대진을 라운드로 나눈다. 한 라운드에서는 길드마다 한 번만 싸우고, 대진 순서는 그대로 둔다 */
export function splitRounds(pairs: [number, number][]): [number, number][][] {
  const out: [number, number][][] = [];
  pairs.forEach((p) => { const last = out[out.length - 1]; if (last && !last.some((q) => q.includes(p[0]) || q.includes(p[1]))) last.push(p); else out.push([p]); });
  return out;
}
export const dayGroup = (d: PvpDay) => d.grp ?? d.day_no;
/** 같은 하루에 이어지는 다음 라운드. 지금 라운드를 마치면 서버가 바로 연다 */
export const nextRound = (days: PvpDay[], day: PvpDay) => days.find((d) => d.day_no > day.day_no && d.phase === 'WAIT' && dayGroup(d) === dayGroup(day)) ?? null;

/** 두 번 이상 출전하려면 필요한 편린 수. 서버의 _pvp_default_order, _pvp_order_ok 와 같다 */
export const MULTI_MIN = 6;
/** 이 대결에서 이 학생이 나가는 횟수(순서를 아직 내지 않았으면 기본 순서 기준) */
export const timesIn = (state: PvpState, m: PvpMatchup, studentId: number) =>
  ((m.a === state.me?.guild_id ? m.order_a : m.order_b) ?? state.defaults?.[String(m.id)] ?? []).filter((o) => o.student_id === studentId).length;

export interface SquadUse {
  /** 한 상대와 붙을 때 나가는 횟수 */ times: number;
  /** 편린 하나를 오늘 쓸 수 있는 횟수 */ limit: number;
  /** 다른 스쿼드에서 이미 쓴 횟수 */ used: Map<number, number>;
  /** 다 써 버린 편린 */ full: Set<number>;
  /** 모자라서 다 쓴 편린으로 채워도 되는 자리 수 */ refill: number;
  /** 낼 수 없는 까닭. 5명을 채웠을 때만 본다 */ problem: string | null;
}
/** 편린 사용 규칙. 서버의 _pvp_squad_problem 과 같다. others: 이번에 함께 나갈 내 다른 스쿼드들 */
export function squadUse(state: PvpState, dayId: number, no: number, ids: number[], others: number[][]): SquadUse {
  const me = state.me!.id; const day = state.days.find((d) => d.id === dayId)!;
  const mineIn = (m: PvpMatchup) => m.a === state.me!.guild_id || m.b === state.me!.guild_id;
  const times = Math.max(0, ...state.matchups.filter((m) => m.day_id === dayId && mineIn(m)).map((m) => timesIn(state, m, me)));
  const before = state.days.filter((d) => d.id !== dayId && dayGroup(d) === dayGroup(day) && (d.phase === 'LOCKED' || d.phase === 'DONE')).map((d) => d.id);
  const past = state.matchups.filter((m) => before.includes(m.day_id) && mineIn(m)).map((m) => m.list.flatMap((b) => { const f = [b.a, b.b].find((x) => x?.student_id === me); return f ? [{ ids: f.slots.map((s) => s.character_id), fought: !b.forfeit }] : []; }));
  const limit = Math.max(1, times, no, ...past.map((l) => l.length));
  const sets = [...past.flat().filter((x) => x.fought).map((x) => x.ids), ...others].filter((x) => x.length > 0);
  const used = new Map<number, number>();
  sets.flat().forEach((id) => used.set(id, (used.get(id) ?? 0) + 1));
  const full = new Set([...used].filter(([, n]) => n >= limit).map(([id]) => id));
  const owned = state.owned ?? []; const left = owned.filter((id) => !full.has(id)).length;
  const refill = Math.max(0, 5 - left); const bad = ids.filter((id) => full.has(id)).length;
  const same = sets.some((x) => x.length === ids.length && x.every((id) => ids.includes(id)));
  const problem = ids.length !== 5 ? null
    : bad > refill ? (refill ? `아직 더 쓸 수 있는 편린 ${left}명을 모두 넣어야 남은 자리를 채울 수 있어요.` : '오늘 이미 다 쓴 편린이 들어 있어요. 바꿔 주세요.')
      : same && owned.length > 5 && !(left === 5 && bad === 0) ? '오늘 이미 쓴 스쿼드와 똑같은 5명이에요. 한 명 이상 바꿔 주세요.' : null;
  return { times, limit, used, full, refill, problem };
}
