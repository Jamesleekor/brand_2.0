# 월척의 바다 #06 (bigcatch_06) 본편 통합 — 2026-12-24

## 상태
- 서버와 화면 모두 들어갔고 **테스트요원에게만** 보인다 (`available_from = 2099-12-31` + 사전 테스트 허용).
- 모두에게 열기: `supabase/ACTIVATE_BIGCATCH_06_PUBLIC_20261224.sql`, 다시 숨기기: `supabase/HIDE_BIGCATCH_06_20261224.sql`.

## 규칙
- 하루(한국 날짜) 항해 1번, 떡밥 30개. 바다에 새로 들어갈 때마다 출항료(10/30/50). 팔면 그날 항해가 끝난다.
- 팔지 않고 날이 바뀌면 남은 떡밥은 사라지고, 어창의 물고기는 그날 시세로 먼저 팔아야 새로 출항할 수 있다.
- 햇살 연안은 골드가 모자라거나 자산 동결·분담금 미납이어도 있는 만큼(또는 0골드)만 내고 나갈 수 있다. 다른 바다와 상점은 막힌다.
- 판매 금액에는 소득세가 붙고 복지기금으로 간다(`_wt_pay_gold`). 출항료·구입은 `create_transaction`(OTHER, 메모 `[월척의 바다] …`).
- 시세: 하루 한 번, 지난 장날 뒤로 우리 반이 실제로 판 무게로 계산. 판매가 적은 날 널뛰지 않게 고른 가상 판매 150kg을 더해 나눈다. 테스트요원 판매는 제외.
- 항해사: 카일(18)·해루(91)·유스티나(100) 편린을 가진 학생만. 항해 중에는 바꿀 수 없다.
- **일반 기록 = 이번 달 도감 점수.** 어종마다 가장 큰 한 마리, 점수 = 어종 점수 + 크기 가산(최대 50%). 매달 새로 시작, 도감은 영구.
- **공인 도전 = 떡밥 15개로 단 한 번(max_attempts 1).** 일반 기록과 별개라 인증 기준(80%)이 없다. 샛별 낚싯대, 항해사 없음.
  같은 달·같은 바다면 모두 같은 물고기 15마리(순서만 다름). 15마리 합계는 기댓값(1,500/2,250/7,500)의 ±5% 안에서 뽑는다.
  창이 닫혀도 이어서 할 수 있고, 던져 놓은 떡밥은 쓴 것으로 계산한다.
- 순위 점수(official_score) = 표시 점수 × 100,000 + 동점 가르기(공인 도전의 크기 합계). 화면에는 `formatBigcatchScore`로 점수만 보인다.

## 서버 (`supabase/migrations/20261224_02_bigcatch_06_fishing_arcade.sql`)
- 표 9개 `arcade_bigcatch_06_*` (RLS 켬, 직접 접근 없음). 학생 함수 8개: state, enter_sea, cast, land, sell, set_gear, start_challenge, get_challenge.
- 던지기 응답에는 물고기 이름이 없다. 끌어올리기 입력(10ms 단위)을 `arcade_bigcatch_06_replay`가 다시 계산하고, 걸린 시간보다 빨리 온 제출은 놓친 것으로 한다.
- `bigcatchEngine.ts` ↔ `arcade_bigcatch_06_build/_replay`, `bigcatchMarket.ts` ↔ `_weight/_value` 는 같은 정수 계산이다. **한쪽만 고치면 안 된다.**
- 오류 코드 P06F1~P06F9, P06FA~P06FC (`bigcatchRpc.ts`의 MESSAGES).
- 바꾼 기존 함수는 `teacher_freeze_arcade_monthly_period` 하나: 도감 점수를 임시 기록으로 만들지 않는 조건 한 줄. 바꾸기 전 본문은 `brand_backup.function_snapshots`(before_20261224_02_bigcatch_06).

## 화면 (`src/features/arcade/games/bigcatch_06/`)
- `ui/BigcatchArcade.tsx` 입구와 공인 도전 카드 → `bigcatchGame.ts` 전체 화면 게임(Shadow DOM 안이라 웹앱 스타일과 섞이지 않음).
- 그림은 brand-assets `Arcade/006_Fishing`에서 받는다. 단추·게이지 부품과 항해사 전신은 `public/assets/bigcatch`.

## 검사한 것
- 화면 엔진과 서버 엔진 비교 3,000판 일치. 로컬 복제 DB에서 항해·판매·세금·시세·상점·동결·동시 던지기·공인 도전·취소·강제 마감·월말 확정.
- 브라우저: 컴퓨터(1366×768)와 휴대전화(390×800)에서 낚시·판매·상점·연결 끊김·새로고침 뒤 이어 하기·교사 화면.

## 아직 확인하지 못한 것 (E2E)
- [ ] 운영 서버에서 테스트요원으로 항해 한 번, 연습 도전 한 번
- [ ] 학생 크롬북에서 누르는 느낌과 끊김
- [ ] 학생 20명이 동시에 할 때 속도

## 난이도 조정 (2026-12-25)
- 기본 버티는 시간 21초 → 16초. 빗나갔을 때 줄어드는 시간: 노을 바다 1.1초 → 1.25초, 달빛 심해 1.3초 → 1.5초 (햇살 연안 0.8초 그대로).
- 화면 `bigcatchEngine.ts`의 BASE·MODE와 서버 `arcade_bigcatch_06_const()`를 함께 바꿨다 (`20261225_01_bigcatch_06_difficulty.sql`, `20261225_02_bigcatch_06_distance.sql`).
- 끌어올 거리를 모든 바다에서 30% 늘렸다 (바다별 비율 100/120/128 → 130/156/166).

## 교사용 낚시 횟수 (2026-12-25)
- 학생 기간 기록의 "플레이"는 항해 수(하루 한 번)라서 실제 낚시 횟수가 보이지 않았다. `teacher_get_bigcatch_06_period_stats`가 던진 횟수·성공·놓침·바다별 횟수를 따로 센다 (`20261225_03_bigcatch_06_teacher_fishing_stats.sql`).
