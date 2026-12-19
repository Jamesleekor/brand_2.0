import { getTierIconUrl } from '@/lib/assets/asset_urls';

export const RECORDS_TIER_ICONS_2023 = {
  MASTER: 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/tier_icon/2023Rankicon_Master.png',
  CELESTIAL_MASTER: 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/tier_icon/2023Rankicon_Celestial-Master.png',
  GRAND_MASTER: 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/tier_icon/2023Rankicon_Grand-Master.png',
} as const;

/**
 * 그랜드마스터 아이콘은 매년 바뀐다. 지난 학년도의 아이콘은 여기에 고정해 둔다.
 * 목록에 없는 학년도는 지금 쓰는 티어 아이콘을 보여 준다.
 * → 아이콘을 새로 바꾸기 전에, 그해 아이콘을 public/records/grandmaster/에 넣고 한 줄 추가할 것.
 */
const GRANDMASTER_ICON_BY_YEAR: Record<number, string> = {
  2023: RECORDS_TIER_ICONS_2023.GRAND_MASTER,
  2026: `${import.meta.env.BASE_URL}records/grandmaster/2026-Grand-Master.webp`,
};

export function grandmasterIconForYear(year: number): string {
  return GRANDMASTER_ICON_BY_YEAR[year] ?? getTierIconUrl('그랜드마스터');
}

export const RECORDS_GUILD_LOGOS_2026 = {
  season1: {
    Ruby: 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/Ruby.png',
    '빛나는 은하수': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/Milkyway.png',
    '암흑장미': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/Darkrose.png',
    '에메랄드': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/EMERALD.png',
  },
  season2: {
    '아블루션': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2-Ablution.png',
    '루나 네이비': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2-LunaNavy.png',
    '피닉스': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2-Phoenix.png',
    '슈퍼노바': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2-Supernova.png',
    '와사비': 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2-Wasabi.png',
  },
} as const;

export const RECORDS_GUILD_LOGO_BY_NAME: Record<string, string> = {
  ...RECORDS_GUILD_LOGOS_2026.season1,
  ...RECORDS_GUILD_LOGOS_2026.season2,
};
