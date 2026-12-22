/** 獎勵區隱藏（使用者裁決 2026-12-22 的備案）：打贏頁只留勝負、星數與戰況 */
import { TestSuite, assert } from './TestRunner';
import { battleResultView } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { battleResultInputOf } from '../assets/scripts/ui/coreux/BattleResultWire';
import { hideVictoryRewards, type VictoryResultPresentation } from '../assets/scripts/ui/components/VictoryResultPresenter';

const t = battleResultText();
const VIEW: VictoryResultPresentation = {
    title: '勝利', starsFilled: [true, false, false], starsA11y: '', heroGeneralId: 'lead', heroName: '主將',
    exp: [{ generalId: 'lead', name: '主將', levelText: 'Lv1', gainText: '+40 經驗', barRatio: 0.4, mvpText: null, levelUpText: null, nearText: null }],
    expMoreText: null, loot: [{ itemId: 'food', name: '糧草', iconText: '糧', qtyText: '×120', rarity: 'N', glow: 'none' }],
    lootAllText: null, lootEmptyText: null,
    prestige: { fameText: '名聲 +15', rankUpText: null, cityText: null, factionText: null, worldText: '天下影響 +1' },
};
const textsOf = (view: VictoryResultPresentation, w: number, h: number): string[] => {
    const input = battleResultInputOf({ show: { result: 'player-win' }, verdict: '敵將倒下。', nextStep: null, victory: view, highlights: null, replayAllowed: true });
    return battleResultScreen(w, h, battleResultView(input, 'main', t), t).items.flatMap((d) => (d.k === 'text' ? [d.text] : d.k === 'button' ? [d.label ?? ''] : []));
};

export function createVictoryRewardsHiddenSuite(): TestSuite {
    const suite = new TestSuite('VictoryRewardsHidden 打贏頁先不顯示獎勵');
    for (const [name, w, h] of [['直屏', 390, 844], ['橫屏', 1920, 1080]] as const) {
        suite.test(`${name}：獎勵與經驗整塊不見，標題、星星、按鈕還在`, () => {
            const before = textsOf(VIEW, w, h).join('|');
            assert.contains(before, '糧草'); assert.contains(before, '+40 經驗');
            const after = textsOf(hideVictoryRewards(VIEW), w, h);
            const heads = [t('ui.bresult.rewards.head'), t('ui.bresult.exp.head'), t('ui.bresult.rewards.none')];
            assert.isTrue(!after.some((x) => heads.includes(x) || x.includes('糧草') || x.includes('經驗')), after.join('|'));
            assert.contains(after.join('|'), t('ui.bresult.title.win.exclaim'));
            assert.equals(3, after.filter((x) => x === '★').length);
            assert.isTrue(after.length < before.split('|').length);
        });
    }
    suite.test('聲望與天下影響一併拿掉，主將與星數保留', () => {
        const v = hideVictoryRewards(VIEW);
        assert.isTrue(Object.values(v.prestige).every((x) => x === null));
        assert.equals('lead', v.heroGeneralId); assert.isTrue(v.starsFilled[0]);
    });
    return suite;
}
