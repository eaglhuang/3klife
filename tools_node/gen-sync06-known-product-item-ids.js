// @spec-source → 同步API規格書.md §3 /sync/delta；PROG-2-10964 合法品項白名單
// 由客戶端成品表推算 server/schema/sync06-known-product-item-ids.json。
// 規則與 tests/ServerSchemaSync06KnownItems.test.ts 的漂移檢查相同：
//   id = itemIdPrefix + goods[].id 轉大寫，依成品表順序去重。
// 用法：
//   node tools_node/gen-sync06-known-product-item-ids.js          重新產生 JSON
//   node tools_node/gen-sync06-known-product-item-ids.js --check  只比對，不一致 exit 1
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const GOODS_PATH = path.join(ROOT, 'assets/resources/data/market-goods-provisional.json');
const PREFIX_PATH = path.join(ROOT, 'assets/resources/data/life-product-stock.provisional.json');
const OUT_PATH = path.join(ROOT, 'server/schema/sync06-known-product-item-ids.json');

/** 純函式：由成品表與前綴算出合法品項 id 清單（與測試期望一致）。 */
function buildKnownProductItemIds(goodsDoc, prefix) {
    const seen = new Set();
    const ids = [];
    for (const g of goodsDoc.goods) {
        const id = prefix + String(g.id).toUpperCase();
        if (!seen.has(id)) {
            seen.add(id);
            ids.push(id);
        }
    }
    return ids;
}

function buildDocument() {
    const goodsDoc = JSON.parse(fs.readFileSync(GOODS_PATH, 'utf8'));
    const prefix = JSON.parse(fs.readFileSync(PREFIX_PATH, 'utf8')).itemIdPrefix;
    if (typeof prefix !== 'string' || prefix === '') throw new Error('itemIdPrefix 缺失');
    return {
        schema: 'sync06-known-product-item-ids.v1',
        source: 'assets/resources/data/market-goods-provisional.json + life-product-stock.provisional.json (itemIdPrefix + goodId 大寫)',
        itemIds: buildKnownProductItemIds(goodsDoc, prefix),
    };
}

function main() {
    const doc = buildDocument();
    const text = JSON.stringify(doc, null, 2) + '\n';
    if (process.argv.includes('--check')) {
        const current = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
        if (current !== text) {
            console.error('sync06-known-product-item-ids.json 與成品表不一致，請執行：node tools_node/gen-sync06-known-product-item-ids.js');
            process.exit(1);
        }
        console.log(`sync06-known-product-item-ids.json 與成品表一致（${doc.itemIds.length} 筆）。`);
        return;
    }
    fs.writeFileSync(OUT_PATH, text, 'utf8');
    console.log(`已重新產生 ${path.relative(ROOT, OUT_PATH)}（${doc.itemIds.length} 筆）。`);
}

if (require.main === module) main();

module.exports = { buildKnownProductItemIds, buildDocument };
