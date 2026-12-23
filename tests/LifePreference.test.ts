import * as fs from 'fs';
import * as path from 'path';
import { adaptHeroScheduleTable, type SchedulePersona } from '../assets/scripts/shared/HeroScheduleTable';
import { INVITE_ACCEPT, INVITE_TASTE, adaptPreferenceTables, applyDrift, effectiveDrift, tasteOf } from '../assets/scripts/shared/LifePreference';
import { decodeLifeProfile, emptyLifeProfile, encodeLifeProfile } from '../assets/scripts/shared/LifeProfileCodec';
import { effectiveStrength, isVitalRelation } from '../assets/scripts/shared/LifeProfileStore';
import { formulaScheduleProvider, zeroTraits, type ScheduleInput, type ScheduleSubject } from '../assets/scripts/shared/LifeSchedule';
import { TestSuite, assert } from './TestRunner';

const data = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', n), 'utf8'));
const TABLE = adaptHeroScheduleTable(data('hero-daily-schedule-4seasons.json'));
const PREFS = adaptPreferenceTables(data('hero-preference-scores-4seasons.json'), data('hero-activity-tendency-map.json'), data('hero-major-event-effects.json'));

const subject = (extra: Partial<ScheduleSubject> = {}): ScheduleSubject => ({ id: 'guan-yu', name: '關羽', persona: 'P_PROUD', role: 'warrior', age: 30, married: false, sociability: 60, innate: zeroTraits(), delta: {}, ...extra });
const input = (extra: Partial<ScheduleInput> = {}): ScheduleInput => ({ seed: 'p', startDay: 1, days: 1, season: 0, subject: subject(), table: TABLE, preferences: PREFS, events: [], ...extra });
const plan = (i: ScheduleInput) => formulaScheduleProvider.plan(i);
const friend = () => ({ id: 'zhang-fei', friendship: 90, sociability: 90, slots: plan(input({ days: 120, subject: subject({ id: 'zhang-fei', name: '張飛', persona: 'P_BOLD' }) })).slots });

const SIX: ReadonlyArray<[string, string, SchedulePersona, ScheduleSubject['role'], string[]]> = [
    ['guan-yu', '關羽', 'P_PROUD', 'warrior', ['zhang-fei', 'zhuge']],
    ['zhang-fei', '張飛', 'P_BOLD', 'warrior', ['guan-yu', 'lu-bu']],
    ['zhuge', '諸葛亮', 'P_CALM', 'strategist', ['guan-yu', 'xiao-qiao']],
    ['lu-bu', '呂布', 'P_PROUD', 'warrior', ['diao-chan', 'zhang-fei']],
    ['diao-chan', '貂蟬', 'P_CALM', 'female_general', ['xiao-qiao', 'lu-bu']],
    ['xiao-qiao', '小喬', 'P_WITTY', 'female_general', ['diao-chan', 'zhuge']],
];
const who = (id: string): ScheduleSubject => {
    const [, name, persona, role] = SIX.find((x) => x[0] === id)!;
    return subject({ id, name, persona, role, sociability: 70 });
};
/** 六人各排 30 天，朋友用自己那段日子的行程來約 */
const sixDays = (seed: string) => SIX.map(([id, , , , friendIds]) => {
    const friends = friendIds.map((f) => ({ id: f, name: who(f).name, persona: who(f).persona, role: who(f).role, friendship: 80, sociability: 70, slots: plan(input({ seed, days: 30, subject: who(f) })).slots }));
    return { id, friends, result: plan(input({ seed, days: 30, subject: who(id), friends })) };
});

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

    suite.test('史實招牌習慣不受偏移：做不做、哪天做，有沒有偏移都一樣', () => {
        const { period, entry } = TABLE.named('關羽')!;
        const delta = { social: 30, fun: 30, rest: 30 };
        const days = (extra: Partial<ScheduleInput>): string => plan(input({ days: 30, ...extra })).slots
            .filter((x) => x.period === period && x.activity === entry.activity).map((x) => x.day).join(',');
        let total = 0;
        for (let i = 0; i < 20; i++) {
            const base = days({ seed: `s${i}` });
            assert.equals(base, days({ seed: `s${i}`, subject: subject({ delta }) }), `種子 s${i}`);
            total += base ? base.split(',').length : 0;
        }
        assert.isTrue(total > 60, `招牌出現 ${total}`);
    });

    suite.test('新婚影響有天數，關係永久', () => {
        const marry = [{ type: 'married' as const, day: 1, targetId: 'x', season: 0 }];
        const late = (events: ScheduleInput['events']) => JSON.stringify(plan(input({ startDay: 60, days: 20, events })).slots);
        assert.equals(late([]), late(marry), '45 天後作息回到平常');
        const wife = { target: 'x', kind: 'married' as const, strength: 90, cause: 'N' as const, season: 0 };
        assert.equals(90, effectiveStrength(wife, 400), '百年後不淡');
        assert.isTrue(isVitalRelation(wife), '裁切不丟');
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

    suite.test('六人 30 天：去招牌或喜歡的地方至少六成', () => {
        for (const seed of ['cmp', 'a', 'b']) {
            for (const { id, result } of sixDays(seed)) {
                const me = who(id);
                const habit = TABLE.named(me.name);
                const liked = result.slots.filter((x) => (habit && (x.activity === habit.entry.activity || x.locationId === habit.entry.locationId))
                    || tasteOf(PREFS, 0, me, x.period, x.activity) >= INVITE_TASTE.like).length;
                assert.isTrue(liked / result.slots.length >= 0.6, `${seed} ${me.name} ${liked}/${result.slots.length}`);
            }
        }
    });

    suite.test('邀約不去雙方都沒興趣的地方；關羽一個月被約不會太多', () => {
        let guan = 0;
        for (const seed of ['cmp', 'a', 'b', 'c']) {
            for (const { id, friends, result } of sixDays(seed)) {
                const me = who(id);
                for (const x of result.slots.filter((v) => v.reason === 'friend.pull')) {
                    const f = friends.find((v) => v.id === x.companionId)!;
                    const mine = tasteOf(PREFS, 0, me, x.period, x.activity, TABLE.named(me.name)?.entry.activity);
                    const theirs = tasteOf(PREFS, 0, f, x.period, x.activity, TABLE.named(f.name)?.entry.activity);
                    assert.isTrue(Math.min(mine, theirs) >= INVITE_TASTE.dislike && Math.max(mine, theirs) >= INVITE_TASTE.like, `${seed} ${me.name}←${f.name} ${x.activity} ${mine}/${theirs}`);
                    if (id === 'guan-yu') guan += 1;
                }
            }
        }
        assert.isTrue(guan / 4 >= 8 && guan / 4 <= 12, `關羽平均 ${guan / 4}`);
    });

    suite.test('大喬小喬約貂蟬，多半是戲台、茶肆、逛街、小酌', () => {
        const outings = ['mkt_theater', 'mkt_teahouse', 'mkt_street', 'mkt_tavern'];
        const pals: Array<[string, string, SchedulePersona]> = [['da-qiao', '大喬', 'P_CALM'], ['xiao-qiao', '小喬', 'P_WITTY']];
        let all = 0;
        let out = 0;
        for (const seed of ['cmp', 'a', 'b', 'c']) {
            const friends = pals.map(([id, name, persona]) => ({ id, name, persona, role: 'female_general' as const, friendship: 80, sociability: 70, slots: plan(input({ seed, days: 30, subject: subject({ id, name, persona, role: 'female_general' }) })).slots }));
            for (const x of plan(input({ seed, days: 30, subject: who('diao-chan'), friends })).slots.filter((v) => v.reason === 'friend.pull')) {
                all += 1;
                if (outings.includes(x.locationId)) out += 1;
            }
        }
        assert.isTrue(all > 10 && out / all >= 0.7, `${out}/${all}`);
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
