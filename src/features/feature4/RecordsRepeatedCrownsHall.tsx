import type { ReactNode } from 'react';
import {
  Crown,
  LockKeyhole,
  Medal,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { HallOfGloryEntry } from '@/lib/rpc/records_history_rpc';
import { formatNumber } from '@/lib/utils/format';

const CROWN_HALL_STYLE = `
@keyframes crownHaloBreath {
  0%,100% { opacity:.30; transform:scale(.97); }
  50% { opacity:.62; transform:scale(1.03); }
}
@keyframes crownThreadFlow {
  0% { transform:translateX(-130%); opacity:0; }
  18% { opacity:.50; }
  52% { transform:translateX(180%); opacity:.08; }
  100% { transform:translateX(180%); opacity:0; }
}
@keyframes secondCrownOrbit {
  from { transform:rotate(0deg); }
  to { transform:rotate(360deg); }
}
@keyframes secondCrownGlow {
  0%,100% { box-shadow:0 0 18px rgba(236,143,168,.16),0 0 38px rgba(255,205,118,.10); }
  50% { box-shadow:0 0 30px rgba(245,157,181,.28),0 0 58px rgba(255,211,126,.18); }
}
.crown-halo-breath { animation:crownHaloBreath 6.4s ease-in-out infinite; }
.crown-thread-flow { animation:crownThreadFlow 8.8s ease-in-out infinite; }
.second-crown-flow-frame {
  position:relative;
  overflow:hidden;
  isolation:isolate;
  animation:secondCrownGlow 4.8s ease-in-out infinite;
}
.second-crown-flow-frame::before {
  content:'';
  position:absolute;
  inset:-65%;
  z-index:0;
  background:conic-gradient(
    from 0deg,
    transparent 0deg 34deg,
    rgba(255,231,174,.20) 56deg,
    rgba(255,246,207,.92) 76deg,
    rgba(236,143,168,.50) 96deg,
    transparent 118deg 214deg,
    rgba(255,216,139,.26) 236deg,
    rgba(255,240,194,.82) 258deg,
    rgba(218,111,145,.42) 278deg,
    transparent 304deg 360deg
  );
  animation:secondCrownOrbit 7.2s linear infinite;
}
.second-crown-inner { position:relative; z-index:1; }

/* The court is nested in a narrower records panel, so use its own width. */
.contender-court {
  container: contender-court / inline-size;
}
.contender-layout {
  display:grid;
  gap:14px;
  width:100%;
  max-width:960px;
  margin-inline:auto;
}
.contender-secondary {
  display:flex;
  flex-wrap:wrap;
  justify-content:center;
  align-items:stretch;
  gap:14px;
}
.contender-rank {
  width:100%;
  min-width:0;
  box-sizing:border-box;
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:12px;
  padding:14px;
  border:1px solid rgba(253,228,235,.20);
  border-radius:22px;
  background:linear-gradient(180deg,rgba(67,32,48,.48),rgba(21,12,23,.92));
  text-align:center;
}
.contender-rank--first {
  border-color:rgba(255,225,157,.34);
  background:radial-gradient(ellipse at 50% 0%,rgba(255,213,139,.10),transparent 65%),
             linear-gradient(180deg,rgba(79,36,52,.62),rgba(23,12,24,.94));
  box-shadow:0 0 24px rgba(255,190,95,.07);
}
.contender-rank--fourth {
  background:rgba(0,0,0,.15);
}
.contender-rank-heading {
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  justify-content:center;
  gap:8px;
  color:#fdf2f8;
}
.contender-rank-label {
  display:inline-flex;
  align-items:center;
  justify-content:center;
  min-height:32px;
  padding:4px 12px;
  border:1px solid rgba(253,228,235,.30);
  border-radius:999px;
  background:rgba(253,228,235,.06);
  color:#ffe4e6;
  font-size:15px;
  line-height:1.25;
}
.contender-rank--first .contender-rank-label {
  border-color:rgba(255,225,157,.42);
  background:rgba(255,225,157,.08);
  color:#fef3c7;
}
.contender-seats {
  width:100%;
  flex:1;
  display:flex;
  flex-wrap:wrap;
  align-items:stretch;
  justify-content:center;
  gap:10px;
}
.contender-seat {
  box-sizing:border-box;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  flex:0 0 100%;
  min-width:0;
  max-width:280px;
  padding:12px 8px;
  border:1px solid rgba(253,228,235,.20);
  border-radius:16px;
  background:linear-gradient(180deg,rgba(111,53,75,.22),rgba(18,11,20,.78));
}
.contender-rank--first .contender-seat {
  max-width:460px;
  padding-block:16px;
  border-color:rgba(255,225,157,.25);
}
.contender-rank[data-single="true"] .contender-seat {
  border:0;
  padding:4px 0 2px;
  background:none;
  max-width:100%;
}
.contender-rank[data-single="true"].contender-rank--first,
.contender-rank[data-single="true"].contender-rank--fourth {
  max-width:390px;
  justify-self:center;
}
.contender-secondary > .contender-rank {
  flex:1 1 100%;
  max-width:473px;
}
.contender-seat-name,
.contender-seat-brand {
  max-width:100%;
  overflow-wrap:anywhere;
  word-break:keep-all;
}
.contender-seat-name {
  font-size:clamp(17px,2.7cqi,23px);
  line-height:1.35;
}
.contender-rank--first .contender-seat-name {
  font-size:clamp(22px,3.4cqi,30px);
}
.contender-seat-brand {
  min-height:1.35em;
  margin-top:3px;
  color:#f4cdd8;
  font-size:13px;
  line-height:1.35;
}
.contender-seat-value {
  margin-top:6px;
  color:#fef3c7;
  font-size:22px;
  line-height:1.2;
}
.contender-rank--first .contender-seat-value {
  font-size:26px;
}
.contender-rank--fourth .contender-seat-name {
  font-size:clamp(16px,2.5cqi,20px);
}
@container contender-court (min-width:340px) {
  .contender-rank--first:not([data-single="true"]) .contender-seat,
  .contender-rank--fourth:not([data-single="true"]) .contender-seat {
    flex-basis:calc((100% - 10px) / 2);
  }
  .contender-secondary > .contender-rank {
    flex-basis:calc((100% - 14px) / 2);
  }
}
@container contender-court (min-width:500px) {
  .contender-rank--fourth:not([data-single="true"]) .contender-seat {
    flex-basis:calc((100% - 20px) / 3);
  }
  .contender-rank--fourth[data-count="2"] .contender-seat,
  .contender-rank--fourth[data-count="4"] .contender-seat {
    flex-basis:calc((100% - 10px) / 2);
  }
}
@container contender-court (min-width:650px) {
  .contender-rank--fourth[data-count="4"] .contender-seat {
    flex-basis:calc((100% - 30px) / 4);
  }
  .contender-secondary .contender-rank:not([data-single="true"]) .contender-seat {
    flex-basis:calc((100% - 10px) / 2);
  }
}
@container contender-court (min-width:820px) {
  .contender-rank--fourth[data-count="5"] .contender-seat {
    flex-basis:calc((100% - 40px) / 5);
  }
}

@media (prefers-reduced-motion: reduce) {
  .crown-halo-breath,.crown-thread-flow,.second-crown-flow-frame,.second-crown-flow-frame::before { animation:none; }
}
`;

export function RecordsRepeatedCrownsHall({ entries }: { entries: HallOfGloryEntry[] }) {
  const byType = new Map<string, HallOfGloryEntry[]>();
  entries.forEach((entry) => {
    const rows = byType.get(entry.record_type) ?? [];
    rows.push(entry);
    byType.set(entry.record_type, rows);
  });

  const firstTwo = sortRows(byType.get('FIRST_MVP_2') ?? [])[0];
  const firstThree = sortRows(byType.get('FIRST_MVP_3') ?? [])[0];
  const finalistRows = sortRows(byType.get('MOST_MVP_FINALS') ?? []);
  const recordCount = new Set(entries.map((entry) => entry.record_type)).size;

  return (
    <>
      <style>{CROWN_HALL_STYLE}</style>
      <section
        id="hall-repeated_crowns"
        className="scroll-mt-24 overflow-hidden rounded-[30px] border border-rose-200/22 bg-[radial-gradient(circle_at_50%_-8%,rgba(223,124,151,0.12),transparent_27%),radial-gradient(circle_at_88%_24%,rgba(255,213,142,0.055),transparent_24%),linear-gradient(180deg,rgba(48,22,35,0.985),rgba(23,12,24,0.995)_48%,rgba(12,8,16,1))] shadow-[0_28px_76px_rgba(0,0,0,0.27)]"
      >
        <CrownHallHeader recordCount={recordCount} />
        <div className="space-y-12 px-4 py-8 sm:px-7 sm:py-10 lg:px-9">
          <WingHeading
            eyebrow="THE SECOND CROWN"
            title="왕관은 한 번으로 끝나지 않았다"
            description="월간 MVP의 왕관을 가장 먼저 두 번 들어 올린 순간. 반복된 영예가 하나의 계보가 되기 시작한 기록입니다."
          />
          {firstTwo && <SecondCrownRelic entry={firstTwo} />}

          <Divider />

          <WingHeading
            eyebrow="THE SEALED THIRD CROWN"
            title="아직 봉인이 풀리지 않은 세 번째 왕관"
            description="누군가 세 번째 월간 MVP를 가장 먼저 차지하는 순간, 이 봉인된 왕관의 주인이 정해집니다."
          />
          {firstThree && <SealedThirdCrown entry={firstThree} />}

          <Divider />

          <WingHeading
            eyebrow="THE COURT OF CONTENDERS"
            title="왕관을 가장 자주 눈앞에 두었던 자들"
            description={
              <>
                월간 MVP 후보에 가장 많이 오른 기록을 TOP 4 순위까지 보존합니다.<br />
                같은 횟수의 후보들은 공동 순위의 회랑에 함께 이름을 남깁니다.
              </>
            }
          />
          <FinalistCourt rows={finalistRows} />
        </div>
      </section>
    </>
  );
}

function CrownHallHeader({ recordCount }: { recordCount: number }) {
  return (
    <header className="relative overflow-hidden border-b border-rose-100/12 px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
      <div aria-hidden="true" className="crown-halo-breath absolute left-1/2 top-[-115px] h-[270px] w-[540px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(236,143,168,0.13),transparent_67%)] blur-xl" />
      <Crown aria-hidden="true" className="absolute -right-5 -top-9 h-48 w-48 text-rose-100/[0.025] sm:h-60 sm:w-60" strokeWidth={1.0} />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[22px] border border-rose-200/28 bg-[radial-gradient(circle,rgba(226,130,159,0.12),rgba(42,21,34,0.86)_72%)] text-rose-100 shadow-[0_0_26px_rgba(218,111,145,0.10)] sm:h-[72px] sm:w-[72px]">
            <Medal className="h-8 w-8 sm:h-9 sm:w-9" strokeWidth={1.45} />
          </div>
          <div>
            <div className="text-xs font-black tracking-[0.22em] text-rose-100/78">HALL 03 · THE CROWN GALLERY</div>
            <h3 className="mt-1.5 font-display text-3xl text-rose-50 sm:text-4xl [word-break:keep-all]">왕관을 거듭 쓴 자</h3>
            <p className="mt-2 max-w-2xl text-sm font-bold leading-7 text-rose-50/72 sm:text-base [word-break:keep-all]">
              한 번의 영광을 넘어 다시 왕관을 향한 자들.
            </p>
          </div>
        </div>
        <div className="w-fit rounded-full border border-rose-100/18 bg-black/18 px-4 py-2 text-center">
          <div className="font-display text-2xl text-rose-100">{recordCount}</div>
          <div className="text-[10px] font-black tracking-[0.12em] text-rose-50/55">CROWN RECORDS</div>
        </div>
      </div>
    </header>
  );
}

function WingHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <div className="text-[11px] font-black tracking-[0.22em] text-rose-200/62">{eyebrow}</div>
      <h4 className="mt-2 font-display text-2xl text-rose-50 sm:text-3xl [word-break:keep-all]">{title}</h4>
      <p className="mx-auto mt-2 max-w-2xl text-sm font-semibold leading-7 text-rose-50/60 [word-break:keep-all]">{description}</p>
    </div>
  );
}

function Divider() {
  return <div className="h-px bg-gradient-to-r from-transparent via-rose-100/14 to-transparent" />;
}

function SecondCrownRelic({ entry }: { entry: HallOfGloryEntry }) {
  return (
    <div className="second-crown-flow-frame relative mx-auto max-w-2xl rounded-[28px] p-[2px]">
      <article className="second-crown-inner overflow-hidden rounded-[26px] border border-rose-200/18 bg-[radial-gradient(circle_at_50%_12%,rgba(235,139,164,0.10),transparent_32%),linear-gradient(180deg,rgba(49,24,38,0.96),rgba(19,11,21,0.99))] px-5 py-5 text-center sm:px-7 sm:py-6">
        <div aria-hidden="true" className="absolute inset-x-[12%] top-0 h-px bg-gradient-to-r from-transparent via-rose-50/18 to-transparent" />
        <div aria-hidden="true" className="crown-thread-flow absolute top-[91px] h-px w-[38%] bg-gradient-to-r from-transparent via-amber-100/55 to-transparent" />
        <div className="relative">
          <div className="mx-auto flex max-w-sm items-center justify-center gap-4 sm:gap-6">
            <CrownMedallion index={1} />
            <div className="h-px flex-1 bg-gradient-to-r from-rose-100/8 via-amber-100/30 to-rose-100/8" />
            <CrownMedallion index={2} featured />
          </div>
          <div className="mt-5 text-[9px] font-black tracking-[0.18em] text-rose-200/54">FIRST TO WEAR TWO CROWNS</div>
          <div className="mt-1.5 font-display text-3xl text-rose-50 sm:text-4xl [text-shadow:0_0_16px_rgba(255,203,217,0.11)]">{entry.subject_display_name}</div>
          <div className="mt-2 font-display text-xl text-amber-100 sm:text-2xl">최초의 2회 왕관</div>
          {entry.period_label && <div className="mt-2 text-xs font-bold text-rose-50/62">{entry.period_label} · 두 번째 월간 MVP</div>}
          <div className="mt-3"><CrownRecordBadge live={entry.source_kind === 'PRODUCTION_DERIVED'} /></div>
        </div>
      </article>
    </div>
  );
}

function CrownMedallion({ index, featured = false }: { index: number; featured?: boolean }) {
  return (
    <div className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border sm:h-[72px] sm:w-[72px] ${featured ? 'border-amber-100/32 bg-[radial-gradient(circle,rgba(255,219,148,0.13),rgba(56,29,38,0.88)_72%)] shadow-[0_0_22px_rgba(255,196,100,0.09)]' : 'border-rose-100/20 bg-[radial-gradient(circle,rgba(225,137,162,0.08),rgba(46,24,36,0.88)_72%)]'}`}>
      <Crown className={`h-7 w-7 sm:h-8 sm:w-8 ${featured ? 'text-amber-100' : 'text-rose-100/76'}`} strokeWidth={1.3} />
      <span className="absolute -bottom-2 flex h-5 w-5 items-center justify-center rounded-full border border-rose-100/18 bg-[#27131f] font-display text-[10px] text-rose-50">{index}</span>
    </div>
  );
}

function SealedThirdCrown({ entry }: { entry: HallOfGloryEntry }) {
  return (
    <article className="relative mx-auto max-w-3xl overflow-hidden rounded-[28px] border border-dashed border-rose-200/25 bg-[radial-gradient(circle_at_50%_28%,rgba(166,103,137,0.13),transparent_35%),linear-gradient(180deg,rgba(38,23,35,0.76),rgba(15,10,18,0.96))] px-5 py-7 text-center shadow-[0_0_28px_rgba(255,202,122,0.13),0_0_62px_rgba(190,85,135,0.12)] sm:px-8 sm:py-8">
      <div className="relative flex flex-col items-center">
        <div className="flex items-center justify-center gap-3 sm:gap-5">
          {[1, 2].map((index) => (
            <div key={index} className="flex h-14 w-14 items-center justify-center rounded-full border border-rose-100/17 bg-rose-100/[0.035] text-rose-100/46">
              <Crown className="h-6 w-6" strokeWidth={1.3} />
            </div>
          ))}
          <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-dashed border-amber-100/27 bg-black/20 text-amber-100/54 shadow-[0_0_24px_rgba(255,201,116,0.055)]">
            <Crown className="h-8 w-8" strokeWidth={1.25} />
            <LockKeyhole className="absolute -bottom-2 -right-1 h-7 w-7 rounded-full border border-rose-100/18 bg-[#21121c] p-1.5 text-rose-100/64" />
          </div>
        </div>
        <div className="mt-5 text-[10px] font-black tracking-[0.2em] text-rose-200/52">UNCLAIMED THIRD CROWN</div>
        <div className="mt-2 font-display text-2xl text-rose-50 sm:text-3xl">{entry.subject_display_name}</div>
        <p className="mt-2 max-w-xl text-sm font-semibold leading-7 text-rose-50/55 [word-break:keep-all]">
          세 번째 왕관에 가장 먼저 도달하는 순간, 봉인이 풀리고 새로운 이름이 이 자리에 새겨집니다.
        </p>
      </div>
    </article>
  );
}

function FinalistCourt({ rows }: { rows: HallOfGloryEntry[] }) {
  if (rows.length === 0) return null;

  const ranks = [1, 2, 3, 4].map((rank) => ({
    rank,
    entries: rows.filter((row) => row.rank_position === rank),
  }));
  const [first, second, third, fourth] = ranks;
  const secondary = [second, third].filter((group) => group.entries.length > 0);

  return (
    <div className="contender-court relative overflow-hidden rounded-[30px] border border-rose-100/18 bg-[radial-gradient(circle_at_50%_0%,rgba(211,116,144,0.085),transparent_30%),linear-gradient(180deg,rgba(42,22,34,0.88),rgba(17,10,20,0.98))] px-3 py-5 shadow-[inset_0_0_34px_rgba(246,176,194,0.012)] sm:px-5 sm:py-6">
      <div className="contender-layout">
        {first.entries.length > 0 && <CourtRank rank={first.rank} entries={first.entries} />}
        {secondary.length > 0 && (
          <div className="contender-secondary">
            {secondary.map((group) => <CourtRank key={group.rank} rank={group.rank} entries={group.entries} />)}
          </div>
        )}
        {fourth.entries.length > 0 && <CourtRank rank={fourth.rank} entries={fourth.entries} />}
      </div>
    </div>
  );
}

function CourtRank({ entries, rank }: { entries: HallOfGloryEntry[]; rank: number }) {
  const featured = rank === 1;
  const tied = entries.length > 1;
  const showBrand = rank !== 4;
  const tone = featured ? ' contender-rank--first' : rank === 4 ? ' contender-rank--fourth' : '';
  const label = `${tied ? '공동 ' : ''}${rank}위${rank === 4 && tied ? '의 회랑' : ''}`;

  return (
    <section className={`contender-rank${tone}`} data-single={!tied} data-count={entries.length} aria-label={label}>
      <div className="contender-rank-heading">
        <h5 className="contender-rank-label font-display">{label}</h5>
        {featured && (
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-100">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />역대 최다
          </span>
        )}
      </div>
      <div className="contender-seats">
        {entries.map((entry) => (
          <article key={entry.id} className="contender-seat">
            <div className="contender-seat-name font-display text-rose-50">{entry.school_year != null ? entry.subject_display_name.replace(/\s*\(\d{4}\)$/, '') : entry.subject_display_name}</div>
            {entry.school_year != null && <div className="mt-1 text-sm font-bold text-amber-100">{entry.school_year}년</div>}
            {showBrand && (
              <div className="contender-seat-brand font-bold" aria-hidden={!entry.subject_brand_name}>
                {entry.subject_brand_name || '\u00a0'}
              </div>
            )}
            <div className="contender-seat-value font-display">{formatNumber(entry.value_primary ?? 0)}회</div>
          </article>
        ))}
      </div>
    </section>
  );
}

function CrownRecordBadge({ live }: { live: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-black ${live ? 'border-rose-200/25 bg-rose-100/[0.065] text-rose-100' : 'border-amber-100/24 bg-amber-100/[0.055] text-amber-100'}`}>
      <ShieldCheck className="h-4 w-4" strokeWidth={1.55} />
      {live ? '현재 공식 기록' : '공식 확정 기록'}
    </span>
  );
}

function sortRows(rows: HallOfGloryEntry[]) {
  return [...rows].sort((a, b) => {
    const rankA = a.rank_position ?? Number.MAX_SAFE_INTEGER;
    const rankB = b.rank_position ?? Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.subject_display_name.localeCompare(b.subject_display_name, 'ko');
  });
}
