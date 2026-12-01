#!/usr/bin/env node
/**
 * battle-button-hit-regression.js — 戰場按鈕「畫面位置 vs 命中位置」真滑鼠回歸
 *
 * 用途：防止「UI 繪製位置與命中框錯位」再次漏過（根因：棋盤相機視口縮短後，UI 繪製上移 84～112px，
 *       命中框不動；單元測試與既有 QA 都沒抓到）。
 *
 * 每個解析度（預設 1920x1080、1691x943、1440x1080）執行：
 *   1. 起一個本機靜態伺服器（只服務 build 目錄，埠自動挑，不用 7456），以 ?qaBattle=1 真玩家路徑進戰場
 *      （注入 enter-battle.js，輪詢 window.__enterBattle）。
 *   2. 逐一找出戰場按鈕的文字節點（可見者），算出：
 *      - 畫面中心（visual）：文字節點在渲染相機下的螢幕位置（camera.worldToScreen，即 GPU 實際繪製處）
 *      - 命中中心（hit）：往上找第一個有 TOUCH_END 監聽或 cc.Button 的節點，其世界矩形中心映射到螢幕的位置
 *      差距 > threshold（預設 8px）即失敗。
 *   3. 用 page.mouse 真滑鼠點畫面中心，於場景根節點掛 TOUCH_END 監看，確認事件的實際目標是該按鈕（或其子節點）。
 *   4. 輸出 JSON 報告與截圖到 --out 目錄；任一失敗 exit 1。
 *
 * 用法：
 *   node tools_node/battle-qa/battle-button-hit-regression.js
 *   node tools_node/battle-qa/battle-button-hit-regression.js --build build/web-desktop --out D:/qa/btn-hit
 *   node tools_node/battle-qa/battle-button-hit-regression.js --url http://127.0.0.1:7460/index.html   （已在跑的預覽，跳過靜態伺服器）
 *
 * 參數：
 *   --build <目錄>        建置輸出目錄（預設 <repo>/build/web-desktop）
 *   --url <網址>          指定現成的預覽網址（給了就不起靜態伺服器）
 *   --sizes <WxH,...>     解析度清單（預設 1920x1080,1691x943,1440x1080）
 *   --threshold <px>      容許差距（預設 8）
 *   --out <目錄>          報告與截圖輸出（預設系統暫存下 battle-btn-hit-<時間戳>）
 *   --chrome <路徑>       Chrome 執行檔（預設環境變數 BATTLE_QA_CHROME，再退回 C:/Program Files/Google/Chrome/Application/chrome.exe）
 *
 * 注意：唯讀操作執行中的遊戲，不修改遊戲程式與資產。勝利窗的「再戰／返回」只有打完一場才會出現，
 *       本腳本不自動打完整場，故該兩顆在報告中標為 skipped（見 --win-flow 待辦）。
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer-core');

const REPO = path.resolve(__dirname, '..', '..');
const ENTER_JS = path.join(__dirname, 'enter-battle.js');
const BUTTON_LABELS = ['結束回合', '計謀', '出陣', '發動', '自動', '加速', '戰報', '設定', '委任', '退出'];
const WIN_LABELS = ['再戰', '返回'];
// 無文字標籤的圖示鈕：文字對應不到時改用宿主節點名稱
const FALLBACK_HOSTS = { 發動: 'UltimateBtn' };
const DEFAULT_SIZES = '1920x1080,1691x943,1440x1080';

function parseArgs(argv) {
  const o = { build: path.join(REPO, 'build', 'web-desktop'), url: '', sizes: DEFAULT_SIZES, threshold: 8, out: '', chrome: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === '--build') o.build = path.resolve(v());
    else if (k === '--url') o.url = v();
    else if (k === '--sizes') o.sizes = v();
    else if (k === '--threshold') o.threshold = Number(v());
    else if (k === '--out') o.out = path.resolve(v());
    else if (k === '--chrome') o.chrome = v();
    else throw new Error(`未知參數：${k}`);
  }
  if (!o.out) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    o.out = path.join(os.tmpdir(), `battle-btn-hit-${stamp}`);
  }
  o.chrome = o.chrome || process.env.BATTLE_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  o.sizeList = o.sizes.split(',').map((s) => {
    const m = /^(\d+)x(\d+)$/.exec(s.trim());
    if (!m) throw new Error(`解析度格式錯誤：${s}`);
    return { w: Number(m[1]), h: Number(m[2]) };
  });
  return o;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.css': 'text/css',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.bin': 'application/octet-stream',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.atlas': 'text/plain', '.skel': 'application/octet-stream',
};

// 只服務 build 目錄；路徑穿越一律 404
function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const file = path.resolve(rootDir, rel);
    if (!file.startsWith(path.resolve(rootDir) + path.sep) && file !== path.resolve(rootDir)) {
      res.writeHead(404).end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

// 在頁面內執行：量測按鈕的螢幕中心（畫面 vs 命中）。回傳陣列，每顆一筆。
function measureInPage(labels, fallbackNames) {
  const g = window;
  const scene = cc.director.getScene();
  if (!scene) return { error: 'no scene' };
  const visibleChain = (n) => { for (let p = n; p; p = p.parent) { if (!p.active) return false; } return true; };
  const walkAll = (n, out) => { out.push(n); for (const c of n.children) walkAll(c, out); return out; };
  const all = walkAll(scene, []);
  const textOf = (n) => {
    for (const c of n.components || []) { if (typeof c.string === 'string') return c.string.trim(); }
    return null;
  };
  const canvasEl = document.getElementById('GameCanvas') || document.querySelector('canvas');
  const rect = canvasEl.getBoundingClientRect();
  const vs = cc.view.getVisibleSize();
  // 設計解析度世界座標 → 頁面 CSS 座標（與 enter-battle.js 的 toClient 同一假設，也就是引擎觸控的映射）
  const worldToHitClient = (wx, wy) => [rect.left + wx / vs.width * rect.width, rect.top + (1 - wy / vs.height) * rect.height];
  // 渲染相機：挑出會畫 UI 的相機，用它的投影得到「實際繪製處」
  const cams = all.map((n) => n.getComponent(cc.Camera)).filter(Boolean);
  const uiCam = cams.find((c) => (c.visibility & cc.Layers.Enum.UI_2D) !== 0) || cams[0];
  const projector = uiCam ? (typeof uiCam.worldToScreen === 'function' ? uiCam : uiCam.camera) : null;
  const canvasPx = { w: g.game?.canvas?.width || canvasEl.width, h: g.game?.canvas?.height || canvasEl.height };
  // 渲染相機投影：GPU 實際畫出的位置（螢幕座標原點左下、單位為畫布像素）
  const worldToDrawClient = (wx, wy) => {
    const out = new cc.Vec3();
    projector.worldToScreen(out, new cc.Vec3(wx, wy, 0));
    return [rect.left + out.x / canvasPx.w * rect.width, rect.top + (1 - out.y / canvasPx.h) * rect.height];
  };
  // 節點的 UI 變換元件（此建置 getComponent(cc.UITransform) 取不到，改找有 getBoundingBoxToWorld 的元件）
  const uiComp = (n) => n.components.find((c) => typeof c.getBoundingBoxToWorld === 'function') || null;
  const bboxCenter = (n) => {
    const ui = uiComp(n);
    if (!ui) return null;
    const b = ui.getBoundingBoxToWorld();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const isHitNode = (n) => {
    if (n.getComponent(cc.Button)) return true;
    return n.hasEventListener(cc.Node.EventType.TOUCH_END) || n.hasEventListener(cc.Node.EventType.TOUCH_START);
  };
  const results = [];
  for (const label of labels) {
    const labelNodes = all.filter((n) => textOf(n) === label && visibleChain(n));
    if (!labelNodes.length && fallbackNames[label]) {
      // 無文字的圖示鈕：直接以宿主節點名稱定位
      const host = all.find((n) => n.name === fallbackNames[label] && visibleChain(n) && isHitNode(n)) || null;
      const hc = host ? bboxCenter(host) : null;
      results.push({
        label, found: true, hitNodeUuid: host ? host.uuid : null, hitNodeName: host ? host.name : null,
        visualClient: hc && projector ? worldToDrawClient(hc[0], hc[1]) : null,
        hitClient: hc ? worldToHitClient(hc[0], hc[1]) : null,
        diffPx: null,
      });
      if (results[results.length - 1].visualClient && results[results.length - 1].hitClient) {
        const r = results[results.length - 1];
        r.diffPx = Math.hypot(r.visualClient[0] - r.hitClient[0], r.visualClient[1] - r.hitClient[1]);
      }
      continue;
    }
    if (!labelNodes.length) { results.push({ label, found: false }); continue; }
    const ln = labelNodes[labelNodes.length - 1];
    // 命中宿主：先往上找有 Button／TOUCH 監聽的祖先；找不到時（文字是兄弟節點）用名稱對應 XxxLabel → XxxBtn
    let hit = null;
    for (let p = ln; p; p = p.parent) { if (isHitNode(p)) { hit = p; break; } }
    if (!hit) {
      const want = ln.name.replace(/Label$/, 'Btn');
      hit = all.find((n) => n.name === want && visibleChain(n) && isHitNode(n)) || null;
    }
    // 畫面中心：宿主節點自己的繪製範圍（按鈕底板）在渲染相機下的位置；命中中心：同一範圍經引擎觸控映射的位置
    const hitCenter = hit ? bboxCenter(hit) : null;
    const visClient = hitCenter && projector ? worldToDrawClient(hitCenter[0], hitCenter[1]) : null;
    const hitClient = hitCenter ? worldToHitClient(hitCenter[0], hitCenter[1]) : null;
    results.push({
      label, found: true,
      hitNodeUuid: hit ? hit.uuid : null,
      hitNodeName: hit ? hit.name : null,
      visualClient: visClient,
      hitClient,
      diffPx: visClient && hitClient ? Math.hypot(visClient[0] - hitClient[0], visClient[1] - hitClient[1]) : null,
    });
  }
  return { results, cameraFound: !!uiCam, canvasPx, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
}

// 在頁面內掛觸控監看（不替換原有處理，只多一個監聽）；記錄事件實際落在哪個節點
function installTouchSpy() {
  const scene = cc.director.getScene();
  window.__btnHitSpy = [];
  if (!window.__btnHitSpyInstalled) {
    scene.on(cc.Node.EventType.TOUCH_END, (e) => {
      const t = e.target;
      window.__btnHitSpy.push({ uuid: t ? t.uuid : null, name: t ? t.name : null, chain: (() => { const ids = []; for (let p = t; p; p = p.parent) ids.push(p.uuid); return ids; })() });
    });
    window.__btnHitSpyInstalled = true;
  }
  return true;
}

async function runSize(browser, base, opt, size, shotDir) {
  const page = await browser.newPage();
  const report = { size: `${size.w}x${size.h}`, buttons: [], pass: true };
  try {
    await page.setViewport({ width: size.w, height: size.h, deviceScaleFactor: 1 });
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.goto(`${base}/index.html?qaBattle=1`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => typeof cc !== 'undefined' && cc.director && cc.director.getScene && cc.director.getScene(), { timeout: 240000 });
    await page.addScriptTag({ content: fs.readFileSync(ENTER_JS, 'utf8') });
    await page.waitForFunction(() => window.__enterBattle && window.__enterBattle !== 'running', { timeout: 150000, polling: 1000 });
    const enter = await page.evaluate(() => window.__enterBattle);
    report.enter = typeof enter === 'string' ? enter.slice(0, 200) : enter;
    await new Promise((r) => setTimeout(r, 1500));
    await page.evaluate(installTouchSpy);

    const meas = await page.evaluate(measureInPage, BUTTON_LABELS.concat(WIN_LABELS), FALLBACK_HOSTS);
    report.cameraFound = meas.cameraFound;
    report.canvasRect = meas.rect;
    for (const m of meas.results || []) {
      const row = { label: m.label, found: m.found };
      if (!m.found) {
        // 勝利窗按鈕只有打完一場才會出現
        row.status = WIN_LABELS.includes(m.label) ? 'skipped (勝利窗未出現)' : 'missing';
        if (row.status === 'missing') report.pass = false;
        report.buttons.push(row);
        continue;
      }
      Object.assign(row, { hitNode: m.hitNodeName, visualClient: m.visualClient, hitClient: m.hitClient, diffPx: m.diffPx });
      row.geometryPass = m.hitClient && m.visualClient && m.diffPx <= opt.threshold;
      if (!m.hitClient) row.reason = '找不到命中節點';
      // 真滑鼠點畫面中心
      const clickAt = m.visualClient;
      row.clickAt = clickAt;
      await page.evaluate(() => { window.__btnHitSpy = []; });
      if (clickAt) {
        await page.mouse.move(clickAt[0], clickAt[1]);
        await page.mouse.down();
        await page.mouse.up();
        await new Promise((r) => setTimeout(r, 400));
      }
      const spy = await page.evaluate(() => window.__btnHitSpy.slice());
      const hitFired = spy.some((s) => m.hitNodeUuid && s.chain && s.chain.includes(m.hitNodeUuid));
      row.handlerFired = hitFired;
      row.touchTarget = spy.length ? spy[spy.length - 1].name : null;
      row.clickPass = !!hitFired;
      row.pass = row.geometryPass && row.clickPass;
      if (!row.pass) report.pass = false;
      report.buttons.push(row);
      // 點擊可能開啟面板；回到戰場前不再量測其他按鈕以外的狀態
    }
    if (pageErrors.length) report.pageErrors = pageErrors.slice(0, 10);
    const shot = path.join(shotDir, `btn-hit-${size.w}x${size.h}.png`);
    await page.screenshot({ path: shot });
    report.screenshot = shot;
  } catch (e) {
    report.pass = false;
    report.error = String(e && e.message ? e.message : e);
  } finally {
    await page.close().catch(() => {});
  }
  return report;
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opt.out, { recursive: true });
  let base = opt.url ? opt.url.replace(/\/index\.html$/, '').replace(/\/$/, '') : '';
  let stop = null;
  if (!opt.url) {
    if (!fs.existsSync(path.join(opt.build, 'index.html'))) {
      throw new Error(`找不到建置輸出：${path.join(opt.build, 'index.html')}（先建置或用 --build 指定）`);
    }
    const s = await startStaticServer(opt.build);
    base = s.base;
    stop = () => new Promise((r) => s.server.close(r));
  }
  const browser = await puppeteer.launch({
    executablePath: opt.chrome,
    headless: 'new',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const full = { generatedAt: new Date().toISOString(), base, threshold: opt.threshold, sizes: [], pass: true };
  try {
    for (const size of opt.sizeList) {
      const r = await runSize(browser, base, opt, size, opt.out);
      full.sizes.push(r);
      if (!r.pass) full.pass = false;
      console.log(`[${r.size}] ${r.pass ? 'PASS' : 'FAIL'}${r.error ? ' ' + r.error : ''}`);
    }
  } finally {
    await browser.close().catch(() => {});
    if (stop) await stop();
  }
  const reportPath = path.join(opt.out, 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify(full, null, 2), 'utf8');
  console.log(`報告：${reportPath}`);
  console.log(full.pass ? 'RESULT: PASS' : 'RESULT: FAIL');
  process.exitCode = full.pass ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
