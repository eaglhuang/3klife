#!/usr/bin/env node
/**
 * ui-atlas-plan.js — 靜態盤點大廳／大街／武將列表／武將詳情用到的散圖，
 * 依「同頁一起出現」分組，排進 2048×2048 圖集（不夠才開第二張）。
 *
 * 只讀檔：不改 assets、不開瀏覽器、不打包。數字全部來自本工具輸出。
 *
 * 用法：
 *   node tools_node/ui-atlas-plan.js [--json <out.json>] [--md <out.md>]
 *   node tools_node/ui-atlas-plan.js --compare <before.json> <after.json>
 *   node tools_node/ui-atlas-plan.js --self-test
 *
 * --compare：比對兩份量測 JSON（頂層 drawCalls、textureMB），任一項變差或缺值 → exit 1。
 * 注意：1404fe7604（戰場圖集）不在本分支祖先鏈上，本工具未 require 它；
 *       只沿用其 PNG 檔頭讀寬高的做法與 battle-atlas 目錄慣例。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RES = 'assets/resources';
const SHEET = 2048;
const PAD = 2;
const EXTS = ['.png', '.jpg', '.jpeg', '.webp'];
const ASTC_BPP = 128 / 36; // ASTC 6x6：128 bit / 36 px ≈ 3.556 bpp
const MIB = 1048576;

const PAGES = [
    { id: 'lobby', label: '大廳', files: ['assets/scripts/ui/core/Lobby*', 'assets/scripts/ui/scenes/lobby/*'], scenes: ['assets/scenes/LobbyScene.scene'] },
    { id: 'street', label: '大街', files: ['assets/scripts/ui/life/**'] },
    { id: 'gen_list', label: '武將列表', files: ['assets/scripts/ui/components/GeneralListComposite.ts', 'assets/scripts/ui/core/GeneralList*', 'assets/scripts/ui/components/GeneralArtView.ts'] },
    { id: 'gen_detail', label: '武將詳情', files: ['assets/scripts/ui/general-detail/**', 'assets/scripts/ui/components/general-detail/**', 'assets/scripts/ui/components/GeneralDetail*', 'assets/scripts/ui/components/character-ds3/GeneralDetailChromePresenter.ts', 'assets/scripts/ui/components/GeneralArtView.ts'] },
];

const LIT = /(['"`])((?:\\.|(?!\1)[^\\\r\n])*)\1/g;
const BRK = /\b(Graphics|Mask|Label|RichText|EditBox)\b|\.(fill|stroke|fillRect|roundRect|rect)\(/;
const SPR = /\b(Sprite|SpriteFrame|setSpriteFrame|spriteFrame)\b|\bloadSprite\w*\(/;
const EXCLUDE_NAME = /(qhead|avatar|head_ally|head_foe|portrait|standee|lihui|bust)/i;
const EXCLUDE_BG = /(^|\/)(bg|background|splash|stage)[_.\-]|bg_normal/i;

// ---------- 純函式（供 self-test） ----------

function pngSizeFromBuffer(buf) {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (buf.length < 24 || !sig.every((b, i) => buf[i] === b) || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function jpgSizeFromBuffer(buf) {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m === 0xff) { i++; continue; }
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
            return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        }
        i += 2 + buf.readUInt16BE(i + 2);
    }
    return null;
}

/** 以 shelf（貨架）裝箱；sheet 內 first-fit，裝不下就開新 sheet。 */
function packItems(items, size = SHEET) {
    const sheets = [];
    const placed = [];
    const failed = [];
    for (const it of items) {
        const w = it.w + PAD;
        const h = it.h + PAD;
        if (w > size || h > size) { failed.push({ rel: it.rel, w: it.w, h: it.h, why: '超過 2048×2048' }); continue; }
        let ok = false;
        for (const sh of sheets) {
            if (placeInSheet(sh, w, h, it, placed, size)) { ok = true; break; }
        }
        if (!ok) {
            const sh = { id: sheets.length + 1, shelves: [], usedPx: 0, groups: new Set(), images: 0 };
            sheets.push(sh);
            if (!placeInSheet(sh, w, h, it, placed, size)) failed.push({ rel: it.rel, w: it.w, h: it.h, why: '無法裝箱' });
        }
    }
    return { sheets, placed, failed };
}

function placeInSheet(sh, w, h, it, placed, size) {
    for (const s of sh.shelves) {
        if (h <= s.h && s.x + w <= size) {
            return commit(sh, s.x, s.y, w, h, it, placed, () => { s.x += w; });
        }
    }
    const last = sh.shelves[sh.shelves.length - 1];
    const y = last ? last.y + last.h : 0;
    if (y + h <= size) {
        const s = { y, h, x: 0 };
        sh.shelves.push(s);
        return commit(sh, 0, y, w, h, it, placed, () => { s.x += w; });
    }
    return false;
}

function commit(sh, x, y, w, h, it, placed, advance) {
    advance();
    sh.usedPx += it.w * it.h;
    sh.images += 1;
    sh.groups.add(it.group);
    placed.push({ rel: it.rel, sheet: sh.id, x, y, w: it.w, h: it.h });
    return true;
}

/** 比對量測：回傳變差的項目陣列（空 = 沒變差）。缺值也算失敗。 */
function compareMetrics(before, after) {
    const bad = [];
    for (const k of ['drawCalls', 'textureMB']) {
        if (typeof before[k] !== 'number' || typeof after[k] !== 'number') { bad.push(`${k} 缺值`); continue; }
        if (after[k] > before[k]) bad.push(`${k} ${before[k]} → ${after[k]}`);
    }
    return bad;
}

function selfTest() {
    const fails = [];
    const check = (name, cond) => { if (!cond) fails.push(name); };
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
    png.write('IHDR', 12, 'ascii'); png.writeUInt32BE(640, 16); png.writeUInt32BE(360, 20);
    check('pngSize', JSON.stringify(pngSizeFromBuffer(png)) === JSON.stringify({ w: 640, h: 360 }));
    check('pngSize 非 png', pngSizeFromBuffer(Buffer.alloc(24)) === null);
    const mk = (n, w, h) => Array.from({ length: n }, (_, i) => ({ rel: `t${i}`, w, h, group: 'g' }));
    const r1 = packItems(mk(4, 1000, 1000));
    check('pack 4×1000² 進一張', r1.sheets.length === 1 && r1.placed.length === 4);
    const r2 = packItems(mk(5, 1000, 1000));
    check('pack 5 張要第二張', r2.sheets.length === 2 && r2.placed.length === 5);
    const r3 = packItems([{ rel: 'big', w: 2100, h: 10, group: 'g' }]);
    check('超過 2048 進 failed', r3.failed.length === 1 && r3.placed.length === 0);
    check('compare 變差', compareMetrics({ drawCalls: 10, textureMB: 5 }, { drawCalls: 11, textureMB: 5 }).length === 1);
    check('compare 持平', compareMetrics({ drawCalls: 10, textureMB: 5 }, { drawCalls: 10, textureMB: 5 }).length === 0);
    check('compare 缺值', compareMetrics({ drawCalls: 10 }, { drawCalls: 10, textureMB: 5 }).length === 1);
    if (fails.length) { console.error('self-test FAIL: ' + fails.join('; ')); return 1; }
    console.log('self-test OK (7 項)');
    return 0;
}

// ---------- 掃描 ----------

const fileCache = new Map();
function isFile(abs) {
    if (!fileCache.has(abs)) {
        let ok = false;
        try { ok = fs.statSync(abs).isFile(); } catch (e) { ok = false; }
        fileCache.set(abs, ok);
    }
    return fileCache.get(abs);
}

function walk(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, n.name);
        if (n.isDirectory()) walk(p, out); else out.push(p);
    }
    return out;
}

const toRel = (abs) => path.relative(ROOT, abs).split(path.sep).join('/');

function expandPattern(pat) {
    if (pat.endsWith('/**')) return walk(path.join(ROOT, pat.slice(0, -3))).filter((f) => f.endsWith('.ts'));
    const base = path.basename(pat);
    if (base.includes('*')) {
        const dir = path.join(ROOT, path.dirname(pat));
        if (!fs.existsSync(dir)) return [];
        const re = new RegExp('^' + base.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
        return fs.readdirSync(dir).filter((n) => re.test(n) && n.endsWith('.ts')).map((n) => path.join(dir, n));
    }
    const abs = path.join(ROOT, pat);
    return isFile(abs) ? [abs] : [];
}

function resolveRes(s) {
    const base = s.replace(/\/(texture|spriteFrame)$/, '').replace(/\/$/, '');
    const cands = [];
    if (/\.(png|jpe?g|webp)$/i.test(base)) cands.push(base);
    for (const e of EXTS) cands.push(base + e);
    for (const c of cands) {
        if (isFile(path.join(ROOT, RES, c))) return RES + '/' + c;
    }
    return null;
}

function imageSize(relPath) {
    const buf = fs.readFileSync(path.join(ROOT, relPath));
    if (/\.png$/i.test(relPath)) return pngSizeFromBuffer(buf);
    if (/\.jpe?g$/i.test(relPath)) return jpgSizeFromBuffer(buf);
    return null;
}

/** 掃 .scene 的 __uuid__，經 .meta 索引對回圖片。 */
function buildUuidIndex() {
    const idx = new Map();
    for (const f of walk(path.join(ROOT, 'assets'))) {
        if (!/\.(png|jpe?g|webp)\.meta$/i.test(f)) continue;
        let meta;
        try { meta = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { continue; }
        const img = toRel(f).replace(/\.meta$/, '');
        if (meta.uuid) idx.set(meta.uuid, img);
        const visit = (subs) => {
            if (!subs || typeof subs !== 'object') return;
            for (const sub of Object.values(subs)) {
                if (typeof sub.uuid === 'string') idx.set(sub.uuid.split('@')[0], img);
                visit(sub.subMetas);
            }
        };
        visit(meta.subMetas);
    }
    return idx;
}

function scanPages() {
    const topDirs = new Set(fs.readdirSync(path.join(ROOT, RES)));
    const uuidIdx = buildUuidIndex();
    const images = new Map(); // rel → {pages:Set, files:Set}
    const pageOut = {};
    const addImg = (rel, pageId, fileRel) => {
        if (!images.has(rel)) images.set(rel, { pages: new Set(), files: new Set() });
        const e = images.get(rel);
        e.pages.add(pageId);
        e.files.add(fileRel);
    };

    for (const page of PAGES) {
        const tsFiles = [...new Set(page.files.flatMap(expandPattern))].sort();
        const dyn = [];
        const interleave = [];
        const jsonSeen = new Set();
        for (const abs of tsFiles) {
            const text = fs.readFileSync(abs, 'utf8');
            const fr = toRel(abs);
            for (const m of text.matchAll(LIT)) {
                let s = m[2];
                if (s.startsWith('db://assets/resources/')) s = s.slice('db://assets/resources/'.length);
                else if (s.startsWith('db://')) continue;
                if (!s.includes('/') || /\s/.test(s)) continue;
                if (s.includes('${')) {
                    const pre = s.split('${')[0].replace(/\/$/, '');
                    if (pre.includes('/') && topDirs.has(pre.split('/')[0])) dyn.push({ file: fr, pattern: s });
                    continue;
                }
                const img = resolveRes(s);
                if (img) { addImg(img, page.id, fr); continue; }
                // 字面量指向 assets/resources 下的 JSON（大廳 hall-*.json 等）：再掃 JSON 內的圖片字串
                if (/^[\w\-\/]+$/.test(s)) {
                    const jsonRel = RES + '/' + s.replace(/\.json$/, '') + '.json';
                    if (isFile(path.join(ROOT, jsonRel))) followJson(jsonRel, page.id, jsonSeen, 0, addImg, resolveRes, topDirs);
                }
            }
            // 字面量是 ui-spec 畫面 id（例如 lobby-hall-screen）→ 跟 screens／layouts／skins
            for (const m of text.matchAll(LIT)) {
                const s = m[2];
                if (/^[\w\-]+$/.test(s) && isFile(path.join(ROOT, RES, 'ui-spec/screens', s + '.json'))) {
                    followJson(RES + '/ui-spec/screens/' + s + '.json', page.id, jsonSeen, 0, addImg, resolveRes, topDirs);
                }
            }
            // Graphics／Mask／Label 與 Sprite 的靜態交錯估計（逐行，略過 import 與註解行）
            const kinds = [];
            text.split(/\r?\n/).forEach((line) => {
                const t = line.trim();
                if (t.startsWith('import ') || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
                if (BRK.test(t)) kinds.push('B');
                else if (SPR.test(t)) kinds.push('S');
            });
            let alt = 0;
            for (let i = 1; i < kinds.length; i++) if (kinds[i] !== kinds[i - 1]) alt++;
            if (kinds.includes('B') && kinds.includes('S')) {
                interleave.push({ file: fr, breakLines: kinds.filter((k) => k === 'B').length, spriteLines: kinds.filter((k) => k === 'S').length, alternations: alt });
            }
        }
        // 場景檔 uuid
        for (const sc of page.scenes || []) {
            const abs = path.join(ROOT, sc);
            if (!isFile(abs)) continue;
            const text = fs.readFileSync(abs, 'utf8');
            const seen = new Set();
            for (const m of text.matchAll(/"__uuid__"\s*:\s*"([0-9a-f-]+)(@[0-9a-f]+)?"/g)) {
                const img = uuidIdx.get(m[1]);
                if (img && !seen.has(img)) { seen.add(img); addImg(img, page.id, toRel(abs)); }
            }
        }
        pageOut[page.id] = { label: page.label, tsFiles: tsFiles.length, dynamicPaths: dyn, interleave };
    }
    return { images, pageOut };
}

/**
 * 跟 JSON（資料／ui-spec）內的字串：圖片路徑直接解析；id 型字串若對到
 * ui-spec/layouts、skins、screens 的檔就往下跟（深度上限 3，防循環）。
 */
function followJson(relJson, pageId, seen, depth, addImg, resolve) {
    if (seen.has(relJson) || depth > 3) return;
    seen.add(relJson);
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(ROOT, relJson), 'utf8')); } catch (e) { return; }
    const strs = [];
    (function collect(v) {
        if (typeof v === 'string') strs.push(v);
        else if (v && typeof v === 'object') Object.values(v).forEach(collect);
    })(data);
    for (const v of strs) {
        if (!/^[\w\-\/.]+$/.test(v)) continue;
        const img = resolve(v);
        if (img) addImg(img, pageId, relJson);
        for (const dir of ['ui-spec/layouts', 'ui-spec/skins', 'ui-spec/screens']) {
            const cand = `${RES}/${dir}/${v}.json`;
            if (isFile(path.join(ROOT, cand))) followJson(cand, pageId, seen, depth + 1, addImg, resolve);
        }
    }
}

function classify(rel, size) {
    if (EXCLUDE_NAME.test(rel)) return '頭像／立繪（硬規則，不進圖集）';
    if (EXCLUDE_BG.test(rel)) return '大背景（硬規則，不進圖集）';
    if (!size) return '尺寸讀不到（非 png／jpg）';
    if (size.w > 1024 || size.h > 1024) return '大圖（任一邊 >1024，視為大背景／立繪，不進圖集）';
    return null;
}

// ---------- 組裝 ----------

function buildPlan() {
    const { images, pageOut } = scanPages();
    const included = [];
    const excluded = [];
    for (const [rel, e] of [...images.entries()].sort()) {
        const size = imageSize(rel);
        const why = classify(rel, size);
        const pages = [...e.pages].sort();
        const rec = { rel, pages, files: [...e.files].sort(), size };
        if (why) excluded.push({ ...rec, why });
        else included.push({ ...rec, w: size.w, h: size.h, group: pages.join('+') });
    }
    // 排序：同頁組合多的先（常駐共用），組內高度大到小
    included.sort((a, b) => (b.pages.length - a.pages.length) || a.group.localeCompare(b.group) || (b.h - a.h) || a.rel.localeCompare(b.rel));
    const { sheets, placed, failed } = packItems(included);
    const groupSheets = {};
    for (const p of placed) {
        const it = included.find((x) => x.rel === p.rel);
        (groupSheets[it.group] = groupSheets[it.group] || new Set()).add(p.sheet);
    }
    const pageStats = {};
    for (const page of PAGES) {
        const imgs = included.filter((x) => x.pages.includes(page.id));
        const exc = excluded.filter((x) => x.pages.includes(page.id));
        const px = imgs.reduce((s, x) => s + x.w * x.h, 0);
        pageStats[page.id] = {
            label: page.label,
            tsFiles: pageOut[page.id].tsFiles,
            images: imgs.length,
            totalPx: px,
            rgba8MB: +(px * 4 / MIB).toFixed(2),
            astcMB: +(px * ASTC_BPP / 8 / MIB).toFixed(2),
            excluded: exc.length,
            dynamicPaths: pageOut[page.id].dynamicPaths.length,
            interleaveFiles: pageOut[page.id].interleave.length,
            alternations: pageOut[page.id].interleave.reduce((s, x) => s + x.alternations, 0),
        };
    }
    const sheetRows = sheets.map((sh) => ({
        id: sh.id,
        images: sh.images,
        groups: [...sh.groups],
        usedPct: +(sh.usedPx / (SHEET * SHEET) * 100).toFixed(1),
        astcMB: +(SHEET * SHEET * ASTC_BPP / 8 / MIB).toFixed(2),
    }));
    const groupRows = Object.keys(groupSheets).sort().map((k) => ({
        key: k,
        images: included.filter((x) => x.group === k).length,
        sheetIds: [...groupSheets[k]].sort((a, b) => a - b),
    }));
    return {
        constants: { SHEET, PAD, ASTC_BPP: +ASTC_BPP.toFixed(3), sheetAstcMB: +(SHEET * SHEET * ASTC_BPP / 8 / MIB).toFixed(2) },
        pages: pageStats,
        interleave: Object.fromEntries(Object.entries(pageOut).map(([k, v]) => [k, v.interleave])),
        dynamicPaths: Object.fromEntries(Object.entries(pageOut).map(([k, v]) => [k, v.dynamicPaths])),
        sheets: sheetRows,
        groups: groupRows,
        failed,
        excluded: excluded.map((x) => ({ rel: x.rel, pages: x.pages, why: x.why, size: x.size })),
        included: included.map((x) => ({ rel: x.rel, pages: x.pages, w: x.w, h: x.h, group: x.group })),
        sheetCount: sheets.length,
        sheetTotalAstcMB: +(sheets.length * SHEET * SHEET * ASTC_BPP / 8 / MIB).toFixed(2),
    };
}

function toMarkdown(plan) {
    const L = [];
    const P = plan.pages;
    L.push('# UI 圖集 v66 盤點方案（工具產出）', '');
    L.push('由 `node tools_node/ui-atlas-plan.js --md docs/reports/ui-atlas-v66-plan.md` 產生。數字皆來自工具輸出。', '');
    L.push('## 一、三頁現況（大廳／大街／武將列表＋詳情）', '');
    L.push('| 頁 | TS 檔 | 納入散圖 | 合計像素 | RGBA8 估算 MB | ASTC6x6 估算 MB | 排除張 | 動態路徑 | 交錯檔 | 交錯切換次數（靜態） |');
    L.push('|---|---|---|---|---|---|---|---|---|---|');
    for (const k of Object.keys(P)) {
        const p = P[k];
        L.push(`| ${p.label} | ${p.tsFiles} | ${p.images} | ${p.totalPx} | ${p.rgba8MB} | ${p.astcMB} | ${p.excluded} | ${p.dynamicPaths} | ${p.interleaveFiles} | ${p.alternations} |`);
    }
    L.push('');
    L.push('## 二、分組方案（同組＝同時出現，同張圖集）', '');
    L.push('| 組（出現的頁） | 圖數 | 落在圖集編號 |');
    L.push('|---|---|---|');
    for (const g of plan.groups) L.push(`| ${g.key} | ${g.images} | ${g.sheetIds.join(', ')} |`);
    L.push('');
    L.push(`## 三、圖集使用率（2048×2048，ASTC 6x6 每張約 ${plan.constants.sheetAstcMB} MB）`, '');
    L.push('| 圖集 | 圖數 | 像素使用率 % | 含哪些組 |');
    L.push('|---|---|---|---|');
    for (const s of plan.sheets) L.push(`| #${s.id} | ${s.images} | ${s.usedPct} | ${s.groups.join('、')} |`);
    L.push(`\n共 ${plan.sheetCount} 張，合計 ASTC 估算 ${plan.sheetTotalAstcMB} MB。`, '');
    L.push('## 四、放不下／排除', '');
    L.push(`放不下：${plan.failed.length} 張`);
    for (const f of plan.failed) L.push(`- ${f.rel} (${f.w}×${f.h})：${f.why}`);
    L.push('', `排除：${plan.excluded.length} 張`);
    for (const e of plan.excluded) L.push(`- ${e.rel}：${e.why}`);
    L.push('', '## 五、打斷合批點（靜態估計）', '');
    for (const k of Object.keys(plan.interleave)) {
        const rows = plan.interleave[k];
        L.push(`### ${P[k].label}（交錯檔 ${rows.length}）`);
        for (const r of rows) L.push(`- ${r.file}：B ${r.breakLines} 行／S ${r.spriteLines} 行，切換 ${r.alternations} 次`);
        L.push('');
    }
    L.push('## 六、動態路徑（無法靜態解析，未計入）', '');
    for (const k of Object.keys(plan.dynamicPaths)) {
        for (const d of plan.dynamicPaths[k]) L.push(`- [${P[k].label}] ${d.file}：\`${d.pattern}\``);
    }
    L.push('', '## 七、限制', '');
    L.push('- 只掃 TS 字串字面量與場景 `__uuid__`；組字串（`${…}`）的路徑解析不到，列在第六節。');
    L.push('- 「一起出現」以「同一頁的 TS 檔或場景引用到」判定，不是實際執行順序；同頁不等於同一畫面狀態。');
    L.push('- 頭像／立繪／大背景以檔名規則與 >1024 尺寸排除，檔名沒有特徵的立繪可能漏判。');
    L.push('- Graphics／Mask／Label 與 Sprite 的交錯只看檔內行序，節點 sibling 順序與執行期插入無法判斷。');
    L.push('- 記憶體為估算（RGBA8 與 ASTC 6x6 位元率），未實機量測；drawCalls 需 v65 驗完後用瀏覽器量測，不在本階段。');
    L.push('- 只量檔頭寬高；jpg 用 SOF 解析，webp 讀不到尺寸，列為排除。');
    return L.join('\n') + '\n';
}

// ---------- CLI ----------

function main(argv) {
    const args = argv.slice(2);
    if (args.includes('--self-test')) return selfTest();
    if (args.includes('--compare')) {
        const i = args.indexOf('--compare');
        const [a, b] = [args[i + 1], args[i + 2]];
        if (!a || !b) { console.error('用法：--compare <before.json> <after.json>'); return 2; }
        const before = JSON.parse(fs.readFileSync(a, 'utf8'));
        const after = JSON.parse(fs.readFileSync(b, 'utf8'));
        const bad = compareMetrics(before, after);
        if (bad.length) { console.log('變差：' + bad.join('；')); return 1; }
        console.log('未變差（drawCalls、textureMB 持平或下降）');
        return 0;
    }
    const plan = buildPlan();
    const jIdx = args.indexOf('--json');
    if (jIdx >= 0 && args[jIdx + 1]) fs.writeFileSync(path.resolve(ROOT, args[jIdx + 1]), JSON.stringify(plan, null, 2) + '\n', 'utf8');
    const mIdx = args.indexOf('--md');
    if (mIdx >= 0 && args[mIdx + 1]) {
        const out = path.resolve(ROOT, args[mIdx + 1]);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, toMarkdown(plan), 'utf8');
    }
    for (const k of Object.keys(plan.pages)) {
        const p = plan.pages[k];
        console.log(`${p.label}: 散圖 ${p.images}，像素 ${p.totalPx}，排除 ${p.excluded}，動態路徑 ${p.dynamicPaths}，交錯檔 ${p.interleaveFiles}`);
    }
    console.log(`圖集 ${plan.sheetCount} 張；放不下 ${plan.failed.length}；排除合計 ${plan.excluded.length}`);
    for (const s of plan.sheets) console.log(`  #${s.id} 圖 ${s.images} 使用率 ${s.usedPct}%`);
    return 0;
}

module.exports = { packItems, compareMetrics, pngSizeFromBuffer, jpgSizeFromBuffer, classify, buildPlan };

if (require.main === module) {
    process.exitCode = main(process.argv);
}
