// =====================================================================
// 회고의 망루 — 내 문제 (닫힌 시간에도 볼 수 있음)
// WATCHTOWER_P1_20261216
// '확인 필요'는 학생에게 '검토 중'으로만 보인다.
// =====================================================================
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import {
  watchtowerRpc,
  wtAnswerText,
  wtNextOpenText,
  WT_GRADE_LABEL,
  WT_KIND_LABEL,
  type WtMyQuestion,
  type WtStatus,
} from '@/lib/rpc/watchtower_rpc';

type Filter = 'ALL' | WtMyQuestion['status'];
const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'ALL', label: '전체' },
  { key: 'PENDING', label: '검토 중' },
  { key: 'APPROVED', label: '승인' },
  { key: 'REJECTED', label: '반려' },
];

const STATUS_STYLE: Record<WtMyQuestion['status'], { label: string; cls: string }> = {
  PENDING: { label: '검토 중', cls: 'border-white/30 text-text-primary' },
  APPROVED: { label: '승인', cls: 'border-success/60 bg-success/10 text-success' },
  REJECTED: { label: '반려', cls: 'border-danger/60 bg-danger/10 text-red-200' },
  RETIRED: { label: '내려감', cls: 'border-line text-text-secondary' },
};

export function WatchtowerMyQuestionsTab({ status, onEdit }: { status: WtStatus; onEdit: (q: WtMyQuestion) => void }) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const query = useQuery({
    queryKey: ['watchtower', 'mine'],
    queryFn: () => watchtowerRpc.myQuestions(supabase),
    staleTime: 15_000,
    retry: false,
  });

  const list = query.data?.questions ?? [];
  const shown = filter === 'ALL' ? list : list.filter((q) => q.status === filter);
  const count = (s: Filter) => (s === 'ALL' ? list.length : list.filter((q) => q.status === s).length);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              'rounded-pill border px-3.5 py-1.5 text-sm font-bold transition',
              filter === f.key ? 'border-gold bg-gold/10 text-gold' : 'border-line text-text-primary hover:border-white/40',
            )}
          >
            {f.label} {count(f.key)}
          </button>
        ))}
        <span className="ml-auto text-xs font-bold text-text-secondary">
          이번 주 승인 {status.weekly_approved}/{status.weekly_cap}
        </span>
      </div>

      {query.isLoading && <div className="flex justify-center py-10"><LoadingSpinner /></div>}
      {query.isError && (
        <div className="rounded-card-md border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-bold text-white">
          {(query.error as Error).message}
        </div>
      )}
      {!query.isLoading && shown.length === 0 && (
        <div className="rounded-card-lg border border-dashed border-line px-6 py-10 text-center text-sm font-bold text-text-secondary">
          {list.length === 0 ? '아직 낸 문제가 없어요. 출제하기에서 첫 문제를 내 보세요!' : '이 칸에 해당하는 문제가 없어요.'}
        </div>
      )}

      {shown.map((q) => {
        const st = STATUS_STYLE[q.status];
        const notOpenedYet = q.status === 'APPROVED' && q.opens_at && new Date(q.opens_at).getTime() > Date.now();
        return (
          <article
            key={q.id}
            className={cn('rounded-card-lg border bg-bg-card p-4', q.status === 'REJECTED' ? 'border-danger/50' : 'border-line')}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('rounded-pill border px-3 py-0.5 text-xs font-black', st.cls)}>{st.label}</span>
              {q.grade && q.status === 'APPROVED' && (
                <span className="rounded-pill border border-brand-primary/60 bg-brand-primary/15 px-3 py-0.5 text-xs font-black text-orange-200">
                  {WT_GRADE_LABEL[q.grade]}
                </span>
              )}
              <span className="text-xs font-bold text-text-secondary">
                {q.subject} · {WT_KIND_LABEL[q.kind]} · {formatDateTime(q.submitted_at)} 제출
              </span>
              {q.status === 'APPROVED' && (
                <span className="ml-auto text-xs font-bold text-text-primary">
                  {notOpenedYet ? `${wtNextOpenText(q.opens_at)}부터 망루에 올라가요` : `${q.solver_count}명이 풀었어요`}
                </span>
              )}
            </div>
            <p className="mt-2 whitespace-pre-wrap break-keep text-base font-bold text-white">{q.prompt}</p>
            {q.kind === 'MCQ5' && q.choices && (
              <ol className="mt-2 grid gap-1 text-sm text-text-primary sm:grid-cols-2">
                {q.choices.map((c, i) => (
                  <li key={i} className={cn(q.correct_choice === i + 1 && 'font-black text-gold')}>
                    {i + 1}. {c}
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-2 text-sm text-text-primary">
              정답: <b className="text-white">{wtAnswerText(q)}</b>
              {q.explanation && <span className="text-text-secondary"> · 해설: {q.explanation}</span>}
            </div>
            {q.status === 'REJECTED' && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-card-md bg-danger/10 px-3 py-2">
                <span className="text-sm font-bold text-red-100">선생님: {q.reject_reason || '다시 다듬어 볼까요?'}</span>
                {status.is_open ? (
                  <button
                    type="button"
                    onClick={() => onEdit(q)}
                    className="rounded-card-md border border-gold/60 px-3 py-1.5 text-sm font-black text-gold hover:bg-gold/10"
                  >
                    고쳐서 다시 내기
                  </button>
                ) : (
                  <span className="text-xs font-bold text-text-secondary">망루가 열리면 고쳐서 다시 낼 수 있어요</span>
                )}
              </div>
            )}
            {q.status === 'RETIRED' && q.retire_reason && (
              <div className="mt-2 text-xs font-bold text-text-secondary">망루에서 내려간 이유: {q.retire_reason}</div>
            )}
          </article>
        );
      })}
    </div>
  );
}
