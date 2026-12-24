import { TestSuite, assert } from './TestRunner';
import { bestRelation, profileEvents, profileSectionOpen, relationReasonKey, worstRelation } from '../assets/scripts/ui/life/LifeProfilePageModel';

export function createLifeProfilePageModelSuite(): TestSuite {
    const suite = new TestSuite('LifeProfilePageModel');
    const rel = (target: string, kind: string, strength: number) => ({ target, kind, strength, cause: 'H' });

    suite.test('熟悉度不足上鎖，門檻沿用小傳', () => {
        const none = { actions: [{ kind: 'payroll', count: 99 }], maxStreak: 99 };
        assert.equals(false, profileSectionOpen('events', none));
        const mid = { actions: [{ kind: 'gift', count: 12 }], maxStreak: 3 };
        assert.equals(true, profileSectionOpen('events', mid));
        assert.equals(false, profileSectionOpen('grudges', mid));
    });

    suite.test('大事只留有句型的、新的在前', () => {
        const out = profileEvents([{ type: 'sworn', season: 1, target: 'a' }, { type: 'threshold', season: 9, target: '' }, { type: 'rewarded', season: 3, target: '' }]);
        assert.equals('rewarded,sworn', out.map((e) => e.type).join());
    });

    suite.test('最要好與最僵', () => {
        const list = [rel('a', 'companion', 30), rel('b', 'sworn', 80), rel('c', 'grudge', -90)];
        assert.equals('b', bestRelation(list)!.target);
        assert.equals('c', worstRelation(list)!.target);
        assert.equals(null, worstRelation([rel('a', 'companion', 30)]));
        assert.equals('life.file.grudge.H', relationReasonKey(list[2]));
    });

    return suite;
}
