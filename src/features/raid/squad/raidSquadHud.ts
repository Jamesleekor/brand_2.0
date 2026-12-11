// RAID_SQUAD_V1_20261211 — 전투 화면 '나의 전투 정보' 표시용
// 스쿼드 레이드에서는 공명력 자리에 스쿼드 최종 공격력을 보여 주고, 장착 속성 배율 줄은 숨긴다(0을 넘기면 숨김).
// 탭 대미지 추정(전체 공명력 × 배율)은 그대로 두므로 서버 계산과 같다.
interface HudMe {
  raid_power: number | string;
  element_multiplier_bp?: number | string | null;
  element_effect?: { version?: string; [key: string]: unknown } | null;
}

export function isSquadHud(me: HudMe): boolean {
  return me.element_effect?.version === 'SQUAD_V1';
}

export function squadHudResonance(me: HudMe): number {
  if (isSquadHud(me)) return Math.round(Number(me.element_effect?.final_power ?? 0));
  return Number(me.raid_power);
}

export function squadHudElementBp(me: HudMe): number {
  if (isSquadHud(me)) return 0;
  return Number(me.element_multiplier_bp ?? 10000);
}
