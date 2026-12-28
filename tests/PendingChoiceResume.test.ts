/** 扣款中斷表：銀兩（花和賺）。一種入口一列，走真正的入口。 */
import { TestSuite, assert } from './TestRunner';
import { openGame, tick, readData, withFreshSingletons, CostCtx } from './CostCrashRig';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { normalizeItemConfig } from '../assets/scripts/shared/item/ItemConfig';
import { itemCount } from '../assets/scripts/core/systems/PlayerInventory';
import { GroceryShopController } from '../assets/scripts/core/economy/GroceryShopController';
import { parseGroceryShopConfig } from '../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { parseSeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { PLAYER_SELLER_ID } from '../assets/scripts/core/economy/PlayerMarketListing';
import { KaimengPopupController } from '../assets/scripts/ui/core/KaimengFlowController';
import { replyToLetter, LifeLetterReplies } from '../assets/scripts/ui/life/LifeChatModel';
import { runLifeMarketSlot } from '../assets/scripts/ui/life/LifeMarketRunner';
import { claimShopReward } from '../assets/scripts/ui/life/LifeShopGameSettle';
import { claimStreetFirstVisitReward } from '../assets/scripts/ui/life/StreetEntry';
import { claimYearEndRewards, yearEndGrantKey } from '../assets/scripts/core/systems/YearEndCeremonyReward';
import { claimYear1GoalReward, year1GoalGrantKey } from '../assets/scripts/core/systems/Year1GoalsReward';
import { grantPlayerOriginGift } from '../assets/scripts/ui/core/PlayerOriginOpening';
import { LifeStreetEncounter } from '../assets/scripts/ui/life/cocos/LifeStreetEncounter';
import { realBundle } from './mission/missionTestKit';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const bundles = new WeakMap<CostCtx, ReturnType<typeof createLocalApi>>();

/** 同 ServiceLoader 的接法：錢包（銀兩走家族帳本）、物品、獎勵 */
function wire(c: CostCtx): ReturnType<typeof createLocalApi> {
    let b = bundles.get(c);
    if (b) return b;
    const service = (c.session as any)._save as PlayerSaveService;
    b = createLocalApi(service, { now: () => 1_000 });
    // 存檔出口同正式版：ApiSaveGateway → save.* 命令
    c.session.setSaveService(new ApiSaveGateway(b.api, service));
    b.setMarketHost(c.session.marketHost);
    const gachaWallet = {
        balance: (cur: string) => c.gacha.getCurrencyAmount(cur as any),
        spend: (cur: string, n: number) => c.gacha.spendCurrency(cur as any, n),
        credit: (cur: string, n: number) => { c.gacha.grantCurrency(cur as any, n); },
        snapshot: () => ({ gold: c.gacha.getCurrencyAmount('gold'), gems: c.gacha.getCurrencyAmount('gems') }),
    };
    b.setWallet(new SilverRoutedWallet(gachaWallet, c.session.silverLedger));
    b.setItemConfig(normalizeItemConfig(readData('item-config')));
    b.setItemAuthority(c.session.itemAuthority());
    b.setRewardConfig(normalizeRewardConfig(readData('reward-config')));
    b.setRewardAuthority(c.session.rewardAuthority());
    b.setGrainHost({ creditMilitaryFood: (n) => c.session.creditMilitaryFood(n) });
    c.session.setItemApi(b.api);
    bundles.set(c, b);
    return b;
}

const silver = (c: CostCtx): number => c.session.silverLedger.silverBalance();
/** 模組層的 services() 指到這局（LifeMarketRunner／LifeStreetEncounter 用單例） */
function useServices(c: CostCtx): void {
    const s = services() as any;
    s.initialize();
    Object.defineProperty(s, 'session', { value: c.session, configurable: true, writable: true });
    Object.defineProperty(s, 'localApi', { value: wire(c), configurable: true, writable: true });
    Object.defineProperty(s, 'walletAuthority', { value: { balance: () => 0, spend: () => false, snapshot: () => ({}) }, configurable: true, writable: true });
}

const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };

export function createPendingChoiceResumeSuite(): TestSuite {
    const suite = new TestSuite('PendingChoiceResume 中途關掉');
    suite.test('偶遇開了沒選就關：再開回到同一位的選項，不會卡死', () => withFreshSingletons(async () => {
        const { LifeEncounterPanel } = require('../assets/scripts/ui/life/cocos/LifeEncounterPanel');
        const { LifeEncounterModel } = require('../assets/scripts/shared/life/LifeEncounterModel');
        const data = require('../assets/resources/data/life-encounter-events.json');
        const model = new LifeEncounterModel(data);
        const [first, second] = data.locations;
        model.encounter(first.sceneId, () => 0);
        const panel: any = Object.create(LifeEncounterPanel.prototype);
        let shown = '';
        Object.assign(panel, {
            model, node: { getChildByName: () => ({}) }, nameOf: (id: string) => id,
            lineLb: {}, replyLb: {}, hintLb: {}, choiceLbs: [{}, {}, {}], choiceBtns: [{}, {}, {}],
            present(view: any) { panel.view = view; shown = view.generalId; return true; },
        });
        assert.isTrue(panel.open((second ?? first).sceneId), '要能接回上次那位');
        assert.equals(model.serialize().pending.generalId, shown);
        assert.isTrue(model.choose(panel.view.choices[0].id) !== null);
        assert.equals(null, model.serialize().pending);
    }));
    suite.test('街頭小委託：做成當下銀兩就入帳存檔，面板沒關就重開也拿得到', () => withFreshSingletons(async () => {
        const c = await openGame(null);
        useServices(c);
        c.session.setStreetEncounterState({ ...c.session.streetEncounterState, minorActive: ['probe_minor'], minorUsed: 1 });
        await c.session.save();
        const before = silver(c);
        const { LifeSkillPracticePanel } = require('../assets/scripts/ui/life/cocos/LifeSkillPracticePanel');
        const fake = { settleWith: (_r: unknown) => undefined };
        const kept = LifeSkillPracticePanel.open;
        LifeSkillPracticePanel.open = () => fake;
        try {
            const enc = new LifeStreetEncounter({ parent: { isValid: false }, tr: (_k: string, f: string) => f, t: (k: string) => k, size: () => ({ w: 1, h: 1 }) } as any) as any;
            enc.play({ id: 'probe_minor', reward: { silver: 25 }, lines: {}, task: { skill: require('../assets/resources/data/life-practice-hotspots.json').hotspots.find((s: any) => s.skillId && s.game).skillId } });
            (fake.settleWith as any)({ outcome: 'success', exp: 1 });
            await settle();
        } finally { LifeSkillPracticePanel.open = kept; }
        const again = await openGame(await c.adapter.image());
        assert.equals(before + 25, silver(again));
        assert.equals(0, again.session.streetEncounterState.minorActive.length);
    }));
    return suite;
}
