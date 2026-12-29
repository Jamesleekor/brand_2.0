import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';

import { LoadingSpinner } from '@/components/shared/components';
import {
  raidStudentRpc,
  type RaidBattleState,
  type RaidTapBatchResult,
} from '@/lib/rpc/raid_student_rpc';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { RaidResultModal } from '@/features/raid/RaidResultModal';
import { RaidBossVisualStage } from '@/features/raid/visual/RaidBossVisualStage';
import { useRaidVisualState } from '@/features/raid/visual/useRaidVisualState';
import {
  isRaidTapAllowedLocally,
  normalizeRaidTargeting,
  raidTargetingInstruction,
  type RaidTargetingPublicConfig,
} from '@/features/raid/targeting/raidTargeting';
// MULTI_CORE_SAFE_20261203: 다중 핵 준비 시간 · 파괴된 핵 비활성
import { multiCoreLocalTapBlock, multiCoreWarningLeftSeconds } from '@/features/raid/targeting/multiCoreSafety';
// RAID_TARGETING_V1_20261103
import {
  useRaidTapBatcher,
  type RaidTapBatcherDiagnostics,
} from '@/features/raid/hooks/useRaidTapBatcher';
// RAID_CLASH_V1_20261028
import RaidClashOverlay, { ClashBuffOverlay } from '@/features/raid/clash/RaidClashOverlay';
import { clashAttackContext, clashHitFactor, insideClashWeakZone } from '@/features/raid/clash/clashCore';
import type { RaidClashPublicState } from '@/lib/rpc/raid_student_rpc';
// RAID_HUD_V3_20261106: MMORPG식 HUD v3 (?hud=v3 일 때만)
import { buildHudV3Layout } from '@/features/raid/hud/hudLayout';
import { HudV3Overlay, useHudRaidWarning, useHudV3Enabled } from '@/features/raid/hud/HudV3';
// RAID_INSCRIPTION_V1_20261118: 주문 각인 오버레이 · 타락 표시
import RaidInscriptionOverlay from '@/features/raid/inscription/RaidInscriptionOverlay';
import CorruptionBadge, { isMyCorruptionActive } from '@/features/raid/inscription/CorruptionBadge';
import type { RaidInscriptionPublicState } from '@/lib/rpc/raid_student_rpc';
import { squadHudElementBp, squadHudResonance } from '@/features/raid/squad/raidSquadHud'; // RAID_SQUAD_V1_20261211
// RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스(엘리제아) 남은 시간·가호 표시
import { publicRaidSpecialBoss, raidSpecialStage, raidSpecialStageIdleVideo, raidSpecialWardFor } from '@/features/raid/special/specialBoss';
import { SpecialBossBattleBadge, SpecialBossWatchOverlay, raidSpecialRemainingMs } from '@/features/raid/special/SpecialBossHud';
import { SpecialBossCompactHud } from '@/features/raid/special/SpecialBossSlimHud'; // ELYSIA_SLIM_HUD_20261214
import { SpecialPatternResultToast, SpecialPatternStudentLayer } from '@/features/raid/special/SpecialPatternStudent';
// RAID_HYDRA_V1_20261224: 트리니티 히드라 (세 갈래 브레스 · 불로 지지는 목 · 운명의 표식 · 공허의 장막)
import { HydraStudentLayer } from '@/features/raid/hydra/HydraStudentLayer';
import { hydraLocalTapBlock, hydraRegrowActive, hydraTapDealsNoDamage, publicHydra } from '@/features/raid/hydra/hydraCore';

// RAID_V15_E15_BOSS_ATTACK_RUNTIME
// RAID_V15_E2_WEAK_BREAK_GROGGY_ENRAGE
// RAID_V15_E3C_SPECIAL_PATTERN_UI
// RAID_V15_24P_CONCURRENCY_BATTLE_HOTFIX
// RAID_BETA1_PATTERN_DOCK_20260918

type ImpactTier = 'normal' | 'crit' | 'powerful' | 'devastating';

interface DamageNumber {
  id: string;
  x: number;
  y: number;
  damage: number;
  crit: boolean;
  impactTier: ImpactTier;
  zoneKey?: string;
  patternMultiplier?: number;
  driftX: number;
  durationMs: number;
}

interface PatternFeedback {
  id: string;
  x: number;
  y: number;
  text: string;
  tone: 'danger' | 'warning' | 'cyan' | 'violet' | 'green';
}

interface RuntimeTarget {
  index?: number;
  key: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  max_hp: number;
  current_hp: number;
  damage_dealt?: number;
}

interface BossImpact {
  seq: number;
  name: string;
  damage: number;
}

interface TargetingGuideState {
  text: string;
  showZone: boolean;
}

// RAID_TARGET_AWARE_HUD_V2_20261105
// C/D(DOMAIN·ANCHOR) 보스: 보호영역을 피해서 HUD 위치를 고른다. A/B/E(BODY)는 기존 위치 그대로.
type NormalizedRect = { x: number; y: number; width: number; height: number };
type RaidHudSlotKey =
  | 'TOP_LEFT'
  | 'TOP_RIGHT'
  | 'BOTTOM_LEFT'
  | 'BOTTOM_RIGHT'
  | 'TOP_CENTER'
  | 'BOTTOM_CENTER'
  | 'CENTER_LEFT'
  | 'CENTER_RIGHT'
  | 'UPPER_CENTER'
  | 'LOWER_CENTER'
  | 'EDGE_TOP_RIGHT'
  | 'EDGE_TOP_LEFT_NEXT'
  | 'EDGE_TOP_CENTER'
  | 'EDGE_BOTTOM_LEFT'
  | 'EDGE_BOTTOM_RIGHT'
  | 'EDGE_BOTTOM_CENTER';

interface RaidHudStageSize {
  width: number;
  height: number;
  // 브라우저 창에 실제로 보이는 높이(전체화면이 아니면 전투 화면 아래쪽이 잘릴 수 있음)
  visibleHeight: number;
}

interface RaidTargetAwareHudLayout {
  boss: CSSProperties;
  barrier: CSSProperties;
  player: CSSProperties;
  pattern: CSSProperties;
  bossAttack: CSSProperties;
  groggy: CSSProperties;
  guide: CSSProperties;
  badge: CSSProperties;
  tapHint: CSSProperties;
}

interface RaidHudSlot {
  x: 'left' | 'right' | 'center';
  y: 'top' | 'bottom' | 'middle';
  xPct: number;
  xPx: number;
  yPct: number;
  yPx: number;
}

const RAID_HUD_DEFAULT_STAGE: RaidHudStageSize = { width: 1366, height: 768, visibleHeight: 768 };

// x/y 비율은 전투 화면 너비 / 보이는 높이 기준. EDGE_* 는 화면 가장자리에서 20px(1.25rem).
const RAID_HUD_SLOTS: Record<RaidHudSlotKey, RaidHudSlot> = {
  TOP_LEFT: { x: 'left', y: 'top', xPct: 0.02, xPx: 0, yPct: 0.10, yPx: 0 },
  TOP_RIGHT: { x: 'right', y: 'top', xPct: 0.02, xPx: 0, yPct: 0.10, yPx: 0 },
  BOTTOM_LEFT: { x: 'left', y: 'bottom', xPct: 0.02, xPx: 0, yPct: 0.04, yPx: 0 },
  BOTTOM_RIGHT: { x: 'right', y: 'bottom', xPct: 0.02, xPx: 0, yPct: 0.04, yPx: 0 },
  TOP_CENTER: { x: 'center', y: 'top', xPct: 0, xPx: 0, yPct: 0.06, yPx: 0 },
  BOTTOM_CENTER: { x: 'center', y: 'bottom', xPct: 0, xPx: 0, yPct: 0.05, yPx: 0 },
  CENTER_LEFT: { x: 'left', y: 'middle', xPct: 0.02, xPx: 0, yPct: 0.49, yPx: 0 },
  CENTER_RIGHT: { x: 'right', y: 'middle', xPct: 0.02, xPx: 0, yPct: 0.49, yPx: 0 },
  UPPER_CENTER: { x: 'center', y: 'middle', xPct: 0, xPx: 0, yPct: 0.34, yPx: 0 },
  LOWER_CENTER: { x: 'center', y: 'middle', xPct: 0, xPx: 0, yPct: 0.68, yPx: 0 },
  EDGE_TOP_RIGHT: { x: 'right', y: 'top', xPct: 0, xPx: 20, yPct: 0, yPx: 20 },
  // 「← 관문 / 레이드」 버튼 바로 오른쪽
  EDGE_TOP_LEFT_NEXT: { x: 'left', y: 'top', xPct: 0, xPx: 184, yPct: 0, yPx: 20 },
  EDGE_TOP_CENTER: { x: 'center', y: 'top', xPct: 0, xPx: 0, yPct: 0, yPx: 20 },
  EDGE_BOTTOM_LEFT: { x: 'left', y: 'bottom', xPct: 0, xPx: 20, yPct: 0, yPx: 20 },
  EDGE_BOTTOM_RIGHT: { x: 'right', y: 'bottom', xPct: 0, xPx: 20, yPct: 0, yPx: 20 },
  EDGE_BOTTOM_CENTER: { x: 'center', y: 'bottom', xPct: 0, xPx: 0, yPct: 0, yPx: 20 },
};

function rectOverlapArea(a: NormalizedRect, b: NormalizedRect): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}

function expandNormalizedRect(rect: NormalizedRect, padding = 0.025): NormalizedRect {
  const x = Math.max(0, rect.x - padding);
  const y = Math.max(0, rect.y - padding);
  const right = Math.min(1, rect.x + rect.width + padding);
  const bottom = Math.min(1, rect.y + rect.height + padding);
  return { x, y, width: right - x, height: bottom - y };
}

// 자리(slot)와 HUD 실제 크기(px)로 화면 위 사각형과 CSS 위치를 함께 계산한다.
function placeHudSlot(
  key: RaidHudSlotKey,
  size: { width: number; height: number },
  stage: RaidHudStageSize,
): { rect: NormalizedRect; style: CSSProperties } {
  const slot = RAID_HUD_SLOTS[key];
  const stageW = Math.max(1, stage.width);
  const stageH = Math.max(1, stage.height);
  const visibleH = Math.max(1, Math.min(stageH, stage.visibleHeight));
  const w = Math.min(size.width, stageW);
  const h = Math.min(size.height, visibleH);
  const xOff = slot.xPct * stageW + slot.xPx;
  const yOff = slot.yPct * visibleH + slot.yPx;
  const left = slot.x === 'left' ? xOff : slot.x === 'right' ? stageW - xOff - w : (stageW - w) / 2;
  const top = slot.y === 'top' ? yOff : slot.y === 'bottom' ? visibleH - yOff - h : Math.max(0, yOff - h / 2);

  const style: CSSProperties = {};
  if (slot.x === 'left') style.left = Math.round(xOff) + 'px';
  else if (slot.x === 'right') style.right = Math.round(xOff) + 'px';
  else style.left = '50%';
  if (slot.y === 'bottom') style.bottom = Math.round(stageH - visibleH + yOff) + 'px';
  else style.top = Math.round(slot.y === 'middle' ? Math.max(h / 2, yOff) : yOff) + 'px';
  const tx = slot.x === 'center' ? '-50%' : '0';
  const ty = slot.y === 'middle' ? '-50%' : '0';
  if (tx !== '0' || ty !== '0') style.transform = 'translate(' + tx + ', ' + ty + ')';

  return {
    rect: { x: left / stageW, y: top / stageH, width: w / stageW, height: h / stageH },
    style,
  };
}

function chooseHudSlot(
  candidates: RaidHudSlotKey[],
  size: { width: number; height: number },
  stage: RaidHudStageSize,
  protectedRect: NormalizedRect,
  occupied: NormalizedRect[],
) {
  let best = placeHudSlot(candidates[0], size, stage);
  let bestScore = Number.POSITIVE_INFINITY;
  candidates.forEach((key, index) => {
    const candidate = placeHudSlot(key, size, stage);
    const targetOverlap = rectOverlapArea(candidate.rect, protectedRect);
    const hudOverlap = occupied.reduce((sum, item) => sum + rectOverlapArea(candidate.rect, item), 0);
    // 1순위: 보호영역 침범 최소, 2순위: 다른 HUD와 겹침 최소, 3순위: 후보 순서
    const score = targetOverlap * 1000 + hudOverlap * 240 + index * 0.01;
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  });
  return best;
}

function buildTargetAwareHudLayout(
  targeting: RaidTargetingPublicConfig,
  stage: RaidHudStageSize = RAID_HUD_DEFAULT_STAGE,
): RaidTargetAwareHudLayout {
  // BODY(A/B/E) 보스: 기존 Tailwind 위치와 같은 값
  const bodyLayout: RaidTargetAwareHudLayout = {
    boss: { left: '1.25rem', top: '5rem' },
    barrier: { right: '1.25rem', top: '5rem' },
    player: { right: '1.25rem', bottom: '1.25rem' },
    pattern: { left: '50%', top: '5rem', transform: 'translateX(-50%)' },
    bossAttack: { left: '50%', top: '42%', transform: 'translate(-50%, -50%)' },
    groggy: { left: '50%', top: '31%', transform: 'translateX(-50%)' },
    guide: { left: '50%', top: '46%', transform: 'translateX(-50%)' },
    badge: { right: '1.25rem', top: '1.25rem' },
    tapHint: { left: '1.25rem', bottom: '1.25rem' },
  };
  if (targeting.mode === 'BODY' || !targeting.valid || !targeting.primary_zone) return bodyLayout;

  const stageW = Math.max(1, stage.width);
  const stageH = Math.max(1, stage.height);
  // 실제 HUD 크기(px, 1366×768 화면에서 잰 값 + 여유)
  const size = {
    boss: { width: Math.min(430, stageW * 0.44), height: 150 },
    barrier: { width: Math.min(420, stageW * 0.43), height: 200 },
    player: { width: 260, height: 152 },
    pattern: { width: Math.min(560, stageW * 0.54), height: 150 },
    groggy: { width: 220, height: 100 },
    bossAttack: { width: 210, height: 150 },
    guide: { width: 360, height: 56 },
    badge: { width: 190, height: 44 },
    tapHint: { width: 260, height: 40 },
  };

  const protectedRect = expandNormalizedRect({
    x: targeting.primary_zone.x,
    y: targeting.primary_zone.y,
    width: targeting.primary_zone.width,
    height: targeting.primary_zone.height,
  });
  // 왼쪽 위 「← 관문 / 레이드」 버튼 자리는 항상 비워 둔다.
  const occupied: NormalizedRect[] = [
    { x: 20 / stageW, y: 20 / stageH, width: 150 / stageW, height: 40 / stageH },
  ];
  const pick = (candidates: RaidHudSlotKey[], hudSize: { width: number; height: number }) => {
    const chosen = chooseHudSlot(candidates, hudSize, stage, protectedRect, occupied);
    occupied.push(chosen.rect);
    return chosen.style;
  };

  const boss = pick(['TOP_LEFT', 'BOTTOM_LEFT', 'TOP_RIGHT', 'BOTTOM_RIGHT', 'CENTER_LEFT', 'CENTER_RIGHT'], size.boss);
  const barrier = pick(['TOP_RIGHT', 'BOTTOM_RIGHT', 'TOP_LEFT', 'BOTTOM_LEFT', 'CENTER_RIGHT', 'CENTER_LEFT'], size.barrier);
  const player = pick(['BOTTOM_RIGHT', 'BOTTOM_LEFT', 'TOP_RIGHT', 'TOP_LEFT', 'CENTER_RIGHT', 'CENTER_LEFT'], size.player);
  const pattern = pick(['TOP_CENTER', 'BOTTOM_CENTER', 'CENTER_LEFT', 'CENTER_RIGHT', 'UPPER_CENTER', 'LOWER_CENTER'], size.pattern);
  // 그로기는 패턴 카드와 동시에 뜰 수 있으므로 패턴 카드와 다른 자리를 받는다.
  const groggy = pick(['UPPER_CENTER', 'TOP_CENTER', 'BOTTOM_CENTER', 'LOWER_CENTER', 'CENTER_LEFT', 'CENTER_RIGHT'], size.groggy);
  const bossAttack = pick(['BOTTOM_CENTER', 'TOP_CENTER', 'CENTER_RIGHT', 'CENTER_LEFT', 'LOWER_CENTER', 'UPPER_CENTER'], size.bossAttack);
  // 왼쪽 아래 타격 안내 칩도 배치 계산에 포함한다.
  const tapHint = pick(['EDGE_BOTTOM_LEFT', 'EDGE_TOP_LEFT_NEXT', 'EDGE_BOTTOM_RIGHT', 'EDGE_BOTTOM_CENTER', 'EDGE_TOP_CENTER'], size.tapHint);
  const guide = pick(['BOTTOM_CENTER', 'TOP_CENTER', 'LOWER_CENTER', 'UPPER_CENTER', 'CENTER_LEFT', 'CENTER_RIGHT'], size.guide);
  // 광폭 배지는 작은 알약이므로 화면 가장자리 자리에서만 고른다(기본: 기존 오른쪽 맨 위).
  const badge = pick(['EDGE_TOP_RIGHT', 'EDGE_TOP_CENTER', 'EDGE_BOTTOM_RIGHT', 'EDGE_BOTTOM_CENTER'], size.badge);

  return { boss, barrier, player, pattern, bossAttack, groggy, guide, badge, tapHint };
}

export default function RaidBattlePage() {
  const params = useParams<{ raidId: string }>();
  const raidId = Number(params.raidId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [damageNumbers, setDamageNumbers] = useState<DamageNumber[]>([]);
  const [displayHp, setDisplayHp] = useState<number | null>(null);
  const [displayHpRatio, setDisplayHpRatio] = useState<number | null>(null);
  const [myDamage, setMyDamage] = useState<number | null>(null);
  const [battleError, setBattleError] = useState<string | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());
  const [bossImpact, setBossImpact] = useState<BossImpact | null>(null);
  const [patternFeedback, setPatternFeedback] = useState<PatternFeedback[]>([]);
  const [targetingGuide, setTargetingGuide] = useState<TargetingGuideState | null>(null);
  const [batcherDiagnostics, setBatcherDiagnostics] =
    useState<RaidTapBatcherDiagnostics | null>(null);
  const raidDebugEnabled = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('raidDebug') === '1';
  }, []);
  const damageTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const localDamageSeqRef = useRef(0);
  const lastBossAttackSeqRef = useRef<number | null>(null);
  const bossImpactTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const patternFeedbackTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const serverClockOffsetRef = useRef(0);
  const targetingGuideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetingMissTimesRef = useRef<number[]>([]);
  const targetingIntroKeyRef = useRef<string | null>(null);

  const battleQuery = useQuery({
    queryKey: ['raid-battle-state', raidId],
    enabled: Number.isFinite(raidId) && raidId > 0,
    queryFn: async () => {
      const result = await raidStudentRpc.battleState(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    // Local hit feedback is immediate; authoritative state polling is reconciliation only.
    staleTime: 1200,
    // RAID_CLASH_V1_20261028: 격돌 진행 중에만 상태를 더 자주 확인한다(지원 마감·대표 공개·판정 반영).
    // RAID_INSCRIPTION_V1_20261118: 주문 각인 진행 중에도 같은 간격으로 자주 확인한다.
    refetchInterval: (query) => (query.state.data?.clash?.session?.frozen || query.state.data?.inscription?.frozen ? 700 : 1900),
    refetchOnWindowFocus: true,
  });

  const state = battleQuery.data;

  const targeting = normalizeRaidTargeting(state?.raid.phase?.targeting);
  // RAID_TARGET_AWARE_HUD_V2_20261105: 전투 화면 크기와 실제로 보이는 높이를 재서 C/D HUD 위치 계산에 쓴다.
  const [hudStageEl, setHudStageEl] = useState<HTMLDivElement | null>(null);
  const [hudStage, setHudStage] = useState<RaidHudStageSize>(RAID_HUD_DEFAULT_STAGE);
  useEffect(() => {
    if (!hudStageEl || typeof window === 'undefined') return;
    const measure = () => {
      const rect = hudStageEl.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const pageTop = rect.top + window.scrollY;
      const visibleHeight = Math.max(
        Math.min(height, 320),
        Math.min(height, Math.round(window.innerHeight - pageTop)),
      );
      setHudStage((prev) =>
        prev.width === width && prev.height === height && prev.visibleHeight === visibleHeight
          ? prev
          : { width, height, visibleHeight },
      );
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(hudStageEl);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [hudStageEl]);
  const baseTargetAwareHudLayout = useMemo(
    () => buildTargetAwareHudLayout(targeting, hudStage),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      targeting.mode,
      targeting.valid,
      targeting.primary_zone?.x,
      targeting.primary_zone?.y,
      targeting.primary_zone?.width,
      targeting.primary_zone?.height,
      hudStage,
    ],
  );
  // RAID_HYDRA_LAYOUT_20261229: 히드라는 가운데 머리가 화면 위쪽에 있어서, 안내 카드가 머리와 체력바를 가리지 않게 아래로 내린다.
  const hydraCardPatternType = publicHydra(state?.hydra) ? (state?.combat?.active_pattern?.pattern_type ?? 'NONE') : null;
  const targetAwareHudLayout = useMemo(() => {
    if (!hydraCardPatternType) return baseTargetAwareHudLayout;
    return {
      ...baseTargetAwareHudLayout,
      // 봉인진은 표적이 아래쪽에 있으므로 원래 자리를 쓴다
      pattern: hydraCardPatternType === 'SEAL'
        ? baseTargetAwareHudLayout.pattern
        : { left: '50%', top: hydraCardPatternType === 'HYDRA_FATE' ? '71%' : '66%', transform: 'translateX(-50%) scale(0.9)', transformOrigin: 'top center' },
      bossAttack: { left: '88%', top: '56%', transform: 'translate(-50%, -50%) scale(0.8)' },
    };
  }, [baseTargetAwareHudLayout, hydraCardPatternType]);
  // RAID_HUD_V3_20261106: v3 배치는 얼굴 영역 + C/D 영역을 함께 피한다. v3가 꺼져 있으면 계산만 하고 쓰지 않는다.
  const hudV3Enabled = useHudV3Enabled(publicRaidSpecialBoss(state?.raid.special_v1 ?? null) !== null);
  const hudV3Layout = useMemo(
    () => buildHudV3Layout(targeting, hudStage),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      targeting.mode,
      targeting.valid,
      targeting.primary_zone?.x,
      targeting.primary_zone?.y,
      targeting.primary_zone?.width,
      targeting.primary_zone?.height,
      targeting.face_zone?.x,
      targeting.face_zone?.y,
      targeting.face_zone?.width,
      targeting.face_zone?.height,
      targeting.hud_preset,
      hudStage,
    ],
  );
  const hudV3Warning = useHudRaidWarning(state, hudV3Enabled);

  const showTargetingGuide = useCallback((text: string, showZone: boolean, durationMs: number) => {
    if (targetingGuideTimerRef.current) clearTimeout(targetingGuideTimerRef.current);
    setTargetingGuide({ text, showZone });
    targetingGuideTimerRef.current = setTimeout(() => {
      setTargetingGuide(null);
      targetingGuideTimerRef.current = null;
    }, Math.max(250, durationMs));
  }, []);

  useEffect(() => () => {
    if (targetingGuideTimerRef.current) clearTimeout(targetingGuideTimerRef.current);
  }, []);

  useEffect(() => {
    const phaseId = state?.raid.phase?.id;
    if (
      state?.raid.status !== 'ACTIVE' ||
      !phaseId ||
      targeting.mode === 'BODY' ||
      !targeting.valid ||
      !targeting.primary_zone
    ) {
      if (targeting.mode === 'BODY') targetingIntroKeyRef.current = null;
      return;
    }

    const key = `${raidId}:${phaseId}:${targeting.mode}`;
    if (targetingIntroKeyRef.current === key) return;
    targetingIntroKeyRef.current = key;
    targetingMissTimesRef.current = [];
    showTargetingGuide(
      targeting.hint_text,
      true,
      targeting.show_initial_guide_ms,
    );
  }, [
    raidId,
    showTargetingGuide,
    state?.raid.phase?.id,
    state?.raid.status,
    targeting.hint_text,
    targeting.mode,
    targeting.primary_zone?.height,
    targeting.primary_zone?.width,
    targeting.primary_zone?.x,
    targeting.primary_zone?.y,
    targeting.show_initial_guide_ms,
    targeting.valid,
  ]);

  useEffect(() => {
    const serverNow = state?.combat?.server_now;
    if (!serverNow) return;
    const parsed = new Date(serverNow).getTime();
    if (Number.isFinite(parsed)) {
      serverClockOffsetRef.current = parsed - Date.now();
    }
  }, [state?.combat?.server_now]);

  useEffect(() => {
    if (!Number.isFinite(raidId) || raidId <= 0 || state?.raid.status !== 'ACTIVE') {
      return;
    }

    let cancelled = false;
    let running = false;

    const runTick = async () => {
      if (cancelled || running) return;
      running = true;
      try {
        const result = await raidStudentRpc.combatTick(supabase, raidId);
        if (cancelled) return;
        if (result.success === false) {
          setBattleError((current) => current ?? result.error);
          return;
        }
        const patternChanged = Boolean(
          result.data.pattern?.changed || result.data.pattern_event,
        );
        if (result.data.attack_applied || patternChanged) {
          void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
        }
        if (result.data.collapsed || result.data.time_up) {
          void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
          void queryClient.invalidateQueries({ queryKey: ['raid-portal'] });
          void queryClient.invalidateQueries({ queryKey: ['raid-portal-home'] });
        }
      } finally {
        running = false;
      }
    };

    // Do not let 24 devices fire the scheduler RPC on the same millisecond.
    // Server-side tick guard remains authoritative; this only lowers redundant scheduler traffic.
    const tickIntervalMs = 1800 + Math.floor(Math.random() * 701);
    let timer: number | null = null;
    const starter = window.setTimeout(() => {
      if (cancelled) return;
      void runTick();
      timer = window.setInterval(() => {
        void runTick();
      }, tickIntervalMs);
    }, 350 + Math.floor(Math.random() * 1101));

    return () => {
      cancelled = true;
      window.clearTimeout(starter);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [queryClient, raidId, state?.raid.status]);

  useEffect(() => {
    if (state?.raid.status !== 'ACTIVE') return;
    setClockNowMs(Date.now());
    const timer = window.setInterval(() => setClockNowMs(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [state?.raid.status]);

  useEffect(() => {
    const attack = state?.combat?.boss_attack;
    if (!attack) return;

    const seq = Number(attack.seq ?? 0);
    const previous = lastBossAttackSeqRef.current;
    lastBossAttackSeqRef.current = seq;

    if (previous == null || seq <= previous) return;

    if (bossImpactTimerRef.current) {
      clearTimeout(bossImpactTimerRef.current);
    }

    setBossImpact({
      seq,
      name: attack.name,
      damage: Number(attack.last_damage ?? 0),
    });

    bossImpactTimerRef.current = setTimeout(() => {
      setBossImpact(null);
      bossImpactTimerRef.current = null;
    }, 1150);
  }, [
    state?.combat?.boss_attack?.seq,
    state?.combat?.boss_attack?.last_damage,
    state?.combat?.boss_attack?.name,
  ]);

  useEffect(
    () => () => {
      if (bossImpactTimerRef.current) {
        clearTimeout(bossImpactTimerRef.current);
      }
    },
    [],
  );

  // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스가 실패로 끝나면 결과 창을 바로 띄우지 않는다 (중계 화면 엔딩을 먼저 본다)
  const specialFailure = state?.raid.status === 'FAILED' && publicRaidSpecialBoss(state?.raid.special_v1) != null;

  // RAID_SPECIAL_BOSS_V2_20261210: 단계가 올라가는 순간, 학생 화면에 잠깐 「중계 화면을 바라봐 주세요」를 띄운다.
  const specialForWatch = publicRaidSpecialBoss(state?.raid.special_v1);
  const specialStageNow = specialForWatch && state
    ? raidSpecialStage(specialForWatch, Number(state.raid.hp_ratio), state.raid.phase?.phase_no ?? null)
    : null;
  const specialWatchSeconds = specialForWatch?.stage_watch_seconds ?? 0;
  const specialStageSeenRef = useRef<number | null>(null);
  const [specialWatchUntil, setSpecialWatchUntil] = useState(0);
  useEffect(() => {
    if (specialStageNow == null) {
      specialStageSeenRef.current = null;
      return;
    }
    const previous = specialStageSeenRef.current;
    specialStageSeenRef.current = previous == null ? specialStageNow : Math.max(previous, specialStageNow);
    if (previous != null && specialStageNow > previous && specialWatchSeconds > 0 && state?.raid.status === 'ACTIVE') {
      setSpecialWatchUntil(Date.now() + specialWatchSeconds * 1000);
    }
  }, [specialStageNow, specialWatchSeconds, state?.raid.status]);

  useEffect(() => {
    if (!state) return;
    setDisplayHp(Number(state.raid.current_hp));
    setDisplayHpRatio(Number(state.raid.hp_ratio));
    setMyDamage(Number(state.me.total_damage));
    if (
      (state.raid.status === 'COMPLETED' ||
        state.raid.status === 'FAILED' ||
        state.raid.status === 'ARCHIVED') &&
      state.raid.end_reason !== 'BARRIER_COLLAPSE' &&
      !specialFailure
    ) {
      setResultOpen(true);
    }
  }, [
    state?.raid.current_hp,
    state?.raid.hp_ratio,
    state?.raid.status,
    state?.raid.end_reason,
    state?.me.total_damage,
    specialFailure,
  ]);

  useEffect(
    () => () => {
      Object.values(damageTimers.current).forEach((timer) => clearTimeout(timer));
      Object.values(patternFeedbackTimers.current).forEach((timer) => clearTimeout(timer));
    },
    [],
  );

  const showPredictedDamage = useCallback(
    (x: number, y: number) => {
      if (!state) return;

      const raidPower = Math.max(0, Number(state.me.raid_power ?? 0));
      const coefficient = Math.max(0, Number(state.raid.damage_coefficient ?? 0));
      if (raidPower <= 0 || coefficient <= 0) return;

      const varianceMin = Number(state.raid.variance_min ?? 0.9);
      const varianceMax = Number(state.raid.variance_max ?? varianceMin);
      const low = Math.min(varianceMin, varianceMax);
      const high = Math.max(varianceMin, varianceMax);
      const variance = low + Math.random() * Math.max(0, high - low);

      const critBp = Math.max(0, Math.min(10000, Number(state.me.final_crit_bp ?? 0)));
      const crit = Math.random() * 10000 < critBp;
      const critMultiplier = crit ? Math.max(1, Number(state.raid.crit_multiplier ?? 2)) : 1;

      let zoneKey: string | undefined;
      let patternMultiplier = 1;
      const activePattern = state.combat.active_pattern;
      if (activePattern?.pattern_type === 'WEAK_POINT') {
        const weakX = numberFromPattern(activePattern.state, 'x', 0.42);
        const weakY = numberFromPattern(activePattern.state, 'y', 0.3);
        const weakWidth = numberFromPattern(activePattern.state, 'width', 0.16);
        const weakHeight = numberFromPattern(activePattern.state, 'height', 0.22);
        if (
          x >= weakX &&
          x <= weakX + weakWidth &&
          y >= weakY &&
          y <= weakY + weakHeight
        ) {
          zoneKey = 'WEAK_POINT';
          patternMultiplier = Math.max(0, numberFromPattern(activePattern.state, 'multiplier', 2));
        }
      }

      const groggyMultiplier = state.combat.groggy_active
        ? Math.max(0, Number(state.combat.groggy_damage_multiplier ?? 1))
        : 1;
      const enrageMultiplier = state.combat.enrage_active
        ? Math.max(0, Number(state.combat.enrage_player_damage_multiplier ?? 1))
        : 1;
      // RAID_CLASH_V1_20261028: 격돌 버프 중에는 max(약점 + 격돌 성분, 패턴 × 그로기)
      const clashCtx = clashAttackContext(state.clash?.session, Date.now() + serverClockOffsetRef.current);
      const hitFactor = clashHitFactor(clashCtx, x, y, patternMultiplier, groggyMultiplier);
      if (clashCtx.buffActive && insideClashWeakZone(clashCtx.weakZone, x, y)) zoneKey = 'WEAK_POINT';

      // RAID_SPECIAL_BOSS_V2_20261210: 매혹의 가호(받는 피해 감소)도 예상 피해 숫자에 똑같이 반영한다.
      const specialForDamage = publicRaidSpecialBoss(state.raid.special_v1);
      const specialWardFactor = 1 - raidSpecialWardFor(
        specialForDamage,
        raidSpecialStage(specialForDamage, Number(state.raid.hp_ratio), state.raid.phase?.phase_no ?? null),
      );

      const estimatedDamage = Math.max(
        1,
        Math.round(
          specialWardFactor *
          raidPower *
            coefficient *
            variance *
            critMultiplier *
            (Number(state.me.element_multiplier_bp ?? 10000) / 10000) * // RAID_ELEMENT_V1_20261017
            hitFactor * // RAID_CLASH_V1_20261028: 서버와 같은 규칙(버프 없으면 패턴 × 그로기 그대로)
            enrageMultiplier,
        ),
      );

      const totalPresentationMultiplier =
        critMultiplier * hitFactor * enrageMultiplier;
      let impactTier: ImpactTier = crit ? 'crit' : 'normal';
      if (totalPresentationMultiplier >= 3) impactTier = 'devastating';
      else if (totalPresentationMultiplier >= 1.8) impactTier = 'powerful';

      const id = `local-${Date.now()}-${++localDamageSeqRef.current}`;
      const durationMs = crit || impactTier !== 'normal' ? 760 : 620;
      const item: DamageNumber = {
        id,
        x,
        y,
        damage: estimatedDamage,
        crit,
        impactTier,
        zoneKey,
        patternMultiplier,
        driftX: Math.round(Math.random() * 16 - 8),
        durationMs,
      };

      setDamageNumbers((current) => [...current.slice(-27), item].slice(-28));
      damageTimers.current[id] = setTimeout(() => {
        setDamageNumbers((current) => current.filter((entry) => entry.id !== id));
        delete damageTimers.current[id];
      }, durationMs + 80);
    },
    [state],
  );

  const showPatternFeedback = useCallback((batch: RaidTapBatchResult) => {
    const next: PatternFeedback[] = [];
    batch.results.forEach((item, index) => {
      if (!item.accepted || item.x == null || item.y == null) return;

      let text: string | null = null;
      let tone: PatternFeedback['tone'] = 'cyan';
      const objectiveDamage = Number(item.objective_damage ?? 0);
      const reflected = Number(item.reflected_damage ?? 0);
      const bossHeal = Number(item.boss_heal ?? 0);
      const label = item.target_label || item.target_key || '';

      // RAID_INSCRIPTION_V1_20261118: 타락 중인 공격은 보스를 회복시킨다
      if (item.pattern_effect === 'CORRUPTED') {
        text = bossHeal > 0 ? `타락! 보스 +${formatNumber(bossHeal)}` : '타락!';
        tone = 'violet';
      } else if (bossHeal > 0) {
        text = `흡수! Boss +${formatNumber(bossHeal)}`;
        tone = 'violet';
      } else if (reflected > 0) {
        text = `↩ 방벽 -${formatNumber(reflected)}`;
        tone = 'danger';
      } else if (item.pattern_effect === 'WRONG_CORE') {
        text = '순서 오류!';
        tone = 'danger';
      } else if (item.pattern_effect === 'CORE_STANDBY') {
        // MULTI_CORE_SAFE_20261203: 준비 시간 타격(효과 없음)
        text = '준비 중 · 무효';
        tone = 'cyan';
      } else if (item.pattern_effect === 'CORE_DISABLED') {
        // MULTI_CORE_SAFE_20261203: 이미 파괴된 핵 자리(효과 없음)
        text = '파괴된 핵';
        tone = 'cyan';
      } else if (item.pattern_effect === 'HYDRA_HEAD_CUT') {
        // RAID_HYDRA_V1_20261224
        text = '✂ 목을 베었다! 지금 지져라!';
        tone = 'warning';
      } else if (item.pattern_effect === 'HYDRA_FATE_WRONG') {
        text = '표식 위반! 3초 봉인';
        tone = 'danger';
      } else if (item.pattern_effect === 'HYDRA_FATE_MISS') {
        text = '내 표식의 머리를 노려요';
        tone = 'cyan';
      } else if (item.pattern_effect === 'HYDRA_FATE_DONE') {
        text = '이미 쓰러진 머리';
        tone = 'cyan';
      } else if (item.pattern_effect === 'HYDRA_STANDBY') {
        text = '준비 중 · 무효';
        tone = 'cyan';
      } else if (item.pattern_effect === 'HYDRA_BURN_FIRE' && objectiveDamage > 0) {
        text = `🔥 지지기 ×${Number(item.pattern_multiplier ?? 1).toFixed(2)} -${formatNumber(objectiveDamage)}`;
        tone = 'warning';
      } else if (objectiveDamage > 0) {
        text = `${label || objectiveLabel(item.pattern_type)} -${formatNumber(objectiveDamage)}`;
        tone = item.target_destroyed ? 'green' : 'warning';
      } else if (item.pattern_effect === 'SEALED_BOSS') {
        text = '봉인 감쇠';
        tone = 'violet';
      }

      if (!text) return;
      const id = `pattern-${batch.batch_id}-${index}`;
      next.push({ id, x: Number(item.x), y: Number(item.y), text, tone });
      patternFeedbackTimers.current[id] = setTimeout(() => {
        setPatternFeedback((current) => current.filter((entry) => entry.id !== id));
        delete patternFeedbackTimers.current[id];
      }, 1050);
    });

    if (next.length > 0) {
      setPatternFeedback((current) => [...current.slice(-10), ...next].slice(-16));
    }
  }, []);

  // MULTI_CORE_SAFE_20261203: 보내지 않고 막은 타격에 짧은 안내를 띄운다(0.35초에 한 번만)
  const localHintAtRef = useRef(0);
  const showLocalPatternHint = useCallback((x: number, y: number, text: string) => {
    const now = Date.now();
    if (now - localHintAtRef.current < 350) return;
    localHintAtRef.current = now;
    const id = `local-hint-${now}`;
    setPatternFeedback((current) => [...current.slice(-10), { id, x, y, text, tone: 'cyan' as const }].slice(-16));
    patternFeedbackTimers.current[id] = setTimeout(() => {
      setPatternFeedback((current) => current.filter((entry) => entry.id !== id));
      delete patternFeedbackTimers.current[id];
    }, 900);
  }, []);

  // RAID_PASSIVE_V2_20261226 — 우리 반 함성(반 전체 치명타 1,000회마다 10초 동안 보스가 받는 피해 +15%)
  const [shoutOn, setShoutOn] = useState(false);
  const shoutKeyRef = useRef<string | null>(null);
  const shoutTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(shoutTimerRef.current), []);

  const onBatchResult = useCallback(
    (batch: RaidTapBatchResult) => {
      setBattleError(null);
      setDisplayHp(Number(batch.raid_hp));
      setDisplayHpRatio(Number(batch.raid_hp_ratio));
      setMyDamage(Number(batch.my_total_damage));
      if (batch.results.some((item) => !item.accepted && item.reason === 'OUTSIDE_TARGET_ZONE')) {
        showTargetingGuide(targeting.miss_text, true, targeting.show_miss_guide_ms);
      }
      showPatternFeedback(batch);
      // RAID_PASSIVE_V2_20261226 — 우리 반 함성: 새로 켜졌을 때만 10초 안내를 띄운다
      if (batch.class_shout_until && batch.class_shout_until !== shoutKeyRef.current) {
        shoutKeyRef.current = batch.class_shout_until;
        setShoutOn(true);
        window.clearTimeout(shoutTimerRef.current);
        shoutTimerRef.current = window.setTimeout(() => setShoutOn(false), 10_000);
      }

      if (batch.pattern || batch.clash_triggered || batch.clash_active || batch.inscription_active /* RAID_INSCRIPTION_V1_20261118 */) {
        void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
      }

      if (
        batch.pattern?.pattern_type === 'BREAK' &&
        batch.pattern.break_current_hp != null &&
        !batch.pattern.break_success
      ) {
        queryClient.setQueryData<RaidBattleState>(
          ['raid-battle-state', raidId],
          (current) => {
            if (!current?.combat.active_pattern) return current;
            if (current.combat.active_pattern.run_id !== batch.pattern?.pattern_run_id) {
              return current;
            }
            return {
              ...current,
              combat: {
                ...current.combat,
                active_pattern: {
                  ...current.combat.active_pattern,
                  state: {
                    ...current.combat.active_pattern.state,
                    objective_current_hp: batch.pattern.break_current_hp,
                  },
                },
              },
            };
          },
        );
      }

      if (batch.pattern?.break_success) {
        void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
      }

      if (
        batch.raid_status === 'COMPLETED' ||
        batch.raid_status === 'FAILED' ||
        batch.barrier_collapsed ||
        Number(batch.raid_hp) <= 0
      ) {
        void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
        void queryClient.invalidateQueries({ queryKey: ['raid-portal'] });
        void queryClient.invalidateQueries({ queryKey: ['raid-portal-home'] });
        if (batch.raid_status === 'COMPLETED' || Number(batch.raid_hp) <= 0) {
          window.setTimeout(() => setResultOpen(true), 450);
        }
      }
    },
    [queryClient, raidId, showPatternFeedback, showTargetingGuide, targeting.miss_text, targeting.show_miss_guide_ms],
  );

  // RAID_CLASH_V1_20261028: 격돌(모집·대표 공개·QTE) 중에는 전투 전체가 멈춘다.
  const clashSession = state?.clash?.session ?? null;
  const clashFrozen = state?.raid.status === 'ACTIVE' && Boolean(clashSession?.frozen);
  // RAID_INSCRIPTION_V1_20261118: 주문 각인(모집·공개·입력·결과 3초) 중에도 전투 전체가 멈춘다.
  const inscriptionFrozen = state?.raid.status === 'ACTIVE' && Boolean(state?.inscription?.frozen);

  const battleEnabled =
    state?.raid.status === 'ACTIVE' && !state.me.attack_blocked && !clashFrozen && !inscriptionFrozen;

  const { queueTap, clearPending } = useRaidTapBatcher({
    raidId,
    enabled: battleEnabled,
    tapRateLimitPerSecond: Number(state?.raid.tap_rate_limit_per_second ?? 7),
    onResult: onBatchResult,
    onError: (message) => setBattleError(message),
    onDiagnostics: raidDebugEnabled ? setBatcherDiagnostics : undefined,
  });

  useEffect(() => {
    if (clashFrozen) clearPending();
  }, [clashFrozen, clearPending]);

  // RAID_INSCRIPTION_V1_20261118
  useEffect(() => {
    if (inscriptionFrozen) clearPending();
  }, [inscriptionFrozen, clearPending]);

  const handleInscriptionUpdate = useCallback(
    (next: RaidInscriptionPublicState | null) => {
      queryClient.setQueryData<RaidBattleState>(['raid-battle-state', raidId], (current) =>
        current ? { ...current, inscription: next } : current,
      );
    },
    [queryClient, raidId],
  );

  // 각인 단계가 넘어가야 하는 순간: 서버 시계를 한 번 밀고(전투 틱) 새 상태를 받는다.
  const handleInscriptionRefresh = useCallback(() => {
    void raidStudentRpc
      .combatTick(supabase, raidId)
      .finally(() => {
        void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
      });
  }, [queryClient, raidId]);

  // RAID_HYDRA_V1_20261224: 브레스가 쏘아진 직후·목이 베인 직후 상태를 바로 다시 받아 온다
  const handleHydraRefresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['raid-battle-state', raidId] });
  }, [queryClient, raidId]);

  const handleClashUpdate = useCallback(
    (next: RaidClashPublicState) => {
      queryClient.setQueryData<RaidBattleState>(['raid-battle-state', raidId], (current) =>
        current ? { ...current, clash: next } : current,
      );
    },
    [queryClient, raidId],
  );

  const handleResultClose = () => {
    setResultOpen(false);
    if (
      state?.raid.status === 'COMPLETED' ||
      state?.raid.status === 'FAILED' ||
      state?.raid.status === 'ARCHIVED'
    ) {
      navigate('/raid', { replace: true });
    }
  };

  const handleBossPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!battleEnabled) return;

    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));

    // MULTI_CORE_SAFE_20261203: 다중 핵 준비 시간이거나 이미 파괴된 핵 자리면 효과가 없으므로 보내지 않는다(서버도 무효 처리)
    const tapPattern = state?.combat.active_pattern ?? null;
    const tapPatternEndMs = tapPattern ? Date.parse(tapPattern.ends_at) : Number.NaN;
    const tapPatternSeconds = Number.isFinite(tapPatternEndMs)
      ? Math.max(0, (tapPatternEndMs - (Date.now() + serverClockOffsetRef.current)) / 1000)
      : 0;
    const multiCoreBlock = multiCoreLocalTapBlock(tapPattern, x, y, tapPatternSeconds);
    if (multiCoreBlock) {
      showLocalPatternHint(x, y, multiCoreBlock === 'STANDBY' ? '준비 중 · 잠깐 멈춰요' : '파괴된 핵 · 비활성');
      return;
    }
    // RAID_HYDRA_V1_20261224: 브레스에 맞았거나 표식을 어겨 봉인된 동안, 히드라 패턴 준비 시간에는 보내지 않는다(서버도 무효 처리)
    const hydraBlock = hydraLocalTapBlock(publicHydra(state?.hydra), tapPattern, Date.now() + serverClockOffsetRef.current);
    if (hydraBlock) {
      showLocalPatternHint(x, y, hydraBlock);
      return;
    }

    // CLASH_WZ_TARGET_20261109: 격돌 버프 중 약점 칸은 C/D 영역 밖이어도 공격 가능 (서버와 같은 규칙)
    const clashTapCtx = clashAttackContext(state?.clash?.session, Date.now() + serverClockOffsetRef.current);
    const clashWeakTap = clashTapCtx.buffActive && insideClashWeakZone(clashTapCtx.weakZone, x, y);

    if (!clashWeakTap && !isRaidTapAllowedLocally(targeting, state?.combat.active_pattern ?? null, x, y)) {
      const now = Date.now();
      const recentMisses = targetingMissTimesRef.current.filter((value) => now - value <= 2000);
      recentMisses.push(now);
      const emphasizeZone = recentMisses.length >= targeting.miss_repeat_threshold;
      targetingMissTimesRef.current = emphasizeZone ? [] : recentMisses;
      showTargetingGuide(targeting.miss_text, emphasizeZone, targeting.show_miss_guide_ms);
      return;
    }
    targetingMissTimesRef.current = [];

    const queueResult = queueTap({
      x: Number(x.toFixed(6)),
      y: Number(y.toFixed(6)),
      client_t: performance.now(),
    });

    // RATE_LIMITED / QUEUE_FULL are intentional local backpressure, not battle errors.
    // Only QUEUED taps receive an immediate predicted damage popup.
    if (queueResult !== 'QUEUED') return;

    // RAID_INSCRIPTION_V1_20261118: 타락 중에는 대미지 대신 보스 회복이므로 예상 대미지 숫자를 띄우지 않는다(서버 결과로 "타락!" 표시).
    if (isMyCorruptionActive(state?.corruption, Date.now() + serverClockOffsetRef.current)) return;
    // RAID_SPECIAL_PATTERNS_V2_20261211: 가시 장막 중 몸을 치면 흡수(회복)이므로 예상 대미지를 띄우지 않는다
    if (state?.combat.active_pattern?.pattern_type === 'THORN') return;
    // RAID_HYDRA_V1_20261224: 운명의 표식 중 내 머리가 아닌 곳을 치면 피해가 없다
    if (hydraTapDealsNoDamage(state?.combat.active_pattern, state?.me.participant_id, x, y)) return;

    showPredictedDamage(x, y);
  };

  if (!Number.isFinite(raidId) || raidId <= 0) {
    return (
      <BattleError
        title="잘못된 레이드 주소입니다."
        onBack={() => navigate('/raid')}
      />
    );
  }

  if (battleQuery.isLoading || !state) {
    if (battleQuery.isError) {
      return (
        <BattleError
          title="전투 화면을 열 수 없습니다."
          detail={
            battleQuery.error instanceof Error
              ? battleQuery.error.message
              : '알 수 없는 오류'
          }
          onBack={() => navigate('/raid')}
        />
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#04070d]">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <div className="mt-3 text-sm font-black text-cyan-100">
            전투 공간을 불러오는 중...
          </div>
        </div>
      </div>
    );
  }

  const hp = displayHp ?? Number(state.raid.current_hp);
  const hpRatio = displayHpRatio ?? Number(state.raid.hp_ratio);
  const totalDamage = myDamage ?? Number(state.me.total_damage);

  const combat = state.combat;
  const bossAttack = combat?.boss_attack ?? null;
  const nextAttackMs = bossAttack?.next_attack_at
    ? new Date(bossAttack.next_attack_at).getTime()
    : Number.NaN;
  const serverClockOffsetMs = serverClockOffsetRef.current;
  const secondsToBossAttack = Number.isFinite(nextAttackMs)
    ? Math.max(0, (nextAttackMs - (clockNowMs + serverClockOffsetMs)) / 1000)
    : null;
  const bossAttackTelegraph =
    state.raid.status === 'ACTIVE' &&
    !clashFrozen &&
    !inscriptionFrozen &&
    bossAttack != null &&
    secondsToBossAttack != null &&
    secondsToBossAttack <= Number(bossAttack.telegraph_seconds ?? 0);
  const activePattern = combat?.active_pattern ?? null;
  const patternEndMs = activePattern?.ends_at
    ? new Date(activePattern.ends_at).getTime()
    : Number.NaN;
  const secondsToPatternEnd = Number.isFinite(patternEndMs)
    ? Math.max(0, (patternEndMs - (clockNowMs + serverClockOffsetMs)) / 1000)
    : null;
  const groggyEndMs = combat?.groggy_until
    ? new Date(combat.groggy_until).getTime()
    : Number.NaN;
  const secondsToGroggyEnd = Number.isFinite(groggyEndMs)
    ? Math.max(0, (groggyEndMs - (clockNowMs + serverClockOffsetMs)) / 1000)
    : 0;
  const groggyActive =
    state.raid.status === 'ACTIVE' && secondsToGroggyEnd > 0;
  // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스 남은 시간 (일시정지·격돌·주문 각인 중에는 멈춤)
  const specialBoss = publicRaidSpecialBoss(state.raid.special_v1);
  const specialRunning = state.raid.status === 'ACTIVE' || state.raid.status === 'PAUSED';
  const specialRemainingMs = specialBoss && specialRunning
    ? raidSpecialRemainingMs(
        state.raid.ends_at,
        clockNowMs + serverClockOffsetMs,
        state.raid.status === 'PAUSED' ? state.raid.pause_started_at : null,
        specialBoss.time_limit_seconds,
      )
    : null;
  // RAID_SPECIAL_BOSS_V2_20261210: 등장 연출이 끝나 공격이 시작되기까지 남은 시간 (서버도 이 동안 공격을 받지 않는다)
  const specialStartsAtMs = state.raid.starts_at ? Date.parse(state.raid.starts_at) : Number.NaN;
  const specialIntroMs = specialBoss && state.raid.status === 'ACTIVE' && Number.isFinite(specialStartsAtMs)
    ? Math.max(0, specialStartsAtMs - (clockNowMs + serverClockOffsetMs))
    : 0;

  return (
    <div className="relative min-h-screen overflow-hidden bg-black text-white">
      <div ref={setHudStageEl} className="relative mx-auto aspect-video min-h-screen w-full max-w-[1920px] overflow-hidden bg-[#02050a]">
        <BossViewport
          state={state}
          enabled={battleEnabled}
          onPointerDown={handleBossPointerDown}
          groggyActive={groggyActive}
          bossAttackTelegraph={bossAttackTelegraph}
          hydraRegrow={hydraRegrowActive(publicHydra(state.hydra), clockNowMs + serverClockOffsetMs)}
        />

        <TargetingGuideOverlay
          targeting={targeting}
          guide={targetingGuide}
          placement={hudV3Enabled ? hudV3Layout.guide : targetAwareHudLayout.guide}
        />

        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.34),transparent_23%,transparent_70%,rgba(0,0,0,0.52))]" />

        {/* RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스 남은 시간 · 지금 페이즈의 가호 */}
        {specialBoss && specialRunning && (
          <SpecialBossBattleBadge
            config={specialBoss}
            stage={raidSpecialStage(specialBoss, hpRatio, state.raid.phase?.phase_no ?? null)}
            remainingMs={specialRemainingMs}
            frozen={state.raid.status === 'PAUSED' || clashFrozen || inscriptionFrozen || specialIntroMs > 0}
          />
        )}

        {/* RAID_SPECIAL_BOSS_V2_20261210: 등장·단계 전환 연출 동안 학생 화면을 덮고 중계 화면을 보게 한다 */}
        {specialBoss && specialIntroMs > 0 && (
          <SpecialBossWatchOverlay kicker="SPECIAL BOSS" title="그녀가 깨어나고 있어요" remainingMs={specialIntroMs} />
        )}
        {specialBoss && specialIntroMs <= 0 && state.raid.status === 'ACTIVE' && specialWatchUntil > clockNowMs && (
          <SpecialBossWatchOverlay kicker="SPECIAL BOSS" title="그녀의 매혹이 짙어지고 있어요" remainingMs={specialWatchUntil - clockNowMs} />
        )}

        {/* RAID_SPECIAL_PATTERNS_20261211: 스페셜 보스 전용 패턴(달빛 왈츠·유혹의 거래·환상의 장미·장미의 만찬) 참여 화면과 결과 알림 */}
        {state.raid.status === 'ACTIVE' && !clashFrozen && !inscriptionFrozen && (
          <SpecialPatternStudentLayer raidId={raidId} pattern={activePattern} serverOffsetMs={serverClockOffsetMs} />
        )}
        {/* RAID_HYDRA_V1_20261224: 트리니티 히드라 (히드라가 아니면 아무것도 그리지 않는다) */}
        {state.raid.status === 'ACTIVE' && (
          <HydraStudentLayer
            raidId={raidId}
            state={state}
            serverOffsetMs={serverClockOffsetMs}
            nowMs={clockNowMs}
            frozen={clashFrozen || inscriptionFrozen}
            cardPlacement={hudV3Enabled ? null : targetAwareHudLayout.pattern}
            onRefresh={handleHydraRefresh}
          />
        )}
        {state.raid.status === 'ACTIVE' && (
          <SpecialPatternResultToast last={state.special_last} nowMs={clockNowMs + serverClockOffsetMs} />
        )}

        {/* ELYSIA_SLIM_HUD_20261214: 스페셜 보스는 상자 없는 장미빛 얇은 체력바 */}
        {!hudV3Enabled && (specialBoss ? (
          <SpecialBossCompactHud
            bossName={state.raid.boss_name}
            hpPercent={hpRatio * 100}
            config={specialBoss}
            stage={raidSpecialStage(specialBoss, hpRatio, state.raid.phase?.phase_no ?? null)}
            placement={targetAwareHudLayout.boss}
          />
        ) : (
          <BossHud state={state} hp={hp} hpRatio={hpRatio} placement={targetAwareHudLayout.boss} />
        ))}

        {!hudV3Enabled && (
          <BossBarrierHud
            combat={combat}
            secondsToBossAttack={secondsToBossAttack}
            placement={targetAwareHudLayout.barrier}
          />
        )}

        {activePattern?.pattern_type === 'WEAK_POINT' && (
          <WeakPointOverlay
            pattern={activePattern}
            secondsRemaining={secondsToPatternEnd ?? 0}
          />
        )}

        {!hudV3Enabled && activePattern?.pattern_type === 'BREAK' && (
          <BreakMissionHud
            pattern={activePattern}
            secondsRemaining={secondsToPatternEnd ?? 0}
            placement={targetAwareHudLayout.pattern}
          />
        )}

        {/* RAID_PASSIVE_V2_20261226 — 우리 반 함성 안내 (터치를 막지 않음) */}
        {shoutOn && (
          <div role="status" className="pointer-events-none absolute inset-x-0 bottom-[18%] z-30 flex justify-center px-4">
            <span className="rounded-full border-2 border-yellow-300 bg-black/75 px-4 py-1.5 text-center text-[14px] font-black text-yellow-100 shadow-lg">📣 우리 반 함성! 보스가 받는 피해 +15%</span>
          </div>
        )}

        {!hudV3Enabled && groggyActive && (
          <GroggyBanner
            multiplier={Number(combat.groggy_damage_multiplier ?? 1)}
            secondsRemaining={secondsToGroggyEnd}
            placement={targetAwareHudLayout.groggy}
          />
        )}

        {!hudV3Enabled && combat?.enrage_active && (
          <EnrageBadge
            bossMultiplier={Number(combat.enrage_boss_damage_multiplier ?? 1)}
            placement={targetAwareHudLayout.badge}
          />
        )}

        {/* RAID_HUD_V3_20261106: v3에서는 안내 카드 대신 기믹 트래커를 쓰고, 보스 위 표적 표시만 그린다. */}
        {hudV3Enabled && activePattern && (
          <PatternTargetMarkersOnly pattern={activePattern} secondsRemaining={secondsToPatternEnd ?? 0} />
        )}

        {!hudV3Enabled && activePattern && !['WEAK_POINT', 'BREAK', 'ENRAGE'].includes(activePattern.pattern_type) && (
          <SpecialPatternOverlay
            pattern={activePattern}
            secondsRemaining={secondsToPatternEnd ?? 0}
            placement={targetAwareHudLayout.pattern}
          />
        )}

        {!hudV3Enabled && bossAttackTelegraph && bossAttack && (
          <BossAttackTelegraph
            name={bossAttack.name}
            seconds={secondsToBossAttack ?? 0}
            placement={targetAwareHudLayout.bossAttack}
          />
        )}

        {bossImpact && (
          <BossAttackImpact
            name={bossImpact.name}
            damage={bossImpact.damage}
          />
        )}

        {combat?.barrier_enabled &&
          Number(combat.barrier_ratio) <= 0.25 &&
          state.raid.status === 'ACTIVE' && <CriticalBarrierPulse />}

        {!hudV3Enabled && (
          <PlayerHud
            resonance={squadHudResonance(state.me)}
            elementBp={squadHudElementBp(state.me)}
            critBp={Number(state.me.final_crit_bp)}
            totalDamage={totalDamage}
            placement={targetAwareHudLayout.player}
          />
        )}

        {hudV3Enabled && (
          <HudV3Overlay
            layout={hudV3Layout}
            state={state}
            hp={hp}
            hpRatio={hpRatio}
            totalDamage={totalDamage}
            secondsToBossAttack={secondsToBossAttack}
            bossAttackTelegraph={bossAttackTelegraph}
            secondsToPatternEnd={secondsToPatternEnd}
            groggyActive={groggyActive}
            secondsToGroggyEnd={secondsToGroggyEnd}
            warning={hudV3Warning}
            battleEnabled={battleEnabled}
            guideActive={targetingGuide != null}
            tapHintText={
              activePattern?.pattern_type === 'HYDRA_CAUTERIZE'
                ? '표시된 머리를 베고, 잘린 목을 지지세요!'
                : activePattern?.pattern_type === 'HYDRA_FATE'
                  ? '내 표식의 머리만 공격!'
                  : activePattern?.pattern_type === 'ABSORB'
                ? '마력 흡수 중 — 공격을 멈추세요!'
                : activePattern?.pattern_type === 'THORN'
                  ? '가시 장막 — 몸 대신 가시 봉오리를 끊으세요!'
                : activePattern?.pattern_type === 'MULTI_CORE'
                  ? '표시된 핵의 순서를 확인하고 공격'
                  : activePattern?.pattern_type === 'SPLIT_TARGET'
                    ? '양쪽 목표를 균형 있게 공격'
                    : raidTargetingInstruction(targeting)
            }
            nowMs={clockNowMs}
            onBack={() => navigate(`/raid/${raidId}/lobby`)}
            onHub={() => navigate('/raid')}
          />
        )}

        {!hudV3Enabled && (
        <div className="absolute left-4 top-4 z-40 flex gap-2 md:left-5 md:top-5">
          <button
            type="button"
            onClick={() => navigate(`/raid/${raidId}/lobby`)}
            className="pointer-events-auto rounded-card-md border border-white/20 bg-black/55 px-3 py-2 text-xs font-black text-white backdrop-blur hover:bg-black/70"
          >
            ← 관문
          </button>
          <button
            type="button"
            onClick={() => navigate('/raid')}
            className="pointer-events-auto rounded-card-md border border-cyan-300/30 bg-cyan-950/55 px-3 py-2 text-xs font-black text-cyan-100 backdrop-blur"
          >
            레이드 허브
          </button>
        </div>
        )}

        {state.raid.status === 'ACTIVE' && (
          <ClashBuffOverlay session={clashSession} serverNow={clockNowMs + serverClockOffsetMs} />
        )}

        <DamageLayer items={damageNumbers} />
        <PatternFeedbackLayer items={patternFeedback} />

        {state.raid.status === 'ACTIVE' && (
          <RaidClashOverlay
            raidId={raidId}
            clash={state.clash}
            serverOffsetMs={serverClockOffsetMs}
            attackBlocked={state.me.attack_blocked}
            onClashUpdate={handleClashUpdate}
          />
        )}

        {/* RAID_INSCRIPTION_V1_20261118: 타락 표시 + 주문 각인 오버레이 */}
        {state.raid.status === 'ACTIVE' && (
          <CorruptionBadge
            corruption={state.corruption}
            myParticipantId={state.me.participant_id ?? null}
            serverNow={clockNowMs + serverClockOffsetMs}
          />
        )}
        {state.raid.status === 'ACTIVE' && (
          <RaidInscriptionOverlay
            raidId={raidId}
            inscription={state.inscription}
            serverOffsetMs={serverClockOffsetMs}
            attackBlocked={state.me.attack_blocked}
            myParticipantId={state.me.participant_id ?? null}
            onInscriptionUpdate={handleInscriptionUpdate}
            onRefresh={handleInscriptionRefresh}
          />
        )}

        {raidDebugEnabled && batcherDiagnostics && (
          <RaidPerformanceDebugPanel diagnostics={batcherDiagnostics} />
        )}

        {state.raid.status === 'PAUSED' && (
          <CenterStatus
            icon="⏸"
            title="레이드 일시정지"
            description="운영국에서 전투를 재개할 때까지 공격이 처리되지 않습니다."
          />
        )}

        {(state.raid.status === 'COMPLETED' ||
          state.raid.status === 'FAILED' ||
          state.raid.status === 'ARCHIVED') && (
          <CenterStatus
            icon={
              state.raid.status === 'COMPLETED'
                ? '🏆'
                : specialFailure
                  ? '🌹'
                : state.raid.end_reason === 'BARRIER_COLLAPSE'
                  ? '💥'
                  : '🏁'
            }
            title={
              state.raid.status === 'COMPLETED'
                ? '보스 토벌 완료'
                : specialFailure
                  ? `「${publicRaidSpecialBoss(state.raid.special_v1)?.ending_title ?? '매혹'}」`
                : state.raid.end_reason === 'BARRIER_COLLAPSE'
                  ? '공명방벽 붕괴'
                  : '레이드 종료'
            }
            description={
              specialFailure
                ? state.raid.end_reason === 'TIME_UP'
                  ? '시간이 다 되었습니다. 이제 중계 화면을 바라봐 주세요.'
                  : '공명방벽이 무너졌습니다. 이제 중계 화면을 바라봐 주세요.'
                : state.raid.end_reason === 'BARRIER_COLLAPSE'
                ? '보스의 공격을 버티지 못해 공명방벽이 완전히 붕괴했습니다.'
                : '전투 결과가 확정되었습니다.'
            }
            buttonLabel="결과 확인"
            onButton={() => setResultOpen(true)}
            strongBackdrop={state.raid.end_reason === 'BARRIER_COLLAPSE' || specialFailure}
          />
        )}

        {state.me.attack_blocked && state.raid.status === 'ACTIVE' && (
          <CenterStatus
            icon="🚫"
            title="공격이 제한되었습니다"
            description="운영국에 확인해주세요."
          />
        )}

        {battleError && (
          <div className="pointer-events-none absolute bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-card-md border border-red-300/45 bg-red-950/85 px-4 py-2 text-xs font-black text-red-100 shadow-lg">
            {battleError}
          </div>
        )}

        {!hudV3Enabled && battleEnabled && (
          <div className="pointer-events-none absolute z-30 rounded-card-md border border-white/15 bg-black/55 px-3 py-2 text-[11px] font-black text-white backdrop-blur" style={targetAwareHudLayout.tapHint}>
            {activePattern?.pattern_type === 'HYDRA_CAUTERIZE'
              ? '표시된 머리를 베고, 잘린 목을 지지세요!'
              : activePattern?.pattern_type === 'HYDRA_FATE'
                ? '내 표식의 머리만 공격!'
                : activePattern?.pattern_type === 'ABSORB'
              ? '⚠ 마력 흡수 중 — 공격을 멈추세요!'
              : activePattern?.pattern_type === 'MULTI_CORE'
                ? '표시된 핵의 순서를 확인하고 공격'
                : activePattern?.pattern_type === 'SPLIT_TARGET'
                  ? '양쪽 목표를 균형 있게 공격'
                  : raidTargetingInstruction(targeting)}
          </div>
        )}
      </div>

      <RaidResultModal
        raidId={raidId}
        open={resultOpen}
        onClose={handleResultClose}
      />
    </div>
  );
}


function RaidPerformanceDebugPanel({
  diagnostics,
}: {
  diagnostics: RaidTapBatcherDiagnostics;
}) {
  const busyRatio =
    diagnostics.rpcCalls > 0
      ? (diagnostics.busyResponses / diagnostics.rpcCalls) * 100
      : 0;
  const acceptanceRatio =
    diagnostics.acceptedTaps + diagnostics.rejectedTaps > 0
      ? (diagnostics.acceptedTaps /
          (diagnostics.acceptedTaps + diagnostics.rejectedTaps)) *
        100
      : 100;

  return (
    <div className="pointer-events-none absolute right-4 top-4 z-[70] w-[min(340px,42vw)] rounded-card-lg border border-cyan-300/35 bg-black/82 p-3 font-mono text-[10px] leading-4 text-cyan-50 shadow-xl backdrop-blur md:right-5 md:top-5">
      <div className="mb-2 flex items-center justify-between gap-2 font-black text-cyan-200">
        <span>RAID LOAD DEBUG</span>
        <span>{diagnostics.tapRateLimitPerSecond.toFixed(0)} taps/s</span>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        <span>raw / queued</span>
        <span className="text-right">{diagnostics.rawTapAttempts} / {diagnostics.queuedTapCount}</span>
        <span>rate limited</span>
        <span className="text-right">{diagnostics.rateLimitedCount}</span>
        <span>queue / retry</span>
        <span className="text-right">{diagnostics.queueDepth} / {diagnostics.retryTapCount}</span>
        <span>RPC calls</span>
        <span className="text-right">{diagnostics.rpcCalls}</span>
        <span>BUSY</span>
        <span className="text-right">{diagnostics.busyResponses} ({busyRatio.toFixed(1)}%)</span>
        <span>network retry</span>
        <span className="text-right">{diagnostics.networkRetries}</span>
        <span>accepted / rejected</span>
        <span className="text-right">{diagnostics.acceptedTaps} / {diagnostics.rejectedTaps}</span>
        <span>accept rate</span>
        <span className="text-right">{acceptanceRatio.toFixed(1)}%</span>
        <span>RPC ms last / avg</span>
        <span className="text-right">{diagnostics.lastRpcMs} / {diagnostics.averageRpcMs}</span>
        <span>RPC ms max</span>
        <span className="text-right">{diagnostics.maxRpcMs}</span>
        <span>batch interval</span>
        <span className="text-right">{diagnostics.batchIntervalMs} ms</span>
      </div>
      <div className="mt-2 border-t border-cyan-200/15 pt-1.5 text-[9px] text-cyan-100/80">
        {diagnostics.inFlight ? 'RPC IN-FLIGHT' : 'RPC IDLE'} · BUSY streak {diagnostics.busyStreak} · queue full {diagnostics.queueFullCount}
      </div>
    </div>
  );
}

function BossViewport({
  state,
  enabled,
  onPointerDown,
  groggyActive,
  bossAttackTelegraph,
  hydraRegrow = false,
}: {
  state: RaidBattleState;
  enabled: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  groggyActive: boolean;
  bossAttackTelegraph: boolean;
  /** RAID_HYDRA_V1_20261224: 머리가 다시 자라는 영상(있으면 한 번 재생) */
  hydraRegrow?: boolean;
}) {
  const phase = state.raid.phase;
  // RAID_SPECIAL_BOSS_V2_20261210: 스페셜 보스는 단계마다 대기 영상이 바뀐다 (없으면 기본 대기 영상)
  const specialForIdle = publicRaidSpecialBoss(state.raid.special_v1);
  const specialIdleVideoUrl = raidSpecialStageIdleVideo(
    specialForIdle,
    raidSpecialStage(specialForIdle, Number(state.raid.hp_ratio), phase?.phase_no ?? null),
  );
  const playbackState = useRaidVisualState({
    visual: phase?.visual ?? null,
    groggyActive,
    enrageActive: Boolean(state.combat?.enrage_active),
    activePatternType: state.combat?.active_pattern?.pattern_type ?? null,
    activePatternConfig: state.combat?.active_pattern?.config ?? null, // RAID_ULTIMATE_VIDEO_V1_20261221
    bossAttackTelegraph,
    hydraRegrowActive: hydraRegrow, // RAID_HYDRA_V1_20261224
  });

  return (
    <div
      role={enabled ? 'button' : undefined}
      tabIndex={enabled ? 0 : -1}
      aria-label={enabled ? `${state.raid.boss_name} 공격` : undefined}
      onPointerDown={onPointerDown}
      className={cn(
        'absolute inset-0 z-10 select-none touch-manipulation overflow-hidden',
        enabled ? 'cursor-crosshair' : 'cursor-default',
      )}
      style={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <RaidBossVisualStage
        bossName={state.raid.boss_name}
        imageUrl={phase?.image_url}
        idleVideoUrl={specialIdleVideoUrl ?? phase?.loop_video_url}
        visual={phase?.visual ?? null}
        playbackState={playbackState}
        cameraActive={state.raid.status === 'ACTIVE' && !state.clash?.session?.frozen /* RAID_CLASH_V1_20261028: 격돌 중 화면 흔들림 정지 */ && !state.inscription?.frozen /* RAID_INSCRIPTION_V1_20261118 */}
        cameraEvents={{
          patternRunId: state.combat?.active_pattern?.run_id ?? null,
          bossAttackSeq: state.combat?.boss_attack?.seq ?? null,
          groggyActive,
          enrageActive: Boolean(state.combat?.enrage_active),
          activePatternType: state.combat?.active_pattern?.pattern_type ?? null,
        }}
      />
    </div>
  );
}

function TargetingGuideOverlay({
  targeting,
  guide,
  placement,
}: {
  targeting: RaidTargetingPublicConfig;
  guide: TargetingGuideState | null;
  placement: CSSProperties;
}) {
  if (!guide || targeting.mode === 'BODY') return null;
  const zone = targeting.primary_zone;
  return (
    <div className="pointer-events-none absolute inset-0 z-[33]">
      {guide.showZone && zone ? (
        <div
          className={cn(
            'absolute flex items-center justify-center rounded-[28px] border-4 backdrop-blur-[1px] animate-pulse',
            targeting.mode === 'DOMAIN'
              ? 'border-cyan-200/90 bg-cyan-300/10 shadow-[0_0_42px_rgba(34,211,238,0.48)]'
              : 'border-yellow-200/90 bg-yellow-300/10 shadow-[0_0_42px_rgba(250,204,21,0.48)]',
          )}
          style={{
            left: `${zone.x * 100}%`,
            top: `${zone.y * 100}%`,
            width: `${zone.width * 100}%`,
            height: `${zone.height * 100}%`,
            animationDuration: '0.9s',
          }}
        >
          <span className="absolute left-2 top-2 rounded-pill border border-white/35 bg-black/60 px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-sm">
            {targeting.mode === 'DOMAIN' ? '🎯 지배 영역' : '🎯 핵심 표적'}
          </span>
        </div>
      ) : null}
      <div className="absolute rounded-card-lg border-2 border-cyan-200/65 bg-black/68 px-5 py-3 text-center text-sm font-black text-white shadow-xl backdrop-blur-sm" style={placement}>
        {guide.text}
      </div>
    </div>
  );
}


function BossHud({
  state,
  hp,
  hpRatio,
  placement,
}: {
  state: RaidBattleState;
  hp: number;
  hpRatio: number;
  placement: CSSProperties;
}) {
  const percent = Math.max(0, Math.min(100, hpRatio * 100));
  return (
    <div className="pointer-events-none absolute z-30 w-[min(430px,44vw)] rounded-card-lg border border-white/20 bg-black/48 p-4 backdrop-blur-sm" style={placement}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-black tracking-[0.18em] text-cyan-100">
            RAID BOSS
          </div>
          <div className="mt-1 truncate font-display text-xl text-white">
            {state.raid.boss_name}
          </div>
        </div>
        <div className="flex-none rounded-pill border border-yellow-300/35 bg-yellow-400/10 px-3 py-1 text-xs font-black text-yellow-100">
          {elementLabel(state.raid.boss_element)}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs font-black">
        <span className="text-white">HP</span>
        <span className="font-mono text-yellow-100">{percent.toFixed(1)}%</span>
      </div>
      <div className="mt-1.5 h-4 overflow-hidden rounded-full border border-white/15 bg-black/55">
        <div
          className="h-full rounded-full bg-gradient-to-r from-red-600 via-orange-400 to-yellow-300 transition-[width] duration-200"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-1 text-right font-mono text-[10px] font-black text-cyan-100">
        {formatNumber(hp)} / {formatNumber(state.raid.max_hp)}
      </div>
    </div>
  );
}

function BossBarrierHud({
  combat,
  secondsToBossAttack,
  placement,
}: {
  combat: RaidBattleState['combat'];
  secondsToBossAttack: number | null;
  placement: CSSProperties;
}) {
  if (!combat?.barrier_enabled) return null;

  const ratio = Math.max(0, Math.min(1, Number(combat.barrier_ratio ?? 0)));
  const percent = ratio * 100;
  const stateLabel: Record<RaidBattleState['combat']['barrier_state'], string> = {
    DISABLED: '비활성',
    STABLE: '안정',
    CRACKED: '균열',
    DANGER: '위험',
    CRITICAL: '붕괴 직전',
    COLLAPSED: '붕괴',
  };

  const barClass =
    ratio <= 0.25
      ? 'from-red-600 via-red-400 to-orange-300'
      : ratio <= 0.5
        ? 'from-orange-600 via-amber-400 to-yellow-200'
        : ratio <= 0.75
          ? 'from-cyan-700 via-cyan-400 to-sky-200'
          : 'from-blue-700 via-cyan-400 to-white';

  return (
    <div className="pointer-events-none absolute z-30 w-[min(420px,43vw)] rounded-card-lg border border-cyan-200/30 bg-[#04111d]/68 p-4 backdrop-blur-sm" style={placement}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-black tracking-[0.18em] text-cyan-100">
            RESONANCE BARRIER
          </div>
          <div className="mt-1 font-display text-lg text-white">공명방벽</div>
        </div>
        <div
          className={cn(
            'rounded-pill border px-3 py-1 text-xs font-black',
            ratio <= 0.25
              ? 'border-red-300/50 bg-red-500/15 text-red-100'
              : ratio <= 0.5
                ? 'border-orange-300/45 bg-orange-500/10 text-orange-100'
                : 'border-cyan-300/40 bg-cyan-500/10 text-cyan-100',
          )}
        >
          {stateLabel[combat.barrier_state]}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs font-black">
        <span className="text-white">BARRIER</span>
        <span className="font-mono text-cyan-100">{percent.toFixed(1)}%</span>
      </div>
      <div className="mt-1.5 h-4 overflow-hidden rounded-full border border-white/15 bg-black/55">
        <div
          className={cn(
            'h-full rounded-full bg-gradient-to-r transition-[width] duration-300',
            barClass,
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-1 flex items-center justify-between gap-3 font-mono text-[10px] font-black text-cyan-100">
        <span>
          {formatNumber(Number(combat.barrier_current_hp))} /{' '}
          {formatNumber(Number(combat.barrier_max_hp))}
        </span>
        <span>출전 {formatNumber(Number(combat.barrier_contributor_count))}명</span>
      </div>

      {combat.boss_attack && secondsToBossAttack != null && (
        <div className="mt-3 flex items-center justify-between rounded-card-md border border-red-300/20 bg-red-950/25 px-3 py-2 text-xs font-black">
          <span className="text-red-100">다음 {combat.boss_attack.name}</span>
          <span className="font-mono text-yellow-100">
            {secondsToBossAttack.toFixed(1)}초
          </span>
        </div>
      )}
    </div>
  );
}

function BossAttackTelegraph({
  name,
  seconds,
  placement,
}: {
  name: string;
  seconds: number;
  placement: CSSProperties;
}) {
  return (
    <div className="pointer-events-none absolute z-40 text-center" style={placement}>
      <div className="rounded-card-lg border-2 border-red-300/70 bg-red-950/68 px-7 py-5 shadow-[0_0_45px_rgba(239,68,68,0.32)] backdrop-blur-sm animate-pulse">
        <div className="text-xs font-black tracking-[0.22em] text-red-200">
          BOSS ATTACK
        </div>
        <div className="mt-1 font-display text-2xl text-white">{name}</div>
        <div className="mt-2 font-mono text-4xl font-black text-yellow-200">
          {Math.max(0, seconds).toFixed(1)}
        </div>
      </div>
    </div>
  );
}

function BossAttackImpact({
  name,
  damage,
}: {
  name: string;
  damage: number;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[45] flex items-center justify-center border-[10px] border-red-400/70 bg-red-950/20">
      <div className="rounded-card-lg border border-white/25 bg-black/75 px-8 py-5 text-center shadow-2xl backdrop-blur">
        <div className="text-sm font-black tracking-[0.18em] text-red-200">
          {name} 적중
        </div>
        <div className="mt-2 font-display text-3xl text-white">공명방벽 피해</div>
        <div className="mt-2 font-mono text-5xl font-black text-red-300">
          -{formatNumber(damage)}
        </div>
      </div>
    </div>
  );
}

function numberFromPattern(
  source: Record<string, unknown>,
  key: string,
  fallback: number,
) {
  const value = Number(source[key]);
  return Number.isFinite(value) ? value : fallback;
}

function WeakPointOverlay({
  pattern,
  secondsRemaining,
}: {
  pattern: NonNullable<RaidBattleState['combat']['active_pattern']>;
  secondsRemaining: number;
}) {
  const x = numberFromPattern(pattern.state, 'x', 0.42);
  const y = numberFromPattern(pattern.state, 'y', 0.3);
  const width = numberFromPattern(pattern.state, 'width', 0.16);
  const height = numberFromPattern(pattern.state, 'height', 0.22);
  const multiplier = numberFromPattern(pattern.state, 'multiplier', 2);

  return (
    <div
      className="pointer-events-none absolute z-[34] flex items-center justify-center rounded-[28px] border-4 border-yellow-200/90 bg-yellow-300/10 shadow-[0_0_34px_rgba(253,224,71,0.55),inset_0_0_30px_rgba(253,224,71,0.16)] animate-pulse"
      style={{
        left: `${Math.max(0, Math.min(1, x)) * 100}%`,
        top: `${Math.max(0, Math.min(1, y)) * 100}%`,
        width: `${Math.max(0.05, Math.min(1 - x, width)) * 100}%`,
        height: `${Math.max(0.05, Math.min(1 - y, height)) * 100}%`,
        animationDuration: '2s',
      }}
    >
      <div className="rounded-pill border border-yellow-100/70 bg-black/75 px-3 py-1.5 text-center shadow-lg backdrop-blur-sm">
        <div className="text-[10px] font-black tracking-[0.16em] text-yellow-100">
          WEAK POINT ×{multiplier.toFixed(1)}
        </div>
        <div className="font-mono text-sm font-black text-white">
          {secondsRemaining.toFixed(1)}초
        </div>
      </div>
    </div>
  );
}

function BreakMissionHud({
  pattern,
  secondsRemaining,
  placement,
}: {
  pattern: NonNullable<RaidBattleState['combat']['active_pattern']>;
  secondsRemaining: number;
  placement: CSSProperties;
}) {
  const maxHp = Math.max(1, numberFromPattern(pattern.state, 'objective_max_hp', 1));
  const currentHp = Math.max(
    0,
    Math.min(maxHp, numberFromPattern(pattern.state, 'objective_current_hp', maxHp)),
  );
  const ratio = currentHp / maxHp;

  return (
    <div className="pointer-events-none absolute z-[39] w-[min(560px,54vw)] rounded-card-lg border-2 border-fuchsia-300/65 bg-[#170820]/[0.74] p-4 shadow-[0_0_38px_rgba(217,70,239,0.28)] backdrop-blur-sm" style={placement}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-black tracking-[0.2em] text-fuchsia-200">
            BREAK MISSION
          </div>
          <div className="mt-1 font-display text-xl text-white">{pattern.name}</div>
        </div>
        <div className="rounded-pill border border-red-300/55 bg-red-500/15 px-3 py-1 font-mono text-lg font-black text-red-100">
          {secondsRemaining.toFixed(1)}초
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs font-black">
        <span className="text-white">집중 공격으로 차원 공격을 끊어내세요</span>
        <span className="font-mono text-fuchsia-100">
          {formatNumber(currentHp)} / {formatNumber(maxHp)}
        </span>
      </div>
      <div className="mt-2 h-5 overflow-hidden rounded-full border border-fuchsia-100/25 bg-black/60">
        <div
          className="h-full rounded-full bg-gradient-to-r from-fuchsia-600 via-pink-400 to-yellow-200 transition-[width] duration-150"
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

function GroggyBanner({
  multiplier,
  secondsRemaining,
  placement,
}: {
  multiplier: number;
  secondsRemaining: number;
  placement: CSSProperties;
}) {
  return (
    <div className="pointer-events-none absolute z-[38] rounded-card-lg border border-cyan-200/60 bg-cyan-950/68 px-6 py-3 text-center shadow-[0_0_34px_rgba(34,211,238,0.28)] backdrop-blur-sm" style={placement}>
      <div className="text-[10px] font-black tracking-[0.2em] text-cyan-100">GROGGY</div>
      <div className="mt-1 font-display text-2xl text-white">
        받는 피해 ×{multiplier.toFixed(1)}
      </div>
      <div className="mt-1 font-mono text-sm font-black text-yellow-100">
        {secondsRemaining.toFixed(1)}초
      </div>
    </div>
  );
}

function EnrageBadge({ bossMultiplier, placement }: { bossMultiplier: number; placement: CSSProperties }) {
  return (
    <div className="pointer-events-none absolute z-[39] rounded-pill border border-red-300/65 bg-red-950/[0.70] px-4 py-2 shadow-[0_0_28px_rgba(239,68,68,0.30)] backdrop-blur-sm" style={placement}>
      <span className="mr-2 text-sm">🔥</span>
      <span className="text-xs font-black tracking-[0.12em] text-red-100">광폭화</span>
      <span className="ml-2 font-mono text-xs font-black text-yellow-100">
        공격 ×{bossMultiplier.toFixed(2)}
      </span>
    </div>
  );
}

function CriticalBarrierPulse() {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 animate-pulse"
      style={{
        animationDuration: '2.8s',
        background: 'rgba(220, 38, 38, 0.14)',
        boxShadow: 'inset 0 0 150px rgba(220, 38, 38, 0.38)',
      }}
    />
  );
}

function objectiveLabel(patternType: string | null | undefined) {
  switch (patternType) {
    case 'SHIELD': return '보호막';
    case 'BREAK': return 'BREAK';
    case 'ULTIMATE':
    case 'BOSS_STRIKE': return '필살기 차단';
    case 'DOT': return '독샘';
    case 'REGEN': return '재생핵';
    case 'SEAL': return '봉인석';
    case 'MULTI_CORE': return '마력핵';
    case 'SPLIT_TARGET': return '목표';
    default: return '기믹';
  }
}

function patternNumber(source: Record<string, unknown>, key: string, fallback = 0) {
  const value = Number(source[key]);
  return Number.isFinite(value) ? value : fallback;
}

function runtimeTarget(value: unknown): RuntimeTarget | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const maxHp = Math.max(1, Number(source.max_hp ?? 1));
  const currentHp = Math.max(0, Math.min(maxHp, Number(source.current_hp ?? maxHp)));
  return {
    index: Number.isFinite(Number(source.index)) ? Number(source.index) : undefined,
    key: String(source.key ?? 'TARGET'),
    label: String(source.label ?? source.key ?? '목표'),
    x: Number(source.x ?? 0.4),
    y: Number(source.y ?? 0.4),
    width: Number(source.width ?? 0.16),
    height: Number(source.height ?? 0.2),
    max_hp: maxHp,
    current_hp: currentHp,
    damage_dealt: Number(source.damage_dealt ?? 0),
  };
}

function runtimeTargets(value: unknown): RuntimeTarget[] {
  if (!Array.isArray(value)) return [];
  return value.map(runtimeTarget).filter((item): item is RuntimeTarget => item !== null);
}

function SpecialPatternOverlay({
  pattern,
  secondsRemaining,
  placement,
}: {
  pattern: NonNullable<RaidBattleState['combat']['active_pattern']>;
  secondsRemaining: number;
  placement: CSSProperties;
}) {
  const type = pattern.pattern_type;
  const state = pattern.state;

  if (type === 'ABSORB') {
    const healRatio = patternNumber(state, 'heal_ratio', 1);
    return (
      <PatternWarningBanner
        eyebrow="ABSORB"
        title="⚠ 마력 흡수 — 공격 중지!"
        description={`지금 공격하면 Boss가 피해의 ${(healRatio * 100).toFixed(0)}%를 회복합니다.`}
        secondsRemaining={secondsRemaining}
        tone="violet"
        placement={placement}
      />
    );
  }

  if (type === 'REFLECT') {
    const reflectRatio = patternNumber(state, 'reflect_ratio', 0.3);
    return (
      <PatternWarningBanner
        eyebrow="REFLECT"
        title="↩ 반격 태세"
        description={`공격 피해의 ${(reflectRatio * 100).toFixed(0)}%가 공명방벽에 반사됩니다.`}
        secondsRemaining={secondsRemaining}
        tone="danger"
        placement={placement}
      />
    );
  }

  if (type === 'BOSS_STRIKE' || type === 'ULTIMATE') {
    return (
      <ObjectiveMissionHud
        eyebrow="ULTIMATE"
        title={pattern.name}
        description="필살기가 완성되기 전에 화력을 집중해 시전을 끊어내세요."
        current={patternNumber(state, 'objective_current_hp', 1)}
        max={patternNumber(state, 'objective_max_hp', 1)}
        secondsRemaining={secondsRemaining}
        tone="danger"
        placement={placement}
      />
    );
  }

  if (type === 'DOT') {
    const target = runtimeTarget(state.interrupt_target);
    const tickPercent = patternNumber(state, 'tick_barrier_percent', 0);
    return (
      <>
        <PatternWarningBanner
          eyebrow="DOT"
          title="☠ 지속 피해 발생"
          description={target ? `${target.label}을 파괴해 공명방벽 피해를 중단하세요.` : `공명방벽이 계속 감소합니다.${tickPercent > 0 ? ` · Tick ${(tickPercent * 100).toFixed(1)}%` : ''}`}
          secondsRemaining={secondsRemaining}
          tone="danger"
          compact
        placement={placement}
        />
        {target && target.current_hp > 0 && <PatternTargetMarker target={target} tone="danger" />}
      </>
    );
  }

  if (type === 'SHIELD') {
    return (
      <ObjectiveMissionHud
        eyebrow="SHIELD"
        title="🛡 Boss 보호막"
        description="보호막이 남아 있는 동안 Boss 본체 피해가 차단됩니다."
        current={patternNumber(state, 'shield_current_hp', 1)}
        max={patternNumber(state, 'shield_max_hp', 1)}
        secondsRemaining={secondsRemaining}
        tone="cyan"
        placement={placement}
      />
    );
  }

  if (type === 'MULTI_CORE') {
    const targets = runtimeTargets(state.cores);
    const mode = String(state.mode ?? 'FIXED_ORDER');
    const expected = Math.max(0, Math.floor(patternNumber(state, 'expected_index', 0)));
    // MULTI_CORE_SAFE_20261203: 시작 직후 준비(경고) 시간 — 이때 공격은 무효
    const warningLeft = multiCoreWarningLeftSeconds(pattern, secondsRemaining);
    if (warningLeft > 0) {
      const ordered = mode === 'FIXED_ORDER' || mode === 'RANDOM_ORDER';
      return (
        <>
          <PatternWarningBanner
            eyebrow="MULTI CORE · 준비"
            title="⚠ 다중 마력핵 — 잠깐 멈춤!"
            description={ordered ? '곧 핵이 깨어나요. 지금 공격은 무효! 1번 핵 위치를 먼저 확인하세요.' : '곧 핵이 깨어나요. 지금 공격은 무효! 핵 위치를 확인하세요.'}
            secondsRemaining={warningLeft}
            tone="danger"
            compact
            placement={placement}
          />
          {targets.map((target, index) => (
            <PatternTargetMarker
              key={target.key}
              target={target}
              tone={ordered && index === expected ? 'warning' : 'muted'}
              badge={ordered ? `${index + 1}` : undefined}
            />
          ))}
        </>
      );
    }
    return (
      <>
        <PatternWarningBanner
          eyebrow="MULTI CORE"
          title="✦ 다중 마력핵"
          description={mode === 'FIXED_ORDER' || mode === 'RANDOM_ORDER' ? '빛나는 순서대로 핵을 파괴하세요. 틀린 핵은 방벽에 반동! 파괴된 핵은 비활성돼요.' : '모든 마력핵을 파괴하세요. 파괴된 핵은 비활성돼요.'}
          secondsRemaining={secondsRemaining}
          tone="warning"
          compact
        placement={placement}
        />
        {targets.map((target, index) => (
          <PatternTargetMarker
            key={target.key}
            target={target}
            tone={target.current_hp <= 0 ? 'done' : index === expected || mode === 'ANY_ORDER' ? 'warning' : 'muted'}
            badge={target.current_hp > 0 && (mode === 'FIXED_ORDER' || mode === 'RANDOM_ORDER') ? `${index + 1}` : undefined}
            disabledLabel
          />
        ))}
      </>
    );
  }

  if (type === 'SPLIT_TARGET') {
    const targets = runtimeTargets(state.targets);
    const ratios = targets.map((target) => target.max_hp > 0 ? 1 - target.current_hp / target.max_hp : 0);
    const spread = ratios.length > 1 ? (Math.max(...ratios) - Math.min(...ratios)) * 100 : 0;
    const maxDiff = patternNumber(state, 'max_difference_percent', 25);
    return (
      <>
        <PatternWarningBanner
          eyebrow="SPLIT TARGET"
          title="⚖ 분산 공격"
          description={`양쪽을 균형 있게 공격하세요. 현재 격차 ${spread.toFixed(0)}% / 허용 ${maxDiff.toFixed(0)}%`}
          secondsRemaining={secondsRemaining}
          tone={spread > maxDiff ? 'danger' : 'cyan'}
          compact
        placement={placement}
        />
        {targets.map((target) => <PatternTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : 'cyan'} />)}
      </>
    );
  }

  if (type === 'REGEN') {
    const target = runtimeTarget(state.core);
    const healPercent = patternNumber(state, 'heal_per_tick_percent', 0);
    return (
      <>
        <PatternWarningBanner
          eyebrow="REGEN"
          title="✚ Boss 재생 중"
          description={target ? `${target.label}을 파괴해 재생을 멈추세요.${healPercent > 0 ? ` · Tick ${(healPercent * 100).toFixed(1)}%` : ''}` : 'Boss가 지속적으로 HP를 회복합니다.'}
          secondsRemaining={secondsRemaining}
          tone="green"
          compact
        placement={placement}
        />
        {target && target.current_hp > 0 && <PatternTargetMarker target={target} tone="green" />}
      </>
    );
  }

  if (type === 'SEAL') {
    const targets = runtimeTargets(state.seals);
    const reduction = patternNumber(state, 'damage_reduction', 0.7);
    return (
      <>
        <PatternWarningBanner
          eyebrow="SEAL"
          title="🔒 암흑 봉인"
          description={`봉인석을 모두 파괴하세요. 봉인 중 Boss 피해 ${(reduction * 100).toFixed(0)}% 감소.`}
          secondsRemaining={secondsRemaining}
          tone="violet"
          compact
        placement={placement}
        />
        {targets.map((target) => <PatternTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : 'violet'} />)}
      </>
    );
  }

  if (type === 'DAMAGE_CHECK') {
    const targetDamage = Math.max(1, patternNumber(state, 'target_damage', 1));
    const damageDealt = Math.max(0, patternNumber(state, 'damage_dealt', 0));
    return (
      <ObjectiveMissionHud
        eyebrow="DAMAGE CHECK"
        title="🔥 화력 검증"
        description="제한 시간 안에 실제 Boss 피해 목표를 달성하세요."
        current={Math.max(0, targetDamage - damageDealt)}
        max={targetDamage}
        secondsRemaining={secondsRemaining}
        tone="warning"
        remainingMode
        placement={placement}
      />
    );
  }

  return null;
}

// RAID_HUD_V3_20261106: HUD v3에서 안내 카드 없이 보스 위 표적 표시만 그린다(표시 규칙은 SpecialPatternOverlay와 같음).
function PatternTargetMarkersOnly({
  pattern,
  secondsRemaining = 0,
}: {
  pattern: NonNullable<RaidBattleState['combat']['active_pattern']>;
  /** MULTI_CORE_SAFE_20261203: 다중 핵 준비 시간 표시용(패턴 전체 남은 시간) */
  secondsRemaining?: number;
}) {
  const type = pattern.pattern_type;
  const state = pattern.state;
  if (type === 'DOT') {
    const target = runtimeTarget(state.interrupt_target);
    return target && target.current_hp > 0 ? <PatternTargetMarker target={target} tone="danger" /> : null;
  }
  if (type === 'REGEN') {
    const target = runtimeTarget(state.core);
    return target && target.current_hp > 0 ? <PatternTargetMarker target={target} tone="green" /> : null;
  }
  if (type === 'MULTI_CORE') {
    const targets = runtimeTargets(state.cores);
    const mode = String(state.mode ?? 'FIXED_ORDER');
    const expected = Math.max(0, Math.floor(patternNumber(state, 'expected_index', 0)));
    // MULTI_CORE_SAFE_20261203: 준비 시간에는 다음 핵만 은은하게, 파괴된 핵은 '비활성'으로 표시
    const warming = multiCoreWarningLeftSeconds(pattern, secondsRemaining) > 0;
    return (
      <>
        {targets.map((target, index) => (
          <PatternTargetMarker
            key={target.key}
            target={target}
            tone={warming ? (index === expected && mode !== 'ANY_ORDER' ? 'warning' : 'muted') : target.current_hp <= 0 ? 'done' : index === expected || mode === 'ANY_ORDER' ? 'warning' : 'muted'}
            badge={target.current_hp > 0 && (mode === 'FIXED_ORDER' || mode === 'RANDOM_ORDER') ? `${index + 1}` : undefined}
            disabledLabel
          />
        ))}
      </>
    );
  }
  if (type === 'SPLIT_TARGET') {
    const targets = runtimeTargets(state.targets);
    return <>{targets.map((target) => <PatternTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : 'cyan'} />)}</>;
  }
  if (type === 'SEAL') {
    const targets = runtimeTargets(state.seals);
    return <>{targets.map((target) => <PatternTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : 'violet'} />)}</>;
  }
  return null;
}

function PatternWarningBanner({
  eyebrow,
  title,
  description,
  secondsRemaining,
  tone,
  compact = false,
  placement,
}: {
  eyebrow: string;
  title: string;
  description: string;
  secondsRemaining: number;
  tone: 'danger' | 'warning' | 'cyan' | 'violet' | 'green';
  compact?: boolean;
  placement: CSSProperties;
}) {
  const toneClass = {
    danger: 'border-red-300/70 bg-red-950/[0.74] shadow-[0_0_38px_rgba(239,68,68,0.30)]',
    warning: 'border-yellow-200/65 bg-amber-950/[0.74] shadow-[0_0_38px_rgba(245,158,11,0.25)]',
    cyan: 'border-cyan-200/65 bg-cyan-950/[0.72] shadow-[0_0_38px_rgba(34,211,238,0.23)]',
    violet: 'border-fuchsia-300/65 bg-[#21072d]/[0.74] shadow-[0_0_38px_rgba(217,70,239,0.27)]',
    green: 'border-emerald-300/65 bg-emerald-950/[0.72] shadow-[0_0_38px_rgba(16,185,129,0.24)]',
  }[tone];
  return (
    <div className={cn('pointer-events-none absolute z-[39] rounded-card-lg border-2 px-5 py-3 text-center backdrop-blur-sm', 'w-[min(500px,52vw)]', toneClass)} style={placement}>
      <div className="text-[10px] font-black tracking-[0.22em] text-white/80">{eyebrow}</div>
      <div className={cn('mt-1 font-display text-white', compact ? 'text-xl' : 'text-2xl')}>{title}</div>
      <div className="mt-1 text-xs font-black text-yellow-100">{description}</div>
      <div className="mt-2 font-mono text-lg font-black text-white">{secondsRemaining.toFixed(1)}초</div>
    </div>
  );
}

function ObjectiveMissionHud({
  eyebrow,
  title,
  description,
  current,
  max,
  secondsRemaining,
  tone,
  remainingMode = false,
  placement,
}: {
  eyebrow: string;
  title: string;
  description: string;
  current: number;
  max: number;
  secondsRemaining: number;
  tone: 'danger' | 'warning' | 'cyan';
  remainingMode?: boolean;
  placement: CSSProperties;
}) {
  const safeMax = Math.max(1, max);
  const safeCurrent = Math.max(0, Math.min(safeMax, current));
  const remainingRatio = safeCurrent / safeMax;
  const completedRatio = 1 - remainingRatio;
  const width = remainingMode ? completedRatio * 100 : remainingRatio * 100;
  const toneClass = {
    danger: 'border-red-300/65 bg-red-950/[0.74]',
    warning: 'border-yellow-200/65 bg-amber-950/[0.74]',
    cyan: 'border-cyan-200/65 bg-cyan-950/[0.72]',
  }[tone];
  return (
    <div className={cn('pointer-events-none absolute z-[39] w-[min(500px,52vw)] rounded-card-lg border-2 p-4 shadow-[0_0_38px_rgba(0,0,0,0.34)] backdrop-blur-sm', toneClass)} style={placement}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-black tracking-[0.2em] text-white/75">{eyebrow}</div>
          <div className="mt-1 font-display text-xl text-white">{title}</div>
        </div>
        <div className="rounded-pill border border-white/30 bg-black/35 px-3 py-1 font-mono text-lg font-black text-white">{secondsRemaining.toFixed(1)}초</div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs font-black">
        <span className="text-yellow-100">{description}</span>
        <span className="flex-none font-mono text-white">{remainingMode ? `${formatNumber(safeMax - safeCurrent)} / ${formatNumber(safeMax)}` : `${formatNumber(safeCurrent)} / ${formatNumber(safeMax)}`}</span>
      </div>
      <div className="mt-2 h-5 overflow-hidden rounded-full border border-white/20 bg-black/55">
        <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-yellow-300 to-red-400 transition-[width] duration-150" style={{ width: `${Math.max(0, Math.min(100, width))}%` }} />
      </div>
    </div>
  );
}

function PatternTargetMarker({
  target,
  tone,
  badge,
  disabledLabel = false,
}: {
  target: RuntimeTarget;
  tone: 'danger' | 'warning' | 'cyan' | 'violet' | 'green' | 'done' | 'muted';
  badge?: string;
  /** MULTI_CORE_SAFE_20261203: 파괴된 목표를 '파괴됨 · 비활성'으로 표시 */
  disabledLabel?: boolean;
}) {
  const showDisabled = disabledLabel && target.current_hp <= 0;
  const hpRatio = target.max_hp > 0 ? target.current_hp / target.max_hp : 0;
  const toneClass = {
    danger: 'border-red-200/90 bg-red-500/15 shadow-[0_0_28px_rgba(239,68,68,0.48)]',
    warning: 'border-yellow-100/95 bg-yellow-300/15 shadow-[0_0_30px_rgba(250,204,21,0.52)]',
    cyan: 'border-cyan-100/90 bg-cyan-300/12 shadow-[0_0_28px_rgba(34,211,238,0.45)]',
    violet: 'border-fuchsia-200/90 bg-fuchsia-400/12 shadow-[0_0_28px_rgba(217,70,239,0.45)]',
    green: 'border-emerald-200/90 bg-emerald-400/12 shadow-[0_0_28px_rgba(16,185,129,0.45)]',
    done: 'border-emerald-300/25 bg-emerald-950/20 opacity-35',
    muted: 'border-white/25 bg-black/15 opacity-55',
  }[tone];
  return (
    <div
      className={cn('pointer-events-none absolute z-[35] flex items-center justify-center rounded-[24px] border-4 transition-all duration-150', toneClass)}
      style={{
        left: `${Math.max(0, Math.min(1, target.x)) * 100}%`,
        top: `${Math.max(0, Math.min(1, target.y)) * 100}%`,
        width: `${Math.max(0.04, Math.min(1 - target.x, target.width)) * 100}%`,
        height: `${Math.max(0.04, Math.min(1 - target.y, target.height)) * 100}%`,
      }}
    >
      <div className="relative min-w-[90px] rounded-card-md border border-white/25 bg-black/62 px-2.5 py-1.5 text-center backdrop-blur-sm">
        {badge && <div className="absolute -left-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full border-2 border-yellow-100 bg-black text-sm font-black text-yellow-100">{badge}</div>}
        <div className="text-[10px] font-black text-white">{target.current_hp <= 0 ? '✓ ' : ''}{target.label}</div>
        {showDisabled ? (
          <div className="mt-0.5 text-[10px] font-black text-white/70">파괴됨 · 비활성</div>
        ) : (
          <>
            <div className="mt-0.5 font-mono text-[10px] font-black text-cyan-100">{formatNumber(target.current_hp)} / {formatNumber(target.max_hp)}</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60"><div className="h-full bg-yellow-300 transition-[width] duration-150" style={{ width: `${Math.max(0, Math.min(100, hpRatio * 100))}%` }} /></div>
          </>
        )}
      </div>
    </div>
  );
}

function PatternFeedbackLayer({ items }: { items: PatternFeedback[] }) {
  const toneClass = {
    danger: 'border-red-200/65 bg-red-950/85 text-red-100',
    warning: 'border-yellow-200/65 bg-amber-950/85 text-yellow-100',
    cyan: 'border-cyan-200/65 bg-cyan-950/85 text-cyan-100',
    violet: 'border-fuchsia-200/65 bg-[#21072d]/90 text-fuchsia-100',
    green: 'border-emerald-200/65 bg-emerald-950/85 text-emerald-100',
  } as const;
  return (
    <div className="pointer-events-none absolute inset-0 z-[47]">
      {items.map((item) => (
        <div key={item.id} className={cn('absolute -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-pill border px-2.5 py-1 text-xs font-black shadow-lg', toneClass[item.tone])} style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, animationDuration: '0.9s' }}>{item.text}</div>
      ))}
    </div>
  );
}

function PlayerHud({
  resonance,
  elementBp,
  critBp,
  totalDamage,
  placement,
}: {
  resonance: number;
  elementBp: number;
  critBp: number;
  totalDamage: number;
  placement: CSSProperties;
}) {
  return (
    <div className="pointer-events-none absolute z-30 min-w-[250px] rounded-card-lg border border-cyan-300/30 bg-[#07111f]/68 p-4 backdrop-blur-sm" style={placement}>
      <div className="text-[10px] font-black tracking-[0.16em] text-cyan-100">
        나의 전투 정보
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-xs font-black">
        <span className="text-white">공명력</span>
        <span className="font-mono text-cyan-100">{formatNumber(resonance)}</span>
        {elementBp > 0 && <span className="text-white">장착 속성 배율</span>}
        {elementBp > 0 && <span className="font-mono text-emerald-200">{(elementBp / 100).toFixed(2)}%</span>}
        <span className="text-white">치명타율</span>
        <span className="font-mono text-yellow-100">
          {(critBp / 100).toFixed(2)}%
        </span>
        <span className="text-white">누적 피해</span>
        <span className="font-mono text-white">{formatNumber(totalDamage)}</span>
      </div>
    </div>
  );
}

function DamageLayer({ items }: { items: DamageNumber[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      {items.map((item) => {
        const isCrit = item.crit;
        const isPowerful =
          item.impactTier === 'powerful' || item.impactTier === 'devastating';

        return (
          <div
            key={item.id}
            className={cn(
              'raid-damage-float absolute',
              isCrit && 'raid-damage-float--crit',
            )}
            style={
              {
                left: `${item.x * 100}%`,
                top: `${item.y * 100}%`,
                '--raid-drift-x': `${item.driftX}px`,
                animationDuration: `${item.durationMs}ms`,
              } as CSSProperties
            }
          >
            <div
              className={cn(
                'absolute left-1/2 top-1/2 -z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border',
                isCrit
                  ? 'h-24 w-24 border-yellow-200/70 bg-yellow-300/10 animate-ping md:h-32 md:w-32'
                  : 'h-12 w-12 border-white/55 bg-white/5 animate-ping md:h-16 md:w-16',
              )}
            />

            {item.zoneKey === 'WEAK_POINT' && (
              <div className="absolute left-1/2 top-full mt-1 w-max -translate-x-1/2 rounded-pill border border-yellow-200/50 bg-black/70 px-2 py-0.5 text-[10px] font-black text-yellow-100 backdrop-blur-sm">
                약점 적중 ×{Number(item.patternMultiplier ?? 2).toFixed(1)}
              </div>
            )}

            {isCrit && (
              <div
                className={cn(
                  'absolute bottom-full left-1/2 mb-1 w-max -translate-x-1/2 font-black tracking-[0.08em] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]',
                  isPowerful
                    ? 'text-base text-yellow-100 md:text-xl'
                    : 'text-sm text-yellow-200 md:text-base',
                )}
              >
                {item.impactTier === 'devastating'
                  ? '압도적 일격!'
                  : item.impactTier === 'powerful'
                    ? '강력한 일격!'
                    : '치명타!'}
              </div>
            )}

            {!isCrit && isPowerful && (
              <div className="absolute bottom-full left-1/2 mb-1 w-max -translate-x-1/2 text-sm font-black text-cyan-100 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] md:text-base">
                강력한 일격!
              </div>
            )}

            <div
              className={cn(
                'font-mono font-black drop-shadow-[0_3px_6px_rgba(0,0,0,0.95)]',
                isCrit
                  ? 'text-5xl text-yellow-300 md:text-6xl'
                  : isPowerful
                    ? 'text-3xl text-cyan-100 md:text-4xl'
                    : 'text-2xl text-white md:text-3xl',
              )}
            >
              {isCrit ? '✦ ' : ''}
              {formatNumber(item.damage)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
function CenterStatus({
  icon,
  title,
  description,
  buttonLabel,
  onButton,
  strongBackdrop = false,
}: {
  icon: string;
  title: string;
  description: string;
  buttonLabel?: string;
  onButton?: () => void;
  strongBackdrop?: boolean;
}) {
  return (
    <div
      className={cn(
        'absolute inset-0 z-50 flex items-center justify-center p-5',
        strongBackdrop
          ? 'bg-black/[0.82] backdrop-blur-[6px]'
          : 'bg-black/52 backdrop-blur-[2px]',
      )}
    >
      <div
        className={cn(
          'max-w-lg rounded-card-lg border border-white/20 p-7 text-center shadow-2xl',
          strongBackdrop ? 'bg-[#07111f]/[0.98]' : 'bg-[#07111f]/94',
        )}
      >
        <div className="text-5xl">{icon}</div>
        <div className="mt-3 font-display text-2xl text-white">{title}</div>
        <div className="mt-2 text-sm font-bold text-cyan-100">{description}</div>
        {buttonLabel && onButton && (
          <button
            type="button"
            onClick={onButton}
            className="mt-5 rounded-card-md border border-yellow-300/50 bg-yellow-400/15 px-5 py-3 text-sm font-black text-yellow-100"
          >
            {buttonLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function BattleError({
  title,
  detail,
  onBack,
}: {
  title: string;
  detail?: string;
  onBack: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#04070d] p-5">
      <div className="max-w-lg rounded-card-lg border border-red-300/40 bg-red-950/35 p-6 text-center">
        <div className="text-4xl">⚠️</div>
        <div className="mt-3 font-display text-lg text-white">{title}</div>
        {detail && (
          <div className="mt-2 break-all text-xs font-bold text-red-100">{detail}</div>
        )}
        <button
          type="button"
          onClick={onBack}
          className="mt-5 rounded-card-md border border-cyan-300/40 bg-cyan-500/10 px-4 py-2 text-xs font-black text-cyan-100"
        >
          레이드 관문으로
        </button>
      </div>
    </div>
  );
}

function elementLabel(element: RaidBattleState['raid']['boss_element']) {
  const labels: Record<RaidBattleState['raid']['boss_element'], string> = {
    FIRE: '🔥 화',
    WATER: '💧 수',
    WIND: '💫 풍',
    EARTH: '🪨 토',
    LIGHT: '✦ 빛',
    DARK: '☾ 암',
  };
  return labels[element];
}

function formatNumber(value: number) {
  return Number(value ?? 0).toLocaleString('ko-KR');
}
