// =====================================================================
// B.R.A.N.D 2.0 — 회고의 망루 (학생)
// WATCHTOWER_P1_20261216
// 봉화대(맨 위) + 오르기 / 출제하기 / 내 문제
// 닫힌 시간에는 오르기·출제하기 대신 안내, 봉화대와 내 문제는 항상 열림
// =====================================================================
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { PageHeader, LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { watchtowerRpc, wtNextOpenText, type WtMyQuestion, type WtStatus } from '@/lib/rpc/watchtower_rpc';
import { WatchtowerClimbTab } from './WatchtowerClimbTab';
import { WatchtowerAuthorTab } from './WatchtowerAuthorTab';
import { WatchtowerMyQuestionsTab } from './WatchtowerMyQuestionsTab';
import { WatchtowerRouletteTab } from './WatchtowerRouletteTab'; // WATCHTOWER_P2_20261216

export const WT_STATUS_KEY = ['watchtower', 'status'] as const;

type TabKey = 'climb' | 'author' | 'mine' | 'roulette';
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'climb', label: '오르기' },
  { key: 'author', label: '출제하기' },
  { key: 'mine', label: '내 문제' },
  { key: 'roulette', label: '룰렛' },
];

export default function WatchtowerPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) || 'climb';
  const [editing, setEditing] = useState<WtMyQuestion | null>(null);

  const statusQuery = useQuery({
    queryKey: WT_STATUS_KEY,
    queryFn: () => watchtowerRpc.status(supabase),
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const status = statusQuery.data;

  const goTab = (key: TabKey) => {
    const next = new URLSearchParams(params);
    next.set('tab', key);
    setParams(next, { replace: true });
  };

  const startEdit = (q: WtMyQuestion) => {
    setEditing(q);
    goTab('author');
  };

  return (
    <div className="min-h-screen bg-bg-base pb-10">
      <PageHeader title="회고의 망루" emoji="🔥" right={status ? <OpenBadge status={status} /> : null} />

      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-4">
        {statusQuery.isLoading && (
          <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
        )}
        {statusQuery.isError && (
          <div className="rounded-card-lg border border-danger/60 bg-danger/15 p-4 text-sm font-bold text-white">
            망루 정보를 불러오지 못했어요. 잠시 뒤 다시 들어와 주세요.
            <div className="mt-1 text-xs text-text-secondary">{(statusQuery.error as Error).message}</div>
          </div>
        )}

        {status && !status.enabled && (
          <div className="rounded-card-lg border border-line bg-bg-card p-8 text-center">
            <div className="text-4xl">🗼</div>
            <div className="mt-3 text-lg font-black text-white">회고의 망루는 아직 준비 중이에요</div>
            <div className="mt-1 text-sm font-bold text-text-secondary">선생님이 망루를 열면 이곳에서 문제를 내고 풀 수 있어요.</div>
          </div>
        )}

        {status && status.enabled && (
          <>
            <BeaconPanel status={status} onGoRoulette={() => goTab('roulette')} />

            <nav aria-label="망루 메뉴" className="flex gap-1 border-b border-line">
              {TABS.filter((t) => t.key !== 'roulette' || status.roulette_open || status.unspent_tickets > 0).map((t) => {
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => goTab(t.key)}
                    className={cn(
                      '-mb-px border-b-[3px] px-4 py-3 text-sm font-black transition sm:px-6 sm:text-base',
                      active ? 'border-gold text-gold' : 'border-transparent text-text-secondary hover:text-white',
                    )}
                  >
                    {t.label}
                    {t.key === 'roulette' && status.unspent_tickets > 0 && (
                      <span className="ml-1.5 rounded-pill bg-gold px-1.5 py-0.5 text-[10px] font-black text-bg-base">
                        {status.unspent_tickets}
                      </span>
                    )}
                    {t.key === 'mine' && status.rejected_count > 0 && (
                      <span className="ml-1.5 rounded-pill bg-danger/80 px-1.5 py-0.5 text-[10px] font-black text-white">
                        {status.rejected_count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {(tab === 'climb' || tab === 'author') && !status.is_open && <ClosedCard status={status} />}
            {tab === 'climb' && status.is_open && <WatchtowerClimbTab status={status} onGoAuthor={() => goTab('author')} />}
            {tab === 'author' && status.is_open && (
              <WatchtowerAuthorTab
                status={status}
                editing={editing}
                onCancelEdit={() => setEditing(null)}
                onSubmitted={() => { setEditing(null); goTab('mine'); }}
              />
            )}
            {tab === 'mine' && <WatchtowerMyQuestionsTab status={status} onEdit={startEdit} />}
            {tab === 'roulette' && <WatchtowerRouletteTab />}
          </>
        )}
      </div>
    </div>
  );
}

function OpenBadge({ status }: { status: WtStatus }) {
  if (!status.enabled) return null;
  return status.is_open ? (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-success/50 bg-success/15 px-3 py-1 text-xs font-black text-success">
      <span className="h-2 w-2 rounded-full bg-success" />개방 중 · {status.close_time}까지
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-bg-card px-3 py-1 text-xs font-black text-text-secondary">
      <span className="h-2 w-2 rounded-full bg-text-secondary" />닫힘
    </span>
  );
}

function ClosedCard({ status }: { status: WtStatus }) {
  return (
    <div className="rounded-card-lg border border-dashed border-line bg-bg-card/60 px-6 py-12 text-center">
      <div className="text-4xl">🗼</div>
      <div className="mt-3 text-lg font-black text-white">망루는 {wtNextOpenText(status.next_open_at)}에 다시 열려요</div>
      <div className="mt-1 text-sm font-bold text-text-secondary">
        문제 풀기와 출제는 학교 오는 날 {status.open_time}~{status.close_time}에만 할 수 있어요.
      </div>
      <div className="mt-1 text-sm font-bold text-text-secondary">내 문제의 승인 결과는 지금도 확인할 수 있어요.</div>
    </div>
  );
}

function BeaconPanel({ status, onGoRoulette }: { status: WtStatus; onGoRoulette: () => void }) {
  const thresholds = status.beacon_thresholds.length > 0 ? status.beacon_thresholds : [100, 200, 300];
  const total = status.beacon_total;
  const nextIndex = thresholds.findIndex((t) => total < t);
  const nextTarget = nextIndex === -1 ? thresholds[thresholds.length - 1] : thresholds[nextIndex];
  const prevTarget = nextIndex <= 0 ? 0 : thresholds[nextIndex - 1];
  const pct = nextIndex === -1 ? 100 : Math.min(100, Math.round(((total - prevTarget) / Math.max(1, nextTarget - prevTarget)) * 100));
  const others = Math.max(0, status.beacon_contributor_count - status.beacon_contributors.length);

  return (
    <section aria-label="봉화대" className="rounded-card-lg border border-brand-primary/40 bg-brand-primary/[0.07] p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-base font-black text-white sm:text-lg">
          봉화대 <span className="ml-1 text-xs font-bold text-text-secondary sm:text-sm">반 전체가 함께 장작을 쌓아요</span>
        </div>
        <div className="text-sm font-bold text-text-primary">
          쌓인 장작 <b className="text-2xl font-black text-gold">{total}</b>개
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {thresholds.map((t, i) => {
          const lit = total >= t;
          const reward = i === 0 ? status.beacon_first_reward : '???';
          return (
            <div
              key={t}
              className={cn(
                'flex items-center gap-3 rounded-card-md border px-3 py-3',
                lit ? 'border-gold/70 bg-gold/15' : i === 0 ? 'border-gold/40 bg-gold/[0.06]' : 'border-dashed border-line',
              )}
            >
              <span className={cn('text-2xl', !lit && i > 0 && 'opacity-40 grayscale')} aria-hidden="true">{lit ? '🔥' : '🪵'}</span>
              <div className="min-w-0">
                <div className={cn('text-xs font-black', i === 0 || lit ? 'text-gold' : 'text-text-secondary')}>
                  {i + 1}번째 봉화 · 장작 {t}개{lit ? ' · 점화!' : ''}
                </div>
                <div className={cn('mt-0.5 truncate font-black', i === 0 || lit ? 'text-sm text-white' : 'text-base tracking-[0.2em] text-text-primary')}>
                  {reward}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3">
        <div className="mb-1.5 flex justify-between text-xs font-bold text-text-primary">
          <span>{nextIndex === -1 ? '모든 봉화가 켜졌어요!' : `${nextIndex + 1}번째 봉화까지 장작 ${nextTarget - total}개`}</span>
          <span>{total} / {nextTarget}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-brand-primary to-gold transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-text-secondary">
        <span>
          {status.beacon_contributors.length === 0
            ? '아직 장작을 보탠 사람이 없어요. 첫 장작을 올려 보세요!'
            : `장작을 보탠 사람 · ${status.beacon_contributors.map((c) => `${c.name} ${c.count}`).join(' · ')}${others > 0 ? ` 외 ${others}명` : ''}`}
        </span>
        <span className="text-text-primary">내가 보탠 장작 {status.my_beacon} / {status.beacon_cap}</span>
      </div>

      {status.unspent_tickets > 0 && (
        <button
          type="button"
          onClick={onGoRoulette}
          className="mt-3 flex w-full items-center justify-between rounded-card-md border border-gold/50 bg-gold/10 px-3 py-2 text-left text-sm font-black text-gold transition hover:bg-gold/20"
        >
          <span>🎟️ 룰렛 뽑기권 {status.unspent_tickets}장이 있어요</span>
          <span>돌리러 가기 →</span>
        </button>
      )}
    </section>
  );
}
