// RAID_SQUAD_V1_20261211 — 교사: 레이드별 스쿼드 규칙 켜기/끄기
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { raidSquadRpc } from '@/lib/rpc/raid_squad_rpc';

export default function RaidSquadRuleToggle({ raidId, raidStatus, metadata, onSaved }: {
  raidId: number;
  raidStatus: string;
  metadata: Record<string, unknown> | null | undefined;
  onSaved: () => void;
}) {
  const rules = (metadata?.squad_rules ?? null) as { version?: string } | null;
  const enabled = rules?.version === 'SQUAD_V1';
  const editable = raidStatus === 'DRAFT' || raidStatus === 'LOBBY_OPEN';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await raidSquadRpc.teacherSetRules(supabase, raidId, !enabled);
      if (result.success === false) throw new Error(result.error);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '바꾸지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-card-lg border border-yellow-300/30 bg-bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-white">⚔️ 스쿼드 규칙 V1 {enabled ? <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] text-emerald-200">켜짐</span> : <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-text-secondary">꺼짐</span>}</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] leading-relaxed text-text-secondary">
            <li>학생 공격력 = 출전 스쿼드(최대 3개 × 5명) 편린 공명력 × 편린별 속성 배율(유리 1.30 / 중립 1.00 / 불리 0.85) × 보유 편린 보너스(쉬는 편린 1명당 +1.5%, 최대 60%)</li>
            <li>데미지 계수는 자동으로 2배로 계산됩니다(화면의 계수 0.02 → 실제 0.04). 계수 칸은 그대로 두세요.</li>
            <li>치명타율과 공명 방벽은 지금처럼 전체 보유 편린 기준입니다.</li>
            <li>전투 시작 순간 각 학생의 편성이 고정됩니다. 학생이 직접 놓은 편린만 출전하고, 비운 칸은 채워지지 않습니다.</li>
          </ul>
          {!editable && <p className="mt-1 text-[12px] font-bold text-warning">시작한 레이드는 바꿀 수 없습니다.</p>}
          {error && <p role="alert" className="mt-1 text-[12px] font-bold text-danger">{error}</p>}
        </div>
        <button
          type="button"
          disabled={!editable || busy}
          onClick={() => void toggle()}
          className="flex-none rounded-card-md border border-yellow-300/50 bg-yellow-500/15 px-4 py-2 text-sm font-black text-yellow-50 disabled:opacity-50"
        >
          {busy ? '변경 중...' : enabled ? '스쿼드 규칙 끄기' : '스쿼드 규칙 켜기'}
        </button>
      </div>
    </section>
  );
}
