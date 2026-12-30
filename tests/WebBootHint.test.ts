// @spec-source → 問題單 eaglhuang/3klife#2811（瀏覽器沒有 WebGL 時啟動頁一直停在載入）
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

interface FakeEl { textContent: string; style?: Record<string, string>; children: FakeEl[]; appendChild(c: FakeEl): void; addEventListener(n: string, f: () => void): void; click(): void; }

function el(withStyle: boolean): FakeEl {
    const handlers: Array<() => void> = [];
    const e: FakeEl = {
        textContent: '', children: [],
        appendChild(c) { this.children.push(c); },
        addEventListener(_n, f) { handlers.push(f); },
        click() { handlers.forEach((h) => h()); },
    };
    if (withStyle) e.style = {};
    return e;
}

/** 取出範本裡的啟動腳本，在假瀏覽器裡跑一遍 */
function boot(opts: { webgl: boolean; statusHasStyle?: boolean }) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'build-templates', 'web-desktop', 'index.ejs'), 'utf8');
    const code = /<script>([\s\S]*?)<\/script>/.exec(src)![1];
    const status = el(opts.statusHasStyle !== false);
    status.textContent = '正在啟動遊戲…';
    const listeners: Record<string, Array<(ev?: unknown) => void>> = {};
    let reloads = 0;
    const consoleErrors: unknown[][] = [];
    const fakeConsole = { error: (...a: unknown[]) => { consoleErrors.push(a); } };
    const win = {
        addEventListener: (n: string, f: (ev?: unknown) => void) => { (listeners[n] ||= []).push(f); },
        removeEventListener: (n: string, f: (ev?: unknown) => void) => { listeners[n] = (listeners[n] || []).filter((x) => x !== f); },
    };
    const doc = {
        getElementById: (id: string) => (id === 'web-boot-progress' ? status : null),
        createElement: (tag: string) => (tag === 'canvas'
            ? { getContext: () => (opts.webgl ? {} : null) }
            : el(true)),
    };
    new Function('window', 'document', 'console', 'location', code)(win, doc, fakeConsole, { reload: () => { reloads++; } });
    return {
        status, fakeConsole, reloads: () => reloads,
        fire: (name: string, ev?: unknown) => (listeners[name] || []).slice().forEach((f) => f(ev)),
    };
}

const HINT = '這個瀏覽器開不了遊戲畫面';

export function createWebBootHintSuite(): TestSuite {
    const suite = new TestSuite('WebBootHint');

    suite.test('沒有 WebGL：顯示換瀏覽器提示與「再試一次」，按下會重載', () => {
        const b = boot({ webgl: false });
        assert.isTrue(b.status.textContent.indexOf(HINT) === 0, '提示文字不對');
        assert.equals(1, b.status.children.length);
        assert.equals('再試一次', b.status.children[0].textContent);
        b.status.children[0].click();
        assert.equals(1, b.reloads());
    });

    suite.test('一般瀏覽器：保持「正在啟動遊戲」，不出現提示或按鈕', () => {
        const b = boot({ webgl: true });
        assert.equals('正在啟動遊戲…', b.status.textContent);
        assert.equals(0, b.status.children.length);
    });

    suite.test('一般錯誤不誤報成顯卡問題；含 16405 的無關紀錄也不算', () => {
        const b = boot({ webgl: true });
        b.fire('error', { message: 'Uncaught TypeError: x is not a function' });
        assert.isTrue(b.status.textContent.indexOf(HINT) < 0, '一般錯誤不該顯示顯卡提示');
        assert.equals(0, b.status.children.length);
        b.fakeConsole.error('loaded 16405 items from cache');
        assert.isTrue(b.status.textContent.indexOf(HINT) < 0, '無關紀錄含 16405 不該誤報');
        assert.equals(0, b.status.children.length);
    });

    suite.test('顯卡初始化錯誤（getExtension、Error Code 16405）會顯示提示', () => {
        const a = boot({ webgl: true });
        a.fire('error', { message: "Cannot read properties of null (reading 'getExtension')" });
        assert.isTrue(a.status.textContent.indexOf(HINT) === 0);
        const c = boot({ webgl: true });
        c.fakeConsole.error('Error code: 16405');
        assert.isTrue(c.status.textContent.indexOf(HINT) === 0);
        assert.equals(1, c.status.children.length, '只加一顆鈕');
    });

    suite.test('引擎 ready 後不再攔截，也不蓋掉正常畫面', () => {
        const b = boot({ webgl: true });
        b.fire('3klife-boot-ready');
        b.fire('error', { message: "reading 'getExtension'" });
        b.fakeConsole.error('Error code: 16405');
        assert.isTrue(b.status.textContent.indexOf(HINT) < 0);
        assert.equals(0, b.status.children.length);
    });

    suite.test('提示用的節點沒有 style（假 DOM）也不丟錯', () => {
        const b = boot({ webgl: false, statusHasStyle: false });
        assert.equals(1, b.status.children.length);
    });

    return suite;
}
