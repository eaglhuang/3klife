import * as fs from 'fs';
import * as path from 'path';
import { adaptHeroScheduleTable } from '../assets/scripts/shared/HeroScheduleTable';
import { GRUDGE_ENCOUNTER, encounterAllowed, eventPhase, formulaScheduleProvider, isInterludeDay, isRememberDay, type ScheduleInput, type ScheduleSubject, zeroTraits } from '../assets/scripts/shared/LifeSchedule';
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

    suite.test('幼兒不上酒樓、不進軍營、不出門打工', () => {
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

    const MOURN: ScheduleInput['events'] = [{ type: 'kinDeath', day: 10, targetId: 'zhang-fei' }];
    const onDay = (slots: ReturnType<typeof plan>['slots'], d: number) => slots.filter((x) => x.day === d);
    /** 大事齊發的一個月：喪親、成親、得子、結義、深仇 */
    const busy = () => {
        const friends = buddies('p');
        const all: Array<{ who: string; slots: ReturnType<typeof plan>['slots'] }> = [];
        for (const seed of SEEDS) {
            for (const s of FIVE) {
                for (const events of [MOURN, [{ type: 'married' as const, day: 3, targetId: 'w' }, { type: 'childBorn' as const, day: 14 }, { type: 'sworn' as const, day: 24, targetId: 'zhao-yun' }]]) {
                    all.push({
                        who: `${seed}/${s.id}/${events[0].type}`,
                        slots: plan(input({ seed, days: 30, subject: s, events, grudges: [{ targetId: 'lu-bu', strength: -100 }], friends: s.age > 15 ? friends : undefined })).slots,
                    });
                }
            }
        }
        return all;
    };

    suite.test('分段天數：頭 3 天反常、第 4～14 天追思、之後恢復；親疏縮放', () => {
        assert.equals('acute,acute,middle,middle,after', [0, 2, 3, 13, 14].map((d) => eventPhase('kinDeath', d)).join(','), '至親');
        assert.equals('acute,middle,middle,after', [1, 2, 7, 8].map((d) => eventPhase('kinDeath', d, 0.6)).join(','), '好友');
    });

    suite.test('喪親三段：頭幾天停工不赴約，之後追思練功、好友來陪，再偶爾想起；派工照舊', () => {
        const friends = buddies('p');
        const fixed = [{ day: 11, period: 'morning' as const, kind: 'expedition' as const, locationId: 'mil_city' }];
        const slots = plan(input({ seed: 'p', days: 60, events: MOURN, friends, fixed })).slots;
        for (const d of [10, 12]) {
            assert.isTrue(onDay(slots, d).every((x) => x.reason === 'mourn.acute' || x.reason.startsWith('fixed.')), `第${d}天反常`);
        }
        assert.equals('fixed.expedition', onDay(slots, 11)[0].reason, '派工照舊');
        for (let d = 13; d < 24; d++) {
            const day = onDay(slots, d);
            assert.isTrue(day.some((x) => x.activity === 'quiet_prayer') && day.some((x) => x.activity === 'solo_training'), `第${d}天追思與練功`);
        }
        assert.isTrue(slots.some((x) => x.reason === 'mourn.company' && x.day >= 13 && x.day < 24), '好友來陪');
        const remembered = slots.filter((x) => x.reason === 'mourn.remember').map((x) => x.day);
        assert.isTrue(remembered.length > 0 && remembered.every((d) => d >= 24 && isRememberDay('p', 'guan-yu', 10, d)), '之後偶爾想起');
    });

    suite.test('成親、得子、結義：頭三天整天明顯不同', () => {
        for (const type of ['married', 'childBorn', 'sworn'] as const) {
            const slots = plan(input({ days: 20, events: [{ type, day: 5, targetId: 'x' }] })).slots;
            assert.isTrue(onDay(slots, 5).every((x) => x.reason === `joy.${type}`), `${type} 第一天`);
            assert.isTrue(onDay(slots, 9).some((x) => x.reason === `joy.${type}`), `${type} 餘波`);
            assert.isTrue(onDay(slots, 19).every((x) => x.reason !== `joy.${type}`), `${type} 過了`);
        }
    });

    suite.test('同一人同一天同一件事最多一次；大事齊發時重複率仍不超過四成；輸出可重現', () => {
        const first = busy();
        assert.equals(JSON.stringify(first), JSON.stringify(busy()), '同輸入同輸出');
        for (const run of first) {
            let same = 0;
            for (let d = 1; d <= 30; d++) {
                const acts = onDay(run.slots, d).filter((x) => !x.reason.startsWith('fixed.')).map((x) => x.activity);
                assert.equals(acts.length, new Set(acts).size, `${run.who} 第${d}天 ${acts.join(',')}`);
                if (d > 1) same += onDay(run.slots, d).filter((x) => onDay(run.slots, d - 1).some((o) => o.period === x.period && o.activity === x.activity && o.locationId === x.locationId)).length;
            }
            assert.isTrue(same / (29 * 5) <= 0.4, `${run.who} 重複 ${Math.round((same / 145) * 100)}%`);
        }
    });

    suite.test('深仇有行動；和仇人同場同時段只回事件代號與雙方', () => {
        const grudges = [{ targetId: 'lu-bu', strength: -100 }];
        const alone = plan(input({ days: 30, grudges }));
        const elsewhere = (day: number, period: 'morning' | 'noon' | 'afternoon' | 'evening' | 'night'): ReturnType<typeof plan>['slots'][number] => ({ day, period, locationId: 'nowhere', activity: 'x', companionId: null, reason: 'innate' as const, reasonRef: null });
        const around = Array.from({ length: 30 }, (_, i) => elsewhere(i + 1, 'night'));
        assert.isTrue(alone.slots.some((x) => x.activity === 'ask_enemy') && alone.slots.some((x) => x.activity === 'hit_dummy'), '打聽與練木人');
        assert.isTrue(plan(input({ days: 30, grudges: [{ targetId: 'lu-bu', strength: -40 }] })).slots.every((x) => x.reason !== 'grudge'), '宿怨不行動');
        const base = plan(input({ days: 30, grudges, enemies: [{ id: 'lu-bu', slots: around }] })).slots;
        const meet = base.find((x) => x.period !== 'night' && x.reason !== 'grudge' && !['home_lord_mansion', 'mkt_teahouse', 'mkt_street', 'mkt_guild'].includes(x.locationId))!;
        const slots = around.concat([{ ...meet, reason: 'innate' as const }]);
        const out = plan(input({ days: 30, grudges, enemies: [{ id: 'lu-bu', slots }] }));
        assert.equals(JSON.stringify([{ code: GRUDGE_ENCOUNTER, selfId: 'guan-yu', enemyId: 'lu-bu', day: meet.day, period: meet.period, season: 0 }]), JSON.stringify(out.encounters), '撞上');
        assert.equals(JSON.stringify(base), JSON.stringify(out.slots), '觸發的那次不改行程');
    });

    /** 仇人照著他本來的行程走：每一格都想撞上 */
    const shadow = (days: number) => plan(input({ days, grudges: [{ targetId: 'lu-bu', strength: -100 }] })).slots;
    const clashes = (mine: ReturnType<typeof plan>['slots'], theirs: ReturnType<typeof plan>['slots']) => mine.filter((x) => x.period !== 'night' && x.locationId !== 'home_lord_mansion'
        && !x.reason.startsWith('fixed.') && theirs.some((o) => o.day === x.day && o.period === x.period && o.locationId === x.locationId));

    suite.test('撞上節流：同一對每季兩次、至少隔 5 天；沒觸發就讓開', () => {
        const theirs = shadow(60);
        const args = input({ days: 60, grudges: [{ targetId: 'lu-bu', strength: -100 }], enemies: [{ id: 'lu-bu', slots: theirs }], seasonIndex: 4 });
        const out = plan(args);
        assert.equals(2, out.encounters.length, '一季兩次');
        assert.isTrue(out.encounters[1].day - out.encounters[0].day >= 5, '間隔');
        const met = clashes(out.slots, theirs).map((x) => `${x.day}/${x.period}`).join(',');
        assert.equals(out.encounters.map((x) => `${x.day}/${x.period}`).join(','), met, '同地同時段只剩觸發的那兩次');
        const again = plan({ ...args, encounterLog: out.encounters });
        assert.equals(0, again.encounters.length, '紀錄裡有了不重發');
        assert.equals(JSON.stringify(out.slots), JSON.stringify(again.slots), '重排結果相同');
        assert.equals(2, plan({ ...args, seasonIndex: 5, startDay: 61, encounterLog: out.encounters, enemies: [{ id: 'lu-bu', slots: theirs.map((x) => ({ ...x, day: x.day + 60 })) }] }).encounters.length, '換季重算');
    });

    suite.test('全城一天最多一次：別對已經撞上，這一對就讓開', () => {
        const theirs = shadow(10);
        const log = Array.from({ length: 10 }, (_, i) => ({ selfId: 'a', enemyId: 'b', day: i + 1, period: 'noon' as const, season: 0 }));
        const out = plan(input({ grudges: [{ targetId: 'lu-bu', strength: -100 }], enemies: [{ id: 'lu-bu', slots: theirs }], encounterLog: log }));
        assert.equals(0, out.encounters.length, '不觸發');
        assert.equals(0, clashes(out.slots, theirs).length, '全部讓開');
        assert.isTrue(!encounterAllowed(log, 'x', 'y', 3, 0) && encounterAllowed(log, 'x', 'y', 11, 0), '判定');
    });

    suite.test('仇人在城就遠遠盯著，不在城才打聽', () => {
        const grudges = [{ targetId: 'lu-bu', strength: -100 }];
        const theirs = shadow(30);
        const here = plan(input({ days: 30, grudges, enemies: [{ id: 'lu-bu', slots: theirs }] })).slots;
        assert.isTrue(here.every((x) => x.activity !== 'ask_enemy') && here.some((x) => x.activity === 'watch_enemy' && x.reason === 'grudge'), '在城盯著');
        const gone = plan(input({ days: 30, grudges, enemies: [{ id: 'lu-bu', slots: theirs.map((x) => ({ ...x, reason: 'fixed.expedition' as const })) }] })).slots;
        assert.isTrue(gone.every((x) => x.activity !== 'watch_enemy') && gone.some((x) => x.activity === 'ask_enemy'), '出征中只能打聽');
        const file = JSON.parse(fs.readFileSync(path.join(__dirname, '../i18n-requests/PROG-2-12775.json'), 'utf8')) as { requests: Array<{ key: string }> };
        const keys = new Set(file.requests.map((r) => r.key));
        for (const x of here) assert.isTrue(keys.has(x.whyKey!), `缺 ${x.whyKey}`);
    });

    suite.test('每格理由代號在 i18n 申請檔裡都有文字，且沒有系統字眼', () => {
        const file = JSON.parse(fs.readFileSync(path.join(__dirname, '../i18n-requests/PROG-2-12775.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        const keys = new Set(file.requests.map((r) => r.key));
        assert.isTrue(file.requests.every((r) => !/AI|系統|演算|公式|本性/.test(r.zhTW)), '字眼');
        const extra = [
            plan(input({ days: 30, player: { trainOrders: 5 } })).slots,
            plan(input({ days: 30, player: { daysSinceSeen: 9 } })).slots,
            plan(input({ days: 30, events: [{ type: 'defeat', day: 2 }], subject: { ...subject(), delta: { martial: 20 } } })).slots,
            plan(input({ days: 30, subject: subject(10), parents: buddies('p') })).slots,
        ];
        for (const slots of busy().map((r) => r.slots).concat(extra)) {
            for (const x of slots) assert.isTrue(keys.has(x.whyKey!), `缺 ${x.whyKey}`);
        }
    });

    return suite;
}
