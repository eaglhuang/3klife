/**
 * KaimengObserverClock.test.ts — 開蒙缺人延後計時：舊存檔讀入、滿一季觸發、提早補到人清除、存讀來回。
 */

import { assert, TestSuite } from './TestRunner';
import { normalizeLineageSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { observerSlotDue, observerWaitRounds, syncDeferredClock } from '../assets/scripts/core/services/KaimengObserverClock';

export function createKaimengObserverClockSuite(): TestSuite {
    const suite = new TestSuite('KaimengObserverClock');

    suite.test('舊存檔讀入：無計時欄位時不回溯觸發，從讀檔當回合開始計', () => {
        const legacy = normalizeLineageSlice({ kaimeng: {}, familyArt: {}, kaimengByYear: {}, teachLifetime: {}, teachByYear: {} });
        assert.isTrue(legacy.kaimengDeferredSince === undefined, '舊存檔不應憑空多出欄位');
        const started = syncDeferredClock(legacy.kaimengDeferredSince, 'kid1', true, 20);
        assert.equals(20, started.kid1, '從讀檔當回合起算');
        assert.isFalse(observerSlotDue(started, 'kid1', 20), '剛開始計不觸發');
        assert.isFalse(observerSlotDue(started, 'kid1', 20 + observerWaitRounds() - 1), '未滿一季不觸發');
    });

    suite.test('滿一季觸發：延後回合數達 turnsPerSeason（讀設定）才觸發', () => {
        const map = { kid1: 10 };
        const wait = observerWaitRounds();
        assert.isTrue(wait > 0, '一季回合數須為正數（讀自 academy-growth-rules.json）');
        assert.isFalse(observerSlotDue(map, 'kid1', 10 + wait - 1), '差一回合不觸發');
        assert.isTrue(observerSlotDue(map, 'kid1', 10 + wait), '滿一季觸發');
        assert.isFalse(observerSlotDue(map, 'kid2', 10 + wait), '其他孩子不受影響');
    });

    suite.test('提早補到人：不再延後就清除該孩子的計時，且不改傳入物件', () => {
        const map = { kid1: 10, kid2: 12 };
        const cleared = syncDeferredClock(map, 'kid1', false, 30);
        assert.isTrue(cleared.kid1 === undefined, '補到人後清除');
        assert.equals(12, cleared.kid2, '其他孩子保留');
        assert.equals(10, map.kid1, '不改傳入的表');
        const again = syncDeferredClock(cleared, 'kid1', true, 31);
        assert.equals(31, again.kid1, '再次延後從新回合重算，不沿用舊起點');
    });

    suite.test('存讀來回：計時表經正規化後保留；未設定時輸出不帶此欄', () => {
        const saved = normalizeLineageSlice({ kaimengDeferredSince: { kid1: 7 } });
        const restored = normalizeLineageSlice(JSON.parse(JSON.stringify(saved)));
        assert.equals(7, restored.kaimengDeferredSince?.kid1, '來回後起點保留');
        const plain = normalizeLineageSlice({});
        assert.isFalse('kaimengDeferredSince' in plain, '未設定時不輸出該欄');
    });

    suite.test('壞值不擋讀檔：非物件、非數字、負值一律丟掉', () => {
        for (const bad of ['x', 3, null, true]) {
            const slice = normalizeLineageSlice({ kaimengDeferredSince: bad });
            assert.equals(0, Object.keys(slice.kaimengDeferredSince ?? {}).length, String(bad));
        }
        const mixed = normalizeLineageSlice({ kaimengDeferredSince: { a: 'y', b: -1, c: NaN, d: null, e: 4 } });
        assert.equals(JSON.stringify({ e: 4 }), JSON.stringify(mixed.kaimengDeferredSince), '只留合法的那筆');
    });

    return suite;
}
