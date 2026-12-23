import * as fs from 'fs';
import * as path from 'path';
import { adaptHeroScheduleTable } from '../assets/scripts/shared/HeroScheduleTable';
import { formulaScheduleProvider, type ScheduleInput, type ScheduleSubject, zeroTraits } from '../assets/scripts/shared/LifeSchedule';
import { TestSuite, assert } from './TestRunner';

const TABLE = adaptHeroScheduleTable(JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/hero-daily-schedule-spring.json'), 'utf8')));

function subject(age: number = 30): ScheduleSubject {
    return { id: 'guan-yu', name: '關羽', persona: 'P_PROUD', role: 'warrior', age, married: false, sociability: 60, innate: zeroTraits(), delta: {} };
}

function input(extra: Partial<ScheduleInput> = {}): ScheduleInput {
    return { seed: 't', startDay: 1, days: 10, season: 0, subject: subject(), table: TABLE, events: [], ...extra };
}

const plan = (i: ScheduleInput) => formulaScheduleProvider.plan(i);

export function createLifeScheduleSuite(): TestSuite {
    const suite = new TestSuite('LifeSchedule');

    suite.test('起始表經 adapter 讀得到基本列與指名列', () => {
        assert.isTrue(!!TABLE.base('P_BOLD', 'warrior', 'morning'), '基本列');
        assert.isTrue(!!TABLE.named('關羽'), '關羽指名列');
    });

    suite.test('同輸入同輸出，每天五格、每格都有原因', () => {
        const a = plan(input());
        assert.equals(JSON.stringify(a), JSON.stringify(plan(input())), '固定種子');
        assert.equals(50, a.slots.length, '10 天 x 5 格');
        assert.isTrue(a.slots.every((s) => !!s.reason && !!s.locationId && !!s.activity), '欄位齊全');
    });

    suite.test('任務與出征先排，不被好友或大事蓋掉', () => {
        const fixed = [{ day: 2, period: 'noon' as const, kind: 'expedition' as const, locationId: 'mil_city' }];
        const out = plan(input({ fixed, events: [{ type: 'kinDeath', day: 1 }] }));
        const slot = out.slots.find((s) => s.day === 2 && s.period === 'noon')!;
        assert.equals('fixed.expedition', slot.reason, '固定事項');
        assert.equals('mil_city', slot.locationId, '地點照指定');
    });

    suite.test('幼兒不上酒館、不進軍營、不出門打工', () => {
        const out = plan(input({ subject: subject(2), days: 30 }));
        const banned = ['mkt_tavern', 'mil_barracks', 'mil_arena', 'gov_strategy'];
        assert.isTrue(out.slots.every((s) => !banned.includes(s.locationId)), '地點');
        assert.isTrue(out.slots.every((s) => !/drink|expedition|quest|parttime/.test(s.activity)), '活動');
    });

    suite.test('親人過世會改變作息，一天最多兩格', () => {
        const base = plan(input());
        const out = plan(input({ events: [{ type: 'kinDeath', day: 1, targetId: 'zhang-fei' }] }));
        assert.isTrue(JSON.stringify(base.slots) !== JSON.stringify(out.slots), '有改變');
        for (let day = 1; day <= 10; day++) {
            assert.isTrue(out.slots.filter((s) => s.day === day && s.reason === 'event.kinDeath').length <= 2, `第${day}天`);
        }
    });

    suite.test('好友拉人一天最多一次，傾向微調只在被拉時發生', () => {
        const friendPlan = plan(input({ seed: 'f', subject: { ...subject(), id: 'zhang-fei', persona: 'P_BOLD' } }));
        const out = plan(input({ days: 30, friends: [{ id: 'zhang-fei', friendship: 90, sociability: 90, slots: friendPlan.slots }] }));
        for (let day = 1; day <= 30; day++) {
            assert.isTrue(out.slots.filter((s) => s.day === day && s.reason === 'friend.pull').length <= 1, `第${day}天`);
        }
        assert.isTrue(out.nudges.every((n) => n.by === 'zhang-fei'), '來源');
    });

    return suite;
}
