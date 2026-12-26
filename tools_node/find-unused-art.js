#!/usr/bin/env node
/**
 * find-unused-art.js — 找沒人引用的圖（只報告，不刪、不擋）
 *
 * 掃 assets/ 下的 png／jpg／webp，對 assets/ 內的程式、資料、版面、場景、prefab 查引用：
 *   用到：meta 的 uuid 出現在別的檔；或資源路徑字串（含 /spriteFrame、/texture、副檔名）出現。
 *   待人工看：可能被字串組出來或整夾載入（樣板字串、'目錄/' + 名稱、目錄字串、只寫檔名）。
 *   可刪清單：以上都沒有。
 * 只有 tools_node／tests 引用的列待人工（刪了測試可能紅）。
 *
 * 限制：引用它的版面／資料檔本身沒人用時，圖仍算「用到」（寧可少報）。
 *
 * 用法：
 *   node tools_node/find-unused-art.js                 摘要＋各資料夾
 *   node tools_node/find-unused-art.js --json          完整清單（JSON）
 *   node tools_node/find-unused-art.js --list 名單.txt  交叉核對名單（一行一個路徑）
 *   --root <dir>                                        指定專案根（測試用）
 */
'use strict';

const fs = require('fs');
const path = require('path');

const IMAGE = /\.(png|jpe?g|webp)$/i;
const TEXT = /\.(ts|js|json|scene|prefab|anim|mtl|effect|plist|atlas|fnt|pmtl|animgraph|txt)$/i;
const CODE = /\.(ts|js)$/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const FILE_NAME = /[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)\b/gi;
const TOKEN = /[^\s"'`,()\[\]{}<>:;=+|\\?&#$*]+/g;

function walk(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.isFile()) out.push(full);
    }
    return out;
}

/** 資源路徑：resources／bundle 底下取相對於其根的路徑，其他取 assets 底下；不含副檔名 */
function resourceKey(rel) {
    const noExt = rel.replace(IMAGE, '');
    const m = /^assets\/(?:resources|bundles\/[^/]+)\/(.*)$/.exec(noExt);
    return m ? m[1] : noExt.replace(/^assets\//, '');
}

/** 一段引用文字裡的所有可能資源路徑（去掉 /spriteFrame、副檔名與前面的目錄） */
function addTokens(text, set) {
    for (const raw of text.match(TOKEN) || []) {
        let t = raw.replace(/\/(spriteFrame|texture)$/, '').replace(IMAGE, '').replace(/^\.?\//, '').replace(/\/$/, '');
        set.add(t);
        for (let i = t.indexOf('/'); i >= 0; i = t.indexOf('/', i + 1)) {
            const tail = t.slice(i + 1);
            if (tail.includes('/')) set.add(tail);
        }
    }
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 程式裡「組出來的路徑」：樣板字串與 '目錄/' + 名稱。全是變數、沒有可辨識字面的略過 */
function dynamicPatterns(code) {
    const out = [];
    for (const m of code.matchAll(/`([^`\n]*\$\{[^`\n]*)`/g)) {
        const body = m[1].replace(/\/(spriteFrame|texture)$/, '').replace(IMAGE, '');
        const parts = body.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/);
        const literal = parts.join('');
        // 要像路徑：字面含斜線，或檔名前後綴夠長（_qhead、icon_）
        if (/\s|[：。，]/.test(literal)) continue;
        if (!literal.includes('/') && !/^(?:.*[_-])?[A-Za-z0-9]{3,}[_-]$|^[_-][A-Za-z0-9]{3,}/.test(literal)) continue;
        if (literal.replace(/[/_.-]/g, '').length < 3) continue;
        out.push(parts.map(escapeRe).join('[^/]*'));
    }
    for (const m of code.matchAll(/['"]([A-Za-z0-9_\-./]+\/[A-Za-z0-9_\-]*)['"]\s*\+/g)) {
        out.push(escapeRe(m[1]) + '.*');
    }
    return out;
}

/** 資料或程式裡的佔位路徑：'sprites/generals/{file}_battle' */
function placeholderPatterns(text) {
    const out = [];
    for (const m of text.matchAll(/["'`]([A-Za-z0-9_\-./]*\{\w+\}[A-Za-z0-9_\-./{}]*)["'`]/g)) {
        if (!m[1].includes('/') || m[1].replace(/\{\w+\}|[/_.-]/g, '').length < 3) continue;
        out.push(m[1].replace(IMAGE, '').split(/\{\w+\}/).map(escapeRe).join('[^/]*'));
    }
    return out;
}

function scan(root) {
    const rel = (f) => path.relative(root, f).split(path.sep).join('/');
    const assets = walk(path.join(root, 'assets'));
    const images = assets.filter((f) => IMAGE.test(f));
    const refs = new Set();
    const uuids = new Set();
    const patterns = new Set();
    const literals = new Set();
    const fileNames = new Set();
    for (const file of assets.filter((f) => TEXT.test(f) && !f.endsWith('.meta'))) {
        const text = fs.readFileSync(file, 'utf8');
        addTokens(text, refs);
        for (const n of text.match(FILE_NAME) || []) fileNames.add(n);
        for (const id of text.match(UUID) || []) uuids.add(id);
        for (const m of text.matchAll(/(["'`])([^"'`\n]{3,200})\1/g)) literals.add(m[2].replace(/\/$/, ''));
        if (CODE.test(file)) for (const p of dynamicPatterns(text)) patterns.add(p);
        for (const p of placeholderPatterns(text)) patterns.add(p);
    }
    // 別張圖的 meta 指到這張（redirect、spriteFrame 貼圖）；BMFont 用相對檔名指到圖
    const metaUsers = new Map();
    const fontPages = new Set();
    for (const file of assets) {
        if (file.endsWith('.meta')) {
            for (const id of fs.readFileSync(file, 'utf8').match(UUID) || []) {
                if (!metaUsers.has(id)) metaUsers.set(id, new Set());
                metaUsers.get(id).add(file);
            }
        } else if (/\.fnt$/i.test(file)) {
            for (const m of fs.readFileSync(file, 'utf8').matchAll(/file="([^"]+)"/g)) fontPages.add(rel(path.resolve(path.dirname(file), m[1])));
        }
    }
    const sideRefs = new Set();
    for (const file of [...walk(path.join(root, 'tools_node')), ...walk(path.join(root, 'tests'))]) {
        if (!TEXT.test(file) || fs.statSync(file).size >= 2e6) continue;
        const text = fs.readFileSync(file, 'utf8');
        addTokens(text, sideRefs);
        for (const n of text.match(FILE_NAME) || []) fileNames.add(n);
    }
    // 樣板裡的目錄常是常數（`${DIR}/${id}`）：開頭或結尾是變數的樣式比對路徑尾段
    const dynamic = [...patterns].map((p) => ({ p, re: new RegExp(`(?:^|/)${p}$`) }));

    return images.map((file) => {
        const name = rel(file);
        const key = resourceKey(name);
        const meta = `${file}.meta`;
        let bytes = fs.statSync(file).size;
        let ids = [];
        if (fs.existsSync(meta)) {
            const text = fs.readFileSync(meta, 'utf8');
            bytes += Buffer.byteLength(text);
            ids = text.match(UUID) || [];
        }
        const full = name.replace(IMAGE, '');
        const item = { path: name, bytes, status: 'unused', reason: '' };
        if (ids.some((id) => uuids.has(id))) return Object.assign(item, { status: 'used', reason: 'uuid' });
        if (ids.some((id) => [...(metaUsers.get(id) || [])].some((other) => other !== meta))) return Object.assign(item, { status: 'used', reason: '別的 meta 指到它' });
        if (fontPages.has(name)) return Object.assign(item, { status: 'used', reason: 'fnt 字型頁' });
        if (refs.has(key) || refs.has(full)) return Object.assign(item, { status: 'used', reason: '路徑字串' });
        const base = key.slice(key.lastIndexOf('/') + 1);
        const dir = key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '';
        const hit = dynamic.find((d) => d.re.test(key));
        if (hit) return Object.assign(item, { status: 'manual', reason: `可能由樣板組出：${hit.p.replace(/\\/g, '').split('[^/]*').join('{…}')}` });
        if (dir.includes('/') && literals.has(dir)) return Object.assign(item, { status: 'manual', reason: `目錄字串：${dir}` });
        if (base.length >= 3 && literals.has(base)) return Object.assign(item, { status: 'manual', reason: `有字串等於檔名：${base}` });
        // 資料寫相對路徑：'battle/action_icon_duel' 指 sprites/battle/…
        const part = [...key.matchAll(/\//g)].map((m) => key.slice(m.index + 1)).find((t) => t.includes('/') && literals.has(t));
        if (part) return Object.assign(item, { status: 'manual', reason: `有字串等於路徑尾段：${part}` });
        // help_brag_battle ← 資料裡的 id「brag_battle」
        const tail = [...base.matchAll(/_/g)].map((m) => base.slice(m.index + 1)).find((t) => t.length >= 6 && literals.has(t));
        if (tail) return Object.assign(item, { status: 'manual', reason: `名稱後段等於資料字串：${tail}` });
        if (sideRefs.has(key) || sideRefs.has(full)) return Object.assign(item, { status: 'manual', reason: '只有工具／測試引用' });
        const fileName = name.slice(name.lastIndexOf('/') + 1);
        if (fileNames.has(fileName)) return Object.assign(item, { status: 'manual', reason: `有檔案寫到檔名：${fileName}` });
        return item;
    });
}

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const sum = (list) => list.reduce((a, i) => a + i.bytes, 0);

function main(argv) {
    const value = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
    const root = path.resolve(value('--root') || path.join(__dirname, '..'));
    const items = scan(root);
    if (argv.includes('--json')) {
        console.log(JSON.stringify(items.filter((i) => i.status !== 'used'), null, 2));
        return;
    }
    const label = { used: '用到', manual: '待人工看', unused: '可刪清單' };
    const listFile = value('--list');
    if (listFile) {
        const byPath = new Map(items.map((i) => [i.path, i]));
        for (const line of fs.readFileSync(listFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
            const item = byPath.get(line) || byPath.get(`assets/resources/${line}`);
            console.log(item ? `${label[item.status]}\t${item.path}\t${item.reason}` : `找不到此圖\t${line}`);
        }
        return;
    }
    console.log(`圖檔 ${items.length} 張（含 meta ${mb(sum(items))}）`);
    for (const status of ['unused', 'manual']) {
        const list = items.filter((i) => i.status === status);
        console.log(`${label[status]}：${list.length} 張，${mb(sum(list))}`);
        const dirs = new Map();
        for (const i of list) {
            const dir = path.posix.dirname(i.path);
            dirs.set(dir, [...(dirs.get(dir) || []), i]);
        }
        for (const [dir, group] of [...dirs].sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, 15)) {
            console.log(`  ${mb(sum(group)).padStart(9)}  ${String(group.length).padStart(4)} 張  ${dir}`);
        }
    }
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { scan };
