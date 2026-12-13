// RAID_SPECIAL_PATTERNS_20261211 · V2(2026-12-11 저녁): 보스 얼굴을 가리지 않게 화면 아래쪽에서만 안내한다
// 학생 화면: 스페셜 보스 전용 패턴 (달빛 왈츠 · 가시 장막 · 유혹의 거래 · 환상의 장미 · 장미의 만찬)
// 가시 장막을 뺀 나머지는 일반 터치 공격이 막히므로, 투명한 막으로 터치를 받고 아래쪽 패널로만 참여한다.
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
  finaleTimeline,
  isRaidSpecialPatternKind,
  judgeWaltzTap,
  readThornBuds,
  temptTimeline,
  waltzPosition,
  waltzTimeline,
  waltzVisibleNotes,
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

/** 화면 전체 투명 막(일반 공격을 막음) + 아래쪽 패널. 보스 얼굴이 있는 위쪽은 비워 둔다. */
function BottomStage({
  kicker,
  title,
  onTap,
  attention = false,
  children,
}: {
  kicker: string;
  title: string;
  onTap?: () => void;
  /** RAID_SPECIAL_PATTERNS_V3_20261211: 학생이 고개를 들어 중계 화면을 보게 화면 테두리를 크게 깜빡인다 */
  attention?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="absolute inset-0 z-[55] select-none"
      onPointerDown={(event) => {
        event.stopPropagation();
        onTap?.();
      }}
      role="dialog"
      aria-label={title}
    >
      {attention ? <div className="pointer-events-none absolute inset-0 animate-pulse border-[14px] border-rose-400/85 shadow-[inset_0_0_120px_rgba(244,63,94,0.55)]" style={{ animationDuration: '0.9s' }} /> : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-black/90 via-black/65 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 flex h-[50%] flex-col items-center justify-end px-4 pb-[3%] text-center">
        <div className="text-[11px] font-black uppercase tracking-[0.32em] text-rose-200">{kicker}</div>
        <div className="mt-1 text-xl font-black text-rose-50 drop-shadow md:text-2xl">🌹 {title}</div>
        {children}
      </div>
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
  if (pattern.pattern_type === 'THORN') return <ThornStudent key={key} raidId={raidId} pattern={pattern} serverOffsetMs={serverOffsetMs} />;
  if (pattern.pattern_type === 'FINALE') return <FinaleStudent key={key} pattern={pattern} serverOffsetMs={serverOffsetMs} />;
  return <FeastStudent pattern={pattern} serverOffsetMs={serverOffsetMs} />;
}

// ── 달빛 왈츠: 리듬게임 노트 ─────────────────────────────────
const WALTZ_LEAD_MS = 2200;
const WALTZ_HIT_X = 18; // 판정 원 위치(%)
const WALTZ_SPAWN_X = 94; // 노트가 나타나는 위치(%)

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

  useEffect(() => {
    if (!submitted && now >= timeline.inputEndMs) void submit();
  }, [now, submit, submitted, timeline.inputEndMs]);

  // 쿵(강박) 소리 — 학생 기기에서 작게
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
        osc.frequency.value = 660;
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.13);
      }
    }
  }, [now, submitted, timeline]);

  useEffect(() => () => { void audioRef.current?.close().catch(() => undefined); }, []);

  const onTap = () => {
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
  const { measure } = waltzPosition(timeline, now);
  const notes = waltzVisibleNotes(timeline, now, WALTZ_LEAD_MS);
  const flashAlive = flash && now - flash.at < 450;

  if (submitted) {
    return (
      <BottomStage kicker="SPECIAL PATTERN · WALTZ" title={RAID_SPECIAL_PATTERN_LABELS.WALTZ}>
        <div className="mt-3 rounded-card-lg border border-rose-200/40 bg-black/60 px-6 py-3">
          <div className="text-base font-black text-amber-100">PERFECT {counts.perfect} · GOOD {counts.good} · 엇박 {counts.offbeat}</div>
          <div className="mt-1 text-base font-black text-emerald-200">그녀에게 준 피해 {submitted.boss_damage.toLocaleString()}</div>
          {submitted.boss_heal > 0 ? <div className="mt-1 text-sm font-black text-rose-200">엇박으로 그녀가 회복 {submitted.boss_heal.toLocaleString()}</div> : null}
        </div>
      </BottomStage>
    );
  }

  return (
    <BottomStage kicker="SPECIAL PATTERN · WALTZ" title={RAID_SPECIAL_PATTERN_LABELS.WALTZ} onTap={onTap}>
      <div className="mt-1 text-sm font-black text-amber-100 md:text-base">
        {warning
          ? `큰 장미🌹가 왼쪽 원에 닿는 순간 화면을 누르세요 · ${secondsLeft(timeline.beatStartMs, now)}`
          : '🌹 큰 장미 = 누르기 · 🌸 꽃잎 = 누르지 않기 (누르면 그녀가 회복) · 박자가 계속 바뀌어요!'}
      </div>
      {/* 노트 레인 */}
      {/* RAID_WALTZ_V3_20261213: 노트 레인을 크게 */}
      <div className="pointer-events-none relative mt-3 h-32 w-full max-w-5xl overflow-hidden rounded-full border-2 border-rose-200/50 bg-black/60">
        <div className="absolute inset-y-0 left-0 w-[24%] bg-gradient-to-r from-amber-300/15 to-transparent" />
        <div
          className={cn(
            'absolute top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-[6px]',
            flashAlive && flash.judgment !== 'OFFBEAT' ? 'border-amber-200 shadow-[0_0_30px_rgba(253,230,138,0.9)]' : 'border-amber-200/80',
          )}
          style={{ left: `${WALTZ_HIT_X}%` }}
        />
        {notes.map((note) => {
          const progress = (note.hitMs - now) / WALTZ_LEAD_MS; // 1 → 0 (판정선)
          const x = WALTZ_HIT_X + progress * (WALTZ_SPAWN_X - WALTZ_HIT_X);
          const judged = note.strong && judgedRef.current.has(Number(note.key.split('-')[0]));
          return (
            <div
              key={note.key}
              className={cn('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-opacity', judged && 'opacity-0')}
              style={{ left: `${x}%` }}
            >
              {note.strong ? (
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-rose-500/40 text-6xl shadow-[0_0_24px_rgba(244,63,94,0.75)]">🌹</div>
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-pink-300/25 text-3xl">🌸</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 h-8 text-2xl font-black">
        {flashAlive ? (
          <span className={cn(flash.judgment === 'PERFECT' ? 'text-amber-200' : flash.judgment === 'GOOD' ? 'text-emerald-200' : 'text-rose-300')}>
            {flash.judgment === 'OFFBEAT' ? '엇박!' : flash.judgment}
          </span>
        ) : null}
      </div>
      <div className="text-sm font-black text-rose-100">
        PERFECT {counts.perfect} · GOOD {counts.good} · 엇박 {counts.offbeat}
        {!warning && measure >= 0 && measure < timeline.beats ? ` · ${measure + 1}/${timeline.beats}` : ''}
      </div>
      {error ? <div className="mt-1 text-sm font-black text-red-200">{error}</div> : null}
    </BottomStage>
  );
}

// ── 가시 장막: 몸은 흡수(회복), 봉오리를 끊어라 ─────────────────
function ThornStudent({ raidId, pattern, serverOffsetMs }: { raidId: number; pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const now = useAnimationNow(true, serverOffsetMs);
  const buds = readThornBuds(pattern.state);
  const pendingRef = useRef<Map<number, number>>(new Map());
  const [pops, setPops] = useState<Array<{ key: number; x: number; y: number }>>([]);
  const sendingRef = useRef(false);

  // 0.25초마다 모아서 보낸다 (서버가 초당 공격 수로 자른다)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (sendingRef.current || pendingRef.current.size === 0) return;
      const entries = [...pendingRef.current.entries()];
      pendingRef.current.clear();
      sendingRef.current = true;
      void Promise.all(entries.map(([bud, hits]) => raidStudentRpc.hitSpecialThorn(supabase, raidId, pattern.run_id, bud, hits)))
        .finally(() => { sendingRef.current = false; });
    }, 250);
    return () => window.clearInterval(timer);
  }, [pattern.run_id, raidId]);

  const hitBud = (event: React.PointerEvent, budId: number, x: number, y: number) => {
    event.stopPropagation();
    event.preventDefault();
    pendingRef.current.set(budId, (pendingRef.current.get(budId) ?? 0) + 1);
    const key = Date.now() + Math.random();
    setPops((current) => [...current.slice(-8), { key, x, y }]);
  };

  const alive = buds.filter((bud) => bud.hp > 0).length;
  return (
    <>
      <style>{`@keyframes raidThornPop { 0% { opacity: 1; transform: translate(-50%, 0) scale(1.2); } 100% { opacity: 0; transform: translate(-50%, -28px) scale(.8); } }`}</style>
      {buds.map((bud) => {
        const cut = bud.hp <= 0;
        const ratio = cut ? 0 : Math.max(0.04, bud.hp / bud.max_hp);
        return (
          <button
            key={bud.id}
            type="button"
            disabled={cut}
            onPointerDown={(event) => hitBud(event, bud.id, bud.x, bud.y)}
            className={cn(
              'absolute z-[52] flex h-[clamp(84px,15vmin,160px)] w-[clamp(84px,15vmin,160px)] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none transition-transform active:scale-90',
              cut && 'pointer-events-none opacity-30',
            )}
            style={{ left: `${bud.x * 100}%`, top: `${bud.y * 100}%` }}
            aria-label="가시 봉오리"
          >
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
              <circle cx="50" cy="50" r="44" fill="rgba(20,0,10,0.6)" stroke="rgba(255,255,255,0.18)" strokeWidth="8" />
              <circle cx="50" cy="50" r="44" fill="none" stroke="#fb7185" strokeWidth="8" strokeDasharray={`${ratio * 276} 276`} strokeLinecap="round" />
            </svg>
            <span className="relative text-4xl drop-shadow">{cut ? '✂️' : '🥀'}</span>
          </button>
        );
      })}
      {pops.map((pop) => (
        <span
          key={pop.key}
          className="pointer-events-none absolute z-[53] text-lg font-black text-rose-100"
          style={{ left: `${pop.x * 100}%`, top: `${pop.y * 100 - 8}%`, animation: 'raidThornPop 600ms ease-out forwards' }}
        >
          ✂
        </span>
      ))}
      <div className="pointer-events-none absolute inset-x-0 bottom-[3%] z-[51] flex justify-center px-4">
        <div className="rounded-card-lg border-2 border-rose-300/60 bg-rose-950/85 px-5 py-2 text-center shadow-xl backdrop-blur">
          <div className="text-sm font-black text-rose-50 md:text-base">🌹 가시 장막 — 그녀의 몸을 치면 오히려 회복해요!</div>
          <div className="mt-0.5 text-sm font-black text-amber-100">
            🥀 가시 봉오리를 모두 끊으세요 · 남은 봉오리 {alive}/{buds.length} · {secondsLeft(Date.parse(pattern.ends_at), now)}초
          </div>
        </div>
      </div>
    </>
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
    <BottomStage kicker="SPECIAL PATTERN · TEMPTATION" title={RAID_SPECIAL_PATTERN_LABELS.TEMPT}>
      {waiting ? (
        <div className="mt-2 text-base font-black text-amber-100">그녀가 천천히 손을 내밀어요… {secondsLeft(timeline.chooseStartMs, now)}</div>
      ) : (
        <div className="mt-2 w-full max-w-xl rounded-card-lg border border-rose-200/40 bg-black/60 px-5 py-3">
          <div className="text-base font-black leading-relaxed text-rose-50 md:text-lg">“{prompt}”</div>
          <div className="mt-1 text-xs font-black text-amber-100 md:text-sm">장미를 받으면 무언가를 얻을지도 몰라요… 하지만 그 대가는 아무도 몰라요.</div>
          {choice == null ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={sending}
                onClick={() => void choose(true)}
                className="rounded-card-md border border-rose-300/60 bg-rose-600/45 px-4 py-3 text-lg font-black text-rose-50 disabled:opacity-50"
              >
                🌹 받는다
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void choose(false)}
                className="rounded-card-md border border-amber-200/50 bg-black/50 px-4 py-3 text-lg font-black text-amber-50 disabled:opacity-50"
              >
                거절한다
              </button>
            </div>
          ) : (
            <div className="mt-3 text-base font-black text-amber-100">{choice ? '🌹 장미를 받았어요.' : '당신은 고개를 저었어요.'}</div>
          )}
          <div className="mt-2 text-xs font-black text-rose-100 md:text-sm">
            {choice == null ? `고르지 않으면 「거절」로 정해져요 · ${secondsLeft(timeline.endsAtMs, now)}초` : `결과를 기다리는 중 · ${secondsLeft(timeline.endsAtMs, now)}초`}
          </div>
          {error ? <div className="mt-1 text-sm font-black text-red-200">{error}</div> : null}
        </div>
      )}
    </BottomStage>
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

  if (now < timeline.showStartMs) {
    // 전조: 아직 진짜를 보여 주기 전 — 모두 고개를 들게 한다
    return (
      <BottomStage kicker="SPECIAL PATTERN · ILLUSION" title={RAID_SPECIAL_PATTERN_LABELS.DECOY} attention>
        <div className="mt-2 text-2xl font-black text-amber-100 md:text-3xl">👀 지금 중계 화면을 보세요!</div>
        <div className="mt-1 text-sm font-black text-rose-100 md:text-base">곧 여섯 명의 그녀가 나타나요. 진짜 그녀를 눈으로 쫓아야 해요.</div>
        <div className="mt-2 font-mono text-4xl font-black tabular-nums text-rose-100">{secondsLeft(timeline.showStartMs, now)}</div>
      </BottomStage>
    );
  }

  if (now < timeline.chooseStartMs) {
    return (
      <BottomStage kicker="SPECIAL PATTERN · ILLUSION" title={RAID_SPECIAL_PATTERN_LABELS.DECOY} attention>
        <div className="mt-2 text-lg font-black text-amber-100">👀 고개를 들어 중계 화면을 보세요!</div>
        <div className="mt-1 text-sm font-black text-rose-100 md:text-base">
          {now < timeline.showEndMs ? '지금 빛나는 그녀가 진짜예요 — 눈을 떼지 마세요!' : '여섯 명의 그녀가 뒤섞이고 있어요… 진짜를 눈으로 쫓으세요!'}
        </div>
        <div className="mt-2 font-mono text-3xl font-black tabular-nums text-rose-100">{secondsLeft(timeline.chooseStartMs, now)}</div>
      </BottomStage>
    );
  }

  return (
    <BottomStage kicker="SPECIAL PATTERN · ILLUSION" title="진짜 그녀는 몇 번?">
      <div className="mt-1 text-xs font-black text-amber-100 md:text-sm">중계 화면과 같은 자리 번호예요. 틀리거나 고르지 않으면 「타락」해요.</div>
      <div className="relative mt-1 aspect-square h-[min(30vh,240px)]">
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
                'absolute flex h-[28%] w-[28%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 text-base font-black',
                chosen ? 'border-amber-200 bg-rose-500/75 text-white shadow-[0_0_24px_rgba(253,230,138,0.7)]' : 'border-rose-200/60 bg-black/60 text-rose-50',
                picked != null && !chosen && 'opacity-40',
              )}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            >
              <span className="text-xl leading-none">🌹</span>
              <span>{slot + 1}</span>
            </button>
          );
        })}
      </div>
      <div className="text-sm font-black text-rose-100">
        {picked == null ? `남은 시간 ${secondsLeft(timeline.endsAtMs, now)}초` : `${picked + 1}번을 골랐어요 · 결과를 기다리는 중`}
      </div>
      {error ? <div className="mt-1 text-sm font-black text-red-200">{error}</div> : null}
    </BottomStage>
  );
}

// ── 필살기: 중계 화면 → 9,999,999 · 전멸 ─────────────────────
function FinaleStudent({ pattern, serverOffsetMs }: { pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const timeline = finaleTimeline(pattern);
  const now = useAnimationNow(true, serverOffsetMs);
  const name = String(pattern.state?.name ?? RAID_SPECIAL_PATTERN_LABELS.FINALE);
  if (now < timeline.impactMs) {
    return (
      <BottomStage kicker="ULTIMATE" title={`「${name}」`} attention>
        <div className="mt-2 text-2xl font-black text-amber-100 md:text-3xl">👀 고개를 들어 중계 화면을 보세요</div>
        <div className="mt-1 text-sm font-black text-rose-100 md:text-base">그녀가 모든 힘을 드러내고 있어요…</div>
      </BottomStage>
    );
  }
  const shake = (Math.floor((now - timeline.impactMs) / 60) % 2) * 6 - 3;
  return (
    <div className="absolute inset-0 z-[58] flex select-none flex-col items-center justify-center overflow-hidden bg-red-950/80" onPointerDown={(event) => event.stopPropagation()}>
      <div className="pointer-events-none absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.18),rgba(127,29,29,0.75))]" style={{ animationDuration: '0.5s' }} />
      <div className="relative font-mono text-6xl font-black tracking-tight text-white drop-shadow-[0_0_30px_rgba(239,68,68,1)] md:text-8xl" style={{ transform: `translateX(${shake}px)` }}>
        {timeline.damage.toLocaleString('ko-KR')}
      </div>
      <div className="relative mt-4 text-3xl font-black text-rose-100 md:text-4xl">모험가 전원 쓰러짐</div>
      <div className="relative mt-2 text-base font-black text-amber-100">그녀의 「{name}」…</div>
    </div>
  );
}

// ── 장미의 만찬 ──────────────────────────────────────────
function FeastStudent({ pattern, serverOffsetMs }: { pattern: RaidActivePatternState; serverOffsetMs: number }) {
  const now = useAnimationNow(true, serverOffsetMs);
  return (
    <BottomStage kicker="SPECIAL PATTERN · FEAST" title={RAID_SPECIAL_PATTERN_LABELS.FEAST}>
      <div className="mt-2 text-base font-black text-amber-100">그녀가 흩어진 마음들을 삼키고 있어요…</div>
      <div className="mt-1 text-sm font-black text-rose-100">타락한 모험가가 많을수록 그녀가 더 많이 회복해요 · {secondsLeft(Date.parse(pattern.ends_at), now)}</div>
    </BottomStage>
  );
}

// ── 결과 알림 (끝난 뒤 몇 초 동안, 화면 아래쪽) ─────────────────────
export function SpecialPatternResultToast({ last, nowMs }: { last: RaidSpecialPatternLastResult | null | undefined; nowMs: number }) {
  if (!last || !isRaidSpecialPatternKind(last.special_kind) || last.special_kind === 'FINALE') return null;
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
  } else if (last.special_kind === 'THORN') {
    title = good ? '가시 장막이 찢어졌어요!' : '가시 장막이 터졌어요…';
    body = good
      ? `그녀가 잠시 무방비 상태예요 — 지금 공격하세요! (흡수된 회복 ${pct(r.boss_heal_ratio)})`
      : `남은 봉오리 ${Number(r.buds_left ?? 0)}개 · 공명방벽 피해 ${pct(r.barrier_ratio)} · 흡수된 회복 ${pct(r.boss_heal_ratio)}`;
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
    <div className="pointer-events-none absolute inset-x-0 bottom-[22%] z-[54] flex justify-center px-4">
      <div className={cn('rounded-card-lg border px-5 py-3 text-center shadow-xl backdrop-blur', good ? 'border-amber-200/60 bg-amber-950/85' : 'border-rose-300/60 bg-rose-950/85')}>
        <div className="text-[11px] font-black uppercase tracking-[0.28em] text-rose-200">{RAID_SPECIAL_PATTERN_LABELS[last.special_kind]}</div>
        <div className="mt-1 text-lg font-black text-rose-50">🌹 {title}</div>
        <div className="mt-1 text-sm font-black text-amber-100">{body}</div>
      </div>
    </div>
  );
}
