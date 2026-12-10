#!/usr/bin/env node
'use strict';

/**
 * generate-asset-meta.js (PROG-2-11279)
 *
 * 替「內容與 .meta 無關」的新資源產生 Cocos .meta：資料夾、.ts、.json。
 * 匯入器版本抄附近同類型已進版控的 .meta，uuid 用全新的 v4。
 * 圖片、prefab、場景、模型、音訊等一律拒絕，必須用 Cocos Creator 產生
 * （subMetas / userData 要從檔案內容算出來）。
 *
 * Usage:
 *   node tools_node/generate-asset-meta.js <assets/...> [...] [--dry-run]
 *   node tools_node/generate-asset-meta.js --missing [--dry-run]   # untracked-meta 閘門列出的全部
 *
 * 不覆寫任何既有 .meta。缺 .meta 的上層資料夾會一併補上。有任何一項被拒絕時 exit 1。
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIRECTORY = '<dir>';
const IMPORTERS = { [DIRECTORY]: 'directory', '.ts': 'typescript', '.json': 'json' };
const MIN_SAMPLES = 3;
const MAX_SAMPLES = 50;
const NEEDS_EDITOR = '無法正確產生，必須用 Cocos Creator 開專案讓它產生 .meta';

function git(root, args, input) {
    return cp.spawnSync('git', ['-c', 'core.quotepath=off', ...args], {
        cwd: root, input, maxBuffer: 1 << 28, windowsHide: true,
    });
}

function gitList(root, args) {
    const result = git(root, args);
    if (result.status !== 0) throw new Error(`git ${args[0]} 失敗：${String(result.stderr || result.error)}`);
    return result.stdout.toString('utf8').split('\0').filter(Boolean);
}

function typeKey(rel, isDirectory) {
    return isDirectory ? DIRECTORY : path.posix.extname(rel).toLowerCase();
}

/** 只看類型能不能產生（不看內容）。給閘門訊息分類用 */
function canGenerate(rel, isDirectory) {
    return Object.prototype.hasOwnProperty.call(IMPORTERS, typeKey(rel, isDirectory));
}

function repoState(root) {
    const tracked = new Set(gitList(root, ['ls-files', '-z', '--', 'assets']));
    const directories = new Set();
    for (const file of tracked) {
        const parts = file.split('/');
        for (let i = 2; i < parts.length; i++) directories.add(parts.slice(0, i).join('/'));
    }
    const head = git(root, ['diff', '-z', '--name-only', '--no-renames', '--diff-filter=D', 'HEAD', '--', 'assets']);
    const deletedMetas = head.status === 0
        ? head.stdout.toString('utf8').split('\0').filter((file) => file.endsWith('.meta'))
        : [];
    return { tracked, directories, deletedMetas };
}

/** 讀 index 裡的內容，sparse checkout 沒展開的檔案也讀得到 */
function readIndexTexts(root, files) {
    const result = git(root, ['cat-file', '--batch'], files.map((file) => `:${file}\n`).join(''));
    if (result.status !== 0) throw new Error('git cat-file 失敗');
    const output = result.stdout;
    let offset = 0;
    return files.map(() => {
        const headerEnd = output.indexOf(0x0a, offset);
        const size = Number(output.slice(offset, headerEnd).toString('utf8').split(' ')[2]);
        const text = output.slice(headerEnd + 1, headerEnd + 1 + size).toString('utf8');
        offset = headerEnd + 1 + size + 1;
        return text;
    });
}

/** 由近到遠找同類型、沒有 subMetas / userData 的 .meta，取最常見的版本與 files */
function findTemplate(root, state, rel, key) {
    const candidates = [...state.tracked].filter((file) => {
        if (!file.endsWith('.meta')) return false;
        const source = file.slice(0, -'.meta'.length);
        if (key === DIRECTORY) return state.directories.has(source);
        return state.tracked.has(source) && typeKey(source, false) === key;
    }).sort();
    const isEmpty = (value) => !value || Object.keys(value).length === 0;

    for (let dir = path.posix.dirname(rel); dir !== '.'; dir = path.posix.dirname(dir)) {
        const nearby = candidates.filter((file) => file.startsWith(`${dir}/`)).slice(0, MAX_SAMPLES);
        const votes = new Map();
        let samples = 0;
        for (const text of readIndexTexts(root, nearby)) {
            let meta;
            try { meta = JSON.parse(text); } catch { continue; }
            if (meta.importer !== IMPORTERS[key] || !isEmpty(meta.subMetas) || !isEmpty(meta.userData)) continue;
            const shape = JSON.stringify({ ver: meta.ver, importer: meta.importer, files: meta.files });
            votes.set(shape, (votes.get(shape) || 0) + 1);
            samples += 1;
        }
        if (samples >= MIN_SAMPLES || (samples > 0 && dir === 'assets')) {
            return JSON.parse([...votes].sort((a, b) => b[1] - a[1])[0][0]);
        }
    }
    return null;
}

function buildMeta(template, uuid = crypto.randomUUID()) {
    const meta = {
        ver: template.ver,
        importer: template.importer,
        imported: true,
        uuid,
        files: template.files,
        subMetas: {},
        userData: {},
    };
    return `${JSON.stringify(meta, null, 2)}\n`;
}

/** Spine / DragonBones 的 json 用別的匯入器 */
function jsonProblem(text) {
    let data;
    try { data = JSON.parse(text.replace(/^﻿/, '')); } catch (error) { return `JSON 解析失敗：${error.message}`; }
    if (data && ((data.skeleton && data.skeleton.spine) || data.armature)) return `骨骼動畫 JSON ${NEEDS_EDITOR}`;
    return '';
}

/** 回傳 { status: 'create' | 'exists' | 'refused', reason?, content? } */
function planOne(root, state, rel) {
    const refused = (reason) => ({ rel, status: 'refused', reason });
    const parts = rel.split('/');
    if (parts[0] !== 'assets' || parts.length < 2 || parts.includes('..')) return refused('只處理 assets/ 底下的路徑');
    if (parts.some((segment) => segment.startsWith('.'))) return refused('隱藏檔不被 Cocos 匯入');

    const absolute = path.join(root, rel);
    const metaRel = `${rel}.meta`;
    if (fs.existsSync(`${absolute}.meta`)) return { rel, status: 'exists' };
    if (state.tracked.has(metaRel) || git(root, ['cat-file', '-e', `HEAD:${metaRel}`]).status === 0) {
        return refused(`${metaRel} 已在版控裡，請用 git restore 取回，不要換 uuid`);
    }
    if (!fs.existsSync(absolute)) return refused('找不到這個檔案或資料夾');

    const moved = state.deletedMetas.find((file) => path.posix.basename(file) === path.posix.basename(metaRel));
    if (moved) return refused(`看起來是搬移：請用 git mv ${moved} ${metaRel} 保留原 uuid`);

    const key = typeKey(rel, fs.statSync(absolute).isDirectory());
    if (!canGenerate(rel, key === DIRECTORY)) return refused(`${key || '無副檔名'} ${NEEDS_EDITOR}`);
    if (key === '.json') {
        const problem = jsonProblem(fs.readFileSync(absolute, 'utf8'));
        if (problem) return refused(problem);
    }
    const template = findTemplate(root, state, rel, key);
    if (!template) return refused(`找不到同類型的既有 .meta 可抄版本；${NEEDS_EDITOR}`);
    return { rel, status: 'create', content: buildMeta(template) };
}

/** 目標加上缺 .meta 的上層資料夾，上層排前面 */
function expandTargets(root, state, targets) {
    const all = new Set();
    for (const rel of targets) {
        const parts = rel.split('/');
        for (let i = 2; parts[0] === 'assets' && i < parts.length; i++) {
            const dir = parts.slice(0, i).join('/');
            if (!state.tracked.has(`${dir}.meta`) && !fs.existsSync(path.join(root, `${dir}.meta`))) all.add(dir);
        }
        all.add(rel);
    }
    return [...all].sort();
}

function generate(root, targets, { dryRun = false } = {}) {
    const state = repoState(root);
    return expandTargets(root, state, targets).map((rel) => {
        const plan = planOne(root, state, rel);
        if (plan.status === 'create' && !dryRun) {
            fs.writeFileSync(path.join(root, `${rel}.meta`), plan.content, { encoding: 'utf8', flag: 'wx' });
        }
        return plan;
    });
}

function toRepoPath(root, input) {
    const rel = path.relative(root, path.resolve(root, input)).replace(/\\/g, '/');
    return rel.replace(/\.meta$/, '');
}

function main(argv) {
    const dryRun = argv.includes('--dry-run');
    let targets = argv.filter((arg) => !arg.startsWith('--')).map((arg) => toRepoPath(ROOT, arg));
    const missingMode = argv.includes('--missing');
    if (missingMode) {
        const { findMissingMeta } = require('./check-untracked-meta');
        targets = targets.concat(findMissingMeta([...repoState(ROOT).tracked]));
    }
    if (!targets.length) {
        if (missingMode) { console.log('[generate-asset-meta] 沒有缺 .meta 的已追蹤資源'); return 0; }
        console.error('Usage: node tools_node/generate-asset-meta.js <assets/...> [...] | --missing  [--dry-run]');
        return 1;
    }
    const results = generate(ROOT, targets, { dryRun });
    for (const result of results) {
        if (result.status === 'create') console.log(`${dryRun ? '會產生' : '已產生'} ${result.rel}.meta`);
        else if (result.status === 'exists') console.log(`已存在，未覆寫（記得 git add） ${result.rel}.meta`);
        else console.error(`拒絕 ${result.rel}：${result.reason}`);
    }
    return results.some((result) => result.status === 'refused') ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { canGenerate, generate, buildMeta };
