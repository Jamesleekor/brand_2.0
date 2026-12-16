// =====================================================================
// 회고의 망루 — 룰렛 (WATCHTOWER_P2_20261216)
// 결과는 서버가 먼저 정하고, 화면은 그 칸에 멈추도록 돌리기만 한다.
// 칸 크기는 실제 확률과 같은 비율로 그린다.
// 닫힌 시간에도 돌릴 수 있고, 12월 31일까지 운영한다.
// =====================================================================
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import {
  watchtowerRpc,
  WT_OUTCOME_LABEL,
  type WtRoulette,
  type WtSlot,
  type WtSlotKey,
  type WtSpinResult,
} from '@/lib/rpc/watchtower_rpc';

const SPIN_MS = 4600;

const SLOT_LOOK: Record<WtSlotKey, { icon: string; short: string; fill: string; text: string }> = {
  WOOD: { icon: '🪵', short: '장작', fill: '#3A2A1F', text: '#FFD9B0' },
  WELFARE: { icon: '🤝', short: '복지기금', fill: '#1F3346', text: '#BFE3FF' },
  AD_PASS: { icon: '📣', short: '광고권', fill: '#2A2446', text: '#D9CCFF' },
  FRAGMENT4: { icon: '💠', short: '조각×4', fill: '#123D3A', text: '#A8F0E4' },
  SNACK: { icon: '🍪', short: '간식', fill: '#46301A', text: '#FFE2A8' },
  ONE_MORE: { icon: '🔁', short: '한 번 더', fill: '#33333F', text: '#E8E6F0' },
  SPECIAL: { icon: '🔥', short: '특별 편린', fill: '#5A2A12', text: '#FFD93D' },
};

const TIER_CLASS: Record<string, string> = {
  일반: 'bg-white/10 text-text-primary',
  희귀: 'bg-sky-400/20 text-sky-200',
  보너스: 'bg-emerald-400/20 text-emerald-200',
  전설: 'bg-gold/25 text-gold',
};

export function WatchtowerRouletteTab() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['watchtower', 'roulette'],
    queryFn: () => watchtowerRpc.roulette(supabase),
    staleTime: 10_000,
    retry: false,
  });
  const data = query.data;

  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<WtSpinResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passBusy, setPassBusy] = useState<number | null>(null);
  const [passMsg, setPassMsg] = useState<string | null>(null);
  const rotationRef = useRef(0);

  const slices = useMemo(() => buildSlices(data?.slots ?? []), [data?.slots]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['watchtower'] });
  };

  const spin = async () => {
    if (!data || spinning) return;
    setError(null);
    setResult(null);
    setSpinning(true);
    let res: WtSpinResult;
    try {
      res = await watchtowerRpc.spin(supabase);
    } catch (e) {
      setError((e as Error).message);
      setSpinning(false);
      return;
    }
    const slice = slices.find((s) => s.key === res.slot);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (slice) {
      // 칸 가운데 근처(가장자리는 피해서)에 바늘이 오도록 회전 각도를 계산
      const jitter = (Math.random() - 0.5) * slice.sweep * 0.6;
      const target = 360 - (slice.center + jitter);
      const current = rotationRef.current;
      const delta = ((target - (current % 360)) % 360 + 360) % 360;
      const next = current + (reduced ? 360 : 360 * 6) + delta;
      rotationRef.current = next;
      setRotation(next);
    }
    window.setTimeout(() => {
      setResult(res);
      setSpinning(false);
      void refresh();
    }, reduced ? 900 : SPIN_MS + 150);
  };

  const redeemPass = async (passId: number) => {
    setPassBusy(passId);
    setPassMsg(null);
    setError(null);
    try {
      const res = await watchtowerRpc.useAdPass(supabase, passId);
      setPassMsg(`광고비 ${res.refunded_gold}골드를 돌려받았어요!`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPassBusy(null);
    }
  };

  if (query.isLoading) return <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>;
  if (query.isError || !data) {
    return (
      <div className="rounded-card-lg border border-danger/60 bg-danger/15 p-4 text-sm font-bold text-white">
        룰렛 정보를 불러오지 못했어요. {(query.error as Error | null)?.message}
      </div>
    );
  }

  const canSpin = data.open && data.ready && data.tickets > 0 && !spinning;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <section className="flex min-w-0 flex-1 flex-col items-center rounded-card-lg border border-gold/30 bg-gradient-to-b from-[#2A1A12] to-bg-card p-5 sm:p-6">
        <div className="text-xs font-black tracking-[0.3em] text-orange-300/80">WATCHTOWER ROULETTE</div>
        <div className="mt-1 font-display text-2xl text-gold">망루의 룰렛</div>

        <div className="relative mt-5 w-full max-w-[360px]">
          {/* 바늘 */}
          <div className="absolute left-1/2 top-[-6px] z-10 -translate-x-1/2" aria-hidden="true">
            <div className="h-0 w-0 border-x-[14px] border-t-[26px] border-x-transparent border-t-gold drop-shadow-[0_2px_6px_rgba(255,217,61,0.6)]" />
          </div>
          <svg
            viewBox="-110 -110 220 220"
            className="w-full drop-shadow-[0_0_30px_rgba(255,140,66,0.25)]"
            role="img"
            aria-label="룰렛 판"
          >
            <circle r="108" fill="#1A1625" stroke="#FFD93D" strokeOpacity="0.55" strokeWidth="2" />
            <g
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.7, 0.08, 1)` : 'none',
              }}
            >
              {slices.map((s) => {
                const look = SLOT_LOOK[s.key];
                const capped = s.key === 'WOOD' && data.wood_capped;
                const label = capped ? '한 번 더' : look.short;
                const icon = capped ? '🔁' : look.icon;
                return (
                  <g key={s.key}>
                    <path d={arcPath(s.start, s.end, 100)} fill={look.fill} stroke="#0F0B1A" strokeWidth="1.2" />
                    <g transform={`rotate(${s.center})`}>
                      <text y={-76} textAnchor="middle" fontSize="15">{icon}</text>
                      <text
                        y={-56}
                        textAnchor="middle"
                        fontSize={s.sweep < 32 ? 8.5 : 10}
                        fontWeight={800}
                        fill={look.text}
                        style={{ fontFamily: 'inherit' }}
                      >
                        {label}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
            <circle r="22" fill="#0F0B1A" stroke="#FFD93D" strokeOpacity="0.7" strokeWidth="2" />
            <text y="6" textAnchor="middle" fontSize="16">🔥</text>
          </svg>
        </div>

        <button
          type="button"
          disabled={!canSpin}
          onClick={() => void spin()}
          className="mt-5 rounded-card-md bg-gradient-to-r from-brand-primary to-gold px-10 py-3.5 text-lg font-black text-bg-base shadow-[0_6px_24px_rgba(255,140,66,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {spinning ? '돌아가는 중...' : `돌리기 · 뽑기권 ${data.tickets}장`}
        </button>

        <div className="mt-2 text-center text-xs font-bold text-text-secondary">
          {!data.open
            ? '룰렛 운영이 끝났어요.'
            : !data.ready
              ? '선생님이 룰렛을 준비하고 있어요. 조금만 기다려 주세요.'
              : data.tickets === 0
                ? '뽑기권이 없어요. 한 주에 문제 7개가 승인되면 뽑기권 1장을 받아요.'
                : `뽑기권은 ${formatUntil(data.until)}까지 쓸 수 있어요.`}
        </div>

        {result && <ResultCard result={result} roulette={data} />}
        {error && <div className="mt-4 w-full rounded-card-md border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-bold text-white">{error}</div>}
      </section>

      <aside className="flex w-full flex-none flex-col gap-3 lg:w-80">
        <SpecialCard roulette={data} />

        <div className="rounded-card-lg border border-line bg-bg-card p-4">
          <div className="mb-1 text-sm font-black text-white">확률표</div>
          {data.slots
            .filter((s) => s.key !== 'SPECIAL')
            .map((s) => {
              const capped = s.key === 'WOOD' && data.wood_capped;
              return (
                <div key={s.key} className="flex items-center justify-between border-b border-line/60 py-2 text-sm last:border-0">
                  <span className="flex items-center gap-2 text-text-primary">
                    <span className={cn('rounded-pill px-2 py-0.5 text-[11px] font-black', TIER_CLASS[s.tier] ?? TIER_CLASS['일반'])}>{s.tier}</span>
                    <span className={cn(capped && 'line-through opacity-60')}>{s.label}</span>
                    {capped && <span className="text-xs font-bold text-emerald-200">→ 한 번 더</span>}
                  </span>
                  <span className="font-black text-white">{s.weight}%</span>
                </div>
              );
            })}
          <div className="mt-2 text-xs font-bold leading-relaxed text-text-secondary">
            특별 편린은 아직 없는 편린이 먼저 나오고, 모두 가지고 있으면 편린 조각 5개로 바뀌어요. 장작을 10개 다 보탰다면 장작 칸은 한 번 더로 바뀌어요.
            ‘한 번 더’는 뽑기권을 쓰지 않아요.
          </div>
        </div>

        {data.ad_passes.length > 0 && (
          <div className="rounded-card-lg border border-violet-300/40 bg-violet-400/[0.07] p-4">
            <div className="text-sm font-black text-white">📣 2차직업 광고 게시권 {data.ad_passes.length}장</div>
            <div className="mt-1 text-xs font-bold leading-relaxed text-text-secondary">
              2차직업 광고가 승인되어 광고비가 빠진 뒤에 쓰면, 그 광고비를 돌려받아요.
            </div>
            {passMsg && <div className="mt-2 text-sm font-black text-success">{passMsg}</div>}
            <div className="mt-2 space-y-2">
              {data.ad_passes.map((p) =>
                p.target_ad ? (
                  <button
                    key={p.id}
                    type="button"
                    disabled={passBusy !== null}
                    onClick={() => void redeemPass(p.id)}
                    className="w-full rounded-card-md bg-violet-400/80 px-3 py-2 text-left text-sm font-black text-bg-base hover:brightness-110 disabled:opacity-50"
                  >
                    광고비 {p.target_ad.fee_gold}골드 돌려받기
                    <span className="block truncate text-xs font-bold opacity-80">{p.target_ad.service_title} · {p.target_ad.duration_days}일 광고</span>
                  </button>
                ) : (
                  <div key={p.id} className="rounded-card-md border border-dashed border-line px-3 py-2 text-xs font-bold text-text-secondary">
                    아직 돌려받을 광고비가 없어요. 장터에서 2차직업 광고를 신청해 승인되면 여기서 쓸 수 있어요.
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {data.recent.length > 0 && (
          <div className="rounded-card-lg border border-line bg-bg-card p-4">
            <div className="mb-1 text-sm font-black text-white">내 룰렛 기록</div>
            {data.recent.map((r) => (
              <div key={r.id} className="flex justify-between py-1 text-xs font-bold">
                <span className="text-text-primary">{SLOT_LOOK[r.slot].icon} {WT_OUTCOME_LABEL[r.outcome]}</span>
                <span className="text-text-secondary">{formatDateTime(r.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

// WATCHTOWER_P3_20261216: 특별 편린 여러 개 — 아직 없는 편린이 먼저 나온다
function SpecialCard({ roulette }: { roulette: WtRoulette }) {
  const list = roulette.specials && roulette.specials.length > 0 ? roulette.specials : roulette.special ? [roulette.special] : [];
  const weight = roulette.slots.find((s) => s.key === 'SPECIAL')?.weight ?? 10;
  const allOwned = list.length > 0 && list.every((sp) => sp.owned);
  return (
    <div className="overflow-hidden rounded-card-lg border border-gold/60 bg-gradient-to-br from-gold/15 to-brand-primary/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-pill bg-gold/25 px-2 py-0.5 text-[11px] font-black text-gold">전설 · {weight}%</span>
        <span className="text-xs font-black text-yellow-100/80">망루 특별 편린</span>
      </div>
      {list.length === 0 ? (
        <div className="mt-3 text-sm font-bold text-text-secondary">선생님이 특별 편린을 준비하고 있어요.</div>
      ) : (
        <div className={cn('mt-3 grid gap-2', list.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
          {list.map((sp) => (
            <div key={sp.id} className="min-w-0 rounded-card-md border border-gold/40 bg-bg-deep/60 p-2 text-center">
              <div className="relative mx-auto flex h-28 w-full items-center justify-center overflow-hidden rounded-card-md">
                {sp.image_url && sp.resource_kind !== 'EMOJI' ? (
                  <img src={sp.image_url} alt={sp.name} className="h-full w-full object-contain" />
                ) : (
                  <span className="text-4xl">{sp.emoji || '🔥'}</span>
                )}
                {sp.owned && (
                  <span className="absolute right-1 top-1 rounded-pill bg-success/90 px-1.5 py-0.5 text-[10px] font-black text-bg-base">보유</span>
                )}
              </div>
              <div className="mt-1 truncate text-sm font-black text-white">{sp.name}</div>
              {sp.epithet && <div className="truncate text-[11px] font-bold text-yellow-100/80">{sp.epithet}</div>}
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 text-xs font-bold leading-relaxed text-text-primary">
        회고의 망루에서만 얻을 수 있어요. {list.length > 1 ? '아직 없는 편린이 먼저 나와요. ' : ''}당첨되면 반 전체에 알림이 가요.
      </div>
      {allOwned && <div className="mt-1 text-xs font-black text-success">✔ 모두 모았어요! 이제 특별 편린 칸은 편린 조각 5개로 바뀌어요.</div>}
    </div>
  );
}

function ResultCard({ result, roulette }: { result: WtSpinResult; roulette: WtRoulette }) {
  const d = result.detail ?? {};
  const legendary = result.outcome === 'SPECIAL';
  let title = WT_OUTCOME_LABEL[result.outcome];
  let body = '';
  let wonImage: string | null = null;
  switch (result.outcome) {
    case 'WOOD':
      title = '봉화 장작 1개!';
      body = d.test_account ? '테스트 계정이라 봉화대에는 더해지지 않아요.' : `봉화대에 장작을 보탰어요. (내 장작 ${d.my_beacon ?? '-'}개)`;
      break;
    case 'WELFARE':
      title = '복지기금 기부권!';
      body = d.test_account ? '테스트 계정이라 복지기금에는 넣지 않았어요.' : '내 이름으로 복지기금에 1,000골드가 들어갔어요.';
      break;
    case 'AD_PASS':
      title = '2차직업 광고 게시권!';
      body = '광고가 승인된 뒤 오른쪽에서 쓰면 광고비를 돌려받아요.';
      break;
    case 'FRAGMENT4':
      title = '편린 조각 ×4!';
      body = `편린 조각 4개를 얻었어요. (지금 ${d.balance ?? '-'}개)`;
      break;
    case 'SNACK':
      title = '간식 쿠폰!';
      body = `${d.item_name ?? '간식 쿠폰'} 1장을 받았어요. 인벤토리에서 원하는 간식으로 바꿀 수 있어요.`;
      break;
    case 'ONE_MORE':
      title = '한 번 더!';
      body =
        d.reason === 'WOOD_CAPPED'
          ? '장작을 10개 모두 보태서 장작 칸이 한 번 더로 바뀌었어요. 뽑기권은 그대로예요.'
          : d.reason === 'NO_SNACK_COUPON_ITEM'
            ? '간식 쿠폰이 준비되지 않아 한 번 더로 바뀌었어요. 뽑기권은 그대로예요.'
            : '뽑기권이 그대로 남아 있어요. 한 번 더 돌려 보세요!';
      break;
    case 'SPECIAL':
      title = `전설! 「${d.character_name ?? roulette.special?.name ?? '특별 편린'}」`;
      body = '망루 특별 편린을 얻었어요! 편린 도감에서 확인해 보세요.';
      wonImage = (roulette.specials ?? []).find((sp) => sp.id === d.character_id)?.image_url ?? null;
      break;
    case 'SPECIAL_DUP':
      title = '특별 편린 (모두 보유)';
      body = `특별 편린을 이미 모두 가지고 있어서 편린 조각 5개로 바뀌었어요. (지금 ${d.balance ?? '-'}개)`;
      break;
  }
  return (
    <div
      role="status"
      className={cn(
        'mt-5 w-full rounded-card-lg border p-4 text-center',
        legendary
          ? 'animate-pulse border-gold bg-gold/20 shadow-[0_0_40px_rgba(255,217,61,0.45)]'
          : 'border-gold/40 bg-gold/[0.08]',
      )}
    >
      {wonImage ? (
        <img src={wonImage} alt="" className="mx-auto h-40 w-auto object-contain drop-shadow-[0_0_24px_rgba(255,217,61,0.6)]" />
      ) : (
        <div className="text-3xl" aria-hidden="true">{SLOT_LOOK[result.slot].icon}</div>
      )}
      <div className={cn('mt-1 font-black', legendary ? 'text-2xl text-gold' : 'text-xl text-white')}>{title}</div>
      <div className="mt-1 text-sm font-bold text-text-primary">{body}</div>
      <div className="mt-2 text-xs font-bold text-text-secondary">남은 뽑기권 {result.tickets_left}장</div>
    </div>
  );
}

// ---------------------------------------------------------------------
// 원판 계산
// ---------------------------------------------------------------------
interface Slice {
  key: WtSlotKey;
  start: number;
  end: number;
  center: number;
  sweep: number;
}

function buildSlices(slots: WtSlot[]): Slice[] {
  const total = slots.reduce((sum, s) => sum + s.weight, 0) || 1;
  let angle = 0;
  return slots.map((s) => {
    const sweep = (s.weight / total) * 360;
    const slice = { key: s.key, start: angle, end: angle + sweep, center: angle + sweep / 2, sweep };
    angle += sweep;
    return slice;
  });
}

/** 12시 방향을 0도로, 시계 방향으로 잰 부채꼴 경로 */
function arcPath(startDeg: number, endDeg: number, r: number): string {
  const p = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(r * Math.cos(rad)).toFixed(3)} ${(r * Math.sin(rad)).toFixed(3)}`;
  };
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M 0 0 L ${p(startDeg)} A ${r} ${r} 0 ${large} 1 ${p(endDeg)} Z`;
}

function formatUntil(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일`;
}
