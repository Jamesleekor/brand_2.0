// SCARECROW_CONTEST_V1_20261224 — 허수아비 대회 공용 부품(학생 화면·교사 중계 화면이 함께 쓴다)
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import type { RaidElement } from '@/lib/rpc/raid_student_rpc';
import { scarecrowContestRpc, type ContestGuild, type ContestRound, type ContestSlot, type ContestState } from '@/lib/rpc/scarecrow_contest_rpc';
import { SQUAD_ELEMENT_LABELS } from './raidSquadModel';
import { squadThumbUrl } from './squadThumb';

export type ContestCharacter = { character_id: number; name: string; image_url: string | null };

/** 대회 상태. 대회가 없으면 20초에 한 번만, 진행 중이면 5초마다 확인한다 */
export function useScarecrowContest() {
  return useQuery<ContestState | null>({
    queryKey: ['scarecrow-contest'],
    queryFn: () => scarecrowContestRpc.state(supabase),
    refetchInterval: (q) => (q.state.data && q.state.data.phase !== 'FINISHED' ? 5000 : 20000),
    staleTime: 2000,
    retry: 1,
  });
}

/** 서버 시계 기준 남은 시간(ms) */
export function useContestRemaining(state: ContestState | null | undefined): number {
  const offset = useMemo(() => (state ? new Date(state.server_now).getTime() - Date.now() : 0), [state?.server_now]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = state?.round_ends_at ? new Date(state.round_ends_at).getTime() : 0;
  const [now, setNow] = useState(() => Date.now());
  const open = state?.phase === 'OPEN';
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [open]);
  return open ? Math.max(0, end - (now + offset)) : 0;
}

export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** 기록 표시: 1분 12.35초 */
export function recordText(r: { killed: boolean; time: number }): string {
  if (!r.killed) return '10분 초과';
  const c = Math.floor(r.time * 100);
  const m = Math.floor(c / 6000);
  const s = ((c % 6000) / 100).toFixed(2);
  return m > 0 ? `${m}분 ${s.padStart(5, '0')}초` : `${s}초`;
}
export const elementName = (e: RaidElement) => `${SQUAD_ELEMENT_LABELS[e]} 속성`;
export const elementArt = (e: RaidElement) => `${import.meta.env.BASE_URL}scarecrow/${e}.webp`;

export function GuildLogo({ guild, className = 'h-8 w-8' }: { guild: ContestGuild | undefined; className?: string }) {
  return guild?.logo_url
    ? <img src={guild.logo_url} alt="" className={`flex-none object-contain ${className}`} />
    : <span className={`flex flex-none items-center justify-center rounded-full bg-white/10 ${className}`} aria-hidden="true">⚔️</span>;
}

export function MiniSquad({ slots, characters, cell = 34 }: { slots: ContestSlot[]; characters: Map<number, ContestCharacter>; cell?: number }) {
  return (
    <div className="grid flex-none grid-cols-3 gap-0.5" style={{ width: cell * 3 + 4 }}>
      {Array.from({ length: 9 }, (_, i) => {
        const c = characters.get(slots.find((s) => s.slot === i + 1)?.character_id ?? -1);
        return (
          <div key={i} title={c?.name} className={`overflow-hidden rounded ${c ? 'border border-white/30 bg-[#1b2740]' : 'border border-white/10'}`} style={{ width: cell, height: cell }}>
            {c?.image_url && <img src={squadThumbUrl(c.image_url) ?? c.image_url} alt={c.name} className="h-full w-full object-cover object-top" />}
          </div>
        );
      })}
    </div>
  );
}

export interface Standing { guild: ContestGuild; total: number; firsts: number; rank: number; perRound: (number | null)[] }
/** 끝난 라운드의 점수를 모두 더한다. 점수가 같으면 1위를 더 많이 한 길드가 앞, 그것도 같으면 공동 순위 */
export function standingsOf(state: ContestState): Standing[] {
  const done = state.rounds.filter((r) => !r.open);
  const rows = state.guilds.map((guild) => {
    const mine = done.map((r) => r.results.find((x) => x.guild_id === guild.id) ?? null);
    return { guild, total: mine.reduce((s, x) => s + (x?.points ?? 0), 0), firsts: mine.filter((x) => x?.rank === 1).length, rank: 0, perRound: mine.map((x) => x?.points ?? null) };
  }).sort((a, b) => b.total - a.total || b.firsts - a.firsts || a.guild.id - b.guild.id);
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    row.rank = prev && prev.total === row.total && prev.firsts === row.firsts ? prev.rank : i + 1;
  });
  return rows;
}

/** 라운드 결과: 순위 · 기록 · 편성 공개 */
export function RoundResults({ state, round, characters, big = false }: { state: ContestState; round: ContestRound; characters: Map<number, ContestCharacter>; big?: boolean }) {
  const guildOf = new Map(state.guilds.map((g) => [g.id, g]));
  const missing = state.guilds.filter((g) => !round.results.some((r) => r.guild_id === g.id));
  return (
    <div className={big ? 'space-y-2' : 'space-y-1.5'}>
      {round.results.map((r) => (
        <div key={r.guild_id} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${r.rank === 1 ? 'border-yellow-300 bg-yellow-500/15' : 'border-white/15 bg-black/25'} ${big ? 'xl:gap-5 xl:px-5' : ''}`}>
          <span className={`w-10 flex-none text-center font-display font-black ${big ? 'text-3xl xl:w-14' : 'text-xl'} ${r.rank === 1 ? 'text-yellow-200' : 'text-slate-200'}`}>{r.rank}위</span>
          <GuildLogo guild={guildOf.get(r.guild_id)} className={big ? 'h-14 w-14' : 'h-9 w-9'} />
          <div className="min-w-0 flex-1">
            <div className={`truncate font-black ${big ? 'text-2xl' : 'text-[15px]'}`}>{guildOf.get(r.guild_id)?.name ?? '길드'}</div>
            <div className={`truncate text-slate-300 ${big ? 'text-lg' : 'text-[12px]'}`}><b className="text-amber-200">{recordText(r)}</b> · {r.student_name}</div>
          </div>
          {r.slots && <MiniSquad slots={r.slots} characters={characters} cell={big ? 40 : 26} />}
          <span className={`w-14 flex-none text-right font-black text-emerald-200 ${big ? 'text-2xl' : 'text-[15px]'}`}>+{r.points}점</span>
        </div>
      ))}
      {round.results.length === 0 && <p className="p-4 text-center text-slate-300">이번 라운드에는 기록이 없어요.</p>}
      {missing.length > 0 && round.results.length > 0 && <p className="text-[12px] text-slate-400">기록 없음(0점): {missing.map((g) => g.name).join(', ')}</p>}
    </div>
  );
}

export function StandingsTable({ state, big = false }: { state: ContestState; big?: boolean }) {
  const rows = standingsOf(state);
  return (
    <div className={big ? 'space-y-2' : 'space-y-1.5'}>
      {rows.map((s) => (
        <div key={s.guild.id} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${s.rank === 1 && s.total > 0 ? 'border-yellow-300 bg-yellow-500/15' : 'border-white/15 bg-black/25'}`}>
          <span className={`w-10 flex-none text-center font-black ${big ? 'text-2xl' : 'text-[15px]'}`}>{s.rank}위</span>
          <GuildLogo guild={s.guild} className={big ? 'h-11 w-11' : 'h-8 w-8'} />
          <span className={`min-w-0 flex-1 truncate font-black ${big ? 'text-xl' : 'text-[15px]'}`}>{s.guild.name}</span>
          <span className={`flex-none font-black text-emerald-200 ${big ? 'text-2xl' : 'text-[16px]'}`}>{s.total}점</span>
        </div>
      ))}
    </div>
  );
}

/** 학생 화면: 라운드 결과·최종 결과 창 */
export function ContestResultDialog({ state, characters, onClose }: { state: ContestState; characters: Map<number, ContestCharacter>; onClose: () => void }) {
  const done = state.rounds.filter((r) => !r.open);
  const [no, setNo] = useState(done[done.length - 1]?.round_no ?? 0);
  const round = done.find((r) => r.round_no === no) ?? done[done.length - 1];
  const champions = standingsOf(state).filter((s) => s.rank === 1 && s.total > 0);
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-3" role="dialog" aria-modal="true" aria-label="대회 결과">
      <div className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-yellow-300/50 bg-[#101a2c] text-white">
        <div className="flex flex-none items-center gap-2 border-b border-white/10 px-4 py-3">
          <h3 className="min-w-0 flex-1 truncate text-lg font-black text-yellow-100">🏆 {state.phase === 'FINISHED' ? '최종 결과' : `${round?.round_no ?? 0}라운드 결과`}</h3>
          <button type="button" onClick={onClose} className="rounded border border-white/25 px-4 py-2 text-sm font-black">닫기</button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {state.phase === 'FINISHED' && champions.length > 0 && (
            <p className="text-center text-xl font-black text-yellow-200">🎉 천하제일 길드: {champions.map((c) => c.guild.name).join(', ')}</p>
          )}
          {done.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {done.map((r) => (
                <button key={r.round_no} type="button" aria-pressed={r.round_no === round?.round_no} onClick={() => setNo(r.round_no)} className={`rounded-full border px-3 py-1.5 text-[12px] font-black ${r.round_no === round?.round_no ? 'border-yellow-300 bg-yellow-500/25' : 'border-white/20 bg-black/30 text-slate-200'}`}>{r.round_no}라운드 · {SQUAD_ELEMENT_LABELS[r.element]}</button>
              ))}
            </div>
          )}
          {round && (
            <section>
              <h4 className="mb-2 text-[14px] font-black text-cyan-100">{round.round_no}라운드 · {elementName(round.element)} (길드 최고 기록과 편성)</h4>
              <RoundResults state={state} round={round} characters={characters} />
            </section>
          )}
          <section>
            <h4 className="mb-2 text-[14px] font-black text-cyan-100">지금까지 합계</h4>
            <StandingsTable state={state} />
          </section>
        </div>
      </div>
    </div>
  );
}
