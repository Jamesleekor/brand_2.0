// RAID_SQUAD_V1_20261211 — 레이드 로비의 출전 스쿼드 (요약 카드 + 전체 화면 편성창)
// 편성판 본체는 RaidSquadBoard (로비 밖 '스쿼드 편성' 페이지와 같은 화면)
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement, RaidStatus } from '@/lib/rpc/raid_student_rpc';
import { raidSquadRpc, type RaidSquadComputed, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';
import RaidSquadBoard, { SquadPortrait } from './RaidSquadBoard';
import RaidSquadUnlockDialog from './RaidSquadUnlockDialog';
import { useRaidPassiveCatalog } from './RaidPassiveView'; // RAID_PASSIVE_V2_20261226
import {
  SQUAD_ELEMENT_EMOJI,
  SQUAD_ELEMENT_LABELS,
  SQUAD_SIZE,
  computeSquadPreview,
  elementModsOf,
  withElementMods,
  draftFromSaved,
  formatPower,
  multiplierLabel,
} from './raidSquadModel';

export default function RaidSquadEditor({ raidId, status, bossElement }: {
  raidId: number;
  status: RaidStatus;
  bossElement: RaidElement;
}) {
  const editable = status === 'LOBBY_OPEN' || status === 'DRAFT';
  const query = useQuery<RaidSquadState>({
    queryKey: ['raid-squad-state', raidId],
    queryFn: async () => {
      const result = await raidSquadRpc.state(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    enabled: Number.isFinite(raidId) && raidId > 0,
    staleTime: 5000,
    refetchInterval: editable ? 20000 : false,
  });
  const data = query.data;
  const catalog = useRaidPassiveCatalog().data;
  const [open, setOpen] = useState(false);
  const [unlockSquad, setUnlockSquad] = useState<2 | 3 | null>(null);

  // 요약 카드는 '저장된' 편성 기준
  const preview = useMemo(() => {
    if (!data) return null;
    const unlocked = [true, Boolean(data.unlocked['2']), Boolean(data.unlocked['3'])];
    const draft = draftFromSaved(data.saved_slots);
    // RAID_PASSIVE_V2_20261226 — 백모롱·지오를 배치하면 상성 배율이 달라진다
    const mods = elementModsOf(draft.flatMap((cells, i) => (unlocked[i] ? cells : [])).filter((id): id is number => id != null), (id) => catalog?.characters?.[String(id)]);
    return computeSquadPreview(withElementMods(data.characters ?? [], bossElement, data.rules, mods), draft, unlocked, data.rules);
  }, [data, catalog, bossElement]);
  const locked: RaidSquadComputed | null = data?.locked ?? null;

  return (
    <div className="border-b border-yellow-300/25 bg-[#171821]/95 p-3 text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black text-yellow-100">⚔️ 출전 스쿼드</span>
        <span className="text-[11px] font-bold text-cyan-100">보스 {SQUAD_ELEMENT_EMOJI[bossElement]} {SQUAD_ELEMENT_LABELS[bossElement]}</span>
      </div>

      {query.isLoading ? (
        <div className="mt-2 text-xs text-cyan-100">스쿼드를 불러오는 중...</div>
      ) : query.isError || !data || !preview ? (
        <div className="mt-2 text-xs font-bold text-red-200">스쿼드 정보를 불러오지 못했어요. 새로고침해 주세요.</div>
      ) : !editable && locked ? (
        <LockedSummary locked={locked} />
      ) : (
        <div className="mt-2 space-y-2">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[10px] text-yellow-100">최종 공격력</div>
              <div className="font-mono text-xl font-black text-emerald-200">{formatPower(preview.finalPower)}</div>
            </div>
            <div className="text-right text-[10px] text-cyan-100">보유 보너스 +{Math.round(preview.benchBonus * 100)}%</div>
          </div>
          <div className="space-y-1">
            {preview.squads.map((squad, i) => (
              <button
                key={squad.squadNo}
                type="button"
                onClick={() => {
                  if (squad.unlocked) { if (editable) setOpen(true); } else setUnlockSquad(i === 1 ? 2 : 3);
                }}
                className={`flex w-full items-center gap-1.5 rounded-md border px-1.5 py-1 text-left ${squad.unlocked ? 'border-yellow-300/25 bg-black/30' : 'border-white/10 bg-black/20'}`}
              >
                <span className="w-7 flex-none text-[10px] font-black text-yellow-100">S{squad.squadNo}</span>
                {squad.unlocked ? (
                  <>
                    <span className="flex min-w-0 flex-1 gap-1">
                      {/* RAID_SQUAD_GRID_3X3_20261212: 칸 번호 순으로 출전 편린 + 칸 번호 표시 */}
                      {Array.from({ length: SQUAD_SIZE }, (_, s) => {
                        const m = squad.members[s];
                        return (
                          <span key={s} className={`relative h-9 w-9 flex-none overflow-hidden rounded ${m ? (m.autoFilled ? 'opacity-50' : '') : 'border border-dashed border-white/20'}`}>
                            {m && <SquadPortrait url={m.character.image_url} name={m.character.name} />}
                            {m && <span className="absolute left-0 top-0 rounded-br bg-black/80 px-0.5 text-[9px] font-black leading-tight text-yellow-200">{m.slot}</span>}
                          </span>
                        );
                      })}
                    </span>
                    <span className="flex-none font-mono text-[11px] font-black text-cyan-100">{formatPower(squad.power)}</span>
                  </>
                ) : (
                  <span className="flex-1 text-[11px] font-bold text-slate-400">🔒 잠김 · 눌러서 조건 보기</span>
                )}
              </button>
            ))}
          </div>
          {editable ? (
            <button type="button" onClick={() => setOpen(true)} className="w-full rounded-card-md border border-yellow-300/45 bg-yellow-500/15 px-3 py-2 text-xs font-black text-yellow-100 hover:bg-yellow-400/25">
              스쿼드 편성하기
            </button>
          ) : <div className="text-[10px] text-cyan-100">전투 시작 시점의 편성으로 고정되었습니다.</div>}
        </div>
      )}

      {/* RAID_SQUAD_LOBBY_PORTAL_20261224: 로비 오른쪽 패널(backdrop-blur) 안에 갇혀 저장 버튼이 화면 밖으로 밀리지 않도록 body에 띄운다 */}
      {open && editable && data && createPortal(
        <div className="fixed inset-0 z-[90] flex items-stretch justify-center bg-black/85 text-white sm:p-3" role="dialog" aria-modal="true" aria-label="출전 스쿼드 편성">
          <div className="h-full w-full max-w-5xl overflow-hidden border-yellow-300/40 sm:rounded-card-lg sm:border">
            <RaidSquadBoard state={data} bossElement={bossElement} onClose={() => setOpen(false)} />
          </div>
        </div>,
        document.body,
      )}

      {unlockSquad && data && createPortal(<RaidSquadUnlockDialog squadNo={unlockSquad} state={data} onClose={() => setUnlockSquad(null)} />, document.body)}
    </div>
  );
}

function LockedSummary({ locked }: { locked: RaidSquadComputed }) {
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-[10px] text-yellow-100">확정 공격력</div>
          <div className="font-mono text-xl font-black text-emerald-200">{formatPower(Number(locked.final_power))}</div>
        </div>
        <div className="text-right text-[10px] text-cyan-100">보유 보너스 +{Math.round(Number(locked.bench_bonus) * 100)}%</div>
      </div>
      {locked.squads.map((squad) => (
        <div key={squad.squad_no} className="flex items-center gap-1.5 rounded-md border border-yellow-300/20 bg-black/30 px-1.5 py-1">
          <span className="w-7 flex-none text-[10px] font-black text-yellow-100">S{squad.squad_no}</span>
          <span className="flex min-w-0 flex-1 gap-1">
            {squad.members.map((m) => (
              <span key={m.character_id} title={`${m.slot}번 칸 · ${m.name} ${multiplierLabel(m.element_bp)}`} className="relative h-9 w-9 flex-none overflow-hidden rounded">
                <SquadPortrait url={m.image_url} name={m.name} />
                <span className="absolute left-0 top-0 rounded-br bg-black/80 px-0.5 text-[9px] font-black leading-tight text-yellow-200">{m.slot}</span>
              </span>
            ))}
          </span>
          <span className="flex-none font-mono text-[11px] font-black text-cyan-100">{formatPower(Number(squad.power))}</span>
        </div>
      ))}
    </div>
  );
}
