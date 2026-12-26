// 蓋幕硬上限：永不回應 → 60 秒後一定有「重試／重新整理」；再次上膛不延長
import { readFileSync } from 'fs';
import { join } from 'path';
import { runInNewContext } from 'vm';
import { TestSuite, assert } from './TestRunner';
import { coverDeadline } from '../assets/scripts/shared/CoverDeadline';

const read = (p: string): string => readFileSync(join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');

interface El { id: string; textContent: string; children: El[]; style: Record<string, string>; appendChild(c: El): void; addEventListener(n: string, f: () => void): void; setAttribute(): void; remove(): void; click(): void }

/** 在假瀏覽器裡跑範本裡的上限腳本；時間手動推進 */
function page(preset: Record<string, unknown> = {}) {
    const code = [...read('build-templates/web-desktop/index.ejs').matchAll(/<script>([\s\S]*?)<\/script>/g)]
        .map((m) => m[1]).find((s) => s.indexOf('__coverDeadline = {') >= 0)!;
    let now = 0;
    let seq = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const listeners: Record<string, () => void> = {};
    const reloads: string[] = [];
    const body: El[] = [];
    const make = (): El => {
        let click = (): void => undefined;
        const node: El = {
            id: '', textContent: '', children: [], style: {},
            appendChild: (c) => { node.children.push(c); },
            addEventListener: (_n, f) => { click = f; },
            setAttribute: () => undefined,
            remove: () => { const i = body.indexOf(node); if (i >= 0) body.splice(i, 1); },
            click: () => click(),
        };
        return node;
    };
    const window: Record<string, unknown> = { ...preset, addEventListener: (n: string, f: () => void) => { listeners[n] = f; } };
    runInNewContext(code, {
        window,
        document: { createElement: make, body: { appendChild: (c: El) => { body.push(c); } } },
        navigator: { language: 'zh-TW' },
        location: { href: 'https://x/index.html?a=1', reload: () => { reloads.push('reload'); }, replace: (u: string) => { reloads.push(u); } },
        setTimeout: (fn: () => void, ms: number) => { timers.set(++seq, { at: now + ms, fn }); return seq; },
        clearTimeout: (h: number) => { timers.delete(h); },
        Date: { now: () => now },
    });
    const advance = (ms: number): void => {
        now += ms;
        for (const [h, t] of [...timers]) if (t.at <= now) { timers.delete(h); t.fn(); }
    };
    const api = window.__coverDeadline as { done(k: string): void };
    const buttons = (): El[] => (body[0]?.children ?? []).slice(2);
    return { window, api, advance, body, buttons, reloads, ready: () => listeners['3klife-boot-ready']?.() };
}

/** 讓遊戲端呼叫打到假瀏覽器 */
function withGame(run: (p: ReturnType<typeof page>) => void): void {
    const p = page();
    const g = globalThis as { __coverDeadline?: unknown };
    g.__coverDeadline = p.window.__coverDeadline;
    try { p.ready(); run(p); } finally { delete g.__coverDeadline; }
}

export function createCoverDeadlineSuite(): TestSuite {
    const suite = new TestSuite('蓋幕硬上限');

    suite.test('啟動頁永不回應：60 秒後出現兩顆鈕，按得到、真的重載', () => {
        const p = page();
        p.advance(59_999);
        assert.equals(0, p.body.length);
        p.advance(1);
        assert.equals('重試,重新整理', p.buttons().map((b) => b.textContent).join(','));
        p.buttons()[0].click();
        p.buttons()[1].click();
        assert.equals('reload', p.reloads[0]);
        assert.equals('https://x/index.html?a=1&fresh=60000', p.reloads[1]);
    });

    suite.test('啟動完成就不出現；慢載完成後面板自己收掉', () => {
        const fast = page();
        fast.ready();
        fast.advance(120_000);
        assert.equals(0, fast.body.length);
        const slow = page();
        slow.advance(60_000);
        slow.ready();
        assert.equals(0, slow.body.length);
    });

    suite.test('沒有 WebGL 那頁已有按鈕，不再蓋一層', () => {
        const p = page({ __bootBlocked: true });
        p.advance(120_000);
        assert.equals(0, p.body.length);
    });

    suite.test('換場／戰場永不回應：以第一次上膛起算，再上膛不延長', () => withGame((p) => {
        coverDeadline.arm();
        p.advance(19_999);
        assert.equals(0, p.body.length);
        p.advance(1);
        // 20 秒：下方問一句、只有重試鈕
        assert.equals('cover-deadline-ask', p.body[0].id);
        assert.equals('還在載入，要重試嗎？,重試', p.body[0].children.map((c) => c.textContent).join(','));
        p.advance(20_000);
        coverDeadline.arm();
        p.advance(20_000);
        assert.equals(1, p.body.length);
        assert.equals('cover-deadline', p.body[0].id);
        assert.equals(2, p.buttons().length);
        coverDeadline.done();
        assert.equals(0, p.body.length);
    }));

    suite.test('等玩家轉橫的時間不算，前後合計滿 60 秒才出現', () => withGame((p) => {
        coverDeadline.arm();
        p.advance(30_000);
        coverDeadline.hold();
        p.advance(600_000);
        assert.equals('cover-deadline-ask', p.body[0].id);
        coverDeadline.resume();
        p.advance(29_999);
        assert.equals('cover-deadline-ask', p.body[0].id);
        p.advance(1);
        assert.equals(2, p.buttons().length);
    }));

    suite.test('20 秒後載好：詢問條自己收掉，之後也不出面板', () => withGame((p) => {
        coverDeadline.arm();
        p.advance(25_000);
        coverDeadline.done();
        p.advance(120_000);
        assert.equals(0, p.body.length);
    }));

    suite.test('沒有範本腳本的環境呼叫無事；重試回 false 讓呼叫端退回原做法', () => {
        coverDeadline.arm();
        coverDeadline.done();
        assert.isFalse(coverDeadline.retry());
    });

    suite.test('掛點：換場上膛、非戰場換場成功解除、戰場蓋上上膛揭開才解除', () => {
        assert.contains(read('assets/scripts/core/managers/SceneManager.ts'), 'coverDeadline.arm();');
        assert.contains(read('assets/scripts/ui/scenes/LoadingScene.ts'), 'if (target.name !== SceneName.Battle) coverDeadline.done();');
        const battle = read('assets/scripts/battle/views/BattleScene.ts');
        assert.contains(battle, 'this._startupOpacity.opacity = 0;\n    coverDeadline.arm();');
        assert.contains(battle, 'this._startupOpacity.opacity = 255;\n      coverDeadline.done();');
    });

    return suite;
}
