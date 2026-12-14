// BRAND_NAME_POLICY_V1_20261214 — 브랜드명 변경 RPC
// 2026-12-14부터: 학생마다 무료 변경 1회, 그 뒤로는 2,000 크리스탈.
// 비용 계산·크리스탈 차감은 모두 DB(student_change_brand_name)에서 처리합니다.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';

export const BRAND_NAME_PAID_COST = 2000;

export interface BrandNameChangeStatus {
  brand_name: string | null;
  free_available: boolean;
  cost_crystal: number;
  paid_cost_crystal: number;
  crystal: number;
}

export interface BrandNameChangeResult {
  changed: boolean;
  brand_name: string;
  is_free: boolean;
  cost_crystal: number;
  transaction_id: number | null;
}

async function callRpc<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
  return { success: true, data: data as T };
}

export const brandNameRpc = {
  status: (supabase: SupabaseClient) =>
    callRpc<BrandNameChangeStatus>(supabase, 'student_get_brand_name_change_status', {}),

  change: (supabase: SupabaseClient, newName: string, expectedCost: number) =>
    callRpc<BrandNameChangeResult>(supabase, 'student_change_brand_name', {
      p_new_brand_name: newName,
      p_expected_cost: expectedCost,
    }),
};

export function friendlyBrandNameError(message: string): string {
  if (message.includes('잔액이 부족')) return `크리스탈이 부족해요. 브랜드명을 바꾸려면 💎 ${BRAND_NAME_PAID_COST.toLocaleString()} 크리스탈이 필요해요.`;
  return message;
}
