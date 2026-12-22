/**
 * StreetPersonaVenue.test.ts — 街頭武將依史實個性選場所（自主行為）
 */
import { TestSuite, assert } from './TestRunner';
import { pickPersonaVenue } from '../assets/scripts/ui/life/StreetPersonaVenue';
import type { PersonaVenueConfig } from '../assets/scripts/ui/life/StreetPersonaVenue';
import personaJson from '../assets/resources/data/life-persona-venue.json';

const CFG: PersonaVenueConfig = {
    chance: 0.4,
    default: {},
    generals: {
        zhang_fei: { mkt_tavern: 3 },
        zhuge_liang: { mkt_bookshop: 2, mkt_teahouse: 1 },
    },
};

const KEYS = ['mkt_tavern', 'mkt_bookshop', 'mkt_teahouse', 'mkt_smithy', 'mkt_inn'];

/** 固定種子的線性同餘亂數，讓抽樣可重現 */
function seededRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

export function createStreetPersonaVenueSuite(): TestSuite {
    const suite = new TestSuite('StreetPersonaVenue (史實個性選場所)');

    suite.test('無偏好的武將（default 空表）回傳 undefined，且不取用 rng', () => {
        let calls = 0;
        const rng = () => { calls++; return 0; };
        assert.equals(undefined, pickPersonaVenue('unknown_general', KEYS, rng, CFG));
        assert.equals(0, calls, '無偏好時不應消耗 rng');
    });

    suite.test('候選中沒有偏好場景時回傳 undefined', () => {
        assert.equals(undefined, pickPersonaVenue('zhang_fei', ['mkt_smithy', 'mkt_inn'], () => 0, CFG));
    });

    suite.test('candidates 為空回傳 undefined', () => {
        assert.equals(undefined, pickPersonaVenue('zhang_fei', [], () => 0, CFG));
    });

    suite.test('機率閘：rng 值 >= chance 時不採用偏好', () => {
        assert.equals(undefined, pickPersonaVenue('zhang_fei', KEYS, () => 0.4, CFG), '0.4 不小於 0.4');
        assert.equals(undefined, pickPersonaVenue('zhang_fei', KEYS, () => 0.99, CFG));
    });

    suite.test('機率閘：通過後採用偏好場景（只有一個偏好時必為該場景）', () => {
        const vals = [0.1, 0.5];
        let i = 0;
        const rng = () => vals[i++ % vals.length];
        assert.equals('mkt_tavern', pickPersonaVenue('zhang_fei', KEYS, rng, CFG));
    });

    suite.test('加權抽樣：偏好權重高者被抽中比例較高（書肆 2、茶館 1）', () => {
        const rng = seededRng(2024);
        const counts: Record<string, number> = { mkt_bookshop: 0, mkt_teahouse: 0 };
        const n = 6000;
        for (let k = 0; k < n; k++) {
            const r = pickPersonaVenue('zhuge_liang', KEYS, rng, CFG);
            if (r && r in counts) counts[r]++;
        }
        const adopted = counts.mkt_bookshop + counts.mkt_teahouse;
        assert.isTrue(adopted / n > 0.3 && adopted / n < 0.5, `採用率 ${adopted / n} 應接近 0.4`);
        assert.isTrue(counts.mkt_bookshop > counts.mkt_teahouse * 1.5, `書肆 ${counts.mkt_bookshop} 應明顯多於茶館 ${counts.mkt_teahouse}`);
    });

    suite.test('結果一定在候選內，且不會回傳被排除（非候選）的偏好場景', () => {
        const rng = seededRng(5);
        const onlyTeahouse = ['mkt_teahouse', 'mkt_smithy'];
        for (let k = 0; k < 500; k++) {
            const r = pickPersonaVenue('zhuge_liang', onlyTeahouse, rng, CFG);
            if (r !== undefined) assert.equals('mkt_teahouse', r);
        }
    });

    suite.test('權重非正或非有限值視為無偏好', () => {
        const bad: PersonaVenueConfig = { chance: 1, default: {}, generals: { x: { mkt_tavern: 0, mkt_inn: -2, mkt_smithy: NaN } } };
        assert.equals(undefined, pickPersonaVenue('x', ['mkt_tavern', 'mkt_inn', 'mkt_smithy'], () => 0.1, bad));
    });

    suite.test('chance 超出 0～1 時夾住：0 永不採用、1 必定採用', () => {
        const never: PersonaVenueConfig = { ...CFG, chance: 0 };
        const always: PersonaVenueConfig = { ...CFG, chance: 1 };
        assert.equals(undefined, pickPersonaVenue('zhang_fei', KEYS, () => 0, never));
        assert.equals('mkt_tavern', pickPersonaVenue('zhang_fei', KEYS, seededRng(3), always));
    });

    suite.test('實際資料檔：每位武將偏好權重皆為 1～3 整數，場所 id 皆為 mkt_*', () => {
        const data = personaJson as unknown as PersonaVenueConfig;
        assert.isTrue(data.chance > 0 && data.chance <= 1, 'chance 應在 (0,1]');
        for (const [gid, prefs] of Object.entries(data.generals)) {
            for (const [venue, w] of Object.entries(prefs)) {
                assert.isTrue(venue.indexOf('mkt_') === 0, `${gid} 的場所 ${venue} 應為 mkt_*`);
                assert.isTrue(Number.isInteger(w) && w >= 1 && w <= 3, `${gid}.${venue} 權重 ${w} 應為 1～3 整數`);
            }
        }
    });

    return suite;
}

if (require.main === module) {
    createStreetPersonaVenueSuite()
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
