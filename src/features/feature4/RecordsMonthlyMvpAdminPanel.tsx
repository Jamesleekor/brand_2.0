import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { useClassroomId } from '@/stores/auth_store';
import { recordsMvpAdminRpc, type MvpAdminBoard, type MvpAdminRow } from '@/lib/rpc/records_mvp_admin_rpc';

const MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// 전시 색상은 기록실 MVP 전시관(RecordsMonthlyMvpPanel)의 MVP_ARCHIVE_THEMES 와 짝을 이룬다.
const THEMES = [
  { key: 'DAWN_CALLER', label: '새벽 푸른빛 (3월)', color: '#88BFFF' },
  { key: 'EMBER_CORE', label: '불씨 주황 (4월)', color: '#FF9A45' },
  { key: 'BLOOM_POTENTIAL', label: '개화 붉은빛 (5월)', color: '#C94F61' },
  { key: 'PATHFINDER_TIDE', label: '대항해 파랑 (6월)', color: '#3B8FD8' },
  { key: 'PROCESSION_LINK', label: '달빛 청동 (7월)', color: '#D09B56' },
  { key: 'AURORA_REBIRTH', label: '여명 상아·초록 (9월)', color: '#B6D8C4' },
  { key: 'PROVEN_TRUST', label: '신뢰의 금빛 (10월)', color: '#F6C675' },
  { key: 'GOLDEN_DRAGON', label: '황금룡 보라·금 (11월)', color: '#F6CD77' },
] as const;

type FormState = {
  monthNo: number | null;
  winnerId: number | null;
  rivals: Array<number | null>;
  title: string;
  theme: string;
  portraitUrl: string;
};

const EMPTY_FORM: FormState = { monthNo: null, winnerId: null, rivals: [null, null, null, null, null], title: '', theme: '', portraitUrl: '' };

const metaText = (row: MvpAdminRow, key: string) => {
  const value = row.metadata?.[key];
  return typeof value === 'string' ? value : '';
};

const messageOf = (error: unknown) =>
  error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '알 수 없는 오류가 발생했습니다.';

function formFromRow(row: MvpAdminRow, students: MvpAdminBoard['students']): FormState {
  const idOf = (name: string) => students.find((s) => s.name === name)?.id ?? null;
  const order = Array.isArray(row.metadata?.rival_order)
    ? (row.metadata.rival_order as unknown[]).filter((v): v is string => typeof v === 'string')
    : row.finalists.filter((name) => name !== row.winner_name);
  return {
    monthNo: row.month_no,
    winnerId: idOf(row.winner_name),
    rivals: [0, 1, 2, 3, 4].map((i) => (order[i] ? idOf(order[i]) : null)),
    title: metaText(row, 'incarnation_title'),
    theme: metaText(row, 'incarnation_theme'),
    portraitUrl: metaText(row, 'portrait_url') || metaText(row, 'image_url') || metaText(row, 'mvp_portrait_url'),
  };
}

export function RecordsMonthlyMvpAdminPanel() {
  const classroomId = useClassroomId();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  const q = useQuery({
    queryKey: ['records', 'mvp-admin', classroomId],
    enabled: !!classroomId,
    queryFn: () => recordsMvpAdminRpc.board(supabase),
  });

  const onSaved = async (board: MvpAdminBoard, message: string) => {
    queryClient.setQueryData(['records', 'mvp-admin', classroomId], board);
    setNotice(message);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['f4d-monthly-mvp-archive'] }),
      queryClient.invalidateQueries({ queryKey: ['f4d-hall-of-glory'] }),
    ]);
  };

  const saveM = useMutation({
    mutationFn: (value: FormState) =>
      recordsMvpAdminRpc.save(supabase, {
        monthNo: value.monthNo!,
        winnerStudentId: value.winnerId!,
        rivalStudentIds: value.rivals.filter((id): id is number => id !== null),
        incarnationTitle: value.title.trim(),
        incarnationTheme: value.theme,
        portraitUrl: value.portraitUrl.trim(),
      }),
    onSuccess: async (board, value) => {
      setForm(EMPTY_FORM);
      await onSaved(board, `${value.monthNo}월 MVP를 기록실에 전시했어요.`);
    },
  });

  const hideM = useMutation({
    mutationFn: (monthNo: number) => recordsMvpAdminRpc.hide(supabase, monthNo),
    onSuccess: (board, monthNo) => onSaved(board, `${monthNo}월 MVP를 전시에서 내렸어요. 다시 등록하면 전시됩니다.`),
  });

  const board = q.data;
  const busy = saveM.isPending || hideM.isPending;
  const patch = (next: Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...next }));
    setNotice(null);
    saveM.reset();
    if ('portraitUrl' in next) setPreviewFailed(false);
  };
  const nameOf = (id: number | null) => board?.students.find((s) => s.id === id)?.name ?? '';
  const rowOf = (monthNo: number | null) => board?.rows.find((row) => row.month_no === monthNo) ?? null;
  const selectedRow = rowOf(form.monthNo);

  const missing = !form.monthNo ? '달을 선택해 주세요.'
    : !form.winnerId ? 'MVP 학생을 선택해 주세요.'
    : !form.title.trim() ? '화신 이름을 입력해 주세요.'
    : !form.theme ? '전시 색상을 선택해 주세요.'
    : null;

  const chooseMonth = (monthNo: number | null) => {
    const row = rowOf(monthNo);
    if (row && board) { patch(formFromRow(row, board.students)); return; }
    patch({ ...EMPTY_FORM, monthNo });
  };

  const submit = () => {
    if (missing || !board) return;
    const rivals = form.rivals.filter((id): id is number => id !== null).map(nameOf);
    const text = [
      `${board.school_year}년 ${form.monthNo}월 MVP: ${nameOf(form.winnerId)} 「${form.title.trim()}」`,
      `본선 진출: ${rivals.length ? rivals.join(', ') : '없음'}`,
      selectedRow ? `지금 저장된 ${selectedRow.winner_name} 학생의 기록을 바꿉니다.` : '',
      '',
      '저장하면 학생 기록실에 바로 공개됩니다. 진행할까요?',
    ].filter((line, index) => line !== '' || index === 3).join('\n');
    if (window.confirm(text)) saveM.mutate(form);
  };

  return (
    <section className="glass-card p-4 text-amber-50">
      <div className="text-2xs font-black tracking-[0.14em] text-gold">MONTHLY MVP</div>
      <h2 className="mt-1 font-display text-lg">👑 월간 MVP 등록</h2>
      <p className="mt-1 text-xs font-bold leading-5 text-amber-100">
        저장하면 학생 기록실의 MVP 전시관에 <b className="text-gold">바로 공개</b>됩니다. 시상식이 끝난 뒤 등록해 주세요.
        &lsquo;최다 MVP 후보&rsquo;와 &lsquo;최초 MVP 3회&rsquo; 기록도 함께 갱신됩니다.
      </p>

      {q.isLoading ? <p className="py-6 text-center text-xs font-bold text-amber-100">불러오는 중…</p>
        : q.isError || !board ? (
          <div className="mt-3 rounded-card-md border border-danger/40 bg-danger/10 p-3 text-xs font-bold text-rose-100">
            {messageOf(q.error)}
            <button type="button" onClick={() => void q.refetch()} className="ml-3 font-black text-gold hover:underline">다시 불러오기</button>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 xl:grid-cols-[1.15fr_1fr]">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="달">
                  <select className="input-field w-full" value={form.monthNo ?? ''} disabled={busy}
                    onChange={(e) => chooseMonth(e.target.value ? Number(e.target.value) : null)}>
                    <option value="">선택</option>
                    {MONTHS.map((m) => {
                      const row = rowOf(m);
                      return <option key={m} value={m}>{board.school_year}년 {m}월{row ? (row.status === 'ACTIVE' ? ` · 전시 중 (${row.winner_name})` : ' · 내려둔 기록') : ''}</option>;
                    })}
                  </select>
                </Field>
                <Field label="월간 MVP">
                  <StudentSelect students={board.students} value={form.winnerId} disabled={busy} exclude={form.rivals}
                    onChange={(id) => patch({ winnerId: id })} />
                </Field>
              </div>

              <Field label="본선 진출자 (MVP 제외, 전시 순서대로 5명까지)">
                <div className="grid gap-2 sm:grid-cols-3">
                  {form.rivals.map((id, index) => (
                    <StudentSelect key={index} students={board.students} value={id} disabled={busy}
                      exclude={[form.winnerId, ...form.rivals.filter((_, i) => i !== index)]}
                      onChange={(next) => patch({ rivals: form.rivals.map((r, i) => (i === index ? next : r)) })} />
                  ))}
                </div>
              </Field>

              <Field label="화신 이름">
                <input className="input-field w-full" maxLength={30} value={form.title} disabled={busy}
                  placeholder="예: 한계를 넘은 자" onChange={(e) => patch({ title: e.target.value })} />
              </Field>

              <Field label="전시 색상">
                <div className="grid gap-2 sm:grid-cols-2">
                  {THEMES.map((theme) => (
                    <button key={theme.key} type="button" disabled={busy} aria-pressed={form.theme === theme.key}
                      onClick={() => patch({ theme: theme.key })}
                      className={`flex items-center gap-2 rounded-card-md border px-3 py-2 text-left text-xs font-bold ${form.theme === theme.key ? 'border-gold bg-gold/15 text-gold' : 'border-line bg-bg-deep text-amber-50'}`}>
                      <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full" style={{ background: theme.color }} />
                      {theme.label}
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="초상화 이미지 주소 (비워 두면 초상화 없이 전시)">
                <input className="input-field w-full" value={form.portraitUrl} disabled={busy}
                  placeholder="https://…" onChange={(e) => patch({ portraitUrl: e.target.value })} />
                <button type="button" disabled={busy || !form.monthNo} className="mt-2 text-xs font-black text-gold hover:underline disabled:opacity-40"
                  onClick={() => patch({ portraitUrl: `https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/mvp/All-Time-MVP-Winners/${board.school_year}-${MONTH_NAMES[form.monthNo! - 1]}-MVP.webp` })}>
                  brand-assets 기본 주소 넣기
                </button>
              </Field>
              {form.portraitUrl.trim().startsWith('https://') && (previewFailed
                ? <p className="text-xs font-bold text-rose-200">이 주소에서 이미지를 불러오지 못했습니다. 파일을 올렸는지, 주소가 맞는지 확인해 주세요.</p>
                : <img key={form.portraitUrl} src={form.portraitUrl.trim()} alt="초상화 미리보기" onError={() => setPreviewFailed(true)}
                    className="h-56 w-44 rounded-card-md border border-line object-cover" />)}

              {saveM.isError && <p role="alert" className="text-xs font-bold text-rose-200">저장하지 못했습니다: {messageOf(saveM.error)}</p>}
              {notice && <p role="status" className="text-xs font-bold text-emerald-200">{notice}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn-primary" disabled={busy || missing !== null} onClick={submit}>
                  {saveM.isPending ? '저장 중…' : selectedRow ? '수정해서 전시' : '등록하고 전시'}
                </button>
                {form.monthNo !== null && <button type="button" className="btn-secondary" disabled={busy} onClick={() => patch(EMPTY_FORM)}>입력 비우기</button>}
                {form.monthNo !== null && missing && <span className="text-xs font-bold text-amber-100">{missing}</span>}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-black text-amber-50">{board.school_year}년 등록 현황</h3>
              {!board.rows.length ? <p className="mt-2 text-xs font-bold text-amber-100">아직 등록된 MVP가 없습니다.</p> : (
                <ul className="mt-2 space-y-2">
                  {board.rows.map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-3 rounded-card-md border border-line bg-bg-deep p-3">
                      <div className="min-w-0">
                        <div className="text-2xs font-black text-gold">{row.period_label}{row.status === 'ARCHIVED' ? ' · 내려둔 기록' : ''}</div>
                        <div className="mt-0.5 text-sm font-extrabold text-amber-50">{row.winner_name}{metaText(row, 'incarnation_title') && ` 「${metaText(row, 'incarnation_title')}」`}</div>
                        <div className="mt-0.5 text-2xs font-bold text-amber-100">본선: {row.finalists.filter((n) => n !== row.winner_name).join(', ') || '없음'}</div>
                      </div>
                      <div className="flex shrink-0 gap-3 text-xs font-black">
                        <button type="button" disabled={busy} className="text-gold disabled:opacity-40" onClick={() => chooseMonth(row.month_no)}>수정</button>
                        {row.status === 'ACTIVE' && <button type="button" disabled={busy} className="text-danger disabled:opacity-40"
                          onClick={() => { if (window.confirm(`${row.period_label} MVP(${row.winner_name}) 기록을 학생 기록실에서 내릴까요?`)) { setNotice(null); hideM.mutate(row.month_no); } }}>내리기</button>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {hideM.isError && <p role="alert" className="mt-2 text-xs font-bold text-rose-200">내리지 못했습니다: {messageOf(hideM.error)}</p>}
            </div>
          </div>
        )}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-black text-amber-100">{label}</div>
      {children}
    </div>
  );
}

function StudentSelect({ students, value, exclude, disabled, onChange }: {
  students: MvpAdminBoard['students'];
  value: number | null;
  exclude: Array<number | null>;
  disabled: boolean;
  onChange: (id: number | null) => void;
}) {
  return (
    <select className="input-field w-full" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">선택</option>
      {students.filter((s) => !exclude.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
