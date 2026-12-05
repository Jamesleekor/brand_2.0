// RAID_SCENE_CINEMATICS_V1_20261205
// 중계 화면용: 레이드 상태 변화를 보고 맞는 시네마틱 연출을 골라 차례대로 재생한다.
// - 전투 종료 연출은 재생 중인 다른 연출을 끊고 바로 시작한다.
// - 영상 연출이 나오는 동안 들어온 "음성·자막만 있는 연출"은 겹치지 않게 건너뛴다.
// - 대기열에서 10초 넘게 기다린 연출은 버린다. (전투 시작·페이즈 진입·전투 종료는 예외)
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  RAID_SCENE_INTERRUPT_EVENTS,
  RAID_SCENE_STORY_EVENTS,
  findRaidSceneCue,
  isRaidSceneFullscreen,
  type RaidSceneCinematicsConfig,
  type RaidSceneCue,
  type RaidSceneEvent,
  type RaidSceneTrigger,
} from './raidSceneCinematics';
import { RaidScenePlayer } from './RaidScenePlayer';
import { useRaidSceneTriggers, type RaidSceneSnapshotInput } from './useRaidSceneTriggers';

const QUEUE_STALE_MS = 10_000;
const QUEUE_MAX = 4;

type Playing = { key: number; cue: RaidSceneCue; fullscreen: boolean };
type Queued = { cue: RaidSceneCue; event: RaidSceneEvent; at: number };

export function RaidSceneCinematicLayer({
  config,
  snapshot,
  voiceVolume,
  onPlayingChange,
}: {
  config: RaidSceneCinematicsConfig;
  snapshot: RaidSceneSnapshotInput | null;
  voiceVolume: number;
  onPlayingChange?: (state: { playing: boolean; fullscreen: boolean }) => void;
}) {
  const [playing, setPlaying] = useState<Playing | null>(null);
  const queue = useRef<Queued[]>([]);
  const keySeq = useRef(0);
  const playingRef = useRef<Playing | null>(null);
  playingRef.current = playing;
  const configRef = useRef(config);
  configRef.current = config;

  const start = useCallback((cue: RaidSceneCue) => {
    keySeq.current += 1;
    setPlaying({ key: keySeq.current, cue, fullscreen: isRaidSceneFullscreen(cue) });
  }, []);

  const onTrigger = useCallback((trigger: RaidSceneTrigger) => {
    const cue = findRaidSceneCue(configRef.current, trigger);
    if (!cue) return;
    const current = playingRef.current;
    if (!current) {
      start(cue);
      return;
    }
    if (RAID_SCENE_INTERRUPT_EVENTS.has(trigger.event)) {
      queue.current = [];
      start(cue);
      return;
    }
    if (current.fullscreen && !isRaidSceneFullscreen(cue)) return;
    queue.current = [...queue.current, { cue, event: trigger.event, at: Date.now() }].slice(-QUEUE_MAX);
  }, [start]);

  useRaidSceneTriggers(config.cues.length > 0 ? snapshot : null, onTrigger);

  const handleDone = useCallback(() => {
    const now = Date.now();
    while (queue.current.length > 0) {
      const next = queue.current.shift()!;
      if (now - next.at <= QUEUE_STALE_MS || RAID_SCENE_STORY_EVENTS.has(next.event)) {
        start(next.cue);
        return;
      }
    }
    setPlaying(null);
  }, [start]);

  const playingNow = playing !== null;
  const fullscreenNow = playing?.fullscreen === true;
  useEffect(() => {
    onPlayingChange?.({ playing: playingNow, fullscreen: fullscreenNow });
  }, [fullscreenNow, onPlayingChange, playingNow]);

  if (!playing) return null;
  return <RaidScenePlayer key={playing.key} cue={playing.cue} voiceVolume={voiceVolume} onDone={handleDone} />;
}
