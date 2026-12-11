// RAID_SQUAD_V1_20261211 — 스쿼드 편성 미리보기(서버 raid_squad_v1_compute 와 같은 규칙)
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import type { RaidSquadCharacter, RaidSquadRules } from '@/lib/rpc/raid_squad_rpc';

export const SQUAD_SIZE = 5;
export const SQUAD_COUNT = 3;

export const SQUAD_ELEMENT_LABELS: Record<RaidElement, string> = {
  EARTH: '지', WATER: '수', FIRE: '화', WIND: '풍', LIGHT: '성', DARK: '암',
};
export const SQUAD_ELEMENT_EMOJI: Record<RaidElement, string> = {
  EARTH: '🪨', WATER: '💧', FIRE: '🔥', WIND: '💫', LIGHT: '✦', DARK: '☾',
};

export type SquadDraft = (number | null)[][];

export function emptyDraft(): SquadDraft {
  return Array.from({ length: SQUAD_COUNT }, () => Array.from({ length: SQUAD_SIZE }, () => null));
}

export function draftFromSaved(saved: { squad_no: number; slot_no: number; character_id: number }[]): SquadDraft {
  const draft = emptyDraft();
  for (const row of saved) {
    if (row.squad_no >= 1 && row.squad_no <= SQUAD_COUNT && row.slot_no >= 1 && row.slot_no <= SQUAD_SIZE) {
      draft[row.squad_no - 1][row.slot_no - 1] = row.character_id;
    }
  }
  return draft;
}

export function effectivePower(character: RaidSquadCharacter): number {
  return (Number(character.raid_power) || 0) * (Number(character.element_bp) || 10000) / 10000;
}

export interface PreviewMember {
  slot: number;
  character: RaidSquadCharacter;
  autoFilled: boolean;
}

export interface SquadPreview {
  squads: { squadNo: number; unlocked: boolean; members: PreviewMember[]; power: number }[];
  squadPower: number;
  benchCount: number;
  benchBonus: number;
  finalPower: number;
  totalRaidPower: number;
  /** 탭 1회 기본 대미지(무작위·치명타·부위 배율 전) */
  tapBase: number;
  /** 예전 방식(전체 공명력 × 0.02) 탭 1회 기본 대미지 */
  oldTapBase: number;
}

/** 서버와 같은 순서: 1) 저장한 편성 배치 2) 빈 칸은 남은 편린 중 공명력(속성 무시) 높은 순 */
export function computeSquadPreview(
  characters: RaidSquadCharacter[],
  draft: SquadDraft,
  unlocked: boolean[],
  rules: RaidSquadRules,
): SquadPreview {
  const byId = new Map(characters.map((c) => [c.character_id, c]));
  const byPower = [...characters].sort((a, b) => Number(b.raid_power) - Number(a.raid_power) || a.character_id - b.character_id);
  const used = new Set<number>();
  const squads = draft.map((slots, index) => {
    const members: PreviewMember[] = [];
    if (unlocked[index]) {
      slots.forEach((id, slotIndex) => {
        if (id == null || used.has(id)) return;
        const character = byId.get(id);
        if (!character) return;
        used.add(id);
        members.push({ slot: slotIndex + 1, character, autoFilled: false });
      });
    }
    return { squadNo: index + 1, unlocked: unlocked[index], members, power: 0 };
  });
  for (const squad of squads) {
    if (!squad.unlocked) continue;
    for (let slot = 1; slot <= SQUAD_SIZE; slot += 1) {
      if (squad.members.some((m) => m.slot === slot)) continue;
      const next = byPower.find((c) => !used.has(c.character_id));
      if (!next) break;
      used.add(next.character_id);
      squad.members.push({ slot, character: next, autoFilled: true });
    }
    squad.members.sort((a, b) => a.slot - b.slot);
    squad.power = squad.members.reduce((sum, m) => sum + effectivePower(m.character), 0);
  }
  const squadPower = squads.reduce((sum, s) => sum + s.power, 0);
  const benchCount = Math.max(0, characters.length - used.size);
  const benchBonus = Math.min(Number(rules.bench_bonus_cap ?? 0.3), Number(rules.bench_bonus_per ?? 0.01) * benchCount);
  const finalPower = squadPower * (1 + benchBonus);
  const totalRaidPower = characters.reduce((sum, c) => sum + (Number(c.raid_power) || 0), 0);
  const coefScale = Number(rules.coef_scale ?? 2);
  return {
    squads,
    squadPower,
    benchCount,
    benchBonus,
    finalPower,
    totalRaidPower,
    tapBase: finalPower * 0.02 * coefScale,
    oldTapBase: totalRaidPower * 0.02,
  };
}

export function formatPower(value: number): string {
  return Math.round(value).toLocaleString('ko-KR');
}

export function multiplierLabel(bp: number): string {
  return `×${((Number(bp) || 10000) / 10000).toFixed(2)}`;
}

export function multiplierTone(bp: number): string {
  if (bp >= 11000) return 'text-emerald-300';
  if (bp <= 9500) return 'text-rose-300';
  return 'text-slate-200';
}
