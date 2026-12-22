/**
 * LifeMarketSell.test.ts — 生活經濟循環第一刀：雜貨鋪收購庫房成品換銀兩（PROG-2-10823）
 *
 * 鎖住：收購表 JSON 與內建預設一致、壞設定回預設、報價規則、shop.sell 走權威端查價、
 * 入帳與扣庫存原子性（入帳不能入就整筆不動）、帳本 SHOP_SELL 進存檔、出售面板清單與結果。
 *
 * Unity 對照：像商店收購的 EditMode 契約測試，外加一條 PlayMode 式的「賣出→銀兩→存檔」整合。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { ItemAuthority, StockTable } from '../assets/scripts/core/api/localserver/ItemCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

import { loadMarketSellRows, marketItemNameKey, sellMarketItem } from '../assets/scripts/ui/life/LifeMarketSellController';
import {
    buildMarketSellLines, marketSellEmptyText, marketSellEmptyView, MARKET_SELL_MAX_ROWS, bandTextKey, marketSellSoldText,
} from '../assets/scripts/ui/life/LifeMarketSellPanelModel';
import { MIN_TOUCH_PX, sellEmptyGuideLayout, sellPanelLayout, touchAreaRect } from '../assets/scripts/ui/life/LifeLayoutMetrics';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import type { ShopSellPricesResult, ShopSellResult } from '../assets/scripts/shared/api/ApiCommands';
import { DEFAULT_MARKET_PRICE_CONFIG, quote } from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import type { HolderRef } from '../assets/scripts/shared/item/ItemConfig';
import { emptyItemMeta, normalizeItemMeta, type ItemMeta } from '../assets/scripts/shared/item/ItemRules';
import {
    DEFAULT_LIFE_MARKET_SELL, findSellPrice, normalizeLifeMarketSellConfig, normalizeMarketPriceConfig, sellQuote, sellUnitSilver,
} from '../assets/scripts/shared/item/LifeMarketSellRules';

const ROOT = path.join(__dirname, '..');
const BLADE = 'ITEM_SHOP_STEEL_BLADE';
const BASKET = 'ITEM_SHOP_BASKET';
/** 單價走行情 quote（預設上下文：季節 0、種子 default）；以下金額都由它推得，不寫死 */
const UNIT_BLADE = sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, BLADE) ?? -1;
const UNIT_BASKET = sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, BASKET) ?? -1;

class FakeWallet implements WalletAuthority {
    public silver = 10;
    public creditable = true;
    public balance(currency: string): number { return currency === 'silver' ? this.silver : 0; }
    public spend(): boolean { return false; }
    public snapshot(): Record<string, number> { return { silver: this.silver }; }
    public credit(currency: string, amount: number): void {
        if (!this.creditable) throw new Error('credit refused');
        if (currency === 'silver') this.silver += amount;
    }
}

class MemoryAuthority implements ItemAuthority {
    public stocks = new Map<string, Record<string, number>>([['household:home:main', {}]]);
    public itemMeta: ItemMeta = emptyItemMeta();
    public read(holder: HolderRef, container: string): StockTable | null {
        const s = this.stocks.get(`${holder.kind}:${holder.id}:${container}`);
        return s ? { ...s } : null;
    }
    public write(holder: HolderRef, container: string, next: StockTable): void { this.stocks.set(`${holder.kind}:${holder.id}:${container}`, { ...next }); }
    public meta(): ItemMeta { return this.itemMeta; }
    public setMeta(meta: ItemMeta): void { this.itemMeta = meta; }
    public stock(): Record<string, number> { return { ...(this.stocks.get('household:home:main') ?? {}) }; }
}

function rig(stock: Record<string, number> = { [BLADE]: 3, [BASKET]: 1 }) {
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const authority = new MemoryAuthority();
    authority.stocks.set('household:home:main', { ...stock });
    const wallet = new FakeWallet();
    bundle.setItemAuthority(authority);
    bundle.setWallet(wallet);
    return { api: bundle.api, bundle, authority, wallet };
}

export function createLifeMarketSellSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketSell (雜貨鋪收購庫房成品 PROG-2-10823)');

    suite.test('收購表 JSON 與內建預設完全一致（鎖定數值與幣別）', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/life-market-sell.json'), 'utf8'));
        const cfg = normalizeLifeMarketSellConfig(raw);
        assert.equals(cfg.currency, DEFAULT_LIFE_MARKET_SELL.currency);
        assert.equals(JSON.stringify(cfg.prices), JSON.stringify(DEFAULT_LIFE_MARKET_SELL.prices));
    });

    suite.test('壞設定不丟例外：非物件或幣別不對回預設；壞列丟掉、重複只留第一筆', () => {
        assert.equals(normalizeLifeMarketSellConfig(null), DEFAULT_LIFE_MARKET_SELL);
        assert.equals(normalizeLifeMarketSellConfig({ currency: 'gold', prices: [] }), DEFAULT_LIFE_MARKET_SELL);
        const cfg = normalizeLifeMarketSellConfig({
            currency: 'silver',
            prices: [{ itemId: BLADE, silver: 9 }, { itemId: BLADE, silver: 99 }, { itemId: '', silver: 5 }, { itemId: 'X', silver: 0 }, { itemId: 'Y', silver: 1.5 }],
        });
        assert.equals(cfg.prices.length, 1);
        assert.equals(findSellPrice(cfg, BLADE), 9);
    });

    suite.test('sellQuote：非正整數、不收購、數量不夠都拒絕；通過才算錢與剩餘量', () => {
        const cfg = DEFAULT_LIFE_MARKET_SELL;
        const bad = sellQuote(cfg, BLADE, 0, 3);
        assert.isTrue(!bad.ok && bad.reason === 'INVALID_QTY');
        const nope = sellQuote(cfg, 'ITEM_ADMISSION_TOKEN', 1, 3);
        assert.isTrue(!nope.ok && nope.reason === 'NOT_SELLABLE');
        const short = sellQuote(cfg, BLADE, 4, 3);
        assert.isTrue(!short.ok && short.reason === 'INSUFFICIENT');
        const ok = sellQuote(cfg, BLADE, 2, 3);
        assert.isTrue(ok.ok && ok.total === 2 * UNIT_BLADE && ok.left === 1);
        assert.equals(UNIT_BLADE, quote(24, BLADE, 0, 'default', {}, DEFAULT_MARKET_PRICE_CONFIG));
    });

    suite.test('shop.sell 走權威端查價：入銀兩、扣庫存、回應與 delta 正確', async () => {
        const { api, authority, wallet } = rig();
        const res = await api.cmd<ShopSellResult>('shop.sell', { itemId: BLADE, qty: 2 });
        assert.isTrue(!isApiFail(res));
        if (isApiFail(res)) return;
        assert.equals(res.result.silver, 2 * UNIT_BLADE);
        assert.equals(res.result.count, 1);
        assert.equals(res.result.balance, 10 + 2 * UNIT_BLADE);
        assert.equals(wallet.silver, 10 + 2 * UNIT_BLADE);
        assert.equals(authority.stock()[BLADE], 1);
        assert.isTrue(res.delta?.some((d) => d.path === '/family/silver' && d.value === 10 + 2 * UNIT_BLADE) === true);
    });

    suite.test('出售成功才通知宿主（主公小事的買賣計數）；失敗不通知', async () => {
        const { bundle, api } = rig();
        let calls = 0;
        bundle.setLordDeedHook(() => { calls += 1; });
        await api.cmd('shop.sell', { itemId: BLADE, qty: 1 });
        assert.equals(calls, 1);
        await api.cmd('shop.sell', { itemId: 'ITEM_ADMISSION_TOKEN', qty: 1 });
        assert.equals(calls, 1);
        bundle.setLordDeedHook(null);
        await api.cmd('shop.sell', { itemId: BLADE, qty: 1 });
        assert.equals(calls, 1);
    });

    suite.test('賣到歸零：庫存移除該列，帳本記下 SHOP_SELL', async () => {
        const { api, authority } = rig();
        const res = await api.cmd<ShopSellResult>('shop.sell', { itemId: BASKET, qty: 1 });
        assert.isTrue(!isApiFail(res));
        assert.isTrue(!(BASKET in authority.stock()));
        const last = authority.meta().ledger[authority.meta().ledger.length - 1];
        assert.equals(last.reason, 'SHOP_SELL');
        assert.equals(last.delta, -1);
    });

    suite.test('不收購的物品與數量不夠都整筆拒絕：庫存與銀兩都不動', async () => {
        const { api, authority, wallet } = rig({ [BLADE]: 1, ITEM_ADMISSION_TOKEN: 2 });
        const nope = await api.cmd('shop.sell', { itemId: 'ITEM_ADMISSION_TOKEN', qty: 1 });
        assert.isTrue(isApiFail(nope) && nope.errorCode === 'E311');
        const short = await api.cmd('shop.sell', { itemId: BLADE, qty: 5 });
        assert.isTrue(isApiFail(short) && short.errorCode === 'E314');
        assert.equals(authority.stock()[BLADE], 1);
        assert.equals(wallet.silver, 10);
    });

    suite.test('錢包不能入帳：整筆失敗、庫存與帳本都不動（原子）', async () => {
        const { api, authority, wallet } = rig();
        wallet.creditable = false;
        const bad = await api.cmd('shop.sell', { itemId: BLADE, qty: 1 });
        assert.isTrue(isApiFail(bad) && bad.errorCode === 'E303');
        assert.equals(authority.stock()[BLADE], 3);
        assert.equals(authority.meta().ledger.length, 0);
    });

    suite.test('存檔來回：賣出後的帳本經 JSON 往返仍在，SHOP_SELL 不遺失', async () => {
        const { api, authority } = rig();
        await api.cmd('shop.sell', { itemId: BLADE, qty: 1 });
        const back = normalizeItemMeta(JSON.parse(JSON.stringify(authority.meta())));
        const last = back.ledger[back.ledger.length - 1];
        assert.equals(last.reason, 'SHOP_SELL');
        assert.equals(last.delta, -1);
    });

    suite.test('出售面板清單：只列收購表內且持有 > 0 的物品，並帶總價與名稱 key', async () => {
        const { api } = rig({ [BLADE]: 3, [BASKET]: 1, ITEM_ADMISSION_TOKEN: 2 });
        const rows = await loadMarketSellRows(api);
        assert.equals(rows.map((r) => r.itemId).join(','), `${BASKET},${BLADE}`);
        const blade = rows.find((r) => r.itemId === BLADE);
        assert.equals(blade?.totalSilver, 3 * UNIT_BLADE);
        assert.equals(blade?.nameKey, marketItemNameKey(BLADE));
    });

    suite.test('出售面板動作：成功回銀兩與餘額；失敗回白話訊息且不丟例外', async () => {
        const { api } = rig();
        const ok = await sellMarketItem(api, BLADE, 3);
        assert.isTrue(ok.ok && ok.silver === 3 * UNIT_BLADE && ok.left === 0 && ok.balance === 10 + 3 * UNIT_BLADE);
        const again = await sellMarketItem(api, BLADE, 1);
        assert.isTrue(!again.ok && again.messageKey === 'life.market_sell.fail.insufficient');
    });

    suite.test('收購表換入壞列：負價那列被丟掉，該物品不再收購，不會付出負數銀兩', async () => {
        const { api, bundle, wallet } = rig();
        bundle.setLifeMarketSellConfig({ currency: 'silver', prices: [{ itemId: BLADE, silver: -5 }] });
        const res = await api.cmd('shop.sell', { itemId: BLADE, qty: 1 });
        assert.isTrue(isApiFail(res) && res.errorCode === 'E311');
        assert.equals(wallet.silver, 10);
    });

    suite.test('行情：shop.sell.prices 給權威單價與分級，與 sellUnitSilver 一致；換季上下文即時生效', async () => {
        const { api, bundle } = rig();
        const res = await api.cmd<ShopSellPricesResult>('shop.sell.prices', {});
        assert.isTrue(!isApiFail(res));
        if (isApiFail(res)) return;
        assert.equals(res.result.prices.length, DEFAULT_LIFE_MARKET_SELL.prices.length);
        const blade = res.result.prices.find((p) => p.itemId === BLADE);
        assert.equals(blade?.unitSilver, UNIT_BLADE);
        bundle.setMarketSellContext({ seasonIndex: 3, seed: 'other-seed' });
        const again = await api.cmd<ShopSellPricesResult>('shop.sell.prices', {});
        if (isApiFail(again)) return;
        const blade2 = again.result.prices.find((p) => p.itemId === BLADE);
        assert.equals(blade2?.unitSilver, sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, BLADE, { seasonIndex: 3, seed: 'other-seed' }));
    });

    suite.test('行情設定壞檔走預設；好檔沿用欄位', () => {
        assert.equals(normalizeMarketPriceConfig(null), DEFAULT_MARKET_PRICE_CONFIG);
        assert.equals(normalizeMarketPriceConfig({ seasonCoefficients: [] }), DEFAULT_MARKET_PRICE_CONFIG);
        const cfg = normalizeMarketPriceConfig({ seasonCoefficients: [2], fluctuationBand: 0 });
        assert.equals(cfg.seasonCoefficients.length, 1);
        assert.equals(cfg.minMultiplier, DEFAULT_MARKET_PRICE_CONFIG.minMultiplier);
    });

    suite.test('面板模型：列文字走 i18n key、持有量守門、最多六列、空清單提示', () => {
        const t = (key: string, ...args: string[]) => [key, ...args].join('|');
        const rows = [{ itemId: BLADE, nameKey: marketItemNameKey(BLADE), qty: 3, unitSilver: 24, totalSilver: 72, band: 'high' as const }];
        const lines = buildMarketSellLines(rows, t);
        assert.equals(lines.length, 1);
        assert.isTrue(lines[0].canSellOne && lines[0].canSellAll);
        assert.equals(lines[0].sellAllQty, 3);
        assert.equals(lines[0].bandText, `${bandTextKey('high')}`);
        assert.equals(lines[0].totalText, 'life.market_sell.total_line|72');
        const many = Array.from({ length: 9 }, () => rows[0]);
        assert.equals(buildMarketSellLines(many, t).length, MARKET_SELL_MAX_ROWS);
        assert.equals(marketSellEmptyText([], t), 'life.market_sell.empty');
        assert.equals(marketSellEmptyText(rows, t), '');
        assert.equals(marketSellSoldText(2, 48, t), 'life.market_sell.sold|2|48');
    });

    suite.test('空狀態引導：庫房無成品才顯示白話引導；有入口才給按鈕；版位在 812x375 與 1920x1080 都不超出卡片', () => {
        const t = (key: string) => key;
        const rows = [{ itemId: BLADE, nameKey: marketItemNameKey(BLADE), qty: 1, unitSilver: 24, totalSilver: 24, band: 'high' as const }];
        const none = marketSellEmptyView([], t, true);
        assert.isTrue(none.visible);
        assert.equals(none.text, 'life.market_sell.empty');
        assert.isTrue(none.showSkillButton);
        assert.equals(none.buttonText, 'life.market_sell.empty_btn');
        const noEntry = marketSellEmptyView([], t, false);
        assert.isFalse(noEntry.showSkillButton);
        assert.equals(noEntry.buttonText, '');
        assert.equals(noEntry.text, 'life.market_sell.empty');
        const has = marketSellEmptyView(rows, t, true);
        assert.isFalse(has.visible);
        assert.equals(has.text, '');
        assert.isFalse(has.showSkillButton);

        const inside = (r: { x: number; y: number; w: number; h: number }, W: number, H: number): boolean =>
            r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H;
        for (const [PW, PH] of [[812, 375], [1920, 1080]]) {
            const L = sellPanelLayout(PW, PH, MARKET_SELL_MAX_ROWS);
            const g = sellEmptyGuideLayout(L.cardW, L.cardH);
            assert.isTrue(inside(g.text, L.cardW, L.cardH), `文字區超出卡片 ${PW}x${PH}`);
            assert.isTrue(inside(g.btn, L.cardW, L.cardH), `按鈕超出卡片 ${PW}x${PH}`);
            const hit = touchAreaRect(g.btn);
            assert.isTrue(hit.w >= MIN_TOUCH_PX && hit.h >= MIN_TOUCH_PX, `熱區小於 ${MIN_TOUCH_PX}px ${PW}x${PH}`);
            assert.isTrue(inside(hit, L.cardW, L.cardH), `熱區超出卡片 ${PW}x${PH}`);
            // 文字與按鈕不碰標題列與腳列
            const bandLo = L.footH;
            const bandHi = L.cardH - L.titleH;
            assert.isTrue(g.text.y >= bandLo && g.text.y + g.text.h <= bandHi, `文字區壓到標題或腳列 ${PW}x${PH}`);
            assert.isTrue(g.btn.y >= bandLo && g.btn.y + g.btn.h <= bandHi, `按鈕壓到標題或腳列 ${PW}x${PH}`);
        }
    });

    suite.test('空狀態「去看生活技能」：LifeProtoScene 開出售面板時有傳 onGoSkills，並接到生活技能練習選項頁', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        const m = /private openMarketSell\(\): void \{[\s\S]*?\r?\n    \}\r?\n/.exec(src);
        assert.isTrue(!!m, '找不到 openMarketSell');
        assert.isTrue(/onGoSkills:\s*\(\)\s*=>\s*this\.openSkillPractice\(\)/.test(m![0]), 'openMarketSell 沒傳 onGoSkills');
        const n = /private openSkillPractice\(\): void \{[\s\S]*?\r?\n    \}\r?\n/.exec(src);
        assert.isTrue(!!n, '找不到 openSkillPractice');
        // 不指定 game：停在選項頁；名冊沒有可用武將時由主角補位（一定開得出面板，不會沒反應）
        assert.isTrue(/LifeSkillPracticePanel\.open\(this\.node, this\.t, \(\) => undefined, \{ generalId, storage: lifeHintStorage\(\) \}\)/.test(n![0]), '未開練習選項頁');
        assert.isTrue(n![0].includes('PROTAGONIST_PRACTICE_ID'), '名冊沒有可用武將時未由主角補位');
        assert.isTrue((n![0].match(/return;/g) ?? []).length === 1, '除了「面板已開」的防重入，不應有提前返回而沒反應的分支');
    });

    return suite;
}
