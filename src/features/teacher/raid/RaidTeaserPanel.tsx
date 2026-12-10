// RAID_TEASER_20261207 — 레이드 관리의 「📜 예고」 탭: 특별 보스 예고를 스텝별로 미리 준비하고, 원하는 때에 버튼으로 활성화한다.
// 예고는 레이드가 아니라 학급 단위라서, 어느 레이드를 골라 둔 상태에서 열어도 같은 내용이 보인다.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import { useClassroomId } from '@/stores/auth_store';
import { cn } from '@/lib/utils/cn';
import {
  raidTeaserRpc,
  type RaidTeaserConfig,
  type RaidTeaserEvent,
  type RaidTeaserStep,
  type RaidTeaserStepKind,
  type RaidTeaserTeacherList,
} from '@/lib/rpc/raid_teaser_rpc';
import { ELYSIA_TEASER_KEY, ELYSIA_TEASER_PRESET, ELYSIA_TEASER_TITLE } from '@/features/raid/teaser/elysiaTeaserPreset';
import { RosePetalsLayer, TeaserCardView, TeaserMomentScreen, TeaserRoseIcon, TeaserStyles } from '@/features/raid/teaser/TeaserVisuals';
import { MailRichBody } from '@/features/mail/MailRichBody';

const KIND_LABEL: Record<RaidTeaserStepKind, string> = {
  AMBIENT: '🌹 홈 꽃잎·닫힌 장미',
  CARD: '🃏 예고 카드',
  MAIL: '✉ 전원 우편',
  MOMENT: '🎬 중계+학생 동시 연출',
  GATE: '🌹 장미가 피어남',
};

const IMAGE_URL_RE = /https:\/\/[^\s]+\.(?:png|jpe?g|webp)/gi;

function formatTime(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function RaidTeaserPanel() {
  const classroomId = useClassroomId();
  const queryClient = useQueryClient();
  const queryKey = ['teacher-raid-teasers', classroomId];
  const query = useQuery({
    queryKey,
    enabled: classroomId !== null,
    queryFn: async () => {
      const result = await raidTeaserRpc.list(supabase, classroomId as number);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5_000,
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const apply = (data: RaidTeaserTeacherList) => queryClient.setQueryData(queryKey, data);

  const create = async () => {
    if (classroomId === null) return;
    setBusy(true);
    setMessage(null);
    const result = await raidTeaserRpc.save(supabase, classroomId, ELYSIA_TEASER_KEY, ELYSIA_TEASER_TITLE, ELYSIA_TEASER_PRESET);
    setBusy(false);
    if (result.success === false) {
      setMessage({ tone: 'error', text: result.error });
      return;
    }
    apply(result.data);
    setMessage({ tone: 'ok', text: '엘리제아 예고를 만들었습니다. 아래에서 스텝별 내용을 확인하세요.' });
  };

  if (classroomId === null) return null;
  if (query.isLoading) return <div className="flex justify-center py-10"><LoadingSpinner /></div>;
  if (query.isError || !query.data) {
    return (
      <div className="mt-5 rounded-card-md border border-red-300/40 bg-red-950/60 p-4 text-sm font-black text-red-100">
        예고 정보를 불러오지 못했습니다. 서버에 예고 SQL이 아직 적용되지 않았을 수 있습니다.
        <div className="mt-1 font-mono text-xs">{query.error instanceof Error ? query.error.message : ''}</div>
      </div>
    );
  }

  const events = query.data.events;
  const hasElysia = events.some((event) => event.event_key === ELYSIA_TEASER_KEY);

  return (
    <div className="mt-5 space-y-5">
      <TeaserStyles />
      <div className="rounded-card-lg border border-rose-300/30 bg-[radial-gradient(circle_at_20%_0%,rgba(190,18,60,0.25),transparent_45%)] bg-rose-950/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-base font-black text-rose-100">📜 특별 보스 예고</div>
            <p className="mt-1 text-sm font-bold leading-6 text-white">
              스텝별 내용을 미리 준비해 두고, 원하는 때에 <b>[활성화]</b>만 누르면 학생들에게 퍼집니다. 예고는 레이드가 아니라 학급 전체에 적용돼요
              (지금 학급 학생 {query.data.student_count}명).
            </p>
          </div>
          {!hasElysia && (
            <button type="button" disabled={busy} onClick={() => void create()}
              className="rounded-card-md border border-rose-300/50 bg-rose-500/25 px-4 py-2 text-sm font-black text-white disabled:opacity-50">
              {busy ? '만드는 중…' : '🌹 엘리제아 예고 만들기'}
            </button>
          )}
        </div>
        {message && <div className={cn('mt-2 text-sm font-black', message.tone === 'ok' ? 'text-emerald-200' : 'text-red-200')}>{message.text}</div>}
      </div>

      {events.map((event) => (
        <TeaserEventCard key={event.id} event={event} studentCount={query.data.student_count} testStudentCount={query.data.test_student_count ?? null}
          classroomId={classroomId} onData={apply} />
      ))}
    </div>
  );
}

function TeaserEventCard({
  event,
  studentCount,
  testStudentCount,
  classroomId,
  onData,
}: {
  event: RaidTeaserEvent;
  studentCount: number;
  /** RAID_TEASER_TEST_20261207: 서버가 테스트 모드를 지원하면 숫자(0일 수도 있음), 아니면 null */
  testStudentCount: number | null;
  classroomId: number;
  onData: (data: RaidTeaserTeacherList) => void;
}) {
  const [busy, setBusy] = useState(false);
  // RAID_TEASER_TEST_20261207: 테스트 모드 — 테스트 계정에게만 보이고, 우편도 테스트 계정에게만 간다
  const testSupported = testStudentCount !== null;
  // 실수로 학생 전원에게 보내지 않도록 처음에는 테스트 모드가 켜져 있다 (실제 활성화는 체크를 끈 뒤에만)
  const [testMode, setTestMode] = useState(true);
  const testing = testSupported && testMode;
  const statesOf = (no: number) => (testing ? event.test_step_states ?? {} : event.step_states)[String(no)] ?? null;
  const testCount = Object.keys(event.test_step_states ?? {}).length;
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const steps = useMemo(() => [...(event.config.steps ?? [])].sort((a, b) => a.no - b.no), [event.config.steps]);
  const ended = Boolean(event.ended_at);

  const run = async (fn: () => ReturnType<typeof raidTeaserRpc.activate>, okText: (data: RaidTeaserTeacherList) => string) => {
    setBusy(true);
    setMessage(null);
    const result = await fn();
    setBusy(false);
    if (result.success === false) {
      setMessage({ tone: 'error', text: result.error });
      return false;
    }
    onData(result.data);
    setMessage({ tone: 'ok', text: okText(result.data) });
    return true;
  };

  const activate = (step: RaidTeaserStep, force = false) => {
    const state = statesOf(step.no);
    if (testing) {
      const testText = `🧪 테스트: Step ${step.no} 「${step.label}」을(를) 테스트 계정 ${testStudentCount}명에게만 활성화할까요?\n\n`
        + '· 실제 학생들에게는 보이지 않습니다.\n'
        + (step.kind === 'MAIL' ? '· 우편은 테스트 계정에게만 갑니다.\n' : '')
        + (step.kind === 'MOMENT' ? '· 열려 있는 중계 화면에서도 재생됩니다(리허설).\n' : '')
        + '· 테스트가 끝나면 [테스트 기록 모두 지우기]를 눌러 주세요.';
      if (!window.confirm(testText)) return;
      void run(() => raidTeaserRpc.activate(supabase, event.id, step.no, false, true), (data) =>
        step.kind === 'MAIL' ? `🧪 테스트 우편 ${data.mail_sent ?? 0}통을 테스트 계정에게 보냈습니다.` : `🧪 Step ${step.no}을(를) 테스트 계정에게만 활성화했습니다.`);
      return;
    }
    let confirmText = `Step ${step.no} 「${step.label}」을(를) 지금 활성화할까요?`;
    if (step.kind === 'MAIL') {
      confirmText += `\n\n· 학생 ${studentCount}명에게 「${step.mail?.title ?? ''}」 우편이 바로 발송됩니다.`;
      if (force) confirmText += '\n· 이미 한 번 보낸 우편입니다. 다시 보내면 학생들이 같은 우편을 두 통 받아요.';
    } else if (step.kind === 'MOMENT') {
      confirmText += '\n\n· 중계 화면과 학생 화면에 지금 바로 나옵니다(다시 볼 수 없음).\n· 중계 화면이 열려 있고 「🔊 사운드 활성화」가 켜져 있는지 확인하세요.';
      if (state) confirmText += '\n· 이미 한 번 보여 준 연출입니다. 다시 누르면 한 번 더 나옵니다.';
    } else if (step.kind === 'CARD') {
      confirmText += '\n\n· 학생들이 앱을 열면 예고 카드가 한 번 뜹니다.';
      if (state) confirmText += '\n· 다시 누르면 이미 본 학생에게도 한 번 더 뜹니다.';
    } else {
      confirmText += '\n\n· 학생 홈 화면과 레이드관문 아이콘이 바로 바뀝니다.';
    }
    if (!window.confirm(confirmText)) return;
    void run(() => raidTeaserRpc.activate(supabase, event.id, step.no, force), (data) =>
      step.kind === 'MAIL' ? `Step ${step.no} 활성화 — 우편 ${data.mail_sent ?? 0}통을 보냈습니다.` : `Step ${step.no} 「${step.label}」을(를) 활성화했습니다.`);
  };

  const reset = (step: RaidTeaserStep) => {
    if (testing) {
      void run(() => raidTeaserRpc.reset(supabase, event.id, step.no, true), () => `🧪 Step ${step.no}의 테스트 기록을 지웠습니다.`);
      return;
    }
    const text = step.kind === 'MAIL'
      ? `Step ${step.no}의 활성화 기록을 지울까요?\n(이미 보낸 우편은 회수되지 않습니다. 우편함 관리에서 따로 회수하세요.)`
      : `Step ${step.no}의 활성화를 되돌릴까요? 학생 화면에서 이 스텝의 효과·카드가 사라집니다.`;
    if (!window.confirm(text)) return;
    void run(() => raidTeaserRpc.reset(supabase, event.id, step.no), () => `Step ${step.no}을(를) 되돌렸습니다.`);
  };

  const clearTests = () => {
    if (!window.confirm('테스트 기록을 모두 지울까요? 테스트 계정 화면의 효과·카드가 사라집니다. (테스트 우편은 우편함 관리에서 따로 회수하세요)')) return;
    void run(() => raidTeaserRpc.clearTests(supabase, event.id), () => '🧪 테스트 기록을 모두 지웠습니다.');
  };

  const saveStep = async (next: RaidTeaserStep) => {
    const config: RaidTeaserConfig = { ...event.config, steps: steps.map((step) => (step.no === next.no ? next : step)) };
    return run(() => raidTeaserRpc.save(supabase, classroomId, event.event_key, event.title, config), () => `Step ${next.no} 내용을 저장했습니다.`);
  };

  const toggleEnded = () => {
    const text = ended
      ? '이 예고를 다시 열까요? 활성화했던 스텝의 효과가 학생 화면에 다시 나타납니다.'
      : '이 예고를 끝낼까요? 학생 화면의 꽃잎·장미·예고 카드가 모두 사라집니다. (기록은 남고, 다시 열 수 있어요)';
    if (!window.confirm(text)) return;
    void run(() => raidTeaserRpc.setEnded(supabase, event.id, !ended), () => (ended ? '예고를 다시 열었습니다.' : '예고를 끝냈습니다.'));
  };

  return (
    <section className="rounded-card-lg border border-rose-300/25 bg-black/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TeaserRoseIcon state={event.step_states['7'] ? 'OPEN' : 'CLOSED'} size={22} />
          <div>
            <div className="text-base font-black text-white">{event.title}</div>
            <div className="text-xs font-bold text-rose-100/80">
              {ended ? `끝남 · ${formatTime(event.ended_at)}` : event.current_step > 0 ? `진행 중 · 지금 Step ${event.current_step}까지 활성화` : '준비됨 · 아직 활성화한 스텝 없음'}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {steps.map((step) => {
            const on = Boolean(event.step_states[String(step.no)]);
            const testOn = Boolean((event.test_step_states ?? {})[String(step.no)]);
            return (
              <span key={step.no} title={testOn ? '테스트로 활성화됨' : undefined}
                className={cn('flex h-7 min-w-7 items-center justify-center rounded-full border px-2 text-xs font-black',
                  on ? 'border-rose-200 bg-rose-500/40 text-white' : testOn ? 'border-dashed border-amber-300 bg-amber-500/15 text-amber-100' : 'border-white/15 bg-black/30 text-white/50')}>
                {step.no}
              </span>
            );
          })}
          <button type="button" disabled={busy} onClick={toggleEnded}
            className="ml-2 rounded-card-md border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50">
            {ended ? '예고 다시 열기' : '예고 끝내기'}
          </button>
        </div>
      </div>
      {message && <div className={cn('mt-2 text-sm font-black', message.tone === 'ok' ? 'text-emerald-200' : 'text-red-200')}>{message.text}</div>}

      {/* RAID_TEASER_TEST_20261207: 테스트 모드 */}
      {testSupported && (
        <div className={cn('mt-3 flex flex-wrap items-center gap-3 rounded-card-md border px-3 py-2',
          testing ? 'border-amber-300/60 bg-amber-500/15' : 'border-white/12 bg-black/25')}>
          <label className="flex items-center gap-2 text-sm font-black text-amber-100">
            <input type="checkbox" className="h-4 w-4 accent-amber-400" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />
            🧪 테스트 모드
          </label>
          <span className="text-xs font-bold text-amber-50/90">
            {testing
              ? `켜짐 — 활성화하면 테스트 계정 ${testStudentCount}명에게만 보이고, 우편도 테스트 계정에게만 갑니다. 실제 학생은 그대로예요.`
              : `테스트 계정 ${testStudentCount}명으로 미리 확인할 때 켜세요.`}
          </span>
          {testCount > 0 && (
            <button type="button" disabled={busy} onClick={clearTests}
              className="ml-auto rounded-card-md border border-amber-300/50 px-3 py-1 text-xs font-black text-amber-100 disabled:opacity-50">
              테스트 기록 모두 지우기 ({testCount})
            </button>
          )}
        </div>
      )}

      <div className="mt-4 space-y-3">
        {steps.map((step) => (
          <TeaserStepRow
            key={step.no}
            step={step}
            state={statesOf(step.no)}
            testing={testing}
            disabled={busy || ended}
            onActivate={(force) => activate(step, force)}
            onReset={() => reset(step)}
            onSave={saveStep}
          />
        ))}
      </div>
    </section>
  );
}

function TeaserStepRow({
  step,
  state,
  testing,
  disabled,
  onActivate,
  onReset,
  onSave,
}: {
  step: RaidTeaserStep;
  state: RaidTeaserEvent['step_states'][string] | null;
  /** RAID_TEASER_TEST_20261207: 테스트 모드면 버튼·상태를 테스트 기준으로 */
  testing: boolean;
  disabled: boolean;
  onActivate: (force: boolean) => void;
  onReset: () => void;
  onSave: (next: RaidTeaserStep) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const on = Boolean(state);
  const mailSent = step.kind === 'MAIL' && on && !testing;

  return (
    <div className={cn('rounded-card-md border p-3', on ? 'border-rose-300/40 bg-rose-950/25' : 'border-white/12 bg-black/25')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('rounded-full px-2.5 py-0.5 text-sm font-black', on ? 'bg-rose-500/40 text-white' : 'bg-white/10 text-white')}>Step {step.no}</span>
            <span className="text-base font-black text-white">{step.label}</span>
            <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] font-black text-rose-100">{KIND_LABEL[step.kind]}</span>
          </div>
          {step.when && <div className="mt-1 text-xs font-black text-amber-100">⏰ {step.when}</div>}
          {step.note && <div className="mt-1 text-xs font-bold leading-5 text-white/75">{step.note}</div>}
          <div className={cn('mt-1 text-xs font-black', on ? (testing ? 'text-amber-200' : 'text-emerald-200') : 'text-white/45')}>
            {testing && <span className="mr-1">🧪 테스트:</span>}
            {on
              ? `✅ 활성화됨 · ${formatTime(state?.activated_at)}${(state?.count ?? 0) > 1 ? ` (${state?.count}번째)` : ''}${step.kind === 'MAIL' ? ` · 우편 ${state?.mail_sent ?? 0}통` : ''}`
              : '대기 중'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setPreview(true)} className="rounded-card-md border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-black text-white">▶ 미리보기</button>
          <button type="button" onClick={() => setEditing((v) => !v)} className="rounded-card-md border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-black text-white">
            {editing ? '편집 닫기' : '✏ 내용 고치기'}
          </button>
          {mailSent ? (
            <button type="button" disabled={disabled} onClick={() => onActivate(true)} className="rounded-card-md border border-white/20 px-3 py-1.5 text-xs font-black text-white/70 disabled:opacity-50">다시 보내기</button>
          ) : (
            <button type="button" disabled={disabled} onClick={() => onActivate(false)}
              className={cn('rounded-card-md border px-4 py-1.5 text-sm font-black disabled:cursor-not-allowed disabled:opacity-50',
                testing
                  ? 'border-dashed border-amber-300/70 bg-amber-500/25 text-amber-50'
                  : on ? 'border-rose-200/40 bg-rose-500/15 text-rose-50' : 'border-rose-200/70 bg-rose-500/40 text-white shadow-[0_0_16px_rgba(244,63,94,0.35)]')}>
              {testing ? (on ? '🧪 테스트 다시' : '🧪 테스트 활성화') : on ? '다시 활성화' : '활성화'}
            </button>
          )}
          {on && <button type="button" disabled={disabled} onClick={onReset} className="text-xs font-black text-red-200 disabled:opacity-50">되돌리기</button>}
        </div>
      </div>

      <StepPreview step={step} />

      {editing && <StepEditor step={step} onSave={async (next) => { if (await onSave(next)) setEditing(false); }} />}

      {preview && step.kind === 'CARD' && step.card && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/85 px-4 py-6" onClick={() => setPreview(false)}>
          <div className="w-full max-w-[600px]" onClick={(event) => event.stopPropagation()}>
            <TeaserCardView card={step.card} />
            <div className="mt-3 text-center"><button type="button" onClick={() => setPreview(false)} className="rounded-full border border-rose-200/50 px-6 py-2 text-sm font-black text-rose-50">닫기</button></div>
          </div>
        </div>
      )}
      {preview && step.kind === 'MOMENT' && (
        <MomentPreview step={step} onClose={() => setPreview(false)} />
      )}
      {/* RAID_TEASER_TEST_20261207: 꽃잎·장미, 우편도 미리보기 */}
      {preview && (step.kind === 'AMBIENT' || step.kind === 'GATE') && (
        <AmbientPreview step={step} onClose={() => setPreview(false)} />
      )}
      {preview && step.kind === 'MAIL' && step.mail && (
        <MailPreview mail={step.mail} onClose={() => setPreview(false)} />
      )}
    </div>
  );
}

/** 미리보기: 학생 화면 그대로 + 목소리 */
function MomentPreview({ step, onClose }: { step: RaidTeaserStep; onClose: () => void }) {
  useEffect(() => {
    if (!step.moment?.voice_url) return undefined;
    const audio = new Audio(step.moment.voice_url);
    audio.volume = 0.85;
    const timer = window.setTimeout(() => void audio.play().catch(() => undefined), 1400);
    return () => {
      window.clearTimeout(timer);
      audio.pause();
    };
  }, [step.moment?.voice_url]);
  return <TeaserMomentScreen kicker={step.moment?.kicker} imageUrl={step.moment?.image_url} text={step.moment?.text} onClose={onClose} />;
}

/** 스텝 내용 요약 + 이미지·음성 주소 확인(아직 안 올린 파일은 빨간 표시) */
function StepPreview({ step }: { step: RaidTeaserStep }) {
  const images: string[] = [];
  if (step.card?.image_url) images.push(step.card.image_url);
  if (step.moment?.image_url) images.push(step.moment.image_url);
  if (step.mail?.body) images.push(...(step.mail.body.match(IMAGE_URL_RE) ?? []));
  const voice = step.moment?.voice_url;
  return (
    <div className="mt-2 flex flex-wrap items-start gap-3">
      {step.kind === 'MAIL' && step.mail && (
        <div className="min-w-[240px] flex-1 rounded-card-md border border-white/10 bg-black/30 p-2 text-xs font-bold text-white/80">
          <div className="font-black text-white">✉ {step.mail.sender_name} · {step.mail.title}</div>
          <div className="mt-1 max-h-24 overflow-y-auto whitespace-pre-line leading-5">{step.mail.body.replace(IMAGE_URL_RE, '[이미지]')}</div>
        </div>
      )}
      {step.kind === 'MOMENT' && step.moment?.subtitle && (
        <div className="min-w-[240px] flex-1 rounded-card-md border border-white/10 bg-black/30 p-2 text-xs font-bold text-white/80">
          <div className="font-black text-white">중계 화면 자막</div>
          <div className="mt-1 whitespace-pre-line leading-5">{step.moment.subtitle}</div>
        </div>
      )}
      {(step.kind === 'AMBIENT' || step.kind === 'GATE') && step.gate_label && (
        <div className="flex items-center gap-2 rounded-card-md border border-white/10 bg-black/30 px-3 py-2 text-xs font-black text-rose-100">
          <TeaserRoseIcon state={step.kind === 'GATE' ? 'OPEN' : 'CLOSED'} size={18} /> {step.gate_label}
        </div>
      )}
      {images.map((url) => <AssetThumb key={url} url={url} />)}
      {voice && <VoiceCheck url={voice} />}
    </div>
  );
}

function AssetThumb({ url }: { url: string }) {
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  useEffect(() => setState('loading'), [url]);
  const name = decodeURIComponent(url.split('/').pop() ?? url);
  return (
    <div className="w-[120px] text-center">
      <div className={cn('flex h-[72px] w-[120px] items-center justify-center overflow-hidden rounded-card-md border',
        state === 'missing' ? 'border-red-300/60 bg-red-950/40' : 'border-white/15 bg-black/40')}>
        {state !== 'missing'
          ? <img src={url} alt="" className="h-full w-full object-cover" onLoad={() => setState('ok')} onError={() => setState('missing')} />
          : <span className="px-1 text-[10px] font-black leading-4 text-red-100">아직 없음<br />업로드 필요</span>}
      </div>
      <div className={cn('mt-0.5 truncate text-[10px] font-bold', state === 'missing' ? 'text-red-200' : 'text-white/60')} title={url}>{name}</div>
    </div>
  );
}

function VoiceCheck({ url }: { url: string }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => setMissing(false), [url]);
  const name = decodeURIComponent(url.split('/').pop() ?? url);
  return (
    <div className="min-w-[220px]">
      <audio controls preload="none" src={url} onError={() => setMissing(true)} className="h-8 w-[220px]" />
      <div className={cn('mt-0.5 truncate text-[10px] font-bold', missing ? 'text-red-200' : 'text-white/60')} title={url}>
        {missing ? '음성 파일을 찾을 수 없어요 · ' : '🔊 '}{name}
      </div>
    </div>
  );
}

type FieldDef = { path: string[]; label: string; multiline?: boolean };

const FIELDS: Record<RaidTeaserStepKind, FieldDef[]> = {
  AMBIENT: [{ path: ['gate_label'], label: '장미 설명(교사용)' }],
  GATE: [{ path: ['gate_label'], label: '장미 설명(교사용)' }],
  CARD: [
    { path: ['card', 'kicker'], label: '윗줄 작은 글' },
    { path: ['card', 'title'], label: '제목' },
    { path: ['card', 'epithet'], label: '수식언(줄바꿈 가능)', multiline: true },
    { path: ['card', 'body'], label: '본문', multiline: true },
    { path: ['card', 'image_url'], label: '이미지 주소' },
  ],
  MAIL: [
    { path: ['mail', 'sender_name'], label: '보내는 이' },
    { path: ['mail', 'title'], label: '제목 ({name} = 학생 이름)' },
    { path: ['mail', 'body'], label: '내용 ({name} = 학생 이름, brand-assets 이미지 주소는 그림으로 보임)', multiline: true },
  ],
  MOMENT: [
    { path: ['moment', 'kicker'], label: '학생 화면 윗줄' },
    { path: ['moment', 'image_url'], label: '이미지 주소' },
    { path: ['moment', 'voice_url'], label: '음성 주소(중계 화면)' },
    { path: ['moment', 'subtitle'], label: '중계 화면 자막', multiline: true },
    { path: ['moment', 'text'], label: '학생 화면 글(한 줄씩 나타남)', multiline: true },
  ],
};

function getPath(step: RaidTeaserStep, path: string[]): string {
  let cur: unknown = step;
  for (const key of path) cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[key] : undefined;
  return typeof cur === 'string' ? cur : '';
}
function setPath(step: RaidTeaserStep, path: string[], value: string): RaidTeaserStep {
  if (path.length === 1) return { ...step, [path[0]]: value };
  const [head, key] = path;
  const inner = { ...((step as unknown as Record<string, Record<string, unknown> | undefined>)[head] ?? {}), [key]: value };
  return { ...step, [head]: inner } as RaidTeaserStep;
}

function StepEditor({ step, onSave }: { step: RaidTeaserStep; onSave: (next: RaidTeaserStep) => Promise<void> }) {
  const [draft, setDraft] = useState<RaidTeaserStep>(step);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(step), [step]);
  const fieldCls = 'w-full rounded-card-md border border-white/15 bg-black/40 px-2 py-1.5 text-sm font-bold text-white';
  const common: FieldDef[] = [
    { path: ['label'], label: '스텝 이름' },
    { path: ['when'], label: '언제 누르나요(교사용)' },
    { path: ['note'], label: '메모(교사용)', multiline: true },
  ];
  return (
    <div className="mt-3 space-y-2 rounded-card-md border border-amber-300/25 bg-amber-950/15 p-3">
      {[...common, ...FIELDS[step.kind]].map((field) => (
        <label key={field.path.join('.')} className="block text-xs font-black text-amber-100">
          {field.label}
          {field.multiline ? (
            <textarea className={cn(fieldCls, 'mt-1 min-h-[90px] resize-y leading-6')} value={getPath(draft, field.path)}
              onChange={(event) => setDraft(setPath(draft, field.path, event.target.value))} />
          ) : (
            <input className={cn(fieldCls, 'mt-1')} value={getPath(draft, field.path)}
              onChange={(event) => setDraft(setPath(draft, field.path, event.target.value))} />
          )}
        </label>
      ))}
      {step.kind === 'CARD' && (
        <label className="flex items-center gap-2 text-xs font-black text-amber-100">
          <input type="checkbox" checked={Boolean(draft.revisitable)} onChange={(event) => setDraft({ ...draft, revisitable: event.target.checked })} />
          레이드관문 🌹 버튼에서 다시 볼 수 있게
        </label>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={saving} onClick={async () => { setSaving(true); await onSave(draft); setSaving(false); }}
          className="rounded-card-md border border-amber-300/50 bg-amber-500/20 px-4 py-1.5 text-sm font-black text-white disabled:opacity-50">
          {saving ? '저장 중…' : '이 스텝 저장'}
        </button>
        <button type="button" onClick={() => setDraft(step)} className="rounded-card-md border border-white/15 px-3 py-1.5 text-xs font-black text-white/80">되돌리기</button>
      </div>
    </div>
  );
}

/** RAID_TEASER_TEST_20261207: 학생 홈 화면 미리보기(꽃잎 + 레이드관문 장미) */
function AmbientPreview({ step, onClose }: { step: RaidTeaserStep; onClose: () => void }) {
  const rose = step.kind === 'GATE' ? 'OPEN' : 'CLOSED';
  return (
    <div className="fixed inset-0 z-[120] bg-[radial-gradient(circle_at_50%_0%,#1d1530,#07060d_70%)]" onClick={onClose}>
      <TeaserStyles />
      <RosePetalsLayer className="z-[121]" />
      <div className="relative z-[122] mx-auto mt-24 max-w-md px-4 text-center" onClick={(event) => event.stopPropagation()}>
        <div className="text-xs font-black tracking-[0.3em] text-white/60">학생 홈 화면 미리보기</div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {['🔮 차원관문', 'RAID', '🧭 편린 원정대'].map((label) => (
            <span key={label} className="flex h-10 items-center justify-center gap-1 rounded-full border border-yellow-300/45 bg-yellow-400/10 text-xs font-black text-yellow-100">
              {label === 'RAID' ? <><TeaserRoseIcon state={rose} size={16} /> 레이드관문</> : label}
            </span>
          ))}
        </div>
        <div className="mt-4 text-sm font-bold text-white/80">{step.gate_label}</div>
        <button type="button" onClick={onClose} className="mt-8 rounded-full border border-white/30 px-6 py-2 text-sm font-black text-white">닫기</button>
      </div>
    </div>
  );
}

/** RAID_TEASER_TEST_20261207: 우편 미리보기(학생 우편함과 같은 방식으로 이미지 표시, {name} = 테스트요원) */
function MailPreview({ mail, onClose }: { mail: NonNullable<RaidTeaserStep['mail']>; onClose: () => void }) {
  const fill = (text: string) => text.split('{name}').join('테스트요원');
  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-black/80 px-4 py-6" onClick={onClose}>
      <div className="mx-auto w-full max-w-[560px] rounded-card-lg border border-white/15 bg-bg-card p-4 text-white" onClick={(event) => event.stopPropagation()}>
        <div className="text-[11px] font-black tracking-[0.2em] text-white/50">우편 미리보기 · 받는 학생: 테스트요원</div>
        <div className="mt-2 text-sm font-black text-amber-100">✉ {mail.sender_name}</div>
        <div className="mt-1 text-lg font-black">{fill(mail.title)}</div>
        <div className="mt-3 border-t border-white/10 pt-3 text-sm leading-7">
          <MailRichBody text={fill(mail.body)} allowImagePreviews />
        </div>
        <div className="mt-4 text-center"><button type="button" onClick={onClose} className="rounded-full border border-white/30 px-6 py-2 text-sm font-black">닫기</button></div>
      </div>
    </div>
  );
}
