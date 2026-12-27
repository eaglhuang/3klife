/**
 * 效果沒做的虎符卡：兵種資訊面板與虎符詳情要標「效果待補」；有效卡不標。
 */
import { assert, TestSuite } from './TestRunner';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { isTallyCardEffectMissing, isTallyCardPendingEffect } from '../assets/scripts/ui/shared/TallyPendingEffect';
// 用 require：畫面元件不拉進嚴格型別檢查（同 UnitInfoDeployAutoClose）
const { buildUnitInfoBody } = require('../assets/scripts/ui/components/UnitInfoComposite');
import { spiritTallyDetailOfTally } from '../assets/scripts/ui/core/SpiritTallyDetailView';
import { tallyDetailSections } from '../assets/scripts/ui/core/TallyDetailPortraitModel';

const MARK = '效果待補';
const NO_PROFILE = ['tiger-charge', 'shield-wall-slam', 'fortress-line', 'volley-barrage'];
const HEADINGS = { traits: 't', abilities: 'a', summary: 's' } as never;

export function createTallyEffectMissingLabelSuite(): TestSuite {
    const suite = new TestSuite('TallyEffectMissingLabel（效果待補標示）');
    const cards = [...buildTallyCardCatalog().values()];
    const shells = cards.filter((c) => isTallyCardPendingEffect(c));
    const noProfile = cards.filter((c) => NO_PROFILE.includes(c.battleSkillId ?? ''));
    const working = cards.filter((c) => !isTallyCardEffectMissing(c));

    suite.test('殼卡與四張沒有 profile 的手寫卡：資訊面板、詳情、直版詳情都標', () => {
        assert.isTrue(shells.length > 0, '有殼卡');
        assert.equals(4, noProfile.length);
        for (const card of [...shells, ...noProfile]) {
            assert.isTrue(buildUnitInfoBody(card).includes(MARK), `${card.unitName} 資訊面板`);
            assert.isTrue(spiritTallyDetailOfTally(card).texts.SummaryText!.split('\n')[0] === MARK, `${card.unitName} 詳情`);
            assert.isTrue(tallyDetailSections(card, HEADINGS).some((s) => s.lines.includes(MARK)), `${card.unitName} 直版`);
        }
    });
    suite.test('有效卡與被動卡不標', () => {
        assert.isTrue(working.some((c) => (c.battleSkillId ?? '').startsWith('tiger-passive-')), '被動卡在有效卡內');
        for (const card of working) {
            assert.isFalse(buildUnitInfoBody(card).includes(MARK), `${card.unitName} 資訊面板`);
            assert.isFalse((spiritTallyDetailOfTally(card).texts.SummaryText ?? '').includes(MARK), `${card.unitName} 詳情`);
        }
    });
    suite.test('只改標示：四張手寫卡仍可出陣（不算殼卡）', () => {
        for (const card of noProfile) assert.isFalse(isTallyCardPendingEffect(card), card.unitName);
    });
    return suite;
}
