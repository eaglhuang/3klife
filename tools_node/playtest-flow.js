#!/usr/bin/env node
'use strict';
/**
 * playtest-flow.js：發版前無頭實跑流程（puppeteer-core + 真滑鼠，命中檢查由 playtest-real-mouse.js 負責）
 *
 * 核心流程（16 步）：開機 → 清開機遮罩 → LoginScene 開始遊戲 → 開場 → 大廳（底欄「出征」可點）
 *   → 出征編成 → 戰場教學跳過與出陣 → 自動代打觀察 → 結算回大廳 → 推進一季 → 再出征
 *   → 再戰 → 第二季推進與季報 → 大廳底欄仍可點 → 生活圈入口 → 武將血脈分頁
 *
 * 可選步驟群（--steps，逗號分隔，預設都不跑）：
 *   academy      大廳「學府」入口：學府畫面出現、期中考評／季事件／心情文字
 *   life         生活圈（「生活」或「出去逛逛」）→ 首次引導（最多 4 步）→ 雜貨鋪買一件 → 看市集（掛單看板）
 *                → 欠薪徽章（只記錄）→ 回大廳；每步獨立，失敗只記 entries 並繼續
 *   battle-hud   戰場出陣後的計謀鈕（BtnTactics）：截圖並點開計謀面板
 *   checks       r9 新功能檢查點（C1～C5，每項截圖與斷言，失敗或找不到節點只記錄並續跑，不影響核心退出碼）：
 *                C1 首戰勝利回大廳後「出去逛逛」不上鎖；C2 大廳首年進度條「第 N/6 步」（節點 Year1Strip 前綴）；
 *                C3 生活圈右上府庫條顯示黃金與銀兩；C4 雜貨鋪庫存空狀態引導文案，與測試注入 1 件成品後的可賣清單（需 --injected-goods）；
 *                C5 換季彈窗 2 則以上時「略過全部」鈕出現且點後全部收起
 *
 * 找不到入口時不會崩潰：每個入口都寫進 summary.entries，status 為「入口找不到」，並截圖留證。
 *
 * 用法：
 *   CHROME_PATH=<Chrome 執行檔路徑> node tools_node/playtest-flow.js --url <網址> [選項]
 *   CHROME_PATH=<Chrome 執行檔路徑> node tools_node/playtest-flow.js --root <建置目錄> [選項]
 *
 * 選項：
 *   --url <網址>           要測的網址（本機開發伺服器或線上試玩版）。與 --root 二選一
 *   --root <建置目錄>      本機建置輸出目錄（例如 web-desktop），由腳本自行起靜態伺服器。與 --url 二選一
 *   --viewport <WxH>       視窗尺寸，預設 1920x1080；手機橫向用 812x375
 *   --out <資料夾>         截圖、console 日誌與 summary JSON 輸出目錄，預設為系統暫存目錄下的 playtest-flow
 *   --tag <名稱>           輸出檔名前綴，預設為 viewport 字串
 *   --steps <清單>         life,academy,battle-hud 的任意組合
 *   --max-battle-sec <秒>  戰場自動代打觀察時限，預設 240
 *
 * 環境變數：
 *   CHROME_PATH            必填，Chrome 或 Chromium 執行檔完整路徑（puppeteer-core 不附瀏覽器）
 *
 * 輸出：<out>/<tag>-summary.json、<tag>-console.log、<tag>-run.log、<tag>-<步驟>.png
 * 退出碼：核心 16 步全數通過為 0；任一核心步驟失敗或瀏覽器崩潰為 1；參數錯誤為 2。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createRealMouse } = require(path.join(__dirname, 'playtest-real-mouse.js'));

const GROUPS = ['academy', 'life', 'battle-hud', 'checks'];
const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm',
  '.css': 'text/css', '.atlas': 'text/plain', '.ico': 'image/x-icon', '.webmanifest': 'application/json',
  '.bin': 'application/octet-stream',
};
const HELP = `用法：CHROME_PATH=<Chrome 路徑> node tools_node/playtest-flow.js (--url <網址> | --root <建置目錄>) [--viewport 1920x1080|812x375] [--out <資料夾>] [--tag <名稱>] [--steps life,academy,battle-hud,checks] [--max-battle-sec 240] [--injected-goods]`;

function parseArgs(argv) {
  const opts = {
    url: '', root: '', viewport: '1920x1080', out: path.join(os.tmpdir(), 'playtest-flow'),
    tag: '', steps: [], maxBattleSec: 240, injectedGoods: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const need = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${k} 需要一個參數值`);
      i++;
      return v;
    };
    if (k === '--url') opts.url = need();
    else if (k === '--root') opts.root = path.resolve(need());
    else if (k === '--viewport') opts.viewport = need();
    else if (k === '--out') opts.out = path.resolve(need());
    else if (k === '--tag') opts.tag = need();
    else if (k === '--steps') opts.steps = need().split(',').map((s) => s.trim()).filter(Boolean);
    else if (k === '--max-battle-sec') opts.maxBattleSec = Number(need());
    // 僅供測試：表示操作者已用既有測試入口（開發者工具 ?dev=1 的存檔匯入）給了 1 件成品；C4 才會檢查可賣清單
    else if (k === '--injected-goods') opts.injectedGoods = true;
    else if (k === '-h' || k === '--help') { console.log(HELP); process.exit(0); }
    else throw new Error(`未知參數：${k}`);
  }
  if (!!opts.url === !!opts.root) throw new Error('--url 與 --root 必須二選一');
  if (!/^\d+x\d+$/.test(opts.viewport)) throw new Error(`--viewport 格式錯誤：${opts.viewport}（應為 WxH）`);
  const bad = opts.steps.filter((s) => !GROUPS.includes(s));
  if (bad.length) throw new Error(`--steps 不認得：${bad.join(',')}（可用：${GROUPS.join(',')}）`);
  if (!(opts.maxBattleSec > 0)) throw new Error('--max-battle-sec 必須是正數');
  opts.tag = opts.tag || opts.viewport;
  return opts;
}

function serveRoot(root) {
  const server = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root)) { r.writeHead(403); r.end(); return; }
    fs.readFile(file, (e, d) => {
      if (e) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
      r.end(d);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); console.error(HELP); process.exit(2); }
  const chromePath = process.env.CHROME_PATH;
  if (!chromePath) { console.error('缺少環境變數 CHROME_PATH（Chrome 執行檔路徑）'); process.exit(2); }
  const puppeteer = require('puppeteer-core');

  const [W, H] = opts.viewport.split('x').map(Number);
  const { tag, out } = opts;
  fs.mkdirSync(out, { recursive: true });
  const CONSOLE_LOG = path.join(out, `${tag}-console.log`);
  const RUN_LOG = path.join(out, `${tag}-run.log`);
  const SUMMARY = path.join(out, `${tag}-summary.json`);
  fs.writeFileSync(CONSOLE_LOG, '');
  fs.writeFileSync(RUN_LOG, '');

  const ts = () => new Date().toISOString().slice(11, 23);
  const note = (s) => fs.appendFileSync(RUN_LOG, `${ts()} ${s}\n`);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const server = opts.root ? await serveRoot(opts.root) : null;
  const target = opts.url || `http://127.0.0.1:${server.address().port}/`;
  const groups = new Set(opts.steps);

  const summary = {
    tag, viewport: opts.viewport, url: target, groups: [...groups], steps: [], entries: [], checks: [],
    console: { total: 0, byType: {} }, pageErrors: [], crash: [], clicks: [], samples: [], rounds: [],
    result: null, finished: null,
  };
  let crashed = false;
  let closing = false;
  let stepName = 'init';
  let exitCode = 0;
  const shot = (pg, name) => pg.screenshot({ path: path.join(out, `${tag}-${name}.png`) }).catch((e) => note(`shot-fail ${name} ${e}`));
  const entry = (name, status, detail) => { summary.entries.push({ name, status, detail: detail || null }); note(`entry ${name}: ${status}`); };

  note(`start viewport=${opts.viewport} target=${target} groups=${opts.steps.join(',') || '(none)'}`);
  const browser = await puppeteer.launch({
    executablePath: chromePath, headless: 'new', protocolTimeout: 600000,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  });
  browser.on('disconnected', () => {
    if (closing) { note('browser closed by script cleanup'); return; }
    crashed = true; summary.crash.push({ t: ts(), what: 'browser disconnected' }); note('BROWSER DISCONNECTED');
  });

  const step = async (name, fn) => {
    stepName = name;
    const t0 = Date.now();
    const rec = { name, ok: false, ms: 0 };
    try { rec.detail = await fn(); rec.ok = true; } catch (e) {
      rec.error = String((e && e.message) || e).slice(0, 400); note(`STEP FAIL ${name}: ${rec.error}`);
    }
    rec.ms = Date.now() - t0;
    summary.steps.push(rec);
    note(`step ${name} ok=${rec.ok} ms=${rec.ms}`);
    return rec.ok;
  };
  // 可選步驟群：失敗只記錄，不中斷核心流程
  const optional = async (name, fn) => { await step(name, fn); };
  const waitUntil = async (cond, ms, label) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (crashed) throw new Error('page crashed');
      if (await cond().catch(() => false)) return true;
      await sleep(1000);
    }
    throw new Error(`逾時 ${Math.round(ms / 1000)}s：${label}`);
  };

  try {
    const pg = await browser.newPage();
    await pg.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    pg.on('console', (m) => {
      summary.console.total++;
      summary.console.byType[m.type()] = (summary.console.byType[m.type()] || 0) + 1;
      fs.appendFileSync(CONSOLE_LOG, `${ts()} [${stepName}] ${m.type()}: ${m.text()}\n`);
    });
    pg.on('pageerror', (e) => {
      const s = String(e).slice(0, 300);
      summary.pageErrors.push({ t: ts(), step: stepName, msg: s });
      note(`pageerror [${stepName}] ${s}`);
      fs.appendFileSync(CONSOLE_LOG, `${ts()} [${stepName}] PAGEERROR: ${s}\n`);
    });
    pg.on('error', (e) => {
      crashed = true; summary.crash.push({ t: ts(), step: stepName, what: 'page error event (renderer crash)', msg: String(e).slice(0, 200) });
      note(`PAGE CRASH EVENT [${stepName}] ${e}`);
    });
    pg.on('close', () => {
      if (closing) { note(`page closed by script cleanup [${stepName}]`); return; }
      crashed = true; summary.crash.push({ t: ts(), step: stepName, what: 'page close (非腳本收尾)' }); note(`PAGE CLOSED [${stepName}]`);
    });

    const rm = createRealMouse(() => pg);
    const scene = () => pg.evaluate(() => (window.cc && cc.director && cc.director.getScene()) ? cc.director.getScene().name : null).catch(() => null);
    const present = (spec) => rm.present(spec).catch(() => 0);
    const tryBtn = async (re) => (await rm.tryClick({ name: re, button: true }).catch(() => null)) || (await rm.tryClick({ name: re }).catch(() => null));
    // 戰場載入條是 DOM（#scene-load-progress），不是 cc 文字；載入完成前戰場還沒訂閱事件，這時按任何戰場鈕都會被吞（int-1207 r16 首戰 240 秒停在第 1 回合）
    const sceneLoading = () => pg.evaluate(() => {
      const el = document.getElementById('scene-load-progress');
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }).catch(() => false);
    const waitSceneLoaded = async (ms = 120000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) { if (!(await sceneLoading())) return true; await sleep(500); }
      return false;
    };
    const maxRoundNow = async () => {
      const m = (await allText()).match(/第\s*(\d+)\s*回合/g);
      return m ? Math.max(...m.map((x) => Number(x.match(/\d+/)[0]))) : 0;
    };
    // 按「自動」並確認生效（回合推進到 2 以上），沒生效才重按；已開啟時再按會變極速決戰，所以不盲按。回傳是否確認生效
    const pressAutoConfirmed = async (maxTries = 3) => {
      for (let i = 0; i < maxTries; i++) {
        await waitSceneLoaded();
        await sleep(1500);
        if (!(await tryBtn('^BtnAuto$'))) return false;
        summary.clicks.push({ t: ts(), what: `BtnAuto(自動代打) 第 ${i + 1} 次` });
        const end = Date.now() + 25000;
        while (Date.now() < end) {
          if (crashed || (await scene()) !== 'BattleScene') return true;
          if ((await maxRoundNow()) >= 2) return true;
          await sleep(1500);
        }
        note(`auto press ${i + 1} 未見回合推進，重按`);
      }
      return false;
    };
    const hasText = async (re) => (await rm.texts(re).catch(() => [])).length > 0;
    const allText = async () => (await rm.allTexts().catch(() => [])).join('|');
    // 依文字找按鈕：先試 button 節點，再試一般節點
    const clickText = async (re) => (await rm.tryClick({ text: re, button: true }).catch(() => null)) || (await rm.tryClick({ text: re }).catch(() => null));
    const tapCenter = async (label) => {
      const p = await pg.evaluate(() => { const cv = cc.game.canvas.getBoundingClientRect(); return { x: cv.left + cv.width / 2, y: cv.top + cv.height / 2 }; });
      await pg.mouse.click(p.x, p.y);
      summary.clicks.push({ t: ts(), step: stepName, what: label, page: [Math.round(p.x), Math.round(p.y)] });
      note(`tap-center ${label} page=${Math.round(p.x)},${Math.round(p.y)}`);
      await sleep(900);
    };
    const dumpScreen = async (tagName) => {
      const texts = await rm.allTexts().catch((e) => [`(allTexts err ${e})`]);
      note(`DUMP [${tagName}] scene=${await scene()} texts(${texts.length})=${JSON.stringify(texts.slice(0, 120))}`);
      summary.dumps = summary.dumps || [];
      summary.dumps.push({ tag: tagName, scene: await scene(), texts: texts.slice(0, 120) });
    };
    // 設計座標（1920x1080）換算成頁面座標，點擊前記錄命中的節點
    const clickDesign = async (x, y, label) => {
      const p = await pg.evaluate((x, y) => {
        const cv = cc.game.canvas.getBoundingClientRect();
        return { x: cv.left + (x * cv.width) / 1920, y: cv.top + (y * cv.height) / 1080 };
      }, x, y);
      const receiver = await rm.topAtPage(p.x, p.y).catch((e) => `topAtPage err ${e}`);
      await pg.mouse.click(p.x, p.y);
      summary.clicks.push({ t: ts(), what: label, design: [x, y], page: [Math.round(p.x), Math.round(p.y)], receiver: JSON.stringify(receiver).slice(0, 200) });
      note(`click ${label} design=${x},${y} receiver=${JSON.stringify(receiver).slice(0, 160)}`);
    };
    const DEPLOY_RE = '^(BtnSortie|BtnStartBattle|BtnDeploy|BtnConfirmDeploy|BtnConfirmSortie|BtnStart|BtnGo|BtnNextDispatchGeneral|BtnScoutSortie|QuickSortieCommand)$';
    const CONFIRM_RE = '^(返回首頁|確定|繼續|返回大廳|回大廳|返回|領取|下一步|關閉|完成|確認|OK)$';
    const clickConfirm = async () => (await rm.tryClick({ text: CONFIRM_RE, button: true }).catch(() => null)) || (await rm.tryClick({ text: CONFIRM_RE }).catch(() => null));
    // 季報（季度戰報）與季末「三國小報」會蓋住大廳（int-1207 實跑診斷）。推進一季後與每個大廳操作前呼叫，最多 3 輪，沒有就略過。
    const SEASON_CLOSE_SPECS = [
      // 一次性季事件小卡
      { name: '^btnStoryOptionA$', under: '^SeasonStoryHost$' },
      { name: '^btnClose$', button: true },
      { text: '^進入第\s*\d+\s*年\s*\d+\s*季$', button: true },
      { text: '^X$', button: true },
      { text: '^X$' },
    ];
    const EVENT_CLOSE_SPECS = [{ text: '^嚴詞拒絕$', button: true }, { text: '^暫緩$', button: true }, { text: '^由他自練$', button: true }];
    // 隨機事件彈窗（如「軍中索酒」）會蓋住大廳與大街，先關掉（只選不花錢的選項）
    const dismissEventPopups = async () => {
      // 事件彈窗可能晚於換場才出現：先等最多 8 秒看見事件文字，再點不花錢的選項（兩種比對都試）
      let closed = 0;
      const EVT_RE = /軍中索酒|預修水利|校場苦練|嚴詞拒絕|由他自練|暫緩/;
      // 事件主機節點（SeasonEventHost，全螢幕擋輸入）是否開著：新事件的選項文字不在上面的清單裡，也要能認出來
      const hostOpen = () => pg.evaluate(() => { let h = null; (function f(n) { if (h) return; if (n.name === 'SeasonEventHost') { h = n; return; } n.children.forEach(f); })(cc.director.getScene()); return !!(h && h.activeInHierarchy); }).catch(() => false);
      for (let i = 0; i < 8; i++) {
        const texts = (await rm.allTexts().catch(() => [])).join('|');
        if (EVT_RE.test(texts) || await hostOpen()) break;
        await sleep(1000);
      }
      // 備援：事件主機開著但選項不在清單內（如「撫恤遺孤」的「庫存吃緊」）：點第一個文字沒有扣數值（－數字）的按鈕
      const clickFreeOption = async () => {
        if (!(await hostOpen())) return null;
        const labels = await pg.evaluate(() => {
          let h = null; (function f(n) { if (h) return; if (n.name === 'SeasonEventHost') { h = n; return; } n.children.forEach(f); })(cc.director.getScene());
          const out = [];
          (function w(n) {
            if (!n.activeInHierarchy) return;
            const b = n.getComponent(cc.Button);
            if (b && b.interactable) { let t = ''; (function g(m) { if (!m.activeInHierarchy) return; const l = m.getComponent(cc.Label); if (l && l.string) t += l.string; m.children.forEach(g); })(n); if (t.trim()) out.push(t.trim()); }
            n.children.forEach(w);
          })(h);
          return out;
        }).catch(() => []);
        const free = labels.find((t) => !/[-−－]\s*\d|花費|消耗|支付/.test(t));
        if (!free) { note(`dismissEventPopups: 事件選項都要付出代價，不代選：${JSON.stringify(labels)}`); return null; }
        const re = '^' + free.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$';
        // 選項文字常在按鈕的子節點上，先試「按鈕本身帶文字」，再試純文字節點（與上面固定清單的寬鬆比對同理）
        const ok = (await rm.tryClick({ text: re, button: true }).catch(() => null)) || (await rm.tryClick({ text: re }).catch(() => null));
        note(`dismissEventPopups: 事件主機備援 選項=${JSON.stringify(labels)} 選「${free}」點擊=${ok ? '成功' : '失敗'}`);
        return ok ? `host-free:${free}` : null;
      };
      for (let i = 0; i < 4; i++) {
        let hit = null;
        for (const spec of EVENT_CLOSE_SPECS) {
          if (await rm.tryClick(spec).catch(() => null)) { hit = spec.text; break; }
          if (await rm.tryClick({ text: spec.text }).catch(() => null)) { hit = spec.text + '(loose)'; break; }
        }
        if (!hit) hit = await clickFreeOption();
        if (!hit) break;
        closed++;
        summary.clicks.push({ t: ts(), step: stepName, what: 'dismiss-event-popup', hit });
        note('dismissEventPopups closed ' + hit);
        await sleep(1200);
      }
      if (!closed) note('dismissEventPopups: no event popup closed');
      return closed;
    };
    // 以 Cocos 節點名定位建築（文字找不到時的備援）
    const nodeInfo = async (nm) => pg.evaluate((nm) => {
      let found = null;
      (function f(n) { if (found) return; if (n.name === nm) { found = n; return; } n.children.forEach(f); })(cc.director.getScene());
      if (!found) return { found: false };
      // 建置版的 cc 命名空間沒有 UITransform 屬性（cc.UITransform 為 undefined，getComponent 會報 Error 3804 並回 null），必須用字串類名。
      // 生活圈方塊的錨點在左下，節點原點是左下角：要換算成中心才點得進節點（點在邊界會落到底下的天空層，店面面板不會開）
      const ut = found.getComponent('cc.UITransform');
      const ap = ut ? ut.anchorPoint : { x: 0.5, y: 0.5 };
      const wp = ut ? ut.convertToWorldSpaceAR(cc.v3((0.5 - ap.x) * ut.width, (0.5 - ap.y) * ut.height, 0)) : found.getWorldPosition();
      const cv = cc.game.canvas.getBoundingClientRect();
      const dr = cc.view.getDesignResolutionSize();
      return { found: true, px: cv.left + wp.x * cv.width / dr.width, py: cv.top + (dr.height - wp.y) * cv.height / dr.height };
    }, nm).catch(() => ({ found: false }));
    // 大街入口與大街疊層的實際節點狀態（文字比對會被大廳底層文字干擾：大街疊層開著時大廳的 Label 仍在作用中樹上）
    // entry＝「出去逛逛」鈕存在；gate／lock＝鈕上的街門圖示（開放）與鎖頭圖示（上鎖）是否顯示；layer＝已疊上的大街層名稱
    const streetGate = async () => pg.evaluate(() => {
      const find = (nm) => { let hit = null; (function f(n) { if (hit) return; if (n.name === nm) { hit = n; return; } n.children.forEach(f); })(cc.director.getScene()); return hit; };
      const btn = find('StreetEntryButton');
      const on = (parent, nm) => { const c = parent && parent.getChildByName(nm); return !!(c && c.active); }; // 圖示本身的 active（按鈕被大街層蓋住而隱藏時仍可讀）
      const layer = ['StreetLayer', 'LifeProtoLayer'].find((nm) => { const n = find(nm); return n && n.activeInHierarchy; }) || null;
      return { entry: !!btn, entryActive: !!(btn && btn.activeInHierarchy), gate: on(btn, 'GateIcon'), lock: on(btn, 'LockIcon'), layer };
    }).catch(() => ({ entry: false, entryActive: false, gate: false, lock: false, layer: null }));
    const dismissSeasonPopups = async () => {
      let closed = 0;
      for (let i = 0; i < 3; i++) {
        let hit = null;
        for (const spec of SEASON_CLOSE_SPECS) {
          if (await rm.tryClick(spec).catch(() => null)) { hit = JSON.stringify(spec); break; }
        }
        if (!hit && /三國小報/.test(await allText())) { await tapCenter('關閉三國小報'); hit = 'tap-news'; }
        if (!hit) break;
        closed++;
        summary.clicks.push({ t: ts(), step: stepName, what: 'dismiss-season-popup', hit });
        note('dismissSeasonPopups closed ' + hit);
        await sleep(1200);
      }
      return closed;
    };
    const OPEN = ['BtnIntroNext', 'BtnCloseOpeningLetter', 'BtnShowcaseNext', 'GachaPullResult_close', 'BtnYouthPick0', 'BtnNextTutorial', 'OpeningOfferDecline', 'BtnRankUnlockOk'];
    const backToLobby = async () => {
      for (let i = 0; i < 4 && (await scene()) !== 'LobbyScene'; i++) {
        if (!(await clickText('^(返回大廳|返回|返回首頁)$'))) break;
        await sleep(1500);
      }
      await sleep(1000);
      return scene();
    };

    // r9 檢查點（--steps checks）：每項獨立，回傳 PASS／FAIL／SKIP 寫入 summary.checks 並截圖；例外與找不到節點都只記錄，不拋錯、不影響核心退出碼
    const checkpoint = async (id, label, fn) => {
      const rec = { id, label, status: 'FAIL', detail: null, shot: `${tag}-${id}.png` };
      try {
        const r = await fn();
        rec.status = r.status;
        rec.detail = r.detail || null;
      } catch (e) {
        rec.detail = `例外：${String((e && e.message) || e).slice(0, 300)}`;
      }
      await shot(pg, id);
      summary.checks.push(rec);
      note(`CHECK ${id} ${rec.status} ${label} ${JSON.stringify(rec.detail).slice(0, 300)}`);
      return rec;
    };
    // 生活圈入口（已在大街則不動）；回傳是否在大街
    const enterStreetForCheck = async () => {
      await dismissSeasonPopups();
      if ((await streetGate()).layer || /雜貨鋪|市井大街|街坊大街/.test(await allText())) return true;
      const via = (await clickText('^生活$')) || (await clickText('^出去逛逛$'));
      if (!via) return false;
      await sleep(3000);
      return /雜貨鋪|市井大街|街坊大街|生活圈|府庫/.test(await allText());
    };

    // 1. 開機
    await step('01-boot-goto', async () => {
      await pg.goto(target, { waitUntil: 'load', timeout: 300000 });
      await waitUntil(() => pg.evaluate(() => !!(window.cc && cc.director && cc.director.getScene())), 240000, '引擎未就緒');
      await rm.install();
      await shot(pg, '01-engine-ready');
      return { scene: await scene() };
    });

    // 2. 清開機遮罩：先等它自然淡出，逾時才移除 DOM 遮罩並記錄
    await step('02-boot-mask-clear', async () => {
      let forced = false;
      const hasMask = () => pg.evaluate(() => !!(document.getElementById('web-boot-backdrop') || document.getElementById('web-boot-progress')));
      const end = Date.now() + 40000;
      while (Date.now() < end && await hasMask()) await sleep(1000);
      if (await hasMask()) {
        forced = true;
        await pg.evaluate(() => { document.getElementById('web-boot-backdrop')?.remove(); document.getElementById('web-boot-progress')?.remove(); });
      }
      await shot(pg, '02-boot-mask-cleared');
      return { forced };
    });

    // 3. LoginScene → 開始遊戲
    await step('03-login-start', async () => {
      await waitUntil(async () => (await scene()) === 'LoginScene', 240000, '未進入 LoginScene');
      await sleep(12000); // 沉澱時間，避免剛進場就點擊觸發開機 pageerror
      await waitUntil(async () => (await present({ name: '^BtnStart$' })) > 0 || (await hasText('^\\s*開始遊戲\\s*$')), 240000, '標題未出現「開始遊戲」');
      await shot(pg, '03-login');
      const hit = (await tryBtn('^BtnStart$')) ? 'BtnStart' : (await rm.click({ text: '^\\s*開始遊戲\\s*$' }, '開始遊戲')).name;
      summary.clicks.push({ t: ts(), step: '03', what: '開始遊戲', via: hit });
      await waitUntil(async () => (await scene()) === 'LobbyScene', 240000, '點開始後未進入 LobbyScene');
      return { via: hit };
    });

    // 4. 開場：每次只處理一種提示，直到大廳底欄「出征」真的可點才通過
    await step('04-opening-and-lobby', async () => {
      const seen = [];
      let taps = 0, dockStable = 0;
      const end = Date.now() + 300000;
      while (Date.now() < end) {
        if (crashed) throw new Error('page crashed');
        const sc = await scene();
        if (sc === 'BattleScene') throw new Error('開場尚未進入大廳就進入 BattleScene（非預期）');
        const loading = await hasText('正在準備|載入中|Loading');
        if (!loading) {
          if (await hasText('點擊畫面繼續')) {
            if (++taps > 60) { await dumpScreen('04-tap-overflow'); throw new Error('「點擊畫面繼續」點超過 60 次仍未前進'); }
            await tapCenter('點擊畫面繼續'); seen.push('tap-continue'); dockStable = 0; continue;
          }
          let clicked = null;
          for (const re of OPEN) { if (await tryBtn(`^${re}$`)) { clicked = re; break; } }
          if (clicked) { seen.push(clicked); summary.clicks.push({ t: ts(), step: '04', what: clicked }); dockStable = 0; await sleep(900); continue; }
        }
        const dock = sc === 'LobbyScene' && !loading ? await present({ ucuf: 'lobby-hall-screen.dock-sortie' }) : 0;
        if (dock > 0) { dockStable++; if (dockStable >= 4) break; } else dockStable = 0;
        await sleep(1000);
      }
      await sleep(1500);
      await shot(pg, '04-lobby');
      const sc = await scene();
      const dock = sc === 'LobbyScene' ? await present({ ucuf: 'lobby-hall-screen.dock-sortie' }) : 0;
      if (sc !== 'LobbyScene' || dock <= 0) {
        await dumpScreen('04-lobby-check-failed');
        throw new Error(`開場結束時大廳底欄「出征」不可見（場景 ${sc}，dock=${dock}）`);
      }
      return { clicked: seen, taps };
    });

    // C2（checks）：大廳首年進度條「第 N/6 步」可見且不蓋底欄「出征」。#3320 未合併時節點不存在 → SKIP
    if (groups.has('checks')) {
      await checkpoint('c2-year1-strip', '大廳首年進度條「第 N/6 步」可見且不蓋底欄出征', async () => {
        if ((await scene()) !== 'LobbyScene') return { status: 'FAIL', detail: `不在大廳（場景 ${await scene()}）` };
        const strip = await rm.locate({ name: '^Year1Strip' }).catch((e) => ({ found: false, err: String(e) }));
        const txt = (await allText()).match(/第\s*\d+\s*\/\s*6\s*步/);
        if (!strip.found && !txt) {
          return { status: 'SKIP', detail: '找不到 Year1Strip 節點與「第 N/6 步」文字（#3320 可能尚未併入此建置）' };
        }
        if (!txt) return { status: 'FAIL', detail: '有 Year1Strip 節點，但畫面找不到「第 N/6 步」文字' };
        const dock = await rm.locate({ ucuf: 'lobby-hall-screen.dock-sortie' }).catch(() => ({ found: false }));
        if (!dock.found || !dock.page) return { status: 'FAIL', detail: `進度條「${txt[0]}」可見，但底欄「出征」找不到，無法比對是否重疊` };
        const top = await rm.topAtPage(dock.page.x, dock.page.y).catch((e) => `topAtPage err ${e}`);
        if (JSON.stringify(top).includes('Year1Strip')) return { status: 'FAIL', detail: '進度條蓋住底欄「出征」的中心點' };
        return { status: 'PASS', detail: `顯示「${txt[0]}」，底欄出征中心點未被進度條蓋住` };
      });
    }

    // 4b. 可選：學府入口（大廳底欄選單「學府」）
    if (groups.has('academy')) {
      await optional('04b-academy-entry', async () => {
        const sc0 = await scene();
        if (sc0 !== 'LobbyScene') { entry('學府', '待實測', `開始時場景為 ${sc0}`); return { skipped: true }; }
        const hit = await clickText('^學府$');
        if (!hit) {
          await shot(pg, '04b-academy-missing');
          entry('學府', '入口找不到', '大廳找不到文字「學府」（ui.academy.flow.lobby.menu）');
          return { status: '入口找不到' };
        }
        await sleep(2500);
        await shot(pg, '04b-academy-screen');
        const texts = await allText();
        const seenTerms = {
          期中考評: /期中考評|期中/.test(texts),
          季事件: /季事件/.test(texts),
          心情: /心情/.test(texts),
        };
        entry('學府', '已進入', seenTerms);
        // 學府畫面沒有統一的返回鈕，這裡只回大廳，不處理修業流程
        await backToLobby();
        return seenTerms;
      });
    }

    // 5. 大廳出征 → 戰場 → 首戰編成 → 出陣
    await step('05-sortie-to-deploy', async () => {
      const dock = await rm.click({ ucuf: 'lobby-hall-screen.dock-sortie' }, '底欄「出征」');
      await sleep(1200);
      await rm.click({ name: '^BtnSub', text: '戰場', button: true }, '子選單「戰場」');
      await sleep(2500);
      await shot(pg, '05-sortie-menu');
      let shotLoadout = false;
      await waitUntil(async () => {
        if ((await scene()) === 'BattleScene') return true;
        const t = await allText();
        if (!shotLoadout && /編成|推薦|主將/.test(t)) { shotLoadout = true; await shot(pg, '05-loadout'); }
        if (await tryBtn(DEPLOY_RE)) summary.clicks.push({ t: ts(), step: '05', what: 'deploy-btn' });
        else if (await rm.tryClick({ name: '.*', text: '^\\s*強行出征\\s*$', button: true }).catch(() => null)) summary.clicks.push({ t: ts(), step: '05', what: '強行出征' });
        await sleep(2000);
        return (await scene()) === 'BattleScene';
      }, 240000, '出征面板無法進入戰場');
      return { dock: !!dock, loadoutShot: shotLoadout };
    });

    // 6. 戰場：反覆「點擊畫面繼續」→ 教學跳過（設計座標 535,940）→ 出陣（1853,942）
    await step('06-battle-tutorial-and-deploy', async () => {
      await waitUntil(async () => !(await hasText('正在準備戰鬥')) && !(await sceneLoading()), 120000, '戰場仍在準備畫面');
      await sleep(2000);
      await shot(pg, '06-battle-enter');
      let taps = 0, tutorialSkipped = false, deployed = false;
      const end = Date.now() + 240000;
      while (Date.now() < end) {
        if (crashed) throw new Error('page crashed');
        const texts = await rm.allTexts().catch(() => []);
        if (texts.some((t) => t.includes('點擊畫面繼續'))) {
          if (++taps > 80) { await dumpScreen('06-tap-overflow'); throw new Error('戰場「點擊畫面繼續」點超過 80 次仍未前進'); }
          await tapCenter('點擊畫面繼續'); continue;
        }
        if (!tutorialSkipped && texts.some((t) => t.includes('教學')) && !texts.some((t) => t.trim() === '出陣')) {
          await shot(pg, '06-tutorial');
          await clickDesign(535, 940, '教學跳過'); tutorialSkipped = true; await sleep(1500); continue;
        }
        if (texts.some((t) => t.trim() === '出陣')) {
          await shot(pg, '06-before-deploy');
          const hit = await rm.tryClick({ text: '^\\s*出陣\\s*$', button: true }).catch(() => null);
          if (!hit) await clickDesign(1853, 942, '出陣');
          else summary.clicks.push({ t: ts(), what: '出陣(節點)', node: hit });
          deployed = true; break;
        }
        await sleep(1000);
      }
      await sleep(3000);
      await shot(pg, '06-after-deploy');
      if (!deployed) { await dumpScreen('06-no-deploy'); throw new Error('240s 內戰場畫面沒有出現「出陣」'); }
      return { tutorialSkipped, taps, deployed, sceneAfter: await scene() };
    });

    // 6b. 可選：戰場計謀鈕（BtnTactics）。出陣後戰鬥進行中才檢查
    if (groups.has('battle-hud')) {
      await optional('06b-battle-hud-tactics', async () => {
        if ((await scene()) !== 'BattleScene') { entry('戰場計謀鈕', '入口找不到', '不在戰場場景'); return { skipped: true }; }
        const found = (await present({ name: '^BtnTactics$' })) > 0 || (await hasText('^計謀$'));
        if (!found) {
          await shot(pg, '06b-tactics-missing');
          entry('戰場計謀鈕', '入口找不到', '找不到 BtnTactics 節點與文字「計謀」');
          return { status: '入口找不到' };
        }
        const loc = await rm.locate({ name: '^BtnTactics$' }).catch((e) => `locate err ${e}`);
        const hit = await tryBtn('^BtnTactics$') || await clickText('^計謀$');
        await sleep(1200);
        await shot(pg, '06b-tactics-panel');
        entry('戰場計謀鈕', hit ? '已點開' : '找到但點不到', { locate: JSON.stringify(loc).slice(0, 200) });
        return { opened: !!hit };
      });
    }

    // 7. 自動代打並觀察回合
    await step('07-battle-observe', async () => {
      const t0 = Date.now();
      const limit = opts.maxBattleSec * 1000;
      let autoPressed = false, maxRound = 0, endedBy = null, lastShotAt = 0;
      const sampleOnce = async (label) => {
        try {
          const m = await pg.metrics();
          const s = await pg.evaluate(() => {
            let nodes = 0, sprites = 0, labels = 0;
            (function f(n) { nodes++; n.components.forEach((c) => { if (c instanceof cc.Sprite) sprites++; if (c instanceof cc.Label) labels++; }); n.children.forEach(f); })(cc.director.getScene());
            let tex = 0, bytes = 0;
            cc.assetManager.assets.forEach((v) => { if (v instanceof cc.Texture2D) { tex++; bytes += (v.width || 0) * (v.height || 0) * 4; } });
            return { scene: cc.director.getScene().name, nodes, sprites, labels, tex, texMB: Math.round(bytes / 1048576) };
          });
          const rec = { t: Math.round((Date.now() - t0) / 1000), label, jsHeapMB: Math.round(m.JSHeapUsedSize / 1048576), domNodes: m.Nodes, ...s, pageErrors: summary.pageErrors.length };
          summary.samples.push(rec);
          note(`SAMPLE ${JSON.stringify(rec)}`);
          return rec;
        } catch (e) {
          const msg = String(e).slice(0, 200);
          summary.crash.push({ t: ts(), step: '07', what: 'sample failed', msg });
          if (/Target closed|Session closed|detached|crash/i.test(msg)) crashed = true;
          return null;
        }
      };
      while (Date.now() - t0 < limit) {
        if (crashed) { endedBy = 'crashed'; break; }
        if ((await scene()) === 'LobbyScene') { endedBy = 'returned-to-lobby'; break; }
        if (!autoPressed && (await present({ name: '^BtnAuto$', button: true })) > 0) {
          if (await pressAutoConfirmed()) { autoPressed = true; summary.clicks.push({ t: ts(), step: '07', what: 'BtnAuto(自動代打，已確認生效)' }); note('auto pressed'); }
        }
        const texts = await allText();
        const rounds = texts.match(/第\s*(\d+)\s*回合/g);
        if (rounds) {
          const n = Math.max(...rounds.map((s) => Number(s.match(/\d+/)[0])));
          if (n > maxRound) { maxRound = n; summary.rounds.push({ t: Math.round((Date.now() - t0) / 1000), round: n }); }
        }
        if (/戰報|戰鬥結束|結算|勝利|敗北/.test(texts) && autoPressed && maxRound >= 3 && Date.now() - t0 > 60000) { endedBy = 'review-text'; break; }
        if (Date.now() - lastShotAt > 30000) { lastShotAt = Date.now(); await sampleOnce('obs'); await shot(pg, `07-battle-r${maxRound}`); }
        else await sampleOnce('obs');
        if (maxRound >= 3 && Date.now() - t0 > 60000) { endedBy = endedBy || 'rounds>=3'; break; }
        await sleep(5000);
      }
      if (!endedBy) endedBy = 'time-limit';
      await shot(pg, '07-battle-end');
      summary.result = { endedBy, autoPressed, maxRound, scene: await scene().catch(() => null), crashed };
      return summary.result;
    });

    // 8. 結算 → 回大廳
    await step('08-settlement-return-lobby', async () => {
      const t0 = Date.now();
      let clicks = 0, dumped = false, settleShot = false;
      while (Date.now() - t0 < 300000) {
        if (crashed) throw new Error('page crashed');
        if (['LobbyScene', 'TitleScene'].includes(await scene())) break;
        const texts = await allText();
        if (!settleShot && /戰報|結算|勝利|敗北|戰鬥結束|戰功/.test(texts)) { settleShot = true; await shot(pg, '08-settle-screen'); }
        if (!dumped && Date.now() - t0 > 90000) { dumped = true; await dumpScreen('08-settle-stuck'); }
        if (await hasText('點擊畫面繼續')) { await tapCenter('結算-點擊畫面繼續'); continue; }
        if (await clickConfirm()) { clicks++; summary.clicks.push({ t: ts(), step: '08', what: 'settle-confirm' }); await sleep(1200); continue; }
        await sleep(2000);
      }
      await shot(pg, '08-after-settle');
      return { settleClicks: clicks, scene: await scene() };
    });

    // C1（checks）：首戰勝利回大廳後「出去逛逛」不再上鎖
    if (groups.has('checks')) {
      await checkpoint('c1-street-unlocked', '首戰勝利回大廳後「出去逛逛」不上鎖', async () => {
        await dismissEventPopups();
        await dismissSeasonPopups();
        const sc = await scene();
        if (sc !== 'LobbyScene') return { status: 'FAIL', detail: `首戰後未回大廳（場景 ${sc}）` };
        // 鎖頭與街門是圖形、不是文字，所以看鈕上的圖示節點；不再用整個畫面文字找「未開放」（其他面板也會出現該字樣，會誤判）
        const g = await streetGate();
        if (!g.entry) return { status: 'FAIL', detail: '大廳找不到「出去逛逛」鈕節點（StreetEntryButton，入口未出現）' };
        if (g.lock || !g.gate) return { status: 'FAIL', detail: `「出去逛逛」仍上鎖：街門圖示=${g.gate} 鎖頭圖示=${g.lock}` };
        return { status: 'PASS', detail: `「出去逛逛」開放：街門圖示顯示、鎖頭隱藏（鈕可見=${g.entryActive}）` };
      });
    }

    // 9. 回大廳後點「推進一季」
    await step('09-next-season', async () => {
      const t0 = Date.now(); let clearedPopups = 0, clickedNext = false;
      while (Date.now() - t0 < 120000) {
        if (await clickConfirm()) { clearedPopups++; await sleep(1200); continue; }
        if (await clickText('^推進一季$')) { clickedNext = true; break; }
        await sleep(1500);
      }
      if (!clickedNext) { await dumpScreen('09-next-season-missing'); throw new Error('找不到「推進一季」按鈕'); }
      await sleep(3000);
      // C5（checks）：換季彈窗 2 則以上時「略過全部」鈕出現，點後全部收起。必須在 dismissSeasonPopups 逐則關閉之前檢查
      if (groups.has('checks')) {
        await checkpoint('c5-season-skip-all', '換季彈窗 2 則以上時「略過全部」出現，點後全部收起', async () => {
          // 「季報信箱」是大廳右下角常駐入口（跳過全部後仍在），不是彈窗，排除；換季後的隨機事件選擇彈窗（如「幕中來客」）也不屬於略過全部的範圍
          const POPUP_RE = /三國小報|季度戰報|季報(?!\s*信\s*箱)/;
          if (!(await hasText('^略過全部$')) && !/略過全部/.test(await allText())) {
            return { status: 'SKIP', detail: '本次換季沒有露出「略過全部」（彈窗未達 2 則，或 #3321 未在此建置）' };
          }
          const before = (await allText()).match(POPUP_RE);
          if (!(await clickText('^略過全部$'))) {
            // 點不到時補足診斷：命中檢查的阻擋者、按鈕節點狀態與同層節點順序，供查「被誰蓋住」
            const blockedNow = rm.takeBlocked();
            const diag = await pg.evaluate(() => {
              const cc = window.cc;
              let hit = null;
              const stack = [cc.director.getScene()];
              while (stack.length) {
                const n = stack.pop();
                if (!n.active) continue;
                if (n.name === 'SeasonPopupSkipButton') { hit = n; break; }
                for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]);
              }
              if (!hit) return { found: false };
              const ut = hit.getComponent('cc.UITransform');
              const p = hit.worldPosition;
              const par = hit.parent;
              return {
                found: true,
                activeInHierarchy: hit.activeInHierarchy,
                size: ut ? `${ut.contentSize.width}x${ut.contentSize.height}` : null,
                world: `${Math.round(p.x)},${Math.round(p.y)}`,
                parent: par ? par.name : null,
                siblingIndex: hit.getSiblingIndex(),
                siblingsAfter: par ? par.children.slice(hit.getSiblingIndex() + 1).map((c) => `${c.name}${c.active ? '' : '(off)'}`) : [],
                visible: window.__rm.frame(),
              };
            }).catch((e) => ({ err: String(e) }));
            note('C5 diag ' + JSON.stringify({ blockedNow, diag }));
            return { status: 'FAIL', detail: `看見「略過全部」文字但真滑鼠點不到：${blockedNow.join('；') || '(無阻擋紀錄)'}；節點 ${JSON.stringify(diag)}` };
          }
          await sleep(1500);
          const after = await allText();
          if (/略過全部/.test(after)) return { status: 'FAIL', detail: '點「略過全部」後按鈕仍在' };
          // 要玩家抉擇的季報（顯示「請先抉擇」）不是純資訊彈窗，略過全部本來就不收；只要小報等資訊彈窗收掉就算過
          if (POPUP_RE.test(after) && !(/請先抉擇/.test(after) && !/三國小報/.test(after))) { const mi = after.search(POPUP_RE); return { status: 'FAIL', detail: `點「略過全部」後仍有彈窗：${after.slice(Math.max(0, mi - 20), mi + 30)}` }; }
          return { status: 'PASS', detail: `點「略過全部」後彈窗全部收起（點擊前可見：${before ? before[0] : '未辨識'}）` };
        });
      }
      await dismissSeasonPopups();
      await shot(pg, '09-after-next-season');
      return { scene: await scene(), clearedPopups };
    });

    // 10. 下一季後再次出陣，確認能進戰場
    await step('10-second-sortie-enters-battle', async () => {
      await dismissSeasonPopups();
      // 換季後可能跳出要玩家選擇的隨機事件（如「軍中索酒」）：它蓋住整個大廳（SeasonEventHost 擋輸入），不先選掉底欄「出征」點不到
      if (await dismissEventPopups()) await dismissSeasonPopups();
      const dock = await rm.click({ ucuf: 'lobby-hall-screen.dock-sortie' }, '底欄「出征」(第二次)');
      await sleep(1200);
      await rm.click({ name: '^BtnSub', text: '戰場', button: true }, '子選單「戰場」(第二次)');
      await sleep(2500);
      await waitUntil(async () => {
        if ((await scene()) === 'BattleScene') return true;
        if (await tryBtn(DEPLOY_RE)) { summary.clicks.push({ t: ts(), step: '10', what: 'deploy-btn' }); return false; }
        if (await rm.tryClick({ name: '.*', text: '^\\s*強行出征\\s*$', button: true }).catch(() => null)) { summary.clicks.push({ t: ts(), step: '10', what: '強行出征' }); return false; }
        await clickConfirm();
        return false;
      }, 180000, '第二次出陣未進入 BattleScene');
      await sleep(15000);
      await shot(pg, '10-second-battle');
      return { dock: !!dock, scene: await scene(), pageErrors: summary.pageErrors.length };
    });

    // 11. 第二次戰鬥結束後按「再來一場」
    await step('11-rematch-again', async () => {
      // 第二次出征沒進戰場就不用等 7 分鐘：直接報出真正原因（上一步已記錄）
      if ((await scene()) !== 'BattleScene' && !summary.steps.some((x) => x.name === '10-second-sortie-enters-battle' && x.ok)) {
        throw new Error('第二次出征未成功進入戰場（見步驟 10），無結算畫面可再來一場');
      }
      const t0 = Date.now();
      let autoP = false;
      while (Date.now() - t0 < 420000) {
        if (crashed) throw new Error('page crashed');
        if (!autoP && (await present({ name: '^BtnAuto$', button: true })) > 0) { if (await pressAutoConfirmed()) autoP = true; }
        if (/再來一場/.test(await allText())) break;
        await sleep(4000);
      }
      await shot(pg, '11-settle-rematch');
      const clicked = await clickText('^再來一場$');
      if (!clicked) { await dumpScreen('11-no-rematch'); throw new Error('結算畫面未見「再來一場」'); }
      await waitUntil(async () => (await scene()) === 'BattleScene', 180000, '再來一場後未進入 BattleScene');
      await sleep(8000);
      await shot(pg, '11-after-rematch');
      return { scene: await scene(), autoP };
    });

    // 12. 第二季：結算回大廳
    const settleToLobby = async (label) => {
      const t0 = Date.now();
      while (Date.now() - t0 < 300000) {
        if (crashed) throw new Error('page crashed');
        const sc = await scene();
        if (sc === 'LobbyScene') return true;
        if (sc === 'BattleScene') {
          if (!summary.autoP2 && (await present({ name: '^BtnAuto$', button: true })) > 0) { if (await pressAutoConfirmed()) summary.autoP2 = true; }
          if (/再來一場/.test(await allText())) await clickText('^再來一場$');
        }
        if (await hasText('點擊畫面繼續')) { await tapCenter(label + '-點擊畫面繼續'); continue; }
        if (await clickConfirm()) { summary.clicks.push({ t: ts(), step: label, what: 'settle-confirm' }); await sleep(1200); continue; }
        await sleep(2500);
      }
      throw new Error(label + ' 逾時未回大廳');
    };
    await step('12-second-battle-to-lobby', () => settleToLobby('12'));

    // 13. 第二次推進一季，觀察季報
    await step('13-second-advance-season', async () => {
      const t0 = Date.now(); let clearedPopups = 0;
      while (Date.now() - t0 < 120000) {
        if (await clickConfirm()) { clearedPopups++; await sleep(1200); continue; }
        if (await clickText('^推進一季$')) break;
        await sleep(1500);
      }
      const pe0 = summary.pageErrors.length;
      await sleep(4000);
      await dismissSeasonPopups();
      await shot(pg, '13-season2-after-advance');
      const texts = await allText();
      const reportShown = /季報|季結|戰報|季度|本季|年終/.test(texts);
      if (reportShown) await shot(pg, '13-season-report');
      summary.season2 = { reportShown, newPageErrors: summary.pageErrors.slice(pe0), clearedPopups };
      return { scene: await scene(), reportShown, clearedPopups, newPageErrors: summary.pageErrors.length - pe0 };
    });

    // 14. 第二季後大廳底欄「出征」仍可真滑鼠點到
    await step('14-lobby-dock-clickable-after-season2', async () => {
      await dismissEventPopups();
      await dismissSeasonPopups();
      for (let i = 0; i < 6; i++) { if (!(await clickConfirm())) break; await sleep(1000); }
      await sleep(1500);
      const dock = await present({ ucuf: 'lobby-hall-screen.dock-sortie' });
      if (dock <= 0) { await dumpScreen('14-dock-missing'); throw new Error('第二季後大廳底欄出征不可見'); }
      await rm.click({ ucuf: 'lobby-hall-screen.dock-sortie' }, '底欄「出征」(第二季後)');
      await sleep(1500);
      const subOk = await hasText('戰場');
      await shot(pg, '14-after-season2-dock');
      if (!subOk) throw new Error('第二季後點底欄出征沒有出現子選單');
      return { subOk };
    });

    // 15. 生活圈「出去逛逛」入口（輔助，不影響核心判定）
    await step('15-life-street-entry-visible', async () => {
      await dismissEventPopups();
      await dismissSeasonPopups();
      const t = await allText();
      const visible = /出去逛逛/.test(t);
      await shot(pg, '15-lobby-street-check');
      let clicked = false;
      if (visible) {
        clicked = !!((await rm.tryClick({ name: '^StreetEntryButton$', button: true }).catch(() => null)) || (await clickText('^出去逛逛$')));
        await sleep(3000);
        await shot(pg, '15-street-after-click');
      }
      if (!visible) entry('出去逛逛', /打完第一場|locked/.test(t) ? '鎖定（未開放）' : '入口找不到', '大廳找不到「出去逛逛」');
      else entry('出去逛逛', clicked ? '已進入' : '找到但點不到');
      return { visible, clicked, scene: await scene() };
    });

    // 15b. 可選：生活圈流程（life 群組）。每一步獨立 try，失敗只記錄並繼續下一步。
    //   進生活圈 → 首次引導（最多 4 步：下一步／略過）→ 雜貨鋪買一件（小遊戲）→ 看市集
    //   → 欠薪徽章（只記錄）→ 回大廳。按鈕文字以 zh-TW.json 的 life.* 為準。
    if (groups.has('life')) {
      const LIFE_ENTER_RE = '^生活$';                       // life.entry.enter
      const STREET_RE = '^出去逛逛$';                        // life.street_entry.label
      const BACK_RE = '^(回大廳|返回大廳)$';                  // life.entry.back／life.street.back／life.panel.backToLobby
      const GUIDE_RE = /跟我來|大街我熟|要找：|已找到|看到誰在忙/; // life.street_first.*
      const probe = async (re) => JSON.stringify(await rm.locate({ text: re }).catch((e) => `locate err ${e}`)).slice(0, 200);
      const visibleTexts = async () => (await allText()).slice(0, 300);
      const notFound = async (label, re) => `找不到「${label}」（${re}）；畫面文字：${await visibleTexts()}；定位：${await probe(re)}`;

      // 15b-1 進生活圈：優先「生活」，其次「出去逛逛」（步驟 15 若已進大街則直接記錄）
      await optional('15b-life-enter', async () => {
      await dismissSeasonPopups();
        // 步驟 15 已點「出去逛逛」進了大街：大街疊層（StreetLayer／LifeProtoLayer）開著，入口鈕被收起，找不到「生活／出去逛逛」是正常的
        const sg = await streetGate();
        if (sg.layer || /雜貨鋪|市井大街|街坊大街/.test(await allText())) { entry('生活圈', '已在大街', { via: 'step15', layer: sg.layer }); return { via: 'already', layer: sg.layer }; }
        const via = (await clickText(LIFE_ENTER_RE)) ? '生活' : ((await clickText(STREET_RE)) ? '出去逛逛' : null);
        if (!via) {
          await shot(pg, '15b-life-enter-missing');
          const msg = await notFound('生活／出去逛逛', `${LIFE_ENTER_RE} 或 ${STREET_RE}`);
          entry('生活圈', '入口找不到', msg);
          throw new Error(msg);
        }
        await sleep(3000);
        await shot(pg, '15b-life-enter');
        entry('生活圈', '已進入', { via });
        return { via };
      });

      // 15b-2 首次引導：最多 4 步，每步看提示文字後按「下一步」或「略過」
      await optional('15b-life-first-guide', async () => {
        const hits = [];
        for (let i = 0; i < 4; i++) {
          const m = (await allText()).match(GUIDE_RE);
          if (!m) break;
          hits.push(m[0]);
          if (i === 0) await shot(pg, '15b-guide-step1');
          const next = await clickText('^(下一步|繼續|知道了)$');
          if (!next) {
            const skip = await clickText('^(略過|跳過)$');
            if (!skip) break;
          }
          await sleep(1200);
        }
        if (!hits.length) {
          entry('首次引導', '未見提示（可能已完成）', { visible: (await visibleTexts()) });
          return { hits };
        }
        entry('首次引導', `看到 ${hits.length} 段提示`, { hits });
        return { hits };
      });

      // 開雜貨鋪的店面面板（街上點店面本體）。以面板按鈕（進店玩一次／雜貨鋪收購／市集掛單看板）真的出現為準，
      // 不再把「點了名稱標籤」當成開成功：名稱標籤沒有點擊處理，點了不會有反應
      const SHOP_FRONT_RE = /進店玩一次|雜貨鋪收購|市集掛單看板/;
      const openShopFront = async () => {
        if (SHOP_FRONT_RE.test(await allText())) return 'already';
        const gb = await nodeInfo('Body_mkt_grocery');
        if (gb.found) {
          await pg.mouse.click(gb.px, gb.py); await sleep(1500);
          if (SHOP_FRONT_RE.test(await allText())) return 'node-center';
        }
        if (await clickText('^雜貨鋪$')) { await sleep(1500); if (SHOP_FRONT_RE.test(await allText())) return 'label'; }
        return null;
      };

      // 15b-3 雜貨鋪買一件：開店面 → 進店玩一次 → 小遊戲點一樣物品放進背籃 → 收籃 → 離開
      await optional('15b-life-grocery-buy', async () => {
        await dismissSeasonPopups();
        const via = await openShopFront();
        if (!via) {
          await shot(pg, '15b-grocery-missing');
          const msg = await notFound('雜貨鋪店面面板', SHOP_FRONT_RE.source);
          entry('雜貨鋪', '店面面板沒開出來', msg);
          throw new Error(msg);
        }
        entry('雜貨鋪', '店面面板已開', { via });
        await sleep(1000);
        await shot(pg, '15b-grocery-front');
        const enter = (await clickText('^進店玩一次$')) || (await clickText('^進店看看$'));
        if (!enter) {
          await shot(pg, '15b-grocery-enter-missing');
          const msg = await notFound('進店玩一次／進店看看', '^進店(玩一次|看看)$');
          entry('雜貨鋪', '進店按鈕找不到', msg);
          throw new Error(msg);
        }
        await sleep(2500);
        const item = await clickText('^(米袋|鹽包|布匹|陶罐|乾果|草鞋|茶餅|銅鍋)$');
        await sleep(800);
        const pack = await clickText('^收籃$');
        await sleep(3000);
        await shot(pg, '15b-grocery-result');
        const resultText = await allText();
        const bought = /獲得物品|銀兩 +|大成|小成|未成|結算中|這次沒有入帳/.test(resultText);
        entry('雜貨鋪買一件', bought ? '已買（小遊戲結算）' : '待實測', { item: !!item, pack: !!pack, visible: resultText.slice(0, 200) });
        const leave = await clickText('^(離開|關閉)$');
        await sleep(1500);
        if (!leave) entry('雜貨鋪離開', '找不到離開鈕', { visible: (await visibleTexts()) });
        return { item: !!item, pack: !!pack, bought };
      });

      // 15b-4 看市集：再開雜貨鋪店面面板，點「市集掛單看板」；看板有列「掛單／買家／行情」，或顯示「市集今天很安靜」
      await optional('15b-life-market', async () => {
        await dismissSeasonPopups();
        const via = await openShopFront();
        if (!via) {
          await shot(pg, '15b-market-front-missing');
          const msg = await notFound('雜貨鋪店面面板', SHOP_FRONT_RE.source);
          entry('市集掛單看板', '店面面板沒開出來', msg);
          throw new Error(msg);
        }
        const hit = await clickText('^(市集掛單看板|市集|掛單看板|看市集|市集看板)$');
        if (hit) await sleep(1500);
        await shot(pg, '15b-market');
        const t = await allText();
        const m = t.match(/市集今天很安靜|掛單|買家|行情/);
        if (!m) {
          const msg = `市集看板沒有列出掛單，也沒有「市集今天很安靜」；畫面文字：${t.slice(0, 300)}`;
          entry('市集掛單看板', '未見', msg);
          throw new Error(msg);
        }
        entry('市集掛單看板', m[0] === '市集今天很安靜' ? '顯示安靜字樣' : '有列掛單／行情', { matched: m[0], clickedEntry: !!hit, via });
        await clickText('^關閉$'); await sleep(800);
        return { matched: m[0] };
      });

      // 15b-5 欠薪徽章：只記錄，不算失敗（zh-TW.json 目前沒有欠薪相關字串，以文字比對記錄）
      await optional('15b-life-debt-badge', async () => {
        const t = await allText();
        const seen = /欠薪|欠款|拖欠|薪俸/.exec(t);
        entry('欠薪徽章', seen ? `可見：${seen[0]}` : '未見（只記錄）', { visible: t.slice(0, 160) });
        return { seen: !!seen };
      });

      // 15b-6 回大廳
      await optional('15b-life-back-lobby', async () => {
      await dismissSeasonPopups();
        for (let i = 0; i < 4 && (await scene()) !== 'LobbyScene'; i++) {
          if (!(await clickText(BACK_RE))) break;
          await sleep(1500);
        }
        await sleep(1000);
        const sc = await scene();
        if (sc !== 'LobbyScene') {
          await shot(pg, '15b-life-back-failed');
          const msg = await notFound('回大廳', BACK_RE);
          entry('生活圈回大廳', '失敗', msg);
          throw new Error(`回大廳後場景為 ${sc}：${msg}`);
        }
        entry('生活圈回大廳', '已回大廳');
        return { scene: sc };
      });
    }

    // C3／C4（checks）：生活圈府庫條（黃金＋銀兩）；雜貨鋪收購的空狀態與注入後的可賣清單
    if (groups.has('checks')) {
      await checkpoint('c3-life-treasury-bar', '生活圈右上府庫條顯示黃金與銀兩', async () => {
        if (!(await enterStreetForCheck())) return { status: 'FAIL', detail: '進不了生活圈（找不到「生活」「出去逛逛」）' };
        await sleep(1500);
        const t = await allText();
        const m = t.match(/黃金\s*(—|\d+)\s*銀兩\s*\d+/);
        if (!m) return { status: 'FAIL', detail: `生活圈畫面找不到「黃金 N 銀兩 N」府庫條：${t.slice(0, 200)}` };
        return { status: 'PASS', detail: `府庫條：${m[0]}` };
      });

      await checkpoint('c4-grocery-sell-panel', '雜貨鋪庫存空狀態引導；注入 1 件成品後可賣清單出現', async () => {
        if (!(await enterStreetForCheck())) return { status: 'FAIL', detail: '進不了生活圈' };
        let shop = await clickText('^雜貨鋪$');
        if (!shop) {
          const gb = await nodeInfo('Body_mkt_grocery');
          if (gb.found) { await pg.mouse.click(gb.px, gb.py); await sleep(1500); shop = true; }
        }
        if (!shop) return { status: 'FAIL', detail: '找不到雜貨鋪（文字「雜貨鋪」與節點 Body_mkt_grocery 都找不到）' };
        await sleep(2000);
        // 收購面板入口文字未在 zh-TW.json 逐一確認（life.market_sell.title 為「雜貨鋪收購」），依序試三個候選
        const sellOpen = (await clickText('^雜貨鋪收購$')) || (await clickText('^收購$')) || (await clickText('^賣東西$'));
        if (!sellOpen) return { status: 'FAIL', detail: '找不到收購入口（試過「雜貨鋪收購」「收購」「賣東西」）；畫面文字：' + (await allText()).slice(0, 200) };
        await sleep(1500);
        const t = await allText();
        if (!opts.injectedGoods) {
          // 空狀態：庫房沒有成品時的引導文案（life.market_sell.empty）與「去看生活技能」鈕
          const hasEmpty = /庫房還沒有成品/.test(t);
          const hasGuideBtn = /去看生活技能/.test(t);
          if (!hasEmpty) return { status: 'FAIL', detail: '庫存為空時找不到空狀態引導文案「庫房還沒有成品…」：' + t.slice(0, 200) };
          return { status: 'PASS', detail: `空狀態引導顯示；「去看生活技能」鈕${hasGuideBtn ? '有' : '無（未見）'}。注入成品請另跑 --injected-goods` };
        }
        // 已注入 1 件成品（僅供測試，操作者於啟動前以開發者工具存檔匯入）：空狀態應消失，出現可賣的「賣 1 個」鈕
        if (/庫房還沒有成品/.test(t)) return { status: 'FAIL', detail: '注入成品後仍顯示空狀態文案' };
        if (!/賣 1 個|全賣/.test(t)) return { status: 'FAIL', detail: '注入成品後找不到可賣清單（「賣 1 個」「全賣」）：' + t.slice(0, 200) };
        return { status: 'PASS', detail: '注入 1 件成品後出現可賣清單' };
      });
      // 收尾：關收購面板、回大廳，讓後面的步驟（16）從大廳開始
      await clickText('^離開$');
      await sleep(1000);
      await backToLobby();
    }

    // 16. 武將血脈（傳承）分頁（輔助）
    await step('16-general-detail-bloodline-tab', async () => {
      const r = { found: false };
      await dismissSeasonPopups();
      await clickText('^(返回大廳|返回|返回首頁)$');
      await sleep(1500);
      const gen = await clickText('^武將$');
      await sleep(2500);
      const card = await rm.tryClick({ name: '^GeneralCard', button: true }).catch(() => null);
      await sleep(2000);
      r.tabHit = !!(await clickText('^血脈$'));
      await sleep(2000);
      await shot(pg, '16-general-bloodline-tab');
      r.texts = (await allText()).slice(0, 400);
      r.navigated = { gen: !!gen, card: !!card };
      summary.bloodline = r;
      return r;
    });
  } catch (e) {
    note(`FATAL ${String(e).slice(0, 300)}`);
    summary.crash.push({ t: ts(), what: 'fatal', msg: String(e).slice(0, 300) });
  } finally {
    closing = true;
    const coreFailed = summary.steps.some((s) => !s.ok && /^(0[1-9]|1[0-6])-/.test(s.name));
    if (coreFailed || crashed) exitCode = 1;
    summary.finished = {
      crashed, exitCode, pageErrors: summary.pageErrors.length, consoleTotal: summary.console.total,
      checks: summary.checks.map((c) => `${c.id}:${c.status}`),
    };
    fs.writeFileSync(SUMMARY, JSON.stringify(summary, null, 2));
    await browser.close().catch(() => {});
    if (server) server.close();
    note('closed (browser + server) by script cleanup');
  }
  console.log(`summary: ${SUMMARY}`);
  process.exitCode = exitCode;
}

main().catch((e) => { console.error(e); process.exit(1); });
