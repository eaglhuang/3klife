// @spec-source → PROG-2-12786 第 1 項：打工表年齡不明算未成年，不排酒樓、客棧、賭坊
import { assert, TestSuite } from './TestRunner';
import { GENERAL_WORK, shiftOf, type ShiftContext } from '../assets/scripts/core/life/work/GeneralShift';

const ctx = (age: number | null | undefined): ShiftContext => ({
    seasonIndex: 3, dayKey: 0, slot: 1, awayOf: () => 'none', moodOf: () => 10, ageOf: () => age,
});

/** 主副業排在成人場所（酒樓、客棧、賭坊）的武將；每人掃 60 天 × 7 時段 */
function adultVenueHits(age: number | null | undefined): string[] {
    const hits: string[] = [];
    const adult = new Set(GENERAL_WORK.adultOnlyScenes);
    for (const [id, a] of Object.entries(GENERAL_WORK.assignments)) {
        if (!a) continue;
        for (let dayKey = 0; dayKey < 60; dayKey++) {
            for (let slot = 1; slot <= 7; slot++) {
                const s = shiftOf(id, { ...ctx(age), dayKey, slot: slot as ShiftContext['slot'] });
                if (s && adult.has(s.sceneId)) hits.push(`${id}@${dayKey}/${slot}:${s.sceneId}`);
            }
        }
    }
    return hits;
}

export function createLifeWorkMinorAgeUnknownSuite(): TestSuite {
    const suite = new TestSuite('LifeWorkMinorAgeUnknown (打工表年齡不明)');

    suite.test('年齡不明（undefined／null）不排進酒樓、客棧、賭坊', () => {
        assert.equals(0, adultVenueHits(undefined).length);
        assert.equals(0, adultVenueHits(null).length);
    });

    suite.test('17 歲不排進酒樓、客棧、賭坊', () => {
        assert.equals(0, adultVenueHits(17).length);
    });

    suite.test('18 歲可以排進成人場所（門檻是 18，不是 19）', () => {
        assert.isTrue(adultVenueHits(18).length > 0);
    });

    return suite;
}
