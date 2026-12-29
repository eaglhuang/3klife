'use strict';
// 持續session驅動：讀 cmd.txt 新增的行，每行一個指令，結果以 JSON 行附加到 out.txt
// 指令：list | tap 文字 | wait 文字 | shot 名稱 | import 檔案 | download 文字 | click x y | storage | size WxH | quit
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const lib = require('./ui-walk-lib.js');
const DIR = __dirname;
const CMD = path.join(DIR, 'cmd.txt');
const OUT = path.join(DIR, 'out.txt');
const URL = process.env.UIW_URL || 'http://127.0.0.1:8765/index.html?lang=zh-TW';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: lib.EXEC, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: lib.VIEW });
  const LOG = path.join(DIR, 'console.txt');
  page.on('console', (m) => fs.appendFileSync(LOG, `[console.${m.type()}] ${m.text().slice(0, 500)}\n`));
  page.on('pageerror', (e) => fs.appendFileSync(LOG, `[pageerror] ${String(e).slice(0, 800)}\n`));
  await page.goto(URL, { waitUntil: 'load' });
  await page.evaluate(lib.pageAcquireEngine);
  await page.waitForFunction(() => window.__uiwCC && window.__uiwCC.director && window.__uiwCC.director.getScene(), null, { timeout: 60000, polling: 250 });
  fs.writeFileSync(OUT, JSON.stringify({ ready: true }) + '\n');
  let seen = 0;
  for (;;) {
    const lines = fs.existsSync(CMD) ? fs.readFileSync(CMD, 'utf8').split('\n').filter((l) => l.length) : [];
    while (seen < lines.length) {
      const line = lines[seen++];
      const sp = line.indexOf(' ');
      const act = sp < 0 ? line : line.slice(0, sp);
      const arg = sp < 0 ? '' : line.slice(sp + 1).trim();
      let res;
      try {
        if (act === 'quit') { fs.appendFileSync(OUT, JSON.stringify({ quit: true }) + '\n'); await browser.close(); process.exit(0); }
        if (act === 'list') res = await lib.doList(page, {});
        else if (act === 'tap') res = await lib.doTap(page, arg);
        else if (act === 'wait') res = await lib.doWait(page, arg);
        else if (act === 'shot') { const b = await page.screenshot({ type: 'png' }); const f = path.join(DIR, 'shots', arg + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); res = { ok: true, file: f }; }
        else if (act === 'import') {
          const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 20000 }), lib.doTap(page, '匯入存檔').then((r) => { res = r; })]);
          await chooser.setFiles(arg);
          await sleep(2500);
          res = { ok: true, tap: res && res.ok, file: arg };
        }
        else if (act === 'download') {
          const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), lib.doTap(page, arg).then((r) => { res = r; })]);
          const f = path.join(DIR, 'downloads', dl.suggestedFilename()); fs.mkdirSync(path.dirname(f), { recursive: true }); await dl.saveAs(f);
          res = { ok: true, saved: f };
        }
        else if (act === 'click') {
          const [x, y] = arg.split(/\s+/).map(Number);
          await page.mouse.move(x, y); await sleep(100); await page.mouse.down(); await sleep(80); await page.mouse.up(); await sleep(1500);
          res = { ok: true, click: [x, y] };
        }
        else if (act === 'storage') {
          const info = await page.evaluate(async () => {
            const ls = {};
            for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = (localStorage.getItem(k) || '').length; }
            let dbs = null;
            try { dbs = await indexedDB.databases(); } catch (e) { dbs = String(e); }
            return { ls, dbs };
          });
          res = { ok: true, info };
        }
        else if (act === 'size') { const [w, h] = arg.split('x').map(Number); await page.setViewportSize({ width: w, height: h }); await sleep(1500); res = { ok: true, size: arg }; }
        else res = { ok: false, error: 'bad cmd' };
      } catch (e) { res = { ok: false, error: String(e && e.message ? e.message : e).slice(0, 300) }; }
      fs.appendFileSync(OUT, JSON.stringify({ n: seen, cmd: line, res }) + '\n');
    }
    await sleep(250);
  }
})();
