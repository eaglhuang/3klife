/**
 * AcademyFactorInheritance.test.ts — 學府結業因子傳給下一代純邏輯單元測試（已接進結業結算）
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
    inheritAcademyFactors,
    type AcademyFactorInheritanceConfig,
    type AcademyFactorInheritanceSource,
} from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';
import type { AcademyFactorRecord } from '../assets/scripts/core/systems/nurture/AcademyGraduationFactors';
import * as fs from 'fs';
import * as path from 'path';

/** 把進池機率全拉到 1、不掉星，方便驗合併規則 */
const SURE: AcademyFactorInheritanceConfig = {
    ...DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
    passChanceByStars: { '3': 1, '4': 1, '5': 1 },
    starDropChance: 0,
};

function src(sourceId: string, factors: AcademyFactorRecord[]): AcademyFactorInheritanceSource {
    return { sourceId, factors };
}

function rec(color: 'blue' | 'red' | 'green', key: string, stars: 1 | 2 | 3 | 4 | 5): AcademyFactorRecord {
    return { color, key, stars };
}

export function createAcademyFactorInheritanceSuite(): TestSuite {
    const suite = new TestSuite('AcademyFactorInheritance (結業因子傳下一代)');

    suite.test('academy-factor-inheritance.json 欄位與使用者裁定一致', () => {
        const filePath = path.resolve(__dirname, '../assets/resources/data/academy-factor-inheritance.json');
        const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        assert.equals(3, loaded.minStars);
        assert.equals(0.15, loaded.passChanceByStars['3']);
        assert.equals(0.3, loaded.passChanceByStars['4']);
        assert.equals(0.5, loaded.passChanceByStars['5']);
        assert.equals(9, loaded.stackStarCap);
        assert.equals(6, loaded.factorSlotCap);
        assert.isTrue(loaded.inheritableColors.indexOf('green') < 0, '綠因子不可傳');
    });

    suite.test('1～2 星不進池；綠因子不傳', () => {
        const r = inheritAcademyFactors(
            {
                rootSeedHex: 'root', childId: 'c1',
                sources: [src('f', [rec('blue', 'str', 2), rec('blue', 'lea', 1), rec('green', 'tac_a', 5)])],
            },
            SURE,
        );
        assert.equals(0, r.granted.length);
        assert.equals(0, r.dropped.length);
    });

    suite.test('3★以上才傳；機率 1 且不掉星時星數不變', () => {
        const r = inheritAcademyFactors(
            { rootSeedHex: 'root', childId: 'c1', sources: [src('f', [rec('blue', 'str', 4), rec('red', 'lifespan', 3)])] },
            SURE,
        );
        assert.equals(2, r.granted.length);
        assert.equals('str', r.granted[0].key);
        assert.equals(4, r.granted[0].stars);
        assert.equals('f', r.granted[0].from);
    });

    suite.test('掉 1 星：掉星機率 1 時 3★ 變 2★、1★ 下限不低於 1', () => {
        const drop: AcademyFactorInheritanceConfig = { ...SURE, starDropChance: 1 };
        const r = inheritAcademyFactors(
            { rootSeedHex: 'root', childId: 'c1', sources: [src('f', [rec('blue', 'str', 3)])] },
            drop,
        );
        assert.equals(2, r.granted[0].stars);
        const floor = inheritAcademyFactors(
            { rootSeedHex: 'root', childId: 'c1', sources: [src('f', [rec('blue', 'str', 3)])] },
            { ...drop, minStar: 3 },
        );
        assert.equals(3, floor.granted[0].stars);
    });

    suite.test('同種取最高星、不相加', () => {
        const r = inheritAcademyFactors(
            {
                rootSeedHex: 'root', childId: 'c1',
                sources: [src('f', [rec('blue', 'str', 3)]), src('m', [rec('blue', 'str', 5)])],
            },
            SURE,
        );
        assert.equals(1, r.granted.length);
        assert.equals(5, r.granted[0].stars);
        assert.equals('m', r.granted[0].from);
    });

    suite.test('子嗣已有同鍵：只在更高時升星、不佔格；上限 9', () => {
        const base = { rootSeedHex: 'root', childId: 'c1', sources: [src('f', [rec('blue', 'str', 5)])] };
        const up = inheritAcademyFactors({ ...base, existing: [{ color: 'blue', key: 'str', stars: 2 }] }, SURE);
        assert.equals(1, up.granted.length);
        assert.isTrue(up.granted[0].upgrade);
        assert.equals(5, up.granted[0].stars);
        const same = inheritAcademyFactors({ ...base, existing: [{ color: 'blue', key: 'str', stars: 7 }] }, SURE);
        assert.equals(0, same.granted.length);
        const capped = inheritAcademyFactors(
            { ...base, existing: [{ color: 'blue', key: 'str', stars: 1 }] },
            { ...SURE, stackStarCap: 4 },
        );
        assert.equals(4, capped.granted[0].stars);
    });

    suite.test('滿格丟最低星；升星不受格數影響', () => {
        const existing = [
            { color: 'blue', key: 'a', stars: 1 }, { color: 'blue', key: 'b', stars: 1 },
            { color: 'blue', key: 'c', stars: 1 }, { color: 'blue', key: 'd', stars: 1 },
            { color: 'blue', key: 'e', stars: 1 },
        ];
        const r = inheritAcademyFactors(
            {
                rootSeedHex: 'root', childId: 'c1', existing,
                sources: [src('f', [rec('blue', 'str', 3), rec('blue', 'lea', 5), rec('blue', 'a', 4)])],
            },
            SURE,
        );
        // 只剩 1 格：5★ lea 進格，3★ str 被丟；a 為升星不占格
        const keys = r.granted.map((g) => g.key).sort();
        assert.equals('a,lea', keys.join(','));
        assert.equals(1, r.dropped.length);
        assert.equals('str', r.dropped[0].key);
    });

    suite.test('同種子同結果、不同子嗣結果可不同；輸入不被改動', () => {
        const sources = [src('f', [rec('blue', 'str', 5), rec('blue', 'lea', 4), rec('red', 'lifespan', 3)])];
        const snapshot = JSON.stringify(sources);
        const a = inheritAcademyFactors({ rootSeedHex: 'root', childId: 'c1', sources });
        const b = inheritAcademyFactors({ rootSeedHex: 'root', childId: 'c1', sources });
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(snapshot, JSON.stringify(sources));
        let differs = false;
        for (let i = 0; i < 40 && !differs; i++) {
            const x = inheritAcademyFactors({ rootSeedHex: 'root', childId: `k${i}`, sources });
            differs = JSON.stringify(x) !== JSON.stringify(a);
        }
        assert.isTrue(differs, '不同子嗣應有不同擲骰結果');
    });

    suite.test('5★ 進池比例約 50%、3★ 約 15%（大量取樣）', () => {
        let five = 0;
        let three = 0;
        const n = 2000;
        for (let i = 0; i < n; i++) {
            const r = inheritAcademyFactors({
                rootSeedHex: 'root', childId: `c${i}`,
                sources: [src('f', [rec('blue', 'str', 5), rec('red', 'lifespan', 3)])],
            });
            if (r.granted.some((g) => g.key === 'str')) five++;
            if (r.granted.some((g) => g.key === 'lifespan')) three++;
        }
        assert.isTrue(Math.abs(five / n - 0.5) < 0.06, `5★ 比例 ${five / n}`);
        assert.isTrue(Math.abs(three / n - 0.15) < 0.05, `3★ 比例 ${three / n}`);
    });

    suite.test('來源缺因子（undefined）安全回空', () => {
        const r = inheritAcademyFactors({ rootSeedHex: 'root', childId: 'c1', sources: [{ sourceId: 'f', factors: undefined }] });
        assert.equals(0, r.granted.length);
    });

    suite.test('M4：滿格取捨與環境語系無關，鍵名依 codepoint 排序（大寫在小寫之前）', () => {
        const existing = [
            { color: 'blue', key: 'e1', stars: 1 }, { color: 'blue', key: 'e2', stars: 1 },
            { color: 'blue', key: 'e3', stars: 1 }, { color: 'blue', key: 'e4', stars: 1 },
            { color: 'blue', key: 'e5', stars: 1 },
        ];
        const r = inheritAcademyFactors(
            { rootSeedHex: 'root', childId: 'c1', existing, sources: [src('f', [rec('blue', 'a', 4), rec('blue', 'B', 4)])] },
            SURE,
        );
        assert.equals('B', r.granted[0].key, '同星時 codepoint 較小的 B 先留下');
        assert.equals('a', r.dropped[0].key, 'a 被丟');
    });

    suite.test('M4：擲骰種子只看色與鍵，來源因子陣列重排不改變結果', () => {
        const x = [rec('blue', 'str', 5), rec('blue', 'lea', 4), rec('red', 'lifespan', 3)];
        const y = [...x].reverse();
        for (let i = 0; i < 60; i++) {
            const a = inheritAcademyFactors({ rootSeedHex: 'root', childId: `k${i}`, sources: [src('f', x)] });
            const b = inheritAcademyFactors({ rootSeedHex: 'root', childId: `k${i}`, sources: [src('f', y)] });
            assert.equals(JSON.stringify(a), JSON.stringify(b), `重排後結果相同（子嗣 k${i}）`);
        }
    });

    suite.test('M4：超過上限的星數先夾到上限再比較，已在上限不算升星；小數星不採用', () => {
        const capped = inheritAcademyFactors(
            { rootSeedHex: 'root', childId: 'c1', sources: [src('f', [{ color: 'blue', key: 'str', stars: 12 } as unknown as AcademyFactorRecord])], existing: [{ color: 'blue', key: 'str', stars: 9 }] },
            SURE,
        );
        assert.equals(0, capped.granted.length, '已 9★ 不產生無效升星');
        const frac = inheritAcademyFactors(
            { rootSeedHex: 'root', childId: 'c1', sources: [src('f', [{ color: 'blue', key: 'str', stars: 3.5 } as unknown as AcademyFactorRecord])] },
            SURE,
        );
        assert.equals(0, frac.granted.length, '小數星視為異常資料略過');
    });

    return suite;
}
