// PVP_LEAGUE_V1_20261227 — 교실 중계 창 (/teacher/pvp/screen). 대진표를 띄워 두다가 경기가 시작되면 전투를 재생한다
// 마우스를 움직이면 아래에 조작 단추가 나타나고, 3초 뒤 사라진다. 이 창만으로도 대회를 진행할 수 있다
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { PvpBout, PvpMatchup } from '@/lib/rpc/pvp_rpc';
import { boutNames, leftMinutes, nextRound, pvpBase, scoreOf, teamOf } from '@/features/pvp/pvpModel';
import { Logo, Score, Standings, useCharacters } from '@/features/pvp/PvpParts';
import { tierOf, UPSET, useEngine, useOdds } from '@/features/pvp/pvpClues';
import { OddsBoard, oddsSeconds, UpsetBoard } from './PvpOdds';
import { PickBoard, PickHits, usePicks, waitsForPicks } from './PvpPickPanel';
import { useRemoteScreen, type RemoteCommand } from './pvpRemote';
import { usePvpTeacher } from './usePvpTeacher';

export default function PvpScreenPage() {
  const [params] = useSearchParams();
  const { state, query, control, busy, error, waiting } = usePvpTeacher(Number(params.get('event')) || null);
  const frame = useRef<HTMLIFrameElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(false);
  const [bar, setBar] = useState(true);
  const [playing, setPlaying] = useState<number | null>(null);   // 지금 재생 중인 경기
  const [paused, setPaused] = useState(false);
  const [mute, setMute] = useState(false);
  const [rate, setRate] = useState(1);
  const [warn, setWarn] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);                        // 연속 중계
  const [count, setCount] = useState<number | null>(null);        // 다음 경기까지 남은 초
  const [vol, setVol] = useState(() => { try { const v = Number(localStorage.getItem('brand-pvp-vol')); return v >= 20 && v <= 100 ? v : 100; } catch { return 100; } });
  const [motion, setMotion] = useState(() => { try { return localStorage.getItem('brand-pvp-motion') !== 'off'; } catch { return true; } });   // 고유 모션
  const [slow, setSlow] = useState(false);                       // 컴퓨터가 느려 고유 모션이 저절로 꺼졌는지
  const played = useRef(false);                                   // 이 창에서 한 경기라도 끝까지 보여 주었는지
  const byeTimer = useRef(0);
  const send = useCallback((o: Record<string, unknown>) => frame.current?.contentWindow?.postMessage(o, window.location.origin), []);

  const day = state ? state.days.find((d) => d.phase === 'LOCKED') ?? state.days.find((d) => d.phase === 'OPEN') ?? state.days.find((d) => d.phase === 'WAIT') ?? state.days[state.days.length - 1] : null;
  const list = state && day ? state.matchups.filter((m) => m.day_id === day.id) : [];
  const all = list.flatMap((m) => m.list.map((b) => ({ m, b })));
  const live = all.find((x) => x.b.status === 'LIVE') ?? null;
  const next = all.find((x) => x.b.status === 'WAIT') ?? null;
  const guild = (id: number) => state?.guilds.find((g) => g.id === id);

  // 승부 예측(PVP_PICKS_V1_20261230): 대결의 첫 경기 전에는 편성을 공개하고, 대결이 끝나면 적중자를 보여 준다
  const { picks } = usePicks(state);
  const chars = useCharacters();
  const picking = !live && day?.phase === 'LOCKED' && waitsForPicks(picks, next?.m);
  const [hitsOf, setHitsOf] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  // 전력 분석(PVP_ANALYSIS_V1_20270102): 예측을 마감하면 승률 단계를 공개한 뒤 첫 경기를 재생하고, 승률이 낮은 쪽이 이기면 이변을 알린다
  const engine = useEngine();
  const odds = useOdds(engine, all.map((x) => x.b), playing === null);
  const [oddsOf, setOddsOf] = useState<number | null>(null);
  const oddsSeen = useRef<number | null>(null);
  const [upset, setUpset] = useState<{ id: number; win: 0 | 1; tier: number } | null>(null);
  const shown = useRef<{ id: number; win: number } | null>(null);   // 화면에 나온 승패
  useEffect(() => {
    if (playing !== null) { last.current = playing; setHitsOf(null); setUpset(null); return; }
    const x = all.find((y) => y.b.id === last.current); last.current = null;
    const v = x ? odds(x.b) : null; const win = x && shown.current?.id === x.b.id ? shown.current.win : x?.b.win ?? null;
    if (x && v !== null && win !== null) { const tier = win ? 6 - tierOf(v) : tierOf(v); if (tier >= UPSET) setUpset({ id: x.b.id, win: win ? 1 : 0, tier }); }
    if (x && x.m.list.every((b) => b.status === 'DONE') && picks?.matchups.find((p) => p.id === x.m.id)?.count) setHitsOf(x.m.id);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (upset === null) return undefined; const t = window.setTimeout(() => setUpset(null), 8000); return () => window.clearTimeout(t); }, [upset]);
  useEffect(() => { if (hitsOf === null || upset !== null) return undefined; const t = window.setTimeout(() => setHitsOf(null), 15_000); return () => window.clearTimeout(t); }, [hitsOf, upset]);
  const hitsM = state?.matchups.find((m) => m.id === hitsOf);
  const upsetX = upset ? all.find((x) => x.b.id === upset.id) ?? null : null;
  const oddsM = oddsOf === null ? null : list.find((m) => m.id === oddsOf) ?? null;

  const latest = useRef({ control, all });
  latest.current = { control, all };

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || !e.data?.pvp) return;
      const d = e.data as { pvp: string; id?: number; win?: 0 | 1 };
      if (d.pvp === 'ready') setReady(true);
      if (d.pvp === 'pause') setPaused(true);
      if (d.pvp === 'play' || d.pvp === 'start') setPaused(false);
      if (d.pvp === 'result' && d.id) {
        // 승리 장면이 나오는 순간 학생 화면에도 결과를 공개한다
        const id = d.id;
        const b = latest.current.all.find((x) => x.b.id === id)?.b;
        if (b?.status === 'LIVE') void latest.current.control('REVEAL', id).then((ok) => { if (!ok) window.setTimeout(() => void latest.current.control('REVEAL', id), 3000); });
      }
      if (d.pvp === 'motion') setSlow(true);
      if (d.pvp === 'end') { played.current = true; setPlaying(null); }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  const play = useCallback((m: PvpMatchup, b: PvpBout) => {
    if (!state || !b.a || !b.b || b.seed === null) return;
    window.clearTimeout(byeTimer.current);
    if (b.forfeit) {   // 부전승: 전투 없이 알리고 넘어간다
      setPlaying(b.id); setPaused(false); setWarn(null);
      if (b.status !== 'DONE') void control('REVEAL', b.id);
      byeTimer.current = window.setTimeout(() => { played.current = true; setPlaying(null); }, 7000);
      return;
    }
    const g = (id: number) => state.guilds.find((x) => x.id === id)?.name ?? '';
    const score: [number, number] = [0, 0];
    m.list.forEach((x) => { if (x.no < b.no && x.win !== null) score[x.win] += 1; });
    setPlaying(b.id); setWarn(null);
    send({ pvpDo: 'load', bout: { id: b.id, name: boutNames(m.list.length)[b.no - 1], guilds: [g(m.a), g(m.b)], who: [b.a.name, b.b.name], score, squads: [teamOf(b.a.slots), teamOf(b.b.slots)], seed: b.seed, seq: m.seq + b.no, last: b.no === m.list.length } });
  }, [state, send, control]);

  // 운영 화면에서 '중계 시작'을 누르면 여기서 재생한다
  const liveId = live?.b.id ?? null;
  useEffect(() => {
    if (!ready || !sound || !live || playing === live.b.id) return;
    // 예측을 받은 대결의 첫 경기라면 승률부터 공개한다. 계산이 끝나지 않았으면 기다리지 않고 바로 시작한다
    if (playing === null && picks?.enabled && live.b.no === 1 && oddsSeen.current !== live.m.id && live.m.list.some((b) => odds(b) !== null)) { oddsSeen.current = live.m.id; setHitsOf(null); setUpset(null); setOddsOf(live.m.id); return; }
    play(live.m, live.b);
  }, [ready, sound, liveId]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeOdds = () => { setOddsOf(null); if (live && playing === null) play(live.m, live.b); };
  const closing = useRef(closeOdds);
  closing.current = closeOdds;
  useEffect(() => {
    if (oddsOf === null) return undefined;
    const t = window.setTimeout(() => closing.current(), oddsSeconds(oddsM?.list.length ?? 1) * 1000);
    return () => window.clearTimeout(t);
  }, [oddsOf]); // eslint-disable-line react-hooks/exhaustive-deps

  // 다음 경기 그림을 미리 받아 둔다
  const nextId = next?.b.id ?? null;
  useEffect(() => { if (ready && next?.b.a && next.b.b) send({ pvpDo: 'pics', ids: [...next.b.a.slots, ...next.b.b.slots].map((s) => s.character_id) }); }, [ready, nextId, send]); // eslint-disable-line react-hooks/exhaustive-deps

  // 저장된 승패와 화면의 승패가 다르면 알린다(계산기 파일이 섞였을 때)
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.pvp === 'result') shown.current = { id: e.data.id, win: e.data.win }; };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => {
    const s = shown.current; const b = s && all.find((x) => x.b.id === s.id)?.b;
    if (s && b && b.status === 'DONE' && b.win !== null && b.win !== s.win) setWarn('화면의 승패가 저장된 결과와 달라요. 두 창을 모두 새로 고친 뒤 다시 중계해 주세요.');
  });

  // 조작 단추는 마우스를 움직일 때만
  useEffect(() => {
    let t = 0;
    const wake = () => { setBar(true); window.clearTimeout(t); t = window.setTimeout(() => setBar(false), 3000); };
    wake();
    window.addEventListener('mousemove', wake); window.addEventListener('keydown', wake); window.addEventListener('touchstart', wake);
    return () => { window.clearTimeout(t); window.removeEventListener('mousemove', wake); window.removeEventListener('keydown', wake); window.removeEventListener('touchstart', wake); };
  }, []);

  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => undefined); };
  const now = playing !== null ? all.find((x) => x.b.id === playing) ?? null : null;
  const left = all.filter((x) => x.b.status !== 'DONE');
  const bye = now?.b.forfeit ? now : null;
  const skip = () => {
    if (!now) return;
    if (bye) { window.clearTimeout(byeTimer.current); played.current = true; setPlaying(null); return; }
    if (now.b.status === 'DONE') { send({ pvpDo: 'stop' }); played.current = true; setPlaying(null); } else send({ pvpDo: 'skip' });
  };
  const startNext = () => { setCount(null); setHitsOf(null); setUpset(null); setOddsOf(null); if (live) play(live.m, live.b); else if (next?.b.ready) void control('START', next.b.id).then((ok) => { if (!ok) setAuto(false); }); };
  const act: Record<RemoteCommand, () => void> = {
    START: () => { if (playing === null) startNext(); },
    PAUSE: () => { if (playing !== null && !bye) send({ pvpDo: 'pause' }); },
    SKIP: skip,
    RESTART: () => { if (now && !bye) play(now.m, now.b); },
    RATE: () => { const r = rate === 1 ? 2 : 1; setRate(r); send({ pvpDo: 'rate', rate: r }); },
    MUTE: () => { setMute(!mute); send({ pvpDo: 'mute', mute: !mute }); },
    AUTO: () => setAuto(!auto),
    VOL_DOWN: () => setVol((v) => Math.max(20, v - 20)),
    VOL_UP: () => setVol((v) => Math.min(100, v + 20)),
  };
  useRemoteScreen({ event: state?.event.id ?? null, ready: ready && sound, playing, paused, rate, mute, auto, vol, count }, (c) => act[c]());

  useEffect(() => { if (ready) send({ pvpDo: 'vol', vol: vol / 100 }); try { localStorage.setItem('brand-pvp-vol', String(vol)); } catch { /* 저장하지 못해도 이번에는 적용된다 */ } }, [ready, vol, send]);

  useEffect(() => { if (ready) send({ pvpDo: 'motion', on: motion }); try { localStorage.setItem('brand-pvp-motion', motion ? 'on' : 'off'); } catch { /* 저장하지 못해도 이번에는 적용된다 */ } }, [ready, motion, send]);

  // 중계하는 동안 컴퓨터 화면이 저절로 꺼지지 않게 한다
  useEffect(() => {
    if (!sound || !('wakeLock' in navigator)) return undefined;
    let lock: WakeLockSentinel | null = null; let off = false;
    const hold = () => { if (document.visibilityState === 'visible') void navigator.wakeLock.request('screen').then((l) => { if (off) void l.release(); else lock = l; }).catch(() => undefined); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { off = true; document.removeEventListener('visibilitychange', hold); void lock?.release().catch(() => undefined); };
  }, [sound]);

  // 연속 중계: 한 경기가 끝나면 잠시 대진표를 보여 준 뒤 다음 경기를 시작한다. 대진이 바뀔 때는 조금 더 쉰다
  const go = useRef(startNext);
  go.current = startNext;
  const canGo = auto && ready && sound && playing === null && !live && !picking && hitsOf === null && upset === null && Boolean(next?.b.ready) && played.current;
  useEffect(() => {
    if (!canGo) { setCount(null); return undefined; }
    let n = next?.b.no === 1 ? 12 : 6;
    setCount(n);
    const t = window.setInterval(() => { n -= 1; if (n <= 0) { window.clearInterval(t); go.current(); } else setCount(n); }, 1000);
    return () => window.clearInterval(t);
  }, [canGo, nextId]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = playing === null && next ? left[left.findIndex((x) => x.b.id === next.b.id) + 1] ?? null : null;
  const dayDone = all.length > 0 && all.every((x) => x.b.status === 'DONE');

  return (
    <div className={`pvp pvps${bar || !sound ? '' : ' nocur'}`} ref={root}>
      <iframe ref={frame} title="PVP 전투" src={`${pvpBase}battle.html?v=6`} allow="autoplay" style={{ visibility: playing === null || bye ? 'hidden' : 'visible' }} />
      {bye && (
        <div className="bye" role="status">
          <p>{guild(bye.m.a)?.name}<span className="vs">vs</span>{guild(bye.m.b)?.name} · {boutNames(bye.m.list.length)[bye.b.no - 1]}전</p>
          {bye.b.forfeit === 'BOTH'
            ? <><h1>승자 없음</h1><p>{bye.b.a?.name}, {bye.b.b?.name} 모두 편성을 내지 않았습니다</p></>
            : <><h2 className={bye.b.forfeit === 'A' ? 't1' : 't0'}>{guild(bye.b.forfeit === 'A' ? bye.m.b : bye.m.a)?.name}</h2><h1>{(bye.b.forfeit === 'A' ? bye.b.b : bye.b.a)?.name} 부전승</h1><p>{(bye.b.forfeit === 'A' ? bye.b.a : bye.b.b)?.name} 편성 미제출</p></>}
          {bye.b.status === 'DONE' && <div className="byes"><Score m={bye.m} />{bye.b.no === bye.m.list.length && <p>{(() => { const v = scoreOf(bye.m); return v[0] === v[1] ? '최종 결과 무승부' : `${guild(v[0] > v[1] ? bye.m.a : bye.m.b)?.name} 최종 승리`; })()}</p>}</div>}
        </div>
      )}
      {playing === null && oddsM && <OddsBoard m={oddsM} p={picks?.matchups.find((p) => p.id === oddsM.id)} odds={odds} guild={guild} chars={chars} />}
      {playing === null && !oddsM && upset && upsetX && <UpsetBoard m={upsetX.m} b={upsetX.b} win={upset.win} tier={upset.tier} guild={guild} chars={chars} />}
      {playing === null && !oddsM && !upset && hitsM && <PickHits m={hitsM} p={picks?.matchups.find((p) => p.id === hitsM.id)} guild={guild} real={state?.event.audience === 'ALL'} />}
      {playing === null && !upset && !hitsM && picking && picks && next && day && <PickBoard m={next.m} picks={picks} guild={guild} chars={chars} label={`${day.label} · ${next.m.seq}번째 대결`} />}
      {playing === null && !oddsM && !upset && !hitsM && !picking && state && day && (
        <div className="idle">
          <h1>{state.event.title}</h1>
          <div className="cols">
            <section>
              <h2>{day.label} 대진</h2>
              {list.map((m) => (
                <div key={m.id} className={`row${(live ?? next)?.m.id === m.id && !dayDone && m.list.length > 0 ? ' now' : ''}`}><span><Logo guild={guild(m.a)} />{guild(m.a)?.name}</span>{m.list.some((b) => b.status === 'DONE') ? <Score m={m} /> : <span className="yet">vs</span>}<span>{guild(m.b)?.name} <Logo guild={guild(m.b)} /></span></div>
              ))}
            </section>
            <section><h2>팀 순위</h2><Standings guilds={state.guilds} matchups={state.matchups} /></section>
          </div>
          {next && next.b.a && next.b.b && (
            <div className="next">
              <p><span>다음 경기 · {boutNames(next.m.list.length)[next.b.no - 1]}전</span>{count !== null ? <span className="cnt">{count}초 뒤 시작합니다</span> : <span>남은 경기 {left.length} · 약 {leftMinutes(left.map((x) => x.b))}분</span>}</p>
              <p className="vsn"><b><small className="t0">{guild(next.m.a)?.name}</small>{next.b.a.name}</b><span className="vs">vs</span><b><small className="t1">{guild(next.m.b)?.name}</small>{next.b.b.name}</b></p>
              <p>{after?.b.a && after.b.b && <><span>그다음 준비</span><span>{after.b.a.name}<span className="vs">vs</span>{after.b.b.name}</span></>}</p>
            </div>
          )}
          {dayDone && <p className="next one"><b>{day.label} 경기가 모두 끝났습니다</b></p>}
          {day.phase === 'OPEN' && <p className="next one"><b>편성을 받고 있습니다</b><span>레이드 관문 → PVP 대회에서 제출하세요</span></p>}
        </div>
      )}
      {(!sound || !ready || !state) && (
        <div className="gate">
          <h1>PVP 중계 창</h1>
          {query.isError ? <p>대회를 불러오지 못했어요. 새로 고쳐 주세요.</p> : !query.isLoading && !state ? <p>진행 중인 대회가 없어요. 운영 화면에서 먼저 만들어 주세요.</p> : <>
            <p style={{ fontSize: 18 }}>이 창을 교실 TV로 옮긴 뒤 단추를 눌러 주세요. 소리도 함께 켜집니다.</p>
            <button type="button" className="pr" disabled={!ready} onClick={() => { send({ pvpDo: 'audio' }); setSound(true); full(); }}>{ready ? '중계 준비 완료 · 전체 화면' : '그림과 소리를 불러오는 중…'}</button>
            {ready && <button type="button" style={{ fontSize: 17 }} onClick={() => { send({ pvpDo: 'audio' }); setSound(true); }}>전체 화면 없이 시작</button>}
          </>}
        </div>
      )}
      {sound && state && (
        <div className={`bar${bar ? '' : ' hide'}`} aria-hidden={!bar}>
          {playing === null ? (
            <>
              {live && <button type="button" className="pr" onClick={startNext}>{boutNames(live.m.list.length)[live.b.no - 1]}전 {oddsM ? '바로 시작' : '이어서 중계'}</button>}
              {!live && next && <button type="button" className="pr" disabled={busy || !next.b.ready} onClick={startNext}>{next.b.ready ? `${picking ? '예측 마감하고 ' : ''}${boutNames(next.m.list.length)[next.b.no - 1]}전 시작` : `전투 계산 중 (${waiting}판)`}</button>}
              {upset && <button type="button" onClick={() => setUpset(null)}>이변 화면 닫기</button>}
              {!upset && hitsM && <button type="button" onClick={() => setHitsOf(null)}>적중자 닫기</button>}
              {!live && dayDone && day?.phase === 'LOCKED' && <button type="button" disabled={busy} onClick={() => void control('DAY_DONE', day.id)}>{day.label} 마치{state && nextRound(state.days, day) ? '고 다음 편성 받기' : '기'}</button>}
            </>
          ) : (
            <>
              <button type="button" className="pr" disabled={Boolean(bye)} onClick={act.PAUSE}>{paused ? '이어서 재생' : '일시정지'}</button>
              <button type="button" onClick={act.RATE}>속도 {rate}배</button>
              {now && !bye && <button type="button" onClick={act.RESTART}>처음부터</button>}
              <button type="button" onClick={act.SKIP}>{now?.b.status === 'DONE' ? '대진표로' : '결과로 건너뛰기'}</button>
            </>
          )}
          <button type="button" aria-pressed={auto} onClick={act.AUTO}>연속 중계 {auto ? '켜짐' : '꺼짐'}</button>
          <button type="button" aria-pressed={motion && !slow} title="다음 경기부터 적용됩니다" onClick={() => { if (slow) { setSlow(false); setMotion(true); send({ pvpDo: 'motion', on: true }); } else setMotion(!motion); }}>고유 모션 {slow ? '느려서 꺼짐' : motion ? '켜짐' : '꺼짐'}</button>
          <button type="button" disabled={vol <= 20} onClick={act.VOL_DOWN} aria-label="소리 작게">소리 −</button>
          <button type="button" disabled={vol >= 100} onClick={act.VOL_UP} aria-label="소리 크게">소리 + ({vol}%)</button>
          <button type="button" onClick={act.MUTE}>{mute ? '소리 켜기' : '소리 끄기'}</button>
          <button type="button" onClick={full}>전체 화면</button>
        </div>
      )}
      {(error || warn) && <p className="er" role="alert">{warn ?? error}</p>}
    </div>
  );
}
