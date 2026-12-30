// PROG-2-10858：棋盤 buff 格圖例（首戰教學第六步「格子倍數」）與點格小卡文案的 i18n 鍵。
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { TILE_BUFF_CARD, TILE_BUFF_TAP_SLOP_PX, computeTileBuffCardPlacement, decideTileBuffTap, isEmptyTerrainTap, watchUiTaps, pointInRect, tileBuffCardHeight, tileBuffCardScale, tileBuffCardRowCenters } from '../assets/scripts/battle/views/TileBuffInfoCard';
import { FirstBattleOperationGuide, OPERATION_GUIDE } from '../assets/scripts/core/systems/FirstBattleOperationGuide';

const ROOT = path.resolve(__dirname, '..');
const loadLocale = (loc: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${loc}.json`), 'utf8'));

const CARD_KEYS = [
    'ui.battle.tile_buff.card.title.gain',
    'ui.battle.tile_buff.card.title.debuff',
    'ui.battle.tile_buff.card.title.rare_gain',
    'ui.battle.tile_buff.card.title.rare_debuff',
    'ui.battle.tile_buff.card.stat.attack',
    'ui.battle.tile_buff.card.stat.hp',
    'ui.battle.tile_buff.card.amount',
    'ui.battle.tile_buff.card.effect_mul',
    'ui.battle.tile_buff.card.effect_div',
    'ui.battle.tile_buff.card.source',
];

export function createTileBuffLegendSuite(): TestSuite {
    const suite = new TestSuite('TileBuffLegend');

    suite.test('首戰教學第六步「格子倍數」：翻頁可達、說明紫為減益、綠為增益，文字不超過 60 字', () => {
        const g = new FirstBattleOperationGuide();
        g.advance('next'); // deploy -> clash
        g.advance('next'); // -> ultimate
        g.advance('next'); // -> victory
        g.advance('next'); // -> retreat
        g.advance('next'); // -> tile
        assert.equals('tile', g.step);
        const message = OPERATION_GUIDE.tile.message;
        assert.contains(message, '紫');
        assert.contains(message, '綠');
        assert.isTrue(message.length <= 60, `tile ${message.length}`);
        assert.equals(message, loadLocale('zh-TW')['battle.guide.step.tile']);
    });

    suite.test('四語系都有格子倍數與點格小卡的文案鍵', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const t = loadLocale(loc);
            assert.isTrue(typeof t['battle.guide.step.tile'] === 'string' && t['battle.guide.step.tile'].length > 0, `${loc} step.tile`);
            for (const k of CARD_KEYS) assert.isTrue(typeof t[k] === 'string' && t[k].length > 0, `${loc} 缺 ${k}`);
            assert.contains(t['ui.battle.tile_buff.card.amount'], '{1}');
            assert.contains(t['ui.battle.tile_buff.card.effect_div'], '{1}');
        }
    });

    suite.test('小卡底板高度涵蓋標題、倍數、說明、來源四行，內容都在底板內', () => {
        const h = tileBuffCardHeight();
        const ys = tileBuffCardRowCenters();
        assert.equals(4, ys.length);
        ys.forEach((y, i) => {
            const rh = TILE_BUFF_CARD.rowHeights[i];
            assert.isTrue(y + rh / 2 <= h / 2 - TILE_BUFF_CARD.padding + 1e-6, `row ${i} 超出上緣`);
            assert.isTrue(y - rh / 2 >= -h / 2 + TILE_BUFF_CARD.padding - 1e-6, `row ${i} 超出下緣`);
        });
    });

    suite.test('小卡位置：上排格子翻到下方、下排放上方、左右邊緣夾在範圍內，且不進頂列保留帶', () => {
        for (const [w, rh] of [[812, 375], [1920, 1080]] as const) {
            const sc = tileBuffCardScale(rh);
            const h = tileBuffCardHeight() * sc;
            const cw = TILE_BUFF_CARD.width * sc;
            const top = rh / 2 - rh * TILE_BUFF_CARD.topReserveRatio;
            const bottom = -rh / 2 + rh * TILE_BUFF_CARD.bottomReserveRatio;
            const inView = (p: { x: number; y: number }): boolean =>
                p.y + h / 2 <= top + 1e-6 && p.y - h / 2 >= bottom - 1e-6
                && p.x - cw / 2 >= -w / 2 - 1e-6 && p.x + cw / 2 <= w / 2 + 1e-6;
            // 下排：上方放得下
            const low = computeTileBuffCardPlacement(w, rh, 0, -rh * 0.3);
            assert.equals('above', low.side);
            assert.isTrue(inView(low), `${w} 下排`);
            // 上排：上方會進頂列保留帶，改下方
            const high = computeTileBuffCardPlacement(w, rh, 0, rh * 0.15);
            assert.equals('below', high.side);
            assert.isTrue(inView(high), `${w} 上排`);
            // 左右邊緣
            for (const ax of [-w / 2 + 5, w / 2 - 5]) {
                for (const ay of [-rh * 0.3, 0, rh * 0.15]) {
                    assert.isTrue(inView(computeTileBuffCardPlacement(w, rh, ax, ay)), `${w} 邊緣 ${ax},${ay}`);
                }
            }
        }
    });

    const tapBase = {
        press: { x: 100, y: 100 },
        release: { x: 102, y: 101 },
        slopPx: TILE_BUFF_TAP_SLOP_PX,
        flowBusy: false,
        onBoardCell: true,
        cellHasBuff: true,
        cellOccupied: false,
        onUi: () => false,
    };

    suite.test('點格判斷：短點擊在有 buff 的空格顯示；拖曳、無按下一律不動卡片', () => {
        assert.equals('show', decideTileBuffTap(tapBase));
        assert.equals('ignore', decideTileBuffTap({ ...tapBase, release: { x: 100 + TILE_BUFF_TAP_SLOP_PX + 1, y: 100 } }));
        assert.equals('show', decideTileBuffTap({ ...tapBase, release: { x: 100 + TILE_BUFF_TAP_SLOP_PX, y: 100 } }));
        assert.equals('ignore', decideTileBuffTap({ ...tapBase, press: null }));
    });

    suite.test('UI 點擊監看：每個可互動節點點一下都通知收卡；取消後不再通知，已銷毀節點略過', () => {
        const fake = (isValid: boolean) => {
            const listeners = new Set<() => void>();
            return {
                isValid,
                listeners,
                on: (_type: string, cb: () => void) => { listeners.add(cb); },
                off: (_type: string, cb: () => void) => { listeners.delete(cb); },
            };
        };
        const speed = fake(true);
        const setting = fake(true);
        const gone = fake(false);
        let taps = 0;
        const stop = watchUiTaps([speed, setting, gone], 'touch-end', () => { taps += 1; });
        speed.listeners.forEach(cb => cb());
        setting.listeners.forEach(cb => cb());
        assert.equals(2, taps);
        stop();
        assert.equals(0, speed.listeners.size);
        assert.equals(0, setting.listeners.size);
        assert.equals(1, gone.listeners.size);
    });

    suite.test('點格判斷：流程忙碌（回合推進、選目標等）中的短點擊收起卡片，不開新卡', () => {
        assert.equals('hide', decideTileBuffTap({ ...tapBase, flowBusy: true }));
    });

    suite.test('點格判斷：點到按鈕或面板（UI 遮擋）的短點擊收起卡片，不開新卡', () => {
        assert.equals('hide', decideTileBuffTap({ ...tapBase, onUi: () => true }));
        assert.equals('hide', decideTileBuffTap({ ...tapBase, onUi: () => true, cellHasBuff: false }));
    });

    suite.test('點格判斷：空白區、無 buff 格或格上有單位時收起卡片', () => {
        assert.equals('hide', decideTileBuffTap({ ...tapBase, onBoardCell: false }));
        assert.equals('hide', decideTileBuffTap({ ...tapBase, cellHasBuff: false }));
        assert.equals('hide', decideTileBuffTap({ ...tapBase, cellOccupied: true }));
    });

    suite.test('空地格判斷：只有無 buff、無單位的棋盤格才顯示地形說明（有兵的空 buff 格不顯示）', () => {
        assert.isTrue(isEmptyTerrainTap({ onBoardCell: true, cellHasBuff: false, cellOccupied: false }));
        assert.isFalse(isEmptyTerrainTap({ onBoardCell: true, cellHasBuff: false, cellOccupied: true }));
        assert.isFalse(isEmptyTerrainTap({ onBoardCell: true, cellHasBuff: true, cellOccupied: false }));
        assert.isFalse(isEmptyTerrainTap({ onBoardCell: false, cellHasBuff: false, cellOccupied: false }));
    });

    suite.test('點格判斷：UI 命中檢查只在短點擊時才呼叫（惰性）', () => {
        let calls = 0;
        const probe = (): boolean => { calls++; return false; };
        decideTileBuffTap({ ...tapBase, release: { x: 300, y: 100 }, onUi: probe });
        decideTileBuffTap({ ...tapBase, flowBusy: true, onUi: probe });
        assert.equals(0, calls);
        decideTileBuffTap({ ...tapBase, onUi: probe });
        assert.equals(1, calls);
    });

    suite.test('矩形命中：邊界含在內，矩形外不算', () => {
        const r = { x: 10, y: 20, width: 100, height: 50 };
        assert.isTrue(pointInRect(10, 20, r));
        assert.isTrue(pointInRect(110, 70, r));
        assert.isFalse(pointInRect(9, 20, r));
        assert.isFalse(pointInRect(111, 60, r));
    });

    suite.test('回合推進：TurnFlowManager 開始推進時就呼叫 bridge.hideTileBuffInfo（不等 TurnPhaseChanged）', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/TurnFlowManager.ts'), 'utf8');
        const block = src.slice(src.indexOf('c.isAdvancingTurn = true;'), src.indexOf('this._syncEndTurnLock();', src.indexOf('c.isAdvancingTurn = true;')));
        assert.contains(block, 'this.bridge.hideTileBuffInfo?.()');
        const bridgeSrc = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.contains(bridgeSrc, 'public hideTileBuffInfo(): void');
    });

    suite.test('i18n：教學第六步 en 編號為 "6."，與其他步驟格式一致；ui.guide.name 四語系保留', () => {
        const en = loadLocale('en');
        assert.isTrue(/^6\. /.test(en['battle.guide.step.tile']), en['battle.guide.step.tile']);
        assert.isTrue(/^5\. /.test(en['battle.guide.step.stalemate']));
        for (const loc of ['en', 'ja', 'zh-CN', 'zh-TW']) {
            assert.isTrue(typeof loadLocale(loc)['ui.guide.name'] === 'string', loc);
        }
    });

    return suite;
}
