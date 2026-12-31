// PVP_TEAMS_V1_20261231 — 선생님이 참가 학생을 팀에 나누어 넣고 대회를 만드는 화면
import { useMemo, useState, type ReactNode } from 'react';
import type { PvpDayInput } from '@/lib/rpc/pvp_rpc';
import type { PvpEntrant, PvpTeamInput } from '@/lib/rpc/pvp_team_rpc';
import { leaguePairs, num, splitRounds } from '@/features/pvp/pvpModel';

const MAX = 5; const MIN_SQUAD = 5; const MAX_TEAMS = 8;
interface Team { name: string; ids: number[] }

export function TeamMaker({ students, busy, blocked, onCreate }: {
  students: PvpEntrant[]; busy: boolean; blocked: (audience: 'TEST' | 'ALL') => ReactNode;
  onCreate: (title: string, audience: 'TEST' | 'ALL', teams: PvpTeamInput[], days: PvpDayInput[]) => Promise<void>;
}) {
  const [title, setTitle] = useState('자유 팀 PVP');
  const [audience, setAudience] = useState<'TEST' | 'ALL'>('ALL');
  const [teams, setTeams] = useState<Team[]>([{ name: '1팀', ids: [] }, { name: '2팀', ids: [] }]);
  const [on, setOn] = useState(0);   // 지금 학생을 넣고 있는 팀
  const [once, setOnce] = useState(false);
  const by = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const full = teams[on].ids.length >= MAX;
  // 고른 팀에 넣는다. 이미 그 팀이면 빼고, 다른 팀이면 옮긴다
  const tap = (id: number) => setTeams(teams.map((t, i) => ({ ...t, ids: i === on && !t.ids.includes(id) ? [...t.ids, id] : t.ids.filter((x) => x !== id) })));
  const remove = (i: number) => { setTeams(teams.filter((_, k) => k !== i)); setOn(0); };
  const add = () => { let n = teams.length + 1; while (teams.some((t) => t.name === `${n}팀`)) n += 1; setTeams([...teams, { name: `${n}팀`, ids: [] }]); setOn(teams.length); };

  const filled = teams.filter((t) => t.ids.length > 0);   // 빈 팀은 빼고 만든다
  const count = filled.length;
  const single = once && count > 2 && count % 2 === 0;
  const rounds = useMemo(() => (count < 2 ? [] : single ? [Array.from({ length: count / 2 }, (_, i) => [i * 2, i * 2 + 1] as [number, number])] : splitRounds(leaguePairs(Array.from({ length: count }, (_, i) => i), 1).flat())), [single, count]);
  const sizes = filled.map((t) => t.ids.length);
  const stop = blocked(audience);
  return (
    <div className="t2">
      <section>
        <div className="fd"><b>{teams[on].name}에 넣을 학생 ({teams[on].ids.length} / {MAX}명)</b>
          <p className="note">오른쪽에서 팀을 고른 뒤 이름을 누르세요. 다시 누르면 빠집니다.</p>
          <div className="seg tm-p">{students.map((s) => { const at = teams.findIndex((t) => t.ids.includes(s.id)); return (
            <button key={s.id} type="button" aria-pressed={at === on} className={at >= 0 && at !== on ? 'els' : ''} disabled={s.usable < MIN_SQUAD || (full && at !== on)} title={s.usable < MIN_SQUAD ? '쓸 수 있는 편린이 5명보다 적습니다' : undefined} onClick={() => tap(s.id)}>{s.name}{at >= 0 && at !== on && <small>{teams[at].name}</small>}</button>); })}</div>
          {full && <p className="note wait">한 팀은 5명까지입니다.</p>}</div>
        <div className="fd"><label htmlFor="pvp-tt">대회 이름</label><input id="pvp-tt" type="text" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="fd"><b>누구에게 보일까요?</b><div className="seg">
          <button type="button" aria-pressed={audience === 'ALL'} onClick={() => setAudience('ALL')}>학생에게 바로 공개</button>
          <button type="button" aria-pressed={audience === 'TEST'} onClick={() => setAudience('TEST')}>테스트 (선생님·테스트 계정만)</button>
        </div></div>
        {stop}
        <button type="button" className="pr" style={{ width: '100%' }} disabled={busy || count < 2 || Boolean(stop)} onClick={() => void onCreate(title, audience, filled.map((t) => ({ name: t.name, members: t.ids })), rounds.map((pairs, i) => ({ label: rounds.length > 1 ? `${i + 1}라운드` : '경기', due_at: null, pairs, grp: 1 })))}>{busy ? '만드는 중…' : count < 2 ? '두 팀 이상에 학생을 넣어 주세요' : '이 팀으로 대회 만들기'}</button>
      </section>
      <section>
        <div className="tm-g">{teams.map((t, i) => (
          <div key={i} className={`tm${i === on ? ' on' : ''}`} onClick={() => setOn(i)}>
            <input type="text" aria-label={`${i + 1}번째 팀 이름`} value={t.name} maxLength={20} onChange={(e) => setTeams(teams.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
            <p>{t.ids.length ? t.ids.map((id) => by.get(id)?.name).join(', ') : '아직 학생이 없습니다'}</p>
            {t.ids.length > 0 && <p className="note">{t.ids.length}명 · 평균 공명력 {num(Math.round(t.ids.reduce((a, id) => a + (by.get(id)?.power ?? 0), 0) / t.ids.length))}</p>}
            <div className="seg"><button type="button" aria-pressed={i === on} onClick={(e) => { e.stopPropagation(); setOn(i); }}>{i === on ? '넣는 중' : '이 팀에 넣기'}</button>{teams.length > 2 && <button type="button" onClick={(e) => { e.stopPropagation(); remove(i); }}>팀 빼기</button>}</div>
          </div>))}</div>
        {teams.length < MAX_TEAMS && <button type="button" onClick={add}>팀 추가</button>}
        {count > 2 && <div className="fd" style={{ marginTop: 16 }}><b>대진</b><div className="seg"><button type="button" aria-pressed={!single} onClick={() => setOnce(false)}>모든 팀과 한 번씩</button><button type="button" aria-pressed={single} disabled={count % 2 === 1} title={count % 2 ? '팀 수가 짝수일 때만 고를 수 있습니다' : undefined} onClick={() => setOnce(true)}>팀마다 한 번만</button></div></div>}
        {rounds.length > 0 && <div style={{ marginTop: 16 }}>{rounds.map((pairs, i) => <p key={i} className="tm-r"><b>{rounds.length > 1 ? `${i + 1}라운드` : '경기'}</b>{pairs.map(([a, b]) => `${filled[a].name} vs ${filled[b].name} (${Math.max(sizes[a], sizes[b])}경기)`).join(' · ')}</p>)}</div>}
        {count > 1 && Math.max(...sizes) !== Math.min(...sizes) && <p className="note">인원이 적은 팀은 편린이 6명 이상인 학생이 모자란 만큼 더 출전합니다.</p>}
      </section>
    </div>
  );
}
