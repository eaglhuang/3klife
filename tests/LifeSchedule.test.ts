import * as fs from 'fs';
import * as path from 'path';
import { adaptHeroScheduleTable } from '../assets/scripts/shared/HeroScheduleTable';
import { formulaScheduleProvider, isInterludeDay, type ScheduleInput, type ScheduleSubject, zeroTraits } from '../assets/scripts/shared/LifeSchedule';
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

    // 示範用的五種人：三位名將、一位普通、一位幼兒
    const FIVE: ScheduleSubject[] = [
        { ...subject(), married: false },
        { ...subject(), id: 'lu-bu', name: '呂布', persona: 'P_PROUD', married: true },
        { ...subject(), id: 'diao-chan', name: '貂蟬', persona: 'P_WITTY', role: 'strategist', married: true },
        { ...subject(), id: 'liao-hua', name: '廖化', persona: 'P_CALM' },
        { ...subject(1), id: 'baby', name: '遺腹子', persona: 'P_BOLD' },
    ];
    const SEEDS = ['t', 'demo-1223', 'k7', 'zz'];
    const buddies = (seed: string) => ['zhang-fei', 'zhao-yun'].map((id) => ({
        id, friendship: 90, sociability: 90,
        slots: plan(input({ seed, days: 30, subject: { ...subject(), id, name: id, persona: 'P_BOLD' } })).slots,
    }));
    const runs = () => SEEDS.reduce<Array<{ who: string; slots: ReturnType<typeof plan>['slots'] }>>((all, seed) => {
        const friends = buddies(seed);
        return all.concat(FIVE.map((s) => ({
            who: `${seed}/${s.id}`,
            slots: plan(input({
                seed, days: 30, subject: s,
                friends: s.age > 15 ? friends : undefined,
                parents: s.age > 15 ? undefined : [friends[0]],
                events: s.id === 'lu-bu' ? [{ type: 'defeat', day: 5 }] : [{ type: 'kinDeath', day: 10 }],
                fixed: [{ day: 7, period: 'morning', kind: 'expedition', locationId: 'mil_city' }],
            })).slots,
        })));
    }, []);

    suite.test('連續兩天同時段相同的格數平均不超過四成；7 天內沒有兩天完全一樣', () => {
        for (const run of runs()) {
            const days = Array.from({ length: 30 }, (_, i) => run.slots.filter((x) => x.day === i + 1));
            let same = 0;
            let total = 0;
            for (let d = 1; d < 30; d++) {
                for (const x of days[d]) {
                    const prev = days[d - 1].find((o) => o.period === x.period)!;
                    if (x.reason.startsWith('fixed.') || prev.reason.startsWith('fixed.')) continue;
                    total += 1;
                    if (prev.activity === x.activity && prev.locationId === x.locationId) same += 1;
                }
            }
            assert.isTrue(same / total <= 0.4, `${run.who} 重複 ${Math.round((same / total) * 100)}%`);
            const sig = days.map((day) => day.map((x) => `${x.locationId}/${x.activity}`).join(','));
            for (let d = 1; d < 30; d++) assert.isTrue(!sig.slice(Math.max(0, d - 6), d).includes(sig[d]), `${run.who} 第${d + 1}天與前幾天完全一樣`);
        }
    });

    suite.test('任一 7 天內：同一位好友最多拉 3 次、史實習慣最多 5 天；兩位好友都有機會', () => {
        const by = new Set<string>();
        for (const run of runs()) {
            for (let from = 1; from <= 24; from++) {
                const week = run.slots.filter((x) => x.day >= from && x.day < from + 7);
                for (const id of ['zhang-fei', 'zhao-yun']) {
                    assert.isTrue(week.filter((x) => x.reason === 'friend.pull' && x.reasonRef === id).length <= 3, `${run.who} ${id}`);
                }
                if (run.who.endsWith('guan-yu')) {
                    const habit = TABLE.named('關羽')!.entry.activity;
                    assert.isTrue(week.filter((x) => x.activity === habit).length <= 5, `${run.who} 史實習慣`);
                }
            }
            for (const x of run.slots) if (x.reason === 'friend.pull') by.add(x.reasonRef!);
        }
        assert.equals(2, by.size, '兩位都拉得到');
    });

    suite.test('每 5～7 天一次小插曲；分段呼叫帶前幾天行程，結果相同', () => {
        const days: number[] = [];
        for (let d = 1; d <= 100; d++) if (isInterludeDay('t', 'guan-yu', d)) days.push(d);
        assert.isTrue(days.slice(1).every((d, i) => d - days[i] >= 5 && d - days[i] <= 7), '間隔');
        const whole = plan(input({ days: 12 })).slots;
        assert.isTrue(whole.some((x) => x.reason === 'interlude'), '有插曲');
        const first = plan(input({ days: 6 })).slots;
        const second = plan(input({ startDay: 7, days: 6, previous: first })).slots;
        assert.equals(JSON.stringify(whole), JSON.stringify(first.concat(second)), '分段一致');
    });

    return suite;
}
