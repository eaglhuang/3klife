/** 爆發小字「教官 +N」用引擎同狀態實算差；阿米沒登場前不出阿米提示 */
import { assert, TestSuite } from './TestRunner';
import { hasAmiArrived, setAmiArrivalQuery } from '../assets/scripts/core/systems/nurture/AcademyAmiRecap';
import {
    academyMentorGainOf, createAcademySnapshot, resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorGainAmi1228', 1);

    suite.test('阿米接點：沒接、丟錯、回 false 都當沒登場', () => {
        try {
            assert.isFalse(hasAmiArrived());
            setAmiArrivalQuery(() => { throw new Error('x'); });
            assert.isFalse(hasAmiArrived());
            setAmiArrivalQuery(() => false);
            assert.isFalse(hasAmiArrived());
            setAmiArrivalQuery(() => true);
            assert.isTrue(hasAmiArrived());
        } finally { setAmiArrivalQuery(null); }
    });

    suite.test('沒登場：入學提示與三回合小結都不出；登場後才出', async () => {
        for (const arrived of [false, true]) {
            setAmiArrivalQuery(arrived ? () => true : null);
            try {
                const h = await academyFlowBugRig();
                assert.isTrue(await h.ctrl.enroll());
                for (let turn = 0; turn < 4; turn++) {
                    await clearAcademyBlocks(h);
                    await h.ctrl.act({ actionType: 'REST' });
                }
                const ami = h.toasts.filter((t: string) => t.includes('阿米') || t.includes('ami_'));
                assert.equals(arrived, ami.length > 0, `登場=${arrived}：${ami.join('｜')}`);
            } finally { setAmiArrivalQuery(null); }
        }
    });

    suite.test('教官增益：沒有教官在場是 0、有在場不超過實際增益、對不上的結果回 null', () => {
        let withMentor = 0;
        for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
            for (const stat of ACADEMY_STAT_KEYS) {
                const base = createAcademySnapshot({
                    worldSeed: seed, clanUuid: 'clan-001', childId: 'child-zhao', academyId: AcademyId.YINGCHUAN,
                    admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 }, controlMode: AcademyControlMode.MANUAL,
                }, YINGCHUAN_GIMMICK);
                const state = assignYingchuanMentors(base, YINGCHUAN_MENTOR_CATALOG.slice(0, 5).map((m) => ({ ...m, initialBond: 0 })));
                const next = resolveAcademyAction(state, { actionType: 'TRAIN', targetStat: stat }, YINGCHUAN_GIMMICK);
                const fx = next.lastTrainFx!;
                if (fx.failed) continue;
                const got = academyMentorGainOf(fx)!;
                assert.isTrue(got >= 0 && got <= fx.gain, `${seed} ${stat} ${got}/${fx.gain}`);
                if (fx.bonusPct === 0) assert.equals(0, got);
                else if (got > 0) withMentor++;
                assert.equals(null, academyMentorGainOf({ ...fx, gain: fx.gain + 1 }));
            }
        }
        assert.isTrue(withMentor > 0, '至少一次算得出教官增益');
    });

    return suite;
}
