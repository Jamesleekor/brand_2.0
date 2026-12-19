// RANKING_MOBILE_V1_20261218 — 휴대폰(640px 미만) 전용 랭킹 화면. BV·골드·업적·수집 탭이 함께 쓴다.
//  · 1위: 한 줄 전체 가로 카드 / 2·3위: 아래 두 칸 → 칭호·길드 이름이 잘리지 않음
//  · 4위부터: 한 줄형 카드(순위 · 편린 · 이름/길드/칭호 · 숫자) → 편린 얼굴이 크게, 높이는 절반 이하
//  · 명예 테두리는 모든 카드에 똑같이 준 '테두리 자리(10px)' 안에서만 그림 → 화면 밖으로 넘치지 않음
//  · 칭호가 없으면 아무것도 표시하지 않음
// PC(640px 이상) 화면은 기존 RankingV2Showcase / AchievementRankingShowcase 그대로.
import type { ReactNode } from 'react';
import { AchievementTitleBadge } from '@/components/shared/AchievementTitleBadge';
import { GuildNameBadge } from '@/components/shared/GuildNameBadge';
import { PrestigeFrame } from '@/components/shared/PrestigeFrame';
import { NameplateEffect } from '@/components/shared/NameplateEffect';
import type { OwnedPrestigeBorder } from '@/hooks/usePrestigeBorders';
import type { OwnedNameplateEffect } from '@/hooks/useNameplateEffects';
import type { EquippedAchievementTitle } from '@/lib/rpc/achievement_a1_rpc';
import { cn } from '@/lib/utils/cn';
import './rankingMobile.css';

export type RankingMobileChip = { short: string; long: string };

export type RankingMobileEntry = {
  rank: number;
  studentId: number;
  name: string;
  isMe: boolean;
  guildName?: string | null;
  guildLogoUrl?: string | null;
  equippedCharacterUrl?: string | null;
  characterEmoji?: string | null;
  prestigeBorder?: OwnedPrestigeBorder | null;
  nameplateEffect?: OwnedNameplateEffect | null;
  /** 숫자 위의 작은 설명 (예: 최근 7일, 지난주 대비) */
  metricLabel?: ReactNode;
  /** 크게 보이는 숫자 */
  metricValue: ReactNode;
  /** 작은 상태 배지 (예: 그랜드마스터의 시련 중) */
  chip?: RankingMobileChip | null;
  detail?: ReactNode;
  privateDetail?: ReactNode;
  groupBanner?: ReactNode;
  onClick?: () => void;
};

type Heading = { eyebrow: string; title: string; description: string; top10Description: string };

export function RankingMobileBoard({ ranks, achievementTitles, heading }: {
  ranks: RankingMobileEntry[];
  achievementTitles: Map<number, EquippedAchievementTitle>;
  heading: Heading;
}) {
  const champion = ranks[0];
  const runnersUp = ranks.slice(1, 3);
  const elite = ranks.slice(3, 6);
  const top10 = ranks.slice(6, 10);
  const standard = ranks.slice(10, 24);
  const titleOf = (item: RankingMobileEntry) => achievementTitles.get(item.studentId) ?? null;

  return (
    <div className="ranking-mobile space-y-7 overflow-x-clip pb-20">
      <section aria-labelledby="ranking-mobile-hall" className="pt-1">
        <Heading id="ranking-mobile-hall" eyebrow={heading.eyebrow} title={heading.title} description={heading.description} center />
        <Banners items={ranks.slice(0, 3)} />
        {champion && (
          <div className="mt-3">
            <Framed item={champion} nameplate="rankingChampion"><ChampionCard item={champion} title={titleOf(champion)} /></Framed>
          </div>
        )}
        {runnersUp.length > 0 && (
          <div className="mt-1 grid grid-cols-2 gap-0">
            {runnersUp.map((item, index) => (
              <Framed key={item.studentId} item={item} nameplate="rankingPodium">
                <RunnerUpCard item={item} rank={(index + 2) as 2 | 3} title={titleOf(item)} />
              </Framed>
            ))}
          </div>
        )}
      </section>

      {elite.length > 0 && (
        <section aria-labelledby="ranking-mobile-elite">
          <Heading id="ranking-mobile-elite" eyebrow="4~6위" title="엘리트 랭커" description="포디움 바로 아래의 최상위 경쟁자" />
          <Banners items={elite} />
          <div className="mt-1">
            {elite.map((item) => (
              <Framed key={item.studentId} item={item} nameplate="rankingElite"><RowCard item={item} title={titleOf(item)} tone="elite" /></Framed>
            ))}
          </div>
        </section>
      )}

      {top10.length > 0 && (
        <section aria-labelledby="ranking-mobile-top10">
          <Heading id="ranking-mobile-top10" eyebrow="7~10위" title="TOP 10" description={heading.top10Description} tone="gold" />
          <Banners items={top10} />
          <div className="mt-1">
            {top10.map((item) => (
              <Framed key={item.studentId} item={item} nameplate="rankingTopTen"><RowCard item={item} title={titleOf(item)} tone="top10" /></Framed>
            ))}
          </div>
        </section>
      )}

      {standard.length > 0 && (
        <section aria-labelledby="ranking-mobile-standard">
          <Heading id="ranking-mobile-standard" eyebrow="11위부터" title="전체 순위" />
          <Banners items={standard} />
          <div className="mt-1">
            {standard.map((item) => (
              <Framed key={item.studentId} item={item} nameplate="rankingStandard"><RowCard item={item} title={titleOf(item)} tone="standard" /></Framed>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Heading({ id, eyebrow, title, description, center = false, tone = 'bv' }: { id: string; eyebrow: string; title: string; description?: string; center?: boolean; tone?: 'bv' | 'gold' }) {
  return (
    <div className={cn('min-w-0 px-2.5', center && 'text-center')}>
      <div className={cn('text-[11px] font-black tracking-[0.16em]', tone === 'gold' ? 'text-gold-200' : 'text-bv-100')}>{eyebrow}</div>
      <h2 id={id} className="mt-1 font-display text-xl font-black text-white">{title}</h2>
      {description && <p className="mt-1 break-keep text-[13px] font-bold leading-snug text-slate-200">{description}</p>}
    </div>
  );
}

function Banners({ items }: { items: RankingMobileEntry[] }) {
  const banners = items.filter((item) => item.groupBanner);
  if (banners.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2 px-2.5">
      {banners.map((item) => (
        <div key={`battle-${item.studentId}`} className="max-w-full break-keep rounded-card-sm border border-danger/30 bg-danger/[0.08] px-2.5 py-1.5 text-[12px] font-black leading-4 text-orange-100">
          {item.groupBanner}
        </div>
      ))}
    </div>
  );
}

/** 모든 카드에 같은 '테두리 자리'를 준다. 명예 테두리가 있으면 이 자리 안에서만 그린다. */
function Framed({ item, nameplate, children }: { item: RankingMobileEntry; nameplate: 'rankingChampion' | 'rankingPodium' | 'rankingElite' | 'rankingTopTen' | 'rankingStandard'; children: ReactNode }) {
  return (
    <div className="ranking-mobile__slot min-w-0 p-2.5">
      <NameplateEffect effect={item.nameplateEffect} variant={nameplate}>
        <PrestigeFrame border={item.prestigeBorder} variant="rankingMobile" className="h-full">
          {children}
        </PrestigeFrame>
      </NameplateEffect>
    </div>
  );
}

function Portrait({ item, className, textClass }: { item: RankingMobileEntry; className: string; textClass: string }) {
  if (item.equippedCharacterUrl) {
    return (
      <div className={cn('shrink-0 overflow-hidden rounded-xl border border-white/15 bg-bg-deep', className)}>
        <img src={item.equippedCharacterUrl} alt={`${item.name} 장착 편린`} className="h-full w-full object-cover object-[50%_8%]" loading="lazy" />
      </div>
    );
  }
  return (
    <div className={cn('flex shrink-0 items-center justify-center rounded-xl border border-crystal/30 bg-[linear-gradient(135deg,rgba(78,205,196,0.2),rgba(21,17,31,1))] font-black text-crystal-100', className, textClass)} aria-label={`${item.name} 장착 편린`}>
      {item.characterEmoji || (item.name || '?').trim().charAt(0) || '?'}
    </div>
  );
}

function Title({ title, size }: { title: EquippedAchievementTitle | null; size: 'lg' | 'md' | 'sm' }) {
  if (!title?.title) return null; // 칭호가 없으면 숨긴다
  return (
    <AchievementTitleBadge
      title={title.title}
      grade={title.grade}
      prominent={size !== 'sm'}
      multiline={size !== 'sm'}
      compact={size === 'sm'}
      className={cn('max-w-full', size === 'lg' ? '!px-2.5 !py-1 !text-[13px]' : size === 'md' ? '!px-2 !py-1 !text-[12px]' : '!px-2 !py-0.5 !text-[11px]')}
    />
  );
}

function Chip({ chip, long = false, small = false }: { chip?: RankingMobileChip | null; long?: boolean; small?: boolean }) {
  if (!chip) return null;
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-pill border border-gold/50 bg-gold/[0.12] font-black text-gold-100', small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]')}>
      <span aria-hidden="true">⚔️</span>{long ? chip.long : chip.short}
    </span>
  );
}

function Me() {
  return <span className="rounded-pill bg-gold/15 px-1.5 py-0.5 text-[10px] font-black text-gold">나</span>;
}

function ChampionCard({ item, title }: { item: RankingMobileEntry; title: EquippedAchievementTitle | null }) {
  return (
    <article
      onClick={item.onClick}
      className={cn(
        'relative flex h-full gap-3 rounded-card-lg border border-gold/60 bg-[linear-gradient(160deg,rgba(255,217,61,0.14)_0%,rgba(15,11,26,0.97)_45%,rgba(42,36,56,0.95)_100%)] p-3 shadow-[0_0_26px_rgba(255,217,61,0.16)]',
        item.isMe && 'ring-1 ring-gold/50',
        item.onClick && 'cursor-pointer',
      )}
    >
      <div className="relative shrink-0 pt-2">
        <span aria-hidden="true" className="absolute left-1/2 top-[-6px] z-10 -translate-x-1/2 text-xl drop-shadow-[0_0_8px_rgba(255,217,61,0.55)]">👑</span>
        <Portrait item={item} className="h-[148px] w-[112px] border-2 border-gold/55" textClass="text-5xl" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold font-display text-[13px] font-black text-bg-deep" aria-label="1위">1</span>
          <span className="text-[13px] font-black tracking-[0.08em] text-gold-200">챔피언</span>
        </div>
        <GuildNameBadge guildName={item.guildName} guildLogoUrl={item.guildLogoUrl} variant="ranking" className="max-w-full" />
        <Title title={title} size="lg" />
        <div className="flex min-w-0 max-w-full items-center gap-1.5">
          <span className="truncate font-display text-[22px] font-black leading-tight text-white">{item.name}</span>
          {item.isMe && <Me />}
        </div>
        <div className="mt-auto">
          {item.metricLabel && <div className="text-[11px] font-bold text-slate-200">{item.metricLabel}</div>}
          <div className="font-display text-[24px] font-black tabular-nums leading-tight text-gold">{item.metricValue}</div>
        </div>
        <Chip chip={item.chip} long />
        {item.detail && <div className="break-keep text-[11px] font-bold leading-4 text-slate-200">{item.detail}</div>}
        {item.privateDetail && <div className="rounded-pill border border-gold/20 bg-gold/[0.07] px-2 py-0.5 text-[10px] font-black text-gold">{item.privateDetail}</div>}
      </div>
    </article>
  );
}

const RUNNER_UP = {
  2: { card: 'border-slate-300/35 bg-[linear-gradient(170deg,rgba(203,213,225,0.12)_0%,rgba(15,11,26,0.97)_42%,rgba(36,31,50,0.95)_100%)]', badge: 'bg-slate-300 text-slate-950', label: 'text-slate-200', value: 'text-slate-50', name: '도전자' },
  3: { card: 'border-orange-300/35 bg-[linear-gradient(170deg,rgba(194,117,54,0.16)_0%,rgba(15,11,26,0.97)_42%,rgba(36,31,50,0.95)_100%)]', badge: 'bg-[#C0783C] text-white', label: 'text-orange-200', value: 'text-orange-100', name: '추격자' },
} as const;

function RunnerUpCard({ item, rank, title }: { item: RankingMobileEntry; rank: 2 | 3; title: EquippedAchievementTitle | null }) {
  const look = RUNNER_UP[rank];
  return (
    <article
      onClick={item.onClick}
      className={cn('flex h-full flex-col items-center gap-1.5 rounded-card-lg border px-2 py-3 text-center', look.card, item.isMe && 'ring-1 ring-gold/50', item.onClick && 'cursor-pointer')}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn('flex h-6 w-6 items-center justify-center rounded-full font-display text-[13px] font-black', look.badge)} aria-label={`${rank}위`}>{rank}</span>
        <span className={cn('text-[13px] font-black tracking-[0.06em]', look.label)}>{look.name}</span>
      </div>
      <Portrait item={item} className="h-[116px] w-[100px]" textClass="text-4xl" />
      <GuildNameBadge guildName={item.guildName} guildLogoUrl={item.guildLogoUrl} variant="ranking" className="max-w-full !px-2 !text-[11px]" />
      <Title title={title} size="md" />
      <div className="flex min-w-0 max-w-full items-center justify-center gap-1">
        <span className="truncate font-display text-lg font-black text-white">{item.name}</span>
        {item.isMe && <Me />}
      </div>
      <div className="mt-auto">
        {item.metricLabel && <div className="text-[11px] font-bold text-slate-200">{item.metricLabel}</div>}
        <div className={cn('font-display text-xl font-black tabular-nums leading-tight', look.value)}>{item.metricValue}</div>
      </div>
      <Chip chip={item.chip} />
      {item.detail && <div className="break-keep text-[11px] font-bold leading-4 text-slate-200">{item.detail}</div>}
      {item.privateDetail && <div className="rounded-pill border border-gold/20 bg-gold/[0.07] px-2 py-0.5 text-[10px] font-black text-gold">{item.privateDetail}</div>}
    </article>
  );
}

const ROW_TONE = {
  elite: { card: 'border-bv/30 bg-[linear-gradient(135deg,rgba(177,151,252,0.12),rgba(15,11,26,0.96)_50%,rgba(21,17,31,0.96))]', rank: 'text-bv-100', portrait: 'h-[76px] w-16', name: 'text-[17px]' },
  top10: { card: 'border-gold/15 bg-[linear-gradient(160deg,rgba(255,217,61,0.06),rgba(15,11,26,0.96)_45%,rgba(21,17,31,0.96))]', rank: 'text-gold-200', portrait: 'h-[68px] w-[58px]', name: 'text-base' },
  standard: { card: 'border-line bg-bg-card', rank: 'text-slate-300', portrait: 'h-14 w-12', name: 'text-[15px]' },
} as const;

function RowCard({ item, title, tone }: { item: RankingMobileEntry; title: EquippedAchievementTitle | null; tone: keyof typeof ROW_TONE }) {
  const look = ROW_TONE[tone];
  return (
    <article
      onClick={item.onClick}
      className={cn('flex h-full items-center gap-2.5 rounded-card-md border py-2.5 pl-2 pr-3', look.card, item.isMe && 'border-gold/40 ring-1 ring-gold/40', item.onClick && 'cursor-pointer')}
    >
      <span className={cn('w-7 shrink-0 text-center font-display text-base font-black', look.rank)}>{item.rank}</span>
      <Portrait item={item} className={look.portrait} textClass="text-2xl" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <div className="flex min-w-0 max-w-full items-center gap-1.5">
          <span className={cn('truncate font-black leading-tight text-white', look.name)}>{item.name}</span>
          {item.isMe && <Me />}
        </div>
        <GuildNameBadge guildName={item.guildName} guildLogoUrl={item.guildLogoUrl} variant="ranking" className="max-w-full !gap-1 !px-2 !py-0.5 !text-[11px]" />
        <Title title={title} size="sm" />
        {item.detail && <div className="break-keep text-[11px] font-bold leading-4 text-slate-200">{item.detail}</div>}
        {item.privateDetail && <div className="text-[10px] font-black text-gold-100">{item.privateDetail}</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        {item.metricLabel && <span className="text-[10px] font-bold text-slate-200">{item.metricLabel}</span>}
        <span className="font-display text-[17px] font-black tabular-nums leading-none text-gold">{item.metricValue}</span>
        <Chip chip={item.chip} small />
        {item.onClick && <span className="text-[10px] font-black text-crystal-100">상세 ›</span>}
      </div>
    </article>
  );
}
