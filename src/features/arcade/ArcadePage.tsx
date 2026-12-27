import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader, LoadingSpinner } from '@/components/shared/components';
import { FocusReactionGame, type FocusPlaySummary } from '@/features/arcade/FocusReactionGame';
import { PureReactionGame, type PureReactionPlaySummary } from '@/features/arcade/PureReactionGame';
import { StarlinkGame, type StarlinkPlaySummary } from '@/features/arcade/games/starlink_04/ui/StarlinkGame';
import { TikatukaGame } from '@/features/arcade/tikatuka/ui/TikatukaGame';
import { CheongongArcade } from '@/features/arcade/games/cheongong_05/ui/CheongongArcade';
import { CHEONGONG_CODE, formatCheongongScore } from '@/features/arcade/games/cheongong_05/cheongongRpc';
import { BigcatchArcade } from '@/features/arcade/games/bigcatch_06/ui/BigcatchArcade';
import { BIGCATCH_CODE, bigcatchPoints, formatBigcatchScore } from '@/features/arcade/games/bigcatch_06/bigcatchRpc';
import { RakarukaCompetitionPanel } from '@/features/arcade/tikatuka/ui/RakarukaCompetitionPanel';
import { formatReactionAverage } from '@/features/arcade/pure_reaction_engine';
import { arcadeErrorMessage, arcadeStudentRpc, type ArcadeRunBootstrap, type ArcadeRunSubmissionResult, type ArcadeVerificationState, type ArcadeVerificationAttempt, type ArcadeLeaderboardRow, type ArcadeGuildTotalRow } from '@/lib/rpc/arcade_rpc';
import { supabase } from '@/lib/supabase/client';
import { useClassroomId, useStudentId } from '@/stores/auth_store';
import { useClassroomStudentGuilds, type StudentGuildIdentity } from '@/hooks/useStudentGuilds';

const RAKARUKA_CODE = 'rakaruka_03';
const STARLINK_CODE = 'starlink_04';

interface ArcadeGameRow {
  id: number;
  code: string;
  internal_name: string;
  is_active: boolean;
  available_from: string;
  available_until: string | null;
}

interface ArcadePeriodRow {
  id: number;
  period_kind: 'MONTHLY' | 'SEASON';
  display_name: string;
  contribution_year_month: string | null;
  starts_at: string;
  ends_at_exclusive: string;
  status: 'DRAFT' | 'ACTIVE' | 'VERIFICATION' | 'READY_TO_FINALIZE' | 'FINALIZED';
}

export default function ArcadePage() {
  const classroomId = useClassroomId();
  const studentId = useStudentId();
  const { byStudentId: guildsByStudentId } = useClassroomStudentGuilds();
  const queryClient = useQueryClient();
  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);
  const [selectedGameCode, setSelectedGameCode] = useState('focus_reaction_01');
  const [bootstrap, setBootstrap] = useState<ArcadeRunBootstrap | null>(null);
  const [result, setResult] = useState<ArcadeRunSubmissionResult | null>(null);
  const [playSummary, setPlaySummary] = useState<FocusPlaySummary | PureReactionPlaySummary | StarlinkPlaySummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);  const [isCreatingRun, setIsCreatingRun] = useState(false);
  const creatingRunRef = useRef(false);
  const verificationRequestRef = useRef<{ sessionId: number; key: string } | null>(null);
  const [isResultRankingUpdating, setIsResultRankingUpdating] = useState(false);
  const [tikatukaOpen, setTikatukaOpen] = useState(false);
  const [officialRakaruka, setOfficialRakaruka] = useState<{ periodId: number; difficulty: 1|2|3|4|5|6|7|8|9|10; sessionId: number } | null>(null);  const arcadeQuery = useQuery({
    queryKey: ['arcade', 'catalog', classroomId],
    enabled: Boolean(classroomId),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const [games, periods] = await Promise.all([
        supabase.from('arcade_games').select('id,code,internal_name,is_active,available_from,available_until').order('id'),
        supabase.from('arcade_ranking_periods').select('id,period_kind,display_name,contribution_year_month,starts_at,ends_at_exclusive,status').eq('classroom_id', classroomId!).order('starts_at', { ascending: false }),
      ]);
      if (games.error) throw new Error(games.error.message);
      if (periods.error) throw new Error(periods.error.message);
      return { games: (games.data ?? []) as ArcadeGameRow[], periods: (periods.data ?? []) as ArcadePeriodRow[] };
    },
  });

  const visiblePeriods = useMemo(() => (arcadeQuery.data?.periods ?? []).filter((period) => ['ACTIVE', 'VERIFICATION', 'READY_TO_FINALIZE', 'FINALIZED'].includes(period.status)), [arcadeQuery.data?.periods]);
  const selectedPeriod = visiblePeriods.find((period) => period.id === selectedPeriodId) ?? visiblePeriods[0] ?? null;
  // Starlink is listed only when the server says this student may start it now
  // (public window or pre-release test access). Hidden registration stays invisible.
  const starlinkRow = (arcadeQuery.data?.games ?? []).find((entry) => entry.code === STARLINK_CODE && entry.is_active) ?? null;
  const starlinkAccessQuery = useQuery({
    queryKey: ['arcade', 'game-access', studentId, STARLINK_CODE, 'catalog'],
    enabled: Boolean(starlinkRow && studentId),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rpc = await arcadeStudentRpc.getGameAccess(supabase, { p_game_code: STARLINK_CODE });
      if (rpc.success === false) throw new Error(arcadeErrorMessage(rpc));
      return rpc.data;
    },
  });
  const starlinkVisible = Boolean(starlinkRow && starlinkAccessQuery.data && starlinkAccessQuery.data.mode !== 'CLOSED');
  // 천공 미궁 #05도 같은 방식: 공개 기간이거나 사전 테스트 권한이 있을 때만 목록에 보인다.
  const cheongongRow = (arcadeQuery.data?.games ?? []).find((entry) => entry.code === CHEONGONG_CODE && entry.is_active) ?? null;
  const cheongongAccessQuery = useQuery({
    queryKey: ['arcade', 'game-access', studentId, CHEONGONG_CODE, 'catalog'],
    enabled: Boolean(cheongongRow && studentId),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rpc = await arcadeStudentRpc.getGameAccess(supabase, { p_game_code: CHEONGONG_CODE });
      if (rpc.success === false) throw new Error(arcadeErrorMessage(rpc));
      return rpc.data;
    },
  });
  const bigcatchRow = (arcadeQuery.data?.games ?? []).find((entry) => entry.code === BIGCATCH_CODE && entry.is_active) ?? null;
  const bigcatchAccessQuery = useQuery({
    queryKey: ['arcade', 'game-access', studentId, BIGCATCH_CODE, 'catalog'],
    enabled: Boolean(bigcatchRow && studentId),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rpc = await arcadeStudentRpc.getGameAccess(supabase, { p_game_code: BIGCATCH_CODE });
      if (rpc.success === false) throw new Error(arcadeErrorMessage(rpc));
      return rpc.data;
    },
  });
  const bigcatchVisible = Boolean(bigcatchRow && bigcatchAccessQuery.data && bigcatchAccessQuery.data.mode !== 'CLOSED');
  const cheongongVisible = Boolean(cheongongRow && cheongongAccessQuery.data && cheongongAccessQuery.data.mode !== 'CLOSED');
  const playableGames = (arcadeQuery.data?.games ?? []).filter((entry) => entry.is_active && (['focus_reaction_01', 'pure_reaction_02'].includes(entry.code) || (entry.code === STARLINK_CODE && starlinkVisible) || (entry.code === CHEONGONG_CODE && cheongongVisible) || (entry.code === BIGCATCH_CODE && bigcatchVisible)));
  const isRakarukaSelected = selectedGameCode === RAKARUKA_CODE;
  const game = isRakarukaSelected ? null : (playableGames.find((entry) => entry.code === selectedGameCode) ?? playableGames[0] ?? null);  const gameAccessQuery = useQuery({
    queryKey: ['arcade', 'game-access', studentId, game?.code],
    enabled: Boolean(!bootstrap && !isCreatingRun && !isRakarukaSelected && game && studentId),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rpc = await arcadeStudentRpc.getGameAccess(supabase, { p_game_code: game!.code });
      if (rpc.success === false) throw new Error(arcadeErrorMessage(rpc));
      return rpc.data;
    },
  });
  const isPrereleaseTest = gameAccessQuery.data?.mode === 'PRERELEASE_TEST';
  const dailyAttemptLimit = gameAccessQuery.data?.daily_attempt_limit ?? null;
  const dailyAttemptUsed = gameAccessQuery.data?.daily_attempt_used ?? null;
  const dailyAttemptRemaining = gameAccessQuery.data?.daily_attempt_remaining ?? null;
  const dailyAttemptDisplayUsed = dailyAttemptLimit !== null && dailyAttemptUsed !== null ? Math.min(dailyAttemptUsed, dailyAttemptLimit) : dailyAttemptUsed;
  const dailyAttemptExhausted = game?.code === 'pure_reaction_02' && dailyAttemptLimit !== null && dailyAttemptRemaining !== null && dailyAttemptRemaining <= 0;  const verificationQuery = useQuery({
    queryKey: ['arcade', 'verification-state', studentId, game?.code],
    enabled: Boolean(!bootstrap && !isCreatingRun && !isRakarukaSelected && game && studentId),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rpc = await arcadeStudentRpc.getVerificationState(supabase, { p_game_code: game!.code });
      if (rpc.success === false) throw new Error(arcadeErrorMessage(rpc));
      return rpc.data;
    },
  });
  const verificationState = verificationQuery.data ?? null;  const leaderboardQuery = useQuery({
    queryKey: ['arcade', 'leaderboard', studentId, selectedPeriod?.id, game?.code],
    enabled: Boolean(!bootstrap && !isCreatingRun && !isRakarukaSelected && studentId && selectedPeriod && game),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rpc = await arcadeStudentRpc.getLeaderboard(supabase, { p_game_code: game!.code, p_period_id: selectedPeriod!.id });
      if (rpc.success === false) throw new Error(arcadeErrorMessage(rpc));
      return rpc.data;
    },
  });

  const selectGame = (code: string) => {
    if (bootstrap) return;
    setSelectedGameCode(code);
    setResult(null);
    setPlaySummary(null);
    setActionError(null);
  };  const startGame = async () => {
    if (!game || !selectedPeriod || bootstrap || creatingRunRef.current) return;
    creatingRunRef.current = true;
    setActionError(null);
    setResult(null);
    setPlaySummary(null);
    setIsResultRankingUpdating(false);
    setIsCreatingRun(true);
    try {
      const rpc = await arcadeStudentRpc.createRun(supabase, { p_game_code: game.code });
      if (rpc.success === false) {
        setActionError(arcadeErrorMessage(rpc));
        return;
      }
      setBootstrap(rpc.data);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '게임 준비 상태를 확인하지 못했습니다.');
    } finally {
      creatingRunRef.current = false;
      setIsCreatingRun(false);
    }
  };

  const startVerificationGame = async (state: ArcadeVerificationState) => {
    if (!state.available || !state.session_id || !state.can_attempt || bootstrap || creatingRunRef.current) return;
    creatingRunRef.current = true;
    const request = verificationRequestRef.current?.sessionId === state.session_id
      ? verificationRequestRef.current
      : { sessionId: state.session_id, key: crypto.randomUUID() };
    verificationRequestRef.current = request;
    setActionError(null);
    setResult(null);
    setPlaySummary(null);
    setIsResultRankingUpdating(false);
    setIsCreatingRun(true);
    try {
      const rpc = await arcadeStudentRpc.createVerificationRun(supabase, {
        p_session_id: state.session_id,
        p_idempotency_key: request.key,
      });
      if (rpc.success === false) {
        setActionError(arcadeErrorMessage(rpc));
        return;
      }
      verificationRequestRef.current = null;
      if (state.period_id) setSelectedPeriodId(state.period_id);
      setBootstrap(rpc.data);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '인증 준비 상태를 확인하지 못했습니다.');
    } finally {
      creatingRunRef.current = false;
      setIsCreatingRun(false);
    }
  };

const handleRecorded = (nextResult: ArcadeRunSubmissionResult, summary: FocusPlaySummary | PureReactionPlaySummary | StarlinkPlaySummary) => {
    setResult({ ...nextResult, is_prerelease_test: bootstrap?.is_prerelease_test ?? false });
    setPlaySummary(summary);if (bootstrap?.is_prerelease_test) return;
    setIsResultRankingUpdating(true);
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['arcade', 'leaderboard'] }),
      queryClient.invalidateQueries({ queryKey: ['arcade', 'verification-state'] }),
    ]).finally(() => setIsResultRankingUpdating(false));
  };

  const handleBigcatchRecorded = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['arcade', 'verification-state'] });
    void queryClient.invalidateQueries({ queryKey: ['arcade', 'leaderboard'] });
  }, [queryClient]);

  const handleFinished = () => {
    setBootstrap(null);
    void queryClient.invalidateQueries({ queryKey: ['arcade', 'verification-state'] });
    void queryClient.invalidateQueries({ queryKey: ['arcade', 'game-access'] });
  };

  if (tikatukaOpen) {
    return <div className="min-h-screen">
      <PageHeader title="아케이드 · 라카루카" emoji="🎲" />
      <main className="mx-auto max-w-6xl px-4 py-5"><TikatukaGame officialChallenge={officialRakaruka ?? undefined} onExit={() => { setTikatukaOpen(false); setOfficialRakaruka(null); void queryClient.invalidateQueries({ queryKey: ['arcade', 'tikatuka', 'competition'] }); }} /></main>
    </div>;
  }

  return <div className="min-h-screen">
    <PageHeader title="아케이드" emoji="🕹️" />
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
      {arcadeQuery.isLoading && <div className="py-16 text-center"><LoadingSpinner size="lg" /></div>}
      {arcadeQuery.isError && <LoadError detail={arcadeQuery.error instanceof Error ? arcadeQuery.error.message : 'Arcade 정보를 불러오지 못했습니다.'} retry={() => void arcadeQuery.refetch()} />}
      {arcadeQuery.data && <>
        {!visiblePeriods.length && <div className="glass-card border-warning/40 p-5"><div className="font-black text-warning">아직 열린 Arcade 랭킹 기간이 없어요.</div><p className="mt-2 text-sm text-text-secondary">운영국이 월간 또는 시즌 Arcade 기간을 활성화하면 랭킹이 시작됩니다.</p></div>}

        <section className="glass-card p-4">
          <div>
            <div className="text-xs font-black text-text-secondary">게임 선택</div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {playableGames.map((entry) => { const meta = gameMeta(entry.code); return <button key={entry.id} onClick={() => selectGame(entry.code)} style={{ wordBreak: 'keep-all' }} className={`flex min-h-[44px] items-center justify-center rounded-card-md border px-2 py-2 text-center text-xs font-black leading-tight ${selectedGameCode === entry.code ? 'border-brand-primary bg-brand-primary/15 text-brand-primary' : 'border-line bg-bg-deep text-[#c9d1d9]'}`}>{meta.emoji} {meta.title}</button>; })}
              <button onClick={() => selectGame(RAKARUKA_CODE)} style={{ wordBreak: 'keep-all' }} className={`flex min-h-[44px] items-center justify-center rounded-card-md border px-2 py-2 text-center text-xs font-black leading-tight ${isRakarukaSelected ? 'border-gold bg-gold/15 text-gold' : 'border-line bg-bg-deep text-[#c9d1d9]'}`}>🎲 라카루카 #03</button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line/70 pt-4">
            <label htmlFor="arcade-period-select" className="text-xs font-black text-text-secondary">랭킹 기간 선택</label>
            <select id="arcade-period-select" className="input-field w-full sm:w-auto sm:min-w-[260px]" value={selectedPeriod?.id ?? ''} onChange={(event) => { setSelectedPeriodId(Number(event.target.value)); setResult(null); }} disabled={!visiblePeriods.length}>
              {visiblePeriods.map((period) => <option key={period.id} value={period.id}>{period.display_name} · {periodStatusLabel(period.status)}</option>)}
            </select>
          </div>
        </section>

        {!isRakarukaSelected && !bootstrap && game?.code !== CHEONGONG_CODE && game?.code !== BIGCATCH_CODE && verificationState?.available && <VerificationChallengeCard state={verificationState} isLoading={verificationQuery.isFetching || isCreatingRun} onStart={() => void startVerificationGame(verificationState)} />}
        {bootstrap?.game_code === 'focus_reaction_01' && <FocusReactionGame bootstrap={bootstrap} myRank={leaderboardQuery.data?.my_rank ?? null} myBestScore={leaderboardQuery.data?.my_score ?? null} isRankingUpdating={isResultRankingUpdating || leaderboardQuery.isFetching} onRecorded={handleRecorded} onExit={handleFinished} onInlineError={setActionError} />}
        {bootstrap?.game_code === 'pure_reaction_02' && <PureReactionGame bootstrap={bootstrap} myRank={leaderboardQuery.data?.my_rank ?? null} myBestScore={leaderboardQuery.data?.my_score ?? null} isRankingUpdating={isResultRankingUpdating || leaderboardQuery.isFetching} onRecorded={handleRecorded} onExit={handleFinished} onInlineError={setActionError} />}
        {bootstrap?.game_code === STARLINK_CODE && <StarlinkGame bootstrap={bootstrap} myRank={leaderboardQuery.data?.my_rank ?? null} myBestScore={leaderboardQuery.data?.my_score ?? null} isRankingUpdating={isResultRankingUpdating || leaderboardQuery.isFetching} onRecorded={handleRecorded} onExit={handleFinished} onInlineError={setActionError} />}

        {!bootstrap && isRakarukaSelected && <section className="glass-card overflow-hidden border-gold/25">
          <div className="grid gap-0 md:grid-cols-[1.1fr_.9fr]">
            <div className="p-5">
              <div className="flex items-start justify-between gap-4"><div><div className="text-4xl">🎲</div><h2 className="mt-3 font-display text-2xl text-white">라카루카 #03</h2><p className="mt-1 text-sm text-text-secondary">Tactical Dice Duel · AI Strategy</p></div><span className="rounded-pill bg-gold/15 px-3 py-1 text-xs font-black text-gold">Game #03</span></div>
              <ul className="mt-5 space-y-2 text-sm text-text-secondary"><li>• 3×3 주사위 보드에서 더블·트리플로 점수를 키웁니다.</li><li>• 같은 눈의 상대 일반 주사위는 알까기로 제거하고 다음 자기 턴에 같은 눈의 실드를 얻습니다.</li><li>• 타짜·홀드·실드를 활용해 Lv.1부터 Lv.10 AI에 순차적으로 도전합니다.</li></ul>
              {actionError && <p className="mt-4 rounded-card-md border border-danger/40 bg-danger/10 p-3 text-sm font-bold text-danger">{actionError}</p>}
              {!selectedPeriod && <p className="mt-4 rounded-card-md bg-warning/10 p-3 text-xs font-bold text-warning">랭킹 기간이 열려야 라카루카를 시작할 수 있습니다.</p>}
              <button className="btn-primary mt-5 w-full" disabled={!selectedPeriod || selectedPeriod.status !== 'ACTIVE'} onClick={() => setTikatukaOpen(true)}>{selectedPeriod?.status === 'ACTIVE' ? '라카루카 시작' : selectedPeriod?.status === 'FINALIZED' ? '확정된 기간입니다' : '현재 플레이할 수 없는 기간입니다'}</button>
            </div>
            <div className="border-t border-line bg-bg-deep/70 p-5 md:border-l md:border-t-0">
              <h3 className="font-display text-lg text-gold">난이도 진행</h3>
              <p className="mt-2 text-sm leading-6 text-text-secondary">처음에는 Lv.1만 열려 있습니다. 현재 단계에서 승리하면 다음 단계가 열리며, 패배와 무승부는 해금에 영향을 주지 않습니다.</p>
              <div className="mt-4 grid grid-cols-2 gap-2 text-xs"><div className="rounded-card-md border border-line bg-bg-card p-3"><span className="text-text-secondary">난이도</span><b className="float-right text-white">10단계</b></div><div className="rounded-card-md border border-line bg-bg-card p-3"><span className="text-text-secondary">상대</span><b className="float-right text-white">AI</b></div></div>
              <h4 className="mt-5 text-sm font-black text-white">월간 Top 10 보너스 기준</h4>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm"><Bonus rank="1위" points="+30" /><Bonus rank="2위" points="+27" /><Bonus rank="3위" points="+24" /><Bonus rank="4~6위" points="+18" /><Bonus rank="7~10위" points="+15" /></div>
              <p className="mt-3 text-[11px] leading-5 text-text-muted">집중 반응·순수 반응속도와 동일한 월간 보너스 기준을 표시합니다. 라카루카 랭킹은 선택한 동일 Arcade 기간을 사용합니다.</p>
            </div>
          </div>
        </section>}

        {!bootstrap && isRakarukaSelected && selectedPeriod && <RakarukaCompetitionPanel periodId={selectedPeriod.id} onPlay={(difficulty, sessionId) => { setOfficialRakaruka({ periodId: selectedPeriod.id, difficulty, sessionId }); setTikatukaOpen(true); }} />}

        {!bootstrap && game && <section className="glass-card overflow-hidden border-brand-primary/20">
          <div>
            <div className="p-5">{(() => { const meta = gameMeta(game.code); return <><div className="flex items-start justify-between gap-4"><div><div className="text-4xl">{meta.emoji}</div><h2 className="mt-3 font-display text-2xl text-white">{meta.title}</h2><p className="mt-1 text-sm text-[#aeb9c5]">{meta.subtitle}</p></div><span className="rounded-pill bg-brand-primary/15 px-3 py-1 text-xs font-black text-brand-primary">{meta.number}</span></div><ol className="mt-5 grid gap-2 md:grid-cols-3" style={{ wordBreak: 'keep-all' }}>{meta.rules.map((rule, index) => <li key={rule} className="flex gap-3 rounded-card-md border border-line bg-bg-deep/70 p-3 text-[15px] font-medium leading-7 text-[#c9d1d9]"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-primary/20 text-xs font-black text-brand-primary">{index + 1}</span><span>{rule}</span></li>)}</ol></>; })()}
              {game.code === CHEONGONG_CODE ? <>
                {!verificationState?.available && <p className="mt-4 rounded-card-md border border-gold/40 bg-gold/10 p-3 text-sm font-bold text-gold" style={{ wordBreak: 'keep-all' }}>🏅 천공 미궁 공인도전은 월말 기록 인증 기간에 열려요. 지금은 일반 플레이 기록이 순위에 반영돼요.</p>}
                {!selectedPeriod && <p className="mt-4 rounded-card-md bg-warning/10 p-3 text-xs text-warning">플레이 전에 운영국이 랭킹 기간을 열어야 합니다.</p>}
                <CheongongArcade studentId={studentId ?? null} canPlayPeriod={Boolean(selectedPeriod && selectedPeriod.status === 'ACTIVE')} periodLabel={selectedPeriod?.display_name ?? null} verification={verificationState} isVerificationLoading={verificationQuery.isFetching} onRecorded={() => { void queryClient.invalidateQueries({ queryKey: ['arcade', 'verification-state'] }); void queryClient.invalidateQueries({ queryKey: ['arcade', 'leaderboard'] }); void queryClient.invalidateQueries({ queryKey: ['arcade', 'game-access'] }); }} />
              </> : game.code === BIGCATCH_CODE ? <> <p className="mt-4 rounded-card-md border border-[#7fd3ea]/50 bg-[#0c3350] p-3 text-sm font-bold text-white" style={{ wordBreak: 'keep-all' }}>도움 준 사람들 : 부희주, 이태우, 한서현</p>
                {!verificationState?.available && <p className="mt-4 rounded-card-md border border-gold/40 bg-gold/10 p-3 text-sm font-bold text-gold" style={{ wordBreak: 'keep-all' }}>🏅 월척의 바다 공인 도전은 월말 기록 인증 기간에 열려요. 길드 점수는 공인 도전 순위로만 정해지고, 평소에는 도감 점수로 순위를 겨뤄요.</p>}
                <BigcatchArcade studentId={studentId ?? null} verification={verificationState} onRecorded={handleBigcatchRecorded} />
              </> : <>
              {gameAccessQuery.isLoading && <p className="mt-4 rounded-card-md bg-bg-deep p-3 text-xs text-text-secondary">게임 시작 권한을 확인하고 있어요.</p>}
              {gameAccessQuery.isError && <p className="mt-4 rounded-card-md border border-danger/40 bg-danger/10 p-3 text-xs text-danger">게임 시작 권한을 확인하지 못했어요. 새로고침 후 다시 시도해주세요.</p>}
              {gameAccessQuery.data?.mode === 'CLOSED' && <p className="mt-4 rounded-card-md bg-warning/10 p-3 text-xs text-warning">이 게임은 한국 날짜 기준 {game.available_from}부터 열립니다.</p>}
              {isPrereleaseTest && <p className="mt-4 rounded-card-md border border-brand-primary/40 bg-brand-primary/10 p-3 text-xs font-bold text-brand-primary">사전 테스트 모드입니다. 이번 기록은 서버에서 검증되지만 순위와 Guild 2 점수에는 반영되지 않습니다.</p>}
              {game.code === 'pure_reaction_02' && dailyAttemptLimit !== null && dailyAttemptDisplayUsed !== null && dailyAttemptRemaining !== null && <div className={`mt-4 rounded-card-md border p-3 ${dailyAttemptExhausted ? 'border-danger/40 bg-danger/10' : 'border-brand-primary/30 bg-brand-primary/10'}`}><div className="flex items-center justify-between gap-3"><span className={`text-xs font-black ${dailyAttemptExhausted ? 'text-danger' : 'text-brand-primary'}`}>오늘 도전 {dailyAttemptDisplayUsed} / {dailyAttemptLimit}</span><span className="text-xs font-black text-white">남은 {dailyAttemptRemaining}회</span></div><p className="mt-1 text-[11px] font-bold text-text-secondary">{dailyAttemptExhausted ? '오늘 도전을 모두 사용했어요. 내일 00:00에 다시 열립니다.' : '게임을 시작하면 1회가 사용됩니다. 중도 종료·새로고침·부정 출발도 도전 횟수에 포함됩니다.'}</p></div>}
              {!selectedPeriod && <p className="mt-4 rounded-card-md bg-warning/10 p-3 text-xs text-warning">플레이 전에 운영국이 랭킹 기간을 열어야 합니다.</p>}
              {actionError && <p className="mt-4 rounded-card-md border border-danger/40 bg-danger/10 p-3 text-sm font-bold text-danger">{actionError}</p>}
              {result && <ResultCard gameCode={game.code} result={result} isVerification={result.run_context === 'VERIFICATION'} summary={playSummary} myRank={leaderboardQuery.data?.my_rank ?? null} myBestScore={leaderboardQuery.data?.my_score ?? null} isRankingUpdating={isResultRankingUpdating || leaderboardQuery.isFetching} onRetry={() => { setResult(null); setPlaySummary(null); setActionError(null); }} />}
              {!result && <button className="btn-primary mt-5 w-full" disabled={!gameAccessQuery.data?.can_start || !selectedPeriod || selectedPeriod.status !== 'ACTIVE' || isCreatingRun} onClick={() => void startGame()}>{isCreatingRun ? '준비 중...' : dailyAttemptExhausted ? '오늘 50회 도전 완료' : selectedPeriod?.status === 'FINALIZED' ? '확정된 기간입니다' : isPrereleaseTest ? '사전 테스트 시작' : '게임 시작'}</button>}
              </>}
            </div>
          </div>
        </section>}

        {!isRakarukaSelected && selectedPeriod && leaderboardQuery.data && <GuildArcadeStandings gameCode={game?.code ?? ''} rows={leaderboardQuery.data.guild_totals ?? []} periodStatus={selectedPeriod.status} top10={leaderboardQuery.data.top10} guildByStudentId={guildsByStudentId} />}
        {!isRakarukaSelected && selectedPeriod && <section className="glass-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-display text-xl text-white">{selectedPeriod.display_name} Top 10</h2><p className="mt-1 text-xs text-text-secondary">동점은 현재 순위 반영 점수 → 먼저 게임 종료 → 기록 번호 순서로 결정됩니다.</p></div><span className={`rounded-pill px-3 py-1 text-xs font-black ${selectedPeriod.status === 'FINALIZED' ? 'bg-success/15 text-success' : 'bg-brand-primary/15 text-brand-primary'}`}>{selectedPeriod.status === 'FINALIZED' ? '월간 순위 확정' : selectedPeriod.status === 'VERIFICATION' ? '기록 인증 중' : selectedPeriod.status === 'READY_TO_FINALIZE' ? '최종 확정 대기' : '실시간 초안'}</span></div><MonthlyBonusGuide />{leaderboardQuery.isLoading && <div className="py-10 text-center"><LoadingSpinner /></div>}{leaderboardQuery.isError && <p className="mt-4 rounded-card-md bg-danger/10 p-3 text-sm text-danger">랭킹을 불러오지 못했어요. <button className="underline" onClick={() => void leaderboardQuery.refetch()}>다시 시도</button></p>}{leaderboardQuery.data && <Leaderboard gameCode={game?.code ?? ''} rows={leaderboardQuery.data.top10} myRank={leaderboardQuery.data.my_rank} myScore={leaderboardQuery.data.my_score} guildByStudentId={guildsByStudentId} periodStatus={selectedPeriod.status} />}</section>}
      </>}
    </main>
  </div>;
}

function GuildArcadeStandings({ gameCode, rows, periodStatus, top10, guildByStudentId }: { gameCode: string; rows: ArcadeGuildTotalRow[]; periodStatus: ArcadePeriodRow['status']; top10: ArcadeLeaderboardRow[]; guildByStudentId: Map<number, StudentGuildIdentity> }) {
  const useCertifiedRanking = periodStatus === 'READY_TO_FINALIZE' || periodStatus === 'FINALIZED';
  const rankedRows = [...rows].map((row) => {
    const memberCount = Math.max(0, Number(row.member_count) || 0);
    const generalTotal = Number(row.general_total) || 0;
    const certifiedTotal = Number(row.certified_total) || 0;
    const generalAverage = memberCount > 0 ? generalTotal / memberCount : 0;
    const certifiedAverage = memberCount > 0 ? certifiedTotal / memberCount : 0;
    return { ...row, memberCount, generalTotal, certifiedTotal, generalAverage, certifiedAverage };
  }).sort((a, b) => {
    const averageDiff = useCertifiedRanking ? b.certifiedAverage - a.certifiedAverage : b.generalAverage - a.generalAverage;
    if (averageDiff !== 0) return averageDiff;
    const totalDiff = useCertifiedRanking ? b.certifiedTotal - a.certifiedTotal : b.generalTotal - a.generalTotal;
    if (totalDiff !== 0) return totalDiff;
    return Number(a.guild_id) - Number(b.guild_id);
  });
  const rankingLabel = useCertifiedRanking ? '공인기록 평균' : '일반플레이 평균';
  // 길드점수 보너스 합산: 공인 순위가 확정(FINALIZED)된 뒤에만 계산한다. 학생별 Guild 2 상한(+90)을 적용한다.
  const bonusConfirmed = periodStatus === 'FINALIZED';
  const guildBonus = new Map<number, { total: number; achievers: number }>();
  if (bonusConfirmed) {
    for (const entry of top10) {
      const guild = guildByStudentId.get(Number(entry.student_id));
      const points = arcadeRankBonus(entry.rank);
      if (!guild || points <= 0) continue;
      const current = guildBonus.get(guild.guildId) ?? { total: 0, achievers: 0 };
      guildBonus.set(guild.guildId, { total: current.total + Math.min(points, GUILD2_STUDENT_BONUS_CAP), achievers: current.achievers + 1 });
    }
  }
  const rankLabel = (index: number) => index === 0 ? '👑 1위' : index === 1 ? '🥈 2위' : index === 2 ? '🥉 3위' : `${index + 1}위`;
  const averageText = (value: number) => gameCode === CHEONGONG_CODE ? (value / 1_000_000).toFixed(2) : gameCode === BIGCATCH_CODE ? bigcatchPoints(value).toLocaleString('ko-KR') : Math.round(value).toLocaleString('ko-KR');
  const certifiedValue = (row: (typeof rankedRows)[number], value: number) => row.certified_count > 0 || useCertifiedRanking ? averageText(value) : '—';
  return <section className="glass-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-display text-xl text-white">⚔️ 길드별 아케이드 현황</h2><p className="mt-1 text-xs text-text-secondary">공인 기록 확정 전에는 <b className="text-gold">일반플레이 평균</b>, 확정 후에는 <b className="text-success">공인기록 평균</b> 기준으로 순위를 정합니다. 평균은 길드 전체 인원 기준입니다.</p></div><span className={`rounded-pill px-3 py-1 text-xs font-black ${useCertifiedRanking ? 'bg-success/15 text-success' : 'bg-gold/10 text-gold'}`}>{rankingLabel} 기준</span></div>{!rankedRows.length ? <p className="py-8 text-center text-sm text-text-secondary">아직 길드별 집계 기록이 없습니다.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[820px] table-fixed overflow-hidden rounded-card-md text-sm"><colgroup><col className="w-[130px]" />{rankedRows.map((row) => <col key={`col-${row.guild_id}`} />)}</colgroup><tbody>
    <tr className="border-b border-line bg-bg-deep/70"><th className="p-3 text-left text-xs font-black text-text-secondary">순위</th>{rankedRows.map((row,index)=><th key={row.guild_id} className="p-3 text-center"><span className={`font-display text-base ${index<3?'text-gold':'text-white'}`}>{rankLabel(index)}</span></th>)}</tr>
    <tr className="border-b border-line/70"><th className="p-3 text-left text-xs font-black text-text-secondary">길드</th>{rankedRows.map((row)=><td key={row.guild_id} className="p-3 text-center align-middle"><div className="flex min-h-[96px] flex-col items-center justify-center gap-2">{row.guild_logo_url?<img src={row.guild_logo_url} alt="" className="h-10 w-10 shrink-0 rounded-md object-contain" loading="lazy"/>:<span className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-bg-deep text-sm font-black text-text-secondary">{row.guild_name.slice(0,1)}</span>}<div><div className="whitespace-nowrap text-sm font-black text-white">{row.guild_name}</div><div className="mt-1 inline-flex rounded-pill border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-bold text-white/75">{row.memberCount}명 길드</div></div></div></td>)}</tr>
    <tr className={`border-b border-line/70 ${!useCertifiedRanking?'bg-gold/10':'bg-gold/[0.035]'}`}><th className="p-3 text-left text-xs font-black text-gold">일반플레이 평균 {!useCertifiedRanking&&<span className="ml-1">★</span>}</th>{rankedRows.map((row)=><td key={row.guild_id} className="p-3 text-center"><span className={`font-display text-lg font-black ${!useCertifiedRanking?'text-gold':'text-gold/80'}`}>{averageText(row.generalAverage)}</span></td>)}</tr>
    <tr className={`border-b border-line/70 ${useCertifiedRanking?'bg-success/10':'bg-success/[0.035]'}`}><th className="p-3 text-left text-xs font-black text-success">공인기록 평균 {useCertifiedRanking&&<span className="ml-1">★</span>}</th>{rankedRows.map((row)=><td key={row.guild_id} className="p-3 text-center"><span className={`font-display text-lg font-black ${useCertifiedRanking?'text-success':'text-success/80'}`}>{certifiedValue(row,row.certifiedAverage)}</span></td>)}</tr>
    <tr className="border-t-2 border-gold/50 bg-gold/15"><th className="p-3 text-left"><div className="text-sm font-black text-gold">🏆 길드점수 보너스 합산</div><div className="mt-0.5 text-[11px] font-bold text-[#aeb9c5]">(공인 순위 확정시)</div></th>{rankedRows.map((row)=>{ const bonus = guildBonus.get(Number(row.guild_id)); return <td key={row.guild_id} className="p-3 text-center">{bonusConfirmed ? <><div className={`font-display text-2xl font-black ${bonus ? 'text-gold' : 'text-text-muted'}`}>+{(bonus?.total ?? 0).toLocaleString('ko-KR')}</div><div className="mt-0.5 text-[11px] font-bold text-[#aeb9c5]">{bonus?.achievers ?? 0}명 달성</div></> : <span className="font-display text-xl text-text-muted">—</span>}</td>; })}</tr>
  </tbody></table><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-muted"><span>• 일반플레이 평균 = 일반 플레이 최고 기록 합계 ÷ 길드 전체 인원</span>{gameCode === BIGCATCH_CODE && <span className="text-gold">• 월척의 바다 일반 기록은 이번 달 도감 점수, 공인 기록은 떡밥 15개 공인 도전 점수예요. 두 기록은 서로 이어지지 않아요.</span>}{gameCode === CHEONGONG_CODE && <span className="text-gold">• 천공 미궁 평균은 '층 점수'(통과한 층 + 빠르기 0~1)로 나타냅니다.</span>}<span>• 공인기록 평균 = 최종 공인 기록 합계 ÷ 길드 전체 인원</span><span>• 길드점수 보너스 합산 = 이 게임의 월간 공인 Top 10 보너스를 길드별로 더한 값(학생별 최대 +90)</span>{periodStatus === 'VERIFICATION' && <span className="text-warning">• 인증 진행 중에는 순위를 일반 평균으로 유지합니다.</span>}</div></div>}</section>;
}

function Leaderboard({ gameCode, rows, myRank, myScore, guildByStudentId, periodStatus }: { gameCode: string; rows: ArcadeLeaderboardRow[]; myRank: number | null; myScore: number | null; guildByStudentId: Map<number, StudentGuildIdentity>; periodStatus: ArcadePeriodRow['status'] }) {
  if (!rows.length) return <p className="py-10 text-center text-sm text-text-secondary">아직 공식 기록이 없습니다. 첫 도전의 주인공이 되어보세요.</p>;
  // 열 너비를 고정해 '소속 길드'와 '일반 플레이 기록' 사이에 빈 공간이 생기지 않게 한다 (합계 100%).
  const columnWidths = gameCode === 'pure_reaction_02' ? [6, 11, 18, 13, 14, 15, 12, 11] : [7, 12, 20, 14, 16, 17, 14];
  const confirmed = periodStatus === 'FINALIZED';
  return <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[920px] table-fixed text-sm"><colgroup>{columnWidths.map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup><thead className="border-b border-line text-left text-xs text-text-secondary"><tr><th className="p-2">순위</th><th className="p-2">학생</th><th className="p-2">소속 길드</th><th className="p-2 text-right">일반 플레이 기록</th><th className="p-2 text-right">공인 기록</th><th className="p-2 text-right leading-tight" style={{ wordBreak: 'keep-all' }}>길드 기여도 추가 점수<div className="mt-0.5 text-[10px] font-bold text-[#aeb9c5]">(공인 순위 확정시)</div></th>{gameCode === 'pure_reaction_02' && <th className="p-2 text-right">평균 반응</th>}<th className="p-2 text-right">기록 시각</th></tr></thead><tbody>{rows.map((row) => { const guild = guildByStudentId.get(Number(row.student_id)); const generalScore = Number(row.general_score ?? row.official_score); const certifiedScore = row.certified_score === null || row.certified_score === undefined ? null : Number(row.certified_score); const certificationStatus = row.certification_status ?? 'NONE'; return <tr key={`${row.rank}-${row.student_id}`} className="border-b border-line/70 last:border-0"><td className="whitespace-nowrap p-2 font-display text-lg text-gold">{studentRankLabel(row.rank)}</td><td className="p-2 font-black text-white">{row.student_name}</td><td className="p-2"><GuildIdentityCell guild={guild ?? null} /></td><td className="whitespace-nowrap p-2 text-right font-black text-white">{gameCode === BIGCATCH_CODE && certifiedScore !== null && generalScore === certifiedScore ? '—' : formatArcadeScore(gameCode, generalScore)}</td><td className="p-2 text-right"><CertifiedScore gameCode={gameCode} score={certifiedScore} status={certificationStatus} /></td><td className="p-2 text-right"><GuildContribution rank={row.rank} confirmed={confirmed} /></td>{gameCode === 'pure_reaction_02' && <td className="p-2 text-right font-black text-brand-primary">{formatReactionAverage(row.average_reaction_ms_x10)}</td>}<td className="p-2 text-right text-xs text-text-secondary">{formatKstDateTime(row.game_over_at)}</td></tr>; })}</tbody></table><div className="mt-3 rounded-card-md bg-bg-deep p-3 text-xs text-text-secondary">내 순위: <b className="text-white">{myRank ? `${myRank}위` : 'Top 10 밖'}</b>{myScore !== null && <span className="ml-3">{gameCode === CHEONGONG_CODE ? '현재 순위 반영 기록' : '현재 순위 반영 점수'}: <b className="text-gold">{formatArcadeScore(gameCode, Number(myScore))}</b></span>}</div></div>;
}

const ARCADE_BONUS_TIERS = [
  { label: '1위', from: 1, to: 1, points: 30 },
  { label: '2위', from: 2, to: 2, points: 27 },
  { label: '3위', from: 3, to: 3, points: 24 },
  { label: '4~6위', from: 4, to: 6, points: 18 },
  { label: '7~10위', from: 7, to: 10, points: 15 },
];
// Guild 2에 적용되는 학생별 월간 아케이드 보너스 상한
const GUILD2_STUDENT_BONUS_CAP = 90;
function arcadeRankBonus(rank: number) { const tier = ARCADE_BONUS_TIERS.find((entry) => rank >= entry.from && rank <= entry.to); return tier ? tier.points : 0; }

function MonthlyBonusGuide() {
  return <div className="mt-4 rounded-card-md border border-gold/25 bg-gold/[0.06] p-3"><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><span className="text-sm font-black text-gold">월간 보너스</span><div className="flex flex-wrap gap-2 text-xs">{ARCADE_BONUS_TIERS.map((tier) => <span key={tier.label} className="rounded-pill border border-line bg-bg-card px-2.5 py-1 font-bold text-[#c9d1d9]">{tier.label}<b className="ml-1.5 text-gold">+{tier.points}</b></span>)}</div></div><p className="mt-2 text-[11px] leading-5 text-[#aeb9c5]" style={{ wordBreak: 'keep-all' }}>같은 기간에 한 학생은 최고 점수 하나만 랭킹에 들어갑니다. 원본 보너스는 모두 기록되며, Guild 2 적용값은 학생별 최대 +{GUILD2_STUDENT_BONUS_CAP}입니다.</p></div>;
}

function GuildContribution({ rank, confirmed }: { rank: number; confirmed: boolean }) {
  const points = arcadeRankBonus(rank);
  if (!confirmed || points <= 0) return <span className="text-text-muted">—</span>;
  return <b className="font-display text-base text-gold">+{points}</b>;
}

function GuildIdentityCell({ guild }: { guild: StudentGuildIdentity | null }) {
  if (!guild) return <span className="text-xs font-black text-text-muted">무소속</span>;
  return <div className="flex min-w-[120px] items-center gap-2">{guild.guildLogoUrl ? <img src={guild.guildLogoUrl} alt="" className="h-7 w-7 shrink-0 rounded-md object-contain" loading="lazy" /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-bg-deep text-[10px] font-black text-text-secondary">{guild.guildName.slice(0, 1)}</span>}<span className="text-xs font-black text-bv-100">{guild.guildName}</span></div>;
}

function CertifiedScore({ gameCode, score, status }: { gameCode: string; score: number | null; status: ArcadeLeaderboardRow['certification_status'] }) {
  if (status === 'CERTIFIED' && score !== null) return <div className="inline-flex items-center gap-1.5"><span className="rounded-pill bg-success/15 px-2 py-0.5 text-[10px] font-black text-success">공인</span><b className="whitespace-nowrap text-success">{formatArcadeScore(gameCode, score)}</b></div>;
  if (status === 'PENDING') return <span className="text-xs font-bold text-warning">인증 대기</span>;
  if (status === 'FAILED') return <span className="text-xs font-bold text-danger">인증 실패</span>;
  return <span className="text-text-muted">—</span>;
}

function ResultCard({ gameCode, result, isVerification, summary, myRank, myBestScore, isRankingUpdating, onRetry }: { gameCode: string; result: ArcadeRunSubmissionResult; isVerification: boolean; summary: FocusPlaySummary | PureReactionPlaySummary | StarlinkPlaySummary | null; myRank: number | null; myBestScore: number | null; isRankingUpdating: boolean; onRetry: () => void }) {
  const accepted = result.accepted;
  const prerelease = result.is_prerelease_test === true;
  const focusSummary = summary && 'maxCombo' in summary ? summary : null;
  const pureSummary = summary && 'reactions' in summary ? summary : null;
  const maxCombo = Number(result.stats?.max_combo ?? focusSummary?.maxCombo ?? 0);
  const pureAverage = Number(result.stats?.average_reaction_ms_x10 ?? pureSummary?.averageReactionMsX10 ?? 0);
  return <div className={`mt-4 rounded-card-md border p-4 ${accepted ? 'border-success/40 bg-success/10' : 'border-warning/40 bg-warning/10'}`}><div className={`font-display text-lg ${accepted ? 'text-success' : 'text-warning'}`}>{accepted ? (prerelease ? '사전 테스트 기록 검증 완료!' : isVerification ? '기록 인증 시도 완료!' : '공식 기록 저장 완료!') : isVerification ? '이번 인증 시도는 유효 기록이 아니에요' : '공식 기록으로 인정되지 않았어요'}</div><p className="mt-1 text-sm text-text-secondary">{accepted ? `서버 계산 점수 ${Number(result.official_score ?? 0).toLocaleString('ko-KR')}점 · ${gameCode === 'pure_reaction_02' ? `평균 ${formatReactionAverage(pureAverage)}` : `플레이 시간 ${formatElapsed(result.official_duration_ms ?? summary?.durationMs ?? 0)}`}` : result.message ?? '입력 기록 검증 결과를 확인해주세요.'}</p>{accepted && <div className="mt-3 grid grid-cols-2 gap-2 text-xs"><div className="rounded-card-md bg-bg-deep p-2 text-text-secondary">{gameCode === 'pure_reaction_02' ? <>평균 반응 <b className="float-right text-gold">{formatReactionAverage(pureAverage)}</b></> : <>최대 콤보 <b className="float-right text-gold">{maxCombo}</b></>}</div><div className="rounded-card-md bg-bg-deep p-2 text-text-secondary">{prerelease ? '랭킹 반영 없음' : isRankingUpdating ? '순위 계산 중...' : <>현재 순위 <b className="float-right text-gold">{myRank === null ? '집계 중' : `${myRank}위`}</b></>}</div></div>}{accepted && !prerelease && !isVerification && myBestScore !== null && <p className="mt-2 text-xs text-text-secondary">내 최고점 <b className="text-white">{myBestScore.toLocaleString('ko-KR')}점</b></p>}{accepted && <div className="mt-2 text-xs text-text-secondary">{prerelease ? '사전 테스트 기록은 순위·월간 확정·Guild 2 점수에 반영되지 않습니다.' : isVerification ? '이 점수는 인증 세션의 판정에만 사용되며 다음 달 일반 랭킹에는 들어가지 않습니다.' : '점수와 순위는 서버가 입력 기록을 다시 계산한 결과입니다.'}</div>}<button className="btn-secondary mt-3 text-xs" onClick={onRetry}>다시 도전 준비</button></div>;
}

function VerificationChallengeCard({ state, isLoading, onStart }: { state: ArcadeVerificationState; isLoading: boolean; onStart: () => void }) {
  const attempts = state.attempts ?? [];
  const remaining = state.remaining_attempts ?? 0;
  const activeRun = state.active_run_id ?? null;
  return <section className="glass-card border-gold/40 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-xs font-black tracking-[0.16em] text-gold">RECORD VERIFICATION</div><h2 className="mt-1 font-display text-2xl text-white">🏅 기록 인증 도전</h2><p className="mt-1 text-sm text-white/80">{state.period_name ?? '월간 Arcade'}의 공인 기록을 운영국 인증 환경에서 확인합니다. 일반 플레이 순위와 관계없이 모든 학생이 동일하게 인증할 수 있습니다.</p></div><span className="rounded-pill bg-gold/15 px-3 py-1 text-xs font-black text-gold">{state.current_rank ? `현재 ${state.current_rank}위` : state.has_provisional_record === false ? '신규 공인 기록 도전' : '순위 재계산 중'}</span></div><div className="mt-4 grid gap-2 sm:grid-cols-4"><VerifyStat label="일반 플레이 최고" value={state.has_provisional_record === false ? '기록 없음' : formatScore(state.provisional_score)} /><VerifyStat label="인증 기준" value={state.has_provisional_record === false ? '3회 중 최고 기록' : formatScore(state.verification_threshold)} /><VerifyStat label="사용 기회" value={`${state.used_attempts ?? 0}/${state.max_attempts ?? 3}`} /><VerifyStat label="남은 기회" value={`${remaining}회`} /></div><div className="mt-4 grid gap-2 sm:grid-cols-3">{Array.from({ length: state.max_attempts ?? 3 }, (_, index) => { const opportunity = index + 1; const attempt = [...attempts].reverse().find((row) => row.opportunity_number === opportunity && row.status !== 'RESTORED'); return <div key={opportunity} className="rounded-card-md border border-line bg-bg-deep p-3 text-xs"><b className="text-white">{opportunity}차</b><span className="float-right text-text-secondary">{attempt ? attemptStatusLabel(attempt) : '대기'}</span>{attempt?.official_score !== null && attempt?.official_score !== undefined && <div className="mt-2 font-display text-lg text-gold">{Number(attempt.official_score).toLocaleString('ko-KR')}점</div>}</div>; })}</div>{state.success_achieved && <p className="mt-4 rounded-card-md border border-success/40 bg-success/10 p-3 text-sm font-bold text-success">인증 기준을 이미 달성했어요. 남은 기회가 있다면 더 높은 공식 기록에 도전할 수 있습니다.</p>}{activeRun && <p className="mt-4 rounded-card-md border border-warning/40 bg-warning/10 p-3 text-sm text-warning">진행 중인 인증 run #{activeRun}이 있습니다. 페이지를 새로고침해 게임 화면을 잃었다면 운영국에 기술 취소를 요청하세요. 이 경우 기회는 차감되지 않습니다.</p>}{state.session_status === 'COMPLETED' ? <p className="mt-4 text-sm font-bold text-text-secondary">이 인증 세션은 종료되었습니다. 최종 순위 재계산 결과를 기다려주세요.</p> : <button className="btn-primary mt-4 w-full" disabled={!state.can_attempt || isLoading || Boolean(activeRun)} onClick={onStart}>{isLoading ? '인증 준비 중...' : state.can_attempt ? '기록 인증 도전 시작' : '지금은 인증 도전을 시작할 수 없습니다'}</button>}</section>;
}

function VerifyStat({ label, value }: { label: string; value: string }) { return <div className="rounded-card-md border border-line bg-bg-deep p-3"><div className="text-[10px] font-black text-text-muted">{label}</div><div className="mt-1 font-display text-lg text-white">{value}</div></div>; }
function formatScore(value: number | null | undefined) { return value === undefined || value === null ? '—' : `${Number(value).toLocaleString('ko-KR')}점`; }
function attemptStatusLabel(attempt: ArcadeVerificationAttempt) { if (attempt.status === 'TECHNICAL_CANCELLED') return '기술 취소'; if (attempt.status === 'RESTORED') return '복구됨'; if (attempt.status !== 'TERMINAL') return '진행 중'; if (!attempt.valid_run) return '유효 기록 없음'; return attempt.official_score === null ? '종료' : `${Number(attempt.official_score).toLocaleString('ko-KR')}점`; }
function studentRankLabel(rank: number) { return rank === 1 ? '👑 1' : rank === 2 ? '🥈 2' : rank === 3 ? '🥉 3' : String(rank); }
function periodStatusLabel(status: ArcadePeriodRow['status']) { return status === 'FINALIZED' ? '확정' : status === 'VERIFICATION' ? '인증 중' : status === 'READY_TO_FINALIZE' ? '확정 대기' : '진행 중'; }
function formatArcadeScore(gameCode: string, score: number) { return gameCode === CHEONGONG_CODE ? formatCheongongScore(score) : gameCode === BIGCATCH_CODE ? formatBigcatchScore(score) : Number(score).toLocaleString('ko-KR'); }
function gameMeta(code: string) { if (code === BIGCATCH_CODE) return { emoji: '🎣', title: '월척의 바다 #06', subtitle: '시세를 읽고 바다로 나가는 낚시 항해', number: 'Game #06', rules: ['하루 떡밥 30개로 세 바다에서 낚시해요. 길게 눌러 던지고, 느낌표가 뜨면 눌러 끌어올려요.', '우리 반이 판 물고기에 따라 다음 날 시세가 바뀌어요. 배에 실을 물고기를 골라 팔아 골드를 벌어요.', '이번 달 순위는 도감 점수로 정해요. 어종마다 가장 큰 한 마리만 세고, 다음 달에 새로 시작해요.'] }; if (code === CHEONGONG_CODE) return { emoji: '🗼', title: '천공 미궁 #05', subtitle: '천공의 탑 · 한 층씩 오르는 미로 탈출', number: 'Game #05', rules: ['작전 시간 10초 동안 지도를 보고 길을 계획한 뒤, 한 칸씩 움직여 금빛 계단까지 가요.', '층마다 제한 시간과 걸음 수가 있어요. 통과하면 다음 층이 열리고, 탑은 매달 1층부터 다시 올라가요.', '순위는 높은 층이 먼저, 같은 층이면 더 빨리 통과한 기록이 앞서요. 기록은 서버가 이동 기록을 다시 따라가 확정해요.'] }; if (code === STARLINK_CODE) return { emoji: '✨', title: '스타링크 #04', subtitle: '천공의 성좌판 · 60초 별 잇기', number: 'Game #04', rules: ['같은 별을 손가락으로 3개 이상 이어 떼면 제거되고, 길게 이을수록 점수가 커집니다.', '고유 별 5개 이상으로 시작 별에 되돌아와 고리를 만들면 같은 종류 별이 모두 사라집니다.', '2초 안에 다음 별을 지우면 콤보(최대 ×1.50). 점수는 서버가 입력 기록을 다시 계산해 확정합니다.'] }; if (code === 'pure_reaction_02') return { emoji: '⚡', title: '순수 반응속도 #02', subtitle: 'Pure Visual Reaction · 5 Trials', number: 'Game #02', rules: ['마력핵이 점화되는 순간 Space 또는 화면을 누릅니다.', '총 5회 반응의 평균 속도로 SCORE를 계산합니다.', '신호 전 입력, 120ms 미만 입력, 3000ms 이상 반응은 즉시 GAME OVER입니다.'] }; return { emoji: '🎯', title: '집중 반응 #01', subtitle: '4-Lane Visual Reaction · Go / No-Go', number: 'Game #01', rules: ['D / F / J / K 또는 터치로 4개 레인을 조작합니다.', '파란 신호는 누르고, 빨간 ✕ 신호는 누르지 않습니다.', 'Life 3, Combo, 실제 경과시간 기반 판정입니다.'] }; }
function Bonus({ rank, points }: { rank: string; points: string }) { return <div className="rounded-card-md border border-line bg-bg-card px-3 py-2"><span className="text-xs text-text-secondary">{rank}</span><b className="float-right text-gold">{points}</b></div>; }
function LoadError({ detail, retry }: { detail: string; retry: () => void }) { return <div className="glass-card border-danger/40 p-5"><div className="font-black text-danger">Arcade 정보를 불러오지 못했습니다.</div><p className="mt-2 break-all text-xs text-text-secondary">{detail}</p><button className="btn-secondary mt-3" onClick={retry}>다시 시도</button></div>; }
function formatElapsed(ms: number) { const seconds = Math.floor(ms / 1000); return `${Math.floor(seconds / 60)}분 ${String(seconds % 60).padStart(2, '0')}초`; }
function formatKstDateTime(value: string) { return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
