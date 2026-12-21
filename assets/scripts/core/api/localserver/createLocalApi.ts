// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.8 啟動時綁定 adapter；PROG-2-9201、PROG-2-9203
/**
 * createLocalApi — 組裝單機的本機伺服器 adapter：掛上存檔命令、錢包命令、物品庫存命令與獎勵命令。
 *
 * 錢包權威由場景在 LocalGachaService 建好後以 setWallet 綁定（命令處理器每次呼叫才取，所以可後綁、可換）。
 * 物品庫存的存放位置（家庭倉庫＝GameSession 的玩家庫存表）由 setItemAuthority 綁定；設定由 setItemConfig 換入。
 * 劇情（PROG-2-9208）的狀態存放由 setStoryAuthority 綁定、劇本設定由 setStoryConfig 換入。
 * 獎勵（PROG-2-9205）的狀態存放由 setRewardAuthority 綁定、設定由 setRewardConfig 換入；
 * 宿主自訂效果種類（技能習得等）用 registerRewardEffect 掛 handler，條件評估與倍率由 setRewardHooks 提供。
 * 任務（PROG-2-9209）的狀態存放由 setQuestAuthority 綁定、定義由 setQuestConfig 換入；
 * 任務種類 adapter（academy…）用 registerQuestKind 掛，條件評估與時鐘由 setQuestHooks 提供。
 */
import { DEFAULT_ITEM_CONFIG, type ItemConfigV1 } from '../../../shared/item/ItemConfig';
import { DEFAULT_REWARD_CONFIG, type RewardConfigV1 } from '../../../shared/reward/RewardConfig';
import { DEFAULT_STORY_CONFIG, type StoryConfigV1 } from '../../../shared/story/StoryConfig';
import { registerFamilyCommands, type FamilyHost } from './FamilyCommands';
import { registerChildGrowthCommands, type ChildGrowthHost } from './ChildGrowthCommands';
import { registerDebugCommands, type DebugHost } from './DebugCommands';
import { registerSaveRestartCommands, type SaveRestartHost } from './SaveRestartCommands';
import { registerItemCommands, type ItemAuthority } from './ItemCommands';
import { registerStoryCommands, type StoryAuthority, type StoryEffectHandler, type StoryPorts } from './StoryCommands';
import { registerRewardCommands, type RewardAuthority, type RewardEffectHandler, type RewardPorts } from './RewardCommands';
import { LocalApiAdapter, type LocalApiAdapterOptions } from './LocalApiAdapter';
import { registerOccupancyCommands, type OccupancyHost } from './OccupancyCommands';
import { DEFAULT_QUEST_CONFIG } from '../../../shared/quest/QuestConfig';
import type { QuestKindAdapter } from '../../../shared/quest/QuestService';
import type { QuestConfigV1 } from '../../../shared/quest/QuestTypes';
import { registerQuestCommands, type QuestAuthority, type QuestPorts } from './QuestCommands';
import { registerSkillCommands, type SkillHost } from './SkillCommands';
import { registerAcademyHostCommands, type AcademyHost } from './AcademyHostCommands';
import { registerSaveCommands, type LocalSaveStore } from './SaveCommands';
import { registerWalletCommands, type WalletAuthority } from './WalletCommands';
import { registerShopSellCommands } from './ShopSellCommands';
import { registerMarketCommands, type MarketHost } from './MarketCommands';
import { registerGrainCommands, type GrainHost } from './GrainCommands';
import { registerRivalTradeCommands, type RivalTradeHost } from './RivalTradeCommands';
import { registerFoodGrainCommands } from './FoodGrainCommands';
import {
    DEFAULT_LIFE_MARKET_SELL, DEFAULT_MARKET_SELL_CONTEXT, normalizeLifeMarketSellConfig, normalizeMarketPriceConfig,
    type LifeMarketSellConfigV1, type MarketSellContext,
} from '../../../shared/item/LifeMarketSellRules';
import { DEFAULT_MARKET_PRICE_CONFIG, type MarketPriceConfig } from '../../../shared/economy/MarketPriceFluctuation';
import { registerShopCommands, type ShopAuthority } from './ShopCommands';
import { registerCollectionCommands, type CollectionAuthority } from './CollectionCommands';
import type { ShopConfigV1 } from '../../../shared/shop/ShopRules';
import type { CollectionConfigV1 } from '../../../shared/collection/CollectionRules';

export interface LocalApiBundle {
    api: LocalApiAdapter;
    setWallet(wallet: WalletAuthority | null): void;
    /** 綁定技能宿主（單機＝GameSession）；命令處理器每次呼叫才取，可後綁、可換 */
    setSkillHost(host: SkillHost | null): void;
    /** 綁定人員占用宿主（單機＝GameSession）；命令處理器每次呼叫才取 */
    setOccupancyHost(host: OccupancyHost | null): void;
    /** 綁定偵錯宿主（大廳場景在網址帶 qa 參數時才綁）；沒綁定時 debug.fastForward 回 E107 */
    setDebugHost(host: DebugHost | null): void;
    /** 綁定重新開始／還原宿主（單機＝存檔服務；PROG-2-12361）；沒綁定時 save.restart* 回 SAVE_FAILED */
    setSaveRestartHost(host: SaveRestartHost | null): void;
    /** 綁定家族宿主（配偶納入名冊；PROG-2-9582） */
    setFamilyHost(host: FamilyHost | null): void;
    /** 綁定子嗣成長宿主（親子好感、小名碎片、同窗好友帳本；PROG-2-10058） */
    setChildGrowthHost(host: ChildGrowthHost | null): void;
    /** 綁定學府宿主（單機＝GameSession）：save.read／save.write（domain=academy）與 rng.issueSeed */
    setAcademyHost(host: AcademyHost | null): void;
    setItemAuthority(authority: ItemAuthority | null): void;
    setItemConfig(config: ItemConfigV1): void;
    setRewardAuthority(authority: RewardAuthority | null): void;
    setRewardConfig(config: RewardConfigV1): void;
    /** 任務（QST-M）：狀態存放綁定與定義換入 */
    setQuestAuthority(authority: QuestAuthority | null): void;
    setQuestConfig(config: QuestConfigV1): void;
    /** 掛上任務種類 adapter（決定成敗等級）；同種類以後者為準 */
    registerQuestKind(adapter: QuestKindAdapter): void;
    /** 任務條件評估與季序時鐘（宿主以權威存檔提供） */
    setQuestHooks(hooks: Pick<QuestPorts, 'evaluate' | 'nowIndex'>): void;
    /** 掛上宿主自訂的獎勵效果種類（例如 tacticLearn）；同名以後者為準 */
    registerRewardEffect(kind: string, handler: RewardEffectHandler): void;
    /** 條件評估、倍率、熵來源（測試固定種子用） */
    setRewardHooks(hooks: Pick<RewardPorts, 'evaluate' | 'modifiers' | 'entropy'>): void;
    setStoryAuthority(authority: StoryAuthority | null): void;
    setStoryConfig(config: StoryConfigV1): void;
    /** 掛上宿主自訂的劇情效果種類（例如任務生成）；同名以後者為準 */
    registerStoryEffect(kind: string, handler: StoryEffectHandler): void;
    /** 條件事實（數值、持有物、官職階位） */
    setStoryHooks(hooks: Pick<StoryPorts, 'facts'>): void;
    /** 雜貨鋪收購表（shop.sell 查價）；讀 life-market-sell.json 後換入，缺檔走內建預設 */
    setLifeMarketSellConfig(config: unknown): void;
    /** 行情設定（market-price-fluctuation.json）；缺檔或結構不對走內建預設 */
    setMarketPriceConfig(config: unknown): void;
    /** 行情上下文：季節 index 與種子（宿主每季換季、讀檔後呼叫；未呼叫前用預設） */
    setMarketSellContext(ctx: MarketSellContext): void;
    /** 綁定掛單宿主（單機＝GameSession）：market.list.* 命令每次呼叫才取 */
    setMarketHost(host: MarketHost | null): void;
    /** 他國通商宿主（PROG-2-12551）；rival.trade 寫命令紀錄上傳重演 */
    setRivalTradeHost(host: RivalTradeHost | null): void;
    /** 綁定糧草宿主（單機＝GameSession）：grain.grant 每次呼叫才取 */
    setGrainHost(host: GrainHost | null): void;
    /** 買賣商店（PROG-2-11228）：狀態存放綁定與商店設定換入 */
    setShopAuthority(authority: ShopAuthority | null): void;
    setShopConfig(config: ShopConfigV1): void;
    /** 收藏／圖鑑（PROG-2-11228）：狀態存放綁定與圖鑑設定換入 */
    setCollectionAuthority(authority: CollectionAuthority | null): void;
    setCollectionConfig(config: CollectionConfigV1): void;
    /** 雜貨鋪買賣成功時通知宿主（主公小事計數）；單機＝GameSession */
    setLordDeedHook(hook: (() => void) | null): void;
}

export function createLocalApi(store: LocalSaveStore, opts: LocalApiAdapterOptions = {}): LocalApiBundle {
    const api = new LocalApiAdapter(opts);
    let wallet: WalletAuthority | null = null;
    let authority: ItemAuthority | null = null;
    let config: ItemConfigV1 = DEFAULT_ITEM_CONFIG;
    let skillHost: SkillHost | null = null;
    let occupancyHost: OccupancyHost | null = null;
    let debugHost: DebugHost | null = null;
    let saveRestartHost: SaveRestartHost | null = null;
    let familyHost: FamilyHost | null = null;
    let childGrowthHost: ChildGrowthHost | null = null;
    let academyHost: AcademyHost | null = null;
    let rewardAuthority: RewardAuthority | null = null;
    let rewardConfig: RewardConfigV1 = DEFAULT_REWARD_CONFIG;
    let rewardHooks: Pick<RewardPorts, 'evaluate' | 'modifiers' | 'entropy'> = {};
    const rewardHandlers: Record<string, RewardEffectHandler> = {};
    let questAuthority: QuestAuthority | null = null;
    let questConfig: QuestConfigV1 = DEFAULT_QUEST_CONFIG;
    let questHooks: Pick<QuestPorts, 'evaluate' | 'nowIndex'> = {};
    const questKinds: Record<string, QuestKindAdapter> = {};
    let storyAuthority: StoryAuthority | null = null;
    let storyConfig: StoryConfigV1 = DEFAULT_STORY_CONFIG;
    let storyHooks: Pick<StoryPorts, 'facts'> = {};
    const storyHandlers: Record<string, StoryEffectHandler> = {};
    let marketSell: LifeMarketSellConfigV1 = DEFAULT_LIFE_MARKET_SELL;
    let marketCtx: MarketSellContext = DEFAULT_MARKET_SELL_CONTEXT;
    let marketPrice: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG;
    let marketHost: MarketHost | null = null;
    let rivalTradeHost: RivalTradeHost | null = null;
    let grainHost: GrainHost | null = null;
    let shopAuthority: ShopAuthority | null = null;
    let shopConfig: ShopConfigV1 = { schema: 'shop-config.v1', shops: [] };
    let collectionAuthority: CollectionAuthority | null = null;
    let collectionConfig: CollectionConfigV1 = { schema: 'collection-def.v1', collections: [] };
    let lordDeedHook: (() => void) | null = null;
    registerSaveCommands(api, store);
    registerWalletCommands(api, () => wallet);
    registerItemCommands(api, () => ({ authority, wallet, config }));
    registerShopSellCommands(api, () => ({ authority, wallet, config, sell: marketSell, marketCtx, market: marketPrice, onSold: () => lordDeedHook?.() }));
    registerRewardCommands(api, () => ({ authority: rewardAuthority, wallet, config: rewardConfig, handlers: rewardHandlers, ...rewardHooks }));
    registerSkillCommands(api, () => skillHost);
    registerStoryCommands(api, () => ({ authority: storyAuthority, config: storyConfig, handlers: storyHandlers, ...storyHooks }));
    registerOccupancyCommands(api, () => occupancyHost);
    registerFamilyCommands(api, () => familyHost);
    registerChildGrowthCommands(api, () => childGrowthHost);
    registerDebugCommands(api, () => debugHost, () => wallet);
    registerSaveRestartCommands(api, () => saveRestartHost);
    registerAcademyHostCommands(api, () => academyHost);
    registerMarketCommands(api, () => marketHost);
    registerGrainCommands(api, () => grainHost);
    registerRivalTradeCommands(api, () => rivalTradeHost, () => wallet);
    registerFoodGrainCommands(api);
    registerQuestCommands(api, () => ({ authority: questAuthority, config: questConfig, kinds: questKinds, ...questHooks }));
    registerShopCommands(api, () => ({ authority: shopAuthority, wallet, config: shopConfig }));
    registerCollectionCommands(api, () => ({ authority: collectionAuthority, config: collectionConfig }));
    return {
        setShopAuthority: (next) => { shopAuthority = next; },
        setShopConfig: (next) => { shopConfig = next; },
        setCollectionAuthority: (next) => { collectionAuthority = next; },
        setCollectionConfig: (next) => { collectionConfig = next; },
        setLordDeedHook: (next) => { lordDeedHook = next; },
        api,
        setWallet: (next) => { wallet = next; },
        setDebugHost: (next) => { debugHost = next; },
        setSaveRestartHost: (next) => { saveRestartHost = next; },
        setFamilyHost: (next) => { familyHost = next; },
        setChildGrowthHost: (next) => { childGrowthHost = next; },
        setItemAuthority: (next) => { authority = next; },
        setItemConfig: (next) => { config = next; },
        setRewardAuthority: (next) => { rewardAuthority = next; },
        setRewardConfig: (next) => { rewardConfig = next; },
        registerRewardEffect: (kind, handler) => { rewardHandlers[kind] = handler; },
        setRewardHooks: (hooks) => { rewardHooks = hooks; },
        setStoryAuthority: (next) => { storyAuthority = next; },
        setStoryConfig: (next) => { storyConfig = next; },
        registerStoryEffect: (kind, handler) => { storyHandlers[kind] = handler; },
        setStoryHooks: (hooks) => { storyHooks = hooks; },
        setSkillHost: (next) => { skillHost = next; },
        setOccupancyHost: (next) => { occupancyHost = next; },
        setAcademyHost: (next) => { academyHost = next; },
        setQuestAuthority: (next) => { questAuthority = next; },
        setQuestConfig: (next) => { questConfig = next; },
        registerQuestKind: (adapterDef) => { questKinds[adapterDef.taskKind] = adapterDef; },
        setQuestHooks: (hooks) => { questHooks = hooks; },
        setLifeMarketSellConfig: (next) => { marketSell = normalizeLifeMarketSellConfig(next); },
        setMarketPriceConfig: (next) => { marketPrice = normalizeMarketPriceConfig(next); },
        setMarketSellContext: (next) => { marketCtx = { seasonIndex: next.seasonIndex, seed: next.seed }; },
        setMarketHost: (next) => { marketHost = next; },
        setRivalTradeHost: (next) => { rivalTradeHost = next; },
        setGrainHost: (next) => { grainHost = next; },
    };
}
