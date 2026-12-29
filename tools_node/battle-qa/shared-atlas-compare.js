#!/usr/bin/env node
'use strict';
// 小兵共用圖集 改前／改後 比較量測
// 用法：node shared-atlas-compare.js <改前建置目錄> <改後建置目錄> <輸出目錄>
// 環境變數：CHROME_PATH（Chromium 執行檔，預設 /opt/pw-browsers/chromium）
//           PLAYWRIGHT_MODULE（可選，playwright 套件目錄；未設則 require('playwright')）
//           QA_QUERY（可選，整段替換網址查詢字串；預設見 DEFAULT_QA_QUERY）
//           QA_BASE_URL（可選，直接指定遊戲網址、不起本機伺服器；失敗路徑自測用）
// 量測時點為固定秒數（不靠遊戲端階段名）。遊戲端讀數來源：
//   window.__qaBattleUnits() -> 陣列，每筆含 id（武將單位 id 為 player-general-* / enemy-general-*）
//   cc.director.getScene() 下須能找到 BattleScene 元件
// 時點（battle-method 固定命名）：open、ult_start、ult_after、result、again
// 輸出：result.json、compare-table.md、<建置>-<視窗>-<時點>.png
// 本檔也被 selftest/run-selftest.js 匯入，用同一套掛鉤與統計。
const fs = require('fs');
const path = require('path');
const http = require('http');

const SEED = 20261228;
const STAGES = ['open', 'ult_start', 'ult_after', 'result', 'again'];
const EXPECT_SOLDIERS = 40;
const VIEWPORTS = [
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
];
const SAMPLE_FRAMES = 60;
const BOOT_TIMEOUT = 240000;
const SAMPLE_TIMEOUT = 120000;
const TOP_N = 10;
const CHROME_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'];
// 固定秒數，來源見各行註解（battle-method.md 第 21～24 行；battle-standalone.js 行號）。
const BOOT_WAIT_SEC = 90;        // 載入後等待 → open（md:21；standalone:117）
const ULT_START_SEC = 2.5;       // 點戰法後等待 → ult_start（md:22；standalone:135）
const ULT_AFTER_SEC = 12;        // ult_start 後再等待 → ult_after（md:22；standalone:135）
const PROXY_CONFIRM_SEC = 1;     // 點代打後等待 → 點確認（md:23；standalone:136）
const RESULT_WAIT_SEC = 120;     // 點確認後等待 → result（md:23；standalone:137）
const AGAIN_WAIT_SEC = 60;       // 點再來一場後等待 → again（md:24；standalone:138）
// r48：open 前若小兵為 0，每 2 秒再讀，最多等這麼久（不判死，只記錄實際值）。
const OPEN_POLL_MAX_SEC = 60;
// r48：未知貼圖佔「現存貼圖」比例的上限；未超過只記錄、仍輸出數字，超過才標不可信。
const UNK_LIMIT = 0.05;
// 點擊目標（視窗座標，page.mouse.click）。來源：battle-method.md:22～24 與 battle-standalone.js:135～138。
// 座標只對 390×844 直向版面（md:25 註明）；橫向 844×390 文件未給，故為 null → 該視窗點擊時點判失敗並寫原因。
const CLICK = {
  portrait: {
    ult: { x: 125, y: 806 },     // 戰法鈕（md:22；standalone:135）
    // 代打：來源為截圖判定（r47 截圖判定 (296,27) 為代打；原 (242,27) 截圖判定為「加速」）。非文件座標。
    proxy: { x: 296, y: 27 },
    // 確認：來源為截圖判定（r47 截圖：點代打後未出現確認框，代打點下即開打），設 null 不點。
    confirm: null,
    again: { x: 104, y: 787 },   // 再來一場（md:24；standalone:138）
  },
  landscape: { ult: null, proxy: null, confirm: null, again: null }, // 文件未給橫向座標
};
// battle-method.md:11 的頁面參數（qaPlayer、qaUltimate 同 battle-standalone.js:115）。
const QA_PARAMS = { qaBattle: '1', qaPlayer: 'zhang-fei', qaUltimate: 'ult-zhang-fei-1' };
const DEFAULT_QA_QUERY = '?' + new URLSearchParams(QA_PARAMS).toString();
// 小兵口徑：__qaBattleUnits() 回傳只有 id／faction／lane／depth／currentHp／alive（BattleScene.ts:972～983，無 type、generalId），
// 故武將改用 id 正規式過濾：id 不符此式者（武將單位）不計；兩方合計。
const GENERAL_ID_RE = /^(player|enemy)-general-/;

// ── 頁面內注入：固定亂數（mulberry32）+ WebGL 掛鉤 ──
// 掛鉤記：每幀 draw 次數、貼圖位元組（含峰值）、斷批來源（新進的貼圖或程式）。
// 結果經 window.__qaTex.take() 取出；take 會清空取樣與斷批計數，貼圖總量不清。
function installHarness(seed) {
  let s = seed >>> 0;
  Math.random = function () {
    s = (s + 0x6D2B79F5) >>> 0; let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  if (window.__qaTex) return;
  const TEX_2D = 0x0DE1, CUBE = 0x8513;
  const PIX_COMP = { 0x1908: 4, 0x1907: 3, 0x190A: 2, 0x1909: 1, 0x1906: 1, 0x1903: 1, 0x8227: 2 };
  const PIX_TYPE = { 0x1401: 1, 0x1406: 4, 0x140B: 2, 0x8D61: 2 };
  const pixelBytes = (fmt, type) => {
    if (type === 0x8033 || type === 0x8034 || type === 0x8363) return 2; // 打包格式
    const c = PIX_COMP[fmt], t = PIX_TYPE[type];
    return c && t ? c * t : 0;
  };
  const SIZED = { 0x8058: 4, 0x8C43: 4, 0x8051: 3, 0x8C41: 3, 0x8056: 2, 0x8057: 2, 0x8D62: 2, 0x822B: 2, 0x8229: 1, 0x803C: 1, 0x8040: 1, 0x881A: 8, 0x881B: 6, 0x8814: 16, 0x8815: 12 };
  const BLOCK = {}; // 壓縮格式：[區塊寬, 區塊高, 每區塊位元組]
  [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6], [8, 8], [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12]]
    .forEach(([w, h], i) => { BLOCK[0x93B0 + i] = [w, h, 16]; BLOCK[0x93D0 + i] = [w, h, 16]; });
  [0x8D64, 0x9274, 0x9275, 0x9276, 0x9277, 0x83F0, 0x83F1, 0x8C4C, 0x8C4D].forEach((f) => { BLOCK[f] = [4, 4, 8]; });
  [0x9278, 0x9279, 0x83F2, 0x83F3, 0x8C4E, 0x8C4F].forEach((f) => { BLOCK[f] = [4, 4, 16]; });
  const levelBytes = (f, w, h) => {
    const b = BLOCK[f];
    if (b) return Math.ceil(w / b[0]) * Math.ceil(h / b[1]) * b[2];
    if (SIZED[f]) return w * h * SIZED[f];
    return null; // 未知格式：回 null，外層算失敗，不補 0
  };
  const kindOf = (t) => (t >= 0x8515 && t <= 0x851A ? CUBE : t);
  const st = { seq: 0, live: new Map(), total: 0, peak: 0, unkEv: 0, unkList: [], unkKinds: new Map(), hookErr: null, frameDraws: 0, samples: [], breaks: new Map(), breakN: 0, last: null };
  const hx = (v) => (v == null ? null : '0x' + Number(v).toString(16));
  const gls = new WeakMap();
  const gstate = (gl) => { let g = gls.get(gl); if (!g) gls.set(gl, g = { unit: 0, binds: new Map(), prog: null }); return g; };
  const curTex = (gl, target) => { const g = gstate(gl); const b = g.binds.get(g.unit); return b ? (b[kindOf(target)] || null) : null; };
  const progIds = new WeakMap(); let progSeq = 0;
  const pid = (p) => { if (!p) return 0; let v = progIds.get(p); if (!v) progIds.set(p, v = ++progSeq); return v; };
  const rec = (tex) => { let r = st.live.get(tex); if (!r) st.live.set(tex, r = { id: ++st.seq, parts: new Map(), bytes: 0, w: 0, h: 0, src: '', unk: null, unkN: 0 }); return r; };
  const idOf = (tex) => rec(tex).id;
  const labelOf = (tex) => { const r = st.live.get(tex); return r ? (r.src || 'unlabeled#' + r.id) : 'deleted'; };
  // r48：未知格式不再整格判死。記錄格式／尺寸／來源（事件清單前 30 筆＋依種類計數），貼圖標為未知，數字照常輸出。
  const unk = (tex, info) => {
    st.unkEv++;
    info.desc = `${info.call} target=${info.target} ifmt=${info.ifmt} fmt=${info.fmt} type=${info.type} ${info.w}x${info.h} el=${info.kind || '-'}`;
    info.stk = (new Error().stack || '').split('\n').slice(2, 6).map((s) => s.trim()).join(' | ').slice(0, 300);
    if (st.unkList.length < 30) st.unkList.push(info);
    const key = info.desc + ' src=' + info.src, k = st.unkKinds.get(key) || { desc: info.desc, src: info.src, n: 0 };
    k.n++; st.unkKinds.set(key, k);
    const r = rec(tex); r.unk = info.desc; r.unkN++;
    if (!r.src) r.src = String(info.src || info.call);
  };
  const setPart = (tex, part, bytes, w, h, src) => {
    const r = rec(tex), old = r.parts.get(part) || 0;
    r.unk = null; // 最後一次上傳為已知格式，清掉未知標記
    r.parts.set(part, bytes); r.bytes += bytes - old; st.total += bytes - old;
    if (w && !r.w) { r.w = w; r.h = h; }
    if (src && !r.src) r.src = src;
    if (st.total > st.peak) st.peak = st.total;
  };
  const srcOf = (el) => (el && (el.currentSrc || el.src)) || (el && el.constructor && el.constructor.name) || 'element';
  const wrap = (proto, name, after) => {
    const orig = proto[name];
    if (typeof orig !== 'function' || orig.__qa) return;
    const f = function () {
      const out = orig.apply(this, arguments);
      try { after(this, arguments); } catch (e) { st.hookErr = st.hookErr || String(e); }
      return out;
    };
    f.__qa = true; proto[name] = f;
  };
  const onDraw = (gl) => {
    st.frameDraws++;
    const g = gstate(gl), cur = [];
    [...g.binds.keys()].sort((x, y) => x - y).forEach((u) => {
      const b = g.binds.get(u);
      for (const k of [TEX_2D, CUBE]) if (b[k]) cur.push({ u, tex: b[k] });
    });
    const prog = pid(g.prog);
    const key = cur.map((c) => c.u + ':' + idOf(c.tex)).join(',') + '|' + prog;
    const last = st.last;
    if (last && key !== last.key) {
      const fresh = cur.filter((c) => !last.cur.some((p) => p.u === c.u && p.tex === c.tex));
      const src = fresh.length ? fresh.map((c) => labelOf(c.tex)).join('+')
        : (last.prog !== prog ? 'program-switch' : 'texture-unbind');
      st.breaks.set(src, (st.breaks.get(src) || 0) + 1); st.breakN++;
    }
    st.last = { key, cur, prog };
  };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    const p = C && C.prototype; if (!p) continue;
    wrap(p, 'activeTexture', (gl, a) => { gstate(gl).unit = a[0] - 0x84C0; });
    wrap(p, 'bindTexture', (gl, a) => {
      const g = gstate(gl); let b = g.binds.get(g.unit); if (!b) g.binds.set(g.unit, b = {});
      b[kindOf(a[0])] = a[1] || null;
    });
    wrap(p, 'useProgram', (gl, a) => { gstate(gl).prog = a[0]; });
    wrap(p, 'texImage2D', (gl, a) => {
      const tex = curTex(gl, a[0]); if (!tex) return;
      let w, h, fmt, type, src, kind = '';
      const bytesForm = a.length >= 9;
      if (bytesForm) { w = a[3]; h = a[4]; fmt = a[6]; type = a[7]; src = 'raw-bytes:' + w + 'x' + h; }
      else { fmt = a[3]; type = a[4]; const el = a[5] || {}; w = el.videoWidth || el.width; h = el.videoHeight || el.height; src = srcOf(el); kind = (el.constructor && el.constructor.name) || typeof el; }
      const pb = pixelBytes(fmt, type);
      if (!pb || !w || !h) {
        unk(tex, { call: bytesForm ? 'texImage2D(bytes)' : 'texImage2D(element)', target: hx(a[0]), level: a[1], ifmt: bytesForm ? hx(a[2]) : null, fmt: hx(fmt), type: hx(type), w: w || 0, h: h || 0, kind, src });
        return;
      }
      const lv = a[1];
      setPart(tex, a[0] + ':' + lv, w * h * pb, lv === 0 ? w : 0, lv === 0 ? h : 0, src);
    });
    wrap(p, 'texStorage2D', (gl, a) => {
      const tex = curTex(gl, a[0]); if (!tex) return;
      const target = a[0], levels = a[1], ifmt = a[2], w = a[3], h = a[4];
      let bytes = 0;
      for (let l = 0; l < levels; l++) {
        const b = levelBytes(ifmt, Math.max(1, w >> l), Math.max(1, h >> l));
        if (b == null) { unk(tex, { call: 'texStorage2D', target: hx(target), level: l, ifmt: hx(ifmt), fmt: null, type: null, w, h, kind: '', src: 'storage' }); return; }
        bytes += b;
      }
      setPart(tex, 'storage', bytes * (target === CUBE ? 6 : 1), w, h, 'storage:' + w + 'x' + h);
    });
    wrap(p, 'compressedTexImage2D', (gl, a) => {
      const tex = curTex(gl, a[0]); if (!tex) return;
      const d = a[6];
      const bytes = (d && d.byteLength) || levelBytes(a[2], a[3], a[4]);
      if (bytes == null || !bytes) { unk(tex, { call: 'compressedTexImage2D', target: hx(a[0]), level: a[1], ifmt: hx(a[2]), fmt: null, type: null, w: a[3] || 0, h: a[4] || 0, kind: (d && d.constructor && d.constructor.name) || String(d), src: 'compressed' }); return; }
      setPart(tex, a[0] + ':' + a[1], bytes, a[1] === 0 ? a[3] : 0, a[1] === 0 ? a[4] : 0, 'compressed');
    });
    wrap(p, 'texSubImage2D', (gl, a) => { // 補來源標籤（圖集多半由元素上傳）
      const tex = curTex(gl, a[0]); if (!tex) return;
      const el = a.length === 7 ? a[6] : a[8];
      if (!el || typeof el !== 'object' || ArrayBuffer.isView(el)) return;
      const r = rec(tex); if (!r.src || r.src.startsWith('storage')) r.src = srcOf(el);
    });
    wrap(p, 'generateMipmap', (gl, a) => {
      const tex = curTex(gl, a[0]); if (!tex) return;
      const r = rec(tex); if (r.parts.has('storage')) return;
      setPart(tex, 'mips', Math.round((r.parts.get(a[0] + ':0') || 0) / 3), 0, 0, '');
    });
    wrap(p, 'deleteTexture', (gl, a) => {
      const tex = a[0]; if (!tex) return;
      const r = st.live.get(tex); if (r) { st.total -= r.bytes; st.live.delete(tex); }
      const g = gstate(gl);
      g.binds.forEach((b) => { for (const k of [TEX_2D, CUBE]) if (b[k] === tex) b[k] = null; });
    });
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(p, n, (gl) => onDraw(gl));
  }
  const tick = () => { st.samples.push(st.frameDraws); st.frameDraws = 0; st.last = null; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  window.__qaTex = {
    count: () => st.samples.filter((n) => n > 0).length,
    take: () => {
      const nz = st.samples.filter((n) => n > 0);
      const list = [...st.live.values()].filter((r) => r.bytes > 0).map((r) => ({ id: r.id, w: r.w, h: r.h, bytes: r.bytes, src: r.src }));
      // r48：未知比例以「現存貼圖」計（現存有位元組或現存為未知者），不含已刪除貼圖；累計值不清空
      const live = [...st.live.values()];
      const unkRecs = live.filter((r) => r.unk);
      const liveTot = live.filter((r) => r.bytes > 0 || r.unk).length;
      const out = {
        samples: nz, zeroFrames: st.samples.length - nz.length,
        breaks: [...st.breaks.entries()], breakN: st.breakN,
        texBytes: st.total, texPeak: st.peak, texCount: list.length, texList: list,
        unknown: st.unkEv, unkLive: unkRecs.length, liveTot, unkPct: liveTot ? +(unkRecs.length / liveTot * 100).toFixed(2) : 0,
        unkKinds: [...st.unkKinds.values()], unkEvents: st.unkList.slice(0, 5),
        unkLiveList: unkRecs.slice(0, 10).map((r) => ({ id: r.id, src: r.src, n: r.unkN, desc: r.unk })),
        hookErr: st.hookErr,
      };
      st.samples = []; st.breaks = new Map(); st.breakN = 0;
      return out;
    },
  };
}

// 注入腳本字串（給 context.addInitScript 用）
function buildInitScript(seed) {
  return '(' + installHarness.toString() + ')(' + (seed >>> 0) + ');';
}

function median(arr) {
  const s = [...arr].sort((x, y) => x - y), n = s.length;
  if (!n) return null;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// 把 take() 的原始資料變成統計；任何缺項都回 ok:false 與原因，不回 0
function summarize(t) {
  if (!t) return { ok: false, reason: '掛鉤沒有回傳資料' };
  if (t.hookErr) return { ok: false, reason: '掛鉤錯誤：' + t.hookErr };
  if (!t.samples || t.samples.length === 0) return { ok: false, reason: '繪製次數取不到：取樣為 0 幀（畫面可能沒在跑）' };
  if (!t.texCount) return { ok: false, reason: '貼圖記憶體取不到：沒有任何含位元組的貼圖' };
  const s = t.samples;
  const breaks = [...(t.breaks || [])].sort((a, b) => b[1] - a[1]);
  const out = {
    ok: true,
    drawsMedian: median(s), drawsMax: Math.max(...s), frames: s.length, zeroFrames: t.zeroFrames,
    drawsTotal: s.reduce((a, b) => a + b, 0),
    texCount: t.texCount, texBytes: t.texBytes,
    texMB: +(t.texBytes / 1048576).toFixed(3), texPeakMB: +(t.texPeak / 1048576).toFixed(3),
    breakN: t.breakN, breaksRaw: breaks,
    // r48：未知貼圖只記錄、數字照出；未知事件數為累計值，比例為現存貼圖口徑
    unknownEvents: t.unknown, unknownLive: t.unkLive, liveTextures: t.liveTot, unknownPct: t.unkPct,
    unknownKinds: t.unkKinds, unknownEventsHead: t.unkEvents, unknownLiveList: t.unkLiveList,
  };
  if (t.liveTot && t.unkLive / t.liveTot > UNK_LIMIT) {
    out.ok = false;
    out.reason = `未知貼圖佔現存貼圖 ${t.unkPct}%（${t.unkLive}/${t.liveTot}），超過 ${UNK_LIMIT * 100}%，貼圖記憶體不可信`;
  }
  return out;
}

// Cocos 打包的 uuid 是 22 字短碼；解回來才能和原生檔名對上
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function decUuid(s) {
  const a = s.split('@')[0]; if (a.length !== 22) return a;
  let h = a.slice(0, 2);
  for (let i = 2; i < 22; i += 2) {
    const l = B64.indexOf(a[i]), r = B64.indexOf(a[i + 1]);
    h += (l >> 2).toString(16) + (((l & 3) << 2) | (r >> 4)).toString(16) + (r & 15).toString(16);
  }
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function labelName(label, names) {
  return String(label).replace(/\/native\/\w\w\/([0-9a-f-]{36})/, (m, u) => names[u] || m);
}

function loadPlaywright() {
  const tries = [() => require('playwright')];
  if (process.env.PLAYWRIGHT_MODULE) tries.push(() => require(process.env.PLAYWRIGHT_MODULE));
  let lastErr = null;
  for (const t of tries) { try { return t(); } catch (e) { lastErr = e; } }
  throw new Error('找不到 playwright 套件（可設 PLAYWRIGHT_MODULE）：' + (lastErr && lastErr.message));
}

function chromeExe() {
  return process.env.CHROME_PATH || '/opt/pw-browsers/chromium';
}

function serveDir(dir) {
  const root = path.resolve(dir);
  const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.css': 'text/css', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.bin': 'application/octet-stream', '.atlas': 'text/plain', '.plist': 'application/xml', '.fnt': 'text/plain', '.txt': 'text/plain' };
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(root, p));
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const sleep = (sec) => new Promise((r) => setTimeout(r, sec * 1000));
const firstLine = (e) => String(e && e.message || e).split('\n')[0].slice(0, 200);

// 讀小兵數：找不到 BattleScene 或 __qaBattleUnits 一律回 ok:false 與原因，不回 0
async function readSoldiers(page) {
  try {
    return await page.evaluate((reSrc) => {
      if (typeof cc === 'undefined' || !cc.director) return { ok: false, reason: '找不到 cc.director（遊戲未啟動）' };
      let found = false;
      const walk = (n) => { if (found || !n) return; if (n.getComponent && n.getComponent('BattleScene')) { found = true; return; } (n.children || []).forEach(walk); };
      walk(cc.director.getScene());
      if (!found) return { ok: false, reason: '找不到 BattleScene 元件（目前場景不是戰場）' };
      if (typeof window.__qaBattleUnits !== 'function') return { ok: false, reason: '找不到 window.__qaBattleUnits（BattleScene 未掛讀數鉤，需 ?qaBattle=1）' };
      const units = window.__qaBattleUnits();
      if (!Array.isArray(units)) return { ok: false, reason: '__qaBattleUnits 回傳非陣列' };
      const re = new RegExp(reSrc);
      const gen = units.filter((u) => re.test(String(u && u.id))).length;
      return { ok: true, count: units.length - gen, generals: gen, total: units.length };
    }, GENERAL_ID_RE.source);
  } catch (e) {
    return { ok: false, reason: '讀取部隊失敗：' + firstLine(e) };
  }
}

// r48：讀戰場狀態（turn 與 phase 類欄位的實際值）；只讀，不改遊戲
async function readBattle(page) {
  try {
    return await page.evaluate(() => {
      let comp = null;
      const walk = (n) => { if (comp || !n) return; const c = n.getComponent && n.getComponent('BattleScene'); if (c) { comp = c; return; } (n.children || []).forEach(walk); };
      walk(cc.director.getScene());
      if (!comp) return { ok: false, reason: '找不到 BattleScene 元件' };
      const ctrl = comp.ctrl, st = ctrl && ctrl.state;
      // turn 不在 BattleState 上，來源是 services().battle.getSnapshot().turn（BattleScene.ts:1074、1297）。
      // services() 單例不直接掛在場景上，故有界搜尋（深度 3、節點上限 4000）找出有 battle.getSnapshot 的物件；找不到則 turn 記 null。
      const findBattle = () => {
        const seen = new Set(), q = [[comp, 0], [ctrl, 0]]; let n = 0;
        while (q.length && n < 4000) {
          const [o, d] = q.shift(); n++;
          if (!o || typeof o !== 'object' || seen.has(o)) continue; seen.add(o);
          if (o.battle && typeof o.battle.getSnapshot === 'function') return o.battle;
          if (d < 3) for (const k of Object.keys(o)) { const v = o[k]; if (v && typeof v === 'object') q.push([v, d + 1]); }
        }
        try { for (const k of Object.keys(window)) { const v = window[k]; if (v && typeof v === 'object' && v.battle && typeof v.battle.getSnapshot === 'function') return v.battle; } } catch (e) { /* 忽略 */ }
        return null;
      };
      const bs = findBattle();
      let snap = null, snapErr = null;
      if (bs) { try { snap = bs.getSnapshot(); } catch (e) { snapErr = String(e && e.message || e).slice(0, 120); } }
      const prims = (o, all) => {
        const r = {}; if (!o) return r;
        for (const k of Object.keys(o)) {
          const v = o[k];
          if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) { if (all || /phase|turn|state|status|end|mode|stage|wait|advance/i.test(k)) r[k] = v; }
          if (Object.keys(r).length >= 60) break;
        }
        return r;
      };
      return {
        ok: true,
        turn: snap && snap.turn != null ? snap.turn : null, // services().battle.getSnapshot().turn
        battleSvcFound: !!bs, snapErr,
        snapshot: prims(snap, true),
        unitsMapSize: st && st.units && st.units.size != null ? st.units.size : null,
        state: prims(st, false), ctrl: prims(ctrl, false), stateAll: prims(st, true),
      };
    });
  } catch (e) {
    return { ok: false, reason: '讀戰場狀態失敗：' + firstLine(e) };
  }
}

// 量測一個時點：先驗小兵數，取樣 SAMPLE_FRAMES 幀，取樣後再驗一次小兵數
async function measure(page, stage, b, vp, outDir) {
  const fail = (reason, extra) => ({ stage, ok: false, reason, ...(extra || {}) });
  try {
    const s0 = await readSoldiers(page);
    if (!s0.ok) return fail(s0.reason);
    const battle = await readBattle(page);
    await page.evaluate(() => window.__qaTex.take()); // 清掉此時點之前的取樣
    try {
      await page.waitForFunction((n) => window.__qaTex.count() >= n, SAMPLE_FRAMES, { timeout: SAMPLE_TIMEOUT, polling: 100 });
    } catch (e) {
      const c = await page.evaluate(() => (window.__qaTex ? window.__qaTex.count() : -1)).catch(() => -1);
      return fail(`取樣不足：${c}/${SAMPLE_FRAMES} 幀`, { soldiers: s0.count, battle });
    }
    const t = await page.evaluate(() => window.__qaTex.take());
    const s1 = await readSoldiers(page);
    if (!s1.ok) return fail('取樣後讀數失敗：' + s1.reason, { soldiers: s0.count, battle });
    const sum = summarize(t);
    const lab = (s) => labelName(s, b.names);
    const res = {
      stage, soldiers: s0.count, generals: s0.generals, soldiersAfter: s1.count, generalsAfter: s1.generals, battle,
      ...sum,
      unknownKinds: (sum.unknownKinds || []).map((k) => ({ desc: k.desc, n: k.n, src: lab(k.src || '') })),
      unknownEventsHead: (sum.unknownEventsHead || []).map((e) => ({ ...e, src: lab(e.src || '') })),
      unknownLiveList: (sum.unknownLiveList || []).map((e) => ({ ...e, src: lab(e.src || '') })),
    };
    if (sum.drawsMedian == null) return { ...res, ok: false }; // 無數字（取樣或貼圖記憶體取不到）
    res.breakTop10 = sum.breaksRaw.slice(0, TOP_N).map(([s, n]) => ({ src: lab(s), n }));
    const shotName = `${b.key}-${vp.name}-${stage}.png`;
    await page.screenshot({ path: path.join(outDir, shotName) });
    res.shot = shotName;
    delete res.breaksRaw;
    return res; // ok 為 false 時數字仍保留（超過未知比例上限）
  } catch (e) {
    return fail('量測例外：' + firstLine(e));
  }
}

// 點擊一步；未設定目標或點擊失敗回傳原因字串，成功回 null
async function clickStep(page, key, vp) {
  const pt = CLICK[vp.name] && CLICK[vp.name][key];
  if (!pt && key === 'confirm') return null; // r47：無確認框，略過
  if (!pt) return `未設定點擊目標 ${key}（${vp.name} 視窗；文件只給 390×844 直向座標）`;
  try { await page.mouse.click(pt.x, pt.y); return null; } catch (e) { return `點擊失敗 ${key}：${firstLine(e)}`; }
}

async function runViewport(browser, b, vp, outDir) {
  const res = { boot: null, stages: {}, pageErrors: 0, firstPageError: '' };
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  try {
    const host = new URL(b.base).hostname;
    await context.route('**/*', (r) => (new URL(r.request().url()).hostname === host ? r.continue() : r.abort()));
    await context.addInitScript({ content: buildInitScript(SEED) });
    const page = await context.newPage();
    page.on('pageerror', (e) => { res.pageErrors++; if (!res.firstPageError) res.firstPageError = String(e && e.message || e).slice(0, 200); });
    page.on('response', async (r) => {
      if (!/\/config(\.\w+)?\.json$/.test(new URL(r.url()).pathname)) return;
      try { const c = await r.json(); for (const [k, v] of Object.entries(c.paths || {})) b.names[decUuid(c.uuids[k])] = c.name + '/' + v[0]; } catch (e) { /* 非 bundle 設定檔 */ }
    });
    const url = new URL(b.base); url.search = process.env.QA_QUERY || DEFAULT_QA_QUERY;
    try {
      await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: BOOT_TIMEOUT });
      res.boot = { ok: true };
    } catch (e) {
      res.boot = { ok: false, reason: '頁面載入失敗：' + firstLine(e) };
    }
    const put = (name, r) => { res.stages[name] = r; return r; };
    if (!res.boot.ok) {
      for (const s of STAGES) put(s, { stage: s, ok: false, reason: res.boot.reason });
    } else {
      await sleep(BOOT_WAIT_SEC);
      // r48：open 前確認戰場是否開始。小兵為 0 時每 2 秒再讀，最多 OPEN_POLL_MAX_SEC；只記錄實際值，不以 40 判死。
      let rs = await readSoldiers(page), waited = 0;
      res.openPoll = { firstSoldiers: rs.ok ? rs.count : null, firstGenerals: rs.ok ? rs.generals : null, firstReason: rs.ok ? '' : rs.reason };
      while (rs.ok && rs.count === 0 && waited < OPEN_POLL_MAX_SEC) { await sleep(2); waited += 2; rs = await readSoldiers(page); }
      res.openPoll.waitedSec = waited;
      res.openPoll.finalSoldiers = rs.ok ? rs.count : null;
      res.openPoll.finalGenerals = rs.ok ? rs.generals : null;
      res.openPoll.finalReason = rs.ok ? '' : rs.reason;
      res.openState = await readBattle(page);
      await measure(page, 'open', b, vp, outDir).then((r) => put('open', r));
      // 戰法：點擊 → ult_start；固定秒數後 → ult_after
      let err = await clickStep(page, 'ult', vp);
      if (err) { put('ult_start', { stage: 'ult_start', ok: false, reason: err }); put('ult_after', { stage: 'ult_after', ok: false, reason: err }); }
      else {
        await sleep(ULT_START_SEC);
        await measure(page, 'ult_start', b, vp, outDir).then((r) => put('ult_start', r));
        await sleep(ULT_AFTER_SEC);
        await measure(page, 'ult_after', b, vp, outDir).then((r) => put('ult_after', r));
      }
      // 代打 → 1 秒 → 確認 → 固定秒數後 → result
      err = await clickStep(page, 'proxy', vp);
      if (!err) { await sleep(PROXY_CONFIRM_SEC); err = await clickStep(page, 'confirm', vp); }
      if (err) put('result', { stage: 'result', ok: false, reason: err });
      else { await sleep(RESULT_WAIT_SEC); await measure(page, 'result', b, vp, outDir).then((r) => put('result', r)); }
      // 再來一場 → 固定秒數後 → again
      err = await clickStep(page, 'again', vp);
      if (err) put('again', { stage: 'again', ok: false, reason: err });
      else { await sleep(AGAIN_WAIT_SEC); await measure(page, 'again', b, vp, outDir).then((r) => put('again', r)); }
    }
  } finally {
    await context.close();
  }
  return res;
}

async function pixelDiff(page, pathA, pathB) {
  const toUrl = (p) => 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
  return page.evaluate(async ([ua, ub]) => {
    const load = (u) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('圖片載入失敗')); im.src = u; });
    const [ia, ib] = await Promise.all([load(ua), load(ub)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { error: `尺寸不同 ${ia.width}x${ia.height} 對 ${ib.width}x${ib.height}` };
    const px = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const da = px(ia), db = px(ib), n = ia.width * ia.height; let diff = 0;
    for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2] || da[i + 3] !== db[i + 3]) diff++;
    return { pixels: n, diffPixels: diff, pct: +(diff / n * 100).toFixed(4) };
  }, [toUrl(pathA), toUrl(pathB)]);
}

function fmtRun(r) {
  if (!r) return '—';
  return r.drawsMedian != null ? `${r.drawsMedian} / ${r.drawsMax}` : 'FAIL';
}

// r48：未知貼圖註記（只記錄；比例超過上限時另有 ok:false 原因）
function unkNote(r) {
  if (!r || !r.unknownEvents) return '';
  return `未知貼圖 ${r.unknownEvents} 次，現存 ${r.unknownLive}/${r.liveTextures}（${r.unknownPct}%）`;
}

function buildTable(report) {
  const L = [];
  L.push(`# 小兵共用圖集 改前／改後 比較`);
  L.push(`種子 ${report.seed}（mulberry32）；小兵數應為 ${report.expectSoldiers}（僅供參考，不作判死）；Chromium：${report.chrome}`);
  L.push(`時點為固定秒數（載入後等 ${BOOT_WAIT_SEC} 秒→open（open 前小兵為 0 時最多再等 ${OPEN_POLL_MAX_SEC} 秒）；點戰法後等 ${ULT_START_SEC} 秒→ult_start，再等 ${ULT_AFTER_SEC} 秒→ult_after；點代打後等 ${PROXY_CONFIRM_SEC} 秒點確認（無確認框），再等 ${RESULT_WAIT_SEC} 秒→result；點再來一場後等 ${AGAIN_WAIT_SEC} 秒→again）。`);
  L.push('截圖未凍結，像素差異含時序雜訊。');
  L.push(`未知貼圖：只記錄，數字照出；僅當未知貼圖佔現存貼圖超過 ${UNK_LIMIT * 100}% 才標不可信（該格寫明比例）。`);
  if (report.unknown && report.unknown.length) {
    L.push('未知貼圖格式與來源（依次數排序，見 result.json 的 unknown）：');
    for (const u of report.unknown) L.push(`- ${u.build} ${u.desc} 來源：${u.src} ×${u.count}`);
  } else {
    L.push('未知貼圖格式：無');
  }
  L.push('');
  L.push('| 視窗 | 時點 | 繪製中位/最高 改前 | 繪製中位/最高 改後 | 貼圖MB 改前 | 貼圖MB 改後 | 像素差異% | 狀態 |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const vp of VIEWPORTS) {
    for (const st of STAGES) {
      const a = report.runs.before[vp.name].stages[st], c = report.runs.after[vp.name].stages[st];
      const d = report.diffs.find((x) => x.vp === vp.name && x.stage === st);
      const dv = d && d.pct != null ? d.pct + '%' : (d && d.error ? 'FAIL: ' + d.error : '—');
      const parts = [];
      if (!a.ok) parts.push('改前:' + (a.reason || ''));
      if (!c.ok) parts.push('改後:' + (c.reason || ''));
      if (unkNote(a)) parts.push('改前:' + unkNote(a));
      if (unkNote(c)) parts.push('改後:' + unkNote(c));
      const reasons = parts.join('；');
      const mb = (r) => (r.texMB != null ? r.texMB : 'FAIL');
      L.push(`| ${vp.name} | ${st} | ${fmtRun(a)} | ${fmtRun(c)} | ${mb(a)} | ${mb(c)} | ${dv} | ${reasons || 'OK'} |`);
    }
  }
  L.push('');
  L.push('## 斷批來源前十（每個視窗×時點）');
  for (const b of ['before', 'after']) for (const vp of VIEWPORTS) for (const st of STAGES) {
    const r = report.runs[b][vp.name].stages[st];
    L.push(`- ${b} ${vp.name} ${st}：` + (r.breakTop10 ? r.breakTop10.map((x) => `${x.src}×${x.n}`).join('、') || '（無斷批）' : 'FAIL ' + r.reason));
  }
  return L.join('\n');
}

// r48：彙整未知貼圖清單（每個建置、每種 格式+來源，取各時點累計次數的最大值）
function collectUnknown(report, builds) {
  const m = new Map();
  for (const b of ['before', 'after']) for (const vp of VIEWPORTS) for (const st of STAGES) {
    const r = report.runs[b][vp.name].stages[st];
    for (const k of (r.unknownKinds || [])) {
      const key = b + '|' + k.desc + '|' + k.src;
      const cur = m.get(key) || { build: b, viewport: vp.name, desc: k.desc, src: k.src, count: 0, stages: [] };
      cur.count = Math.max(cur.count, k.n);
      if (!cur.stages.includes(st)) cur.stages.push(st);
      if (!cur.viewport.includes(vp.name)) cur.viewport += '/' + vp.name;
      m.set(key, cur);
    }
  }
  return [...m.values()].sort((x, y) => y.count - x.count);
}

async function main() {
  const [, , beforeDir, afterDir, outDir] = process.argv;
  if (!beforeDir || !afterDir || !outDir) {
    console.error('用法：node shared-atlas-compare.js <改前建置目錄> <改後建置目錄> <輸出目錄>');
    process.exit(1);
  }
  const useUrl = !!process.env.QA_BASE_URL; // 指定網址時不起本機伺服器（失敗路徑自測用）
  if (!useUrl) for (const d of [beforeDir, afterDir]) {
    if (!fs.existsSync(path.join(d, 'index.html'))) { console.error('找不到 index.html：' + d); process.exit(1); }
  }
  let pw;
  try { pw = loadPlaywright(); } catch (e) { console.error(e.message); process.exit(1); }
  const exe = chromeExe();
  if (!fs.existsSync(exe)) { console.error('找不到 Chromium：' + exe + '（請設 CHROME_PATH）'); process.exit(1); }
  fs.mkdirSync(outDir, { recursive: true });
  const builds = [{ key: 'before', dir: beforeDir, names: {} }, { key: 'after', dir: afterDir, names: {} }];
  const report = { seed: SEED, stages: STAGES, expectSoldiers: EXPECT_SOLDIERS, chrome: exe, qaQuery: process.env.QA_QUERY || DEFAULT_QA_QUERY, timing: { BOOT_WAIT_SEC, ULT_START_SEC, ULT_AFTER_SEC, PROXY_CONFIRM_SEC, RESULT_WAIT_SEC, AGAIN_WAIT_SEC }, runs: {}, diffs: [] };
  const servers = [];
  const browser = await pw.chromium.launch({ executablePath: exe, args: CHROME_ARGS });
  try {
    for (const b of builds) {
      if (useUrl) b.base = process.env.QA_BASE_URL;
      else { const srv = await serveDir(b.dir); servers.push(srv); b.base = `http://127.0.0.1:${srv.address().port}/`; }
      report.runs[b.key] = {};
      for (const vp of VIEWPORTS) report.runs[b.key][vp.name] = await runViewport(browser, b, vp, outDir);
    }
    const ctx = await browser.newContext();
    const dp = await ctx.newPage();
    for (const vp of VIEWPORTS) for (const st of STAGES) {
      const a = report.runs.before[vp.name].stages[st], c = report.runs.after[vp.name].stages[st];
      if (!a.ok || !c.ok || !a.shot || !c.shot) { report.diffs.push({ vp: vp.name, stage: st, error: '兩邊未都成功，略過比對' }); continue; }
      const r = await pixelDiff(dp, path.join(outDir, a.shot), path.join(outDir, c.shot));
      report.diffs.push({ vp: vp.name, stage: st, ...r });
    }
    await ctx.close();
  } finally {
    await browser.close();
    servers.forEach((s) => s.close());
  }
  report.unknown = collectUnknown(report, builds);
  report.unknownLimitPct = UNK_LIMIT * 100;
  report.timing.OPEN_POLL_MAX_SEC = OPEN_POLL_MAX_SEC;
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(report, null, 2));
  const table = buildTable(report);
  fs.writeFileSync(path.join(outDir, 'compare-table.md'), table + '\n');
  console.log(table);
  let anyFail = false;
  for (const b of ['before', 'after']) for (const vp of VIEWPORTS) for (const st of STAGES) if (!report.runs[b][vp.name].stages[st].ok) anyFail = true;
  process.exitCode = anyFail ? 2 : 0;
}

module.exports = { SEED, STAGES, EXPECT_SOLDIERS, buildInitScript, summarize, median, loadPlaywright, chromeExe, CHROME_ARGS, serveDir };

if (require.main === module) {
  main().catch((e) => { console.error('執行失敗：' + (e && e.stack || e)); process.exit(1); });
}
