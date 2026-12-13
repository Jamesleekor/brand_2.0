// RAID_SPECIAL_PATTERNS_20261211 · V2(2026-12-11 저녁): 보스 얼굴(화면 위쪽 가운데)을 절대 가리지 않는다
// 중계 화면: 스페셜 보스 전용 패턴 연출 + 끝난 뒤 결과 카드.
// 안내·노트·카드는 모두 화면 아래쪽(체력바 위) 또는 양옆에만 그린다.
import { useEffect, useRef, useState } from 'react';

import type { TeacherRaidBroadcastState } from '@/lib/rpc/raid_admin_rpc';
import type { RaidSpecialPatternLastResult } from '@/lib/rpc/raid_student_rpc';
import { cn } from '@/lib/utils/cn';

import {
  RAID_SPECIAL_PATTERN_LABELS,
  decoyClonePositions,
  decoySlotPoint,
  decoyTimeline,
  finaleTimeline,
  isRaidSpecialPatternKind,
  readDecoySwaps,
  readThornBuds,
  specialNumber,
  temptTimeline,
  waltzPetalsPassed,
  waltzPosition,
  waltzTimeline,
  waltzVisibleNotes,
} from './specialPatterns';

type BroadcastPattern = NonNullable<TeacherRaidBroadcastState['combat']['active_pattern']>;

function useFrameNow(active: boolean, offsetMs: number) {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    if (!active) return undefined;
    let frame = 0;
    const loop = () => {
      setNow(Date.now() + offsetMs);
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(frame);
  }, [active, offsetMs]);
  return now;
}

function secondsLeft(targetMs: number, nowMs: number) {
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

/** 아래쪽 어둡게 + 체력바 바로 위의 안내 띠 */
function LowerThird({ kicker, title, sub, children }: { kicker: string; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[40] h-[48%] bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-[150px] z-[41] flex flex-col items-center text-center">
        <div className="text-sm font-black uppercase tracking-[0.4em] text-rose-200 drop-shadow">{kicker}</div>
        <div className="mt-1 font-display text-4xl text-rose-50 drop-shadow-[0_0_20px_rgba(244,63,94,0.6)]">🌹 {title}</div>
        {sub ? <div className="mt-2 text-xl font-black text-amber-100 drop-shadow">{sub}</div> : null}
        {children}
      </div>
    </>
  );
}

export function SpecialPatternBroadcastLayer({
  pattern,
  serverOffsetMs,
  last,
  corruptionCount,
  portraitUrl,
  audio,
}: {
  pattern: BroadcastPattern | null;
  serverOffsetMs: number;
  last: RaidSpecialPatternLastResult | null | undefined;
  corruptionCount: number;
  portraitUrl: string | null;
  audio: boolean;
}) {
  const active = pattern && isRaidSpecialPatternKind(pattern.pattern_type) ? pattern : null;
  const now = useFrameNow(true, serverOffsetMs);
  return (
    <>
      {active?.pattern_type === 'WALTZ' ? <WaltzBroadcast key={active.run_id} pattern={active} now={now} audio={audio} /> : null}
      {active?.pattern_type === 'THORN' ? <ThornBroadcast pattern={active} now={now} /> : null}
      {active?.pattern_type === 'TEMPT' ? <TemptBroadcast pattern={active} now={now} /> : null}
      {active?.pattern_type === 'DECOY' ? (
        <DecoyBroadcast
          key={active.run_id}
          pattern={active}
          now={now}
          portraitUrl={typeof active.config?.portrait_url === 'string' ? active.config.portrait_url : portraitUrl}
          fallbackUrl={typeof active.config?.portrait_fallback_url === 'string' ? active.config.portrait_fallback_url : null}
        />
      ) : null}
      {active?.pattern_type === 'FINALE' ? <FinaleBroadcast pattern={active} now={now} /> : null}
      {active?.pattern_type === 'FEAST' ? <FeastBroadcast pattern={active} now={now} corruptionCount={corruptionCount} /> : null}
      {!active ? <SpecialResultCard last={last} now={now} /> : null}
    </>
  );
}

// ── 달빛 왈츠: 리듬게임 노트 레인 + 3박자 소리 ──────────────────
const LEAD_MS = 2200;
const HIT_X = 16;
const SPAWN_X = 92;

function WaltzBroadcast({ pattern, now, audio }: { pattern: BroadcastPattern; now: number; audio: boolean }) {
  const timeline = waltzTimeline(pattern);
  const audioRef = useRef<AudioContext | null>(null);
  const lastBeatRef = useRef(-1);
  const { measure, within, elapsed } = waltzPosition(timeline, now);
  const playing = elapsed >= -60 && now < timeline.inputEndMs;

  useEffect(() => {
    if (!audio) return undefined;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) audioRef.current = new Ctor();
    } catch {
      audioRef.current = null;
    }
    return () => { void audioRef.current?.close().catch(() => undefined); audioRef.current = null; };
  }, [audio]);

  // RAID_WALTZ_V3_20261213: 🌹 강박이 판정 원에 닿을 때 「쿵」, 함정 꽃잎이 지나갈 때 작은 「짝」
  const lastPetalRef = useRef(0);
  const petalsPassed = waltzPetalsPassed(timeline, now);
  useEffect(() => {
    const ctx = audioRef.current;
    if (!ctx || !playing) return;
    const strongHit = measure !== lastBeatRef.current && measure >= 0;
    const petalHit = petalsPassed > lastPetalRef.current;
    if (!strongHit && !petalHit) return;
    if (strongHit) lastBeatRef.current = measure;
    if (petalHit) lastPetalRef.current = petalsPassed;
    void ctx.resume().catch(() => undefined);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const strong = strongHit;
    osc.type = strong ? 'sine' : 'triangle';
    osc.frequency.value = strong ? 110 : 660;
    gain.gain.setValueAtTime(strong ? 0.5 : 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (strong ? 0.35 : 0.12));
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }, [measure, playing, petalsPassed]);

  const notes = waltzVisibleNotes(timeline, now, LEAD_MS);
  const onBeat = playing && measure >= 0 && within < 0.1;
  const live = pattern.special_live;
  return (
    <LowerThird
      kicker="SPECIAL PATTERN · MOONLIT WALTZ"
      title={RAID_SPECIAL_PATTERN_LABELS.WALTZ}
      sub={elapsed < 0 ? `큰 장미🌹가 원에 닿는 순간 누르세요 · ${secondsLeft(timeline.beatStartMs, now)}` : '🌹 = 누르기 · 🌸 꽃잎 = 누르지 않기 · 박자가 계속 바뀝니다!'}
    >
      <div className="relative mt-4 h-[16vh] w-[80vw] overflow-hidden rounded-full border-2 border-rose-200/50 bg-black/60">
        <div className="absolute inset-y-0 left-0 w-[22%] bg-gradient-to-r from-amber-300/20 to-transparent" />
        <div
          className={cn(
            'absolute top-1/2 h-[14vh] w-[14vh] -translate-x-1/2 -translate-y-1/2 rounded-full border-[7px]',
            onBeat ? 'border-amber-100 shadow-[0_0_60px_rgba(253,230,138,0.95)]' : 'border-amber-200/80',
          )}
          style={{ left: `${HIT_X}%` }}
        />
        {notes.map((note) => {
          const progress = (note.hitMs - now) / LEAD_MS;
          const x = HIT_X + progress * (SPAWN_X - HIT_X);
          return (
            <div key={note.key} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, opacity: progress < -0.1 ? 0 : 1 }}>
              {note.strong ? (
                <div className="flex h-[12.5vh] w-[12.5vh] items-center justify-center rounded-full bg-rose-500/40 text-[8vh] shadow-[0_0_28px_rgba(244,63,94,0.75)]">🌹</div>
              ) : (
                <div className="flex h-[6vh] w-[6vh] items-center justify-center rounded-full bg-pink-300/25 text-[4vh]">🌸</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-lg font-black text-rose-100">
        {playing && measure >= 0 ? `${measure + 1} / ${timeline.beats}` : elapsed < 0 ? '' : '마지막 스텝…'}
        {live && live.submitted > 0 ? ` · 춤을 마친 모험가 ${live.submitted}명 · PERFECT ${live.perfect} · GOOD ${live.good} · 엇박 ${live.offbeat}` : ''}
      </div>
    </LowerThird>
  );
}

// ── 가시 장막: 봉오리 4개 (얼굴을 피한 양옆·아래) ─────────────────
function ThornBroadcast({ pattern, now }: { pattern: BroadcastPattern; now: number }) {
  const buds = readThornBuds(pattern.state);
  const alive = buds.filter((bud) => bud.hp > 0).length;
  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-[40] shadow-[inset_0_0_160px_rgba(136,19,55,0.75)]" />
      {buds.map((bud) => {
        const cut = bud.hp <= 0;
        const ratio = cut ? 0 : Math.max(0.04, bud.hp / bud.max_hp);
        return (
          <div
            key={bud.id}
            className={cn('pointer-events-none absolute z-[41] flex h-[15vh] w-[15vh] -translate-x-1/2 -translate-y-1/2 items-center justify-center', cut && 'opacity-35')}
            style={{ left: `${bud.x * 100}%`, top: `${bud.y * 100}%` }}
          >
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
              <circle cx="50" cy="50" r="44" fill="rgba(20,0,10,0.6)" stroke="rgba(255,255,255,0.18)" strokeWidth="7" />
              <circle cx="50" cy="50" r="44" fill="none" stroke="#fb7185" strokeWidth="7" strokeDasharray={`${ratio * 276} 276`} strokeLinecap="round" />
            </svg>
            <span className="relative text-[6vh] drop-shadow">{cut ? '✂️' : '🥀'}</span>
          </div>
        );
      })}
      <div className="pointer-events-none absolute inset-x-0 bottom-[150px] z-[41] flex justify-center">
        <div className="rounded-card-lg border-2 border-rose-300/60 bg-rose-950/85 px-8 py-3 text-center shadow-2xl backdrop-blur">
          <div className="text-sm font-black uppercase tracking-[0.35em] text-rose-200">SPECIAL PATTERN · THORN VEIL</div>
          <div className="mt-1 font-display text-3xl text-rose-50">🌹 가시 장막 — 몸을 치면 그녀가 회복해요!</div>
          <div className="mt-1 text-xl font-black text-amber-100">
            🥀 가시 봉오리를 모두 끊으세요 · 남은 봉오리 {alive}/{buds.length} · {secondsLeft(Date.parse(pattern.ends_at), now)}초
          </div>
        </div>
      </div>
    </>
  );
}

// ── 유혹의 거래 ──────────────────────────────────────────
function TemptBroadcast({ pattern, now }: { pattern: BroadcastPattern; now: number }) {
  const timeline = temptTimeline(pattern);
  const prompt = String(pattern.state?.prompt ?? '제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요');
  const waiting = now < timeline.chooseStartMs;
  const chosen = Number(pattern.special_live?.submitted ?? 0);
  return (
    <LowerThird kicker="SPECIAL PATTERN · TEMPTATION" title={RAID_SPECIAL_PATTERN_LABELS.TEMPT}>
      <div className="mt-3 max-w-[70vw] font-display text-3xl leading-relaxed text-rose-50 drop-shadow-[0_0_16px_rgba(244,63,94,0.6)]">“{prompt}”</div>
      <div className="mt-2 text-xl font-black text-amber-100">
        {waiting ? '그녀가 천천히 손을 내밀어요…' : `받을 것인가, 거절할 것인가 · ${secondsLeft(timeline.endsAtMs, now)}초 · 마음을 정한 모험가 ${chosen}명`}
      </div>
    </LowerThird>
  );
}

// ── 환상의 장미: 분신 6명 (얼굴 아래쪽 넓은 육각형) ──────────────
// 육각형을 화면 아래쪽에 가로로 넓게 놓아, 맨 위 분신도 보스 얼굴 아래(턱 아래)에 온다.
const DECOY_CENTER_Y = 63;
const DECOY_RADIUS_X = 30;
const DECOY_RADIUS_Y = 20;

function DecoyBroadcast({ pattern, now, portraitUrl, fallbackUrl }: { pattern: BroadcastPattern; now: number; portraitUrl: string | null; fallbackUrl: string | null }) {
  const timeline = decoyTimeline(pattern);
  // 새 분신 그림을 못 불러오면 예전 그림으로 바꾼다
  const [imageUrl, setImageUrl] = useState(portraitUrl);
  const omen = now < timeline.showStartMs;
  const swaps = readDecoySwaps(pattern.state ?? {});
  const startSlot = Math.round(specialNumber(pattern.state, 'start_slot', 0));
  const showing = now >= timeline.showStartMs && now < timeline.showEndMs;
  const choosing = now >= timeline.chooseStartMs;
  const progress = now < timeline.showEndMs ? 0 : choosing ? 1 : (now - timeline.showEndMs) / Math.max(1, timeline.shuffleMs);
  // 전조 동안 분신들이 가운데에서 하나씩 피어나듯 나타난다 (0 → 1)
  const bloom = omen ? Math.min(1, Math.max(0, (now - timeline.startedMs) / Math.max(1, timeline.showStartMs - timeline.startedMs))) : 1;

  if (omen) {
    return (
      <>
        <div className="pointer-events-none absolute inset-0 z-[40] animate-pulse shadow-[inset_0_0_200px_rgba(190,18,60,0.85)]" style={{ animationDuration: '1.1s' }} />
        <LowerThird kicker="SPECIAL PATTERN · ILLUSION" title={RAID_SPECIAL_PATTERN_LABELS.DECOY} sub="모두 중계 화면을 보세요 — 곧 여섯 명의 그녀가 나타납니다">
          <div className="mt-3 font-mono text-6xl font-black text-rose-50 drop-shadow-[0_0_24px_rgba(244,63,94,0.8)]">{secondsLeft(timeline.showStartMs, now)}</div>
          <div className="mt-2 flex gap-3">
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="text-4xl transition-all duration-300" style={{ opacity: bloom > index / 6 ? 1 : 0.15, transform: `scale(${bloom > index / 6 ? 1 : 0.6})` }}>🌹</span>
            ))}
          </div>
        </LowerThird>
      </>
    );
  }
  const clones = decoyClonePositions(swaps, progress);
  const chosen = Number(pattern.special_live?.submitted ?? 0);
  const point = (slot: number) => decoySlotPoint(slot, DECOY_RADIUS_X, DECOY_RADIUS_Y, 50, DECOY_CENTER_Y);

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[40] h-[62%] bg-gradient-to-t from-black/90 via-black/65 to-transparent" />
      {/* 왼쪽 안내 */}
      <div className="pointer-events-none absolute left-[3%] top-[44%] z-[41] w-[17%] text-left">
        <div className="text-xs font-black uppercase tracking-[0.35em] text-rose-200">SPECIAL PATTERN · ILLUSION</div>
        <div className="mt-1 font-display text-3xl text-rose-50">🌹 {RAID_SPECIAL_PATTERN_LABELS.DECOY}</div>
        <div className="mt-2 text-lg font-black text-amber-100">
          {showing ? '👑 금빛으로 빛나는 그녀가 진짜예요 — 눈을 떼지 마세요!' : choosing ? '진짜 그녀는 몇 번? 각자 화면에서 고르세요' : '여섯 명의 그녀가 뒤섞입니다…'}
        </div>
        {choosing ? <div className="mt-2 text-lg font-black text-rose-100">{secondsLeft(timeline.endsAtMs, now)}초 · 고른 모험가 {chosen}명</div> : null}
      </div>
      <div className="pointer-events-none absolute inset-0 z-[41]">
        {choosing
          ? Array.from({ length: 6 }, (_, slot) => {
              const p = point(slot);
              return (
                <div
                  key={`slot-${slot}`}
                  className="absolute z-10 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-2 border-amber-200 bg-black text-2xl font-black text-amber-100"
                  style={{ left: `${p.x}%`, top: `calc(${p.y}% - 9.5vh)` }}
                >
                  {slot + 1}
                </div>
              );
            })
          : null}
        {clones.map((clone, index) => {
          const from = point(clone.from);
          const to = point(clone.to);
          const t = clone.t;
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const lift = clone.from === clone.to ? 0 : Math.sin(Math.PI * t) * 6;
          const x = from.x + (to.x - from.x) * ease;
          const y = from.y + (to.y - from.y) * ease + lift;
          const isReal = index === startSlot;
          // RAID_DECOY_V4_20261213: 보여 주는 동안 진짜는 크게·금빛·「진짜」 표시, 가짜는 어둡게
          const realShown = showing && isReal;
          const fakeShown = showing && !isReal;
          return (
            <div key={index} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
              {realShown ? (
                <div className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 animate-bounce whitespace-nowrap rounded-full border-2 border-amber-200 bg-amber-300 px-4 py-1 text-2xl font-black text-black shadow-[0_0_30px_rgba(253,230,138,0.95)]">
                  👑 진짜
                </div>
              ) : null}
            <div
              className={cn(
                'h-[14vh] w-[14vh] overflow-hidden rounded-full border-4 bg-rose-950 transition-all duration-300',
                realShown ? 'scale-125 border-[6px] border-amber-200 shadow-[0_0_80px_rgba(253,230,138,1)]' : 'border-rose-300/70 shadow-[0_0_24px_rgba(244,63,94,0.5)]',
                fakeShown && 'scale-90 opacity-35 grayscale',
              )}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt=""
                  className="h-full w-full object-cover object-top"
                  draggable={false}
                  onError={() => setImageUrl((current) => (current !== fallbackUrl ? fallbackUrl : null))}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-6xl">🌹</div>
              )}
            </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── 필살기: 전용 영상(시네마틱) 뒤 9,999,999 · 전멸 ─────────────
function FinaleBroadcast({ pattern, now }: { pattern: BroadcastPattern; now: number }) {
  const timeline = finaleTimeline(pattern);
  const name = String(pattern.state?.name ?? RAID_SPECIAL_PATTERN_LABELS.FINALE);
  if (now < timeline.impactMs) {
    // 전용 영상은 시네마틱(패턴 시작 · FINALE)으로 전체 화면에 나온다. 영상이 없을 때를 위한 안내만 아래쪽에.
    return <LowerThird kicker="ULTIMATE" title={`「${name}」`} sub="그녀가 모든 힘을 드러냅니다…" />;
  }
  const t = now - timeline.impactMs;
  const shake = (Math.floor(t / 50) % 2) * 10 - 5;
  const flash = Math.max(0, 1 - t / 600);
  return (
    <div className="pointer-events-none absolute inset-0 z-[46] overflow-hidden">
      <div className="absolute inset-0 bg-red-950/70" />
      <div className="absolute inset-0 bg-white" style={{ opacity: flash }} />
      <div className="absolute inset-0 shadow-[inset_0_0_260px_rgba(239,68,68,0.95)]" />
      <div className="absolute inset-x-0 top-[50%] flex flex-col items-center" style={{ transform: `translateX(${shake}px)` }}>
        <div className="font-mono text-[15vh] font-black leading-none text-white drop-shadow-[0_0_40px_rgba(239,68,68,1)]">
          {timeline.damage.toLocaleString('ko-KR')}
        </div>
        <div className="mt-4 font-display text-5xl text-rose-50 drop-shadow-[0_0_20px_rgba(0,0,0,0.9)]">모험가 전원 쓰러짐</div>
        <div className="mt-2 text-2xl font-black text-amber-100">「{name}」</div>
      </div>
    </div>
  );
}

// ── 장미의 만찬 ──────────────────────────────────────────
function FeastBroadcast({ pattern, now, corruptionCount }: { pattern: BroadcastPattern; now: number; corruptionCount: number }) {
  const base = specialNumber(pattern.state, 'base_heal_ratio', 0.03);
  const per = specialNumber(pattern.state, 'per_corrupted_ratio', 0.005);
  const expected = (base + per * corruptionCount) * 100;
  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-[40] animate-pulse shadow-[inset_0_0_220px_rgba(190,18,60,0.8)]" style={{ animationDuration: '1.6s' }} />
      <LowerThird kicker="SPECIAL PATTERN · FEAST" title={RAID_SPECIAL_PATTERN_LABELS.FEAST} sub="흩어진 마음들이 그녀에게 돌아갑니다…">
        <div className="mt-2 text-2xl font-black text-rose-50">
          타락한 마음 {corruptionCount}개 · 그녀가 약 {expected.toFixed(1)}% 회복 · {secondsLeft(Date.parse(pattern.ends_at), now)}
        </div>
      </LowerThird>
    </>
  );
}

// ── 결과 카드 (체력바 바로 위) ────────────────────────────────
function SpecialResultCard({ last, now }: { last: RaidSpecialPatternLastResult | null | undefined; now: number }) {
  if (!last || !isRaidSpecialPatternKind(last.special_kind) || last.special_kind === 'FINALE') return null;
  const resolved = Date.parse(last.resolved_at);
  if (!Number.isFinite(resolved) || now - resolved > 7000 || now < resolved - 2000) return null;
  const r = last.result ?? {};
  const pct = (value: unknown) => `${(Number(value ?? 0) * 100).toFixed(1)}%`;
  let title = '';
  let body = '';
  const good = last.status === 'SUCCESS';
  if (last.special_kind === 'WALTZ') {
    title = good ? '모험가들이 왈츠를 이끌었다!' : '그녀의 발끝을 놓쳤다…';
    body = `춤춘 모험가 ${Number(r.participants ?? 0)}명 · 강박 ${Number(r.hits ?? 0)} · 엇박 ${Number(r.offbeat ?? 0)} · 피해 ${pct(r.boss_damage_ratio)} / 회복 ${pct(r.boss_heal_ratio)}`;
  } else if (last.special_kind === 'THORN') {
    title = good ? '가시 장막이 찢어졌다!' : '가시 장막이 터졌다…';
    body = good
      ? `그녀가 잠시 무방비 상태 — 지금이 기회! (흡수된 회복 ${pct(r.boss_heal_ratio)})`
      : `남은 봉오리 ${Number(r.buds_left ?? 0)}개 · 공명방벽 피해 ${pct(r.barrier_ratio)} · 흡수된 회복 ${pct(r.boss_heal_ratio)}`;
  } else if (last.special_kind === 'TEMPT') {
    const accepted = Number(r.accepted ?? 0);
    title = accepted === 0 ? '아무도 무릎 꿇지 않았다!' : `${accepted}명이 장미를 받았다…`;
    body = accepted === 0 ? '그녀의 미소가 처음으로 흔들린다.' : `그녀가 ${pct(r.boss_heal_ratio)} 회복했다.`;
  } else if (last.special_kind === 'DECOY') {
    const answer = Number(r.answer_slot);
    title = good ? '진짜 그녀를 찾아냈다!' : '환상에 속았다…';
    body = `정답 ${Number.isInteger(answer) ? answer + 1 : '?'}번 · 찾아낸 모험가 ${Number(r.correct ?? 0)}명 · 타락 ${Number(r.corrupted ?? 0)}명 · 피해 ${pct(r.boss_damage_ratio)}`;
  } else {
    title = '그녀가 만찬을 즐겼다';
    body = `타락한 마음 ${Number(r.corrupted ?? 0)}개 · ${pct(r.boss_heal_ratio)} 회복`;
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[160px] z-[41] flex justify-center">
      <div className={cn('rounded-card-lg border-2 px-10 py-5 text-center shadow-2xl backdrop-blur-md', good ? 'border-amber-200/70 bg-amber-950/85' : 'border-rose-300/70 bg-rose-950/88')}>
        <div className="text-sm font-black uppercase tracking-[0.35em] text-rose-200">{RAID_SPECIAL_PATTERN_LABELS[last.special_kind]}</div>
        <div className="mt-1 font-display text-4xl text-rose-50">🌹 {title}</div>
        <div className="mt-2 text-xl font-black text-amber-100">{body}</div>
      </div>
    </div>
  );
}
