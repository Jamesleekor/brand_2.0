# 천공 미궁 #05 (cheongong_05) 본편 통합 — 2026-12-11

## 범위 (1차: 일반 플레이 + 일반 기록)
- 1~30층 공개. 층은 이번 Arcade 기간(월) 안에서 1층부터 차례로 열린다 → 매달 1층부터 다시.
- 하루 25회(한국 날짜)는 **아직 통과하지 못한 층(새 층) 도전에만** 센다. 처음 50회로 공개 → 같은 날 25회로 변경(`20261211_03`).
- 이미 통과한 층 재도전(기록 줄이기)은 횟수 차감 없이 무제한(`20261211_04`). 셈은 매번 계산: 도전을 만들기 직전(서버 확정 시각 기준) 최고 통과 층보다 높은 층이면 1회. 테스트요원(is_test_account)은 제한 없음·모든 층 선택.
- 순위 점수 = 층 × 1,000,000 + (999,999 − 통과 ms). 공용 순위 함수(official_score DESC) 그대로 사용.
  화면에는 "23층 · 41.27초"로 표시(`formatCheongongScore`).
- 공인도전은 아직 열지 않음: VERIFICATION run은 PLAYING 순간 P05M7로 막힘. 학생 화면의 인증 카드도 숨김.
  인증 설정 행은 ENABLED(10/80/3) — 월간 동결(P0260) 방지용, 스타링크와 같은 이유.
- **월말 기록 인증 세션을 열기 전에 천공 미궁 공인도전(같은 층 A/B/C 미공개 미로 3회)을 구현해야 한다.**

## 보안 구조 (스타링크 #04와 같은 모양, 공용 Arcade 함수 변경 없음)
- 미로 은행 `arcade_cheongong_05_mazes` (engine_version `cheongong_05_engine_v1`, 층마다 60개, pool GENERAL).
- `student_create_cheongong_05_run(p_floor)` → 층·하루 횟수 확인 → 공용 `student_create_arcade_run` → 층 기록.
  6분 넘게 끊긴 내 천공 run은 이때 EXPIRED(ABANDONED_REFRESH)로 닫는다.
- PLAYING 트리거가 미로를 무작위로 묶는다(최근 30판 피함) + nonce.
- `student_begin_cheongong_05_run` 이 그때 처음 미로(grid/items/seed)를 준다.
  브라우저는 같은 (층, 시드)로 엔진을 돌려 서버 미로와 같은지 확인한다(다르면 기록 없이 닫고 새로고침 안내).
- `student_submit_cheongong_05_run` — CLEAR는 서버가 입력([방향, ms])을 미로 위에서 다시 움직여 확인
  (입력 간격 ≥100ms, 걸음 한도, 제한 시간, 통과 뒤 입력 금지) + 서버 경과 시간 검사(−0.5초 ~ +20초).
  TIME/STEPS/QUIT는 NOT_CLEARED_* 로 기록 없이 종료. nonce 위조 거절, 같은 내용 재제출은 같은 결과.
- 오류 코드 P05M0~P05M7.

## 파일
- migration: `supabase/migrations/20261211_01_cheongong_05_maze_arcade.sql`, `20261211_02_cheongong_05_maze_bank_v1.sql`
- SQL Editor: `supabase/APPLY_CHEONGONG_05_MAZE_ARCADE_20261211.sql` → `APPLY_CHEONGONG_05_MAZE_BANK_V1_PART1/2/3_20261211.sql` (1~10 / 11~20 / 21~30층, 순서대로)
- 점검/운영: `PREFLIGHT_…`, `POSTCHECK_…`, `PRERELEASE_CHEONGONG_05_TEST_AGENTS_…`, `ACTIVATE_CHEONGONG_05_PUBLIC_…`, `HIDE_CHEONGONG_05_…`
- 프런트: `src/features/arcade/games/cheongong_05/` (엔진 = 베타 engine.js 그대로, 플레이 화면 = 베타 v1.3),
  `ArcadePage.tsx`(카드·탑 지도·Top 10 "층 · 초"·길드 평균 '층 점수'), 기록/운영국 라벨.

## 검증 (2026-12-11, 격리 복제 DB)
- 서버 재생 ↔ JS 엔진: 미로 1,800개 × 4경로 = 7,200건 전부 일치.
- 학생 흐름·보안 42/42 통과(숨김, 사전 테스트, 층 잠금, 31층, 남의 run, nonce 위조, 너무 빠른 제출,
  재제출, 규칙 위반 입력 6종, 표 직접 접근 차단, 하루 50회, 공인도전 차단, 끊긴 run 정리).
- 실제 브라우저(Chromium)에서 키보드로 1·13·23·28층 통과 → 서버 채점 시간과 화면 시간 ms 단위 일치. 터치 방향 버튼·그만하기 확인.
- 운영 DB PREFLIGHT 6/6 통과(읽기 전용).

## 아직 안 한 것
- 공인도전(월말 인증 전 구현), 31~50층(버전 2: 새 엔진 버전 + 새 미로 은행).
- 운영국 기간 기록 표(`teacher_get_arcade_period_records`)는 게임 목록이 고정이라 천공 미궁 행이 아직 나오지 않음.
- React 화면은 사용자 로컬 `npm run build`로 타입 검사 필요(AI는 구문 검사만 함).
