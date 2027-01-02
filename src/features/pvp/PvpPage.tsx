// PVP_LEAGUE_V2_20261227 — 학생 PVP 화면 (/pvp): 편성 · 출전 순서(대표) · 대진과 결과 · 규칙
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pvpPickRpc, type PvpPickState } from '@/lib/rpc/pvp_pick_rpc';
import { PickTab, todayPicks } from './PvpPickTab';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import { pvpRpc, type PvpMatchup, type PvpOrderItem, type PvpState } from '@/lib/rpc/pvp_rpc';
import { boutNames, isDone, MULTI_MIN, scoreOf } from './pvpModel';
import { BoutRow, Logo, Score, Standings, useCharacters } from './PvpParts';
import { RulesTab } from './PvpRules';
import { isClosed, myGames, SquadTab, Todo } from './PvpSquadTab';

type Tab = 'squad' | 'order' | 'pick' | 'result' | 'rules';
const TABS: [Tab, string][] = [['squad', '편성'], ['order', '출전 순서'], ['pick', '승부 예측'], ['result', '대진과 결과'], ['rules', '규칙']];

export default function PvpPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [as, setAs] = useState<number | null>(null);
  const key = useMemo(() => ['pvp-state', as], [as]);
  const query = useQuery<PvpState | null>({ queryKey: key, queryFn: () => pvpRpc.state(supabase, as), refetchInterval: 15_000, refetchOnWindowFocus: true, retry: 1 });
  const chars = useCharacters();
  const raw = query.data ?? null;
  // 승부 예측(PVP_PICKS_V1_20261230). 불러오지 못하면 예측 탭만 숨긴다
  const pickKey = useMemo(() => ['pvp-picks', as], [as]);
  const picks = useQuery<PvpPickState | null>({ queryKey: pickKey, queryFn: () => pvpPickRpc.state(supabase, as), enabled: Boolean(raw), refetchInterval: 10_000, refetchOnWindowFocus: true, retry: 1 }).data ?? null;
  const canPick = Boolean(raw && picks?.enabled && picks.event_id === raw.event.id);
  // 예측을 받는 대결은 출전 순서와 편성이 모두에게 공개된다
  const state = useMemo(() => (raw && canPick && picks?.open ? { ...raw, matchups: raw.matchups.map((m) => (m.id === picks.open && m.list.every((b) => b.status === 'WAIT') ? { ...m, list: picks.lineup } : m)) } : raw), [raw, canPick, picks]);
  const hits = picks?.matchups.filter((p) => p.hit).length ?? 0;
  useEffect(() => { if (hits > 0) void queryClient.invalidateQueries({ queryKey: ['inventory-my-bag'] }); }, [hits, queryClient]);
  const day = state?.days.find((d) => d.id === state.day_id) ?? null;
  const [tabPick, setTab] = useState<Tab | null>(null);
  const tab: Tab = tabPick && (state?.me || tabPick === 'result' || tabPick === 'rules') ? tabPick : day && state?.me && day.phase === 'OPEN' ? 'squad' : state?.me && canPick && picks && todayPicks(state, picks).some((x) => x.p?.mine || x.m.id === picks.open) ? 'pick' : 'result';
  const plays = Boolean(state?.me && day && myGames(state, day.id).length > 0);   // 이번 라운드에 우리 팀 경기가 있는지
  const go = (t: Tab) => { setTab(t); setMsg(null); };
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const run = async (job: () => Promise<PvpState>, done: string) => {
    if (busy) return false;
    setBusy(true); setMsg(null);
    try {
      const next = await job();
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, next);
      setMsg({ text: done });
      return true;
    } catch (e) { setMsg({ text: e instanceof Error ? e.message : '처리하지 못했어요.', bad: true }); return false; } finally { setBusy(false); }
  };

  const runPick = async (id: number, pick: 'A' | 'B' | 'D') => {
    if (busy) return false;
    setBusy(true); setMsg(null);
    try {
      const next = await pvpPickRpc.submit(supabase, id, pick, as);
      await queryClient.cancelQueries({ queryKey: pickKey });
      queryClient.setQueryData(pickKey, next);
      setMsg({ text: '예측권을 썼어요. 첫 경기가 시작되기 전까지는 바꿀 수 있어요.' });
      return true;
    } catch (e) { setMsg({ text: e instanceof Error ? e.message : '예측을 내지 못했어요.', bad: true }); void queryClient.invalidateQueries({ queryKey: pickKey }); return false; } finally { setBusy(false); }
  };

  if (!state) {
    return (
      <div className="pvp"><div className="pvp-w">
        <header className="pvp-top"><button type="button" onClick={() => navigate('/home')}>← 홈</button><div><h1>편린 PVP</h1></div></header>
        <p style={{ margin: '16px 0 24px', fontSize: 18 }} role="status">{query.isLoading ? 'PVP 대회를 불러오는 중…' : query.isError ? '대회를 불러오지 못했어요. 잠시 뒤 다시 들어와 주세요.' : '지금 열려 있는 대회가 없어요. 대회가 열리면 여기에서 편성을 내요.'}</p>
        {query.isSuccess && <RulesTab picks={false} />}
      </div></div>
    );
  }
  return (
    <div className="pvp"><div className={`pvp-w${tab === 'squad' ? ' fix' : ''}`}>
      <header className="pvp-top">
        <button type="button" onClick={() => navigate('/home')}>← 홈</button>
        <div><h1>{state.event.title}</h1>{state.event.audience === 'TEST' && <p className="note wait">테스트 대회 · 학생에게는 보이지 않아요</p>}</div>
        <div className="seg" style={{ flex: 'none' }}>
          {TABS.filter(([k]) => (k !== 'pick' || canPick) && (state.me || k === 'result' || k === 'rules')).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => go(k)}>{l}{k === 'pick' && picks?.open && !picks.matchups.find((p) => p.id === picks.open)?.mine ? <em className="pk-n">받는 중</em> : null}</button>)}
        </div>
      </header>
      {state.can_pick && (
        <div className="box as"><label>어느 학생의 화면으로 볼까요?{' '}
          <select value={as ?? ''} onChange={(e) => { setAs(e.target.value ? Number(e.target.value) : null); setTab(null); setMsg(null); }}>
            <option value="">학생을 골라 주세요</option>
            {state.guilds.map((g) => <optgroup key={g.id} label={g.name}>{(state.pick ?? []).filter((p) => p.guild_id === g.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
          </select></label>
          <p className="note">{state.event.audience === 'TEST' ? '테스트 대회에서는 이 학생 대신 편성과 순서를 내 볼 수 있어요. 실제 대회에는 남지 않아요.' : '실제 대회라서 보기만 할 수 있어요.'}</p>
        </div>
      )}
      {msg && <p className={`msg${msg.bad ? ' er' : ''}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
      {state.me && day && (tab === 'squad' || tab === 'order') && <Todo state={state} dayId={day.id} onOrder={() => go('order')} />}
      {tab === 'squad' && state.me && day && plays && <SquadTab key={`${day.id}-${state.me.id}`} state={state} dayId={day.id} chars={chars} busy={busy} say={setMsg}
        onSquad={(no, slots) => run(() => pvpRpc.submitSquad(supabase, day.id, no, slots, as), `스쿼드 ${no} 편성을 제출했어요. 마감 전까지는 다시 고칠 수 있어요.`)} />}
      {tab === 'order' && state.me && day && plays && <OrderTab state={state} dayId={day.id} busy={busy}
        onOrder={(m, order) => run(() => pvpRpc.submitOrder(supabase, m, order, as), order ? '출전 순서를 제출했어요.' : '순서를 고친 뒤 다시 제출해 주세요.')} />}
      {tab === 'pick' && canPick && picks && <PickTab state={state} picks={picks} chars={chars} busy={busy} onPick={runPick} />}
      {tab === 'result' && <ResultTab state={state} chars={chars} />}
      {tab === 'rules' && <RulesTab picks={canPick} />}
    </div></div>
  );
}

function OrderTab({ state, dayId, busy, onOrder }: { state: PvpState; dayId: number; busy: boolean; onOrder: (matchupId: number, order: PvpOrderItem[] | null) => Promise<boolean> }) {
  const day = state.days.find((d) => d.id === dayId)!;
  const here = (state.members ?? []).filter((m) => m.present).length;
  return (
    <>
      <Chief state={state} />
      <div className="os">{myGames(state, dayId).map((m) => <OrderCard key={`${m.id}-${m.bouts}-${here}-${state.members?.[0]?.student_id}`} state={state} m={m} busy={busy} closed={isClosed(day)} onOrder={onOrder} dayId={dayId} />)}</div>
    </>
  );
}

function Chief({ state }: { state: PvpState }) {
  const [a, b] = state.members ?? [];
  if (!a) return null;
  const why = !b || !b.present || a.owned !== b.owned ? `보유한 편린이 ${a.owned}명으로 가장 많아요.`
    : a.completed !== b.completed ? `보유한 편린 수는 ${b.name}와(과) ${a.owned}명으로 같고, 완성한 콜렉션이 더 많아요 (${a.completed}개 · ${b.completed}개).`
      : `보유한 편린 수와 완성한 콜렉션 수가 ${b.name}와(과) 같고, 보유한 편린의 가치가 더 높아요.`;
  return <div className="rep"><b>대표 {a.name}{a.student_id === state.me?.id ? ' (나)' : ''}</b><span>{why} 팀원끼리 정한 순서를 대표가 제출해요.</span></div>;
}

function OrderCard({ state, m, busy, closed, onOrder, dayId }: { state: PvpState; m: PvpMatchup; busy: boolean; closed: boolean; dayId: number; onOrder: (id: number, order: PvpOrderItem[] | null) => Promise<boolean> }) {
  const me = state.me!;
  const mineA = m.a === me.guild_id;
  const saved = mineA ? m.order_a : m.order_b;
  const rival = state.guilds.find((g) => g.id === (mineA ? m.b : m.a));
  const members = (state.members ?? []).filter((x) => x.present);
  const [draft, setDraft] = useState<PvpOrderItem[]>(saved ?? state.defaults?.[String(m.id)] ?? []);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (saved) { setDraft(saved); setEditing(false); } }, [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const locked = m.list.length > 0;
  const lineup: PvpOrderItem[] = locked ? m.list.map((b) => { const f = mineA ? b.a : b.b; return { student_id: f?.student_id ?? 0, squad_no: f?.squad_no ?? 1 }; }) : draft;
  const chief = members[0]?.student_id === me.id;
  const can = chief && !closed && !locked && (!saved || editing);
  const extra = lineup.filter((o) => o.squad_no > 1).sort((x, y) => x.squad_no - y.squad_no);
  const nameOf = (id: number) => (state.members ?? []).find((x) => x.student_id === id)?.name ?? '';
  const swap = (i: number, j: number) => setDraft((d) => { const n = [...d]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const twice = (id: number) => lineup.filter((o) => o.student_id === id).length > 1;
  const choose = members.length > m.bouts;   // 경기 수가 나온 사람보다 적으면 대표가 나갈 사람을 고른다
  const put = (i: number, id: number) => setDraft((d) => { const n = d.map((x) => ({ ...x })); const j = n.findIndex((x) => x.student_id === id); if (j >= 0) n[j].student_id = n[i].student_id; n[i].student_id = id; return n; });
  const has = (o: PvpOrderItem) => (state.squads ?? []).some((s) => s.day_id === dayId && s.student_id === o.student_id && s.squad_no === o.squad_no && !s.auto);
  return (
    <div className="mu">
      <h3><Logo guild={rival} />{rival?.name}전 <span className="note">{m.bouts}경기</span></h3>
      <ol className="ord">{lineup.map((o, i) => {
        const w = nameOf(o.student_id);
        return (
          <li key={`${o.student_id}-${o.squad_no}`} className={o.student_id === me.id ? 'me' : ''}>
            <small>{boutNames(m.bouts)[i]}</small><b>{w}{o.student_id === me.id ? ' (나)' : ''}{twice(o.student_id) && <em>스쿼드 {o.squad_no}</em>}</b>
            <span className={has(o) ? 'ok' : 'wait'}>{has(o) ? '편성 제출' : locked ? '미제출 · 부전패' : '아직 안 냄'}</span>
            {can && <span className="ar"><button type="button" disabled={i === 0} aria-label={`${w} 앞 순서로`} onClick={() => swap(i, i - 1)}>▲</button><button type="button" disabled={i === lineup.length - 1} aria-label={`${w} 뒤 순서로`} onClick={() => swap(i, i + 1)}>▼</button></span>}
          </li>
        );
      })}</ol>
      {can && choose && lineup.map((o, i) => (
        <label key={`pick-${i}`} style={{ display: 'block', margin: '10px 0' }}>{lineup.length > 1 ? `${boutNames(m.bouts)[i]}으로 나갈 사람` : '나갈 사람'}
          <select value={o.student_id} onChange={(e) => put(i, Number(e.target.value))}>
            {members.map((x) => <option key={x.student_id} value={x.student_id}>{x.name}</option>)}
          </select>
        </label>
      ))}
      {can && extra.map((o, n) => (
        <label key={`${o.student_id}-${o.squad_no}`} style={{ display: 'block', margin: '10px 0' }}>{o.squad_no === 3 ? '세 번' : '두 번'} 출전할 사람{extra.length > 1 ? ` ${n + 1}` : ''}
          <select value={o.student_id} disabled={o.squad_no === 2 && extra.some((y) => y.squad_no === 3 && y.student_id === o.student_id)} onChange={(e) => { const id = Number(e.target.value); setDraft((d) => d.map((x) => (x.squad_no === o.squad_no && x.student_id === o.student_id ? { ...x, student_id: id } : x))); }}>
            {members.map((x) => {
              const used = x.student_id !== o.student_id && extra.some((y) => y.squad_no === o.squad_no && y.student_id === x.student_id);
              const early = o.squad_no === 3 && !extra.some((y) => y.squad_no === 2 && y.student_id === x.student_id);   // 세 번째는 두 번 나가는 사람만
              return <option key={x.student_id} value={x.student_id} disabled={x.usable < MULTI_MIN || used || early}>{x.name}{x.usable < MULTI_MIN ? ` (편린 ${x.usable}명 · ${MULTI_MIN}명 필요)` : used ? ` (이미 ${o.squad_no === 3 ? '세' : '두'} 번 출전)` : early ? ' (두 번 출전하는 사람만)' : ''}</option>;
            })}
          </select>
        </label>
      ))}
      {!locked && <p className={`note ${saved && !editing ? 'ok' : 'wait'}`} style={{ margin: '8px 0' }}>{saved && !editing ? '출전 순서를 제출했어요.' : chief ? '아직 순서를 제출하지 않았어요. 내지 않으면 위 순서로 나가요.' : '대표가 아직 순서를 제출하지 않았어요. 내지 않으면 위 순서로 나가요.'}</p>}
      {can && <button type="button" className="pr" style={{ width: '100%' }} disabled={busy || draft.length !== m.bouts} onClick={() => { void onOrder(m.id, draft).then((ok) => { if (ok) setEditing(false); }); }}>이 순서로 제출</button>}
      {chief && saved && !editing && !closed && !locked && <button type="button" style={{ width: '100%' }} disabled={busy} onClick={() => setEditing(true)}>순서 다시 고치기</button>}
    </div>
  );
}

function ResultTab({ state, chars }: { state: PvpState; chars: ReturnType<typeof useCharacters> }) {
  const mine = state.me?.guild_id;
  const live = state.matchups.find((m) => m.list.some((b) => b.status === 'LIVE'));
  const lastMine = [...state.matchups].reverse().find((m) => (m.a === mine || m.b === mine) && m.list.some((b) => b.status !== 'WAIT'));
  const [openM, setOpenM] = useState<number | null | undefined>(undefined);
  const [openB, setOpenB] = useState<number | null>(null);
  const cur = openM === undefined ? live?.id ?? lastMine?.id ?? null : openM;
  const guild = (id: number) => state.guilds.find((g) => g.id === id);
  return (
    <>
      <h3>팀 순위</h3>
      <Standings guilds={state.guilds} matchups={state.matchups} meGuild={mine} />
      <p className="note" style={{ marginTop: 6 }}>이기면 승점 3점, 비기면 1점. 승점이 같으면 이긴 판과 진 판의 차이로 순위를 정해요.</p>
      {state.days.map((d) => (
        <section key={d.id}>
          <p className="day">{d.label}</p>
          {state.matchups.filter((m) => m.day_id === d.id).map((m) => {
            const v = scoreOf(m); const now = m.list.some((b) => b.status === 'LIVE'); const open = cur === m.id && m.list.length > 0;
            return (
              <div key={m.id}>
                <button type="button" className={`mh${m.a === mine || m.b === mine ? ' mine' : ''}`} disabled={m.list.length === 0} aria-expanded={open} onClick={() => setOpenM(open ? null : m.id)}>
                  <span><Logo guild={guild(m.a)} />{guild(m.a)?.name}</span>
                  <span style={{ textAlign: 'center' }}><Score m={m} /><small>{isDone(m) ? (v[0] === v[1] ? '무승부' : '경기 끝') : now ? '진행 중' : m.list.some((b) => b.status === 'DONE') ? '진행 중' : `${m.bouts}경기 예정`}</small></span>
                  <span>{guild(m.b)?.name} <Logo guild={guild(m.b)} /></span>
                </button>
                {open && m.list.map((b) => <BoutRow key={b.id} m={m} b={b} guilds={state.guilds} chars={chars} meId={state.me?.id} open={openB === b.id} onOpen={() => setOpenB(openB === b.id ? null : b.id)} />)}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
