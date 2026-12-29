import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { LoadingSpinner } from '@/components/shared/components';
import { TeacherShell } from '@/components/teacher/TeacherShell';
import { TeacherArcadePeriodRecordsPanel } from './TeacherArcadePeriodRecordsPanel';
import { TeacherArcadeVerificationHistoryPanel } from './TeacherArcadeVerificationHistoryPanel';
import { ArcadeAdminNavigation } from './ArcadeAdminNavigation';
import { TeacherArcadeForceFinalizePanel } from './TeacherArcadeForceFinalizePanel';
import { BIGCATCH_CODE, formatArcadeAdminScore, formatArcadeAdminThreshold, type ArcadeAdminGameCode } from './arcadeAdminGames';
import { arcadeErrorMessage, arcadeTeacherRpc, type ArcadeVerificationOverview, type ArcadeVerificationOverviewRow } from '@/lib/rpc/arcade_rpc';
import { supabase } from '@/lib/supabase/client';
import { useClassroomId } from '@/stores/auth_store';
import { useToastStore } from '@/stores/ui_store';

type PeriodKind = 'MONTHLY' | 'SEASON';
type PeriodStatus = 'DRAFT' | 'ACTIVE' | 'VERIFICATION' | 'READY_TO_FINALIZE' | 'FINALIZED';

interface PeriodRow {
  id: number;
  period_kind: PeriodKind;
  display_name: string;
  guild_season_id: number | null;
  contribution_year_month: string | null;
  starts_at: string;
  ends_at_exclusive: string;
  status: PeriodStatus;
}

interface SeasonRow { id: number; display_name: string; starts_on: string; ends_on: string; }
interface AuditRow { run_id: number; student_name: string; status: string; is_prerelease_test: boolean; official_score: number | null; official_duration_ms: number | null; game_over_at: string | null; submitted_at: string | null; event_at: string; rejection_code: string | null; rejection_reason: string | null; invalidated: boolean; invalidation_reason: string | null; }

export default function TeacherArcadeLegacyPage({ selectedGameCode, activePanel }: { selectedGameCode: ArcadeAdminGameCode; activePanel: 'overview' | 'verification' | 'history' | 'records' | 'audit' | 'periods' }) {
  const classroomId = useClassroomId();
  const client = useQueryClient();
  const show = useToastStore((state) => state.show);
  const [kind, setKind] = useState<PeriodKind>('MONTHLY');
  const [displayName, setDisplayName] = useState('2026년 8월 Arcade');
  const [yearMonth, setYearMonth] = useState(koreaDateString().slice(0, 7));
  const [seasonId, setSeasonId] = useState('');
  const [startsAt, setStartsAt] = useState(`${koreaDateString()}T00:00`);
  const [endsAt, setEndsAt] = useState(`${nextMonthStart(koreaDateString().slice(0, 7))}T00:00`);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showAllPeriods, setShowAllPeriods] = useState(false);
  const [auditPeriodId, setAuditPeriodId] = useState<number | null>(null);
  const [auditRows, setAuditRows] = useState<AuditRow[] | null>(null);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [invalidateTarget, setInvalidateTarget] = useState<number | null>(null);
  const [invalidationReason, setInvalidationReason] = useState('');
  const [verificationPeriodId, setVerificationPeriodId] = useState<number | null>(null);
  const [verificationOverview, setVerificationOverview] = useState<ArcadeVerificationOverview | null>(null);
  const [isLoadingVerification, setIsLoadingVerification] = useState(false);
  const [verificationActionId, setVerificationActionId] = useState<string | null>(null);

  const query = useQuery({    queryKey: ['teacher-arcade', classroomId, selectedGameCode],
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: Boolean(classroomId),
    queryFn: async () => {
      const [periods, seasons, games] = await Promise.all([
        supabase.from('arcade_ranking_periods').select('id,period_kind,display_name,guild_season_id,contribution_year_month,starts_at,ends_at_exclusive,status').eq('classroom_id', classroomId!).order('starts_at', { ascending: false }),
        supabase.from('guild_seasons').select('id,display_name,starts_on,ends_on').eq('classroom_id', classroomId!).order('starts_on', { ascending: false }),
        supabase.from('arcade_games').select('id,code,internal_name,is_active,available_from,available_until').order('id'),
      ]);
      for (const [name, response] of Object.entries({ periods, seasons, games })) if (response.error) throw new Error(`[Arcade:${name}] ${response.error.message}`);
      return { periods: (periods.data ?? []) as PeriodRow[], seasons: (seasons.data ?? []) as SeasonRow[], games: games.data ?? [] };
    },
  });

  const auditPeriod = useMemo(() => (query.data?.periods ?? []).find((period) => period.id === auditPeriodId) ?? query.data?.periods?.[0] ?? null, [auditPeriodId, query.data?.periods]);
  const verificationPeriods = useMemo(() => (query.data?.periods ?? []).filter((period) => period.period_kind === 'MONTHLY' && ['VERIFICATION', 'READY_TO_FINALIZE'].includes(period.status)), [query.data?.periods]);
  const verificationPeriod = verificationPeriods.find((period) => period.id === verificationPeriodId) ?? verificationPeriods[0] ?? null;
  const activeMonthlyPeriod = useMemo(() => (query.data?.periods ?? []).find((period) => period.period_kind === 'MONTHLY' && period.status === 'ACTIVE') ?? null, [query.data?.periods]);

  const fillMonthlyTemplate = () => {
    const [year, month] = yearMonth.split('-').map(Number);
    if (!year || !month) return;
    const start = `${yearMonth}-01`;
    setDisplayName(`${year}년 ${month}월 Arcade`);
    setStartsAt(`${start}T00:00`);
    setEndsAt(`${nextMonthStart(yearMonth)}T00:00`);
  };

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['teacher-arcade', classroomId] });
    void client.invalidateQueries({ queryKey: ['teacher-arcade-record-periods', classroomId] });
    void client.invalidateQueries({ queryKey: ['teacher-arcade-period-records', classroomId] });
  };
  const createPeriod = async () => {
    setActionError(null);
    const startsAtIso = localDateTimeToIso(startsAt);
    const endsAtIso = localDateTimeToIso(endsAt);
    if (!startsAtIso || !endsAtIso) {
      setActionError('시작과 종료 시각을 모두 입력해주세요.');
      return;
    }
    setIsSaving(true);
    const rpc = await arcadeTeacherRpc.createRankingPeriod(supabase, {
      p_period_kind: kind,
      p_display_name: displayName,
      p_guild_season_id: seasonId ? Number(seasonId) : null,
      p_contribution_year_month: kind === 'MONTHLY' ? yearMonth : null,
      p_starts_at: startsAtIso,
      p_ends_at_exclusive: endsAtIso,
    });
    setIsSaving(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    refresh();
    setActionError(null);
  };

  const updateStatus = async (period: PeriodRow, nextStatus: 'DRAFT' | 'ACTIVE') => {
    setActionError(null);
    setIsSaving(true);
    const rpc = await arcadeTeacherRpc.updateRankingPeriod(supabase, {
      p_period_id: period.id,
      p_display_name: period.display_name,
      p_guild_season_id: period.guild_season_id,
      p_contribution_year_month: period.contribution_year_month,
      p_starts_at: period.starts_at,
      p_ends_at_exclusive: period.ends_at_exclusive,
      p_status: nextStatus,
    });
    setIsSaving(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    refresh();
  };

  const endPeriodNow = async (period: PeriodRow) => {
    if (!window.confirm(`「${period.display_name}」 랭킹 기간을 지금 즉시 종료할까요?\n종료 후에는 학생의 새 Arcade 기록이 이 기간 랭킹에 포함되지 않습니다.\n월간 기간은 종료 후 기록 동결 → 전체 학생 공인 인증 기회 → 최종 Top 10 확정 순서로 진행합니다.`)) return;
    setActionError(null);
    setIsSaving(true);
    const rpc = await arcadeTeacherRpc.endRankingPeriodNow(supabase, { p_period_id: period.id });
    setIsSaving(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    show({ title: '랭킹 기간을 종료했어요', description: period.period_kind === 'MONTHLY' ? '이제 기록을 동결하고 전체 학생 공인 인증 단계를 시작할 수 있습니다.' : '새 기록 접수가 종료되었습니다.', variant: 'success' });
    refresh();
  };

  const freezePeriod = async (period: PeriodRow) => {
    if (!window.confirm(`「${period.display_name}」의 일반 기록을 지금 동결하고 기록 인증 단계를 시작할까요?\n동결 뒤에는 이 기간의 일반 기록이 더 이상 바뀌지 않습니다.`)) return;
    setActionError(null);
    setIsSaving(true);
    const rpc = await arcadeTeacherRpc.freezeMonthlyPeriod(supabase, { p_period_id: period.id });
    setIsSaving(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    setVerificationPeriodId(period.id);
    show({ title: '기록을 동결했어요', description: '공식 참여 학생 전원의 기록 인증을 진행할 수 있습니다.', variant: 'success' });
    refresh();
    await loadVerificationOverview(period.id);
  };

  const openVerificationNow = async (period: PeriodRow) => {
    const alreadyEnded = new Date(period.ends_at_exclusive).getTime() <= Date.now();
    const warning = alreadyEnded
      ? `「${period.display_name}」의 기록을 동결하고 공인 기록 인증을 시작할까요?\n동결 뒤에는 이 기간의 일반 Arcade 기록이 더 이상 바뀌지 않습니다.`
      : `「${period.display_name}」의 공인 기록 인증을 지금 시작할까요?\n\n이 작업은 월간 랭킹 기간을 지금 즉시 종료한 뒤, 집중 반응·순수 반응 속도·스타링크·천공 미궁을 포함한 이 기간의 일반 기록을 모두 동결합니다.\n이후 새 일반 기록은 이 기간 순위에 반영되지 않습니다.`;
    if (!window.confirm(warning)) return;

    setActionError(null);
    setIsSaving(true);
    try {
      if (!alreadyEnded) {
        const endRpc = await arcadeTeacherRpc.endRankingPeriodNow(supabase, { p_period_id: period.id });
        if (endRpc.success === false) {
          setActionError(arcadeErrorMessage(endRpc));
          return;
        }
      }

      const freezeRpc = await arcadeTeacherRpc.freezeMonthlyPeriod(supabase, { p_period_id: period.id });
      if (freezeRpc.success === false) {
        setActionError(arcadeErrorMessage(freezeRpc));
        refresh();
        return;
      }

      setVerificationPeriodId(period.id);
      show({ title: '공인 기록 인증을 열었어요', description: `${arcadeGameLabel(selectedGameCode)} 공식 참여 학생 전원의 기록 인증 도전을 시작할 수 있습니다.`, variant: 'success' });
      refresh();
      await loadVerificationOverview(period.id);
    } finally {
      setIsSaving(false);
    }
  };

  const loadVerificationOverview = async (periodId = verificationPeriod?.id ?? null) => {
    if (!periodId) return;
    setIsLoadingVerification(true);
    setActionError(null);
    const rpc = await arcadeTeacherRpc.getVerificationOverview(supabase, { p_period_id: periodId, p_game_code: selectedGameCode });
    setIsLoadingVerification(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    setVerificationPeriodId(periodId);
    setVerificationOverview(rpc.data);
  };

  const runVerificationAction = async (key: string, action: () => ReturnType<typeof arcadeTeacherRpc.startVerificationSession>) => {
    setVerificationActionId(key);
    setActionError(null);
    const rpc = await action();
    setVerificationActionId(null);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return false; }
    refresh();
    await loadVerificationOverview();
    return true;
  };

  // 이 게임의 공인 도전을 공식 참여 학생 전원에게 한 번에 연다. 이미 열렸거나 끝난 학생은 서버가 그대로 둔다.
  const openAllVerificationSessions = async () => {
    if (!verificationPeriod) return;
    const label = arcadeGameLabel(selectedGameCode);
    if (!window.confirm(`「${label}」 공인 도전을 공식 참여 학생 전원에게 한 번에 열까요?\n\n대상 기간: ${verificationPeriod.display_name}\n이미 도전 중이거나 결과가 정해진 학생은 그대로 두고, 아직 열리지 않은 학생만 엽니다.`)) return;
    setVerificationActionId('start-all');
    setActionError(null);
    try {
      const rpc = await arcadeTeacherRpc.startAllVerificationSessions(supabase, { p_period_id: verificationPeriod.id, p_game_code: selectedGameCode });
      if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
      const { started_count: started, already_active_count: active, already_done_count: done, failed } = rpc.data;
      show({
        title: started > 0 ? `${label} 공인 도전을 ${started}명에게 열었어요` : '새로 열 학생이 없어요',
        description: `이미 도전 중 ${active}명 · 이미 끝난 학생 ${done}명${failed.length ? ` · 열지 못한 학생 ${failed.length}명` : ''}`,
        variant: failed.length ? 'warning' : 'success',
      });
      refresh();
      await loadVerificationOverview(verificationPeriod.id);
      if (failed.length) setActionError(`공인 도전을 열지 못한 학생: ${failed.map((row) => `${row.student_name}(${arcadeErrorMessage({ type: 'SERVER', code: row.code, error: row.message })})`).join(', ')}`);
    } finally {
      setVerificationActionId(null);
    }
  };

  const forceCloseVerificationGame = async () => {
    if (!verificationOverview) return;
    const reason = window.prompt(
      `${arcadeGameLabel(verificationOverview.game_code)} 인증을 강제로 종료하는 사유를 입력하세요.`,
      '모든 학생 인증 종료',
    )?.trim() ?? '';
    if (reason.length < 2) return;
    if (!window.confirm(
      `「${arcadeGameLabel(verificationOverview.game_code)}」 인증을 지금 강제 종료할까요?\n\n지금까지의 공인도전 기록으로 판정합니다.\n· 일반 기록이 없거나, 일반 최고를 넘었거나, 80% 미만이면 → 공인도전 최고 기록\n· 일반 최고의 80% 이상이면 → 일반 최고 기록\n· 유효한 공인도전 기록이 없으면 → 0점 (공식 기록 없음)\n\n이미 확정된 인증 결과는 그대로 유지합니다.\n진행 중인 인증 플레이가 있다면 즉시 기술 취소됩니다.\n이 게임은 마감 뒤 추가 인증·초기화·보정을 할 수 없습니다.`,
    )) return;

    setVerificationActionId('force-close-game');
    setActionError(null);
    const rpc = await arcadeTeacherRpc.forceCloseGameVerification(supabase, {
      p_period_id: verificationOverview.period_id,
      p_game_code: verificationOverview.game_code,
      p_reason: reason,
    });
    setVerificationActionId(null);
    if (rpc.success === false) {
      setActionError(arcadeErrorMessage(rpc));
      return;
    }

    const periodReady = String((rpc.data as Record<string, unknown>).period_status ?? '') === 'READY_TO_FINALIZE';
    show({
      title: `${arcadeGameLabel(verificationOverview.game_code)} 인증을 마감했어요`,
      description: periodReady ? '모든 게임 인증이 준비되어 월간 최종 확정을 진행할 수 있습니다.' : '이 게임은 READY입니다. 다른 게임 인증 상태를 확인해주세요.',
      variant: 'success',
    });
    refresh();
    await loadVerificationOverview(verificationOverview.period_id);
  };

  const finalizePeriod = async (period: PeriodRow) => {
    if (!window.confirm(`「${period.display_name}」의 진행된 공인 인증 결과를 반영한 최종 Top 10을 확정하고 Guild 2에 반영할까요?\n확정 뒤에는 일반 수정이 불가능합니다.`)) return;
    setActionError(null);
    setIsSaving(true);
    const rpc = await arcadeTeacherRpc.finalizeMonthlySnapshot(supabase, { p_period_id: period.id });
    setIsSaving(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    refresh();
    setVerificationOverview(null);
  };

  const loadAudit = async () => {
    if (!auditPeriod) return;
    setIsLoadingAudit(true);
    setActionError(null);
    const rpc = await arcadeTeacherRpc.getRunAudit(supabase, { p_period_id: auditPeriod.id, p_game_code: selectedGameCode });
    setIsLoadingAudit(false);
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    setAuditRows(rpc.data as unknown as AuditRow[]);
  };

  const invalidateRun = async (runId: number) => {
    setActionError(null);
    const rpc = await arcadeTeacherRpc.invalidateRun(supabase, { p_run_id: runId, p_reason: invalidationReason, p_idempotency_key: makeIdempotencyKey() });
    if (rpc.success === false) { setActionError(arcadeErrorMessage(rpc)); return; }
    setInvalidateTarget(null);
    setInvalidationReason('');
    await loadAudit();
    refresh();
  };

  const gameTab = selectedGameCode === 'cheongong_05' ? 'cheongong' : selectedGameCode === BIGCATCH_CODE ? 'bigcatch' : selectedGameCode === 'starlink_04' ? 'starlink' : selectedGameCode === 'pure_reaction_02' ? 'pure' : 'focus';

  // 월척의 바다처럼 아직 웹앱(DB)에 등록되지 않은 게임은 화면만 미리 보여 주고 조작은 막는다. 등록되면 저절로 열린다.
  const gameRegistered = selectedGameCode !== BIGCATCH_CODE || (query.data?.games ?? []).some((entry) => entry.code === selectedGameCode);
  const openableCount = verificationOverview && verificationOverview.game_code === selectedGameCode
    ? verificationOverview.rows.filter((row) => row.session_status !== 'ACTIVE' && row.session_status !== 'COMPLETED' && row.decision_kind === null).length
    : null;

  return <TeacherShell><div className="space-y-6">
    <ArcadeAdminNavigation activeGame={activePanel === "periods" ? "periods" : gameTab} activeSection={activePanel} />
    {activePanel === "records" && gameRegistered && <TeacherArcadePeriodRecordsPanel classroomId={classroomId} gameCode={selectedGameCode} />}
    {activePanel === "history" && gameRegistered && <TeacherArcadeVerificationHistoryPanel classroomId={classroomId} gameCode={selectedGameCode} gameLabel={arcadeGameLabel(selectedGameCode)} />}
    {actionError && <div className="glass-card border-danger/40 p-4 text-sm font-bold text-danger">{actionError}</div>}
    {query.isLoading && <div className="py-16 text-center"><LoadingSpinner size="lg" /></div>}
    {query.isError && <div className="glass-card border-danger/40 p-4"><div className="font-black text-danger">Arcade 운영 정보를 불러오지 못했습니다.</div><p className="mt-2 text-xs text-text-secondary">{query.error instanceof Error ? query.error.message : '알 수 없는 오류'}</p><button className="btn-secondary mt-3" onClick={() => void query.refetch()}>다시 시도</button></div>}
    {query.data && <>
      {activePanel !== 'periods' && !gameRegistered && <section className="glass-card border-gold/40 p-5" style={{ wordBreak: 'keep-all' }}>
        <div className="text-xs font-black tracking-[0.16em] text-gold">COMING SOON</div>
        <h2 className="mt-1 font-display text-lg text-white">🎣 월척의 바다는 준비 중입니다</h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-[#f2e9d8]">게임이 아직 웹앱에 등록되지 않아 지금은 화면만 미리 볼 수 있습니다. 게임이 등록되면 이 운영 화면의 버튼과 기록 조회가 자동으로 켜집니다.</p>
        <ul className="mt-3 grid gap-2 text-sm font-semibold text-[#f2e9d8] md:grid-cols-2">
          <li className="rounded-card-md border border-line bg-bg-deep p-3">🌊 바다 한 곳을 고르면 그 판이 끝날 때까지 바꿀 수 없음</li>
          <li className="rounded-card-md border border-line bg-bg-deep p-3">🪱 떡밥 15개로 낚은 물고기 점수의 합으로 순위 결정</li>
          <li className="rounded-card-md border border-line bg-bg-deep p-3">🎣 모두 샛별 낚싯대 사용, 항해사 능력은 적용 안 함</li>
          <li className="rounded-card-md border border-line bg-bg-deep p-3">🏅 점수가 같으면 더 큰 물고기를 낚은 학생이 앞섬</li>
        </ul>
      </section>}
      {activePanel === 'overview' && <section className="glass-card border-gold/35 p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="text-xs font-black tracking-[0.16em] text-gold">GAME CONTROL · STATUS</div>
            <h2 className="mt-1 font-display text-xl text-white">{arcadeGameLabel(selectedGameCode)}</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#f2e9d8]">기록 조회, 공인 인증, 감사 처리를 각각의 메뉴에서 운영합니다. 게임별 공인 인증은 학생마다 최대 3회이고, 월척의 바다는 단 1회입니다.</p>
          </div>
          <StatusPill status={activeMonthlyPeriod?.status ?? verificationPeriod?.status ?? 'DRAFT'} />
        </div>
        <div className="mt-4 rounded-card-md border border-line bg-bg-deep/70 px-4 py-3">
          <div className="text-xs font-black text-[#f2e9d8]">월간 운영 현황</div>
          <div className="mt-1 text-sm font-black text-white">{activeMonthlyPeriod?.display_name ?? verificationPeriod?.display_name ?? '현재 열려 있거나 인증 중인 월간 기간 없음'}</div>
          <div className="mt-1 text-xs font-semibold text-[#f2e9d8]">기간 생성 · 종료 · 최종 확정은 ‘공통 기간 관리’에서 처리합니다.</div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Link to={`/teacher/arcade?game=${gameTab}&panel=verification`} className="rounded-card-md border border-gold/40 bg-gold/10 p-4 hover:border-gold/70">
            <b className="text-base text-white">🏅 공인 도전</b>
            <p className="mt-2 text-xs font-semibold leading-5 text-[#f2e9d8]">인증 현황, 학생별 시도, 종료 및 보정 처리</p>
          </Link>
          <Link to={`/teacher/arcade?game=${gameTab}&panel=history`} className="rounded-card-md border border-line bg-bg-deep p-4 hover:border-gold/60">
            <b className="text-base text-white">📜 인증 기록 조회</b>
            <p className="mt-2 text-xs font-semibold leading-5 text-[#f2e9d8]">1·2·3차 인증 점수, 성공 차수, 잠정 최고 돌파 여부 확인</p>
          </Link>
          <Link to={`/teacher/arcade?game=${gameTab}&panel=records`} className="rounded-card-md border border-line bg-bg-deep p-4 hover:border-gold/60">
            <b className="text-base text-white">📊 기록 · 순위</b>
            <p className="mt-2 text-xs font-semibold leading-5 text-[#f2e9d8]">기간 내 일반 기록, 공인 기록과 순위 조회</p>
          </Link>
          <Link to={`/teacher/arcade?game=${gameTab}&panel=audit`} className="rounded-card-md border border-line bg-bg-deep p-4 hover:border-gold/60">
            <b className="text-base text-white">🔎 감사 기록</b>
            <p className="mt-2 text-xs font-semibold leading-5 text-[#f2e9d8]">인정·거절 내역과 필요한 경우 무효 처리</p>
          </Link>
        </div>
      </section>}

      {activePanel === 'verification' && <section id="arcade-verification-management" className="glass-card border-gold/40 p-5"><div className="mb-4"><div className="text-xs font-black tracking-[0.16em] text-gold">OFFICIAL RECORD VERIFICATION</div><h2 className="mt-1 font-display text-lg text-white">🏅 {arcadeGameLabel(selectedGameCode)} 공인 도전</h2><p className="mt-1 text-xs text-white/80">집중 반응·순수 반응 속도·스타링크·천공 미궁은 월간 기록을 동결한 뒤 공식 참여 학생 전원에게 동일하게 3회의 공인 인증 기회를 엽니다. 일반 기록 순위는 인증 자격을 제한하지 않으며, 최종 인증 결과로 Top 10과 보상을 결정합니다.</p>{selectedGameCode === BIGCATCH_CODE && <p className="mt-2 text-xs font-semibold leading-5 text-[#f2e9d8]">월척의 바다는 떡밥 15개로 단 한 번 도전합니다. 평소 기록(이번 달 도감 점수)과 이어지지 않아 인증 기준이 없고, 공인 도전 점수로만 순위와 보상이 정해집니다. 학생이 바다 한 곳을 고르며, 같은 바다를 고른 학생은 모두 같은 물고기 15마리를 순서만 다르게 만납니다. 도중에 창이 닫혀도 이어서 할 수 있고, 기기 문제로 다시 시작해야 하면 ‘기술 취소’를 눌러 주세요.</p>}{selectedGameCode === 'cheongong_05' && <p className="mt-2 text-xs font-semibold leading-5 text-[#f2e9d8]">천공 미궁은 자기 최고 층을 다시 도전합니다. 최고 기록 시간 ÷ 0.8 안에 통과하면 원래 기록이 인정됩니다(예: 30층 20초 → 30층을 25초 이내). 처음 보는 미로가 나오고, 학생마다 순서가 다릅니다.</p>}</div>{verificationPeriods.length > 0 ? <><div className="flex flex-col gap-2 sm:flex-row"><select className="input-field min-w-0 flex-1" value={verificationPeriod?.id ?? ''} onChange={(event) => { const id = Number(event.target.value); setVerificationPeriodId(id); setVerificationOverview(null); }}><option value="">인증 기간 선택</option>{verificationPeriods.map((period) => <option key={period.id} value={period.id}>{period.display_name} · {period.status === 'READY_TO_FINALIZE' ? '최종 확정 대기' : '인증 중'}</option>)}</select><button className="btn-primary" disabled={!verificationPeriod || isLoadingVerification || !gameRegistered} onClick={() => void loadVerificationOverview()}>{isLoadingVerification ? '불러오는 중...' : '🏅 인증 현황 열기'}</button><button className="btn-primary shrink-0" disabled={!verificationPeriod || !gameRegistered || verificationActionId !== null || isLoadingVerification || openableCount === 0 || Boolean(verificationOverview?.game_verification_closed)} title="아직 열리지 않은 공식 참여 학생 전원에게 이 게임의 공인 도전을 엽니다." onClick={() => void openAllVerificationSessions()}>{verificationActionId === 'start-all' ? '전체 여는 중...' : verificationOverview?.game_verification_closed ? '🔒 마감된 게임' : openableCount === 0 ? '✅ 전원 열림' : `🚀 공인 도전 전체 열기${openableCount !== null ? ` (${openableCount}명)` : ''}`}</button></div>{verificationOverview && <VerificationOverviewTable overview={verificationOverview} busyKey={verificationActionId} runAction={runVerificationAction} onForceClose={forceCloseVerificationGame} />}</> : activeMonthlyPeriod ? <div className="rounded-card-md border border-warning/30 bg-warning/10 p-4"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div><b className="text-sm text-white">현재 월간 랭킹: {activeMonthlyPeriod.display_name}</b><p className="mt-1 text-xs text-warning">아직 일반 기록 접수 중입니다. 공인 도전을 열면 이 월간 기간을 즉시 종료하고 기록을 동결한 뒤 학생별 인증 단계로 전환합니다. 전환이 끝나면 ‘공인 도전 전체 열기’ 버튼으로 전원에게 한 번에 열 수 있습니다.</p></div><button className="btn-primary shrink-0" disabled={isSaving || !gameRegistered} onClick={() => void openVerificationNow(activeMonthlyPeriod)}>{isSaving ? '전환 중...' : '🏅 공인 도전 열기'}</button></div></div> : <p className="rounded-card-md border border-line bg-bg-deep p-4 text-sm text-text-secondary">공인 도전을 열 수 있는 월간 기간이 없습니다. 먼저 아래에서 월간 랭킹 기간을 만들고 활성화하세요.</p>}</section>}
      <TeacherArcadeForceFinalizePanel periods={query.data.periods} onDone={refresh} />
      {activePanel === 'periods' && <>
      <section className="glass-card p-5"><div className="mb-4"><h2 className="font-display text-lg text-white">새 랭킹 기간 만들기</h2><p className="mt-1 text-xs text-text-secondary">월간 기간은 Guild 2 반영 월을 가집니다. 날짜·시각은 한국(Asia/Seoul) 기준으로 입력하세요. 종료 시각은 포함하지 않는 경계입니다.</p></div>
        <details className="group rounded-card-md border border-line bg-bg-deep/50 p-3">
          <summary className="cursor-pointer select-none py-1 text-sm font-black text-gold">＋ 새 기간 생성 입력 펼치기 / 접기</summary>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"><label className="text-xs font-black text-text-secondary">기간 종류<select className="input-field mt-1 w-full" value={kind} onChange={(event) => setKind(event.target.value as PeriodKind)}><option value="MONTHLY">월간 (Guild 2 반영)</option><option value="SEASON">시즌 랭킹</option></select></label><label className="text-xs font-black text-text-secondary">기간 이름<input className="input-field mt-1 w-full" value={displayName} maxLength={120} onChange={(event) => setDisplayName(event.target.value)} /></label><label className="text-xs font-black text-text-secondary">연결할 길드 시즌<select className="input-field mt-1 w-full" value={seasonId} onChange={(event) => setSeasonId(event.target.value)}><option value="">연결하지 않음</option>{query.data.seasons.map((season) => <option key={season.id} value={season.id}>{season.display_name} ({season.starts_on} ~ {season.ends_on})</option>)}</select></label>{kind === 'MONTHLY' && <label className="text-xs font-black text-text-secondary">Guild 2 반영 월<div className="mt-1 flex gap-2"><input className="input-field min-w-0 flex-1" type="month" value={yearMonth} onChange={(event) => setYearMonth(event.target.value)} /><button className="btn-secondary text-xs" onClick={fillMonthlyTemplate}>월 템플릿</button></div></label>}<label className="text-xs font-black text-text-secondary">시작 (포함)<input className="input-field mt-1 w-full" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label><label className="text-xs font-black text-text-secondary">종료 (이 시각 전까지)<input className="input-field mt-1 w-full" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label></div>
        <button className="btn-primary mt-4" disabled={isSaving} onClick={() => void createPeriod()}>{isSaving ? '저장 중...' : '초안 기간 만들기'}</button>
        </details>
      </section>

      <section className="glass-card p-5"><div className="mb-4"><h2 className="font-display text-lg text-white">기간 상태와 월간 확정</h2><p className="mt-1 text-xs text-text-secondary">월간 기간은 종료 후 기록을 동결하고 공식 참여 학생 전원에게 공인 인증 기회를 엽니다. Top 10은 인증 자격이 아니라 최종 보상 범위이며, 현재 Top 10이 해결되고 진행 중 인증 세션이 없을 때 최종 snapshot과 Guild 2 반영을 확정합니다.</p></div>{!query.data.periods.length ? <p className="py-8 text-center text-sm text-text-secondary">아직 만든 기간이 없습니다.</p> : <div className="space-y-3">{(showAllPeriods ? query.data.periods : query.data.periods.slice(0, 3)).map((period) => { const ended = new Date(period.ends_at_exclusive).getTime() <= Date.now(); return <div key={period.id} className="rounded-card-md border border-line bg-bg-deep p-4"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div><div className="flex flex-wrap items-center gap-2"><b className="text-white">{period.display_name}</b><StatusPill status={period.status} /><span className="text-xs text-text-muted">{period.period_kind === 'MONTHLY' ? `Guild 2 ${period.contribution_year_month}` : '시즌 랭킹'}</span></div><p className="mt-1 text-xs text-text-secondary">{formatKst(period.starts_at)} ~ {formatKst(period.ends_at_exclusive)} 전</p></div><div className="flex flex-wrap gap-2">{period.status === 'DRAFT' && <button className="btn-primary text-xs" disabled={isSaving} onClick={() => void updateStatus(period, 'ACTIVE')}>기간 열기</button>}{period.status === 'ACTIVE' && !ended && <button className="btn-secondary text-xs" disabled={isSaving} onClick={() => void updateStatus(period, 'DRAFT')}>다시 초안으로</button>}{period.status === 'ACTIVE' && !ended && <button className="btn-danger text-xs" disabled={isSaving} onClick={() => void endPeriodNow(period)}>⏹ 랭킹 기간 즉시 종료</button>}{period.status === 'ACTIVE' && period.period_kind === 'MONTHLY' && <button className="btn-primary text-xs" disabled={!ended || isSaving} title={ended ? '일반 기록을 동결하고 기록 인증 단계를 시작합니다.' : '종료 시각 뒤에 동결할 수 있습니다.'} onClick={() => void freezePeriod(period)}>{ended ? '🔒 기록 동결 + 인증 시작' : '기간 종료 전'}</button>}{period.period_kind === 'MONTHLY' && ['VERIFICATION','READY_TO_FINALIZE'].includes(period.status) && <button className="btn-secondary text-xs" disabled={isLoadingVerification} onClick={() => void loadVerificationOverview(period.id)}>🏅 인증 관리</button>}{period.status === 'READY_TO_FINALIZE' && <button className="btn-primary text-xs" disabled={isSaving} onClick={() => void finalizePeriod(period)}>✅ 최종 랭킹 확정 + Guild 2 반영</button>}</div></div></div>; })}</div>}{query.data.periods.length > 3 && <button type="button" className="btn-secondary mt-4 text-xs" onClick={() => setShowAllPeriods((current) => !current)}>{showAllPeriods ? '최근 기간만 보기' : `과거 기간 ${query.data.periods.length - 3}개 더 보기`}</button>}</section>
      </>}


      {activePanel === 'audit' && gameRegistered && <section className="glass-card p-5"><div className="mb-4"><h2 className="font-display text-lg text-white">{arcadeGameLabel(selectedGameCode)} 감사 기록</h2><p className="mt-1 text-xs text-text-secondary">인정·거절·무효 처리된 기록을 모두 확인합니다. 점수 조작 의심 등 확실한 사유가 있을 때만 무효 처리하세요.</p></div><div className="flex flex-col gap-2 sm:flex-row"><select className="input-field min-w-0 flex-1" value={auditPeriod?.id ?? ''} onChange={(event) => { setAuditPeriodId(Number(event.target.value)); setAuditRows(null); }}><option value="">기간 선택</option>{query.data.periods.map((period) => <option key={period.id} value={period.id}>{period.display_name}</option>)}</select><button className="btn-secondary" disabled={!auditPeriod || isLoadingAudit} onClick={() => void loadAudit()}>{isLoadingAudit ? '불러오는 중...' : '감사 기록 불러오기'}</button></div>
        {auditRows && <AuditTable gameCode={selectedGameCode} periodStatus={auditPeriod?.status ?? null} rows={auditRows} invalidateTarget={invalidateTarget} invalidationReason={invalidationReason} setInvalidateTarget={setInvalidateTarget} setInvalidationReason={setInvalidationReason} onInvalidate={invalidateRun} />}
      </section>}
    </>}
  </div></TeacherShell>;
}

function VerificationOverviewTable({ overview, busyKey, runAction, onForceClose }: { overview: ArcadeVerificationOverview; busyKey: string | null; runAction: (key: string, action: () => ReturnType<typeof arcadeTeacherRpc.startVerificationSession>) => Promise<boolean>; onForceClose: () => Promise<void> }) {
  const doReasonAction = async (label: string, key: string, action: (reason: string) => ReturnType<typeof arcadeTeacherRpc.startVerificationSession>) => {
    const reason = window.prompt(`${label} 사유를 입력하세요.`, '기술 오류 또는 교사 확인에 따른 처리');
    if (!reason || reason.trim().length < 2) return;
    await runAction(key, () => action(reason.trim()));
  };
  const setCorrection = async (row: ArcadeVerificationOverviewRow, noRecord: boolean) => {
    let sourceRunId: number | null = null;
    if (!noRecord) {
      const raw = window.prompt('공식 source로 사용할 VERIFIED run ID를 입력하세요.\n해당 기간의 일반 run 또는 이 기간 인증 run만 허용됩니다.');
      if (!raw) return;
      sourceRunId = Number(raw);
      if (!Number.isInteger(sourceRunId) || sourceRunId <= 0) return;
    }
    const reason = window.prompt(noRecord ? '공식 기록 없음 처리 사유를 입력하세요.' : '수동 source 보정 사유를 입력하세요.', '교사 확인에 따른 수동 보정');
    if (!reason || reason.trim().length < 2) return;
    await runAction(`correction-${row.student_id}`, () => arcadeTeacherRpc.setVerificationCorrection(supabase, {
      p_period_id: overview.period_id,
      p_game_code: overview.game_code,
      p_student_id: row.student_id,
      p_source_run_id: sourceRunId,
      p_reason: reason.trim(),
    }));
  };
  return <div className="mt-4 overflow-x-auto rounded-card-md border border-line"><div className="flex flex-col gap-3 border-b border-line bg-bg-deep px-4 py-3 text-xs text-text-secondary lg:flex-row lg:items-center lg:justify-between"><div><div>기간 상태 <b className={overview.period_status === 'READY_TO_FINALIZE' ? 'text-success' : 'text-gold'}>{overview.period_status === 'READY_TO_FINALIZE' ? '최종 확정 가능' : '기록 인증 진행 중'}</b> · 게임 상태 <b className={overview.game_ready ? 'text-success' : 'text-warning'}>{overview.game_verification_closed ? '강제 마감 · READY' : overview.game_ready ? 'READY' : '인증 대기'}</b></div><div className="mt-1 text-[10px] text-text-muted">미해결 보상권 {overview.game_missing_count}명 · 활성 인증 세션 {overview.game_active_session_count}개{overview.game_verification_close_reason ? ` · 마감 사유: ${overview.game_verification_close_reason}` : ''}</div></div>{overview.game_verification_closed ? <span className="rounded-pill bg-success/15 px-3 py-1.5 text-[10px] font-black text-success">🔒 이 게임 인증 마감됨</span> : <button className="btn-danger shrink-0 text-xs" disabled={busyKey !== null} onClick={() => void onForceClose()}>{busyKey === 'force-close-game' ? '강제 종료 중...' : '⏹ 이 게임 인증 강제 종료'}</button>}</div><table className="w-full min-w-[1180px] text-xs"><thead className="border-b border-line text-left text-text-secondary"><tr><th className="p-3">현재 순위</th><th className="p-3">학생</th><th className="p-3 text-right">잠정 SCORE</th><th className="p-3 text-right">기준</th><th className="p-3 text-right">인증 최고</th><th className="p-3">기회</th><th className="p-3">상태</th><th className="p-3">관리</th></tr></thead><tbody>{overview.rows.map((row) => {
    const busy = busyKey !== null;
    const hasActiveRun = row.active_run_id !== null;
    const sessionActive = row.session_status === 'ACTIVE';
    const used = row.used_attempts ?? 0;
    const canEnd = sessionActive && !hasActiveRun && (row.success_achieved || (row.max_attempts !== null && used >= row.max_attempts));
    return <tr key={row.student_id} className="border-b border-line/70 align-top last:border-0"><td className="p-3 font-display text-lg text-gold">{row.rank ?? '—'}</td><td className="p-3"><b className="text-white">{row.brand_name || row.student_name}</b><div className="mt-1 text-[10px] text-white/70">{row.student_name} · ID {row.student_id}</div>{!row.is_current_reward_range && <div className="mt-1 text-warning">현재 Top 10 밖 · 인증 가능</div>}</td><td className="p-3 text-right font-black text-white">{row.has_provisional_record && row.provisional_score !== null ? formatArcadeAdminScore(overview.game_code, row.provisional_score) : '일반 기록 없음'}</td><td className="p-3 text-right text-white">{!row.has_provisional_record ? '신규 공인 기록' : row.verification_threshold === null ? '세션 전' : formatArcadeAdminThreshold(overview.game_code, row.verification_threshold)}</td><td className="p-3 text-right text-gold">{formatArcadeAdminScore(overview.game_code, row.best_verification_score)}</td><td className="p-3"><b className="text-white">{used}/{row.max_attempts ?? 3}</b>{row.attempts.length > 0 && <div className="mt-1 space-y-0.5 text-[10px] text-text-secondary">{row.attempts.map((attempt) => <div key={attempt.attempt_id}>{attempt.opportunity_number}차 · {verificationAttemptLabel(attempt, overview.game_code)}{attempt.status === 'TERMINAL' && attempt.consumed && !attempt.valid_run && <button className="ml-1 underline text-brand-primary disabled:opacity-40" disabled={busy || hasActiveRun || overview.game_verification_closed} onClick={() => void doReasonAction('시도 복구', `restore-${attempt.attempt_id}`, (reason) => arcadeTeacherRpc.restoreVerificationAttempt(supabase, { p_attempt_id: attempt.attempt_id, p_reason: reason }))}>복구</button>}</div>)}</div>}</td><td className="p-3"><VerificationStatus row={row} />{hasActiveRun && <div className="mt-1 text-warning">run #{row.active_run_id} 진행 중</div>}</td><td className="p-3">{overview.game_verification_closed ? <span className="text-[10px] font-black text-success">마감됨</span> : <div className="flex max-w-[330px] flex-wrap gap-1.5">{row.session_status !== 'ACTIVE' && row.session_status !== 'COMPLETED' && row.decision_kind === null && <button className="btn-primary text-[10px]" disabled={busy} onClick={() => void runAction(`start-${row.student_id}`, () => arcadeTeacherRpc.startVerificationSession(supabase, { p_period_id: overview.period_id, p_game_code: overview.game_code, p_student_id: row.student_id }))}>인증 시작</button>}{hasActiveRun && <button className="btn-danger text-[10px]" disabled={busy} onClick={() => void doReasonAction('기술 취소', `cancel-${row.active_run_id}`, (reason) => arcadeTeacherRpc.cancelVerificationRun(supabase, { p_run_id: row.active_run_id!, p_reason: reason }))}>기술 취소</button>}{canEnd && row.session_id && <button className="btn-primary text-[10px]" disabled={busy} onClick={() => void runAction(`end-${row.session_id}`, () => arcadeTeacherRpc.endVerificationSession(supabase, { p_session_id: row.session_id! }))}>인증 종료</button>}{row.session_id && !hasActiveRun && (row.session_status === 'ACTIVE' || (row.session_status === 'COMPLETED' && (row.decision_kind?.startsWith('SESSION_') ?? false))) && <button className="btn-secondary text-[10px]" disabled={busy} onClick={() => void doReasonAction('세션 초기화', `reset-${row.session_id}`, (reason) => arcadeTeacherRpc.resetVerificationSession(supabase, { p_session_id: row.session_id!, p_reason: reason }))}>초기화</button>} {!hasActiveRun && <button className="btn-secondary text-[10px]" disabled={busy} onClick={() => void setCorrection(row, false)}>source 보정</button>} {!hasActiveRun && <button className="btn-secondary text-[10px]" disabled={busy} onClick={() => void setCorrection(row, true)}>기록 없음</button>}</div>}</td></tr>;
  })}</tbody></table></div>;
}

function VerificationStatus({ row }: { row: ArcadeVerificationOverviewRow }) {
  if (row.decision_kind) return <span className={`rounded-pill px-2 py-0.5 font-black ${row.ranking_eligible ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'}`}>{row.ranking_eligible ? '공식 기록 확정' : '순위 제외'}</span>;
  if (row.session_status === 'COMPLETED') return <span className="rounded-pill bg-success/15 px-2 py-0.5 font-black text-success">세션 완료</span>;
  if (row.session_status === 'ACTIVE') return <span className="rounded-pill bg-gold/15 px-2 py-0.5 font-black text-gold">{row.success_achieved ? '기준 달성' : '인증 중'}</span>;
  return <span className="rounded-pill bg-bg-card px-2 py-0.5 font-black text-text-secondary">인증 대기</span>;
}
function verificationAttemptLabel(attempt: ArcadeVerificationOverviewRow['attempts'][number], gameCode: string) { if (attempt.status === 'TECHNICAL_CANCELLED') return '기술 취소'; if (attempt.status === 'RESTORED') return '복구됨'; if (attempt.status !== 'TERMINAL') return '진행 중'; if (!attempt.valid_run) return '유효 기록 없음'; return attempt.official_score === null ? '종료' : formatArcadeAdminScore(gameCode, attempt.official_score, '점'); }

function AuditTable({ gameCode, periodStatus, rows, invalidateTarget, invalidationReason, setInvalidateTarget, setInvalidationReason, onInvalidate }: { gameCode: string; periodStatus: PeriodStatus | null; rows: AuditRow[]; invalidateTarget: number | null; invalidationReason: string; setInvalidateTarget: (id: number | null) => void; setInvalidationReason: (value: string) => void; onInvalidate: (id: number) => void }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-text-secondary">이 기간의 선택한 게임 기록이 없습니다.</p>;
  return <div className="mt-4 space-y-2">{periodStatus && periodStatus !== 'ACTIVE' && <p className="rounded-card-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">이 기간은 이미 동결 또는 확정 단계입니다. 일반 감사 무효화 대신 위의 기록 인증 관리에서 기술 취소·시도 복구·수동 보정을 사용하세요.</p>}{rows.map((row) => <div key={row.run_id} className="rounded-card-md border border-line bg-bg-deep p-3"><div className="flex flex-col justify-between gap-2 sm:flex-row"><div><div className="flex flex-wrap items-center gap-2"><b className="text-white">{row.student_name}</b><StatusPill status={row.status as PeriodStatus} />{row.is_prerelease_test && <span className="rounded-pill bg-brand-primary/15 px-2 py-0.5 text-[10px] font-black text-brand-primary">사전 테스트</span>}{row.invalidated && <span className="rounded-pill bg-danger/15 px-2 py-0.5 text-[10px] font-black text-danger">무효 처리됨</span>}</div><p className="mt-1 text-xs text-text-secondary">점수 {formatArcadeAdminScore(gameCode, row.official_score)} · 기준 시각 {formatKst(row.event_at)}</p>{row.is_prerelease_test && <p className="mt-1 text-xs text-brand-primary">순위·월간 확정·Guild 2 점수에 반영되지 않는 테스트 기록입니다.</p>}{row.rejection_code && <p className="mt-1 text-xs text-warning">거절: {row.rejection_code} · {row.rejection_reason}</p>}{row.invalidated && <p className="mt-1 text-xs text-danger">무효 사유: {row.invalidation_reason}</p>}</div>{periodStatus === 'ACTIVE' && !row.is_prerelease_test && !row.invalidated && <button className="btn-secondary h-fit text-xs" onClick={() => { setInvalidateTarget(row.run_id); setInvalidationReason(''); }}>무효 처리</button>}</div>{invalidateTarget === row.run_id && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input className="input-field min-w-0 flex-1 text-xs" autoFocus value={invalidationReason} maxLength={300} onChange={(event) => setInvalidationReason(event.target.value)} placeholder="무효 처리 사유 (2자 이상)" /><button className="btn-primary text-xs" disabled={invalidationReason.trim().length < 2} onClick={() => onInvalidate(row.run_id)}>사유 남기고 무효 처리</button><button className="btn-secondary text-xs" onClick={() => setInvalidateTarget(null)}>취소</button></div>}</div>)}</div>;
}

function StatusPill({ status }: { status: string }) { const label: Record<string, string> = { DRAFT: '초안', ACTIVE: '진행 중', VERIFICATION: '인증 중', READY_TO_FINALIZE: '확정 대기', FINALIZED: '확정', VERIFIED: '인정됨', REJECTED: '거절됨', PLAYING: '진행 중', COUNTDOWN: '준비 중', SUBMITTING: '검증 중' }; const color = status === 'FINALIZED' || status === 'VERIFIED' ? 'bg-success/15 text-success' : status === 'REJECTED' ? 'bg-warning/15 text-warning' : status === 'DRAFT' ? 'bg-bg-card text-text-secondary' : 'bg-brand-primary/15 text-brand-primary'; return <span className={`rounded-pill px-2 py-0.5 text-[10px] font-black ${color}`}>{label[status] ?? status}</span>; }
function arcadeGameLabel(code: string) { return code === BIGCATCH_CODE ? 'Game #06 · 월척의 바다' : code === 'cheongong_05' ? 'Game #05 · 천공 미궁' : code === 'starlink_04' ? 'Game #04 · 스타링크' : code === 'pure_reaction_02' ? 'Game #02 · 순수 반응속도' : 'Game #01 · 집중 반응'; }

function koreaDateString() { const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''; return `${value('year')}-${value('month')}-${value('day')}`; }
function nextMonthStart(yearMonth: string) { const [year, month] = yearMonth.split('-').map(Number); const date = new Date(Date.UTC(year, month, 1)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`; }
function formatKst(value: string) { return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function makeIdempotencyKey() { return crypto.randomUUID(); }
function localDateTimeToIso(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date.toISOString(); }
