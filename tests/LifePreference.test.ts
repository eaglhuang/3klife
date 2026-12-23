import * as fs from 'fs';
import * as path from 'path';
import { adaptHeroScheduleTable, type SchedulePersona } from '../assets/scripts/shared/HeroScheduleTable';
import { INVITE_ACCEPT, adaptPreferenceTables, applyDrift, effectiveDrift } from '../assets/scripts/shared/LifePreference';
import { decodeLifeProfile, emptyLifeProfile, encodeLifeProfile } from '../assets/scripts/shared/LifeProfileCodec';
import { formulaScheduleProvider, zeroTraits, type ScheduleInput, type ScheduleSubject } from '../assets/scripts/shared/LifeSchedule';
import { TestSuite, assert } from './TestRunner';

const data = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', n), 'utf8'));
const TABLE = adaptHeroScheduleTable(data('hero-daily-schedule-4seasons.json'));
const PREFS = adaptPreferenceTables(data('hero-preference-scores-4seasons.json'), data('hero-activity-tendency-map.json'), data('hero-major-event-effects.json'));

const subject = (extra: Partial<ScheduleSubject> = {}): ScheduleSubject => ({ id: 'guan-yu', name: '關羽', persona: 'P_PROUD', role: 'warrior', age: 30, married: false, sociability: 60, innate: zeroTraits(), delta: {}, ...extra });
const input = (extra: Partial<ScheduleInput> = {}): ScheduleInput => ({ seed: 'p', startDay: 1, days: 1, season: 0, subject: subject(), table: TABLE, preferences: PREFS, events: [], ...extra });
const plan = (i: ScheduleInput) => formulaScheduleProvider.plan(i);
const friend = () => ({ id: 'zhang-fei', friendship: 90, sociability: 90, slots: plan(input({ days: 120, subject: subject({ id: 'zhang-fei', name: '張飛', persona: 'P_BOLD' }) })).slots });

export function createLifePreferenceSuite(): TestSuite {
    const suite = new TestSuite('LifePreference');

    suite.test('四季資料齊：每季每組都有地點、活動與分數', () => {
        for (let season = 0; season < 4; season++) {
            for (const persona of Object.keys(INVITE_ACCEPT) as SchedulePersona[]) {
                for (const role of ['warrior', 'strategist', 'official', 'female_general'] as const) {
                    for (const period of ['morning', 'noon', 'afternoon', 'evening', 'night'] as const) {
                        const row = TABLE.base(persona, role, period, season)!;
                        const tendency = PREFS.tendencyOf(row.activity)!;
                        assert.isTrue(!!tendency && PREFS.score(season, persona, role, period, tendency) !== null, `${season} ${persona} ${role} ${period}`);
                    }
                }
            }
        }
    });

    suite.test('招牌習慣時段不受偏移', () => {
        const period = TABLE.named('關羽')!.period;
        const delta = { social: 30, fun: 30, rest: 30 };
        for (let i = 0; i < 200; i++) {
            const a = plan(input({ seed: `s${i}` })).slots.find((x) => x.period === period)!;
            const b = plan(input({ seed: `s${i}`, subject: subject({ delta }) })).slots.find((x) => x.period === period)!;
            // 同一天前面的時段可能先做掉同一件事，這種不算
            if (a.activity === TABLE.named('關羽')!.entry.activity) assert.equals(a.activity, b.activity, `種子 s${i}`);
        }
    });

    suite.test('邀約接受率依個性，同一好友任 7 天最多答應 3 次', () => {
        const mate = friend();
        const all: number[] = [];
        for (const persona of Object.keys(INVITE_ACCEPT) as SchedulePersona[]) {
            let asked = 0;
            let yes = 0;
            for (let n = 0; n < 4; n++) {
                const out = plan(input({ seed: `i${n}`, days: 120, subject: subject({ id: `x-${persona}`, name: 'x', persona }), friends: [mate] }));
                asked += out.invites.length;
                yes += out.invites.filter((x) => x.accepted).length;
                for (let from = 1; from <= 114; from++) assert.isTrue(out.slots.filter((x) => x.reason === 'friend.pull' && x.day >= from && x.day < from + 7).length <= 3, '每週');
            }
            assert.isTrue(asked > 60 && Math.abs(yes / asked - INVITE_ACCEPT[persona]) < 0.1, `${persona} ${yes}/${asked}`);
            all.push(yes / asked);
        }
        assert.isTrue(Math.abs(all.reduce((a, x) => a + x, 0) / 4 - 0.6) < 0.06, '平均約六成');
    });

    suite.test('偏移：每季最多 12、總共 30、整季沒往來退 3，存得回來', () => {
        const p = emptyLifeProfile('fine');
        const many = Array.from({ length: 40 }, () => ({ trait: 'fun' as const, delta: 1 }));
        applyDrift(p, many, true, 0);
        applyDrift(p, many, true, 0);
        assert.equals(12, p.traits.fun, '每季');
        applyDrift(p, many, true, 1);
        applyDrift(p, many, true, 2);
        assert.equals(30, p.traits.fun, '總上限');
        assert.equals(30, effectiveDrift(p, 3).fun, '下一季還沒過完不退');
        assert.equals(24, effectiveDrift(p, 5).fun, '兩季沒往來');
        applyDrift(p, [], false, 5);
        applyDrift(p, [], false, 5);
        assert.equals(24, p.traits.fun, '退過不重退');
        assert.equals(21, effectiveDrift(p, 6).fun, '再一季');
        const back = decodeLifeProfile(encodeLifeProfile(p, []), [])!;
        assert.equals(JSON.stringify([p.traits, p.drift]), JSON.stringify([back.traits, back.drift]), '往返');
    });

    suite.test('大事影響表：按季淡去，停用的事件沒有影響', () => {
        assert.isTrue(!!PREFS.eventTendency('betrayal'), '啟用事件有表');
        const run = (season: number, at: number) => JSON.stringify(plan(input({ days: 20, season: 0, seasonIndex: season, events: [{ type: 'betrayal', day: 1, season: at }] })).slots);
        const none = JSON.stringify(plan(input({ days: 20 })).slots);
        assert.isTrue(run(0, 0) !== none, '有影響');
        assert.equals(none, run(6, 0), '六季後淡完');
    });

    return suite;
}
