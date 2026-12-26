#!/usr/bin/env node
/**
 * rule-ver-fingerprint.js — 共用規則版本（ruleVer）的指紋（PROG-2-11861，doc_spec_1609 §3.1）
 *
 * 範圍：伺服器重演會用到的程式碼＝`assets/scripts/core/api/localserver/**` 的每個 .ts，
 *       加上它們以相對路徑 import 到、且位於 SCOPE_PREFIXES 內的 .ts（遞迴）。
 *       排除純型別與傳輸檔（見 EXCLUDE）：它們改了不影響重演結果。
 *       第一階段只追 localserver、shared 與學府規則（core/systems/nurture）：命令處理器目前還間接 import 到 cc 與 UI（約 700 個檔），
 *       PROG-2-11664 隔離完 cc 依賴、伺服器真正開始重演前，再把 core/systems 規則檔加進 SCOPE_PREFIXES。
 * 指紋：每個檔案用 TypeScript scanner 取出 token（去掉空白與註解）後做 sha256，
 *       再依路徑排序合成一個 sha256。只改註解、排版不需要遞增 ruleVer。
 *
 * 用法：
 *   node tools_node/rule-ver-fingerprint.js            印出目前指紋與 lock 是否一致（不一致 exit 1）
 *   node tools_node/rule-ver-fingerprint.js --write    遞增 RULE_VER 後，用它把 lock 更新成目前指紋
 *   node tools_node/rule-ver-fingerprint.js --list     列出納入指紋的檔案
 *
 * Unity 對照：像 Addressables 的 content hash，邏輯 dll 變了就要換版號，伺服器才知道該用哪一版重演。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const SEED_DIR = 'assets/scripts/core/api/localserver';
const LOCK_PATH = path.join(ROOT, 'tests/fixtures/rule-ver-lock.json');
const RULE_VERSION_FILE = path.join(ROOT, 'assets/scripts/shared/api/RuleVersion.ts');
/** 第一階段的指紋範圍（見檔頭說明） */
const SCOPE_PREFIXES = ['assets/scripts/core/api/localserver/', 'assets/scripts/shared/', 'assets/scripts/core/systems/nurture/'];
/** 整個資料夾都算起點：學府規則不論有沒有被 localserver 直接 import 到，改了都要換版（總PM 12/26） */
const RULE_DIRS = ['assets/scripts/core/systems/nurture'];
/** 改了不影響重演結果的檔案（型別、傳輸、版本號本身） */
const EXCLUDE = new Set([
    'assets/scripts/shared/api/ApiProtocol.ts',
    'assets/scripts/shared/api/IApiClient.ts',
    'assets/scripts/shared/api/ApiErrors.ts',
    'assets/scripts/shared/api/ServerProtocol.ts',
    'assets/scripts/shared/api/RuleVersion.ts',
]);

function rel(abs) { return path.relative(ROOT, abs).split(path.sep).join('/'); }

function resolveImport(fromAbs, spec) {
    if (!spec.startsWith('.')) return null; // 套件或 cc：不在範圍（cc 由 check-server-imports 守門）
    const base = path.resolve(path.dirname(fromAbs), spec);
    for (const cand of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
        if (cand.endsWith('.ts') && fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    return null;
}

function importsOf(abs, text) {
    const out = [];
    const info = ts.preProcessFile(text, true, true);
    for (const r of info.importedFiles) {
        const hit = resolveImport(abs, r.fileName);
        if (hit) out.push(hit);
    }
    return out;
}

function tokenDigest(text) {
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, /* skipTrivia */ true, ts.LanguageVariant.Standard, text);
    const h = crypto.createHash('sha256');
    for (let k = scanner.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = scanner.scan()) {
        h.update(scanner.getTokenText());
        h.update('\u0000');
    }
    return h.digest('hex');
}

function collectFiles() {
    const seedAbs = path.join(ROOT, SEED_DIR);
    const queue = [];
    (function walk(dir) {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) walk(p);
            else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) queue.push(p);
        }
    })(seedAbs);
    for (const dir of RULE_DIRS) {
        for (const name of fs.readdirSync(path.join(ROOT, dir))) {
            if (name.endsWith('.ts') && !name.endsWith('.d.ts')) queue.push(path.join(ROOT, dir, name));
        }
    }
    const seen = new Set();
    while (queue.length) {
        const abs = queue.pop();
        if (seen.has(abs)) continue;
        if (!SCOPE_PREFIXES.some((p) => rel(abs).startsWith(p))) continue;
        seen.add(abs);
        const text = fs.readFileSync(abs, 'utf8');
        for (const dep of importsOf(abs, text)) if (!seen.has(dep)) queue.push(dep);
    }
    return [...seen].map(rel).filter((r) => !EXCLUDE.has(r)).sort();
}

function computeFingerprint() {
    const files = collectFiles();
    const h = crypto.createHash('sha256');
    for (const f of files) {
        h.update(f);
        h.update('\u0000');
        h.update(tokenDigest(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^﻿/, '')));
        h.update('\n');
    }
    return { files, fingerprint: h.digest('hex') };
}

function readRuleVer() {
    const m = /export const RULE_VER\s*=\s*(\d+)/.exec(fs.readFileSync(RULE_VERSION_FILE, 'utf8'));
    if (!m) throw new Error('RuleVersion.ts 找不到 `export const RULE_VER = <整數>`');
    return Number(m[1]);
}

function readLock() {
    return JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
}

/** 純判斷：回傳 null 表示一致；否則回傳錯誤訊息（契約測試與 CLI 共用） */
function evaluateLock(current, lock) {
    const { fingerprint, ruleVer, fileCount } = current;
    if (lock.fingerprint === fingerprint && lock.ruleVer === ruleVer) return null;
    if (ruleVer < lock.ruleVer) return `RULE_VER (${ruleVer}) 不可小於 lock 紀錄的 ${lock.ruleVer}。`;
    if (lock.ruleVer === ruleVer) {
        return `共用規則程式已改動（${fileCount} 個檔案的指紋變了），但 RULE_VER 仍是 ${ruleVer}。` +
            '請把 assets/scripts/shared/api/RuleVersion.ts 的 RULE_VER 加 1，再執行 node tools_node/rule-ver-fingerprint.js --write。';
    }
    return `RULE_VER 已改為 ${ruleVer}，但 lock 仍是 ${lock.ruleVer}；請執行 node tools_node/rule-ver-fingerprint.js --write。`;
}

function checkLock() {
    const { fingerprint, files } = computeFingerprint();
    return evaluateLock({ fingerprint, ruleVer: readRuleVer(), fileCount: files.length }, readLock());
}

function writeLock() {
    const { fingerprint, files } = computeFingerprint();
    const ruleVer = readRuleVer();
    const prev = fs.existsSync(LOCK_PATH) ? readLock() : null;
    if (prev && prev.fingerprint !== fingerprint && prev.ruleVer === ruleVer) {
        throw new Error(`指紋變了但 RULE_VER 仍是 ${ruleVer}：先把 RULE_VER 加 1 再 --write。`);
    }
    const data = { ruleVer, fingerprint, fileCount: files.length };
    fs.writeFileSync(LOCK_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    return data;
}

module.exports = { computeFingerprint, checkLock, evaluateLock, tokenDigest, readRuleVer, LOCK_PATH };

if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.includes('--list')) {
        for (const f of computeFingerprint().files) console.log(f);
    } else if (args.includes('--write')) {
        console.log(JSON.stringify(writeLock(), null, 2));
    } else {
        const err = checkLock();
        if (err) { console.error(`✗ ${err}`); process.exit(1); }
        console.log('✓ RULE_VER 與共用規則指紋一致');
    }
}
