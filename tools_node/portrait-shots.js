#!/usr/bin/env node
// 直屏／橫屏截圖與橫屏逐像素比對（驗證用，不進玩家流程）。
// 注意：正式建置的類別名稱已被壓縮成單字母，各畫面開法靠方法名鴨子型別，失敗會記在 report.md（尚未全部實跑驗證）。
// 用法：node tools_node/portrait-shots.js --build <web-desktop 目錄> --out <輸出資料夾> [--baseline <改前 web-desktop 目錄>] [--only a,b] [--chrome <chrome.exe>]
//   --nonfirst <save.json> 可選：非首年存檔，會在開頁前寫進 localStorage（key 預設 3klife-save，可用 --savekey 改）
// 產出：<out>/<name>-portrait.png（480x1038）、<out>/<name>-landscape.png（1038x480）、有 --baseline 時加 <name>-landscape-base.png 與 diff 報告 report.md
// 每個畫面開法失敗只記錄、不中斷（report.md 標「開法失敗」）。需要 puppeteer-core、pngjs、pixelmatch（專案已裝）。
'use strict';
const fs = require('fs'); const path = require('path'); const http = require('http');
const puppeteer = require('puppeteer-core'); const { PNG } = require('pngjs'); const pixelmatch = require('pixelmatch');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const BUILD = arg('build'); const OUT = arg('out', 'portrait-shots-out'); const BASE = arg('baseline');
const CHROME = arg('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const ONLY = (arg('only', '') || '').split(',').filter(Boolean);
const NONFIRST = arg('nonfirst'); const SAVEKEY = arg('savekey', '3klife-save');
if (!BUILD) { console.error('缺 --build'); process.exit(2); }
const PORTRAIT = { width: 480, height: 1038 }; const LANDSCAPE = { width: 1038, height: 480 };
// 在 LobbyScene 元件上呼叫方法（私有方法也可，這是驗證用）；找不到就丟錯
const callScene = (m, ...a) => `(async()=>{const sc=cc.director.getScene();let comp=null;const walk=n=>{for(const c of n.components){if(typeof c._mountLeadSelect==='function'&&typeof c.onClickGeneralList==='function'){comp=c;}}n.children.forEach(walk)};walk(sc);if(!comp)throw new Error('找不到 LobbyScene');await comp.${m}(${a.map(x => JSON.stringify(x)).join(',')});return 'ok'})()`;
const setHost = (name) => `(()=>{const f=(n)=>n.name==='${name}'?n:n.children.map(f).find(Boolean);const h=f(cc.director.getScene());if(!h)throw new Error('找不到 ${name}');h.active=true;return 'ok'})()`;
const SHOTS = [
  { name: 'lobby-firstyear', open: null },
  { name: 'lobby-nonfirst', open: null, nonfirst: true },
  { name: 'sortie-setup', open: callScene('_openSortieSetup') },
  { name: 'roster', open: callScene('onClickGeneralList') },
  { name: 'mission-detail', open: callScene('_mountLobbyMissionDetailDialogPanel') + ';' + setHost('LobbyMissionDetailDialogComposite') },
  { name: 'lead-select', open: callScene('_mountLeadSelect') + ';' + setHost('LeadSelectHost') },
  { name: 'leaderboard', open: callScene('_mountLobbyLeaderboardPanel') + ';' + setHost('LobbyLeaderboardComposite') },
  { name: 'deck-select', open: callScene('_mountDeckSelect') + ';' + setHost('DeckSelectHost') },
];
function serve(dir) {
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css', '.wasm': 'application/wasm' };
  return new Promise((res) => { const s = http.createServer((q, r) => { let rel = decodeURIComponent(q.url.split('?')[0]); if (rel === '/') rel = '/index.html'; const p = path.join(dir, rel); fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); } }); }).listen(0, () => res(s)); });
}
// 走完開場到大廳：每輪對目前啟用的按鈕節點依序 emit('click')（名稱不分大小寫），直到大廳殿內主機出現
const INTRO = ['btnintronext', 'btncloseopeningletter', 'btndestinyroll', 'btndestinyconfirm', 'btnframe0', 'btnshowcasenext', 'btnnexttutorial'];
async function walkIntro(page) {
  for (let i = 0; i < 60; i++) {
    const st = await page.evaluate((names) => {
      const sc = cc.director.getScene(); if (!sc) return 'none';
      const find = (n, f) => { if (!n.activeInHierarchy) return null; if (f(n)) return n; for (const c of n.children) { const r = find(c, f); if (r) return r; } return null; };
      if (sc.name === 'LobbyScene' && find(sc, n => n.name === 'LobbyHallHost' || n.name === 'LobbyMainHost')) return 'lobby';
      for (const nm of names) { const n = find(sc, x => x.name.toLowerCase() === nm); if (n) { const b = n.getComponent(cc.Button); if (b) { n.emit('click', b); return 'click:' + nm; } } }
      { const ok = (n) => { if (!n.activeInHierarchy) return null; const b = n.getComponent(cc.Button); if (b && b.interactable && n.getComponentsInChildren(cc.Label).some(l => /全部收下|^確定$|確定 ·|跳過|下一步|開始遊戲|進入/.test(l.string || ''))) return n; for (const c of n.children) { const r = ok(c); if (r) return r; } return null; }; const t = ok(sc); if (t) { t.emit('click', t.getComponent(cc.Button)); return 'click:text'; } }
      if (sc.name === 'LoginScene') { try { cc.director.loadScene('LobbyScene'); } catch (e) { } }
      return 'wait:' + sc.name;
    }, INTRO).catch(() => 'err');
    if (st === 'lobby') {
      // 還有「點擊畫面繼續」的武將登場／教學遮罩時，用真滑鼠點畫面中央直到消失
      for (let k = 0; k < 25; k++) {
        const wait = await page.evaluate(() => { const f = (n) => { if (!n.activeInHierarchy) return false; const l = n.getComponent(cc.Label); if (l && /點擊畫面繼續|點擊繼續|Tap to continue/.test(l.string || '')) return true; return n.children.some(f); }; return f(cc.director.getScene()); }).catch(() => false);
        if (!wait) break;
        const vp = page.viewport(); await page.mouse.click(vp.width / 2, vp.height / 2); await sleep(1500);
      }
      await sleep(3000);
      // 進大廳補出的一次性季事件小卡（TOUCH_END 節點）：逐張收起，免得蓋住要截的畫面
      for (let k = 0; k < 4; k++) {
        const hit = await page.evaluate(() => { const f = (n) => !n.activeInHierarchy ? null : n.name === 'btnStoryOptionA' ? n : n.children.map(f).find(Boolean); const b = f(cc.director.getScene()); if (b) b.emit(cc.Node.EventType.TOUCH_END); return !!b; }).catch(() => false);
        if (!hit) break;
        await sleep(1000);
      }
      return;
    }
    await sleep(st.startsWith('click') ? 1200 : 2500);
  }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function shootAll(browser, buildDir, tag, orient, size) {
  const server = await serve(buildDir); const port = server.address().port; const results = {};
  for (const s of SHOTS.filter(x => !ONLY.length || ONLY.includes(x.name))) {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 200)));
    try {
      await page.setViewport({ ...size, deviceScaleFactor: 1 });
      if (s.nonfirst && NONFIRST) await page.evaluateOnNewDocument((k, v) => localStorage.setItem(k, v), SAVEKEY, fs.readFileSync(NONFIRST, 'utf8'));
      await page.goto(`http://127.0.0.1:${port}/index.html${orient === 'portrait' ? '?orient=portrait' : ''}`, { waitUntil: 'load', timeout: 120000 });
      await walkIntro(page);
      let status = '';
      if (s.nonfirst && !NONFIRST) status = '略過（未給 --nonfirst 存檔）';
      else if (s.open) { try { await page.evaluate(s.open); await sleep(2500); } catch (e) { status = '開法失敗：' + String(e.message).slice(0, 120); } }
      const file = path.join(OUT, `${s.name}-${orient}${tag}.png`); await page.screenshot({ path: file });
      results[s.name] = { file, status, errs };
    } catch (e) { results[s.name] = { file: null, status: '失敗：' + String(e.message).slice(0, 120), errs }; }
    await ctx.close();
  }
  server.close(); return results;
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  const lines = ['# 直屏／橫屏截圖報告', '', `build=${BUILD}${BASE ? ` baseline=${BASE}` : ''}`, '', '| 畫面 | 直屏 | 橫屏 | 橫屏與改前差異像素 | 備註 |', '|---|---|---|---|---|'];
  const P = await shootAll(browser, BUILD, '', 'portrait', PORTRAIT);
  const L = await shootAll(browser, BUILD, '', 'landscape', LANDSCAPE);
  const B = BASE ? await shootAll(browser, BASE, '-base', 'landscape', LANDSCAPE) : {};
  for (const s of SHOTS.filter(x => !ONLY.length || ONLY.includes(x.name))) {
    let diff = '-';
    if (BASE && L[s.name]?.file && B[s.name]?.file) {
      const a = PNG.sync.read(fs.readFileSync(L[s.name].file)); const b = PNG.sync.read(fs.readFileSync(B[s.name].file));
      if (a.width !== b.width || a.height !== b.height) diff = '尺寸不同'; else { const d = new PNG({ width: a.width, height: a.height }); const n = pixelmatch(a.data, b.data, d.data, a.width, a.height, { threshold: 0 }); diff = String(n); if (n) fs.writeFileSync(path.join(OUT, `${s.name}-landscape-diff.png`), PNG.sync.write(d)); }
    }
    const note = [P[s.name]?.status, L[s.name]?.status, ...(P[s.name]?.errs || []).slice(0, 2)].filter(Boolean).join('；');
    lines.push(`| ${s.name} | ${P[s.name]?.file ? 'ok' : '無'} | ${L[s.name]?.file ? 'ok' : '無'} | ${diff} | ${note} |`);
  }
  fs.writeFileSync(path.join(OUT, 'report.md'), lines.join('\n') + '\n'); console.log(lines.join('\n'));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
