import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { createLocalApi } from '../../../../assets/scripts/core/api/localserver/createLocalApi';
import type { ItemAuthority, StockTable } from '../../../../assets/scripts/core/api/localserver/ItemCommands';
import type { RewardAuthority } from '../../../../assets/scripts/core/api/localserver/RewardCommands';
import { createSupportCardHandler, SUPPORT_CARD_EFFECT_KIND } from '../../../../assets/scripts/core/api/localserver/SupportCardEffect';
import type { WalletAuthority } from '../../../../assets/scripts/core/api/localserver/WalletCommands';
import { gachaCostOf, parseGachaMainPools, pickPullCurrency } from '../../../../assets/scripts/core/gacha/GachaApi';
import { buildRateTableRows, formatRatePercent } from '../../../../assets/scripts/core/gacha/GachaRateTable';
import { RewardGachaPort } from '../../../../assets/scripts/core/gacha/RewardGachaPull';
import { supportCardItemMembers } from '../../../../assets/scripts/core/gacha/SupportCardGachaView';
import { GACHA_POOLS } from '../../../../assets/scripts/ui/core/GachaScreenNodes';
import { gachaApiView, tenNoteOf } from '../../../../assets/scripts/ui/core/GachaApiTexts';
import { STARTER_GACHA_WALLET } from '../../../../assets/scripts/core/services/GachaWalletRules';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { DeterministicRngSession } from '../../../../assets/scripts/shared/foundation/DeterministicRng';
import { DEFAULT_ITEM_CONFIG, type HolderRef } from '../../../../assets/scripts/shared/item/ItemConfig';
import { emptyItemMeta, type ItemMeta } from '../../../../assets/scripts/shared/item/ItemRules';
import { normalizeRewardConfig } from '../../../../assets/scripts/shared/reward/RewardConfig';
import { poolViewOf } from '../../../../assets/scripts/shared/reward/RewardDisclosure';
import { buildRewardPools, legacyPoolIdsOf } from '../../../../assets/scripts/shared/reward/RewardRoster';
import { emptyRewardMeta, rollPool, type RewardMeta } from '../../../../assets/scripts/shared/reward/RewardRules';
import { findSupportCard, normalizeSupportCards } from '../../../../assets/scripts/shared/support/SupportCardConfig';
import { DEFAULT_SUPPORT_RULES, withSupportItems } from '../../../../assets/scripts/shared/support/SupportRules';

const ROOT = process.cwd() + '/';
const read = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as unknown;
const cards = normalizeSupportCards(read('assets/resources/data/academy-support-cards.json'));
const rules = DEFAULT_SUPPORT_RULES;
const poolsRaw = read('assets/resources/data/gacha-reward-pools.json');
const pools = buildRewardPools(poolsRaw, [], supportCardItemMembers(cards.cards));
const support = pools.find((p) => p.id === 'POOL_SUPPORT')!;
const LEGACY = 'mentor-pool';

class MemoryItems implements ItemAuthority {
    public stock: Record<string, number> = {};
    public itemMeta: ItemMeta = emptyItemMeta();
    public read(holder: HolderRef, container: string): StockTable | null { return holder.kind === 'household' && container === 'main' ? { ...this.stock } : null; }
    public write(_holder: HolderRef, _container: string, next: StockTable): void { this.stock = { ...next }; }
    public meta(): ItemMeta { return this.itemMeta; }
    public setMeta(meta: ItemMeta): void { this.itemMeta = meta; }
}

class MemoryReward implements RewardAuthority {
    public rewardMeta: RewardMeta = emptyRewardMeta();
    public meta(): RewardMeta { return this.rewardMeta; }
    public setMeta(meta: RewardMeta): void { this.rewardMeta = meta; }
}

class FakeWallet implements WalletAuthority {
    public constructor(public bag: Record<string, number>) {}
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}

function rig(tickets: number, entropy = 'sup10-entropy') {
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const items = new MemoryItems();
    const reward = new MemoryReward();
    const wallet = new FakeWallet({ mentorTickets: tickets, gems: 5000, gold: 5000 });
    bundle.setWallet(wallet);
    bundle.setItemAuthority(items);
    bundle.setItemConfig(withSupportItems(DEFAULT_ITEM_CONFIG, cards, rules));
    bundle.setRewardAuthority(reward);
    bundle.setRewardConfig({ ...normalizeRewardConfig({ bundles: [] }), pools });
    bundle.setRewardHooks({ entropy: () => entropy });
    bundle.registerRewardEffect(SUPPORT_CARD_EFFECT_KIND, createSupportCardHandler(() => ({ cards, rules })));
    const port = new RewardGachaPort(bundle.api, legacyPoolIdsOf(poolsRaw), {
        resolveGeneral: () => null,
        resolveSupportCard: (id) => findSupportCard(cards, id),
    });
    return { port, items, reward, wallet };
}


import { DestinyShopController } from '../../../../assets/scripts/ui/core/DestinyShopController';
import { destinyShopCredits, pullsToNextDestinyCredit } from '../../../../assets/scripts/core/systems/DestinyShop';
import { migrateLegacyPity } from '../../../../assets/scripts/core/gacha/GachaPityMigration';

/** 與 LobbyScene._mountDestinyShop / _refreshDestinyTally 相同的接線：有 tally 用 tally，沒有退回舊保底表 */
async function shopOf(r: ReturnType<typeof rig>, book: Record<string, any>) {
    const tally = r.port.handles(LEGACY) ? await r.port.tally(LEGACY) : null;
    const shop = new DestinyShopController({
        credits: (p) => tally?.credits ?? destinyShopCredits(book[p]),
        pullsToNext: (p) => tally?.toNext ?? pullsToNextDestinyCredit(book[p]),
        exchange: async (p, id) => ({ reason: (await r.port.redeem(p, undefined, id)) ? null : 'no-credit' }),
    });
    shop.open(LEGACY, '教官池', [{ id: 'zhuge-liang', name: '諸葛亮' }]);
    return shop;
}

export function createMentorDestinySuite(): TestSuite {
    const suite = new TestSuite('教官池天命商店');
    suite.test('教官池抽滿 200 抽後，天命商店要有 1 次兌換資格', async () => {
        const r = rig(200);
        for (let i = 0; i < 20; i++) await r.port.pull({ poolId: LEGACY, count: 10, currency: 'mentorTickets', cost: 10 });
        assert.equals(0, r.wallet.bag.mentorTickets, '前提：200 張券都用掉');
        const lines = (await shopOf(r, {})).progress().lines.join(' / ');
        assert.isTrue(lines.indexOf('可兌換 1 次') >= 0, '抽了 200 抽，商店仍顯示：' + lines);
    });
    suite.test('舊存檔教官池已有 1 次資格（畫面顯示可兌換 1 次）→ 兌換要成功', async () => {
        const r = rig(0);
        const book = { [LEGACY]: { pullCount: 200, lastSsrPull: 190 } };
        r.reward.setMeta(migrateLegacyPity(book, r.reward.meta(), pools, legacyPoolIdsOf(poolsRaw)).meta);
        const lines = (await shopOf(r, book)).progress().lines.join(' / ');
        console.log('商店顯示', lines);
        assert.isTrue(await r.port.redeem(LEGACY, undefined, 'zhuge-liang'), '商店顯示「' + lines + '」但兌換被拒');
    });
    return suite;
}
