import { useEffect, useRef, useState } from 'react';
import { NOVEMBER_2026_MVP } from '@/lib/mvp/november_2026';
import { cn } from '@/lib/utils/cn';
import styles from './monthlyCelebration.module.css';

const CELEBRATION_PERIOD = '2026-11';
const CELEBRATION_TITLE = '2026년 11월 축전';
export const MONTHLY_CELEBRATION_BUTTON_LABEL = '11월 최고의 길드 축전 보기';

const HIDDEN_KEY = 'brand:celebration:hidden-until:' + CELEBRATION_PERIOD;
const HIDE_FOR_A_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const COVER_URL = import.meta.env.BASE_URL + 'assets/guild/celebration/2026NOV-Top1Guild-Supernova.webp';

const RANKINGS = [
  { guild: '슈퍼노바', gs: 8398.99, guardian: '이태우', contribution: 782.36 },
  { guild: '루나 네이비', gs: 7983.33, guardian: '이준혁', contribution: 765.09 },
  { guild: '와사비', gs: 7902.38, guardian: '한서현', contribution: 755.62 },
  { guild: '아블루션', gs: 7867.11, guardian: '정민준', contribution: 761.15 },
  { guild: 'Phoenix', gs: 6925.71, guardian: '박시우', contribution: 742.24 },
] as const;

const CHAMPION = RANKINGS[0];
const METRICS = [
  { label: '최종 GS', value: CHAMPION.gs, unit: '' },
  { label: '미션 GS', value: 4704.54, unit: '' },
  { label: '평균 기여도', value: 747.59, unit: '점' },
] as const;
const RIVALS = ['부희주', '이아정', '박시우'] as const;
const GS_GAP_SECOND_TO_FOURTH = RANKINGS[1].gs - RANKINGS[3].gs;
const PHOENIX_GS_INCREASE = RANKINGS[4].gs - 6268.46;
const OCTOBER_CONTRIBUTION_RECORD = 779.50;

const score = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function getHiddenUntilKey(studentId: number | null) {
  return studentId ? HIDDEN_KEY + ':student:' + studentId : HIDDEN_KEY;
}

export function shouldOpenMonthlyCelebration(studentId: number | null) {
  if (typeof window === 'undefined') return false;

  try {
    const hiddenUntil = Number(window.localStorage.getItem(getHiddenUntilKey(studentId)) ?? 0);
    return !Number.isFinite(hiddenUntil) || hiddenUntil <= Date.now();
  } catch {
    return true;
  }
}

interface MonthlyCelebrationModalProps {
  isOpen: boolean;
  studentId: number | null;
  onClose: () => void;
}

export function MonthlyCelebrationModal({ isOpen, studentId, onClose }: MonthlyCelebrationModalProps) {
  return isOpen ? <CelebrationDialog studentId={studentId} onClose={onClose} /> : null;
}

function CelebrationDialog({ studentId, onClose }: Omit<MonthlyCelebrationModalProps, 'isOpen'>) {
  const [showResults, setShowResults] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    contentRef.current?.focus({ preventScroll: true });

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  function switchPage() {
    setShowResults(!showResults);
    contentRef.current?.scrollTo({ top: 0 });
  }

  function hideForAWeek() {
    try {
      window.localStorage.setItem(getHiddenUntilKey(studentId), String(Date.now() + HIDE_FOR_A_WEEK_MS));
    } catch {
      // Storage restrictions still allow closing the celebration.
    }
    onClose();
  }

  return (
    <dialog
      className={styles.popup}
      ref={dialogRef}
      aria-labelledby="monthly-celebration-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className={styles.modalTop}>
        <h2 id="monthly-celebration-title">{CELEBRATION_TITLE}</h2>
        <div className={styles.modalActions}>
          <span className={styles.pageIndex} aria-live="polite">{showResults ? '2 / 2' : '1 / 2'}</span>
          <button type="button" className={cn(styles.button, styles.icon)} aria-label="축전 닫기" onClick={onClose}>×</button>
        </div>
      </header>

      <div className={styles.modalContent} ref={contentRef} tabIndex={-1}>
        {showResults ? <CelebrationResults /> : <CelebrationCover />}
      </div>

      <footer className={styles.modalBottom}>
        <button type="button" className={cn(styles.button, styles.primary, styles.switchPage)} onClick={switchPage}>
          {showResults ? '← 우승 축전 보기' : '11월 기록 보기 →'}
        </button>
        <div className={styles.modalActions}>
          <button type="button" className={cn(styles.button, styles.snooze)} onClick={hideForAWeek} aria-label="일주일간 자동으로 열지 않기">
            7일간 숨기기
          </button>
          <button type="button" className={cn(styles.button, styles.closeFooter)} onClick={onClose}>닫기</button>
        </div>
      </footer>
    </dialog>
  );
}

function CelebrationCover() {
  return (
    <section className={styles.scene} aria-labelledby="monthly-celebration-cover">
      <figure className={styles.art}>
        <img
          src={COVER_URL}
          width={1080}
          height={810}
          alt="앞선 두 왕관이 놓인 단상 앞, 슈퍼노바 수정 위로 11월의 왕관이 내려오고 피닉스가 날개를 펼친다."
        />
      </figure>
      <div className={styles.heroCopy}>
        <p className={styles.label}>11월 최고의 길드</p>
        <h3 id="monthly-celebration-cover">세 번째 왕관</h3>
        <p className={styles.champion}><strong>{CHAMPION.guild}</strong><span>9–11월 3개월 연속 우승</span></p>
        <p className={styles.heroDescription}>
          <span>네 길드원이 함께 <strong className={styles.keep}>세 번째 왕관</strong>을 들어 올렸습니다.</span>
          <span><strong className={styles.keep}>공식 미션 GS</strong>와 <strong className={styles.keep}>평균 개인기여도</strong>도 1위였습니다.</span>
        </p>
        <dl className={cn(styles.metrics, styles.numeric)}>
          {METRICS.map(({ label, value, unit }) => (
            <div className={styles.metric} key={label}>
              <dt>{label}</dt>
              <dd>{score.format(value)}{unit}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function CelebrationResults() {
  return (
    <section className={styles.results} aria-label="11월 공식 결산과 월간 MVP">
      <section className={styles.records} aria-labelledby="monthly-celebration-rankings">
        <h3 className={styles.sectionHeading} id="monthly-celebration-rankings">11월 길드 최종 순위</h3>
        <table className={cn(styles.rankTable, styles.numeric)}>
          <colgroup>
            <col className={styles.rankCol} />
            <col className={styles.guildCol} />
            <col className={styles.gsCol} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={styles.rank}>순위</th>
              <th scope="col">길드</th>
              <th scope="col" className={styles.gs}>최종 GS</th>
              <th scope="col" className={styles.guardian}>길드의 수호신</th>
            </tr>
          </thead>
          <tbody>
            {RANKINGS.map(({ guild, gs, guardian, contribution }, index) => (
              <tr key={guild} className={index === 0 ? styles.champions : undefined}>
                <td className={styles.rank}>{index + 1}위</td>
                <td className={styles.guild}>{guild}</td>
                <td className={styles.gs}>{score.format(gs)}</td>
                <td className={styles.guardian}><span>{guardian}</span><small>{score.format(contribution)}점</small></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={cn(styles.resultNotes, styles.numeric)}>
          <p>2~4위의 격차는 <strong>{score.format(GS_GAP_SECOND_TO_FOURTH)} GS</strong>였습니다.</p>
          <p>Phoenix는 10월보다 <strong>{score.format(PHOENIX_GS_INCREASE)} GS</strong>를 더 얻었습니다.</p>
        </div>
      </section>
      <section className={styles.mvp} aria-labelledby="monthly-celebration-mvp">
        <div className={styles.mvpFeature}>
          <figure className={styles.portrait}>
            <img
              src={NOVEMBER_2026_MVP.imageUrl}
              width={1024}
              height={1536}
              alt="황금룡을 소환한 11월 월간 MVP 이태우의 화신"
            />
          </figure>
          <div className={styles.mvpCopy}>
            <p className={styles.label}>11월 월간 MVP</p>
            <h3 id="monthly-celebration-mvp">{NOVEMBER_2026_MVP.name}</h3>
            <p className={styles.epithet}>{NOVEMBER_2026_MVP.title}</p>
            <div className={cn(styles.record, styles.numeric)}>
              <p>월간 개인기여도 최고점</p>
              <strong>{score.format(CHAMPION.contribution)}점</strong>
              <p>10월 기록 {score.format(OCTOBER_CONTRIBUTION_RECORD)}점 경신</p>
            </div>
          </div>
        </div>
        <div className={styles.rivals}>
          <h4>그 달의 대적자</h4>
          <ul>{RIVALS.map((rival) => <li key={rival}>{rival}</li>)}</ul>
        </div>
      </section>
    </section>
  );
}
