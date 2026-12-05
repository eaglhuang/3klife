/**
 * BattleTouchEnlarge — 戰場操作介面小螢幕放大純邏輯測試（PROG-2-10634）
 */
import { TestSuite, assert } from './TestRunner';
import {
    BATTLE_TOUCH_TARGET_PX,
    DEFAULT_BATTLE_TOUCH_ENLARGE,
    computeTouchEnlargeScale,
    groupsFor,
    hitAreasFor,
    isTouchEnlargeActive,
    parseBattleTouchEnlargeConfig,
    touchHitLocalRect,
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

    suite.test('判定區：延伸 0 時等於視覺框（錨點 0.5，中心在原點）', () => {
        const r = touchHitLocalRect(76, 72, 0.5, 0.5, { left: 0, right: 0, top: 0, bottom: 0 }, 0.347, 1);
        assert.equals(0, Number(r.x.toFixed(6)));
        assert.equals(0, Number(r.y.toFixed(6)));
        assert.equals(76, Number(r.w.toFixed(6)));
        assert.equals(72, Number(r.h.toFixed(6)));
    });

    suite.test('判定區：延伸以 CSS px 計，換回本地單位後畫面上正確增加', () => {
        const s = 0.347;
        const ext = { left: 21, right: 0, top: 2, bottom: 21 };
        const r = touchHitLocalRect(76, 72, 0.5, 0.5, ext, s, 1.04);
        // 畫面寬 = 本地寬 × 世界縮放 × 螢幕倍率 應為 視覺寬 + 左右延伸
        const cssW = r.w * s * 1.04;
        const cssH = r.h * s * 1.04;
        assert.equals(true, Math.abs(cssW - (76 * s * 1.04 + 21)) < 1e-6);
        assert.equals(true, Math.abs(cssH - (72 * s * 1.04 + 23)) < 1e-6);
    });

    suite.test('判定區資料：BattleLogComposite 與 ActionCommandComposite 各有列表，延伸皆非負', () => {
        const cfg = parseBattleTouchEnlargeConfig(dataJson);
        const log = hitAreasFor(cfg, 'BattleLogComposite');
        const act = hitAreasFor(cfg, 'ActionCommandComposite');
        assert.equals(true, log.some(a => a.node === 'BtnSetting'));
        assert.equals(true, act.some(a => a.node === 'DuelBtn'));
        for (const a of [...log, ...act]) {
            assert.equals(true, a.ext.left >= 0 && a.ext.right >= 0 && a.ext.top >= 0 && a.ext.bottom >= 0);
        }
    });

    suite.test('判定區資料壞掉時逐欄退回空列表，不丟例外', () => {
        const cfg = parseBattleTouchEnlargeConfig({ hitAreas: { X: [{ node: '' }, { node: 'A', ext: { left: -5 } }] } });
        assert.equals(1, hitAreasFor(cfg, 'X').length);
        assert.equals(0, hitAreasFor(cfg, 'X')[0].ext.left);
        assert.equals(0, hitAreasFor(cfg, 'Nope').length);
    });

    return suite;
}
