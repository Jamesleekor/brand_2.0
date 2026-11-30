import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { homeworkRpc } from '@/lib/rpc/homework_check_rpc';

const number = (value: number) => value.toLocaleString('ko-KR');
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export default function HomeworkPenaltyPanel({ dueOn, onBusyChange }: { dueOn: string; onBusyChange: (busy: boolean) => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const previewQ = useQuery({
    queryKey: ['homework-penalty-preview', dueOn],
    queryFn: () => homeworkRpc.penaltyPreview(supabase, dueOn),
    staleTime: 0, refetchOnWindowFocus: true,
  });
  const data = previewQ.data;
  const finalize = async () => {
    if (busy || !data?.ready || data.finalized) return;
    const warning = data.first_finalization ? '\n이 날짜부터 연속 미제출을 계산합니다. 이전 날짜는 소급 차감하지 않습니다.' : '';
    if (!window.confirm(`${dueOn}의 과제 ${data.task_count}건을 최종 확정할까요?\n미제출 ${data.missing_students}명 · 총 ${number(data.total_penalty)} BV / ${number(data.total_penalty)} GOLD 부과${warning}\n확정 후 이 날짜의 검사 결과는 수정·반려할 수 없습니다.`)) return;
    setBusy(true); onBusyChange(true); setNotice(null);
    try {
      const receipt = await homeworkRpc.finalizeDay(supabase, dueOn, data.fingerprint);
      qc.setQueryData(['homework-penalty-preview', dueOn], receipt);
      setNotice({ error: false, text: '최종 확정과 페널티 처리가 완료되었습니다. 거래 내역과 미납 기록에 반영했습니다.' });
      await qc.invalidateQueries();
    } catch (error) {
      setNotice({ error: true, text: message(error) });
      await previewQ.refetch();
    } finally { setBusy(false); onBusyChange(false); }
  };

  return <section className="rounded-card-lg border border-gold/35 bg-bg-card p-3 sm:p-4 space-y-3" aria-label="운영국 최종 확정">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-sm font-black text-gold flex items-center gap-1.5"><ShieldCheck size={16} />{dueOn} 최종 확인</h2>
        <p className="mt-1 text-xs text-amber-100">완료·지연완료·면제는 차감 없음 · 미제출은 연속 일수 × 500 BV·GOLD</p>
      </div>
      <button type="button" className="btn-primary text-xs px-4 py-2 disabled:opacity-40" disabled={busy || previewQ.isFetching || !data?.ready || data.finalized || previewQ.isError}
        onClick={() => void finalize()}>{busy ? '확정 및 차감 처리 중…' : data?.finalized ? '✓ 최종 확정 완료' : '최종 확정 및 페널티 부여'}</button>
    </div>
    <p className="text-xs text-amber-100">과제가 있는 날짜를 이어서 계산합니다. 같은 날 여러 과제를 미제출해도 하루 한 번 부과하며, 완료·지연완료·면제로만 기록된 날은 연속 일수가 초기화됩니다.</p>
    {previewQ.isLoading && <p className="text-xs text-amber-100" role="status">학생별 페널티를 계산하고 있습니다…</p>}
    {previewQ.isError && <div role="alert" className="text-xs text-danger">차감 미리보기 오류: {message(previewQ.error)} <button type="button" className="underline" onClick={() => void previewQ.refetch()}>다시 조회</button></div>}
    {notice && <p role={notice.error ? 'alert' : 'status'} className={`text-xs font-bold ${notice.error ? 'text-danger' : 'text-success'}`}>{notice.text}</p>}
    {data && <>
      {data.first_finalization && !data.finalized && <p className="text-xs text-warning">첫 확정 날짜입니다. 이 날짜부터 계산하며 이전 기록은 소급 차감하지 않습니다.</p>}
      {data.blocked_reason && <p className="text-xs font-bold text-warning">{data.blocked_reason}</p>}
      <div className="text-xs text-amber-100">과제 {data.task_count}건 · 미제출 {data.missing_students}명 · {data.finalized ? '확정 부과액' : '예상 부과액'} <b className="text-gold">{number(data.total_penalty)} BV / {number(data.total_penalty)} GOLD</b></div>
      {data.missing_students > 0 && <div className="overflow-x-auto"><table className="w-full text-xs text-left text-amber-100">
        <thead><tr className="border-b border-line"><th className="py-2 pr-3">학생</th><th className="py-2 pr-3">연속 미제출</th><th className="py-2 pr-3">BV 부과</th><th className="py-2">GOLD 부과</th></tr></thead>
        <tbody>{data.students.filter(row => row.result === 'MISSING').map(row => <tr key={row.student_id} className="border-b border-line/50">
          <td className="py-2 pr-3 font-bold text-white">{row.student_name}</td><td className="py-2 pr-3">{row.missing_streak}일</td>
          <td className="py-2 pr-3 text-danger">−{number(row.penalty_amount)}{row.bv_details && row.bv_details.outstanding_amount > 0 && <span className="block text-warning">미납 {number(row.bv_details.outstanding_amount)}</span>}</td>
          <td className="py-2 text-danger">−{number(row.penalty_amount)}{row.gold_details && row.gold_details.outstanding_amount > 0 && <span className="block text-warning">미납 {number(row.gold_details.outstanding_amount)}</span>}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="text-xs text-amber-100">잔액이 부족하거나 골드가 예약되어 있으면 가능한 금액을 차감하고 나머지는 기존 미납 관리에 기록합니다.</p>
      {data.finalized_at && <p className="text-xs text-success">확정 시각: {new Date(data.finalized_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · 같은 날짜는 중복 차감되지 않습니다.</p>}
    </>}
  </section>;
}
