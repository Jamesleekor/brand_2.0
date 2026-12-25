import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { arcadeErrorMessage, arcadeTeacherRpc } from '@/lib/rpc/arcade_rpc';
import type { ArcadePeriodRecordsResult, BigcatchPeriodStatsResult } from '@/lib/zod_schemas/arcade_schemas';
import { formatArcadeAdminScore } from './arcadeAdminGames';

const GAMES = [
  { code: 'focus_reaction_01', name: '집중 반응' },
  { code: 'pure_reaction_02', name: '순수 반응 속도' },
  { code: 'rakaruka_03', name: '라카루카' },
  { code: 'starlink_04', name: '스타링크' },
  { code: 'cheongong_05', name: '천공 미궁' },
  { code: 'bigcatch_06', name: '월척의 바다' },
] as const;
type PeriodRow = { id: number; display_name: string; period_kind: string; status: string; starts_at: string; ends_at_exclusive: string };
const STATUS: Record<string, string> = { ACTIVE: '기록 접수 중', VERIFICATION: '인증 중', READY_TO_FINALIZE: '확정 대기', FINALIZED: '확정 완료' };
function kst(value: string | null) {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—';
}
const SEAS = ['햇살 연안', '노을 바다', '달빛 심해'];
function score(value: number | null) { return value === null ? '—' : value.toLocaleString('ko-KR'); }

export function TeacherArcadePeriodRecordsPanel({ classroomId, gameCode }: { classroomId: number | null; gameCode: typeof GAMES[number]['code'] }) {
  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);
  const periods = useQuery({
    queryKey: ['teacher-arcade-record-periods', classroomId],
    enabled: classroomId !== null,
    staleTime: 30_000, retry: false, refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('arcade_ranking_periods')
        .select('id,display_name,period_kind,status,starts_at,ends_at_exclusive')
        .eq('classroom_id', classroomId!).neq('status', 'DRAFT').order('starts_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as PeriodRow[];
    },
  });
  const available = periods.data ?? [];
  const period = available.find((item) => item.id === selectedPeriodId)
    ?? available.find((item) => item.period_kind === 'MONTHLY' && item.status === 'ACTIVE'
      && Date.now() >= Date.parse(item.starts_at) && Date.now() < Date.parse(item.ends_at_exclusive))
    ?? available.find((item) => item.period_kind === 'MONTHLY') ?? available[0];
  const records = useQuery({
    queryKey: ['teacher-arcade-period-records', classroomId, period?.id],
    enabled: classroomId !== null && Boolean(period),
    staleTime: 30_000, retry: false, refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await arcadeTeacherRpc.getPeriodRecords(supabase, { p_period_id: period!.id });
      if (result.success === false) throw new Error(arcadeErrorMessage(result));
      return result.data;
    },
  });
  const isBigcatch = gameCode === 'bigcatch_06';
  const fishing = useQuery({
    queryKey: ['teacher-bigcatch-period-stats', classroomId, period?.id],
    enabled: isBigcatch && classroomId !== null && Boolean(period),
    staleTime: 30_000, retry: false, refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await arcadeTeacherRpc.getBigcatchPeriodStats(supabase, { p_period_id: period!.id });
      if (result.success === false) throw new Error(arcadeErrorMessage(result));
      return result.data;
    },
  });
  const rows = records.data?.rows.filter((row) => row.game_code === gameCode) ?? [];
  const error = periods.error ?? records.error ?? (isBigcatch ? fishing.error : null);
  const busy = periods.isFetching || records.isFetching || fishing.isFetching;
  const isRakaruka = gameCode === 'rakaruka_03';
  return (
    <section className="glass-card border-gold/35 p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <div className="text-xs font-black tracking-[0.16em] text-gold">ARCADE PERIOD RECORDS</div>
          <h2 className="mt-1 font-display text-lg text-white">학생 기간 기록 · {GAMES.find((game) => game.code === gameCode)?.name}</h2>
          <p className="mt-2 text-xs leading-5 text-white/85">공인 인증을 열기 전에도 일반 기록을 조회할 수 있습니다. 아래 기록은 선택한 기간만 집계합니다.</p>
        </div>
        <button className="btn-secondary shrink-0 text-xs" disabled={busy} onClick={() => { void periods.refetch(); if (period) void records.refetch(); if (period && isBigcatch) void fishing.refetch(); }}>
          {busy ? '불러오는 중...' : '기록 새로고침'}
        </button>
      </div>
      <label className="mt-4 block text-xs font-bold text-white">조회할 기간
        <select className="input-field mt-1 w-full" value={period?.id ?? ''} disabled={!available.length} onChange={(event) => setSelectedPeriodId(Number(event.target.value))}>
          {!available.length && <option value="">기간 없음</option>}
          {available.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {item.period_kind === 'MONTHLY' ? '월간' : '시즌'} · {STATUS[item.status] ?? item.status}</option>)}
        </select>
      </label>
      {period && <p className="mt-2 text-xs text-white/85">{kst(period.starts_at)} ~ {kst(period.ends_at_exclusive)} 전</p>}
      <div className="mt-4 rounded-card-md border border-gold/40 bg-gold/10 px-4 py-3 text-sm font-black text-white">
        {GAMES.find((game) => game.code === gameCode)?.name} · 선택한 게임의 기록만 표시합니다.
      </div>
      {error && <div className="mt-4 rounded-card-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">기간 기록을 불러오지 못했습니다. {error instanceof Error ? error.message : String(error)}</div>}
      {!error && busy && !records.data && <p className="mt-4 text-sm text-white">기간 기록을 불러오는 중...</p>}
      {!periods.isPending && !error && !available.length && <p className="mt-4 text-sm text-white">조회할 랭킹 기간이 없습니다.</p>}
      {records.data && !error && isBigcatch && fishing.data && <BigcatchRecordTable rows={rows} stats={fishing.data.rows} />}
      {records.data && !error && !isBigcatch && <>
        <p className="mt-4 text-xs leading-5 text-white/85">{isRakaruka
          ? '일반 경기 전적과 기간 내 최고 클리어를 표시합니다. 공인 순위는 별도 5판 도전을 완료하고 3점 이상 인정받은 기록에만 생깁니다. 월간 확정 뒤에는 보존된 Top 10 순위를 표시합니다.'
          : '일반 최고는 기간 내 인정된 일반 플레이 기록입니다. 현재 순위는 인증 중에는 공인 판정을, 확정 뒤에는 보존된 최종 기록을 따릅니다. 사전 테스트·무효 기록은 제외합니다.'}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-bg-deep text-white"><tr>
              <th className="px-3 py-3">학생</th><th className="px-3 py-3">{isRakaruka ? '일반 전적' : '플레이 / 인정 / 거절'}</th>
              <th className="px-3 py-3">{isRakaruka ? '기간 최고 클리어' : '일반 최고 기록'}</th>
              <th className="px-3 py-3">{isRakaruka ? '공인 도전 기록' : '현재 순위 기록'}</th>
              <th className="px-3 py-3">{isRakaruka ? '공인 순위' : '현재 순위'}</th><th className="px-3 py-3">최근 일반 플레이</th>
            </tr></thead>
            <tbody className="divide-y divide-line/70 text-white">
              {rows.map((row) => <RecordRow key={row.student_id} row={row} isRakaruka={isRakaruka} />)}
            </tbody>
          </table>
          {!rows.length && <p className="p-5 text-sm text-white">조회할 공식 참여 학생이 없습니다.</p>}
        </div>
      </>}
    </section>
  );
}

function RecordRow({ row, isRakaruka }: { row: ArcadePeriodRecordsResult['rows'][number]; isRakaruka: boolean }) {
  const officialStatus = row.official_status === 'ACTIVE' ? '도전 중' : row.official_status === 'COMPLETED' ? '완료 · 인정 순위 없음' : row.official_status === 'CANCELLED' ? '취소됨' : '공인 도전 없음';
  return <tr>
    <td className="px-3 py-3 font-bold">{row.student_name}</td>
    <td className="px-3 py-3">{isRakaruka ? `${row.play_count}전 · ${row.wins}승 ${row.losses}패 ${row.draws}무` : `${row.play_count} / ${row.completed_count} / ${row.rejected_count}`}</td>
    <td className="px-3 py-3 font-bold text-gold">{isRakaruka ? row.clear_level > 0 ? `Lv.${row.clear_level}` : '승리 기록 없음' : <>{formatArcadeAdminScore(row.game_code, row.general_best_score)}{row.average_reaction_ms_x10 !== null && <div className="mt-1 text-white/85">평균 {(row.average_reaction_ms_x10 / 10).toFixed(1)}ms</div>}</>}</td>
    <td className="px-3 py-3">{isRakaruka ? row.official_score === null ? officialStatus : `Lv.${row.official_difficulty} · ${score(row.official_score)}점` : formatArcadeAdminScore(row.game_code, row.official_score)}</td>
    <td className="px-3 py-3 font-bold text-gold">{row.current_rank === null ? '—' : `${row.current_rank}위`}</td>
    <td className="px-3 py-3 text-white/85">{kst(row.last_played_at)}</td>
  </tr>;
}

function BigcatchRecordTable({ rows, stats }: { rows: ArcadePeriodRecordsResult['rows']; stats: BigcatchPeriodStatsResult['rows'] }) {
  const byStudent = new Map(stats.map((item) => [item.student_id, item]));
  return <>
    <p className="mt-4 text-xs leading-5 text-white/85">낚시 시도는 떡밥을 써서 던진 횟수이고, 성공은 끝까지 끌어올린 횟수입니다. 연습 항해만 세며 공인 도전 15번은 넣지 않습니다. 도감 점수는 어종마다 가장 큰 한 마리로만 계산하므로, 같은 물고기를 여러 번 잡아도 성공 횟수만 늘 수 있습니다.</p>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-xs">
        <thead className="bg-bg-deep text-white"><tr>
          <th className="px-3 py-3">학생</th><th className="px-3 py-3">항해</th><th className="px-3 py-3">낚시 시도</th>
          <th className="px-3 py-3">성공 / 놓침</th><th className="px-3 py-3">성공률</th><th className="px-3 py-3">바다별 성공 / 시도</th>
          <th className="px-3 py-3">잡은 어종</th><th className="px-3 py-3">도감 점수</th><th className="px-3 py-3">현재 순위</th><th className="px-3 py-3">마지막 낚시</th>
        </tr></thead>
        <tbody className="divide-y divide-line/70 text-white">
          {rows.map((row) => {
            const f = byStudent.get(row.student_id);
            return <tr key={row.student_id}>
              <td className="px-3 py-3 font-bold">{row.student_name}</td>
              <td className="px-3 py-3">{f ? `${f.voyages}번` : '—'}</td>
              <td className="px-3 py-3 font-bold text-gold">{f ? `${f.casts}번` : '—'}</td>
              <td className="px-3 py-3">{f ? `${f.caught} / ${f.lost}` : '—'}</td>
              <td className="px-3 py-3">{f && f.casts > 0 ? `${Math.round((f.caught / f.casts) * 100)}%` : '—'}</td>
              <td className="px-3 py-3 whitespace-nowrap">{f ? SEAS.map((name, i) => f.sea_casts[i] ? <div key={name}>{name} {f.sea_caught[i]} / {f.sea_casts[i]}</div> : null) : '—'}</td>
              <td className="px-3 py-3">{f ? `${f.species}종` : '—'}</td>
              <td className="px-3 py-3 font-bold text-gold">{formatArcadeAdminScore(row.game_code, row.general_best_score)}{row.official_score !== null && row.official_score !== row.general_best_score && <div className="mt-1 text-white">순위 기록 {formatArcadeAdminScore(row.game_code, row.official_score)}</div>}</td>
              <td className="px-3 py-3 font-bold text-gold">{row.current_rank === null ? '—' : `${row.current_rank}위`}</td>
              <td className="px-3 py-3">{kst(f?.last_cast_at ?? null)}</td>
            </tr>;
          })}
        </tbody>
      </table>
      {!rows.length && <p className="p-5 text-sm text-white">조회할 공식 참여 학생이 없습니다.</p>}
    </div>
  </>;
}
