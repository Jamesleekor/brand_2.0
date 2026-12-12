// RAID_SQUAD_V1_20261212 — 로비가 닫혀 있어도 들어오는 '스쿼드 편성' 페이지 (/raid/squad)
// 보스 속성을 골라 상성을 미리 보며 편성을 연습하고, 저장하면 다음 레이드에 그대로 출전한다.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import { raidStudentRpc, type RaidElement } from '@/lib/rpc/raid_student_rpc';
import { raidSquadRpc, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';
import RaidSquadBoard from './RaidSquadBoard';
import { SQUAD_ELEMENT_EMOJI, SQUAD_ELEMENT_LABELS } from './raidSquadModel';

export default function RaidSquadPage() {
  const navigate = useNavigate();
  const [boss, setBoss] = useState<RaidElement | null>(null);
  const [bossTouched, setBossTouched] = useState(false);

  const portalQuery = useQuery({
    queryKey: ['raid-portal-for-squad'],
    queryFn: async () => {
      const result = await raidStudentRpc.portal(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 10000,
  });
  const stateQuery = useQuery<RaidSquadState>({
    queryKey: ['raid-squad-state', 'free'],
    queryFn: async () => {
      const result = await raidSquadRpc.state(supabase, null);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5000,
  });

  const active = portalQuery.data?.active ?? null;
  // 열린 레이드가 있으면 그 보스 속성을 기본 상성 기준으로
  useEffect(() => {
    if (!bossTouched && active?.boss_element) setBoss(active.boss_element);
  }, [active?.boss_element, bossTouched]);

  const notice = !active
    ? '지금은 열린 레이드가 없어요. 위에서 보스 속성을 골라 미리 편성해 보세요. 저장한 편성은 다음 레이드에 그대로 출전합니다.'
    : active.status === 'LOBBY_OPEN' || active.status === 'DRAFT'
      ? `지금 ${SQUAD_ELEMENT_EMOJI[active.boss_element]} ${SQUAD_ELEMENT_LABELS[active.boss_element]} 속성 보스의 레이드 로비가 열려 있어요. 여기서 저장해도 이번 레이드 출전 편성이 됩니다.`
      : active.status === 'ACTIVE' || active.status === 'PAUSED'
        ? '지금 진행 중인 전투는 시작할 때의 편성으로 고정되어 있어요. 여기서 바꾼 편성은 다음 레이드부터 적용됩니다.'
        : '저장한 편성은 다음 레이드에 그대로 출전합니다.';

  return (
    <div className="flex h-[100dvh] justify-center bg-[#06101c] text-white sm:p-3">
      <div className="h-full w-full max-w-5xl overflow-hidden border-yellow-300/30 sm:rounded-card-lg sm:border">
        {stateQuery.isLoading ? (
          <div className="flex h-full items-center justify-center text-sm font-black text-cyan-100">스쿼드를 불러오는 중...</div>
        ) : stateQuery.isError || !stateQuery.data ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="text-sm font-black text-red-200">스쿼드 정보를 불러오지 못했어요.</div>
            <button type="button" onClick={() => navigate('/raid')} className="rounded-card-md border border-cyan-300/40 bg-cyan-500/10 px-4 py-2 text-xs font-black text-cyan-100">← 레이드 관문으로</button>
          </div>
        ) : (
          <RaidSquadBoard
            state={stateQuery.data}
            bossElement={boss}
            practice
            onBossChange={(e) => { setBoss(e); setBossTouched(true); }}
            onClose={() => navigate('/raid')}
            closeLabel="← 레이드 관문"
            title="⚔️ 스쿼드 편성"
            notice={notice}
          />
        )}
      </div>
    </div>
  );
}
