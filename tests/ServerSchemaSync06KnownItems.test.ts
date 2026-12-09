/**
 * ServerSchemaSync06KnownItems — /sync/delta 經濟欄位的合法品項 id 拒收（PROG-2-10957 後續）
 *
 * 驗證重點：
 *   1. 已知品項（成品 id）的掛單與成品庫存通過
 *   2. 未知品項的掛單與成品庫存被拒收（validateSyncPatchPaths 回說明）
 *   3. 清單為空時寬鬆退回：不擋任何 patch（設定缺失不得擋掉正常存檔）
 *   4. 伺服器清單與客戶端成品表推算結果一致（漂移檢查）
 */
import { assert, TestSuite } from './TestRunner';
import { checkKnownItemIds } from '../server/schema/sync06-known-items';
import { parseKnownItemIds, KNOWN_PRODUCT_ITEM_IDS } from '../server/schema/sync06-known-items';
import { validateSyncPatchPaths } from '../server/schema/sync06-patch-whitelist';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const KNOWN = new Set<string>(['ITEM_GOOD_SMITHING', 'ITEM_GOOD_FISHING']);

export function createServerSchemaSync06KnownItemsSuite(): TestSuite {
    const suite = new TestSuite('ServerSchemaSync06KnownItems (/sync/delta 未知品項拒收)');

    suite.test('掛單：已知品項通過', () => {
        const issue = checkKnownItemIds(['marketListings', '0'], 'replace', { id: 'L1', sellerId: 'A', itemId: 'ITEM_GOOD_SMITHING', count: 2 }, KNOWN);
        assert.isTrue(issue === null, '已知品項不應被拒');
    });

    suite.test('掛單：未知品項拒收', () => {
        const issue = checkKnownItemIds(['marketListings'], 'replace', [{ id: 'L1', sellerId: 'A', itemId: 'ITEM_FAKE', count: 2 }], KNOWN);
        assert.isTrue(issue !== null, '未知品項應被拒');
    });

    suite.test('成品庫存：已知品項通過、未知品項拒收', () => {
        assert.isTrue(checkKnownItemIds(['generalProductStock', 'G1'], 'replace', { ITEM_GOOD_FISHING: 3 }, KNOWN) === null, '已知品項不應被拒');
        assert.isTrue(checkKnownItemIds(['generalProductStock', 'G1'], 'replace', { ITEM_FAKE: 3 }, KNOWN) !== null, '未知品項應被拒');
        assert.isTrue(checkKnownItemIds(['generalProductStock', 'G1', 'ITEM_FAKE'], 'add', 3, KNOWN) !== null, '單格未知品項應被拒');
        assert.isTrue(checkKnownItemIds(['generalProductStock'], 'replace', { G1: { ITEM_FAKE: 1 } }, KNOWN) !== null, '整表未知品項應被拒');
    });

    suite.test('非經濟根欄位與 remove 不受影響', () => {
        assert.isTrue(checkKnownItemIds(['roster'], 'replace', { itemId: 'ITEM_FAKE' }, KNOWN) === null, '非經濟欄位不檢查');
        assert.isTrue(checkKnownItemIds(['marketListings', '0'], 'remove', undefined, KNOWN) === null, 'remove 不檢查');
    });

    suite.test('清單為空時寬鬆退回（不擋存檔）', () => {
        assert.isTrue(parseKnownItemIds({ itemIds: [] }) === null, '空清單應回 null');
        assert.isTrue(parseKnownItemIds({}) === null, '缺欄應回 null');
        assert.isTrue(checkKnownItemIds(['marketListings'], 'replace', [{ id: 'L1', sellerId: 'A', itemId: 'ITEM_FAKE', count: 1 }], null) === null, 'null 清單應放行');
        assert.isTrue(validateSyncPatchPaths([{ op: 'replace', path: '/generalProductStock/G1', value: { ITEM_FAKE: 1 } }], null) === null, '寬鬆退回時整體放行');
    });

    suite.test('validateSyncPatchPaths 對未知品項回說明，已知品項通過', () => {
        const bad = validateSyncPatchPaths([{ op: 'replace', path: '/generalProductStock/G1', value: { ITEM_FAKE: 1 } }], KNOWN);
        assert.isTrue(bad !== null && bad.indexOf('unknown item') >= 0, '未知品項應回 400 說明');
        const ok = validateSyncPatchPaths([{ op: 'replace', path: '/generalProductStock/G1', value: { ITEM_GOOD_FISHING: 1 } }], KNOWN);
        assert.isTrue(ok === null, '已知品項應通過');
    });

    suite.test('伺服器清單與客戶端成品表推算結果一致（漂移檢查）', () => {
        const goodsPath = path.resolve(__dirname, '../assets/resources/data/market-goods-provisional.json');
        const prefixPath = path.resolve(__dirname, '../assets/resources/data/life-product-stock.provisional.json');
        const goods = JSON.parse(fs.readFileSync(goodsPath, 'utf8')) as { goods: Array<{ id: string }> };
        const prefix = (JSON.parse(fs.readFileSync(prefixPath, 'utf8')) as { itemIdPrefix: string }).itemIdPrefix;
        const expected = goods.goods.map((g) => prefix + g.id.toUpperCase()).sort();
        assert.isTrue(KNOWN_PRODUCT_ITEM_IDS !== null, '伺服器清單不應為空');
        const actual = Array.from(KNOWN_PRODUCT_ITEM_IDS as ReadonlySet<string>).sort();
        assert.equals(JSON.stringify(expected), JSON.stringify(actual), '請重新產生 sync06-known-product-item-ids.json');
    });

    suite.test('資料與表一致：產生器輸出與 sync06-known-product-item-ids.json 逐字相同', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const gen = require('../tools_node/gen-sync06-known-product-item-ids') as { buildDocument: () => unknown };
        const jsonPath = path.resolve(__dirname, '../server/schema/sync06-known-product-item-ids.json');
        const onDisk = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as { itemIds: string[] };
        assert.equals(JSON.stringify(gen.buildDocument()), JSON.stringify(JSON.parse(fs.readFileSync(jsonPath, 'utf8'))), '請執行 node tools_node/gen-sync06-known-product-item-ids.js 重新產生');
        assert.isTrue(new Set(onDisk.itemIds).size === onDisk.itemIds.length, '品項 id 不得重複');
    });

    return suite;
}
