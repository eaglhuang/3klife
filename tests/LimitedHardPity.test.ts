/**
 * 單機限定池 SSR 天井（開關預設關）：關時逐抽相同；開時第 50 抽必出；舊存檔超過 50 的第一抽必出。
 */
import { assert, TestSuite } from './TestRunner';
import { drawGeneralOnce, type GachaPityState } from '../assets/scripts/core/systems/GachaDraw';
import { limitedHardPityEnabled } from '../assets/scripts/core/gacha/GachaRewardFlag';

const POOL = { ssrUp: ['u'], ssrOther: ['s1', 's2'], srUp: [], srOther: ['a', 'b'], rOther: ['r1', 'r2', 'r3'] };

function lcg(seed: number): () => number {
    let state = seed >>> 0;
    return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

function run(n: number, hardAt: number | undefined, seed = 7, start: GachaPityState = { pullCount: 0, lastSsrPull: 0 }) {
    const rng = lcg(seed);
    let pity = start; let gap = 0; let maxGap = 0;
    const items: string[] = [];
    for (let i = 0; i < n; i++) {
        const d = drawGeneralOnce(POOL, pity, rng, undefined, undefined, hardAt);
        pity = d.nextPity; items.push(d.item as string); gap++;
        if (d.rarity === 'SSR') { maxGap = Math.max(maxGap, gap); gap = 0; }
    }
    return { items, maxGap, pity };
}

export function createLimitedHardPitySuite(): TestSuite {
    const suite = new TestSuite('LimitedHardPity（單機限定池天井，預設關）');
    suite.test('旗標預設關，預覽模式且 limitedPity=1 才開', () => {
        for (const s of [undefined, '', '?gachaReward=1', '?limitedPity=0', '?limitedPity=11']) assert.isFalse(limitedHardPityEnabled(true, s), String(s));
        assert.isTrue(limitedHardPityEnabled(true, '?limitedPity=1'));
    });
    suite.test('公開版（非預覽）網址帶什麼都開不了', () => {
        for (const s of ['?limitedPity=1', '?previewMode=1&limitedPity=1', '?a=1&limitedPity=1']) assert.isFalse(limitedHardPityEnabled(false, s), s);
    });
    suite.test('關：同亂數種子逐抽與原呼叫完全相同', () => {
        const rngA = lcg(11); const rngB = lcg(11);
        let a: GachaPityState = { pullCount: 0, lastSsrPull: 0 }; let b = a;
        for (let i = 0; i < 2000; i++) {
            const x = drawGeneralOnce(POOL, a, rngA);
            const y = drawGeneralOnce(POOL, b, rngB, undefined, undefined, undefined);
            assert.equals(x.item, y.item, `第 ${i + 1} 抽`);
            a = x.nextPity; b = y.nextPity;
        }
    });
    suite.test('開：任兩張 SSR 之間最多 50 抽', () => {
        assert.isTrue(run(100000, 50).maxGap <= 50);
        assert.isTrue(run(100000, undefined).maxGap > 50);
    });
    suite.test('舊存檔已 120 抽沒出：開了之後第一抽必出 SSR，之後重新起算', () => {
        const r = run(1, 50, 3, { pullCount: 120, lastSsrPull: 0 });
        assert.isTrue(['u', 's1', 's2'].includes(r.items[0]));
        assert.equals(121, r.pity.lastSsrPull);
    });
    return suite;
}
