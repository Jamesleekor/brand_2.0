// @ts-nocheck
/* eslint-disable */
// 천공 미궁 #05 미로 엔진 — 서버 미로 은행(engine_version cheongong_05_engine_v1)과 같은 코드.
// 이 파일은 /miroom/engine.js 에서 그대로 옮겼다. 손으로 고치면 서버 미로와 어긋나므로 고치지 않는다.
// 서버는 (층, 시드)로 고른 미로를 grid/items로 보내고, 브라우저는 같은 (층, 시드)로 다시 만들어 두 결과가 같은지 확인한다.
const __cg5: any = {};
/* 천공 미궁 #05 — 미로 엔진 (베타)
 * 층 설계도 → 시드로 미로 생성 → 풀이 가능·갇힘 없음 검사 → 최단 입력 수(par) 계산.
 * 같은 (층, 시드) → 항상 같은 미로. 브라우저와 Node 양쪽에서 동작한다. */
(function (root) {
  'use strict';
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], OPP = [2, 3, 0, 1];
  var T = { FLOOR: 0, ICE: 1, KEY: 2, DOOR: 3, PORTAL: 4, SWITCH: 5, RED: 6, BLUE: 7 };

  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(a, b) {
    var h = (a ^ 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (b >>> 0), 0x85ebca6b) >>> 0; h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
    return h >>> 0;
  }
  function shuffle(arr, R) {
    for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }

  /* ---------- 판 모양 ---------- */
  var SHAPES = {
    square: function () { return true; },
    diamond: function (x, y, n) { var c = (n - 1) / 2; return Math.abs(x - c) + Math.abs(y - c) <= c + 0.01; },
    octagon: function (x, y, n) { var c = (n - 1) / 2; return Math.abs(x - c) + Math.abs(y - c) <= c * 1.45; },
    cross: function (x, y, n) { var c = (n - 1) / 2, a = n / 5.5; return Math.abs(x - c) <= a || Math.abs(y - c) <= a; },
    hexagon: function (x, y, n) { var c = (n - 1) / 2; return Math.abs(x - c) <= c - Math.abs(y - c) * 0.55 + 0.01; },
    ring: function (x, y, n) { var c = (n - 1) / 2, d = Math.hypot(x - c, y - c); return d <= c + 0.45 && d >= c * 0.38; },
    triangle: function (x, y, n) { var c = (n - 1) / 2; return Math.abs(x - c) <= y * c / (n - 1) + 0.6; },
    lshape: function (x, y, n) { var c = (n - 1) / 2; return !(x > c + 0.5 && y < c - 0.5); },
    star: function (x, y, n) { var c = (n - 1) / 2, a = n / 9; return SHAPES.diamond(x, y, n) || Math.abs(x - c) <= a || Math.abs(y - c) <= a; }
  };
  var SHAPE_KO = { square: '정사각형', diamond: '마름모', octagon: '팔각형', cross: '십자', hexagon: '육각형', ring: '고리', triangle: '삼각형', lshape: 'ㄴ자', star: '별' };
  var SHAPE_POOL = ['square', 'diamond', 'octagon', 'cross', 'hexagon', 'ring', 'triangle', 'lshape', 'star'];
  var SHAPE_INTRO = ['diamond', 'hexagon', 'cross', 'octagon', 'star'];

  var maskCache = {};
  function buildMask(shape, n) {
    var key = shape + n;
    if (maskCache[key]) return maskCache[key];
    var N = n * n, m = new Uint8Array(N), x, y;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) m[y * n + x] = SHAPES[shape](x, y, n) ? 1 : 0;
    // 가장 큰 연결 덩어리만 남긴다
    var comp = new Int32Array(N).fill(-1), best = -1, bestSize = 0, id = 0;
    for (var i = 0; i < N; i++) {
      if (!m[i] || comp[i] >= 0) continue;
      var q = [i], size = 0; comp[i] = id;
      while (q.length) {
        var c = q.pop(); size++;
        var cx = c % n, cy = (c / n) | 0;
        for (var d = 0; d < 4; d++) {
          var nx = cx + DX[d], ny = cy + DY[d];
          if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
          var nb = ny * n + nx;
          if (m[nb] && comp[nb] < 0) { comp[nb] = id; q.push(nb); }
        }
      }
      if (size > bestSize) { bestSize = size; best = id; }
      id++;
    }
    var count = 0;
    for (i = 0; i < N; i++) { m[i] = comp[i] === best ? 1 : 0; count += m[i]; }
    maskCache[key] = { m: m, count: count };
    return maskCache[key];
  }
  function sizeFor(shape, cells) {
    for (var n = 5; n <= 21; n += 2) { var b = buildMask(shape, n); if (b.count >= cells) return { n: n, mask: b.m }; }
    return { n: 21, mask: buildMask(shape, 21).m };
  }

  /* ---------- 층 설계도 ---------- */
  var SIDE = [0,
    7, 9, 9, 11, 11, 11, 11, 13, 13, 13,
    13, 13, 13, 15, 17, 15, 15, 17, 17, 17,
    13, 15, 15, 15, 15, 15, 15, 15, 17, 17,
    15, 15, 17, 17, 17, 15, 17, 17, 17, 17,
    17, 17, 17, 19, 19, 17, 19, 19, 19, 19];
  // keys: 길 위의 진짜 문 · decoy: 미끼 문(막다른 방) · nested: 열쇠가 다른 문 안에 · portals: 꼭 필요한 순간이동 문
  // dportals: 막다른 방으로 가는 미끼 순간이동 문 · xsw: 길 위·옆의 추가 스위치 · fakeDecoy: 출구와 상관없는 가짜 벽
  var MECH = {
    11: { keys: 1 }, 12: { keys: 1, decoy: 1 }, 13: { keys: 1, decoy: 1 }, 14: { keys: 2, decoy: 1 }, 15: { keys: 1, nested: 1, decoy: 1 },
    16: { fog: 1 }, 17: { fog: 1, keys: 1 }, 18: { fog: 1, keys: 1, decoy: 1 }, 19: { fog: 1, keys: 1, nested: 1, decoy: 1 }, 20: { fog: 1, keys: 2, decoy: 1 },
    21: { ice: 2 }, 22: { ice: 3 }, 23: { oneway: 5 }, 24: { ice: 3, oneway: 4 }, 25: { ice: 3, oneway: 4, keys: 1, decoy: 1 },
    26: { portals: 1 }, 27: { portals: 1, dportals: 1 }, 28: { portals: 1, dportals: 1, keys: 1, decoy: 1 }, 29: { portals: 2, dportals: 1 }, 30: { portals: 2, dportals: 1, ice: 2 },
    31: { gates: 2 }, 32: { gates: 2, xsw: 1 }, 33: { gates: 3, xsw: 1 }, 34: { gates: 3, xsw: 2, keys: 1, decoy: 1 }, 35: { gates: 2, xsw: 1, portals: 1, dportals: 1 },
    36: { rotate: 15 }, 37: { rotate: 12, keys: 1, decoy: 1 }, 38: { rotate: 12, portals: 1, dportals: 1 }, 39: { rotate: 10, ice: 3 }, 40: { rotate: 10, gates: 2, xsw: 1 },
    41: { fake: 2, fakeDecoy: 2 }, 42: { fake: 2, fakeDecoy: 3 }, 43: { fake: 3, fakeDecoy: 3, keys: 1, decoy: 1 }, 44: { fake: 3, fakeDecoy: 3, portals: 1, dportals: 1 }, 45: { fake: 3, fakeDecoy: 3, fog: 1 },
    46: { fog: 1, keys: 2, decoy: 1, portals: 1, dportals: 1 }, 47: { ice: 3, gates: 2, xsw: 1, oneway: 4 }, 48: { rotate: 10, fake: 2, fakeDecoy: 2, keys: 1, nested: 1 },
    49: { fog: 1, gates: 2, xsw: 1, portals: 1, dportals: 1 }, 50: { fog: 1, keys: 1, nested: 1, decoy: 1, gates: 2, portals: 1, dportals: 1, ice: 2, fake: 2, fakeDecoy: 2 }
  };
  // 21층부터는 모든 층이 어둠(안개) 속 — 구간 장치는 그 위에 더해진다
  for (var ff = 21; ff <= 50; ff++) MECH[ff].fog = 1;
  // 등불이 비추는 거리(칸): 층이 오를수록 좁아진다
  // 16~20층은 넓게(처음 만나는 어둠), 21~25층은 조금 좁게, 26~30층은 v1.1의 16~20층 수준
  function fogRadius(f) { return f <= 20 ? 4.0 : f <= 25 ? 3.2 : f <= 30 ? 2.5 : f <= 40 ? 2.3 : 2.1; }
  var BANDS = [
    { from: 1, to: 5, name: '첫 계단', mech: '기본 미로', ability: '기초', desc: '출구 계단까지 길을 찾아요.' },
    { from: 6, to: 10, name: '모양의 방', mech: '다각형 판', ability: '공간감각', desc: '층마다 판 모양이 달라져요.' },
    { from: 11, to: 15, name: '열쇠 회랑', mech: '색 열쇠와 문', ability: '계획력', desc: '같은 색 열쇠가 있어야 문이 열려요. 필요 없는 열쇠와 문도 섞여 있고, 열쇠가 다른 문 안에 있기도 해요.' },
    { from: 16, to: 20, name: '안개 숲', mech: '안개', ability: '기억력', desc: '작전 시간에 길을 외우세요. 출발하면 등불 주변만 보여요.' },
    { from: 21, to: 25, name: '얼음 동굴', mech: '얼음·일방통행 + 어둠', ability: '계획력', desc: '21층부터는 늘 어둠 속이에요. 얼음 위에선 막힐 때까지 미끄러져요. 화살표 방향으로만 지나갈 수 있어요.' },
    { from: 26, to: 30, name: '차원의 문', mech: '순간이동 문 + 어둠', ability: '공간감각', desc: '어둠 속에서 같은 색 문끼리 이어져요. 막다른 방으로 가는 문도 있어요.' },
    { from: 31, to: 35, name: '스위치 성채', mech: '스위치 문 + 어둠', ability: '계획력', desc: '어둠 속에서 스위치를 밟을 때마다 빨강·파랑 문이 번갈아 열려요. 길 위의 스위치도 조심하세요.' },
    { from: 36, to: 40, name: '회전 탑', mech: '회전 판 + 어둠', ability: '공간감각', desc: '어둠 속에서 일정 시간마다 판이 90° 돌아가요. 조작은 화면 기준이에요.' },
    { from: 41, to: 45, name: '숨은 길', mech: '가짜 벽 + 어둠', ability: '관찰력', desc: '어둠 속에서 반짝이는 표시가 있는 벽은 지나갈 수 있어요. 모든 숨은 길이 출구로 이어지진 않아요.' },
    { from: 46, to: 50, name: '천공의 정상', mech: '종합 + 어둠', ability: '모두', desc: '어둠 속에서 지금까지의 모든 장치가 섞여 나와요.' }
  ];
  // 층별 목표 최단 입력 수(par). measure.js로 측정한 값을 쓴다.
  // 같은 층 미로는 이 값 ±12% 안의 것만 고르므로, 다른 미로여도 시간 비교가 공정하다.
  var useTarget = true;
  var PAR = [0,21,29,30,39,38,42,44,50,50,54,68,67,66,90,114,63,76,88,117,104,56,62,62,62,79,59,60,75,64,63,92,88,110,111,91,64,91,67,70,96,72,71,89,72,74,97,104,122,100,139];
  function parTarget(f) { return PAR ? PAR[f] : 0; }

  function bandOf(f) { return BANDS[Math.min(9, Math.floor((f - 1) / 5))]; }
  // 제한 시간 (같은 층은 모두 같은 제한 시간)
  //  1~20층: 10초 + 목표 최단 칸 수 × 0.55초
  // 21~50층: 6초 + 목표 최단 칸 수 × 0.46초 (모든 층 어둠) — 순간 착각하면 시간이 모자랄 수 있다
  function limitMs(f) {
    var p = parTarget(f);
    if (f <= 20) return Math.round(10 + p * 0.55) * 1000;
    return Math.round(6 + p * 0.46) * 1000;
  }
  // 걸음 수 제한 = 그 미로의 최단 칸 수 × 배수 (1~10층 1.8 · 11~20층 1.5 · 21~30층 1.4 · 31~50층 1.35, 안개 층은 +0.25)
  function stepFactor(f) { var b = f <= 10 ? 1.8 : f <= 20 ? 1.5 : f <= 30 ? 1.4 : 1.35; return Math.round((b + ((MECH[f] || {}).fog ? (f <= 20 ? 0.25 : 0.2) : 0)) * 100) / 100; }
  // 작전 시간: 출발 전 지도를 보고 계획하는 시간(기록에 들어가지 않음). 움직이면 바로 출발.
  function planSec() { return 10; }
  function recipe(f) {
    var mech = MECH[f] || {};
    var side = SIDE[f];
    var r = {
      f: f, cells: Math.round(side * side * 0.94), side: side,
      loops: mech.fake ? 0.025 : 0.03,
      keys: mech.keys || 0, decoy: mech.decoy || 0, nested: mech.nested || 0,
      fog: mech.fog ? fogRadius(f) : 0, ice: mech.ice || 0, oneway: mech.oneway || 0,
      portals: mech.portals || 0, dportals: mech.dportals || 0, gates: mech.gates || 0, xsw: mech.xsw || 0,
      rotate: mech.rotate || 0, fake: mech.fake || 0, fakeDecoy: mech.fakeDecoy || 0,
      limit: limitMs(f)
    };
    if (f <= 5) r.cells = side * side;
    r.plan = planSec(f); r.stepFactor = stepFactor(f);
    r.target = useTarget ? parTarget(f) : 0;
    return r;
  }

  /* ---------- 미로 객체 ---------- */
  function makeMaze(n, mask) {
    var N = n * n, nbr = new Int32Array(N * 4).fill(-1);
    for (var c = 0; c < N; c++) {
      if (!mask[c]) continue;
      var x = c % n, y = (c / n) | 0;
      for (var d = 0; d < 4; d++) {
        var nx = x + DX[d], ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        var nb = ny * n + nx;
        if (mask[nb]) nbr[c * 4 + d] = nb;
      }
    }
    return {
      n: n, N: N, mask: mask, nbr: nbr,
      open: new Uint8Array(N), block: new Uint8Array(N), fake: new Uint8Array(N),
      t: new Uint8Array(N), v: new Uint8Array(N), partner: new Int32Array(N).fill(-1),
      s: -1, e: -1
    };
  }
  function link(M, c, d) { var nb = M.nbr[c * 4 + d]; M.open[c] |= 1 << d; M.open[nb] |= 1 << OPP[d]; }
  function unlink(M, c, d) { var nb = M.nbr[c * 4 + d]; M.open[c] &= ~(1 << d); M.open[nb] &= ~(1 << OPP[d]); }
  function dirTo(M, a, b) { for (var d = 0; d < 4; d++) if (M.nbr[a * 4 + d] === b) return d; return -1; }
  function deg(M, c) { var o = M.open[c]; return (o & 1) + ((o >> 1) & 1) + ((o >> 2) & 1) + ((o >> 3) & 1); }
  function isBarrier(t) { return t === T.DOOR || t === T.RED || t === T.BLUE; }

  // 열린 통로만 따라가는 단순 BFS (장치 무시, 장벽 칸은 들어가지 않음 옵션)
  function bfsPlain(M, srcs, avoidBarrier) {
    var dist = new Int32Array(M.N).fill(-1), par = new Int32Array(M.N).fill(-1), q = new Int32Array(M.N), h = 0, tl = 0;
    for (var i = 0; i < srcs.length; i++) { dist[srcs[i]] = 0; q[tl++] = srcs[i]; }
    while (h < tl) {
      var c = q[h++];
      for (var d = 0; d < 4; d++) {
        if (!(M.open[c] & (1 << d))) continue;
        var nb = M.nbr[c * 4 + d];
        if (dist[nb] >= 0) continue;
        if (avoidBarrier && isBarrier(M.t[nb])) continue;
        dist[nb] = dist[c] + 1; par[nb] = c; q[tl++] = nb;
      }
    }
    return { dist: dist, par: par };
  }

  /* ---------- 한 번의 입력 처리 (게임·검증·채점이 모두 이 함수 하나를 쓴다) ---------- */
  function step(M, p, k, s, d) {
    var cur = p, moved = false, trail = [], ev = [];
    for (var guard = 0; guard < 400; guard++) {
      if (!(M.open[cur] & (1 << d)) || (M.block[cur] & (1 << d))) break;
      var q = M.nbr[cur * 4 + d], tq = M.t[q];
      if (tq === T.DOOR && !(k & (1 << M.v[q]))) break;
      if (tq === T.RED && s !== 0) break;
      if (tq === T.BLUE && s !== 1) break;
      cur = q; moved = true; trail.push(q);
      if (tq === T.KEY) { if (!(k & (1 << M.v[q]))) ev.push('key'); k |= 1 << M.v[q]; }
      else if (tq === T.SWITCH) { s ^= 1; ev.push('switch'); }
      else if (tq === T.PORTAL) { cur = M.partner[q]; trail.push(-1, cur); ev.push('portal'); }
      if (tq === T.DOOR) ev.push('door');
      if (cur === M.e) break;
      if (M.t[cur] !== T.ICE) break;
      ev.push('slide');
    }
    return { p: cur, k: k, s: s, moved: moved, trail: trail, ev: ev };
  }

  /* ---------- 상태 탐색: 풀이 가능 / 갇힘 없음 / 최단 입력 수 ---------- */
  function solve(M, wantPath) {
    var N = M.N, S = N * 16;
    var dist = new Int32Array(S).fill(-1), prev = new Int32Array(S).fill(-1), prevD = new Int8Array(S);
    var q = new Int32Array(S), h = 0, tl = 0;
    var ef = [], et = [];
    var start = M.s;
    dist[start] = 0; q[tl++] = start;
    var goal = -1;
    while (h < tl) {
      var id = q[h++], p = id % N, rest = (id / N) | 0, k = rest & 7, s = rest >> 3;
      if (p === M.e) { if (goal < 0) goal = id; continue; }
      for (var d = 0; d < 4; d++) {
        var r = step(M, p, k, s, d);
        if (!r.moved) continue;
        var nid = r.p + N * (r.k + 8 * r.s);
        if (nid === id) continue;
        ef.push(id); et.push(nid);
        if (dist[nid] < 0) { dist[nid] = dist[id] + 1; prev[nid] = id; prevD[nid] = d; q[tl++] = nid; }
      }
    }
    if (goal < 0) return { ok: false, reason: 'unsolvable' };
    // 역방향: 도달 가능한 모든 상태에서 출구로 갈 수 있는지
    var radj = {}, i;
    for (i = 0; i < ef.length; i++) { (radj[et[i]] || (radj[et[i]] = [])).push(ef[i]); }
    var co = new Uint8Array(S), rq = [];
    for (i = 0; i < tl; i++) { var sid = q[i]; if (sid % N === M.e) { co[sid] = 1; rq.push(sid); } }
    while (rq.length) {
      var c = rq.pop(), list = radj[c];
      if (!list) continue;
      for (var j = 0; j < list.length; j++) if (!co[list[j]]) { co[list[j]] = 1; rq.push(list[j]); }
    }
    for (i = 0; i < tl; i++) if (!co[q[i]]) return { ok: false, reason: 'trap' };
    var out = { ok: true, par: dist[goal], states: tl };
    if (wantPath) {
      var cells = [], dirs = [], cur = goal;
      while (cur !== start) { cells.push(cur % N); dirs.push(prevD[cur]); cur = prev[cur]; }
      cells.push(start % N);
      out.cells = cells.reverse(); out.dirs = dirs.reverse();
    }
    return out;
  }

  /* ---------- 생성 ---------- */
  // 길 위의 칸들에서 갈라져 나가는 "틀린 갈래"가 깊을수록, 특히 출구 쪽에 많을수록 헷갈리는 미로로 본다.
  function difficulty(M, route) {
    var N = M.N, on = new Uint8Array(N), i, c, d;
    var uniq = [];
    for (i = 0; i < route.length; i++) if (!on[route[i]]) { on[route[i]] = 1; uniq.push(route[i]); }
    var seen = new Int32Array(N), stamp = 0, q = new Int32Array(N), score = 0;
    for (i = 0; i < uniq.length; i++) {
      c = uniq[i];
      var w = 1 + 0.6 * (i / uniq.length);
      for (d = 0; d < 4; d++) {
        if (!(M.open[c] & (1 << d))) continue;
        var nb = M.nbr[c * 4 + d];
        if (on[nb]) continue;
        stamp++; var h = 0, tl = 0, size = 0;
        q[tl++] = nb; seen[nb] = stamp;
        while (h < tl && size < 40) {
          var x = q[h++]; size++;
          for (var e = 0; e < 4; e++) {
            if (!(M.open[x] & (1 << e))) continue;
            var y = M.nbr[x * 4 + e];
            if (on[y] || seen[y] === stamp) continue;
            seen[y] = stamp; q[tl++] = y;
          }
          if (M.t[x] === T.PORTAL && M.partner[x] >= 0 && !on[M.partner[x]] && seen[M.partner[x]] !== stamp) { seen[M.partner[x]] = stamp; q[tl++] = M.partner[x]; }
        }
        score += w * Math.pow(size, 0.6);
      }
    }
    var n = M.n, man = Math.abs(M.s % n - M.e % n) + Math.abs(((M.s / n) | 0) - ((M.e / n) | 0));
    return score * (1 + 0.1 * Math.min(5, uniq.length / (man + 1)));
  }

  function tryGen(rc, seed) {
    var R = mulberry(seed);
    var shape = rc.f <= 5 ? 'square' : rc.f <= 10 ? SHAPE_INTRO[rc.f - 6] : SHAPE_POOL[Math.floor(R() * SHAPE_POOL.length)];
    var sz = sizeFor(shape, rc.cells), n = sz.n, mask = sz.mask;
    var M = makeMaze(n, mask), N = M.N, i, c, d;
    var cells = [];
    for (i = 0; i < N; i++) if (mask[i]) cells.push(i);

    // 1) 완전 미로: 성장 나무 (최근 칸 50%, 무작위 50%) — 갈림길이 많은 미로
    var vis = new Uint8Array(N), active = [cells[Math.floor(R() * cells.length)]];
    vis[active[0]] = 1;
    while (active.length) {
      var idx = R() < 0.5 ? active.length - 1 : Math.floor(R() * active.length);
      c = active[idx];
      var dirs = shuffle([0, 1, 2, 3], R), found = false;
      for (var a = 0; a < 4; a++) {
        var nb = M.nbr[c * 4 + dirs[a]];
        if (nb >= 0 && !vis[nb]) { link(M, c, dirs[a]); vis[nb] = 1; active.push(nb); found = true; break; }
      }
      if (!found) active.splice(idx, 1);
    }

    // 2) 출발·출구: 서로 가장 먼 두 칸
    var b0 = bfsPlain(M, [cells[Math.floor(R() * cells.length)]]), far = 0, fd = -1;
    for (i = 0; i < cells.length; i++) if (b0.dist[cells[i]] > fd) { fd = b0.dist[cells[i]]; far = cells[i]; }
    var b1 = bfsPlain(M, [far]), far2 = far; fd = -1;
    for (i = 0; i < cells.length; i++) if (b1.dist[cells[i]] > fd) { fd = b1.dist[cells[i]]; far2 = cells[i]; }
    if (R() < 0.5) { M.s = far; M.e = far2; } else { M.s = far2; M.e = far; }
    var bs = bfsPlain(M, [M.s]), path = [];
    for (c = M.e; c >= 0; c = bs.par[c]) path.push(c);
    path.reverse();
    var L = path.length, onPath = new Uint8Array(N), pathIdx = new Int32Array(N).fill(-1);
    for (i = 0; i < L; i++) { onPath[path[i]] = 1; pathIdx[path[i]] = i; }

    // 길에 매달린 곁가지 나무: 부모·뿌리(길의 몇 번째 칸에 붙었나)·크기
    var tpar = new Int32Array(N).fill(-1), root = new Int32Array(N).fill(-1), order = [], tq = path.slice();
    for (i = 0; i < L; i++) root[path[i]] = i;
    for (var h0 = 0; h0 < tq.length; h0++) {
      c = tq[h0]; order.push(c);
      for (d = 0; d < 4; d++) {
        if (!(M.open[c] & (1 << d))) continue;
        var ch = M.nbr[c * 4 + d];
        if (root[ch] >= 0) continue;
        root[ch] = root[c]; tpar[ch] = c; tq.push(ch);
      }
    }
    var sub = new Int32Array(N);
    for (i = order.length - 1; i >= 0; i--) { c = order[i]; sub[c] += 1; if (tpar[c] >= 0 && !onPath[tpar[c]]) sub[tpar[c]] += sub[c]; }

    // 3) 길 위의 장치 (진짜 문·스위치 문·순간이동 절단) — 길 순서대로
    var events = [];
    for (i = 0; i < rc.keys; i++) events.push('door');
    for (i = 0; i < rc.portals; i++) events.push('portal');
    for (i = 0; i < rc.gates; i++) events.push('gate');
    shuffle(events, R);
    var m = events.length;
    if (m && L < 4 * m + 8) return null;
    var pos = [], span = L - 7;
    for (i = 0; i < m; i++) {
      var jit = Math.floor((R() - 0.5) * span / (m + 1) / 2);
      var p = 3 + Math.floor(span * (i + 1) / (m + 1)) + jit;
      if (i && p < pos[i - 1] + 3) p = pos[i - 1] + 3;
      if (p > L - 4) return null;
      pos.push(p);
    }
    var color = 0, gateCount = 0, doorEvents = [];
    for (i = 0; i < m; i++) {
      var pc = path[pos[i]];
      if (events[i] === 'door') { M.t[pc] = T.DOOR; M.v[pc] = color; events[i] = { type: 'door', color: color++, pos: pos[i], idx: i }; doorEvents.push(events[i]); }
      else if (events[i] === 'gate') { M.t[pc] = gateCount % 2 === 0 ? T.BLUE : T.RED; gateCount++; events[i] = { type: 'gate', pos: pos[i] }; }
      else { unlink(M, pc, dirTo(M, pc, path[pos[i] + 1])); events[i] = { type: 'portal', pos: pos[i] }; }
    }

    // 3b) 곁가지 방(막다른 방) 만들기: 열쇠 속 열쇠 · 미끼 문 · 미끼 순간이동
    var taken = new Uint8Array(N);
    function subtree(x) {
      var out = [x], st = [x];
      while (st.length) {
        var y = st.pop();
        for (var dd = 0; dd < 4; dd++) {
          if (!(M.open[y] & (1 << dd))) continue;
          var z = M.nbr[y * 4 + dd];
          if (tpar[z] === y) { out.push(z); st.push(z); }
        }
      }
      return out;
    }
    function pocket(lo, hi, maxRoot) {
      var cand = [];
      for (var t = 0; t < cells.length; t++) {
        var x = cells[t];
        if (onPath[x] || tpar[x] < 0 || sub[x] < lo || sub[x] > hi || taken[x] || M.t[x] !== T.FLOOR) continue;
        if (maxRoot !== undefined && root[x] >= maxRoot) continue;
        if (isBarrier(M.t[tpar[x]])) continue;
        cand.push(x);
      }
      shuffle(cand, R);
      for (var u = 0; u < cand.length; u++) {
        var list = subtree(cand[u]), ok = true;
        for (var v = 0; v < list.length; v++) if (taken[list[v]] || M.t[list[v]] !== T.FLOOR) { ok = false; break; }
        if (!ok) continue;
        for (v = 0; v < list.length; v++) taken[list[v]] = 1;
        taken[tpar[cand[u]]] = 1; // 입구 바로 앞 칸에는 다른 물건을 두지 않는다
        return { entry: cand[u], cells: list, parent: tpar[cand[u]] };
      }
      return null;
    }
    var nestPocket = null, decoyPockets = [], portalPockets = [];
    if (rc.nested && doorEvents.length) {
      var target = doorEvents[doorEvents.length - 1];
      nestPocket = pocket(5, 20, target.pos);
      if (!nestPocket) return null;
      nestPocket.color = color++;
      M.t[nestPocket.entry] = T.DOOR; M.v[nestPocket.entry] = nestPocket.color;
      nestPocket.forDoor = target;
    }
    for (i = 0; i < rc.decoy; i++) {
      var dp = pocket(4, 18);
      if (!dp) return null;
      dp.color = color++;
      M.t[dp.entry] = T.DOOR; M.v[dp.entry] = dp.color;
      decoyPockets.push(dp);
    }
    if (color > 3) return null;
    for (i = 0; i < rc.dportals; i++) {
      var pp = pocket(4, 16);
      if (!pp) return null;
      unlink(M, pp.entry, dirTo(M, pp.entry, pp.parent));
      portalPockets.push(pp);
    }

    // 4) 구역 나누기 (장벽 칸·절단으로 나뉜 덩어리)
    var zone = new Int32Array(N).fill(-1), zn = 0;
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      if (zone[c] >= 0 || isBarrier(M.t[c])) continue;
      var stack = [c]; zone[c] = zn;
      while (stack.length) {
        var x = stack.pop();
        for (d = 0; d < 4; d++) {
          if (!(M.open[x] & (1 << d))) continue;
          var y = M.nbr[x * 4 + d];
          if (zone[y] >= 0 || isBarrier(M.t[y])) continue;
          zone[y] = zn; stack.push(y);
        }
      }
      zn++;
    }
    var zseq = [];
    for (i = 0; i < L; i++) { var z = zone[path[i]]; if (z >= 0 && zseq[zseq.length - 1] !== z) zseq.push(z); }
    if (zseq.length !== m + 1) return null;
    var zIndex = {};
    for (i = 0; i < zseq.length; i++) zIndex[zseq[i]] = i;

    // 5) 같은 구역 안에서만 고리(여러 갈래 길) 추가
    var cand = [];
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      for (d = 1; d <= 2; d++) {
        var nb2 = M.nbr[c * 4 + d];
        if (nb2 < 0 || (M.open[c] & (1 << d))) continue;
        if (zone[c] < 0 || zone[c] !== zone[nb2]) continue;
        cand.push(c * 4 + d);
      }
    }
    shuffle(cand, R);
    var loops = Math.round(rc.loops * cells.length);
    for (i = 0; i < loops && i < cand.length; i++) link(M, (cand[i] / 4) | 0, cand[i] % 4);

    // 6) 열쇠·스위치·순간이동 문 놓기
    var dp0 = bfsPlain(M, path.filter(function (q) { return !isBarrier(M.t[q]); }), true).dist;
    var used = new Uint8Array(N); used[M.s] = 1; used[M.e] = 1;
    for (i = 0; i < cells.length; i++) if (isBarrier(M.t[cells[i]]) || taken[cells[i]]) used[cells[i]] = 1;
    function pick(z, far) {
      var list = [];
      for (var t = 0; t < cells.length; t++) { var cc = cells[t]; if (zone[cc] === z && !used[cc] && M.t[cc] === T.FLOOR) list.push(cc); }
      if (!list.length) return -1;
      if (!far) return list[Math.floor(R() * list.length)];
      list.sort(function (A, B) { return (dp0[B] + (deg(M, B) === 1 ? 2 : 0)) - (dp0[A] + (deg(M, A) === 1 ? 2 : 0)) || A - B; });
      var top = Math.max(1, Math.ceil(list.length * 0.35));
      return list[Math.floor(R() * top)];
    }
    function deepIn(pk) { // 방 안에서 입구로부터 가장 먼 칸
      var best = -1, bd = -1;
      for (var t = 0; t < pk.cells.length; t++) {
        var x = pk.cells[t]; if (x === pk.entry || M.t[x] !== T.FLOOR) continue;
        var dd = 0; for (var y = x; y !== pk.entry && y >= 0; y = tpar[y]) dd++;
        if (dd > bd) { bd = dd; best = x; }
      }
      return best;
    }
    var portalIdx = 0;
    for (i = 0; i < m; i++) {
      var ev = events[i], cell;
      if (ev.type === 'door') {
        if (nestPocket && nestPocket.forDoor === ev) {
          cell = deepIn(nestPocket);                              // 진짜 열쇠는 다른 문 안에
          if (cell < 0) return null;
          M.t[cell] = T.KEY; M.v[cell] = ev.color;
          var pz = zIndex[zone[nestPocket.parent]];
          if (pz === undefined || pz > i) return null;
          var kc = pick(zseq[Math.floor(R() * (pz + 1))], true);   // 그 문의 열쇠는 앞 구역 어딘가에
          if (kc < 0) return null;
          M.t[kc] = T.KEY; M.v[kc] = nestPocket.color; used[kc] = 1;
          continue;
        }
        var zi = R() < 0.7 ? i : Math.floor(R() * (i + 1));
        cell = pick(zseq[zi], true);
        if (cell < 0) cell = pick(zseq[i], false);
        if (cell < 0) return null;
        M.t[cell] = T.KEY; M.v[cell] = ev.color; used[cell] = 1;
      } else if (ev.type === 'gate') {
        cell = pick(zseq[i], true);
        if (cell < 0) return null;
        M.t[cell] = T.SWITCH; used[cell] = 1;
      } else {
        var A = pick(zseq[i], true); if (A < 0) return null; used[A] = 1;
        var B = pick(zseq[i + 1], false); if (B < 0) return null; used[B] = 1;
        M.t[A] = M.t[B] = T.PORTAL; M.v[A] = M.v[B] = portalIdx++;
        M.partner[A] = B; M.partner[B] = A;
      }
    }
    for (i = 0; i < decoyPockets.length; i++) {          // 미끼 문의 열쇠는 아무 구역에나
      var kd = pick(zseq[Math.floor(R() * zseq.length)], true);
      if (kd < 0) return null;
      M.t[kd] = T.KEY; M.v[kd] = decoyPockets[i].color; used[kd] = 1;
    }
    for (i = 0; i < portalPockets.length; i++) {         // 미끼 순간이동: 한쪽은 막다른 방 안
      var pa = deepIn(portalPockets[i]); if (pa < 0) pa = portalPockets[i].entry;
      var pb = pick(zseq[Math.floor(R() * zseq.length)], true); if (pb < 0) return null;
      used[pb] = 1;
      M.t[pa] = M.t[pb] = T.PORTAL; M.v[pa] = M.v[pb] = portalIdx++;
      M.partner[pa] = pb; M.partner[pb] = pa;
    }
    if (portalIdx > 3) return null;
    var base = solve(M);
    if (!base.ok) return null;

    // 7) 얼음 덩어리 — 하나씩 놓고, 풀 수 없거나 갇히면 되돌린다
    var placed = 0, tries;
    for (tries = 0; placed < rc.ice && tries < rc.ice * 8; tries++) {
      var seedC = cells[Math.floor(R() * cells.length)];
      if (M.t[seedC] !== T.FLOOR || seedC === M.s || seedC === M.e) continue;
      var want = 3 + Math.floor(R() * 4), patch = [seedC], qi = 0;
      while (patch.length < want && qi < patch.length) {
        var pcell = patch[qi++];
        var ds = shuffle([0, 1, 2, 3], R);
        for (var a2 = 0; a2 < 4 && patch.length < want; a2++) {
          if (!(M.open[pcell] & (1 << ds[a2]))) continue;
          var nn = M.nbr[pcell * 4 + ds[a2]];
          if (M.t[nn] === T.FLOOR && nn !== M.s && nn !== M.e && patch.indexOf(nn) < 0) patch.push(nn);
        }
      }
      if (patch.length < 3) continue;
      for (i = 0; i < patch.length; i++) M.t[patch[i]] = T.ICE;
      if (solve(M).ok) placed++;
      else for (i = 0; i < patch.length; i++) M.t[patch[i]] = T.FLOOR;
    }
    if (placed < rc.ice) return null;

    // 8) 일방통행 화살표
    placed = 0;
    for (tries = 0; placed < rc.oneway && tries < rc.oneway * 12; tries++) {
      c = cells[Math.floor(R() * cells.length)];
      d = Math.floor(R() * 4);
      if (!(M.open[c] & (1 << d)) || isBarrier(M.t[c])) continue;
      var to = M.nbr[c * 4 + d];
      if (isBarrier(M.t[to]) || M.block[c] || M.block[to]) continue;
      M.block[to] |= 1 << OPP[d];
      if (solve(M).ok) placed++;
      else M.block[to] &= ~(1 << OPP[d]);
    }
    if (placed < rc.oneway) return null;

    // 9) 추가 스위치 — 주로 지나가야 하는 길 위에 (밟는 횟수를 계산해야 한다)
    placed = 0;
    for (tries = 0; placed < rc.xsw && tries < rc.xsw * 15; tries++) {
      var rt = solve(M, true).cells, sc;
      if (R() < 0.7) sc = rt[2 + Math.floor(R() * Math.max(1, rt.length - 4))];
      else sc = cells[Math.floor(R() * cells.length)];
      if (sc === M.s || sc === M.e || M.t[sc] !== T.FLOOR) continue;
      M.t[sc] = T.SWITCH;
      var chk = solve(M);
      if (chk.ok) placed++; else M.t[sc] = T.FLOOR;
    }
    if (placed < rc.xsw) return null;

    // 10) 가짜 벽 — 길 위(지나가야 함) + 길 밖(미끼). 겉모습은 똑같다.
    if (rc.fake || rc.fakeDecoy) {
      var sp = solve(M, true), onRoute = new Uint8Array(N), edges = [];
      for (i = 0; i < sp.cells.length; i++) onRoute[sp.cells[i]] = 1;
      for (i = 0; i + 1 < sp.cells.length; i++) {
        var u = sp.cells[i], w = sp.cells[i + 1], dd2 = dirTo(M, u, w);
        if (dd2 < 0 || M.t[u] !== T.FLOOR || M.t[w] !== T.FLOOR || M.block[u] || M.block[w]) continue;
        if (u === M.s || w === M.e) continue;
        edges.push([u, dd2]);
      }
      shuffle(edges, R);
      var fk = 0;
      for (i = 0; i < edges.length && fk < rc.fake; i++) {
        var eu = edges[i][0], ed = edges[i][1], ew = M.nbr[eu * 4 + ed];
        if (M.fake[eu] || M.fake[ew]) continue;
        M.fake[eu] |= 1 << ed; M.fake[ew] |= 1 << OPP[ed]; fk++;
      }
      if (fk < rc.fake) return null;
      var off = [];
      for (i = 0; i < cells.length; i++) {
        c = cells[i];
        for (d = 1; d <= 2; d++) {
          if (!(M.open[c] & (1 << d))) continue;
          var o2 = M.nbr[c * 4 + d];
          if (onRoute[c] && onRoute[o2]) continue;
          if (M.t[c] !== T.FLOOR || M.t[o2] !== T.FLOOR || M.fake[c] || M.fake[o2] || M.block[c] || M.block[o2]) continue;
          off.push([c, d]);
        }
      }
      shuffle(off, R);
      var fd2 = 0;
      for (i = 0; i < off.length && fd2 < rc.fakeDecoy; i++) {
        var fu = off[i][0], fdir = off[i][1], fw = M.nbr[fu * 4 + fdir];
        if (M.fake[fu] || M.fake[fw]) continue;
        M.fake[fu] |= 1 << fdir; M.fake[fw] |= 1 << OPP[fdir]; fd2++;
      }
      if (fd2 < rc.fakeDecoy) return null;
    }

    var fin = solve(M, true);
    if (!fin.ok) return null;
    M.shape = shape; M.par = fin.par; M.rc = rc; M.zones = zn;
    M.score = difficulty(M, fin.cells);
    return M;
  }

  var CANDIDATES = 6;
  function generate(f, seed) {
    var rc = recipe(f), pool = [], fallback = null, fbD = Infinity;
    for (var k = 0; k < 90 && pool.length < CANDIDATES; k++) {
      var M = tryGen(rc, hash2(seed, k));
      if (!M) continue;
      if (!rc.target) { pool.push(M); continue; }
      var dd = Math.abs(M.par - rc.target) / rc.target;
      if (dd <= 0.12) pool.push(M);
      else if (dd < fbD) { fallback = M; fbD = dd; }
    }
    var best = null;
    for (var i = 0; i < pool.length; i++) if (!best || pool[i].score > best.score) best = pool[i];
    if (!best) best = fallback;
    if (!best) throw new Error('미로 생성 실패: ' + f + '층 #' + seed);
    best.seed = seed >>> 0; best.f = f;
    best.steps = Math.ceil(best.par * stepFactor(f));
    return best;
  }

  /* 기록 검증용 다시 움직이기: 입력 방향 목록 → 도착 여부와 도착한 입력 번호 */
  function replay(M, dirs) {
    var p = M.s, k = 0, s = 0;
    for (var i = 0; i < dirs.length; i++) {
      var r = step(M, p, k, s, dirs[i]); p = r.p; k = r.k; s = r.s;
      if (p === M.e) return { cleared: true, at: i };
    }
    return { cleared: false };
  }

  var api = {
    T: T, DX: DX, DY: DY, OPP: OPP, BANDS: BANDS, MECH: MECH, SHAPE_KO: SHAPE_KO,
    recipe: recipe, bandOf: bandOf, limitMs: limitMs, stepFactor: stepFactor, planSec: planSec, generate: generate, tryGen: tryGen,
    step: step, solve: solve, replay: replay, hash2: hash2, mulberry: mulberry,
    parTarget: parTarget,
    setSide: function (f, v) { SIDE[f] = v; },
    setPar: function (p) { PAR = p; },
    useTarget: function (on) { useTarget = on; }
  };
  root.MZ = api;
})(__cg5);

export const CHEONGONG_ENGINE_VERSION = 'cheongong_05_engine_v1';
const MZ: any = __cg5.MZ;
export default MZ;
