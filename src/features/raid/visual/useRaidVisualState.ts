import { useEffect, useMemo, useState } from 'react';

import type { RaidVisualConfigV1, RaidVisualPlaybackState } from './raidVisualTypes';
import { resolveRaidVisualMedia } from './raidVisualConfig';

// Only Pattern Editor entries classified as special patterns use the SPECIAL_PATTERN video.
// Common mechanics (WEAK_POINT / BREAK / ENRAGE) keep their own gameplay/state visuals.
const SPECIAL_PATTERN_TYPES = new Set([
  'ABSORB',
  'REFLECT',
  'BOSS_STRIKE',
  'ULTIMATE',
  'DOT',
  'SHIELD',
  'MULTI_CORE',
  'SPLIT_TARGET',
  'REGEN',
  'SEAL',
  'DAMAGE_CHECK',
  // RAID_HYDRA_V1_20261224
  'HYDRA_CAUTERIZE',
  'HYDRA_FATE',
]);

export interface RaidVisualStateInput {
  visual: RaidVisualConfigV1 | null | undefined;
  groggyActive: boolean;
  enrageActive: boolean;
  activePatternType: string | null | undefined;
  // RAID_ULTIMATE_VIDEO_V1_20261221: 패턴 설정에서 ultimate_video === false 이면 필살기 전용 영상을 쓰지 않는다
  activePatternConfig?: Record<string, unknown> | null;
  bossAttackTelegraph: boolean;
  /** RAID_HYDRA_V1_20261224: 히드라 머리가 다시 자라는 순간 (영상이 있으면 가장 먼저 보여 준다) */
  hydraRegrowActive?: boolean;
}

/**
 * RAID_VISUAL_EXTRA_20261228
 * 값이 켜진 순간(rise) 또는 꺼진 순간(fall)부터 seconds 초 동안 true.
 * 화면을 처음 열었을 때 이미 켜져 있던 상태는 '바뀐 순간'으로 보지 않는다.
 */
function useHoldAfter(value: boolean, edge: 'rise' | 'fall', seconds: number): boolean {
  const [previous, setPrevious] = useState(value);
  const [holding, setHolding] = useState(false);
  if (previous !== value) {
    // 바뀐 그 렌더에서 바로 켜야 중간에 대기 영상이 한 번 비치지 않는다.
    setPrevious(value);
    setHolding(seconds > 0 && (edge === 'rise' ? value : !value));
  }
  useEffect(() => {
    if (!holding) return undefined;
    const timer = setTimeout(() => setHolding(false), Math.max(0, seconds) * 1000);
    return () => clearTimeout(timer);
  }, [holding, seconds]);
  return holding;
}

const ULTIMATE_PATTERN_TYPES = new Set(['BOSS_STRIKE', 'ULTIMATE']);

export function useRaidVisualState({
  visual,
  groggyActive,
  enrageActive,
  activePatternType,
  activePatternConfig,
  bossAttackTelegraph,
  hydraRegrowActive = false,
}: RaidVisualStateInput): RaidVisualPlaybackState {
  // RAID_VISUAL_EXTRA_20261228: 설정이 있는 보스만 — 광폭화 전환 영상, 공격 영상 이어 보기
  const extra = useMemo(() => resolveRaidVisualMedia(visual?.media), [visual?.media]);
  const transitionSeconds = extra.enrage_transition_video_url ? Number(extra.enrage_transition_seconds ?? 6) : 0;
  const enrageTransition = useHoldAfter(enrageActive, 'rise', transitionSeconds);
  const attackTail = useHoldAfter(bossAttackTelegraph, 'fall', Number(extra.attack_tail_seconds ?? 0));
  const attackVisual = bossAttackTelegraph || attackTail;

  return useMemo(() => {
    const media = resolveRaidVisualMedia(visual?.media);

    if (enrageActive && enrageTransition && media.enrage_transition_video_url) return 'ENRAGE_TRANSITION';

    // RAID_HYDRA_V1_20261224: 머리가 다시 자라는 영상은 그로기·패턴보다 먼저 한 번 보여 준다.
    if (hydraRegrowActive && media.regrow_video_url) return 'REGROW';

    // Priority 1: GROGGY. When its own video is missing, preserve an enraged appearance if possible.
    if (groggyActive) {
      if (enrageActive && media.enrage_groggy_video_url) return 'ENRAGE_GROGGY';
      if (media.groggy_video_url) return 'GROGGY';
      if (enrageActive && media.enrage_video_url) return 'ENRAGE';
      return 'IDLE';
    }

    // Priority 2-A (RAID_ULTIMATE_VIDEO_V1_20261221): 필살기 전용 영상.
    // 광폭화 중에는 광폭 필살기 영상만, 평소에는 필살기 영상만 쓴다. 없으면 아래 특수패턴 규칙으로 넘어간다.
    if (
      activePatternType &&
      ULTIMATE_PATTERN_TYPES.has(activePatternType) &&
      activePatternConfig?.ultimate_video !== false
    ) {
      if (enrageActive && media.enrage_ultimate_video_url) return 'ENRAGE_ULTIMATE';
      if (!enrageActive && media.ultimate_video_url) return 'ULTIMATE';
    }

    // Priority 2: special patterns. Never fall back to the pre-enrage pattern video while transformed.
    if (activePatternType && SPECIAL_PATTERN_TYPES.has(activePatternType)) {
      if (enrageActive) {
        if (media.enrage_special_pattern_video_url) return 'ENRAGE_SPECIAL_PATTERN';
        if (media.enrage_video_url) return 'ENRAGE';
        return 'IDLE';
      }
      return media.special_pattern_video_url ? 'SPECIAL_PATTERN' : 'IDLE';
    }

    // Priority 3: configured boss basic attack.
    if (attackVisual) {
      if (enrageActive) {
        if (media.enrage_basic_attack_video_url) return 'ENRAGE_BASIC_ATTACK';
        if (media.enrage_video_url) return 'ENRAGE';
        return 'IDLE';
      }
      return media.basic_attack_video_url ? 'BASIC_ATTACK' : 'IDLE';
    }

    // Priority 4: persistent enrage state.
    if (enrageActive && media.enrage_video_url) return 'ENRAGE';

    // Priority 5: IDLE is the universal fallback.
    return 'IDLE';
  }, [activePatternConfig, activePatternType, attackVisual, enrageActive, enrageTransition, groggyActive, hydraRegrowActive, visual]);
}
