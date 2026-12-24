import { formatBigcatchScore } from '@/features/arcade/games/bigcatch_06/bigcatchRpc';
import { formatCheongongScore, formatCheongongThreshold } from '@/features/arcade/games/cheongong_05/cheongongRpc';

/** 운영국 Arcade 화면에서 쓰는 게임 코드. bigcatch_06(월척의 바다)의 공인 도전은 단 한 번이고 일반 기록(도감 점수)과 별개다. */
export const BIGCATCH_CODE = 'bigcatch_06';
export type ArcadeAdminGameCode = 'focus_reaction_01' | 'pure_reaction_02' | 'starlink_04' | 'cheongong_05' | typeof BIGCATCH_CODE;

/** 천공 미궁은 "23층 · 41.27초", 월척의 바다는 "1,520점", 나머지 게임은 천 단위 쉼표 점수로 보여 준다. */
export function formatArcadeAdminScore(gameCode: string, value: number | null | undefined, unit = ''): string {
  if (value === null || value === undefined) return '—';
  if (gameCode === 'cheongong_05') return formatCheongongScore(value);
  if (gameCode === BIGCATCH_CODE) return formatBigcatchScore(value);
  return `${Number(value).toLocaleString('ko-KR')}${unit}`;
}

/** 인증 기준점 표시. 천공 미궁은 "30층 · 25.00초 이내"처럼 뜻이 보이게 바꾼다. */
export function formatArcadeAdminThreshold(gameCode: string, value: number | null | undefined): string {
  return gameCode === 'cheongong_05' ? formatCheongongThreshold(value) : formatArcadeAdminScore(gameCode, value);
}
