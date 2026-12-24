// RAID_SIM_ROOM_V1_20261224 — 시뮬레이션 룸: 모든 편린을 가진 상태로 스쿼드를 편성해 보는 연습실
// 서버에는 아무것도 저장하지 않는다(읽기만). 목표 스쿼드는 이 기기의 브라우저에만 저장된다.
import type { ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import type { RaidSquadCharacter } from '@/lib/rpc/raid_squad_rpc';
import type { RaidPassive } from '@/lib/rpc/raid_passive_rpc';
import type { ContestSlot, ContestSubmitResult } from '@/lib/rpc/scarecrow_contest_rpc'; // SCARECROW_CONTEST_V1_20261224
import { SQUAD_CELLS, SQUAD_COUNT, emptyDraft, type SquadDraft } from './raidSquadModel';

/** 시뮬레이션 룸에서 빼는 편린 (미니 엘리제아 — 너무 강해서 연습이 되지 않음) */
export const SIM_EXCLUDED_UIDS = new Set(['CHAR-094']);

/** FAIR = 모두 같은 조건(모든 편린 보유) · MINE = 내 보유 보너스·치명타율·열린 스쿼드 그대로 */
export type SimMode = 'FAIR' | 'MINE';
export type SavedSlot = { squad_no: number; slot_no: number; character_id: number };

export interface SimCharacter extends RaidSquadCharacter {
  epithet: string | null;
  crit_bonus_bp: number;
}

/** SCARECROW_CONTEST_V1_20261224 — 대회 라운드가 열려 있을 때의 고정 조건 */
export interface SimContest {
  element: RaidElement;
  hp: number;
  taps: number;
  roundNo: number;
  submit: (slots: ContestSlot[]) => Promise<ContestSubmitResult>;
}

/** RaidSquadBoard 에 넘기는 시뮬레이션 룸 설정. 이 값이 있으면 서버 저장·스쿼드 구매가 모두 꺼진다 */
export interface SquadSimulation {
  mode: SimMode;
  ownedIds: Set<number>;
  priceLabel: (characterId: number) => string;
  /** 보유 보너스를 셀 편린 명단 */
  rosterFor: (characters: RaidSquadCharacter[], draft: SquadDraft, unlocked: boolean[]) => RaidSquadCharacter[];
  /** FAIR: 모두 같은 치명타율(bp). MINE이면 null */
  critFixedBp: number | null;
  /** MINE: 아직 없는 편린을 샀을 때 늘어나는 치명타율(bp) */
  critAddFor: (draft: SquadDraft, unlocked: boolean[]) => number;
  /** 실제로 저장해 둔 내 스쿼드 */
  mySlots: SavedSlot[];
  historyKey: string;
  lockedText: string;
  /** 브라우저에 저장. 저장하지 못하면 false */
  onSave: (draft: SquadDraft) => boolean;
  renderStrip: (draft: SquadDraft, unlocked: boolean[]) => ReactNode;
  /** 대회 라운드 진행 중에만 */
  contest?: SimContest;
  /** 바깥에서 편성을 불러올 때(우리 길드 최고 편성). token 이 바뀔 때마다 한 번 적용 */
  load?: { token: number; slots: SavedSlot[] } | null;
}

export function placedIds(draft: SquadDraft, unlocked: boolean[]): number[] {
  return draft.flatMap((cells, i) => (unlocked[i] ? cells : [])).filter((id): id is number => id != null);
}

type CharacterRow = {
  id: number; character_uid: string; name: string; epithet: string | null;
  avatar_image_url: string | null; card_image_url: string | null; full_image_url: string | null; resource_url: string | null;
  raid_power: number | null; raid_crit_bonus_bp: number | null;
};
type ElementRow = {
  character_id: number; primary_element: RaidElement | null; primary_points: number | null;
  secondary_element: RaidElement | null; secondary_points: number | null;
};

export async function fetchSimCharacters(supabase: SupabaseClient): Promise<SimCharacter[]> {
  const [chars, elems] = await Promise.all([
    supabase.from('characters')
      .select('id,character_uid,name,epithet,avatar_image_url,card_image_url,full_image_url,resource_url,raid_power,raid_crit_bonus_bp')
      .eq('is_active', true),
    supabase.from('character_element_profiles')
      .select('character_id,primary_element,primary_points,secondary_element,secondary_points'),
  ]);
  if (chars.error) throw new Error(chars.error.message);
  if (elems.error) throw new Error(elems.error.message);
  const elementOf = new Map(((elems.data ?? []) as ElementRow[]).map((e) => [Number(e.character_id), e]));
  const rows = ((chars.data ?? []) as CharacterRow[]).filter((c) => !SIM_EXCLUDED_UIDS.has(c.character_uid));
  const nameCount = new Map<string, number>();
  rows.forEach((c) => nameCount.set(c.name, (nameCount.get(c.name) ?? 0) + 1));
  return rows
    .map((c) => {
      const e = elementOf.get(Number(c.id));
      return {
        character_id: Number(c.id),
        // 마르셀라·프시엘처럼 이름이 같은 편린은 수식언을 붙여 구분한다
        name: (nameCount.get(c.name) ?? 0) > 1 && c.epithet ? `${c.name}(${c.epithet})` : c.name,
        epithet: c.epithet,
        image_url: c.avatar_image_url ?? c.card_image_url ?? c.full_image_url ?? c.resource_url,
        raid_power: Number(c.raid_power) || 0,
        primary_element: e?.primary_element ?? null,
        primary_points: e?.primary_points ?? null,
        secondary_element: e?.secondary_element ?? null,
        secondary_points: e?.secondary_points ?? null,
        element_bp: 10000,
        crit_bonus_bp: Number(c.raid_crit_bonus_bp) || 0,
      };
    })
    .sort((a, b) => b.raid_power - a.raid_power || a.character_id - b.character_id);
}

// ── 목표 스쿼드: 이 기기의 브라우저에만 저장 ──
const targetKey = (userId: string) => `brand-raid-sim-target-v1:${userId}`;

export function loadTarget(userId: string, validIds: Set<number>): SavedSlot[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(targetKey(userId)) ?? 'null') as unknown;
    if (!Array.isArray(raw)) return [];
    const draft = emptyDraft();
    const used = new Set<number>();
    raw.slice(0, SQUAD_COUNT).forEach((cells, s) => {
      if (!Array.isArray(cells)) return;
      cells.slice(0, SQUAD_CELLS).forEach((id, c) => {
        if (typeof id === 'number' && validIds.has(id) && !used.has(id)) { used.add(id); draft[s][c] = id; }
      });
    });
    return draftToSlots(draft);
  } catch { return []; }
}

export function saveTarget(userId: string, draft: SquadDraft): boolean {
  try { window.localStorage.setItem(targetKey(userId), JSON.stringify(draft)); return true; } catch { return false; }
}

export function draftToSlots(draft: SquadDraft): SavedSlot[] {
  return draft.flatMap((cells, s) => cells.flatMap((id, c) => (id == null ? [] : [{ squad_no: s + 1, slot_no: c + 1, character_id: id }])));
}

// ── 허수아비로는 효과를 볼 수 없는 패시브 ──
export const PENDING_REASON = '준비 중';
const HIDDEN_BY_CODE: Record<string, string> = {
  M4: '그로기', B7: '그로기', D5: '그로기', M7: '광폭화', S5: '약점 부위',
  D3: '보호막 깨기', D4: '보스 회복 막기', G1: '방벽 지키기', G2: '방벽 지키기', G3: '방벽 지키기', G5: '방벽 지키기', G6: '반사 막기',
};
const HIDDEN_BY_EFFECT: Record<string, string> = {
  SHIELD_DAMAGE_MULT: '보호막 깨기',
  // 아래 넷은 레이드 계산(raid_passive_v1_profile)에 아직 없다. 서버에 넣으면 여기서 지울 것
  MORGANA_STRINGS: PENDING_REASON, MORGANA_ENCORE: PENDING_REASON, BARAKAS_DRAW: PENDING_REASON, BARAKAS_OATH: PENDING_REASON,
};

export function hiddenReasons(passives: RaidPassive[] | undefined): string[] {
  const out = new Set<string>();
  for (const p of passives ?? []) {
    const r = (p.effect && HIDDEN_BY_EFFECT[p.effect]) || (p.skill_code && HIDDEN_BY_CODE[p.skill_code]) || null;
    if (r) out.add(r);
  }
  return [...out];
}
