// RAID_SIM_ROOM_V1_20261224 — 시뮬레이션 룸 (/raid/simulation)
// 편성판(RaidSquadBoard)과 허수아비를 그대로 쓰되, 모든 편린(미니 엘리제아 제외)을 가진 상태로 연습한다.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import { characterS1Rpc } from '@/lib/rpc/character_s1_rpc';
import { raidSquadRpc, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';
import RaidSquadBoard from './RaidSquadBoard';
import { useRaidPassiveCatalog } from './RaidPassiveView';
import {
  draftToSlots, fetchSimCharacters, hiddenReasons, loadTarget, PENDING_REASON, placedIds, saveTarget,
  type SavedSlot, type SimCharacter, type SimMode, type SquadSimulation,
} from './raidSimRoom';
import type { SquadDraft } from './raidSquadModel';

const BASE_CRIT_BP = 500;

export default function RaidSimRoomPage() {
  const navigate = useNavigate();
  const stateQuery = useQuery<RaidSquadState>({
    queryKey: ['raid-squad-state', 'free'],
    queryFn: async () => {
      const result = await raidSquadRpc.state(supabase, null);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5000,
  });
  const charsQuery = useQuery({ queryKey: ['raid-sim-characters'], queryFn: () => fetchSimCharacters(supabase), staleTime: 5 * 60_000 });
  const userQuery = useQuery({
    queryKey: ['raid-sim-user'],
    queryFn: async () => (await supabase.auth.getSession()).data.session?.user.id ?? 'guest',
    staleTime: 0,
  });

  const failed = stateQuery.isError || charsQuery.isError || userQuery.isError;
  const ready = stateQuery.data && charsQuery.data && userQuery.data && !userQuery.isFetching;
  return (
    <div className="flex h-[100dvh] justify-center bg-[#06101c] text-white sm:p-3">
      <div className="flex h-full w-full max-w-5xl flex-col overflow-hidden border-cyan-300/30 sm:rounded-card-lg sm:border">
        {failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="text-sm font-black text-red-200">시뮬레이션 룸을 불러오지 못했어요.</div>
            <button type="button" onClick={() => navigate('/raid')} className="rounded-card-md border border-cyan-300/40 bg-cyan-500/10 px-4 py-2 text-xs font-black text-cyan-100">← 레이드 관문으로</button>
          </div>
        ) : !ready ? (
          <div className="flex h-full items-center justify-center text-sm font-black text-cyan-100">시뮬레이션 룸을 준비하는 중...</div>
        ) : (
          <SimRoom key={userQuery.data} base={stateQuery.data!} all={charsQuery.data!} userId={userQuery.data!} onExit={() => navigate('/raid')} />
        )}
      </div>
    </div>
  );
}

function SimRoom({ base, all, userId, onExit }: { base: RaidSquadState; all: SimCharacter[]; userId: string; onExit: () => void }) {
  const [mode, setMode] = useState<SimMode>('FAIR');
  const [squadCount, setSquadCount] = useState<1 | 2 | 3>(1);
  const [boss, setBoss] = useState<RaidElement | null>(null);
  const [saved, setSaved] = useState<SavedSlot[]>(() => loadTarget(userId, new Set(all.map((c) => c.character_id))));

  const storeQuery = useQuery({
    queryKey: ['raid-sim-store'],
    queryFn: async () => {
      const result = await characterS1Rpc.myStore(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 60_000,
  });

  const state = useMemo<RaidSquadState>(() => ({
    ...base,
    characters: all,
    saved_slots: saved,
    unlocked: mode === 'MINE' ? base.unlocked : { '1': true, '2': squadCount >= 2, '3': squadCount >= 3 },
  }), [base, all, saved, mode, squadCount]);

  const simulation = useMemo<SquadSimulation>(() => {
    const ownedIds = new Set((base.characters ?? []).map((c) => c.character_id));
    const allIds = new Set(all.map((c) => c.character_id));
    const critOf = new Map(all.map((c) => [c.character_id, c.crit_bonus_bp]));
    // 시뮬레이션 룸에는 없지만 내가 가진 편린(미니 엘리제아) — 내 조건의 보유 보너스 인원에는 넣는다
    const hiddenOwned = (base.characters ?? []).filter((c) => !allIds.has(c.character_id));
    const store = new Map((storeQuery.data ?? []).map((r) => [Number(r.character_id), r]));
    const price = (id: number): number | null => {
      const row = store.get(id);
      if (!row || row.acquisition_mode !== 'CRYSTAL' || !row.offer_active) return null;
      const p = Number(row.effective_price_crystal ?? row.promotion_price_crystal ?? row.base_price_crystal);
      return p > 0 ? p : null;
    };
    const priceLabel = (id: number) => {
      const p = price(id);
      if (p != null) return `${p.toLocaleString('ko-KR')} 크리스탈`;
      return store.get(id)?.acquisition_mode === 'EVENT_ONLY' ? '이벤트 한정' : '가격 확인 필요';
    };
    const missing = (draft: SquadDraft, unlocked: boolean[]) => placedIds(draft, unlocked).filter((id) => !ownedIds.has(id));
    return {
      mode,
      ownedIds,
      priceLabel,
      rosterFor: (characters, draft, unlocked) => {
        if (mode === 'FAIR') return characters;
        const placed = new Set(placedIds(draft, unlocked));
        return [...characters.filter((c) => ownedIds.has(c.character_id) || placed.has(c.character_id)), ...hiddenOwned];
      },
      critFixedBp: mode === 'FAIR' ? Math.min(10000, BASE_CRIT_BP + all.reduce((s, c) => s + c.crit_bonus_bp, 0)) : null,
      critAddFor: (draft, unlocked) => (mode === 'FAIR' ? 0 : missing(draft, unlocked).reduce((s, id) => s + (critOf.get(id) ?? 0), 0)),
      mySlots: base.saved_slots.filter((s) => allIds.has(s.character_id)),
      historyKey: `brand-raid-sim-history-v1:${userId}:${mode}`,
      lockedText: mode === 'MINE'
        ? '내 조건에서는 내가 실제로 연 스쿼드만 쓸 수 있어요.'
        : "위의 '스쿼드 수'를 늘리면 이 스쿼드도 쓸 수 있어요.",
      onSave: (draft) => { const ok = saveTarget(userId, draft); if (ok) setSaved(draftToSlots(draft)); return ok; },
      renderStrip: (draft, unlocked) => (
        <SimStrip
          characters={all}
          placed={placedIds(draft, unlocked)}
          missing={missing(draft, unlocked)}
          price={price}
          priceLabel={priceLabel}
          crystal={Number(base.wallet?.crystal) || 0}
        />
      ),
    };
  }, [base, all, mode, userId, storeQuery.data]);

  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-[12px] font-black ${on ? 'border-cyan-300 bg-cyan-500/25 text-cyan-50' : 'border-white/15 bg-black/30 text-slate-200'}`;
  return (
    <>
      <div className="flex flex-none flex-wrap items-center gap-1.5 border-b border-white/10 bg-[#0a1a2c] px-3 py-2">
        <button type="button" aria-pressed={mode === 'FAIR'} onClick={() => setMode('FAIR')} className={chip(mode === 'FAIR')}>🏟️ 모두 같은 조건</button>
        <button type="button" aria-pressed={mode === 'MINE'} onClick={() => setMode('MINE')} className={chip(mode === 'MINE')}>🙋 내 조건</button>
        {mode === 'FAIR' && (
          <label className="flex items-center gap-1 text-[12px] font-black text-cyan-100">
            스쿼드 수
            <select value={squadCount} onChange={(e) => setSquadCount(Number(e.target.value) as 1 | 2 | 3)} className="rounded border border-cyan-300/40 bg-[#0e1626] px-2 py-1 text-[12px] font-black text-cyan-50">
              <option value={1}>1개</option><option value={2}>2개</option><option value={3}>3개</option>
            </select>
          </label>
        )}
        <span className="w-full text-[11px] font-bold text-slate-300 lg:w-auto lg:flex-1 lg:pl-1">
          {mode === 'FAIR'
            ? '모든 편린을 가졌다고 치고 계산해요. 누가 해도 조건이 같아서 편성 실력만 겨룰 수 있어요.'
            : '내 보유 보너스와 치명타율로 계산해요. 이 편린을 사면 얼마나 강해질지 볼 때 써요.'}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <RaidSquadBoard
          state={state}
          bossElement={boss}
          practice
          onBossChange={setBoss}
          onClose={onExit}
          closeLabel="← 레이드 관문"
          title="🧪 시뮬레이션 룸"
          simulation={simulation}
        />
      </div>
    </>
  );
}

function SimStrip({ characters, placed, missing, price, priceLabel, crystal }: {
  characters: SimCharacter[];
  placed: number[];
  missing: number[];
  price: (id: number) => number | null;
  priceLabel: (id: number) => string;
  crystal: number;
}) {
  const catalog = useRaidPassiveCatalog();
  const byId = useMemo(() => new Map(characters.map((c) => [c.character_id, c])), [characters]);
  if (placed.length === 0) return null;
  const nameOf = (id: number) => byId.get(id)?.name ?? '편린';
  const priced = missing.map(price).filter((p): p is number => p != null);
  const total = priced.reduce((s, p) => s + p, 0);
  const hidden = placed
    .map((id) => ({ id, why: hiddenReasons(catalog.data?.characters?.[String(id)]) }))
    .filter((h) => h.why.length > 0);
  const pending = hidden.filter((h) => h.why.includes(PENDING_REASON));
  const unseen = hidden.filter((h) => !h.why.includes(PENDING_REASON));
  return (
    <div className="max-h-[84px] flex-none space-y-1 overflow-y-auto border-t border-white/10 bg-[#101a2c] px-3 py-1.5 text-[11px] font-bold leading-relaxed">
      {missing.length === 0 ? (
        <div className="text-emerald-200">✅ 이 편성의 편린을 모두 가지고 있어요. 실제 스쿼드로 바로 쓸 수 있어요!</div>
      ) : (
        <div className="text-amber-100">
          🔎 아직 없는 편린 {missing.length}명: {missing.map((id) => `${nameOf(id)} (${priceLabel(id)})`).join(' · ')}
          {priced.length > 0 && <span className="text-yellow-200"> → 합계 {total.toLocaleString('ko-KR')} 크리스탈{priced.length < missing.length ? ' (살 수 있는 편린만)' : ''} · 내 크리스탈 {crystal.toLocaleString('ko-KR')}</span>}
        </div>
      )}
      {pending.length > 0 && <div className="text-slate-300">🛠️ 패시브 준비 중: {pending.map((h) => nameOf(h.id)).join(', ')} — 지금은 공명력만 계산돼요.</div>}
      {unseen.length > 0 && (
        <div className="text-slate-300">
          👻 허수아비로는 효과가 안 보이는 패시브: {unseen.map((h) => `${nameOf(h.id)}(${h.why.join('·')})`).join(', ')} — 실제 레이드에서는 더 쓸모 있을 수 있어요.
        </div>
      )}
    </div>
  );
}
