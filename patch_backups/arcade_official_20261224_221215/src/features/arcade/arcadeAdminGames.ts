import { formatCheongongScore, formatCheongongThreshold } from '@/features/arcade/games/cheongong_05/cheongongRpc';

/** 운영국 Arcade 화면에서 쓰는 게임 코드. bigcatch_06(월척의 바다)은 게임 등록 전이라 화면만 먼저 준비했다. */
export const BIGCATCH_CODE = 'bigcatch_06';
export type ArcadeAdminGameCode = 'focus_reaction_01' | 'pure_reaction_02' | 'starlink_04' | 'cheongong_05' | typeof BIGCATCH_CODE;

/** 천공 미궁은 "23층 · 41.27초", 나머지 게임은 천 단위 쉼표 점수로 보여 준다. */
export function formatArcadeAdminScore(gameCode: string, value: number | null | undefined, unit = ''): string {
  if (value === null || value === undefined) return '—';
  if (gameCode === 'cheongong_05') return formatCheongongScore(value);
  return `${Number(value).toLocaleString('ko-KR')}${unit}`;
}

/** 인증 기준점 표시. 천공 미궁은 "30층 · 25.00초 이내"처럼 뜻이 보이게 바꾼다. */
export function formatArcadeAdminThreshold(gameCode: string, value: number | null | undefined): string {
  return gameCode === 'cheongong_05' ? formatCheongongThreshold(value) : formatArcadeAdminScore(gameCode, value);
}
