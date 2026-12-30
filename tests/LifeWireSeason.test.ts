/**
 * 生活經濟接線測試（PROG-2-10866）
 *
 * 驗證：
 *   - 練習成功 → GameSession 回傳入庫意圖（itemId 與數量依產出表）；失敗則不入庫（productGrant 為 null）
 *   - 入庫經共用 API（item.grant）送出；意圖為 null 時不呼叫 API
 *   - 清貧共苦係數：預設 1；上次發薪府庫不足（hardTimes）時 -10%，發足即解除
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { grantPracticeProductViaApi, planPracticeProductGrant, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { resolvePoorShare, parsePoorShareParams } from '../assets/scripts/core/economy/PoorShareEffect';
import poorShareData from '../assets/resources/data/poor-share.provisional.json';

class FakeApi {
    calls: Array<{ name: string; args: unknown }> = [];
    async cmd(name: string, args: unknown): Promise<{ ok: boolean }> {
        this.calls.push({ name, args });
        return { ok: true };
    }
}

export function createLifeWireSeasonSuite(): TestSuite {
    const suite = new TestSuite('LifeWireSeason (生活經濟季末接線 PROG-2-10866)');

    suite.test('練習成功：回傳入庫意圖，數量依產出表（success＝1），庫存本身不在 GameSession 寫入', () => {
        const session = new GameSession();
        assert.equals(true, planPracticeProductGrant('smithing', 'success').ok);
        const before = session.inventory[productItemIdOf('good_smithing')] ?? 0;
        const out = session.applyLifeSkillPractice('g_wire_1', 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 0, exp: 5 });
        assert.equals(true, out.ok);
        assert.equals(productItemIdOf('good_smithing'), out.productGrant?.itemId ?? '');
        assert.equals(1, out.productGrant?.count ?? 0);
        assert.equals(before, session.inventory[productItemIdOf('good_smithing')] ?? 0);
    });

    suite.test('練習失敗：產出為 0，productGrant 為 null', () => {
        const session = new GameSession();
        const out = session.applyLifeSkillPractice('g_wire_2', 'smithing', { game: 'smithing', outcome: 'fail', bonusRatio: 0, exp: 0 });
        assert.equals(null, out.productGrant);
    });

    suite.test('入庫經共用 API：item.grant，來源 REWARD，數量為產出數', async () => {
        const api = new FakeApi();
        const ok = await grantPracticeProductViaApi(api, { itemId: 'ITEM_GOOD_SMITHING', count: 2 }, 'smithing');
        assert.equals(true, ok);
        assert.equals(1, api.calls.length);
        assert.equals('item.grant', api.calls[0].name);
        const args = api.calls[0].args as { itemId: string; qty: number; source: string };
        assert.equals('ITEM_GOOD_SMITHING', args.itemId);
        assert.equals(2, args.qty);
        assert.equals('REWARD', args.source);
    });

    suite.test('意圖為 null 時不呼叫 API', async () => {
        const api = new FakeApi();
        await grantPracticeProductViaApi(api, null, 'smithing');
        assert.equals(0, api.calls.length);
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
