/**
 * StreetPasserbyBackfill 測試（PROG-2-10884：市井路人補位接線的純邏輯）
 *
 * 驗證：路人數 → 補位數、人數達門檻不補、補位上限、負數／NaN 防呆。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/StreetPasserbyBackfill.test.ts
 * 不註冊進 tests/run-cli.ts（與 NpcBackfill 一樣由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import { parseNpcBackfillConfig } from '../assets/scripts/core/economy/NpcBackfill';
import {
    parseStreetPasserbyBackfillConfig,
    planPasserbyBackfill,
    planStreetPasserbyFill,
    planStreetPasserbyVisible,
    streetCrowdTarget,
} from '../assets/scripts/ui/civilian/StreetPasserbyBackfill';
import rawConfig from '../assets/resources/data/npc-backfill.provisional.json';
import rawStreetConfig from '../assets/resources/data/street-passerby-backfill.provisional.json';

const config = parseNpcBackfillConfig(rawConfig);
const crowdConfig = parseStreetPasserbyBackfillConfig(rawStreetConfig);
// 舊測試驗 day／night 目標：拿掉各時段表
const streetConfig = { ...crowdConfig, slotTargets: undefined };

export function createStreetPasserbyBackfillSuite(): TestSuite {
    const suite = new TestSuite('StreetPasserbyBackfill (市井路人補位 PROG-2-10884)');

    suite.test('各時段人潮（PROG-2-12180）：早午晚≥15 位路人且各不相同，夜深最少', () => {
        const at = (slot: number, gen = 3) => planStreetPasserbyVisible({ cityId: 'luoyang', slot, walkingGenerals: gen }, crowdConfig);
        for (const slot of [1, 2, 3, 4, 5]) assert.isTrue(at(slot) >= 15, `slot ${slot} 路人應至少 15`);
        assert.isTrue(at(3) > at(1) && at(5) > at(4), '午、傍晚人潮高於早與下午');
        assert.isTrue(at(7) < at(6) && at(6) < at(1), '夜與深夜人漸少');
        assert.equals(at(3, 3), at(3, 9), '武將數計入上限 3');
    });

    suite.test('新介面：武將多（計入上限 3）、路人已夠時補 0，不為負', () => {
        // 白天洛陽目標 10：武將 6 位走動只計 3 位，路人 6 位 → 10 - 3 - 6 = 1
        assert.equals(1, planStreetPasserbyFill({ cityId: 'luoyang', slot: 3, walkingGenerals: 6, visiblePasserby: 6 }, streetConfig));
        // 武將 9 位、路人 7 位：10 - 3 - 7 = 0
        assert.equals(0, planStreetPasserbyFill({ cityId: 'luoyang', slot: 3, walkingGenerals: 9, visiblePasserby: 7 }, streetConfig));
        // 人數超過目標：不為負
        assert.equals(0, planStreetPasserbyFill({ cityId: 'luoyang', slot: 3, walkingGenerals: 3, visiblePasserby: 20 }, streetConfig));
    });

    suite.test('新介面：武將少時補足到目標（白天與夜晚目標不同）', () => {
        // 白天洛陽 10：無武將、路人 6 → 補 4
        assert.equals(4, planStreetPasserbyFill({ cityId: 'luoyang', slot: 4, walkingGenerals: 0, visiblePasserby: 6 }, streetConfig));
        // 夜晚洛陽 5：無武將、路人 6 → 0（夜晚不補）
        assert.equals(0, planStreetPasserbyFill({ cityId: 'luoyang', slot: 6, walkingGenerals: 0, visiblePasserby: 6 }, streetConfig));
        // 夜晚洛陽 5：無武將、路人 1 → 4
        assert.equals(4, planStreetPasserbyFill({ cityId: 'luoyang', slot: 7, walkingGenerals: 0, visiblePasserby: 1 }, streetConfig));
        // 許昌白天 8 與夜晚 4：同樣 6 位路人，白天補 2、夜晚補 0
        assert.equals(2, planStreetPasserbyFill({ cityId: 'xuchang', slot: 2, walkingGenerals: 0, visiblePasserby: 6 }, streetConfig));
        assert.equals(0, planStreetPasserbyFill({ cityId: 'xuchang', slot: 1, walkingGenerals: 0, visiblePasserby: 6 }, streetConfig));
    });

    suite.test('新介面：補位上限 maxFill、負數與 NaN 防呆、未知城市回預設城', () => {
        const tight = parseStreetPasserbyBackfillConfig({ ...rawStreetConfig, maxFill: 2 });
        assert.equals(2, planStreetPasserbyFill({ cityId: 'luoyang', slot: 3, walkingGenerals: 0, visiblePasserby: 0 }, tight));
        assert.equals(10, planStreetPasserbyFill({ cityId: 'luoyang', slot: 3, walkingGenerals: 0, visiblePasserby: 0 }, streetConfig));
        assert.equals(10, planStreetPasserbyFill({ cityId: 'luoyang', slot: 3, walkingGenerals: Number.NaN, visiblePasserby: -4 }, streetConfig));
        assert.equals(streetCrowdTarget(streetConfig, 'luoyang', 3), streetCrowdTarget(streetConfig, 'no-such-city', 3));
    });

    suite.test('設定：暫定檔可解析；缺欄位或超出範圍會丟錯', () => {
        assert.isTrue(streetConfig.provisional);
        assert.throws(() => parseStreetPasserbyBackfillConfig({ ...rawStreetConfig, schema: 'x' }));
        assert.throws(() => parseStreetPasserbyBackfillConfig({ ...rawStreetConfig, daySlots: [8] }));
        assert.throws(() => parseStreetPasserbyBackfillConfig({ ...rawStreetConfig, defaultCityId: 'nope' }));
        assert.throws(() => parseStreetPasserbyBackfillConfig({ ...rawStreetConfig, maxFill: -1 }));
    });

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
