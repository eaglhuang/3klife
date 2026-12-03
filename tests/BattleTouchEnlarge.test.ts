/**
 * BattleTouchEnlarge — 戰場操作介面小螢幕放大純邏輯測試（PROG-2-10634）
 */
import { TestSuite, assert } from './TestRunner';
import {
    BATTLE_TOUCH_TARGET_PX,
    DEFAULT_BATTLE_TOUCH_ENLARGE,
    computeTouchEnlargeScale,
    groupsFor,
    isTouchEnlargeActive,
    parseBattleTouchEnlargeConfig,
} from '../assets/scripts/core/systems/BattleTouchEnlarge';
import { designToScreenScale } from '../assets/scripts/ui/core/TouchTargetMin';
import dataJson from '../assets/resources/data/battle-touch-enlarge.json';

export function createBattleTouchEnlargeSuite(): TestSuite {
    const suite = new TestSuite('BattleTouchEnlarge (戰場操作介面小螢幕放大，PROG-2-10634)');

    suite.test('812x375 倍率約 0.347，啟用；1920x1080 倍率 1，不啟用（1920 不變）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s812 = designToScreenScale(812, 375, 1920, 1080, false);
        assert.equals(0.35, Number(s812.toFixed(2)));
        assert.equals(true, isTouchEnlargeActive(s812, cfg));
        assert.equals(false, isTouchEnlargeActive(1, cfg));
        assert.equals(false, isTouchEnlargeActive(0.75, cfg));
        assert.equals(false, isTouchEnlargeActive(0, cfg));
    });

    suite.test('大螢幕不放大：倍率 1 回傳 1', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        assert.equals(1, computeTouchEnlargeScale(1, 72, cfg, 1.9));
    });

    suite.test('812x375 行動群最小邊 72 設計px：倍率拉到 48 CSS px 所需，但受 maxScale 限制', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const wanted = BATTLE_TOUCH_TARGET_PX / (s * 72);
        // 理想倍率約 1.92，但資料檔上限較低，應取上限
        const g = groupsFor(cfg, 'ActionCommandComposite')[0];
        assert.equals(true, wanted > g.maxScale);
        assert.equals(g.maxScale, computeTouchEnlargeScale(s, 72, cfg, g.maxScale));
    });

    suite.test('上限夠大時，放大後最小邊的畫面 px 達到目標下限', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        const k = computeTouchEnlargeScale(s, 72, cfg, 5);
        assert.equals(true, 72 * k * s >= BATTLE_TOUCH_TARGET_PX - 1e-9);
        assert.equals(true, Math.abs(72 * k * s - BATTLE_TOUCH_TARGET_PX) < 1e-9);
    });

    suite.test('已達下限的群組不放大（倍率不小於 1）', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const s = designToScreenScale(812, 375, 1920, 1080, false);
        // 設計 200px 高 → 畫面 69px，已超過 48，回傳 1
        assert.equals(1, computeTouchEnlargeScale(s, 200, cfg, 3));
    });

    suite.test('資料不足（最小邊 0）不放大', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        assert.equals(1, computeTouchEnlargeScale(0.35, 0, cfg, 3));
    });

    suite.test('資料檔缺漏或壞掉：逐欄退回預設，不丟例外', () => {
        const cfg = parseBattleTouchEnlargeConfig({ activeBelowScale: 'x', targetMinPx: -3, groups: { A: [{ node: '' }, 7] } });
        assert.equals(DEFAULT_BATTLE_TOUCH_ENLARGE.activeBelowScale, cfg.activeBelowScale);
        assert.equals(1, cfg.targetMinPx);
        assert.equals(undefined, cfg.groups.A);
        assert.equals(undefined, parseBattleTouchEnlargeConfig(null).groups.X);
    });

    suite.test('資料檔的群組都指定錨點與 minChildren', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const all = [...groupsFor(cfg, 'ActionCommandComposite'), ...groupsFor(cfg, 'BattleLogComposite')];
        assert.equals(true, all.length >= 3);
        for (const g of all) {
            assert.equals(true, g.minChildren.length >= 1);
            assert.equals(true, g.anchor[0] >= 0 && g.anchor[0] <= 1 && g.anchor[1] >= 0 && g.anchor[1] <= 1);
        }
    });

    return suite;
}
