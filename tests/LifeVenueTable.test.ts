/**
 * LifeVenueTable — 店內桌子配色測試（木色桌面＋深色桌沿＋細金線；桌身比示意圖亮一階、偏暖木色）
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { TABLE_HEX } from '../assets/scripts/ui/life/cocos/LifeVenueFigureLayer';
import { lifeWoodColor } from '../assets/scripts/ui/life/cocos/LifeLayerUi';
import tokens from '../assets/resources/ui-spec/ui-design-tokens.json';

const rgb = (hex: string): number[] => {
    const h = hex.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const sum = (hex: string): number => rgb(hex).reduce((a, b) => a + b, 0);
/** 示意圖裡的舊深棕桌身（取樣值）：新桌身要比它亮一階 */
const MOCK_BODY = '#3a2418';

export function createLifeVenueTableSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueTable (店內木桌配色)');

    suite.test('金線用 UiTokens 金色；桌面用生活套的木邊色', () => {
        assert.equals(TABLE_HEX.gold.toLowerCase(), String(tokens.colors.accentGold).toLowerCase());
        const top = lifeWoodColor();
        assert.equals(rgb(TABLE_HEX.top).join(','), [top.r, top.g, top.b].join(','));
    });

    suite.test('桌身比示意圖深棕亮一階，且偏暖木色、不偏黑', () => {
        const [r, g, b] = rgb(TABLE_HEX.body);
        assert.isTrue(sum(TABLE_HEX.body) > sum(MOCK_BODY) + 60);
        assert.isTrue(r > g && g > b);
        assert.isTrue(r - b >= 60);
    });

    suite.test('明度次序：桌面最亮、桌身居中、桌沿最暗', () => {
        assert.isTrue(sum(TABLE_HEX.top) > sum(TABLE_HEX.body));
        assert.isTrue(sum(TABLE_HEX.body) > sum(TABLE_HEX.edge));
    });

    return suite;
}
