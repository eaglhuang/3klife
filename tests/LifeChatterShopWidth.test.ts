// 直屏大街路人泡泡（life-chatter）寬度不大於鐵匠鋪店面寬；字級不低於可讀下限，下限下放不下就取能放下的最小寬
import { assert, TestSuite } from './TestRunner';
import { chatterBubbleMaxW, shopScreenWidth } from '../assets/scripts/ui/life/LifeBubblePlace';
import { longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { portraitStreetWidth } from '../assets/scripts/ui/life/LifeStreetPortrait';

const SMITHY_MAP_W = 144; // assets/resources/data/life-market-map.json 的 smithy.w

export function createLifeChatterShopWidthSuite(): TestSuite {
    const suite = new TestSuite('LifeChatterShopWidth（直屏路人泡泡不寬過店面）');

    suite.test('390×844 直屏：鐵匠鋪店面寬＝地圖寬×長街倍率×世界縮放（約 158）', () => {
        const worldW = longStreetWorldWidth(portraitStreetWidth(390, 844), 844);
        const w = shopScreenWidth(SMITHY_MAP_W, worldW, 844, 1);
        const k = Math.max(worldW / 2048, 844 / 768);
        assert.isTrue(Math.abs(w - SMITHY_MAP_W * k) < 0.01);
        assert.isTrue(w > 150 && w < 170);
    });

    suite.test('路人泡泡寬上限＝店面寬（字級不動，寬窄時換行變高）', () => {
        assert.isTrue(chatterBubbleMaxW(158, 20, 12) === 158);
    });

    suite.test('字級下限：店面再窄也至少放得下一個字＋左右內距，取能放下的最小寬', () => {
        assert.isTrue(chatterBubbleMaxW(10, 20, 12) === 20 + 24);
    });

    return suite;
}
