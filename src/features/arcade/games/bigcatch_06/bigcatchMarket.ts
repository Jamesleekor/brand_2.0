// @ts-nocheck
/* eslint-disable */
// 월척의 바다 — 무게와 값. 서버 함수 arcade_bigcatch_06_weight / _value 와 같은 정수 계산이다 (실제 판매 금액은 서버가 정한다).
import * as E from './bigcatchEngine';
const idiv = E.idiv;
// 적재 무게(0.1kg)와 보통 크기 한 마리의 기준값(골드). 1kg당 값이 어종마다 달라서 '무엇을 실을까'가 고민이 된다
// 마법 어창이 큰 물고기를 줄여 싣기 때문에, 실제 몸무게가 아니라 '적재 무게'다
const T = {
  jeon: [5, 5], jeoneo: [4, 6], jeong: [3, 3], godeu: [12, 11], hak: [8, 10], nol: [10, 8], dom: [30, 36], gam: [26, 27], dol: [28, 38],
  clown: [6, 16], butter: [8, 18], gasi: [20, 30], gold: [15, 40], king: [5, 22],
  squid: [8, 8], bol: [9, 12], jwi: [10, 9], bang: [38, 38], sam: [26, 30], nong: [30, 28], ray: [52, 48], nub: [40, 52], gal: [34, 44],
  sun: [90, 95], hwang: [80, 110], lion: [20, 40], yeon: [40, 72], hara: [35, 66],
  angl: [22, 24], sbn: [8, 11], ax: [7, 8], oar: [60, 72], pel: [30, 38], jur: [50, 50], giant: [110, 125], magui: [85, 98], mega: [100, 98],
  barrel: [12, 36], dumbo: [14, 40], vamp: [18, 44], blob: [22, 44], pino: [95, 145],
};
const KEYS = Object.keys(T);
const RATE = 76; // 전체 조절 값(%). 골드가 너무 풀리면 이 숫자 하나만 낮추면 된다
const BOATS = {
  row:  { n: '조각배',      cap: 150, price: 0,    d: '작지만 정든 첫 배예요.' },
  sail: { n: '돛단배',      cap: 175, price: 500, d: '바람을 타고 조금 더 실어요.' },
  work: { n: '고기잡이배',  cap: 200, price: 1500, d: '튼튼한 어창으로 넉넉히 실어요.' },
  star: { n: '별바다 범선', cap: 240, price: 3500, d: '선장이라면 누구나 꿈꾸는 배예요.' },
};
const mult = (q) => 650 + idiv(q * 7, 10);                               // 크기 배율 0.65~1.35 (천분율)
const weight = (k, q) => Math.max(1, idiv(T[k][0] * mult(q) + 500, 1000));
const ZV = [0, 92, 132, 178]; // 바다별 값(%). 어려운 바다일수록 비싸다
const value = (k, q, idx) => Math.max(1, idiv(T[k][1] * mult(q) * idx[k] * idiv(RATE * ZV[E.SP[k].z], 10) + 50000000, 100000000)); // 기준값 × 크기 × 시세(%) × 전체 조절 값(%)
// 가장 비싸게 싣는 조합 (배낭 문제). fish: [{w, v}]
function best(fish, cap) {
  const n = fish.length, d = Array.from({ length: n + 1 }, () => new Array(cap + 1).fill(0));
  for (let i = 1; i <= n; i++) for (let c = 0; c <= cap; c++) { const f = fish[i - 1]; d[i][c] = d[i - 1][c]; if (f.w <= c && d[i - 1][c - f.w] + f.v > d[i][c]) d[i][c] = d[i - 1][c - f.w] + f.v; }
  const pick = []; for (let i = n, c = cap; i > 0; i--) if (d[i][c] !== d[i - 1][c]) { pick.push(i - 1); c -= fish[i - 1].w; }
  return { v: d[n][cap], pick };
}

export { T, KEYS, BOATS, RATE, ZV, weight, value, best };
