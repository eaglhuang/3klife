#!/usr/bin/env node
'use strict';
// 小兵共用圖集 改前／改後 比較量測
// 用法：node shared-atlas-compare.js <改前建置目錄> <改後建置目錄> <輸出目錄>
// 環境變數：CHROME_PATH（Chromium 執行檔，預設 /opt/pw-browsers/chromium）
//           PLAYWRIGHT_MODULE（可選，playwright 套件目錄；未設則 require('playwright')）
//           QA_QUERY（可選，遊戲網址的 QA 參數，預設 ?qaBattle=1&qaSeed=20261228）
// 遊戲端需提供的契約（window.__battleQA，雲端未驗證，見交回報告）：
//   phase() -> 'opening' | 'fight' | 'settle'
//   soldiers() -> 數字（本場小兵數，須為 40）
//   frame() -> 數字（可選，記幀號）；freeze() / resume()（可選，截圖前後凍結）
// 輸出：result.json、compare-table.md、<建置>-<視窗>-<時點>.png
// 本檔也被 selftest/run-selftest.js 匯入，用同一套掛鉤與統計。
const fs = require('fs');
const path = require('path');
const http = require('http');

const SEED = 20261228;
const STAGES = ['opening', 'fight', 'settle'];
const EXPECT_SOLDIERS = 40;
const VIEWPORTS = [
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
];
const SAMPLE_FRAMES = 60;
const BOOT_TIMEOUT = 240000;
const STAGE_TIMEOUT = 600000;
const SAMPLE_TIMEOUT = 120000;
const TOP_N = 10;
const CHROME_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'];
const DEFAULT_QA_QUERY = '?qaBattle=1&qaSeed=' + SEED;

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
  const st = { seq: 0, live: new Map(), total: 0, peak: 0, unknown: 0, hookErr: null, frameDraws: 0, samples: [], breaks: new Map(), breakN: 0, last: null };
  const gls = new WeakMap();
  const gstate = (gl) => { let g = gls.get(gl); if (!g) gls.set(gl, g = { unit: 0, binds: new Map(), prog: null }); return g; };
  const curTex = (gl, target) => { const g = gstate(gl); const b = g.binds.get(g.unit); return b ? (b[kindOf(target)] || null) : null; };
  const progIds = new WeakMap(); let progSeq = 0;
  const pid = (p) => { if (!p) return 0; let v = progIds.get(p); if (!v) progIds.set(p, v = ++progSeq); return v; };
  const rec = (tex) => { let r = st.live.get(tex); if (!r) st.live.set(tex, r = { id: ++st.seq, parts: new Map(), bytes: 0, w: 0, h: 0, src: '' }); return r; };
  const idOf = (tex) => rec(tex).id;
  const labelOf = (tex) => { const r = st.live.get(tex); return r ? (r.src || 'unlabeled#' + r.id) : 'deleted'; };
  const setPart = (tex, part, bytes, w, h, src) => {
    const r = rec(tex), old = r.parts.get(part) || 0;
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
      let w, h, fmt, type, src;
      if (a.length >= 9) { w = a[3]; h = a[4]; fmt = a[6]; type = a[7]; src = 'raw-bytes:' + w + 'x' + h; }
      else { fmt = a[3]; type = a[4]; const el = a[5] || {}; w = el.videoWidth || el.width; h = el.videoHeight || el.height; src = srcOf(el); }
      const pb = pixelBytes(fmt, type);
      if (!pb || !w || !h) { st.unknown++; return; }
      const lv = a[1];
      setPart(tex, a[0] + ':' + lv, w * h * pb, lv === 0 ? w : 0, lv === 0 ? h : 0, src);
    });
    wrap(p, 'texStorage2D', (gl, a) => {
      const tex = curTex(gl, a[0]); if (!tex) return;
      const target = a[0], levels = a[1], ifmt = a[2], w = a[3], h = a[4];
      let bytes = 0;
      for (let l = 0; l < levels; l++) {
        const b = levelBytes(ifmt, Math.max(1, w >> l), Math.max(1, h >> l));
        if (b == null) { st.unknown++; return; }
        bytes += b;
      }
      setPart(tex, 'storage', bytes * (target === CUBE ? 6 : 1), w, h, 'storage:' + w + 'x' + h);
    });
    wrap(p, 'compressedTexImage2D', (gl, a) => {
      const tex = curTex(gl, a[0]); if (!tex) return;
      const d = a[6];
      const bytes = (d && d.byteLength) || levelBytes(a[2], a[3], a[4]);
      if (bytes == null || !bytes) { st.unknown++; return; }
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
      const out = {
        samples: nz, zeroFrames: st.samples.length - nz.length,
        breaks: [...st.breaks.entries()], breakN: st.breakN,
        texBytes: st.total, texPeak: st.peak, texCount: list.length, texList: list,
        unknown: st.unknown, hookErr: st.hookErr,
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
  if (t.unknown > 0) return { ok: false, reason: '未知貼圖格式或尺寸 ' + t.unknown + ' 筆，貼圖記憶體不可信' };
  if (!t.texCount) return { ok: false, reason: '貼圖記憶體取不到：沒有任何含位元組的貼圖' };
  const s = t.samples;
  const breaks = [...(t.breaks || [])].sort((a, b) => b[1] - a[1]);
  return {
    ok: true,
    drawsMedian: median(s), drawsMax: Math.max(...s), frames: s.length, zeroFrames: t.zeroFrames,
    drawsTotal: s.reduce((a, b) => a + b, 0),
    texCount: t.texCount, texBytes: t.texBytes,
    texMB: +(t.texBytes / 1048576).toFixed(3), texPeakMB: +(t.texPeak / 1048576).toFixed(3),
    breakN: t.breakN, breaksRaw: breaks,
  };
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

async function runStage(page, stage, b, vp, outDir) {
  const fail = (reason) => ({ stage, ok: false, reason });
  try {
    await page.waitForFunction((s) => { try { return window.__battleQA.phase() === s; } catch (e) { return false; } }, stage, { timeout: STAGE_TIMEOUT, polling: 200 });
  } catch (e) { return fail(`時點 ${stage} 逾時未到（${STAGE_TIMEOUT / 1000} 秒）`); }
  const soldiers = await page.evaluate(() => window.__battleQA.soldiers());
  if (soldiers !== EXPECT_SOLDIERS) return { ...fail(`小兵數 ${soldiers}，應為 ${EXPECT_SOLDIERS}`), soldiers };
  await page.evaluate(() => window.__qaTex.take()); // 清掉此時點之前的取樣
  try {
    await page.waitForFunction((n) => window.__qaTex.count() >= n, SAMPLE_FRAMES, { timeout: SAMPLE_TIMEOUT, polling: 100 });
  } catch (e) {
    const c = await page.evaluate(() => window.__qaTex.count());
    return { ...fail(`取樣不足：${c}/${SAMPLE_FRAMES} 幀`), soldiers };
  }
  const t = await page.evaluate(() => window.__qaTex.take());
  const phaseNow = await page.evaluate(() => window.__battleQA.phase());
  const frame = await page.evaluate(() => (window.__battleQA.frame ? window.__battleQA.frame() : null));
  const sum = summarize(t);
  const res = { stage, soldiers, frame, ...sum };
  if (!sum.ok) return { ...res, ok: false };
  if (phaseNow !== stage) return { ...res, ok: false, reason: `取樣期間時點已跨越（現在 ${phaseNow}）` };
  res.breakTop10 = sum.breaksRaw.slice(0, TOP_N).map(([s, n]) => ({ src: labelName(s, b.names), n }));
  const shotName = `${b.key}-${vp.name}-${stage}.png`;
  await page.evaluate(() => { const q = window.__battleQA; if (q.freeze) q.freeze(); });
  await page.screenshot({ path: path.join(outDir, shotName) });
  await page.evaluate(() => { const q = window.__battleQA; if (q.resume) q.resume(); });
  res.shot = shotName;
  delete res.breaksRaw;
  return res;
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
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: BOOT_TIMEOUT });
    try {
      await page.waitForFunction(() => !!(window.__battleQA && typeof window.__battleQA.phase === 'function'), null, { timeout: BOOT_TIMEOUT, polling: 500 });
      res.boot = { ok: true };
    } catch (e) {
      res.boot = { ok: false, reason: `戰場未載入：window.__battleQA 逾時（${BOOT_TIMEOUT / 1000} 秒）` };
    }
    for (const stage of STAGES) {
      res.stages[stage] = res.boot.ok ? await runStage(page, stage, b, vp, outDir) : { stage, ok: false, reason: res.boot.reason };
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
  return r.ok ? `${r.drawsMedian} / ${r.drawsMax}` : 'FAIL';
}

function buildTable(report) {
  const L = [];
  L.push(`# 小兵共用圖集 改前／改後 比較`);
  L.push(`種子 ${report.seed}（mulberry32）；小兵數應為 ${report.expectSoldiers}；Chromium：${report.chrome}`);
  L.push('');
  L.push('| 視窗 | 時點 | 繪製中位/最高 改前 | 繪製中位/最高 改後 | 貼圖MB 改前 | 貼圖MB 改後 | 像素差異% | 狀態 |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const vp of VIEWPORTS) {
    for (const st of STAGES) {
      const a = report.runs.before[vp.name].stages[st], c = report.runs.after[vp.name].stages[st];
      const d = report.diffs.find((x) => x.vp === vp.name && x.stage === st);
      const dv = d && d.pct != null ? d.pct + '%' + (d.frameSame ? '' : '（幀號不同，僅供參考）') : (d && d.error ? 'FAIL: ' + d.error : '—');
      const reasons = [a.ok ? '' : '改前:' + (a.reason || ''), c.ok ? '' : '改後:' + (c.reason || '')].filter(Boolean).join('；');
      L.push(`| ${vp.name} | ${st} | ${fmtRun(a)} | ${fmtRun(c)} | ${a.ok ? a.texMB : 'FAIL'} | ${c.ok ? c.texMB : 'FAIL'} | ${dv} | ${reasons || 'OK'} |`);
    }
  }
  L.push('');
  L.push('## 斷批來源前十（每個視窗×時點）');
  for (const b of ['before', 'after']) for (const vp of VIEWPORTS) for (const st of STAGES) {
    const r = report.runs[b][vp.name].stages[st];
    L.push(`- ${b} ${vp.name} ${st}：` + (r.ok ? r.breakTop10.map((x) => `${x.src}×${x.n}`).join('、') || '（無斷批）' : 'FAIL ' + r.reason));
  }
  return L.join('\n');
}

async function main() {
  const [, , beforeDir, afterDir, outDir] = process.argv;
  if (!beforeDir || !afterDir || !outDir) {
    console.error('用法：node shared-atlas-compare.js <改前建置目錄> <改後建置目錄> <輸出目錄>');
    process.exit(1);
  }
  for (const d of [beforeDir, afterDir]) {
    if (!fs.existsSync(path.join(d, 'index.html'))) { console.error('找不到 index.html：' + d); process.exit(1); }
  }
  let pw;
  try { pw = loadPlaywright(); } catch (e) { console.error(e.message); process.exit(1); }
  const exe = chromeExe();
  if (!fs.existsSync(exe)) { console.error('找不到 Chromium：' + exe + '（請設 CHROME_PATH）'); process.exit(1); }
  fs.mkdirSync(outDir, { recursive: true });
  const builds = [{ key: 'before', dir: beforeDir, names: {} }, { key: 'after', dir: afterDir, names: {} }];
  const report = { seed: SEED, stages: STAGES, expectSoldiers: EXPECT_SOLDIERS, chrome: exe, qaQuery: process.env.QA_QUERY || DEFAULT_QA_QUERY, runs: {}, diffs: [] };
  const servers = [];
  const browser = await pw.chromium.launch({ executablePath: exe, args: CHROME_ARGS });
  try {
    for (const b of builds) {
      const srv = await serveDir(b.dir); servers.push(srv);
      b.base = `http://127.0.0.1:${srv.address().port}/`;
      report.runs[b.key] = {};
      for (const vp of VIEWPORTS) report.runs[b.key][vp.name] = await runViewport(browser, b, vp, outDir);
    }
    const ctx = await browser.newContext();
    const dp = await ctx.newPage();
    for (const vp of VIEWPORTS) for (const st of STAGES) {
      const a = report.runs.before[vp.name].stages[st], c = report.runs.after[vp.name].stages[st];
      if (!a.ok || !c.ok || !a.shot || !c.shot) { report.diffs.push({ vp: vp.name, stage: st, error: '兩邊未都成功，略過比對' }); continue; }
      const r = await pixelDiff(dp, path.join(outDir, a.shot), path.join(outDir, c.shot));
      report.diffs.push({ vp: vp.name, stage: st, frameSame: a.frame === c.frame, ...r });
    }
    await ctx.close();
  } finally {
    await browser.close();
    servers.forEach((s) => s.close());
  }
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
