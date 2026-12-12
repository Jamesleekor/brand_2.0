// RAID_V15_E4D_AUDIO_ENGINE
// RAID_BETA1_BROADCAST_AUDIO_FIX_20260918
import type { RaidStatus, TeacherRaidAudioProfile } from '@/lib/rpc/raid_admin_rpc';
import { renderClashJudgmentSfx } from '@/features/raid/clash/clashSfx';

type FeedbackTier = 'NORMAL' | 'CRIT' | 'POWERFUL' | 'DEVASTATING';
type BgmMode = 'NONE' | 'LOBBY' | 'BATTLE' | 'ENRAGE' | 'SUCCESS' | 'FAILURE';
type SfxSlot =
  | 'raid_start_sfx_url'
  | 'normal_hit_sfx_url'
  | 'crit_hit_sfx_url'
  | 'powerful_hit_sfx_url'
  | 'devastating_hit_sfx_url'
  | 'break_start_sfx_url'
  | 'break_success_sfx_url'
  | 'break_fail_sfx_url'
  | 'barrier_hit_sfx_url'
  | 'barrier_critical_sfx_url';
type SfxChannel = 'boss' | 'hit' | 'ui';

export type RaidAudioFeedback = {
  id: number;
  event_kind: 'ATTACK' | 'COMBAT';
  event_type: string;
  amount: number;
  impact_tier: FeedbackTier | null;
  payload: Record<string, unknown>;
};

const DEFAULT_PROFILE: TeacherRaidAudioProfile = {
  raid_id: 0,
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
  configured: false,
};

export class RaidBroadcastAudioEngine {
  private profile: TeacherRaidAudioProfile = DEFAULT_PROFILE;
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bossGain: GainNode | null = null;
  private hitGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private bgmOscillators: OscillatorNode[] = [];
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmMode: BgmMode = 'NONE';
  private unlocked = false;
  private muted = false;
  // RAID_SCENE_CINEMATICS_V1_20261205: 시네마틱 대사가 나오는 동안 배경음악을 줄인다.
  private ducked = false;
  private nextAllowedAt = new Map<string, number>();
  private timers = new Set<number>();
  private sfxPools = new Map<string, HTMLAudioElement[]>();
  /** RAID_CLASH_SFX_20261029: 이미 소리를 낸 격돌 판정("세션-슬롯-노트") */
  private clashHeard = new Set<string>();
  /** RAID_CLASH_V3_20261104: 최근 판정음을 낸 시각(대표가 많을 때 동시에 겹치는 소리 수 제한) */
  private clashJudgmentTimes: Array<{ at: number; perfect: boolean }> = [];

  setProfile(profile: TeacherRaidAudioProfile | null | undefined) {
    this.profile = profile ?? DEFAULT_PROFILE;
    this.applyVolumes();
    if (this.unlocked) this.prepareSfxPools();
  }

  isUnlocked() {
    return this.unlocked;
  }

  isUsingConfiguredAssets() {
    return Boolean(this.profile.configured);
  }

  async unlock() {
    if (typeof window === 'undefined') return false;
    const AudioContextCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return false;
    if (!this.context) {
      this.context = new AudioContextCtor();
      this.masterGain = this.context.createGain();
      this.bgmGain = this.context.createGain();
      this.sfxGain = this.context.createGain();
      this.bossGain = this.context.createGain();
      this.hitGain = this.context.createGain();
      this.uiGain = this.context.createGain();
      this.bgmGain.connect(this.masterGain);
      this.bossGain.connect(this.sfxGain);
      this.hitGain.connect(this.sfxGain);
      this.uiGain.connect(this.sfxGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.context.destination);
      this.applyVolumes();
    }
    if (this.context.state !== 'running') await this.context.resume();
    this.unlocked = true;
    this.prepareSfxPools();
    this.playSilentUnlockPulse();
    return true;
  }

  setMuted(muted: boolean) {
    const wasMuted = this.muted;
    this.muted = muted;
    this.applyVolumes();
    if (this.bgmAudio) this.bgmAudio.muted = muted;
    if (wasMuted && !muted && this.unlocked && this.bgmMode !== 'NONE' && !this.bgmAudio && this.bgmOscillators.length === 0) {
      const mode = this.bgmMode;
      this.bgmMode = 'NONE';
      void this.transitionBgm(mode);
    }
  }

  // RAID_SCENE_CINEMATICS_V1_20261205
  setDucked(ducked: boolean) {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.applyVolumes();
  }

  // RAID_SCENE_CINEMATICS_V1_20261205: 시네마틱 음성 볼륨 (사운드 꺼짐·음소거면 0)
  voiceVolume() {
    if (!this.unlocked || this.muted) return 0;
    return clamp01(Number(this.profile.master_volume ?? 0.85));
  }

  async syncRaidState(status: RaidStatus, enraged: boolean, options?: { playRaidStart?: boolean }) {
    if (!this.unlocked) return;
    if (status === 'LOBBY_OPEN') return this.transitionBgm('LOBBY');
    if (status === 'ACTIVE') {
      if (options?.playRaidStart) this.playSfx('raid_start_sfx_url', 'raid_start', 'ui', 0.95);
      return this.transitionBgm(enraged ? 'ENRAGE' : 'BATTLE');
    }
    if (status === 'PAUSED') return this.transitionBgm('NONE');
    if (status === 'COMPLETED') return this.transitionBgm('SUCCESS');
    if (status === 'FAILED') return this.transitionBgm('FAILURE');
    return this.transitionBgm('NONE');
  }

  handleFeedback(row: RaidAudioFeedback) {
    if (!this.unlocked || this.muted) return;
    if (row.event_kind === 'ATTACK') {
      this.handleAttack(row);
      return;
    }
    this.handleCombat(row);
  }

  playBarrierCritical() {
    if (!this.unlocked || this.muted) return;
    if (!this.allow('barrier-critical', 2300, 3100)) return;
    this.playSfx('barrier_critical_sfx_url', 'barrier_critical', 'boss', 0.9);
  }

  // RAID_LOOT_V1_2_AUDIO_CUE_20261018 — 전리품 획득식 효과음(전용 음원 없이 합성음, 기존 오디오 설정값은 그대로)
  playLootCue(cue: 'chest' | 'reveal' | 'tick' | 'winner') {
    if (!this.unlocked || this.muted) return;
    if (cue === 'tick') {
      if (!this.allow('loot-tick', 90, 120)) return;
      this.toneUi(880, 0.05, 'triangle', 0.035);
      return;
    }
    if (cue === 'chest') {
      [196, 262, 330].forEach((frequency, index) => this.schedule(index * 140, () => this.toneUi(frequency, 0.32, 'triangle', 0.10)));
      return;
    }
    if (cue === 'reveal') {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => this.schedule(index * 90, () => this.toneUi(frequency, 0.28, 'sine', 0.10)));
      return;
    }
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => this.schedule(index * 120, () => this.toneUi(frequency, index === 4 ? 0.7 : 0.26, 'triangle', 0.12)));
  }

  // RAID_CLASH_V1_20261028 — 격돌 효과음(전용 음원 없이 합성음, 기존 오디오 설정값은 그대로)
  /**
   * judgmentKey(선택) = "세션-슬롯-노트". 같은 판정이 실시간 이벤트와 화면 갱신 두 경로로 들어와도 한 번만 울린다.
   * (RAID_CLASH_SFX_20261029)
   */
  playClashCue(cue: 'start' | 'volunteer_end' | 'reveal' | 'countdown' | 'ring' | 'perfect' | 'good' | 'bad' | 'miss' | 'great' | 'success' | 'fail', judgmentKey?: string) {
    if (!this.unlocked || this.muted) return;
    if (judgmentKey) {
      if (this.clashHeard.has(judgmentKey)) return;
      if (this.clashHeard.size > 600) this.clashHeard.clear();
      this.clashHeard.add(judgmentKey);
    }
    if (cue === 'start') {
      [220, 220, 330, 440].forEach((frequency, index) => this.schedule(index * 160, () => this.toneUi(frequency, index === 3 ? 0.5 : 0.18, 'sawtooth', 0.11)));
      return;
    }
    if (cue === 'volunteer_end' || cue === 'countdown') {
      if (!this.allow(`clash-${cue}`, 600, 700)) return;
      this.toneUi(cue === 'countdown' ? 660 : 523.25, 0.14, 'square', 0.07);
      return;
    }
    if (cue === 'reveal') {
      [392, 523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => this.schedule(index * 90, () => this.toneUi(frequency, 0.26, 'triangle', 0.10)));
      return;
    }
    if (cue === 'ring') {
      if (!this.allow('clash-ring', 120, 160)) return;
      this.toneUi(880, 0.05, 'sine', 0.035);
      return;
    }
    // RAID_CLASH_SFX_20261029: 판정음은 학생 화면과 같은 합성음(PERFECT = 맑고 시원한 금속음)
    if (cue === 'perfect' || cue === 'good' || cue === 'bad' || cue === 'miss') {
      // RAID_CLASH_V3_20261104: 대표가 많으면(최대 12명) 같은 고리의 판정이 거의 동시에 들어온다.
      // 0.1초 안에는 판정음을 3개까지만 겹쳐 내서 소리가 뭉개지거나 너무 커지지 않게 한다(3명 이하일 때는 지금과 같음).
      // 단, 그 사이 PERFECT가 아직 한 번도 안 울렸다면 PERFECT 하나는 더 낸다(시원한 소리가 묻히지 않게).
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.clashJudgmentTimes = this.clashJudgmentTimes.filter((item) => nowMs - item.at < 100);
      if (this.clashJudgmentTimes.length >= 3) {
        const perfectHeard = this.clashJudgmentTimes.some((item) => item.perfect);
        if (cue !== 'perfect' || perfectHeard || this.clashJudgmentTimes.length >= 4) return;
      }
      this.clashJudgmentTimes.push({ at: nowMs, perfect: cue === 'perfect' });
      if (this.context && this.uiGain) {
        renderClashJudgmentSfx(this.context, this.uiGain, cue === 'perfect' ? 'PERFECT' : cue === 'good' ? 'GOOD' : cue === 'bad' ? 'BAD' : 'MISS');
      }
      return;
    }
    if (cue === 'great') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, index) => this.schedule(index * 110, () => this.toneUi(frequency, index === 4 ? 0.8 : 0.24, 'triangle', 0.13)));
      return;
    }
    if (cue === 'success') { this.synthJingle(true); return; }
    this.synthJingle(false);
  }

  dispose() {
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers.clear();
    this.stopSynthBgm(0);
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.src = '';
      this.bgmAudio = null;
    }
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = null;
    for (const pool of this.sfxPools.values()) { for (const audio of pool) { audio.pause(); audio.src = ''; } }
    this.sfxPools.clear();
    this.unlocked = false;
  }

  private applyVolumes() {
    const master = this.muted ? 0 : clamp01(Number(this.profile.master_volume ?? 0.85));
    if (this.masterGain) this.masterGain.gain.value = master;
    if (this.bgmGain) this.bgmGain.gain.value = clamp01(Number(this.profile.bgm_volume ?? 0.55)) * 0.24 * (this.ducked ? 0.3 : 1);
    if (this.sfxGain) this.sfxGain.gain.value = clamp01(Number(this.profile.sfx_volume ?? 0.8));
    if (this.bossGain) this.bossGain.gain.value = 0.92;
    if (this.hitGain) this.hitGain.gain.value = 0.62;
    if (this.uiGain) this.uiGain.gain.value = 0.72;
    if (this.bgmAudio) this.bgmAudio.volume = this.externalBgmVolume();
  }

  private externalBgmVolume() {
    if (this.muted) return 0;
    return clamp01(Number(this.profile.master_volume ?? 0.85)) * clamp01(Number(this.profile.bgm_volume ?? 0.55)) * (this.ducked ? 0.3 : 1);
  }

  private externalSfxVolume(multiplier = 1) {
    if (this.muted) return 0;
    return clamp01(Number(this.profile.master_volume ?? 0.85)) * clamp01(Number(this.profile.sfx_volume ?? 0.8)) * multiplier;
  }

  private handleAttack(row: RaidAudioFeedback) {
    const payload = row.payload ?? {};
    const tier = (row.impact_tier ?? 'NORMAL') as FeedbackTier;
    const normalHits = Math.max(0, Number(payload.normal_hits ?? 0));
    const critHits = Math.max(0, Number(payload.crit_hits ?? 0));
    const powerfulHits = Math.max(0, Number(payload.powerful_hits ?? 0));
    const devastatingHits = Math.max(0, Number(payload.devastating_hits ?? 0));

    if (tier === 'DEVASTATING' || devastatingHits > 0) {
      if (this.allow('hit-devastating', 420, 650)) this.playSfx('devastating_hit_sfx_url', 'devastating', 'hit', 1);
      return;
    }
    if (tier === 'POWERFUL' || powerfulHits > 0) {
      if (this.allow('hit-powerful', 330, 520)) this.playSfx('powerful_hit_sfx_url', 'powerful', 'hit', 0.95);
      return;
    }
    if ((tier === 'CRIT' || critHits > 0) && this.allow('hit-crit', 250, 450)) {
      this.playSfx('crit_hit_sfx_url', 'crit', 'hit', 0.9);
    }
    if (normalHits > 0 && this.allow('hit-normal', 120, 220)) {
      this.playSfx('normal_hit_sfx_url', 'normal', 'hit', 0.58);
      if (normalHits >= 8) this.schedule(105 + Math.random() * 45, () => {
        if (this.allow('hit-normal', 120, 220)) this.playSfx('normal_hit_sfx_url', 'normal', 'hit', 0.5);
      });
    }
  }

  private handleCombat(row: RaidAudioFeedback) {
    const event = String(row.event_type || '');
    // RAID_CLASH_SFX_20261029: 판정음은 실시간 이벤트가 오는 즉시 낸다(화면 갱신을 기다리지 않아 더 빠름).
    // 같은 판정이 화면 갱신 쪽(useClashBroadcastCues)에서 다시 와도 judgmentKey로 한 번만 울린다.
    if (event === 'CLASH_NOTE_JUDGED') {
      const payload = row.payload ?? {};
      const judgment = String(payload.judgment ?? '');
      const cue = judgment === 'PERFECT' ? 'perfect' : judgment === 'GOOD' ? 'good' : judgment === 'BAD' ? 'bad' : judgment === 'MISS' ? 'miss' : null;
      if (cue && payload.clash_session_id != null && payload.note_index != null) {
        this.playClashCue(cue, `${payload.clash_session_id}-${Number(payload.slot ?? 0)}-${payload.note_index}`);
      }
      return;
    }
    // RAID_CLASH_V1_20261028: 나머지 격돌 효과음은 중계 화면이 상태 변화에 맞춰 playClashCue로 직접 낸다(이중 재생 방지).
    if (event.startsWith('CLASH_')) return;
    const patternType = String(row.payload?.pattern_type ?? '');
    if (event === 'BARRIER_DAMAGED' || event === 'BOSS_ATTACK_RESOLVED') {
      if (this.allow('barrier-hit', 260, 380)) this.playSfx('barrier_hit_sfx_url', 'barrier_hit', 'boss', 0.78);
      return;
    }
    if (event === 'BARRIER_COLLAPSED') {
      this.playSfx('barrier_critical_sfx_url', 'barrier_collapse', 'boss', 1);
      return;
    }
    if (event === 'PATTERN_STARTED') {
      if (this.allow('pattern-start', 700, 1000)) this.playSfx('break_start_sfx_url', 'break_start', 'ui', 0.90);
      return;
    }
    if (event === 'BREAK_SUCCESS' || event === 'ULTIMATE_SUCCESS') {
      this.playSfx('break_success_sfx_url', 'break_success', 'ui', 0.94);
      return;
    }
    if (event === 'BREAK_FAILED' || event === 'ULTIMATE_FAILED') {
      this.playSfx('break_fail_sfx_url', 'break_fail', 'ui', 0.94);
      return;
    }
    if (event.endsWith('_SUCCESS') || event === 'GROGGY_STARTED') {
      if (this.allow('mechanic-success', 520, 780)) this.playSfx('break_success_sfx_url', 'ui_success', 'ui', 0.90);
      return;
    }
    if (event.endsWith('_FAILED')) {
      if (this.allow('mechanic-fail', 520, 780)) this.playSfx('break_fail_sfx_url', 'ui_fail', 'ui', 0.90);
    }
  }

  private async transitionBgm(mode: BgmMode) {
    if (!this.unlocked || mode === this.bgmMode) return;
    this.bgmMode = mode;
    this.fadeOutExternalBgm(600);
    this.stopSynthBgm(0);
    if (mode === 'NONE') return;

    const url = this.bgmUrl(mode);
    if (url) {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.loop = mode === 'LOBBY' || mode === 'BATTLE' || mode === 'ENRAGE';
      audio.volume = 0;
      audio.muted = this.muted;
      this.bgmAudio = audio;
      try {
        await audio.play();
        this.fadeAudio(audio, 0, this.externalBgmVolume(), 600);
        return;
      } catch {
        if (this.bgmAudio === audio) this.bgmAudio = null;
      }
    }

    if (mode === 'SUCCESS') this.synthJingle(true);
    else if (mode === 'FAILURE') this.synthJingle(false);
    else this.startSynthBgm(mode);
  }

  private bgmUrl(mode: BgmMode) {
    if (mode === 'LOBBY') return this.profile.lobby_bgm_url;
    if (mode === 'BATTLE') return this.profile.battle_bgm_url;
    if (mode === 'ENRAGE') return this.profile.enrage_bgm_url || this.profile.battle_bgm_url;
    if (mode === 'SUCCESS') return this.profile.raid_success_bgm_url;
    if (mode === 'FAILURE') return this.profile.raid_failure_bgm_url;
    return null;
  }

  private resolveSfxUrl(slot: SfxSlot) {
    const direct = this.profile[slot];
    if (direct) return direct;
    if (slot === 'devastating_hit_sfx_url') return this.profile.powerful_hit_sfx_url || this.profile.crit_hit_sfx_url || this.profile.normal_hit_sfx_url;
    if (slot === 'powerful_hit_sfx_url') return this.profile.crit_hit_sfx_url || this.profile.normal_hit_sfx_url;
    if (slot === 'crit_hit_sfx_url') return this.profile.normal_hit_sfx_url;
    return null;
  }

  private prepareSfxPools() {
    const urls = new Set<string>();
    const slots: SfxSlot[] = ['raid_start_sfx_url','normal_hit_sfx_url','crit_hit_sfx_url','powerful_hit_sfx_url','devastating_hit_sfx_url','break_start_sfx_url','break_success_sfx_url','break_fail_sfx_url','barrier_hit_sfx_url','barrier_critical_sfx_url'];
    for (const slot of slots) { const url = this.resolveSfxUrl(slot); if (url) urls.add(url); }
    for (const url of urls) {
      if (this.sfxPools.has(url)) continue;
      this.sfxPools.set(url, Array.from({ length: 4 }, () => { const audio = new Audio(url); audio.preload = 'auto'; audio.load(); return audio; }));
    }
  }

  private playSfx(slot: SfxSlot, synthKind: string, channel: SfxChannel, multiplier: number) {
    // RAID_AUDIO_MIX_20261212: 학생 타격음은 기존보다 30% 작게 (보스 목소리·효과음이 묻히지 않도록)
    if (channel === 'hit') multiplier *= RAID_HIT_SFX_SCALE;
    const url = this.resolveSfxUrl(slot);
    if (url) {
      let pool = this.sfxPools.get(url);
      if (!pool) { this.prepareSfxPools(); pool = this.sfxPools.get(url); }
      const audio = pool?.find((item) => item.paused || item.ended) ?? pool?.[0];
      if (audio) {
        try { audio.pause(); audio.currentTime = 0; } catch {}
        audio.volume = Math.min(1, this.externalSfxVolume(multiplier));
        audio.muted = this.muted;
        void audio.play().catch(() => this.synth(synthKind, channel, multiplier));
        return;
      }
    }
    this.synth(synthKind, channel, multiplier);
  }

  private synth(kind: string, channel: SfxChannel, multiplier = 1) {
    if (!this.context || this.context.state !== 'running' || this.muted) return;
    const gain = this.channelGain(channel);
    if (!gain) return;
    const now = this.context.currentTime;
    const note = (frequency: number, duration: number, type: OscillatorType, amp: number, delay = 0, endFrequency?: number) => {
      if (!this.context) return;
      const osc = this.context.createOscillator();
      const env = this.context.createGain();
      const start = now + delay;
      const end = start + duration;
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, frequency), start);
      if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), end);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp * multiplier), start + Math.min(0.025, duration * 0.2));
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(env); env.connect(gain);
      osc.start(start); osc.stop(end + 0.02);
    };

    if (kind === 'normal') { note(170, .075, 'triangle', .16); note(92, .06, 'sine', .10, .008); }
    else if (kind === 'crit') { note(540, .11, 'square', .12, 0, 910); note(1180, .08, 'sine', .07, .035); }
    else if (kind === 'powerful') { note(125, .16, 'sawtooth', .20, 0, 62); note(390, .10, 'triangle', .10, .02, 210); }
    else if (kind === 'devastating') { note(88, .28, 'sawtooth', .26, 0, 42); note(260, .18, 'square', .11, .015, 96); note(720, .12, 'triangle', .08, .04, 300); }
    else if (kind === 'raid_start') { note(196, .16, 'triangle', .13); note(294, .18, 'triangle', .13, .12); note(440, .30, 'triangle', .16, .24); }
    else if (kind === 'break_start') { note(330, .12, 'square', .10); note(330, .12, 'square', .10, .18); note(220, .20, 'sawtooth', .12, .36); }
    else if (kind === 'break_success' || kind === 'ui_success') { note(330, .16, 'triangle', .10); note(494, .20, 'triangle', .11, .10); note(659, .28, 'sine', .12, .21); }
    else if (kind === 'break_fail' || kind === 'ui_fail') { note(330, .16, 'sawtooth', .10); note(220, .20, 'sawtooth', .11, .10); note(110, .34, 'triangle', .13, .22); }
    else if (kind === 'barrier_hit') { note(142, .16, 'sine', .20, 0, 74); note(520, .08, 'triangle', .05, .01, 260); }
    else if (kind === 'barrier_critical') { note(720, .16, 'square', .08); note(520, .16, 'square', .08, .19); note(720, .16, 'square', .08, .38); }
    else if (kind === 'barrier_collapse') { note(115, .55, 'sawtooth', .25, 0, 38); note(58, .70, 'square', .12, .05, 31); }
  }

  private startSynthBgm(mode: 'LOBBY' | 'BATTLE' | 'ENRAGE') {
    if (!this.context || !this.bgmGain || this.muted) return;
    this.stopSynthBgm(0);
    const config = mode === 'LOBBY'
      ? [{ f: 110, type: 'sine' as OscillatorType, detune: 0 }, { f: 164.81, type: 'triangle' as OscillatorType, detune: 4 }]
      : mode === 'BATTLE'
        ? [{ f: 82.41, type: 'sawtooth' as OscillatorType, detune: -3 }, { f: 123.47, type: 'triangle' as OscillatorType, detune: 5 }]
        : [{ f: 98, type: 'sawtooth' as OscillatorType, detune: -6 }, { f: 146.83, type: 'square' as OscillatorType, detune: 4 }, { f: 196, type: 'triangle' as OscillatorType, detune: 8 }];
    const now = this.context.currentTime;
    for (const item of config) {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = item.type;
      osc.frequency.value = item.f;
      osc.detune.value = item.detune;
      gain.gain.value = mode === 'LOBBY' ? 0.035 : mode === 'BATTLE' ? 0.026 : 0.03;
      osc.connect(gain); gain.connect(this.bgmGain);
      osc.start(now);
      this.bgmOscillators.push(osc);
    }
  }

  private stopSynthBgm(fadeMs: number) {
    if (!this.context || this.bgmOscillators.length === 0) return;
    const stopAt = this.context.currentTime + Math.max(0, fadeMs) / 1000;
    for (const osc of this.bgmOscillators) {
      try { osc.stop(stopAt + 0.03); } catch { /* already stopped */ }
    }
    this.bgmOscillators = [];
  }

  private synthJingle(success: boolean) {
    if (!this.context || this.muted) return;
    const notes = success ? [392, 523.25, 659.25, 783.99] : [293.66, 246.94, 196, 146.83];
    notes.forEach((frequency, index) => this.schedule(index * 150, () => this.toneUi(frequency, success ? .24 : .32, success ? 'triangle' : 'sawtooth', success ? .11 : .09)));
  }

  private toneUi(frequency: number, duration: number, type: OscillatorType, amp: number) {
    if (!this.context || !this.uiGain || this.muted) return;
    const osc = this.context.createOscillator();
    const env = this.context.createGain();
    const now = this.context.currentTime;
    osc.type = type; osc.frequency.value = frequency;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(amp, now + .02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env); env.connect(this.uiGain); osc.start(now); osc.stop(now + duration + .03);
  }

  private fadeOutExternalBgm(durationMs: number) {
    const audio = this.bgmAudio;
    if (!audio) return;
    this.bgmAudio = null;
    this.fadeAudio(audio, audio.volume, 0, durationMs, () => { audio.pause(); audio.src = ''; });
  }

  private fadeAudio(audio: HTMLAudioElement, from: number, to: number, durationMs: number, done?: () => void) {
    const start = performance.now();
    const step = () => {
      const progress = Math.min(1, (performance.now() - start) / Math.max(1, durationMs));
      audio.volume = Math.max(0, Math.min(1, from + (to - from) * progress));
      if (progress < 1) this.schedule(40, step); else done?.();
    };
    step();
  }

  private allow(key: string, minMs: number, maxMs: number) {
    const now = performance.now();
    if (now < (this.nextAllowedAt.get(key) ?? 0)) return false;
    this.nextAllowedAt.set(key, now + minMs + Math.random() * Math.max(0, maxMs - minMs));
    return true;
  }

  private schedule(delayMs: number, fn: () => void) {
    const timer = window.setTimeout(() => { this.timers.delete(timer); fn(); }, delayMs);
    this.timers.add(timer);
  }

  private channelGain(channel: SfxChannel) {
    if (channel === 'boss') return this.bossGain;
    if (channel === 'hit') return this.hitGain;
    return this.uiGain;
  }

  private playSilentUnlockPulse() {
    if (!this.context || !this.uiGain) return;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    gain.gain.value = 0.00001;
    osc.connect(gain); gain.connect(this.uiGain);
    osc.start(); osc.stop(this.context.currentTime + 0.01);
  }
}

const RAID_HIT_SFX_SCALE = 0.7;

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
