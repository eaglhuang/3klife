/**
 * LifeWeek.test.ts — 一週劇情：推算邏輯，以及讀全部故事檔的檢查（1226-f）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { checkLifeWeek, lifeWeekCombos, type LifeWeekCheckContext } from './LifeWeekCheck';
import {
    isLifeWeekOpen, lifeWeekDayView, lifeWeekEnding, lifeWeekFacts, lifeWeekLabelKey, lifeWeekTextKeys, lifeWeekWhen, normalizeLifeWeek,
    type LifeWeek, type LifeWeekRoster,
} from '../assets/scripts/core/life/LifeWeek';

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'assets', 'resources');
const DIR = path.join(RES, 'data', 'life-weeks');
const read = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function context(): LifeWeekCheckContext {
    const list = read(path.join(RES, 'data', 'generals.json'));
    const generals: Record<string, { age?: number; gender?: string }> = {};
    for (const g of Array.isArray(list) ? list : (list.generals ?? list.data)) generals[g.id] = g;
    const textKeys = new Set<string>(Object.keys(read(path.join(RES, 'i18n', 'zh-TW.json'))));
    const requests = path.join(ROOT, 'i18n-requests');
    for (const f of fs.readdirSync(requests).filter((n) => n.endsWith('.json') && !n.endsWith('.schema.json'))) {
        for (const r of read(path.join(requests, f)).requests ?? []) textKeys.add(r.key);
    }
    return {
        generals,
        sceneIds: (read(path.join(RES, 'data', 'life-scenes.json')).scenes as Array<{ id: string }>).map((s) => s.id),
        hasImage: (p) => ['.png', '.jpg'].some((ext) => fs.existsSync(path.join(RES, p + ext))),
        art: read(path.join(DIR, 'art.json')),
        textKeys,
    };
}

const zfzy = (): LifeWeek => normalizeLifeWeek(read(path.join(DIR, 'zf_zy.json')))!;
const picks = (a: string, b: string, c: string): Record<number, string> => ({ 1: a, 3: b, 5: c });
const T = 'together';
const S = 'solo';

export function createLifeWeekSuite(): TestSuite {
    const suite = new TestSuite('LifeWeek (一週劇情 1226-f)');

    suite.test('八種選法的結局與原型一致（1、1、3、3）', () => {
        const week = zfzy();
        const want: Array<[string, string, string, string]> = [
            [T, T, T, 'drunk'], [T, T, S, 'again'], [T, S, T, 'drink'], [T, S, S, 'again'],
            [S, T, T, 'drink'], [S, T, S, 'again'], [S, S, T, 'drink'], [S, S, S, 'alone'],
        ];
        assert.equals(8, lifeWeekCombos(week)!.length);
        for (const [a, b, c, id] of want) assert.equals(id, lifeWeekEnding(week, picks(a, b, c))!.id, `${a},${b},${c}`);
    });

    suite.test('改任一天只換清單就重算：交情、第 2／4 天畫面、結局', () => {
        const week = zfzy();
        const before = picks(T, T, T);
        const after = { ...before, 1: S };
        assert.equals(3, lifeWeekDayView(week, before, 2)!.meter);
        assert.equals(1, lifeWeekDayView(week, after, 2)!.meter);
        assert.equals('toss_wine', lifeWeekDayView(week, picks(T, S, T), 4)!.screen!.fx);
        assert.equals(undefined, lifeWeekDayView(week, picks(S, S, T), 4)!.screen!.fx);
        assert.equals('drink', lifeWeekEnding(week, after)!.id);
        assert.equals(JSON.stringify(lifeWeekDayView(week, before, 1)!.screen), JSON.stringify(lifeWeekDayView(week, after, 1)!.screen), '之前的天不受影響');
    });

    suite.test('事實只算當天之前的選擇，Condition 的 flag／compare 吃得到；交情夾在上下限', () => {
        const week = zfzy();
        const p = picks(T, T, T);
        const day3 = lifeWeekFacts(week, p, 3);
        assert.isTrue(lifeWeekWhen({ kind: 'flag', key: 'pick.1.together' }, day3));
        assert.isFalse(lifeWeekWhen({ kind: 'flag', key: 'pick.3.together' }, day3), '當天的選擇還不算');
        assert.isTrue(lifeWeekWhen({ kind: 'compare', fact: 'meter', op: '==', value: 3 }, day3));
        assert.isTrue(lifeWeekWhen({ kind: 'compare', fact: 'count.together', op: '==', value: 3 }, lifeWeekFacts(week, p, 8)));
        assert.equals(5, lifeWeekFacts(week, p, 8).meter);
        assert.equals(-1, lifeWeekFacts(week, picks(S, S, S), 8).meter);
        assert.isFalse(lifeWeekWhen({ kind: '沒這種' }, day3), '寫錯的條件不成立');
    });

    suite.test('沒選完沒有結局；昨天／前天小牌指向上一次選擇', () => {
        const week = zfzy();
        assert.equals(null, lifeWeekEnding(week, { 1: T }));
        assert.equals(null, lifeWeekEnding(week, { 1: T, 3: T, 5: '不存在' }));
        assert.equals(null, lifeWeekDayView(week, {}, 1)!.previous);
        assert.equals(1, lifeWeekDayView(week, { 1: T }, 2)!.previous!.daysAgo);
        assert.equals(2, lifeWeekDayView(week, { 1: T }, 3)!.previous!.daysAgo);
        assert.equals(null, lifeWeekDayView(week, {}, 9));
    });

    suite.test('性別鍵依伙伴接 .he／.she', () => {
        const option = zfzy().days[0].choice!.options[0];
        assert.equals('life.week.common.drink_invite.he', lifeWeekLabelKey(option, () => 'male'));
        assert.equals('life.week.common.drink_invite.she', lifeWeekLabelKey(option, () => 'female'));
    });

    suite.test('能不能出現：季節、在隊、當下年齡、翻譯鍵齊', () => {
        const week = zfzy();
        const base: LifeWeekRoster = {
            season: 2, available: () => true, ageOf: () => 28, genderOf: () => 'male', flag: () => false, hasText: () => true,
        };
        assert.isTrue(isLifeWeekOpen(week, base));
        assert.isFalse(isLifeWeekOpen(week, { ...base, available: (id) => id !== 'zhao-yun' }));
        assert.isFalse(isLifeWeekOpen(week, { ...base, ageOf: () => 17 }));
        assert.isFalse(isLifeWeekOpen(week, { ...base, ageOf: () => undefined }));
        assert.isFalse(isLifeWeekOpen(week, { ...base, season: 5 }));
        const missing = lifeWeekTextKeys(week, () => 'male')[3];
        assert.isFalse(isLifeWeekOpen(week, { ...base, hasText: (k) => k !== missing }));
    });

    suite.test('requires.when 查 season／flag；第 6 天酒罈位置與結局小牌照原型', () => {
        const raw = read(path.join(DIR, 'zf_zy.json'));
        raw.requires.when = { all: [{ kind: 'compare', fact: 'season', op: '>=', value: 3 }, { kind: 'flag', key: 'x' }] };
        const week = normalizeLifeWeek(raw)!;
        const roster: LifeWeekRoster = { season: 3, available: () => true, ageOf: () => 28, genderOf: () => 'male', flag: () => true, hasText: () => true };
        assert.isTrue(isLifeWeekOpen(week, roster));
        assert.isFalse(isLifeWeekOpen(week, { ...roster, season: 2 }));
        assert.isFalse(isLifeWeekOpen(week, { ...roster, flag: () => false }));
        const jars = lifeWeekDayView(week, picks(T, T, T), 6)!.screen!.props!.map((p) => `${p.x}/${p.rot}`);
        assert.equals('40/-78,50/12,60/84,45/-20,55/70', jars.join());
        const end = lifeWeekEnding(week, picks(T, T, S))!;
        assert.equals(2, end.previous!.daysAgo);
        assert.equals('solo', end.previous!.optionId);
    });

    suite.test('壞檔回 null，不丟例外', () => {
        const raw = read(path.join(DIR, 'zf_zy.json'));
        assert.equals(null, normalizeLifeWeek(null));
        assert.equals(null, normalizeLifeWeek({ ...raw, schema: 'x' }));
        assert.equals(null, normalizeLifeWeek({ ...raw, endings: [] }));
        assert.equals(null, normalizeLifeWeek({ ...raw, days: [{ day: 1, variants: [{}] }] }));
        assert.equals(null, normalizeLifeWeek({ ...raw, tags: 'alcohol' }));
        assert.equals(null, normalizeLifeWeek({ ...raw, requires: { minAge: 18, seasons: ['1'] } }));
        const gender = clone(raw);
        gender.days[0].choice.options[0].genderOf = 'c';
        assert.equals(null, normalizeLifeWeek(gender));
    });

    suite.test('全部故事檔通過檢查，且都列在 index.json', () => {
        const ctx = context();
        const listed: string[] = read(path.join(DIR, 'index.json')).weeks;
        const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json' && f !== 'art.json').map((f) => f.slice(0, -5));
        assert.equals(files.sort().join(), [...listed].sort().join());
        for (const id of listed) {
            const raw = read(path.join(DIR, `${id}.json`));
            assert.equals(id, raw.id, '檔名＝id');
            assert.equals('', checkLifeWeek(raw, ctx).errors.join('\n'), id);
        }
    });

    suite.test('換兩位武將的短例（只在測試資料）不改程式就通過', () => {
        const raw = read(path.join(__dirname, 'fixtures', 'life-weeks', 'gy_hz.json'));
        const result = checkLifeWeek(raw, context());
        assert.equals('', result.errors.join('\n'));
        assert.equals('drink', lifeWeekEnding(normalizeLifeWeek(raw)!, { 1: T })!.id);
        assert.equals('alone', lifeWeekEnding(normalizeLifeWeek(raw)!, { 1: S })!.id);
    });

    suite.test('檢查器抓得到：斷鏈、到不了、缺鍵、年齡、條件、保底、空畫面', () => {
        const ctx = context();
        const broken = (rule: string, mutate: (w: any) => void, c: LifeWeekCheckContext = ctx): void => {
            const raw = clone(read(path.join(DIR, 'zf_zy.json')));
            mutate(raw);
            const errors = checkLifeWeek(raw, c).errors;
            assert.isTrue(errors.some((e) => e.indexOf(rule) === 0), `應出現「${rule}」，實際：${errors.join(' / ') || '無'}`);
        };
        broken('斷鏈', (w) => { w.cast.b.generalId = 'nobody'; });
        broken('斷鏈', (w) => { w.days[0].variants[0].sceneId = 'nowhere'; });
        broken('斷鏈', (w) => { w.days[0].variants[0].actors[0].pose = ['fly']; });
        broken('斷鏈', (w) => { w.days[0].choice.options[0].icon = 'sword'; });
        broken('到不了', (w) => { w.endings[1].when = { kind: 'compare', fact: 'count.together', op: '>', value: 9 }; });
        broken('到不了', (w) => { w.days[1].variants.unshift({ ...w.days[1].variants[1] }); });
        broken('缺鍵', (w) => { w.endings[0].shortKey = 'life.week.zf_zy.end.none'; });
        broken('缺鍵', (w) => { w.note = '中文'; });
        broken('年齡', (w) => { w.requires.minAge = 16; });
        broken('年齡', () => undefined, { ...ctx, generals: { ...ctx.generals, 'zhang-fei': { age: 17 } } });
        broken('條件', (w) => { w.days[0].variants.unshift({ ...w.days[0].variants[0], when: { kind: 'flag', key: 'pick.1.together' } }); });
        broken('條件', (w) => { w.days[1].variants[0].when = { kind: 'compare', fact: 'gold', op: '>', value: 1 }; });
        broken('條件', (w) => { w.requires.when = { kind: 'compare', fact: 'season' }; });
        broken('條件', (w) => { w.days[1].variants[0].when = { any: [w.days[1].variants[0].when, { kind: 'compare', fact: 'meter' }] }; });
        broken('條件', (w) => { w.days[1].variants[0].when = { kind: 'flag', key: 'pick.1.together', value: 'false' }; });
        broken('結構', (w) => { w.days[1].day = 5; });
        broken('到不了', (w) => { w.days[4].variants[0].props[0].when = { kind: 'const', value: false }; });
        broken('保底', (w) => { w.endings[3].when = { kind: 'const', value: true }; });
        broken('畫面', (w) => { w.days[0].variants[0].actors.forEach((a: any) => { a.when = { kind: 'const', value: false }; }); });
    });

    return suite;
}
