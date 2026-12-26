#!/usr/bin/env node
'use strict';
/**
 * measure-detail-reopen：網頁版「大廳→武將名冊→武將詳情」開關 N 次，量記憶體與監聽數。
 *
 * 用法：node measure-detail-reopen.js (--root <網頁版目錄> | --url <網址>) [--landscape] [--rounds 20] [--out <資料夾>]
 * 需要 playwright，或 puppeteer-core 加環境變數 CHROME_PATH。
 *
 * 量法（第 0、5、10、15、20 次各一筆，都在關掉詳情、回到大廳時量，量前強制回收兩次）：
 *   heapMB      JS heap（CDP Runtime.getHeapUsage）
 *   nodes       場景樹節點數
 *   listeners   場景節點＋game／director／view／input 上的 Cocos 監聽數
 *   assets      cc.assetManager 快取筆數
 *   textureMB   gfx 貼圖記憶體（不在 JS heap；無頭軟體繪圖的數字只能互相比較）
 * 每次開啟都確認詳情真的開了、關掉後回到大廳；做不到就停下並以非 0 結束，不會默默少跑。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const rounds = Number(opt('rounds', 20));
const landscape = args.includes('--landscape');
const out = path.resolve(opt('out', 'measure-out'));
const root = opt('root', '');
let url = opt('url', '');
if (!url && !root) { console.error('需要 --root 或 --url'); process.exit(2); }

const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.css': 'text/css' };
function serve(dir) {
    const base = path.resolve(dir);
    const server = http.createServer((req, res) => {
        const file = path.join(base, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\])+/, '') || 'index.html');
        if (!file.startsWith(base)) { res.writeHead(403); res.end(); return; }
        fs.readFile(file, (err, data) => {
            res.writeHead(err ? 404 : 200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
            res.end(err ? '' : data);
        });
    });
    return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

async function openBrowser(viewport) {
    const flags = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'];
    try {
        const { chromium } = require('playwright');
        const browser = await chromium.launch({ args: flags, executablePath: process.env.CHROME_PATH || undefined });
        const page = await browser.newPage({ viewport });
        return { browser, page, cdp: await page.context().newCDPSession(page) };
    } catch (e) {
        if (e.code !== 'MODULE_NOT_FOUND') throw e;
        const browser = await require('puppeteer-core').launch({ args: [...flags, '--no-sandbox'], executablePath: process.env.CHROME_PATH, headless: true });
        const page = await browser.newPage();
        await page.setViewport(viewport);
        return { browser, page, cdp: await page.createCDPSession() };
    }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** 頁面內：目前看得到的文字與它的螢幕座標（由上層節點往下，後面的蓋在前面上） */
const readLabels = () => {
    const cc = window.cc;
    const scene = cc && cc.director.getScene();
    if (!scene) return [];
    const labels = [];
    const rect = cc.view.getViewportRect();
    const ratio = window.devicePixelRatio || 1;
    const walk = (node) => {
        if (!node.active) return;
        const opacity = node.getComponent(cc.UIOpacity);
        if (opacity && opacity.opacity === 0) return;
        const label = node.getComponent(cc.Label) || node.getComponent(cc.RichText);
        if (label && label.string) {
            // 有些文字節點沒有 UITransform，只能用節點世界座標（置中錨點）
            const ui = node.getComponent(cc.UITransform);
            const at = node.worldPosition;
            const dx = ui ? (0.5 - ui.anchorX) * ui.width : 0;
            const dy = ui ? (0.5 - ui.anchorY) * ui.height : 0;
            const x = ((at.x + dx) * cc.view.getScaleX() + rect.x) / ratio;
            const y = window.innerHeight - ((at.y + dy) * cc.view.getScaleY() + rect.y) / ratio;
            labels.push({ text: String(label.string).replace(/<[^>]+>/g, ''), x, y });
        }
        node.children.forEach(walk);
    };
    walk(scene);
    return labels.filter((l) => l.x >= 0 && l.y >= 0 && l.x <= window.innerWidth && l.y <= window.innerHeight);
};

const readCounts = () => {
    const cc = window.cc;
    let nodes = 0;
    let listeners = 0;
    const count = (target) => {
        const table = target && target._callbackTable;
        if (!table) return;
        for (const list of Object.values(table)) listeners += ((list && list.callbackInfos) || []).filter(Boolean).length;
    };
    const walk = (node) => {
        nodes++;
        const processor = node._eventProcessor;
        if (processor) { count(processor.bubblingTarget); count(processor.capturingTarget); }
        node.children.forEach(walk);
    };
    walk(cc.director.getScene());
    [cc.game, cc.director, cc.view, cc.input && cc.input._eventTarget].forEach(count);
    const memory = cc.director.root.device.memoryStatus;
    return { nodes, listeners, assets: cc.assetManager.assets.count, textureMB: +(memory.textureSize / 1048576).toFixed(1) };
};

const sceneNodeExists = (name) => {
    const find = (node) => (node.active && (node.name === name || node.children.some(find)));
    return find(window.cc.director.getScene());
};

/** 詳情畫面返回鈕是圖示沒有字：依節點名找（tallBack／hBack／back），回螢幕座標 */
const findDetailBack = () => {
    const cc = window.cc;
    const rect = cc.view.getViewportRect();
    const ratio = window.devicePixelRatio || 1;
    const find = (node, inside) => {
        if (!node.active) return null;
        if (inside && /^(Btn_)?(tallBack|hBack|back)$/.test(node.name)) return node;
        for (const child of node.children) {
            const hit = find(child, inside || node.name === 'GeneralDetailScreen');
            if (hit) return hit;
        }
        return null;
    };
    const node = find(cc.director.getScene(), false);
    if (!node) return null;
    const ui = node.getComponent(cc.UITransform);
    const at = node.worldPosition;
    const x = at.x + (ui ? (0.5 - ui.anchorX) * ui.width : 0);
    const y = at.y + (ui ? (0.5 - ui.anchorY) * ui.height : 0);
    return { x: (x * cc.view.getScaleX() + rect.x) / ratio, y: window.innerHeight - (y * cc.view.getScaleY() + rect.y) / ratio };
};

/** 開場到名冊：看到哪個字就點哪個（順序＝優先序） */
const ONBOARDING = [
    /【武將】趙雲/, /^就這樣$/, /^就在.+落腳$/, /^就說是.+$/, /^啟動宿命轉蛋$/, /^前往宿命轉蛋$/, /^確定.*全部收下$/,
    /^下一步$/, /^(知道了|完成|我知道了)$/, /^點畫面任何地方收下$/, /^開始遊戲$/, /^武將名冊$/, /^武將$/,
];

(async () => {
    fs.mkdirSync(out, { recursive: true });
    const server = url ? null : await serve(root);
    if (server) url = `http://127.0.0.1:${server.address().port}/index.html`;
    const viewport = landscape ? { width: 1280, height: 720 } : { width: 390, height: 844 };
    const { browser, page, cdp } = await openBrowser(viewport);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 300)));
    const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
    const labels = () => page.evaluate(readLabels);
    const click = async (hit) => { await page.mouse.click(hit.x, hit.y); };
    const samples = [];
    let code = 1;
    try {
        await page.goto(url);
        await page.waitForFunction(() => window.cc && window.cc.director.getScene(), { timeout: 120000 });

        const rosterTitle = /^武將(列表|名冊)/;
        const deadline = Date.now() + 8 * 60000;
        let inRoster = false;
        let lastKey = '';
        while (!inRoster && Date.now() < deadline) {
            await sleep(4000);
            const seen = await labels();
            if (seen.some((l) => rosterTitle.test(l.text)) && seen.some((l) => /^返回$/.test(l.text))) { inRoster = true; break; }
            let hit;
            for (const pattern of ONBOARDING) {
                hit = [...seen].reverse().find((l) => pattern.test(l.text));
                if (hit) break;
            }
            if (hit) {
                if (hit.text !== lastKey) console.log(`  點「${hit.text.slice(0, 20)}」`);
                lastKey = hit.text;
                await click(hit);
            }
        }
        if (!inRoster) { await shot('stuck'); throw new Error('走不到武將名冊（看 stuck.png）'); }
        await sleep(5000);
        await shot('roster');

        // 轉蛋結果是隨機的：取名冊左半邊、表頭以下第一個中文姓名
        const row = (await labels())
            .filter((l) => /^[\u4e00-\u9fff]{2,4}$/.test(l.text) && !/^(姓名|武力|智力|統率|政治|魅力|年齡|運氣|陣營|武將列表|武將名冊|武將姓名|最強兵種|返回)$/.test(l.text))
            .filter((l) => l.y > viewport.height * 0.12 && l.x < viewport.width * 0.5)
            .sort((a, b) => a.y - b.y)[0];
        if (!row) throw new Error('名冊上找不到任何武將姓名');
        const general = row.text;
        console.log(`  量測對象：${general}`);

        const measure = async (round) => {
            await cdp.send('HeapProfiler.collectGarbage');
            await sleep(500);
            await cdp.send('HeapProfiler.collectGarbage');
            const heap = await cdp.send('Runtime.getHeapUsage');
            const sample = { round, heapMB: +(heap.usedSize / 1048576).toFixed(1), ...(await page.evaluate(readCounts)) };
            samples.push(sample);
            console.log(JSON.stringify(sample));
        };

        /** 點到指定文字為止（最多等 30 秒） */
        const clickText = async (pattern, what) => {
            for (let i = 0; i < 30; i++) {
                const hit = (await labels()).reverse().find((l) => pattern.test(l.text));
                if (hit) { await click(hit); return; }
                await sleep(1000);
            }
            await shot('missing');
            throw new Error(`畫面上找不到「${what}」（看 missing.png）`);
        };
        const inLobby = async () => {
            const seen = await labels();
            return seen.some((l) => l.text === '武將') && !seen.some((l) => rosterTitle.test(l.text))
                && !(await page.evaluate(sceneNodeExists, 'GeneralDetailScreen'));
        };
        /** 關掉詳情回大廳：有的版本直接回大廳，有的先回名冊再按一次返回 */
        const toLobby = async (round) => {
            await sleep(2500);
            if ((await labels()).some((l) => rosterTitle.test(l.text))) { await clickText(/^返回$/, '返回'); await sleep(2500); }
            if (!(await inLobby())) { await shot('not-closed'); throw new Error(`第 ${round} 次：沒回到大廳（看 not-closed.png）`); }
        };
        const openDetail = async (round) => {
            await clickText(/^武將$/, '武將');
            await sleep(1000);
            await clickText(/^武將名冊$/, '武將名冊');
            await sleep(3000);
            await clickText(new RegExp(`^${general}$`), general);
            for (let i = 0; i < 30 && !(await page.evaluate(sceneNodeExists, 'GeneralDetailScreen')); i++) await sleep(1000);
            await sleep(2000);
            if (!(await page.evaluate(sceneNodeExists, 'GeneralDetailScreen'))) {
                await shot('no-new-detail');
                throw new Error(`第 ${round} 次：新的詳情畫面沒開（舊版只有直式才開；看 no-new-detail.png）`);
            }
        };
        const closeDetail = async (round) => {
            const back = await page.evaluate(findDetailBack);
            if (!back) { await shot('no-back'); throw new Error(`第 ${round} 次：找不到返回鈕（看 no-back.png）`); }
            await click(back);
            await toLobby(round);
        };

        // 名冊只用來挑人，先回大廳再量第 0 次
        await clickText(/^返回$/, '返回');
        await toLobby(0);
        await measure(0);
        for (let round = 1; round <= rounds; round++) {
            await openDetail(round);
            if (round === 1) await shot('detail');
            await closeDetail(round);
            if (round % 5 === 0 || round === rounds) await measure(round);
        }
        code = 0;
    } catch (e) {
        console.error(e.message);
    } finally {
        const result = { url, viewport, rounds, completed: code === 0, samples, pageErrors: pageErrors.slice(0, 20) };
        fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
        const fifth = samples.find((s) => s.round === 5);
        const last = samples[samples.length - 1];
        if (fifth && last && last.round > 5) {
            const diff = Object.fromEntries(Object.keys(fifth).filter((k) => k !== 'round').map((k) => [k, +(last[k] - fifth[k]).toFixed(1)]));
            console.log(`第 5 → ${last.round} 次增加：${JSON.stringify(diff)}`);
        }
        await browser.close();
        if (server) server.close();
        process.exit(code);
    }
})();
