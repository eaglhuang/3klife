/**
 * LifeGiftModel 測試（生活圈送禮：可送清單、好感算法、先扣物品再加好感）
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/LifeGiftModel.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import { buildGiftRows, giftOutcome, giftResultText, giveGift, LIFE_GIFT_ITEMS, type GiftPorts } from '../assets/scripts/ui/life/LifeGiftModel';
import type { ItemRowView } from '../assets/scripts/shared/api/ApiCommands';

const t = (key: string, ...args: string[]): string => [key, ...args].join('|');
const row = (itemId: string, quantity: number): ItemRowView => ({ itemId, quantity, kind: 'material', stackMax: null });

export function createLifeGiftModelSuite(): TestSuite {
    const suite = new TestSuite('LifeGiftModel (生活圈送禮)');

    suite.test('可送清單：只列禮物表內且數量大於 0 的物品', () => {
        const rows = buildGiftRows([row('ITEM_SHOP_TEA_LEAF', 2), row('ITEM_SHOP_BASKET', 5), row('ITEM_SHOP_SNACK_BOX', 0), row('ITEM_ADMISSION_TOKEN', 1)]);
        assert.equals(1, rows.length);
        assert.equals('ITEM_SHOP_TEA_LEAF', rows[0].itemId);
        assert.equals('life.shop_game.item.ITEM_SHOP_TEA_LEAF', rows[0].nameKey);
    });

    suite.test('好感增量：禮物表內有正的增量，表外回 null', () => {
        assert.equals(null, giftOutcome('ITEM_SHOP_BASKET', 'cao-cao'));
        for (const def of LIFE_GIFT_ITEMS) {
            const o = giftOutcome(def.itemId, 'nobody');
            assert.equals(true, o !== null && o.delta > 0);
        }
    });

    suite.test('送出：先扣物品再加好感並帶回反應句', async () => {
        const calls: string[] = [];
        const ports: GiftPorts = {
            consume: async (id) => { calls.push(`consume:${id}`); return true; },
            addAffection: (gid, d) => { calls.push(`add:${gid}:${d}`); return 10; },
            reaction: async (_g, tag, level) => `${tag}/${level}`,
        };
        const r = await giveGift(ports, 'nobody', 'ITEM_SHOP_TEA_LEAF');
        assert.equals(true, r.ok);
        assert.equals(true, calls[0].startsWith('consume:') && calls[1].startsWith('add:'));
        if (r.ok) assert.equals('tag_tea/neutral', r.line);
    });

    suite.test('扣物品失敗時不加好感', async () => {
        let added = false;
        const ports: GiftPorts = {
            consume: async () => false,
            addAffection: () => { added = true; return 0; },
            reaction: async () => null,
        };
        const r = await giveGift(ports, 'nobody', 'ITEM_SHOP_TEA_LEAF');
        assert.equals(false, r.ok);
        assert.equals(false, added);
        assert.equals('life.gift.fail.consume', giftResultText(r, t));
        const u = await giveGift(ports, 'nobody', 'ITEM_SHOP_BASKET');
        assert.equals('life.gift.fail.unknown', giftResultText(u, t));
    });

    suite.test('結果文字：沒有反應句時只顯示好感', async () => {
        const ports: GiftPorts = { consume: async () => true, addAffection: () => 7, reaction: async () => null };
        const r = await giveGift(ports, 'nobody', 'ITEM_SHOP_SILK_BOLT');
        assert.equals(true, giftResultText(r, t).startsWith('life.gift.gain|'));
    });

    return suite;
}

if (require.main === module) {
    createLifeGiftModelSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
