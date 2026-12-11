// RAID_SQUAD_V1_20261211 — 스쿼드 규칙을 켠 레이드는 스쿼드 편성창, 아니면 기존 '내 속성 상성' 카드
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import RaidElementLobbyCard from '@/features/raid/RaidElementLobbyCard';
import type { RaidElement, RaidStatus } from '@/lib/rpc/raid_student_rpc';
import { raidSquadRpc } from '@/lib/rpc/raid_squad_rpc';
import RaidSquadEditor from './RaidSquadEditor';

export default function RaidSquadLobbyGate({ raidId, status, bossElement }: {
  raidId: number;
  status: RaidStatus;
  bossElement: RaidElement;
}) {
  const query = useQuery({
    queryKey: ['raid-squad-state', raidId],
    queryFn: async () => {
      const result = await raidSquadRpc.state(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    enabled: Number.isFinite(raidId) && raidId > 0,
    staleTime: 5000,
  });

  // 조회 실패(예: 서버가 아직 스쿼드를 모름)일 때는 기존 카드로 안전하게 되돌린다.
  if (query.data?.squad_rules_enabled) {
    return <RaidSquadEditor raidId={raidId} status={status} bossElement={bossElement} />;
  }
  if (query.isLoading) {
    return <div className="border-b border-yellow-300/25 bg-[#171821]/95 p-3 text-xs text-cyan-100">편성 정보를 불러오는 중...</div>;
  }
  return <RaidElementLobbyCard raidId={raidId} status={status} bossElement={bossElement} />;
}
