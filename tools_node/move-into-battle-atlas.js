#!/usr/bin/env node
/**
 * move-into-battle-atlas.js — 搬圖進戰場圖集資料夾，並重寫 .meta 的自我指向欄位。
 *
 * 判定規則以 tests/ImageMetaSelfRef.test.ts 為準：
 *   userData.redirect 與各 subMeta 的 uuid／userData.imageUuidOrDatabaseUri，
 *   取 "@" 前段必須等於 meta.uuid。
 *
 * 用法：
 *   node tools_node/move-into-battle-atlas.js <png…> [--to <資料夾>] [--dry-run]
 *   node tools_node/move-into-battle-atlas.js --check [--to <資料夾>]
 *
 * --to 預設 assets/resources/ui/battle-atlas（相對於專案根）。
 * 任一檔有錯（不是 png、找不到、目的地同名…）→ 全部不動。
 * git 追蹤檔用 git mv；未追蹤檔用一般 rename。不覆蓋同名檔。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_TO = 'assets/resources/ui/battle-atlas';
const IMAGE_META_RE = /\.(png|jpe?g|webp)\.meta$/i;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** "uuid@sub" → 把 uuid 前段換成 own，保留 "@sub"；沒有 @ 就整個換成 own。 */
function withOwnPrefix(value, own) {
    const at = value.indexOf('@');
    return at >= 0 ? own + value.slice(at) : own;
}

/** 把 meta 內所有自我指向欄位改成自己的 uuid（原地修改並回傳）。 */
function rewriteSelfRefs(meta) {
    const own = meta.uuid;
    if (meta.userData && typeof meta.userData.redirect === 'string') {
        meta.userData.redirect = withOwnPrefix(meta.userData.redirect, own);
    }
    const walk = (subs) => {
        if (!subs || typeof subs !== 'object') return;
        for (const sub of Object.values(subs)) {
            if (typeof sub.uuid === 'string') sub.uuid = withOwnPrefix(sub.uuid, own);
            if (sub.userData && typeof sub.userData.imageUuidOrDatabaseUri === 'string') {
                sub.userData.imageUuidOrDatabaseUri = withOwnPrefix(sub.userData.imageUuidOrDatabaseUri, own);
            }
            walk(sub.subMetas);
        }
    };
    walk(meta.subMetas);
    return meta;
}

/** 回傳自我指向有問題的描述陣列（空陣列 = 正確）。 */
function selfRefProblems(meta) {
    const problems = [];
    if (typeof meta.uuid !== 'string' || meta.uuid === '') return ['缺 uuid'];
    const own = meta.uuid;
    const redirect = meta.userData && meta.userData.redirect;
    if (typeof redirect === 'string' && redirect.split('@')[0] !== own) {
        problems.push(`redirect 指向 ${redirect.split('@')[0]}`);
    }
    const walk = (subs, prefix) => {
        if (!subs || typeof subs !== 'object') return;
        for (const [key, sub] of Object.entries(subs)) {
            const label = `${prefix}${key}`;
            if (typeof sub.uuid === 'string' && sub.uuid.split('@')[0] !== own) {
                problems.push(`${label} uuid 指向 ${sub.uuid.split('@')[0]}`);
            }
            const target = sub.userData && sub.userData.imageUuidOrDatabaseUri;
            if (typeof target === 'string' && target.split('@')[0] !== own) {
                problems.push(`${label} imageUuidOrDatabaseUri 指向 ${target.split('@')[0]}`);
            }
            walk(sub.subMetas, `${label}/`);
        }
    };
    walk(meta.subMetas, 'subMetas.');
    return problems;
}

/** 讀 PNG 檔頭的寬高（只讀前 24 bytes）。 */
function pngSize(file) {
    const buf = Buffer.alloc(24);
    const fd = fs.openSync(file, 'r');
    try {
        fs.readSync(fd, buf, 0, 24, 0);
    } finally {
        fs.closeSync(fd);
    }
    if (!buf.subarray(0, 8).equals(PNG_SIG) || buf.toString('ascii', 12, 16) !== 'IHDR') {
        throw new Error(`不是有效的 PNG：${file}`);
    }
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readMeta(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeMeta(file, meta) {
    fs.writeFileSync(file, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}

/** 目的地資料夾裡找一份現有的 image meta（含 sprite-frame 子資源）當範本。 */
function findTemplate(dir) {
    if (!fs.existsSync(dir)) return null;
    for (const name of fs.readdirSync(dir).sort()) {
        if (!/\.png\.meta$/i.test(name)) continue;
        let meta;
        try {
            meta = readMeta(path.join(dir, name));
        } catch (e) {
            continue;
        }
        if (meta.importer === 'image' && meta.subMetas &&
            Object.values(meta.subMetas).some((s) => s.importer === 'sprite-frame')) {
            return meta;
        }
    }
    return null;
}

/** 依範本產生新圖的 meta：新 uuid、尺寸、整張未裁切的頂點資料。 */
function buildNewMeta(template, uuid, baseName, size) {
    const meta = JSON.parse(JSON.stringify(template));
    meta.uuid = uuid;
    const { width: w, height: h } = size;
    const hw = w / 2;
    const hh = h / 2;
    let spriteId = null;
    for (const [id, sub] of Object.entries(meta.subMetas)) {
        sub.displayName = baseName;
        if (sub.importer !== 'sprite-frame') continue;
        spriteId = spriteId || id;
        const ud = sub.userData || (sub.userData = {});
        Object.assign(ud, {
            trimThreshold: 1, rotated: false, offsetX: 0, offsetY: 0,
            trimX: 0, trimY: 0, width: w, height: h, rawWidth: w, rawHeight: h,
            borderTop: 0, borderBottom: 0, borderLeft: 0, borderRight: 0,
            trimType: 'none',
            vertices: {
                rawPosition: [-hw, -hh, 0, hw, -hh, 0, -hw, hh, 0, hw, hh, 0],
                indexes: [0, 1, 2, 2, 1, 3],
                uv: [0, h, w, h, 0, 0, w, 0],
                nuv: [0, 0, 1, 0, 0, 1, 1, 1],
                minPos: [-hw, -hh, 0],
                maxPos: [hw, hh, 0],
            },
        });
    }
    if (!spriteId) throw new Error('範本沒有 sprite-frame 子資源');
    meta.userData = meta.userData || {};
    meta.userData.redirect = `${uuid}@${spriteId}`;
    return rewriteSelfRefs(meta);
}

function isTracked(file) {
    const r = spawnSync('git', ['-C', path.dirname(file), 'ls-files', '--error-unmatch', '--', path.basename(file)], {
        encoding: 'utf8',
    });
    return r.status === 0;
}

function moveFile(src, dst, tracked) {
    if (tracked) {
        const r = spawnSync('git', ['-C', path.dirname(src), 'mv', '--', path.basename(src), dst], { encoding: 'utf8' });
        if (r.status !== 0) throw new Error(`git mv 失敗：${src}\n${r.stderr || r.stdout}`);
    } else {
        fs.renameSync(src, dst);
    }
}

/**
 * 搬圖。files 為 png 路徑陣列；opts: { to, dryRun, repoRoot }。
 * 回傳 { errors: string[], lines: string[] }。有 errors 時完全不動檔案。
 */
function moveIntoAtlas(files, opts = {}) {
    const repoRoot = opts.repoRoot || REPO_ROOT;
    const toDir = path.resolve(repoRoot, opts.to || DEFAULT_TO);
    const dryRun = !!opts.dryRun;
    const errors = [];
    const plans = [];
    const seen = new Set();

    if (files.length === 0) return { errors: ['沒有指定 png'], lines: [] };

    for (const f of files) {
        const src = path.resolve(f);
        const name = path.basename(src);
        if (!/\.png$/i.test(name)) { errors.push(`不是 png：${f}`); continue; }
        if (!fs.existsSync(src)) { errors.push(`找不到：${f}`); continue; }
        if (seen.has(name)) { errors.push(`重複的檔名：${name}`); continue; }
        seen.add(name);
        const dst = path.join(toDir, name);
        if (path.resolve(src) === path.resolve(dst)) { errors.push(`來源就是目的地：${name}`); continue; }
        if (fs.existsSync(dst) || fs.existsSync(dst + '.meta')) {
            errors.push(`目的地已有同名檔，不覆蓋：${name}`);
            continue;
        }
        const srcMeta = src + '.meta';
        const hasMeta = fs.existsSync(srcMeta);
        let size = null;
        try {
            size = pngSize(src);
        } catch (e) {
            errors.push(e.message);
            continue;
        }
        const plan = { src, dst, name, srcMeta, hasMeta, size, newMeta: null };
        if (!hasMeta) {
            const template = findTemplate(toDir);
            if (!template) {
                errors.push(`${name} 沒有 meta，且目的地找不到範本`);
                continue;
            }
            plan.newMeta = buildNewMeta(template, crypto.randomUUID(), path.basename(name, path.extname(name)), size);
        }
        plans.push(plan);
    }

    if (errors.length) return { errors, lines: [] };

    const lines = [];
    for (const p of plans) {
        const metaNote = p.hasMeta
            ? `meta 保留 uuid ${readMeta(p.srcMeta).uuid}，自我指向改為自己`
            : `新 meta，uuid ${p.newMeta.uuid}`;
        if (dryRun) {
            lines.push(`[dry-run] ${p.src} → ${p.dst}；${metaNote}`);
            continue;
        }
        fs.mkdirSync(toDir, { recursive: true });
        const pngTracked = isTracked(p.src);
        const dstMeta = p.dst + '.meta';
        if (p.hasMeta) {
            moveFile(p.src, p.dst, pngTracked);
            moveFile(p.srcMeta, dstMeta, isTracked(p.srcMeta));
            writeMeta(dstMeta, rewriteSelfRefs(readMeta(dstMeta)));
        } else {
            moveFile(p.src, p.dst, pngTracked);
            writeMeta(dstMeta, p.newMeta);
        }
        lines.push(`搬移 ${p.name} → ${toDir}；${metaNote}`);
    }
    return { errors: [], lines };
}

/**
 * 檢查資料夾：png 缺 meta、uuid 重複、自我指向錯誤。回傳問題陣列（空 = 通過）。
 */
function checkAtlas(dir) {
    const problems = [];
    const absDir = path.resolve(dir);
    if (!fs.existsSync(absDir)) return [`資料夾不存在：${absDir}`];
    const entries = fs.readdirSync(absDir, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => e.name)
        .sort();
    const names = new Set(entries);

    for (const name of entries) {
        if (/\.png$/i.test(name) && !names.has(name + '.meta')) problems.push(`缺 meta：${name}`);
    }

    const uuidOwner = new Map();
    for (const name of entries) {
        if (!/\.meta$/i.test(name)) continue;
        let meta;
        try {
            meta = readMeta(path.join(absDir, name));
        } catch (e) {
            problems.push(`meta 解析失敗：${name}`);
            continue;
        }
        if (typeof meta.uuid === 'string') {
            if (uuidOwner.has(meta.uuid)) {
                problems.push(`uuid 重複：${meta.uuid}（${uuidOwner.get(meta.uuid)}、${name}）`);
            } else {
                uuidOwner.set(meta.uuid, name);
            }
        }
        if (IMAGE_META_RE.test(name)) {
            for (const p of selfRefProblems(meta)) problems.push(`${name}：${p}`);
        }
    }
    return problems;
}

function usage() {
    return [
        '用法：',
        '  node tools_node/move-into-battle-atlas.js <png…> [--to <資料夾>] [--dry-run]',
        '  node tools_node/move-into-battle-atlas.js --check [--to <資料夾>]',
    ].join('\n');
}

function main(argv) {
    const args = argv.slice(2);
    const files = [];
    let to = DEFAULT_TO;
    let dryRun = false;
    let check = false;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--to') {
            to = args[++i];
            if (!to) { console.error('--to 缺少資料夾'); return 2; }
        } else if (a === '--dry-run') {
            dryRun = true;
        } else if (a === '--check') {
            check = true;
        } else if (a.startsWith('--')) {
            console.error(`未知參數：${a}\n${usage()}`);
            return 2;
        } else {
            files.push(a);
        }
    }

    if (check) {
        if (files.length) { console.error(usage()); return 2; }
        const problems = checkAtlas(path.resolve(REPO_ROOT, to));
        if (problems.length === 0) {
            console.log(`通過：${to}`);
            return 0;
        }
        console.error(`有 ${problems.length} 個問題：`);
        for (const p of problems) console.error(`  ✗ ${p}`);
        return 1;
    }

    if (files.length === 0) { console.error(usage()); return 2; }
    const result = moveIntoAtlas(files, { to, dryRun });
    if (result.errors.length) {
        console.error('未做任何搬移：');
        for (const e of result.errors) console.error(`  ✗ ${e}`);
        return 1;
    }
    for (const line of result.lines) console.log(line);
    return 0;
}

module.exports = { moveIntoAtlas, checkAtlas, rewriteSelfRefs, selfRefProblems, buildNewMeta, pngSize };

if (require.main === module) {
    process.exitCode = main(process.argv);
}
