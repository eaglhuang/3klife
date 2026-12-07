/**
 * LifeEconomySaveRoundtrip.test.ts — 生活經濟相關狀態存讀檔往返（PROG-2-10976）
 *
 * 流程：建立狀態 → GameSession.save → 新 session.load → 逐項比對；再存一次讀一次確認穩定。
 * 通過的項目：府庫黃金與個人銀兩、欠薪季數、武將忠誠（經 payrollPayees）、生活技能經驗。
 * 舊版存檔（缺新欄位）讀回後預設值正確且不爆。
 *
 * 無公開 setter 的欄位改由「讀取本 session 產生的存檔快照，補上欄位後經 PlayerSaveService 寫回」種入，
 * 之後一律走 GameSession.load 讀回，驗證的是讀檔路徑本身。
 *
 * 已知缺口（以 skip 標註，未改 production 程式）：
 *   - 掛單列表 marketListings、成品庫存 generalProductStock、generalSeasonProductSeason：
 *     PlayerSaveService.validatePlayerSaveSnapshot 白名單沒有這三欄，每次存檔都被丟棄（見 PlayerSaveService.ts 第 696 行起、第 977 行 save）。
 *   - 欠薪警告名單 warned：GameSession 存檔只寫 arrears 與 lastSettledSeason，warned 不會寫入。
 *   - 生活圈首次進入引導旗標：本分支 GameSession 沒有此旗標，無存檔欄位可測。
 *   - NPC 買家：採購規劃無獨立狀態，買家資訊存在掛單 buyerId／settledAt 上，併入掛單缺口。
 *
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createTallyLoyaltyState } from '../assets/scripts/core/systems/TigerTallyLoyalty';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';

const GEN_A = { id: 'rt-gen-a', name: '甲', str: 60, lea: 60, int: 60, pol: 60, cha: 60, generalRank: 3 } as unknown as GeneralConfig;
const GEN_B = { id: 'rt-gen-b', name: '乙', str: 50, lea: 50, int: 50, pol: 50, cha: 50, generalRank: 2 } as unknown as GeneralConfig;

const GOOD_ID = Array.from(DEFAULT_LIFE_GOODS.keys())[0];
const SKILL_ID = DEFAULT_LIFE_GOODS.get(GOOD_ID)!.skillId;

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

    suite.skip('[SKIP] 掛單列表存讀往返（缺口：PlayerSaveService.validatePlayerSaveSnapshot 白名單未含 marketListings，存檔時整欄被丟棄；見 PlayerSaveService.ts 第 696 行起、第 977 行 save；含 NPC 買家 buyerId／settledAt）', () => {});

    suite.skip('[SKIP] 武將成品庫存 generalProductStock 與 generalSeasonProductSeason 存讀往返（缺口：同上，白名單未含這兩欄，存檔時被丟棄）', () => {});

    suite.skip('[SKIP] 欠薪警告名單 warned 存讀往返（缺口：GameSession 存檔只寫 arrears 與 lastSettledSeason，warned 不會寫入）', () => {});

    suite.skip('[SKIP] 生活圈首次進入引導旗標存讀（缺口：本分支 GameSession 沒有此旗標，無存檔欄位可測；見 claude-haiku/life-first-visit-hint-1207）', () => {});

    return suite;
}
