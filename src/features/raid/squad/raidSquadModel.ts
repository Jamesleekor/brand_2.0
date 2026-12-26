// RAID_SQUAD_V1_20261211 — 스쿼드 편성 미리보기(서버 raid_squad_v1_compute 와 같은 규칙)
// RAID_SQUAD_GRID_3X3_20261212 — 3×3 배치판: 9칸 중 최대 5칸. 칸 번호 1~9(앞줄 1·2·3 / 가운데 4·5·6 / 뒷줄 7·8·9)
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import type { RaidSquadCharacter, RaidSquadRules } from '@/lib/rpc/raid_squad_rpc';

/** 한 스쿼드에 출전하는 최대 편린 수 */
export const SQUAD_SIZE = 5;
export const SQUAD_COUNT = 3;
/** 배치판 칸 수 (3×3) */
export const SQUAD_CELLS = 9;
/** 빈 칸 자동 채우기 순서(칸 번호): 가운데 → 가운데줄 좌우 → 위아래 → 모서리 */
export const SQUAD_FILL_ORDER = [5, 4, 6, 2, 8, 1, 3, 7, 9];
export const SQUAD_ROW_LABELS = ['앞줄', '가운데줄', '뒷줄'];

/** 칸 번호(1~9) → '앞줄 1번 칸' 같은 이름 */
export function cellLabel(cellNo: number): string {
  return `${cellNo}번 칸`;
}

export const SQUAD_ELEMENT_LABELS: Record<RaidElement, string> = {
  EARTH: '지', WATER: '수', FIRE: '화', WIND: '풍', LIGHT: '성', DARK: '암',
};
export const SQUAD_ELEMENT_EMOJI: Record<RaidElement, string> = {
  EARTH: '🪨', WATER: '💧', FIRE: '🔥', WIND: '💫', LIGHT: '✦', DARK: '☾',
};

export type SquadDraft = (number | null)[][];

export function emptyDraft(): SquadDraft {
  return Array.from({ length: SQUAD_COUNT }, () => Array.from({ length: SQUAD_CELLS }, () => null));
}

export function countPlaced(cells: (number | null)[]): number {
  return cells.filter((id) => id != null).length;
}

export function draftFromSaved(saved: { squad_no: number; slot_no: number; character_id: number }[]): SquadDraft {
  const draft = emptyDraft();
  for (const row of saved) {
    if (row.squad_no >= 1 && row.squad_no <= SQUAD_COUNT && row.slot_no >= 1 && row.slot_no <= SQUAD_CELLS) {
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

/** 서버와 같은 순서: 1) 저장한 칸(스쿼드당 최대 5명) 2) (rules.auto_fill 이 true일 때만) 5명이 될 때까지 빈 칸을 가운데부터, 남은 편린 중 공명력(속성 무시) 높은 순 */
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
        if (members.length >= SQUAD_SIZE) return;
        if (id == null || used.has(id)) return;
        const character = byId.get(id);
        if (!character) return;
        used.add(id);
        members.push({ slot: slotIndex + 1, character, autoFilled: false });
      });
    }
    return { squadNo: index + 1, unlocked: unlocked[index], members, power: 0 };
  });
  // SQUAD_NO_AUTOFILL_20261222 — 서버와 같이, 빈 칸 자동 채우기는 rules.auto_fill 이 true일 때만
  const autoFill = rules.auto_fill === true;
  for (const squad of squads) {
    if (!squad.unlocked) continue;
    for (const slot of autoFill ? SQUAD_FILL_ORDER : []) {
      if (squad.members.length >= SQUAD_SIZE) break;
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
  const benchBonus = Math.min(Number(rules.bench_bonus_cap ?? 0.6), Number(rules.bench_bonus_per ?? 0.015) * benchCount);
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

// ── 연습 편성(로비 밖)용: 고른 보스 속성으로 상성 배율을 브라우저에서 계산 ──
// 서버 raid_element_v1_math + raid_squad_v1_char_bp 와 같은 규칙
const CORE: RaidElement[] = ['EARTH', 'WATER', 'FIRE', 'WIND'];
const ALL: RaidElement[] = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];

function relation(element: RaidElement | null | undefined, boss: RaidElement): number {
  if (!element) return 0;
  const i = CORE.indexOf(element);
  const b = CORE.indexOf(boss);
  if (i >= 0 && b >= 0) {
    const a = i + 1;
    const c = b + 1;
    if ((a % 4) + 1 === c) return 1;
    if ((c % 4) + 1 === a) return -1;
    return 0;
  }
  if ((element === 'LIGHT' || element === 'DARK') && (boss === 'LIGHT' || boss === 'DARK') && element !== boss) return 1;
  return 0;
}

/** RAID_PASSIVE_V2_20261226 — 내 스쿼드에 백모롱(record)·지오(paint)가 있을 때 상성 배율에 더하는 값. 서버 raid_squad_v1_char_bp_mod 와 같은 규칙 */
export interface ElementMods { record: number; paint: number }
const NO_MODS: ElementMods = { record: 0, paint: 0 };

export function elementModsOf(placed: Iterable<number>, passivesOf: (id: number) => { effect?: string | null; value?: number | null }[] | undefined): ElementMods {
  const mods = { ...NO_MODS };
  for (const id of placed) for (const p of passivesOf(id) ?? []) {
    if (p.effect === 'WEAK_RECORD') mods.record = Math.max(mods.record, Number(p.value) || 0);
    if (p.effect === 'FIRE_PAINT') mods.paint = Math.max(mods.paint, Number(p.value) || 0);
  }
  return mods;
}

/** 배치한 편린에 백모롱·지오가 있으면 상성 배율을 다시 계산한 명단을 돌려준다(없으면 그대로) */
export function withElementMods(characters: RaidSquadCharacter[], boss: RaidElement | null, rules: RaidSquadRules, mods: ElementMods): RaidSquadCharacter[] {
  if (!boss || (mods.record <= 0 && mods.paint <= 0)) return characters;
  return characters.map((c) => {
    const bp = squadElementBp(c, boss, rules, mods);
    return bp > (Number(c.element_bp) || 10000) ? { ...c, element_bp: bp } : c;
  });
}

export function squadElementBp(character: RaidSquadCharacter, boss: RaidElement | null, rules: RaidSquadRules, mods: ElementMods = NO_MODS): number {
  if (!boss) return 10000;
  const pe = character.primary_element as RaidElement | null;
  const se = (character.secondary_element || null) as RaidElement | null;
  const pp = Number(character.primary_points) || 0;
  const sp = Number(character.secondary_points) || 0;
  const budget = pp + sp;
  if (!pe || !ALL.includes(pe) || ![8, 9, 10].includes(budget) || pp < 1 || pp < sp || (se == null) !== (sp === 0) || (se && (!ALL.includes(se) || se === pe))) {
    return 10000;
  }
  const grade = budget === 8 ? 0 : budget === 9 ? 200 : 500;
  const matchup = (target: RaidElement): number => {
    const rp = relation(pe, target);
    const rs = relation(se, target);
    let match = 0;
    if (!se) {
      match = rp * 1000;
    } else {
      const focus = Math.round((50 * (pp - sp)) / budget);
      const pCore = CORE.includes(pe);
      const sCore = CORE.includes(se);
      let type: 'CROSS' | 'ADJACENT' | 'POLAR_DUAL' | 'POLAR_MIXED';
      if (pCore && sCore) type = Math.abs(CORE.indexOf(pe) - CORE.indexOf(se)) === 2 ? 'CROSS' : 'ADJACENT';
      else if (!pCore && !sCore) type = 'POLAR_DUAL';
      else type = 'POLAR_MIXED';
      const base = type === 'CROSS' || type === 'POLAR_DUAL' ? 400 : 600;
      if (rp === 1) match = base + focus;
      else if (rs === 1) match = base - focus;
      else if (type === 'CROSS' || type === 'POLAR_DUAL') match = 0;
      else if (rp === -1) match = -base - focus;
      else if (rs === -1) match = -base + focus;
    }
    return match;
  };
  const match = matchup(boss);
  const adv = Number(rules.adv_scale ?? 3);
  const disadv = Number(rules.disadv_scale ?? 1.5);
  let bp = 10000 + grade + (match > 0 ? match * adv * (1 + mods.record) : match * disadv);
  if (mods.paint > 0 && pe === 'FIRE') bp = Math.max(bp, 10000 + grade + Math.max(0, matchup('WIND')) * adv * mods.paint); // 지오 덧칠
  return Math.max(0, Math.round(bp));
}

export function withPracticeElement(characters: RaidSquadCharacter[], boss: RaidElement | null, rules: RaidSquadRules): RaidSquadCharacter[] {
  return characters.map((c) => ({ ...c, element_bp: squadElementBp(c, boss, rules) }));
}
