// RAID_PASSIVE_V1_BATTLE_20261214 — 교사: 레이드별 패시브 켜기/끄기
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { raidPassiveRpc } from '@/lib/rpc/raid_passive_rpc';

export default function RaidPassiveRuleToggle({ raidId, raidStatus, metadata, onSaved }: {
  raidId: number;
  raidStatus: string;
  metadata: Record<string, unknown> | null | undefined;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const squadOn = (metadata?.squad_rules as { version?: string } | undefined)?.version === 'SQUAD_V1';
  const enabled = Boolean((metadata?.passive_rules as { enabled?: boolean } | undefined)?.enabled) && squadOn;
  const editable = raidStatus === 'DRAFT' || raidStatus === 'LOBBY_OPEN';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await raidPassiveRpc.teacherSetRules(supabase, raidId, !enabled);
      if (result.success === false) throw new Error(result.error);
      void queryClient.invalidateQueries({ queryKey: ['raid-passive-catalog'] });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '바꾸지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-3 rounded-card-lg border border-violet-300/30 bg-bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-white">
            ✨ 편린 패시브 V1{' '}
            {enabled
              ? <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] text-emerald-200">켜짐</span>
              : <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-text-secondary">꺼짐</span>}
          </h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] leading-relaxed text-text-secondary">
            <li>스쿼드에 배치된 편린(직접 + 자동 채움)의 패시브가 전투에 적용됩니다. 쉬는 편린은 적용되지 않습니다.</li>
            <li>🌐 반 전체 효과는 반 전체에서 같은 이름 중 가장 센 것 1개만 적용됩니다.</li>
            <li>전투 시작 순간의 편성으로 고정됩니다. 끄면 지금과 똑같이 계산됩니다.</li>
          </ul>
          {!squadOn && <p className="mt-1 text-[12px] font-bold text-warning">스쿼드 규칙 V1을 먼저 켜야 합니다.</p>}
          {!editable && <p className="mt-1 text-[12px] font-bold text-warning">시작한 레이드는 바꿀 수 없습니다.</p>}
          {error && <p role="alert" className="mt-1 text-[12px] font-bold text-danger">{error}</p>}
        </div>
        <button
          type="button"
          disabled={!editable || busy || (!enabled && !squadOn)}
          onClick={() => void toggle()}
          className="flex-none rounded-card-md border border-violet-300/50 bg-violet-500/15 px-4 py-2 text-sm font-black text-violet-50 disabled:opacity-50"
        >
          {busy ? '변경 중...' : enabled ? '패시브 끄기' : '패시브 켜기'}
        </button>
      </div>
    </section>
  );
}
