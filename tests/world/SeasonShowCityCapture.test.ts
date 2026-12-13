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

    suite.test('defection 叛變也算易主：取 actorIds 前兩位，tracker 只派送一次（PROG-2-12277）', () => {
        const d = { event: { id: 'gen:1:defection:0', kind: 'defection', cityId: 'wan', actorIds: ['liubiao', 'yuan'] }, grade: 'B', ruleId: 'season-event-gen' } as unknown as GradedEvent;
        const c = captureOf(d)!;
        assert.equals('wan', c.cityId);
        assert.equals('liubiao', c.attackerId);
        assert.equals('yuan', c.defenderId);
        assert.equals(null, captureOf({ event: { id: 'y', kind: 'defection', actorIds: ['a', 'b'] }, grade: 'B', ruleId: 'r' } as unknown as GradedEvent));
        assert.equals(null, captureOf({ event: { id: 'z', kind: 'alliance', cityId: 'wan', actorIds: ['a', 'b'] }, grade: 'B', ruleId: 'r' } as unknown as GradedEvent));
        const m = new Map<string, GradedEvent>(evs);
        m.set(d.event.id, d);
        const t = createCaptureTracker(m);
        assert.equals('wan', t.take(d.event.id)!.cityId);
        assert.equals(null, t.take(d.event.id));
        assert.equals(1, t.takeRest().length); // 剩下 demo 的 d_s1
    });

    return suite;
}
