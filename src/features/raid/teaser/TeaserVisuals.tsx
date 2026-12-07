// RAID_TEASER_20261207 — 예고 연출 공통 그림(학생 화면 · 교사 미리보기 · 중계 화면이 함께 씀)
// 꽃잎은 학교 컴퓨터 사양을 생각해 14장만, transform/opacity 애니메이션만 쓴다.
import { useEffect, useMemo, useState } from 'react';

import { cn } from '@/lib/utils/cn';
import type { RaidTeaserCard } from '@/lib/rpc/raid_teaser_rpc';

const TEASER_CSS = `
@keyframes teaserPetalFall {
  0% { transform: translate3d(0, -12vh, 0) rotate(0deg); opacity: 0; }
  8% { opacity: var(--petal-o, .85); }
  50% { transform: translate3d(var(--petal-sway, 40px), 50vh, 0) rotate(200deg); }
  92% { opacity: var(--petal-o, .85); }
  100% { transform: translate3d(calc(var(--petal-sway, 40px) * -0.6), 108vh, 0) rotate(420deg); opacity: 0; }
}
@keyframes teaserRosePulse { 0%,100% { filter: drop-shadow(0 0 3px rgba(225,29,72,.55)); } 50% { filter: drop-shadow(0 0 9px rgba(244,63,94,.95)); } }
@keyframes teaserFadeIn { from { opacity: 0 } to { opacity: 1 } }
@keyframes teaserRise { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
@keyframes teaserSlowZoom { from { transform: scale(1.0) } to { transform: scale(1.08) } }
.teaser-rose-pulse { animation: teaserRosePulse 2.8s ease-in-out infinite; }
`;

export function TeaserStyles() {
  return <style>{TEASER_CSS}</style>;
}

/** 붉은 장미 꽃잎 한 장(SVG) */
function PetalShape({ size, hue }: { size: number; hue: number }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 20 23" aria-hidden="true">
      <defs>
        <radialGradient id={`petal-g-${hue}`} cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor={`hsl(${hue}, 85%, 62%)`} />
          <stop offset="60%" stopColor={`hsl(${hue}, 80%, 38%)`} />
          <stop offset="100%" stopColor={`hsl(${hue}, 75%, 20%)`} />
        </radialGradient>
      </defs>
      <path d="M10 1 C17 4 20 12 15 19 C13 22 7 22 5 19 C0 12 3 4 10 1 Z" fill={`url(#petal-g-${hue})`} />
      <path d="M10 3 C11 9 11 14 9.5 20" stroke="rgba(255,255,255,.18)" strokeWidth=".6" fill="none" />
    </svg>
  );
}

/** 화면 위에서 떨어지는 장미 꽃잎(클릭을 막지 않음) */
export function RosePetalsLayer({ count = 14, className }: { count?: number; className?: string }) {
  const petals = useMemo(
    () => Array.from({ length: count }, (_, i) => ({
      key: i,
      left: (i * 97 + 13) % 100,
      size: 10 + ((i * 7) % 9),
      duration: 11 + ((i * 5) % 9),
      delay: -((i * 3.7) % 18),
      sway: ((i % 2 === 0 ? 1 : -1) * (24 + ((i * 11) % 50))),
      opacity: 0.55 + ((i * 13) % 35) / 100,
      hue: 344 + ((i * 3) % 12),
    })),
    [count],
  );
  return (
    <div aria-hidden="true" className={cn('pointer-events-none fixed inset-0 z-[5] overflow-hidden', className)}>
      <TeaserStyles />
      {petals.map((p) => (
        <span
          key={p.key}
          className="absolute top-0"
          style={{
            left: `${p.left}%`,
            animation: `teaserPetalFall ${p.duration}s linear ${p.delay}s infinite`,
            ['--petal-sway' as string]: `${p.sway}px`,
            ['--petal-o' as string]: String(p.opacity),
            willChange: 'transform, opacity',
          }}
        >
          <PetalShape size={p.size} hue={p.hue} />
        </span>
      ))}
    </div>
  );
}

/** 레이드관문 아이콘: 닫힌 장미 꽃봉오리(CLOSED) / 피어난 장미(OPEN) */
export function TeaserRoseIcon({ state, size = 18 }: { state: 'CLOSED' | 'OPEN'; size?: number }) {
  if (state === 'OPEN') {
    return <span aria-hidden="true" className="teaser-rose-pulse inline-block" style={{ fontSize: size }}>🌹</span>;
  }
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="teaser-rose-pulse inline-block">
      <path d="M12 3 C15.5 5 17 8.5 16 12 C15.2 14.6 13.6 15.6 12 15.6 C10.4 15.6 8.8 14.6 8 12 C7 8.5 8.5 5 12 3 Z" fill="#be123c" />
      <path d="M12 3 C13.2 6 13.2 10 12 15.6" stroke="#fda4af" strokeWidth=".8" fill="none" opacity=".7" />
      <path d="M8.2 12.4 C9.5 13.2 10.8 13 12 12 C13.2 13 14.5 13.2 15.8 12.4" stroke="#881337" strokeWidth=".8" fill="none" />
      <path d="M12 15.6 L12 22" stroke="#166534" strokeWidth="1.4" />
      <path d="M12 18.5 C10 17.3 8.6 17.6 7.6 18.6 C9 19.6 10.6 19.6 12 18.5 Z" fill="#15803d" />
      <path d="M12 17 C13.6 15.9 15 16 16 16.8 C14.8 17.9 13.3 18 12 17 Z" fill="#15803d" />
    </svg>
  );
}

/** 예고 카드 한 장(학생 팝업 · 다시 보기 · 교사 미리보기) */
export function TeaserCardView({ card, compact = false }: { card: RaidTeaserCard; compact?: boolean }) {
  const [imageOk, setImageOk] = useState(true);
  useEffect(() => setImageOk(true), [card.image_url]);
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-[18px] border border-rose-300/30 bg-[radial-gradient(circle_at_50%_0%,#3b0a16_0%,#12050a_55%,#050206_100%)] text-center shadow-[0_0_60px_rgba(190,18,60,0.35)]',
        compact ? 'p-4' : 'p-5 md:p-7',
      )}
      style={{ animation: 'teaserRise .7s ease-out both' }}
    >
      <TeaserStyles />
      <div className="pointer-events-none absolute inset-2 rounded-[14px] border border-amber-200/15" />
      {card.kicker && <div className="text-[11px] font-black tracking-[0.3em] text-rose-200/80">{card.kicker}</div>}
      {card.image_url && imageOk && (
        <div className={cn('mx-auto mt-3 overflow-hidden rounded-[12px] border border-amber-200/20', compact ? 'max-w-[320px]' : 'max-w-[520px]')}>
          <img
            src={card.image_url}
            alt=""
            draggable={false}
            onError={() => setImageOk(false)}
            className="block w-full object-cover"
            style={{ animation: 'teaserSlowZoom 14s ease-out both' }}
          />
        </div>
      )}
      {card.title && (
        <div className={cn('mt-4 font-black leading-snug text-[#ffe4b5]', compact ? 'text-lg' : 'text-2xl md:text-3xl')} style={{ textShadow: '0 0 18px rgba(244,63,94,.45)' }}>
          {card.title}
        </div>
      )}
      {card.epithet && (
        <div className={cn('mt-2 whitespace-pre-line font-bold leading-relaxed text-rose-100', compact ? 'text-xs' : 'text-sm md:text-base')}>{card.epithet}</div>
      )}
      {card.body && (
        <div className={cn('mx-auto mt-3 max-w-[520px] whitespace-pre-line font-bold leading-7 text-rose-50/85', compact ? 'text-xs leading-6' : 'text-sm md:text-[15px]')}>{card.body}</div>
      )}
    </div>
  );
}

/** Step4 같은 MOMENT의 학생 화면: 이미지 + 글이 천천히 나타남 */
export function TeaserMomentScreen({
  kicker,
  imageUrl,
  text,
  onClose,
}: {
  kicker?: string | null;
  imageUrl?: string | null;
  text?: string | null;
  onClose: () => void;
}) {
  const [imageOk, setImageOk] = useState(true);
  const [canClose, setCanClose] = useState(false);
  const lines = (text ?? '').split('\n').filter((line) => line.trim() !== '');
  useEffect(() => {
    const timer = window.setTimeout(() => setCanClose(true), 2500 + lines.length * 1500);
    return () => window.clearTimeout(timer);
  }, [lines.length]);
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/95 px-4" style={{ animation: 'teaserFadeIn 1.2s ease-out both' }}>
      <TeaserStyles />
      <RosePetalsLayer count={10} className="z-[121]" />
      <div className="relative z-[122] w-full max-w-[640px] text-center">
        {kicker && <div className="text-xs font-black tracking-[0.35em] text-rose-200/80" style={{ animation: 'teaserRise 1s ease-out .3s both' }}>{kicker}</div>}
        {imageUrl && imageOk && (
          <div className="mx-auto mt-4 overflow-hidden rounded-[16px] border border-rose-300/20 shadow-[0_0_80px_rgba(190,18,60,0.45)]" style={{ animation: 'teaserFadeIn 1.6s ease-out .4s both' }}>
            <img src={imageUrl} alt="" draggable={false} onError={() => setImageOk(false)} className="block w-full object-cover" style={{ animation: 'teaserSlowZoom 16s ease-out both' }} />
          </div>
        )}
        <div className="mt-5 space-y-1.5">
          {lines.map((line, index) => (
            <div
              key={index}
              className="text-lg font-black leading-relaxed text-[#ffe4e6] md:text-2xl"
              style={{ animation: `teaserRise 1.1s ease-out ${1.4 + index * 1.5}s both`, textShadow: '0 0 16px rgba(244,63,94,.5)' }}
            >
              {line}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={!canClose}
          className={cn(
            'mt-7 rounded-full border px-6 py-2 text-sm font-black transition',
            canClose ? 'border-rose-200/50 bg-rose-500/15 text-rose-50 hover:bg-rose-500/25' : 'border-white/10 text-white/0',
          )}
        >
          …
        </button>
      </div>
    </div>
  );
}
