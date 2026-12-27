/** 學府精力上限（祠堂 Lv.3 起 110）：清議休息與夏訓事件的「精力 +N」不可反而倒扣（雲端抓蟲 O6） */
import { assert, TestSuite } from './TestRunner';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';
import { applyAcademySummerEvent } from '../assets/scripts/ui/core/AcademyFlowWiring';

export function createAcademyEnergyCapSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnergyCap（精力上限 110 時不可倒扣）');
    suite.test('清議事件選「精力 +20」：108 → 110', async () => {
        const h = await academyFlowBugRig();
        assert.isTrue(await h.ctrl.enroll());
        await clearAcademyBlocks(h);
        const snap = () => h.port.record!.committed;
        snap().energyMax = 110;
        snap().energy = 108;
        (snap().gimmickStatePayload as { eventPending: string }).eventPending = 'EVT_CRITIC_DISPUTE';
        await h.ctrl.openFromMenu();
        await h.ctrl.pickEventOption('B');
        assert.equals(110, snap().energy);
    });
    suite.test('夏訓事件加精力：上限 110 時 108 +5 → 110；沒有上限欄位時仍是 100', async () => {
        const h = await academyFlowBugRig();
        assert.isTrue(await h.ctrl.enroll());
        const base = h.port.record!.committed;
        const pick = { statDelta: {}, energyDelta: 5, moodDelta: 0 } as unknown as Parameters<typeof applyAcademySummerEvent>[1];
        assert.equals(110, applyAcademySummerEvent({ ...base, energy: 108, energyMax: 110 }, pick).energy);
        assert.equals(100, applyAcademySummerEvent({ ...base, energy: 98, energyMax: undefined }, pick).energy);
    });
    return suite;
}
