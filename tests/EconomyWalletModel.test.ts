/**
 * EconomyWalletModel — 錢包與府庫純模型測試（P23-E01，PROG-2-10622）
 *
 * 驗證：必填欄位、外部注入來源與標籤、守恆斷言、原子套用、販賣分帳（1.0 與 0.8）、
 * 食物兌換糧草的數量與事件一致、provisional 參數檔讀取。
 * 測試不經 run-cli.ts 註冊（由 X02 統一註冊）；單獨執行見卡片 notes。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    applyWalletDeltas,
    balanceInState,
    buildSaleDeltas,
    convertFoodToGrain,
    resolveFoodGrainRate,
    EXTERNAL_INJECTION_LABEL,
    createEmptyWalletState,
    parseEconomyWalletParams,
    validateWalletDelta,
    WalletDelta,
} from '../assets/scripts/core/economy/EconomyWalletModel';
import { EconomySaveSlice, normalizeEconomySlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const TREASURY = { kind: 'treasury' } as const;
const personal = (id: string) => ({ kind: 'personal', generalId: id }) as const;

function entry(overrides: Partial<WalletDelta> = {}): WalletDelta {
    return {
        eventId: 'EV-1',
        account: { ...TREASURY },
        currency: 'gold',
        delta: 100,
        reason: '測試入帳',
        timestamp: 1,
        ...overrides,
    };
}

function withBalance(state: EconomySaveSlice, gold: number, grain: number): EconomySaveSlice {
    return { treasury: { gold, grain }, personalGold: state.personalGold };
}

export function createEconomyWalletModelSuite(): TestSuite {
    const suite = new TestSuite('EconomyWalletModel (錢包與府庫純模型 PROG-2-10622)');

    suite.test('必填欄位缺漏即拒絕（eventId、reason、timestamp、account、delta）', () => {
        assert.equals('missing-event-id', validateWalletDelta(entry({ eventId: '' })));
        assert.equals('missing-reason', validateWalletDelta(entry({ reason: '   ' })));
        assert.equals('missing-timestamp', validateWalletDelta(entry({ timestamp: Number.NaN })));
        assert.equals('bad-account', validateWalletDelta(entry({ account: { kind: 'nope' } as never })));
        assert.equals('bad-delta', validateWalletDelta(entry({ delta: 0 })));
        assert.equals('bad-delta', validateWalletDelta(entry({ delta: 1.5 })));
        assert.equals(null, validateWalletDelta(entry()));
    });

    suite.test('個人錢包只承載金；糧草不可落在武將帳戶', () => {
        assert.equals('personal-gold-only', validateWalletDelta(entry({ account: personal('g1'), currency: 'grain' })));
        assert.equals(null, validateWalletDelta(entry({ account: personal('g1'), currency: 'gold' })));
    });

    suite.test('外部注入只允許特產 NPC 與商業稅，且 reason 必須標明來源', () => {
        assert.equals('bad-external-source', validateWalletDelta(entry({ externalSource: 'bandit' as never })));
        assert.equals('external-label-missing', validateWalletDelta(entry({ externalSource: 'commerce-tax', reason: '收入' })));
        assert.equals(null, validateWalletDelta(entry({ externalSource: 'commerce-tax', reason: '商業稅 城內收入' })));
        assert.equals(null, validateWalletDelta(entry({ externalSource: 'specialty-npc', reason: '特產 NPC 進貨' })));
    });

    suite.test('守恆：每幣別淨額須等於外部注入總和；不平衡批次整批拒絕且狀態不變', () => {
        const funded: EconomySaveSlice = { treasury: { gold: 0, grain: 0 }, personalGold: { g1: 100, g2: 100 } };
        const balanced = applyWalletDeltas(funded, [
            entry({ externalSource: 'commerce-tax', reason: '商業稅 入帳', delta: 50 }),
            entry({ account: personal('g1'), delta: -20, reason: '扣款' }),
            entry({ account: TREASURY, delta: 20, reason: '府庫收款' }),
            entry({ account: personal('g2'), delta: -30, reason: '扣款' }),
            entry({ account: TREASURY, delta: 30, reason: '府庫收款' }),
        ]);
        assert.equals(true, balanced.ok);
        if (balanced.ok) {
            assert.equals(100, balanced.state.treasury.gold);
            assert.equals(80, balanced.state.personalGold.g1);
        }

        const unbalanced = applyWalletDeltas(funded, [
            entry({ account: personal('g1'), delta: -20, reason: '扣款' }),
            entry({ delta: 15, reason: '不明入帳' }),
        ]);
        assert.equals('conservation-broken', unbalanced.ok ? 'ok' : unbalanced.reason);
        assert.equals(0, funded.treasury.gold);
        assert.equals(100, funded.personalGold.g1);
    });

    suite.test('原子套用：中途餘額不足整批不變，輸入狀態不被修改', () => {
        const funded: EconomySaveSlice = { treasury: { gold: 10, grain: 0 }, personalGold: { g1: 5 } };
        const result = applyWalletDeltas(funded, [
            entry({ account: personal('g1'), delta: -20, reason: '扣款' }),
            entry({ account: TREASURY, delta: 20, reason: '府庫收款' }),
        ]);
        assert.equals('insufficient-balance', result.ok ? 'ok' : result.reason);
        assert.equals(10, funded.treasury.gold);
        assert.equals(5, funded.personalGold.g1);
    });

    suite.test('成功套用會產生帳本，且每筆帶完整欄位', () => {
        const funded: EconomySaveSlice = { treasury: { gold: 0, grain: 0 }, personalGold: { g1: 30 } };
        const clean = applyWalletDeltas(funded, [
            entry({ externalSource: 'specialty-npc', reason: '特產 NPC 購入', delta: 40 }),
            entry({ account: personal('g1'), delta: -10, reason: '扣款' }),
            entry({ account: TREASURY, delta: 10, reason: '府庫收款' }),
        ]);
        assert.equals(true, clean.ok);
        if (!clean.ok) return;
        assert.equals(50, clean.state.treasury.gold);
        assert.equals(20, clean.state.personalGold.g1);
        assert.equals(3, clean.ledger.length);
        for (const row of clean.ledger) {
            assert.equals(true, row.eventId.length > 0 && row.reason.length > 0 && Number.isFinite(row.timestamp));
        }
        assert.equals(0, funded.treasury.gold);
    });

    suite.test('販賣分帳：府庫 100% 賣方得 0；府庫 80% 時賣方得 20%；買方總扣款＝售價', () => {
        const full = buildSaleDeltas({ eventId: 'S-1', buyerId: 'b', sellerId: 's', price: 100, timestamp: 1, treasuryShare: 1.0, itemLabel: '絹' });
        assert.equals(true, full.ok);
        if (!full.ok) return;
        assert.equals(100, full.treasuryPart);
        assert.equals(0, full.sellerPart);

        const eighty = buildSaleDeltas({ eventId: 'S-2', buyerId: 'b', sellerId: 's', price: 100, timestamp: 1, treasuryShare: 0.8, itemLabel: '絹' });
        assert.equals(true, eighty.ok);
        if (!eighty.ok) return;
        assert.equals(80, eighty.treasuryPart);
        assert.equals(20, eighty.sellerPart);

        for (const batch of [full.batch, eighty.batch]) {
            const funded: EconomySaveSlice = { treasury: { gold: 0, grain: 0 }, personalGold: { b: 100 } };
            const applied = applyWalletDeltas(funded, batch);
            assert.equals(true, applied.ok);
            if (!applied.ok) return;
            assert.equals(0, applied.state.personalGold.b);
            assert.equals(100, applied.state.treasury.gold + (applied.state.personalGold.s ?? 0));
        }
    });

    suite.test('販賣分帳參數不合法即拒絕', () => {
        const bad = buildSaleDeltas({ eventId: 'S-3', buyerId: 'b', sellerId: 's', price: 0, timestamp: 1, treasuryShare: 1, itemLabel: '絹' });
        assert.equals(false, bad.ok);
        const badShare = buildSaleDeltas({ eventId: 'S-4', buyerId: 'b', sellerId: 's', price: 10, timestamp: 1, treasuryShare: 1.2, itemLabel: '絹' });
        assert.equals(false, badShare.ok);
    });

    suite.test('食物成品兌換糧草：糧草增量＝數量×兌換率，背包扣同數量，帳本與之一致', () => {
        const state = createEmptyWalletState();
        const conv = convertFoodToGrain({ eventId: 'F-1', product: { kind: 'food', itemId: 'rice_cake' }, count: 3, rate: 10, timestamp: 1 });
        assert.equals(true, 'batch' in conv);
        if (!('batch' in conv)) return;
        assert.equals(30, conv.grainGained);
        assert.equals(-3, conv.inventoryChange.count);
        const applied = applyWalletDeltas(state, conv.batch);
        assert.equals(true, applied.ok);
        if (!applied.ok) return;
        assert.equals(30, applied.state.treasury.grain);
        assert.equals(conv.grainGained, applied.ledger.reduce((sum, row) => sum + row.delta, 0));
    });

    suite.test('非食物成品不可兌換糧草；數量非正整數拒絕', () => {
        const notFood = convertFoodToGrain({ eventId: 'F-2', product: { kind: 'other', itemId: 'sword' }, count: 1, rate: 10, timestamp: 1 });
        assert.equals(false, 'batch' in notFood);
        const zero = convertFoodToGrain({ eventId: 'F-3', product: { kind: 'food', itemId: 'rice_cake' }, count: 0, rate: 10, timestamp: 1 });
        assert.equals(false, 'batch' in zero);
    });

    suite.test('provisional 參數檔可讀取；缺欄位或超界拒絕', () => {
        const file = path.resolve(__dirname, '../assets/resources/data/economy-wallet.provisional.json');
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.equals(true, raw.provisional === true);
        const params = parseEconomyWalletParams(raw);
        assert.equals(true, params !== null);
        assert.equals(0.8, params!.saleTreasuryShare);
        assert.equals(null, parseEconomyWalletParams({ saleTreasuryShare: 1.5, foodToGrainRatePerUnit: 10 }));
        assert.equals(null, parseEconomyWalletParams({ saleTreasuryShare: 1 }));
    });

    suite.test('舊存檔缺 economy 鍵時以預設值補齊（與既有 normalizeEconomySlice 一致）', () => {
        const normalized = normalizeEconomySlice(undefined);
        assert.equals(0, normalized.treasury.gold);
        assert.equals(0, normalized.treasury.grain);
    });

    suite.test('消耗分錄（grain-salary）：只允許府庫、負數、不得同時帶外部來源或實物', () => {
        const cons = { consumption: 'grain-salary' } as const;
        assert.equals(null, validateWalletDelta(entry({ currency: 'grain', delta: -5, ...cons })));
        assert.equals('bad-consumption', validateWalletDelta(entry({ currency: 'grain', delta: 5, ...cons })));
        assert.equals('bad-consumption', validateWalletDelta(entry({ account: personal('g1'), currency: 'gold', delta: -5, ...cons })));
        assert.equals('bad-consumption', validateWalletDelta(entry({ currency: 'grain', delta: -5, consumption: 'bogus' as never })));
        assert.equals('bad-consumption', validateWalletDelta(entry({ currency: 'grain', delta: -5, externalSource: 'commerce-tax', reason: EXTERNAL_INJECTION_LABEL['commerce-tax'], ...cons })));
    });

    suite.test('消耗守恆：單獨消耗可扣到零；不足即整批拒絕；混入非消耗的不平衡轉移仍被擋', () => {
        const state: EconomySaveSlice = { treasury: { gold: 0, grain: 10 }, personalGold: {} };
        const ok = applyWalletDeltas(state, [entry({ currency: 'grain', delta: -10, consumption: 'grain-salary' })]);
        assert.equals(true, ok.ok);
        if (ok.ok) assert.equals(0, ok.state.treasury.grain);

        const short = applyWalletDeltas(state, [entry({ currency: 'grain', delta: -11, consumption: 'grain-salary' })]);
        assert.equals(false, short.ok);
        assert.equals(10, state.treasury.grain);

        const unbalanced = applyWalletDeltas(state, [entry({ currency: 'grain', delta: -3 })]);
        assert.equals(false, unbalanced.ok);
        if (!unbalanced.ok) assert.equals('conservation-broken', unbalanced.reason);
    });

    suite.test('消耗與實物注入同批：Σdelta − Σ消耗 = Σ注入 成立即通過', () => {
        const state: EconomySaveSlice = { treasury: { gold: 0, grain: 0 }, personalGold: {} };
        const batch: WalletDelta[] = [
            entry({ eventId: 'EV-M', currency: 'grain', delta: 20, inKind: { itemId: 'rice', count: 2 }, reason: '實物換糧' }),
            entry({ eventId: 'EV-M', currency: 'grain', delta: -5, consumption: 'grain-salary', reason: '糧薪' }),
        ];
        const applied = applyWalletDeltas(state, batch);
        assert.equals(true, applied.ok);
        if (applied.ok) assert.equals(15, applied.state.treasury.grain);
    });

    suite.test('逐項兌換率（PROG-2-10923）：品目 grainValue 為正整數時採用，否則退回全域 fallback', () => {
        assert.equals(18, resolveFoodGrainRate(18, 10));
        assert.equals(10, resolveFoodGrainRate(undefined, 10));
        assert.equals(10, resolveFoodGrainRate(0, 10));
        assert.equals(10, resolveFoodGrainRate(2.5, 10));
    });

    return suite;
}
