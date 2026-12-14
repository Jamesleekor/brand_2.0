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
}: {
  name: string;
  passives: RaidPassive[] | undefined;
  battleEnabled: boolean;
  compact?: boolean;
}) {
  if (!passives || passives.length === 0) {
    return <div className="text-[11px] text-slate-400">{name}: 패시브 정보가 아직 없어요.</div>;
  }
  return (
    <div className="space-y-2">
      {passives.map((p) => {
        const meta = PASSIVE_ROLE_META[p.role] ?? PASSIVE_ROLE_META.UNIQUE;
        return (
          <div key={p.slot_no} className={`flex gap-3 ${compact ? '' : 'rounded-lg border border-white/10 bg-black/25 p-2'}`}>
            <div className="min-w-0 flex-1">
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
      {battleEnabled ? (
        <div className="text-[10px] font-bold text-emerald-200/90">✅ 이번 레이드는 패시브가 켜져 있어요. 전투가 시작되는 순간의 편성으로 패시브가 적용됩니다.</div>
      ) : (
        <div className="text-[10px] font-bold text-violet-200/80">⏳ 선생님이 레이드에서 패시브를 켜면 전투에 적용돼요. 지금은 미리 보고 편성을 연구해 보세요!</div>
      )}
    </div>
  );
}
