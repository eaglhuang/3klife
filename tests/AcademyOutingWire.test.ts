/**
 * AcademyOutingWire.test.ts — 學府出遊（OUTING）／療養（RECUPERATE）接進 AcademyTrainingEngine：
 * 不落入休息分支、疲勞歸類、精力心情夾限、每季上限、存檔往返、潁川舊欄位相容。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_OUTING_RECUPERATE_RULES } from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';
import { readAcademyFatigue } from '../assets/scripts/core/systems/nurture/AcademyFatigue';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    AcademyActionError,
    academyNegativeStatuses,
    cloneAcademySnapshot,
    createAcademySnapshot,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
}

export function createAcademyOutingWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingWire (學府出遊／療養接引擎)');

    suite.test('出遊：不走休息分支、不清連續訓練、記季序、心情加成並夾限', () => {
        let s = fresh();
        s = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'int' });
        const train = readAcademyFatigue(s.academyFatigue).consecutiveTraining;
        s.energy = 50;
        s.mood = 95;
        const turn = s.currentTurn;
        const after = resolveAcademyAction(s, { actionType: 'OUTING' });
        const rules = ACADEMY_OUTING_RECUPERATE_RULES.outing;
        assert.equals(turn + 1, after.currentTurn, '回合推進');
        assert.equals(ACADEMY_GROWTH_RULES.mood.max, after.mood, '心情夾在上限');
        const gain = after.energy - 50;
        assert.isTrue(gain >= rules.energyGain.min && gain <= rules.energyGain.max, `精力回復 ${gain} 在範圍內`);
        assert.isTrue(gain < ACADEMY_GROWTH_RULES.energy.restGain.min, '不套用休息的精力回復');
        assert.equals(train, readAcademyFatigue(after.academyFatigue).consecutiveTraining, '出遊不算休息');
        assert.equals(JSON.stringify([0]), JSON.stringify(after.outingUsedSeasons?.map((n) => n - 1)), '記第 1 季');
        assert.equals(turn, after.lastOutingEvent?.turn, '紀事 key 記回合');
    });

    suite.test('出遊同季第二次丟 AcademyActionError，下一季可再出遊', () => {
        let s = resolveAcademyAction(fresh(), { actionType: 'OUTING' });
        assert.throws(() => resolveAcademyAction(s, { actionType: 'OUTING' }));
        try { resolveAcademyAction(s, { actionType: 'OUTING' }); } catch (e) { assert.isTrue(e instanceof AcademyActionError, '錯誤型別'); }
        s = cloneAcademySnapshot(s);
        s.currentTurn = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason + 1;
        s = resolveAcademyAction(s, { actionType: 'OUTING' });
        assert.equals(2, (s.outingUsedSeasons ?? []).length, '兩季都記錄');
    });

    suite.test('療養：無負面狀態丟錯；有則清空（含潁川舊欄位）、算休息、精力夾限', () => {
        assert.throws(() => resolveAcademyAction(fresh(), { actionType: 'RECUPERATE' }));
        let s = resolveAcademyAction(fresh(), { actionType: 'TRAIN', targetStat: 'int' });
        (s.gimmickStatePayload as { negativeTraits?: string[] }).negativeTraits = ['心浮氣躁'];
        assert.equals('心浮氣躁', academyNegativeStatuses(s).join(','), '讀到舊欄位');
        s.energy = 99;
        s = resolveAcademyAction(s, { actionType: 'RECUPERATE' });
        assert.equals(100, s.energy, '精力夾在上限');
        assert.equals(0, academyNegativeStatuses(s).length, '清空');
        assert.equals(0, readAcademyFatigue(s.academyFatigue).consecutiveTraining, '療養算休息');
        assert.throws(() => resolveAcademyAction(s, { actionType: 'RECUPERATE' }));
    });

    suite.test('出遊帶地點：選哪個去處就抽哪個去處的事件（tutor 對庭園）', () => {
        const cases: Array<[string, string]> = [
            ['market', 'ui.academy.outing.place.market'],
            ['teahouse', 'ui.academy.outing.place.teahouse'],
            ['hill', 'ui.academy.outing.place.hill'],
            ['tutor', 'ui.academy.outing.place.garden'],
        ];
        for (const [dest, placeKey] of cases) {
            const after = resolveAcademyAction(fresh(), { actionType: 'OUTING', selectedOptionId: dest });
            assert.equals(placeKey, after.lastOutingEvent?.placeKey, `選 ${dest} 得 ${placeKey}`);
        }
    });

    suite.test('出遊帶地點：未帶或不認得的地點，結果與舊版位元相同', () => {
        const plain = resolveAcademyAction(fresh(), { actionType: 'OUTING' });
        const bogus = resolveAcademyAction(fresh(), { actionType: 'OUTING', selectedOptionId: 'nowhere' });
        assert.equals(JSON.stringify(plain), JSON.stringify(bogus), '不認得的地點同舊版');
    });

    suite.test('出遊帶地點：相遇判定也用所選地點', () => {
        const s = fresh();
        s.outingEncounterCandidates = ['g1', 'g2', 'g3'];
        const a = resolveAcademyAction(s, { actionType: 'OUTING', selectedOptionId: 'market' });
        const b = resolveAcademyAction(s, { actionType: 'OUTING', selectedOptionId: 'market' });
        assert.equals(JSON.stringify(a.lastOutingEncounter), JSON.stringify(b.lastOutingEncounter), '同種子同結果');
    });

    suite.test('存檔往返與舊快照缺欄', () => {
        const s = resolveAcademyAction(fresh(), { actionType: 'OUTING' });
        const back = JSON.parse(JSON.stringify(s)) as AcademyStateSnapshot;
        assert.throws(() => resolveAcademyAction(back, { actionType: 'OUTING' }));
        const old = fresh();
        assert.equals(undefined, old.outingUsedSeasons, '舊快照缺欄');
        assert.equals(0, academyNegativeStatuses(old).length, '缺欄視為空');
        (old as unknown as { outingUsedSeasons: unknown }).outingUsedSeasons = 'bad';
        assert.equals(1, (resolveAcademyAction(old, { actionType: 'OUTING' }).outingUsedSeasons ?? []).length, '壞值視為空');
    });

    return suite;
}
