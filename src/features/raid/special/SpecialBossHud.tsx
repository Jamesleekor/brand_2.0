// RAID_SPECIAL_BOSS_V1_20261208
// 스페셜 보스 화면 표시: 남은 시간(엔딩까지) + 지금 페이즈의 가호.
import { useRef } from 'react';

import { cn } from '@/lib/utils/cn';

import {
  formatRaidSpecialClock,
  raidSpecialWardFor,
  raidSpecialWardLabel,
  type RaidSpecialBossConfig,
} from './specialBoss';

/** hold 가 true 인 동안에는 마지막 값을 그대로 보여 준다. (일시정지·격돌·주문 각인 중 시간 멈춤) */
export function useHeldValue<T>(value: T, hold: boolean): T {
  const ref = useRef(value);
  if (!hold) ref.current = value;
  return hold ? ref.current : value;
}

/** 남은 시간(ms). 일시정지 중이면 일시정지를 누른 순간 기준. 끝나는 시각을 모르면 null. */
export function raidSpecialRemainingMs(
  endsAt: string | null | undefined,
  nowMs: number,
  pausedAt?: string | null,
  limitSeconds?: number,
): number | null {
  if (!endsAt) return null;
  const end = Date.parse(endsAt);
  if (!Number.isFinite(end)) return null;
  const pause = pausedAt ? Date.parse(pausedAt) : Number.NaN;
  const reference = Number.isFinite(pause) ? pause : nowMs;
  const remaining = Math.max(0, end - reference);
  // RAID_SPECIAL_BOSS_V2_20261210: 등장 연출 동안에는 제한 시간(예: 10:00)에서 멈춰 보인다.
  return limitSeconds && limitSeconds > 0 ? Math.min(remaining, limitSeconds * 1000) : remaining;
}

export function SpecialBossWardChip({
  config,
  stage,
  className,
}: {
  config: RaidSpecialBossConfig | null;
  /** 지금 단계 (raidSpecialStage) */
  stage: number | null | undefined;
  className?: string;
}) {
  const ward = raidSpecialWardFor(config, stage);
  const label = raidSpecialWardLabel(config, stage);
  if (!config || !label || ward <= 0) return null;
  return (
    <div
      className={cn(
        'rounded-full border border-rose-300/55 bg-rose-950/70 px-3 py-1 text-xs font-black text-rose-100 shadow-[0_0_22px_rgba(244,63,94,0.28)] backdrop-blur',
        className,
      )}
    >
      🌹 {label} · 받는 피해 −{Math.round(ward * 100)}%
    </div>
  );
}

/** 학생 전투 화면 위쪽 가운데: 「매혹까지 09:41」 + 가호 */
export function SpecialBossBattleBadge({
  config,
  stage,
  remainingMs,
  frozen,
}: {
  config: RaidSpecialBossConfig | null;
  stage: number | null | undefined;
  remainingMs: number | null;
  frozen: boolean;
}) {
  const shown = useHeldValue(remainingMs, frozen);
  if (!config) return null;
  const urgent = shown != null && shown <= 60_000;
  return (
    <div className="pointer-events-none absolute left-1/2 top-2 z-40 flex -translate-x-1/2 flex-col items-center gap-1">
      {shown != null && (
        <div
          className={cn(
            'rounded-full border px-4 py-1 font-mono text-sm font-black tabular-nums backdrop-blur',
            urgent
              ? 'animate-pulse border-red-300/70 bg-red-950/80 text-red-50 shadow-[0_0_26px_rgba(239,68,68,0.45)]'
              : 'border-rose-200/45 bg-black/60 text-rose-50',
          )}
        >
          🌹 {config.ending_title}까지 {formatRaidSpecialClock(shown)}
          {frozen ? <span className="ml-1 text-[10px] text-rose-200">⏸</span> : null}
        </div>
      )}
      <SpecialBossWardChip config={config} stage={stage} />
    </div>
  );
}

/**
 * RAID_SPECIAL_BOSS_V2_20261210
 * 학생 화면 전체를 덮는 안내: 등장·단계 전환 연출이 중계 화면에서 나오는 동안 「중계 화면을 바라봐 주세요」.
 * 화면 전체를 덮어서 이 동안은 공격 터치가 들어가지 않는다.
 */
export function SpecialBossWatchOverlay({
  kicker,
  title,
  remainingMs,
}: {
  kicker: string;
  title: string;
  remainingMs: number | null;
}) {
  const seconds = remainingMs == null ? null : Math.max(0, Math.ceil(remainingMs / 1000));
  return (
    <div
      className="absolute inset-0 z-[60] flex flex-col items-center justify-center bg-black/95 px-6 text-center"
      onPointerDown={(event) => event.stopPropagation()}
      role="status"
    >
      <div className="text-[11px] font-black uppercase tracking-[0.32em] text-rose-200">{kicker}</div>
      <div className="mt-3 text-2xl font-black text-rose-50 md:text-3xl">🌹 {title}</div>
      <div className="mt-4 text-base font-black text-amber-100 md:text-lg">고개를 들어 중계 화면을 바라봐 주세요.</div>
      {seconds != null && seconds > 0 ? (
        <div className="mt-6 font-mono text-4xl font-black tabular-nums text-rose-100">{seconds}</div>
      ) : null}
    </div>
  );
}

/**
 * RAID_SPECIAL_BOSS_V2_20261210
 * 중계 화면: 실패 엔딩 영상이 끝난 뒤 다시 대기 영상으로 돌아가지 않도록, 엔딩 마지막 영상의 마지막 장면에 멈춰 둔다.
 */
export function SpecialEndingStill({ videoUrl }: { videoUrl: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] bg-black">
      <video
        key={videoUrl}
        src={videoUrl}
        muted
        playsInline
        preload="auto"
        className="h-full w-full object-cover"
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          if (Number.isFinite(video.duration) && video.duration > 0.2) video.currentTime = video.duration - 0.1;
        }}
      />
    </div>
  );
}
