// =====================================================================
// 회고의 망루 — 출제하기 / 반려된 문제 고쳐서 다시 내기
// WATCHTOWER_P1_20261216
// 붙여넣기 횟수와 작성 시간은 조용히 기록해 선생님 검토 화면에만 보낸다.
// (학생 화면에는 경고나 표시가 없다)
// =====================================================================
import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import {
  watchtowerRpc,
  WT_KIND_LABEL,
  WT_SUBJECTS,
  type WtKind,
  type WtMyQuestion,
  type WtStatus,
  type WtSubject,
} from '@/lib/rpc/watchtower_rpc';

const EMPTY_CHOICES = ['', '', '', '', ''];

export function WatchtowerAuthorTab({
  status,
  editing,
  onCancelEdit,
  onSubmitted,
}: {
  status: WtStatus;
  editing: WtMyQuestion | null;
  onCancelEdit: () => void;
  onSubmitted: () => void;
}) {
  const queryClient = useQueryClient();
  const [subject, setSubject] = useState<WtSubject | null>(null);
  const [kind, setKind] = useState<WtKind>('MCQ5');
  const [prompt, setPrompt] = useState('');
  const [choices, setChoices] = useState<string[]>(EMPTY_CHOICES);
  const [correctChoice, setCorrectChoice] = useState<number | null>(null);
  const [correctOx, setCorrectOx] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState<string[]>(['', '', '']);
  const [explanation, setExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pasteCount = useRef(0);
  const startedAt = useRef<number | null>(null);

  // 고쳐서 다시 내기: 반려된 문제 내용을 채워 둔다
  useEffect(() => {
    pasteCount.current = 0;
    startedAt.current = null;
    if (!editing) return;
    setSubject(editing.subject);
    setKind(editing.kind);
    setPrompt(editing.prompt);
    setChoices(editing.choices && editing.choices.length === 5 ? [...editing.choices] : EMPTY_CHOICES);
    setCorrectChoice(editing.correct_choice);
    setCorrectOx(editing.correct_ox);
    const acc = editing.accepted_answers ?? [];
    setAccepted([acc[0] ?? '', acc[1] ?? '', acc[2] ?? '']);
    setExplanation(editing.explanation ?? '');
  }, [editing]);

  const markTyping = () => {
    if (startedAt.current === null) startedAt.current = Date.now();
  };
  const onPaste = (_e: ClipboardEvent) => {
    pasteCount.current += 1;
    markTyping();
  };

  const weeklyUsed = status.weekly_approved + status.weekly_pending;
  const capReached = !editing && weeklyUsed >= status.weekly_cap;
  const untilTicket = Math.max(0, status.weekly_cap - status.weekly_approved);

  const reset = () => {
    setPrompt('');
    setChoices(EMPTY_CHOICES);
    setCorrectChoice(null);
    setCorrectOx(null);
    setAccepted(['', '', '']);
    setExplanation('');
    pasteCount.current = 0;
    startedAt.current = null;
  };

  const submit = async () => {
    setError(null);
    if (!subject) { setError('교과를 골라 주세요.'); return; }
    if (prompt.trim().length < 5) { setError('문제를 5자 이상 써 주세요.'); return; }
    if (kind === 'MCQ5') {
      if (choices.some((c) => !c.trim())) { setError('선지 5개를 모두 써 주세요.'); return; }
      if (!correctChoice) { setError('정답 선지를 골라 주세요.'); return; }
    }
    if (kind === 'OX' && correctOx === null) { setError('정답(O 또는 X)을 골라 주세요.'); return; }
    if (kind === 'SHORT' && accepted.every((a) => !a.trim())) { setError('정답을 1개 이상 써 주세요.'); return; }

    setBusy(true);
    try {
      await watchtowerRpc.submitQuestion(supabase, {
        subject,
        kind,
        prompt: prompt.trim(),
        choices: kind === 'MCQ5' ? choices.map((c) => c.trim()) : null,
        correctChoice: kind === 'MCQ5' ? correctChoice : null,
        correctOx: kind === 'OX' ? correctOx : null,
        accepted: kind === 'SHORT' ? accepted.map((a) => a.trim()).filter(Boolean) : null,
        explanation: explanation.trim(),
        pasteCount: pasteCount.current,
        typingMs: startedAt.current === null ? null : Date.now() - startedAt.current,
        questionId: editing?.id ?? null,
      });
      reset();
      await queryClient.invalidateQueries({ queryKey: ['watchtower'] });
      onSubmitted();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'w-full rounded-card-md border border-line bg-white/[0.04] px-3 py-2.5 text-base text-white outline-none focus:border-gold';

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <form
        className="min-w-0 flex-1 space-y-5 rounded-card-lg border border-line bg-bg-card p-5 sm:p-6"
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
      >
        {editing && (
          <div className="flex items-center justify-between gap-3 rounded-card-md border border-danger/50 bg-danger/10 px-3 py-2">
            <div className="text-sm font-bold text-white">
              반려된 문제를 고치는 중이에요 · <span className="text-red-200">선생님: {editing.reject_reason}</span>
            </div>
            <button type="button" onClick={() => { reset(); onCancelEdit(); }} className="flex-none text-sm font-bold text-text-secondary hover:text-white">취소</button>
          </div>
        )}

        {capReached && (
          <div className="rounded-card-md border border-gold/50 bg-gold/10 px-3 py-2 text-sm font-bold text-gold">
            이번 주에는 더 낼 수 없어요. (승인 {status.weekly_approved}개 + 검토 중 {status.weekly_pending}개 / 주 {status.weekly_cap}개)
            반려되면 그만큼 다시 낼 수 있어요.
          </div>
        )}

        <fieldset className="space-y-2" disabled={capReached}>
          <legend className="text-sm font-bold text-text-primary">교과</legend>
          <div className="flex flex-wrap gap-2">
            {WT_SUBJECTS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSubject(s)}
                className={cn(
                  'rounded-pill border px-3.5 py-1.5 text-sm font-bold transition',
                  subject === s ? 'border-gold bg-gold/10 text-gold' : 'border-line text-text-primary hover:border-white/40',
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2" disabled={capReached}>
          <legend className="text-sm font-bold text-text-primary">문제 형식</legend>
          <div className="inline-flex overflow-hidden rounded-card-md border border-line">
            {(['MCQ5', 'OX', 'SHORT'] as WtKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn('px-5 py-2 text-sm font-black transition', kind === k ? 'bg-brand-primary text-bg-base' : 'text-text-primary hover:bg-white/5')}
              >
                {WT_KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <label htmlFor="wt-prompt" className="text-sm font-bold text-text-primary">
            {kind === 'OX' ? '문장 (맞으면 O, 틀리면 X)' : '문제'}
          </label>
          <textarea
            id="wt-prompt"
            value={prompt}
            disabled={capReached}
            onChange={(e) => { markTyping(); setPrompt(e.target.value); }}
            onPaste={onPaste}
            maxLength={500}
            rows={3}
            className={cn(inputCls, 'resize-none leading-relaxed')}
          />
        </div>

        {kind === 'MCQ5' && (
          <fieldset className="space-y-2" disabled={capReached}>
            <legend className="text-sm font-bold text-text-primary">선지 5개 · 정답 하나를 골라요</legend>
            {choices.map((c, i) => (
              <div key={i} className="flex items-center gap-3">
                <input
                  type="radio"
                  name="wt-correct"
                  aria-label={`${i + 1}번을 정답으로`}
                  checked={correctChoice === i + 1}
                  onChange={() => setCorrectChoice(i + 1)}
                  className="h-5 w-5 flex-none accent-yellow-300"
                />
                <input
                  value={c}
                  aria-label={`선지 ${i + 1}`}
                  maxLength={100}
                  onChange={(e) => { markTyping(); const next = [...choices]; next[i] = e.target.value; setChoices(next); }}
                  onPaste={onPaste}
                  className={cn(inputCls, correctChoice === i + 1 && 'border-gold')}
                />
              </div>
            ))}
          </fieldset>
        )}

        {kind === 'OX' && (
          <fieldset className="space-y-2" disabled={capReached}>
            <legend className="text-sm font-bold text-text-primary">정답</legend>
            <div className="grid max-w-xs grid-cols-2 gap-2">
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => setCorrectOx(v)}
                  className={cn('rounded-card-md border py-3 text-2xl font-black', correctOx === v ? 'border-gold bg-gold/10 text-gold' : 'border-line text-white')}
                >
                  {v ? 'O' : 'X'}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {kind === 'SHORT' && (
          <fieldset className="space-y-2" disabled={capReached}>
            <legend className="text-sm font-bold text-text-primary">허용 정답 (최대 3개)</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {accepted.map((a, i) => (
                <input
                  key={i}
                  value={a}
                  aria-label={`허용 정답 ${i + 1}`}
                  placeholder={i === 0 ? '예: 광합성' : '다른 표현 (선택)'}
                  maxLength={30}
                  onChange={(e) => { markTyping(); const next = [...accepted]; next[i] = e.target.value; setAccepted(next); }}
                  onPaste={onPaste}
                  className={inputCls}
                />
              ))}
            </div>
            <div className="text-xs font-bold leading-relaxed text-text-secondary">
              친구의 답이 허용 정답과 똑같아야 정답이에요. (띄어쓰기·영어 대소문자는 상관없음)
              다르게 써도 맞다고 할 답은 칸에 모두 적어 주세요. 예: 8 / 8개
            </div>
          </fieldset>
        )}

        <div className="space-y-2">
          <label htmlFor="wt-explain" className="text-sm font-bold text-text-primary">
            해설 <span className="font-medium text-text-secondary">(선택 · 다 푼 친구에게 보여요)</span>
          </label>
          <textarea
            id="wt-explain"
            value={explanation}
            disabled={capReached}
            onChange={(e) => { markTyping(); setExplanation(e.target.value); }}
            onPaste={onPaste}
            maxLength={500}
            rows={2}
            className={cn(inputCls, 'resize-none leading-relaxed')}
          />
        </div>

        {error && <div className="rounded-card-md border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-bold text-white">{error}</div>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold leading-relaxed text-text-secondary">
            우리 반 수업이나 활동 이야기가 들어간 문제는 더 높은 등급을 받을 수 있어요.
          </span>
          <button
            type="submit"
            disabled={busy || capReached}
            className="rounded-card-md bg-brand-primary px-8 py-3 text-base font-black text-bg-base transition hover:brightness-110 disabled:opacity-50"
          >
            {busy ? '보내는 중...' : editing ? '고쳐서 다시 제출' : '선생님께 제출'}
          </button>
        </div>
      </form>

      <aside className="flex w-full flex-none flex-col gap-3 lg:w-72">
        <div className="rounded-card-lg border border-gold/40 bg-gold/[0.06] p-4">
          <div className="text-sm font-bold text-text-primary">이번 주 승인</div>
          <div className="mt-1 text-3xl font-black text-white">
            {status.weekly_approved} <span className="text-lg text-text-secondary">/ {status.weekly_cap}</span>
          </div>
          <div className="mt-2 flex gap-1">
            {Array.from({ length: status.weekly_cap }, (_, i) => (
              <span key={i} className={cn('h-2 flex-1 rounded-full', i < status.weekly_approved ? 'bg-gold' : 'bg-white/10')} />
            ))}
          </div>
          <div className="mt-3 text-sm font-black text-yellow-100">
            {untilTicket > 0 ? `${untilTicket}개 더 승인되면 룰렛 뽑기권 1장` : '이번 주 뽑기권을 받았어요!'}
          </div>
          <div className="mt-1 text-xs font-bold text-text-secondary">
            검토 중 {status.weekly_pending}개 · 이번 주 더 낼 수 있는 문제 {Math.max(0, status.weekly_cap - weeklyUsed)}개
          </div>
        </div>
        <div className="rounded-card-lg border border-brand-primary/40 bg-brand-primary/[0.06] p-4">
          <div className="text-sm font-bold text-text-primary">내가 보탠 장작</div>
          <div className="mt-1 text-2xl font-black text-white">
            {status.my_beacon} <span className="text-base text-text-secondary">/ {status.beacon_cap}</span>
          </div>
          <div className="mt-1 text-xs font-bold text-text-primary">승인 1문제마다 봉화대에 장작 1개</div>
        </div>
        <div className="space-y-2 rounded-card-lg border border-line bg-bg-card p-4">
          <div className="text-sm font-bold text-text-primary">승인 등급과 보상</div>
          <div className="flex justify-between text-sm"><span className="text-orange-100">불씨</span><span className="text-white">{status.grade_rewards.EMBER}골드</span></div>
          <div className="flex justify-between text-sm"><span className="text-orange-300">불길</span><span className="text-white">{status.grade_rewards.BLAZE}골드</span></div>
          <div className="flex justify-between text-sm font-black"><span className="text-gold">불사조</span><span className="text-white">{status.grade_rewards.PHOENIX}골드</span></div>
          <div className="text-xs font-bold text-text-secondary">소득세 10%가 붙어요</div>
        </div>
      </aside>
    </div>
  );
}
