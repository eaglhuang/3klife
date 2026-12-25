import { assert, TestSuite } from '../../../../tests/TestRunner';
import { harness, clearBlocks } from './harness';
export function createCriticRestEnergySuite(): TestSuite {
    const suite = new TestSuite('CriticRestEnergy (清議事件選「精力 +20」不可倒扣)');
    for (const [tier, energy] of [[1, 75], [3, 108]] as const) suite.test(`祠堂階 ${tier}、精力 ${energy}`, async () => {
        const h = await harness({ tier });
        assert.isTrue(await h.ctrl.enroll());
        const snap = () => h.port.record!.committed;
        const max = snap().energyMax ?? 100;
        await clearBlocks(h);
        // 事件本身 22 回合由機率掛上；這裡直接掛上並經正式入口重新載入
        snap().energy = energy;
        (snap().gimmickStatePayload as { eventPending: string }).eventPending = 'EVT_CRITIC_DISPUTE';
        await h.ctrl.openFromMenu();
        await h.ctrl.pickEventOption('B');
        assert.isTrue(!(snap().gimmickStatePayload as { eventPending: unknown }).eventPending, '事件已處理');
        assert.equals(Math.min(max, energy + 20), snap().energy, `上限 ${max}，選「精力 +20」後精力 ${energy} → ${snap().energy}`);
    });
    return suite;
}
