// PVP_ANALYSIS_V1_20270102 — 전력 분석 조각: 큰 편성판과 비교표. 학생 예측 탭과 중계 창이 함께 쓴다
import type { PvpBout, PvpSlot } from '@/lib/rpc/pvp_rpc';
import { Face, nameIn, type useCharacters } from './PvpParts';
import { ElementIcon } from './PvpSquadTab';
import { matchElements, type Clues } from './pvpClues';
import { num, type PvpEngine } from './pvpModel';

type Chars = ReturnType<typeof useCharacters>;
const ROLES = ['딜러', '버퍼', '디버퍼', '수호자'];
/** 전투 계산기의 역할 번호(메인 딜러와 서브 딜러를 나눔) → 위 네 가지 */
export const roleIndex = (engine: PvpEngine | null, id: number) => { const r = engine?.CH[String(id)]?.r; return r === undefined ? null : Math.max(0, r - 1); };
export const RoleTag = ({ i, n }: { i: number; n?: number }) => <span className={`rt c${i}`}>{ROLES[i]}{n === undefined ? '' : ` ${n}`}</span>;

/** onSel 을 주면 편린을 눌러 고를 수 있다(학생 화면). big 은 중계 창의 큰 그림 */
export function BigBoard({ slots, right, engine, chars, big, sel, onSel }: { slots: PvpSlot[]; right?: boolean; engine: PvpEngine | null; chars: Chars; big?: boolean; sel?: number | null; onSel?: (id: number) => void }) {
  return (
    <div className={`bb${right ? ' r' : ''}`}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => {
        const id = slots.find((x) => x.slot === s)?.character_id;
        if (!id) return <span key={s} className="no" aria-hidden="true" />;
        const role = roleIndex(engine, id); const e = engine?.CH[String(id)]?.pe;
        const body = <><Face id={id} big={big} />{e && <ElementIcon e={e} />}<b>{nameIn(chars, id)}</b></>;
        const cls = role === null ? '' : `c${role}`;
        return onSel
          ? <button key={s} type="button" className={cls} aria-pressed={sel === id} aria-label={`${nameIn(chars, id)} ${role === null ? '' : ROLES[role]} 스킬 보기`} onClick={() => onSel(id)}>{body}</button>
          : <span key={s} className={cls}>{body}</span>;
      })}
    </div>
  );
}

const Level = ({ n, right }: { n: number; right?: boolean }) => <span className={`lv${right ? ' r' : ''}`} role="img" aria-label={`5칸 가운데 ${n}칸`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>;

/** 두 편성의 전력 분석. 어느 쪽이 이길지는 적지 않는다(실제 화력 합계는 답이 거의 드러나 일부러 뺐다) */
export function ClueTable({ bout, names, engine, chars, clues }: { bout: PvpBout; names: [string, string]; engine: PvpEngine | null; chars: Chars; clues: (s: PvpSlot[] | null | undefined) => Clues | null }) {
  const sa = bout.a?.slots ?? []; const sb = bout.b?.slots ?? [];
  if (!sa.length || !sb.length) return <p className="an-no">{!sa.length && !sb.length ? '두 사람 모두 편성을 내지 않아 승자가 없습니다' : `${(!sa.length ? bout.a : bout.b)?.name} 편성 미제출 · ${(!sa.length ? bout.b : bout.a)?.name} 부전승`}</p>;
  const a = clues(sa); const b = clues(sb);
  if (!engine || !a || !b) return <p className="an-no" role="status">전력을 분석하는 중…</p>;
  const who = (ids: number[]) => [...new Set(ids.map((id) => nameIn(chars, id)))].join(', ');
  const pct = (v: number) => `${Math.round(v)}%`;
  /** [값, 설명]. 값이 null 이면 '없음' */
  type Cell = [string | null, string];
  const boost = (c: Clues): Cell => (c.boost < 0.5 ? [null, '강화해 줄 편린이 없어요'] : [`+${pct(c.boost)}`, c.boosted ? `${nameIn(chars, c.boosted.id)} +${pct(c.boosted.pct)}로 가장 커요` : '모두 비슷하게']);
  const curb = (c: Clues): Cell => {
    if (!c.debuffers.length) return [null, '디버퍼가 없어요'];
    const more = c.expose >= 0.5 ? `받는 피해 +${pct(c.expose)}` : '';
    if (c.cut < 0.5) return more ? [more, who(c.debuffers)] : [null, who(c.debuffers)];
    return [`−${pct(c.cut)}`, [who(c.debuffers), more].filter(Boolean).join(' · ')];
  };
  const hold = (c: Clues): Cell => (c.guards.length ? [`편린 ${c.tank.toFixed(1)}명 몫`, who(c.guards)] : [null, '수호자가 없어요']);
  const fit = (x: PvpSlot[], y: PvpSlot[]): Cell => {
    const { good, bad } = matchElements(engine, x, y);
    return good.length + bad.length === 0 ? ['비슷함', '유리도 불리도 없어요'] : [[good.length ? `유리 ${good.length}` : '', bad.length ? `불리 ${bad.length}` : ''].filter(Boolean).join(' · '), who([...good, ...bad])];
  };
  const rows: [string, string, Cell, Cell][] = [
    ['강화', '동료를 더 세게 한 정도', boost(a), boost(b)],
    ['견제', '상대 공격을 줄인 정도', curb(a), curb(b)],
    ['버티는 힘', '수호자가 막는 양', hold(a), hold(b)],
    ['속성', '처음 맞붙는 상대 기준', fit(sa, sb), fit(sb, sa)],
  ];
  const roles = (c: Clues) => <div className="rts">{c.roles.map((n, i) => (n > 0 ? <RoleTag key={ROLES[i]} i={i} n={n} /> : null))}</div>;
  const cell = ([v, s]: Cell) => <><div className={`v${v ? '' : ' none'}`}>{v ?? '없음'}</div><div className="s">{s}</div></>;
  return (
    <table className="an">
      <thead><tr><th scope="col" className="t0">{names[0]}</th><th scope="col">전력 분석</th><th scope="col" className="t1">{names[1]}</th></tr></thead>
      <tbody>
        <tr><td><div className="p">{num(a.power)}</div></td><th scope="row">공명력 합</th><td><div className="p">{num(b.power)}</div></td></tr>
        <tr><td>{roles(a)}</td><th scope="row">역할 구성</th><td>{roles(b)}</td></tr>
        <tr><td><div className="ac"><span className="v">{nameIn(chars, a.ace.id)}</span><Level n={a.ace.level} /></div></td><th scope="row">에이스 화력<small className="s">가장 센 편린</small></th><td><div className="ac"><Level n={b.ace.level} right /><span className="v">{nameIn(chars, b.ace.id)}</span></div></td></tr>
        {rows.map(([k, hint, x, y]) => <tr key={k}><td>{cell(x)}</td><th scope="row">{k}<small className="s">{hint}</small></th><td>{cell(y)}</td></tr>)}
      </tbody>
    </table>
  );
}
