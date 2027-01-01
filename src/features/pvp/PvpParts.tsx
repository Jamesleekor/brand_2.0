// PVP_LEAGUE_V1_20261227 — PVP 화면들이 함께 쓰는 조각
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { pvpRpc, type PvpBout, type PvpFighter, type PvpGuild, type PvpMatchup, type PvpSlot, type PvpUnitStat } from '@/lib/rpc/pvp_rpc';
import { fetchSimCharacters, type SimCharacter } from '@/features/raid/squad/raidSimRoom';
import { boutNames, isDone, num, pvpBase, scoreOf, standingsOf, type Standing } from './pvpModel';
import './pvp.css';

/** faces.webp 안에서의 순서 */
const FACE_IDS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 103, 104, 105, 1, 2, 3];

/** big: 중계 창의 큰 그림(faces_l.webp, 한 칸 200px). 순서는 faces.webp 와 같다 */
export function Face({ id, big }: { id: number; big?: boolean }) {
  const i = FACE_IDS.indexOf(id);
  if (i < 0) return <i className="fc" aria-hidden="true" />;
  return <i className="fc" aria-hidden="true" style={{ backgroundImage: `url(${pvpBase}img/${big ? 'faces_l.webp?v=1' : 'faces.webp?v=2'})`, backgroundSize: '1200% 800%', backgroundPosition: `${((i % 12) / 11) * 100}% ${(Math.floor(i / 12) / 7) * 100}%` }} />;
}

export function useCharacters() {
  const query = useQuery({ queryKey: ['raid-sim-characters'], queryFn: () => fetchSimCharacters(supabase), staleTime: 5 * 60_000 });
  return query.data ?? null;
}
export const nameIn = (chars: SimCharacter[] | null, id: number) => chars?.find((c) => c.character_id === id)?.name ?? '';

export function Logo({ guild }: { guild: PvpGuild | undefined }) {
  return guild?.logo_url ? <img className="logo" src={guild.logo_url} alt="" /> : null;
}

export function Board({ slots, chars }: { slots: PvpSlot[] | null | undefined; chars: SimCharacter[] | null }) {
  return (
    <div className="bd">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => {
        const u = slots?.find((x) => x.slot === s);
        return <span key={s} className={u ? 'on' : ''} title={u ? nameIn(chars, u.character_id) : undefined}>{u && <Face id={u.character_id} />}</span>;
      })}
    </div>
  );
}

function Fighter({ f, right, chars, hidden }: { f: PvpFighter | null; right?: boolean; chars: SimCharacter[] | null; hidden: string }) {
  const power = f && chars ? f.slots.reduce((a, x) => a + (chars.find((c) => c.character_id === x.character_id)?.raid_power ?? 0), 0) : 0;
  return (
    <div className={`sd${right ? ' r' : ''}`}>
      <Board slots={f?.slots} chars={chars} />
      <div><strong>{f ? f.name : '비공개'}</strong><em>{f ? `${f.squad_no > 1 ? `스쿼드 ${f.squad_no} · ` : ''}${f.slots.length ? `공명력 합 ${num(power)}` : '편성을 내지 않음 (부전패)'}` : hidden}</em></div>
    </div>
  );
}

export function BoutRow({ m, b, guilds, chars, meId, open, onOpen }: { m: PvpMatchup; b: PvpBout; guilds: PvpGuild[]; chars: SimCharacter[] | null; meId?: number; open: boolean; onOpen: () => void }) {
  const winner = b.win === null ? null : guilds.find((g) => g.id === (b.win ? m.b : m.a));
  const mine = meId !== undefined && (b.a?.student_id === meId || b.b?.student_id === meId);
  return (
    <>
      <div className={`mt${b.status === 'LIVE' ? ' now' : mine ? ' me' : ''}`}>
        <Fighter f={b.a} chars={chars} hidden="차례가 되면 공개" />
        <div className="ct">
          <small>{boutNames(m.list.length)[b.no - 1]}{mine ? ' · 내 경기' : ''}</small>
          {b.status === 'DONE' && winner ? <span className={b.win ? 't1' : 't0'}>{winner.name} {b.forfeit ? '부전승' : '승'}</span> : b.status === 'DONE' ? <span>승자 없음</span> : b.status === 'LIVE' ? <span className="wait">대결 중</span> : <span>대기</span>}
          {b.status === 'DONE' && !b.forfeit && <button type="button" aria-expanded={open} onClick={onOpen}>{open ? '기록 닫기' : '전투 기록 보기'}</button>}
        </div>
        <Fighter f={b.b} right chars={chars} hidden="차례가 되면 공개" />
      </div>
      {open && b.status === 'DONE' && !b.forfeit && <Report m={m} b={b} guilds={guilds} chars={chars} />}
    </>
  );
}

const guardOf = (s: PvpUnitStat) => s.take + s.block + s.heal;

function Report({ m, b, guilds, chars }: { m: PvpMatchup; b: PvpBout; guilds: PvpGuild[]; chars: SimCharacter[] | null }) {
  const query = useQuery({ queryKey: ['pvp-report', b.id], queryFn: () => pvpRpc.report(supabase, b.id), staleTime: Infinity });
  if (query.isError) return <p className="msg er" role="alert">{query.error instanceof Error ? query.error.message : '전투 기록을 불러오지 못했어요.'}</p>;
  if (!query.data) return <p className="note" style={{ padding: 16 }}>전투 기록을 불러오는 중…</p>;
  const r = query.data.result;
  const max = (f: (s: PvpUnitStat) => number) => Math.max(1, ...r.stats.map(f));
  const md = max((s) => s.dmg); const ms = max((s) => s.sup); const mg = max(guardOf);
  const best = (f: (s: PvpUnitStat) => number) => r.stats.reduce((k, s, i) => (f(s) > f(r.stats[k]) ? i : k), 0);
  const tops: [string, (s: PvpUnitStat) => number][] = [['최다 피해', (s) => s.dmg], ['최고 조력자', (s) => s.sup], ['가장 많이 버틴 편린', guardOf]];
  const bar = (cls: string, label: string, v: number, mx: number) => (
    <div className={`br ${cls}`}><span>{label}</span><i><b style={{ width: `${(100 * v) / mx}%` }} /></i><strong>{num(v)}</strong></div>
  );
  const side = (t: 0 | 1) => {
    const idx = r.units.map((_, i) => i).filter((i) => r.units[i].team === t).sort((x, y) => r.stats[y].dmg + r.stats[y].sup - r.stats[x].dmg - r.stats[x].sup);
    const f = t ? b.b : b.a;
    return (
      <section className={t ? 'rb' : 'ra'}>
        <header className="rhd"><b>{f?.name}</b><span>{guilds.find((g) => g.id === (t ? m.b : m.a))?.name}</span><em>{b.win === t ? '승리' : '패배'}</em></header>
        {idx.map((i) => {
          const s = r.stats[i]; const u = r.units[i];
          const notes = [s.ko ? `${s.ko}명 쓰러뜨림` : '', s.take ? `받아낸 피해 ${num(s.take)}` : '', s.block ? `막아 준 피해 ${num(s.block)}` : '', s.heal ? `회복 ${num(s.heal)}` : ''].filter(Boolean).join(' · ');
          return (
            <div className="ru" key={i}>
              <Face id={u.id} />
              <div><h4>{nameIn(chars, u.id)}{u.dead && <small className="dn">쓰러짐</small>}</h4>{bar('kd', '피해', s.dmg, md)}{bar('ks', '강화', s.sup, ms)}{bar('kg', '버팀', guardOf(s), mg)}<p>{notes}</p></div>
            </div>
          );
        })}
      </section>
    );
  };
  return (
    <div className="rp">
      <div className="tp">
        {tops.map(([label, f]) => { const k = best(f); const u = r.units[k]; return <div key={label} className={u.team ? 'b' : ''}><Face id={u.id} /><p>{label}<b>{nameIn(chars, u.id)}</b><span>{num(f(r.stats[k]))}</span></p></div>; })}
      </div>
      <div className="lg"><span className="kd"><b>피해</b> 상대에게 준 피해</span><span className="ks"><b>강화</b> 이 편린의 버프와 디버프 덕분에 동료가 더 넣은 피해</span><span className="kg"><b>버팀</b> 받아낸 피해 + 막아 준 피해 + 회복</span></div>
      <div className="r2">{side(0)}{side(1)}</div>
      {r.judge && <p className="note" style={{ marginTop: 10 }}>시간이 다 되어 판정으로 끝난 경기예요. 남은 편린 {r.alive[0]} : {r.alive[1]}</p>}
    </div>
  );
}

export function Score({ m }: { m: PvpMatchup }) {
  const v = scoreOf(m);
  if (m.list.length === 0) return <span className="sc">vs</span>;
  return <span className="sc"><i>{v[0]}</i> : <i>{v[1]}</i></span>;
}

export function Standings({ guilds, matchups, meGuild }: { guilds: PvpGuild[]; matchups: PvpMatchup[]; meGuild?: number }) {
  const list: Standing[] = standingsOf(guilds, matchups);
  const any = matchups.some(isDone);
  return (
    <table>
      <thead><tr><th>순위</th><th>팀</th><th>승점</th><th>승</th><th>무</th><th>패</th><th>판 차이</th></tr></thead>
      <tbody>{list.map((s) => (
        <tr key={s.guild.id}><td><b>{any ? s.rank : '-'}</b></td><td><Logo guild={s.guild} /><b>{s.guild.name}</b>{s.guild.id === meGuild ? ' (우리)' : ''}</td><td><b>{s.points}</b></td><td>{s.win}</td><td>{s.draw}</td><td>{s.lose}</td><td>{s.diff > 0 ? `+${s.diff}` : s.diff}</td></tr>
      ))}</tbody>
    </table>
  );
}
