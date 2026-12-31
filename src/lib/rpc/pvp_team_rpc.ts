// PVP_TEAMS_V1_20261231 — 참가 학생끼리 팀을 짜서 여는 PVP 대회
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PvpDayInput, PvpGuild, PvpTeacherState } from './pvp_rpc';

export interface PvpEntrant { id: number; name: string; usable: number; power: number }
export interface PvpTeamSetup { students: PvpEntrant[]; guilds: PvpGuild[]; live: { id: number; title: string; audience: 'TEST' | 'ALL' }[] }
export interface PvpTeamInput { name: string; members: number[] }

export const pvpTeamRpc = {
  /** 서버에 팀 기능이 아직 없으면 null */
  setup: async (supabase: SupabaseClient): Promise<PvpTeamSetup | null> => {
    const { data, error } = await supabase.rpc('pvp_team_setup', {});
    if (error?.code === 'PGRST202' || error?.code === '42883') return null;
    if (error) throw new Error(error.message);
    return data as PvpTeamSetup;
  },
  create: async (supabase: SupabaseClient, title: string, audience: 'TEST' | 'ALL', teams: PvpTeamInput[], days: PvpDayInput[]): Promise<PvpTeacherState> => {
    const { data, error } = await supabase.rpc('pvp_teacher_create_teams', { p_title: title, p_audience: audience, p_teams: teams, p_days: days });
    if (error) throw new Error(error.message);
    return data as PvpTeacherState;
  },
};
