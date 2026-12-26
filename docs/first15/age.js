#!/usr/bin/env node
'use strict';
/**
 * 做「舊存檔」：拿走查留下的瀏覽器資料夾，用舊網頁版按「推進一季」玩到第二季。
 * 用法：node age.js --root <舊版目錄> --from <walk-out/.../profile> --out <新資料夾> [--port 8765]
 */
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const root = opt('root', ''); const from = opt('from', ''); const out = path.resolve(opt('out', 'walk-out/old-profile'));
if (!root || !from) { console.error('需要 --root 與 --from'); process.exit(2); }
const PORT = Number(opt('port', 8765));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** 推進一季前後可能跳出的窗（順序＝優先序） */
const POPUPS = [/^婉拒$/, /^先不要$/, /^稍後再說$/, /^(知道了|我知道了|收下|繼續|完成|確定)$/, /^點畫面任何地方收下$/, /^(關閉|略過|下一步)$/];

(async () => {
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(from, out, { recursive: true, filter: (f) => !/Singleton(Lock|Cookie|Socket)$/.test(f) });
    const server = await lib.serve(root, PORT);
    const { context, page } = await lib.openPage(out, 'portrait');
    const labels = () => page.evaluate(lib.readLabels);
    const find = async (re) => (await labels()).reverse().find((l) => re.test(l.text));
    const tap = async (hit) => { console.log(`點「${hit.text.slice(0, 20)}」`); await page.touchscreen.tap(hit.x, hit.y); await sleep(4000); };
    let ok = false;
    try {
        await page.goto(`http://127.0.0.1:${PORT}/index.html`);
        let start; for (let i = 0; i < 180 && !(start = await find(/^開始遊戲$/)); i += 1) await sleep(1000);
        await tap(start);
        await sleep(15000);
        for (let i = 0; i < 40 && !ok; i += 1) {
            let hit; for (const p of POPUPS) { hit = await find(p); if (hit) break; }
            const season = await find(/^第 \d+ 年 ?\d+ 季/);
            if (!hit && season && !/第 1 年 ?1 季/.test(season.text)) { ok = true; break; }
            const next = hit || await find(/^推進一季$/);
            if (next) await tap(next); else await sleep(3000);
            await page.screenshot({ path: `${out}-last.png`, scale: 'css' });
        }
        await sleep(8000);
        await page.screenshot({ path: `${out}-last.png`, scale: 'css' });
        console.log(ok ? '已到第二季' : '沒推到第二季', (await find(/^第 \d+ 年 ?\d+ 季/))?.text);
    } finally { await context.close(); server.close(); }
    process.exit(ok ? 0 : 1);
})();
