'use strict';
// ui-walk.js: read scene nodes from the running cocos engine, then list / tap / wait.
// Usage: node ui-walk.js <url> <list|tap|wait> [arg] [--pre "tap 開始遊戲"] [--pre "wait 出征"] [--all]
// Output: JSON on stdout. Exit 0 = ok, 1 = action failed, 2 = usage error.
// Does not modify the game. Read-only on the engine except for mouse input.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { chromium } = require('playwright');

const OUT_DIR = path.join(__dirname, 'out');
const EXEC = '/opt/pw-browsers/chromium';
const VIEW = { width: 1280, height: 720 };
const ENGINE_TIMEOUT_MS = 60000;
const WAIT_MAX_MS = 30000;
const WAIT_POLL_MS = 200;
const TAP_POLL_MS = 200;
const TAP_SETTLE_MS = 1500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function parseArgs(argv) {
  const pos = [];
  const pre = [];
  let all = false;
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pre') pre.push(argv[++i] || '');
    else if (a === '--all') all = true;
    else pos.push(a);
  }
  const [url, action, ...rest] = pos;
  return { url, action, arg: rest.length ? rest.join(' ') : undefined, pre, all };
}

// Runs inside the page. Gets engine (window.cc, else System.import('cc')).
async function pageAcquireEngine() {
  if (window.__uiwCC && window.__uiwCC.director) return 'cached';
  if (window.cc) { window.__uiwCC = window.cc; return 'window.cc'; }
  if (window.System && System.import) {
    try {
      const m = await System.import('cc');
      if (m && m.director) { window.__uiwCC = m; return 'System.import'; }
    } catch (e) { return 'System.import failed: ' + String(e); }
  }
  return 'none';
}

// Runs inside the page. Pure read of the scene graph.
function pageCollect() {
  const cc = window.__uiwCC;
  if (!cc || !cc.director || !cc.director.getScene()) return { ready: false };
  const scene = cc.director.getScene();
  const canvas = document.querySelector('canvas');
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const cams = (cc.director.root && cc.director.root.cameraList) || [];

  // Camera that draws this layer; highest priority wins (UI camera is drawn last).
  // node.layer is already a bitmask (e.g. UI_2D = 1 << 25), so test it directly, not 1 << layer.
  const camFor = (layer) => {
    let best = null;
    for (const c of cams) {
      if ((c.visibility & layer) !== 0 && (!best || c.priority > best.priority)) best = c;
    }
    return best;
  };
  // World -> CSS pixel on the page. y flipped, divided by dpr, plus canvas offset.
  const toCss = (cam, wx, wy) => {
    const o = new cc.Vec3();
    cam.worldToScreen(o, new cc.Vec3(wx, wy, 0));
    return {
      x: +(rect.left + o.x / dpr).toFixed(1),
      y: +(rect.top + (canvas.height - o.y) / dpr).toFixed(1),
    };
  };
  const inCanvas = (p) => p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
  const clickableOf = (n) => {
    for (let t = n; t; t = t.parent) {
      const bt = t.getComponent(cc.Button);
      if (bt && bt.enabled && bt.interactable !== false) return t;
      if (t.hasEventListener(cc.Node.EventType.TOUCH_END)) return t;
    }
    return null;
  };
  const pathOf = (n) => {
    const names = [];
    for (let t = n, i = 0; t && i < 4; t = t.parent, i++) names.unshift(t.name);
    return names.join('/');
  };

  const items = [];
  const walk = (n) => {
    if (!n.activeInHierarchy) return;
    const rt = n.getComponent(cc.RichText);
    const lab = rt || n.getComponent(cc.Label);
    if (lab && lab.string !== undefined && lab.string !== null && String(lab.string).length) {
      const raw = String(lab.string);
      const text = raw.replace(/<\/?[^>]+>/g, '');
      const ut = n.getComponent(cc.UITransformComponent);
      let box = null;
      let center = null;
      if (ut) {
        const r = ut.getBoundingBoxToWorld();
        box = [r.x, r.y, r.width, r.height];
        center = [r.x + r.width / 2, r.y + r.height / 2];
      }
      const cam = camFor(n.layer);
      let sp = null;
      if (cam && center && box[2] > 0 && box[3] > 0) sp = toCss(cam, center[0], center[1]);
      const tgt = clickableOf(n);
      items.push({
        text,
        kind: rt ? 'RichText' : 'Label',
        node: n.name,
        path: pathOf(n),
        clickable: !!tgt,
        clickTarget: tgt ? tgt.name : null,
        clickTargetPath: tgt ? pathOf(tgt) : null,
        visible: !!sp && inCanvas(sp),
        screen: sp,
        cam: cam && cam.node ? cam.node.name : null,
        box,
      });
    }
    for (const c of n.children) walk(c);
  };
  walk(scene);
  return {
    ready: true,
    scene: scene.name,
    dpr,
    canvas: { left: rect.left, top: rect.top, width: rect.width, height: rect.height, physW: canvas.width, physH: canvas.height },
    items,
  };
}

async function snapshot(page) {
  const snap = await page.evaluate(pageCollect);
  if (!snap.ready) throw new Error('engine scene not ready');
  return snap;
}

async function screenshot(page, label) {
  const buf = await page.screenshot({ type: 'png' });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, label + '.png');
  fs.writeFileSync(file, buf);
  return { file, sha256: sha256(buf) };
}

function pickTapTarget(items, text) {
  const cands = items.filter((i) => i.visible && i.clickable && i.text.includes(text));
  if (!cands.length) return { target: null, reason: diagnose(items, text) };
  cands.sort((a, b) => (a.text === text ? 0 : 1) - (b.text === text ? 0 : 1));
  return { target: cands[0], reason: null };
}

function diagnose(items, text) {
  const hits = items.filter((i) => i.text.includes(text));
  if (!hits.length) return '找不到含此文字的節點（場景內無此 Label/RichText，或未 active）';
  const vis = hits.filter((i) => i.visible);
  if (!vis.length) return '有文字節點但不在畫面內（無相機/座標在畫布外）';
  return '有可見文字節點但無可按祖先（無 Button、無 TOUCH_END 監聽）';
}

async function doList(page, opts) {
  const snap = await snapshot(page);
  const items = opts.all ? snap.items : snap.items.filter((i) => i.visible);
  return {
    action: 'list',
    scene: snap.scene,
    dpr: snap.dpr,
    canvas: snap.canvas,
    count: items.length,
    items: items.map((i) => ({
      text: i.text,
      screen: i.screen,
      visible: i.visible,
      clickable: i.clickable,
      clickTarget: i.clickTarget,
      node: i.path,
      cam: i.cam,
    })),
  };
}

// Polls (every TAP_POLL_MS, up to WAIT_MAX_MS) until a visible, clickable node containing text exists.
// Never clicks on timeout.
async function doTap(page, text) {
  const t0 = Date.now();
  let before = null;
  let target = null;
  let reason = null;
  while (Date.now() - t0 < WAIT_MAX_MS) {
    before = await snapshot(page);
    const r = pickTapTarget(before.items, text);
    if (r.target) { target = r.target; break; }
    reason = r.reason;
    await sleep(TAP_POLL_MS);
  }
  const waitedMs = Date.now() - t0;
  if (!target) return { ok: false, action: 'tap', text, waitedMs, sceneBefore: before ? before.scene : null, error: '超時未出現可按節點：' + reason };
  const x = target.screen.x;
  const y = target.screen.y;
  const shotB = await screenshot(page, `tap-${text}-before`);
  await page.mouse.move(x, y);
  await sleep(100);
  await page.mouse.down();
  await sleep(80);
  await page.mouse.up();
  await sleep(TAP_SETTLE_MS);
  const after = await snapshot(page);
  const shotA = await screenshot(page, `tap-${text}-after`);
  const changed = shotA.sha256 !== shotB.sha256 || after.scene !== before.scene;
  return {
    ok: true,
    action: 'tap',
    text,
    waitedMs,
    target: { node: target.path, clickTarget: target.clickTarget, screen: { x, y } },
    sceneBefore: before.scene,
    sceneAfter: after.scene,
    sha256Before: shotB.sha256,
    sha256After: shotA.sha256,
    changed,
    shots: [shotB.file, shotA.file],
  };
}

async function doWait(page, what) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < WAIT_MAX_MS) {
    last = await snapshot(page);
    if (last.scene === what) {
      return { ok: true, action: 'wait', arg: what, found: true, by: 'scene', elapsedMs: Date.now() - t0, scene: last.scene };
    }
    const hit = last.items.find((i) => i.visible && i.text.includes(what));
    if (hit) {
      return { ok: true, action: 'wait', arg: what, found: true, by: 'text', match: hit.text, screen: hit.screen, elapsedMs: Date.now() - t0, scene: last.scene };
    }
    await sleep(WAIT_POLL_MS);
  }
  return { ok: false, action: 'wait', arg: what, found: false, elapsedMs: Date.now() - t0, scene: last ? last.scene : null };
}

async function runOne(page, step, opts) {
  const sp = step.indexOf(' ');
  const act = sp < 0 ? step : step.slice(0, sp);
  const arg = sp < 0 ? undefined : step.slice(sp + 1).trim();
  if (act === 'list') return doList(page, opts);
  if (act === 'tap' && arg) return doTap(page, arg);
  if (act === 'wait' && arg) return doWait(page, arg);
  return { ok: false, error: 'bad step: ' + step };
}

async function main() {
  const opts = parseArgs(process.argv);
  const usage = 'usage: node ui-walk.js <url> <list|tap|wait> [arg] [--pre "tap X"] [--pre "wait Y"] [--all]';
  if (!opts.url || !['list', 'tap', 'wait'].includes(opts.action)) {
    console.log(JSON.stringify({ ok: false, error: usage }));
    process.exit(2);
  }
  if (opts.action !== 'list' && !opts.arg) {
    console.log(JSON.stringify({ ok: false, error: usage }));
    process.exit(2);
  }

  const browser = await chromium.launch({ executablePath: EXEC, headless: true, args: ['--no-sandbox'] });
  const result = { url: opts.url, pre: [] };
  try {
    const page = await browser.newPage({ viewport: VIEW });
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));
    await page.goto(opts.url, { waitUntil: 'load' });
    const engine = await page.evaluate(pageAcquireEngine);
    result.engine = engine;
    if (engine !== 'window.cc' && engine !== 'System.import' && engine !== 'cached') {
      result.ok = false;
      result.error = '找不到引擎：' + engine;
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = 1;
      return;
    }
    await page.waitForFunction(
      () => window.__uiwCC && window.__uiwCC.director && window.__uiwCC.director.getScene(),
      null,
      { timeout: ENGINE_TIMEOUT_MS, polling: 250 },
    );

    for (const step of opts.pre) {
      const r = await runOne(page, step, opts);
      result.pre.push({ step, ...r });
      if (r.ok === false) {
        result.ok = false;
        result.error = 'pre-step failed: ' + step;
        console.log(JSON.stringify(result, null, 2));
        process.exitCode = 1;
        return;
      }
    }

    let out;
    if (opts.action === 'list') out = await doList(page, opts);
    else if (opts.action === 'tap') out = await doTap(page, opts.arg);
    else out = await doWait(page, opts.arg);
    Object.assign(result, out);
    if (pageErrors.length) result.pageErrors = pageErrors.slice(0, 5);
    if (result.ok === undefined) result.ok = true;
    if (opts.action === 'wait' && out.found === false) result.ok = false;
    if (result.ok === false) process.exitCode = 1;
    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    result.ok = false;
    result.error = String(e && e.message ? e.message : e).slice(0, 400);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main();
