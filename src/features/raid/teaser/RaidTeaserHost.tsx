// RAID_TEASER_20261207 — 학생 화면 어디서나 예고를 받아 보여 준다(앱 전체에 한 번만 붙임).
// · 홈(/home): 장미 꽃잎
// · CARD: 처음 한 번 팝업(레이드 전투 화면에서는 미뤘다가 다른 화면에서), 다시 보기는 레이드 관문의 🌹 버튼
// · MOMENT: 활성화 후 10분 안에 접속해 있는 학생에게 한 번(전투 결과 화면 포함). 다시 볼 수 없음
// · 선생님 화면(/teacher...)에서는 아무것도 띄우지 않는다.
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';

import { supabase } from '@/lib/supabase/client';
import { useStudentId } from '@/stores/auth_store';
import { raidTeaserRpc, type RaidTeaserStudentCard, type RaidTeaserStudentState } from '@/lib/rpc/raid_teaser_rpc';
import { cn } from '@/lib/utils/cn';
import { RosePetalsLayer, TeaserCardView, TeaserMomentScreen, TeaserRoseIcon, TeaserStyles } from './TeaserVisuals';

const SEEN_PREFIX = 'raid-teaser-seen';

/** 예고 상태(같은 키를 쓰는 화면끼리 한 번만 불러온다). 예고가 진행 중이면 6초, 아니면 60초마다 확인 */
export function useRaidTeaserState() {
  const studentId = useStudentId();
  return useQuery({
    queryKey: ['raid-teaser-state', studentId],
    enabled: Boolean(studentId),
    queryFn: async (): Promise<RaidTeaserStudentState> => {
      const result = await raidTeaserRpc.studentState(supabase);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 3_000,
    refetchInterval: (query) => (query.state.data?.active ? 6_000 : 60_000),
    refetchOnWindowFocus: true,
    retry: false,
  });
}

function seenKey(studentId: number | null, eventId: number | undefined, step: number, activatedAt: string) {
  return `${SEEN_PREFIX}:${studentId ?? 0}:${eventId ?? 0}:${step}:${activatedAt}`;
}
function isSeen(key: string) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function markSeen(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* 저장이 막힌 기기에서는 이번 화면에서만 기억한다 */
  }
}

export function RaidTeaserHost() {
  const studentId = useStudentId();
  const location = useLocation();
  const query = useRaidTeaserState();
  const state = query.data;
  const [closedKeys, setClosedKeys] = useState<string[]>([]);

  const onTeacherPage = location.pathname.startsWith('/teacher');
  const inBattle = /^\/raid\/[^/]+\/battle/.test(location.pathname);

  const momentKey = state?.active && state.moment
    ? seenKey(studentId, state.event_id, state.moment.step, state.moment.activated_at)
    : null;
  const showMoment = Boolean(momentKey && !closedKeys.includes(momentKey) && !isSeen(momentKey));

  const pendingCard = useMemo<{ key: string; card: RaidTeaserStudentCard } | null>(() => {
    if (!state?.active) return null;
    for (const card of state.cards ?? []) {
      const key = seenKey(studentId, state.event_id, card.step, card.activated_at);
      if (!closedKeys.includes(key) && !isSeen(key) && card.card) return { key, card };
    }
    return null;
  }, [state, studentId, closedKeys]);

  // 다른 기기에서 본 카드도 이 기기에서는 처음이면 보여 준다(기기마다 기억)
  useEffect(() => setClosedKeys([]), [studentId]);

  if (!studentId || onTeacherPage || !state?.active) return null;

  const close = (key: string) => {
    markSeen(key);
    setClosedKeys((keys) => [...keys, key]);
  };

  return (
    <>
      {state.petals && location.pathname === '/home' && <RosePetalsLayer />}
      {showMoment && momentKey && state.moment ? (
        <TeaserMomentScreen
          kicker={state.moment.kicker}
          imageUrl={state.moment.image_url}
          text={state.moment.text}
          onClose={() => close(momentKey)}
        />
      ) : pendingCard && !inBattle ? (
        <TeaserCardOverlay card={pendingCard.card} onClose={() => close(pendingCard.key)} />
      ) : null}
    </>
  );
}

function TeaserCardOverlay({ card, onClose }: { card: RaidTeaserStudentCard; onClose: () => void }) {
  const [canClose, setCanClose] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCanClose(true), 1800);
    return () => window.clearTimeout(timer);
  }, []);
  if (!card.card) return null;
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-black/85 px-4 py-6" style={{ animation: 'teaserFadeIn .8s ease-out both' }}>
      <TeaserStyles />
      <div className="w-full max-w-[600px]">
        <TeaserCardView card={card.card} />
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={onClose}
            disabled={!canClose}
            className={cn(
              'rounded-full border px-6 py-2 text-sm font-black transition',
              canClose ? 'border-rose-200/50 bg-rose-500/15 text-rose-50 hover:bg-rose-500/25' : 'cursor-wait border-white/10 text-white/40',
            )}
          >
            닫기
          </button>
          {card.revisitable && <div className="mt-2 text-[11px] font-bold text-rose-100/60">레이드관문의 🌹 버튼에서 다시 볼 수 있어요</div>}
        </div>
      </div>
    </div>
  );
}

/** 레이드 관문 화면의 「🌹 남겨진 흔적」 버튼(다시 볼 수 있는 카드가 있을 때만) */
export function RaidTeaserArchiveButton({ className }: { className?: string }) {
  const query = useRaidTeaserState();
  const [open, setOpen] = useState(false);
  const cards = (query.data?.active ? query.data.cards ?? [] : []).filter((card) => card.revisitable && card.card);
  if (cards.length === 0) return null;
  const rose = query.data?.rose === 'OPEN' ? 'OPEN' : 'CLOSED';
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex items-center gap-2 rounded-full border border-rose-300/40 bg-rose-950/50 px-3 py-1.5 text-xs font-black text-rose-100 shadow-[0_0_18px_rgba(190,18,60,0.3)] transition hover:bg-rose-900/50',
          className,
        )}
      >
        <TeaserStyles />
        <TeaserRoseIcon state={rose} size={16} />
        남겨진 흔적 {cards.length}
      </button>
      {open && (
        <div className="fixed inset-0 z-[110] overflow-y-auto bg-black/85 px-4 py-6" onClick={() => setOpen(false)}>
          <div className="mx-auto w-full max-w-[600px] space-y-4" onClick={(event) => event.stopPropagation()}>
            {cards.map((card) => (card.card ? <TeaserCardView key={card.step} card={card.card} /> : null))}
            <div className="text-center">
              <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-rose-200/50 bg-rose-500/15 px-6 py-2 text-sm font-black text-rose-50">
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
