// =====================================================================
// B.R.A.N.D 2.0 — 메인 대시보드 페이지
// Stage 6-B · 생성일 2026-05-20
// =====================================================================
// v4 디자인 그대로 React로 구현.
// 모든 컴포넌트 통합 + 데이터 흐름 연결.
// =====================================================================

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { useRaidTeaserState } from '@/features/raid/teaser/RaidTeaserHost'; // RAID_TEASER_20261207
import { TeaserRoseIcon, TeaserStyles } from '@/features/raid/teaser/TeaserVisuals';
import { useCurrentStudent, useStudentId, useClassroomId } from '@/stores/auth_store';
import { useWallet } from '@/hooks/useWallet';

import { TopHeader } from '@/components/layout/TopHeader';
import { UtilityRow, TopMenuRow, BottomNav } from '@/components/layout/Navigation';
import {
  EmergencyQuestBanner,
  EmergencyStatusBanner,
  BackgroundSkin,
  TierCard,
  AchievementCard,
  CreditCard,
  PrimaryJobCard,
  AssignmentNoticeBanner,
} from '@/features/dashboard/components';

import { calculateTierFromBv, getNextTier, capTierForTrial } from '@/constants/tier_thresholds';
import { useGrandmasterTrial } from '@/hooks/useGrandmasterTrial';
import { AttendanceModal } from '@/features/attendance/AttendanceModal';
import { feature4Rpc } from '@/lib/rpc/feature4_rpc';
import { useRpcCall } from '@/components/shared/components';
import { useNavigate } from 'react-router-dom';
import { useActiveEmergencies } from '@/hooks/useActiveEmergencies';
import { useToastStore } from '@/stores/ui_store';
import { achievementA1Rpc } from '@/lib/rpc/achievement_a1_rpc';
import { dailyQuestS3Rpc } from '@/lib/rpc/daily_quest_s3_rpc';
import { homeworkRpc } from '@/lib/rpc/homework_check_rpc';
import { resolveAssetUrl } from '@/lib/assets/asset_urls';
import { HomeCustomizationPanel } from '@/features/dashboard/HomeCustomizationPanel';
import { homePersonalizationRpc, type HomePersonalization, type HomeShowcaseSlot } from '@/lib/rpc/home_personalization_rpc';
import { getEquippedCharacterImageUrl, useMyEquippedCharacter } from '@/hooks/useEquippedCharacters';
import { BrandWorldPanel, BrandWorldSummaryButton } from '@/features/dashboard/BrandWorldPanel';
import { HomeServiceActivity } from '@/features/market/service_activity/HomeServiceActivity';
import { HomeServiceAdStrip } from '@/features/dashboard/HomeServiceAdStrip';
import { EmergencyQuestDetailModal, type EmergencyQuestDetail } from '@/features/dashboard/EmergencyQuestDetailModal';
import { newbieSupportRpc, type NewbieSummary } from '@/lib/rpc/newbie_support_rpc';
import { expeditionRpc } from '@/lib/rpc/expedition_rpc';
import { pvpRpc } from '@/lib/rpc/pvp_rpc';
import { WatchtowerHomeStrip, useWatchtowerHomeStatus } from '@/features/watchtower/WatchtowerHomeStrip'; // WATCHTOWER_P1_20261216
import { MONTHLY_CELEBRATION_BUTTON_LABEL, MonthlyCelebrationModal, shouldOpenMonthlyCelebration } from '@/features/dashboard/MonthlyCelebrationModal';

// =====================================================================
// 메인 컴포넌트
// =====================================================================

export default function DashboardPage() {
  const student = useCurrentStudent();
  const studentId = useStudentId();
  const classroomId = useClassroomId();
  const { wallet, isLoading: walletLoading } = useWallet();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { call: callFeature4, isLoading: feature4Loading } = useRpcCall();
  const { emergencies } = useActiveEmergencies();
  const showToast = useToastStore(s=>s.show);
  const gmTrialQuery = useGrandmasterTrial(wallet?.bv);
  const liveTier = capTierForTrial(calculateTierFromBv(wallet?.bv ?? 0), gmTrialQuery.data?.status === 'PASSED');
  const liveNextTier = getNextTier(liveTier);
  const equippedCharacterQuery = useMyEquippedCharacter();
  const worldMarkerAvatarUrl = getEquippedCharacterImageUrl(equippedCharacterQuery.character, 'avatar');
  const newbieSupportSummaryQuery = useQuery<NewbieSummary | null>({
    queryKey: ['newbie-support-summary', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const result = await newbieSupportRpc.studentSummary(supabase);
      return result.success ? result.data : null;
    },
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const dailyQuestAccessQuery = useQuery({
    queryKey: ['daily-quest-s3-home-access', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const result = await dailyQuestS3Rpc.getManagerAccess(supabase);
      if (!result.success) return null;
      return result.data;
    },
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  
  // BRAND_HOMEWORK_HOME_ENTRY_V1: use server-side role checks, not a displayed role name.
  const homeworkAccessQuery = useQuery({
    queryKey: ['homework-manager-home-access', studentId],
    enabled: Boolean(studentId),
    queryFn: () => homeworkRpc.access(supabase),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  // 모달 상태
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [homeCustomizeOpen, setHomeCustomizeOpen] = useState(false);
  const [homeCustomizeSlot, setHomeCustomizeSlot] = useState<1 | 2 | 3>(1);
  const [brandWorldOpen, setBrandWorldOpen] = useState(false);
  const [emergencyQuestOpen, setEmergencyQuestOpen] = useState(false);
  const [celebrationOpen, setCelebrationOpen] = useState(false);

  const openHomeCustomize = (slotNo: 1 | 2 | 3 = 1) => {
    setHomeCustomizeSlot(slotNo);
    setHomeCustomizeOpen(true);
  };

  // Expired emergencies are finalized once per minute by DB pg_cron.
  // Avoid duplicate write/lock work on every student home entry.

// Feature 4.1.1: 홈 Realtime은 테이블별 채널을 분리한다.
  // 선택 기능의 테이블 하나가 아직 migration/schema-cache에 없어도
  // 우편·돌발퀘스트 등 다른 실시간 갱신이 함께 죽지 않도록 하는 안정화 조치다.
  useEffect(() => {
    if (!studentId || !classroomId) return;
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard', studentId, classroomId] });
    };

    const channels = [
      supabase.channel(`dashboard:mail:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mail_messages', filter: `recipient_id=eq.${studentId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:alerts:${studentId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'global_alerts', filter: `classroom_id=eq.${classroomId}` }, (payload) => {
          invalidate();
          const alert = payload.new as { message?: string; emoji?: string | null };
          const message = String(alert.message ?? '').trim();
          if (message.includes('새 길드 미션')) {
            void queryClient.invalidateQueries({ queryKey: ['guild3-student-board'] });
            showToast({ title: '🗺️ 새 길드 미션이 공개됐어요', description: message, variant: 'info', duration: 7000 });
          } else if (message) {
            showToast({ title: `${alert.emoji ?? '🔔'} 새 알림`, description: message, variant: 'info', duration: 5000 });
          }
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'global_alerts', filter: `classroom_id=eq.${classroomId}` }, invalidate)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'global_alerts', filter: `classroom_id=eq.${classroomId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:alert-reads:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'global_alert_reads', filter: `student_id=eq.${studentId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:quests:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'emergency_quests', filter: `classroom_id=eq.${classroomId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:quest-completions:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'emergency_quest_completions', filter: `student_id=eq.${studentId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:assignments:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments', filter: `classroom_id=eq.${classroomId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:achievement-applications:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'achievement_applications', filter: `student_id=eq.${studentId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:student-achievements:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'student_achievements', filter: `student_id=eq.${studentId}` }, invalidate)
        .subscribe(),
      supabase.channel(`dashboard:credit:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'credit_scores', filter: `student_id=eq.${studentId}` }, () => {
          void queryClient.invalidateQueries({ queryKey: ['dashboard', studentId, classroomId] });
        })
        .subscribe(),
      // 4.1 migration이 아직 적용되지 않은 DB에서는 이 채널만 실패할 수 있다.
      // 핵심 알림 채널과 분리했기 때문에 우편/퀘스트 실시간 갱신은 계속 동작한다.
      supabase.channel(`dashboard:quest-requests:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'emergency_quest_requests', filter: `student_id=eq.${studentId}` }, invalidate)
        .subscribe(),
    ];

    return () => {
      channels.forEach((channel) => { void supabase.removeChannel(channel); });
    };
  }, [studentId, classroomId, queryClient, showToast]);

  // Home personalization realtime은 dashboard core와 독립 채널로 유지한다.
  // 선택 기능 실패가 우편/알림/퀘스트 realtime에 전파되지 않도록 분리한다.
  useEffect(() => {
    if (!studentId) return;
    const invalidateHome = () => {
      void queryClient.invalidateQueries({ queryKey: ['home-customization'] });
    };

    const channels = [
      supabase.channel(`home-customization:showcase:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'student_home_showcase_slots', filter: `student_id=eq.${studentId}` }, invalidateHome)
        .subscribe(),
      supabase.channel(`home-customization:cosmetics:${studentId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'student_cosmetic_ownerships', filter: `student_id=eq.${studentId}` }, invalidateHome)
        .subscribe(),
    ];

    return () => {
      channels.forEach((channel) => { void supabase.removeChannel(channel); });
    };
  }, [studentId, queryClient]);
  
  // 부가 데이터 조회 (병렬)
  const { data: dashboardData } = useDashboardData(studentId, classroomId);
  // Home uses the daily credit_scores snapshot; detailed real-time calculation stays off the hot path.
  const homeCreditGrade = dashboardData?.creditGrade ?? 'B';
  const homeCreditScore = dashboardData?.creditScore ?? 500;
  const homeCustomizationQuery = useHomePersonalization(studentId);
  const emergencyQuest = dashboardData?.emergencyQuest ?? null;

  useEffect(() => {
    if (emergencyQuestOpen && !emergencyQuest) {
      setEmergencyQuestOpen(false);
    }
  }, [emergencyQuestOpen, emergencyQuest]);

  useEffect(() => {
    if (!studentId) return;
    setCelebrationOpen(shouldOpenMonthlyCelebration(studentId));
  }, [studentId]);

  const requestEmergencyQuestCompletion = async () => {
    if (!studentId || !classroomId || !emergencyQuest) return;
    if (emergencyQuest.requestStatus === 'PENDING' || emergencyQuest.requestStatus === 'APPROVED') return;

    const requestId = await callFeature4(
      () => feature4Rpc.requestEmergencyQuestCompletion(supabase, {
        p_student_id: studentId,
        p_quest_id: emergencyQuest.id,
      }),
      {
        successTitle: '완료 요청을 보냈어요',
        successDescription: '선생님이 확인·승인하면 보상이 지급됩니다.',
      }
    );

    if (requestId === null) return;

    queryClient.setQueryData<DashboardData>(
      ['dashboard', studentId, classroomId],
      (old) => old?.emergencyQuest?.id === emergencyQuest.id
        ? {
            ...old,
            emergencyQuest: { ...old.emergencyQuest, requestStatus: 'PENDING', requestNote: null },
          }
        : old
    );
    setEmergencyQuestOpen(false);
    void queryClient.invalidateQueries({ queryKey: ['dashboard', studentId, classroomId] });
  };


  
  if (!student) return null;
  
  return (
    <div className="relative min-h-screen">
      {/* 배경 일러스트 스킨 — dashboard core query와 분리된 Home personalization contract */}
      <BackgroundSkin imageUrl={homeCustomizationQuery.data?.background?.resource_url ?? null} />
      
      {/* 상단 헤더 — 정체성 + 재화 */}
      <TopHeader bvMonthlyDelta={dashboardData?.bvMonthlyDelta ?? 0} />
      
      {/* 유틸리티 row — 출석·우편·알림·설정 (우측 정렬) */}
      <UtilityRow
        onAttendanceClick={() => setAttendanceOpen(true)}
        onMailClick={() => navigate('/mail?tab=mail')}
        onAlertsClick={() => navigate('/mail?tab=alerts')}
        onHomeCustomizeClick={() => openHomeCustomize(1)}
        attendanceUnclaimed={dashboardData?.attendanceUnclaimed ?? false}
        mailUnreadCount={dashboardData?.mailUnreadCount ?? 0}
        alertsUnreadCount={dashboardData?.alertsUnreadCount ?? 0}
      />
      
      {/* 메뉴 row — 친구·길드·시장·랭킹 (아래줄, 우측 정렬) */}
      <TopMenuRow guildAlertCount={dashboardData?.guildAlertCount ?? 0} />

      <div className="relative z-10 mx-4 mt-2 flex justify-end">
        <button
          type="button"
          onClick={() => setCelebrationOpen(true)}
          className="rounded-full border border-gold/30 bg-bg-card/70 px-3 py-1.5 text-xs font-bold text-gold transition hover:border-gold/60 hover:bg-gold/10"
        >
          {MONTHLY_CELEBRATION_BUTTON_LABEL}
        </button>
      </div>
      
      {/* 상단 메뉴와 카드가 해상도에 따라 겹치지 않도록 카드 레일을 absolute가 아닌 레이아웃 흐름에 둔다. */}
      <div className="relative z-10 lg:grid lg:grid-cols-[minmax(0,1fr)_164px] lg:gap-4 lg:items-start">
        <div className="min-w-0">
          <NewbieSupportHomeBanner summary={newbieSupportSummaryQuery.data ?? null} onClick={() => navigate('/newbie-support')} />
          {/* 비상사태는 시스템 오류가 아니라 세계 안의 사건으로 명시적으로 표시 */}
          <EmergencyStatusBanner emergencies={emergencies} />

          {/* 돌발 퀘스트 배너 */}
          <EmergencyQuestBanner
            quest={emergencyQuest}
            onClick={emergencyQuest ? () => setEmergencyQuestOpen(true) : undefined}
          />

          <AssignmentNoticeBanner
            count={dashboardData?.assignmentNoticeCount ?? 0}
            onClick={() => navigate('/assignments')}
          />

          {dailyQuestAccessQuery.data?.is_manager && (
            <button
              type="button"
              onClick={() => navigate('/daily-quest')}
              className="mx-4 mt-2 flex w-[calc(100%-32px)] items-center justify-between gap-3 rounded-card-lg border border-gold/30 bg-gradient-to-r from-gold/10 to-brand-primary/10 px-4 py-3 text-left hover-lift"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 flex-none items-center justify-center rounded-card-md bg-gold/15 text-xl">📋</div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-white">일일퀘스트 관리자 업무</div>
                  <div className="mt-0.5 truncate text-2xs font-bold text-text-secondary">오늘 체크리스트를 기록하고 선생님께 제출하세요.</div>
                </div>
              </div>
              <span className="flex-none text-sm font-black text-gold">열기 →</span>
            </button>
          )}

          {/* BRAND_HOMEWORK_HOME_BANNER_V1: separate from the clickable primary-job history card. */}
          {homeworkAccessQuery.data?.can_operate === true && homeworkAccessQuery.data?.is_teacher === false && (
            <button
              type="button"
              onClick={() => navigate('/homework-manager')}
              aria-label="제출관리관 과제 검수대 열기"
              className="mx-4 mt-2 flex w-[calc(100%-32px)] items-center justify-between gap-3 rounded-card-lg border border-sky-400/30 bg-gradient-to-r from-sky-500/10 to-brand-primary/10 px-4 py-3 text-left transition hover:border-sky-300/50 hover:bg-sky-500/15"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 flex-none items-center justify-center rounded-card-md bg-sky-400/15 text-xl">📜</div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-white">제출관리관 업무 · 과제 검수대</div>
                  <div className="mt-0.5 truncate text-2xs font-bold text-text-secondary">과제 등록 · 제출 검사 · 지난 기록 확인</div>
                </div>
              </div>
              <span className="flex-none text-sm font-black text-sky-200">열기 →</span>
            </button>
          )}

          {/* H3 학생 P2P 서비스 광고 — 시스템/업무 배너 뒤, 개인화 Stage 앞 */}
          <HomeServiceActivity />
          <HomeServiceAdStrip />

          {/* Home Personalization Stage — fixed 3-slot 편린 전시 */}
          <CenterStage
            slots={homeCustomizationQuery.data?.showcase_slots ?? []}
            isLoading={homeCustomizationQuery.isLoading}
            isError={homeCustomizationQuery.isError}
            onRetry={() => { void homeCustomizationQuery.refetch(); }}
            onCustomize={openHomeCustomize}
          />

          <BrandWorldSummaryButton
            tier={liveTier}
            currentBv={wallet?.bv ?? 0}
            nextTier={liveNextTier}
            isOpen={brandWorldOpen}
            onToggle={() => setBrandWorldOpen((open) => !open)}
          />

          <BrandWorldPanel
            isOpen={brandWorldOpen}
            onClose={() => setBrandWorldOpen(false)}
            tier={liveTier}
            currentBv={wallet?.bv ?? 0}
            nextTier={liveNextTier}
            achievementsEarned={dashboardData?.achievementsEarned ?? 0}
            achievementsTotal={dashboardData?.achievementsTotal ?? 0}
            studentName={student.studentName}
            brandName={student.brandName}
            markerAvatarUrl={worldMarkerAvatarUrl}
            markerEmoji={equippedCharacterQuery.character?.resourceKind === 'EMOJI' ? equippedCharacterQuery.character.emoji : null}
          />

          {/* WATCHTOWER_P1_20261216: 할 일이 있을 때만 보이는 망루 알림 띠 */}
          <WatchtowerHomeStrip />

          <FutureHomeShortcuts />
        </div>

        {/* 우측 카드 레일은 메뉴 row 아래의 별도 grid column이므로 어떤 해상도에서도 메뉴와 겹치지 않는다. */}
        <aside className="hidden lg:flex pr-4 pt-3 w-[180px] flex-col gap-2.5">
          <TierCard
            tier={liveTier}
            currentBv={wallet?.bv ?? 0}
            nextBv={liveNextTier?.bvFrom ?? (wallet?.bv ?? 0)}
          />
          <AchievementCard
            earned={dashboardData?.achievementsEarned ?? 0}
            total={dashboardData?.achievementsTotal ?? 0}
            epicCount={dashboardData?.epicCount ?? 0}
            hiddenCount={dashboardData?.hiddenCount ?? 0}
          />
          <CreditCard
            grade={homeCreditGrade}
            score={homeCreditScore}
          />
          <PrimaryJobCard
            jobName={dailyQuestAccessQuery.data?.job_name ?? null}
            dailyWage={dailyQuestAccessQuery.data?.daily_wage ?? null}
          />
        </aside>
      </div>

      <div className="relative z-10 mx-4 mt-2 grid grid-cols-2 gap-2 lg:hidden">
        <TierCard tier={liveTier} currentBv={wallet?.bv ?? 0} nextBv={liveNextTier?.bvFrom ?? (wallet?.bv ?? 0)} />
        <AchievementCard earned={dashboardData?.achievementsEarned ?? 0} total={dashboardData?.achievementsTotal ?? 0} epicCount={dashboardData?.epicCount ?? 0} hiddenCount={dashboardData?.hiddenCount ?? 0} />
        <CreditCard grade={homeCreditGrade} score={homeCreditScore} />
        <PrimaryJobCard jobName={dailyQuestAccessQuery.data?.job_name ?? null} dailyWage={dailyQuestAccessQuery.data?.daily_wage ?? null} />
      </div>
      
      {/* 하단 네비게이션 */}
      <BottomNav />
      
      {/* 출석은 기존 모달 유지, 우편·알림은 Feature4A 통합 페이지로 이동 */}
      <AttendanceModal isOpen={attendanceOpen} onClose={() => setAttendanceOpen(false)} />
      <EmergencyQuestDetailModal
        isOpen={emergencyQuestOpen}
        quest={emergencyQuest}
        isSubmitting={feature4Loading}
        onClose={() => setEmergencyQuestOpen(false)}
        onRequestCompletion={requestEmergencyQuestCompletion}
      />
      {studentId && (
        <HomeCustomizationPanel
          isOpen={homeCustomizeOpen}
          onClose={() => setHomeCustomizeOpen(false)}
          studentId={studentId}
          personalization={homeCustomizationQuery.data}
          initialSection="showcase"
          initialSlot={homeCustomizeSlot}
        />
      )}

      <MonthlyCelebrationModal
        isOpen={celebrationOpen}
        studentId={studentId}
        onClose={() => setCelebrationOpen(false)}
      />
    </div>
  );
}

// =====================================================================
// Future Home Shortcuts — H2.3 locked disabled state
// =====================================================================

function FutureHomeShortcuts() {
  const navigate = useNavigate();
  // RAID_TEASER_20261207: 특별 보스 예고 중에는 레이드관문 아이콘이 닫힌 장미(결전의 날에는 피어난 장미)
  const teaserQuery = useRaidTeaserState();
  const teaserRose = teaserQuery.data?.active ? teaserQuery.data.rose ?? null : null;
  const expeditionBoardQuery = useQuery({
    queryKey: ['expedition-board'],
    queryFn: async () => {
      const result = await expeditionRpc.board(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const expeditionEnabled = expeditionBoardQuery.data?.enabled === true;
  // WATCHTOWER_P1_20261216: 네 번째 관문 — 회고의 망루 (열려 있으면 초록 점)
  const watchtowerQuery = useWatchtowerHomeStatus();
  const watchtowerEnabled = watchtowerQuery.data?.enabled === true;
  const watchtowerOpen = watchtowerEnabled && watchtowerQuery.data?.is_open === true;
  // PVP_MENU_20270102: 편린 PVP (대회가 진행 중이면 초록 점)
  const pvpQuery = useQuery({ queryKey: ['pvp-state', null], queryFn: () => pvpRpc.state(supabase), staleTime: 60_000, refetchInterval: 60_000, retry: 1 });
  const pvpOpen = pvpQuery.data?.event.status === 'LIVE' && pvpQuery.data.days.some((d) => d.phase === 'OPEN' || d.phase === 'LOCKED');
  const shortcuts = [
    {
      emoji: '🔮',
      label: '차원관문',
      enabled: true,
      to: '/dimensional-gate',
    },
    {
      emoji: '⚔️',
      label: '레이드관문',
      enabled: true,
      to: '/raid',
    },
    {
      emoji: '🥊',
      label: '편린 PVP',
      enabled: true,
      to: '/pvp',
    },
    {
      emoji: '🧭',
      label: '편린 원정대',
      enabled: expeditionEnabled,
      to: '/characters?tab=expedition',
    },
    {
      emoji: '🔥',
      label: '회고의 망루',
      enabled: watchtowerEnabled,
      to: '/watchtower',
    },
  ] as const;

  return (
    <div
      aria-label="B.R.A.N.D 콘텐츠 관문"
      className="relative z-10 mx-4 mb-1 grid grid-cols-5 gap-1 sm:gap-1.5 lg:mx-0"
    >
      {teaserRose && <TeaserStyles />}
      {shortcuts.map((shortcut) => {
        return (
          <button
            key={shortcut.label}
            type="button"
            disabled={!shortcut.enabled}
            aria-disabled={!shortcut.enabled}
            onClick={() => { if (shortcut.enabled && shortcut.to) navigate(shortcut.to); }}
            className={
              shortcut.enabled
                ? 'flex h-12 min-w-0 flex-col sm:h-10 sm:flex-row items-center justify-center gap-0 rounded-card-md sm:rounded-pill border border-yellow-300/45 bg-yellow-400/10 px-0.5 text-[11px] font-black text-yellow-100 backdrop-blur-card transition hover:border-yellow-200/75 hover:bg-yellow-400/20 sm:gap-1 sm:px-1.5 sm:text-xs'
                : 'flex h-12 min-w-0 flex-col sm:h-10 sm:flex-row cursor-not-allowed items-center justify-center gap-0 rounded-card-md sm:rounded-pill border border-cyan-300/20 bg-bg-card/65 px-0.5 text-[11px] font-black text-cyan-100/55 backdrop-blur-card sm:gap-1 sm:px-1.5 sm:text-xs'
            }
          >
            <span aria-hidden="true" className="flex flex-none items-center">
              {shortcut.to === '/raid' && teaserRose ? <TeaserRoseIcon state={teaserRose} size={16} /> : shortcut.emoji}
            </span>
            <span className="whitespace-nowrap">{shortcut.label}</span>
            {((shortcut.to === '/watchtower' && watchtowerOpen) || (shortcut.to === '/pvp' && pvpOpen)) && (
              <span aria-label="개방 중" className="h-1.5 w-1.5 flex-none rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
            )}
          </button>
        );
      })}
    </div>
  );
}
// =====================================================================
// Home Personalization Stage — fixed 3-slot Fragment Showcase Lite
// =====================================================================

function CenterStage({
  slots,
  isLoading,
  isError,
  onRetry,
  onCustomize,
}: {
  slots: HomeShowcaseSlot[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCustomize: (slotNo: 1 | 2 | 3) => void;
}) {
  const slotMap = new Map(slots.map((slot) => [slot.slot_no, slot]));
  const hasCharacter = slots.some((slot) => slot.character_id != null);

  return (
    <section
      aria-label="홈 편린 전시"
      className="relative z-[5] mt-3 h-[clamp(260px,64vw,330px)] overflow-hidden lg:mt-2 lg:h-[330px]"
    >
      <div className="pointer-events-none absolute left-4 top-3 z-10">
        <div className="text-[9px] font-black tracking-[0.18em] text-white/35">FRAGMENT SHOWCASE</div>
        <div className="mt-0.5 text-xs font-black text-white/70">편린 3슬롯 전시</div>
      </div>

      <div className="pointer-events-none absolute inset-x-[7%] bottom-1 h-20 rounded-[50%] bg-gradient-to-r from-transparent via-brand-primary/10 to-transparent blur-2xl" />
      <div className="pointer-events-none absolute inset-x-[9%] bottom-5 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />

      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="rounded-pill border border-line bg-bg-card/75 px-4 py-2 text-xs font-bold text-text-secondary backdrop-blur-card">
            편린 전시를 불러오는 중...
          </div>
        </div>
      )}

      {!isLoading && isError && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-card-md border border-line bg-bg-card/85 px-4 py-3 text-xs font-black text-white backdrop-blur-card"
          >
            ⚠️ 홈 전시를 불러오지 못했어요 · 다시 시도
          </button>
        </div>
      )}

      {!isLoading && !isError && (
        <>
          <ShowcaseSlot slot={slotMap.get(2)} slotNo={2} position="left" onCustomize={onCustomize} />
          <ShowcaseSlot slot={slotMap.get(3)} slotNo={3} position="right" onCustomize={onCustomize} />
          <ShowcaseSlot slot={slotMap.get(1)} slotNo={1} position="primary" onCustomize={onCustomize} />

          {!hasCharacter && (
            <button
              type="button"
              onClick={() => onCustomize(1)}
              className="absolute bottom-7 left-1/2 z-[6] -translate-x-1/2 rounded-pill border border-white/10 bg-black/30 px-3 py-1.5 text-[10px] font-black text-white/60 backdrop-blur-sm transition hover:border-brand-primary/40 hover:text-white"
            >
              🎨 홈 꾸미기에서 편린을 배치하세요
            </button>
          )}
        </>
      )}
    </section>
  );
}

function ShowcaseSlot({
  slot,
  slotNo,
  position,
  onCustomize,
}: {
  slot: HomeShowcaseSlot | undefined;
  slotNo: 1 | 2 | 3;
  position: 'primary' | 'left' | 'right';
  onCustomize: (slotNo: 1 | 2 | 3) => void;
}) {
  if (!slot?.character_id) {
    return <EmptyShowcaseSlot slotNo={slotNo} position={position} onCustomize={onCustomize} />;
  }
  return <ShowcaseCharacter slot={slot} slotNo={slotNo} position={position} onCustomize={onCustomize} />;
}

function EmptyShowcaseSlot({
  slotNo,
  position,
  onCustomize,
}: {
  slotNo: 1 | 2 | 3;
  position: 'primary' | 'left' | 'right';
  onCustomize: (slotNo: 1 | 2 | 3) => void;
}) {
  const positionClass = {
    primary: 'left-1/2 bottom-[19%] z-[3] -translate-x-1/2',
    left: 'left-[19%] bottom-[15%] z-[2] -translate-x-1/2',
    right: 'right-[19%] bottom-[15%] z-[2] translate-x-1/2',
  }[position];
  const sizeClass = position === 'primary' ? 'h-24 w-24 lg:h-28 lg:w-28' : 'h-[72px] w-[72px] lg:h-20 lg:w-20';

  return (
    <button
      type="button"
      onClick={() => onCustomize(slotNo)}
      className={`absolute flex flex-col items-center gap-2 ${positionClass}`}
      aria-label={`편린 슬롯 ${slotNo} 배치하기`}
    >
      <div className={`flex ${sizeClass} items-center justify-center rounded-full border border-dashed border-white/20 bg-white/[0.035] text-2xl font-light text-white/30 backdrop-blur-sm transition hover:border-brand-primary/55 hover:bg-brand-primary/10 hover:text-white/70`}>
        +
      </div>
      <span className="rounded-pill border border-white/10 bg-black/25 px-2 py-1 text-[9px] font-black tracking-[0.12em] text-white/35 backdrop-blur-sm">
        SLOT {slotNo}
      </span>
    </button>
  );
}

function ShowcaseCharacter({
  slot,
  slotNo,
  position,
  onCustomize,
}: {
  slot: HomeShowcaseSlot;
  slotNo: 1 | 2 | 3;
  position: 'primary' | 'left' | 'right';
  onCustomize: (slotNo: 1 | 2 | 3) => void;
}) {
  const [preferredImageFailed, setPreferredImageFailed] = useState(false);
  const [baseImageFailed, setBaseImageFailed] = useState(false);
  const baseImageUrl = slot.full_image_url
    ?? slot.card_image_url
    ?? slot.avatar_image_url
    ?? slot.resource_url
    ?? null;
  const preferredImageUrl = slot.visual_variant_no === 3 && slot.showcase_image_url_3
    ? slot.showcase_image_url_3
    : slot.visual_variant_no === 2 && slot.showcase_image_url_2
      ? slot.showcase_image_url_2
      : baseImageUrl;
  const imageUrl = preferredImageFailed && preferredImageUrl !== baseImageUrl
    ? baseImageUrl
    : preferredImageUrl;

  useEffect(() => {
    setPreferredImageFailed(false);
    setBaseImageFailed(false);
  }, [slot.character_id, slot.visual_variant_no, preferredImageUrl, baseImageUrl]);

  const positionClass = {
    primary: 'left-1/2 bottom-0 z-[3] h-[94%] w-[58%] -translate-x-1/2 lg:w-[48%]',
    left: 'left-[2%] bottom-[1%] z-[2] h-[72%] w-[39%] lg:left-[5%] lg:h-[76%] lg:w-[34%]',
    right: 'right-[2%] bottom-[1%] z-[2] h-[72%] w-[39%] lg:right-[5%] lg:h-[76%] lg:w-[34%]',
  }[position];

  return (
    <button
      type="button"
      onClick={() => onCustomize(slotNo)}
      className={`absolute flex items-end justify-center ${positionClass} cursor-pointer rounded-[20px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/70`}
      aria-label={`편린 슬롯 ${slotNo} 변경하기 · ${slot.name ?? '편린'}`}
      title="클릭해서 전시 편린 변경"
    >
      {!baseImageFailed && imageUrl && slot.resource_kind !== 'EMOJI' ? (
        <img
          src={resolveAssetUrl(imageUrl, 'character')}
          alt={slot.name ?? '편린'}
          className="pointer-events-none h-full w-full object-contain object-bottom drop-shadow-[0_14px_18px_rgba(0,0,0,0.45)] transition-[filter,transform] duration-200 hover:brightness-110"
          loading={position === 'primary' ? 'eager' : 'lazy'}
          onError={() => {
            if (imageUrl !== baseImageUrl && baseImageUrl) {
              setPreferredImageFailed(true);
            } else {
              setBaseImageFailed(true);
            }
          }}
        />
      ) : (
        <div className="pointer-events-none mb-[18%] flex h-24 w-24 items-center justify-center rounded-full border border-white/15 bg-black/25 text-6xl backdrop-blur-sm">
          {slot.emoji ?? '✨'}
        </div>
      )}
    </button>
  );
}

// =====================================================================
// 대시보드 부가 데이터 조회
// =====================================================================

interface DashboardData {
  // 알림 카운트
  attendanceUnclaimed: boolean;
  mailUnreadCount: number;
  alertsUnreadCount: number;
  guildAlertCount: number;
  
  // 돌발 퀘스트
  emergencyQuest: EmergencyQuestDetail | null;
  
  // 우측 카드
  achievementsEarned: number;
  achievementsTotal: number;
  epicCount: number;
  hiddenCount: number;
  creditGrade: 'S' | 'A+' | 'A' | 'B+' | 'B' | 'C' | 'D';
  creditScore: number;
  nextTierBv: number;
  
  // BV
  bvMonthlyDelta: number;

  // 과제 알림
  assignmentNoticeCount: number;
}

function useDashboardData(
  studentId: number | null,
  classroomId: number | null
) {
  return useQuery<DashboardData>({
    queryKey: ['dashboard', studentId, classroomId],
    queryFn: async () => {
      if (!studentId || !classroomId) {
        throw new Error('학생 정보 없음');
      }
      
      // 병렬 조회 (성능 최적화)
      const [
        mailRes,
        alertsRes,
        achievementsRes,
        creditRes,
        emergencyQuestRes,
        bvMonthlyRes,
        assignmentNoticeRes,
      ] = await Promise.all([
        // 1. 미읽 메일 카운트
        supabase
          .from('mail_messages')
          .select('id', { count: 'exact', head: true })
          .eq('recipient_id', studentId)
          .eq('is_read', false)
          .is('recalled_at', null),
        
        // 2. Feature4A — 활성 알림 + 본인 읽음 기록을 함께 조회해 실제 미읽음 수 계산
        Promise.all([
          supabase
            .from('global_alerts')
            .select('id, expires_at, status')
            .eq('classroom_id', classroomId)
            .eq('status', 'ACTIVE'),
          supabase
            .from('global_alert_reads')
            .select('alert_id')
            .eq('student_id', studentId),
        ]),
        
        // 3. 업적 통계 — 도감과 동일한 SECRET-safe catalog를 사용한다.
        // 미공개 히든도 placeholder 1개로 총 업적 수에는 포함되며, 정확한 업적 점수는 반환되지 않는다.
        achievementA1Rpc.studentCatalog(supabase),
        
        // 4. 최신 신용점수
        supabase
          .from('credit_scores')
          .select('grade, total_score')
          .eq('student_id', studentId)
          .order('calculated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        
        // 5. Feature4B — 미완료 활성 돌발 퀘스트
        Promise.all([
          supabase
            .from('emergency_quests')
            .select('id, title, description, reward_gold, reward_bv, reward_crystal, expires_at')
            .eq('classroom_id', classroomId)
            .eq('status', 'ACTIVE')
            .lte('starts_at', new Date().toISOString())
            .gt('expires_at', new Date().toISOString())
            .order('expires_at', { ascending: true })
            .limit(20),
          supabase
            .from('emergency_quest_requests')
            .select('quest_id,status,note')
            .eq('student_id', studentId),
          supabase
            .from('emergency_quest_completions')
            .select('quest_id')
            .eq('student_id', studentId),
        ]),
        
        // 6. BV 이번 달 실제 순증가량 — KST 월 경계 + reversal net 반영
        newbieSupportRpc.currentMonthBvDelta(supabase),

        // 7. 공개 과제 중 아직 제출하지 않은 과제 수
        Promise.all([
          supabase
            .from('assignments')
            .select('id')
            .eq('classroom_id', classroomId)
            .eq('status', 'PUBLISHED'),
          supabase
            .from('assignment_submissions')
            .select('assignment_id,status')
            .eq('student_id', studentId),
        ]),
      ]);
      
      // 업적 통계 집계: 업적도감과 같은 catalog를 기준으로 하여 홈의 분모/분자가 항상 일치한다.
      if (achievementsRes.success === false) throw new Error(achievementsRes.error);
      const achievementCatalog = achievementsRes.data ?? [];
      const earnedAchievements = achievementCatalog.filter((a) => a.is_earned);
      const epicCount = earnedAchievements.filter((a) => a.grade === '에픽' || a.grade === '초월').length;
      const hiddenCount = earnedAchievements.filter((a) => a.grade === '히든').length;
      
      // Feature4B: 이미 완료한 돌발 퀘스트는 배너에서 제외
      const [questListRes, questRequestRes, questCompletionRes] = emergencyQuestRes as any;
      const completedQuestIds = new Set((questCompletionRes?.data ?? []).map((r: any) => r.quest_id));
      const safeQuestRequestRows = questRequestRes?.error ? [] : (questRequestRes?.data ?? []);
      const requestByQuest = new Map<number, { status: 'PENDING' | 'APPROVED' | 'REJECTED'; note: string | null }>(
        safeQuestRequestRows.map((r: any) => [
          Number(r.quest_id),
          {
            status: r.status as 'PENDING' | 'APPROVED' | 'REJECTED',
            note: r.note == null ? null : String(r.note),
          },
        ])
      );
      const activeEmergencyQuest = (questListRes?.data ?? []).find((q: any) => !completedQuestIds.has(q.id)) ?? null;
      const activeQuestRequest = activeEmergencyQuest
        ? requestByQuest.get(Number(activeEmergencyQuest.id))
        : undefined;

      // Feature4A 실제 미읽음 알림 수
      const [activeAlertsRes, alertReadsRes] = alertsRes as any;
      const readAlertIds = new Set((alertReadsRes?.data ?? []).map((r: any) => r.alert_id));
      const nowMs = Date.now();
      const alertsUnreadCount = (activeAlertsRes?.data ?? []).filter((a: any) =>
        (!a.expires_at || new Date(a.expires_at).getTime() > nowMs) && !readAlertIds.has(a.id)
      ).length;

      const [assignmentListRes, submissionListRes] = assignmentNoticeRes as any;
      const submittedAssignmentIds = new Set((submissionListRes?.data ?? []).filter((x: any) => x.status !== 'RETURNED').map((x: any) => x.assignment_id));
      const assignmentNoticeCount = (assignmentListRes?.data ?? []).filter((x: any) => !submittedAssignmentIds.has(x.id)).length;

      // BV 이번 달 실제 순증가량. 정착 BV도 실제 지갑 증가이므로 포함하며,
      // 역대 월간 공식기록 제외는 DB의 MONTHLY_BV_GAIN exclusion에서 별도 처리한다.
      if (bvMonthlyRes.success === false) throw new Error(bvMonthlyRes.error);
      const bvDelta = Number(bvMonthlyRes.data.delta_bv ?? 0);
      
      // 다음 티어 BV 임계값 (Stage 4의 calculate_tier_from_bv 역산)
      // TODO Sub-step 6-D: PostgreSQL 함수로 정확한 계산
      const nextTierBv = 1700;  // 임시
      
      return {
        attendanceUnclaimed: false,  // TODO: 우편함에 출석 보상 있는지
        mailUnreadCount: mailRes.count ?? 0,
        alertsUnreadCount,
        guildAlertCount: 0,  // TODO: 길드 알림
        emergencyQuest: activeEmergencyQuest
          ? {
              id: Number(activeEmergencyQuest.id),
              title: String(activeEmergencyQuest.title),
              description: String(activeEmergencyQuest.description ?? ''),
              expiresAt: String(activeEmergencyQuest.expires_at),
              rewardGold: Number(activeEmergencyQuest.reward_gold ?? 0),
              rewardBv: Number(activeEmergencyQuest.reward_bv ?? 0),
              rewardCrystal: Number(activeEmergencyQuest.reward_crystal ?? 0),
              requestStatus: activeQuestRequest?.status ?? null,
              requestNote: activeQuestRequest?.note ?? null,
            }
          : null,
        achievementsEarned: earnedAchievements.length,
        achievementsTotal: achievementCatalog.length,
        epicCount,
        hiddenCount,
        creditGrade: (creditRes.data?.grade ?? 'B') as any,
        creditScore: creditRes.data?.total_score ?? 500,
        nextTierBv,
        bvMonthlyDelta: bvDelta,
        assignmentNoticeCount,
      };
    },
    enabled: studentId !== null && classroomId !== null,
    staleTime: 1000 * 60 * 2,  // 2분 캐시
  });
}

function useHomePersonalization(studentId: number | null) {
  return useQuery<HomePersonalization>({
    queryKey: ['home-customization', studentId],
    enabled: studentId !== null,
    queryFn: async () => {
      const result = await homePersonalizationRpc.get(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

function NewbieSupportHomeBanner({ summary, onClick }: { summary: NewbieSummary | null; onClick: () => void }) {
  const own = summary?.my_program ?? null;
  const mentoring = summary?.mentoring ?? [];
  if (!own && mentoring.length === 0) return null;
  const approved = Number(own?.approved_count ?? 0);
  const total = Math.max(1, Number(own?.total_count ?? 27));
  const progress = Math.min(100, Math.round((approved / total) * 100));
  return (
    <button
      type="button"
      onClick={onClick}
      className="mb-4 w-full overflow-hidden rounded-card-xl border border-gold/20 bg-gradient-to-r from-bg-card via-bg-card to-bv/10 text-left shadow-card transition hover:border-gold/40"
    >
      <div className="h-px w-full bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card-md border border-gold/20 bg-bg-deep text-xl shadow-inner">🌱</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="font-display text-base font-black text-white sm:text-lg">정착 지원 프로그램</div>
            <span className="rounded-pill border border-line bg-bg-deep px-2 py-0.5 text-[11px] font-black text-gold">정착 진행 상황</span>
          </div>
          {own ? (
            <>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-text-secondary">
                <span>퀘스트 <b className="text-white">{approved}/{total}</b></span>
                <span>복원 BV <b className="text-bv">{Number(own.regular_recovered_bv).toLocaleString()} / {Number(own.regular_pool_bv).toLocaleString()}</b></span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bg-deep">
                <div className="h-full rounded-full bg-bv transition-all" style={{ width: String(progress) + '%' }} />
              </div>
            </>
          ) : (
            <div className="mt-2 text-sm text-text-secondary">멘토로 <b className="text-white">{mentoring.length}명</b>의 정착을 돕고 있어요.</div>
          )}
          <div className="mt-2 text-[13px] leading-5 text-text-muted">완료 요청, 복원 BV와 멘토 도움 기록을 확인하세요.</div>
        </div>
        <span className="mt-1 shrink-0 text-xl font-black text-text-muted" aria-hidden>›</span>
      </div>
    </button>
  );
}

// =====================================================================
// Placeholder 모달 (다음 sub-step에서 실제 구현)
// =====================================================================

function PlaceholderModal({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center px-4"
      onClick={onClose}
    >
      <div
        className="glass-card max-w-sm w-full p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-4xl mb-3">🚧</div>
        <h2 className="font-display text-xl text-brand-gradient mb-2">{title}</h2>
        <p className="text-text-secondary text-sm mb-4 break-keep">
          이 모달은 다음 Sub-step에서 구현됩니다
        </p>
        <button
          onClick={onClose}
          className="px-6 py-2.5 bg-gradient-to-r from-brand-primary to-gold text-white rounded-pill font-extrabold text-sm shadow-brand-md"
        >
          닫기
        </button>
      </div>
    </div>
  );
}
