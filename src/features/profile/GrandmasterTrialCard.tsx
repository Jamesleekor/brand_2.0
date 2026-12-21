// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터의 시련 현황 (학생 본인에게만 보임)
// 2026-12-07
// =====================================================================
import type { MyGmTrial } from '@/lib/rpc/grandmaster_trial_rpc';
import { formatDateTime, formatDelta, formatNumber } from '@/lib/utils/format';
import { cn } from '@/lib/utils/cn';

function daysLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

function TrialRow({
  no, name, passed, usedThisWeek, detail,
}: { no: string; name: string; passed: boolean; usedThisWeek?: boolean; detail?: string }) {
  const state = passed ? '통과' : usedThisWeek ? '이번 주 도전 완료' : '도전 가능';
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-t border-line first:border-t-0">
      <div className="min-w-0">
        <div className="text-sm font-extrabold text-text-primary">{no} {name}</div>
        {detail && <div className="text-2xs font-bold text-gold mt-0.5">{detail}</div>}
      </div>
      <span
        className={cn(
          'shrink-0 px-2.5 py-1 rounded-pill text-2xs font-black border',
          passed ? 'bg-success/20 border-success/60 text-success'
            : usedThisWeek ? 'bg-bg-deep border-line text-text-primary'
            : 'bg-gold/15 border-gold/60 text-gold',
        )}
      >
        {passed ? '✓ ' : ''}{state}
      </span>
    </div>
  );
}

// 정점의 시련: 최근 7일 +3,000 BV 이상이면서 반 1위일 때 통과 (2026-12-17)
function apexDetail(trial: MyGmTrial): string {
  const min = trial.apex_min_delta ?? 3000;
  const mine = trial.my_weekly_delta;
  const base = `내 최근 7일 ${formatDelta(mine)} BV · +${formatNumber(min)} 이상 & 1위면 통과`;
  if (trial.is_top_now && mine >= min) return `${base} · 지금 1위!`;
  return base;
}

export function GrandmasterTrialCard({ trial }: { trial: MyGmTrial }) {
  if (trial.status === 'PASSED') {
    return (
      <div className="bg-bg-card backdrop-blur-card border border-gold/60 rounded-card-lg p-4 text-center">
        <div className="text-2xs font-black text-gold tracking-wider">그랜드마스터의 시련</div>
        <div className="mt-1 text-lg font-extrabold text-text-primary">세 개의 시련을 모두 넘었습니다</div>
        {trial.promoted_at && (
          <div className="mt-1 text-xs font-bold text-gold">전직 {formatDateTime(trial.promoted_at)}</div>
        )}
      </div>
    );
  }
  if (trial.status === 'FAILED_FINAL') {
    return (
      <div className="bg-bg-card backdrop-blur-card border border-line rounded-card-lg p-4 text-center">
        <div className="text-2xs font-black text-gold tracking-wider">그랜드마스터의 시련</div>
        <div className="mt-1 text-base font-extrabold text-text-primary">「천상의 마스터」로 이야기가 마무리되었습니다</div>
      </div>
    );
  }

  const passedCount = [trial.memory_passed, trial.inscription_passed, trial.apex_passed].filter(Boolean).length;
  return (
    <div className="bg-bg-card backdrop-blur-card border border-gold/50 rounded-card-lg p-4">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <div className="text-2xs font-black text-gold tracking-wider">그랜드마스터의 시련</div>
          <div className="text-base font-extrabold text-text-primary">{trial.week_no}주차 · {passedCount}/3 통과</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-black text-gold leading-none">D-{daysLeft(trial.deadline_at)}</div>
          <div className="text-2xs font-bold text-text-primary mt-1">12월 31일 23:59 마감</div>
        </div>
      </div>
      <div className="text-2xs font-bold text-text-primary mb-2">
        이번 시련 주간 끝: {formatDateTime(trial.week_end)}
      </div>
      {/* GM_MANUAL_PROMOTION_20261221 — 세 시련 통과 후 전직 의식 대기 */}
      {passedCount === 3 && (
        <div className="mb-2 rounded-card-md border border-gold bg-gold/15 p-2.5 text-center">
          <div className="text-sm font-black text-gold">세 개의 시련을 모두 넘었습니다</div>
          <div className="mt-0.5 text-2xs font-bold text-text-primary">전직의 의식을 기다리는 중입니다. 이 세계가 곧 당신의 이름을 부릅니다.</div>
        </div>
      )}
      <TrialRow no="①" name="기억의 시련" passed={trial.memory_passed} usedThisWeek={trial.memory_used_this_week}
        detail={!trial.memory_passed && !trial.memory_used_this_week ? '응시는 선생님께 신청하세요' : undefined} />
      <TrialRow no="②" name="각인의 시련" passed={trial.inscription_passed} usedThisWeek={trial.inscription_used_this_week}
        detail={!trial.inscription_passed && !trial.inscription_used_this_week ? '각인 설계서를 선생님께 제출하세요' : undefined} />
      <TrialRow no="③" name="정점의 시련" passed={trial.apex_passed}
        detail={!trial.apex_passed ? apexDetail(trial) : undefined} />
    </div>
  );
}
