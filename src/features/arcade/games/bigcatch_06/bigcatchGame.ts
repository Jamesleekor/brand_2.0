// @ts-nocheck
/* eslint-disable */
// 월척의 바다 — 화면과 진행. 규칙은 bigcatchEngine(낚시)과 bigcatchMarket(무게·값)에 있다.
// 골드·시세·도감·판매·물고기의 정체는 모두 서버가 정한다. 이 파일은 서버 응답을 그려 줄 뿐이다.
import * as E from './bigcatchEngine';
import * as M from './bigcatchMarket';
import * as V from './bigcatchScene';
import { BIGCATCH_CSS, BIGCATCH_HTML } from './bigcatchMarkup';
import { NAV_POSE, UI_DIR, boatImage, fishFull, fishThumb, iconImage, navImage, rodImage, seaImage } from './bigcatchAssets';

/**
 * host 안에 게임을 펼친다. 반환값을 부르면 모두 정리한다.
 * api: getState, enter, cast, land, sell, gear, startChallenge, getChallenge (모두 Promise, 실패하면 한국어 메시지를 담은 Error)
 * opts: { sessionId 공인 도전 세션 번호 또는 null, canChallenge, openRank 바로 공인 도전 창 열기, onExit, onRecorded }
 */
export function mountBigcatch(host, api, opts) {
const root = host.shadowRoot || host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>${BIGCATCH_CSS}</style>${BIGCATCH_HTML}`;
const A = V, $ = (i) => root.getElementById(i), cv = $('cv'), c = cv.getContext('2d');
let dead = false, raf = 0; const timers = new Set(), later = (f, ms) => { const t = window.setTimeout(() => { timers.delete(t); if (!dead) f(); }, ms); timers.add(t); return t; };
const show = (i, on) => $(i).classList.toggle('hide', !on), fmt = (n) => Number(n).toLocaleString('ko-KR'), kg = (w) => (w / 10).toFixed(1) + 'kg';
const cm = (n) => (n >= 10000 ? (n / 1000).toFixed(1) + 'm' : (n / 10).toFixed(1) + 'cm'), KS = Object.keys(E.SP), TOTAL = KS.length;
const isBig = (q) => q >= 780, RODC = { oak: '#a8713d', wind: '#3fa7a0', star: '#5b6fe0', moon: '#c9b8ff', king: '#ffcf3f' }, GC = { '일반': '#ffffff', '희귀': '#c79bff', '전설': '#ffd24a' };
const jo = (s, a, b) => s + (((s.charCodeAt(s.length - 1) - 44032) % 28) ? a : b), points = (k, q) => E.score(k) + E.idiv(E.score(k) * q, 2000);
const seenKey = 'brand2-bigcatch-06-help';

// ── 서버 상태
let sv = null; const sel0 = {}; // sel0: 항해마다 골라 둔 짐 (새로고침하면 비워진다)
function apply(st) {
  sv = { gold: Number(st.gold || 0), own: st.rods, rod: st.rod, boats: st.boats, boat: st.boat, nav: st.nav, navs: st.navs, col: st.dex || {}, month: st.month || {}, score: st.month_score || 0, stat: st.stat || {},
    idx: st.market.idx, prev: st.market.prev, hot: st.market.hot || {}, done: st.done, test: st.is_test, frozen: st.frozen, open: st.challenge, voy: st.voyage ? { ...st.voyage, sel: sel0[st.voyage.id] || [] } : null };
}
const refresh = () => api.getState().then((st) => { if (!dead) { apply(st); if (mode === 'port') port(); else ui(); } });
let toastT = 0; function toast(m) { $('toast').textContent = m; show('toast', 1); clearTimeout(toastT); toastT = later(() => show('toast', 0), 4200); }
let busy = false; // 서버에 보내는 동안 같은 단추를 두 번 누르지 않게 한다
async function call(f) { if (busy) return null; busy = true; try { return await f(); } catch (e) { if (!dead) { toast(e.message); await refresh().catch(() => {}); } return null; } finally { busy = false; } }
const hasNav = (k) => sv.navs.includes(k);
const rec = (k) => (sv.col[k] && sv.col[k].q !== undefined ? sv.col[k] : null), found = (z) => KS.filter((k) => rec(k) && (!z || E.SP[k].z === z)), cap = () => M.BOATS[sv.boat].cap;
// 출항료: 바다에 새로 들어갈 때마다 낸다. 항구에 들렀다가 같은 바다로 돌아가면 내지 않는다
// 햇살 연안은 골드가 모자라도 있는 만큼만 내고 나갈 수 있다 (0골드인 학생도 언제나 낚시할 수 있게)
const fee = (z) => Math.round(E.SPOTS[z].fee * E.NAV[sv.nav].fee / 100);

// ── 그림 준비
const mk = (w, h) => { const x = document.createElement('canvas'); x.width = Math.max(1, Math.ceil(w)); x.height = Math.max(1, Math.ceil(h)); return x; }, IMG = {};
const thumb = Object.fromEntries(KS.map((k) => [k, fishThumb(k)])), pre = {};
const preload = (k) => (pre[k] = pre[k] || Object.assign(new Image(), { src: fishFull(k) })).decode().catch(() => {});
for (const [n, m] of Object.entries(NAV_POSE)) { const p = m.src.map((s) => Object.assign(new Image(), { src: s })); Promise.all(p.map((i) => i.decode())).then(() => { IMG[n] = { p, w: m.w, h: m.h, ax: m.ax, grip: m.grip }; }, () => {}); }
const POSE = { charge: 1, bite: 1, fight: 1, land: 2, lost: 3 }; // 나머지는 0 기다리기
let S = 1, W = 1600, bg = [];
function fit() { const b = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 1.5); if (!b.width || !b.height) return; cv.width = Math.round(b.width * d); cv.height = Math.round(b.height * d); S = cv.height / 900; W = cv.width / S; bg = []; }
const ro = new ResizeObserver(fit); ro.observe($('stage')); fit();
const scene = (z) => { if (!bg[z]) { const x = mk(cv.width, cv.height), q = x.getContext('2d'); q.scale(S, S); if (z) V.back(q, W, z); else V.harbor(q, W); bg[z] = x; } return bg[z]; };
const ic = (n) => `<img class="ic" alt="" src="${iconImage(n)}">`, seaPic = seaImage;
// 배경·배·낚싯대 그림은 받는 대로 바꿔 끼운다 (받기 전이나 실패하면 코드로 그린 그림)
const need = (src, f) => { const i = new Image(); i.src = src; return i.decode().then(() => f(i), () => {}); };
for (const z of [0, 1, 2, 3]) need(seaPic(z), (i) => { V.BG[z] = i; bg[z] = null; });
for (const k in M.BOATS) need(boatImage(k), (i) => { V.BOAT[k] = i; });
for (const k in E.RODS) need(rodImage(k), (i) => { V.ROD[k] = i; });
const UI = {}; for (const n of ['gauge', 'needle', 'timer', 'bob', 'bang', 'mark', 'rail']) need(`${UI_DIR}/${n}.webp`, (i) => { UI[n] = i; }); need(iconImage('bait'), (i) => { UI.bait = i; });

// ── 진행
let mode = 'load', t0 = 0, T = 0, power = 0, cur = null, fight = null, ch = null, fx = [], drops = [], bob = { x: 0, y: 0 }, tug = 0, flash = 0, shake = 0, bitAt = 0, joy = 0, lastSay = '';
const say = (s) => { if (s === lastSay) return; lastSay = s; $('say').textContent = s; show('say', !!s); };
const spot = () => (ch ? ch.z : sv.voy ? sv.voy.sea : 0), rod = () => (ch ? E.CH.rod : sv.rod), nav = () => (ch ? 'crew' : sv.nav);
const set = (m) => { mode = m; t0 = performance.now(); if (m === 'idle') { cur = fight = null; idleSay(); } ui(); };
let landed = false; // 바다에 막 도착했는가
const idleSay = () => say(ch ? `떡밥 ${E.CH.n - ch.i}개 남음, 지금 ${fmt(ch.total)}점. 길게 눌러 던지세요` : landed && sv.voy.bait && sv.voy.sea > 1 ? ['', '', '하드 모드! 바늘이 빠르고 노란 칸이 움직여요', '익스트림 모드! 두 칸이 모두 움직이고 방해가 쏟아져요'][sv.voy.sea] : sv.voy.bait ? '화면을 길게 눌러 떡밥을 던지세요' : (sv.voy.fish.length ? '떡밥을 다 썼어요. 화면을 누르면 짐을 실으러 가요!' : '떡밥을 다 썼어요. 화면을 누르면 항구로 가요'));
const paused = () => ['load', 'net', 'help', 'shop', 'col', 'rank', 'rEnd', 'reveal', 'pack', 'sold'].some((i) => !$(i).classList.contains('hide'));
const tot = () => sv.voy.fish.reduce((a, f) => a + M.weight(f.k, f.q), 0);
function ui() {
  const port = mode === 'port'; show('port', port); if (port) { say(''); show('mini', 0); }
  $('pWhere').textContent = ch ? `${ch.practice ? '연습' : '공인'} 도전 · ${E.SPOTS[spot()].n}` : port ? '햇살 항구' : E.SPOTS[spot()].n;
  $('p1').innerHTML = ch ? `${ic('bait')}떡밥 <b>${E.CH.n - ch.i}</b>` : port ? `${ic('book')}어종 <b>${found().length}/${TOTAL}</b>` : `${ic('bait')}떡밥 <b>${sv.voy.bait}</b>`;
  $('p2').innerHTML = ch ? `${ic('trophy')}점수 <b>${fmt(ch.total)}</b>` : port ? `골드 <b>${fmt(sv.gold)}</b>` : `${ic('cargo')}어창 <b>${sv.voy.fish.length}마리</b> ${kg(tot())}`;
  show('p3', port); $('p3').innerHTML = `${ic('trophy')}도감 점수 <b>${fmt(sv.score)}</b>`; show('bHome', mode === 'idle'); $('bHome').textContent = ch ? '잠시 멈추기' : '항구에 들르기'; show('bExit', port);
}
function press() {
  if (paused() || mode === 'port') return; const n = performance.now() - t0;
  if (mode === 'idle') { if (!ch && !sv.voy.bait) { if (sv.voy.fish.length) openPack(); else port(); return; } set('charge'); say('힘이 가득 찼을 때 떼세요!'); }
  else if (mode === 'wait') { if (n > 250) { bitAt += 600; float('아직이에요!', bob.x, bob.y - 60, '#fff'); } }
  else if (mode === 'bite') { fight = E.start(cur.fight); fight.t0 = performance.now(); burst(bob.x, bob.y, 26); set('fight'); say(''); }
  else if (mode === 'fight') strike();
}
function release() {
  if (mode !== 'charge') return; power = pw(performance.now() - t0); if (performance.now() - t0 < 160) { set('idle'); say('길게 눌러 힘을 모으세요'); return; }
  const p = power, me = (castNo += 1); set('fly'); say(p >= 90 ? '완벽한 던지기!' : ''); landed = false;
  api.cast(p, ch ? ch.id : null).then((r) => { if (dead || me !== castNo || mode !== 'fly') return;
    if (r.finished) { ch.done = true; next(); return; } cur = { id: r.id, wait: r.wait, fakes: r.fakes, fight: r.fight }; if (ch) ch.i = E.CH.n - r.left; else sv.voy.bait = r.left; ui();
  }).catch((e) => { if (dead || me !== castNo) return; set('idle'); toast(e.message); refresh().catch(() => {}); });
}
let castNo = 0; const pw = (ms) => { const u = (ms / 700) % 2; return Math.round((u < 1 ? u : 2 - u) * 100); };
// 누름은 마지막으로 그린 화면(fight.tick)을 기준으로 판정한다. 느린 컴퓨터에서도 보이는 대로 맞는다
const now10 = () => Math.floor((performance.now() - fight.t0) / 10);
function strike() {
  const r = E.tap(fight, fight.tick), G = gauge(), nx = G.x + E.pos(fight) / E.G * G.w; if (r === 'cool') return;
  if (r === 'yellow' || r === 'blue') { tug = r === 'yellow' ? 1 : .6; flash = r === 'yellow' ? 1 : .5; float((r === 'yellow' ? '강하게! ' : '') + '-' + Math.round(fight.amt / 10) + 'cm', nx, G.y - 150, r === 'yellow' ? '#ffd23f' : '#d8f3ff', r === 'yellow'); burst(bob.x, bob.y, r === 'yellow' ? 18 : 8); if (fight.combo >= 3) fx = fx.filter((p) => !p.s.endsWith('연속!')), float(fight.combo + '연속!', G.x + G.w / 2, G.y - 200, '#fff'); }
  else if (r === 'miss') { shake = 8; float('빗나감! 시간 감소', nx, G.y - 150, '#ffb3a3'); } else if (r === 'block') { shake = 6; float('조개에 막혔어요', nx, G.y - 150, '#fff'); } else if (r === 'ice') { shake = 4; const k = E.active(fight, 'ice'); float(k ? '얼음을 깨요!' : '깨졌어요!', nx, G.y - 150, '#c9f2ff'); }
}
const float = (s, x, y, col, big) => { const n = performance.now(); while (fx.some((p) => n - p.t < 500 && Math.abs(p.x - x) < 190 && Math.abs(p.y - y) < 34)) y -= 38; fx.push({ s, x, y, col, big, t: n }); }; // 겹치면 위로
function burst(x, y, n) { for (let i = 0; i < n; i++) { const a = -Math.PI * (.15 + Math.random() * .7), v = 4 + Math.random() * 9; drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 1.3, r: 2 + Math.random() * 5 }); } }

function endFight() { finish(fight.log, fight.over === 'CATCH'); }
// 결과를 서버에 보낸다. 서버가 입력 기록을 다시 계산해 물고기를 알려 준다. 연결이 끊기면 같은 내용을 다시 보낸다 (두 번 보내도 결과는 같다)
function finish(log, ok) {
  const id = cur.id; if (ok) { joy = 1; burst(bob.x, bob.y, 60); set('land'); say('잡았다! 무엇일까요?'); } else { set('lost'); say(log ? '놓쳤어요. 물고기가 달아났어요' : '늦었어요. 떡밥만 먹고 달아났어요'); }
  let n = 0; const send = () => api.land(id, log).then((r) => { if (!dead) { show('net', 0); landedFish(r, log); } }, (e) => { if (dead) return; if (e.fatal) { toast(e.message); goPort(); return; } if (++n < 4) { later(send, 700 * n); return; } n = 0; $('netP').textContent = `${e.message} 낚은 결과는 그대로 있어요. 와이파이를 확인하고 다시 보내 주세요.`; show('net', 1); $('netB').onclick = () => { show('net', 0); send(); }; });
  send();
}
function landedFish(r, log) {
  if (ch) { ch.i = r.used ?? ch.i; ch.total = r.total ?? ch.total; ch.done = !!r.finished; ch.log.push({ k: r.k, ok: r.caught, pt: r.points || 0, q: r.q }); if (r.finished && !ch.practice) opts.onRecorded(); }
  if (!r.caught) { if (mode !== 'lost') set('lost'); if (log && r.reason === 'TIME') say(r.g === 'L' ? '줄이 끊어졌어요… 전설이었을지도 몰라요!' : r.g === 'r' ? '놓쳤어요… 예사롭지 않은 녀석이었어요!' : r.g === 'c' ? '놓쳤어요… 꽤 묵직한 녀석이었는데!' : '놓쳤어요. 물고기가 달아났어요'); else if (r.reason !== 'NO_BITE') say('기록을 확인하지 못해 놓친 것으로 처리했어요'); ui(); later(next, 1700); return; }
  const s = { k: r.k, g: r.g }, sp = E.SP[r.k], g = E.GRADE[r.g], q = r.q, first = !!r.first, top = !!r.top, gain = ch ? 0 : r.gain; if (mode !== 'land') set('land');
  if (!ch) { const o = rec(s.k); sv.col[s.k] = { q: Math.max(o ? o.q : 0, q), n: (o ? +o.n || 0 : 0) + 1 }; sv.month[s.k] = Math.max(sv.month[s.k] ?? 0, q); sv.score = r.month_score; if (s.g !== 'L') sv.voy.fish.push({ i: cur.id, k: s.k, q }); } ui();
  if (g === '일반' && (ch || !first) && !isBig(q)) { // 이미 아는 일반 물고기는 짧게
    $('mI').src = thumb[s.k]; $('mN').textContent = sp.n; $('mS').textContent = cm(E.sizeOf(s.k, q)) + (ch ? ` · ${r.points}점` : ' · ' + kg(M.weight(s.k, q)) + (gain ? ` · 도감 +${fmt(gain)}점` : '')); show('mini', 0); void $('mini').offsetWidth; show('mini', 1); say(''); later(() => { show('mini', 0); next(); }, 1150);
  } else Promise.race([preload(s.k), new Promise((f) => later(f, 900))]).then(() => { if (!dead) reveal(s, sp, g, q, first, top, gain, r.points); });
}
function next() { joy = 0; if (ch && ch.done) { rankEnd(); return; } if (mode !== 'port') set('idle'); }

// ── 정체 공개: 그림자 → 등급 → 이름 → 크기
let rv = 0, rvDone = null;
function reveal(s, sp, g, q, first, top, gain, pt) {
  const el = $('reveal'), id = ++rv, at = (f, ms) => later(() => { if (id === rv) f(); }, ms), slow = g === '전설' ? 1.7 : g === '희귀' ? 1.2 : .85, size = E.sizeOf(s.k, q);
  el.className = 's1'; el.style.setProperty('--c', GC[g]); $('picI').src = fishFull(s.k); $('picI').alt = ''; $('gradeT').textContent = '무엇일까요?'; $('nameT').textContent = sp.n; $('stamps').innerHTML = ''; $('sizeT').textContent = ' '; say('');
  $('factT').innerHTML = sp.d + (sp.from ? `<small>${sp.from}</small>` : '') + (s.g === 'L' && !ch ? '<small>전설은 팔 수 없어요. 도감에 이름을 새기고 바다로 돌려보냈어요.</small>' : '');
  const stamps = () => { const a = []; if (isBig(q)) a.push('<span>월척!</span>'); if (!ch && first) a.push('<span class="n">새로운 어종!</span>'); else if (!ch && top) a.push('<span class="n">최대 크기 갱신!</span>'); if (gain) a.push(`<span class="p">도감 점수 +${fmt(gain)}</span>`); if (ch) a.push(`<span class="p">${pt}점</span>`); $('stamps').innerHTML = a.join(''); };
  const end = () => { el.classList.add('s2', 's3', 's4'); $('gradeT').textContent = g; $('picI').alt = sp.n; $('sizeT').textContent = cm(size) + (s.g === 'L' || ch ? '' : ' · ' + kg(M.weight(s.k, q))); stamps(); rvDone = () => { rvDone = null; show('reveal', 0); next(); }; };
  rvDone = null; at(() => { el.classList.add('s2'); $('gradeT').textContent = g + (g === '전설' ? '의 물고기!' : g === '희귀' ? ' 물고기!' : ''); }, 1000 * slow);
  at(() => { el.classList.add('s3'); const t = performance.now(), d = 1000 * slow; (function up() { if (dead || id !== rv || el.classList.contains('s4')) return; const u = Math.min(1, (performance.now() - t) / d), v = 1 - (1 - u) ** 3; $('sizeT').textContent = cm(Math.round(size * v)); if (u < 1) requestAnimationFrame(up); else end(); })(); }, 1900 * slow);
  el.onclick = () => { if (rvDone) rvDone(); else if (el.classList.contains('s2')) { rv++; end(); } };
}

// ── 항구: 해역 고르기와 시세
let tabZ = 0;
const pct = (k) => { const v = sv.idx[k]; return `<b class="${v > 104 ? 'up' : v < 96 ? 'dn' : ''}">${v > 104 ? '▲' : v < 96 ? '▼' : ''} ${v}%</b>`; };
const seaAvg = (z) => { const a = M.KEYS.filter((k) => E.SP[k].z === z); return Math.round(a.reduce((n, k) => n + sv.idx[k], 0) / a.length); };
function news() {
  const out = [], nm = (k) => (rec(k) ? E.SP[k].n : `${E.SPOTS[E.SP[k].z].n}의 이름 모를 물고기`);
  const h = M.KEYS.filter((k) => sv.hot[k]).sort((a, b) => sv.idx[b] - sv.idx[a])[0]; if (h) out.push(`요즘 ${jo(nm(h), '이', '가')} 유행이래요. 시세 ${sv.idx[h]}%${sv.idx[h] < 100 ? '에서 오르는 중!' : ''}`);
  const d = M.KEYS.slice().sort((a, b) => (sv.idx[a] - sv.prev[a]) - (sv.idx[b] - sv.prev[b]))[0]; if (sv.idx[d] < sv.prev[d]) out.push(`지난 장날에 많이 팔린 ${nm(d)} 값이 ${sv.prev[d] - sv.idx[d]}%p 내렸어요.`);
  const z = [1, 2, 3].sort((a, b) => seaAvg(b) - seaAvg(a)); out.push(`${E.SPOTS[z[0]].n} 물고기가 평균 ${seaAvg(z[0])}%로 가장 비싸요.`); return out;
}
// 시세판: 바다별로 나누어 본다
function board() {
  $('tabs').innerHTML = [1, 2, 3].map((z) => `<button role="tab" aria-selected="${z === tabZ}" data-t="${z}">${E.SPOTS[z].n}<small>평균 ${seaAvg(z)}%</small></button>`).join('');
  const all = M.KEYS.filter((k) => E.SP[k].z === tabZ), ks = all.filter(rec).sort((a, b) => sv.idx[b] - sv.idx[a]), rest = all.length - ks.length;
  $('prs').innerHTML = ks.map((k) => `<div class="pr"><img alt="" src="${thumb[k]}"><span>${E.SP[k].n}</span>${pct(k)}<small>${M.value(k, 500, { [k]: 100 })}골드</small></div>`).join('') + (ks.length ? `<p>골드는 보통 크기 한 마리의 기본값${rest ? `. 모르는 어종 ${rest}종` : ''}</p>` : '') + (ks.length ? '' : '<p>이 바다에서 낚은 어종이 없어요. 낚아서 도감에 적으면 시세가 보여요.</p>');
}
$('tabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; tabZ = +b.dataset.t; board(); $('bd').scrollTop = 0; };
function port() {
  mode = 'port'; ch = null; cur = fight = null; ui(); const N = E.NAV[sv.nav]; $('mateI').src = navImage(sv.nav); $('mateI').alt = N.n;
  $('talk').textContent = sv.done ? '오늘 항해는 여기까지예요. 내일 시세가 어떻게 바뀔까요?' : sv.voy ? (sv.voy.old ? (sv.voy.fish.length ? '지난 항해에서 잡은 물고기가 어창에 있어요. 먼저 팔고 나서 새로 출항해요!' : '지난 항해를 마치면 새로 출항할 수 있어요.') : sv.voy.bait ? `떡밥 ${sv.voy.bait}개, 물고기 ${sv.voy.fish.length}마리! 다른 바다로 옮겨도 돼요.` : '떡밥을 다 썼어요. 이제 무엇을 팔지 골라요!') : found().length < 4 ? '어떤 물고기가 사는지는 직접 낚아 봐야 알아요!' : '시세를 살펴보고 바다를 골라 주세요, 선장님!';
  $('seas').innerHTML = `<h2>${ic('flag')}${sv.done ? '오늘 항해를 마쳤어요' : sv.voy ? '항해하는 중이에요' : '어디로 나갈까요?'}</h2><div id="map">` + [1, 2, 3].map((z) => { const s = sv.stat[z], f = found(z).filter((k) => E.SP[k].g !== 'L').sort((a, b) => sv.idx[b] - sv.idx[a]), n = KS.filter((k) => E.SP[k].z === z).length, here = sv.voy && sv.voy.sea === z, no = sv.done || (sv.voy && !sv.voy.bait) || (!here && z > 1 && (sv.gold < fee(z) || sv.frozen));
    return `<div class="sea z${z} ${here ? 'here' : ''}"><img alt="" src="${seaPic(z)}"><div class="inf"><h3>${E.SPOTS[z].n} <em class="md m${z}">${E.MODE[z].n}</em></h3><p>출항료 <b>${fee(z) || '없음'}</b> · 어종 <b>${found(z).length}/${n}</b></p><p>${s !== undefined ? `지난 항해 평균 <b>${fmt(s)}골드</b>` : '아직 나가 보지 않았어요'}</p><div class="chips">${f.slice(0, 3).map((k) => `<span>${E.SP[k].n} <i class="${sv.idx[k] > 104 ? 'up' : sv.idx[k] < 96 ? 'dn' : ''}">${sv.idx[k]}%</i></span>`).join('')}</div></div><button class="go" data-z="${z}" ${no ? 'disabled' : ''}>${sv.voy && sv.voy.old ? '판매 먼저' : sv.voy && !sv.voy.bait ? '떡밥 없음' : here ? '이어서 낚시' : sv.voy ? '옮겨 가기' : '출항'}</button></div>`; }).join('') + (sv.done ? '' : !sv.voy ? '' : sv.voy.fish.length ? '<button class="go cta" id="bLoad">짐 싣고 판매하기</button>' : !sv.voy.bait ? `<button class="go cta" id="bEnd">${sv.voy.old ? '지난 항해 마치기' : '오늘 항해 마치기'}</button>` : '') + '</div>';
  if (!tabZ) tabZ = sv.voy ? sv.voy.sea : 1; $('news').innerHTML = news().slice(0, 2).map((n) => `<li>${n}</li>`).join(''); board();
  $('gN').textContent = N.n; $('gB').textContent = `${M.BOATS[sv.boat].n} ${cap() / 10}kg`; $('gR').textContent = E.RODS[sv.rod].n; show('bRank', opts.sessionId !== null && opts.canChallenge || !!sv.open || sv.test); $('gC').textContent = `${found().length}/${TOTAL}종`;
}
$('seas').onclick = (e) => {
  if (e.target.id === 'bLoad') { openPack(); return; } if (e.target.id === 'bEnd') { settle([]); return; } const b = e.target.closest('[data-z]'); if (!b || b.disabled) return; const z = +b.dataset.z;
  if (sv.voy && sv.voy.sea === z) { set('idle'); return; }
  call(async () => { await api.enter(z); const st = await api.getState(); if (dead) return; apply(st); landed = true; tabZ = z; set('idle'); });
};
const goPort = () => { ch = null; port(); refresh().catch(() => {}); };

// ── 짐 싣기와 판매
let sel = new Set(), sort = 'k'; const cargo = () => sv.voy.fish.map((f) => ({ i: f.i, k: f.k, q: f.q, w: M.weight(f.k, f.q), v: M.value(f.k, f.q, sv.idx) }));
// 항구에 들러도 항해는 이어진다. 떡밥과 어창은 그대로 두고, 판매를 마쳤을 때만 그날 항해가 끝난다
function goHome() { if (ch) { goPort(); return; } if (!sv.voy) return; tabZ = sv.voy.sea; port(); }
let armed = false;
function openPack() { if (!sv.voy || !sv.voy.fish.length) return; if (mode !== 'port') port(); sel = new Set((sv.voy.sel || []).filter((i) => sv.voy.fish.some((f) => f.i === i))); armed = false; packUI(); show('pack', 1); $('pack').scrollTop = 0; }
$('bBack').onclick = () => { show('pack', 0); port(); }; $('bMore').onclick = () => { show('pack', 0); set('idle'); };
function packUI() {
  const f = cargo(), by = { v: (a, b) => b.v - a.v, w: (a, b) => a.w - b.w, k: (a, b) => M.KEYS.indexOf(a.k) - M.KEYS.indexOf(b.k) || b.q - a.q }, w = f.filter((x) => sel.has(x.i)).reduce((a, x) => a + x.w, 0), v = f.filter((x) => sel.has(x.i)).reduce((a, x) => a + x.v, 0), all = f.reduce((a, x) => a + x.w, 0);
  $('pkP').textContent = `${f.length}마리, 모두 ${kg(all)}를 낚았어요. ${M.BOATS[sv.boat].n}에는 ${cap() / 10}kg까지 실을 수 있어요. 남은 물고기는 바다로 돌려보내요.`;
  $('sorts').innerHTML = [['k', '어종별'], ['w', '가벼운 순'], ['v', '비싼 순']].map(([k, n]) => `<button class="sub" data-s="${k}" aria-pressed="${sort === k}">${n}</button>`).join('') + '<button class="sub" data-s="0">모두 내리기</button>';
  $('pGrid').innerHTML = f.sort(by[sort]).map((x) => `<button class="pf ${E.SP[x.k].g}" data-i="${x.i}" aria-pressed="${sel.has(x.i)}"><img alt="" src="${thumb[x.k]}"><b>${E.SP[x.k].n}</b><span>${kg(x.w)}<i>${x.v}골드</i></span></button>`).join('');
  $('hold').firstChild.style.transform = `scaleX(${Math.min(1, w / cap())})`; $('hold').lastChild.textContent = `${kg(w)} / ${cap() / 10}kg`; $('pSum').textContent = fmt(v) + '골드'; $('bSell').disabled = !sel.size; sel0[sv.voy.id] = sv.voy.sel = [...sel]; show('bMore', sv.voy.bait > 0); show('pkW', sv.voy.bait > 0); $('pkW').textContent = `떡밥이 아직 ${sv.voy.bait}개 남았어요. 더 낚고 와도 되고, 지금 팔면 오늘 항해가 끝나요.`; $('bSell').textContent = armed ? '정말 팔고 마치기' : '어시장에 팔기';
}
$('sorts').onclick = (e) => { const s = e.target.dataset.s; if (!s) return; if (s === '0') sel.clear(); else sort = s; packUI(); };
$('pGrid').onclick = (e) => { armed = false; const b = e.target.closest('[data-i]'); if (!b) return; const i = +b.dataset.i, f = cargo(), w = f.filter((x) => sel.has(x.i)).reduce((a, x) => a + x.w, 0), it = f.find((x) => x.i === i); if (sel.has(i)) sel.delete(i); else if (w + it.w > cap()) { $('pSum').textContent = '너무 무거워요!'; $('hold').firstChild.style.background = 'var(--coral)'; later(() => { $('hold').firstChild.style.background = ''; packUI(); }, 800); return; } else sel.add(i); const y = $('pack').scrollTop; packUI(); $('pack').scrollTop = y; };
$('bSell').onclick = () => { if (sv.voy.bait > 0 && !armed) { armed = true; packUI(); return; } armed = false; settle(cargo().filter((x) => sel.has(x.i))); };
function settle(f) { call(async () => {
  const v = sv.voy, all = cargo(), b = M.best(all, cap()), idx = sv.idx, fees = v.fees || {}, zs = Object.keys(fees).map(Number);
  const r = await api.sell(v.id, f.map((x) => x.i)); const fee = zs.reduce((a, z) => a + fees[z], 0), net = r.net - fee, rate = b.v ? Math.round(r.gross / b.v * 100) : 100; const st = await api.getState(); if (dead) return;
  const by = {}; for (const x of f) { const o = by[x.k] = by[x.k] || { n: 0, v: 0, w: 0 }; o.n++; o.v += x.v; o.w += x.w; }
  $('sBig').textContent = (net >= 0 ? '+' : '') + fmt(net) + '골드'; $('sList').innerHTML = Object.entries(by).sort((a, b) => b[1].v - a[1].v).map(([k, o]) => `<div><span>${o.n}</span><span>${E.SP[k].n} ${kg(o.w)} · 시세 ${idx[k]}%</span><b>${fmt(o.v)}</b></div>`).join('') + (r.tax ? `<div><span></span><span>소득세 (복지기금으로 가요)</span><b>-${fmt(r.tax)}</b></div>` : '') + zs.filter((z) => fees[z]).map((z) => `<div><span></span><span>${E.SPOTS[z].n} 출항료</span><b>-${fees[z]}</b></div>`).join('');
  let why = '낚은 물고기가 없어 빈 배로 돌아왔어요.'; if (all.length) {
    const inn = new Set(f.map((x) => x.i)), per = (x) => x.v / (x.w / 10), out = all.filter((x) => !inn.has(x.i)).sort((a, b) => per(b) - per(a))[0], low = f.slice().sort((a, b) => per(a) - per(b))[0];
    why = `<b>짐 싣기 솜씨 ${rate}점.</b> ` + (rate >= 98 ? '더 비싸게 실을 방법이 거의 없는 완벽한 선택이에요!' : `가장 잘 실었다면 ${fmt(b.v)}골드를 벌 수 있었어요.` + (out && low && per(out) > per(low) * 1.05 ? ` 두고 온 ${jo(E.SP[out.k].n, '은', '는')} 1kg에 ${per(out).toFixed(1)}골드인데, 실은 ${jo(E.SP[low.k].n, '은', '는')} 1kg에 ${per(low).toFixed(1)}골드였어요.` : ' 남은 무게를 끝까지 채우는 조합을 찾아보세요.')); }
  $('sWhy').innerHTML = why; show('pack', 0); apply(st); port(); show('sold', 1);
}); }

// ── 공인 도전
let rz = 0; // 고른 바다
function rankOpen() {
  rz = sv.open ? sv.open.sea : 0; const prac = sv.open ? sv.open.practice : opts.sessionId === null || !opts.canChallenge;
  $('rBest').textContent = sv.open ? `진행 중인 도전이 있어요. 떡밥 ${E.CH.n - sv.open.used}개 남음, 지금 ${fmt(sv.open.total)}점.` : prac ? '테스트요원 연습 도전이에요. 기록에 남지 않고 여러 번 할 수 있어요.' : '기회는 단 한 번이에요. 준비가 되면 바다를 골라 시작하세요.'; rankSea(); show('rank', 1);
}
function rankSea() {
  $('rSea').innerHTML = [1, 2, 3].map((z) => { const p = KS.filter((k) => E.SP[k].z === z).map(E.score); return `<button data-rz="${z}" aria-pressed="${z === rz}" ${sv.open && z !== rz ? 'disabled' : ''}><img alt="" src="${seaPic(z)}"><b>${E.SPOTS[z].n} <em class="md m${z}">${E.MODE[z].n}</em></b><span>한 마리 ${Math.min(...p)}~${Math.max(...p)}점</span></button>`; }).join('');
  $('rGo').disabled = !rz; $('rGo').textContent = sv.open ? '이어서 도전' : rz ? `${E.SPOTS[rz].n}에서 도전` : '바다를 고르세요';
}
$('rSea').onclick = (e) => { const b = e.target.closest('[data-rz]'); if (b && !sv.open) { rz = +b.dataset.rz; rankSea(); } };
let rankKey = null; function rankStart() { if (!rz) return; call(async () => {
  rankKey = rankKey || crypto.randomUUID(); const r = await api.startChallenge((sv.open ? !sv.open.practice : opts.canChallenge) ? opts.sessionId : null, rankKey, rz); if (dead) return; rankKey = null; castNo++; sv.open = null;
  ch = { id: r.id, z: r.sea, i: r.used, total: r.total, log: [], practice: r.practice, done: r.finished }; show('rank', 0); if (ch.done) { opts.onRecorded(); rankEnd(); return; } set('idle');
}); }
function rankEnd() {
  const id = ch.id, prac = ch.practice; set('idle'); show('rEnd', 1); $('rH').textContent = prac ? '연습 도전을 마쳤어요' : '공인 도전을 마쳤어요'; $('rBig').textContent = fmt(ch.total) + '점'; $('rSub').textContent = '기록을 불러오고 있어요…'; $('rList').innerHTML = '';
  if (!prac) opts.canChallenge = false; opts.onRecorded();
  const load = () => api.getChallenge(id).then((r) => { if (dead) return; const got = r.list.filter((l) => l.ok); $('rBig').textContent = fmt(r.total) + '점'; $('rSub').textContent = `${E.SPOTS[r.sea].n}에서 ${E.CH.n}번 가운데 ${got.length}마리를 낚았어요.` + (prac ? '' : ' 순위는 운영국이 이번 달 기록을 확정하면 정해져요.');
    $('rList').innerHTML = r.list.map((l, i) => `<div><span>${i + 1}</span><span>${l.ok ? `${E.SP[l.k].n} ${cm(E.sizeOf(l.k, l.q))}` : '놓쳤어요'}</span><b>${l.ok ? fmt(l.pt) + '점' : '0점'}</b></div>`).join(''); }, () => { if (!dead) $('rSub').textContent = '점수는 저장됐어요. 자세한 표는 나중에 다시 불러와 주세요.'; }); load();
}

// ── 그리기
const gauge = () => { const w = Math.min(760, W - 100); return { w, x: (W - w) / 2, y: 752 }; };
// 그림 부품. 원본은 2배 크기. bar3는 양 끝을 그대로 두고 가운데만 늘인다
const spr = (n, x, y, w, h) => { if (UI[n]) c.drawImage(UI[n], x, y, w, h); };
function bar3(n, sw, sh, cap, x, y, w) { const i = UI[n]; if (!i) return; c.drawImage(i, 0, 0, cap * 2, sh * 2, x, y, cap, sh); c.drawImage(i, cap * 2, 0, (sw - cap * 2) * 2, sh * 2, x + cap - .5, y, w - cap * 2 + 1, sh); c.drawImage(i, (sw - cap) * 2, 0, cap * 2, sh * 2, x + w - cap, y, cap, sh); }
const grad = (y, h, ...a) => { const g = c.createLinearGradient(0, y, 0, y + h); a.forEach((x, i) => g.addColorStop(i / (a.length - 1), x)); return g; };
const starAt = (x, y, R, col, line) => { c.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? R * .46 : R, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.lineJoin = 'round'; c.lineWidth = R * .4; c.strokeStyle = line; c.stroke(); c.fillStyle = col; c.fill(); };
function track(x, y, w, h) { rr(x - 20, y, w + 40, h, h / 2, grad(y, h, '#071425', '#1b3a5e', '#10253f')); c.fillStyle = 'rgba(150,205,255,.2)'; for (let i = 1; i < 20; i++) c.fillRect(x + w * i / 20 - 1, y + (i % 5 ? h * .68 : h * .5), 2, h * (i % 5 ? .32 : .5)); } // 눈금
// 파란 칸(물결)과 노란 칸(별)
function zone(x, y, w, h, gold) {
  if (w < 1) return; c.save(); rr(x, y + 1, w, h - 2, Math.min(9, w / 2)); c.clip(); c.fillStyle = gold ? grad(y, h, '#fff6b0', '#ffcf3a', '#f08a12') : grad(y, h, '#a9ecff', '#36a7ee', '#1259ac'); c.fillRect(x, y, w, h);
  if (!gold) for (const [o, a] of [[0, .3], [17, .2]]) { c.beginPath(); c.moveTo(x, y + h); for (let i = 0; i <= w + 8; i += 8) c.lineTo(x + i, y + h * .6 + o * .5 + Math.sin((x + i) / 15 + T / 260 + o) * 4); c.lineTo(x + w + 8, y + h); c.fillStyle = `rgba(190,240,255,${a})`; c.fill(); }
  else { const u = (T / 9) % (w + 160) - 60; c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(x + u, y); c.lineTo(x + u + 14, y); c.lineTo(x + u - 8, y + h); c.lineTo(x + u - 22, y + h); c.fill(); }
  c.fillStyle = 'rgba(255,255,255,.38)'; c.fillRect(x, y + 3, w, h * .2); c.restore();
  c.beginPath(); c.roundRect(x + 1, y + 2, Math.max(1, w - 2), h - 4, Math.min(8, w / 2)); c.lineWidth = 5; c.strokeStyle = gold ? '#7a3a06' : '#0a2c5c'; c.stroke(); c.lineWidth = 2.4; c.strokeStyle = gold ? '#fffbd0' : '#d8f6ff'; c.stroke(); if (gold && w > 26) starAt(x + w / 2, y + h / 2 + 1, Math.min(13, w * .32), '#fff', '#b35a08');
}
const rr = (x, y, w, h, r, f) => { c.beginPath(); c.roundRect(x, y, w, h, r); if (f) { c.fillStyle = f; c.fill(); } };
function text(s, x, y, size, col, line) { c.font = `${size}px Jua,"Noto Sans KR",sans-serif`; c.textAlign = 'center'; if (line) { c.lineJoin = 'round'; c.lineWidth = size * .2; c.strokeStyle = line; c.strokeText(s, x, y); } c.fillStyle = col; c.fillText(s, x, y); }
function drawGauge() {
  const G = gauge(), s = fight, h = 50, k = G.w / E.G, sk = (t) => E.active(s, t), lf = E.left(s), full = s.end, ratio = lf / full, warn = lf < 500;
  // 거리: 물음표 물고기가 배 쪽으로 끌려온다
  const dy = G.y - 80, d = s.left10 / 10, dx = G.x + 8, dw = G.w - 16, gone = Math.max(0, Math.min(1, 1 - d / s.f.dist)); rr(dx, dy, dw, 22, 11, grad(dy, 22, '#071425', '#17365a')); c.save(); rr(dx, dy, dw, 22, 11); c.clip(); c.fillStyle = grad(dy, 22, '#b6f2ff', '#3fb5ea', '#1767ad'); c.fillRect(dx, dy, dw * gone, 22); c.restore(); bar3('rail', 200, 40, 40, dx - 16, dy - 9, dw + 32);
  spr('mark', Math.max(dx - 20, Math.min(dx + dw - 58, dx + dw * gone - 42)), dy - 17 + Math.sin(T / 120) * 2, 78, 52); text(Math.ceil(d) + 'cm 남음', W / 2, dy - 20, 27, '#fff', '#0c324d');
  // 게이지
  track(G.x, G.y, G.w, h); c.save(); rr(G.x - 20, G.y, G.w + 40, h, 25); c.clip();
  const b = E.blueNow(s), y = s.yel; if (b.w > 0) zone(G.x + b.x * k, G.y, b.w * k, h, false); zone(G.x + y.x * k, G.y, y.w0 * k, h, true);
  if (flash > 0) { c.fillStyle = `rgba(255,255,255,${flash * .5})`; c.fillRect(G.x - 20, G.y, G.w + 40, h); } const cl = sk('clam'); if (cl) for (const x of cl.x) { c.save(); c.translate(G.x + (x + 425) * k, G.y + h / 2); const q = 850 * k / 64; c.scale(q, Math.min(q, .84)); A.pa(c, 'M0,28 C-34,26 -36,-10 -22,-22 C-10,-32 10,-32 22,-22 C36,-10 34,26 0,28Z', '#f4b8a8', 3, '#a8574a'); A.pa(c, 'M0,26 V-28 M-4,26 L-20,-20 M4,26 L20,-20', null, 3, '#c9786a'); c.restore(); } c.restore();
  bar3('gauge', 400, 116, 120, G.x - 78, G.y - 33, G.w + 156);
  // 바늘
  const ph = s.ph, sp = sk('ice') ? 0 : s.f.sp * (sk('swirl') ? 1.8 : 1), fr = (performance.now() - s.t0) / 10 - s.tick, q = (ph + sp * Math.max(0, Math.min(1, fr))) % (2 * E.G), np = q <= E.G ? q : 2 * E.G - q, nx = G.x + np * k;
  c.globalAlpha = sk('ghost') ? .1 + .1 * Math.sin(T / 90) : 1; if (UI.needle) { c.save(); if (sk('swirl')) { c.translate(nx, G.y + h / 2); c.rotate(Math.sin(T / 60) * .1); c.translate(-nx, -G.y - h / 2); } spr('needle', nx - 25, G.y + h / 2 - 63, 50, 126); c.restore(); } else rr(nx - 4, G.y - 15, 8, h + 30, 4, '#fff'); c.globalAlpha = 1;
  const ic = sk('ice'); if (ic) { c.save(); c.translate(nx, G.y + h / 2); A.pa(c, 'M-34,-46 L20,-52 L42,-12 L34,42 L-22,50 L-42,8Z', 'rgba(170,232,255,.78)', 4, '#fff'); for (let i = 0; i < ic.tap; i++) A.pa(c, ['M-20,-40 L0,-6 L-14,20', 'M30,-20 L4,2 L16,36'][i] || '', null, 4, '#fff'); c.restore(); text(`${3 - ic.tap}번 더 눌러 깨요`, nx < G.x + 120 ? G.x + 120 : Math.min(nx, G.x + G.w - 120), G.y + h + 52, 25, '#fff', '#0c324d'); }
  const ink = sk('ink'); if (ink) { const e = Math.min(1, (s.tick - ink.at) / 25, (ink.end - s.tick) / 25); c.globalAlpha = .96 * Math.max(0, e); for (let i = 0; i < 3; i++) { const x = G.x + (ink.x[i] + 300) * k; A.el(c, x, G.y + h / 2, 78, 48, '#141126'); A.el(c, x - 58, G.y + 6, 24, 22, '#141126'); A.el(c, x + 62, G.y + h - 4, 28, 22, '#141126'); A.el(c, x + 20, G.y + h + 30, 9, 14, '#141126'); } c.globalAlpha = 1; }
  const nxs = s.sk.find((x) => (s.tick >= x.at - 60 && s.tick < x.at + 70)); if (nxs) { const p = s.tick < nxs.at ? 1 : 1.08; text(E.SKN[nxs.t] + '!', W / 2, 330 + Math.sin(T / 60) * 3, 48 * p, '#ffe27a', '#5b1f3c'); }
  // 남은 시간
  const small = W < 1200, cx = small ? W / 2 : G.x - 146, cy = small ? 236 : G.y - 4, R = small ? 50 : 60, q9 = R / 71; spr('timer', cx - 74 * q9, cy - 74 * q9, 148 * q9, 156 * q9);
  c.beginPath(); c.arc(cx, cy, 43.5 * q9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio); c.lineWidth = 11 * q9; c.lineCap = 'round'; c.strokeStyle = warn ? '#ff5a45' : ratio < .5 ? '#ffc93c' : '#4fe0c4'; c.stroke(); c.lineCap = 'butt'; const wb = (warn ? 1 + .1 * Math.sin(T / 70) : 1) * (small ? .9 : 1); text(String(Math.ceil(lf / 100)), cx, cy + 14 * wb, 38 * wb, warn ? '#ffb3a3' : '#fff', '#0a1a30');
}

function frame() {
  if (dead) return; T = performance.now(); raf = requestAnimationFrame(frame); c.setTransform(S, 0, 0, S, 0, 0);
  if (mode === 'port') { c.drawImage(scene(0), 0, 0, W, 900); return; }
  const n = T - t0, z = spot(), k = Math.min(1.12, Math.max(.62, W / 1150)), cx = W * .5 + (W > 900 ? 120 : 60) * k, sway = Math.sin(T / 900) * 5, cy = 610 - (W < 700 ? 30 : 0);
  c.drawImage(scene(z), 0, 0, W, 900); V.waves(c, W, z, T); if (shake > 0) { shake--; c.translate(Math.sin(T) * 5, 0); }
  tug *= .9; flash *= .86;
  if (mode === 'fight') { E.advance(fight, now10()); for (const e of fight.ev.splice(0)) if (e === 'vanish') float('파란 칸이 사라졌어요', W / 2, 610, '#ffb3a3'); }
  let ang = -2.35, bend = .06, lean = 0; if (mode === 'charge') { ang = -2.35 + pw(n) / 100 * 1.25; lean = -.5 * pw(n) / 100; } if (mode === 'fly') { const u = Math.min(1, n / 260); ang = -1.1 - 1.75 * u; lean = .5 * u; } if (mode === 'wait' || mode === 'bite') { ang = -2.62; bend = mode === 'bite' ? .42 : .07; } if (mode === 'fight') { bend = .5 + tug * .5 + Math.sin(T / 70) * .04; ang = -2.2 + tug * .35; lean = -.7 - tug * .7; } if (mode === 'land') ang = -1.7;
  const tx = Math.max(56, cx - 420 * k), ty = cy + 26, pr = fight ? 1 - fight.left10 / 10 / fight.f.dist : 0;
  bob.x = tx + pr * 150 * k; bob.y = ty; if (mode === 'wait') { const dip = [.4, .68, .2].slice(0, cur.fakes).some((f) => Math.abs(n - cur.wait * f) < 150); bob.y += dip ? 7 : Math.sin(T / 420) * 3; } if (mode === 'bite') bob.y += 15 + Math.sin(T / 40) * 6;
  if (mode === 'fight') { bob.x += Math.sin(T / 330) * 46 * (1 - pr * .5) + Math.sin(T / 97) * 5; bob.y += Math.sin(T / 260) * 9; const d = Math.cos(T / 330) > 0 ? 1 : -1; c.save(); c.translate(bob.x, bob.y + 34); c.scale(d * 1.15, .62); c.globalAlpha = .42; A.pa(c, `M86,0 C56,-40 -24,-38 -54,0 C-24,38 56,40 86,0Z M-46,0 L-94,${-28 + Math.sin(T / 70) * 9} Q-78,0 -94,${28 + Math.sin(T / 70) * 9}Z`, '#06203a'); c.restore(); c.globalAlpha = 1; if (Math.random() < .3) burst(bob.x, bob.y, 1); }
  c.save(); c.globalAlpha = .28; A.el(c, cx, cy + 26 * k, 235 * k, 26 * k, '#06203a'); c.globalAlpha = 1; c.translate(cx, cy + sway); c.rotate(Math.sin(T / 1100) * .012); c.scale(k, k); const tip = V.angler(c, z, { ang, bend, lean, rod: RODC[rod()], rk: rod(), joy, img: IMG[nav()], pose: POSE[mode] || 0, boat: sv.boat }); c.restore(); const rx = cx + tip.x * k, ry = cy + sway + tip.y * k;
  c.globalAlpha = .5; for (let i = -2; i <= 2; i++) A.el(c, cx + i * 92 * k + Math.sin(T / 600 + i) * 8, cy + 27 * k + Math.sin(T / 500 + i * 2) * 2, 52 * k, 5 * k, V.PAL[z].glint); c.globalAlpha = 1;
  if (['fly', 'wait', 'bite', 'fight'].includes(mode)) {
    let bx = bob.x, by = bob.y; if (mode === 'fly') { const u = Math.min(1, n / 650); bx = rx + (tx - rx) * u; by = ry + (ty - ry) * u - Math.sin(u * Math.PI) * 190; }
    const sag = mode === 'fight' ? 0 : mode === 'bite' ? 12 : 60; A.pa(c, `M${rx},${ry} Q${(rx + bx) / 2},${(ry + by) / 2 + sag} ${bx},${by - (mode === 'fight' ? 12 : mode === 'fly' ? 0 : 42)}`, null, 2.2, 'rgba(255,255,255,.85)');
    if (mode !== 'fly') { const u = (T / 1400) % 1; for (const a of [u, (u + .5) % 1]) { c.globalAlpha = (1 - a) * .6; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(bx, ty + 8, 14 + a * 46, 4 + a * 13, 0, 0, 7); c.stroke(); } c.globalAlpha = 1; }
    if (mode !== 'fight') { // 찌: 물 위는 또렷하게, 물속은 흐리게
      const q = .64, wl = ty + 4; if (mode === 'fly') { c.save(); c.translate(bx, by); c.rotate(n / 180); spr('bob', -32 * q, -78 * q, 64 * q, 140 * q); c.restore(); }
      else { for (const under of [1, 0]) { c.save(); c.beginPath(); c.rect(bx - 60, under ? wl : wl - 200, 120, 200); c.clip(); c.globalAlpha = under ? .3 : 1; c.translate(bx, wl); c.rotate(Math.sin(T / 520) * .07); spr('bob', -32 * q, by - ty - 78 * q, 64 * q, 140 * q); c.restore(); } c.beginPath(); c.ellipse(bx, wl, 15, 4, 0, 0, 7); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke(); }
    }
  } else A.pa(c, `M${rx},${ry} q-6,40 -2,${80 * k}`, null, 2, 'rgba(255,255,255,.7)');
  if (mode === 'bite') { const s = Math.min(1, n / 90) * (1 + .1 * Math.sin(T / 45)); for (const [x, y, z2] of [[bob.x, ty - 128, 150], [cx + V.seat(sv.boat) * k, cy - 338 * k, 104 * k]]) { c.save(); c.translate(x, y); c.rotate(Math.sin(T / 60) * .08); spr('bang', -z2 * s / 2, -z2 * s / 2, z2 * s, z2 * s); c.restore(); } }
  drops = drops.filter((d) => d.y < 910 && d.r > .4); for (const d of drops) { d.x += d.vx; d.y += d.vy; d.vy += .55; d.r *= .972; A.el(c, d.x, d.y, d.r, d.r, 'rgba(235,250,255,.9)'); }
  if (mode === 'charge') {
    const p = pw(n), g = gauge(), w = Math.min(440, g.w), x = (W - w) / 2, y = g.y - 66, h = 50, full = p >= 90; track(x, y, w, h); c.save(); rr(x - 20, y, w + 40, h, 25); c.clip();
    const q = c.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, '#2fb7c9'); q.addColorStop(.55, '#6fe08a'); q.addColorStop(.88, '#ffd23a'); q.addColorStop(1, '#ff7a2e'); c.fillStyle = q; c.fillRect(x - 20, y, 20 + w * p / 100, h); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x - 20, y + 4, 20 + w * p / 100, h * .22);
    c.fillStyle = full ? 'rgba(255,240,150,.75)' : 'rgba(255,210,70,.3)'; c.fillRect(x + w * .9, y, w * .1 + 20, h); c.fillStyle = '#fff2b0'; c.fillRect(x + w * .9 - 2, y, 4, h); c.restore(); bar3('gauge', 400, 116, 120, x - 78, y - 33, w + 156); starAt(x + w * .95, y - 28, full ? 20 : 14, '#ffd84a', '#5b2a08');
    const m = x + w * p / 100, z2 = full ? 74 : 62; spr('bait', m - z2 / 2, y + h / 2 - z2 / 2, z2, z2);
  }
  if (mode === 'fight') { drawGauge(); if (fight.over) endFight(); }
  fx = fx.filter((p) => T - p.t < 950); for (const p of fx) { const a = (T - p.t) / 950; c.globalAlpha = Math.min(1, 2.2 - a * 2.2); text(p.s, Math.min(W - 150, Math.max(150, p.x)), p.y - a * 46, p.big ? 42 : 31, p.col, '#0c324d'); c.globalAlpha = 1; }
  if (mode === 'fly' && n > 650 && cur) { burst(tx, ty, 14); bitAt = cur.wait; set('wait'); say('입질을 기다려요…'); }
  else if (mode === 'wait' && n > bitAt) { set('bite'); burst(bob.x, bob.y, 12); say('지금 눌러요!'); }
  else if (mode === 'bite' && n > E.MODE[z].react) finish(null, false);
}

// ── 상점, 항해사, 도감
let tab = 'rod', ask = null;
function shopUI() {
  const p = (n) => `+${n - 100}%`, G = `가진 골드 ${fmt(sv.gold)}.${sv.frozen ? ' 지금은 자산이 동결되어 살 수 없어요.' : ''}`;
  if (tab === 'rod') { $('shH').textContent = '낚싯대 상점'; $('shP').textContent = `${G} 평소 항해에서만 쓰고, 공인 도전에서는 모두 샛별 낚싯대를 써요.`; }
  if (tab === 'boat') { $('shH').textContent = '조선소'; $('shP').textContent = `${G} 배가 클수록 물고기를 많이 실어요.`; }
  if (tab === 'nav') { $('shH').textContent = '항해사 고르기'; $('shP').textContent = sv.voy ? '지금은 항해하는 중이라 바꿀 수 없어요. 판매를 마친 뒤에 골라 주세요.' : '내가 가진 편린만 항해사로 태울 수 있어요. 공인 도전에는 능력이 적용되지 않아요.'; }
  const btn = (k, own, on, price) => `<button class="${own ? 'sub' : 'go'}" data-r="${k}" ${on || (!own && (sv.gold < price || sv.frozen)) || (tab === 'nav' && sv.voy) ? 'disabled' : ''}>${on ? '사용 중' : own ? '고르기' : ask === k ? '정말 살까요?' : fmt(price) + ' 골드'}</button>`;
  if (tab === 'rod') $('rods').innerHTML = Object.entries(E.RODS).map(([k, r]) => { const t = []; if (r.ms) t.push(`버티는 시간 +${r.ms / 1000}초`); if (r.pull > 100) t.push(`당기는 힘 ${p(r.pull)}`); if (r.blue > 100) t.push(`파란 칸 ${p(r.blue)}`); if (r.yel > 100) t.push(`노란 칸 ${p(r.yel)}`); if (r.luck) t.push(`희귀 확률 +${r.luck / 10}%p`); if (r.leg) t.push(`전설 확률 +${r.leg / 10}%p`); if (r.big) t.push('큰 물고기'); return `<div class="rod gp ${sv.rod === k ? 'on' : ''}"><img alt="" src="${rodImage(k)}"><div><h3>${r.n}</h3><p>${k === 'oak' ? '모두가 처음부터 가진 낚싯대예요.' : r.d}</p><div class="tags">${t.map((x) => `<span>${x}</span>`).join('') || '<span>기본 능력</span>'}</div></div>${btn(k, sv.own.includes(k), sv.rod === k, r.price)}</div>`; }).join('');
  if (tab === 'boat') $('rods').innerHTML = Object.entries(M.BOATS).map(([k, r]) => `<div class="rod gp bt ${sv.boat === k ? 'on' : ''}"><img alt="" src="${boatImage(k)}"><div><h3>${r.n}</h3><p>${r.d}</p><div class="tags"><span>적재 ${r.cap / 10}kg</span></div></div>${btn(k, sv.boats.includes(k), sv.boat === k, r.price)}</div>`).join('');
  if (tab === 'nav') $('rods').innerHTML = Object.entries(E.NAV).map(([k, r]) => `<div class="rod ${sv.nav === k ? 'on' : ''} ${hasNav(k) ? '' : 'lock'}"><img alt="" src="${navImage(k)}"><div><h3>${r.n}</h3><p>${r.d}</p></div>${hasNav(k) ? btn(k, true, sv.nav === k, 0) : '<span class="need">편린이 필요해요</span>'}</div>`).join('');
}
$('rods').onclick = (e) => { const k = e.target.dataset && e.target.dataset.r; if (!k) return; const kind = tab, own = kind === 'nav' || (kind === 'rod' ? sv.own : sv.boats).includes(k); if (!own && ask !== k) { ask = k; shopUI(); return; }
  ask = null; call(async () => { await api.gear(kind, k, !own); const st = await api.getState(); if (dead) return; apply(st); shopUI(); port(); }); };
function colUI() {
  $('colT').textContent = `${TOTAL}종 가운데 ${found().length}종을 알아냈어요. 이번 달 도감 점수는 ${Object.keys(sv.month).length}종, ${fmt(sv.score)}점이에요.`; $('one').textContent = '카드를 누르면 설명과 어종 점수가 나와요.';
  $('cards').innerHTML = [1, 2, 3].map((z) => `<h3 class="zone">${E.SPOTS[z].n}</h3><div class="grid">` + KS.filter((k) => E.SP[k].z === z).map((k) => { const o = rec(k), s = E.SP[k]; return `<button class="fc ${o ? '' : 'no'} ${s.g}" data-k="${k}">${o && isBig(o.q) ? '<em>월척</em>' : ''}<img alt="" src="${thumb[k]}"><b>${o ? s.n : '???'}</b>${o ? `<strong>${cm(E.sizeOf(k, o.q))}</strong>${+o.n || 1}마리<i>${sv.month[k] !== undefined ? `이번 달 ${fmt(points(k, sv.month[k]))}점` : '이번 달은 아직'}</i>` : E.GRADE[s.g]}</button>`; }).join('') + '</div>').join('');
}
$('cards').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k, s = E.SP[k]; $('one').textContent = rec(k) ? `${s.n}: ${s.d}${s.from ? ` (${s.from})` : ''} 어종 점수 ${E.score(k)}점, 크게 낚으면 도감 점수가 최대 ${fmt(points(k, 1000))}점까지 올라가요.` : `${E.GRADE[s.g]} 등급이에요. ${E.SPOTS[s.z].n} 어딘가에 살아요.`; };

// ── 입력
cv.addEventListener('pointerdown', (e) => { if (e.button) return; try { cv.setPointerCapture(e.pointerId); } catch (x) {} press(); });
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', () => { if (mode === 'charge') set('idle'); }); cv.addEventListener('contextmenu', (e) => e.preventDefault());
const onBlur = () => { if (mode === 'charge') set('idle'); }, onDown = (e) => { const t = e.composedPath()[0]; if (e.code !== 'Space' || paused() || mode === 'port' || (t && t.closest && t.closest('button,summary'))) return; e.preventDefault(); if (!e.repeat) press(); }, onUp = (e) => { if (e.code === 'Space') release(); };
addEventListener('blur', onBlur); addEventListener('keydown', onDown); addEventListener('keyup', onUp);
const free = (f) => (e) => { e.currentTarget.blur(); f(); };
$('bHome').onclick = free(goHome); $('bExit').onclick = free(() => opts.onExit()); $('bCol').onclick = free(() => { colUI(); show('col', 1); }); $('bHelp').onclick = free(() => show('help', 1));
for (const [b, t] of [['bNav', 'nav'], ['bBoat', 'boat'], ['bRod', 'rod']]) $(b).onclick = free(() => { tab = t; ask = null; shopUI(); show('shop', 1); });
$('bRank').onclick = free(rankOpen); $('rGo').onclick = free(rankStart); $('rDone').onclick = free(() => { show('rEnd', 0); goPort(); });
for (const b of root.querySelectorAll('[data-x]')) b.onclick = free(() => { show(b.dataset.x, 0); if (b.dataset.x === 'help') try { localStorage.setItem(seenKey, '1'); } catch (e) {} });

// ── 시작
function boot() {
  $('load').textContent = '바다로 가는 중이에요…'; api.getState().then((st) => { if (dead) return; apply(st); show('load', 0); port(); frame(); let seen = false; try { seen = localStorage.getItem(seenKey) === '1'; } catch (e) {}
    if (opts.openRank && (opts.canChallenge || sv.open || sv.test)) rankOpen(); else if (!seen) show('help', 1);
  }, (e) => { if (dead) return; $('load').innerHTML = '<span></span><button class="go" id="again">다시 시도</button><button class="sub" id="leave">나가기</button>'; $('load').firstChild.textContent = e.message; $('again').onclick = boot; $('leave').onclick = () => opts.onExit(); });
}
boot();
return () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); for (const t of timers) clearTimeout(t); removeEventListener('blur', onBlur); removeEventListener('keydown', onDown); removeEventListener('keyup', onUp); root.innerHTML = ''; };
}
