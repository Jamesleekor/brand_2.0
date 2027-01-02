import { useState } from 'react';
import {
  Medal,
  Shield,
  ShieldCheck,
  Swords,
  Trophy,
} from 'lucide-react';
import type { HallOfGloryEntry } from '@/lib/rpc/records_history_rpc';
import { formatNumber } from '@/lib/utils/format';

const GUILD_HEGEMONY_STYLE = `
@keyframes tcxBorderFlow {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}
@keyframes tcxAuraImperial {
  0%,100% { box-shadow: 0 0 8px 1px rgba(255,215,0,0.5), 0 0 20px 3px rgba(150,20,50,0.35); }
  50% { box-shadow: 0 0 18px 5px rgba(255,215,0,0.85), 0 0 38px 8px rgba(180,20,60,0.55); }
}
@keyframes commanderSpotlight {
  0%,100% { opacity: .24; transform: translateX(-50%) scaleY(1); }
  50% { opacity: .42; transform: translateX(-50%) scaleY(1.04); }
}
.imperial-flow-frame {
  background: linear-gradient(115deg, #ffd700, #6b0f2a, #ffefc0, #3d0a1f, #ffd700);
  background-size: 300% 300%;
  animation: tcxBorderFlow 5.5s ease infinite, tcxAuraImperial 3.2s ease-in-out infinite;
}
.commander-spotlight { animation: commanderSpotlight 4.8s ease-in-out infinite; }
.victors-standard { container-type: inline-size; padding: clamp(12px, 2.6vw, 24px); border: 1px solid #614043; border-radius: 24px; background: linear-gradient(155deg, #261718, #150e12 90%); }
.victors-heading { margin: 0 0 14px; color: #fff1e3; font-size: clamp(26px, 5cqi, 34px); line-height: 1.18; }
.victors-navigation { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.victors-season-list { display: flex; flex: 1 1 auto; min-width: 0; gap: 8px; overflow-x: auto; scrollbar-width: thin; padding: 4px; }
.victors-season {
  flex: 0 0 auto; display: grid; grid-template-columns: 34px minmax(0, 1fr); align-items: center;
  gap: 10px; min-width: 150px; min-height: 64px; padding: 7px 12px; border: 1px solid #634749;
  border-radius: 10px; background: #26191f; color: #fff1e3; text-align: left; cursor: pointer;
}
.victors-season[aria-pressed="true"] { border-color: #e0a877; background: #43272a; }
.victors-season:hover { border-color: #edbc94; }
.victors-season small { display: block; color: #f6cda7; font-size: 13px; line-height: 1.3; }
.victors-season strong { display: block; font-size: 18px; line-height: 1.25; }
.victors-year { min-height: 42px; padding: 0 10px; border: 1px solid #634749; border-radius: 9px; background: #26191f; color: #fff1e3; font-size: 15px; font-weight: 700; cursor: pointer; }
.victors-season:focus-visible, .victors-year:focus-visible { outline: 2px solid #ffd095; outline-offset: 2px; }
.victors-stage {
  display: grid; grid-template-columns: minmax(0, .92fr) minmax(0, 1.08fr); overflow: hidden;
  border: 1px solid #ac7559; border-radius: 19px; background: linear-gradient(110deg, #39201f, #27171c 47%, #20151b);
}
.victors-identity {
  display: grid; grid-template-columns: 126px minmax(0, 1fr); align-items: center; gap: 14px;
  padding: 21px; background: radial-gradient(ellipse at 23% 45%, #751f27, transparent 67%);
}
.victors-crest { display: grid; place-items: center; height: 156px; color: #f6cda7; }
.victors-crest img { display: block; width: 114px; height: 152px; object-fit: contain; filter: drop-shadow(0 8px 13px #120509); }
.victors-crest svg { width: 64px; height: 64px; }
.victors-season img, .victors-season svg { width: 30px; height: 40px; object-fit: contain; }
.victors-caption { color: #f6cda7; font-size: 15px; font-weight: 700; line-height: 1.25; }
.victors-name { margin: 3px 0 0; color: #fff1e3; font-size: clamp(36px, 5.8cqi, 54px); font-weight: 900; line-height: 1.08; letter-spacing: -.045em; word-break: keep-all; overflow-wrap: anywhere; }
.victors-score { margin: 9px 0 0; color: #ffce91; font-size: 24px; font-weight: 800; line-height: 1.12; white-space: nowrap; }
.victors-score span { margin-left: 4px; font-size: 14px; }
.victors-roster { display: flex; flex-direction: column; justify-content: center; min-width: 0; border-left: 1px solid #674547; padding: 20px 22px; }
.victors-roster h5 { margin: 0 0 10px; color: #f8d4b4; font-size: 16px; font-weight: 800; line-height: 1.3; }
.victors-roster ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 0; padding: 0; list-style: none; }
.victors-roster li {
  display: flex; align-items: center; justify-content: center; box-sizing: border-box;
  flex: 0 0 calc((100% - 16px) / 3); min-width: 0; min-height: 48px; padding: 3px 4px;
  border: 1px solid #8a615b; border-radius: 8px; background: #342128; color: #fff1e3;
  font-size: 21px; font-weight: 800; line-height: 1; text-align: center; word-break: keep-all; overflow-wrap: anywhere;
}
.victors-roster ul[data-count="2"] li, .victors-roster ul[data-count="4"] li { flex-basis: calc((100% - 8px) / 2); }
@container (max-width: 690px) {
  .victors-stage { grid-template-columns: minmax(0, 1fr); }
  .victors-identity { grid-template-columns: 99px minmax(0, 1fr); padding: 9px 15px; gap: 13px; }
  .victors-crest { height: 126px; }
  .victors-crest img { width: 91px; height: 121px; }
  .victors-roster { border-left: 0; border-top: 1px solid #674547; padding: 14px; }
  .victors-roster li { min-height: 43px; font-size: 19px; }
}
@container (max-width: 380px) {
  .victors-navigation { flex-direction: column-reverse; align-items: stretch; gap: 3px; }
  .victors-year { align-self: flex-start; min-height: 36px; }
  .victors-identity { grid-template-columns: 82px minmax(0, 1fr); gap: 9px; }
  .victors-crest img { width: 78px; }
}

.guild-single-month { container: guild-single-month / inline-size; }
.guild-final-battle { container: guild-final-battle / inline-size; }
.guild-final-grid { display:grid; grid-template-columns:minmax(0,1fr); gap:14px; align-items:center; }
@container guild-final-battle (min-width:620px) { .guild-final-grid { grid-template-columns:minmax(0,1fr) minmax(128px,.64fr) minmax(0,1fr); } }
.guild-month-grid { display:grid; gap:14px; min-width:0; align-items:stretch; }
.guild-month-rest { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; min-width:0; }
.guild-month-compact { min-width:0; display:flex; flex-direction:column; gap:9px; align-items:center; padding:12px 9px; text-align:center; }
.guild-month-identity { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:10px; min-width:0; }
.guild-month-name { min-width:0; max-width:100%; font-size:clamp(17px,3.1cqi,23px); line-height:1.18; word-break:keep-all; overflow-wrap:anywhere; }
.guild-month-compact .guild-month-name { margin-top:3px; }
.guild-month-score { max-width:100%; font-size:clamp(13px,2.1cqi,16px); line-height:1.35; overflow-wrap:anywhere; word-break:keep-all; }
.guild-month-top-name { font-size:clamp(26px,4.5cqi,40px); line-height:1.15; word-break:keep-all; overflow-wrap:anywhere; }
.guild-month-top-score { font-size:clamp(20px,3.4cqi,32px); line-height:1.2; overflow-wrap:anywhere; word-break:keep-all; }
@container guild-single-month (min-width:650px) {
  .guild-month-grid { grid-template-columns:minmax(0,1.02fr) minmax(0,1fr); }
}
@container guild-single-month (max-width:325px) {
  .guild-month-rest { grid-template-columns:1fr; }
}
.victors-identity > div:last-child { min-width:0; }
.victors-name,.victors-score { max-width:100%; white-space:normal; overflow-wrap:anywhere; word-break:keep-all; }

@media (prefers-reduced-motion: reduce) {
  .imperial-flow-frame,
  .commander-spotlight { animation: none; }
}
`;

const GUILD_LOGO_BASE = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2026_guild_logo/';
const GUILD_LOGOS: Record<string, string> = {
  Ruby: `${GUILD_LOGO_BASE}1-Ruby.webp`,
  '빛나는 은하수': `${GUILD_LOGO_BASE}1-Milkyway.webp`,
  '암흑장미': `${GUILD_LOGO_BASE}1-Darkrose.webp`,
  '에메랄드': `${GUILD_LOGO_BASE}1-EMERALD.webp`,
  RISING: `${GUILD_LOGO_BASE}1-RISING.webp`,
  '라이징': `${GUILD_LOGO_BASE}1-RISING.webp`,
  '아블루션': `${GUILD_LOGO_BASE}2-Ablution.webp`,
  '루나 네이비': `${GUILD_LOGO_BASE}2-LunaNavy.webp`,
  '피닉스': `${GUILD_LOGO_BASE}2-Phoenix.webp`,
  Phoenix: `${GUILD_LOGO_BASE}2-Phoenix.webp`,
  '슈퍼노바': `${GUILD_LOGO_BASE}2-Supernova.webp`,
  '와사비': `${GUILD_LOGO_BASE}2-Wasabi.webp`,
};

const FINAL_BATTLE_ROSTERS: Record<string, string[]> = {
  Ruby: ['김서영', '박시우', '이현석', '정우림', '한서현'],
  '빛나는 은하수': ['김종현', '민사랑', '이아정', '지담'],
};

export function RecordsGuildHegemonyHall({ entries }: { entries: HallOfGloryEntry[] }) {
  const seasonChampions = pickMany(entries, ['SEASON_CHAMPION', 'GUILD_SEASON_CHAMPION'], ['시즌 최종 우승', '최종 우승 길드']);
  const singleMonthRows = pickMany(entries, ['HIGHEST_SINGLE_MONTH_GS', 'TOP_SINGLE_MONTH_GS', 'GUILD_TOP_SINGLE_MONTH_GS'], ['단일 월', '단일 월 전과']);
  const commanderRows = [...entries]
    .filter((entry) =>
      entry.record_type === 'BEST_MONTHLY_CONTRIBUTION_RATE'
      || entry.record_type === 'BEST_SEASON_CONTRIBUTION_RATE'
    )
    .sort((a, b) => {
      const typeOrder = (entry: HallOfGloryEntry) =>
        entry.record_type === 'BEST_MONTHLY_CONTRIBUTION_RATE' ? 0 : 1;
      return typeOrder(a) - typeOrder(b);
    });
  const finalBattle = pickOne(entries, ['CLOSEST_SEASON_WIN', 'CLOSEST_FINAL_BATTLE'], ['근소한 시즌 우승', '마지막 전투']);
  const recordCount = new Set(entries.map((entry) => entry.record_type)).size;

  return (
    <>
      <style>{GUILD_HEGEMONY_STYLE}</style>
      <section
        id="hall-guild_hegemony"
        className="scroll-mt-24 overflow-hidden rounded-[30px] border border-red-200/18 bg-[radial-gradient(circle_at_50%_-12%,rgba(153,51,39,0.17),transparent_28%),radial-gradient(circle_at_88%_20%,rgba(255,214,143,0.05),transparent_24%),linear-gradient(180deg,rgba(36,18,18,0.99),rgba(20,10,11,0.995)_52%,rgba(11,8,9,1))] shadow-[0_30px_82px_rgba(0,0,0,0.32)]"
      >
        <HallHeader recordCount={recordCount} />

        <div className="space-y-10 px-4 py-8 sm:px-7 sm:py-10 lg:px-9">
          {seasonChampions.length > 0 && <VictorsStandard entries={seasonChampions} />}
          {singleMonthRows.length > 0 && <StrongestMonth rows={singleMonthRows} />}
          {commanderRows.length > 0 && <FieldHonors rows={commanderRows} />}
          {finalBattle && <FinalBattle entry={finalBattle} />}
        </div>
      </section>
    </>
  );
}

function HallHeader({ recordCount }: { recordCount: number }) {
  return (
    <header className="relative overflow-hidden border-b border-red-100/10 px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-2/5 bg-[radial-gradient(circle_at_80%_50%,rgba(168,66,53,0.14),transparent_56%)]" />
      <Swords aria-hidden="true" className="absolute -right-4 -top-8 h-44 w-44 text-red-100/[0.025] sm:h-56 sm:w-56" strokeWidth={1.0} />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[22px] border border-red-200/24 bg-[radial-gradient(circle,rgba(191,84,66,0.18),rgba(40,20,19,0.88)_72%)] text-red-50 shadow-[0_0_30px_rgba(188,83,63,0.13)] sm:h-[72px] sm:w-[72px]">
            <Shield className="h-8 w-8 sm:h-9 sm:w-9" strokeWidth={1.55} />
          </div>
          <div>
            <div className="text-xs font-black tracking-[0.22em] text-red-100/78">HALL 06 · THE WAR ARCHIVE</div>
            <h3 className="mt-1.5 font-display text-3xl text-red-50 sm:text-4xl [word-break:keep-all]">길드 패권사</h3>
            <p className="mt-2 max-w-3xl text-sm font-bold leading-7 text-red-50/82 sm:text-base [word-break:keep-all]">
              개인이 아니라 길드 전체가 맞붙었던 전장의 기록.<br />
              승전, 전과, 공훈, 그리고 가장 치열했던 마지막 전투를 보존합니다.
            </p>
          </div>
        </div>
        <div className="w-fit rounded-full border border-red-100/18 bg-black/18 px-4 py-2 text-center">
          <div className="font-display text-2xl text-red-100">{recordCount}</div>
          <div className="text-[10px] font-black tracking-[0.12em] text-red-50/72">전장 기록</div>
        </div>
      </div>
    </header>
  );
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="mx-auto max-w-4xl text-center">
      <div className="text-[11px] font-black tracking-[0.22em] text-red-200/78">{eyebrow}</div>
      <h4 className="mt-2 font-display text-2xl text-red-50 sm:text-3xl [word-break:keep-all]">{title}</h4>
      <p className="mx-auto mt-2 max-w-3xl whitespace-pre-line text-sm font-semibold leading-7 text-red-50/78 [word-break:keep-all]">{description}</p>
    </div>
  );
}

function seasonChampionRecords(entries: HallOfGloryEntry[]) {
  const records = entries.map((entry) => {
    const guildName = firstString(entry, ['guild_name', 'winner_guild_name']) || entry.subject_display_name;
    const label = entry.season_label || firstString(entry, ['season_label']) || entry.period_label || '';
    const season = label.match(/시즌\s*(\d+)|(?:^|\s)(\d+)\s*학기/);
    const seasonNumber = Number(season?.[1] || season?.[2]) || 0;
    const year = entry.school_year ?? Number(label.match(/\b(\d{4})\b/)?.[1] || 0);
    const roster = firstStringArray(entry, ['champion_roster', 'roster', 'members']).map((name) => name.trim());

    return {
      entry,
      guildName,
      year,
      seasonNumber,
      seasonLabel: seasonNumber && year ? `${year} 시즌 ${seasonNumber}` : label || '시즌',
      date: firstString(entry, ['season_end']) || entry.occurred_on || '',
      seasonId: valueMeta(entry, ['season_id']),
      logo: firstString(entry, ['guild_logo_url_at_close', 'guild_logo_url']) || GUILD_LOGOS[guildName],
      roster,
    };
  });

  // The curated record and the locked-season calculation can describe the same champion.
  const unique = new Map<string, (typeof records)[number]>();
  for (const record of records) {
    const seasonKey = record.seasonNumber
      || record.seasonId
      || record.seasonLabel.replace(/\s+/g, '');
    const key = JSON.stringify([record.year, seasonKey, record.guildName.toLocaleLowerCase('ko')]);
    const previous = unique.get(key);
    if (!previous || (!previous.roster.length && record.roster.length)) unique.set(key, record);
  }

  return [...unique.values()].sort((a, b) =>
    b.year - a.year
    || b.seasonNumber - a.seasonNumber
    || b.date.localeCompare(a.date)
    || (b.seasonId ?? 0) - (a.seasonId ?? 0)
  );
}

function VictorCrest({ logo }: { logo?: string }) {
  const [failedLogo, setFailedLogo] = useState<string>();
  if (!logo || failedLogo === logo) return <Trophy aria-hidden="true" strokeWidth={1.4} />;
  return <img src={logo} alt="" onError={() => setFailedLogo(logo)} />;
}

function VictorsStandard({ entries }: { entries: HallOfGloryEntry[] }) {
  const records = seasonChampionRecords(entries);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = records.find(({ entry }) => entry.record_key === selectedKey) ?? records[0];
  if (!selected) return null;

  const years = [...new Set(records.map(({ year }) => year))];
  const yearRecords = records.filter(({ year }) => year === selected.year);
  const { entry, guildName, logo, seasonLabel, roster } = selected;

  return (
    <section className="victors-standard mx-auto max-w-4xl" aria-labelledby="victors-heading">
      <h4 id="victors-heading" className="victors-heading font-display">시즌을 제패한 군기</h4>

      {records.length > 1 && (
        <nav className="victors-navigation" aria-label="시즌 우승 기록 선택">
          <div className="victors-season-list">
            {yearRecords.map((record) => (
              <button
                key={record.entry.record_key}
                type="button"
                className="victors-season"
                aria-pressed={record.entry.record_key === entry.record_key}
                onClick={() => setSelectedKey(record.entry.record_key)}
              >
                <VictorCrest logo={record.logo} />
                <span>
                  <small>{record.seasonLabel}</small>
                  <strong>{record.guildName}</strong>
                </span>
              </button>
            ))}
          </div>
          {years.length > 1 && (
            <select
              className="victors-year"
              aria-label="우승 기록 연도"
              value={selected.year}
              onChange={(event) => {
                const firstOfYear = records.find(({ year }) => year === Number(event.target.value));
                if (firstOfYear) setSelectedKey(firstOfYear.entry.record_key);
              }}
            >
              {years.map((year) => <option key={year} value={year}>{year ? `${year}년` : '연도 미상'}</option>)}
            </select>
          )}
        </nav>
      )}

      <article className="victors-stage" aria-live="polite">
        <div className="victors-identity">
          <div className="victors-crest"><VictorCrest logo={logo} /></div>
          <div>
            <p className="victors-caption">{seasonLabel} 우승</p>
            <p className="victors-name font-display">{guildName}</p>
            {entry.value_primary != null && (
              <p className="victors-score">{formatNumber(entry.value_primary)}<span>{entry.unit || 'GS'}</span></p>
            )}
          </div>
        </div>
        <div className="victors-roster">
          <h5>우승 길드 로스터</h5>
          {roster.length ? (
            <ul data-count={roster.length}>
              {roster.map((name, index) => <li key={`${index}-${name}`}><span>{name}</span></li>)}
            </ul>
          ) : <p className="text-sm text-red-50">확정 로스터 기록 없음</p>}
        </div>
      </article>
    </section>
  );
}

function StrongestMonth({ rows }: { rows: HallOfGloryEntry[] }) {
  const sorted = [...rows].sort(sortByRankThenValue);
  const top = sorted[0];
  const rest = sorted.slice(1, 5);

  return (
    <div className="guild-single-month space-y-5">
      <SectionHeading
        eyebrow="단일 월 전과 기록"
        title="가장 강력했던 단일 월 전과"
        description="한 달 동안 길드가 쌓아 올린 가장 높은 전과를 비교하여 보존합니다."
      />

      <div className="guild-month-grid">
        {top && <TopSingleMonthRelic entry={top} />}
        <div className="guild-month-rest">
          {rest.map((entry) => (
            <CompactMonthRelic key={entry.id} entry={entry} />
          ))}
        </div>
      </div>
    </div>
  );
}

function TopSingleMonthRelic({ entry }: { entry: HallOfGloryEntry }) {
  const guildName = firstString(entry, ['guild_name']) || entry.subject_display_name;
  const logo = GUILD_LOGOS[guildName];
  const goal = goalFor(entry);
  const percent = completionPercent(entry, goal);
  const score = `${formatNumber(entry.value_primary ?? 0)} / ${formatNumber(goal)} GS`;

  return (
    <article className="imperial-flow-frame relative min-w-0 overflow-hidden rounded-[28px] p-[2.5px]">
      <div className="relative flex h-full min-w-0 flex-col justify-center overflow-hidden rounded-[25px] bg-[radial-gradient(circle_at_10%_20%,rgba(255,230,168,0.12),transparent_32%),linear-gradient(180deg,rgba(48,24,15,0.97),rgba(17,10,10,0.98))] px-5 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-black tracking-[0.12em] text-amber-100">1위 · 최강의 한 달</div>
          <RecordBadge live={entry.source_kind === 'PRODUCTION_DERIVED'} compact />
        </div>
        <div className="guild-month-identity mt-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[18px] border border-amber-100/28 bg-black/18 sm:h-20 sm:w-20">
            {logo ? <img src={logo} alt="" aria-hidden="true" className="h-14 w-14 object-contain sm:h-16 sm:w-16" /> : <Shield className="h-9 w-9 text-amber-50" strokeWidth={1.4} />}
          </div>
          <div className="min-w-0 text-center">
            <div className="guild-month-top-name font-display text-amber-50">{guildName}</div>
            <div className="mt-2 text-sm font-bold text-red-50">{entry.period_label}</div>
          </div>
        </div>

        <div className="mt-6 rounded-[22px] border border-amber-100/18 bg-black/18 px-4 py-5 text-center sm:px-5">
          <div className="guild-month-top-score font-display tracking-[-0.035em] text-amber-50">{score}</div>
          <div className="mt-2 font-display text-lg text-amber-100 sm:text-xl">({percent.toFixed(2)}%)</div>
        </div>
      </div>
    </article>
  );
}

function CompactMonthRelic({ entry }: { entry: HallOfGloryEntry }) {
  const guildName = firstString(entry, ['guild_name']) || entry.subject_display_name;
  const logo = GUILD_LOGOS[guildName];
  const goal = goalFor(entry);
  const percent = completionPercent(entry, goal);
  return (
    <article className="guild-month-compact rounded-[18px] border border-red-100/22 bg-[linear-gradient(180deg,rgba(47,20,20,0.82),rgba(14,10,11,0.96))]">
      <div className="flex items-center justify-center gap-2">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-red-100/20 bg-black/20">
          {logo ? <img src={logo} alt="" aria-hidden="true" className="h-8 w-8 object-contain" /> : <Shield className="h-5 w-5 text-red-50" strokeWidth={1.4} />}
        </div>
        <div className="text-sm font-black text-amber-100">{ordinalLabel(entry.rank_position)}</div>
      </div>
      <div className="guild-month-name font-display text-red-50">{guildName}</div>
      <div className="mt-auto min-w-0">
        <div className="guild-month-score font-extrabold text-red-50">
          {formatNumber(entry.value_primary ?? 0)} / {formatNumber(goal)} GS
        </div>
        <div className="mt-1 text-sm font-bold text-amber-100">({percent.toFixed(2)}%)</div>
        <div className="mt-1 text-xs font-bold text-red-50">{entry.period_label}</div>
      </div>
    </article>
  );
}

function FieldHonors({ rows }: { rows: HallOfGloryEntry[] }) {
  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="지휘관 공훈"
        title="전선에서 가장 크게 기여한 지휘관들"
        description="전장에서 가장 화려하게 공훈을 세운 장수들의 이름과 전공을 따로 기립니다."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((entry) => (
          <CommanderRelic key={entry.id} entry={entry} featured={entry.record_type === 'BEST_MONTHLY_CONTRIBUTION_RATE'} />
        ))}
      </div>
    </div>
  );
}

function CommanderRelic({ entry, featured = false }: { entry: HallOfGloryEntry; featured?: boolean }) {
  const title = entry.record_type === 'BEST_MONTHLY_CONTRIBUTION_RATE'
    ? '역대 최고 월간 개인 기여도'
    : entry.record_type === 'BEST_SEASON_CONTRIBUTION_RATE'
      ? '역대 최고 시즌 개인 기여도'
      : entry.title;
  const unit = entry.unit?.trim() || '점';
  const rawScore = entry.value_primary ?? 0;
  const displayScore = entry.record_type === 'BEST_SEASON_CONTRIBUTION_RATE' ? Math.round(rawScore) : rawScore;
  const score = unit === '점'
    ? `${formatNumber(displayScore)}점`
    : `${formatNumber(displayScore)} ${unit}`;

  return (
    <article className={`relative overflow-hidden rounded-[26px] border px-5 py-5 text-center ${featured ? 'border-amber-100/26 bg-[radial-gradient(circle_at_50%_0%,rgba(255,214,135,0.16),transparent_34%),linear-gradient(180deg,rgba(84,35,24,0.84),rgba(18,10,11,0.97))] shadow-[0_0_32px_rgba(255,193,94,0.11)]' : 'border-red-100/18 bg-[radial-gradient(circle_at_50%_0%,rgba(236,116,81,0.12),transparent_34%),linear-gradient(180deg,rgba(53,20,20,0.82),rgba(14,10,11,0.96))] shadow-[0_0_24px_rgba(171,62,42,0.09)]'}`}>
      <div aria-hidden="true" className={`commander-spotlight absolute left-1/2 top-0 h-[180px] w-[62%] -translate-x-1/2 bg-[linear-gradient(180deg,rgba(255,247,220,0.22),rgba(255,247,220,0.02),transparent)] blur-lg ${featured ? 'opacity-40' : 'opacity-28'}`} />
      <div className="relative">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-100/22 bg-black/18 text-amber-100 shadow-[0_0_18px_rgba(255,205,116,0.09)]">
          <Medal className="h-5 w-5" strokeWidth={1.6} />
        </div>
        <div className="mt-3 text-[10px] font-black tracking-[0.16em] text-red-100/76">지휘관 공훈</div>
        <div className="mt-2 [overflow-wrap:anywhere] [word-break:keep-all] font-display text-3xl text-red-50 sm:text-[2.2rem]">{entry.subject_display_name}</div>
        <div className="mt-1 text-base font-bold text-red-50/88">{title}</div>
        {entry.period_label && <div className="mt-1 [overflow-wrap:anywhere] text-sm font-bold text-red-50/84">{entry.period_label}</div>}
        <div className="mt-4 [overflow-wrap:anywhere] [word-break:keep-all] font-display text-[2rem] leading-none text-amber-100 sm:text-[2.35rem]">{score}</div>
        <div className="mt-3"><RecordBadge live={entry.source_kind === 'PRODUCTION_DERIVED'} compact /></div>
      </div>
    </article>
  );
}

function FinalBattle({ entry }: { entry: HallOfGloryEntry }) {
  const victor = firstString(entry, ['winner_guild_name', 'victor_guild_name', 'winner']) || entry.subject_display_name;
  const runnerUp = firstString(entry, ['runner_up_guild_name', 'loser_guild_name', 'runner_up']) || '준우승 길드';
  const runnerUpScore = valueMeta(entry, ['runner_up_gs', 'loser_gs']) ?? 0;
  // 자동 산정 기록은 value_primary 에 두 길드의 점수 차이를 담는다.
  const victorScore = valueMeta(entry, ['winner_gs', 'victor_gs']) ?? runnerUpScore + Number(entry.value_primary ?? 0);
  const marginGs = Math.abs(victorScore - runnerUpScore);
  const marginPct = valueMeta(entry, ['margin_pct', 'difference_pct', 'display_margin_percent', 'margin_percent'])
    ?? (victorScore > 0 ? (marginGs / victorScore) * 100 : 0);

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="최후의 접전"
        title="가장 치열했던 마지막 전투"
        description="패권을 결정지은 마지막 순간. 두 길드의 전과와 아주 미세한 차이까지 함께 새깁니다."
      />
      <article className="guild-final-battle overflow-hidden rounded-[30px] border border-red-100/20 bg-[radial-gradient(circle_at_50%_0%,rgba(171,62,42,0.14),transparent_34%),linear-gradient(180deg,rgba(40,18,18,0.92),rgba(13,9,10,0.98))] px-5 py-6 shadow-[0_0_30px_rgba(154,55,36,0.10)] sm:px-6 sm:py-7">
        <div className="guild-final-grid">
          <BattleSide title="최종 우승" guildName={victor} score={victorScore} roster={FINAL_BATTLE_ROSTERS[victor] ?? []} winner />
          <DifferenceSeal marginGs={marginGs} marginPct={marginPct} live={entry.source_kind === 'PRODUCTION_DERIVED'} />
          <BattleSide title="최종 준우승" guildName={runnerUp} score={runnerUpScore} roster={FINAL_BATTLE_ROSTERS[runnerUp] ?? []} note={runnerUp === '빛나는 은하수' ? '시즌 유일의 4인 길드' : undefined} />
        </div>
      </article>
    </div>
  );
}

function DifferenceSeal({ marginGs, marginPct, live }: { marginGs: number; marginPct: number; live: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-[220px] flex-col items-center justify-center rounded-[22px] border border-amber-100/18 bg-[radial-gradient(circle_at_50%_0%,rgba(255,222,146,0.09),transparent_45%),rgba(0,0,0,0.20)] px-4 py-5 text-center lg:max-w-none">
      <div className="text-[10px] font-black tracking-[0.18em] text-red-100/78">최종 격차</div>
      <div className="mt-1 whitespace-nowrap text-sm font-bold text-red-50/88">{formatNumber(marginGs)} GS</div>
      <div className="mt-2 [overflow-wrap:anywhere] [word-break:keep-all] font-display text-4xl text-amber-100">{marginPct.toFixed(2)}%</div>
      <div className="mt-3"><RecordBadge live={live} compact /></div>
    </div>
  );
}

function BattleSide({ title, guildName, score, roster, note, winner = false }: { title: string; guildName: string; score: number; roster: string[]; note?: string; winner?: boolean }) {
  const logo = GUILD_LOGOS[guildName];
  const guildNameSize = guildName.length >= 6
    ? 'text-[1.55rem] sm:text-[1.85rem]'
    : 'text-[2rem] sm:text-[2.25rem]';

  const content = (
    <div className={`rounded-[24px] px-4 py-5 text-center ${winner ? 'bg-[radial-gradient(circle_at_50%_0%,rgba(255,226,160,0.12),transparent_34%),linear-gradient(180deg,rgba(88,37,25,0.58),rgba(20,10,11,0.95))] shadow-[0_0_24px_rgba(255,194,90,0.10)]' : 'border border-red-100/18 bg-[linear-gradient(180deg,rgba(52,22,22,0.54),rgba(13,10,11,0.96))]'}`}>
      <div className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-black ${winner ? 'border-amber-100/24 bg-amber-100/[0.06] text-amber-100' : 'border-red-100/18 bg-red-100/[0.04] text-red-50/90'}`}>
        {winner ? <Trophy className="h-3.5 w-3.5" strokeWidth={1.6} /> : <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.6} />}
        {title}
      </div>
      <div className="mt-4 flex items-center justify-center">
        <div className={`flex h-20 w-20 items-center justify-center rounded-[20px] border ${winner ? 'border-amber-100/22 bg-black/22' : 'border-red-100/18 bg-black/18'}`}>
          {logo ? (
            <img src={logo} alt="" aria-hidden="true" className="h-16 w-16 object-contain" />
          ) : (
            <Shield className={`h-9 w-9 ${winner ? 'text-amber-100' : 'text-red-50/84'}`} strokeWidth={1.4} />
          )}
        </div>
      </div>
      <div className={`mx-auto mt-4 max-w-full [overflow-wrap:anywhere] [word-break:keep-all] font-display leading-none ${guildNameSize} ${winner ? 'text-amber-50' : 'text-red-50'}`}>{guildName}</div>
      <div className={`mt-3 [overflow-wrap:anywhere] [word-break:keep-all] font-display text-3xl ${winner ? 'text-amber-100' : 'text-red-50'} sm:text-[2.25rem]`}>{formatNumber(score)} GS</div>
      {note && <div className="mt-2 text-sm font-bold text-slate-100/88">{note}</div>}
      {roster.length > 0 && (
        <div className="mt-4 rounded-[18px] border border-white/10 bg-black/18 px-3 py-3">
          <div className="text-[11px] font-black tracking-[0.14em] text-slate-100/88">함께 싸운 길드원</div>
          <BattleRoster names={roster} />
        </div>
      )}
    </div>
  );

  if (winner) {
    return <div className="imperial-flow-frame self-center overflow-hidden rounded-[27px] p-[2px]">{content}</div>;
  }

  return <div className="self-center">{content}</div>;
}

function BattleRoster({ names }: { names: string[] }) {
  if (names.length === 5) {
    return (
      <div className="mt-3 space-y-2">
        <div className="mx-auto grid max-w-[230px] grid-cols-2 gap-2">
          {names.slice(0, 2).map((name) => <BattleRosterChip key={name} name={name} />)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {names.slice(2).map((name) => <BattleRosterChip key={name} name={name} />)}
        </div>
      </div>
    );
  }

  return (
    <div className={`mt-3 grid gap-2 ${names.length === 4 ? 'grid-cols-2' : 'grid-cols-2'}`}>
      {names.map((name) => <BattleRosterChip key={name} name={name} />)}
    </div>
  );
}

function BattleRosterChip({ name }: { name: string }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere] rounded-[13px] border border-white/10 bg-white/[0.03] px-2 py-2 text-center text-sm font-extrabold text-slate-50 sm:text-[15px]">
      {name}
    </div>
  );
}

function RecordBadge({ live, compact = false }: { live: boolean; compact?: boolean }) {
  return (
    <span className={`inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 font-black ${compact ? 'text-[11px]' : 'text-xs'} ${live ? 'border-red-100/24 bg-red-100/[0.05] text-red-50/92' : 'border-amber-100/22 bg-amber-100/[0.055] text-amber-100'}`}>
      <ShieldCheck className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={1.55} />
      {live ? '현재 공식 기록' : '공식 확정 기록'}
    </span>
  );
}

function pickOne(entries: HallOfGloryEntry[], recordTypes: string[], titleHints: string[]) {
  return pickMany(entries, recordTypes, titleHints)[0] ?? null;
}

function pickMany(entries: HallOfGloryEntry[], recordTypes: string[], titleHints: string[]) {
  return [...entries]
    .filter((entry) => {
      if (recordTypes.includes(entry.record_type)) return true;
      return titleHints.some((hint) => entry.title?.includes(hint) || entry.subtitle?.includes(hint));
    })
    .sort(sortByRankThenValue);
}

function sortByRankThenValue(a: HallOfGloryEntry, b: HallOfGloryEntry) {
  const rankA = a.rank_position ?? Number.MAX_SAFE_INTEGER;
  const rankB = b.rank_position ?? Number.MAX_SAFE_INTEGER;
  if (rankA !== rankB) return rankA - rankB;
  const valueA = a.value_primary ?? -Number.MAX_SAFE_INTEGER;
  const valueB = b.value_primary ?? -Number.MAX_SAFE_INTEGER;
  if (valueA !== valueB) return valueB - valueA;
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.subject_display_name.localeCompare(b.subject_display_name, 'ko');
}

function valueMeta(entry: HallOfGloryEntry, keys: string[]) {
  for (const key of keys) {
    const value = entry.metadata?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  }
  return null;
}

function firstString(entry: HallOfGloryEntry, keys: string[]) {
  for (const key of keys) {
    const value = entry.metadata?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function firstStringArray(entry: HallOfGloryEntry, keys: string[]) {
  for (const key of keys) {
    const value = entry.metadata?.[key];
    if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string' && v.trim() !== '');
    if (typeof value === 'string' && value.trim()) return value.split(',').map((part) => part.trim()).filter(Boolean);
  }
  return [];
}

function goalFor(entry: HallOfGloryEntry) {
  if (typeof entry.denominator === 'number' && Number.isFinite(entry.denominator) && entry.denominator > 0) return entry.denominator;
  return valueMeta(entry, ['goal_gs', 'target_gs']) ?? 10000;
}

function completionPercent(entry: HallOfGloryEntry, goal: number) {
  const stored = valueMeta(entry, ['completion_pct', 'completion_percent', 'percent']);
  if (stored != null) return stored;
  const score = Number(entry.value_primary ?? 0);
  return goal > 0 ? (score / goal) * 100 : 0;
}

function ordinalLabel(rank?: number | null) {
  if (rank == null) return '기록';
  return `${rank}위`;
}

