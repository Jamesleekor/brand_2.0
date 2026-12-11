// RAID_SCENE_CINEMATICS_V1_20261205
// 교사용 「시네마틱 연출」 편집 탭.
// "어떤 순간에 → 어떤 영상·음성·자막을 순서대로" 재생할지 정하고, 레이드 metadata에 저장한다.
// 어떤 보스에도 쓸 수 있는 범용 설정이라, 새 스페셜 보스가 나와도 코드 수정 없이 여기서 등록하면 된다.
import { useEffect, useMemo, useState } from 'react';

import { raidAdminRpc, type RaidStatus } from '@/lib/rpc/raid_admin_rpc';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import {
  RAID_SCENE_EVENTS,
  RAID_SCENE_EVENT_LABELS,
  RAID_SCENE_KNOWN_PATTERN_TYPES,
  RAID_SCENE_MAX_CUES,
  RAID_SCENE_MAX_STEPS,
  emptyRaidSceneCue,
  emptyRaidSceneStep,
  isRaidSceneFullscreen,
  isValidRaidSceneMediaInput,
  mergeRaidSceneCinematicsMetadata,
  normalizeRaidSceneCinematics,
  readRaidSceneCinematics,
  type RaidSceneCue,
  raidSceneEventUsesPattern,
  type RaidSceneEvent,
  type RaidSceneStep,
} from '@/features/raid/scene/raidSceneCinematics';
import { RaidScenePlayer } from '@/features/raid/scene/RaidScenePlayer';

const PATTERN_CUSTOM = '__CUSTOM__';

function inputClass(invalid = false) {
  return cn(
    'w-full min-w-0 rounded-md border bg-bg-deep px-2.5 py-1.5 text-xs font-bold text-white outline-none transition placeholder:text-amber-100/40 focus:border-cyan-300/70 disabled:cursor-not-allowed disabled:opacity-60',
    invalid ? 'border-red-400/80' : 'border-line',
  );
}

function smallButton(tone: 'cyan' | 'gold' | 'red' | 'plain' = 'plain') {
  return cn(
    'whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-black transition disabled:cursor-not-allowed disabled:opacity-50',
    tone === 'cyan' && 'border-cyan-300/50 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/20',
    tone === 'gold' && 'border-gold/60 bg-gold/15 text-yellow-100 hover:bg-gold/25',
    tone === 'red' && 'border-red-300/50 bg-red-500/10 text-red-100 hover:bg-red-500/20',
    tone === 'plain' && 'border-line bg-bg-deep text-white hover:border-cyan-300/50',
  );
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function stepInvalid(step: RaidSceneStep) {
  return {
    video: !isValidRaidSceneMediaInput(step.video_url, 'video'),
    voice: !isValidRaidSceneMediaInput(step.voice_url, 'voice'),
  };
}

export default function RaidSceneCinematicEditor({
  raidId,
  raidStatus,
  raidMetadata,
  phaseNumbers,
  onSaved,
}: {
  raidId: number;
  raidStatus: RaidStatus;
  raidMetadata: Record<string, unknown>;
  phaseNumbers: number[];
  onSaved: () => void;
}) {
  const editable = raidStatus === 'DRAFT' || raidStatus === 'LOBBY_OPEN';
  const savedConfig = useMemo(() => readRaidSceneCinematics(raidMetadata), [raidMetadata]);
  const [cues, setCues] = useState<RaidSceneCue[]>(savedConfig.cues);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [preview, setPreview] = useState<{ key: number; cue: RaidSceneCue } | null>(null);
  const [customPattern, setCustomPattern] = useState<Record<string, boolean>>({});

  // 저장된 값이 바뀌면 (다른 레이드 선택·저장 후 다시 불러오기) 편집 내용을 맞춘다. 편집 중이면 덮어쓰지 않는다.
  useEffect(() => {
    if (dirty) return;
    setCues(savedConfig.cues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedConfig]);

  const phaseOptions = useMemo(() => {
    const set = new Set<number>([1, 2, 3, ...phaseNumbers.filter((n) => Number.isFinite(n) && n > 0)]);
    return [...set].sort((a, b) => a - b);
  }, [phaseNumbers]);

  const hasInvalid = cues.some((cue) => cue.steps.some((step) => {
    const bad = stepInvalid(step);
    return bad.video || bad.voice;
  }));

  const update = (next: RaidSceneCue[]) => {
    setCues(next);
    setDirty(true);
    setMessage(null);
  };
  const patchCue = (id: string, patch: Partial<RaidSceneCue>) => {
    update(cues.map((cue) => (cue.id === id ? { ...cue, ...patch } : cue)));
  };
  const patchStep = (id: string, index: number, patch: Partial<RaidSceneStep>) => {
    update(cues.map((cue) => (
      cue.id === id
        ? { ...cue, steps: cue.steps.map((step, i) => (i === index ? { ...step, ...patch } : step)) }
        : cue
    )));
  };

  const save = async () => {
    if (!editable || saving || hasInvalid) return;
    setSaving(true);
    setMessage(null);
    const config = normalizeRaidSceneCinematics({ version: 1, cues });
    const result = await raidAdminRpc.updateMetadata(supabase, raidId, mergeRaidSceneCinematicsMetadata(raidMetadata, config));
    setSaving(false);
    if (result.success === false) {
      setMessage({ tone: 'error', text: `저장 실패: ${result.error}` });
      return;
    }
    setDirty(false);
    setCues(config.cues);
    setMessage({ tone: 'ok', text: `저장했습니다. 연출 ${config.cues.length}개 (내용이 빈 단계·연출은 자동으로 정리됨)` });
    onSaved();
  };

  const revert = () => {
    setCues(savedConfig.cues);
    setDirty(false);
    setMessage(null);
  };

  return (
    <section className="space-y-4 rounded-card-lg border border-line bg-bg-card p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-yellow-100">🎞 시네마틱 연출</h2>
          <p className="mt-1 max-w-3xl text-xs font-bold leading-5 text-cyan-100">
            정해 둔 순간이 오면 중계 화면에서 영상·음성·자막을 순서대로 재생합니다. 영상이 있는 연출은 화면 전체를 덮고,
            영상 없이 음성·자막만 넣은 연출은 지금 화면 위에 대사만 얹습니다. 학생 크롬북 화면에는 나오지 않습니다.
          </p>
          <p className="mt-1 max-w-3xl text-[11px] font-bold leading-5 text-amber-100">
            영상·음성 칸에는 전체 주소를 넣거나, brand-assets의 <span className="font-mono">Raid/boss_videos/</span> ·{' '}
            <span className="font-mono">Raid/voices/</span> 폴더에 올린 파일 이름만 적으면 됩니다. 파일은 20MB 이하로 올려 주세요.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <span className="text-[11px] font-black text-amber-200">● 저장 안 된 변경</span> : null}
          <button type="button" className={smallButton('plain')} disabled={!dirty || saving} onClick={revert}>되돌리기</button>
          <button
            type="button"
            className={smallButton('cyan')}
            disabled={!editable || cues.length >= RAID_SCENE_MAX_CUES}
            onClick={() => update([...cues, emptyRaidSceneCue()])}
          >
            + 연출 추가
          </button>
          <button type="button" className={smallButton('gold')} disabled={!editable || !dirty || saving || hasInvalid} onClick={() => void save()}>
            {saving ? '저장 중…' : '저장'}
          </button>
        </div>
      </header>

      {!editable ? (
        <div className="rounded-card-md border border-amber-300/40 bg-amber-950/40 px-3 py-2 text-xs font-black text-amber-100">
          전투가 시작된 레이드는 연출을 바꿀 수 없습니다. 미리보기만 할 수 있어요.
        </div>
      ) : null}
      {hasInvalid ? (
        <div className="rounded-card-md border border-red-300/40 bg-red-950/40 px-3 py-2 text-xs font-black text-red-100">
          빨간 칸의 주소를 확인해 주세요. (http/https 주소 또는 파일 이름만)
        </div>
      ) : null}
      {message ? (
        <div className={cn(
          'rounded-card-md border px-3 py-2 text-xs font-black',
          message.tone === 'ok' ? 'border-emerald-300/40 bg-emerald-950/40 text-emerald-100' : 'border-red-300/40 bg-red-950/40 text-red-100',
        )}>
          {message.text}
        </div>
      ) : null}

      {cues.length === 0 ? (
        <div className="rounded-card-md border border-dashed border-line px-4 py-8 text-center text-xs font-bold text-cyan-100">
          아직 등록한 연출이 없습니다. 「+ 연출 추가」로 시작하세요.
        </div>
      ) : null}

      <div className="space-y-3">
        {cues.map((cue, cueIndex) => {
          const fullscreen = isRaidSceneFullscreen(cue);
          const patternIsCustom = customPattern[cue.id] === true
            || (cue.pattern_type !== null && !(RAID_SCENE_KNOWN_PATTERN_TYPES as readonly string[]).includes(cue.pattern_type));
          return (
            <article
              key={cue.id}
              className={cn('rounded-card-md border p-3', cue.enabled ? 'border-cyan-300/30 bg-bg-deep/40' : 'border-line bg-bg-deep/20 opacity-70')}
            >
              <div className="grid gap-2 lg:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,1fr)]">
                <label className="flex items-center gap-1.5 text-[11px] font-black text-yellow-100">
                  <input
                    type="checkbox"
                    checked={cue.enabled}
                    disabled={!editable}
                    onChange={(e) => patchCue(cue.id, { enabled: e.target.checked })}
                  />
                  사용
                </label>
                <input
                  className={inputClass()}
                  value={cue.label}
                  disabled={!editable}
                  maxLength={60}
                  placeholder="이름 (예: 등장 · 엔딩)"
                  onChange={(e) => patchCue(cue.id, { label: e.target.value })}
                />
                <select
                  className={inputClass()}
                  value={cue.event}
                  disabled={!editable}
                  onChange={(e) => {
                    const event = e.target.value as RaidSceneEvent;
                    patchCue(cue.id, { event, pattern_type: raidSceneEventUsesPattern(event) ? cue.pattern_type : null });
                  }}
                >
                  {RAID_SCENE_EVENTS.map((event) => (
                    <option key={event} value={event}>{RAID_SCENE_EVENT_LABELS[event]}</option>
                  ))}
                </select>
                <select
                  className={inputClass()}
                  value={cue.phase_no ?? ''}
                  disabled={!editable}
                  onChange={(e) => patchCue(cue.id, { phase_no: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">모든 페이즈</option>
                  {phaseOptions.map((n) => <option key={n} value={n}>{n}페이즈</option>)}
                </select>
                {raidSceneEventUsesPattern(cue.event) ? (
                  <div className="flex gap-1.5">
                    <select
                      className={inputClass()}
                      value={patternIsCustom ? PATTERN_CUSTOM : cue.pattern_type ?? ''}
                      disabled={!editable}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === PATTERN_CUSTOM) {
                          setCustomPattern((m) => ({ ...m, [cue.id]: true }));
                          return;
                        }
                        setCustomPattern((m) => ({ ...m, [cue.id]: false }));
                        patchCue(cue.id, { pattern_type: value || null });
                      }}
                    >
                      <option value="">모든 패턴</option>
                      {RAID_SCENE_KNOWN_PATTERN_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                      <option value={PATTERN_CUSTOM}>직접 입력…</option>
                    </select>
                    {patternIsCustom ? (
                      <input
                        className={cn(inputClass(), 'font-mono uppercase')}
                        value={cue.pattern_type ?? ''}
                        disabled={!editable}
                        maxLength={40}
                        placeholder="WALTZ"
                        onChange={(e) => patchCue(cue.id, { pattern_type: e.target.value.trim().toUpperCase() || null })}
                      />
                    ) : null}
                  </div>
                ) : (
                  <div className="self-center text-[10px] font-bold text-cyan-100/80">
                    {fullscreen ? '🎬 전체 화면 연출' : '💬 음성·자막만'}
                  </div>
                )}
              </div>

              <div className="mt-3 space-y-2">
                {cue.steps.map((step, stepIndex) => {
                  const bad = stepInvalid(step);
                  const hasVideo = Boolean(step.video_url?.trim());
                  return (
                    <div key={stepIndex} className="grid items-center gap-1.5 rounded-md border border-line/70 bg-black/20 p-2 lg:grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.6fr)_72px_auto]">
                      <span className="text-center text-[11px] font-black text-yellow-100">{stepIndex + 1}</span>
                      <input
                        className={cn(inputClass(bad.video), 'font-mono')}
                        value={step.video_url ?? ''}
                        disabled={!editable}
                        placeholder="영상 (예: elysia_V04.mp4)"
                        onChange={(e) => patchStep(cue.id, stepIndex, { video_url: e.target.value })}
                      />
                      <input
                        className={cn(inputClass(bad.voice), 'font-mono')}
                        value={step.voice_url ?? ''}
                        disabled={!editable}
                        placeholder="음성 (예: elysia_S01.mp3)"
                        onChange={(e) => patchStep(cue.id, stepIndex, { voice_url: e.target.value })}
                      />
                      <input
                        className={inputClass()}
                        value={step.subtitle ?? ''}
                        disabled={!editable}
                        maxLength={300}
                        placeholder="자막 (선택)"
                        onChange={(e) => patchStep(cue.id, stepIndex, { subtitle: e.target.value })}
                      />
                      <input
                        className={inputClass()}
                        type="number"
                        min={0}
                        max={60}
                        step={0.5}
                        value={step.hold_seconds ?? ''}
                        disabled={!editable || hasVideo}
                        title={hasVideo ? '영상이 있으면 영상 길이만큼 재생합니다' : '영상 없이 자막을 보여 줄 최소 시간(초)'}
                        placeholder={hasVideo ? '영상' : '초'}
                        onChange={(e) => patchStep(cue.id, stepIndex, { hold_seconds: e.target.value === '' ? null : Number(e.target.value) })}
                      />
                      <div className="flex gap-1">
                        <button type="button" className={smallButton()} disabled={!editable || stepIndex === 0}
                          onClick={() => patchCue(cue.id, { steps: moveItem(cue.steps, stepIndex, stepIndex - 1) })}>↑</button>
                        <button type="button" className={smallButton()} disabled={!editable || stepIndex === cue.steps.length - 1}
                          onClick={() => patchCue(cue.id, { steps: moveItem(cue.steps, stepIndex, stepIndex + 1) })}>↓</button>
                        <button type="button" className={smallButton('red')} disabled={!editable || cue.steps.length <= 1}
                          onClick={() => patchCue(cue.id, { steps: cue.steps.filter((_, i) => i !== stepIndex) })}>✕</button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className={smallButton('cyan')}
                  disabled={!editable || cue.steps.length >= RAID_SCENE_MAX_STEPS}
                  onClick={() => patchCue(cue.id, { steps: [...cue.steps, emptyRaidSceneStep()] })}
                >
                  + 단계 추가
                </button>
                <button
                  type="button"
                  className={smallButton('gold')}
                  disabled={hasInvalid}
                  onClick={() => {
                    const normalized = normalizeRaidSceneCinematics({ version: 1, cues: [cue] }).cues[0];
                    if (normalized) setPreview({ key: Date.now(), cue: normalized });
                  }}
                >
                  ▶ 미리보기
                </button>
                <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
                <button type="button" className={smallButton()} disabled={!editable || cueIndex === 0}
                  onClick={() => update(moveItem(cues, cueIndex, cueIndex - 1))}>위로</button>
                <button type="button" className={smallButton()} disabled={!editable || cueIndex === cues.length - 1}
                  onClick={() => update(moveItem(cues, cueIndex, cueIndex + 1))}>아래로</button>
                <button
                  type="button"
                  className={smallButton('red')}
                  disabled={!editable}
                  onClick={() => {
                    if (window.confirm(`「${cue.label || RAID_SCENE_EVENT_LABELS[cue.event]}」 연출을 삭제할까요?`)) {
                      update(cues.filter((item) => item.id !== cue.id));
                    }
                  }}
                >
                  삭제
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <p className="text-[11px] font-bold leading-5 text-cyan-100/90">
        같은 순간에 맞는 연출이 여러 개면, 페이즈·패턴을 정확히 지정한 연출이 먼저 재생됩니다. 전투 종료 연출은 재생 중인 다른
        연출을 끊고 바로 시작합니다. 대사가 나오는 동안에는 배경음악이 작아지고, 음성은 중계 화면에서 「사운드 활성화」를 눌러야 나옵니다.
      </p>

      {preview ? (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-6" role="dialog" aria-label="시네마틱 미리보기">
          <div className="w-full max-w-5xl">
            <div className="relative aspect-video w-full overflow-hidden rounded-card-lg border border-white/20 bg-[radial-gradient(circle_at_center,rgba(88,28,135,0.35),rgba(2,6,23,1)_60%)]">
              <div className="absolute inset-0 flex items-center justify-center text-xs font-black text-white/40">(보스 화면 자리)</div>
              <RaidScenePlayer key={preview.key} cue={preview.cue} voiceVolume={0.85} onDone={() => setPreview(null)} />
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" className={smallButton('plain')} onClick={() => setPreview(null)}>닫기</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
