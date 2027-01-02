// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터의 시련 관리 (교사)
// 2026-12-07 · ① 기억 점수 기록 ② 각인 설계서 판정 ③ 정점 자동 판정 확인
//             + 정정 + 전직 후 새 업적 등록
// 통과/실패 우편, 전역 알림, 전직 처리는 모두 DB에서 자동으로 일어난다.
// =====================================================================
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TeacherShell } from '@/components/teacher/TeacherShell';
import { LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import { useClassroomId } from '@/stores/auth_store';
import { formatDateTime, formatNumber } from '@/lib/utils/format';
import { cn } from '@/lib/utils/cn';
import {
  grandmasterTrialRpc,
  type GmAchievementGrade,
  type GmChecklist,
  type GmInscription,
  type GmTrialEvent,
  type TeacherGmBoard,
  type TeacherGmTrial,
} from '@/lib/rpc/grandmaster_trial_rpc';
// GM_ASCENSION_CINEMATIC_20261221 — 전직 공통 연출 미리보기
import type { GmAscensionPayload, GmAscensionVoice } from '@/lib/rpc/grandmaster_trial_rpc';
import { GrandmasterAscension, GM_ASCENSION_VOICES, defaultVoiceForOrdinal, type GmAscensionPerspective } from '@/features/grandmaster/GrandmasterAscension';
import { grandmasterBroadcastUrl } from '@/features/grandmaster/GrandmasterBroadcastPage'; // GM_ASCENSION_BROADCAST_WINDOW_20261222

const SET_NUMBERS = Array.from({ length: 14 }, (_, i) => i + 1);
const GRADES: GmAchievementGrade[] = ['희귀', '유니크', '에픽', '초월', '유일', '히든'];

const CHECK_ITEMS: Array<{ key: keyof GmChecklist; label: string }> = [
  { key: 'clear', label: '조건이 애매하지 않다 (누가 봐도 달성/미달성이 갈린다)' },
  { key: 'factual', label: 'B.R.A.N.D 기록으로 확인할 수 있다' },
  { key: 'repeatable', label: '다음 세대도 도전할 수 있다 (지금만 가능한 조건이 아님)' },
  { key: 'name_rule', label: '업적 이름에 학생 본인 이름을 넣지 않았다 (최초 달성자로 따로 남는다)' },
];

const EVENT_LABEL: Record<string, string> = {
  STARTED: '시련 시작',
  MEMORY_ATTEMPT: '기억의 시련 응시',
  INSCRIPTION_REVIEW: '각인 설계서 판정',
  APEX_REACHED: '정점 도달 (자동)',
  PROMOTED: '그랜드마스터 전직',
  EXPIRED: '마감',
  TEACHER_CORRECTION: '교사 정정',
  ACHIEVEMENT_REGISTERED: '새 업적 등록',
};

const STATUS_LABEL = { IN_PROGRESS: '시련 중', PASSED: '전직 완료', FAILED_FINAL: '마감 (천상의 마스터)' } as const;

function daysLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

function stripBrackets(value: string): string {
  return value.replace(/[「」]/g, '').trim();
}

function parseInscription(raw: string): { value: GmInscription | null; error: string | null } {
  const text = raw.trim();
  if (!text) return { value: null, error: null };
  try {
    const obj = JSON.parse(text) as Partial<GmInscription>;
    const value: GmInscription = {
      name: stripBrackets(String(obj.name ?? '')),
      condition: String(obj.condition ?? '').trim(),
      origin_quote: String(obj.origin_quote ?? '').trim(),
      record: obj.record ? String(obj.record) : undefined,
      verify: obj.verify ? String(obj.verify) : undefined,
      why: obj.why ? String(obj.why) : undefined,
      student: obj.student ? String(obj.student) : undefined,
    };
    return { value, error: null };
  } catch {
    return { value: null, error: '각인 설계서의 「교사 패널용 복사」 버튼으로 복사한 내용을 그대로 붙여 넣으세요.' };
  }
}

export default function GrandmasterTrialAdmin() {
  const classroomId = useClassroomId();
  const boardQuery = useQuery<TeacherGmBoard>({
    queryKey: ['teacher-gm-trials', classroomId],
    queryFn: () => grandmasterTrialRpc.teacherBoard(supabase, classroomId),
    enabled: classroomId !== null,
    staleTime: 10_000,
    refetchInterval: 30_000,
  });
  const trials = boardQuery.data?.trials ?? [];

  return (
    <TeacherShell>
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <div>
          <h1 className="text-2xl font-black text-white">🌌 그랜드마스터의 시련</h1>
          <p className="mt-1 text-sm font-bold text-text-primary">
            BV 100,000에 도달하면 시련이 자동으로 시작됩니다. 정점의 시련(최근 7일 +3,000 BV 이상이면서 1위)은 1분마다 자동 판정, 마감은 12월 31일 23:59.
            우편·전역 알림은 자동으로 처리되고, 세 시련을 모두 통과하면 [⚡ 전직 실행] 버튼으로 전직(반 전체 화면 연출)을 시작합니다.
          </p>
        </div>

        {boardQuery.isLoading && <div className="flex justify-center py-10"><LoadingSpinner /></div>}
        {boardQuery.isError && (
          <div className="rounded-card-md border border-danger/60 bg-danger/15 p-3 text-sm font-bold text-white">
            불러오지 못했습니다: {(boardQuery.error as Error).message}
          </div>
        )}
        {!boardQuery.isLoading && !boardQuery.isError && trials.length === 0 && (
          <div className="rounded-card-lg border border-line bg-bg-card p-6 text-center">
            <div className="text-3xl">⏳</div>
            <div className="mt-2 text-base font-black text-white">아직 시련을 시작한 학생이 없습니다</div>
            <div className="mt-1 text-sm font-bold text-gold">BV 100,000에 도달하는 순간 이곳에 나타납니다.</div>
          </div>
        )}

        {trials.map((trial) => <TrialPanel key={trial.trial_id} trial={trial} />)}
      </div>
    </TeacherShell>
  );
}

function StepPill({ label, at }: { label: string; at: string | null }) {
  return (
    <div className={cn(
      'rounded-card-md border px-3 py-2',
      at ? 'border-success/60 bg-success/15' : 'border-line bg-bg-deep',
    )}>
      <div className="text-xs font-black text-white">{at ? '✓ ' : ''}{label}</div>
      <div className={cn('text-2xs font-bold', at ? 'text-success' : 'text-gold')}>
        {at ? formatDateTime(at) : '미통과'}
      </div>
    </div>
  );
}

function TrialPanel({ trial }: { trial: TeacherGmTrial }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const inProgress = trial.status === 'IN_PROGRESS';
  // GM_ASCENSION_CINEMATIC_20261221 — 전직 연출 미리보기 (학생 화면에는 나가지 않음)
  const [preview, setPreview] = useState<{ payload: GmAscensionPayload; perspective: GmAscensionPerspective } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  // GM_ASCENSION_VOICE_20261223 — 미리보기 회차 (0 = 실제 순서). 8·9·10번째 연출을 전직 전에 미리 볼 수 있다
  const [previewOrdinal, setPreviewOrdinal] = useState(0);
  const openPreview = async (inscriptionOverride: GmInscription | null) => {
    setPreviewLoading(true);
    try {
      const raw = await grandmasterTrialRpc.teacherPreviewAscension(supabase, trial.trial_id);
      if (!raw) throw new Error('미리보기 데이터를 찾지 못했습니다.');
      const payload = previewOrdinal > 0 ? simulateAscensionOrdinal(raw, previewOrdinal) : raw;
      const source = inscriptionOverride ?? trial.inscription;
      setPreview({
        perspective: 'witness',
        payload: {
          ...payload,
          inscription: source
            ? { name: stripBrackets(source.name ?? ''), condition: source.condition ?? null, origin_quote: source.origin_quote ?? null }
            : payload.inscription,
        },
      });
    } catch (e) {
      setMessage({ kind: 'error', text: `연출 미리보기 실패: ${(e as Error).message}` });
    } finally {
      setPreviewLoading(false);
    }
  };

  // GM_MANUAL_PROMOTION_20261221 — 세 시련 통과 후 교사가 [전직 실행]을 눌러야 전직한다
  const readyToPromote = inProgress && !!(trial.memory_passed_at && trial.inscription_passed_at && trial.apex_passed_at);
  const [executing, setExecuting] = useState(false);
  const executePromotion = async () => {
    if (!window.confirm(
      `${trial.student_name} 학생을 그랜드마스터로 전직시킵니다.\n\n`
      + '누르는 즉시 반 전체 학생 화면에 전직 연출이 나가고, 우편·업적이 지급됩니다. 되돌릴 수 없습니다.\n\n'
      + '지금 전직을 실행할까요?',
    )) return;
    // GM_ASCENSION_BROADCAST_WINDOW_20261222 — 교실 TV용 연출은 '새 창(중계 창)'으로 띄운다 (운영 패널이 학생에게 보이지 않게)
    // 브라우저 팝업 차단을 피하려고 서버 응답 전에 창을 먼저 연다 → 중계 창이 전직 확정을 기다렸다가 연출을 띄운다
    const screenWin = window.open(grandmasterBroadcastUrl(trial.trial_id, true), `brand-gm-ascension-${trial.trial_id}`, 'popup=yes,width=1280,height=720');
    setExecuting(true);
    setMessage(null);
    try {
      await grandmasterTrialRpc.executePromotion(supabase, trial.trial_id);
      setMessage({
        kind: 'ok',
        text: screenWin
          ? `${trial.student_name} 학생이 그랜드마스터로 전직했습니다. 새로 열린 중계 창을 교실 TV로 옮기고 F11(전체 화면) → [목격하기]를 눌러 주세요.`
          : `${trial.student_name} 학생이 그랜드마스터로 전직했습니다. 브라우저가 새 창을 막았습니다 — 주소창 오른쪽의 팝업 차단 표시에서 '항상 허용'을 고른 뒤 [📺 중계 창 열기]를 눌러 주세요.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['teacher-gm-trials'] });
    } catch (e) {
      screenWin?.close();
      setMessage({ kind: 'error', text: `전직 실행 실패: ${(e as Error).message}` });
    } finally {
      setExecuting(false);
    }
  };

  const run = async (label: string, fn: () => Promise<unknown>, okText: (r: any) => string) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await fn();
      setMessage({ kind: 'ok', text: okText(result) });
      await queryClient.invalidateQueries({ queryKey: ['teacher-gm-trials'] });
    } catch (e) {
      setMessage({ kind: 'error', text: `${label} 실패: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-card-lg border border-gold/50 bg-bg-card p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-lg font-black text-white">
            {trial.student_name}
            {trial.brand_name && <span className="ml-2 text-sm font-bold text-gold">{trial.brand_name}</span>}
          </div>
          <div className="text-xs font-bold text-text-primary">
            시작 {formatDateTime(trial.started_at)} · {readyToPromote ? '전직 대기' : STATUS_LABEL[trial.status]}
          </div>
        </div>
        {inProgress && (
          <div className="text-right">
            <div className="text-xl font-black text-gold">D-{daysLeft(trial.deadline_at)}</div>
            <div className="text-2xs font-bold text-text-primary">
              {trial.week_no}주차: {formatDateTime(trial.week_start)} ~ {formatDateTime(trial.week_end)}
            </div>
          </div>
        )}
      </header>

      {/* GM_ASCENSION_CINEMATIC_20261221 */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={previewLoading} onClick={() => { void openPreview(null); }}
          className="rounded-md border border-gold/70 bg-gold/15 px-3 py-1.5 text-sm font-black text-gold disabled:opacity-40">
          🌌 전직 연출 미리보기
        </button>
        {inProgress && (
          <select
            className="rounded-md border border-gold/50 bg-black/40 px-2 py-1 text-sm font-bold text-text-primary"
            value={previewOrdinal}
            onChange={(e) => setPreviewOrdinal(Number(e.target.value))}
            title="미리보기에서만 회차를 바꿔 봅니다. 실제 전직 순서는 바뀌지 않습니다."
          >
            <option value={0}>실제 순서대로</option>
            <option value={8}>8번째로 미리보기 (여신)</option>
            <option value={9}>9번째로 미리보기 (기사왕)</option>
            <option value={10}>10번째로 미리보기 (고독한 검사 · 별자리 완성)</option>
          </select>
        )}
        <span className="text-2xs font-bold text-text-primary">
          {trial.status === 'PASSED'
            ? '학생들이 본 연출과 같은 화면입니다.'
            : '전직하는 순간 반 전체 화면에 나갈 연출입니다. 미리보기는 학생에게 보이지 않습니다.'}
        </span>
        {/* GM_ASCENSION_BROADCAST_WINDOW_20261222 — 전직 후 중계 창을 다시 열 때 */}
        {trial.status === 'PASSED' && (
          <button type="button"
            onClick={() => { window.open(grandmasterBroadcastUrl(trial.trial_id), `brand-gm-ascension-${trial.trial_id}`, 'popup=yes,width=1280,height=720'); }}
            className="rounded-md border border-gold/70 bg-black/30 px-3 py-1.5 text-sm font-black text-gold">
            📺 중계 창 열기
          </button>
        )}
      </div>
      {/* GM_ASCENSION_VOICE_20261222 — 찬가 목소리 버전 */}
      <GmVoicePicker trialId={trial.trial_id} />

      {/* GM_MANUAL_PROMOTION_20261221 — 전직 실행 */}
      {readyToPromote && (
        <div className="space-y-2 rounded-card-md border border-gold bg-gradient-to-r from-gold/25 via-gold/10 to-gold/25 p-3">
          <div className="text-base font-black text-white">세 개의 시련을 모두 통과했습니다 — 전직 대기 중</div>
          <div className="text-xs font-bold text-text-primary">
            [전직 실행]을 누르는 순간 전직이 확정되고, 반 전체 학생 화면에 전직 연출이 나갑니다. 교실 TV용 연출은 새 창(중계 창)으로 열리니, 그 창을 TV로 옮기고 F11(전체 화면)을 누르세요. 이 운영 패널은 TV에 나가지 않습니다.
            누르기 전에 [🌌 전직 연출 미리보기]로 한 번 확인하세요. (전직 대기 중에는 12월 31일 마감이 지나도 실패 처리되지 않습니다.)
          </div>
          <button type="button" disabled={executing || busy} onClick={() => { void executePromotion(); }}
            className="w-full rounded-md border border-gold bg-gradient-to-b from-[#f6dc98] to-[#c9973f] px-4 py-3 text-lg font-black text-[#1a1206] shadow-[0_0_24px_rgba(244,212,136,0.45)] disabled:opacity-40">
            {executing ? '전직 실행 중…' : `⚡ ${trial.student_name} 전직 실행`}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <StepPill label="① 기억의 시련" at={trial.memory_passed_at} />
        <StepPill label="② 각인의 시련" at={trial.inscription_passed_at} />
        <StepPill label="③ 정점의 시련" at={trial.apex_passed_at} />
      </div>

      {message && (
        <div className={cn(
          'rounded-card-md border p-2.5 text-sm font-bold text-white',
          message.kind === 'ok' ? 'border-success/60 bg-success/15' : 'border-danger/60 bg-danger/15',
        )}>
          {message.text}
        </div>
      )}

      {inProgress && !trial.apex_passed_at && (
        <div className="rounded-card-md border border-line bg-bg-deep p-3 text-sm font-bold text-white">
          정점 현황 · 최근 7일 +BV: <span className="text-gold">{formatNumber(trial.weekly_delta ?? 0)}</span>
          {' '}/ 학급 최고 <span className="text-gold">{formatNumber(trial.class_top_delta)}</span>
          {(trial.weekly_delta ?? 0) > 0 && (trial.weekly_delta ?? 0) >= trial.class_top_delta
            ? <span className="ml-2 text-success">지금 1위 (다음 자동 판정에서 통과)</span>
            : <span className="ml-2 text-gold">차이 {formatNumber(Math.max(0, trial.class_top_delta - (trial.weekly_delta ?? 0)))}</span>}
        </div>
      )}

      {inProgress && !trial.memory_passed_at && (
        <MemoryForm trial={trial} busy={busy} onSubmit={(score, setNo, note) => run(
          '기억의 시련 기록',
          () => grandmasterTrialRpc.recordMemory(supabase, trial.trial_id, score, setNo, note),
          (r) => r?.passed ? `기억의 시련 통과 (${score}/10). 학생에게 우편이 갔습니다.` : `기억의 시련 실패 (${score}/10). 다음 주에 재도전할 수 있습니다.`,
        )} />
      )}

      {inProgress && !trial.inscription_passed_at && (
        <InscriptionForm trial={trial} busy={busy} onPreview={(inscription) => { void openPreview(inscription); }} onSubmit={(checklist, inscription, note) => run(
          '각인 설계서 판정',
          () => grandmasterTrialRpc.reviewInscription(supabase, trial.trial_id, checklist, inscription, note),
          (r) => r?.passed ? '각인의 시련 통과. 학생에게 우편이 갔습니다.' : '반려했습니다. 반려 사유가 우편으로 전달되었습니다.',
        )} />
      )}

      {trial.status === 'PASSED' && (
        <RegisterAchievement trial={trial} busy={busy} onSubmit={(grade) => run(
          '새 업적 등록',
          () => grandmasterTrialRpc.registerAchievement(supabase, trial.trial_id, grade),
          (r) => `업적 ${r?.achievement_uid ?? ''} 등록 및 ${trial.student_name} 학생에게 1호 지급 완료.`,
        )} />
      )}

      <EventLog trial={trial} busy={busy}
        onVoid={(eventId, reason) => run('시도 무효화',
          () => grandmasterTrialRpc.correct(supabase, trial.trial_id, 'VOID_ATTEMPT', reason, eventId),
          () => '해당 시도를 무효로 했습니다. 이번 주에 다시 응시할 수 있습니다.')}
        onPassApex={(reason) => run('정점 통과 정정',
          () => grandmasterTrialRpc.correct(supabase, trial.trial_id, 'PASS_APEX', reason),
          () => '정점의 시련을 통과 처리했습니다.')}
      />

      {preview && (
        <GrandmasterAscension
          preview
          payload={preview.payload}
          perspective={preview.perspective}
          onPerspectiveChange={(perspective) => setPreview((p) => (p ? { ...p, perspective } : p))}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
}

function MemoryForm({ trial, busy, onSubmit }: {
  trial: TeacherGmTrial; busy: boolean; onSubmit: (score: number, setNo: number, note: string) => void;
}) {
  const used = new Set(trial.used_memory_sets ?? []);
  const firstFree = SET_NUMBERS.find((n) => !used.has(n)) ?? 1;
  const [setNo, setSetNo] = useState(firstFree);
  const [score, setScore] = useState<number | ''>('');
  const [note, setNote] = useState('');

  if (trial.memory_used_this_week) {
    return <div className="rounded-card-md border border-line bg-bg-deep p-3 text-sm font-bold text-white">① 기억의 시련: 이번 주 응시 완료 (다음 시련 주간에 재도전)</div>;
  }
  const valid = score !== '' && score >= 0 && score <= 10 && !used.has(setNo);
  return (
    <div className="space-y-2 rounded-card-md border border-line bg-bg-deep p-3">
      <div className="text-sm font-black text-white">① 기억의 시련 결과 기록 <span className="text-gold">(8점 이상 통과)</span></div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-bold text-white">세트
          <select value={setNo} onChange={(e) => setSetNo(Number(e.target.value))}
            className="ml-1 rounded-md border border-line bg-bg-card px-2 py-1 text-white">
            {SET_NUMBERS.map((n) => (
              <option key={n} value={n} disabled={used.has(n)}>{n}번{used.has(n) ? ' (사용함)' : ''}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-white">점수
          <input type="number" min={0} max={10} value={score}
            onChange={(e) => setScore(e.target.value === '' ? '' : Math.max(0, Math.min(10, Number(e.target.value))))}
            className="ml-1 w-16 rounded-md border border-line bg-bg-card px-2 py-1 text-white" />
          <span className="ml-1">/ 10</span>
        </label>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="메모 (선택)"
          className="min-w-[160px] flex-1 rounded-md border border-line bg-bg-card px-2 py-1 text-sm text-white placeholder:text-white/60" />
        <button disabled={!valid || busy}
          onClick={() => {
            if (score === '') return;
            if (!window.confirm(`${trial.student_name} · 세트 ${setNo}번 · ${score}점을 기록할까요? 이번 주 응시 1회가 사용됩니다.`)) return;
            onSubmit(score, setNo, note);
          }}
          className="rounded-md bg-gold px-3 py-1.5 text-sm font-black text-bg-deep disabled:opacity-40">
          기록
        </button>
      </div>
    </div>
  );
}

function InscriptionForm({ trial, busy, onSubmit, onPreview }: {
  trial: TeacherGmTrial; busy: boolean;
  onSubmit: (checklist: GmChecklist, inscription: GmInscription, note: string) => void;
  /** GM_ASCENSION_CINEMATIC_20261221 — 붙여 넣은 각인으로 전직 연출 미리보기 */
  onPreview?: (inscription: GmInscription) => void;
}) {
  const [raw, setRaw] = useState('');
  const [checklist, setChecklist] = useState<GmChecklist>({ clear: false, factual: false, repeatable: false, name_rule: false });
  const [note, setNote] = useState('');
  const parsed = useMemo(() => parseInscription(raw), [raw]);
  // GM_INSCRIPTION_DIRECT_INPUT_20261221 — 교사가 업적 이름·달성 조건을 직접 입력 (붙여넣기는 선택)
  const [achName, setAchName] = useState('');
  const [achCondition, setAchCondition] = useState('');
  const [achQuote, setAchQuote] = useState('');
  useEffect(() => {
    if (!parsed.value) return;
    setAchName(parsed.value.name);
    setAchCondition(parsed.value.condition);
    setAchQuote(parsed.value.origin_quote);
  }, [parsed.value]);
  const inscription: GmInscription | null = achName.trim() || achCondition.trim()
    ? {
        ...(parsed.value ?? {}),
        name: stripBrackets(achName),
        condition: achCondition.trim(),
        origin_quote: achQuote.trim(),
      }
    : null;
  const inscriptionComplete = !!(inscription && inscription.name && inscription.condition);
  const nameHasStudent = inscription
    ? [trial.student_name, trial.student_name.slice(1)].some((n) => n.length >= 2 && inscription.name.includes(n))
    : false;
  const allChecked = Object.values(checklist).every(Boolean);

  if (trial.inscription_used_this_week) {
    return <div className="rounded-card-md border border-line bg-bg-deep p-3 text-sm font-bold text-white">② 각인의 시련: 이번 주 판정 완료 (다음 시련 주간에 재제출)</div>;
  }
  return (
    <div className="space-y-2 rounded-card-md border border-line bg-bg-deep p-3">
      <div className="text-sm font-black text-white">② 각인 설계서 판정 <span className="text-gold">(4개 모두 체크해야 통과 · 반려하면 이번 주 실패)</span></div>
      {/* GM_INSCRIPTION_DIRECT_INPUT_20261221 — 직접 입력 */}
      <div className="grid gap-2">
        <label className="grid gap-1 text-xs font-black text-gold">
          업적 이름 <span className="font-bold text-text-primary">(학생 이름은 넣지 않습니다 · 「」는 자동으로 붙습니다)</span>
          <input value={achName} onChange={(e) => setAchName(e.target.value)}
            placeholder={"예: 꺾이지 않는 정점"}
            className="w-full rounded-md border border-line bg-bg-card px-2 py-1.5 text-sm font-bold text-white placeholder:text-white/50" />
          {achName.trim() && nameHasStudent && (
            <span className="text-xs font-bold text-danger">업적 이름에 학생 이름이 들어 있습니다. 이름을 빼고 적어 주세요</span>
          )}
        </label>
        <label className="grid gap-1 text-xs font-black text-gold">
          달성 조건
          <textarea value={achCondition} onChange={(e) => setAchCondition(e.target.value)} rows={2}
            placeholder="예: 정점의 시련을 공동 1위 없이 단독 1위로 통과한다"
            className="w-full rounded-md border border-line bg-bg-card px-2 py-1.5 text-sm font-bold text-white placeholder:text-white/50" />
        </label>
        <label className="grid gap-1 text-xs font-black text-gold">
          한 문장 <span className="font-bold text-text-primary">(선택 · 업적과 전직 연출에 함께 새겨집니다 · 비워도 됩니다)</span>
          <input value={achQuote} onChange={(e) => setAchQuote(e.target.value)}
            placeholder="예: 포기하지 않으면 정점은 반드시 다시 찾아온다"
            className="w-full rounded-md border border-line bg-bg-card px-2 py-1.5 text-sm font-bold text-white placeholder:text-white/50" />
        </label>
        {onPreview && inscriptionComplete && inscription && (
          <button type="button" onClick={() => onPreview(inscription)}
            className="justify-self-start rounded-md border border-gold/70 bg-gold/15 px-3 py-1.5 text-sm font-black text-gold">
            🌌 이 각인으로 전직 연출 미리보기
          </button>
        )}
        <details className="rounded-md border border-line/60 bg-bg-card/60 p-2">
          <summary className="cursor-pointer text-xs font-bold text-text-primary">각인 설계서 「교사 패널용 복사」 붙여 넣기 (선택 · 붙여 넣으면 위 칸이 자동으로 채워집니다)</summary>
          <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={3}
            placeholder='각인 설계서 화면의 「교사 패널용 복사」 결과를 붙여 넣기 ({"name": ...})'
            className="mt-2 w-full rounded-md border border-line bg-bg-card p-2 font-mono text-xs text-white placeholder:text-white/60" />
          {parsed.error && <div className="text-xs font-bold text-danger">{parsed.error}</div>}
          {parsed.value?.record && <div className="text-xs text-white"><b className="text-gold">기록 근거</b> {parsed.value.record}</div>}
          {parsed.value?.verify && <div className="text-xs text-white"><b className="text-gold">확인 방법</b> {parsed.value.verify}</div>}
          {parsed.value?.why && <div className="text-xs text-white"><b className="text-gold">이 업적을 남기는 이유</b> {parsed.value.why}</div>}
        </details>
      </div>
      <div className="grid gap-1">
        {CHECK_ITEMS.map((item) => (
          <label key={item.key} className="flex items-center gap-2 text-sm font-bold text-white">
            <input type="checkbox" checked={checklist[item.key]}
              onChange={(e) => setChecklist((c) => ({ ...c, [item.key]: e.target.checked }))} />
            {item.label}
          </label>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="반려 사유 (반려할 때 학생 우편에 그대로 들어갑니다)"
        className="w-full rounded-md border border-line bg-bg-card px-2 py-1 text-sm text-white placeholder:text-white/60" />
      <div className="flex flex-wrap gap-2">
        {/* GM_INSCRIPTION_NAME_RULE_20261221 — 학생 이름이 들어 있어도 교사 판단으로 통과 가능 (경고 문구만 표시) */}
        <button disabled={busy || !inscriptionComplete || !allChecked}
          onClick={() => {
            if (!inscription || !inscriptionComplete) return;
            const nameWarn = nameHasStudent ? '\n\n※ 업적 이름에 학생 이름이 들어 있습니다.' : '';
            if (!window.confirm(`「${inscription.name}」 각인 설계서를 통과 처리할까요?\n\n달성 조건: ${inscription.condition}${nameWarn}`)) return;
            onSubmit(checklist, inscription, note);
          }}
          className="rounded-md bg-success px-3 py-1.5 text-sm font-black text-bg-deep disabled:opacity-40">
          통과
        </button>
        <button disabled={busy || allChecked || !note.trim()}
          onClick={() => {
            if (!window.confirm('반려하면 이번 시련 주간의 각인의 시련은 실패로 기록됩니다. 진행할까요?')) return;
            onSubmit(checklist, inscription ?? { name: '', condition: '', origin_quote: '' }, note);
          }}
          className="rounded-md bg-danger px-3 py-1.5 text-sm font-black text-white disabled:opacity-40">
          반려
        </button>
        <span className="self-center text-2xs font-bold text-gold">반려는 체크 항목이 하나 이상 비어 있고 사유가 있을 때만 가능합니다.</span>
      </div>
    </div>
  );
}

function RegisterAchievement({ trial, busy, onSubmit }: {
  trial: TeacherGmTrial; busy: boolean; onSubmit: (grade: GmAchievementGrade) => void;
}) {
  const [grade, setGrade] = useState<GmAchievementGrade>('초월');
  if (trial.created_achievement_id) {
    return <div className="rounded-card-md border border-success/60 bg-success/15 p-3 text-sm font-bold text-white">
      새 업적 「{trial.inscription?.name}」 등록 완료 (업적 ID {trial.created_achievement_id})
    </div>;
  }
  return (
    <div className="space-y-2 rounded-card-md border border-gold/60 bg-bg-deep p-3">
      <div className="text-sm font-black text-white">새 업적 등록 · 「{trial.inscription?.name ?? '—'}」</div>
      <div className="text-xs font-bold text-text-primary">조건: {trial.inscription?.condition ?? '—'}</div>
      <div className="flex items-center gap-2">
        <select value={grade} onChange={(e) => setGrade(e.target.value as GmAchievementGrade)}
          className="rounded-md border border-line bg-bg-card px-2 py-1 text-white">
          {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <button disabled={busy}
          onClick={() => { if (window.confirm(`「${trial.inscription?.name}」을 ${grade} 등급으로 등록하고 ${trial.student_name} 학생에게 1호로 지급할까요?`)) onSubmit(grade); }}
          className="rounded-md bg-gold px-3 py-1.5 text-sm font-black text-bg-deep disabled:opacity-40">
          등록 + 1호 지급
        </button>
      </div>
    </div>
  );
}

function eventSummary(e: GmTrialEvent): string {
  const d = (e.detail ?? {}) as Record<string, any>;
  if (e.type === 'MEMORY_ATTEMPT') return `세트 ${e.set_no}번 · ${e.score}/10${d.note ? ` · ${d.note}` : ''}`;
  if (e.type === 'INSCRIPTION_REVIEW') return d.note ? `사유: ${d.note}` : '';
  if (e.type === 'APEX_REACHED') return d.weekly_delta != null ? `최근 7일 +${formatNumber(Number(d.weekly_delta))} BV` : '';
  if (e.type === 'TEACHER_CORRECTION') return `${d.action === 'VOID_ATTEMPT' ? '시도 무효' : '정점 통과'} · ${d.reason ?? ''}`;
  if (e.type === 'ACHIEVEMENT_REGISTERED') return `${d.uid ?? ''} · ${d.grade ?? ''}`;
  return '';
}

function EventLog({ trial, busy, onVoid, onPassApex }: {
  trial: TeacherGmTrial; busy: boolean;
  onVoid: (eventId: number, reason: string) => void;
  onPassApex: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const voided = new Set(
    trial.events
      .filter((e) => e.type === 'TEACHER_CORRECTION' && (e.detail as any)?.action === 'VOID_ATTEMPT')
      .map((e) => Number((e.detail as any)?.voided_event_id)),
  );
  const inProgress = trial.status === 'IN_PROGRESS';

  return (
    <div className="rounded-card-md border border-line bg-bg-deep">
      <button onClick={() => setOpen((v) => !v)} className="w-full px-3 py-2 text-left text-sm font-black text-white">
        {open ? '▾' : '▸'} 기록 · 정정 ({trial.events.length})
      </button>
      {open && (
        <div className="space-y-1 border-t border-line p-3">
          {trial.events.map((e) => {
            const canVoid = inProgress && (e.type === 'MEMORY_ATTEMPT' || e.type === 'INSCRIPTION_REVIEW')
              && e.result === 'FAIL' && !voided.has(e.id);
            return (
              <div key={e.id} className="flex flex-wrap items-center gap-2 text-xs text-white">
                <span className="font-bold text-gold">{formatDateTime(e.created_at)}</span>
                {e.week_no != null && <span className="font-bold">{e.week_no}주차</span>}
                <span className="font-black">{EVENT_LABEL[e.type] ?? e.type}</span>
                {e.result && <span className={cn('font-black', e.result === 'PASS' ? 'text-success' : 'text-danger')}>{e.result === 'PASS' ? '통과' : '실패'}</span>}
                <span>{eventSummary(e)}</span>
                {voided.has(e.id) && <span className="font-black text-gold">(무효 처리됨)</span>}
                {canVoid && (
                  <button disabled={busy}
                    onClick={() => {
                      const reason = window.prompt('이 시도를 무효로 하는 사유 (예: 점수 입력 실수)');
                      if (reason && reason.trim()) onVoid(e.id, reason.trim());
                    }}
                    className="rounded border border-gold/60 px-1.5 py-0.5 font-black text-gold disabled:opacity-40">
                    무효로
                  </button>
                )}
              </div>
            );
          })}
          {inProgress && !trial.apex_passed_at && (
            <button disabled={busy}
              onClick={() => {
                const reason = window.prompt('정점의 시련을 직접 통과 처리하는 근거 (예: 12/10 09:12 랭킹 화면 캡처로 1위 확인)');
                if (reason && reason.trim()) onPassApex(reason.trim());
              }}
              className="mt-2 rounded-md border border-gold/60 px-2.5 py-1 text-xs font-black text-gold disabled:opacity-40">
              정점의 시련 수동 통과 (자동 판정이 놓쳤을 때만)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// GM_ASCENSION_VOICE_20261222 — 찬가 목소리 버전 고르기 (학생마다)
//  고르지 않으면 전직 순서대로: 7번째 중후한 남성 → 8번째 젊은 기사왕 → 9번째 여신 → 10번째 자애로운 여성
// =====================================================================
function GmVoicePicker({ trialId }: { trialId: number }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['gm-ascension-voice', trialId],
    queryFn: () => grandmasterTrialRpc.teacherPreviewAscension(supabase, trialId),
    staleTime: 30_000,
  });
  const current = query.data?.voice ?? null;
  const chosen = query.data?.voice_chosen ?? false;
  const choose = async (value: string) => {
    setSaving(true);
    setError(null);
    try {
      await grandmasterTrialRpc.setAscensionVoice(supabase, trialId, value === 'auto' ? null : (value as GmAscensionVoice));
      await queryClient.invalidateQueries({ queryKey: ['gm-ascension-voice', trialId] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-black text-gold">🎙 찬가 목소리</span>
      <select
        className="rounded-md border border-gold/50 bg-black/40 px-2 py-1 text-sm font-bold text-text-primary disabled:opacity-40"
        disabled={saving || query.isLoading}
        value={chosen && current ? current : 'auto'}
        onChange={(e) => { void choose(e.target.value); }}
      >
        <option value="auto">
          순서대로 자동{!chosen && current ? ` (지금: ${GM_ASCENSION_VOICES.find((v) => v.id === current)?.label ?? current})` : ''}
        </option>
        {GM_ASCENSION_VOICES.map((v) => (
          <option key={v.id} value={v.id}>{v.label}</option>
        ))}
      </select>
      <span className="text-2xs font-bold text-text-primary">목소리마다 찬가 문구도 조금씩 다릅니다. 고른 뒤 미리보기로 확인하세요.</span>
      {error && <span className="text-2xs font-bold text-red-300">저장 실패: {error}</span>}
    </div>
  );
}

// =====================================================================
// GM_ASCENSION_VOICE_20261223 — 미리보기 전용: 이 학생이 N번째로 전직한다고 가정한 연출 정보
//  · 아직 전직하지 않은 앞 회차의 별은 '여덟 번째 별'처럼 이름 대신 회차로 채운다
//  · 목소리는 교사가 따로 고르지 않았으면 그 회차의 전용 목소리 (8 여신 · 9 기사왕 · 10 고독한 검사)
// =====================================================================
const ORDINAL_KO: Record<number, string> = { 7: '일곱', 8: '여덟', 9: '아홉', 10: '열' };
function simulateAscensionOrdinal(payload: GmAscensionPayload, ordinal: number): GmAscensionPayload {
  const year = payload.year ?? new Date().getFullYear();
  const lineage = payload.lineage.filter((e) => (e.order ?? 0) < ordinal);
  const have = new Set(lineage.map((e) => e.order));
  for (let order = 7; order < ordinal; order++) {
    if (!have.has(order)) lineage.push({ order, name: `${ORDINAL_KO[order] ?? order} 번째 별`, year, date: null });
  }
  lineage.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return {
    ...payload,
    ordinal,
    lineage,
    voice: payload.voice_chosen && payload.voice ? payload.voice : defaultVoiceForOrdinal(ordinal),
  };
}
