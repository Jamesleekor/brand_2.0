// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터의 시련 (학생 본인)
// BV 100,000 이상일 때만 조회한다. 티어 표시는 capTierForTrial()로 보정.
// =====================================================================
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { useStudentId } from '@/stores/auth_store';
import { grandmasterTrialRpc, type MyGmTrial } from '@/lib/rpc/grandmaster_trial_rpc';

export const GRANDMASTER_BV = 100000;

export function useGrandmasterTrial(currentBv: number | null | undefined) {
  const studentId = useStudentId();
  const enabled = studentId !== null && (currentBv ?? 0) >= GRANDMASTER_BV;
  return useQuery<MyGmTrial | null>({
    queryKey: ['gm-trial-me', studentId],
    queryFn: () => grandmasterTrialRpc.getMine(supabase),
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled ? 60_000 : false,
  });
}
