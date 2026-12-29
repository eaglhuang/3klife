import "./ImageMemoryPolicy";
// @spec-source → 見 docs/cross-reference-index.md
import { connectAmiPresence } from '../systems/AmiPresence';
import { setAmiArrivalQuery } from '../systems/nurture/AcademyAmiRecap';
import { installSmallGraphicsBuffers } from '../utils/GraphicsSmallBuffer';
import { DEV, PREVIEW } from 'cc/env';
import { saveGuardEnabled } from '../storage/SaveGuardFlag';
import { createBackgroundSaver, requestPersistentStorage, type PersistResult } from '../services/SaveGuard';
import { setTacticFallbackHost } from '../systems/TacticFallbackName';
import { synergyTutorBonusOf } from '../systems/FamilySynergy';
import { Game, game, Node, sys } from "cc";
import { AudioSystem } from "../systems/AudioSystem";
import { BuffSystem } from "../systems/BuffSystem";
import { MaterialSystem } from "../systems/MaterialSystem";
import { EffectSystem } from "../systems/EffectSystem";
import { EventSystem } from "../systems/EventSystem";
import { FloatTextSystem } from "../systems/FloatTextSystem";
import { FormulaSystem } from "../systems/FormulaSystem";
import { I18nSystem } from "../systems/I18nSystem";
import { MemoryManager } from "../systems/MemoryManager";
import { PoolSystem } from "../systems/PoolSystem";
import { ResourceManager } from "../systems/ResourceManager";
import { wireResourceHub } from "../systems/ResourceFinalBackend";
import { ActionSystem } from "../systems/ActionSystem";
import { NpcDialogueService } from "../services/NpcDialogueService";
import { BattleSystem } from "../systems/BattleSystem";
import { NetworkService } from "../systems/NetworkService";
import { SyncManager, EVENT_SAVE_CONFLICT_RESOLVED } from "../systems/SyncManager";
import type { SaveSyncOutcome } from "../systems/SyncManager";
import { CloudSaveSync, EVENT_SAVE_APPLY_FAILED } from "./CloudSaveSync";
import { lifeBondsHeldBackRoots } from "../life/LifeBonds";
import { BATTLE_RESUME_HELD_BACK_ROOTS } from "../systems/BattleResumeHeldBack";
import { FIRST_YEAR_SAVE_HELD_BACK_ROOTS } from "../systems/FirstYearSaveHeldBack";
import { INTEL_SAVE_HELD_BACK_ROOTS } from "../systems/IntelSaveHeldBack";
import { lifeStoryHeldBackRoots, unionHeldBackRoots } from "../life/LifeStorySave";
import { NpcMemoryAdapter } from "../dialogue/NpcMemoryAdapter";
import { DialogueSystem } from "../dialogue/DialogueSystem";
import { DIALOGUE_MOOD_RULES_JSON } from "../dialogue/DialogueContextBuilder";
import { SceneManager } from "./SceneManager";
import { SceneName } from "../config/Constants";
import { GameManager } from "./GameManager";
import { registerOutingBoxEffects } from "../outing/OutingBoxEffects";
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore } from "./GameSession";
import type { RosterStore, HallMissionWallet } from "./GameSession";
import { loadMissionDataBundle } from "../mission/MissionLoader";
import type { IMissionService } from "../mission/service/IMissionService";
import { startPerfHud } from '../dev/PerfHud';
import { perfHudEnabledForBuild } from '../dev/PerfHudFormat';
import { PlayerSaveService } from "../services/PlayerSaveService";
import type { PlayerSaveSnapshot } from "../services/PlayerSaveService";
import { ApiSaveGateway } from "../api/localserver/ApiSaveGateway";
import { createLocalApi, type LocalApiBundle } from "../api/localserver/createLocalApi";
import { holdSavesOnRewardCommands } from "../systems/SavesHeld";
import { CommandOutbox } from "../api/outbox/CommandOutbox";
import { OutboxSaveStore } from "../api/outbox/OutboxSaveStore";
import { readGameApiEnv, resolveGameApiBaseUrl } from "../api/remote/GameApiEndpoint";
import { defaultKeyValueStore, ServerLink } from "../api/remote/ServerLink";
import type { LegacyPityImportFn, ServerRedeemFn, ServerRollFn } from "../gacha/RewardGachaPull";
import { configVerOf, effectiveRewardConfig, rewardTierContext, SERVER_CONFIG_BUNDLE_VERSION } from "../../shared/api/ServerConfigBundle";
import { GAME_VERSION_LABEL } from "../config/BuildInfo";
import { createSupportCardHandler, SUPPORT_CARD_EFFECT_KIND } from "../api/localserver/SupportCardEffect";
import { createGeneralGrantHandler, type GeneralGrantHost } from "../gacha/RewardGachaPull";
import type { DebugHost } from "../api/localserver/DebugCommands";
import type { WalletAuthority } from "../api/localserver/WalletCommands";
import { SilverRoutedWallet } from "../api/localserver/SilverWalletPort";
import type { IApiClient } from "../../shared/api/IApiClient";
import { LegacyService } from "../services/LegacyService";
import { PlayerRosterService, setRosterKeyPrefix } from "../services/PlayerRosterService";
import { BloodlineGraph } from "../services/BloodlineGraph";
import { adaptRelationSeeds } from '../../shared/HeroRelationSeeds';
import { HistoricalPairTable } from "../systems/HistoricalPairs";
import { NurtureService } from "../services/NurtureService";
import { BreedingService } from "../services/BreedingService";
import { UnveilingService } from "../services/UnveilingService";
import { buildFactorDictionary, FactorDictionary } from "../systems/FactorInheritance";
import type { ChildUltimateDefinition } from "../systems/ChildUltimateAwaken";
import { parseNpcFriendMentors } from "../systems/NpcFriendMentor";
import type { PersonRegistryData } from "../models/PersonRegistry";
import { DataStorageAdapter, GuardedStorageAdapter } from "../storage/DataStorageAdapter";
import { PrefixedStorageAdapter } from "../storage/QaSaveSlot";
import { IndexedDbAdapter } from "../storage/IndexedDbAdapter";
import { MemoryStorageAdapter } from "../storage/MemoryStorageAdapter";
import { UIManager } from "./UIManager";
import { UISpecLoader } from "../../ui/core/UISpecLoader";
import { fertilityConceptionMod } from "../systems/FertilityBoost";
import { ITEM_FERTILITY_ARMED } from "../systems/PlayerInventory";
import { UCUFLogger, LogCategory } from "../utils/UCUFLogger";
import { normalizeVfxEffectTable } from "../config/VfxEffectConfig";
import { parseSfxVolumeTable, setSfxVolumeTable } from "../config/SfxVolumeTable";
import { STARTER_YOUTH_CONFIG_JSON, configureStarterYouth, type StarterYouthConfig } from "../services/StarterYouthService";
import { STARTER_SEEDLING_CONFIG_JSON, configureStarterSeedling, type StarterSeedlingConfig } from "../services/StarterSeedlingService";
import { normalizeSeasonModifiers, seasonModifiersOf, setActiveSeasonModifiers } from "../systems/SeasonModifiers";
import { CHILD_APTITUDE_RULES_JSON, configureChildAptitudeRules, type ChildAptitudeRulesConfig } from "../systems/ChildAptitudeInheritance";
import { configureFamilyCompatibilityRules, computeFamilyCompatibilityK, FAMILY_COMPATIBILITY_RULES_JSON, type FamilyCompatibilityRulesConfig } from "../systems/FamilyCompatibility";
import { configureMarriageVitalityRules, evaluateMarriageVitality, MARRIAGE_VITALITY_RULES_JSON, type MarriageVitalityRulesConfig } from "../systems/MarriageVitality";
import { BLOODLINE_RESONANCE_RULES_JSON, configureBloodlineResonanceRules, type BloodlineResonanceRulesConfig } from "../systems/BloodlineResonance";
import { configureFamilyMilestoneRules, FAMILY_MILESTONE_RULES_JSON, type FamilyMilestoneRulesConfig } from "../systems/FamilyMilestone";
import { familyPairKey } from "../systems/FamilySynergy";
import { configureWhiteFactorAchievements, WHITE_FACTOR_ACHIEVEMENTS_JSON, type WhiteFactorAchievementsConfig } from "../systems/WhiteFactorTraits";
import { configureMindMarriageRules, MIND_MARRIAGE_RULES_JSON, type MindMarriageRulesConfig } from "../mind/MindMarriage";
import { CLAN_LINEAGE_RULES_JSON, configureClanLineageRules, type ClanLineageRulesConfig } from "../systems/ClanTradition";
import { configureAcademyStories } from "../systems/nurture/AcademyStoryTexts";
import { QUICK_RESOLVE_CONFIG_JSON, configureQuickResolve } from "../systems/QuickResolveGate";
import { configureTroopLossRules, TROOP_LOSS_RULES_JSON, type TroopLossRulesConfig } from "../systems/CommandSortieLoss";
import { ACADEMY_ENROLL_RULES_JSON, configureAcademyEnrollRules, type AcademyEnrollRulesConfig } from "../systems/nurture/AcademyEnrollRules";
import { ACADEMY_WHIMSY_JSON, academyWhimsyConfig, configureAcademyWhimsy } from "../systems/nurture/AcademyWhimsy";
import { buildAcademyWhimsyCollectionDef } from "../../shared/collection/AcademyWhimsyCollection";
import { buildAcademyAchievementCollectionDefs } from "../systems/nurture/AcademyAchievementSettle";
import { keepsakeShelfCollectionDefs, keepsakeShelfEnabled } from "../../shared/collection/KeepsakeShelfData";
import { createAcademyQuestAdapter } from "../../shared/quest/AcademyQuest";
import { DEFAULT_QUEST_CONFIG, normalizeQuestConfig } from "../../shared/quest/QuestConfig";
import { FAMILY_CONFIG_JSON } from "../../shared/family/FamilyConfig";
import { OCCUPANCY_MATRIX_JSON } from "../../shared/occupancy/OccupancyMatrix";
import { QUEST_CONFIG_JSON, type QuestConfigV1 } from "../../shared/quest/QuestTypes";
import { LIFE_MARKET_SELL_JSON, MARKET_PRICE_FLUCTUATION_JSON } from "../../shared/item/LifeMarketSellRules";
import { CURRENCY_EXCHANGE_JSON, setCurrencyExchangeConfig } from "../../shared/economy/CurrencyExchange";
import { DEFAULT_INSIGHT_CONFIG, DEFAULT_REWARD_CONFIG, normalizeRewardConfig, REWARD_CONFIG_JSON, type InsightConfigV1, type RewardConfigV1, type RewardPoolDef } from "../../shared/reward/RewardConfig";
import { isApiFail } from "../../shared/api/ApiProtocol";
import { evaluateInsight, type InsightDecision } from "../dialogue/NpcDialogueCache";
import { FriendshipService } from "../services/FriendshipService";
import { FUN_STAGE_LINES_JSON, normalizeStageLines, setStageLines } from '../fun/FunStageLines';
import { percentView, setGraduationSnapshotSource } from '../systems/StatLayers';
import { FRIENDSHIP_ACTION_WEIGHTS_JSON } from "../systems/FriendshipActionEngine";
import { DEFAULT_STORY_CONFIG, normalizeStoryConfig, STORY_CONFIG_JSON, type StoryConfigV1 } from "../../shared/story/StoryConfig";
import { ITEM_CONFIG_JSON, normalizeItemConfig, DEFAULT_ITEM_CONFIG, type ItemConfigV1 } from "../../shared/item/ItemConfig";
import { setBattleSkillNameTranslator } from "../../shared/BattleSkillPresentation";
import { battleGeneralDisplayName } from "../../battle/shared/BattleLogLabel";
import { DEFAULT_SUPPORT_CARDS_CONFIG, normalizeSupportCards, SUPPORT_CARDS_JSON, type SupportCardsConfigV1 } from "../../shared/support/SupportCardConfig";
import { DEFAULT_SUPPORT_RULES, normalizeSupportRules, SUPPORT_RULES_JSON, withSupportItems, type SupportRulesV1 } from "../../shared/support/SupportRules";
import { ACADEMY_INHERIT_MARKS_JSON, configureAcademyInheritMarks, type AcademyInheritMarksConfig } from "../systems/nurture/AcademyInheritAndMarks";

export class ServiceLoader {
    /** 信物收藏庫的收藏分類：只有預覽旗標（?keepsake=1）開著才掛上，關著時收藏設定與原來相同 */
    private keepsakeShelfDefs() {
        return keepsakeShelfEnabled(PREVIEW, typeof location === 'undefined' ? '' : location.search) ? keepsakeShelfCollectionDefs() : [];
    }

    private static instance: ServiceLoader | null = null;

    public readonly event = new EventSystem();
    public readonly formula = new FormulaSystem(() => this.session.randomSource());
    public readonly pool = new PoolSystem();
    public readonly resource = new ResourceManager();
    /**
     * UI 三層規格載入器（Layout / Skin / Screen / Template / Widget / i18n）的共享單例。
     * 元件直接取用 services().specLoader，無需自行 new UISpecLoader()。
     * 所有快取共享：同一份 JSON 在整個 session 內只載入一次。
     * Unity 對照：AssetDatabase 共享快取層。
     */
    public readonly specLoader = new UISpecLoader(this.resource);
    public readonly effect = new EffectSystem();
    public readonly buff = new BuffSystem();
    public readonly battle = new BattleSystem();
    public readonly scene: SceneManager = Object.assign(new SceneManager(), { canLeave: (): boolean => !this.session.battleSettling });
    public readonly game = new GameManager();
    /** 長局主迴圈：季度推進、武將增齡、玩家存檔（PROG-2-0021） */
    public readonly session = new GameSession();
    /** 名冊後端：沿用 PlayerRosterService，供長局主迴圈與養成服務共用 */
    private readonly rosterStore: RosterStore = {
        getAll: () => (this.ephemeralStorage ? this.ephemeralRoster.getAll() : PlayerRosterService.getAll()),
        replaceAll: (generals) => (this.ephemeralStorage ? this.ephemeralRoster.replaceAll(generals) : PlayerRosterService.replaceAll(generals)),
        // 暫時模式用負數，切換模式時版本號一定不同，唯讀快照會重讀
        version: () => (this.ephemeralStorage ? -1 - this.ephemeralRoster.version() : PlayerRosterService.version()),
    };
    /** 暫時狀態模式（QA 直進戰場，PROG-2-9127）：true 時存檔與名冊都只放記憶體，不讀寫玩家真實存檔 */
    private ephemeralStorage = false;
    /** QA 隔離存檔槽前綴（QaSaveSlot）；空字串＝正式存檔 */
    private qaSavePrefix = '';
    private readonly ephemeralRoster = new InMemoryRosterStore();
    /** 宿命選擇（5 歲開獎後順應或逆天，PROG-2-0028） */
    public readonly unveiling = new UnveilingService(this.rosterStore, this.session.randomSource);
    /** 36 回合培育與教官（PROG-2-0028）；季度與模式取自 session 時鐘 */
    public readonly nurture = new NurtureService(this.rosterStore, {
        random: this.session.randomSource,
        currentSeason: () => this.session.gameTime.totalSeasonsElapsed,
        currentMode: () => this.session.gameTime.currentMode,
        seasonTrainingVigorMod: () => seasonModifiersOf(this.session.gameTime.currentSeason).trainingStaminaMultiplier,
        // 因子覺醒（PROG-2-0044）：訓練回合擲培育窺探 / 教官覺醒；畢業給 discoveryLevel 經驗
        awakening: this.session.nurtureAwakeningHooks(),
        adultTemplateOf: (generalId) => this.session.adultTemplateOf(generalId),
        onGraduated: () => { void this.session.gainDiscoveryExp('nurture-graduate'); },
        // 子嗣奧義覺醒（ULT-15）：奧義母表在 prepareBreeding() 載入
        childUltimate: { definitions: () => this.ultimateDefinitions },
        clanTraditionKind: () => this.session.clanTradition?.kind,
        synergyTutorBonus: (mentors) => synergyTutorBonusOf(mentors, this.session.familySynergy),
        compatibilityBonusForChild: (child, roster) => {
            const father = child.fatherId ? roster.find((g) => g.id === child.fatherId) : undefined;
            const mother = child.motherId ? roster.find((g) => g.id === child.motherId) : undefined;
            if (!father || !mother) return 0;
            const fatherFamily = (father as { familyUid?: string }).familyUid;
            const motherFamily = (mother as { familyUid?: string }).familyUid;
            const pairKey = fatherFamily && motherFamily ? familyPairKey(fatherFamily, motherFamily) : undefined;
            const pairRecord = pairKey ? this.session.familySynergy.pairs[pairKey] : undefined;
            const epithetSynergyBonus = evaluateMarriageVitality({
                father,
                mother,
                hasCommonAncestor: false,
            }).synergyBonus;
            return computeFamilyCompatibilityK({
                fatherStats: percentView(father).stats,
                motherStats: percentView(mother).stats,
                pairRecord,
                epithetSynergyBonus,
            }).totalK;
        },
    });
    /** 舊培育畢業生的戰場外數值要畢業快照：接一次，所有走 StatLayers 的呼叫端都吃得到 */
    private readonly statSnapshots = setGraduationSnapshotSource((childId) => this.nurture.graduationStatsJsonOf(childId));
    /** loadUltimateDefinitions() 載入後的奧義母表（只留 id 與繼承基因）；子嗣奧義覺醒用 */
    private ultimateDefinitions: ChildUltimateDefinition[] = [];
    /** 奧義 id → 顯示名（PROG-2-1780）；loadUltimateDefinitions() 載入，含沒有繼承基因的奧義 */
    private ultimateNames = new Map<string, string>();
    /** loadFactorDictionary() 載入後的因子字典；結緣產生子嗣時用來補因子名稱與顏色 */
    private factorDictionary: FactorDictionary | undefined;
    /** loadHistoricalPairs() 載入後的史實配對表（KIN-02）；結緣契合與宿敵受孕率讀它 */
    private historicalPairs: HistoricalPairTable | undefined;
    /** 結緣（PROG-2-0045）：名冊與血統圖接線，亂數與季度取自 session */
    public readonly breeding = new BreedingService(this.rosterStore, BloodlineGraph.getInstance(), {
        isAdultHousehold: () => this.session.isAdultHousehold(),
        random: this.session.randomSource,
        currentSeason: () => this.session.gameTime.totalSeasonsElapsed,
        seasonConceptionMod: () => seasonModifiersOf(this.session.gameTime.currentSeason).conceptionMultiplier,
        getDictionary: () => this.factorDictionary,
        getFemaleSource: (uid) => this.session.femaleSources[uid] ?? null,
        getHistoricalPairs: () => this.historicalPairs,
        itemConceptionMod: () => fertilityConceptionMod(this.session.itemCount(ITEM_FERTILITY_ARMED) > 0),
        onBreedPerformed: () => this.session.clearFertilityArm(),
        clanPrestigeTier: () => this.session.clanPrestigeTier,
        relationLedger: this.session.relationEvents,
        getFamilySynergy: () => this.session.familySynergy,
        getParentMood: (id) => this.session.mind.moodOf(id),
        onMarriageConceived: (ctx) => this.session.onMarriageConceived(ctx),
        getClanTradition: () => this.session.clanTradition,
    });
    private bloodlineRulesLoaded = false;
    /** 退役教官卡 / 英靈卡來源；init() 之後才有（共用存檔後端）。培育畫面用它挑教官 */
    public legacy: LegacyService | null = null;
    public readonly ui = new UIManager();
    public readonly network = new NetworkService();
    public readonly sync = new SyncManager();
    /** 存檔線上同步（單機時仍建立，isOnline 為 false）；生活圈「我的作品」面板讀上次同步時間用 */
    public cloudSave: CloudSaveSync | null = null;
    /** 三國大腦中台 API facade：Cocos UI 只透過此服務呼叫 NPC brain，不直接散落 HTTP。 */
    public readonly npcDialogue = new NpcDialogueService();
    /** 玩家-武將互動記憶回寫 adapter：訂閱全域事件後 fire-and-forget 寫回 npc-brain。 */
    public readonly npcMemory = new NpcMemoryAdapter();
    /** 武將台詞 v2：推導參數、本機快取、友誼事件反應（PROG-2-9964）；前端只呼叫中台，不碰 AI 金鑰 */
    public readonly dialogue = new DialogueSystem();
    /** 音效系統：BGM、SFX、循環音效，含 50ms 防重複播放 */
    public readonly audio = new AudioSystem();
    /** 多國語系系統：t(key) 字串查詢 + 語系字型懶載入 / 卸載 */
    public readonly i18n = new I18nSystem();
    private readonly _tacticFallback = setTacticFallbackHost({ t: (key) => this.i18n.t(key), dev: DEV });
    /**
     * 動態飄字系統：傷害數字、狀態效果、提示文字統一入口。
     * 需在 UnitRenderer.initialize() 後呼叫 setup(uiRoot, camera, canvas) 才能運作。
     */
    public readonly floatText = new FloatTextSystem();
    /**
     * 材質 / Shader 管理系統：per-unit Material 實例、Shader 預熱、服裝染色。
     * 需在 BattleScene.start() 中：
     *   1. registerShader() 登錄所有 Shader
     *   2. await material.warmupCritical(this.node) 預熱
     *   3. bindUnit() + applyOutfit() 為每個 unit 套用服裝
     */
    public readonly material = new MaterialSystem();
    /**
     * 記憶體管理器：追蹤所有經 ResourceManager 、VfxComposerTool 等入口載入的資源。
     * 目前為純追蹤空殼，預留完整擴充點（LRU弱引用、場景切換批次釋放、記憶體上限警示）。
     * Unity 對照：Addressables 的 AssetReference 追蹤 + Unity Profiler Memory Tracker。
     */
    public readonly memory = new MemoryManager();
    /**
     * 技能演出系統：從 skills.json 讀取時間軸定義，依序播放動畫、VFX、音效、傷害與 Buff。
     * 使用前需先呼叫 action.registerSkills(defs)（在 ResourceManager 載入 skills.json 後）。
     * Unity 對照：PlayableDirector + Timeline，技能 track 以 atTime 定義觸發時序。
     */
    public readonly action = new ActionSystem();

    private initialized = false;

    public static getInstance(): ServiceLoader {
        if (!this.instance) {
            this.instance = new ServiceLoader();
        }
        return this.instance;
    }

    /**
     * 初始化所有服務。
     *
     * @param hostNode 宿主節點（AudioSystem 的 AudioSource 必須掛在活躍節點上）
     *                 若不傳入則 AudioSystem 無法初始化（音效功能停用）。
     */
    public initialize(hostNode?: Node): void {
        // 要在任何 Graphics 第一次繪製前裝上
        installSmallGraphicsBuffers();
        this.session.backHoursText = (hours) => {
            const text = this.i18n.t('life.where.back_hours', String(hours));
            return text === 'life.where.back_hours' ? `約 ${hours} 小時後回來` : text;
        };
        // 放最前面：LoginScene 先不帶節點初始化過，之後的呼叫會提早返回。只有帶節點（遊戲場景）才接，且只接一次
        if (hostNode) wireResourceHub(this.resource);
        if (this.initialized) {
            // 第一次初始化可能沒帶節點（或宿主已隨場景銷毀）；之後任何帶節點的呼叫都能把音源補掛回來
            if (hostNode && !this.audio.isReady()) this.audio.setup(hostNode);
            return;
        }

        // 效能觀察 HUD（左下角）：正式版預設關，?perf=1 開、?perf=0 關；只在首次初始化接一次
        const hudSearch = typeof location !== 'undefined' ? location.search : null;
        if (perfHudEnabledForBuild(hudSearch, !DEV)) startPerfHud();
        this.battle.setEventSystem(this.event);
        this.game.setEventSystem(this.event);
        // 戰場招式名走 i18n（battle.skill_name.<id>）；語系切換後 t() 即時反映
        setBattleSkillNameTranslator((key, ...args) => this.i18n.t(key, ...args));
        this.effect.setup(this.pool);
        // ResourceManager 連動 MemoryManager，使所有資源載入/釋放都通報記憶體管理器
        this.resource.bindMemoryManager(this.memory);
        // M8 P3: LRU 逐出時通知 ResourceManager 強制釋放快取，避免記憶體洩漏
        // Unity 對照：Addressables.Release(handle) 在 OnAssetUnloaded 回呼中執行
        this.memory.onAssetEvicted = (key: string) => {
            this.resource.forceRelease(key);
        };
        // AudioSystem 需要 Node 才能掛 AudioSource，僅在有宿主節點時初始化
        if (hostNode) {
            this.audio.setup(hostNode);
        } else {
            UCUFLogger.warn(LogCategory.LIFECYCLE, "[ServiceLoader] 未傳入 hostNode，AudioSystem 未初始化（音效功能停用）");
        }

        // 啟動跨平台網路偵測與自動離線佇列同步服務
        this.network.setup(this.event);
        this.sync.setup(this.event, this.network);
        this.npcMemory.setup(this.event, this.npcDialogue, this.sync);
        this.dialogue.setup(this.event, this.session, this.npcDialogue, () => this.sync.getMemorySaveId(), (generalId, text) => {
            const rawName = this.session.roster.find((g) => g.id === generalId)?.name
                ?? this.session.adultTemplateOf(generalId)?.name;
            const name = rawName !== undefined
                ? battleGeneralDisplayName(generalId, rawName, (key, zh) => this.i18n.tr(key, zh))
                : this.i18n.tr('ui.general.ux.id_unknown', '未知');
            this.event.emit("SHOW_TOAST", { message: `${name}：${text}`, duration: 4 });
        });

        // 長局主迴圈：名冊沿用 PlayerRosterService，存檔後端依平台選擇
        connectAmiPresence(() => this.session.hasMetAmi(), () => this.i18n.tr('ui.guide.unmet_name', '幫手'));
        // 學府的阿米提示只接給第一年新流程開出來的存檔；舊存檔維持原狀
        setAmiArrivalQuery(() => this.session.isReworkSave() && this.session.hasMetAmi());
        this.session.setEventEmitter(this.event);
        this.session.setRosterStore(this.rosterStore);
        this.session.setNurtureStatePort(this.nurture);
        this.bindSaveStorage();
        this.wireCloudSave();
        this.wireServerLink();
        this.wireSaveGuard();

        // 血統圖本身不依賴 cc，person-registry.json 由 ResourceManager 讀取
        BloodlineGraph.getInstance().setRegistryLoader(
            () => this.resource.loadJson<PersonRegistryData>('data/person-registry'),
        );

        // 讀檔完成處統一補血統圖：先載 person-registry（只載一次），再把名冊子嗣補回圖
        this.session.setPostLoadHook(async () => {
            await BloodlineGraph.getInstance().loadRegistry();
            this.breeding.syncGraphFromRoster();
        });

        this.initialized = true;
    }

    /** 本機 API 組合（存檔命令＋錢包命令）；bindSaveStorage() 建立，暫時狀態模式切換時重建 */
    private localApi: LocalApiBundle | null = null;
    /** B 級命令紀錄佇列（PROG-2-11662）；有伺服器位址時由 serverLink 上傳（PROG-2-12501） */
    private commandOutbox: CommandOutbox | null = null;
    /** 目前配表版本（PROG-2-12523）；applyRewardConfig 更新，命令紀錄的 configVer 讀它 */
    private configVer = configVerOf({ v: SERVER_CONFIG_BUNDLE_VERSION, reward: DEFAULT_REWARD_CONFIG });
    /** 目前生效的獎勵設定（基礎＋轉蛋池）；命令級別判斷用 */
    private effectiveReward: RewardConfigV1 = DEFAULT_REWARD_CONFIG;
    /** 遊戲伺服器連線（PROG-2-12501）；沒有伺服器位址、QA 存檔槽或暫時狀態時為 null＝單機 */
    private serverLink: ServerLink | null = null;
    /** 物品庫存設定（item-config.json，PROG-2-9203）；載入前用內建預設，API 重建時沿用 */
    private itemConfig: ItemConfigV1 = DEFAULT_ITEM_CONFIG;
    /** 學府支援卡資料（academy-support-cards.json，PROG-2-9240）；卡片的物品定義由此推導併入 itemConfig，不在 item-config.json 重複列 */
    private supportCards: SupportCardsConfigV1 = DEFAULT_SUPPORT_CARDS_CONFIG;
    /** 支援卡成長規則與經驗材料（support-rules.json，PROG-2-9241）；卡的 growth 與材料物品由此推導 */
    private supportRules: SupportRulesV1 = DEFAULT_SUPPORT_RULES;
    /** 獎勵設定（reward-config.json，PROG-2-9205）；載入前用空設定，API 重建時沿用 */
    private rewardConfig: RewardConfigV1 = DEFAULT_REWARD_CONFIG;
    private questConfig: QuestConfigV1 = DEFAULT_QUEST_CONFIG;
    /** 劇情設定（story-config.json，PROG-2-9208）；載入前用空設定，API 重建時沿用 */
    private storyConfig: StoryConfigV1 = DEFAULT_STORY_CONFIG;
    /** 場景綁定的權威錢包；API 重建時沿用 */
    private walletAuthority: WalletAuthority | null = null;

    /** 共通 API 入口：玩法與 UI 只透過它改重要數值與存檔（單機＝本機伺服器 adapter，之後可換網路 adapter） */
    public get api(): IApiClient {
        if (!this.localApi) throw new Error('[ServiceLoader] API 尚未初始化（先 init()）');
        return this.localApi.api;
    }

    /** 轉蛋獎池（GCH-R4）：開啟轉蛋畫面時才展開名冊載入，離開即釋放；非 null 時疊在基礎設定上 */
    private gachaRewardPools: RewardPoolDef[] | null = null;
    /** 發武將的宿主入口（kind "general" handler 用）；API 重建時沿用 */
    private generalGrantHost: GeneralGrantHost | null = null;

    /** 物品設定＝item-config.json＋支援卡與材料推導的物品定義；任一份重載後都要重新換入 */
    private applyItemConfig(): void {
        this.localApi?.setItemConfig(withSupportItems(this.itemConfig, this.supportCards, this.supportRules));
    }

    private applyRewardConfig(): void {
        const config = effectiveRewardConfig(this.rewardConfig, this.gachaRewardPools);
        this.effectiveReward = config;
        // 配表版本（PROG-2-12523）：命令紀錄帶它，伺服器依它從 R2 讀同一份獎池重演
        this.configVer = configVerOf({ v: SERVER_CONFIG_BUNDLE_VERSION, reward: config });
        this.localApi?.setRewardConfig(config);
    }

    /** 目前載入的支援卡表（教官池展開 itemQuery 與結果顯示用；唯讀） */
    public supportCardsConfig(): SupportCardsConfigV1 {
        return this.supportCards;
    }

    /** 目前載入的支援卡成長規則（重複卡傳承／學分；唯讀） */
    public supportRulesConfig(): SupportRulesV1 {
        return this.supportRules;
    }

    /** 換入（或釋放，傳 null）轉蛋獎池；不改基礎設定檔 */
    public setGachaRewardPools(pools: RewardPoolDef[] | null): void {
        this.gachaRewardPools = pools;
        this.applyRewardConfig();
    }

    /** 綁定發武將入口（kind "general"）；傳 null 解除。經宿主的名冊入口入冊，不直接寫存檔 */
    public bindGeneralGrantHost(host: GeneralGrantHost | null): void {
        this.generalGrantHost = host;
        if (host) this.localApi?.registerRewardEffect('general', createGeneralGrantHandler(host));
    }

    /** 場景在建好錢包服務後綁定權威錢包；可重複呼叫（換場景時換成新的服務） */
    public bindWalletAuthority(wallet: WalletAuthority | null): void {
        this.walletAuthority = wallet;
        this.localApi?.setWallet(this.routedWallet());
    }

    /** 轉蛋錢包加上家族銀兩幣別（silver 走家族帳本，其餘照舊；PROG-2-9591） */
    private routedWallet(): WalletAuthority {
        return new SilverRoutedWallet(this.walletAuthority, this.session.silverLedger);
    }

    /** 生活圈／雜貨鋪共用的錢包檢視（銀兩走家族帳本；同一份 silverLedger 與權威錢包，不另存餘額） */
    public get wallet(): SilverRoutedWallet {
        return new SilverRoutedWallet(this.walletAuthority, this.session.silverLedger);
    }

    /** 生活作品帳本（與 session.lifeWorks 同一實例，唯讀取得） */
    public get lifeWorks() {
        return this.session.lifeWorks;
    }

    /** 偵錯宿主（PROG-2-9192）：大廳場景只在網址帶 qa 參數時綁定；API 重建時沿用，沒綁定時 debug.fastForward 回 E107 */
    private debugHost: DebugHost | null = null;

    public bindDebugHost(host: DebugHost | null): void {
        this.debugHost = host;
        this.localApi?.setDebugHost(host);
    }

    /** 合併偵錯宿主能力（測試工具 2.0；PROG-2-9858）：場景與測試工具各提供不同能力，互不覆蓋；傳 null 清空 */
    public extendDebugHost(partial: DebugHost | null): void {
        this.bindDebugHost(partial === null ? null : { ...(this.debugHost ?? {}), ...partial });
    }

    /**
     * 線上同步接線：存檔後送 delta（只在設定同步伺服器時）、衝突事件取代記憶體存檔並提示玩家。
     * 單機模式沒有伺服器位址，CloudSaveSync 會整段略過，不送網路。
     */
    private wireCloudSave(): void {
        const lifeHeldBackRoots = (): readonly string[] => unionHeldBackRoots(unionHeldBackRoots(FIRST_YEAR_SAVE_HELD_BACK_ROOTS, INTEL_SAVE_HELD_BACK_ROOTS), unionHeldBackRoots(unionHeldBackRoots(lifeBondsHeldBackRoots(), lifeStoryHeldBackRoots()), unionHeldBackRoots(BATTLE_RESUME_HELD_BACK_ROOTS, this.session.unknownSaveRoots())));
        const cloud = new CloudSaveSync(this.sync, this.session, () => {
            this.event.emit('SHOW_TOAST', { message: this.i18n.t('toast.save_synced_latest'), duration: 3 });
        }, lifeHeldBackRoots, () => { this.event.emit(EVENT_SAVE_APPLY_FAILED); });
        // 生活圈結親生子旗標（PROG-2-12616）與事件紀錄旗標（lifeStory、lifeGossip）各自關閉時，對應欄位只留本機；兩者取聯集
        this.sync.setHeldBackRoots(lifeHeldBackRoots);
        this.cloudSave = cloud;
        this.event.on(GAME_SESSION_EVENTS.Loaded, (snapshot: PlayerSaveSnapshot) => cloud.onLoaded(snapshot));
        this.event.on(GAME_SESSION_EVENTS.Saved, (snapshot: PlayerSaveSnapshot) => { void cloud.onSaved(snapshot); });
        this.event.on(EVENT_SAVE_CONFLICT_RESOLVED, (outcome: SaveSyncOutcome) => { void cloud.onConflictResolved(outcome); });
    }

    /**
     * 遊戲伺服器連線（PROG-2-12501）：位址規則見 GameApiEndpoint（本機開發主機預設連 server-cf `npm run dev`）。
     * QA 存檔槽與暫時狀態不連，避免測試存檔的命令上傳到正式帳號。
     */
    /**
     * gems 抽改問伺服器的掛鉤（PROG-2-12528）；沒設伺服器位址（純單機版）回 null，轉蛋照舊本機抽。
     * 帶目前配表版本，伺服器對不上會回 E703。
     */
    public serverGachaRoll(): ServerRollFn | null {
        const link = this.serverLink;
        if (!link) return null;
        return (args) => link.serverRoll(args, this.configVer);
    }

    /** gems 池天命兌換問伺服器（PROG-2-12541）；沒有伺服器回 null（照舊本機兌換） */
    public serverGachaRedeem(): ServerRedeemFn | null {
        const link = this.serverLink;
        if (!link) return null;
        return (args) => link.serverRedeem(args, this.configVer);
    }

    /** 舊保底交給伺服器（PROG-2-12542）；沒有伺服器回 null */
    public serverLegacyPityImport(): LegacyPityImportFn | null {
        const link = this.serverLink;
        if (!link) return null;
        return (poolId, counters) => link.importLegacyPity(poolId, counters, this.configVer);
    }

    private createServerLink(outbox: CommandOutbox): ServerLink | null {
        if (this.ephemeralStorage || this.qaSavePrefix) return null;
        const baseUrl = resolveGameApiBaseUrl(readGameApiEnv());
        const fetchFn = (globalThis as { fetch?: unknown }).fetch;
        const storage = defaultKeyValueStore();
        if (!baseUrl || typeof fetchFn !== "function" || !storage) return null;
        // cc.sys.os 的 iOS 值為字串 'iOS'（sys.OS.IOS）
        const platform = !sys.isNative ? "web" : (sys as { os?: string }).os === "iOS" ? "ios" : "android";
        return new ServerLink({
            baseUrl,
            fetch: fetchFn.bind(globalThis) as ConstructorParameters<typeof ServerLink>[0]["fetch"],
            platform,
            clientVersion: GAME_VERSION_LABEL,
            storage,
            outbox,
            writable: () => this.saveService?.writable() ?? Promise.resolve(true),
            blocked: () => this.saveService?.saveBlocked ?? false,
        });
    }

    /** 開局讀檔後與每次存檔後同步一輪：種子池先存回本機，再上傳命令、補種子；連不上就靜默留待下次 */
    private wireServerLink(): void {
        const syncNow = (): void => {
            const link = this.serverLink;
            if (!link) return;
            link.saveSeedPool();
            void link.sync().then((report) => {
                if (report.upload.kind === "rejected") {
                    UCUFLogger.warn(LogCategory.DATA, `[ServiceLoader] 伺服器拒收命令紀錄：${report.upload.errorCode ?? "unknown"}`);
                }
            }).catch((e) => UCUFLogger.warn(LogCategory.DATA, "[ServiceLoader] 伺服器同步失敗", e));
        };
        this.event.on(GAME_SESSION_EVENTS.Loaded, syncNow);
        this.event.on(GAME_SESSION_EVENTS.Saved, syncNow);
    }

    private saveService: PlayerSaveService | null = null;

    /** 存檔保護開關（?saveGuard=1，只在預覽模式） */
    private get saveGuard(): boolean {
        return saveGuardEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);
    }
    /** 永久儲存申請結果；開關關閉或原生平台為 null */
    public persistResult: Promise<PersistResult> | null = null;
    private saveGuardWired = false;
    private commandsRunning = 0;

    /** 啟動時申請永久儲存，切背景（EVENT_HIDE／pagehide）立刻落盤 */
    private wireSaveGuard(): void {
        if (!this.saveGuard || this.saveGuardWired) return;
        this.saveGuardWired = true;
        const env = globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } }; addEventListener?: (type: string, listener: () => void) => void };
        if (!sys.isNative) this.persistResult = requestPersistentStorage(env.navigator?.storage, defaultKeyValueStore());
        const flush = createBackgroundSaver(
            () => !this.saveBlocked && this.commandsRunning === 0 && this.scene.getTargetScene().name !== SceneName.Battle && this.session.backgroundSaveReady,
            () => this.session.save(),
        );
        const onHide = (): void => { void flush(); };
        (game as unknown as { on?: (type: string, listener: () => void) => void }).on?.(Game?.EVENT_HIDE, onHide);
        env.addEventListener?.('pagehide', onHide);
    }

    /** 命令執行到一半（扣款與入帳之間）不落盤；只在開關打開時包 */
    private trackCommands(api: { cmd: (...args: any[]) => Promise<any> }): void {
        const cmd = api.cmd.bind(api);
        api.cmd = async (...args: any[]) => {
            // 一般存檔本身不算（它進行中又有新進度時，切背景仍要再寫）
            if (args[0] === 'save.write') return cmd(...args);
            this.commandsRunning += 1;
            try { return await cmd(...args); } finally { this.commandsRunning -= 1; }
        };
    }

    /** 這次開機是否接回了上次沒換完的那局（PROG-2-12456）；讀過一次存檔後才有結果，標題用來提示玩家 */
    public get saveReattached(): boolean {
        return this.saveService?.reattachedFromSwap() ?? false;
    }

    /** 存檔是否暫停中（畫面端常駐提示用） */
    private _volatileSave = false;
    /** 這個環境存不了進度（不含 QA 暫時狀態，那是刻意的） */
    public get saveNotPersistent(): boolean { return this._volatileSave && !this.ephemeralStorage; }

    public get saveBlocked(): boolean {
        return this.saveService?.saveBlocked ?? false;
    }

    /** 暫停原因是另一個分頁有較新的進度（提示字要請玩家重新整理） */
    /** 現在比一次版本戳：另一個分頁是否已有較新的進度 */
    public async checkStaleTab(): Promise<boolean> {
        await this.saveService?.writable();
        return this.saveStaleTab;
    }

    public get saveStaleTab(): boolean {
        return this.saveService?.staleTab ?? false;
    }

    /** 讀不出舊檔、玩家二次確認重新開始（見 PlayerSaveService.abandonUnreadableSave） */
    public async abandonUnreadableSave(): Promise<boolean> {
        return (await this.saveService?.abandonUnreadableSave()) ?? false;
    }

    /** 存檔與退役歸檔共用同一個儲存後端（key 不同，不會互蓋）；初始化與切換暫時狀態時呼叫 */
    private bindSaveStorage(): void {
        const storageAdapter = this.createSaveStorageAdapter();
        // 共通 API（PROG-2-9201）：存檔寫入與讀取都走本機伺服器 adapter 的 save.* 命令；GameSession 不直接碰存檔後端
        // 命令 outbox（PROG-2-11662）：B 級命令紀錄跟存檔同一次寫入；讀檔還原後紀錄序號接著往下編
        const outbox = new CommandOutbox();
        this.commandOutbox = outbox;
        const saveService = new PlayerSaveService(storageAdapter, undefined, this.saveGuard);
        this.sync.setRetiredGameCheck((gameId) => saveService.isRetiredGame(gameId));
        this.saveService = saveService;
        // 封鎖中的分頁（讀檔失敗、另一分頁較新）：名冊快取、同步紀錄、附屬鍵一起停寫
        PlayerRosterService.setWriteBlock(() => saveService.rosterBlocked);
        this.sync.setWriteGate(() => saveService.writable());
        const store = new OutboxSaveStore(saveService, outbox, (seq) => this.localApi?.api.syncRecordSeq(seq));
        // 遊戲伺服器（PROG-2-12501）：只有正式存檔才連；種子池交給本機 adapter，擲骰取伺服器預發種子
        this.serverLink = this.createServerLink(outbox);
        // 通商刷新令扣玉璧改由伺服器決定（PROG-2-12550）；純單機版沒有 serverLink，照舊本機扣
        const rivalLink = this.serverLink;
        this.session.setServerRivalRefresh(rivalLink ? (args) => rivalLink.serverRivalRefresh(args) : null);
        this.localApi = createLocalApi(store, {
            onCommandRecord: (record) => outbox.append(record),
            configVer: () => this.configVer,
            // 免費獎池的抽獎是 B 級：寫命令紀錄、取伺服器種子、上傳給伺服器重演；收 gems 的是 A 級（PROG-2-12525）
            tierContext: rewardTierContext(() => this.effectiveReward),
            ...(this.serverLink ? { seedPool: this.serverLink.seedPool } : {}),
        });
        // 領獎：入帳和「已領」紀錄同一筆存檔
        holdSavesOnRewardCommands(this.localApi.api, () => this.session);
        if (this.saveGuard) this.trackCommands(this.localApi.api as unknown as { cmd: (...args: any[]) => Promise<any> });
        // 重新開始／還原上一局（PROG-2-12361）：畫面走 save.restart* 命令，備份與清除由同一個存檔服務執行
        this.localApi.setSaveRestartHost(saveService);
        this.localApi.setWallet(this.routedWallet());
        this.localApi.setDebugHost(this.debugHost);
        // 技能命令（PROG-2-9204）：持有與學習權威由 GameSession 提供，結業戰法經 skill.grant 寫入
        this.localApi.setSkillHost(this.session.skillHost);
        this.session.setSkillApi(this.localApi.api);
        // 掛單（PROG-2-12510）：市集看板讀 market.list.query，宿主沒綁會回「掛單宿主尚未綁定」而永遠是空的
        this.localApi.setMarketHost(this.session.marketHost);
        // 他國通商（PROG-2-12551）：走 rival.trade 命令，成交後寫紀錄上傳，伺服器重演價格與次數
        this.localApi.setRivalTradeHost(this.session.rivalTradeHost);
        // 人員占用（PROG-2-9207）：登記表（academy／mentorAssign）＋六處唯讀轉接器由 GameSession 提供，寫入走 occupancy.* 命令
        this.localApi.setOccupancyHost(this.session.occupancyHost);
        // 家族（PROG-2-9582）：配偶納入名冊走 family.enrollSpouse，上限與去重由 GameSession 判定
        this.localApi.setFamilyHost({
            // 家族設定是延遲載入（loadBloodlineRuleTables）；入口命令先等它載好，避免流程在設定前到達而誤判 FAMILY_NO_CONFIG
            enrollGeneratedSpouse: async (slot) => {
                await this.loadBloodlineRuleTables();
                return this.session.spouseHost.enrollGeneratedSpouse(slot);
            },
            enrollBond: async (generalId) => { await this.loadBloodlineRuleTables(); return this.session.spouseHost.enrollBond(generalId); },
            enrollDiplomatic: async (nationId) => { await this.loadBloodlineRuleTables(); return this.session.spouseHost.enrollDiplomatic(nationId); },
            matchmakerOffer: async () => { await this.loadBloodlineRuleTables(); return this.session.spouseHost.matchmakerOffer(); },
            enrollMatchmaker: async (pick) => { await this.loadBloodlineRuleTables(); return this.session.spouseHost.enrollMatchmaker(pick); },
            enrollClanProposal: async (proposalId) => { await this.loadBloodlineRuleTables(); return this.session.spouseHost.enrollClanProposal(proposalId); },
        });
        // 子嗣成長帳本（PROG-2-10058）：親子好感、小名碎片、同窗好友只讀命令；寫入由 GameSession 權威入帳
        this.localApi.setChildGrowthHost(this.session.childGrowthHost);
        // 學府修業（PROG-2-9215）：紀錄讀寫（save.read／save.write domain=academy）與種子簽發（rng.issueSeed）由 GameSession 提供
        this.localApi.setAcademyHost(this.session.academyHost);
        // 糧草入帳（grain.grant）：府庫軍糧由 GameSession 權威寫入；每次呼叫才取 session，讀檔換局後仍指向現行 session
        this.localApi.setGrainHost({ creditMilitaryFood: (amount) => this.session.creditMilitaryFood(amount) });
        // 物品庫存（PROG-2-9203）：家庭倉庫＝玩家庫存表；季結的定期發放與入學／退還都走 item.* 命令
        this.applyItemConfig();
        this.localApi.setItemAuthority(this.session.itemAuthority());
        // 收藏／圖鑑（COL）：狀態存在 GameSession，隨存檔 collectionState 保存
        this.localApi.setCollectionAuthority(this.session.collectionAuthority());
        this.session.setItemApi(this.localApi.api);
        this.session.setMarketSellSink((ctx) => this.localApi?.setMarketSellContext(ctx));
        // 雜貨鋪買賣成功記入主公小事（DailyLordNews 的 trade）
        this.localApi?.setLordDeedHook(() => this.session.recordLordDeed('trade'));
        // 獎勵 base（PROG-2-9205）：獎池／套件設定、亂數會話與保底存在 GameSession，戰後里程碑獎勵走 reward.claim
        this.applyRewardConfig();
        // 支援卡發放（PROG-2-9242）：入學／傳承／傳承滿轉學分都走 item.* 命令；卡表與規則用 getter，設定重載後立即生效
        this.localApi.registerRewardEffect(SUPPORT_CARD_EFFECT_KIND, createSupportCardHandler(() => ({ cards: this.supportCards, rules: this.supportRules })));
        // 台詞成就「有感而發」（PROG-2-9864）：效果 insight 只加友誼（走友誼框架），成就與已見紀錄由 recordInsightDialogue 寫進 rewardMeta
        // 糧草獎勵（出巡盲盒）：府庫軍糧入帳，滿倉截斷以實際入帳量為準；失敗回滾時扣回
        this.localApi.registerRewardEffect('grain', (effect) => {
            const amount = typeof effect.amount === 'number' ? Math.trunc(effect.amount) : 0;
            if (amount <= 0) throw new Error('grain 效果缺少糧草量');
            const { applied } = this.session.creditMilitaryFood(amount);
            return {
                applied: { ...effect, amount: applied },
                trace: [`GRAIN+${applied}`],
                undo: async () => { this.session.creditMilitaryFood(-applied); },
            };
        });
        // 出巡盲盒的其餘獎項：名聲、城市兵源、官職經驗、武將生平功業（實際入帳量為準，見 OutingBoxEffects）
        registerOutingBoxEffects((kind, handler) => this.localApi!.registerRewardEffect(kind, handler), this.session);
        this.localApi.registerRewardEffect('insight', (effect, env) => {
            const generalId = env.source?.ref ?? '';
            const amount = typeof effect.friendship === 'number' ? effect.friendship : 0;
            if (!generalId || amount <= 0) throw new Error('insight 效果缺少武將 id 或友誼量');
            // 頓悟首次是劇情一次性獎勵，不受每季好感上限
            const reason = effect.tier === 'first' ? 'insight:first' : 'insight';
            FriendshipService.getInstance().add(generalId, amount, reason);
            return {
                applied: effect,
                trace: [`FRIENDSHIP+${amount}`],
                events: [{ evt: 'insight.granted', data: { generalId, tier: effect.tier ?? null, friendship: amount } }],
                undo: async () => { FriendshipService.getInstance().add(generalId, -amount, `${reason}:undo`); },
            };
        });
        // 新手樂趣 FUN-01／FUN-03（PROG-2-10177）：親子好感與武將友誼都走獎勵框架，對象由 source.ref 帶入；已到上限時 applied 為 0（仍播放、不浮字）
        this.localApi.registerRewardEffect('childBond', (effect, env) => {
            const childId = env.source?.ref ?? '';
            const amount = typeof effect.amount === 'number' ? effect.amount : 0;
            if (!childId || amount <= 0) throw new Error('childBond 效果缺少孩子 id 或好感量');
            const applied = this.session.grantChildFavor(childId, amount);
            return {
                applied: { ...effect, amount: applied },
                trace: [`CHILD_BOND+${applied}`],
                undo: async () => { this.session.grantChildFavor(childId, -applied); },
            };
        });
        this.localApi.registerRewardEffect('friendship', (effect, env) => {
            const generalId = env.source?.ref ?? '';
            const amount = typeof effect.amount === 'number' ? effect.amount : 0;
            if (!generalId || amount <= 0) throw new Error('friendship 效果缺少武將 id 或友誼量');
            FriendshipService.getInstance().add(generalId, amount, 'fun03');
            return {
                applied: effect,
                trace: [`FRIENDSHIP+${amount}`],
                undo: async () => { FriendshipService.getInstance().add(generalId, -amount, 'fun03:undo'); },
            };
        });
        // 待產期家庭小事件 FUN-05（PROG-2-10327）：夫妻好感與小名權重走獎勵框架，對象（母親）由 source.ref 帶入；友誼沿用上面的 friendship
        this.localApi.registerRewardEffect('spouseBond', (effect, env) => {
            const motherId = env.source?.ref ?? '';
            const amount = typeof effect.amount === 'number' ? effect.amount : 0;
            if (!motherId || amount <= 0) throw new Error('spouseBond 效果缺少母親 id 或好感量');
            const applied = this.session.grantSpouseBond(motherId, amount);
            return {
                applied: { ...effect, amount: applied },
                trace: [`SPOUSE_BOND+${applied}`],
                undo: async () => { this.session.grantSpouseBond(motherId, -applied); },
            };
        });
        this.localApi.registerRewardEffect('prenatalNickname', (effect, env) => {
            const motherId = env.source?.ref ?? '';
            const weight = typeof effect.weight === 'number' ? effect.weight : 0;
            if (!motherId || weight <= 0) throw new Error('prenatalNickname 效果缺少母親 id 或權重');
            const applied = this.session.grantPrenatalNicknameWeight(motherId, weight);
            return {
                applied: { ...effect, weight: applied },
                trace: [`NICKNAME_WEIGHT+${applied}`],
                undo: async () => { this.session.grantPrenatalNicknameWeight(motherId, -applied); },
            };
        });
        if (this.generalGrantHost) this.localApi.registerRewardEffect('general', createGeneralGrantHandler(this.generalGrantHost));
        this.localApi.setRewardAuthority(this.session.rewardAuthority());
        this.session.setRewardApi(this.localApi.api);
        this.session.setRewardReady(() => this.loadRewardConfig());
        // 任務 base（PROG-2-9209 QST-M）：定義與實例狀態；academy 種類 adapter 先掛預設（A0 接學府結業評級時再換），結算走 reward.claim、占用走 occupancy.*
        this.localApi.setQuestConfig(this.questConfig);
        this.localApi.setQuestAuthority(this.session.questAuthority());
        this.localApi.registerQuestKind(createAcademyQuestAdapter());
        // 劇情 base（PROG-2-9208）：劇本設定與旗標、已看、打斷佇列存在 GameSession
        this.localApi.setStoryConfig(this.storyConfig);
        this.localApi.setStoryAuthority(this.session.storyAuthority());
        this.session.setSaveService(new ApiSaveGateway(this.localApi.api, saveService));
        // 退役 / 死亡歸檔 / 季結排程與存檔共用同一個儲存後端（key 不同，不會互蓋）
        this.legacy = new LegacyService(new GuardedStorageAdapter(storageAdapter, () => saveService.writable()));
        this.session.setLifecycle(this.legacy);
    }

    /**
     * 改用暫時狀態（PROG-2-9127）：存檔後端換成記憶體、名冊不讀寫 localStorage，離開頁面即消失。
     * 只給網頁 `?qaBattle=1` 直進戰場入口使用；初始化前後呼叫皆可，重複呼叫無副作用。
     */
    public useEphemeralStorage(): void {
        if (this.ephemeralStorage) return;
        this.ephemeralStorage = true;
        if (this.initialized) this.bindSaveStorage();
    }

    /**
     * 啟用 QA 隔離存檔槽：IndexedDB 存檔與武將名冊 key 都加前綴，不讀寫正式存檔，從新手局開始。
     * 呼叫端（QaSaveEntry）已確認預覽模式；初始化前後呼叫皆可，重複呼叫無副作用。
     */
    public useQaSaveSlot(prefix: string): void {
        if (!prefix || this.qaSavePrefix === prefix) return;
        this.qaSavePrefix = prefix;
        setRosterKeyPrefix(prefix);
        if (this.initialized) this.bindSaveStorage();
    }

    /**
     * 選擇玩家存檔後端：瀏覽器用 IndexedDB；原生 SQLite 尚未接線前先用記憶體並警告。
     * 暫時狀態模式一律用記憶體。
     */
    private createSaveStorageAdapter(): DataStorageAdapter {
        if (this.ephemeralStorage) return new MemoryStorageAdapter();
        if (!sys.isNative && typeof indexedDB !== "undefined") {
            const idb = new IndexedDbAdapter();
            return this.qaSavePrefix ? new PrefixedStorageAdapter(idb, this.qaSavePrefix) : idb;
        }
        this._volatileSave = true;
        UCUFLogger.warn(LogCategory.DATA, "[ServiceLoader] 目前平台沒有可用的持久化存檔後端，改用記憶體暫存（重開後不會保留）");
        return new MemoryStorageAdapter();
    }

    /**
     * 載入因子字典，讓 5 歲開獎的宿命建議能依因子分武 / 文。
     * 沒載入時宿命建議退回只看五維，不會中斷遊戲。
     */
    /** 載入暫定史實配對名單（KIN-02）；失敗時退回沒有配對，契合與宿敵效果不生效 */
    public async loadHistoricalPairs(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<unknown>('data/historical-relations');
            this.historicalPairs = HistoricalPairTable.load(raw).table;
            // 人生檔案的史實底稿：種子讀不到就只用既有配對
            const seeds = await this.resource.loadJson<unknown>('data/hero-relationship-seeds-v1').catch((): null => null);
            this.session.setLifeRelationSeeds(adaptRelationSeeds(seeds, raw));
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] historical-relations.json 載入失敗，史實配對暫不生效:', e);
        }
    }

    /** 已載入的史實配對表；未載入或失敗時為 null（戰場合攻讀它） */
    public historicalPairTable(): HistoricalPairTable | null {
        return this.historicalPairs ?? null;
    }

    /** 極速決戰設定（每日免費次數、軍令狀耗量、預備兵力係數，PROG-2-9709）：大廳與戰場開場各呼叫一次；讀不到沿用內建預設 */
    public async loadQuickResolveConfig(): Promise<void> {
        try {
            configureQuickResolve(await this.resource.loadJson<unknown>(QUICK_RESOLVE_CONFIG_JSON));
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] quick-resolve-config.json 載入失敗，退回內建預設:', e);
        }
    }

    /**
     * 台詞成就「有感而發」（PROG-2-9864）：玩家觸發台詞中台並取得非降級台詞後呼叫。
     * 先在權威端判定新台詞與次數上限（寫進 rewardMeta.insight），再走 reward.claim 入帳；入帳失敗就還原狀態。
     * dayKey 為本機日期 YYYY-MM-DD。
     */
    public async recordInsightDialogue(generalId: string, text: string, dayKey: string): Promise<{ decision: InsightDecision; badgeId: string | null }> {
        const cfg: InsightConfigV1 = this.rewardConfig.insight ?? DEFAULT_INSIGHT_CONFIG;
        const authority = this.session.rewardAuthority();
        const prev = authority.meta();
        const ev = evaluateInsight(prev.insight, generalId, text, dayKey, cfg);
        if (ev.decision === 'none') return { decision: 'none', badgeId: null };
        authority.setMeta({ ...prev, insight: ev.next });
        if (ev.decision === 'capped') return { decision: 'capped', badgeId: null };
        const bundleId = ev.decision === 'first' ? cfg.firstBundle : cfg.stepBundle;
        const res = await this.api.cmd('reward.claim', {
            bundleId, grantKey: `insight:${generalId}:${ev.fingerprint}`, source: { kind: 'insight', ref: generalId },
        });
        if (isApiFail(res)) {
            authority.setMeta(prev);
            return { decision: 'none', badgeId: null };
        }
        return { decision: ev.decision, badgeId: ev.decision === 'first' ? (ev.next.achieved[generalId]?.badgeId ?? null) : null };
    }

    /** NPC 好友教官清單（MENT-14 MVP）：資料表載入失敗時清單為空，借用入口不可用 */
    public async loadNpcFriendMentors(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<{ data?: unknown[] }>('data/npc-friend-mentors');
            this.session.setNpcFriendMentors(parseNpcFriendMentors(raw));
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] npc-friend-mentors.json 載入失敗，好友借用清單為空:', e);
        }
    }

    /** 載入奧義母表的 id 與 inheritanceGeneId；失敗時子嗣奧義覺醒不擲骰，其餘培育不受影響。 */
    public ultimateNameOf(ultimateId: string): string | undefined {
        return this.ultimateNames.get(ultimateId);
    }

    public async loadUltimateDefinitions(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<{ data?: Array<{ id?: unknown; name?: unknown; inheritanceGeneId?: unknown }> }>('data/master/ultimate-definitions');
            this.ultimateNames = new Map((raw?.data ?? [])
                .filter((d) => typeof d.id === 'string' && typeof d.name === 'string')
                .map((d) => [d.id as string, d.name as string]));
            this.ultimateDefinitions = (raw?.data ?? [])
                .filter((d): d is { id: string; inheritanceGeneId: string } => typeof d.id === 'string' && typeof d.inheritanceGeneId === 'string')
                .map((d) => ({ ultimateId: d.id, inheritanceGeneId: d.inheritanceGeneId }));
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] ultimate-definitions.json 載入失敗，子嗣奧義覺醒停用:', e);
        }
    }

    public async loadFactorDictionary(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<{ data?: [] }>('data/master/gene-dictionary');
            this.factorDictionary = buildFactorDictionary(raw as Parameters<typeof buildFactorDictionary>[0]);
            this.session.setFactorDictionary(this.factorDictionary);
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] gene-dictionary.json 載入失敗，宿命建議退回只看五維:', e);
        }
    }

    private rewardConfigLoad: Promise<void> | null = null;

    /** 只載獎勵表（登入類獎勵在大廳讀檔當下就要發，不能等整批規則表）；併發共用一次，失敗下次重試 */
    public loadRewardConfig(): Promise<void> {
        if (this.rewardConfig !== DEFAULT_REWARD_CONFIG) return Promise.resolve();
        this.rewardConfigLoad ??= this.resource.loadJson<unknown>(REWARD_CONFIG_JSON)
            .then((raw) => { if (raw) { this.rewardConfig = normalizeRewardConfig(raw); this.applyRewardConfig(); } })
            .finally(() => { this.rewardConfigLoad = null; });
        return this.rewardConfigLoad;
    }

    /** 載入血統規則資料表（適性繼承、門風契合 K、生平閱歷白因子，PROG-2-9168）；單表失敗時退回預設值 */
    public async loadBloodlineRuleTables(force = false): Promise<void> {
        if (this.bloodlineRulesLoaded && !force) return;
        const loadSafe = async <T>(path: string, apply: (raw: T) => void): Promise<void> => {
            try {
                const raw = await this.resource.loadJson<T>(path);
                if (raw) apply(raw);
            } catch (e) {
                UCUFLogger.warn(LogCategory.DATA, `[ServiceLoader] ${path}.json 載入失敗，退回內建預設:`, e);
            }
        };
        // 學府成就的兩個全域分類不靠外部檔，先掛上；童言圖鑑載入後會連同它們一起重設
        this.localApi?.setCollectionConfig({ schema: 'collection-def.v1', collections: [...buildAcademyAchievementCollectionDefs(), ...this.keepsakeShelfDefs()] });
        await Promise.all([
            loadSafe<Partial<ChildAptitudeRulesConfig>>(CHILD_APTITUDE_RULES_JSON, configureChildAptitudeRules),
            loadSafe<Partial<FamilyCompatibilityRulesConfig>>(FAMILY_COMPATIBILITY_RULES_JSON, configureFamilyCompatibilityRules),
            loadSafe<Partial<WhiteFactorAchievementsConfig>>(WHITE_FACTOR_ACHIEVEMENTS_JSON, configureWhiteFactorAchievements),
            loadSafe<Partial<BloodlineResonanceRulesConfig>>(BLOODLINE_RESONANCE_RULES_JSON, configureBloodlineResonanceRules),
            loadSafe<Partial<FamilyMilestoneRulesConfig>>(FAMILY_MILESTONE_RULES_JSON, configureFamilyMilestoneRules),
            loadSafe<Partial<MindMarriageRulesConfig>>(MIND_MARRIAGE_RULES_JSON, configureMindMarriageRules),
            loadSafe<Partial<AcademyInheritMarksConfig>>(ACADEMY_INHERIT_MARKS_JSON, configureAcademyInheritMarks),
            loadSafe<Partial<AcademyEnrollRulesConfig>>(ACADEMY_ENROLL_RULES_JSON, configureAcademyEnrollRules),
            loadSafe<unknown>(ACADEMY_WHIMSY_JSON, (raw) => {
                configureAcademyWhimsy(raw);
                // 童言圖鑑掛上收藏框架（collection.unlock 要查得到分類與條目）
                const cfg = academyWhimsyConfig();
                this.localApi?.setCollectionConfig({ schema: 'collection-def.v1', collections: [buildAcademyWhimsyCollectionDef(cfg.collectionId, cfg.entries), ...buildAcademyAchievementCollectionDefs(), ...this.keepsakeShelfDefs()] });
            }),
            loadSafe<Partial<TroopLossRulesConfig>>(TROOP_LOSS_RULES_JSON, configureTroopLossRules),
            loadSafe<unknown>(STORY_CONFIG_JSON, (raw) => { this.storyConfig = normalizeStoryConfig(raw); this.localApi?.setStoryConfig(this.storyConfig); configureAcademyStories(this.storyConfig); }),
            loadSafe<unknown>(DIALOGUE_MOOD_RULES_JSON, (raw) => { this.dialogue.setRules(raw); }),
            loadSafe<unknown>(FRIENDSHIP_ACTION_WEIGHTS_JSON, (raw) => { this.session.setFriendshipWeights(raw); }),
            loadSafe<unknown>(REWARD_CONFIG_JSON, (raw) => { this.rewardConfig = normalizeRewardConfig(raw); this.applyRewardConfig(); }),
            loadSafe<unknown>(FUN_STAGE_LINES_JSON, (raw) => { setStageLines(normalizeStageLines(raw)); }),
            loadSafe<unknown>(QUEST_CONFIG_JSON, (raw) => { this.questConfig = normalizeQuestConfig(raw); this.localApi?.setQuestConfig(this.questConfig); }),
            loadSafe<unknown>(CURRENCY_EXCHANGE_JSON, (raw) => { setCurrencyExchangeConfig(raw); }),
            loadSafe<unknown>(LIFE_MARKET_SELL_JSON, (raw) => { this.localApi?.setLifeMarketSellConfig(raw); }),
            loadSafe<unknown>(MARKET_PRICE_FLUCTUATION_JSON, (raw) => { this.localApi?.setMarketPriceConfig(raw); }),
            loadSafe<unknown>(ITEM_CONFIG_JSON, (raw) => { this.itemConfig = normalizeItemConfig(raw); this.applyItemConfig(); }),
            loadSafe<unknown>(SUPPORT_CARDS_JSON, (raw) => { this.supportCards = normalizeSupportCards(raw); this.applyItemConfig(); }),
            loadSafe<unknown>(SUPPORT_RULES_JSON, (raw) => { this.supportRules = normalizeSupportRules(raw); this.applyItemConfig(); }),
            loadSafe<Partial<MarriageVitalityRulesConfig>>(MARRIAGE_VITALITY_RULES_JSON, configureMarriageVitalityRules),
            loadSafe<Partial<ClanLineageRulesConfig>>(CLAN_LINEAGE_RULES_JSON, configureClanLineageRules),
        ]);
        // 家族設定（PROG-2-9441 F1）：缺檔或缺欄位 fail-fast，不退回預設（與上面 loadSafe 的容錯刻意不同）
        this.session.configureFamily(await this.resource.loadJson<unknown>(FAMILY_CONFIG_JSON));
        // 人員占用互斥矩陣（PROG-2-9442）：同樣 fail-fast，規則只在 JSON
        this.session.configureOccupancyMatrix(await this.resource.loadJson<unknown>(OCCUPANCY_MATRIX_JSON));
        this.bloodlineRulesLoaded = true;
    }

    /**
     * 結緣畫面開啟前呼叫：載入因子字典與 person-registry.json，再把名冊裡已出生的子嗣補回血統圖。
     * 讀檔時已由 session 的讀檔後處理補過一次；這裡再同步是給新局（沒有讀檔）的初代武將補虛擬祖先，重複呼叫不會重複登記。
     */
    public async prepareBreeding(): Promise<void> {
        await this.loadBloodlineRuleTables();
        if (!this.factorDictionary) {
            await this.loadFactorDictionary();
        }
        if (this.ultimateDefinitions.length === 0) {
            await this.loadUltimateDefinitions();
        }
        await this.loadNpcFriendMentors();
        if (!this.historicalPairs) {
            await this.loadHistoricalPairs();
        }
        await BloodlineGraph.getInstance().loadRegistry();
        this.breeding.syncGraphFromRoster();
    }

    /**
     * 非同步載入 skills.json 並注冊至 ActionSystem。
     * 建議在 BattleScene.start() 中 await 此函式，確保技能在戰鬥開始前已就緒。
     */
    public async loadSkills(): Promise<void> {
        try {
            const defs = await this.resource.loadJson<import('../systems/ActionSystem').SkillDef[]>('data/skills');
            this.action.registerSkills(defs);
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] skills.json 載入失敗，技能演出停用:', e);
        }
        // 培育的家傳奧義覺醒要讀奧義母表；只靠結緣畫面載的話，重開遊戲後直接培育永遠不會覺醒
        if (this.ultimateDefinitions.length === 0) await this.loadUltimateDefinitions();
    }

    /**
     * 非同步載入 vfx-effects.json 並批量注冊至 EffectSystem。
     * 建議在 BattleScene.start() 中與 loadSkills() 一起 await。
     */
    /** 載入開局少年名將設定（PROG-2-9194）；失敗時退回內建預設 */
    public async loadStarterYouthConfig(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<Partial<StarterYouthConfig>>(STARTER_YOUTH_CONFIG_JSON);
            configureStarterYouth(raw);
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] starter-youth-config.json 載入失敗，使用內建預設:', e);
        }
    }

    /** 載入開局 7 歲幼苗設定（PROG-2-10058）；失敗時退回內建預設 */
    public async loadStarterSeedlingConfig(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<Partial<StarterSeedlingConfig>>(STARTER_SEEDLING_CONFIG_JSON);
            configureStarterSeedling(raw);
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] starter-seedling-config.json 載入失敗，使用內建預設:', e);
        }
    }

    /** 載入四季特色修正表（TIME-08）；失敗時退回程式內建預設，遊戲照常進行 */
    public async loadSeasonModifiers(): Promise<void> {
        try {
            const raw = await this.resource.loadJson<unknown>('data/season-modifiers');
            setActiveSeasonModifiers(normalizeSeasonModifiers(raw));
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] season-modifiers.json 載入失敗，使用預設四季修正:', e);
        }
    }

    /**
     * 載入通用任務資料包並建立任務服務（PROG-2-9148）：資料包驗證失敗回傳 null（任務牆維持載入失敗字樣，不退回假資料）。
     * 服務由 GameSession 持有，UI 一律走 session.missionService。
     */
    public async bindMissionData(wallet: HallMissionWallet): Promise<IMissionService | null> {
        const loaded = await loadMissionDataBundle((path) => this.resource.loadJson<unknown>(path));
        if (!loaded.ok) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] 通用任務資料載入或驗證失敗:', loaded.issues);
            return null;
        }
        if (loaded.boardsDegraded) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] mission-boards.json 重試後仍載入失敗，任務板規則用空值；本次不存檔');
        }
        const generated = this.session.bindMissionData(loaded.bundle, wallet);
        // 板子是空值時新產生的任務不寫回存檔，避免把空板存成玩家的進度
        if (generated && !loaded.boardsDegraded) {
            this.session.save().catch((error: unknown) => UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] 任務初次產生後存檔失敗', error));
        }
        return this.session.missionService;
    }

    public async loadVfxEffects(): Promise<void> {
        try {
            const rawTable = await this.resource.loadJson<unknown>('data/vfx-effects');
            const table = normalizeVfxEffectTable(rawTable);
            this.effect.registerEffects(table.effects);
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] vfx-effects.json 載入失敗，三位一體特效停用:', e);
        }
        // PROG-2-11106：音效音量表（cue／clip），讀不到就用備援（音量 1.0，同修正前）
        try {
            setSfxVolumeTable(parseSfxVolumeTable(await this.resource.loadJson<unknown>('data/sfx-volume')));
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[ServiceLoader] sfx-volume.json 載入失敗，音量用備援:', e);
        }
    }
}

export function services(): ServiceLoader {
    return ServiceLoader.getInstance();
}
