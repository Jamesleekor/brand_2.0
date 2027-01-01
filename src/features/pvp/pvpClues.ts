// PVP_ANALYSIS_V1_20270102 — 전력 분석: 예측하는 동안 보여 주는 단서와, 예측을 마감한 뒤 공개하는 승률 단계
// 서버에는 아무것도 저장하지 않는다. 중계와 같은 전투 계산기(public/pvp/sim.js)로 이 브라우저에서 계산한다
import { useEffect, useMemo, useState } from 'react';
import type { PvpBout, PvpSlot } from '@/lib/rpc/pvp_rpc';
import { BEATS, loadEngine, LOSES, teamOf, type PvpElement, type PvpEngine } from './pvpModel';

/** 승률이 높은 쪽부터 7단계. 상대편 단계는 언제나 (6 - 내 단계)다 */
export const TIERS = ['압도적으로 높음', '매우 높음', '높음', '접전 예상', '낮음', '매우 낮음', '기적이 필요함'] as const;
/** 80% 초과 · 70% 초과 · 55% 초과 · 45% 초과 · 30% 초과 · 20% 초과 · 그 이하 */
export const tierOf = (p: number): number => { const i = [0.8, 0.7, 0.55, 0.45, 0.3, 0.2].findIndex((x) => p > x); return i < 0 ? 6 : i; };
/** 이긴 쪽의 단계가 이보다 낮으면(30% 이하) 이변 */
export const UPSET = 5;

export interface Clues {
  power: number;
  /** 딜러, 버퍼, 디버퍼, 수호자 */
  roles: [number, number, number, number];
  /** 상대에게 피해를 가장 많이 줄 편린과 그 세기(1~5) */
  ace: { id: number; level: number };
  /** 동료를 강하게 해서 늘어난 피해(%)와 강화를 가장 많이 받는 편린(모두 비슷하게 받으면 null) */
  boost: number; boosted: { id: number; pct: number } | null;
  /** 디버퍼가 상대 공격을 줄이는 정도(%), 상대가 더 받는 피해(%) */
  cut: number; expose: number; debuffers: number[];
  /** 수호자가 막는 양. 1 = 보통 편린 한 명이 버티는 피해 */
  tank: number; guards: number[];
}

/** 모두가 같은 기준으로 재도록 정해 둔 연습 상대 8팀(약한 팀부터 강한 팀까지) */
const PANEL: [number, number][][] = [
  [[95, 1], [1, 2], [87, 4], [91, 5], [90, 8]], [[13, 2], [99, 3], [29, 4], [50, 5], [100, 6]], [[87, 2], [99, 4], [68, 5], [58, 6], [100, 8]], [[20, 1], [78, 2], [22, 5], [88, 6], [48, 8]],
  [[96, 2], [14, 3], [88, 4], [78, 5], [22, 8]], [[78, 2], [47, 4], [88, 5], [53, 6], [22, 8]], [[73, 1], [49, 3], [67, 4], [22, 6], [88, 9]], [[53, 2], [78, 4], [22, 5], [63, 6], [88, 8]],
];
const ROUNDS = 4;
const ACE_STEP = 1000;   // 초당 피해 1,000마다 한 칸

export function analyze(engine: PvpEngine, slots: PvpSlot[]): Clues {
  const me = engine.prep(teamOf(slots)); const n = me.u.length;
  const dps = me.u.map(() => 0);
  let sup = 0; let cut = 0; let vul = 0; let tank = 0; let count = 0;
  PANEL.forEach((t) => {
    const foe = engine.prep(t);
    for (let s = 0; s < ROUNDS; s += 1) {
      const r = engine.battle(me, foe, 300 + s, []);
      const mine = r.stats.slice(0, n);
      const dealt = Math.max(1, mine.reduce((a, x) => a + x.dmg, 0));
      const aimed = Math.max(1, mine.reduce((a, x) => a + x.take + x.block, 0));
      mine.forEach((x, i) => {
        const role = me.u[i].c.r;
        if (role === 3) { vul += x.sup / dealt; cut += x.block / aimed; } else sup += x.sup / dealt;
        if (role === 4) tank += ((x.take + x.block + x.heal) * r.kk) / 1e5;
        dps[i] += x.dmg / Math.max(5, r.t);
      });
      count += 1;
    }
  });
  const more = (x: number) => { const v = Math.min(0.9, x / count); return (v / (1 - v)) * 100; };   // 전체 피해 가운데 몫 → 늘어난 비율
  // 전투 내내 이어지는 강화를 누가 가장 많이 받는지(편성 종합 정보와 같은 방법)
  const best = new Map<string, number[]>();
  me.sk.filter((k) => k.t === 'st' && k.w && k.v > 0).forEach((k) => {
    const key = `${k.q ?? k.i}`; const row = best.get(key) ?? me.u.map(() => 0);
    k.w!.forEach((v, j) => { if (v > row[j]) row[j] = v; });
    best.set(key, row);
  });
  const gain = me.u.map((_, j) => [...best.values()].reduce((m, row) => m * (1 + row[j]), 1) - 1);
  const top = gain.reduce((k, v, i) => (v > gain[k] ? i : k), 0);
  const ace = dps.reduce((k, v, i) => (v > dps[k] ? i : k), 0);
  const ids = (role: number) => me.u.filter((x) => x.c.r === role).map((x) => x.id);
  return {
    power: me.sum,
    roles: [ids(0).length + ids(1).length, ids(2).length, ids(3).length, ids(4).length],
    ace: { id: me.u[ace].id, level: Math.max(1, Math.min(5, Math.round(dps[ace] / count / ACE_STEP))) },
    boost: more(sup), boosted: gain[top] - Math.min(...gain) > 0.03 ? { id: me.u[top].id, pct: gain[top] * 100 } : null,
    cut: (cut / count) * 100, expose: more(vul), debuffers: ids(3),
    tank: tank / count, guards: ids(4),
  };
}

/** 전투가 시작될 때 처음 때리는 상대에게 유리한 편린과 불리한 편린 */
export function matchElements(engine: PvpEngine, mine: PvpSlot[], foe: PvpSlot[]): { good: number[]; bad: number[] } {
  const a = engine.prep(teamOf(mine)); const b = engine.prep(teamOf(foe));
  const good: number[] = []; const bad: number[] = [];
  const col = (s: number) => (s - 1) % 3;
  a.u.forEach((x) => {
    // 전투 계산기와 같은 순서: 앞줄부터 → 가까운 줄 → 체력이 적은 쪽
    const t = [...b.u].sort((p, q) => p.r - q.r || Math.abs(col(p.s) - col(x.s)) - Math.abs(col(q.s) - col(x.s)) || p.mx - q.mx)[0];
    if (!t) return;
    const e: PvpElement = x.c.pe; const f: PvpElement = t.c.pe;
    if (BEATS[e] === f) good.push(x.id); else if (LOSES[e] === f) bad.push(x.id);
  });
  return { good, bad };
}

const keyOf = (slots: PvpSlot[]) => [...slots].sort((x, y) => x.slot - y.slot).map((s) => `${s.slot}:${s.character_id}`).join();
const clueCache = new Map<string, Clues>();
const oddsCache = new Map<string, number>();
const pause = () => new Promise<void>((ok) => { window.setTimeout(ok, 30); });   // 화면이 멈추지 않게 한 팀씩 나누어 계산한다

export function useEngine(): PvpEngine | null {
  const [engine, setEngine] = useState<PvpEngine | null>(null);
  useEffect(() => {
    let off = false; let timer = 0;
    const load = () => { loadEngine().then((e) => { if (!off) setEngine(e); }).catch(() => { if (!off) timer = window.setTimeout(load, 5000); }); };
    load();
    return () => { off = true; window.clearTimeout(timer); };
  }, []);
  return engine;
}

/** 편성마다 단서를 계산한다. 아직 계산하지 못한 편성은 null 을 돌려준다 */
export function useClues(engine: PvpEngine | null, squads: (PvpSlot[] | null | undefined)[]): (slots: PvpSlot[] | null | undefined) => Clues | null {
  const [, redraw] = useState(0);
  const list = squads.filter((s): s is PvpSlot[] => Boolean(s?.length));
  const key = list.map(keyOf).join('|');
  useEffect(() => {
    if (!engine) return undefined;
    let off = false;
    void (async () => {
      for (const s of list) {
        const k = keyOf(s);
        if (clueCache.has(k)) continue;
        await pause();
        if (off) return;
        try { clueCache.set(k, analyze(engine, s)); } catch { continue; }   // 계산하지 못하면 그 편성의 분석만 비워 둔다
        redraw((n) => n + 1);
      }
    })();
    return () => { off = true; };
  }, [engine, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (slots) => (slots?.length ? clueCache.get(keyOf(slots)) ?? null : null);
}

/** 짝수 판이면 딱 20%, 80% 같은 경계값이 나올 수 있어 홀수로 돌린다 */
const GAMES = 1001;
const oddsKey = (b: PvpBout) => `${keyOf(b.a!.slots)}|${keyOf(b.b!.slots)}`;
/** 두 편성을 1,001번 붙여 본 a 쪽의 승률. 실제 경기와 다른 난수를 쓰므로 승패를 알려 주지 않는다. 중계 창에서만 쓴다 */
export function useOdds(engine: PvpEngine | null, bouts: PvpBout[], run: boolean): (b: PvpBout) => number | null {
  const [, redraw] = useState(0);
  const list = useMemo(() => bouts.filter((b) => !b.forfeit && b.a?.slots.length && b.b?.slots.length), [bouts]);
  const key = list.map(oddsKey).join('/');
  useEffect(() => {
    if (!engine || !run) return undefined;
    let off = false;
    void (async () => {
      for (const b of list) {
        const k = oddsKey(b);
        if (oddsCache.has(k)) continue;
        await pause();
        if (off) return;
        try { oddsCache.set(k, engine.winrate([teamOf(b.a!.slots), teamOf(b.b!.slots)], GAMES, 20270102).win); } catch { continue; }
        redraw((n) => n + 1);
      }
    })();
    return () => { off = true; };
  }, [engine, run, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (b) => (!b.forfeit && b.a?.slots.length && b.b?.slots.length ? oddsCache.get(oddsKey(b)) ?? null : null);
}
