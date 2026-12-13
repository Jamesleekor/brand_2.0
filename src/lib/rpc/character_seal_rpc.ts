// CHARACTER_SEAL_V1_20261213 — 봉인 편린 (획득식 전까지 실루엣으로만 보이는 편린)
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RpcResult } from './student_rpc';

/** 학생에게 보이는 봉인 편린. 이름·이미지·속성·공명력은 서버가 주지 않는다. */
export interface SealedCharacterTeaser {
  seal_key: string;
  silhouette_image_url: string;
  teaser_label: string;
  teaser_hint: string | null;
  sort_order: number;
}

export interface TeacherSealedCharacterRow {
  character_id: number;
  character_uid: string;
  name: string;
  epithet: string | null;
  image_url: string | null;
  is_active: boolean;
  revealed_at: string | null;
  revealed_reason: string | null;
}

async function callRpc<T>(
  supabase: SupabaseClient,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<RpcResult<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    return { success: false, type: 'SERVER', error: error.message, code: error.code };
  }
  return { success: true, data: data as T };
}

/** 'sealed/xxx.webp' 같은 앱 내부 경로를 실제 주소로 바꾼다. */
export function resolveSealImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//.test(url)) return url;
  return `${import.meta.env.BASE_URL}${url.replace(/^\//, '')}`;
}

export const characterSealRpc = {
  studentSealed: (supabase: SupabaseClient) =>
    callRpc<SealedCharacterTeaser[]>(supabase, 'student_get_sealed_characters'),
  teacherSealed: (supabase: SupabaseClient) =>
    callRpc<TeacherSealedCharacterRow[]>(supabase, 'teacher_get_sealed_characters'),
  teacherReveal: (supabase: SupabaseClient, characterId: number) =>
    callRpc<{ character_id: number; revealed_now: boolean }>(supabase, 'teacher_reveal_sealed_character', {
      p_character_id: characterId,
    }),
};
