#!/usr/bin/env node
/**
 * 提醒：影響勝負的戰鬥檔改了、RULE_VER 沒動 → 印警告。只提醒，永遠 exit 0。
 * 只比程式 token，改註解或排版不算。畫面層（battle/views）不算。
 *
 * 用法：node tools_node/rule-ver-battle-reminder.js [底版 ref，預設 origin/test/stack]
 *       與底版的分岔點比對，含尚未提交的修改。
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const VERSION_FILE = 'assets/scripts/shared/api/RuleVersion.ts';

function isBattleRuleFile(p) {
    return p.startsWith('assets/scripts/battle/') && p.endsWith('.ts') && !p.endsWith('.d.ts')
        && !p.startsWith('assets/scripts/battle/views/');
}

function tokens(text) {
    if (text === null) return '';
    const s = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
    const out = [];
    for (let k = s.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = s.scan()) out.push(s.getTokenText());
    return out.join('\u0000');
}

function ruleVer(text) {
    const m = /export\s+const\s+RULE_VER\b[^=]*=\s*(\d+)/.exec(text || '');
    return m ? Number(m[1]) : null;
}

/** 回傳需要提醒的戰鬥檔；版本有動就回空陣列。read 讀不到（新增或刪除）回 null。 */
function findUnversioned(changed, readBase, readHead) {
    if (ruleVer(readBase(VERSION_FILE)) !== ruleVer(readHead(VERSION_FILE))) return [];
    return changed.filter((p) => isBattleRuleFile(p) && tokens(readBase(p)) !== tokens(readHead(p)));
}

function main() {
    const git = (...a) => execFileSync('git', ['-C', ROOT, '-c', 'core.quotepath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
    let base;
    try {
        base = git('merge-base', process.argv[2] || 'origin/test/stack', 'HEAD').trim();
    } catch (e) {
        console.warn('[rule-ver-reminder] 找不到底版，略過檢查（可在參數指定 ref）。');
        return;
    }
    const lines = (s) => s.split('\n').filter(Boolean);
    const changed = [...new Set([
        ...lines(git('diff', '--name-only', '--no-renames', base)),
        ...lines(git('ls-files', '--others', '--exclude-standard')),
    ])];
    const readBase = (p) => { try { return git('show', `${base}:${p}`); } catch (e) { return null; } };
    const readHead = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return null; } };
    const hit = findUnversioned(changed, readBase, readHead);
    if (hit.length === 0) return;
    console.warn(`[rule-ver-reminder] 警告：${hit.length} 個戰鬥檔有改，但 RULE_VER 沒動。若會影響勝負，請遞增版本。`);
    for (const p of hit) console.warn('  ' + p);
}

module.exports = { isBattleRuleFile, findUnversioned };
if (require.main === module) main();
