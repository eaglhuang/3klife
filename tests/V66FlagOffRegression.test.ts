/**
 * V66FlagOffRegression.test.ts — v66 總開關（worldTableOn）關著時行為不變的鎖定測試。
 *
 * 鎖的三件事：
 * 1. 大地圖城卡：只有原本的按鈕，沒有「打探」「買賣糧」（WorldMapPanel 與 WorldMapEntry 的掛載都在開關內）。
 * 2. 大廳頂欄糧草事件：開關關著時不開糧倉（接收端單元測試，可實跑）。
 * 3. 新入口 openGranaryFromTopbar 只在接收端的開關內被呼叫（靜態斷言，讀原始碼）。
 *
 * 註：第 1 項的 UI 掛載（cc 節點）無法在純邏輯測試中實跑，改用靜態斷言，誠實標示。
 */
import { TestSuite, assert } from './TestRunner';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import {
    bindV66ResTapReceiver,
    V66_RES_TAP_GRAIN,
    V66_RES_TAP_GOLD,
    V66_RES_TAP_SILVER,
    type V66ResTapBus,
} from '../assets/scripts/ui/core/V66ResTapReceiver';

/** 假匯流排：記下每個事件名的監聽者，手動 emit */
function fakeBus(): { bus: V66ResTapBus; emit: (name: string) => void } {
    const listeners = new Map<string, Array<(p: { kind?: string }) => void>>();
    const bus: V66ResTapBus = {
        on(name, fn) {
            const list = listeners.get(name) ?? [];
            list.push(fn);
            listeners.set(name, list);
            return () => { listeners.set(name, (listeners.get(name) ?? []).filter((f) => f !== fn)); };
        },
    };
    const emit = (name: string): void => { for (const fn of listeners.get(name) ?? []) fn({ kind: name }); };
    return { bus, emit };
}

function readSource(rel: string): string {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
}

export function createV66FlagOffRegressionSuite(): TestSuite {
    const suite = new TestSuite('V66FlagOffRegression', 1);

    suite.test('頂欄糧草事件：開關關著時不開糧倉（三種資源點擊都不動作）', () => {
        setWorldTableOnForTest(false);
        try {
            const { bus, emit } = fakeBus();
            let opened = 0;
            bindV66ResTapReceiver(bus, { openGranary: () => { opened++; } });
            emit(V66_RES_TAP_GRAIN);
            emit(V66_RES_TAP_GOLD);
            emit(V66_RES_TAP_SILVER);
            assert.equals(0, opened);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('頂欄糧草事件：開關開著時糧草點擊會開糧倉；金、銀兩本輪不反應', () => {
        setWorldTableOnForTest(true);
        try {
            const { bus, emit } = fakeBus();
            let opened = 0;
            bindV66ResTapReceiver(bus, { openGranary: () => { opened++; } });
            emit(V66_RES_TAP_GRAIN);
            emit(V66_RES_TAP_GOLD);
            emit(V66_RES_TAP_SILVER);
            assert.equals(1, opened);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('頂欄糧草事件：取消監聽後不再動作', () => {
        setWorldTableOnForTest(true);
        try {
            const { bus, emit } = fakeBus();
            let opened = 0;
            const offs = bindV66ResTapReceiver(bus, { openGranary: () => { opened++; } });
            for (const off of offs) off();
            emit(V66_RES_TAP_GRAIN);
            assert.equals(0, opened);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('城卡按鈕（靜態）：打探按鈕只在 intelOn 區塊內建立，買賣糧只在 granaryOn 區塊內建立', () => {
        const src = readSource('assets/scripts/ui/world/WorldMapPanel.ts');
        assert.isTrue(/if \(intelOn\(\)\) \{\s*this\._cardIntelBtn = mountUiButton/.test(src), '打探按鈕未包在 intelOn 內');
        assert.isTrue(/if \(granaryOn\(\)\) \{\s*this\._cardGranaryBtn = mountUiButton/.test(src), '買賣糧按鈕未包在 granaryOn 內');
        const beforeIntel = src.slice(0, src.indexOf('this._cardIntelBtn = mountUiButton'));
        assert.isFalse(/_cardIntelBtn\s*=/.test(beforeIntel), '打探按鈕在開關外被建立');
        assert.isTrue(/const row = \(intelOn\(\) \|\| granaryOn\(\)\) \? CARD_BTN_ROW : 0;/.test(src), '按鈕列高度未受開關控制');
    });

    suite.test('城卡回呼（靜態）：WorldMapEntry 只在 intelOn 或 granaryOn 下掛 setIntelOpener', () => {
        const src = readSource('assets/scripts/ui/world/WorldMapEntry.ts');
        const lines = src.split('\n').filter((l) => l.includes('setIntelOpener('));
        assert.equals(1, lines.length);
        assert.isTrue(lines[0].includes('intelOn()') && lines[0].includes('granaryOn()'), 'setIntelOpener 不在開關內');
    });

    suite.test('新入口（靜態）：openGranaryFromTopbar 只在接收端的開關閘門內被呼叫', () => {
        const receiver = readSource('assets/scripts/ui/core/V66ResTapReceiver.ts');
        assert.isTrue(/if \(enabled\(\)\) handlers\.openGranary\(\);/.test(receiver), '接收端沒有開關閘門');
        assert.isFalse(/handlers\.openGranary\(\)/.test(receiver.replace('if (enabled()) handlers.openGranary();', '')), '閘門外另有呼叫');
        const binder = readSource('assets/scripts/ui/core/LobbyHallScreenBinder.ts');
        const calls = binder.split('\n').filter((l) => l.includes('openGranaryFromTopbar'));
        assert.equals(1, calls.length);
        assert.isTrue(calls[0].includes('bindV66ResTapReceiver'), '大廳直接呼叫糧倉入口，未經接收端');
    });

    return suite;
}
