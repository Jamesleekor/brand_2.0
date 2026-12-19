import type { CSSProperties, ReactNode } from 'react';

import { prestigeBorderArtwork, PRESTIGE_BORDER_ARTWORK } from '@/components/shared/prestigeBorderAssets';
import type { OwnedPrestigeBorder } from '@/hooks/usePrestigeBorders';
import { cn } from '@/lib/utils/cn';
import './prestigeFrameCarcosa.css';
import './prestigeFrameNatureDragon.css';
import './prestigeFrameSignature.css';

export type PrestigeFrameVariant =
  | 'friend' | 'guild' | 'rankingChampion' | 'rankingPodium'
  | 'rankingElite' | 'rankingTopTen' | 'rankingStandard'
  | 'raidLobby' | 'raidBroadcast'
  | 'rankingMobile'; // RANKING_MOBILE_V1_20261218: 휴대폰 랭킹 카드(테두리를 카드 자리 안에서만 그림)

type PrestigeFrameProps = {
  border: OwnedPrestigeBorder | null | undefined;
  children: ReactNode;
  className?: string;
  compact?: boolean;
  variant?: PrestigeFrameVariant;
};

const LOCAL_CARCOSA_ASSETS = `${import.meta.env.BASE_URL}prestige-borders/carcosa-v2/`;
const LOCAL_COMPOSABLE_ASSETS = `${import.meta.env.BASE_URL}prestige-borders/composable-v7/`;
const LOCAL_SIGNATURE_ASSETS = `${import.meta.env.BASE_URL}prestige-borders/composable-v8/`;
const MOON_ORNAMENT_URL = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/expedition/prestige/prestige_border_carcosa_moon_ornament_v2.webp';

function accentFor(border: OwnedPrestigeBorder) {
  const identity = `${border.itemUid} ${border.name}`.toLowerCase();
  if (/dragon|용|황금/.test(identity)) return { edge: '#FFD18A', glow: 'rgba(255,186,91,.38)' };
  if (/tree|forest|world|세계수|숲/.test(identity)) return { edge: '#91DBB1', glow: 'rgba(107,221,153,.30)' };
  return { edge: '#AECDF8', glow: 'rgba(117,190,255,.32)' };
}

function composableAssetStyles(kind: 'tree' | 'dragon'): CSSProperties {
  const prefix = kind === 'tree' ? 'worldtree' : 'golden_dragon';
  return {
    '--prestige-rail-horizontal': `url("${LOCAL_COMPOSABLE_ASSETS}prestige_border_${prefix}_rail_horizontal_v7.webp")`,
    '--prestige-rail-vertical': `url("${LOCAL_COMPOSABLE_ASSETS}prestige_border_${prefix}_rail_vertical_v7.webp")`,
    '--prestige-main-ornament': `url("${LOCAL_COMPOSABLE_ASSETS}prestige_border_${prefix}_ornament_v4.webp")`,
    '--prestige-corner-ornament': kind === 'dragon'
      ? `url("${LOCAL_COMPOSABLE_ASSETS}prestige_border_golden_dragon_ruby_corner_v7.webp")`
      : 'none',
  } as CSSProperties;
}

/** November 2026 additions: item_uid -> asset file prefix (composable-v8). Rails + one ornament, no corner piece. */
type SignatureKind = 'pearl' | 'darkflame' | 'frost';
const SIGNATURE_PRESTIGE_KINDS: Record<string, SignatureKind> = {
  PRESTIGE_PEARL_2026: 'pearl',
  PRESTIGE_DARKFLAME_2026: 'darkflame',
  PRESTIGE_FROST_2026: 'frost',
};

function signatureAssetStyles(kind: SignatureKind): CSSProperties {
  return {
    '--prestige-rail-horizontal': `url("${LOCAL_SIGNATURE_ASSETS}prestige_border_${kind}_rail_horizontal_v8.webp")`,
    '--prestige-rail-vertical': `url("${LOCAL_SIGNATURE_ASSETS}prestige_border_${kind}_rail_vertical_v8.webp")`,
    '--prestige-main-ornament': `url("${LOCAL_SIGNATURE_ASSETS}prestige_border_${kind}_ornament_v8.webp")`,
  } as CSSProperties;
}

/**
 * Prestige art is composed from repeatable rails and fixed-ratio ornaments.
 * It never stretches a complete frame image or changes the underlying card's proportions.
 */
export function PrestigeFrame({ border, children, className, compact = false, variant }: PrestigeFrameProps) {
  if (!border) return <>{children}</>;

  const frameVariant = variant ?? (compact ? 'raidLobby' : 'friend');

  if (border.itemUid === 'PRESTIGE_MOON_2026') {
    const assetStyles = {
      '--carcosa-horizontal': `url("${LOCAL_CARCOSA_ASSETS}prestige_border_carcosa_glass_horizontal_v2.webp")`,
      '--carcosa-vertical': `url("${LOCAL_CARCOSA_ASSETS}prestige_border_carcosa_glass_vertical_v2.webp")`,
      '--carcosa-orb': `url("${LOCAL_CARCOSA_ASSETS}prestige_border_carcosa_orb_corner_v2.webp")`,
    } as CSSProperties;
    return (
      <div className={cn('carcosa-frame relative isolate min-w-0', className)} data-prestige-border={border.itemUid} data-carcosa-variant={frameVariant} style={assetStyles}>
        <div className="carcosa-frame__content relative z-10 h-full min-w-0">{children}</div>
        <div className="carcosa-frame__rail carcosa-frame__rail--top" aria-hidden="true" />
        <div className="carcosa-frame__rail carcosa-frame__rail--bottom" aria-hidden="true" />
        <div className="carcosa-frame__rail carcosa-frame__rail--left" aria-hidden="true" />
        <div className="carcosa-frame__rail carcosa-frame__rail--right" aria-hidden="true" />
        <img className="carcosa-frame__ornament carcosa-frame__ornament--moon" aria-hidden="true" alt="" src={MOON_ORNAMENT_URL} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = `${LOCAL_CARCOSA_ASSETS}prestige_border_carcosa_moon_ornament_v2.webp`; }} />
        <span className="carcosa-frame__ornament carcosa-frame__ornament--orb" aria-hidden="true" />
      </div>
    );
  }

  if (border.itemUid === 'PRESTIGE_TREE_2026' || border.itemUid === 'PRESTIGE_DRAGON_2026') {
    const kind = border.itemUid === 'PRESTIGE_TREE_2026' ? 'tree' : 'dragon';
    return (
      <div
        className={cn('prestige-composite-frame relative isolate min-w-0', className)}
        data-prestige-border={border.itemUid}
        data-prestige-kind={kind}
        data-prestige-variant={frameVariant}
        style={composableAssetStyles(kind)}
      >
        <div className="prestige-composite-frame__content relative z-10 h-full min-w-0">{children}</div>
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--top" aria-hidden="true" />
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--bottom" aria-hidden="true" />
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--left" aria-hidden="true" />
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--right" aria-hidden="true" />
        <span className="prestige-composite-frame__ornament" aria-hidden="true" />
        {kind === 'dragon' && <span className="prestige-composite-frame__corner" aria-hidden="true" />}
      </div>
    );
  }

  if (Object.prototype.hasOwnProperty.call(SIGNATURE_PRESTIGE_KINDS, border.itemUid)) {
    const kind = SIGNATURE_PRESTIGE_KINDS[border.itemUid];
    return (
      <div
        className={cn('prestige-composite-frame relative isolate min-w-0', className)}
        data-prestige-border={border.itemUid}
        data-prestige-kind={kind}
        data-prestige-variant={frameVariant}
        style={signatureAssetStyles(kind)}
      >
        <div className="prestige-composite-frame__content relative z-10 h-full min-w-0">{children}</div>
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--top" aria-hidden="true" />
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--bottom" aria-hidden="true" />
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--left" aria-hidden="true" />
        <span className="prestige-composite-frame__rail prestige-composite-frame__rail--right" aria-hidden="true" />
        <span className="prestige-composite-frame__ornament" aria-hidden="true" />
      </div>
    );
  }

  const accent = accentFor(border);
  const hasArtwork = Object.prototype.hasOwnProperty.call(PRESTIGE_BORDER_ARTWORK, border.itemUid);
  const imageUrl = prestigeBorderArtwork(border.itemUid, border.resourceUrl);
  const style: CSSProperties = {
    borderColor: accent.edge,
    boxShadow: `0 0 16px ${accent.glow}, inset 0 0 10px ${accent.glow}`,
  };
  return (
    <div className={cn('relative isolate min-w-0 rounded-card-lg border-2', hasArtwork && (compact ? 'px-1.5 py-1' : 'px-3 py-2'), className)} style={style} data-prestige-border={border.itemUid}>
      <div className="relative z-10 h-full min-w-0">{children}</div>
      <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 z-20 border-transparent', compact ? 'border-[12px]' : hasArtwork ? 'border-[26px]' : 'border-[14px]')}
        style={{
          borderImageSource: `url(${JSON.stringify(imageUrl)})`,
          borderImageSlice: hasArtwork ? '32% 24%' : '20%',
          borderImageWidth: hasArtwork ? (compact ? '12px' : '26px') : (compact ? '6px' : '14px'),
          borderImageRepeat: 'stretch',
        }} />
    </div>
  );
}
