#!/usr/bin/env node
'use strict';
// 自測：用 gl-selftest.html（已知 n 次 draw/幀、已知貼圖大小）驗證量測腳本的掛鉤與統計。
// 用法：node run-selftest.js   （環境變數 CHROME_PATH 同主腳本）
// 第一輪：正常參數，實測值必須等於已知值。
// 第二輪（弄壞測試）：故意改頁面參數（n 改成 8、貼圖寬改成 129），腳本必須判失敗。
// 結束碼：兩輪都符合才回 0。
const path = require('path');
const { pathToFileURL } = require('url');
const { SEED, buildInitScript, summarize, loadPlaywright, chromeExe, CHROME_ARGS } = require('../shared-atlas-compare.js');

const KNOWN = { n: 7, f: 5, tw: 128, th: 64 };
const BIG_BYTES = KNOWN.tw * KNOWN.th * 4; // 32768
const SMALL_BYTES = 32 * 32 * 4;           // 4096
const EXPECT = {
  frames: KNOWN.f,
  drawsMedian: KNOWN.n,
  drawsMax: KNOWN.n,
  drawsTotal: KNOWN.n * KNOWN.f,
  texCount: 2,
  texBytes: BIG_BYTES + SMALL_BYTES,
  breakN: (KNOWN.n - 1) * KNOWN.f,
  breakBig: (KNOWN.n - 1) / 2 * KNOWN.f, // 交替綁定：每幀切到大貼圖與小貼圖各 (n-1)/2 次
  breakSmall: (KNOWN.n - 1) / 2 * KNOWN.f,
};

async function runCase(browser, query) {
  const context = await browser.newContext({ viewport: { width: 200, height: 200 }, deviceScaleFactor: 1 });
  try {
    await context.addInitScript({ content: buildInitScript(SEED) });
    const page = await context.newPage();
    const file = pathToFileURL(path.join(__dirname, 'gl-selftest.html')).href + query;
    await page.goto(file, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__selftestDone === true, null, { timeout: 60000, polling: 100 });
    const t = await page.evaluate(() => window.__qaTex.take());
    return { t, sum: summarize(t) };
  } finally {
    await context.close();
  }
}

function checks(sum, t) {
  const out = [];
  const add = (name, known, actual) => out.push({ name, known, actual, pass: actual === known });
  if (!sum.ok) { out.push({ name: '腳本判定', known: 'ok', actual: sum.reason, pass: false }); return out; }
  add('取樣幀數', EXPECT.frames, sum.frames);
  add('繪製中位', EXPECT.drawsMedian, sum.drawsMedian);
  add('繪製最高', EXPECT.drawsMax, sum.drawsMax);
  add('繪製總數', EXPECT.drawsTotal, sum.drawsTotal);
  add('貼圖數', EXPECT.texCount, sum.texCount);
  add('貼圖位元組總和', EXPECT.texBytes, sum.texBytes);
  const big = t.texList.find((r) => r.w === KNOWN.tw && r.h === KNOWN.th);
  const small = t.texList.find((r) => r.w === 32 && r.h === 32);
  add('大貼圖位元組', BIG_BYTES, big ? big.bytes : null);
  add('小貼圖位元組', SMALL_BYTES, small ? small.bytes : null);
  const bk = Object.fromEntries(sum.breaksRaw);
  add('斷批總次數', EXPECT.breakN, sum.breakN);
  add('斷批→大貼圖', EXPECT.breakBig, bk['raw-bytes:' + KNOWN.tw + 'x' + KNOWN.th] || 0);
  add('斷批→小貼圖', EXPECT.breakSmall, bk['raw-bytes:32x32'] || 0);
  return out;
}

function printChecks(title, rows) {
  console.log('\n== ' + title + ' ==');
  console.log('項目 | 已知值 | 實測值 | 結果');
  for (const r of rows) console.log(`${r.name} | ${r.known} | ${r.actual} | ${r.pass ? 'PASS' : 'FAIL'}`);
}

(async () => {
  let pw;
  try { pw = loadPlaywright(); } catch (e) { console.error(e.message); process.exit(1); }
  const exe = chromeExe();
  const browser = await pw.chromium.launch({ executablePath: exe, args: CHROME_ARGS });
  let ok = true;
  try {
    // 第一輪：正常
    const normal = await runCase(browser, `?n=${KNOWN.n}&f=${KNOWN.f}&tw=${KNOWN.tw}&th=${KNOWN.th}`);
    const nRows = checks(normal.sum, normal.t);
    printChecks('正常自測（實測 vs 已知）', nRows);
    if (nRows.some((r) => !r.pass)) ok = false;

    // 第二輪：弄壞，腳本必須判失敗
    const broken = [
      { label: '弄壞A：每幀 draw 改 8 次（已知 7）', q: `?n=8&f=${KNOWN.f}&tw=${KNOWN.tw}&th=${KNOWN.th}` },
      { label: '弄壞B：大貼圖寬改 129（已知 128）', q: `?n=${KNOWN.n}&f=${KNOWN.f}&tw=129&th=${KNOWN.th}` },
    ];
    for (const bc of broken) {
      const r = await runCase(browser, bc.q);
      const rows = checks(r.sum, r.t);
      const caught = rows.some((x) => !x.pass);
      printChecks(bc.label, rows);
      console.log(caught ? '→ 腳本正確判失敗' : '→ 錯誤：腳本未判失敗');
      if (!caught) ok = false;
    }
  } catch (e) {
    console.error('自測執行失敗：' + (e && e.stack || e));
    ok = false;
  } finally {
    await browser.close();
  }
  console.log('\n自測總結：' + (ok ? 'PASS' : 'FAIL'));
  process.exitCode = ok ? 0 : 1;
})();
