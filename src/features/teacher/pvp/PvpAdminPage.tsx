// PVP_LEAGUE_V1_20261227 — 교사 PVP 운영 화면 (/teacher/pvp). 이 화면은 학생에게 보이지 않는 선생님 모니터에서 쓴다
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import { pvpTeamRpc } from '@/lib/rpc/pvp_team_rpc';
import type { PvpBout, PvpDayInput, PvpGuild, PvpMatchup, PvpMember, PvpOrderItem, PvpTeacherState } from '@/lib/rpc/pvp_rpc';
import { boutNames, dayGroup, dueText, isDone, leaguePairs, leftMinutes, MULTI_MIN, nextRound, scoreOf, splitRounds } from '@/features/pvp/pvpModel';
import { Board, BoutRow, Logo, Score, Standings, useCharacters } from '@/features/pvp/PvpParts';
import { PickPanel } from './PvpPickPanel';
import { TeamMaker } from './PvpTeamMaker';
import { fillSquads } from './pvpRehearsal';
import { useRemotePanel } from './pvpRemote';
import { usePvpTeacher } from './usePvpTeacher';

export function openPvpScreen(eventId: number) {
  const url = new URL(window.location.href);
  url.hash = `/teacher/pvp/screen?event=${eventId}`;
  window.open(url.href, 'brand-pvp-screen');
}
const toLocal = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

export default function PvpAdminPage() {
  const navigate = useNavigate();
  const [eventId, setEventId] = useState<number | null>(null);
  const [making, setMaking] = useState(false);
  const pvp = usePvpTeacher(eventId);
  const { query, state, error, events } = pvp;
  const missing = query.error instanceof Error && query.error.message === 'PVP_NOT_INSTALLED';
  return (
    <div className="pvp"><div className="pvp-w">
      <header className="pvp-top">
        <button type="button" onClick={() => navigate('/teacher')}>← 교사 홈</button>
        <div><h1>{state && !making ? state.event.title : '편린 PVP'}</h1></div>
        {events.length > 1 && !making && <select aria-label="대회 고르기" style={{ width: 'auto', maxWidth: 260 }} value={state?.event.id ?? ''} onChange={(e) => setEventId(Number(e.target.value))}>{events.map((e) => <option key={e.id} value={e.id}>{e.title}{e.audience === 'TEST' ? ' (테스트)' : ''}{e.status === 'FINISHED' ? ' · 끝' : ''}</option>)}</select>}
        {state && !making && <button type="button" onClick={() => setMaking(true)}>새 대회</button>}
        {making && <button type="button" onClick={() => setMaking(false)}>만들기 취소</button>}
      </header>
      {error && <p className="msg er" role="alert">{error}</p>}
      {query.isLoading && <p>대회를 불러오는 중…</p>}
      {query.isError && <p className="msg er" role="alert">{missing ? 'PVP 기능이 아직 서버에 설치되지 않았어요.' : '대회를 불러오지 못했어요. 잠시 뒤 다시 시도합니다.'}</p>}
      {query.data && (state && !making
        ? <Manage key={state.event.id} state={state} pvp={pvp} onGone={() => setEventId(null)} />
        : <NewEvent pvp={pvp} onMade={() => { setEventId(null); setMaking(false); }} />)}
    </div></div>
  );
}

/** 팀 대회(PVP_TEAMS_V1_20261231)와 길드 대회 가운데 고른다. 서버에 팀 기능이 없으면 전처럼 길드 대회만 만든다 */
function NewEvent({ pvp, onMade }: { pvp: ReturnType<typeof usePvpTeacher>; onMade: () => void }) {
  const setup = useQuery({ queryKey: ['pvp-team-setup'], queryFn: () => pvpTeamRpc.setup(supabase), staleTime: 0, retry: 1 });
  const [mode, setMode] = useState<'TEAM' | 'GUILD' | 'TACTIC'>('TEAM');
  if (setup.isLoading) return <p>학생 명단을 불러오는 중…</p>;
  const guild = <Create guilds={setup.data?.guilds ?? pvp.guilds} busy={pvp.busy} onCreate={async (t, a, d) => { if (await pvp.create(t, a, d)) onMade(); }} />;
  if (!setup.data) return <>{setup.isError && <p className="msg er" role="alert">학생 명단을 불러오지 못해 길드 대회만 만들 수 있습니다.</p>}{guild}</>;
  const { students, live } = setup.data;
  const blocked = (audience: 'TEST' | 'ALL') => {
    const e = live.find((x) => x.audience === audience);
    return e ? <div className="msg er" role="alert">‘{e.title}’ 대회가 아직 열려 있어 새 대회를 만들 수 없습니다. <button type="button" disabled={pvp.busy} onClick={() => { if (window.confirm(`‘${e.title}’ 대회를 끝낼까요? 지금까지의 결과는 남지만, 남은 경기는 진행할 수 없습니다.`)) void pvp.finish(e.id).then(() => setup.refetch()); }}>그 대회 끝내기</button></div> : null;
  };
  return (
    <>
      <div className="seg" style={{ marginBottom: 18 }}><button type="button" aria-pressed={mode === 'TEAM'} onClick={() => setMode('TEAM')}>참가 학생끼리 팀 짜기</button><button type="button" aria-pressed={mode === 'GUILD'} onClick={() => setMode('GUILD')}>길드 대항</button><button type="button" aria-pressed={mode === 'TACTIC'} onClick={() => setMode('TACTIC')}>전술 이해 모의전 (준비 중)</button></div>
      {mode === 'TACTIC' ? <TacticPlan /> : mode === 'TEAM' ? <TeamMaker students={students} busy={pvp.busy} blocked={blocked} onCreate={async (t, a, teams, days) => { if (await pvp.createTeams(t, a, teams, days)) onMade(); }} /> : guild}
    </>
  );
}

/** 전술 이해 모의전: 아직 만들지 않았다. 무엇을 만들지 적어 둔 자리 */
function TacticPlan() {
  return (
    <section style={{ maxWidth: 720 }}>
      <h2>전술 이해 모의전</h2>
      <p className="msg">준비 중입니다. 방학 동안 만들 예정이며, 지금은 계획만 적어 둡니다.</p>
      <h3 style={{ marginTop: 18 }}>무엇을 배우나요?</h3>
      <p>두 팀에게 <b>완전히 똑같은 편린</b>을 줍니다. 다른 것은 배치뿐이라, 어디에 세우느냐에 따라 승패가 어떻게 달라지는지 바로 알 수 있습니다.</p>
      <h3 style={{ marginTop: 18 }}>왜 필요한가요?</h3>
      <p>아직 수호자를 앞줄(1·2·3번 칸)이 아니라 가운데 줄이나 뒷줄에 두는 학생이 있습니다. 공격은 앞줄부터 받는다는 규칙을 직접 겪으며 익히게 합니다.</p>
      <h3 style={{ marginTop: 18 }}>진행 방식</h3>
      <ol><li>선생님이 두 팀에 줄 편린 5명을 정합니다.</li><li>학생들은 같은 편린을 받아 자리만 정합니다.</li><li>전투를 보고, 배치가 결과를 어떻게 바꿨는지 비교합니다.</li></ol>
    </section>
  );
}

function Create({ guilds, busy, onCreate }: { guilds: PvpGuild[]; busy: boolean; onCreate: (title: string, audience: 'TEST' | 'ALL', days: PvpDayInput[]) => Promise<void> }) {
  const [kind, setKind] = useState<'LEAGUE' | 'ONE'>('LEAGUE');
  const [audience, setAudience] = useState<'TEST' | 'ALL'>('TEST');
  const [title, setTitle] = useState('길드 대항 PVP 대회');
  const [labels, setLabels] = useState(['1일차', '2일차', '3일차', '4일차', '5일차']);
  const [dayCount, setDayCount] = useState(2);   // 며칠 동안 치를지
  const [unit, setUnit] = useState<'MATCH' | 'ROUND' | 'DAY'>('MATCH');   // 편성을 새로 받는 때: 대결마다 · 길드마다 한 번씩 묶어서 · 하루에 한 번
  const [pair, setPair] = useState<[number, number]>([guilds[0]?.id ?? 0, guilds[1]?.id ?? 0]);
  useEffect(() => { if (!pair[0] && guilds.length > 1) setPair([guilds[0].id, guilds[1].id]); }, [guilds, pair]);
  const days = useMemo(() => (kind === 'ONE' ? [[pair]] : leaguePairs(guilds.map((g) => g.id), dayCount)), [kind, pair, guilds, dayCount]);
  const plan = useMemo(() => days.map((pairs) => (kind === 'ONE' || unit === 'DAY' ? [pairs] : unit === 'MATCH' ? pairs.map((p) => [p]) : splitRounds(pairs))), [days, kind, unit]);
  const total = days.reduce((a, d) => a + d.length, 0); const rounds = plan.reduce((a, d) => a + d.length, 0);
  const tooMany = rounds > 10;   // 서버는 한 대회에 라운드 10개까지 받는다
  const label = (i: number, k: number) => { if (kind === 'ONE') return '연습'; const d = days.length > 1 ? labels[i] || `${i + 1}일차` : ''; return plan[i].length > 1 ? `${d} ${k + 1}라운드`.trim() : d || '하루'; };
  const name = (id: number) => guilds.find((g) => g.id === id)?.name ?? '';
  return (
    <div className="t2">
      <section>
        <div className="fd"><b>종류</b><div className="seg">
          <button type="button" aria-pressed={kind === 'LEAGUE'} onClick={() => { setKind('LEAGUE'); setTitle('길드 대항 PVP 대회'); }}>모든 길드 한 번씩</button>
          <button type="button" aria-pressed={kind === 'ONE'} onClick={() => { setKind('ONE'); setTitle('PVP 연습 경기'); }}>한 대진만 (연습)</button>
        </div></div>
        <div className="fd"><label htmlFor="pvp-title">대회 이름</label><input id="pvp-title" type="text" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="fd"><b>누구에게 보일까요?</b><div className="seg">
          <button type="button" aria-pressed={audience === 'TEST'} onClick={() => setAudience('TEST')}>테스트 (선생님·테스트 계정만)</button>
          <button type="button" aria-pressed={audience === 'ALL'} onClick={() => setAudience('ALL')}>학생에게 바로 공개</button>
        </div><p className="note" style={{ marginTop: 6 }}>테스트로 만들어 확인한 뒤, 실제 대회는 새로 만드는 것을 권해요.</p></div>
        {kind === 'LEAGUE' && <div className="fd"><b>며칠 동안 할까요?</b><div className="seg">
          {[1, 2, 3, 4, 5].filter((n) => n === 1 || n <= total).map((n) => <button key={n} type="button" aria-pressed={dayCount === n} onClick={() => setDayCount(n)}>{n}일</button>)}
        </div><p className="note" style={{ marginTop: 6 }}>{days.length > 1 ? `대결 ${total}개를 ${days.map((d) => d.length).join(' · ')}개로 나눕니다.` : `대결 ${total}개를 하루에 모두 치릅니다.`}</p></div>}
        {kind === 'LEAGUE' && <div className="fd"><b>편성은 언제 받을까요?</b><div className="seg">
          <button type="button" aria-pressed={unit === 'MATCH'} onClick={() => setUnit('MATCH')}>대결마다</button>
          <button type="button" aria-pressed={unit === 'ROUND'} onClick={() => setUnit('ROUND')}>두 대결씩 묶어서</button>
          <button type="button" aria-pressed={unit === 'DAY'} onClick={() => setUnit('DAY')}>하루에 한 번</button>
        </div><p className="note" style={{ marginTop: 6 }}>{unit === 'MATCH' ? `대결 하나가 한 라운드입니다. 모두 ${rounds}라운드이고, 라운드마다 두 길드가 편성을 냅니다.` : unit === 'ROUND' ? `겹치지 않는 길드끼리 한 라운드로 묶어 함께 편성을 받습니다. 모두 ${rounds}라운드입니다.` : '그날 낸 편성으로 그날 경기를 모두 치릅니다.'}</p>
          {tooMany && <p className="msg er" role="alert">한 대회는 10라운드까지 만들 수 있습니다. 편성 받는 때를 바꿔 주세요.</p>}</div>}
        {kind === 'ONE' && <div className="fd"><b>대진</b>{([0, 1] as const).map((t) => <select key={t} aria-label={t ? '상대 길드' : '첫 번째 길드'} style={{ marginBottom: 6 }} value={pair[t]} onChange={(e) => setPair(t ? [pair[0], Number(e.target.value)] : [Number(e.target.value), pair[1]])}>{guilds.map((g) => <option key={g.id} value={g.id} disabled={g.id === pair[1 - t]}>{g.name}</option>)}</select>)}</div>}
        <button type="button" className="pr" style={{ width: '100%' }} disabled={busy || guilds.length < 2 || tooMany} onClick={() => void onCreate(title, audience, plan.flatMap((part, i) => part.map((pairs, k) => ({ label: label(i, k), due_at: null, pairs, grp: i + 1 }))))}>{busy ? '만드는 중…' : '대회 만들기'}</button>
      </section>
      <section>
        <h3>대진표</h3>
        {plan.map((part, i) => (
          <div key={i} className="fd">
            {kind === 'LEAGUE' && days.length > 1 && <input type="text" aria-label={`${i + 1}번째 날 이름`} value={labels[i] ?? ''} maxLength={20} style={{ marginBottom: 6 }} onChange={(e) => setLabels(labels.map((l, k) => (k === i ? e.target.value : l)))} />}
            {part.map((pairs, k) => pairs.map(([a, b], q) => <p key={`${k}-${q}`} style={{ padding: '6px 0', borderTop: q ? undefined : '1px solid var(--line)' }}>{part.length > 1 && <span className="note" style={{ display: 'inline-block', width: 76 }}>{q ? '' : `${k + 1}라운드`}</span>}{name(a)}<span className="vs">vs</span>{name(b)}</p>))}
          </div>
        ))}
      </section>
    </div>
  );
}

function Manage({ state, pvp, onGone }: { state: PvpTeacherState; pvp: ReturnType<typeof usePvpTeacher>; onGone: () => void }) {
  const { control, busy, waiting } = pvp;
  const chars = useCharacters();
  const active = state.days.find((d) => d.phase === 'LOCKED') ?? state.days.find((d) => d.phase === 'OPEN') ?? state.days.find((d) => d.phase === 'WAIT') ?? state.days[state.days.length - 1];
  const [dayPick, setDayPick] = useState<number | null>(null);
  const day = state.days.find((d) => d.id === dayPick) ?? active;
  const list = state.matchups.filter((m) => m.day_id === day.id);
  const next = list.flatMap((m) => m.list.map((b) => ({ m, b }))).find((x) => x.b.status !== 'DONE');
  const [mPick, setMPick] = useState<number | null>(null);
  const cur = list.find((m) => m.id === mPick) ?? next?.m ?? list[0];
  const flow = day.phase === 'LOCKED' ? next?.m.id ?? null : null;
  useEffect(() => { setMPick(null); }, [flow]);   // 중계가 다음 대진으로 넘어가면 아래 화면도 따라간다
  const [see, setSee] = useState(false);
  const [openB, setOpenB] = useState<number | null>(null);
  const [due, setDue] = useState(toLocal(day.due_at));
  useEffect(() => { setDue(toLocal(day.due_at)); }, [day.id, day.due_at]);
  const roster = state.rosters[String(day.id)] ?? [];
  const absent = roster.filter((r) => !r.present).map((r) => r.student_id);
  const guild = (id: number) => state.guilds.find((g) => g.id === id);
  const editable = (day.phase === 'WAIT' || day.phase === 'OPEN') && state.event.status === 'LIVE';
  const sent = (id: number, no: number) => state.squads.find((s) => s.day_id === day.id && s.student_id === id && s.squad_no === no);
  const need = new Map<string, { m: PvpMember; no: number }>();
  if (day.phase === 'OPEN') {
    // 경기 수가 나온 사람보다 적으면(연습 경기) 실제로 나갈 사람의 편성만 기다린다
    const plays = (m: PvpMatchup, r: PvpMember) => {
      const order = m.a === r.guild_id ? m.order_a : m.order_b;
      if (order) return order.some((o) => o.student_id === r.student_id);
      return roster.filter((x) => x.guild_id === r.guild_id && x.present).sort((a, b) => a.rnk - b.rnk).slice(0, m.bouts).includes(r);
    };
    roster.filter((r) => r.present).forEach((r) => {
      const games = list.filter((m) => m.a === r.guild_id || m.b === r.guild_id);
      if (!games.length || games.some((m) => plays(m, r))) need.set(`${r.student_id}-1`, { m: r, no: 1 });
    });
    // 순서를 아직 내지 않은 팀은 서버의 기본 순서와 같은 방법으로 두 번 나갈 사람을 정해 둔다
    list.forEach((m) => ([[m.a, m.order_a], [m.b, m.order_b]] as const).forEach(([g, order]) => {
      const here = roster.filter((r) => r.guild_id === g && r.present).sort((a, b) => a.rnk - b.rnk);
      const able = here.filter((r) => r.usable >= MULTI_MIN); const more = Math.max(0, m.bouts - here.length);
      [2, 3].forEach((no) => {
        const ids = order ? order.filter((o) => o.squad_no === no).map((o) => o.student_id) : able.slice(0, Math.max(0, more - (no - 2) * able.length)).map((r) => r.student_id);
        here.filter((r) => ids.includes(r.student_id)).forEach((r) => need.set(`${r.student_id}-${no}`, { m: r, no }));
      });
    }));
  }
  const late = [...need.values()].filter((x) => !sent(x.m.student_id, x.no));
  const noOrder = list.flatMap((m) => [m.ordered_a ? null : m.a, m.ordered_b ? null : m.b]).filter((x) => x !== null).length;
  const all = list.flatMap((m) => m.list);
  const step = day.phase === 'WAIT' ? 0 : day.phase === 'OPEN' ? 1 : day.phase === 'LOCKED' && !all.every((b) => b.status === 'DONE') ? 2 : 3;
  const ask = (text: string, job: () => void) => { if (window.confirm(text)) job(); };

  return (
    <>
      <div className="box" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <span style={{ flex: '1 1 260px' }}>{state.event.status === 'FINISHED' ? '끝난 대회입니다.' : state.event.audience === 'TEST' ? <><b>테스트 대회</b> · 학생에게는 보이지 않습니다.</> : <><b>학생에게 공개된 대회</b></>}</span>
        <button type="button" className="pr" onClick={() => openPvpScreen(state.event.id)}>중계 창 열기</button>
        {state.event.status === 'LIVE' && state.event.audience === 'TEST' && <button type="button" disabled={busy} onClick={() => ask('이 대회를 학생에게 공개할까요? 지금까지 낸 테스트 편성과 결과도 그대로 보입니다.', () => void control('PUBLISH'))}>학생에게 공개</button>}
      </div>
      {state.event.audience === 'ALL' && state.events.some((e) => e.audience === 'TEST' && e.status === 'LIVE') && <p className="msg er">테스트 대회가 아직 남아 있습니다. 테스트 계정에는 그 대회가 먼저 보입니다. 위에서 골라 지워 주세요.</p>}
      {day.phase === 'LOCKED' && state.event.status === 'LIVE' && all.length > 0 && <Remote eventId={state.event.id} all={list.flatMap((m) => m.list.map((b) => ({ m, b })))} busy={busy} control={control} guild={guild} />}
      <PickPanel state={state} guild={guild} />
      <div className="seg" style={{ margin: '14px 0' }}>{state.days.map((d) => <button key={d.id} type="button" aria-pressed={d.id === day.id} onClick={() => { setDayPick(d.id); setMPick(null); }}>{d.label}{d.phase === 'DONE' ? ' · 끝' : ''}</button>)}</div>
      <ol className="stp">{['준비', '편성 받기', '경기 진행', '결과'].map((t, i) => <li key={t} className={i < step ? 'dn' : i === step ? 'on' : ''}>{i + 1}. {t}</li>)}</ol>
      <div className="t2">
        <section>
          {state.event.status === 'LIVE' && (
            <div className="fd">
              {day.phase === 'WAIT' && <button type="button" className="pr" style={{ width: '100%' }} disabled={busy} onClick={() => void control('OPEN', day.id)}>편성 받기 시작</button>}
              {day.phase === 'OPEN' && <button type="button" className="pr" style={{ width: '100%' }} disabled={busy} onClick={() => ask(late.length || noOrder ? `${late.length ? `편성을 내지 않은 ${late.length}개(${late.map((x) => x.m.name + (x.no > 1 ? ` 스쿼드 ${x.no}` : '')).join(', ')})는 부전패가 됩니다.\n` : ''}${noOrder ? `내지 않은 출전 순서 ${noOrder}개는 기본 순서로 정합니다.\n` : ''}마감할까요? 첫 경기를 시작하기 전까지는 다시 열 수 있습니다.` : '편성을 마감하고 전투를 계산할까요? 첫 경기를 시작하기 전까지는 다시 열 수 있습니다.', () => void control('LOCK', day.id))}>편성 마감하고 전투 계산</button>}
              {day.phase === 'LOCKED' && all.every((b) => b.status === 'WAIT') && <button type="button" style={{ width: '100%' }} disabled={busy} onClick={() => ask('마감을 취소하고 편성을 다시 받을까요? 이미 낸 편성은 그대로 남고, 받아 둔 승부 예측은 지워집니다.', () => void control('REOPEN', day.id))}>다시 열어 편성 더 받기</button>}
              {day.phase === 'LOCKED' && <p className="note" style={{ marginTop: 6 }}>{all.every((b) => b.status === 'WAIT') ? `${all.some((b) => b.forfeit) ? `부전패가 있는 경기 ${all.filter((b) => b.forfeit).length}개. ` : ''}첫 경기를 시작하기 전까지 다시 열고 닫을 수 있습니다.` : '경기를 시작한 뒤에는 편성을 다시 받을 수 없습니다.'}</p>}
              {day.phase === 'LOCKED' && waiting > 0 && <p className="note wait" style={{ marginTop: 8 }}>전투 {waiting}판을 계산하는 중…</p>}
              {day.phase === 'LOCKED' && all.length > 0 && all.every((b) => b.status === 'DONE') && <button type="button" className="pr" style={{ width: '100%' }} disabled={busy} onClick={() => void control('DAY_DONE', day.id)}>{day.label} 마치{nextRound(state.days, day) ? '고 다음 라운드 편성 받기' : '기'}</button>}
              {day.phase === 'OPEN' && <p className="note" style={{ marginTop: 8 }}>편성 {need.size - late.length} / {need.size}개 제출{noOrder ? ` · 출전 순서 ${noOrder}개 남음` : late.length ? '' : ' · 모두 냈습니다'}</p>}
            </div>
          )}
          {state.event.audience === 'TEST' && day.phase === 'OPEN' && state.event.status === 'LIVE' && <Rehearsal dayId={day.id} late={[...new Set(late.map((x) => x.m.student_id))]} refresh={async () => { await pvp.query.refetch(); }} />}
          {editable && <div className="fd"><label htmlFor="pvp-due">자동 마감 시각 (비워 두면 직접 마감)</label><div style={{ display: 'flex', gap: 6 }}><input id="pvp-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /><button type="button" style={{ flex: 'none' }} disabled={busy || due === toLocal(day.due_at)} onClick={() => void control('DUE', day.id, due ? new Date(due).toISOString() : null)}>저장</button></div>{day.phase === 'OPEN' && <div className="seg" style={{ marginTop: 6 }}>{[3, 5, 10].map((n) => <button key={n} type="button" disabled={busy} onClick={() => void control('DUE', day.id, new Date(Date.now() + n * 60_000).toISOString())}>{n}분 뒤 마감</button>)}</div>}{day.due_at && <p className="note" style={{ marginTop: 4 }}>{dueText(day.due_at)}에 자동으로 마감합니다. 학생 제출은 그 시각에 바로 막히고, 전투 계산은 이 화면이나 중계 창이 열려 있을 때 이어집니다.</p>}</div>}
          {!editable && <p className="fd"><b>결석</b> {absent.length ? roster.filter((r) => !r.present).map((r) => r.name).join(', ') : '없음'}</p>}
          {editable && <div className="fd"><b>결석 (누르면 바뀝니다)</b>
            {state.guilds.filter((g) => roster.some((r) => r.guild_id === g.id)).map((g) => (
              <div className="abs" key={g.id}><span><Logo guild={g} />{g.name}</span>{roster.filter((r) => r.guild_id === g.id).map((r) => <button key={r.student_id} type="button" disabled={!editable || busy} aria-pressed={!r.present} onClick={() => void control('ABSENT', day.id, r.present ? [...absent, r.student_id] : absent.filter((x) => x !== r.student_id))}>{r.name}</button>)}</div>
            ))}
            {/* 이번 라운드에 쉬는 팀은 다음에 나오는 라운드에 미리 표시해 둔다. 라운드를 마쳐도 지워지지 않는다 */}
            {state.guilds.filter((g) => !roster.some((r) => r.guild_id === g.id)).map((g) => {
              const later = state.days.find((d) => d.day_no > day.day_no && d.phase === 'WAIT' && dayGroup(d) === dayGroup(day) && (state.rosters[String(d.id)] ?? []).some((r) => r.guild_id === g.id));
              const all2 = later ? state.rosters[String(later.id)] : []; const off = all2.filter((r) => !r.present).map((r) => r.student_id);
              return later && <div className="abs" key={g.id}><span><Logo guild={g} />{g.name} <small className="note">이번엔 쉼 · {later.label}부터</small></span>{all2.filter((r) => r.guild_id === g.id).map((r) => <button key={r.student_id} type="button" disabled={busy} aria-pressed={!r.present} onClick={() => void control('ABSENT', later.id, r.present ? [...off, r.student_id] : off.filter((x) => x !== r.student_id))}>{r.name}</button>)}</div>;
            })}
          </div>}
          <div className="fd"><b>대진</b>{list.map((m) => { const v = scoreOf(m); return <button key={m.id} type="button" className="mk" aria-current={m.id === cur?.id} onClick={() => { setMPick(m.id); setOpenB(null); }}>{m.seq}. {guild(m.a)?.name}<span className="vs">vs</span>{guild(m.b)?.name}<small>{m.list.some((b) => b.status === 'DONE') ? `${v[0]} : ${v[1]}${isDone(m) ? ' · 끝' : ' · 진행 중'}` : `${m.bouts}경기`}</small></button>; })}</div>
        </section>
        <div>
        {day.phase === 'OPEN' && <Progress guilds={state.guilds} roster={roster} list={list} need={[...need.values()]} sent={sent} />}
        {cur && <MatchupPanel key={cur.id} state={state} m={cur} roster={roster} editable={editable} open={day.phase === 'OPEN'} see={see} setSee={setSee} chars={chars} busy={busy} control={control} nextId={day.phase === 'LOCKED' && state.event.status === 'LIVE' ? next?.b.id ?? null : null} openB={openB} setOpenB={setOpenB} />}
        </div>
      </div>
      <h3 style={{ marginTop: 28 }}>팀 순위</h3>
      <Standings guilds={state.guilds} matchups={state.matchups} />
      <h3 style={{ marginTop: 28 }}>대회 정리</h3>
      <div className="bt" style={{ marginTop: 0 }}>
        {state.event.status === 'LIVE' && <button type="button" disabled={busy} onClick={() => ask('대회를 끝낼까요? 끝낸 뒤에는 다시 열 수 없습니다. 결과는 학생 화면에 7일 동안 남습니다.', () => void control('FINISH'))}>대회 끝내기</button>}
        <button type="button" className="dg" disabled={busy} onClick={() => ask(`'${state.event.title}' 대회를 지울까요? 편성과 결과가 모두 사라지고 되돌릴 수 없습니다.`, () => { void control('DELETE').then((ok) => { if (ok) onGone(); }); })}>대회 지우기</button>
      </div>
    </>
  );
}

/** 테스트 대회에서만: 학생 없이 선생님 혼자 대회를 끝까지 돌려 본다 */
function Rehearsal({ dayId, late, refresh }: { dayId: number; late: number[]; refresh: () => Promise<void> }) {
  const [step, setStep] = useState<[number, number] | null>(null);
  const [text, setText] = useState<{ t: string; bad?: boolean } | null>(null);
  const fill = async () => {
    setText(null); setStep([0, late.length]);
    try { const n = await fillSquads(dayId, late, (a, b) => setStep([a, b])); setText({ t: `편성 ${n}개를 채웠습니다. 이제 마감하면 됩니다.` }); } catch (e) { setText({ t: e instanceof Error ? e.message : '편성을 채우지 못했습니다.', bad: true }); }
    await refresh(); setStep(null);
  };
  return (
    <div className="box">
      <b>혼자 해 보기</b><p className="note">테스트 대회에서만 보입니다. 직접 내 보고 싶은 학생은 학생 화면에서 먼저 내고, 나머지를 한 번에 채우세요.</p>
      <div className="bt"><button type="button" className="pr" disabled={step !== null || late.length === 0} onClick={() => void fill()}>{step ? `채우는 중 ${step[0]} / ${step[1]}` : late.length ? '남은 편성 모두 채우기' : '모두 채웠습니다'}</button>
        <button type="button" onClick={() => { const url = new URL(window.location.href); url.hash = '/pvp'; window.open(url.href, 'brand-pvp-student'); }}>학생 화면 열기</button></div>
      {text && <p className={text.bad ? 'wait' : 'ok'} role="status" style={{ marginTop: 6 }}>{text.t}</p>}
    </div>
  );
}

/** 편성을 받는 동안 누가 아직 내지 않았는지 팀별로 한눈에 */
function Progress({ guilds, roster, list, need, sent }: { guilds: PvpGuild[]; roster: PvpMember[]; list: PvpMatchup[]; need: { m: PvpMember; no: number }[]; sent: (id: number, no: number) => unknown }) {
  return (
    <section className="prg" aria-label="제출 현황">
      <h3>제출 현황</h3>
      {guilds.filter((g) => roster.some((r) => r.guild_id === g.id)).map((g) => {
        const games = list.filter((m) => m.a === g.id || m.b === g.id); const done = games.filter((m) => (m.a === g.id ? m.ordered_a : m.ordered_b)).length;
        return (
          <div key={g.id}>
            <b><Logo guild={g} />{g.name}</b>
            <p>{need.filter((x) => x.m.guild_id === g.id).map((x) => { const ok = Boolean(sent(x.m.student_id, x.no)); return <span key={`${x.m.student_id}-${x.no}`} className={ok ? 'on' : ''}>{ok ? '✓ ' : ''}{x.m.name}{x.no > 1 ? ` 스쿼드 ${x.no}` : ''}</span>; })}</p>
            <em className={done === games.length ? 'ok' : 'wait'}>순서 {done} / {games.length}</em>
          </div>
        );
      })}
    </section>
  );
}

/** 중계 창을 옮겨 다니지 않고 이 화면에서 조종한다 */
function Remote({ eventId, all, busy, control, guild }: { eventId: number; all: { m: PvpMatchup; b: PvpBout }[]; busy: boolean; control: ReturnType<typeof usePvpTeacher>['control']; guild: (id: number) => PvpGuild | undefined }) {
  const { status, command } = useRemotePanel();
  const on = status !== null && status.event === eventId;
  const live = on && status.ready;
  const left = all.filter((x) => x.b.status !== 'DONE');
  const now = all.find((x) => x.b.id === (live ? status.playing : null)) ?? null;
  const show = now ?? left[0] ?? null;
  const title = show ? `${boutNames(show.m.list.length)[show.b.no - 1]}전 · ${guild(show.m.a)?.name} ${show.b.a?.name} 대 ${guild(show.m.b)?.name} ${show.b.b?.name}` : '';
  return (
    <div className="rmt">
      <div className="hd"><p><b>{now ? '중계 중' : left.length ? '다음 경기' : '모든 경기가 끝났습니다'}</b> {title}</p><p className="note">남은 경기 {left.length} / {all.length}{left.length ? ` · 약 ${leftMinutes(left.map((x) => x.b))}분` : ''}</p></div>
      {!on ? <div className="bt"><p className="note" style={{ flex: '1 1 260px' }}>중계 창이 열려 있지 않습니다. 열어 두면 여기서 조종할 수 있습니다.</p><button type="button" className="pr" onClick={() => openPvpScreen(eventId)}>중계 창 열기</button></div>
        : !live ? <p className="wait">중계 창에서 ‘중계 준비 완료’를 한 번 눌러 주세요. 소리를 켜려면 꼭 필요합니다.</p>
          : <div className="bt">
            {now
              ? <><button type="button" className="pr" onClick={() => command('PAUSE')} disabled={Boolean(now.b.forfeit)}>{status.paused ? '이어서 재생' : '일시정지'}</button>
                <button type="button" onClick={() => command('SKIP')}>{now.b.status === 'DONE' ? '대진표로' : '결과로 건너뛰기'}</button>
                <button type="button" onClick={() => command('RESTART')} disabled={Boolean(now.b.forfeit)}>처음부터</button></>
              : left.length > 0 && <button type="button" className="pr" disabled={busy || !left[0].b.ready} onClick={() => command('START')}>{status.count !== null ? `지금 시작 (${status.count}초 뒤 자동)` : left[0].b.status === 'LIVE' ? '이어서 중계' : '다음 경기 시작'}</button>}
            <button type="button" aria-pressed={status.auto} onClick={() => command('AUTO')}>연속 중계 {status.auto ? '켜짐' : '꺼짐'}</button>
            <button type="button" onClick={() => command('RATE')}>속도 {status.rate}배</button>
            <button type="button" disabled={status.vol <= 20} aria-label="소리 작게" onClick={() => command('VOL_DOWN')}>소리 −</button>
            <button type="button" disabled={status.vol >= 100} aria-label="소리 크게" onClick={() => command('VOL_UP')}>소리 + ({status.vol}%)</button>
            <button type="button" onClick={() => command('MUTE')}>{status.mute ? '소리 켜기' : '소리 끄기'}</button>
          </div>}
      {live && status.auto && <p className="note" style={{ marginTop: 6 }}>한 경기가 끝나면 다음 경기를 스스로 시작합니다. 멈추려면 ‘연속 중계’를 끄세요.</p>}
      {left.some((x) => x.b.status === 'LIVE') && !on && <button type="button" disabled={busy} style={{ marginTop: 8 }} onClick={() => { const x = left.find((y) => y.b.status === 'LIVE'); if (x && window.confirm('중계 없이 결과를 공개할까요?')) void control('REVEAL', x.b.id); }}>중계하던 경기 결과 공개</button>}
    </div>
  );
}

function MatchupPanel({ state, m, roster, editable, open, see, setSee, chars, busy, control, nextId, openB, setOpenB }: {
  state: PvpTeacherState; m: PvpMatchup; roster: PvpMember[]; editable: boolean; open: boolean; see: boolean; setSee: (v: boolean) => void; chars: ReturnType<typeof useCharacters>; busy: boolean;
  control: ReturnType<typeof usePvpTeacher>['control']; nextId: number | null; openB: number | null; setOpenB: (v: number | null) => void;
}) {
  const guild = (id: number) => state.guilds.find((g) => g.id === id);
  const side = [m.a, m.b].map((id) => roster.filter((r) => r.guild_id === id));
  const here = side.map((r) => r.filter((x) => x.present).length);
  const orders = [m.order_a, m.order_b];
  const names = boutNames(m.bouts);
  const cell = (t: 0 | 1, i: number) => {
    const o: PvpOrderItem | undefined = orders[t]?.[i];
    if (!o) return <div className={`sd${t ? ' r' : ''}`}><div><strong className="wait">순서 기다리는 중</strong></div></div>;
    const r = roster.find((x) => x.student_id === o.student_id); const s = state.squads.find((x) => x.day_id === m.day_id && x.student_id === o.student_id && x.squad_no === o.squad_no);
    return <div className={`sd${t ? ' r' : ''}`}>{see && <Board slots={s?.slots} chars={chars} />}<div><strong>{r?.name}</strong><em className={s ? 'ok' : 'wait'}>{o.squad_no > 1 ? `스쿼드 ${o.squad_no} · ` : ''}{s ? '제출 완료' : open ? '아직 안 냄' : ''}</em></div></div>;
  };
  return (
    <section>
      <div className="hd"><h2><Logo guild={guild(m.a)} />{guild(m.a)?.name}<span className="vs">vs</span>{guild(m.b)?.name}</h2>{m.list.length > 0 && <Score m={m} />}</div>
      {m.list.length === 0 && (
        <>
          <div className="rps">{([0, 1] as const).map((t) => { const r = side[t][0]; const done = t ? m.ordered_b : m.ordered_a; const twice = [2, 3].map((no) => (orders[t] ?? []).filter((o) => o.squad_no === no && !(orders[t] ?? []).some((q) => q.student_id === o.student_id && q.squad_no > no)).map((o) => roster.find((x) => x.student_id === o.student_id)?.name).join(', ')); return <div key={t}><b>대표 {r?.name}</b> {open && <span className={done ? 'ok' : 'wait'}>{done ? '순서 제출' : '순서 기다리는 중'}</span>}<small>편린 {r?.owned}명 · 완성 콜렉션 {r?.completed}개 · 출석 {here[t]}명{twice.map((names2, i) => (names2 ? ` · ${i ? '세' : '두'} 번 출전 ${names2}` : '')).join('')}</small></div>; })}</div>
          {Math.max(...here) < 5 && editable
            ? <div className="box"><p>{m.bouts > Math.min(...here) ? `모자란 만큼 두세 번 출전합니다 (${here[0]}명 대 ${here[1]}명).` : `${here[0]}명 대 ${here[1]}명 경기입니다.`}{m.bouts < Math.max(...here) ? ` ${m.bouts}명만 나가고, 누가 나갈지는 팀 대표가 고릅니다.` : ''} 경기 수를 고를 수 있습니다.</p><div className="seg">{[5, 4, 3, 2, 1].map((n) => <button key={n} type="button" aria-pressed={m.bouts === n} disabled={busy || (n !== m.bouts && n > Math.min(...here) * 3)} title={n > Math.min(...here) * 3 ? '한 사람은 세 번까지만 나갈 수 있어서 인원이 모자랍니다' : undefined} onClick={() => { if (n !== m.bouts) void control('BOUTS', m.id, n); }}>{n}경기</button>)}</div></div>
            : Math.min(...here) < 5 && <p className="note" style={{ marginBottom: 8 }}>5명이 모두 나온 팀이 있어 5경기로 진행합니다. 모자란 만큼 두세 번 출전합니다.</p>}
          {names.map((n, i) => <div className="tr" key={n}>{cell(0, i)}<div className="ct"><small>{n}</small></div>{cell(1, i)}</div>)}
          {open && <div className="bt"><button type="button" aria-pressed={see} onClick={() => setSee(!see)}>{see ? '편성 숨기기' : '제출한 편성 보기'}</button></div>}
        </>
      )}
      {m.list.map((b) => (
        <div key={b.id}>
          <BoutRow m={m} b={b} guilds={state.guilds} chars={chars} open={openB === b.id} onOpen={() => setOpenB(openB === b.id ? null : b.id)} />
          {b.id === nextId && (
            <div className="bt" style={{ justifyContent: 'center', margin: '0 0 12px' }}>
              {b.status === 'WAIT' && <button type="button" className="pr" disabled={busy || !b.ready} onClick={() => void control('START', b.id)}>중계 시작</button>}
              <button type="button" disabled={busy || !b.ready} onClick={() => { if (window.confirm('중계를 건너뛰고 결과를 바로 공개할까요?')) void control('REVEAL', b.id); }}>{b.status === 'LIVE' ? '중계 중 · 결과 바로 공개' : '중계 없이 결과 공개'}</button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
