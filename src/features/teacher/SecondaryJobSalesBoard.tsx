import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import { secondaryJobServiceReviewTeacherRpc } from '@/lib/rpc/secondary_job_service_review_rpc';
import { cn } from '@/lib/utils/cn';

/**
 * 2차직업 판매 성과표 (교사 운영 패널 · 2차직업 운영 하단)
 * - 판매 완료 = 서비스 주문 status 'COMPLETED' / 판매액 = 그 주문들의 최종 결제액(price_gold_snapshot) 합계
 * - 진행 중 = 완료·거절·취소가 아닌 주문
 * - 후기 = 해당 직업으로 판매한 주문에 달린 후기 전체 수
 * - 평균 별점 = 10점 만점, 학생 화면과 같은 규칙(평점 '유효'만 계산)
 * - 학생 화면의 판매자 평균은 판매자(학생) 단위 유효 평점이 5건 이상일 때만 공개 → 학생 칸에 '학생 화면 비공개' 표시
 */

export type SalesBoardJob = {
  id: number;
  studentId: number;
  studentName: string;
  studentRealName: string;
  jobName: string;
  description: string | null;
  tierAtApproval: string | null;
};

type OrderRow = {
  id: number;
  seller_student_id: number;
  secondary_job_id_snapshot: number | null;
  status: string;
  price_gold_snapshot: number | null;
  completed_at: string | null;
};

type JobStats = {
  completed: number;
  revenue: number;
  inProgress: number;
  reviewCount: number;
  validRatingCount: number;
  ratingSum: number;
  lastSoldAt: string | null;
};

type SortKey = 'COUNT' | 'REVENUE' | 'RATING' | 'REVIEWS' | 'NAME';

const SORT_LABEL: Record<SortKey, string> = {
  COUNT: '판매 건수순', REVENUE: '판매액순', RATING: '평균 별점순', REVIEWS: '후기 많은순', NAME: '이름순',
};
const CLOSED_STATUSES = new Set(['COMPLETED', 'REJECTED', 'CANCELLED']);
const STUDENT_PUBLIC_MIN_RATINGS = 5;

const emptyStats = (): JobStats => ({ completed: 0, revenue: 0, inProgress: 0, reviewCount: 0, validRatingCount: 0, ratingSum: 0, lastSoldAt: null });

function addStats(a: JobStats, b: JobStats): JobStats {
  return {
    completed: a.completed + b.completed,
    revenue: a.revenue + b.revenue,
    inProgress: a.inProgress + b.inProgress,
    reviewCount: a.reviewCount + b.reviewCount,
    validRatingCount: a.validRatingCount + b.validRatingCount,
    ratingSum: a.ratingSum + b.ratingSum,
    lastSoldAt: !a.lastSoldAt ? b.lastSoldAt : !b.lastSoldAt ? a.lastSoldAt : (a.lastSoldAt > b.lastSoldAt ? a.lastSoldAt : b.lastSoldAt),
  };
}

const avg = (s: JobStats) => (s.validRatingCount > 0 ? s.ratingSum / s.validRatingCount : null);
const fmt = (n: number) => n.toLocaleString('ko-KR');
const shortDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('ko-KR', { month: '2-digit', day: '2-digit' }).replace(/\s/g, '').replace(/\.$/, '') : '—');

export function SecondaryJobSalesBoard({
  classroomId,
  jobs,
  onRelease,
}: {
  classroomId: number;
  jobs: SalesBoardJob[];
  onRelease: (job: SalesBoardJob) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>('COUNT');

  const orders = useQuery<OrderRow[]>({
    queryKey: ['teacher-secondary-job-sales-orders', classroomId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('secondary_job_service_orders')
        .select('id,seller_student_id,secondary_job_id_snapshot,status,price_gold_snapshot,completed_at')
        .eq('classroom_id', classroomId)
        .range(0, 9999);
      if (error) throw error;
      return (data ?? []) as OrderRow[];
    },
  });

  const reviews = useQuery({
    queryKey: ['teacher-secondary-job-service-reviews', classroomId],
    staleTime: 30_000,
    queryFn: async () => {
      const r = await secondaryJobServiceReviewTeacherRpc.board(supabase, classroomId);
      if ('error' in r) throw new Error(r.error);
      return r.data;
    },
  });

  const statsByJobId = useMemo(() => {
    const map = new Map<number, JobStats>();
    const orderJob = new Map<number, number>();
    for (const o of orders.data ?? []) {
      if (o.secondary_job_id_snapshot == null) continue;
      orderJob.set(o.id, o.secondary_job_id_snapshot);
      const s = map.get(o.secondary_job_id_snapshot) ?? emptyStats();
      if (o.status === 'COMPLETED') {
        s.completed += 1;
        s.revenue += Number(o.price_gold_snapshot ?? 0);
        if (o.completed_at && (!s.lastSoldAt || o.completed_at > s.lastSoldAt)) s.lastSoldAt = o.completed_at;
      } else if (!CLOSED_STATUSES.has(o.status)) {
        s.inProgress += 1;
      }
      map.set(o.secondary_job_id_snapshot, s);
    }
    for (const rv of reviews.data?.reviews ?? []) {
      const jobId = orderJob.get(Number(rv.order_id));
      if (jobId == null) continue;
      const s = map.get(jobId) ?? emptyStats();
      s.reviewCount += 1;
      if (rv.is_rating_valid) { s.validRatingCount += 1; s.ratingSum += Number(rv.rating); }
      map.set(jobId, s);
    }
    return map;
  }, [orders.data, reviews.data]);

  // 학생 화면과 같은 판매자 단위 유효 평점 (해제된 직업의 후기까지 포함)
  const sellerRating = useMemo(() => {
    const map = new Map<number, { count: number; sum: number }>();
    for (const rv of reviews.data?.reviews ?? []) {
      if (!rv.is_rating_valid) continue;
      const sid = Number(rv.seller_student_id);
      const cur = map.get(sid) ?? { count: 0, sum: 0 };
      cur.count += 1; cur.sum += Number(rv.rating);
      map.set(sid, cur);
    }
    return map;
  }, [reviews.data]);

  const groups = useMemo(() => {
    const byStudent = new Map<number, { studentId: number; name: string; brand: string; jobs: { job: SalesBoardJob; stats: JobStats }[]; total: JobStats }>();
    for (const job of jobs) {
      const stats = statsByJobId.get(job.id) ?? emptyStats();
      const g = byStudent.get(job.studentId) ?? { studentId: job.studentId, name: job.studentRealName, brand: job.studentName, jobs: [], total: emptyStats() };
      g.jobs.push({ job, stats });
      g.total = addStats(g.total, stats);
      byStudent.set(job.studentId, g);
    }
    const metric = (s: JobStats): number => {
      if (sortKey === 'REVENUE') return s.revenue;
      if (sortKey === 'RATING') return avg(s) ?? -1;
      if (sortKey === 'REVIEWS') return s.reviewCount;
      return s.completed;
    };
    const list = [...byStudent.values()];
    for (const g of list) g.jobs.sort((a, b) => metric(b.stats) - metric(a.stats) || b.stats.completed - a.stats.completed);
    list.sort((a, b) => (sortKey === 'NAME'
      ? a.name.localeCompare(b.name, 'ko')
      : metric(b.total) - metric(a.total) || b.total.completed - a.total.completed || a.name.localeCompare(b.name, 'ko')));
    return list;
  }, [jobs, statsByJobId, sortKey]);

  const classTotal = useMemo(() => groups.reduce((acc, g) => addStats(acc, g.total), emptyStats()), [groups]);
  const maxCompleted = Math.max(1, ...groups.flatMap((g) => g.jobs.map((j) => j.stats.completed)));
  const loadingStats = orders.isLoading || reviews.isLoading;
  const statsError = orders.isError || reviews.isError;
  const classAvg = avg(classTotal);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <SummaryTile label="활동 중인 2차직업" value={`${fmt(jobs.length)}개`} sub={`${fmt(groups.length)}명`} />
        <SummaryTile label="판매 완료" value={loadingStats ? '…' : `${fmt(classTotal.completed)}건`} sub={loadingStats ? '' : `진행 중 ${fmt(classTotal.inProgress)}건`} />
        <SummaryTile label="총 판매액" value={loadingStats ? '…' : `${fmt(classTotal.revenue)} G`} accent="text-gold" />
        <SummaryTile label="받은 후기" value={loadingStats ? '…' : `${fmt(classTotal.reviewCount)}건`} />
        <SummaryTile label="반 평균 별점" value={loadingStats ? '…' : classAvg === null ? '—' : `⭐ ${classAvg.toFixed(1)} / 10`} sub={loadingStats ? '' : `유효 평점 ${fmt(classTotal.validRatingCount)}건`} accent="text-gold" />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setSortKey(k)}
            className={cn('rounded-pill border px-3 py-1 text-xs font-black', sortKey === k ? 'border-brand-primary bg-brand-primary/15 text-white' : 'border-line bg-bg-card text-text-secondary hover:text-white')}
          >
            {SORT_LABEL[k]}
          </button>
        ))}
        {statsError && <span className="text-xs font-bold text-danger">판매·후기 집계를 불러오지 못했습니다. 새로고침해 주세요.</span>}
        {loadingStats && <span className="ml-1"><LoadingSpinner size="sm" /></span>}
      </div>

      <div className="overflow-x-auto rounded-card-md border border-line bg-bg-card">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="whitespace-nowrap border-b border-line bg-bg-deep/60 text-[11px] font-black text-text-secondary">
            <tr>
              <th className="px-3 py-2 w-[150px]">학생</th>
              <th className="px-3 py-2">2차직업</th>
              <th className="px-3 py-2 w-[150px]">판매 완료</th>
              <th className="px-3 py-2 w-[96px] text-right">판매액</th>
              <th className="px-3 py-2 w-[64px] text-right">진행 중</th>
              <th className="px-3 py-2 w-[56px] text-right">후기</th>
              <th className="px-3 py-2 w-[130px]">평균 별점</th>
              <th className="px-3 py-2 w-[64px] text-right">최근 판매</th>
              <th className="px-2 py-2 w-[56px]" aria-label="해제" />
            </tr>
          </thead>
          <tbody>
            {groups.map((g, gi) => (
              <Fragment key={g.studentId}>
                {g.jobs.map(({ job, stats }, ji) => (
                  <tr key={job.id} className={cn('align-top', ji === 0 && gi > 0 && 'border-t border-line', ji > 0 && 'border-t border-white/[0.05]')}>
                    {ji === 0 && (
                      <td rowSpan={g.jobs.length} className="px-3 py-2 align-top">
                        <div className="font-extrabold text-white">{g.name}</div>
                        {g.brand && g.brand !== g.name && <div className="truncate text-[11px] font-bold text-text-secondary" title={g.brand}>{g.brand}</div>}
                        {g.jobs.length > 1 && (
                          <div className="mt-1.5 rounded-card-sm border border-line bg-bg-deep/60 px-1.5 py-1 text-[10px] font-bold leading-4 text-text-secondary">
                            직업 {g.jobs.length}개 합계<br />
                            <span className="text-white">{fmt(g.total.completed)}건</span> · <span className="text-gold">{fmt(g.total.revenue)} G</span>
                            {avg(g.total) !== null && <><br /><span className="text-gold">⭐ {avg(g.total)!.toFixed(1)}</span> · 후기 {fmt(g.total.reviewCount)}</>}
                          </div>
                        )}
                        {!loadingStats && (sellerRating.get(g.studentId)?.count ?? 0) < STUDENT_PUBLIC_MIN_RATINGS && (
                          <div className="mt-1.5 inline-block rounded-pill border border-line px-1.5 py-0.5 text-[9px] font-bold text-text-muted" title={`학생 화면의 판매자 평균은 유효 평점 ${STUDENT_PUBLIC_MIN_RATINGS}건부터 공개됩니다.`}>
                            학생 화면 평점 비공개 · 유효 {fmt(sellerRating.get(g.studentId)?.count ?? 0)}건
                          </div>
                        )}
                      </td>
                    )}
                    <td className="max-w-0 px-3 py-2">
                      <div className="font-extrabold text-white">{job.jobName}</div>
                      <div className="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-[11px]">
                        <span className="truncate text-text-secondary" title={job.description || ''}>{job.description || '설명 없음'}</span>
                        <span className="shrink-0 text-[10px] text-text-muted">· 승인 당시 {job.tierAtApproval || '티어 기록 없음'}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono font-black text-white">{fmt(stats.completed)}건</div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-pill bg-white/[0.06]">
                        <div className="h-full rounded-pill bg-brand-primary" style={{ width: `${(stats.completed / maxCompleted) * 100}%` }} />
                      </div>
                    </td>
                    <td className={cn('px-3 py-2 text-right font-mono font-black', stats.revenue > 0 ? 'text-gold' : 'text-text-muted')}>{fmt(stats.revenue)} G</td>
                    <td className={cn('px-3 py-2 text-right font-mono font-bold', stats.inProgress > 0 ? 'text-crystal-100' : 'text-text-muted')}>{fmt(stats.inProgress)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-white">{fmt(stats.reviewCount)}</td>
                    <td className="px-3 py-2"><RatingCell stats={stats} /></td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-text-secondary">{shortDate(stats.lastSoldAt)}</td>
                    <td className="px-2 py-2 text-right">
                      <button type="button" className="whitespace-nowrap rounded-pill border border-danger/40 px-2.5 py-1 text-[11px] font-black text-danger" onClick={() => onRelease(job)}>해제</button>
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-text-muted">
        판매 완료·판매액은 거래가 완료된 주문만 셉니다. 평균 별점은 학생 화면과 같이 10점 만점·&lsquo;평점 유효&rsquo;만 계산합니다. 판매자 유효 평점이 {STUDENT_PUBLIC_MIN_RATINGS}건 미만인 학생은 학생 화면에서 평균이 공개되지 않습니다(&lsquo;학생 화면 평점 비공개&rsquo; 표시). 해제된 2차직업의 기록은 이 표에 포함되지 않습니다.
      </p>
    </div>
  );
}

function SummaryTile({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: string }) {
  return (
    <div className="rounded-card-md border border-line bg-bg-card px-3 py-2">
      <div className="text-[11px] font-bold text-text-secondary">{label}</div>
      <div className={cn('mt-0.5 font-mono text-lg font-black text-white', accent)}>{value}</div>
      {sub && <div className="text-[10px] font-bold text-text-muted">{sub}</div>}
    </div>
  );
}

function RatingCell({ stats }: { stats: JobStats }) {
  const a = avg(stats);
  if (a === null) return <span className="text-xs font-bold text-text-muted">평점 없음</span>;
  return (
    <div>
      <div className="font-mono font-black text-gold">⭐ {a.toFixed(1)} <span className="text-[10px] text-text-muted">/ 10</span></div>
      <div className="text-[10px] font-bold text-text-muted">
        유효 {fmt(stats.validRatingCount)}건
      </div>
    </div>
  );
}
