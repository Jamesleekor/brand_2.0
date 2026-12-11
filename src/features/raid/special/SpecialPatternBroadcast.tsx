// RAID_SPECIAL_PATTERNS_20261211
// 중계 화면: 스페셜 보스 전용 패턴 4종 연출 + 끝난 뒤 결과 카드.
// 환상의 장미는 중계 화면에서만 진짜 위치와 섞이는 모습을 보여 준다 (학생 화면에는 자리 번호만 나온다).
import { useEffect, useRef, useState } from 'react';

import type { TeacherRaidBroadcastState } from '@/lib/rpc/raid_admin_rpc';
import type { RaidSpecialPatternLastResult } from '@/lib/rpc/raid_student_rpc';
import { cn } from '@/lib/utils/cn';

import {
  RAID_SPECIAL_PATTERN_LABELS,
  decoyClonePositions,
  decoySlotPoint,
  decoyTimeline,
  isRaidSpecialPatternKind,
  readDecoySwaps,
  specialNumber,
  temptTimeline,
  waltzPosition,
  waltzTimeline,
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

function Title({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <div className="absolute inset-x-0 top-[11%] flex flex-col items-center text-center">
      <div className="text-sm font-black uppercase tracking-[0.4em] text-rose-200 drop-shadow">{kicker}</div>
      <div className="mt-2 font-display text-5xl text-rose-50 drop-shadow-[0_0_24px_rgba(244,63,94,0.65)]">🌹 {title}</div>
      {sub ? <div className="mt-3 text-xl font-black text-amber-100 drop-shadow">{sub}</div> : null}
    </div>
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
      {active?.pattern_type === 'TEMPT' ? <TemptBroadcast pattern={active} now={now} /> : null}
      {active?.pattern_type === 'DECOY' ? <DecoyBroadcast pattern={active} now={now} portraitUrl={portraitUrl} /> : null}
      {active?.pattern_type === 'FEAST' ? <FeastBroadcast pattern={active} now={now} corruptionCount={corruptionCount} /> : null}
      {!active ? <SpecialResultCard last={last} now={now} /> : null}
    </>
  );
}

// ── 달빛 왈츠: 달 + 줄어드는 고리 + 3박자 소리 ──────────────────
function WaltzBroadcast({ pattern, now, audio }: { pattern: BroadcastPattern; now: number; audio: boolean }) {
  const timeline = waltzTimeline(pattern);
  const audioRef = useRef<AudioContext | null>(null);
  const lastBeatRef = useRef(-1);
  const { measure, within, elapsed } = waltzPosition(timeline, now);
  const playing = elapsed >= 0 && measure < timeline.beats;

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

  // 쿵(강박) · 짝 · 짝 — 마디 안 세 박자
  useEffect(() => {
    const ctx = audioRef.current;
    if (!ctx || !playing) return;
    const sub = Math.floor(within * 3);
    const beatId = measure * 3 + sub;
    const subStart = sub / 3;
    if (beatId === lastBeatRef.current || within - subStart > 0.06) return;
    lastBeatRef.current = beatId;
    void ctx.resume().catch(() => undefined);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const strong = sub === 0;
    osc.type = strong ? 'sine' : 'triangle';
    osc.frequency.value = strong ? 110 : 660;
    gain.gain.setValueAtTime(strong ? 0.5 : 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (strong ? 0.35 : 0.12));
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }, [measure, playing, within]);

  const toNext = playing ? 1 - within : 1;
  const onBeat = playing && within < 0.1;
  const weakPulse = playing && (Math.abs(within - 1 / 3) < 0.05 || Math.abs(within - 2 / 3) < 0.05);
  const live = pattern.special_live;
  return (
    <div className="pointer-events-none absolute inset-0 z-[41]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(30,27,75,0.25),rgba(0,0,0,0.72))]" />
      <Title
        kicker="SPECIAL PATTERN · MOONLIT WALTZ"
        title={RAID_SPECIAL_PATTERN_LABELS.WALTZ}
        sub={elapsed < 0 ? `「쿵」에만 달을 누르세요 · ${secondsLeft(timeline.beatStartMs, now)}` : playing ? '쿵 · 짝 · 짝 — 엇박은 그녀를 회복시켜요' : '마지막 스텝…'}
      />
      <div className="absolute left-1/2 top-[56%] h-[34vh] w-[34vh] -translate-x-1/2 -translate-y-1/2">
        {playing ? (
          <div
            className="absolute inset-0 rounded-full border-[6px] border-amber-200/80"
            style={{ transform: `scale(${1 + toNext * 1.2})`, opacity: 0.3 + (1 - toNext) * 0.7 }}
          />
        ) : null}
        <div
          className={cn(
            'absolute inset-[8%] rounded-full bg-[radial-gradient(circle_at_35%_35%,#fff7ed,#fde68a_45%,#f9a8d4_100%)] transition-transform duration-75',
            onBeat ? 'scale-110 shadow-[0_0_120px_rgba(253,230,138,0.95)]' : 'shadow-[0_0_60px_rgba(253,230,138,0.5)]',
            weakPulse && 'scale-95',
          )}
        />
        {playing ? (
          <div className="absolute inset-x-0 -bottom-16 text-center font-mono text-3xl font-black text-amber-100">
            {Math.min(timeline.beats, measure + 1)} / {timeline.beats}
          </div>
        ) : null}
      </div>
      {live && live.submitted > 0 ? (
        <div className="absolute inset-x-0 bottom-[12%] text-center text-xl font-black text-rose-100">
          춤을 마친 모험가 {live.submitted}명 · PERFECT {live.perfect} · GOOD {live.good} · 엇박 {live.offbeat}
        </div>
      ) : null}
    </div>
  );
}

// ── 유혹의 거래 ──────────────────────────────────────────
function TemptBroadcast({ pattern, now }: { pattern: BroadcastPattern; now: number }) {
  const timeline = temptTimeline(pattern);
  const prompt = String(pattern.state?.prompt ?? '제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요');
  const waiting = now < timeline.chooseStartMs;
  const chosen = Number(pattern.special_live?.submitted ?? 0);
  return (
    <div className="pointer-events-none absolute inset-0 z-[41]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(136,19,55,0.35),rgba(0,0,0,0.8))]" />
      <Title kicker="SPECIAL PATTERN · TEMPTATION" title={RAID_SPECIAL_PATTERN_LABELS.TEMPT} />
      <div className="absolute left-1/2 top-[52%] w-[min(1000px,70vw)] -translate-x-1/2 -translate-y-1/2 text-center">
        <div className="text-7xl">🌹</div>
        <div className="mt-6 font-display text-4xl leading-relaxed text-rose-50 drop-shadow-[0_0_20px_rgba(244,63,94,0.6)]">“{prompt}”</div>
        <div className="mt-6 text-2xl font-black text-amber-100">
          {waiting ? '그녀가 천천히 손을 내밀어요…' : `받을 것인가, 거절할 것인가 · ${secondsLeft(timeline.endsAtMs, now)}초`}
        </div>
        {!waiting ? <div className="mt-3 text-xl font-black text-rose-200">마음을 정한 모험가 {chosen}명</div> : null}
      </div>
    </div>
  );
}

// ── 환상의 장미: 육각형 분신 6명 ─────────────────────────────
function DecoyBroadcast({ pattern, now, portraitUrl }: { pattern: BroadcastPattern; now: number; portraitUrl: string | null }) {
  const timeline = decoyTimeline(pattern);
  const swaps = readDecoySwaps(pattern.state ?? {});
  const startSlot = Math.round(specialNumber(pattern.state, 'start_slot', 0));
  const showing = now < timeline.showEndMs;
  const choosing = now >= timeline.chooseStartMs;
  const progress = showing ? 0 : choosing ? 1 : (now - timeline.showEndMs) / Math.max(1, timeline.shuffleMs);
  const clones = decoyClonePositions(swaps, progress);
  const chosen = Number(pattern.special_live?.submitted ?? 0);

  return (
    <div className="pointer-events-none absolute inset-0 z-[41]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(76,5,25,0.55),rgba(0,0,0,0.88))]" />
      <Title
        kicker="SPECIAL PATTERN · ILLUSION"
        title={RAID_SPECIAL_PATTERN_LABELS.DECOY}
        sub={showing ? '빛나는 그녀가 진짜예요 — 눈을 떼지 마세요!' : choosing ? `진짜 그녀는 몇 번? 각자 화면에서 고르세요 · ${secondsLeft(timeline.endsAtMs, now)}초` : '여섯 명의 그녀가 뒤섞입니다…'}
      />
      <div className="absolute left-1/2 top-[58%] h-[62vh] w-[62vh] -translate-x-1/2 -translate-y-1/2">
        {choosing
          ? Array.from({ length: 6 }, (_, slot) => {
              const point = decoySlotPoint(slot, 38, 38);
              return (
                <div
                  key={`slot-${slot}`}
                  className="absolute flex h-[16vh] w-[16vh] -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                >
                  <div className="absolute -top-3 left-1/2 z-10 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-2 border-amber-200 bg-black text-2xl font-black text-amber-100">{slot + 1}</div>
                </div>
              );
            })
          : null}
        {clones.map((clone, index) => {
          const from = decoySlotPoint(clone.from, 38, 38);
          const to = decoySlotPoint(clone.to, 38, 38);
          // 자리를 바꿀 때 가운데 쪽으로 살짝 휘어서 지나간다
          const t = clone.t;
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const bend = clone.from === clone.to ? 0 : Math.sin(Math.PI * t) * 10;
          const x = from.x + (to.x - from.x) * ease + (50 - (from.x + to.x) / 2) * (bend / 30);
          const y = from.y + (to.y - from.y) * ease + (50 - (from.y + to.y) / 2) * (bend / 30);
          const isReal = index === startSlot;
          return (
            <div
              key={index}
              className={cn(
                'absolute h-[14vh] w-[14vh] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border-4 bg-rose-950',
                showing && isReal ? 'border-amber-200 shadow-[0_0_60px_rgba(253,230,138,0.95)]' : 'border-rose-300/70 shadow-[0_0_24px_rgba(244,63,94,0.5)]',
              )}
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              {portraitUrl ? (
                <img src={portraitUrl} alt="" className="h-full w-full object-cover object-top" draggable={false} />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-6xl">🌹</div>
              )}
            </div>
          );
        })}
      </div>
      {choosing ? <div className="absolute inset-x-0 bottom-[8%] text-center text-xl font-black text-rose-100">고른 모험가 {chosen}명 · 틀리거나 고르지 않으면 「타락」</div> : null}
    </div>
  );
}

// ── 장미의 만찬 ──────────────────────────────────────────
function FeastBroadcast({ pattern, now, corruptionCount }: { pattern: BroadcastPattern; now: number; corruptionCount: number }) {
  const base = specialNumber(pattern.state, 'base_heal_ratio', 0.03);
  const per = specialNumber(pattern.state, 'per_corrupted_ratio', 0.005);
  const expected = (base + per * corruptionCount) * 100;
  return (
    <div className="pointer-events-none absolute inset-0 z-[41]">
      <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(190,18,60,0.25),rgba(69,10,10,0.85))]" style={{ animationDuration: '1.6s' }} />
      <Title kicker="SPECIAL PATTERN · FEAST" title={RAID_SPECIAL_PATTERN_LABELS.FEAST} sub="흩어진 마음들이 그녀에게 돌아갑니다…" />
      <div className="absolute inset-x-0 top-[52%] text-center">
        <div className="text-2xl font-black text-rose-100">타락한 마음 {corruptionCount}개</div>
        <div className="mt-3 font-display text-5xl text-rose-50">그녀가 약 {expected.toFixed(1)}% 회복</div>
        <div className="mt-6 font-mono text-4xl font-black text-amber-100">{secondsLeft(Date.parse(pattern.ends_at), now)}</div>
      </div>
    </div>
  );
}

// ── 결과 카드 ─────────────────────────────────────────────
function SpecialResultCard({ last, now }: { last: RaidSpecialPatternLastResult | null | undefined; now: number }) {
  if (!last || !isRaidSpecialPatternKind(last.special_kind)) return null;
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
    <div className="pointer-events-none absolute inset-x-0 top-[22%] z-[41] flex justify-center">
      <div className={cn('rounded-card-lg border-2 px-10 py-6 text-center shadow-2xl backdrop-blur-md', good ? 'border-amber-200/70 bg-amber-950/80' : 'border-rose-300/70 bg-rose-950/85')}>
        <div className="text-sm font-black uppercase tracking-[0.35em] text-rose-200">{RAID_SPECIAL_PATTERN_LABELS[last.special_kind]}</div>
        <div className="mt-2 font-display text-4xl text-rose-50">🌹 {title}</div>
        <div className="mt-3 text-xl font-black text-amber-100">{body}</div>
      </div>
    </div>
  );
}
