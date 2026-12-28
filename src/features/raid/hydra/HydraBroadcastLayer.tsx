// RAID_HYDRA_V1_20261224 — 트리니티 히드라 중계 화면
import type { TeacherRaidBroadcastState } from '@/lib/rpc/raid_admin_rpc';

import {
  HYDRA_LANE_LABEL,
  hydraActiveTelegraph,
  hydraHead,
  hydraHeadStyle,
  hydraRecentBreath,
  hydraRecentBurn,
  hydraRegrowActive,
  hydraStandbyLeftSeconds,
  hydraTarget,
  hydraTargets,
  hydraVeilPhase,
  publicHydra,
} from './hydraCore';
import {
  HydraBreathBurst,
  HydraHeadCountChip,
  HydraKeyframes,
  HydraNotice,
  HydraPatternCard,
  HydraTargetBox,
  HydraTelegraphGlow,
  HydraVeil,
} from './HydraVisuals';

export function HydraBroadcastLayer({ state, serverNow }: { state: TeacherRaidBroadcastState; serverNow: number }) {
  const hydra = publicHydra(state.hydra);
  const pattern = state.combat?.active_pattern ?? null;
  if (state.raid.status !== 'ACTIVE') return null;
  const frozen = Boolean(state.clash?.session?.frozen || state.inscription?.frozen);
  const telegraph = !frozen ? hydraActiveTelegraph(hydra, serverNow) : null;
  const telegraphHead = telegraph ? hydraHead(hydra, telegraph.head) : null;
  const recent = hydraRecentBreath(hydra, serverNow, 3200);
  const regrow = hydraRegrowActive(hydra, serverNow);
  const burn = hydraRecentBurn(hydra, serverNow);
  const veil = hydraVeilPhase(pattern, serverNow);
  const secondsLeft = pattern?.ends_at ? Math.max(0, (Date.parse(pattern.ends_at) - serverNow) / 1000) : 0;
  const standby = hydraStandbyLeftSeconds(pattern, serverNow);

  return (
    <>
      <HydraKeyframes />
      {veil.phase !== 'OFF' && veil.config && <HydraVeil phase={veil.phase} darkness={Math.min(0.9, veil.config.darkness)} />}

      {pattern?.pattern_type === 'HYDRA_CAUTERIZE' && (() => {
        const st = pattern.state ?? {};
        const head = hydraTarget(st.head);
        const stump = hydraTarget(st.stump);
        const color = hydraHeadStyle(String(st.head_key ?? '')).color;
        const burning = String(st.stage ?? 'CUT') === 'BURN';
        const burnLeft = st.burn_until ? Math.max(0, (Date.parse(String(st.burn_until)) - serverNow) / 1000) : secondsLeft;
        return (
          <>
            {!burning && head && <HydraTargetBox target={head} color={color} title={`✂ ${head.label} 머리를 베어라`} sub={standby > 0 ? `${standby.toFixed(1)}초 뒤 시작` : undefined} large />}
            {burning && stump && <HydraTargetBox target={stump} color="#FB923C" title="🔥 잘린 목을 지져라!" sub={`${burnLeft.toFixed(1)}초`} large />}
            <HydraPatternCard
              eyebrow={burning ? 'CAUTERIZE · 지지기' : 'CAUTERIZE · 베기'}
              title={`${pattern.name}`}
              description={burning ? '지금! 잘린 목을 지져라 — 불 속성 편린이 많을수록 강하게 지진다. 늦으면 머리 둘이 자란다!' : '표시된 머리를 다 함께 베어 내라!'}
              seconds={burning ? burnLeft : secondsLeft}
              color={burning ? '#FB923C' : color}
              placement={{ left: '50%', top: '58%', transform: 'translateX(-50%)', width: 'min(620px,52vw)' }}
            />
          </>
        );
      })()}

      {pattern?.pattern_type === 'HYDRA_FATE' && (() => {
        const heads = hydraTargets(pattern.state?.heads);
        return (
          <>
            {heads.map((head) => {
              const style = hydraHeadStyle(head.key);
              return <HydraTargetBox key={head.key} target={head} color={style.color} title={head.label} sub={`표식 ${head.members ?? 0}명`} large />;
            })}
            <HydraPatternCard
              eyebrow="FATE MARK"
              title={pattern.name}
              description={standby > 0 ? '각자 화면에서 자기 표식을 확인하라!' : '자기 표식의 머리만 공격! 다른 머리를 치면 3초 봉인 — 세 머리를 모두 쓰러뜨려라'}
              seconds={secondsLeft}
              color="#FDE68A"
              placement={{ left: '50%', top: '58%', transform: 'translateX(-50%)', width: 'min(620px,52vw)' }}
            />
          </>
        );
      })()}

      {telegraphHead && telegraph && <HydraTelegraphGlow head={telegraphHead} progress={1 - telegraph.leftMs / telegraph.totalMs} big />}
      {hydra && recent && <HydraBreathBurst result={recent} hydra={hydra} />}
      {hydra && recent && (
        <HydraNotice
          keyId={`b-breath-${recent.seq}`}
          title={hydraHeadStyle(recent.head).breath}
          sub={recent.hit_count > 0 ? `${recent.present}명 중 ${recent.hit_count}명 ${hydraHeadStyle(recent.head).afflict}` : `${recent.present}명 전원 회피!`}
          color={recent.hit_count > 0 ? hydraHeadStyle(recent.head).color : '#6EE7B7'}
          top="40%"
        />
      )}
      {hydra && regrow && (
        <HydraNotice keyId={`b-regrow-${hydra.last_regrow?.at}`} title="머리가 다시 자라났다!" sub={`🐉 머리 ×${hydra.head_count} · 보스 공격 +${Math.round((Number(hydra.attack_factor) - 1) * 100)}%`} color="#7CFF6B" top="18%" />
      )}
      {hydra && burn && !regrow && (
        <HydraNotice keyId={`b-burn-${burn.at}`} title="잘린 목을 지졌다! 🔥" sub={burn.removed ? '자라났던 머리 하나가 불타 사라졌다' : '히드라가 비틀거린다!'} color="#FDBA74" top="18%" />
      )}
      {hydra && <HydraHeadCountChip hydra={hydra} style={{ right: '1.75rem', top: '200px' }} />}

      {hydra?.breath?.enabled && (
        <div className="pointer-events-none absolute bottom-[132px] left-1/2 z-[31] flex w-[min(760px,50%)] -translate-x-1/2 gap-2">
          {[1, 2, 3].map((lane) => {
            const count = Number((hydra.lanes as Record<string, number> | undefined)?.[String(lane)] ?? 0);
            return (
              <div key={lane} className="flex flex-1 items-center justify-between rounded-card-md border-2 border-white/20 bg-black/60 px-3 py-1.5 backdrop-blur">
                <span className="text-sm font-black text-white/85">{lane} · {HYDRA_LANE_LABEL[lane]}</span>
                <span className="font-mono text-lg font-black text-white">{count}명</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
