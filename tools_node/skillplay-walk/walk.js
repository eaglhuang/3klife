// 技能玩法無頭走查：逐一用 ?lifeProto=open&skillPlay=<id> 打開 52 項玩法，
// 各拍 開始／做到一半／結束（或到時限）三張，並記錄主控台錯誤。
// 用法：node walk.js <base URL> <輸出資料夾> [id1,id2,...]
// 例：node walk.js http://127.0.0.1:8780 D:/out/walk tofu,flute,stargazing
const fs = require('fs');
const path = require('path');
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer-core');

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const base = process.argv[2] || 'http://127.0.0.1:8780';
const outDir = process.argv[3] || path.join(__dirname, 'out');
const ids = process.argv[4] ? process.argv[4].split(',') : [];
const CATALOG = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'life-skill-catalog.json');
const allIds = ids.length ? ids : (() => {
    const c = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
    const arr = Array.isArray(c) ? c : (c.skills || c.items || Object.values(c).find(Array.isArray));
    return arr.map((x) => x.id || x.skillId);
})();

// 登入畫面「點擊任意處進入」→ 大廳開場依序點的按鈕（名稱不分大小寫）
const OPENING = ['btnintronext', 'btncloseopeningletter', 'btndestinyroll', 'btnframe0', 'btndestinyconfirm', 'btnshowcasenext', 'btnnexttutorial'];

/** 走到生活層（LifeProtoLayer 出現）為止；回傳是否成功 */
async function driveToLife(page, limitSec = 150) {
    const t0 = Date.now();
    while (Date.now() - t0 < limitSec * 1000) {
        const st = await page.evaluate((opening) => {
            const cc = window.cc;
            if (!cc || !cc.director.getScene()) return { scene: '', found: false, clicks: [] };
            const scene = cc.director.getScene();
            const all = [];
            const walk = (n, d) => { if (d > 40) return; all.push(n); for (const c of n.children) walk(c, d + 1); };
            walk(scene, 0);
            const life = all.find((n) => n.name === 'LifeProtoLayer' && n.activeInHierarchy);
            if (life) return { scene: scene.name, found: true, clicks: [] };
            const clicks = [];
            if (scene.name === 'LoginScene') { clicks.push('__login__'); return { scene: scene.name, found: false, clicks }; }
            for (const key of opening) {
                const hit = all.find((n) => n.name.toLowerCase() === key && n.activeInHierarchy && n.getComponent(cc.Button));
                if (hit) { hit.emit('click', hit.getComponent(cc.Button)); clicks.push(key); break; }
            }
            return { scene: scene.name, found: false, clicks };
        }, OPENING);
        if (st.found) return true;
        if (st.clicks.includes('__login__')) await page.mouse.click(960, 540);
        await sleep(1.5);
    }
    return false;
}

const T_START = 12, T_MID = 22, T_END = 45; // 秒（開頁後）
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

(async () => {
    fs.mkdirSync(outDir, { recursive: true });
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], defaultViewport: { width: 1920, height: 1080 } });
    const report = [];
    for (const id of allIds) {
        const errors = [];
        const ctx = await browser.createBrowserContext();
        const page = await ctx.newPage();
        page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
        page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
        const url = `${base}/index.html?lifeProto=open&skillPlay=${encodeURIComponent(id)}&resetQuota=1`;
        const row = { id, url, shots: [], errors, note: '' };
        try {
            await page.goto(url, { waitUntil: 'load', timeout: 90000 });
            const ok = await driveToLife(page);
            if (!ok) row.note = '走不到生活層（登入／開場流程逾時）';
            await sleep(T_START);
            const s1 = path.join(outDir, `${id}-1-開始.png`); await page.screenshot({ path: s1 }); row.shots.push(s1);
            await sleep(T_MID - T_START);
            const s2 = path.join(outDir, `${id}-2-中途.png`); await page.screenshot({ path: s2 }); row.shots.push(s2);
            await sleep(T_END - T_MID);
            const s3 = path.join(outDir, `${id}-3-結束.png`); await page.screenshot({ path: s3 }); row.shots.push(s3);
        } catch (e) {
            row.note = `走查中斷：${e.message}`;
        }
        await ctx.close();
        if (!row.shots.length && !row.note) row.note = '無截圖';
        report.push(row);
        fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
        console.log(`${id}: shots=${row.shots.length} errors=${errors.length}${row.note ? ' ' + row.note : ''}`);
        for (const e of errors.slice(0, 5)) console.log('   ' + e.slice(0, 300));
    }
    await browser.close();
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
    const bad = report.filter((r) => r.errors.length || r.note || r.shots.length < 3).length;
    console.log(`done: ${report.length} plays, ${bad} with errors or missing shots`);
})();
