// PVP_LEAGUE_V2_20261227 — 혼자 해 보기: 테스트 대회에서 내지 않은 편성을 대신 채운다. 실제 대회에서는 서버가 막는다
import { supabase } from '@/lib/supabase/client';
import { pvpRpc, type PvpSlot, type PvpState } from '@/lib/rpc/pvp_rpc';
import { loadEngine, squadUse, type PvpEngine } from '@/features/pvp/pvpModel';
import { myTimes } from '@/features/pvp/PvpSquadTab';

/** 역할마다 먼저 설 칸: 메인 딜러는 뒤, 수호자는 앞 */
const CELLS = [[8, 7, 9, 5, 4, 6], [5, 4, 6, 8, 7, 9], [5, 4, 6, 8, 7, 9], [5, 4, 6, 2, 1, 3], [2, 1, 3, 5, 4, 6]];

/** 공명력 높은 편린 8명 가운데 5명을 섞어 고른다. 할 때마다 조금씩 다른 경기가 나온다 */
function pickSquad(engine: PvpEngine, ids: number[], keep: number[]): PvpSlot[] | null {
  const pool = [...ids].sort((a, b) => (engine.CH[String(b)]?.pw ?? 0) - (engine.CH[String(a)]?.pw ?? 0)).slice(0, 8);
  while (pool.length > 5) pool.splice(Math.floor(Math.random() * pool.length), 1);
  keep.forEach((id) => { if (pool.length < 5) pool.push(id); });   // 모자란 자리는 이미 쓴 편린으로
  if (pool.length < 5) return null;
  const used = new Set<number>();
  return pool.map((id) => {
    const slot = [...(CELLS[engine.CH[String(id)]?.r ?? 1]), 1, 2, 3, 4, 5, 6, 7, 8, 9].find((c) => !used.has(c))!;
    used.add(slot);
    return { slot, character_id: id };
  });
}

export async function fillSquads(dayId: number, studentIds: number[], onStep: (done: number, total: number) => void): Promise<number> {
  const engine = await loadEngine();
  let made = 0;
  for (let i = 0; i < studentIds.length; i += 1) {
    const id = studentIds[i];
    onStep(i, studentIds.length);
    let state = await pvpRpc.state(supabase, id);
    if (!state?.me || state.event.audience !== 'TEST') throw new Error('테스트 대회에서만 쓸 수 있습니다.');
    const times = myTimes(state, dayId);
    for (let no = 1; no <= times; no += 1) {
      const now: PvpState = state;
      const mine = (now.squads ?? []).filter((s) => s.day_id === dayId && s.student_id === id && s.squad_no <= times);
      if (mine.some((s) => s.squad_no === no)) continue;
      const others = mine.map((s) => s.slots.map((x) => x.character_id));
      const { full } = squadUse(now, dayId, no, [], others);
      let slots: PvpSlot[] | null = null;
      for (let n = 0; n < 12; n += 1) {   // 이미 쓴 스쿼드와 똑같으면 다시 고른다
        slots = pickSquad(engine, (now.owned ?? []).filter((c) => !full.has(c)), [...full]);
        if (!slots || !squadUse(now, dayId, no, slots.map((x) => x.character_id), others).problem) break;
      }
      if (!slots) continue;
      state = await pvpRpc.submitSquad(supabase, dayId, no, slots, id);
      made += 1;
    }
  }
  return made;
}
