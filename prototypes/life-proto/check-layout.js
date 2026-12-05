// 版面檢查腳本（無相依套件）：node check-layout.js
// 檢查每個版本 data/layout-*.json：點擊框不重疊、門口可達、行走路徑不穿屋、武將站位不落在他店屋內。
// 建築圖互相遮擋只列出數量供目視，不列為失敗。
// 第 9 項：店名牌（.slbl，錨點＝版面檔 lbl，缺則貼屋頂）彼此不得重疊、不出地圖。
// 以最小顯示比例 LBL_REF_SCALE（px／地圖單位）換算尺寸，為最壞情況（比例越小，牌子在地圖上越大；0.5 約對應 667x375 手機橫式）。
// 用法：node check-layout.js            只檢查
//       node check-layout.js --fix-labels  依規則算出 lbl 並寫回 data/layout-*.json，再檢查
'use strict';
var fs = require('fs'), path = require('path');
var dir = path.join(__dirname, 'data');
var shopsAll = JSON.parse(fs.readFileSync(path.join(dir, 'shops.json'), 'utf8')).shops;
var chars = JSON.parse(fs.readFileSync(path.join(dir, 'characters.json'), 'utf8')).characters;
var files = fs.readdirSync(dir).filter(function (f) { return /^layout-.*\.json$/.test(f); }).sort();
var failTotal = 0;
var FIX_LABELS = process.argv.indexOf('--fix-labels') >= 0;
var LBL_REF_SCALE = 0.5, LBL_FONT_PX = 12, LBL_H_PX = 18, LBL_PAD_PX = 12, LBL_GAP = 3, LBL_MAX_SHIFT = 100;

// 店名牌矩形（地圖單位）；錨點為牌子頂端中心
function labelRect(a, name) {
  var n = Array.from(name).length;
  var w = (LBL_FONT_PX * n + LBL_PAD_PX) / LBL_REF_SCALE, h = LBL_H_PX / LBL_REF_SCALE;
  return [a[0] - w / 2, a[1], a[0] + w / 2, a[1] + h];
}
function rectsHit(A, B, gap) {
  return A[0] < B[2] + gap && B[0] < A[2] + gap && A[1] < B[3] + gap && B[1] < A[3] + gap;
}
// 行走網路工具（與 app.js 同規則：兩點直線不得穿過任何店的點擊框；門口走到「可視最近行走點」）
function d2(a, b) { return (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]); }
function visibleNearestIdx(pt, walk, boxes) {
  var order = walk.map(function (p, i) { return i; });
  order.sort(function (i, j) { return d2(walk[i], pt) - d2(walk[j], pt); });
  for (var k = 0; k < order.length; k++) {
    var q = walk[order[k]];
    if (!boxes.some(function (b) { return segHits(pt, q, b, 0); })) return order[k];
  }
  return -1;
}
// 行走點連通分量（點對點直線不穿店，距離 ≤ 320，與 app.js buildWalkGraph 同規則）
function walkComponents(walk, boxes) {
  var n = walk.length, comp = walk.map(function () { return -1; }), id = 0;
  for (var s0 = 0; s0 < n; s0++) {
    if (comp[s0] >= 0) continue;
    var stack = [s0]; comp[s0] = id;
    while (stack.length) {
      var u = stack.pop();
      for (var v = 0; v < n; v++) {
        if (comp[v] >= 0 || Math.hypot(walk[v][0] - walk[u][0], walk[v][1] - walk[u][1]) > 320) continue;
        if (boxes.some(function (b) { return segHits(walk[u], walk[v], b, 0); })) continue;
        comp[v] = id; stack.push(v);
      }
    }
    id++;
  }
  return comp;
}
// 網格 A*（步長 12、離店身 6 以上）：從門口找到主網路上一點，回傳平滑後的新行走點（不含門口）
function astarToNetwork(start, mainPts, boxes, W, H) {
  var STEP = 12, MARGIN = 6, cols = Math.floor(W / STEP) + 1, rows = Math.floor(H / STEP) + 1, N = cols * rows;
  function pt(k) { return [(k % cols) * STEP, Math.floor(k / cols) * STEP]; }
  function free(p) { return p[0] >= 8 && p[1] >= 8 && p[0] <= W - 8 && p[1] <= H - 8 && !boxes.some(function (b) { return inside(p, b, MARGIN); }); }
  function los(a, c) { return !boxes.some(function (b) { return segHits(a, c, b, 0); }); }
  function isGoal(p) { return mainPts.some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) <= STEP * 1.5 && los(p, q); }); }
  var dist = [], prev = [], done = [], freeOK = [];
  for (var k = 0; k < N; k++) { dist.push(Infinity); prev.push(-1); done.push(false); freeOK.push(free(pt(k))); }
  for (k = 0; k < N; k++) {
    var p0 = pt(k);
    if (freeOK[k] && Math.hypot(p0[0] - start[0], p0[1] - start[1]) <= 60 && los(start, p0)) dist[k] = Math.hypot(p0[0] - start[0], p0[1] - start[1]);
  }
  var goal = -1;
  for (;;) {
    var u = -1;
    for (k = 0; k < N; k++) if (!done[k] && dist[k] < Infinity && (u < 0 || dist[k] < dist[u])) u = k;
    if (u < 0) break;
    done[u] = true;
    if (isGoal(pt(u))) { goal = u; break; }
    var pu = pt(u), cx = u % cols, cy = Math.floor(u / cols);
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      var nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      var v = ny * cols + nx;
      if (done[v] || !freeOK[v] || !los(pu, pt(v))) continue;
      var nd = dist[u] + Math.hypot(dx, dy) * STEP;
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
    }
  }
  if (goal < 0) return null;
  var cells = [];
  for (k = goal; k >= 0; k = prev[k]) cells.unshift(pt(k));
  var seq = [start].concat(cells), out = [seq[0]], i = 0;
  while (i < seq.length - 1) {
    var j = seq.length - 1;
    while (j > i + 1 && boxes.some(function (b) { return segHits(seq[i], seq[j], b, 0); })) j--;
    out.push(seq[j]); i = j;
  }
  return out.slice(1);
}

// 依預設錨點由上而下貪婪排開：先試原位，再依位移成本試上移／左右移，找第一個不撞、不出界的位置
function placeLabels(items, W, H) {
  var cands = [];
  for (var dy = -90; dy <= 60; dy += 6) for (var dx = -LBL_MAX_SHIFT; dx <= LBL_MAX_SHIFT; dx += 6) {
    cands.push([dx, dy, Math.abs(dx) + Math.abs(dy) * 1.5 + (dy > 0 ? 25 : 0)]);
  }
  cands.sort(function (p, q) { return p[2] - q[2] || p[1] - q[1] || p[0] - q[0]; });
  var placed = [], out = {}, bad = [];
  items.slice().sort(function (p, q) { return p.def[1] - q.def[1] || p.def[0] - q.def[0]; }).forEach(function (it) {
    var got = null;
    for (var k = 0; k < cands.length && !got; k++) {
      var c = cands[k], a = [it.def[0] + c[0], it.def[1] + c[1]], r = labelRect(a, it.name);
      if (r[0] < 0 || r[2] > W || r[1] < 0 || r[3] > H) continue;
      if (placed.some(function (q) { return rectsHit(q, r, LBL_GAP); })) continue;
      got = { a: a, r: r };
    }
    if (got) { placed.push(got.r); out[it.id] = [Math.round(got.a[0]), Math.round(got.a[1])]; }
    else bad.push(it.id);
  });
  return { anchors: out, unplaced: bad };
}


function inside(p, b, pad) {
  pad = pad || 0;
  return p[0] > b[0] - pad && p[0] < b[2] + pad && p[1] > b[1] - pad && p[1] < b[3] + pad;
}
// 線段與矩形（已縮小 pad）是否相交（Liang-Barsky）
function segHits(a, c, b, pad) {
  var x0 = b[0] + pad, y0 = b[1] + pad, x1 = b[2] - pad, y1 = b[3] - pad;
  var dx = c[0] - a[0], dy = c[1] - a[1], t0 = 0, t1 = 1;
  var p = [-dx, dx, -dy, dy], q = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]];
  for (var i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; }
    else {
      var r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return t0 <= t1;
}
function nearest(walk, p) {
  var best = walk[0], bd = Infinity;
  walk.forEach(function (w) { var d = (w[0] - p[0]) * (w[0] - p[0]) + (w[1] - p[1]) * (w[1] - p[1]); if (d < bd) { bd = d; best = w; } });
  return best;
}

files.forEach(function (fname) {
  var L = JSON.parse(fs.readFileSync(path.join(dir, fname), 'utf8'));
  var W = L.mapSize[0], H = L.mapSize[1];
  var fails = [], notes = [];
  var names = {};
  shopsAll.forEach(function (s) { names[s.id] = s; });
  var shops = L.shops.map(function (s) {
    var b = s.box;
    var doorPt = [(b[0] + b[2]) / 2, b[3] + 12];   // 與 app.js 的門口算法一致
    return { id: s.id, box: b, door: doorPt, art: s.art };
  });
  // 0. --fix-walks：門口接不到主行走網路時，用網格 A* 補行走點寫回檔案（只補缺口，不動既有點）
  if (process.argv.indexOf('--fix-walks') >= 0) {
    var boxesFix = shops.map(function (x) { return x.box; }), guard = 0, addedWalk = [];
    for (;;) {
      var compF = walkComponents(L.walkPoints, boxesFix), mainId = compF[0];
      var badDoor = shops.filter(function (x) { var k = visibleNearestIdx(x.door, L.walkPoints, boxesFix); return k < 0 || compF[k] !== mainId; });
      if (!badDoor.length || guard++ > 30) break;
      var mainPts = L.walkPoints.filter(function (p, i) { return compF[i] === mainId; });
      var seg = astarToNetwork(badDoor[0].door, mainPts, boxesFix, W, H);
      if (!seg) { fails.push('門口 ' + badDoor[0].id + ' 找不到可走的補點路徑'); break; }
      seg.forEach(function (p) { L.walkPoints.push([Math.round(p[0]), Math.round(p[1])]); });
      addedWalk.push(badDoor[0].id + '+' + seg.length);
    }
    if (addedWalk.length) {
      fs.writeFileSync(path.join(dir, fname), JSON.stringify(L, null, 2) + '\n', 'utf8');
      console.log('   --fix-walks 補行走點（門口+點數）: ' + addedWalk.join(', ') + '，已寫入 ' + fname);
    }
  }
  // 1. 點擊框彼此不重疊、在地圖內
  shops.forEach(function (s, i) {
    var b = s.box;
    if (b[0] < 0 || b[1] < 0 || b[2] > W || b[3] > H) fails.push('點擊框超出地圖: ' + s.id);
    if (!names[s.id]) fails.push('shops.json 缺少店名: ' + s.id);
    for (var j = i + 1; j < shops.length; j++) {
      var o = shops[j].box;
      if (b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3]) fails.push('點擊框重疊: ' + s.id + ' × ' + shops[j].id);
    }
  });
  // 2. 門口在地圖內、不在他店點擊框內
  shops.forEach(function (s) {
    if (s.door[0] < 0 || s.door[0] > W || s.door[1] < 0 || s.door[1] > H) fails.push('門口超出地圖: ' + s.id);
    shops.forEach(function (o) {
      if (o.id !== s.id && inside(s.door, o.box, 2)) fails.push('門口被 ' + o.id + ' 擋住: ' + s.id);
    });
  });
  // 3. 行走點不在任何點擊框內
  L.walkPoints.forEach(function (p) {
    shops.forEach(function (o) { if (inside(p, o.box, 6)) fails.push('行走點落在 ' + o.id + ' 內: ' + p); });
  });
  // 4. 行走網路連通（與 app.js 同規則：直線不穿任何店，含自家）；每個門口的「可視最近行走點」須在主網路內
  var boxesAll = shops.map(function (x) { return x.box; });
  var P = L.walkPoints, n = P.length;
  var compC = walkComponents(P, boxesAll), mainC = compC[0];
  var nComp = compC.filter(function (c, i, a) { return a.indexOf(c) === i; }).length;
  if (nComp > 1) fails.push('行走網路不連通: 共 ' + nComp + ' 塊');
  shops.forEach(function (target) {
    var k = visibleNearestIdx(target.door, P, boxesAll);
    if (k < 0) fails.push('門口 ' + target.id + ' 到所有行走點的直線都穿過店（含自家）');
    else if (compC[k] !== mainC) fails.push('門口 ' + target.id + ' 的可視行走點不在主網路內');
  });
  // 5. 武將站位（同店依 app.js slotOffset 排列）不落在任何店點擊框內（含自家）；站位到可視行走點的直線也不穿店
  var homes = {};
  chars.forEach(function (c) { (homes[c.home] = homes[c.home] || []).push(c); });
  Object.keys(homes).forEach(function (hid) {
    var list = homes[hid], nH = list.length, door = shops.filter(function (s) { return s.id === hid; })[0];
    if (!door) { fails.push('武將住家不在版面中: ' + hid); return; }
    var half = (nH - 1) / 2 * 100 + 40;
    var center = Math.min(W - half, Math.max(half, door.door[0]));
    for (var k2 = 0; k2 < nH; k2++) {
      var sx = door.door[0] + (center - door.door[0]) + (k2 - (nH - 1) / 2) * 100;
      var sy = door.door[1] + (k2 % 2) * 14;
      if (sx < 0 || sx > W) fails.push('武將站位超出地圖: ' + hid);
      shops.forEach(function (o) { if (inside([sx, sy], o.box, 4)) fails.push('武將站在 ' + o.id + ' 內: ' + hid); });
      var kv = visibleNearestIdx([sx, sy], P, boxesAll);
      if (kv < 0 || compC[kv] !== mainC) fails.push('武將站位 ' + hid + '#' + k2 + ' 走不到行走網路（直線穿店）');
    }
  });
  // 6. 只列出：建築圖（art）彼此矩形遮蓋的數量
  var artRects = shops.filter(function (s) { return s.art; }).map(function (s) {
    return { id: s.id, r: [s.art.cx - s.art.w / 2, s.art.base - s.art.h, s.art.cx + s.art.w / 2, s.art.base] };
  });
  var overlap = [];
  artRects.forEach(function (a, i) {
    artRects.slice(i + 1).forEach(function (c) {
      var A = a.r, B = c.r;
      var ox = Math.min(A[2], B[2]) - Math.max(A[0], B[0]), oy = Math.min(A[3], B[3]) - Math.max(A[1], B[1]);
      if (ox > 0 && oy > 0) overlap.push(a.id + '×' + c.id + '(' + Math.round(ox * oy / (A[2] - A[0]) / (A[3] - A[1]) * 100) + '%)');
    });
  });
  // 7. 建築圖不出地圖上緣；只報告不失敗
  artRects.forEach(function (a) { if (a.r[1] < 0 || a.r[3] > H) fails.push('建築圖超出地圖: ' + a.id); });
  // 8. 點擊框的上下分布（粗略判斷是否成兩排）
  var ys = shops.map(function (s) { return (s.box[1] + s.box[3]) / 2; }).sort(function (x, y) { return x - y; });
  var gaps = []; for (var g = 1; g < ys.length; g++) gaps.push(Math.round(ys[g] - ys[g - 1]));

  // 9. 店名牌互不重疊、不出地圖（最壞比例 LBL_REF_SCALE）；--fix-labels 時先算出 lbl 寫回檔案
  var lblItems = L.shops.map(function (x) {
    var b = x.box, a = x.art, def = a ? [a.cx, a.base - a.h + 2] : [(b[0] + b[2]) / 2, b[1] + 3];
    return { id: x.id, name: names[x.id] ? names[x.id].name : x.id, def: def };
  });
  if (FIX_LABELS) {
    var pl = placeLabels(lblItems, W, H);
    if (pl.unplaced.length) fails.push('店名牌無法排開（位移上限 ' + LBL_MAX_SHIFT + '）: ' + pl.unplaced.join(', '));
    L.shops.forEach(function (x) { if (pl.anchors[x.id]) x.lbl = pl.anchors[x.id]; });
    fs.writeFileSync(path.join(dir, fname), JSON.stringify(L, null, 2) + '\n', 'utf8');
    console.log('   --fix-labels 已寫入 ' + fname);
  }
  var lblRects = [], lblMissing = [], lblShift = 0;
  L.shops.forEach(function (x) {
    var it = lblItems.filter(function (q) { return q.id === x.id; })[0];
    if (!x.lbl) { lblMissing.push(x.id); return; }
    var r = labelRect(x.lbl, it.name);
    if (r[0] < 0 || r[2] > W || r[1] < 0 || r[3] > H) fails.push('店名牌出地圖: ' + x.id);
    lblShift = Math.max(lblShift, Math.hypot(x.lbl[0] - it.def[0], x.lbl[1] - it.def[1]));
    lblRects.push({ id: x.id, r: r });
  });
  if (lblMissing.length) fails.push('缺 lbl（請跑 node check-layout.js --fix-labels）: ' + lblMissing.join(', '));
  lblRects.forEach(function (a, i) {
    lblRects.slice(i + 1).forEach(function (c) {
      if (rectsHit(a.r, c.r, 0)) fails.push('店名牌重疊: ' + a.id + ' × ' + c.id);
    });
  });

  console.log('== ' + fname + ' (' + L.name + ') 店數 ' + shops.length + ' 行走點 ' + L.walkPoints.length);
  console.log('   建築圖互相遮蓋（矩形）: ' + (overlap.length ? overlap.join(', ') : '無'));
  console.log('   點擊框中心 y 排序間距: ' + gaps.join(' '));
  console.log('   店名牌最大位移（地圖單位）: ' + Math.round(lblShift));
  if (fails.length) { console.log('   FAIL ' + fails.length + ' 項:'); fails.forEach(function (f) { console.log('     - ' + f); }); }
  else console.log('   PASS 點擊框不重疊、門口可達、行走不穿屋（含自家店）、站位不入他屋、店名牌互不重疊');
  failTotal += fails.length;
});
process.exitCode = failTotal ? 1 : 0;
