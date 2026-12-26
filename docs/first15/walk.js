#!/usr/bin/env node
'use strict';
/**
 * 新玩家前 15 分鐘走查：開場 → 抽卡 → 第一場戰鬥 → 領獎 → 大廳 → 生活圈跟一個人互動 → 重新整理接續。
 *
 * 用法：node walk.js --root <網頁版目錄> [--orient portrait|landscape] [--profile <舊存檔的瀏覽器資料夾>] [--out <資料夾>] [--port 8765]
 * 每個點擊都截圖、比對 3 秒後畫面有沒有變、收 console 錯誤與頁面自己重載。輸出 result.json、sheet.png。
 */
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const root = opt('root', '');
if (!root) { console.error('需要 --root <網頁版目錄>'); process.exit(2); }
const orient = opt('orient', 'portrait');
const save = opt('profile', '') ? 'old' : 'new';
const out = path.resolve(opt('out', `walk-out/${save}-${orient}`));
const PORT = Number(opt('port', 8765));

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const version = (dir) => { try { return fs.readFileSync(path.join(dir, 'version.json'), 'utf8').trim(); } catch { return '?'; } };

/** 開場一路點到大廳（順序＝優先序） */
const OPENING = [/【武將】趙雲/, /^就這樣$/, /^就在.+落腳$/, /^就說是.+$/, /^啟動宿命轉蛋$/, /^前往宿命轉蛋$/, /^確定.*全部收下$/, /^下一步$/, /^(知道了|完成|我知道了)$/, /^點畫面任何地方收下$/, /^開始遊戲$/, /^出征$/];
/** 擋路的彈窗：走到哪看到就關 */
const POPUPS = [/^婉拒$/, /^先不要$/, /^(知道了|我知道了)$/, /^點畫面任何地方收下$/, /^稍後再說$/];

async function run() {
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(path.join(out, 'steps'), { recursive: true });
    const profile = path.join(out, 'profile');
    // 舊存檔：把先前走查留下的瀏覽器資料夾複製過來沿用（原資料夾不動）
    if (opt('profile', '')) fs.cpSync(opt('profile'), profile, { recursive: true, filter: (f) => !/Singleton(Lock|Cookie|Socket)$/.test(f) });
    const result = { orient, save, build: version(root), startedAt: new Date().toISOString(), steps: [], stuck: [], offers: [], checks: {}, consoleErrors: {}, unexpectedReloads: [], reopen: null, completed: false, failedAt: null };

    let server = await lib.serve(root, PORT);
    const session = await lib.openPage(profile, orient);
    const { page } = session;
    let loads = 0; let expectedLoads = 0; let stepName = 'boot';
    page.on('load', () => { loads += 1; if (loads > expectedLoads) result.unexpectedReloads.push({ step: stepName, at: new Date().toISOString() }); });
    const error = (text) => { const k = text.slice(0, 160); (result.consoleErrors[k] ||= { count: 0, firstStep: stepName }).count += 1; };
    page.on('pageerror', (e) => error(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') error(m.text()); });

    const labels = () => page.evaluate(lib.readLabels);
    const find = async (re) => (await labels()).reverse().find((l) => re.test(l.text));
    const shot = () => page.screenshot({ scale: 'css' });
    const differ = await session.context.newPage();
    await page.bringToFront();
    /** 兩張截圖有幾成像素不同（大廳有飄花瓣，不能要求完全一樣） */
    const changed = (a, b) => differ.evaluate(async ([x, y]) => {
        const load = async (s) => createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
        const [i, j] = await Promise.all([load(x), load(y)]);
        const data = (img) => { const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
        const p = data(i); const q = data(j); let n = 0;
        for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 30) n += 1;
        return n / (p.length / 4);
    }, [a.toString('base64'), b.toString('base64')]);

    let index = 0;
    const record = async (name, note) => {
        index += 1;
        const file = `steps/${String(index).padStart(2, '0')}-${name}.png`;
        await page.screenshot({ path: path.join(out, file), scale: 'css' });
        result.steps.push({ index, name, file, atSec: Math.round((Date.now() - t0) / 1000), ...note });
        console.log(`${index} ${name}${note && note.tapped ? ` 點「${note.tapped}」` : ''}${note && note.noChange ? '  ★3 秒沒變' : ''}`);
    };
    /** 點一個座標，3 秒後畫面幾乎沒變就記一筆 */
    const tapAt = async (name, x, y, text) => {
        stepName = name;
        const words = async () => (await labels()).map((l) => l.text).join('|');
        const before = await shot(); const textBefore = await words();
        await page.touchscreen.tap(x, y);
        await sleep(3000);
        const ratio = await changed(before, await shot());
        // 只換一行台詞時像素變化不到 1%，所以畫面和文字都沒變才算
        const noChange = ratio < 0.01 && textBefore === await words();
        await record(name, { tapped: text, changedRatio: +ratio.toFixed(3), noChange });
        if (noChange) result.stuck.push({ step: name, tapped: text, file: result.steps.at(-1).file });
        return noChange;
    };
    const waitFor = async (re, seconds) => {
        for (let i = 0; i < seconds; i += 1) { const hit = await find(re); if (hit) return hit; await sleep(1000); }
        throw new Error(`等不到畫面文字 ${re}`);
    };
    const tap = async (name, re, seconds = 40) => { const hit = await waitFor(re, seconds); return tapAt(name, hit.x, hit.y, hit.text.slice(0, 20)); };
    const clearPopups = async () => {
        for (let i = 0; i < 4; i += 1) {
            let hit; for (const p of POPUPS) { hit = await find(p); if (hit) break; }
            if (!hit) return;
            const price = await find(/^售價 /);
            if (price) result.offers.push({ atSec: Math.round((Date.now() - t0) / 1000), price: price.text, season: (await find(/^第 \d+ 年 ?\d+ 季/))?.text ?? null, afterReloads: Math.max(0, expectedLoads - 1) });
            if (await tapAt('popup', hit.x, hit.y, hit.text.slice(0, 20))) return; // 點了沒反應（被別的畫面蓋住）就不再重點
        }
    };
    /** 大廳要乾淨：彈窗會晚幾秒才跳出來，連續兩次（相隔 5 秒）沒有彈窗才算 */
    const settleLobby = async () => {
        await waitFor(/^出去逛逛$/, 90);
        for (let calm = 0, i = 0; calm < 2 && i < 12; i += 1) {
            await sleep(5000);
            let pop; for (const p of POPUPS) { pop = await find(p); if (pop) break; }
            if (pop) { calm = 0; await clearPopups(); } else calm += 1;
        }
    };
    const inLobby = async () => !!(await find(/^首年目標/)) && !!(await find(/^出征$/));
    const boot = async (name) => {
        stepName = name; expectedLoads += 1;
        if (name === 'open') await page.goto(`http://127.0.0.1:${PORT}/index.html`); else await page.reload();
        await waitFor(/^開始遊戲$/, 180);
        await record(name, {});
    };
    const summary = async () => ({
        topBar: (await labels()).filter((l) => /^(第 \d+ 年|首年目標|金 |銀兩 |玉 |糧草 |兵 )/.test(l.text) || /^[\d,]{3,}$/.test(l.text)).map((l) => l.text),
        goal: (await find(/^首年目標/))?.text ?? null,
        // 要玩家選的事件窗（蓋住首年目標時 goal 會是 null）
        eventPopup: !!(await find(/^嚴詞拒絕$/)),
        street: (await find(/^第 \d+ 年 [春夏秋冬] 季/))?.text ?? null,
        storage: await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k).length]))),
    });

    const t0 = Date.now();
    try {
        await boot('open');
        if (save === 'new') {
            // ── 開場到大廳 ──
            let calm = 0;
            for (let i = 0; i < 40 && calm < 2; i += 1) {
                // 大廳要連續兩次看到、而且沒有彈窗蓋著才算到了（每日補給會晚一點才跳出來）
                let pop; for (const p of POPUPS) { pop = await find(p); if (pop) break; }
                if (!pop && await inLobby()) { calm += 1; await sleep(4000); continue; }
                calm = 0;
                let hit; for (const p of OPENING) { hit = await find(p); if (hit) break; }
                if (!hit) { await sleep(3000); continue; }
                await tapAt('opening', hit.x, hit.y, hit.text.slice(0, 20));
            }
            if (!(await inLobby())) throw new Error('開場走不到大廳');
            await record('lobby-first', {});
            // ── 第一場戰鬥 ──
            await tap('goal-go', /^前往$/);
            if (!(await find(/^出戰$/))) { await sleep(5000); await clearPopups(); if (!(await find(/^出戰$/))) await tap('goal-go-again', /^前往$/); }
            await tap('sortie', /^出戰$/);
            await waitFor(/第 \d+ 回合/, 90);
            await record('battle-start', { labels: (await labels()).map((l) => l.text) });
            await sleep(20000); // 進場演出中按「自動」不會生效
            await tap('battle-auto', /^(自動|代打)$/);
            for (let i = 0; i < 2; i += 1) {
                let moved = false;
                for (let j = 0; j < 45 && !moved; j += 1) { await sleep(1000); moved = !(await find(/^第 1 回合$/)); }
                if (moved) break;
                result.stuck.push({ step: 'battle-auto', tapped: '自動', file: result.steps.at(-1).file, note: '45 秒後仍在第 1 回合' });
                await tap('battle-auto-again', /^(自動|代打)$/);
            }
            await waitFor(/^(返回首頁|再來一場|重新挑戰)$/, 420);
            await record('battle-result', { victory: !!(await find(/勝利/)), labels: (await labels()).map((l) => l.text).slice(-40) });
            await tap('claim', /^返回首頁$/);
            if (process.env.BATTLE_ONLY) { result.completed = true; return true; } // 只量首戰勝負
            await sleep(5000);
            // ── 戰後俘虜（有才處理） ──
            if (await find(/^戰後俘虜$/)) {
                await tap('captive-release', /^放走$/);
                const still = await tap('captive-confirm', /^就放走$/);
                // 固定檢查點：「花 N 黃金學這招？」要自己留在最上層（等 15 秒），按「先不要」關得掉、不扣錢
                const title = () => find(/黃金學這招/);
                const gold = async () => (await find(/^黃金 [\d,]+$/))?.text ?? null;
                const check = { shown: !!(await title()), goldBefore: await gold() };
                await sleep(15000); await record('epiphany-15s', {});
                const no = await find(/^先不要$/);
                if (no && process.env.EPI_LOG) { // 掛觸控紀錄：沒 start＝上面有東西蓋著；start 後 cancel＝被別的處理器搶走
                    console.log('EPI hook', await page.evaluate(() => {
                        window.__epi = []; const found = [];
                        const walk = (n, path) => { const l = n.getComponent('cc.Label'); if (l && l.string === '先不要' && n.activeInHierarchy) found.push([n, path]); n.children.forEach((c) => walk(c, `${path}/${c.name}`)); };
                        walk(cc.director.getScene(), '');
                        const paths = [];
                        for (const [n, path] of found) { let b = n; while (b && !b.getComponent('cc.Button')) b = b.parent; const t = b || n; paths.push(path);
                            for (const e of ['touch-start', 'touch-end', 'touch-cancel', 'click']) t.on(e, () => window.__epi.push(`${e}@${t.name}`)); }
                        // 只在本來就會收觸控的節點上多掛一筆（不改變誰能收），看第一下被誰收走
                        const order = (n, path) => { if (n.activeInHierarchy && (n.hasEventListener('touch-start') || n.getComponent('cc.BlockInputEvents'))) { window.__listeners.push(path); n.on('touch-start', () => window.__epi.push(`hit:${path}`)); } n.children.forEach((c) => order(c, `${path}/${c.name}`)); };
                        window.__listeners = []; order(cc.director.getScene(), '');
                        for (const e of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(e, () => window.__epi.push(`dom:${e}`), true);
                        return paths.join(' , ') || '找不到按鈕';
                    }));
                }
                if (no) await tapAt('epiphany-no', no.x, no.y, '先不要');
                if (no && process.env.EPI_LOG) console.log('EPI log', JSON.stringify(await page.evaluate(() => window.__epi)), 'closed', !(await title()), 'listeners', JSON.stringify(await page.evaluate(() => window.__listeners)));
                if (no && process.env.EPI_LOG) { result.completed = true; return true; }
                check.closedByNo = check.shown && !(await title());
                check.goldAfter = await gold();
                check.pass = check.closedByNo && check.goldBefore === check.goldAfter;
                result.checks.epiphany = check;
                if (still && await find(/^‹ 回大廳$/)) await tap('captive-back', /^‹ 回大廳$/);
                await clearPopups();
                if (await find(/^戰後俘虜$/) && !(await inLobby())) await tap('captive-back', /^‹ 回大廳$/);
            }
        } else {
            await tap('title', /^開始遊戲$/);
        }
        await settleLobby();
        await record('lobby', {});
        // ── 生活圈：找一個人閒聊 ──
        await tap('street', /^出去逛逛$/);
        await waitFor(/大街$/, 40);
        await sleep(5000);
        await clearPopups();
        const v = session.view;
        // 大街畫在大廳上面：只取大街自己那一段（第一棟建築到標題列之間），才不會點到底下大廳看不見的名字
        const onStreet = async () => { const all = await labels(); const from = all.findIndex((l) => /^(客棧|布莊)$/.test(l.text)); const to = all.findIndex((l) => /・大街$/.test(l.text)); return from < 0 ? [] : all.slice(from, to > from ? to : all.length); };
        const names = (await onStreet()).filter((l) => /^[\u4e00-\u9fff]{2,4}$/.test(l.text) && l.y > v.height * 0.3 && l.y < v.height * 0.8 && !/^(客棧|布莊|茶館|酒樓|過去看看|城市地圖|我的作品|找人|離開|打招呼|起鬨|裝沒看到)$/.test(l.text));
        let talked = false;
        for (const who of names.slice(0, 8)) {
            const skip = await find(/^裝沒看到$/);
            if (skip) await tapAt('street-event-skip', skip.x, skip.y, '裝沒看到');
            await tapAt('street-person', who.x, who.y - 34, `${who.text} 頭像`);
            if (await find(/^閒聊$/)) { talked = true; break; }
        }
        if (!talked) throw new Error(`大街上點不到可以閒聊的人（試了 ${names.map((n) => n.text).join('、')}）`);
        await tap('chat', /^閒聊$/);
        await record('chat-after', { bond: (await find(/^交情/))?.text ?? null });
        await tap('chat-leave', /^(離開|返回)$/); // v61 起改叫「返回」
        const streetDate = (await find(/^第 \d+ 年 [春夏秋冬] 季/))?.text ?? null;
        result.streetDate = streetDate;
        await tap('street-back', /^‹ 回大廳$/);
        await settleLobby();
        // ── 存檔與重新整理 ──
        const before = await summary();
        await record('before-reload', {});
        await boot('reload');
        await tap('title-again', /^開始遊戲$/);
        await settleLobby();
        const after = await summary();
        await record('after-reload', {});
        // 只比季別與資源；首年目標兩邊都看得到才比
        const bar = (s) => [...new Set(s.topBar.filter((t) => !t.startsWith('首年目標')))].sort().join();
        result.reopen = { kept: bar(before) === bar(after) && (!before.goal || !after.goal || before.goal === after.goal), before, after };
        result.completed = true;
    } catch (e) {
        result.failedAt = { step: stepName, message: e.message };
        console.error(e.message);
        await record('failed', { labels: (await labels().catch(() => [])).map((l) => l.text).slice(-60) }).catch(() => {});
    } finally {
        result.seconds = Math.round((Date.now() - t0) / 1000);
        fs.writeFileSync(path.join(out, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
        await sheet(differ, result).catch((e) => console.error(`拼圖失敗：${e.message}`));
        await session.context.close();
        server.close();
    }
    return result.completed;
}

/** 把每一步的截圖拼成一張 */
async function sheet(page, result) {
    const cells = result.steps.map((s) => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(out, s.file)).toString('base64')}"><figcaption${s.noChange ? ' style="color:#c00"' : ''}>${s.index} ${s.name} ${s.atSec}s${s.noChange ? '（3 秒沒變）' : ''}<br>${s.tapped || ''}</figcaption></figure>`).join('');
    const w = orient === 'portrait' ? 195 : 422;
    await page.setViewportSize({ width: orient === 'portrait' ? 1280 : 1720, height: 800 });
    await page.setContent(`<style>body{margin:0;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:8px;padding:8px;background:#fff}figure{margin:0;width:${w}px}img{width:100%}</style>${cells}`);
    await page.screenshot({ path: path.join(out, 'sheet.png'), fullPage: true });
}

run().then((ok) => process.exit(ok ? 0 : 1));
