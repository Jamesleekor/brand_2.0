// RAID_SPECIAL_PATTERNS_20261211
// 학생 화면: 스페셜 보스 전용 패턴 4종 (달빛 왈츠 · 유혹의 거래 · 환상의 장미 · 장미의 만찬)
// 전용 패턴 중에는 일반 터치 공격이 막히므로, 화면 전체를 덮고 이 화면으로만 참여한다.
import { useCallback, useEffect, useRef, useState } from 'react';

import { supabase } from '@/lib/supabase/client';
import {
  raidStudentRpc,
  type RaidActivePatternState,
  type RaidSpecialPatternLastResult,
} from '@/lib/rpc/raid_student_rpc';
import { cn } from '@/lib/utils/cn';

import {
  RAID_SPECIAL_PATTERN_LABELS,
  decoySlotPoint,
  decoyTimeline,
  isRaidSpecialPatternKind,
  judgeWaltzTap,
  temptTimeline,
  waltzPosition,
  waltzTimeline,
  type WaltzJudgment,
} from './specialPatterns';

function useAnimationNow(active: boolean, offsetMs: number) {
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

function Shell({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div
      className="absolute inset-0 z-[55] flex flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,rgba(76,5,25,0.92),rgba(0,0,0,0.97))] px-5 text-center"
      onPointerDown={(event) => event.stopPropagation()}
      role="dialog"
      aria-label={title}
    >
      <div className="text-[11px] font-black uppercase tracking-[0.32em] text-rose-200">{kicker}</div>
      <div className="mt-2 text-2xl font-black text-rose-50 md:text-3xl">🌹 {title}</div>
      {children}
    </div>
  );
}

/** 학생 화면 전용 패턴 화면. 전용 패턴이 아니면 아무것도 그리지 않는다. */
export function SpecialPatternStudentLayer({
  raidId,
  pattern,
  serverOffsetMs,
}: {
  raidId: number;
  pattern: RaidActivePatternState | null;
  serverOffsetMs: number;
}) {
  if (!pattern || !isRaidSpecialPatternKind(pattern.pattern_type)) return null;
  const key = `${pattern.run_id}`;
  if (pattern.pattern_type === 'WALTZ') return <WaltzStudent key={key} raidId={raidId} pattern={pattern} serverOffsetMs={serverOffsetMs} />;
  if (pattern.pattern_type === 'TEMPT') return <TemptStudent key={key} raidId={raidId} pattern={pattern} serverOffsetMs={serverOffsetMs} />;
  if (pattern.pattern_type === 'DECOY') return <DecoyStudent key={key} raidId={raidId} pattern={pattern} serverOffsetMs={serverOffsetMs} />;
  return <FeastStudent pattern={pattern} serverOffsetMs={serverOffsetMs} />;
}

// ── 달빛 왈츠 ────────────────────────────────────────────
function WaltzStudent({ raidId, pattern, serverOffsetMs }: { raidId: number; pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const timeline = waltzTimeline(pattern);
  const now = useAnimationNow(true, serverOffsetMs);
  const judgedRef = useRef<Set<number>>(new Set());
  const countsRef = useRef({ perfect: 0, good: 0, offbeat: 0 });
  const [counts, setCounts] = useState({ perfect: 0, good: 0, offbeat: 0 });
  const [flash, setFlash] = useState<{ judgment: WaltzJudgment; at: number } | null>(null);
  const [submitted, setSubmitted] = useState<{ boss_damage: number; boss_heal: number } | null>(() => {
    const entry = pattern.my_entry;
    return entry ? { boss_damage: Number(entry.boss_damage ?? 0), boss_heal: Number(entry.boss_heal ?? 0) } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const retryAtRef = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  const lastTickRef = useRef(-1);

  const submit = useCallback(async () => {
    if (sendingRef.current || submitted || Date.now() < retryAtRef.current) return;
    sendingRef.current = true;
    const c = countsRef.current;
    try {
      const result = await raidStudentRpc.submitSpecialWaltz(supabase, raidId, pattern.run_id, c.perfect, c.good, c.offbeat);
      if (!result.success) {
        setError('결과를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        retryAtRef.current = Date.now() + 1500;
        sendingRef.current = false;
        return;
      }
      const data = result.data;
      if (data?.ok) setSubmitted({ boss_damage: Number(data.boss_damage ?? 0), boss_heal: Number(data.boss_heal ?? 0) });
      else if (data?.entry) setSubmitted({ boss_damage: Number(data.entry.boss_damage ?? 0), boss_heal: Number(data.entry.boss_heal ?? 0) });
      else setError(data?.reason === 'CLOSED' ? '왈츠가 이미 끝났어요.' : '결과를 보내지 못했어요.');
    } catch {
      setError('결과를 보내지 못했어요.');
      retryAtRef.current = Date.now() + 1500;
      sendingRef.current = false;
    }
  }, [pattern.run_id, raidId, submitted]);

  // 마지막 강박이 지나면 한 번 보낸다
  useEffect(() => {
    if (!submitted && now >= timeline.inputEndMs) void submit();
  }, [now, submit, submitted, timeline.inputEndMs]);

  // 강박마다 부드러운 박자 소리 (학생 기기)
  useEffect(() => {
    if (submitted) return;
    const { measure, within } = waltzPosition(timeline, now);
    if (measure < 0 || measure >= timeline.beats) return;
    if (within < 0.08 && lastTickRef.current !== measure) {
      lastTickRef.current = measure;
      const ctx = audioRef.current;
      if (ctx && ctx.state === 'running') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.13);
      }
    }
  }, [now, submitted, timeline]);

  useEffect(() => () => { void audioRef.current?.close().catch(() => undefined); }, []);

  const onTap = (event: React.PointerEvent) => {
    event.stopPropagation();
    if (submitted || sendingRef.current) return;
    if (!audioRef.current) {
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) audioRef.current = new Ctor();
      } catch {
        audioRef.current = null;
      }
    }
    void audioRef.current?.resume().catch(() => undefined);
    const tapNow = Date.now() + serverOffsetMs;
    if (tapNow < timeline.beatStartMs - timeline.goodMs) return;
    const { judgment, beat } = judgeWaltzTap(timeline, tapNow, judgedRef.current);
    if (beat != null && judgment !== 'OFFBEAT') judgedRef.current.add(beat);
    const next = { ...countsRef.current };
    if (judgment === 'PERFECT') next.perfect += 1;
    else if (judgment === 'GOOD') next.good += 1;
    else next.offbeat += 1;
    countsRef.current = next;
    setCounts(next);
    setFlash({ judgment, at: tapNow });
  };

  const warning = now < timeline.beatStartMs;
  const { measure, within } = waltzPosition(timeline, now);
  const playing = !warning && measure < timeline.beats;
  // 강박에 가까울수록 작아지는 고리 (마디 끝 → 다음 강박)
  const toNext = playing ? 1 - within : 1;
  const ringScale = 1 + toNext * 1.4;
  const weakPulse = playing && (Math.abs(within - 1 / 3) < 0.05 || Math.abs(within - 2 / 3) < 0.05);
  const flashAlive = flash && now - flash.at < 450;

  return (
    <Shell kicker="SPECIAL PATTERN · WALTZ" title={RAID_SPECIAL_PATTERN_LABELS.WALTZ}>
      {submitted ? (
        <div className="mt-6 rounded-card-lg border border-rose-200/40 bg-black/50 px-6 py-5">
          <div className="text-lg font-black text-rose-50">왈츠가 끝났어요</div>
          <div className="mt-2 text-base font-black text-amber-100">PERFECT {counts.perfect} · GOOD {counts.good} · 엇박 {counts.offbeat}</div>
          <div className="mt-2 text-base font-black text-emerald-200">그녀에게 준 피해 {submitted.boss_damage.toLocaleString()}</div>
          {submitted.boss_heal > 0 ? <div className="mt-1 text-base font-black text-rose-200">엇박으로 그녀가 회복 {submitted.boss_heal.toLocaleString()}</div> : null}
        </div>
      ) : (
        <>
          <div className="mt-2 text-base font-black text-amber-100">
            {warning ? `큰 원이 달에 닿는 순간(강박)에만 달을 누르세요 · ${secondsLeft(timeline.beatStartMs, now)}` : '쿵 · 짝 · 짝 — 「쿵」에만 누르세요! 엇박은 그녀를 회복시켜요'}
          </div>
          <button
            type="button"
            onPointerDown={onTap}
            className="relative mt-8 flex h-56 w-56 items-center justify-center rounded-full outline-none md:h-64 md:w-64"
            aria-label="달 누르기"
          >
            {playing ? (
              <span
                className="pointer-events-none absolute inset-0 rounded-full border-4 border-amber-200/80"
                style={{ transform: `scale(${ringScale})`, opacity: 0.35 + (1 - toNext) * 0.65 }}
              />
            ) : null}
            <span
              className={cn(
                'pointer-events-none absolute inset-6 rounded-full bg-[radial-gradient(circle_at_35%_35%,#fff7ed,#fde68a_45%,#f9a8d4_100%)] shadow-[0_0_60px_rgba(253,230,138,0.55)] transition-transform duration-75',
                weakPulse && 'scale-95',
              )}
            />
            <span className="pointer-events-none relative text-4xl">🌕</span>
          </button>
          <div className="mt-6 h-10 text-3xl font-black">
            {flashAlive ? (
              <span className={cn(flash.judgment === 'PERFECT' ? 'text-amber-200' : flash.judgment === 'GOOD' ? 'text-emerald-200' : 'text-rose-300')}>
                {flash.judgment === 'OFFBEAT' ? '엇박!' : flash.judgment}
              </span>
            ) : null}
          </div>
          <div className="mt-2 text-sm font-black text-rose-100">
            PERFECT {counts.perfect} · GOOD {counts.good} · 엇박 {counts.offbeat} {playing ? `· ${Math.min(timeline.beats, Math.max(0, measure + 1))}/${timeline.beats}박` : ''}
          </div>
          {error ? <div className="mt-3 text-sm font-black text-red-200">{error}</div> : null}
        </>
      )}
    </Shell>
  );
}

// ── 유혹의 거래 ──────────────────────────────────────────
function TemptStudent({ raidId, pattern, serverOffsetMs }: { raidId: number; pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const timeline = temptTimeline(pattern);
  const now = useAnimationNow(true, serverOffsetMs);
  const entryAccept = pattern.my_entry ? pattern.my_entry.choice?.accept === true : null;
  const [choice, setChoice] = useState<boolean | null>(entryAccept);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prompt = String(pattern.state?.prompt ?? '제 곁에 무릎 꿇으면, 장미 한 송이를 드릴게요');

  const choose = async (accept: boolean) => {
    if (sending || choice != null) return;
    setSending(true);
    setError(null);
    const result = await raidStudentRpc.chooseSpecialTempt(supabase, raidId, pattern.run_id, accept);
    setSending(false);
    if (!result.success) {
      setError('선택을 보내지 못했어요. 다시 눌러 주세요.');
      return;
    }
    const data = result.data;
    if (data?.ok) setChoice(accept);
    else if (data?.entry) setChoice(data.entry.choice?.accept === true);
    else setError(data?.reason === 'NOT_OPEN' ? '조금만 기다려 주세요…' : '이미 선택 시간이 끝났어요.');
  };

  const waiting = now < timeline.chooseStartMs;
  return (
    <Shell kicker="SPECIAL PATTERN · TEMPTATION" title={RAID_SPECIAL_PATTERN_LABELS.TEMPT}>
      {waiting ? (
        <>
          <div className="mt-4 text-base font-black text-amber-100">그녀가 천천히 손을 내밀어요…</div>
          <div className="mt-6 font-mono text-4xl font-black tabular-nums text-rose-100">{secondsLeft(timeline.chooseStartMs, now)}</div>
        </>
      ) : (
        <div className="mt-6 w-full max-w-md rounded-card-lg border border-rose-200/40 bg-black/55 px-6 py-6">
          <div className="text-lg font-black leading-relaxed text-rose-50">“{prompt}”</div>
          <div className="mt-3 text-sm font-black text-amber-100">장미를 받으면 무언가를 얻을지도 몰라요… 하지만 그 대가는 아무도 몰라요.</div>
          {choice == null ? (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={sending}
                onClick={() => void choose(true)}
                className="rounded-card-md border border-rose-300/60 bg-rose-600/40 px-4 py-4 text-lg font-black text-rose-50 disabled:opacity-50"
              >
                🌹 받는다
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void choose(false)}
                className="rounded-card-md border border-amber-200/50 bg-black/40 px-4 py-4 text-lg font-black text-amber-50 disabled:opacity-50"
              >
                거절한다
              </button>
            </div>
          ) : (
            <div className="mt-5 text-lg font-black text-amber-100">{choice ? '🌹 장미를 받았어요.' : '당신은 고개를 저었어요.'}</div>
          )}
          <div className="mt-4 text-sm font-black text-rose-100">
            {choice == null ? `고르지 않으면 「거절」로 정해져요 · ${secondsLeft(timeline.endsAtMs, now)}초` : `결과를 기다리는 중 · ${secondsLeft(timeline.endsAtMs, now)}초`}
          </div>
          {error ? <div className="mt-2 text-sm font-black text-red-200">{error}</div> : null}
        </div>
      )}
    </Shell>
  );
}

// ── 환상의 장미 ──────────────────────────────────────────
function DecoyStudent({ raidId, pattern, serverOffsetMs }: { raidId: number; pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const timeline = decoyTimeline(pattern);
  const now = useAnimationNow(true, serverOffsetMs);
  const entrySlot = pattern.my_entry ? Number(pattern.my_entry.choice?.slot) : Number.NaN;
  const [picked, setPicked] = useState<number | null>(Number.isInteger(entrySlot) ? entrySlot : null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (slot: number) => {
    if (sending || picked != null) return;
    setSending(true);
    setError(null);
    const result = await raidStudentRpc.chooseSpecialDecoy(supabase, raidId, pattern.run_id, slot);
    setSending(false);
    if (!result.success) {
      setError('선택을 보내지 못했어요. 다시 눌러 주세요.');
      return;
    }
    const data = result.data;
    if (data?.ok) setPicked(slot);
    else if (data?.entry) setPicked(Number(data.entry.choice?.slot));
    else setError(data?.reason === 'NOT_OPEN' ? '조금만 기다려 주세요…' : '이미 선택 시간이 끝났어요.');
  };

  if (now < timeline.chooseStartMs) {
    return (
      <Shell kicker="SPECIAL PATTERN · ILLUSION" title={RAID_SPECIAL_PATTERN_LABELS.DECOY}>
        <div className="mt-4 text-base font-black text-amber-100">고개를 들어 중계 화면을 보세요.</div>
        <div className="mt-2 text-base font-black text-rose-100">
          {now < timeline.showEndMs ? '지금 빛나는 그녀가 진짜예요 — 눈을 떼지 마세요!' : '여섯 명의 그녀가 뒤섞이고 있어요… 진짜를 눈으로 쫓으세요!'}
        </div>
        <div className="mt-6 font-mono text-4xl font-black tabular-nums text-rose-100">{secondsLeft(timeline.chooseStartMs, now)}</div>
      </Shell>
    );
  }

  return (
    <Shell kicker="SPECIAL PATTERN · ILLUSION" title="진짜 그녀는 몇 번?">
      <div className="mt-2 text-sm font-black text-amber-100">중계 화면과 같은 자리 번호예요. 틀리거나 고르지 않으면 「타락」해요.</div>
      <div className="relative mt-4 aspect-square w-[min(80vw,340px)]">
        {Array.from({ length: 6 }, (_, slot) => {
          const point = decoySlotPoint(slot, 36, 36);
          const chosen = picked === slot;
          return (
            <button
              key={slot}
              type="button"
              disabled={sending || picked != null}
              onClick={() => void pick(slot)}
              className={cn(
                'absolute flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 text-lg font-black',
                chosen ? 'border-amber-200 bg-rose-500/70 text-white shadow-[0_0_24px_rgba(253,230,138,0.7)]' : 'border-rose-200/60 bg-black/50 text-rose-50',
                picked != null && !chosen && 'opacity-40',
              )}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            >
              <span className="text-2xl">🌹</span>
              <span>{slot + 1}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 text-sm font-black text-rose-100">
        {picked == null ? `남은 시간 ${secondsLeft(timeline.endsAtMs, now)}초` : `${picked + 1}번을 골랐어요 · 결과를 기다리는 중`}
      </div>
      {error ? <div className="mt-2 text-sm font-black text-red-200">{error}</div> : null}
    </Shell>
  );
}

// ── 장미의 만찬 ──────────────────────────────────────────
function FeastStudent({ pattern, serverOffsetMs }: { pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const now = useAnimationNow(true, serverOffsetMs);
  return (
    <Shell kicker="SPECIAL PATTERN · FEAST" title={RAID_SPECIAL_PATTERN_LABELS.FEAST}>
      <div className="mt-4 text-base font-black text-amber-100">그녀가 흩어진 마음들을 삼키고 있어요…</div>
      <div className="mt-2 text-sm font-black text-rose-100">
        타락한 모험가가 많을수록 그녀가 더 많이 회복해요.
      </div>
      <div className="mt-6 font-mono text-4xl font-black tabular-nums text-rose-100">{secondsLeft(Date.parse(pattern.ends_at), now)}</div>
    </Shell>
  );
}

// ── 결과 알림 (끝난 뒤 몇 초 동안) ───────────────────────────
export function SpecialPatternResultToast({ last, nowMs }: { last: RaidSpecialPatternLastResult | null | undefined; nowMs: number }) {
  if (!last || !isRaidSpecialPatternKind(last.special_kind)) return null;
  const resolved = Date.parse(last.resolved_at);
  if (!Number.isFinite(resolved) || nowMs - resolved > 7000 || nowMs < resolved - 2000) return null;
  const r = last.result ?? {};
  const pct = (value: unknown) => `${(Number(value ?? 0) * 100).toFixed(1)}%`;
  let title = '';
  let body = '';
  let good = last.status === 'SUCCESS';
  if (last.special_kind === 'WALTZ') {
    title = good ? '왈츠를 이끌었어요!' : '그녀의 발끝을 놓쳤어요…';
    body = `준 피해 ${pct(r.boss_damage_ratio)} · 그녀의 회복 ${pct(r.boss_heal_ratio)}`;
  } else if (last.special_kind === 'TEMPT') {
    const accepted = Number(r.accepted ?? 0);
    title = accepted === 0 ? '아무도 무릎 꿇지 않았어요!' : `${accepted}명이 장미를 받았어요…`;
    body = accepted === 0 ? '그녀의 미소가 처음으로 흔들립니다.' : `그녀가 ${pct(r.boss_heal_ratio)} 회복했어요.`;
    const mine = last.my_entry?.choice?.accept;
    if (mine === true) body += ' 당신의 손에는 장미 한 송이가 남았어요.';
  } else if (last.special_kind === 'DECOY') {
    const answer = Number(r.answer_slot);
    const mineSlot = Number(last.my_entry?.choice?.slot);
    const mineCorrect = Number.isInteger(mineSlot) && mineSlot === answer;
    good = mineCorrect;
    title = mineCorrect ? '진짜 그녀를 찾아냈어요!' : '환상에 속았어요…';
    body = `정답은 ${Number.isInteger(answer) ? answer + 1 : '?'}번 · 찾아낸 모험가 ${Number(r.correct ?? 0)}명 · 준 피해 ${pct(r.boss_damage_ratio)}`;
  } else {
    good = false;
    title = '그녀가 만찬을 즐겼어요';
    body = `타락한 마음 ${Number(r.corrupted ?? 0)}개 · 그녀가 ${pct(r.boss_heal_ratio)} 회복했어요.`;
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 top-24 z-[54] flex justify-center px-4">
      <div className={cn('rounded-card-lg border px-5 py-3 text-center shadow-xl backdrop-blur', good ? 'border-amber-200/60 bg-amber-950/80' : 'border-rose-300/60 bg-rose-950/85')}>
        <div className="text-[11px] font-black uppercase tracking-[0.28em] text-rose-200">{RAID_SPECIAL_PATTERN_LABELS[last.special_kind]}</div>
        <div className="mt-1 text-lg font-black text-rose-50">🌹 {title}</div>
        <div className="mt-1 text-sm font-black text-amber-100">{body}</div>
      </div>
    </div>
  );
}
