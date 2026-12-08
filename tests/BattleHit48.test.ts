/**
 * BattleHit48 — 812x375 支援卡啟用鈕與敵方軍師 chip 熱區 48px（PROG-2-11210）
 */
import { TestSuite, assert } from './TestRunner';
import { BATTLE_HIT_MIN_PX, battleHitSize, enemyChipExtraHit, enforceTouchMinDesign } from '../assets/scripts/ui/core/TouchTargetMin';
import { DEFAULT_BATTLE_SUPPORT_ROW as CFG } from '../assets/scripts/core/systems/BattleSupportRow';

export function createBattleHit48Suite(): TestSuite {
    const suite = new TestSuite('BattleHit48 (戰場熱區 48px)');
    const scale = 375 / 1080;
    const visibleWidth = 812 / scale;
    const chip = { width: CFG.enemyChipWidth, height: CFG.enemyChipHeight, top: CFG.enemyChipTop, right: CFG.enemyChipRight };

    suite.test('啟用鈕熱區：812x375 撐到 48px，已夠大不動', () => {
        assert.equals(true, battleHitSize(126, 1 / scale) * scale >= BATTLE_HIT_MIN_PX - 1e-9);
        assert.equals(200, battleHitSize(200, 1 / scale));
    });

    suite.test('敵方軍師 chip 補熱區：48px 正方、不出頂緣、不碰資源列說明鈕', () => {
        const box = enemyChipExtraHit(visibleWidth, scale, chip)!;
        assert.equals(true, box.size * scale >= BATTLE_HIT_MIN_PX - 1e-9);
        // 上緣貼畫面頂緣
        assert.equals(true, Math.abs(box.y + box.size / 2 - (chip.height / 2 + chip.top)) < 1e-6);
        const chipCenterX = visibleWidth - chip.right - chip.width / 2;
        const left = chipCenterX + box.x - box.size / 2;
        const right = left + box.size;
        const half = box.size / 2;
        const center = visibleWidth / 2;
        const barHalf = visibleWidth * 0.36 / 2;
        assert.equals(true, left >= center - 26 + half, '軍勢說明鈕');
        assert.equals(true, right <= center + barHalf - 26 - half, '兩欄糧草說明鈕');
        assert.equals(true, right <= center + 345 - 26 - half, '單欄糧草說明鈕');
    });

    suite.test('大螢幕或會重疊的比例（16:9 手機）不加熱區', () => {
        assert.equals(null, enemyChipExtraHit(1920, 1, chip));
        assert.equals(null, enemyChipExtraHit(1920, 375 / 1080, chip));
    });

    suite.test('空槽收合寬 44 螢幕 px：熱區補到 48；已夠寬的槽不放大', () => {
        const u = 1 / scale;
        assert.equals(true, battleHitSize(44 * u, u) * scale >= BATTLE_HIT_MIN_PX - 1e-9);
        assert.equals(200, battleHitSize(200, u));
    });

    suite.test('支援卡關閉鈕：字形 cs 很小時熱區仍至少 48 螢幕 px', () => {
        const u = 1 / scale;
        const cs = 26 * u; // fit=1 時 cs = 26 * u（設計單位）；1.6 倍後約 41.6 螢幕 px，低於 48
        assert.equals(true, cs * 1.6 * scale < BATTLE_HIT_MIN_PX);
        assert.equals(true, battleHitSize(cs * 1.6, u) * scale >= BATTLE_HIT_MIN_PX - 1e-9);
    });

    suite.test('虎符卡觸控下限改 48 螢幕 px：812x375 撐到 48 而非 44', () => {
        const w = enforceTouchMinDesign(224, scale, BATTLE_HIT_MIN_PX);
        assert.equals(true, w * scale >= BATTLE_HIT_MIN_PX - 1e-9);
        assert.equals(1000, enforceTouchMinDesign(1000, 1, BATTLE_HIT_MIN_PX));
    });

    return suite;
}
