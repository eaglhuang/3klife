/** 心情普通時，休息鈕要寫明只回體力 */
import { assert, TestSuite } from './TestRunner';
import { academySessionInputOf, academySessionPageView } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { restEnergyOnly } from '../assets/scripts/ui/core/AcademyFlowView';
import { ACADEMY_MOOD_STAGE_RULES, recoverOnRestP1 } from '../assets/scripts/core/systems/nurture/AcademyMood';

export function createAcademyRestEnergyOnlySuite(): TestSuite {
    const suite = new TestSuite('AcademyRestEnergyOnly（休息鈕說明）');
    suite.test('只有普通段顯示；顯示時休息確實不改心情', () => {
        const anchors = ACADEMY_MOOD_STAGE_RULES.stageAnchorMood;
        anchors.forEach((mood, stage) => {
            assert.equals(stage === ACADEMY_MOOD_STAGE_RULES.normalStage, restEnergyOnly(mood), `stage ${stage}`);
        });
        const normal = anchors[ACADEMY_MOOD_STAGE_RULES.normalStage];
        for (let roll = 0; roll < 100; roll++) assert.equals(normal, recoverOnRestP1(normal, roll));
    });
    suite.test('直屏修業頁的休息鈕帶第二行', () => {
        const base = { seasonNo: 1, currentWeek: 1, mentorName: null, lineText: '', canTrain: true, canRest: true };
        const label = (r: object) => academySessionPageView(academySessionInputOf({ ...base, ...r }), () => undefined).rest.label;
        assert.equals('休息\n心情普通時，休息只回精力', label({ restEnergyOnly: true }));
        assert.equals('休息', label({}));
    });
    return suite;
}
