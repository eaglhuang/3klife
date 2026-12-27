#!/usr/bin/env node
/**
 * tex-inventory.js — 換景貼圖清單：在無頭瀏覽器列出目前活著的貼圖與繪製次數，並可前後比對找沒歸還的圖。
 *
 * 用法：
 *   快照：node tools_node/qa/tex-inventory.js snap <建置資料夾> --out a.json [--scene LobbyScene] [--wait 6] [--port 8791]
 *         --scene 先 director.loadScene 再等 --wait 秒；沒給就量啟動後目前場景。
 *   走一圈：node tools_node/qa/tex-inventory.js cycle <建置資料夾> --scenes LobbyScene,BattleScene,LobbyScene --out-dir out/
 *         依序換景，每次換完存快照，最後印出「回到第一個場景後多出來的貼圖」（疑似沒歸還）。
 *   比對：node tools_node/qa/tex-inventory.js diff a.json b.json
 * 每張貼圖列：名稱、uuid、尺寸、是否壓縮（ASTC 等）、估計顯存 MB、解碼原圖 MB（還握著 HTMLImage／ImageBitmap 時）、refCount、場上使用者（節點路徑前 3 個）。
 * 另列：繪製次數（連續 --frames 幀的最小／平均／最大，超過 --dc-limit 預設 200 標紅）、顯存與解碼原圖合計。
 * Chrome 路徑可用環境變數 TEX_QA_CHROME 指定。需要建置裡有全域 cc（web-desktop／web-mobile 建置皆有）。
 * 出包附表：把 snap 輸出的 .md 貼進 PR 說明（--md 另存 Markdown）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.astc': 'application/octet-stream', '.css': 'text/css', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

/** 頁面內執行：回傳貼圖清單與繪製次數。字串形式方便 puppeteer 注入。 */
const COLLECT = `(async (frames) => {
  const cc = window.cc; const out = { textures: [], drawCalls: [], scene: null };
  out.scene = cc.director.getScene() && cc.director.getScene().name;
  const dev = cc.director.root.device;
  for (let i = 0; i < frames; i++) { await new Promise((r) => requestAnimationFrame(r)); out.drawCalls.push(dev.numDrawCalls); }
  // 場上使用者：貼圖 uuid -> 節點路徑
  const users = new Map();
  const pathOf = (n) => { const p = []; let x = n; while (x && p.length < 5) { p.unshift(x.name); x = x.parent; } return p.join('/'); };
  const add = (t, n) => { if (!t) return; const k = t._uuid || t.uuid || t.name; let a = users.get(k); if (!a) users.set(k, a = []); if (a.length < 3) a.push(pathOf(n)); };
  const walk = (n) => { if (n.activeInHierarchy) n.components.forEach((c) => {
    try {
      if (c.spriteFrame && c.spriteFrame.texture) add(c.spriteFrame.texture, n);
      else if (c.skeletonData && c.skeletonData.textures) c.skeletonData.textures.forEach((t) => add(t, n));
      else if (c.ttfSpriteFrame && c.ttfSpriteFrame.texture) add(c.ttfSpriteFrame.texture, n);
    } catch (e) {} });
    n.children.forEach(walk); };
  const scene = cc.director.getScene(); if (scene) walk(scene);
  const bytesOfImage = (img) => { const d = img && img.data; if (!d) return 0; if (ArrayBuffer.isView(d) || d instanceof ArrayBuffer) return 0; const w = d.width || img.width, h = d.height || img.height; return (w || 0) * (h || 0) * 4; };
  cc.assetManager.assets.forEach((a, key) => {
    try {
      if (a instanceof cc.Texture2D) {
        const img = a.image; const compressed = !!(img && img.isCompressed);
        const w = a.width, h = a.height; const mips = Math.max(1, (a.mipmaps && a.mipmaps.length) || 1);
        let gpu = w * h * 4 * (mips > 1 ? 1.33 : 1);
        if (compressed && img.data) gpu = (img.data.byteLength || (img.data._data && img.data._data.byteLength) || 0);
        out.textures.push({ kind: 'Texture2D', name: a.name || '', uuid: a._uuid || key, w, h, compressed, gpuMB: gpu / 1048576, decodedMB: compressed ? 0 : bytesOfImage(img) / 1048576, refCount: a.refCount, users: users.get(a._uuid || key) || [] });
      }
    } catch (e) {}
  });
  const dc = out.drawCalls; out.dc = { min: Math.min(...dc), max: Math.max(...dc), avg: dc.reduce((s, v) => s + v, 0) / dc.length };
  return out; })`;

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { o[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; } else o._.push(a);
  }
  return o;
}

function serve(dir, port) {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
      fs.readFile(p, (e, d) => {
        if (e) { res.statusCode = 404; res.end(); return; }
        res.setHeader('Content-Type', MIME[path.extname(p).toLowerCase()] || 'application/octet-stream');
        res.end(d);
      });
    }).listen(port, () => resolve(s));
  });
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** gpuArgs 預設走真 GPU（D3D11）；要驗 ASTC 路徑改傳 ['--use-angle=swiftshader','--enable-unsafe-swiftshader']（SwiftShader 才有 ASTC） */
async function openPage(puppeteer, dir, port, gpuArgs = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'], viewport = { width: 390, height: 844 }) {
  const server = await serve(dir, port);
  const browser = await puppeteer.launch({
    executablePath: process.env.TEX_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: [...gpuArgs, '--no-sandbox'],
    defaultViewport: viewport,
  });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/index.html`, { waitUntil: 'load' });
  for (let k = 0; k < 180; k++) {
    await delay(1000);
    const ok = await page.evaluate(() => !!(window.cc && cc.director && cc.director.getScene() && cc.director.root)).catch(() => false);
    if (ok) break;
  }
  return { server, browser, page };
}

async function snapshot(page, opts = {}) {
  if (opts.scene) { await page.evaluate((n) => cc.director.loadScene(n), opts.scene); }
  await delay(((opts.wait ?? 6)) * 1000);
  return page.evaluate(`${COLLECT}(${Number(opts.frames ?? 30)})`);
}

function summarize(snap, dcLimit = 200) {
  const t = snap.textures;
  const sum = (f) => t.reduce((s, x) => s + f(x), 0);
  return {
    scene: snap.scene, count: t.length, compressed: t.filter((x) => x.compressed).length,
    gpuMB: +sum((x) => x.gpuMB).toFixed(1), decodedMB: +sum((x) => x.decodedMB).toFixed(1),
    dc: snap.dc, dcOver: snap.dc.max > dcLimit,
  };
}

function toMarkdown(snap, dcLimit = 200, top = 30) {
  const s = summarize(snap, dcLimit);
  const lines = [
    `場景 ${s.scene}：貼圖 ${s.count} 張（壓縮 ${s.compressed}），顯存約 ${s.gpuMB}MB，解碼原圖約 ${s.decodedMB}MB`,
    `繪製次數：最小 ${snap.dc.min}／平均 ${snap.dc.avg.toFixed(0)}／最大 ${snap.dc.max}（上限 ${dcLimit}${s.dcOver ? '，超標' : ''}）`,
    '', '| 貼圖 | 尺寸 | 壓縮 | 顯存MB | 解碼原圖MB | refCount | 場上使用者 |', '|---|---|---|---|---|---|---|',
  ];
  [...snap.textures].sort((a, b) => (b.gpuMB + b.decodedMB) - (a.gpuMB + a.decodedMB)).slice(0, top).forEach((x) => {
    lines.push(`| ${x.name || x.uuid} | ${x.w}x${x.h} | ${x.compressed ? '是' : '否'} | ${x.gpuMB.toFixed(2)} | ${x.decodedMB.toFixed(2)} | ${x.refCount} | ${(x.users || []).join('；')} |`);
  });
  return lines.join('\n');
}

/** 比對：b 有、a 沒有的貼圖（新增）、a 有 b 沒有的（已放掉）。 */
function diffSnapshots(a, b) {
  const ka = new Map(a.textures.map((x) => [x.uuid, x]));
  const kb = new Map(b.textures.map((x) => [x.uuid, x]));
  const added = b.textures.filter((x) => !ka.has(x.uuid));
  const released = a.textures.filter((x) => !kb.has(x.uuid));
  const mb = (arr) => +arr.reduce((s, x) => s + x.gpuMB + x.decodedMB, 0).toFixed(1);
  return { added, released, addedMB: mb(added), releasedMB: mb(released) };
}

function printDiff(d, titleA, titleB) {
  console.log(`比對 ${titleA} → ${titleB}：新增 ${d.added.length} 張（${d.addedMB}MB），放掉 ${d.released.length} 張（${d.releasedMB}MB）`);
  [...d.added].sort((x, y) => (y.gpuMB + y.decodedMB) - (x.gpuMB + x.decodedMB)).slice(0, 40).forEach((x) => {
    console.log(`  + ${x.name || x.uuid} ${x.w}x${x.h} ${x.compressed ? '壓縮' : '未壓縮'} ${(x.gpuMB + x.decodedMB).toFixed(2)}MB ref=${x.refCount} 使用者=${(x.users || []).join('；') || '（場上沒人用）'}`);
  });
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const [cmd, a1, a2] = o._;
  if (cmd === 'diff') {
    const A = JSON.parse(fs.readFileSync(a1, 'utf8')); const B = JSON.parse(fs.readFileSync(a2, 'utf8'));
    printDiff(diffSnapshots(A, B), a1, a2);
    return 0;
  }
  if (cmd !== 'snap' && cmd !== 'cycle') { console.error('用法：snap <建置資料夾> --out a.json | cycle <建置資料夾> --scenes A,B,A | diff a.json b.json'); return 2; }
  const puppeteer = require('puppeteer-core');
  const { server, browser, page } = await openPage(puppeteer, path.resolve(a1), Number(o.port || 8791));
  try {
    if (cmd === 'snap') {
      const snap = await snapshot(page, { scene: o.scene, wait: o.wait !== undefined ? Number(o.wait) : 6, frames: o.frames });
      if (o.out) fs.writeFileSync(o.out, JSON.stringify(snap)); if (o.md) fs.writeFileSync(o.md, toMarkdown(snap, Number(o['dc-limit'] || 200)));
      console.log(toMarkdown(snap, Number(o['dc-limit'] || 200)));
      return 0;
    }
    const scenes = String(o.scenes || '').split(',').filter(Boolean);
    if (scenes.length < 2) { console.error('--scenes 至少兩個，最後一個通常回到第一個'); return 2; }
    const outDir = path.resolve(o['out-dir'] || '.'); fs.mkdirSync(outDir, { recursive: true });
    const snaps = [];
    for (const [i, sc] of scenes.entries()) {
      const s = await snapshot(page, { scene: i === 0 && o.first === 'current' ? null : sc, wait: o.wait !== undefined ? Number(o.wait) : 6, frames: o.frames });
      fs.writeFileSync(path.join(outDir, `snap-${i}-${sc}.json`), JSON.stringify(s)); snaps.push(s);
      const sm = summarize(s, Number(o['dc-limit'] || 200)); console.log(`#${i} ${sc}: 貼圖 ${sm.count}（壓縮 ${sm.compressed}）顯存 ${sm.gpuMB}MB 解碼原圖 ${sm.decodedMB}MB 繪製 ${sm.dc.min}/${sm.dc.avg.toFixed(0)}/${sm.dc.max}${sm.dcOver ? ' 超標' : ''}`);
    }
    console.log('--- 回到第一個場景後，比起第一次多出來的貼圖（疑似沒歸還）');
    printDiff(diffSnapshots(snaps[0], snaps[snaps.length - 1]), '#0', `#${snaps.length - 1}`);
    return 0;
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

if (require.main === module) main().then((c) => process.exit(c), (e) => { console.error(`[tex-inventory] 失敗：${e.message}`); process.exit(1); });
module.exports = { diffSnapshots, summarize, toMarkdown, parseArgs, openPage, snapshot, COLLECT };
