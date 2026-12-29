// RAID_HYDRA_V1_20261224 — 트리니티 히드라 학생 전투 화면
// 세 갈래 브레스(칸 이동 1·2·3) · 불로 지지는 목 · 운명의 표식 · 공허의 장막 · 자라난 머리 표시
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { raidStudentRpc, type RaidBattleState } from '@/lib/rpc/raid_student_rpc';

import {
  HYDRA_LANE_LABEL,
  hydraActiveTelegraph,
  hydraAfflictedLeftMs,
  hydraFateLockedLeftMs,
  hydraHead,
  hydraHeadStyle,
  hydraMyFateKey,
  hydraMyFireMultiplier,
  hydraNextFireMs,
  hydraRecentBreath,
  hydraRecentBurn,
  hydraRegrowActive,
  hydraStandbyLeftSeconds,
  hydraTarget,
  hydraTargets,
  hydraVeilPhase,
  isHydraPatternType,
  publicHydra,
} from './hydraCore';
import {
  HydraBreathBurst,
  HydraFateBorder,
  HydraHeadCountChip,
  HydraKeyframes,
  HydraNotice,
  HydraPatternCard,
  HydraTargetBox,
  HydraTelegraphGlow,
  HydraVeil,
} from './HydraVisuals';

export function HydraStudentLayer({
  raidId,
  state,
  serverOffsetMs,
  nowMs,
  frozen,
  cardPlacement,
  onRefresh,
}: {
  raidId: number;
  state: RaidBattleState;
  serverOffsetMs: number;
  nowMs: number;
  /** 격돌·주문 각인 중에는 브레스가 멈춘다 */
  frozen: boolean;
  /** 예전 HUD에서 패턴 카드를 둘 자리. HUD v3 이면 null (트래커가 대신 보여 준다) */
  cardPlacement: CSSProperties | null;
  onRefresh: () => void;
}) {
  const hydra = publicHydra(state.hydra);
  const serverNow = nowMs + serverOffsetMs;
  const pattern = state.combat?.active_pattern ?? null;
  const active = state.raid.status === 'ACTIVE';
  const participantId = state.me?.participant_id ?? null;

  // ── 내 칸 (바로 바뀐 것처럼 보이고, 서버에 저장) ──
  const serverLane = Number(hydra?.me?.lane ?? 2);
  const [localLane, setLocalLane] = useState<number | null>(null);
  const pendingRef = useRef(0);
  const myLane = localLane ?? serverLane;
  useEffect(() => {
    if (pendingRef.current === 0) setLocalLane(null);
  }, [serverLane]);

  const moveTo = useCallback((lane: number) => {
    if (!hydra?.breath?.enabled || !active || frozen) return;
    if (lane < 1 || lane > 3) return;
    setLocalLane(lane);
    pendingRef.current += 1;
    void raidStudentRpc.setHydraLane(supabase, raidId, lane).finally(() => {
      pendingRef.current = Math.max(0, pendingRef.current - 1);
    });
  }, [active, frozen, hydra?.breath?.enabled, raidId]);

  useEffect(() => {
    if (!hydra?.breath?.enabled || !active) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.repeat) return;
      const map: Record<string, number> = { Digit1: 1, Digit2: 2, Digit3: 3, Numpad1: 1, Numpad2: 2, Numpad3: 3 };
      const lane = map[event.code];
      if (lane) moveTo(lane);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, hydra?.breath?.enabled, moveTo]);

  // ── 브레스가 쏘아지는 순간 결과를 빨리 받아 오기 ──
  // HYDRA_REFRESH_FIX_20261229: serverOffsetMs 는 상태를 받을 때마다 조금씩 바뀐다. 의존성에 넣으면
  // 격돌·각인으로 브레스가 멈춘 동안 새로고침이 끝없이 되풀이되므로 ref 로만 읽는다.
  const nextFire = hydraNextFireMs(hydra);
  const serverOffsetRef = useRef(serverOffsetMs);
  serverOffsetRef.current = serverOffsetMs;
  useEffect(() => {
    if (!Number.isFinite(nextFire) || frozen) return;
    const wait = nextFire - (Date.now() + serverOffsetRef.current);
    if (wait < -2000 || wait > 60000) return;
    const t1 = window.setTimeout(onRefresh, Math.max(0, wait + 650));
    const t2 = window.setTimeout(onRefresh, Math.max(0, wait + 1700));
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [frozen, nextFire, onRefresh]);

  // 패턴 단계(목 베임 등)가 바뀌면 바로 다시 받아 온다
  const stage = String(pattern?.state?.stage ?? '');
  useEffect(() => { if (stage === 'BURN') onRefresh(); }, [stage, onRefresh]);

  const telegraph = active && !frozen ? hydraActiveTelegraph(hydra, serverNow) : null;
  const telegraphHead = telegraph ? hydraHead(hydra, telegraph.head) : null;
  const recent = active ? hydraRecentBreath(hydra, serverNow) : null;
  const iWasHit = Boolean(recent && participantId != null && (recent.hit_ids ?? []).includes(participantId));
  const afflictedMs = hydraAfflictedLeftMs(hydra, serverNow);
  const lockedMs = hydraFateLockedLeftMs(hydra, serverNow);
  const regrow = hydraRegrowActive(hydra, serverNow);
  const burn = hydraRecentBurn(hydra, serverNow);

  const veil = useMemo(() => hydraVeilPhase(pattern, serverNow), [pattern, serverNow]);
  const secondsLeft = pattern?.ends_at ? Math.max(0, (Date.parse(pattern.ends_at) - serverNow) / 1000) : 0;
  const standby = hydraStandbyLeftSeconds(pattern, serverNow);

  if (!active) return null;

  return (
    <>
      <HydraKeyframes />
      {veil.phase !== 'OFF' && veil.config && <HydraVeil phase={veil.phase} darkness={veil.config.darkness} />}

      {pattern?.pattern_type === 'HYDRA_CAUTERIZE' && (
        <CauterizeStudent pattern={pattern} participantId={participantId} serverNow={serverNow} secondsLeft={secondsLeft} standby={standby} cardPlacement={cardPlacement} />
      )}
      {pattern?.pattern_type === 'HYDRA_FATE' && (
        <FateStudent pattern={pattern} participantId={participantId} secondsLeft={secondsLeft} standby={standby} cardPlacement={cardPlacement} />
      )}

      {hydra && telegraphHead && telegraph && (
        <>
          <HydraTelegraphGlow head={telegraphHead} progress={1 - telegraph.leftMs / telegraph.totalMs} />
          <div className="pointer-events-none absolute left-1/2 top-[44%] z-[45] -translate-x-1/2 rounded-full border border-white/25 bg-black/60 px-4 py-1.5 text-sm font-black tracking-[0.08em] text-white/90 backdrop-blur">
            히드라가 숨을 들이마신다…
          </div>
        </>
      )}
      {hydra && recent && <HydraBreathBurst result={recent} hydra={hydra} />}
      {hydra && recent && (
        <HydraNotice
          keyId={`breath-${recent.seq}`}
          title={iWasHit ? `${hydraHeadStyle(recent.head).afflict}!` : '회피 성공!'}
          sub={iWasHit
            ? `${hydraHeadStyle(recent.head).breath}에 맞았다 · ${Number(recent.afflict_seconds ?? 6).toFixed(0)}초 동안 공격 불가`
            : `${hydraHeadStyle(recent.head).breath} · ${recent.present}명 중 ${recent.hit_count}명 피격`}
          color={iWasHit ? hydraHeadStyle(recent.head).color : '#6EE7B7'}
          top="34%"
        />
      )}

      {hydra && afflictedMs > 0 && (
        <>
          <div className="pointer-events-none absolute inset-0 z-[38]" style={{ boxShadow: `inset 0 0 120px rgba(${hydraHeadStyle(hydra.me?.afflict_kind).rgb},0.75)`, background: `rgba(${hydraHeadStyle(hydra.me?.afflict_kind).rgb},0.10)` }} />
          <div className="pointer-events-none absolute left-1/2 top-[56%] z-[46] -translate-x-1/2 rounded-card-lg border-2 bg-black/80 px-5 py-2 text-center backdrop-blur" style={{ borderColor: hydraHeadStyle(hydra.me?.afflict_kind).color }}>
            <div className="text-lg font-black text-white">{hydraHeadStyle(hydra.me?.afflict_kind).afflict} · {(afflictedMs / 1000).toFixed(1)}초</div>
            <div className="text-[11px] font-black text-white/75">공격할 수 없어요. 다음 브레스를 대비해 칸을 옮기세요!</div>
          </div>
        </>
      )}
      {lockedMs > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-[56%] z-[46] -translate-x-1/2 rounded-card-lg border-2 border-red-300 bg-red-950/85 px-5 py-2 text-center backdrop-blur">
          <div className="text-lg font-black text-white">표식을 어겼다! · {(lockedMs / 1000).toFixed(1)}초 봉인</div>
          <div className="text-[11px] font-black text-red-100">내 표식의 머리만 공격할 수 있어요.</div>
        </div>
      )}

      {hydra && regrow && (
        <HydraNotice keyId={`regrow-${hydra.last_regrow?.at}`} title="머리가 다시 자라났다!" sub={`🐉 머리 ×${hydra.head_count} · 보스 공격 +${Math.round((Number(hydra.attack_factor) - 1) * 100)}%`} color="#7CFF6B" top="22%" />
      )}
      {hydra && burn && !regrow && (
        <HydraNotice keyId={`burn-${burn.at}`} title="잘린 목을 지졌다! 🔥" sub={burn.removed ? '자라났던 머리 하나가 불타 사라졌다' : '히드라가 비틀거린다!'} color="#FDBA74" top="22%" />
      )}
      {hydra && <HydraHeadCountChip hydra={hydra} style={{ left: '50%', bottom: '15%', transform: 'translateX(-50%)' }} />}

      {hydra?.breath?.enabled && (
        <LaneBar hydra={hydra} myLane={myLane} onMove={moveTo} disabled={frozen} telegraphing={Boolean(telegraph)} />
      )}
    </>
  );
}

function LaneBar({ hydra, myLane, onMove, disabled, telegraphing }: { hydra: NonNullable<ReturnType<typeof publicHydra>>; myLane: number; onMove: (lane: number) => void; disabled: boolean; telegraphing: boolean }) {
  const counts = hydra.lanes ?? { '1': 0, '2': 0, '3': 0, present: 0 };
  const stop = (event: PointerEvent<HTMLButtonElement>) => event.stopPropagation();
  return (
    <div className="pointer-events-none absolute bottom-[1.4%] left-1/2 z-[44] w-[min(560px,48%)] -translate-x-1/2">
      <div className={cn('flex gap-1.5 rounded-card-lg border bg-black/55 p-1.5 backdrop-blur', telegraphing ? 'border-white/60 shadow-[0_0_24px_rgba(255,255,255,0.35)]' : 'border-white/15')}>
        {[1, 2, 3].map((lane) => {
          const mine = lane === myLane;
          const count = Number((counts as Record<string, number>)[String(lane)] ?? 0);
          return (
            <button
              key={lane}
              type="button"
              disabled={disabled}
              onPointerDown={stop}
              onClick={() => onMove(lane)}
              className={cn(
                'pointer-events-auto flex flex-1 items-center justify-between rounded-card-md border px-2.5 py-1.5 text-left transition',
                mine ? 'border-yellow-200 bg-yellow-300/25 shadow-[0_0_16px_rgba(250,204,21,0.45)]' : 'border-white/15 bg-white/5 hover:bg-white/10',
              )}
            >
              <span className="flex items-center gap-1.5">
                <span className={cn('flex h-5 w-5 items-center justify-center rounded border text-[11px] font-black', mine ? 'border-yellow-100 bg-yellow-200 text-black' : 'border-white/40 text-white/80')}>{lane}</span>
                <span className={cn('text-[11px] font-black', mine ? 'text-yellow-50' : 'text-white/70')}>{HYDRA_LANE_LABEL[lane]}{mine ? ' · 나' : ''}</span>
              </span>
              <span className="font-mono text-[11px] font-black text-white/80">{count}명</span>
            </button>
          );
        })}
      </div>
      <div className="mt-0.5 text-center text-[10px] font-black text-white/55">키보드 1 · 2 · 3 으로 칸을 옮겨 브레스를 피하세요</div>
    </div>
  );
}

type PatternProp = NonNullable<RaidBattleState['combat']['active_pattern']>;

function CauterizeStudent({ pattern, participantId, serverNow, secondsLeft, standby, cardPlacement }: { pattern: PatternProp; participantId: number | null; serverNow: number; secondsLeft: number; standby: number; cardPlacement: CSSProperties | null }) {
  const st = pattern.state ?? {};
  const head = hydraTarget(st.head);
  const stump = hydraTarget(st.stump);
  const color = hydraHeadStyle(String(st.head_key ?? '')).color;
  const burning = String(st.stage ?? 'CUT') === 'BURN';
  const fire = hydraMyFireMultiplier(pattern, participantId);
  const burnLeft = st.burn_until ? Math.max(0, (Date.parse(String(st.burn_until)) - serverNow) / 1000) : secondsLeft;
  return (
    <>
      {!burning && head && (
        <HydraTargetBox target={head} color={color} title={`✂ ${head.label} 머리를 베어라`} sub={standby > 0 ? `${standby.toFixed(1)}초 뒤 시작` : undefined} large />
      )}
      {burning && stump && (
        <HydraTargetBox
          target={stump}
          color="#FB923C"
          title="🔥 잘린 목을 지져라!"
          sub={`${burnLeft.toFixed(1)}초 · 늦으면 머리 둘이 자란다`}
          badge={fire > 1 ? <span className="rounded-full border border-orange-200 bg-orange-600 px-2 py-0.5 text-[11px] font-black text-white shadow-[0_0_14px_rgba(251,146,60,0.8)]">내 불꽃 ×{fire.toFixed(2)}</span> : undefined}
          large
        />
      )}
      {cardPlacement && (
        <HydraPatternCard
          eyebrow={burning ? 'CAUTERIZE · 지지기' : 'CAUTERIZE · 베기'}
          title={pattern.name}
          description={burning
            ? `잘린 목을 ${burnLeft.toFixed(1)}초 안에 지져야 해요. 불 속성 편린이 많은 모험가일수록 강하게 지져요${fire > 1 ? ` (나 ×${fire.toFixed(2)})` : ''}.`
            : standby > 0 ? '곧 베어야 할 머리가 드러나요. 지금 공격은 무효!' : '표시된 머리를 모두 함께 베어 내세요!'}
          seconds={burning ? burnLeft : secondsLeft}
          color={burning ? '#FB923C' : color}
          placement={cardPlacement}
        />
      )}
    </>
  );
}

function FateStudent({ pattern, participantId, secondsLeft, standby, cardPlacement }: { pattern: PatternProp; participantId: number | null; secondsLeft: number; standby: number; cardPlacement: CSSProperties | null }) {
  const heads = hydraTargets(pattern.state?.heads);
  const myKey = hydraMyFateKey(pattern, participantId);
  const mine = heads.find((head) => head.key === myKey) ?? null;
  const myStyle = hydraHeadStyle(myKey);
  const myDone = Boolean(mine && mine.current_hp <= 0);
  return (
    <>
      {myKey && <HydraFateBorder color={myStyle.color} />}
      {heads.map((head) => {
        const isMine = head.key === myKey || head.open || myKey == null;
        const style = hydraHeadStyle(head.key);
        return (
          <HydraTargetBox
            key={head.key}
            target={head}
            color={style.color}
            title={isMine ? `★ ${head.label} (내 표식)` : `✕ ${head.label}`}
            sub={isMine ? (standby > 0 ? `${standby.toFixed(1)}초 뒤 시작` : '여기만 공격!') : '치면 3초 봉인'}
            dim={!isMine}
            showHp={isMine}
            large={isMine}
          />
        );
      })}
      <div className="pointer-events-none absolute left-1/2 top-[62%] z-[45] -translate-x-1/2 rounded-card-lg border-2 bg-black/80 px-5 py-2 text-center backdrop-blur" style={{ borderColor: myStyle.color, boxShadow: `0 0 30px ${myStyle.color}88` }}>
        <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: myStyle.color }}>운명의 표식</div>
        <div className="text-base font-black text-white">
          {myKey ? (myDone ? `${myStyle.name} 처치! 다른 머리를 응원하며 몸통을 공격하세요` : `나의 머리: ${myStyle.name}`) : '모든 머리를 공격할 수 있어요'}
        </div>
      </div>
      {cardPlacement && (
        <HydraPatternCard
          eyebrow="FATE MARK"
          title={pattern.name}
          description={standby > 0 ? '내 표식을 확인하세요. 곧 시작해요!' : '세 머리를 모두 쓰러뜨려야 해요. 내 표식의 머리만 때리고, 다른 머리는 동료를 믿고 맡기세요.'}
          seconds={secondsLeft}
          color={myStyle.color}
          placement={cardPlacement}
        />
      )}
    </>
  );
}

export { isHydraPatternType };
