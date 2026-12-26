// RAID_PASSIVE_V1_20261213 — 편린 패시브 보기(역할 배지 · 범위 그림 · 설명)
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { raidPassiveRpc, type ClassPassiveBoard, type RaidPassive, type RaidPassiveCatalog, type RaidPassiveRange, type RaidPassiveRole } from '@/lib/rpc/raid_passive_rpc';
import { useState } from 'react';

export const PASSIVE_ROLE_META: Record<RaidPassiveRole, { icon: string; label: string; chip: string }> = {
  MAIN_DEALER: { icon: '⚔️', label: '메인 딜러', chip: 'border-rose-300/50 bg-rose-500/20 text-rose-50' },
  SUB_DEALER: { icon: '🗡️', label: '서브 딜러', chip: 'border-orange-300/50 bg-orange-500/20 text-orange-50' },
  BUFFER: { icon: '🎵', label: '버퍼', chip: 'border-emerald-300/50 bg-emerald-500/20 text-emerald-50' },
  DEBUFFER: { icon: '🌀', label: '디버퍼', chip: 'border-violet-300/50 bg-violet-500/20 text-violet-50' },
  GUARDIAN: { icon: '🛡️', label: '수호', chip: 'border-sky-300/50 bg-sky-500/20 text-sky-50' },
  UNIQUE: { icon: '👑', label: '고유', chip: 'border-amber-300/60 bg-amber-500/20 text-amber-50' },
};

export function useRaidPassiveCatalog() {
  return useQuery<RaidPassiveCatalog | null>({
    queryKey: ['raid-passive-catalog'],
    queryFn: async () => {
      const result = await raidPassiveRpc.catalog(supabase);
      if (result.success === false) return null;
      return result.data;
    },
    staleTime: 5 * 60_000,
  });
}

/** 편린의 대표 역할(첫 번째 패시브 기준) */
export function primaryRole(passives: RaidPassive[] | undefined): RaidPassiveRole | null {
  if (!passives || passives.length === 0) return null;
  return passives[0].role;
}

export function hasClassWide(passives: RaidPassive[] | undefined) {
  return Boolean(passives?.some((p) => p.class_wide));
}

/** 작은 역할 배지(편린 카드·배치판 칸용) */
export function PassiveRoleBadge({ passives, className = '' }: { passives: RaidPassive[] | undefined; className?: string }) {
  const role = primaryRole(passives);
  if (!role) return null;
  const meta = PASSIVE_ROLE_META[role];
  return (
    <span className={`inline-flex items-center gap-0.5 rounded border px-1 text-[9px] font-black leading-[14px] ${meta.chip} ${className}`} title={meta.label}>
      {meta.icon}{hasClassWide(passives) ? '🌐' : ''}
    </span>
  );
}

// ── RAID_PASSIVE_V1_OVERLAP_20261214: 공격 타입(👊 물리 · 🪄 마법) ──
export function attackTypeOf(passives: RaidPassive[] | undefined): 'PHYSICAL' | 'MAGIC' | null {
  const raw = passives?.find((p) => p.attack_type)?.attack_type ?? null;
  if (raw === '물리' || raw === 'PHYSICAL') return 'PHYSICAL';
  if (raw === '마법' || raw === 'MAGIC') return 'MAGIC';
  return null;
}

export const ATTACK_TYPE_META = {
  PHYSICAL: { icon: '👊', label: '물리 대미지' },
  MAGIC: { icon: '🪄', label: '마법 대미지' },
} as const;

export function AttackTypeBadge({ passives, className = '' }: { passives: RaidPassive[] | undefined; className?: string }) {
  const type = attackTypeOf(passives);
  if (!type) return null;
  const meta = ATTACK_TYPE_META[type];
  return <span className={`flex-none text-[11px] leading-none ${className}`} title={meta.label} aria-label={meta.label}>{meta.icon}</span>;
}

// ── RAID_PASSIVE_V1_OVERLAP_20261214: 몰아넣기 막기 — 같은 패시브는 가장 센 것 1개만 ──
// 서버(raid_passive_v1_profile)와 같은 순서로 고른다:
// 칸 조건을 채운 것 → 수치가 높은 것 → 공명력이 높은 것 → 앞 스쿼드 → 작은 칸 번호
const DEFAULT_OVERLAP_RULES = {
  student: ['S1', 'S2', 'S3', 'S5', 'S6', 'B7', 'M3', 'M4', 'M5', 'M7', 'G4'],
  squad: ['M1', 'M2', 'M6', 'S4', 'B2', 'B6'],
};

export interface PassiveOverlap {
  squadNo: number;
  slot: number;
  characterId: number;
  code: string;
  passiveName: string;
  scope: 'STUDENT' | 'SQUAD';
  winner: { name: string; squadNo: number; slot: number };
}

export interface OverlapSquadInput {
  squadNo: number;
  members: { slot: number; character: { character_id: number; name: string }; power: number }[];
}

export function computePassiveOverlaps(
  squads: OverlapSquadInput[],
  passivesOf: (id: number) => RaidPassive[] | undefined,
  rules?: { student: string[]; squad: string[] } | null,
): PassiveOverlap[] {
  const studentCodes = new Set(rules?.student ?? DEFAULT_OVERLAP_RULES.student);
  const squadCodes = new Set(rules?.squad ?? DEFAULT_OVERLAP_RULES.squad);
  type Entry = { key: string; scope: 'STUDENT' | 'SQUAD'; cond: boolean; value: number; power: number; squadNo: number; slot: number; characterId: number; name: string; code: string; passiveName: string };
  const groups = new Map<string, Entry[]>();
  for (const squad of squads) {
    const occupied = new Set(squad.members.map((m) => m.slot));
    for (const m of squad.members) {
      const r = Math.floor((m.slot - 1) / 3);
      const c = (m.slot - 1) % 3;
      for (const p of passivesOf(m.character.character_id) ?? []) {
        const code = p.skill_code;
        if (!code) continue;
        const scope = studentCodes.has(code) ? 'STUDENT' : squadCodes.has(code) ? 'SQUAD' : null;
        if (!scope) continue;
        let cond = true;
        if (code === 'M6') cond = m.slot === 5;
        else if (code === 'S4') cond = r === 0;
        else if (code === 'M2') {
          cond = false;
          for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) {
            if (dr === 0 && dc === 0) continue;
            const rr = r + dr; const cc = c + dc;
            if (rr < 0 || rr > 2 || cc < 0 || cc > 2) continue;
            if (!occupied.has(rr * 3 + cc + 1)) cond = true;
          }
        }
        const key = scope === 'STUDENT' ? `U#${code}` : `Q#${code}#${squad.squadNo}`;
        const list = groups.get(key) ?? [];
        list.push({ key, scope, cond, value: Number(p.value ?? 0), power: m.power, squadNo: squad.squadNo, slot: m.slot, characterId: m.character.character_id, name: m.character.name, code, passiveName: p.display_name });
        groups.set(key, list);
      }
    }
  }
  const out: PassiveOverlap[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => Number(b.cond) - Number(a.cond) || b.value - a.value || b.power - a.power || a.squadNo - b.squadNo || a.slot - b.slot);
    const win = list[0];
    for (const e of list.slice(1)) {
      out.push({ squadNo: e.squadNo, slot: e.slot, characterId: e.characterId, code: e.code, passiveName: e.passiveName, scope: e.scope, winner: { name: win.name, squadNo: win.squadNo, slot: win.slot } });
    }
  }
  return out;
}

// ── RAID_CLASS_PASSIVE_BOARD_20261214: 우리 반 별자리 ──
// 반 전체(🌐) 효과는 전투가 시작될 때 반에서 가장 센 것 1개만 켜진다.
// 친구들의 '지금 저장된 편성'과 내 편성(저장 전 화면 그대로)을 비교해 ✨/🌑로 알려 준다.
const CLASS_CODES = new Set(['D1', 'D2', 'D3', 'D4', 'D5', 'G1', 'G2', 'G3', 'G5', 'G6']);

export function classKeyOf(p: RaidPassive): string | null {
  // RAID_PASSIVE_V2_20261226 — 균열 표식·낙인·약점 폭로는 이제 나의 스쿼드에만 적용된다(반 전체 아님)
  if (!p.class_wide && (p.skill_code === 'D1' || p.skill_code === 'D2' || p.skill_code === 'D5')) return null;
  if (p.skill_code === 'D2') return p.element ? `D2:${p.element}` : null;
  if (p.effect === 'LUCIFERA_WINGS') return 'WINGS';
  if (p.effect === 'ELYSIA_CHARM') return 'CHARM';
  if (p.effect === 'MORGANA_ENCORE') return 'ENCORE'; // RAID_MORGANA_BARAKAS_20261225
  if (p.effect === 'BARAKAS_VERDICT') return 'VERDICT';
  if (p.skill_code && CLASS_CODES.has(p.skill_code)) return p.skill_code;
  return null;
}

function classValueOf(p: RaidPassive): number {
  if (p.effect === 'LUCIFERA_WINGS') return 0.05;
  if (p.effect === 'ELYSIA_CHARM') return 0.2;
  if (p.effect === 'MORGANA_ENCORE') return 0.25; // RAID_MORGANA_BARAKAS_20261225 — 앙코르: 보스가 받는 피해 +25%
  if (p.effect === 'BARAKAS_VERDICT') return 0.1; // 종언의 선고: 반 전체 +10%
  return Number(p.value ?? 0);
}

export function formatClassPct(v: number | null | undefined) {
  const pct = Number(v ?? 0) * 100;
  if (pct > 0 && pct < 1) return `${pct.toFixed(2).replace(/0$/, '')}%`;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export function useClassPassiveBoard(enabled = true) {
  return useQuery<ClassPassiveBoard | null>({
    queryKey: ['raid-class-passive-board'],
    enabled,
    queryFn: async () => {
      const result = await raidPassiveRpc.classBoard(supabase);
      if (result.success === false) return null;
      return result.data;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export type ClassStandingStatus = 'BEST' | 'TIE' | 'WEAKER' | 'MINE_DUP' | 'EMPTY';
export interface ClassStanding {
  key: string;
  label: string;
  status: ClassStandingStatus;
  value: number;
  characterId: number;
  squadNo: number | null;
  slot: number | null;
  rival: { name: string; characterName: string; value: number } | null;
}

/** 배치한 편린들의 반 전체 효과가 반에서 몇 등인지 (친구들 + 내 다른 편린과 비교) */
export function computeClassStandings(
  squads: OverlapSquadInput[],
  passivesOf: (id: number) => RaidPassive[] | undefined,
  board: ClassPassiveBoard | null | undefined,
): ClassStanding[] {
  if (!board) return [];
  type Mine = { key: string; value: number; characterId: number; name: string; squadNo: number; slot: number };
  const mine = new Map<string, Mine[]>();
  for (const sq of squads) {
    for (const m of sq.members) {
      for (const p of passivesOf(m.character.character_id) ?? []) {
        const key = classKeyOf(p);
        if (!key) continue;
        const list = mine.get(key) ?? [];
        list.push({ key, value: classValueOf(p), characterId: m.character.character_id, name: m.character.name, squadNo: sq.squadNo, slot: m.slot });
        mine.set(key, list);
      }
    }
  }
  const out: ClassStanding[] = [];
  for (const [key, list] of mine) {
    list.sort((a, b) => b.value - a.value || a.squadNo - b.squadNo || a.slot - b.slot);
    const eff = board.effects.find((e) => e.key === key);
    const top = eff?.holders[0] ?? null;
    const othersBest = top ? Number(top.value) : 0;
    const label = eff?.label ?? key;
    list.forEach((e, i) => {
      let status: ClassStandingStatus;
      let rival: ClassStanding['rival'] = null;
      if (i > 0 && list[0].value >= othersBest) {
        status = 'MINE_DUP';
        rival = { name: '나', characterName: list[0].name, value: list[0].value };
      } else if (!top) {
        status = 'EMPTY';
      } else if (e.value > othersBest + 1e-9) {
        status = 'BEST';
        rival = { name: top.name, characterName: top.character_name, value: othersBest };
      } else if (Math.abs(e.value - othersBest) <= 1e-9) {
        status = 'TIE';
        rival = { name: top.name, characterName: top.character_name, value: othersBest };
      } else {
        status = 'WEAKER';
        rival = { name: top.name, characterName: top.character_name, value: othersBest };
      }
      out.push({ key, label, status, value: e.value, characterId: e.characterId, squadNo: e.squadNo, slot: e.slot, rival });
    });
  }
  return out;
}

/** 아직 배치하지 않은 편린을 넣으면 어떻게 될지 (친구들과만 비교) */
export function prospectiveStanding(passives: RaidPassive[] | undefined, board: ClassPassiveBoard | null | undefined): ClassStandingStatus | null {
  if (!board || !passives) return null;
  let best: ClassStandingStatus | null = null;
  const rank: Record<ClassStandingStatus, number> = { EMPTY: 4, BEST: 3, TIE: 2, WEAKER: 1, MINE_DUP: 0 };
  for (const p of passives) {
    const key = classKeyOf(p);
    if (!key) continue;
    const top = board.effects.find((e) => e.key === key)?.holders[0];
    const v = classValueOf(p);
    const st: ClassStandingStatus = !top ? 'EMPTY' : v > Number(top.value) + 1e-9 ? 'BEST' : Math.abs(v - Number(top.value)) <= 1e-9 ? 'TIE' : 'WEAKER';
    if (!best || rank[st] > rank[best]) best = st;
  }
  return best;
}

export const CLASS_STANDING_META: Record<ClassStandingStatus, { icon: string; short: string; chip: string }> = {
  EMPTY: { icon: '✨', short: '반에 하나뿐', chip: 'bg-emerald-400/95 text-emerald-950' },
  BEST: { icon: '✨', short: '반에서 가장 셈', chip: 'bg-emerald-400/95 text-emerald-950' },
  TIE: { icon: '✨', short: '공동 1위', chip: 'bg-sky-300/95 text-sky-950' },
  WEAKER: { icon: '🌑', short: '더 센 친구 있음', chip: 'bg-slate-300/90 text-slate-900' },
  MINE_DUP: { icon: '🌑', short: '내 편린끼리 겹침', chip: 'bg-slate-300/90 text-slate-900' },
};

function standingSentence(st: ClassStanding) {
  const r = st.rival;
  switch (st.status) {
    case 'EMPTY':
      return '✨ 반에서 이 효과를 가진 친구가 아직 없어요. 지금 기준으로 전투에서 반 전체에 켜져요!';
    case 'BEST':
      return `✨ 반에서 가장 세요(${formatClassPct(st.value)}). 지금 기준으로 전투에서 반 전체에 켜져요. 다음으로 센 친구: ${r?.name}의 ${r?.characterName} ${formatClassPct(r?.value)}`;
    case 'TIE':
      return `✨ 공동 1위예요. ${r?.name}의 ${r?.characterName}와 세기가 같아서 둘 중 하나만 켜져요(효과는 같아요). 다른 효과를 맡으면 반에 더 도움이 될 수도 있어요.`;
    case 'WEAKER':
      return `🌑 반에 더 센 효과가 있어요 — ${r?.name}의 ${r?.characterName} ${formatClassPct(r?.value)}. 지금 기준으로 이 효과는 전투에서 꺼져요.`;
    case 'MINE_DUP':
      return `🌑 내 다른 편린 ${r?.characterName}의 같은 효과(${formatClassPct(r?.value)})가 더 세서 이 효과는 꺼져요.`;
  }
}

/** 🌌 우리 반 별자리 패널 */
export function ClassPassiveBoardPanel({
  board,
  standings,
  loading = false,
  collapsible = false,
}: {
  board: ClassPassiveBoard | null | undefined;
  standings: ClassStanding[];
  loading?: boolean;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  const effects = [...(board?.effects ?? [])].sort((a, b) => Number(b.holders.length > 0) - Number(a.holders.length > 0) || a.label.localeCompare(b.label, 'ko'));
  const mineBest = (key: string) => standings.filter((s) => s.key === key).sort((a, b) => b.value - a.value)[0];
  const emptyCount = effects.filter((e) => e.holders.length === 0).length;
  return (
    <div className="rounded-lg border border-indigo-300/30 bg-indigo-500/[0.06] p-2.5 text-[11px] text-indigo-50">
      <button type="button" onClick={() => collapsible && setOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left">
        <span className="font-black">🌌 우리 반 별자리 · 반 전체 효과{emptyCount > 0 ? ` (빈 자리 ${emptyCount})` : ''}</span>
        {collapsible && <span className="text-indigo-200/80">{open ? '접기 ▲' : '펼치기 ▼'}</span>}
      </button>
      {open && (
        <>
          <div className="mt-0.5 text-[10px] text-indigo-200/80">친구들이 지금 저장한 편성 기준이에요. 전투가 시작될 때 효과마다 반에서 가장 센 1개만 켜져요.</div>
          {loading && !board ? <div className="mt-2 text-indigo-200/70">불러오는 중…</div> : null}
          {board && (
            <div className="mt-2 max-h-[240px] space-y-1 overflow-y-auto pr-1">
              {effects.map((e) => {
                const meta = PASSIVE_ROLE_META[e.role] ?? PASSIVE_ROLE_META.UNIQUE;
                const top = e.holders[0];
                const mine = mineBest(e.key);
                const ms = mine ? CLASS_STANDING_META[mine.status] : null;
                return (
                  <div key={e.key} className={`flex items-center gap-1.5 rounded border px-1.5 py-1 ${e.holders.length ? 'border-white/10 bg-black/25' : 'border-dashed border-emerald-300/30 bg-emerald-500/5'}`}>
                    <span className="flex-none">{meta.icon}</span>
                    <span className="min-w-0 flex-1 truncate font-black">{e.label}</span>
                    {top ? (
                      <span className="min-w-0 truncate text-indigo-100/90">
                        <b className="font-mono text-yellow-100">{formatClassPct(top.value)}</b> {top.name}<span className="text-indigo-200/70">({top.character_name}){e.holders.length > 1 ? ` 외 ${e.holders.length - 1}명` : ''}</span>
                      </span>
                    ) : (
                      <span className="text-emerald-200/90">빈 자리 — 맡을 친구를 기다려요</span>
                    )}
                    {ms && <span className={`flex-none rounded px-1 text-[9px] font-black leading-4 ${ms.chip}`}>나 {ms.icon}</span>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 3×3 범위 그림 */
export function PassiveRangeGrid({ range, size = 18 }: { range: RaidPassiveRange; size?: number }) {
  if (range.kind === 'CLASS') {
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="rounded-md border border-cyan-300/50 bg-cyan-500/15 px-2 py-1 text-[11px] font-black text-cyan-50">🌐 반 전체</span>
        {range.note ? <span className="text-[10px] text-slate-400">{range.note}</span> : null}
      </div>
    );
  }
  const green = new Set(range.green ?? []);
  const red = new Set(range.red ?? []);
  const yellow = new Set(range.yellow ?? []);
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="text-[8px] font-black tracking-[0.15em] text-rose-200/70">▲ 보스</div>
      <div className="grid grid-cols-3 gap-[3px]">
        {Array.from({ length: 9 }, (_, i) => {
          const no = i + 1;
          const star = range.star === no;
          const tone = star
            ? 'border-yellow-300 bg-yellow-400/30'
            : red.has(no)
              ? 'border-rose-300/70 bg-rose-500/45'
              : yellow.has(no)
                ? 'border-amber-300/70 bg-amber-400/40'
                : green.has(no)
                  ? 'border-emerald-300/70 bg-emerald-500/45'
                  : 'border-white/10 bg-white/5';
          return (
            <span
              key={no}
              className={`flex items-center justify-center rounded-[4px] border text-[10px] leading-none ${tone}`}
              style={{ width: size, height: size }}
            >
              {star ? '⭐' : ''}
            </span>
          );
        })}
      </div>
      {range.note ? <span className="max-w-[120px] text-[10px] leading-tight text-slate-400">{range.note}</span> : null}
    </div>
  );
}

// ── RAID_PASSIVE_V2_20261226: PVE(레이드) · PVP(대결) 설명 전환 ──
export type PassiveMode = 'PVE' | 'PVP';

/** 고른 모드의 설명. PVP 설명이 비어 있으면 PVE와 같은 스킬이다 */
export function passiveText(p: RaidPassive, mode: PassiveMode): string {
  if (mode === 'PVE') return p.description;
  return p.pvp_description ? p.pvp_description : `PVE와 같습니다. ${p.description}`;
}

export function PassiveModeSwitch({ mode, onChange, className = '' }: { mode: PassiveMode; onChange: (m: PassiveMode) => void; className?: string }) {
  return (
    <div role="group" aria-label="스킬 설명 고르기" className={`inline-flex overflow-hidden rounded-lg border border-white/25 ${className}`}>
      {(['PVE', 'PVP'] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          title={m === 'PVE' ? '레이드에서의 효과' : '대결에서의 효과'}
          onClick={(e) => { e.stopPropagation(); onChange(m); }}
          className={`min-h-[32px] min-w-[56px] px-3 text-[12px] font-black ${mode === m ? (m === 'PVE' ? 'bg-cyan-500/40 text-white' : 'bg-rose-500/45 text-white') : 'bg-black/30 text-slate-300'}`}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

export function PvpDiffBadge() {
  return <span className="rounded border border-rose-300/50 bg-rose-500/20 px-1.5 text-[10px] font-black leading-4 text-rose-50">PVP에서 달라짐</span>;
}

/** 편린 한 명의 패시브 전체 */
export function PassiveDetail({
  name,
  passives,
  battleEnabled,
  compact = false,
  overlaps = [],
  classStandings,
  classBoard,
}: {
  name: string;
  passives: RaidPassive[] | undefined;
  battleEnabled: boolean;
  compact?: boolean;
  /** RAID_PASSIVE_V1_OVERLAP_20261214: 이 편린의 겹친(효과 없는) 패시브 */
  overlaps?: PassiveOverlap[];
  /** RAID_CLASS_PASSIVE_BOARD_20261214: 배치된 편린의 반 전체 효과 순위 */
  classStandings?: ClassStanding[];
  /** 배치 전 편린은 '넣으면 어떻게 될지'를 친구들과 비교 */
  classBoard?: ClassPassiveBoard | null;
}) {
  const catalog = useRaidPassiveCatalog();
  const pvpVisible = catalog.data?.pvp_visible === true;
  const [modePick, setMode] = useState<PassiveMode>('PVE');
  const mode: PassiveMode = pvpVisible ? modePick : 'PVE';
  if (!passives || passives.length === 0) {
    return <div className="text-[11px] text-slate-400">{name}: 패시브 정보가 아직 없어요.</div>;
  }
  const attack = attackTypeOf(passives);
  return (
    <div className="space-y-2">
      {pvpVisible ? <PassiveModeSwitch mode={mode} onChange={setMode} /> : null}
      {attack ? (
        <div className="text-[11px] font-black text-slate-100">{ATTACK_TYPE_META[attack].icon} {ATTACK_TYPE_META[attack].label}</div>
      ) : null}
      {passives.map((p) => {
        const meta = PASSIVE_ROLE_META[p.role] ?? PASSIVE_ROLE_META.UNIQUE;
        const overlap = p.skill_code ? overlaps.find((o) => o.code === p.skill_code) : undefined;
        return (
          <div key={p.slot_no} className={`flex gap-3 ${compact ? '' : 'rounded-lg border border-white/10 bg-black/25 p-2'} ${overlap ? 'opacity-80' : ''}`}>
            <div className="min-w-0 flex-1">
              {overlap ? (
                <div className="mb-1 rounded border border-amber-300/50 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black leading-snug text-amber-100">
                  ⚠️ 겹침 · 효과 없음 — {overlap.scope === 'STUDENT' ? '다른 스쿼드까지 통틀어' : '같은 스쿼드 안에서'} {overlap.winner.name}({overlap.winner.squadNo}번 스쿼드 {overlap.winner.slot}번 칸)의 같은 패시브가 더 세서 그것만 적용돼요.
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-1">
                <span className={`rounded border px-1.5 text-[10px] font-black leading-4 ${meta.chip}`}>{meta.icon} {meta.label}</span>
                {p.class_wide ? <span className="rounded border border-cyan-300/50 bg-cyan-500/15 px-1.5 text-[10px] font-black leading-4 text-cyan-50">🌐 반 전체</span> : null}
                <span className="text-[12px] font-black text-yellow-50">{p.display_name}</span>
                {pvpVisible && p.pvp_description ? <PvpDiffBadge /> : null}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-100">{passiveText(p, mode)}</p>
              {(() => {
                const key = classKeyOf(p);
                if (!key) return null;
                const placed = classStandings?.find((st) => st.key === key);
                if (placed) {
                  const good = placed.status === 'BEST' || placed.status === 'EMPTY' || placed.status === 'TIE';
                  return <div className={`mt-1 rounded border px-1.5 py-0.5 text-[10px] font-black leading-snug ${good ? 'border-emerald-300/50 bg-emerald-500/15 text-emerald-50' : 'border-slate-300/40 bg-slate-500/20 text-slate-100'}`}>{standingSentence(placed)}</div>;
                }
                if (!classBoard) return null;
                const top = classBoard.effects.find((e) => e.key === key)?.holders[0];
                const v = classValueOf(p);
                const text = !top
                  ? '✨ 넣으면: 반에 아직 이 효과가 없어서 전투에서 반 전체에 켜져요!'
                  : v > Number(top.value) + 1e-9
                    ? `✨ 넣으면: 반에서 가장 세요. 지금 1위는 ${top.name}의 ${top.character_name} ${formatClassPct(top.value)}`
                    : Math.abs(v - Number(top.value)) <= 1e-9
                      ? `✨ 넣으면: ${top.name}의 ${top.character_name}와 공동 1위예요.`
                      : `🌑 넣어도: ${top.name}의 ${top.character_name} ${formatClassPct(top.value)}가 더 세서 이 효과는 꺼져요.`;
                return <div className="mt-1 rounded border border-indigo-300/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-black leading-snug text-indigo-50">{text}</div>;
              })()}
            </div>
            <div className="flex-none">
              <PassiveRangeGrid range={p.range} size={compact ? 14 : 16} />
            </div>
          </div>
        );
      })}
      <div className="text-[10px] font-bold text-amber-100/80">💡 같은 패시브는 가장 센 1개만 효과가 있어요. 응원가처럼 칸으로 옆을 돕는 효과는 스쿼드마다 따로 켜지고, 🌐 반 전체 효과는 반에서 가장 센 1개만 켜져요(✨ 켜짐 · 🌑 꺼짐).</div>
      {battleEnabled ? (
        <div className="text-[10px] font-bold text-emerald-200/90">✅ 이번 레이드는 패시브가 켜져 있어요. 전투가 시작되는 순간의 편성으로 패시브가 적용됩니다.</div>
      ) : (
        <div className="text-[10px] font-bold text-violet-200/80">⏳ 선생님이 레이드에서 패시브를 켜면 전투에 적용돼요. 지금은 미리 보고 편성을 연구해 보세요!</div>
      )}
    </div>
  );
}
