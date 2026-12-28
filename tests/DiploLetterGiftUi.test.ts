/** DiploLetterGiftUi.test.ts — 送禮確認窗的「附上拜帖錦囊」（?diploLetter=1）：模型、視窗內容、大廳接線 */
import { assert, TestSuite } from './TestRunner';
import { openGame, tick, withFreshSingletons } from './CostCrashRig';
import { ITEM_DIPLOMACY_LETTER } from '../assets/scripts/core/systems/ItemDef';
import { createRivalWorld, GIFT_GOLD_COST, type NationState } from '../assets/scripts/core/systems/RivalNations';
import { setDiploLetterOverride } from '../assets/scripts/core/systems/RivalProposals';
import { letterPopup } from '../assets/scripts/ui/coreux/DiplomacyLayout';
import { giveGiftWithLetter, letterOffer, type DiplomacyDeps } from '../assets/scripts/ui/coreux/DiplomacyModel';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { diplomacyHostOf } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';

const t = rivalText();

function deps(over: Partial<NationState> = {}, gold = 3000, count = 2): DiplomacyDeps {
    const nations = createRivalWorld().nations.map((n) => (n.id === 'wu' ? { ...n, ...over } : n));
    return {
        world: () => ({ nations }), gold: () => gold, season: () => 4,
        letter: { count: () => count, send: async () => { throw new Error('不該送'); } },
    } as unknown as DiplomacyDeps;
}

export function createDiploLetterGiftUiSuite(): TestSuite {
    const suite = new TestSuite('DiploLetterGiftUi');

    suite.test('沒開關、沒錦囊、本來就不能送：不問', () => {
        assert.equals(null, letterOffer({ ...deps(), letter: undefined }, 'wu'));
        assert.equals(null, letterOffer(deps({}, 3000, 0), 'wu'));
        assert.equals(null, letterOffer(deps({ atWar: true }), 'wu'));
    });

    suite.test('視窗寫剩幾份、花多少、加多少', () => {
        const view = letterPopup('孫權', letterOffer(deps({ relation: 20 }), 'wu')!, t);
        assert.equals('送禮花黃金 1,000。拜帖錦囊剩 2 份，附上用 1 份。\n只送禮：交情 +15。附拜帖：交情 +25。', view.body);
        assert.equals(undefined, view.view.buttons![1].state);
        assert.equals(10, letterOffer(deps({ relation: 90 }), 'wu')!.gainWithLetter);
    });

    suite.test('黃金不足或本季次數用完：按鈕寫原因，送不出去', async () => {
        for (const [d, text] of [[deps({}, 200), '黃金不足，還差 800'], [deps({ giftLetterSeason: 4, giftLetterCount: 2 }), '本季已附過 2 次']] as const) {
            const button = letterPopup('孫權', letterOffer(d, 'wu')!, t).view.buttons![1];
            assert.equals(text, (button.text as { literal: string }).literal);
            assert.equals('disabled', button.state?.kind);
            assert.equals(null, await giveGiftWithLetter(d, 'wu'));
        }
    });

    suite.test('大廳接線：開關關沒有錦囊入口；開著連按兩下只扣一次，重開後三樣一致', () => withFreshSingletons(async () => {
        const game = await openGame(null);
        const ctx = { session: () => game.session, gold: game.gold.gold, spendGold: game.gold.spendGold, lookup: (k: string) => k } as never;
        try {
            setDiploLetterOverride(false);
            assert.equals(undefined, diplomacyHostOf(ctx, () => undefined).letter);
            setDiploLetterOverride(true);
            const host = diplomacyHostOf(ctx, () => undefined);
            await game.session.addItem(ITEM_DIPLOMACY_LETTER, 2);
            game.gold.grantGold(5000);
            const gold = game.gold.gold();
            const id = game.session.rivals.nations[0].id;
            const before = game.session.rivals.nations[0].relation;
            const [first, second] = await Promise.all([giveGiftWithLetter(host, id), giveGiftWithLetter(host, id)]);
            assert.equals(before + 25, first);
            assert.equals(null, second);
            await tick(); await tick();
            const again = await openGame(await game.adapter.image());
            assert.equals(1, again.session.itemCount(ITEM_DIPLOMACY_LETTER));
            assert.equals(gold - GIFT_GOLD_COST, again.gold.gold());
            assert.equals(before + 25, again.session.rivals.nations[0].relation);
        } finally {
            setDiploLetterOverride(null);
        }
    }));

    return suite;
}
