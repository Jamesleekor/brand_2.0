// RAID_SCARECROW_V1_20261218 — 허수아비 시뮬레이터
// 지금 편성 중인(저장 전이어도) 스쿼드로 허수아비를 때려 보고, 몇 분 만에 쓰러뜨리는지 · 초당 피해(DPS)를 보여 준다.
// 기록·보상은 없다. 패시브 계산은 서버(raid_passive_v1_profile, 레이드와 같은 함수)에서 받아 온다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import type { RaidSquadCharacter, RaidSquadRules } from '@/lib/rpc/raid_squad_rpc';
import type { ClassPassiveBoard } from '@/lib/rpc/raid_passive_rpc';
import { raidScarecrowRpc, type RaidScarecrowEffect } from '@/lib/rpc/raid_scarecrow_rpc';
import {
  SQUAD_ELEMENT_LABELS,
  computeSquadPreview,
  elementModsOf,
  withElementMods,
  formatPower,
  withPracticeElement,
  type SquadDraft,
} from './raidSquadModel';
import { formatClock, formatDuration, mergeClassValues, simulateScarecrow, type ScarecrowResult } from './raidScarecrowSim';
import { squadThumbUrl } from './squadThumb'; // SQUAD_LIGHT_20261222
import { useRaidPassiveCatalog } from './RaidPassiveView'; // RAID_PASSIVE_V2_20261226
import type { SquadSimulation } from './raidSimRoom'; // RAID_SIM_ROOM_V1_20261224
import type { ContestSubmitResult } from '@/lib/rpc/scarecrow_contest_rpc'; // SCARECROW_CONTEST_V1_20261224

const ELEMENTS: (RaidElement | null)[] = [null, 'EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];
const ELEMENT_TONE: Record<string, string> = {
  NONE: '#cbd5e1', EARTH: '#d6b98c', WATER: '#7dd3fc', FIRE: '#fca5a5', WIND: '#86efac', LIGHT: '#fde68a', DARK: '#c4b5fd',
};
// SCARECROW_ART_20261224 — 속성별 허수아비 그림 (public/scarecrow/EARTH.webp …). '속성 없음'은 기존 그림을 그대로 쓴다
const scarecrowArt = (e: RaidElement) => `${import.meta.env.BASE_URL}scarecrow/${e}.webp`;
const HP_PRESETS: [number, string][] = [[500_000, '50만'], [1_000_000, '100만'], [2_000_000, '200만'], [5_000_000, '500만']];
const TAP_PRESETS: [number, string][] = [[3, '천천히 3번'], [5, '보통 5번'], [7, '빠르게 7번']];
const HISTORY_KEY = 'brand-raid-scarecrow-history-v1';

interface HistoryRow { at: number; squads: string; elem: string; hp: number; taps: number; time: number | null; avg: number }

function elemKey(e: RaidElement | null) { return e ?? 'NONE'; }
function elemLabel(e: RaidElement | null) { return e ? SQUAD_ELEMENT_LABELS[e] : '없음'; }
function man(n: number) { return n >= 10_000 ? `${(Math.round(n / 1_000) / 10).toLocaleString('ko-KR')}만` : formatPower(n); }

function loadHistory(key: string): HistoryRow[] {
  try { const raw = window.sessionStorage.getItem(key); return raw ? (JSON.parse(raw) as HistoryRow[]) : []; } catch { return []; }
}
function saveHistory(key: string, rows: HistoryRow[]) {
  try { window.sessionStorage.setItem(key, JSON.stringify(rows.slice(0, 5))); } catch { /* 저장 못 해도 괜찮아요 */ }
}

export default function RaidScarecrowSimulator({
  characters,
  draft,
  unlocked,
  rules,
  defaultElement,
  classBoard,
  simulation,
  onClose,
}: {
  characters: RaidSquadCharacter[];
  draft: SquadDraft;
  unlocked: boolean[];
  rules: RaidSquadRules;
  defaultElement: RaidElement | null;
  classBoard: ClassPassiveBoard | null | undefined;
  /** RAID_SIM_ROOM_V1_20261224 — 시뮬레이션 룸에서 열었을 때만 */
  simulation?: SquadSimulation;
  onClose: () => void;
}) {
  const historyKey = simulation?.historyKey ?? HISTORY_KEY;
  const fair = simulation?.mode === 'FAIR';
  // SCARECROW_CONTEST_V1_20261224 — 대회 중에는 속성·체력·초당 횟수가 고정된다
  const contest = simulation?.contest;
  const [entry, setEntry] = useState<{ state: 'sending' } | { state: 'ok'; result: ContestSubmitResult } | { state: 'error'; text: string } | null>(null);
  const [elemPick, setElem] = useState<RaidElement | null>(defaultElement);
  const [hpPick, setHp] = useState(1_000_000);
  const elem = contest?.element ?? elemPick;
  const hp = contest?.hp ?? hpPick;
  const [hpInput, setHpInput] = useState('1000000');
  const [tapsPick, setTaps] = useState(5);
  const taps = contest?.taps ?? tapsPick;
  const [classOn, setClassOn] = useState(!fair);
  const [phase, setPhase] = useState<'idle' | 'run' | 'done'>('idle');
  const [frame, setFrame] = useState(0);
  const [history, setHistory] = useState<HistoryRow[]>(() => loadHistory(historyKey));
  const [prevTime, setPrevTime] = useState<number | null>(null);
  const timer = useRef<number | null>(null);
  const [artFailed, setArtFailed] = useState<RaidElement | null>(null); // SCARECROW_ART_20261224: 그림을 못 불러오면 기존 그림으로

  const stopTimer = () => { if (timer.current != null) { window.clearInterval(timer.current); timer.current = null; } };
  useEffect(() => stopTimer, []);
  const resetRun = () => { stopTimer(); setPhase('idle'); setFrame(0); };

  // RAID_PASSIVE_V2_20261226 — 백모롱·지오를 배치하면 상성 배율이 달라진다
  const catalogQuery = useRaidPassiveCatalog();
  const mods = useMemo(
    () => elementModsOf(draft.flatMap((cells, i) => (unlocked[i] ? cells : [])).filter((id): id is number => id != null), (id) => catalogQuery.data?.characters?.[String(id)]),
    [draft, unlocked, catalogQuery.data],
  );
  const chars = useMemo(() => withElementMods(withPracticeElement(characters, elem, rules), elem, rules, mods), [characters, elem, rules, mods]);
  const preview = useMemo(() => computeSquadPreview(chars, draft, unlocked, rules), [chars, draft, unlocked, rules]);
  const effect = useMemo<RaidScarecrowEffect>(() => ({
    squads: preview.squads.filter((s) => s.unlocked && s.members.length > 0).map((s) => ({
      squad_no: s.squadNo,
      members: s.members.map((m) => ({
        slot: m.slot,
        character_id: m.character.character_id,
        effective_power: Math.round((Number(m.character.raid_power) || 0) * (Number(m.character.element_bp) || 10000) / 100) / 100,
      })),
    })),
    final_power: Math.round(preview.finalPower * 100) / 100,
    squad_power: Math.round(preview.squadPower * 100) / 100,
    bench_bonus: preview.benchBonus,
    bench_count: preview.benchCount,
    rules: { bench_bonus_per: rules.bench_bonus_per ?? 0.015, bench_bonus_cap: rules.bench_bonus_cap ?? 0.6 },
  }), [preview, rules]);

  const profileQuery = useQuery({
    queryKey: ['raid-scarecrow-profile', JSON.stringify(effect)],
    queryFn: async () => {
      const result = await raidScarecrowRpc.profile(supabase, effect);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    enabled: effect.final_power > 0,
    staleTime: 60_000,
  });
  const data = profileQuery.data;
  // RAID_SIM_ROOM_V1_20261224 — 모두 같은 조건이면 고정값, 내 조건이면 새로 살 편린의 치명타 보너스를 더한다
  const baseCritBp = simulation?.critFixedBp ?? Math.min(10000, (Number(data?.crit_bp) || 500) + (simulation?.critAddFor(draft, unlocked) ?? 0));

  const result: ScarecrowResult | null = useMemo(() => {
    if (!data?.profile) return null;
    const classValues = mergeClassValues(data.profile.class, classBoard?.effects, classOn);
    return simulateScarecrow({
      profile: data.profile,
      critBp: baseCritBp,
      critMultiplier: Number(data.crit_multiplier) || 2,
      coef: 0.02 * Number(rules.coef_scale ?? 2),
      hp,
      tapsPerSec: taps,
      classValues,
    });
  }, [data, baseCritBp, classBoard, classOn, rules.coef_scale, hp, taps]);

  // 설정이 바뀌면 다시 때릴 준비
  useEffect(() => { resetRun(); }, [elem, hp, taps, classOn, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = result ? result.series.length : 0;
  const step = Math.max(1, Math.ceil(total / 110));

  const finish = (r: ScarecrowResult) => {
    stopTimer();
    setFrame(r.series.length);
    setPhase('done');
    const row: HistoryRow = {
      at: Date.now(),
      squads: preview.squads.filter((s) => s.unlocked && s.members.length > 0).map((s) => `S${s.squadNo} ${s.members.map((m) => m.character.name).join('·')}`).join(' / '),
      elem: elemLabel(elem),
      hp,
      taps,
      time: r.killed ? r.time : null,
      avg: r.avgDps,
    };
    const last = history[0];
    setPrevTime(last && last.time != null && last.hp === hp ? last.time : null);
    const next = [row, ...history].slice(0, 5);
    saveHistory(historyKey, next);
    setHistory(next);
  };

  const hit = () => {
    if (!result) return;
    if (contest) {
      // 버튼을 누른 순간 바로 보낸다(때리는 연출을 기다리다 마감되지 않게)
      setEntry({ state: 'sending' });
      contest.submit(effect.squads[0]?.members.map((m) => ({ slot: m.slot, character_id: m.character_id })) ?? [])
        .then((r) => setEntry({ state: 'ok', result: r }))
        .catch((e: unknown) => setEntry({ state: 'error', text: e instanceof Error ? e.message : '기록을 보내지 못했어요.' }));
    }
    stopTimer();
    setFrame(0);
    setPhase('run');
    let f = 0;
    timer.current = window.setInterval(() => {
      f += step;
      if (f >= result.series.length) finish(result);
      else setFrame(f);
    }, 50);
  };
  const skip = () => { if (result) finish(result); };

  const tNow = phase === 'run' ? Math.min(frame, total) : phase === 'done' ? total : 0;
  let dealtNow = 0;
  if (result) for (let i = 0; i < tNow; i += 1) dealtNow += result.series[i];
  const leftNow = phase === 'done' && result ? result.left : Math.max(0, hp - dealtNow);
  const liveDps = result && tNow > 0 ? result.series[Math.min(tNow, total) - 1] : 0;
  const tick = Math.floor(frame / step);
  const crit = phase === 'run' && tick % 5 === 2;
  const tapShown = liveDps / taps * (crit ? 1.9 : 0.8);
  const shownEvents = result ? result.events.filter((e) => phase === 'done' || e.t < tNow) : [];
  const noneF = useMemo(() => computeSquadPreview(withPracticeElement(characters, null, rules), draft, unlocked, rules).finalPower, [characters, draft, unlocked, rules]);
  const advPct = elem && noneF > 0 ? (preview.finalPower / noneF - 1) * 100 : 0;

  const chart = useMemo(() => {
    if (!result || result.series.length < 2) return { pts: '', marks: [] as { left: string; label: string }[] };
    const n = result.series.length;
    const max = Math.max(...result.series) * 1.08 || 1;
    const pts = result.series.map((d, i) => `${((i / (n - 1)) * 600).toFixed(1)},${(110 - (d / max) * 104).toFixed(1)}`).join(' ');
    const marks = result.events.filter((e) => e.t > 0).map((e) => ({ left: `${((e.t / (n - 1)) * 100).toFixed(1)}%`, label: e.label }));
    return { pts, marks };
  }, [result]);

  const applyHpInput = () => {
    const v = Math.max(10_000, Math.min(100_000_000, Math.round(Number(hpInput.replace(/[^0-9]/g, '')) || 0)));
    setHp(v);
    setHpInput(String(v));
  };

  const chip = (on: boolean) => (on ? 'border-cyan-300 bg-cyan-500/20 text-cyan-50' : 'border-white/15 bg-transparent text-slate-300');

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-[#0e1626] text-white">
      <div className="flex flex-none items-center gap-3 border-b border-white/10 bg-[#121c30] px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-black text-yellow-100">🎯 허수아비 시뮬레이터</h3>
          <p className="truncate text-[11px] text-slate-300">지금 편성한 스쿼드로 허수아비를 때려 보고, 몇 분 만에 쓰러뜨리는지 확인해요. 실제 레이드 기록에는 남지 않아요.</p>
        </div>
        <button type="button" onClick={() => { stopTimer(); onClose(); }} className="flex-none rounded border border-white/20 px-3 py-1.5 text-xs font-bold text-white">← 스쿼드 편성</button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        {/* 왼쪽: 설정 */}
        <div className="flex flex-none flex-col gap-4 border-b border-white/10 bg-[#101a2c] p-4 md:w-[340px] md:overflow-y-auto md:border-b-0 md:border-r">
          <section className="flex flex-col gap-2">
            <div className="text-[12px] font-black text-slate-400">때릴 스쿼드 (지금 편성 중인 그대로)</div>
            <div className="flex flex-wrap gap-2">
              {preview.squads.filter((s) => s.unlocked).map((s) => (
                <div key={s.squadNo} className="rounded-lg border border-white/10 bg-black/25 p-1.5">
                  <div className="mb-1 flex items-baseline justify-between gap-2 px-0.5 text-[10px] font-black text-yellow-100">
                    <span>SQUAD {s.squadNo}</span><span className="font-mono text-emerald-200">{formatPower(s.power)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-0.5">
                    {Array.from({ length: 9 }, (_, i) => {
                      const m = s.members.find((x) => x.slot === i + 1);
                      return (
                        <div key={i} title={m ? `${m.character.name}${m.autoFilled ? ' (자동)' : ''}` : undefined} className={`h-8 w-8 overflow-hidden rounded ${m ? (m.autoFilled ? 'border border-dashed border-cyan-300/60' : 'border border-white/25') : 'border border-white/5 bg-white/[0.02]'}`}>
                          {m?.character.image_url && <img src={squadThumbUrl(m.character.image_url) ?? m.character.image_url} alt={m.character.name} className="h-full w-full object-cover object-top" loading="lazy" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-[11px] text-slate-400">이 속성에서 최종 공격력</span>
              <span className="font-mono text-xl font-black text-emerald-200">{formatPower(preview.finalPower)}</span>
            </div>
            <div className="text-[11px] text-slate-400">
              {elem ? <span className={advPct >= 2 ? 'font-bold text-emerald-300' : advPct <= -2 ? 'font-bold text-rose-300' : ''}>속성 상성 {advPct >= 0 ? '+' : ''}{advPct.toFixed(1)}%</span> : '속성 상성 없음'}
              {data && <> · 치명타율 {(Math.min(10000, baseCritBp + Number(data.profile?.crit_bp ?? 0)) / 100).toFixed(1)}%</>}
            </div>
          </section>

          {contest && (
            <section className="rounded-xl border border-yellow-300/50 bg-yellow-500/10 p-3 text-[13px] font-bold leading-relaxed text-yellow-50">
              <div className="text-[14px] font-black">🏆 {contest.roundNo}라운드 대회 조건</div>
              {elemLabel(elem)} 속성 · 체력 {man(hp)} · 1초에 {taps}번<br />
              때릴 때마다 기록이 자동으로 제출돼요. 가장 좋은 기록만 남아요.
            </section>
          )}
          {!contest && <section className="flex flex-col gap-2">
            <div className="text-[12px] font-black text-slate-400">허수아비 속성</div>
            <div className="grid grid-cols-4 gap-1.5">
              {ELEMENTS.map((e) => {
                const on = e === elem;
                const tone = ELEMENT_TONE[elemKey(e)];
                return (
                  <button key={elemKey(e)} type="button" onClick={() => setElem(e)} className="min-h-[38px] rounded-full border text-[13px] font-black" style={on ? { background: tone, borderColor: tone, color: '#0b1220' } : { borderColor: 'rgba(255,255,255,0.2)', color: tone }}>
                    {elemLabel(e)}
                  </button>
                );
              })}
            </div>
          </section>}

          {!contest && <section className="flex flex-col gap-2">
            <label htmlFor="scarecrow-hp" className="text-[12px] font-black text-slate-400">허수아비 체력</label>
            <div className="grid grid-cols-4 gap-1.5">
              {HP_PRESETS.map(([v, l]) => (
                <button key={v} type="button" onClick={() => { setHp(v); setHpInput(String(v)); }} className={`min-h-[38px] rounded-lg border text-[13px] font-black ${chip(v === hp)}`}>{l}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                id="scarecrow-hp"
                inputMode="numeric"
                value={hpInput}
                onChange={(e) => setHpInput(e.target.value)}
                onBlur={applyHpInput}
                onKeyDown={(e) => { if (e.key === 'Enter') applyHpInput(); }}
                className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-cyan-300/40 bg-cyan-500/10 px-3 font-mono text-[15px] font-black text-cyan-50"
              />
              <span className="text-[12px] text-slate-300">직접 입력</span>
            </div>
          </section>}

          {!contest && <section className="flex flex-col gap-2">
            <div className="text-[12px] font-black text-slate-400">1초에 몇 번 때릴까요?</div>
            <div className="grid grid-cols-3 gap-1.5">
              {TAP_PRESETS.map(([v, l]) => (
                <button key={v} type="button" onClick={() => setTaps(v)} className={`min-h-[38px] rounded-lg border text-[12px] font-black ${chip(v === taps)}`}>{l}</button>
              ))}
            </div>
            {!fair && <button type="button" onClick={() => setClassOn((v) => !v)} className="flex min-h-[42px] items-center gap-2.5 rounded-lg border border-violet-300/35 bg-violet-500/10 px-3 text-left text-[12px] font-bold text-violet-50">
              <span className={`relative h-5 w-9 flex-none rounded-full ${classOn ? 'bg-violet-500' : 'bg-slate-700'}`}>
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${classOn ? 'left-[18px]' : 'left-0.5'}`} />
              </span>
              우리 반 별자리 효과도 함께 계산
            </button>}
          </section>}

          <button
            type="button"
            onClick={hit}
            disabled={!result || phase === 'run'}
            className="min-h-[54px] flex-none rounded-xl border border-yellow-300/70 bg-gradient-to-b from-yellow-400 to-yellow-600 text-lg font-black text-[#1c1300] disabled:opacity-60"
          >
            {profileQuery.isLoading ? '편성 계산 중…' : phase === 'run' ? '때리는 중…' : phase === 'done' ? '다시 때리기' : '허수아비 때리기'}
          </button>
          {profileQuery.isError && <p className="text-[11px] font-bold text-rose-300">계산을 불러오지 못했어요. 잠시 후 다시 열어 주세요.</p>}
          {effect.final_power <= 0 && <p className="text-[11px] font-bold text-amber-200">편린을 1명 이상 배치해야 때릴 수 있어요.</p>}
        </div>

        {/* 오른쪽: 허수아비 · 결과 */}
        <div className="flex min-w-0 flex-none flex-col gap-3 p-4 md:flex-1 md:overflow-y-auto">
          <div className="relative h-[360px] flex-none overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_50%_70%,#23324f,#0f1a2e_70%)]">
            <div className="absolute inset-x-4 top-3 flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] font-black text-yellow-100">{elem ? `${elemLabel(elem)} 속성` : '속성 없는'} 허수아비</span>
                <span className="font-mono text-[12px] font-black text-slate-200">{formatPower(leftNow)} / {formatPower(hp)}</span>
              </div>
              <div className="h-3.5 overflow-hidden rounded-full border border-white/15 bg-black/45">
                <div className="h-full bg-gradient-to-r from-red-500 to-amber-500" style={{ width: `${(leftNow / hp) * 100}%` }} />
              </div>
              <div className="flex min-h-[24px] flex-wrap gap-1.5">
                {shownEvents.map((e) => (
                  <span key={`${e.label}-${e.t}`} className="rounded-full border border-amber-300/60 bg-amber-500/15 px-2 py-0.5 text-[11px] font-black text-amber-50">{formatClock(e.t)} {e.label}</span>
                ))}
              </div>
            </div>
            {elem && artFailed !== elem ? (
              <div className="absolute bottom-2 left-1/2 -ml-[125px] w-[250px]" style={{ transform: phase === 'run' ? `translateX(${tick % 2 ? -4 : 4}px)` : undefined }}>
                <img
                  key={elem}
                  src={scarecrowArt(elem)}
                  alt={`${elemLabel(elem)} 속성 허수아비`}
                  width={250}
                  height={250}
                  decoding="async"
                  draggable={false}
                  onError={() => setArtFailed(elem)}
                  className="h-[250px] w-[250px] origin-bottom select-none transition-[transform,filter] duration-500"
                  style={phase === 'done' && result?.killed ? { transform: 'rotate(14deg)', filter: 'grayscale(0.55) brightness(0.75)' } : undefined}
                />
              </div>
            ) : (
            <div className="absolute bottom-3 left-1/2 -ml-[80px] w-[160px]" style={{ transform: phase === 'run' ? `translateX(${tick % 2 ? -4 : 4}px)` : undefined }}>
              <svg width="160" height="180" viewBox="0 0 170 190" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M85 70 V186" stroke="#a16207" strokeWidth="8" />
                <path d="M20 92 H150" stroke="#a16207" strokeWidth="7" />
                <path d="M58 82 L112 82 L120 150 L50 150 Z" fill="#7c2d12" stroke="#fbbf24" strokeWidth="2" />
                <path d="M24 92 l-10 10 M24 92 l-12 2 M146 92 l10 10 M146 92 l12 2 M60 150 l-6 12 M85 150 v14 M110 150 l6 12" stroke="#fde68a" strokeWidth="2.5" />
                <circle cx="85" cy="50" r="24" fill="#fde68a" stroke="#ca8a04" strokeWidth="2" />
                <path d={phase === 'done' && result?.killed ? 'M76 44 l6 6 M82 44 l-6 6 M90 44 l6 6 M96 44 l-6 6 M76 62 q9 -5 18 0' : 'M76 46 l6 6 M82 46 l-6 6 M90 46 l6 6 M96 46 l-6 6 M76 61 q9 5 18 0'} stroke="#713f12" strokeWidth="2.4" />
                <path d="M52 32 L118 32 L100 24 L94 4 L76 4 L70 24 Z" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
              </svg>
            </div>
            )}
            {phase === 'run' && tNow > 0 && (
              <span className="pointer-events-none absolute font-mono font-black [text-shadow:0_2px_0_rgba(0,0,0,0.6)]" style={{ left: `${54 + ((tick * 37) % 22)}%`, top: `${36 + ((tick * 53) % 20)}%`, fontSize: crit ? 28 : 20, color: crit ? '#fb7185' : '#fde68a' }}>
                {formatPower(tapShown)}{crit ? '!' : ''}
              </span>
            )}
            <div className="absolute bottom-3 left-4">
              <div className="text-[11px] text-slate-400">전투 시간</div>
              <div className="font-mono text-2xl font-black">{formatClock(phase === 'done' && result ? result.time : tNow)}</div>
            </div>
            <div className="absolute bottom-3 right-4 text-right">
              <div className="text-[11px] text-slate-400">{phase === 'done' ? '평균 초당 피해' : '지금 초당 피해'}</div>
              <div className="font-mono text-2xl font-black text-amber-300">{phase === 'idle' ? '-' : formatPower(phase === 'done' && result ? result.avgDps : liveDps)}</div>
            </div>
            {phase === 'run' && (
              <button type="button" onClick={skip} className="absolute right-3 top-[84px] rounded-lg border border-white/30 bg-black/40 px-3 py-1.5 text-[12px] font-black text-white">결과 바로 보기 ▶▶</button>
            )}
            {phase === 'idle' && (
              <p className="absolute inset-x-0 top-[62px] px-4 text-center text-[13px] font-bold text-slate-300">속성과 체력을 고르고 '허수아비 때리기'를 눌러 보세요</p>
            )}
          </div>

          {contest && phase === 'done' && entry && (
            <div role="status" className={`rounded-xl border px-4 py-3 text-[15px] font-black ${entry.state === 'error' ? 'border-rose-300/60 bg-rose-500/15 text-rose-100' : entry.state === 'ok' && entry.result.guild_best ? 'border-yellow-300 bg-yellow-500/20 text-yellow-50' : 'border-cyan-300/40 bg-cyan-500/10 text-cyan-50'}`}>
              {entry.state === 'sending' ? '기록을 보내는 중…'
                : entry.state === 'error' ? `기록되지 않았어요: ${entry.text}`
                  : entry.result.guild_best ? '🏆 우리 길드 최고 기록이에요! 제출 완료' : '제출 완료! 우리 길드 최고 기록은 아직 넘지 못했어요.'}
            </div>
          )}
          {phase === 'done' && result && (
            <div className="flex flex-col gap-3 rounded-2xl border border-yellow-300/35 bg-[#141f35] p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[13px] font-black text-yellow-100">{result.killed ? '토벌 시간' : '10분 안에 쓰러뜨리지 못했어요'}</span>
                <span className="text-[26px] font-black">{result.killed ? formatDuration(result.time) : `남은 체력 ${Math.round((result.left / hp) * 100)}%`}</span>
                {prevTime != null && result.killed && (
                  <span className={`rounded-full border px-2.5 py-0.5 text-[12px] font-black ${Math.ceil(result.time) < Math.ceil(prevTime) ? 'border-emerald-300 text-emerald-300' : Math.ceil(result.time) > Math.ceil(prevTime) ? 'border-rose-300 text-rose-300' : 'border-slate-300 text-slate-300'}`}>
                    {Math.ceil(result.time) < Math.ceil(prevTime) ? `지난 기록보다 ${formatDuration(Math.ceil(prevTime) - Math.ceil(result.time))} 빨라요` : Math.ceil(result.time) > Math.ceil(prevTime) ? `지난 기록보다 ${formatDuration(Math.ceil(result.time) - Math.ceil(prevTime))} 느려요` : '지난 기록과 같아요'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Stat label="평균 초당 피해 (DPS)" value={formatPower(result.avgDps)} tone="text-amber-300" />
                <Stat label="가장 셀 때 초당 피해" value={formatPower(result.peakDps)} tone="text-rose-300" />
                <Stat label="처음 1분 동안 넣은 피해" value={man(result.first60)} tone="text-emerald-300" />
              </div>
              {chart.pts && (
                <div className="flex flex-col gap-1">
                  <div className="text-[11px] font-black text-slate-400">시간에 따른 초당 피해 · 노란 점선은 패시브가 켜진 순간</div>
                  <div className="relative h-[110px] rounded-lg border border-white/10 bg-black/30">
                    <svg width="100%" height="110" viewBox="0 0 600 110" preserveAspectRatio="none" aria-hidden="true">
                      <polyline points={chart.pts} fill="none" stroke="#67e8f9" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                    </svg>
                    {chart.marks.map((m) => (
                      <div key={`${m.label}-${m.left}`}>
                        <span className="absolute inset-y-0 w-0 border-l-2 border-dashed border-amber-400" style={{ left: m.left }} />
                        <span className="absolute top-1 ml-1 whitespace-nowrap text-[10px] font-black text-amber-200" style={{ left: m.left }}>{m.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-black text-slate-400">지난 기록 (편성을 바꿔 가며 비교해 보세요)</span>
              {history.length > 0 && (
                <button type="button" onClick={() => { setHistory([]); saveHistory(historyKey, []); setPrevTime(null); }} className="text-[11px] text-slate-400 underline">지우기</button>
              )}
            </div>
            {history.length === 0 && <p className="text-[12px] text-slate-400">아직 기록이 없어요.</p>}
            {history.map((r, i) => (
              <div key={r.at} className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[12px]">
                <span className="w-6 flex-none font-black text-slate-400">#{history.length - i}</span>
                <span className="min-w-0 flex-1 truncate text-slate-200" title={r.squads}>{r.elem} 속성 · 체력 {man(r.hp)} · {r.taps}번/초 · {r.squads}</span>
                <span className="flex-none font-black">{r.time != null ? formatDuration(r.time) : '10분 초과'}</span>
                <span className="w-[92px] flex-none text-right font-mono font-black text-amber-300">{formatPower(r.avg)}/초</span>
              </div>
            ))}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400">
            계산 방법: 레이드와 같은 패시브 계산을 쓰고, 치명타는 운에 따라 달라지지 않도록 평균으로 계산해요. 허수아비는 그로기·광폭화·약점 부위가 없어요.
            공명 방벽은 실제 레이드처럼 9초마다 조금씩 줄어든다고 가정해요(루시페라 날개 같은 효과 확인용). 실제 레이드는 보스 패턴과 친구들의 피해가 더해져서 시간이 달라져요.
          </p>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`font-mono text-lg font-black ${tone}`}>{value}</div>
    </div>
  );
}
