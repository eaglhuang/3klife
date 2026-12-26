'use strict';
/** 走查共用：靜態伺服器、手機模擬瀏覽器、讀畫面文字。讀字與伺服器沿用 C 線 docs/resource-probe/measure-detail-reopen.js。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };

/** 固定埠：存檔跟著「網址來源」走，換版與重開都要同一個埠 */
function serve(dir, port) {
    const base = path.resolve(dir);
    const server = http.createServer((req, res) => {
        const file = path.join(base, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\])+/, '') || 'index.html');
        if (!file.startsWith(base)) { res.writeHead(403); res.end(); return; }
        fs.readFile(file, (err, data) => {
            res.writeHead(err ? 404 : 200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
            res.end(err ? '' : data);
        });
    });
    return new Promise((done, fail) => { server.on('error', fail); server.listen(port, '127.0.0.1', () => done(server)); });
}

const VIEWS = { portrait: { width: 390, height: 844, type: 'portraitPrimary', angle: 0 }, landscape: { width: 844, height: 390, type: 'landscapePrimary', angle: 90 } };

async function openPage(userDataDir, orientation) {
    const v = VIEWS[orientation];
    const context = await chromium.launchPersistentContext(userDataDir, {
        viewport: { width: v.width, height: v.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
        userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36',
    });
    const page = context.pages()[0] || await context.newPage();
    const cdp = await context.newCDPSession(page);
    const emulate = async () => {
        // 橫拿一定要連 screenOrientation 一起設，否則遊戲以為還是直拿，拍到假的版面錯亂
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: v.type, angle: v.angle } });
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    };
    await emulate();
    return { context, page, cdp, view: v };
}

/** 頁面內：目前看得到的文字與它的螢幕座標（後面的蓋在前面上） */
const readLabels = () => {
    const cc = window.cc;
    const scene = cc && cc.director && cc.director.getScene();
    if (!scene) return [];
    const labels = [];
    const ratio = window.devicePixelRatio || 1;
    const canvas = document.getElementById('GameCanvas') || document.querySelector('canvas');
    const box = canvas.getBoundingClientRect();
    // 戰場有自己的鏡頭：每個字用「看得到它那一層」的鏡頭換算螢幕座標
    const cameras = scene.getComponentsInChildren(cc.Camera).filter((c) => c.enabledInHierarchy);
    const walk = (node) => {
        if (!node.active) return;
        const opacity = node.getComponent('cc.UIOpacity');
        if (opacity && opacity.opacity === 0) return;
        const label = node.getComponent(cc.Label) || node.getComponent(cc.RichText);
        const camera = label && label.string && cameras.filter((c) => c.visibility & node.layer).sort((a, b) => b.priority - a.priority)[0];
        if (camera) {
            const ui = node.getComponent('cc.UITransform');
            const world = ui ? ui.convertToWorldSpaceAR(new cc.Vec3((0.5 - ui.anchorX) * ui.width, (0.5 - ui.anchorY) * ui.height, 0)) : node.worldPosition;
            const p = camera.worldToScreen(world);
            const x = box.left + p.x / ratio;
            const y = box.top + box.height - p.y / ratio;
            labels.push({ text: String(label.string).replace(/<[^>]+>/g, ''), x: Math.round(x), y: Math.round(y) });
        }
        node.children.forEach(walk);
    };
    walk(scene);
    return labels.filter((l) => l.x >= 0 && l.y >= 0 && l.x <= window.innerWidth && l.y <= window.innerHeight);
};

module.exports = { serve, openPage, readLabels, VIEWS };
