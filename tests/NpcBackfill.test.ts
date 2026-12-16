/**
 * NpcBackfill 測試（12/03 口述 §七-4，PROG-2-10853）
 *
 * 驗證：公式遞減、人數 >= 5 歸 0、上限 3、非有限／負數輸入、設定檔解析與缺欄位丟錯。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/NpcBackfill.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import { computeNpcBackfillCount, parseNpcBackfillConfig } from '../assets/scripts/core/economy/NpcBackfill';
import rawConfig from '../assets/resources/data/npc-backfill.provisional.json';

const config = parseNpcBackfillConfig(rawConfig);

export function createNpcBackfillSuite(): TestSuite {
    const suite = new TestSuite('NpcBackfill (§七-4 NPC 補位 PROG-2-10853)');

    suite.test('設定：暫定檔可解析且標 provisional；缺欄位或型別錯誤會丟錯', () => {
        assert.isTrue(config.provisional);
        assert.equals(5, config.idealActiveHeroCount);
        assert.equals(3, config.maxNpcListings);
        assert.throws(() => parseNpcBackfillConfig({ ...rawConfig, schema: 'x' }));
        assert.throws(() => parseNpcBackfillConfig({ ...rawConfig, maxNpcListings: -1 }));
        assert.throws(() => parseNpcBackfillConfig({ schema: 'npc-backfill.v1', idealActiveHeroCount: 5 }));
    });

    suite.test('遞減：活躍武將 0～4 人依 5－人數補位（5、4、3、2、1）', () => {
        assert.equals(3, computeNpcBackfillCount(0, config));
        assert.equals(3, computeNpcBackfillCount(2, config));
        assert.equals(2, computeNpcBackfillCount(3, config));
        assert.equals(1, computeNpcBackfillCount(4, config));
    });

    suite.test('門檻：活躍武將 >= 5 人時補位歸 0（含遠超門檻）', () => {
        assert.equals(0, computeNpcBackfillCount(5, config));
        assert.equals(0, computeNpcBackfillCount(6, config));
        assert.equals(0, computeNpcBackfillCount(40, config));
    });

    suite.test('上限：補位筆數永遠不超過 maxNpcListings（3）', () => {
        const tight = parseNpcBackfillConfig({ ...rawConfig, idealActiveHeroCount: 10 });
        assert.equals(3, computeNpcBackfillCount(0, tight));
        assert.equals(3, computeNpcBackfillCount(1, tight));
        assert.equals(3, computeNpcBackfillCount(7, tight));
    });

    suite.test('輸入防呆：負數、小數、NaN、Infinity 不會產生負數或超量', () => {
        assert.equals(3, computeNpcBackfillCount(-4, config));
        assert.equals(2, computeNpcBackfillCount(3.9, config));
        assert.equals(3, computeNpcBackfillCount(Number.NaN, config));
        assert.equals(0, computeNpcBackfillCount(Number.POSITIVE_INFINITY, config));
    });

    return suite;
}

// 獨立執行入口：印出每案結果，全部通過 exit 0
if (require.main === module) {
    createNpcBackfillSuite()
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
