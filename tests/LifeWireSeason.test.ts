/**
 * 生活經濟接線測試（PROG-2-10866）
 *
 * 驗證 GameSession 接線：
 *   - 練習成功 → 成品入庫（itemId 與數量依產出表）；失敗不入庫
 *   - 清貧共苦係數：預設 1；上次發薪府庫不足（hardTimes）時練習 exp 打折
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { planPracticeProductGrant, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { resolvePoorShare, parsePoorShareParams } from '../assets/scripts/core/economy/PoorShareEffect';
import poorShareData from '../assets/resources/data/poor-share.provisional.json';

export function createLifeWireSeasonSuite(): TestSuite {
    const suite = new TestSuite('LifeWireSeason (生活經濟季末接線 PROG-2-10866)');

    suite.test('練習成功：成品入庫，數量依產出表（success＝1）', () => {
        const session = new GameSession();
        const plan = planPracticeProductGrant('smithing', 'success');
        assert.equals(true, plan.ok);
        const itemId = productItemIdOf('good_smithing');
        const before = session.inventory[itemId] ?? 0;
        session.applyLifeSkillPractice('g_wire_1', 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 0, exp: 5 });
        assert.equals(before + 1, session.inventory[itemId] ?? 0);
    });

    suite.test('練習失敗：產出為 0，不入庫', () => {
        const session = new GameSession();
        const itemId = productItemIdOf('good_smithing');
        const before = session.inventory[itemId] ?? 0;
        session.applyLifeSkillPractice('g_wire_2', 'smithing', { game: 'smithing', outcome: 'fail', bonusRatio: 0, exp: 0 });
        assert.equals(before, session.inventory[itemId] ?? 0);
    });

    suite.test('清貧係數：未發薪前為 1（不打折）', () => {
        const session = new GameSession();
        assert.equals(1, session.poorShareEffect.coefficient);
        assert.equals(false, session.poorShareEffect.active);
    });

    suite.test('清貧係數：發薪旗標 hardTimes 時效率 -10%；解除後回 1', () => {
        const params = parsePoorShareParams(poorShareData);
        assert.equals(true, params !== null);
        if (!params) return;
        const poor = resolvePoorShare({ hardTimes: true }, params);
        assert.equals(true, poor.active);
        assert.equals(0.9, poor.coefficient);
        const clear = resolvePoorShare({ hardTimes: false }, params);
        assert.equals(1, clear.coefficient);
    });

    return suite;
}
