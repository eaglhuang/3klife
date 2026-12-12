/**
 * AcademyOriginTalent.test.ts — 學府出身開局天賦（純邏輯）單元測試與 sim36 評級偏移驗收
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    ACADEMY_ORIGIN_TALENT_CONFIG,
    applyOriginTalent,
    getOriginTalent,
    type AcademyOriginTalentConfig,
} from '../assets/scripts/core/systems/nurture/AcademyOriginTalent';
import { academyGradeOf, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { SIM36_BOND_ARMS, SIM36_STRATEGIES, runSim36, sim36CalibrationStarts } from './AcademyFullRunSim36.test';

const BASE: Record<AcademyStatKey, number> = { str: 50, lea: 50, int: 50, pol: 50, cha: 50 };
const ORIGINS = ['biological', 'orphan', 'reborn'];
const SIM_GAMES = 256;

function sRatePct(origin: string | null): number {
    const starts = sim36CalibrationStarts();
    let s = 0;
    for (let i = 0; i < SIM_GAMES; i++) {
        const bond = SIM36_BOND_ARMS[i % SIM36_BOND_ARMS.length];
        const strategy = SIM36_STRATEGIES[Math.floor(i / SIM36_BOND_ARMS.length) % SIM36_STRATEGIES.length];
        const start = origin ? applyOriginTalent(starts[i % starts.length], origin).stats : starts[i % starts.length];
        const r = runSim36(`sim36-ab-${i}`, bond, strategy, start, { full: true, cohort: i % 6 });
        if (academyGradeOf(r.finalStats, midtermMissRatingDeduction(r.midtermMissed)) === 'S') s++;
    }
    return (s / SIM_GAMES) * 100;
}

export function createAcademyOriginTalentSuite(): TestSuite {
    const suite = new TestSuite('AcademyOriginTalent (出身開局天賦)');

    suite.test('三種出身各有不同天賦，開局五維合計變化不超過上限', () => {
        const seen = new Set<string>();
        for (const o of ORIGINS) {
            const r = applyOriginTalent(BASE, o);
            assert.equals(o, r.originId);
            const total = ACADEMY_STAT_KEYS.reduce((a, k) => a + (r.stats[k] - BASE[k]), 0);
            assert.isTrue(total > 0 && total <= ACADEMY_ORIGIN_TALENT_CONFIG.maxTotalStatDelta, `${o} 合計 ${total}`);
            seen.add(JSON.stringify(r.stats));
        }
        assert.equals(3, seen.size);
    });

    suite.test('缺值或無法辨識的出身：原樣回傳複本、零加成', () => {
        for (const o of [null, undefined, '', 'unknown', 5, '__proto__', 'toString']) {
            const r = applyOriginTalent(BASE, o);
            assert.isTrue(r.originId === null);
            assert.equals(JSON.stringify(BASE), JSON.stringify(r.stats));
            assert.isFalse(r.stats === BASE);
            assert.equals(0, r.perks.factorPassPctBonus + r.perks.legacyBurstPctBonus + r.perks.skillHintCount);
        }
    });

    suite.test('不改傳入物件；數值夾在 0～上限', () => {
        const frozen = Object.freeze({ ...BASE });
        applyOriginTalent(frozen, 'biological');
        const hi = applyOriginTalent({ str: ACADEMY_STAT_CAP, lea: ACADEMY_STAT_CAP, int: 0, pol: 0, cha: 0 }, 'orphan');
        assert.equals(0, hi.stats.int);
        assert.equals(ACADEMY_STAT_CAP, applyOriginTalent({ ...BASE, str: ACADEMY_STAT_CAP }, 'biological').stats.str);
    });

    suite.test('關閉旗標時一律無天賦', () => {
        const off: AcademyOriginTalentConfig = { ...ACADEMY_ORIGIN_TALENT_CONFIG, enabled: false };
        assert.isTrue(getOriginTalent('biological', off) === null);
        assert.equals(JSON.stringify(BASE), JSON.stringify(applyOriginTalent(BASE, 'orphan', off).stats));
    });

    suite.test('perks 不超過 perkCaps；各出身 perks 不同', () => {
        const caps = ACADEMY_ORIGIN_TALENT_CONFIG.perkCaps;
        for (const o of ORIGINS) {
            const p = applyOriginTalent(BASE, o).perks;
            assert.isTrue(p.factorPassPctBonus <= caps.factorPassPctBonus && p.legacyBurstPctBonus <= caps.legacyBurstPctBonus && p.skillHintCount <= caps.skillHintCount);
        }
        assert.equals(3, applyOriginTalent(BASE, 'biological').perks.factorPassPctBonus);
        assert.equals(5, applyOriginTalent(BASE, 'orphan').perks.legacyBurstPctBonus);
        assert.equals(1, applyOriginTalent(BASE, 'reborn').perks.skillHintCount);
    });

    suite.test('JSON 可讀、四語系文案鍵齊全且 en／ja 不超過中文 1.8 倍', () => {
        const root = path.resolve(__dirname, '../assets/resources');
        const loaded = JSON.parse(fs.readFileSync(path.join(root, 'data/academy-origin-talents.json'), 'utf8')) as AcademyOriginTalentConfig;
        assert.equals(JSON.stringify(loaded), JSON.stringify(ACADEMY_ORIGIN_TALENT_CONFIG));
        const width = (s: string): number => [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
        const part = (loc: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(root, `i18n/parts/ACADORIGIN.${loc}.json`), 'utf8'));
        const zh = part('zh-TW');
        for (const loc of ['zh-CN', 'en', 'ja']) {
            const t = part(loc);
            for (const o of ORIGINS) {
                for (const key of [loaded.origins[o].nameKey, loaded.origins[o].descKey]) {
                    assert.isTrue(typeof zh[key] === 'string' && typeof t[key] === 'string', `${loc} 缺 ${key}`);
                    assert.isTrue(width(t[key]) <= width(zh[key]) * 1.8, `${loc} ${key} 過長`);
                    if (loc === 'ja') assert.isTrue([...t[key]].length <= [...zh[key]].length * 1.8, `ja ${key} 字數過長`);
                }
            }
        }
        const idx = JSON.parse(fs.readFileSync(path.join(root, 'i18n/parts/index.json'), 'utf8')) as { parts: string[] };
        assert.isTrue(idx.parts.indexOf('ACADORIGIN') >= 0);
    });

    suite.test('sim36 驗收：任一出身天賦讓一般玩家拿 S 的比例偏移不超過 3 點', () => {
        const base = sRatePct(null);
        for (const o of ORIGINS) {
            const diff = sRatePct(o) - base;
            assert.isTrue(Math.abs(diff) <= 3, `${o} S 比例偏移 ${diff.toFixed(2)} 點（基準 ${base.toFixed(2)}%）`);
        }
    });

    suite.test('執行期強制 maxTotalStatDelta；perkCaps 缺值不給加成', () => {
        const cfg = { ...ACADEMY_ORIGIN_TALENT_CONFIG, maxTotalStatDelta: 1 } as typeof ACADEMY_ORIGIN_TALENT_CONFIG;
        const r = applyOriginTalent(BASE, 'biological', cfg);
        const total = ACADEMY_STAT_KEYS.reduce((a, k) => a + (r.stats[k] - BASE[k]), 0);
        assert.equals(1, total);
        const noCaps = { ...ACADEMY_ORIGIN_TALENT_CONFIG, perkCaps: undefined } as unknown as typeof ACADEMY_ORIGIN_TALENT_CONFIG;
        const r2 = applyOriginTalent(BASE, 'orphan', noCaps);
        assert.equals(0, r2.perks.factorPassPctBonus + r2.perks.legacyBurstPctBonus + r2.perks.skillHintCount);
    });

    suite.test('負向加成夾到 0（孤兒 int -1，起點 int 為 0）', () => {
        const r = applyOriginTalent({ ...BASE, int: 0 }, 'orphan');
        assert.equals(0, r.stats.int);
    });

    return suite;
}
