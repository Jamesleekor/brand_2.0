// @ts-nocheck
/* eslint-disable */
// 월척의 바다 — 낚시 규칙 엔진. 정수 계산만 쓰고 10ms 단위로 진행한다.
// 서버 함수 arcade_bigcatch_06_build / arcade_bigcatch_06_replay 와 같은 계산이다. 한쪽만 고치면 기록이 어긋난다.
// 물고기의 정체는 서버만 알고, 화면은 싸움 조건(fight)만 받는다. cast 는 검사용이다.
const idiv = (a, b) => Math.trunc(a / b);
const GRACE = 2, PAD = 40; // 판정 여유: 0.02초, 게이지의 0.4%
const G = 10000, TICK = 10; // 게이지 길이, 1틱 = 10ms

// [구역+급, 이름, 최소·최대 크기(0.1cm), 한 줄 설명, 이야기 출처, 전설]
const LIST = {
  jeon: ['1a', '전갱이', 150, 400, '옆줄을 따라 단단한 비늘이 줄지어 있어요.'],
  jeoneo: ['1a', '전어', 150, 300, '가을이 제철이라 가을 전어로 유명해요.'],
  jeong: ['1a', '정어리', 120, 250, '수많은 무리가 한 덩어리처럼 움직여 적을 피해요.'],
  godeu: ['1b', '고등어', 250, 500, '쉬지 않고 헤엄쳐야 숨을 쉴 수 있어요.'],
  hak: ['1b', '학꽁치', 200, 400, '아래턱이 학의 부리처럼 길게 뻗어 있어요.'],
  nol: ['1b', '용치놀래기', 100, 250, '밤에는 모래 속에 들어가 잠을 자요.'],
  dom: ['1c', '참돔', 300, 1000, '붉은 몸에 파란 점이 별처럼 박혀 있어요.'],
  gam: ['1c', '감성돔', 250, 600, '어릴 때는 수컷이다가 자라면 암컷으로 바뀌기도 해요.'],
  dol: ['1c', '돌돔', 250, 700, '단단한 이빨로 소라와 성게 껍데기도 부숴요.'],
  clown: ['1r', '흰동가리', 60, 150, '독이 있는 말미잘 속에서 안전하게 살아요.'],
  butter: ['1r', '나비고기', 80, 200, '꼬리 쪽 검은 점이 눈처럼 보여 적을 속여요.'],
  gasi: ['1r', '가시복', 150, 500, '위험하면 몸을 부풀려 가시를 세워요.'],
  gold: ['1r', '황금 물고기', 200, 500, '소원을 들어준다는 물고기예요.', '어부와 황금 물고기'],
  king: ['1r', '멸치 대왕', 100, 180, '이상한 꿈을 꾸고 꿈풀이를 부탁한 멸치들의 왕이에요.', '전래동화 멸치의 꿈'],
  carp: ['1L', '용문의 잉어', 1000, 2000, '거센 물살을 거슬러 용문에 오르면 용이 된다고 해요.', '등용문 이야기'],
  munyo: ['1L', '문요어', 800, 2000, '새의 날개로 밤하늘을 날고, 나타나면 풍년이 든다고 해요.', '산해경'],
  squid: ['2a', '오징어', 200, 500, '먹물을 뿜어 적의 눈을 가려요.'],
  bol: ['2a', '볼락', 150, 350, '알이 아니라 새끼를 낳는 물고기예요.'],
  jwi: ['2a', '쥐치', 150, 300, '작은 입으로 물을 뿜어 모래 속 먹이를 찾아요.'],
  bang: ['2b', '방어', 500, 1200, '겨울이 되면 기름이 올라 가장 맛있어요.'],
  sam: ['2b', '삼치', 500, 1000, '아주 빠르게 헤엄치며 작은 물고기를 쫓아요.'],
  nong: ['2b', '농어', 400, 1000, '바다와 강어귀를 오가며 살아요.'],
  ray: ['2c', '가오리', 600, 1800, '모래 속에 몸을 숨기고 눈만 내놓아요.'],
  nub: ['2c', '넙치', 400, 1000, '두 눈이 모두 몸의 왼쪽에 있어요.'],
  gal: ['2c', '갈치', 600, 1500, '칼처럼 길고 반짝이며, 서서 헤엄치기도 해요.'],
  sun: ['2r', '개복치', 900, 3000, '몸무게가 1톤을 넘기도 하는 아주 큰 물고기예요.'],
  hwang: ['2r', '황새치', 1500, 4000, '칼처럼 긴 주둥이를 휘둘러 먹이를 잡아요.'],
  lion: ['2r', '쏠배감펭', 200, 380, '화려한 지느러미 가시에 독이 있어요.'],
  yeon: ['2r', '지혜의 연어', 600, 1200, '맛본 사람은 세상의 모든 지혜를 얻는다고 해요.', '아일랜드 신화'],
  hara: ['2r', '하라어', 500, 1500, '머리는 하나인데 몸은 열 개라고 해요.', '산해경'],
  imugi: ['2L', '이무기', 10000, 30000, '오랜 세월을 견디면 용이 되어 하늘로 올라간대요.', '우리나라 전설'],
  isle: ['2L', '섬 물고기', 100000, 300000, '등이 너무 넓어 선원들이 섬인 줄 알고 내렸대요.', '신드바드의 모험'],
  angl: ['3a', '초롱아귀', 200, 1000, '머리에 달린 불빛으로 먹이를 꾀어요.'],
  sbn: ['3a', '샛비늘치', 50, 150, '배에 줄지은 기관으로 스스로 빛을 내요.'],
  ax: ['3a', '도끼고기', 40, 120, '몸이 도끼날처럼 납작하고 배에서 빛이 나요.'],
  oar: ['3b', '산갈치', 2000, 8000, '뼈가 단단한 물고기 가운데 몸이 가장 긴 편이에요.'],
  pel: ['3b', '풍선장어', 400, 1000, '입을 풍선처럼 크게 부풀려 먹이를 삼켜요.'],
  jur: ['3b', '주름상어', 1000, 2000, '아가미가 주름진 옷깃처럼 생긴 상어예요.'],
  giant: ['3c', '대왕오징어', 3000, 12000, '축구공만 한 눈으로 어두운 바다를 봐요.'],
  magui: ['3c', '마귀상어', 2000, 4000, '턱이 앞으로 튀어나와 먹이를 낚아채요.'],
  mega: ['3c', '넓은주둥이상어', 4000, 5500, '큰 입을 벌려 작은 플랑크톤을 걸러 먹어요.'],
  barrel: ['3r', '통안어', 80, 150, '투명한 머리 속에 초록빛 눈이 들어 있어요.'],
  dumbo: ['3r', '덤보문어', 200, 300, '귀처럼 생긴 지느러미를 펄럭이며 헤엄쳐요.'],
  vamp: ['3r', '흡혈오징어', 150, 300, '이름과 달리 피가 아니라 바다에 떨어지는 찌꺼기를 먹어요.'],
  blob: ['3r', '블롭피시', 150, 300, '깊은 물속에서는 평범한 물고기 모습이에요.'],
  pino: ['3r', '괴물 상어', 15000, 40000, '피노키오와 제페토 할아버지를 삼킨 상어예요.', '피노키오의 모험'],
  kun: ['3L', '곤', 300000, 900000, '몇천 리나 되는 몸이 붕이라는 새로 변한대요.', '장자'],
  kraken: ['3L', '크라켄', 50000, 150000, '커다란 다리로 배를 통째로 끌고 들어간대요.', '북유럽 전설'],
};
const SP = {}, POOL = {};
for (const k in LIST) { const [c, n, lo, hi, d, from] = LIST[k]; SP[k] = { c, z: +c[0], g: c[1], n, cm: [lo, hi], d, from: from || '' }; (POOL[c] = POOL[c] || []).push(k); }
const GRADE = { a: '일반', b: '일반', c: '일반', r: '희귀', L: '전설' };
const SPOTS = [null, { n: '햇살 연안', fee: 10 }, { n: '노을 바다', fee: 30 }, { n: '달빛 심해', fee: 50 }];

// 어종별 힘(%): 끌어올 거리에 곱한다. 같은 급의 평균은 늘 100이라 바다의 난이도는 그대로다
const POW = {
  jeong: 94, jeoneo: 100, jeon: 106, nol: 94, hak: 100, godeu: 106, gam: 94, dol: 100, dom: 106, clown: 92, butter: 96, gasi: 100, king: 104, gold: 108, munyo: 96, carp: 104,
  bol: 94, jwi: 100, squid: 106, nong: 94, sam: 100, bang: 106, nub: 94, gal: 100, ray: 106, lion: 92, yeon: 96, hara: 100, sun: 104, hwang: 108, imugi: 96, isle: 104,
  sbn: 94, ax: 100, angl: 106, pel: 94, jur: 100, oar: 106, magui: 94, mega: 100, giant: 106, barrel: 92, blob: 96, dumbo: 100, vamp: 104, pino: 108, kraken: 96, kun: 104 };

// 급마다: 끌어와야 할 거리(cm), 바늘 빠르기(1틱에 가는 거리)
const CLS = {
  a: { dist: 120, sp: 78 }, b: { dist: 175, sp: 86 }, c: { dist: 240, sp: 94 },
  r: { dist: 340, sp: 100 }, L: { dist: 460, sp: 106 },
};
// 바다별 난이도. sp 바늘 빠르기(%), dist 거리(%), blue·yel 칸 넓이(%), life 칸이 머무는 시간(%), miss 빗나갈 때 잃는 틱,
// dy·db 노란·파란 칸이 1틱에 움직이는 거리, react 입질에 반응할 시간(ms), fake 헛입질 최대 횟수, com 일반 물고기 방해 [종류 수, 첫 시각, 간격], rare·leg 희귀·전설 방해
const MODE = [null,
  { n: '이지',     sp: 92,  dist: 130, blue: 115, yel: 170, life: 100, miss: 80,  dy: 0,  db: 0, react: 1500, fake: 1, com: null,         rare: [2, 300, 560], leg: [4, 230, 430] },
  { n: '하드',     sp: 130, dist: 156, blue: 80,  yel: 100,  life: 88,  miss: 125, dy: 9,  db: 0, react: 1300, fake: 2, com: [1, 380, 640], rare: [3, 240, 460], leg: [5, 200, 400] },
  { n: '익스트림', sp: 156, dist: 166, blue: 68,  yel: 62,  life: 80,  miss: 150, dy: 15, db: 8, react: 1100,  fake: 3, com: [2, 260, 500], rare: [4, 200, 400], leg: [5, 160, 380] },
];
const BASE = { ms: 16000, pull: 26, blue: 1900, yel: 620, blueLife: 520, yelLife: 650, miss: 80, vanish: 60, cool: 12, combo: 10, comboMax: 5 };

// 낚싯대: ms 버티는 시간, pull 당기는 힘(%), blue·yel 칸 넓이(%), luck 희귀 확률 가산(천분율), leg 전설 가산(천분율), big 큰 크기
const RODS = {
  oak:   { n: '참나무 낚싯대', price: 0,    ms: 0,    pull: 100, blue: 100, yel: 100, luck: 0,  leg: 0,  big: 0, d: '모두가 처음부터 가진 낚싯대예요.' },
  wind:  { n: '강바람 낚싯대', price: 1000, ms: 5000, pull: 100, blue: 125, yel: 100, luck: 0,  leg: 0,  big: 0, d: '오래 버티고 파란 칸이 넓어 실수를 만회하기 쉬워요.' },
  star:  { n: '샛별 낚싯대',   price: 1250, ms: 2000, pull: 118, blue: 100, yel: 165, luck: 20, leg: 0,  big: 0, d: '노란 칸이 아주 넓어요. 노란 칸을 노리는 실력파에게 좋아요.' },
  moon:  { n: '월광 낚싯대',   price: 3000, ms: 3000, pull: 112, blue: 115, yel: 125, luck: 90, leg: 20, big: 1, d: '희귀와 전설이 더 자주 찾아오고, 큰 물고기가 잘 걸려요.' },
  king:  { n: '용왕의 낚싯대', price: 6000, ms: 5000, pull: 126, blue: 125, yel: 155, luck: 90, leg: 30, big: 1, d: '모든 능력이 뛰어난 꿈의 낚싯대예요.' },
};
// 편린 항해사 (평소 항해에서만. 공인 도전에는 적용되지 않는다)
const NAV = {
  crew:    { n: '초보 낚시꾼', ms: 0,    wait: 0,   luck: 0,  leg: 0,  fee: 100, d: '누구나 처음부터 함께해요.' },
  kyle:    { n: '카일',       ms: 3000, wait: 400, luck: 0,  leg: 0,  fee: 100, d: '파도를 읽어 3초 더 버티고, 입질도 빨라요.' },
  haeroo:  { n: '해루',       ms: 0,    wait: 0,   luck: 40, leg: 0,  fee: 100, d: '보물을 찾는 눈으로 희귀종을 더 자주 만나요.' },
  yustina: { n: '유스티나',   ms: 0,    wait: 0,   luck: 0,  leg: 10, fee: 50,  d: '별길을 알아 출항료가 절반이고, 전설을 더 자주 만나요.' },
};
const ODDS = { rare: 190, leg: 30 }; // 기본 희귀 19%, 전설 3%

function rng(seed) { // 기존 아케이드와 같은 xorshift32
  let s = seed >>> 0 || 0x6d2b79f5;
  const f = (m) => { s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0; return s % m; };
  for (let i = 0; i < 6; i++) f(2); return f;
}

const SKILLS = ['swirl', 'ink', 'clam', 'ghost', 'ice'];
const SKN = { swirl: '소용돌이', ink: '먹물', clam: '조개 방패', ghost: '투명 바늘', ice: '얼음' };
const SKD = { swirl: 250, ink: 300, clam: 350, ghost: 250, ice: 300 };

// 던지는 순간 정해지는 것: 어떤 물고기인가(secret), 어떻게 저항하는가(fight)
function cast(seed, o) { // o: { spot, rod, nav, power 0~100, grade? }
  const r = rng(seed), rod = RODS[o.rod], nav = NAV[o.nav || 'crew'], z = o.spot; let g = o.grade; // k·g를 주면 그 어종·등급으로 (시험용)
  const u = r(1000), v = r(100);
  if (!g) g = u < ODDS.leg + rod.leg + nav.leg ? 'L' : u < ODDS.leg + rod.leg + nav.leg + ODDS.rare + rod.luck + nav.luck ? 'r' : v < 42 ? 'a' : v < 75 ? 'b' : 'c';
  const pool = POOL[z + g], kr = pool[r(pool.length)], k = o.k || kr;
  // 크기: 세게 던질수록, 좋은 낚싯대일수록 큰 쪽으로 (0~1000)
  let q = idiv(r(1001) + r(1001), 2); const tries = (o.power >= 90 ? 1 : 0) + rod.big;
  for (let i = 0; i < tries; i++) q = Math.max(q, idiv(r(1001) + r(1001), 2));
  q = Math.min(1000, q + idiv(o.power, 2));
  // 방해 기술: 희귀는 2종류를 번갈아, 전설은 여러 종류를 더 자주
  const sk = [], M = MODE[z], C = g === 'r' ? M.rare : g === 'L' ? M.leg : M.com;
  if (C) {
    const bag = SKILLS.slice(); for (let i = 4; i > 0; i--) { const j = r(i + 1), t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
    const kinds = bag.slice(0, C[0]);
    for (let at = C[1], i = 0; at < 4000; at += C[2], i++) sk.push({ t: kinds[i % kinds.length], at, end: at + SKD[kinds[i % kinds.length]], x: [r(2600) + 300, r(2600) + 3600, r(2400) + 6900], tap: 0 });
  }
  return {
    secret: { k, q, g }, wait: 900 + r(1700) - nav.wait, fakes: r(M.fake + 1),
    fight: { seed: r(2147483647) + 1, rod: o.rod, nav: o.nav || 'crew', z, dist: idiv(CLS[g].dist * M.dist * POW[k], 10000), sp: idiv(CLS[g].sp * M.sp, 100), sk },
  };
}

// ── 끌어오기
function start(f) {
  const rod = RODS[f.rod], r = rng(f.seed), M = MODE[f.z];
  const s = { f, r, tick: 0, end: idiv(BASE.ms + rod.ms + NAV[f.nav || 'crew'].ms, TICK), lost: 0, ph: r(2 * G), dist: f.dist, M, miss: M.miss, blueLife: idiv(BASE.blueLife * M.life, 100), yelLife: idiv(BASE.yelLife * M.life, 100), blueW: idiv(BASE.blue * rod.blue * M.blue, 10000), yelW: idiv(BASE.yel * rod.yel * M.yel, 10000),
    pull: idiv(BASE.pull * rod.pull, 10), left10: f.dist * 10, blue: null, yel: null, combo: 0, last: -99, over: null, log: [], hits: 0, yh: 0, sk: f.sk.map((x) => Object.assign({}, x)), ev: [] };
  placeB(s); placeY(s); return s;
}
const pos = (s) => (s.ph <= G ? s.ph : 2 * G - s.ph);
function place(s, w, other) { // 바늘과 다른 칸에서 떨어진 자리
  let x = 0; for (let i = 0; i < 12; i++) { x = s.r(G - w); const c = x + idiv(w, 2), n = pos(s); if (Math.abs(c - n) > 1500 && (!other || x + w < other.x - 150 || x > other.x + other.w0 + 150)) break; } return x;
}
function placeB(s) { s.blue = { x: place(s, s.blueW, s.yel), w0: s.blueW, born: s.tick, v: s.M.db ? (s.r(2) ? 1 : -1) * s.M.db : 0 }; }
function placeY(s) { s.yel = { x: place(s, s.yelW, s.blue), w0: s.yelW, born: s.tick, v: s.M.dy ? (s.r(2) ? 1 : -1) * s.M.dy : 0 }; }
const blueNow = (s) => { const b = s.blue, w = Math.max(0, idiv(b.w0 * (s.blueLife - (s.tick - b.born)), s.blueLife)); return { x: b.x + idiv(b.w0 - w, 2), w }; };
const active = (s, t) => s.sk.find((k) => k.t === t && s.tick >= k.at && s.tick < k.end && !(k.t === 'ice' && k.tap >= 3));
const left = (s) => Math.max(0, s.end - s.lost - s.tick); // 남은 틱

const drift = (b) => { if (!b.v) return; b.x += b.v; if (b.x < 0 || b.x > G - b.w0) { b.v = -b.v; b.x += 2 * b.v; } }; // 칸이 좌우로 움직인다
function step(s) {
  s.tick++; drift(s.blue); drift(s.yel);
  if (!active(s, 'ice')) { const v = active(s, 'swirl') ? idiv(s.f.sp * 180, 100) : s.f.sp; s.ph = (s.ph + v) % (2 * G); }
  if (s.tick - s.blue.born >= s.blueLife) { s.lost += BASE.vanish; s.combo = 0; s.ev.push('vanish'); placeB(s); }
  if (s.tick - s.yel.born >= s.yelLife) placeY(s);
  if (left(s) <= 0) s.over = 'TIME';
}
function advance(s, tick) { while (!s.over && s.tick < tick) step(s); }
// 누르기. 반환: yellow / blue / miss / block / ice / cool
function tap(s, tick) {
  advance(s, tick); if (s.over || s.tick - s.last < BASE.cool) return 'cool';
  s.last = s.tick; s.log.push(tick);
  const ice = active(s, 'ice'); if (ice) { ice.tap++; return 'ice'; }
  // 너그러운 판정: 화면과 입력이 늦는 만큼(최대 GRACE틱 전까지) 바늘이 지나온 자리도 인정하고, 칸 양옆에 PAD만큼 여유를 준다
  const p = pos(s), clam = active(s, 'clam'), shut = (q) => clam && clam.x.some((x) => q >= x && q <= x + 850), v = active(s, 'swirl') ? idiv(s.f.sp * 180, 100) : s.f.sp;
  const b = blueNow(s), y = s.yel; let inY = false, inB = false;
  for (let i = 0; i <= GRACE; i++) { const h = (s.ph - v * i + 4 * G) % (2 * G), q = h <= G ? h : 2 * G - h; if (shut(q)) continue; if (q >= y.x - PAD && q <= y.x + y.w0 + PAD) inY = true; if (b.w > 0 && q >= b.x - PAD && q <= b.x + b.w + PAD) inB = true; }
  if (!inY && !inB && shut(p)) { s.lost += idiv(s.miss, 2); s.combo = 0; return 'block'; }
  if (!inY && !inB) { s.lost += s.miss; s.combo = 0; if (left(s) <= 0) s.over = 'TIME'; return 'miss'; }
  const amt = idiv(s.pull * (inY ? 2 : 1) * (100 + BASE.combo * Math.min(s.combo, BASE.comboMax)), 100);
  s.left10 = Math.max(0, s.left10 - amt); s.amt = amt; s.combo++; s.hits++; if (inY) s.yh++;
  if (s.left10 === 0) s.over = 'CATCH'; else if (inY) placeY(s); else placeB(s);
  return inY ? 'yellow' : 'blue';
}
function replay(f, log) { const s = start(f); for (const t of log) if (tap(s, t) === 'cool') throw new Error('INVALID'); if (!s.over) advance(s, 1e6); return s; }

// 크기: 노란 칸을 많이 맞히고 빨리 낚을수록 크다. 항해에서는 운 70% + 솜씨 30%, 공인 도전에서는 솜씨만으로 정한다
const skill = (s) => idiv(600 * s.yh, Math.max(1, s.hits)) + idiv(400 * left(s), s.end);
const finalQ = (q, s, ranked) => (ranked ? skill(s) : idiv(q * 7 + skill(s) * 3, 10));
const sizeOf = (k, q) => SP[k].cm[0] + idiv((SP[k].cm[1] - SP[k].cm[0]) * q, 1000);

// 공인 도전: 바다 한 곳을 골라 떡밥 15개. 모두 샛별 낚싯대. 낚은 어종의 점수를 더한다 (같으면 크기 솜씨로 가른다)
const CH = { n: 15, rod: 'star' };
// 어종별 [난이도 0~100, 점수]. 난이도는 샛별 낚싯대로 네 가지 실력의 모의 낚시를 돌려 잰 값(놓친 비율 + 걸린 시간)
// 점수 기준: 나타날 확률로 본 기댓값이 햇살 100, 노을 150, 심해 500 → 햇살 15마리 = 노을 10마리 = 심해 3마리
const SCORE = { jeong: [6, 52], jeon: [6, 53], jeoneo: [6, 53], bol: [14, 63], squid: [14, 64], jwi: [14, 64], nol: [8, 66], hak: [8, 72], godeu: [9, 78], gam: [10, 93], dol: [11, 98], nong: [21, 99], dom: [11, 104], sam: [22, 108], bang: [23, 116], nub: [30, 155], clown: [17, 165], gal: [32, 167], butter: [17, 172], ray: [33, 178], gasi: [18, 179], king: [18, 185], gold: [19, 192], lion: [46, 260], sbn: [33, 265], yeon: [47, 271], munyo: [26, 280], hara: [49, 281], ax: [36, 290], sun: [50, 292], hwang: [52, 303], carp: [28, 313], angl: [38, 315], imugi: [63, 382], pel: [47, 400], isle: [66, 407], jur: [49, 430], oar: [52, 455], magui: [61, 560], mega: [64, 585], giant: [67, 615], barrel: [78, 740], blob: [79, 755], dumbo: [80, 770], vamp: [82, 785], pino: [83, 800], kraken: [90, 885], kun: [92, 910] };
const score = (k) => SCORE[k][1], hard = (k) => SCORE[k][0];

export { G, TICK, LIST, POW, SP, POOL, GRADE, MODE, SPOTS, CLS, RODS, NAV, ODDS, SKN, BASE, rng, cast, start, advance, tap, replay, pos, blueNow, active, left, CH, SCORE, hard, score, skill, finalQ, sizeOf, idiv };
