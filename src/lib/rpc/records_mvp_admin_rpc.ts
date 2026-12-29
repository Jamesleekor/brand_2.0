import type { SupabaseClient } from '@supabase/supabase-js';

export interface MvpAdminRow {
  id: number;
  month_no: number;
  period_label: string;
  status: 'ACTIVE' | 'ARCHIVED';
  winner_name: string;
  finalists: string[];
  metadata: Record<string, unknown>;
  updated_at: string;
}

export interface MvpAdminBoard {
  school_year: number;
  students: Array<{ id: number; name: string }>;
  rows: MvpAdminRow[];
}

export interface MvpSaveInput {
  monthNo: number;
  winnerStudentId: number;
  rivalStudentIds: number[];
  incarnationTitle: string;
  incarnationTheme: string;
  portraitUrl: string;
}

async function rpc(client: SupabaseClient, name: string, args?: Record<string, unknown>): Promise<MvpAdminBoard> {
  const { data, error } = await client.rpc(name, args ?? {});
  if (error) throw error;
  return data as MvpAdminBoard;
}

export const recordsMvpAdminRpc = {
  board: (client: SupabaseClient) => rpc(client, 'teacher_get_records_monthly_mvp_admin'),
  save: (client: SupabaseClient, input: MvpSaveInput) =>
    rpc(client, 'teacher_save_records_monthly_mvp', {
      p_month_no: input.monthNo,
      p_winner_student_id: input.winnerStudentId,
      p_rival_student_ids: input.rivalStudentIds,
      p_incarnation_title: input.incarnationTitle,
      p_incarnation_theme: input.incarnationTheme,
      p_portrait_url: input.portraitUrl,
    }),
  hide: (client: SupabaseClient, monthNo: number) =>
    rpc(client, 'teacher_hide_records_monthly_mvp', { p_month_no: monthNo }),
};
