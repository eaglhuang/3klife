#!/usr/bin/env node
/**
 * draw-call-breakdown.js — 戰場 draw call 來源分解（PROG-2-10338）
 *
 * 用法：node tools_node/battle-qa/draw-call-breakdown.js <web-desktop 建置資料夾> <埠號> <標籤> [自動戰鬥秒數=8]
 * 輸出：<OUT 或 建置資料夾同層>/dc-<標籤>.json、dc-<標籤>.png
 *
 * 量測方法（同一種子、同回合）：
 *   1. 起一個靜態伺服器載入建置，進 BattleScene，種子固定 Math.random（mulberry32），生雙方 5 路×3 單位，開自動戰鬥跑 N 秒後暫停 director。
 *   2. 在頁面載入前包住 WebGL2 的 bindTexture／useProgram／drawElements，暫停後錄 1 幀：每個 draw 的
 *      program、綁定貼圖、索引數。貼圖用 cc 的 Texture2D／SpriteFrame／動態圖集／Spine 貼圖反查名稱。
 *   3. 依繪製順序走一遍 Canvas 的 Label／Sprite／Graphics／Skeleton 渲染元件，輸出前 N 個 batch 對應的節點路徑估算。
 *   4. 同時用 numDrawCalls（gfx device）當總數驗證，並統計節點數。
 */
'use strict';
const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [buildDir, port, tag, autoSec = '8'] = process.argv.slice(2);
if (!buildDir || !port || !tag) { console.error('用法：node draw-call-breakdown.js <buildDir> <port> <tag> [autoSec]'); process.exit(2); }
const OUT = process.env.OUT || path.resolve(buildDir, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.css': 'text/css', '.webp': 'image/webp', '.ico': 'image/x-icon', '.atlas': 'text/plain', '.skel': 'application/octet-stream', '.bin': 'application/octet-stream', '.cconb': 'application/octet-stream', '.ttf': 'font/ttf', '.mjs': 'application/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(buildDir, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.statusCode = 404; res.end(); return; } res.setHeader('Content-Type', MIME[path.extname(p).toLowerCase()] || 'application/octet-stream'); res.end(d); });
}).listen(+port);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const FIND = "(() => { let comp = null; const walk = n => { if (comp) return; const c = n.getComponent && n.getComponent('BattleScene'); if (c && c.sceneContext) comp = c; n.children.forEach(walk); }; walk(cc.director.getScene()); return comp; })()";

const PAGE_HOOK = () => {
  // 固定亂數種子，讓前後兩次建置的戰況可比
  let s = 20261129; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ids = new WeakMap(); let nid = 1;
  window.__glTexId = (o) => { if (!o) return 0; if (!ids.has(o)) ids.set(o, nid++); return ids.get(o); };
};

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.BATTLE_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', defaultViewport: { width: 1920, height: 1080 }, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.evaluateOnNewDocument(PAGE_HOOK);
  await page.goto('http://localhost:' + port + '/index.html', { waitUntil: 'load' });
  let nm = null;
  for (let k = 0; k < 180; k++) { await delay(1000); nm = await page.evaluate(() => window.cc && cc.director && cc.director.getScene() && cc.director.getScene().name).catch(() => null); if (nm === 'LoginScene' || nm === 'BattleScene') break; }
  if (nm !== 'BattleScene') await page.evaluate(() => cc.director.loadScene('BattleScene'));
  for (let k = 0; k < 600; k++) { await delay(100); const ok = await page.evaluate((F) => { const c = eval(F); return !!(c && c.sceneContext && c.sceneContext.ctrl && c.unitRenderer && c.unitRenderer.spineUnits && c.unitRenderer.spineUnits.preloadedCount() > 0); }, FIND).catch(() => false); if (ok) break; }
  await delay(3000);
  await page.evaluate(() => { const b = document.getElementById('web-boot-backdrop'); if (b) b.style.display = 'none'; const p = document.getElementById('web-boot-progress'); if (p) p.style.display = 'none'; });
  await page.evaluate((F) => {
    const comp = eval(F); const ctrl = comp.sceneContext.ctrl; const types = ['cavalry', 'infantry', 'shield', 'archer', 'pikeman'];
    for (let lane = 0; lane < 5; lane++) { for (const d of [0, 1, 2]) { try { ctrl.unitSpawner.spawnUnit(types[(lane + d) % 5], 'player', lane, d); } catch (e) {} } for (const d of [5, 6, 7]) { try { ctrl.unitSpawner.spawnUnit(types[(lane + d + 2) % 5], 'enemy', lane, d); } catch (e) {} } }
    comp.refreshBattleViews(); try { comp.battleUIBridge._onAutoBattleToggled(true); } catch (e) {}
  }, FIND);
  await delay(+autoSec * 1000);
  if (process.env.EXP) { const code = fs.readFileSync(process.env.EXP, 'utf8'); const r = await page.evaluate(async (F, code) => { const comp = eval(F); return await eval('(async()=>{' + code + '})()'); }, FIND, code); console.log(JSON.stringify(r, null, 1)); await browser.close(); server.close(); return; }
  const res = await page.evaluate(async (F) => {
    const comp = eval(F); const dev = cc.director.root.device;
    const frames = async (n) => { const a = []; for (let i = 0; i < n; i++) { await new Promise((r) => requestAnimationFrame(r)); a.push(dev.numDrawCalls); } return a; };
    cc.director.pause(); await frames(6);
    const scene = cc.director.getScene(); const canvas = scene.getComponentInChildren(cc.Canvas).node;
    const cname = (c) => cc.js.getClassName(c).replace(/^cc\./, '');
    const glOf = (t) => { try { const g = t.getGFXTexture(); const gp = g && (g.gpuTexture || g._gpuTexture); return gp && gp.glTexture; } catch (e) { return null; } };
    // 貼圖 id -> 擁有者統計
    const owners = new Map();
    const own = (t, kind, nm) => { const gl = t && glOf(t); if (!gl) return; const id = window.__glTexId(gl); let o = owners.get(id); if (!o) { o = { size: t.width + 'x' + t.height, kinds: {}, names: [] }; owners.set(id, o); } o.kinds[kind] = (o.kinds[kind] || 0) + 1; if (o.names.length < 3 && !o.names.includes(nm)) o.names.push(nm); };
    const walkAll = (n, f) => { f(n); n.children.forEach((c) => walkAll(c, f)); };
    const topOf = (n) => { let x = n; while (x.parent && x.parent !== canvas) x = x.parent; return x.name; };
    const byTop = {}; const typeCount = {}; const meshKinds = {}; const spriteKinds = {}; const labelKinds = {}; const gfxKinds = {};
    walkAll(scene, (n) => { if (!n.activeInHierarchy) return; n.components.forEach((c) => {
      if (!c.enabled) return; const cn = cname(c); let kind = null;
      if (cn === 'sp.Skeleton' && c.skeletonData) { c.skeletonData.textures.forEach((t) => own(t, 'Spine', c.skeletonData.name)); kind = 'Spine'; }
      else if (cn === 'Label') { kind = 'Label/' + ['NONE', 'BITMAP', 'CHAR'][c.cacheMode]; if (c.ttfSpriteFrame && c.ttfSpriteFrame.texture) own(c.ttfSpriteFrame.texture, kind, n.name); }
      else if (cn === 'Sprite') { kind = 'Sprite'; if (c.spriteFrame && c.spriteFrame.texture) own(c.spriteFrame.texture, kind, (c.spriteFrame.name || n.name)); }
      else if (cn === 'Graphics') { kind = 'Graphics'; const gk = n.parent.name.replace(/[_:0-9-]+.*$/, '') + '/' + n.name.replace(/[_:0-9-]+.*$/, ''); gfxKinds[gk] = (gfxKinds[gk] || 0) + 1; }
      else if (/^(RichText|Mask|MotionStreak|ParticleSystem2D|MeshRenderer|SkinnedMeshRenderer|ParticleSystem)$/.test(cn)) kind = cn;
      if (kind === 'Sprite') { const sk = topOf(n) + '/' + n.parent.name.replace(/[_:0-9-]+.*$/, '') + '/' + n.name.replace(/[_:0-9-]+.*$/, ''); spriteKinds[sk] = (spriteKinds[sk] || 0) + 1; }
      if (kind && kind.startsWith('Label')) { const lk = kind + ' ' + topOf(n) + '/' + n.name.replace(/[_:0-9-]+.*$/, ''); labelKinds[lk] = (labelKinds[lk] || 0) + 1; }
      if (kind === 'MeshRenderer') { const mk = n.parent.name.replace(/[_:0-9-]+.*$/, '') + '/' + n.name.replace(/[_:0-9-]+.*$/, ''); meshKinds[mk] = (meshKinds[mk] || 0) + 1; }
      if (kind) { typeCount[kind] = (typeCount[kind] || 0) + 1; if (canvas.isAncestorOf ? canvas.isAncestorOf(n) || n === canvas : true) { const tp = topOf(n); const o = byTop[tp] || (byTop[tp] = {}); o[kind] = (o[kind] || 0) + 1; } } }); });
    // 包住 commandBuffer.draw，錄 1 幀每個 draw 的 shader、貼圖、索引數
    const cb = cc.director.root.pipeline.commandBuffers[0]; const P = Object.getPrototypeOf(cb); const dr = P.draw; const recs = [];
    P.draw = function (ia) {
      if (window.__on) { const ps = this._curGPUPipelineState; const sets = this._curGPUDescriptorSets || []; const tex = [];
        sets.slice(2, 3).forEach((ds) => { (ds && ds.gpuDescriptors || []).forEach((d) => { const g = d && (d.gpuTexture || (d.gpuTextureView && d.gpuTextureView.gpuTexture)); if (g && g.glTexture) tex.push(window.__glTexId(g.glTexture)); }); });
        const di = ia._drawInfo || {}; recs.push({ sh: ps && ps.gpuShader && ps.gpuShader.name, tex: tex.filter((x, i, a) => a.indexOf(x) === i), idx: di.indexCount || 0, inst: di.instanceCount || 0 }); }
      return dr.apply(this, arguments); };
    window.__on = true; await new Promise((r) => requestAnimationFrame(r)); window.__on = false; P.draw = dr;
    const base = await frames(30); const avg = Math.round(base.reduce((x, y) => x + y, 0) / base.length);
    const lbl = (id) => { const o = owners.get(id); if (!o) return 'tex#' + id; const k = Object.entries(o.kinds).map(([a, b]) => a + 'x' + b).join('+'); return k + ' ' + o.size + ' [' + o.names.join('/') + ']'; };
    const groups = {};
    recs.forEach((d) => { const k = (d.sh || '?').replace(/\|.*$/, '') + ' || ' + (d.tex.length ? d.tex.map(lbl).join(' & ') : 'no-texture') + (d.inst ? ' (instanced)' : ''); const g = groups[k] || (groups[k] = { draws: 0, indices: 0 }); g.draws++; g.indices += d.idx; });
    let nodes = 0, active = 0; walkAll(scene, (n) => { nodes++; if (n.activeInHierarchy) active++; });
    const shortSh = (x) => (x || '?').replace(/\|.*$/, '').replace(/^.*\//, '');
    const runs = []; recs.forEach((d) => { const k = shortSh(d.sh) + ' | ' + (d.tex.length ? d.tex.map(lbl).join('&') : '-'); const l = runs[runs.length - 1]; if (l && l.k === k) l.c++; else runs.push({ k, c: 1 }); });
    return { runs, drawCallsAvg: avg, recordedDraws: recs.length, groups: Object.entries(groups).sort((a, b) => b[1].draws - a[1].draws).map(([k, v]) => ({ k, ...v })), typeCount, byTop, meshKinds, spriteKinds, labelKinds, gfxKinds, nodes: { total: nodes, active } };
  }, FIND);
  fs.writeFileSync(path.join(OUT, 'dc-' + tag + '.json'), JSON.stringify({ res, errs }, null, 1));
  await page.screenshot({ path: path.join(OUT, 'dc-' + tag + '.png') });
  console.log(JSON.stringify({ drawCallsAvg: res.drawCallsAvg, recordedDraws: res.recordedDraws, nodes: res.nodes, typeCount: res.typeCount }));
  await browser.close(); server.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
