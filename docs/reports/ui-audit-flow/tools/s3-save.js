'use strict';
// s3-save.js: v65 zh-TW 標題 → 第 3 季（秋），固定 userDataDir 保存，重開驗證。
// Usage: node s3-save.js [--probe-advance]
//   --probe-advance: 重開後額外點一次「推進一季」驗證續玩（會改動存檔，預設關閉）。
// Exit: 0 = 第 3 季確認且重開回到大廳；1 = 失敗（看 s3-popups.json 的 result）。
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const L = require('/tmp/claude-0/s/016821230907/scratchpad/ui-walk/ui-walk-lib.js');

const SCR = '/tmp/claude-0/s/016821230907/scratchpad';
const HERE = path.join(SCR, 'walk-scripts');
const PROFILE = path.join(SCR, 'profile-s3');
const SHOTS = path.join(HERE, 's3-shots');
const LOG = path.join(HERE, 's3-popups.json');
const URL = 'http://127.0.0.1:8782/index.html?lang=zh-TW';
const MAX_ADV = 25;
const PROBE = process.argv.includes('--probe-advance');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REC = { started: new Date().toISOString(), profile: PROFILE, mode: null, opening: [], advances: [], popups: [], steps: [], result: {} };
const save = () => fs.writeFileSync(LOG, JSON.stringify(REC, null, 1));
const step = (o) => { REC.steps.push({ t: new Date().toISOString(), ...o }); save(); };
const safe = (t) => String(t).replace(/[^\w\u4e00-\u9fff]/g, '_').slice(0, 30);

let seq = 0;
async function shot(page, label) {
  seq++;
  const f = path.join(SHOTS, String(seq).padStart(3, '0') + '-' + safe(label) + '.png');
  fs.writeFileSync(f, await page.screenshot({ type: 'png' }));
  return f;
}

const vis = (s) => s.items.filter((i) => i.visible);
const hasText = (s, t) => vis(s).some((i) => i.text.includes(t));

// 按鈕查找：exact 為全字相等（trim 後）；非 exact 為包含。永不挑「重看」。
function findBtn(s, t, exact) {
  const c = vis(s).filter((i) => i.clickable && (exact ? i.text.trim() === t : i.text.includes(t)) && !i.text.includes('重看'));
  c.sort((a, b) => (a.text.trim() === t ? 0 : 1) - (b.text.trim() === t ? 0 : 1));
  return c[0] || null;
}

async function waitFor(page, pred, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await L.snapshot(page);
    const r = pred(s);
    if (r) return { s, r };
    await sleep(200);
  }
  return null;
}

async function clickAt(page, x, y) {
  await page.mouse.move(x, y);
  await sleep(100);
  await page.mouse.down();
  await sleep(80);
  await page.mouse.up();
}

// 彈窗表：依序判斷（上層先）。maxTaps 為同一彈窗最多點次數，超過即卡住。
const POP = [
  { key: '【開設講堂】', btn: '暫緩', exact: false, maxTaps: 5, note: '先截圖再暫緩' },
  { key: '【預修水利】', btn: '暫緩', exact: false, maxTaps: 5, note: '先截圖再暫緩' },
  { key: '郭嘉・預修水利', btn: '暫緩', exact: false, maxTaps: 5, note: '先截圖再暫緩' },
  { key: '這一季發生的事', btn: '完成', exact: true, maxTaps: 5, note: '完成，不是重看' },
  { key: '春天過去了', btn: '收下', exact: true, maxTaps: 5, note: '可能要點 3 下' },
  { key: '每日補給', anywhere: true, maxTaps: 5, note: '點畫面任何地方收下（點畫面中央）' },
  { key: '春末相遇', btn: '走，一起逛逛', exact: false, maxTaps: 5 },
  { key: '商隊抵達', btn: '稍後再說', exact: true, maxTaps: 5, note: '商隊會被砍，照常點' },
];
const counts = {};

async function clearPopups(page, tag) {
  let quiet = 0;
  for (let guard = 0; guard < 60; guard++) {
    const s = await L.snapshot(page);
    const pres = POP.filter((p) => hasText(s, p.key));
    if (!pres.length) {
      quiet++;
      if (quiet >= 2) { for (const k of Object.keys(counts)) delete counts[k]; return { cleared: true }; }
      await sleep(1500);
      continue;
    }
    quiet = 0;
    const p = pres[0];
    const n = counts[p.key] || 0;
    if (n >= p.maxTaps) {
      const f = await shot(page, 'stuck-' + p.key);
      REC.popups.push({ tag, key: p.key, result: 'stuck', taps: n, shot: f });
      save();
      return { cleared: false, stuck: p.key, shot: f };
    }
    const f = await shot(page, 'popup-' + p.key + '-' + (n + 1));
    if (p.anywhere) {
      const c = s.canvas;
      await clickAt(page, c.left + c.width / 2, c.top + c.height / 2);
    } else {
      const w = await waitFor(page, (s2) => findBtn(s2, p.btn, p.exact), 4000);
      if (!w) {
        REC.popups.push({ tag, key: p.key, result: 'button-not-found', want: p.btn, shot: f });
        save();
        return { cleared: false, stuck: p.key, note: '找不到按鈕 ' + p.btn };
      }
      await clickAt(page, w.r.screen.x, w.r.screen.y);
    }
    counts[p.key] = n + 1;
    await sleep(1200);
    const after = await L.snapshot(page);
    REC.popups.push({ tag, key: p.key, btn: p.anywhere ? '(畫面中央)' : p.btn, n: n + 1, shot: f, stillVisible: hasText(after, p.key), at: new Date().toISOString() });
    save();
  }
  return { cleared: false, stuck: 'guard' };
}

async function tapBtn(page, text, timeout) {
  const w = await waitFor(page, (s) => findBtn(s, text), timeout || 30000);
  if (!w) { step({ step: 'tap', text, ok: false, note: '找不到可按按鈕' }); return { ok: false }; }
  const f = await shot(page, 'tap-' + text);
  await clickAt(page, w.r.screen.x, w.r.screen.y);
  await sleep(1500);
  step({ step: 'tap', text, ok: true, node: w.r.path, screen: w.r.screen, shot: f });
  return { ok: true };
}

// 季節判定：頂部文字為「第 N 年 M 季 · 晝/夜」。第 3 季（秋）= 「3 季」（或含「秋」）。
function seasonInfo(s) {
  const years = vis(s).filter((i) => /第\s*\d+\s*年/.test(i.text)).map((i) => i.text.trim());
  const seasons = vis(s).filter((i) => i.text.length <= 20 && /第\s*\d+\s*年|\d\s*季|[春夏秋冬]/.test(i.text)).map((i) => i.text.trim());
  const reached = years.some((t) => /(?<!\d)3\s*季|秋/.test(t));
  return { seasons, years, reached };
}

const OPEN = ['開始遊戲', '略過', '推開大門', '豫州', '就在豫州落腳', '就說是士族子弟', '開始第一年', '知道了'];

function launch() {
  return chromium.launchPersistentContext(PROFILE, { executablePath: L.EXEC, headless: true, args: ['--no-sandbox'], viewport: L.VIEW });
}

function dirStat(dir) {
  let bytes = 0; let files = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) { bytes += fs.statSync(p).size; files++; }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { bytes, files };
}

async function openPage(ctx) {
  const page = ctx.pages()[0] || (await ctx.newPage());
  return page;
}

(async () => {
  fs.mkdirSync(HERE, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  REC.mode = fs.existsSync(PROFILE) ? 'existing-profile(保留)' : 'fresh';
  REC.probeAdvance = PROBE;
  const errs = [];
  let ctx = null;
  try {
    // ---- 1) 第一次：標題 → 第 3 季 ----
    ctx = await launch();
    const page = await openPage(ctx);
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await page.goto(URL, { waitUntil: 'load' });
    await page.evaluate(L.pageAcquireEngine);
    await page.waitForFunction(() => window.__uiwCC && window.__uiwCC.director && window.__uiwCC.director.getScene(), null, { timeout: L.ENGINE_TIMEOUT_MS, polling: 250 });

    const start = await waitFor(page, (s) => (hasText(s, '推進一季') ? 'lobby' : hasText(s, '開始遊戲') ? 'title' : null), 60000);
    if (!start) throw new Error('啟動後 60 秒內既非標題也非大廳');
    REC.startState = start.r;
    if (start.r === 'title') {
      // 標題「開始遊戲」：有存檔直接進大廳（續玩）；無存檔才進開場鏈。
      const t1 = await tapBtn(page, '開始遊戲');
      REC.opening.push({ t: '開始遊戲', ok: t1.ok });
      if (!t1.ok) throw new Error('標題找不到「開始遊戲」');
      const nx = await waitFor(page, (s) => (hasText(s, '推進一季') ? 'lobby' : hasText(s, '略過') ? 'intro' : null), 30000);
      if (!nx) throw new Error('點開始遊戲後 30 秒內既非大廳也非開場');
      if (nx.r === 'lobby') {
        REC.opening.push({ skipped: '存檔續玩，直接進大廳，不走開場' });
      } else {
        for (const t of OPEN.slice(1)) {
          const r = await tapBtn(page, t);
          REC.opening.push({ t, ok: r.ok });
          if (!r.ok) throw new Error('開場鏈失敗：' + t);
        }
        const lb = await waitFor(page, (s) => hasText(s, '推進一季'), 30000);
        if (!lb) throw new Error('開場後 30 秒內沒看到大廳');
      }
    } else {
      REC.opening.push({ skipped: '已在大廳，不走開場' });
    }

    let adv = 0;
    let reached = false;
    for (;;) {
      const c = await clearPopups(page, 'adv' + adv);
      if (!c.cleared) throw new Error('彈窗卡住：' + c.stuck + (c.note ? '（' + c.note + '）' : ''));
      const s = await L.snapshot(page);
      const info = seasonInfo(s);
      REC.advances.push({ adv, seasons: info.seasons, years: info.years, reached: info.reached });
      save();
      if (info.reached) { reached = true; break; }
      if (adv >= MAX_ADV) throw new Error('已達 25 步上限，仍未到第 3 季');
      const w = await waitFor(page, (s2) => findBtn(s2, '推進一季', true), 15000);
      if (!w) throw new Error('找不到「推進一季」按鈕');
      await clickAt(page, w.r.screen.x, w.r.screen.y);
      adv++;
      step({ step: 'advance', n: adv });
      await sleep(2500);
    }

    const sFinal = await L.snapshot(page);
    const info = seasonInfo(sFinal);
    REC.result.season3 = { reached, years: info.years, seasons: info.seasons, shot: await shot(page, 'season3-confirm') };
    await sleep(3000); // 等存檔
    await ctx.close();
    ctx = null;
    REC.result.profileStat = dirStat(PROFILE);
    REC.result.profileTop = fs.readdirSync(PROFILE).map((n) => {
      const p = path.join(PROFILE, n);
      return { name: n, bytes: fs.statSync(p).isDirectory() ? dirStat(p).bytes : fs.statSync(p).size, dir: fs.statSync(p).isDirectory() };
    });
    save();

    // ---- 2) 重開：同一 userDataDir，不走開場 ----
    ctx = await launch();
    const page2 = await openPage(ctx);
    page2.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await page2.goto(URL, { waitUntil: 'load' });
    await page2.evaluate(L.pageAcquireEngine);
    await page2.waitForFunction(() => window.__uiwCC && window.__uiwCC.director && window.__uiwCC.director.getScene(), null, { timeout: L.ENGINE_TIMEOUT_MS, polling: 250 });
    const st2 = await waitFor(page2, (s) => (hasText(s, '推進一季') ? 'lobby' : hasText(s, '開始遊戲') ? 'title' : null), 60000);
    if (!st2) throw new Error('重開 60 秒內既非標題也非大廳');
    if (st2.r === 'title') {
      const t2 = await tapBtn(page2, '開始遊戲');
      if (!t2.ok) throw new Error('重開標題找不到「開始遊戲」');
      const nx2 = await waitFor(page2, (s) => (hasText(s, '推進一季') ? 'lobby' : hasText(s, '略過') ? 'intro' : null), 30000);
      if (!nx2 || nx2.r !== 'lobby') {
        REC.result.reopen = { state: nx2 ? nx2.r : 'timeout', note: '未保存：點開始遊戲後進入開場，未硬改', shot: await shot(page2, 'reopen-intro') };
        throw new Error('重開進入開場，未保存');
      }
    }
    await sleep(2000);
    const s2 = await L.snapshot(page2);
    const info2 = seasonInfo(s2);
    const popsNow = POP.map((p) => p.key).filter((k) => hasText(s2, k));
    REC.result.reopen = { state: 'lobby', seasons: info2.seasons, years: info2.years, reached3: info2.reached, popupsVisibleNotHandled: popsNow, shot: await shot(page2, 'reopen-lobby'), texts: vis(s2).map((i) => i.text).slice(0, 80) };
    save();

    if (PROBE) {
      const c = await clearPopups(page2, 'probe');
      if (!c.cleared) throw new Error('續玩探測：彈窗卡住 ' + c.stuck);
      const w = await waitFor(page2, (s3) => findBtn(s3, '推進一季', true), 15000);
      if (!w) throw new Error('續玩探測：找不到推進一季');
      await clickAt(page2, w.r.screen.x, w.r.screen.y);
      await sleep(3000);
      await clearPopups(page2, 'probe-after');
      const s4 = await L.snapshot(page2);
      REC.result.probe = { seasonsAfter: seasonInfo(s4).seasons, shot: await shot(page2, 'probe-after') };
    }
    REC.result.ok = reached && info2.reached;
    await ctx.close();
    ctx = null;
  } catch (e) {
    REC.result.ok = false;
    REC.result.stop = String(e && e.message ? e.message : e).slice(0, 400);
  } finally {
    if (ctx) { try { await ctx.close(); } catch (_) { /* 已關 */ } }
    REC.errs = errs.slice(0, 10);
    REC.finished = new Date().toISOString();
    save();
    console.log(JSON.stringify({ ok: REC.result.ok, stop: REC.result.stop || null, season3: REC.result.season3 && REC.result.season3.seasons, reopenState: REC.result.reopen && REC.result.reopen.state, reopenSeasons: REC.result.reopen && REC.result.reopen.seasons, log: LOG, profile: PROFILE }, null, 2));
    process.exitCode = REC.result.ok ? 0 : 1;
  }
})();
