// RAID_SCENE_CINEMATICS_V1_20261205
// 레이드 상태가 "바뀌는 순간"을 찾아 시네마틱 연출 트리거로 알려 준다.
// 화면을 처음 열었을 때(이미 진행 중인 상태)는 아무것도 재생하지 않는다.
import { useEffect, useRef } from 'react';

import type { RaidSceneTrigger } from './raidSceneCinematics';

export interface RaidSceneSnapshotInput {
  status: string | null;
  phaseNo: number | null;
  patternRunId: number | null;
  patternType: string | null;
  inscriptionId: number | null;
  inscriptionPhase: string | null;
  inscriptionOutcome: string | null;
  clashSessionId: number | null;
  corruptionCount: number;
  groggyActive: boolean;
  enrageActive: boolean;
  // RAID_SPECIAL_PATTERNS_20261211: 방금 끝난 스페셜 보스 전용 패턴 결과 · 마지막 경고 시각 도달
  specialResultKey?: string | null;
  specialResultKind?: string | null;
  specialResultStatus?: string | null;
  timeWarning?: boolean;
}

type Snapshot = RaidSceneSnapshotInput;

export function detectRaidSceneTriggers(prev: Snapshot, next: Snapshot): RaidSceneTrigger[] {
  const out: RaidSceneTrigger[] = [];
  const phase = next.phaseNo;
  const push = (event: RaidSceneTrigger['event'], patternType: string | null = null) => {
    out.push({ event, phase_no: phase, pattern_type: patternType });
  };

  const wasRunning = prev.status === 'ACTIVE' || prev.status === 'PAUSED';
  if ((prev.status === 'LOBBY_OPEN' || prev.status === 'DRAFT') && next.status === 'ACTIVE') push('BATTLE_START');
  if (wasRunning && next.status === 'COMPLETED') push('BATTLE_END_SUCCESS');
  if (wasRunning && next.status === 'FAILED') push('BATTLE_END_FAILURE');

  if (next.status !== 'ACTIVE') return out;

  if (prev.phaseNo !== null && next.phaseNo !== null && next.phaseNo > prev.phaseNo) push('PHASE_ENTER');
  if (next.patternRunId !== null && next.patternRunId !== prev.patternRunId) push('PATTERN_START', next.patternType);

  if (next.inscriptionId !== null && next.inscriptionId !== prev.inscriptionId && next.inscriptionPhase !== 'CANCELLED') {
    push('INSCRIPTION_START');
  }
  const sameInscription = next.inscriptionId !== null && next.inscriptionId === prev.inscriptionId;
  const newOutcome = next.inscriptionOutcome && (!sameInscription || !prev.inscriptionOutcome);
  if (next.inscriptionId !== null && newOutcome) {
    if (next.inscriptionOutcome === 'SUCCESS') push('INSCRIPTION_SUCCESS');
    if (next.inscriptionOutcome === 'FAILED') push('INSCRIPTION_FAIL');
  }

  if (next.clashSessionId !== null && next.clashSessionId !== prev.clashSessionId) push('CLASH_START');
  if (next.corruptionCount > prev.corruptionCount) push('CORRUPTION_START');
  if (next.groggyActive && !prev.groggyActive) push('GROGGY_START');
  if (next.enrageActive && !prev.enrageActive) push('ENRAGE_START');
  if (next.specialResultKey && next.specialResultKey !== prev.specialResultKey) {
    if (next.specialResultStatus === 'SUCCESS') push('PATTERN_SUCCESS', next.specialResultKind ?? null);
    if (next.specialResultStatus === 'FAILED') push('PATTERN_FAIL', next.specialResultKind ?? null);
  }
  if (next.timeWarning && !prev.timeWarning) push('TIME_WARNING');
  return out;
}

export function useRaidSceneTriggers(
  input: RaidSceneSnapshotInput | null,
  onTrigger: (trigger: RaidSceneTrigger) => void,
) {
  const previous = useRef<Snapshot | null>(null);
  const callback = useRef(onTrigger);
  callback.current = onTrigger;

  const key = input ? JSON.stringify(input) : '';
  useEffect(() => {
    if (!input) return;
    const prev = previous.current;
    previous.current = input;
    if (!prev) return;
    for (const trigger of detectRaidSceneTriggers(prev, input)) callback.current(trigger);
    // input은 key로 비교한다 (매 폴링마다 새 객체가 와도 값이 같으면 다시 계산하지 않음).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
