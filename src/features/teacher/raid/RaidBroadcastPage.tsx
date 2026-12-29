// RAID_V15_E4A_BROADCAST_PAGE
// RAID_V15_E4B_PARTICIPANT_MECHANICS
// RAID_V15_E4C_REALTIME_FEEDBACK
// RAID_V15_E4D_AUDIO_MIXER
// RAID_V15_BROADCAST_CLEANUP_20260916
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';

import { LoadingSpinner } from '@/components/shared/components';
import { PrestigeFrame } from '@/components/shared/PrestigeFrame';
import { useEquippedPrestigeBorders, type OwnedPrestigeBorder } from '@/hooks/usePrestigeBorders';
import {
  raidAdminRpc,
  type RaidStatus,
  type TeacherRaidBroadcastState,
} from '@/lib/rpc/raid_admin_rpc';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { RaidBossVisualStage } from '@/features/raid/visual/RaidBossVisualStage';
import { useRaidVisualState } from '@/features/raid/visual/useRaidVisualState';
import { normalizeRaidTargeting, type RaidTargetingPublicConfig } from '@/features/raid/targeting/raidTargeting';
// RAID_TARGETING_V1_20261103
import { RaidBroadcastAudioEngine } from './RaidBroadcastAudio';
import { RaidLootBroadcastLayer } from './RaidLootCeremonyOverlay';
import { RaidBroadcastLobbyScreen } from './RaidBroadcastLobby'; // RAID_BROADCAST_LOBBY_20261211
// RAID_CLASH_V1_20261028
import RaidClashBroadcastOverlay, { useClashBroadcastCues, type ClashCuePlayer } from './RaidClashBroadcastOverlay';
import { raidV15AdminRpc } from '@/lib/rpc/raid_v15_admin_rpc';
// RAID_INSCRIPTION_BROADCAST_20261126
import RaidInscriptionBroadcastOverlay from './RaidInscriptionBroadcastOverlay';
// MULTI_CORE_SAFE_20261203
import { multiCoreWarningLeftSeconds } from '@/features/raid/targeting/multiCoreSafety';
// RAID_SCENE_CINEMATICS_V1_20261205
import { RaidSceneCinematicLayer } from '@/features/raid/scene/RaidSceneCinematicLayer';
import { RaidTeaserBroadcastMoment } from '@/features/raid/teaser/RaidTeaserBroadcastMoment'; // RAID_TEASER_20261207
import { findRaidSceneCue, readRaidSceneCinematics, resolveRaidSceneMediaUrl } from '@/features/raid/scene/raidSceneCinematics';
import type { RaidSceneSnapshotInput } from '@/features/raid/scene/useRaidSceneTriggers';
// RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스(엘리제아) 남은 시간·가호·실패 후 전리품
import { formatRaidSpecialClock, publicRaidSpecialBoss, raidSpecialStage, raidSpecialStageIdleVideo, type RaidSpecialBossConfig } from '@/features/raid/special/specialBoss';
import { SpecialBossWardChip, SpecialEndingStill, raidSpecialRemainingMs, useHeldValue } from '@/features/raid/special/SpecialBossHud';
import { SpecialPatternBroadcastLayer } from '@/features/raid/special/SpecialPatternBroadcast'; // RAID_SPECIAL_PATTERNS_20261211
import { SpecialBossSlimHud } from '@/features/raid/special/SpecialBossSlimHud'; // ELYSIA_SLIM_HUD_20261214
import { isRaidSpecialPatternKind, raidSpecialTimeWarningMs } from '@/features/raid/special/specialPatterns';
import { HydraBroadcastLayer } from '@/features/raid/hydra/HydraBroadcastLayer'; // RAID_HYDRA_V1_20261224
import { hydraRegrowActive, isHydraPatternType, publicHydra } from '@/features/raid/hydra/hydraCore';

// RAID_AUDIO_MIX_20261212: 전투 중 시네마틱 대사(엘리제아 목소리)를 기존보다 50% 크게
const RAID_SCENE_VOICE_BOOST = 1.5;

type FeedbackTier = 'NORMAL' | 'CRIT' | 'POWERFUL' | 'DEVASTATING';
type RealtimeStatus = 'CONNECTING' | 'SUBSCRIBED' | 'FALLBACK';

type BroadcastFeedbackRow = {
  id: number;
  raid_id: number;
  event_kind: 'ATTACK' | 'COMBAT';
  event_type: string;
  participant_id: number | null;
  student_id: number | null;
  amount: number;
  impact_tier: FeedbackTier | null;
  payload: Record<string, unknown>;
  created_at: string;
};

type ParticipantReaction = {
  tier: FeedbackTier;
  damage: number;
  until: number;
};

type ImpactBurst = {
  id: number;
  studentId: number | null;
  damage: number;
  tier: FeedbackTier;
  until: number;
  lane: number;
};

type CombatAnnouncement = {
  id: string;
  title: string;
  detail: string;
  tone: 'danger' | 'success' | 'warning' | 'cyan' | 'violet';
  until: number;
};

type RuntimeTarget = {
  index?: number;
  key: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  max_hp: number;
  current_hp: number;
};

export default function RaidBroadcastPage() {
  const { raidId: rawRaidId } = useParams<{ raidId: string }>();
  const raidId = Number(rawRaidId);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const previousBarrierHp = useRef<number | null>(null);
  const [barrierImpactUntil, setBarrierImpactUntil] = useState(0);
  const [barrierDamageToast, setBarrierDamageToast] = useState<{ amount: number; until: number } | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('CONNECTING');
  const [participantReactions, setParticipantReactions] = useState<Record<number, ParticipantReaction>>({});
  const [impactBursts, setImpactBursts] = useState<ImpactBurst[]>([]);
  const [combatAnnouncements, setCombatAnnouncements] = useState<CombatAnnouncement[]>([]);
  const [teamPulseUntil, setTeamPulseUntil] = useState(0);
  const [bossImpactUntil, setBossImpactUntil] = useState(0);
  const [bossImpactTier, setBossImpactTier] = useState<FeedbackTier>('NORMAL');
  const lastNormalBurstAt = useRef(0);
  const audioEngineRef = useRef<RaidBroadcastAudioEngine | null>(null);
  const previousAudioRaidStatus = useRef<RaidStatus | null>(null);
  const previousAudioBarrierState = useRef<string | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [targetingIntroUntil, setTargetingIntroUntil] = useState(0);
  const targetingIntroKeyRef = useRef<string | null>(null);

  const broadcastQuery = useQuery({
    queryKey: ['teacher-raid-broadcast', raidId],
    enabled: Number.isFinite(raidId) && raidId > 0,
    queryFn: async () => {
      const result = await raidAdminRpc.broadcastState(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 250,
    refetchInterval: 1000,
    refetchOnWindowFocus: true,
  });

  const audioProfileQuery = useQuery({
    queryKey: ['teacher-raid-audio-profile', raidId],
    enabled: Number.isFinite(raidId) && raidId > 0,
    queryFn: async () => {
      const result = await raidAdminRpc.audioProfile(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const state = broadcastQuery.data;
  const { byStudentId: prestigeBorders } = useEquippedPrestigeBorders(
    (state?.participants ?? []).map((participant) => Number(participant.student_id)),
  );
  const audioProfile = audioProfileQuery.data;

  // RAID_SCENE_CINEMATICS_V1_20261205: 시네마틱 연출 설정은 레이드 metadata에 있다 (전투 중에는 바뀌지 않음).
  const sceneConfigQuery = useQuery({
    queryKey: ['teacher-raid-scene-cinematics', raidId],
    enabled: Number.isFinite(raidId) && raidId > 0,
    queryFn: async () => {
      const result = await raidAdminRpc.detail(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return readRaidSceneCinematics(result.data.raid.metadata);
    },
    staleTime: 60_000,
    refetchInterval: 120_000,
    refetchOnWindowFocus: true,
  });
  const sceneConfig = sceneConfigQuery.data ?? null;
  // RAID_SPECIAL_BOSS_V2_20261210: 실패 엔딩 연출의 마지막 영상 (엔딩이 끝난 뒤 그 마지막 장면에 멈춰 둔다)
  const specialEndingStillUrl = useMemo(() => {
    if (!sceneConfig) return null;
    const cue = findRaidSceneCue(sceneConfig, { event: 'BATTLE_END_FAILURE', phase_no: null, pattern_type: null });
    const steps = cue?.steps ?? [];
    for (let index = steps.length - 1; index >= 0; index -= 1) {
      const url = resolveRaidSceneMediaUrl(steps[index].video_url, 'video');
      if (url) return url;
    }
    return null;
  }, [sceneConfig]);
  // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스는 HP 단계(1·2·3)를 페이즈로 본다 → 「페이즈 진입」 연출이 단계마다 한 번씩 나온다.
  // (회복 패턴으로 HP가 잠깐 올라갔다 내려와도 같은 연출이 두 번 나오지 않게, 이번 전투에서 도달한 가장 높은 단계를 쓴다)
  const specialSceneStageRef = useRef<{ raidId: number; stage: number }>({ raidId, stage: 1 });
  const sceneSnapshot = useMemo<RaidSceneSnapshotInput | null>(() => {
    if (!state) return null;
    const sceneSpecial = publicRaidSpecialBoss(state.raid.special_v1);
    let scenePhaseNo = state.raid.phase?.phase_no ?? null;
    if (sceneSpecial) {
      const stage = raidSpecialStage(sceneSpecial, Number(state.raid.hp_ratio), scenePhaseNo);
      const held = specialSceneStageRef.current.raidId === raidId ? specialSceneStageRef.current.stage : 1;
      specialSceneStageRef.current = { raidId, stage: Math.max(held, stage) };
      scenePhaseNo = specialSceneStageRef.current.stage;
    }
    return {
      status: state.raid.status,
      phaseNo: scenePhaseNo,
      patternRunId: state.combat.active_pattern?.run_id ?? null,
      patternType: state.combat.active_pattern?.pattern_type ?? null,
      inscriptionId: state.inscription?.id ?? null,
      inscriptionPhase: state.inscription?.phase ?? null,
      inscriptionOutcome: state.inscription?.outcome ?? null,
      clashSessionId: state.clash?.session?.id ?? null,
      corruptionCount: Number(state.corruption?.count ?? 0),
      groggyActive: Boolean(state.combat.groggy_active),
      enrageActive: Boolean(state.combat.enrage_active),
      // RAID_SPECIAL_PATTERNS_20261211: 전용 패턴 결과(성공·실패 연출) · 마지막 경고(남은 시간이 제한 시간의 5% 이하)
      specialResultKey: state.special_last ? `${state.special_last.run_id}:${state.special_last.status}` : null,
      specialResultKind: state.special_last?.special_kind ?? null,
      specialResultStatus: state.special_last?.status ?? null,
      timeWarning: (() => {
        if (!sceneSpecial || state.raid.status !== 'ACTIVE' || !state.raid.ends_at) return false;
        const remaining = Date.parse(state.raid.ends_at) - Date.parse(state.server_now);
        const limitMs = sceneSpecial.time_limit_seconds * 1000;
        return Number.isFinite(remaining) && remaining <= limitMs && remaining <= raidSpecialTimeWarningMs(sceneSpecial.time_limit_seconds);
      })(),
    };
  }, [state, raidId]);
  const handleScenePlaying = useCallback((scene: { playing: boolean }) => {
    audioEngineRef.current?.setDucked(scene.playing);
  }, []);

  const broadcastTargeting = normalizeRaidTargeting(state?.raid.phase?.targeting);

  useEffect(() => {
    const phaseId = state?.raid.phase?.id;
    if (
      state?.raid.status !== 'ACTIVE' ||
      !phaseId ||
      broadcastTargeting.mode === 'BODY' ||
      !broadcastTargeting.valid ||
      !broadcastTargeting.primary_zone
    ) {
      if (broadcastTargeting.mode === 'BODY') targetingIntroKeyRef.current = null;
      return;
    }

    const key = `${raidId}:${phaseId}:${broadcastTargeting.mode}`;
    if (targetingIntroKeyRef.current === key) return;
    targetingIntroKeyRef.current = key;
    setTargetingIntroUntil(Date.now() + Math.max(1200, broadcastTargeting.show_initial_guide_ms));
  }, [
    broadcastTargeting.mode,
    broadcastTargeting.primary_zone?.height,
    broadcastTargeting.primary_zone?.width,
    broadcastTargeting.primary_zone?.x,
    broadcastTargeting.primary_zone?.y,
    broadcastTargeting.show_initial_guide_ms,
    broadcastTargeting.valid,
    raidId,
    state?.raid.phase?.id,
    state?.raid.status,
  ]);

  // RAID_CLASH_V1_20261028: 격돌 이벤트가 실시간으로 오면 1초 폴링을 기다리지 않고 바로 다시 읽는다.
  const clashRefetchRef = useRef<(() => void) | null>(null);
  clashRefetchRef.current = () => { void broadcastQuery.refetch(); };
  const [clashForceBusy, setClashForceBusy] = useState(false);
  const playClashCue = useCallback<ClashCuePlayer>((cue, judgmentKey) => audioEngineRef.current?.playClashCue(cue, judgmentKey), []);

  const handleRealtimeFeedback = useCallback((row: BroadcastFeedbackRow) => {
    audioEngineRef.current?.handleFeedback(row);
    if (row.event_kind === 'COMBAT' && String(row.event_type || '').startsWith('CLASH_')) {
      clashRefetchRef.current?.();
    }
    const now = Date.now();
    if (row.event_kind === 'ATTACK') {
      const tier: FeedbackTier = row.impact_tier ?? 'NORMAL';
      const damage = Math.max(0, Number(row.amount ?? row.payload?.damage ?? 0));
      const studentId = row.student_id == null ? null : Number(row.student_id);
      const reactionMs = tier === 'DEVASTATING' ? 1800 : tier === 'POWERFUL' ? 1450 : tier === 'CRIT' ? 1250 : 850;

      if (studentId != null && Number.isFinite(studentId)) {
        setParticipantReactions((current) => ({
          ...current,
          [studentId]: { tier, damage, until: now + reactionMs },
        }));
      }

      const allowBurst = tier !== 'NORMAL' || now - lastNormalBurstAt.current >= 180;
      if (allowBurst) {
        if (tier === 'NORMAL') lastNormalBurstAt.current = now;
        setImpactBursts((current) => [
          ...current.slice(-7),
          {
            id: Number(row.id),
            studentId,
            damage,
            tier,
            until: now + (tier === 'DEVASTATING' ? 1350 : tier === 'POWERFUL' ? 1150 : 900),
            lane: Number(row.id) % 5,
          },
        ]);
      }

      if (tier !== 'NORMAL') {
        setBossImpactTier(tier);
        setBossImpactUntil(now + (tier === 'DEVASTATING' ? 720 : tier === 'POWERFUL' ? 560 : 420));
      }
      return;
    }

    const event = String(row.event_type || '');
    if (event === 'BARRIER_DAMAGED' || event === 'BOSS_ATTACK_RESOLVED') {
      setBarrierImpactUntil(now + 760);
    }
    if (event === 'BARRIER_DAMAGED') {
      const barrierDamage = Math.max(0, Number(row.amount ?? 0));
      if (barrierDamage > 0) setBarrierDamageToast({ amount: barrierDamage, until: now + 1150 });
    }
    if (event === 'BREAK_SUCCESS' || event.endsWith('_SUCCESS') || event === 'GROGGY_STARTED') {
      setTeamPulseUntil(now + 1500);
    }

    const announcement = combatAnnouncementFor(row, now);
    if (announcement) {
      setCombatAnnouncements((current) => [...current.slice(-3), announcement]);
    }
  }, []);

  useEffect(() => {
    if (!Number.isFinite(raidId) || raidId <= 0) return;
    setRealtimeStatus('CONNECTING');
    const channel = supabase
      .channel(`raid-broadcast-feedback-${raidId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'raid_broadcast_feedback',
          filter: `raid_id=eq.${raidId}`,
        },
        (payload) => handleRealtimeFeedback(payload.new as BroadcastFeedbackRow),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('SUBSCRIBED');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtimeStatus('FALLBACK');
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [raidId, handleRealtimeFeedback]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!state?.server_now) return;
    const serverNow = Date.parse(state.server_now);
    if (Number.isFinite(serverNow)) setServerOffsetMs(serverNow - Date.now());
  }, [state?.server_now]);

  useEffect(() => {
    const current = Number(state?.combat.barrier_current_hp ?? 0);
    if (state?.combat.barrier_enabled && previousBarrierHp.current !== null && current < previousBarrierHp.current) {
      setBarrierImpactUntil(Date.now() + 720);
    }
    previousBarrierHp.current = state?.combat.barrier_enabled ? current : null;
  }, [state?.combat.barrier_current_hp, state?.combat.barrier_enabled]);

  useEffect(() => {
    audioEngineRef.current?.setProfile(audioProfile);
  }, [audioProfile]);

  useEffect(() => () => {
    audioEngineRef.current?.dispose();
    audioEngineRef.current = null;
  }, []);

  useEffect(() => {
    if (!audioEnabled || !state || !audioEngineRef.current) return;
    const previousStatus = previousAudioRaidStatus.current;
    const playRaidStart = previousStatus === 'LOBBY_OPEN' && state.raid.status === 'ACTIVE';
    void audioEngineRef.current.syncRaidState(state.raid.status, state.combat.enrage_active, { playRaidStart });
    previousAudioRaidStatus.current = state.raid.status;
  }, [audioEnabled, state?.raid.status, state?.combat.enrage_active]);

  useEffect(() => {
    if (!audioEnabled || !state || !audioEngineRef.current) return;
    const currentState = state.combat.barrier_state;
    if (currentState === 'CRITICAL' && previousAudioBarrierState.current !== 'CRITICAL') {
      audioEngineRef.current.playBarrierCritical();
    }
    previousAudioBarrierState.current = currentState;
  }, [audioEnabled, state?.combat.barrier_state]);

  useClashBroadcastCues(state?.clash, audioEnabled ? playClashCue : null);

  const forceFinishClash = async () => {
    if (clashForceBusy) return;
    if (!window.confirm('격돌을 강제로 끝낼까요?\n남은 노트는 MISS로 처리되고, 점수에 따라 결과가 바로 적용됩니다.')) return;
    setClashForceBusy(true);
    const result = await raidV15AdminRpc.forceFinishClash(supabase, raidId, 'broadcast');
    setClashForceBusy(false);
    if (result.success === false) window.alert(`격돌 강제 종료 실패: ${result.error}`);
    void broadcastQuery.refetch();
  };

  useEffect(() => {
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  const correctedNow = state?.raid.status === 'PAUSED' && state.server_now
    ? Date.parse(state.server_now)
    : clockNow + serverOffsetMs;
  const timer = useMemo(
    () => getTimerDisplay(state, correctedNow),
    [state, correctedNow],
  );

  // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스는 「매혹까지 MM:SS」로 보여 주고, 격돌·주문 각인 중에는 시간을 멈춰 보인다.
  const specialBoss = publicRaidSpecialBoss(state?.raid.special_v1);
  const specialRunning = state?.raid.status === 'ACTIVE' || state?.raid.status === 'PAUSED';
  const specialFrozen = state?.raid.status === 'ACTIVE'
    && (Boolean(state?.clash?.session?.frozen) || Boolean(state?.inscription?.frozen));
  // RAID_SPECIAL_BOSS_V2_20261210: 등장 연출 동안에는 제한 시간(예: 10:00)에서 멈춰 보인다.
  const specialClockMs = specialBoss
    ? raidSpecialRemainingMs(state?.raid.ends_at, correctedNow, null, specialBoss.time_limit_seconds)
    : null;
  const heldSpecialClock = useHeldValue(
    specialClockMs == null ? '--:--' : formatRaidSpecialClock(specialClockMs),
    Boolean(specialBoss) && specialFrozen,
  );
  const shownTimer = specialBoss && specialRunning
    ? { label: `${specialBoss.ending_title}까지`, value: heldSpecialClock }
    : timer;
  // 학생 화면이 모두 닫혀 있어도 시간이 끝나면 선생님 화면이 끝낸다 (서버가 시간을 다시 확인한다).
  const specialEndsAtMs = state?.raid.ends_at ? Date.parse(state.raid.ends_at) : Number.NaN;
  const specialExpired = Boolean(specialBoss)
    && state?.raid.status === 'ACTIVE'
    && !specialFrozen
    && Number.isFinite(specialEndsAtMs)
    && specialEndsAtMs <= correctedNow;
  useEffect(() => {
    if (!specialExpired) return;
    let cancelled = false;
    const check = async () => {
      const result = await raidAdminRpc.checkSpecialTimeout(supabase, raidId);
      if (!cancelled && result.success !== false && result.data.ended) void broadcastQuery.refetch();
    };
    void check();
    const timerId = window.setInterval(() => void check(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
    // broadcastQuery.refetch 는 바뀌지 않는 함수라 의존성에서 뺀다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specialExpired, raidId]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await screenRef.current?.requestFullscreen();
      }
    } catch {
      // Browser fullscreen permission failures should not block broadcast rendering.
    }
  };

  const enableAudio = async () => {
    setAudioError(null);
    const engine = audioEngineRef.current ?? new RaidBroadcastAudioEngine();
    audioEngineRef.current = engine;
    engine.setProfile(audioProfile);
    try {
      const unlocked = await engine.unlock();
      if (!unlocked) {
        setAudioError('이 브라우저에서 AudioContext를 사용할 수 없습니다.');
        return;
      }
      engine.setMuted(false);
      setAudioEnabled(true);
      setAudioMuted(false);
      previousAudioRaidStatus.current = state?.raid.status ?? null;
      previousAudioBarrierState.current = state?.combat.barrier_state ?? null;
      if (state) {
        await engine.syncRaidState(state.raid.status, state.combat.enrage_active, { playRaidStart: false });
        if (state.combat.barrier_state === 'CRITICAL') engine.playBarrierCritical();
      }
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : '사운드 활성화에 실패했습니다.');
    }
  };

  // RAID_SPECIAL_PATTERNS_V2_20261211: 브라우저는 클릭 전에는 소리를 막으므로, 화면 어디든 처음 클릭(또는 키 입력)하면 자동으로 사운드를 켠다
  const enableAudioRef = useRef(enableAudio);
  enableAudioRef.current = enableAudio;
  useEffect(() => {
    if (audioEnabled) return undefined;
    const onGesture = () => { void enableAudioRef.current(); };
    window.addEventListener('pointerdown', onGesture, { capture: true, once: true });
    window.addEventListener('keydown', onGesture, { capture: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture, { capture: true });
      window.removeEventListener('keydown', onGesture, { capture: true });
    };
  }, [audioEnabled]);

  const toggleAudioMute = () => {
    if (!audioEngineRef.current || !audioEnabled) return;
    const next = !audioMuted;
    audioEngineRef.current.setMuted(next);
    setAudioMuted(next);
  };

  if (!Number.isFinite(raidId) || raidId <= 0) {
    return <BroadcastError title="잘못된 레이드 중계 주소입니다." />;
  }

  if (broadcastQuery.isLoading || !state) {
    if (broadcastQuery.isError) {
      return (
        <BroadcastError
          title="레이드 중계 정보를 불러오지 못했습니다."
          detail={broadcastQuery.error instanceof Error ? broadcastQuery.error.message : '알 수 없는 오류'}
        />
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#02040a] text-white">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <div className="mt-4 text-sm font-black tracking-[0.12em] text-cyan-100">RAID BROADCAST LOADING</div>
        </div>
      </div>
    );
  }

  const raid = state.raid;
  const combat = state.combat;
  const hpPercent = clamp01(Number(raid.hp_ratio)) * 100;
  const barrierPercent = clamp01(Number(combat.barrier_ratio)) * 100;
  const activePattern = combat.active_pattern;
  const visibleParticipants = state.participants.slice(0, 24);
  const leftParticipants = visibleParticipants.slice(0, 12);
  const rightParticipants = visibleParticipants.slice(12, 24);
  const hiddenParticipantCount = Math.max(0, state.participants.length - 24);
  const barrierImpact = clockNow < barrierImpactUntil;
  const activeParticipantReactions = participantReactions;
  const activeBursts = impactBursts.filter((item) => item.until > clockNow);
  const activeAnnouncements = combatAnnouncements.filter((item) => item.until > clockNow);
  const teamPulse = clockNow < teamPulseUntil;
  const bossImpact = clockNow < bossImpactUntil;
  const participantNames = new Map(state.participants.map((participant) => [participant.student_id, participant.brand_name || participant.name]));
  const activeBarrierDamage = barrierDamageToast && barrierDamageToast.until > clockNow ? barrierDamageToast : null;

  return (
    <div ref={screenRef} className="min-h-screen bg-black text-white">
      <main className="relative mx-auto aspect-video min-h-screen w-full max-w-[1920px] overflow-hidden bg-[#02040a]">
        <style>{`
          @keyframes raidBroadcastImpactFloat { 0% { opacity: 0; transform: translate(-50%, 18px) scale(.78); } 16% { opacity: 1; transform: translate(-50%, 0) scale(1.08); } 72% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -62px) scale(.94); } }
          @keyframes raidBroadcastShock { 0% { opacity: 0; transform: scale(.86); } 22% { opacity: 1; transform: scale(1.03); } 100% { opacity: 0; transform: scale(1.18); } }
          @keyframes raidBroadcastTeamPulse { 0%,100% { filter: brightness(1); } 45% { filter: brightness(1.65) saturate(1.25); } }
        `}</style>
        {/* RAID_BROADCAST_LOBBY_20261211: 로비가 열려 있는 동안(전투 시작 전)은 보스 영상 대신 모험가 집결 로비를 보여 준다 */}
        {raid.status === 'LOBBY_OPEN' ? <RaidBroadcastLobbyScreen raidId={raidId} title={raid.title} audioReady={audioEnabled} /> : <BroadcastBossMedia state={state} hydraRegrow={hydraRegrowActive(publicHydra(state.hydra), correctedNow)} />}
        {/* RAID_SPECIAL_BOSS_V2_20261210: 실패 엔딩이 끝나면 대기 영상으로 돌아가지 않고 엔딩 마지막 장면에 멈춘다 */}
        {specialBoss && raid.status === 'FAILED' && specialEndingStillUrl ? <SpecialEndingStill videoUrl={specialEndingStillUrl} /> : null}
        <BroadcastTargetingGuide
          targeting={broadcastTargeting}
          visible={clockNow < targetingIntroUntil}
        />

        {bossImpact && (
          <div className={cn(
            'pointer-events-none absolute inset-[14%] z-[13] rounded-[50%] border-4',
            bossImpactTier === 'DEVASTATING'
              ? 'border-yellow-100/90 bg-yellow-200/12 shadow-[0_0_120px_rgba(250,204,21,0.68)]'
              : bossImpactTier === 'POWERFUL'
                ? 'border-cyan-100/80 bg-cyan-200/10 shadow-[0_0_100px_rgba(34,211,238,0.58)]'
                : 'border-yellow-200/70 bg-yellow-300/8 shadow-[0_0_80px_rgba(250,204,21,0.42)]',
          )} style={{ animation: 'raidBroadcastShock 720ms ease-out both' }} />
        )}
        <div className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.72)_0%,rgba(0,0,0,0.18)_22%,rgba(0,0,0,0.10)_62%,rgba(0,0,0,0.84)_100%)]" />
        <div className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(circle_at_center,transparent_35%,rgba(0,0,0,0.36)_100%)]" />

        {combat.barrier_state === 'CRITICAL' && raid.status === 'ACTIVE' && (
          <div className="pointer-events-none absolute inset-0 z-[14] border-[10px] border-red-500/30 shadow-[inset_0_0_90px_rgba(239,68,68,0.20)] animate-pulse" style={{ animationDuration: '2.8s' }} />
        )}
        {barrierImpact && (
          <div className="pointer-events-none absolute inset-0 z-[15] bg-red-600/20 shadow-[inset_0_0_120px_rgba(239,68,68,0.42)]" />
        )}

        <ParticipantRail participants={leftParticipants} side="left" correctedNow={correctedNow} reactions={activeParticipantReactions} teamPulse={teamPulse} prestigeBorders={prestigeBorders} />
        <ParticipantRail participants={rightParticipants} side="right" correctedNow={correctedNow} reactions={activeParticipantReactions} teamPulse={teamPulse} prestigeBorders={prestigeBorders} />
        {hiddenParticipantCount > 0 && (
          <div className="pointer-events-none absolute bottom-[18%] right-5 z-[35] rounded-full border border-white/25 bg-black/70 px-3 py-1 text-[10px] font-black text-white">+{hiddenParticipantCount}명</div>
        )}
        <RealtimeImpactLayer items={activeBursts} names={participantNames} />
        <CombatAnnouncementLayer items={activeAnnouncements} avoidFace={Boolean(specialBoss)} />
        {activePattern && !isRaidSpecialPatternKind(activePattern.pattern_type) && !isHydraPatternType(activePattern.pattern_type) /* RAID_HYDRA_V1_20261224 */ && (
          // RAID_HYDRA_LAYOUT_20261229: 히드라는 안내 배너가 가운데 머리를 가리지 않게 아래로 내린다 (봉인진은 원래 자리)
          <div className="contents" style={publicHydra(state.hydra) && activePattern.pattern_type !== 'SEAL' ? ({ '--raid-mechanic-top': '57%' } as CSSProperties) : undefined}>
            <BroadcastMechanicOverlay pattern={activePattern} />
          </div>
        )}
        {/* RAID_HYDRA_V1_20261224: 트리니티 히드라 — 브레스 전조·결과, 칸별 인원, 불로 지지는 목, 운명의 표식, 공허의 장막 */}
        <HydraBroadcastLayer state={state} serverNow={correctedNow} />
        {/* RAID_SPECIAL_PATTERNS_20261211: 스페셜 보스 전용 패턴 연출 + 결과 카드 */}
        {raid.status === 'ACTIVE' && (
          <SpecialPatternBroadcastLayer
            pattern={activePattern}
            serverOffsetMs={serverOffsetMs}
            last={state.special_last}
            corruptionCount={Number(state.corruption?.count ?? 0)}
            portraitUrl={raid.phase?.image_url ?? null}
            audio={audioEnabled && !audioMuted}
          />
        )}
        {raid.status === 'ACTIVE' && (
          <RaidClashBroadcastOverlay
            clash={state.clash}
            serverOffsetMs={serverOffsetMs}
            names={state.participants.map((participant) => participant.brand_name || participant.name).filter(Boolean)}
            forceFinishing={clashForceBusy}
            onForceFinish={() => void forceFinishClash()}
            avoidFace={Boolean(specialBoss)}
          />
        )}
        {raid.status === 'ACTIVE' && (
          <RaidInscriptionBroadcastOverlay
            inscription={state.inscription}
            corruption={state.corruption}
            serverNow={correctedNow}
            avoidFace={Boolean(specialBoss)}
          />
        )}

        <header className="pointer-events-none absolute inset-x-0 top-0 z-30 p-5 lg:p-7">
          <div className={cn(
            'absolute left-5 top-5 rounded-card-md border px-5 py-3 text-base font-black tracking-[0.08em] backdrop-blur-md lg:left-7 lg:top-7',
            realtimeStatus === 'SUBSCRIBED'
              ? 'border-emerald-300/50 bg-emerald-950/78 text-emerald-100 shadow-[0_0_24px_rgba(16,185,129,0.18)]'
              : realtimeStatus === 'CONNECTING'
                ? 'border-cyan-300/45 bg-cyan-950/78 text-cyan-100'
                : 'border-amber-300/50 bg-amber-950/82 text-amber-100',
          )}>
            {realtimeStatus === 'SUBSCRIBED' ? '● LIVE · REALTIME' : realtimeStatus === 'CONNECTING' ? '◌ 실시간 연결 중' : '● POLLING FALLBACK'}
          </div>

          <div className={cn('mx-auto w-[160px] rounded-card-lg border px-5 py-4 text-center backdrop-blur-md', specialBoss ? 'border-[#e9c983]/70 bg-[#1c0911]/85 shadow-[0_0_30px_rgba(244,114,182,0.18)]' : 'border-cyan-300/25 bg-[#06111e]/82 shadow-[0_0_30px_rgba(34,211,238,0.08)]')}>
            <div className={cn('text-[10px] font-black uppercase tracking-[0.18em]', specialBoss ? 'text-rose-200' : 'text-cyan-100')}>{shownTimer.label}</div>
            <div className="mt-1 font-mono text-3xl font-black tabular-nums text-white lg:text-4xl">{shownTimer.value}</div>
          </div>

          <div className="absolute right-5 top-5 lg:right-7 lg:top-7">
            <BarrierBroadcastHud state={state} percent={barrierPercent} />
          </div>

          {activeBarrierDamage && (
            <div className="absolute right-7 top-[146px] rounded-full border border-red-200/55 bg-red-950/84 px-4 py-2 font-mono text-sm font-black text-red-100 shadow-[0_0_30px_rgba(239,68,68,0.28)] backdrop-blur-md lg:right-9">
              공명방벽 -{formatNumber(activeBarrierDamage.amount)}
            </div>
          )}
        </header>

        {/* RAID_SPECIAL_PATTERNS_V2_20261211: 스페셜 보스는 얼굴을 가리지 않게 체력바 바로 위로 내린다 */}
        {/* ELYSIA_SLIM_HUD_20261214: 스페셜 보스는 단계·가호·광폭화·그로기를 아래 얇은 체력바 한 줄에 함께 보여 준다 */}
        {!specialBoss && (
        <div className={cn('pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2', specialBoss ? 'bottom-[170px]' : 'top-[24%]')}>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="rounded-full border border-white/20 bg-black/55 px-3 py-1 text-xs font-black text-white backdrop-blur">
              PHASE {raid.phase?.phase_no ?? 1}
            </div>
            {/* RAID_SPECIAL_BOSS_V1_20261208: 지금 페이즈의 가호 */}
            <SpecialBossWardChip config={specialBoss} stage={raidSpecialStage(specialBoss, Number(raid.hp_ratio), raid.phase?.phase_no ?? null)} />
            {combat.enrage_active && (
              <div className="rounded-full border border-red-300/45 bg-red-600/25 px-3 py-1 text-xs font-black text-red-100 shadow-[0_0_22px_rgba(239,68,68,0.25)]">
                🔥 광폭화
              </div>
            )}
            {combat.groggy_active && (
              <div className="rounded-full border border-yellow-200/50 bg-yellow-400/20 px-3 py-1 text-xs font-black text-yellow-100">
                ✦ GROGGY ×{Number(combat.groggy_damage_multiplier || 1).toFixed(1)}
              </div>
            )}
          </div>
        </div>
        )}

        {specialBoss ? (
          <SpecialBossSlimHud
            bossName={raid.boss_name}
            hpPercent={hpPercent}
            config={specialBoss}
            stage={raidSpecialStage(specialBoss, Number(raid.hp_ratio), raid.phase?.phase_no ?? null)}
            enrage={Boolean(combat.enrage_active)}
            groggyMultiplier={combat.groggy_active ? Number(combat.groggy_damage_multiplier || 1) : null}
            participantCount={combat.barrier_contributor_count || state.summary.participant_count}
            totalDamage={Number(state.summary.total_damage)}
          />
        ) : (
        <section className="pointer-events-none absolute inset-x-[15%] bottom-7 z-30">
          <div className="rounded-card-lg border border-white/18 bg-black/70 p-4 shadow-2xl backdrop-blur-md lg:p-5">
            <div className="flex items-end justify-between gap-5">
              <div>
                <div className="text-[10px] font-black uppercase tracking-[0.18em] text-red-100">BOSS HP</div>
                <div className="mt-0.5 font-display text-xl text-white lg:text-2xl">{raid.boss_name}</div>
              </div>
              <div className="text-right">
                <div className="font-mono text-2xl font-black text-white lg:text-3xl">{hpPercent.toFixed(1)}%</div>
                <div className="font-mono text-[11px] font-black text-amber-100">
                  {formatNumber(raid.current_hp)} / {formatNumber(raid.max_hp)}
                </div>
              </div>
            </div>
            <div className="mt-3 h-5 overflow-hidden rounded-full border border-white/15 bg-black/70">
              <div
                className="h-full rounded-full bg-gradient-to-r from-red-700 via-orange-500 to-yellow-300 transition-[width] duration-300"
                style={{ width: `${hpPercent}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] font-black">
              <span className="text-cyan-100">출전 {combat.barrier_contributor_count || state.summary.participant_count}명</span>
              <span className="text-white">누적 피해 {formatNumber(state.summary.total_damage)}</span>
            </div>
          </div>
        </section>
        )}

        <div className="absolute bottom-4 left-4 z-50 flex flex-col gap-2 lg:left-5">
          {!audioEnabled ? (
            <button
              type="button"
              onClick={() => void enableAudio()}
              className="rounded-card-md border border-fuchsia-300/45 bg-fuchsia-950/72 px-3 py-2 text-xs font-black text-fuchsia-100 backdrop-blur hover:bg-fuchsia-900/78"
            >
              🔊 사운드 활성화
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleAudioMute}
              className={cn(
                'rounded-card-md border px-3 py-2 text-left text-xs font-black backdrop-blur',
                audioMuted
                  ? 'border-amber-300/40 bg-amber-950/75 text-amber-100'
                  : 'border-fuchsia-300/45 bg-fuchsia-950/72 text-fuchsia-100',
              )}
            >
              <div>{audioMuted ? '🔇 사운드 음소거' : '🔊 사운드 켜짐'}</div>
              <div className="mt-0.5 text-[9px] tracking-[0.08em] text-white">
                {audioProfile?.configured ? '오디오 프로필' : '합성음 대체'} · 전체 {Math.round(Number(audioProfile?.master_volume ?? 0.85) * 100)}%
              </div>
            </button>
          )}
          {audioError && (
            <div className="max-w-[220px] rounded-card-md border border-red-300/40 bg-red-950/80 px-3 py-2 text-[9px] font-black text-red-100">
              {audioError}
            </div>
          )}
        </div>

        <div className="absolute bottom-4 right-4 z-50 flex flex-col items-stretch gap-2 lg:right-5">
          <Link
            to="/teacher/raid"
            className="rounded-card-md border border-white/20 bg-black/68 px-4 py-2 text-xs font-black text-white backdrop-blur hover:bg-black/82"
          >
            ← 통제실
          </Link>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="rounded-card-md border border-cyan-300/30 bg-cyan-950/68 px-4 py-2 text-xs font-black text-cyan-100 backdrop-blur hover:bg-cyan-900/72"
          >
            {fullscreen ? '▣ 전체화면 종료' : '⛶ 전체화면'}
          </button>
        </div>

        {raid.status !== 'ACTIVE' && raid.status !== 'LOBBY_OPEN' && <BroadcastStatusOverlay status={raid.status} endReason={raid.end_reason} special={specialBoss} />}
        {/* RAID_LOOT_V1_2_BROADCAST_20261018: 토벌 성공 후 전리품 획득식 (완료 오버레이보다 위) */}
        {/* RAID_SPECIAL_BOSS_V1_20261208: 「실패 후 전리품」을 켠 스페셜 보스는 실패해도 획득식을 연다 */}
        {(raid.status === 'COMPLETED' || raid.status === 'ARCHIVED' || (raid.status === 'FAILED' && specialBoss?.loot_on_failure === true)) && (
          <RaidLootBroadcastLayer
            raidId={raidId}
            raidStatus={raid.status}
            allowFailed={specialBoss?.loot_on_failure === true}
            onCue={(cue) => { if (audioEnabled) audioEngineRef.current?.playLootCue(cue); }}
          />
        )}
        {/* RAID_SCENE_CINEMATICS_V1_20261205: 범용 시네마틱 연출 (모든 화면 요소 위) */}
        {sceneConfig && sceneConfig.cues.length > 0 && (
          <RaidSceneCinematicLayer
            config={sceneConfig}
            snapshot={sceneSnapshot}
            voiceVolume={audioEnabled && !audioMuted ? (audioEngineRef.current?.voiceVolume() ?? 0) * RAID_SCENE_VOICE_BOOST : 0}
            onPlayingChange={handleScenePlaying}
          />
        )}
        {/* RAID_TEASER_20261207: 교사가 예고 MOMENT(Step4 등)를 활성화하면 전체 화면으로 한 번 */}
        <RaidTeaserBroadcastMoment
          raidId={raidId}
          voiceVolume={audioEnabled && !audioMuted ? audioEngineRef.current?.voiceVolume() ?? 0 : 0}
          onPlayingChange={(playing) => handleScenePlaying({ playing })}
        />
      </main>
    </div>
  );
}

function BroadcastTargetingGuide({
  targeting,
  visible,
}: {
  targeting: RaidTargetingPublicConfig;
  visible: boolean;
}) {
  if (!visible || targeting.mode === 'BODY' || !targeting.primary_zone) return null;
  const zone = targeting.primary_zone;
  return (
    <div className="pointer-events-none absolute inset-0 z-[16]">
      <div
        className={cn(
          'absolute flex items-center justify-center rounded-[30px] border-4 backdrop-blur-[1px] animate-pulse',
          targeting.mode === 'DOMAIN'
            ? 'border-cyan-200/80 bg-cyan-300/8 shadow-[0_0_55px_rgba(34,211,238,0.42)]'
            : 'border-yellow-200/80 bg-yellow-300/8 shadow-[0_0_55px_rgba(250,204,21,0.42)]',
        )}
        style={{
          left: `${zone.x * 100}%`,
          top: `${zone.y * 100}%`,
          width: `${zone.width * 100}%`,
          height: `${zone.height * 100}%`,
          animationDuration: '1s',
        }}
      >
        <span className="rounded-pill border border-white/30 bg-black/75 px-4 py-2 text-sm font-black text-white">
          {targeting.mode === 'DOMAIN' ? '🎯 지배 영역 공격' : '🎯 핵심 표적 공격'}
        </span>
      </div>
    </div>
  );
}


function BroadcastBossMedia({ state, hydraRegrow = false }: { state: TeacherRaidBroadcastState; hydraRegrow?: boolean }) {
  const phase = state.raid.phase;
  // RAID_SPECIAL_BOSS_V2_20261210: 스페셜 보스는 단계마다 대기 영상이 바뀐다 (없으면 기본 대기 영상)
  const specialForIdle = publicRaidSpecialBoss(state.raid.special_v1);
  const specialIdleVideoUrl = raidSpecialStageIdleVideo(
    specialForIdle,
    raidSpecialStage(specialForIdle, Number(state.raid.hp_ratio), phase?.phase_no ?? null),
  );
  const bossAttack = state.combat.boss_attack;
  const bossAttackTelegraph =
    state.raid.status === 'ACTIVE' &&
    bossAttack != null &&
    bossAttack.seconds_until_next_attack != null &&
    Number(bossAttack.seconds_until_next_attack) <= Number(bossAttack.telegraph_seconds ?? 0);
  const playbackState = useRaidVisualState({
    visual: phase?.visual ?? null,
    groggyActive: Boolean(state.combat.groggy_active),
    enrageActive: Boolean(state.combat.enrage_active),
    activePatternType: state.combat.active_pattern?.pattern_type ?? null,
    activePatternConfig: state.combat.active_pattern?.config ?? null, // RAID_ULTIMATE_VIDEO_V1_20261221
    bossAttackTelegraph,
    hydraRegrowActive: hydraRegrow, // RAID_HYDRA_V1_20261224
  });

  return (
    <RaidBossVisualStage
      bossName={state.raid.boss_name}
      imageUrl={phase?.image_url}
      idleVideoUrl={specialIdleVideoUrl ?? phase?.loop_video_url}
      visual={phase?.visual ?? null}
      playbackState={playbackState}
      cameraActive={state.raid.status === 'ACTIVE'}
      cameraEvents={{
        patternRunId: state.combat.active_pattern?.run_id ?? null,
        bossAttackSeq: state.combat.boss_attack?.seq ?? null,
        groggyActive: Boolean(state.combat.groggy_active),
        enrageActive: Boolean(state.combat.enrage_active),
        activePatternType: state.combat.active_pattern?.pattern_type ?? null,
      }}
      className="z-0"
    />
  );
}function BarrierBroadcastHud({ state, percent }: { state: TeacherRaidBroadcastState; percent: number }) {
  const combat = state.combat;
  const tone = barrierTone(combat.barrier_state);
  return (
    <div className={cn('justify-self-end rounded-card-lg border px-5 py-4 backdrop-blur-md', tone.card)}>
      <div className="flex items-center justify-between gap-5">
        <div>
          <div className="text-[10px] font-black uppercase tracking-[0.17em] text-cyan-100">RESONANCE BARRIER</div>
          <div className={cn('mt-1 text-sm font-black', tone.text)}>🛡 {barrierLabel(combat.barrier_state)}</div>
        </div>
        <div className={cn('font-mono text-2xl font-black', tone.text)}>{combat.barrier_enabled ? `${percent.toFixed(0)}%` : '—'}</div>
      </div>
      <div className="mt-3 h-3 min-w-[250px] overflow-hidden rounded-full border border-white/15 bg-black/55">
        <div className={cn('h-full rounded-full transition-[width] duration-300', tone.bar)} style={{ width: `${combat.barrier_enabled ? percent : 0}%` }} />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-5 font-mono text-[10px] font-black text-white">
        <span>{combat.barrier_enabled ? `${formatNumber(combat.barrier_current_hp)} / ${formatNumber(combat.barrier_max_hp)}` : '전투 시작 시 생성'}</span>
        <span>{combat.barrier_contributor_count}명</span>
      </div>
    </div>
  );
}


function ParticipantRail({
  participants,
  side,
  correctedNow,
  reactions,
  teamPulse,
  prestigeBorders,
}: {
  participants: TeacherRaidBroadcastState['participants'];
  side: 'left' | 'right';
  correctedNow: number;
  reactions: Record<number, ParticipantReaction>;
  teamPulse: boolean;
  prestigeBorders: Map<number, OwnedPrestigeBorder>;
}) {
  return (
    <aside
      className={cn(
        'pointer-events-none absolute top-[18%] bottom-[22%] z-30 flex w-[8%] min-w-[120px] max-w-[150px] flex-col justify-center gap-1',
        side === 'left' ? 'left-3 lg:left-5' : 'right-3 lg:right-5',
      )}
      style={teamPulse ? { animation: 'raidBroadcastTeamPulse 740ms ease-in-out 2' } : undefined}
    >
      {participants.map((participant) => (
        <ParticipantCard
          key={participant.participant_id}
          participant={participant}
          correctedNow={correctedNow}
          side={side}
          reaction={reactions[participant.student_id]}
          prestigeBorder={prestigeBorders.get(participant.student_id) ?? null}
        />
      ))}
    </aside>
  );
}

function ParticipantCard({
  participant,
  correctedNow,
  side,
  reaction,
  prestigeBorder,
}: {
  participant: TeacherRaidBroadcastState['participants'][number];
  correctedNow: number;
  side: 'left' | 'right';
  reaction?: ParticipantReaction;
  prestigeBorder: OwnedPrestigeBorder | null;
}) {
  const latestAt = participant.latest_batch?.created_at ? Date.parse(participant.latest_batch.created_at) : NaN;
  const recent = Number.isFinite(latestAt) && correctedNow - latestAt <= 2200 && correctedNow >= latestAt - 1200;
  const recentCrit = recent && Number(participant.latest_batch?.crit_count ?? 0) > 0;
  const realtimeActive = Boolean(reaction && reaction.until > Date.now());
  const realtimeCrit = realtimeActive && reaction?.tier === 'CRIT';
  const realtimePowerful = realtimeActive && reaction?.tier === 'POWERFUL';
  const realtimeDevastating = realtimeActive && reaction?.tier === 'DEVASTATING';
  const name = participant.brand_name || participant.name;
  return (
    <PrestigeFrame border={prestigeBorder} compact variant="raidBroadcast">
    <div className={cn(
      'relative flex h-[39px] items-center gap-1.5 overflow-hidden rounded-card-md border bg-black/68 px-1.5 py-1 backdrop-blur-sm transition-all duration-200',
      side === 'right' && 'flex-row-reverse text-right',
      participant.attack_blocked
        ? 'border-red-400/45 opacity-55'
        : realtimeDevastating
          ? 'border-yellow-100 bg-yellow-900/85 shadow-[0_0_38px_rgba(250,204,21,0.90)] scale-[1.045]'
          : realtimePowerful
            ? 'border-cyan-100 bg-cyan-900/80 shadow-[0_0_32px_rgba(34,211,238,0.72)] scale-[1.025]'
            : realtimeCrit || recentCrit
              ? 'border-yellow-200/90 bg-yellow-950/70 shadow-[0_0_28px_rgba(250,204,21,0.58)]'
              : realtimeActive || recent
                ? 'border-cyan-200/80 bg-cyan-950/65 shadow-[0_0_22px_rgba(34,211,238,0.42)]'
                : participant.barrier_contributor
                  ? 'border-cyan-300/24'
                  : 'border-white/12 opacity-72',
    )}>
      <div className="h-8 w-8 flex-none overflow-hidden rounded-lg border border-white/15 bg-[#07111f]">
        {participant.character_image_url ? (
          <img src={participant.character_image_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-base">⚔️</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <div className="truncate text-[12px] font-black text-white">{name}</div>
          {realtimeDevastating ? <span className="flex-none text-[9px] font-black text-yellow-100">압도!</span> : realtimePowerful ? <span className="flex-none text-[9px] font-black text-cyan-100">강타!</span> : (realtimeCrit || recentCrit) ? <span className="flex-none text-[10px] font-black text-yellow-200">CRIT!</span> : null}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-black text-cyan-100">
          <span className="truncate">{participant.guild_name || '무소속'}</span>
          <span className="flex-none font-mono text-yellow-100">{formatNumber(participant.total_damage)}</span>
        </div>
      </div>
    </div>
    </PrestigeFrame>
  );
}


function RealtimeImpactLayer({ items, names }: { items: ImpactBurst[]; names: Map<number, string> }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[44] overflow-hidden">
      {items.map((item) => {
        const left = [42, 48, 54, 59, 46][item.lane] ?? 50;
        const top = [44, 39, 47, 42, 51][item.lane] ?? 45;
        const label = item.studentId == null ? '' : names.get(item.studentId) || '';
        const tierClass = item.tier === 'DEVASTATING'
          ? 'text-5xl text-yellow-200 drop-shadow-[0_0_18px_rgba(250,204,21,0.85)]'
          : item.tier === 'POWERFUL'
            ? 'text-4xl text-cyan-100 drop-shadow-[0_0_16px_rgba(34,211,238,0.80)]'
            : item.tier === 'CRIT'
              ? 'text-4xl text-yellow-300 drop-shadow-[0_0_14px_rgba(250,204,21,0.72)]'
              : 'text-2xl text-white drop-shadow-[0_3px_7px_rgba(0,0,0,0.95)]';
        return (
          <div
            key={item.id}
            className="absolute text-center"
            style={{ left: `${left}%`, top: `${top}%`, animation: 'raidBroadcastImpactFloat 900ms ease-out both' }}
          >
            {item.tier !== 'NORMAL' && (
              <div className="mb-0.5 text-[10px] font-black tracking-[0.14em] text-white">
                {item.tier === 'DEVASTATING' ? '압도적 일격!' : item.tier === 'POWERFUL' ? '강력한 일격!' : 'CRITICAL!'}
              </div>
            )}
            <div className={cn('font-mono font-black', tierClass)}>{formatNumber(item.damage)}</div>
            {label && <div className="mt-0.5 text-[9px] font-black text-cyan-100">{label}</div>}
          </div>
        );
      })}
    </div>
  );
}

function CombatAnnouncementLayer({ items, avoidFace = false }: { items: CombatAnnouncement[]; avoidFace?: boolean }) {
  const item = items.at(-1);
  if (!item) return null;
  const toneClass = {
    danger: 'border-red-200/80 bg-red-950/92 text-red-50 shadow-[0_0_60px_rgba(239,68,68,0.42)]',
    success: 'border-emerald-200/80 bg-emerald-950/92 text-emerald-50 shadow-[0_0_60px_rgba(16,185,129,0.38)]',
    warning: 'border-yellow-100/80 bg-amber-950/92 text-yellow-50 shadow-[0_0_60px_rgba(245,158,11,0.40)]',
    cyan: 'border-cyan-100/80 bg-cyan-950/92 text-cyan-50 shadow-[0_0_60px_rgba(34,211,238,0.36)]',
    violet: 'border-fuchsia-200/80 bg-[#24072f]/94 text-fuchsia-50 shadow-[0_0_60px_rgba(217,70,239,0.38)]',
  }[item.tone];
  return (
    <div className={cn('pointer-events-none absolute left-1/2 z-[48] -translate-x-1/2', avoidFace ? 'bottom-[24%]' : 'top-[38%]')}>
      <div className={cn('min-w-[360px] rounded-card-lg border-2 px-7 py-4 text-center backdrop-blur-md', toneClass)}>
        <div className="font-display text-3xl text-white">{item.title}</div>
        <div className="mt-1 text-xs font-black text-yellow-100">{item.detail}</div>
      </div>
    </div>
  );
}

function combatAnnouncementFor(row: BroadcastFeedbackRow, now: number): CombatAnnouncement | null {
  const event = String(row.event_type || '');
  const make = (title: string, detail: string, tone: CombatAnnouncement['tone'], ms = 1700): CombatAnnouncement => ({
    id: `${row.id}-${event}`,
    title,
    detail,
    tone,
    until: now + ms,
  });

  if (event.startsWith('CLASH_')) return null; // RAID_CLASH_V1_20261028: 격돌은 전용 오버레이가 보여준다
  if (event === 'BARRIER_COLLAPSED') return make('💥 공명방벽 붕괴', '공명방벽이 완전히 파괴되었습니다.', 'danger', 2600);
  if (event === 'BREAK_SUCCESS') return make('✦ BREAK SUCCESS', '보스의 자세가 무너졌습니다. 극딜 시간!', 'success', 2100);
  if (event === 'BREAK_FAILED') return make('⚠ BREAK FAILED', '브레이크 저지 실패 — 공명방벽 피해!', 'danger', 2100);
  if (event === 'GROGGY_STARTED') return make('✦ GROGGY', '보스가 무방비 상태에 빠졌습니다.', 'warning', 1600);
  if (event === 'ENRAGE_STARTED') return make('🔥 ENRAGE', '보스가 광폭화했습니다!', 'danger', 2200);
  if (event === 'PATTERN_ENDED') return null;
  if (event.endsWith('_SUCCESS')) return make('✓ 기믹 성공', `${patternEventLabel(event)} 돌파`, 'success', 1650);
  if (event.endsWith('_FAILED')) return make('✕ 기믹 실패', `${patternEventLabel(event)} 실패`, 'danger', 1850);
  return null;
}

function patternEventLabel(event: string) {
  const key = event.replace(/_(SUCCESS|FAILED)$/, '');
  const labels: Record<string, string> = {
    ULTIMATE: '필살기 차단',
    DOT: '지속 피해 차단',
    SHIELD: '보호막',
    MULTI_CORE: '다중 핵',
    SPLIT_TARGET: '분산 공격',
    REGEN: '재생',
    SEAL: '봉인',
    DAMAGE_CHECK: '화력 검증',
    BREAK: 'BREAK',
    HYDRA_CAUTERIZE: '불로 지지는 목', // RAID_HYDRA_V1_20261224
    HYDRA_FATE: '운명의 표식',
  };
  return labels[key] ?? key;
}

function BroadcastMechanicOverlay({ pattern }: { pattern: NonNullable<TeacherRaidBroadcastState['combat']['active_pattern']> }) {
  const type = pattern.pattern_type;
  const state = pattern.state ?? {};
  const seconds = Number(pattern.seconds_remaining ?? 0);

  if (type === 'WEAK_POINT') {
    const target = runtimeTarget({ key: 'WEAK', label: '약점', ...state, max_hp: 1, current_hp: 1 });
    return (
      <>
        <MechanicBanner eyebrow="WEAK POINT" title="🎯 약점 노출" description={`약점 공격 ×${patternNumber(state, 'multiplier', 2).toFixed(1)}`} seconds={seconds} tone="cyan" />
        {target && <BroadcastTargetMarker target={target} tone="cyan" hideHp />}
      </>
    );
  }
  if (type === 'BREAK' || type === 'ULTIMATE') {
    return <BroadcastObjectiveHud eyebrow={type} title={pattern.name} current={patternNumber(state, 'objective_current_hp', 1)} max={patternNumber(state, 'objective_max_hp', 1)} seconds={seconds} tone="danger" />;
  }
  if (type === 'ABSORB') {
    return <MechanicBanner eyebrow="ABSORB" title="⚠ 공격 중지 — 마력 흡수" description={`공격 피해의 ${(patternNumber(state, 'heal_ratio', 1) * 100).toFixed(0)}%만큼 Boss가 회복`} seconds={seconds} tone="violet" />;
  }
  if (type === 'REFLECT') {
    return <MechanicBanner eyebrow="REFLECT" title="↩ 반격 태세" description={`공격 피해의 ${(patternNumber(state, 'reflect_ratio', 0.3) * 100).toFixed(0)}%가 공명방벽에 반사`} seconds={seconds} tone="danger" />;
  }
  if (type === 'DOT') {
    const target = runtimeTarget(state.interrupt_target);
    return <><MechanicBanner eyebrow="DOT" title="☠ 공명방벽 지속 피해" description={target ? `${target.label}을 파괴해 피해를 중단` : '공명방벽이 계속 감소합니다.'} seconds={seconds} tone="danger" />{target && target.current_hp > 0 && <BroadcastTargetMarker target={target} tone="danger" />}</>;
  }
  if (type === 'SHIELD') {
    return <BroadcastObjectiveHud eyebrow="SHIELD" title="🛡 Boss 보호막" current={patternNumber(state, 'shield_current_hp', 1)} max={patternNumber(state, 'shield_max_hp', 1)} seconds={seconds} tone="cyan" />;
  }
  if (type === 'MULTI_CORE') {
    const targets = runtimeTargets(state.cores);
    const mode = String(state.mode ?? 'FIXED_ORDER');
    const expected = Math.max(0, Math.floor(patternNumber(state, 'expected_index', 0)));
    // MULTI_CORE_SAFE_20261203: 시작 직후 준비 시간 안내(이때 공격은 무효)
    const warningLeft = multiCoreWarningLeftSeconds(pattern, seconds);
    if (warningLeft > 0) {
      return <><MechanicBanner eyebrow="MULTI CORE · 준비" title="⚠ 다중 마력핵 — 잠깐 멈춤!" description={mode === 'ANY_ORDER' ? '곧 핵이 깨어납니다 · 지금 공격은 무효' : '곧 핵이 깨어납니다 · 지금 공격은 무효 · 1번 핵부터'} seconds={warningLeft} tone="danger" />{targets.map((target, index) => <BroadcastTargetMarker key={target.key} target={target} tone={mode !== 'ANY_ORDER' && index === expected ? 'warning' : 'muted'} badge={mode === 'ANY_ORDER' ? undefined : `${index + 1}`} />)}</>;
    }
    return <><MechanicBanner eyebrow="MULTI CORE" title="✦ 다중 마력핵" description={mode === 'ANY_ORDER' ? '모든 핵을 파괴' : '표시된 순서대로 핵을 파괴'} seconds={seconds} tone="warning" />{targets.map((target, index) => <BroadcastTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : index === expected || mode === 'ANY_ORDER' ? 'warning' : 'muted'} badge={mode === 'ANY_ORDER' ? undefined : `${index + 1}`} />)}</>;
  }
  if (type === 'SPLIT_TARGET') {
    const targets = runtimeTargets(state.targets);
    const ratios = targets.map((t) => t.max_hp > 0 ? 1 - t.current_hp / t.max_hp : 0);
    const spread = ratios.length > 1 ? (Math.max(...ratios) - Math.min(...ratios)) * 100 : 0;
    const maxDiff = patternNumber(state, 'max_difference_percent', 25);
    return <><MechanicBanner eyebrow="SPLIT TARGET" title="⚖ 분산 공격" description={`좌우 균형 유지 · 격차 ${spread.toFixed(0)}% / 허용 ${maxDiff.toFixed(0)}%`} seconds={seconds} tone={spread > maxDiff ? 'danger' : 'cyan'} />{targets.map((target) => <BroadcastTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : 'cyan'} />)}</>;
  }
  if (type === 'REGEN') {
    const target = runtimeTarget(state.core);
    return <><MechanicBanner eyebrow="REGEN" title="✚ Boss 재생" description={target ? `${target.label}을 파괴해 재생 중단` : 'Boss HP가 지속 회복 중'} seconds={seconds} tone="green" />{target && target.current_hp > 0 && <BroadcastTargetMarker target={target} tone="green" />}</>;
  }
  if (type === 'SEAL') {
    const targets = runtimeTargets(state.seals);
    return <><MechanicBanner eyebrow="SEAL" title="🔒 Boss 봉인" description={`봉인 중 Boss 피해 ${(patternNumber(state, 'damage_reduction', 0.7) * 100).toFixed(0)}% 감소`} seconds={seconds} tone="violet" />{targets.map((target) => <BroadcastTargetMarker key={target.key} target={target} tone={target.current_hp <= 0 ? 'done' : 'violet'} />)}</>;
  }
  if (type === 'DAMAGE_CHECK') {
    const target = Math.max(1, patternNumber(state, 'target_damage', 1));
    const dealt = Math.max(0, patternNumber(state, 'damage_dealt', 0));
    return <BroadcastObjectiveHud eyebrow="DAMAGE CHECK" title="🔥 화력 검증" current={Math.max(0, target - dealt)} max={target} seconds={seconds} tone="warning" remainingMode />;
  }
  return <MechanicBanner eyebrow={type} title={`${patternIcon(type)} ${pattern.name}`} description="특수 패턴 진행 중" seconds={seconds} tone="violet" />;
}

function MechanicBanner({ eyebrow, title, description, seconds, tone }: { eyebrow: string; title: string; description: string; seconds: number; tone: 'danger' | 'warning' | 'cyan' | 'violet' | 'green' }) {
  const toneClass = {
    danger: 'border-red-300/70 bg-red-950/90 shadow-[0_0_48px_rgba(239,68,68,0.30)]',
    warning: 'border-yellow-200/65 bg-amber-950/90 shadow-[0_0_48px_rgba(245,158,11,0.25)]',
    cyan: 'border-cyan-200/65 bg-cyan-950/90 shadow-[0_0_48px_rgba(34,211,238,0.24)]',
    violet: 'border-fuchsia-300/65 bg-[#21072d]/92 shadow-[0_0_48px_rgba(217,70,239,0.27)]',
    green: 'border-emerald-300/65 bg-emerald-950/90 shadow-[0_0_48px_rgba(16,185,129,0.24)]',
  }[tone];
  return <div className={cn('pointer-events-none absolute left-1/2 z-[39] w-[min(620px,52vw)] -translate-x-1/2 rounded-card-lg border-2 px-6 py-3 text-center backdrop-blur-md', toneClass)} style={{ top: 'var(--raid-mechanic-top, 28%)' }}><div className="text-[10px] font-black tracking-[0.22em] text-white/80">{eyebrow}</div><div className="mt-1 font-display text-2xl text-white">{title}</div><div className="mt-1 text-xs font-black text-yellow-100">{description}</div><div className="mt-2 font-mono text-lg font-black text-white">{seconds.toFixed(1)}초</div></div>;
}

function BroadcastObjectiveHud({ eyebrow, title, current, max, seconds, tone, remainingMode = false }: { eyebrow: string; title: string; current: number; max: number; seconds: number; tone: 'danger' | 'warning' | 'cyan'; remainingMode?: boolean }) {
  const safeMax = Math.max(1, max);
  const safeCurrent = Math.max(0, Math.min(safeMax, current));
  const width = (remainingMode ? 1 - safeCurrent / safeMax : safeCurrent / safeMax) * 100;
  const toneClass = tone === 'danger' ? 'border-red-300/70 bg-red-950/90' : tone === 'warning' ? 'border-yellow-200/65 bg-amber-950/90' : 'border-cyan-200/65 bg-cyan-950/90';
  return <div className={cn('pointer-events-none absolute left-1/2 top-[26%] z-[39] w-[min(620px,52vw)] -translate-x-1/2 rounded-card-lg border-2 p-4 shadow-2xl backdrop-blur-md', toneClass)}><div className="flex items-center justify-between"><div><div className="text-[10px] font-black tracking-[0.2em] text-white/75">{eyebrow}</div><div className="mt-1 font-display text-xl text-white">{title}</div></div><div className="font-mono text-xl font-black text-white">{seconds.toFixed(1)}초</div></div><div className="mt-3 h-5 overflow-hidden rounded-full border border-white/20 bg-black/55"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-yellow-300 to-red-400 transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(100, width))}%` }} /></div><div className="mt-1 text-right font-mono text-[11px] font-black text-white">{remainingMode ? `${formatNumber(safeMax - safeCurrent)} / ${formatNumber(safeMax)}` : `${formatNumber(safeCurrent)} / ${formatNumber(safeMax)}`}</div></div>;
}

function BroadcastTargetMarker({ target, tone, badge, hideHp = false }: { target: RuntimeTarget; tone: 'danger' | 'warning' | 'cyan' | 'violet' | 'green' | 'done' | 'muted'; badge?: string; hideHp?: boolean }) {
  const hpRatio = target.max_hp > 0 ? target.current_hp / target.max_hp : 0;
  const toneClass = {
    danger: 'border-red-200/90 bg-red-500/15 shadow-[0_0_34px_rgba(239,68,68,0.48)]',
    warning: 'border-yellow-100/95 bg-yellow-300/15 shadow-[0_0_36px_rgba(250,204,21,0.52)]',
    cyan: 'border-cyan-100/90 bg-cyan-300/12 shadow-[0_0_34px_rgba(34,211,238,0.45)]',
    violet: 'border-fuchsia-200/90 bg-fuchsia-400/12 shadow-[0_0_34px_rgba(217,70,239,0.45)]',
    green: 'border-emerald-200/90 bg-emerald-400/12 shadow-[0_0_34px_rgba(16,185,129,0.45)]',
    done: 'border-emerald-300/25 bg-emerald-950/20 opacity-35',
    muted: 'border-white/25 bg-black/15 opacity-55',
  }[tone];
  return <div className={cn('pointer-events-none absolute z-[35] flex items-center justify-center rounded-[28px] border-4 transition-all duration-200', toneClass)} style={{ left: `${Math.max(0, Math.min(1, target.x)) * 100}%`, top: `${Math.max(0, Math.min(1, target.y)) * 100}%`, width: `${Math.max(0.04, Math.min(1 - target.x, target.width)) * 100}%`, height: `${Math.max(0.04, Math.min(1 - target.y, target.height)) * 100}%` }}><div className="relative min-w-[100px] rounded-card-md border border-white/25 bg-black/78 px-3 py-2 text-center backdrop-blur-sm">{badge && <div className="absolute -left-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full border-2 border-yellow-100 bg-black text-sm font-black text-yellow-100">{badge}</div>}<div className="text-[11px] font-black text-white">{target.current_hp <= 0 ? '✓ ' : ''}{target.label}</div>{!hideHp && <><div className="mt-0.5 font-mono text-[10px] font-black text-cyan-100">{formatNumber(target.current_hp)} / {formatNumber(target.max_hp)}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60"><div className="h-full bg-yellow-300 transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(100, hpRatio * 100))}%` }} /></div></>}</div></div>;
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
  return { index: Number.isFinite(Number(source.index)) ? Number(source.index) : undefined, key: String(source.key ?? 'TARGET'), label: String(source.label ?? source.key ?? '목표'), x: Number(source.x ?? 0.4), y: Number(source.y ?? 0.4), width: Number(source.width ?? 0.16), height: Number(source.height ?? 0.2), max_hp: maxHp, current_hp: currentHp };
}

function runtimeTargets(value: unknown): RuntimeTarget[] {
  if (!Array.isArray(value)) return [];
  return value.map(runtimeTarget).filter((item): item is RuntimeTarget => item !== null);
}

function BroadcastStatusOverlay({ status, endReason, special = null }: { status: RaidStatus; endReason: string | null; special?: RaidSpecialBossConfig | null }) {
  if (status === 'ACTIVE') return null;
  // RAID_SPECIAL_BOSS_V1_20261208: 스페셜 보스 실패 = 엔딩 이름으로 보여 준다
  const specialFailed = special && status === 'FAILED'
    ? ['🌹', `「${special.ending_title}」`, endReason === 'TIME_UP' ? '시간이 다 되었습니다.' : endReason === 'FINALE' ? '그녀의 마지막 춤 앞에 모두가 쓰러졌습니다.' : failureDescription(endReason)]
    : null;
  const view = specialFailed ?? {
    DRAFT: ['🛠', '중계 준비 중', 'Raid 초안 상태입니다.'],
    LOBBY_OPEN: ['🚪', '모험가 집결 중', '로비가 열려 있습니다.'],
    PAUSED: ['⏸', '레이드 일시정지', '운영국에서 전투를 잠시 정지했습니다.'],
    COMPLETED: ['🏆', '보스 토벌 완료', 'Raid가 성공적으로 종료되었습니다.'],
    FAILED: ['💥', '레이드 실패', failureDescription(endReason)],
    ARCHIVED: ['📜', '종료된 레이드', '기록된 Raid 중계 화면입니다.'],
  }[status] ?? ['📺', 'Raid Broadcast', '중계 상태를 확인하고 있습니다.'];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/34">
      <div className="mt-8 rounded-card-lg border border-white/20 bg-black/74 px-8 py-5 text-center shadow-2xl backdrop-blur-md">
        <div className="text-4xl">{view[0]}</div>
        <div className="mt-2 font-display text-2xl text-white">{view[1]}</div>
        <div className="mt-1 text-sm font-black text-cyan-100">{view[2]}</div>
      </div>
    </div>
  );
}

function BroadcastError({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#02040a] p-6 text-white">
      <div className="max-w-xl rounded-card-lg border border-red-300/35 bg-red-950/35 p-7 text-center">
        <div className="text-5xl">⚠️</div>
        <div className="mt-3 font-display text-xl">{title}</div>
        {detail && <div className="mt-2 break-all text-xs font-bold text-red-100">{detail}</div>}
        <Link to="/teacher/raid" className="mt-5 inline-block rounded-card-md border border-cyan-300/35 bg-cyan-500/10 px-4 py-2 text-xs font-black text-cyan-100">레이드 통제실</Link>
      </div>
    </div>
  );
}

function getTimerDisplay(state: TeacherRaidBroadcastState | undefined, nowMs: number) {
  if (!state) return { label: 'TIME', value: '--:--' };
  const { raid } = state;
  if (raid.status === 'ACTIVE' || raid.status === 'PAUSED') {
    if (raid.ends_at) {
      const remaining = Math.max(0, Date.parse(raid.ends_at) - nowMs);
      return { label: '남은 시간', value: formatDuration(remaining) };
    }
    if (raid.starts_at) {
      const elapsed = Math.max(0, nowMs - Date.parse(raid.starts_at));
      return { label: raid.status === 'PAUSED' ? '경과 시간 · PAUSED' : '경과 시간', value: formatDuration(elapsed) };
    }
  }
  if (raid.completed_at && raid.starts_at) {
    return { label: '전투 시간', value: formatDuration(Math.max(0, Date.parse(raid.completed_at) - Date.parse(raid.starts_at))) };
  }
  return { label: 'RAID TIME', value: '--:--' };
}

function barrierTone(state: TeacherRaidBroadcastState['combat']['barrier_state']) {
  if (state === 'COLLAPSED' || state === 'CRITICAL') return { card: 'border-red-300/45 bg-red-950/72', text: 'text-red-100', bar: 'bg-red-500' };
  if (state === 'DANGER') return { card: 'border-orange-300/40 bg-orange-950/68', text: 'text-orange-100', bar: 'bg-orange-400' };
  if (state === 'CRACKED') return { card: 'border-amber-300/35 bg-amber-950/62', text: 'text-amber-100', bar: 'bg-amber-300' };
  return { card: 'border-cyan-300/30 bg-cyan-950/62', text: 'text-cyan-100', bar: 'bg-cyan-300' };
}

function barrierLabel(state: TeacherRaidBroadcastState['combat']['barrier_state']) {
  return ({ DISABLED: '대기', STABLE: '안정', CRACKED: '균열', DANGER: '위험', CRITICAL: '붕괴 직전', COLLAPSED: '붕괴' } as const)[state];
}

function patternIcon(type: string) {
  return ({ WEAK_POINT: '🎯', BREAK: '💥', ENRAGE: '🔥', ABSORB: '🌀', REFLECT: '↩', ULTIMATE: '☄️', DOT: '☣️', SHIELD: '🛡', MULTI_CORE: '🔷', SPLIT_TARGET: '⚖️', REGEN: '💚', SEAL: '🔒', DAMAGE_CHECK: '⏱' } as Record<string, string>)[type] ?? '⚔️';
}

function failureDescription(reason: string | null) {
  if (reason === 'BARRIER_COLLAPSE') return '공명방벽이 완전히 붕괴했습니다.';
  if (reason === 'TIME_EXPIRED' || reason === 'TIME_UP') return '제한시간이 종료되었습니다.';
  return 'Raid가 종료되었습니다.';
}

function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function formatNumber(value: number) {
  return Number(value ?? 0).toLocaleString('ko-KR');
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
