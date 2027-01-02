import type { HallOfGloryEntry } from '@/lib/rpc/records_history_rpc';
import { bigcatchPoints } from '@/features/arcade/games/bigcatch_06/bigcatchRpc';
import { formatCheongongScore } from '@/features/arcade/games/cheongong_05/cheongongRpc';
import { formatNumber } from '@/lib/utils/format';

/** Presentation only: historical identities, scores and snapshot data remain untouched. */
export function arcadeKoreanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/Focus\s*\+\s*Reaction\s*\+\s*Combo/gi, '집중 반응')
    .replace(/Pure\s+Reaction\s+Speed/gi, '순수 반응 속도')
    .replace(/순수 반응속도/g, '순수 반응 속도')
    .replace(/FINALIZED/gi, '공인기록')
    .replace(/TOP\s*(\d+)/gi, '상위 $1위');
}

/** 월척의 바다는 순위 점수에 동점 가르기 값이 붙어 있어 화면에는 점수만 보여 준다. 다른 게임은 그대로다. */
export function arcadeScoreValue(entry: HallOfGloryEntry): number | null {
  const isScore = entry.record_type === 'ALL_TIME_HIGH_SCORE__bigcatch_06' || entry.record_type === 'FIRST_ARCADE_MONTHLY_CHAMPION__bigcatch_06';
  return isScore && entry.value_primary != null ? bigcatchPoints(Number(entry.value_primary)) : entry.value_primary;
}

/** Encoded maze scores are for ranking comparisons, never displayed as points. */
export function isCheongongScore(entry: HallOfGloryEntry): boolean {
  return entry.record_type === 'ALL_TIME_HIGH_SCORE__cheongong_05'
    || entry.record_type === 'FIRST_ARCADE_MONTHLY_CHAMPION__cheongong_05';
}

export function arcadeScoreText(entry: HallOfGloryEntry): string {
  if (entry.value_primary == null) return '—';
  if (isCheongongScore(entry)) return formatCheongongScore(Number(entry.value_primary));
  return formatNumber(arcadeScoreValue(entry) ?? 0);
}

export interface ArcadeWonGame {
  game_code: string;
  game_name: string;
  wins: Array<{ month: string; finalized_on?: string; achieved_on?: string }>;
}

export function arcadeWonGames(entry: HallOfGloryEntry): ArcadeWonGame[] {
  const values = entry.metadata?.games_won;
  if (!Array.isArray(values)) return [];
  return values.flatMap((value): ArcadeWonGame[] => {
    if (!value || typeof value.game_code !== 'string' || typeof value.game_name !== 'string' || !Array.isArray(value.wins)) return [];
    const wins = value.wins.filter((win: ArcadeWonGame['wins'][number]) => win && typeof win.month === 'string' && /^\d{4}-\d{2}$/.test(win.month));
    return [{ game_code: value.game_code, game_name: arcadeKoreanText(value.game_name), wins }];
  });
}

export function arcadeGameLabel(entry: HallOfGloryEntry): string {
  const code = String(entry.metadata?.game_code ?? '');
  if (code === 'focus_reaction_01' || entry.record_type.endsWith('__focus_reaction_01')) return '집중 반응';
  if (code === 'pure_reaction_02' || entry.record_type.endsWith('__pure_reaction_02')) return '순수 반응 속도';
  const name = entry.metadata?.game_name;
  return arcadeKoreanText(typeof name === 'string' ? name : entry.title.replace(/\s*역대 최고 점수$/, ''));
}

export function arcadeRecordGroups(entries: HallOfGloryEntry[]): HallOfGloryEntry[][] {
  const groups = new Map<string, HallOfGloryEntry[]>();
  for (const entry of entries) {
    const rows = groups.get(entry.record_type) ?? [];
    rows.push(entry);
    groups.set(entry.record_type, rows);
  }
  return [...groups.values()]
    .map(rows => [...rows].sort((a, b) => (a.rank_position ?? Infinity) - (b.rank_position ?? Infinity) || a.sort_order - b.sort_order || a.id - b.id))
    .sort((a, b) => a[0].sort_order - b[0].sort_order || a[0].record_type.localeCompare(b[0].record_type));
}
