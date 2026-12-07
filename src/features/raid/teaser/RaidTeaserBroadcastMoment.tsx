// RAID_TEASER_20261207 — 중계 화면: 교사가 MOMENT 스텝(예: Step4 장미를 든 손)을 활성화하면 전체 화면으로 한 번 보여 준다.
// 화면이 어두워짐 → 이미지가 천천히 드러남 → 목소리 + 자막 → 끝나면 사라짐. 같은 활성화는 이 창에서 한 번만 재생한다.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase/client';
import { raidTeaserRpc, type RaidTeaserMoment } from '@/lib/rpc/raid_teaser_rpc';
import { RosePetalsLayer, TeaserStyles } from './TeaserVisuals';

const PLAYED_PREFIX = 'raid-teaser-moment-played';
/** 활성화 후 이 시간 안에 알아챈 것만 재생(창을 늦게 열었을 때 지난 연출이 나오지 않게) */
const FRESH_MS = 90_000;
const FADE_MS = 1200;

function playedKey(eventId: number, step: number, activatedAt: string) {
  return `${PLAYED_PREFIX}:${eventId}:${step}:${activatedAt}`;
}

export function RaidTeaserBroadcastMoment({
  raidId,
  voiceVolume,
  onPlayingChange,
}: {
  raidId: number;
  /** 0이면 목소리를 내지 않는다(사운드 활성화 전) */
  voiceVolume: number;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const query = useQuery({
    queryKey: ['teacher-raid-teaser-moment', raidId],
    enabled: Number.isFinite(raidId) && raidId > 0,
    queryFn: async () => {
      const result = await raidTeaserRpc.moment(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    refetchInterval: 3_000,
    staleTime: 1_000,
    retry: false,
  });
  const [current, setCurrent] = useState<{ key: string; moment: RaidTeaserMoment } | null>(null);

  useEffect(() => {
    const data = query.data;
    if (!data?.moment?.moment || current) return;
    const { event_id: eventId, step, activated_at: activatedAt, moment } = data.moment;
    const key = playedKey(eventId, step, activatedAt);
    try {
      if (sessionStorage.getItem(key) === '1') return;
    } catch {
      /* 저장이 막혀 있으면 아래 시간 조건만 본다 */
    }
    const age = Date.parse(data.server_now) - Date.parse(activatedAt);
    if (!Number.isFinite(age) || age > FRESH_MS) return;
    try {
      sessionStorage.setItem(key, '1');
    } catch {
      /* 무시 */
    }
    setCurrent({ key, moment });
  }, [query.data, current]);

  if (!current) return null;
  return (
    <MomentPlayer
      key={current.key}
      moment={current.moment}
      voiceVolume={voiceVolume}
      onPlayingChange={onPlayingChange}
      onDone={() => setCurrent(null)}
    />
  );
}

function MomentPlayer({
  moment,
  voiceVolume,
  onPlayingChange,
  onDone,
}: {
  moment: RaidTeaserMoment;
  voiceVolume: number;
  onPlayingChange?: (playing: boolean) => void;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<'in' | 'play' | 'out'>('in');
  const [imageOk, setImageOk] = useState(true);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onPlayingRef = useRef(onPlayingChange);
  onPlayingRef.current = onPlayingChange;
  // 재생 도중 음량이 바뀌어도 처음부터 다시 시작하지 않게 ref로 읽는다
  const volumeRef = useRef(voiceVolume);
  volumeRef.current = voiceVolume;

  useEffect(() => {
    onPlayingRef.current?.(true);
    let audio: HTMLAudioElement | null = null;
    const timers: number[] = [];
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      setPhase('out');
      timers.push(window.setTimeout(() => {
        onPlayingRef.current?.(false);
        onDoneRef.current();
      }, FADE_MS));
    };
    timers.push(window.setTimeout(() => setPhase('play'), 300));
    // 목소리는 화면이 어두워지고 이미지가 드러난 뒤에
    timers.push(window.setTimeout(() => {
      const volume = volumeRef.current;
      if (moment.voice_url && volume > 0) {
        audio = new Audio(moment.voice_url);
        audio.volume = Math.max(0, Math.min(1, volume));
        audio.onended = () => { timers.push(window.setTimeout(finish, 2500)); };
        audio.onerror = () => { timers.push(window.setTimeout(finish, 9000)); };
        void audio.play().catch(() => { timers.push(window.setTimeout(finish, 9000)); });
      } else {
        timers.push(window.setTimeout(finish, 11000));
      }
    }, 1800));
    // 안전장치: 무슨 일이 있어도 40초 뒤에는 닫는다
    timers.push(window.setTimeout(finish, 40000));
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      if (audio) {
        audio.pause();
        audio.src = '';
      }
      if (!doneRef.current) onPlayingRef.current?.(false);
    };
  }, [moment.voice_url]);

  const visible = phase === 'play';
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[95] flex flex-col items-center justify-center bg-black"
      style={{ opacity: phase === 'out' ? 0 : 1, transition: `opacity ${FADE_MS}ms ease` }}
    >
      <TeaserStyles />
      <RosePetalsLayer count={12} className="z-[96]" />
      {moment.image_url && imageOk && (
        <div
          className="relative z-[97] overflow-hidden rounded-[18px] shadow-[0_0_120px_rgba(190,18,60,0.45)]"
          style={{ opacity: visible ? 1 : 0, transition: 'opacity 2200ms ease', maxWidth: '72vw' }}
        >
          <img
            src={moment.image_url}
            alt=""
            onError={() => setImageOk(false)}
            className="block max-h-[66vh] w-auto object-contain"
            style={{ animation: 'teaserSlowZoom 18s ease-out both' }}
          />
        </div>
      )}
      {moment.subtitle && (
        <div
          className="relative z-[97] mt-8 max-w-[80vw] whitespace-pre-line text-center text-[clamp(20px,2.4vw,40px)] font-black leading-relaxed text-[#ffe4e6]"
          style={{ opacity: visible ? 1 : 0, transition: 'opacity 1600ms ease 1600ms', textShadow: '0 0 24px rgba(244,63,94,.55), 0 2px 6px rgba(0,0,0,.9)' }}
        >
          {moment.subtitle}
        </div>
      )}
    </div>
  );
}
