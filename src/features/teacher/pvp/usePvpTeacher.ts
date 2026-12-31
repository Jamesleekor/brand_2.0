// PVP_LEAGUE_V1_20261227 — 교사용 두 화면(운영 화면, 중계 창)이 함께 쓰는 상태
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { pvpRpc, type PvpAction, type PvpDayInput, type PvpGuild, type PvpTeacherEmpty, type PvpTeacherState } from '@/lib/rpc/pvp_rpc';
import { pvpTeamRpc, type PvpTeamInput } from '@/lib/rpc/pvp_team_rpc';
import { computeResults } from '@/features/pvp/pvpModel';

type Any = PvpTeacherState | PvpTeacherEmpty;
const CHANNEL = 'brand-pvp-teacher';

export function usePvpTeacher(eventId: number | null = null) {
  const queryClient = useQueryClient();
  const key = ['pvp-teacher', eventId];
  const query = useQuery<Any>({ queryKey: key, queryFn: () => pvpRpc.teacherState(supabase, eventId), refetchInterval: 5000, refetchOnWindowFocus: true, retry: 1 });
  const state = query.data?.event ? (query.data as PvpTeacherState) : null;
  const guilds: PvpGuild[] = query.data?.guilds ?? [];
  const events = query.data?.events ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  // 다른 창에서 바꾸면 바로 다시 읽는다
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = () => { void queryClient.invalidateQueries({ queryKey: ['pvp-teacher'] }); };
    channel.current = c;
    return () => { c.close(); channel.current = null; };
  }, [queryClient]);

  const put = useCallback(async (job: () => Promise<Any>): Promise<Any> => {
    const next = await job();
    await queryClient.cancelQueries({ queryKey: ['pvp-teacher'] });
    queryClient.setQueryData(['pvp-teacher', eventId], next);
    channel.current?.postMessage('changed');
    return next;
  }, [queryClient, eventId]);

  const run = useCallback(async (job: () => Promise<Any>): Promise<boolean> => {
    setBusy(true); setError(null);
    try { await put(job); return true; } catch (e) { setError(e instanceof Error ? e.message : '처리하지 못했어요.'); return false; } finally { setBusy(false); }
  }, [put]);

  const control = useCallback((action: PvpAction, id: number | null = null, value: unknown = null) =>
    (state ? run(() => pvpRpc.teacherControl(supabase, state.event.id, action, id, value)) : Promise.resolve(false)), [run, state]);
  const create = useCallback((title: string, audience: 'TEST' | 'ALL', days: PvpDayInput[]) => run(() => pvpRpc.teacherCreate(supabase, title, audience, days)), [run]);
  const createTeams = useCallback((title: string, audience: 'TEST' | 'ALL', teams: PvpTeamInput[], days: PvpDayInput[]) => run(() => pvpTeamRpc.create(supabase, title, audience, teams, days)), [run]);
  const finish = useCallback((id: number) => run(() => pvpRpc.teacherControl(supabase, id, 'FINISH')), [run]);

  // 편성을 마감하면 서버가 뽑은 난수로 전투를 계산해 저장한다. 두 창이 함께 해도 먼저 저장된 결과만 남는다
  const waiting = state ? state.matchups.flatMap((m) => m.list).filter((b) => !b.ready).length : 0;
  const calcing = useRef(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!state || waiting === 0 || calcing.current) return undefined;
    calcing.current = true;
    let timer = 0;
    void (async () => {
      try {
        const results = await computeResults(state);
        if (results.length) await put(() => pvpRpc.saveResults(supabase, state.event.id, results));
      } catch (e) {
        setError(`전투를 계산하지 못했어요: ${e instanceof Error ? e.message : ''}`);
        timer = window.setTimeout(() => setTries((n) => n + 1), 5000);
      } finally { calcing.current = false; }
    })();
    return () => window.clearTimeout(timer);
  }, [waiting, state?.event.id, tries]); // eslint-disable-line react-hooks/exhaustive-deps

  // 마감 시각이 지나면 스스로 마감한다. 학생 제출은 서버가 그 시각에 이미 막는다. 두 창이 함께 해도 한 번만 처리된다
  const dueDay = state?.event.status === 'LIVE' ? state.days.find((d) => d.phase === 'OPEN' && d.due_at) ?? null : null;
  const dueTried = useRef('');
  useEffect(() => {
    if (!state || !dueDay?.due_at) return undefined;
    const tag = `${dueDay.id}-${dueDay.due_at}`;
    const wait = Date.parse(dueDay.due_at) + 6000 - (Date.parse(state.server_now) + Date.now() - query.dataUpdatedAt);   // 서버 시계 기준
    if (dueTried.current === tag || wait > 60_000) return undefined;
    const timer = window.setTimeout(() => {
      dueTried.current = tag;
      void put(() => pvpRpc.teacherControl(supabase, state.event.id, 'LOCK', dueDay.id)).catch(async (e) => {
        const now = (await query.refetch()).data;
        if (now?.event && (now as PvpTeacherState).days.find((d) => d.id === dueDay.id)?.phase === 'OPEN') setError(`자동 마감을 하지 못했어요: ${e instanceof Error ? e.message : ''} '편성 마감'을 직접 눌러 주세요.`);
      });
    }, Math.max(0, wait));
    return () => window.clearTimeout(timer);
  }, [state?.event.id, dueDay?.id, dueDay?.due_at, query.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  return { query, state, guilds, events, busy, error, setError, control, create, createTeams, finish, waiting };
}
