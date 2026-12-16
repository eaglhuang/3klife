/**
 * ScriptThisCallGuard — assets/scripts 底下不呼叫不存在的 this.方法（沿 extends 解繼承）（PROG-2-12360）
 * 背景：LifeProtoScene 曾呼叫從未定義的 this.showHintLine，tsc（tests 範圍不含 cc 元件）沒抓到，到實跑才丟 TypeError。
 * 做法：純文字掃描，每個 `this.名稱(` 必須在同檔或父類別宣告過（方法、屬性、getter），或是 cc Component 內建成員。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..', 'assets', 'scripts');
/** cc Component／Node 內建成員（this.xxx( 直接呼叫時不必在同檔宣告） */
const COMPONENT_BUILTINS = new Set([
    'schedule', 'scheduleOnce', 'unschedule', 'unscheduleAllCallbacks', 'addComponent', 'getComponent', 'getComponentInChildren',
    'getComponents', 'destroy', 'node', 'enabled', 'start', 'update', 'onLoad', 'onEnable', 'onDisable', 'onDestroy', 'lateUpdate',
    'resetInEditor', 'constructor', 'toString', 'hasOwnProperty',
]);

function listTs(dir: string): string[] {
    const out: string[] = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...listTs(p));
        else if (e.name.endsWith('.ts')) out.push(p);
    }
    return out;
}

function stripComments(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** 全專案 class 名稱 → 檔案內容（用來解繼承：呼叫的方法可能宣告在父類別） */
let CLASS_SRC: Map<string, string> | null = null;
function classSources(): Map<string, string> {
    if (CLASS_SRC) return CLASS_SRC;
    CLASS_SRC = new Map();
    for (const f of listTs(ROOT)) {
        const code = fs.readFileSync(f, 'utf8');
        for (const m of code.matchAll(/\bclass\s+([A-Za-z_$][\w$]*)/g)) CLASS_SRC.set(m[1], code);
    }
    return CLASS_SRC;
}

/** 這個檔案所有 class 的祖先檔案內容（沿 extends 往上，含介面 implements 不算） */
function inheritedCode(code: string): string {
    const seen = new Set<string>();
    let extra = '';
    const queue = [...code.matchAll(/\bclass\s+[\w$]+(?:<[^>{]*>)?\s+extends\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
    while (queue.length) {
        const n = queue.pop()!;
        if (seen.has(n)) continue;
        seen.add(n);
        const src = classSources().get(n);
        if (!src) continue;
        extra += '\n' + src;
        for (const m of src.matchAll(/\bclass\s+[\w$]+(?:<[^>{]*>)?\s+extends\s+([A-Za-z_$][\w$]*)/g)) queue.push(m[1]);
    }
    return extra;
}

export function missingThisCalls(src: string): string[] {
    const own = stripComments(src);
    // 呼叫用去註解版；宣告用原文（字串裡的 /* 會讓去註解誤吃一大段，宣告寧可多算也不能漏算）
    const code = own + '\n' + src + inheritedCode(own);
    const called = new Set<string>();
    for (const m of own.matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*\(/g)) called.add(m[1]);
    const missing: string[] = [];
    for (const name of called) {
        if (COMPONENT_BUILTINS.has(name)) continue;
        const decl = new RegExp(`(?:^|[\\s;{}(,])(?:(?:public|private|protected|static|readonly|async|get|set)\\s+)*${name}\\s*(?:[(<:=!?]|\\bas\\b)`, 'm');
        // 宣告：method(  name<T>(  name:  name =  name!:  name?:
        const declared = [...code.matchAll(new RegExp(`^[ \\t]*(?:(?:public|private|protected|static|readonly|async|get|set)\\s+)*${name}\\s*[(<:=!?]`, 'gm'))];
        // 至少要有一處「宣告」；呼叫處 this.name( 不算（前面有 this.）
        if (declared.length === 0 && !decl.test(code.replace(new RegExp(`this\\.${name}`, 'g'), ''))) missing.push(name);
    }
    return missing;
}

export function createScriptThisCallGuardSuite(): TestSuite {
    const suite = new TestSuite('ScriptThisCallGuard assets/scripts 不呼叫不存在的 this 方法 (PROG-2-12360)');

    suite.test('掃描器能抓到缺少的方法（自測）', () => {
        const bad = 'class A { private ok(): void {} run(): void { this.ok(); this.ghost(); } }';
        assert.isTrue(missingThisCalls(bad).join() === 'ghost');
        const good = 'class A { private ok(): void {} run(): void { this.ok(); this.scheduleOnce(() => 0, 1); } }';
        assert.isTrue(missingThisCalls(good).length === 0);
    });

    suite.test('assets/scripts 每個檔案的 this.xxx() 都有宣告（含繼承來的）', () => {
        const bad: string[] = [];
        for (const f of listTs(ROOT)) {
            for (const n of missingThisCalls(fs.readFileSync(f, 'utf8'))) bad.push(`${path.relative(ROOT, f)}: this.${n}()`);
        }
        assert.isTrue(bad.length === 0, `缺少宣告：${bad.join('；')}`);
    });

    return suite;
}
