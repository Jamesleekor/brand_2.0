// RAID_PASSIVE_V1_20261213 — 편린 패시브 보기(역할 배지 · 범위 그림 · 설명)
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { raidPassiveRpc, type RaidPassive, type RaidPassiveCatalog, type RaidPassiveRange, type RaidPassiveRole } from '@/lib/rpc/raid_passive_rpc';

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

/** 편린 한 명의 패시브 전체 */
export function PassiveDetail({
  name,
  passives,
  battleEnabled,
  compact = false,
  overlaps = [],
}: {
  name: string;
  passives: RaidPassive[] | undefined;
  battleEnabled: boolean;
  compact?: boolean;
  /** RAID_PASSIVE_V1_OVERLAP_20261214: 이 편린의 겹친(효과 없는) 패시브 */
  overlaps?: PassiveOverlap[];
}) {
  if (!passives || passives.length === 0) {
    return <div className="text-[11px] text-slate-400">{name}: 패시브 정보가 아직 없어요.</div>;
  }
  const attack = attackTypeOf(passives);
  return (
    <div className="space-y-2">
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
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-100">{p.description}</p>
            </div>
            <div className="flex-none">
              <PassiveRangeGrid range={p.range} size={compact ? 14 : 16} />
            </div>
          </div>
        );
      })}
      <div className="text-[10px] font-bold text-amber-100/80">💡 같은 패시브는 가장 센 1개만 효과가 있어요. 응원가처럼 칸으로 옆을 돕는 효과와 🌐 반 전체 효과는 겹침 걱정 없이 적용돼요.</div>
      {battleEnabled ? (
        <div className="text-[10px] font-bold text-emerald-200/90">✅ 이번 레이드는 패시브가 켜져 있어요. 전투가 시작되는 순간의 편성으로 패시브가 적용됩니다.</div>
      ) : (
        <div className="text-[10px] font-bold text-violet-200/80">⏳ 선생님이 레이드에서 패시브를 켜면 전투에 적용돼요. 지금은 미리 보고 편성을 연구해 보세요!</div>
      )}
    </div>
  );
}
