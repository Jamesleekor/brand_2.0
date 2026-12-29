// PVP_LEAGUE_V2_20261227 — 편성 화면: 왼쪽에 내 편린, 오른쪽에 편성판과 종합 정보. 위아래로 오가지 않고 한 화면에서 끝낸다
import { useEffect, useMemo, useState } from 'react';
import type { PvpSlot, PvpState } from '@/lib/rpc/pvp_rpc';
import { passiveText, primaryRole, useRaidPassiveCatalog } from '@/features/raid/squad/RaidPassiveView';
import { SQUAD_ELEMENT_LABELS } from '@/features/raid/squad/raidSquadModel';
import { BEATS, dayGroup, dueText, loadEngine, LOSES, num, pvpBase, squadUse, summarize, timesIn, type PvpElement, type PvpEngine } from './pvpModel';
import { Face, type useCharacters } from './PvpParts';

export type Cells = Record<string, number>;   // 칸 번호 → 편린 번호
const toCells = (slots: PvpSlot[] | undefined): Cells => Object.fromEntries((slots ?? []).map((s) => [s.slot, s.character_id]));
const toSlots = (c: Cells): PvpSlot[] => Object.entries(c).map(([slot, id]) => ({ slot: Number(slot), character_id: id }));
const ROLES = [['ALL', '전체'], ['MAIN_DEALER', '메인 딜러'], ['SUB_DEALER', '서브 딜러'], ['BUFFER', '버퍼'], ['DEBUFFER', '디버퍼'], ['GUARDIAN', '수호자']] as const;
export const ROLE_NAME: Record<string, string> = Object.fromEntries(ROLES);
const ELEMENTS: PvpElement[] = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];
export const ElementIcon = ({ e }: { e: PvpElement }) => <img className="eli" src={`${pvpBase}img/el-${e.toLowerCase()}.webp`} alt="" />;

/** 제출하지 않은 편성은 이 기기에 잠깐 적어 둔다(탭을 옮기거나 새로 고쳐도 남게) */
const draftKey = (dayId: number, studentId: number) => `brand-pvp-draft:${dayId}:${studentId}`;
function readDraft(key: string): Record<string, Cells> { try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, Cells>; } catch { return {}; } }
function writeDraft(key: string, no: number, cells: Cells | null) {
  try {
    const all = readDraft(key);
    if (cells) all[no] = cells; else delete all[no];
    if (Object.keys(all).length) localStorage.setItem(key, JSON.stringify(all)); else localStorage.removeItem(key);
  } catch { /* 저장할 수 없는 기기에서는 넘어간다 */ }
}

export const isClosed = (day: PvpState['days'][number]) => day.phase !== 'OPEN' || (day.due_at !== null && Date.parse(day.due_at) < Date.now());
export const myGames = (state: PvpState, dayId: number) => state.matchups.filter((m) => m.day_id === dayId && (m.a === state.me?.guild_id || m.b === state.me?.guild_id));
/** 우리 길드 순서에서 내가 한 상대와 몇 번 싸우는지 */
export const myTimes = (state: PvpState, dayId: number) => Math.max(0, ...myGames(state, dayId).map((m) => timesIn(state, m, state.me?.id ?? 0)));
const NTH = ['', '한 번', '두 번', '세 번'];

export function SquadTab({ state, dayId, chars, busy, say, onSquad }: {
  state: PvpState; dayId: number; chars: ReturnType<typeof useCharacters>; busy: boolean; say: (m: { text: string; bad?: boolean } | null) => void;
  onSquad: (no: number, slots: PvpSlot[]) => Promise<boolean>;
}) {
  const me = state.me!;
  const day = state.days.find((d) => d.id === dayId)!;
  const catalog = useRaidPassiveCatalog().data?.characters;
  const squads = state.squads ?? [];
  const mineToday = (no: number) => squads.find((s) => s.day_id === dayId && s.student_id === me.id && s.squad_no === no && !s.auto);
  const before = (no: number) => [...squads].filter((s) => s.day_id !== dayId && s.student_id === me.id && s.squad_no === no).sort((a, b) => b.day_id - a.day_id)[0];
  const here = (state.members ?? []).filter((m) => m.present).length;
  // 순서를 아직 정하지 않아도 두 번 나갈 수 있으면 스쿼드 2를 미리 짤 수 있게 한다
  const nos = [1, 2, 3].filter((n) => n <= Math.max(1, myTimes(state, dayId), myGames(state, dayId).some((m) => m.bouts > here) ? 2 : 1) || Boolean(mineToday(n)));
  const many = nos.length > 1;
  const key = draftKey(dayId, me.id);
  const [first] = useState(() => {
    const kept = readDraft(key);
    const ok = (c: Cells | undefined) => c && Object.values(c).every((id) => state.owned?.includes(id)) ? c : undefined;
    const pick = (no: number) => ok(kept[no]) ?? toCells((mineToday(no) ?? before(no))?.slots);
    // 이미 낸 편성은 그대로, 지난 편성을 불러올 때는 오늘 다 쓴 편린을 빼고 채워 둔다
    const cells: Record<number, Cells> = { 1: {}, 2: {}, 3: {} };
    for (const n of [1, 2, 3]) {
      const c = pick(n);
      const { full } = squadUse(state, dayId, n, [], [1, 2, 3].filter((k) => k < n).map((k) => Object.values(cells[k])));
      cells[n] = mineToday(n) && !ok(kept[n]) ? c : Object.fromEntries(Object.entries(c).filter(([, id]) => !full.has(id)));
    }
    return { cells, edit: { 1: Boolean(ok(kept[1])), 2: Boolean(ok(kept[2])), 3: Boolean(ok(kept[3])) } as Record<number, boolean> };
  });
  const [draft, setDraft] = useState(first.cells);
  const [edit, setEdit] = useState(first.edit);   // 낸 편성을 고치는 중인지
  const [no, setNo] = useState(1);
  const [cell, setCell] = useState(5);
  const [moving, setMoving] = useState(false);
  const [role, setRole] = useState<string>('ALL');
  const [element, setElement] = useState<string>('ALL');
  const [engine, setEngine] = useState<PvpEngine | null>(null);
  useEffect(() => { let on = true; loadEngine().then((e) => { if (on) setEngine(e); }).catch(() => undefined); return () => { on = false; }; }, []);

  const cells = draft[no];
  const use = squadUse(state, dayId, no, Object.values(cells), nos.filter((n) => n !== no && n <= myTimes(state, dayId)).map((n) => (mineToday(n) ? mineToday(n)!.slots.map((s) => s.character_id) : Object.values(draft[n]))));
  const refilled = Object.values(cells).filter((id) => use.full.has(id)).length;
  const closed = isClosed(day);
  const sent = Boolean(mineToday(no)) && !edit[no];
  const ro = closed || sent || busy;
  // 고유 스킬만 있는 편린도 있어서, 역할은 전투 계산기가 쓰는 값을 따른다
  const roleOf = (id: number) => { const r = engine?.CH[String(id)]?.r; return r === undefined ? primaryRole(catalog?.[String(id)]) ?? 'SUB_DEALER' : ROLES[r + 1][0]; };
  const charOf = (id: number) => chars?.find((c) => c.character_id === id);
  const count = Object.keys(cells).length;
  const owned = (chars ?? []).filter((c) => state.owned?.includes(c.character_id));
  const shown = owned.filter((c) => (role === 'ALL' || roleOf(c.character_id) === role) && (element === 'ALL' || c.primary_element === element));
  const set = (next: Cells) => { setDraft((d) => ({ ...d, [no]: next })); writeDraft(key, no, next); };

  const pressCell = (s: number) => {
    if (moving) {
      const next = { ...cells }; const v = next[cell];
      if (next[s]) next[cell] = next[s]; else delete next[cell];
      next[s] = v; set(next); setMoving(false);
    }
    setCell(s);
  };
  const pressChar = (id: number) => {
    say(null);
    const at = Object.keys(cells).find((s) => cells[Number(s)] === id);
    if (at) { setCell(Number(at)); return; }
    if (!cells[cell] && count >= 5) { say({ text: '한 스쿼드는 5명까지예요. 바꿀 편린이 있는 칸을 먼저 고르세요.', bad: true }); return; }
    const next = { ...cells, [cell]: id };
    set(next);
    const empty = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((s) => !next[s]);
    if (Object.keys(next).length < 5 && empty) setCell(empty);
  };
  const submit = () => { void onSquad(no, toSlots(cells)).then((ok) => { if (ok) { setEdit((e) => ({ ...e, [no]: false })); writeDraft(key, no, null); } }); };
  const cur = cells[cell] ? charOf(cells[cell]) : undefined;

  return (
    <div className="ed">
      <section className="ed-l" aria-label="내 편린">
        <div className="ed-f">
          <h3>내 편린 {shown.length}명</h3>
          <select aria-label="역할로 고르기" value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{k === 'ALL' ? '모든 역할' : l}</option>)}</select>
          <select aria-label="속성으로 고르기" value={element} onChange={(e) => setElement(e.target.value)}><option value="ALL">모든 속성</option>{ELEMENTS.map((x) => <option key={x} value={x}>{SQUAD_ELEMENT_LABELS[x]} 속성</option>)}</select>
        </div>
        <div className="rs">{shown.map((c) => {
          const id = c.character_id;
          const at = Object.keys(cells).find((s) => cells[Number(s)] === id);
          const out = use.full.has(id); const block = out && !at && refilled >= use.refill; const n = use.used.get(id) ?? 0;
          return (
            <button key={id} type="button" disabled={ro || block} className={at ? 'in' : ''} title={c.name} onClick={() => pressChar(id)}>
              <Face id={id} />{c.primary_element && <ElementIcon e={c.primary_element as PvpElement} />}{at && <i className="at">{at}번</i>}
              <span>{c.name}</span><small className={out ? 'wait' : ''}>{out ? (block ? '오늘 다 씀' : '다시 쓰기 가능') : n ? `${n}/${use.limit}번 씀` : num(c.raid_power)}</small>
            </button>
          );
        })}
        {!chars && <p className="note">편린을 불러오는 중…</p>}
        {chars && shown.length === 0 && <p className="note">조건에 맞는 편린이 없어요.</p>}</div>
      </section>

      <section className="ed-r" aria-label="편성">
        <div className="ed-t">
          <div className="ed-b">
            {many && <div className="seg two">{nos.map((n) => <button key={n} type="button" aria-pressed={n === no} onClick={() => { setNo(n); setMoving(false); setCell(5); }}>스쿼드 {n}{mineToday(n) ? ' ✓' : ''}</button>)}</div>}
            <p className="ln">▲ 상대 쪽 · 앞줄부터 공격받아요</p>
            <div className="nb">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => { const id = cells[s]; return <button key={s} type="button" disabled={ro && !id} aria-pressed={cell === s} aria-label={`${s}번 칸 ${id ? charOf(id)?.name ?? '' : '빈칸'}`} onClick={() => pressCell(s)}>{id ? <><Face id={id} /><span>{charOf(id)?.name}</span></> : <b>{s}</b>}</button>; })}</div>
          </div>
          <div className="ed-i">
            <div className="inf">
              {cur ? <><strong>{cur.name}</strong><p>{ROLE_NAME[roleOf(cur.character_id)]} · {cur.primary_element ? SQUAD_ELEMENT_LABELS[cur.primary_element] : ''} · 공명력 {num(cur.raid_power)}</p>
                {(catalog?.[String(cur.character_id)] ?? []).map((p) => <p key={p.slot_no}><b>{p.skill_name}</b> {p.pvp_description && <em>PVP에서 달라짐</em>} {p.pvp_description ? passiveText(p, 'PVP') : p.description}</p>)}</>
                : <><strong>{cell}번 칸</strong><p>왼쪽에서 넣을 편린을 고르세요.</p>{many && no > 1 && <p>{NTH[no]} 출전하는 사람만 스쿼드 {no}{no === 2 ? '를' : '을'} 내요.</p>}<p>편린 하나를 오늘 {NTH[use.limit]}까지 쓸 수 있어요.{use.refill > 0 ? ` 편린이 모자라서 ${use.refill}명은 이미 쓴 편린으로 채울 수 있어요.` : ''}</p></>}
            </div>
            <div className="bt">
              <button type="button" disabled={ro || !cells[cell]} onClick={() => setMoving(!moving)}>{moving ? '옮길 칸 누르기' : '자리 바꾸기'}</button>
              <button type="button" disabled={ro || !cells[cell]} onClick={() => { const n = { ...cells }; delete n[cell]; set(n); setMoving(false); }}>칸 비우기</button>
            </div>
          </div>
        </div>
        <Summary engine={engine} cells={cells} nameOf={(id) => charOf(id)?.name ?? ''} />
        <div className={`ed-s${count === 5 && !sent && !closed && !use.problem ? ' go' : ''}`}>
          <p className="note">{closed ? '지금은 편성을 바꿀 수 없어요.' : edit[no] && mineToday(no) ? <span className="wait">고친 편성을 다시 내야 바뀌어요. 그전까지는 먼저 낸 편성이 쓰여요.</span> : sent ? '제출했어요. 마감 전까지 고칠 수 있어요.' : use.problem ? <span className="wait">{use.problem}</span> : count === 5 ? '제출해야 출전할 수 있어요.' : `${5 - count}명을 더 넣어 주세요.`}</p>
          {sent && !closed
            ? <button type="button" disabled={busy} onClick={() => { setEdit((e) => ({ ...e, [no]: true })); say(null); }}>다시 고치기</button>
            : <button type="button" className="pr" disabled={closed || busy || count !== 5 || Boolean(use.problem)} onClick={submit}>{busy ? '보내는 중…' : closed ? '마감됨' : many ? `스쿼드 ${no} 제출` : '편성 제출'}</button>}
        </div>
      </section>
    </div>
  );
}

function Summary({ engine, cells, nameOf }: { engine: PvpEngine | null; cells: Cells; nameOf: (id: number) => string }) {
  const s = useMemo(() => (engine && Object.keys(cells).length ? summarize(engine, toSlots(cells)) : null), [engine, cells]);
  if (!s) return <div className="sum"><h3>편성 종합 정보</h3><p className="note">편린을 넣으면 공명력, 체력, 역할과 속성 구성을 여기에 정리해 드려요.</p></div>;
  const names = ['메인 딜러', '서브 딜러', '버퍼', '디버퍼', '수호자'];
  const strong = Array.from(new Set<PvpElement>(s.elements.map(([e]) => BEATS[e]))); const weak = Array.from(new Set<PvpElement>(s.elements.map(([e]) => LOSES[e]).filter((e): e is PvpElement => Boolean(e))));
  const list = (l: PvpElement[]) => l.map((e) => SQUAD_ELEMENT_LABELS[e]).join('·') || '없음';
  const bonus = (on: boolean, yes: string, no: string) => <li className={on ? 'on' : ''}>{on ? yes : no}</li>;
  const care = [
    ...s.idle.map((id) => `${nameOf(id)}: 지금 자리에서는 강화를 받는 동료가 없어요.`),
    ...s.overlaps.map(([a, b]) => `${nameOf(a)} · ${nameOf(b)}: 같은 강화라서 더 센 것만 적용돼요.`),
  ];
  return (
    <div className="sum">
      <h3>편성 종합 정보</h3>
      <dl>
        <div><dt>공명력 합</dt><dd>{num(s.power)}</dd></div>
        <div><dt>평균 체력</dt><dd>{Math.round(s.hp)}<small> / 기준 100</small></dd></div>
        <div><dt>치명타 확률</dt><dd>{Math.round(s.crit)}%</dd></div>
        <div className="w"><dt>역할</dt><dd>{names.map((n, i) => (s.roles[i] ? `${n} ${s.roles[i]}` : '')).filter(Boolean).join(' · ')}</dd></div>
        <div className="w"><dt>속성</dt><dd>{s.elements.map(([e, n]) => <span key={e}><ElementIcon e={e} />{SQUAD_ELEMENT_LABELS[e]} {n}</span>)}<small>유리한 상대 {list(strong)} · 불리한 상대 {list(weak)}</small></dd></div>
      </dl>
      <ul>
        {bonus(s.frontGuard.length > 0, '앞줄 수호자 체력 1.3배', '앞줄에 수호자 없음')}
        {bonus(s.buffer, '버퍼 보너스 · 피해 +8%', '버퍼 보너스 꺼짐')}
        {bonus(s.debuffer, '디버퍼 보너스 · 상대 피해 -10%', '디버퍼 보너스 꺼짐')}
        {s.boost && <li className="on">{nameOf(s.boost.id)} 항상 +{Math.round(s.boost.pct)}% 강화</li>}
      </ul>
      {care.map((t) => <p key={t} className="wait">{t}</p>)}
    </div>
  );
}

/** 지금 해야 할 일. 마감되면 결과를 알려 준다 */
export function Todo({ state, dayId, onOrder }: { state: PvpState; dayId: number; onOrder: () => void }) {
  const me = state.me!; const day = state.days.find((d) => d.id === dayId)!;
  const members = state.members ?? []; const games = myGames(state, dayId); const closed = isClosed(day);
  const mine = (m: PvpState['matchups'][number]) => (m.a === me.guild_id ? 'a' : 'b');
  const has = (no: number) => (state.squads ?? []).some((s) => s.day_id === dayId && s.student_id === me.id && s.squad_no === no && !s.auto);
  const times = myTimes(state, dayId); const miss = [1, 2, 3].filter((n) => n <= Math.max(1, times) && !has(n));
  const today = state.days.filter((d) => dayGroup(d) === dayGroup(day)); const more = today.filter((d) => d.day_no > day.day_no).flatMap((d) => myGames(state, d.id));
  const absent = members.find((m) => m.student_id === me.id)?.present === false;
  const chief = members[0]?.student_id === me.id && !absent;
  const left = games.filter((m) => (mine(m) === 'a' ? !m.ordered_a : !m.ordered_b)); const reset = left.some((m) => (mine(m) === 'a' ? m.reset_a : m.reset_b));
  const list: { text: string; bad?: boolean; go?: boolean }[] = [];
  if (absent) list.push({ text: '오늘은 결석으로 표시되어 있어요.', bad: true });
  else if (!closed) {
    if (times > 1 && miss.some((n) => n > 1)) list.push({ text: `${NTH[times]} 출전해요. ${miss.filter((n) => n > 1).map((n) => `스쿼드 ${n}`).join(', ')}도 내 주세요.`, bad: true });
    if (chief && left.length) list.push({ text: reset ? '결석이나 경기 수가 바뀌어 출전 순서가 지워졌어요.' : `길드 대표예요. 출전 순서 ${left.length}개가 남았어요.`, bad: true, go: true });
  } else if (day.phase === 'OPEN' || day.phase === 'LOCKED') {
    if (miss.length) list.push({ text: `마감까지 내지 않은 ${miss[0] === 1 ? '편성' : `스쿼드 ${miss[0]}`}의 경기는 부전패예요.`, bad: true });
  }
  const done = miss.length === 0;
  if (games.length === 0) return <div className="td"><div className="stt"><b>이번 라운드는 쉬어요</b><span>{more.length ? '우리 길드 차례가 오면 편성을 받아요' : '오늘 우리 길드 경기는 끝났어요'}</span></div>{more.length > 0 && <p><b>다음 상대</b> {more.map((m) => state.guilds.find((g) => g.id === (mine(m) === 'a' ? m.b : m.a))?.name).join(', ')}</p>}</div>;
  return (
    <div className="td">
      <div className={`stt ${closed ? 'lk' : done ? 'sent' : ''}`}><b>{day.phase === 'WAIT' ? '아직 편성을 받지 않아요' : closed ? '편성 마감' : done ? '제출 완료' : absent ? '결석' : has(1) ? `스쿼드 ${miss[0]} 미제출` : '미제출 · 내지 않으면 부전패'}</b><span>{closed ? '' : day.due_at ? `${dueText(day.due_at)} 자동 마감` : '선생님이 마감할 때까지'}</span></div>
      <p><b>{day.label} 상대</b> {games.map((m) => state.guilds.find((g) => g.id === (mine(m) === 'a' ? m.b : m.a))?.name).join(', ') || '없음'}{more.length > 0 && <small> · 다음 라운드 {more.map((m) => state.guilds.find((g) => g.id === (mine(m) === 'a' ? m.b : m.a))?.name).join(', ')}</small>}</p>
      {list.length > 0 && <ul role="status">{list.map((x) => <li key={x.text}>{x.text}{x.go && <button type="button" onClick={onOrder}>순서 내기</button>}</li>)}</ul>}
    </div>
  );
}
