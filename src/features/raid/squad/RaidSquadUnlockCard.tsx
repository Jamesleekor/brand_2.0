// RAID_SQUAD_V1_20261211 — 상점·명품관의 한 줄짜리 스쿼드 확장권 (누르면 조건·가격 팝업)
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { raidSquadRpc, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';
import RaidSquadUnlockDialog from './RaidSquadUnlockDialog';

function UnlockRow({ squadNo }: { squadNo: 2 | 3 }) {
  const [open, setOpen] = useState(false);
  const query = useQuery<RaidSquadState>({
    queryKey: ['raid-squad-state', 'shop'],
    queryFn: async () => {
      const result = await raidSquadRpc.state(supabase, null);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 10_000,
  });
  const data = query.data;
  if (!data) return null; // 불러오는 중이거나 서버에 기능이 없으면 숨김
  const info = squadNo === 2 ? data.unlock_info.squad2 : data.unlock_info.squad3;
  const status = info.owned ? '보유 중' : info.eligible ? '구매 가능' : '조건 미달';
  const tone = info.owned ? 'text-emerald-200' : info.eligible ? 'text-yellow-100' : 'text-slate-400';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-3 flex w-full items-center gap-3 rounded-card-md border border-[#D9B977]/40 bg-[#1b1f2c] px-3 py-2 text-left text-white hover:bg-[#232a3b]"
      >
        <span className="text-lg" aria-hidden>⚔️</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-black">레이드 {squadNo}번 스쿼드 확장권</span>
        <span className="flex-none font-mono text-[12px] font-black text-[#FFD58A]">💎 {info.price.toLocaleString('ko-KR')}</span>
        <span className={`flex-none text-[11px] font-black ${tone}`}>{status} ›</span>
      </button>
      {open && <RaidSquadUnlockDialog squadNo={squadNo} state={data} onClose={() => setOpen(false)} />}
    </>
  );
}

export function RaidSquadShopCard() {
  return <UnlockRow squadNo={2} />;
}

export function RaidSquadLuxuryCard() {
  return <UnlockRow squadNo={3} />;
}
