// PVP_ANALYSIS_V1_20270102 — 중계 창: 예측 마감 직후의 승률 공개 화면과 이변 화면
import type { PvpBout, PvpGuild, PvpMatchup } from '@/lib/rpc/pvp_rpc';
import type { PvpPickMatchup } from '@/lib/rpc/pvp_pick_rpc';
import { boutNames, num } from '@/features/pvp/pvpModel';
import { Board, Face, Logo, nameIn, type useCharacters } from '@/features/pvp/PvpParts';
import { roleIndex } from '@/features/pvp/PvpAnalysis';
import { tierOf, TIERS, UPSET, useEngine } from '@/features/pvp/pvpClues';

type Guild = (id: number) => PvpGuild | undefined;
type Chars = ReturnType<typeof useCharacters>;

/** 승률 공개를 보여 주는 시간(초) */
export const oddsSeconds = (bouts: number) => 8 + bouts * 2;

export function OddsBoard({ m, p, odds, guild, chars }: { m: PvpMatchup; p: PvpPickMatchup | undefined; odds: (b: PvpBout) => number | null; guild: Guild; chars: Chars }) {
  const a = guild(m.a); const b = guild(m.b); const many = m.list.length > 2;
  const power = (x: PvpBout['a']) => num((x?.slots ?? []).reduce((z, s) => z + (chars?.find((c) => c.character_id === s.character_id)?.raid_power ?? 0), 0));
  const votes = p?.votes && p.count > 0 ? ([['a', `${a?.name}`, p.votes.A], ['d', '무승부', p.votes.D], ['b', `${b?.name}`, p.votes.B]] as [string, string, number][]).filter((v) => v[2] > 0) : [];
  return (
    <div className={`idle pkb ods${many ? ' many' : ''}`} role="status">
      <header><h2 className="t0"><Logo guild={a} />{a?.name}</h2><div><h1>전력 분석 공개</h1><p>예측이 마감되었습니다</p></div><h2 className="t1">{b?.name} <Logo guild={b} /></h2></header>
      <div className="odl" style={{ ['--n' as string]: m.list.length }}>
        {m.list.map((x) => {
          const v = odds(x); const t = v === null ? null : tierOf(v); const gone = !x.a?.slots.length || !x.b?.slots.length;
          const side = (f: PvpBout['a'], mine: number | null, r: boolean) => (
            <div className={`ods-t${r ? ' r' : ''}`}><p><b className={r ? 't1' : 't0'}>{f?.name}</b> 공명력 {power(f)}</p><strong className={mine !== null && mine < 3 ? 'hi' : ''}>{gone ? (f?.slots.length ? '부전승' : '편성 미제출') : mine === null ? '분석 중' : TIERS[mine]}</strong></div>
          );
          return (
            <section key={x.id}>
              <Board slots={x.a?.slots} chars={chars} />
              {side(x.a, t, false)}
              <h3>{boutNames(m.list.length)[x.no - 1]}전</h3>
              {side(x.b, t === null ? null : 6 - t, true)}
              <div className="r"><Board slots={x.b?.slots} chars={chars} /></div>
              {t !== null && <div className="scl" role="img" aria-label={`${x.a?.name} ${TIERS[t]}, ${x.b?.name} ${TIERS[6 - t]}`}>{TIERS.map((k, i) => <i key={k} className={i === t ? 'on' : i < 3 ? 'a' : i > 3 ? 'b' : ''} />)}</div>}
            </section>
          );
        })}
      </div>
      <footer>{votes.length > 0 ? <><p>우리 반의 예측</p><div className="odv">{votes.map(([c, name, n]) => <span key={c} className={c} style={{ flexGrow: n }}>{name} {n}명</span>)}</div></> : <p>곧 첫 경기를 시작합니다</p>}</footer>
    </div>
  );
}

/** tier: 이긴 쪽의 승률 단계(5 매우 낮음, 6 기적이 필요함) */
export function UpsetBoard({ m, b, win, tier, guild, chars }: { m: PvpMatchup; b: PvpBout; win: 0 | 1; tier: number; guild: Guild; chars: Chars }) {
  const engine = useEngine();
  const f = win ? b.b : b.a; const g = guild(win ? m.b : m.a);
  return (
    <div className="bye ups" role="status">
      <p>{boutNames(m.list.length)[b.no - 1]}전 결과</p>
      <h1>{tier > UPSET ? '기적!' : '이변!'}</h1>
      <h2><Logo guild={g} /><span className={win ? 't1' : 't0'}>{g?.name}</span> {f?.name} 승리</h2>
      <div className={`upf${win ? ' r' : ''}`}>{(f?.slots ?? []).map((s) => <span key={s.slot} className={`c${roleIndex(engine, s.character_id) ?? 0}`} title={nameIn(chars, s.character_id)}><Face id={s.character_id} big /></span>)}</div>
      <p>승률 <b>‘{TIERS[tier]}’</b>을 뒤집었습니다</p>
    </div>
  );
}
