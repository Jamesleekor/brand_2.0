// RAID_SQUAD_V1_20261212 — 스쿼드 편성판 (레이드 로비 팝업과 '스쿼드 편성' 페이지가 함께 쓴다)
// 위: 스쿼드 1~3 출전 명단(큰 초상 카드 5칸) / 아래: 보유 편린 전체 격자.
// 칸을 눌러 고른 뒤 아래 편린을 누르면 그 칸에 들어간다. 잠긴 스쿼드를 누르면 해제 조건 팝업.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import { friendlySquadError, raidSquadRpc, type RaidSquadCharacter, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';
import RaidSquadUnlockDialog from './RaidSquadUnlockDialog';
import {
  SQUAD_ELEMENT_EMOJI,
  SQUAD_ELEMENT_LABELS,
  SQUAD_SIZE,
  computeSquadPreview,
  draftFromSaved,
  effectivePower,
  formatPower,
  multiplierLabel,
  withPracticeElement,
  type SquadDraft,
  type SquadPreview,
} from './raidSquadModel';

type SlotRef = { squad: number; slot: number };
type SortKey = 'EFFECT' | 'POWER' | 'NAME';
type ElementFilter = 'ALL' | 'GOOD' | RaidElement;
export const SQUAD_ELEMENTS: RaidElement[] = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];

export function squadBadgeTone(bp: number) {
  if (bp >= 11000) return 'bg-emerald-500/90 text-white';
  if (bp <= 9500) return 'bg-rose-600/90 text-white';
  return 'bg-black/70 text-slate-100';
}

export function SquadPortrait({ url, name, className = '' }: { url: string | null; name: string; className?: string }) {
  return url
    ? <img src={url} alt={name} loading="lazy" className={`h-full w-full object-cover object-top ${className}`} />
    : <span className={`flex h-full w-full items-center justify-center bg-gradient-to-b from-slate-600 to-slate-800 text-2xl ${className}`}>✦</span>;
}

function elementChips(c: RaidSquadCharacter) {
  const out: string[] = [];
  if (c.primary_element) out.push(`${SQUAD_ELEMENT_EMOJI[c.primary_element]}${c.primary_points ?? ''}`);
  if (c.secondary_element) out.push(`${SQUAD_ELEMENT_EMOJI[c.secondary_element]}${c.secondary_points ?? ''}`);
  return out.join(' ');
}

export default function RaidSquadBoard({
  state,
  bossElement,
  practice = false,
  onBossChange,
  onClose,
  closeLabel = '닫기',
  title = '출전 스쿼드 편성',
  notice,
  onDirtyChange,
}: {
  state: RaidSquadState;
  /** 상성 기준 보스 속성. 연습 모드에서 null이면 상성 없이 공명력만 */
  bossElement: RaidElement | null;
  /** 로비 밖 연습 모드: 보스 속성을 직접 골라 상성을 미리 본다 */
  practice?: boolean;
  onBossChange?: (element: RaidElement | null) => void;
  onClose: () => void;
  closeLabel?: string;
  title?: string;
  notice?: ReactNode;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SquadDraft>(() => draftFromSaved(state.saved_slots));
  const [dirty, setDirty] = useState(false);
  const [active, setActive] = useState<SlotRef | null>({ squad: 0, slot: 0 });
  const [unlockSquad, setUnlockSquad] = useState<2 | 3 | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>(bossElement ? 'EFFECT' : 'POWER');
  const [filter, setFilter] = useState<ElementFilter>('ALL');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // 저장 안 된 편성이 없을 때만 서버 저장본으로 다시 맞춘다
  useEffect(() => {
    if (!dirty) setDraft(draftFromSaved(state.saved_slots));
  }, [state.saved_slots, dirty]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const unlocked = useMemo(() => [true, Boolean(state.unlocked['2']), Boolean(state.unlocked['3'])], [state.unlocked]);
  const characters = useMemo(
    () => (practice ? withPracticeElement(state.characters ?? [], bossElement, state.rules) : state.characters ?? []),
    [practice, state.characters, state.rules, bossElement],
  );
  const byId = useMemo(() => new Map(characters.map((c) => [c.character_id, c])), [characters]);
  const preview = useMemo(
    () => computeSquadPreview(characters, draft, unlocked, state.rules),
    [characters, draft, unlocked, state.rules],
  );
  const placement = useMemo(() => {
    const map = new Map<number, SlotRef>();
    draft.forEach((slots, squad) => slots.forEach((id, slot) => { if (id != null) map.set(id, { squad, slot }); }));
    return map;
  }, [draft]);
  const grid = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('ko-KR');
    const list = characters.filter((c) => {
      if (q && !c.name.toLocaleLowerCase('ko-KR').includes(q)) return false;
      if (filter === 'GOOD') return Number(c.element_bp) >= 11000;
      if (filter !== 'ALL') return c.primary_element === filter || c.secondary_element === filter;
      return true;
    });
    return list.sort((a, b) => {
      if (sort === 'NAME') return a.name.localeCompare(b.name, 'ko');
      if (sort === 'POWER') return Number(b.raid_power) - Number(a.raid_power) || a.name.localeCompare(b.name, 'ko');
      return effectivePower(b) - effectivePower(a) || a.name.localeCompare(b.name, 'ko');
    });
  }, [characters, filter, search, sort]);

  const change = (next: SquadDraft) => { setDraft(next); setDirty(true); setMessage(null); };

  const nextEmpty = (d: SquadDraft, squad: number, from: number): SlotRef | null => {
    for (let i = 1; i <= SQUAD_SIZE; i += 1) {
      const slot = (from + i) % SQUAD_SIZE;
      if (d[squad][slot] == null) return { squad, slot };
    }
    return null;
  };

  const selectSlot = (squad: number, slot: number) => {
    if (!unlocked[squad]) { setUnlockSquad(squad === 1 ? 2 : 3); return; }
    setActive({ squad, slot });
  };

  const removeAt = (squad: number, slot: number) => {
    const next = draft.map((s) => [...s]);
    next[squad][slot] = null;
    change(next);
    setActive({ squad, slot });
  };

  const pick = (characterId: number) => {
    let target = active && unlocked[active.squad] ? active : null;
    if (!target) {
      for (let s = 0; s < draft.length && !target; s += 1) {
        if (!unlocked[s]) continue;
        const slot = draft[s].findIndex((id) => id == null);
        if (slot >= 0) target = { squad: s, slot };
      }
    }
    if (!target) { setMessage({ tone: 'error', text: '빈 칸이 없어요. 바꿀 칸을 먼저 눌러 주세요.' }); return; }
    const next = draft.map((s) => [...s]);
    const from = placement.get(characterId);
    if (from && from.squad === target.squad && from.slot === target.slot) return;
    if (from) next[from.squad][from.slot] = null;
    next[target.squad][target.slot] = characterId;
    change(next);
    setActive(nextEmpty(next, target.squad, target.slot) ?? target);
  };

  /** 빈 칸만 공명력 순으로 채운다(속성은 보지 않음 — 전투 시작 때 자동으로 채워지는 방식과 같다) */
  const fillByPower = () => {
    const next = draft.map((s) => [...s]);
    const used = new Set(next.flat().filter((id): id is number => id != null));
    const pool = [...characters].sort((a, b) => Number(b.raid_power) - Number(a.raid_power));
    next.forEach((slots, squad) => {
      if (!unlocked[squad]) return;
      slots.forEach((id, slot) => {
        if (id != null) return;
        const p = pool.find((c) => !used.has(c.character_id));
        if (!p) return;
        used.add(p.character_id);
        next[squad][slot] = p.character_id;
      });
    });
    change(next);
  };

  const clearAll = () => {
    change(draft.map(() => Array.from({ length: SQUAD_SIZE }, () => null)));
    setActive({ squad: 0, slot: 0 });
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload = draft.map((slots, index) => (unlocked[index] ? slots : []));
      const result = await raidSquadRpc.save(supabase, payload);
      if (result.success === false) throw new Error(result.error);
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: ['raid-squad-state'] });
      setMessage({ tone: 'ok', text: '저장했어요! 다음 레이드 전투가 시작되는 순간 이 편성으로 출전합니다.' });
    } catch (cause) {
      setMessage({ tone: 'error', text: friendlySquadError(cause instanceof Error ? cause.message : '저장하지 못했어요.') });
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (dirty && !window.confirm('저장하지 않은 편성이 있어요. 저장하지 않고 나갈까요?')) return;
    onClose();
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0e1626] text-white">
      {/* 머리 */}
      <div className="flex flex-none flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <h3 className="text-base font-black text-yellow-100">{title}</h3>
        {practice ? (
          <label className="flex items-center gap-1 text-[11px] font-black text-cyan-100">
            상성 기준 보스
            <select
              value={bossElement ?? ''}
              onChange={(e) => onBossChange?.((e.target.value || null) as RaidElement | null)}
              className="rounded border border-cyan-300/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-black text-cyan-50"
            >
              <option value="">속성 없음 (공명력만)</option>
              {SQUAD_ELEMENTS.map((e) => <option key={e} value={e}>{SQUAD_ELEMENT_EMOJI[e]} {SQUAD_ELEMENT_LABELS[e]}</option>)}
            </select>
          </label>
        ) : bossElement ? (
          <span className="rounded-full border border-cyan-300/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-black text-cyan-100">보스 {SQUAD_ELEMENT_EMOJI[bossElement]} {SQUAD_ELEMENT_LABELS[bossElement]}</span>
        ) : null}
        <span className="hidden text-[11px] text-slate-400 sm:inline">유리 ×1.30 · 불리 ×0.85</span>
        <button type="button" onClick={close} className="ml-auto rounded border border-white/20 px-3 py-1 text-xs text-white">{closeLabel}</button>
      </div>
      {notice && <div className="flex-none border-b border-white/10 bg-cyan-500/5 px-3 py-1.5 text-[11px] font-bold text-cyan-100">{notice}</div>}

      {/* 위: 출전 명단 */}
      <div className="flex-none space-y-1.5 border-b border-white/10 bg-[#121c30] px-2 py-2 sm:px-3">
        {preview.squads.map((squad, i) => (
          <SquadRow
            key={squad.squadNo}
            index={i}
            squad={squad}
            draft={draft[i]}
            byId={byId}
            active={active}
            onSelect={selectSlot}
            onRemove={removeAt}
            onLocked={() => setUnlockSquad(i === 1 ? 2 : 3)}
          />
        ))}
      </div>

      {/* 도구 */}
      <div className="flex flex-none flex-wrap items-center gap-1.5 px-2 py-2 sm:px-3">
        {(['ALL', ...(bossElement ? ['GOOD'] : []), ...SQUAD_ELEMENTS] as ElementFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-black ${filter === f ? 'border-yellow-300 bg-yellow-500/25 text-yellow-50' : 'border-white/15 bg-black/30 text-slate-200'}`}
          >
            {f === 'ALL' ? '전체' : f === 'GOOD' ? '유리 속성' : `${SQUAD_ELEMENT_EMOJI[f]}${SQUAD_ELEMENT_LABELS[f]}`}
          </button>
        ))}
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] font-bold text-white">
          <option value="EFFECT">상성 적용 공격력순</option>
          <option value="POWER">공명력순</option>
          <option value="NAME">이름순</option>
        </select>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 편린 검색" className="min-w-[110px] flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white" />
        <button type="button" onClick={fillByPower} className="rounded border border-cyan-300/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-black text-cyan-100">빈칸 채우기</button>
        <button type="button" onClick={clearAll} className="rounded border border-white/15 bg-black/30 px-2 py-1 text-[11px] font-black text-slate-200">전체 비우기</button>
      </div>

      {/* 아래: 보유 편린 격자 */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 sm:px-3">
        <div className="mb-1 text-[11px] text-slate-400">
          {active && unlocked[active.squad] ? `S${active.squad + 1}의 ${active.slot + 1}번 칸에 넣을 편린을 고르세요.` : '위에서 칸을 고른 뒤 편린을 누르세요.'} · 보유 {characters.length}명
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(78px,1fr))] gap-1.5">
          {grid.map((c) => {
            const at = placement.get(c.character_id);
            return (
              <button
                key={c.character_id}
                type="button"
                onClick={() => pick(c.character_id)}
                className={`group relative aspect-[3/4] overflow-hidden rounded-md border text-left ${at ? 'border-yellow-300/80' : 'border-white/10 hover:border-cyan-300/70'}`}
                aria-label={`${c.name} ${multiplierLabel(c.element_bp)}`}
              >
                <SquadPortrait url={c.image_url} name={c.name} className={at ? 'opacity-45' : ''} />
                <span className={`absolute left-0.5 top-0.5 rounded px-1 font-mono text-[10px] font-black ${squadBadgeTone(c.element_bp)}`}>{multiplierLabel(c.element_bp)}</span>
                {at && <span className="absolute right-0.5 top-0.5 rounded bg-yellow-400 px-1 text-[10px] font-black text-black">S{at.squad + 1}</span>}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent px-1 pb-0.5 pt-4">
                  <span className="block truncate text-[10px] font-black leading-tight">{c.name}</span>
                  <span className="flex items-center justify-between text-[9px] leading-tight text-cyan-100">
                    <span>{elementChips(c)}</span>
                    <span className="font-mono">{formatPower(effectivePower(c))}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {grid.length === 0 && <p className="p-6 text-center text-xs text-slate-400">조건에 맞는 편린이 없어요.</p>}
      </div>

      {/* 바닥: 합계 + 저장 */}
      <Footer preview={preview} dirty={dirty} saving={saving} message={message} onSave={() => void save()} />

      {unlockSquad && <RaidSquadUnlockDialog squadNo={unlockSquad} state={state} onClose={() => setUnlockSquad(null)} />}
    </div>
  );
}

function SquadRow({ index, squad, draft, byId, active, onSelect, onRemove, onLocked }: {
  index: number;
  squad: SquadPreview['squads'][number];
  draft: (number | null)[];
  byId: Map<number, RaidSquadCharacter>;
  active: SlotRef | null;
  onSelect: (squad: number, slot: number) => void;
  onRemove: (squad: number, slot: number) => void;
  onLocked: () => void;
}) {
  if (!squad.unlocked) {
    return (
      <button type="button" onClick={onLocked} className="flex w-full items-center gap-2 rounded-md border border-dashed border-white/15 bg-black/25 px-2 py-3 text-left">
        <span className="w-14 flex-none text-center"><span className="block text-[10px] font-black text-slate-400">SQUAD {index + 1}</span><span className="text-xl">🔒</span></span>
        <span className="flex-1 text-center text-[12px] font-bold text-slate-400">잠긴 스쿼드 · 눌러서 해제 조건 보기</span>
      </button>
    );
  }
  return (
    <div className="flex items-stretch gap-1.5">
      <div className="flex w-14 flex-none flex-col items-center justify-center rounded-md bg-black/30 py-1">
        <span className="text-[10px] font-black text-yellow-100">SQUAD</span>
        <span className="text-lg font-black leading-none text-white">{index + 1}</span>
        <span className="mt-1 font-mono text-[10px] font-black text-emerald-200">{formatPower(squad.power)}</span>
      </div>
      <div className="grid flex-1 grid-cols-5 gap-1.5">
        {draft.map((id, slot) => {
          const chosen = id != null ? byId.get(id) ?? null : null;
          const member = squad.members.find((m) => m.slot === slot + 1);
          const shown = chosen ?? member?.character ?? null;
          const isActive = active?.squad === index && active.slot === slot;
          return (
            <div
              key={slot}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(index, slot)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(index, slot); }}
              className={`relative aspect-[4/5] max-h-[132px] cursor-pointer overflow-hidden rounded-md border-2 ${isActive ? 'border-yellow-300 shadow-[0_0_0_2px_rgba(253,224,71,0.35)]' : chosen ? 'border-yellow-300/40' : 'border-dashed border-white/20'} bg-black/30`}
              aria-label={chosen ? `${chosen.name} 칸` : `빈 칸 ${slot + 1}`}
            >
              {shown ? (
                <>
                  <SquadPortrait url={shown.image_url} name={shown.name} className={chosen ? '' : 'opacity-35 grayscale'} />
                  <span className={`absolute left-0.5 top-0.5 rounded px-1 font-mono text-[10px] font-black ${squadBadgeTone(shown.element_bp)}`}>{multiplierLabel(shown.element_bp)}</span>
                  {chosen ? (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onRemove(index, slot); }}
                      className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-[11px] font-black text-white"
                      aria-label={`${shown.name} 빼기`}
                    >✕</button>
                  ) : <span className="absolute right-0.5 top-0.5 rounded bg-cyan-500/80 px-1 text-[9px] font-black text-white">자동</span>}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/75 to-transparent px-1 pb-0.5 pt-4">
                    <span className="block truncate text-[11px] font-black leading-tight">{shown.name}</span>
                    <span className="block font-mono text-[9px] leading-tight text-cyan-100">{formatPower(effectivePower(shown))}</span>
                  </span>
                </>
              ) : (
                <span className="flex h-full w-full items-center justify-center text-2xl font-black text-white/30">+</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Footer({ preview, dirty, saving, message, onSave }: {
  preview: SquadPreview;
  dirty: boolean;
  saving: boolean;
  message: { tone: 'ok' | 'error'; text: string } | null;
  onSave: () => void;
}) {
  const change = preview.oldTapBase > 0 ? Math.round((preview.tapBase / preview.oldTapBase - 1) * 100) : 0;
  return (
    <div className="flex-none border-t border-white/10 bg-[#0a111d] px-3 py-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-[10px] text-yellow-100">최종 공격력</span>
            <span className="font-mono text-lg font-black text-emerald-200">{formatPower(preview.finalPower)}</span>
            <span className={`text-[11px] font-black ${change >= 0 ? 'text-emerald-200' : 'text-rose-200'}`}>예전 대비 {change >= 0 ? '+' : ''}{change}%</span>
          </div>
          <div className="truncate text-[10px] text-cyan-100">
            스쿼드 {formatPower(preview.squadPower)} × 보유 보너스 +{Math.round(preview.benchBonus * 100)}% (쉬는 편린 {preview.benchCount}명 · 1명당 +1%, 최대 30%) · 빈 칸은 전투 시작 때 공명력 순 자동
          </div>
          {message && <div className={`text-[11px] font-bold ${message.tone === 'ok' ? 'text-emerald-200' : 'text-red-200'}`}>{message.text}</div>}
        </div>
        <button type="button" disabled={saving || !dirty} onClick={onSave} className="flex-none rounded-card-md border border-yellow-300/70 bg-yellow-500/30 px-5 py-2.5 text-sm font-black text-yellow-50 disabled:opacity-50">
          {saving ? '저장 중...' : dirty ? '저장' : '저장됨'}
        </button>
      </div>
    </div>
  );
}
