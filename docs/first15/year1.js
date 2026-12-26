#!/usr/bin/env node
'use strict';
/**
 * 首年「今天三件事」小卡檢查：小卡在哪一層、看不看得到、開著時直拿→橫拿有沒有重排、關掉小卡的對照組。
 * 用法：node year1.js --root <網頁版目錄> --profile <walk-out/new-portrait/profile> [--out walk-out/year1]
 * 換年（年度總結與典禮）牽涉隨機彈窗與戰鬥，沒做成腳本，做法寫在 README。
 */
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const root = opt('root', ''); const from = opt('profile', ''); const out = path.resolve(opt('out', 'walk-out/year1'));
if (!root || !from) { console.error('需要 --root 與 --profile'); process.exit(2); }
const PORT = Number(opt('port', 8765));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

(async () => {
    fs.rmSync(out, { recursive: true, force: true });
    const profile = path.join(out, 'profile');
    fs.cpSync(from, profile, { recursive: true, filter: (f) => !/Singleton(Lock|Cookie|Socket)$/.test(f) });
    const server = await lib.serve(root, PORT);
    const { context, page, cdp } = await lib.openPage(profile, 'portrait');
    const find = async (re) => (await page.evaluate(lib.readLabels)).reverse().find((l) => re.test(l.text));
    const rotate = async (orientation) => {
        const v = lib.VIEWS[orientation];
        await page.setViewportSize({ width: v.width, height: v.height });
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: v.type, angle: v.angle } });
        await sleep(30000);
    };
    const state = () => page.evaluate(() => {
        const canvas = cc.director.getScene().getChildByName('Canvas');
        const card = canvas.getChildByName('TodayThreeHost');
        const size = canvas.getComponent('cc.UITransform');
        const layers = {};
        const walk = (n) => { layers[n.layer] = (layers[n.layer] || 0) + 1; n.children.forEach(walk); };
        if (card) walk(card);
        return { canvas: [Math.round(size.width), Math.round(size.height)], canvasLayer: canvas.layer, cardActive: !!card?.activeInHierarchy, cardNodeLayers: layers };
    });
    const result = {};
    const shoot = async (name) => { result[name] = await state(); await page.screenshot({ path: path.join(out, `${name}.png`), scale: 'css' }); };
    try {
        await page.goto(`http://127.0.0.1:${PORT}/index.html`);
        const enter = async () => {
            let start; for (let i = 0; i < 180 && !(start = await find(/^開始遊戲$/)); i += 1) await sleep(1000);
            await page.touchscreen.tap(start.x, start.y);
            await sleep(25000);
            const offer = await find(/^婉拒$/);
            if (offer) { await page.touchscreen.tap(offer.x, offer.y); await sleep(5000); }
        };
        await enter();
        await shoot('1-portrait-card');
        await rotate('landscape'); await shoot('2-landscape-card');
        await rotate('portrait'); await shoot('3-back-portrait-card');
        await page.evaluate(() => { cc.director.getScene().getChildByName('Canvas').getChildByName('TodayThreeHost').active = false; });
        await rotate('landscape'); await shoot('4-landscape-card-off');
    } finally {
        fs.writeFileSync(path.join(out, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
        console.log(JSON.stringify(result));
        await context.close(); server.close();
    }
})();
