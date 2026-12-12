// RAID_SCENE_CINEMATICS_V1_20261205
// 시네마틱 연출 하나(여러 단계)를 순서대로 재생한다.
// - 영상이 있는 연출: 화면 전체를 덮고(위아래 검은 띠), 끝나면 사라진다.
// - 영상이 없는 연출: 지금 화면 위에 음성과 자막만 얹는다.
// 한 단계는 "영상이 끝나고 + 음성이 끝나고 + 최소 표시 시간이 지나면" 다음으로 넘어간다.
import { useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/utils/cn';

import { isRaidSceneFullscreen, resolveRaidSceneMediaUrl, type RaidSceneCue } from './raidSceneCinematics';

const FADE_MS = 450;
const STEP_SAFETY_MS = 45_000;
const SUBTITLE_ONLY_HOLD_SECONDS = 3.5;

type StepProgress = { index: number; video: boolean; voice: boolean; hold: boolean };

// RAID_AUDIO_MIX_20261212: 음성을 100%보다 크게 키우는 증폭 회로 (소리가 찢어지지 않게 끝에 리미터를 둔다)
let voiceContext: AudioContext | null = null;

function playBoostedVoice(url: string, gainValue: number, onDone: () => void, onFallback: () => void): HTMLAudioElement | null {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    voiceContext ??= new Ctx();
    const context = voiceContext;
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.src = url;
    audio.volume = 1;
    const source = context.createMediaElementSource(audio);
    const gain = context.createGain();
    gain.gain.value = Math.min(2, gainValue);
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    source.connect(gain);
    gain.connect(limiter);
    limiter.connect(context.destination);
    let fellBack = false;
    const fallback = () => {
      if (fellBack) return;
      fellBack = true;
      try { source.disconnect(); } catch { /* 무시 */ }
      onFallback();
    };
    audio.addEventListener('ended', () => { try { source.disconnect(); } catch { /* 무시 */ } onDone(); });
    audio.addEventListener('error', fallback);
    // 소리 회로가 0.6초 안에 켜지지 않으면(브라우저 자동재생 제한 등) 기존 방식으로 재생한다
    void Promise.race([context.resume().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 600))])
      .then(() => {
        if (context.state !== 'running') throw new Error('voice context not running');
        return audio.play();
      })
      .catch(fallback);
    return audio;
  } catch {
    return null;
  }
}

export function RaidScenePlayer({
  cue,
  voiceVolume,
  onDone,
  className,
}: {
  cue: RaidSceneCue;
  /** 0이면 음성을 재생하지 않는다 (사운드 꺼짐·음소거). */
  voiceVolume: number;
  onDone: () => void;
  className?: string;
}) {
  const fullscreen = useMemo(() => isRaidSceneFullscreen(cue), [cue]);
  const steps = useMemo(
    () => cue.steps.map((step) => ({
      videoUrl: resolveRaidSceneMediaUrl(step.video_url, 'video'),
      voiceUrl: resolveRaidSceneMediaUrl(step.voice_url, 'voice'),
      subtitle: step.subtitle,
      holdSeconds: step.hold_seconds,
    })),
    [cue],
  );
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState<StepProgress>({ index: -1, video: false, voice: false, hold: false });
  const finishing = useRef(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const volumeRef = useRef(voiceVolume);
  volumeRef.current = voiceVolume;

  const step = steps[index] ?? null;
  const nextVideo = steps.slice(index + 1).find((item) => item.videoUrl)?.videoUrl ?? null;
  // RAID_SPECIAL_PATTERNS_V3_20261211: 영상 없이 목소리만 나오는 단계는 바로 앞 영상의 마지막 장면을 그대로 보여 준다 (검은 화면 대신)
  const heldVideo = !step?.videoUrl && fullscreen ? [...steps.slice(0, index)].reverse().find((item) => item.videoUrl)?.videoUrl ?? null : null;

  // 처음 나타날 때 부드럽게
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // 단계가 바뀔 때마다 진행 상태 초기화 + 음성·최소 시간·안전 타이머
  useEffect(() => {
    if (!step) return;
    const timers: number[] = [];
    let audio: HTMLAudioElement | null = null;
    let cancelled = false;
    const canVoice = Boolean(step.voiceUrl) && volumeRef.current > 0;
    const holdSeconds = step.videoUrl ? 0 : step.holdSeconds ?? (canVoice ? 0 : SUBTITLE_ONLY_HOLD_SECONDS);
    const stepIndex = index;
    const mark = (patch: Partial<Omit<StepProgress, 'index'>>) =>
      setProgress((p) => (p.index === stepIndex ? { ...p, ...patch } : p));
    setProgress({ index: stepIndex, video: !step.videoUrl, voice: !canVoice, hold: holdSeconds <= 0 });

    if (canVoice && step.voiceUrl) {
      const markVoiceDone = () => mark({ voice: true });
      // RAID_AUDIO_MIX_20261212: 볼륨이 1(100%)보다 크면 증폭 회로로 재생한다. 증폭 재생이 실패하면 기존 방식(최대 100%)으로 다시 재생.
      const playPlain = () => {
        if (cancelled) return null;
        const plain = new Audio(step.voiceUrl ?? undefined);
        plain.volume = Math.max(0, Math.min(1, volumeRef.current));
        plain.addEventListener('ended', markVoiceDone);
        plain.addEventListener('error', markVoiceDone);
        void plain.play().catch(markVoiceDone);
        return plain;
      };
      audio = volumeRef.current > 1 ? playBoostedVoice(step.voiceUrl, volumeRef.current, markVoiceDone, () => { audio = playPlain(); }) : null;
      if (!audio) audio = playPlain();
    }
    if (holdSeconds > 0) {
      timers.push(window.setTimeout(() => mark({ hold: true }), holdSeconds * 1000));
    }
    timers.push(window.setTimeout(() => mark({ video: true, voice: true, hold: true }), STEP_SAFETY_MS));

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      if (audio) {
        audio.pause();
        audio.src = '';
      }
    };
  }, [index, step]);

  // 단계 완료 → 다음 단계 또는 종료
  useEffect(() => {
    if (!step || progress.index !== index || !progress.video || !progress.voice || !progress.hold) return;
    if (index + 1 < steps.length) {
      setIndex((i) => i + 1);
      return;
    }
    if (finishing.current) return;
    finishing.current = true;
    setVisible(false);
    const timer = window.setTimeout(() => doneRef.current(), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [index, progress, step, steps.length]);

  if (!step) return null;

  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 z-[90] overflow-hidden transition-opacity ease-out',
        fullscreen ? 'bg-black' : '',
        visible ? 'opacity-100' : 'opacity-0',
        className,
      )}
      style={{ transitionDuration: `${FADE_MS}ms` }}
      aria-live="polite"
    >
      {step.videoUrl ? (
        <video
          key={`${index}-${step.videoUrl}`}
          src={step.videoUrl}
          autoPlay
          muted
          playsInline
          preload="auto"
          onEnded={() => setProgress((p) => (p.index === index ? { ...p, video: true } : p))}
          onError={() => setProgress((p) => (p.index === index ? { ...p, video: true } : p))}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}

      {heldVideo ? (
        <video
          key={`held-${index}-${heldVideo}`}
          src={heldVideo}
          muted
          playsInline
          preload="auto"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            if (Number.isFinite(video.duration) && video.duration > 0.2) video.currentTime = video.duration - 0.1;
          }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}

      {nextVideo ? <video src={nextVideo} preload="auto" muted playsInline className="hidden" /> : null}

      {fullscreen ? (
        <>
          <div className="absolute inset-x-0 top-0 h-[7%] bg-black" />
          <div className="absolute inset-x-0 bottom-0 h-[7%] bg-black" />
        </>
      ) : null}

      {step.subtitle ? (
        <div className={cn('absolute inset-x-0 flex justify-center px-[10%]', fullscreen ? 'bottom-[10%]' : 'bottom-[26%]')}>
          <div
            className={cn(
              'max-w-[1200px] text-center text-2xl font-bold leading-relaxed tracking-[0.04em] text-white lg:text-3xl',
              !fullscreen && 'rounded-card-lg border border-white/15 bg-black/55 px-6 py-3 backdrop-blur-sm',
            )}
            style={{ textShadow: '0 2px 12px rgba(0,0,0,0.9), 0 0 24px rgba(0,0,0,0.6)' }}
          >
            {step.subtitle}
          </div>
        </div>
      ) : null}
    </div>
  );
}
