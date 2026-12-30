/**
 * StreetEncounterRoller.test.ts — 街頭奇遇抽選與資料檢查（PROG-2-12369）
 * 覆蓋：資料檢查（小奇遇不得有永久加成）、第一次逛大街保底、每季上限、同時 1 位、冷卻、婉拒不罰、
 * 大奇遇每季 1 件＋與大廳求助合計上限＋首年各出一次、換季歸零、同種子同結果、台詞變體。
 */
import { TestSuite, assert } from './TestRunner';
import {
    createStreetEncounterState, declineEncounter, dismissMinor, pickVariantLines, rollMajor, rollMinor,
    appearModeOf, validateStreetEncounters, type StreetEncounterData, type RollContext,
} from '../assets/scripts/core/life/StreetEncounterRoller';
import { createLifeRngFor } from '../assets/scripts/core/life/LifeClock';
import * as fs from 'fs';
import * as path from 'path';

const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'street-encounters.json'), 'utf8'));
const DATA = RAW as StreetEncounterData;
const always = () => 0;          // 一定過機率、挑第一個
const never = () => 0.99;        // 一定不過機率
const ctx = (over: Partial<RollContext> = {}): RollContext => ({ sceneId: 'mkt_street', timeOfDay: 'dusk', season: 0, firstStreetVisit: false, ...over });

export function createStreetEncounterRollerSuite(): TestSuite {
    const suite = new TestSuite('StreetEncounterRoller (PROG-2-12369)');

    suite.test('正式資料通過檢查：5 小奇遇＋4 大奇遇', () => {
        assert.lengthEquals(0, validateStreetEncounters(RAW));
        assert.equals(5, DATA.encounters.filter((e) => e.tier === 'minor').length);
        assert.equals(4, DATA.encounters.filter((e) => e.tier === 'major').length);
    });

    suite.test('小奇遇填永久加成／大奇遇沒填／台詞出現 AI 都會被擋', () => {
        const bad = JSON.parse(JSON.stringify(RAW));
        bad.encounters.find((e: { id: string }) => e.id === 'broken_cart').reward.perm = { leadStr: 1 };
        bad.encounters.find((e: { id: string }) => e.id === 'blacksmith_sword').reward.perm = {};
        bad.encounters.find((e: { id: string }) => e.id === 'lost_child').lines.ask = ['AI 說你要幫忙'];
        const errs = validateStreetEncounters(bad);
        assert.isTrue(errs.some((m) => m.includes('broken_cart') && m.includes('永久')));
        assert.isTrue(errs.some((m) => m.includes('blacksmith_sword')));
        assert.isTrue(errs.some((m) => m.includes('lost_child')));
    });

    suite.test('第一次逛大街保底：不吃機率，固定出壞掉的馬車', () => {
        const st = createStreetEncounterState(0);
        const e = rollMinor(DATA, st, ctx({ firstStreetVisit: true }), never);
        assert.equals('broken_cart', e?.id);
        assert.isTrue(st.firstVisitDone);
        dismissMinor(st, 'broken_cart');
        // 之後不再保底，機率沒過就沒人
        assert.isTrue(rollMinor(DATA, st, ctx({ firstStreetVisit: true, season: 0 }), never) === null);
    });

    suite.test('同時只站 1 位；離開後可再出別人', () => {
        const st = createStreetEncounterState(0);
        const a = rollMinor(DATA, st, ctx(), always);
        assert.isTrue(a !== null);
        assert.isTrue(rollMinor(DATA, st, ctx(), always) === null);
        dismissMinor(st, a!.id);
        const b = rollMinor(DATA, st, ctx(), always);
        assert.isTrue(b !== null && b.id !== a!.id, '冷卻中的同一位不重出');
    });

    suite.test('每季最多 4 件，換季歸零', () => {
        const st = createStreetEncounterState(0);
        const lim = { ...DATA, limits: { ...DATA.limits, minorCooldownSeasons: 0 } };
        let n = 0;
        for (let i = 0; i < 10; i++) {
            const e = rollMinor(lim, st, ctx(), always);
            if (e) { n++; dismissMinor(st, e.id); }
        }
        assert.equals(4, n);
        const next = rollMinor(lim, st, ctx({ season: 1 }), always);
        assert.isTrue(next !== null, '換季後計數歸零');
    });

    suite.test('條件不合（地點、時段）不出現', () => {
        const st = createStreetEncounterState(0);
        assert.isTrue(rollMinor(DATA, st, ctx({ sceneId: 'nowhere' }), always) === null);
        const only = rollMinor(DATA, createStreetEncounterState(0), ctx({ timeOfDay: 'night', sceneId: 'gov_stargazing' }), always);
        assert.equals('mystery_elder', only?.id);
    });

    suite.test('婉拒不罰：只是 2 季內不重提，之後又能遇到', () => {
        const st = createStreetEncounterState(0);
        const a = rollMinor(DATA, st, ctx({ timeOfDay: 'night', sceneId: 'gov_stargazing' }), always)!;
        declineEncounter(DATA, st, a.id, 0);
        assert.isTrue(st.minorActive.length === 0);
        assert.isTrue(rollMinor(DATA, st, ctx({ timeOfDay: 'night', sceneId: 'gov_stargazing', season: 1 }), always) === null);
        assert.equals(a.id, rollMinor(DATA, st, ctx({ timeOfDay: 'night', sceneId: 'gov_stargazing', season: 2 }), always)?.id);
    });

    suite.test('大奇遇每季 1 件；首年四季各出一則不重複', () => {
        const st = createStreetEncounterState(0);
        const seen = new Set<string>();
        for (let s = 0; s < 4; s++) {
            const e = rollMajor(DATA, st, ctx({ season: s }), 0, () => 0.3);
            assert.isTrue(e !== null);
            seen.add(e!.id);
            assert.isTrue(rollMajor(DATA, st, ctx({ season: s }), 0, () => 0.3) === null, '同季第二件不出');
        }
        assert.equals(4, seen.size);
    });

    suite.test('大奇遇與大廳求助合計達 3 件時不出；第一次逛大街保底鐵匠', () => {
        const st = createStreetEncounterState(0);
        assert.isTrue(rollMajor(DATA, st, ctx(), 3, always) === null);
        const e = rollMajor(DATA, st, ctx({ firstStreetVisit: true }), 0, always);
        assert.equals('blacksmith_sword', e?.id);
    });

    suite.test('大奇遇輪完一輪後，4 季冷卻過了才再出', () => {
        const st = createStreetEncounterState(0);
        for (let s = 0; s < 4; s++) rollMajor(DATA, st, ctx({ season: s }), 0, () => 0.3);
        assert.isTrue(rollMajor(DATA, st, ctx({ season: 4 }), 0, () => 0.3) !== null, '第 0 季那則已滿 4 季冷卻');
    });

    suite.test('同種子同結果（存讀檔不重抽）', () => {
        const run = () => {
            const st = createStreetEncounterState(0);
            return rollMinor(DATA, st, ctx(), createLifeRngFor('*', 0, 0, 'street-minor'))?.id ?? null;
        };
        assert.equals(run(), run());
    });

    suite.test('主角版與武將版台詞變體', () => {
        const cart = DATA.encounters.find((e) => e.id === 'broken_cart')!;
        assert.greaterOrEqual(1, pickVariantLines(cart, null).length);
        assert.greaterOrEqual(1, pickVariantLines(cart, 'Brave').length);
        assert.equals(0, pickVariantLines(cart, 'Nope').length);
    });

    suite.test('每個地點 id 都必須存在於場景資料（三座城的 spots 聯集）', () => {
        const ids = new Set<string>();
        for (const city of ['luoyang', 'xuchang', 'jianye']) {
            const map = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', `life-city-map.${city}.json`), 'utf8'));
            for (const sp of map.spots as { id: string }[]) ids.add(sp.id);
        }
        const used = new Set<string>([...(DATA.walkableScenes ?? []), ...DATA.encounters.flatMap((e) => [...e.where.scenes])]);
        const missing = [...used].filter((id) => !ids.has(id));
        assert.equals('', missing.join(','), `不存在的場景 id：${missing.join(',')}`);
    });

    suite.test('走動場景走近才出現、店內一進門就出現', () => {
        assert.equals('near', appearModeOf(DATA, 'mkt_street'));
        assert.equals('enter', appearModeOf(DATA, 'mkt_clinic'));
    });

    return suite;
}
