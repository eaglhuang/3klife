/**
 * PayrollGiftE2E.test.ts — 欠薪送禮真實背包路徑整合測試（PROG-2-11036，承接 PROG-2-10998）
 *
 * 不啟動 Cocos：GameSession + createLocalApi + PlayerSaveService(MemoryStorageAdapter) 真實接線，
 * 驗證 giftPayrollRelief 經 item.count／item.consume 扣府庫庫房成品後的狀態：
 *  1. 扣一件庫存、忠誠增加量符合 PayrollGiftRule（單價÷50 夾 1～5）。
 *  2. 同季重送被拒，庫存與忠誠都不變。
 *  3. 庫存不足被拒，忠誠不變、紀錄不寫。
 *  4. 存檔→讀檔後 payrollGiftLog 仍在，同季仍被拒。
 *  5. 舊存檔（沒有 payrollGiftLog 欄位）可正常讀回，且可送禮。
 *
 * 欠薪狀態：GameSession 的欠薪帳（_salaryLedger）只能由季末發薪寫入，測試以私有欄位注入
 * 「該武將欠薪 2 季」，之後一切（庫存、扣貨、忠誠、存讀檔）都走真實路徑。
 */
import { assert, TestSuite } from './TestRunner';
import { TapGuard } from '../assets/scripts/core/systems/TapGuardCore';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { DEFAULT_PAYROLL_GIFT_CONFIG, giftLoyaltyOf } from '../assets/scripts/core/economy/PayrollGiftRule';

const GOOD_ID = 'good_smithing'; // basePrice 45 → 忠誠 round(45/50)=1，夾在 1～5
const GEN_ID = 'gen_arrears';
const ITEM_ID = productItemIdOf(GOOD_ID, DEFAULT_PRODUCT_STOCK_CONFIG);

class FakeWallet implements WalletAuthority {
    public gold = 100;
    public balance(currency: string): number { return currency === 'gold' ? this.gold : 0; }
    public spend(): boolean { return false; }
    public snapshot(): Record<string, number> { return { gold: this.gold }; }
    public credit(currency: string, amount: number): void { if (currency === 'gold') this.gold += amount; }
}

const GENERAL = {
    id: GEN_ID,
    name: '欠薪武將',
    age: 30,
    gender: 'M',
    fate: { choice: 'accept' },
    str: 50, lea: 50, int: 50, pol: 50, cha: 50,
    vitality: 100, maxVitality: 100,
    generalRank: 1,
} as unknown as GeneralConfig;

interface Rig { session: GameSession; bundle: ReturnType<typeof createLocalApi>; }

/** 與 LobbyScene 相同的接法：item.* 命令走共通 API，存檔走同一個 PlayerSaveService。 */
function makeRig(store: PlayerSaveService): Rig {
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...GENERAL }]));
    session.setSaveService(store);
    session.setRandomSource(() => 0.4);
    bundle.setWallet(new FakeWallet());
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    return { session, bundle };
}

/** 注入「欠薪 2 季」：只在測試中使用，之後的扣貨與忠誠都走真實路徑。 */
function injectArrears(session: GameSession): void {
    (session as unknown as { _salaryLedger: { arrears: Record<string, number>; lastSettledSeason: number | null; warned: string[] } })._salaryLedger = {
        arrears: { [GEN_ID]: 2 },
        lastSettledSeason: 0,
        warned: [],
    };
}

function loyaltyOf(session: GameSession): number {
    const p = session.payrollPayees.find((x) => x.id === GEN_ID);
    if (!p) throw new Error('欠薪武將不在 payrollPayees');
    return p.loyalty;
}

async function grantStock(rig: Rig, count: number): Promise<void> {
    const res = await rig.bundle.api.cmd('item.grant', { itemId: ITEM_ID, qty: count, source: 'REWARD' });
    if (res.ok === false) throw new Error(`item.grant 失敗：${JSON.stringify(res)}`);
}

export function createPayrollGiftE2ESuite(): TestSuite {
    const suite = new TestSuite('PayrollGiftE2E (欠薪送禮真實背包路徑 PROG-2-11036)');

    suite.test('前置：府庫成品 id 與 PayrollGiftRule 一致，且該成品有單價', () => {
        const good = DEFAULT_LIFE_GOODS.get(GOOD_ID);
        assert.isTrue(good !== undefined, '成品 good_smithing 需存在');
        assert.equals(giftLoyaltyOf(good!.basePrice, DEFAULT_PAYROLL_GIFT_CONFIG), 1);
    });

    suite.test('double tap: unguarded consumes two goods, guarded consumes one', async () => {
        const run = async (guard: TapGuard | null): Promise<number> => {
            const store = new PlayerSaveService(new MemoryStorageAdapter());
            const rig = makeRig(store);
            rig.session.startNewGame(7);
            injectArrears(rig.session);
            await grantStock(rig, 3);
            const gift = () => rig.session.giftPayrollRelief(GEN_ID, GOOD_ID);
            const tapOnce = () => (guard ? guard.runExclusive(gift) : gift());
            await Promise.all([tapOnce(), tapOnce()]);
            return rig.session.itemCount(ITEM_ID);
        };
        assert.equals(1, await run(null), 'without a guard both in-flight gifts are charged');
        assert.equals(2, await run(new TapGuard()), 'guarded handler charges once');
    });

    suite.test('(1) 送一件：庫存扣一、忠誠增量等於 PayrollGiftRule，府庫黃金不動', async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const rig = makeRig(store);
        rig.session.startNewGame(7);
        injectArrears(rig.session);
        await grantStock(rig, 2);
        const loyaltyBefore = loyaltyOf(rig.session);
        const goldBefore = rig.session.treasuryGold;

        const plan = await rig.session.giftPayrollRelief(GEN_ID, GOOD_ID);

        assert.isTrue(plan.ok === true, `送禮應成功，實得 ${JSON.stringify(plan)}`);
        assert.equals(1, rig.session.itemCount(ITEM_ID), '庫存應從 2 扣到 1');
        const expectedDelta = giftLoyaltyOf(DEFAULT_LIFE_GOODS.get(GOOD_ID)!.basePrice, DEFAULT_PAYROLL_GIFT_CONFIG);
        assert.equals(loyaltyBefore + expectedDelta, loyaltyOf(rig.session), '忠誠增量應等於 PayrollGiftRule 計算值');
        assert.equals(goldBefore, rig.session.treasuryGold, '送禮不動府庫黃金');
        assert.equals(rig.session.payrollGiftLog[GEN_ID], rig.session.gameTime.totalSeasonsElapsed, '紀錄應寫入本季');
    });

    suite.test('(2) 同季重送被拒：庫存與忠誠都不變', async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const rig = makeRig(store);
        rig.session.startNewGame(7);
        injectArrears(rig.session);
        await grantStock(rig, 2);
        const first = await rig.session.giftPayrollRelief(GEN_ID, GOOD_ID);
        assert.isTrue(first.ok === true, '第一次應成功');
        const stockAfterFirst = rig.session.itemCount(ITEM_ID);
        const loyaltyAfterFirst = loyaltyOf(rig.session);

        const second = await rig.session.giftPayrollRelief(GEN_ID, GOOD_ID);

        assert.isTrue(second.ok === false && second.reason === 'already-gifted', `同季重送應為 already-gifted，實得 ${JSON.stringify(second)}`);
        assert.equals(stockAfterFirst, rig.session.itemCount(ITEM_ID), '被拒時庫存不變');
        assert.equals(loyaltyAfterFirst, loyaltyOf(rig.session), '被拒時忠誠不變');
    });

    suite.test('(3) 庫存不足被拒：忠誠不變、紀錄不寫', async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const rig = makeRig(store);
        rig.session.startNewGame(7);
        injectArrears(rig.session);
        const loyaltyBefore = loyaltyOf(rig.session);

        const plan = await rig.session.giftPayrollRelief(GEN_ID, GOOD_ID);

        assert.isTrue(plan.ok === false && plan.reason === 'no-stock', `零庫存應為 no-stock，實得 ${JSON.stringify(plan)}`);
        assert.equals(0, rig.session.itemCount(ITEM_ID));
        assert.equals(loyaltyBefore, loyaltyOf(rig.session), '被拒時忠誠不變');
        assert.isTrue(rig.session.payrollGiftLog[GEN_ID] === undefined, '被拒時不寫送禮紀錄');
    });

    suite.test('(4) 存檔→讀檔後 payrollGiftLog 仍在，同季仍被拒', async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const rig = makeRig(store);
        rig.session.startNewGame(7);
        injectArrears(rig.session);
        await grantStock(rig, 2);
        const first = await rig.session.giftPayrollRelief(GEN_ID, GOOD_ID);
        assert.isTrue(first.ok === true, '送禮應成功');
        const season = rig.session.gameTime.totalSeasonsElapsed;
        await rig.session.save();

        const restoredRig = makeRig(store);
        const loaded = await restoredRig.session.load();
        assert.isTrue(loaded, '讀檔應成功');
        assert.equals(season, restoredRig.session.payrollGiftLog[GEN_ID], '讀檔後送禮紀錄仍在');
        assert.equals(1, restoredRig.session.itemCount(ITEM_ID), '讀檔後庫存仍為 1');

        const again = await restoredRig.session.giftPayrollRelief(GEN_ID, GOOD_ID);
        assert.isTrue(again.ok === false && again.reason === 'already-gifted', `讀檔後同季仍應被拒，實得 ${JSON.stringify(again)}`);
        assert.equals(1, restoredRig.session.itemCount(ITEM_ID), '被拒時庫存不變');
    });

    suite.test('(5) 舊存檔缺 payrollGiftLog 欄位可正常讀回，且可送禮', async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const seedRig = makeRig(store);
        seedRig.session.startNewGame(7);
        injectArrears(seedRig.session);
        await grantStock(seedRig, 1);
        await seedRig.session.save();
        // 從未送禮的存檔本來就不寫該欄位（createSnapshot 僅在非空時寫入），此即舊存檔情境
        const raw = await store.load();
        assert.isTrue(raw !== null, '應有存檔');
        assert.isTrue(!('payrollGiftLog' in (raw as object)), '未送禮的存檔不應含 payrollGiftLog 欄位');

        const restoredRig = makeRig(store);
        const loaded = await restoredRig.session.load();
        assert.isTrue(loaded, '舊存檔讀檔應成功');
        assert.equals(0, Object.keys(restoredRig.session.payrollGiftLog).length, '缺欄位應讀回空紀錄');
        assert.equals(1, restoredRig.session.itemCount(ITEM_ID), '庫存應保留');
        const plan = await restoredRig.session.giftPayrollRelief(GEN_ID, GOOD_ID);
        assert.isTrue(plan.ok === true, `舊存檔應可送禮，實得 ${JSON.stringify(plan)}`);
    });

    return suite;
}
