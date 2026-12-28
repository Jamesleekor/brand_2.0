import { useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/utils/cn';

import type { RaidVisualConfigV1, RaidVisualPlaybackState } from './raidVisualTypes';
import { resolveRaidVisualMedia } from './raidVisualConfig';
import { RaidFxCanvas } from './RaidFxCanvas';
import { RaidCameraRig, type RaidCameraEvents } from './RaidCameraRig';
import { normalizeRaidCinematicConfig } from './raidCinematicPresets';
import { useRaidCinematicEvents } from './useRaidCinematicEvents';
import { RaidCinematicFxLayer } from './RaidCinematicFxLayer';

const ANIMATED_IMAGE_RE = /\.(?:webp|gif|apng)(?:$|[?#])/i;

function cleanUrl(value: string | null | undefined): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed || null;
}

function MediaLayer({
  url,
  bossName,
  poster,
  opacity,
  transitionMs,
  loop,
  onReady,
  onError,
}: {
  url: string;
  bossName: string;
  poster: string | null;
  opacity: number;
  transitionMs: number;
  /** RAID_ULTIMATE_VIDEO_V1_20261221: false 이면 한 번만 재생하고 마지막 장면에서 멈춘다 */
  loop?: boolean;
  onReady: () => void;
  onError: () => void;
}) {
  const animatedImage = ANIMATED_IMAGE_RE.test(url);
  const style = {
    opacity,
    transitionDuration: `${transitionMs}ms`,
  };

  if (animatedImage) {
    return (
      <img
        src={url}
        alt={bossName}
        draggable={false}
        onLoad={onReady}
        onError={onError}
        style={style}
        className="absolute inset-0 h-full w-full object-cover transition-opacity ease-out"
      />
    );
  }

  return (
    <video
      src={url}
      poster={poster || undefined}
      muted
      loop={loop !== false}
      autoPlay
      playsInline
      preload="auto"
      onCanPlay={onReady}
      onError={onError}
      style={style}
      className="absolute inset-0 h-full w-full object-cover transition-opacity ease-out"
    />
  );
}

export function RaidBossVisualStage({
  bossName,
  imageUrl,
  idleVideoUrl,
  visual,
  playbackState,
  cameraEvents,
  cameraActive = true,
  className,
}: {
  bossName: string;
  imageUrl: string | null | undefined;
  idleVideoUrl: string | null | undefined;
  visual: RaidVisualConfigV1 | null | undefined;
  playbackState: RaidVisualPlaybackState;
  cameraEvents?: RaidCameraEvents;
  cameraActive?: boolean;
  className?: string;
}) {
  // Explicitly opt in per QA raid through phase.metadata.visual_v2.qa_demo.
  const qaBoost = visual?.qa_demo === true;
  const cinematic = useMemo(() => normalizeRaidCinematicConfig(visual?.cinematic_v2), [visual?.cinematic_v2]);
  const pulse = useRaidCinematicEvents(cameraEvents, cameraActive && cinematic.enabled);
  const image = cleanUrl(imageUrl);
  const idle = cleanUrl(idleVideoUrl);
  const media = useMemo(() => resolveRaidVisualMedia(visual?.media), [visual?.media]);
  // RAID_VISUAL_EXTRA_20261228: start_seconds 가 있으면 그 지점부터 재생한다 (주소 뒤 #t=초, 반복할 때는 처음부터)
  const slotUrls = useMemo<Record<RaidVisualPlaybackState, string | null>>(() => {
    const from = (state: RaidVisualPlaybackState, value: string | null | undefined) => {
      const url = cleanUrl(value);
      const start = Number(media.start_seconds?.[state] ?? 0);
      return url && start > 0 && !url.includes('#') && !ANIMATED_IMAGE_RE.test(url) ? `${url}#t=${start}` : url;
    };
    return {
      IDLE: from('IDLE', idle),
      BASIC_ATTACK: from('BASIC_ATTACK', media.basic_attack_video_url),
      ENRAGE_BASIC_ATTACK: from('ENRAGE_BASIC_ATTACK', media.enrage_basic_attack_video_url),
      SPECIAL_PATTERN: from('SPECIAL_PATTERN', media.special_pattern_video_url),
      ENRAGE_SPECIAL_PATTERN: from('ENRAGE_SPECIAL_PATTERN', media.enrage_special_pattern_video_url),
      GROGGY: from('GROGGY', media.groggy_video_url),
      ENRAGE: from('ENRAGE', media.enrage_video_url),
      // RAID_ULTIMATE_VIDEO_V1_20261221
      ULTIMATE: from('ULTIMATE', media.ultimate_video_url),
      ENRAGE_ULTIMATE: from('ENRAGE_ULTIMATE', media.enrage_ultimate_video_url),
      REGROW: from('REGROW', media.regrow_video_url), // RAID_HYDRA_V1_20261224
      ENRAGE_GROGGY: from('ENRAGE_GROGGY', media.enrage_groggy_video_url),
      ENRAGE_TRANSITION: from('ENRAGE_TRANSITION', media.enrage_transition_video_url),
    };
  }, [idle, media]);
  // 필살기 영상은 기를 모으는 장면이라 반복하지 않고 마지막 장면(최고조)에서 멈춘다.
  const playOnceUrls = useMemo(
    () => new Set([
      slotUrls.ULTIMATE,
      slotUrls.ENRAGE_ULTIMATE,
      slotUrls.REGROW,
      slotUrls.ENRAGE_TRANSITION,
      ...(media.groggy_play_once ? [slotUrls.GROGGY, slotUrls.ENRAGE_GROGGY] : []),
      ...(Number(media.attack_tail_seconds ?? 0) > 0 ? [slotUrls.BASIC_ATTACK, slotUrls.ENRAGE_BASIC_ATTACK] : []),
    ].filter((url): url is string => Boolean(url))),
    [media.attack_tail_seconds, media.groggy_play_once, slotUrls],
  );
  const configuredCrossfadeMs = Number(media.crossfade_ms ?? 240);
  const crossfadeMs = Number.isFinite(configuredCrossfadeMs)
    ? Math.max(0, Math.min(2000, configuredCrossfadeMs))
    : 240;
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [incomingUrl, setIncomingUrl] = useState<string | null>(null);
  const [incomingVisible, setIncomingVisible] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const configuredUrls = Object.values(slotUrls).map((url) => url ?? '').join('|');
  useEffect(() => {
    setFailedUrls(new Set());
  }, [configuredUrls]);

  const targetUrl = useMemo(() => {
    const requested = slotUrls[playbackState];
    if (requested && !failedUrls.has(requested)) return requested;

    const preserveEnrageAppearance =
      playbackState === 'ENRAGE_BASIC_ATTACK' ||
      playbackState === 'ENRAGE_SPECIAL_PATTERN' ||
      playbackState === 'ENRAGE_ULTIMATE' ||
      playbackState === 'ENRAGE_GROGGY' ||
      playbackState === 'ENRAGE_TRANSITION' ||
      (playbackState === 'GROGGY' && cameraEvents?.enrageActive === true);
    const enrageFallback = slotUrls.ENRAGE;
    if (preserveEnrageAppearance && enrageFallback && !failedUrls.has(enrageFallback)) {
      return enrageFallback;
    }

    if (slotUrls.IDLE && !failedUrls.has(slotUrls.IDLE)) return slotUrls.IDLE;
    return null;
  }, [cameraEvents?.enrageActive, failedUrls, playbackState, slotUrls]);

  useEffect(() => {
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }

    if (targetUrl === activeUrl) {
      setIncomingUrl(null);
      setIncomingVisible(false);
      setFadingOut(false);
      return;
    }

    if (!targetUrl) {
      setIncomingUrl(null);
      setIncomingVisible(false);
      setFadingOut(true);
      transitionTimerRef.current = setTimeout(() => {
        setActiveUrl(null);
        setFadingOut(false);
      }, crossfadeMs);
      return;
    }

    setIncomingUrl(targetUrl);
    setIncomingVisible(false);
    setFadingOut(false);

    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
    };
  }, [activeUrl, crossfadeMs, targetUrl]);

  useEffect(() => () => {
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
  }, []);

  const markFailed = (url: string) => {
    setFailedUrls((current) => {
      const next = new Set(current);
      next.add(url);
      return next;
    });
    if (activeUrl === url) setActiveUrl(null);
    if (incomingUrl === url) {
      setIncomingUrl(null);
      setIncomingVisible(false);
    }
  };

  const revealIncoming = (url: string) => {
    if (incomingUrl !== url) return;
    requestAnimationFrame(() => {
      setIncomingVisible(true);
      transitionTimerRef.current = setTimeout(() => {
        setActiveUrl(url);
        setIncomingUrl(null);
        setIncomingVisible(false);
      }, crossfadeMs);
    });
  };

  return (
    <div className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)} aria-hidden="true">
      <RaidCameraRig camera={visual?.camera} events={cameraEvents} active={cameraActive} qaBoost={qaBoost} cinematic={cinematic} pulse={pulse}>
      {image ? (
        <img
          src={image}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(88,28,135,0.35),rgba(2,6,23,1)_60%)] text-8xl">
          👾
        </div>
      )}

      {activeUrl && (
        <MediaLayer
          key={activeUrl}
          url={activeUrl}
          bossName={bossName}
          poster={image}
          opacity={incomingVisible || fadingOut ? 0 : 1}
          transitionMs={crossfadeMs}
          loop={!playOnceUrls.has(activeUrl)}
          onReady={() => {}}
          onError={() => markFailed(activeUrl)}
        />
      )}

      {incomingUrl && (
        <MediaLayer
          key={incomingUrl}
          url={incomingUrl}
          bossName={bossName}
          poster={image}
          opacity={incomingVisible ? 1 : 0}
          transitionMs={crossfadeMs}
          loop={!playOnceUrls.has(incomingUrl)}
          onReady={() => revealIncoming(incomingUrl)}
          onError={() => markFailed(incomingUrl)}
        />
      )}

      {/* RAID_VISUAL_EXTRA_20261228: 전환 영상은 한순간만 나오므로 미리 받아 둔다 */}
      {slotUrls.ENRAGE_TRANSITION && cameraActive && cameraEvents?.enrageActive !== true && (
        <video src={slotUrls.ENRAGE_TRANSITION} preload="auto" muted playsInline className="hidden" />
      )}
      </RaidCameraRig>
      {!cinematic.enabled && <RaidFxCanvas fx={visual?.fx} qaBoost={qaBoost} />}
      <RaidCinematicFxLayer fx={visual?.fx} cinematic={cinematic} pulse={pulse} enrageActive={cameraEvents?.enrageActive===true} active={cameraActive} />
      {qaBoost && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md border border-fuchsia-300/80 bg-slate-950/90 px-3 py-2 text-left text-xs font-bold leading-5 text-fuchsia-100 shadow-lg">
          <div>VFX A-D QA DEMO | {playbackState}</div>
          <div>FX: {visual?.fx?.preset ?? 'NONE'} / {cinematic.enabled ? 'CINEMATIC V2' : 'BOOSTED'}</div>
          <div>CAMERA: {String(visual?.camera?.preset ?? 'LOCKED')} / BOOSTED</div>
        </div>
      )}
    </div>
  );
}
