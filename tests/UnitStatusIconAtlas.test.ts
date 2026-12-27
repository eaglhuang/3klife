/**
 * UnitStatusIconAtlas.test.ts — 頭頂狀態圖示的圓盤與準星改用圖集白圖染色（沒合批時）。
 * 鎖住：三張白圖都有接上、圖沒載到保留 Graphics 退路、缺圖只重試一輪、棋盤 buff 格的 drawStatusIconDisc 不動。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const root = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createUnitStatusIconAtlasSuite(): TestSuite {
    const suite = new TestSuite('UnitStatusIconAtlas (狀態圖示圓盤與準星圖集化)');
    const BAR = 'assets/scripts/battle/views/UnitStatusIconBar.ts';

    suite.test('三張白圖（battle_disc_white、battle_ring_white、battle_px_white）都從共用常數載入', () => {
        const src = read(BAR);
        assert.isTrue(src.includes('BATTLE_DISC_FRAME, BATTLE_PX_FRAME, BATTLE_RING_FRAME'), '要 import 三張白圖常數');
        assert.isTrue(src.includes('peekBattleBoxFrame(BATTLE_DISC_FRAME)'), '圓盤要用 peek');
        assert.isTrue(src.includes('peekBattleBoxFrame(BATTLE_RING_FRAME)'), '圓環要用 peek');
        assert.isTrue(src.includes('peekBattleBoxFrame(BATTLE_PX_FRAME)'), '短線要用 px 白圖');
        for (const f of ['battle_disc_white', 'battle_ring_white', 'battle_px_white']) {
            assert.isTrue(fs.existsSync(path.join(root, `assets/resources/ui/battle-atlas/${f}.png`)), `${f} 圖檔要存在`);
        }
    });

    suite.test('沒合批的圓盤與準星：圖集沒載到就退回 Graphics 原畫法', () => {
        const src = read(BAR);
        assert.isTrue(src.includes('if (!paintDiscAtlas(slot.node, ICON_SIZE / 2, entry.isDebuff, tint))'), '圓盤缺圖要退回');
        assert.isTrue(src.includes('drawStatusIconDisc(slot.graphics, ICON_SIZE / 2, entry.isDebuff, tint);'), 'Graphics 圓盤退路保留');
        assert.isTrue(src.includes('if (!paintCrosshairAtlas(slot.symbol.node, ICON_SIZE / 2))'), '準星缺圖要退回');
        assert.isTrue(src.includes('drawCrosshair(slot.symbol, ICON_SIZE / 2);'), 'Graphics 準星退路保留');
    });

    suite.test('缺圖時只重試一輪（額度 1），且經 loadBattleBoxFrame 報警告（同一張圖只一次）', () => {
        const src = read(BAR);
        assert.isTrue(src.includes('private atlasRetryBudget = 1;'));
        assert.isTrue(src.includes('if (this.atlasRetryBudget <= 0 || this.atlasRetryQueued) return;'));
        assert.isTrue(src.includes('if (atlasOk) this.atlasRetryBudget = 1;'));
        const box = read('assets/scripts/ui/components/BattleBoxSprite.ts');
        assert.isTrue(box.includes('reportBattleAtlasMiss(path)'), '載入失敗要走警告');
    });

    suite.test('準星疊在圓盤之上：Symbol 的層序排在 Disc 子節點之後', () => {
        const src = read(BAR);
        assert.isTrue(src.includes("c.name.startsWith('Disc')"), 'Symbol 層序要跳過圓盤子節點');
    });

    suite.test('棋盤 buff 格仍用 drawStatusIconDisc（TileBuffMarkers 不在本次範圍）', () => {
        const src = read(BAR);
        assert.isTrue(src.includes('export function drawStatusIconDisc('), '函式簽章保留');
        const tile = read('assets/scripts/battle/views/TileBuffMarkers.ts');
        assert.isTrue(tile.includes('drawStatusIconDisc(fly.graphics, ICON_RADIUS, badge.isDebuff);'));
    });

    return suite;
}
