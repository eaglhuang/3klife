/**
 * TreasureCodex.test.ts — 寶物圖鑑（BAG-08，PROG-2-1391）
 *
 * 鎖住：寶物分類才進圖鑑；曾取得（取得紀錄或目前持有）即亮；累計次數只算紀錄內；
 * 圖鑑摘要只在寶物分類頁顯示，並接上道具背包畫面。
 * Unity 對照：像成就圖鑑，從取得 Log 與背包判斷亮燈，圖鑑頁本身不存任何狀態。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { buildTreasureCodex, treasureCodexEnabled } from '../assets/scripts/core/systems/TreasureCodex';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { BagFlow, type BagFlowHost } from '../assets/scripts/ui/coreux/BagFlow';
import { TREASURE_CODEX_ZH, treasureCodexText } from '../assets/scripts/ui/coreux/TreasureCodexText';
import { bagHostOf, type LobbyStorageContext } from '../assets/scripts/ui/scenes/lobby/LobbyStorageModel';
import { Node, UITransform, Widget } from 'cc';
import { BagPage } from '../assets/scripts/ui/coreux/BagPage';
import { UxPainter } from '../assets/scripts/ui/coreux/UxPainter';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { withNodes } from './UiKit.test';
import { ITEM_TREASURE, ITEM_REFRESH, PlayerInventory } from '../assets/scripts/core/systems/PlayerInventory';
import type { ItemAcquisitionRecord } from '../assets/scripts/core/systems/ItemAcquisitionLog';
import { ItemBagController } from '../assets/scripts/ui/core/ItemBagController';

const LOG: ItemAcquisitionRecord[] = [
    { itemId: ITEM_TREASURE, amount: 1, source: 'DROP' },
    { itemId: ITEM_TREASURE, amount: 2, source: 'TASK' },
    { itemId: ITEM_REFRESH, amount: 5, source: 'SHOP' },
];

function flowHost(inventory: PlayerInventory, codex = false): BagFlowHost {
    return {
        inventory: () => inventory, useItem: () => ({ ok: true, inventory }), now: () => 0,
        openWish: () => undefined, openShop: () => undefined,
        ...(codex ? { treasureCodex: () => buildTreasureCodex([], inventory) } : {}),
    };
}

export function createTreasureCodexSuite(): TestSuite {
    const suite = new TestSuite('TreasureCodex (寶物圖鑑 BAG-08)');

    suite.test('只列寶物分類的道具，非寶物道具不進圖鑑', () => {
        const view = buildTreasureCodex([], {});
        assert.equals(1, view.totalCount);
        assert.equals(ITEM_TREASURE, view.entries[0].itemId);
    });

    suite.test('取得紀錄累計次數，且只算寶物', () => {
        const view = buildTreasureCodex(LOG, {});
        assert.equals(3, view.entries[0].totalAcquired);
        assert.isTrue(view.entries[0].obtained);
        assert.equals(1, view.obtainedCount);
        assert.isTrue(view.complete);
        assert.equals('寶物圖鑑 1/1', view.summaryLine);
    });

    suite.test('沒有紀錄但目前持有（舊檔）也算已取得', () => {
        const inventory: PlayerInventory = { [ITEM_TREASURE]: 1 };
        const view = buildTreasureCodex([], inventory);
        assert.isTrue(view.entries[0].obtained);
        assert.equals(0, view.entries[0].totalAcquired);
        assert.equals(1, view.entries[0].owned);
    });

    suite.test('完全沒取得過時圖鑑為未填滿', () => {
        const view = buildTreasureCodex([{ itemId: ITEM_REFRESH, amount: 1, source: 'SHOP' }], {});
        assert.isFalse(view.entries[0].obtained);
        assert.isFalse(view.complete);
        assert.equals('寶物圖鑑 0/1', view.summaryLine);
    });

    suite.test('道具背包只在寶物分類頁顯示圖鑑摘要，其他分類不顯示', () => {
        const controller = new ItemBagController({
            inventory: () => ({}),
            acquisitionLog: () => LOG,
            useItem: () => ({ ok: true, inventory: {} }),
            now: () => 0,
        });
        assert.equals('', controller.getFlowView().texts.bagMessage);
        controller.setCategory('寶物');
        assert.equals('寶物圖鑑 1/1', controller.getFlowView().texts.bagMessage);
        controller.setCategory('消耗品');
        assert.equals('', controller.getFlowView().texts.bagMessage);
    });

    suite.test('預覽開關：預覽版且 ?treasureCodex=1 才開', () => {
        assert.isTrue(treasureCodexEnabled(true, '?a=1&treasureCodex=1'));
        assert.isFalse(treasureCodexEnabled(false, '?treasureCodex=1'));
        assert.isFalse(treasureCodexEnabled(true, '?treasureCodex=10'));
        assert.isFalse(treasureCodexEnabled(true, ''));
    });

    suite.test('沒開旗標時大廳不給圖鑑，背包寶物頁沒有入口也不留位置', async () => {
        const session = new GameSession(1);
        const host = bagHostOf({ session: () => session, lookup: (key: string) => key } as unknown as LobbyStorageContext);
        assert.isTrue(host.treasureCodex === undefined);
        const flow = new BagFlow(flowHost({ [ITEM_TREASURE]: 1 }));
        await flow.act('tab:5');
        const screen = flow.draw(1920, 1080);
        assert.isTrue(screen.codex === undefined);
        assert.isTrue(flow.view(8).codex === undefined);
    });

    suite.test('開著時只有寶物頁籤有入口，空背包也有', async () => {
        const flow = new BagFlow(flowHost({}, true));
        assert.isTrue(flow.draw(1920, 1080).codex === undefined);
        await flow.act('tab:5');
        assert.equals('寶物圖鑑 0/1', flow.draw(1920, 1080).codex?.label);
        await flow.act('tab:1');
        assert.isTrue(flow.draw(1920, 1080).codex === undefined);
    });

    suite.test('各種螢幕：入口位置不出界、不蓋到格子與字', async () => {
        const errors: string[] = [];
        for (const items of [{}, { [ITEM_TREASURE]: 12 }] as PlayerInventory[]) {
            const flow = new BagFlow(flowHost(items, true));
            await flow.act('tab:5');
            for (const size of UX_TEST_SIZES) {
                const screen = flow.draw(size.w, size.h, size.insets);
                const slot = screen.codex!;
                errors.push(...checkUxScreen(size, screen.frame, [...screen.items, { k: 'button', name: 'CodexSlot', action: 'codex', style: 'dark', label: slot.label, size: 14, x: slot.x, y: slot.y, w: slot.w, h: slot.h }]));
            }
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('入庫紀錄接得上圖鑑文字：取得過、舊檔持有、沒拿過', async () => {
        const session = new GameSession(1);
        const read = () => treasureCodexText(buildTreasureCodex(session.itemAcquisitionLog, session.inventory));
        assert.isTrue(read().body.includes('◇ 傳家寶物：還沒拿到過'));
        await session.addItem(ITEM_TREASURE, 2, 'DROP');
        assert.equals('寶物圖鑑（1／1）', read().title);
        assert.isTrue(read().body.includes('手上有 2 個\n紀錄內取得過 2 個'));
        const old = treasureCodexText(buildTreasureCodex([], { [ITEM_TREASURE]: 1 }));
        assert.isTrue(old.body.includes('沒有留下取得次數'));
    });

    suite.test('背包頁：寶物頁籤掛出共用按鈕，按下開圖鑑彈窗；換頁籤藏起、關背包一起收掉', () => withNodes(async () => {
        // 共用替身畫不出 UxPainter，這裡只看頁面上多掛的節點
        const paint = UxPainter.prototype as unknown as { render: unknown; clear: unknown };
        const widget = Widget.prototype as unknown as { updateAlignment?: unknown };
        const old = { render: paint.render, clear: paint.clear, align: widget.updateAlignment };
        paint.render = () => undefined;
        paint.clear = () => undefined;
        widget.updateAlignment = () => undefined;
        try {
            const parent = new Node('root');
            parent.addComponent(UITransform).setContentSize(1920, 1080);
            const page = new BagPage(parent, flowHost({ [ITEM_TREASURE]: 1 }, true));
            const shown = (prefix: string) => page.node.children.filter((c) => c.name.startsWith(prefix) && c.isValid && c.active);
            page.open();
            assert.equals(0, shown('UiButton:').length);
            await page.act('tab:5');
            const [entry] = shown('UiButton:');
            assert.isTrue(!!entry, '寶物頁籤要有圖鑑鈕');
            entry.emit(Node.EventType.TOUCH_START);
            entry.emit(Node.EventType.TOUCH_END);
            assert.equals(1, shown('UiPopup:treasure_codex').length);
            page.close();
            assert.equals(0, shown('UiPopup:').length);
            page.open();
            await page.act('tab:5');
            await page.act('tab:0');
            assert.equals(0, shown('UiButton:').length);
            page.close();
        } finally {
            paint.render = old.render;
            paint.clear = old.clear;
            // 原本沒有就刪掉，別留一個 undefined 影響後面的測試
            if (old.align) widget.updateAlignment = old.align; else delete widget.updateAlignment;
        }
    }));

    suite.test('翻譯申請檔與備援表同值', () => {
        const json = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
        const asked = new Map<string, string>(json('i18n-requests/dc-51-treasure-codex.json').requests.map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        const zh = json('assets/resources/i18n/zh-TW.json');
        for (const [key, text] of Object.entries(TREASURE_CODEX_ZH)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
