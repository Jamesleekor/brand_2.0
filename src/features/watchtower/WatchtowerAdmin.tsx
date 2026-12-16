// =====================================================================
// B.R.A.N.D 2.0 — 회고의 망루 (교사 운영)
// WATCHTOWER_P1_20261216
// 검토 대기(한 장씩 넘기기, 1·2·3·R·C 키) / 오류 제보 / 문제 은행 / 설정
// =====================================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TeacherShell } from '@/components/teacher/TeacherShell';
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
  WT_OUTCOME_LABEL,
  type WtGrade,
  type WtQueueItem,
  type WtTeacherRoulette,
} from '@/lib/rpc/watchtower_rpc';

type AdminTab = 'queue' | 'reports' | 'bank' | 'roulette' | 'settings';
const GRADES: WtGrade[] = ['EMBER', 'BLAZE', 'PHOENIX'];

export default function WatchtowerAdmin() {
  const [tab, setTab] = useState<AdminTab>('queue');
  const queueQuery = useQuery({
    queryKey: ['watchtower', 'teacher', 'queue'],
    queryFn: () => watchtowerRpc.teacherQueue(supabase),
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
  });
  const q = queueQuery.data;

  const tabs: Array<{ key: AdminTab; label: string; badge?: number }> = [
    { key: 'queue', label: '검토 대기', badge: q?.queue.length },
    { key: 'reports', label: '오류 제보', badge: q?.open_reports },
    { key: 'bank', label: '문제 은행' },
    { key: 'roulette', label: '룰렛' },
    { key: 'settings', label: '설정' },
  ];

  return (
    <TeacherShell>
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-2xl text-brand-gradient">🔥 회고의 망루 운영</h1>
          <p className="mt-1 text-sm font-bold text-text-secondary">학생이 낸 문제를 검토하고, 망루를 열고 닫아요.</p>
        </div>

        {queueQuery.isError && (
          <div className="rounded-card-md border border-danger/60 bg-danger/15 px-4 py-3 text-sm font-bold text-white">
            망루 정보를 불러오지 못했어요: {(queueQuery.error as Error).message}
            <div className="mt-1 text-xs text-text-secondary">APPLY_WATCHTOWER_P1.sql을 SQL Editor에서 먼저 실행했는지 확인해 주세요.</div>
          </div>
        )}

        <nav className="flex flex-wrap gap-1 border-b border-line">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                '-mb-px border-b-[3px] px-5 py-2.5 text-sm font-black',
                tab === t.key ? 'border-gold text-gold' : 'border-transparent text-text-secondary hover:text-white',
              )}
            >
              {t.label}
              {!!t.badge && (
                <span className={cn('ml-1.5 rounded-pill px-2 py-0.5 text-[11px]', t.key === 'reports' ? 'bg-danger/80 text-white' : 'bg-gold text-bg-base')}>
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {tab === 'queue' && (queueQuery.isLoading ? <LoadingSpinner /> : q ? <ReviewQueue items={q.queue} weeklyCap={q.weekly_cap} gradeRewards={q.grade_rewards} /> : null)}
        {tab === 'reports' && <ReportsPanel />}
        {tab === 'bank' && <BankPanel />}
        {tab === 'roulette' && <RoulettePanel />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </TeacherShell>
  );
}

// ---------------------------------------------------------------------
// 검토 대기 — 한 장씩 넘기며 결정
// ---------------------------------------------------------------------
function ReviewQueue({ items, weeklyCap, gradeRewards }: { items: WtQueueItem[]; weeklyCap: number; gradeRewards: Record<WtGrade, number> }) {
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(0);
  const [clue, setClue] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const safeIndex = Math.min(index, Math.max(0, items.length - 1));
  const item = items[safeIndex] ?? null;

  useEffect(() => {
    setClue(false);
    setRejecting(false);
    setReason('');
  }, [item?.id]);

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ['watchtower'] }), [queryClient]);

  const act = useCallback(
    async (action: 'APPROVE' | 'REJECT' | 'NEEDS_CHECK', grade?: WtGrade, rejectReason?: string) => {
      if (!item || busy) return;
      setBusy(true);
      setMessage(null);
      try {
        const res = await watchtowerRpc.teacherReview(supabase, {
          questionId: item.id,
          action,
          grade: grade ?? null,
          hasClassClue: clue,
          reason: rejectReason ?? null,
        });
        if (res.status === 'APPROVED') {
          const extra = [res.beacon_added ? '장작 +1' : null, res.ticket_granted ? '룰렛 뽑기권 지급' : null].filter(Boolean).join(' · ');
          setMessage({
            ok: true,
            text: `${item.author_name} · ${WT_GRADE_LABEL[res.grade ?? 'EMBER']} 승인 (+${res.reward_net ?? 0}골드, 세금 ${res.reward_tax ?? 0})${extra ? ` · ${extra}` : ''} · ${wtNextOpenText(res.opens_at ?? null)}부터 공개`,
          });
        } else if (res.status === 'REJECTED') {
          setMessage({ ok: true, text: `${item.author_name}의 문제를 반려했어요.` });
        } else {
          setMessage({ ok: true, text: '확인 필요로 미뤘어요. (학생에게는 검토 중으로 보여요)' });
        }
        await refresh();
      } catch (e) {
        setMessage({ ok: false, text: (e as Error).message });
      } finally {
        setBusy(false);
      }
    },
    [item, busy, clue, refresh],
  );

  // 단축키: 1/2/3 승인 등급, R 반려, C 확인 필요, ←/→ 넘기기 (입력 중에는 무시)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || !item || busy) return;
      const k = e.key.toLowerCase();
      if (k === '1' || k === '2' || k === '3') {
        e.preventDefault();
        void act('APPROVE', GRADES[Number(k) - 1]);
      } else if (k === 'r') {
        e.preventDefault();
        setRejecting(true);
      } else if (k === 'c') {
        e.preventDefault();
        if (item.status !== 'NEEDS_CHECK') void act('NEEDS_CHECK');
      } else if (k === 'arrowright') {
        setIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (k === 'arrowleft') {
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, item, busy, items.length]);

  if (!item) {
    return (
      <div className="space-y-3">
        {message && <Banner {...message} />}
        <div className="rounded-card-lg border border-dashed border-line px-6 py-14 text-center">
          <div className="text-4xl">✅</div>
          <div className="mt-2 text-lg font-black text-white">검토할 문제가 없어요</div>
        </div>
      </div>
    );
  }

  const typingMin = item.typing_ms === null ? null : Math.round(item.typing_ms / 6000) / 10;
  const suspicious = (item.paste_count ?? 0) > 0 || (typingMin !== null && typingMin < 1);

  return (
    <div className="space-y-3">
      {message && <Banner {...message} />}
      <div className="flex items-center justify-between text-sm font-bold text-text-secondary">
        <span>
          <b className="text-white">{safeIndex + 1}</b> / {items.length}
          {item.status === 'NEEDS_CHECK' && <span className="ml-2 rounded-pill border border-gold/50 px-2 py-0.5 text-xs text-gold">확인 필요</span>}
          {item.resubmit_count > 0 && <span className="ml-2 rounded-pill border border-line px-2 py-0.5 text-xs">다시 낸 문제 {item.resubmit_count}회</span>}
        </span>
        <span className="flex gap-2">
          <button type="button" disabled={safeIndex === 0} onClick={() => setIndex(safeIndex - 1)} className="rounded-card-md border border-line px-3 py-1 text-white disabled:opacity-30">← 이전</button>
          <button type="button" disabled={safeIndex >= items.length - 1} onClick={() => setIndex(safeIndex + 1)} className="rounded-card-md border border-line px-3 py-1 text-white disabled:opacity-30">다음 →</button>
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <section className="rounded-card-lg border border-line bg-bg-card p-5">
          <div className="text-xs font-bold text-text-secondary">
            {item.subject} · {WT_KIND_LABEL[item.kind]} · {formatDateTime(item.submitted_at)}
          </div>
          <p className="mt-2 whitespace-pre-wrap break-keep text-xl font-bold leading-relaxed text-white">{item.prompt}</p>
          {item.kind === 'MCQ5' && item.choices && (
            <ol className="mt-3 space-y-1.5">
              {item.choices.map((c, i) => (
                <li
                  key={i}
                  className={cn(
                    'rounded-card-md border px-3 py-2 text-base',
                    item.correct_choice === i + 1 ? 'border-gold bg-gold/10 font-black text-gold' : 'border-line text-white',
                  )}
                >
                  {i + 1}. {c}
                </li>
              ))}
            </ol>
          )}
          <div className="mt-3 rounded-card-md bg-bg-deep px-3 py-2 text-sm text-text-primary">
            정답: <b className="text-white">{wtAnswerText(item)}</b>
            {item.explanation && <div className="mt-1 text-text-secondary">해설: {item.explanation}</div>}
          </div>
        </section>

        <aside className="space-y-3">
          <div className="rounded-card-lg border border-line bg-bg-card p-4 text-sm">
            <div className="text-lg font-black text-white">{item.author_name}</div>
            <div className="mt-1 font-bold text-text-secondary">이번 주 승인 {item.author_weekly_approved}/{weeklyCap}</div>
            <div className={cn('mt-3 rounded-card-md px-3 py-2 font-bold', suspicious ? 'bg-danger/15 text-red-100' : 'bg-white/[0.04] text-text-primary')}>
              붙여넣기 {item.paste_count ?? '-'}회 · 작성 {typingMin === null ? '-' : `${typingMin}분`}
              <div className="mt-0.5 text-xs font-medium text-text-secondary">선생님에게만 보여요</div>
            </div>
            <label className="mt-3 flex cursor-pointer items-center gap-2 font-bold text-white">
              <input type="checkbox" checked={clue} onChange={(e) => setClue(e.target.checked)} className="h-4 w-4 accent-yellow-300" />
              우리 반 단서 문제
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {GRADES.map((g, i) => (
              <button
                key={g}
                type="button"
                disabled={busy}
                onClick={() => void act('APPROVE', g)}
                className={cn(
                  'rounded-card-md border px-2 py-2.5 text-center font-black transition disabled:opacity-50',
                  g === 'PHOENIX' ? 'border-gold/70 bg-gold/15 text-gold' : 'border-brand-primary/60 bg-brand-primary/10 text-orange-200',
                )}
              >
                <div className="text-sm">[{i + 1}] {WT_GRADE_LABEL[g]}</div>
                <div className="text-[11px] font-bold opacity-80">{gradeRewards[g]}골드</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="rounded-card-md border border-danger/60 py-2.5 text-sm font-black text-red-200 hover:bg-danger/10 disabled:opacity-50">
              [R] 반려
            </button>
            <button
              type="button"
              disabled={busy || item.status === 'NEEDS_CHECK'}
              onClick={() => void act('NEEDS_CHECK')}
              className="rounded-card-md border border-line py-2.5 text-sm font-black text-text-primary hover:bg-white/5 disabled:opacity-40"
            >
              [C] 확인 필요
            </button>
          </div>

          {rejecting && (
            <div className="space-y-2 rounded-card-lg border border-danger/50 bg-danger/10 p-3">
              <textarea
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={200}
                rows={2}
                placeholder="학생에게 보일 반려 이유 (예: 정답이 두 개가 될 수 있어요)"
                className="w-full resize-none rounded-card-md border border-line bg-bg-deep px-3 py-2 text-sm text-white outline-none focus:border-gold"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRejecting(false)} className="px-3 py-1.5 text-sm font-bold text-text-secondary">취소</button>
                <button
                  type="button"
                  disabled={busy || reason.trim().length < 2}
                  onClick={() => void act('REJECT', undefined, reason.trim())}
                  className="rounded-card-md bg-danger/80 px-4 py-1.5 text-sm font-black text-white disabled:opacity-50"
                >
                  반려하기
                </button>
              </div>
            </div>
          )}
          <div className="text-xs font-bold leading-relaxed text-text-secondary">
            단축키 1·2·3 승인 · R 반려 · C 확인 필요 · ←/→ 넘기기. 승인한 문제는 다음 개방일 아침부터 망루에 올라가요.
          </div>
        </aside>
      </div>
    </div>
  );
}

function Banner({ ok, text }: { ok: boolean; text: string }) {
  return (
    <div className={cn('rounded-card-md border px-4 py-2.5 text-sm font-bold', ok ? 'border-success/50 bg-success/10 text-success' : 'border-danger/60 bg-danger/15 text-white')}>
      {text}
    </div>
  );
}

// ---------------------------------------------------------------------
// 오류 제보
// ---------------------------------------------------------------------
function ReportsPanel() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['watchtower', 'teacher', 'reports'], queryFn: () => watchtowerRpc.teacherReports(supabase), retry: false });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolve = async (id: number, accept: boolean) => {
    let retireReason: string | null = null;
    if (accept) {
      const input = window.prompt('문제를 망루에서 내리는 이유 (출제자에게 보여요)', '오류가 있어 내렸어요');
      if (input === null) return;
      retireReason = input.trim() || '오류가 있어 내렸어요';
    }
    setBusyId(id);
    setError(null);
    try {
      await watchtowerRpc.teacherResolveReport(supabase, id, accept, retireReason);
      await queryClient.invalidateQueries({ queryKey: ['watchtower'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  if (query.isLoading) return <LoadingSpinner />;
  const reports = query.data?.reports ?? [];
  return (
    <div className="space-y-3">
      <div className="text-xs font-bold text-text-secondary">제보 보상은 자동 지급되지 않아요. 맞는 제보라면 기존 지급 기능으로 직접 보상해 주세요.</div>
      {error && <Banner ok={false} text={error} />}
      {query.isError && <Banner ok={false} text={(query.error as Error).message} />}
      {reports.length === 0 && <div className="rounded-card-lg border border-dashed border-line px-6 py-10 text-center text-sm font-bold text-text-secondary">처리할 제보가 없어요.</div>}
      {reports.map((r) => (
        <article key={r.id} className="rounded-card-lg border border-line bg-bg-card p-4">
          <div className="text-xs font-bold text-text-secondary">
            {r.reporter_name} 제보 · {formatDateTime(r.created_at)} · 출제 {r.author_name} · {r.subject} {WT_KIND_LABEL[r.kind]}
          </div>
          <div className="mt-1 text-base font-black text-red-100">“{r.reason}”</div>
          <p className="mt-2 whitespace-pre-wrap text-sm font-bold text-white">{r.prompt}</p>
          {r.kind === 'MCQ5' && r.choices && (
            <div className="mt-1 text-sm text-text-primary">{r.choices.map((c, i) => `${i + 1}. ${c}`).join('   ')}</div>
          )}
          <div className="mt-1 text-sm text-text-primary">
            정답: <b className="text-white">{wtAnswerText(r)}</b>
            {r.reporter_answer && <span className="text-text-secondary"> · 제보자 답: {r.reporter_answer}</span>}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" disabled={busyId === r.id} onClick={() => void resolve(r.id, false)} className="rounded-card-md border border-line px-3 py-1.5 text-sm font-bold text-text-primary disabled:opacity-50">
              문제 없음
            </button>
            <button type="button" disabled={busyId === r.id} onClick={() => void resolve(r.id, true)} className="rounded-card-md bg-danger/80 px-3 py-1.5 text-sm font-black text-white disabled:opacity-50">
              맞는 제보 · 문제 내리기
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
// 문제 은행
// ---------------------------------------------------------------------
function BankPanel() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['watchtower', 'teacher', 'bank'], queryFn: () => watchtowerRpc.teacherBank(supabase), retry: false });
  const [showRetired, setShowRetired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = useMemo(
    () => (query.data?.questions ?? []).filter((q) => showRetired || q.status === 'APPROVED'),
    [query.data, showRetired],
  );

  const retire = async (id: number) => {
    const input = window.prompt('문제를 망루에서 내리는 이유 (출제자에게 보여요)', '');
    if (input === null) return;
    setError(null);
    try {
      await watchtowerRpc.teacherRetire(supabase, id, input.trim() || '선생님이 내렸어요');
      await queryClient.invalidateQueries({ queryKey: ['watchtower'] });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (query.isLoading) return <LoadingSpinner />;
  const d = query.data;
  return (
    <div className="space-y-3">
      {d && (
        <div className="grid gap-2 sm:grid-cols-3">
          <Stat label="공개된 문제" value={`${d.questions.filter((q) => q.status === 'APPROVED').length}개`} />
          <Stat label="봉화대 장작" value={`${d.beacon_total}개`} />
          <Stat label="룰렛 뽑기권" value={`지급 ${d.tickets.granted} · 미사용 ${d.tickets.unspent}`} />
        </div>
      )}
      <label className="flex items-center gap-2 text-sm font-bold text-text-primary">
        <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} className="accent-yellow-300" />
        내린 문제도 보기
      </label>
      {error && <Banner ok={false} text={error} />}
      {query.isError && <Banner ok={false} text={(query.error as Error).message} />}
      <div className="overflow-x-auto rounded-card-lg border border-line">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-bg-deep text-left text-xs text-text-secondary">
            <tr>
              <th className="px-3 py-2">문제</th>
              <th className="px-3 py-2">출제</th>
              <th className="px-3 py-2">등급</th>
              <th className="px-3 py-2">풀이 / 정답률</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-8 text-center font-bold text-text-secondary">아직 승인된 문제가 없어요.</td></tr>
            )}
            {list.map((q) => (
              <tr key={q.id} className={cn('border-t border-line', q.status === 'RETIRED' && 'opacity-50')}>
                <td className="max-w-md px-3 py-2">
                  <div className="text-xs text-text-secondary">{q.subject} · {WT_KIND_LABEL[q.kind]}{q.has_class_clue ? ' · 우리 반 단서' : ''}</div>
                  <div className="truncate font-bold text-white">{q.prompt}</div>
                </td>
                <td className="px-3 py-2 text-text-primary">{q.author_name}</td>
                <td className="px-3 py-2 text-gold">{q.grade ? WT_GRADE_LABEL[q.grade] : '-'}</td>
                <td className="px-3 py-2 text-text-primary">
                  {q.solve_count}명{q.solve_count > 0 ? ` · ${Math.round((q.correct_count / q.solve_count) * 100)}%` : ''}
                </td>
                <td className="px-3 py-2 text-right">
                  {q.status === 'APPROVED' ? (
                    <button type="button" onClick={() => void retire(q.id)} className="text-xs font-bold text-red-300 hover:underline">내리기</button>
                  ) : (
                    <span className="text-xs text-text-secondary">내림</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card-md border border-line bg-bg-card px-4 py-3">
      <div className="text-xs font-bold text-text-secondary">{label}</div>
      <div className="mt-1 text-lg font-black text-white">{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------------
// 설정 — 운영 시작 / 긴급 닫기
// ---------------------------------------------------------------------
function SettingsPanel() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['watchtower', 'teacher', 'settings'], queryFn: () => watchtowerRpc.teacherSettings(supabase), retry: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = async (isEnabled: boolean | null, forceClosed: boolean | null) => {
    setBusy(true);
    setError(null);
    try {
      await watchtowerRpc.teacherSetOperation(supabase, isEnabled, forceClosed);
      await queryClient.invalidateQueries({ queryKey: ['watchtower'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (query.isLoading) return <LoadingSpinner />;
  const s = query.data;
  if (!s) return query.isError ? <Banner ok={false} text={(query.error as Error).message} /> : null;

  return (
    <div className="space-y-4">
      {error && <Banner ok={false} text={error} />}
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-card-lg border border-line bg-bg-card p-4">
          <div className="text-base font-black text-white">운영 시작</div>
          <p className="mt-1 text-sm font-bold text-text-secondary">켜기 전에는 학생 화면에 ‘준비 중’으로 보여요. (테스트 계정은 미리 들어갈 수 있어요)</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void set(!s.is_enabled, null)}
            className={cn('mt-3 rounded-card-md px-5 py-2.5 text-sm font-black disabled:opacity-50', s.is_enabled ? 'border border-line text-text-primary' : 'bg-brand-primary text-bg-base')}
          >
            {s.is_enabled ? '운영 중 · 끄기' : '망루 운영 시작'}
          </button>
        </section>
        <section className={cn('rounded-card-lg border p-4', s.force_closed ? 'border-danger/60 bg-danger/10' : 'border-line bg-bg-card')}>
          <div className="text-base font-black text-white">긴급 닫기</div>
          <p className="mt-1 text-sm font-bold text-text-secondary">켜 두면 개방 시간이어도 오르기·출제가 닫혀요. (내 문제는 계속 보여요)</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void set(null, !s.force_closed)}
            className={cn('mt-3 rounded-card-md px-5 py-2.5 text-sm font-black disabled:opacity-50', s.force_closed ? 'bg-danger/80 text-white' : 'border border-danger/60 text-red-200')}
          >
            {s.force_closed ? '긴급 닫기 해제' : '지금 닫기'}
          </button>
        </section>
      </div>
      <div className="rounded-card-lg border border-line bg-bg-card p-4 text-sm font-bold text-text-primary">
        <div className="mb-2 text-base font-black text-white">현재 규칙</div>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <span>지금 상태: {s.is_open_now ? '열림' : '닫힘'}{s.is_school_day_today ? '' : ' (오늘은 휴업일)'}</span>
          <span>개방 시간: 평일 {s.open_time}~{s.close_time}</span>
          <span>하루 풀이: {s.daily_solve_limit}문제 · 정답 {s.solve_reward}골드</span>
          <span>주간 승인 상한: {s.weekly_approval_cap}문제</span>
          <span>승인 보상: 불씨 {s.reward_ember} · 불길 {s.reward_blaze} · 불사조 {s.reward_phoenix}</span>
          <span>봉화: 학생당 장작 {s.beacon_cap_per_student}개 · {s.beacon_thresholds.join(' / ')}</span>
          <span>룰렛 운영: {s.roulette_until}까지</span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// 룰렛 — 특별 편린 지정, 기록 (WATCHTOWER_P2_20261216)
// ---------------------------------------------------------------------
function RoulettePanel() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['watchtower', 'teacher', 'roulette'], queryFn: () => watchtowerRpc.teacherRoulette(supabase), retry: false });
  // WATCHTOWER_P3_20261216: 특별 편린 최대 3개 (없는 쪽 우선)
  const [picks, setPicks] = useState<string[]>(['', '', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = query.data;
  const savedIds = d ? (d.special_character_ids ?? (d.special_character_id ? [d.special_character_id] : [])) : [];
  const savedKey = savedIds.join(',');

  useEffect(() => {
    if (d) setPicks([0, 1, 2].map((i) => (savedIds[i] ? String(savedIds[i]) : '')));
  }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = picks.filter(Boolean).map(Number).filter((v, i, arr) => arr.indexOf(v) === i);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await watchtowerRpc.teacherSetSpecials(supabase, chosen);
      await queryClient.invalidateQueries({ queryKey: ['watchtower'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (query.isLoading) return <LoadingSpinner />;
  if (!d) return query.isError ? <Banner ok={false} text={(query.error as Error).message} /> : null;
  const current = savedIds.map((id) => d.characters.find((c) => c.id === id)).filter(Boolean) as WtTeacherRoulette['characters'];
  const counts = d.outcome_counts;

  return (
    <div className="space-y-4">
      {error && <Banner ok={false} text={error} />}
      <section className={cn('rounded-card-lg border p-4', current.length > 0 ? 'border-gold/50 bg-gold/[0.06]' : 'border-danger/60 bg-danger/10')}>
        <div className="text-base font-black text-white">망루 특별 편린</div>
        <p className="mt-1 text-sm font-bold text-text-secondary">
          {current.length > 0
            ? `지금: ${current.map((c) => `${c.uid} ${c.name}`).join(' · ')}`
            : '아직 지정하지 않았어요. 지정하기 전에는 학생들이 룰렛을 돌릴 수 없어요.'}
        </p>
        <p className="mt-1 text-xs font-bold text-text-secondary">
          최대 3개까지 고를 수 있어요. 특별 편린 칸에 당첨되면 학생이 아직 없는 편린 중에서 하나가 나오고, 모두 가진 학생은 편린 조각 5개를 받아요.
          상점에서 살 수 없게 하려면 편린 영입 경로를 ‘이벤트 전용’으로 두세요.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {picks.map((value, idx) => (
            <select
              key={idx}
              value={value}
              aria-label={`특별 편린 ${idx + 1}`}
              onChange={(e) => setPicks((prev) => prev.map((p, i) => (i === idx ? e.target.value : p)))}
              className="input-field min-w-[220px]"
            >
              <option value="">— {idx + 1}번 선택 안 함 —</option>
              {d.characters.map((c) => (
                <option key={c.id} value={c.id}>{c.uid} {c.name}{c.epithet ? ` · ${c.epithet}` : ''}</option>
              ))}
            </select>
          ))}
          <button type="button" disabled={busy || chosen.join(',') === savedKey} onClick={() => void save()} className="btn-primary disabled:opacity-50">
            저장
          </button>
        </div>
      </section>

      <div className="grid gap-2 sm:grid-cols-4">
        <Stat label="운영 기간" value={`${d.until}까지`} />
        <Stat label="뽑기권" value={`지급 ${d.tickets.granted} · 남음 ${d.tickets.unspent}`} />
        <Stat label="광고 게시권" value={`남음 ${d.ad_passes.unused} · 사용 ${d.ad_passes.used}`} />
        <Stat label="특별 편린 당첨" value={`${counts.SPECIAL ?? 0}명 (중복 ${counts.SPECIAL_DUP ?? 0})`} />
      </div>

      <section className="rounded-card-lg border border-line bg-bg-card p-4">
        <div className="mb-2 text-base font-black text-white">최근 룰렛 기록</div>
        {d.recent.length === 0 && <div className="py-6 text-center text-sm font-bold text-text-secondary">아직 룰렛을 돌린 학생이 없어요.</div>}
        {d.recent.map((r) => (
          <div key={r.id} className="flex items-center justify-between border-b border-line/60 py-2 text-sm last:border-0">
            <span className="font-bold text-white">
              {r.student_name}
              <span className="ml-2 font-bold text-text-primary">{WT_OUTCOME_LABEL[r.outcome]}</span>
              {r.detail?.test_account && <span className="ml-2 text-xs text-text-secondary">(테스트 계정 · 실제 반영 없음)</span>}
              {r.detail?.reason === 'WOOD_CAPPED' && <span className="ml-2 text-xs text-text-secondary">(장작 상한 → 한 번 더)</span>}
            </span>
            <span className="text-xs font-bold text-text-secondary">{formatDateTime(r.created_at)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
