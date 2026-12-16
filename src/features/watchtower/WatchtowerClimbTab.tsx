// =====================================================================
// 회고의 망루 — 오르기 (문제 풀기)
// WATCHTOWER_P1_20261216
// 문제는 서버가 무작위로 골라 주고, 정답은 제출 뒤에만 돌아온다.
// 받은 문제는 답할 때까지 바뀌지 않는다 (새로고침해도 같은 문제).
// =====================================================================
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import {
  watchtowerRpc,
  WT_GRADE_LABEL,
  WT_KIND_LABEL,
  type WtAnswerResult,
  type WtQuestion,
  type WtStatus,
} from '@/lib/rpc/watchtower_rpc';

const STATUS_KEY = ['watchtower', 'status'];

export function WatchtowerClimbTab({ status, onGoAuthor }: { status: WtStatus; onGoAuthor: () => void }) {
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState<WtQuestion | null>(null);
  const [emptyState, setEmptyState] = useState<'LIMIT' | 'EMPTY' | null>(null);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<WtAnswerResult | null>(null);
  const [answeredAttemptId, setAnsweredAttemptId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportDone, setReportDone] = useState(false);

  const remaining = Math.max(0, status.daily_limit - status.today_used);

  const draw = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await watchtowerRpc.draw(supabase);
      setResult(null);
      setAnswer('');
      setReportOpen(false);
      setReportText('');
      setReportDone(false);
      if (res.state === 'QUESTION') {
        setQuestion(res.question);
        setEmptyState(null);
      } else {
        setQuestion(null);
        setEmptyState(res.state);
      }
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 받아 두고 아직 답하지 않은 문제가 있으면 들어오자마자 다시 보여 준다
  useEffect(() => {
    if (status.has_open_attempt && !question && !result) void draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.has_open_attempt]);

  const submit = async () => {
    if (!question || !answer.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await watchtowerRpc.answer(supabase, question.attempt_id, answer.trim());
      setResult(res);
      setAnsweredAttemptId(question.attempt_id);
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendReport = async () => {
    if (!answeredAttemptId) return;
    setBusy(true);
    setError(null);
    try {
      await watchtowerRpc.report(supabase, answeredAttemptId, reportText.trim());
      setReportDone(true);
      setReportOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1 rounded-card-lg border border-line bg-bg-card p-5 sm:p-6">
        {!question && !emptyState && (
          <div className="py-10 text-center">
            <div className="text-4xl">🗼</div>
            <div className="mt-3 text-lg font-black text-white">
              {remaining > 0 ? `오늘 풀 수 있는 문제 ${remaining}개` : '오늘 문제를 모두 풀었어요'}
            </div>
            <div className="mt-1 text-sm font-bold text-text-secondary">
              친구들이 낸 문제가 무작위로 나와요. 내가 낸 문제와 이미 푼 문제는 나오지 않아요.
            </div>
            {remaining > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void draw()}
                className="mt-5 rounded-card-md bg-brand-primary px-8 py-3 text-base font-black text-bg-base transition hover:brightness-110 disabled:opacity-60"
              >
                {busy ? '문제를 고르는 중...' : '문제 받기'}
              </button>
            )}
          </div>
        )}

        {emptyState && (
          <div className="py-10 text-center">
            <div className="text-4xl">{emptyState === 'LIMIT' ? '✅' : '🪵'}</div>
            <div className="mt-3 text-lg font-black text-white">
              {emptyState === 'LIMIT' ? '오늘 풀 수 있는 문제를 모두 풀었어요' : '오늘은 망루에 남은 문제가 없어요'}
            </div>
            <div className="mt-1 text-sm font-bold text-text-secondary">
              {emptyState === 'LIMIT' ? '다음 개방일에 또 만나요.' : '새 문제를 출제해 보세요! 승인되면 다음 개방일부터 친구들이 풀 수 있어요.'}
            </div>
            {emptyState === 'EMPTY' && (
              <button type="button" onClick={onGoAuthor} className="mt-5 rounded-card-md border border-gold/60 px-6 py-2.5 text-sm font-black text-gold hover:bg-gold/10">
                출제하러 가기
              </button>
            )}
          </div>
        )}

        {question && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {question.grade && (
                <span className="rounded-pill border border-brand-primary/60 bg-brand-primary/15 px-3 py-1 text-xs font-black text-orange-200">
                  {WT_GRADE_LABEL[question.grade]} 등급
                </span>
              )}
              <span className="rounded-pill bg-white/[0.07] px-3 py-1 text-xs font-black text-text-primary">{question.subject}</span>
              <span className="rounded-pill bg-white/[0.07] px-3 py-1 text-xs font-black text-text-primary">{WT_KIND_LABEL[question.kind]}</span>
            </div>
            <p className="whitespace-pre-wrap break-keep text-lg font-bold leading-relaxed text-white sm:text-xl">{question.prompt}</p>

            {question.kind === 'MCQ5' && (
              <div className="flex flex-col gap-2">
                {(question.choices ?? []).map((c, i) => {
                  const selected = answer === String(c.key);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      disabled={!!result || busy}
                      onClick={() => setAnswer(String(c.key))}
                      className={cn(
                        'flex items-center gap-3 rounded-card-md border px-4 py-3 text-left text-base font-bold text-white transition',
                        selected ? 'border-gold bg-gold/10' : 'border-line bg-white/[0.03] hover:border-white/40',
                      )}
                    >
                      <span className={cn('flex h-7 w-7 flex-none items-center justify-center rounded-full border text-sm font-black', selected ? 'border-gold text-gold' : 'border-line text-text-primary')}>
                        {i + 1}
                      </span>
                      {c.text}
                    </button>
                  );
                })}
              </div>
            )}

            {question.kind === 'OX' && (
              <div className="grid grid-cols-2 gap-3">
                {(['O', 'X'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={!!result || busy}
                    onClick={() => setAnswer(v)}
                    className={cn(
                      'rounded-card-md border py-6 text-4xl font-black transition',
                      answer === v ? 'border-gold bg-gold/10 text-gold' : 'border-line bg-white/[0.03] text-white hover:border-white/40',
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}

            {question.kind === 'SHORT' && (
              <div>
                <label htmlFor="wt-short" className="text-sm font-bold text-text-primary">답 (정답만 정확하게 · 띄어쓰기는 상관없어요)</label>
                <input
                  id="wt-short"
                  value={answer}
                  disabled={!!result || busy}
                  maxLength={question.max_length ?? 40}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-card-md border border-line bg-white/[0.04] px-4 py-3 text-lg font-bold text-white outline-none focus:border-gold"
                />
              </div>
            )}

            {!result && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy || !answer.trim()}
                  onClick={() => void submit()}
                  className="rounded-card-md bg-brand-primary px-8 py-3 text-base font-black text-bg-base transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy ? '채점 중...' : '정답 제출'}
                </button>
              </div>
            )}

            {result && (
              <div className={cn('rounded-card-md border p-4', result.is_correct ? 'border-success/60 bg-success/10' : 'border-danger/50 bg-danger/10')}>
                <div className={cn('text-lg font-black', result.is_correct ? 'text-success' : 'text-red-200')}>
                  {result.is_correct ? '정답!' : '아쉬워요, 오답이에요'}
                </div>
                <div className="mt-1 text-sm font-bold text-white">정답: {result.correct_answer}</div>
                {result.explanation && <div className="mt-1 text-sm text-text-primary">해설: {result.explanation}</div>}
                {result.is_correct && result.reward_net > 0 && (
                  <div className="mt-1 text-sm font-bold text-gold">+{result.reward_net}골드 (소득세 {result.reward_tax}골드)</div>
                )}
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    {!reportDone && !reportOpen && (
                      <button type="button" onClick={() => setReportOpen(true)} className="self-start rounded-card-md border border-danger/50 px-3 py-1.5 text-sm font-black text-red-200 hover:bg-danger/10">
                        이 문제 이상해요
                      </button>
                    )}
                    {reportDone && <span className="text-sm font-black text-success">제보했어요. 선생님이 확인할 거예요.</span>}
                    <span className="text-xs font-bold text-text-secondary">문제에 오류를 발견해서 제보하는 경우 소정의 보상이 주어집니다</span>
                  </div>
                  {remaining > 0 && (
                    <button type="button" disabled={busy} onClick={() => void draw()} className="rounded-card-md bg-brand-primary px-6 py-2.5 text-sm font-black text-bg-base hover:brightness-110 disabled:opacity-60">
                      다음 문제 받기
                    </button>
                  )}
                </div>
                {reportOpen && (
                  <div className="mt-3 flex flex-col gap-2">
                    <textarea
                      value={reportText}
                      onChange={(e) => setReportText(e.target.value)}
                      maxLength={300}
                      rows={2}
                      placeholder="무엇이 이상한지 적어 주세요. (예: 정답이 2번이 아니라 4번 같아요)"
                      className="w-full resize-none rounded-card-md border border-line bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-gold"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setReportOpen(false)} className="rounded-card-md px-3 py-1.5 text-sm font-bold text-text-secondary hover:text-white">취소</button>
                      <button type="button" disabled={busy || reportText.trim().length < 2} onClick={() => void sendReport()} className="rounded-card-md bg-danger/80 px-4 py-1.5 text-sm font-black text-white disabled:opacity-50">
                        제보하기
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {error && <div className="mt-4 rounded-card-md border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-bold text-white">{error}</div>}
      </div>

      <aside className="flex w-full flex-none flex-col gap-3 lg:w-64">
        <div className="rounded-card-lg border border-line bg-bg-card p-4">
          <div className="text-sm font-bold text-text-secondary">오늘 남은 풀이</div>
          <div className="mt-1 text-3xl font-black text-white">
            {remaining} <span className="text-lg text-text-secondary">/ {status.daily_limit}</span>
          </div>
          <div className="mt-2 flex gap-1.5">
            {Array.from({ length: status.daily_limit }, (_, i) => (
              <span key={i} className={cn('h-2 flex-1 rounded-full', i < status.today_used ? 'bg-success' : 'bg-white/10')} />
            ))}
          </div>
          <div className="mt-3 text-xs font-bold text-text-primary">정답 1문제당 {status.solve_reward}골드 (소득세 적용)</div>
        </div>
        <div className="px-1 text-xs font-bold leading-relaxed text-text-secondary">
          문제를 받으면 오늘 풀이 횟수에 바로 들어가요. 받은 문제는 답할 때까지 바뀌지 않아요.
        </div>
      </aside>
    </div>
  );
}
