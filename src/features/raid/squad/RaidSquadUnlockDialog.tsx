// RAID_SQUAD_V1_20261211 — 잠긴 스쿼드를 누르면 뜨는 해제 조건·가격·구매 팝업
import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { friendlySquadError, raidSquadRpc, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';

function Check({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={`flex items-start gap-2 text-[13px] font-bold ${ok ? 'text-emerald-300' : 'text-slate-300'}`}>
      <span aria-hidden className="mt-px">{ok ? '✅' : '⬜'}</span>
      <span>{children}</span>
    </li>
  );
}

export default function RaidSquadUnlockDialog({ squadNo, state, onClose }: {
  squadNo: 2 | 3;
  state: RaidSquadState;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const info2 = state.unlock_info.squad2;
  const info3 = state.unlock_info.squad3;
  const owned = squadNo === 2 ? info2.owned : info3.owned;
  const eligible = squadNo === 2 ? info2.eligible : info3.eligible;
  const price = squadNo === 2 ? info2.price : info3.price;
  const crystal = Number(state.wallet.crystal);
  const enough = crystal >= price;

  const buy = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await raidSquadRpc.unlock(supabase, squadNo, crypto.randomUUID());
      if (result.success === false) throw new Error(result.error);
      setMessage({ tone: 'ok', text: `${squadNo}번 스쿼드가 열렸어요! 이제 편린 5명을 더 출전시킬 수 있어요.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['raid-squad-state'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
      ]);
    } catch (cause) {
      setMessage({ tone: 'error', text: friendlySquadError(cause instanceof Error ? cause.message : '구매하지 못했어요.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={`${squadNo}번 스쿼드 해제`} onClick={onClose}>
      <div className="w-full max-w-sm rounded-card-lg border border-yellow-300/60 bg-[#141c2e] p-4 text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-[10px] font-black tracking-[0.18em] text-[#FFD58A]">SQUAD {squadNo} · {squadNo === 2 ? '상점' : '명품관 전용'}</div>
        <h3 className="mt-1 text-lg font-black">{owned ? `🔓 ${squadNo}번 스쿼드 보유 중` : `🔒 ${squadNo}번 스쿼드 잠김`}</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-200">
          편린 5명이 더 출전하고, 모든 스쿼드의 공격력이 합쳐져요. 한 번 열면 계속 사용합니다.
        </p>
        <div className="mt-3 rounded-card-md border border-white/10 bg-black/30 p-3">
          <div className="text-[11px] font-black text-yellow-100">해제 조건</div>
          <ul className="mt-1.5 space-y-1">
            {squadNo === 2 ? (
              <>
                <Check ok={info2.bv_ok}>영원의 결정 티어 이상 (BV {Number(info2.bv_required).toLocaleString('ko-KR')}) · 지금 {Number(state.wallet.bv).toLocaleString('ko-KR')}</Check>
                <Check ok={info2.achievements_ok}>업적 {info2.achievements_required}개 이상 · 지금 {state.achievement_count}개</Check>
              </>
            ) : (
              <>
                <Check ok={info3.squad2_ok}>2번 스쿼드 보유</Check>
                <Check ok={info3.luxury_ok}>명품관 Lv{info3.luxury_level_required} 이상이 열린 동안 · 지금 {info3.luxury_level > 0 ? `Lv${info3.luxury_level}` : '닫힘'}</Check>
              </>
            )}
            <Check ok={enough}>💎 {price.toLocaleString('ko-KR')} 크리스탈 · 보유 {crystal.toLocaleString('ko-KR')}</Check>
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-cyan-100">
            {squadNo === 2
              ? '얻는 곳: 상점 탭 또는 이 창에서 바로 구매'
              : '얻는 곳: 명품관 또는 이 창에서 구매 (편린 원정 세계 효과로 명품관 Lv2 이상이 열린 동안에만)'}
          </p>
        </div>
        {message && <p role="status" className={`mt-2 text-[12px] font-bold ${message.tone === 'ok' ? 'text-emerald-200' : 'text-red-200'}`}>{message.text}</p>}
        <div className="mt-3 flex gap-2">
          {!owned && (
            <button
              type="button"
              disabled={!eligible || !enough || busy}
              onClick={() => void buy()}
              className="flex-1 rounded-card-md border border-yellow-300/70 bg-yellow-500/25 px-3 py-2.5 text-sm font-black text-yellow-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? '구매 중...' : eligible ? `💎 ${price.toLocaleString('ko-KR')} 구매` : '조건 미달'}
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-card-md border border-white/25 px-4 py-2.5 text-sm font-black text-white">닫기</button>
        </div>
      </div>
    </div>
  );
}
