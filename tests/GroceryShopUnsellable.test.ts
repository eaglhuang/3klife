/**
 * GroceryShopUnsellable.test.ts — 雜貨鋪賣出頁點到不可賣的傳家物：要跳 toast 說明原因，且不改賣出狀態。
 * 舊版不可賣列沒掛 TOUCH_END，玩家點了完全沒回饋。
 */
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** 暫時換掉 cc 替身缺的部分與服務層的 event；結束後全部還原 */
async function withFakeCc(emitted: { name: string; payload: any }[], run: (cc: any) => Promise<void>): Promise<void> {
    const cc = require('cc');
    const NP = cc.Node.prototype;
    class UT {
        node: any; width = 100; height = 100; anchorX = 0.5; anchorY = 0.5;
        setContentSize(w: number, h: number): void { this.width = w; this.height = h; }
        setAnchorPoint(x: number, y: number): void { this.anchorX = x; this.anchorY = y; }
        get contentSize(): { width: number; height: number } { return { width: this.width, height: this.height }; }
    }
    const patches: [any, string, unknown][] = [
        [cc, 'UITransform', UT],
        [cc, 'Color', class {}],
        [cc, 'Texture2D', class { static PixelFormat = { RGBA8888: 0 }; reset(): void {} uploadData(): void {} addRef(): void {} decRef(): void {} }],
        [NP, 'addChild', function (this: any, c: any) { if (c.parent !== this) { this.children.push(c); c.parent = this; } }],
        [NP, 'setPosition', function (this: any, x: number, y: number) { this.position = { x, y }; }],
        [NP, 'once', function () {}],
        [NP, 'destroy', function () {}],
    ];
    const saved = patches.map(([o, k]) => [o, k, Object.getOwnPropertyDescriptor(o, k)] as const);
    for (const [o, k, v] of patches) Object.defineProperty(o, k, { value: v, configurable: true, writable: true });
    const sv = require('../assets/scripts/core/managers/ServiceLoader').services();
    const savedEvent = Object.getOwnPropertyDescriptor(sv, 'event');
    const fakeEvent = { emit: (name: string, payload: any) => { emitted.push({ name, payload }); } };
    Object.defineProperty(sv, 'event', { get: () => fakeEvent, configurable: true });
    try {
        await run(cc);
    } finally {
        for (const [o, k, d] of saved) { if (d) Object.defineProperty(o, k, d); else delete o[k]; }
        if (savedEvent) Object.defineProperty(sv, 'event', savedEvent); else delete sv.event;
    }
}

/** 畫面中心為原點的場景根節點（同 LifeProtoScene） */
function sceneRoot(cc: any, w: number, h: number): any {
    const root = new cc.Node('life');
    root.addComponent(cc.UITransform).setContentSize(w, h);
    return root;
}

export function createGroceryShopUnsellableSuite(): TestSuite {
    const suite = new TestSuite('雜貨鋪賣出頁：不可賣傳家物點擊回饋');

    suite.test('點不可賣的傳家物列：跳 SHOW_TOAST 說明原因，且不呼叫 sell、不改賣出狀態', async () => {
        const emitted: { name: string; payload: any }[] = [];
        await withFakeCc(emitted, async (cc) => {
            const { GroceryShopPanel } = require('../assets/scripts/ui/life/cocos/GroceryShopPanel');
            const heirloom = { uid: 'h1', itemId: 'heir', recipeId: 'r', quality: 'q', nameKey: 'n', price: 0, arrow: '', sellable: false, special: false };
            let sellCalls = 0;
            const controller = {
                silver: 0,
                buyRows: () => [],
                sellRows: () => [heirloom],
                sell: () => { sellCalls++; return { ok: false, reason: 'heirloom' }; },
            };
            const root = sceneRoot(cc, 1080, 2337);
            GroceryShopPanel.open(root, { t: (k: string) => k, controller, workName: () => '傳家寶', onPractice() {}, onClose() {} });
            const panel = root.getChildByName('GroceryShopPanel');
            panel.getComponent(GroceryShopPanel).showTab('sell');
            const btn = panel.getChildByName('Panel').getChildByName('List').getChildByName('Row_0').getChildByName('Btn');
            btn.emit('touch-end');
            const toasts = emitted.filter((e) => e.name === 'SHOW_TOAST');
            assert.equals(1, toasts.length, '點不可賣列應發一則 SHOW_TOAST');
            assert.equals('life.grocery.unsellable_heirloom', toasts[0]?.payload?.message, 'toast 文字應為不可賣說明鍵');
            assert.equals(0, sellCalls, '不可賣列點擊不得呼叫 sell');
        });
    });

    return suite;
}
