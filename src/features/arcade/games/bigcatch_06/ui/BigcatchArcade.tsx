import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import type { ArcadeVerificationState } from '@/lib/rpc/arcade_rpc';
import { SP, SPOTS, sizeOf } from '@/features/arcade/games/bigcatch_06/bigcatchEngine';
import { fishThumb, seaImage } from '@/features/arcade/games/bigcatch_06/bigcatchAssets';
import { mountBigcatch } from '@/features/arcade/games/bigcatch_06/bigcatchGame';
import { createBigcatchApi, formatBigcatchScore, type BigcatchState } from '@/features/arcade/games/bigcatch_06/bigcatchRpc';

/**
 * GAME 6 월척의 바다 — 학생 화면.
 * 일반 플레이: 하루 떡밥 30개, 기록은 이번 달 도감 점수. 공인 도전: 떡밥 15개로 단 한 번(일반 기록과 별개).
 * 게임 본체는 전체 화면(Shadow DOM)으로 열리고, 이 컴포넌트는 입구와 공인 도전 카드를 맡는다.
 */
const IVORY = '#fff6e3';
const GOLD = '#ffe7a3';
const TOTAL = Object.keys(SP).length;
const fishName = (k: string): string => (SP as Record<string, { n: string }>)[k]?.n ?? '물고기';
const sizeText = (k: string, q: number) => { const mm = Number(sizeOf(k, q)); return mm >= 10000 ? `${(mm / 1000).toFixed(1)}m` : `${(mm / 10).toFixed(1)}cm`; };
const seaName = (z: number): string => (SPOTS as Array<{ n: string } | null>)[z]?.n ?? '';

interface Props {
  studentId: number | null;
  /** 운영국이 연 공인 도전 상태. 없으면 카드를 숨긴다. */
  verification?: ArcadeVerificationState | null;
  onRecorded: () => void;
}

export function BigcatchArcade({ studentId, verification = null, onRecorded }: Props) {
  const queryClient = useQueryClient();
  const api = useMemo(() => createBigcatchApi(supabase), []);
  const [play, setPlay] = useState<'sea' | 'rank' | null>(null);
  const stateQuery = useQuery({
    queryKey: ['arcade', 'bigcatch', 'state', studentId],
    enabled: Boolean(studentId) && play === null,
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () => api.getState(),
  });
  const close = useCallback(() => {
    setPlay(null);
    void queryClient.invalidateQueries({ queryKey: ['arcade', 'bigcatch', 'state'] });
    void queryClient.invalidateQueries({ queryKey: ['wallet'] });
    onRecorded();
  }, [onRecorded, queryClient]);
  const state = stateQuery.data ?? null;
  const official = verification?.available ? verification : null;

  return <div className="mt-5 space-y-4" style={{ color: IVORY, wordBreak: 'keep-all' }}>
    {official && <OfficialCard state={official} open={state?.challenge && !state.challenge.practice ? state.challenge : null} onStart={() => setPlay('rank')} />}
    {stateQuery.isLoading && <p className="rounded-card-md border border-white/20 bg-black/30 p-4 text-sm font-bold">바다 소식을 불러오고 있어요…</p>}
    {stateQuery.isError && <div className="rounded-card-md border border-danger/50 bg-danger/10 p-4"><p className="text-sm font-bold text-white">{stateQuery.error instanceof Error ? stateQuery.error.message : '바다 소식을 불러오지 못했어요.'}</p><button className="btn-primary mt-3" onClick={() => void stateQuery.refetch()}>다시 불러오기</button></div>}
    {state && <Harbor state={state} onPlay={() => setPlay('sea')} />}
    {play && createPortal(<GameHost api={api} sessionId={official?.session_id ?? null} canChallenge={Boolean(official?.can_attempt)} openRank={play === 'rank'} onExit={close} onRecorded={onRecorded} />, document.body)}
  </div>;
}

function Harbor({ state, onPlay }: { state: BigcatchState; onPlay: () => void }) {
  const voyage = state.voyage;
  const status = state.done ? '오늘 항해는 마쳤어요. 내일 새 시세로 다시 만나요!'
    : voyage?.old ? '지난 항해에서 잡은 물고기가 어창에 있어요. 팔고 나면 새로 출항할 수 있어요.'
    : voyage ? `${seaName(voyage.sea)} 항해 중이에요. 떡밥 ${voyage.bait}개, 물고기 ${voyage.fish.length}마리.`
    : '오늘의 시세를 보고 바다를 골라 출항해요. 떡밥은 하루 30개예요.';
  return <section className="overflow-hidden rounded-card-md border border-[#7fd3ea]/50 bg-[#0c3350]">
    <div className="relative h-36 sm:h-48"><img src={seaImage(voyage ? voyage.sea : 0)} alt="" className="h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-[#0c3350] to-transparent" /></div>
    <div className="-mt-10 relative p-4 sm:p-5">
      {state.is_test && <p className="mb-3 rounded-xl border border-[#7fd3ea]/60 bg-black/40 p-3 text-sm font-bold" style={{ color: IVORY }}>테스트요원 모드예요. 하루에 여러 번 항해할 수 있고, 항해사 세 명을 모두 태워 볼 수 있어요. 기록은 순위와 시세에 들어가지 않지만 골드는 실제로 움직여요.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="이번 달 도감 점수" value={`${state.month_score.toLocaleString('ko-KR')}점`} strong />
        <Stat label="이번 달 어종" value={`${Object.keys(state.month).length} / ${TOTAL}종`} />
        <Stat label="내 도감" value={`${Object.keys(state.dex).length} / ${TOTAL}종`} />
        <Stat label="가진 골드" value={Number(state.gold).toLocaleString('ko-KR')} />
      </div>
      <p className="mt-3 text-base font-bold" style={{ color: IVORY }}>{status}</p>
      <button className="btn-primary mt-3 w-full text-lg sm:w-auto sm:px-10" onClick={onPlay}>{state.done ? '항구 둘러보기' : voyage?.old ? '항구로 가서 팔기' : voyage ? '이어서 낚시하기' : '바다로 가기'}</button>
      {(state.big || state.rich) && <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {state.big && <div className="flex items-center gap-3 rounded-xl border border-white/20 bg-black/30 p-3"><img src={fishThumb(state.big.k)} alt="" className="h-12 w-16 object-contain" /><div><div className="text-sm font-black" style={{ color: GOLD }}>이번 달 우리 반 최대어</div><div className="text-sm font-bold text-white">{state.big.name} · {fishName(state.big.k)} {sizeText(state.big.k, state.big.q)}</div></div></div>}
        {state.rich && <div className="flex items-center gap-3 rounded-xl border border-white/20 bg-black/30 p-3"><span className="text-3xl" aria-hidden>🪙</span><div><div className="text-sm font-black" style={{ color: GOLD }}>이번 달 하루 최고 판매</div><div className="text-sm font-bold text-white">{state.rich.name} · {Number(state.rich.net).toLocaleString('ko-KR')}골드</div></div></div>}
      </div>}
    </div>
  </section>;
}

function OfficialCard({ state, open, onStart }: { state: ArcadeVerificationState; open: { used: number; total: number; sea: number } | null; onStart: () => void }) {
  const done = state.session_status === 'COMPLETED';
  const last = [...(state.attempts ?? [])].reverse().find((row) => row.status === 'TERMINAL' && row.valid_run && row.official_score !== null);
  return <section className="rounded-card-md border p-4 sm:p-5" style={{ borderColor: 'rgba(255,201,74,.65)', background: 'linear-gradient(180deg,rgba(122,84,16,.55),rgba(16,46,80,.9))' }}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-display text-2xl" style={{ color: GOLD }}>🏅 월척의 바다 공인 도전</h3><p className="mt-1 text-sm font-bold" style={{ color: IVORY }}>{state.period_name ?? '이번 달'} 순위를 정하는 도전이에요. 바다 한 곳에서 떡밥 15개로, 기회는 단 한 번이에요.</p></div>
      <span className="rounded-pill border border-white/20 bg-black/30 px-3 py-1 text-sm font-black" style={{ color: GOLD }}>{done ? '도전 완료' : open ? '진행 중' : '남은 기회 1회'}</span>
    </div>
    <ul className="mt-3 grid gap-2 text-sm font-bold sm:grid-cols-3" style={{ color: IVORY }}><li className="rounded-xl bg-black/25 p-3">모두 같은 샛별 낚싯대를 써요. 항해사 능력은 적용되지 않아요.</li><li className="rounded-xl bg-black/25 p-3">같은 바다를 고른 친구는 모두 같은 물고기 15마리를 만나요. 순서만 달라요.</li><li className="rounded-xl bg-black/25 p-3">평소 기록과는 별개예요. 도감 점수가 낮아도 1위가 될 수 있어요.</li></ul>
    {done ? <p className="mt-3 rounded-xl border border-[#ffc94a] bg-black/25 p-3 text-base font-black" style={{ color: GOLD }}>{last ? `내 공인 기록 ${formatBigcatchScore(last.official_score)}. ` : ''}최종 순위는 운영국이 확정하면 정해져요.</p>
      : <button className="btn-primary mt-4 w-full text-lg" disabled={!open && !state.can_attempt} onClick={onStart}>{open ? `이어서 도전 (떡밥 ${15 - open.used}개, 지금 ${open.total.toLocaleString('ko-KR')}점)` : '공인 도전 하러 가기'}</button>}
  </section>;
}

function Stat({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className="rounded-xl border border-white/15 bg-black/35 p-3"><div className="text-sm font-bold" style={{ color: IVORY }}>{label}</div><div className="mt-0.5 font-display text-xl" style={{ color: strong ? GOLD : '#fff' }}>{value}</div></div>;
}

interface HostProps { api: ReturnType<typeof createBigcatchApi>; sessionId: number | null; canChallenge: boolean; openRank: boolean; onExit: () => void; onRecorded: () => void }
function GameHost({ api, sessionId, canChallenge, openRank, onExit, onRecorded }: HostProps) {
  const ref = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onExit, onRecorded });
  callbacks.current = { onExit, onRecorded };
  const first = useRef({ sessionId, canChallenge, openRank }); // 도전 중에 카드 상태가 바뀌어도 게임을 다시 열지 않는다
  useEffect(() => {
    if (!ref.current) return undefined;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const font = document.getElementById('bigcatch-font') ?? Object.assign(document.createElement('link'), { id: 'bigcatch-font', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Jua&family=Noto+Sans+KR:wght@500;700&display=swap' });
    if (!font.isConnected) document.head.appendChild(font);
    const unmount = mountBigcatch(ref.current, api, { ...first.current, onExit: () => callbacks.current.onExit(), onRecorded: () => callbacks.current.onRecorded() });
    return () => { unmount(); document.body.style.overflow = overflow; };
  }, [api]);
  return <div ref={ref} />;
}
