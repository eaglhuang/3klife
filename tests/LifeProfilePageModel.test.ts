import { TestSuite, assert } from './TestRunner';
import { bestRelation, majorEventRow, majorEventRows, profileEventRank, profileEvents, profileEventPublic, profileSectionOpen, profileUnlockNeed, relationReasonKey, worstRelation } from '../assets/scripts/ui/life/LifeProfilePageModel';
import { LIFE_PROFILE_ZH } from '../assets/scripts/ui/life/cocos/LifeProfileZh';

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

    suite.test('大事只留有句型的；重要度大在前，同重要度新的在前', () => {
        const out = profileEvents([{ type: 'sworn', season: 1, target: 'a' }, { type: 'threshold', season: 9, target: '' }, { type: 'rewarded', season: 3, target: '' }]);
        assert.equals('sworn,rewarded', out.map((e) => e.type).join());
    });

    suite.test('大事依重要度排序，再依季節新舊', () => {
        const out = profileEvents([
            { type: 'workGreat', season: 5, target: '' },
            { type: 'married', season: 1, target: 'a' },
            { type: 'quarrel', season: 9, target: 'b' },
            { type: 'childBorn', season: 2, target: 'c' },
        ]);
        assert.equals('quarrel,childBorn,married,workGreat', out.map((e) => e.type).join());
    });

    suite.test('大事標題對照：大中小數值與標題鍵', () => {
        assert.equals(3, profileEventRank('married'));
        assert.equals(2, profileEventRank('reconcile'));
        assert.equals(3, profileEventRank('bigWin'));
        assert.equals('life.file.major.le_37', majorEventRow('reconcile')!.titleKey);
        assert.equals('life.file.major.le_02', majorEventRow('bigWin')!.titleKey);
        for (const r of majorEventRows()) assert.isTrue(LIFE_PROFILE_ZH[r.titleKey] !== undefined);
    });

    suite.test('結拜顯示不分男女：知交', () => {
        assert.equals('結拜的知交', LIFE_PROFILE_ZH['life.file.bond.sworn']);
        assert.equals('life.file.bond.sworn', relationReasonKey({ target: 'a', kind: 'sworn', strength: 80, cause: 'N' }));
    });

    suite.test('大事超過四件全部保留，給展開用', () => {
        const many = [1, 2, 3, 4, 5, 6].map((season) => ({ type: 'rewarded', season, target: '' }));
        assert.equals(6, profileEvents(many).length);
    });

    suite.test('最要好與最僵', () => {
        const list = [rel('a', 'companion', 30), rel('b', 'sworn', 80), rel('c', 'grudge', -90)];
        assert.equals('b', bestRelation(list)!.target);
        assert.equals('c', worstRelation(list)!.target);
        assert.equals(null, worstRelation([rel('a', 'companion', 30)]));
        assert.equals('life.file.grudge.H', relationReasonKey(list[2]));
    });

    suite.test('解鎖條件照真實門檻算', () => {
        const some = { actions: [{ kind: 'gift', count: 10 }, { kind: 'payroll', count: 50 }], maxStreak: 1 };
        assert.equals(null, profileUnlockNeed('places', some));
        const need = profileUnlockNeed('events', some)!;
        assert.equals(2, need.times);
        assert.equals(3, need.days);
        assert.equals(0, profileUnlockNeed('bonds', { actions: [{ kind: 'gift', count: 29 }], maxStreak: 7 })!.days);
    });

    suite.test('公開大事不鎖、私事才鎖', () => {
        assert.equals(true, ['sworn', 'married', 'rewarded', 'beautyFirst', 'bigWin'].every(profileEventPublic));
        assert.equals(false, ['quarrel', 'worked', 'kinDeath', 'betrayal'].some(profileEventPublic));
    });

    return suite;
}
