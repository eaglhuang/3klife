/**
 * LifeEconomySaveRoundtrip.test.ts — 生活經濟相關狀態存讀檔往返（PROG-2-10976）
 *
 * 依賴：本檔第一版來自 PR #3291（claude-haiku/life-save-roundtrip-1207）；
 * 本分支（claude-haiku/save-whitelist-life-1207）補上白名單與 warned 寫入後，原本 skip 的三項改為實測。
 *
 * 流程：建立狀態 → GameSession.save → 新 session.load → 逐項比對；再存一次讀一次確認穩定。
 * 通過的項目：府庫黃金與個人銀兩、欠薪季數、武將忠誠（經 payrollPayees）、生活技能經驗、
 *   掛單列表、武將成品庫存、武將季度成品入庫季、欠薪警告名單 warned。
 * 舊版存檔（缺新欄位）讀回後預設值正確且不爆。
 *
 * 無公開 setter 的欄位改由「讀取本 session 產生的存檔快照，補上欄位後經 PlayerSaveService 寫回」種入，
 * 之後一律走 GameSession.load 讀回，驗證的是讀檔路徑本身。
 *
 * 仍未覆蓋（以 skip 標註）：
 *   - 生活圈首次進入引導旗標：本分支 GameSession 沒有此旗標，無存檔欄位可測（見 claude-haiku/life-first-visit-hint-1207）。
 *   - NPC 買家：買家資訊存在掛單 buyerId／settledAt 上，已由掛單測試涵蓋（buyerId 為 null 的掛單）。
 *
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, validatePlayerSaveSnapshot, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { createTallyLoyaltyState } from '../assets/scripts/core/systems/TigerTallyLoyalty';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';

const GEN_A = { id: 'rt-gen-a', name: '甲', str: 60, lea: 60, int: 60, pol: 60, cha: 60, generalRank: 3 } as unknown as GeneralConfig;
const GEN_B = { id: 'rt-gen-b', name: '乙', str: 50, lea: 50, int: 50, pol: 50, cha: 50, generalRank: 2 } as unknown as GeneralConfig;

const GOOD_ID = Array.from(DEFAULT_LIFE_GOODS.keys())[0];
const SKILL_ID = DEFAULT_LIFE_GOODS.get(GOOD_ID)!.skillId;
const ITEM_ID = productItemIdOf(GOOD_ID, DEFAULT_PRODUCT_STOCK_CONFIG);

/** 物件比對用：鍵排序後序列化，避免鍵順序造成假失敗。 */
function canon(value: unknown): string {
    const sort = (v: unknown): unknown => {
        if (Array.isArray(v)) return v.map(sort);
        if (v !== null && typeof v === 'object') {
            return Object.keys(v as Record<string, unknown>).sort().reduce<Record<string, unknown>>((acc, k) => {
                acc[k] = sort((v as Record<string, unknown>)[k]);
                return acc;
            }, {});
        }
        return v;
    };
    return JSON.stringify(sort(value));
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...GEN_A }, { ...GEN_B }]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    return session;
}

/** 讀出目前存檔快照，補上指定欄位後寫回（無公開 setter 的欄位用此方式種入）。 */
async function seedSave(adapter: MemoryStorageAdapter, patch: Partial<PlayerSaveSnapshot>): Promise<void> {
    const raw = await new PlayerSaveService(adapter).load();
    assert.isTrue(raw !== null, '應有存檔可供種入');
    await new PlayerSaveService(adapter).save({ ...raw!, ...patch });
}

function listingFixture(id: string, overrides: Partial<MarketListing> = {}): MarketListing {
    return {
        id,
        sellerId: GEN_A.id,
        itemId: ITEM_ID,
        count: 3,
        unitPriceGold: 40,
        buyerId: null,
        createdSeason: 2,
        settledAt: null,
        ...overrides,
    };
}

export function createLifeEconomySaveRoundtripSuite(): TestSuite {
    const suite = new TestSuite('LifeEconomySaveRoundtrip (生活經濟存讀往返 PROG-2-10976)');

    suite.test('府庫黃金與個人銀兩、欠薪季數、武將忠誠、生活技能經驗：建立→存檔→讀檔→逐項相等；再存讀一次仍相等', async () => {
        const adapter = new MemoryStorageAdapter();
        const economy = { treasury: { gold: 5000, grain: 0 }, personalGold: { [GEN_A.id]: 800, [GEN_B.id]: 120 } };
        const first = makeSession(adapter);
        first.marketHost.setEconomy(economy);
        await first.save();
        await seedSave(adapter, {
            salaryLedger: { arrears: { [GEN_B.id]: 2 }, lastSettledSeason: 4 },
            lifeSkills: { [GEN_A.id]: { [SKILL_ID]: 120 } },
            tallyLoyalty: { [GEN_A.id]: createTallyLoyaltyState(40, false), [GEN_B.id]: createTallyLoyaltyState(25, false) },
        });

        const second = makeSession(adapter);
        assert.isTrue(await second.load(), '讀檔應成功');
        assert.equals(5000, second.treasuryGold as number, '府庫黃金');
        assert.equals(canon(economy), canon(second.marketHost.economy()), '府庫與個人銀兩');
        assert.equals(2, second.salaryArrearsOf(GEN_B.id), '欠薪季數');
        assert.equals(0, second.salaryArrearsOf(GEN_A.id), '無欠薪武將為 0');
        const payees = Object.fromEntries(second.payrollPayees.map((p) => [p.id, p]));
        assert.equals(40, payees[GEN_A.id].loyalty, '武將甲忠誠');
        assert.equals(25, payees[GEN_B.id].loyalty, '武將乙忠誠');
        assert.equals(2, payees[GEN_B.id].arrears, '武將乙欠薪季數（經 payrollPayees）');
        assert.equals(120, second.lifeSkills.exp(GEN_A.id, SKILL_ID), '生活技能經驗');

        // 再存一次、再讀一次：狀態不得在往返中流失或漂移
        await second.save();
        const third = makeSession(adapter);
        assert.isTrue(await third.load());
        assert.equals(canon(economy), canon(third.marketHost.economy()), '第二輪府庫與個人銀兩');
        assert.equals(2, third.salaryArrearsOf(GEN_B.id), '第二輪欠薪');
        assert.equals(120, third.lifeSkills.exp(GEN_A.id, SKILL_ID), '第二輪生活技能經驗');
    });

    suite.test('舊版存檔缺新欄位：讀回不爆，各項為預設值', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        first.marketHost.setEconomy({ treasury: { gold: 900, grain: 0 }, personalGold: { [GEN_A.id]: 10 } });
        await first.save();
        await seedSave(adapter, {
            economy: undefined,
            salaryLedger: undefined,
            lifeSkills: undefined,
            tallyLoyalty: undefined,
        });

        const legacy = makeSession(adapter);
        assert.isTrue(await legacy.load(), '舊存檔讀檔應成功');
        assert.isTrue(legacy.treasuryGold === null, '舊檔無府庫 → null');
        assert.equals(0, legacy.marketListings.length, '舊檔無掛單');
        assert.equals(0, legacy.salaryArrearsOf(GEN_B.id), '舊檔無欠薪');
        assert.isFalse(legacy.salaryWarnedOf(GEN_B.id), '舊檔無欠薪警告');
        assert.equals(0, legacy.lifeSkills.exp(GEN_A.id, SKILL_ID), '舊檔無生活技能經驗');
        const payees = Object.fromEntries(legacy.payrollPayees.map((p) => [p.id, p]));
        assert.equals(0, payees[GEN_B.id].arrears, '舊檔欠薪預設 0');
    });

    suite.test('掛單列表、武將成品庫存、季度成品入庫季：驗證器保留、GameSession 讀後再存仍在', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        await first.save();
        await seedSave(adapter, {
            marketListings: [listingFixture('rt-listing-1'), listingFixture('rt-listing-2', { count: 1, buyerId: GEN_B.id, settledAt: 3 })],
            generalProductStock: { [GEN_A.id]: { [ITEM_ID]: 5 } },
            generalSeasonProductSeason: 3,
        });
        // 驗證器層：種入的三欄寫回後不得被丟棄
        const seeded = await new PlayerSaveService(adapter).load();
        assert.equals(2, seeded?.marketListings?.length ?? 0, '驗證器保留掛單');
        assert.equals(5, seeded?.generalProductStock?.[GEN_A.id]?.[ITEM_ID] ?? 0, '驗證器保留成品庫存');
        assert.equals(3, seeded?.generalSeasonProductSeason ?? -1, '驗證器保留入庫季');

        const second = makeSession(adapter);
        assert.isTrue(await second.load(), '讀檔應成功');
        assert.equals(2, second.marketListings.length, '讀回掛單數');
        assert.equals('rt-listing-2', second.marketListings[1].id, '掛單順序與 id 保留');
        assert.equals(3, second.marketListings[1].settledAt as number, '成交季保留');

        await second.save();
        const after = await new PlayerSaveService(adapter).load();
        assert.equals(canon(seeded?.marketListings), canon(after?.marketListings), '再存後掛單一致');
        assert.equals(5, after?.generalProductStock?.[GEN_A.id]?.[ITEM_ID] ?? 0, '再存後成品庫存一致');
        assert.equals(3, after?.generalSeasonProductSeason ?? -1, '再存後入庫季一致');
    });

    suite.test('欠薪警告名單 warned：存讀往返保留，再存一次不流失', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        await first.save();
        await seedSave(adapter, { salaryLedger: { arrears: { [GEN_B.id]: 3 }, lastSettledSeason: 4, warned: [GEN_B.id] } });

        const second = makeSession(adapter);
        assert.isTrue(await second.load());
        assert.isTrue(second.salaryWarnedOf(GEN_B.id), '讀回仍為警告中');
        assert.equals(3, second.salaryArrearsOf(GEN_B.id), '欠薪季數仍為 3');

        await second.save();
        const third = makeSession(adapter);
        assert.isTrue(await third.load());
        assert.isTrue(third.salaryWarnedOf(GEN_B.id), '再存後仍為警告中');
        assert.isFalse(third.salaryWarnedOf(GEN_A.id), '未警告者不在名單');
    });

    suite.test('存檔驗證器：舊檔缺三欄可讀、型別錯誤拒收、未知欄位丟棄、壞掛單逐筆丟棄', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        await first.save();
        const base = (await new PlayerSaveService(adapter).load())! as unknown as Record<string, unknown>;

        const legacy = { ...base };
        delete legacy.marketListings;
        delete legacy.generalProductStock;
        delete legacy.generalSeasonProductSeason;
        const legacyOut = validatePlayerSaveSnapshot(legacy);
        assert.isTrue(legacyOut.marketListings === undefined, '舊檔缺掛單欄 → 不寫出');
        assert.isTrue(legacyOut.generalProductStock === undefined, '舊檔缺庫存欄 → 不寫出');
        assert.isTrue(legacyOut.generalSeasonProductSeason === undefined, '舊檔缺入庫季欄 → 不寫出');

        const withUnknown = validatePlayerSaveSnapshot({ ...base, notARealField: 'x', marketListings: [listingFixture('ok-1'), { id: 'no-seller' }] });
        assert.isFalse('notARealField' in withUnknown, '未知欄位仍丟棄');
        assert.equals(1, withUnknown.marketListings?.length ?? 0, '缺賣家的掛單逐筆丟棄，其餘保留');

        assert.isTrue(validatePlayerSaveSnapshot({ ...base, marketListings: 'not-array' }).marketListings === undefined, '掛單非陣列改用預設（不寫出）');
        assert.isTrue(validatePlayerSaveSnapshot({ ...base, generalProductStock: [] }).generalProductStock === undefined, '庫存非物件改用預設（不寫出）');
        assert.isTrue(validatePlayerSaveSnapshot({ ...base, generalSeasonProductSeason: -1 }).generalSeasonProductSeason === undefined, '入庫季為負改用預設（不寫出）');
        assert.isTrue(validatePlayerSaveSnapshot({ ...base, generalSeasonProductSeason: 2.5 }).generalSeasonProductSeason === undefined, '入庫季非整數改用預設（不寫出）');
        assert.doesNotThrow(() => validatePlayerSaveSnapshot({ ...base, generalSeasonProductSeason: null }), 'null 視同未入庫');
    });

    suite.test('[SKIP] 生活圈首次進入引導旗標存讀（缺口：本分支 GameSession 沒有此旗標，無存檔欄位可測；見 claude-haiku/life-first-visit-hint-1207）', () => {});

    return suite;
}
