// RAID_SPECIAL_BOSS_V1_20261208
// 교사용 「스페셜 보스 규칙」 카드 (전투 규칙·보상 탭).
// 엘리제아처럼 단 한 번 등장하는 보스: 고정 제한 시간 · HP 단계(1·2·3) · 단계별 가호(받는 피해 감소) · HP 하한 · 실패 후 전리품.
// 레이드 metadata.special_boss_v1 에 저장하고, 서버가 같은 값을 읽어 전투에 적용한다.
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { raidAdminRpc, type RaidStatus, type TeacherRaidSpecialPatternSetResult } from '@/lib/rpc/raid_admin_rpc';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import {
  ELYSIA_SPECIAL_BOSS_PRESET,
  mergeRaidSpecialBossMetadata,
  normalizeRaidSpecialBoss,
  readRaidSpecialBoss,
  raidSpecialWardLabel,
  type RaidSpecialBossConfig,
} from '@/features/raid/special/specialBoss';

const STAGES = [1, 2, 3] as const;

interface FormState {
  enabled: boolean;
  minutes: string;
  floorPercent: string;
  wards: Record<string, string>;
  /** 2·3단계가 시작되는 보스 HP(%) */
  stageHp: Record<string, string>;
  lootOnFailure: boolean;
  endingTitle: string;
  wardName: string;
  // RAID_SPECIAL_BOSS_V2_20261210
  introSeconds: string;
  watchSeconds: string;
  stageVideos: Record<string, string>;
}

function toForm(config: RaidSpecialBossConfig): FormState {
  const wards: Record<string, string> = {};
  const stageHp: Record<string, string> = {};
  const stageVideos: Record<string, string> = {};
  for (const stage of STAGES) {
    if (stage > 1) stageVideos[String(stage)] = config.stage_idle_videos[String(stage)] ?? '';
    wards[String(stage)] = String(Math.round((config.phase_wards[String(stage)] ?? 0) * 100));
    if (stage > 1) {
      const ratio = config.phase_hp_ratios[String(stage)];
      stageHp[String(stage)] = ratio == null ? '' : String(Math.round(ratio * 1000) / 10);
    }
  }
  return {
    enabled: config.enabled,
    minutes: String(Math.round((config.time_limit_seconds / 60) * 10) / 10),
    floorPercent: String(Math.round(config.hp_floor_ratio * 1000) / 10),
    wards,
    stageHp,
    lootOnFailure: config.loot_on_failure,
    endingTitle: config.ending_title,
    wardName: config.ward_name,
    introSeconds: String(config.intro_hold_seconds),
    watchSeconds: String(config.stage_watch_seconds),
    stageVideos,
  };
}

function fromForm(form: FormState): RaidSpecialBossConfig {
  const phase_wards: Record<string, number> = {};
  for (const [phase, text] of Object.entries(form.wards)) {
    const percent = Number(text);
    if (Number.isFinite(percent) && percent > 0) phase_wards[phase] = percent / 100;
  }
  const phase_hp_ratios: Record<string, number> = {};
  for (const [stage, text] of Object.entries(form.stageHp)) {
    if (text.trim() === '') continue;
    const percent = Number(text);
    if (Number.isFinite(percent) && percent > 0) phase_hp_ratios[stage] = percent / 100;
  }
  return normalizeRaidSpecialBoss({
    enabled: form.enabled,
    time_limit_seconds: Math.round(Number(form.minutes) * 60),
    hp_floor_ratio: Number(form.floorPercent) / 100,
    phase_wards,
    phase_hp_ratios,
    loot_on_failure: form.lootOnFailure,
    ending_title: form.endingTitle,
    ward_name: form.wardName,
    intro_hold_seconds: Number(form.introSeconds) || 0,
    stage_watch_seconds: Number(form.watchSeconds) || 0,
    stage_idle_videos: Object.fromEntries(
      Object.entries(form.stageVideos).map(([stage, url]) => [stage, url.trim()]).filter(([, url]) => url !== ''),
    ),
  });
}

function inputClass() {
  return 'w-full min-w-0 rounded-md border border-line bg-bg-deep px-2.5 py-1.5 text-xs font-bold text-white outline-none transition focus:border-rose-300/70 disabled:cursor-not-allowed disabled:opacity-60';
}

function smallButton(tone: 'rose' | 'gold' | 'plain' = 'plain') {
  return cn(
    'whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-black transition disabled:cursor-not-allowed disabled:opacity-50',
    tone === 'rose' && 'border-rose-300/55 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20',
    tone === 'gold' && 'border-gold/60 bg-gold/15 text-yellow-100 hover:bg-gold/25',
    tone === 'plain' && 'border-line bg-bg-deep text-white hover:border-rose-300/50',
  );
}

export default function RaidSpecialRulesCard({
  raidId,
  raidStatus,
  raidMetadata,
  raidMaxHp,
  onSaved,
}: {
  raidId: number;
  raidStatus: RaidStatus;
  raidMetadata: Record<string, unknown>;
  raidMaxHp: number;
  onSaved: () => void;
}) {
  const editable = raidStatus === 'DRAFT' || raidStatus === 'LOBBY_OPEN';
  const saved = useMemo(() => readRaidSpecialBoss(raidMetadata), [raidMetadata]);
  const [form, setForm] = useState<FormState>(() => toForm(saved));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // RAID_SPECIAL_PATTERNS_20261211: 엘리제아 전용 패턴 세트 넣기
  const queryClient = useQueryClient();
  const [patternBusy, setPatternBusy] = useState(false);
  const [patternResult, setPatternResult] = useState<TeacherRaidSpecialPatternSetResult | null>(null);
  const [patternError, setPatternError] = useState<string | null>(null);

  const applyPatternSet = async () => {
    if (!editable || patternBusy || dirty) return;
    if (!window.confirm('엘리제아 전용 패턴 세트를 넣을까요?\n지금 켜져 있는 다른 패턴은 지우지 않고 「미사용」으로 바꿉니다.')) return;
    setPatternBusy(true);
    setPatternError(null);
    const result = await raidAdminRpc.applySpecialPatternSet(supabase, raidId);
    setPatternBusy(false);
    if (result.success === false) {
      setPatternError(`넣기 실패: ${result.error}`);
      return;
    }
    setPatternResult(result.data);
    await queryClient.invalidateQueries({ queryKey: ['teacher-raid-v15-combat', raidId] });
  };

  // 저장된 값이 바뀌면 (다른 레이드·저장 후 다시 불러오기) 맞춘다. 편집 중이면 덮어쓰지 않는다.
  useEffect(() => {
    if (dirty) return;
    setForm(toForm(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const patch = (next: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...next }));
    setDirty(true);
    setMessage(null);
  };

  const preview = fromForm(form);
  const floorHp = Math.max(1, Math.ceil(Math.max(0, raidMaxHp) * preview.hp_floor_ratio));

  const save = async () => {
    if (!editable || saving) return;
    setSaving(true);
    setMessage(null);
    const config = fromForm(form);
    const result = await raidAdminRpc.updateMetadata(supabase, raidId, mergeRaidSpecialBossMetadata(raidMetadata, config));
    setSaving(false);
    if (result.success === false) {
      setMessage({ tone: 'error', text: `저장 실패: ${result.error}` });
      return;
    }
    setDirty(false);
    setForm(toForm(config));
    setMessage({ tone: 'ok', text: config.enabled ? '저장했습니다. 이 레이드는 스페셜 보스 규칙으로 싸웁니다.' : '저장했습니다. (스페셜 보스 규칙 꺼짐)' });
    onSaved();
  };

  const fillElysia = () => {
    patch(toForm(ELYSIA_SPECIAL_BOSS_PRESET));
  };

  const revert = () => {
    setForm(toForm(saved));
    setDirty(false);
    setMessage(null);
  };

  return (
    <section className={cn('space-y-4 rounded-card-lg border p-5', form.enabled ? 'border-rose-300/45 bg-rose-950/20' : 'border-line bg-bg-card')}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-rose-100">🌹 스페셜 보스 규칙</h2>
          <p className="mt-1 max-w-3xl text-xs font-bold leading-5 text-cyan-100">
            단 한 번 등장하는 보스(엘리제아)용 규칙입니다. 켜면 정한 시간 동안만 싸우고, 시간이 다 되거나 공명방벽이 무너지면
            토벌 실패로 끝납니다. 보스 HP는 하한 아래로 내려가지 않아 토벌 성공은 없습니다.
          </p>
          <p className="mt-1 max-w-3xl text-[11px] font-bold leading-5 text-amber-100">
            선생님 일시정지 · 격돌 · 주문 각인 동안에는 시간이 멈춥니다. 실패 엔딩 영상은 「🎞 시네마틱」 탭의
            「전투 종료 · 토벌 실패」 연출로 등록해 주세요. 전투가 시작되면 바꿀 수 없습니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <span className="text-[11px] font-black text-amber-200">● 저장 안 된 변경</span> : null}
          <button type="button" className={smallButton('rose')} disabled={!editable} onClick={fillElysia}>
            엘리제아 값 채우기
          </button>
          <button type="button" className={smallButton('plain')} disabled={!dirty || saving} onClick={revert}>되돌리기</button>
          <button type="button" className={smallButton('gold')} disabled={!editable || !dirty || saving} onClick={() => void save()}>
            {saving ? '저장 중…' : '저장'}
          </button>
        </div>
      </header>

      {!editable ? (
        <div className="rounded-md border border-amber-300/40 bg-amber-500/10 px-3 py-2 text-[11px] font-black text-amber-100">
          전투를 시작한 뒤에는 규칙을 바꿀 수 없습니다. (초안 · 로비 상태에서만 수정)
        </div>
      ) : null}

      <label className="flex items-center gap-2 text-sm font-black text-rose-50">
        <input type="checkbox" checked={form.enabled} disabled={!editable} onChange={(e) => patch({ enabled: e.target.checked })} />
        이 레이드를 스페셜 보스 규칙으로 진행
      </label>

      <div className={cn('grid gap-3 md:grid-cols-2 xl:grid-cols-4', !form.enabled && 'opacity-60')}>
        <label className="space-y-1">
          <span className="text-[11px] font-black text-yellow-100">⏱ 전투 시간 (분)</span>
          <input
            className={inputClass()}
            type="number"
            min={1}
            max={60}
            step={0.5}
            value={form.minutes}
            disabled={!editable}
            onChange={(e) => patch({ minutes: e.target.value })}
          />
          <span className="block text-[10px] font-bold text-cyan-100">저장값: {Math.round(preview.time_limit_seconds / 6) / 10}분 (1~60분)</span>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-black text-yellow-100">🩸 보스 HP 하한 (%)</span>
          <input
            className={inputClass()}
            type="number"
            min={0}
            max={50}
            step={0.5}
            value={form.floorPercent}
            disabled={!editable}
            onChange={(e) => patch({ floorPercent: e.target.value })}
          />
          <span className="block text-[10px] font-bold text-cyan-100">HP {floorHp.toLocaleString('ko-KR')} 아래로 내려가지 않음</span>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-black text-yellow-100">실패 엔딩 이름</span>
          <input className={inputClass()} value={form.endingTitle} maxLength={20} disabled={!editable} onChange={(e) => patch({ endingTitle: e.target.value })} />
          <span className="block text-[10px] font-bold text-cyan-100">화면 표시: 「{preview.ending_title}까지 10:00」</span>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-black text-yellow-100">가호 이름</span>
          <input className={inputClass()} value={form.wardName} maxLength={20} disabled={!editable} onChange={(e) => patch({ wardName: e.target.value })} />
        </label>
      </div>

      <div className={cn('rounded-card-md border border-line bg-bg-deep/40 p-3', !form.enabled && 'opacity-60')}>
        <div className="text-[11px] font-black text-yellow-100">
          🛡 단계와 가호 — 보스 HP가 정한 비율 이하가 되면 다음 단계로 넘어가고, 그 단계 동안 보스가 받는 모든 피해(일반 공격·주문 각인)를 줄입니다.
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {STAGES.map((stage) => {
            const label = raidSpecialWardLabel(preview, stage);
            const from = stage === 1 ? 100 : Number(form.stageHp[String(stage)] || NaN);
            return (
              <div key={stage} className="space-y-1.5 rounded-md border border-line bg-bg-deep px-2.5 py-2">
                <div className="text-[11px] font-black text-white">
                  {stage}단계 {stage === 1 ? '· 시작부터' : Number.isFinite(from) ? `· HP ${from}% 이하부터` : '· (쓰지 않음)'}
                </div>
                {stage > 1 ? (
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black text-cyan-100">시작 HP (%) — 비우면 이 단계 없음</span>
                    <input
                      className={inputClass()}
                      type="number"
                      min={1}
                      max={99}
                      step={1}
                      value={form.stageHp[String(stage)] ?? ''}
                      disabled={!editable}
                      onChange={(e) => patch({ stageHp: { ...form.stageHp, [String(stage)]: e.target.value } })}
                    />
                  </label>
                ) : null}
                <label className="block space-y-1">
                  <span className="text-[10px] font-black text-cyan-100">받는 피해 감소 (%) · 최대 95</span>
                  <input
                    className={inputClass()}
                    type="number"
                    min={0}
                    max={95}
                    step={5}
                    value={form.wards[String(stage)] ?? '0'}
                    disabled={!editable}
                    onChange={(e) => patch({ wards: { ...form.wards, [String(stage)]: e.target.value } })}
                  />
                </label>
                <span className="block text-[10px] font-bold text-rose-100">{label ? `🌹 ${label}` : '가호 없음'}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 text-[10px] font-bold text-amber-100">
          시작 HP를 모두 비우면 레이드의 실제 페이즈 번호를 단계로 씁니다. 단계가 바뀌면 「🎞 시네마틱」의 「페이즈 진입」 연출(2·3페이즈)이 중계 화면에 나옵니다.
        </div>
      </div>

      {/* RAID_SPECIAL_BOSS_V2_20261210: 등장 연출 · 단계 전환 안내 · 단계별 대기 영상 */}
      <div className={cn('rounded-card-md border border-line bg-bg-deep/40 p-3', !form.enabled && 'opacity-60')}>
        <div className="text-[11px] font-black text-yellow-100">🎬 중계 화면 연출과 맞추기</div>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-[10px] font-black text-cyan-100">등장 연출 시간(초) — 이 동안 공격이 막히고 학생 화면에 「중계 화면을 바라봐 주세요」가 떠요. 제한 시간은 그 뒤부터 흘러요. (0~60)</span>
            <input className={inputClass()} type="number" min={0} max={60} step={1} value={form.introSeconds} disabled={!editable} onChange={(e) => patch({ introSeconds: e.target.value })} />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] font-black text-cyan-100">단계 전환 안내 시간(초) — 2·3단계에 들어설 때 학생 화면을 덮는 시간 (0~30, 0이면 안 띄움)</span>
            <input className={inputClass()} type="number" min={0} max={30} step={1} value={form.watchSeconds} disabled={!editable} onChange={(e) => patch({ watchSeconds: e.target.value })} />
          </label>
          {STAGES.filter((stage) => stage > 1).map((stage) => (
            <label key={stage} className="space-y-1">
              <span className="text-[10px] font-black text-cyan-100">{stage}단계 대기 영상 주소 — 비우면 기본 대기 영상</span>
              <input
                className={inputClass()}
                value={form.stageVideos[String(stage)] ?? ''}
                placeholder="https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/Elisea/V02.mp4"
                disabled={!editable}
                onChange={(e) => patch({ stageVideos: { ...form.stageVideos, [String(stage)]: e.target.value } })}
              />
            </label>
          ))}
        </div>
      </div>

      {/* RAID_SPECIAL_PATTERNS_20261211: 전용 패턴 세트 (달빛 왈츠 · 가시 장막 · 유혹의 거래 · 환상의 장미 · 장미의 만찬) */}
      <div className={cn('rounded-card-md border border-rose-300/30 bg-bg-deep/40 p-3', !form.enabled && 'opacity-60')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-black text-yellow-100">🌹 엘리제아 전용 패턴</div>
          <button
            type="button"
            className={smallButton('rose')}
            disabled={!editable || patternBusy || dirty || !saved.enabled}
            onClick={() => void applyPatternSet()}
          >
            {patternBusy ? '넣는 중…' : '엘리제아 패턴 세트 넣기'}
          </button>
        </div>
        <p className="mt-1 text-[10px] font-bold leading-5 text-cyan-100">
          7분 동안 약 20초마다 패턴이 이어지도록 엘리제아 전용 패턴과 일반 패턴 10종(가슴의 장미 · 가시 결계 · 장미의 갈증 · 두 송이 장미 · 거울 장미 · 장미 봉인진 · 세 개의 가시핵 · 장미 갑주 · 피어나는 장미 · 가시 소용돌이)을 함께 넣습니다.
          전용 패턴 시각(7분 기준): 달빛 왈츠 1:05 · 가시 장막 2:29 · 유혹의 거래 3:46 · 환상의 장미 4:56 → 장미의 만찬 · 필살기 남은 13초 · 체력 40%에 광폭화 음악. 패턴 사이 8초는 격돌·주문 각인이 들어갈 자리입니다.
          필살기가 끝나면 전투가 실패로 끝나고 실패 엔딩이 나옵니다. 짧게 시험할 때는 전투 시간을 4분 이상으로 두세요. 지금 켜진 다른 패턴은 지우지 않고 「미사용」으로 바꾸며, 다시 누르면 같은 세트를 고쳐 씁니다.
        </p>
        <p className="mt-1 text-[10px] font-bold leading-5 text-amber-100">
          {dirty ? '규칙을 먼저 저장해 주세요.' : !saved.enabled ? '스페셜 보스 규칙을 켜고 저장한 뒤 넣을 수 있어요.' : '시네마틱의 「패턴 시작」에서 패턴 종류를 WALTZ · TEMPT · DECOY · FEAST로 고르면 음성을 붙일 수 있어요.'}
        </p>
        {patternResult ? (
          <div className="mt-2 space-y-1 rounded-md border border-emerald-300/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-black text-emerald-100">
            <div>넣었습니다 · {patternResult.installed}개 (미사용으로 바꾼 패턴 {patternResult.disabled}개)</div>
            {patternResult.patterns.map((item) => (
              <div key={item.seq} className="text-white">
                #{item.seq} {item.name} · {item.remaining_seconds != null ? `남은 시간 ${item.remaining_seconds}초` : item.trigger === 'HP_RATIO' ? '3페이즈 진입(체력 40%)' : item.at_seconds == null ? '환상의 장미 직후' : `${Math.floor(item.at_seconds / 60)}:${String(Math.round(item.at_seconds % 60)).padStart(2, '0')}`} · {item.duration_seconds}초
              </div>
            ))}
          </div>
        ) : null}
        {patternError ? <div className="mt-2 rounded-md border border-red-300/40 bg-red-500/10 px-3 py-2 text-[11px] font-black text-red-100">{patternError}</div> : null}
      </div>

      <label className={cn('flex items-center gap-2 text-xs font-black text-rose-50', !form.enabled && 'opacity-60')}>
        <input type="checkbox" checked={form.lootOnFailure} disabled={!editable} onChange={(e) => patch({ lootOnFailure: e.target.checked })} />
        실패해도 전리품 획득식을 연다 (실패 엔딩 뒤 「🎁 전리품」 설정대로 진행)
      </label>

      {message ? (
        <div className={cn('rounded-md border px-3 py-2 text-[11px] font-black', message.tone === 'ok' ? 'border-emerald-300/40 bg-emerald-500/10 text-emerald-100' : 'border-red-300/40 bg-red-500/10 text-red-100')}>
          {message.text}
        </div>
      ) : null}
    </section>
  );
}
