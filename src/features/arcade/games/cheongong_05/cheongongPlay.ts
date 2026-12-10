// @ts-nocheck
/* eslint-disable */
// 천공 미궁 #05 — 플레이 화면 (베타 v1.3 플레이 화면을 그대로 옮김).
// 그리기·입력·타이머만 맡는다. 기록 판정은 서버가 입력 기록을 다시 움직여 계산한다.
//   입력 기록 = [[방향(0위 1오른 2아래 3왼), 타이머 시작 후 ms], ...]  (벽에 막힌 입력도 기록)
import MZ from './cheongongEngine';

const E = MZ, T = MZ.T;
const KEYC = ['#ffb02e', '#d98bff', '#7ee08a'], KEYN = ['금빛', '보랏빛', '초록빛'];
const PORC = ['#4fe3c8', '#ff7cb6', '#ffa24f'];
const REP_DELAY = 400, REP_EVERY = 125, MIN_GAP = 110; // 0.4초 이상 누르고 있어야 계속 이동 · 0.11초에 한 칸보다 빨라지지 않는다
const KEY_WATCHDOG = 750; // 자동 반복 신호가 0.75초 없으면 키를 뗀 것으로 본다
const KEYMAP = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
// 한글 입력 상태에서 e.code가 비어 오는 기기 대비 (W·A·S·D = ㅈ·ㅁ·ㄴ·ㅇ)
const KEYMAP2 = { ArrowUp: 0, w: 0, W: 0, 'ㅈ': 0, ArrowRight: 1, d: 1, D: 1, 'ㅇ': 1, ArrowDown: 2, s: 2, S: 2, 'ㄴ': 2, ArrowLeft: 3, a: 3, A: 3, 'ㅁ': 3 };
const keyDir = (e) => (KEYMAP[e.code] !== undefined ? KEYMAP[e.code] : KEYMAP2[e.key]);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.cg5{--sky:#0d1230;--gold:#ffc94a;--gold2:#ffe7a3;--ink:#fff6e3;--ink2:#efe6d2;position:fixed;inset:0;z-index:2000;touch-action:none;display:flex;flex-direction:column;align-items:center;background:radial-gradient(900px 500px at 50% 0%,#232a6a 0%,transparent 65%),var(--sky);overscroll-behavior:none;color:var(--ink);font:16px/1.55 "Noto Sans KR",system-ui,sans-serif;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
.cg5 *{box-sizing:border-box;min-width:0}
.cg5 .jua,.cg5 .t1,.cg5 .timer,.cg5 .count b,.cg5 .startbtn,.cg5 .goflash,.cg5 .sheet h2{font-family:Jua,"Noto Sans KR",sans-serif;font-weight:400}
.cg5 button{font:inherit;color:inherit;touch-action:manipulation;cursor:pointer}
.cg5 button:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.cg5 .hidden{display:none!important}
.cg5 .hud{width:100%;max-width:760px;padding:10px 12px 6px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center}
.cg5 .t1{font-size:22px;line-height:1.1}
.cg5 .t1 span{font-size:15px;color:var(--ink2);font-family:"Noto Sans KR";font-weight:700;margin-left:6px}
.cg5 .timer{font-size:30px;line-height:1;color:var(--gold2);text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.cg5 .timer.warn{color:#ff8a8a}
.cg5 .bar{grid-column:1/-1;height:8px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}
.cg5 .bar i{display:block;height:100%;width:100%;background:linear-gradient(90deg,#4fe3c8,#ffc94a);transform-origin:left;border-radius:99px}
.cg5 .inv{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:30px}
.cg5 .inv .tag{border-radius:999px;padding:3px 10px;font-size:13px;font-weight:700;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.15);white-space:nowrap}
.cg5 .quit{min-height:40px;padding:6px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.25);font-weight:700;font-size:14px;margin-left:auto}
.cg5 .stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;width:100%}
.cg5 .stage.scroll{display:block;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.cg5 .stage.scroll canvas{margin:8px auto}
.cg5.land{display:grid;grid-template-columns:250px minmax(0,1fr) auto;grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"hud stage pad" "kbd stage pad";align-items:center}
.cg5.land .hud{grid-area:hud;align-self:start;grid-template-columns:minmax(0,1fr);max-width:none;padding:18px 4px 12px 18px;gap:10px}
.cg5.land .hud .t1{font-size:26px}
.cg5.land .hud .t1 span{display:block;margin:4px 0 0}
.cg5.land .timer{text-align:left;font-size:46px}
.cg5.land .inv{flex-direction:column;align-items:flex-start}
.cg5.land .quit{margin-left:0}
.cg5.land .count{flex-wrap:wrap;padding:10px 12px}
.cg5.land .count span{flex-basis:100%;order:3;font-size:14px}
.cg5.land .startbtn{margin-left:auto}
.cg5.land .stage{grid-area:stage;height:100%}
.cg5.land .pad{grid-area:pad;grid-template-columns:repeat(3,82px);grid-template-rows:repeat(3,82px);padding:0 22px 0 10px}
.cg5.land .pad span{display:none}
.cg5.land .pad [data-d="0"]{grid-column:2;grid-row:1}.cg5.land .pad [data-d="3"]{grid-column:1;grid-row:2}.cg5.land .pad [data-d="1"]{grid-column:3;grid-row:2}.cg5.land .pad [data-d="2"]{grid-column:2;grid-row:3}
.cg5.land .kbd{grid-area:kbd;text-align:left;padding:0 6px 18px 18px}
.cg5 .goflash{position:fixed;z-index:5;left:50%;top:50%;transform:translate(-50%,-50%) scale(.8);font-size:clamp(52px,15vw,88px);line-height:1;color:var(--gold2);text-shadow:0 4px 0 #6b4a10,0 0 30px rgba(255,201,74,.8);pointer-events:none;opacity:0;transition:opacity .25s,transform .25s;white-space:nowrap}
.cg5 .goflash.on{opacity:1;transform:translate(-50%,-50%) scale(1.05)}
.cg5 .count.hurry{border-color:#ff8a8a;background:rgba(80,12,24,.75)}.cg5 .count.hurry b{color:#ff9aa4}
.cg5 canvas{display:block;touch-action:none;border-radius:10px}
.cg5 .count{grid-column:1/-1;display:flex;align-items:center;gap:12px;background:rgba(8,10,30,.7);border:1px solid rgba(255,201,74,.5);border-radius:14px;padding:6px 14px;min-height:46px}
.cg5 .count b{font-size:32px;line-height:1;color:var(--gold2);min-width:22px;text-align:center}
.cg5 .count span{font-size:15px;font-weight:700;line-height:1.3;flex:1}
.cg5 .startbtn{min-height:40px;padding:4px 16px;border:0;border-radius:10px;background:linear-gradient(180deg,#ffd76a,#f0a92b);color:#3a2300;font-size:19px;box-shadow:0 3px 0 #a8670e;flex:none}
.cg5 .pad{display:grid;grid-template-columns:repeat(3,72px);grid-template-rows:repeat(2,62px);gap:8px;padding:8px 0 max(14px,env(safe-area-inset-bottom));touch-action:none}
.cg5 .pad button{border-radius:18px;border:1px solid rgba(255,255,255,.25);background:linear-gradient(180deg,#4a57a8,#2b3577);box-shadow:0 4px 0 #161c47;display:grid;place-items:center;touch-action:none}
.cg5 .pad button:active,.cg5 .pad button.on{transform:translateY(3px);box-shadow:0 1px 0 #161c47;background:linear-gradient(180deg,#5d6cc6,#36429a)}
.cg5 .pad svg{width:30px;height:30px;fill:var(--ink)}
@media(max-width:600px){.cg5 .hud{padding:8px 10px 4px;gap:4px 8px}.cg5 .hud .t1{font-size:19px}.cg5 .timer{font-size:26px}.cg5 .inv{gap:4px;min-height:26px}.cg5 .inv .tag{font-size:12px;padding:2px 8px}.cg5 .quit{min-height:34px;padding:3px 10px;font-size:13px}.cg5 .count{min-height:40px;padding:4px 10px;gap:8px}.cg5 .count b{font-size:26px}.cg5 .count span{font-size:13px}.cg5 .startbtn{min-height:36px;font-size:17px;padding:2px 12px}.cg5 .pad{grid-template-columns:repeat(3,66px);grid-template-rows:repeat(2,56px)}}
.cg5 .kbd{font-size:14px;color:var(--ink2);padding:8px 0 14px;text-align:center}
.cg5 .kbd kbd{font:700 13px "Noto Sans KR";border:1px solid rgba(255,255,255,.3);border-bottom-width:3px;border-radius:6px;padding:1px 6px;background:rgba(0,0,0,.3)}
.cg5 .qmodal{position:fixed;inset:0;background:rgba(5,7,22,.72);display:flex;align-items:center;justify-content:center;padding:16px;z-index:20}
.cg5 .sheet{width:min(480px,100%);background:linear-gradient(180deg,#2b3578,#1a2156);border:1px solid rgba(143,156,232,.45);border-radius:22px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.cg5 .sheet h2{margin:0 0 6px;font-size:28px;line-height:1.1;color:var(--gold2)}
.cg5 .sheet p{margin:0;font-size:15px;color:var(--ink)}
.cg5 .sheet .btns{display:flex;gap:8px;margin-top:16px}
.cg5 .sheet .btns button{flex:1;min-height:50px;border-radius:14px;font-weight:700}
.cg5 .sheet .no{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.25)}
.cg5 .sheet .yes{border:0;background:linear-gradient(180deg,#ffd76a,#f0a92b);color:#3a2300}
@media (prefers-reduced-motion:reduce){.cg5 *{animation:none!important;transition:none!important}}
`;

const HTML = `
<div class="hud">
  <div class="t1" data-r="hFloor"></div>
  <div class="timer" data-r="hTime"></div>
  <div class="bar"><i data-r="hBar"></i></div>
  <div class="inv" data-r="hInv"></div>
  <div class="count" data-r="cover"><b data-r="cNum">10</b><span data-r="cMsg">작전 시간</span><button class="startbtn" data-r="btnStart">출발</button></div>
</div>
<div class="stage" data-r="stage"><canvas data-r="board" aria-label="미궁 판"></canvas></div>
<div class="goflash" data-r="goFlash" aria-hidden="true">출발!</div>
<div class="pad" data-r="pad" aria-label="방향 버튼">
  <span></span><button data-d="0" aria-label="위"><svg viewBox="0 0 24 24"><path d="M12 5l8 10H4z"/></svg></button><span></span>
  <button data-d="3" aria-label="왼쪽"><svg viewBox="0 0 24 24"><path d="M5 12l10-8v16z"/></svg></button><button data-d="2" aria-label="아래"><svg viewBox="0 0 24 24"><path d="M12 19L4 9h16z"/></svg></button><button data-d="1" aria-label="오른쪽"><svg viewBox="0 0 24 24"><path d="M19 12L9 20V4z"/></svg></button>
</div>
<div class="kbd" data-r="kbdHint">방향키 또는 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · 판 위에서 밀어도 움직여요</div>
<div class="qmodal hidden" data-r="qmodal"><div class="sheet"><h2>그만할까요?</h2><p>이번 도전은 기록 없이 끝나고, 쓴 도전 횟수는 돌아오지 않아요.</p><div class="btns"><button class="no" data-r="qNo">계속하기</button><button class="yes" data-r="qYes">그만하기</button></div></div></div>
`;

let fontsAdded = false;
function ensureFonts() {
  if (fontsAdded || typeof document === 'undefined') return;
  fontsAdded = true;
  if (document.querySelector('link[data-cg5-font]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.dataset.cg5Font = '1';
  l.href = 'https://fonts.googleapis.com/css2?family=Jua&display=swap';
  document.head.appendChild(l);
}

/**
 * 플레이 화면을 띄운다.
 * opts: { floor, M (엔진 미로), sound, padForce?, onFinish({ result, clearMs, planMs, events, used, par, steps }) }
 * 반환: { destroy() }
 */
export function mountCheongongPlay(host, opts) {
  ensureFonts();
  const root = document.createElement('div');
  root.className = 'cg5';
  root.setAttribute('aria-live', 'polite');
  root.innerHTML = `<style>${CSS}</style>${HTML}`;
  host.appendChild(root);
  const R = (k) => root.querySelector(`[data-r="${k}"]`);
  const cv = R('board'), ctx = cv.getContext('2d');
  const listeners = [];
  const on = (target, ev, fn, o) => { target.addEventListener(ev, fn, o); listeners.push([target, ev, fn, o]); };

  let cell = 0, S = 0, dpr = 1, staticCv = null, fogCv = null, raf = 0, MIN_CELL = 16, scrolling = false, ac = null, destroyed = false;
  const padOn = () => !!(matchMedia('(any-pointer:coarse)').matches || navigator.maxTouchPoints > 0 || opts.padForce);
  const M = opts.M, f = opts.floor;
  const sx0 = M.s % M.n, sy0 = (M.s / M.n) | 0;
  const G = { f, M, rc: M.rc, band: E.bandOf(f), p: M.s, k: 0, s: 0, rot: 0, rotDeg: 0, events: [], used: 0, lastMove: 0, phase: 'plan', t0: 0, planStart: performance.now(), nextRot: 0, vx: sx0, vy: sy0, way: [], face: 1, flash: [], bumpT: 0, bumpD: 0, countT: 0, flashT: 0 };

  function sfx(kind) {
    if (!opts.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const notes = { step: [[660, .03]], bump: [[140, .06]], key: [[880, .07], [1320, .09]], door: [[520, .08]], portal: [[300, .06], [600, .06], [1200, .08]], switch: [[440, .05], [330, .06]], clear: [[523, .1], [659, .1], [784, .1], [1046, .2]], fail: [[300, .15], [200, .25]], rot: [[240, .12]], go: [[784, .12]] }[kind];
      if (!notes) return;
      let t = ac.currentTime;
      for (const [fr, d] of notes) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = kind === 'bump' || kind === 'fail' ? 'square' : 'triangle'; o.frequency.value = fr;
        g.gain.setValueAtTime(kind === 'step' ? .03 : .09, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .02); t += d * .8;
      }
    } catch (e) {}
  }

  // ---- 시작 화면 구성
  R('pad').classList.toggle('hidden', !padOn());
  R('kbdHint').classList.toggle('hidden', padOn());
  R('hFloor').innerHTML = `${f}층<span>${esc(G.band.name)}</span>`;
  const parts = [];
  if (f === G.band.from && G.band.from > 1) parts.push(`새 장치: ${G.band.mech}`);
  if (G.rc.rotate) parts.push(`출발 뒤 ${G.rc.rotate}초마다 판이 돌아가요`);
  parts.push(G.rc.fog ? '길을 외우세요! 출발하면 등불 주변만 보여요' : '길을 계획하고 출발하세요');
  R('cMsg').textContent = '작전 시간 — ' + parts.join(' · ') + ` (걸음 ${M.steps}번까지)`;
  let n = G.rc.plan; R('cNum').textContent = n;
  G.countT = setInterval(() => {
    n--;
    if (n > 0) { R('cNum').textContent = n; if (n <= 3) { sfx('step'); R('cover').classList.add('hurry'); } return; }
    begin();
  }, 1000);

  function begin() {
    if (G.phase !== 'plan') return;
    clearInterval(G.countT); R('cover').style.visibility = 'hidden';
    G.phase = 'play'; G.t0 = performance.now(); G.planMs = Math.min(15000, Math.max(0, Math.round(G.t0 - G.planStart)));
    G.nextRot = G.rc.rotate ? G.rc.rotate * 1000 : 0; sfx('go');
    cv.style.touchAction = 'none'; if (scrolling) follow(true);
    const fl = R('goFlash'), st = R('stage').getBoundingClientRect(), br = cv.getBoundingClientRect();
    fl.style.left = ((Math.max(st.left, br.left) + Math.min(st.right, br.right)) / 2) + 'px';
    fl.style.top = ((Math.max(st.top, br.top) + Math.min(st.bottom, br.bottom)) / 2) + 'px';
    fl.classList.add('on'); clearTimeout(G.flashT); G.flashT = setTimeout(() => fl.classList.remove('on'), 850);
  }
  on(R('btnStart'), 'click', () => begin());

  function layout() {
    if (destroyed) return;
    const land = window.innerWidth >= 860 && window.innerWidth > window.innerHeight * 1.1;
    root.classList.toggle('land', land);
    const padOnNow = !R('pad').classList.contains('hidden');
    const hudEl = root.querySelector('.hud');
    let availW, availH;
    if (land) {
      availW = window.innerWidth - hudEl.offsetWidth - (padOnNow ? R('pad').offsetWidth : 0) - 24;
      availH = window.innerHeight - 24;
    } else {
      const pad = padOnNow ? R('pad').offsetHeight : R('kbdHint').offsetHeight;
      availH = window.innerHeight - hudEl.offsetHeight - pad - 16; availW = Math.min(window.innerWidth, 980) - 20;
    }
    const nn = M.n, fit = Math.max(200, Math.min(availW, availH)) / nn;
    if (fit >= MIN_CELL || G.rc.rotate) { cell = fit; scrolling = false; } else { cell = Math.max(MIN_CELL, availW / nn); scrolling = true; }
    cell = Math.floor(cell * 4) / 4;
    S = Math.round(cell * nn);
    R('stage').classList.toggle('scroll', scrolling);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (S * dpr > 2600) dpr = 2600 / S;
    cv.style.width = cv.style.height = S + 'px';
    cv.width = cv.height = Math.round(S * dpr);
    cv.style.touchAction = scrolling && G.phase === 'plan' ? 'pan-x pan-y' : 'none';
    drawStatic();
    if (scrolling) follow(true);
  }
  function follow(snap) {
    if (!scrolling) return;
    const st = R('stage'), hx = cv.offsetLeft + (G.vx + .5) * cell, hy = cv.offsetTop + (G.vy + .5) * cell;
    const w = st.clientWidth, h = st.clientHeight;
    let tx = st.scrollLeft, ty = st.scrollTop;
    if (snap) { tx = hx - w / 2; ty = hy - h / 2; }
    else {
      if (hx - tx < w * .35) tx = hx - w * .35; else if (hx - tx > w * .65) tx = hx - w * .65;
      if (hy - ty < h * .35) ty = hy - h * .35; else if (hy - ty > h * .65) ty = hy - h * .65;
    }
    st.scrollLeft += snap ? tx - st.scrollLeft : (tx - st.scrollLeft) * .25;
    st.scrollTop += snap ? ty - st.scrollTop : (ty - st.scrollTop) * .25;
  }
  on(window, 'resize', layout);

  function drawStatic() {
    const nn = M.n;
    staticCv = staticCv || document.createElement('canvas');
    staticCv.width = staticCv.height = cv.width;
    const c = staticCv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, S, S);
    c.fillStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < M.N; i++) if (M.mask[i]) c.fillRect((i % nn) * cell + 3, ((i / nn) | 0) * cell + 5, cell, cell);
    for (let i = 0; i < M.N; i++) {
      if (!M.mask[i]) continue;
      const x = (i % nn) * cell, y = ((i / nn) | 0) * cell;
      c.fillStyle = ((i % nn) + ((i / nn) | 0)) % 2 ? '#1d2558' : '#212a62';
      c.fillRect(x, y, cell + .5, cell + .5);
      if (M.t[i] === T.ICE) {
        c.fillStyle = 'rgba(140,220,255,.45)'; c.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = Math.max(1, cell * .06);
        c.beginPath(); c.moveTo(x + cell * .25, y + cell * .7); c.lineTo(x + cell * .55, y + cell * .3); c.moveTo(x + cell * .5, y + cell * .78); c.lineTo(x + cell * .72, y + cell * .48); c.stroke();
      }
    }
    const sx = (M.s % nn + .5) * cell, sy = (((M.s / nn) | 0) + .5) * cell;
    c.strokeStyle = 'rgba(79,227,200,.8)'; c.lineWidth = Math.max(1.5, cell * .07); c.beginPath(); c.arc(sx, sy, cell * .36, 0, 7); c.stroke();
    const w = Math.max(2, cell * .17);
    c.lineCap = 'round';
    const wallSeg = (x1, y1, x2, y2, fake) => {
      c.strokeStyle = '#141a40'; c.lineWidth = w + 2; c.beginPath(); c.moveTo(x1, y1 + 1.5); c.lineTo(x2, y2 + 1.5); c.stroke();
      c.strokeStyle = '#8f9ce8'; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      if (fake) {
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, r = Math.max(2.5, cell * .13);
        c.fillStyle = '#fff3b0';
        for (const [ox, oy, rr] of [[0, 0, r], [(x2 - x1) * .28, (y2 - y1) * .28, r * .55], [-(x2 - x1) * .28, -(y2 - y1) * .28, r * .55]]) {
          c.beginPath(); c.moveTo(mx + ox, my + oy - rr); c.lineTo(mx + ox + rr * .3, my + oy - rr * .3); c.lineTo(mx + ox + rr, my + oy); c.lineTo(mx + ox + rr * .3, my + oy + rr * .3); c.lineTo(mx + ox, my + oy + rr); c.lineTo(mx + ox - rr * .3, my + oy + rr * .3); c.lineTo(mx + ox - rr, my + oy); c.lineTo(mx + ox - rr * .3, my + oy - rr * .3); c.closePath(); c.fill();
        }
      }
    };
    for (let i = 0; i < M.N; i++) {
      if (!M.mask[i]) continue;
      const x = (i % nn) * cell, y = ((i / nn) | 0) * cell;
      for (let d = 0; d < 4; d++) {
        const nb = M.nbr[i * 4 + d];
        if ((d === 1 || d === 2) && nb >= 0) continue;
        const isOpen = M.open[i] & (1 << d), fake = M.fake[i] & (1 << d);
        if (isOpen && !fake) continue;
        if (d === 0) wallSeg(x, y, x + cell, y, fake); else if (d === 1) wallSeg(x + cell, y, x + cell, y + cell, fake);
        else if (d === 2) wallSeg(x, y + cell, x + cell, y + cell, fake); else wallSeg(x, y, x, y + cell, fake);
      }
    }
    c.fillStyle = '#ffd166';
    for (let i = 0; i < M.N; i++) {
      if (!M.block[i]) continue;
      for (let d = 0; d < 4; d++) {
        if (!(M.block[i] & (1 << d))) continue;
        const nb = M.nbr[i * 4 + d]; if (nb < 0) continue;
        const cx = ((i % nn) + (nb % nn) + 1) / 2 * cell, cy = (((i / nn) | 0) + ((nb / nn) | 0) + 1) / 2 * cell;
        const ad = E.OPP[d], ux = E.DX[ad], uy = E.DY[ad], s = cell * .3;
        c.beginPath(); c.moveTo(cx + ux * s, cy + uy * s); c.lineTo(cx - ux * s * .3 - uy * s * .8, cy - uy * s * .3 + ux * s * .8); c.lineTo(cx - ux * s * .3 + uy * s * .8, cy - uy * s * .3 - ux * s * .8); c.closePath();
        c.strokeStyle = '#3a2300'; c.lineWidth = 2; c.stroke(); c.fill();
      }
    }
  }

  function drawKey(x, y, s, col) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = col; ctx.strokeStyle = '#2a1600'; ctx.lineWidth = Math.max(1, s * .08);
    ctx.beginPath(); ctx.arc(-s * .22, 0, s * .22, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillRect(-s * .02, -s * .07, s * .42, s * .14); ctx.strokeRect(-s * .02, -s * .07, s * .42, s * .14);
    ctx.fillRect(s * .26, 0, s * .08, s * .18); ctx.fillStyle = '#2a1600'; ctx.beginPath(); ctx.arc(-s * .22, 0, s * .08, 0, 7); ctx.fill(); ctx.restore();
  }
  function drawBlock(x, y, col, open, kind) {
    const p = cell * .1;
    if (open) { ctx.setLineDash([cell * .12, cell * .1]); ctx.strokeStyle = col; ctx.globalAlpha = .7; ctx.lineWidth = Math.max(1.5, cell * .06); ctx.strokeRect(x + p, y + p, cell - 2 * p, cell - 2 * p); ctx.setLineDash([]); ctx.globalAlpha = 1; return; }
    ctx.fillStyle = col; ctx.fillRect(x + p, y + p, cell - 2 * p, cell - 2 * p);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    if (kind === 'door') { ctx.beginPath(); ctx.arc(x + cell / 2, y + cell * .44, cell * .1, 0, 7); ctx.fill(); ctx.fillRect(x + cell * .46, y + cell * .45, cell * .08, cell * .2); }
    else { for (let k = 1; k <= 3; k++) ctx.fillRect(x + p + (cell - 2 * p) * k / 4 - cell * .025, y + p, cell * .05, cell - 2 * p); }
  }
  function drawHero(x, y, c, face) {
    const r = c * .3;
    const lg = ctx.createRadialGradient(x, y, 1, x, y, c * .9); lg.addColorStop(0, 'rgba(255,214,102,.35)'); lg.addColorStop(1, 'rgba(255,214,102,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(x, y, c * .9, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x, y + r * .95, r * .9, r * .3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff5d6c'; ctx.beginPath(); ctx.ellipse(x, y + r * .45, r * .78, r * .5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6e3'; ctx.strokeStyle = '#3a2300'; ctx.lineWidth = Math.max(1, c * .05);
    ctx.beginPath(); ctx.arc(x, y - r * .1, r * .72, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#4fe3c8'; ctx.beginPath(); ctx.moveTo(x - r * .8, y - r * .35); ctx.quadraticCurveTo(x, y - r * 1.55, x + r * .8, y - r * .35); ctx.closePath(); ctx.fill(); ctx.stroke();
    const ex = face === 1 ? r * .18 : face === 3 ? -r * .18 : 0, ey = face === 0 ? -r * .12 : face === 2 ? r * .1 : 0;
    ctx.fillStyle = '#1a1030';
    ctx.beginPath(); ctx.arc(x - r * .25 + ex, y - r * .05 + ey, Math.max(1.2, r * .11), 0, 7); ctx.arc(x + r * .25 + ex, y - r * .05 + ey, Math.max(1.2, r * .11), 0, 7); ctx.fill();
  }

  function frame(now) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    const nn = M.n, el = G.phase === 'play' ? now - G.t0 : 0;
    if (G.phase === 'play') {
      const left = Math.max(0, G.rc.limit - el);
      R('hTime').textContent = (left / 1000).toFixed(1);
      R('hTime').classList.toggle('warn', left < 10000);
      R('hBar').style.transform = `scaleX(${left / G.rc.limit})`;
      if (G.nextRot && el >= G.nextRot) { G.nextRot += G.rc.rotate * 1000; G.rot = (G.rot + 1) % 4; G.rotDeg += 90; cv.style.transform = `rotate(${G.rotDeg}deg)`; sfx('rot'); }
      if (G.nextRot) { const r = (G.nextRot - el) / 1000; const t = R('rotTag'); if (t) { t.textContent = `회전까지 ${Math.ceil(r)}초`; t.style.color = r < 2 ? '#ff9aa4' : ''; } }
      if (left <= 0) { finish('TIME', G.rc.limit); return; }
    } else if (G.phase === 'plan') { R('hTime').textContent = (G.rc.limit / 1000).toFixed(1); R('hBar').style.transform = 'scaleX(1)'; R('hTime').classList.remove('warn'); }
    const speed = (G.way.length > 2 ? 26 : 15) / 1000 * 16;
    while (G.way.length) {
      const wp = G.way[0];
      if (wp.tele) { G.vx = wp.x; G.vy = wp.y; G.flash.push({ x: wp.x, y: wp.y, t: now }); G.way.shift(); continue; }
      const dx = wp.x - G.vx, dy = wp.y - G.vy, dist = Math.hypot(dx, dy);
      const sp = wp.ice ? speed * 1.6 : speed;
      if (dist <= sp) { G.vx = wp.x; G.vy = wp.y; G.way.shift(); continue; }
      G.vx += dx / dist * sp; G.vy += dy / dist * sp; break;
    }
    if (scrolling && G.phase !== 'plan') follow(false);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(staticCv, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bob = Math.sin(now / 260) * cell * .04;
    for (let i = 0; i < M.N; i++) {
      const t = M.t[i]; if (t === T.FLOOR || t === T.ICE) continue;
      const x = (i % nn) * cell, y = ((i / nn) | 0) * cell;
      if (t === T.KEY) { if (!(G.k & (1 << M.v[i]))) drawKey(x + cell / 2, y + cell / 2 + bob, cell * .8, KEYC[M.v[i]]); }
      else if (t === T.DOOR) drawBlock(x, y, KEYC[M.v[i]], !!(G.k & (1 << M.v[i])), 'door');
      else if (t === T.RED) drawBlock(x, y, '#ff5d6c', G.s === 0, 'gate');
      else if (t === T.BLUE) drawBlock(x, y, '#5aa8ff', G.s === 1, 'gate');
      else if (t === T.SWITCH) {
        ctx.fillStyle = '#10143a'; ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, cell * .34, 0, 7); ctx.fill();
        ctx.fillStyle = G.s === 0 ? '#ff5d6c' : '#5aa8ff'; ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, cell * .24, 0, 7); ctx.fill();
        ctx.strokeStyle = '#fff6e3'; ctx.lineWidth = Math.max(1, cell * .06); ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, cell * .34, 0, 7); ctx.stroke();
      } else if (t === T.PORTAL) {
        const col = PORC[M.v[i] % 3], a = now / 400;
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, cell * .1);
        for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, cell * (.18 + k * .08), a + k * 2, a + k * 2 + 3.6); ctx.stroke(); }
      }
    }
    if (G.rc.fog && G.phase !== 'plan') {
      fogCv = fogCv || document.createElement('canvas');
      if (fogCv.width !== cv.width) fogCv.width = fogCv.height = cv.width;
      const fc = fogCv.getContext('2d'); fc.setTransform(dpr, 0, 0, dpr, 0, 0);
      fc.globalCompositeOperation = 'source-over'; fc.clearRect(0, 0, S, S); fc.fillStyle = '#06081a'; fc.fillRect(0, 0, S, S);
      fc.globalCompositeOperation = 'destination-out';
      const px = (G.vx + .5) * cell, py = (G.vy + .5) * cell, r = G.rc.fog * cell;
      const g = fc.createRadialGradient(px, py, r * (G.rc.fog >= 3 ? .6 : .45), px, py, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      fc.fillStyle = g; fc.beginPath(); fc.arc(px, py, r, 0, 7); fc.fill();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fogCv, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const ex = (M.e % nn) * cell, ey = ((M.e / nn) | 0) * cell, pul = .5 + .5 * Math.sin(now / 300);
    const gl = ctx.createRadialGradient(ex + cell / 2, ey + cell / 2, 1, ex + cell / 2, ey + cell / 2, cell * 1.1);
    gl.addColorStop(0, `rgba(255,214,102,${.55 + .3 * pul})`); gl.addColorStop(1, 'rgba(255,214,102,0)');
    ctx.fillStyle = gl; ctx.fillRect(ex - cell * .6, ey - cell * .6, cell * 2.2, cell * 2.2);
    for (let k = 0; k < 3; k++) { ctx.fillStyle = k % 2 ? '#ffc94a' : '#ffe7a3'; ctx.fillRect(ex + cell * (.18 + k * .2), ey + cell * (.62 - k * .18), cell * (.64 - k * .2), cell * .2); }
    G.flash = G.flash.filter((fl) => now - fl.t < 400);
    for (const fl of G.flash) { const a = 1 - (now - fl.t) / 400; ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc((fl.x + .5) * cell, (fl.y + .5) * cell, cell * (.3 + (1 - a)), 0, 7); ctx.stroke(); }
    let bx = 0, by = 0;
    if (now - G.bumpT < 140) { const k = Math.sin((now - G.bumpT) / 140 * Math.PI) * cell * .12; bx = E.DX[G.bumpD] * k; by = E.DY[G.bumpD] * k; }
    const hx = (G.vx + .5) * cell + bx, hy = (G.vy + .5) * cell + by;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(-G.rotDeg * Math.PI / 180);
    drawHero(0, 0, cell, (G.face + G.rot) % 4); ctx.restore();
  }

  const stepText = () => `남은 걸음 ${M.steps - G.used} / ${M.steps}`;
  function updateInv() {
    const tags = [];
    const keysInMaze = new Set(); for (let i = 0; i < M.N; i++) if (M.t[i] === T.KEY) keysInMaze.add(M.v[i]);
    for (const kc of keysInMaze) tags.push(`<span class="tag" style="border-color:${KEYC[kc]};color:${(G.k & (1 << kc)) ? KEYC[kc] : 'var(--ink2)'}">${KEYN[kc]} 열쇠 ${(G.k & (1 << kc)) ? '✓' : '✕'}</span>`);
    if (G.rc.gates) tags.push(`<span class="tag" style="border-color:${G.s ? '#5aa8ff' : '#ff5d6c'}">지금 열린 문: <b style="color:${G.s ? '#8fc4ff' : '#ff9aa4'}">${G.s ? '파랑' : '빨강'}</b></span>`);
    tags.push(`<span class="tag" data-r="stepTag">${stepText()}</span>`);
    if (G.rc.rotate) tags.push('<span class="tag" data-r="rotTag">회전 준비</span>');
    if (opts.badge) tags.push(`<span class="tag" style="border-color:#4fe3c8">${esc(opts.badge)}</span>`);
    R('hInv').innerHTML = tags.join('') + '<button class="quit" data-r="btnQuit">그만하기</button>';
    R('btnQuit').onclick = askQuit;
  }

  // ---- 입력
  function move(sd) {
    if (G.phase === 'plan') begin();
    if (G.phase !== 'play') return;
    const now = performance.now();
    if (now - G.lastMove < MIN_GAP) return;
    G.lastMove = now;
    const d = (sd - G.rot + 4) % 4, el = Math.round(now - G.t0);
    if (el > G.rc.limit) { finish('TIME', G.rc.limit); return; }
    const r = E.step(M, G.p, G.k, G.s, d);
    G.events.push([d, el]);
    G.face = d;
    if (!r.moved) { G.bumpT = performance.now(); G.bumpD = d; sfx('bump'); return; }
    const nn = M.n; let tele = false;
    for (const c of r.trail) {
      if (c === -1) { tele = true; continue; }
      G.way.push({ x: c % nn, y: (c / nn) | 0, tele, ice: M.t[c] === T.ICE });
      tele = false;
    }
    const prevK = G.k, prevS = G.s;
    G.p = r.p; G.k = r.k; G.s = r.s;
    if (r.ev.includes('portal')) sfx('portal'); else if (r.ev.includes('key')) sfx('key'); else if (r.ev.includes('switch')) sfx('switch'); else if (r.ev.includes('door')) sfx('door'); else sfx('step');
    G.used++;
    if (prevK !== G.k || prevS !== G.s) updateInv();
    const tag = R('stepTag');
    if (tag) { const lft = M.steps - G.used; tag.textContent = stepText(); tag.style.color = lft <= 5 ? '#ff9aa4' : ''; tag.style.borderColor = lft <= 5 ? '#ff5d6c' : ''; }
    if (G.p === M.e) finish('CLEAR', el);
    else if (G.used >= M.steps) finish('STEPS', el);
  }
  let hold = null;
  function press(sd, src) {
    release(); move(sd);
    const h = { sd, src, t: 0, beat: performance.now() };
    h.t = setTimeout(function rep() {
      if (hold !== h) return;
      if (h.src === 'key' && performance.now() - h.beat > KEY_WATCHDOG) { release(); return; }
      move(sd); h.t = setTimeout(rep, REP_EVERY);
    }, REP_DELAY);
    hold = h; markPad(sd);
  }
  function release() { if (hold) { clearTimeout(hold.t); hold = null; } markPad(-1); }
  function markPad(sd) { root.querySelectorAll('.pad button').forEach((b) => b.classList.toggle('on', Number(b.dataset.d) === sd)); }
  const modalOpen = () => !R('qmodal').classList.contains('hidden');
  on(window, 'keydown', (e) => {
    if (G.phase === 'done') return;
    if (modalOpen()) { if (e.key === 'Escape') R('qmodal').classList.add('hidden'); return; }
    const d = keyDir(e); if (d === undefined) return;
    e.preventDefault();
    if (e.repeat) { if (hold && hold.src === 'key' && hold.sd === d) hold.beat = performance.now(); return; }
    press(d, 'key');
  });
  on(window, 'keyup', (e) => {
    if (!hold || hold.src !== 'key') return;
    const d = keyDir(e);
    if (d === hold.sd || e.key === 'Process' || e.key === 'Unidentified' || !e.code) release();
  });
  on(window, 'blur', release); on(window, 'pagehide', release);
  on(document, 'visibilitychange', () => { if (document.hidden) release(); });
  root.querySelectorAll('.pad button').forEach((b) => {
    on(b, 'pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} press(Number(b.dataset.d), 'pad'); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, ev, release);
    on(b, 'pointerleave', (e) => { if (!b.hasPointerCapture || !b.hasPointerCapture(e.pointerId)) release(); });
    on(b, 'contextmenu', (e) => e.preventDefault());
  });
  let sw = null;
  on(cv, 'pointerdown', (e) => { if (scrolling && G.phase === 'plan') return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {} sw = { x: e.clientX, y: e.clientY, d: -1 }; });
  on(cv, 'pointermove', (e) => {
    if (!sw) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { sw = null; release(); return; }
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y, th = Math.max(16, cell * .55);
    if (Math.hypot(dx, dy) < th) return;
    const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    sw.x = e.clientX; sw.y = e.clientY;
    if (d !== sw.d) { sw.d = d; press(d, 'swipe'); }
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(cv, ev, () => { sw = null; release(); });
  for (const ev of ['pointerup', 'pointercancel']) on(window, ev, () => { if (hold && hold.src !== 'key') { sw = null; release(); } });

  function askQuit() {
    if (G.phase === 'done') return;
    release();
    R('qmodal').classList.remove('hidden');
    R('qNo').focus();
  }
  R('qNo').onclick = () => R('qmodal').classList.add('hidden');
  R('qYes').onclick = () => { R('qmodal').classList.add('hidden'); finish('QUIT', 0); };

  function finish(result, ms) {
    if (G.phase === 'done') return;
    release(); clearInterval(G.countT);
    if (G.phase === 'plan') G.planMs = Math.min(15000, Math.round(performance.now() - G.planStart));
    G.phase = 'done';
    sfx(result === 'CLEAR' ? 'clear' : 'fail');
    const payload = { result, clearMs: result === 'CLEAR' ? ms : null, planMs: G.planMs || 0, events: G.events.slice(), used: G.used, par: M.par, steps: M.steps };
    setTimeout(() => { if (!destroyed) opts.onFinish(payload); }, result === 'CLEAR' ? 450 : 250);
  }

  updateInv();
  layout();
  raf = requestAnimationFrame(frame);

  return {
    get phase() { return G.phase; },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf); clearInterval(G.countT); clearTimeout(G.flashT); release();
      for (const [t, ev, fn, o] of listeners) t.removeEventListener(ev, fn, o);
      try { if (ac) ac.close(); } catch (e) {}
      root.remove();
    },
  };
}
