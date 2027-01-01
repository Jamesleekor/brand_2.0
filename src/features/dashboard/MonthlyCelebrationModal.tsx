import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils/cn';
import styles from './monthlyCelebration.module.css';

const CELEBRATION_PERIOD = '2026-12';
const CELEBRATION_TITLE = '2026년 12월 축전';
export const MONTHLY_CELEBRATION_BUTTON_LABEL = '12월 최고의 길드 축전 보기';

const HIDDEN_KEY = 'brand:celebration:hidden-until:' + CELEBRATION_PERIOD;
const HIDE_FOR_A_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const CELEBRATION_ASSETS = import.meta.env.BASE_URL + 'assets/guild/celebration/';
const GUILD_LOGOS = 'https://cdn.jsdelivr.net/gh/Jamesleekor/brand-assets@main/guild/2026_guild_logo/';

// 2026-12 길드 마감 v4(2026-12-30 확인) 기준 확정 점수
const RANKINGS = [
  { guild: '아블루션', logo: '2-Ablution.webp', gs: 8205.66, guardian: '정민준', contribution: 810.63, note: '다섯 길드 중 미션 점수 1위' },
  { guild: '루나 네이비', logo: '2-LunaNavy.webp', gs: 8111.26, guardian: '김서영', contribution: 786.67, note: '퀴즈 로얄 단독 우승' },
  { guild: '와사비', logo: '2-Wasabi.webp', gs: 7984.01, guardian: '이아정 · 한서현', contribution: 770.19, note: '기여도 750점 이상 4명, 최다' },
  { guild: '슈퍼노바', logo: '2-Supernova.webp', gs: 7664.53, guardian: '부희주', contribution: 775.00, note: '9 · 10 · 11월 3개월 연속 우승 길드' },
  { guild: 'Phoenix', logo: '2-Phoenix.webp', gs: 7457.52, guardian: '박시우', contribution: 751.50, note: '넉 달 내내 점수가 오른 유일한 길드' },
] as const;

const CHAMPION = RANKINGS[0];

// 아블루션의 넉 달. 위치(x, y)는 상승 곡선 그림 안의 백분율이며, y는 순위가 낮을수록 깊다.
const ASCENT = [
  { month: '9월', rank: 5, gs: 2705.54, x: 9, y: 82 },
  { month: '10월', rank: 2, gs: 8403.89, x: 31, y: 40 },
  { month: '11월', rank: 4, gs: 7867.11, x: 52, y: 68 },
] as const;

const FIRST_WINNERS = [
  { name: '정민준', element: 'fire', role: '불', record: '12월 기여도 전체 1위' },
  { name: '김윤우', element: 'light', role: '빛', record: '12월 기여도 전체 2위' },
  { name: '박시현', element: 'water', role: '물', record: '고대인의 하루 S등급' },
] as const;
const RETURNING_WINNERS = [
  { name: '민사랑', element: 'earth', role: '땅', record: '12월 미션 모두 S등급' },
  { name: '이현석', element: 'wind', role: '바람', record: '퀴즈 로얄 S등급' },
] as const;

const FORMER_CONTRIBUTION_RECORD = 782.36;
const FIRST_TO_FIFTH_GAPS = [
  { month: '9월', gap: 5488.36 },
  { month: '10월', gap: 2468.50 },
  { month: '11월', gap: 1473.28 },
  { month: '12월', gap: RANKINGS[0].gs - RANKINGS[4].gs },
] as const;

const DECEMBER_MVP = { name: '부희주', title: '새벽 앞에 선 자' } as const;
const DOUBLE_WINNERS = [
  { name: '류은우', months: '4월 · 6월' },
  { name: '김서영', months: '3월 · 7월' },
  { name: DECEMBER_MVP.name, months: '9월 · 12월' },
] as const;
const RIVALS = ['한서현', '이준혁', '정민준', '이태우'] as const;

const PAGE_COUNT = 3;
const NEXT_LABELS = ['12월 기록 보기 →', '월간 MVP 보기 →', '← 우승 축전 보기'] as const;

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
  const [page, setPage] = useState(0);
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

  function goToPage(nextPage: number) {
    setPage(nextPage);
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
          <span className={styles.pageIndex} aria-live="polite">{page + 1} / {PAGE_COUNT}</span>
          <button type="button" className={cn(styles.button, styles.icon)} aria-label="축전 닫기" onClick={onClose}>×</button>
        </div>
      </header>

      <div className={cn(styles.modalContent, page !== 1 && styles.coverContent)} ref={contentRef} tabIndex={-1}>
        {page === 0 && <CelebrationCover />}
        {page === 1 && <CelebrationResults />}
        {page === 2 && <CelebrationMvp />}
      </div>

      <footer className={styles.modalBottom}>
        <div className={styles.modalActions}>
          {page === 1 && (
            <button type="button" className={cn(styles.button, styles.previousPage)} aria-label="이전 쪽: 우승 축전" onClick={() => goToPage(0)}>←</button>
          )}
          <button type="button" className={cn(styles.button, styles.primary, styles.switchPage)} onClick={() => goToPage((page + 1) % PAGE_COUNT)}>
            {NEXT_LABELS[page]}
          </button>
        </div>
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
      <img className={styles.sea} src={CELEBRATION_ASSETS + '2026DEC-Sunken-Temple.webp'} alt="" />
      <div className={styles.bubbles} aria-hidden="true">
        {Array.from({ length: 7 }, (_, index) => <i key={index} />)}
      </div>

      <div className={styles.heroCopy}>
        <p className={styles.label}>12월 최고의 길드</p>
        <h3 id="monthly-celebration-cover"><span>마침내,</span> <span>수면 위로</span></h3>
        <p className={styles.champion}><strong>{CHAMPION.guild}</strong><span>창단 이후 첫 월간 우승</span></p>
        <div className={cn(styles.letter, styles.numeric)}>
          <p>
            9월에 맨 아래에서 출발한 길드가 12월의 1위가 되었습니다.
            석 달을 내리 우승한 슈퍼노바의 연승도 여기서 멈췄습니다.
          </p>
          <p>
            퀴즈 로얄에서는 다섯 명 중 네 명이 S등급을 받았습니다. 어느 길드보다 많은 수입니다.
            2위 루나 네이비와는 단 <strong>{score.format(RANKINGS[0].gs - RANKINGS[1].gs)}점</strong> 차이였습니다.
          </p>
        </div>
      </div>

      <div className={cn(styles.ascent, styles.numeric)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M9 82 C17 82 22 40 31 40 S43 68 52 68 S66 44 74 34" />
        </svg>
        <ol aria-label="아블루션의 월별 길드 순위">
          {ASCENT.map(({ month, rank, gs, x, y }) => (
            <li key={month} style={{ left: x + '%', top: y + '%' }}>
              <span>{month}</span><strong>{rank}위</strong><small>{score.format(gs)}</small>
            </li>
          ))}
          <li className={styles.summit}>
            <span>12월</span><strong>1위</strong><small>{score.format(CHAMPION.gs)}</small>
          </li>
        </ol>
        <img
          className={styles.whale}
          src={CELEBRATION_ASSETS + '2026DEC-Top1Guild-Ablution.webp'}
          width={760}
          height={593}
          alt="햇빛이 쏟아지는 수면을 향해 솟아오르는 아블루션의 흰고래"
        />
      </div>

      <div className={styles.crew}>
        <section className={styles.firstWinners} aria-labelledby="monthly-celebration-first">
          <h4 id="monthly-celebration-first"><strong>생애 첫 월 우승</strong><span>시즌 1부터 통틀어 처음입니다</span></h4>
          <ul>{FIRST_WINNERS.map((member) => <CrewMember key={member.name} {...member} />)}</ul>
        </section>
        <section className={styles.returningWinners} aria-labelledby="monthly-celebration-again">
          <h4 id="monthly-celebration-again"><strong>다시 오른 정상</strong><span>시즌 1 우승 경험자</span></h4>
          <ul>{RETURNING_WINNERS.map((member) => <CrewMember key={member.name} {...member} />)}</ul>
        </section>
      </div>
    </section>
  );
}

function CrewMember({ name, element, role, record }: { name: string; element: string; role: string; record: string }) {
  return (
    <li>
      <img src={CELEBRATION_ASSETS + '2026DEC-element-' + element + '.webp'} alt={role + ' 속성'} width={56} height={56} />
      <p><strong>{name}</strong><span>{record}</span></p>
    </li>
  );
}

function CelebrationResults() {
  return (
    <section className={cn(styles.results, styles.numeric)} aria-label="12월 길드 공식 결산">
      <section aria-labelledby="monthly-celebration-rankings">
        <h3 className={styles.sectionHeading} id="monthly-celebration-rankings">12월 길드 최종 순위</h3>
        <ol className={styles.rankList}>
          {RANKINGS.map(({ guild, logo, gs, guardian, contribution, note }, index) => (
            <li key={guild} className={index === 0 ? styles.champions : undefined}>
              <span className={styles.rank}>{index + 1}위</span>
              <img src={GUILD_LOGOS + logo} alt="" />
              <p className={styles.guild}><strong>{guild}</strong><span>{note}</span></p>
              <p className={styles.gs}><strong>{score.format(gs)}</strong><span>최종 GS</span></p>
              <p className={styles.guardian}><strong>{guardian}</strong><span>길드의 수호신 {score.format(contribution)}점</span></p>
            </li>
          ))}
        </ol>
      </section>

      <div className={styles.recordColumn}>
        <section className={styles.record} aria-labelledby="monthly-celebration-record">
          <h3 className={styles.sectionHeading} id="monthly-celebration-record">시즌 2 최고 기여도</h3>
          <p className={styles.recordValue}><strong>{score.format(CHAMPION.contribution)}</strong><span>{CHAMPION.guardian}</span></p>
          <p>
            한 달 개인기여도가 800점을 넘은 것은 시즌 2에서 처음입니다.
            종전 기록은 11월 이태우의 {score.format(FORMER_CONTRIBUTION_RECORD)}점이었습니다.
          </p>
        </section>
        <section aria-labelledby="monthly-celebration-gap">
          <h3 className={styles.sectionHeading} id="monthly-celebration-gap">1위와 5위의 점수 차</h3>
          <dl className={styles.gaps}>
            {FIRST_TO_FIFTH_GAPS.map(({ month, gap }) => (
              <div key={month}>
                <dt>{month}</dt>
                <dd><i style={{ width: (gap / FIRST_TO_FIFTH_GAPS[0].gap) * 100 + '%' }} /><span>{score.format(gap)}</span></dd>
              </div>
            ))}
          </dl>
          <p className={styles.gapNote}>다섯 길드가 시즌 2에서 가장 가까이 붙은 달이었습니다.</p>
        </section>
      </div>
    </section>
  );
}

function CelebrationMvp() {
  const [stillOnly] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const poster = CELEBRATION_ASSETS + '2026DEC-MVP-Poster.webp';
  const alt = '저무는 시대의 마지막 새벽을 지켜보는 화신 「' + DECEMBER_MVP.title + '」';

  return (
    <section className={styles.mvp} aria-labelledby="monthly-celebration-mvp">
      <div className={styles.incarnation}>
        {stillOnly
          ? <img src={poster} alt={alt} />
          : <video src={CELEBRATION_ASSETS + '2026DEC-MVP.mp4'} poster={poster} aria-label={alt} autoPlay muted loop playsInline />}
      </div>
      <div className={styles.mvpCopy}>
        <p className={styles.label}>2026년의 마지막 월간 MVP</p>
        <h3 id="monthly-celebration-mvp">{DECEMBER_MVP.name}</h3>
        <p className={styles.epithet}>{DECEMBER_MVP.title}</p>
        <p className={styles.mvpStory}>
          9월 「딛고 일어서는 자」에 이은 두 번째 우승입니다.
          류은우, 김서영에 이어 2026년 세 번째 2회 우승자가 되었습니다.
        </p>
        <ul className={styles.doubleWinners} aria-label="2026년 월간 MVP 2회 우승자">
          {DOUBLE_WINNERS.map(({ name, months }) => <li key={name}><strong>{name}</strong><span>{months}</span></li>)}
        </ul>
        <div className={styles.runnerUp}>
          <h4>준우승</h4>
          <p><strong>김서영</strong><span>본선 진출 7회, 역대 최다 타이기록</span></p>
        </div>
        <div className={styles.rivals}>
          <h4>대적자</h4>
          <ul>{RIVALS.map((rival) => <li key={rival}>{rival}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}
