import type { IntelMemo } from '../systems/IntelService';
import type { PlantedIntel } from '../systems/IntelSave';
import { readLastGraduate, type AcademyLastGraduate } from '../systems/nurture/AcademyCohortCarryover';
import { isEmptySeasonFriendshipNet, normalizeSeasonFriendshipNet, type SeasonFriendshipNet } from '../systems/SeasonFriendshipCap';
import { isEmptyLifeStreetDay, normalizeLifeStreetDay, type LifeStreetDaySave } from '../life/LifeStreetDay';
import { normalizePresetV2, type SortieLoadoutPresetV2, type SortiePresetEntry } from '../systems/SortieLoadoutPreset';
import { normalizeWorldStageSave } from '../systems/WorldStageDirector';
import type { WorldStageSave } from '../systems/WorldStageTypes';
import { normalizeIdleProposalSave, type IdleProposalSave } from '../life/IdleProposals';
import { isEmptyStable, normalizeStableSave, type StableSave } from '../systems/riding/HorseStable';
import { normalizeLifeWishClaimed } from '../life/LifeWishes';
import { isEmptySwornState, normalizeSwornState, type SwornState } from '../systems/SwornPact';
import { isAmiTutorSaveEmpty, normalizeAmiTutorSave } from '../systems/AmiDefeatTutor';
import type { LifeSkillsSave } from '../life/LifeWorks';
import { normalizeMissionSave } from '../mission/MissionSave';
import type { MissionSaveV2 } from '../mission/MissionTypes';
import { normalizeGovernanceBoosts, type ActiveGovernanceBoost } from '../systems/GovernanceEfficiencyItem';
import { normalizeSeasonPersonalityState, type SeasonPersonalityState } from '../systems/SeasonPersonalityEvents';
import { normalizeChronicleArchive, normalizeSeasonChronicle, type SeasonChronicleState } from '../systems/SeasonChronicle';
import { normalizeFactorFeedbackShownIds, normalizeLineageQueue, type LineageMilestone } from '../systems/LineageMilestones';
import { normalizeLineageSlice, type LineageSaveSlice } from '../shared-base/SharedBaseTypes';
import type { InfusionRecord } from '../systems/DuplicatePullRouting';
import { normalizeMarriageProposal, type MarriageProposal } from '../systems/MarriageProposal';
import { normalizeFamilySynergy, type FamilySynergyLedger } from '../systems/FamilySynergy';
import { normalizePedigreeProbes } from '../systems/PedigreeProbe';
import { isSandtableTerritory } from '../systems/SandtableTerritories';
import type { BreedingBirthRecord } from '../systems/BreedingBirthRecord';
import type { AnnualRankingSaveData } from '../systems/annual_ranking/AnnualRankingManager';
import { migrateHonorWallSaveSlice, type HonorWallSaveSlice } from '../systems/HonorWallModel';
import { normalizeBreedingBirthRecords } from '../systems/BreedingBirthRecordSave';
import { isEmptyChildLedger, normalizeChildLedger, type BloodlineChildLedgerState } from '../systems/BloodlineChildLedger';
import { normalizeLifeBonds, normalizeLifeChildren, type LifeBond, type LifeChild } from '../life/LifeBonds';
import { isEmptyLifeGossip, isEmptyLifeStory, normalizeLifeGossip, normalizeLifeStory, type LifeGossipState, type LifeStoryState } from '../life/LifeStorySave';
import { isEmptyFunState, normalizeFunState, type FunState } from '../fun/FunState';
import { isEmptyBloodlineGrowth, normalizeBloodlineGrowthSave, type BloodlineGrowthSave } from '../systems/BloodlineGrowthSettlement';
import { normalizeTravelCountdown, type TravelCountdown } from '../systems/TravelCountdown';
import { readCardStarState } from '../systems/TigerTallyStar';
import { normalizeCityEconomy } from '../systems/CityEconomy';
import { normalizeDomesticLog, type DomesticSeasonLog } from '../systems/DomesticTasks';
import { normalizeGovernanceEvent, type ActiveGovernanceEvent } from '../systems/GovernanceEvents';
import { normalizeRivalWorld, type RivalWorld } from '../systems/RivalNations';
import { normalizeWorldSaveFields, type WorldSaveFields } from '../world/WorldTruthSave';
import { normalizeHallMapOwnership } from '../systems/HallMapOwnership';
// @spec-source → 遊戲時間系統.md (doc_spec_0034) §I、Data Schema文件（本機端與Server端）.md (doc_tech_0013)
/**
 * PlayerSaveService — 玩家長局存檔快照（純邏輯，不依賴 cc）
 *
 * 只負責「快照長什麼樣子」與「存 / 讀 / 驗證」，實際儲存後端由 DataStorageAdapter 注入：
 * Web 用 IndexedDbAdapter、原生用 SqliteAdapter、測試用 MemoryStorageAdapter。
 *
 * Unity 對照：像一個 SaveSystem，把 [Serializable] 的 SaveData 交給
 * 可替換的儲存後端（PlayerPrefs / 檔案 / 雲端），而不是自己去碰檔案路徑。
 */
import { normalizeInventory, PlayerInventory } from '../systems/PlayerInventory';
import { normalizeBondPoints } from '../systems/OverflowBond';
import { normalizeClanTier, type ClanTier } from '../systems/ClanTier';
import { normalizeMilestoneStage, type MilestoneStage } from '../systems/FamilyMilestone';
import { normalizeCustomFactors } from '../systems/CustomGoldFactor';
import { normalizeClanTradition, type ClanTradition } from '../systems/ClanTradition';
import { normalizeClanHall } from '../systems/ClanHall';
import type { FactorDefinition } from '../systems/FactorInheritance';
import { normalizeOnboardingState, OnboardingState } from '../systems/OnboardingTutorial';
import { normalizeYear1GoalsState, type Year1GoalsState } from '../systems/Year1Goals';
import { normalizeTodayThreeState, type TodayThreeState } from '../systems/TodayThreeTasks';
import { normalizeOpeningLetterState, OpeningLetterState } from '../systems/OpeningLetter';
import { normalizeMilitaryReserve, MilitaryReserve } from '../systems/MilitaryReserve';
import { normalizeEconomySlice, type EconomySaveSlice, type MarketListing } from '../shared-base/SharedBaseTypes';
import { guardGeneralProductStock, guardMarketListings } from '../economy/EconomySaveGuard';
import { normalizePrisonState, type PrisonState } from '../systems/PrisonerOfWar';
import { normalizeMercenaryBundle, type MercenarySaveBundle } from '../systems/MercenarySaveModel';
import type { GeneralConfig } from '../models/GeneralUnit';
import type { DataStorageAdapter } from '../storage/DataStorageAdapter';
import { isQuotaError } from '../storage/DataStorageAdapter';
import { pickSlot, planSlotWrite } from '../storage/SaveSlotPair';
import { saveChecksum } from './PlayerSaveExport';
import { GameClock, GameTimeState } from '../systems/GameClock';
import type { NurtureState } from './NurtureService';
import { normalizeItemMeta, type ItemMeta } from '../../shared/item/ItemRules';
import { normalizeRewardMeta, type RewardMeta } from '../../shared/reward/RewardRules';
import { normalizeQuestState } from '../../shared/quest/QuestService';
import type { QuestStateV1 } from '../../shared/quest/QuestTypes';
import { normalizeCollectionState, type CollectionStateV1 } from '../../shared/collection/CollectionRules';
import { normalizeFamilyState } from '../../shared/family/FamilyService';
import { isEmptyFamilyState, type FamilyStateV1 } from '../../shared/family/FamilyTypes';
import { normalizeStoryMeta, type StoryMeta } from '../../shared/story/StoryRules';
import { normalizeSeasonDigest, type SeasonDigestNote } from '../systems/SeasonDigest';
import { normalizeOccupancyRecords } from '../../shared/occupancy/OccupancyService';
import { normalizeDojoVisitCounts } from '../api/dojo/DojoSnapshotPort';
import type { OccupancyRecord } from '../../shared/occupancy/OccupancyTypes';
import { normalizeDeck } from './PlayerDeckRules';
import { RandomState, validateRandomState } from '../systems/SeededRandom';
import { createTallyLoyaltyState, type TallyLoyaltyState } from '../systems/TigerTallyLoyalty';
import type { TallyHolder } from '../systems/TigerTallyHoldings';
import type { TigerTallyCard } from '../models/TigerTallyCard';
import type { InventoryRecord } from '../systems/InventoryProjection';
import { normalizeInventoryRecords } from '../systems/InventoryRecordBridge';
import { normalizeFemaleSourcesMap, type FemaleSource } from '../systems/FemaleSource';
import { normalizeDynamicRelations } from '../systems/KinDynamicRelations';
import { normalizeLegacyCount } from '../systems/LegacyAchievement';
import { initialOfficerState, normalizeOfficerState, type OfficerState } from '../systems/OfficerState';
import type { DynamicRelation } from '../systems/KinRelation';
import { normalizeFemaleSystemState, type FemaleSystemState } from '../systems/FemaleSystemState';
import { normalizeGachaPityBook, type GachaPityBook } from '../systems/GachaDraw';
import { SAVE_VERSION_LATEST, saveVersionOf } from '../storage/SaveVersion';
import { migratePlayerSaveRaw } from '../storage/PlayerSaveMigrations';
import { migrateFuMergeStores } from '../storage/FuMergeMigration';
import { normalizeLastCeremonyScore, normalizeYearSilverIncome } from '../systems/YearEndCeremonyRuntime';
import { normalizeYearAgingEvents, normalizeYearEndDefenseResult, type YearEndDefenseResult } from '../systems/YearReport';
import type { AgingEvent } from '../systems/GeneralAging';
import { mapSnapshotToSixTables } from './PlayerSaveTableRows';
import { normalizeBorrowLedger, type BorrowLedger } from '../systems/FriendBorrow';
import { normalizeSoulFragmentLedger, type SoulFragmentLedger } from '../systems/SoulFragmentLedger';
import {
    normalizeGovernanceAssignments,
    normalizeFarewellLetters,
    normalizeJournalEntries,
    normalizeLoginStreak,
    normalizeKeepTerritories,
    normalizePendingTerritoryLevel,
    normalizeTerritoryLevel,
} from '../systems/LifespanSave';
import type { GovernanceAssignment } from '../systems/GovernanceAssignment';
import type { KeepTerritory } from '../systems/HereditaryKeep';
import type { JournalEntry } from '../systems/JournalLog';
import type { FarewellLetter } from '../systems/FarewellLetterInbox';
import type { LoginStreakState } from '../systems/LoginStreak';
import { normalizeSevenDayJourney, type SevenDayJourneyState } from '../systems/SevenDayJourney';
import { normalizeOpeningOfferState, type OpeningOfferState } from '../systems/OpeningOffer';
import { normalizePaidFeatureQuota, type PaidFeatureQuotaState } from '../systems/PaidFeatureQuota';
import { normalizeOfficerTrial, type OfficerTrial } from '../systems/OfficerCommerce';
import { normalizeMonthlyCard, type MonthlyCardState } from '../systems/MonthlyCard';

/** 每日補貼紀錄：上次領取日（YYYY-MM-DD，UTC+8）與該日各項補量 */
export interface DailySubsidyRecord {
    lastClaimDay: string;
    foodGranted: number;
    goldGranted: number;
    troopsGranted: number;
}

/** 日期格式不對時視為從未領取（null）；補量只留非負整數 */
export function normalizeDailySubsidyRecord(raw: unknown): DailySubsidyRecord | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.lastClaimDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.lastClaimDay)) return null;
    const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return { lastClaimDay: r.lastClaimDay, foodGranted: amount(r.foodGranted), goldGranted: amount(r.goldGranted), troopsGranted: amount(r.troopsGranted) };
}
import { normalizeDailyNewsState, normalizePlayerLogs, type DailyNewsState, type PlayerLogEntry } from '../systems/DailyNewsEngine';
import { normalizeMorningReportState, type MorningReportState } from '../systems/MorningReport';
import { normalizeDispatchState, type DispatchState } from '../systems/DispatchJobs';
import { normalizeOfflineBattleSnapshots, type OfflineBattleSnapshot } from '../systems/OfflineBattleSnapshot';
import { normalizeTournamentState, type TournamentState } from '../systems/TournamentLocal';
import { normalizeWishPoolState, type WishPoolState } from '../systems/WishPool';
import { normalizeOfflineInteractionLog } from '../systems/OfflineInteractionEvents';
import { normalizeCountdownState, type CountdownState } from '../systems/CountdownManager';
import { normalizeRelationEventKeys } from '../systems/RelationEvents';
import { normalizeNpcMemory, normalizeNpcPlayerId, type NpcMemoryRecord } from '../systems/NpcMemoryReadModel';
import type { EncounterState } from '../../shared/life/LifeEncounterModel';
import { isEmptyEncounterState, normalizeEncounterState } from '../life/LifeEncounterSettlement';
import { isEmptyStreetEncounterState, normalizeStreetEncounterState, type StreetEncounterState } from '../life/StreetEncounterRoller';
import { isEmptyPracticeJoinState, normalizePracticeJoinState, type LifePracticeJoinState } from '../life/LifeStreetPractice';
import { normalizeUnlockHistory, type SandtableStageId } from '../systems/SandtableProgress';
import { normalizeStartingTalisman, type StartingSpiritTalisman } from '../systems/TeachingSpiritTalisman';
import { normalizeOpeningPhaseId } from '../systems/OpeningProgress';
import { normalizeEnrollGrantDay } from '../systems/DailyFreeEnroll';
import { normalizeAcquisitionLog, type ItemAcquisitionRecord } from '../systems/ItemAcquisitionLog';
import { normalizeAiAdaptiveStreak, type AiAdaptiveStreak } from '../systems/AiAdaptiveDifficulty';
import { normalizeExtremeTaskState, type ExtremeTaskState } from '../systems/ExtremeTaskBoard';
import { isDefaultQuickResolveState, normalizeQuickResolveSave, quickResolveSaveOf, type QuickResolveSave } from '../systems/QuickResolveGate';
import { normalizePendingSceneGambit, type PendingSceneGambit } from '../systems/HallSceneGambit';
import { isDefaultSeasonPassState, normalizeSeasonPassState, type SeasonPassState } from '../systems/SeasonPass';
import { normalizeAcademyRecord, type PersistedAcademyRecord } from './GameAcademySaveStore';
import { normalizeSalaryLedger, type SalaryLedger } from '../systems/GeneralSalary';
import { normalizeGrainDelistState, type GrainDelistState } from '../economy/GrainDepletionDelist';
import { normalizeHallIntel, normalizeHallWaitSeasons } from '../systems/HallMissionActions';
import { normalizeHallMissionState, type HallMissionState } from '../systems/HallMissionData';
import { isEmptyGeneralMind, normalizeGeneralMind } from '../mind/MindSave';
import type { GeneralMindSave } from '../mind/MindTypes';
import type { AllyAidSave } from '../systems/AllyAidDecision';
import type { GroceryMarketSave } from '../economy/GroceryShopModel';
import { normalizeStreetEventState, type StreetEventState } from '../../ui/life/LifeStreetEventModel';
import { normalizePayrollGiftLog, type PayrollGiftLog } from '../economy/PayrollGiftRule';
import { normalizeLordDeedState } from '../../shared/LordDeedsStore';
import { normalizeLifeProfileSave, type LifeProfileSave } from '../../shared/LifeProfileStore';
import { noteRestart, noteRestore, type RetiredRecord } from '../storage/SaveAutoResolve';
import { saveExtraFieldsOf, saveExtraWriteFields, type CityExtraDisk, type MountRecord } from '../storage/SaveExtraFields';
import { claimCards, readSaveCarryFields, restoreHeirCards, secureHeirCards, stampSaveFields, stripHeirCards, type SaveHeirCards, type SaveProgressSeq } from './SaveCarryFields';

export const PLAYER_SAVE_KEY = 'player.save';
/** 備份槽的 key 後綴（DS-14）：主檔為 `<key>`，上一份有效存檔為 `<key>.bak` */
export const PLAYER_SAVE_BACKUP_SUFFIX = '.bak';
/** 「重新開始」前留的整局備份（PROG-2-12361）：只留最近一份，主檔、旁路鍵與相關資料一起存 */
export const PLAYER_SAVE_RESTART_SUFFIX = '.restart';
/** 對調還原時暫放目前這局的中繼鍵；成功後刪除，失敗時留著就不會遺失 */
export const PLAYER_SAVE_SWAP_SUFFIX = '.swap';
/** 讀檔失敗時的原樣備份（鍵名 player.save.loadfail）：最近一份，不解析、不升版 */
export const PLAYER_SAVE_LOADFAIL_SUFFIX = '.loadfail';
/** 前一份內容不同的副本（player.save.loadfail.prev） */
export const PLAYER_SAVE_LOADFAIL_PREV_SUFFIX = '.loadfail.prev';
/** 再更早的副本裡進度最多的一份（player.save.loadfail.best），進度少的不可取代它 */
export const PLAYER_SAVE_LOADFAIL_BEST_SUFFIX = '.loadfail.best';
/** 「還原上一局」覆蓋前，現在這份的原樣備份（鍵名 player.save.prerestore）：只留最近一份 */
export const PLAYER_SAVE_PRERESTORE_SUFFIX = '.prerestore';
/** saveGuard 開關的雙份輪流寫槽位後綴 */
export const PLAYER_SAVE_SLOT_SUFFIXES: readonly string[] = ['.slot.a', '.slot.b'];
/** 跟著主檔一起備份、重新開始時一起清掉的相關資料鍵（只含本遊戲的存檔資料，不含音量語言等設定） */
/** 傳承相關儲存（教官卡、英靈卡、歸檔、季結紀錄）；較早的整局備份沒收這幾鍵，缺鍵代表「沒備到」，不是「當時是空的」 */
const LINEAGE_COMPANION_KEYS: readonly string[] = [
    'mentor_cards', 'spirit_cards', 'generals_archive_l5', 'compact_ancestors', 'pending_delete_queue',
    'branch_summaries', 'compaction_log', 'breeding_quota_records', 'battle_logs_recent', 'battle_logs_quarterly',
];
export const PLAYER_SAVE_COMPANION_KEYS: readonly string[] = ['generals_active', 'generals_active_ids', 'rollup_history', 'sync.action-log', 'sync.meta', ...LINEAGE_COMPANION_KEYS];

/** 這份整局資料有沒有收這一鍵；只有傳承鍵允許沒收（舊備份） */
function holdsCompanion(env: { companions: Record<string, unknown> }, key: string): boolean {
    return key in env.companions || !LINEAGE_COMPANION_KEYS.includes(key);
}
/**
 * 本機傳承歸檔鍵（player.save.lineage-archive）：傳承資料只搬不刪。要被覆蓋或刪掉、別處又沒有的教官卡／英靈卡／歸檔併到這裡。
 * 不進 player.save、不上傳；目前沒有讀回畫面。
 */
export const PLAYER_SAVE_LINEAGE_ARCHIVE_SUFFIX = '.lineage-archive';

/** 整局備份（companions）或另存副本（entries）裡的傳承資料；不驗證，壞掉的整局備份也照收 */
function lineageOf(raw: unknown): Record<string, unknown> {
    const box = raw as { companions?: unknown; entries?: unknown } | null | undefined;
    const source = (box?.companions ?? box?.entries ?? {}) as Record<string, unknown>;
    return Object.fromEntries(LINEAGE_COMPANION_KEYS.filter((key) => source[key] !== null && source[key] !== undefined).map((key) => [key, source[key]]));
}

/** 陣列逐筆算，其他整個算一筆 */
function lineageItems(value: unknown): unknown[] {
    if (value === null || value === undefined) return [];
    return Array.isArray(value) ? value : [value];
}

/** 重新開始換掉的遊戲編號紀錄（鍵名 player.save.retired）：本機自己的紀錄，不進快照 */
export const PLAYER_SAVE_RETIRED_SUFFIX = '.retired';
/** deck 為後加的選填欄位（讀舊檔補 []），所以版本維持 1，不讓既有存檔失效 */
export const PLAYER_SAVE_SCHEMA_VERSION = 1;

/** 主動指令造成的死亡，等下一次季結併入英靈結算 */
export interface PendingLifespanDeath {
    generalId: string;
    age: number;
}

export interface PlayerSaveSnapshot {
    schemaVersion: number;
    /** 存檔 semver 版號（PROG-2-0334）；舊檔沒有此欄位，讀回時依 schemaVersion 補成 n.0.0 */
    saveVersion?: string;
    /** 選填以相容舊檔；保存目前游標，而非只有起始種子。 */
    randomState?: RandomState;
    /** ISO 時間字串，供 UI 顯示「最後存檔時間」 */
    savedAt: string;
    gameTime: GameTimeState;
    roster: GeneralConfig[];
    /** 進行中的培育會話；舊存檔沒有這個欄位（視為沒有進行中的培育） */
    nurture?: NurtureState;
    /** 玩家出戰卡組：虎符卡片 ID（tacticId）有序清單，進戰場時成為 selectedCardIds */
    deck: string[];
    /** 玩家指定的出戰主將 id；沒有（或已不能出戰）時戰場用遭遇戰預設主將。後加的選填欄位，舊檔讀回為 undefined */
    leadGeneralId?: string;
    /** 因子覺醒用的玩家層級；後加的選填欄位，舊檔讀回補 1 */
    discoveryLevel: number;
    /** 目前等級內的覺醒經驗（PROG-2-0044）；後加的選填欄位，舊檔讀回補 0 */
    discoveryExp?: number;
    /** 道具庫存（PROG-2-0053，目前只有求籤令）；後加的選填欄位，舊檔讀回補起始庫存 */
    inventory?: Record<string, number>;
    /** 累計名士占卜次數（PROG-2-0065，決定名士解鎖）；後加的選填欄位，舊檔讀回補 0 */
    oracleCount?: number;
    /** 城市兵源與糧草儲備（PROG-2-0072）；後加的選填欄位，舊檔讀回補起始值 */
    military?: MilitaryReserve;
    /** 府庫與個人錢包（PROG-2-10651）；舊檔沒有時為 undefined，第一次季末發薪時補足開局府庫 */
    economy?: EconomySaveSlice;
    /** 掛單表（生活經濟落差表第 5／6 項，PROG-2-10883）；後加的選填欄位，舊檔讀回補空表 */
    marketListings?: MarketListing[];
    /** 武將成品庫存（PROG-2-10901）：generalId → itemId → 數量；後加的選填欄位，舊檔讀回為空 */
    generalProductStock?: Record<string, Record<string, number>>;
    /** 上次武將每季成品入庫的季（PROG-2-10902）；後加的選填欄位，舊檔讀回為 null */
    generalSeasonProductSeason?: number;
    /** 待處置俘虜與監獄（PROG-2-0073）；後加的選填欄位，舊檔讀回為空監獄 */
    prison?: PrisonState<GeneralConfig>;
    /** 已通關的關卡 id（連環破用）；後加的選填欄位，舊檔讀回補空陣列（沒有任何通關紀錄） */
    clearedStageIds?: string[];
    /** 收藏武將 id 清單（HALL-07 收藏權重）；後加的選填欄位，舊檔讀回補空陣列（PROG-2-0453） */
    favoriteGeneralIds?: string[];
    /** 大廳任務指派：任務 id → 指派武將 id（HALL-07 已派任務權重）；後加的選填欄位，舊檔讀回補空物件（PROG-2-0453） */
    hallAssignments?: Record<string, string>;
    /** 動態關係（KIN-06 / KIN-10）：親密度與關係清單；後加的選填欄位，舊檔讀回為空陣列 */
    dynamicRelations?: DynamicRelation[];
    /** 關係事件已播紀錄（PROG-2-1412，鍵為 scope#eventId#pairKey）；後加的選填欄位，舊檔讀回為空，版號不升 */
    relationEventKeys?: string[];
    /** NPC 記憶的擁有者 id（NPC-09）；舊檔缺欄位時讀檔補產並存回，版號不升 */
    npcPlayerId?: string;
    /** NPC_Memory 本地 read model（NPC-09）；只保存與 npcPlayerId 相符的記憶，版號不升 */
    npcMemory?: NpcMemoryRecord;
    /** 地點偶遇狀態（PROG-2-10822）：每季每地點次數與待選；舊檔缺欄位讀回為空，版號不升 */
    lifeEncounter?: EncounterState;
    /** 街上一起練的每日上限與冷卻（PROG-2-12265）；舊檔缺欄位讀回為空，版號不升 */
    lifePractice?: LifePracticeJoinState;
    /** 街頭奇遇狀態（PROG-2-12369）：本季計數、冷卻、婉拒、保底旗標；選填欄位，舊檔缺值讀回為空狀態，版號不升、不改既有欄位 */
    streetEncounter?: StreetEncounterState;
    /** 武將心智（PROG-2-9146）：事件流與累計器；選填欄位，舊檔缺值讀回為空心智，版號不升（自帶 v） */
    generalMind?: GeneralMindSave;
    /** Legacy_Count（跨世代成就次數，RET-07）；後加的選填欄位，舊檔讀回為 0 */
    legacyCount?: number;
    /** 已傳道過的名將 id（MENT-15 一生一次）；後加的選填欄位，舊檔讀回為空陣列 */
    legendaryMentoringUsedIds?: string[];
    /** 已與主角初見過的武將 id（初見台詞每人一生一次）；後加的選填欄位，舊檔讀回為空陣列 */
    firstMeetGeneralIds?: string[];
    /** 物品庫存 base 中繼資料（PROG-2-9203）：定期發放高水位與取得／消耗帳本；選填，舊檔缺值讀回為空，版號不升（自帶 v） */
    itemMeta?: ItemMeta;
    /** 獎勵 base 中繼資料（PROG-2-9205）：伺服器私有亂數會話、保底計數、發放紀錄（冪等）；選填，舊檔缺值讀回為空，版號不升（自帶 v） */
    rewardMeta?: RewardMeta;
    /** 任務 base 狀態（PROG-2-9209 QST-M）：實例、步驟、閘門、暫離、結算紀錄；空狀態不寫，舊檔缺值讀回為空，版號不升（自帶 v） */
    questState?: QuestStateV1;
    /** 收藏／圖鑑權威狀態（COL；童言圖鑑等）：空狀態不寫，舊檔缺值讀回為空，版號不升 */
    collectionState?: CollectionStateV1;
    /** 劇情 base 中繼資料（PROG-2-9208）：旗標、已看紀錄、等待選擇的打斷佇列、已完成實例（冪等）；選填，舊檔缺值讀回為空，版號不升（自帶 v） */
    storyMeta?: StoryMeta;
    /** 人員占用登記表（PROG-2-9207 OCC-M；只存 academy／mentorAssign），空表不寫；舊檔缺值讀回為空，學府占用由學府紀錄對帳重建 */
    occupancy?: OccupancyRecord[];
    /** 生活技能經驗（QLIFE-03，PROG-2-10343）：武將 id → 技能 id → 經驗；另有 lifeWorks 鍵放配方作品帳本（QLIFE-05，PROG-2-10361）；空時不寫，舊檔讀回為空帳本 */
    lifeSkills?: LifeSkillsSave;
    /** 雜貨鋪市場狀態（季價與近期成交紀錄）；空市場不寫，舊檔缺值讀回空市場（PROG-2-11275） */
    groceryMarket?: GroceryMarketSave;
    /** 盟軍援兵天下層存檔（規格 §5.8）；空狀態不寫，舊檔缺值讀回預設（由 GameSession normalizeAllyAidSave 清洗） */
    allyAid?: AllyAidSave;
    /** 家族成員登記表（PROG-2-9441 F1）：配偶、親生、義子（含開局義子特例）、家臣子嗣、分家標記；空表不寫，舊檔缺值讀回為空，版號不升（自帶 v） */
    familyState?: FamilyStateV1;
    /** 官職狀態（OFC-03）：階位、經驗、解鎖歷史；舊檔沒有此欄位時讀回為階位 1；版號不升（扁平欄位） */
    officerState?: OfficerState;
    /** 世界沙盤已放置標記數（OFC-06）；扁平選填欄位，舊檔沒有時讀回 0；版號不升 */
    sandtableMarkersPlaced?: number;
    /** 標記所在領地 id（PROG-2-0965）；舊檔沒有時讀回空陣列；版號不升 */
    sandtableMarkerTerritories?: string[];
    /** 內政任務格的武將指派（PROG-2-0975）；舊檔沒有時讀回空陣列；版號不升 */
    governanceAssignments?: GovernanceAssignment[];
    /** 自動治理開關（領地治理 Auto_Mode，PROG-2-1161）；舊檔沒有時讀回關閉；版號不升 */
    autoGovernance?: boolean;
    /** 擔任郡城縣令的子嗣 id（PROG-2-1162）；舊檔沒有時讀回無；版號不升 */
    magistrateUid?: string;
    /** 領地清單含主城（PROG-2-0975）；舊檔沒有時讀回只有主城的預設清單；版號不升 */
    territories?: KeepTerritory[];
    /** 武將日誌條目（PROG-2-0975）；舊檔沒有時讀回空陣列；版號不升 */
    journalEntries?: JournalEntry[];
    /** 太守府等級（PROG-2-0983）；只在高於 Lv1 時寫入，舊檔沒有時讀回 Lv1；版號不升 */
    territoryLevel?: number;
    /** 城市人口與民心（PROG-2-9138）；舊檔沒有時民心補 60、人口用舊算法當下值；版號不升 */
    cityEconomy?: { population: number; morale: number; outingSeason?: { y: number; s: number; m: number } };
    /** 城市規模與經驗（CityDevelopment.encodeCityDevFull）；只在 ?cityTribute=1 時寫入；舊檔沒有時治所依人口推定一次；壞字串當預設；版號不升 */
    cityDev?: string;
    /** v66 底座：城記錄合併（{城:{o,g,p,s}}，城 id 只寫一次；只存有資料的城與鍵）；天下類，重開天下清掉；版號不升（SaveExtraFields） */
    cityExtra?: CityExtraDisk;
    /** v66 底座：活教官標記（人物 id 清單）；沒有時不寫；重開天下保留；版號不升 */
    livingInstructors?: string[];
    /** v66 底座：坐騎（id＋取得年，h 為騎乘武將 id）；沒有時不寫；重開天下保留；版號不升 */
    mounts?: MountRecord[];
    /** v66 底座：放走俘虜名聲已領（武將 id 清單，去重、上限 200）；沒有時不寫；重開天下名聲歸零才清掉；版號不升 */
    prisonerFameClaimed?: string[];
    /** 待生效的太守府升級目標等級（PROG-2-0983）；季結後生效，舊檔沒有時沒有待生效升級；版號不升 */
    territoryUpgradePending?: number;
    /** 傭兵告別信收件匣（PROG-2-0985）；舊檔沒有時讀回空陣列；版號不升 */
    farewellLetters?: FarewellLetter[];
    /** 連續登入統計（PROG-2-0987）：只在有登入紀錄時寫入；舊檔沒有時為從未登入；版號不升 */
    loginStreak?: LoginStreakState;
    /** 七天歷程進度（RET-12）：只在有首次登入日時寫入；舊檔沒有時為從未登入；版號不升 */
    sevenDayJourney?: SevenDayJourneyState;
    /** 每日補貼（Player_Economy.Daily_Subsidy，PROG-2-1340）：領過才寫入；版號不升 */
    dailySubsidy?: DailySubsidyRecord;
    /** 月卡（Player_Economy.Monthly_Card，PROG-2-1359）：開通過才寫入；版號不升 */
    monthlyCard?: MonthlyCardState;
    /** 高階官職試用（OFC-12）；不覆寫 officerState */
    officerTrial?: OfficerTrial;
    /** 付費功能的每日額度（裁決第 19 項） */
    paidFeatureQuota?: PaidFeatureQuotaState;
    /** 開場商業序列的回應紀錄（OPEN-12） */
    openingOffers?: OpeningOfferState;
    /** 三國日報素材：前 24h 玩家行為紀錄（PROG-2-1170）；只在有紀錄時寫入，舊檔沒有時讀回空陣列；版號不升 */
    playerLogs?: PlayerLogEntry[];
    /** 三國日報：當日生成的日報與已讀狀態（PROG-2-1170）；舊檔沒有時為從未生成；版號不升 */
    dailyNews?: DailyNewsState;
    /** 晨報：時間窗標記、當次摘要與已讀（PROG-2-1174）；舊檔沒有時從頭算；版號不升 */
    morningReport?: MorningReportState;
    /** 市井大街每日小事（PROG-2-12016）：今天抽到哪件、是否已選；只在有抽過時寫入；舊檔沒有時為空；版號不升 */
    streetEvent?: StreetEventState;
    /** 派遣整備：進行中、已完成、冷卻（PROG-2-1178）；只在有資料時寫入；舊檔沒有時為空；版號不升 */
    generalDispatch?: DispatchState;
    /** 離線戰鬥快照（PROG-2-1184，JRN-05）：只在有資料時寫入；舊檔沒有時為空；版號不升 */
    offlineBattleSnapshots?: OfflineBattleSnapshot[];
    /** 名將挑戰賽本機賽季（PROG-2-1190，TRN）：開季後才寫入；舊檔沒有時為空；版號不升 */
    tournament?: TournamentState;
    /** 許願池（PROG-2-1198，doc_spec_0032 §E-6）：有許過願才寫入；版號不升 */
    wishPool?: WishPoolState;
    /** 離線互動紀錄 key（PROG-2-1193，JRN-04）：同一登入窗同一對角色只排 1 則；有紀錄才寫入；版號不升 */
    offlineInteractionLog?: string[];
    /** 世界沙盤解鎖歷史（HALL-08）：只增不減，天下重組後不倒退；只在有紀錄時寫入；舊檔沒有時為空；版號不升 */
    sandtableUnlockHistory?: SandtableStageId[];
    /** 英靈夢回教學戰產出的初始虎符（OPEN-13）：只在教學戰完成後寫入一次；舊檔沒有時為空；版號不升 */
    startingTalisman?: StartingSpiritTalisman;
    /** 最近結算過的戰鬥編號（戰鬥中途暫存）：結算過才寫入；舊檔沒有時為空；版號不升 */
    lastBattleClaimId?: string;
    /** 這份存檔走新版第一年流程；只寫 true，沒有就照名冊判斷 */
    firstYearRework?: boolean;
    /** 世家系統解鎖旗標（PM 暫定）：第一位子嗣誕生後寫入；只寫 true；舊檔沒有時為未解鎖 */
    familySystemUnlocked?: boolean;
    /** 結緣媒人首次紅娘叩門完成旗標（PROG-2-9613）：開場教學後首次換季完成後寫入，讀檔不重複 */
    matchmakerFirstVisitDone?: boolean;
    /** 阿米敗戰小教學狀態（PROG-2-10322）：首敗跳一次與免費重打券；全空時不寫入，舊檔沒有時視為沒出過；版號不升 */
    amiTutor?: { shown: boolean; retryGranted: boolean; retryUsed: boolean };
    /** 新玩家開場進行中的幕 id（PROG-2-1371）：讀檔後從該幕接續；開場結束或舊檔沒有時不寫入；版號不升 */
    openingPhase?: string;
    /** 已處理的最大登入日（YYYY-MM-DD 高水位）：舊稱免費入學令已發放日；入學令每日發放已退場（PROG-2-9206），欄位保留以相容舊存檔並供離線行為判斷 */
    enrollGrantDay?: string;
    /** 道具取得來源紀錄（ITM-05）；選填，舊檔沒有此欄位時來源視為 UNKNOWN，版號不升 */
    itemAcquisitionLog?: ItemAcquisitionRecord[];
    /** 玩家連勝／連敗計數（AIS-11 E-8）；後加的選填欄位，舊檔缺值視為 0；版號不升 */
    aiAdaptiveStreak?: AiAdaptiveStreak;
    /** 祠堂軍功聲望（PROG-2-1912）；後加的選填欄位，舊檔缺值視為 0；版號不升 */
    clanPrestige?: number;
    /** 血脈灌注帳本 INFUSION_RECORD；後加的選填欄位，舊檔缺值視為沒有紀錄；版號不升 */
    infusionRecords?: InfusionRecord[];
    /** 武將欠薪帳本（RET-10）；後加的選填欄位，舊檔缺值視為沒有欠薪；版號不升 */
    salaryLedger?: SalaryLedger;
    /** 赤字安全閥跨季狀態（PROG-2-10985）；後加的選填欄位，舊檔缺值視為新狀態；版號不升 */
    grainDelist?: GrainDelistState;
    /** 天下征鋒每週次數與待領獎勵（PROG-2-2101）；後加的選填欄位，舊檔缺值視為本週未挑戰；版號不升 */
    extremeTask?: ExtremeTaskState;
    /** 軍事任務帶來、等下一場戰鬥判定的場景戰法（SCN-04，PROG-2-2103）；後加的選填欄位，舊檔缺值視為沒有；版號不升 */
    pendingSceneGambit?: PendingSceneGambit;
    /** 食肆／茶館當季來店次數與加到的心情；選填，舊檔缺值視為本季沒去過，版號不升 */
    lifeStreetDay?: LifeStreetDaySave;
    /** 本季各武將好感淨增加（每季上限 20）；舊檔沒有＝0，版號不升 */
    friendshipSeason?: SeasonFriendshipNet;
    /** 祠堂每日供奉最後領取日（PROG-2-1915）；選填，舊檔缺值視為未領 */
    shrineOfferingDay?: string;
    /** 閒置武將季初提案帳本＋生活技能經驗＋精力（QLIFE-04，PROG-2-10347）；選填，舊檔缺值視為空，版號不升 */
    idleProposals?: IdleProposalSave;
    /** 馬廄名駒存檔（PROG-2-11944）；空馬廄不寫，舊檔缺值讀回空馬廄，版號不升 */
    stable?: StableSave;
    /** 人生心願已領取的武將 id（線5）；空陣列不寫，舊檔缺值＝沒領，版號不升 */
    lifeWishClaimed?: string[];
    /** 生活圈武將之間的知己／結親（PROG-2-12616）；空陣列不寫，舊檔缺值＝空，版號不升 */
    lifeBonds?: LifeBond[];
    /** 上列夫妻的子嗣（只作道場候補名單，非可招募武將）；空陣列不寫，舊檔缺值＝空，版號不升 */
    lifeChildren?: LifeChild[];
    /** 生活圈事件紀錄（pairs 最近 3 件、big 最近 20 件大事）；空不寫，舊檔缺值＝空，版號不升（上限見 LifeStorySave.ts） */
    lifeStory?: LifeStoryState;
    /** 八卦已看（seen）與已領取（claimed）；空不寫，舊檔缺值＝空，版號不升 */
    lifeGossip?: LifeGossipState;
    /** 主公與武將互動明細（LordDeedsStore，PROG-2-12772）：每位武將一格字串；缺值＝空，版號不升 */
    lordDeeds?: Record<string, string>;
    /** 同上的終身總結字串；缺值＝空，版號不升 */
    lordSum?: Record<string, string>;
    /** 整份存檔共用的主公互動對象字典（LordDeedsCodec，PROG-2-12772）；缺值＝空，版號不升 */
    lordDict?: string;
    /** 武將人生檔案（LifeProfileStore）：養成與遭遇，短字串；對象編號沿用 lordDict；缺值＝空，版號不升 */
    lifeProfile?: LifeProfileSave;
    /** 極速決戰每日次數與天下征鋒 Boss 關勝利紀錄（PROG-2-9709）；選填，舊檔缺值視為今日未用、Boss 關未勝過，版號不升 */
    quickResolve?: QuickResolveSave;
    /** 季度通行證 Mock（ECO-13）；全新狀態不寫入 */
    seasonPass?: SeasonPassState;
    /** 進行中的學府修業紀錄（PROG-2-9189）：含入學當下的外界時鐘；缺值代表沒有進行中的修業（舊存檔相容），版號不升 */
    academy?: PersistedAcademyRecord;
    /** 抽卡待補教官卡日誌（PROG-2-1004）：與扣款、入冊同批存檔，教官卡寫入後移除；舊檔沒有時讀回空陣列 */
    gachaMentorJournal?: GachaMentorJournalEntry[];
    /** 大廳任務 AI 委任紀錄（HALL-05，PROG-2-1006）：只增不改（結算除外）；舊檔沒有時讀回空陣列 */
    hallAssignLog?: HallAssignLogEntry[];
    /** 大廳任務再探後的情報度（PROG-2-9128）：任務 id → 0~100；舊檔沒有時視為未再探 */
    hallIntel?: Record<string, number>;
    /** 大廳任務按「等待」的季別（PROG-2-9128）：任務 id → totalSeasonsElapsed；舊檔沒有時讀回空物件 */
    hallWaitSeasons?: Record<string, number>;
    /** 大廳任務完整循環（PROG-2-9130 / doc_spec_1178 §10）：三面牆任務、進行中任務、委任紀錄與亂數種子；舊檔沒有時由 GameSession 立即產生 */
    hallMissions?: HallMissionState;
    /** 通用任務服務存檔 v2（PROG-2-9148）：任務板、進行中、歷史、旗標、種子；取代上面三個 hall* 舊欄位（舊欄位只讀、遷移後不再寫） */
    missionSave?: MissionSaveV2;
    /** 武將 id → 虎符忠誠度狀態（TRP-09）；後加的選填欄位，舊檔讀回補空物件 */
    tallyLoyalty?: Record<string, TallyLoyaltyState>;
    /** 虎符 uid → 持有者（null 為君主）（TRP-08）；後加的選填欄位，舊檔讀回補空物件 */
    tallyHoldings?: Record<string, TallyHolder>;
    /** 虎符卡資料（uid → 卡）；後加的選填欄位，舊檔讀回補空物件 */
    tallyCards?: Record<string, TigerTallyCard>;
    /** 統一物件庫列（DS-08 canonical，PROG-2-1021）；舊檔沒有時由虎符卡與持有表重建 */
    inventoryRecords?: InventoryRecord[];
    /** 女性武將來源（uid → 來源，FEM-01）；後加的選填欄位，舊檔讀回補空物件 */
    femaleSources?: Record<string, FemaleSource>;
    /** 主動指令（培育／結緣）造成、尚未進季結結算的武將死亡；後加的選填欄位，舊檔讀回為空陣列（PROG-2-0222） */
    pendingLifespanDeaths?: PendingLifespanDeath[];
    /** 本年（未滿 4 季）累積的老化事件，供年終年報計數；後加的選填欄位，舊檔讀回為空陣列（PROG-2-0815） */
    yearAgingEvents?: AgingEvent[];
    /** 轉蛋各池保底計數（poolId → 累計抽數）；後加的選填欄位，舊檔讀回為空（從 0 開始）（PROG-2-0337） */
    gachaPity?: GachaPityBook;
    /** 轉蛋錢包（玉／黃金／召喚券）；後加的選填欄位，舊檔讀回為 undefined（由轉蛋服務改讀舊 localStorage 一次）（PROG-2-0338） */
    gachaWallet?: GachaWalletSave;
    /** 名聲等非軍備資源（暫定）；後加的選填欄位，舊檔讀回補 0 */
    resources?: { fame: number; scorePoints?: number; autoNurtureTickets?: number; mainlineNurtureClearedOnce?: boolean; firstBattleCleared?: boolean; openingRedFaceShown?: boolean; mentorGuideDone?: boolean; mentorUnlockPromptShown?: boolean; firstBattleTicketGranted?: boolean; yearEndCeremonySeen?: boolean; yearSilverIncome?: number; lastCeremonyScore?: { year: number; score: number }; yearEndDefenseYear?: number; yearEndDefenseResult?: YearEndDefenseResult };
    /** 內政本季紀錄（同季只能選一項）；後加的選填欄位，舊檔讀回為空紀錄 */
    domestic?: DomesticSeasonLog;
    /** 本季治理事件；後加的選填欄位，舊檔讀回視為沒有事件（PROG-2-1773） */
    governanceEvent?: ActiveGovernanceEvent | null;
    /** 生效中的治理效率道具（GOV-14） */
    governanceBoosts?: ActiveGovernanceBoost[];
    /** 換季武將性格事件（PROG-2-2201）；後加的選填欄位，舊檔讀回為空 */
    seasonPersonality?: SeasonPersonalityState;
    /** 三國季報（PROG-2-2203）；後加的選填欄位，舊檔讀回為空 */
    seasonChronicle?: SeasonChronicleState;
    /** 季報歷史卷軸（PROG-2-2206）；後加的選填欄位，舊檔讀回為空 */
    seasonChronicleArchive?: SeasonChronicleState[];
    /** 代際傳承里程碑隊列（PROG-2-2204）；後加的選填欄位，舊檔讀回為空 */
    lineageQueue?: LineageMilestone[];
    /** 第二代因子回饋彈窗已看過的子嗣 id；後加的選填欄位，舊檔讀回為空（PROG-2-11578） */
    factorFeedbackShownIds?: string[];
    /** 傳承分區（開蒙紀錄、傳承次數；PROG-2-11054）；全空不寫入，舊檔缺鍵讀回 LINEAGE_SAVE_DEFAULT */
    lineage?: LineageSaveSlice;
    /** 他國 AI 勢力狀態；後加的選填欄位，舊檔讀回為初始勢力（PROG-2-1088） */
    rivals?: RivalWorld;
    /** 天下唯一資料六欄與學府剩餘結算季數（選填，docs/reports/world-save-fields-spec.md） */
    worldCities?: WorldSaveFields['worldCities'];
    /** 城主勢力範圍字串（W1:＋每城一字元）；由 WorldCityOwnerCode 解讀，格式錯就當沒有 */
    worldCityOwners?: string;
    worldWars?: WorldSaveFields['worldWars'];
    worldPacts?: WorldSaveFields['worldPacts'];
    worldLordPlans?: WorldSaveFields['worldLordPlans'];
    worldOfficers?: WorldSaveFields['worldOfficers'];
    worldRulers?: WorldSaveFields['worldRulers'];
    pendingAcademyYearSeasons?: number;
    /** 天下大勢季度演出的冷卻與最近一季報告；後加的選填欄位，舊檔讀回為空（PROG-2-11266） */
    worldStage?: WorldStageSave;
    /** 本季打聽過的情報（選填，只留本機） */
    intelBought?: IntelMemo[];
    /** 放出去、下一季生效的假消息（選填，只留本機） */
    falseIntel?: PlantedIntel[];
    /** 玩家開局自選的出身 id（勢力圖根據地依此決定）；後加的選填欄位，舊檔讀回為未選（預設荊州） */
    playerOriginId?: string;
    /** 玩家自選的根據地州 id（與出身分開存）；後加的選填欄位，舊檔讀回為未存，根據地改依出身推 */
    playerSeatId?: string;
    /** 天下勢力圖州歸屬（州 id → 持有者 id）；後加的選填欄位，舊檔讀回為空，載入後依勢力重算（PROG-2-10479，provisional） */
    hallMapOwners?: Record<string, string>;
    /** 傭兵存檔包（試用、薪水、冷卻）；後加的選填欄位，舊檔讀回為空包（MERC-01） */
    mercenaries?: MercenarySaveBundle;
    /** 女性來源系統狀態（傭兵池／救美刷新時間、送禮好感）；後加的選填欄位，舊檔讀回預設值（FEM 接線） */
    femaleSystem?: FemaleSystemState;
    /** 新手 3 段式引導進度；後加的選填欄位，舊檔讀回視為從頭開始（PROG-2-0229） */
    onboarding?: OnboardingState;
    /** 上一屆學府結業摘要（屆次傳承）；後加的選填欄位，舊檔讀回視為沒有上一屆 */
    lastAcademyGraduate?: import('../systems/nurture/AcademyCohortCarryover').AcademyLastGraduate;
    /** 看其他道場今日拜訪次數（dojoId → 次數）；後加的選填欄位，舊檔讀回視為全 0 */
    dojoVisits?: Record<string, number>;
    /** 上列拜訪次數所屬的季（totalSeasonsElapsed）；後加的選填欄位，舊檔沒有則視為不是本季（PROG-2-dojo-quarter） */
    dojoVisitsSeason?: number;
    /** 首年目標清單進度（已完成、已領獎、稱號、計數）；後加的選填欄位，舊檔讀回視為全空（PROG-2-10062） */
    year1Goals?: Year1GoalsState;
    /** 今天三件事小卡（PROG-2-10752）；後加的選填欄位，舊檔讀回視為全空（未解鎖） */
    todayThree?: TodayThreeState;
    /** 開場信件已讀狀態；後加的選填欄位，舊檔讀回視為未讀（PROG-2-1304） */
    openingLetter?: OpeningLetterState;
    /** 結義點數餘額；後加的選填欄位，舊檔讀回為 0（GCH-06） */
    bondPoints?: number;
    /** 好友借用帳本；後加的選填欄位，舊檔讀回為空帳本（MENT-14，PROG-2-0745） */
    friendBorrowLedger?: BorrowLedger;
    /** 戰魂碎片帳本（以亡者 uid 為鍵）；後加的選填欄位，舊檔讀回為空（SAME-08，PROG-2-1056） */
    soulFragments?: SoulFragmentLedger;
    /** 門第階級；後加的選填欄位，舊檔讀回為布衣寒門（PROG-2-1795） */
    clanTier?: ClanTier;
    /** 家族揭露階段；舊存檔讀回為 1，下個季度由家族統計補回（PROG-2-1838） */
    milestoneStage?: MilestoneStage;
    /** 專家全開視圖（PROG-2-1846）；舊存檔視為關閉 */
    expertView?: boolean;
    /** 名門提親（G4 §E #4，PROG-2-1811）；舊存檔沒有此欄位 */
    marriageProposal?: MarriageProposal;
    /** 季報紀要信箱（PROG-2-10068）；舊檔沒有此欄視為空 */
    seasonDigest?: SeasonDigestNote[];
    /** 世交相性 K（G3 §F-2，PROG-2-1812）；舊存檔沒有此欄位 */
    familySynergy?: FamilySynergyLedger;
    /** 已譜牒密考的配對（PROG-2-1832）；舊存檔沒有此欄位 */
    pedigreeProbes?: string[];
    /** 已查隱藏血脈的配對（PROG-2-1833）；舊存檔沒有此欄位 */
    hiddenLineageProbes?: string[];
    /** 已單維細查的人與維度（PROG-2-1834）；舊存檔沒有此欄位 */
    statProbes?: string[];
    /** 郡望家風（G4 §F-1）；舊存檔沒有此欄位 */
    clanTradition?: ClanTradition;
    /** 郡望堂號（PROG-2-1804） */
    clanHall?: string;
    /** 玩家自創的因子定義（G4 §E #2）；舊存檔沒有此欄位 */
    customFactors?: FactorDefinition[];
    /** 趕路（回合制）；後加的選填欄位，舊檔讀回為沒有趕路（PROG-2-0475） */
    travelCountdown?: TravelCountdown;
    /** 新手開場趕路倒數（OPEN-11）：絕對時間戳，離線時間自動計入；只在趕路中寫入，舊檔沒有時為 null */
    countdown?: CountdownState;
    /** 編制預設（DEP-14）：主將 id → 參謀官 / 後勤官；舊檔沒有此欄位時視為空 */
    sortiePresets?: Readonly<Record<string, SortiePresetEntry>>;
    /** 出生紀錄（PROG-2-1146）：child.UID 去重；舊檔缺省為空，不回填歷史資料。 */
    breedingBirthRecords?: BreedingBirthRecord[];
    /** 親子好感、天賦小名碎片、同窗好友旗標（PROG-2-10058）；空帳本不寫，舊檔缺值讀回為空帳本，版號不升（自帶 v） */
    bloodlineChildLedger?: BloodlineChildLedgerState;
    /** 茶館打聽到的人（只在那一季有效）；沒打聽過就不寫 */
    findInquiries?: { season: number; ids: string[] };
    /** 新手樂趣四功能（FUN-01～04，PROG-2-10177）去重與輪替狀態；空狀態不寫，舊檔缺值讀回為空 */
    funState?: FunState;
    /** 桃園結義盟約與割袍斷義（PROG-2-10207）；空狀態不寫，舊檔缺值讀回為空 */
    swornPacts?: SwornState;
    /**
     * B 級命令待上傳佇列（PROG-2-11662，doc_spec_1609 §2）：跟存檔同一次寫入，狀態與命令不會一個有一個沒有。
     * 內容由 core/api/outbox 的 CommandOutbox 驗證與還原；這裡原樣保留。玩法程式讀到的快照不帶此欄（OutboxSaveStore 會拿掉）。
     */
    commandOutbox?: unknown;
    /** 血統成長事件（PROG-2-10059）：已觸發紀錄與待決佇列；舊存檔缺欄位視為空 */
    bloodlineGrowthEvents?: BloodlineGrowthSave;
    /** 史境天下風雲榜年度指標與歷年排名（PROG-2-9601 PR2） */
    annualRanking?: AnnualRankingSaveData;
    /** 歷年榮譽牆紀錄與今年進行中快照（PROG-2-10284）；舊檔缺值讀回為空 */
    honorWall?: HonorWallSaveSlice;
    /** 武將友誼值（PROG-2-9601 PR3 第8框架種子，稀疏儲存）：武將 ID → 友誼點數 (-100~100，負值為敵意區間；舊存檔皆 ≥0 故相容) */
    friendships?: Record<string, number>;
    /** 武將↔武將配對友誼（PROG-2-9954，只存與我方接觸者）：鍵為兩 id 排序後以 | 相接 */
    friendshipPairs?: Record<string, number>;
    /** 友誼行為每季次數與冷卻紀錄（PROG-2-9954） */
    friendshipActionLog?: Record<string, { season: number; count: number; last: number }>;
    /** 欠薪送禮紀錄：武將 id → 最後收禮的季（PROG-2-10998）；舊檔沒有時讀回空物件 */
    payrollGiftLog?: PayrollGiftLog;
    /** 進度流水號：每次存檔遞增（選填，舊檔沒有） */
    progressSeq?: SaveProgressSeq;
    /** 剛開的新局；判斷一律用 isPristineSave */
    pristine?: boolean;
    /** 教官卡與英靈卡的副本（本機那份仍照舊使用、不刪） */
    heirCards?: SaveHeirCards;
    unificationSeen?: boolean;
}

/** 讀回編制預設：非物件丟棄；格式正確的條目一律補成版本 2（舊檔缺 deck／slotLeaders／savedAtSeason 補預設，版本 2 欄位原樣保留） */
export function normalizeSortiePresets(raw: unknown): Record<string, SortieLoadoutPresetV2> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, SortieLoadoutPresetV2> = {};
    for (const [commanderId, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!value || typeof value !== 'object') continue;
        const entry = normalizePresetV2(value as SortiePresetEntry, commanderId);
        if (entry) out[commanderId] = entry;
    }
    return out;
}

/** 虎符卡表：只保留 uid 與 templateId 為非空字串的卡；非物件視為沒有紀錄 */
export function normalizeTallyCardsMap(value: unknown): Record<string, TigerTallyCard> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out: Record<string, TigerTallyCard> = {};
    for (const [uid, raw] of Object.entries(value as Record<string, unknown>)) {
        const card = raw as Partial<TigerTallyCard> | null;
        if (!card || typeof card !== 'object') continue;
        if (typeof card.uid !== 'string' || card.uid !== uid || typeof card.templateId !== 'string' || card.templateId.length === 0) continue;
        // 星級欄位（TRP-10）缺欄位時補 1★ / 0 經驗
        const starState = readCardStarState(card as TigerTallyCard);
        out[uid] = { ...(card as TigerTallyCard), stars: starState.star, battleExp: starState.exp };
    }
    return out;
}

/** 虎符持有表：只保留字串或 null 的條目；非物件視為沒有紀錄 */
export function normalizeTallyHoldingsMap(value: unknown): Record<string, TallyHolder> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out: Record<string, TallyHolder> = {};
    for (const [uid, holder] of Object.entries(value as Record<string, unknown>)) {
        if (uid.length === 0) continue;
        if (holder === null) out[uid] = null;
        else if (typeof holder === 'string' && holder.length > 0) out[uid] = holder;
    }
    return out;
}

/** 忠誠度表：只保留格式正確的條目；非物件視為沒有紀錄，壞掉的單筆條目丟棄 */
export function normalizeTallyLoyaltyMap(value: unknown): Record<string, TallyLoyaltyState> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out: Record<string, TallyLoyaltyState> = {};
    for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
        const s = raw as Partial<TallyLoyaltyState> | null;
        if (!s || typeof s !== 'object') continue;
        if (typeof s.loyalty !== 'number' || !Number.isFinite(s.loyalty)) continue;
        const base = createTallyLoyaltyState(s.loyalty, s.isGachaHero === true);
        out[id] = {
            ...base,
            lastChangeSeason: typeof s.lastChangeSeason === 'number' ? s.lastChangeSeason : null,
            consecutiveSeasons: typeof s.consecutiveSeasons === 'number' && s.consecutiveSeasons >= 0 ? Math.floor(s.consecutiveSeasons) : 0,
        };
    }
    return out;
}

/** 通關紀錄：只留非空字串、去重、保留第一次出現的順序；非陣列視為沒有紀錄 */
export function normalizeClearedStageIds(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    for (const id of value) {
        if (typeof id === 'string' && id.length > 0) seen.add(id);
    }
    return Array.from(seen);
}

/** 收藏武將 id：去重、略過空字串與非字串；壞資料補空陣列（PROG-2-0453） */
/** 已傳道過的名將 id（MENT-15）：只保留字串，非陣列回傳空陣列 */
export function normalizeLegendaryMentoringUsedIds(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

/** 已初見武將 id（初見台詞）：去重、略過空字串與非字串；非陣列回傳空陣列（舊檔相容） */
export function normalizeFirstMeetGeneralIds(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const id of value) {
        if (typeof id === 'string' && id.length > 0 && !out.includes(id)) out.push(id);
    }
    return out;
}

export function normalizeFavoriteGeneralIds(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    for (const id of value) {
        if (typeof id === 'string' && id.length > 0) seen.add(id);
    }
    return Array.from(seen);
}

/** 大廳任務指派：只保留任務 id 與武將 id 都是非空字串的項目（PROG-2-0453） */
export function normalizeHallAssignments(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out: Record<string, string> = {};
    for (const [taskId, generalId] of Object.entries(value as Record<string, unknown>)) {
        if (taskId.length > 0 && typeof generalId === 'string' && generalId.length > 0) out[taskId] = generalId;
    }
    return out;
}

function normalizeDiscoveryLevel(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

function normalizeDiscoveryExp(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

/** 世界沙盤標記數：非正數、非有限數一律視為 0；小數無條件捨去（OFC-06） */
/** 抽卡待補教官卡的一筆紀錄；id 用來在教官卡寫入完成後移除這一筆 */
export interface GachaMentorJournalEntry {
    id: string;
    drawn: GeneralConfig[];
    time: { currentYear: number; currentSeason: number };
    poolId: string | undefined;
}

/** 委任紀錄的存檔形狀；與 HallAutoAssignRecord 相同，這裡只做讀檔正規化 */
export interface HallAssignLogEntry {
    taskId: string;
    generalId: string;
    assignedAt: string;
    outcome?: 'success' | 'failure';
    settledAt?: string;
    /** 任務難度與任務牆（PROG-2-1015 季結自動結算用）；舊檔缺省 */
    difficulty?: string;
    board?: 'Military' | 'Domestic' | 'Expedition';
}

export function normalizeHallAssignLog(raw: unknown): HallAssignLogEntry[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((entry): entry is HallAssignLogEntry => !!entry && typeof entry.taskId === 'string' && typeof entry.generalId === 'string' && typeof entry.assignedAt === 'string')
        .map((entry) => ({
            taskId: entry.taskId,
            generalId: entry.generalId,
            assignedAt: entry.assignedAt,
            ...(entry.outcome === 'success' || entry.outcome === 'failure' ? { outcome: entry.outcome } : {}),
            ...(typeof entry.settledAt === 'string' ? { settledAt: entry.settledAt } : {}),
            ...(typeof entry.difficulty === 'string' ? { difficulty: entry.difficulty } : {}),
            ...(entry.board === 'Military' || entry.board === 'Domestic' || entry.board === 'Expedition' ? { board: entry.board } : {}),
        }));
}

export function normalizeGachaMentorJournal(raw: unknown): GachaMentorJournalEntry[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((entry): entry is GachaMentorJournalEntry => !!entry && typeof entry.id === 'string' && Array.isArray(entry.drawn))
        .map((entry) => ({
            id: entry.id,
            drawn: entry.drawn.map((general) => ({ ...general })),
            time: { currentYear: Number(entry.time?.currentYear) || 0, currentSeason: Number(entry.time?.currentSeason) || 0 },
            poolId: typeof entry.poolId === 'string' ? entry.poolId : undefined,
        }));
}

export function normalizeSandtableMarkersPlaced(raw: unknown): number {
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

/** 標記所在領地：只留清單內的 id、去重、保留順序；非陣列視為空（PROG-2-0965） */
export function normalizeSandtableMarkerTerritories(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    for (const id of raw) {
        if (typeof id === 'string' && isSandtableTerritory(id) && !out.includes(id)) out.push(id);
    }
    return out;
}

export function createPlayerSaveSnapshot(
    gameTime: GameTimeState,
    roster: readonly GeneralConfig[],
    now: Date = new Date(),
    nurture?: NurtureState,
    deck: readonly string[] = [],
    leadGeneralId?: string | null,
    discoveryLevel = 1,
    randomState?: RandomState,
    discoveryExp = 0,
    inventory?: PlayerInventory,
    oracleCount = 0,
    clearedStageIds: readonly string[] = [],
    tallyLoyalty: Readonly<Record<string, TallyLoyaltyState>> = {},
    tallyHoldings: Readonly<Record<string, TallyHolder>> = {},
    tallyCards: Readonly<Record<string, TigerTallyCard>> = {},
    mercenaries?: MercenarySaveBundle,
    femaleSources: Readonly<Record<string, FemaleSource>> = {},
    gachaPity: Readonly<GachaPityBook> = {},
    gachaWallet?: Readonly<GachaWalletSave> | null,
    favoriteGeneralIds: readonly string[] = [],
    hallAssignments: Readonly<Record<string, string>> = {},
    dynamicRelations: readonly DynamicRelation[] = [],
    legacyCount = 0,
    officerState: Readonly<OfficerState> = initialOfficerState(),
    sandtableMarkersPlaced = 0,
    sandtableMarkerTerritories: readonly string[] = [],
): PlayerSaveSnapshot {
    return {
        schemaVersion: PLAYER_SAVE_SCHEMA_VERSION,
        saveVersion: SAVE_VERSION_LATEST,
        ...(randomState !== undefined ? { randomState: validateRandomState(randomState) } : {}),
        savedAt: now.toISOString(),
        gameTime: GameClock.normalize(gameTime),
        roster: roster.map((general) => ({ ...general })),
        ...(nurture ? { nurture } : {}),
        deck: normalizeDeck(deck),
        ...(leadGeneralId ? { leadGeneralId } : {}),
        discoveryLevel: normalizeDiscoveryLevel(discoveryLevel),
        discoveryExp: normalizeDiscoveryExp(discoveryExp),
        inventory: { ...normalizeInventory(inventory) },
        oracleCount: normalizeDiscoveryExp(oracleCount),
        clearedStageIds: normalizeClearedStageIds(clearedStageIds),
        tallyLoyalty: normalizeTallyLoyaltyMap(tallyLoyalty),
        tallyHoldings: normalizeTallyHoldingsMap(tallyHoldings),
        tallyCards: normalizeTallyCardsMap(tallyCards),
        femaleSources: normalizeFemaleSourcesMap(femaleSources),
        ...(mercenaries !== undefined ? { mercenaries: normalizeMercenaryBundle(mercenaries) } : {}),
        ...(Object.keys(normalizeGachaPityBook(gachaPity)).length > 0 ? { gachaPity: normalizeGachaPityBook(gachaPity) } : {}),
        ...(gachaWallet ? { gachaWallet: normalizeGachaWalletSave(gachaWallet) } : {}),
        ...(normalizeFavoriteGeneralIds(favoriteGeneralIds).length > 0 ? { favoriteGeneralIds: normalizeFavoriteGeneralIds(favoriteGeneralIds) } : {}),
        ...(Object.keys(normalizeHallAssignments(hallAssignments)).length > 0 ? { hallAssignments: normalizeHallAssignments(hallAssignments) } : {}),
        ...(dynamicRelations.length > 0 ? { dynamicRelations: normalizeDynamicRelations(dynamicRelations) } : {}),
        ...(normalizeLegacyCount(legacyCount) > 0 ? { legacyCount: normalizeLegacyCount(legacyCount) } : {}),
        ...(officerState.currentTier > 1 || officerState.officerExp > 0 ? { officerState: normalizeOfficerState(officerState) } : {}),
        ...(normalizeSandtableMarkersPlaced(sandtableMarkersPlaced) > 0 ? { sandtableMarkersPlaced: normalizeSandtableMarkersPlaced(sandtableMarkersPlaced) } : {}),
        ...(normalizeSandtableMarkerTerritories(sandtableMarkerTerritories).length > 0 ? { sandtableMarkerTerritories: normalizeSandtableMarkerTerritories(sandtableMarkerTerritories) } : {}),
    };
}

/** 生活技能欄位（PROG-2-10343）：只接受物件，逐鍵深拷貝；空物件視為未寫入，舊檔沒有此欄位時回傳 undefined */
function normalizeLifeSkillsSaveField(raw: unknown): LifeSkillsSave | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) out[key] = JSON.parse(JSON.stringify(value));
    }
    return Object.keys(out).length > 0 ? (out as LifeSkillsSave) : undefined;
}

/** 傳承分區（PROG-2-11054）：正規化後全空（等於 LINEAGE_SAVE_DEFAULT）時回傳 undefined，不寫入；缺鍵由讀回端 normalizeLineageSlice(undefined) 補預設。 */
function lineageSaveField(raw: unknown): LineageSaveSlice | undefined {
    if (raw === undefined || raw === null) return undefined;
    const slice = normalizeLineageSlice(raw);
    const isEmpty = Object.keys(slice.kaimeng).length === 0
        && Object.keys(slice.familyArt).length === 0
        && Object.keys(slice.kaimengByYear).length === 0
        && Object.keys(slice.teachLifetime).length === 0
        && Object.keys(slice.teachByYear).length === 0
        && Object.keys(slice.kaimengDeferredSince ?? {}).length === 0;
    return isEmpty ? undefined : slice;
}

/** 本版認得的頂層欄位。型別要求和 PlayerSaveSnapshot 一一對應，新增欄位忘了列會編譯失敗 */
const KNOWN_SAVE_ROOTS: Record<keyof PlayerSaveSnapshot, true> = {
    progressSeq: true, pristine: true, heirCards: true,
    schemaVersion: true, saveVersion: true, randomState: true, savedAt: true, gameTime: true, roster: true, nurture: true, deck: true, leadGeneralId: true,
    discoveryLevel: true, discoveryExp: true, inventory: true, oracleCount: true, military: true, economy: true, marketListings: true,
    generalProductStock: true, generalSeasonProductSeason: true, prison: true, clearedStageIds: true, favoriteGeneralIds: true, hallAssignments: true,
    dynamicRelations: true, relationEventKeys: true, npcPlayerId: true, npcMemory: true, lifeEncounter: true, lifePractice: true, streetEncounter: true,
    generalMind: true, legacyCount: true, legendaryMentoringUsedIds: true, firstMeetGeneralIds: true, itemMeta: true, rewardMeta: true, questState: true,
    collectionState: true, storyMeta: true, occupancy: true, lifeSkills: true, groceryMarket: true, allyAid: true, familyState: true, officerState: true,
    sandtableMarkersPlaced: true, sandtableMarkerTerritories: true, governanceAssignments: true, autoGovernance: true, magistrateUid: true,
    territories: true, journalEntries: true, territoryLevel: true, cityEconomy: true, cityDev: true, territoryUpgradePending: true, farewellLetters: true,
    cityExtra: true, livingInstructors: true, mounts: true, prisonerFameClaimed: true,
    loginStreak: true, sevenDayJourney: true, dailySubsidy: true, monthlyCard: true, officerTrial: true, paidFeatureQuota: true, openingOffers: true,
    playerLogs: true, dailyNews: true, morningReport: true, streetEvent: true, generalDispatch: true, offlineBattleSnapshots: true, tournament: true,
    wishPool: true, offlineInteractionLog: true, sandtableUnlockHistory: true, startingTalisman: true, lastBattleClaimId: true, firstYearRework: true, familySystemUnlocked: true,
    matchmakerFirstVisitDone: true, amiTutor: true, openingPhase: true, enrollGrantDay: true, itemAcquisitionLog: true, aiAdaptiveStreak: true,
    clanPrestige: true, infusionRecords: true, salaryLedger: true, grainDelist: true, extremeTask: true, pendingSceneGambit: true, shrineOfferingDay: true,
    lifeStreetDay: true, friendshipSeason: true,
    idleProposals: true, stable: true, lifeWishClaimed: true, lifeBonds: true, lifeChildren: true, lifeStory: true, lifeGossip: true, lordDeeds: true,
    lordSum: true, lordDict: true, lifeProfile: true, quickResolve: true, seasonPass: true, academy: true, gachaMentorJournal: true, hallAssignLog: true,
    hallIntel: true, hallWaitSeasons: true, hallMissions: true, missionSave: true, tallyLoyalty: true, tallyHoldings: true, tallyCards: true,
    inventoryRecords: true, femaleSources: true, pendingLifespanDeaths: true, yearAgingEvents: true, gachaPity: true, gachaWallet: true, resources: true,
    domestic: true, governanceEvent: true, governanceBoosts: true, seasonPersonality: true, seasonChronicle: true, seasonChronicleArchive: true,
    lineageQueue: true, factorFeedbackShownIds: true, lineage: true, rivals: true, worldStage: true, intelBought: true, falseIntel: true, worldCities: true, worldCityOwners: true, worldWars: true, worldPacts: true, worldLordPlans: true, worldOfficers: true, worldRulers: true, pendingAcademyYearSeasons: true, playerOriginId: true, playerSeatId: true,
    hallMapOwners: true, mercenaries: true, femaleSystem: true, onboarding: true, lastAcademyGraduate: true, dojoVisits: true, dojoVisitsSeason: true,
    year1Goals: true, todayThree: true, openingLetter: true, bondPoints: true, friendBorrowLedger: true, soulFragments: true, clanTier: true,
    milestoneStage: true, expertView: true, marriageProposal: true, seasonDigest: true, familySynergy: true, pedigreeProbes: true, hiddenLineageProbes: true,
    statProbes: true, clanTradition: true, clanHall: true, customFactors: true, travelCountdown: true, countdown: true, sortiePresets: true, unificationSeen: true,
    breedingBirthRecords: true, bloodlineChildLedger: true, findInquiries: true, funState: true, swornPacts: true, commandOutbox: true,
    bloodlineGrowthEvents: true, annualRanking: true, honorWall: true, friendships: true, friendshipPairs: true, friendshipActionLog: true,
    payrollGiftLog: true,
};

/**
 * 不認得的頂層區塊（較新版本寫的）：只原樣保留、不解讀，讓舊版存檔時帶回去。
 * 存檔是純 JSON；危險鍵名一律不帶。大小不另設限，算在整份存檔裡。
 */
export function unknownSaveFields(raw: object): Record<string, unknown> {
    return Object.fromEntries(Object.entries(raw).filter(([key]) => !Object.prototype.hasOwnProperty.call(KNOWN_SAVE_ROOTS, key)
        && key !== '__proto__' && key !== 'constructor' && key !== 'prototype'));
}

/** 驗證讀回的資料；格式不符時拋錯，避免壞檔被當成新遊戲默默覆蓋 */
/** NPC 記憶欄位（NPC-09）：沒有合法擁有者 id 就都不寫；記憶與擁有者不符時只保留 id，記憶由讀檔端重建 */
function npcSaveFields(snapshot: Partial<PlayerSaveSnapshot>): Pick<PlayerSaveSnapshot, 'npcPlayerId' | 'npcMemory'> {
    const owner = normalizeNpcPlayerId(snapshot.npcPlayerId);
    if (owner === null) return {};
    const memory = normalizeNpcMemory(snapshot.npcMemory, owner);
    return memory ? { npcPlayerId: owner, npcMemory: memory } : { npcPlayerId: owner };
}

/** 選填欄位型別錯誤時清成 undefined（走各欄的正規化預設值）並記警告；不改動原始物件 */
function dropBadSaveField(snapshot: Partial<PlayerSaveSnapshot>, key: keyof PlayerSaveSnapshot, bad: boolean, expected: string): void {
    if (!bad) return;
    console.warn(`[PlayerSaveService] 存檔欄位 ${String(key)} 型別錯誤（應為${expected}），已改用預設值`);
    (snapshot as Record<string, unknown>)[key] = undefined;
}

export function validatePlayerSaveSnapshot(raw: unknown): PlayerSaveSnapshot {
    if (!raw || typeof raw !== 'object') {
        throw new Error('[PlayerSaveService] 存檔格式錯誤：不是物件');
    }
    // 熱更新規格 §二.1：舊版存檔先依序遷移到最新版號再驗證（PROG-2-1720）
    const snapshot = { ...migratePlayerSaveRaw(raw as Record<string, unknown>) } as Partial<PlayerSaveSnapshot>;
    if (snapshot.schemaVersion !== PLAYER_SAVE_SCHEMA_VERSION) {
        throw new Error(`[PlayerSaveService] 不支援的存檔版本: ${String(snapshot.schemaVersion)}`);
    }
    if (typeof snapshot.savedAt !== 'string') {
        throw new Error('[PlayerSaveService] 存檔缺少 savedAt');
    }
    if (!Array.isArray(snapshot.roster)) {
        throw new Error('[PlayerSaveService] 存檔缺少 roster');
    }
    const invalid = snapshot.roster.find((general) => !general || typeof general.id !== 'string');
    if (invalid !== undefined) {
        throw new Error('[PlayerSaveService] roster 內有缺少 id 的武將');
    }
    // 沒有既有拒收測試的選填欄位：型別錯誤改用預設值並記警告。其餘欄位維持拒收（整份讀取失敗，由備份退回）
    dropBadSaveField(snapshot, 'nurture', snapshot.nurture !== undefined && (!snapshot.nurture || !Array.isArray(snapshot.nurture.sessions)), '培育物件');
    dropBadSaveField(snapshot, 'leadGeneralId', snapshot.leadGeneralId !== undefined && typeof snapshot.leadGeneralId !== 'string', '字串');
    if (snapshot.deck !== undefined && !Array.isArray(snapshot.deck)) {
        throw new Error('[PlayerSaveService] 存檔 deck 不是陣列');
    }
    if (snapshot.clearedStageIds !== undefined && !Array.isArray(snapshot.clearedStageIds)) {
        throw new Error('[PlayerSaveService] 存檔 clearedStageIds 不是陣列');
    }
    if (snapshot.tallyLoyalty !== undefined && (!snapshot.tallyLoyalty || typeof snapshot.tallyLoyalty !== 'object' || Array.isArray(snapshot.tallyLoyalty))) {
        throw new Error('[PlayerSaveService] 存檔 tallyLoyalty 不是物件');
    }
    if (snapshot.marketListings !== undefined && !Array.isArray(snapshot.marketListings)) {
        throw new Error('[PlayerSaveService] 存檔 marketListings 不是陣列');
    }
    if (snapshot.generalProductStock !== undefined && (!snapshot.generalProductStock || typeof snapshot.generalProductStock !== 'object' || Array.isArray(snapshot.generalProductStock))) {
        throw new Error('[PlayerSaveService] 存檔 generalProductStock 不是物件');
    }
    // null 是記憶體內「尚未入庫」的值，視同沒有此欄；其餘必須是非負整數
    if (snapshot.generalSeasonProductSeason !== undefined && snapshot.generalSeasonProductSeason !== null
        && (typeof snapshot.generalSeasonProductSeason !== 'number' || !Number.isInteger(snapshot.generalSeasonProductSeason) || snapshot.generalSeasonProductSeason < 0)) {
        throw new Error('[PlayerSaveService] 存檔 generalSeasonProductSeason 不是非負整數');
    }
    return {
        ...unknownSaveFields(snapshot),
        ...readSaveCarryFields(snapshot),
        schemaVersion: snapshot.schemaVersion,
        saveVersion: saveVersionOf(snapshot),
        ...(snapshot.randomState !== undefined ? { randomState: validateRandomState(snapshot.randomState) } : {}),
        savedAt: snapshot.savedAt,
        gameTime: GameClock.normalize(snapshot.gameTime as GameTimeState),
        roster: snapshot.roster,
        ...(snapshot.breedingBirthRecords !== undefined ? { breedingBirthRecords: normalizeBreedingBirthRecords(snapshot.breedingBirthRecords) } : {}),
        ...(snapshot.swornPacts !== undefined && !isEmptySwornState(normalizeSwornState(snapshot.swornPacts)) ? { swornPacts: normalizeSwornState(snapshot.swornPacts) } : {}),
        ...(snapshot.commandOutbox !== undefined && snapshot.commandOutbox !== null && typeof snapshot.commandOutbox === 'object' ? { commandOutbox: snapshot.commandOutbox } : {}),
        ...(snapshot.funState !== undefined && !isEmptyFunState(normalizeFunState(snapshot.funState)) ? { funState: normalizeFunState(snapshot.funState) } : {}),
        ...(isEmptyChildLedger(normalizeChildLedger(snapshot.bloodlineChildLedger)) ? {} : { bloodlineChildLedger: normalizeChildLedger(snapshot.bloodlineChildLedger) }),
        ...(snapshot.findInquiries?.ids?.length ? { findInquiries: { season: snapshot.findInquiries.season, ids: snapshot.findInquiries.ids.map(String) } } : {}),
        ...(isEmptyBloodlineGrowth(normalizeBloodlineGrowthSave(snapshot.bloodlineGrowthEvents).state, normalizeBloodlineGrowthSave(snapshot.bloodlineGrowthEvents).pending) ? {} : { bloodlineGrowthEvents: { records: normalizeBloodlineGrowthSave(snapshot.bloodlineGrowthEvents).state.records, pending: normalizeBloodlineGrowthSave(snapshot.bloodlineGrowthEvents).pending } }),
        ...(snapshot.nurture ? { nurture: snapshot.nurture } : {}),
        deck: normalizeDeck(snapshot.deck),
        ...(normalizeLifeSkillsSaveField(snapshot.lifeSkills) ? { lifeSkills: normalizeLifeSkillsSaveField(snapshot.lifeSkills)! } : {}),
        ...(snapshot.leadGeneralId ? { leadGeneralId: snapshot.leadGeneralId } : {}),
        discoveryLevel: normalizeDiscoveryLevel(snapshot.discoveryLevel),
        discoveryExp: normalizeDiscoveryExp(snapshot.discoveryExp),
        inventory: { ...normalizeInventory(snapshot.inventory) },
        oracleCount: normalizeDiscoveryExp(snapshot.oracleCount),
        ...(snapshot.military !== undefined ? { military: normalizeMilitaryReserve(snapshot.military, normalizeTerritoryLevel(snapshot.territoryLevel)) } : {}),
        ...(snapshot.economy !== undefined ? { economy: normalizeEconomySlice(snapshot.economy) } : {}),
        ...(snapshot.marketListings !== undefined ? { marketListings: guardMarketListings(snapshot.marketListings) } : {}),
        ...(snapshot.generalProductStock !== undefined ? { generalProductStock: guardGeneralProductStock(snapshot.generalProductStock) } : {}),
        // 雜貨鋪市場狀態：細部欄位由 GameSession 讀檔時 normalizeGroceryMarket 清洗，這裡只確保不被丟掉
        ...(snapshot.groceryMarket !== undefined && snapshot.groceryMarket !== null && typeof snapshot.groceryMarket === 'object' ? { groceryMarket: snapshot.groceryMarket } : {}),
        ...(snapshot.allyAid !== undefined && snapshot.allyAid !== null && typeof snapshot.allyAid === 'object' ? { allyAid: snapshot.allyAid } : {}),
        ...(typeof snapshot.generalSeasonProductSeason === 'number' ? { generalSeasonProductSeason: snapshot.generalSeasonProductSeason } : {}),
        ...(snapshot.prison !== undefined ? { prison: normalizePrisonState<GeneralConfig>(snapshot.prison) } : {}),
        clearedStageIds: normalizeClearedStageIds(snapshot.clearedStageIds),
        tallyLoyalty: normalizeTallyLoyaltyMap(snapshot.tallyLoyalty),
        tallyHoldings: normalizeTallyHoldingsMap(snapshot.tallyHoldings),
        tallyCards: normalizeTallyCardsMap(snapshot.tallyCards),
        femaleSources: normalizeFemaleSourcesMap(snapshot.femaleSources),
        pendingLifespanDeaths: normalizePendingLifespanDeaths(snapshot.pendingLifespanDeaths),
        yearAgingEvents: normalizeYearAgingEvents(snapshot.yearAgingEvents),
        ...(snapshot.resources !== undefined && snapshot.resources !== null ? { resources: { fame: normalizeFame((snapshot.resources as { fame?: unknown }).fame), scorePoints: normalizeScorePoints((snapshot.resources as { scorePoints?: unknown }).scorePoints), autoNurtureTickets: normalizeAutoNurtureTickets((snapshot.resources as { autoNurtureTickets?: unknown }).autoNurtureTickets), mainlineNurtureClearedOnce: normalizeFlag((snapshot.resources as { mainlineNurtureClearedOnce?: unknown }).mainlineNurtureClearedOnce), ...optionalFlag((snapshot.resources as { firstBattleCleared?: unknown }).firstBattleCleared, 'firstBattleCleared'), ...optionalFlag((snapshot.resources as { openingRedFaceShown?: unknown }).openingRedFaceShown, 'openingRedFaceShown'), ...optionalFlag((snapshot.resources as { mentorGuideDone?: unknown }).mentorGuideDone, 'mentorGuideDone'), ...optionalFlag((snapshot.resources as { mentorUnlockPromptShown?: unknown }).mentorUnlockPromptShown, 'mentorUnlockPromptShown'), ...optionalFlag((snapshot.resources as { firstBattleTicketGranted?: unknown }).firstBattleTicketGranted, 'firstBattleTicketGranted'), ...optionalFlag((snapshot.resources as { yearEndCeremonySeen?: unknown }).yearEndCeremonySeen, 'yearEndCeremonySeen'), ...ceremonyScoreFields(snapshot.resources), ...(normalizeYearEndDefenseYear((snapshot.resources as { yearEndDefenseYear?: unknown }).yearEndDefenseYear) > 0 ? { yearEndDefenseYear: normalizeYearEndDefenseYear((snapshot.resources as { yearEndDefenseYear?: unknown }).yearEndDefenseYear) } : {}), ...yearEndDefenseResultField((snapshot.resources as { yearEndDefenseResult?: unknown }).yearEndDefenseResult) } } : {}),
        ...(snapshot.domestic !== undefined ? { domestic: normalizeDomesticLog(snapshot.domestic) } : {}),
        ...(snapshot.governanceEvent ? { governanceEvent: normalizeGovernanceEvent(snapshot.governanceEvent) } : {}),
        ...(snapshot.governanceBoosts ? { governanceBoosts: normalizeGovernanceBoosts(snapshot.governanceBoosts) } : {}),
        ...(snapshot.seasonPersonality ? { seasonPersonality: normalizeSeasonPersonalityState(snapshot.seasonPersonality) } : {}),
        ...(snapshot.generalMind && !isEmptyGeneralMind(normalizeGeneralMind(snapshot.generalMind)) ? { generalMind: normalizeGeneralMind(snapshot.generalMind) } : {}),
        ...(snapshot.seasonChronicle ? { seasonChronicle: normalizeSeasonChronicle(snapshot.seasonChronicle) } : {}),
        ...(snapshot.seasonChronicleArchive ? { seasonChronicleArchive: normalizeChronicleArchive(snapshot.seasonChronicleArchive) } : {}),
        ...(snapshot.lineageQueue ? { lineageQueue: normalizeLineageQueue(snapshot.lineageQueue) } : {}),
        ...(normalizeFactorFeedbackShownIds(snapshot.factorFeedbackShownIds).length > 0 ? { factorFeedbackShownIds: normalizeFactorFeedbackShownIds(snapshot.factorFeedbackShownIds) } : {}),
        ...(lineageSaveField(snapshot.lineage) ? { lineage: lineageSaveField(snapshot.lineage)! } : {}),
        ...(snapshot.rivals !== undefined ? { rivals: normalizeRivalWorld(snapshot.rivals) } : {}),
        ...normalizeWorldSaveFields({
            worldCities: snapshot.worldCities, worldWars: snapshot.worldWars, worldPacts: snapshot.worldPacts, worldLordPlans: snapshot.worldLordPlans,
            worldOfficers: snapshot.worldOfficers, worldRulers: snapshot.worldRulers, pendingAcademyYearSeasons: snapshot.pendingAcademyYearSeasons,
        }),
        ...(typeof snapshot.worldCityOwners === 'string' ? { worldCityOwners: snapshot.worldCityOwners } : {}),
        ...(snapshot.worldStage ? { worldStage: normalizeWorldStageSave(snapshot.worldStage) } : {}),
        ...(Array.isArray(snapshot.intelBought) ? { intelBought: snapshot.intelBought } : {}),
        ...(Array.isArray(snapshot.falseIntel) ? { falseIntel: snapshot.falseIntel } : {}),
        ...(typeof snapshot.playerOriginId === 'string' && snapshot.playerOriginId ? { playerOriginId: snapshot.playerOriginId } : {}),
        ...(typeof snapshot.playerSeatId === 'string' && snapshot.playerSeatId ? { playerSeatId: snapshot.playerSeatId } : {}),
        ...(snapshot.hallMapOwners !== undefined ? { hallMapOwners: normalizeHallMapOwnership(snapshot.hallMapOwners) } : {}),
        ...(snapshot.mercenaries !== undefined ? { mercenaries: normalizeMercenaryBundle(snapshot.mercenaries) } : {}),
        ...(snapshot.onboarding !== undefined ? { onboarding: normalizeOnboardingState(snapshot.onboarding) } : {}),
        ...(readLastGraduate(snapshot.lastAcademyGraduate) ? { lastAcademyGraduate: readLastGraduate(snapshot.lastAcademyGraduate) as AcademyLastGraduate } : {}),
        ...(Object.keys(normalizeDojoVisitCounts(snapshot.dojoVisits)).length > 0 ? { dojoVisits: normalizeDojoVisitCounts(snapshot.dojoVisits), ...(Number.isInteger(snapshot.dojoVisitsSeason) && (snapshot.dojoVisitsSeason as number) >= 0 ? { dojoVisitsSeason: snapshot.dojoVisitsSeason as number } : {}) } : {}),
        ...(snapshot.year1Goals !== undefined ? { year1Goals: normalizeYear1GoalsState(snapshot.year1Goals) } : {}),
        ...(snapshot.todayThree !== undefined ? { todayThree: normalizeTodayThreeState(snapshot.todayThree) } : {}),
        ...(snapshot.openingLetter !== undefined ? { openingLetter: normalizeOpeningLetterState(snapshot.openingLetter) } : {}),
        ...(snapshot.bondPoints !== undefined ? { bondPoints: normalizeBondPoints(snapshot.bondPoints) } : {}),
        ...(snapshot.friendBorrowLedger !== undefined ? { friendBorrowLedger: normalizeBorrowLedger(snapshot.friendBorrowLedger) } : {}),
        ...(snapshot.soulFragments !== undefined ? { soulFragments: normalizeSoulFragmentLedger(snapshot.soulFragments) } : {}),
        ...(snapshot.clanTier !== undefined ? { clanTier: normalizeClanTier(snapshot.clanTier) } : {}),
        ...(snapshot.milestoneStage !== undefined ? { milestoneStage: normalizeMilestoneStage(snapshot.milestoneStage) } : {}),
        ...(snapshot.expertView === true ? { expertView: true } : {}),
        ...(snapshot.familySynergy !== undefined ? { familySynergy: normalizeFamilySynergy(snapshot.familySynergy) } : {}),
        ...(snapshot.pedigreeProbes !== undefined ? { pedigreeProbes: normalizePedigreeProbes(snapshot.pedigreeProbes) } : {}),
        ...(snapshot.hiddenLineageProbes !== undefined ? { hiddenLineageProbes: normalizePedigreeProbes(snapshot.hiddenLineageProbes) } : {}),
        ...(snapshot.statProbes !== undefined ? { statProbes: normalizePedigreeProbes(snapshot.statProbes) } : {}),
        ...(normalizeMarriageProposal(snapshot.marriageProposal) ? { marriageProposal: normalizeMarriageProposal(snapshot.marriageProposal) as MarriageProposal } : {}),
        ...(normalizeClanTradition(snapshot.clanTradition) ? { clanTradition: normalizeClanTradition(snapshot.clanTradition) as ClanTradition } : {}),
        ...(normalizeClanHall(snapshot.clanHall) ? { clanHall: normalizeClanHall(snapshot.clanHall) as string } : {}),
        ...(snapshot.customFactors !== undefined ? { customFactors: normalizeCustomFactors(snapshot.customFactors) } : {}),
        ...(normalizeTravelCountdown(snapshot.travelCountdown) ? { travelCountdown: normalizeTravelCountdown(snapshot.travelCountdown)! } : {}),
        ...(normalizeCountdownState(snapshot.countdown) ? { countdown: normalizeCountdownState(snapshot.countdown)! } : {}),
        ...(snapshot.gachaPity !== undefined ? { gachaPity: normalizeGachaPityBook(snapshot.gachaPity) } : {}),
        ...(snapshot.gachaWallet !== undefined ? { gachaWallet: normalizeGachaWalletSave(snapshot.gachaWallet) } : {}),
        ...(snapshot.femaleSystem !== undefined ? { femaleSystem: normalizeFemaleSystemState(snapshot.femaleSystem) } : {}),
        ...(snapshot.favoriteGeneralIds !== undefined ? { favoriteGeneralIds: normalizeFavoriteGeneralIds(snapshot.favoriteGeneralIds) } : {}),
        ...(snapshot.hallAssignments !== undefined ? { hallAssignments: normalizeHallAssignments(snapshot.hallAssignments) } : {}),
        ...(snapshot.dynamicRelations !== undefined ? { dynamicRelations: normalizeDynamicRelations(snapshot.dynamicRelations) } : {}),
        ...(snapshot.relationEventKeys !== undefined ? { relationEventKeys: normalizeRelationEventKeys(snapshot.relationEventKeys) } : {}),
        ...npcSaveFields(snapshot),
        ...(snapshot.lifeEncounter !== undefined && !isEmptyEncounterState(normalizeEncounterState(snapshot.lifeEncounter)) ? { lifeEncounter: normalizeEncounterState(snapshot.lifeEncounter) } : {}),
        ...(snapshot.lifePractice !== undefined && !isEmptyPracticeJoinState(normalizePracticeJoinState(snapshot.lifePractice)) ? { lifePractice: normalizePracticeJoinState(snapshot.lifePractice) } : {}),
        ...(snapshot.streetEncounter !== undefined && !isEmptyStreetEncounterState(normalizeStreetEncounterState(snapshot.streetEncounter)) ? { streetEncounter: normalizeStreetEncounterState(snapshot.streetEncounter) } : {}),
        ...(snapshot.legacyCount !== undefined ? { legacyCount: normalizeLegacyCount(snapshot.legacyCount) } : {}),
        ...(snapshot.officerState !== undefined ? { officerState: normalizeOfficerState(snapshot.officerState) } : {}),
        ...(snapshot.sandtableMarkersPlaced !== undefined ? { sandtableMarkersPlaced: normalizeSandtableMarkersPlaced(snapshot.sandtableMarkersPlaced) } : {}),
        ...(snapshot.sandtableMarkerTerritories !== undefined ? { sandtableMarkerTerritories: normalizeSandtableMarkerTerritories(snapshot.sandtableMarkerTerritories) } : {}),
        ...(snapshot.governanceAssignments !== undefined ? { governanceAssignments: normalizeGovernanceAssignments(snapshot.governanceAssignments) } : {}),
        ...(snapshot.autoGovernance !== undefined ? { autoGovernance: snapshot.autoGovernance === true } : {}),
        ...(typeof snapshot.magistrateUid === 'string' && snapshot.magistrateUid ? { magistrateUid: snapshot.magistrateUid } : {}),
        ...(snapshot.territories !== undefined ? { territories: normalizeKeepTerritories(snapshot.territories) } : {}),
        ...(snapshot.journalEntries !== undefined ? { journalEntries: normalizeJournalEntries(snapshot.journalEntries) } : {}),
        ...(snapshot.cityEconomy !== undefined ? { cityEconomy: normalizeCityEconomy(snapshot.cityEconomy, 0) } : {}),
        ...(typeof snapshot.cityDev === 'string' ? { cityDev: snapshot.cityDev } : {}),
        ...saveExtraWriteFields(saveExtraFieldsOf(snapshot)),
        ...(snapshot.territoryLevel !== undefined ? { territoryLevel: normalizeTerritoryLevel(snapshot.territoryLevel) } : {}),
        ...(snapshot.territoryUpgradePending !== undefined && normalizePendingTerritoryLevel(snapshot.territoryUpgradePending) !== undefined
            ? { territoryUpgradePending: normalizePendingTerritoryLevel(snapshot.territoryUpgradePending) }
            : {}),
        ...(snapshot.farewellLetters !== undefined ? { farewellLetters: normalizeFarewellLetters(snapshot.farewellLetters) } : {}),
        ...(snapshot.loginStreak !== undefined ? { loginStreak: normalizeLoginStreak(snapshot.loginStreak) } : {}),
        ...(snapshot.sevenDayJourney !== undefined ? { sevenDayJourney: normalizeSevenDayJourney(snapshot.sevenDayJourney) } : {}),
        ...(normalizeDailySubsidyRecord(snapshot.dailySubsidy) ? { dailySubsidy: normalizeDailySubsidyRecord(snapshot.dailySubsidy)! } : {}),
        ...(normalizeMonthlyCard(snapshot.monthlyCard) ? { monthlyCard: normalizeMonthlyCard(snapshot.monthlyCard)! } : {}),
        ...(normalizeOfficerTrial(snapshot.officerTrial) ? { officerTrial: normalizeOfficerTrial(snapshot.officerTrial)! } : {}),
        ...(snapshot.paidFeatureQuota ? { paidFeatureQuota: normalizePaidFeatureQuota(snapshot.paidFeatureQuota) } : {}),
        ...(snapshot.openingOffers ? { openingOffers: normalizeOpeningOfferState(snapshot.openingOffers) } : {}),
        ...(snapshot.playerLogs !== undefined ? { playerLogs: normalizePlayerLogs(snapshot.playerLogs) } : {}),
        ...(snapshot.dailyNews !== undefined ? { dailyNews: normalizeDailyNewsState(snapshot.dailyNews) } : {}),
        ...(snapshot.morningReport !== undefined ? { morningReport: normalizeMorningReportState(snapshot.morningReport) } : {}),
        ...(snapshot.generalDispatch !== undefined ? { generalDispatch: normalizeDispatchState(snapshot.generalDispatch) } : {}),
        ...(snapshot.streetEvent !== undefined && normalizeStreetEventState(snapshot.streetEvent).day !== null ? { streetEvent: normalizeStreetEventState(snapshot.streetEvent) } : {}),
        ...(snapshot.offlineBattleSnapshots !== undefined ? { offlineBattleSnapshots: normalizeOfflineBattleSnapshots(snapshot.offlineBattleSnapshots) } : {}),
        ...(normalizeTournamentState(snapshot.tournament) ? { tournament: normalizeTournamentState(snapshot.tournament)! } : {}),
        ...(normalizeWishPoolState(snapshot.wishPool) ? { wishPool: normalizeWishPoolState(snapshot.wishPool)! } : {}),
        ...(snapshot.offlineInteractionLog !== undefined ? { offlineInteractionLog: normalizeOfflineInteractionLog(snapshot.offlineInteractionLog) } : {}),
        ...(snapshot.sandtableUnlockHistory !== undefined ? { sandtableUnlockHistory: normalizeUnlockHistory(snapshot.sandtableUnlockHistory) } : {}),
        ...(normalizeStartingTalisman(snapshot.startingTalisman) !== null ? { startingTalisman: normalizeStartingTalisman(snapshot.startingTalisman)! } : {}),
        ...(typeof snapshot.lastBattleClaimId === 'string' ? { lastBattleClaimId: snapshot.lastBattleClaimId } : {}),
        ...(snapshot.firstYearRework === true ? { firstYearRework: true } : {}),
        ...(snapshot.familySystemUnlocked === true ? { familySystemUnlocked: true } : {}),
        ...(snapshot.matchmakerFirstVisitDone === true ? { matchmakerFirstVisitDone: true } : {}),
        ...(snapshot.amiTutor !== undefined && !isAmiTutorSaveEmpty(normalizeAmiTutorSave(snapshot.amiTutor)) ? { amiTutor: normalizeAmiTutorSave(snapshot.amiTutor) } : {}),
        ...(normalizeOpeningPhaseId(snapshot.openingPhase) !== null ? { openingPhase: normalizeOpeningPhaseId(snapshot.openingPhase)! } : {}),
        ...(snapshot.itemAcquisitionLog !== undefined ? { itemAcquisitionLog: normalizeAcquisitionLog(snapshot.itemAcquisitionLog) } : {}),
        ...(normalizeEnrollGrantDay(snapshot.enrollGrantDay) !== null ? { enrollGrantDay: normalizeEnrollGrantDay(snapshot.enrollGrantDay)! } : {}),
        ...(snapshot.aiAdaptiveStreak !== undefined ? { aiAdaptiveStreak: normalizeAiAdaptiveStreak(snapshot.aiAdaptiveStreak) } : {}),
        ...(normalizeInfusionRecords(snapshot.infusionRecords).length > 0 ? { infusionRecords: normalizeInfusionRecords(snapshot.infusionRecords) } : {}),
        ...(snapshot.salaryLedger !== undefined ? { salaryLedger: normalizeSalaryLedger(snapshot.salaryLedger) } : {}),
        ...(snapshot.grainDelist !== undefined ? { grainDelist: normalizeGrainDelistState(snapshot.grainDelist) } : {}),
        ...(normalizePendingSceneGambit(snapshot.pendingSceneGambit) ? { pendingSceneGambit: normalizePendingSceneGambit(snapshot.pendingSceneGambit)! } : {}),
        ...(snapshot.extremeTask !== undefined ? { extremeTask: normalizeExtremeTaskState(snapshot.extremeTask) } : {}),
        ...(normalizeClanPrestige(snapshot.clanPrestige) > 0 ? { clanPrestige: normalizeClanPrestige(snapshot.clanPrestige) } : {}),
        ...(normalizeIdleProposalSave(snapshot.idleProposals) ? { idleProposals: normalizeIdleProposalSave(snapshot.idleProposals)! } : {}),
        ...(isEmptyStable(normalizeStableSave(snapshot.stable)) ? {} : { stable: normalizeStableSave(snapshot.stable) }),
        ...(normalizeLifeWishClaimed(snapshot.lifeWishClaimed).length > 0 ? { lifeWishClaimed: normalizeLifeWishClaimed(snapshot.lifeWishClaimed) } : {}),
        ...(normalizeLifeBonds(snapshot.lifeBonds).length > 0 ? { lifeBonds: normalizeLifeBonds(snapshot.lifeBonds) } : {}),
        ...(normalizeLifeChildren(snapshot.lifeChildren).length > 0 ? { lifeChildren: normalizeLifeChildren(snapshot.lifeChildren) } : {}),
        ...(isEmptyLifeStory(normalizeLifeStory(snapshot.lifeStory)) ? {} : { lifeStory: normalizeLifeStory(snapshot.lifeStory) }),
        ...(isEmptyLifeGossip(normalizeLifeGossip(snapshot.lifeGossip)) ? {} : { lifeGossip: normalizeLifeGossip(snapshot.lifeGossip) }),
        ...normalizeLordDeedState({ lordDict: snapshot.lordDict, lordDeeds: snapshot.lordDeeds, lordSum: snapshot.lordSum }),
        ...(normalizeLifeProfileSave(snapshot.lifeProfile) ? { lifeProfile: normalizeLifeProfileSave(snapshot.lifeProfile) } : {}),
        ...(!isEmptyLifeStreetDay(normalizeLifeStreetDay(snapshot.lifeStreetDay)) ? { lifeStreetDay: normalizeLifeStreetDay(snapshot.lifeStreetDay) } : {}),
        ...(!isEmptySeasonFriendshipNet(normalizeSeasonFriendshipNet(snapshot.friendshipSeason)) ? { friendshipSeason: normalizeSeasonFriendshipNet(snapshot.friendshipSeason) } : {}),
        ...(normalizeShrineOfferingDay(snapshot.shrineOfferingDay) !== null ? { shrineOfferingDay: normalizeShrineOfferingDay(snapshot.shrineOfferingDay)! } : {}),
        ...(!isDefaultQuickResolveState(normalizeQuickResolveSave(snapshot.quickResolve)) ? { quickResolve: quickResolveSaveOf(normalizeQuickResolveSave(snapshot.quickResolve)) } : {}),
        ...(!isDefaultSeasonPassState(normalizeSeasonPassState(snapshot.seasonPass)) ? { seasonPass: normalizeSeasonPassState(snapshot.seasonPass) } : {}),
        ...(normalizeAcademyRecord(snapshot.academy, snapshot.gameTime) ? { academy: normalizeAcademyRecord(snapshot.academy, snapshot.gameTime)! } : {}),
        ...(snapshot.gachaMentorJournal !== undefined ? { gachaMentorJournal: normalizeGachaMentorJournal(snapshot.gachaMentorJournal) } : {}),
        ...(snapshot.hallAssignLog !== undefined ? { hallAssignLog: normalizeHallAssignLog(snapshot.hallAssignLog) } : {}),
        ...(snapshot.hallIntel !== undefined ? { hallIntel: normalizeHallIntel(snapshot.hallIntel) } : {}),
        ...(snapshot.hallWaitSeasons !== undefined ? { hallWaitSeasons: normalizeHallWaitSeasons(snapshot.hallWaitSeasons) } : {}),
        ...(normalizeHallMissionState(snapshot.hallMissions) ? { hallMissions: normalizeHallMissionState(snapshot.hallMissions)! } : {}),
        ...(normalizeMissionSave(snapshot.missionSave) ? { missionSave: normalizeMissionSave(snapshot.missionSave)! } : {}),
        ...(snapshot.inventoryRecords !== undefined ? { inventoryRecords: normalizeInventoryRecords(snapshot.inventoryRecords) } : {}),
        // 編制預設（PROG-2-0791）：#538 漏掉這一欄，存檔時會被丟掉
        ...(snapshot.sortiePresets !== undefined ? { sortiePresets: normalizeSortiePresets(snapshot.sortiePresets) } : {}),
        ...(snapshot.itemMeta !== undefined ? { itemMeta: normalizeItemMeta(snapshot.itemMeta) } : {}),
        ...(snapshot.rewardMeta !== undefined ? { rewardMeta: normalizeRewardMeta(snapshot.rewardMeta) } : {}),
        ...(snapshot.questState !== undefined ? { questState: normalizeQuestState(snapshot.questState) } : {}),
        ...(snapshot.collectionState !== undefined ? { collectionState: normalizeCollectionState(snapshot.collectionState) } : {}),
        ...(snapshot.storyMeta !== undefined ? { storyMeta: normalizeStoryMeta(snapshot.storyMeta) } : {}),
        ...(normalizeSeasonDigest(snapshot.seasonDigest).length > 0 ? { seasonDigest: normalizeSeasonDigest(snapshot.seasonDigest) } : {}),
        ...(normalizeOccupancyRecords(snapshot.occupancy).length > 0 ? { occupancy: normalizeOccupancyRecords(snapshot.occupancy) } : {}),
        ...(isEmptyFamilyState(normalizeFamilyState(snapshot.familyState)) ? {} : { familyState: normalizeFamilyState(snapshot.familyState) }),
        ...(snapshot.legendaryMentoringUsedIds !== undefined ? { legendaryMentoringUsedIds: normalizeLegendaryMentoringUsedIds(snapshot.legendaryMentoringUsedIds) } : {}),
        ...(snapshot.firstMeetGeneralIds !== undefined ? { firstMeetGeneralIds: normalizeFirstMeetGeneralIds(snapshot.firstMeetGeneralIds) } : {}),
        ...(snapshot.annualRanking !== undefined ? { annualRanking: snapshot.annualRanking } : {}),
        ...(snapshot.honorWall !== undefined ? { honorWall: migrateHonorWallSaveSlice(snapshot.honorWall) } : {}),
        ...(snapshot.friendships !== undefined ? { friendships: snapshot.friendships } : {}),
        ...(snapshot.friendshipPairs !== undefined ? { friendshipPairs: snapshot.friendshipPairs } : {}),
        ...(snapshot.friendshipActionLog !== undefined ? { friendshipActionLog: snapshot.friendshipActionLog } : {}),
        ...(snapshot.payrollGiftLog !== undefined ? { payrollGiftLog: normalizePayrollGiftLog(snapshot.payrollGiftLog) } : {}),
    };
}

/** 轉蛋錢包存檔形狀：三個欄位都是非負整數，壞掉的欄位補 0 */
export interface GachaWalletSave {
    gems: number;
    gold: number;
    tickets: number;
    /** 銅錢符；舊檔缺欄位補 0（PROG-2-0339） */
    bronze: number;
    /** 求籤令；舊檔缺欄位補 0（PROG-2-0339） */
    oracle: number;
    /** 支援券；舊檔缺欄位補 0（PROG-2-1085） */
    mentorTickets: number;
    /** 積分（教官卡滿星溢出）；舊檔缺欄位補 0（PROG-2-1095） */
    scorePoints: number;
}

export function normalizeGachaWalletSave(value: unknown): GachaWalletSave {
    const raw = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof GachaWalletSave, unknown>>;
    const pick = (key: keyof GachaWalletSave): number => {
        const n = Math.floor(Number(raw[key]));
        return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    return { gems: pick('gems'), gold: pick('gold'), tickets: pick('tickets'), bronze: pick('bronze'), oracle: pick('oracle'), mentorTickets: pick('mentorTickets'), scorePoints: pick('scorePoints') };
}

/** 名聲：非負整數，壞掉視為 0 */
export function normalizeFame(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

/** 點數（溢出轉化積分）：舊檔沒有欄位視為 0 */
export function normalizeScorePoints(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

/** 自動培育券數：舊檔沒有欄位視為 0 */
export function normalizeAutoNurtureTickets(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

/** 布林旗標：舊檔沒有欄位或型別不對視為 false */
/** 後加的旗標：舊檔沒有欄位時保持缺席（讀檔端據此推算），有值才保留 */
function optionalFlag<K extends string>(value: unknown, key: K): Partial<Record<K, boolean>> {
    return typeof value === 'boolean' ? { [key]: value } as Record<K, boolean> : {};
}

/** 最近一次打完年終守城的年份（PROG-2-9426）：正整數才算，其餘當作沒打過（0） */
export function normalizeYearEndDefenseYear(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/** 年終守城結果（PROG-2-9431）：合法才寫回存檔，壞值丟掉 */
function yearEndDefenseResultField(value: unknown): { yearEndDefenseResult?: YearEndDefenseResult } {
    const result = normalizeYearEndDefenseResult(value);
    return result ? { yearEndDefenseResult: result } : {};
}

/** 年終典禮的年收入與去年分數（PROG-2-10050）：合法且非零才寫回存檔 */
function ceremonyScoreFields(resources: unknown): { yearSilverIncome?: number; lastCeremonyScore?: { year: number; score: number } } {
    const src = (resources ?? {}) as { yearSilverIncome?: unknown; lastCeremonyScore?: unknown };
    const income = normalizeYearSilverIncome(src.yearSilverIncome);
    const last = normalizeLastCeremonyScore(src.lastCeremonyScore);
    return { ...(income > 0 ? { yearSilverIncome: income } : {}), ...(last ? { lastCeremonyScore: last } : {}) };
}

export function normalizeFlag(value: unknown): boolean {
    return value === true;
}

/** 舊檔沒有欄位視為空；壞掉的項目丟棄，不猜測 */
function normalizePendingLifespanDeaths(value: unknown): PendingLifespanDeath[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is PendingLifespanDeath =>
        !!item && typeof item.generalId === 'string' && typeof item.age === 'number' && Number.isFinite(item.age));
}

/** 重新開始／還原視窗要寫清楚的「會失去什麼」 */
export interface SaveBrief {
    year: number;
    season: number;
    generals: number;
    /** 備份時間（毫秒）；目前這局沒有 */
    savedAt: number | null;
}

export type SaveRestartFailure = 'NO_SAVE' | 'BACKUP_FAILED' | 'CLEAR_FAILED' | 'NO_BACKUP' | 'BACKUP_INVALID' | 'RESTORE_FAILED';
export type SaveRestartResult = { ok: true } | { ok: false; reason: SaveRestartFailure };

interface RestartEnvelope {
    v: 1;
    savedAt: number;
    snapshot: PlayerSaveSnapshot;
    /** 相關資料鍵的原值；該鍵當時不存在記 null */
    companions: Record<string, unknown>;
    /** 名冊快取（localStorage）；沒有記 null */
    roster?: string | null;
}

/** 內容比對用：物件鍵排序後轉字串（各儲存後端讀回的鍵順序可能不同），不存在一律當 null */
/** 寫檔時比「內容有沒有變」：存檔時間與附加三欄之外全部相同才算沒變 */
function sameContent(previous: unknown, next: unknown): boolean {
    const content = (value: unknown): string => {
        const { savedAt: _at, progressSeq: _seq, pristine: _fresh, heirCards: _cards, ...rest } = validatePlayerSaveSnapshot(value);
        return comparable(rest);
    };
    try {
        return content(previous) === content(next);
    } catch {
        return false;
    }
}

function comparable(value: unknown): string {
    return JSON.stringify(value ?? null, (_key, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v));
}

/** 兩份整局資料不同的地方（snapshot／roster／附屬鍵名）；附屬鍵逐一比，漏鍵與內容不同都算 */
function envelopeDiff(a: RestartEnvelope, b: RestartEnvelope): string[] {
    const diff = PLAYER_SAVE_COMPANION_KEYS.filter((key) => holdsCompanion(b, key) && comparable(a.companions[key]) !== comparable(b.companions[key]));
    if (comparable(a.snapshot) !== comparable(b.snapshot)) diff.push('snapshot');
    if (comparable(a.roster) !== comparable(b.roster)) diff.push('roster');
    return diff;
}

export function briefOfSnapshot(snapshot: PlayerSaveSnapshot, savedAt: number | null = null): SaveBrief {
    return {
        year: snapshot.gameTime.currentYear,
        season: snapshot.gameTime.currentSeason,
        generals: snapshot.roster.length,
        savedAt,
    };
}

/** 版本戳：沒有或壞掉視為 0 */
function revOf(raw: unknown): number {
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : 0;
}

interface RawCopy {
    savedAt?: number;
    entries?: Record<string, unknown>;
}

/** 副本裡的進度：[經過季數, 武將數]；讀不出的算 0。只看原始欄位，不驗證、不升版 */
function copyProgress(copy: RawCopy | null): [number, number] {
    let best: [number, number] = [0, 0];
    for (const raw of Object.values(copy?.entries ?? {})) {
        const snap = raw as { gameTime?: { totalSeasonsElapsed?: unknown }; roster?: unknown } | null;
        const seasons = Number(snap?.gameTime?.totalSeasonsElapsed) || 0;
        const roster = Array.isArray(snap?.roster) ? snap.roster.length : 0;
        if (seasons > best[0] || (seasons === best[0] && roster > best[1])) best = [seasons, roster];
    }
    return best;
}

function compareProgress(a: RawCopy | null, b: RawCopy | null): number {
    const [x, y] = [copyProgress(a), copyProgress(b)];
    return x[0] - y[0] || x[1] - y[1];
}

export class PlayerSaveService {
    private _ready: Promise<void> | null = null;
    private _lastLoadRecoveredFromBackup = false;
    private _lastSixTableErrors: readonly string[] = [];
    private _reattached = false;
    private _sessionLoadFailed = false;
    private _abandoned = false;
    /** 放棄舊檔清到一半又放不回去：讀檔一律失敗，不可讓玩家拿半套資料進新局 */
    private _halfCleared = false;
    /** 記憶體裡這局對應的版本戳；null＝還沒讀過也沒寫過，不比對 */
    private _seenRev: number | null = null;
    /** 最近一次讀檔看到的版本戳，套用成功後才採用 */
    private _readRev: number | null = null;
    private _staleTab = false;
    /** 這次執行已經成功重新開始／還原上一局 */
    private _replaced = false;
    private _writing: Promise<unknown> = Promise.resolve();

    /** guard＝saveGuard 開關：另存雙份＋檢查碼；主檔照舊寫最新，關掉開關仍讀得到 */
    constructor(private readonly _adapter: DataStorageAdapter, private readonly _key: string = PLAYER_SAVE_KEY, private readonly _guard: boolean = false) {}

    public get adapterName(): string {
        return this._adapter.adapterName;
    }

    /** 最近一次 load() 是否改從備份讀回（DS-14）；每次 load() 都會重設 */
    public lastLoadRecoveredFromBackup(): boolean {
        return this._lastLoadRecoveredFromBackup;
    }

    /** 存檔目前是否暫停（讀檔失敗、已放棄舊檔等重新載入，或另一個分頁有較新的進度） */
    public get saveBlocked(): boolean {
        return this._sessionLoadFailed || this._abandoned || this._staleTab;
    }

    /** 儲存裡的版本戳已不是本分頁讀到的那份：停止存檔直到重新整理頁面 */
    public get staleTab(): boolean {
        return this._staleTab;
    }

    /**
     * 附屬鍵與上傳的寫入閘門：和存檔用同一套封鎖。順便比一次版本戳，不必等到存檔被擋才知道自己落後。
     * 排在存檔佇列後面，自己正在寫的那筆不會被誤認成別的分頁。
     */
    public async writable(): Promise<boolean> {
        if (this.saveBlocked) return false;
        try {
            await this._ensureReady();
            await this._compareRev();
        } catch {
            return false;
        }
        return !this.saveBlocked;
    }

    /**
     * 讀版本戳並和本分頁記得的那份比對，不同就停止存檔。回傳讀到的版本戳。
     * 排在存檔佇列後面，自己正在寫的那筆不會被誤認成別的分頁。
     */
    private _compareRev(): Promise<number> {
        const job = this._writing.then(async () => {
            const rev = revOf(await this._adapter.get<unknown>(this._revKey));
            if (this._seenRev !== null && rev !== this._seenRev) this._staleTab = true;
            return rev;
        });
        this._writing = job.catch(() => undefined);
        return job;
    }

    /** 名冊快取（localStorage，同步寫入）是否不可覆寫；放棄舊檔、重新開始之後清快取要放行 */
    public get rosterBlocked(): boolean {
        if (this._halfCleared) return true;
        return !this._abandoned && !this._replaced && (this._sessionLoadFailed || this._staleTab);
    }

    /** 這次開機是否用中繼鍵接回上次沒換完的那局（PROG-2-12456）；開機期間不會重設 */
    public reattachedFromSwap(): boolean {
        return this._reattached;
    }

    /** 最近一次存檔時六表列驗證的錯誤（MVP-12）；只回報，不阻擋存檔 */
    public lastSixTableErrors(): readonly string[] {
        return this._lastSixTableErrors;
    }

    /**
     * 寫入新存檔前，若目前主檔有效，先把它保留到備份槽（DS-14）。
     * 主檔已損壞時不覆蓋既有備份，避免好的備份被壞檔取代。
     */
    public async save(snapshot: PlayerSaveSnapshot, saveRev?: number): Promise<void> {
        // 讀檔沒成功時記憶體不是玩家的進度，寫下去會蓋掉舊檔（主檔與備份都會沒了）
        if (this._sessionLoadFailed || this._abandoned) throw new Error('[PlayerSaveService] 讀檔失敗，已停止存檔');
        await this._ensureReady();
        // 同一分頁的寫入排隊，免得兩筆拿同一個版本戳去比對、被自己擋下
        const job = this._writing.then(() => this._saveStamped(snapshot, saveRev));
        this._writing = job.catch(() => undefined);
        return job;
    }

    /** 補上流水號、新局旗標與卡片副本再寫 */
    private async _saveStamped(snapshot: PlayerSaveSnapshot, saveRev?: number): Promise<void> {
        // 落後的分頁連卡片標記都不可動
        if (this._seenRev !== null && revOf(await this._adapter.get<unknown>(this._revKey)) !== this._seenRev) this._staleTab = true;
        let stamped = snapshot;
        try {
            if (this._staleTab) throw new Error('stale');
            const previous = (await this._adapter.get<unknown>(this._key)) ?? (await this._adapter.get<unknown>(this._backupKey));
            stamped = await stampSaveFields(this._adapter, snapshot, previous, saveRev, sameContent(previous, snapshot));
        } catch (error) {
            console.warn('[PlayerSaveService] 附加欄位沒補上，照原樣存檔', error);
        }
        await this._saveNow(stamped, saveRev);
        if (stamped.heirCards) await this._claimCards(stamped.npcPlayerId);
    }

    private async _saveNow(snapshot: PlayerSaveSnapshot, saveRev?: number): Promise<void> {
        let released = false;
        for (;;) {
            if (this._staleTab) throw new Error('[PlayerSaveService] 另一個分頁有較新的進度，已停止存檔');
            try {
                await this._writeMain(snapshot, saveRev, this._seenRev);
                break;
            } catch (error) {
                if (!isQuotaError(error)) throw error;
                // 卡片副本最低優先：先全部丟掉再試
                if (!released) {
                    released = true;
                    await this._releaseHeirCopies(true);
                    // 這次要寫的卡若沒有別的去處，照樣帶著
                    if (await secureHeirCards(this._adapter, snapshot)) snapshot = stripHeirCards(snapshot);
                    continue;
                }
                // 雙份只是多一層保險：空間不夠時先讓出來
                // 開過再關留下的槽也要讓，否則會先刪到玩家的另存副本
                if (await this._freeSlots()) continue;
                // 另存副本佔的空間不可讓正常存檔寫不進去
                if (!(await this._dropOldestCopy())) throw error;
            }
        }
        if (this._guard) await this._writeSlot(snapshot, saveRev ?? this._seenRev);
    }

    private get _slotKeys(): string[] {
        return PLAYER_SAVE_SLOT_SUFFIXES.map((suffix) => `${this._key}${suffix}`);
    }

    private async _readSlots(): Promise<{ a: unknown; b: unknown }> {
        const [a, b] = this._slotKeys;
        return { a: await this._adapter.get<unknown>(a), b: await this._adapter.get<unknown>(b) };
    }

    /** 主檔寫成功後才寫一格；任何失敗都不影響這次存檔 */
    private async _writeSlot(snapshot: PlayerSaveSnapshot, written: number | null): Promise<void> {
        try {
            // 版本戳用本分頁那次寫入的：中間被別的分頁寫過就整筆不寫
            const rev = written ?? revOf(await this._adapter.get<unknown>(this._revKey));
            // over＝此刻備份的指紋：讀檔時備份沒變過，就知道這槽比它新（匯入舊檔時 savedAt 不可靠）
            const over = await this._backupMark();
            const payload = JSON.stringify({ rev, over, save: stripHeirCards(validatePlayerSaveSnapshot(snapshot)) });
            const plan = planSlotWrite(await this._readSlots(), payload);
            const key = this._slotKeys[plan.slot === 'a' ? 0 : 1];
            await this._adapter.setIfMatches(this._revKey, (current) => revOf(current) === rev, [[key, plan.record]]);
        } catch (error) {
            console.warn('[PlayerSaveService] 備份槽沒寫成（主檔已存好）', error);
        }
    }

    private async _backupMark(): Promise<string> {
        return saveChecksum(comparable((await this._adapter.get<unknown>(this._backupKey)) ?? null));
    }

    /** 為別的寫入讓出槽：只在主檔完好時清，主檔壞掉時槽可能是唯一的好檔 */
    private async _freeSlots(): Promise<boolean> {
        try {
            const main = await this._adapter.get<unknown>(this._key);
            return main !== null && this._isValid(main) && await this._dropSlots();
        } catch {
            return false;
        }
    }

    /** 清掉雙份槽；有清到東西回 true */
    private async _dropSlots(): Promise<boolean> {
        let dropped = false;
        for (const key of this._slotKeys) {
            if ((await this._adapter.get<unknown>(key)) === null) continue;
            await this._adapter.delete(key);
            dropped = true;
        }
        return dropped;
    }

    /**
     * 版本戳等於目前值的最新好槽才可用（落後的可能是重新開始前的舊局）。
     * orphan＝主檔與備份都沒有：版本戳對不上也要用（版本戳鍵可能單獨遺失），
     * 只有存檔時間不晚於「重新開始／還原」備份時間的槽算舊局。
     * damaged＝有槽寫過但驗不過：主檔與備份都沒有時不可當新玩家。
     */
    private async _pickGuardSlot(orphan: boolean): Promise<{ snapshot: PlayerSaveSnapshot | null; newerThanBackup: boolean; damaged: boolean }> {
        const slots = await this._readSlots();
        let damaged = [slots.a, slots.b].some((raw) => pickSlot({ a: raw, b: null }).state === 'both-bad');
        const none = { snapshot: null, newerThanBackup: false };
        const best = pickSlot(slots).record;
        if (!best) return { ...none, damaged };
        try {
            const { rev, over, save } = JSON.parse(best.payload) as { rev: number; over?: string; save: unknown };
            const snapshot = validatePlayerSaveSnapshot(save);
            if (rev !== revOf(await this._adapter.get<unknown>(this._revKey))) {
                if (!orphan) return { ...none, damaged };
                const restart = await this._readEnvelope(this._restartKey);
                if (restart && restart !== 'BAD' && Date.parse(snapshot.savedAt) <= restart.savedAt) return { ...none, damaged };
            }
            return { snapshot, newerThanBackup: over === await this._backupMark(), damaged };
        } catch {
            damaged = true;
            return { ...none, damaged };
        }
    }

    /** 主檔讀得到就用主檔；否則在備份與雙份槽之間取較新的 */
    private async _readGuarded(): Promise<PlayerSaveSnapshot | null> {
        let main: PlayerSaveSnapshot | null = null;
        let failure: unknown = null;
        try {
            main = await this._readPlain();
        } catch (error) {
            failure = error;
        }
        if (main && !this._lastLoadRecoveredFromBackup) return main;
        const slot = await this._pickGuardSlot(!main && !failure);
        if (slot.snapshot && (!main || slot.newerThanBackup || Date.parse(slot.snapshot.savedAt) >= Date.parse(main.savedAt))) {
            this._lastLoadRecoveredFromBackup = true;
            return slot.snapshot;
        }
        if (main) return main;
        if (failure) throw failure;
        if (slot.damaged) throw new Error('[PlayerSaveService] 存檔備份損壞，不可當成新玩家');
        return null;
    }

    /**
     * 丟掉儲存裡的卡片副本（主檔與備份；all 再含另存副本），讓空間不因本欄位比沒有它時少。
     * 只丟「卡片另有去處」的那幾份；停放區是唯一副本，永遠不刪。
     */
    private async _releaseHeirCopies(all: boolean): Promise<void> {
        const saveKeys = [this._key, this._backupKey];
        for (const key of saveKeys) {
            try {
                const raw = await this._adapter.get<{ heirCards?: unknown }>(key);
                if (!raw?.heirCards || !(await secureHeirCards(this._adapter, raw))) continue;
                await this._adapter.set(key, stripHeirCards(raw));
            } catch { /* 這一鍵維持原樣 */ }
        }
        if (!all) return;
        for (const suffix of [PLAYER_SAVE_LOADFAIL_SUFFIX, PLAYER_SAVE_LOADFAIL_PREV_SUFFIX, PLAYER_SAVE_LOADFAIL_BEST_SUFFIX, PLAYER_SAVE_PRERESTORE_SUFFIX]) {
            try {
                const copy = await this._adapter.get<RawCopy>(`${this._key}${suffix}`);
                if (!copy?.entries) continue;
                const entries = { ...copy.entries };
                let changed = false;
                for (const key of saveKeys) {
                    if (!(entries[key] as { heirCards?: unknown } | null)?.heirCards || !(await secureHeirCards(this._adapter, entries[key]))) continue;
                    entries[key] = stripHeirCards(entries[key]);
                    changed = true;
                }
                if (changed) await this._adapter.set(`${this._key}${suffix}`, { ...copy, entries });
            } catch { /* 這一份維持原樣 */ }
        }
    }

    /** release 之後主檔或備份還帶著卡片＝那是唯一副本 */
    private async _holdsOnlyCopy(): Promise<boolean> {
        for (const key of [this._key, this._backupKey]) {
            if ((await this._adapter.get<{ heirCards?: unknown }>(key))?.heirCards) return true;
        }
        return false;
    }

    /** 另存副本裡還有卡片的唯一副本嗎（next＝要蓋上去的內容） */
    private async _copyCardsSafe(copy: unknown, next: Record<string, unknown> = {}): Promise<boolean> {
        const entries = (copy as RawCopy | null | undefined)?.entries;
        for (const key of [this._key, this._backupKey]) {
            if (!(await secureHeirCards(this._adapter, entries?.[key], next[this._key]))) return false;
        }
        return true;
    }

    /** 清掉一份另存副本：進度最少的先清，同進度清最舊；沒有可清的回 false。只在正常存檔時用（讀檔失敗中不會走到這裡） */
    private async _dropOldestCopy(): Promise<boolean> {
        const found: { key: string; copy: RawCopy }[] = [];
        for (const suffix of [PLAYER_SAVE_LOADFAIL_SUFFIX, PLAYER_SAVE_LOADFAIL_PREV_SUFFIX, PLAYER_SAVE_LOADFAIL_BEST_SUFFIX, PLAYER_SAVE_PRERESTORE_SUFFIX]) {
            const key = `${this._key}${suffix}`;
            const copy = await this._adapter.get<RawCopy>(key);
            if (copy !== null && copy !== undefined) found.push({ key, copy });
        }
        found.sort((a, b) => compareProgress(a.copy, b.copy) || (a.copy.savedAt ?? 0) - (b.copy.savedAt ?? 0));
        for (const { key, copy } of found) {
            try {
                await this._archiveBeforeOverwrite(key, {});
                await this._adapter.delete(key);
                return true;
            } catch {
                // 歸檔寫不進去：這份只丟掉傳承以外的內容；已經只剩傳承資料的換下一份
                if (!(await this._copyCardsSafe(copy))) continue;
                const lineage = lineageOf(copy);
                if (Object.keys(copy.entries ?? {}).every((k) => k in lineage || (copy.entries ?? {})[k] === null)) continue;
                await this._adapter.set(key, { v: 1, savedAt: copy.savedAt, entries: lineage });
                return true;
            }
        }
        return false;
    }

    private async _liveLineage(): Promise<Record<string, unknown>> {
        const live: Record<string, unknown> = {};
        for (const key of LINEAGE_COMPANION_KEYS) live[key] = await this._adapter.get<unknown>(key);
        return live;
    }

    /** 覆蓋或刪除一份整局備份／另存副本之前：裡面的傳承資料若現行鍵與新內容都沒有，先歸檔 */
    private async _archiveBeforeOverwrite(key: string, next: Record<string, unknown>): Promise<void> {
        const raw = await this._adapter.get<unknown>(key);
        if (!(await this._copyCardsSafe(raw, next))) throw new Error('[PlayerSaveService] 副本裡的卡沒有別的去處，不覆蓋');
        const old = lineageOf(raw);
        if (Object.keys(old).length > 0) await this._archiveLineage(old, [await this._liveLineage(), next]);
    }

    /** 清中繼鍵：裡面的傳承資料若現行鍵與備份槽都沒有，先歸檔；歸檔失敗丟錯、中繼鍵留著 */
    private async _dropSwap(): Promise<void> {
        await this._archiveBeforeOverwrite(this._swapKey, lineageOf(await this._adapter.get<unknown>(this._restartKey)));
        await this._adapter.delete(this._swapKey);
    }

    /** 把 source 裡 held 沒有、歸檔也沒有的傳承資料併進歸檔鍵；寫入後讀回驗過，失敗丟錯（呼叫端就不可清掉來源） */
    private async _archiveLineage(source: Record<string, unknown>, held: ReadonlyArray<Record<string, unknown>> = []): Promise<void> {
        const archiveKey = `${this._key}${PLAYER_SAVE_LINEAGE_ARCHIVE_SUFFIX}`;
        const raw = await this._adapter.get<{ entries?: Record<string, unknown[]> }>(archiveKey);
        // 歸檔本身讀起來不對也不丟，整份收進 _unreadable
        const entries: Record<string, unknown[]> = raw === null || raw === undefined ? {}
            : raw.entries && typeof raw.entries === 'object' ? { ...raw.entries } : { _unreadable: [raw] };
        let added = false;
        for (const key of LINEAGE_COMPANION_KEYS) {
            const have = new Set([entries[key], ...held.map((h) => h[key])].flatMap(lineageItems).map(comparable));
            const fresh = lineageItems(source[key]).filter((item) => !have.has(comparable(item)));
            if (fresh.length === 0) continue;
            entries[key] = [...(entries[key] ?? []), ...fresh];
            added = true;
        }
        if (!added) return;
        const next = { v: 1, entries };
        await this._adapter.set(archiveKey, next);
        if (comparable(await this._adapter.get<unknown>(archiveKey)) !== comparable(next)) throw new Error('[PlayerSaveService] 傳承歸檔寫入失敗');
    }

    /** expected 不是 null 時，只有儲存裡的版本戳仍等於它才寫（比對與寫入同一個交易） */
    private async _writeMain(snapshot: PlayerSaveSnapshot, saveRev: number | undefined, expected: number | null): Promise<void> {
        const validated = validatePlayerSaveSnapshot(snapshot);
        this._lastSixTableErrors = mapSnapshotToSixTables(validated).errors;
        const previous = await this._adapter.get<unknown>(this._key);
        if (!(await secureHeirCards(this._adapter, previous, validated))) {
            throw Object.assign(new Error('[PlayerSaveService] 舊主檔的卡補不回本機，不覆蓋'), { name: 'QuotaExceededError' });
        }
        const entries: [string, unknown][] = [];
        if (previous !== null && this._isValid(previous)) entries.push([this._backupKey, stripHeirCards(previous)]);
        entries.push([this._key, validated]);
        // 存檔版本戳（PROG-2-9201）：另存一個旁路鍵，不進快照；舊檔沒有此鍵讀回 0，快照格式與頂層欄位白名單都不變
        if (saveRev !== undefined) entries.push([this._revKey, saveRev]);
        const written = await this._adapter.setIfMatches(this._revKey, (current) => expected === null || revOf(current) === expected, entries);
        if (!written) {
            this._staleTab = true;
            throw new Error('[PlayerSaveService] 另一個分頁有較新的進度，已停止存檔');
        }
        if (saveRev !== undefined) this._seenRev = saveRev;
    }

    /** 共通 API 的存檔版本戳（單調遞增整數）；沒有或壞掉視為 0 */
    public async loadRev(): Promise<number> {
        await this._ensureReady();
        return revOf(await this._adapter.get<unknown>(this._revKey));
    }

    /**
     * 主檔與備份都沒有時回傳 null；主檔不見或格式錯誤時退回備份並記錄（DS-14）。
     * 主檔壞掉而備份也無效或沒有時拋出主檔的錯誤；主檔不見而備份無效時拋出備份的錯誤（不可當成新玩家）。
     */
    public async load(): Promise<PlayerSaveSnapshot | null> {
        await this._ensureReady();
        if (this._halfCleared) throw new Error('[PlayerSaveService] 舊檔只清掉一部分，請重新放棄或重新開啟遊戲');
        // 先讀版本戳再讀主檔：中間被別的分頁寫入時寧可判成舊的。
        // 重讀時版本戳變了代表別的分頁寫過：照樣讀出給畫面用，但本分頁停存（舊版程式重讀新版存檔會削掉它不認得的數值）
        const rev = await this._compareRev();
        const snapshot = await this._readMain();
        // 傅肜併傅彤：快照外的儲存跟著併（別的分頁寫過、本分頁停存時不動）
        if (snapshot && await this.writable()) {
            await migrateFuMergeStores(this._adapter, snapshot.gameTime?.currentYear ?? 0);
            // 補卡失敗不擋讀檔：存檔裡那份還在，下次讀檔再補
            await restoreHeirCards(this._adapter, snapshot).catch((error) => console.warn('[PlayerSaveService] 卡片沒補回本機', error));
        }
        this._readRev = rev;
        if (this._seenRev === null) this._seenRev = rev;
        return snapshot;
    }

    private _readMain(): Promise<PlayerSaveSnapshot | null> {
        return this._guard ? this._readGuarded() : this._readPlain();
    }

    private async _readPlain(): Promise<PlayerSaveSnapshot | null> {
        this._lastLoadRecoveredFromBackup = false;
        const raw = await this._adapter.get<unknown>(this._key);
        if (raw === null) {
            const only = await this._adapter.get<unknown>(this._backupKey);
            if (only === null) return null;
            const restored = validatePlayerSaveSnapshot(only);
            this._lastLoadRecoveredFromBackup = true;
            return restored;
        }
        try {
            return validatePlayerSaveSnapshot(raw);
        } catch (error) {
            const backup = await this._adapter.get<unknown>(this._backupKey);
            if (backup === null || !this._isValid(backup)) throw error;
            this._lastLoadRecoveredFromBackup = true;
            return validatePlayerSaveSnapshot(backup);
        }
    }

    /**
     * 遊戲讀檔（讀出＋套用）的結果。失敗：立刻禁止存檔，並把原始資料原樣另存一份；下次讀檔成功才解除。
     * 由 GameSession.load() 呼叫；其他地方單純讀一下失敗不影響。
     */
    public async reportSessionLoad(ok: boolean): Promise<void> {
        this._sessionLoadFailed = !ok;
        if (ok && this._readRev !== null) this._seenRev = this._readRev;
        this._readRev = null;
        if (!ok && !this._halfCleared) await this._preserveRaw();
    }

    /**
     * 讀不出舊檔時，玩家二次確認後放棄它重新開始：原樣備份寫入並讀回驗過才清舊檔。
     * 成功後本次執行仍不可存檔（記憶體還是舊狀態），呼叫端要重新載入遊戲。
     * 清到一半失敗就把原值放回去並解除放棄狀態；放不回去才維持停存。
     */
    public async abandonUnreadableSave(): Promise<boolean> {
        try {
            await this._ensureReady();
            if (!(await this._preserveRaw())) return false;
            const before = await this._captureRaw();
            const abandoned = (before.get(this._key) as { npcPlayerId?: unknown } | null)?.npcPlayerId;
            const undo = typeof abandoned === 'string' && abandoned ? await this._retireBeforeLeaving(abandoned) : async () => undefined;
            if (!undo) return false;
            this._abandoned = true;
            try {
                // 主檔與備份最後清：前面任何一步失敗，舊局都還讀得到
                // 傳承資料先歸檔才清；歸檔失敗就留在現行鍵（寧可新局看得到舊卡）
                let archived = true;
                try { await this._archiveLineage(await this._liveLineage()); } catch { archived = false; }
                for (const key of PLAYER_SAVE_COMPANION_KEYS) {
                    if (archived || !LINEAGE_COMPANION_KEYS.includes(key)) await this._adapter.delete(key);
                }
                try { await this._dropSwap(); } catch { /* 歸檔寫不進去就留著中繼鍵 */ }
                await this.clear();
                // 讀不出編號的壞檔：留下的本機卡標成來源不明，不讓新局帶走
                await this._claimCards('unknown');
            } catch {
                await this._restoreRaw(before);
                this._halfCleared = !(await this._matchesRaw(before));
                this._abandoned = this._halfCleared;
                await undo();
                return false;
            }
            this._halfCleared = false;
            return true;
        } catch {
            return false;
        }
    }

    private async _matchesRaw(raw: ReadonlyMap<string, unknown>): Promise<boolean> {
        try {
            const now = await this._captureRaw();
            return Array.from(raw.entries()).every(([key, value]) => comparable(now.get(key)) === comparable(value));
        } catch {
            return false;
        }
    }

    /** 各存檔鍵的原值照抄到 .loadfail（或指定後綴）；主檔讀不到或寫不進去回 false。沒有任何存檔時不覆蓋舊的那份 */
    private async _preserveRaw(suffix: string = PLAYER_SAVE_LOADFAIL_SUFFIX): Promise<boolean> {
        try {
            await this._adapter.init();
            const entries: Record<string, unknown> = {};
            const saveKeys = [this._key, this._backupKey];
            for (const key of saveKeys) entries[key] = (await this._adapter.get<unknown>(key)) ?? null;
            // 主檔與備份都不能用時才連雙份槽一起另存（平常多存會讓另存副本更容易寫不下）
            if (saveKeys.every((key) => entries[key] === null || !this._isValid(entries[key]))) {
                for (const key of this._slotKeys) {
                    const value = (await this._adapter.get<unknown>(key)) ?? null;
                    if (value === null) continue;
                    entries[key] = value;
                    saveKeys.push(key);
                }
            }
            if (saveKeys.every((key) => entries[key] === null)) return true;
            for (const key of [this._revKey, this._restartKey, this._swapKey, ...PLAYER_SAVE_COMPANION_KEYS]) {
                try { entries[key] = (await this._adapter.get<unknown>(key)) ?? null; } catch { /* 附屬鍵讀不到就略過 */ }
            }
            // 另存副本不帶卡片副本（卡先確認在本機或停放區；補不進去就原樣抄）
            for (const key of [this._key, this._backupKey]) {
                if (await secureHeirCards(this._adapter, entries[key])) entries[key] = stripHeirCards(entries[key]);
            }
            const copyKey = `${this._key}${suffix}`;
            // 搬不動舊副本就丟錯走下面的 false，不可直接蓋掉
            if (suffix === PLAYER_SAVE_LOADFAIL_SUFFIX) await this._shiftLoadfail(entries);
            await this._archiveBeforeOverwrite(copyKey, entries);
            const copy = { v: 1, savedAt: Date.now(), entries };
            try {
                await this._adapter.set(copyKey, copy);
            } catch (error) {
                if (!isQuotaError(error) || !(await this._freeSlots())) throw error;
                await this._adapter.set(copyKey, copy);
            }
            const back = await this._adapter.get<{ entries?: unknown }>(copyKey);
            return comparable(back?.entries) === comparable(entries);
        } catch {
            return false;
        }
    }

    /** 新副本要寫進 .loadfail 之前：內容不同的舊副本往後挪，被擠出的那份進度較多才收進 .best */
    private async _shiftLoadfail(next: Record<string, unknown>): Promise<void> {
        const latest = await this._adapter.get<RawCopy>(`${this._key}${PLAYER_SAVE_LOADFAIL_SUFFIX}`);
        const saves = (entries?: Record<string, unknown>): string => comparable([entries?.[this._key] ?? null, entries?.[this._backupKey] ?? null]);
        if (!latest || saves(latest.entries) === saves(next)) return;
        const prevKey = `${this._key}${PLAYER_SAVE_LOADFAIL_PREV_SUFFIX}`;
        const bestKey = `${this._key}${PLAYER_SAVE_LOADFAIL_BEST_SUFFIX}`;
        const prev = await this._adapter.get<RawCopy>(prevKey);
        if (prev) {
            const best = await this._adapter.get<RawCopy>(bestKey);
            if (!best || compareProgress(prev, best) > 0) {
                await this._archiveBeforeOverwrite(bestKey, lineageOf(prev));
                await this._adapter.set(bestKey, prev);
            }
        }
        await this._archiveBeforeOverwrite(prevKey, lineageOf(latest));
        await this._adapter.set(prevKey, latest);
    }

    public async clear(): Promise<void> {
        await this._ensureReady();
        let stored: { npcPlayerId?: unknown } | null = null;
        try {
            stored = (await this._adapter.get<{ npcPlayerId?: unknown }>(this._key)) ?? (await this._adapter.get<{ npcPlayerId?: unknown }>(this._backupKey));
        } catch { /* 讀不到就不標，清檔照做 */ }
        // 先進版本戳再刪：就算刪到一半失敗，其他分頁也已經對不上
        await this._bumpRev();
        await this._dropSlots();
        // 先刪備份再刪主檔：主檔不見會讀備份，反過來刪到一半舊備份會復活
        await this._adapter.delete(this._backupKey);
        await this._adapter.delete(this._key);
        // 清掉的這局留下的本機卡標上來源，免得下一局帶走（清完才寫，空間已空出）
        if (stored) await this._claimCards(stored.npcPlayerId);
    }

    private get _retiredKey(): string {
        return `${this._key}${PLAYER_SAVE_RETIRED_SUFFIX}`;
    }

    /**
     * 本機記的「已換掉／還原回來」遊戲編號；重新開始與清檔都不清這一鍵。
     * 目前手機上這一局永遠不列在 retired（要送伺服器的清單也用這裡）。
     */
    public async retiredRecord(): Promise<RetiredRecord> {
        await this._ensureReady();
        const raw = await this._adapter.get<Partial<RetiredRecord>>(this._retiredKey);
        const held = await this._storedGameId();
        const retired = Array.isArray(raw?.retired) ? raw.retired.filter((id) => id !== held) : [];
        return { retired, revived: Array.isArray(raw?.revived) ? raw.revived : [] };
    }

    /** 這個編號的雲端檔是不是已被重新開始換掉（不可拿來蓋手機） */
    public async isRetiredGame(gameId: string): Promise<boolean> {
        return (await this.retiredRecord()).retired.includes(gameId);
    }

    private async _storedGameId(): Promise<unknown> {
        const held = (await this._adapter.get<{ npcPlayerId?: unknown }>(this._key)) ?? (await this._adapter.get<{ npcPlayerId?: unknown }>(this._backupKey));
        return held?.npcPlayerId;
    }

    /**
     * 換掉 gameId 之前先記作廢。記不下回 null；回傳的撤銷函式給後續步驟失敗時用：
     * 手機上仍是這一局才寫回原紀錄，寫回失敗也無妨（目前這局本來就不算作廢）。
     */
    private async _retireBeforeLeaving(gameId: string): Promise<(() => Promise<void>) | null> {
        const before = await this._adapter.get<unknown>(this._retiredKey);
        if (!(await this._noteRetired((record) => noteRestart(record, gameId)))) return null;
        return async () => {
            try {
                if ((await this._storedGameId()) !== gameId) return;
                if (before === null || before === undefined) await this._adapter.delete(this._retiredKey);
                else await this._adapter.set(this._retiredKey, before);
            } catch (error) {
                console.warn('[PlayerSaveService] 作廢紀錄沒撤銷', error);
            }
        };
    }

    /** 寫不進去先讓出雙份槽再試；仍失敗回 false，呼叫端在動任何資料前就要停手 */
    private async _noteRetired(change: (record: RetiredRecord) => RetiredRecord): Promise<boolean> {
        for (;;) {
            try {
                await this._adapter.set(this._retiredKey, change(await this.retiredRecord()));
                return true;
            } catch (error) {
                if (isQuotaError(error) && await this._freeSlots()) continue;
                console.warn('[PlayerSaveService] 換掉的遊戲編號沒記下', error);
                return false;
            }
        }
    }

    private async _claimCards(gameId: unknown): Promise<void> {
        try {
            if (typeof gameId === 'string') await claimCards(this._adapter, gameId);
        } catch (error) {
            console.warn('[PlayerSaveService] 卡片沒標上來源', error);
        }
    }

    /** 版本戳只增不減：清檔前先進一號，其他分頁才不會把舊局寫回去。本分頁原本就落後的不跟進 */
    private async _bumpRev(): Promise<void> {
        for (;;) {
            const rev = revOf(await this._adapter.get<unknown>(this._revKey));
            if (await this._adapter.setIfMatches(this._revKey, (current) => revOf(current) === rev, [[this._revKey, rev + 1]])) {
                if (this._seenRev === rev) this._seenRev = rev + 1;
                this._readRev = null;
                return;
            }
        }
    }

    private get _restartKey(): string {
        return `${this._key}${PLAYER_SAVE_RESTART_SUFFIX}`;
    }

    private get _swapKey(): string {
        return `${this._key}${PLAYER_SAVE_SWAP_SUFFIX}`;
    }

    /** 讀出並驗證一份整局備份；沒有回 null，壞了回 'BAD' */
    private async _readEnvelope(key: string): Promise<RestartEnvelope | null | 'BAD'> {
        const raw = await this._adapter.get<unknown>(key);
        if (raw === null || raw === undefined) return null;
        try {
            const env = raw as Partial<RestartEnvelope>;
            if (env.v !== 1 || typeof env.savedAt !== 'number' || typeof env.companions !== 'object' || env.companions === null) return 'BAD';
            // 驗證會一併把舊版存檔補欄位升到目前格式
            return { v: 1, savedAt: env.savedAt, snapshot: validatePlayerSaveSnapshot(env.snapshot), companions: env.companions as Record<string, unknown>, roster: typeof env.roster === 'string' ? env.roster : null };
        } catch {
            return 'BAD';
        }
    }

    private async _captureEnvelope(snapshot: PlayerSaveSnapshot, now: number, roster: string | null): Promise<RestartEnvelope> {
        const companions: Record<string, unknown> = {};
        for (const key of PLAYER_SAVE_COMPANION_KEYS) companions[key] = (await this._adapter.get<unknown>(key)) ?? null;
        return { v: 1, savedAt: now, snapshot: stripHeirCards(validatePlayerSaveSnapshot(snapshot)), companions, roster };
    }

    /** 寫入後讀回，主快照、每個附屬鍵、名冊快取逐一比對；任何一步失敗都回 false（例如空間不足） */
    private async _writeVerified(key: string, env: RestartEnvelope): Promise<boolean> {
        if (await this._writeAndCheck(key, env)) return true;
        return (await this._freeSlots()) && this._writeAndCheck(key, env);
    }

    private async _writeAndCheck(key: string, env: RestartEnvelope): Promise<boolean> {
        try {
            await this._archiveBeforeOverwrite(key, env.companions);
            await this._adapter.set(key, env);
            const back = await this._readEnvelope(key);
            return back !== null && back !== 'BAD' && back.savedAt === env.savedAt && envelopeDiff(back, env).length === 0;
        } catch {
            return false;
        }
    }

    /** 目前這局的摘要（年季、武將數）；沒有存檔回 null */
    public async describeCurrent(): Promise<SaveBrief | null> {
        try {
            const snap = await this.load();
            return snap ? briefOfSnapshot(snap) : null;
        } catch {
            return null;
        }
    }

    /** 上一局備份的摘要；沒有或壞掉回 null */
    public async describeRestartBackup(): Promise<SaveBrief | null> {
        await this._ensureReady();
        const env = await this._readEnvelope(this._restartKey);
        return env && env !== 'BAD' ? briefOfSnapshot(env.snapshot, env.savedAt) : null;
    }

    /**
     * 重新開始：先把目前這局完整備份（只留最近一份），寫入並讀回驗過才清舊檔。
     * 備份失敗（例如空間不足）就停下，舊檔一個字都不動。只清本遊戲的存檔鍵，音量語言等設定不碰。
     */
    public async restartWithBackup(now: number = Date.now(), roster: string | null = null): Promise<SaveRestartResult> {
        await this._ensureReady();
        let snapshot: PlayerSaveSnapshot | null;
        try {
            snapshot = await this.load();
        } catch {
            return { ok: false, reason: 'BACKUP_FAILED' };
        }
        if (!snapshot) return { ok: false, reason: 'NO_SAVE' };
        // 整局備份可用空間要和沒有卡片副本時一樣
        await this._releaseHeirCopies(false);
        if (await this._holdsOnlyCopy()) return { ok: false, reason: 'BACKUP_FAILED' };
        const retired = snapshot.npcPlayerId;
        const undo = retired ? await this._retireBeforeLeaving(retired) : async () => undefined;
        if (!undo) return { ok: false, reason: 'BACKUP_FAILED' };
        let env: RestartEnvelope;
        try {
            env = await this._captureEnvelope(snapshot, now, roster);
        } catch {
            await undo();
            return { ok: false, reason: 'BACKUP_FAILED' };
        }
        if (!(await this._writeVerified(this._restartKey, env))) {
            await undo();
            return { ok: false, reason: 'BACKUP_FAILED' };
        }
        try {
            await this.clear();
            // 傳承鍵可直接刪：剛剛寫入並讀回驗過的備份裡有同一份
            for (const key of PLAYER_SAVE_COMPANION_KEYS) await this._adapter.delete(key);
            try { await this._dropSwap(); } catch { /* 歸檔寫不進去就留著中繼鍵 */ }
        } catch {
            await undo();
            return { ok: false, reason: 'CLEAR_FAILED' };
        }
        this._replaced = true;
        return { ok: true };
    }

    /** 備份裡的名冊快取（還原時由畫面端寫回 localStorage）；沒有回 null */
    public async restartBackupRoster(): Promise<string | null> {
        await this._ensureReady();
        const env = await this._readEnvelope(this._restartKey);
        return env && env !== 'BAD' ? env.roster ?? null : null;
    }

    /**
     * 還原上一局：目前這局與備份對調，兩份都不會遺失。
     * 順序：目前這局先存到中繼鍵（驗過）→ 主檔與附屬資料換成備份（逐鍵讀回驗過）→ 備份槽換成原本這局 → 刪中繼鍵。
     * 換到一半失敗（含最後寫備份槽）一律換回原本這局並回 RESTORE_FAILED；連換回都失敗時中繼鍵還留著這局的完整資料。
     */
    public async restoreFromRestartBackup(now: number = Date.now(), currentRoster: string | null = null): Promise<SaveRestartResult> {
        await this._ensureReady();
        const backup = await this._readEnvelope(this._restartKey);
        if (backup === null) return { ok: false, reason: 'NO_BACKUP' };
        if (backup === 'BAD') return { ok: false, reason: 'BACKUP_INVALID' };
        await this._releaseHeirCopies(false);
        if (await this._holdsOnlyCopy()) return { ok: false, reason: 'RESTORE_FAILED' };
        const replaced = await this._adapter.get<{ npcPlayerId?: unknown }>(this._key);
        if (replaced) await this._claimCards(replaced.npcPlayerId);
        // 覆蓋前先把現在這份照抄一份；抄不成就不動
        if (!(await this._preserveRaw(PLAYER_SAVE_PRERESTORE_SUFFIX))) return { ok: false, reason: 'RESTORE_FAILED' };
        let current: PlayerSaveSnapshot | null = null;
        try {
            current = await this.load();
        } catch {
            current = null;
        }
        const left = current?.npcPlayerId ?? (typeof replaced?.npcPlayerId === 'string' ? replaced.npcPlayerId : null);
        const undo = left && left !== backup.snapshot.npcPlayerId ? await this._retireBeforeLeaving(left) : async () => undefined;
        if (!undo) return { ok: false, reason: 'RESTORE_FAILED' };
        const failed = async (): Promise<SaveRestartResult> => {
            await undo();
            return { ok: false, reason: 'RESTORE_FAILED' };
        };
        let swapEnv: RestartEnvelope | null = null;
        let before: Map<string, unknown> | null = null;
        if (current) {
            try {
                swapEnv = await this._captureEnvelope(current, now, currentRoster);
            } catch {
                return failed();
            }
            if (!(await this._writeVerified(this._swapKey, swapEnv))) return failed();
        } else {
            try {
                before = await this._captureRaw();
            } catch {
                return failed();
            }
        }
        try {
            await this._applyEnvelope(backup, swapEnv);
        } catch {
            if (before) await this._restoreRaw(before);
            else await this._rollbackRestore(swapEnv, backup);
            return failed();
        }
        if (swapEnv) {
            // 備份槽要換成原本這局才算完成；寫不進去就換回原本這局，不能只把它留在沒人讀的中繼鍵
            if (!(await this._writeVerified(this._restartKey, swapEnv))) {
                await this._rollbackRestore(swapEnv, backup);
                return failed();
            }
            try { await this._dropSwap(); } catch { /* 中繼鍵殘留無害，下次重新開始會清掉 */ }
        }
        // 槽裡還是還原前那局，留著之後可能被誤認成目前進度
        try { await this._dropSlots(); } catch { /* 版本戳已不同，平常不會採用 */ }
        const restored = backup.snapshot.npcPlayerId;
        // 這筆寫不進也無妨：目前手機上這一局永遠不算作廢
        if (restored) await this._noteRetired((record) => noteRestore(record, restored, left));
        this._replaced = true;
        return { ok: true };
    }

    /** 沒有可讀的目前這局時（剛重新開始，或主檔壞掉），記下各鍵原值，還原失敗才能回到按下前的樣子 */
    private async _captureRaw(): Promise<Map<string, unknown>> {
        const raw = new Map<string, unknown>();
        for (const key of [this._key, this._backupKey, ...this._slotKeys, ...PLAYER_SAVE_COMPANION_KEYS]) raw.set(key, (await this._adapter.get<unknown>(key)) ?? null);
        return raw;
    }

    /** 逐鍵寫回原值；一個鍵失敗不影響其他鍵 */
    private async _restoreRaw(raw: ReadonlyMap<string, unknown>): Promise<void> {
        for (const [key, value] of Array.from(raw.entries())) {
            try {
                if (value === null) await this._adapter.delete(key);
                else await this._adapter.set(key, value);
            } catch { /* 上一局的備份沒動過，仍可再還原一次 */ }
        }
    }

    /** 把一份整局資料寫成目前這局（主檔＋附屬資料），再把主快照與每個附屬鍵讀回逐一比對，對不上就丟錯 */
    private async _applyEnvelope(env: RestartEnvelope, held: RestartEnvelope | null = null): Promise<void> {
        // 現行傳承資料會被蓋掉或刪掉；別處沒有的先歸檔，寫不進去就丟錯、什麼都不動
        const live = await this._liveLineage();
        for (const key of Object.keys(live)) if (!holdsCompanion(env, key)) delete live[key];
        await this._archiveLineage(live, [env.companions, held?.companions ?? {}]);
        // 換局是玩家指定的覆寫，不比對；版本戳跟主檔同一個交易進一號。本分頁原本就落後的不跟進
        const rev = revOf(await this._adapter.get<unknown>(this._revKey));
        const seen = this._seenRev;
        await this._writeMain(env.snapshot, rev + 1, null);
        this._seenRev = seen === rev ? rev + 1 : seen;
        this._readRev = null;
        for (const key of PLAYER_SAVE_COMPANION_KEYS) {
            if (!holdsCompanion(env, key)) continue;
            const value = env.companions[key];
            if (value === null || value === undefined) await this._adapter.delete(key);
            else await this._adapter.set(key, value);
        }
        const check = await this._readMain();
        if (this._lastLoadRecoveredFromBackup || !check) throw new Error('verify');
        const applied = await this._captureEnvelope(check, env.savedAt, env.roster ?? null);
        const diff = envelopeDiff(applied, env);
        if (diff.length > 0) throw new Error(`verify: ${diff.join(',')}`);
    }

    /**
     * 還原失敗時換回原本這局，上一局的備份也要還在。兩者都確認後才刪中繼鍵；
     * 任何一步失敗就留著中繼鍵（這局的完整資料），呼叫端照樣回報失敗。
     */
    private async _rollbackRestore(current: RestartEnvelope | null, backup: RestartEnvelope): Promise<void> {
        if (!current) return;
        try {
            await this._applyEnvelope(current, backup);
            const kept = await this._readEnvelope(this._restartKey);
            const intact = kept !== null && kept !== 'BAD' && kept.savedAt === backup.savedAt && envelopeDiff(kept, backup).length === 0;
            if (!intact && !(await this._writeVerified(this._restartKey, backup))) return;
            await this._dropSwap();
        } catch {
            /* 換回失敗：中繼鍵留著，不可刪 */
        }
    }

    /**
     * 開機第一次用存檔前：中繼鍵還在，代表上次還原沒有做完（PROG-2-12456）。
     * 主檔壞掉或新舊混在一起才用中繼鍵接回；主檔完好就不動，只清掉中繼鍵。
     * 中繼鍵是唯一一份那局資料時，先補進備份槽再清，不會弄丟。任何一步出錯都留著中繼鍵，照常開機。
     */
    private async _recoverFromSwap(): Promise<void> {
        const swap = await this._readEnvelope(this._swapKey);
        if (swap === null) return;
        const rawMain = await this._adapter.get<unknown>(this._key);
        const main = rawMain !== null && this._isValid(rawMain) ? validatePlayerSaveSnapshot(rawMain) : null;
        if (swap === 'BAD') {
            if (main) await this._dropSwap();
            return;
        }
        const slot = await this._readEnvelope(this._restartKey);
        const backup = slot === 'BAD' ? null : slot;
        if (main) {
            if (await this._isHalfSwapped(main, swap, backup)) {
                await this._reattach(swap);
                return;
            }
            const holdsSwap = comparable(stripHeirCards(main)) === comparable(swap.snapshot);
            // 主檔已完整換成上一局、只差備份槽沒換：把原本那局補進備份槽，否則清掉中繼鍵就沒了
            const slotPending = backup === null || (backup.savedAt < swap.savedAt && comparable(stripHeirCards(main)) === comparable(backup.snapshot));
            if (!holdsSwap && slotPending && !(await this._writeVerified(this._restartKey, swap))) return;
            await this._dropSwap();
            return;
        }
        if (backup && backup.savedAt > swap.savedAt) {
            // 中繼鍵之後玩家又按過「重新開始」：沒有主檔是正常的，中繼鍵已過期
            if (rawMain === null) await this._dropSwap();
            return;
        }
        const previous = await this._adapter.get<unknown>(this._backupKey);
        if (rawMain !== null && previous !== null && this._isValid(previous)
            && Date.parse(validatePlayerSaveSnapshot(previous).savedAt) > swap.savedAt) return; // 備份檔比中繼鍵新，交給 load() 讀備份
        await this._reattach(swap);
    }

    /** 主檔停在還原的其中一邊，卻有附屬資料還是另一邊的；兩邊都不像的是之後玩出來的新資料，不算 */
    private async _isHalfSwapped(main: PlayerSaveSnapshot, swap: RestartEnvelope, backup: RestartEnvelope | null): Promise<boolean> {
        if (!backup) return false;
        const text = comparable(stripHeirCards(main));
        const pair = text === comparable(swap.snapshot) ? [swap, backup] : text === comparable(backup.snapshot) ? [backup, swap] : null;
        if (!pair) return false;
        const [own, other] = pair;
        for (const key of PLAYER_SAVE_COMPANION_KEYS) {
            if (!holdsCompanion(own, key) || !holdsCompanion(other, key)) continue;
            const live = comparable(await this._adapter.get<unknown>(key));
            if (live !== comparable(own.companions[key]) && live === comparable(other.companions[key])) return true;
        }
        return false;
    }

    private async _reattach(swap: RestartEnvelope): Promise<void> {
        const slot = await this._readEnvelope(this._restartKey);
        await this._applyEnvelope(swap, slot === 'BAD' ? null : slot);
        this._reattached = true;
        await this._dropSwap();
    }

    private get _revKey(): string {
        return `${this._key}.rev`;
    }

    private get _backupKey(): string {
        return `${this._key}${PLAYER_SAVE_BACKUP_SUFFIX}`;
    }

    private _isValid(raw: unknown): boolean {
        try {
            validatePlayerSaveSnapshot(raw);
            return true;
        } catch {
            return false;
        }
    }

    /** 第一次存取時才初始化後端（例如開啟 IndexedDB）並處理上次沒換完的還原，之後重用同一個 Promise */
    private _ensureReady(): Promise<void> {
        if (!this._ready) {
            this._ready = this._adapter.init().then(() => this._recoverFromSwap().catch(() => { /* 接不回就留著中繼鍵，不擋開機 */ })).catch((error) => {
                this._ready = null;
                throw error;
            });
        }
        return this._ready;
    }
}

/** 灌注帳本讀檔正規化：不是陣列視為空，丟掉欄位不合法的條目 */
export function normalizeInfusionRecords(value: unknown): InfusionRecord[] {
    if (!Array.isArray(value)) return [];
    return value.filter((entry: Partial<InfusionRecord> | null): entry is InfusionRecord => !!entry
        && entry.kind === 'INFUSION_RECORD'
        && typeof entry.templateId === 'string'
        && typeof entry.cardHash === 'string'
        && typeof entry.timestamp === 'number')
        .map((entry) => ({ ...entry }));
}

/** 祠堂聲望讀檔正規化：非數字或負數視為 0、取整數 */
export function normalizeClanPrestige(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** 祠堂供奉日讀檔正規化：只接受 YYYY-MM-DD，其餘視為未領 */
export function normalizeShrineOfferingDay(value: unknown): string | null {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
