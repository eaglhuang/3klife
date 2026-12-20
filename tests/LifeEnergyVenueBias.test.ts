/**
 * LifeEnergyVenueBias.test.ts — 街上隨機路徑依精力偏向休息場景（手感④）
 */
import { TestSuite, assert } from './TestRunner';
import { DEFAULT_LIFE_ENERGY } from '../assets/scripts/core/life/LifeEnergy';
import { pickRestBias } from '../assets/scripts/core/life/LifeEnergyVenueBias';

const KEYS = ['mkt_teahouse', 'mkt_bath', 'mkt_clinic', 'mkt_inn', 'mkt_tavern', 'mkt_pawn'];
const REST_KEYS = ['mkt_teahouse', 'mkt_bath', 'mkt_clinic', 'mkt_inn'];

/** 固定種子的線性同餘亂數，讓抽樣可重現 */
function seededRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

function restShare(level: 'ok' | 'fresh' | 'tired' | 'exhausted', n = 6000): number {
    const rng = seededRng(12345);
    let rest = 0;
    for (let i = 0; i < n; i++) {
        if (REST_KEYS.indexOf(pickRestBias(KEYS, level, rng, DEFAULT_LIFE_ENERGY)) >= 0) rest++;
    }
    return rest / n;
}

export function createLifeEnergyVenueBiasSuite(): TestSuite {
    const suite = new TestSuite('LifeEnergyVenueBias (手感④)');

    suite.test('低精力（tired）偏向休息場景：休息場景被抽中比例高於均勻', () => {
        const uniform = REST_KEYS.length / KEYS.length;
        assert.isTrue(restShare('tired') > uniform + 0.05, `tired 休息比例 ${restShare('tired')} 應高於均勻 ${uniform}`);
    });

    suite.test('極低精力（exhausted）比 tired 更偏向休息場景', () => {
        const tired = restShare('tired');
        const exhausted = restShare('exhausted');
        assert.isTrue(exhausted > tired, `exhausted ${exhausted} 應高於 tired ${tired}`);
    });

    suite.test('精力滿（fresh／ok）維持均勻隨機：與原本 floor(r*len) 結果一致', () => {
        for (const level of ['fresh', 'ok'] as const) {
            const rng = seededRng(777);
            const ref = seededRng(777);
            for (let i = 0; i < 500; i++) {
                const expect = KEYS[Math.floor(ref() * KEYS.length) % KEYS.length];
                assert.equals(expect, pickRestBias(KEYS, level, rng, DEFAULT_LIFE_ENERGY), `${level} 第 ${i} 次`);
            }
        }
    });

    suite.test('固定 rng 值：每次呼叫只取一次 rng，回傳值可重現', () => {
        let calls = 0;
        const once = () => { calls++; return 0.5; };
        const a = pickRestBias(KEYS, 'tired', once, DEFAULT_LIFE_ENERGY);
        assert.equals(1, calls, 'rng 只呼叫一次');
        assert.equals(a, pickRestBias(KEYS, 'tired', () => 0.5, DEFAULT_LIFE_ENERGY));
    });

    suite.test('keys 內無休息場景時不報錯，照常回傳候選之一', () => {
        const keys = ['mkt_tavern', 'mkt_pawn', 'mkt_smithy'];
        for (const level of ['ok', 'fresh', 'tired', 'exhausted'] as const) {
            const picked = pickRestBias(keys, level, seededRng(9), DEFAULT_LIFE_ENERGY);
            assert.isTrue(keys.indexOf(picked) >= 0, `${level} 回傳應在候選內`);
        }
    });

    return suite;
}

if (require.main === module) {
    createLifeEnergyVenueBiasSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
