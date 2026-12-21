// =====================================================================
// B.R.A.N.D 2.0 — 그랜드마스터 전직 공통 연출 「N번째 각인」
// GM_ASCENSION_CINEMATIC_20261221
//
// 누가 그랜드마스터가 되든 같은 연출을 쓴다. 이름·몇 번째·선대 계보·각인 업적은
// 모두 DB 데이터(GmAscensionPayload)로 채워진다.
//
//  문(목격하기) → ① 선대 계보의 별자리 → ② 세 개의 시련이 빈자리로 모임
//  → 섬광 → ③ 전직(휘장 + 이름) → ④ 세계에 새겨지는 업적 → 피날레
//
// perspective: 'witness' = 다른 학생 화면, 'self' = 주인공 본인 화면
// =====================================================================
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { GmAscensionPayload } from '@/lib/rpc/grandmaster_trial_rpc';
import { grandmasterIconForYear } from '@/features/feature4/records_hall_assets';
import styles from './grandmasterAscension.module.css';

export type GmAscensionPerspective = 'witness' | 'self';
type Phase = 'gate' | 'lineage' | 'trials' | 'flash' | 'crown' | 'inscription' | 'finale';

const BG_URL = `${import.meta.env.BASE_URL}records/Hall01_Pioneer_Grand-Master-History-bg.webp`;

// 고유어 서수·수량 (일곱 번째 / 여섯 명)
const ORDINAL_WORD = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯', '열일곱', '열여덟', '열아홉', '스무'];
const COUNT_WORD = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯', '열일곱', '열여덟', '열아홉', '스무'];
const ordinalWord = (n: number) => ORDINAL_WORD[n] ?? String(n);
const countWord = (n: number) => COUNT_WORD[n] ?? String(n);

const TRIALS = [
  { numeral: 'Ⅰ', name: '기억의 시련', epithet: '이 세계의 역사를 기억한 자', from: { x: 6, y: 104 } },
  { numeral: 'Ⅱ', name: '각인의 시련', epithet: '자신의 이름을 이 세계에 설계한 자', from: { x: 50, y: 108 } },
  { numeral: 'Ⅲ', name: '정점의 시련', epithet: '마지막 일주일, 모두의 위에 선 자', from: { x: 94, y: 104 } },
] as const;

const TRIAL_STEP_MS = 1500;
const FLASH_MS = 700;
const CROWN_MS = 5600;
const INSCRIPTION_MS = 7600;

/** 각인 글자를 단어별로 묶되, 글자마다 전체 순서(index)를 유지해 한 글자씩 새겨지게 한다 */
function engraveWords(text: string): Array<{ chars: Array<{ ch: string; index: number }> }> {
  let index = 0;
  return text.split(/\s+/).filter(Boolean).map((word) => ({
    chars: Array.from(word).map((ch) => ({ ch, index: index++ })),
  }));
}

function slotPosition(index: number, total: number): { x: number; y: number } {
  const t = total <= 1 ? 0.5 : index / (total - 1);
  return { x: 9 + 82 * t, y: 25 - Math.sin(Math.PI * t) * 11 };
}

function yearOf(payload: GmAscensionPayload): number {
  const source = payload.promoted_at ? new Date(payload.promoted_at) : new Date();
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(source));
}

function useViewportSize(): { w: number; h: number } {
  const read = () => ({
    w: typeof window === 'undefined' ? 1366 : window.innerWidth,
    h: typeof window === 'undefined' ? 768 : window.innerHeight,
  });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

interface GrandmasterAscensionProps {
  payload: GmAscensionPayload;
  perspective: GmAscensionPerspective;
  /** 교사 미리보기 — 상단에 미리보기 바가 붙는다 */
  preview?: boolean;
  onClose: () => void;
  onOpenRecords?: () => void;
  onPerspectiveChange?: (next: GmAscensionPerspective) => void;
}

export function GrandmasterAscension(props: GrandmasterAscensionProps) {
  // 처음부터 다시 보기 = key를 바꿔 새로 마운트
  const [runKey, setRunKey] = useState(0);
  return <AscensionRun key={`${runKey}:${props.perspective}`} {...props} onReplay={() => setRunKey((k) => k + 1)} />;
}

function AscensionRun({
  payload, perspective, preview = false, onClose, onOpenRecords, onPerspectiveChange, onReplay,
}: GrandmasterAscensionProps & { onReplay: () => void }) {
  const reduced = usePrefersReducedMotion();
  const viewport = useViewportSize();
  const [phase, setPhase] = useState<Phase>('gate');
  const [trialStep, setTrialStep] = useState(-1); // 지금 날아오는 시련 (0~2)
  const [charge, setCharge] = useState(0); // 빈자리에 모인 빛 (0~3)
  const [shake, setShake] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const timers = useRef<number[]>([]);

  const isSelf = perspective === 'self';
  const name = payload.student_name;
  const ordinal = payload.ordinal;
  const lineage = useMemo(
    () => [...(payload.lineage ?? [])].filter((e) => e.order < ordinal).sort((a, b) => a.order - b.order),
    [payload.lineage, ordinal],
  );
  const totalSlots = lineage.length + 1;
  const newSlot = slotPosition(totalSlots - 1, totalSlots);
  const year = yearOf(payload);
  const emblemUrl = grandmasterIconForYear(year);
  const achievementName = payload.inscription?.name?.replace(/[「」]/g, '').trim() || null;
  const quote = payload.inscription?.origin_quote?.trim() || null;
  const condition = payload.inscription?.condition?.trim() || null;

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const at = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const begin = () => {
    clearTimers();
    const lineageMs = 1600 + lineage.length * 380 + 2000;
    const trialsStart = lineageMs;
    const flashStart = trialsStart + TRIALS.length * TRIAL_STEP_MS + 300;
    const crownStart = flashStart + FLASH_MS;
    const inscriptionStart = crownStart + CROWN_MS;
    const finaleStart = inscriptionStart + INSCRIPTION_MS;

    setPhase('lineage');
    at(4000, () => setCanSkip(true));
    at(trialsStart, () => setPhase('trials'));
    TRIALS.forEach((_, i) => {
      at(trialsStart + i * TRIAL_STEP_MS, () => setTrialStep(i));
      at(trialsStart + i * TRIAL_STEP_MS + 1050, () => setCharge(i + 1));
    });
    at(flashStart, () => {
      setPhase('flash');
      setShake(true);
      setBurstKey((k) => k + 1);
    });
    at(flashStart + 640, () => setShake(false));
    at(crownStart, () => setPhase('crown'));
    at(inscriptionStart, () => setPhase('inscription'));
    at(finaleStart, () => { setPhase('finale'); setCanSkip(false); });
  };

  const skipToEnd = () => {
    clearTimers();
    setShake(false);
    setCharge(3);
    setPhase('finale');
    setCanSkip(false);
  };

  // 미리보기: ESC로 닫기
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onClose]);

  const showArc = phase === 'lineage' || phase === 'trials' || phase === 'finale';
  const rootStyle = { '--bg-url': `url("${BG_URL}")` } as CSSProperties;

  return (
    <div
      className={`${styles.root} ${shake ? styles.shake : ''}`}
      style={rootStyle}
      role="dialog"
      aria-modal="true"
      aria-label={`${ordinalWord(ordinal)} 번째 그랜드마스터 전직 연출`}
    >
      <div className={`${styles.bg} ${phase !== 'gate' ? styles.bgOn : ''} ${phase === 'crown' || phase === 'finale' ? styles.bgBright : ''}`} />
      <EmberField burstKey={burstKey} reduced={reduced} intense={phase !== 'gate'} />
      <div className={styles.vignette} />

      {preview && (
        <div className={styles.previewBar}>
          <span>미리보기 · 학생 화면에는 나가지 않습니다</span>
          {onPerspectiveChange && (
            <>
              <button type="button" data-active={!isSelf} onClick={() => onPerspectiveChange('witness')}>다른 학생 화면</button>
              <button type="button" data-active={isSelf} onClick={() => onPerspectiveChange('self')}>주인공 화면</button>
            </>
          )}
          <button type="button" onClick={onReplay}>처음부터</button>
          <button type="button" onClick={onClose}>닫기</button>
        </div>
      )}

      {/* ---------------- 문 ---------------- */}
      <AnimatePresence>
        {phase === 'gate' && (
          <motion.div
            key="gate"
            className={styles.gate}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.06, transition: { duration: 0.9 } }}
            transition={{ duration: 1.2 }}
          >
            <div className={styles.gateRing} />
            <div className={styles.kicker}>B.R.A.N.D · 세계 공지</div>
            <div className={styles.gateTitle}>
              {isSelf ? <>당신을 기다리던<br />정점의 문이 열렸습니다</> : <>정점의 문이<br />열렸습니다</>}
            </div>
            <div className={styles.gateSub}>
              {isSelf ? '이 순간은 당신의 것입니다.' : '이 세계의 역사가 바뀌는 순간입니다. 지금, 함께 목격하십시오.'}
            </div>
            <button type="button" className={styles.gateButton} onClick={begin} autoFocus>
              {isSelf ? '문을 넘는다' : '목격하기'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 계보의 별자리 ---------------- */}
      <AnimatePresence>
        {showArc && (
          <motion.div
            key="arc"
            className={styles.arc}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -40, transition: { duration: 0.5 } }}
            transition={{ duration: 0.8 }}
          >
            {lineage.map((entry, i) => {
              const pos = slotPosition(i, totalSlots);
              return (
                <motion.div
                  key={`${entry.order}-${entry.name}`}
                  className={styles.star}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  initial={phase === 'finale' ? false : { opacity: 0, scale: 0.2 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: phase === 'lineage' ? 1.2 + i * 0.38 : 0, duration: 0.7, ease: 'easeOut' }}
                >
                  <div className={styles.starCore} />
                  <div className={styles.starLabel}>
                    <div className={styles.starName}>{entry.name}</div>
                    {entry.year && <div className={styles.starYear}>{entry.year}</div>}
                  </div>
                </motion.div>
              );
            })}

            <div className={styles.star} style={{ left: `${newSlot.x}%`, top: `${newSlot.y}%` }}>
              {phase === 'finale' ? (
                <motion.div
                  initial={{ scale: 0.3, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 1, ease: 'easeOut' }}
                  style={{ position: 'relative', display: 'grid', placeItems: 'center' }}
                >
                  <div className={styles.starNewRays} />
                  <div className={styles.starNew} />
                  <div className={styles.starLabel} style={{ top: 'calc(100% + 10px)' }}>
                    <div className={styles.starNewName}>{name}</div>
                    <div className={styles.starYear}>{year}</div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 1.2 + lineage.length * 0.38 + 0.3, duration: 0.8 }}
                  className={`${styles.slotEmpty} ${charge >= 3 ? styles.slotCharge3 : charge === 2 ? styles.slotCharge2 : charge === 1 ? styles.slotCharge1 : ''}`}
                >
                  {charge < 3 ? '?' : ''}
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 계보 자막 */}
      <AnimatePresence mode="wait">
        {phase === 'lineage' && (
          <motion.div
            key="lineage-caption"
            className={styles.caption}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10, transition: { duration: 0.5 } }}
            transition={{ duration: 1, delay: 0.3 }}
          >
            {lineage.length > 0
              ? <>이 세계의 그랜드마스터는<br />지금까지 단 <em>{countWord(lineage.length)} 명</em>뿐이었습니다.</>
              : <>이 세계에는 아직<br />그랜드마스터가 없었습니다.</>}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.6 + lineage.length * 0.38, duration: 0.9 }}
              style={{ marginTop: '0.6em', fontSize: '0.82em' }}
            >
              그리고 오늘, <em>{ordinalWord(ordinal)} 번째 자리</em>가 깨어납니다.
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 세 개의 시련 ---------------- */}
      {phase === 'trials' && (
        <svg
          className={styles.beams}
          width={viewport.w}
          height={viewport.h}
          viewBox={`0 0 ${viewport.w} ${viewport.h}`}
          aria-hidden
        >
          {TRIALS.map((trial, i) => {
            if (i > trialStep) return null;
            // 화면 픽셀 좌표로 곡선을 그린다 (화면 비율이 달라도 선이 끊기지 않게)
            const sx = (trial.from.x / 100) * viewport.w;
            const sy = (trial.from.y / 100) * viewport.h;
            const tx = (newSlot.x / 100) * viewport.w;
            const ty = (newSlot.y / 100) * viewport.h;
            const cx = (sx + tx) / 2 - (i - 1) * viewport.w * 0.12;
            const cy = Math.min(sy, ty) + viewport.h * 0.32;
            const d = `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`;
            return (
              <g key={trial.name}>
                <motion.path
                  d={d}
                  className={styles.beamGlow}
                  initial={{ pathLength: 0, opacity: 0.95 }}
                  animate={{ pathLength: 1, opacity: i < charge ? 0.22 : 0.95 }}
                  transition={{ pathLength: { duration: 1.05, ease: 'easeIn' }, opacity: { duration: 0.6 } }}
                />
                <motion.path
                  d={d}
                  className={styles.beamCore}
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: i < charge ? 0.3 : 1 }}
                  transition={{ pathLength: { duration: 1.05, ease: 'easeIn' }, opacity: { duration: 0.6 } }}
                />
              </g>
            );
          })}
        </svg>
      )}
      <AnimatePresence mode="wait">
        {phase === 'trials' && trialStep >= 0 && (
          <motion.div
            key={`trial-${trialStep}`}
            className={styles.trialCard}
            initial={{ opacity: 0, scale: 0.92, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 1.04, filter: 'blur(6px)', transition: { duration: 0.28 } }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          >
            <div className={styles.trialNumeral}>{TRIALS[trialStep].numeral}</div>
            <div className={styles.trialName}>{TRIALS[trialStep].name}</div>
            <div className={styles.trialEpithet}>{TRIALS[trialStep].epithet}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 섬광 ---------------- */}
      <AnimatePresence>
        {phase === 'flash' && (
          <motion.div
            key="flash"
            className={styles.flash}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 1] }}
            exit={{ opacity: 0, transition: { duration: 1.2 } }}
            transition={{ duration: 0.5, times: [0, 0.4, 1] }}
          />
        )}
      </AnimatePresence>

      {/* ---------------- 전직의 순간 ---------------- */}
      <AnimatePresence>
        {phase === 'crown' && (
          <motion.div
            key="crown"
            className={styles.crown}
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
          >
            <motion.div
              className={styles.crownTitle}
              initial={{ opacity: 0, y: -10, letterSpacing: '0.9em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.32em' }}
              transition={{ duration: 1.4, delay: 0.2, ease: 'easeOut' }}
            >
              {isSelf ? `당신이, ${ordinalWord(ordinal)} 번째 그랜드마스터입니다` : `${ordinalWord(ordinal)} 번째 그랜드마스터`}
            </motion.div>
            <motion.div
              className={styles.emblemWrap}
              initial={{ opacity: 0, scale: 1.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className={styles.emblemRays} />
              <img className={styles.emblem} src={emblemUrl} alt="그랜드마스터 휘장" draggable={false} />
            </motion.div>
            <div className={styles.name} aria-label={name}>
              {Array.from(name).map((ch, i) => (
                <motion.span
                  key={`${ch}-${i}`}
                  className={styles.nameChar}
                  initial={{ opacity: 0, y: 26, filter: 'blur(14px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{ delay: 1.5 + i * 0.32, duration: 0.8, ease: 'easeOut' }}
                >
                  {ch}
                </motion.span>
              ))}
            </div>
            {payload.brand_name && (
              <motion.div
                className={styles.brand}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.8 + Array.from(name).length * 0.32, duration: 0.9 }}
              >
                {payload.brand_name}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 세계에 새겨지는 업적 ---------------- */}
      <AnimatePresence>
        {phase === 'inscription' && (
          <motion.div
            key="inscription"
            className={styles.inscription}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
            transition={{ duration: 0.7 }}
          >
            <img className={styles.inscriptionEmblem} src={emblemUrl} alt="" draggable={false} />
            <div className={styles.kicker}>세계에 새겨지는 업적</div>
            <div className={styles.tablet}>
              {achievementName ? (
                <div className={styles.engraved} aria-label={`「${achievementName}」`}>
                  {/* 단어 단위로 줄바꿈 (괄호가 혼자 다음 줄로 떨어지지 않게) */}
                  {engraveWords(`「${achievementName}」`).map((word, wi) => (
                    <span key={`w-${wi}`}>
                      {wi > 0 && ' '}
                      <span className={styles.engravedWord}>
                        {word.chars.map(({ ch, index }) => (
                          <motion.span
                            key={`${ch}-${index}`}
                            className={styles.engravedChar}
                            initial={{ opacity: 0, scale: 1.6, filter: 'blur(6px)' }}
                            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                            transition={{ delay: 0.6 + index * 0.11, duration: 0.45, ease: 'easeOut' }}
                          >
                            {ch}
                          </motion.span>
                        ))}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className={`${styles.engraved} ${styles.placeholder}`}>「각인 업적 이름」</div>
              )}
              {condition && (
                <motion.div
                  className={styles.condition}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.2 + (achievementName?.length ?? 6) * 0.11, duration: 0.8 }}
                >
                  달성 조건 · {condition}
                </motion.div>
              )}
            </div>
            {quote && (
              <motion.div
                className={styles.quote}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 2.4 + (achievementName?.length ?? 6) * 0.11, duration: 1 }}
              >
                {quote}
              </motion.div>
            )}
            <motion.div
              className={styles.heir}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 4.0 + (achievementName?.length ?? 6) * 0.11, duration: 1 }}
            >
              이 업적을 달성하는 자, {name}의 이름을 잇는다.
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- 피날레 ---------------- */}
      <AnimatePresence>
        {phase === 'finale' && (
          <motion.div
            key="finale"
            className={styles.finale}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1 }}
          >
            <img className={styles.finaleEmblem} src={emblemUrl} alt="" draggable={false} />
            <div className={styles.finaleOrdinal}>{year} · {ordinalWord(ordinal)} 번째 그랜드마스터</div>
            <div className={styles.finaleName}>{name}</div>
            <div className={styles.finaleAch}>「{achievementName ?? '각인 업적 이름'}」</div>
            <div className={styles.finaleMessage}>
              {isSelf
                ? <>당신의 이름은 이제 다음 세대가 이어 갈 이름입니다.<br />세계는 당신을 기억합니다.</>
                : <>오늘 이 순간을 목격한 모두가 이 이름의 증인입니다.<br />다음 별자리의 자리는, 아직 비어 있습니다.</>}
            </div>
            <div className={styles.actions}>
              {onOpenRecords && (
                <button type="button" className={styles.actionPrimary} onClick={onOpenRecords}>영광의 전당에서 보기</button>
              )}
              <button type="button" className={styles.actionGhost} onClick={onClose}>닫기</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {canSkip && phase !== 'finale' && (
        <button type="button" className={styles.skip} onClick={skipToEnd}>건너뛰기</button>
      )}
    </div>
  );
}

// =====================================================================
// 금빛 불티 — 가벼운 캔버스 (구형 크롬북 고려: 입자 수 제한, DPR 최대 1.5)
// =====================================================================
interface Ember {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; hue: number; burst: boolean;
}

function EmberField({ burstKey, reduced, intense }: { burstKey: number; reduced: boolean; intense: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pendingBurst = useRef(false);
  const intenseRef = useRef(intense);
  intenseRef.current = intense;

  useEffect(() => {
    if (burstKey > 0) pendingBurst.current = true;
  }, [burstKey]);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: Ember[] = [];
    const mote = (anywhere: boolean): Ember => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 8,
      vx: (Math.random() - 0.5) * 0.3,
      vy: -(0.25 + Math.random() * 0.7),
      life: 0,
      max: 360 + Math.random() * 420,
      size: 0.6 + Math.random() * 1.7,
      hue: Math.random() < 0.82 ? 43 : 255,
      burst: false,
    });
    for (let i = 0; i < 60; i++) embers.push(mote(true));

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(40, now - last) / 16.67;
      last = now;

      if (pendingBurst.current) {
        pendingBurst.current = false;
        const cx = w / 2;
        const cy = h * 0.42;
        for (let i = 0; i < 150; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 2 + Math.random() * 9;
          embers.push({
            x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: 0, max: 70 + Math.random() * 90, size: 1 + Math.random() * 2.4,
            hue: Math.random() < 0.85 ? 45 : 260, burst: true,
          });
        }
      }

      const target = intenseRef.current ? 90 : 45;
      let motes = 0;
      for (const e of embers) if (!e.burst) motes++;
      if (motes < target && Math.random() < 0.6) embers.push(mote(false));

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.life += dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.burst) { e.vx *= 0.955; e.vy = e.vy * 0.955 + 0.02 * dt; }
        else e.vx += (Math.random() - 0.5) * 0.02;
        const t = e.life / e.max;
        if (t >= 1 || e.y < -10) { embers.splice(i, 1); continue; }
        const alpha = Math.sin(Math.PI * t) * (e.burst ? 1 : 0.75);
        ctx.fillStyle = `hsla(${e.hue}, 95%, 72%, ${alpha * 0.16})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `hsla(${e.hue}, 100%, 88%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  if (reduced) return null;
  return <canvas ref={canvasRef} className={styles.particles} aria-hidden />;
}
