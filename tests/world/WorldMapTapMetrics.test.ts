/**
 * 大地圖點擊半徑／容差與直式城資訊卡尺寸（PROG-2-12782）：桌機不變、手機放大、卡片不超出畫面。
 */
import { assert, TestSuite } from '../TestRunner';
import { cardCenter, cardScale, pickRadiusUi, tapSlopUi, CARD_MIN_PT } from '../../assets/scripts/ui/world/WorldMapTapMetrics';

export function createWorldMapTapMetricsSuite(): TestSuite {
    const suite = new TestSuite('WorldMapTapMetrics (點城半徑、點擊容差、直式資訊卡)');

    suite.test('桌機（upp≈1）點城半徑與點擊容差維持原設計 26／12', () => {
        assert.equals(26, pickRadiusUi(1));
        assert.equals(12, tapSlopUi(1));
        assert.equals(26, pickRadiusUi(0), 'upp 無效當 1');
        assert.equals(12, tapSlopUi(-3), 'upp 無效當 1');
    });

    suite.test('手機點城半徑至少 22 點（直徑約 44 點），點擊容差至少 10 點', () => {
        const upp = 1080 / 390;
        assert.equals(true, pickRadiusUi(upp) >= 22 * upp - 1e-6, '半徑 ≥ 22 點');
        assert.equals(true, Math.abs(pickRadiusUi(upp) - 22 * upp) < 1e-6, '手機半徑 = 22 點');
        assert.equals(true, tapSlopUi(upp) >= 10 * upp - 1e-6, '手機容差 ≥ 10 點');
        assert.equals(true, tapSlopUi(upp) >= 12, '容差不低於桌機 12');
    });

    suite.test('橫式資訊卡縮放恆為 1（維持原樣）', () => {
        assert.equals(1, cardScale(2338, 1080, 1080 / 390, 300, 14, 18));
        assert.equals(1, cardScale(1920, 1080, 1, 300, 14, 18));
    });

    suite.test('直式資訊卡：字級約 14 點以上，寬不超過畫面（扣邊距）', () => {
        const W = 1080, H = 2338, upp = H / 844;
        const edge = 18 * upp;
        const k = cardScale(W, H, upp, 300, 14, edge);
        assert.equals(true, 14 * k >= CARD_MIN_PT * upp - 1e-6, '字級 ≥ 14 點');
        assert.equals(true, 300 * k <= W - 2 * edge + 1e-6, '寬不超出畫面');
        assert.equals(true, k > 1, '直式比橫式大');
    });

    suite.test('直式窄螢幕：寬度不夠時縮小卡片，寧可字小也不溢出', () => {
        const W = 360, H = 400, upp = 1;
        const edge = 18;
        const k = cardScale(W, H, upp, 300, 14, edge);
        assert.equals(true, 300 * k <= W - 2 * edge + 1e-6, '寬不超出畫面');
        assert.equals(true, k > 0, '放大倍數為正');
    });

    suite.test('卡片位置：直式下方置中（不在右上）；橫式維持左下角', () => {
        const p = cardCenter(1080, 2338, 831, 288, 50, true);
        assert.equals(0, p.x, '直式水平置中');
        assert.equals(true, p.y - 288 / 2 >= -2338 / 2 + 50 - 1e-6, '底邊不低於邊距');
        assert.equals(true, p.y + 288 / 2 < 0, '卡片在畫面下半，不蓋右上關閉鈕');
        const l = cardCenter(1920, 1080, 300, 104, 18, false);
        assert.equals(-1920 / 2 + 150 + 18, l.x);
        assert.equals(-1080 / 2 + 52 + 18, l.y);
    });

    return suite;
}
