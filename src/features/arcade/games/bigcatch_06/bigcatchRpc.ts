import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { validateInput } from '@/lib/zod_schemas/student_schemas';
import type { RpcResult } from '@/lib/rpc/student_rpc';
import { arcadeErrorMessage } from '@/lib/rpc/arcade_rpc';

/** GAME 6 월척의 바다 (bigcatch_06) — 학생 RPC. 물고기의 정체, 골드, 시세, 도감 점수는 모두 서버가 정한다. */
export const BIGCATCH_CODE = 'bigcatch_06';
/** 순위 점수 = 표시 점수 × 100000 + 동점 가르기(공인 도전의 크기 합계) */
const SCORE_UNIT = 100_000;

export const bigcatchPoints = (score: number) => Math.floor(Number(score) / SCORE_UNIT);
export function formatBigcatchScore(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) return '—';
  return `${bigcatchPoints(score).toLocaleString('ko-KR')}점`;
}

export interface BigcatchFish { i: number; k: string; q: number }
export interface BigcatchState {
  today: string; is_test: boolean; frozen: boolean; done: boolean; gold: number;
  rod: string; boat: string; nav: string; rods: string[]; boats: string[]; navs: string[];
  market: { idx: Record<string, number>; prev: Record<string, number>; hot: Record<string, number> };
  dex: Record<string, { q: number; n: number }>; month: Record<string, number>; month_score: number; stat: Record<string, number>;
  voyage: { id: number; sea: number; bait: number; old: boolean; fees: Record<string, number>; fish: BigcatchFish[] } | null;
  challenge: { id: number; sea: number; used: number; total: number; practice: boolean } | null;
  big: { name: string; k: string; q: number } | null; rich: { name: string; net: number } | null;
}
export interface BigcatchCast { id: number; left: number; wait: number; fakes: number; fight: Record<string, unknown>; finished?: boolean; total?: number }
export interface BigcatchLand { caught: boolean; reason?: string; k?: string; g?: string; q?: number; first?: boolean; top?: boolean; gain?: number; month_score?: number; points?: number; total?: number; used?: number; finished?: boolean }
export interface BigcatchSale { gross: number; net: number; tax: number; already: boolean }
export interface BigcatchChallenge { id: number; sea: number; used: number; total: number; practice: boolean; resumed: boolean; finished: boolean }
export interface BigcatchChallengeResult { id: number; sea: number; total: number; size_sum: number; done: boolean; practice: boolean; list: Array<{ ok: boolean; k?: string; q?: number; pt?: number }> }

const Id = z.number().int().positive();
const Sea = z.number().int().min(1).max(3);
const EnterSchema = z.object({ p_sea: Sea });
const CastSchema = z.object({ p_power: z.number().int().min(0).max(100), p_challenge_id: Id.nullable() });
const LandSchema = z.object({ p_cast_id: Id, p_log: z.array(z.number().int().min(0).max(100_000)).max(600).nullable() });
const SellSchema = z.object({ p_voyage_id: Id, p_cast_ids: z.array(Id).max(60) });
const GearSchema = z.object({ p_kind: z.enum(['rod', 'boat', 'nav']), p_key: z.string().min(2).max(20), p_buy: z.boolean() });
const StartSchema = z.object({ p_session_id: Id.nullable(), p_idempotency_key: z.string().uuid(), p_sea: Sea });
const ResultSchema = z.object({ p_challenge_id: Id.nullable() });

async function rpc<TOutput>(client: SupabaseClient, fn: string, schema: z.ZodTypeAny | null, input: Record<string, unknown>): Promise<RpcResult<TOutput>> {
  if (schema) {
    const validation = validateInput(schema, input);
    if (validation.success === false) return { success: false, type: 'VALIDATION', error: validation.error, details: validation.details };
  }
  const { data, error } = await client.rpc(fn, input);
  if (error) return { success: false, type: 'SERVER', error: error.message, code: error.code };
  return { success: true, data: data as TOutput };
}

const MESSAGES: Record<string, string> = {
  P0197: '월척의 바다는 아직 열리지 않았어요.',
  P0255: '지금은 공인 도전을 시작할 수 없어요. 새로고침한 뒤 다시 확인해 주세요.',
  P0269: '이미 공인 도전을 했어요. 기회는 한 번이에요.',
  P0004: '골드가 모자라요.',
  P0733: '경매 입찰에 걸어 둔 골드가 있어서 지금은 쓸 수 없어요.',
  P0E44: '아직 내지 않은 균형발전 분담금이 있어요. 먼저 내야 골드를 쓸 수 있어요.',
  P06F1: '오늘 항해는 이미 마쳤어요. 내일 다시 출항해요!',
  P06F2: '진행 중인 항해가 없어요. 항구에서 바다를 골라 주세요.',
  P06F3: '떡밥을 다 썼어요.',
  P06F4: '지난 항해에서 잡은 물고기를 먼저 팔아 주세요.',
  P06F5: '출항료를 낼 골드가 모자라요. 햇살 연안은 골드가 모자라도 나갈 수 있어요.',
  P06F6: '던지기 기록을 찾지 못했어요.',
  P06F7: '배에 실을 수 있는 무게를 넘었어요.',
  P06F8: '팔 수 없는 물고기가 섞여 있어요. 다시 골라 주세요.',
  P06F9: '아직 가지고 있지 않은 장비예요.',
  P06FA: '지금은 자산이 동결되어 골드를 쓸 수 없어요.',
  P06FB: '이 도전은 끝났거나 취소됐어요. 새로고침한 뒤 확인해 주세요.',
  P06FC: '항해하는 중에는 항해사를 바꿀 수 없어요.',
};
/** 다시 보내도 소용없는 오류(규칙 위반). 이 밖의 오류는 연결 문제일 수 있어 다시 보낸다. */
export class BigcatchError extends Error { constructor(message: string, readonly fatal: boolean) { super(message); } }

async function unwrap<T>(call: Promise<RpcResult<T>>): Promise<T> {
  let result: RpcResult<T>;
  try { result = await call; } catch { throw new BigcatchError('서버와 연결이 잠시 끊겼어요.', false); }
  if (result.success === true) return result.data;
  const code = 'code' in result ? result.code : undefined;
  const known = code ? MESSAGES[code] : undefined;
  if (known) throw new BigcatchError(known, true);
  if (result.type === 'VALIDATION') throw new BigcatchError('보내는 내용이 올바르지 않아요. 새로고침해 주세요.', true);
  if (!code) throw new BigcatchError('서버와 연결이 잠시 끊겼어요.', false);
  throw new BigcatchError(arcadeErrorMessage(result), true);
}

export interface BigcatchApi {
  getState: () => Promise<BigcatchState>;
  enter: (sea: number) => Promise<{ fee: number }>;
  cast: (power: number, challengeId: number | null) => Promise<BigcatchCast>;
  land: (castId: number, log: number[] | null) => Promise<BigcatchLand>;
  sell: (voyageId: number, castIds: number[]) => Promise<BigcatchSale>;
  gear: (kind: 'rod' | 'boat' | 'nav', key: string, buy: boolean) => Promise<{ bought: boolean; price: number }>;
  startChallenge: (sessionId: number | null, key: string, sea: number) => Promise<BigcatchChallenge>;
  getChallenge: (challengeId: number | null) => Promise<BigcatchChallengeResult | null>;
}

export function createBigcatchApi(client: SupabaseClient): BigcatchApi {
  return {
    getState: () => unwrap(rpc<BigcatchState>(client, 'student_get_bigcatch_06_state', null, {})),
    enter: (sea) => unwrap(rpc<{ fee: number }>(client, 'student_enter_bigcatch_06_sea', EnterSchema, { p_sea: sea })),
    cast: (power, challengeId) => unwrap(rpc<BigcatchCast>(client, 'student_cast_bigcatch_06', CastSchema, { p_power: power, p_challenge_id: challengeId })),
    land: (castId, log) => unwrap(rpc<BigcatchLand>(client, 'student_land_bigcatch_06', LandSchema, { p_cast_id: castId, p_log: log })),
    sell: (voyageId, castIds) => unwrap(rpc<BigcatchSale>(client, 'student_sell_bigcatch_06', SellSchema, { p_voyage_id: voyageId, p_cast_ids: castIds })),
    gear: (kind, key, buy) => unwrap(rpc<{ bought: boolean; price: number }>(client, 'student_set_bigcatch_06_gear', GearSchema, { p_kind: kind, p_key: key, p_buy: buy })),
    startChallenge: (sessionId, key, sea) => unwrap(rpc<BigcatchChallenge>(client, 'student_start_bigcatch_06_challenge', StartSchema, { p_session_id: sessionId, p_idempotency_key: key, p_sea: sea })),
    getChallenge: (challengeId) => unwrap(rpc<BigcatchChallengeResult | null>(client, 'student_get_bigcatch_06_challenge', ResultSchema, { p_challenge_id: challengeId })),
  };
}
