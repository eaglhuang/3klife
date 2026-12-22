/**
 * 生活經濟落差第 6、7 項測試（PROG-2-10849）
 *
 * 驗證：市場成交分帳入府庫（八成府庫／兩成賣家，守恆、餘額不足與參數拒絕）、
 * 清貧共苦效率係數（發薪不足進入 -10%、發足解除、參數檔讀取），
 * 並以季末發薪實際產生的 hardTimes 旗標串接清貧效果。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createEmptyWalletState, parseEconomyWalletParams } from '../assets/scripts/core/economy/EconomyWalletModel';
import { settleMarketSale } from '../assets/scripts/core/economy/MarketSaleSettlement';
import { parsePoorShareParams, resolvePoorShare } from '../assets/scripts/core/economy/PoorShareEffect';
import { runSeasonPayroll } from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { EconomySaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');

function readJson(file: string): unknown {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
}

function totalGold(state: EconomySaveSlice): number {
    return state.treasury.gold + Object.values(state.personalGold).reduce((a, b) => a + b, 0);
}

function stateWith(treasuryGold: number, personalGold: Record<string, number>): EconomySaveSlice {
    return { treasury: { gold: treasuryGold, grain: 0 }, personalGold: { ...personalGold } };
}

export function createLifeSplitPovertySuite(): TestSuite {
    const suite = new TestSuite('LifeSplitPoverty (成交分帳入府庫＋清貧共苦 PROG-2-10849)');

    suite.test('成交分帳：參數檔 5% 交易稅先扣（回收，不入帳）；其餘 95% 府庫八成、賣家兩成，買方扣足，金總量守恆（扣稅部分計為回收）', () => {
        const params = parseEconomyWalletParams(readJson('economy-wallet.provisional.json'));
        assert.equals(true, params !== null);
        if (!params) return;
        const before = stateWith(0, { buyer: 100 });
        const result = settleMarketSale(before, params, {
            eventId: 'SALE-1', buyerId: 'buyer', sellerId: 'seller', price: 100, timestamp: 1, itemLabel: '絹',
        });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        // 算法：稅 = round(100 × 5%) = 5（回收，不入任何帳戶）；淨額 95 → 府庫 round(95 × 0.8) = 76，賣家 19
        assert.equals(5, result.taxPart);
        assert.equals(76, result.treasuryPart);
        assert.equals(19, result.sellerPart);
        assert.equals(76, result.state.treasury.gold);  // 府庫入帳 76＋稅 5，稅再由回收扣除
        assert.equals(19, result.state.personalGold.seller);
        assert.equals(0, result.state.personalGold.buyer);
        // 守恆：買方付出的 100 = 府庫 76 + 賣家 19 + 回收稅 5
        assert.equals(totalGold(before), totalGold(result.state) + result.taxPart);
        assert.equals(true, result.ledger.length >= 2);
    });

    suite.test('成交分帳：買方餘額不足即拒絕，狀態不變', () => {
        const params = parseEconomyWalletParams(readJson('economy-wallet.provisional.json'));
        if (!params) throw new Error('params fixture failed');
        const before = stateWith(5, { buyer: 50 });
        const result = settleMarketSale(before, params, {
            eventId: 'SALE-2', buyerId: 'buyer', sellerId: 'seller', price: 100, timestamp: 1, itemLabel: '絹',
        });
        assert.equals(false, result.ok);
        if (!result.ok) assert.equals('insufficient-balance', result.reason);
        assert.equals(5, before.treasury.gold);
        assert.equals(50, before.personalGold.buyer);
    });

    suite.test('成交分帳：分成比例 1.0 全入府庫、賣家不入帳；比例越界或買賣同人拒絕', () => {
        const full = settleMarketSale(stateWith(0, { b: 30 }), { saleTreasuryShare: 1, foodToGrainRatePerUnit: 10 }, {
            eventId: 'SALE-3', buyerId: 'b', sellerId: 's', price: 30, timestamp: 1, itemLabel: '絹',
        });
        assert.equals(true, full.ok);
        if (full.ok) {
            assert.equals(30, full.state.treasury.gold);
            assert.equals(undefined, full.state.personalGold.s);
        }

        const overShare = settleMarketSale(stateWith(0, { b: 30 }), { saleTreasuryShare: 1.2, foodToGrainRatePerUnit: 10 }, {
            eventId: 'SALE-4', buyerId: 'b', sellerId: 's', price: 30, timestamp: 1, itemLabel: '絹',
        });
        assert.equals(false, overShare.ok);

        const self = settleMarketSale(stateWith(0, { b: 30 }), { saleTreasuryShare: 0.8, foodToGrainRatePerUnit: 10 }, {
            eventId: 'SALE-5', buyerId: 'b', sellerId: 'b', price: 30, timestamp: 1, itemLabel: '絹',
        });
        assert.equals(false, self.ok);
    });

    suite.test('清貧係數：參數檔讀取 -10%；非法參數拒絕', () => {
        const params = parsePoorShareParams(readJson('poor-share.provisional.json'));
        assert.equals(0.1, params ? params.efficiencyPenalty : -1);
        assert.equals(null, parsePoorShareParams({ efficiencyPenalty: 1 }));
        assert.equals(null, parsePoorShareParams({ efficiencyPenalty: -0.1 }));
        assert.equals(null, parsePoorShareParams({}));
        assert.equals(null, parsePoorShareParams(null));
    });

    suite.test('清貧係數：府庫不足發薪（hardTimes）效率 0.9；發足則為 1 並解除', () => {
        const params = { efficiencyPenalty: 0.1 };
        const poor = resolvePoorShare({ hardTimes: true }, params);
        assert.equals(true, poor.active);
        assert.equals(0.9, poor.coefficient);
        const recovered = resolvePoorShare({ hardTimes: false }, params);
        assert.equals(false, recovered.active);
        assert.equals(1, recovered.coefficient);
    });

    suite.test('清貧係數：與季末發薪串接——府庫黃金不足即清貧，補足後下一季解除', () => {
        const params = { unpaidLoyaltyPenalty: 2, reliefGiftLoyalty: 3 };
        const short = runSeasonPayroll({
            eventId: 'PAY-1', season: 1, timestamp: 1,
            state: stateWith(10, {}), foodToGrainRate: 10, food: [], marketBatches: [],
            roster: [
                { generalId: 'g1', salaryGold: 10 },
                { generalId: 'g2', salaryGold: 10 },
            ],
            params,
        });
        assert.equals(true, short.ok);
        if (short.ok) {
            assert.equals(true, short.flags.hardTimes);
            assert.equals(0.9, resolvePoorShare(short.flags, { efficiencyPenalty: 0.1 }).coefficient);
        }

        const paid = runSeasonPayroll({
            eventId: 'PAY-2', season: 2, timestamp: 2,
            state: stateWith(100, {}), foodToGrainRate: 10, food: [], marketBatches: [],
            roster: [{ generalId: 'g1', salaryGold: 10 }],
            params,
        });
        assert.equals(true, paid.ok);
        if (paid.ok) {
            assert.equals(false, resolvePoorShare(paid.flags, { efficiencyPenalty: 0.1 }).active);
        }
        assert.equals(true, createEmptyWalletState().treasury.gold === 0);
    });

    return suite;
}
