import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import MZ from '@/features/arcade/games/cheongong_05/cheongongEngine';
import { mountCheongongPlay } from '@/features/arcade/games/cheongong_05/cheongongPlay';
import {
  cheongongErrorMessage,
  cheongongRpc,
  formatCheongongScore,
  formatCheongongSeconds,
  formatCheongongThreshold,
  decodeCheongongScore,
  verificationNeedMs,
  type CheongongMazePayload,
  type CheongongState,
  type CheongongSubmitResult,
} from '@/features/arcade/games/cheongong_05/cheongongRpc';
import type { ArcadeVerificationState } from '@/lib/rpc/arcade_rpc';

/**
 * GAME 5 천공 미궁 — 학생 화면.
 * 탑 지도(1~30층)에서 층을 고르고, 3초 준비 → 작전 10초 → 미로 → 서버 채점 → 결과.
 * 층은 이번 Arcade 기간 안에서 1층부터 차례로 열린다(매달 1층부터). 하루 횟수(현재 25회)는 아직 통과하지 못한 층 도전에만 센다.
 * 이미 통과한 층 재도전(기록 줄이기)은 횟수 차감 없이 계속할 수 있다.
 * 공인 도전: 운영국이 열면 탑 위에 카드가 나온다. 이번 달 최고 층을 3회, 매번 처음 보는 미로. 최고 기록 ÷ 0.8 시간 안에 통과하면 인증.
 */

const MAX_OPEN_FLOOR = 30;
const IVORY = '#fff6e3';
const SOFT = '#efe6d2';
const GOLD = '#ffe7a3';

type Stage = 'idle' | 'preparing' | 'countdown' | 'playing' | 'submitting' | 'result' | 'error';

interface FinishPayload { result: 'CLEAR' | 'TIME' | 'STEPS' | 'QUIT'; clearMs: number | null; planMs: number; events: Array<[number, number]>; used: number; par: number; steps: number }

interface Props {
  studentId: number | null;
  canPlayPeriod: boolean;
  periodLabel: string | null;
  onRecorded: () => void;
  /** 운영국이 연 공인 도전 상태. 없으면 카드를 숨긴다. */
  verification?: ArcadeVerificationState | null;
  isVerificationLoading?: boolean;
}

interface OfficialRun { sessionId: number; opportunity: number; threshold: number | null; maxAttempts: number }

function readSound(): boolean { try { return localStorage.getItem('cg5-sound') !== 'off'; } catch { return true; } }
function writeSound(on: boolean) { try { localStorage.setItem('cg5-sound', on ? 'on' : 'off'); } catch { /* 저장 불가 기기 */ } }

function mazeMatches(M: any, maze: CheongongMazePayload): boolean {
  if (!M || M.n !== maze.n || M.s !== maze.start_cell || M.e !== maze.exit_cell || M.par !== maze.par || M.steps !== maze.step_limit || M.rc.limit !== maze.limit_ms) return false;
  let grid = '';
  for (let i = 0; i < M.N; i++) grid += M.open[i].toString(16) + M.block[i].toString(16);
  const items: string[] = [];
  for (let i = 0; i < M.N; i++) if (M.t[i] !== 0) items.push(`${i}:${M.t[i]}:${M.v[i]}`);
  return grid === maze.grid && items.join(';') === maze.items;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function CheongongArcade({ studentId, canPlayPeriod, periodLabel, onRecorded, verification = null, isVerificationLoading = false }: Props) {
  const queryClient = useQueryClient();
  const stateQuery = useQuery({
    queryKey: ['arcade', 'cheongong', 'state', studentId],
    enabled: Boolean(studentId),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const rpc = await cheongongRpc.getState(supabase);
      if (rpc.success === false) throw new Error(cheongongErrorMessage(rpc));
      return rpc.data;
    },
  });
  const st: CheongongState | undefined = stateQuery.data;
  const maxOpen = Math.min(MAX_OPEN_FLOOR, st?.max_open_floor ?? MAX_OPEN_FLOOR);
  const unlocked = Math.min(maxOpen, st?.unlocked_floor ?? 1);
  const bestByFloor = useMemo(() => new Map<number, number>((st?.best ?? []).map((row) => [Number(row.floor), Number(row.clear_ms)] as [number, number])), [st?.best]);
  const isTest = st?.mode === 'PRERELEASE_TEST';
  const [selected, setSelected] = useState<number | null>(null);
  const floor = selected !== null && selected <= unlocked ? selected : unlocked;

  const [stage, setStage] = useState<Stage>('idle');
  const [countNum, setCountNum] = useState(3);
  const [runFloor, setRunFloor] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ finish: FinishPayload; server: CheongongSubmitResult | null; floor: number; official: OfficialRun | null } | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [guard, setGuard] = useState(false);
  const [sound, setSound] = useState(readSound);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playRef = useRef<{ destroy: () => void; phase: string } | null>(null);
  const pendingSubmitRef = useRef<{ runId: number; nonce: string; finish: FinishPayload; floor: number; official: OfficialRun | null } | null>(null);
  const verificationKeyRef = useRef<{ sessionId: number; key: string } | null>(null);
  const [runOfficial, setRunOfficial] = useState<OfficialRun | null>(null);
  const busyRef = useRef(false);

  const overlayOpen = stage !== 'idle';
  const remainingToday = remaining ?? st?.daily_attempt_remaining ?? null;
  const unlimited = st?.daily_attempt_limit === null || st?.daily_attempt_limit === undefined;

  // 게임 중에는 뒤 페이지가 움직이지 않게, 실수로 닫거나 새로고침하지 않게 한다.
  useEffect(() => {
    if (!overlayOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const warn = (event: BeforeUnloadEvent) => { if (stage === 'playing' || stage === 'countdown' || stage === 'submitting') { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { document.body.style.overflow = prev; window.removeEventListener('beforeunload', warn); };
  }, [overlayOpen, stage]);

  useEffect(() => () => { playRef.current?.destroy(); playRef.current = null; }, []);

  const refreshAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['arcade', 'cheongong', 'state'] });
    onRecorded();
  }, [queryClient, onRecorded]);

  const submit = useCallback(async () => {
    const pending = pendingSubmitRef.current;
    if (!pending) return;
    setStage('submitting');
    setMessage(null);
    for (let attempt = 0; attempt < 3; attempt++) {
      const rpc = await cheongongRpc.submitRun(supabase, {
        p_run_id: pending.runId,
        p_run_nonce: pending.nonce,
        p_result: pending.finish.result,
        p_plan_ms: Math.max(0, Math.min(15000, Math.round(pending.finish.planMs))),
        p_input_events: pending.finish.events.slice(0, 3000),
      });
      if (rpc.success === false) {
        if (rpc.type === 'SERVER' && rpc.code && rpc.code.startsWith('P0')) {
          pendingSubmitRef.current = null;
          setMessage(cheongongErrorMessage(rpc));
          setStage('error');
          refreshAll();
          return;
        }
        await sleep(800 * (attempt + 1));
        continue;
      }
      pendingSubmitRef.current = null;
      setOutcome({ finish: pending.finish, server: rpc.data, floor: pending.floor, official: pending.official });
      setStage('result');
      setGuard(true);
      setTimeout(() => setGuard(false), 800);
      refreshAll();
      return;
    }
    setMessage('기록을 보내지 못했어요. 인터넷 연결을 확인하고 [다시 보내기]를 눌러 주세요.');
    setStage('error');
  }, [refreshAll]);

  const startRun = useCallback(async (requestedFloor: number, official: OfficialRun | null = null) => {
    let targetFloor = requestedFloor;
    if (busyRef.current) return;
    busyRef.current = true;
    playRef.current?.destroy(); playRef.current = null;
    setOutcome(null);
    setMessage(null);
    setRunFloor(targetFloor);
    setRunOfficial(official);
    setStage('preparing');
    try {
      if (official && verificationKeyRef.current?.sessionId !== official.sessionId) verificationKeyRef.current = { sessionId: official.sessionId, key: crypto.randomUUID() };
      const created = official
        ? await cheongongRpc.createVerificationRun(supabase, { p_session_id: official.sessionId, p_idempotency_key: verificationKeyRef.current!.key, p_floor: targetFloor })
        : await cheongongRpc.createRun(supabase, { p_floor: targetFloor });
      if (created.success === false) { setMessage(cheongongErrorMessage(created)); setStage('error'); void queryClient.invalidateQueries({ queryKey: ['arcade', 'cheongong', 'state'] }); if (official) onRecorded(); return; }
      const boot = created.data;
      if (official) {
        verificationKeyRef.current = null;
        targetFloor = boot.floor;
        setRunFloor(targetFloor);
      }
      if (boot.daily_attempt_remaining !== undefined && boot.daily_attempt_remaining !== null) setRemaining(boot.daily_attempt_remaining);
      void queryClient.invalidateQueries({ queryKey: ['arcade', 'cheongong', 'state'] });
      // 서버 준비 시간(3초)을 화면에서도 센다
      const countdownMs = Number((boot.config as Record<string, unknown>)?.countdown_ms ?? 3000);
      setStage('countdown');
      const total = Math.max(1, Math.ceil(countdownMs / 1000));
      for (let k = total; k >= 1; k--) { setCountNum(k); await sleep(1000); }
      await sleep(Math.max(0, countdownMs - total * 1000) + 150);
      let begun = await cheongongRpc.beginRun(supabase, { p_run_id: boot.run_id });
      for (let retry = 0; begun.success === false && begun.type === 'SERVER' && begun.code === 'P0201' && retry < 4; retry++) { await sleep(500); begun = await cheongongRpc.beginRun(supabase, { p_run_id: boot.run_id }); }
      if (begun.success === false) { setMessage(official ? `공인 도전을 시작하지 못했어요. 운영국에 '기술 취소'를 요청하면 이번 기회는 줄지 않아요. (${cheongongErrorMessage(begun)})` : cheongongErrorMessage(begun)); setStage('error'); if (official) onRecorded(); return; }
      const started = begun.data;
      let M: any = null;
      try { M = MZ.generate(started.maze.floor, Number(started.maze.seed)); } catch { M = null; }
      if (!mazeMatches(M, started.maze)) {
        // 공인 도전은 기회가 줄지 않도록 제출하지 않고 기술 취소를 안내한다.
        if (official) {
          setMessage("게임 화면이 최신 버전이 아니에요. 운영국에 '기술 취소'를 요청하고, 페이지를 새로고침한 뒤 다시 도전해 주세요. 이번 기회는 줄지 않아요.");
          setStage('error');
          onRecorded();
          return;
        }
        // 화면 코드가 서버 미궁과 다르다 → 이 도전은 기록 없이 닫고 새로고침을 안내한다.
        pendingSubmitRef.current = { runId: started.run_id, nonce: started.run_nonce, finish: { result: 'QUIT', clearMs: null, planMs: 0, events: [], used: 0, par: 0, steps: 0 }, floor: targetFloor, official: null };
        await cheongongRpc.submitRun(supabase, { p_run_id: started.run_id, p_run_nonce: started.run_nonce, p_result: 'QUIT', p_plan_ms: 0, p_input_events: [] });
        pendingSubmitRef.current = null;
        setMessage('게임 화면이 최신 버전이 아니에요. 페이지를 새로고침한 뒤 다시 도전해 주세요.');
        setStage('error');
        refreshAll();
        return;
      }
      setStage('playing');
      await sleep(0);
      const host = hostRef.current;
      if (!host) { setMessage('게임 화면을 열지 못했어요. 다시 도전해 주세요.'); setStage('error'); return; }
      playRef.current = mountCheongongPlay(host, {
        floor: targetFloor,
        M,
        sound: readSound(),
        badge: official ? `공인 도전 ${official.opportunity}차` : boot.is_prerelease_test ? '사전 테스트' : null,
        onFinish: (finish: FinishPayload) => {
          playRef.current?.destroy(); playRef.current = null;
          pendingSubmitRef.current = { runId: started.run_id, nonce: started.run_nonce, finish, floor: targetFloor, official };
          void submit();
        },
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '도전을 준비하지 못했어요.');
      setStage('error');
    } finally {
      busyRef.current = false;
    }
  }, [onRecorded, queryClient, refreshAll, submit]);

  const close = () => {
    playRef.current?.destroy(); playRef.current = null;
    pendingSubmitRef.current = null;
    setStage('idle'); setOutcome(null); setMessage(null); setSelected(null); setRemaining(null); setRunOfficial(null);
  };

  const maxCleared = st?.max_cleared_floor ?? 0;
  const isReplay = floor <= maxCleared;            // 이미 통과한 층 → 횟수 차감 없음
  const newFloorOk = st?.can_start_new_floor ?? st?.can_start ?? false;
  const canStart = Boolean(st && st.mode !== 'CLOSED' && (isReplay || newFloorOk)) && canPlayPeriod && !busyRef.current;
  const band = MZ.bandOf(floor);
  const recipe = MZ.recipe(floor);

  // ------------------------------------------------------------------ 로비
  const lobby = <div className="mt-5 space-y-4" style={{ color: IVORY, wordBreak: 'keep-all' }}>
    {verification?.available && <OfficialCard state={verification} isLoading={isVerificationLoading} disabled={stage !== 'idle'} maxOpen={maxOpen}
      onStart={(target, opportunity) => void startRun(target, { sessionId: verification.session_id!, opportunity, threshold: verification.verification_threshold ?? null, maxAttempts: verification.max_attempts ?? 3 })} />}
    {stateQuery.isLoading && <p className="rounded-card-md bg-bg-deep p-3 text-sm font-bold" style={{ color: SOFT }}>탑의 문을 확인하고 있어요.</p>}
    {stateQuery.isError && <p className="rounded-card-md border border-danger/40 bg-danger/10 p-3 text-sm font-bold text-danger">탑 정보를 불러오지 못했어요. <button className="underline" onClick={() => void stateQuery.refetch()}>다시 시도</button></p>}
    {isTest && <p className="rounded-card-md border border-brand-primary/40 bg-brand-primary/10 p-3 text-sm font-bold text-brand-primary">사전 테스트 모드예요. 1~30층을 바로 고를 수 있고, 기록은 서버에서 검증되지만 순위와 Guild 2 점수에는 들어가지 않아요.</p>}
    {st && <div className="grid gap-3 md:grid-cols-[1.1fr_.9fr]">
      <div className="rounded-card-md border border-gold/40 p-4" style={{ background: 'linear-gradient(180deg,rgba(58,70,144,.55),rgba(30,38,90,.75))' }}>
        <div className="font-display text-5xl leading-none" style={{ color: GOLD }}>{floor}층</div>
        <div className="mt-1 font-display text-xl" style={{ color: IVORY }}>{band.name}</div>
        <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
          <span className="rounded-pill border border-white/15 bg-black/25 px-3 py-1">제한 <b style={{ color: GOLD }}>{recipe.limit / 1000}초</b></span>
          <span className="rounded-pill border border-white/15 bg-black/25 px-3 py-1">걸음 <b style={{ color: GOLD }}>최단의 {recipe.stepFactor}배</b></span>
          <span className="rounded-pill border border-white/15 bg-black/25 px-3 py-1">장치 <b style={{ color: GOLD }}>{band.mech}</b></span>
          <span className="rounded-pill border border-white/15 bg-black/25 px-3 py-1">능력 <b style={{ color: GOLD }}>{band.ability}</b></span>
          {bestByFloor.has(floor) && <span className="rounded-pill border border-gold/50 bg-gold/10 px-3 py-1">내 기록 <b style={{ color: GOLD }}>{formatCheongongSeconds(bestByFloor.get(floor)!)}</b></span>}
        </div>
        <button className="btn-primary mt-4 w-full text-lg" disabled={!canStart || stage !== 'idle'} onClick={() => void startRun(floor)}>
          {!canPlayPeriod ? '지금은 플레이할 수 없는 기간이에요' : isTest ? `${floor}층 사전 테스트 시작` : isReplay ? `${floor}층 기록 줄이기 (횟수 차감 없음)` : !newFloorOk ? `오늘 새 층 도전 ${st.daily_attempt_limit ?? ''}회 완료` : `${floor}층 도전 시작`}
        </button>
        <p className="mt-2 text-sm font-bold" style={{ color: SOFT }}>
          {unlimited ? '테스트요원은 도전 횟수 제한이 없어요.' : isReplay ? '이미 통과한 층이라 도전 횟수가 줄지 않아요. 기록을 줄여 보세요!' : remainingToday !== null && remainingToday <= 0 ? '오늘 새 층 도전을 모두 썼어요. 내일 00:00(한국 시간)에 다시 열려요. 이미 통과한 층은 계속 도전할 수 있어요.' : `새 층 도전은 하루 ${st.daily_attempt_limit ?? ''}회예요. 시작하면 1회가 쓰이고, 중간에 그만둬도 1회로 세요. (오늘 남은 ${remainingToday ?? '—'}회)`}
        </p>
      </div>
      <div className="rounded-card-md border border-line p-4" style={{ background: 'rgba(13,18,48,.6)' }}>
        <h3 className="font-display text-lg" style={{ color: GOLD }}>이번 달 나의 탑</h3>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <Stat label="최고 층" value={st.max_cleared_floor ? `${st.max_cleared_floor}층` : '—'} />
          <Stat label="그 층 기록" value={st.max_cleared_floor && bestByFloor.has(st.max_cleared_floor) ? formatCheongongSeconds(bestByFloor.get(st.max_cleared_floor)!) : '—'} />
          <Stat label="오늘 남은 새 층 도전" value={unlimited ? '제한 없음' : `${remainingToday ?? '—'}회`} />
        </div>
        <p className="mt-3 text-sm leading-6" style={{ color: IVORY }}>순위는 <b style={{ color: GOLD }}>높은 층이 먼저</b>, 같은 층이면 <b style={{ color: GOLD }}>그 층을 더 빨리 통과한 기록</b>이 앞서요. 탑은 <b style={{ color: GOLD }}>매달 1층부터</b> 다시 올라가요. 이미 통과한 층 재도전은 <b style={{ color: GOLD }}>횟수 차감 없이</b> 할 수 있어요.</p>
        <div className="mt-3 text-sm font-black" style={{ color: IVORY }}>정복 훈장 · 5층마다 하나</div>
        <div className="mt-2 flex flex-wrap gap-1.5">{[5, 10, 15, 20, 25, 30].map((f) => { const onBadge = bestByFloor.has(f); return <div key={f} title={`${f}층 정복`} className="grid h-10 w-10 place-items-center rounded-lg font-display text-sm" style={onBadge ? { background: 'radial-gradient(circle at 50% 30%,#fff1b8,#e0a32a)', color: '#3a2300', border: '1px solid #ffc94a' } : { border: '1px dashed rgba(255,255,255,.35)', color: SOFT }}>{f}</div>; })}</div>
      </div>
    </div>}
    {st && <div className="rounded-card-md border border-line p-3" style={{ background: 'linear-gradient(180deg,#1a2257,#202a66)' }}>
      <h3 className="mb-2 font-display text-lg" style={{ color: GOLD }}>천공의 탑 지도</h3>
      {[5, 4, 3, 2, 1, 0].map((bi) => { const bd = MZ.BANDS[bi]; return <div key={bi} className="mb-1.5 grid grid-cols-5 gap-1.5 sm:grid-cols-[112px_repeat(5,minmax(0,1fr))]">
        <div className="col-span-5 flex items-baseline gap-2 px-1 sm:col-span-1 sm:flex-col sm:justify-center sm:gap-0"><b className="font-display text-base leading-tight" style={{ color: IVORY }}>{bd.name}</b><small className="text-xs font-bold" style={{ color: SOFT }}>{bd.from}~{bd.to}층 · {bd.ability}</small></div>
        {Array.from({ length: 5 }, (_, i) => bd.from + i).map((f) => {
          const cleared = bestByFloor.has(f); const locked = f > unlocked; const isNow = f === unlocked && !cleared; const sel = f === floor;
          const style: CSSProperties = cleared ? { background: 'linear-gradient(180deg,rgba(255,201,74,.35),rgba(255,201,74,.12))', borderColor: 'rgba(255,201,74,.6)', color: GOLD } : isNow ? { background: 'linear-gradient(180deg,#4fe3c8,#1f9f8b)', borderColor: '#bff8ec', color: '#04281f' } : { background: 'rgba(8,12,36,.55)', borderColor: 'rgba(255,255,255,.14)', color: locked ? '#b9b2d6' : IVORY };
          return <button key={f} disabled={locked || stage !== 'idle'} onClick={() => setSelected(f)} aria-label={`${f}층`} aria-pressed={sel}
            className={`relative flex min-h-[52px] flex-col items-center justify-center rounded-xl border font-display text-lg ${sel ? 'outline outline-[3px] outline-offset-1 outline-[#ffc94a]' : ''} ${locked ? 'cursor-not-allowed opacity-60' : ''}`} style={style}>
            {f % 5 === 0 && <span aria-hidden className="absolute -right-1 -top-1.5 h-3.5 w-[18px]" style={{ background: locked ? '#8b8fb8' : '#ffc94a', clipPath: 'polygon(0 100%,0 30%,25% 60%,50% 0,75% 60%,100% 30%,100% 100%)' }} />}
            {f}<small className="text-[11px] font-bold leading-none" style={{ fontFamily: 'inherit' }}>{cleared ? formatCheongongSeconds(bestByFloor.get(f)!) : locked ? '잠김' : isNow ? '도전' : ''}</small>
          </button>;
        })}
      </div>; })}
      <p className="mt-2 text-sm font-bold" style={{ color: SOFT }}>아래 층을 통과하면 다음 층이 열려요. 왕관 표시 층(5·10·…·30층)을 통과하면 정복 훈장을 받아요. 31~50층은 다음 버전에서 열려요.</p>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-bold" style={{ color: SOFT }}>{periodLabel ? `${periodLabel} 기록으로 남아요.` : ''}</span>
      <button className="btn-secondary text-sm" onClick={() => { const next = !sound; setSound(next); writeSound(next); }} aria-pressed={sound}>{sound ? '🔊 소리 켬' : '🔇 소리 끔'}</button>
    </div>
  </div>;

  // ------------------------------------------------------------------ 게임 위 덮개
  const overlay = overlayOpen ? createPortal(<>
    <div ref={hostRef} />
    {stage !== 'playing' && <div className="fixed inset-0 z-[2100] flex items-center justify-center p-4" style={{ background: 'radial-gradient(900px 500px at 50% 0%,#232a6a 0%,transparent 65%),#0d1230', color: IVORY, wordBreak: 'keep-all' }}>
      {(stage === 'preparing' || stage === 'countdown') && <div className="text-center">
        {runOfficial && <div className="mb-3 text-lg font-black" style={{ color: GOLD }}>🏅 공인 도전 {runOfficial.opportunity}차</div>}
        <div className="font-display text-3xl" style={{ color: IVORY }}>{runFloor}층 · {MZ.bandOf(runFloor).name}</div>
        <div className="mt-4 font-display text-[96px] leading-none" style={{ color: GOLD, textShadow: '0 4px 0 #6b4a10,0 0 30px rgba(255,201,74,.7)' }}>{stage === 'preparing' ? '…' : countNum}</div>
        <p className="mt-4 text-base font-bold" style={{ color: SOFT }}>{stage === 'preparing' ? '탑의 문을 여는 중이에요.' : '곧 미궁 지도가 열려요. 작전 시간 10초 동안 길을 계획하세요.'}</p>
      </div>}
      {stage === 'submitting' && <div className="text-center"><div className="font-display text-3xl" style={{ color: GOLD }}>기록 확인 중…</div><p className="mt-3 text-base font-bold" style={{ color: SOFT }}>운영국 서버가 이동 기록을 다시 따라가 보고 있어요.</p></div>}
      {stage === 'error' && <Sheet>
        <h2 className="font-display text-3xl" style={{ color: GOLD }}>잠깐만요</h2>
        <p className="mt-2 text-base" style={{ color: IVORY }}>{message ?? '도전을 진행하지 못했어요.'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {pendingSubmitRef.current && <button className="btn-primary flex-1" onClick={() => void submit()}>다시 보내기</button>}
          <button className="btn-secondary flex-1" onClick={() => { close(); void stateQuery.refetch(); }}>탑으로 돌아가기</button>
        </div>
      </Sheet>}
      {stage === 'result' && outcome?.official && <OfficialResultSheet outcome={outcome} official={outcome.official} guard={guard} onLobby={close} />}
      {stage === 'result' && outcome && !outcome.official && <ResultSheet outcome={outcome} guard={guard} maxOpen={maxOpen} isTest={isTest}
        remaining={unlimited ? null : remaining}
        maxClearedBefore={maxCleared}
        onNext={() => { const next = Math.min(maxOpen, outcome.floor + 1); setSelected(next); void startRun(next); }}
        onRetry={() => void startRun(outcome.floor)}
        onLobby={close} />}
    </div>}
  </>, document.body) : null;

  return <>{lobby}{overlay}</>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-white/10 bg-black/25 p-2"><div className="text-xs font-bold" style={{ color: SOFT }}>{label}</div><div className="mt-0.5 whitespace-nowrap font-display text-lg" style={{ color: IVORY }}>{value}</div></div>;
}

function Sheet({ children }: { children: ReactNode }) {
  return <div role="dialog" aria-modal="true" className="w-full max-w-[520px] rounded-[22px] border p-5 shadow-2xl" style={{ background: 'linear-gradient(180deg,#2b3578,#1a2156)', borderColor: 'rgba(143,156,232,.45)' }}>{children}</div>;
}

function ResultSheet({ outcome, guard, maxOpen, isTest, remaining, maxClearedBefore, onNext, onRetry, onLobby }: {
  outcome: { finish: FinishPayload; server: CheongongSubmitResult | null; floor: number };
  guard: boolean; maxOpen: number; isTest: boolean; remaining: number | null; maxClearedBefore: number;
  onNext: () => void; onRetry: () => void; onLobby: () => void;
}) {
  const { finish, server, floor } = outcome;
  const accepted = Boolean(server?.accepted);
  const canPlayMore = remaining === null || remaining > 0;          // 새 층 도전 가능
  const replayFree = accepted || floor <= maxClearedBefore;          // 이 층은 이미 통과 → 재도전 무료
  const canRetry = replayFree || canPlayMore;
  const retryNote = replayFree && remaining !== null ? ' (횟수 차감 없음)' : remaining !== null ? ` (남은 ${remaining}회)` : '';
  const clearMs = Number(server?.official_duration_ms ?? finish.clearMs ?? 0);
  const steps = Number((server?.stats as Record<string, unknown> | null | undefined)?.steps ?? finish.used);
  const par = Number((server?.stats as Record<string, unknown> | null | undefined)?.par ?? finish.par);
  const extra = steps - par;
  const conquer = accepted && floor % 5 === 0 && server?.first_clear_this_period;
  const failTitle = finish.result === 'TIME' ? '시간이 다 됐어요' : finish.result === 'STEPS' ? '걸음을 다 썼어요' : finish.result === 'QUIT' ? '도전을 멈췄어요' : '공식 기록으로 인정되지 않았어요';
  const disabled = guard;
  return <Sheet>
    {accepted ? <>
      <h2 className="font-display text-3xl" style={{ color: GOLD }}>{floor}층 통과!</h2>
      <div className="my-2 font-display text-6xl leading-none" style={{ color: GOLD }}>{formatCheongongSeconds(clearMs)}</div>
      <p className="text-base" style={{ color: IVORY }}><b>{steps}걸음</b> 사용 · 가장 짧은 길은 <b>{par}걸음</b>{extra <= 0 ? <> — <b style={{ color: GOLD }}>완벽한 길!</b></> : ` — ${extra}걸음 돌아갔어요`}</p>
      <p className="mt-1 text-base" style={{ color: IVORY }}>{isTest ? '사전 테스트 기록이라 순위에는 들어가지 않아요.' : server?.first_clear_this_period ? '이번 달 이 층 첫 통과 기록이에요.' : server?.new_best ? '이 층 최고 기록을 새로 썼어요!' : server?.previous_best_ms ? `이 층 최고 기록은 ${formatCheongongSeconds(server.previous_best_ms)}예요.` : ''}</p>
      {conquer && <div className="mt-3 flex items-center gap-3 rounded-2xl border p-3" style={{ borderColor: '#ffc94a', background: 'radial-gradient(circle at 20% 30%,rgba(255,231,163,.35),rgba(255,201,74,.12))' }}>
        <svg viewBox="0 0 54 44" className="h-11 w-14 shrink-0" aria-hidden><path d="M3 40V12l12 12L27 2l12 22 12-12v28z" fill="#ffc94a" stroke="#7a4f08" strokeWidth="3" strokeLinejoin="round" /><circle cx="27" cy="30" r="5" fill="#ff5d6c" /></svg>
        <div><b className="block font-display text-2xl" style={{ color: GOLD }}>{floor}층 정복!</b><span style={{ color: IVORY }}>이번 달 {floor}층 정복 훈장을 받았어요.</span></div>
      </div>}
      {floor >= maxOpen && <p className="mt-2 text-base font-bold" style={{ color: GOLD }}>지금 열린 마지막 층({maxOpen}층)을 통과했어요! 이제 기록을 줄여 보세요.</p>}
    </> : <>
      <h2 className="font-display text-3xl" style={{ color: GOLD }}>{failTitle}</h2>
      <p className="mt-2 text-base" style={{ color: IVORY }}>
        {finish.result === 'STEPS' ? `정해진 ${finish.steps}걸음 안에 계단에 닿지 못했어요. 작전 시간에 길을 끝까지 따라가 보고 출발해 보세요. ` : ''}
        {finish.result === 'CLEAR' ? `${server?.message ?? '이동 기록을 확인하지 못했어요.'} ` : ''}
        {floor}층은 이번 도전에서 통과하지 못했어요.{remaining !== null && !replayFree ? ` 오늘 남은 새 층 도전은 ${remaining}회예요.` : ''}
      </p>
    </>}
    <div className="mt-4 flex flex-wrap gap-2">
      {accepted && floor < maxOpen && canPlayMore && <button disabled={disabled} className="btn-primary flex-[1_1_220px] text-lg" onClick={onNext}>{floor + 1}층 도전{remaining !== null ? ` (남은 ${remaining}회)` : ''}</button>}
      {canRetry && (!accepted || floor >= maxOpen || !canPlayMore) && <button disabled={disabled} className="btn-primary flex-[1_1_220px] text-lg" onClick={onRetry}>{accepted ? `${floor}층 기록 줄이기` : `${floor}층 다시 도전`}{retryNote}</button>}
      {accepted && floor < maxOpen && canPlayMore && <button disabled={disabled} className="btn-secondary flex-[1_1_120px]" onClick={onRetry}>{floor}층 기록 줄이기 (횟수 차감 없음)</button>}
      {accepted && floor < maxOpen && !canPlayMore && !isTest && <p className="w-full text-sm font-bold" style={{ color: SOFT }}>오늘 새 층 도전은 모두 썼어요. {floor + 1}층은 내일 도전할 수 있어요. 통과한 층은 계속 도전할 수 있어요.</p>}
      <button disabled={disabled} className="btn-secondary flex-[1_1_120px]" onClick={onLobby}>탑으로 돌아가기</button>
    </div>
  </Sheet>;
}

/** 공인 도전 카드: 층 고르기 + 기준까지 필요한 시간 + 남은 기회. */
function OfficialCard({ state, isLoading, disabled, maxOpen, onStart }: { state: ArcadeVerificationState; isLoading: boolean; disabled: boolean; maxOpen: number; onStart: (floor: number, opportunity: number) => void }) {
  const threshold = state.verification_threshold ?? null;
  // 일반 기록이 있으면 그 층만 다시 도전하고, 없으면 1~5층에서 고른다(서버 규칙과 같음)
  const best = decodeCheongongScore(state.provisional_score);
  const maxAttempts = state.max_attempts ?? 3;
  const attempts = (state.attempts ?? []).filter((row) => row.status !== 'RESTORED' && row.status !== 'TECHNICAL_CANCELLED');
  const [picked, setPicked] = useState(1);
  const floor = best ? best.floor : Math.min(maxOpen, picked);
  const limit = MZ.recipe(floor).limit;
  const need = verificationNeedMs(floor, limit, threshold);
  const consumed = new Set(attempts.filter((row) => row.consumed).map((row) => row.opportunity_number));
  const opportunity = Array.from({ length: maxAttempts }, (_, i) => i + 1).find((n) => !consumed.has(n)) ?? maxAttempts;
  const activeRun = state.active_run_id ?? null;
  const finished = state.session_status === 'COMPLETED';
  const goal = !best || need === null
    ? '이번 달 일반 기록이 없어서 기준 시간이 없어요. 3번 중 가장 좋은 기록이 공인 기록이 돼요.'
    : need >= limit ? `${floor}층을 제한 시간(${limit / 1000}초) 안에 통과하면 원래 기록 ${formatCheongongSeconds(best.clearMs)}가 공인돼요.`
    : `${floor}층을 ${formatCheongongSeconds(need)} 안에 통과하면 원래 기록 ${formatCheongongSeconds(best.clearMs)}가 공인돼요.`;
  return <section className="rounded-card-md border p-4 sm:p-5" style={{ borderColor: 'rgba(255,201,74,.65)', background: 'linear-gradient(180deg,rgba(122,84,16,.55),rgba(40,30,70,.85))', color: IVORY }}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="font-display text-2xl" style={{ color: GOLD }}>🏅 천공 미궁 공인 도전</h3>
        <p className="mt-1 text-sm font-bold" style={{ color: IVORY }}>{state.period_name ?? '이번 달'} 기록을 운영국이 공인하는 도전이에요. 모두 {maxAttempts}번씩 도전할 수 있어요.</p>
      </div>
      <span className="rounded-pill border border-white/20 bg-black/30 px-3 py-1 text-sm font-black" style={{ color: GOLD }}>남은 기회 {state.remaining_attempts ?? 0}회</span>
    </div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <Stat label="이번 달 일반 최고 기록" value={state.has_provisional_record === false ? '없음' : formatCheongongScore(state.provisional_score)} />
      <Stat label="인증 기준" value={!best || need === null ? '3번 중 최고 기록' : `${floor}층 · ${formatCheongongSeconds(need)} 이내`} />
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">{Array.from({ length: maxAttempts }, (_, i) => {
      const row = [...attempts].reverse().find((entry) => entry.opportunity_number === i + 1);
      const good = Boolean(row?.valid_run && row.official_score !== null && (threshold === null || Number(row.official_score) >= threshold));
      return <div key={i} className="rounded-xl border bg-black/25 p-2 text-center" style={{ borderColor: good ? '#ffc94a' : 'rgba(255,255,255,.18)' }}>
        <div className="text-sm font-black" style={{ color: IVORY }}>{i + 1}차</div>
        <div className="mt-0.5 text-sm font-bold" style={{ color: good ? GOLD : SOFT }}>{!row ? '아직 안 함' : row.status !== 'TERMINAL' ? '진행 중' : row.valid_run ? formatCheongongScore(row.official_score) : '통과 못 함'}</div>
      </div>;
    })}</div>
    {state.success_achieved && <p className="mt-3 rounded-xl border p-3 text-sm font-bold" style={{ borderColor: '#ffc94a', color: GOLD, background: 'rgba(0,0,0,.25)' }}>인증 기준을 넘었어요! 이번 달 최고 기록이 공인돼요.{!finished && (state.remaining_attempts ?? 0) > 0 ? ' 남은 기회로 더 좋은 기록에 도전할 수 있어요.' : ''}</p>}
    {finished ? <p className="mt-3 text-sm font-bold" style={{ color: IVORY }}>공인 도전을 모두 마쳤어요. 최종 순위는 운영국이 확정하면 정해져요.</p> : activeRun ? <p className="mt-3 rounded-xl border border-white/25 bg-black/30 p-3 text-sm font-bold" style={{ color: IVORY }}>끝나지 않은 공인 도전이 있어요. 게임 화면이 사라졌다면 운영국에 ‘기술 취소’를 요청하세요. 이번 기회는 줄지 않아요.</p> : <>
      {!best && <>
        <div className="mt-4 text-sm font-black" style={{ color: IVORY }}>도전할 층 고르기 · 1층~5층</div>
        <div className="mt-2 grid grid-cols-5 gap-1.5">{[1, 2, 3, 4, 5].map((f) => <button key={f} type="button" aria-pressed={f === floor} aria-label={`공인 도전 ${f}층`} disabled={disabled} onClick={() => setPicked(f)} className="min-h-[44px] rounded-lg border font-display text-lg"
          style={f === floor ? { background: '#ffc94a', borderColor: '#fff1b8', color: '#3a2300' } : { background: 'rgba(8,12,36,.6)', borderColor: 'rgba(255,201,74,.55)', color: GOLD }}>{f}</button>)}</div>
      </>}
      <p className="mt-3 text-base font-bold" style={{ color: GOLD }}>{goal}</p>
      {best && !state.success_achieved && <p className="mt-1 text-sm font-bold" style={{ color: IVORY }}>기준보다 늦게 통과하면 그 기록이 대신 남고, 3번 모두 통과하지 못하면 이번 달 공인 기록이 없어요.</p>}
      <p className="mt-1 text-sm font-bold" style={{ color: IVORY }}>매번 처음 보는 미로가 나와요. 시작하면 기회 1번을 쓰고, 도중에 그만두거나 창을 닫아도 돌아오지 않아요.</p>
      <button className="btn-primary mt-3 w-full text-lg" disabled={disabled || isLoading || !state.can_attempt || !state.session_id} onClick={() => onStart(floor, opportunity)}>{isLoading ? '공인 도전 확인 중…' : state.can_attempt ? `${floor}층 공인 도전 시작 (${opportunity}차)` : '지금은 공인 도전을 시작할 수 없어요'}</button>
    </>}
  </section>;
}

function OfficialResultSheet({ outcome, official, guard, onLobby }: { outcome: { finish: FinishPayload; server: CheongongSubmitResult | null; floor: number }; official: OfficialRun; guard: boolean; onLobby: () => void }) {
  const { finish, server, floor } = outcome;
  const accepted = Boolean(server?.accepted);
  const clearMs = Number(server?.official_duration_ms ?? finish.clearMs ?? 0);
  const passed = accepted && (official.threshold === null || Number(server?.official_score ?? 0) >= official.threshold);
  const left = Math.max(0, official.maxAttempts - Number(server?.verification_capture?.consumed_attempts ?? official.opportunity));
  const failTitle = finish.result === 'TIME' ? '시간이 다 됐어요' : finish.result === 'STEPS' ? '걸음을 다 썼어요' : finish.result === 'QUIT' ? '도전을 멈췄어요' : '공인 기록으로 인정되지 않았어요';
  return <Sheet>
    <div className="text-base font-black" style={{ color: GOLD }}>🏅 공인 도전 {official.opportunity}차</div>
    {accepted ? <>
      <h2 className="mt-1 font-display text-3xl" style={{ color: GOLD }}>{floor}층 통과!</h2>
      <div className="my-2 font-display text-6xl leading-none" style={{ color: GOLD }}>{formatCheongongSeconds(clearMs)}</div>
      <p className="text-base font-bold" style={{ color: IVORY }}>{official.threshold === null ? '공인 기록 후보로 저장했어요.' : passed ? '기준 시간 안에 통과했어요! 이번 달 최고 기록이 공인돼요.' : `인증 기준은 ${formatCheongongThreshold(official.threshold)}예요. 조금 늦었어요.`}</p>
    </> : <>
      <h2 className="mt-1 font-display text-3xl" style={{ color: GOLD }}>{failTitle}</h2>
      <p className="mt-2 text-base" style={{ color: IVORY }}>{finish.result === 'CLEAR' ? `${server?.message ?? '이동 기록을 확인하지 못했어요.'} ` : ''}{floor}층은 이번에 통과하지 못했어요.</p>
    </>}
    <p className="mt-2 text-base font-bold" style={{ color: IVORY }}>{left > 0 ? `남은 기회는 ${left}번이에요.` : '공인 도전 기회를 모두 썼어요.'}</p>
    <button disabled={guard} className="btn-primary mt-4 w-full text-lg" onClick={onLobby}>{left > 0 ? '돌아가서 다시 도전하기' : '탑으로 돌아가기'}</button>
  </Sheet>;
}
