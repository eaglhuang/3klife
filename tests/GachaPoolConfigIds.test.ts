/**
 * GachaPoolConfigIds.test.ts — 轉蛋池設定的武將 id 防壞引用
 *
 * 規則：gacha-config.json 每個池的 candidateIds，經 SUPPORT_CARD_GENERAL_IDS 別名轉換後，
 * 一律要能在 generals.json 找到。紅顏池的支援卡 id（zhen-mi 等）是刻意保留的卡面代號，
 * 由別名表對到正式武將 id，所以這裡不能直接拿原字串比對。
 */
import { TestSuite, assert } from './TestRunner';
import { SUPPORT_CARD_GENERAL_IDS } from '../assets/scripts/core/systems/OpeningBeauty';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;
}

export function createGachaPoolConfigIdsSuite(): TestSuite {
    const suite = new TestSuite('GachaPoolConfigIds (轉蛋池武將 id 防壞引用)');

    suite.test('gacha-config 每個池的候選 id（經別名）都存在於 generals.json', () => {
        const pools = readJson<Array<{ poolId: string; candidateIds?: string[] }>>('assets/resources/data/gacha-config.json');
        const generalIds = new Set(
            readJson<Array<{ id: string }>>('assets/resources/data/generals.json').map((g) => g.id),
        );
        const missing: string[] = [];
        for (const pool of pools) {
            for (const rawId of pool.candidateIds ?? []) {
                const id = SUPPORT_CARD_GENERAL_IDS[rawId] ?? rawId;
                if (!generalIds.has(id)) missing.push(`${pool.poolId}:${rawId}`);
            }
        }
        assert.equals('', missing.join(','), '池設定不可有找不到的武將 id');
    });

    suite.test('紅顏池的支援卡別名都指向女性武將', () => {
        const generals = readJson<Array<{ id: string; gender?: string }>>('assets/resources/data/generals.json');
        for (const [cardId, generalId] of Object.entries(SUPPORT_CARD_GENERAL_IDS)) {
            const general = generals.find((g) => g.id === generalId);
            assert.isTrue(!!general, `${cardId} → ${generalId} 要存在`);
            assert.equals('女', general?.gender, `${cardId} → ${generalId} 要是女性`);
        }
    });

    return suite;
}
