// 教官兌換（1228-a）：資格＝POOL_SUPPORT 累計計數；每 200 抽換一張 SSR、可重複；重複卡傳承／學分；中斷不重複發、不吃資格。
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { ItemAuthority, StockTable } from '../assets/scripts/core/api/localserver/ItemCommands';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import { createSupportCardHandler, SUPPORT_CARD_EFFECT_KIND } from '../assets/scripts/core/api/localserver/SupportCardEffect';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import {
    exchangeSupportCard, loadSupportExchange, supportExchangeBundleId, supportExchangeCards, supportExchangeConfirm,
    supportExchangeModel, supportExchangeProgress, settlePendingSupportExchange, SUPPORT_EXCHANGE_SPENT_KEY, SUPPORT_EXCHANGE_POOL,
} from '../assets/scripts/core/gacha/SupportExchange';
import { buildRewardPools } from '../assets/scripts/shared/reward/RewardRoster';
import { supportCardItemMembers } from '../assets/scripts/core/gacha/SupportCardGachaView';
import { generalArtCandidates } from '../assets/scripts/core/systems/GeneralArtPaths';
import { supportExchangeLayout } from '../assets/scripts/ui/core/SupportExchangeLayout';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { REWARD_GRANT_LIMIT } from '../assets/scripts/shared/reward/RewardRules';
import { DEFAULT_ITEM_CONFIG, type HolderRef } from '../assets/scripts/shared/item/ItemConfig';
import { emptyItemMeta, type ItemMeta } from '../assets/scripts/shared/item/ItemRules';
import { emptyRewardMeta, type RewardMeta } from '../assets/scripts/shared/reward/RewardRules';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { normalizeSupportCards } from '../assets/scripts/shared/support/SupportCardConfig';
import { DEFAULT_SUPPORT_RULES, ITEM_SUP_CREDIT, withSupportItems } from '../assets/scripts/shared/support/SupportRules';

const read = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const cards = normalizeSupportCards(read('assets/resources/data/academy-support-cards.json'));
const rules = DEFAULT_SUPPORT_RULES;
const SIMA = 'SUP_SIMA_HUI';
const ZHENG = 'SUP_ZHENG_XUAN';
const SIMA_ITEM = 'ITEM_SUPCARD_SIMA_HUI';

class MemoryItems implements ItemAuthority {
    public stock: Record<string, number> = {};
    public itemMeta: ItemMeta = emptyItemMeta();
    public read(holder: HolderRef, container: string): StockTable | null {
        return holder.kind === 'household' && container === 'main' ? { ...this.stock } : null;
    }
    public write(_holder: HolderRef, _container: string, next: StockTable): void { this.stock = { ...next }; }
    public meta(): ItemMeta { return this.itemMeta; }
    public setMeta(meta: ItemMeta): void { this.itemMeta = meta; }
}

class MemoryReward implements RewardAuthority {
    public rewardMeta: RewardMeta = emptyRewardMeta();
    public meta(): RewardMeta { return this.rewardMeta; }
    public setMeta(meta: RewardMeta): void { this.rewardMeta = meta; }
}

function rig(pity: Record<string, number>) {
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const items = new MemoryItems();
    const reward = new MemoryReward();
    reward.rewardMeta = { ...emptyRewardMeta(), pity };
    bundle.setItemAuthority(items);
    bundle.setItemConfig(withSupportItems(DEFAULT_ITEM_CONFIG, cards, rules));
    bundle.setRewardAuthority(reward);
    const base = normalizeRewardConfig(read('assets/resources/data/reward-config.json'));
    const pools = buildRewardPools(read('assets/resources/data/gacha-reward-pools.json'), [], supportCardItemMembers(cards.cards));
    bundle.setRewardConfig({ ...base, pools: [...base.pools, ...pools] });
    bundle.registerRewardEffect(SUPPORT_CARD_EFFECT_KIND, createSupportCardHandler(() => ({ cards, rules })));
    const art = (read('assets/resources/data/instructor-card-art-map.json') as { entries: Array<{ cardId: string; generalId: string | null }> }).entries;
    const load = () => loadSupportExchange(bundle.api, cards.cards, art);
    return { api: bundle.api, items, reward, load };
}

/** 真的 GameSession＋存檔閘道（與遊戲同一條命令佇列） */
function gameRig(storage: MemoryStorageAdapter) {
    const store = new PlayerSaveService(storage);
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new ApiSaveGateway(bundle.api, store));
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    bundle.setItemConfig(withSupportItems(DEFAULT_ITEM_CONFIG, cards, rules));
    bundle.setRewardAuthority(session.rewardAuthority());
    const base = normalizeRewardConfig(read('assets/resources/data/reward-config.json'));
    const pools = buildRewardPools(read('assets/resources/data/gacha-reward-pools.json'), [], supportCardItemMembers(cards.cards));
    // filler＝拿來塞滿發放紀錄的「別的領獎」
    const filler = { ...base.bundles.find((b) => b.id === supportExchangeBundleId(SIMA))!, id: 'BUNDLE_TEST_FILLER', effects: [] };
    bundle.setRewardConfig({ ...base, bundles: [...base.bundles, filler], pools: [...base.pools, ...pools] });
    bundle.registerRewardEffect(SUPPORT_CARD_EFFECT_KIND, createSupportCardHandler(() => ({ cards, rules })));
    return { session, bundle, store };
}

export function createSupportExchangeSuite(): TestSuite {
    const suite = new TestSuite('SupportExchange (教官兌換 1228-a)');

    suite.test('可換的是 7 張 SSR，每張都有一個兌換套件', () => {
        const ssr = supportExchangeCards(cards.cards);
        assert.equals(7, ssr.length);
        const bundles = normalizeRewardConfig(read('assets/resources/data/reward-config.json')).bundles;
        const ids = bundles.map((b) => b.id).filter((id) => id.startsWith('BUNDLE_SUPPORT_EXCHANGE_'));
        assert.equals(ssr.map((c) => supportExchangeBundleId(c.cardId)).sort().join(), ids.sort().join());
    });

    suite.test('累計與還差幾次：換掉的抽數扣掉；沒有次數上限', () => {
        assert.equals('199|1', `${supportExchangeProgress(199, 0, 200).available}|${supportExchangeProgress(199, 0, 200).need}`);
        assert.equals(0, supportExchangeProgress(450, 1, 200).need);
        assert.equals(250, supportExchangeProgress(450, 1, 200).available);
        assert.equals(150, supportExchangeProgress(450, 2, 200).need);
        assert.equals(0, supportExchangeProgress(10_000, 40, 200).need);
    });

    suite.test('資格不足：鈕停用寫「再抽 N 次」，兌換被拒、什麼都不動', async () => {
        const { api, items, reward, load } = rig({ 'gacha.support.pulls': 150 });
        const model = supportExchangeModel((await load())!);
        assert.equals('150', model.total.args![0]);
        assert.isTrue(model.cards.every((c) => !c.enabled && c.button.args![0] === '50'));
        assert.equals(null, supportExchangeConfirm(rules, (await load())!, SIMA));
        const out = await exchangeSupportCard(api, SIMA);
        assert.equals('no-credit', out.ok === false ? out.reason : 'ok');
        assert.equals(0, Object.keys(items.stock).length);
        assert.equals(undefined, reward.rewardMeta.pity['gacha.support.exchanged']);
    });

    suite.test('兌換：入冊、扣 200、可以再換；重複卡傳承 +1，確認窗先說', async () => {
        const { api, items, reward, load } = rig({ 'gacha.support.pulls': 450 });
        const first = supportExchangeConfirm(rules, (await load())!, SIMA)!;
        assert.equals(1, first.lines.length);
        assert.equals('450,250', first.lines[0].args!.join());
        const one = await exchangeSupportCard(api, SIMA);
        assert.isTrue(one.ok && one.note === null);
        assert.equals(1, items.stock[SIMA_ITEM]);
        const second = supportExchangeConfirm(rules, (await load())!, SIMA)!;
        assert.equals('ui.support_exchange.dup_break', second.lines[0].key);
        assert.equals('250,50', second.lines[1].args!.join());
        const two = await exchangeSupportCard(api, SIMA);
        assert.equals('傳承 +1', two.ok ? two.note : 'fail');
        assert.equals(2, reward.rewardMeta.pity['gacha.support.exchanged']);
        assert.equals(450, reward.rewardMeta.pity['gacha.support.pulls'], '累計抽數不改寫');
        assert.equals(false, (await exchangeSupportCard(api, ZHENG)).ok);
    });

    suite.test('傳承已滿：改得學分，確認窗寫數量', async () => {
        const { api, items, load } = rig({ 'gacha.support.pulls': 2000 });
        for (let i = 0; i < 5; i++) assert.isTrue((await exchangeSupportCard(api, SIMA)).ok);
        const ask = supportExchangeConfirm(rules, (await load())!, SIMA)!;
        assert.equals('ui.support_exchange.dup_credit|60', `${ask.lines[0].key}|${ask.lines[0].args![0]}`);
        const out = await exchangeSupportCard(api, SIMA);
        assert.equals('學分 +60', out.ok ? out.note : 'fail');
        assert.equals(60, items.stock[ITEM_SUP_CREDIT]);
    });

    suite.test('發了卡但扣資格前中斷：同一張重按只補扣；改選別張也只補扣，不會一次資格拿兩張', async () => {
        for (const retry of [SIMA, ZHENG]) {
            const { api, items, reward } = rig({ 'gacha.support.pulls': 200 });
            await api.cmd('reward.claim', { bundleId: supportExchangeBundleId(SIMA), grantKey: 'support-exchange:1', source: { kind: 'shop', ref: 'support-exchange' } });
            const out = await exchangeSupportCard(api, retry);
            assert.equals('settled-previous', out.ok === false ? out.reason : 'ok', retry);
            assert.equals(1, items.stock[SIMA_ITEM]);
            assert.equals(undefined, items.stock['ITEM_SUPCARD_ZHENG_XUAN']);
            assert.equals(1, reward.rewardMeta.pity['gacha.support.exchanged']);
        }
    });

    suite.test('讀檔補扣：只補「卡已發、還沒扣」的那一筆，做過的不重扣', () => {
        const pool = (read('assets/resources/data/gacha-reward-pools.json') as { pools: Array<{ id: string; tallies: Array<{ spentKey: string }> }> })
            .pools.find((p) => p.id === SUPPORT_EXCHANGE_POOL)!;
        assert.equals(SUPPORT_EXCHANGE_SPENT_KEY, pool.tallies[0].spentKey);
        const grant = (key: string) => ({ key, kind: 'bundle' as const, refId: 'x', result: {} });
        const pending = { ...emptyRewardMeta(), grants: [grant('support-exchange:1')] };
        const once = settlePendingSupportExchange(pending);
        assert.equals(1, once.pity[SUPPORT_EXCHANGE_SPENT_KEY]);
        assert.isTrue(settlePendingSupportExchange(once) === once);
        const clean = emptyRewardMeta();
        assert.isTrue(settlePendingSupportExchange(clean) === clean);
    });

    suite.test('中斷 → 塞滿 200 筆其他領獎 → 回來：同一資格不會再發一張', async () => {
        const storage = new MemoryStorageAdapter();
        const first = gameRig(storage);
        await first.session.save();
        const meta = first.session.rewardAuthority().meta();
        first.session.rewardAuthority().setMeta({ ...meta, pity: { 'gacha.support.pulls': 200 } });
        // 只發了卡就關掉遊戲
        await first.bundle.api.cmd('reward.claim', { bundleId: supportExchangeBundleId(SIMA), grantKey: 'support-exchange:1', source: { kind: 'shop', ref: 'support-exchange' } });
        await first.session.save();

        const back = gameRig(storage);
        assert.isTrue(await back.session.load());
        assert.equals(1, back.session.rewardAuthority().meta().pity[SUPPORT_EXCHANGE_SPENT_KEY], '讀檔當下就補扣');
        for (let i = 0; i < REWARD_GRANT_LIMIT; i++) {
            await back.bundle.api.cmd('reward.claim', { bundleId: 'BUNDLE_TEST_FILLER', grantKey: `filler:${i}`, source: { kind: 'shop', ref: 'filler' } });
        }
        assert.isFalse(back.session.rewardAuthority().meta().grants.some((g) => g.key === 'support-exchange:1'), '原紀錄已被擠掉');
        const out = await exchangeSupportCard(back.bundle.api, SIMA);
        assert.equals('no-credit', out.ok === false ? out.reason : 'ok');
        const count = await back.bundle.api.query<{ count: number }>('item.count', { itemId: SIMA_ITEM });
        assert.equals(1, count.ok ? count.result.count : -1);
        // 重複發卡會變成傳承 +1、張數仍是 1，所以傳承也要驗
        const held = await back.bundle.api.query<{ limitBreak: number }>('item.instance', { itemId: SIMA_ITEM });
        assert.equals(0, held.ok ? held.result.limitBreak : -1);
    });

    suite.test('7 張卡逐張查頭像檔：缺的只有待畫名單，其他都有圖', async () => {
        const hasFile = (id: string): boolean => generalArtCandidates(id, 'avatar')
            .some((p) => fs.existsSync(path.join(__dirname, '..', 'assets/resources', `${p}.png`)));
        const { load } = rig({});
        const list = supportExchangeModel((await load())!).cards;
        assert.equals(7, list.length);
        const missing = list.filter((c) => !c.portraitId || !hasFile(c.portraitId)).map((c) => c.cardId);
        // 鄭玄、孫武由總PM 另排畫，畫面先用名字首字；畫好接上後從這裡移除
        assert.equals(['SUP_SUN_WU', 'SUP_ZHENG_XUAN'].join(), missing.sort().join());
        assert.equals('sima-hui', list.find((c) => c.cardId === 'SUP_SIMA_HUI')!.portraitId);
        assert.equals('cai-yan', list.find((c) => c.cardId === 'SUP_CAI_WENJI')!.portraitId);
        assert.isTrue(hasFile('cai-wenji'), 'cai_wenji 代號靠別名對到 cai_yan');
    });

    suite.test('版面：直版 2 欄、橫版 4 欄；卡不重疊、不出界，鈕高 ≥44，字 ≥14', () => {
        for (const [w, h, land] of [[320, 560, false], [700, 220, true]] as const) {
            const layout = supportExchangeLayout(w, h, 7, land);
            assert.equals(land ? 4 : 2, layout.columns);
            for (const c of layout.cards) {
                assert.isTrue(c.box.x - c.box.w / 2 >= -w / 2 - 1e-6 && c.box.x + c.box.w / 2 <= w / 2 + 1e-6);
                assert.isTrue(c.button.h >= 44);
                assert.isTrue(c.art.y - c.art.h / 2 >= c.name.y + c.name.h / 2 && c.art.y + c.art.h / 2 <= c.box.h / 2, '圖不壓名字、不出卡');
                assert.isTrue(c.cost.y - c.cost.h / 2 >= c.button.y + c.button.h / 2, '價格列不壓到鈕');
            }
            for (let i = layout.columns; i < 7; i++) {
                const up = layout.cards[i - layout.columns].box;
                assert.isTrue(up.y - up.h / 2 >= layout.cards[i].box.y + layout.cards[i].box.h / 2);
            }
            const last = layout.cards[6].box;
            assert.isTrue(-(last.y - last.h / 2) <= layout.contentHeight + 1e-6);
            assert.equals(24, layout.font.title);
            assert.isTrue(layout.font.name >= 16 && layout.font.rarity >= 14 && layout.font.cost >= 16);
        }
    });

    suite.test('資料層與版面層不引用 cc', () => {
        for (const rel of ['assets/scripts/core/gacha/SupportExchange.ts', 'assets/scripts/ui/core/SupportExchangeLayout.ts']) {
            assert.isFalse(/from ['"]cc['"]/.test(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')), rel);
        }
    });

    return suite;
}
