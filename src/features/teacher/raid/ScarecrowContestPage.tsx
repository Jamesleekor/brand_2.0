// SCARECROW_CONTEST_V1_20261224 — 천하제일 허수아비 때리기 대회: 교사 진행 + 교실 중계 화면 (/teacher/raid/scarecrow-contest)
// 이 화면을 그대로 큰 화면에 띄워 진행한다. 라운드가 열려 있는 동안에는 순위와 기록만 보이고, 편성은 마감 뒤에 공개된다.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import { scarecrowContestRpc, type ContestAction, type ContestState } from '@/lib/rpc/scarecrow_contest_rpc';
import { fetchSimCharacters } from '@/features/raid/squad/raidSimRoom';
import { SQUAD_ELEMENT_LABELS } from '@/features/raid/squad/raidSquadModel';
import {
  GuildLogo, RoundResults, StandingsTable, clockText, elementArt, elementName, recordText, standingsOf, useContestRemaining,
} from '@/features/raid/squad/ScarecrowContest';

const ALL: RaidElement[] = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];
const GROUND: Record<RaidElement, string> = { EARTH: '#74471c', WATER: '#1c63d6', FIRE: '#b3260e', WIND: '#14804f', LIGHT: '#2a251b', DARK: '#452a7e' };
const KEY = ['scarecrow-contest-teacher'];

function shuffled(list: RaidElement[]) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export default function ScarecrowContestPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery<ContestState | null>({
    queryKey: KEY,
    queryFn: () => scarecrowContestRpc.teacherState(supabase),
    refetchInterval: (q) => (q.state.data && q.state.data.phase !== 'FINISHED' ? 3000 : false),
    retry: 1,
  });
  const charsQuery = useQuery({ queryKey: ['raid-sim-characters'], queryFn: () => fetchSimCharacters(supabase), staleTime: 5 * 60_000 });
  const byId = useMemo(() => new Map((charsQuery.data ?? []).map((c) => [c.character_id, c])), [charsQuery.data]);
  const state = query.data ?? null;
  const remaining = useContestRemaining(state);
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 시간이 다 되면 바로 마감 결과를 읽는다
  useEffect(() => {
    if (state?.phase !== 'OPEN' || remaining > 0) return;
    const timer = window.setTimeout(() => { void queryClient.invalidateQueries({ queryKey: KEY }); }, 600);
    return () => window.clearTimeout(timer);
  }, [state?.phase, state?.server_now, remaining, queryClient]);

  const run = async (job: () => Promise<ContestState | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await job();
      await queryClient.cancelQueries({ queryKey: KEY });
      queryClient.setQueryData(KEY, next);
      setSetup(false);
    } catch (e) { setError(e instanceof Error ? e.message : '처리하지 못했어요.'); } finally { setBusy(false); }
  };
  const control = (action: ContestAction, confirmText?: string) => {
    if (!state || (confirmText && !window.confirm(confirmText))) return;
    void run(() => scarecrowContestRpc.teacherControl(supabase, state.id, action));
  };

  if (query.isLoading) return <Shell><p className="m-auto text-xl font-black">대회를 불러오는 중…</p></Shell>;
  if (query.isError) {
    const missing = query.error instanceof Error && query.error.message === 'CONTEST_NOT_INSTALLED';
    return (
      <Shell>
        <div className="m-auto max-w-xl space-y-4 p-6 text-center">
          <p className="text-2xl font-black">{missing ? '대회 기능이 아직 서버에 설치되지 않았어요.' : '대회를 불러오지 못했어요.'}</p>
          <p className="text-base text-slate-300">{missing ? 'Supabase에서 SCARECROW_CONTEST_V1 SQL을 한 번 실행한 뒤 다시 열어 주세요.' : (query.error instanceof Error ? query.error.message : '')}</p>
          <Btn onClick={() => void query.refetch()}>다시 불러오기</Btn>
        </div>
      </Shell>
    );
  }
  if (!state || setup) {
    return <Shell><SetupForm busy={busy} error={error} onBack={() => (state ? setSetup(false) : navigate('/teacher/raid'))} onCreate={(els, sec, hp) => void run(() => scarecrowContestRpc.teacherCreate(supabase, els, sec, hp, 5))} /></Shell>;
  }

  const round = state.rounds.find((r) => r.round_no === state.current_round) ?? null;
  const last = state.current_round >= state.total_rounds;
  const guildOf = new Map(state.guilds.map((g) => [g.id, g]));
  const champions = standingsOf(state).filter((s) => s.rank === 1 && s.total > 0);

  return (
    <Shell ground={state.phase === 'OPEN' && round ? GROUND[round.element] : undefined}>
      <header className="flex flex-none items-center gap-4 px-8 pt-6">
        <h1 className="min-w-0 flex-1 truncate font-display text-4xl text-yellow-200">{state.title}</h1>
        {state.current_round > 0 && state.phase !== 'FINISHED' && <span className="flex-none text-2xl font-black">{state.current_round} / {state.total_rounds} 라운드</span>}
      </header>

      <main className="grid min-h-0 flex-1 content-center gap-8 overflow-y-auto px-8 py-5 lg:grid-cols-2">
        {state.phase === 'READY' && (
          <div className="space-y-6 text-center lg:col-span-2">
            <div className="flex flex-wrap justify-center gap-2">{ALL.map((e) => <img key={e} src={elementArt(e)} alt="" className="h-44 w-44 object-contain" />)}</div>
            <p className="font-display text-5xl">최강의 스쿼드 편성하기</p>
            <p className="text-2xl font-bold text-slate-200">레이드 관문 → 시뮬레이션 룸으로 들어오세요. 속성은 라운드가 시작되는 순간 공개됩니다.</p>
          </div>
        )}

        {state.phase === 'OPEN' && round && (
          <>
            <section className="flex flex-col items-center justify-center text-center">
              <img src={elementArt(round.element)} alt="" className="h-[38vh] max-h-[420px] object-contain" />
              <div className="font-display text-5xl">{elementName(round.element)} 허수아비</div>
              <div className={`mt-2 font-mono text-[112px] font-black leading-none tabular-nums ${remaining <= 30_000 ? 'text-yellow-200' : ''}`} aria-label="남은 시간">{clockText(remaining)}</div>
            </section>
            <section className="flex flex-col justify-center gap-3">
              <h2 className="text-2xl font-black">실시간 순위 <span className="text-lg font-bold opacity-80">· 때린 횟수 {(state.attempts ?? 0).toLocaleString('ko-KR')}번</span></h2>
              {round.results.map((r) => (
                <div key={r.guild_id} className={`flex items-center gap-4 rounded-2xl px-5 py-3 ${r.rank === 1 ? 'bg-yellow-300 text-[#17130c]' : 'bg-black/45'}`}>
                  <span className="w-16 flex-none font-display text-4xl">{r.rank}위</span>
                  <GuildLogo guild={guildOf.get(r.guild_id)} className="h-14 w-14" />
                  <span className="min-w-0 flex-1 truncate text-3xl font-black">{guildOf.get(r.guild_id)?.name}</span>
                  <span className="flex-none font-mono text-3xl font-black tabular-nums">{recordText(r)}</span>
                </div>
              ))}
              {state.guilds.filter((g) => !round.results.some((r) => r.guild_id === g.id)).map((g) => (
                <div key={g.id} className="flex items-center gap-4 rounded-2xl bg-black/25 px-5 py-3">
                  <span className="w-16 flex-none" />
                  <GuildLogo guild={g} className="h-14 w-14" />
                  <span className="min-w-0 flex-1 truncate text-3xl font-black">{g.name}</span>
                  <span className="flex-none text-xl font-bold">기록 없음</span>
                </div>
              ))}
            </section>
          </>
        )}

        {state.phase === 'CLOSED' && round && (
          <>
            <section>
              <h2 className="mb-3 flex items-center gap-3 text-3xl font-black"><img src={elementArt(round.element)} alt="" className="h-16 w-16 object-contain" />{round.round_no}라운드 결과 · {elementName(round.element)}</h2>
              <RoundResults state={state} round={round} characters={byId} big />
            </section>
            <section>
              <h2 className="mb-3 flex h-16 items-center text-3xl font-black">지금까지 합계</h2>
              <StandingsTable state={state} big />
            </section>
          </>
        )}

        {state.phase === 'FINISHED' && (
          <>
            <section className="flex flex-col items-center justify-center gap-4 text-center">
              <p className="font-display text-4xl text-yellow-200">천하제일 길드</p>
              <div className="flex flex-wrap justify-center gap-8">
                {champions.map((c) => (
                  <div key={c.guild.id}><GuildLogo guild={c.guild} className="mx-auto h-64 w-64 text-8xl" /><p className="mt-3 font-display text-6xl">{c.guild.name}</p></div>
                ))}
                {champions.length === 0 && <p className="text-2xl">기록이 없어요.</p>}
              </div>
            </section>
            <section className="flex flex-col justify-center"><h2 className="mb-3 text-3xl font-black">최종 순위</h2><StandingsTable state={state} big /></section>
          </>
        )}
      </main>

      <footer className="flex flex-none flex-wrap items-center gap-2 border-t border-white/15 bg-black/40 px-6 py-3">
        <Btn quiet onClick={() => navigate('/teacher/raid')}>← 레이드</Btn>
        {error && <span role="alert" className="text-base font-black text-rose-200">{error}</span>}
        <span className="flex-1" />
        {state.phase === 'OPEN' && <Btn quiet disabled={busy} onClick={() => control('EXTEND')}>1분 늘리기</Btn>}
        {state.phase === 'OPEN' && <Btn disabled={busy} onClick={() => control('CLOSE', '남은 시간과 상관없이 이 라운드를 지금 마감할까요?')}>라운드 마감</Btn>}
        {(state.phase === 'READY' || state.phase === 'CLOSED') && !last && <Btn disabled={busy} onClick={() => control('NEXT')}>{state.current_round + 1}라운드 시작</Btn>}
        {state.phase === 'CLOSED' && <Btn quiet={!last} disabled={busy} onClick={() => control('FINISH', last ? undefined : '아직 남은 라운드가 있어요. 여기서 대회를 끝낼까요?')}>{last ? '최종 결과 발표' : '대회 끝내기'}</Btn>}
        {state.phase === 'FINISHED' && <Btn disabled={busy} onClick={() => setSetup(true)}>새 대회 만들기</Btn>}
        <Btn quiet disabled={busy} onClick={() => control('DELETE', '이 대회와 모든 기록을 지울까요? 되돌릴 수 없어요.')}>대회 지우기</Btn>
      </footer>
    </Shell>
  );
}

function Shell({ children, ground = '#0a1626' }: { children: ReactNode; ground?: string }) {
  return <div className="flex h-[100dvh] flex-col text-white transition-colors duration-700" style={{ background: ground }}>{children}</div>;
}

function Btn({ children, onClick, disabled, quiet = false }: { children: ReactNode; onClick: () => void; disabled?: boolean; quiet?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={`min-h-[46px] rounded-xl px-5 text-base font-black disabled:opacity-50 ${quiet ? 'border border-white/35 bg-black/30 text-white' : 'bg-[#ffd84a] text-[#17130c]'}`}>{children}</button>;
}

function SetupForm({ busy, error, onBack, onCreate }: { busy: boolean; error: string | null; onBack: () => void; onCreate: (elements: RaidElement[], roundSeconds: number, hp: number) => void }) {
  const [elements, setElements] = useState<RaidElement[]>(() => shuffled(ALL));
  // SCARECROW_CONTEST_TIME_20261224 — 라운드 시간 직접 입력(분·초). 서버가 받는 범위: 30초 ~ 60분
  const [minText, setMinText] = useState('5');
  const [secText, setSecText] = useState('0');
  const roundSeconds = (Number(minText) || 0) * 60 + (Number(secText) || 0);
  const timeOk = roundSeconds >= 30 && roundSeconds <= 3600;
  const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 2);
  const duration = (sec: number) => [Math.floor(sec / 60) > 0 ? `${Math.floor(sec / 60)}분` : '', sec % 60 > 0 ? `${sec % 60}초` : ''].filter(Boolean).join(' ') || '0분';
  const [hp, setHp] = useState(2_000_000);
  const chip = (on: boolean) => `min-h-[46px] rounded-xl border px-4 text-base font-black ${on ? 'border-[#ffd84a] bg-[#ffd84a] text-[#17130c]' : 'border-white/30 bg-black/30'}`;
  return (
    <div className="m-auto w-full max-w-3xl space-y-6 overflow-y-auto p-6">
      <div>
        <h1 className="font-display text-3xl text-yellow-200">천하제일 허수아비 때리기 대회 준비</h1>
        <p className="mt-1 text-base text-slate-300">라운드 순서가 보이니, 학생들이 화면을 보기 전에 만들어 두세요.</p>
      </div>
      <section className="space-y-2">
        <div className="flex items-center gap-3"><h2 className="text-lg font-black">라운드 순서 ({elements.length}라운드)</h2><button type="button" onClick={() => setElements((v) => shuffled(v))} className="min-h-[40px] rounded-lg border border-white/30 px-3 text-sm font-black">순서 섞기</button></div>
        <div className="flex flex-wrap gap-2">
          {elements.map((e, i) => (
            <button key={e} type="button" onClick={() => setElements((v) => (v.length > 1 ? v.filter((x) => x !== e) : v))} className="flex items-center gap-2 rounded-xl px-3 py-2 text-base font-black" style={{ background: GROUND[e] }} title="누르면 빠져요">
              {i + 1}. <img src={elementArt(e)} alt="" className="h-10 w-10 object-contain" /> {SQUAD_ELEMENT_LABELS[e]} ✕
            </button>
          ))}
          {ALL.filter((e) => !elements.includes(e)).map((e) => (
            <button key={e} type="button" onClick={() => setElements((v) => [...v, e])} className="rounded-xl border border-dashed border-white/40 px-4 py-2 text-base font-black text-slate-200">+ {SQUAD_ELEMENT_LABELS[e]}</button>
          ))}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-black">한 라운드 시간</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input id="contest-min" inputMode="numeric" aria-label="라운드 시간(분)" value={minText} onChange={(e) => setMinText(digits(e.target.value))} onFocus={(e) => e.target.select()} className="h-[52px] w-20 rounded-xl border-2 border-[#ffd84a] bg-black/40 text-center text-2xl font-black text-white" />
          <label htmlFor="contest-min" className="text-lg font-black">분</label>
          <input id="contest-sec" inputMode="numeric" aria-label="라운드 시간(초)" value={secText} onChange={(e) => setSecText(digits(e.target.value))} onFocus={(e) => e.target.select()} className="h-[52px] w-20 rounded-xl border-2 border-[#ffd84a] bg-black/40 text-center text-2xl font-black text-white" />
          <label htmlFor="contest-sec" className="text-lg font-black">초</label>
        </div>
        <div className="flex flex-wrap gap-2">{[3, 5, 7, 10, 12, 15, 20].map((m) => <button key={m} type="button" aria-pressed={m * 60 === roundSeconds} onClick={() => { setMinText(String(m)); setSecText('0'); }} className={chip(m * 60 === roundSeconds)}>{m}분</button>)}</div>
        {!timeOk && <p role="alert" className="text-base font-black text-rose-200">라운드 시간은 30초부터 60분까지 정할 수 있어요.</p>}
      </section>
      <section className="space-y-2"><h2 className="text-lg font-black">허수아비 체력</h2><div className="flex flex-wrap gap-2">{[[1_000_000, '100만'], [2_000_000, '200만'], [3_000_000, '300만'], [5_000_000, '500만']].map(([v, l]) => <button key={v} type="button" aria-pressed={v === hp} onClick={() => setHp(Number(v))} className={chip(v === hp)}>{l}</button>)}</div>
        <p className="text-sm text-slate-300">체력이 높을수록 전투가 길어져서, 시간이 지날수록 강해지는 편린이 유리해져요.</p></section>
      <p className="text-lg font-black text-cyan-100">라운드 시간만 모두 {duration(elements.length * roundSeconds)}입니다. 결과를 보는 시간은 따로 잡아 주세요.</p>
      {error && <p role="alert" className="text-base font-black text-rose-200">{error}</p>}
      <div className="flex gap-3"><Btn quiet onClick={onBack}>← 돌아가기</Btn><Btn disabled={busy || !timeOk} onClick={() => onCreate(elements, roundSeconds, hp)}>대회 만들기</Btn></div>
    </div>
  );
}
