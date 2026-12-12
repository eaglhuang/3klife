/**
 * SeasonShowCityCapture 測試（PROG-2-12263）：易主事件挑選、一次性派送、演出結束補發。
 */
import { assert, TestSuite } from '../TestRunner';
import { captureOf, createCaptureTracker } from '../../assets/scripts/core/world/SeasonShowCityCapture';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';
import { demoGraded } from '../../assets/scripts/core/world/SeasonShowDemoData';

export function createSeasonShowCityCaptureSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowCityCapture');
    const evs = new Map<string, GradedEvent>();
    demoGraded().forEach((g) => evs.set(g.event.id, g));

    suite.test('只有 city_captured 且有城 id 才算；攻守方取 actorIds 前兩位', () => {
        const c = captureOf(evs.get('d_s1')!)!;
        assert.equals('xuchang', c.cityId);
        assert.equals('cao_cao', c.attackerId);
        assert.equals('liu_bei', c.defenderId);
        assert.equals(null, captureOf(evs.get('d_s2')!));
        assert.equals(null, captureOf({ event: { id: 'x', kind: 'city_captured', actorIds: [] }, grade: 'S', ruleId: 'r' } as unknown as GradedEvent));
    });

    suite.test('take 每個事件只回一次；takeRest 補發沒播到的並清空', () => {
        const t = createCaptureTracker(evs);
        assert.equals(null, t.take('d_b1'));
        assert.equals('xuchang', t.take('d_s1')!.cityId);
        assert.equals(null, t.take('d_s1'));
        assert.equals(0, t.takeRest().length);
        const t2 = createCaptureTracker(evs);
        const rest = t2.takeRest();
        assert.equals(1, rest.length);
        assert.equals('d_s1', rest[0].eventId);
        assert.equals(null, t2.take('d_s1'));
    });

    return suite;
}
