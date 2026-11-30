import * as fs from 'fs';
import * as path from 'path';
import {
    DEFAULT_LINEAGE_RATING_CONFIG,
    evaluateLineageRating,
    parseLineageRatingConfig,
} from '../assets/scripts/core/systems/LineageRating';
import { TestSuite, assert } from './TestRunner';

export function createLineageRatingSuite(): TestSuite {
    const suite = new TestSuite('LineageRating');

    suite.test('門檻 S 30／A 20／B 10，其餘為 C（邊界含等號）', () => {
        const cfg = DEFAULT_LINEAGE_RATING_CONFIG;
        const grade = (stars: number) => evaluateLineageRating({ factorStarSum: stars, compatTotal: 0, bondLevel: 0, teacherEpBonus: 0 }, cfg).grade;
        assert.equals(grade(30), 'S');
        assert.equals(grade(29.99), 'A');
        assert.equals(grade(20), 'A');
        assert.equals(grade(19.99), 'B');
        assert.equals(grade(10), 'B');
        assert.equals(grade(9.99), 'C');
        assert.equals(grade(0), 'C');
    });

    suite.test('總分為因子星數＋相性＋羈絆＋名師加成，breakdown 可核對', () => {
        const r = evaluateLineageRating({ factorStarSum: 10, compatTotal: 0.1, bondLevel: 3, teacherEpBonus: 0.02 });
        assert.equals(r.breakdown.factorStars, 10);
        assert.equals(r.breakdown.compatPoints, 5);
        assert.equals(r.breakdown.bondPoints, 3);
        assert.equals(r.breakdown.teacherPoints, 2);
        assert.equals(r.score, 20);
        assert.equals(r.grade, 'A');
    });

    suite.test('相性符號對應 §9 預覽門檻，負相性拉低總分', () => {
        assert.equals(evaluateLineageRating({ factorStarSum: 0, compatTotal: 0.08, bondLevel: 0, teacherEpBonus: 0 }).compatSymbol, '◎');
        assert.equals(evaluateLineageRating({ factorStarSum: 0, compatTotal: 0.03, bondLevel: 0, teacherEpBonus: 0 }).compatSymbol, '○');
        assert.equals(evaluateLineageRating({ factorStarSum: 0, compatTotal: 0, bondLevel: 0, teacherEpBonus: 0 }).compatSymbol, '△');
        assert.equals(evaluateLineageRating({ factorStarSum: 0, compatTotal: -0.05, bondLevel: 0, teacherEpBonus: 0 }).compatSymbol, '×');
        // 相性負值會拉低總分
        assert.equals(evaluateLineageRating({ factorStarSum: 12, compatTotal: -0.1, bondLevel: 0, teacherEpBonus: 0 }).score, 7);
    });

    suite.test('羈絆等級上限 maxLevel 截斷；負值與非有限數視為 0', () => {
        const cfg = DEFAULT_LINEAGE_RATING_CONFIG;
        assert.equals(evaluateLineageRating({ factorStarSum: 0, compatTotal: 0, bondLevel: 99, teacherEpBonus: 0 }, cfg).breakdown.bondPoints, cfg.bond.maxLevel);
        const bad = evaluateLineageRating({ factorStarSum: -5, compatTotal: NaN, bondLevel: -1, teacherEpBonus: Infinity });
        assert.equals(bad.score, 0);
        assert.equals(bad.grade, 'C');
    });

    suite.test('預設設定與 data/lineage-rating.json 一致，且缺欄位 fail-fast', () => {
        const jsonPath = path.join(__dirname, '..', 'assets', 'resources', 'data', 'lineage-rating.json');
        const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        assert.equals(JSON.stringify(parseLineageRatingConfig(raw)), JSON.stringify(DEFAULT_LINEAGE_RATING_CONFIG));
        assert.throws(() => parseLineageRatingConfig({ ...raw, thresholds: { S: 10, A: 20, B: 5 } }));
        assert.throws(() => parseLineageRatingConfig({ ...raw, bond: undefined }));
        assert.throws(() => parseLineageRatingConfig(null));
    });

    return suite;
}
