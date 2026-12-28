// RAID_HYDRA_V1_20261224 — 트리니티 히드라 연출 조각 (학생 화면 · 중계 화면 공용)
import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/lib/utils/cn';
import type { RaidHydraBreathResult, RaidHydraHead, RaidHydraPublicState } from '@/lib/rpc/raid_student_rpc';

import { hydraHeadStyle, type HydraRuntimeTarget } from './hydraCore';

export function HydraKeyframes() {
  return (
    <style>{`
      @keyframes hydraEyePulse { 0%,100% { opacity: .55; transform: translate(-50%,-50%) scale(.82); } 50% { opacity: 1; transform: translate(-50%,-50%) scale(1.12); } }
      @keyframes hydraLaneBurst { 0% { opacity: 0; transform: scaleY(.15); } 18% { opacity: 1; transform: scaleY(1); } 70% { opacity: .9; } 100% { opacity: 0; transform: scaleY(1.04); } }
      @keyframes hydraVoidRipple { 0% { opacity: 0; transform: scale(.4); } 25% { opacity: .95; } 100% { opacity: 0; transform: scale(2.2); } }
      @keyframes hydraBoltFlash { 0%,100% { opacity: 0; } 8%,22% { opacity: 1; } 15% { opacity: .35; } }
      @keyframes hydraNoticeIn { 0% { opacity: 0; transform: translate(-50%, 14px) scale(.94); } 14% { opacity: 1; transform: translate(-50%, 0) scale(1.03); } 24% { transform: translate(-50%, 0) scale(1); } 86% { opacity: 1; } 100% { opacity: 0; } }
      @keyframes hydraEmber { 0% { opacity: .2; transform: translateY(6px); } 50% { opacity: 1; } 100% { opacity: .2; transform: translateY(-10px); } }
      @keyframes hydraBorderPulse { 0%,100% { opacity: .65; } 50% { opacity: 1; } }
    `}</style>
  );
}

/** 전조: 브레스를 쏠 머리의 눈만 빛난다. 방향은 알려 주지 않는다. */
export function HydraTelegraphGlow({ head, progress, big = false }: { head: RaidHydraHead; progress: number; big?: boolean }) {
  const style = hydraHeadStyle(head.key);
  const cx = (head.x + head.width * 0.5) * 100;
  const cy = (head.y + head.height * 0.42) * 100;
  const p = Math.max(0, Math.min(1, progress));
  const size = (big ? 13 : 11) + p * (big ? 9 : 8); // 화면 너비 대비 %
  return (
    <div className="pointer-events-none absolute inset-0 z-[33]">
      <div
        className="absolute rounded-full"
        style={{
          left: `${cx}%`,
          top: `${cy}%`,
          width: `${size}%`,
          aspectRatio: '1 / 1',
          background: `radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(255,255,255,0.9) 8%, ${style.glow} 20%, rgba(${style.rgb},0.35) 42%, transparent 68%)`,
          filter: `drop-shadow(0 0 18px rgba(${style.rgb},0.9))`,
          animation: 'hydraEyePulse 0.42s ease-in-out infinite',
        }}
      />
    </div>
  );
}

const LANE_LEFT = ['0%', '33.333%', '66.666%'];

/** 브레스가 실제로 쏘아진 결과: 맞은 칸에 기둥, 보라는 화면 전체에 공허 */
export function HydraBreathBurst({ result, hydra }: { result: RaidHydraBreathResult; hydra: RaidHydraPublicState | null }) {
  const style = hydraHeadStyle(result.head);
  const purpleHead = hydra?.heads?.find((head) => head.key === 'PURPLE');
  if (result.head === 'PURPLE') {
    const cx = purpleHead ? (purpleHead.x + purpleHead.width / 2) * 100 : 80;
    const cy = purpleHead ? (purpleHead.y + purpleHead.height / 2) * 100 : 30;
    return (
      <div key={`void-${result.seq}`} className="pointer-events-none absolute inset-0 z-[34] overflow-hidden">
        <div className="absolute rounded-full" style={{ left: `${cx}%`, top: `${cy}%`, width: '120vmax', height: '120vmax', marginLeft: '-60vmax', marginTop: '-60vmax', background: `radial-gradient(circle, rgba(20,0,40,0.0) 0%, rgba(${style.rgb},0.55) 32%, rgba(30,0,60,0.65) 52%, transparent 70%)`, animation: 'hydraVoidRipple 1.3s ease-out both' }} />
      </div>
    );
  }
  return (
    <div key={`burst-${result.seq}`} className="pointer-events-none absolute inset-0 z-[34] overflow-hidden">
      {(result.lanes ?? []).map((lane) => (
        <div
          key={lane}
          className="absolute top-0 h-full origin-top"
          style={{
            left: LANE_LEFT[Math.max(0, Math.min(2, lane - 1))],
            width: '33.334%',
            background: result.head === 'BLUE'
              ? `linear-gradient(180deg, rgba(255,255,255,0.0) 0%, rgba(${style.rgb},0.55) 40%, rgba(220,245,255,0.75) 100%)`
              : `linear-gradient(180deg, rgba(${style.rgb},0.15) 0%, rgba(${style.rgb},0.55) 55%, rgba(40,90,20,0.75) 100%)`,
            boxShadow: `inset 0 0 80px rgba(${style.rgb},0.65)`,
            animation: result.head === 'BLUE' ? 'hydraBoltFlash 1.1s ease-out both' : 'hydraLaneBurst 1.25s ease-out both',
          }}
        />
      ))}
    </div>
  );
}

export function HydraTargetBox({
  target,
  color,
  title,
  sub,
  dim = false,
  showHp = true,
  badge,
  large = false,
}: {
  target: HydraRuntimeTarget;
  color: string;
  title: string;
  sub?: ReactNode;
  dim?: boolean;
  showHp?: boolean;
  badge?: ReactNode;
  large?: boolean;
}) {
  const hpRatio = target.max_hp > 0 ? target.current_hp / target.max_hp : 0;
  const done = target.current_hp <= 0;
  return (
    <div
      className={cn('pointer-events-none absolute z-[35] flex items-center justify-center rounded-[26px] border-4 transition-all duration-150', done && 'opacity-35', dim && !done && 'opacity-60')}
      style={{
        left: `${Math.max(0, Math.min(1, target.x)) * 100}%`,
        top: `${Math.max(0, Math.min(1, target.y)) * 100}%`,
        width: `${Math.max(0.04, Math.min(1 - target.x, target.width)) * 100}%`,
        height: `${Math.max(0.04, Math.min(1 - target.y, target.height)) * 100}%`,
        borderColor: done ? 'rgba(110,231,183,0.5)' : color,
        background: done ? 'rgba(6,40,30,0.25)' : `${color}22`,
        boxShadow: done || dim ? undefined : `0 0 32px ${color}aa, inset 0 0 26px ${color}55`,
      }}
    >
      <div className={cn('relative rounded-card-md border border-white/25 bg-black/70 text-center backdrop-blur-sm', large ? 'min-w-[120px] px-3 py-2' : 'min-w-[96px] px-2.5 py-1.5')}>
        {badge && <div className="absolute -right-3 -top-3">{badge}</div>}
        <div className={cn('font-black text-white', large ? 'text-[13px]' : 'text-[11px]')}>{done ? '✓ ' : ''}{title}</div>
        {sub && <div className={cn('mt-0.5 font-black', large ? 'text-[11px]' : 'text-[10px]')} style={{ color }}>{sub}</div>}
        {showHp && !done && (
          <>
            <div className="mt-0.5 font-mono text-[10px] font-black text-white/85">{Math.round(target.current_hp).toLocaleString('ko-KR')} / {Math.round(target.max_hp).toLocaleString('ko-KR')}</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60"><div className="h-full transition-[width] duration-150" style={{ width: `${Math.max(0, Math.min(100, hpRatio * 100))}%`, background: color }} /></div>
          </>
        )}
      </div>
    </div>
  );
}

/** 자라난 머리 수 · 보스 공격 강화 */
export function HydraHeadCountChip({ hydra, style }: { hydra: RaidHydraPublicState; style?: CSSProperties }) {
  if (!hydra || Number(hydra.regrow_stacks ?? 0) <= 0) return null;
  const bonus = Math.round((Number(hydra.attack_factor ?? 1) - 1) * 100);
  return (
    <div className="pointer-events-none absolute z-[41] rounded-full border-2 border-emerald-200/70 bg-emerald-950/85 px-3 py-1 text-xs font-black text-emerald-50 shadow-[0_0_22px_rgba(16,185,129,0.45)] backdrop-blur" style={style}>
      🐉 머리 ×{hydra.head_count} · 보스 공격 +{bonus}%
    </div>
  );
}

/** 공허의 장막: 어둠 + 번개가 칠 때만 잠깐 보인다 */
export function HydraVeil({ phase, darkness }: { phase: 'OFF' | 'DARK' | 'FLASH'; darkness: number }) {
  if (phase === 'OFF') return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[36] transition-opacity"
      style={{
        opacity: phase === 'FLASH' ? 0.08 : darkness,
        transitionDuration: phase === 'FLASH' ? '60ms' : '220ms',
        background: phase === 'FLASH'
          ? 'radial-gradient(circle at 50% 20%, rgba(200,235,255,0.9), rgba(40,20,80,0.6) 60%)'
          : 'radial-gradient(circle at 50% 40%, rgba(18,6,34,0.96), rgba(2,0,6,1) 70%)',
      }}
    />
  );
}

export function HydraNotice({ title, sub, color, keyId, top = '30%' }: { title: string; sub?: string; color: string; keyId: string | number; top?: string }) {
  return (
    <div
      key={keyId}
      className="pointer-events-none absolute left-1/2 z-[46] w-max max-w-[86%] rounded-card-lg border-2 bg-black/82 px-6 py-3 text-center shadow-2xl backdrop-blur-md"
      style={{ top, borderColor: color, boxShadow: `0 0 46px ${color}88`, animation: 'hydraNoticeIn 2.6s ease-out both' }}
    >
      <div className="font-display text-2xl text-white md:text-3xl">{title}</div>
      {sub && <div className="mt-1 text-sm font-black" style={{ color }}>{sub}</div>}
    </div>
  );
}

/** 표식 테두리: 내 머리 색으로 화면 가장자리가 빛난다 */
export function HydraFateBorder({ color }: { color: string }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[37]"
      style={{ boxShadow: `inset 0 0 0 6px ${color}, inset 0 0 70px ${color}aa`, animation: 'hydraBorderPulse 1.2s ease-in-out infinite' }}
    />
  );
}

export function HydraPatternCard({
  eyebrow,
  title,
  description,
  seconds,
  color,
  placement,
  extra,
}: {
  eyebrow: string;
  title: string;
  description: string;
  seconds: number;
  color: string;
  placement?: CSSProperties;
  extra?: ReactNode;
}) {
  return (
    <div
      className="pointer-events-none absolute z-[40] w-[min(440px,80vw)] rounded-card-lg border-2 bg-black/80 px-4 py-3 shadow-2xl backdrop-blur-md"
      style={{ borderColor: color, boxShadow: `0 0 34px ${color}66`, ...(placement ?? { left: '50%', top: '16%', transform: 'translateX(-50%)' }) }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[10px] font-black tracking-[0.2em]" style={{ color }}>{eyebrow}</div>
          <div className="mt-0.5 font-display text-lg text-white">{title}</div>
        </div>
        <div className="font-mono text-lg font-black text-white">{Math.max(0, seconds).toFixed(1)}초</div>
      </div>
      <div className="mt-1 text-xs font-black text-white/85">{description}</div>
      {extra}
    </div>
  );
}
