// RAID_SQUAD_V1_20261212 — 스쿼드 편성판 (레이드 로비 팝업과 '스쿼드 편성' 페이지가 함께 쓴다)
// RAID_SQUAD_GRID_3X3_20261212 — 3×3 배치판(9칸 중 최대 5칸) + 스쿼드 탭 + 휴대폰용 전체 화면 편린 목록
// RAID_PASSIVE_V1_20261213 — 편린 역할 배지 · 패시브 설명과 범위 그림(PC: 오른쪽 칸 / 휴대폰: ⓘ 눌러 보기)
// SQUAD_LIGHT_20261222 — 렉 줄이기(작은 그림 · 바뀐 카드만 다시 그리기) + 편린을 누르면 그 자리에서 패시브 창 열기/닫기
//   칸 번호: 앞줄 1·2·3 / 가운데줄 4·5·6 / 뒷줄 7·8·9 (왼쪽부터)
//   칸 누르기 → 편린 누르기 → 패시브 창의 '넣기'로 넣기. 편린이 있는 칸을 누른 뒤 다른 칸을 누르면 자리 바꾸기. PC는 끌어다 놓기도 된다.
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import { friendlySquadError, raidSquadRpc, type RaidSquadCharacter, type RaidSquadState } from '@/lib/rpc/raid_squad_rpc';
import type { RaidPassive } from '@/lib/rpc/raid_passive_rpc';
import { squadThumbUrl } from './squadThumb';
import RaidSquadUnlockDialog from './RaidSquadUnlockDialog';
import RaidScarecrowSimulator from './RaidScarecrowSimulator'; // RAID_SCARECROW_V1_20261218
import type { SquadSimulation } from './raidSimRoom'; // RAID_SIM_ROOM_V1_20261224
import { ATTACK_TYPE_META, AttackTypeBadge, CLASS_STANDING_META, attackTypeOf, ClassPassiveBoardPanel, PassiveDetail, PassiveRoleBadge, computeClassStandings, computePassiveOverlaps, prospectiveStanding, useClassPassiveBoard, useRaidPassiveCatalog, type ClassStandingStatus } from './RaidPassiveView';
import {
  SQUAD_CELLS,
  SQUAD_ELEMENT_EMOJI,
  SQUAD_ELEMENT_LABELS,
  SQUAD_FILL_ORDER,
  SQUAD_ROW_LABELS,
  SQUAD_SIZE,
  computeSquadPreview,
  elementModsOf,
  withElementMods,
  countPlaced,
  draftFromSaved,
  effectivePower,
  formatPower,
  multiplierLabel,
  withPracticeElement,
  type SquadDraft,
  type SquadPreview,
} from './raidSquadModel';

type SortKey = 'EFFECT' | 'POWER' | 'NAME';
type ElementFilter = 'ALL' | 'GOOD' | RaidElement;
type Msg = { tone: 'ok' | 'warn' | 'error'; text: string } | null;
export const SQUAD_ELEMENTS: RaidElement[] = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];

export function squadBadgeTone(bp: number) {
  if (bp >= 11000) return 'bg-emerald-500/90 text-white';
  if (bp <= 9500) return 'bg-rose-600/90 text-white';
  return 'bg-black/70 text-slate-100';
}

export function SquadPortrait({ url, name, className = '' }: { url: string | null; name: string; className?: string }) {
  return url
    ? <img src={squadThumbUrl(url) ?? url} alt={name} loading="lazy" decoding="async" draggable={false} onError={(e) => { if (e.currentTarget.getAttribute('src') !== url) e.currentTarget.src = url; }} className={`h-full w-full object-cover object-top ${className}`} />
    : <span className={`flex h-full w-full items-center justify-center bg-gradient-to-b from-slate-600 to-slate-800 text-2xl ${className}`}>✦</span>;
}

function elementChips(c: RaidSquadCharacter) {
  const out: string[] = [];
  if (c.primary_element) out.push(`${SQUAD_ELEMENT_EMOJI[c.primary_element]}${c.primary_points ?? ''}`);
  if (c.secondary_element) out.push(`${SQUAD_ELEMENT_EMOJI[c.secondary_element]}${c.secondary_points ?? ''}`);
  return out.join(' ');
}

function useViewportWidth() {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

/** 칸 인덱스(0~8) → 칸 번호(1~9) */
const cellNo = (index: number) => index + 1;
const rowOf = (index: number) => SQUAD_ROW_LABELS[Math.floor(index / 3)];

// SQUAD_LIGHT_20261222 — 편린 카드 한 장. 자기 내용이 바뀔 때만 다시 그린다(예전엔 마우스만 움직여도 목록 전체를 다시 그림)
const SquadListCard = memo(function SquadListCard({ c, atSquad, atCell, passives, status, primaryMark, secondaryMark, unowned, mobile, open, popover, popoverAlign, onToggle, onHover, onDragChar }: {
  c: RaidSquadCharacter;
  atSquad: number | null;
  atCell: number | null;
  passives: RaidPassive[] | undefined;
  status: ClassStandingStatus | null;
  primaryMark: boolean;
  secondaryMark: boolean;
  /** RAID_SIM_ROOM_V1_20261224 — 시뮬레이션 룸에서 내가 아직 없는 편린 */
  unowned: boolean;
  mobile: boolean;
  open: boolean;
  popover: ReactNode;
  popoverAlign: string;
  onToggle: (id: number) => void;
  onHover: (id: number) => void;
  onDragChar: (id: number) => void;
}) {
  const at = atSquad != null && atCell != null;
  const t = attackTypeOf(passives);
  const meta = status ? CLASS_STANDING_META[status] : null;
  return (
    <div className={`relative ${open ? 'z-10' : ''}`} data-squad-card={c.character_id} onMouseEnter={() => { if (!mobile) onHover(c.character_id); }}>
      <button
        type="button"
        onClick={() => onToggle(c.character_id)}
        draggable={!mobile}
        onDragStart={() => onDragChar(c.character_id)}
        aria-expanded={open}
        className={`relative flex w-full flex-col overflow-hidden rounded-lg border bg-[#131d31] text-left ${open ? 'ring-2 ring-violet-300' : ''} ${at ? 'border-2 border-yellow-300' : 'border-white/10 hover:border-cyan-300/70'}`}
        aria-label={`${c.name} ${multiplierLabel(c.element_bp)}`}
      >
        {/* SQUAD_CARD_FILTER_20261215 — 그림 위엔 배지만, 이름·타입·속성은 그림 아래 세 줄 */}
        <span className="relative block aspect-[4/5] w-full overflow-hidden bg-[#1b2740]">
          <SquadPortrait url={c.image_url} name={c.name} className={at ? 'opacity-60' : ''} />
          <span className="absolute left-1 top-1 flex flex-col items-start gap-0.5">
            {unowned && <span className="rounded bg-fuchsia-700/95 px-1 text-[10px] font-black leading-[16px] text-white">미보유</span>}
            {at && <span className="rounded bg-yellow-400 px-1.5 text-[11px] font-black leading-[17px] text-black">S{atSquad + 1}·{cellNo(atCell)}번</span>}
            {Number(c.element_bp || 10000) !== 10000 && <span className={`rounded px-1 font-mono text-[11px] font-black leading-[16px] ${squadBadgeTone(c.element_bp)}`}>{multiplierLabel(c.element_bp)}</span>}
          </span>
          {meta && <span className={`absolute bottom-1 left-1 rounded-full px-1.5 text-[10px] font-black leading-[16px] ${meta.chip}`} title={`반 전체 효과: ${meta.short}`}>🌐{meta.icon}</span>}
        </span>
        <span className="flex flex-col gap-[3px] px-1.5 pb-1.5 pt-1">
          <span className="truncate text-[13px] font-black leading-tight">{c.name}</span>
          <span className="flex items-center gap-1">
            {t && <span className={`flex-none rounded px-1 text-[10px] font-black leading-[15px] ${t === 'PHYSICAL' ? 'bg-orange-400/20 text-orange-200' : 'bg-violet-400/20 text-violet-100'}`}>{ATTACK_TYPE_META[t].icon}{t === 'PHYSICAL' ? '물리' : '마법'}</span>}
            <PassiveRoleBadge passives={passives} />
          </span>
          <span className="flex items-center justify-between gap-1 text-[11px] leading-tight text-cyan-100">
            <span className="flex min-w-0 gap-1 whitespace-nowrap">
              {c.primary_element && <span className={primaryMark ? 'underline decoration-yellow-300 underline-offset-2' : ''}>{SQUAD_ELEMENT_EMOJI[c.primary_element]}{c.primary_points ?? ''}</span>}
              {c.secondary_element && <span className={secondaryMark ? 'underline decoration-yellow-300 underline-offset-2' : ''}>{SQUAD_ELEMENT_EMOJI[c.secondary_element]}{c.secondary_points ?? ''}</span>}
            </span>
            <span className="flex-none font-mono font-bold">{formatPower(effectivePower(c))}</span>
          </span>
        </span>
      </button>
      {passives && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggle(c.character_id); }}
          className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center"
          aria-label={`${c.name} 패시브 보기`}
        ><span className="flex h-5 w-5 items-center justify-center rounded-full border border-violet-200/70 bg-black/75 text-[11px] font-black text-violet-100">i</span></button>
      )}
      {popover && (
        <div data-squad-popover className={`absolute top-full mt-1 w-[360px] scroll-mb-3 rounded-xl border-2 border-violet-300/70 bg-[#141c30] p-3 shadow-[0_12px_32px_rgba(0,0,0,0.7)] ${popoverAlign}`}>{popover}</div>
      )}
    </div>
  );
});

// SQUAD_LIGHT_20261222 — 마우스를 올린 편린 번호. 이 값을 쓰는 '패시브 칸'만 다시 그리도록 화면 상태와 따로 둔다
function createHoverStore() {
  let id: number | null = null;
  const subs = new Set<() => void>();
  return {
    get: () => id,
    set: (next: number | null) => { if (next !== id) { id = next; subs.forEach((f) => f()); } },
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}
type HoverStore = ReturnType<typeof createHoverStore>;
function HoverPanel({ store, children }: { store: HoverStore; children: (id: number | null) => ReactNode }) {
  return <>{children(useSyncExternalStore(store.subscribe, store.get, store.get))}</>;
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
  simulation,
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
  /** RAID_SIM_ROOM_V1_20261224 — 시뮬레이션 룸(서버 저장·스쿼드 구매 없음) */
  simulation?: SquadSimulation;
}) {
  const queryClient = useQueryClient();
  const width = useViewportWidth();
  const mobile = width < 640;
  const cellPx = mobile ? Math.min(92, Math.floor((width - 56) / 3)) : width >= 1100 ? 104 : 92;
  const listCols = mobile ? 4 : width >= 900 ? 8 : 6;

  const [draft, setDraft] = useState<SquadDraft>(() => draftFromSaved(state.saved_slots));
  const [dirty, setDirty] = useState(false);
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<number | null>(SQUAD_FILL_ORDER[0] - 1);
  const [picker, setPicker] = useState(false);
  const [unlockSquad, setUnlockSquad] = useState<2 | 3 | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>(bossElement ? 'EFFECT' : 'POWER');
  const [filter, setFilter] = useState<ElementFilter>('ALL');
  // SQUAD_CARD_FILTER_20261215 — 공격 타입(물리·마법) 필터 · '주 속성만' 스위치
  const [atkFilter, setAtkFilter] = useState<'ALL' | 'PHYSICAL' | 'MAGIC'>('ALL');
  const [primaryOnly, setPrimaryOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ownFilter, setOwnFilter] = useState<'ALL' | 'OWNED' | 'MISSING'>('ALL'); // RAID_SIM_ROOM_V1_20261224
  const [message, setMessage] = useState<Msg>(null);
  const drag = useRef<{ kind: 'cell'; index: number } | { kind: 'char'; id: number } | null>(null);
  const passiveQuery = useRaidPassiveCatalog();
  const passivesOf = (id: number) => passiveQuery.data?.characters?.[String(id)];
  const battleEnabled = Boolean(passiveQuery.data?.battle_enabled);
  const [inspectId, setInspectId] = useState<number | null>(null);
  const [passiveSheet, setPassiveSheet] = useState(false);
  const [scarecrow, setScarecrow] = useState(false); // RAID_SCARECROW_V1_20261218
  const openPassive = (id: number) => { setInspectId(id); if (mobile) setPassiveSheet(true); };
  // SQUAD_LIGHT_20261222 — 목록에서 누른 편린의 패시브 창(다시 누르면 닫힘)
  const [openId, setOpenId] = useState<number | null>(null);
  const [hover] = useState(createHoverStore);
  const toggleCard = useCallback((id: number) => {
    if (mobile) { setInspectId(id); setPassiveSheet(true); return; }
    setOpenId((v) => (v === id ? null : id));
  }, [mobile]);
  const dragChar = useCallback((id: number) => { drag.current = { kind: 'char', id }; setOpenId(null); }, []);
  useEffect(() => {
    if (openId == null) return;
    document.querySelector('[data-squad-popover]')?.scrollIntoView({ block: 'nearest' });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId]);

  // 저장 안 된 편성이 없을 때만 서버 저장본으로 다시 맞춘다
  useEffect(() => {
    if (!dirty) setDraft(draftFromSaved(state.saved_slots));
  }, [state.saved_slots, dirty]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const unlocked = useMemo(() => [true, Boolean(state.unlocked['2']), Boolean(state.unlocked['3'])], [state.unlocked]);
  // SCARECROW_CONTEST_V1_20261224 — 우리 길드 최고 편성 불러오기
  const loadToken = useRef(simulation?.load?.token ?? 0);
  useEffect(() => {
    const load = simulation?.load;
    if (!load || load.token === loadToken.current) return;
    loadToken.current = load.token;
    setDraft(draftFromSaved(load.slots));
    setDirty(true);
    setCur(0);
    setSel(null);
    setMessage({ tone: 'ok', text: '우리 길드 최고 편성을 불러왔어요. 여기서 더 강하게 바꿔 보세요!' });
  }, [simulation?.load]);
  // RAID_SIM_ROOM_V1_20261224 — 조건을 바꿔 지금 보던 스쿼드가 닫히면 1번 스쿼드로 돌아간다
  useEffect(() => { if (simulation && !unlocked[cur]) { setCur(0); setSel(null); } }, [simulation, unlocked, cur]);
  const characters = useMemo(
    () => (practice ? withPracticeElement(state.characters ?? [], bossElement, state.rules) : state.characters ?? []),
    [practice, state.characters, state.rules, bossElement],
  );
  const byId = useMemo(() => new Map(characters.map((c) => [c.character_id, c])), [characters]);
  // RAID_SIM_ROOM_V1_20261224 — '내 조건'에서는 내가 가진(또는 배치한) 편린만 보유 보너스에 센다
  const roster = useMemo(
    () => {
      // RAID_PASSIVE_V2_20261226 — 백모롱·지오를 배치하면 상성 배율이 달라진다(서버 raid_squad_v1_compute 와 같은 규칙)
      const mods = elementModsOf(draft.flatMap((cells, i) => (unlocked[i] ? cells : [])).filter((id): id is number => id != null), (id) => passiveQuery.data?.characters?.[String(id)]);
      return withElementMods(simulation ? simulation.rosterFor(characters, draft, unlocked) : characters, bossElement, state.rules, mods);
    },
    [simulation, characters, draft, unlocked, bossElement, state.rules, passiveQuery.data],
  );
  const preview = useMemo(
    () => computeSquadPreview(roster, draft, unlocked, state.rules),
    [roster, draft, unlocked, state.rules],
  );
  const placement = useMemo(() => {
    const map = new Map<number, { squad: number; cell: number }>();
    draft.forEach((cells, squad) => cells.forEach((id, cell) => { if (id != null) map.set(id, { squad, cell }); }));
    return map;
  }, [draft]);
  const grid = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('ko-KR');
    const list = characters.filter((c) => {
      if (q && !c.name.toLocaleLowerCase('ko-KR').includes(q)) return false;
      if (simulation && ownFilter !== 'ALL' && simulation.ownedIds.has(c.character_id) !== (ownFilter === 'OWNED')) return false;
      if (atkFilter !== 'ALL' && attackTypeOf(passivesOf(c.character_id)) !== atkFilter) return false;
      if (filter === 'GOOD') return Number(c.element_bp) >= 11000;
      if (filter !== 'ALL') return primaryOnly ? c.primary_element === filter : c.primary_element === filter || c.secondary_element === filter;
      return true;
    });
    return list.sort((a, b) => {
      if (sort === 'NAME') return a.name.localeCompare(b.name, 'ko');
      if (sort === 'POWER') return Number(b.raid_power) - Number(a.raid_power) || a.name.localeCompare(b.name, 'ko');
      return effectivePower(b) - effectivePower(a) || a.name.localeCompare(b.name, 'ko');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characters, filter, search, sort, atkFilter, primaryOnly, passiveQuery.data, simulation, ownFilter]);

  const cells = draft[cur];
  const placedHere = countPlaced(cells);
  const full = placedHere >= SQUAD_SIZE;

  const firstEmpty = (d: SquadDraft, squad: number): number | null => {
    if (countPlaced(d[squad]) >= SQUAD_SIZE) return null;
    for (const no of SQUAD_FILL_ORDER) if (d[squad][no - 1] == null) return no - 1;
    return null;
  };
  const commit = (next: SquadDraft, msg: Msg = null) => { setDraft(next); setDirty(true); setMessage(msg); };
  const copy = () => draft.map((s) => [...s]);

  const switchSquad = (index: number) => {
    if (!unlocked[index] && simulation) { setMessage({ tone: 'warn', text: simulation.lockedText }); return; }
    if (!unlocked[index]) { setUnlockSquad(index === 1 ? 2 : 3); return; }
    setCur(index);
    setSel(firstEmpty(draft, index));
    setMessage(null);
  };

  const clickCell = (index: number) => {
    setInspectId(null);
    hover.set(null);
    // 편린이 있는 칸을 고른 상태에서 다른 칸을 누르면 자리 바꾸기
    if (sel != null && sel !== index && cells[sel] != null) {
      const next = copy();
      const moved = next[cur][sel];
      next[cur][sel] = next[cur][index];
      next[cur][index] = moved;
      commit(next, { tone: 'ok', text: `${cellNo(sel)}번 칸 ↔ ${cellNo(index)}번 칸 자리를 바꿨어요.` });
      setSel(null);
      return;
    }
    if (sel === index) { setSel(null); return; }
    if (cells[index] == null && full) {
      setSel(null);
      setMessage({ tone: 'warn', text: '이 스쿼드는 5명이 꽉 찼어요. 편린이 있는 칸을 눌러 자리를 옮기거나 빼 주세요.' });
      return;
    }
    setSel(index);
    setMessage(null);
    if (mobile && cells[index] == null) setPicker(true);
  };

  const removeAt = (index: number) => {
    const next = copy();
    next[cur][index] = null;
    commit(next);
    setSel(index);
  };

  const pick = (characterId: number, targetCell: number | null = sel) => {
    const target = targetCell ?? firstEmpty(draft, cur);
    if (target == null) {
      setMessage({ tone: 'warn', text: '5명이 꽉 찼어요. 바꿀 칸을 먼저 눌러 주세요.' });
      return;
    }
    const from = placement.get(characterId);
    if (from && from.squad === cur && from.cell === target) { setPicker(false); return; }
    const movingInside = from != null && from.squad === cur;
    if (cells[target] == null && !movingInside && full) {
      setMessage({ tone: 'warn', text: '5명이 꽉 찼어요. 바꿀 칸을 먼저 눌러 주세요.' });
      return;
    }
    const next = copy();
    if (from) next[from.squad][from.cell] = null;
    next[cur][target] = characterId;
    commit(next);
    setSel(firstEmpty(next, cur));
    setPicker(false);
  };

  /** 빈 칸을 공명력 순으로 채운다(속성 무시). 학생이 직접 누를 때만 — 전투 시작 때 자동으로 채우지는 않는다(SQUAD_NO_AUTOFILL_20261222) */
  const fillByPower = () => {
    const next = copy();
    const used = new Set(next.flat().filter((id): id is number => id != null));
    const pool = [...characters].sort((a, b) => Number(b.raid_power) - Number(a.raid_power));
    next.forEach((squadCells, squad) => {
      if (!unlocked[squad]) return;
      for (const no of SQUAD_FILL_ORDER) {
        if (countPlaced(squadCells) >= SQUAD_SIZE) break;
        if (squadCells[no - 1] != null) continue;
        const p = pool.find((c) => !used.has(c.character_id));
        if (!p) break;
        used.add(p.character_id);
        squadCells[no - 1] = p.character_id;
      }
    });
    commit(next);
    setSel(null);
  };

  const clearSquad = () => {
    const next = copy();
    next[cur] = Array.from({ length: SQUAD_CELLS }, () => null);
    commit(next);
    setSel(SQUAD_FILL_ORDER[0] - 1);
  };

  // RAID_SIM_ROOM_V1_20261224 — 실제로 저장해 둔 내 스쿼드에서 시작하기
  const loadMine = () => {
    if (!simulation) return;
    if (countPlaced(draft.flat()) > 0 && !window.confirm('지금 편성을 지우고 내 실제 스쿼드를 불러올까요?')) return;
    const next = draftFromSaved(simulation.mySlots);
    const lost = state.preview ? state.preview.squads.flatMap((s) => s.members).some((m) => !byId.has(m.character_id)) : false;
    commit(next, { tone: 'ok', text: `내 실제 스쿼드를 불러왔어요.${lost ? ' (미니 엘리제아는 이곳에서 쓸 수 없어 뺐어요)' : ''}` });
    setSel(firstEmpty(next, cur));
  };

  const save = async () => {
    if (saving) return;
    if (simulation) {
      const ok = simulation.onSave(draft);
      if (ok) setDirty(false);
      setMessage(ok ? { tone: 'ok', text: '목표 스쿼드로 저장했어요. 이 기기에서 다시 열면 그대로 보여요. (실제 출전 편성은 바뀌지 않아요)' } : { tone: 'error', text: '이 브라우저에는 저장할 수 없어요.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const payload = draft.map((squadCells, index) => (unlocked[index] ? squadCells : []));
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

  // ── 끌어다 놓기 (PC) ──
  const onDropCell = (event: DragEvent, index: number) => {
    event.preventDefault();
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'cell') {
      if (d.index === index) return;
      const next = copy();
      const moved = next[cur][d.index];
      next[cur][d.index] = next[cur][index];
      next[cur][index] = moved;
      commit(next, { tone: 'ok', text: `${cellNo(d.index)}번 칸 ↔ ${cellNo(index)}번 칸 자리를 바꿨어요.` });
      setSel(null);
    } else {
      pick(d.id, index);
    }
  };

  // RAID_SQUAD_NO_DOWNSIDE_20261212: '예전 대비 -%' 대신, 열 수 있는 다음 스쿼드가 있으면 얼마나 강해지는지만 보여 준다
  const upgrade = useMemo(() => {
    if (simulation) return null; // RAID_SIM_ROOM_V1_20261224 — 연습 화면에서는 구매 안내를 하지 않는다
    const info2 = state.unlock_info?.squad2;
    const info3 = state.unlock_info?.squad3;
    const squadNo: 2 | 3 | null = info2 && !info2.owned && info2.eligible ? 2 : info3 && !info3.owned && info3.eligible ? 3 : null;
    if (!squadNo || preview.finalPower <= 0) return null;
    const nextUnlocked = [true, squadNo === 2 ? true : unlocked[1], squadNo === 3 ? true : unlocked[2]];
    const next = computeSquadPreview(characters, draft, nextUnlocked, state.rules);
    const gain = Math.round((next.finalPower / preview.finalPower - 1) * 100);
    return gain > 0 ? { squadNo, gain } : null;
  }, [state.unlock_info, preview.finalPower, unlocked, characters, draft, state.rules, simulation]);

  const squadView = preview.squads[cur];
  const shownAt = (index: number) => squadView.members.find((m) => m.slot === cellNo(index)) ?? null;
  // RAID_PASSIVE_V1_OVERLAP_20261214: 같은 패시브 겹침(가장 센 것 1개만 효과)
  const catalogData = passiveQuery.data;
  const overlapSquads = useMemo(() => preview.squads.filter((sq) => sq.unlocked).map((sq) => ({
    squadNo: sq.squadNo,
    members: sq.members.map((m) => ({ slot: m.slot, character: m.character, power: effectivePower(m.character) })),
  })), [preview]);
  const overlaps = useMemo(() => computePassiveOverlaps(
    overlapSquads,
    (id) => catalogData?.characters?.[String(id)],
    catalogData?.overlap_rules,
  ), [overlapSquads, catalogData]);
  // RAID_CLASS_PASSIVE_BOARD_20261214: 우리 반 별자리 — 반 전체 효과가 반에서 가장 센지(✨) 아닌지(🌑)
  // SIM_ROOM_LIGHT_20261224 — '모두 같은 조건'에서는 쓰지 않는 값이라 서버에 묻지 않는다(반 전체 편성을 계산하는 무거운 요청)
  const classBoardQuery = useClassPassiveBoard(simulation?.mode !== 'FAIR');
  const classBoard = simulation?.mode === 'FAIR' ? null : classBoardQuery.data; // RAID_SIM_ROOM_V1_20261224: 모두 같은 조건에서는 반 친구 효과를 뺀다
  const classStandings = useMemo(() => computeClassStandings(
    overlapSquads,
    (id) => catalogData?.characters?.[String(id)],
    classBoard,
  ), [overlapSquads, catalogData, classBoard]);
  const standingAt = (squadNo: number, slot: number) => {
    const list = classStandings.filter((st) => st.squadNo === squadNo && st.slot === slot);
    if (list.length === 0) return null;
    return list.find((st) => st.status === 'BEST' || st.status === 'EMPTY' || st.status === 'TIE') ?? list[0];
  };
  const prospective = useMemo(
    () => new Map(characters.map((c) => [c.character_id, prospectiveStanding(catalogData?.characters?.[String(c.character_id)], classBoard)])),
    [characters, catalogData, classBoard],
  );
  const standingsOfChar = (id: number) => classStandings.filter((st) => st.characterId === id);
  const overlapAt = (squadNo: number, slot: number) => overlaps.filter((o) => o.squadNo === squadNo && o.slot === slot);
  const overlapsOfChar = (id: number) => overlaps.filter((o) => o.characterId === id);
  const selChar = sel != null && cells[sel] != null ? byId.get(cells[sel] as number) ?? null : null;
  const inspectChar = (inspectId != null ? byId.get(inspectId) : null) ?? selChar;
  // SQUAD_LIGHT_20261222 — 패시브 창 안의 넣기/빼기 단추 (넣는 규칙은 예전 '편린 누르기'와 같은 pick)
  const placeButtons = (c: RaidSquadCharacter, done: () => void) => {
    const at = placement.get(c.character_id);
    const target = sel ?? firstEmpty(draft, cur);
    const here = at != null && at.squad === cur && at.cell === target;
    const replaced = target != null && cells[target] != null && !here ? byId.get(cells[target] as number) : null;
    return (
      <div className="flex flex-wrap gap-1.5">
        {simulation && !simulation.ownedIds.has(c.character_id) && <div className="w-full text-[11px] font-bold text-fuchsia-200">아직 없는 편린이에요 · {simulation.priceLabel(c.character_id)}</div>}
        {!here && (
          <button type="button" disabled={target == null} onClick={() => { pick(c.character_id); done(); }} className="min-w-0 flex-1 truncate rounded-lg border border-yellow-300/70 bg-yellow-500/30 px-2 py-2 text-[12px] font-black text-yellow-50 disabled:opacity-50">
            {target == null ? '꽉 찼어요 · 바꿀 칸을 먼저 눌러 주세요' : `${cellNo(target)}번 칸에 ${at ? '옮기기' : '넣기'}${replaced ? ` (${replaced.name} 대신)` : ''}`}
          </button>
        )}
        {at && at.squad === cur && (
          <button type="button" onClick={() => { removeAt(at.cell); done(); }} className="flex-none rounded-lg border border-rose-300/50 bg-rose-500/15 px-3 py-2 text-[12px] font-black text-rose-100">빼기</button>
        )}
      </div>
    );
  };
  const passivePopover = (c: RaidSquadCharacter) => (
    <>
      <div className="mb-2 flex items-center gap-2">
        <div className="min-w-0 truncate text-[13px] font-black text-violet-50">✨ {c.name}의 패시브</div>
        <button type="button" onClick={() => setOpenId(null)} className="ml-auto flex-none rounded border border-white/20 px-2 py-0.5 text-xs text-white" aria-label="패시브 창 닫기">✕</button>
      </div>
      <div className="mb-2">{placeButtons(c, () => setOpenId(null))}</div>
      <PassiveDetail name={c.name} passives={passivesOf(c.character_id)} battleEnabled={battleEnabled} overlaps={overlapsOfChar(c.character_id)} classStandings={standingsOfChar(c.character_id)} classBoard={classBoard} />
    </>
  );
  const msgTone = (m: Msg) => (m?.tone === 'ok' ? 'text-emerald-200' : m?.tone === 'warn' ? 'text-amber-200' : 'text-red-200');

  const board = (
    <div className="flex flex-none flex-col items-center">
      <div className="mb-1 text-[10px] font-black tracking-[0.2em] text-rose-200/80">▲ 보스 방향</div>
      <div className="flex gap-1.5">
        <div className="flex flex-col gap-1.5">
          {SQUAD_ROW_LABELS.map((label) => (
            <div key={label} className="flex w-4 items-center justify-center text-[10px] font-black text-slate-400 [writing-mode:vertical-rl]" style={{ height: cellPx }}>{label}</div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {cells.map((id, index) => {
            const manual = id != null ? byId.get(id) ?? null : null;
            const member = shownAt(index);
            const shown = manual ?? member?.character ?? null;
            const active = sel === index;
            const ring = active
              ? 'border-yellow-300 shadow-[0_0_0_3px_rgba(253,224,71,0.35)]'
              : manual ? 'border-yellow-300/45' : shown ? 'border-dashed border-cyan-300/30' : 'border-dashed border-white/15';
            return (
              <div
                key={index}
                role="button"
                tabIndex={0}
                onClick={() => clickCell(index)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') clickCell(index); }}
                draggable={Boolean(manual) && !mobile}
                onDragStart={() => { drag.current = { kind: 'cell', index }; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDropCell(e, index)}
                className={`relative cursor-pointer overflow-hidden rounded-lg border-2 bg-black/35 ${ring}`}
                style={{ width: cellPx, height: cellPx }}
                aria-label={shown ? `${cellNo(index)}번 칸 ${shown.name}` : `${cellNo(index)}번 칸 비어 있음`}
              >
                {shown ? (
                  <>
                    <SquadPortrait url={shown.image_url} name={shown.name} className={manual ? '' : 'opacity-35 grayscale'} />
                    <span className="absolute left-1 top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-black/80 px-1 text-[11px] font-black text-yellow-200 ring-1 ring-yellow-300/60">{cellNo(index)}</span>
                    {(() => {
                      const st = standingAt(squadView.squadNo, cellNo(index));
                      if (!st) return null;
                      const meta = CLASS_STANDING_META[st.status];
                      return <span className={`absolute right-1 top-7 rounded px-1 text-[9px] font-black leading-[14px] ${meta.chip}`} title={`반 전체 효과: ${meta.short}`}>🌐{meta.icon}</span>;
                    })()}
                    {simulation && !simulation.ownedIds.has(shown.character_id) && (
                      <span className="absolute left-7 top-1 rounded bg-fuchsia-700/95 px-1 text-[9px] font-black leading-[18px] text-white">미보유</span>
                    )}
                    {overlapAt(squadView.squadNo, cellNo(index)).length > 0 && (
                      <span className="absolute left-1 top-7 rounded bg-amber-400/95 px-1 text-[9px] font-black leading-[14px] text-black" title="같은 패시브가 더 센 편린이 있어 이 편린의 패시브는 효과가 없어요">겹침</span>
                    )}
                    {manual ? (
                      !mobile && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); removeAt(index); }}
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-[11px] font-black text-white"
                          aria-label={`${shown.name} 빼기`}
                        >✕</button>
                      )
                    ) : <span className="absolute right-1 top-1 rounded bg-cyan-600/85 px-1 text-[9px] font-black text-white">자동</span>}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/75 to-transparent px-1.5 pb-1 pt-5">
                      <span className="flex items-center gap-0.5 truncate text-[11px] font-black leading-tight"><AttackTypeBadge passives={passivesOf(shown.character_id)} /><PassiveRoleBadge passives={passivesOf(shown.character_id)} /><span className="truncate">{shown.name}</span></span>
                      <span className="flex items-center justify-between gap-1 text-[10px] leading-tight">
                        <span className="font-mono text-cyan-100">{formatPower(effectivePower(shown))}</span>
                        <span className={`rounded px-0.5 font-mono text-[9px] font-black ${squadBadgeTone(shown.element_bp)}`}>{multiplierLabel(shown.element_bp)}</span>
                      </span>
                    </span>
                  </>
                ) : (
                  <span className={`flex h-full w-full flex-col items-center justify-center ${full ? 'text-white/15' : 'text-white/35'}`}>
                    <span className="text-2xl font-black leading-none">{cellNo(index)}</span>
                    <span className="mt-0.5 text-[10px] font-bold">{full ? '' : '+ 비어 있음'}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // SQUAD_CARD_FILTER_20261215 — 속성 칩 · 공격 타입 · 주 속성만 · 보는 수
  const filterActive = filter !== 'ALL' || atkFilter !== 'ALL' || primaryOnly || search.trim() !== '' || ownFilter !== 'ALL';
  const filterSummary = [
    filter === 'GOOD' ? '유리 속성' : filter !== 'ALL' ? `${primaryOnly ? '주 속성 ' : ''}${SQUAD_ELEMENT_LABELS[filter]} 속성` : '',
    atkFilter !== 'ALL' ? (atkFilter === 'PHYSICAL' ? '👊 물리' : '🪄 마법') : '',
    search.trim() ? `"${search.trim()}"` : '',
    ownFilter === 'OWNED' ? '내가 가진 편린' : ownFilter === 'MISSING' ? '아직 없는 편린' : '',
  ].filter(Boolean).join(' + ') || '모든 편린';
  const resetFilters = () => { setFilter('ALL'); setAtkFilter('ALL'); setPrimaryOnly(false); setSearch(''); setOwnFilter('ALL'); };
  const toolbar = (
    <div className="flex flex-col gap-1.5">
      <div className={`flex gap-1.5 ${mobile ? '-mx-1 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]' : 'flex-wrap'}`}>
        {(['ALL', ...(bossElement ? ['GOOD'] : []), ...SQUAD_ELEMENTS] as ElementFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`flex-none rounded-full border px-3 py-1.5 text-[12px] font-black ${filter === f ? 'border-yellow-300 bg-yellow-500/25 text-yellow-50' : 'border-white/15 bg-black/30 text-slate-200'}`}
          >
            {f === 'ALL' ? '전체' : f === 'GOOD' ? '유리 속성' : `${SQUAD_ELEMENT_EMOJI[f]} ${SQUAD_ELEMENT_LABELS[f]}`}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="공격 타입" className="flex rounded-lg border border-white/15 bg-black/40 p-0.5">
          {([['ALL', '전체'], ['PHYSICAL', `${ATTACK_TYPE_META.PHYSICAL.icon} 물리`], ['MAGIC', `${ATTACK_TYPE_META.MAGIC.icon} 마법`]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={atkFilter === k}
              onClick={() => setAtkFilter(k)}
              className={`rounded-md px-2.5 py-1 text-[12px] font-black ${atkFilter === k ? 'bg-slate-600 text-white' : 'text-slate-400'}`}
            >{label}</button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={primaryOnly}
          onClick={() => setPrimaryOnly((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12px] font-black ${primaryOnly ? 'text-yellow-100' : 'text-slate-300'}`}
          title="켜면 속성 칩이 주 속성만 봐요"
        >
          <span className={`relative h-[18px] w-8 flex-none rounded-full border border-white/20 ${primaryOnly ? 'bg-yellow-600' : 'bg-slate-800'}`}>
            <span className={`absolute top-[2px] h-3 w-3 rounded-full bg-white transition-all ${primaryOnly ? 'left-[16px]' : 'left-[2px]'}`} />
          </span>
          주 속성만
        </button>
        {simulation && (
          <select aria-label="보유 여부" value={ownFilter} onChange={(e) => setOwnFilter(e.target.value as 'ALL' | 'OWNED' | 'MISSING')} className="rounded border border-fuchsia-300/40 bg-black/40 px-2 py-1 text-[12px] font-bold text-white">
            <option value="ALL">모든 편린</option>
            <option value="OWNED">내가 가진 편린</option>
            <option value="MISSING">아직 없는 편린</option>
          </select>
        )}
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded border border-white/15 bg-black/40 px-2 py-1 text-[12px] font-bold text-white">
          <option value="EFFECT">상성 적용 공격력순</option>
          <option value="POWER">공명력순</option>
          <option value="NAME">이름순</option>
        </select>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 편린 검색" className="min-w-[100px] flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[12px] text-white" />
      </div>
      <div className="flex min-h-[24px] items-center justify-between gap-2 text-[12px] text-slate-400">
        <span className="truncate"><b className="text-slate-100">{grid.length}명</b> 보는 중 · {filterSummary}</span>
        {filterActive && (
          <button type="button" onClick={resetFilters} className="flex-none rounded border border-white/15 px-2 py-0.5 text-[12px] font-black text-yellow-200">필터 풀기</button>
        )}
      </div>
    </div>
  );

  const list = (cols: number) => (
    <>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {grid.map((c, index) => {
          const at = placement.get(c.character_id);
          return (
            <SquadListCard
              key={c.character_id}
              c={c}
              atSquad={at?.squad ?? null}
              atCell={at?.cell ?? null}
              passives={passivesOf(c.character_id)}
              status={(at ? standingsOfChar(c.character_id)[0]?.status : null) ?? prospective.get(c.character_id) ?? null}
              primaryMark={filter === c.primary_element}
              secondaryMark={filter === c.secondary_element && !primaryOnly}
              unowned={simulation ? !simulation.ownedIds.has(c.character_id) : false}
              mobile={mobile}
              open={openId === c.character_id}
              popover={!mobile && openId === c.character_id ? passivePopover(c) : null}
              popoverAlign={index % cols < cols / 2 - 1 ? 'left-0' : index % cols >= cols / 2 + 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'}
              onToggle={toggleCard}
              onHover={hover.set}
              onDragChar={dragChar}
            />
          );
        })}
      </div>
      {grid.length === 0 && <p className="p-6 text-center text-xs text-slate-400">조건에 맞는 편린이 없어요.</p>}
    </>
  );

  const selHint = sel == null
    ? '칸을 눌러 고르세요.'
    : selChar
      ? `${cellNo(sel)}번 칸(${rowOf(sel)}) 선택 · 아래 편린을 눌러 '넣기'를 하면 교체, 다른 칸을 누르면 자리 바꾸기`
      : `${cellNo(sel)}번 칸(${rowOf(sel)})에 넣을 편린을 고르세요.`;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0e1626] text-white">
      {/* 머리 */}
      <div className="flex flex-none flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <h3 className="text-base font-black text-yellow-100">{title}</h3>
        {practice ? (
          <label className="flex items-center gap-1 text-[11px] font-black text-cyan-100">
            {mobile ? '보스' : '상성 기준 보스'}
            <select
              value={bossElement ?? ''}
              disabled={Boolean(simulation?.contest)}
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
        {!mobile && <span className="text-[11px] text-slate-400">유리 ×1.30 · 불리 ×0.85</span>}
        <button type="button" onClick={close} className="ml-auto rounded border border-white/20 px-3 py-1 text-xs text-white">{closeLabel}</button>
      </div>
      {notice && !mobile && <div className="flex-none border-b border-white/10 bg-cyan-500/5 px-3 py-1.5 text-[11px] font-bold text-cyan-100">{notice}</div>}

      {!mobile ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* SQUAD_DESKTOP_SCROLL_20261218: 위 배치판과 아래 편린 목록이 한 화면처럼 같이 스크롤돼요 */}
          {/* 위: 스쿼드 탭 · 배치판 · 요약 */}
          <div className="flex-none border-b border-white/10 bg-[#121c30] px-3 py-3">
            <div className="flex items-stretch gap-4">
              <div className="flex w-[92px] flex-none flex-col gap-1.5">
                {preview.squads.map((squad, i) => (
                  <button
                    key={squad.squadNo}
                    type="button"
                    onClick={() => switchSquad(i)}
                    className={`rounded-lg border px-2 py-2 text-center ${!squad.unlocked ? 'border-white/10 bg-black/25 text-slate-500' : cur === i ? 'border-yellow-300 bg-yellow-500/15 text-yellow-50 shadow-[0_0_0_2px_rgba(253,224,71,0.25)]' : 'border-white/15 bg-black/30 text-slate-200 hover:border-yellow-300/50'}`}
                  >
                    <div className="text-[10px] font-black tracking-wider">SQUAD</div>
                    <div className="text-xl font-black leading-none">{i + 1}</div>
                    <div className={`mt-1 font-mono text-[10px] font-black ${squad.unlocked ? 'text-emerald-200' : ''}`}>{squad.unlocked ? formatPower(squad.power) : '🔒 잠김'}</div>
                    {squad.unlocked && <div className="text-[9px] text-slate-400">{countPlaced(draft[i])}/5명 배치</div>}
                  </button>
                ))}
              </div>
              {board}
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-black text-yellow-100">SQUAD {cur + 1} 공격력</span>
                    <span className={`text-[11px] ${placedHere === 0 ? 'font-bold text-amber-300' : 'text-slate-400'}`}>{placedHere}/5명 배치{placedHere === 0 ? ' · 비어 있으면 출전하지 않아요' : ''}</span>
                  </div>
                  <div className="font-mono text-2xl font-black text-emerald-200">{formatPower(squadView.power)}</div>
                  <div className="mt-1 text-[11px] text-cyan-100">{selHint}</div>
                  {message && <div className={`mt-1 text-[11px] font-bold ${msgTone(message)}`}>{message.text}</div>}
                </div>
                <div className="max-h-[220px] overflow-y-auto rounded-lg border border-violet-300/30 bg-violet-500/5 p-3 text-[11px] leading-relaxed text-violet-100">
                  <HoverPanel store={hover}>{(hoverId) => {
                    const inspectChar = (hoverId != null ? byId.get(hoverId) : null) ?? selChar;
                    return inspectChar ? (
                    <>
                      <div className="mb-1.5 text-[12px] font-black text-violet-50">✨ {inspectChar.name}의 패시브</div>
                      <PassiveDetail name={inspectChar.name} passives={passivesOf(inspectChar.character_id)} battleEnabled={battleEnabled} overlaps={overlapsOfChar(inspectChar.character_id)} classStandings={standingsOfChar(inspectChar.character_id)} classBoard={classBoard} compact />
                    </>
                  ) : (
                    <>
                      <div className="font-black">✨ 패시브 효과</div>
                      <div className="text-violet-200/80">편린에 마우스를 올리거나 칸을 누르면 패시브와 효과 범위 그림이 여기에 보여요. 🌐 표시는 반 친구 모두를 돕는 효과예요.</div>
                      <div className="mt-1 text-violet-200/80">👊 물리 대미지 · 🪄 마법 대미지 · <b className="text-amber-200">겹침</b> = 같은 패시브가 더 센 편린이 있어 효과 없음{overlaps.length > 0 ? ` (지금 ${overlaps.length}개)` : ''}</div>
                      <div className="mt-1 text-violet-200/80">🌐✨ = 반 전체 효과가 반에서 가장 세서 켜짐 · 🌐🌑 = 반에 더 센 친구가 있어 꺼짐 (아래 '우리 반 별자리'에서 누가 맡았는지 볼 수 있어요)</div>
                    </>
                  );
                  }}</HoverPanel>
                </div>
                {simulation?.mode !== 'FAIR' && <ClassPassiveBoardPanel board={classBoard} standings={classStandings} loading={classBoardQuery.isLoading} collapsible />}
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={simulation ? loadMine : fillByPower} className="rounded border border-cyan-300/40 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-black text-cyan-100">{simulation ? '내 스쿼드 불러오기' : '빈칸 채우기'}</button>
                  <button type="button" onClick={clearSquad} className="rounded border border-white/15 bg-black/30 px-2.5 py-1.5 text-[11px] font-black text-slate-200">이 스쿼드 비우기</button>
                </div>
              </div>
            </div>
          </div>
          <div className="sticky top-0 z-20 border-b border-white/10 bg-[#0e1626] px-3 py-2">
            {toolbar}
            {message && <div className={`mt-1 text-[11px] font-bold ${msgTone(message)}`}>{message.text}</div>}
          </div>
          <div className="px-3 pb-3 pt-2">
            <div className="mb-1 text-[11px] text-slate-400">{simulation ? '모든 편린' : '보유'} {characters.length}명 · 편린을 누르면 패시브가 바로 열려요(다시 누르면 닫혀요). 거기서 '넣기'를 누르거나, 칸으로 끌어다 놓으세요. · 👊 물리 · 🪄 마법</div>
            {list(listCols)}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* 휴대폰: 가로 탭 · 작은 배치판 · 목록 — 배치판과 목록이 한 화면처럼 같이 스크롤돼요 (SQUAD_MOBILE_SCROLL_20261214) */}
          <div className="grid flex-none grid-cols-3 gap-1 px-2 pt-2">
            {preview.squads.map((squad, i) => (
              <button
                key={squad.squadNo}
                type="button"
                onClick={() => switchSquad(i)}
                className={`rounded-md border px-1 py-1.5 text-center ${!squad.unlocked ? 'border-white/10 bg-black/25 text-slate-500' : cur === i ? 'border-yellow-300 bg-yellow-500/15 text-yellow-50' : 'border-white/15 bg-black/30 text-slate-200'}`}
              >
                <div className="text-[11px] font-black">SQUAD {i + 1}{squad.unlocked ? '' : ' 🔒'}</div>
                <div className={`font-mono text-[10px] ${squad.unlocked ? 'text-emerald-200' : ''}`}>{squad.unlocked ? `${formatPower(squad.power)} · ${countPlaced(draft[i])}/5` : '잠김'}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-none justify-center px-2 pt-2">{board}</div>
          <div className={`flex-none px-2 pt-1 text-center text-[11px] ${message ? msgTone(message) : 'text-cyan-100'}`}>
            {message ? message.text : <>SQUAD {cur + 1} 공격력 <b className="font-mono text-emerald-200">{formatPower(squadView.power)}</b> · 빈 칸을 누르면 편린 목록이 열려요</>}
          </div>
          {sel != null && selChar && (
            <div className="flex flex-none items-center gap-1.5 px-2 pt-1">
              <span className="text-[11px] text-cyan-100">{cellNo(sel)}번 칸:</span>
              <button type="button" onClick={() => setPicker(true)} className="rounded border border-cyan-300/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-black text-cyan-100">교체</button>
              <button type="button" onClick={() => removeAt(sel)} className="rounded border border-rose-300/40 bg-rose-500/10 px-2 py-1 text-[11px] font-black text-rose-100">빼기</button>
              {passivesOf(selChar.character_id) && (
                <button type="button" onClick={() => openPassive(selChar.character_id)} className="rounded border border-violet-300/40 bg-violet-500/10 px-2 py-1 text-[11px] font-black text-violet-100">✨ 패시브</button>
              )}
              <span className="text-[10px] text-slate-400">다른 칸을 누르면 자리 바꾸기</span>
            </div>
          )}
          <div className="flex flex-none items-center gap-1.5 px-2 pt-1">
            <button
              type="button"
              onClick={() => { if (sel == null || cells[sel] != null) setSel(firstEmpty(draft, cur)); setPicker(true); }}
              className="flex-1 rounded-md border border-yellow-300/50 bg-yellow-500/15 py-2 text-[12px] font-black text-yellow-100"
            >📋 편린 목록 열기 ({characters.length}명)</button>
            <button type="button" onClick={simulation ? loadMine : fillByPower} className="rounded-md border border-cyan-300/40 bg-cyan-500/10 px-2 py-2 text-[11px] font-black text-cyan-100">{simulation ? '내 스쿼드 불러오기' : '빈칸 채우기'}</button>
          </div>
          <div className="px-2 py-2">
            <div className="mb-1 text-[11px] text-slate-400">{simulation ? '모든 편린' : '보유'} {characters.length}명 · 위에서 칸을 고르고, 편린을 눌러 패시브를 본 뒤 '넣기'를 눌러요.</div>
            <div className="mb-1 text-[10px] text-slate-400">👊 물리 · 🪄 마법 · <b className="text-amber-200">겹침</b> = 같은 패시브가 더 센 편린이 있어 효과 없음{overlaps.length > 0 ? ` (지금 ${overlaps.length}개)` : ''} · 🌐✨ 반 전체 효과 켜짐 · 🌐🌑 꺼짐</div>
            {simulation?.mode !== 'FAIR' && <div className="mb-2"><ClassPassiveBoardPanel board={classBoard} standings={classStandings} loading={classBoardQuery.isLoading} collapsible /></div>}
            <div className="mb-2">{toolbar}</div>
            {list(3)}
          </div>
        </div>
      )}

      {/* 바닥: 합계 + 저장 */}
      {simulation?.renderStrip(draft, unlocked)}
      <Footer simulation={Boolean(simulation)} preview={preview} rules={state.rules} dirty={dirty} saving={saving} onSave={() => void save()} upgrade={upgrade} onUpgrade={(n) => setUnlockSquad(n)} onScarecrow={() => setScarecrow(true)} />

      {/* RAID_SCARECROW_V1_20261218: 허수아비 시뮬레이터 (저장 전 편성으로도 바로 때려 볼 수 있어요) */}
      {scarecrow && (
        <RaidScarecrowSimulator
          key={simulation?.historyKey ?? 'NORMAL'}
          characters={simulation ? simulation.rosterFor(state.characters ?? [], draft, unlocked) : state.characters ?? []}
          draft={draft}
          unlocked={unlocked}
          rules={state.rules}
          defaultElement={bossElement}
          classBoard={classBoard}
          simulation={simulation}
          onClose={() => setScarecrow(false)}
        />
      )}

      {/* 휴대폰: 전체 화면 편린 목록 */}
      {mobile && picker && (
        <div className="absolute inset-0 z-40 flex flex-col bg-[#0e1626]">
          <div className="flex flex-none items-center gap-2 border-b border-white/10 px-3 py-2">
            <button type="button" onClick={() => setPicker(false)} className="rounded border border-white/20 px-2.5 py-1 text-xs text-white">← 배치판</button>
            <div className="text-[13px] font-black text-yellow-100">SQUAD {cur + 1}{sel != null ? ` · ${cellNo(sel)}번 칸` : ''}</div>
          </div>
          <div className="flex-none px-2 py-2">
            {toolbar}
            {message && <div className={`mt-1 text-[11px] font-bold ${msgTone(message)}`}>{message.text}</div>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">{list(3)}</div>
        </div>
      )}

      {/* 휴대폰: 패시브 보기 */}
      {mobile && passiveSheet && inspectChar && (
        <div className="absolute inset-0 z-50 flex items-end bg-black/60" onClick={() => setPassiveSheet(false)}>
          <div className="max-h-[80%] w-full overflow-y-auto rounded-t-2xl border-t border-violet-300/40 bg-[#141c30] p-3" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center gap-2">
              <div className="text-[13px] font-black text-violet-50">✨ {inspectChar.name}의 패시브</div>
              <button type="button" onClick={() => setPassiveSheet(false)} className="ml-auto rounded border border-white/20 px-2.5 py-1 text-xs text-white">닫기</button>
            </div>
            <div className="mb-2">{placeButtons(inspectChar, () => setPassiveSheet(false))}</div>
            <PassiveDetail name={inspectChar.name} passives={passivesOf(inspectChar.character_id)} battleEnabled={battleEnabled} overlaps={overlapsOfChar(inspectChar.character_id)} classStandings={standingsOfChar(inspectChar.character_id)} classBoard={classBoard} />
          </div>
        </div>
      )}

      {unlockSquad && <RaidSquadUnlockDialog squadNo={unlockSquad} state={state} onClose={() => setUnlockSquad(null)} />}
    </div>
  );
}

function Footer({ preview, rules, dirty, saving, onSave, upgrade, onUpgrade, onScarecrow, simulation = false }: {
  preview: SquadPreview;
  rules: RaidSquadState['rules'];
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  upgrade: { squadNo: 2 | 3; gain: number } | null;
  onUpgrade: (squadNo: 2 | 3) => void;
  onScarecrow: () => void;
  simulation?: boolean;
}) {
  return (
    <div className="flex-none border-t border-white/10 bg-[#0a111d] px-3 py-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[10px] text-yellow-100">전체 최종 공격력</span>
            <span className="font-mono text-lg font-black text-emerald-200">{formatPower(preview.finalPower)}</span>
            <span className="text-[11px] font-bold text-cyan-100">탭 1회 피해 약 {formatPower(preview.tapBase)}</span>
          </div>
          {upgrade && (
            <button type="button" onClick={() => onUpgrade(upgrade.squadNo)} className="mt-0.5 block text-left text-[11px] font-black text-amber-200 underline decoration-amber-300/40 underline-offset-2">
              💡 {upgrade.squadNo}번 스쿼드를 열면 공격력이 약 +{upgrade.gain}% 더 강해져요 ›
            </button>
          )}
          <div className="truncate text-[10px] text-cyan-100">
            스쿼드 합계 {formatPower(preview.squadPower)} × 보유 보너스 +{Math.round(preview.benchBonus * 100)}% (쉬는 편린 {preview.benchCount}명 · 1명당 +{Math.round(Number(rules?.bench_bonus_per ?? 0.015) * 1000) / 10}%, 최대 {Math.round(Number(rules?.bench_bonus_cap ?? 0.6) * 100)}%)
          </div>
        </div>
        <button type="button" onClick={onScarecrow} className="flex-none rounded-card-md border border-cyan-300/60 bg-cyan-500/15 px-3 py-2.5 text-sm font-black text-cyan-50" title="허수아비 시뮬레이터">🎯 허수아비</button>
        <button type="button" disabled={saving || !dirty} onClick={onSave} className="flex-none rounded-card-md border border-yellow-300/70 bg-yellow-500/30 px-5 py-2.5 text-sm font-black text-yellow-50 disabled:opacity-50">
          {saving ? '저장 중...' : dirty ? (simulation ? '목표로 저장' : '저장') : '저장됨'}
        </button>
      </div>
    </div>
  );
}
