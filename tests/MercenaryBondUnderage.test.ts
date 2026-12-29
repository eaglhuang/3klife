// 點數結義的未成年擋：未成年不可用點數結義（扣點前就擋）；成年照常；年齡不明不放行（v67 補）
import { TestSuite, assert } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { slowSaveRig } from './helpers/slowSaveRig';

const POINTS = 100000;

function setup(age: number | null | undefined) {
    const rig = slowSaveRig();
    rig.session.startNewGame(7);
    const template = { id: 'gen-kid', name: '少年', gender: '男', rarityTier: 'epic', str: 70, int: 60, hp: 100, age } as unknown as GeneralConfig;
    rig.session.setGeneralTemplates([template]);
    const s = rig.session as any;
    s._mercenaries = { ...s._mercenaries, mercenaries: [{ uid: 'merc-1', daysLeft: 0, bond: 6, affection: 60, status: 'Trial', generalId: template.id }] };
    // 點數足夠：若沒有年齡擋，點數路線會直接成功
    s._bondPoints = POINTS;
    return { rig, s, template };
}

export function createMercenaryBondUnderageSuite(): TestSuite {
    const suite = new TestSuite('MercenaryBondUnderage (點數結義未成年擋)');

    suite.test('年齡 14：點數結義回 underage，點數與武將狀態完全不變（扣點前就擋）', async () => {
        const { rig, s, template } = setup(14);
        const mercBefore = JSON.stringify(rig.session.mercenaries);
        const cooldownsBefore = JSON.stringify(s._mercenaries.cooldowns);
        const result = await rig.session.bondMercenaryToRoster('merc-1', template);
        assert.isFalse(result.ok);
        assert.equals('underage', result.reason!);
        assert.equals(0, result.pointsSpent);
        assert.equals(POINTS, rig.session.bondPoints);
        assert.equals(mercBefore, JSON.stringify(rig.session.mercenaries));
        assert.equals(cooldownsBefore, JSON.stringify(s._mercenaries.cooldowns));
        assert.equals(0, rig.session.roster.length);
    });

    suite.test('年齡 18：仍可點數結義（對照，成年不受影響）', async () => {
        const { rig, template } = setup(18);
        const result = await rig.session.bondMercenaryToRoster('merc-1', template);
        assert.isTrue(result.ok);
        assert.isTrue(rig.session.bondPoints < POINTS, '成功結義要扣點數');
    });

    suite.test('年齡不明（undefined／null）：點數結義不放行，回 underage、點數不變', async () => {
        for (const age of [undefined, null]) {
            const { rig, template } = setup(age);
            const result = await rig.session.bondMercenaryToRoster('merc-1', template);
            assert.isFalse(result.ok);
            assert.equals('underage', result.reason!);
            assert.equals(POINTS, rig.session.bondPoints);
        }
    });

    return suite;
}
