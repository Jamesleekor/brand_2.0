// RAID_TEASER_20261207 — 특별 보스 예고(스텝별 활성화) RPC
// 교사: 예고 만들기·내용 저장·스텝 활성화·끝내기 / 중계 화면: 방금 활성화된 MOMENT / 학생: 지금 보여 줄 예고 상태
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';

async function callRpc<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
  return { success: true, data: data as T };
}

/** AMBIENT=꽃잎·닫힌 장미 / CARD=예고 카드 / MAIL=전원 우편 / MOMENT=중계+학생 동시 한 번 / GATE=장미가 피어남 */
export type RaidTeaserStepKind = 'AMBIENT' | 'CARD' | 'MAIL' | 'MOMENT' | 'GATE';

export interface RaidTeaserCard {
  kicker?: string;
  title?: string;
  epithet?: string;
  body?: string;
  image_url?: string;
}

export interface RaidTeaserMail {
  sender_name: string;
  title: string;
  /** {name}은 받는 학생 이름으로 바뀐다. brand-assets 이미지 주소는 우편에서 그림으로 보인다 */
  body: string;
}

export interface RaidTeaserMoment {
  kicker?: string;
  image_url?: string;
  voice_url?: string;
  subtitle?: string;
  /** 학생 화면에 보이는 글 */
  text?: string;
}

export interface RaidTeaserStep {
  no: number;
  kind: RaidTeaserStepKind;
  label: string;
  /** 교사용 안내: 언제 누르는지 */
  when?: string;
  /** 교사용 메모 */
  note?: string;
  revisitable?: boolean;
  gate_label?: string;
  card?: RaidTeaserCard;
  mail?: RaidTeaserMail;
  moment?: RaidTeaserMoment;
}

export interface RaidTeaserConfig {
  steps: RaidTeaserStep[];
  [key: string]: unknown;
}

export interface RaidTeaserStepState {
  activated_at: string;
  count: number;
  mail_sent?: number | null;
}

export interface RaidTeaserEvent {
  id: number;
  event_key: string;
  title: string;
  config: RaidTeaserConfig;
  step_states: Record<string, RaidTeaserStepState>;
  /** RAID_TEASER_TEST_20261207: 테스트 활성화 기록(테스트 계정에게만 보임) */
  test_step_states?: Record<string, RaidTeaserStepState>;
  current_step: number;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RaidTeaserTeacherList {
  classroom_id: number;
  student_count: number;
  /** RAID_TEASER_TEST_20261207: 이 학급의 테스트 계정 수 */
  test_student_count?: number;
  events: RaidTeaserEvent[];
  activated_step?: number;
  mail_sent?: number;
  test?: boolean;
}

export interface RaidTeaserMomentState {
  server_now: string;
  moment: null | {
    event_id: number;
    step: number;
    activated_at: string;
    moment: RaidTeaserMoment | null;
  };
}

export interface RaidTeaserStudentCard {
  step: number;
  activated_at: string;
  revisitable: boolean;
  card: RaidTeaserCard | null;
}

export interface RaidTeaserStudentState {
  active: boolean;
  server_now?: string;
  event_id?: number;
  event_key?: string;
  current_step?: number;
  petals?: boolean;
  rose?: 'CLOSED' | 'OPEN' | null;
  gate_label?: string | null;
  cards?: RaidTeaserStudentCard[];
  moment?: null | {
    step: number;
    activated_at: string;
    image_url: string | null;
    text: string | null;
    kicker: string | null;
  };
}

export const raidTeaserRpc = {
  list: (supabase: SupabaseClient, classroomId: number) =>
    callRpc<RaidTeaserTeacherList>(supabase, 'teacher_get_raid_teasers', { p_classroom_id: classroomId }),
  save: (supabase: SupabaseClient, classroomId: number, eventKey: string, title: string, config: RaidTeaserConfig) =>
    callRpc<RaidTeaserTeacherList>(supabase, 'teacher_save_raid_teaser', {
      p_classroom_id: classroomId, p_event_key: eventKey, p_title: title, p_config: config,
    }),
  /** test = true면 테스트 계정에게만(우편도 테스트 계정에게만) */
  activate: (supabase: SupabaseClient, eventId: number, step: number, force = false, test = false) =>
    callRpc<RaidTeaserTeacherList>(supabase, 'teacher_activate_raid_teaser_step_v2', { p_event_id: eventId, p_step: step, p_force: force, p_test: test }),
  reset: (supabase: SupabaseClient, eventId: number, step: number, test = false) =>
    callRpc<RaidTeaserTeacherList>(supabase, 'teacher_reset_raid_teaser_step_v2', { p_event_id: eventId, p_step: step, p_test: test }),
  clearTests: (supabase: SupabaseClient, eventId: number) =>
    callRpc<RaidTeaserTeacherList>(supabase, 'teacher_clear_raid_teaser_tests', { p_event_id: eventId }),
  setEnded: (supabase: SupabaseClient, eventId: number, ended: boolean) =>
    callRpc<RaidTeaserTeacherList>(supabase, 'teacher_set_raid_teaser_ended', { p_event_id: eventId, p_ended: ended }),
  moment: (supabase: SupabaseClient, raidId: number) =>
    callRpc<RaidTeaserMomentState>(supabase, 'teacher_get_raid_teaser_moment', { p_raid_id: raidId }),
  studentState: (supabase: SupabaseClient) =>
    callRpc<RaidTeaserStudentState>(supabase, 'student_get_raid_teaser_state', {}),
};
