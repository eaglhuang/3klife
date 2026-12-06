/**
 * StreetPasserbyBackfill 測試（PROG-2-10884：市井路人補位接線的純邏輯）
 *
 * 驗證：路人數 → 補位數、人數達門檻不補、補位上限、負數／NaN 防呆。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/StreetPasserbyBackfill.test.ts
 * 不註冊進 tests/run-cli.ts（與 NpcBackfill 一樣由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import { parseNpcBackfillConfig } from '../assets/scripts/core/economy/NpcBackfill';
import { planPasserbyBackfill } from '../assets/scripts/ui/civilian/StreetPasserbyBackfill';
import rawConfig from '../assets/resources/data/npc-backfill.provisional.json';

const config = parseNpcBackfillConfig(rawConfig);

export function createStreetPasserbyBackfillSuite(): TestSuite {
    const suite = new TestSuite('StreetPasserbyBackfill (市井路人補位 PROG-2-10884)');

    suite.test('路人數不足門檻時，依 5－人數補位', () => {
        assert.equals(3, planPasserbyBackfill(0, config));
        assert.equals(3, planPasserbyBackfill(2, config));
        assert.equals(2, planPasserbyBackfill(3, config));
        assert.equals(1, planPasserbyBackfill(4, config));
    });

    suite.test('人數已達門檻（5 人以上）不補', () => {
        assert.equals(0, planPasserbyBackfill(5, config));
        assert.equals(0, planPasserbyBackfill(6, config));
        assert.equals(0, planPasserbyBackfill(40, config));
    });

    suite.test('補位上限跟隨設定檔 maxNpcListings', () => {
        const tight = parseNpcBackfillConfig({ ...rawConfig, maxNpcListings: 1 });
        assert.equals(1, planPasserbyBackfill(0, tight));
        assert.equals(1, planPasserbyBackfill(3, tight));
    });

    suite.test('防呆：負數與 NaN 視為 0 人，小數無條件取整數', () => {
        assert.equals(3, planPasserbyBackfill(-2, config));
        assert.equals(3, planPasserbyBackfill(Number.NaN, config));
        assert.equals(2, planPasserbyBackfill(3.9, config));
    });

    return suite;
}

// 獨立執行入口：印出每案結果，全部通過 exit 0
if (require.main === module) {
    createStreetPasserbyBackfillSuite()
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
