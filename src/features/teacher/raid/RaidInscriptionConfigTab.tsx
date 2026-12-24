// RAID_INSCRIPTION_V1_20261118 — 레이드 구성 패널의 「✒ 주문 각인」 탭
// ON/OFF · 난이도(1~10 단계, INSCRIPTION_LEVELS_20261203 + 커스텀, INSCRIPTION_STAGES_20261207) · 제한 시간 · 각인 인원
// · 자동 발동 지점(최대 3개, 지점마다 난이도를 따로 정할 수 있음) · 성공 보상 · 실패(타락) · 선발 방식
// 아래에는 진행 패널(발동·지목), 지난 기록, 리허설, 연습 모드가 이어진다.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { LoadingSpinner } from '@/components/shared/components';
import type { RaidStatus } from '@/lib/rpc/raid_admin_rpc';
import type { RaidInscriptionDifficulty, RaidInscriptionKeySet } from '@/lib/rpc/raid_student_rpc';
import {
  raidInscriptionAdminRpc,
  type RaidInscriptionConfigPayload,
  type RaidInscriptionLevelProfile,
  type RaidInscriptionSelectionMode,
  type RaidInscriptionTeacherConfig,
  type RaidInscriptionTriggerStage,
  type RaidInscriptionTriggerStagePayload,
} from '@/lib/rpc/raid_inscription_admin_rpc';
import { raidV15AdminRpc } from '@/lib/rpc/raid_v15_admin_rpc';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import InscriptionPractice from '@/features/raid/inscription/InscriptionPractice';
import {
  INSCRIPTION_LEVEL_TABLE,
  INSCRIPTION_MAX_LETTERS,
  INSCRIPTION_MIN_LETTERS,
  INSCRIPTION_PRESETS,
  INSCRIPTION_TIME_LIMIT_MS,
  formatSeconds,
  inscriptionDifficultyLabel,
  inscriptionKeySetLabel,
} from '@/features/raid/inscription/inscriptionCore';
import RaidInscriptionLivePanel from './RaidInscriptionLivePanel';
import RaidInscriptionRehearsal, { type InscriptionRehearsalSettings } from './RaidInscriptionRehearsal';

// INSCRIPTION_LEVELS_20261203: 쉬움/보통/어려움 카드 → 난이도 1~10 단계.
// (예전 「예상 성공률」은 실제 학급에서 맞지 않아 표시하지 않는다)
const TIME_MIN_SECONDS = 10;
const TIME_MAX_SECONDS = 60;
const TIME_QUICK_SECONDS = [15, 20, 25, 30];

/** 예전 방식(쉬움/보통/어려움/직접 설정)으로 저장된 설정을 가장 가까운 단계로 보여 준다 */
function legacyLevel(data: RaidInscriptionTeacherConfig): number {
  if (data.difficulty === 'LEVEL' && data.level) return Math.max(1, Math.min(10, Number(data.level)));
  if (data.difficulty === 'EASY') return 1;
  if (data.difficulty === 'NORMAL') return 2;
  if (data.difficulty === 'HARD') return 4;
  const keySet: RaidInscriptionKeySet = data.key_set ?? (data.use_gh ? 'GH' : 'BASE');
  const letters = Number(data.letter_count) || 8;
  let best = INSCRIPTION_LEVEL_TABLE[0];
  for (const row of INSCRIPTION_LEVEL_TABLE) {
    const score = Math.abs(row.letterCount - letters) + (row.keySet === keySet ? 0 : 6);
    const bestScore = Math.abs(best.letterCount - letters) + (best.keySet === keySet ? 0 : 6);
    if (score < bestScore) best = row;
  }
  return best.level;
}

/** 서버가 보내 준 난이도 표(없으면 화면 기본 표에서 글자 수·키만) */
function levelRow(data: RaidInscriptionTeacherConfig, level: number): RaidInscriptionLevelProfile | null {
  return (data.levels ?? []).find((row) => Number(row.level) === level) ?? null;
}
/** 처음 켤 때 권하는 자동 발동 지점(격돌 50%와 겹치지 않게) */
const SUGGESTED_TRIGGERS = [70, 30];

// INSCRIPTION_STAGES_20261207 — 자동 발동 지점마다 고르는 난이도
type StageMode = 'BASE' | 'LEVEL' | 'CUSTOM';
const KEY_SET_OPTIONS: RaidInscriptionKeySet[] = ['BASE', 'GH', 'FULL'];

interface StageForm {
  /** BASE = 위의 기본 난이도를 따름 */
  mode: StageMode;
  level: number;
  letterCount: number;
  keySet: RaidInscriptionKeySet;
  timeLimitSeconds: number;
}

function baseStage(level: number, timeLimitSeconds: number): StageForm {
  const table = INSCRIPTION_LEVEL_TABLE[Math.max(1, Math.min(10, level)) - 1];
  return { mode: 'BASE', level: table.level, letterCount: table.letterCount, keySet: table.keySet, timeLimitSeconds };
}

function stageFromServer(stage: RaidInscriptionTriggerStage, fallback: StageForm): StageForm {
  const isLevel = stage.difficulty === 'LEVEL';
  const level = isLevel ? Math.max(1, Math.min(10, Number(stage.level) || 1)) : fallback.level;
  const table = INSCRIPTION_LEVEL_TABLE[level - 1];
  return {
    mode: isLevel ? 'LEVEL' : 'CUSTOM',
    level,
    letterCount: isLevel ? table.letterCount : Number(stage.letter_count) || fallback.letterCount,
    keySet: isLevel ? table.keySet : (stage.key_set ?? fallback.keySet),
    timeLimitSeconds: Number(stage.time_limit_seconds) || fallback.timeLimitSeconds,
  };
}

/** 화면에서 고치는 값(숫자는 % · 초 단위) */
interface FormState {
  enabled: boolean;
  difficulty: RaidInscriptionDifficulty;
  /** INSCRIPTION_LEVELS_20261203: 난이도 1~10 */
  level: number;
  letterCount: number;
  useGh: boolean;
  keySet: RaidInscriptionKeySet;
  timeLimitSeconds: number;
  playerCount: number;
  autoTriggers: string[];
  /** INSCRIPTION_STAGES_20261207: autoTriggers와 같은 순서의 지점별 난이도 */
  triggerStages: StageForm[];
  bossDamagePercent: string;
  barrierHealPercent: string;
  corruptionCount: number;
  corruptionSeconds: number;
  corruptionLabel: string;
  selectionMode: RaidInscriptionSelectionMode;
}

function formFromConfig(data: RaidInscriptionTeacherConfig): FormState {
  const level = legacyLevel(data);
  const table = INSCRIPTION_LEVEL_TABLE[level - 1];
  const isLevel = data.difficulty === 'LEVEL';
  // INSCRIPTION_STAGES_20261207: 커스텀(직접 정한 글자 수·키)은 그대로 보여 준다
  const isCustom = data.difficulty === 'CUSTOM';
  const keepSaved = isLevel || isCustom;
  const timeLimitSeconds = Number(data.time_limit_seconds) || INSCRIPTION_TIME_LIMIT_MS / 1000;
  const triggers = data.configured ? data.auto_trigger_percents : SUGGESTED_TRIGGERS;
  const fallbackStage = baseStage(level, timeLimitSeconds);
  return {
    enabled: data.enabled,
    difficulty: isCustom ? 'CUSTOM' : 'LEVEL',
    level,
    // 예전 방식 설정이면 화면에는 가까운 단계의 글자 수·키를 보여 준다(저장하면 이 단계로 바뀜)
    letterCount: keepSaved ? Number(data.letter_count) : table.letterCount,
    useGh: keepSaved ? Boolean(data.use_gh) : table.keySet !== 'BASE',
    keySet: keepSaved ? (data.key_set ?? (data.use_gh ? 'GH' : table.keySet)) : table.keySet,
    timeLimitSeconds,
    playerCount: Number(data.player_count),
    autoTriggers: triggers.map(String),
    triggerStages: triggers.map((percent) => {
      const saved = (data.trigger_stages ?? []).find((stage) => Number(stage.percent) === Number(percent));
      return saved ? stageFromServer(saved, fallbackStage) : { ...fallbackStage };
    }),
    bossDamagePercent: String(data.boss_damage_percent),
    barrierHealPercent: String(data.barrier_heal_percent),
    corruptionCount: Number(data.corruption_count),
    corruptionSeconds: Number(data.corruption_seconds),
    corruptionLabel: data.corruption_label || '타락',
    selectionMode: data.selection_mode,
  };
}

function sameForm(a: FormState, b: FormState) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export default function RaidInscriptionConfigTab({ raidId, raidStatus }: { raidId: number; raidStatus: RaidStatus }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['teacher-raid-inscription-config', raidId],
    queryFn: async () => {
      const result = await raidInscriptionAdminRpc.config(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5_000,
    retry: false,
  });
  // INSCRIPTION_STAGES_20261207: 격돌 발동 HP(격돌 탭과 같은 자료)를 받아 겹침 경고에 쓴다
  const clashQuery = useQuery({
    queryKey: ['teacher-raid-clash-config', raidId],
    queryFn: async () => {
      const result = await raidV15AdminRpc.clashConfig(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data;
    },
    staleTime: 5_000,
    retry: false,
  });
  const [form, setForm] = useState<FormState | null>(null);
  /** INSCRIPTION_STAGES_20261207: 리허설에 쓸 난이도(null = 기본 설정, 숫자 = 그 자동 발동 지점) */
  const [rehearsalTarget, setRehearsalTarget] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (query.data) setForm(formFromConfig(query.data));
  }, [query.data]);

  const rehearsalSettings = useMemo<InscriptionRehearsalSettings>(() => {
    const f = form;
    // INSCRIPTION_STAGES_20261207: 자동 발동 지점을 고르면 그 지점의 난이도로 리허설한다
    const stage = f && rehearsalTarget != null ? f.triggerStages[rehearsalTarget] : undefined;
    const useStage = stage != null && stage.mode !== 'BASE';
    const keySet: RaidInscriptionKeySet = useStage ? stage.keySet : (f?.keySet ?? 'BASE');
    return {
      difficulty: useStage ? (stage.mode === 'LEVEL' ? 'LEVEL' : 'CUSTOM') : (f?.difficulty ?? 'LEVEL'),
      level: useStage ? stage.level : (f?.level ?? 1),
      letterCount: useStage ? stage.letterCount : (f?.letterCount ?? 8),
      useGh: keySet !== 'BASE',
      keySet,
      // INSCRIPTION_LEVELS_20261203: 리허설도 선생님이 정한 시간으로
      timeLimitMs: Math.round((useStage ? stage.timeLimitSeconds : (f?.timeLimitSeconds ?? INSCRIPTION_TIME_LIMIT_MS / 1000)) * 1000),
      playerCount: f?.playerCount ?? 8,
      bossDamagePercent: Number(f?.bossDamagePercent ?? 3) || 0,
      barrierHealPercent: Number(f?.barrierHealPercent ?? 15) || 0,
      corruptionCount: Math.min(f?.corruptionCount ?? 2, f?.playerCount ?? 8),
      corruptionSeconds: f?.corruptionSeconds ?? 10,
      corruptionLabel: f?.corruptionLabel || '타락',
    };
  }, [form, rehearsalTarget]);

  if (query.isLoading) {
    return <div className="flex justify-center py-10"><LoadingSpinner /></div>;
  }
  if (query.isError || !query.data || !form) {
    return (
      <div className="mt-5 space-y-5">
        <div className="rounded-card-md border border-red-300/40 bg-red-950/60 p-4 text-sm font-black text-red-100">
          주문 각인 설정을 불러오지 못했습니다. 서버에 주문 각인 SQL이 아직 적용되지 않았을 수 있습니다.
          <div className="mt-1 font-mono text-xs text-red-100">{query.error instanceof Error ? query.error.message : ''}</div>
        </div>
        {/* 리허설·연습은 서버 없이 돌아가므로 서버 적용 전에도 해 볼 수 있게 둔다. */}
        <RaidInscriptionRehearsal settings={rehearsalSettings} />
        <PracticeBox />
      </div>
    );
  }

  const data = query.data;
  const editable = data.editable && (raidStatus === 'DRAFT' || raidStatus === 'LOBBY_OPEN');
  const dirty = !sameForm(form, formFromConfig(data)) || !data.configured || (data.difficulty !== 'LEVEL' && data.difficulty !== 'CUSTOM');
  // INSCRIPTION_STAGES_20261207: 서버가 지점별 난이도·커스텀 80글자를 지원하는지
  const supportsStages = Array.isArray(data.trigger_stages);
  const maxLetters = Math.max(INSCRIPTION_MIN_LETTERS, Number(data.max_letter_count ?? 40));
  const update = (patch: Partial<FormState>) => setForm((current) => (current ? { ...current, ...patch } : current));

  // INSCRIPTION_LEVELS_20261203: 단계를 고르면 글자 수·키와 그 단계의 기본 보상·타락 값으로 채운다
  // (제한 시간은 그대로 두고, 보상·타락은 이후 자유롭게 고칠 수 있음)
  const chooseLevel = (level: number) => {
    const table = INSCRIPTION_LEVEL_TABLE[level - 1];
    const row = levelRow(data, level);
    update({
      difficulty: 'LEVEL',
      level,
      letterCount: table.letterCount,
      keySet: table.keySet,
      useGh: table.keySet !== 'BASE',
      ...(row
        ? {
            bossDamagePercent: String(Math.round(Number(row.boss_damage_ratio) * 1000) / 10),
            barrierHealPercent: String(Math.round(Number(row.barrier_heal_ratio) * 1000) / 10),
            corruptionCount: Math.min(Number(row.corruption_count), form.playerCount),
            corruptionSeconds: Number(row.corruption_seconds),
          }
        : {}),
    });
  };
  const timeOk = Number.isInteger(form.timeLimitSeconds) && form.timeLimitSeconds >= TIME_MIN_SECONDS && form.timeLimitSeconds <= TIME_MAX_SECONDS;
  // INSCRIPTION_STAGES_20261207: 커스텀 = 글자 수·키 종류를 직접 정함(지금 고른 단계의 값에서 시작)
  const chooseCustom = () => update({ difficulty: 'CUSTOM' });
  const lettersOk = (value: number) => Number.isInteger(value) && value >= INSCRIPTION_MIN_LETTERS && value <= maxLetters;
  const secondsOk = (value: number) => Number.isInteger(value) && value >= TIME_MIN_SECONDS && value <= TIME_MAX_SECONDS;
  const customOk = form.difficulty !== 'CUSTOM' || lettersOk(form.letterCount);
  const stageOk = (stage: StageForm) => stage.mode === 'BASE' || (secondsOk(stage.timeLimitSeconds) && (stage.mode !== 'CUSTOM' || lettersOk(stage.letterCount)));
  const stagesOk = !supportsStages || form.triggerStages.every(stageOk);
  const updateStage = (index: number, patch: Partial<StageForm>) =>
    update({ triggerStages: form.triggerStages.map((stage, i) => (i === index ? { ...stage, ...patch } : stage)) });
  /** 기본 난이도 따름 / 커스텀(지금 값에서 시작) */
  const chooseStageMode = (index: number, mode: 'BASE' | 'CUSTOM') => updateStage(index, { mode });
  /** 난이도 1~10: 글자 수·키는 단계표 값 */
  const chooseStageLevel = (index: number, level: number) => {
    const table = INSCRIPTION_LEVEL_TABLE[Math.max(1, Math.min(10, level)) - 1];
    updateStage(index, { mode: 'LEVEL', level: table.level, letterCount: table.letterCount, keySet: table.keySet });
  };
  const stageSummary = (stage: StageForm) => {
    const letters = stage.mode === 'BASE' ? form.letterCount : stage.letterCount;
    const keySet = stage.mode === 'BASE' ? form.keySet : stage.keySet;
    const seconds = stage.mode === 'BASE' ? form.timeLimitSeconds : stage.timeLimitSeconds;
    return `${letters}글자 · ${inscriptionKeySetLabel(keySet)} · ${seconds || '?'}초${seconds > 0 ? ` (1글자당 약 ${formatSeconds((seconds * 1000) / Math.max(1, letters), 2)}초)` : ''}`;
  };
  const stageLabel = (stage: StageForm) => (stage.mode === 'BASE' ? '기본 난이도' : stage.mode === 'LEVEL' ? `난이도 ${stage.level}` : `커스텀 ${stage.letterCount}글자`);

  const triggerNumbers = form.autoTriggers.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0);
  // INSCRIPTION_STAGES_20261207: 격돌 발동 HP(격돌이 꺼져 있으면 경고 없음, 못 읽으면 예전처럼 50%)
  const clashPercent: number | null = clashQuery.data
    ? (clashQuery.data.enabled ? Number(clashQuery.data.trigger_percent ?? 50) : null)
    : 50;
  const nearClash = clashPercent == null ? [] : triggerNumbers.filter((value) => Math.abs(value - clashPercent) <= 5);
  const badTrigger = form.autoTriggers.some((value) => {
    const n = Number(value);
    return value.trim() === '' || !Number.isInteger(n) || n < 1 || n > 99;
  });
  const duplicateTrigger = new Set(triggerNumbers).size !== triggerNumbers.length;

  const save = async () => {
    if (badTrigger) {
      setMessage({ tone: 'error', text: '자동 발동 지점은 1~99 사이의 정수(%)로 입력해 주세요.' });
      return;
    }
    if (duplicateTrigger) {
      setMessage({ tone: 'error', text: '같은 자동 발동 지점이 두 번 들어 있습니다.' });
      return;
    }
    if (!timeOk) {
      setMessage({ tone: 'error', text: `제한 시간은 ${TIME_MIN_SECONDS}~${TIME_MAX_SECONDS}초 사이의 정수로 입력해 주세요.` });
      return;
    }
    if (!customOk) {
      setMessage({ tone: 'error', text: `커스텀 글자 수는 ${INSCRIPTION_MIN_LETTERS}~${maxLetters} 사이의 정수로 입력해 주세요.` });
      return;
    }
    if (!stagesOk) {
      setMessage({ tone: 'error', text: `지점별 난이도를 확인해 주세요 (글자 수 ${INSCRIPTION_MIN_LETTERS}~${maxLetters} · 제한 시간 ${TIME_MIN_SECONDS}~${TIME_MAX_SECONDS}초).` });
      return;
    }
    // INSCRIPTION_STAGES_20261207: 기본 난이도를 따르는 지점은 보내지 않는다
    const stagePayload: RaidInscriptionTriggerStagePayload[] = form.autoTriggers
      .map((value, index) => ({ percent: Number(value), stage: form.triggerStages[index] }))
      .filter((item): item is { percent: number; stage: StageForm } => item.stage != null && item.stage.mode !== 'BASE')
      .map(({ percent, stage }) => (stage.mode === 'LEVEL'
        ? { percent, difficulty: 'LEVEL' as const, level: stage.level, time_limit_seconds: stage.timeLimitSeconds }
        : { percent, difficulty: 'CUSTOM' as const, letter_count: stage.letterCount, key_set: stage.keySet, time_limit_seconds: stage.timeLimitSeconds }));
    setSaving(true);
    setMessage(null);
    const payload: RaidInscriptionConfigPayload = {
      enabled: form.enabled,
      // INSCRIPTION_LEVELS_20261203: 난이도 단계 + 선생님이 정한 제한 시간
      // INSCRIPTION_STAGES_20261207: 커스텀이면 글자 수·키 종류를 직접 보낸다
      ...(form.difficulty === 'CUSTOM'
        ? { difficulty: 'CUSTOM' as const, letter_count: form.letterCount, key_set: form.keySet, use_gh: form.keySet !== 'BASE' }
        : { difficulty: 'LEVEL' as const, level: form.level }),
      time_limit_seconds: form.timeLimitSeconds,
      player_count: form.playerCount,
      auto_trigger_percents: triggerNumbers,
      ...(supportsStages ? { trigger_stages: stagePayload } : {}),
      boss_damage_percent: Number(form.bossDamagePercent),
      barrier_heal_percent: Number(form.barrierHealPercent),
      corruption_count: form.corruptionCount,
      corruption_seconds: form.corruptionSeconds,
      corruption_label: form.corruptionLabel.trim() || '타락',
      selection_mode: form.selectionMode,
    };
    const result = await raidInscriptionAdminRpc.saveConfig(supabase, raidId, payload);
    setSaving(false);
    if (result.success === false) {
      setMessage({ tone: 'error', text: result.error });
      return;
    }
    queryClient.setQueryData(['teacher-raid-inscription-config', raidId], result.data);
    void queryClient.invalidateQueries({ queryKey: ['teacher-raid-inscription-pick', raidId] });
    const baseLabel = form.difficulty === 'CUSTOM' ? `커스텀 ${form.letterCount}글자` : `난이도 ${form.level}`;
    const stageNote = stagePayload.length > 0 ? ` · 지점별 난이도 ${stagePayload.length}곳` : '';
    setMessage({ tone: 'ok', text: form.enabled ? `주문 각인을 켰습니다 (${baseLabel} · ${form.timeLimitSeconds}초 · 각인자 ${form.playerCount}명${stageNote}).` : '설정을 저장했습니다 (주문 각인 꺼짐).' });
  };

  const fieldCls = 'h-9 rounded-card-md border border-white/15 bg-black/40 px-2 text-sm font-black text-white disabled:opacity-60';

  return (
    <div className="mt-5 space-y-5">
      <div className="rounded-card-lg border border-violet-300/30 bg-violet-950/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-base font-black text-violet-100">✒ 주문 각인(INSCRIPTION)</div>
            <p className="mt-1 text-sm font-bold leading-6 text-white">
              보스 HP가 정한 지점에 닿으면 전투가 멈추고, 지원한 학생 중 {form.playerCount}명이 화면의 알파벳을 제한 시간 안에 키보드로 순서대로 칩니다.
              틀리면 새 주문이 나오고, <b>각인자 전원</b>이 시간 안에 하나씩 완성하면 성공입니다.
            </p>
          </div>
          {!editable && (
            <span className="rounded-full border border-amber-300/40 bg-amber-500/10 px-3 py-1.5 text-xs font-black text-amber-100">🔒 전투 시작 후에는 바꿀 수 없습니다 (선발 방식은 아래 진행 패널에서 바꿀 수 있어요)</span>
          )}
        </div>

        <label className={cn('mt-4 flex items-center gap-3 text-base font-black', editable ? 'text-white' : 'text-amber-100')}>
          <input type="checkbox" className="h-5 w-5 accent-violet-400" checked={form.enabled} disabled={!editable}
            onChange={(event) => update({ enabled: event.target.checked })} />
          이 레이드에서 주문 각인 사용
        </label>

        {/* 난이도 — INSCRIPTION_LEVELS_20261203: 1~10 단계(예전 「어려움」 = 난이도 4) */}
        <div className="mt-4">
          <div className="text-sm font-black text-violet-100">
            {supportsStages ? '기본 난이도' : '난이도'} <span className="ml-1 rounded-full border border-violet-200/50 bg-violet-500/20 px-2 py-0.5 text-white">{form.difficulty === 'CUSTOM' ? '커스텀' : `${form.level}단계`}</span>
            <span className="ml-2 text-xs font-bold text-violet-200">글자 수와 키 종류로만 어려워집니다 · 예전 「어려움」 = 난이도 4 · 7단계부터 알파벳 26자 전체{supportsStages ? ' · 아래 자동 발동 지점마다 따로 정할 수도 있어요' : ''}</span>
          </div>
          <div className={cn('mt-2 grid grid-cols-2 gap-2', supportsStages ? 'sm:grid-cols-4 lg:grid-cols-6' : 'sm:grid-cols-5')}>
            {INSCRIPTION_LEVEL_TABLE.map((row) => {
              const selected = form.difficulty !== 'CUSTOM' && form.level === row.level;
              const full = row.keySet === 'FULL';
              return (
                <button
                  key={row.level}
                  type="button"
                  disabled={!editable}
                  onClick={() => chooseLevel(row.level)}
                  aria-pressed={selected}
                  className={cn(
                    'rounded-card-md border p-2.5 text-left transition',
                    selected ? 'border-violet-300 bg-violet-500/25' : full ? 'border-rose-300/25 bg-rose-950/20 hover:bg-white/5' : 'border-white/15 bg-black/30 hover:bg-white/5',
                    !editable && 'cursor-not-allowed',
                  )}
                >
                  <div className={cn('text-base font-black', selected ? 'text-yellow-100' : 'text-white')}>난이도 {row.level}</div>
                  <div className="mt-0.5 text-xs font-bold text-violet-100">{row.letterCount}글자</div>
                  <div className={cn('text-[11px] font-bold', full ? 'text-rose-200' : 'text-violet-200/80')}>{inscriptionKeySetLabel(row.keySet)}</div>
                </button>
              );
            })}
            {/* INSCRIPTION_STAGES_20261207: 난이도 10 옆의 커스텀(글자 수·키 종류 직접) */}
            {supportsStages && (
              <button
                type="button"
                disabled={!editable}
                onClick={chooseCustom}
                aria-pressed={form.difficulty === 'CUSTOM'}
                className={cn(
                  'rounded-card-md border border-dashed p-2.5 text-left transition',
                  form.difficulty === 'CUSTOM' ? 'border-amber-200 bg-amber-500/20' : 'border-amber-300/40 bg-amber-950/20 hover:bg-white/5',
                  !editable && 'cursor-not-allowed',
                )}
              >
                <div className={cn('text-base font-black', form.difficulty === 'CUSTOM' ? 'text-yellow-100' : 'text-amber-100')}>커스텀</div>
                <div className="mt-0.5 text-xs font-bold text-amber-100">{form.difficulty === 'CUSTOM' ? `${form.letterCount}글자` : '직접 정하기'}</div>
                <div className="text-[11px] font-bold text-amber-200/80">{form.difficulty === 'CUSTOM' ? inscriptionKeySetLabel(form.keySet) : `최대 ${maxLetters}글자`}</div>
              </button>
            )}
          </div>
          {form.difficulty === 'CUSTOM' && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-card-md border border-amber-300/30 bg-amber-950/25 px-3 py-2 text-sm font-black text-amber-50">
              <label className="flex items-center gap-1.5">글자 수
                <input type="number" min={INSCRIPTION_MIN_LETTERS} max={maxLetters} step={1} className={cn(fieldCls, 'w-20', !customOk && 'border-red-300/70')} disabled={!editable}
                  value={form.letterCount} onChange={(event) => update({ letterCount: Number(event.target.value) })} />
              </label>
              <label className="flex items-center gap-1.5">키 종류
                <select className={fieldCls} disabled={!editable} value={form.keySet}
                  onChange={(event) => { const keySet = event.target.value as RaidInscriptionKeySet; update({ keySet, useGh: keySet !== 'BASE' }); }}>
                  {KEY_SET_OPTIONS.map((keySet) => <option key={keySet} value={keySet}>{inscriptionKeySetLabel(keySet)}</option>)}
                </select>
              </label>
              <span className="text-xs font-bold text-amber-200">{INSCRIPTION_MIN_LETTERS}~{maxLetters}글자 · 제한 시간은 아래에서 정해요</span>
            </div>
          )}
          {data.configured && data.difficulty !== 'LEVEL' && data.difficulty !== 'CUSTOM' && (
            <div className="mt-2 rounded-card-md border border-amber-300/30 bg-amber-500/10 px-3 py-2 text-xs font-black text-amber-100">
              이 레이드는 예전 방식({inscriptionDifficultyLabel(data.difficulty)} · {data.letter_count}글자)으로 저장돼 있어요. 가장 가까운 난이도 {form.level}로 보여 주고 있으며, 저장하면 이 단계로 바뀝니다.
            </div>
          )}
        </div>

        {/* 제한 시간 — 선생님이 정함(난이도와 따로) */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-black text-violet-50">
          <span className="text-violet-100">제한 시간</span>
          <input
            type="number"
            min={TIME_MIN_SECONDS}
            max={TIME_MAX_SECONDS}
            step={1}
            className={cn(fieldCls, 'w-20', !timeOk && 'border-red-300/70')}
            disabled={!editable}
            value={form.timeLimitSeconds}
            onChange={(event) => update({ timeLimitSeconds: Number(event.target.value) })}
          />
          초
          {TIME_QUICK_SECONDS.map((sec) => (
            <button
              key={sec}
              type="button"
              disabled={!editable}
              onClick={() => update({ timeLimitSeconds: sec })}
              className={cn(
                'h-8 rounded-card-md border px-2 text-xs font-black transition',
                form.timeLimitSeconds === sec ? 'border-violet-300 bg-violet-500/30 text-white' : 'border-white/15 bg-black/30 text-violet-100 hover:bg-white/5',
                !editable && 'cursor-not-allowed opacity-70',
              )}
            >
              {sec}초
            </button>
          ))}
          <span className="text-xs font-bold text-violet-200">
            {TIME_MIN_SECONDS}~{TIME_MAX_SECONDS}초 · 이번 설정: {form.letterCount}글자를 {form.timeLimitSeconds || '?'}초 안에
            {form.timeLimitSeconds > 0 ? ` (1글자당 약 ${formatSeconds((form.timeLimitSeconds * 1000) / Math.max(1, form.letterCount), 2)}초)` : ''}
          </span>
        </div>

        {/* 각인 인원 */}
        <div className="mt-4">
          <div className="text-sm font-black text-violet-100">
            각인 인원 <span className="ml-1 rounded-full border border-violet-200/50 bg-violet-500/20 px-2 py-0.5 text-white">{form.playerCount}명</span>
            <span className="ml-2 text-xs font-bold text-violet-200">지원자가 이 인원보다 적으면 바로 실패 (타락은 참가자 전체 중 무작위)</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((count) => (
              <button
                key={count}
                type="button"
                disabled={!editable}
                onClick={() => update({ playerCount: count, corruptionCount: Math.min(form.corruptionCount, count) })}
                aria-pressed={form.playerCount === count}
                className={cn(
                  'h-9 min-w-9 rounded-card-md border px-2 text-sm font-black transition',
                  form.playerCount === count ? 'border-violet-300 bg-violet-500/30 text-white' : 'border-white/15 bg-black/30 text-violet-100 hover:bg-white/5',
                  !editable && 'cursor-not-allowed opacity-70',
                )}
              >
                {count}
              </button>
            ))}
          </div>
        </div>

        {/* 자동 발동 지점 */}
        <div className="mt-4">
          <div className="text-sm font-black text-violet-100">
            자동 발동 지점 (보스 HP %, 최대 3개)
            <span className="ml-2 text-xs font-bold text-violet-200">HP가 이 값 아래로 내려가면 한 번씩 발동 · 비워 두면 선생님 버튼으로만 발동</span>
          </div>
          {/* INSCRIPTION_STAGES_20261207: 지점마다 난이도(기본 난이도 / 난이도 1~10 / 커스텀)를 따로 정할 수 있다 */}
          <div className={cn('mt-2 flex gap-2', supportsStages ? 'flex-col items-stretch' : 'flex-wrap items-center')}>
            {form.autoTriggers.map((value, index) => {
              const stage = form.triggerStages[index] ?? baseStage(form.level, form.timeLimitSeconds);
              const ok = stageOk(stage);
              return (
                <div key={index} className={cn('flex flex-wrap items-center gap-2 rounded-card-md border bg-black/30 px-2 py-1.5', ok ? 'border-white/15' : 'border-red-300/60')}>
                  <span className="flex items-center gap-1">
                    <span className="text-xs font-black text-violet-200">HP</span>
                    <input type="number" min={1} max={99} className={cn(fieldCls, 'h-8 w-16')} disabled={!editable} value={value}
                      onChange={(event) => update({ autoTriggers: form.autoTriggers.map((item, i) => (i === index ? event.target.value : item)) })} />
                    <span className="text-xs font-black text-violet-200">%</span>
                  </span>
                  {supportsStages && (
                    <>
                      <select className={cn(fieldCls, 'h-8')} disabled={!editable} value={stage.mode === 'LEVEL' ? `L${stage.level}` : stage.mode}
                        onChange={(event) => {
                          const next = event.target.value;
                          if (next === 'BASE' || next === 'CUSTOM') chooseStageMode(index, next);
                          else chooseStageLevel(index, Number(next.slice(1)));
                        }}>
                        <option value="BASE">기본 난이도 따름</option>
                        {INSCRIPTION_LEVEL_TABLE.map((row) => <option key={row.level} value={`L${row.level}`}>난이도 {row.level} ({row.letterCount}글자)</option>)}
                        <option value="CUSTOM">커스텀</option>
                      </select>
                      {stage.mode === 'CUSTOM' && (
                        <>
                          <label className="flex items-center gap-1 text-xs font-black text-amber-100">글자
                            <input type="number" min={INSCRIPTION_MIN_LETTERS} max={maxLetters} step={1} className={cn(fieldCls, 'h-8 w-16', !lettersOk(stage.letterCount) && 'border-red-300/70')} disabled={!editable}
                              value={stage.letterCount} onChange={(event) => updateStage(index, { letterCount: Number(event.target.value) })} />
                          </label>
                          <select className={cn(fieldCls, 'h-8')} disabled={!editable} value={stage.keySet}
                            onChange={(event) => updateStage(index, { keySet: event.target.value as RaidInscriptionKeySet })}>
                            {KEY_SET_OPTIONS.map((keySet) => <option key={keySet} value={keySet}>{inscriptionKeySetLabel(keySet)}</option>)}
                          </select>
                        </>
                      )}
                      {stage.mode !== 'BASE' && (
                        <label className="flex items-center gap-1 text-xs font-black text-violet-100">시간
                          <input type="number" min={TIME_MIN_SECONDS} max={TIME_MAX_SECONDS} step={1} className={cn(fieldCls, 'h-8 w-16', !secondsOk(stage.timeLimitSeconds) && 'border-red-300/70')} disabled={!editable}
                            value={stage.timeLimitSeconds} onChange={(event) => updateStage(index, { timeLimitSeconds: Number(event.target.value) })} />초
                        </label>
                      )}
                      <span className={cn('text-[11px] font-bold', stage.mode === 'BASE' ? 'text-violet-200/80' : 'text-yellow-100')}>{stageSummary(stage)}</span>
                    </>
                  )}
                  {editable && (
                    <button type="button" className="ml-auto text-xs font-black text-red-200"
                      onClick={() => {
                        update({ autoTriggers: form.autoTriggers.filter((_, i) => i !== index), triggerStages: form.triggerStages.filter((_, i) => i !== index) });
                        setRehearsalTarget(null);
                      }}>삭제</button>
                  )}
                </div>
              );
            })}
            {editable && form.autoTriggers.length < 3 && (
              <button type="button" className="self-start rounded-card-md border border-violet-300/40 bg-violet-500/15 px-3 py-1.5 text-xs font-black text-violet-50"
                onClick={() => update({ autoTriggers: [...form.autoTriggers, ''], triggerStages: [...form.triggerStages, baseStage(form.level, form.timeLimitSeconds)] })}>
                + 지점 추가
              </button>
            )}
            {form.autoTriggers.length === 0 && <span className="text-xs font-bold text-violet-200">자동 발동 없음</span>}
          </div>
          {supportsStages && form.autoTriggers.length > 0 && (
            <div className="mt-1 text-[11px] font-bold text-violet-200">
              지점별 난이도는 그 지점에서 자동으로 발동할 때만 쓰여요. 선생님 버튼으로 발동하면 위의 기본 난이도로 진행합니다. 보상·타락 값은 모든 지점이 같아요.
            </div>
          )}
          {nearClash.length > 0 && (
            <div className="mt-2 rounded-card-md border border-amber-300/50 bg-amber-950/55 px-3 py-2 text-xs font-black text-amber-100">
              ⚠ 격돌(HP {clashPercent}%)과 가까운 지점이 있습니다({nearClash.map((v) => `${v}%`).join(', ')}). 겹치면 격돌이 끝난 뒤에 주문 각인이 시작돼요. 조금 떨어뜨리는 것을 권장합니다.
            </div>
          )}
          {!data.configured && <div className="mt-1 text-[11px] font-bold text-violet-200">처음이라 권장 지점(70%, 30%)을 미리 넣어 두었어요. 저장해야 적용됩니다.</div>}
        </div>

        {/* 성공 · 실패 */}
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-card-md border border-yellow-300/40 bg-yellow-500/10 p-3">
            <div className="text-sm font-black text-yellow-50">성공 보상 (각인자 전원 완성)</div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm font-black text-yellow-50">
              <label className="flex items-center gap-1.5">보스 피해 <input type="number" min={0} max={15} step={0.5} className={cn(fieldCls, 'w-20')} disabled={!editable}
                value={form.bossDamagePercent} onChange={(event) => update({ bossDamagePercent: event.target.value })} />% <span className="text-[11px] text-yellow-100/80">(최대 체력 기준, 0~15)</span></label>
              <label className="flex items-center gap-1.5">공명방벽 회복 <input type="number" min={0} max={50} step={1} className={cn(fieldCls, 'w-20')} disabled={!editable}
                value={form.barrierHealPercent} onChange={(event) => update({ barrierHealPercent: event.target.value })} />% <span className="text-[11px] text-yellow-100/80">(0~50)</span></label>
            </div>
            <div className="mt-1 text-[11px] font-bold text-yellow-100/80">보스 피해는 각인자들의 누적 대미지에 똑같이 나눠 들어갑니다. 격돌 발동 선(HP {clashPercent ?? 50}%)을 넘지 않게 자동으로 줄여요.</div>
          </div>
          <div className="rounded-card-md border border-violet-300/40 bg-violet-500/10 p-3">
            <div className="text-sm font-black text-violet-50">실패 시 「{form.corruptionLabel || '타락'}」</div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm font-black text-violet-50">
              <label className="flex items-center gap-1.5">인원
                <select className={fieldCls} disabled={!editable} value={form.corruptionCount} onChange={(event) => update({ corruptionCount: Number(event.target.value) })}>
                  {Array.from({ length: form.playerCount }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}명</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1.5">시간
                <input type="number" min={5} max={30} step={1} className={cn(fieldCls, 'w-16')} disabled={!editable} value={form.corruptionSeconds}
                  onChange={(event) => update({ corruptionSeconds: Number(event.target.value) })} />초
              </label>
              <label className="flex items-center gap-1.5">표시 이름
                <input type="text" maxLength={6} className={cn(fieldCls, 'w-24')} disabled={!editable} value={form.corruptionLabel}
                  onChange={(event) => update({ corruptionLabel: event.target.value })} />
              </label>
            </div>
            <div className="mt-1 text-[11px] font-bold text-violet-100/80">걸린 학생의 공격은 그 시간 동안 대미지만큼 보스 HP를 회복시킵니다. 회복량은 선생님 화면에서만 보여요.</div>
          </div>
        </div>

        {/* 선발 방식 */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-black text-violet-100">
          각인자 선발
          {([
            ['RANDOM', '🎲 무작위 추첨'],
            ['TEACHER', '🧑‍🏫 선생님이 선택'],
          ] as const).map(([value, label]) => (
            <button key={value} type="button" disabled={!editable} onClick={() => update({ selectionMode: value })} aria-pressed={form.selectionMode === value}
              className={cn('rounded-card-md border px-3 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-60',
                form.selectionMode === value ? 'border-violet-200 bg-violet-500/30 text-white' : 'border-white/15 bg-black/25 text-violet-100')}>
              {label}
            </button>
          ))}
          <span className="text-xs font-bold text-violet-200">학생·중계 화면에는 어떤 방식인지 나타나지 않습니다.</span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void save()}
            disabled={!editable || !dirty || saving}
            className="rounded-card-md border border-violet-300/50 bg-violet-500/25 px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? '저장 중…' : '주문 각인 설정 저장'}
          </button>
          {message && <span className={cn('text-sm font-black', message.tone === 'ok' ? 'text-emerald-200' : 'text-red-200')}>{message.text}</span>}
        </div>
      </div>

      <RaidInscriptionLivePanel raidId={raidId} raidStatus={raidStatus} />

      <RaidInscriptionHistory raidId={raidId} />

      {/* INSCRIPTION_STAGES_20261207: 리허설할 난이도 고르기(지점별 난이도가 있을 때) */}
      {supportsStages && form.triggerStages.some((stage) => stage.mode !== 'BASE') && (
        <div className="flex flex-wrap items-center gap-2 rounded-card-md border border-violet-300/25 bg-black/25 px-3 py-2 text-xs font-black text-violet-100">
          리허설 난이도
          <button type="button" onClick={() => setRehearsalTarget(null)} aria-pressed={rehearsalTarget == null}
            className={cn('rounded-card-md border px-2.5 py-1', rehearsalTarget == null ? 'border-violet-200 bg-violet-500/30 text-white' : 'border-white/15 bg-black/25')}>
            기본 난이도
          </button>
          {form.autoTriggers.map((value, index) => {
            const stage = form.triggerStages[index];
            if (!stage || stage.mode === 'BASE') return null;
            return (
              <button key={index} type="button" onClick={() => setRehearsalTarget(index)} aria-pressed={rehearsalTarget === index}
                className={cn('rounded-card-md border px-2.5 py-1', rehearsalTarget === index ? 'border-violet-200 bg-violet-500/30 text-white' : 'border-white/15 bg-black/25')}>
                HP {value || '?'}% · {stageLabel(stage)}
              </button>
            );
          })}
        </div>
      )}

      <RaidInscriptionRehearsal settings={rehearsalSettings} />

      <PracticeBox />
    </div>
  );
}

/** 이 레이드의 지난 주문 각인 기록 */
function RaidInscriptionHistory({ raidId }: { raidId: number }) {
  const query = useQuery({
    queryKey: ['teacher-raid-inscription-history', raidId],
    queryFn: async () => {
      const result = await raidInscriptionAdminRpc.history(supabase, raidId);
      if (result.success === false) throw new Error(result.error);
      return result.data.sessions;
    },
    retry: false,
  });
  const sessions = query.data ?? [];
  if (sessions.length === 0) return null;
  return (
    <div className="rounded-card-lg border border-white/12 bg-black/25 p-4">
      <div className="text-base font-black text-white">📜 이 레이드의 주문 각인 기록</div>
      <div className="mt-2 space-y-2">
        {sessions.map((session) => {
          const heal = session.corruptions.reduce((sum, item) => sum + Number(item.healed_amount ?? 0), 0);
          return (
            <div key={session.id} className="rounded-card-md border border-white/10 bg-black/25 px-3 py-2 text-xs font-bold text-violet-50">
              <div className="text-sm font-black text-white">
                {session.seq_no}번째 · {session.trigger_source === 'AUTO' ? `자동(HP ${session.trigger_percent ?? '?'}%)` : '선생님 발동'} ·{' '}
                {session.phase === 'CANCELLED' ? '취소' : session.outcome === 'SUCCESS' ? <span className="text-yellow-100">성공</span> : session.outcome === 'FAILED' ? <span className="text-violet-200">실패</span> : session.phase}
                <span className="ml-2 text-xs font-bold text-violet-200">{inscriptionDifficultyLabel(session.difficulty, session.level)} · {session.letter_count}글자 · {formatSeconds(session.time_limit_ms, 0)}초</span>
              </div>
              {session.players.length > 0 && (
                <div className="mt-1">
                  각인자: {session.players.map((p) => `${p.student_name}${p.completed ? `(${formatSeconds(p.completed_ms ?? 0)}초)` : '(미완성)'}${p.mistakes ? `·오타${p.mistakes}` : ''}`).join(', ')}
                </div>
              )}
              {session.outcome === 'SUCCESS' && (
                <div className="mt-0.5">보스 피해 {Number(session.boss_damage ?? 0).toLocaleString('ko-KR')} · 공명방벽 +{Number(session.barrier_heal ?? 0).toLocaleString('ko-KR')}</div>
              )}
              {session.corruptions.length > 0 && (
                <div className="mt-0.5">😈 타락: {session.corruptions.map((c) => `${c.student_name} +${Number(c.healed_amount ?? 0).toLocaleString('ko-KR')}`).join(', ')} · 보스 회복 합계 {heal.toLocaleString('ko-KR')}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 학생 연습장과 같은 연습 화면(선생님 PC에서 바로 해 보기 · 학생 시범용) */
function PracticeBox() {
  return (
    <div className="rounded-card-lg border border-violet-300/30 bg-[#0d0b1c] p-4">
      <div className="text-base font-black text-violet-100">🎯 연습 모드 (실전 영향 없음)</div>
      <div className="mt-1 mb-4 text-sm font-bold text-white">
        학생들이 레이드 로비에서 보는 「✒ 주문 각인 연습」과 같은 화면입니다(로비가 열려 있을 때만 학생에게 보여요). 난이도별로 직접 쳐 보면서 감을 잡아 보세요.
      </div>
      <InscriptionPractice presets={INSCRIPTION_PRESETS} />
    </div>
  );
}
