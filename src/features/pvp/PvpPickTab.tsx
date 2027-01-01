// PVP_PICKS_V1_20261230 — 학생 승부 예측 탭: 공개된 편성을 보고 대결마다 무료 예측권 1장을 쓴다
import { useEffect, useState } from 'react';
import type { PvpFighter, PvpGuild, PvpMatchup, PvpState } from '@/lib/rpc/pvp_rpc';
import type { PvpPick, PvpPickMatchup, PvpPickState } from '@/lib/rpc/pvp_pick_rpc';
import { passiveText, useRaidPassiveCatalog } from '@/features/raid/squad/RaidPassiveView';
import { BigBoard, ClueTable, roleIndex, RoleTag } from './PvpAnalysis';
import { useClues, useEngine } from './pvpClues';
import { boutNames, dayGroup } from './pvpModel';
import { Face, Logo, nameIn, Score, type useCharacters } from './PvpParts';

export const pickLabel = (p: PvpPick, a: PvpGuild | undefined, b: PvpGuild | undefined) => (p === 'D' ? '무승부' : `${(p === 'A' ? a : b)?.name} 승리`);

/** 오늘 대결 수만큼 예측권이 있다. 예측 없이 끝난 대결(예측이 생기기 전)은 세지 않는다 */
export function todayPicks(state: PvpState, picks: PvpPickState) {
  const day = state.days.find((d) => d.id === state.day_id);
  const info = new Map(picks.matchups.map((p) => [p.id, p]));
  const today = new Set(state.days.filter((d) => day && dayGroup(d) === dayGroup(day)).map((d) => d.id));
  return state.matchups.filter((m) => today.has(m.day_id)).map((m) => ({ m, p: info.get(m.id) ?? null })).filter((x) => !(x.p && x.p.result && x.p.count === 0));
}

export function PickTab({ state, picks, chars, busy, onPick }: {
  state: PvpState; picks: PvpPickState; chars: ReturnType<typeof useCharacters>; busy: boolean; onPick: (matchupId: number, pick: PvpPick) => Promise<boolean>;
}) {
  const list = todayPicks(state, picks);
  const guild = (id: number) => state.guilds.find((g) => g.id === id);
  const open = list.find((x) => x.m.id === picks.open);
  // 내 예측권: 이미 끝났거나 시작한 대결에서 쓰지 못한 것은 사라진다
  const used = list.filter((x) => x.p?.mine).length;
  const missed = list.filter((x) => x.p && !x.p.mine && x.m.id !== picks.open && x.p.votes && x.m.list.some((b) => b.status !== 'WAIT')).length;
  return (
    <>
      <div className="pk-h">
        <p><b>무료 예측권</b><span className="pk-t" role="img" aria-label={`${list.length}장 가운데 ${list.length - used - missed}장 남음`}>{list.map((x, i) => <i key={x.m.id} className={i < used + missed ? 'off' : ''} />)}</span><strong>{list.length - used - missed}장 남음</strong></p>
        <p className="note">대결마다 1장씩 쓸 수 있어요. 맞히면 <b>무료 간식 교환권 1장</b>이 인벤토리에 들어와요. 교환권은 영화 감상 시간 직전에 간식으로 바꿔요.</p>
      </div>
      {open && open.p
        ? <OpenCard key={open.m.id} state={state} m={open.m} p={open.p} picks={picks} chars={chars} busy={busy} onPick={onPick} />
        : <p className="pk-w">{list.some((x) => x.m.list.some((b) => b.status === 'LIVE' || b.status === 'DONE') && !x.p?.result) ? '대결이 진행 중이에요. 끝나면 다음 대결의 예측이 열려요.' : list.some((x) => !x.p?.result) ? '편성이 마감되면 첫 대결의 출전 순서와 편성이 공개되고, 그때 예측할 수 있어요.' : list.length ? '오늘 예측이 모두 끝났어요.' : '아직 예측할 대결이 없어요.'}</p>}
      {list.length > 0 && <><h3 style={{ marginTop: 24 }}>오늘의 대결</h3>
        <ul className="pk-l">{list.map(({ m, p }) => {
          const a = guild(m.a); const b = guild(m.b);
          return (
            <li key={m.id} className={p?.hit ? 'hit' : ''}>
              <div className="pk-g"><span><Logo guild={a} />{a?.name}</span>{p?.result ? <Score m={m} /> : <span className="vs">vs</span>}<span>{b?.name} <Logo guild={b} /></span></div>
              <div className="pk-r">
                {p?.hit ? <b>맞혔어요! 간식 교환권 1장</b> : p?.hit === false ? <b>아쉽게 빗나갔어요</b> : p?.mine ? <b>{pickLabel(p.mine, a, b)}에 사용</b> : p && m.id !== picks.open && p.votes && m.list.some((x) => x.status !== 'WAIT') ? <span>예측하지 않음</span> : m.id === picks.open ? <span className="wait">예측 받는 중</span> : <span>차례를 기다리는 중</span>}
                {p?.mine && p.hit !== null && <span>내 예측 {pickLabel(p.mine, a, b)}</span>}
                {p?.votes && p.count > 0 && <Votes p={p} a={a} b={b} />}
                {p?.result && p.count > 0 && <span>맞힌 사람 {p.hits.length}명{p.hits.length > 0 && <> · {p.hits.join(', ')}</>}</span>}
              </div>
            </li>
          );
        })}</ul></>}
    </>
  );
}

export function Votes({ p, a, b }: { p: PvpPickMatchup; a: PvpGuild | undefined; b: PvpGuild | undefined }) {
  const v = p.votes!;
  return (
    <div className="pk-v" role="img" aria-label={`${a?.name} 승리 ${v.A}명, 무승부 ${v.D}명, ${b?.name} 승리 ${v.B}명`}>
      {v.A > 0 && <i className="a" style={{ flex: v.A }}>{v.A}명</i>}{v.D > 0 && <i className="d" style={{ flex: v.D }}>무 {v.D}명</i>}{v.B > 0 && <i className="b" style={{ flex: v.B }}>{v.B}명</i>}
    </div>
  );
}

function OpenCard({ state, m, p, picks, chars, busy, onPick }: {
  state: PvpState; m: PvpMatchup; p: PvpPickMatchup; picks: PvpPickState; chars: ReturnType<typeof useCharacters>; busy: boolean; onPick: (matchupId: number, pick: PvpPick) => Promise<boolean>;
}) {
  const [sel, setSel] = useState<PvpPick | null>(p.mine);
  useEffect(() => { if (p.mine) setSel(p.mine); }, [p.mine]);
  const a = state.guilds.find((g) => g.id === m.a); const b = state.guilds.find((g) => g.id === m.b);
  const mine = state.me?.guild_id;
  // 전력 분석(PVP_ANALYSIS_V1_20270102): 한 경기씩 크게 보여 준다
  const engine = useEngine();
  const clues = useClues(engine, picks.lineup.flatMap((x) => [x.a?.slots, x.b?.slots]));
  const catalog = useRaidPassiveCatalog().data?.characters;
  const [no, setNo] = useState(1);
  const bout = picks.lineup.find((x) => x.no === no) ?? picks.lineup[0];
  const ids = bout ? [...(bout.a?.slots ?? []), ...(bout.b?.slots ?? [])].map((s) => s.character_id) : [];
  const [seen, setSeen] = useState<{ id: number; right: boolean } | null>(null);
  const ace = clues(bout?.a?.slots)?.ace.id ?? clues(bout?.b?.slots)?.ace.id ?? null;
  const cur = seen && ids.includes(seen.id) ? seen : ace !== null ? { id: ace, right: !bout?.a?.slots.length } : null;
  const role = cur ? roleIndex(engine, cur.id) : null;
  const button = (k: PvpPick, why: string | null) => (
    <button type="button" className={`k${k}`} aria-pressed={sel === k} disabled={busy || why !== null} onClick={() => setSel(k)}>
      <b>{k === 'D' ? '무승부' : `${(k === 'A' ? a : b)?.name} 승리`}</b>{why && <span>{why}</span>}
    </button>
  );
  const side = (f: PvpFighter | null, right: boolean) => (
    <div className={`an-s${right ? ' r' : ''}`}>
      <p className={right ? 't1' : 't0'}>{f?.name}{f && f.student_id === state.me?.id ? ' (나)' : ''}</p>
      <BigBoard slots={f?.slots ?? []} right={right} engine={engine} chars={chars} sel={cur?.right === right ? cur.id : null} onSel={(id) => setSeen({ id, right })} />
      <small>{right ? '편린을 누르면 스킬이 나와요' : '맨 윗줄이 앞줄이에요'}</small>
    </div>
  );
  return (
    <section className="pk-o">
      <h2><Logo guild={a} />{a?.name}<span className="vs">vs</span>{b?.name} <Logo guild={b} /></h2>
      <p className="note" style={{ textAlign: 'center' }}>편성과 전력 분석을 비교하고 대결 결과를 골라요. {picks.lineup.length}경기 가운데 더 많이 이긴 팀이 승리해요.</p>
      {picks.lineup.length > 1 && <div className="seg an-t">{picks.lineup.map((x) => <button key={x.id} type="button" aria-pressed={x.no === bout?.no} onClick={() => { setNo(x.no); setSeen(null); }}>{boutNames(picks.lineup.length)[x.no - 1]}전{x.a?.student_id === state.me?.id || x.b?.student_id === state.me?.id ? ' · 내 경기' : ''}</button>)}</div>}
      {bout && (
        <div className="an-w">
          {side(bout.a, false)}
          <div className="an-m"><ClueTable bout={bout} names={[a?.name ?? '', b?.name ?? '']} engine={engine} chars={chars} clues={clues} /></div>
          {side(bout.b, true)}
        </div>
      )}
      {cur && (
        <div className="an-k" aria-live="polite"><Face id={cur.id} />
          <div><p><strong>{nameIn(chars, cur.id)}</strong>{role !== null && <RoleTag i={role} />}</p>
            {(catalog?.[String(cur.id)] ?? []).map((x) => <p key={x.slot_no}><b>{x.skill_name}</b> {x.pvp_description ? passiveText(x, 'PVP') : x.description}</p>)}</div>
        </div>
      )}
      <div className="pk-f">
        <div className="pk-b">
          {button('A', mine === m.b ? '우리 팀이 지는 쪽에는 걸 수 없어요' : null)}
          {button('D', p.draw_ok ? null : `${picks.lineup.length}경기라 무승부가 없어요`)}
          {button('B', mine === m.a ? '우리 팀이 지는 쪽에는 걸 수 없어요' : null)}
          <button type="button" className="pr" disabled={busy || !state.me || !sel || sel === p.mine} onClick={() => { if (sel) void onPick(m.id, sel); }}>{p.mine ? (sel === p.mine ? `${pickLabel(p.mine, a, b)}에 사용했어요` : `${pickLabel(sel ?? p.mine, a, b)}(으)로 바꾸기`) : sel ? `${pickLabel(sel, a, b)}에 예측권 쓰기` : '결과를 골라 주세요'}</button>
        </div>
        <p className="note">첫 경기가 시작되면 마감돼요. 그전까지는 바꿀 수 있어요. 지금까지 {p.count}명 참여</p>
      </div>
    </section>
  );
}
