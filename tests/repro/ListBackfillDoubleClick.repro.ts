/**
 * 【量測用，全綠＝記錄現況】一按即買、買完列表往上遞補：同一個位置隔一下再按，買到下一項。
 * 真的：AcademyGraduationController.buyRow（戰法商店）、LifeListingBoardPanel.buy＋GameSession.buyMarketListing、TapGuard。
 * 假的：戰法候選、授予、掛單、府庫。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../../assets/scripts/core/economy/LifeProductStock';
import { ServiceLoader } from '../../assets/scripts/core/managers/ServiceLoader';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { AcademyGraduationController } from '../../assets/scripts/ui/core/AcademyGraduationController';
import { LifeListingBoardPanel } from '../../assets/scripts/ui/life/cocos/LifeListingBoardPanel';
import { createKnowledgeLedger, earnKnowledge } from '../../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { ACADEMY_TACTIC_TIER_TABLE } from '../../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** 依時間點按同一顆鈕；每一下等前一下做完（實機上列表已重畫） */
async function taps(times: number[], act: () => Promise<unknown>): Promise<void> {
    let t = 1_000_000;
    const guard = new TapGuard({ now: () => t });
    const node = { name: 'row0' };
    for (const at of times) { t = 1_000_000 + at; if (guard.accept(node)) await act(); }
}

async function graduation(times: number[], only?: 'small' | 'medium') {
    const all = Object.entries(ACADEMY_TACTIC_TIER_TABLE.tiers as Record<string, any>)
        .filter(([id]) => !ACADEMY_TACTIC_TIER_TABLE.secretTacticIds.includes(id))
        .filter(([, tier]) => !only || tier === only)
        .map(([id, tier]) => ({ id, tier, hintLevel: 0 }));
    const bought: string[] = [];
    const ledger = earnKnowledge(createKnowledgeLedger(), 'course', 1000, {}).ledger;
    const ctrl: any = Object.create(AcademyGraduationController.prototype);
    Object.assign(ctrl, {
        _deps: {
            shop: { candidates: () => all, grantTactic: async (_g: string, id: string) => { bought.push(id); return true; }, saveLedger: async () => undefined },
            view: () => ({ lookup: (k: string) => k }), toast: () => undefined,
        },
        _ledger: ledger, _learned: [], _purchases: 0, _spent: 0, _rowIds: [], _buying: false, _generalId: 'g', _actives: {}, _host: null,
        _setTexts: () => undefined, refreshPage: () => undefined,
    });
    ctrl._refreshShop();
    await taps(times, () => ctrl.buyRow(0));
    return { bought, spent: 1000 - ctrl._ledger.balance };
}

async function listing(times: number[]) {
    const item = productItemIdOf('good_smithing', DEFAULT_PRODUCT_STOCK_CONFIG);
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setWallet({ balance: () => 0, spend: () => false, snapshot: () => ({}), credit: () => undefined } as never);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    const s = session as any;
    s._economy = { treasury: { gold: 500, grain: 0 }, personalGold: {} };
    s._marketListings = [30, 80].map((price, i) => ({ id: `npc:${i}`, sellerId: 'gen_x', itemId: item, count: 2, unitPriceGold: price, buyerId: null, createdSeason: 0, settledAt: null }));
    Object.defineProperty(ServiceLoader.getInstance(), 'session', { value: session, configurable: true });
    const panel: any = new LifeListingBoardPanel();
    const redraw = async (): Promise<void> => { panel.rowListingIds = (session.marketListings as any[]).filter((l) => !l.buyerId && !l.settledAt).map((l) => l.id); };
    panel.refresh = redraw;
    await redraw();
    await taps(times, () => panel.buy(0));
    return 500 - (session.treasuryGold ?? 0);
}

export function createListBackfillDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：列表遞補連按');
    suite.test('結業戰法 中檔（30 點）：350ms 連按第二下被單季上限 40 擋下', async () => {
        const r = await graduation([0, 350], 'medium');
        assert.equals(1, r.bought.length);
        assert.equals(30, r.spent);
    });
    suite.test('結業戰法 小檔（15 點）：350ms 連按買到第 2 個', async () => {
        const one = await graduation([0], 'small');
        const fast = await graduation([0, 150], 'small');
        const two = await graduation([0, 350], 'small');
        console.log(`    一次 ${one.bought} 扣 ${one.spent}；兩次 ${two.bought} 扣 ${two.spent}`);
        assert.equals(1, fast.bought.length);
        assert.equals(2, two.bought.length);
    });
    suite.test('市集看板（假掛單 2×30、2×80）：350ms 連按兩筆都買，付 220', async () => {
        assert.equals(60, await listing([0]));
        assert.equals(60, await listing([0, 150]));
        assert.equals(220, await listing([0, 350]));
    });
    return suite;
}

if (require.main === module) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createListBackfillDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
