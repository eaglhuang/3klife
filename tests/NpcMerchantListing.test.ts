import { strict as assert } from 'node:assert';
import { planMerchantListings, npcSellerIdOf, type NpcMerchantConfig, type NpcMerchantGood } from '../assets/scripts/core/economy/NpcMerchantListing';
import { createSeededRng } from '../assets/scripts/core/economy/GeneralTradeDecision';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const config: NpcMerchantConfig = {
    minItems: 3, maxItems: 5, countPerListing: 1,
    shops: { a: ['g1', 'g2', 'g3', 'g4'], b: ['g1', 'g9'] },
};
const goods = new Map<string, NpcMerchantGood>(['g1', 'g2', 'g3', 'g4'].map((g, i) => [g, { goodId: g, itemId: `ITEM_${g}`, basePrice: 10 + i }]));
const run = (season: number, existing: readonly MarketListing[] = []) =>
    planMerchantListings({ season, config, goods, existing, rng: createSeededRng(`npc:${season}`) });

(() => {
    const out = run(1);
    const a = out.filter((l) => l.sellerId === npcSellerIdOf('a'));
    assert.ok(a.length >= 3 && a.length <= 5, `店 a 件數 ${a.length}`);
    assert.ok(a.every((l) => l.buyerId === null && l.settledAt === null && l.unitPriceGold > 0));
    assert.equal(new Set(a.map((l) => l.itemId)).size, Math.min(a.length, 4), '不重複產品');
    // 店 b 只有 g1 查得到，仍補到目標件數，且貨品都在本店表內
    const b = out.filter((l) => l.sellerId === npcSellerIdOf('b'));
    assert.ok(b.length >= 3 && b.every((l) => l.itemId === 'ITEM_g1'));
    // 同季同種子結果固定
    assert.deepEqual(run(1), out);
    // 補貨不堆積：已有 5 件未成交就不再補；成交的不算
    const full = run(2, a.map((l, i) => ({ ...l, id: `old${i}` })).concat(a.slice(0, 2).map((l, i) => ({ ...l, id: `x${i}` }))).slice(0, 5));
    assert.equal(full.filter((l) => l.sellerId === npcSellerIdOf('a')).length, 0);
    const sold = a.map((l, i) => ({ ...l, id: `s${i}`, settledAt: 1, buyerId: 'player' }));
    assert.ok(run(2, sold).filter((l) => l.sellerId === npcSellerIdOf('a')).length >= 3);
    // id 唯一
    assert.equal(new Set(out.map((l) => l.id)).size, out.length);
    console.log('NpcMerchantListing OK');
})();
