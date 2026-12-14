// ELYSIA_SLIM_HUD_20261214 — 스페셜 보스(엘리제아) 중계 화면용 얇은 체력바
// 화면을 덜 가리도록 상자 없이 한 줄(이름 · 단계 · 가호 · 체력%) + 얇은 장미빛 체력바.
// 체력바 위 금색 선 = 다음 단계(가호가 세지는 지점). 피해를 받으면 연분홍 잔상이 천천히 줄어든다.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { raidSpecialWardFor, type RaidSpecialBossConfig } from './specialBoss';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const SHADOW = { textShadow: '0 2px 10px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)' } as const;

function formatNumber(value: number) {
  return Math.max(0, Math.round(Number(value) || 0)).toLocaleString('ko-KR');
}

export function SpecialBossSlimHud({
  bossName,
  hpPercent,
  config,
  stage,
  enrage,
  groggyMultiplier,
  participantCount,
  totalDamage,
}: {
  bossName: string;
  /** 0~100 */
  hpPercent: number;
  config: RaidSpecialBossConfig;
  /** 지금 단계 (raidSpecialStage) */
  stage: number;
  enrage: boolean;
  /** 그로기 중이면 배율, 아니면 null */
  groggyMultiplier: number | null;
  participantCount: number;
  totalDamage: number;
}) {
  const pct = Math.max(0, Math.min(100, Number(hpPercent) || 0));
  const markers = Object.entries(config.phase_hp_ratios ?? {})
    .map(([key, ratio]) => ({ stage: Number(key), pct: Number(ratio) * 100 }))
    .filter((m) => Number.isFinite(m.stage) && Number.isFinite(m.pct) && m.pct > 0 && m.pct < 100)
    .sort((a, b) => b.pct - a.pct);
  const stageCount = Math.min(10, Math.max(1, stage, ...markers.map((m) => m.stage)));
  const ward = raidSpecialWardFor(config, stage);
  const deep = stage >= 3;

  // 연분홍 잔상: 체력이 줄면 잠깐 머물렀다가 천천히 따라 내려온다
  const [ghost, setGhost] = useState(pct);
  useEffect(() => {
    if (pct >= ghost) { setGhost(pct); return undefined; }
    const timer = window.setTimeout(() => setGhost(pct), 450);
    return () => window.clearTimeout(timer);
  }, [pct, ghost]);

  // 단계가 올라가면 꽃잎이 흩날린다
  const prevStage = useRef(stage);
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (stage > prevStage.current) setBurst((n) => n + 1);
    prevStage.current = stage;
  }, [stage]);
  const [petalsOn, setPetalsOn] = useState(false);
  useEffect(() => {
    if (burst === 0) return undefined;
    setPetalsOn(true);
    const timer = window.setTimeout(() => setPetalsOn(false), 2800);
    return () => window.clearTimeout(timer);
  }, [burst]);

  return (
    <section className="pointer-events-none absolute inset-x-[13%] bottom-5 z-30">
      <style>{`
        @keyframes slimHudPetal { 0% { opacity: 0; transform: translate(0, -10px) rotate(0deg); } 15% { opacity: 1; } 100% { opacity: 0; transform: translate(var(--dx), -120px) rotate(320deg); } }
        @keyframes slimHudPulse { 0%,100% { opacity: .55; } 50% { opacity: 1; } }
      `}</style>

      <div className="mb-2.5 flex items-center gap-2.5 whitespace-nowrap" style={SHADOW}>
        <span className="font-display text-2xl text-white lg:text-3xl">{bossName}</span>
        <span className="flex items-center gap-1" aria-label={`${stage}단계`}>
          {Array.from({ length: stageCount }, (_, i) => (
            <span
              key={i}
              className={`flex h-5 min-w-[20px] items-center justify-center rounded-full border px-1 font-serif text-[10px] font-black leading-none ${
                i < stage ? 'border-[#e9c983] bg-[#e9c983] text-[#2a0a14]' : 'border-[#e9c983]/40 bg-black/40 text-[#e9c983]/60'
              }`}
            >
              {ROMAN[i] ?? i + 1}
            </span>
          ))}
        </span>
        {ward > 0 && (
          <span className="rounded-full border border-rose-300/60 bg-rose-950/70 px-2.5 py-0.5 text-xs font-black text-rose-100">
            🌹 {config.ward_name} −{Math.round(ward * 100)}%
          </span>
        )}
        {enrage && (
          <span className="rounded-full border border-red-300/60 bg-red-700/45 px-2.5 py-0.5 text-xs font-black text-red-50" style={{ animation: 'slimHudPulse 1.6s ease-in-out infinite' }}>
            🔥 광폭화
          </span>
        )}
        {groggyMultiplier != null && (
          <span className="rounded-full border border-yellow-200/60 bg-yellow-500/25 px-2.5 py-0.5 text-xs font-black text-yellow-50">
            ✦ 그로기 ×{groggyMultiplier.toFixed(1)}
          </span>
        )}
        <span className="flex-1" />
        <span className="text-xs font-black text-rose-100/85">
          {participantCount}명 · 누적 {formatNumber(totalDamage)}
        </span>
        <span className="font-mono text-2xl font-black tabular-nums text-white lg:text-3xl">{pct.toFixed(1)}%</span>
      </div>

      <div className="relative h-2.5 rounded-full border border-[#e9c983]/80 bg-[#1a0610]/85 shadow-[0_0_18px_rgba(244,114,182,0.25)]">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-rose-200/70 transition-[width] duration-[900ms] ease-out"
          style={{ width: `${Math.max(pct, ghost)}%` }}
        />
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ${
            deep ? 'bg-gradient-to-r from-[#4c0519] via-[#9d174d] to-[#db2777]' : 'bg-gradient-to-r from-[#881337] via-[#e11d48] to-[#f472b6]'
          }`}
          style={{ width: `${pct}%` }}
        />
        {markers.map((m) => (
          <div key={m.stage} className="absolute -inset-y-1" style={{ left: `${m.pct}%` }}>
            <div className={`h-full w-0.5 -translate-x-1/2 ${stage >= m.stage ? 'bg-[#e9c983]/45' : 'bg-[#e9c983]'}`} />
            <div className="absolute -top-4 -translate-x-1/2 font-serif text-[10px] font-black text-[#e9c983]" style={SHADOW}>
              {ROMAN[m.stage - 1] ?? m.stage}
            </div>
          </div>
        ))}
        {petalsOn && (
          <div key={burst} className="absolute inset-0">
            {Array.from({ length: 16 }, (_, i) => (
              <span
                key={i}
                className="absolute bottom-0 text-base"
                style={{
                  left: `${(i * 6.3 + 3) % 100}%`,
                  animation: `slimHudPetal ${1.6 + (i % 5) * 0.25}s ease-out ${(i % 4) * 0.12}s both`,
                  ['--dx' as string]: `${((i % 7) - 3) * 18}px`,
                }}
              >
                🌸
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * ELYSIA_SLIM_HUD_20261214 — 학생 전투 화면용 작은 장미빛 체력바.
 * 기존 보스 체력 상자 자리(placement)에 상자 없이 이름 · 단계 · 체력% + 얇은 체력바만 보여 준다.
 * (남은 시간과 가호는 위쪽 SpecialBossBattleBadge가 이미 보여 준다)
 */
export function SpecialBossCompactHud({
  bossName,
  hpPercent,
  config,
  stage,
  placement,
}: {
  bossName: string;
  hpPercent: number;
  config: RaidSpecialBossConfig;
  stage: number;
  placement: CSSProperties;
}) {
  const pct = Math.max(0, Math.min(100, Number(hpPercent) || 0));
  const markers = Object.entries(config.phase_hp_ratios ?? {})
    .map(([key, ratio]) => ({ stage: Number(key), pct: Number(ratio) * 100 }))
    .filter((m) => Number.isFinite(m.stage) && Number.isFinite(m.pct) && m.pct > 0 && m.pct < 100)
    .sort((a, b) => b.pct - a.pct);
  const stageCount = Math.min(10, Math.max(1, stage, ...markers.map((m) => m.stage)));
  const deep = stage >= 3;
  const [ghost, setGhost] = useState(pct);
  useEffect(() => {
    if (pct >= ghost) { setGhost(pct); return undefined; }
    const timer = window.setTimeout(() => setGhost(pct), 450);
    return () => window.clearTimeout(timer);
  }, [pct, ghost]);

  return (
    <div className="pointer-events-none absolute z-30 w-[min(430px,44vw)]" style={placement}>
      <div className="mb-2 flex items-center gap-2 whitespace-nowrap" style={SHADOW}>
        <span className="truncate font-display text-lg text-white">{bossName}</span>
        <span className="flex flex-none items-center gap-0.5">
          {Array.from({ length: stageCount }, (_, i) => (
            <span
              key={i}
              className={`flex h-4 min-w-[16px] items-center justify-center rounded-full border px-0.5 font-serif text-[9px] font-black leading-none ${
                i < stage ? 'border-[#e9c983] bg-[#e9c983] text-[#2a0a14]' : 'border-[#e9c983]/40 bg-black/40 text-[#e9c983]/60'
              }`}
            >
              {ROMAN[i] ?? i + 1}
            </span>
          ))}
        </span>
        <span className="flex-1" />
        <span className="font-mono text-lg font-black tabular-nums text-white">{pct.toFixed(1)}%</span>
      </div>
      <div className="relative h-2 rounded-full border border-[#e9c983]/80 bg-[#1a0610]/85">
        <div className="absolute inset-y-0 left-0 rounded-full bg-rose-200/70 transition-[width] duration-[900ms] ease-out" style={{ width: `${Math.max(pct, ghost)}%` }} />
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-200 ${
            deep ? 'bg-gradient-to-r from-[#4c0519] via-[#9d174d] to-[#db2777]' : 'bg-gradient-to-r from-[#881337] via-[#e11d48] to-[#f472b6]'
          }`}
          style={{ width: `${pct}%` }}
        />
        {markers.map((m) => (
          <div key={m.stage} className="absolute -inset-y-1" style={{ left: `${m.pct}%` }}>
            <div className={`h-full w-0.5 -translate-x-1/2 ${stage >= m.stage ? 'bg-[#e9c983]/45' : 'bg-[#e9c983]'}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
