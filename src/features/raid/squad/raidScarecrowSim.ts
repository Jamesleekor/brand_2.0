// RAID_SCARECROW_V1_20261218 — 허수아비 시뮬레이터 계산
// 레이드 엔진(raid_passive_v1_batch + submit_raid_tap_batch)과 같은 식을 1초 단위 '평균값'으로 계산한다.
//  · 치명타는 운에 따라 달라지지 않도록 기대값(확률 × 배율)으로 계산
//  · 허수아비는 그로기·광폭화·약점 부위가 없다
//  · 공명 방벽은 9초마다 3.5%씩 줄어든다고 가정(매혹 중에는 절반) — 루시페라 날개·라피네아 해방 확인용
//  · RAID_MORGANA_BARAKAS_20261225: 바라카스 발검·종언의 선고는 체력 50% 아래부터 계산, 모르가나 앙코르는 그로기가 없어 켜지지 않음
import type { RaidScarecrowProfile } from '@/lib/rpc/raid_scarecrow_rpc';

export interface ScarecrowInput {
  profile: RaidScarecrowProfile;
  critBp: number;
  critMultiplier: number;
  /** 탭 1회 기본 피해 계수(전체 공명력 × 0.02 × coef_scale) */
  coef: number;
  hp: number;
  tapsPerSec: number;
  /** 반 전체 효과 값 (D1, D2:FIRE, CHARM ...) — 내 것 + (켜면) 반 친구들 중 가장 센 값 */
  classValues: Record<string, number>;
  maxSec?: number;
}

export interface ScarecrowEvent { t: number; label: string }

export interface ScarecrowResult {
  killed: boolean;
  /** 쓰러뜨린 시간(초, 소수) — 못 쓰러뜨렸으면 maxSec */
  time: number;
  /** 초마다 넣은 피해 */
  series: number[];
  left: number;
  avgDps: number;
  peakDps: number;
  first60: number;
  events: ScarecrowEvent[];
}

const BARRIER_STEP = 0.035;
const BOSS_ATTACK_SEC = 9;

export function simulateScarecrow(input: ScarecrowInput): ScarecrowResult {
  const pv = input.profile;
  const cv = input.classValues;
  const F = Math.max(1, Number(pv.F) || 1);
  const base = F * input.coef;
  const maxSec = input.maxSec ?? 600;
  const taps = Math.max(1, input.tapsPerSec);
  const series: number[] = [];
  const events: ScarecrowEvent[] = [];
  const seen = new Set<string>();
  const mark = (key: string, t: number, label: string) => { if (!seen.has(key)) { seen.add(key); events.push({ t, label }); } };

  // RAID_PASSIVE_V2_20261226 — 디버퍼는 나의 스쿼드에만. 서버가 아직 own 을 보내지 않으면 예전처럼 반 전체 값을 쓴다
  const own = pv.own ?? cv;
  const reunion = pv.reunion === true;
  let drawn6 = false;
  let onceLeft = pv.once ?? 0;
  let left = input.hp;
  let barrier = 1;
  let wingsUsed = false;
  let drawn = false; // RAID_MORGANA_BARAKAS_20261225 — 바라카스가 검을 뽑았는지(한 번 뽑으면 끝까지)
  let tapNo = 0;
  let petals = 0;
  let t = 0;
  let killTime = maxSec;
  let first60 = 0;

  while (t < maxSec) {
    const hpRatio = left / input.hp;
    const charm = (cv.CHARM ?? 0) > 0 && t >= 30 && t % 30 < 10;
    let add = Number(pv.static_add) || 0;
    if (hpRatio <= 0.3 && pv.low_hp > 0) { add += pv.low_hp; mark('low', t, '마무리 일격 (체력 30% 아래)'); }
    if (t < 30) add += (pv.front30 || 0) + (pv.early30 || 0);
    // RAID_PASSIVE_GROW_20261222 — 선봉의 기세·차오르는 노래(60초 동안 차오름) + 초고가 시그니처(성장형)
    add += (pv.ramp60 || 0) * Math.min(1, t / 60);
    let critExtra = 0;
    for (const g of pv.grow ?? []) {
      const amt = Number(g.amt) || 0;
      const step = Math.max(1, Number(g.step) || 1);
      const steps = Math.max(1, Number(g.steps) || 1);
      let k = 0;
      if (g.mode === 'TIME_STEP') k = Math.min(1, Math.floor(t / step) / steps);
      else if (g.mode === 'BARRIER_LOSS') k = Math.min(1, Math.floor(Math.max(0, 1 - barrier) * 10 + 1e-6) / steps);
      else if (g.mode === 'COMPOUND') k = Math.min(Number(g.cap ?? 1), Math.pow(1 + (Number(g.rate) || 0), Math.floor(t / step)) - 1);
      else if (g.mode === 'BOSS_HP') k = Math.min(1, Math.floor(Math.max(0, 1 - hpRatio) * 10 + 1e-6) / steps);
      else if (g.mode === 'DELAY') k = t >= (Number(g.at) || 90) ? 1 : 0;
      add += amt * k;
      if (g.crit_bp != null && Math.floor(t / step) >= steps) critExtra += Number(g.crit_bp) || 0;
    }
    if (critExtra > 0) mark('transform', t, '마르셀라 변신 완료');
    if (t >= 24 && t % 24 < 8) add += pv.drum || 0;
    // RAID_PASSIVE_V2_20261226 — 새 패시브
    const atk = Math.floor(t / BOSS_ATTACK_SEC);
    if (t >= 24) for (const d of pv.drum_ex ?? []) if (t % 24 < d.len) add += Number(d.amt) || 0;
    for (const d of pv.door ?? []) add += Number(d.rows[Math.floor(t / Math.max(1, d.step)) % 3]) || 0;
    add += t < 20 ? pv.note0 ?? 0 : pv.note1 ?? 0;
    if (t >= 20 && (pv.note1 ?? 0) > 0) mark('note', t, '엘레노아 첫 음');
    add += ((pv.steal ?? 0) + (pv.judge ?? 0)) * Math.min(10, atk);
    if (atk > 0 && t % BOSS_ATTACK_SEC < 3) add += pv.win ?? 0;
    if (barrier <= (reunion ? 0.6 : 0.5) && pv.rafinea > 0) { add += pv.rafinea; mark('raf', t, '라피네아 해방'); }
    if (barrier < 0.6 && pv.lucifera > 0) { add += pv.lucifera; mark('wing', t, '루시페라 날개'); }
    for (const [el, power] of Object.entries(pv.elem ?? {})) add += Number(power) * (own[`D2:${el}`] ?? 0);
    let vuln = 0;
    if (t >= 20 && t % 20 < 6) vuln += own.D1 ?? 0;
    vuln += (pv.vstk ?? 0) * Math.min(8, Math.floor(tapNo / 60)); // 네리아
    vuln = Math.min(0.3, vuln);
    const charmVuln = charm ? (cv.CHARM ?? 0.2) : 0;
    if (charm) mark('charm', t, '보스 매혹');
    // RAID_MORGANA_BARAKAS_20261225 — 반에 바라카스가 있으면 체력이 처음 50% 아래로 내려간 순간 검을 뽑는다
    if (!drawn && hpRatio < 0.5 && (cv.VERDICT ?? 0) > 0) drawn = true;
    let verdictVuln = 0;
    if (reunion && hpRatio < 0.6) drawn6 = true; // 종언의 재회: 바라카스가 60%부터 검을 뽑음
    if (drawn || drawn6) { add += pv.draw || 0; if (!drawn) mark('reunion', t, '종언의 재회 · 발검'); }
    if (drawn) {
      verdictVuln = (cv.VERDICT ?? 0) + (pv.verdict_owner || 0);
      mark('draw', t, '바라카스 발검 · 종언의 선고');
    }

    let dealt = 0;
    const tapStart = tapNo;
    let critP = 0;
    for (let i = 0; i < taps; i += 1) {
      tapNo += 1;
      const stacks = Math.min(10, Math.floor(tapNo / 60));
      const mult = (F + add + stacks * (pv.stack || 0) + Math.min(1000, petals) * (pv.petal || 0)) / F * (1 + vuln + charmVuln + verdictVuln);
      const bloomed = Boolean(pv.bloom) && petals >= 1000;
      const p = bloomed ? 1 : pityRate(Math.min(1, (input.critBp + (pv.crit_bp || 0) + critExtra) / 10000), (pv.pity_bp ?? 0) / 10000);
      critP = p;
      const critFactor = (1 - p) + p * input.critMultiplier * (1 + (pv.crit_dmg || 0));
      dealt += base * mult * critFactor * (1 + (pv.combo || 0) / Math.max(1, Number(pv.combo_every) || 25));
      if (pv.bloom && petals < 1000) {
        petals = Math.min(1000, petals + 2 + 3 * p);
        if (petals >= 1000) mark('bloom', t, '엘리제아 만개');
      }
    }
    // RAID_PASSIVE_V2_20261226 — 횟수마다 터지는 스킬(알렉·해루), 체력 30%에서 한 번(백설 릴리스)
    const vulnAll = 1 + vuln + charmVuln + verdictVuln;
    for (const b of pv.bursts ?? []) {
      const n = Math.floor(tapNo / b.every) - Math.floor(tapStart / b.every);
      if (n > 0) { dealt += n * b.amt * vulnAll; mark(b.key, t, b.key === 'PEARL_THROW' ? '해루 진주 던지기' : '알렉 파괴의 일격'); }
    }
    if (onceLeft > 0 && hpRatio <= 0.3) { dealt += onceLeft * vulnAll; onceLeft = 0; mark('once', t, '릴리스 단 한 번의 일격'); }
    if (t % BOSS_ATTACK_SEC === BOSS_ATTACK_SEC - 1) {
      dealt += (pv.thorns || 0) + (pv.ember || 0) + (pv.flow ?? 0) * Math.min(10, BOSS_ATTACK_SEC * taps * critP);
      barrier = Math.max(0, barrier - BARRIER_STEP * (charm ? 0.5 : 1));
      if (barrier < 0.6 && !wingsUsed && (cv.WINGS ?? 0) > 0) { wingsUsed = true; barrier = Math.min(1, barrier + 0.05); }
    }

    if (dealt >= left) {
      killTime = t + left / Math.max(1, dealt);
      if (t < 60) first60 += left;
      series.push(dealt);
      left = 0;
      break;
    }
    left -= dealt;
    if (t < 60) first60 += dealt;
    series.push(dealt);
    t += 1;
  }

  const killed = left <= 0;
  const time = killed ? killTime : maxSec;
  return {
    killed,
    time,
    series,
    left,
    avgDps: (input.hp - left) / Math.max(1, time),
    peakDps: series.length ? Math.max(...series) : 0,
    first60,
    events,
  };
}

/** RAID_PASSIVE_V2_20261226 — 리쥬: 치명타가 안 터질 때마다 확률이 오를 때의 평균 치명타율 */
function pityRate(p: number, step: number): number {
  if (step <= 0) return p;
  let alive = 1;
  let expected = 0;
  for (let u = 0; u < 400 && alive > 1e-9; u += 1) {
    expected += alive;
    alive *= 1 - Math.min(1, p + step * u);
  }
  return 1 / expected;
}

/** 내 반 전체 효과 + (켜면) 반 친구들 중 가장 센 값 */
export function mergeClassValues(mine: { k: string; v: number }[] | undefined, friends: { key: string; best: number | null }[] | undefined, includeFriends: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of mine ?? []) out[e.k] = Math.max(out[e.k] ?? 0, Number(e.v) || 0);
  if (includeFriends) for (const e of friends ?? []) if (e.best != null) out[e.key] = Math.max(out[e.key] ?? 0, Number(e.best) || 0);
  return out;
}

export function formatDuration(sec: number): string {
  const s = Math.ceil(sec);
  if (s < 60) return `${s}초`;
  return `${Math.floor(s / 60)}분 ${s % 60}초`;
}

export function formatClock(sec: number): string {
  const s = Math.floor(sec);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
