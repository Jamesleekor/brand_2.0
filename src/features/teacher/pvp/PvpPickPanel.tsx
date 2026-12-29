// PVP_PICKS_V1_20261230 — 승부 예측: 운영 화면의 관리 칸, 중계 창의 편성 공개 화면과 적중자 화면
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { pvpPickRpc, type PvpPickMatchup, type PvpPickTeacher } from '@/lib/rpc/pvp_pick_rpc';
import type { PvpFighter, PvpGuild, PvpMatchup, PvpTeacherState } from '@/lib/rpc/pvp_rpc';
import { boutNames, num, scoreOf } from '@/features/pvp/pvpModel';
import { Board, Logo, Score, type useCharacters } from '@/features/pvp/PvpParts';
import { pickLabel, Votes } from '@/features/pvp/PvpPickTab';

type Guild = (id: number) => PvpGuild | undefined;

/** 두 창이 각자 4초마다 읽는다. 경기 상태가 바뀌면 바로 다시 읽는다 */
export function usePicks(state: PvpTeacherState | null) {
  const queryClient = useQueryClient();
  const id = state?.event.id ?? null;
  const key = ['pvp-picks-teacher', id];
  const query = useQuery<PvpPickTeacher | null>({ queryKey: key, queryFn: () => pvpPickRpc.teacher(supabase, id!), enabled: id !== null, refetchInterval: 4000, retry: 1 });
  const stamp = state ? state.days.map((d) => d.phase).join() + state.matchups.flatMap((m) => m.list.map((b) => b.status[0])).join('') : '';
  const { refetch } = query;
  useEffect(() => { if (id !== null) void refetch(); }, [stamp, id, refetch]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (action: 'ENABLE' | 'TICKET' | 'SETTLE', on: boolean | null = null) => {
    if (id === null) return;
    setBusy(true); setError(null);
    try { const next = await pvpPickRpc.teacher(supabase, id, action, on); await queryClient.cancelQueries({ queryKey: key }); queryClient.setQueryData(key, next); } catch (e) { setError(e instanceof Error ? e.message : '처리하지 못했습니다.'); } finally { setBusy(false); }
  };
  return { picks: query.data ?? null, act, busy, error };
}

/** 이 대결이 예측을 받는 중인지(첫 경기 전). 연속 중계는 이때 스스로 시작하지 않는다 */
export const waitsForPicks = (picks: PvpPickTeacher | null, m: PvpMatchup | undefined) => Boolean(picks?.enabled && m && m.list.length > 0 && m.list.every((b) => b.status === 'WAIT'));

export function PickPanel({ state, guild }: { state: PvpTeacherState; guild: Guild }) {
  const { picks, act, busy, error } = usePicks(state);
  if (!picks) return null;
  const open = state.matchups.find((m) => m.id === picks.open);
  const now = picks.matchups.find((p) => p.id === picks.open);
  const done = picks.matchups.filter((p) => p.result && p.count > 0);
  const stuck = picks.matchups.filter((p) => p.result).reduce((a, p) => a + p.unsettled, 0);
  const t = picks.ticket;
  return (
    <section className="pk-a" aria-label="승부 예측">
      <div className="hd"><h3 style={{ margin: 0 }}>승부 예측</h3><button type="button" aria-pressed={picks.enabled} disabled={busy} onClick={() => { if (!picks.enabled || window.confirm('승부 예측을 끌까요? 학생 화면에서 예측 탭이 사라집니다. 이미 낸 예측은 대결이 끝나면 그대로 처리됩니다.')) void act('ENABLE', !picks.enabled); }}>{picks.enabled ? '켜짐' : '꺼짐'}</button></div>
      {error && <p className="msg er" role="alert">{error}</p>}
      {picks.enabled && (open && now
        ? <><p><b>{guild(open.a)?.name}<span className="vs">vs</span>{guild(open.b)?.name}</b> 예측을 받고 있습니다. <b>{now.count}명</b> 참여</p>
          <p className="note">{picks.late.length ? `아직 안 낸 학생 ${picks.late.length}명: ${picks.late.join(', ')}` : '모두 예측했습니다.'}</p>
          <p className="note">이 대결의 첫 경기를 시작하면 마감됩니다. 연속 중계가 켜져 있어도 대결의 첫 경기는 직접 시작해야 합니다.</p></>
        : <p className="note">편성을 마감하면 첫 대결의 편성이 공개되고 예측이 열립니다. 대결이 끝나면 다음 대결의 예측이 이어서 열립니다.</p>)}
      {done.map((p) => { const m = state.matchups.find((x) => x.id === p.id); return m && <div className="pk-d" key={p.id}><span>{guild(m.a)?.name} <Score m={m} /> {guild(m.b)?.name}</span><span>{p.count}명 중 <b>{p.hits.length}명</b> 적중{p.hits.length ? ` · ${p.hits.join(', ')}` : ''}</span></div>; })}
      {stuck > 0 && <p className="msg er" role="alert">교환권을 보내지 못한 예측이 {stuck}개 있습니다. <button type="button" disabled={busy} onClick={() => void act('SETTLE')}>다시 보내기</button></p>}
      {state.event.audience === 'TEST' ? <p className="note">테스트 대회에서는 교환권을 실제로 주지 않습니다.</p> : t && (
        <div className="hd pk-k"><p>무료 간식 교환권 <b>{t.given}장</b> 지급 · 학생들이 가진 것 {t.left}장 · 상점에 남은 간식 {t.snacks}개{t.left > t.snacks && <span className="wait"> · 간식이 모자랍니다</span>}</p>
          <button type="button" aria-pressed={t.open} disabled={busy} onClick={() => { if (window.confirm(t.open ? '간식 교환을 다시 잠글까요?' : '지금부터 학생이 인벤토리에서 교환권을 간식으로 바꿀 수 있게 할까요?')) void act('TICKET', !t.open); }}>{t.open ? '간식 교환 열림' : '간식 교환 잠김'}</button></div>
      )}
    </section>
  );
}

function Side({ f, right, chars }: { f: PvpFighter | null; right?: boolean; chars: ReturnType<typeof useCharacters> }) {
  const power = f && chars ? f.slots.reduce((a, x) => a + (chars.find((c) => c.character_id === x.character_id)?.raid_power ?? 0), 0) : 0;
  return <div className={`sd${right ? ' r' : ''}`}><Board slots={f?.slots} chars={chars} /><div><strong>{f?.name}</strong><em>{f?.slots.length ? `공명력 ${num(power)}` : '편성 미제출 (부전패)'}</em></div></div>;
}

/** 중계 창: 이번 대결의 출전 순서와 편성을 모두 보여 주며 예측을 받는다 */
export function PickBoard({ m, picks, guild, chars, label }: { m: PvpMatchup; picks: PvpPickTeacher; guild: Guild; chars: ReturnType<typeof useCharacters>; label: string }) {
  const p = picks.matchups.find((x) => x.id === m.id);
  const count = p?.count ?? 0;
  return (
    <div className="idle pkb">
      <header><h2 className="t0"><Logo guild={guild(m.a)} />{guild(m.a)?.name}</h2><div><p>{label}</p><h1>승부 예측</h1></div><h2 className="t1">{guild(m.b)?.name} <Logo guild={guild(m.b)} /></h2></header>
      <div className="rws" style={{ gridTemplateRows: `repeat(${m.list.length},minmax(0,1fr))` }}>
        {m.list.map((b) => <div className="rw" key={b.id}><Side f={b.a} chars={chars} /><span>{boutNames(m.list.length)[b.no - 1]}</span><Side f={b.b} right chars={chars} /></div>)}
      </div>
      <footer><p>PVP 대회 화면의 <b>승부 예측</b>에서 예측권 1장을 쓰세요</p><p className="n">{picks.late.length === 0 && count > 0 ? '모두 예측했습니다' : <><b>{count}</b>명 참여</>}</p></footer>
    </div>
  );
}

/** 중계 창: 대결이 끝난 뒤 맞힌 학생을 보여 준다 */
export function PickHits({ m, p, guild, real }: { m: PvpMatchup; p: PvpPickMatchup | undefined; guild: Guild; real: boolean }) {
  const v = scoreOf(m); const a = guild(m.a); const b = guild(m.b);
  if (!p?.result) return <div className="bye" role="status"><p>예측 결과를 확인하는 중…</p></div>;
  return (
    <div className="bye pkh" role="status">
      <p>{a?.name} {v[0]} : {v[1]} {b?.name} · {pickLabel(p.result, a, b)}</p>
      <h1>{p.hits.length ? `${p.hits.length}명 적중` : '맞힌 사람이 없습니다'}</h1>
      {p.hits.length > 0 && <ul>{p.hits.map((n) => <li key={n}>{n}</li>)}</ul>}
      {p.votes && <Votes p={p} a={a} b={b} />}
      {p.hits.length > 0 && <p>{real ? '무료 간식 교환권 1장씩 인벤토리로 보냈습니다' : '테스트 대회라 교환권은 주지 않습니다'}</p>}
    </div>
  );
}
