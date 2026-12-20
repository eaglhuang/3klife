/**
 * LifeThisCallGuard — ui/life 底下的 cc 元件不會呼叫同檔不存在的 this.方法（PROG-2-12355）
 * 背景：LifeProtoScene 曾呼叫從未定義的 this.showHintLine，tsc（tests 範圍不含 cc 元件）沒抓到，到實跑才丟 TypeError。
 * 做法：純文字掃描，每個 `this.名稱(` 必須在同檔宣告過（方法、屬性、getter），或是 cc Component 內建成員。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life');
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

export function missingThisCalls(src: string, inheritedSrc = ''): string[] {
    const code = stripComments(src);
    const declCode = code + '\n' + stripComments(inheritedSrc);
    const called = new Set<string>();
    for (const m of code.matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*\(/g)) called.add(m[1]);
    const missing: string[] = [];
    for (const name of called) {
        if (COMPONENT_BUILTINS.has(name)) continue;
        const decl = new RegExp(`(?:^|[\\s;{}(,])(?:(?:public|private|protected|static|readonly|async|get|set)\\s+)*${name}\\s*(?:[(<:=!?]|\\bas\\b)`, 'm');
        // 宣告：method(  name<T>(  name:  name =  name!:  name?:
        const declared = [...declCode.matchAll(new RegExp(`^[ \\t]*(?:(?:public|private|protected|static|readonly|async|get|set)\\s+)*${name}\\s*[(<:=!?]`, 'gm'))];
        // 至少要有一處「宣告」；呼叫處 this.name( 不算（前面有 this.）
        if (declared.length === 0 && !decl.test(declCode.replace(new RegExp(`this\\.${name}`, 'g'), ''))) missing.push(name);
    }
    return missing;
}

export function createLifeThisCallGuardSuite(): TestSuite {
    const suite = new TestSuite('LifeThisCallGuard ui/life 不呼叫不存在的 this 方法 (PROG-2-12355)');

    suite.test('掃描器能抓到缺少的方法（自測）', () => {
        const bad = 'class A { private ok(): void {} run(): void { this.ok(); this.ghost(); } }';
        assert.isTrue(missingThisCalls(bad).join() === 'ghost');
        const good = 'class A { private ok(): void {} run(): void { this.ok(); this.scheduleOnce(() => 0, 1); } }';
        assert.isTrue(missingThisCalls(good).length === 0);
    });

    suite.test('ui/life 底下每個檔案的 this.xxx() 都有宣告', () => {
        const bad: string[] = [];
        for (const f of listTs(ROOT)) {
            const src = fs.readFileSync(f, 'utf8');
            // 繼承 LifePageBase 的頁面：方法宣告在基底類別
            const inherited = /extends\s+LifePageBase\b/.test(src) ? fs.readFileSync(path.join(ROOT, 'cocos/LifePageBase.ts'), 'utf8') : '';
            for (const n of missingThisCalls(src, inherited)) bad.push(`${path.relative(ROOT, f)}: this.${n}()`);
        }
        assert.isTrue(bad.length === 0, `缺少宣告：${bad.join('；')}`);
    });

    return suite;
}
