import {
  Crown,
  Compass,
  Gem,
  ShieldCheck,
  Zap,
  Sparkles,
  Star,
  Stars,
} from 'lucide-react';
import type {
  HallAchievementDetail,
  HallOfGloryEntry,
} from '@/lib/rpc/records_history_rpc';
import { formatNumber } from '@/lib/utils/format';

const CONSTELLATION_STYLE = `
@keyframes constellationPulse {
  0%,100% { opacity:.34; transform:scale(.98); }
  50% { opacity:.72; transform:scale(1.035); }
}
@keyframes constellationDrift {
  0% { transform:translate3d(0,0,0); }
  50% { transform:translate3d(10px,-6px,0); }
  100% { transform:translate3d(0,0,0); }
}
@keyframes starNodeGlow {
  0%,100% { box-shadow:0 0 10px rgba(202,229,255,.18),0 0 26px rgba(133,178,255,.08); }
  50% { box-shadow:0 0 18px rgba(224,239,255,.34),0 0 34px rgba(145,184,255,.14); }
}
.constellation-pulse { animation:constellationPulse 5.8s ease-in-out infinite; }
.constellation-drift { animation:constellationDrift 9s ease-in-out infinite; }
.constellation-star-node { animation:starNodeGlow 4.6s ease-in-out infinite; }

@keyframes celestialOrbit { to { transform:rotate(360deg); } }
@keyframes celestialGleam { 0%,100% { opacity:.55; } 50% { opacity:1; } }
.celestial-wing {
  --celestial-a:#66f3e0;
  --celestial-b:#ffe2a0;
  --celestial-c:#78b4ff;
  --celestial-rgb:102,243,224;
  --celestial-rim:rgba(144,245,225,.46);
  --celestial-glow:rgba(102,243,224,.14);
  --celestial-night:#081c2e;
  --celestial-panel:linear-gradient(145deg,#143848 0%,#0b2639 43%,#121c38 100%);
  container:celestial-wing / inline-size;
  position:relative;
  isolation:isolate;
  min-width:0;
  overflow:hidden;
  border:1px solid var(--celestial-rim);
  border-radius:28px;
  padding:clamp(12px,2.6vw,25px);
  background:
    radial-gradient(ellipse at 15% 5%,rgba(100,246,216,.17),transparent 45%),
    radial-gradient(ellipse at 92% 12%,rgba(254,217,141,.15),transparent 42%),
    radial-gradient(ellipse at 45% 90%,rgba(95,137,252,.16),transparent 45%),
    var(--celestial-panel);
  box-shadow:0 0 40px var(--celestial-glow),inset 0 0 32px var(--celestial-glow);
}
.celestial-wing--transcend {
  --celestial-a:#f5bbff;
  --celestial-b:#ffdf91;
  --celestial-c:#9db6ff;
  --celestial-rgb:245,187,255;
  --celestial-rim:rgba(255,218,157,.59);
  --celestial-glow:rgba(207,120,255,.24);
  --celestial-night:#21122e;
  --celestial-panel:linear-gradient(135deg,#372047 0%,#1f153d 43%,#2d173c 72%,#151126 100%);
  border-width:2px;
  background:
    radial-gradient(ellipse at 18% 0%,rgba(195,112,255,.28),transparent 53%),
    radial-gradient(ellipse at 90% 14%,rgba(255,185,125,.18),transparent 51%),
    radial-gradient(ellipse at 45% 84%,rgba(102,134,255,.16),transparent 52%),
    var(--celestial-panel);
  box-shadow:0 0 18px rgba(255,208,145,.13),0 0 56px var(--celestial-glow),inset 0 0 42px rgba(247,206,255,.11);
}
.celestial-wing::before {
  position:absolute;content:"";inset:0;pointer-events:none;z-index:-1;
  background-image:radial-gradient(circle,rgba(255,251,226,.80) 0 1px,transparent 1.5px),
    radial-gradient(circle,rgba(var(--celestial-rgb),.65) 0 1px,transparent 1.4px),
    radial-gradient(circle,rgba(255,219,151,.78) 0 .8px,transparent 1.3px);
  background-position:12px 9px,46px 30px,22px 72px;
  background-size:113px 91px,151px 137px,173px 121px;
  opacity:.46;
}
.celestial-wing::after {
  content:"";position:absolute;top:0;left:10%;right:10%;height:2px;pointer-events:none;
  background:linear-gradient(90deg,transparent,var(--celestial-a),var(--celestial-b),var(--celestial-c),transparent);
  box-shadow:0 0 18px var(--celestial-b);
}
.celestial-owner { position:relative;min-width:0;display:grid;gap:14px; }
.celestial-owner+.celestial-owner { margin-top:22px; padding-top:22px; border-top:1px solid var(--celestial-rim); }
.celestial-altar {
  position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr);align-items:center;justify-items:center;gap:12px;
  min-width:0;min-height:196px;padding:22px 15px;
  border:1px solid var(--celestial-rim);border-radius:23px;text-align:center;
  background:radial-gradient(ellipse at 50% 20%,rgba(var(--celestial-rgb),.21),transparent 54%),
    linear-gradient(120deg,rgba(8,17,28,.73),rgba(23,20,51,.63));
  box-shadow:inset 0 0 30px var(--celestial-glow);
}
.celestial-wing--transcend .celestial-altar {
  background:radial-gradient(ellipse at 20% 50%,rgba(216,132,255,.25),transparent 54%),
   radial-gradient(ellipse at 85% 45%,rgba(255,210,134,.16),transparent 60%),
   linear-gradient(120deg,rgba(29,10,49,.83),rgba(20,12,39,.8));
}
.celestial-altar::before,.celestial-altar::after {
  content:"";position:absolute;pointer-events:none;border:1px solid rgba(var(--celestial-rgb),.22);
  border-radius:50%;width:320px;height:320px;top:50%;left:50%;transform:translate(-50%,-50%);
}
.celestial-altar::after{width:390px;height:390px;border-style:dashed;opacity:.45}
.celestial-crest {
  position:relative;z-index:1;display:grid;place-items:center;width:112px;height:112px;flex:none;
  border:1px solid var(--celestial-rim);border-radius:50%;color:var(--celestial-b);
  background:radial-gradient(circle at 50% 35%,rgba(255,251,212,.26),rgba(var(--celestial-rgb),.13) 42%,var(--celestial-night) 76%);
  box-shadow:0 0 0 7px rgba(var(--celestial-rgb),.08),0 0 24px var(--celestial-glow),inset 0 0 24px var(--celestial-glow);
}
.celestial-crest::before {
  content:"";position:absolute;inset:-7px;border:2px solid transparent;border-top-color:var(--celestial-b);border-bottom-color:var(--celestial-a);border-radius:50%;
  animation:celestialOrbit 16s linear infinite;
}
.celestial-crest::after {
  content:"";position:absolute;inset:7px;border:1px dashed var(--celestial-rim);border-radius:50%;pointer-events:none;
}
.celestial-crest>svg{width:49px;height:49px;filter:drop-shadow(0 0 11px var(--celestial-a));}
.celestial-wing--transcend .celestial-crest {
  width:124px;height:124px;border-color:#ffe4a4;box-shadow:0 0 0 8px rgba(223,155,255,.1),0 0 32px rgba(255,203,137,.32),inset 0 0 30px rgba(223,155,255,.25);
}
.celestial-wing--transcend .celestial-crest>svg{width:56px;height:56px}
.celestial-core-name,.celestial-core-count { position:relative;z-index:1;min-width:0;max-width:100%; }
.celestial-core-name>p { margin:0;color:var(--celestial-b);font-size:13px;line-height:1.4;font-weight:800;letter-spacing:.08em; }
.celestial-core-name>strong{display:block;color:#fff6e4;font-size:clamp(32px,6cqi,49px);line-height:1.1;overflow-wrap:anywhere;word-break:keep-all;text-shadow:0 0 25px var(--celestial-glow);margin:5px 0}
.celestial-core-name>span{display:block;font-size:15px;color:#fff0d3;font-weight:700;overflow-wrap:anywhere;word-break:keep-all}
.celestial-core-count{display:flex;flex-direction:column;align-items:center;gap:5px}
.celestial-core-count strong{color:var(--celestial-b);font-size:clamp(43px,9cqi,74px);line-height:1;font-variant-numeric:tabular-nums;text-shadow:0 0 21px var(--celestial-glow)}
.celestial-core-count strong small{font-size:19px;margin-left:4px;color:#fff3e2}
.celestial-core-count>span{color:var(--celestial-a);font-size:13px;font-weight:800}
.celestial-atlas{display:flex;flex-wrap:wrap;justify-content:center;align-items:stretch;gap:10px;min-width:0;position:relative}
.celestial-achievement{
  flex:0 0 100%;max-width:250px;min-width:0;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:8px;
  position:relative;isolation:isolate;overflow:hidden;min-height:156px;padding:15px 8px 13px;
  border:1px solid var(--celestial-rim);border-radius:18px;text-align:center;
  background:radial-gradient(circle at 50% 10%,rgba(var(--celestial-rgb),.20),transparent 58%),linear-gradient(160deg,rgba(15,42,55,.95),rgba(6,21,38,.98));
  box-shadow:inset 0 0 18px var(--celestial-glow);
}
.celestial-wing--transcend .celestial-achievement{
  min-height:176px;border-color:rgba(255,217,151,.46);border-radius:20px;
  background:radial-gradient(circle at 50% 12%,rgba(238,160,255,.24),transparent 62%),linear-gradient(150deg,rgba(56,30,79,.98),rgba(18,15,46,.98));
  box-shadow:inset 0 0 25px rgba(233,168,255,.12),0 0 15px rgba(151,98,221,.10);
}
.celestial-wing--transcend .celestial-achievement:nth-child(3n+2){background:radial-gradient(circle at 50% 12%,rgba(255,210,151,.22),transparent 62%),linear-gradient(150deg,#493040,#24152d)}
.celestial-wing--transcend .celestial-achievement:nth-child(3n+3){background:radial-gradient(circle at 50% 12%,rgba(148,175,255,.25),transparent 62%),linear-gradient(150deg,#293455,#211735)}
.celestial-achievement::before{content:"";position:absolute;top:0;left:16%;right:16%;height:2px;background:linear-gradient(90deg,transparent,var(--celestial-b),var(--celestial-a),transparent);opacity:.8}
.celestial-achievement::after{content:"";position:absolute;inset:10px;border:1px solid rgba(var(--celestial-rgb),.10);border-radius:12px;z-index:-1;pointer-events:none}
.celestial-achievement-mark{
  position:relative;display:grid;place-items:center;flex:none;width:62px;height:62px;border:1px solid var(--celestial-rim);border-radius:50%;
  color:var(--celestial-b);background:radial-gradient(circle,rgba(255,234,179,.22),rgba(var(--celestial-rgb),.11) 48%,var(--celestial-night) 76%);
  box-shadow:0 0 0 4px rgba(var(--celestial-rgb),.06),0 0 17px var(--celestial-glow);
}
.celestial-achievement-mark::after{content:"";position:absolute;inset:5px;border-radius:50%;border:1px dashed var(--celestial-rim);pointer-events:none}
.celestial-achievement-mark>svg{width:30px;height:30px;filter:drop-shadow(0 0 8px var(--celestial-a))}
.celestial-wing--transcend .celestial-achievement-mark{width:69px;height:69px;border-color:#f9d397;box-shadow:0 0 0 4px rgba(246,202,128,.08),0 0 20px rgba(232,163,255,.3)}
.celestial-wing--transcend .celestial-achievement-mark>svg{width:34px;height:34px}
.celestial-achievement--featured .celestial-achievement-mark{animation:celestialGleam 5.8s ease-in-out infinite;box-shadow:0 0 24px var(--celestial-glow),0 0 10px rgba(255,230,170,.25)}
.celestial-achievement-name{color:#fff9eb;font-size:clamp(16px,2.8cqi,20px);line-height:1.3;max-width:100%;word-break:keep-all;overflow-wrap:anywhere}
.celestial-achievement-date{margin-top:auto;color:#ffedc5;font-size:11px;font-weight:800;line-height:1.4;max-width:100%;word-break:keep-all;overflow-wrap:anywhere}
@container celestial-wing (min-width:300px){
 .celestial-achievement{flex-basis:calc((100% - 10px) / 2)}
}
@container celestial-wing (min-width:495px){
 .celestial-achievement{flex-basis:calc((100% - 20px) / 3)}
 .celestial-altar{grid-template-columns:minmax(0,.8fr) minmax(0,1.35fr) minmax(0,.8fr);min-height:184px;gap:10px;padding:20px 12px;text-align:left}
 .celestial-core-name{text-align:center}
}
@container celestial-wing (min-width:620px){.celestial-achievement{flex-basis:calc((100% - 30px) / 4)}}
@media (prefers-reduced-motion:reduce){.celestial-crest::before,.celestial-achievement--featured .celestial-achievement-mark{animation:none}}

@media (prefers-reduced-motion: reduce) {
  .constellation-pulse,.constellation-drift,.constellation-star-node { animation:none; }
}
`;

type ConstellationTone = 'UNIQUE' | 'TRANSCEND';

export function RecordsConstellationHall({ entries }: { entries: HallOfGloryEntry[] }) {
  const uniqueRows = sortRows(entries.filter((entry) => entry.record_type === 'MOST_UNIQUE_ACHIEVEMENTS'));
  const transcendRows = sortRows(entries.filter((entry) => entry.record_type === 'MOST_TRANSCENDENT_ACHIEVEMENTS'));
  const recordCount = new Set(entries.map((entry) => entry.record_type)).size;

  return (
    <>
      <style>{CONSTELLATION_STYLE}</style>
      <section
        id="hall-constellation"
        className="scroll-mt-24 overflow-hidden rounded-[30px] border border-sky-100/18 bg-[radial-gradient(circle_at_50%_-8%,rgba(129,165,255,0.12),transparent_29%),radial-gradient(circle_at_12%_22%,rgba(128,215,255,0.065),transparent_23%),radial-gradient(circle_at_88%_24%,rgba(192,151,255,0.075),transparent_23%),linear-gradient(180deg,rgba(16,22,39,0.99),rgba(10,13,27,0.998)_50%,rgba(7,9,18,1))] shadow-[0_30px_82px_rgba(0,0,0,0.31)]"
      >
        <HallHeader recordCount={recordCount} />

        <div className="space-y-10 px-4 py-8 sm:px-7 sm:py-10 lg:px-9">
          {uniqueRows.length > 0 && (
            <ConstellationWing
              tone="UNIQUE"
              eyebrow="유일의 성좌"
              title="희귀한 별들이 하나의 이름 아래 모이다"
              description="한 해에 쉽게 나타나지 않는 유일 등급의 위업. 하나하나가 찬란한 별이 되어 한 사람만의 성좌를 이룹니다."
              rows={uniqueRows}
            />
          )}

          {uniqueRows.length > 0 && transcendRows.length > 0 && <CelestialDivider />}

          {transcendRows.length > 0 && (
            <ConstellationWing
              tone="TRANSCEND"
              eyebrow="초월의 성좌"
              title="별이 아니라 경계 그 너머에 남은 위업"
              description="단 하나를 이루는 것조차 쉽지 않은 최상위 등급. 그 경계를 거듭 넘어선 위업들을 가장 높은 성좌에 새깁니다."
              rows={transcendRows}
            />
          )}

          <div className="rounded-[18px] border border-sky-100/14 bg-sky-100/[0.03] px-4 py-3 text-center text-sm font-semibold leading-6 text-sky-50">
            현재 유효한 공식 업적만 성좌에 남습니다. 회수된 업적은 기록에서 제외됩니다.
          </div>
        </div>
      </section>
    </>
  );
}

function HallHeader({ recordCount }: { recordCount: number }) {
  return (
    <header className="relative overflow-hidden border-b border-sky-100/10 px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
      <div aria-hidden="true" className="constellation-pulse absolute left-1/2 top-[-120px] h-[290px] w-[580px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(164,197,255,0.14),transparent_66%)] blur-xl" />
      <Stars aria-hidden="true" className="absolute -right-5 -top-8 h-48 w-48 text-sky-100/[0.028] sm:h-60 sm:w-60" strokeWidth={1.0} />
      <div aria-hidden="true" className="constellation-drift absolute inset-0 bg-[radial-gradient(circle_at_14%_26%,rgba(255,255,255,.34)_0_1px,transparent_1.4px),radial-gradient(circle_at_37%_16%,rgba(196,223,255,.28)_0_1px,transparent_1.4px),radial-gradient(circle_at_68%_31%,rgba(255,255,255,.26)_0_1px,transparent_1.4px),radial-gradient(circle_at_82%_12%,rgba(220,205,255,.30)_0_1px,transparent_1.4px)]" />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[22px] border border-sky-100/24 bg-[radial-gradient(circle,rgba(185,221,255,0.13),rgba(18,25,45,0.88)_72%)] text-sky-50 shadow-[0_0_30px_rgba(139,187,255,0.10)] sm:h-[72px] sm:w-[72px]">
            <Stars className="h-8 w-8 sm:h-9 sm:w-9" strokeWidth={1.45} />
          </div>
          <div>
            <div className="text-xs font-black tracking-[0.22em] text-sky-100/78">HALL 08 · CELESTIAL ATLAS</div>
            <h3 className="mt-1.5 font-display text-3xl text-white sm:text-4xl [word-break:keep-all]">위업의 성좌</h3>
            <p className="mt-2 max-w-3xl text-sm font-bold leading-7 text-sky-50 sm:text-base [word-break:keep-all]">
              희귀한 위업 하나하나가 별이 되고, 그 별들이 모여 한 사람의 성좌를 이룹니다.
            </p>
          </div>
        </div>

        <div className="w-fit shrink-0 whitespace-nowrap rounded-full border border-sky-100/30 bg-black/18 px-4 py-2 text-center">
          <div className="font-display text-2xl text-sky-100">{recordCount}</div>
          <div className="text-[10px] font-black tracking-[0.12em] text-sky-50">성좌 기록</div>
        </div>
      </div>
    </header>
  );
}

function ConstellationWing({
  tone,
  eyebrow,
  title,
  description,
  rows,
}: {
  tone: ConstellationTone;
  eyebrow: string;
  title: string;
  description: string;
  rows: HallOfGloryEntry[];
}) {
  if (!rows.length) return null;
  const isTranscend = tone === 'TRANSCEND';

  return (
    <section className="space-y-5">
      <div className="mx-auto max-w-4xl text-center">
        <div className={`text-sm font-black tracking-[0.14em] ${isTranscend ? 'text-amber-200' : 'text-teal-200'}`}>{eyebrow}</div>
        <h4 className="mt-2 font-display text-2xl text-white sm:text-3xl [word-break:keep-all]">{title}</h4>
        <p className="mx-auto mt-2 max-w-3xl text-sm font-semibold leading-7 text-amber-50 sm:text-base [word-break:keep-all]">{description}</p>
      </div>

      <div className={`celestial-wing${isTranscend ? ' celestial-wing--transcend' : ''}`}>
        {rows.map((entry) => (
          <article key={entry.id} className="celestial-owner">
            <ConstellationCore entry={entry} tone={tone} tied={rows.length > 1} />
            <AchievementAtlas achievements={achievementDetails(entry)} tone={tone} />
          </article>
        ))}
      </div>
    </section>
  );
}

function ConstellationCore({ entry, tone, tied }: { entry: HallOfGloryEntry; tone: ConstellationTone; tied: boolean }) {
  const isTranscend = tone === 'TRANSCEND';
  return (
    <div className="celestial-altar">
      <div className="celestial-crest" aria-hidden="true">
        {isTranscend ? <Sparkles strokeWidth={1.45} /> : <Star strokeWidth={1.45} />}
      </div>
      <div className="celestial-core-name">
        <p>{isTranscend ? '초월의 성좌' : '유일의 성좌'} · {tied ? '공동 기록 보유자' : '역대 최다 기록'}</p>
        <strong className="font-display">{entry.subject_display_name}</strong>
        <span>{[entry.subject_brand_name, entry.school_year != null ? `${entry.school_year}년` : ''].filter(Boolean).join(' · ')}</span>
        <div className="mt-3"><RecordStatusBadge /></div>
      </div>
      <div className="celestial-core-count">
        <strong className="font-display">{formatNumber(entry.value_primary ?? 0)}<small>개</small></strong>
        <span>{isTranscend ? '초월 등급 업적' : '유일 등급 업적'}</span>
      </div>
    </div>
  );
}

function AchievementAtlas({ achievements, tone }: { achievements: HallAchievementDetail[]; tone: ConstellationTone }) {
  if (achievements.length === 0) {
    return <p className="rounded-[18px] border border-amber-100/24 bg-black/20 px-4 py-6 text-center text-sm font-semibold text-amber-50">세부 업적 기록 없음</p>;
  }
  return (
    <div className="celestial-atlas">
      {achievements.map((achievement, index) => (
        <AchievementStar key={`${achievement.name}-${achievement.achieved_on ?? ''}-${index}`} achievement={achievement} tone={tone} />
      ))}
    </div>
  );
}

function AchievementStar({ achievement, tone }: { achievement: HallAchievementDetail; tone: ConstellationTone }) {
  const name = achievement.name;
  const featured = /황제|왕좌|마스터피스|초월자/.test(name);
  const Icon = /황제|왕좌/.test(name) ? Crown
    : /개척자|아틀라스|각인자/.test(name) ? Compass
    : /제로|랭크|브레이커/.test(name) ? Zap
    : /마스터|활약/.test(name) ? Gem
    : tone === 'TRANSCEND' ? Sparkles : Star;

  return (
    <div className={`celestial-achievement${featured ? ' celestial-achievement--featured' : ''}`}>
      <div className="celestial-achievement-mark" aria-hidden="true"><Icon strokeWidth={1.45} /></div>
      <div className="celestial-achievement-name font-display">{name}</div>
      {achievement.achieved_on && <div className="celestial-achievement-date">{koreanDate(achievement.achieved_on)}</div>}
    </div>
  );
}

function RecordStatusBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-100/35 bg-black/20 px-3 py-1.5 text-xs font-black text-amber-50">
      <ShieldCheck className="h-4 w-4 text-amber-100" strokeWidth={1.55} />
      현재 공식 기록
    </span>
  );
}

function CelestialDivider() {
  return <div className="h-px bg-gradient-to-r from-transparent via-sky-100/14 to-transparent" />;
}

function achievementDetails(entry: HallOfGloryEntry) {
  const list = entry.metadata?.achievement_names;
  return Array.isArray(list)
    ? list.filter((item): item is HallAchievementDetail => Boolean(item && typeof item.name === 'string' && item.name.trim()))
    : [];
}

function sortRows(rows: HallOfGloryEntry[]) {
  return [...rows].sort((a, b) => {
    const rankA = a.rank_position ?? Number.MAX_SAFE_INTEGER;
    const rankB = b.rank_position ?? Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return (b.value_primary ?? 0) - (a.value_primary ?? 0);
  });
}

function koreanDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  return `${Number(match[1])}년 ${Number(match[2])}월 ${Number(match[3])}일`;
}
