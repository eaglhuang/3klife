/**
 * SavesHeld.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';
import { withSavesHeld } from '../assets/scripts/core/systems/SavesHeld';
export function createSavesHeldSuite(): TestSuite {
    const suite = new TestSuite('SavesHeld');

    suite.test('壓住期間中途有人存檔：只寫完整的那一筆', async () => {
        const t = await rig();
        await withSavesHeld(t.session, async () => { await t.effect(); t.wallet.spendGold(50); await tick(); });
        await tick();
        allOrNothing(t.written, t.before, t.point());
    });

    suite.test('換季正壓著時，單一動作不提早放行', async () => {
        const t = await rig();
        const season = t.session.holdSeasonSaves();
        await withSavesHeld(t.session, () => t.effect());
        assert.equals(0, t.written.length);
        await season();
        assert.equals(1, t.written.length);
    });


    suite.test('外層換季壓著時做俘虜送禮：放行前一筆都不寫', async () => {
        const t = await rig();
        const season = t.session.holdSeasonSaves();
        await withSavesHeld(t.session, async () => { await t.effect(); t.wallet.spendGold(30); });
        await tick();
        assert.equals(0, t.written.length);
        await season();
        assert.equals(1, t.written.length);
    });

    suite.test('裡面丟例外：外層仍壓著', async () => {
        const t = await rig();
        const season = t.session.holdSeasonSaves();
        let thrown = false;
        await withSavesHeld(t.session, async () => { throw new Error('x'); }).catch(() => { thrown = true; });
        assert.isTrue(thrown);
        await t.session.save();
        assert.equals(0, t.written.length);
        await season();
        assert.equals(1, t.written.length);
    });

    suite.test('沒有外層：丟例外也照樣放行，之後存得進去', async () => {
        const t = await rig();
        await withSavesHeld(t.session, async () => { throw new Error('x'); }).catch(() => undefined);
        await t.session.save();
        assert.equals(1, t.written.length);
    });

    return suite;
}
