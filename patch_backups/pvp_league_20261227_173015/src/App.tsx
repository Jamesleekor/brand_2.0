// =====================================================================
// B.R.A.N.D 2.0 — App 라우팅 (Sub-step 6-B 갱신)
// =====================================================================
// Sub-step 6-A의 placeholder 라우팅을 실제 페이지로 교체.
// 보호된 라우트 + 학생/교사 분기 적용.
// =====================================================================

import { ServiceActivityLayout } from '@/features/market/service_activity/ServiceActivityNotifier';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';

import LoginPage from '@/features/auth/LoginPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import WalletPage from '@/features/wallet/WalletPage';
import ProfilePage from '@/features/profile/ProfilePage';
import AchievementPage from '@/features/achievement/AchievementPage';
import PrimaryJobArchivePage from '@/features/primary-job/PrimaryJobArchivePage';
import AchievementHelperPage from '@/features/achievement/AchievementHelperPage';
import CharacterCollectionPage from '@/features/character/CharacterCollectionPage';
import DimensionalGatePage from '@/features/character/DimensionalGatePage';
import MarketPage from '@/features/market/MarketPage';
import BakeryPage from '@/features/bakery/BakeryPage';
import EconomyGuardPage from '@/features/guard/EconomyGuardPage';
import DailyQuestManagerPage from '@/features/daily-quest/DailyQuestManagerPage';
import HomeworkManagerPage from '@/features/homework/HomeworkManagerPage';
import SavingsBankPage from '@/features/savings/SavingsBankPage';
import GuildPage from '@/features/guild/GuildPage';
import GuildAdmin from '@/features/guild/GuildAdmin';
import GuildScoreAdmin from '@/features/guild/GuildScoreAdmin';
import GuildMissionsPage from '@/features/guild/GuildMissionsPage';
import GuildMissionAdmin from '@/features/guild/GuildMissionAdmin';
import GuildPeerReviewPage from '@/features/guild/GuildPeerReviewPage';
import GuildPeerReviewAdmin from '@/features/guild/GuildPeerReviewAdmin';
import GuildMonthlyPage from '@/features/guild/GuildMonthlyPage';
import GuildScorePage from '@/features/guild/GuildScorePage';
import GuildConquestPage from '@/features/guild/GuildConquestPage';
import GuildMonthlyAdmin from '@/features/guild/GuildMonthlyAdmin';
import ArcadePage from '@/features/arcade/ArcadePage';
import RaidLobbyPage from '@/features/raid/RaidLobbyPage';
import RaidPortalPage from '@/features/raid/RaidPortalPage';
import RaidBattlePage from '@/features/raid/RaidBattlePage';
import RaidSquadPage from '@/features/raid/squad/RaidSquadPage'; // RAID_SQUAD_V1_20261212
import RaidSimRoomPage from '@/features/raid/squad/RaidSimRoomPage'; // RAID_SIM_ROOM_V1_20261224
import TeacherArcadePage from '@/features/arcade/TeacherArcadePage';
import RaidControlPage from '@/features/teacher/raid/RaidControlPage';
import ScarecrowContestPage from '@/features/teacher/raid/ScarecrowContestPage'; // SCARECROW_CONTEST_V1_20261224
import RaidBalanceLabPage from '@/features/teacher/raid/RaidBalanceLabPage';
import RaidBroadcastPage from '@/features/teacher/raid/RaidBroadcastPage';
// RAID_V15_E4A_BROADCAST_ROUTE
import { FriendsPage, RankingsPage, SettingsPage } from '@/features/social/social_pages';
import TeacherDashboard from '@/features/teacher/TeacherDashboard';
import ReviewQueue from '@/features/teacher/ReviewQueue';
import AchievementMasterAdmin from '@/features/teacher/AchievementMasterAdmin';
import AchievementStatisticsAdmin from '@/features/teacher/AchievementStatisticsAdmin';
import CharacterAdmin from '@/features/teacher/CharacterAdmin';
import ExpeditionAdminPage from '@/features/teacher/ExpeditionAdminPage';
import CosmeticAdmin from '@/features/teacher/CosmeticAdmin';
import CharacterRaidStatsAdmin from '@/features/teacher/CharacterRaidStatsAdmin';
import MarketInventoryAdmin from '@/features/teacher/MarketInventoryAdmin';
import SecondaryJobAdmin from '@/features/teacher/SecondaryJobAdmin';
import PrimaryJobAdmin from '@/features/teacher/PrimaryJobAdmin';
import DailyQuestSettlementAdmin from '@/features/teacher/DailyQuestSettlementAdmin';
import SavingsBankAdmin from '@/features/savings/SavingsBankAdmin';
import SecondaryJobPublicRequestAdmin from '@/features/teacher/SecondaryJobPublicRequestAdmin';
import SecondaryJobServiceAdmin from '@/features/teacher/SecondaryJobServiceAdmin';
import SecondaryJobReviewAdmin from '@/features/teacher/SecondaryJobReviewAdmin';
import ClassroomControl from '@/features/teacher/ClassroomControl';
import EqualizationContributionAdmin from '@/features/teacher/EqualizationContributionAdmin';
import CommunityFundingAdmin from '@/features/community-funding/CommunityFundingAdmin';
import WatchtowerPage from '@/features/watchtower/WatchtowerPage'; // WATCHTOWER_P1_20261216
import WatchtowerAdmin from '@/features/watchtower/WatchtowerAdmin'; // WATCHTOWER_P1_20261216
import AssetArrearsAdmin from '@/features/teacher/AssetArrearsAdmin';
import AuctionAdmin from '@/features/teacher/AuctionAdmin';
import AuctionBroadcastPage from '@/features/auction/AuctionBroadcastPage';
import GrandmasterBroadcastPage from '@/features/grandmaster/GrandmasterBroadcastPage'; // GM_ASCENSION_BROADCAST_WINDOW_20261222
import AnalyticsPage from '@/features/teacher/AnalyticsPage';
import MvpFoundationAdmin from '@/features/teacher/MvpFoundationAdmin';
import LoginHistoryAdmin from '@/features/teacher/LoginHistoryAdmin';
import CommunicationPage from '@/features/feature4/CommunicationPage';
import AssignmentsPage from '@/features/feature4/AssignmentsPage';
import RecordsPage from '@/features/feature4/RecordsPage';
import CommunicationAdmin from '@/features/feature4/CommunicationAdmin';
import OperationsAdmin from '@/features/feature4/OperationsAdmin';
import LearningAdmin from '@/features/feature4/LearningAdmin';
import RecordsAdmin from '@/features/feature4/RecordsAdmin';
import TestClassroomFixturePage from '@/features/teacher/TestClassroomFixturePage';
import NewbieSupportPage from '@/features/newbie/NewbieSupportPage';
import NewbieSupportAdmin from '@/features/teacher/NewbieSupportAdmin';
import GrandmasterTrialAdmin from '@/features/teacher/GrandmasterTrialAdmin';
import { ProtectedRoute, AppShell } from '@/components/layout/AppShell';
import { Suspense, lazy } from 'react';
import {
  StudentToolboxHome, StudentPersonalToolPage, StudentActivityPage, TeacherToolboxHub,
  TeacherPersonalToolPage, CreateActivityPage, ActivityConsolePage, ToolboxBroadcastPage,
} from '@/features/toolbox';
// QUIZ_ROYAL_V1: 모험가 도구함 · 길드 대항 퀴즈 로얄
import { QuizSetupPage, QuizConsolePage, QuizScreenPage, StudentQuizPage } from '@/features/toolbox/quiz';
import { TeacherShell } from '@/components/teacher/TeacherShell';

// PVP_LEAGUE_V1_20261227 — PVP 편성 대결
const PvpPage = lazy(() => import('@/features/pvp/PvpPage'));
const PvpAdminPage = lazy(() => import('@/features/teacher/pvp/PvpAdminPage'));
const PvpScreenPage = lazy(() => import('@/features/teacher/pvp/PvpScreenPage'));

// =====================================================================
// 임시 placeholder (Sub-step 6-C 이후 실제 구현)
// =====================================================================

const PlaceholderPage = ({ name }: { name: string }) => (
  <div className="app-container flex items-center justify-center min-h-screen">
    <div className="text-center p-8">
      <div className="text-6xl mb-4">🚧</div>
      <h1 className="font-display text-2xl mb-2 text-brand-gradient">
        {name}
      </h1>
      <p className="text-text-secondary text-sm">
        이 페이지는 다음 Sub-step에서 구현됩니다
      </p>
    </div>
  </div>
);

// =====================================================================
// App
// =====================================================================

export default function App() {
  return (
    <Routes>
      {/* 공개 라우트 */}
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="/login" element={<LoginPage />} />
      
      {/* 학생/공통 보호된 라우트 */}
      <Route element={<ProtectedRoute><ServiceActivityLayout /></ProtectedRoute>}>
        {/* 메인 화면 */}
        <Route 
          path="/home" 
          element={<AppShell><DashboardPage /></AppShell>} 
        />
        
        {/* 학생 페이지 (placeholder) */}
        <Route 
          path="/wallet" 
          element={<AppShell><WalletPage /></AppShell>} 
        />
        <Route 
          path="/characters" 
          element={<AppShell><CharacterCollectionPage /></AppShell>} 
        />
        <Route path="/dimensional-gate" element={<AppShell><DimensionalGatePage /></AppShell>} />
        <Route path="/cosmetic" element={<Navigate to="/market/cosmetics" replace />} />
        <Route 
          path="/achievement" 
          element={<AppShell><AchievementPage /></AppShell>} 
        />
        <Route
          path="/achievement/helper"
          element={<AppShell><AchievementHelperPage /></AppShell>}
        />
        <Route path="/primary-jobs" element={<AppShell><PrimaryJobArchivePage /></AppShell>} />
        <Route 
          path="/profile" 
          element={<AppShell><ProfilePage /></AppShell>} 
        />
        <Route
          path="/bank"
          element={<AppShell><SavingsBankPage /></AppShell>}
        />
        
        {/* 시장 (탭 컨테이너) */}
        <Route path="/market" element={<Navigate to="/market/store" replace />} />
        <Route path="/market/snack" element={<Navigate to="/market/store" replace />} />
        <Route path="/market/store" element={<AppShell><MarketPage /></AppShell>} />
        <Route path="/market/cosmetics" element={<AppShell><MarketPage /></AppShell>} />
        <Route path="/market/inventory" element={<AppShell><MarketPage /></AppShell>} />
        <Route path="/market/history" element={<AppShell><MarketPage /></AppShell>} />
        <Route path="/bakery" element={<AppShell hideBottomNav><BakeryPage /></AppShell>} />
        <Route path="/daily-quest" element={<AppShell hideBottomNav><DailyQuestManagerPage /></AppShell>} />
        <Route path="/homework-manager" element={<AppShell hideBottomNav><HomeworkManagerPage /></AppShell>} />
        <Route path="/newbie-support" element={<AppShell hideBottomNav><NewbieSupportPage /></AppShell>} />
        <Route 
          path="/market/auction" 
          element={<AppShell><MarketPage /></AppShell>} 
        />
        <Route 
          path="/market/jobs" 
          element={<AppShell><MarketPage /></AppShell>} 
        />
        <Route 
          path="/market/requests" 
          element={<AppShell><MarketPage /></AppShell>} 
        />
        <Route 
          path="/market/services" 
          element={<AppShell><MarketPage /></AppShell>} 
        />
        
        {/* 상단 메뉴 */}
        <Route 
          path="/guild" 
          element={<AppShell><GuildPage /></AppShell>} 
        />
        <Route
          path="/guild/conquest"
          element={<AppShell><GuildConquestPage /></AppShell>}
        />
        <Route
          path="/guild/missions"
          element={<AppShell><GuildMissionsPage /></AppShell>}
        />
        <Route
          path="/guild/scores"
          element={<AppShell><GuildScorePage /></AppShell>}
        />
        <Route
          path="/guild/peer-review"
          element={<AppShell><GuildPeerReviewPage /></AppShell>}
        />
        <Route
          path="/guild/monthly"
          element={<AppShell><GuildMonthlyPage /></AppShell>}
        />
        <Route
          path="/arcade"
          element={<AppShell><ArcadePage /></AppShell>}
        />
        <Route path="/watchtower" element={<AppShell><WatchtowerPage /></AppShell>} />
        <Route path="/raid/:raidId/lobby" element={<RaidLobbyPage />} />
        <Route path="/raid" element={<RaidPortalPage />} />
        <Route path="/raid/squad" element={<RaidSquadPage />} />
        <Route path="/raid/simulation" element={<RaidSimRoomPage />} />
        <Route path="/raid/:raidId/battle" element={<RaidBattlePage />} />
        <Route path="/pvp" element={<Suspense fallback={null}><PvpPage /></Suspense>} />
        <Route 
          path="/friends" 
          element={<AppShell><FriendsPage /></AppShell>} 
        />
        <Route 
          path="/rankings" 
          element={<AppShell><RankingsPage /></AppShell>} 
        />
        
        {/* 유틸리티 */}
        <Route path="/mail" element={<AppShell><CommunicationPage /></AppShell>} />
        <Route path="/assignments" element={<AppShell><AssignmentsPage /></AppShell>} />
        <Route path="/records" element={<AppShell><RecordsPage /></AppShell>} />
        {/* 모험가 도구함 */}
        <Route path="/toolbox" element={<AppShell hideBottomNav><Suspense fallback={null}><StudentToolboxHome /></Suspense></AppShell>} />
        <Route path="/toolbox/tool/:tool" element={<AppShell hideBottomNav><Suspense fallback={null}><StudentPersonalToolPage /></Suspense></AppShell>} />
        <Route path="/toolbox/live/:id" element={<AppShell hideBottomNav><Suspense fallback={null}><StudentActivityPage /></Suspense></AppShell>} />
        {/* QUIZ_ROYAL_V1: 길드 제출 태블릿 */}
        <Route path="/toolbox/quiz/:id" element={<AppShell hideBottomNav><Suspense fallback={null}><StudentQuizPage /></Suspense></AppShell>} />
        <Route path="/guard" element={<AppShell hideBottomNav><EconomyGuardPage /></AppShell>} />
        <Route 
          path="/settings" 
          element={<AppShell><SettingsPage /></AppShell>} 
        />
      </Route>
      
      {/* 교사 전용 라우트 */}
      <Route element={<ProtectedRoute requireTeacher><Outlet /></ProtectedRoute>}>
        <Route 
          path="/teacher" 
          element={<TeacherDashboard />} 
        />
        <Route 
          path="/teacher/review" 
          element={<ReviewQueue />} 
        />
        <Route path="/teacher/achievements" element={<AchievementMasterAdmin />} />
        <Route path="/teacher/achievement-statistics" element={<AchievementStatisticsAdmin />} />
        <Route path="/teacher/characters" element={<CharacterAdmin />} />
        <Route path="/teacher/expedition" element={<ExpeditionAdminPage />} />
        <Route path="/teacher/cosmetics" element={<CosmeticAdmin />} />
        <Route path="/teacher/dimensional-gate" element={<CharacterAdmin scope="GATE" />} />
        <Route path="/teacher/character-stats" element={<CharacterRaidStatsAdmin />} />
        <Route path="/teacher/market" element={<MarketInventoryAdmin />} />
        <Route path="/teacher/bank" element={<SavingsBankAdmin />} />
        <Route path="/teacher/primary-jobs" element={<PrimaryJobAdmin />} />
        <Route path="/teacher/daily-quests" element={<DailyQuestSettlementAdmin />} />
        <Route path="/teacher/homework" element={<TeacherShell><HomeworkManagerPage /></TeacherShell>} />
        <Route path="/teacher/newbie-support" element={<NewbieSupportAdmin />} />
        <Route path="/teacher/grandmaster-trials" element={<GrandmasterTrialAdmin />} />
        <Route path="/teacher/secondary-jobs" element={<SecondaryJobAdmin />} />
        <Route path="/teacher/secondary-jobs/public-requests" element={<SecondaryJobPublicRequestAdmin />} />
        <Route path="/teacher/secondary-jobs/services" element={<SecondaryJobServiceAdmin />} />
        <Route path="/teacher/secondary-jobs/reviews" element={<SecondaryJobReviewAdmin />} />
        <Route 
          path="/teacher/control" 
          element={<ClassroomControl />} 
        />
        <Route path="/teacher/equalization" element={<EqualizationContributionAdmin />} />
        <Route path="/teacher/community-funding" element={<CommunityFundingAdmin />} />
        <Route path="/teacher/watchtower" element={<WatchtowerAdmin />} />
        <Route path="/teacher/arrears" element={<AssetArrearsAdmin />} />
        <Route path="/teacher/control/history" element={<ClassroomControl />} />
        <Route 
          path="/teacher/auction" 
          element={<AuctionAdmin />} 
        />
        <Route
          path="/teacher/auction/screen"
          element={<AuctionBroadcastPage />}
        />
        <Route path="/teacher/guild" element={<GuildAdmin />} />
        <Route path="/teacher/guild/scores" element={<GuildScoreAdmin />} />
        <Route path="/teacher/guild/missions" element={<GuildMissionAdmin />} />
        <Route path="/teacher/guild/peer-review" element={<GuildPeerReviewAdmin />} />
        <Route path="/teacher/guild/monthly-close" element={<GuildMonthlyAdmin />} />
        <Route path="/teacher/arcade" element={<TeacherArcadePage />} />
        <Route path="/teacher/raid" element={<RaidControlPage />} />
        <Route path="/teacher/raid/analytics" element={<RaidBalanceLabPage />} />
        <Route path="/teacher/raid/scarecrow-contest" element={<ScarecrowContestPage />} />
        <Route path="/teacher/raid/:raidId/broadcast" element={<RaidBroadcastPage />} />
        {/* PVP_LEAGUE_V1_20261227: 운영 화면 · 교실 중계 창 */}
        <Route path="/teacher/pvp" element={<Suspense fallback={null}><PvpAdminPage /></Suspense>} />
        <Route path="/teacher/pvp/screen" element={<Suspense fallback={null}><PvpScreenPage /></Suspense>} />
        {/* GM_ASCENSION_BROADCAST_WINDOW_20261222: 그랜드마스터 전직 연출 중계 창 */}
        <Route path="/teacher/grandmaster/:trialId/screen" element={<GrandmasterBroadcastPage />} />
        <Route path="/teacher/analytics" element={<AnalyticsPage />} />
        <Route path="/teacher/mvp-foundation" element={<MvpFoundationAdmin />} />
        <Route path="/teacher/login-history" element={<LoginHistoryAdmin />} />
        <Route path="/teacher/economy-guard" element={<TeacherShell><EconomyGuardPage embeddedTeacher /></TeacherShell>} />
        <Route path="/teacher/communications" element={<CommunicationAdmin />} />
        <Route path="/teacher/operations" element={<OperationsAdmin />} />
        <Route path="/teacher/learning" element={<LearningAdmin />} />
        <Route path="/teacher/records" element={<RecordsAdmin />} />
        <Route path="/teacher/test-fixture" element={<TestClassroomFixturePage />} />
        <Route path="/teacher/toolbox" element={<Suspense fallback={null}><TeacherToolboxHub /></Suspense>} />
        <Route path="/teacher/toolbox/tool/:tool" element={<Suspense fallback={null}><TeacherPersonalToolPage /></Suspense>} />
        <Route path="/teacher/toolbox/new/:kind" element={<Suspense fallback={null}><CreateActivityPage /></Suspense>} />
        <Route path="/teacher/toolbox/activity/:id" element={<Suspense fallback={null}><ActivityConsolePage /></Suspense>} />
        <Route path="/teacher/toolbox/screen/:id" element={<Suspense fallback={null}><ToolboxBroadcastPage /></Suspense>} />
        {/* QUIZ_ROYAL_V1: 준비 · 진행 · 교실 중계 화면 */}
        <Route path="/teacher/toolbox/quiz/:id/setup" element={<Suspense fallback={null}><QuizSetupPage /></Suspense>} />
        <Route path="/teacher/toolbox/quiz/:id/screen" element={<Suspense fallback={null}><QuizScreenPage /></Suspense>} />
        <Route path="/teacher/toolbox/quiz/:id" element={<Suspense fallback={null}><QuizConsolePage /></Suspense>} />
      </Route>
      
      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function NotFoundPage() {
  return (
    <div className="app-container flex items-center justify-center min-h-screen">
      <div className="text-center p-8">
        <div className="text-6xl mb-4">🔍</div>
        <h1 className="font-display text-2xl mb-2 text-text-primary">
          찾을 수 없어요
        </h1>
        <p className="text-text-secondary text-sm">
          요청하신 페이지가 존재하지 않습니다
        </p>
      </div>
    </div>
  );
}
