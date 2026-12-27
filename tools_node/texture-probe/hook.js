// 頁面載入前包住 WebGL：記每張貼圖的尺寸、格式、估算大小、建立時站名，以及每幀 draw call
(() => {
  const live = new Map(); // texture -> {id, faces: Map(face:level -> bytes), w, h, fmt, stage}
  let seq = 0, total = 0, peak = 0, draws = 0, frameDraws = 0;
  const gl2 = window.WebGL2RenderingContext, gl1 = window.WebGLRenderingContext;
  const BPP = { // internalformat -> bytes per pixel
    0x8058: 4, 0x8C43: 4, 0x8051: 3, 0x8C41: 3, 0x8D62: 2, 0x8056: 2, 0x8057: 2, 0x8229: 1, 0x822B: 2, 0x881A: 8, 0x881B: 6, 0x8814: 16, 0x8815: 12,
    0x822D: 2, 0x822F: 4, 0x822E: 4, 0x8230: 8, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x8C3A: 4, 0x8059: 4,
    0x1908: 4, 0x1907: 3, 0x1909: 1, 0x190A: 2, 0x1906: 1, 0x1902: 4, 0x84F9: 4,
  };
  // 壓縮格式：[區塊寬, 區塊高, 每區塊位元組]。引擎在 WebGL2 用 texStorage2D 配壓縮貼圖，不能當 4 位元組/像素算
  const BLOCK = {};
  [[4,4],[5,4],[5,5],[6,5],[6,6],[8,5],[8,6],[8,8],[10,5],[10,6],[10,8],[10,10],[12,10],[12,12]].forEach(([x, y], i) => { BLOCK[0x93B0 + i] = BLOCK[0x93D0 + i] = [x, y, 16]; });
  for (const f of [0x8D64, 0x9274, 0x9275, 0x9276, 0x9277, 0x83F0, 0x83F1, 0x8C4C, 0x8C4D]) BLOCK[f] = [4, 4, 8];
  for (const f of [0x9278, 0x9279, 0x83F2, 0x83F3, 0x8C4E, 0x8C4F]) BLOCK[f] = [4, 4, 16];
  const levelBytes = (f, w, h) => { const b = BLOCK[f]; return b ? Math.ceil(w / b[0]) * Math.ceil(h / b[1]) * b[2] : w * h * (BPP[f] || 4); };
  const typeBpp = (fmt, type) => {
    if (type === 0x8363 || type === 0x8033 || type === 0x8034) return 2;
    const comp = ({ 0x1908: 4, 0x1907: 3, 0x1909: 1, 0x190A: 2, 0x1906: 1, 0x1903: 1, 0x8227: 2 })[fmt] || 4;
    const size = type === 0x1406 ? 4 : (type === 0x140B || type === 0x8D61) ? 2 : 1;
    return comp * size;
  };
  const bound = new WeakMap(); // gl -> {unit, map}
  const st = (gl) => { let s = bound.get(gl); if (!s) bound.set(gl, s = { unit: 0x84C0, map: new Map() }); return s; };
  const key = (gl, target) => { const t = (target >= 0x8515 && target <= 0x851A) ? 0x8513 : target; return st(gl).unit + ':' + t; };
  const cur = (gl, target) => st(gl).map.get(key(gl, target));
  const rec = (tex) => { let r = live.get(tex); if (!r) live.set(tex, r = { id: ++seq, parts: new Map(), bytes: 0, w: 0, h: 0, fmt: 0, stage: window.__stage || 'boot', src: '' }); return r; };
  const put = (tex, part, bytes, w, h, fmt, level, src) => {
    if (!tex) return; const r = rec(tex); const old = r.parts.get(part) || 0;
    r.parts.set(part, bytes); r.bytes += bytes - old; total += bytes - old;
    if (level === 0) { r.w = w; r.h = h; r.fmt = fmt; if (src) r.src = src; }
    if (total > peak) peak = total;
  };
  const wrap = (proto, name, after) => {
    const orig = proto && proto[name]; if (!orig) return;
    proto[name] = function (...a) { const out = orig.apply(this, a); try { after(this, a, out); } catch (e) { window.__hookError = String(e); } return out; };
  };
  for (const C of [gl1, gl2]) {
    const p = C && C.prototype; if (!p) continue;
    wrap(p, 'activeTexture', (gl, [u]) => { st(gl).unit = u; });
    wrap(p, 'bindTexture', (gl, [target, tex]) => { st(gl).map.set(key(gl, target), tex); });
    wrap(p, 'texImage2D', (gl, a) => {
      const [target, level, ifmt] = a; let w, h, fmt, type, src = '';
      if (a.length >= 9) { w = a[3]; h = a[4]; fmt = a[6]; type = a[7]; }
      else { fmt = a[3]; type = a[4]; const el = a[5]; w = el.width || el.videoWidth; h = el.height || el.videoHeight; src = el.currentSrc || el.src || el.constructor.name; }
      put(cur(gl, target), target + ':' + level, w * h * (BPP[ifmt] && ifmt > 0x2000 ? BPP[ifmt] : typeBpp(fmt, type)), w, h, ifmt, level, src);
    });
    wrap(p, 'texStorage2D', (gl, [target, levels, ifmt, w, h]) => {
      const tex = cur(gl, target); let bytes = 0;
      for (let l = 0; l < levels; l++) bytes += levelBytes(ifmt, Math.max(1, w >> l), Math.max(1, h >> l));
      put(tex, 'storage', bytes * (target === 0x8513 ? 6 : 1), w, h, ifmt, 0, '');
    });
    wrap(p, 'texSubImage2D', (gl, a) => { // 補記來源：圖片網址，或畫布／點陣圖類別
      const tex = cur(gl, a[0]); if (!tex) return; const el = a.length === 7 ? a[6] : a[8]; if (!el || ArrayBuffer.isView(el) || typeof el !== "object") { const q = rec(tex); if (!q.src) q.src = "raw-bytes"; const d = ArrayBuffer.isView(el) ? el : null, w = a[4], h = a[5];
        if (d && a.length === 9 && w * h > 100000) { q.stack = (new Error().stack || "").split("\n").slice(2, 14).join("|"); window.__thumbs = window.__thumbs || [];
          if (window.__thumbs.length < 12 && d.length >= w * h * 4) { const c = document.createElement("canvas"); c.width = w; c.height = h; const im = new ImageData(w, h); im.data.set(new Uint8Array(d.buffer, d.byteOffset, w * h * 4)); c.getContext("2d").putImageData(im, 0, 0); const t = document.createElement("canvas"); t.width = 200; t.height = 200; t.getContext("2d").drawImage(c, 0, 0, 200, 200); window.__thumbs.push({ id: q.id, w, h, url: t.toDataURL() }); } }
        return; }
      const r = rec(tex); const u = el.currentSrc || el.src || el.__url || el.constructor.name; if (r.src && r.src !== u && a.length >= 7 && (a[2] || a[3])) r.atlas = true; if (!r.src.startsWith('http')) r.src = u;
    });
    wrap(p, 'compressedTexImage2D', (gl, a) => { const [target, level, ifmt, w, h] = a; const data = a[6]; put(cur(gl, target), target + ':' + level, typeof data === 'number' ? data : (data && data.byteLength) || 0, w, h, ifmt, level, ''); });
    wrap(p, 'compressedTexStorage2D', () => {});
    wrap(p, 'generateMipmap', (gl, [target]) => { const tex = cur(gl, target); if (!tex) return; const r = rec(tex); if (r.parts.has('storage')) return; put(tex, 'mips', Math.round(r.w * r.h * 4 / 3), r.w, r.h, r.fmt, 1, ''); });
    wrap(p, 'deleteTexture', (gl, [tex]) => { const r = live.get(tex); if (r) { total -= r.bytes; live.delete(tex); } });
    for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) wrap(p, n, () => { frameDraws++; });
  }
  const tick = () => { if (frameDraws) draws = frameDraws; frameDraws = 0; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // 點陣圖沒有網址：順著 fetch/XHR 的 blob 記回去
  const cib = window.createImageBitmap;
  if (cib) window.createImageBitmap = function (x, ...r) { return cib.call(this, x, ...r).then((bm) => { bm.__url = x.__url || x.currentSrc || x.src || x.constructor.name; return bm; }); };
  const xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u, ...r) { this.addEventListener('load', () => { if (this.response instanceof Blob) this.response.__url = String(new URL(u, location.href)); }); return xo.call(this, m, u, ...r); };
  window.__tex = {
    stats: () => ({ totalMB: +(total / 1048576).toFixed(1), peakMB: +(peak / 1048576).toFixed(1), count: live.size, draws }),
    resetPeak: () => { peak = total; },
    list: () => [...live.values()].map((r) => ({ id: r.id, w: r.w, h: r.h, fmt: '0x' + r.fmt.toString(16), MB: +(r.bytes / 1048576).toFixed(2), stage: r.stage, src: r.atlas ? '動態圖集' : r.src, stack: r.stack })),
  };
})();
