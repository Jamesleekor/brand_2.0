// =====================================================================
// 회고의 망루 — 홈 화면 연결 (알림 띠 + 관문 버튼용 상태)
// WATCHTOWER_P1_20261216
// 할 일이 있을 때만 띠가 보인다. SQL이 아직 없거나 오류면 조용히 숨는다.
// =====================================================================
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase/client';
import { useStudentId } from '@/stores/auth_store';
import { watchtowerRpc } from '@/lib/rpc/watchtower_rpc';

export function useWatchtowerHomeStatus() {
  const studentId = useStudentId();
  return useQuery({
    queryKey: ['watchtower', 'status'],
    enabled: !!studentId,
    queryFn: () => watchtowerRpc.status(supabase),
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function WatchtowerHomeStrip() {
  const navigate = useNavigate();
  const { data: s } = useWatchtowerHomeStatus();
  if (!s || !s.enabled) return null;

  const remaining = Math.max(0, s.daily_limit - s.today_used);
  const canSolve = s.is_open && (s.has_open_attempt || (remaining > 0 && s.available_count > 0));

  let text: string | null = null;
  let tab = 'climb';
  if (s.rejected_count > 0) {
    text = `반려된 문제 ${s.rejected_count}개 · 고쳐서 다시 낼 수 있어요`;
    tab = 'mine';
  } else if (canSolve) {
    text = s.has_open_attempt ? '풀다 만 문제가 기다리고 있어요' : `오늘 풀 수 있는 문제 ${remaining}개가 남았어요`;
  } else if (s.unspent_tickets > 0) {
    text = `룰렛 뽑기권 ${s.unspent_tickets}장이 있어요 · 룰렛 돌리러 가기`;
    tab = 'roulette';
  }
  if (!text) return null;

  return (
    <button
      type="button"
      onClick={() => navigate(`/watchtower?tab=${tab}`)}
      className="mx-4 flex items-center gap-3 rounded-card-lg border border-orange-300/40 bg-orange-400/10 px-4 py-2.5 text-left transition hover:border-orange-200/70 hover:bg-orange-400/15 lg:mx-0"
    >
      <span className="text-xl" aria-hidden="true">🔥</span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-black text-orange-200">회고의 망루</div>
        <div className="truncate text-sm font-bold text-white">{text}</div>
      </div>
      <span className="flex-none text-sm font-black text-orange-200">가기 →</span>
    </button>
  );
}
