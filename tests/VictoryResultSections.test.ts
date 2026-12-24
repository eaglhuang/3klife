/**
 * VictoryResultSections.test.ts — 勝利戰果：空區塊不顯示後的版位分配、跳數字中途字串
 */
import { assert, TestSuite } from './TestRunner';
import { planVictorySections, type VictorySectionsInput } from '../assets/scripts/ui/components/VictoryResultSections';
import { countUpText } from '../assets/scripts/ui/components/PremiumResultPopupSkin';

const base = (portrait: boolean, hasExp: boolean, hasPrestige: boolean): VictorySectionsInput => (portrait
    ? { portrait, hasExp, hasPrestige, spacing: 10, pose: { w: 1000, h: 180 }, center: { w: 1000, h: 700 }, exp: { w: 1000, h: 350 }, loot: { w: 1000, h: 336 }, prestige: { w: 1000, h: 260 } }
    : { portrait, hasExp, hasPrestige, spacing: 10, pose: { w: 300, h: 500 }, center: { w: 1000, h: 500 }, exp: { w: 1000, h: 240 }, loot: { w: 1000, h: 250 }, prestige: { w: 380, h: 500 } });

export function createVictoryResultSectionsSuite(): TestSuite {
    const suite = new TestSuite('VictoryResultSections');

    suite.test('沒有經驗與聲望：兩塊不顯示，橫式戰利品佔滿中欄並往右延伸', () => {
        const p = planVictorySections(base(false, false, false));
        assert.isTrue(!p.showExp && !p.showPrestige);
        assert.equals(p.centerW, 1390);
        assert.equals(p.lootH, 500);
    });

    suite.test('直式空區塊讓給主將立繪', () => {
        const p = planVictorySections(base(true, false, false));
        assert.equals(p.poseH, 800);
        assert.equals(p.centerH, 350);
        assert.equals(p.heroSlotRatio, 0.56);
    });

    suite.test('直式三塊都有內容：立繪仍放大，總高度不變', () => {
        const input = base(true, true, true);
        const p = planVictorySections(input);
        assert.isTrue(p.poseH > input.pose.h);
        assert.equals(p.poseH + p.centerH, input.pose.h + input.center.h);
        assert.isTrue(p.lootH >= input.loot.h / 2);
    });

    suite.test('跳數字只動第一段數字，千分位保留', () => {
        assert.equals(countUpText('經驗 +1,200', 0.5), '經驗 +600');
        assert.equals(countUpText('×40', 0), '×0');
        assert.equals(countUpText('名聲 +2000', 1), '名聲 +2000');
        assert.equals(countUpText('+1,200', 1), '+1,200');
    });

    return suite;
}
