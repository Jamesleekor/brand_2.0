// RAID_V15_E5_CONFIGURATION_PANEL
// RAID_V15_CONFIGURATION_UX_CLEANUP_20260916
// RAID_BETA1_AUDIO_LABEL_FIX_20260918
// RAID_V15_DETAIL_EDITOR_AUDIO_DEFAULT_20260918
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { LoadingSpinner } from '@/components/shared/components';
import { supabase } from '@/lib/supabase/client';
import {
  raidV15AdminRpc,
  type RaidV15AudioProfile,
  type RaidV15AudioUrlProfile,
  type RaidV15DefaultAudioProfile,
  type RaidV15CombatConfig,
  type RaidV15Pattern,
  type RaidV15PatternType,
  type RaidV15TriggerKind,
} from '@/lib/rpc/raid_v15_admin_rpc';
import type { RaidStatus } from '@/lib/rpc/raid_admin_rpc';
import { cn } from '@/lib/utils/cn';
import RaidPatternGenerator from './RaidPatternGenerator';
import RaidLootConfigPanel from './RaidLootConfigPanel';
import RaidClashConfigTab from './RaidClashConfigTab'; // RAID_CLASH_V1_20261028
import RaidInscriptionConfigTab from './RaidInscriptionConfigTab'; // RAID_INSCRIPTION_V1_20261118

type TabKey = 'COMBAT' | 'PATTERNS' | 'AUDIO' | 'LOOT' | 'CLASH' | 'INSCRIPTION'; // RAID_INSCRIPTION_V1_20261118: INSCRIPTION 추가
// RAID_ADMIN_LAYOUT_TABS_20261023: 레이드 통제실 페이지 탭이 이 패널의 탭을 직접 고를 때 사용
export type RaidConfigTabKey = TabKey;

type PatternTypeOption = {
  value: RaidV15PatternType;
  label: string;
  name: string;
  common?: boolean;
};

const DEFAULT_COMBAT: RaidV15CombatConfig = {
  enabled: true,
  barrier_base_per_adventurer: 4000,
  barrier_resonance_factor: 0.1,
  presence_window_seconds: 20,
  default_groggy_seconds: 7,
  default_groggy_multiplier: 1.4,
  enrage_boss_damage_multiplier: 1.25,
  enrage_player_damage_multiplier: 1,
  boss_attack_interval_seconds: 10,
  boss_attack_telegraph_seconds: 3,
  boss_attack_fixed_damage: 0,
  boss_attack_barrier_ratio: 0.04,
  boss_attack_name: '차원 충격',
};

const RAID_AUDIO_BASE_URL = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/Raid/sounds/';

function raidAudioInputValue(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith(RAID_AUDIO_BASE_URL)
    ? trimmed.slice(RAID_AUDIO_BASE_URL.length)
    : trimmed;
}

function resolveRaidAudioUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${RAID_AUDIO_BASE_URL}${trimmed.replace(/^\/+/, '')}`;
}

const EMPTY_AUDIO: Omit<RaidV15AudioProfile, 'raid_id' | 'configured'> = {
  lobby_bgm_url: null,
  battle_bgm_url: null,
  enrage_bgm_url: null,
  raid_start_sfx_url: null,
  raid_success_bgm_url: null,
  raid_failure_bgm_url: null,
  normal_hit_sfx_url: null,
  crit_hit_sfx_url: null,
  powerful_hit_sfx_url: null,
  devastating_hit_sfx_url: null,
  break_start_sfx_url: null,
  break_success_sfx_url: null,
  break_fail_sfx_url: null,
  barrier_hit_sfx_url: null,
  barrier_critical_sfx_url: null,
  clash_perfect_sfx_url: null,
  clash_good_sfx_url: null,
  clash_bad_sfx_url: null,
  clash_great_sfx_url: null,
  clash_success_sfx_url: null,
  clash_fail_sfx_url: null,
  master_volume: 0.85,
  bgm_volume: 0.55,
  sfx_volume: 0.8,
};

const PATTERN_TYPES: PatternTypeOption[] = [
  { value: 'WEAK_POINT', label: '🎯 약점 노출(WEAK_POINT)', name: '약점 노출', common: true },
  { value: 'BREAK', label: '💥 무력화(BREAK)', name: '무력화', common: true },
  { value: 'ENRAGE', label: '🔥 광폭화(ENRAGE)', name: '광폭화', common: true },
  { value: 'ABSORB', label: '🌀 흡수(ABSORB)', name: '흡수' },
  { value: 'REFLECT', label: '↩️ 반사(REFLECT)', name: '반사' },
  { value: 'ULTIMATE', label: '☄️ 필살기 차단(ULTIMATE)', name: '필살기 차단' },
  { value: 'DOT', label: '☠️ 지속 피해(DOT)', name: '지속 피해' },
  { value: 'SHIELD', label: '🛡️ 보호막(SHIELD)', name: '보호막' },
  { value: 'MULTI_CORE', label: '🔷 다중 핵(MULTI_CORE)', name: '다중 핵' },
  { value: 'SPLIT_TARGET', label: '⚖️ 분산 공격(SPLIT_TARGET)', name: '분산 공격' },
  { value: 'REGEN', label: '💚 재생(REGEN)', name: '재생' },
  { value: 'SEAL', label: '🔒 봉인(SEAL)', name: '봉인' },
  { value: 'DAMAGE_CHECK', label: '⏱️ 화력 검증(DAMAGE_CHECK)', name: '화력 검증' },
];

const TRIGGERS: Array<{ value: RaidV15TriggerKind; label: string }> = [
  { value: 'TIME_SECONDS', label: '전투 경과 시간(TIME_SECONDS)' },
  { value: 'TIME_REMAINING', label: '남은 시간(TIME_REMAINING)' },
  { value: 'HP_RATIO', label: '보스 체력(HP_RATIO)' },
  { value: 'BARRIER_RATIO', label: '공명방벽(BARRIER_RATIO)' },
  { value: 'AFTER_PATTERN', label: '다른 패턴 이후(AFTER_PATTERN)' },
  { value: 'RANDOM_WINDOW', label: '무작위 시간창(RANDOM_WINDOW)' },
  { value: 'MANUAL', label: '수동 발동(MANUAL)' },
];

export default function RaidV15ConfigPanel({ raidId, raidStatus, bossImageUrl, bossVideoUrl, bossName, visualReady, rewardEnabled, raidMaxHp, damageCoefficient, varianceMin, varianceMax, critMultiplier, tapRateLimit, focusGenerator = false, onOpenLobby, externalTab = null, onPatternCountChange }: { raidId: number; raidStatus: RaidStatus; bossImageUrl?: string | null; bossVideoUrl?: string | null; bossName: string; visualReady: boolean; rewardEnabled: boolean; raidMaxHp: number; damageCoefficient: number; varianceMin: number; varianceMax: number; critMultiplier: number; tapRateLimit: number; focusGenerator?: boolean; onOpenLobby?: () => void; externalTab?: TabKey | null; onPatternCountChange?: (count: number) => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('COMBAT');
  const [collapsed, setCollapsed] = useState(true);
  // RAID_ADMIN_LAYOUT_TABS_20261023: 페이지 탭에서 탭을 지정하면 접기·내부 탭 줄 없이 해당 탭 내용만 보여준다.
  const embedded = externalTab !== null;
  const activeTab: TabKey = externalTab ?? tab;
  const [combat, setCombat] = useState<RaidV15CombatConfig>(DEFAULT_COMBAT);
  const [patterns, setPatterns] = useState<RaidV15Pattern[]>([]);
  const [audio, setAudio] = useState<Omit<RaidV15AudioProfile, 'raid_id' | 'configured'>>(EMPTY_AUDIO);
  const [defaultAudio, setDefaultAudio] = useState<RaidV15DefaultAudioProfile>({ lobby_bgm_url:null,battle_bgm_url:null,enrage_bgm_url:null,raid_start_sfx_url:null,raid_success_bgm_url:null,raid_failure_bgm_url:null,normal_hit_sfx_url:null,crit_hit_sfx_url:null,powerful_hit_sfx_url:null,devastating_hit_sfx_url:null,break_start_sfx_url:null,break_success_sfx_url:null,break_fail_sfx_url:null,barrier_hit_sfx_url:null,barrier_critical_sfx_url:null,clash_perfect_sfx_url:null,clash_good_sfx_url:null,clash_bad_sfx_url:null,clash_great_sfx_url:null,clash_success_sfx_url:null,clash_fail_sfx_url:null,configured:false });
  const [audioScope, setAudioScope] = useState<'DEFAULT'|'OVERRIDE'>('OVERRIDE');
  const [loadedRaid, setLoadedRaid] = useState<number | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    if (focusGenerator) { setCollapsed(false); setTab('PATTERNS'); }
  }, [focusGenerator, raidId]);

  const combatQuery = useQuery({
    queryKey: ['teacher-raid-v15-combat', raidId],
    queryFn: async () => {
      const result = await raidV15AdminRpc.combat(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
  });

  const audioQuery = useQuery({
    queryKey: ['teacher-raid-v15-audio', raidId],
    queryFn: async () => {
      const result = await raidV15AdminRpc.audio(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
  });

  useEffect(() => {
    if (loadedRaid === raidId) return;
    if (!combatQuery.data || !audioQuery.data) return;
    setCombat({ ...DEFAULT_COMBAT, ...(combatQuery.data.config ?? {}) });
    setPatterns((combatQuery.data.patterns ?? []).map(normalizePattern));
    const { raid_id: _raidId, configured: _configured, ...audioData } = audioQuery.data.override_profile;
    setAudio({ ...EMPTY_AUDIO, ...audioData });
    setDefaultAudio(audioQuery.data.default_profile);
    setLoadedRaid(raidId);
  }, [audioQuery.data, combatQuery.data, loadedRaid, raidId]);

  // The parent keys this panel by raid ID. Do not reset loadedRaid after
  // hydration: cached queries can hydrate on mount, then be reset to null
  // without a dependency change to run hydration again.

  const editableCombat = raidStatus === 'DRAFT' || raidStatus === 'LOBBY_OPEN';
  const editableAudio = raidStatus !== 'ARCHIVED';
  const commonPatterns = useMemo(() => patterns.filter((pattern) => isCommon(pattern.pattern_type)), [patterns]);
  const specialPatterns = useMemo(() => patterns.filter((pattern) => !isCommon(pattern.pattern_type)), [patterns]);

  // RAID_ADMIN_LAYOUT_TABS_20261023: 페이지 탭의 "패턴 N" 숫자 표시용
  useEffect(() => {
    onPatternCountChange?.(patterns.length);
  }, [onPatternCountChange, patterns.length]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['teacher-raid-v15-combat', raidId] });
    await queryClient.invalidateQueries({ queryKey: ['teacher-raid-v15-audio', raidId] });
    setLoadedRaid(null);
  };

  const saveCombat = async () => {
    if (!editableCombat || !validateCombat(combat)) return;
    setSaving('COMBAT');
    try {
      const result = await raidV15AdminRpc.saveCombat(supabase, raidId, { config: combat });
      if (result.success === false) return window.alert(result.error);
      window.alert('전투 기믹 설정을 저장했습니다.');
      await refresh();
    } finally {
      setSaving(null);
    }
  };

  const savePatterns = async () => {
    if (!editableCombat) return;
    const normalized = patterns.map((pattern, index) => {
      const { client_key: _clientKey, ...serverPattern } = pattern;
      return {
        ...serverPattern,
        seq: Number(pattern.seq || (index + 1) * 10),
        config: pattern.config ?? {},
      };
    });
    if (!validatePatterns(normalized)) return;
    setSaving('PATTERNS');
    try {
      const result = await raidV15AdminRpc.saveCombat(supabase, raidId, { patterns: normalized });
      if (result.success === false) return window.alert(result.error);
      window.alert('패턴 구성을 저장했습니다.');
      await refresh();
    } finally {
      setSaving(null);
    }
  };

  const triggerManual = async (pattern: RaidV15Pattern) => {
    if (raidStatus !== 'ACTIVE') return window.alert('수동 패턴은 전투 진행(ACTIVE) 상태에서만 발동할 수 있습니다.');
    if (!pattern.id) return window.alert('수동 패턴을 먼저 저장해주세요.');
    const key = `TRIGGER-${pattern.id}`;
    setSaving(key);
    try {
      const result = await raidV15AdminRpc.triggerPattern(supabase, raidId, pattern.id);
      if (result.success === false) return window.alert(result.error);
      window.alert(`수동 패턴 발동: ${result.data?.pattern_name ?? pattern.name}`);
      await refresh();
    } finally {
      setSaving(null);
    }
  };

  const saveDefaultAudio = async () => {
    if (!editableAudio) return;
    setSaving('DEFAULT_AUDIO');
    try {
      const { configured: _configured, ...payload } = defaultAudio;
      const result = await raidV15AdminRpc.saveDefaultAudio(supabase, raidId, payload);
      if (result.success === false) return window.alert(result.error);
      window.alert('학급 공용 Raid 오디오 기본값을 저장했습니다.');
      await refresh();
    } finally { setSaving(null); }
  };

  const saveAudio = async () => {
    if (!editableAudio) return;
    setSaving('AUDIO');
    try {
      const result = await raidV15AdminRpc.saveAudio(supabase, raidId, audio);
      if (result.success === false) return window.alert(result.error);
      window.alert('중계 오디오 프로필을 저장했습니다.');
      await refresh();
    } finally {
      setSaving(null);
    }
  };

  if (collapsed && !embedded) {
    return (
      <section className="rounded-card-lg border border-cyan-400/25 bg-bg-card px-5 py-4 shadow-[0_0_28px_rgba(34,211,238,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-black tracking-[0.08em] text-cyan-200">레이드 구성(RAID CONFIGURATION)</div>
            <div className="mt-1 truncate text-sm font-black text-white">⚙️ 전투 기믹 · 패턴 에디터 · 중계 오디오 · 🎁 전리품</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!editableCombat ? <span className="rounded-full border border-amber-300/40 bg-amber-500/10 px-3 py-1.5 text-xs font-black text-amber-100">🔒 읽기 전용</span> : null}
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="rounded-card-md border border-cyan-300/35 bg-cyan-500/10 px-3 py-2 text-xs font-black text-cyan-100 hover:bg-cyan-500/20"
              aria-expanded={false}
            >
              ▼ 펼치기
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (combatQuery.isError || audioQuery.isError) {
    const err = combatQuery.error ?? audioQuery.error;
    return (
      <section className="rounded-card-lg border border-red-400/40 bg-red-950/20 p-5 text-base font-bold text-red-100">
        레이드 구성 정보를 불러오지 못했습니다: {err instanceof Error ? err.message : '알 수 없는 오류'}
      </section>
    );
  }

  if (combatQuery.isLoading || audioQuery.isLoading || loadedRaid !== raidId) {
    return (
      <section className="rounded-card-lg border border-cyan-400/25 bg-bg-card px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-black tracking-[0.08em] text-cyan-200">레이드 구성(RAID CONFIGURATION)</div>
            <div className="mt-1 text-sm font-black text-white">⚙️ 설정 불러오는 중…</div>
          </div>
          {!embedded && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="rounded-card-md border border-cyan-300/35 bg-cyan-500/10 px-3 py-2 text-xs font-black text-cyan-100 hover:bg-cyan-500/20"
            >
              ▲ 접기
            </button>
          )}
        </div>
        <div className="mt-3 flex min-h-16 items-center justify-center"><LoadingSpinner /></div>
      </section>
    );
  }

  // RAID_ADMIN_LAYOUT_PATTERNS_20261023: 기존 화면과 새 작업대가 같은 자동 구성 카드를 쓰도록 한 번만 정의
  const patternGenerator = editableCombat ? (
    <RaidPatternGenerator
      raidId={raidId}
      bossName={bossName}
      visualReady={visualReady}
      rewardEnabled={rewardEnabled}
      maxHp={raidMaxHp}
      damageCoefficient={damageCoefficient}
      varianceMin={varianceMin}
      varianceMax={varianceMax}
      critMultiplier={critMultiplier}
      tapRateLimit={tapRateLimit}
      patterns={patterns}
      combat={combat}
      disabled={!editableCombat || saving !== null}
      onApplied={refresh}
      onOpenLobby={raidStatus === 'DRAFT' ? onOpenLobby : undefined}
    />
  ) : null;

  return (
    <section className="rounded-card-lg border border-cyan-400/25 bg-bg-card p-5 shadow-[0_0_28px_rgba(34,211,238,0.04)]">
      {embedded ? (
        !editableCombat && activeTab !== 'AUDIO' ? (
          <div className="mb-1 flex justify-end">
            <span className="rounded-full border border-amber-300/40 bg-amber-500/10 px-3 py-1.5 text-xs font-black text-amber-100">🔒 전투가 시작되어 읽기 전용입니다</span>
          </div>
        ) : null
      ) : (
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-base font-black tracking-[0.08em] text-cyan-200">레이드 구성(RAID CONFIGURATION)</div>
          <h2 className="mt-1 text-xl font-black text-white">⚙️ 전투 기믹 · 패턴 · 중계 오디오</h2>
          {!collapsed ? (
            <p className="mt-2 text-base font-bold leading-6 text-amber-100">실제 서버 전투 엔진이 사용하는 값입니다. 전투가 시작되면 전투·패턴 설정은 읽기 전용이 됩니다.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!editableCombat ? <span className="rounded-full border border-amber-300/40 bg-amber-500/10 px-4 py-2 text-base font-black text-amber-100">🔒 전투 설정 읽기 전용</span> : null}
          <button
            type="button"
            onClick={() => setCollapsed((current) => !current)}
            className="rounded-card-md border border-cyan-300/35 bg-cyan-500/10 px-3 py-2 text-sm font-black text-cyan-100 hover:bg-cyan-500/20"
            aria-expanded={!collapsed}
          >
            {collapsed ? '▼ 펼치기' : '▲ 접기'}
          </button>
        </div>
      </div>
      )}

      {embedded || !collapsed ? (
        <>
      {!embedded && (
      <div className="mt-5 flex flex-wrap gap-2">
        <TabButton active={tab === 'COMBAT'} onClick={() => setTab('COMBAT')}>🛡 전투 기믹</TabButton>
        <TabButton active={tab === 'PATTERNS'} onClick={() => setTab('PATTERNS')}>🧩 패턴 에디터 <span className="ml-1">{patterns.length}</span></TabButton>
        <TabButton active={tab === 'AUDIO'} onClick={() => setTab('AUDIO')}>🔊 오디오 프로필</TabButton>
        <TabButton active={tab === 'LOOT'} onClick={() => setTab('LOOT')}>🎁 전리품 설정</TabButton>
        <TabButton active={tab === 'CLASH'} onClick={() => setTab('CLASH')}>⚔ 격돌 설정</TabButton>
        <TabButton active={tab === 'INSCRIPTION'} onClick={() => setTab('INSCRIPTION')}>✒ 주문 각인</TabButton>
      </div>
      )}

      {activeTab === 'COMBAT' ? <CombatEditor value={combat} onChange={setCombat} disabled={!editableCombat} saving={saving === 'COMBAT'} onSave={saveCombat} /> : null}
      {activeTab === 'PATTERNS' && embedded ? (
        <div className="space-y-5">
          {patternGenerator}
          <PatternWorkbench
            patterns={patterns}
            setPatterns={setPatterns}
            disabled={!editableCombat}
            raidStatus={raidStatus}
            savingKey={saving}
            onTriggerManual={triggerManual}
            bossImageUrl={bossImageUrl}
            bossVideoUrl={bossVideoUrl}
            onSave={savePatterns}
            saving={saving === 'PATTERNS'}
          />
        </div>
      ) : null}
      {activeTab === 'PATTERNS' && !embedded ? (
        <div className="mt-5 space-y-6">
          {patternGenerator}
          <PatternSection
            title="공통 기믹"
            description="약점 노출(WEAK_POINT) · 무력화(BREAK) · 광폭화(ENRAGE). 패턴별 무력화/광폭화 값이 있으면 전투 기믹 탭의 기본값보다 우선합니다."
            patterns={commonPatterns}
            allPatterns={patterns}
            setPatterns={setPatterns}
            disabled={!editableCombat}
            raidStatus={raidStatus}
            savingKey={saving}
            onTriggerManual={triggerManual}
            bossImageUrl={bossImageUrl}
            bossVideoUrl={bossVideoUrl}
          />
          <PatternSection
            title="보스(Boss) 특수 패턴"
            description="보스당 2개 안팎의 핵심 패턴을 권장합니다. 필요하면 추가 패턴을 더 등록할 수 있습니다."
            patterns={specialPatterns}
            allPatterns={patterns}
            setPatterns={setPatterns}
            disabled={!editableCombat}
            raidStatus={raidStatus}
            savingKey={saving}
            onTriggerManual={triggerManual}
            special
          />
          <PatternSummaryPanel patterns={patterns} />
          <div className="flex justify-end"><button type="button" onClick={savePatterns} disabled={!editableCombat || saving !== null} className="btn-primary text-base disabled:opacity-40">{saving === 'PATTERNS' ? '저장 중…' : '🧩 전체 패턴 저장'}</button></div>
        </div>
      ) : null}
      {activeTab === 'AUDIO' ? <AudioEditor value={audio} defaultValue={defaultAudio} effectiveValue={audioQuery.data.effective_profile} scope={audioScope} onScopeChange={setAudioScope} onChange={setAudio} onDefaultChange={setDefaultAudio} disabled={!editableAudio} saving={saving} onSave={saveAudio} onSaveDefault={saveDefaultAudio} /> : null}
      {activeTab === 'LOOT' ? <RaidLootConfigPanel raidId={raidId} raidStatus={raidStatus} /> : null}
      {activeTab === 'CLASH' ? <RaidClashConfigTab raidId={raidId} raidStatus={raidStatus} /> : null}
      {activeTab === 'INSCRIPTION' ? <RaidInscriptionConfigTab raidId={raidId} raidStatus={raidStatus} /> : null}
        </>
      ) : null}
    </section>
  );
}

function CombatEditor({ value, onChange, disabled, saving, onSave }: { value: RaidV15CombatConfig; onChange: (v: RaidV15CombatConfig) => void; disabled: boolean; saving: boolean; onSave: () => void }) {
  const set = <K extends keyof RaidV15CombatConfig>(key: K, next: RaidV15CombatConfig[K]) => onChange({ ...value, [key]: next });

  return (
    <div className="mt-5 space-y-4">
      <div className="grid gap-4 2xl:grid-cols-3">
        <ConfigCard title="🛡 공명방벽" subtitle="1인당 방벽 = 기본 방벽 + (공명력 × 추가 배율)">
          <div className="sm:col-span-2"><ToggleRow label="공명방벽 사용" checked={value.enabled} onChange={(next) => set('enabled', next)} disabled={disabled} /></div>
          <NumberInput label="학생 1인당 기본 방벽" value={value.barrier_base_per_adventurer} onChange={(next) => set('barrier_base_per_adventurer', next)} disabled={disabled} step={100} />
          <NumberInput label="공명력으로 추가되는 공명방벽 배율" suffix="%" value={ratioToPercent(value.barrier_resonance_factor)} onChange={(next) => set('barrier_resonance_factor', percentToRatio(next))} disabled={disabled} step={1} />
          <NumberInput label="출전 인정 최근 접속 시간" suffix="초" value={value.presence_window_seconds} onChange={(next) => set('presence_window_seconds', Math.round(next))} disabled={disabled} step={1} />
        </ConfigCard>

        <ConfigCard title="⚔️ 보스(Boss) 기본 공격" subtitle="고정 방벽 피해 + 최대 방벽 비례 피해(%)가 함께 설정되면 합산됩니다.">
          <div className="sm:col-span-2"><TextInput label="공격 이름" value={value.boss_attack_name} onChange={(next) => set('boss_attack_name', next)} disabled={disabled} /></div>
          <NumberInput label="공격 간격" suffix="초" value={value.boss_attack_interval_seconds} onChange={(next) => set('boss_attack_interval_seconds', next)} disabled={disabled} step={1} />
          <NumberInput label="예고 시간" suffix="초" value={value.boss_attack_telegraph_seconds} onChange={(next) => set('boss_attack_telegraph_seconds', next)} disabled={disabled} step={0.5} />
          <NumberInput label="고정 방벽 피해" value={value.boss_attack_fixed_damage} onChange={(next) => set('boss_attack_fixed_damage', next)} disabled={disabled} step={100} />
          <NumberInput label="최대 방벽 비례 피해" suffix="%" value={ratioToPercent(value.boss_attack_barrier_ratio)} onChange={(next) => set('boss_attack_barrier_ratio', percentToRatio(next))} disabled={disabled} step={0.5} />
        </ConfigCard>

        <ConfigCard title="✨ 무력화(Groggy) · 광폭화(Enrage)" subtitle="아래 값은 기본값입니다. 패턴 카드에 개별 값이 있으면 패턴 값이 우선 적용됩니다.">
          <NumberInput label="기본 무력화 지속 시간" suffix="초" value={value.default_groggy_seconds} onChange={(next) => set('default_groggy_seconds', next)} disabled={disabled} step={0.5} />
          <NumberInput label="무력화 시 피해 증가율" suffix="%" value={multiplierToIncreasePercent(value.default_groggy_multiplier)} onChange={(next) => set('default_groggy_multiplier', increasePercentToMultiplier(next))} disabled={disabled} step={5} />
          <NumberInput label="광폭화 시 보스 대미지 증가율" suffix="%" value={multiplierToIncreasePercent(value.enrage_boss_damage_multiplier)} onChange={(next) => set('enrage_boss_damage_multiplier', increasePercentToMultiplier(next))} disabled={disabled} step={5} />
          <NumberInput label="광폭화 시 학생 대미지 변화율" suffix="%" value={multiplierToIncreasePercent(value.enrage_player_damage_multiplier)} onChange={(next) => set('enrage_player_damage_multiplier', increasePercentToMultiplier(next))} disabled={disabled} step={5} />
        </ConfigCard>
      </div>
      <div className="flex justify-end"><button type="button" onClick={onSave} disabled={disabled || saving} className="btn-primary text-base disabled:opacity-40">{saving ? '저장 중…' : '🛡 전투 기믹 저장'}</button></div>
    </div>
  );
}

function PatternSection({ title, description, patterns, allPatterns, setPatterns, disabled, raidStatus, savingKey, onTriggerManual, bossImageUrl, bossVideoUrl, special = false }: { title: string; description: string; patterns: RaidV15Pattern[]; allPatterns: RaidV15Pattern[]; setPatterns: (v: RaidV15Pattern[]) => void; disabled: boolean; raidStatus: RaidStatus; savingKey: string | null; onTriggerManual: (pattern: RaidV15Pattern) => void; bossImageUrl?: string | null; bossVideoUrl?: string | null; special?: boolean }) {
  const update = (target: RaidV15Pattern, next: RaidV15Pattern) => setPatterns(allPatterns.map((pattern) => pattern === target ? next : pattern));
  const remove = (target: RaidV15Pattern) => setPatterns(allPatterns.filter((pattern) => pattern !== target));
  const add = () => {
    const type: RaidV15PatternType = special ? 'ABSORB' : 'WEAK_POINT';
    const seq = Math.min(999, (Math.max(0, ...allPatterns.map((pattern) => Number(pattern.seq) || 0)) || 0) + 10);
    setPatterns([...allPatterns, makePattern(type, seq)]);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-white">{title}</h3>
          <p className="mt-1 max-w-5xl text-base font-bold leading-6 text-cyan-100">{description}</p>
        </div>
        <button type="button" onClick={add} disabled={disabled} className="rounded-card-md border border-cyan-300/40 bg-cyan-500/10 px-4 py-2 text-base font-black text-cyan-100 disabled:opacity-40">+ 패턴 추가</button>
      </div>
      <div className="space-y-4">
        {patterns.length === 0 ? <div className="rounded-card-md border border-dashed border-cyan-400/25 bg-bg-deep p-5 text-center text-base font-bold text-amber-100">등록된 패턴이 없습니다.</div> : null}
        {patterns.map((pattern) => (
          <PatternCard
            key={pattern.client_key ?? `db-${pattern.id ?? 'missing'}`}
            pattern={pattern}
            onChange={(next) => update(pattern, next)}
            onDelete={() => remove(pattern)}
            disabled={disabled}
            common={!special}
            canTriggerManual={raidStatus === 'ACTIVE' && pattern.trigger_kind === 'MANUAL' && Boolean(pattern.id)}
            triggering={savingKey === `TRIGGER-${pattern.id ?? 0}`}
            onTriggerManual={() => onTriggerManual(pattern)}
            bossImageUrl={bossImageUrl}
            bossVideoUrl={bossVideoUrl}
          />
        ))}
      </div>
    </div>
  );
}

function PatternCard({ pattern, onChange, onDelete, disabled, common, canTriggerManual, triggering, onTriggerManual, bossImageUrl, bossVideoUrl }: { pattern: RaidV15Pattern; onChange: (p: RaidV15Pattern) => void; onDelete: () => void; disabled: boolean; common: boolean; canTriggerManual: boolean; triggering: boolean; onTriggerManual: () => void; bossImageUrl?: string | null; bossVideoUrl?: string | null }) {
  const [collapsed, setCollapsed] = useState(Boolean(pattern.id));
  const displayType = pattern.pattern_type === 'BOSS_STRIKE' ? 'ULTIMATE' : pattern.pattern_type;
  return <div className={cn('overflow-hidden rounded-card-md border', pattern.is_enabled ? 'border-cyan-300/30 bg-bg-deep' : 'border-amber-300/20 bg-black/20 opacity-70')}>
    <button type="button" onClick={() => setCollapsed(!collapsed)} className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-white/[0.03]">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-cyan-300/25 px-2 py-0.5 text-sm font-black text-cyan-100">#{pattern.seq}</span><span className="truncate text-base font-black text-white">{pattern.name}</span><span className="text-sm font-bold text-amber-100">{patternTypeLabel(displayType)}</span></div><div className="mt-1 text-sm font-bold text-cyan-100">{describeTrigger(pattern)} · {pattern.duration_seconds}초 · {pattern.is_enabled ? '사용' : '미사용'}</div></div>
      <span className="flex-none rounded-card-md border border-cyan-300/25 px-3 py-1.5 text-sm font-black text-cyan-100">{collapsed ? '펼치기 ▾' : '접기 ▴'}</span>
    </button>
    {!collapsed && <div className="border-t border-cyan-300/15 p-4">
      <PatternEditorBody pattern={pattern} onChange={onChange} onDelete={onDelete} disabled={disabled} common={common} canTriggerManual={canTriggerManual} triggering={triggering} onTriggerManual={onTriggerManual} bossImageUrl={bossImageUrl} bossVideoUrl={bossVideoUrl} />
    </div>}
  </div>;
}

// RAID_ADMIN_LAYOUT_PATTERNS_20261023: 패턴 편집 칸(기존 PatternCard 본문). 기존 카드와 새 작업대가 함께 사용한다.
function PatternEditorBody({ pattern, onChange, onDelete, disabled, common, canTriggerManual, triggering, onTriggerManual, bossImageUrl, bossVideoUrl }: { pattern: RaidV15Pattern; onChange: (p: RaidV15Pattern) => void; onDelete: () => void; disabled: boolean; common: boolean; canTriggerManual: boolean; triggering: boolean; onTriggerManual: () => void; bossImageUrl?: string | null; bossVideoUrl?: string | null }) {
  const set = <K extends keyof RaidV15Pattern>(key: K, value: RaidV15Pattern[K]) => onChange({ ...pattern, [key]: value });
  const allowedTypes = PATTERN_TYPES.filter((type) => common ? type.common : !type.common);
  const displayType = pattern.pattern_type === 'BOSS_STRIKE' ? 'ULTIMATE' : pattern.pattern_type;
  const changeType = (type: RaidV15PatternType) => onChange({ ...pattern, pattern_type: type, name: defaultPatternName(type), config: defaultPatternConfig(type) });
  const ratioTrigger = pattern.trigger_kind === 'HP_RATIO' || pattern.trigger_kind === 'BARRIER_RATIO';
  const displayTriggerValue = pattern.trigger_kind === 'MANUAL' ? 0 : ratioTrigger ? ratioToPercent(pattern.trigger_value) : pattern.trigger_value;
  return <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        <NumberInput label="순서(Seq)" value={pattern.seq} onChange={(next) => set('seq', Math.round(next))} disabled={disabled} step={10} />
        <TextInput label="패턴 이름" value={pattern.name} onChange={(next) => set('name', next)} disabled={disabled} />
        <SelectInput label="기믹 종류(Type)" value={displayType} options={allowedTypes} onChange={(next) => changeType(next as RaidV15PatternType)} disabled={disabled} />
        <SelectInput label="발동 조건(Trigger)" value={pattern.trigger_kind} options={TRIGGERS} onChange={(next) => set('trigger_kind', next as RaidV15TriggerKind)} disabled={disabled} />
        <NumberInput label={triggerValueLabel(pattern.trigger_kind)} value={displayTriggerValue} onChange={(next) => set('trigger_value', ratioTrigger ? percentToRatio(next) : next)} disabled={disabled || pattern.trigger_kind === 'MANUAL'} step={1} suffix={ratioTrigger ? '%' : undefined} />
        <NumberInput label="지속 시간" suffix="초" value={pattern.duration_seconds} onChange={(next) => set('duration_seconds', next)} disabled={disabled} step={0.5} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">{pattern.trigger_kind === 'MANUAL' ? <button type="button" onClick={onTriggerManual} disabled={!canTriggerManual || triggering} className="rounded-card-md border border-gold/50 bg-gold/10 px-3 py-2 text-base font-black text-yellow-100 disabled:opacity-40">{triggering ? '발동 중…' : '▶ 수동 발동'}</button> : null}<button type="button" onClick={() => set('is_enabled', !pattern.is_enabled)} disabled={disabled} className="rounded-card-md border border-cyan-300/30 bg-cyan-500/10 px-3 py-2 text-base font-black text-cyan-100 disabled:opacity-40">{pattern.is_enabled ? '사용(ON)' : '미사용(OFF)'}</button><button type="button" onClick={onDelete} disabled={disabled} className="rounded-card-md border border-red-300/30 bg-red-500/10 px-3 py-2 text-base font-black text-red-100 disabled:opacity-40">삭제</button></div>
      {pattern.trigger_kind === 'RANDOM_WINDOW' ? <div className="mt-3 max-w-[260px]"><NumberInput label="무작위 시간창 종료" suffix="초" value={numberFrom(pattern.config.window_end_seconds, pattern.trigger_value + 10)} onChange={(next) => set('config', { ...pattern.config, window_end_seconds: next })} disabled={disabled} step={1} /></div> : null}
      <PatternConfigFields pattern={pattern} onChange={onChange} disabled={disabled} bossImageUrl={bossImageUrl} bossVideoUrl={bossVideoUrl} />
  </>;
}

function PatternConfigFields({ pattern, onChange, disabled, bossImageUrl, bossVideoUrl }: { pattern: RaidV15Pattern; onChange: (p: RaidV15Pattern) => void; disabled: boolean; bossImageUrl?: string | null; bossVideoUrl?: string | null }) {
  const type = pattern.pattern_type === 'BOSS_STRIKE' ? 'ULTIMATE' : pattern.pattern_type;
  const config = pattern.config ?? {};
  // RAID_SPECIAL_PATTERNS_20261211: 스페셜 보스 전용 패턴(엘리제아 세트)은 반사 설정을 쓰지 않는다 → 안내만 보여 준다
  const specialKind = typeof config.special_kind === 'string' ? config.special_kind.toUpperCase() : '';
  if (['WALTZ', 'TEMPT', 'DECOY', 'FEAST', 'THORN', 'FINALE'].includes(specialKind)) {
    const specialName: Record<string, string> = { WALTZ: '달빛 왈츠', TEMPT: '유혹의 거래', DECOY: '환상의 장미', FEAST: '장미의 만찬', THORN: '가시 장막', FINALE: '장미의 종막(필살기)' };
    return (
      <div className="mt-3 rounded-card-md border border-rose-300/40 bg-rose-500/10 px-3 py-2 text-sm font-bold text-rose-100">
        🌹 스페셜 보스 전용 패턴 「{specialName[specialKind]}」({specialKind})입니다. 기본 설정 칸은 쓰지 않고, 학생은 전용 화면으로 참여합니다.
        세부 값은 「전투 규칙」 탭의 「엘리제아 패턴 세트 넣기」로 다시 넣을 수 있어요. 종류를 바꾸면 전용 패턴 설정이 사라집니다.
      </div>
    );
  }
  const setConfig = (key: string, value: unknown) => onChange({ ...pattern, config: { ...config, [key]: value } });
  const direct = (key: string, fallback: number, label: string, step = 1, suffix?: string) => <NumberInput key={key} label={label} value={numberFrom(config[key], fallback)} onChange={(next) => setConfig(key, next)} disabled={disabled} step={step} suffix={suffix} />;
  const percent = (key: string, fallback: number, label: string, step = 1) => <NumberInput key={key} label={label} value={ratioToPercent(numberFrom(config[key], fallback))} onChange={(next) => setConfig(key, percentToRatio(next))} disabled={disabled} step={step} suffix="%" />;
  const increase = (key: string, fallback: number, label: string, step = 5) => <NumberInput key={key} label={label} value={multiplierToIncreasePercent(numberFrom(config[key], fallback))} onChange={(next) => setConfig(key, increasePercentToMultiplier(next))} disabled={disabled} step={step} suffix="%" />;
  const json = (key: string, label: string, fallback: unknown) => <JsonInput key={key} label={label} value={config[key] ?? fallback} onChange={(next) => setConfig(key, next)} disabled={disabled} />;
  const toggle = (key: string, fallback: boolean, label: string) => <ToggleRow key={key} label={label} checked={booleanFrom(config[key], fallback)} onChange={(next) => setConfig(key, next)} disabled={disabled} />;

  let fields: ReactNode[] = [];
  let help: string | null = null;
  let extra: ReactNode = null;

  switch (type) {
    case 'WEAK_POINT':
      extra = <WeakPointVisualEditor imageUrl={bossImageUrl} videoUrl={bossVideoUrl} config={config} disabled={disabled} onChange={(rect) => onChange({ ...pattern, config: { ...config, ...rect } })} />;
      fields = [
        direct('x', 0.42, '약점 X 위치(0~1)', 0.01),
        direct('y', 0.30, '약점 Y 위치(0~1)', 0.01),
        direct('width', 0.16, '약점 폭(0~1)', 0.01),
        direct('height', 0.22, '약점 높이(0~1)', 0.01),
        increase('multiplier', 2, '약점 적중 피해 증가율'),
        percent('body_multiplier', 1, '약점 외 보스 피해 적용률'),
      ];
      break;
    case 'BREAK':
    case 'ULTIMATE':
      fields = [
        percent('objective_hp_ratio', type === 'ULTIMATE' ? 0.05 : 0.04, type === 'BREAK' ? '무력화 요구 체력' : '필살기 차단 요구 체력', 0.5),
        direct('groggy_seconds', 7, '성공 시 무력화 지속 시간', 0.5, '초'),
        increase('groggy_multiplier', 1.4, '무력화 시 피해 증가율'),
        direct('fail_damage_fixed', 0, '실패 시 고정 방벽 피해', 100),
        percent('fail_damage_percent', type === 'ULTIMATE' ? 0.15 : 0.12, '실패 시 최대 방벽 비례 피해', 1),
        // RAID_ULTIMATE_VIDEO_V1_20261221: 보스 설정의 「필살기 영상」을 이 필살기에서 쓸지
        ...(type === 'ULTIMATE' ? [toggle('ultimate_video', true, '필살기 전용 영상 사용(보스 설정의 필살기 영상)')] : []),
      ];
      help = '실패 시 고정 방벽 피해와 최대 방벽 비례 피해(%)를 둘 다 설정하면 두 피해가 합산되어 공명방벽에 적용됩니다.';
      break;
    case 'ABSORB':
      fields = [percent('heal_ratio', 1, '공격 피해 대비 보스 회복률', 5)];
      break;
    case 'REFLECT':
      fields = [percent('reflect_ratio', 0.3, '공격 피해 중 방벽 반사율', 5), percent('boss_damage_multiplier', 1, '반사 중 보스 피해 적용률', 5)];
      break;
    case 'DOT':
      fields = [
        direct('tick_interval_seconds', 1, '지속 피해 간격', 0.25, '초'),
        direct('tick_fixed_damage', 0, '틱당 고정 방벽 피해', 100),
        percent('tick_barrier_percent', 0.03, '틱당 최대 방벽 비례 피해', 0.5),
        json('interrupt_target', '중단 목표(JSON, 고급 설정)', null),
      ];
      help = '중단 목표가 없으면 지속시간 동안 피해만 주는 패턴입니다. 중단 목표가 있으면 해당 목표를 파괴해 조기 종료할 수 있습니다.';
      break;
    case 'SHIELD':
      fields = [
        percent('shield_hp_ratio', 0.05, '보호막 체력(보스 최대 HP 대비)', 0.5),
        percent('boss_damage_while_shield', 0, '보호막 유지 중 보스 피해 적용률', 5),
        direct('groggy_seconds', 4, '파괴 성공 시 무력화 시간', 0.5, '초'),
        increase('groggy_multiplier', 1.2, '무력화 시 피해 증가율'),
      ];
      break;
    case 'MULTI_CORE':
      fields = [
        <SelectConfig key="mode" label="핵 파괴 방식(Mode)" value={String(config.mode ?? 'FIXED_ORDER')} options={[{ value: 'ANY_ORDER', label: '자유 순서(ANY_ORDER)' }, { value: 'FIXED_ORDER', label: '고정 순서(FIXED_ORDER)' }, { value: 'RANDOM_ORDER', label: '무작위 순서(RANDOM_ORDER)' }]} onChange={(next) => setConfig('mode', next)} disabled={disabled} />,
        percent('wrong_barrier_percent', 0.02, '오답 시 최대 방벽 비례 피해', 0.5),
        direct('wrong_barrier_fixed', 0, '오답 시 고정 방벽 피해', 100),
        percent('wrong_boss_heal_ratio', 0, '오답 공격 피해 대비 보스 회복률', 5),
        direct('wrong_time_penalty_seconds', 0, '오답 시 제한시간 감소', 0.5, '초'),
        toggle('reset_on_wrong', false, '오답 시 핵 진행도 초기화'),
        // MULTI_CORE_SAFE_20261203: 시작 직후 준비(경고) 시간 — 이 동안 공격은 무효, 패턴 시간은 그만큼 늘어남
        direct('warning_seconds', 3, '시작 전 경고 시간(0~10초, 이 동안 공격 무효)', 0.5, '초'),
        json('cores', '핵 배열(JSON, 고급 설정)', []),
      ];
      help = '오답 고정 피해와 최대 방벽 비례 피해(%)를 함께 설정하면 두 값이 합산됩니다. 시작 전 경고 시간 동안은 공격이 무효이고, 그만큼 패턴 시간이 늘어나요. 파괴된 핵 자리는 비활성(때려도 효과 없음)이에요.';
      break;
    case 'SPLIT_TARGET':
      fields = [
        direct('max_difference_percent', 25, '허용 공격 불균형', 1, '%'),
        percent('unbalanced_efficiency', 0.35, '불균형 상태의 공격 효율', 5),
        percent('success_bonus_damage_ratio', 0.02, '성공 시 보스 추가 피해(최대 HP 대비)', 0.5),
        direct('groggy_seconds', 4, '성공 시 무력화 시간', 0.5, '초'),
        increase('groggy_multiplier', 1.2, '무력화 시 피해 증가율'),
        json('targets', '분산 목표 배열(JSON, 고급 설정)', []),
      ];
      break;
    case 'REGEN':
      fields = [
        direct('tick_interval_seconds', 1, '회복 간격', 0.25, '초'),
        direct('heal_per_tick_fixed', 0, '틱당 고정 체력 회복', 100),
        percent('heal_per_tick_percent', 0.01, '틱당 체력 회복(보스 최대 HP 대비)', 0.5),
        percent('core_hp_ratio', 0.02, '재생핵 체력(보스 최대 HP 대비)', 0.5),
        json('core', '재생핵(JSON, 고급 설정)', null),
      ];
      break;
    case 'SEAL':
      fields = [
        percent('damage_reduction', 0.7, '봉인 유지 중 보스 피해 감소율', 5),
        direct('groggy_seconds', 3, '봉인 해제 후 무력화 시간', 0.5, '초'),
        increase('groggy_multiplier', 1.15, '무력화 시 피해 증가율'),
        json('seals', '봉인석 배열(JSON, 고급 설정)', []),
      ];
      break;
    case 'DAMAGE_CHECK':
      fields = [
        percent('target_damage_ratio', 0.06, '요구 누적 피해(보스 최대 HP 대비)', 0.5),
        direct('groggy_seconds', 3, '성공 시 무력화 시간', 0.5, '초'),
        increase('groggy_multiplier', 1.15, '무력화 시 피해 증가율'),
        direct('fail_damage_fixed', 0, '실패 시 고정 방벽 피해', 100),
        percent('fail_damage_percent', 0.10, '실패 시 최대 방벽 비례 피해', 1),
      ];
      help = '실패 고정 방벽 피해와 최대 방벽 비례 피해(%)를 둘 다 설정하면 합산됩니다.';
      break;
    case 'ENRAGE':
      fields = [increase('boss_damage_multiplier', 1.25, '광폭화 시 보스 대미지 증가율'), increase('player_damage_multiplier', 1, '광폭화 시 학생 대미지 변화율')];
      help = '이 패턴에 값을 입력하면 전투 기믹 탭의 광폭화 기본값보다 이 값이 우선 적용됩니다.';
      break;
  }

  return (
    <div className="mt-4 border-t border-cyan-300/10 pt-4">
      <div className="mb-3 text-base font-black text-cyan-200">기믹 세부 설정(TYPE CONFIG)</div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{fields}</div>
      {extra}
      {help ? <div className="mt-3 rounded-card-md border border-amber-300/20 bg-amber-500/5 px-4 py-3 text-base font-bold leading-6 text-amber-100">💡 {help}</div> : null}
    </div>
  );
}

function AudioEditor({ value, defaultValue, effectiveValue, scope, onScopeChange, onChange, onDefaultChange, disabled, saving, onSave, onSaveDefault }: { value: Omit<RaidV15AudioProfile, 'raid_id' | 'configured'>; defaultValue: RaidV15DefaultAudioProfile; effectiveValue: RaidV15AudioProfile; scope:'DEFAULT'|'OVERRIDE'; onScopeChange:(v:'DEFAULT'|'OVERRIDE')=>void; onChange:(v:Omit<RaidV15AudioProfile,'raid_id'|'configured'>)=>void; onDefaultChange:(v:RaidV15DefaultAudioProfile)=>void; disabled:boolean; saving:string|null; onSave:()=>void; onSaveDefault:()=>void }) {
  const setOverride=(key:keyof typeof value,next:string|number|null)=>onChange({...value,[key]:next});
  const setDefault=(key:keyof RaidV15AudioUrlProfile,next:string|null)=>onDefaultChange({...defaultValue,[key]:next});
  const defaultUrls=defaultValue as RaidV15AudioUrlProfile;
  const active=scope==='DEFAULT' ? defaultUrls : value;
  const setter=scope==='DEFAULT' ? setDefault : setOverride;
  return <div className="mt-5 space-y-4">
    <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>onScopeChange('DEFAULT')} className={cn('rounded-card-md border px-4 py-2 text-base font-black',scope==='DEFAULT'?'border-gold/60 bg-gold/15 text-yellow-100':'border-cyan-300/20 text-cyan-100')}>🏫 학급 공용 기본 음원</button><button type="button" onClick={()=>onScopeChange('OVERRIDE')} className={cn('rounded-card-md border px-4 py-2 text-base font-black',scope==='OVERRIDE'?'border-gold/60 bg-gold/15 text-yellow-100':'border-cyan-300/20 text-cyan-100')}>👾 현재 보스 개별 음원</button></div>
    <div className="rounded-card-md border border-amber-300/25 bg-amber-500/5 px-4 py-3 text-base font-bold leading-6 text-amber-100">{scope==='DEFAULT'?'여기에 한 번 등록하면 같은 학급의 Raid가 공통으로 사용합니다.':'빈 칸은 학급 공용 기본 음원을 자동 사용합니다. 이 보스에서만 바꾸고 싶은 슬롯만 입력하세요.'}</div>
    {scope==='OVERRIDE' ? <div className="grid gap-3 lg:grid-cols-3"><VolumeControl label="전체 음량(Master)" value={value.master_volume} onChange={(next)=>setOverride('master_volume',next)} disabled={disabled}/><VolumeControl label="배경음악(BGM)" value={value.bgm_volume} onChange={(next)=>setOverride('bgm_volume',next)} disabled={disabled}/><VolumeControl label="효과음(SFX)" value={value.sfx_volume} onChange={(next)=>setOverride('sfx_volume',next)} disabled={disabled}/></div>:null}
    <AudioGroup title="🎵 배경음악(BGM)" fields={[[ 'lobby_bgm_url','로비 배경음악(Lobby BGM)' ],['battle_bgm_url','전투 배경음악(Battle BGM)'],['enrage_bgm_url','광폭화 배경음악(Enrage BGM)'],['raid_success_bgm_url','성공 배경음악(Success BGM)'],['raid_failure_bgm_url','실패 배경음악(Failure BGM)']]} value={active} set={setter} disabled={disabled} fallback={scope==='OVERRIDE'?defaultUrls:undefined}/>
    <AudioGroup title="⚔️ 공격 효과음(SFX)" fields={[[ 'raid_start_sfx_url','레이드 시작(Raid Start)' ],['normal_hit_sfx_url','일반 타격(Normal Hit)'],['crit_hit_sfx_url','치명타(Critical Hit)'],['powerful_hit_sfx_url','강력한 일격(Powerful Hit)'],['devastating_hit_sfx_url','압도적 일격(Devastating Hit)']]} value={active} set={setter} disabled={disabled} fallback={scope==='OVERRIDE'?defaultUrls:undefined}/>
    <AudioGroup title="🛡 기믹 효과음(SFX)" fields={[[ 'break_start_sfx_url','특수 패턴 예고(Pattern Warning)' ],['break_success_sfx_url','특수 패턴 파훼 성공(Pattern Success)'],['break_fail_sfx_url','특수 패턴 파훼 실패(Pattern Fail)'],['barrier_hit_sfx_url','공명방벽 피격(Barrier Hit)'],['barrier_critical_sfx_url','공명방벽 위험(Barrier Critical)']]} value={active} set={setter} disabled={disabled} fallback={scope==='OVERRIDE'?defaultUrls:undefined}/>
    <AudioGroup title="⚔️ 격돌 판정 효과음(CLASH Judgment)" fields={[[ 'clash_perfect_sfx_url','PERFECT · 완벽 판정 (금색)' ],[ 'clash_good_sfx_url','GOOD · 좋은 판정 (파란색)' ],[ 'clash_bad_sfx_url','BAD · 실패 판정 (빨간색)' ]]} value={active} set={setter} disabled={disabled} fallback={scope==='OVERRIDE'?defaultUrls:undefined}/>
    <AudioGroup title="🏆 격돌 최종 결과 효과음(CLASH Result)" fields={[[ 'clash_great_sfx_url','대성공 (13~16점)' ],[ 'clash_success_sfx_url','성공 (8~12점)' ],[ 'clash_fail_sfx_url','실패 (0~7점)' ]]} value={active} set={setter} disabled={disabled} fallback={scope==='OVERRIDE'?defaultUrls:undefined}/>
    <div className="flex justify-end"><button type="button" onClick={scope==='DEFAULT'?onSaveDefault:onSave} disabled={disabled||saving!==null} className="btn-primary text-base disabled:opacity-40">{saving ? '저장 중…' : scope==='DEFAULT'?'🏫 공용 기본 음원 저장':'👾 보스 개별 음원 저장'}</button></div>
    <div className="rounded-card-md border border-cyan-300/15 bg-bg-deep p-4 text-sm font-bold text-cyan-100">현재 최종 적용: 전투 BGM {effectiveValue.battle_bgm_url ? '✓' : '없음'} · 일반 타격 {effectiveValue.normal_hit_sfx_url ? '✓' : '없음'} · 치명타 {effectiveValue.crit_hit_sfx_url ? '✓' : '없음'}</div>
  </div>;
}

function AudioGroup({ title, fields, value, set, disabled, fallback }: { title:string; fields:Array<[keyof RaidV15AudioUrlProfile,string]>; value:Partial<RaidV15AudioUrlProfile>; set:(key:keyof RaidV15AudioUrlProfile,next:string|null)=>void; disabled:boolean; fallback?:RaidV15AudioUrlProfile }) {
  return (
    <div className="rounded-card-md border border-cyan-300/15 bg-bg-deep p-4">
      <h3 className="mb-3 text-lg font-black text-white">{title}</h3>
      <div className="grid gap-3 lg:grid-cols-2">
        {fields.map(([key, label]) => {
          const storedValue = String(value[key] ?? '');
          const inputValue = raidAudioInputValue(storedValue);
          const fallbackValue = fallback?.[key] ? raidAudioInputValue(String(fallback[key])) : '';
          return (
            <label key={String(key)} className="block min-w-0">
              <span className="mb-1 block text-base font-black text-cyan-100">{label}</span>
              <span
                className="mb-1 block min-w-0 truncate text-[10px] font-bold text-cyan-200/80"
                title={RAID_AUDIO_BASE_URL}
              >
                {RAID_AUDIO_BASE_URL}
              </span>
              <input
                type="text"
                value={inputValue}
                placeholder={fallback?.[key] ? '비워두면 공용 기본값 사용' : '파일명 또는 하위경로만 입력'}
                onChange={(e) => {
                  const next = e.target.value.trim();
                  set(key, next ? resolveRaidAudioUrl(next) : null);
                }}
                disabled={disabled}
                className="w-full min-w-0 rounded-card-md border border-cyan-300/20 bg-black/30 px-3 py-2 text-base font-bold text-white outline-none focus:border-cyan-300/60 disabled:opacity-50"
              />
              {fallback?.[key] && !value[key] ? (
                <div className="mt-1 min-w-0 break-all text-sm font-bold text-amber-100" title={String(fallback[key])}>
                  기본값: {fallbackValue}
                </div>
              ) : null}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function VolumeControl({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled: boolean }) {
  return (
    <label className="rounded-card-md border border-cyan-300/15 bg-bg-deep p-4">
      <div className="flex justify-between text-base font-black text-cyan-100"><span>{label}</span><span>{Math.round(value * 100)}%</span></div>
      <input type="range" min="0" max="1" step="0.01" value={value} onChange={(event) => onChange(Number(event.target.value))} disabled={disabled} className="mt-3 w-full accent-cyan-300" />
    </label>
  );
}

function ConfigCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="rounded-card-md border border-cyan-300/15 bg-bg-deep p-4">
      <h3 className="text-lg font-black text-white">{title}</h3>
      <p className="mb-4 mt-1 text-base font-bold leading-6 text-cyan-100">{subtitle}</p>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className={cn('rounded-card-md border px-4 py-2 text-base font-black transition', active ? 'border-gold/60 bg-gold/15 text-yellow-100' : 'border-cyan-300/20 bg-bg-deep text-cyan-100 hover:border-cyan-300/50')}>{children}</button>;
}

function ToggleRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return <label className="flex min-h-[42px] items-center justify-between gap-3 text-base font-black text-cyan-100"><span>{label}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} className="h-5 w-5 accent-cyan-300" /></label>;
}

function NumberInput({ label, value, onChange, disabled, step = 1, suffix }: { label: string; value: number; onChange: (v: number) => void; disabled: boolean; step?: number; suffix?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-base font-black leading-5 text-cyan-100">{label}</span>
      <div className="flex max-w-[190px] items-center gap-2">
        <input type="number" value={Number.isFinite(value) ? roundForInput(value) : 0} step={step} onChange={(event) => onChange(Number(event.target.value))} disabled={disabled} className="min-w-0 w-full rounded-card-md border border-cyan-300/20 bg-black/30 px-3 py-2 text-base font-bold text-white outline-none focus:border-cyan-300/60 disabled:opacity-50" />
        {suffix ? <span className="flex-none text-base font-black text-amber-100">{suffix}</span> : null}
      </div>
    </label>
  );
}

function TextInput({ label, value, onChange, disabled, placeholder = '' }: { label: string; value: string; onChange: (v: string) => void; disabled: boolean; placeholder?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-base font-black leading-5 text-cyan-100">{label}</span>
      <input type="text" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="w-full rounded-card-md border border-cyan-300/20 bg-black/30 px-3 py-2 text-base font-bold text-white outline-none placeholder:text-cyan-100/30 focus:border-cyan-300/60 disabled:opacity-50" />
    </label>
  );
}

function SelectInput({ label, value, options, onChange, disabled }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-base font-black leading-5 text-cyan-100">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="w-full rounded-card-md border border-cyan-300/20 bg-black/60 px-3 py-2 text-base font-bold text-white outline-none focus:border-cyan-300/60 disabled:opacity-50">
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function SelectConfig(props: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void; disabled: boolean }) {
  return <SelectInput {...props} />;
}

function JsonInput({ label, value, onChange, disabled }: { label: string; value: unknown; onChange: (v: unknown) => void; disabled: boolean }) {
  const [draft, setDraft] = useState(() => value == null ? '' : JSON.stringify(value));
  useEffect(() => setDraft(value == null ? '' : JSON.stringify(value)), [value]);
  return (
    <label className="block md:col-span-2">
      <span className="mb-1 block text-base font-black text-cyan-100">{label}</span>
      <textarea
        rows={3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          try {
            onChange(draft.trim() ? JSON.parse(draft) : null);
          } catch {
            window.alert(`${label}: JSON 형식을 확인해주세요.`);
            setDraft(value == null ? '' : JSON.stringify(value));
          }
        }}
        disabled={disabled}
        className="w-full rounded-card-md border border-cyan-300/20 bg-black/30 px-3 py-2 font-mono text-base font-bold text-white outline-none focus:border-cyan-300/60 disabled:opacity-50"
      />
    </label>
  );
}

function patternTypeLabel(type:string){return PATTERN_TYPES.find((item)=>item.value===type)?.name ?? type;}
function describeTrigger(pattern:RaidV15Pattern){const v=Number(pattern.trigger_value??0);switch(pattern.trigger_kind){case 'TIME_SECONDS':return `전투 시작 +${v}초`;case 'TIME_REMAINING':return `남은 시간 ${v}초`;case 'HP_RATIO':return `보스 HP ${Math.round(v*100)}%`;case 'BARRIER_RATIO':return `방벽 ${Math.round(v*100)}%`;case 'AFTER_PATTERN':return `#${v} 이후`;case 'RANDOM_WINDOW':return `${v}~${numberFrom(pattern.config.window_end_seconds,v+10)}초 무작위`;case 'MANUAL':return '수동 발동';default:return pattern.trigger_kind;}}
// RAID_ADMIN_LAYOUT_PATTERNS_20261023: 요약표와 새 작업대가 같은 기준으로 경고를 보이도록 검사 로직을 함수로 분리(검사 내용은 기존과 동일)
function findPatternConflicts(patterns:RaidV15Pattern[]){const enabled=[...patterns].filter(p=>p.is_enabled).sort((a,b)=>a.seq-b.seq);const dup=new Set(enabled.filter((p,i,a)=>a.findIndex(x=>x.seq===p.seq)!==i).map(p=>p.seq));const timed=enabled.filter(p=>p.trigger_kind==='TIME_SECONDS').map(p=>({p,start:Number(p.trigger_value),end:Number(p.trigger_value)+Number(p.duration_seconds)}));const overlap=new Set<number>();for(let i=0;i<timed.length;i++)for(let j=i+1;j<timed.length;j++)if(timed[i].start<timed[j].end&&timed[j].start<timed[i].end){overlap.add(timed[i].p.seq);overlap.add(timed[j].p.seq);}return {enabled,dup,overlap};}
function PatternSummaryPanel({patterns}:{patterns:RaidV15Pattern[]}){const {enabled,dup,overlap}=findPatternConflicts(patterns);return <div className="rounded-card-lg border border-cyan-300/25 bg-black/20 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-black text-white">📋 적용 패턴 전체 요약</h3><span className="text-sm font-black text-cyan-100">활성 {enabled.length} / 전체 {patterns.length}</span></div><div className="mt-3 grid gap-2">{enabled.map(p=><div key={p.client_key??p.id??p.seq} className={cn('grid gap-2 rounded-card-md border px-3 py-2 text-sm font-bold md:grid-cols-[70px_1.2fr_1fr_1fr_90px]',dup.has(p.seq)||overlap.has(p.seq)?'border-red-300/40 bg-red-500/5':'border-cyan-300/15 bg-bg-deep')}><span className="font-mono text-cyan-100">#{p.seq}</span><span className="text-white">{p.name}</span><span className="text-amber-100">{patternTypeLabel(p.pattern_type==='BOSS_STRIKE'?'ULTIMATE':p.pattern_type)}</span><span className="text-cyan-100">{describeTrigger(p)}</span><span className="text-right text-white">{p.duration_seconds}초</span>{dup.has(p.seq)?<span className="md:col-span-5 text-red-100">⚠ 같은 Seq가 중복됩니다.</span>:null}{overlap.has(p.seq)?<span className="md:col-span-5 text-red-100">⚠ 시간 기반 패턴 구간이 다른 패턴과 겹칩니다.</span>:null}</div>)}</div></div>;}
// RAID_ADMIN_LAYOUT_PATTERNS_20261023: 패턴 작업대 — 왼쪽 목록(타임라인·경고 포함), 오른쪽 선택한 패턴 편집.
// 패턴 데이터·저장 방식은 그대로이고, 목록/요약표/카드로 흩어져 있던 화면만 한곳에 모았다.
function patternKey(pattern: RaidV15Pattern) {
  return pattern.client_key ?? `db-${pattern.id ?? 'missing'}`;
}

function PatternWorkbench({ patterns, setPatterns, disabled, raidStatus, savingKey, onTriggerManual, bossImageUrl, bossVideoUrl, onSave, saving }: { patterns: RaidV15Pattern[]; setPatterns: (v: RaidV15Pattern[]) => void; disabled: boolean; raidStatus: RaidStatus; savingKey: string | null; onTriggerManual: (pattern: RaidV15Pattern) => void; bossImageUrl?: string | null; bossVideoUrl?: string | null; onSave: () => void; saving: boolean }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const { enabled, dup, overlap } = useMemo(() => findPatternConflicts(patterns), [patterns]);
  const bySeq = (list: RaidV15Pattern[]) => [...list].sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
  const commonList = bySeq(patterns.filter((pattern) => isCommon(pattern.pattern_type)));
  const specialList = bySeq(patterns.filter((pattern) => !isCommon(pattern.pattern_type)));
  const ordered = [...commonList, ...specialList];
  const selected = ordered.find((pattern) => patternKey(pattern) === selectedKey) ?? ordered[0] ?? null;

  const update = (target: RaidV15Pattern, next: RaidV15Pattern) => setPatterns(patterns.map((pattern) => pattern === target ? next : pattern));
  const remove = (target: RaidV15Pattern) => {
    setPatterns(patterns.filter((pattern) => pattern !== target));
    setSelectedKey(null);
  };
  // 기존 PatternSection의 "+ 패턴 추가"와 같은 규칙(공통=약점 노출, 특수=흡수, Seq=최대값+10)
  const add = (special: boolean) => {
    const type: RaidV15PatternType = special ? 'ABSORB' : 'WEAK_POINT';
    const seq = Math.min(999, (Math.max(0, ...patterns.map((pattern) => Number(pattern.seq) || 0)) || 0) + 10);
    const created = makePattern(type, seq);
    setPatterns([...patterns, created]);
    setSelectedKey(patternKey(created));
  };

  const warningsOf = (pattern: RaidV15Pattern) => {
    if (!pattern.is_enabled) return [] as string[];
    const list: string[] = [];
    if (dup.has(pattern.seq)) list.push('Seq 중복');
    if (overlap.has(pattern.seq)) list.push('시간 겹침');
    return list;
  };

  // 시간 기반(TIME_SECONDS) 패턴을 막대로 그린다. 겹치면 줄을 나눠 쌓는다.
  const timed = enabled
    .filter((pattern) => pattern.trigger_kind === 'TIME_SECONDS')
    .map((pattern) => ({ pattern, start: Number(pattern.trigger_value) || 0, end: (Number(pattern.trigger_value) || 0) + (Number(pattern.duration_seconds) || 0) }))
    .sort((a, b) => a.start - b.start);
  const laneEnds: number[] = [];
  const placed = timed.map((item) => {
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= item.start);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(item.end); } else { laneEnds[lane] = item.end; }
    return { ...item, lane };
  });
  const maxTime = Math.max(60, ...timed.map((item) => item.end));
  const laneCount = Math.max(1, laneEnds.length);
  const untimed = enabled.filter((pattern) => pattern.trigger_kind !== 'TIME_SECONDS');

  const renderGroup = (title: string, list: RaidV15Pattern[], special: boolean) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-sm font-black text-yellow-100">{title} <span className="text-cyan-100">{list.length}</span></span>
        <button type="button" onClick={() => add(special)} disabled={disabled} className="rounded-card-md border border-cyan-300/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-black text-cyan-100 hover:bg-cyan-500/20 disabled:opacity-40">+ 추가</button>
      </div>
      <div className="space-y-1">
        {list.length === 0 ? <div className="rounded-card-md border border-dashed border-cyan-400/25 px-3 py-3 text-center text-xs font-bold text-amber-100">등록된 패턴이 없습니다.</div> : null}
        {list.map((pattern) => {
          const active = selected !== null && patternKey(pattern) === patternKey(selected);
          const warnings = warningsOf(pattern);
          const displayType = pattern.pattern_type === 'BOSS_STRIKE' ? 'ULTIMATE' : pattern.pattern_type;
          return (
            <button
              key={patternKey(pattern)}
              type="button"
              onClick={() => setSelectedKey(patternKey(pattern))}
              aria-current={active ? 'true' : undefined}
              className={cn(
                'grid w-full grid-cols-[44px_minmax(0,1fr)] items-center gap-2 rounded-card-md border px-2.5 py-2 text-left transition',
                active ? 'border-gold/60 bg-gold/10' : warnings.length > 0 ? 'border-red-300/40 bg-red-500/5 hover:border-red-300/60' : 'border-cyan-300/15 bg-bg-deep hover:border-cyan-300/45',
                !pattern.is_enabled && 'opacity-60',
              )}
            >
              <span className="rounded-full border border-cyan-300/25 px-1.5 py-0.5 text-center font-mono text-xs font-black text-cyan-100">#{pattern.seq}</span>
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-black text-white">{pattern.name}</span>
                  <span className="flex-none text-[11px] font-bold text-amber-100">{patternTypeLabel(displayType)}</span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] font-bold text-cyan-100">
                  {describeTrigger(pattern)} · {pattern.duration_seconds}초{pattern.is_enabled ? '' : ' · 미사용'}
                </span>
                {warnings.length > 0 ? <span className="mt-0.5 block text-[11px] font-black text-red-100">⚠ {warnings.join(' · ')}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
      {/* 왼쪽: 전체 흐름 + 목록 + 저장 */}
      <div className="min-w-0 self-start rounded-card-lg border border-cyan-300/20 bg-black/20 p-3 xl:sticky xl:top-[212px] xl:max-h-[calc(100vh-228px)] xl:overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-base font-black text-white">🧩 전투 흐름</div>
            <div className="text-[11px] font-bold text-cyan-100">활성 {enabled.length} / 전체 {patterns.length}</div>
          </div>
          <button type="button" onClick={onSave} disabled={disabled || savingKey !== null} className="btn-primary px-3 py-2 text-xs disabled:opacity-40">{saving ? '저장 중…' : '전체 패턴 저장'}</button>
        </div>
        <p className="mt-1 text-[11px] font-bold leading-5 text-amber-100">추가·수정·삭제는 [전체 패턴 저장]을 눌러야 반영됩니다.</p>

        <div className="mt-3 rounded-card-md border border-cyan-300/15 bg-bg-deep p-2">
          <div className="mb-1 flex justify-between text-[10px] font-black text-cyan-100"><span>전투 시작</span><span>+{Math.round(maxTime)}초</span></div>
          <div className="relative rounded bg-black/40" style={{ height: `${laneCount * 14 + 6}px` }}>
            {placed.map(({ pattern, start, end, lane }) => {
              const active = selected !== null && patternKey(pattern) === patternKey(selected);
              return (
                <button
                  key={patternKey(pattern)}
                  type="button"
                  title={`#${pattern.seq} ${pattern.name} · +${start}~${end}초`}
                  aria-label={`#${pattern.seq} ${pattern.name} 선택`}
                  onClick={() => setSelectedKey(patternKey(pattern))}
                  className={cn(
                    'absolute h-[10px] rounded-sm border',
                    isCommon(pattern.pattern_type) ? 'border-cyan-200/70 bg-cyan-400/60' : 'border-amber-200/70 bg-amber-400/60',
                    overlap.has(pattern.seq) && 'border-red-300 bg-red-400/70',
                    active && 'ring-2 ring-yellow-200',
                  )}
                  style={{ left: `${(start / maxTime) * 100}%`, width: `${Math.max(1.5, ((end - start) / maxTime) * 100)}%`, top: `${3 + lane * 14}px` }}
                />
              );
            })}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold">
            <span className="text-cyan-100">■ 공통 기믹</span>
            <span className="text-amber-100">■ 특수 패턴</span>
            <span className="text-red-100">■ 시간 겹침</span>
          </div>
          {untimed.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {untimed.map((pattern) => (
                <button key={patternKey(pattern)} type="button" onClick={() => setSelectedKey(patternKey(pattern))} className="rounded-pill border border-fuchsia-300/35 bg-fuchsia-500/10 px-2 py-0.5 text-[10px] font-black text-fuchsia-100">
                  {pattern.name} · {describeTrigger(pattern)}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-3 space-y-4">
          {renderGroup('공통 기믹', commonList, false)}
          {renderGroup('보스 특수 패턴', specialList, true)}
        </div>
        <p className="mt-3 text-[11px] font-bold leading-5 text-cyan-100">패턴별 무력화/광폭화 값이 있으면 전투 기믹 탭의 기본값보다 우선합니다. 특수 패턴은 보스당 2개 안팎을 권장합니다.</p>
      </div>

      {/* 오른쪽: 선택한 패턴 편집 */}
      <div className="min-w-0">
        {selected ? (
          <div className={cn('rounded-card-lg border p-4', selected.is_enabled ? 'border-cyan-300/30 bg-bg-deep' : 'border-amber-300/25 bg-black/20')}>
            <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-cyan-300/15 pb-3">
              <span className="rounded-full border border-cyan-300/25 px-2 py-0.5 text-sm font-black text-cyan-100">#{selected.seq}</span>
              <span className="text-lg font-black text-white">{selected.name}</span>
              <span className="text-sm font-bold text-amber-100">{patternTypeLabel(selected.pattern_type === 'BOSS_STRIKE' ? 'ULTIMATE' : selected.pattern_type)}</span>
              <span className="text-sm font-bold text-cyan-100">· {describeTrigger(selected)} · {selected.duration_seconds}초 · {selected.is_enabled ? '사용' : '미사용'}</span>
            </div>
            <PatternEditorBody
              key={patternKey(selected)}
              pattern={selected}
              onChange={(next) => update(selected, next)}
              onDelete={() => remove(selected)}
              disabled={disabled}
              common={isCommon(selected.pattern_type)}
              canTriggerManual={raidStatus === 'ACTIVE' && selected.trigger_kind === 'MANUAL' && Boolean(selected.id)}
              triggering={savingKey === `TRIGGER-${selected.id ?? 0}`}
              onTriggerManual={() => onTriggerManual(selected)}
              bossImageUrl={bossImageUrl}
              bossVideoUrl={bossVideoUrl}
            />
          </div>
        ) : (
          <div className="flex min-h-48 items-center justify-center rounded-card-lg border border-dashed border-cyan-400/25 bg-bg-deep p-6 text-center text-sm font-bold text-amber-100">
            왼쪽에서 [+ 추가]를 눌러 패턴을 만들어 주세요.
          </div>
        )}
      </div>
    </div>
  );
}
function WeakPointVisualEditor({imageUrl,videoUrl,config,onChange,disabled}:{imageUrl?:string|null;videoUrl?:string|null;config:Record<string,unknown>;onChange:(r:{x:number;y:number;width:number;height:number})=>void;disabled:boolean}){const [start,setStart]=useState<{x:number;y:number}|null>(null);const rect={x:numberFrom(config.x,0.42),y:numberFrom(config.y,0.30),width:numberFrom(config.width,0.16),height:numberFrom(config.height,0.22)};const point=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};const move=(e:React.PointerEvent<HTMLDivElement>)=>{if(!start||disabled)return;const q=point(e);onChange({x:Number(Math.min(start.x,q.x).toFixed(3)),y:Number(Math.min(start.y,q.y).toFixed(3)),width:Number(Math.max(.02,Math.abs(q.x-start.x)).toFixed(3)),height:Number(Math.max(.02,Math.abs(q.y-start.y)).toFixed(3))});};if(!imageUrl&&!videoUrl)return <div className="mt-4 rounded-card-md border border-dashed border-amber-300/30 p-4 text-base font-bold text-amber-100">보스 이미지/영상을 먼저 등록하면 여기에서 약점 위치를 드래그로 지정할 수 있습니다.</div>;return <div className="mt-4"><div className="mb-2 text-base font-black text-cyan-200">🎯 약점 위치 시각 편집기</div><div className="mb-2 text-sm font-bold text-amber-100">보스 화면 위에서 원하는 약점 영역을 드래그하세요. 실제 전투와 같은 16:9 · object-cover 좌표를 사용합니다.</div><div className="relative aspect-video max-w-[820px] overflow-hidden rounded-card-md border border-cyan-300/30 bg-black touch-none" onPointerDown={(e)=>{if(disabled)return;e.currentTarget.setPointerCapture(e.pointerId);setStart(point(e));}} onPointerMove={move} onPointerUp={()=>setStart(null)}>{videoUrl?<video src={videoUrl} muted loop autoPlay playsInline className="pointer-events-none h-full w-full object-cover"/>:<img src={imageUrl??''} alt="보스 약점 위치 미리보기" className="pointer-events-none h-full w-full object-cover"/>}<div className="pointer-events-none absolute border-2 border-yellow-300 bg-yellow-300/15 shadow-[0_0_18px_rgba(253,224,71,.45)]" style={{left:`${rect.x*100}%`,top:`${rect.y*100}%`,width:`${rect.width*100}%`,height:`${rect.height*100}%`}}><div className="absolute -top-7 left-0 rounded bg-black/80 px-2 py-1 text-xs font-black text-yellow-100">WEAK POINT</div></div></div></div>;}

function normalizePattern(pattern: RaidV15Pattern): RaidV15Pattern {
  return {
    ...pattern,
    client_key: pattern.client_key ?? (pattern.id ? `db-${pattern.id}` : makeClientKey()),
    pattern_type: pattern.pattern_type === 'BOSS_STRIKE' ? 'ULTIMATE' : pattern.pattern_type,
    config: pattern.config ?? {},
  };
}

function isCommon(type: RaidV15PatternType) {
  const normalized = type === 'BOSS_STRIKE' ? 'ULTIMATE' : type;
  return normalized === 'WEAK_POINT' || normalized === 'BREAK' || normalized === 'ENRAGE';
}

function triggerValueLabel(trigger: RaidV15TriggerKind) {
  if (trigger === 'HP_RATIO') return '발동 보스 체력';
  if (trigger === 'BARRIER_RATIO') return '발동 공명방벽';
  if (trigger === 'AFTER_PATTERN') return '선행 패턴 순서';
  if (trigger === 'RANDOM_WINDOW') return '무작위 시작 시간';
  if (trigger === 'TIME_REMAINING') return '남은 시간';
  if (trigger === 'MANUAL') return '수동 발동';
  return '발동 시간';
}

function numberFrom(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function booleanFrom(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

function defaultPatternName(type: RaidV15PatternType) {
  return PATTERN_TYPES.find((option) => option.value === type)?.name ?? type;
}

function defaultPatternConfig(type: RaidV15PatternType): Record<string, unknown> {
  switch (type) {
    case 'WEAK_POINT': return { x: 0.42, y: 0.3, width: 0.16, height: 0.22, multiplier: 2, body_multiplier: 1 };
    case 'BREAK': return { objective_hp_ratio: 0.04, groggy_seconds: 7, groggy_multiplier: 1.4, fail_damage_fixed: 3000, fail_damage_percent: 0.12 };
    case 'ENRAGE': return { boss_damage_multiplier: 1.25, player_damage_multiplier: 1 };
    case 'ABSORB': return { heal_ratio: 1 };
    case 'REFLECT': return { reflect_ratio: 0.3, boss_damage_multiplier: 1 };
    case 'ULTIMATE': return { objective_hp_ratio: 0.05, groggy_seconds: 7, groggy_multiplier: 1.4, fail_damage_fixed: 8000, fail_damage_percent: 0.18 };
    case 'DOT': return { tick_interval_seconds: 1, tick_fixed_damage: 0, tick_barrier_percent: 0.03, interrupt_target: null };
    case 'SHIELD': return { shield_hp_ratio: 0.05, boss_damage_while_shield: 0, groggy_seconds: 4, groggy_multiplier: 1.2 };
    case 'MULTI_CORE': return { mode: 'FIXED_ORDER', cores: [], reset_on_wrong: false, wrong_barrier_fixed: 0, wrong_barrier_percent: 0.02, wrong_boss_heal_ratio: 0, wrong_time_penalty_seconds: 0 };
    case 'SPLIT_TARGET': return { targets: [], max_difference_percent: 25, unbalanced_efficiency: 0.35, success_bonus_damage_ratio: 0.02, groggy_seconds: 4, groggy_multiplier: 1.2 };
    case 'REGEN': return { tick_interval_seconds: 1, heal_per_tick_fixed: 0, heal_per_tick_percent: 0.01, core_hp_ratio: 0.02, core: null };
    case 'SEAL': return { seals: [], damage_reduction: 0.7, groggy_seconds: 3, groggy_multiplier: 1.15 };
    case 'DAMAGE_CHECK': return { target_damage_ratio: 0.06, groggy_seconds: 3, groggy_multiplier: 1.15, fail_damage_fixed: 0, fail_damage_percent: 0.10 };
    default: return {};
  }
}

function makeClientKey() {
  return `new-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function makePattern(type: RaidV15PatternType, seq: number): RaidV15Pattern {
  return {
    client_key: makeClientKey(),
    seq,
    name: defaultPatternName(type),
    pattern_type: type,
    trigger_kind: 'TIME_SECONDS',
    trigger_value: 30,
    duration_seconds: type === 'ABSORB' ? 4 : 7,
    config: defaultPatternConfig(type),
    is_enabled: true,
  };
}

function validateCombat(config: RaidV15CombatConfig) {
  if (config.barrier_base_per_adventurer < 0 || config.barrier_base_per_adventurer > 1_000_000) { window.alert('학생 1인당 기본 방벽은 0~1,000,000 범위입니다.'); return false; }
  if (config.barrier_resonance_factor < 0 || config.barrier_resonance_factor > 100) { window.alert('공명력으로 추가되는 공명방벽 배율을 확인해주세요.'); return false; }
  if (!Number.isInteger(config.presence_window_seconds) || config.presence_window_seconds < 5 || config.presence_window_seconds > 120) { window.alert('출전 인정 최근 접속 시간은 5~120초 정수입니다.'); return false; }
  if (config.default_groggy_seconds < 1 || config.default_groggy_seconds > 60) { window.alert('기본 무력화(Groggy) 시간은 1~60초입니다.'); return false; }
  if (config.default_groggy_multiplier < 1 || config.default_groggy_multiplier > 10) { window.alert('무력화(Groggy) 피해 증가율을 확인해주세요.'); return false; }
  if (config.enrage_boss_damage_multiplier < 1 || config.enrage_boss_damage_multiplier > 10) { window.alert('광폭화(Enrage) 보스 대미지 증가율을 확인해주세요.'); return false; }
  if (config.enrage_player_damage_multiplier < 0.1 || config.enrage_player_damage_multiplier > 10) { window.alert('광폭화(Enrage) 학생 대미지 변화율을 확인해주세요.'); return false; }
  if (config.boss_attack_interval_seconds < 2 || config.boss_attack_interval_seconds > 120) { window.alert('보스(Boss) 기본 공격 간격은 2~120초입니다.'); return false; }
  if (config.boss_attack_telegraph_seconds < 0 || config.boss_attack_telegraph_seconds > 30 || config.boss_attack_telegraph_seconds >= config.boss_attack_interval_seconds) { window.alert('보스(Boss) 공격 예고 시간은 0~30초이며 공격 간격보다 짧아야 합니다.'); return false; }
  if (config.boss_attack_fixed_damage < 0) { window.alert('고정 방벽 피해는 0 이상이어야 합니다.'); return false; }
  if (config.boss_attack_barrier_ratio < 0 || config.boss_attack_barrier_ratio > 1) { window.alert('최대 방벽 비례 피해는 0~100% 범위입니다.'); return false; }
  if (!config.boss_attack_name.trim()) { window.alert('보스(Boss) 기본 공격 이름을 입력해주세요.'); return false; }
  return true;
}

function validatePatterns(patterns: RaidV15Pattern[]) {
  const seqs = new Set<number>();
  const bySeq = new Map<number, RaidV15Pattern>();
  for (const pattern of patterns) {
    if (!Number.isInteger(pattern.seq) || pattern.seq < 1 || pattern.seq > 999) { window.alert('패턴 순서(Seq)는 1~999 정수여야 합니다.'); return false; }
    if (seqs.has(pattern.seq)) { window.alert(`패턴 순서(Seq) ${pattern.seq}가 중복됩니다.`); return false; }
    seqs.add(pattern.seq);
    bySeq.set(pattern.seq, pattern);
    if (!pattern.name.trim()) { window.alert('모든 패턴에 이름을 입력해주세요.'); return false; }
    if (pattern.duration_seconds < 0.5 || pattern.duration_seconds > 120) { window.alert(`${pattern.name}: 지속 시간은 0.5~120초입니다.`); return false; }
    if ((pattern.trigger_kind === 'HP_RATIO' || pattern.trigger_kind === 'BARRIER_RATIO') && (pattern.trigger_value < 0 || pattern.trigger_value > 1)) { window.alert(`${pattern.name}: 발동 비율은 0~100%입니다.`); return false; }
    if ((pattern.trigger_kind === 'TIME_SECONDS' || pattern.trigger_kind === 'TIME_REMAINING' || pattern.trigger_kind === 'RANDOM_WINDOW') && pattern.trigger_value < 0) { window.alert(`${pattern.name}: 시간 조건은 0 이상이어야 합니다.`); return false; }
    if (pattern.trigger_kind === 'AFTER_PATTERN' && (!Number.isInteger(pattern.trigger_value) || pattern.trigger_value < 1 || pattern.trigger_value > 999)) { window.alert(`${pattern.name}: 다른 패턴 이후(AFTER_PATTERN)는 선행 패턴 순서(Seq) 1~999를 입력합니다.`); return false; }
    if (pattern.trigger_kind === 'RANDOM_WINDOW') {
      const windowEnd = numberFrom(pattern.config?.window_end_seconds, pattern.trigger_value + 10);
      if (windowEnd <= pattern.trigger_value) { window.alert(`${pattern.name}: 무작위 시간창 종료는 시작(${pattern.trigger_value}초)보다 커야 합니다.`); return false; }
    }
  }

  for (const pattern of patterns) {
    if (pattern.trigger_kind !== 'AFTER_PATTERN') continue;
    const target = bySeq.get(pattern.trigger_value);
    if (!target) { window.alert(`${pattern.name}: 참조할 순서(Seq) ${pattern.trigger_value}가 존재하지 않습니다.`); return false; }
    if (target.seq === pattern.seq) { window.alert(`${pattern.name}: 자기 자신을 선행 패턴으로 참조할 수 없습니다.`); return false; }
    if (pattern.is_enabled && !target.is_enabled) { window.alert(`${pattern.name}: 사용 중인 패턴은 미사용(OFF) 패턴을 선행 조건으로 지정할 수 없습니다.`); return false; }
  }

  const links = new Map<number, number>();
  for (const pattern of patterns) if (pattern.is_enabled && pattern.trigger_kind === 'AFTER_PATTERN') links.set(pattern.seq, pattern.trigger_value);
  for (const startSeq of links.keys()) {
    const seen = new Set<number>();
    let current: number | undefined = startSeq;
    while (current !== undefined && links.has(current)) {
      if (seen.has(current)) { window.alert(`다른 패턴 이후(AFTER_PATTERN) 순환참조가 있습니다. Seq ${[...seen, current].join(' → ')}`); return false; }
      seen.add(current);
      current = links.get(current);
    }
  }
  return true;
}

function ratioToPercent(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.abs(value) <= 1 ? value * 100 : value;
}

function percentToRatio(value: number) {
  return Number.isFinite(value) ? value / 100 : 0;
}

function multiplierToIncreasePercent(value: number) {
  return (numberFrom(value, 1) - 1) * 100;
}

function increasePercentToMultiplier(value: number) {
  return 1 + (Number.isFinite(value) ? value : 0) / 100;
}

function roundForInput(value: number) {
  return Math.round(value * 1000) / 1000;
}
