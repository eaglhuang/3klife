// 版面檢查腳本（無相依套件）：node check-layout.js
// 檢查每個版本 data/layout-*.json：點擊框不重疊、門口可達、行走路徑不穿屋、武將站位不落在他店屋內。
// 建築圖互相遮擋只列出數量供目視，不列為失敗。
'use strict';
var fs = require('fs'), path = require('path');
var dir = path.join(__dirname, 'data');
var shopsAll = JSON.parse(fs.readFileSync(path.join(dir, 'shops.json'), 'utf8')).shops;
var chars = JSON.parse(fs.readFileSync(path.join(dir, 'characters.json'), 'utf8')).characters;
var files = fs.readdirSync(dir).filter(function (f) { return /^layout-.*\.json$/.test(f); }).sort();
var failTotal = 0;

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
  // 4. 行走網路連通：行走點兩兩以不穿店的直線相連（與 app.js 的 buildWalkGraph 同規則），整體須為一個連通塊；
  //    每個門口的最近行走點須在該連通塊內，且該點到門口的直線不穿他店
  var P = L.walkPoints, n = P.length, adj = P.map(function () { return []; });
  for (var i2 = 0; i2 < n; i2++) for (var j2 = i2 + 1; j2 < n; j2++) {
    if (Math.hypot(P[j2][0] - P[i2][0], P[j2][1] - P[i2][1]) > 320) continue;
    var blocked = shops.some(function (o) { return segHits(P[i2], P[j2], o.box, 3); });
    if (!blocked) { adj[i2].push(j2); adj[j2].push(i2); }
  }
  var seen = {}, comp = [0], stack = [0]; seen[0] = true;
  while (stack.length) { var u = stack.pop(); adj[u].forEach(function (v) { if (!seen[v]) { seen[v] = true; comp.push(v); stack.push(v); } }); }
  if (n && comp.length !== n) fails.push('行走網路不連通: 連通 ' + comp.length + ' / ' + n + ' 點');
  shops.forEach(function (target) {
    var b = nearest(L.walkPoints, target.door), bi = P.indexOf(b);
    if (bi < 0 || seen[bi] !== true) fails.push('門口 ' + target.id + ' 的最近行走點不在主網路內');
    if (shops.some(function (o) { return o.id !== target.id && segHits(b, target.door, o.box, 2); }))
      fails.push('門口 ' + target.id + ' 到行走點的直線穿過他店');
  });
  // 5. 武將站位（同店依 app.js slotOffset 排列）不落在他店點擊框內
  var homes = {};
  chars.forEach(function (c) { (homes[c.home] = homes[c.home] || []).push(c); });
  Object.keys(homes).forEach(function (hid) {
    var list = homes[hid], n = list.length, door = shops.filter(function (s) { return s.id === hid; })[0];
    if (!door) { fails.push('武將住家不在版面中: ' + hid); return; }
    var half = (n - 1) / 2 * 100 + 40;
    var center = Math.min(W - half, Math.max(half, door.door[0]));
    for (var k = 0; k < n; k++) {
      var sx = door.door[0] + (center - door.door[0]) + (k - (n - 1) / 2) * 100;
      var sy = door.door[1] + (k % 2) * 14;
      if (sx < 0 || sx > W) fails.push('武將站位超出地圖: ' + hid);
      shops.forEach(function (o) { if (o.id !== hid && inside([sx, sy], o.box, 4)) fails.push('武將站在 ' + o.id + ' 內: ' + hid); });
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

  console.log('== ' + fname + ' (' + L.name + ') 店數 ' + shops.length + ' 行走點 ' + L.walkPoints.length);
  console.log('   建築圖互相遮蓋（矩形）: ' + (overlap.length ? overlap.join(', ') : '無'));
  console.log('   點擊框中心 y 排序間距: ' + gaps.join(' '));
  if (fails.length) { console.log('   FAIL ' + fails.length + ' 項:'); fails.forEach(function (f) { console.log('     - ' + f); }); }
  else console.log('   PASS 點擊框不重疊、門口可達、行走不穿屋、站位不入他屋');
  failTotal += fails.length;
});
process.exitCode = failTotal ? 1 : 0;
