// @ts-nocheck
/* eslint-disable */
// 월척의 바다 — 풍경, 배, 낚시꾼 그리기. 세로 900 기준, 수평선 y=400
const el = (c, x, y, a, b, col, r) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, a, b, r || 0, 0, 7); c.fill(); };
const pa = (c, d, col, sw, sc) => { const p = new Path2D(d); if (col) { c.fillStyle = col; c.fill(p); } if (sw) { c.strokeStyle = sc; c.lineWidth = sw; c.lineCap = c.lineJoin = 'round'; c.stroke(p); } };
const H = 900, HZ = 400;
const lg = (c, y0, y1, ...s) => { const g = c.createLinearGradient(0, y0, 0, y1); s.forEach((x, i) => g.addColorStop(i / (s.length - 1), x)); return g; };
const PAL = [null,
  { sky: ['#5cc3ee', '#a9e4f5', '#fdf3d4'], sea: ['#58cfd6', '#1f9fc0', '#0d6d9c'], glint: 'rgba(255,255,255,.55)', hull: '#b5532f', wash: null },
  { sky: ['#5b3f8f', '#e8698a', '#ffc27a'], sea: ['#f4a07c', '#a4568c', '#3c2d6e'], glint: 'rgba(255,226,170,.6)', hull: '#8f3f35', wash: 'rgba(255,120,90,.13)' },
  { sky: ['#0a1038', '#1d2c70', '#4a5cab'], sea: ['#33478f', '#17235c', '#080d30'], glint: 'rgba(200,220,255,.45)', hull: '#6b3a48', wash: 'rgba(14,20,70,.3)' }];
// 배경 그림 (brand-assets/Arcade/006_Fishing/bg). hy 그림 속 수평선, fx 화면에 꼭 남길 곳
const BG = {}, BGM = [{ hy: 380, fx: 836 }, { hy: 428, fx: 113 }, { hy: 443, fx: 273 }, { hy: 421, fx: 333 }];
function photo(c, W, z) {
  const i = BG[z]; if (!i) return false; const m = BGM[z], iw = i.naturalWidth, ih = i.naturalHeight, k = z ? Math.max(W / iw, HZ / m.hy, (H - HZ) / (ih - m.hy)) : Math.max(W / iw, H / ih);
  const x = z ? Math.min(0, Math.max(W - iw * k, W * .3 - m.fx * k)) : (W - iw * k) / 2, y = z ? HZ - m.hy * k : (H - ih * k) / 2; c.drawImage(i, x, y, iw * k, ih * k); return true;
}
function back(c, W, z) {
  if (photo(c, W, z)) return;
  let q = 4111 * z + 7; const r = (n) => { q = (q * 16807) % 2147483647; return q / 2147483647 * n; }, P = PAL[z];
  c.fillStyle = lg(c, 0, HZ, ...P.sky); c.fillRect(0, 0, W, HZ + 2);
  const cloud = (x, y, w, col) => { el(c, x, y, w, w * .2, col); el(c, x - w * .25, y - w * .17, w * .4, w * .28, col); el(c, x + w * .28, y - w * .11, w * .34, w * .2, col); };
  const hill = (y, h, col, st) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, HZ + 2); c.lineTo(0, y); for (let x = 0; x < W + st; x += st) c.bezierCurveTo(x + st * .3, y - r(h), x + st * .6, y - r(h), x + st, y - r(h * .3)); c.lineTo(W + st, HZ + 2); c.fill(); };
  if (z === 1) {
    el(c, W * .82, 96, 120, 120, 'rgba(255,255,230,.35)'); el(c, W * .82, 96, 62, 62, '#fffbe0');
    for (let i = 0; i < W / 260; i++) cloud(100 + i * 290 + r(80), 90 + r(120), 70 + r(60), 'rgba(255,255,255,.88)');
    hill(352, 120, '#9ccfd0', 330); hill(376, 70, '#6fb58d', 250);
    const n = Math.max(3, Math.floor(W / 150)); // 바닷가 마을
    for (let i = 0; i < n; i++) { const x = 30 + i * (W / n) + r(40), h = 34 + r(22), w = 46 + r(18), y = HZ - 8; c.fillStyle = ['#fff6e2', '#ffe3c4', '#e6f2f7'][i % 3]; c.fillRect(x, y - h, w, h); pa(c, `M${x - 7},${y - h} L${x + w / 2},${y - h - 26} L${x + w + 7},${y - h}Z`, ['#e4593f', '#2f7fb0', '#d98a2e'][i % 3]); c.fillStyle = '#4b7288'; c.fillRect(x + 9, y - h + 12, 10, 12); c.fillRect(x + w - 19, y - h + 12, 10, 12); }
    const lx = W * .13; pa(c, `M${lx - 21},${HZ - 6} L${lx - 13},${HZ - 150} H${lx + 13} L${lx + 21},${HZ - 6}Z`, '#fffaf0'); for (const [y, w] of [[-120, 15], [-72, 17.5]]) pa(c, `M${lx - w},${HZ + y + 24} L${lx - w + 1.4},${HZ + y} H${lx + w - 1.4} L${lx + w},${HZ + y + 24}Z`, '#e4593f'); pa(c, `M${lx - 17},${HZ - 150} h34 v-7 h-34Z M${lx - 10},${HZ - 157} h20 v-22 h-20Z`, '#33526b'); el(c, lx, HZ - 168, 6, 7, '#ffe682'); pa(c, `M${lx - 14},${HZ - 179} L${lx},${HZ - 197} L${lx + 14},${HZ - 179}Z`, '#e4593f');
    c.fillStyle = '#efd9a0'; c.beginPath(); c.moveTo(0, HZ - 10); for (let x = 0; x <= W; x += 120) c.quadraticCurveTo(x + 60, HZ - 16 + r(12), x + 120, HZ - 8); c.lineTo(W, HZ + 8); c.lineTo(0, HZ + 8); c.fill();
  } else if (z === 2) {
    el(c, W * .3, HZ - 20, 230, 230, 'rgba(255,220,150,.22)'); el(c, W * .3, HZ - 20, 150, 150, 'rgba(255,226,160,.35)'); el(c, W * .3, HZ - 20, 92, 92, '#fff0bd');
    for (let i = 0; i < W / 200; i++) { const x = r(W), y = 60 + r(230); el(c, x, y, 90 + r(140), 7 + r(9), i % 2 ? 'rgba(255,190,150,.65)' : 'rgba(130,70,140,.45)'); }
    hill(388, 50, '#a4568c', 520); pa(c, `M${W * .66},${HZ + 2} C${W * .66 + 30},${HZ - 90} ${W * .66 + 70},${HZ - 150} ${W * .66 + 120},${HZ - 156} C${W * .66 + 170},${HZ - 120} ${W * .66 + 210},${HZ - 40} ${W * .66 + 270},${HZ + 2}Z`, '#6f3f78'); pa(c, `M${W * .66 + 120},${HZ - 156} C${W * .66 + 100},${HZ - 90} ${W * .66 + 150},${HZ - 50} ${W * .66 + 130},${HZ + 2} H${W * .66 + 270} C${W * .66 + 210},${HZ - 40} ${W * .66 + 170},${HZ - 120} ${W * .66 + 120},${HZ - 156}Z`, '#552f66');
    for (let i = 0; i < 6; i++) { const x = W * .4 + r(W * .5), y = 80 + r(120), s = 10 + r(9); pa(c, `M${x - s * 2},${y - s * .4} Q${x - s},${y - s} ${x},${y} Q${x + s},${y - s} ${x + s * 2},${y - s * .4}`, null, 3.5, '#4a2a5c'); }
  } else {
    for (let i = 0; i < W / 7; i++) el(c, r(W), r(HZ - 30), .8 + r(1.8), .8 + r(1.8), `rgba(255,255,255,${.35 + r(.6)})`);
    for (const [y, col] of [[120, 'rgba(94,240,200,.17)'], [165, 'rgba(120,170,255,.17)'], [205, 'rgba(190,130,255,.15)']]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= W; x += 200) c.quadraticCurveTo(x + 100, y - 90 + r(120), x + 200, y - 20 + r(40)); c.lineTo(W, y + 110); for (let x = W; x >= 0; x -= 200) c.quadraticCurveTo(x - 100, y + 40 + r(120), x - 200, y + 90); c.fill(); }
    const mx = W * .28; el(c, mx, 170, 170, 170, 'rgba(220,230,255,.1)'); el(c, mx, 170, 110, 110, 'rgba(220,230,255,.16)'); el(c, mx, 170, 76, 76, '#f6f3da'); for (const [x, y, s] of [[-26, -18, 15], [20, 10, 19], [-8, 34, 10], [30, -32, 8]]) el(c, mx + x, 170 + y, s, s * .9, '#dcd7b8');
    hill(380, 40, '#24326f', 420); for (const [f, h, w] of [[.62, 150, 70], [.7, 220, 90], [.8, 120, 80], [.93, 180, 90], [.05, 130, 80]]) { const x = W * f; pa(c, `M${x},${HZ + 2} L${x + w * .22},${HZ - h * .7} L${x + w * .46},${HZ - h} L${x + w * .74},${HZ - h * .55} L${x + w},${HZ + 2}Z`, '#182350'); pa(c, `M${x + w * .46},${HZ - h} L${x + w * .5},${HZ - h * .4} L${x + w * .4},${HZ + 2} H${x} L${x + w * .22},${HZ - h * .7}Z`, '#2f4187'); }
  }
  c.fillStyle = lg(c, HZ, H, ...P.sea); c.fillRect(0, HZ, W, H - HZ);
  const gx = z === 1 ? W * .82 : z === 2 ? W * .3 : W * .28; for (let i = 0; i < 26; i++) { const y = HZ + 6 + i * i * .62, w = 26 + i * 5 + r(40); el(c, gx + r(40) - 20, y, w, 2 + i * .13, z === 1 ? 'rgba(255,255,240,.28)' : z === 2 ? 'rgba(255,232,170,.42)' : 'rgba(240,240,220,.34)'); }
  for (let i = 0; i < W / 14; i++) { const d = r(1), y = HZ + 12 + d * d * 470; el(c, r(W), y, 14 + d * 60, 1.2 + d * 2.6, i % 3 ? 'rgba(255,255,255,.12)' : 'rgba(0,20,60,.1)'); }
}
function waves(c, W, z, T) { for (let i = 0; i < 16; i++) { const y = 425 + (i * 53) % 440, k = (y - 400) / 480, x = ((i * 397 + T * (.008 + k * .014)) % (W + 240)) - 120, a = .5 + .5 * Math.sin(T / 700 + i * 2); c.globalAlpha = a * .8; el(c, x, y + Math.sin(T / 900 + i) * 3, 16 + k * 60, 1.4 + k * 2.4, PAL[z].glint); } c.globalAlpha = 1; }

// 배와 낚시꾼. 원점 = 배 가운데 물 높이. 왼쪽을 향해 낚시한다. 반환: 낚싯대 끝 자리
// 배 뒤쪽 장식 (배 종류마다 다름)
function stern(c, b) {
  if (b === 'sail' || b === 'star') {
    const st = b === 'star', col = st ? '#e9ecff' : '#fff6df', band = st ? '#ffd24a' : '#e4593f';
    pa(c, 'M128,-60 V-372', null, 11, st ? '#caa24a' : '#7d5230'); pa(c, 'M136,-360 C214,-330 236,-220 214,-128 L136,-118Z', col); pa(c, 'M136,-300 C190,-292 224,-262 229,-226 L227,-190 C214,-232 180,-256 136,-262Z', band); pa(c, 'M136,-360 C166,-300 168,-190 136,-118Z', 'rgba(30,60,110,.12)');
    pa(c, `M128,-372 L96,-386 L128,-398Z`, band); if (st) { pa(c, 'M186,-196 l6,13 14,1 -11,9 4,14 -13,-8 -12,8 3,-14 -11,-9 15,-1Z', '#ffd24a'); pa(c, 'M120,-350 C70,-320 60,-250 74,-196 L120,-186Z', col); }
  }
  if (b === 'work') { pa(c, 'M92,-60 V-190 H196 V-66Z', '#fff3dc'); pa(c, 'M80,-190 H208 L198,-212 H92Z', '#2f7fb0'); pa(c, 'M106,-172 h34 v38 h-34Z M150,-172 h34 v38 h-34Z', '#8fd6ea', 4, '#4b7288'); pa(c, 'M176,-212 v-54 h16 v54', '#e4593f'); pa(c, 'M96,-100 h98', null, 5, '#e4593f'); }
}
// 배 그림. k 배율, cx 배 가운데, dx 사람 자리, rim 배 난간 위쪽 선(이 아래만 사람 앞에 다시 그린다). 그림 속 좌표
const BOAT = {}, ROD = {}, BM = {
  row: { k: .74, cx: 341, bot: 233, dx: -6, rim: [[6, 58], [60, 90], [130, 113], [220, 125], [340, 129], [470, 124], [560, 112], [683, 84]] },
  sail: { k: .74, cx: 341, bot: 398, dx: -34, rim: [[6, 222], [60, 254], [130, 278], [220, 290], [340, 294], [470, 291], [560, 284], [701, 262]] },
  work: { k: .74, cx: 350, bot: 331, dx: -56, rim: [[6, 134], [70, 168], [140, 194], [230, 208], [340, 214], [450, 211], [560, 200], [709, 172]] },
  star: { k: .74, cx: 380, bot: 419, dx: -52, rim: [[90, 250], [130, 272], [200, 296], [290, 309], [400, 311], [520, 309], [620, 300], [755, 284]] } };
function hull(c, b, front) {
  const i = BOAT[b], m = BM[b], k = m.k, x = -m.cx * k, y = 30 - m.bot * k; c.save();
  if (front) { c.beginPath(); c.moveTo(x - 20, 60); c.lineTo(x + m.rim[0][0] * k - 20, y + m.rim[0][1] * k); for (const [a, q] of m.rim) c.lineTo(x + a * k, y + q * k); c.lineTo(x + 800 * k, y + m.rim[m.rim.length - 1][1] * k); c.lineTo(x + 800 * k, 60); c.clip(); }
  c.drawImage(i, x, y, i.naturalWidth * k, i.naturalHeight * k); c.restore();
}
// 낚싯대 그림을 잘게 나누어 휘어진 선을 따라 늘어놓는다. (hx,hy) 앞손, a 각도, b 휨 0~1. 반환: 끝 자리(앞손 기준)
const RL = 1000, RG = 205, RS = .27; // 그림 길이, 앞손이 쥐는 곳, 배율
function rodPic(c, i, hx, hy, a, bend) {
  const L = (994 - RG) * RS, ux = Math.cos(a), uy = Math.sin(a), b = bend * 105, ex = ux * L - b * .55, ey = uy * L + b, mx = ux * L * .62 + uy * 6, my = uy * L * .62, f = i.naturalWidth / RL;
  c.save(); c.translate(hx, hy);
  const st = 14, at = (u) => { const v = 1 - u; return [2 * v * u * mx + u * u * ex, 2 * v * u * my + u * u * ey]; };
  c.save(); const a0 = Math.atan2(my, mx); c.rotate(a0); c.scale(RS, -RS); const cut = 262; c.drawImage(i, 0, 0, cut * f, 150 * f, -RG, -50, cut, 150); c.restore(); // 손잡이와 릴은 휘지 않는다
  const u0 = (cut - RG) / (994 - RG); let p = [Math.cos(a0) * (cut - RG) * RS, Math.sin(a0) * (cut - RG) * RS]; const n = Math.ceil((RL - cut) / st), q0 = at(u0), off = [p[0] - q0[0], p[1] - q0[1]];
  for (let j = 0; j < n; j++) { const s0 = cut + j * st, u = Math.min(1, u0 + (1 - u0) * (j + 1) / n), t = at(u), w = 1 - u, e = [t[0] + off[0] * w, t[1] + off[1] * w], d = Math.hypot(e[0] - p[0], e[1] - p[1]); c.save(); c.translate(p[0], p[1]); c.rotate(Math.atan2(e[1] - p[1], e[0] - p[0])); c.scale(1, -RS); c.drawImage(i, s0 * f, 0, Math.min(st, RL - s0) * f, 100 * f, 0, -50, d + .7, 100); c.restore(); p = e; }
  c.restore(); return { x: hx + p[0], y: hy + p[1] };
}
function angler(c, z, o) { // o: { ang 낚싯대 각도, bend 휨 0~1, lean 몸 기울기, rod 색, joy, img 편린 그림, boat }
  const P = PAL[z], star = o.boat === 'star', BI = !o.alone && BOAT[o.boat], RI = ROD[o.rk], dx = BI ? BM[o.boat].dx : 0;
  if (BI) hull(c, o.boat); else if (!o.alone) { stern(c, o.boat);
  pa(c, 'M150,-60 L176,-132', null, 7, '#7d5230'); el(c, 178, -120, 15, 18, '#5b4a3a'); el(c, 178, -120, 10, 12, z === 1 ? '#ffe9a6' : '#ffd45e'); if (z > 1) el(c, 178, -120, 44, 44, 'rgba(255,212,94,.2)'); pa(c, 'M165,-137 h26', null, 5, '#5b4a3a');
  pa(c, 'M-205,-62 C-120,-46 120,-46 214,-74 L206,-60 H-196Z', '#4a2618'); }
  let tip;
  if (o.img) { // 편린 항해사: 포즈 4종. 다리는 배에 가려지고, 낚싯대는 앞손에 쥐여 준다
    const I = o.img, k = 300 / I.h, sx = 38 + dx - o.lean * 9, up = o.joy ? Math.abs(Math.sin(performance.now() / 110)) * 14 : 0, x = sx - I.ax * k, y = 42 - 300 - up, g = I.grip[o.pose], pic = I.p[o.pose];
    const hold = !!g, hx = hold ? x + g[0] * k : -112, hy = hold ? y + g[1] * k : -58, a = hold ? o.ang : -2.05, L = 235, ux = Math.cos(a), uy = Math.sin(a), b = (hold ? o.bend : 0) * 105, ex = ux * L - b * .55, ey = uy * L + b, mx = ux * L * .62 + uy * 6, my = uy * L * .62;
    const rod = () => { if (RI) { tip = rodPic(c, RI, hx, hy, a, hold ? o.bend : 0); return; } c.save(); c.translate(hx, hy); pa(c, `M${-ux * (hold ? 50 : 30)},${-uy * (hold ? 50 : 30)} L${ux * 30},${uy * 30}`, null, 11, '#5b3a22'); pa(c, `M0,0 Q${mx},${my} ${ex},${ey}`, null, 6.5, o.rod); pa(c, `M${ux * 40},${uy * 40 - 1} Q${mx},${my - 2} ${ex},${ey}`, null, 2, 'rgba(255,255,255,.6)'); el(c, ux * 25 + 5, uy * 25 + 10, 10.5, 10.5, '#dfe7ee'); el(c, ux * 25 + 5, uy * 25 + 10, 4.2, 4.2, '#55697a'); c.restore(); };
    if (!hold) rod(); c.save(); c.beginPath(); c.rect(-400, -600, 800, 600); c.clip(); c.drawImage(pic, x, y, I.w * k, 300); c.restore(); // 발끝이 배 밑으로 보이지 않게 자른다
    if (hold) { rod(); c.save(); c.beginPath(); c.arc(hx, hy, 24 * k, 0, 7); c.clip(); c.drawImage(pic, x, y, I.w * k, 300); c.restore(); } // 손이 낚싯대를 감싸도록 손만 한 번 더
    if (!RI) tip = { x: hx + ex, y: hy + ey };
  } else {
  // 몸
  c.save(); c.translate(dx, -42); c.rotate(-o.lean * .16);
  pa(c, 'M-22,-6 L-26,28 h22 L0,2Z M8,-6 L10,28 h23 L30,-6Z', '#28405e'); pa(c, 'M-30,24 h28 v13 h-36 q0,-10 8,-13Z M8,24 h27 v13 h-35 q0,-10 8,-13Z', '#e4593f');
  pa(c, 'M-34,4 C-36,-50 -26,-88 2,-90 C32,-88 40,-50 42,4 C20,14 -14,14 -34,4Z', lg(c, -90, 10, '#ffd84d', '#f0a51f')); pa(c, 'M4,-88 C32,-86 40,-50 42,4 C34,8 26,10 18,11 C24,-30 22,-64 4,-88Z', 'rgba(190,100,10,.28)'); pa(c, 'M-6,-70 V8', null, 3, '#d98a12'); for (const y of [-56, -34, -12]) el(c, -14, y, 3.4, 3.4, '#fff3c4');
  // 머리: 왼쪽 옆얼굴에 가까운 3/4
  el(c, -1, -112, 31, 30, '#ffdcc0'); pa(c, 'M-20,-134 C6,-146 34,-130 31,-100 C30,-90 24,-86 20,-88 C26,-108 12,-122 -20,-126Z', '#5a3524');
  if (o.joy) { pa(c, 'M-24,-114 q5,-7 10,0 M-6,-114 q5,-7 10,0', null, 3.5, '#3a241c'); pa(c, 'M-17,-101 q8,11 16,0Z', '#b43c3c'); } else { el(c, -19, -112, 3.6, 5, '#3a241c'); el(c, -1, -112, 3.6, 5, '#3a241c'); if (o.bend > .35) pa(c, 'M-26,-122 l9,3 M4,-122 l-8,3 M-14,-99 h9', null, 3.2, '#3a241c'); else pa(c, 'M-14,-100 q4,3 8,0', null, 3, '#3a241c'); } el(c, -25, -103, 5, 3.4, 'rgba(255,130,110,.5)'); el(c, 8, -103, 5, 3.4, 'rgba(255,130,110,.5)');
  pa(c, 'M-46,-124 C-30,-136 32,-138 46,-120 C30,-112 -28,-112 -46,-124Z', '#2f7fb0'); pa(c, 'M-27,-128 C-28,-164 28,-166 30,-128 C14,-122 -12,-122 -27,-128Z', '#4aa3d4'); pa(c, 'M-27,-130 C-12,-124 14,-124 30,-130 L30,-137 C14,-131 -12,-131 -27,-137Z', '#fff3c4');
  pa(c, 'M-22,-86 C-8,-76 14,-76 26,-86 C28,-76 22,-70 2,-69 C-14,-70 -22,-76 -22,-86Z M18,-78 q22,6 26,28 l-13,2 q-3,-18 -19,-22Z', '#e4593f');
  // 팔과 낚싯대
  const hx = -44, hy = -46, a = o.ang; c.save(); c.translate(hx, hy); const L = RI ? (994 - RG) * RS : 235, ux = Math.cos(a), uy = Math.sin(a), b = o.bend * 105, ex = ux * L - b * .55, ey = uy * L + b, mx = ux * L * .62 + uy * 6, my = uy * L * .62;
  if (RI) { c.restore(); rodPic(c, RI, hx, hy, a, o.bend); c.save(); } else if (!o.alone) { c.lineCap = 'round'; pa(c, `M${-ux * 42},${-uy * 42} L${ux * 30},${uy * 30}`, null, 11, '#5b3a22'); pa(c, `M0,0 Q${mx},${my} ${ex},${ey}`, null, 6.5, o.rod); pa(c, `M${ux * 40},${uy * 40 - 1} Q${mx},${my - 2} ${ex},${ey}`, null, 2, 'rgba(255,255,255,.6)'); el(c, ux * 16 + 7, uy * 16 + 8, 10, 10, '#c9d3dc'); el(c, ux * 16 + 7, uy * 16 + 8, 4, 4, '#55697a'); } c.restore();
  pa(c, `M22,-66 Q4,-34 ${hx + 6},${hy + 9}`, null, 19, '#e79c1a'); pa(c, `M-14,-70 Q-34,-60 ${hx - 1},${hy}`, null, 18, '#ffcf3f'); el(c, hx - 2, hy, 10, 10, '#ffdcc0'); el(c, hx + 9, hy + 10, 10, 10, '#ffdcc0');
  const t = -o.lean * .16, px = hx + ex, py = hy + ey; c.restore(); tip = { x: dx + px * Math.cos(t) - py * Math.sin(t), y: px * Math.sin(t) + py * Math.cos(t) - 42 };
  }
  if (o.alone) return tip;
  // 배 앞면
  if (BI) { hull(c, o.boat, true); return tip; }
  pa(c, 'M-222,-72 C-120,-44 120,-44 236,-92 C226,-30 190,16 160,24 H-150 C-190,10 -214,-28 -222,-72Z', star ? '#22336f' : o.boat === 'work' ? '#2c7488' : o.boat === 'sail' ? '#8a5a34' : P.hull); pa(c, 'M-214,-46 C-110,-18 116,-18 226,-60 M-196,-16 C-100,8 110,8 206,-24', null, 4, 'rgba(40,10,10,.3)'); pa(c, 'M-224,-74 C-120,-46 120,-46 238,-94', null, 13, '#ffe2b0'); pa(c, 'M-224,-78 C-120,-50 120,-50 238,-98', null, 3, '#fff'); pa(c, 'M70,-46 a19,19 0 1 0 .1,0Z M70,-36 a9,9 0 1 1 -.1,0Z', '#fff'); pa(c, 'M70,-46 v10 M70,-18 v10 M51,-27 h10 M79,-27 h10', null, 7, '#e4593f');
  if (star) for (const [x, y, s] of [[-150, -30, 1], [-90, -14, .7], [-20, -10, 1], [130, -24, .8], [180, -44, 1]]) { c.save(); c.translate(x, y); c.scale(s, s); pa(c, 'M0,-12 l4,8 9,1 -7,6 2,9 -8,-5 -8,5 2,-9 -7,-6 9,-1Z', '#ffd24a'); c.restore(); }
  return tip;
}
// 항구 어시장 (아침)
function harbor(c, W) {
  if (photo(c, W, 0)) return;
  let q = 991; const r = (n) => { q = (q * 16807) % 2147483647; return q / 2147483647 * n; };
  c.fillStyle = lg(c, 0, 420, '#7cc4ea', '#ffe0b8', '#ffc48f'); c.fillRect(0, 0, W, 430); el(c, W * .5, 400, 190, 190, 'rgba(255,240,200,.5)'); el(c, W * .5, 400, 92, 92, '#fff6d6');
  for (let i = 0; i < W / 240; i++) { const x = r(W), y = 60 + r(170); el(c, x, y, 90 + r(70), 13, 'rgba(255,255,255,.7)'); el(c, x - 20, y - 13, 42, 20, 'rgba(255,255,255,.7)'); }
  c.fillStyle = lg(c, 410, 660, '#ffd9a8', '#4fb4c8', '#1f86a8'); c.fillRect(0, 410, W, 260); for (let i = 0; i < 30; i++) el(c, r(W), 425 + r(180), 20 + r(50), 2, 'rgba(255,255,255,.4)');
  for (let i = 0; i < W / 330; i++) { const x = 120 + i * 330 + r(60), s = .7 + r(.3); c.save(); c.translate(x, 500); c.scale(s, s); pa(c, 'M0,0 V-190', null, 7, '#6b4630'); pa(c, 'M6,-180 C60,-150 66,-80 54,-30 L6,-24Z', i % 2 ? '#fff6df' : '#f4b8a0'); pa(c, 'M-70,-10 C-30,6 40,6 86,-18 C80,20 60,34 44,36 H-40 C-58,30 -68,14 -70,-10Z', ['#b5532f', '#2c7488', '#8a5a34'][i % 3]); c.restore(); }
  c.fillStyle = lg(c, 620, 900, '#b98657', '#7d5230'); c.fillRect(0, 620, W, 280); for (let y = 660; y < 900; y += 44) pa(c, `M0,${y} H${W}`, null, 4, 'rgba(70,35,15,.35)'); pa(c, `M0,622 H${W}`, null, 14, '#e6bd86');
  const stall = (x, a, b) => { c.save(); c.translate(x, 0); pa(c, 'M-150,330 V720 M150,330 V720', null, 13, '#6b4630'); c.fillStyle = '#8d5c37'; c.fillRect(-160, 590, 320, 130); c.fillStyle = '#a8713d'; c.fillRect(-168, 576, 336, 22); for (let i = 0; i < 8; i++) pa(c, `M${-176 + i * 44},300 h44 l${(i - 3.5) * 5},96 a22,18 0 0 1 -44,0Z`, i % 2 ? '#fff6e6' : a); for (let i = 0; i < 4; i++) { const k = -138 + i * 72; c.fillStyle = '#d9f1fa'; c.fillRect(k, 548, 62, 30); el(c, k + 20, 548, 20, 9, b); el(c, k + 42, 545, 18, 8, '#8fb6d6'); } el(c, 0, 440, 17, 22, '#ffe08a'); el(c, 0, 440, 46, 50, 'rgba(255,220,130,.25)'); c.restore(); };
  stall(W * .1, '#e4593f', '#ff9a86'); stall(W * .9, '#2f7fb0', '#ffc93c');
}

const seat = (b) => 4 + (BOAT[b] ? BM[b].dx : 0);

export { el, pa, seat, BG, BOAT, ROD, harbor, PAL, back, waves, angler, HZ };
