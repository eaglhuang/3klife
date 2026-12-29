/**
 * GeneralPickerNoRecommend.test.ts — 內政選人對話框：無推薦對象時點對話框要有回應
 * 有推薦對象 → 點對話框跳到那一位（onSelect）；無推薦對象 → 不選人，但要發一則提示（SHOW_TOAST），不能沒反應。
 */
import { assert, TestSuite } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** 暫時用 cc.mock 載入畫面元件（全域 cc 樁沒有 addChild），用完還原模組快取 */
function loadSheet(): { cc: any; GeneralPickerSheet: any; services: () => any } {
    const Module = require('module');
    const base = require('./cc.mock') as any;
    // cc.mock 缺的列舉（Sprite.SizeMode、ScrollView.EventType）與 Node 行為在這裡補上，只在本測試的載入期間有效
    class Sprite extends base.Sprite { static SizeMode = { CUSTOM: 0, TRIMMED: 1, RAW: 2 }; static Type = { SIMPLE: 0, SLICED: 1, TILED: 2, FILLED: 3 }; }
    class ScrollView extends base.ScrollView { static EventType = { SCROLLING: 'scrolling', SCROLL_ENDED: 'scroll-ended', SCROLL_BEGAN: 'scroll-began' }; stopAutoScroll(): void {} }
    // cc.mock 的 Node.active 永遠為真、position 沒有值；這裡給本測試用的 Node 一個可寫的 active 與 position
    class Node extends base.Node {
        private _on = true;
        position = new base.Vec3(0, 0, 0);
        get active(): boolean { return this._on; }
        set active(v: boolean) { this._on = v; }
    }
    // cc.mock 的 Color.WHITE 只有宣告沒有值；頭像上色要用，這裡補上
    class Color extends base.Color { static WHITE = new base.Color(255, 255, 255, 255); }
    // ResourceManager 重試後會走 assetManager.loadAny；少了它，400ms 計時器會在之後的測試中丟例外、中斷整組測試
    const assetManager = { loadAny: (...args: any[]) => { args[args.length - 1](new Error('測試環境不載資源')); } };
    const cc = { ...base, Color, Node, Sprite, ScrollView, assetManager } as any;
    const load = Module._load;
    const ours = (k: string) => /[\\/]assets[\\/]scripts[\\/]/.test(k);
    const cached: Record<string, unknown> = {};
    for (const k of Object.keys(require.cache)) if (ours(k)) { cached[k] = require.cache[k]; delete require.cache[k]; }
    Module._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
        if (request === 'cc') return cc;
        return load.call(this, request, parent, isMain);
    };
    try {
        const { GeneralPickerSheet } = require('../assets/scripts/ui/components/GeneralPickerSheet');
        const { services } = require('../assets/scripts/core/managers/ServiceLoader');
        return { cc, GeneralPickerSheet, services };
    } finally {
        Module._load = load;
        for (const k of Object.keys(require.cache)) if (ours(k)) delete require.cache[k];
        Object.assign(require.cache, cached);
    }
}

async function toastsDuring(services: () => any, run: () => unknown): Promise<string[]> {
    const event = services().event as any;
    const own = Object.prototype.hasOwnProperty.call(event, 'emit');
    const orig = event.emit;
    const out: string[] = [];
    event.emit = (name: string, payload: { message?: string }) => { if (name === 'SHOW_TOAST') out.push(String(payload?.message)); };
    try { await run(); } finally { if (own) event.emit = orig; else delete event.emit; }
    return out;
}

/** 畫面父節點：要有 UITransform 尺寸（與 GeneralListRowReuse 一樣用 1920×1080 設計解析度） */
function makeParent(cc: any): any {
    const parent = new cc.Node('Canvas');
    parent.addComponent(cc.UITransform).setContentSize(1920, 1080);
    return parent;
}

function makeView(recommendId: string | undefined): any {
    return {
        title: '家政',
        now: '現在：甲',
        compare: null,
        rows: [{ id: 'a', name: '甲', tier: 1, gain: 0, status: '有空' }],
        selectedId: 'a',
        speech: { rank: '主事', line: '這事我不拿手。', side: '', recommendId },
        buttons: [],
    };
}

export function createGeneralPickerNoRecommendSuite(): TestSuite {
    const suite = new TestSuite('GeneralPickerNoRecommend 內政選人無推薦對象要有回應');

    suite.test('recommendId 為 undefined：點對話框要發 SHOW_TOAST，且不呼叫 onSelect', async () => {
        const { cc, GeneralPickerSheet, services } = loadSheet();
        const sheet = new GeneralPickerSheet(makeParent(cc));
        const picked: string[] = [];
        sheet.show(makeView(undefined), {
            onSelect: (id: string) => { picked.push(id); },
            onButton: () => {},
            onClose: () => {},
        });
        const bubble = (sheet as any)._bubble.node;
        const toasts = await toastsDuring(services, () => bubble.emit(cc.Node.EventType.TOUCH_END));
        assert.equals(0, picked.length, '無推薦對象時不應選人');
        assert.equals(1, toasts.length, '無推薦對象時應發一則提示');
        assert.equals('目前沒有更擅長的人選', toasts[0], '字典沒有鍵時提示應為中文，不露鍵名');
    });

    suite.test('recommendId 有值：點對話框跳到推薦的人，不發提示', async () => {
        const { cc, GeneralPickerSheet, services } = loadSheet();
        const sheet = new GeneralPickerSheet(makeParent(cc));
        const picked: string[] = [];
        sheet.show(makeView('b'), {
            onSelect: (id: string) => { picked.push(id); },
            onButton: () => {},
            onClose: () => {},
        });
        const bubble = (sheet as any)._bubble.node;
        const toasts = await toastsDuring(services, () => bubble.emit(cc.Node.EventType.TOUCH_END));
        assert.equals(1, picked.length);
        assert.equals('b', picked[0]);
        assert.equals(0, toasts.length);
    });

    return suite;
}
