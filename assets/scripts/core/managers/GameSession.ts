// @spec-source → 遊戲時間系統.md (doc_spec_0034)、武將壽命系統.md (doc_spec_0018)、MVP遊戲驗證規格書.md (doc_spec_0045) §E #13 #14
/**
 * GameSession — 長局主迴圈（季度推進 + 增齡 + 存檔），純邏輯，不依賴 cc
 *
 * 一次 advanceSeason() 依序做：
 *   1. GameClock 推進 1 季（含模式輪轉、跨年判斷）
 *   2. 名冊中所有存活武將增齡、判定退役候選與死亡
 *   3. 年滿 5 歲的子嗣自動開獎（揭曉五維與初始因子，產生宿命建議）
 *   3.5 武將精力回補（出征 +25%、待命 +50%）
 *   3.6 母方待產倒數 −1；待產中的母方精力不回補（Pregnancy_Lock）
   4. 透過注入的名冊來源寫回名冊
 *   5. 若有掛 SeasonLifecycle（LegacyService）：死亡武將歸檔成英靈卡並移出名冊，
 *      再跑季結 / 年底資料壓縮與清掃
 *   6. 若有掛存檔服務，自動存檔（含進行中的培育會話）
 *   7. 廣播事件給 UI / 其他系統
 *
 * 退役是玩家的決定，不會自動發生：UI 收到 GeneralReachedRetirementAge 後讓玩家選，
 * 再呼叫 retireGeneral()。
 *
 * 名冊來源與事件匯流排都用介面注入，因此可以在 headless 測試直接跑完整迴圈。
 *
 * Unity 對照：像一個 DontDestroyOnLoad 的 GameManager 持有 TimeManager 與 SaveSystem，
 * 每季呼叫一次 AdvanceSeason()，再用 C# event 通知 UI 更新「第 N 年 M 季」。
 */
import { canBecomeLiveTutor, type LiveTutorSubject, LIVE_TUTOR_OFFICE_ID } from '../systems/LiveTutor';
import { cityCanFall, citiesLostInSave, lostCitiesTo, type SavedCityLoss, seasonsUntilFall, siegeCityFallOn, siegeLossRule } from '../systems/PlayerSiegeLoss';
import type { CityLost, PlayerSiege } from '../systems/SiegeText';
import { hegemonNews, NO_HEGEMON_NEWS, type HegemonNewsData } from '../systems/HegemonNews';
import { clearSiegeLostSeen, siegeLostSeenStore } from '../world/WarShowSeen';
import geo from '../../../resources/data/world-geo.v1.json';
import lordBrainRules from '../../../resources/data/lord-brain.v1.json';
import { applyEraShiftByCities, eraChaosOn, type EraShiftResult } from '../systems/EraShiftByCities';
import { v66On } from '../systems/V66Switches';
import { RIVAL_GROWTH_TUNING, applyRivalSurge, rivalGrowthFlagged, type RivalSurge } from '../systems/RivalGrowth';
import { isUnified, unificationSummary, type UnificationSummary } from '../systems/Unification';
import type { WorldState } from '../../shared/lords/WorldState';
import { applyCityUpgrade as applyCityDevUpgrade, buildCityExpView, checkCityUpgrade, cityDevEntryOf, cityItemsOf, cityUpgradeCodeOf, cityUpgradeConditionsOf, nextScaleOf, postCountOfScale, scaleNameOf, stepOf, decodeCityDevFull, defaultCityDevEntry, encodeCityDevFull, emptyCityDevCounters, enemyAutoUpgrade, type CityUpgradePrompt, grantPlayerSeasonExp, legacyCityDevEntry, lifeCityActivityOf, localsSeasonGrowth, npcLocalsMultiplierOf, recordActivity, type CityDevCounters, type CityDevEntry, type CityDevState, CITY_SCOUT_TUNING, CITY_DEV_TUNING } from '../systems/CityDevelopment';
import { appointmentsOfCityExtra, cityExtraForSave, clearLostCityAppointments, clearScouts, countScout, grownCity, isScouted, lastSeasonFromStock, putSeasonStock, settleCityGrowthSeason } from '../systems/CityExtraSave';
import { normalizeFameClaimed, resetSaveExtraForNewWorld, saveExtraFieldsOf, saveExtraWriteFields, type SaveExtraFields, SAVE_EXTRA_LIMITS, type MountRecord } from '../storage/SaveExtraFields';
import { mountDefOf, mountOn, mountPersonId, MOUNT_RULES, type MountSource } from '../systems/mount/MountData';
import { acceptMount, assignMount, currentMountState, mountRecordsOf, mountStateOfRecords, rollMountOffer, setMountState, stableMountsOf, STABLE_HOLDER, unassignMount, type MountAssignResult, type MountOffer, type MountState } from '../systems/mount/MountStable';
import type { CityActorKind, CityExpView, CityItemId, CityLargeType, CityScoutPriceResult, CityScoutResult, CityScoutText, CityScreenApi, CityStatusView, CityUpgradeAdded, CityUpgradeCheckCode, CityUpgradeCheckView, CityUpgradeResult, CityUpgradeSnapshot, OfficerCandidateView, OfficerPostsView, CityScale } from '../systems/CityContract';
import { cityZhFallback } from '../world/CityZhNames';
import { buildCityStatusView, buildOfficerPostsView, officerCandidateViews } from '../systems/CityScreenViews';
import { CITY_TRIBUTE_TUNING, cityTributeCatalog, cityTributeCityOf, cityTributeFlagged, cityTributeRowOf, cityTributeLineOf, cityTributeOutlookOf, preemptedLords, type CityTributeLine, type CityTributeSnapshot, type CityTributeHome, type CityTributeCity } from '../systems/CityTribute';
import { appointOfficer, appointmentOfGeneral, applyOfficerMulToCities, fillEmptyOfficerPosts, liveAppointments, officerCityIncomeOf, officerPickerRows, officerPostGeneralOf, OFFICER_CLOSED_REASON, removeOfficer, officerChangeCheck, appointmentChanges, type OfficerChangeResult, type OfficerBusyResult, type OfficerCityIncome, type OfficerRosterInput } from '../systems/OfficerAppointModel';
import { OFFICIAL_NUMBERS, officialFitOf, officialPostsOfCity, type OfficerAppointments, type OfficerPostCity, type OfficerPostGeneral } from '../systems/OfficerPostSuggest';
import { intelFollowup, rumorOutcomeLine, type RumorOutcome } from '../systems/RumorOutcome';
import { buyIntel, intelText, listIntelTiers, rumorEnemyFactorOf } from '../systems/IntelService';
import type { IntelMemo } from '../systems/IntelService';
import {
    SEASON_CAP_EXEMPT_REASONS, allowedSeasonDelta, emptySeasonFriendshipNet, isEmptySeasonFriendshipNet, normalizeSeasonFriendshipNet,
    recordSeasonDelta, seasonGainRoom, seasonNetOf, type SeasonFriendshipLedger, type SeasonFriendshipNet,
} from '../systems/SeasonFriendshipCap';
import { emptyLifeStreetDay, isEmptyLifeStreetDay, lifeStreetDayOf, normalizeLifeStreetDay, withStreetVisit, type LifeStreetDaySave } from '../life/LifeStreetDay';
import { withSavesHeld } from '../systems/SavesHeld';
import { coalesceSave } from '../systems/CoalesceSave';
import { battleResumeEnabled } from '../config/BattleResumeSwitch';
import { resumeBackgroundSave } from '../services/SaveGuard';
import { settlePendingSupportExchange } from '../gacha/SupportExchange';
import { InFlightLock } from '../systems/InFlightLock';
import { isAtLeast } from '../../shared/rules/AgeGate';
import { HOUSEHOLD_MINOR_KEY, HOUSEHOLD_MINOR_TEXT, HOUSEHOLD_UNSET_KEY, HOUSEHOLD_UNSET_TEXT, isAdultAge, setActualAgeSource, setHouseholdAdultSource, WINE_GIFT_TAG } from '../systems/AdultGate';
import { setFirstYearLineSkipSource } from '../systems/FirstYearLineSkip';
import { setFirstYearSaveSource } from '../systems/FirstYearText';
import { normalizeLordDeedState, resolveLordBondId, record as lordBondRecordFn, recent as lordBondRecentFn, summary as lordBondSummaryFn, exportText as lordBondExportFn, type LordDeedInput, type LordDeedRecordResult, type LordDeedState, type LordDeedSummary } from '../../shared/LordDeedsStore';
import type { LordDeedRecord } from '../../shared/LordDeedsCodec';
import { addLifeEvent, applyLifeDeaths, inheritGrudges, lifeTierFor, normalizeLifeProfileSave, putNewbornSnapshot, putRelation, readLifeEncounters, readNewbornSnapshot, readLifeProfile, effectiveStrength, kinKindOf, recordLifeEncounters, lifeEventsOfHappening, isFirstBigWinDue, topInteractionIds, updateLifeProfile, theaterBondOf, theaterKillKin, type KinContext, type LifeProfileState, type TheaterBondSource } from '../../shared/LifeProfileStore';
import type { EncounterRecord } from '../../shared/LifeSchedule';
import { bioUnlockNeed, type BioSection, type UnlockNeed } from '../../shared/LifeBiographyView';
import { encodeNewbornSnapshot, formulaNewbornSource, restoreNewborn, type NewbornBio, type NewbornParent } from '../../shared/LifeNewborn';
import { emptyLifeProfile, type LifeCause, type LifeEventType, type LifeProfile, type LifeTier } from '../../shared/LifeProfileCodec';
import { adaptRelationSeeds, type RelationSeedTable } from '../../shared/HeroRelationSeeds';
import { lifeEnemyDeathsOfBattle, lifeKillersOfBattle } from '../systems/LifeProfileBattle';
import { addTemplateCard, templateCardStarUpProgress } from '../systems/BloodlineFeatStages';
import { autoDuplicateRoutes } from '../systems/FirstYearDuplicateRoutes';
import { OPENING_STORY_STAGE_ID, nextOpeningEvent, openingActivitiesOf, openingHeroineOf, openingSeenId, openingStoryFlagged, setAbductedSource, openingFillsTownExp, openingLineVars, openingLineZh, type OpeningEvent } from '../systems/OpeningStory';
import type { NurtureRiteResult } from '../systems/EnrollmentRites';
import { resolveRivalPlayerEvents } from '../systems/RivalPlayerEvents';
import { formatNationFallen } from '../systems/RivalRulerLines';
import { archiveYearEndHonorRecord, migrateHonorWallSaveSlice, type HonorWallSaveSlice, type HonorWallYearRecord } from '../systems/HonorWallModel';
import { respondToRivalProposal, type ProposalResponse, diploLetterEnabled, DIPLO_LETTER_BUNDLE_ID, envoyBringsLetter, envoyLetterKey, envoyLetterSeason, hasNewEnvoy, yearEndLetterKey } from '../systems/RivalProposals';
import { resolveTallyName, troopNameOf } from '../systems/TallySlotView';
import { tallyProducedSpec, tallyStarUpSpec } from '../systems/TallyScripts';
import { TALLY_RETIRE_RECLAIM_KEY, formatTallyLine, type TallyLine, type TallyTranslate } from '../systems/TallyLineSpec';
import { UCUFLogger, LogCategory } from '../utils/UCUFLogger';
import { normalizeOfficerSnapshot, officerUnlocksOf, type OfficerUnlocks } from '../systems/OfficerSnapshot';
import { addOfficerExp, BATTLE_MERIT_OFFICER_TASK, OFFICER_TIER_EXP_THRESHOLDS, OFFICER_TIER_MAX, OFFICER_TIER_MIN, applyEraShiftToOfficerState, calcOfficerExpGain, initialOfficerState, normalizeOfficerState, toOfficerSnapshot, type OfficerState, type OfficerTaskResult } from '../systems/OfficerState';
import { officerPermissionsOf, type OfficerPermissions } from '../systems/OfficerPermissions';
import { FRESH_OPENING_OFFER_STATE, nextOpeningOffer, normalizeOpeningOfferState, resolveOpeningOffer, type OpeningOffer, type OpeningOfferOutcome, type OpeningOfferState, type OpeningOfferTable } from '../systems/OpeningOffer';
import { activeOfficerTrial, boostedOfficerExp, effectiveOfficerState, grantOfficerTrial, normalizeOfficerTrial, type OfficerTrial, type OfficerTrialGrant } from '../systems/OfficerCommerce';
import { canPlaceSandtableMarker, remainingSandtableMarkers } from '../systems/SandtableMarkers';
import { buildStartingSpiritTalisman, normalizeStartingTalisman, type StartingSpiritTalisman, type TeachingSpiritInput } from '../systems/TeachingSpiritTalisman';
import { normalizeOpeningPhaseId } from '../systems/OpeningProgress';
import { isNewEnrollGrantDay, normalizeEnrollGrantDay } from '../systems/DailyFreeEnroll';
import { appendAcquisitions, diffAcquisitions, normalizeAcquisitionLog, queryAcquisitions, type ItemAcquisitionQuery, type ItemAcquisitionRecord, type ItemSource } from '../systems/ItemAcquisitionLog';
import { EMPTY_AI_ADAPTIVE_STREAK, nextAiAdaptiveStreak, normalizeAiAdaptiveStreak, type AiAdaptiveStreak } from '../systems/AiAdaptiveDifficulty';
import { effectiveSandtableStage, normalizeUnlockHistory, recordSandtableUnlock, sandtableShortCodeOf, sandtableStageIdOf, type SandtableStageId } from '../systems/SandtableProgress';
import { isSandtableTerritory } from '../systems/SandtableTerritories';
import { sandtableBonus, sandtableEffectTable } from '../systems/SandtableEffects';
import { hallMissionToOfficerTask, type HallMissionOutcome } from '../systems/HallMissionSettlement';
import { battleFameGain, gainGeneralFame, hallMissionFameGain, loseGeneralFame, nextGeneralRankFame } from '../systems/GeneralRankProgress';
import { resolveHallDispatch, type HallDispatchResult } from '../systems/HallMissionDispatch';
import type { HallBoardKey, HallGateTask, HallPlayerState } from '../systems/HallMissionBoard';
import { battleIntelligenceOf, isUnderOfficeAge, outcomeOf, settleAcademyVitals } from '../systems/BattleRoster';
import { buildGeneratedSpouse } from '../systems/GeneratedSpouse';
import { pvpSeasonIdOf } from '../systems/BattleSeasonStats';
import { hasMatchingGreenFactor, learnTacticInto, type TacticLearnCheck } from '../systems/TacticLearning';
import { canStartAutoNurture, consumeAutoNurtureTicket, isAutoNurtureUnlocked, resolveAutoSchedule, runAutoNurtureSeason, type AutoNurtureBlockReason } from '../systems/AutoNurture';
import { inspiredTacticIds, type NurtureAction, type NurtureRoundLog } from '../systems/NurtureSystem';
import { applyCareerMarkTpDiscountToCost } from '../systems/nurture/AcademyInheritAndMarks';
import { computeDiscountedTpCost, tacticTagsOf } from '../systems/WhiteFactorTraits';
import { applyPassiveSave, totalTacticTpDiscount } from '../systems/MentorPassiveSavings';
import type { GeneralConfig, GeneralTacticSlotConfig } from '../models/GeneralUnit';
import { advanceDaughtersOneYear, assignDaughterRoute, daughtersAwaitingRoute, type AssignDaughterResult, type DaughterRecord, type DaughterRoute } from '../systems/DaughterComingOfAge';
import { stampSnapshot } from '../services/SnapshotOrder';
import { isAcademyRecordActive, normalizeAcademyRecord, type AcademyRecordPort, type PersistedAcademyRecord } from '../services/GameAcademySaveStore';
import { formatSeasonLabel, GameClock, GameTimeState, SeasonAdvanceResult, SEASONS_PER_YEAR } from '../systems/GameClock';
import { academyScoreOfGrades, type YearEndScoreInput } from '../systems/YearEndRankingService';
import { normalizeLastCeremonyScore, normalizeYearSilverIncome, type CeremonyContext, type LastCeremonyScore } from '../systems/YearEndCeremonyRuntime';
import { buildYearReport, yearHighlights, normalizeYearAgingEvents, normalizeYearEndDefenseResult, YearReport, type YearEndDefenseResult } from '../systems/YearReport';
import { backfillTallyTroopTypes, mainTroopTypeOf } from '../systems/TigerTally';
import { normalizeCountdownState, createCountdown, OPENING_TRAVEL_DURATION_MS, OPENING_TRAVEL_TARGET_ID, type CountdownState } from '../systems/CountdownManager';
import { createTravelCountdown, normalizeTravelCountdown, tickTravelCountdown, type TravelCountdown } from '../systems/TravelCountdown';
import { AGE_PER_SEASON, ageGeneralsOneSeason, AgingEvent, GENERAL_STATUS_DEAD, isGeneralDead, RandomSource, RETIREMENT_AGE } from '../systems/GeneralAging';
import { isYuedanCandidate } from '../systems/YuedanReview';
import { applyWarInjury, isSevereWarInjury } from '../systems/WarInjury';
import { settleStageSalvage } from '../systems/StageSalvageSettlement';
import type { SalvageTotals } from '../systems/StrategistHud';
import { applyActiveLifespanToRoster, ActiveLifespanResult, preLifespanBaseline } from '../systems/LifespanWiring';
import { applyJobChangeToRoster, JobWiringGeneral } from '../systems/JobChangeWiring';
import type { JobChangeResult, JobClass } from '../systems/JobChange';
import type { LifespanCommand } from '../systems/LifespanCost';
import type { LifecycleSettlement, SeasonLifecycle } from '../services/LegacyService';
import type { SpiritCard } from '../models/SpiritCard';
import type { MentorCard } from '../models/MentorCard';
import { FriendshipService } from '../services/FriendshipService';
import { DEFAULT_IDLE_PROPOSALS, normalizeIdleProposalSave, type IdleProposalSave, type IdleSettleResult } from '../life/IdleProposals';
import { InteractionQuota } from '../life/InteractionQuota';
import { IdleProposalHost, type IdleAnswerResult, type IdleProposalView } from '../life/IdleProposalHost';
import { LifeEncounterModel, type EncounterOutcome } from '../../shared/life/LifeEncounterModel';
import { emptyPracticeJoinState, isEmptyPracticeJoinState, normalizePracticeJoinState, type LifePracticeJoinState } from '../life/LifeStreetPractice';
import { createStreetEncounterState, isEmptyStreetEncounterState, normalizeStreetEncounterState, type StreetEncounterState } from '../life/StreetEncounterRoller';
import { LIFE_ENCOUNTER_DATA, isEmptyEncounterState, lifeMarketSeedOf, normalizeEncounterState, settleEncounterOutcome, type EncounterSettleResult, type EncounterSilverPort } from '../life/LifeEncounterSettlement';
import { FriendshipActionEngine, normalizeFriendshipActionTable, type FriendshipActionAppliedPayload, type FriendshipActionTable } from '../systems/FriendshipActionEngine';
import { normalizeDeck, toggleDeckCard, DeckToggleOutcome } from '../services/PlayerDeckRules';
import { SeededRandom, LEGACY_RANDOM_SEED } from '../systems/SeededRandom';
import { applyAcademyGraduation } from '../systems/nurture/AcademyGraduation';
import { settleAcademyGraduation } from '../systems/nurture/AcademyGraduationSettle';
import { readLastGraduate, type AcademyLastGraduate } from '../systems/nurture/AcademyCohortCarryover';
import type { AcademyKnowledgeLedger } from '../systems/nurture/AcademyKnowledgeLedger';
import { type AcademyGraduationWireResult } from '../systems/nurture/AcademyGraduationWire';
import { academyGraduationWireResultOf, academyLastGraduateOf, prepareAcademyGraduation, stampAcademyGraduate } from '../systems/nurture/AcademyGraduationRule';
import { recordNewbornFamilyArts } from '../systems/LineageBirthArtWiring';
import { heirArtsEnabled } from '../config/HeirArtsSwitch';
import { academyHeirArts, withFamilyArt } from '../systems/HeirArts';
import type { AcademyStateSnapshot } from '../systems/nurture/AcademyTypes';
import { calculatePrestigeGain, clanPrestigeTierOf } from '../systems/GenerationalLegacy';
import { clanPrestigeBenefitOf } from '../systems/MvpLoopController';
import { ITEM_QUICK_RESOLVE_WRIT, ITEM_VITALITY_PILL } from '../systems/ItemDef';
import { createEmptyMercenaryBundle, normalizeMercenaryBundle, serializeMercenaryBundle, type MercenarySaveBundle } from '../systems/MercenarySaveModel';
import { clampBondPoints } from '../systems/MercenaryOath';
import { bondMercenaryToRoster, rarityOfTemplate, statsOfTemplate, type RosterBondResult } from '../systems/MercenaryRoster';
import { BOND_POINT_COST } from '../systems/MercenaryBondPermanent';
import { DEFAULT_OATH_CONFIG, normalizeOathConfig, type OathConfig } from '../systems/OathConfig';
import { holdBanquet, planBondPayment, type BanquetResult, type BondPayPlan } from '../systems/WineBanquet';
import {
    swornBrothersOf,
    nemesesOf,
    cloneSwornState, emptySwornState, formPact, isEmptySwornState, normalizeSwornState, severTies,
    type FormPactResult, type SeverResult, type SwornState,
} from '../systems/SwornPact';
import { partingGiftClaim, type PartingGiftClaim } from '../systems/MercenaryParting';
import { useTrialTicket, type TrialTicketRejectReason, type TrialTicketResult } from '../systems/MercenaryTrialTicket';
import { createUpkeepState } from '../systems/MercenaryUpkeep';
import { advanceTrialDay } from '../systems/MercenaryTrialDay';
import { reachedTrialDayThree, reachedTrustStage } from '../systems/MercenaryScripts';
import { recordTrialBattle } from '../systems/MercenaryBattleRecord';
import { settleTrialRollover, type DepartureEvent } from '../systems/MercenaryDeparture';
import { appendSeasonDigest, markSeasonDigestRead, normalizeSeasonDigest, type SeasonDigestNote } from '../systems/SeasonDigest';
import { appendFarewellLetter, createEpitaphLetter, createFarewellLetter, FarewellLetter, farewellJournalEntry, markFarewellLetterRead } from '../systems/FarewellLetterInbox';
import { epitaphTextOf } from '../systems/ChildUnveiling';
import { CAPTIVITY_SEASONS, canRansomCaptive, captiveFreedSpec, captureNoticeSpec, isCaptivityServed, isCaptive, normalizeRosterCaptivity, planGeneralCaptures, takeTalliesWithDefector, type CaptureOutcome, type GeneralCaptureRecord } from '../systems/GeneralCaptivity';
import { EMPTY_LOGIN_STREAK, LoginStreakState, loginDayOf, recordLogin } from '../systems/LoginStreak';
import { dailySubsidyOf, type SubsidyResourceKey } from '../systems/DailySubsidy';
import { emptyStreetEventState, normalizeStreetEventState, type StreetEventState } from '../../ui/life/LifeStreetEventModel';
import { activateMonthlyCard, claimMonthlyCardDaily, isMonthlyCardExpiring, monthlyCardDaysLeft, monthlyCardVitalityMultiplier, normalizeMonthlyCard, type MonthlyCardState } from '../systems/MonthlyCard';
import {
    appendPlayerLog, EMPTY_DAILY_NEWS, markDailyNewsRead, normalizeDailyNewsState, normalizePlayerLogs, refreshDailyNews, revengeRecoverAmount,
    type DailyNewsState, type PlayerLogEntry, type PlayerLogType,
} from '../systems/DailyNewsEngine';
import { shouldTriggerOfflineInteraction } from '../systems/OfflineInteractionTrigger';
import {
    applySpeedCards, claimReadyWishes, createWishPoolState, normalizeWishPoolState, speedCardsNeeded, startWish,
    type ActiveWish, type WishPoolState, type WishStartReason,
} from '../systems/WishPool';
import {
    normalizeOfflineInteractionLog, offlineInteractionCandidates, offlineInteractionTags, pickOfflineInteraction,
    type OfflineInteractionCandidate,
} from '../systems/OfflineInteractionEvents';
import { buildJournalEvent, type JournalEventKind, type JournalEventSubject } from '../systems/JournalEvents';
import { journalReactionLine } from '../systems/JournalReaction';
import {
    EMPTY_MORNING_REPORT, copyMorningReport, markJournalHubSeen, markMorningReportRead, morningReportLines, normalizeMorningReportState, pendingMorningJournalCount, refreshMorningReport,
    unreadMorningReportCount, type MorningReportState,
} from '../systems/MorningReport';
import {
    DISPATCH_JOURNAL_PRIORITY, dispatchRewardAmount, EMPTY_DISPATCH_STATE, normalizeDispatchState, settleDueDispatches, startDispatch,
    type CompletedDispatchJob, type DispatchJobDef, type DispatchStartReason, type DispatchStartResult, type DispatchState,
} from '../systems/DispatchJobs';
import {
    DISPATCH_COMPLETE_KEY, dispatchCompleteArgs, dispatchCompleteLine, getDispatchScore, type DispatchGeneral, type DispatchStatKey,
} from '../systems/DispatchQuality';
import {
    appendOfflineBattleSnapshot, nextOfflineBattleSnapshotId, normalizeOfflineBattleSnapshots, offlineRaidJournal, CAMPAIGN_BATTLE_JOURNAL, type OfflineBattleInput, type OfflineBattleJournal, type OfflineBattleSnapshot,
} from '../systems/OfflineBattleSnapshot';
import {
    claimTournamentRewards, createTournamentState, normalizeTournamentState, pendingTournamentRewards, playTournamentSeries, registerTournamentTeam, tournamentVenueOf,
    rolloverTournament, tournamentStatus, type TournamentEntrant, type TournamentSeasonReward, type TournamentEntryReason, type TournamentRegisterReason, type TournamentSeasonHistory, type TournamentSeriesResult,
    type TournamentState, type TournamentStatus,
} from '../systems/TournamentLocal';
import { playMonthlyScenario, type MonthlyScenarioHistoryEntry, type MonthlyScenarioPlayResult } from '../systems/MonthlyScenarioCup';
import { DISPATCH_JOB_CATALOG, dispatchBoardRows, dispatchGainText, findDispatchJob, type DispatchCatalogRow, type DispatchPreview } from '../systems/DispatchCatalog';
import { registerBloodlineNames } from '../utils/PlayerFacingText';
import seasonStoryData from '../../../resources/data/season-story-events.json';
import childAuditStoryData from '../../../resources/data/child-audit-story.json';
import childLookStoryData from '../../../resources/data/child-look-story.json';
import { pickChildLookStory, type ChildLookStoryTable } from '../systems/ChildLookStory';
import { pickSeasonStoryEvents, seasonStoryId, type SeasonStoryCard, type SeasonStoryFriend, type SeasonStoryTable } from '../systems/SeasonStoryEvents';
import { pickChildAuditStory, type ChildAuditStoryTable } from '../systems/ChildAuditStory';
import { buildMercenaryPoolRows, filterPoolGeneralIds, type MercenaryPoolRow } from '../systems/MercenaryPoolPresenter';
import { fallenOfficerOrigins } from '../systems/FallenOfficerMarket';
import { acknowledgeOnboardingSegment, completeSortieHint, FRESH_ONBOARDING, normalizeOnboardingState, OnboardingResult, OnboardingState } from '../systems/OnboardingTutorial';
import { applyTodayThreeEvent, copyTodayThreeState, createEmptyTodayThreeState, normalizeTodayThreeState, type TodayThreeEvent, type TodayThreeState } from '../systems/TodayThreeTasks';
import { applyYear1GoalEvent, type Year1GoalTable, copyYear1GoalsState, createEmptyYear1GoalsState, getYear1GoalTable, markYear1GoalClaimed, normalizeYear1GoalsState, type Year1GoalDef, type Year1GoalEvent, type Year1GoalsState } from '../systems/Year1Goals';
import { FIRST_YEAR_FRIEND_VALUE, FIRST_YEAR_RAID_STAGE_ID, FIRST_YEAR_STORY_STAGE_ID, firstYearGoalTable } from '../systems/FirstYearGoals';
import { guildErrandDone } from '../life/work/GuildErrand';
import { carryOpeningLetterOnNewGame, FRESH_OPENING_LETTER, markOpeningLetterSeen, normalizeOpeningLetterState, OpeningLetterState } from '../systems/OpeningLetter';
import { remarkRandomOf } from '../systems/SageRemarks';
import { OfflineGeneralMindService } from '../mind/OfflineGeneralMindService';
import { listUnwedEligible, processUnwedMarriageReminders, recordBondFormedMindEvents, recordMarriageRejectedMindEvent } from '../mind/MindMarriage';
import type { IGeneralMindService } from '../mind/IGeneralMindService';
import { isEmptyGeneralMind } from '../mind/MindSave';
import { intelLevelOfPercent, type MindContext, type MindValence, type MindLine, type MindOpinion, type MindOutcome, type MindRequest, type MindResolveResult, type MindTaskProfile } from '../mind/MindTypes';
import { personalityTypeOf } from '../mind/MindRules';
import { citeOf } from '../mind/MindLineTemplates';
import { FOOD_LOW_LINE } from '../systems/ResourceCap';
import { ITEM_DISPLAY_NAMES } from '../systems/PlayerInventory';
import { prisonTreasureLine } from '../systems/PrisonerOfWar';
import { governanceBoostMultiplier, normalizeGovernanceBoosts, planGovernanceBoost, type ActiveGovernanceBoost, type GovernanceBoostRejectReason } from '../systems/GovernanceEfficiencyItem';
import { applyEncounterToRoster, SEASON_CHRONICLE_CFG, archiveSeasonChronicle, chronicleShouldOpen, cityEncounterDef, cityEncounterNeedsLead, cityEncounterShortfall, copySeasonChronicle, EMPTY_SEASON_CHRONICLE, normalizeChronicleArchive, normalizeSeasonChronicle, synthesizeSeasonChronicle, visibleSeasonChronicle, type ChronicleTrigger, type SeasonChronicleState } from '../systems/SeasonChronicle';
import { ITEM_WOOD } from '../systems/ItemDef';
import { applyGraspChoice, comingOfAgeCrossings, enqueueLineageMilestones, graspItemDef, isMilestoneValid, normalizeFactorFeedbackShownIds, normalizeLineageQueue, type GraspItemId, type LineageGeneral, type LineageMilestone } from '../systems/LineageMilestones';
import { EMPTY_SEASON_PERSONALITY_STATE, normalizeSeasonPersonalityState, rollSeasonPersonalityEvents, seasonEventDef, seasonEventFarmMultiplier, seasonEventShortfall, strAfterExp, SEASON_PERSONALITY_TUNING, type SeasonEventInstance, type SeasonPersonalityState } from '../systems/SeasonPersonalityEvents';
import { governanceEventLine, governanceOutputMultiplier, governanceReportLine, normalizeGovernanceEvent, rollGovernanceEvent, type ActiveGovernanceEvent } from '../systems/GovernanceEvents';
import { DOMESTIC_TASK_OUTPUT, domesticOutputFor, EMPTY_DOMESTIC_LOG, normalizeDomesticLog, runDomesticTask, type DomesticCaps, type DomesticSeasonLog, type DomesticStats, type DomesticStock, type DomesticTaskResult } from '../systems/DomesticTasks';
import { canWalkHall, type HallCandidate } from '../systems/HallCharacterRoll';
import { buildHallSpotRows, EMPTY_HALL_SPOT_STATE, HallSpotRow, HallSpotState, refreshHallCharacterSpots } from '../systems/HallCharacterPresenter';
import { buildHallStageFeed, type HallStageFeed, type HallStageProfile } from '../systems/HallStageFeed';
import type { HallVolunteerTask } from '../systems/HallVolunteer';
import type { SessionSaveService } from '../api/localserver/ApiSaveGateway';
import type { SkillHost } from '../api/localserver/SkillCommands';
import { SkillService } from '../../shared/skill/SkillService';
import type { AcademyGraduateIo, AcademyHost } from '../api/localserver/AcademyHostCommands';
import type { OccupancyHost } from '../api/localserver/OccupancyCommands';
import type { EnrollOutcome as SpouseSourceOutcome, FamilyHost } from '../api/localserver/FamilyCommands';
import { ApiError } from '../../shared/api/ApiErrors';
import type { SilverLedger } from '../api/localserver/SilverWalletPort';
import { MARRIAGE_RELATION_GAIN, MATCHMAKER_CLOSED_LABEL, bondAffinityMet, diplomaticSlot, matchmakerCandidates, matchmakerSlot, matchmakerYearOf, relationAllowsAlliance, spouseHomeNationOf, type MatchmakerCandidate } from '../systems/SpouseSources';
import { isMarriageBlocked } from '../life/LifeMarriage';
import {
    becomeConfidants, dojoCandidatesOf, haveLifeChild, isLifeBondsEnabled, isLifeMourning, lifeSpouseOf, marryConfidants, normalizeLifeBonds, normalizeLifeChildren, settleLifeBirths, widowLifeBonds,
    type DojoCandidate, type LifeBond, type LifeBondPerson, type LifeBondReason, type LifeBirth, type LifeChild, isKnownKinPair,
} from '../life/LifeBonds';
import {
    emptyLifeGossip, emptyLifeStory, isEmptyLifeGossip, isEmptyLifeStory, LifeStoryCauseMemory, markGossipSeen, markLifeLetterReplied, normalizeLifeGossip, normalizeLifeStory,
    recordLifeStoryDetailed, type LifeGossipState, type LifeStoryState,
    type LifeLetterRef, type LifeLetterReply,
} from '../life/LifeStorySave';
import type { LifeHappening } from '../life/LifeHappening';
import { OccupancyService } from '../../shared/occupancy/OccupancyService';
import { DEFAULT_LIFE_SKILLS, LifeSkillBook, deriveStartSkills, findLifeSkillDef, PROTAGONIST_PRACTICE_ID } from '../life/LifeSkills';
import { LIFE_WISHES_CONFIG, deriveWish, isLifeWishClaimed, isWishDone, lifeWishRewardOf, normalizeLifeWishClaimed, withLifeWishClaimed } from '../life/LifeWishes';
import { LifeWorksLedger, type LifeWork, mergeLifeSkillsSave, splitLifeSkillsSave } from '../life/LifeWorks';
import { seasonWorkLineOf, type SeasonWorkLine } from '../life/work/GeneralShift';
import { applyTeamWorkSkills, dishLuck, renewGiftBonus, WORK_SKILL_GRAIN_BONUS, WORK_SKILLS } from '../life/work/WorkSkills';
import { LifeWorkDesk } from '../life/work/LifeWorkDesk';
import { LifePurse } from '../life/work/LifePurse';
import { greetStoryFlagsOf } from '../life/LifeGreetLine';
import { whereaboutsOf, NOT_AWAY, type Whereabouts } from '../life/LifeWhereabouts';
import { consumePracticeQuota, emptyPracticeQuota, practiceRemaining, PRACTICE_QUOTA_CFG, seasonKeyOf, type PracticeQuotaState } from '../life/LifeSkillPracticeQuota';
import { DEFAULT_FOOD_TO_GRAIN_CONFIG } from '../economy/LifeProductStock';

/** 糧倉本季已換糧量在每季次數表裡的保留鍵（不是武將 id） */
const GRANARY_QUOTA_KEY = 'granaryGrain';
import { applyPracticeResult } from '../life/LifeSkillPracticeSave';
import type { ApplyPracticeOutcome } from '../life/LifeSkillPracticeSave';
import type { PracticeResult as LifeSkillPracticeResult } from '../life/LifeSkillPracticeEngine';
import { parseOccupancyMatrix, type OccupancyMatrixV1 } from '../../shared/occupancy/OccupancyMatrix';
import { parseFamilyConfig, spouseCapFor, type FamilyConfigV1 } from '../../shared/family/FamilyConfig';
import { checkMatchmakerTrigger, type MatchmakerPromptType } from '../systems/MatchmakerGuideManager';
import { FamilyService } from '../../shared/family/FamilyService';
import { isEmptyFamilyState, type NursingMethod } from '../../shared/family/FamilyTypes';
import type { OccupancyKind, OccupancyRecord } from '../../shared/occupancy/OccupancyTypes';
import type { SkillLearnAuthority } from '../../shared/skill/SkillTypes';
import { GeneralSkillStore } from '../systems/skill/GeneralSkillStore';
import { defaultSkillRegistry } from '../systems/skill/SkillCatalog';
import type { ItemAuthority, StockTable } from '../api/localserver/ItemCommands';
import type { RewardAuthority } from '../api/localserver/RewardCommands';
import type { QuestAuthority } from '../api/localserver/QuestCommands';
import type { CollectionAuthority } from '../api/localserver/CollectionCommands';
import { emptyQuestState, isEmptyQuestState, normalizeQuestState } from '../../shared/quest/QuestService';
import type { QuestStateV1 } from '../../shared/quest/QuestTypes';
import { EMPTY_COLLECTION_STATE, isEmptyCollectionState, normalizeCollectionState, type CollectionStateV1 } from '../../shared/collection/CollectionRules';
import { emptyRewardMeta, isEmptyRewardMeta, normalizeRewardMeta, type RewardMeta, REWARD_GRANT_LIMIT, AMI_TEN_GRANT_KEY } from '../../shared/reward/RewardRules';
import type { StoryAuthority } from '../api/localserver/StoryCommands';
import { emptyStoryMeta, isEmptyStoryMeta, normalizeStoryMeta, type StoryMeta } from '../../shared/story/StoryRules';
import type { IApiClient } from '../../shared/api/IApiClient';
import { isApiFail } from '../../shared/api/ApiProtocol';
import { ADMISSION_SEASON_RULE_ID, DEFAULT_CONTAINER_ID, type HolderRef } from '../../shared/item/ItemConfig';
import { emptyItemMeta, normalizeItemMeta, type ItemMeta } from '../../shared/item/ItemRules';
import { EMPTY_AMI_TUTOR_SAVE, isAmiTutorSaveEmpty, normalizeAmiTutorSave, type AmiTutorSave } from '../systems/AmiDefeatTutor';
import type { SortiePresetEntry } from '../systems/SortieLoadoutPreset';
import { normalizeDojoVisitCounts } from '../api/dojo/DojoSnapshotPort';
import { createPlayerSaveSnapshot, normalizeInfusionRecords, normalizeGachaMentorJournal, normalizeHallAssignLog, type GachaMentorJournalEntry, normalizeSandtableMarkerTerritories, normalizeSortiePresets, normalizeGachaWalletSave, type GachaWalletSave, normalizeDailySubsidyRecord, type DailySubsidyRecord, normalizeClearedStageIds, normalizeFavoriteGeneralIds, normalizeFirstMeetGeneralIds, normalizeHallAssignments, normalizeFame, normalizeScorePoints, normalizeAutoNurtureTickets, normalizeFlag, normalizeYearEndDefenseYear, normalizeTallyCardsMap, normalizeTallyHoldingsMap, normalizeTallyLoyaltyMap, PlayerSaveSnapshot, normalizeClanPrestige, normalizeShrineOfferingDay, unknownSaveFields } from '../services/PlayerSaveService';
import { HALL_MISSION_DIFFICULTIES } from '../systems/HallMissionData';
import { HALL_DIFFICULTY_MIN_RANK } from '../systems/HallMissionBoard';
import { VOLUNTEER_EAGER_MOOD } from '../systems/HallVolunteer';
import { MISSION_DIFFICULTIES } from '../mission/MissionBalance';
import { MISSION_TIER_TEXT, type MissionBlock, type MissionGeneralFacts, type MissionLedgerEntry, type MissionStatKey } from '../mission/MissionTypes';
import { hashText } from '../mission/MissionRng';
import type { HallMissionReportCard } from '../mission/MissionReactionCards';
import { affinityFromLedger, memoryHintFromLedger, type MemoryLedgerLike } from '../mission/MissionMemory';
import { migrateLegacyHallMissions, normalizeMissionSave } from '../mission/MissionSave';
import type { MissionSaveV2 } from '../mission/MissionTypes';
import type { MissionDataBundle } from '../mission/MissionLoader';
import type { IMissionService } from '../mission/service/IMissionService';
import type { MissionHostPort, MissionSettlementInfo } from '../mission/service/MissionPorts';
import { OfflineMissionService } from '../mission/service/OfflineMissionService';
import type { GeneralMindSave } from '../mind/MindTypes';
import type { HallTask } from '../systems/LobbyHubSchema';
import { appendAssignRecord, autoAssignHallTask, listAssignRecords, settleLatestAssign, settleOpenAssignsForSeason, type HallAssignOutcome, type HallAutoAssignRecord, type HallAutoAssignResult, type HallAutoAssignTaskInput } from '../systems/HallAutoAssign';
import type { HallTaskIntelInput } from '../systems/HallTaskIntel';
import { estimateSortiePower } from '../systems/SortiePrediction';
import { withCareerEp } from '../systems/CareerEp';
import { BASE_RESOURCE_CAPS, clampResource, goldCapOfLevel, troopCapOfLevel } from '../systems/ResourceCap';
import { battleSeedOf } from '../systems/BattleResume';
import { grantBattleGear, swapBattleGear, type BattleGearOffer, type PendingBattleGear, isSeasonReplayGear } from '../systems/BattleGearDrop';
import { grantPrisonerGear, type PrisonerGearNotice } from '../systems/PrisonerGear';
import { aftermathOutcomeOf, formatAftermathLines, planBattleAftermath, quickSortieCost, type BattleAftermathLedger } from '../systems/BattleAftermath';
import type { VictoryGrant } from '../systems/VictoryRewardGrant';
import { applyDuelAftermath, duelFallenSpec, planDuelAftermath, type DuelOutcomeRecord } from '../systems/DuelAftermath';
import { computeDeathBattleScore, settleDeathTallies, TALLY_DEATH_SCORE_TUNING } from '../systems/TallyDeathSettlement';
import { settleDeathSpiritCards, spiritCardNoticeSpec } from '../systems/SpiritCardDeathSettlement';
import { buildDualCardSettlements, dualCardSettlementSpecs, type DualCardSettlementPayload } from '../systems/DualCardSettlement';
import type { TigerTallyCard } from '../models/TigerTallyCard';
import { applyBattleExpToCard, readCardStarState, tallyBattleOutcome, addTallyExp } from '../systems/TigerTallyStar';
import { resolveTallyBreakthrough, type TallyBreakthroughResult } from '../systems/TigerTallyBreakthrough';
import { countGeneralBagSlots } from '../systems/BagDomain';
import { nativeTallyTacticOf } from '../systems/EnemyNativeTally';
import { buildTallyCardCatalog } from '../config/TallyCardCatalog';
import { TIGER_TALLY_SPEC_TACTICS } from '../config/TigerTallySpecTactics';
import { confiscateFrom, createTallyHoldings, equipTally, onGeneralDeath, takeTallyAway, tallyOfGeneral, transferTally, unequipTally, type TallyGoneReason, type TallyHoldingsResult, type TallyHoldings } from '../systems/TigerTallyHoldings';
import type { TallyChangeResult } from '../systems/TallySlotController';
import { deriveInventoryViews, type InventoryRecord, type InventoryViews } from '../systems/InventoryProjection';
import { buildTallyInventoryRecords, normalizeInventoryRecords } from '../systems/InventoryRecordBridge';
import { sweepExpiredRecords } from '../systems/ItemExpiry';
import { applyTallyConfiscation, applyTallyLoyaltyChange, createTallyLoyaltyState, type TallyLoyaltyAction, type TallyLoyaltyResult, type TallyLoyaltyState, TALLY_LOYALTY_INITIAL } from '../systems/TigerTallyLoyalty';
import type { TigerTallyQuality } from '../models/TigerTallyCard';
import type { NurtureState } from '../services/NurtureService';
import {
    awakenFactor,
    AwakeningFailReason,
    AwakeningTrigger,
    FactorAwakenedEvent,
    rollBattleAwakening,
} from '../systems/FactorAwakening';
import {
    awakenBloodlineUltimate,
    raiseBloodlineUltimateCap,
} from '../systems/BloodlineUltimateRoster';
import type { UltimateAwakenReason } from '../systems/BloodlineTransmissionUltimate';
import { ultimateProgressOfGeneral } from '../systems/UltimateProgress';
import {
    battleExpSource,
    DiscoveryExpSource,
    DiscoveryGain,
    gainDiscoveryExp,
    normalizeDiscoveryProgress,
} from '../systems/DiscoveryProgress';
import type { NurtureAwakeningHooks } from '../services/NurtureService';
import { buildStarterRoster, pickStartingLead, STARTER_CORE_GENERAL_ID, StarterRosterOptions } from '../services/StarterRosterService';
import { buildStarterYouth, getStarterYouthConfig, isYouthGeneral, promoteYouthToAdult } from '../services/StarterYouthService';
import { firstYearStageProtection, protectionAfterLosses, FIRST_YEAR_ENTRUSTED_CHILD, FIRST_YEAR_WINTER_RAID_ID, FIRST_YEAR_ZUMAO_CARD, firstYearAbsentLeadId, firstYearFlowConfig, childLineKeyFor, firstYearStoryExemptIds, firstYearStoryMustFightIds, firstYearSeasonGateStageId, firstYearStoryLeadId, isFirstYearReworkOn, isSixYouthRoster } from '../systems/FirstYearFlow';
import { amiLetterRarity, amiTenGrant, isAmiLettersEarned, readAmiTenRecord, rollAmiLetterGenerals, type AmiTenLetter } from '../systems/FirstYearAmiLetters';
export type { AmiTenLetter } from '../systems/FirstYearAmiLetters';
import { buildStarterSeedling, getStarterSeedlingConfig } from '../services/StarterSeedlingService';
import { patInfant as patInfantRule, patsLeft as infantPatsLeft, isInfant } from '../systems/BloodlineInfantCare';
import { GIFT_STAT_KEYS, oathKinOfParents, rollOathGift, type GiftStage, type OathGift } from '../systems/BloodlineOathGift';
import { performPrenatalBlessing, emptyPrenatalBlessingState, PRENATAL_BLESSING_CONFIG } from '../systems/MarriagePrenatalBlessing';
import { PRENATAL_FAMILY_CONFIG, commitPrenatalFamilyResolve, pendingPrenatalFamilyViews, preparePrenatalFamilyClaim, queuePrenatalFamily } from '../fun/FunPrenatalFamily';
import type { FamilyInfantCareResult, FamilyPatInfantResult, FamilyPrenatalBlessingResult, FamilyPrenatalStatusResult } from '../../shared/api/ApiCommands';
import type { ChildGrowthHost, ChildTalkOutcome, GrowthEventResolveOutcome } from '../api/localserver/ChildGrowthCommands';
import { childTalkTopicFor, loadChildTalkConfig, type ChildTalkConfig } from '../systems/ChildTalk';
import { bloodlineSilverCost, bloodlineStatDeltas, emptyBloodlineEventState, loadBloodlineY3Y5Events, type BloodlineEventState, type BloodlineEventTable } from '../systems/BloodlineY3Y5Events';
import { applyBloodlineEffectsToLedger, applyBloodlineStatDeltas, BLOODLINE_STAT_CAP, isEmptyBloodlineGrowth, normalizeBloodlineGrowthSave, queueBloodlineGrowthEvents, resolvePendingBloodlineEvent, type PendingBloodlineEvent } from '../systems/BloodlineGrowthSettlement';
import { cloneFunState, emptyFunState, isEmptyFunState, normalizeFunState, type FunState } from '../fun/FunState';
import { getStageLines, queueVictoryChat, victoryBandOf } from '../fun/FunStageLines';
import { CHILD_FAVOR_DEFAULT, addChildFavor, addChildInteraction, childInteractionCountOf, childTalkCountOf, childTalkedThisYear, cloneChildLedger, childFavorOf, recordChildTalk, emptyChildLedger, isEmptyChildLedger, normalizeChildLedger, seedChildFavor, type BloodlineChildLedgerState } from '../systems/BloodlineChildLedger';
import { resolveFactorColor } from '../systems/FactorInheritance';
import { insertSpiritCard, replaceSpiritCard, setPrimarySpiritCard, unequipSpiritCard, type SpiritSlotFlowResult } from '../systems/SpiritSlotFlow';
import type { FactorColor, FactorDefinition, FactorDictionary } from '../systems/FactorInheritance';
import { visibleFactorColors as factorColorsVisibleAtLevel } from '../systems/FactorMask';
import { specialActionFactorTags } from '../systems/BattleSpecialActions';
import { applyDuplicatePull, RebirthPullResult } from '../systems/Rebirth';
import { applyInfusionStats, bloodlineInfusionGrant, tallyInfusionLevelOf, type InfusionRecord } from '../systems/DuplicatePullRouting';
import { resolveChildName, type ChildNameContext, type ChildNameError } from '../systems/ChildNaming';
import { bondedMercenaryGeneralIds, duplicatePopupGeneralIds, mercenaryRebirthStatCap } from '../systems/MercenaryRebirth';
import { randomizePulledTactics } from '../systems/TacticRandomization';
import { RELEASE_EPIPHANY_MIN_ROSTER, RELEASE_EPIPHANY_SUPPLY_COST, resolveReleaseEpiphanyWithTactic, type ReleaseEpiphanyTacticResult } from '../systems/ReleaseEpiphany';
import { withUltimateUnlockState } from '../systems/UltimateSlotUnlock';
import { offlineBehaviorJournalEntry } from '../systems/OfflinePersonalityBehavior';
import { MentorDuplicateOutcome, overflowToastText, resolveMentorDuplicate } from '../systems/MentorOverflow';
import { normalizeBondPoints, overflowBondPoints, overflowRarityOf } from '../systems/OverflowBond';
import { borrowCandidateOf, type NpcFriendMentor } from '../systems/NpcFriendMentor';
import { canBorrow, createBorrow, normalizeBorrowLedger, type BorrowBlockReason, type BorrowLedger, type BorrowRequest } from '../systems/FriendBorrow';
import { emptySoulFragmentLedger, injectFromLedger, normalizeSoulFragmentLedger, recordDeathFragment, type SoulFragmentLedger } from '../systems/SoulFragmentLedger';
import { apparitionForDivination } from '../systems/SageApparitionLineage';
import { divineFactor, getSage, predictOffspring, ProphecyKeywordSource, ProphecyResult, SageDivinationResult } from '../systems/SageDivination';
import type { FactorPoolEntry } from '../systems/BreedingSystem';
import { readableFactorName } from '../systems/FactorDisplayName';
import { backfillRosterChildAptitudes } from '../systems/ChildAptitudeInheritance';
import { planBloodlineMergeForGenerals, type BloodlineMergeRejectReason } from '../systems/BloodlineMerge';
import { addItem, consumeItem, grantSeasonalOracleTokens, ITEM_BAMBOO_SLIP, ITEM_FERTILITY_ARMED, ITEM_JOB_CHANGE_ORDER, ITEM_LEGENDARY_MENTORING_TICKET, ITEM_MERGE_TOKEN, ITEM_ORACLE_TOKEN, ITEM_TRIAL_TICKET, ITEM_TREASURE, ITEM_WISH_SPEED_CARD, itemCount, normalizeInventory, PlayerInventory, STARTER_INVENTORY } from '../systems/PlayerInventory';
import { useItem as useItemFlow, type ItemUseResult } from '../systems/ItemUseFlow';
import { equipGear as equipGearFlow, unequipGear as unequipGearFlow, transferGearToHeir, type GearEquipResult } from '../systems/GearEquipFlow';
import { boundGearReplacedBy, GEAR_BIND_TEXT, gearBindOn, gearBindRefundOf, type GearBindRefund } from '../systems/GearBind';
import { DECOMPOSE_MATERIAL_AMOUNT, decomposeGearRecord, setRecordLocked, type GearDecomposeResult } from '../systems/GearLockDecompose';
import { gearDefinitionOf } from '../systems/GearDefinitions';
import { hasEquippedInSlot } from '../systems/GearPickerView';
import { troopCommandLobbyInputOf } from '../systems/TroopCommandLobbyInput';
import { isSageAvailable } from '../systems/SageFavor';
import type { EquipSlot } from '../systems/GeneralBackpack';
import { checkLegendaryMentoring, LegendaryMentoringBlock, performLegendaryMentoring } from '../systems/LegendaryMentoring';
import type { BreedingBirthRecord } from '../systems/BreedingBirthRecord';
import { normalizeBreedingBirthRecords } from '../systems/BreedingBirthRecordSave';
import { useVitalityPill, type VitalityPillKind, type VitalityPillUseResult } from '../systems/VitalityPill';
import { longevityPillsUsed, useLongevityPill, type LongevityPillUseResult } from '../systems/LongevityPill';
import { baseVitalityMaxOf } from '../systems/VitalityCap';
import { EVENT_NAMES, Faction } from '../config/Constants';
import { services } from './ServiceLoader';
import { type CampaignStageDef, enabledCampaignStages, getCampaignStage, isCampaignStagePlayable } from '../config/CampaignStages';
import { phaseFactorColors, phaseForLevel, type UnlockPhase } from '../systems/UnlockPhase';
import { protectedAfterLoss, CELLAR_PROTECTION } from '../systems/CellarProtection';
import { applyNoviceLossProtection, splitLostTroops, troopLossRules } from '../systems/CommandSortieLoss';
import { battleEventCues, noteEventCues } from '../dialogue/GeneralLineService';
import { applySortieResult, FOOD_PER_SEASON, MilitaryReserve, normalizeMilitaryReserve, regenMilitaryOneSeason, STARTER_MILITARY } from '../systems/MilitaryReserve';
import { buildGovernorSnapshot, type GovernorSnapshot } from '../systems/GovernorHallView';
import { defenseOutcomeOf } from '../systems/DefenseBattle';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import { lordDefenseFoodLoss, lordDefenseLines, pendingPlayerDefense, withQaLordWar, type LordDefenseResult, type LordWarBattle } from '../systems/LordWarDefense';
import { clearLordAttackNoticeSeen, lordAttackNoticeStore, newLordAttackLogInputs } from '../world/LordAttackNotice';
import { clearAttackAlerts } from '../systems/LobbyAttackAlert';
import { isYearEndDefenseDue } from '../systems/YearEndDefense';
import { advancePopulation, applyOutingMoraleToEconomy, applyPopulationRout, clampMorale, commerceGoldBase, INITIAL_MORALE, INITIAL_POPULATION, MORALE_DELTA, normalizeCityEconomy, populationBonusAmount, populationCapOf, RELIEF_MISSION_TEMPLATE_ID, type CityEconomyState } from '../systems/CityEconomy';
import type { WorldCity } from '../../shared/lords/WorldTruth';
import { buildEraResetEvent } from '../systems/EraReset';
import { buildQuarterlyBattleReportRows, type QuarterlyBattleReportRow } from '../systems/RetireReviewCopy';
import { buildDomesticSeasonCues, RESOURCE_LABEL, TASK_LABEL, type DomesticSeasonCue } from '../systems/DomesticPresenter';
import { seasonWorkStoryLines, type SeasonWorker } from '../life/work/GeneralWorkStory';
import { buildSeasonReportSections, emptySeasonActivity, type MindVoiceCandidate, type SeasonActivityLog, type SeasonReportSection } from '../systems/SeasonReportSections';
import { rankTitleOf } from '../systems/OfficerFeatureUnlocks';
import { withLifeImprints } from '../systems/LifeImprint';
import { clanMembersOf, clanStatsOf, clanTierOf, normalizeClanTier, type ClanTier } from '../systems/ClanTier';
import { displayMilestoneStage, kinMilestoneLine, kinMilestoneStage, milestoneStageOfClan, milestoneUnlockLines, normalizeMilestoneStage, type MilestoneStage } from '../systems/FamilyMilestone';
import { yearEndGrantKey } from '../systems/YearEndCeremonyReward';
import { buildSuitorGeneral, normalizeMarriageProposal, rollMarriageProposal, type MarriageProposal } from '../systems/MarriageProposal';
import { emptyFamilySynergyLedger, finalizeAdultChildren, fullSynergyAlliesOf, normalizeFamilySynergy, type FamilySynergyLedger } from '../systems/FamilySynergy';
import { forgeCustomGold, mergeCustomFactors, normalizeCustomFactors } from '../systems/CustomGoldFactor';
import { HIDDEN_LINEAGE_COST, normalizePedigreeProbes, PEDIGREE_PROBE_COST, pedigreeProbeKey, STAT_PROBE_COST, statProbeKey } from '../systems/PedigreeProbe';
import type { RumorStatKey } from '../systems/MatchRumor';
import { yuedanBannerLines } from '../systems/YuedanReview';
import { dueChildOmens, epitaphJournalEntry } from '../systems/ChildUnveiling';
import { clanHallNameOf, normalizeClanHall } from '../systems/ClanHall';
import { CLAN_TRADITION_MIN_TIER, clanTraditionOf, normalizeClanTradition, type ClanTradition } from '../systems/ClanTradition';
import { seasonModifiersOf } from '../systems/SeasonModifiers';
import { evaluateAiPower } from '../systems/AiPowerMatch';
import { aiAgeStageOf } from '../systems/AiStatScaling';
import { computeCommandCapacity, getDeputyFoodBonus, getStrategistBonus, getTacticTpCost, TALLY_SHORTAGE_FOOD_THRESHOLD, validateSortieLoadout, type CreateSortieInput, type DeputyFoodBonus, type SortieLoadoutCheck, type SortieMember, type StrategistBonus, type SortieSummary } from '../systems/SortieDeploy';
import { EMPTY_PERFORMANCE, type BattlePerformance, type BattleRecordLike } from '../systems/BattleRecordStats';
import { buildBattleSnapshot, type BattleSnapshot } from '../systems/BattleSnapshot';
import { leaderboardEntryOf, rankLeaderboard, type LeaderboardMetric, type LeaderboardEntry } from '../systems/BattleLeaderboard';
import { hasTacticNoteReward, milestoneBundleId } from '../systems/MilestoneRewards';
import { loginMakeupClaims } from '../systems/LoginMakeupSources';
import { DAILY_JADE_CONFIG, dailyJadeAmountOf, dailyJadeClaims, dailyOutingJadeClaim } from '../systems/DailyJadeSources';
import { outingBoxBundleId, outingBoxGrantKey, type BoxRewardType } from '../outing/MysteryBox';
import { OUTING_BOX_ALREADY_CLAIMED } from '../outing/OutingBoxGate';
import { firstBattleTicketClaim, FIRST_BATTLE_TICKET_AMOUNT, graduationTicketClaim, loginTicketClaim, termTicketClaims, type SupportTicketClaim } from '../systems/SupportTicketSources';
import { awakenHiddenFactors } from '../systems/HiddenFactorAwakening';
import { captiveFemaleSourceOf, createPowRecord, createPrisonState, normalizePrisonState, captureMetaFields, prisonCapacityOf, prisonYieldOneSeason, resolvePowDecision, rollFutureReturns, rollPrisonTreasureDonors, supersedeReleasedPrisoner, powRarityOf, POW_FAIL_TEXT, type PowRarity, type PowDecision, type PowRecord, type PowResolution, type PrisonState } from '../systems/PrisonerOfWar';
import { createFemaleSource, normalizeFemaleSource, normalizeFemaleSourcesMap, type FemaleSource } from '../systems/FemaleSource';
import { normalizeGachaPityBook, type GachaPityBook } from '../systems/GachaDraw';
import { withFamousClanBonus } from '../systems/FamousClan';
import { drawFemalePool, femalePoolRemainingMs, isFemalePoolRefreshDue, type PoolCandidate } from '../systems/FemalePoolRefresh';
import { resolvePrisonerGift, persuadeRateAfterGift, type PrisonerGiftResult } from '../systems/PrisonerGift';
import { POW_FOUR_TUNING, beheadBlockOf, powFourFlagged, rateAfterCaptiveGift, type BeheadBlock } from '../systems/PowFour';
import { IMPRISONED_PERSUADE_RELATION_PENALTY, IMPRISONED_RANSOM_RELATION_GAIN, IMPRISONED_RELEASE_RELATION_GAIN, relationAfterPersuade,imprisonedPersuadeFailLine, imprisonedPersuadeLine, imprisonedRansomLine, imprisonedRansomRefusedLine, imprisonedReleaseLine, imprisonedVisitLine, ransomPriceOf, relationAfterRansom, relationAfterRelease, visitRateBonusOf, needsVisitBeforePersuade, imprisonedPersuadeRoll, imprisonedAlreadyJoinedLine, type ImprisonedPersuadeResult, type ImprisonedRansomResult, type ImprisonedReleaseResult, type ImprisonedTr } from '../systems/ImprisonedPrisoner';
import { persuadeRate, type PowTarget } from '../systems/PrisonerOfWar';
import { checkEnrollmentBeauty, type EnrollmentBeautyResult } from '../systems/nurture/EnrollmentBeautyEvent';
import { isRescueRefreshDue, rollDungeonRescue, type RescueOutcome, buildRescuedGeneral, RESCUE_QUALITY, rescueRefreshRemainingMs } from '../systems/DungeonRescue';
import { giftToFemale, normalizeFemaleSystemState, type FemaleSystemState } from '../systems/FemaleSystemState';
import { giftTagsOfSkills, giftTasteOf, giftWorkDelta, type GiftWorkLevel } from '../systems/GiftWorkAffection';
import { unveilDueGenerals, UnveilingEvent, UnveilingGeneral, UNVEILING_AGE, GENERAL_STATUS_UNVEILED } from '../systems/Unveiling';
import { injectCatalystFactor, markCatalystUsed, type CatalystGeneral } from '../systems/GeneCatalyst';
import { advanceBreedingSeason, clampRosterPregnancySeasons, holdPregnancyVigor, isFemale, type BreedingGeneral } from '../systems/BreedingSystem';
import { DynamicRelationBook, battleComradePairs, type DynamicRelationResult } from '../systems/KinDynamicRelations';
import { claimAllSeasonPass, createSeasonPassState, isDefaultSeasonPassState, mockSeasonPassLevelUp, normalizeSeasonPassState, type SeasonPassReward, type SeasonPassState } from '../systems/SeasonPass';
import { normalizePendingSceneGambit, pendingSceneGambitOfTask, resolveSceneGambit, type PendingSceneGambit, type SceneGambitOutcome } from '../systems/HallSceneGambit';
import type { BattleTactic } from '../../shared/CommonEnums';
import { quickResolveWritClaimsFor } from '../systems/QuickResolveWritSources';
import { AnnualRankingHook } from '../systems/annual_ranking/AnnualRankingHook';
import { AnnualRankingManager } from '../systems/annual_ranking/AnnualRankingManager';
import { checkQuickResolve, emptyQuickResolveState, isDefaultQuickResolveState, normalizeQuickResolveSave, quickResolveConfig, quickResolveSaveOf, rollQuickResolveDaily, spendQuickResolve, type QuickResolveCheck, type QuickResolveStage, type QuickResolveState } from '../systems/QuickResolveGate';
import { ITEM_EXTREME_CHALLENGE_ORDER, createExtremeTaskState, extremeFreeAttemptsLeft, extremeStageOfWeek, extremeWeekIndexOf, isExtremeStage, normalizeExtremeTaskState, startExtremeTask, type ExtremeTaskState } from '../systems/ExtremeTaskBoard';
import { rollExtremeTaskDrop, type ExtremeTaskDrop } from '../systems/ExtremeTaskDrop';
import { createSalaryLedger, normalizeSalaryLedger, type SalaryLedger } from '../systems/GeneralSalary';
import { settleSeasonPayroll, startingTreasuryGold, type PayrollPerson, type SeasonPayrollConfig, type SeasonPayrollReport } from '../economy/SeasonPayrollRule';
import { SHARED_BASE_SAVE_KEYS, normalizeLineageSlice, type LineageSaveSlice } from '../shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../shared-base/SharedBasePorts';
import { normalizeEconomySlice, type EconomySaveSlice, type MarketListing } from '../shared-base/SharedBaseTypes';
import { commitPayrollGift, normalizePayrollGiftLog, planPayrollGift, type PayrollGiftLog, type PayrollGiftPlan } from '../economy/PayrollGiftRule';
import { planBankExchange, type BankExchangeDirection, type BankExchangeResult } from '../economy/BankExchangeModel';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, planPracticeProductGrant, productItemIdOf, resolveFoodDispositions, settleFoodToGrain, refundConsumedItems, type FoodStockLine } from '../economy/LifeProductStock';
import { guardEconomySlice, guardGeneralProductStock, guardLifeSkillsSave, guardMarketListings, knownProductItemIds } from '../economy/EconomySaveGuard';
import { appendListingsUnique, createSnapshotInventoryPort } from '../economy/MarketListingStore';
import { planMerchantListings, type NpcMerchantConfig, type NpcMerchantGood } from '../economy/NpcMerchantListing';
import npcMerchantData from '../../../resources/data/npc-merchant-listings.json';
import { planPlayerListing, planPlayerDelist, planSilverPurchase, PLAYER_SELLER_ID, type PlayerListRefuse, type PlayerBuyRefuse, type PlayerDelistRefuse, playerSaleSilver } from '../economy/PlayerMarketListing';
import type { MarketHost } from '../api/localserver/MarketCommands';
import type { EconomyWalletParams } from '../economy/EconomyWalletModel';
import economyWalletData from '../../../resources/data/economy-wallet.provisional.json';
/** 成交分帳參數（府庫八成、賣家兩成，12/03 PM 裁決；取自 economy-wallet.provisional.json） */
const SALE_WALLET_PARAMS: EconomyWalletParams = {
    saleTreasuryShare: economyWalletData.saleTreasuryShare,
    foodToGrainRatePerUnit: economyWalletData.foodToGrainRatePerUnit,
    marketTaxRate: economyWalletData.marketTaxRate,
};
import { parsePoorShareParams, resolvePoorShare, type PoorShareEffect } from '../economy/PoorShareEffect';
import poorShareData from '../../../resources/data/poor-share.provisional.json';
import captureRulesData from '../../../resources/data/capture-rules.json';
import { captureClosed, parseCaptureRules } from '../systems/EncounterCaptive';
import advisorIntelData from '../../../resources/data/advisor-intel.json';
import { advisorIntelOf } from '../systems/AdvisorIntel';
import { parseAutoListingParams, planSeasonEndAutoListing } from '../economy/GeneralAutoListing';
import { COLLECTOR_BUYER_ID, planCollectorPurchase, parseNpcMarketBuyParams, planNpcMarketPurchases, playerUnitsLeft, splitPlayerLots } from '../economy/NpcMarketBuyer';
import { settleNpcMarketPurchases } from '../economy/NpcMarketSettlement';
import npcMarketBuyData from '../../../resources/data/npc-market-buyer.provisional.json';
import { createGrainDelistState, nextGrainDelistState, normalizeGrainDelistState, parseGrainDepletionParams, settleSeasonEndGrainDelist, shouldDelistForGrain, type GrainDelistState } from '../economy/GrainDepletionDelist';
import grainDepletionData from '../../../resources/data/grain-depletion-delist.provisional.json';
import seasonGrainHarvestData from '../../../resources/data/season-grain-harvest.provisional.json';
import { endedSeasonOf, harvestGrainOf, parseSeasonalHarvestTable } from '../economy/SeasonalGrainHarvest';
import grainExchangeData from '../../../resources/data/grain-exchange.provisional.json';
import { grainExchangeRateOf, grainExchangeSeasonOf, parseGrainExchangeTable } from '../economy/GrainExchangeTable';
import { buildTradeGeneralsFromStock, commitListingsWithStock, normalizeGeneralProductStock, type GeneralProductStock } from '../economy/GeneralProductStock';
import { planGeneralSeasonProducts, shouldGrantGeneralSeasonProducts, type GeneralSeasonInput } from '../economy/GeneralProductSeason';
import { createSeededRng, parseTradeDecisionParams, type TradeContext, type TradeGeneral, type TradeGoodRef } from '../economy/GeneralTradeDecision';
import autoListingData from '../../../resources/data/general-auto-listing.provisional.json';
import tradeDecisionData from '../../../resources/data/general-trade-decision.provisional.json';
/** 練習結算結果＋成品入庫意圖（productGrant 為 null 表示不入庫；寫庫存由呼叫端走 api.cmd('item.grant')） */
export type ApplyPracticeWithGrant = ApplyPracticeOutcome & { productGrant: { itemId: string; count: number } | null };
import { RelationEventLedger } from '../systems/RelationEvents';
import { cloneNpcMemory, createNpcMemory, normalizeNpcMemory, normalizeNpcPlayerId, npcPlayerIdFromSeed, type NpcMemoryRecord } from '../systems/NpcMemoryReadModel';
import { NpcInteractionLimiter } from '../systems/NpcUtilityAI';
import { advanceSevenDayJourney, createSevenDayJourneyState, DEFAULT_JOURNEY_TRACK, journeyFactsOf, normalizeSevenDayJourney, SEVEN_DAY_JOURNAL_PRIORITY, type SevenDayJourneyState } from '../systems/SevenDayJourney';
import { grantLegacyRewards, normalizeLegacyCount, type LegacyAchievement } from '../systems/LegacyAchievement';
import { STARTER_GACHA_WALLET } from '../services/GachaWalletRules';
import type { DynamicRelation } from '../systems/KinRelation';
import { normalizeRosterRoles } from '../systems/RosterRoleLoad';
import {
    assignGovernanceGeneral,
    removeGovernanceAssignment,
    type GovernanceAssignment,
    type GovernanceResult,
} from '../systems/GovernanceAssignment';
import { planAutoGovernance } from '../systems/DomesticAutoGovernance';
import { adviseDomesticTask, DomesticAdviceReason, domesticRaiserTask } from '../systems/DomesticAdvice';
import { CHILD_ASSIGNMENT_AGE, checkAwakeningQuota, domesticAssignmentFor } from '../systems/SpiritMcqRules';
import { isDescendant, magistrateGoldBonus } from '../systems/ChildMagistrate';
import {
    maxTaskSlotsForLevel,
    planTerritoryUpgrade,
    TERRITORY_MAX_LEVEL,
    territoryUpgradeCost,
    type TerritoryUpgradePlan,
} from '../systems/TerritoryUpgrade';
import {
    attemptTerritoryLoss,
    lastStandModifiers,
    type KeepTerritory,
    type LastStandModifiers,
    type TerritoryLossResult,
} from '../systems/HereditaryKeep';
import {
    appendJournalEntry,
    createEmptyJournal,
    queryJournal,
    type JournalEntry,
    type JournalEntryInput,
    type JournalQuery,
    type JournalState,
    type JournalWriteResult,
} from '../systems/JournalLog';
import type { DomesticPickBlock } from '../systems/DomesticGovernorView';
import type { DomesticResource, DomesticTaskId } from '../systems/DomesticTasks';
import { refreshRivalTrade as refreshRivalTradePure, TRADE_RESOURCE_NAMES, tradeWithRival as tradeWithRivalPure, type TradeResult } from '../systems/RivalTrade';
import { sendGiftWithLetter } from '../systems/RivalNations';
import type { RivalTradeHost } from '../api/localserver/RivalTradeCommands';
import type { ServerRivalRefreshFn } from '../api/remote/ServerLink';
import { ITEM_DIPLOMACY_LETTER } from '../systems/ItemDef';
import { consumePaidFeatureUse, EMPTY_PAID_FEATURE_QUOTA, normalizePaidFeatureQuota, previewPaidFeatureUse, QUOTA_FEATURE_OFC_REFRESH, type PaidFeatureQuotaState, type QuotaPreview } from '../systems/PaidFeatureQuota';
import { newAiHegemonOf } from '../systems/RivalHegemony';
import type { RivalNationRoster } from '../systems/RivalOfficers';
import type { RivalPowerContext } from '../systems/RivalOfficerSeason';
import { allocateHallMapOwnership, normalizeHallMapOwnership, PLAYER_OWNER_ID, type HallMapGeometry, type HallMapOwnership } from '../systems/HallMapOwnership';
import { effectivePlayerSeat } from '../systems/OriginRegionPick';
import { seatBonusMultiplier, seatIncomeNote } from '../systems/SeatSpecialtyBonus';
import { advanceRivalSeason, applyEraShift, attachRivalOfficers, autoResolveBattle, createRivalWorld, dropOwnedRivalOfficers, generalPower, nationDef, normalizeRivalWorld, type AutoBattleResult, type BattleGeneral, type RivalWorld } from '../systems/RivalNations';
import { homeCityId, publishWorldTable, setSavedWorldCities, worldTableOn, worldTableView, playerCityIds } from '../world/CityStartOwners';
import { captureOwnerOnly, decodeCityOwners, materializeCityOwners, resolveCityOwnersOnLoad, startCityOwners, worldCityOwnersField, type CityOwnerMap } from '../world/WorldCityOwnerCode';
import { previewSearch } from '../systems/PreviewUrl';
import type { LordWorldEvent } from '../../shared/lords/WorldRules';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import { applyPersonalSortie, buildPersonalSortieEncounter, personalSortieFlagged, personalSortieOutcomeOf, type PersonalSortieBattle, type PersonalSortieResult } from '../systems/PersonalSortie';
import { campaignSortiesLeft } from '../systems/RivalCampaignQuota';
import type { EncounterConfig } from '../../shared/BattleEntryParams';
import { backfillWorldCities, captureForPlayer, captureTargetCity, citiesOrBackfill, officerIdsOf, sortieGroundOf, defendForPlayer, endWarsOfFallen, endWarsWithAllies, markFallenByCities, runWorldLordSeason, syncWorldTerritories } from '../world/WorldLordSeason';
import { clearedWorldSave, emptyWorldSave, normalizeWorldSaveFields, type WorldSaveFields } from '../world/WorldTruthSave';
import { finishWorldStageSeason, loadWorldStageData, normalizeWorldStageSave, runWorldStageSeason } from '../systems/WorldStageDirector';
import { applyFalseIntel } from '../systems/FalseIntelService';
import { intelKey, normalizeFalseIntel, normalizeIntelBought, type PlantedIntel } from '../systems/IntelSave';
import { drawBeautyShow, loadBeautyShowData, pickBeautyEntrant, type BeautyCandidate, type BeautyRivalEntry } from '../systems/BeautyShowContest';
import { EMPTY_WORLD_STAGE_SAVE, EVENT_WORLD_SEASON_REPORT, type WorldStageSave } from '../systems/WorldStageTypes';
import { storeSeasonWorldNews } from '../systems/DailyWorldNews';
import { bumpSeasonDeed, type LordDeedKey } from '../systems/DailyLordNews';
import { battleWorldEvents, createWorldEventQueue, drainWorldEvents as drainWorldEventQueue, enqueueWorldEvents, type WorldEvent, type WorldEventInput, type WorldEventQueue } from '../systems/RivalWorldEvents';
import {
    defaultKeepTerritories,
    normalizeGovernanceAssignments,
    normalizeFarewellLetters,
    normalizeJournalEntries,
    normalizeLoginStreak,
    normalizeKeepTerritories,
    normalizePendingTerritoryLevel,
    normalizeTerritoryLevel,
} from '../systems/LifespanSave';
import {
    BattleResult,
    BattleSettlement,
    buildBattleConfig,
    checkDeployable,
    DeployCheck,
    type DeployOptions,
    listDeployable,
    recoverVitalityOneSeason,
    settleBattle,
} from '../systems/BattleRoster';
import { buildAllyAidWorldEvent, allyAidStageFromNewsKey, type AllyAidEventStage } from '../systems/diplomacy/AllyAidWorldEvents';
import { buildAllyAidAllies, allyAidResultFacts, allyTroopTypeOf } from '../systems/diplomacy/AllyAidWorld';
import { sendAllyAidRequest } from '../systems/diplomacy/AllyAidRequestPanel';
import lordPersonalityData from '../../../resources/data/world-stage/lord-personality.json';
import { commitAidStart, loadAllyAidFlowTuning, settleAid, type AidAllyStatus, type AidSettleOutcome, type AidSettleResult, type AidWorldRelations } from '../systems/diplomacy/AllyAidFlow';
import { createDefaultAllyAidSave, isAllyAidSaveEmpty, normalizeAllyAidSave, type AllyAidSave, type AllyAidTuning } from '../systems/AllyAidDecision';
import allyAidTuningData from '../../../resources/data/world-stage/ally-aid-tuning.json';
import { EMPTY_GROCERY_MARKET, normalizeGroceryMarket, type GroceryMarketSave } from '../economy/GroceryShopModel';
import { EMPTY_STABLE, addFamousHorse, isEmptyStable, normalizeStableSave, type CaptureFamousHorseReason, type StableSave } from '../systems/riding/HorseStable';
import type { FamousHorseData } from '../systems/riding/FamousHorseEvents';
import { addPercentBonus, battleStatOf, battleView, percentStatOf, percentView, statLayerOf, type LayeredStatKey } from '../systems/StatLayers';

/** 倉庫擴容次數的庫存標記道具 id（PROG-2-1103） */
export const WAREHOUSE_EXPANSION_ITEM = 'warehouse.expansion';

/** 本季他國事件（依發生順序）；kind 與 RivalNations.SeasonEvent 相同，playerWon 為自動迎戰結果。 */
export interface RivalSeasonEventsPayload {
    events: Array<{ nationId: string; kind: string; playerWon: boolean }>;
}

/** 季事件總線（PROG-2-10480，provisional）：本次新推入佇列的事件（外交＋軍事，含玩家操作） */
export interface WorldEventsQueuedPayload {
    events: WorldEvent[];
}

export type DungeonRescueResult =
    | { ok: true; outcome: RescueOutcome; general: GeneralConfig; source: FemaleSource }
    | { ok: false; remainingMs: number };

/** 等待選路線的女兒：女兒清單沒存名字，名字取自名冊 */
export interface DaughterAwaitingRoute {
    id: string;
    name: string;
}

export const GAME_SESSION_EVENTS = {
    /** payload: { amount: number; streak: boolean }（每日靈玉新入帳；amount 為本次新入帳總額，streak 代表含連登滿週加贈；UI 據此出提示） */
    DailyJadeGranted: 'game-session-daily-jade-granted',
    LoginMakeupGranted: 'game-session-login-makeup-granted',
    /** payload: SeasonAdvancedPayload */
    SeasonAdvanced: 'game-session-season-advanced',
    /** payload: { tiers: number[] }（大廳任務結算後官職晉升，OFC-08 提示用） */
    OfficerPromoted: 'game-session-officer-promoted',
    /** payload: { tier: number }（測試工具直接設定官職階位後發出；大廳據此刷新設施鎖，PROG-2-9860） */
    OfficerStateChanged: 'game-session-officer-state-changed',
    /** payload: GeneralRankPromotedPayload（武將名聲達門檻升將階，PROG-2-1898） */
    GeneralRankPromoted: 'game-session-general-rank-promoted',
    /** 無 payload（?mount=1：有得馬卡或買／收的選擇在等；畫面用 peekMountNotice 取） */
    MountNotice: 'game-session-mount-notice',
    /** payload: YearReport（第 4 季結束時發出；養成線 FEM-06 等年度掛點接在這裡） */
    YearEnded: 'game-session-year-ended',
    /** payload: DaughterAwaitingRoute[]（年末剛滿 14 歲、還活著的女兒，PROG-2-1787） */
    DaughterComingOfAge: 'game-session-daughter-coming-of-age',
    MarriageProposal: 'game-session-marriage-proposal',
    /** 提親對象已過世或已成家，提親作廢（payload：對象名） */
    MarriageProposalVoided: 'game-session-marriage-proposal-voided',
    /** payload: AgingEvent（type = reached-retirement-age） */
    GeneralReachedRetirementAge: 'game-session-general-retirement-age',
    /** payload: AgingEvent（type = died） */
    GeneralDied: 'game-session-general-died',
    /** payload: AgingEvent（type = entered-growth-stage，stage 為 grow-up / prime / elder） */
    GeneralGrowthStage: 'game-session-general-growth-stage',
    /** payload: AgingEvent（type = passed-peak）；培育武將剛過巔峰窗（PROG-2-1822） */
    GeneralPassedPeak: 'game-session-general-passed-peak',
    /** payload: EraResetEvent（每 60 月一次；目前只發訊號，領土/外交/AI 重置待世界沙盤接入，TIME-10） */
    EraReset: 'game-session-era-reset',
    /** 打下最後一城（天下歸一） */
    Unified: 'game-session-unified',
    /** 天下大亂真的重排了版圖（大廳提示聽這個；EraReset 是每五年的週期事件） */
    EraReshuffled: 'game-session-era-reshuffled',
    /** payload: { nationId: string }（他國新成為霸主，G-1 稱霸提示，PROG-2-1710） */
    RivalHegemonRose: 'game-session-rival-hegemon-rose',
    /** payload: RivalSeasonEventsPayload（本季他國來犯與迎戰結果；大廳勢力圖據此逐州聚焦，UI-2-0130） */
    RivalSeasonEvents: 'game-session-rival-season-events',
    /** payload: WorldEventsQueuedPayload（PROG-2-10480 季事件總線） */
    WorldEventsQueued: 'game-session-world-events-queued',
    /** payload: SeasonWorldReport（天下大勢季度演出；演出與互動端監聽，值同 EVENT_WORLD_SEASON_REPORT） */
    WorldSeasonReport: EVENT_WORLD_SEASON_REPORT,
    /** payload: UnveilingEvent（UI 在此播放血脈命鏡開獎演出，再讓玩家選宿命） */
    GeneralUnveiled: 'game-session-general-unveiled',
    /** payload: FriendshipActionAppliedPayload（玩家行為經權重表結算友誼後發出；applied=false 代表被次數上限／冷卻擋下，PROG-2-9954） */
    FriendshipActionApplied: 'game-session-friendship-action-applied',
    /** payload: { generalId: string }（作品已送出；台詞系統據此只載入該武將的送禮台詞檔，PROG-2-12453） */
    LifeWorkGifted: 'game-session-life-work-gifted',
    /** payload: { generalId }（本季好感已滿、這次有分數沒加到；每人每季一次） */
    SeasonFriendshipFull: 'game-session-season-friendship-full',
    /** payload: { name: string }（退隱的武將原本在任太守，已自動卸任） */
    GovernorVacated: 'game-session-governor-vacated',
    /** payload: MentorCard */
    GeneralRetired: 'game-session-general-retired',
    /** payload: { generalId, name, imprints }（退役或去世凝練生平印記，PROG-2-1794） */
    LifeImprinted: 'game-session-life-imprinted',
    /** payload: ClanTierUpPayload（門第升格；季度檢定時發出） */
    ClanTierUp: 'game-session-clan-tier-up',
    /** payload: MilestoneUpPayload（家族揭露階段上升） */
    MilestoneUp: 'game-session-milestone-up',
    /** payload: CustomGoldFactorBornPayload（退役時凝練宗脈家傳金因子） */
    CustomGoldFactorBorn: 'game-session-custom-gold-factor-born',
    /** payload: { childId, injectedFactorId, consumed }（退役時因子媒介注入，PROG-2-0865） */
    GeneCatalystInjected: 'game-session-gene-catalyst-injected',
    /** payload: SpiritCard（每位死亡武將一張） */
    SpiritCardCreated: 'game-session-spirit-card-created',
    /** payload: BattleSettlement（戰後精力、戰績、功勳已寫回名冊） */
    BattleSettled: 'game-session-battle-settled',
    /** payload: string | null（出戰主將 id） */
    LeadGeneralChanged: 'game-session-lead-general-changed',
    /** payload: CountdownState | null（趕路倒數開始或清除；OPEN-11） */
    CountdownChanged: 'game-session-countdown-changed',
    /** payload: TravelCountdown | null（回合制趕路；存檔欄位 travelCountdown） */
    TravelChanged: 'game-session-travel-changed',
    /** payload: SortieSupport（參謀官 / 後勤官，PROG-2-0083） */
    SortieSupportChanged: 'game-session-sortie-support-changed',
    /** payload: PlayerSaveSnapshot */
    Saved: 'game-session-saved',
    /** 祠堂軍功聲望變動（PROG-2-1910/1912）；payload: ClanPrestigeChangedPayload */
    ClanPrestigeChanged: 'game-session-clan-prestige-changed',
    /** payload: Year1GoalsChangedPayload（首年目標有新完成、衝刺結算或已領獎；大廳據此刷新進度條與領獎，PROG-2-10062） */
    Year1GoalsChanged: 'game-session-year1-goals-changed',
    /** 義叔／義母贈禮（子嗣誕生或抓周時；payload: OathGiftGivenPayload，PROG-2-10235） */
    OathGiftGiven: 'game-session-oath-gift-given',
    /** payload: GeneralConfig[]（本次新加入名冊的武將） */
    RosterChanged: 'game-session-roster-changed',
    /** payload: GeneralConfig[]（本次「招募」進名冊的新武將；結緣納配偶不算；新手樂趣 FUN-04 首次招募自我介紹用，PROG-2-10185） */
    GeneralsRecruited: 'game-session-generals-recruited',
    /** payload: undefined（第一次打贏戰鬥；新手開場第四幕紅顏的觸發點，只發一次） */
    FirstBattleCleared: 'game-session-first-battle-cleared',
    /** payload: PlayerSaveSnapshot */
    Loaded: 'game-session-loaded',
    /** payload: PlayerSaveSnapshot（主檔損壞、改從備份讀回時在 Loaded 之後發出；UI 據此提示玩家進度退回上一份，DS-14） */
    LoadRecoveredFromBackup: 'game-session-load-recovered-from-backup',
    /** payload: string[]（新的出戰卡組） */
    DeckChanged: 'game-session-deck-changed',
    /** payload: FactorAwakenedEvent */
    FactorAwakened: 'game-session-factor-awakened',
    /** payload: PlayerInventory（道具數量變動後的庫存） */
    InventoryChanged: 'game-session-inventory-changed',
    /** payload: DiscoveryGain（只在升級時廣播；phaseAfter > phaseBefore 時 UI 播放新色階解鎖提示） */
    DiscoveryLevelChanged: 'game-session-discovery-level-changed',
    /** payload: BloodlineStageCapRaisedPayload（升星確實提高五階奧義上限時廣播，升星過場用；BML-06，PROG-2-2056） */
    BloodlineStageCapRaised: 'game-session-bloodline-stage-cap-raised',
    /** payload: BloodlineStageAwakenedPayload（五階奧義覺醒成功時廣播，覺醒過場用；BML-06，PROG-2-2056） */
    BloodlineStageAwakened: 'game-session-bloodline-stage-awakened',
} as const;

/** Year1GoalsChanged 事件內容（PROG-2-10062） */
export interface Year1GoalsChangedPayload {
    /** 本次新完成的目標 id */
    newlyCompleted: string[];
    /** 本次剛標記為已領獎的目標 id */
    claimedGoalId?: string;
    /** 本次剛結算的衝刺名次（年末榜單） */
    sprintRank?: number;
}

export interface BloodlineStageCapRaisedPayload {
    generalId: string;
    stageCapBefore: number;
    stageCap: number;
}

export interface BloodlineStageAwakenedPayload {
    generalId: string;
    awakenedStage: number;
}

/** 季度增齡事件的廣播頻道：死亡、成長階段、過峰、退役候選四種 */
/** 物品庫存 base 的取得來源 → 既有取得紀錄的來源分類（紀錄只有 5 種已知來源） */
function itemSourceOf(reason: string): ItemSource {
    if (reason === 'SHOP' || reason === 'TASK' || reason === 'DROP' || reason === 'EVENT' || reason === 'DECOMPOSE') return reason;
    return reason === 'REWARD' || reason === 'STORY' || reason === 'SYSTEM' || reason === 'SEASON' ? 'EVENT' : 'UNKNOWN';
}

function agingEventChannel(event: AgingEvent): string {
    if (event.type === 'died') return GAME_SESSION_EVENTS.GeneralDied;
    if (event.type === 'entered-growth-stage') return GAME_SESSION_EVENTS.GeneralGrowthStage;
    if (event.type === 'passed-peak') return GAME_SESSION_EVENTS.GeneralPassedPeak;
    return GAME_SESSION_EVENTS.GeneralReachedRetirementAge;
}

/** 名冊來源；正式環境接 PlayerRosterService，測試接記憶體陣列 */
export interface RosterStore {
    getAll(): GeneralConfig[];
    replaceAll(generals: GeneralConfig[]): void;
    /** 選用：名冊版本號，寫入就變。有提供時 GameSession 會快取唯讀快照，避免熱路徑反覆深拷貝 */
    version?(): number;
}

/** 只需要 emit 的最小事件介面，正式環境傳入 EventSystem */
export interface SessionEventEmitter {
    emit(eventName: string, payload?: unknown): void;
}

/** 大廳任務使用的黃金錢包埠（黃金在轉蛋錢包，不在 GameSession） */
export interface HallMissionWallet {
    gold(): number;
    spend(amount: number): boolean;
    grant(amount: number): void;
}

/** 自動治理的舉手建議：raiserUid 是舉手的主事，governorUid 是負責那項工作的主事（空位為 null） */
export interface DomesticSuggestion {
    task: DomesticTaskId;
    reason: DomesticAdviceReason;
    raiserUid: string;
    governorUid: string | null;
}

/** 換季時自動治理替玩家做的那一項內政（PROG-2-12384） */
export interface AutoDomesticReport {
    task: DomesticTaskId;
    resource: DomesticResource;
    amount: number;
    raiserName: string;
    /** 負責的主事；空位為 null */
    governorName: string | null;
}

/** 換季時大廳任務的結算回報（§9 步驟 4）；沒有任務結算時不會出現 */
export interface HallMissionSeasonReport {
    lines: string[];
    settled: number;
    succeeded: number;
    /** 這次結算實際入帳的總量（已截斷）；快轉合併提示與頂欄對帳用 */
    gains: { grain: number; gold: number; silver: number; generalExp: number };
    /** 每件任務一張回報卡（PROG-2-9966）：武將、結果、獎勵、友誼、連鎖；畫面把同一季的卡合成一疊 */
    cards: HallMissionReportCard[];
}

export interface MatchmakerOfferNotice {
    promptType: MatchmakerPromptType;
    remaining: number;
    speechTextKey: string;
    titleKey: string;
    candidates: MatchmakerCandidate[];
}

/** ?mount=1：一張得馬卡，或一個買／收的選擇 */
export type MountNotice =
    | { kind: 'got'; source: 'city' | 'merit' | 'slain'; k: string }
    | { kind: 'offer'; source: 'caravan' | 'encounter'; k: string; offer: MountOffer; food?: number };

export interface SeasonAdvancedPayload {
    /** 上一季已准的閒置提案結算回報（QLIFE-04）；沒有時省略 */
    idleProposalLines?: string[];
    advance: SeasonAdvanceResult;
    /** 本季媒人說親導流通知（紅娘叩門／春季說親，PROG-2-9613）；沒有時省略 */
    matchmakerOfferNotice?: MatchmakerOfferNotice;
    /** 本季到期結算的大廳任務回報（PROG-2-9130）；沒有任務結算時省略 */
    hallMissionReport?: HallMissionSeasonReport;
    /** 本季滿 65 歲被系統強制轉教官卡的武將 id（SPI-01 退役雙軌，PROG-2-1994）；沒有時省略 */
    forcedRetirements?: string[];
    /** 與 forcedRetirements 同序的姓名，供通知顯示 */
    forcedRetirementNames?: string[];
    /** 季度治理報告句（領地治理 §G，PROG-2-1773）；本季沒有任何產出時沒有 */
    governanceReport?: string;
    /** 換季結算內政產出的成果演出（每個有產出的內政項目一則，依序播）；沒有產出時省略 */
    domesticOutcomeCues?: DomesticSeasonCue[];
    /** Territory income credited by this season change, for the reward screen; absent when nothing came in */
    seasonIncome?: { gold: number; food: number; troops: number };
    /** 玩家整季沒做內政、自動治理照建議做的那一項；沒有時省略 */
    autoDomestic?: AutoDomesticReport;
    /** 新一季發生治理事件時的提示句 */
    governanceEventLine?: string;
    /** 季末糧草見底的提示（經濟系統 §G，PROG-2-1774） */
    foodLowLine?: string;
    /** 本季交出傳家寶物的俘虜提示（道具系統 §G，PROG-2-1774） */
    prisonTreasureLines?: string[];
    /** 年度月旦評放榜句（血統傳承 G4 §G，PROG-2-1803）；只有跨年進春季、榜上有人時才有 */
    yuedanLines?: string[];
    /** 哺乳登記被占用擋下、延到下季重試的提示句（PROG-2-9581）；沒有時省略 */
    nursingLines?: string[];
    /** 本季家族俸祿入帳句（PROG-2-9593）；俸祿為 0 或家族設定未載入時省略 */
    clanStipendLine?: string;
    /** 立春子嗣天象（doc_spec_0312 §2，PROG-2-2106）；只有跨年進入春季且有符合門檻的子嗣才有 */
    omenLines?: string[];
    /** 本季的一次性季事件小卡（線索）；沒有時省略。不存檔 */
    storyEvents?: SeasonStoryCard[];
    /** 歲末新排入的血統成長事件（PROG-2-10059）；沒有時省略。玩家用 family.resolveGrowthEvent 選擇 */
    growthEventsQueued?: PendingBloodlineEvent[];
    agingEvents: AgingEvent[];
    /** 本季新開獎的子嗣 */
    unveilings: UnveilingEvent[];
    /** 有掛 SeasonLifecycle 才有；包含本季新建的英靈卡與季結 / 年底排程結果 */
    lifecycle?: LifecycleSettlement;
    /** 本季免費發放的求籤令（已達免費上限時為 0） */
    oracleTokensGranted?: number;
    /** 本季是年末時才有：本年的年報（TIME-07） */
    yearReport?: YearReport;
    /** 本季每位名冊武將的季度戰報（REC-08）；沒有精力資料的武將不列 */
    quarterlyReports?: QuarterlyBattleReportRow[];
    /** 季報區段：本季行動／人口與民心／武將心聲（PROG-2-9155）；沒內容的區段不在陣列內 */
    seasonReportSections?: SeasonReportSection[];
    /** 本季得到外交拜帖錦囊的提示（?diploLetter=1） */
    diploLetterLines?: string[];
    /** 本季他國 AI 來犯、以名冊前 3 強自動迎戰的結算（PROG-2-1088） */
    rivalBattles?: AutoBattleResult[];
    /** 本季（＝傭兵一日，MVP 定案）試用期滿未結義而離隊的傭兵 uid（PROG-2-1154） */
    mercenaryDepartures?: string[];
    /** 本季走到試用第 3 日的傭兵 uid（傭兵 §G 日常互動，PROG-2-1771） */
    mercenaryDayThree?: string[];
    /** 本季剛進插畫第 4 階段「信任」的傭兵 uid（留存 §G，PROG-2-1777） */
    mercenaryTrust?: string[];
}

/** 進行中的培育會話存取介面；正式環境為 NurtureService，讓存檔帶著培育進度 */
export interface NurtureStatePort {
    getState(): NurtureState;
    restoreState(state: NurtureState | null | undefined): void;
    /** 補上到期的開蒙禮、加冠禮；太傅代管也要演（G1 §E） */
    performDueRites?(childId: string, random?: RandomSource): NurtureRiteResult[];
}

/** 戰後結算結果：名冊結算 + 覺醒經驗 + 本場覺醒的因子 */
export interface BattleRecordResult extends BattleSettlement {
    /** 天下戰事守城戰的結果（有打才有） */
    lordDefense?: LordDefenseResult;
    /** 親自指揮出征的結果（有打才有） */
    personalSortie?: PersonalSortieResult;
    /** 有給經驗才有（ongoing 或名冊沒人出戰時省略） */
    discovery?: DiscoveryGain;
    awakenings: FactorAwakenedEvent[];
    /** 有出征帳本才有：寫回後的城市兵源與糧草（PROG-2-0072） */
    military?: MilitaryReserve;
    /** 我方主將被擒、由敵君主處置的結果提示（斬首／投降／關押／釋放；PROG-2-9140）；沒有被擒時為空陣列，由戰場結算畫面顯示 */
    captureNotices: TallyLine[];
    /** 戰後獎懲帳（糧草／黃金／武將經驗／戰利品／民心／戰損回扣；PROG-2-9149）；ongoing、教學戰、名冊沒人出戰時省略 */
    aftermath?: BattleAftermathLedger;
    /** 結算畫面用的獎懲文字列（由 aftermath 轉出）；沒有帳本時為空陣列 */
    aftermathLines: string[];
    /** 實際入帳的傷兵與陣亡人數（新手保護封頂後的值；PROG-2-11831）；沒有出征帳本時省略 */
    sortieLossApplied?: { wounded: number; killed: number };
    /** 這場戰鬥發的「第一場仗」連線券張數（PROG-2-12389）；只有第一次完成戰鬥才有，結算畫面據此顯示提示 */
    firstBattleTickets?: number;
    /** 這場戰鬥實際入帳的軍令狀張數（季首勝、Boss 首勝、守城勝）；沒有新發就省略 */
    quickResolveWrits?: number;
    /** 這場掉了裝備（第一件已進倉庫，可用 claimBattleGearSecond 改拿第二件） */
    gearOffer?: BattleGearOffer;
    /** 這場單挑獲勝入帳的名聲（武將 id → 名聲）；沒有就省略 */
    duelFame?: Readonly<Record<string, number>>;
}

/** 心智台詞引用任務牆用的短名（PROG-2-9146） */
/** 占用矩陣在指派入口實際套用的占用種類：登記表三種＋待產；其餘舊系統各自管忙碌（PROG-2-9482） */
const MATRIX_GATED_KINDS: readonly OccupancyKind[] = ['academy', 'mentorAssign', 'nursing', 'medical', 'homeWar'];

const MIND_BOARD_LABEL: Readonly<Record<HallBoardKey, string>> = Object.freeze({ Military: '軍務', Domestic: '內政', Expedition: '遠征' });

/** 守城失守懲罰的數值（讀 data/defense-battle，PROG-2-9431）；沒帶的欄位用 CityEconomy 預設 */
export interface DefenseDefeatPenalty {
    readonly defeatMoraleDelta?: number;
    readonly routPopulationLossRatio?: number;
}

export interface RecordBattleOptions {
    /** 在戰場完成「特定動作」的武將（覺醒機率 0.05 → 0.15，並視同滿足特殊條件），不指定是哪個動作 */
    specialActionIds?: readonly string[];
    /** 武將 id → 本場完成的特定動作（BattleSpecialActionId）；會用動作標籤優先挑相符的因子 */
    specialActions?: Readonly<Record<string, readonly string[]>>;
    /** 出征帳本結算（戰損回扣城市兵源、糧草消耗）；沒有時城市兵源與糧草不變 */
    sortie?: Pick<SortieSummary, 'lostTroops' | 'foodSpent'> | null;
    /** 武將 id → 本場表現（擊殺 / 傷害 / 承傷 / 治療），累加進戰績 */
    performance?: Readonly<Record<string, BattlePerformance>>;
    /** 本場的關卡 id；勝利時記入通關紀錄（連環破，PROG-2-0215） */
    stageId?: string;
    /** 本場出陣的虎符卡片 id；戰後各自累積戰鬥經驗並可能升星（PROG-2-0573） */
    deployedTallyIds?: readonly string[];
    /** 武將 id → 戰鬥結束時的精力（已扣奧義成本）；結算以此為基準再扣戰後精力 */
    vitalityAfterBattle?: Readonly<Record<string, number>>;
    /** 武將 id → 戰鬥結束時的血量比例（0~1）；重傷扣壽命上限（戰傷減損，PROG-2-1570） */
    hpRatioAfterBattle?: Readonly<Record<string, number>>;
    /** 本場戰場撿拾累計（Stage_Salvage）；勝利或平手時戰後一次入帳（PROG-2-1571） */
    stageSalvage?: Readonly<SalvageTotals>;
    /** 英靈夢回教學戰的傳說英靈；勝利時產出初始虎符（OPEN-13），沒有時不做任何事 */
    teachingSpirit?: TeachingSpiritInput | null;
    /**
     * 守城戰（PROG-2-9425）：勝利另加民心；失敗改扣守城戰敗民心（applyDefenseDefeat），我方武將全滅再判大敗扣人口。
     * 沒有時照一般戰鬥結算。
     */
    defense?: { moraleOnVictory: number; playerGeneralsDown: boolean; defeatMoraleDelta?: number; routPopulationLossRatio?: number } | null;
    /** 本場戰場收到的單挑勝負事件（DuelOutcomeApplied）；勝方主將名聲 +15、被斬的己方主將走陣亡結算（PROG-2-9132） */
    duelOutcomes?: readonly DuelOutcomeRecord[];
    /** 本場戰場回報的「主將被擒」紀錄（PROG-2-9140）；我方被擒者交給擒獲方君主處置，沒有這個欄位時單挑被斬維持舊行為（直接陣亡） */
    generalCaptures?: readonly GeneralCaptureRecord[];
    /** 這場遭遇戰的敵將（君主）武將 id；被擒紀錄的 captorTemplateId 對不到君主時的備援 */
    encounterEnemyGeneralId?: string | null;
    /** 極速決戰（不進戰場、沒有出征帳本）：戰損與糧耗改由 BattleAftermath 常數表推估並回扣城市兵源（PROG-2-9149） */
    offBoard?: boolean;
    /** 勝利結算畫面的入帳單（使用者裁決 2026-12-22）：取代戰後獎懲的勝利預設值，斬敵將名聲一併入帳 */
    victoryGrant?: VictoryGrant | null;
    /** 本場戰鬥的識別碼；同一碼只結算一次，重複呼叫不再發任何獎勵 */
    battleClaimId?: string;
    /** 天下戰事守城戰（不是年終守城：不帶 defense、不記年終守城） */
    lordWar?: LordWarBattle;
    /** 大地圖出征「親自指揮」：勝敗套用到天下，不記通關 */
    personalSortie?: PersonalSortieBattle;
    /** 勝仗掉裝備（?gearDrop=1，畫面層判斷後帶入）；沒帶就完全不擲 */
    gearDrop?: boolean;
    /** 抓到人繳獲裝備（?prisonerGear=1，畫面層判斷後帶入） */
    prisonerGear?: boolean;
}

export interface GeneralRankPromotedPayload {
    generalId: string;
    /** 新將階 1~5；一次跨多階時每一階各發一次 */
    rank: number;
}

export interface AddGeneralsResult {
    added: GeneralConfig[];
    duplicates: GeneralConfig[];
    /** 重複抽到且啟用轉生時，每位被轉生的武將結果（GCH-05） */
    rebirths: Array<RebirthPullResult & { id: string }>;
    /** 滿轉溢出換得的結義點數（GCH-06） */
    bondPointsGained: number;
}

export interface AddGeneralsOptions {
    /** 轉蛋抽到重複同名武將時改為轉生（+1 轉）；預設關閉，俘虜招募等來源維持原行為 */
    rebirthOnDuplicate?: boolean;
    /** 轉蛋入冊：新武將寫入轉蛋旗標（忠誠鎖定 100）；已有忠誠紀錄的武將不覆寫；舊存檔無此紀錄時維持原值 */
    fromGacha?: boolean;
}

/** 季結日誌的排序優先級（PROG-2-0976）；低於戰鬥與派駐條目，不會擠掉它們 */
const SEASON_JOURNAL_PRIORITY = 50;
/** 子嗣天象一輩子只報一次，比季結日誌優先 */
const CHILD_OMEN_JOURNAL_PRIORITY = 60;

/**
 * 季結日誌的時間戳只作排序鍵（PROG-2-0976，暫定）：以「年-季序號-01」表示，
 * 讓同年較後的季排在較前面。尚未對應遊戲內實際日期。
 */
function seasonJournalTimestamp(current: GameTimeState): string {
    const year = String(current.currentYear).padStart(4, '0');
    const season = String(current.currentSeason).padStart(2, '0');
    return `${year}-${season}-01T00:00:00`;
}

export class InMemoryRosterStore implements RosterStore {
    private _generals: GeneralConfig[];
    private _version = 0;

    constructor(initial: GeneralConfig[] = []) {
        this._generals = initial.map((general) => ({ ...general }));
    }

    getAll(): GeneralConfig[] {
        return this._generals.map((general) => ({ ...general }));
    }

    replaceAll(generals: GeneralConfig[]): void {
        this._generals = generals.map((general) => ({ ...general }));
        this._version++;
    }

    version(): number {
        return this._version;
    }
}

/** 出征支援：參謀官 / 後勤官（PROG-2-0083） */
/** 主將不能出戰時的替補（PROG-2-10009） */
export interface LeadSubstitution {
    lead: GeneralConfig;
    substitute: GeneralConfig;
    /** 原主將不能出戰的原因（例：on-hall-mission） */
    reasons: readonly string[];
}

export interface SortieSupport {
    strategistUid: string | null;
    deputyUid: string | null;
}

export interface SortieSupportSummary {
    strategist: GeneralConfig | null;
    deputy: GeneralConfig | null;
    strategistBonus: StrategistBonus;
    deputyBonus: DeputyFoodBonus;
}

/** 名冊外的首戰指定主將（PROG-2-9913）：不可出戰也要能當主將；補一筆無血統的成員，只為了通過「主將必須在成員中」的檢查 */
function withCommanderMember(members: SortieMember[], commanderUid: string | null): SortieMember[] {
    if (!commanderUid || members.some((m) => m.id === commanderUid)) return members;
    return [...members, { id: commanderUid }];
}

function toSortieMember(source: GeneralConfig): SortieMember {
    // 軍師／副將的加成在戰場生效，用戰鬥值
    const g = battleView(source);
    return {
        id: g.id,
        int: g.int ?? g.stats?.int,
        pol: g.pol ?? g.stats?.pol,
        lea: g.lea ?? g.stats?.lea,
        ...(g.bloodlineId ? { bloodlineId: g.bloodlineId } : {}),
    };
}


/** 試用券招募結果：沿用 TrialTicketResult，另加上 uid 重複的拒絕原因。 */
export type HireTrialResult = Omit<TrialTicketResult, 'reason'> & { reason?: TrialTicketRejectReason | 'uid-taken' | 'underage' | 'dead' };

/** 義叔贈禮通知內容（文字由大廳以 i18n 組） */
export interface OathGiftGivenPayload {
    childId: string;
    childName: string;
    giverName: string;
    giverGender?: string;
    gift: OathGift;
}

/** 退役或去世凝練生平印記（PROG-2-1794） */
export interface ClanPrestigeChangedPayload {
    generalId: string;
    gain: number;
    prestige: number;
    tier: number;
    tierUp: boolean;
}

export interface MilestoneUpPayload {
    oldStage: MilestoneStage;
    newStage: MilestoneStage;
    lines: string[];
}

export interface ClanTierUpPayload {
    oldTier: ClanTier;
    newTier: ClanTier;
}

export interface CustomGoldFactorBornPayload {
    generalId: string;
    name: string;
    ep: number;
    factorName: string;
}

export interface LifeImprintedPayload {
    generalId: string;
    name: string;
    imprints: string[];
}

/** 單一遊戲日的傭兵結算結果：日序與本日產生的離隊事件（告別信等）。 */
export interface MercenaryDayReport {
    day: number;
    events: DepartureEvent[];
    /** 本日走到試用第 3 日的傭兵 uid（PROG-2-1771） */
    dayThreeUids: string[];
    /** 本日剛進插畫第 4 階段的傭兵 uid（PROG-2-1777） */
    trustUids: string[];
}

/** 派遣板點列派遣結果（PROG-2-1181） */
export interface DispatchClickResult {
    ok: boolean;
    reason?: DispatchStartReason | 'unknown-job' | 'no-general' | 'on-mission';
    jobName?: string;
    generalName?: string;
    /** on-mission 時幾季後有空 */
    backInSeasons?: number;
}

/** 學府修業中外界時間凍結：任何路徑呼叫 advanceSeason 都會丟這個錯（doc_spec_0524） */
export class AcademyFrozenError extends Error {
    constructor() {
        super('學府修業中，外界時間靜止');
        this.name = 'AcademyFrozenError';
    }
}

/** 第一年劇情關沒打贏就換季：任何路徑呼叫 advanceSeason 都會丟這個錯；UI 先用 seasonGateStageId 擋下 */
export class SeasonGateError extends Error {
    constructor(public readonly stageId: string) {
        super('劇情關還沒打贏，不能換季');
        this.name = 'SeasonGateError';
    }
}

/** 劇情關免扣重打：出戰者（含副將）的精力還原成戰前，結算明細一起改 */
function withVitalityRestored<R extends ReturnType<typeof settleBattle>>(settlement: R, before: readonly GeneralConfig[]): R {
    const vitalityOf = new Map(before.map((g) => [g.id, (g as { vitality?: number }).vitality]));
    return {
        ...settlement,
        roster: settlement.roster.map((g) => (vitalityOf.has(g.id) ? { ...g, vitality: vitalityOf.get(g.id) } : g)),
        entries: settlement.entries.map((e) => ({ ...e, vitalityAfter: e.vitalityBefore })),
    };
}

/** 抽卡重複卡的預設入帳（見 GameSession.reserveDuplicateCards） */
export interface DuplicateReservation {
    /** 入帳前的升星進度與轉數（彈窗與提示照原樣顯示） */
    /** 不在這筆裡回 undefined */
    progressOf(id: string): { stars: number; cards: number; need: number } | null | undefined;
    rebirthCountOf(id: string): number | undefined;
    revert(): void;
}

const MAX_WAR_SEASONS = lordBrainRules.exec.maxWarSeasons;

/** 合法成品品項 id 集合（讀檔修復用，PROG-2-10949）。 */
const KNOWN_PRODUCT_ITEM_IDS: ReadonlySet<string> = knownProductItemIds(DEFAULT_LIFE_GOODS);

type NamableChild = { motherId?: string; fatherId?: string; namedByPlayer?: boolean; pregnancySeasonsLeft?: number };

/** 比對用：去掉存檔時間戳後的 JSON */
function stableSnapshotJson(snapshot: PlayerSaveSnapshot): string {
    return JSON.stringify({ ...snapshot, savedAt: undefined });
}

export class GameSession implements AcademyRecordPort {
    /** 掛上 AdultGate 的實際年齡來源（欄位初始化即執行） */
    private readonly _adultGateHook = setActualAgeSource((id) => this.actualAgeOf(id));
    private readonly _householdGateHook = setHouseholdAdultSource(() => this.isAdultHousehold());
    private readonly _firstYearSkipHook = setFirstYearLineSkipSource(() => this.isCivilianYear());
    private readonly _firstYearSaveHook = setFirstYearSaveSource(() => this.isReworkSave());
    private readonly _abductedHook = setAbductedSource(() => this.openingAbductedId());

    private _clock = new GameClock();
    /** 單場戰報快照（PROG-2-0951）：只保留最近一場，記憶體內，不寫入存檔 */
    private _battleSerial = 0;
    /** 最近結算過的戰鬥識別碼：擋同一場重複入帳；跟結算一起進存檔，讓中途暫存不能把打完的場再接回來 */
    private _lastBattleClaimId: string | null = null;
    /** 存檔標記 firstYearRework：認出一次就記住，六少年畢業、名冊變了也不掉回舊流程 */
    private _firstYearRework = false;
    private _lastBattleSnapshots: BattleSnapshot[] = [];
    /** 動態關係表（KIN-10）：目前只在記憶體中，存檔欄位另卡接線 */
    public readonly dynamicRelations = new DynamicRelationBook();
    /** 武將心智（PROG-2-9146）：記憶、心情、台詞；大廳任務、戰後、換季結算點只呼叫 record／onTaskSettled／onSeasonSettle，隨存檔保存 */
    public readonly mind: IGeneralMindService = new OfflineGeneralMindService();
    /** 友誼行為結算（PROG-2-9954）：權重表由 ServiceLoader 載入後 setFriendshipWeights；各功能掛點呼叫 applyFriendshipAction，結果以 FriendshipActionApplied 事件對外 */
    private readonly _friendshipActions = new FriendshipActionEngine(() => FriendshipService.getInstance());
    /** 關係組合事件一次性紀錄（KIN-08，PROG-2-1412）：同季同對只播一次，隨存檔保存 */
    public readonly relationEvents = new RelationEventLedger();
    /** NPC 記憶擁有者 id 與 NPC_Memory read model（NPC-09）：新局由種子決定，讀檔缺欄位時補產 */
    private _npcPlayerId: string | null = null;
    private _npcMemory: NpcMemoryRecord | null = null;
    /** 地點偶遇（PROG-2-10822）：每季每地點次數與待選狀態，隨存檔保存 */
    private _lifeEncounter: LifeEncounterModel = new LifeEncounterModel(LIFE_ENCOUNTER_DATA);
    /** 街上一起練的每日上限與冷卻（PROG-2-12271），隨存檔保存 */
    private _lifePractice: LifePracticeJoinState = emptyPracticeJoinState();
    /** 街頭奇遇狀態（PROG-2-12369）：本季計數／冷卻／婉拒／保底旗標，隨存檔保存（選填欄位） */
    private _streetEncounter: StreetEncounterState = createStreetEncounterState();
    /** 離線互動的高權重限流（F-1 第 3 點）：同一登入窗內每位武將只排一則高權重互動；本次不寫入存檔 */
    private readonly _npcInteractionLimiter = new NpcInteractionLimiter();
    /** 七天歷程進度（RET-12）：首次登入日與已觸發的觸發點；寫入存檔 */
    private _sevenDayJourney: SevenDayJourneyState = createSevenDayJourneyState();
    public get sevenDayJourney(): SevenDayJourneyState {
        return { firstLoginDay: this._sevenDayJourney.firstLoginDay, firedIds: [...this._sevenDayJourney.firedIds] };
    }
    /** 目前 NPC_Memory read model（唯讀；寫入由之後的 NPC 對話線負責） */
    public get npcMemory(): Readonly<NpcMemoryRecord> | null {
        return this._npcMemory;
    }
    private _roster: RosterStore = new InMemoryRosterStore();
    /** 名冊唯讀快照（依名冊版本號失效）：大廳每 5 秒重算出場與自薦時會查上萬次心情，不能每次深拷貝整份名冊 */
    private _rosterReadCache: { store: RosterStore; version: number; list: readonly GeneralConfig[] } | null = null;
    private _save: SessionSaveService | null = null;
    private _events: SessionEventEmitter | null = null;
    private _lifecycle: SeasonLifecycle | null = null;
    private _seeded: SeededRandom;
    private _random: RandomSource = () => this._seeded.next();
    /** 主動指令造成的死亡事件；下一次季結時併入 aging 事件交給季結結算（不寫入存檔，見 PROG-2-0221） */
    private _pendingLifespanEvents: AgingEvent[] = [];
    /** 本年度累積的老化事件（年末產出年報後清空，不存檔；年中讀檔時從 0 起算） */
    private _yearAgingEvents: AgingEvent[] = [];
    /** 本季第一次主動扣壽命前的名冊；季結時當作陣亡虎符結算的「之前」基準，結算後清掉（不存檔） */
    private _preLifespanRoster: GeneralConfig[] | null = null;
    /** 共用入口保持同一函式身分，讀檔恢復游標後既有服務會立即使用新狀態。 */
    public readonly randomSource: RandomSource = () => this._random();

    private _autoSave = true;
    private _nurture: NurtureStatePort | null = null;
    private _factorDictionary: FactorDictionary | undefined;
    private _baseFactorDictionary: FactorDictionary | undefined;
    /** 玩家自創的因子定義（G4 §E #2）；隨存檔保存，併進 _factorDictionary */
    private _customFactors: FactorDefinition[] = [];
    private _deck: string[] = [];
    private _leadGeneralId: string | null = null;
    /** 城市經驗「上課」已記的堂數（只在記憶體、不進存檔）；鍵＝子嗣|已完成回合；修業紀錄清空（結業／放棄）時清掉 */
    private readonly _academyLessonsCounted = new Set<string>();
    /** 目前要打的關卡（只在記憶體）；新流程劇情關時六少年特許出戰 */
    private _storyStage: { firstYearStory?: boolean; storyMustFight?: boolean; storyLeadId?: string } | null = null;
    /** 出征支援（參謀官 / 後勤官）；暫定只存在本次遊玩，不寫存檔 */
    private _sortieSupport: SortieSupport = { strategistUid: null, deputyUid: null };
    /** 編制預設（DEP-14）：主將 id → 參謀官 / 後勤官，會寫入存檔 */
    private _sortiePresets: Record<string, SortiePresetEntry> = {};
    /** 趕路倒數（OPEN-11）；目前未存檔，讀檔後為 null。 */
    private _countdown: CountdownState | null = null;
    /** 回合制趕路（PROG-2-0475）：每季遞減，歸零即到達並清除；存檔欄位 travelCountdown。 */
    private _travel: TravelCountdown | null = null;
    private _discoveryLevel = 1;
    private _discoveryExp = 0;
    private _inventory: PlayerInventory = { ...STARTER_INVENTORY };
    private _oracleCount = 0;
    private _onboarding: OnboardingState = { ...FRESH_ONBOARDING };
    /** 上一屆學府結業摘要（屆次傳承用）；存檔欄位 lastAcademyGraduate，舊存檔沒有視為 null */
    private _lastAcademyGraduate: AcademyLastGraduate | null = null;
    /** 首年目標清單進度；存檔欄位 year1Goals（PROG-2-10062），舊存檔沒有此欄位視為全空 */
    private _year1Goals: Year1GoalsState = createEmptyYear1GoalsState();
    /** 看其他道場：今日各道場已拜訪次數（存檔欄位 dojoVisits；舊存檔沒有視為空） */
    private _dojoVisits: Record<string, number> = {};
    /** 拜訪次數所屬的季（totalSeasonsElapsed）；不是本季就視為沒有拜訪，達到「一季一清」 */
    private _dojoVisitSeason = -1;
    /** 今天三件事小卡（PROG-2-10752）；存檔欄位 todayThree，舊存檔視為未解鎖 */
    private _todayThree: TodayThreeState = createEmptyTodayThreeState();
    /** 納配偶時內部會呼叫 enrollGenerals，那不算「招募」 */
    private _enrollingSpouse = false;
    /** 開場信件已讀狀態；存檔欄位 openingLetter（PROG-2-1304） */
    private _openingLetter: OpeningLetterState = { ...FRESH_OPENING_LETTER };
    /** 結義點數（轉蛋滿轉溢出獲得，傭兵轉永久用）；存檔欄位 bondPoints */
    private _bondPoints = 0;
    /** NPC 好友教官清單（MENT-14 MVP）；由 ServiceLoader 從資料表載入 */
    private _npcFriendMentors: NpcFriendMentor[] = [];
    /** 好友借用紀錄（MENT-14）；目前只存在記憶體，尚未寫入存檔 */
    private _borrowLedger: BorrowLedger = { records: [] };
    /** 戰魂碎片帳本（以亡者 uid 為鍵）；超齡死亡時產生，寄宿後消耗（SAME-08，PROG-2-1056） */
    private _soulFragments: SoulFragmentLedger = emptySoulFragmentLedger();
    /** 門第階級，只升不降（G4 §F-1） */
    private _clanTier: ClanTier = 0;
    private _milestoneStage: MilestoneStage = 1;
    private _expertView = false;
    private _marriageProposal: MarriageProposal | null = null;
    /** 季報紀要信箱（首年前幾季併進信箱的純資訊報表，PROG-2-10068） */
    private _seasonDigest: SeasonDigestNote[] = [];
    private _familySynergy: FamilySynergyLedger = emptyFamilySynergyLedger();
    private _pedigreeProbes: string[] = [];
    private _hiddenLineageProbes: string[] = [];
    private _statProbes: string[] = [];
    private _clanTradition: ClanTradition | null = null;
    private _clanHall: string | null = null;
    /** 已通關的關卡 id（連環破，PROG-2-0215） */
    private _clearedStageIds: string[] = [];
    /** 收藏武將 id（HALL-07 收藏權重，PROG-2-0453） */
    private _favoriteGeneralIds: string[] = [];
    /** 大廳任務指派：任務 id → 指派武將 id（HALL-07 已派任務權重，PROG-2-0453） */
    private _hallAssignments: Record<string, string> = {};
    /** 大廳武將點位的目前狀態（HALL-07，不存檔：讀檔後重新抽） */
    private _hallSpotState: HallSpotState = EMPTY_HALL_SPOT_STATE;
    /** 武將 id → 虎符忠誠度狀態（TRP-09） */
    private _tallyLoyalty: Record<string, TallyLoyaltyState> = {};
    /** 欠薪送禮紀錄：武將 id → 最後收禮的季（PROG-2-10998） */
    private _payrollGiftLog: PayrollGiftLog = {};
    /** 虎符持有關係（TRP-08）：虎符 uid → 持有武將 id（null 為君主） */
    private _tallyHoldings: TallyHoldings = createTallyHoldings([]);
    /** 虎符卡資料（uid → 卡）；陣亡產出的卡會登記到這裡 */
    private _tallyCards: Record<string, TigerTallyCard> = {};
    /** 統一物件庫列（DS-08 canonical，PROG-2-1021）；過渡期虎符寫入後同步重算 TALLY 列 */
    private _inventoryRecords: InventoryRecord[] = [];
    /** 最近一次登入切日時被回收的限時道具列（PROG-2-1364）；供 UI 顯示 UI_ITEM_EXPIRE */
    private _lastExpiredInventory: InventoryRecord[] = [];
    /** 女性武將來源（uid → 來源，FEM-01）；戰俘女將歸入名冊時寫入（PROG-2-0245） */
    /** 官職狀態（OFC-03）：階位、經驗與解鎖歷史；存檔為扁平欄位 officerState */
    private _officerState: OfficerState = initialOfficerState();
    /** 高階官職試用（OFC-12）：只影響有效階位，不覆寫正式官職 */
    private _officerTrial: OfficerTrial | null = null;
    /** 世界沙盤標記所在的領地 id（OFC-06 / PROG-2-0965）；每領地最多一個，數量上限由官職階段決定 */
    private _sandtableMarkerTerritories: readonly string[] = [];
    /** 世界沙盤解鎖歷史（HALL-08）：只增不減，天下重組後不倒退 */
    private _sandtableUnlockHistory: SandtableStageId[] = [];
    /** 英靈夢回教學戰的初始虎符（OPEN-13）：只寫一次，之後的教學戰完成不覆蓋 */
    private _startingTalisman: StartingSpiritTalisman | null = null;
    /** 抽卡待補教官卡日誌（PROG-2-1004）：與扣款、入冊同批存檔 */
    private _gachaMentorJournal: GachaMentorJournalEntry[] = [];
    /** 大廳任務 AI 委任紀錄（PROG-2-1006） */
    private _hallAssignLog: HallAutoAssignRecord[] = [];
    private _femaleSources: Record<string, FemaleSource> = {};
    /** 轉蛋各池保底計數（PROG-2-0337）；由轉蛋服務寫入，存檔時一併保存 */
    private _gachaPity: GachaPityBook = {};
    private _femaleSystem: FemaleSystemState = normalizeFemaleSystemState(undefined);
    /** 轉蛋錢包（PROG-2-0338）；null 代表存檔沒有，讀舊 localStorage 或用預設 */
    private _gachaWallet: GachaWalletSave | null = null;
    /** 轉蛋資料（保底、錢包）的版本號：每次被改動就加一；轉蛋服務靠它得知自己的快取過期（PROG-2-0608） */
    private _gachaRevision = 0;
    /** Legacy_Count（RET-07）：玩家層級的跨世代成就次數 */
    private _legacyCount = 0;
    /** 已傳道過的名將 id（MENT-15 一生一次） */
    private _legendaryMentoringUsedIds: string[] = [];
    /** 已與主角初見過的武將 id（初見台詞每人一生一次，PROG-2-11305）；舊檔缺值為空 */
    private _firstMeetGeneralIds: string[] = [];
    /** 物品庫存 base 的持久化中繼資料（定期發放高水位、取得與消耗帳本，PROG-2-9203）；舊檔缺值為空 */
    private _itemMeta: ItemMeta = emptyItemMeta();
    /** 共通 API 入口（PROG-2-9203）：季結的入學令發放走 item.settlePeriodic；沒綁（純邏輯測試）就不發 */
    private _itemApi: IApiClient | null = null;
    /** 獎勵 base 的持久化狀態（亂數會話、保底計數、發放紀錄，PROG-2-9205）；舊檔缺值為空 */
    private _rewardMeta: RewardMeta = emptyRewardMeta();
    /** 歷年榮譽牆存檔切片（honorWallRecords／currentYearSnapshot）；舊檔缺值為空 */
    private _honorWall: HonorWallSaveSlice = migrateHonorWallSaveSlice(null);
    /** 任務 base 狀態（PROG-2-9209）：實例、步驟、閘門、暫離、結算紀錄隨存檔 questState 保存 */
    private _questState: QuestStateV1 = emptyQuestState();
    /** 收藏／圖鑑權威狀態（COL；童言圖鑑等）：隨存檔 collectionState 保存，空狀態不寫，舊檔缺值為空 */
    private _collectionState: CollectionStateV1 = EMPTY_COLLECTION_STATE;
    /** 劇情 base 中繼資料（PROG-2-9208） */
    private _storyMeta: StoryMeta = emptyStoryMeta();
    /** 共通 API 入口（PROG-2-9205）：戰後里程碑獎勵走 reward.claim；沒綁（純邏輯測試）就退回不發 */
    private _rewardApi: IApiClient | null = null;
    /** 結緣成功的本機端紀錄（BRD-12）；隨既有玩家存檔保存（PROG-2-1146） */
    private _breedingBirthRecords: BreedingBirthRecord[] = [];
    /** 一次性季事件資料表；總開關在資料檔，預設關 */
    private _seasonStoryTable = seasonStoryData as SeasonStoryTable;
    public setSeasonStoryEvents(table: SeasonStoryTable): void {
        this._seasonStoryTable = table;
    }

    /** 「託付孩子旁聽回來」六張季劇情卡的資料表；總開關在資料檔（enabled，預設關） */
    private _childAuditStoryTable = childAuditStoryData as ChildAuditStoryTable;
    public setChildAuditStory(table: ChildAuditStoryTable): void {
        this._childAuditStoryTable = table;
    }

    /** 孩子換樣子小劇情的資料表；總開關在資料檔（enabled，預設關） */
    private _childLookStoryTable = childLookStoryData as ChildLookStoryTable;
    public setChildLookStory(table: ChildLookStoryTable): void {
        this._childLookStoryTable = table;
    }

    /** 同季沒有別張沒看過的卡才出換樣子卡；被擠掉的下一季再出 */
    private _withChildLookCard(cards: SeasonStoryCard[], year: number, season: number): SeasonStoryCard[] {
        const seen = (id: string): boolean => Boolean(this._storyMeta.seen[seasonStoryId(id)]);
        if (cards.some((card) => !seen(card.id))) return cards;
        const look = pickChildLookStory(this._childLookStoryTable, year, season, this._roster.getAll(), seen);
        return look ? [...cards, look] : cards;
    }

    /** 本季還沒看過的一次性季事件小卡（進大廳時補出）；離世、退隱、被擒的武將不算在名冊 */
    public pendingSeasonStories(): SeasonStoryCard[] {
        const { currentYear, currentSeason } = this.gameTime;
        const cards: SeasonStoryCard[] = this._seasonStoriesAt(currentYear, currentSeason);
        // 冬夜襲打贏後的祖茂託孤：不限季節，看過才收
        if (this.isReworkSave() && this._clearedStageIds.includes(FIRST_YEAR_WINTER_RAID_ID)) cards.push(FIRST_YEAR_ZUMAO_CARD);
        const pending = this._withChildLookCard(cards.filter((card) => !this._storyMeta.seen[seasonStoryId(card.id)]), currentYear, currentSeason);
        // 旁聽卡：同季已有沒看過的別張劇情卡就讓位，不搶；看過的不算
        if (pending.length === 0) {
            const audit = pickChildAuditStory(this._childAuditStoryTable, currentYear, currentSeason, this._roster.getAll(), this._academyRecord?.committed.childId ?? null);
            if (audit && !this._storyMeta.seen[seasonStoryId(audit.id)]) pending.push(audit);
        }
        return [...this._openingStoryCards(currentYear, currentSeason), ...pending];
    }

    /**
     * 歲末託付：打贏冬夜襲、祖茂卡看過、家族登記沒有這個孩子 → 入冊（舊進度讀檔後也走這裡補給）。
     * 以家族登記判斷，孩子日後離隊也不重給。回剛入冊的孩子名字，沒有回 null；存檔由呼叫端做。
     */
    public enrollEntrustedChild(names: { male: string; female: string }): string | null {
        const id = FIRST_YEAR_ENTRUSTED_CHILD.id;
        if (!this._clearedStageIds.includes(FIRST_YEAR_WINTER_RAID_ID)) return null;
        if (!this._storyMeta.seen[seasonStoryId(FIRST_YEAR_ZUMAO_CARD.id)]) return null;
        if (this._family.get(id) || this._roster.getAll().some((g) => g.id === id)) return null;
        const config = { ...getStarterSeedlingConfig(), childId: id };
        const now = this._clock.state.totalSeasonsElapsed;
        // 不給名冊：幼苗產生器才不會拿少年當父親
        const seedling = buildStarterSeedling([], { config, random: this._random, birthSeason: now - config.age * 4 });
        const child = { ...seedling, name: seedling.gender === '女' ? names.female : names.male, parentsSummary: FIRST_YEAR_ENTRUSTED_CHILD.parentsSummary };
        this._roster.replaceAll(normalizeRosterRoles([...this._roster.getAll(), child]));
        this._family.seedStarterSeedling(id, [], now);
        this._childLedger = seedChildFavor(this._childLedger, id, config.initialFavor);
        this._emit(GAME_SESSION_EVENTS.RosterChanged, this.roster);
        return child.name;
    }

    private _seasonStoriesAt(year: number, season: number): SeasonStoryCard[] {
        return pickSeasonStoryEvents(this._seasonStoryTable, year, season,
            new Set(this._roster.getAll().filter((g) => !this._isLeadGone(g.id)).map((g) => g.id)),
            () => this._closestAdultFriend());
    }

    /** 季事件的「交情最高的那位」：在名冊、在世、成年；帶隊主將是「你」本人不算。未成年一律不挑 */
    private _closestAdultFriend(): SeasonStoryFriend | null {
        const friendship = FriendshipService.getInstance();
        const best = this._roster.getAll()
            .filter((g) => g.id !== this._leadGeneralId && !this._isLeadGone(g.id) && this.isAdultGeneral(g.id))
            .sort((a, b) => friendship.get(b.id) - friendship.get(a.id))[0];
        return best ? { id: best.id, name: best.name ?? best.id, female: best.gender === '女' || best.gender === 'female' } : null;
    }

    /** 親子好感、天賦小名碎片、同窗好友旗標（PROG-2-10058）；存於 bloodlineChildLedger，舊存檔缺欄位視為空帳本 */
    private _childLedger: BloodlineChildLedgerState = emptyChildLedger();
    private _findInquiries: { season: number; ids: string[] } = { season: -1, ids: [] };
    /** 新手樂趣四功能（FUN-01～04，PROG-2-10177）去重與輪替狀態；空狀態不寫，舊存檔缺欄位視為空 */
    private _funState: FunState = emptyFunState();
    /** 結義系統參數（oath-config.json，PROG-2-10207）：好感門檻、名酒路線（Q42 可調）、離隊留念分級；未載入用預設 */
    private _oathConfig: OathConfig = DEFAULT_OATH_CONFIG;
    /** 桃園結義盟約與割袍斷義狀態（PROG-2-10207）；空狀態不寫存檔 */
    private _swornState: SwornState = emptySwornState();
    /** 離隊留念禮物：換日結算時排入，隨後以 reward.claim 入帳（失敗只記警告） */
    private _pendingPartingClaims: PartingGiftClaim[] = [];
    /** 親子談話話題表（PROG-2-10070，延後載入） */
    private _childTalkCfg: ChildTalkConfig | null = null;
    /** 血統成長事件（PROG-2-10059）：已觸發紀錄與歲末排出的待決佇列，隨存檔 bloodlineGrowthEvents 保存；事件表首次用到才載入 */
    private _bloodlineEventState: BloodlineEventState = emptyBloodlineEventState();
    private _bloodlinePending: PendingBloodlineEvent[] = [];
    private _bloodlineTable: BloodlineEventTable | null = null;
    /** 世家系統解鎖旗標（PM 暫定）：第一位子嗣誕生時寫入；舊檔以出生紀錄推導。 */
    private _familySystemUnlockedFlag = false;
    /** 結緣媒人首次紅娘叩門完成旗標（PROG-2-9613）：開場教學後首次換季完成後寫入，讀檔不重複 */
    private _matchmakerFirstVisitDone = false;
    /** 阿米敗戰小教學狀態（PROG-2-10322）：首敗跳一次、附一次免費重打；走存檔不寫 localStorage */
    private _amiTutor: AmiTutorSave = { ...EMPTY_AMI_TUTOR_SAVE };
    /** 新玩家開場進行中的幕 id（PROG-2-1371）；開場結束為 null */
    private _postLoadHook: (() => void | Promise<void>) | null = null;
    private _openingPhase: string | null = null;
    /** 開場商業序列的回應紀錄（OPEN-12）；存檔欄位 openingOffers */
    private _openingOffers: OpeningOfferState = { ...FRESH_OPENING_OFFER_STATE };
    /** 已處理的最大登入日（YYYY-MM-DD，高水位）；從未記過為 null。舊稱「免費入學令已發放日」，入學令每日發放已於 PROG-2-9206 退場，欄位沿用以相容舊存檔 */
    private _enrollGrantDay: string | null = null;
    // ---- 道具取得來源紀錄（ITM-05，PROG-2-1383）：與數量分開存放，隨 lifespanSaveFields 存檔 ----
    private _itemAcquisitionLog: ItemAcquisitionRecord[] = [];

    /** 道具取得來源紀錄（唯讀副本）；沒有紀錄為空陣列。 */
    public get itemAcquisitionLog(): ItemAcquisitionRecord[] {
        return this._itemAcquisitionLog.slice();
    }

    /** 依道具與來源查詢取得紀錄（ITM-05）。 */
    public queryItemAcquisitions(query: ItemAcquisitionQuery = {}): ItemAcquisitionRecord[] {
        return queryAcquisitions(this._itemAcquisitionLog, query);
    }
    /** 玩家連勝／連敗計數（AIS-11 E-8）：敵方自適應縮放用；讀檔缺值為 0 */
    private _aiAdaptiveStreak: AiAdaptiveStreak = { ...EMPTY_AI_ADAPTIVE_STREAK };
    /** 祠堂軍功聲望（與 ClanTier 血統階層雙軌並存） */
    private _clanPrestige = 0;
    private _infusionRecords: InfusionRecord[] = [];
    private _salaryLedger: SalaryLedger = createSalaryLedger();
    /** 赤字安全閥跨季狀態（PROG-2-10985）：存檔欄位 grainDelist，舊檔缺欄為新狀態 */
    private _grainDelist: GrainDelistState = createGrainDelistState();
    /** 府庫（金＝國家府庫黃金）；null 表示尚未建立（新局或舊存檔），下一次季末發薪時補足 startingSeasons 季薪水 */
    private _economy: EconomySaveSlice | null = null;
    /** 掛單表（生活經濟落差表第 5／6 項，PROG-2-10883）：季末自動掛單寫入、market.list.* 命令讀寫；存檔欄位 marketListings，舊檔缺欄為空表 */
    private _marketListings: MarketListing[] = [];
    /** 武將成品庫存（PROG-2-10901）：generalId → itemId → 數量；季末自動掛單的庫存來源，存檔欄位 generalProductStock，舊檔缺欄為空 */
    private _generalProductStock: GeneralProductStock = {};

    /** 上次武將每季成品入庫的季（PROG-2-10902）：同一季只入庫一次；存檔欄位 generalSeasonProductSeason，舊檔缺欄為 null */
    private _generalSeasonProductSeason: number | null = null;
    private _marketHostCache: MarketHost | null = null;
    /** 生活圈市場 tick 讀取府庫／錢包快照；null 表示尚未開季發薪（市場暫不成交）。 */
    public get economySlice(): EconomySaveSlice | null { return this._economy; }
    /** 生活圈市場 tick 寫回府庫、錢包、掛單與成交紀錄。 */
    public commitEconomySlice(next: EconomySaveSlice): void { this._economy = next; }
    /** 看板上超過單季可成交量的玩家掛單拆成多筆，分季賣完。 */
    public splitBoardPlayerLots(): void {
        this._marketListings = splitPlayerLots(this._marketListings, parseNpcMarketBuyParams(npcMarketBuyData));
    }
    /** 市場時段成交的看板掛單標成交，避免同一筆貨再賣一次。 */
    public settleBoardListings(sales: readonly { listingId: string; buyerId: string; season: number }[]): void {
        if (sales.length === 0) return;
        const sold = new Map(sales.map((sale) => [sale.listingId, sale]));
        this._marketListings = this._marketListings.map((listing) => {
            const sale = sold.get(listing.id);
            return sale && listing.settledAt === null ? { ...listing, buyerId: sale.buyerId, settledAt: sale.season } : listing;
        });
    }
    private _extremeTask: ExtremeTaskState = createExtremeTaskState();
    private _pendingSceneGambit: PendingSceneGambit | null = null;
    /** 祠堂每日供奉最後領取日（UTC+8，YYYY-MM-DD）；從未領為 null（PROG-2-1915） */
    private _shrineOfferingDay: string | null = null;

    /** 食肆／茶館當季次數與心情（存檔欄位 lifeStreetDay） */
    private _lifeStreetDay: LifeStreetDaySave = emptyLifeStreetDay();
    /** 本季每位武將的好感淨增加（存檔欄位 friendshipSeason）；友誼與情意合併算 */
    private _friendshipSeason: SeasonFriendshipNet = emptySeasonFriendshipNet();
    /** 本季已提示過「已滿」的人（只在記憶體：同一季同一人不重複跳） */
    private _seasonFullNoticed = new Set<string>();

    private _allowSeasonFriendship(generalId: string, delta: number, reason: string): number {
        if (SEASON_CAP_EXEMPT_REASONS.includes(reason)) return delta;
        const out = allowedSeasonDelta(this._friendshipSeason, this._clock.state.totalSeasonsElapsed, generalId, delta);
        if (out.capped) this._noticeSeasonFull(generalId);
        return out.delta;
    }

    private _recordSeasonFriendship(generalId: string, actual: number, reason: string): void {
        if (SEASON_CAP_EXEMPT_REASONS.includes(reason)) return;
        this._friendshipSeason = recordSeasonDelta(this._friendshipSeason, this._clock.state.totalSeasonsElapsed, generalId, actual);
    }

    /** 送禮好感的其他入口（學府相遇、夫妻好感）也吃每季上限；回傳實際變動量 */
    private _addSeasonalGiftAffection(generalId: string, delta: number, reason: string): number {
        const before = this._femaleSystem.giftAffection[generalId] ?? 0;
        this._femaleSystem = giftToFemale(this._femaleSystem, generalId, this._allowSeasonFriendship(generalId, delta, reason));
        const actual = (this._femaleSystem.giftAffection[generalId] ?? 0) - before;
        this._recordSeasonFriendship(generalId, actual, reason);
        return actual;
    }

    private _noticeSeasonFull(generalId: string): void {
        const key = `${this._clock.state.totalSeasonsElapsed}|${generalId}`;
        if (this._seasonFullNoticed.has(key)) return;
        this._seasonFullNoticed.add(key);
        this._emit(GAME_SESSION_EVENTS.SeasonFriendshipFull, { generalId });
    }

    /** 本季好感帳（全部來源合計）；要把交情先夾住再入帳的呼叫端用這個 */
    public seasonFriendshipLedger(): SeasonFriendshipLedger {
        return {
            gainedThisSeason: (id) => seasonNetOf(this._friendshipSeason, this._clock.state.totalSeasonsElapsed, id),
            allowedGain: (id, delta) => this._allowSeasonFriendship(id, delta, 'ledger'),
            record: () => undefined,
        };
    }

    /** 本季還能加多少好感 */
    public seasonFriendshipRoom(generalId: string): number {
        return seasonGainRoom(this._friendshipSeason, this._clock.state.totalSeasonsElapsed, generalId);
    }

    /** 送作品前的預覽：想加多少、實際會加多少（0＝本季已滿，不扣禮物）；送不出去的作品回 null */
    public giftSeasonPreview(generalId: string, workUid: string): { wanted: number; willAdd: number } | null {
        const work = this._lifeWorks.work(workUid);
        if (!work || work.heirloom) return null;
        const skills = work.makers.map((m) => m.skillId);
        if (giftTagsOfSkills(skills).includes(WINE_GIFT_TAG) && this.wineRefusal(generalId)) return null;
        const wanted = this._giftWorkTotal(generalId, work).delta;
        return { wanted, willAdd: Math.min(wanted, this.seasonFriendshipRoom(generalId)) };
    }

    private _giftWorkTotal(generalId: string, work: NonNullable<ReturnType<GameSession['_lifeWorks']['work']>>): { result: ReturnType<typeof giftWorkDelta>; renew: number; delta: number } {
        const makerSkills = work.makers.map((m) => m.skillId);
        const result = giftWorkDelta(work.quality, giftTagsOfSkills(makerSkills), giftTasteOf(generalId, makerSkills));
        // 打工特技「巧手翻新」：同一收禮人每季只加一次；用互動明細推（加成過的那筆記 success），不另存欄位。
        // 查不到對象（記不了明細）就不加，否則擋不住重複
        const season = this._clock.state.totalSeasonsElapsed;
        const renew = this._lordBondKey(generalId) !== null
            && this.lordBondRecent(generalId, 1, (r) => r.kind === 'gift' && r.result === 'success' && r.season === season).length === 0
            ? renewGiftBonus(work.makers) : 0;
        return { result, renew, delta: result.delta + renew };
    }

    public lifeStreetDay(season: number): LifeStreetDaySave {
        return lifeStreetDayOf(this._lifeStreetDay, season);
    }

    /** 記一次來店（扣款的呼叫端負責壓住存檔，讓錢和次數寫在同一筆） */
    public recordLifeStreetVisit(season: number, id: string, venue: string, count: number, moodDelta = 0): void {
        this._lifeStreetDay = withStreetVisit(this._lifeStreetDay, season, id, venue, count, moodDelta);
        if (this._autoSave && this._save) this._saveQuietly();
    }
    /** 極速決戰每日次數與天下征鋒 Boss 關勝利紀錄（PROG-2-9709） */
    private _quickResolve: QuickResolveState = emptyQuickResolveState();
    private _seasonPass: SeasonPassState = createSeasonPassState();
    /** 進行中的學府修業紀錄（PROG-2-9189）；有值且未結業時外界時間凍結 */
    private _academyRecord: PersistedAcademyRecord | null = null;
    /** 已套用到結緣好感的外出相遇冪等鍵（PROG-2-11561）；同一筆寫入重入時不再加分 */
    private _outingBondAppliedKeys = new Set<string>();
    private _skillApi: IApiClient | null = null;
    private _skillService: SkillService | null = null;
    private _skillHost: SkillHost | null = null;
    private _skillAuthority: SkillLearnAuthority | null = null;
    private _military: MilitaryReserve = { ...STARTER_MILITARY };
    private _prison: PrisonState<GeneralConfig> = createPrisonState<GeneralConfig>();
    /** 來投時依 uid 查回的武將配置（generals.json）；大廳載入後由 setGeneralTemplates 注入 */
    private _generalTemplates: readonly GeneralConfig[] = [];

    /** 武將成年版史實資料（少年名將結業還原用，PROG-2-9194） */
    /** 已從學府結業的舊存檔武將補算血量（不加存檔欄位） */
    private _settleAcademyVitals(): void {
        const roster = this._roster?.getAll() ?? [];
        const next = roster.map((g) => settleAcademyVitals(g, this.adultTemplateOf(g.id)));
        if (next.some((g, i) => g !== roster[i])) this._roster.replaceAll(next);
    }

    public adultTemplateOf(generalId: string): GeneralConfig | undefined {
        return this._generalTemplates.find((general) => general.id === generalId);
    }
    /** 名聲（暫定：存於 resources.fame） */
    private _fame = 0;
    /** 點數（溢出轉化積分，MENT-07）；存於 resources.scorePoints */
    private _scorePoints = 0;
    /** 自動培育券數（NUR-14）；存於 resources.autoNurtureTickets */
    private _autoNurtureTickets = 0;
    /** 主線第一次通過培育季後為 true（解鎖自動培育）；存於 resources.mainlineNurtureClearedOnce */
    private _mainlineNurtureClearedOnce = false;
    /** 第一次打贏戰鬥後為 true（新手開場第四幕觸發）；舊檔依既有通關紀錄推算，存於 resources.firstBattleCleared */
    private _firstBattleCleared = false;
    /** 第一次完成戰鬥的連線券已入帳（PROG-2-12389）；選填存檔欄位，舊檔缺欄位視為 false，進大廳會補發一次（冪等鍵保證不重複） */
    private _firstBattleTicketGranted = false;
    /** 最近一次打完年終守城的年份（PROG-2-9426）；沒打過為 0，存於 resources.yearEndDefenseYear */
    private _yearEndDefenseYear = 0;
    /** 最近一次年終守城的結果，給年報用（PROG-2-9431）；存於 resources.yearEndDefenseResult */
    private _yearEndDefenseResult: YearEndDefenseResult | null = null;
    /** 新手開場第四幕（紅顏登場）已展示過；舊檔已有通關紀錄者視為看過，不補彈。存於 resources.openingRedFaceShown */
    private _openingRedFaceShown = false;
    /** 新玩家「去教官池抽教官」引導已結束（玩家第一次擁有教官後記下，PROG-2-9160）；存於 resources.mentorGuideDone */
    private _mentorGuideDone = false;
    /** 晉升縣府佐官「培育入學要帶教官，先去抽教官」提示已跳過（PROG-2-9167）；存於 resources.mentorUnlockPromptShown，舊存檔缺欄位視為未跳過 */
    private _mentorUnlockPromptShown = false;
    /** 年終頒獎典禮已完整看過（PROG-2-10046）；第 2 次起才顯示跳過鈕。存於 resources.yearEndCeremonySeen，舊存檔缺欄位視為沒看過 */
    private _yearEndCeremonySeen = false;
    /** 本年家族銀兩入帳合計（典禮分數的「年收入」）；典禮結算時取走並歸零，存於 resources.yearSilverIncome（PROG-2-10050） */
    private _yearSilverIncome = 0;
    /** 上一次典禮的玩家榜單分數（黑馬獎比較基準）；存於 resources.lastCeremonyScore */
    private _lastCeremonyScore: LastCeremonyScore | null = null;
    /** 內政本季紀錄：同季只能選一項 */
    private _domesticLog: DomesticSeasonLog = { ...EMPTY_DOMESTIC_LOG };
    /** 治理事件（PROG-2-1773）：只在發生那一季有效 */
    private _governanceEvent: ActiveGovernanceEvent | null = null;
    private _governanceBoosts: ActiveGovernanceBoost[] = [];
    private _governanceEventRandom: RandomSource | null = null;
    /** 換季武將性格事件（LOOP-01，PROG-2-2201） */
    private _seasonPersonality: SeasonPersonalityState = { ...EMPTY_SEASON_PERSONALITY_STATE, pending: [] };
    private _seasonEventRandom: RandomSource | null = null;
    // 三國季報（LOOP-03，PROG-2-2203）：換季合成，奇遇抉擇與已讀隨存檔
    private _seasonChronicle: SeasonChronicleState = copySeasonChronicle(EMPTY_SEASON_CHRONICLE);
    // 季報歷史卷軸（PROG-2-2206）：新的在前，最多 12 季，隨存檔
    private _chronicleArchive: SeasonChronicleState[] = [];
    private _chronicleRandom: RandomSource | null = null;
    // 代際傳承里程碑隊列（LOOP-04，PROG-2-2204）：抓周、及冠依序處理，隨存檔
    private _lineageQueue: LineageMilestone[] = [];
    /** 第二代因子回饋彈窗已看過的子嗣 id（隨存檔；重啟或換存檔後不再重彈，PROG-2-11578） */
    private _factorFeedbackShownIds: string[] = [];
    /** 傳承分區（開蒙紀錄與傳承次數，PROG-2-11178）；存檔欄位 lineage */
    private _lineage: LineageSaveSlice = normalizeLineageSlice(undefined);
    /** 開蒙紀錄與傳承次數（唯讀，傳承頁用） */
    get lineage(): LineageSaveSlice { return this._lineage; }
    /** 傳承分區讀寫口：KaimengRiteService 用；只收 lineage 鍵，寫入後由呼叫端 save() 落地 */
    public get lineageSlicePort(): ISaveSlicePort {
        return {
            read: <T>(key: string): T | undefined => (key === SHARED_BASE_SAVE_KEYS.lineage ? (normalizeLineageSlice(this._lineage) as unknown as T) : undefined),
            write: <T>(key: string, value: T) => {
                if (key !== SHARED_BASE_SAVE_KEYS.lineage) return { code: 'refused' as const };
                this._lineage = normalizeLineageSlice(value);
                return { code: 'ok' as const };
            },
        };
    }
    /** 最近一次 recordLoginAt 是不是換日後第一次登入（季報首登彈窗用，不存檔） */
    private _loginStartedNewDay = false;
    private _rivals: RivalWorld = createRivalWorld();
    /** 季事件總線佇列（執行期狀態，不存檔）；演出端用 drainWorldEvents 取走（PROG-2-10480） */
    private _worldEvents: WorldEventQueue = createWorldEventQueue();
    /** 天下大勢季度演出的冷卻與最近一季報告（存檔選填欄位 worldStage） */
    private _worldStage: WorldStageSave = EMPTY_WORLD_STAGE_SAVE;
    /** 天下勢力圖州幾何（州中心與根據地）；大廳載入資料後由 setHallMapGeometry 注入，純資料不存檔 */
    private _hallMapGeometry: HallMapGeometry | null = null;
    /** 讀檔時留存的州歸屬；幾何未注入前當作顯示來源（舊存檔為空表） */
    private _hallMapSavedOwners: HallMapOwnership = {};
    /** 玩家開局自選的出身 id（開局出身選擇規格 ORG-01）；沒選為 null，勢力圖根據地退回預設荊州 */
    private _playerOriginId: string | null = null;
    /** 玩家自選的根據地州 id（與出身分開存，總 PM 2026-12-17「先選地區再選出身」）；舊檔沒有為 null，依出身推 */
    private _playerSeatId: string | null = null;
    /** 付費功能的每日額度（裁決第 19 項）；存檔欄位 paidFeatureQuota */
    private _paidFeatureQuota: PaidFeatureQuotaState = EMPTY_PAID_FEATURE_QUOTA;
    /** 他國逐將名冊與重算情境（E-9，PROG-2-1714）；未設定時他國照舊以兵力計軍力 */
    private _rivalOfficers: { rosters: Readonly<Record<string, RivalNationRoster>>; context: RivalPowerContext } | null = null;
    private _rivalRulerIds: Readonly<Record<string, string>> = {};
    /** 季末糧不足標記（TRP-12）；只給下一場出征用，不進存檔 */
    private _tallyFoodDiscountArmed = false;
    /** 傭兵存檔包（試用、薪水、冷卻）；隨存檔保存（MERC-01 接線） */
    private _mercenaries: MercenarySaveBundle = createEmptyMercenaryBundle();

    constructor(seed: number = Math.floor(Math.random() * 4294967296)) {
        FriendshipService.getInstance().setSeasonGate({
            allow: (id, delta, reason) => this._allowSeasonFriendship(id, delta, reason),
            record: (id, actual, reason) => this._recordSeasonFriendship(id, actual, reason),
        });
        this._seeded = new SeededRandom(seed);
        this._npcPlayerId = npcPlayerIdFromSeed(seed);
        this._npcMemory = createNpcMemory(this._npcPlayerId);
    }

    public get gameTime(): GameTimeState {
        return this._clock.state;
    }

    /** 最近一場戰鬥的單場戰報快照（唯讀；尚未有戰鬥時為空） */
    public get lastBattleSnapshots(): readonly BattleSnapshot[] {
        return this._lastBattleSnapshots;
    }

    /** 本機戰績排行：依指定指標排序，取前 N 名（REC-11，PROG-2-0955；好友與全服尚未接） */
    public rankBattleLeaderboard(metric: LeaderboardMetric, limit: number): LeaderboardEntry[] {
        const entries = this._roster.getAll().map((general) => leaderboardEntryOf(general));
        return rankLeaderboard(entries, metric, limit);
    }

    public get roster(): GeneralConfig[] {
        return this._roster.getAll();
    }

    /** 玩家出戰卡組（複本）；空陣列 = 尚未選卡，戰場端會退回預設卡組 */
    /** 玩家指定的出戰主將 id（可能已不能出戰，取用請走 resolveLeadGeneralId） */
    public get leadGeneralId(): string | null {
        return this._leadGeneralId;
    }

    public get deck(): string[] {
        return [...this._deck];
    }

    /** 因子覺醒用的玩家層級（決定能解鎖到哪個色階） */
    public get discoveryLevel(): number {
        return this._discoveryLevel;
    }

    /** 目前玩家層級已開放的因子色（LUK-04），依 ALL_FACTOR_COLORS 順序；Lv1 藍粉綠 */
    public visibleFactorColors(): FactorColor[] {
        return factorColorsVisibleAtLevel(this._discoveryLevel);
    }

    /** 目前的因子解鎖階段（FUL-06）：由玩家層級換算，Lv1~20 為 Phase 1 */
    public get unlockPhase(): UnlockPhase {
        return phaseForLevel(this._discoveryLevel);
    }

    /** 目前階段已解鎖的因子色（FUL-06）；尚未接到結緣參與色 */
    public unlockedFactorColors(): FactorColor[] {
        return phaseFactorColors(this.unlockPhase);
    }

    /** 目前等級內累積的覺醒經驗 */
    public get discoveryExp(): number {
        return this._discoveryExp;
    }

    /** 道具庫存（唯讀副本） */
    /** 新手引導進度（只讀副本）；讀檔後由存檔還原 */
    /** 結義點數餘額（GCH-06） */
    public get bondPoints(): number {
        return this._bondPoints;
    }

    public get onboarding(): OnboardingState {
        return { ...this._onboarding };
    }

    public get openingLetter(): OpeningLetterState {
        return { ...this._openingLetter };
    }

    /**
     * 玩家關閉開場信件後呼叫：記為已讀並自動存檔，之後不再自動開啟。
     * 已讀時重複呼叫不會再存檔。
     */
    public async markOpeningLetterSeen(): Promise<void> {
        if (this._openingLetter.seen) return;
        this._openingLetter = markOpeningLetterSeen(this._openingLetter);
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 確認一段新手引導已看過。依序確認，跳段或重複被拒（回傳 ok=false 且不存檔）。
     * 成功時自動存檔，讓關掉遊戲再開也不會重看。
     */
    public async acknowledgeOnboarding(segmentId: 'fate' | 'growth' | 'legacy'): Promise<OnboardingResult> {
        const result = acknowledgeOnboardingSegment(this._onboarding, segmentId);
        if (!result.ok) return result;
        this._onboarding = result.state;
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 目前遊戲年（唯讀）；升星頁第一年不自動跳用（StarUpBatch） */
    public get currentYear(): number {
        return this._clock.state.currentYear;
    }

    /** 首年目標清單進度（唯讀副本；PROG-2-10062） */
    public get year1Goals(): Year1GoalsState {
        return copyYear1GoalsState(this._year1Goals);
    }

    /** 首年目標表：新流程存檔用第一年版（同一批 id），其餘原表 */
    public get year1GoalTable(): Year1GoalTable {
        const base = getYear1GoalTable();
        return this.isReworkSave() ? firstYearGoalTable(base, this._clock.state.currentSeason) : base;
    }

    /**
     * 回報一個首年目標事件（戰鬥勝利、招募、內政、親子互動、配偶數、年末名次）。
     * 只在資料指定的年份（第 1 年）有效；回傳本次新完成的目標，有變動時發 Year1GoalsChanged。
     * 不在這裡存檔：呼叫點多半已在同一流程存檔，領獎標記（markYear1GoalClaimed）一定會存。
     */
    public reportYear1Goal(event: Year1GoalEvent): Year1GoalDef[] {
        const result = applyYear1GoalEvent(this.year1GoalTable, this._year1Goals, event, this._clock.state.currentYear);
        this._year1Goals = result.state;
        if (result.newlyCompleted.length > 0 || result.sprint) {
            this._emit(GAME_SESSION_EVENTS.Year1GoalsChanged, {
                newlyCompleted: result.newlyCompleted.map((goal) => goal.id),
                ...(result.sprint ? { sprintRank: result.sprint.rank } : {}),
            } satisfies Year1GoalsChangedPayload);
        }
        return result.newlyCompleted;
    }

    /** 對帳：用現有狀態補判「打贏過戰鬥」「已有配偶」（舊存檔、事件發生在目標清單上線前也能補到）；大廳載入與換季時呼叫 */
    /** 今天三件事小卡狀態（複本） */
    public get todayThree(): TodayThreeState {
        return copyTodayThreeState(this._todayThree);
    }

    /** 小卡收起／展開（PROG-2-10752） */
    public setTodayThreeCollapsed(collapsed: boolean): void {
        this._todayThree = { ...this._todayThree, collapsed };
    }

    /** 回報今天三件事的事件（PROG-2-10752）；只在第 1 年計入，大廳於呼叫點自行刷新畫面 */
    public reportTodayThree(event: TodayThreeEvent): void {
        this._todayThree = applyTodayThreeEvent(this._todayThree, event, this._clock.state.currentYear).state;
    }

    public syncYear1Goals(): Year1GoalDef[] {
        const done: Year1GoalDef[] = [];
        if (this._firstBattleCleared) done.push(...this.reportYear1Goal({ type: 'battle-win' }));
        if (this._clearedStageIds.includes(FIRST_YEAR_STORY_STAGE_ID)) done.push(...this.reportYear1Goal({ type: 'story-win' }));
        done.push(...this.reportYear1Goal({ type: 'spouse-count', count: this._family.spouseCount() }));
        if (!this.isReworkSave()) return done;
        const { youthIds } = firstYearFlowConfig();
        done.push(...this._reportYouthsMet());
        // 行會雜差只記當季：換季前（advanceSeason 會先對帳）與回大廳時補判
        if (guildErrandDone(this._workQuota, this._practiceSeasonKey())) done.push(...this._reportFirstYearCraft());
        if (this._clearedStageIds.includes(FIRST_YEAR_RAID_STAGE_ID)) done.push(...this.reportYear1Goal({ type: 'winter-raid' }));
        if (readAmiTenRecord(this._rewardMeta.grants)?.seen) done.push(...this.reportYear1Goal({ type: 'ami-letters' }));
        const best = Math.max(0, ...youthIds.map((id) => FriendshipService.getInstance().get(id)));
        done.push(...this.reportYear1Goal({ type: 'friend', value: best }));
        const student = this._academyRecord?.committed.childId;
        const enrolled = (!!student && youthIds.includes(student))
            || this._roster.getAll().some((g) => youthIds.includes(g.id) && (g as { academyGradSettled?: unknown }).academyGradSettled === true);
        if (enrolled) done.push(...this.reportYear1Goal({ type: 'academy-enroll' }));
        return done;
    }

    /** 第一年新流程：六少年裡已經初見過幾位 */
    private _reportYouthsMet(): Year1GoalDef[] {
        if (!this.isReworkSave()) return [];
        const count = firstYearFlowConfig().youthIds.filter((id) => this._firstMeetGeneralIds.includes(id)).length;
        return this.reportYear1Goal({ type: 'meet-youths', count });
    }

    /** 真正的親子談話一次（親子談話按鈕上線後由它呼叫；目前由替代判定頂著） */
    public recordChildInteraction(): Year1GoalDef[] {
        return this.reportYear1Goal({ type: 'child-talk' });
    }

    /** 年末典禮結算出玩家名次：判定首年榜單衝刺目標（同一年只結算一次） */
    public recordYear1Sprint(year: number, playerRank: number): Year1GoalDef[] {
        return this.reportYear1Goal({ type: 'year-end-rank', year, rank: playerRank });
    }

    /** 標記某目標的銀兩已入帳並存檔（reward.claim 成功或重送回「已領過」之後呼叫）；重複標記不變 */
    public async markYear1GoalClaimed(goalId: string): Promise<void> {
        if (this._year1Goals.claimed.includes(goalId)) return;
        this._year1Goals = markYear1GoalClaimed(this._year1Goals, goalId);
        this._emit(GAME_SESSION_EVENTS.Year1GoalsChanged, { newlyCompleted: [], claimedGoalId: goalId } satisfies Year1GoalsChangedPayload);
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 玩家點了出征或進了戰鬥：關掉「去出征」提示並存檔（PROG-2-10067）。
     * 沒有待辦提示時不動作、不存檔，可重複呼叫。
     */
    public async completeSortieHint(): Promise<void> {
        if (this._onboarding.sortieHintPending !== true) return;
        this._onboarding = completeSortieHint(this._onboarding);
        if (this._autoSave && this._save) await this.save();
    }

    public get inventory(): PlayerInventory {
        return { ...this._inventory };
    }

    /** 累計名士占卜次數（覺醒占卜與子嗣預言都算，決定名士解鎖） */
    public get oracleCount(): number {
        return this._oracleCount;
    }

    /** 已通關的關卡 id（連環破，唯讀副本） */
    public get clearedStageIds(): readonly string[] {
        return [...this._clearedStageIds];
    }

    /** 虎符忠誠度狀態（唯讀副本）；沒有紀錄的武將不在表內 */
    public get tallyLoyalty(): Readonly<Record<string, TallyLoyaltyState>> {
        return { ...this._tallyLoyalty };
    }

    /** 虎符持有關係（唯讀副本）；uid → 持有武將 id，null 為君主 */
    public get tallyHoldings(): Readonly<Record<string, string | null>> {
        return { ...this._tallyHoldings.holders };
    }

    /** 虎符卡資料（唯讀副本）；uid → 卡 */
    /** 傭兵存檔包的副本；改動需透過 setMercenaries。 */
    public get mercenaries(): MercenarySaveBundle {
        return serializeMercenaryBundle(this._mercenaries);
    }

    /** 傭兵系統目前的遊戲日（從 0 起算）。 */
    public get mercenaryDay(): number {
        return this._mercenaries.day ?? 0;
    }

    /**
     * 推進一個遊戲日：試用中傭兵倒數 −1、好感 +10。
     * 倒數已在前一日歸零且仍未結義者，本日離隊、寫入告別事件並開始 30 天冷卻。
     * 遊戲日觸發：MVP 定案每推進一季過一日（PROG-2-1154，2026-10-27 使用者裁定；規格原為真實每日登入，改版只需換觸發點）。
     */
    public async advanceMercenaryDay(): Promise<MercenaryDayReport> {
        const report = this._tickMercenaryDay();
        await this._flushPartingGifts();
        if (this._autoSave && this._save) {
            await this.save();
        }
        return report;
    }

    /** 把排隊中的離隊留念禮物經 reward.claim 入帳；grantKey 冪等，沒綁 API 就保留到下次，失敗只記警告 */
    private async _flushPartingGifts(): Promise<void> {
        if (!this._rewardApi || this._pendingPartingClaims.length === 0) return;
        const claims = this._pendingPartingClaims;
        this._pendingPartingClaims = [];
        for (const claim of claims) {
            try {
                const res = await this._rewardApi.cmd('reward.claim', { bundleId: claim.bundleId, grantKey: claim.grantKey, source: claim.source });
                if (isApiFail(res)) console.warn('[GameSession] 離隊留念領取失敗 ' + claim.grantKey + ' ' + res.errorCode + ' ' + res.message);
            } catch (error) {
                console.warn('[GameSession] 離隊留念領取例外', error);
            }
        }
    }

    /** 經共通物品 API 扣道具；沒綁 API 或庫存不足回 false。扣除後同步發庫存變更事件。 */
    private async _consumeViaItemApi(itemId: string, qty: number, sink: string): Promise<boolean> {
        if (!this._itemApi) return false;
        try {
            const res = await this._itemApi.cmd('item.consume', { itemId, qty, sink });
            if (isApiFail(res)) return false;
            this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
            return true;
        } catch (error) {
            console.warn('[GameSession] 道具扣除例外', error);
            return false;
        }
    }

    /** 載入結義參數（oath-config.json 原始內容）；壞資料退回預設 */
    public setOathConfig(raw: unknown): void {
        this._oathConfig = normalizeOathConfig(raw);
    }

    public get oathConfig(): OathConfig {
        return this._oathConfig;
    }

    /** 盟約與割袍斷義狀態（唯讀複本） */
    public swornState(): SwornState {
        return cloneSwornState(this._swornState);
    }

    /** 兩位武將目前的好感（配對友誼，-100～100） */
    public pairAffinity(a: string, b: string): number {
        return FriendshipService.getInstance().getPair(a, b);
    }

    /**
     * 桃園結義（doc_spec_0743 §3）：2~3 位武將兩兩好感達門檻才成立；成立後兩兩記為義兄弟（動態關係）並存檔。
     * 失敗不改任何狀態。戰場光環與千里奔援屬戰場規則，不在這裡接線。
     */
    public async formSwornPact(memberIds: readonly string[]): Promise<FormPactResult> {
        // 新結拜：全員滿 18（年齡不明不放行）。舊存檔裡已成立的盟約不動
        const minor = memberIds.find((id) => !this.isAdultGeneral(id));
        if (minor !== undefined) return { ok: false, reason: 'underage', a: minor };
        const season = this._clock.state.totalSeasonsElapsed;
        const result = formPact(this._swornState, memberIds, season, (a, b) => this.pairAffinity(a, b), this._oathConfig);
        if (!result.ok) return result;
        this._swornState = result.state;
        const ids = result.pact.swornBrotherIds;
        for (let i = 0; i < ids.length; i += 1) {
            for (let j = i + 1; j < ids.length; j += 1) this.dynamicRelations.record('sworn-pact', ids[i], ids[j], season);
        }
        this._noteLifeOath(ids);
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 割袍斷義（doc_spec_0743 §4）：同盟約兩人，好感鎖死 -100、互為宿敵、盟約瓦解並存檔；失敗不改狀態。 */
    public async severSwornTies(offenderId: string, victimId: string): Promise<SeverResult> {
        const result = severTies(this._swornState, offenderId, victimId, this._clock.state.totalSeasonsElapsed, this._oathConfig);
        if (!result.ok) return result;
        this._swornState = result.state;
        const service = FriendshipService.getInstance();
        service.setLockedPairs(result.state.severedPairs);
        service.lockPair(offenderId, victimId, result.lockedAffinity);
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 宴飲扣酒進行中；只在記憶體，不存檔 */
    private _banquetInFlight = false;

    /** 名酒宴飲（doc_spec_0743 §2）：消耗 1 瓶名酒，兩位武將好感上升；割袍斷義的配對不能宴飲。 */
    public async holdWineBanquet(wineId: string, hostId: string, guestId: string): Promise<BanquetResult> {
        if (this._banquetInFlight) return { ok: false, reason: 'busy' };
        this._banquetInFlight = true;
        try {
            return await this._runWineBanquet(wineId, hostId, guestId);
        } finally {
            this._banquetInFlight = false;
        }
    }

    private async _runWineBanquet(wineId: string, hostId: string, guestId: string): Promise<BanquetResult> {
        if (!this.isAdultHousehold() || !this.isAdultGeneral(hostId) || !this.isAdultGeneral(guestId)) return { ok: false, reason: 'underage' };
        const service = FriendshipService.getInstance();
        const severed = this._swornState.severedPairs.includes(hostId < guestId ? hostId + '|' + guestId : guestId + '|' + hostId);
        const result = holdBanquet(this._inventory, wineId, hostId, guestId, service.getPair(hostId, guestId), severed, this._oathConfig);
        if (!result.ok) return result;
        if (!await this._consumeViaItemApi(result.itemId, 1, 'OATH_BANQUET')) return { ok: false, reason: 'no-wine' };
        service.addPair(hostId, guestId, result.affinityGain, 'wine-banquet');
        // 城市經驗（?cityTribute=1）：只在宴飲真的完成（扣酒、加好感）後記；旗標關閉時 recordCityActivity 不記
        this.recordCityActivity(null, 'general', 'banquet', hostId, hostId === this._leadGeneralId);
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 傭兵日推進的狀態變更（不存檔）；advanceMercenaryDay 與季度推進共用 */
    private _tickMercenaryDay(): MercenaryDayReport {
        const today = this.mercenaryDay + 1;
        const events: DepartureEvent[] = [];
        const departed = new Set<string>();
        const letters: FarewellLetter[] = [];
        const dayThreeUids: string[] = [];
        const trustUids: string[] = [];
        let cooldowns = this._mercenaries.cooldowns;
        const mercenaries = this._mercenaries.mercenaries.map((merc) => {
            const settled = settleTrialRollover(merc, today, cooldowns);
            cooldowns = settled.cooldowns;
            if (settled.departed) {
                departed.add(merc.uid);
                events.push(...settled.events);
                const letter = createFarewellLetter({ uid: merc.uid, generalName: this.generalNameOf(merc.generalId, merc.uid), affection: merc.affection ?? 0, day: today });
                if (letter) letters.push(letter);
                // 離隊留念禮物（doc_spec_0583 §5.1）：只有試用到期離隊才有，好感越高越豐厚
                if (settled.events.some((e) => e.type === 'departed' && e.reason === 'trial-expired')) {
                    const gift = partingGiftClaim(merc.uid, merc.affection ?? 0, today, this._oathConfig);
                    if (gift) this._pendingPartingClaims.push(gift);
                }
                return { ...merc, status: settled.record.status };
            }
            const next = advanceTrialDay(merc).state;
            if (reachedTrialDayThree(merc, next)) dayThreeUids.push(merc.uid);
            if (reachedTrustStage(merc, next)) trustUids.push(merc.uid);
            return next;
        });
        for (const letter of letters) {
            const isNew = !this._farewellLetters.some((item) => item.id === letter.id);
            this._farewellLetters = appendFarewellLetter(this._farewellLetters, letter);
            if (isNew) this.recordJournal(farewellJournalEntry(letter, seasonJournalTimestamp(this._clock.state)));
        }
        this._mercenaries = {
            ...this._mercenaries,
            mercenaries,
            upkeep: this._mercenaries.upkeep.filter((u) => !departed.has(u.uid)),
            cooldowns,
            day: today,
        };
        return { day: today, events, dayThreeUids, trustUids };
    }

    /** 告別信用的武將名：名冊查得到用名字，否則用傭兵 uid。 */
    private generalNameOf(generalId: string | undefined, fallback: string): string {
        if (!generalId) return fallback;
        return this._rosterRead().find(g => g.id === generalId)?.name ?? fallback;
    }

    /** 傭兵池可出現的武將：過濾掉 30 天冷卻中的武將 id，保留原順序。 */
    public availablePoolGeneralIds(generalIds: readonly string[]): string[] {
        return filterPoolGeneralIds(generalIds, this.mercenaryDay, this._mercenaries.cooldowns).filter((id) => !this.isLocallyDead(id));
    }

    /** 本局英靈卡記下的陣亡者 id（老死、戰死）；只讀靈卡快取，換季／戰死歸檔後與讀檔後重算 */
    private _localDeadIds: Set<string> | null = null;

    /** 本局已陣亡（有老死或戰死的英靈卡）：死者不回招募池、不能再試用招募。快取未建好時不擋 */
    public isLocallyDead(generalId: string): boolean {
        return this._localDeadIds?.has(generalId) ?? false;
    }

    /** 從英靈卡重算陣亡快取；卡上帶來源局的只認本局，沒帶來源的卡本機清單即本局（重新開始會清掉） */
    private async _syncLocalDeadIds(): Promise<void> {
        const archiver = this._lifecycle?.getArchiver?.();
        if (!archiver) return;
        const owner = this._npcPlayerId;
        const cards = await archiver.getAllSpiritCards();
        this._localDeadIds = new Set(cards
            .filter((card) => {
                const cause = card.deathContext?.cause;
                if (cause !== 'age' && cause !== 'battle') return false;
                const source = (card as { sourceGameId?: string }).sourceGameId;
                return source === undefined || source === owner;
            })
            .map((card) => card.uid));
    }

    /** 試用招募池：名將池加滅亡國殘餘武將，扣掉已擁有、已是傭兵與冷卻中的武將（PROG-2-1848） */
    public trialHirePoolIds(heroPoolIds: readonly string[]): string[] {
        const taken = new Set<string>(this._mercenaries.mercenaries.map((m) => m.generalId).filter((id): id is string => !!id));
        this._occupancy.registeredIds().forEach((id) => taken.add(id));
        for (const general of this._roster.getAll()) {
            taken.add(general.id);
            if (general.templateId) taken.add(general.templateId);
        }
        const pool = new Set<string>(heroPoolIds);
        fallenOfficerOrigins(this._rivals.nations, this._rivalRulerIds).forEach((_nationId, generalId) => pool.add(generalId));
        return this.availablePoolGeneralIds(Array.from(pool).filter((id) => !taken.has(id)));
    }

    /** 武將目前屬於哪個滅亡國的殘部；不是殘部回傳 null（PROG-2-1848） */
    public fallenOfficerNationName(generalId: string | undefined): string | null {
        const nationId = generalId ? fallenOfficerOrigins(this._rivals.nations, this._rivalRulerIds).get(generalId) : undefined;
        return nationId ? nationDef(nationId)?.name ?? nationId : null;
    }

    /** 傭兵列表的顯示列（倒數、結義進度、按鈕可否）；由目前存檔包推導，不改狀態。 */
    public mercenaryPoolRows(nameOf?: (generalId: string) => string | undefined): MercenaryPoolRow[] {
        return buildMercenaryPoolRows(this._mercenaries, (generalId) => this._rosterRead().find((g) => g.id === generalId)?.name ?? nameOf?.(generalId));
    }

    /** 以校正後的副本取代傭兵存檔包；不寫存檔，由呼叫端決定何時 save。 */
    public setMercenaries(bundle: MercenarySaveBundle): void {
        this._mercenaries = normalizeMercenaryBundle(bundle);
    }

    /** 登記或覆寫一位武將的女性來源；格式不合法時回傳 false 且不變動。不寫存檔，由呼叫端決定何時 save。 */
    public setFemaleSource(generalId: string, source: FemaleSource): boolean {
        const normalized = normalizeFemaleSource(source);
        if (generalId.length === 0 || normalized === null) return false;
        this._femaleSources = { ...this._femaleSources, [generalId]: normalized };
        return true;
    }

    /**
     * 結義入名冊：傭兵結義轉永久（好感滿 60 為門檻，扣結義點數）、寫入武將名冊、進入 30 天冷卻、移除欠薪紀錄，並自動存檔。
     * 失敗時不改任何狀態。結義點數從 GCH-06 的餘額（bondPoints）扣除。
     */
    public async bondMercenaryToRoster(uid: string, template: GeneralConfig, allowWine = true): Promise<RosterBondResult & { rosterAdded?: boolean }> {
        return this._actionLock.run('bondMercenaryToRoster', () => this._bondMercenaryToRoster(uid, template, allowWine), { ok: false, reason: 'busy' as const, pointsSpent: 0 });
    }

    /** 結義付款方案（只讀）；稀有度不明回 null */
    public bondPaymentPlan(template: GeneralConfig): BondPayPlan | null {
        const rarity = rarityOfTemplate(template);
        return rarity ? planBondPayment(rarity, BOND_POINT_COST[rarity], this._bondPoints, this._inventory, this._oathConfig) : null;
    }

    private async _bondMercenaryToRoster(uid: string, template: GeneralConfig, allowWine: boolean): Promise<RosterBondResult & { rosterAdded?: boolean }> {
        const mercenary = this._mercenaries.mercenaries.find((m) => m.uid === uid);
        if (!mercenary) {
            return { ok: false, reason: 'not-found', pointsSpent: 0 };
        }
        // 付款方案（點數或名酒，Q42 路線由 oath-config.json 決定）；稀有度不明時交給名冊計算回報 unknown-rarity
        const plan = this.bondPaymentPlan(template);
        if (!allowWine && plan?.ok && plan.path === 'wine') return { ok: false, reason: 'insufficient-points', pointsSpent: 0 };
        // 名酒結義要喝酒：當家、對方都要成年（點數結義不受限）
        if (plan && plan.ok && plan.path === 'wine' && this.wineRefusal(mercenary.generalId ?? '')) return { ok: false, reason: 'underage', pointsSpent: 0 };
        const payment = plan && plan.ok && plan.path === 'wine' ? { path: 'wine' as const, available: true }
            : plan && !plan.ok && plan.reason === 'insufficient-wine' ? { path: 'wine' as const, available: false }
                : undefined;
        const result = bondMercenaryToRoster(mercenary, template, this._bondPoints, this._mercenaries.cooldowns, this.mercenaryDay, payment, this._clock.state.totalSeasonsElapsed);
        if (!result.ok || !result.mercenary || !result.general || !result.cooldowns) {
            return result;
        }
        // 未成年不可結義（點數與名酒路線都適用；年齡不明不放行）：扣點數、扣酒之前擋下，判準同 hireTrialMercenary（isAdultAge）
        if (!isAdultAge(template.age ?? this.actualAgeOf(template.id))) return { ok: false, reason: 'underage', pointsSpent: 0 };
        if (plan && plan.ok && plan.path === 'wine') {
            // 名酒走共通物品 API 扣除（防繞過棘輪）；扣不到酒就不成立，狀態不動
            if (!await this._consumeViaItemApi(plan.itemId, plan.qty, 'OATH_BOND')) return { ok: false, reason: 'insufficient-wine', pointsSpent: 0 };
        }
        this._mercenaries = {
            mercenaries: this._mercenaries.mercenaries.map((m) => (m.uid === uid ? result.mercenary! : m)),
            upkeep: this._mercenaries.upkeep.filter((u) => u.uid !== uid),
            cooldowns: result.cooldowns,
            day: this.mercenaryDay,
        };
        this._bondPoints -= result.pointsSpent;
        if (template.gender === '女' && !this._rosterRead().some((g) => g.id === template.id)) {
            // §F 傭兵結義的女將品質為 SR~N，稀有度更高的模板也不超過 SR
            const quality = rarityOfTemplate(template) === 'R' ? 'R' : 'SR';
            this._femaleSources = { ...this._femaleSources, [template.id]: createFemaleSource('MERCENARY', quality, this._clock.state.totalSeasonsElapsed) };
        }
        const { added } = await this.addGenerals([result.general]);
        if (added.length > 0) await this.recordMercenaryOath(result.general.id);
        return { ...result, rosterAdded: added.length > 0 };
    }

    /**
     * 對武將使用補元散（PROG-2-0444）：扣道具、回復精力、寫回名冊並存檔。
     * 精力已滿或沒有道具時整體拒絕，背包與名冊都不變；查無武將回傳 no-general。
     * 上限沿用名冊上的 maxVitality，缺值時用性別基礎值（與 VitalityCap 一致）。
     */
    public async usePillOnGeneral(generalId: string, kind: VitalityPillKind): Promise<VitalityPillUseResult | { readonly ok: false; readonly reason: 'no-general' }> {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general) return { ok: false, reason: 'no-general' };
        const max = general.maxVitality ?? general.vitality ?? baseVitalityMaxOf(general.gender);
        const current = general.vitality ?? max;
        const result = useVitalityPill(this._inventory, current, max, kind);
        if (!result.ok) return result;
        this._setInventory(result.inventory);
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? { ...g, vitality: result.vitality, maxVitality: max } : g)));
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /**
     * 學府結業寫回名冊並自動存檔（PROG-2-1909）：五維、戰法、特質一起落地。
     * 查無武將回傳 null；快照未結業或不屬於該武將時由 applyAcademyGraduation 拋錯，名冊不變。
     *
     * PROG-2-9211（暫行，PROG-2-9191 取代）：
     * - 同步蓋上 graduationRating／graduatedSeason：沒有評級的子嗣不能出戰、也會一直出現在入學名單。
     * - 結業的就是進行中的學府紀錄時一併清掉（名冊與清檔同一次存檔），外界時間凍結解除。
     * - 查無武將但紀錄屬於他時，只清紀錄（孤兒紀錄不留）。
     * PROG-2-9204（SKL-M）：新學戰法改經技能 API `skill.grant` 寫入持有（單一權威、可冪等重送）；
     * 五維、特質、評級與清紀錄仍在本方法一次存檔，等 9191-a 的 task.settle／time API 就緒再整併。
     * TODO(PROG-2-9191)：名冊其餘欄位與清紀錄改走 task.settle，不再直接改 _academyRecord／replaceAll。
     */
    public async graduateFromAcademy(generalId: string, snapshot: Readonly<AcademyStateSnapshot>): Promise<AcademyGraduationWireResult | null> {
        return this._graduateFromAcademy(generalId, snapshot, null);
    }

    /**
     * academy.graduate 處理器用（PROG-2-12701）：同一份結業規則，但戰法授予、連線券、落盤改走處理器直呼出口。
     * 處理器裡不能再用 api.cmd 排隊（串行佇列會死結，見 AcademyHost.persist 的說明）。
     */
    public async graduateFromAcademyVia(generalId: string, snapshot: Readonly<AcademyStateSnapshot>, io: AcademyGraduateIo): Promise<AcademyGraduationWireResult | null> {
        return this._graduateFromAcademy(generalId, snapshot, io);
    }

    private async _graduateFromAcademy(generalId: string, snapshot: Readonly<AcademyStateSnapshot>, io: AcademyGraduateIo | null): Promise<AcademyGraduationWireResult | null> {
        const record = this._academyRecord;
        const ownsRecord = !!record && record.committed.graduated && record.committed.childId === generalId;
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general) {
            if (ownsRecord) {
                this._setAcademyRecord(null);
                if (this._autoSave && this._save) await this.save(io?.save);
            }
            return null;
        }
        // 結業計算抽成純規則（AcademyGraduationRule，伺服器重演共用；PROG-2-12701）
        const plan = prepareAcademyGraduation(general, this._roster.getAll(), snapshot);
        const applied = plan.applied;
        // 先授予戰法：失敗就整個結業不前進（名冊、紀錄都沒動）
        await this._grantSkills(generalId, applied.newTactics, 'academy', `skill.grant:academy:${generalId}:${applied.newTactics.join('|')}`, io);
        const granted = this._roster.getAll().find((g) => g.id === generalId) ?? general;
        // 血量等照結業後能力重算（童年值不帶上戰場）
        const settled = settleAcademyVitals(stampAcademyGraduate(plan, granted, this._clock.state.totalSeasonsElapsed), this.adultTemplateOf(generalId));
        // 第一年改造：六少年念完學府轉成年版
        let stamped = this.isReworkSave() ? this._promoteGraduatedYouth(general, settled) : settled;
        // ?heirArts=1：結業擲覺醒＋贈送家傳奧義（先培育、先學府兩種順序都走這裡）
        const heir = heirArtsEnabled() ? academyHeirArts(stamped, this._roster.getAll(), applied.grade) : null;
        if (heir && heir.inheritedUltimates.length > 0) stamped = { ...stamped, inheritedUltimates: heir.inheritedUltimates };
        const result: AcademyGraduationWireResult & { heirArts?: { awakened: Array<{ ultimateId: string; fromFather: boolean }>; giftUltimateId: string | null } } =
            academyGraduationWireResultOf(plan, stamped);
        if (heir) result.heirArts = { awakened: heir.awakened, giftUltimateId: heir.giftUltimateId };
        // 連線券來源（SUP-11）：結業一次（冪等鍵含學員），S 評級領較多；入帳走 reward.claim
        await this._claimSupportTickets([graduationTicketClaim(generalId, applied.grade)], io);
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? stamped : g)));
        // 屆次傳承：留下這一屆的評級、師恩等級與最高羈絆教官，下一屆入學時換成起跑加成（旗標預設關）
        this._lastAcademyGraduate = academyLastGraduateOf(generalId, plan);
        // 城市經驗（?cityTribute=1）：學府修業真的結業（本屆紀錄存在且已結業）才記一次；沒有進行中的修業不記
        if (ownsRecord) this.recordCityActivity(null, 'general', 'academy', generalId, generalId === this._leadGeneralId);
        if (ownsRecord) this._setAcademyRecord(null);
        if (this._autoSave && this._save) {
            await this.save(io?.save);
        }
        return result;
    }

    /** 少年版結業轉正（規則同 StarterYouthService）；學府練到、比成年版高的適性與血量保留 */
    private _promoteGraduatedYouth(before: GeneralConfig, graduated: GeneralConfig): GeneralConfig {
        const adult = this.adultTemplateOf(before.id);
        if (!isYouthGeneral(before) || !adult) return graduated;
        const promoted = promoteYouthToAdult(graduated, before, adult);
        const hp = Math.max(promoted.hp ?? 0, graduated.hp ?? 0) || promoted.hp;
        const { troopAptitude, terrainAptitude, weatherAptitude } = graduated;
        return {
            ...promoted,
            ...(hp ? { hp, currentHp: hp } : {}),
            ...(troopAptitude ? { troopAptitude } : {}),
            ...(terrainAptitude ? { terrainAptitude } : {}),
            ...(weatherAptitude ? { weatherAptitude } : {}),
        };
    }

    /** 上一屆學府結業摘要；沒有或舊存檔回 null */
    public get lastAcademyGraduate(): AcademyLastGraduate | null {
        return this._lastAcademyGraduate ? { ...this._lastAcademyGraduate } : null;
    }

    /** 道場拜訪次數（唯讀副本） */
    public get dojoVisitCounts(): Record<string, number> {
        if (this._dojoVisitSeason !== this._clock.state.totalSeasonsElapsed) return {};
        return { ...this._dojoVisits };
    }

    /** 記下某道場本季拜訪後的次數（畫面拜訪成功時呼叫，之後存檔會帶上）；跨季的舊次數先清掉 */
    public recordDojoVisit(dojoId: string, count: number): void {
        const season = this._clock.state.totalSeasonsElapsed;
        const base = this._dojoVisitSeason === season ? this._dojoVisits : {};
        this._dojoVisits = { ...base, [dojoId]: count };
        this._dojoVisitSeason = season;
    }

    /** 結業後買戰法剩下的學識點寫進名冊並存檔（PROG-2-11575）；查無武將回 false */
    /** 期末加點寫回（PROG-2-12508）：用套好加點與奧義的武將覆蓋名冊並存檔；查無武將回 false */
    public async saveAcademyFinalAllocGeneral(general: GeneralConfig): Promise<boolean> {
        if (!this._roster.getAll().some((g) => g.id === general.id)) return false;
        const settled = settleAcademyVitals(general, this.adultTemplateOf(general.id)); // 加點後血量跟著重算
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === general.id ? settled : g)));
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    public async saveGraduateKnowledgeLedger(generalId: string, ledger: AcademyKnowledgeLedger): Promise<boolean> {
        if (!this._roster.getAll().some((g) => g.id === generalId)) return false;
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? { ...g, academyKnowledgeLedger: ledger } : g)));
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 家族成員登記表（PROG-2-9441 F1）：隨存檔欄位 familyState 保存；寫入一律走共通 API，玩法與 UI 不直接碰 */
    private readonly _family: FamilyService = new FamilyService();
    private _familyConfig: FamilyConfigV1 | null = null;

    /** 家族登記表宿主：ServiceLoader 把它掛到本機 API（F3 起的家族命令） */
    public get familyHost(): { service: FamilyService } {
        return { service: this._family };
    }

    /** 套用 family-config.json；缺欄位或型別不對直接丟 FamilyConfigError（fail-fast，不套預設） */
    public configureFamily(raw: unknown): FamilyConfigV1 {
        this._familyConfig = parseFamilyConfig(raw);
        return this._familyConfig;
    }

    /** 已載入的家族設定；尚未載入回 null（使用端應視為功能未就緒，不得退回猜測值） */
    public get familyConfig(): FamilyConfigV1 | null {
        return this._familyConfig;
    }

    /**
     * 哺乳占用（PROG-2-9485，規格 3.4 節）：待產結束（出生）的母親依 nursingMethod 登記或不登記 `nursing`。
     * 母乳（預設）到孩子滿 breastfeedEndAge 歲；其他方式產後休養 postpartumQuarters 季；乳母不登記。
     * 母親此刻被別處占用（例如派遣中）而登記不上時略過，不擋季結；到期的占用在這裡一併釋放。
     */
    private _settleNursing(bornMotherIds: readonly string[], season: number): string[] {
        const lines: string[] = [];
        const config = this._familyConfig;
        if (!config) return lines;
        for (const record of this._occupancy.snapshot()) {
            if (record.kind === 'nursing' && record.until !== null && record.until <= season) {
                this._occupancy.release({ personId: record.personId, kind: 'nursing', refId: record.refId });
            }
        }
        lines.push(...this._chargeWetNurses(config, season));
        // 本季剛生產的母親，加上上季登記不上而記了 nursingPending 的母親（下一季季結重試）
        const retry = this._roster.getAll().filter((g) => g.nursingPending && !bornMotherIds.includes(g.id)).map((g) => g.id);
        for (const motherId of [...bornMotherIds, ...retry]) {
            if (this._startNursing(motherId, season) !== 'blocked') continue;
            const name = this._rosterRead().find((g) => g.id === motherId)?.name ?? motherId;
            lines.push(`${name}想餵奶，但人還在外頭忙，先記帳，下季再補登記。`);
        }
        return lines;
    }

    /**
     * 每季家族俸祿（PROG-2-9593）：銀兩原本只出不進，家業系統未落地前的暫代收入。
     * 入帳 clanStipendBase ＋ 配偶數 × clanStipendPerSpouse；設定未載入或兩欄為 0 不入帳。回傳一行季報文字（沒入帳回 null）。
     */
    private _grantClanStipend(): string | null {
        const config = this._familyConfig;
        if (!config) return null;
        const spouses = this._family.members('spouse').length;
        const amount = config.clanStipendBase + spouses * config.clanStipendPerSpouse;
        if (amount <= 0) return null;
        this._family.creditSilver(amount, config.startingSilver);
        this._yearSilverIncome += amount;
        return `家族俸祿入帳：銀兩 +${amount}（目前 ${this._family.silverBalance(config.startingSilver)}）`;
    }

    /**
     * 乳母費實扣（PROG-2-9591）：選乳母且帶著未滿 breastfeedEndAge 歲孩子的母親，每季收 wetNurseSilverPerQuarter 銀兩（每位母親一份）。
     * 銀兩不足就乳母請辭，母親改回母乳並重新登記哺乳占用，不讓餘額變負、也不卡季結。
     */
    private _chargeWetNurses(config: FamilyConfigV1, season: number): string[] {
        const lines: string[] = [];
        if (config.wetNurseSilverPerQuarter <= 0) return lines;
        const roster = this._roster.getAll();
        for (const mother of roster.filter((g) => g.nursingMethod === 'wetNurse')) {
            const hasInfant = roster.some((g) => (g as { motherId?: string }).motherId === mother.id && typeof g.age === 'number' && g.age < config.breastfeedEndAge);
            if (!hasInfant) continue;
            if (this._family.trySpendSilver(config.wetNurseSilverPerQuarter, config.startingSilver)) continue;
            this.setNursingMethod(mother.id, 'breast');
            this._startNursing(mother.id, season);
            lines.push(`${mother.name}家的乳母嫌銀兩沒到位，收拾包袱走人，只好${mother.name}親自餵。`);
        }
        return lines;
    }

    /** 家族銀兩帳本：掛進 wallet.* 的 silver 幣別（ServiceLoader 組合）；設定未載入且從未動用時不可扣發（fail-fast） */
    public get silverLedger(): SilverLedger {
        const start = (): number => {
            const config = this._familyConfig;
            if (!config) throw new ApiError('FAMILY_NO_CONFIG', '家族設定尚未載入');
            return config.startingSilver;
        };
        return {
            silverBalance: () => this._family.silverBalance(this._familyConfig?.startingSilver ?? 0),
            spendSilver: (amount) => this._savedSilver(this._family.trySpendSilver(amount, start())),
            creditSilver: (amount) => { this._family.creditSilver(amount, start()); if (Number.isInteger(amount) && amount > 0) this._yearSilverIncome += amount; this._savedSilver(true); },
        };
    }

    private readonly _queueSilverSave = coalesceSave(() => {
        if (this._save) this._saveQuietly();
    });

    private _savedSilver(changed: boolean): boolean {
        if (changed && this._autoSave && this._save) this._queueSilverSave();
        return changed;
    }

    /** 依母親目前的哺乳方式重新登記哺乳占用（先釋放舊的）；回傳是否有占用在身 */
    private _startNursing(motherId: string, season: number): 'ok' | 'none' | 'blocked' {
        const config = this._familyConfig;
        const roster = this._roster.getAll();
        const mother = roster.find((g) => g.id === motherId);
        if (!config || !mother) return 'none';
        const markPending = (pending: boolean): void => {
            if (!!mother.nursingPending === pending) return;
            this._roster.replaceAll(this._roster.getAll().map((g) => {
                if (g.id !== motherId) return g;
                const next = { ...g, nursingPending: true };
                if (!pending) delete (next as { nursingPending?: boolean }).nursingPending;
                return next;
            }));
        };
        for (const record of this._occupancy.query(motherId)) {
            if (record.kind === 'nursing') this._occupancy.release({ personId: motherId, kind: 'nursing', refId: record.refId });
        }
        const method = mother.nursingMethod ?? 'breast';
        if (method === 'wetNurse') { markPending(false); return 'none'; }
        const children = roster.filter((g) => (g as { motherId?: string }).motherId === motherId && typeof g.age === 'number');
        const child = children.sort((a, b) => (a.age as number) - (b.age as number))[0];
        const until = method === 'breast'
            ? season + Math.max(1, Math.ceil((config.breastfeedEndAge - (child?.age ?? 0)) / AGE_PER_SEASON))
            : season + config.postpartumQuarters;
        try {
            this._occupancy.acquire({ personId: motherId, kind: 'nursing', refId: `nurse:${child?.id ?? motherId}`, since: season, until });
            markPending(false);
            return 'ok';
        } catch {
            markPending(true);
            return 'blocked';
        }
    }

    /**
     * 玩家改哺乳方式：寫進母親紀錄；若她正在哺乳占用中，先釋放再依新方式重新登記（母乳→乳母即解除占用）。
     * 回傳是否成功改了（找不到母親回 false）。
     */
    public setNursingMethod(motherId: string, method: NursingMethod): boolean {
        const roster = this._roster.getAll();
        if (!roster.some((g) => g.id === motherId)) return false;
        this._roster.replaceAll(roster.map((g) => (g.id === motherId ? { ...g, nursingMethod: method } : g)));
        const nursing = this._occupancy.query(motherId).find((r) => r.kind === 'nursing');
        if (nursing) this._startNursing(motherId, this._clock.state.totalSeasonsElapsed);
        return true;
    }

    /** 該武將是否為家眷配偶（家族名冊是權威；名冊上不另存一份標記） */
    public isSpouse(generalId: string): boolean {
        return this._family.get(generalId)?.kind === 'spouse';
    }

    /**
     * 納配偶入名冊（配偶是家眷武將：可出征、派遣、當太守；規格 3.1）。
     * 先檢查幕府等級的配偶上限與重複，過了才入名冊並寫家族紀錄；失敗不改狀態。
     * hallLevel：幕府等級（目前遊戲內尚無此欄位，呼叫端傳入；預設 1）。
     */
    public enrollSpouse(general: GeneralConfig, options: { hallLevel?: number } = {}): { ok: boolean; reason?: 'no-config' | 'duplicate' | 'cap-reached' | 'not-eligible' } {
        const config = this._familyConfig;
        if (!config) return { ok: false, reason: 'no-config' };
        if (!isAdultAge(general.age)) return { ok: false, reason: 'not-eligible' };
        if (this._family.get(general.id) || this._rosterRead().some((g) => g.id === general.id)) return { ok: false, reason: 'duplicate' };
        if (!this.isAdultHousehold()) return { ok: false, reason: 'not-eligible' };
        if (!this._family.canAddSpouse(config, options.hallLevel ?? 1)) return { ok: false, reason: 'cap-reached' };
        this._enrollingSpouse = true;
        try { this.enrollGenerals([general]); } finally { this._enrollingSpouse = false; }
        this._family.addSpouse(general.id, this._clock.state.totalSeasonsElapsed, config, options.hallLevel ?? 1);
        this._noteLifeEvent([general.id], 'married');
        this._noteWeddingLines([general.id, this._leadGeneralId ?? '']);
        this.reportYear1Goal({ type: 'spouse-count', count: this._family.spouseCount() });
        return { ok: true };
    }

    /** 生成型配偶（首子系統配偶、媒人說親）：固定種子產生後納入；同 slot 永遠是同一人 */
    public enrollGeneratedSpouse(slot: string, options: { hallLevel?: number } = {}): { ok: boolean; reason?: 'no-config' | 'duplicate' | 'cap-reached' | 'not-eligible'; generalId?: string } {
        const config = this._familyConfig;
        if (!config) return { ok: false, reason: 'no-config' };
        const spouse = buildGeneratedSpouse({ slot, epRange: config.generatedSpouseEp });
        const out = this.enrollSpouse(spouse, options);
        return out.ok || out.reason === 'duplicate' ? { ...out, generalId: spouse.id } : out;
    }

    /** 結緣好感（0~100）的唯讀查詢；提親機率面板與吃醋彈窗用（PROG-2-10043） */
    public bondAffinityOf(generalId: string): number {
        return this._bondAffinityOf(generalId);
    }

    /** 家族配偶的武將 id 清單（入族順序） */
    public spouseIds(): string[] {
        return this._family.members('spouse').map((m) => m.personId);
    }

    /** 結緣好感（0~100）：送禮好感欄與傭兵好感取高者（規格：沿用結緣系統好感欄；PROG-2-9583） */
    private _bondAffinityOf(generalId: string): number {
        const gift = this._femaleSystem.giftAffection[generalId] ?? 0;
        const merc = this._mercenaries.mercenaries.find((m) => m.generalId === generalId)?.affection ?? 0;
        return Math.max(gift, merc);
    }

    /** 他國仕官武將的原屬國（不含君主；君主不能被娶走）；不是他國仕官回 null（Q-SP1，PROG-2-9592） */
    private _rivalOfficerOrigin(generalId: string): string | null {
        for (const nation of this._rivals.nations) {
            if (this._rivalRulerIds[nation.id] === generalId) continue;
            if (nation.officerRoster?.officers.some((o) => o.generalId === generalId)) return nation.id;
        }
        return null;
    }

    /** 實際年齡：名冊上有就用名冊那筆（少年版、子女）；不在名冊的才用模板（他國仕官、訪客）。查不到回 undefined */
    public actualAgeOf(generalId: string): number | undefined {
        const own = this._roster.getAll().find((g) => g.id === generalId);
        return own ? own.age : this._generalTemplates.find((g) => g.id === generalId)?.age;
    }

    /** 能不能碰戀愛／喝酒內容（AdultGate：未滿 18 或年齡不明都是否） */
    public isAdultGeneral(generalId: string): boolean {
        return isAdultAge(this.actualAgeOf(generalId));
    }

    /**
     * 當家能不能談婚事：所有成親／提親／說親／聯姻入口都先問這裡。當家＝帶隊主將（_leadGeneralId，不看替補）；
     * 沒選主將＝年齡不明＝否。新流程第一年的當家是百姓主公、身邊都是少年，換成年人帶隊也不算。
     */
    public isAdultHousehold(): boolean {
        if (this.isCivilianYear()) return false;
        const head = this._leadGeneralId;
        return head !== null && this.isAdultGeneral(head);
    }

    /** 當家不能談婚事時給玩家看的句子：只有帶隊主將真的未成年（或年齡不明）才講「未滿 18」 */
    public householdMarriageNotice(): { key: string; text: string } {
        const head = this._leadGeneralId;
        return head !== null && !this.isAdultGeneral(head)
            ? { key: HOUSEHOLD_MINOR_KEY, text: HOUSEHOLD_MINOR_TEXT }
            : { key: HOUSEHOLD_UNSET_KEY, text: HOUSEHOLD_UNSET_TEXT };
    }

    /** 說話頁要不要出提親：回傳 null＝走不了結緣；否則回傳門檻 */
    public bondMarriageThreshold(generalId: string): number | null {
        const config = this._familyConfig;
        if (!config || !this.isAdultHousehold() || isMarriageBlocked(generalId) || this._family.get(generalId) || this.isLifeBondMarried(generalId) || !this.isAdultGeneral(generalId)) return null;
        let general: GeneralConfig | undefined = this._roster.getAll().find((g) => g.id === generalId);
        if (!general && this._rivalOfficerOrigin(generalId)) general = this._generalTemplates.find((g) => g.id === generalId);
        return general?.gender === '女' ? config.bondAffinityToMarry : null;
    }

    /**
     * 結緣好感納配偶：女性好感達標、尚未是家族成員、配偶未滿上限才成立；失敗不改狀態。
     * 對象可以是名冊上的女性，也可以是他國仕官的女性武將（Q-SP1）：成婚時自動辭官——從原屬國名冊移除、
     * 以原型入我方名冊（記 homeNationId＝母國，供開戰牽掛判定），入冊後可出征。
     */
    public enrollBondSpouse(generalId: string, options: { hallLevel?: number } = {}): SpouseSourceOutcome {
        const config = this._familyConfig;
        if (!config) return { ok: false, reason: 'no-config' };
        if (isMarriageBlocked(generalId)) return { ok: false, reason: 'not-eligible' };
        // 已在生活圈與別的武將結親者不能再被玩家提親（PROG-2-12616）；擋在執行入口，不只藏畫面
        if (this.isLifeBondMarried(generalId)) return { ok: false, reason: 'not-eligible' };
        let general: GeneralConfig | undefined = this._roster.getAll().find((g) => g.id === generalId);
        let rivalOrigin: string | null = null;
        if (!general) {
            rivalOrigin = this._rivalOfficerOrigin(generalId);
            general = rivalOrigin ? this._generalTemplates.find((g) => g.id === generalId) : undefined;
        }
        if (!general || general.gender !== '女' || !isAdultAge(general.age)) return { ok: false, reason: 'not-eligible' };
        if (this._family.get(generalId)) return { ok: false, reason: 'duplicate', generalId };
        if (!this.isAdultHousehold()) return { ok: false, reason: 'not-eligible' };
        if (!bondAffinityMet(this._bondAffinityOf(generalId), config)) return { ok: false, reason: 'affinity-low' };
        const hallLevel = options.hallLevel ?? 1;
        if (!this._family.canAddSpouse(config, hallLevel)) return { ok: false, reason: 'cap-reached' };
        if (rivalOrigin) {
            this._enrollingSpouse = true;
            try { this.enrollGenerals([{ ...general, homeNationId: rivalOrigin } as GeneralConfig]); } finally { this._enrollingSpouse = false; }
            this._rivals = dropOwnedRivalOfficers(this._rivals, new Set([generalId]));
        }
        this._family.addSpouse(generalId, this._clock.state.totalSeasonsElapsed, config, hallLevel);
        this._noteLifeEvent([generalId], 'married');
        this._noteWeddingLines([generalId, this._leadGeneralId ?? '']);
        this.reportYear1Goal({ type: 'spouse-count', count: this._family.spouseCount() });
        return { ok: true, generalId };
    }

    /** 配偶的母國勢力：他國仕官移籍者看 homeNationId，聯姻配偶由 id 反推；其他回 null（Q-SP2） */
    public spouseHomeNation(generalId: string): string | null {
        const general = this._roster.getAll().find((g) => g.id === generalId) as { homeNationId?: string } | undefined;
        return general?.homeNationId ?? spouseHomeNationOf(generalId);
    }

    /**
     * 心情調整入口（PROG-2-9592）：心情是心智事件算出來的，沒有可直接寫的欄位，所以把調整量（−100～+100 尺度）
     * 換成一筆系統事件：每 10 點＝一級價值（上限 ±3），重要度 4（會慢慢淡去，不是永久）。eventId 冪等，同一件事不重複扣。
     */
    public adjustMood(generalId: string, delta: number, reason: string, eventId: string): boolean {
        const level = Math.max(-3, Math.min(3, Math.round(delta / 10)));
        if (level === 0 || !this._rosterRead().some((g) => g.id === generalId)) return false;
        const out = this.mind.record({
            generalId, season: this._clock.state.totalSeasonsElapsed, kind: level < 0 ? 'SCOLDED' : 'PRAISED',
            forceValence: level as MindValence, forceWeight: 4, reason, tags: ['homeWar'], label: '母國開戰', id: eventId,
        });
        return out.recorded;
    }

    /**
     * 與配偶母國開戰（裁決 Q-SP2）：該國籍的配偶只扣心情 homeWarMoodDelta（1432 裁決題 12），
     * 忠誠不動、照常可以出征；OCC 占用 homeWar 只用來記「這場扣過了」（戰役結束 endHomeWar 解除）。同一場戰役重複呼叫冪等：不重複扣、不重複占。
     * 回傳受影響的配偶 id。
     */
    public beginHomeWar(nationId: string): string[] {
        const config = this._familyConfig;
        if (!config) return [];
        const season = this._clock.state.totalSeasonsElapsed;
        const refId = `war:${nationId}`;
        const affected: string[] = [];
        for (const member of this._family.members('spouse')) {
            if (this.spouseHomeNation(member.personId) !== nationId) continue;
            if (this._occupancy.query(member.personId).some((r) => r.kind === 'homeWar' && r.refId === refId)) continue;
            try {
                this._occupancy.acquire({ personId: member.personId, kind: 'homeWar', refId, since: season, until: null });
            } catch {
                continue; // 已被其他母國戰事占著：先前那場已處置過
            }
            this.adjustMood(member.personId, config.homeWarMoodDelta, 'HOME_WAR', `homewar:${nationId}:${member.personId}:${season}`);
            affected.push(member.personId);
        }
        return affected;
    }

    /** 母國戰事結束：解除該國配偶的占用紀錄（心情的下降不回復） */
    public endHomeWar(nationId: string): void {
        // 該國打玩家的天下戰事還沒結束：別條路徑的收尾不能提早解除，否則配偶提早出征、下次又重扣
        if (this._lordWarAttackers().has(nationId)) return;
        for (const record of this._occupancy.snapshot()) {
            if (record.kind === 'homeWar' && record.refId === `war:${nationId}`) {
                this._occupancy.release({ personId: record.personId, kind: 'homeWar', refId: record.refId });
            }
        }
    }

    /**
     * 解除已無戰事的母國占用（PROG-2-9593，SP2 漏洞）：宣戰後沒出征、之後議和（結盟）或該國覆滅時，
     * 勢力已不在交戰狀態，卻沒有人呼叫 endHomeWar，配偶會一直被擋出征。外交狀態改寫後掃一次，戰事不在了就解除。
     */
    private _releaseStaleHomeWars(): void {
        const warring = new Set<string>(this._rivals.nations.filter((n) => n.atWar && !n.fallen).map((n) => n.id));
        this._lordWarAttackers().forEach((id) => warring.add(id));
        const stale = new Set<string>();
        for (const record of this._occupancy.snapshot()) {
            if (record.kind !== 'homeWar' || !record.refId.startsWith('war:')) continue;
            const nationId = record.refId.slice(4);
            if (!warring.has(nationId)) stale.add(nationId);
        }
        for (const nationId of stale) this.endHomeWar(nationId);
    }

    /** 天下戰事裡正在打玩家、且尚未滅亡的勢力；大地圖總開關關著時是空的 */
    private _lordWarAttackers(): Set<string> {
        const fallen = new Set<string>(this._rivals.nations.filter((n) => n.fallen).map((n) => n.id));
        return new Set(this.peekLordWorldWars()
            .filter((w) => w.outcome === undefined && w.defenderId === PLAYER_LORD_ID && !fallen.has(w.attackerId))
            .map((w) => w.attackerId));
    }

    /** 聯姻納配偶：邦交友好以上、每國不超過 marriagePerNation 位；成婚後邦交 +20（規格 3.2） */
    public enrollDiplomaticSpouse(nationId: string, options: { hallLevel?: number } = {}): SpouseSourceOutcome {
        const config = this._familyConfig;
        if (!config) return { ok: false, reason: 'no-config' };
        const nation = this._rivals.nations.find((n) => n.id === nationId);
        if (!nation) return { ok: false, reason: 'not-eligible' };
        if (!relationAllowsAlliance(nation.relation)) return { ok: false, reason: 'relation-low' };
        const prefix = `spouse_gen_diplomatic_${nationId.replace(/[^A-Za-z0-9_-]/g, '_')}_`;
        const married = this._rosterRead().filter((g) => g.id.startsWith(prefix)).length;
        if (married >= config.marriagePerNation) return { ok: false, reason: 'nation-limit' };
        const out = this.enrollGeneratedSpouse(diplomaticSlot(nationId, married), options);
        if (!out.ok) return out;
        this._rivals = { nations: this._rivals.nations.map((n) => (n.id === nationId ? { ...n, relation: Math.min(100, n.relation + MARRIAGE_RELATION_GAIN) } : n)) };
        return out;
    }

    /** 媒人說親本年狀態：價格未定＝尚未開放；開放後每年最多 matchmakerPerYear 位，三位候選為固定種子 */
    public matchmakerOffer(): { open: boolean; notice: string; remaining: number; candidates: MatchmakerCandidate[] } {
        const config = this._familyConfig;
        if (!this.isAdultHousehold()) return { open: false, notice: this.householdMarriageNotice().text, remaining: 0, candidates: [] };
        if (!config || config.matchmakerPrice === null) return { open: false, notice: MATCHMAKER_CLOSED_LABEL, remaining: 0, candidates: [] };
        const year = this._clock.state.currentYear;
        const used = this._rosterRead().filter((g) => matchmakerYearOf(g.id) === year).length;
        return { open: true, notice: '', remaining: Math.max(0, config.matchmakerPerYear - used), candidates: matchmakerCandidates(year, config) };
    }

    /** 媒人說親選一位（0~2）：未開放、本年額滿、選位無效都不改狀態 */
    public enrollMatchmakerSpouse(pick: number, options: { hallLevel?: number } = {}): SpouseSourceOutcome {
        const offer = this.matchmakerOffer();
        if (!this._familyConfig) return { ok: false, reason: 'no-config' };
        // 扣媒人禮金之前就擋
        if (!this.isAdultHousehold()) return { ok: false, reason: 'not-eligible' };
        if (!offer.open) return { ok: false, reason: 'not-open' };
        const chosen = offer.candidates[pick];
        if (!chosen) return { ok: false, reason: 'not-eligible' };
        if (this._rosterRead().some((g) => g.id === chosen.generalId)) return { ok: false, reason: 'duplicate', generalId: chosen.generalId };
        if (offer.remaining <= 0) return { ok: false, reason: 'year-limit' };
        // 媒人禮金實扣（PROG-2-9591）：先扣，納入失敗（上限等）就退回，失敗不改狀態
        const config = this._familyConfig;
        if (!config) return { ok: false, reason: 'no-config' };
        const price = config.matchmakerPrice ?? 0;
        if (price > 0 && !this._family.trySpendSilver(price, config.startingSilver)) return { ok: false, reason: 'silver-low' };
        const out = this.enrollGeneratedSpouse(matchmakerSlot(this._clock.state.currentYear, pick), options);
        if (!out.ok && price > 0) { this._family.creditSilver(price, config.startingSilver); return out; }
        return price > 0 ? { ...out, silver: { spent: price, balance: this._family.silverBalance(config.startingSilver) } } : out;
    }

    /** 舊檔對帳：名冊上有少年版標記卻沒家族紀錄者，補登「開局義子特例」（9194 開局少年改為義子） */
    private _reconcileStarterAdoptees(): void {
        // 第一年新流程的六少年只是投靠的孩子，不登記義子
        if (this._firstYearRework || isSixYouthRoster(this._roster.getAll())) return;
        for (const general of this._roster.getAll()) {
            if ((general as { youth?: unknown }).youth && general.id) this._family.seedStarterAdoptee(general.id, this._clock.state.totalSeasonsElapsed);
        }
    }

    /**
     * 人員占用登記（PROG-2-9207 OCC-M 中立版）：登記表只存 academy／mentorAssign／nursing；
     * 太守府、大廳任務、派遣、傭兵、歷練、待產重傷六處以唯讀轉接器查詢，狀態仍由各系統自己保管。
     */
    private readonly _occupancy: OccupancyService = new OccupancyService({
        readers: {
            governance: () => this._governance.map((a) => this._adaptedOccupancy(a.generalUid, a.task)),
            hallMission: () => this.hallBusyGeneralIds().map((id) => this._adaptedOccupancy(id, 'hallMission', 0, this._missionBackSeason(id))),
            dispatch: () => this._dispatch.active.map((a) => this._adaptedOccupancy(a.generalId, a.jobId, a.startedAtMs, a.dueAtMs)),
            mercenary: () => this._mercenaries.mercenaries.filter((m) => !!m.generalId).map((m) => this._adaptedOccupancy(m.generalId as string, m.uid)),
            // TODO(第二版)：歷練（doc_spec_1180）尚未實作，轉接器先回空
            expedition: () => [],
            // 待產（pregnancySeasonsLeft）；TODO(第二版)：重傷旗標待傷勢系統落地後併入
            medical: () => this._rosterRead().filter((g) => ((g as { pregnancySeasonsLeft?: number }).pregnancySeasonsLeft ?? 0) > 0).map((g) => this._adaptedOccupancy(g.id, 'pregnancy')),
        },
    });

    /**
     * 依占用矩陣判斷某人此刻不能做某活動（sortie／gov／hallMission／hallDispatch…）。
     * 只套登記表（學府、教官指派、哺乳）與待產；太守、大廳任務、派遣、傭兵各自管自己的忙碌，不在這裡重複擋。
     */
    private _assignBlocked(personId: string, activity: string): boolean {
        return !this._occupancy.checkAssign(personId, activity, MATRIX_GATED_KINDS).allowed;
    }

    // ───────────── 閒置武將季初提案（QLIFE-04，PROG-2-10347）─────────────
    private _idleHost: IdleProposalHost | null = null;
    private _idleSaved: unknown = undefined;
    /** 場景／技能顯示名解析（大廳掛 i18n；沒掛就顯示 id） */
    public idleNameResolver: ((kind: 'scene' | 'skill', id: string) => string) | null = null;

    /** 每季互動次數（QSOC-01 4.4.1）；提案准了只花 1 次，不占整季。額度尚未進存檔，讀檔後當季視為重置。 */
    private _interactionQuota = new InteractionQuota();
    private _idleQuota(): InteractionQuota {
        this._interactionQuota.onSeasonChange(this._clock.state.totalSeasonsElapsed);
        return this._interactionQuota;
    }
    /** 切磋（QLIFE-01 6.4）扣一次每季互動：與閒置互動共用同一份額度；有免費或額外次數回 true。 */
    public consumeDuelInteraction(): 'free' | 'extra' | 'needPurchase' | 'capReached' {
        return this._idleQuota().consume();
    }
    /** 目前季序（totalSeasonsElapsed），切磋結算鍵用。 */
    public get currentSeasonIndex(): number {
        return this._clock.state.totalSeasonsElapsed;
    }

    private _idleBusy(personId: string): boolean {
        return !this._occupancy.checkAssign(personId, 'hallMission').allowed
            || this._sortieSupport.strategistUid === personId || this._sortieSupport.deputyUid === personId
            || this._travel?.targetId === personId;
    }

    private _idleProposalHost(): IdleProposalHost {
        if (this._idleHost) return this._idleHost;
        const minAge = DEFAULT_IDLE_PROPOSALS.minAge;
        this._idleHost = new IdleProposalHost({
            season: () => this._clock.state.totalSeasonsElapsed,
            adults: () => {
                const nurturing = this._nurturingIds();
                return this._rosterRead()
                    .filter((g) => isAtLeast(g.age, minAge) && !this.isLivingInstructor(g.id) && checkDeployable(g, { nurturingIds: nurturing }).eligible)
                    .map((g) => {
                        const raw = percentView(g) as unknown as Record<string, unknown>;
                        const stats: Record<string, number> = {};
                        for (const key of ['str', 'int', 'lea', 'pol', 'cha']) stats[key] = Number(raw[key] ?? percentView(g).stats?.[key as 'str'] ?? 0);
                        return { id: g.id, name: g.name, gender: g.gender === '女' || g.gender === 'female' ? 'female' : 'male', personality: personalityTypeOf(g as unknown as Parameters<typeof personalityTypeOf>[0]), stats };
                    });
            },
            isBusy: (id) => this._idleBusy(id),
            skills: () => this._lifeSkills,
            consumeInteraction: () => { const r = this._idleQuota().consume(); return r === 'free' || r === 'extra'; },
            pairFriendship: (a, b) => this.pairAffinity(a, b),
            applyPairFriendship: (a, b, actionId) => { this.applyFriendshipAction(actionId, a, b); },
            applyAdopted: (id, actionId) => { this.applyFriendshipAction(actionId, id); },
            nameOf: (kind, id) => this.idleNameResolver?.(kind, id) ?? id,
        }, undefined, undefined, this._idleSaved);
        return this._idleHost;
    }

    /** 本季頭頂掛「舉手」標記、還在等回覆的武將 id */
    public idleProposalIds(): string[] { return this._idleProposalHost().pendingIds(); }

    /** 點到該武將時的提案泡泡；沒有待回覆提案回 null */
    public idleProposalView(generalId: string): IdleProposalView | null { return this._idleProposalHost().view(generalId); }

    /** 玩家回覆提案：准了＝只花 1 次互動＋好感；下次吧＝無懲罰、同季不再問。成功時自動存檔 */
    public async answerIdleProposal(generalId: string, accept: boolean): Promise<IdleAnswerResult> {
        const result = this._idleProposalHost().answer(generalId, accept);
        if (result.ok && this._autoSave && this._save) await this.save();
        return result;
    }

    private _settleIdleProposals(): IdleSettleResult[] { return this._idleProposalHost().settleAll(); }

    private _idleProposalSave(): IdleProposalSave | null { return this._idleHost ? this._idleHost.save() : normalizeIdleProposalSave(this._idleSaved); }

    private _restoreIdleProposals(raw: unknown): void {
        this._idleSaved = raw;
        this._idleHost = null;
    }

    private _adaptedOccupancy(personId: string, refId: string, since = 0, until: number | null = null): OccupancyRecord {
        return { personId, kind: 'governance', refId, since, until };
    }

    /** 套用 occupancy-matrix.json（PROG-2-9442）；缺欄位或規則不一致直接丟 OccupancyMatrixError（fail-fast） */
    public configureOccupancyMatrix(raw: unknown): OccupancyMatrixV1 {
        const matrix = parseOccupancyMatrix(raw);
        this._occupancy.setMatrix(matrix);
        return matrix;
    }

    /** 家族宿主：ServiceLoader 把它掛到本機 API 的 family.* 命令（配偶納入名冊，PROG-2-9582） */
    public get spouseHost(): FamilyHost {
        return {
            enrollGeneratedSpouse: (slot) => {
                const out = this.enrollGeneratedSpouse(slot);
                // 名冊與家族紀錄是重要狀態，納入成功就落盤（與轉蛋入帳同樣的自動存檔規則）
                if (out.ok && this._autoSave && this._save) this._saveQuietly();
                return out;
            },
            enrollBond: (generalId) => this._savedSpouse(this.enrollBondSpouse(generalId)),
            enrollDiplomatic: (nationId) => this._savedSpouse(this.enrollDiplomaticSpouse(nationId)),
            matchmakerOffer: () => this.matchmakerOffer(),
            enrollMatchmaker: (pick) => this._savedSpouse(this.enrollMatchmakerSpouse(pick)),
            enrollClanProposal: (proposalId) => this._savedSpouse(this.enrollClanProposalSpouse(proposalId)),
        };
    }

    /** 高門求親成婚（PROG-2-9193）：整合進 family.enrollSpouse（source: 'clan'）；聘禮依設定先讀不扣款，待銀兩錢包合併後再接 */
    public enrollClanProposalSpouse(proposalId: string, options: { hallLevel?: number } = {}): SpouseSourceOutcome {
        if (!this._familyConfig) return { ok: false, reason: 'no-config' };
        const proposal = this._marriageProposal;
        if (!proposal || proposal.id !== proposalId) return { ok: false, reason: 'not-eligible' };
        const spouse = buildSuitorGeneral(proposal);
        const out = this.enrollSpouse(spouse, options);
        if (!out.ok) return out;
        this._marriageProposal = null;
        return { ok: true, generalId: spouse.id };
    }

    private _savedSpouse(out: SpouseSourceOutcome): SpouseSourceOutcome {
        if (out.ok && this._autoSave && this._save) this._saveQuietly();
        return out;
    }

    /** 生活技能經驗帳本（QLIFE-03，PROG-2-10343）：人物頁與市井大街共用；存檔欄位 lifeSkills */
    private _lifeSkills: LifeSkillBook = new LifeSkillBook();

    public get lifeSkills(): LifeSkillBook { return this._lifeSkills; }

    /** 生活技能最小練習結算寫回（PROG-2-10555）：經驗經 applyPracticeResult 寫入帳本，成功才自動存檔 */
    public applyLifeSkillPractice(generalId: string, skillId: string, result: LifeSkillPracticeResult, cityActivity?: string): ApplyPracticeWithGrant {
        // 技能 id 不存在就直接擋下，不要先扣掉季練習次數
        if (!findLifeSkillDef(DEFAULT_LIFE_SKILLS, skillId)) {
            return { ok: false, reason: 'invalidSkill', save: undefined, skillId, gained: 0, expBefore: 0, expAfter: 0, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false, productGrant: null };
        }
        const season = this._practiceSeasonKey();
        const quota = this._devQuotaUnlimited ? { ok: true as const, state: this._practiceQuota } : consumePracticeQuota(this._practiceQuota, season, generalId, PRACTICE_QUOTA_CFG);
        if (!quota.ok) {
            return { ok: false, reason: 'quotaExhausted', save: undefined, skillId, gained: 0, expBefore: 0, expAfter: 0, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false, productGrant: null };
        }
        this._bumpLordDeed('practice');
        // 清貧共苦：上次季末發薪欠足時練習效率打折（PoorShareEffect，係數由 settleSeasonPayroll 更新）
        const effective = { ...result, exp: Math.round(result.exp * this._poorShare.coefficient) };
        const current = mergeLifeSkillsSave(this._lifeSkills.snapshot(), this._lifeWorks, this._practiceQuota, this._workQuota);
        const out = applyPracticeResult(current, generalId, skillId, effective);
        if (!out.ok || !out.save) return { ...out, productGrant: null };
        this._lifeSkills = new LifeSkillBook(undefined, undefined, splitLifeSkillsSave(out.save).exp);
        this._practiceQuota = quota.state;
        // 城市經驗（只在 ?cityTribute=1）：玩家的根據地；cityActivity 由呼叫端明講（烹飪、說書、擺攤），否則依 skill id
        const life = lifeCityActivityOf(skillId, cityActivity);
        this.recordCityActivity(null, life.actor, life.activityId, generalId, generalId === this._leadGeneralId || generalId === PROTAGONIST_PRACTICE_ID);
        this.reportYear1Goal({ type: 'learn-skill' });
        if (result.outcome !== 'fail') this._reportFirstYearCraft();
        this._noteOpeningAction(result.outcome === 'fail' ? null : skillId);
        this._noteLordBond(generalId, { kind: 'practice', target: skillId, result:result.outcome === 'success' ? 'success' : result.outcome === 'fail' ? 'fail' : 'even' });
        // 練習成品入庫意圖（每技能一種成品，依 outcome 查產出表；不合法或產出為 0 則為 null）。
        // 庫存寫入不在這裡做：呼叫端經 services().api.cmd('item.grant') 寫入（共用 API 唯一寫入口）。
        const grant = planPracticeProductGrant(skillId, result.outcome);
        if (this._autoSave && this._save) this._saveQuietly();
        return { ...out, productGrant: grant.ok ? { itemId: grant.itemId, count: grant.count } : null };
    }

    /** 沒有對應技能的店面小玩法：與練習共用每季次數，扣到就回 true；用完回 false */
    public consumeShopPlayQuota(generalId: string): boolean {
        if (this._devQuotaUnlimited) return true;
        const quota = consumePracticeQuota(this._practiceQuota, this._practiceSeasonKey(), generalId, PRACTICE_QUOTA_CFG);
        if (!quota.ok) return false;
        this._practiceQuota = quota.state;
        if (this._autoSave && this._save) this._saveQuietly();
        return true;
    }

    /** 開發旗標專用（?lifeProto&resetQuota=1，限本機預覽）：練習次數不設限。用旗標而非一次性清零，避免之後讀檔把次數蓋回去 */
    public devResetPracticeQuota(): void {
        this._devQuotaUnlimited = true;
        this._practiceQuota = emptyPracticeQuota();
    }
    private _devQuotaUnlimited = false;

    /** 專屬玩法成品入「我的作品」（PROG-2-12179）：入帳後自動存檔 */
    public addPracticeWork(input: Parameters<LifeWorksLedger['addPracticeWork']>[0]): LifeWork {
        const work = this._lifeWorks.addPracticeWork(input);
        if (this._autoSave && this._save) this._saveQuietly();
        return work;
    }

    /** 清貧共苦效率係數（上次季末發薪的旗標；未發薪前為 1） */
    private _poorShare: PoorShareEffect = { active: false, coefficient: 1 };
    private _applyPoorShare(hardTimes: boolean): void {
        const params = parsePoorShareParams(poorShareData);
        this._poorShare = params ? resolvePoorShare({ hardTimes }, params) : { active: false, coefficient: 1 };
    }

    /** 目前清貧效率係數（供 UI 與測試讀取） */
    public get poorShareEffect(): PoorShareEffect { return { ...this._poorShare }; }

    /** 生活技能練習本季剩餘次數（PROG-2-10555）：每位武將每季 quota 次，換季歸零 */
    public practiceRemaining(generalId: string): number {
        if (this._devQuotaUnlimited) return 99;
        return practiceRemaining(this._practiceQuota, this._practiceSeasonKey(), generalId, PRACTICE_QUOTA_CFG);
    }

    private _practiceSeasonKey(): string {
        const t = this.gameTime;
        return seasonKeyOf(t.currentYear, t.currentSeason);
    }

    /**
     * 首年目標的手藝步（只有新流程的目標表有對應步驟）：夏天起打工或練成一次算「打工練手藝」（不看等級）；
     * 春天只有行會雜差另算「找到活路」，一般打工不提早勾掉夏天那步。
     */
    private _reportFirstYearCraft(): Year1GoalDef[] {
        if (this._clock.state.currentSeason >= 2) return this.reportYear1Goal({ type: 'help-neighbor' });
        return guildErrandDone(this._workQuota, this._practiceSeasonKey()) ? this.reportYear1Goal({ type: 'learn-skill' }) : [];
    }

    /** 打工次數計數（存在 lifeSkills 保留鍵 __workQuota 下，見 LifeWorkQuota） */
    private _workQuota: PracticeQuotaState = emptyPracticeQuota();

    public get lifeWorkQuota(): PracticeQuotaState { return this._workQuota; }
    /** 本季公會雜差做過了沒 */
    public isGuildErrandDone(): boolean { return guildErrandDone(this._workQuota, this._practiceSeasonKey()); }

    /**
     * 打工結算寫回：記次數並加技能經驗，再自動存檔。與練習分開計數，不吃每季練習次數。
     * 工錢由 LifePurse 先寫進 economy，這裡的存檔會一併存到。
     */
    public commitLifeWork(generalId: string, skillId: string, exp: number, quota: PracticeQuotaState): void {
        this._workQuota = quota;
        const effective = Math.round(exp * this._poorShare.coefficient);
        const current = mergeLifeSkillsSave(this._lifeSkills.snapshot(), this._lifeWorks, this._practiceQuota, this._workQuota);
        const out = applyPracticeResult(current, generalId, skillId, { game: 'workshop', outcome: 'success', bonusRatio: 1, exp: effective });
        if (out.ok && out.save) this._lifeSkills = new LifeSkillBook(undefined, undefined, splitLifeSkillsSave(out.save).exp);
        this.recordCityActivity(null, 'general', 'work', generalId, generalId === this._leadGeneralId);
        this._reportFirstYearCraft();
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 只更新本季次數表並存檔（第一年餅攤等不給經驗的紀錄） */
    public commitLifeQuota(quota: PracticeQuotaState): void {
        this._workQuota = quota;
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 糧倉本季還可換得的糧（上限見 food-to-grain.json） */
    public granaryGrainLeft(): number {
        return Math.max(0, DEFAULT_FOOD_TO_GRAIN_CONFIG.perSeasonCapGrain - this._granaryGrainUsed());
    }

    /** 記糧倉本季已換糧量（負數為退回）。不寫檔，由呼叫端存檔 */
    public addGranaryGrain(delta: number): void {
        const season = this._practiceSeasonKey();
        const counts = this._practiceQuota.season === season ? this._practiceQuota.counts : {};
        this._practiceQuota = { season, counts: { ...counts, [GRANARY_QUOTA_KEY]: Math.max(0, this._granaryGrainUsed() + delta) } };
    }

    /** 糧倉換糧留痕：本季第一次換糧寫一筆武將日誌（同季重複 id 自動略過）。不寫檔 */
    public noteGranaryExchange(grain: number): void {
        const lead = this.leadGeneralId ?? this._roster.getAll()[0]?.id;
        this.recordJournal({
            entryId: `GRANARY-${this._clock.state.totalSeasonsElapsed}`,
            timestamp: seasonJournalTimestamp(this._clock.state),
            category: 'SYSTEM',
            relatedGeneralUids: lead ? [lead] : [],
            priority: 40,
            summary: `糧倉開張：庫房成品換成府庫糧草 ${grain}。`,
            summaryKey: 'life.granary.journal',
            summaryArgs: [String(grain)],
        });
    }

    private _granaryGrainUsed(): number {
        return this._practiceQuota.season === this._practiceSeasonKey() ? this._practiceQuota.counts[GRANARY_QUOTA_KEY] ?? 0 : 0;
    }

    /** 練習次數計數（存在 lifeSkills 保留鍵下，見 LifeSkillPracticeQuota） */
    private _practiceQuota: PracticeQuotaState = emptyPracticeQuota();

    /** 配方作品帳本（QLIFE-05，PROG-2-10361）：存在 lifeSkills 欄位的 lifeWorks 鍵下，不另開存檔欄位 */
    private _lifeWorks: LifeWorksLedger = new LifeWorksLedger();

    public get lifeWorks(): LifeWorksLedger { return this._lifeWorks; }

    /** 馬廄名駒（PROG-2-11944）：存檔欄位 stable（可缺省），舊檔缺值讀回空馬廄 */
    private _stable: StableSave = EMPTY_STABLE;

    public get stable(): StableSave { return this._stable; }

    /** 人生心願已領取的武將 id（存檔欄位 lifeWishClaimed，選填；舊檔缺值＝沒領，版號不升） */
    private _lifeWishClaimed: string[] = [];

    public get lifeWishClaimed(): string[] { return [...this._lifeWishClaimed]; }

    /**
     * 領取人生心願獎勵（線5）：未達成或已領回 false；達成才發獎（黃金交 grantGold，糧草併入軍備且不超過上限）並記已領。
     * friendIds 為可結交的武將候選（排除自己）；心願由 deriveWish 確定性推導，不另存。成功時自動存檔（若有開啟）。
     */
    public async claimLifeWish(
        generalId: string,
        input: { stats: Record<string, number>; friendIds: readonly string[] },
        grantGold: (amount: number) => void = () => {},
    ): Promise<{ ok: boolean; reason?: 'noWish' | 'alreadyClaimed' | 'notDone'; gold?: number; grain?: number }> {
        if (isLifeWishClaimed(this._lifeWishClaimed, generalId)) return { ok: false, reason: 'alreadyClaimed' };
        const wish = deriveWish(generalId, input.stats, LIFE_WISHES_CONFIG.seed, {
            skillIds: DEFAULT_LIFE_SKILLS.skills.map((s) => s.id),
            friendIds: input.friendIds,
        });
        if (!wish) return { ok: false, reason: 'noWish' };
        const done = isWishDone(wish, {
            skillLevel: (skillId) => this._lifeSkills.level(generalId, skillId, input.stats),
            affinity: (friendId) => this.pairAffinity(generalId, friendId),
        });
        if (!done) return { ok: false, reason: 'notDone' };
        const reward = lifeWishRewardOf(wish.kind);
        const food = Math.max(0, Math.min(this._military.foodCap, this._military.food + reward.grain) - this._military.food);
        this._military = { ...this._military, food: this._military.food + food };
        if (reward.gold > 0) grantGold(reward.gold);
        this._lifeWishClaimed = withLifeWishClaimed(this._lifeWishClaimed, generalId);
        if (this._autoSave && this._save) await this.save();
        return { ok: true, gold: reward.gold, grain: food };
    }

    /** 武將之間的知己／結親與子嗣（存檔欄位 lifeBonds、lifeChildren，選填；舊檔缺值＝空，版號不升） */
    private _lifeBonds: LifeBond[] = [];
    private _lifeChildren: LifeChild[] = [];
    /** 主公與武將互動明細與總結（存檔 lordDeeds、lordSum，選填；舊檔缺值＝空，版號不升）；只經下列四個介面讀寫 */
    private _lordDeeds: LifeProfileState = {};
    /** 史實關係底稿（不存檔；ServiceLoader 載入後交進來，沒載入就只看存檔裡發生的事） */
    private _lifeSeeds: RelationSeedTable = adaptRelationSeeds(null, null);
    public setLifeRelationSeeds(seeds: RelationSeedTable): void { this._lifeSeeds = seeds; }
    /** 親人被殺但查不到兇手（不產生仇人）的次數（記憶體計數，給除錯看） */
    public get lifeGrudgeMissCount(): number { return this._lifeGrudgeMiss; }
    private _lifeGrudgeMiss = 0;
    /** 讀一位武將的人生檔案（只供讀取）。不得用於價格、促銷。 */
    public lifeProfileOf(generalId: string): LifeProfile | null { return readLifeProfile(this._lordDeeds, generalId); }
    /** 同上，但還沒有紀錄（含舊存檔）時給預設檔案；不寫入存檔 */
    /** 人生檔案頁唯讀用：大事與關係（沒有紀錄回空陣列） */
    public lifeFileOf(generalId: string): Pick<LifeProfile, 'events' | 'relations'> {
        const p = this.lifeProfileOf(generalId);
        return { events: p?.events ?? [], relations: p?.relations ?? [] };
    }

    public lifeProfileOrDefaultOf(generalId: string): LifeProfile {
        return this.lifeProfileOf(generalId) ?? emptyLifeProfile(this._lifeTierOf(generalId, new Set(topInteractionIds(this._lordDeeds))));
    }

    /** 全城撞上紀錄（排作息時當 encounterLog 傳入；seasonIndex 用目前累計季數） */
    public lifeEncounterLog(): EncounterRecord[] { return readLifeEncounters(this._lordDeeds); }
    /** 把排出來的撞上併回存檔；today 是目前遊戲日，沒有新的也可呼叫（清過季的） */
    public recordLifeEncounters(records: readonly EncounterRecord[], today: number): void {
        recordLifeEncounters(this._lordDeeds, records, this._clock.state.totalSeasonsElapsed, today);
    }

    /** 主公與武將互動：完成處記一筆；內部出錯吞掉，不讓原動作失敗（season 取自時鐘，atSec 為牆上時間秒）。 */
    private _noteLordBond(rawId: string, input: Omit<LordDeedInput, 'season' | 'atSec'>): void {
        const key = this._lordBondKey(rawId);
        if (key === null) { this._lordBondMiss += 1; return; }
        try {
            lordBondRecordFn(this._lordDeeds, key, { ...input, season: this._clock.state.totalSeasonsElapsed, atSec: Math.floor(Date.now() / 1000) });
        } catch {
            // 記錄失敗不影響玩法
        }
    }

    /** 傳進來的代號轉正式武將 id（名冊 id 原樣；傭兵 uid 轉其武將 id）；查不到回 null。 */
    private _lordBondKey(raw: string): string | null {
        const rosterIds = new Set(this._roster.getAll().map((g) => g.id));
        const merc = new Map<string, string>();
        for (const m of this._mercenaries.mercenaries) if (m.generalId) merc.set(m.uid, m.generalId);
        return resolveLordBondId(raw, rosterIds, merc);
    }

    /** 查不到武將而沒記下的次數（記憶體計數，給除錯看）。 */
    public get lordBondMissCount(): number { return this._lordBondMiss; }
    private _lordBondMiss = 0;

    /** 唯一寫入點（完成處才記；失敗、取消、錢不夠不記）。 */
    public lordBondRecord(generalId: string, input: LordDeedInput): LordDeedRecordResult { return lordBondRecordFn(this._lordDeeds, generalId, input); }
    /** 停留計時（LordDwellTimer）結束時呼叫：只記 visit 與停留秒；內部出錯吞掉。 */
    public lordBondVisit(generalId: string, staySec: number): void { this._noteLordBond(generalId, { kind: 'visit', staySec }); }
    /** 查詢介面：最近幾筆（只供讀取）。 */
    public lordBondRecent(generalId: string, n: number, filter?: string | ((r: LordDeedRecord) => boolean)): LordDeedRecord[] {
        const key = this._lordBondKey(generalId);
        return key === null ? [] : lordBondRecentFn(this._lordDeeds, key, n, filter);
    }
    /** 查詢介面：總結與推算（favor、stayMinutes 只供讀取，不得用於玩法或付費推薦）。 */
    public lordBondSummary(generalId: string): LordDeedSummary {
        const key = this._lordBondKey(generalId);
        return lordBondSummaryFn(this._lordDeeds, key ?? '');
    }
    /** 人生檔案某段還差什麼才看得到（null＝已開放）；推算值只在這裡用。 */
    public lifeUnlockNeed(generalId: string, section: BioSection): UnlockNeed | null {
        return bioUnlockNeed(section, this.lordBondSummary(generalId));
    }
    /** 匯出介面：只含代號與數字。 */
    public lordBondExport(generalIds?: readonly string[]): string { return lordBondExportFn(this._lordDeeds, generalIds); }

    public get lifeBonds(): LifeBond[] { return this._lifeBonds.map((b) => ({ ...b })); }

    public get lifeChildren(): LifeChild[] { return this._lifeChildren.map((c) => ({ ...c })); }

    /** 生活圈事件紀錄（存檔欄位 lifeStory，選填；空不寫，舊檔缺值＝空，版號不升）；只更新記憶體，存檔時機沿用既有 */
    private _lifeStory: LifeStoryState = emptyLifeStory();
    /** 八卦已看與已領取（存檔欄位 lifeGossip，選填；空不寫）；claimed 目前只讀取，不發獎 */
    private _lifeGossip: LifeGossipState = emptyLifeGossip();
    /** 只在記憶體：本次進場內大事 id → big 位置，供前因對回位置；不存檔 */
    private readonly _lifeStoryCause = new LifeStoryCauseMemory();

    /** 生活圈事件紀錄（複本） */
    public get lifeStory(): LifeStoryState { return JSON.parse(JSON.stringify(this._lifeStory)) as LifeStoryState; }

    /** 八卦已看與已領取（複本） */
    public get lifeGossip(): LifeGossipState { return JSON.parse(JSON.stringify(this._lifeGossip)) as LifeGossipState; }

    /** 已在生活圈結親（lifeBonds 有配偶），或喪偶未滿再婚等待期；旗標關閉時本機既有資料仍算數，玩家提親名單與提親入口都據此排除。結拜（sworn）不受影響。 */
    public isLifeBondMarried(generalId: string): boolean {
        return lifeSpouseOf(this._lifeBonds, generalId) !== null || isLifeMourning(this._lifeBonds, generalId, this._clock.state.totalSeasonsElapsed);
    }

    /** 道場候補名單（唯讀）；子嗣不進武將名冊，不可招募 */
    public lifeDojoCandidates(): DojoCandidate[] { return dojoCandidatesOf(this._lifeChildren); }

    /**
     * 生活圈發生一件已結算的事：記入事件紀錄（兩人事進 pairs、大事進 big）。
     * 只改記憶體；內容有變才算。大事若有自動存檔就存一次，小事等既有的存檔時機。
     */
    /** 回信：「已回覆」標記與府庫扣款（economy）同一步寫進記憶體，之後同一份存檔帶出；回過或那件事已不在回 false，兩者都不動 */
    public replyLifeLetter(ref: LifeLetterRef, reply: LifeLetterReply, economy?: EconomySaveSlice): boolean {
        const out = markLifeLetterReplied(this._lifeStory, ref, reply);
        if (!out.changed) return false;
        this._lifeStory = out.state;
        if (economy) this.commitEconomySlice(economy);
        return true;
    }

    public recordLifeStory(happening: LifeHappening): void {
        const notes = lifeEventsOfHappening(this._lordDeeds, happening);
        for (const n of notes) this._noteLifeEvent([n.id], n.type, n.target);
        // 打工結算的存檔在發事件之前，這裡補存一次
        if (happening.kind === 'work' && notes.length > 0 && this._autoSave && this._save) this._saveQuietly();
        const causeIndex = this._lifeStoryCause.causeIndexOf(happening.causeId);
        const out = recordLifeStoryDetailed(this._lifeStory, happening, { causeIndex });
        if (!out.changed) return;
        this._lifeStory = out.state;
        if (out.bigAdded) this._lifeStoryCause.noted(happening.id, out.bigDropped, out.state.big.length);
        if (happening.weight === 'big' && this._autoSave && this._save) this._saveQuietly();
    }

    /** 八卦條目第一次看到：記下本季。已看過回 false；只改記憶體，不立刻存檔 */
    public markLifeGossipSeen(entryId: string): boolean {
        const next = markGossipSeen(this._lifeGossip, entryId, this._clock.state.totalSeasonsElapsed);
        if (next === this._lifeGossip) return false;
        this._lifeGossip = next;
        return true;
    }

    private _lifeBondPerson(generalId: string): LifeBondPerson | null {
        const general = this._rosterRead().find((g) => g.id === generalId);
        if (!general) return null;
        return {
            id: general.id,
            age: general.age,
            female: isFemale(general),
            fatherId: (general as BreedingGeneral).fatherId,
            motherId: (general as BreedingGeneral).motherId,
            unavailable: isMarriageBlocked(generalId) || this.isSpouse(generalId),
        };
    }

    private _applyLifeBond(aId: string, bId: string, step: typeof becomeConfidants, needsAdultHead = false): { ok: boolean; reason?: LifeBondReason | 'notInRoster' } {
        if (!isLifeBondsEnabled()) return { ok: false, reason: 'disabled' };
        const a = this._lifeBondPerson(aId);
        const b = this._lifeBondPerson(bId);
        if (!a || !b) return { ok: false, reason: 'notInRoster' };
        const out = step(this._lifeBonds, a, b, this.pairAffinity(aId, bId), this._clock.state.totalSeasonsElapsed);
        if (!out.ok) return { ok: false, reason: out.reason };
        // 當家檢查排在守喪等原因之後：其他條件都過了才說未成年
        if (needsAdultHead && !this.isAdultHousehold()) return { ok: false, reason: 'underage' };
        this._lifeBonds = out.bonds;
        if (this._autoSave && this._save) this._saveQuietly();
        return { ok: true };
    }

    /** 名冊上兩位武將好感達標結為知己 */
    public becomeLifeConfidants(aId: string, bId: string): { ok: boolean; reason?: LifeBondReason | 'notInRoster' } {
        return this._applyLifeBond(aId, bId, becomeConfidants);
    }

    /** 知己結親 */
    public marryLifeConfidants(aId: string, bId: string): { ok: boolean; reason?: LifeBondReason | 'notInRoster' } {
        const out = this._applyLifeBond(aId, bId, marryConfidants, true);
        if (out.ok) {
            this._noteLifeOath([aId, bId], 'married');
            if (this._roster.getAll().some((g) => g.id === aId || g.id === bId)) this._noteWeddingLines([aId, bId]);
        }
        return out;
    }

    /** 在名冊、未陣亡、未退役（教官卡）且成年才算可生子（雙親其中一位是當家也一樣） */
    private _lifeBondActive(generalId: string): boolean {
        const g = this._rosterRead().find((it) => it.id === generalId);
        return !!g && g.status !== 'dead' && !(g as { isMentorCard?: boolean }).isMentorCard && this.isAdultGeneral(generalId);
    }

    private _lastLifeBondBirths: LifeBirth[] = [];

    /** 最近一次換季新出生的子嗣（街上泡泡用；每次換季重算，旗標關閉時為空） */
    public get lastLifeBondBirths(): LifeBirth[] { return this._lastLifeBondBirths.map((b) => ({ ...b })); }

    /**
     * 換季結算生子（PROG-2-12663）：不靠玩家進街。只改記憶體，存檔由 advanceSeason 結尾那一次 save 一併寫入。
     * 旗標關閉時什麼都不做。一次跳多季會補齊，出生季＝到期那一季。
     */
    private _settleLifeBondBirths(currentSeason: number): void {
        this._lastLifeBondBirths = [];
        if (!isLifeBondsEnabled() || this._lifeBonds.length === 0) return;
        const out = settleLifeBirths(this._lifeBonds, this._lifeChildren, currentSeason, (id) => this._lifeBondActive(id));
        if (out.births.length === 0) return;
        this._lifeChildren = out.children;
        this._lastLifeBondBirths = out.births;
        this._noteLifeBirths(out.births);
    }

    /** 已結親的一對生子；子嗣只進道場候補名單 */
    public haveLifeBondChild(aId: string, bId: string): { ok: boolean; reason?: LifeBondReason; childId?: string } {
        if (!isLifeBondsEnabled()) return { ok: false, reason: 'disabled' };
        const out = haveLifeChild(this._lifeBonds, this._lifeChildren, aId, bId, this._clock.state.totalSeasonsElapsed, undefined, (id) => this._lifeBondActive(id));
        if (!out.ok) return { ok: false, reason: out.reason };
        this._lifeChildren = out.children;
        this._noteLifeBirths([out.child]);
        if (this._autoSave && this._save) this._saveQuietly();
        return { ok: true, childId: out.child.childId };
    }

    /** 收服名駒寫進馬廄：已擁有或資料表沒有此馬回 false；新收進且有自動存檔就存一次。 */
    public captureFamousHorse(horseId: string, data: FamousHorseData): boolean {
        return this.captureFamousHorseReason(horseId, data) === 'ok';
    }

    /** 同 captureFamousHorse，但回原因（ok／already_owned／not_found），供畫面給提示。規則與寫入方式不變。 */
    public captureFamousHorseReason(horseId: string, data: FamousHorseData): CaptureFamousHorseReason {
        const r = addFamousHorse(this._stable, horseId, data);
        if (r.ok === false) return r.reason === 'already_owned' ? 'already_owned' : 'not_found';
        this._stable = r.save;
        if (this._autoSave && this._save) this._saveQuietly();
        return 'ok';
    }

    /** 雜貨鋪市場狀態（季價、近期成交紀錄）：存檔欄位 groceryMarket，舊檔缺值讀回空市場 */
    private _groceryMarket: GroceryMarketSave = EMPTY_GROCERY_MARKET;

    public get groceryMarket(): GroceryMarketSave { return this._groceryMarket; }

    /** 寫入雜貨鋪市場狀態；有自動存檔就存一次 */
    public setGroceryMarket(save: GroceryMarketSave): void {
        this._groceryMarket = save;
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 盟軍援兵天下層存檔（規格 §5.8）：冷卻、請援次數、盟友來請、歷史；空狀態不寫，舊檔缺值補預設 */
    private _allyAid: AllyAidSave = createDefaultAllyAidSave();

    public get allyAid(): AllyAidSave { return this._allyAid; }

    /** 寫入盟軍援兵存檔；有自動存檔就存一次 */
    public setAllyAid(save: AllyAidSave): void {
        this._allyAid = save;
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 把一筆盟軍援兵事件記進季事件總線（邀請、拒絕等不改存檔的階段）；回傳入列事件 */
    public recordAllyAidEvent(stage: AllyAidEventStage, nationId: string, generalName?: string): WorldEvent[] {
        return this._pushWorldEvents([buildAllyAidWorldEvent({
            stage,
            season: this._clock.state.totalSeasonsElapsed,
            nationId,
            nationName: nationDef(nationId)?.name ?? nationId,
            ...(generalName !== undefined ? { generalName } : {}),
        })]);
    }

    /**
     * 盟友答應、戰鬥正式開始：寫入武將冷卻（commitAidStart，§5.5）並記「答應」「冷卻」事件。
     * 冷卻中或盟友兵力太薄回 ok=false，不改存檔、不記事件。
     */
    public commitAllyAid(battleId: string, nationId: string, generalId: string, generalName: string, nationTroops: number): { ok: boolean; reason?: 'cooldown' | 'troops_thin' } {
        const season = this._clock.state.totalSeasonsElapsed;
        const aidTuning = allyAidTuningData as unknown as AllyAidTuning;
        const result = commitAidStart(this._allyAid, battleId, nationId, generalId, season, { nationTroops, aidTuning, flowTuning: loadAllyAidFlowTuning() });
        if (!result.ok) return { ok: false, reason: result.reason };
        this._allyAid = result.allyAid;
        this._pushWorldEvents([
            buildAllyAidWorldEvent({ stage: 'accept', season, nationId, nationName: nationDef(nationId)?.name ?? nationId, generalName }),
            buildAllyAidWorldEvent({ stage: 'cooldown', season, nationId, nationName: nationDef(nationId)?.name ?? nationId, generalName, cooldownUntilSeason: season + aidTuning.cooldownSeasons }),
        ]);
        if (this._autoSave && this._save) this._saveQuietly();
        return { ok: true };
    }

    /** 戰後結算（§6）：更新存檔（冷卻、休養、歷史），並把到場、撤退、休養、被拖累記進事件；回傳邦交變化給呼叫端套用 */
    public settleAllyAidBattle(outcome: AidSettleOutcome, world: AidWorldRelations, generalName: string): AidSettleResult {
        // 同一場只結一次：邦交、冷卻與歷史不可重複套用
        if (this._allyAid.history.some((h) => h.battleId === outcome.battleId)) {
            return { world: { ...world }, allyAid: this._allyAid, relationDeltas: [], newsKeys: [], grudgeTriggered: false };
        }
        const result = settleAid(this._allyAid, world, outcome, { aidTuning: allyAidTuningData as unknown as AllyAidTuning, flowTuning: loadAllyAidFlowTuning() });
        this._allyAid = result.allyAid;
        const season = this._clock.state.totalSeasonsElapsed;
        const nationName = nationDef(outcome.nationId)?.name ?? outcome.nationId;
        const inputs = result.newsKeys.flatMap((key) => {
            const stage = allyAidStageFromNewsKey(key);
            return stage ? [buildAllyAidWorldEvent({ stage, season, nationId: outcome.nationId, nationName, generalName })] : [];
        });
        this._pushWorldEvents(inputs);
        if (this._autoSave && this._save) this._saveQuietly();
        return result;
    }

    /** 出征編制「邀請」已有人答應、但戰鬥尚未開始的盟軍（不進存檔；開戰時才 commit 冷卻） */
    private _pendingAlly: { nationId: string; generalId: string; generalName: string; troop: string; nationTroops: number } | null = null;

    public get pendingAlly(): Readonly<{ nationId: string; generalId: string; generalName: string }> | null { return this._pendingAlly; }

    public clearPendingAlly(): void { this._pendingAlly = null; }

    /**
     * 出征編制右上「邀請」：對所有盟友發出邀請，先答應者來（§4.3）。
     * 只擲回覆與記事件，不寫冷卻；答應者暫存到 _pendingAlly，開戰時由 takePendingAlly 才 commit。
     * 一場只來一位：已有待命盟軍時不再邀請（回 already）。
     */
    public inviteAllyAid(): { status: 'none' | 'already' | 'declined' | 'accepted'; nationName?: string; generalName?: string } {
        this._dropStalePendingAlly();
        if (this._pendingAlly) return { status: 'already', nationName: nationDef(this._pendingAlly.nationId)?.name, generalName: this._pendingAlly.generalName };
        const allies = buildAllyAidAllies(this._rivals.nations, (id) => nationDef(id)?.name ?? id, this.occupiedGeneralIds());
        if (allies.length === 0) return { status: 'none' };
        const season = this._clock.state.totalSeasonsElapsed;
        const out = sendAllyAidRequest({
            battleId: `invite-${season}-${this._allyAid.history.length}`,
            allies,
            ctx: { season, cooldowns: this._allyAid.generalCooldowns, aidTuning: allyAidTuningData as unknown as AllyAidTuning, flowTuning: loadAllyAidFlowTuning() },
        });
        for (const ally of allies) this.recordAllyAidEvent('invite', ally.nationId);
        if (!out.winner || !out.winner.response.generalId) {
            for (const ally of allies) this.recordAllyAidEvent('decline', ally.nationId);
            return { status: 'declined' };
        }
        const { nationId, response } = out.winner;
        const generalId = response.generalId as string;
        const generalName = this.adultTemplateOf(generalId)?.name ?? generalId;
        const nation = this._rivals.nations.find((n) => n.id === nationId);
        this._pendingAlly = { nationId, generalId, generalName, troop: allyTroopTypeOf(response.troopType), nationTroops: nation?.troops ?? 0 };
        return { status: 'accepted', nationName: nationDef(nationId)?.name ?? nationId, generalName };
    }

    /**
     * 待命盟軍已不再是盟友（滅亡、背盟、解盟、宣戰等）：作廢。判定同 buildAllyAidAllies（已結盟且未滅亡）。
     * 邀請不扣資源、冷卻與次數只在 commitAllyAid 才寫，所以作廢不退款、不寫任何東西。
     */
    private _dropStalePendingAlly(): void {
        const id = this._pendingAlly?.nationId;
        if (!id) return;
        const nation = this._rivals.nations.find((n) => n.id === id);
        if (!nation || nation.fallen || !nation.allied) this._pendingAlly = null;
    }

    /**
     * 開戰時取走待命盟軍：此時才 commitAllyAid（寫冷卻、記答應事件）；冷卻或兵力不足則放棄。
     * 回傳戰場入口參數（一場只一位，取走後清空）；沒有待命盟軍回 null。
     */
    public takePendingAlly(enemyNationId?: string): { generalName: string; nationName: string; troop: string; ref: { battleId: string; nationId: string; generalId: string; enemyNationId?: string } } | null {
        this._dropStalePendingAlly();
        const pending = this._pendingAlly;
        if (!pending) return null;
        this._pendingAlly = null;
        // 歷史有上限，長度會停住：尾碼讓每場編號不同（去重才不會誤殺下一場）
        const battleId = `ally-${this._clock.state.totalSeasonsElapsed}-${this._allyAid.history.length}-${pending.nationId}-${Date.now().toString(36)}`;
        const committed = this.commitAllyAid(battleId, pending.nationId, pending.generalId, pending.generalName, pending.nationTroops);
        if (!committed.ok) return null;
        return { generalName: pending.generalName, nationName: nationDef(pending.nationId)?.name ?? pending.nationId, troop: pending.troop, ref: { battleId, nationId: pending.nationId, generalId: pending.generalId, ...(enemyNationId ? { enemyNationId } : {}) } };
    }

    /**
     * 戰後把戰場事實交給 settleAllyAidBattle，並把邦交變化寫回勢力世界。
     * 立功與嚴重度依總 PM 12/12 定案：贏 merit=true、severity=0；輸 merit=false、severity=0.5（allyAidResultFacts）。
     */
    public settleAllyAidFromBattle(
        ref: { battleId: string; nationId: string; generalId: string; generalName: string; enemyNationId?: string },
        report: { deployed: boolean; status: AidAllyStatus },
        result: 'win' | 'lose' | 'cancelled',
        playerRetreated = false,
    ): AidSettleResult {
        const nation = this._rivals.nations.find((n) => n.id === ref.nationId);
        const enemy = ref.enemyNationId ? this._rivals.nations.find((n) => n.id === ref.enemyNationId) : undefined;
        const traits = (lordPersonalityData.nations as unknown as Record<string, { personality?: Record<string, number> }>)[ref.nationId]?.personality ?? {};
        const pick = (axis: string): number => (typeof traits[axis] === 'number' ? traits[axis] : 50);
        const facts = allyAidResultFacts(result);
        const outcome: AidSettleOutcome = {
            battleId: ref.battleId, nationId: ref.nationId, generalId: ref.generalId,
            season: this._clock.state.totalSeasonsElapsed, result,
            deployed: report.deployed, allyStatus: report.status, merit: facts.merit, playerRetreated,
            ...(ref.enemyNationId ? { enemyNationId: ref.enemyNationId } : {}),
            severity: facts.severity,
            persona: { charm: pick('charm'), ambition: pick('ambition'), honor: pick('honor') },
        };
        const settled = this.settleAllyAidBattle(outcome, { playerRelation: nation?.relation ?? 0, ...(enemy ? { enemyRelationToAlly: enemy.relation } : {}) }, ref.generalName);
        if (nation) this._rivals = { nations: this._rivals.nations.map((n) => (n.id === ref.nationId ? { ...n, relation: settled.world.playerRelation } : n)) };
        return settled;
    }

    /** 人員占用宿主：ServiceLoader 把它掛到本機 API 的 occupancy.* 命令 */
    public get occupancyHost(): OccupancyHost {
        return { service: this._occupancy };
    }

    /** 這位武將是不是學府學生（大事紀定情／提親／成親類要排除）。占用登記遇衝突會略過，所以學府紀錄也一起看 */
    public isAcademyStudent(generalId: string): boolean {
        const record = this._academyRecord;
        return (isAcademyRecordActive(record) && record!.committed.childId === generalId)
            || this._occupancy.recordsOfKind('academy').some((held) => held.personId === generalId);
    }

    /** 登記表中被占用的武將 id（academy／mentorAssign）；任務牆、派遣、傭兵候選清單用它排除 */
    public occupiedGeneralIds(): Set<string> {
        return this._occupancy.registeredIds();
    }

    /**
     * 學府紀錄的唯一寫入口：同步把「修業中」對帳到占用登記表（進行中且未結業＝academy 占用，其餘釋放）。
     * 紀錄本身是修業權威，登記表只是投影，所以這裡在宿主內直接對帳；衝突（那人已被別處占用）只略過、不擋修業。
     * TODO(PROG-2-9191)：入學入口改接 task 後，由 occupancy.acquire 命令擋下已忙碌者。
     */
    private _setAcademyRecord(record: PersistedAcademyRecord | null): void {
        this._academyRecord = record;
        if (!record) this._academyLessonsCounted.clear();
        const childId = isAcademyRecordActive(record) ? record!.committed.childId : null;
        // 連線券來源（SUP-11）：過了學期評核（第 12、24 回合）各領一份；冪等鍵含回合，重複寫紀錄不會重領
        if (childId && record) void this._claimSupportTickets(termTicketClaims(childId, record.committed.currentTurn));
        for (const held of this._occupancy.recordsOfKind('academy')) {
            if (held.personId !== childId) this._occupancy.release({ personId: held.personId, kind: 'academy', refId: held.refId });
        }
        if (!childId) return;
        try {
            this._occupancy.acquire({ personId: childId, kind: 'academy', refId: this._academyOccupancyRef(childId), since: this._clock.state.totalSeasonsElapsed });
        } catch (error) {
            console.warn('[GameSession] 學府占用登記略過', error instanceof Error ? error.message : error);
        }
    }

    /**
     * 學府占用的 refId（PROG-2-9215）：與任務框架共用同一個值（學府任務實例的 occupancyRef），OCC 與 QST 不會各登記一筆。
     * 沒有對應的進行中任務（舊存檔尚未遷移）時沿用舊值 academy:<childId>。
     */
    private _academyOccupancyRef(childId: string): string {
        const task = this._questState.instances.find((i) => i.taskKind === 'academy'
            && (i.state === 'ACTIVE' || i.state === 'PAUSED') && i.actors.indexOf(childId) >= 0 && !!i.occupancyRef);
        return task?.occupancyRef ?? `academy:${childId}`;
    }

    /** 學府宿主：ServiceLoader 把它掛到本機 API 的 save.read／save.write（domain=academy）與 rng.issueSeed */
    public get academyHost(): AcademyHost {
        return {
            port: this,
            persist: async (via) => { if (this.hasSaveService) await this.save(via); },
            clanUuid: () => this.clanUuid,
            graduate: (generalId, snapshot, io) => this.graduateFromAcademyVia(generalId, snapshot, io),
        };
    }

    /** 技能宿主：持有存在武將名冊、學習權威由場景綁定；ServiceLoader 把它掛到本機 API 的 skill.* 命令 */
    public get skillHost(): SkillHost {
        if (!this._skillHost) {
            // 穩定物件：換學習權威時重建服務，但已掛到 API 的 host 不會過期
            const ensure = (): SkillService => this._ensureSkillService();
            this._skillHost = { get service(): SkillService { return ensure(); } };
        }
        return this._skillHost;
    }

    private _ensureSkillService(): SkillService {
        if (!this._skillService) {
            const store = new GeneralSkillStore({
                find: (id) => this._roster.getAll().find((g) => g.id === id),
                replace: (general) => this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === general.id ? general : g))),
            });
            this._skillService = new SkillService({ registry: defaultSkillRegistry(), store, authority: this._skillAuthority });
        }
        return this._skillService;
    }

    /** 綁定共通 API 入口（ServiceLoader 建好本機 API 後呼叫）；沒綁定時（純單元測試）退回直接呼叫同一個技能服務 */
    public setSkillApi(client: IApiClient | null): void {
        this._skillApi = client;
    }

    /** 學習權威（TP、槽位）；尚未接培育 TP 前為 null，skill.learn 回 E611（見卡 notes） */
    public setSkillLearnAuthority(authority: SkillLearnAuthority | null): void {
        this._skillAuthority = authority;
        this._skillService = null;
    }

    private async _grantSkills(generalId: string, skillIds: readonly string[], source: string, idemKey: string, io: AcademyGraduateIo | null = null): Promise<void> {
        if (skillIds.length === 0) return;
        const holder = { kind: 'general' as const, id: generalId };
        if (!this._skillApi) {
            this._ensureSkillService().grant(holder, skillIds, source);
            return;
        }
        // 命令處理器裡：直呼 skill.grant 處理器（失敗會拋 ApiError），不排佇列
        if (io) { await io.invoke('skill.grant', { holder, skillIds: [...skillIds], source }); return; }
        const res = await this._skillApi.cmd('skill.grant', { holder, skillIds: [...skillIds], source }, { idemKey });
        if (isApiFail(res)) throw new Error(`[GameSession] skill.grant 失敗 ${res.errorCode} ${res.reason}：${res.message}`);
    }

    /** 對武將使用延壽丹（E-6，PROG-2-1347）：壽命上限 +3 與已服顆數寫回名冊並自動存檔；不成立時不扣道具 */
    public async useLongevityPillOnGeneral(generalId: string): Promise<LongevityPillUseResult | { readonly ok: false; readonly reason: 'no-general' }> {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general) return { ok: false, reason: 'no-general' };
        const result = useLongevityPill(this._inventory, general);
        if (!result.ok) return result;
        this._setInventory(result.inventory);
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? { ...g, maxLifespan: result.maxLifespan, longevityPillCount: longevityPillsUsed(general) + 1 } : g)));
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /**
     * 結義傭兵成功（KIN-06 / 事件 mercenary-oath）：與出戰主將記為義兄弟（DYNAMIC_SWORN）。
     * 暫定：規格未寫結義對象，先以出戰主將為對象；沒有主將或就是同一人時回傳 null。有新增才自動存檔。
     */
    public async recordMercenaryOath(generalUid: string): Promise<DynamicRelationResult | null> {
        const lead = this._leadGeneralId;
        if (!lead || lead === generalUid) return null;
        const result = this.dynamicRelations.record('mercenary-oath', generalUid, lead, this._clock.state.totalSeasonsElapsed);
        if (result.ok && result.created && this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /** 轉蛋各池保底計數（唯讀副本） */
    /** 子嗣女兒清單（唯讀副本，FEM-06） */
    public get daughters(): DaughterRecord[] {
        return [...this.femaleSystemState.daughters];
    }

    /** 新增一位子嗣女兒；id 重複回傳 false、不改狀態。 */
    public async addDaughter(record: DaughterRecord): Promise<boolean> {
        if (!this._appendDaughter(record)) return false;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    private _appendDaughter(record: DaughterRecord): boolean {
        const current = this.femaleSystemState;
        if (current.daughters.some((d) => d.id === record.id)) return false;
        this._femaleSystem = { ...current, daughters: [...current.daughters, { ...record }] };
        return true;
    }

    /** 已滿 14 歲、尚未選路線、還活著的女兒（PROG-2-1787）；名字取自名冊 */
    public get daughtersAwaitingChoice(): DaughterAwaitingRoute[] {
        return this._liveDaughters(daughtersAwaitingRoute(this.daughters));
    }

    private _liveDaughters(records: readonly DaughterRecord[]): DaughterAwaitingRoute[] {
        const roster = this._roster.getAll();
        const result: DaughterAwaitingRoute[] = [];
        for (const record of records) {
            const general = roster.find((g) => g.id === record.id);
            if (general && !isGeneralDead(general)) result.push({ id: record.id, name: general.name });
        }
        return result;
    }

    /** 女兒滿 14 歲後選路線；成功才寫回並存檔，失敗回傳原因且不改狀態。 */
    public async assignDaughterRouteFor(daughterId: string, route: DaughterRoute): Promise<AssignDaughterResult | { ok: false; reason: 'NOT_FOUND' }> {
        const current = this.femaleSystemState;
        const target = current.daughters.find((d) => d.id === daughterId);
        if (!target) return { ok: false, reason: 'NOT_FOUND' };
        const result = assignDaughterRoute(target, route);
        if (!result.ok) return result;
        this._femaleSystem = {
            ...current,
            daughters: current.daughters.map((d) => (d.id === daughterId ? result.daughter : d)),
        };
        // 暫定：選路線才定職能，同步到名冊武將；後宮女官職能待裁決，維持出生時的職能（PROG-2-1787）
        const role = result.daughter.role;
        if (role) {
            this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === daughterId ? { ...g, role } : g)));
        }
        if (this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /**
     * 年度掛點（FEM-06）：女兒每年長一歲，回傳本年剛滿 14 歲的女兒（給 UI 排分流提示）。
     * 季度推進的年末結算走 _tickDaughtersOneYear；本函式只改女兒年齡，不發事件。
     */
    public async onYearAdvanced(): Promise<DaughterRecord[]> {
        const hadDaughters = this.femaleSystemState.daughters.length > 0;
        const newlyOfAge = this._tickDaughtersOneYear();
        if (hadDaughters && this._autoSave && this._save) {
            await this.save();
        }
        return newlyOfAge;
    }

    private _tickDaughtersOneYear(): DaughterRecord[] {
        const current = this.femaleSystemState;
        const { daughters, newlyOfAge } = advanceDaughtersOneYear(current.daughters);
        if (daughters.length > 0) this._femaleSystem = { ...current, daughters };
        return newlyOfAge;
    }

    /** 女性來源系統狀態的唯讀副本（傭兵池／救美刷新時間、送禮好感） */
    public get femaleSystemState(): FemaleSystemState {
        return normalizeFemaleSystemState(this._femaleSystem);
    }

    /** 送禮：回傳該武將更新後的好感（0~100） */
    public giftFemale(uid: string, giftValue: number): number {
        const before = this._femaleSystem.giftAffection[uid] ?? 0;
        this._femaleSystem = giftToFemale(this._femaleSystem, uid, this._allowSeasonFriendship(uid, giftValue, 'gift'));
        this._recordSeasonFriendship(uid, (this._femaleSystem.giftAffection[uid] ?? 0) - before, 'gift');
        // 首年目標「第一次親子談話」的替代判定：府內送禮算一次
        if (giftValue > 0) {
            this.reportYear1Goal({ type: 'home-gift' });
            this._bumpLordDeed('gift');
        }
        return this._femaleSystem.giftAffection[uid] ?? 0;
    }

    /** 這位能不能讓當家請他喝酒／送他酒：'household'＝當家未成年、'guest'＝對方未成年、null＝可以 */
    public wineRefusal(generalId: string): 'household' | 'guest' | null {
        if (!this.isAdultHousehold()) return 'household';
        return this.isAdultGeneral(generalId) ? null : 'guest';
    }

    /** 這件作品是酒而送不得的原因；不是酒或可以送回 null */
    public wineGiftRefusal(generalId: string, workUid: string): 'household' | 'guest' | null {
        const work = this._lifeWorks.work(workUid);
        if (!work || !giftTagsOfSkills(work.makers.map((m) => m.skillId)).includes(WINE_GIFT_TAG)) return null;
        return this.wineRefusal(generalId);
    }

    /**
     * 把生活作品送給武將（送人）：好感增量依品質、對口、愛好算（見 GiftWorkAffection）；作品從帳本移出。
     * 傳家寶或找不到作品回 null。reactionTag 是作品第一個送禮 tag，給反應台詞用（沒有 tag 就不說）。
     */
    public async giftLifeWork(generalId: string, workUid: string): Promise<{ delta: number; level: GiftWorkLevel; affection: number; reactionTag: string | null } | null> {
        const work = this._lifeWorks.work(workUid);
        if (!work || work.heirloom) return null;
        const makerSkills = work.makers.map((m) => m.skillId);
        const tags = giftTagsOfSkills(makerSkills);
        // 含酒的作品：當家或對方未成年都不能送（作品留在帳本）
        if (tags.includes(WINE_GIFT_TAG) && this.wineRefusal(generalId)) return null;
        // 本季好感已滿：不扣作品
        if (this.seasonFriendshipRoom(generalId) === 0) { this._noticeSeasonFull(generalId); return null; }
        const { result, renew, delta: wanted } = this._giftWorkTotal(generalId, work);
        this._lifeWorks.take(workUid);
        const before = this._femaleSystem.giftAffection[generalId] ?? 0;
        const affection = this.giftFemale(generalId, wanted);
        const delta = Math.min(wanted, affection - before);
        this._noteLordBond(generalId, { kind: 'gift', target: work.recipeId, ...(renew > 0 ? { result: 'success' } : {}) });
        this._emit(GAME_SESSION_EVENTS.LifeWorkGifted, { generalId });
        if (this._autoSave && this._save) await this.save();
        return { delta, level: result.level, affection, reactionTag: tags[0] ?? null };
    }

    /** 傭兵池到期才刷新：未到期回傳 null；到期則記下時間戳並抽出女性池 */
    public refreshFemalePoolIfDue(candidates: readonly PoolCandidate[], nowMs: number, random: () => number, size = 4): string[] | null {
        const last = this._femaleSystem.poolRefreshedAtMs;
        if (last !== null && !isFemalePoolRefreshDue(last, nowMs)) return null;
        const poolIds = drawFemalePool(candidates, size, random);
        this._femaleSystem = { ...this._femaleSystem, poolRefreshedAtMs: nowMs, poolIds };
        return poolIds;
    }

    /**
     * 傭兵女將池（PROG-2-1790）：到期就重抽一批，回傳本批還能招的人與刷新倒數。
     * 只收 §F 的 SR~N；已在名冊、已是傭兵或還在冷卻的武將不列入。武將資料還沒載入時不刷新，避免空池鎖 8 小時。
     */
    public femalePoolStatus(generals: readonly GeneralConfig[], nowMs: number): { ids: string[]; remainingMs: number } {
        const taken = new Set([...this._roster.getAll().map((g) => g.id), ...this._mercenaries.mercenaries.map((m) => m.generalId)]);
        const open = (ids: readonly string[]): string[] => this.availablePoolGeneralIds(ids.filter((id) => !taken.has(id)));
        if (generals.length > 0) {
            const eligible = generals.filter((g) => {
                const rarity = rarityOfTemplate(g);
                return rarity === 'R' || rarity === 'SR';
            });
            const openIds = new Set(open(eligible.map((g) => g.id)));
            this.refreshFemalePoolIfDue(eligible.filter((g) => openIds.has(g.id)), nowMs, this._random);
        }
        const last = this._femaleSystem.poolRefreshedAtMs;
        return { ids: open(this._femaleSystem.poolIds), remainingMs: last === null ? 0 : femalePoolRemainingMs(last, nowMs) };
    }

    /** 上次民間尋訪的時間（毫秒）；沒去過是 null（招賢館畫面算還要等多久） */
    public get dungeonRescueRefreshedAtMs(): number | null {
        return this._femaleSystem.rescueRefreshedAtMs;
    }

    /** 地下城救美：未到 8 小時回傳 null；到期則記下時間戳並擲出結果 */
    public rollDungeonRescueIfDue(nowMs: number, random: () => number): RescueOutcome | null {
        const last = this._femaleSystem.rescueRefreshedAtMs;
        if (last !== null && !isRescueRefreshDue(last, nowMs)) return null;
        this._femaleSystem = { ...this._femaleSystem, rescueRefreshedAtMs: nowMs };
        return rollDungeonRescue(random);
    }

    /**
     * 民間尋訪（PROG-2-1788）：到期才擲結果，救回的女將入名冊並記 DUNGEON 來源；
     * 還沒刷新時回傳剩餘時間，不改任何狀態。
     */
    public async performDungeonRescue(nowMs: number): Promise<DungeonRescueResult> {
        const last = this._femaleSystem.rescueRefreshedAtMs;
        const outcome = this.rollDungeonRescueIfDue(nowMs, this._random);
        if (!outcome) return { ok: false, remainingMs: rescueRefreshRemainingMs(last as number, nowMs) };
        const general = buildRescuedGeneral(outcome, `rescue-${nowMs}`, this._random);
        const source = createFemaleSource('DUNGEON', RESCUE_QUALITY[outcome], this._clock.state.totalSeasonsElapsed);
        this._femaleSources = { ...this._femaleSources, [general.id]: source };
        this.enrollGenerals([general]);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, outcome, general, source };
    }

    /**
     * 入學當日女將保底（doc_spec_1495 §6.2／§6.5）：名冊沒有在世女武將時，強制觸發一次民間美女事件入冊。
     * 免費、不耗開蒙禮；同孩子 id 固定、帶標記，重讀存檔不會重複觸發。
     */
    public async ensureEnrollmentBeauty(childId: string): Promise<EnrollmentBeautyResult> {
        const result = checkEnrollmentBeauty(this._roster.getAll(), childId, this._random);
        if (!result.triggered || !result.general) return result;
        const source = createFemaleSource('DUNGEON', RESCUE_QUALITY.commoner, this._clock.state.totalSeasonsElapsed);
        this._femaleSources = { ...this._femaleSources, [result.general.id]: source };
        this.enrollGenerals([result.general]);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    public get gachaPityBook(): Readonly<GachaPityBook> {
        return normalizeGachaPityBook(this._gachaPity);
    }

    /** 轉蛋資料版本號；任何寫入（含讀檔、新遊戲、世代成就入帳）都會讓它改變 */
    public get gachaRevision(): number {
        return this._gachaRevision;
    }

    /** 轉蛋錢包（唯讀副本）；null 代表存檔沒有 */
    public get gachaWalletSave(): Readonly<GachaWalletSave> | null {
        return this._gachaWallet ? { ...this._gachaWallet } : null;
    }

    /** 覆寫轉蛋錢包；不寫存檔，由呼叫端決定何時 save */
    public setGachaWalletSave(wallet: Readonly<GachaWalletSave>): void {
        this._gachaWallet = normalizeGachaWalletSave(wallet);
        this._gachaRevision += 1;
    }

    /** 覆寫轉蛋保底表；不寫存檔，由呼叫端決定何時 save */
    public setGachaPityBook(book: Readonly<GachaPityBook>): void {
        this._gachaPity = normalizeGachaPityBook(book);
        this._gachaRevision += 1;
    }

    /**
     * 試用券招募（MERC-02）：消耗背包 1 張試用券，產生 Trial 傭兵並建立薪水紀錄，自動存檔。
     * uid 已存在、無試用券或武將 id 為空時拒絕，失敗不改任何狀態。uid 由呼叫端提供。
     */
    public async hireTrialMercenary(uid: string, template: GeneralConfig): Promise<HireTrialResult> {
        const wallet = { trialTickets: this.itemCount(ITEM_TRIAL_TICKET) };
        if (this._mercenaries.mercenaries.some((m) => m.uid === uid)) {
            return { ok: false, reason: 'uid-taken', wallet };
        }
        // 未成年不可當傭兵（年齡不明不放行）：在扣券之前擋下
        if (!isAdultAge(template.age)) return { ok: false, reason: 'underage', wallet };
        // 陣亡者不能再被試用招募（靈卡查得到就擋；快取要先重算，免得換季後才剛歸檔）
        await this._syncLocalDeadIds();
        if (this.isLocallyDead(template.id)) return { ok: false, reason: 'dead', wallet };
        const result = useTrialTicket(wallet, uid, statsOfTemplate(template), template.id);
        if (!result.ok || !result.mercenary) {
            return result;
        }
        const inventory = consumeItem(this._inventory, ITEM_TRIAL_TICKET);
        if (!inventory) {
            return { ok: false, reason: 'no-ticket', wallet };
        }
        this._setInventory(inventory);
        this._mercenaries = {
            ...this._mercenaries,
            mercenaries: [...this._mercenaries.mercenaries, result.mercenary],
            upkeep: [...this._mercenaries.upkeep, createUpkeepState(uid)],
        };
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        return result;
    }

    public get femaleSources(): Readonly<Record<string, FemaleSource>> {
        return normalizeFemaleSourcesMap(this._femaleSources);
    }

    public get tallyCards(): Readonly<Record<string, TigerTallyCard>> {
        return { ...this._tallyCards };
    }

    /** 統一物件庫的原始列（唯讀副本）；寶頁依武將 uid 篩出一般裝備 */
    public get inventoryRecords(): readonly InventoryRecord[] {
        return this._inventoryRecords.map((record) => ({ ...record }));
    }

    /** 最近一次回收的限時道具列（唯讀副本）；沒有回收時為空陣列。 */
    public get lastExpiredInventory(): readonly InventoryRecord[] {
        return this._lastExpiredInventory.map((record) => ({ ...record }));
    }

    /**
     * 回收已過期的限時道具列（PROG-2-1364）。永久列與格式不合的 expiresAt 保留。
     * @returns 本次被回收的列；同時更新 lastExpiredInventory。
     */
    public sweepExpiredInventory(nowMs: number): InventoryRecord[] {
        const { kept, expired } = sweepExpiredRecords(this._inventoryRecords, nowMs);
        if (expired.length > 0) this._inventoryRecords = kept;
        this._lastExpiredInventory = expired;
        return expired.map((record) => ({ ...record }));
    }

    /** 穿戴一般裝備（PROG-2-1040）：可否放入由一般裝備定義表的槽位判斷；成功才寫回物件庫列 */
    public equipGear(gearUid: string, generalUid: string, slotId: EquipSlot): GearEquipResult {
        const gearDefId = this._inventoryRecords.find((r) => r.Inventory_ID === gearUid)?.Gear_ID ?? '';
        const old = gearBindOn() ? boundGearReplacedBy(this._inventoryRecords, generalUid, slotId, gearUid) : undefined;
        const occupied = gearBindOn() && hasEquippedInSlot(this._inventoryRecords, generalUid, slotId);
        const result = equipGearFlow(this._inventoryRecords, gearUid, generalUid, slotId, (record, slot) => gearDefinitionOf(record.Gear_ID)?.slot === slot);
        if (result.ok) {
            if (old?.isLocked === true) return { ok: false, reason: 'OLD_LOCKED' };
            this._inventoryRecords = result.records;
            // 舊的已被換下（倉庫裡、未鎖定），當場分解
            if (old) this._decomposeReplaced(old.Inventory_ID);
            // 賞賜：替武將穿上裝備／寶物（PROG-2-9954）。裝備卸不下來時，只有空格第一次穿上算賞賜，換裝不重領
            if (!occupied) this.applyFriendshipAction(slotId === 'TREASURE' ? 'reward_grant_treasure' : 'reward_grant_equipment', generalUid);
            noteEventCues(() => [{ kind: 'praised', speakers: [generalUid] }]);
            this._noteLordBond(generalUid, { kind: 'equip', target: gearDefId });
            this._saveGearChange();
        }
        return result;
    }

    /** 卸下武將指定格的一般裝備（PROG-2-1040）；裝備回到倉庫 */
    public unequipGear(generalUid: string, slotId: EquipSlot): GearEquipResult {
        if (gearBindOn()) return { ok: false, reason: 'BOUND' };
        const result = unequipGearFlow(this._inventoryRecords, generalUid, slotId);
        if (result.ok) {
            this._inventoryRecords = result.records;
            // 剝奪：卸下武將身上的裝備／寶物（PROG-2-9954）
            this.applyFriendshipAction(slotId === 'TREASURE' ? 'equipment_strip_treasure' : 'equipment_strip_gear', generalUid);
            this._saveGearChange();
        }
        return result;
    }

    /** 分解這件會退什麼（?gearBind=1）。這裡只扣料發竹簡，銀兩由畫面層走 wallet.earn */
    public gearRefundOf(inventoryId: string): GearBindRefund {
        const refund = gearBindRefundOf(this._inventoryRecords.find((r) => r.Inventory_ID === inventoryId)?.Quality);
        // 家族設定沒載入時沒有銀兩帳本，確認窗也不寫銀兩
        return this._familyConfig ? refund : { ...refund, silver: 0 };
    }

    /** 換裝時分解換下來的舊裝備；存檔併在換裝那一次 */
    private _decomposeReplaced(inventoryId: string): void {
        const before = this._inventory;
        const refund = this.gearRefundOf(inventoryId);
        const result = decomposeGearRecord(this._inventoryRecords, this._inventory, inventoryId, undefined, refund.material);
        if (!result.ok) return;
        this._inventoryRecords = result.records;
        this._setInventory(result.inventory);
        this._recordGain(before, 'DECOMPOSE');
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
    }

    /** 鎖定或解鎖一件物件庫列（BAG-07）；鎖定列不可分解，不影響穿戴 */
    public setInventoryLocked(inventoryId: string, locked: boolean): boolean {
        const result = setRecordLocked(this._inventoryRecords, inventoryId, locked);
        if (result.ok) {
            this._inventoryRecords = result.records;
            this._saveGearChange();
        }
        return result.ok;
    }

    /** 分解一件未鎖定、未裝備的一般裝備（BAG-07）：移除該列並給 1 件竹簡（取得來源記 DECOMPOSE） */
    public decomposeGear(inventoryId: string): GearDecomposeResult {
        const before = this._inventory;
        const season = this._clock.state.totalSeasonsElapsed;
        // 裝備卸不下來時，倉庫手動分解和換裝分解同一張表；普通品照舊給 1 件
        const refund = gearBindOn() ? this.gearRefundOf(inventoryId) : null;
        const amount = refund && refund.material > 0 ? refund.material : DECOMPOSE_MATERIAL_AMOUNT;
        const result = decomposeGearRecord(this._inventoryRecords, this._inventory, inventoryId, (r) => isSeasonReplayGear(r, season), amount);
        if (!result.ok) return result;
        this._inventoryRecords = result.records;
        this._setInventory(result.inventory);
        this._recordGain(before, 'DECOMPOSE');
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        this._saveGearChange();
        return result;
    }

    /** 穿脫、鎖定、分解完當下存檔：沒有別的存檔點會替它寫，關掉遊戲就回到原樣 */
    private _saveGearChange(): void {
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 卸下命槽英靈卡回倉庫（PROG-2-1280）；戰鬥鎖定由呼叫端傳入 */
    public unequipSpiritCard(generalUid: string, battleLocked: boolean): SpiritSlotFlowResult {
        const result = unequipSpiritCard(this._inventoryRecords, generalUid, battleLocked);
        if (result.ok) this._inventoryRecords = result.records;
        return result;
    }

    /** 命槽英靈卡設為主卡（PROG-2-1280）；戰鬥鎖定由呼叫端傳入 */
    public setPrimarySpiritCard(generalUid: string, battleLocked: boolean): SpiritSlotFlowResult {
        const result = setPrimarySpiritCard(this._inventoryRecords, generalUid, battleLocked);
        if (result.ok) this._inventoryRecords = result.records;
        return result;
    }

    /** 把倉庫英靈卡插入空命槽（PROG-2-1285）；戰鬥鎖定由呼叫端傳入 */
    public insertSpiritCard(generalUid: string, spiritId: string, battleLocked: boolean): SpiritSlotFlowResult {
        const result = insertSpiritCard(this._inventoryRecords, generalUid, spiritId, battleLocked);
        if (result.ok) this._inventoryRecords = result.records;
        return result;
    }

    /** 以倉庫英靈卡替換命槽現有英靈卡（PROG-2-1285）；戰鬥鎖定由呼叫端傳入 */
    public replaceSpiritCard(generalUid: string, spiritId: string, battleLocked: boolean): SpiritSlotFlowResult {
        const result = replaceSpiritCard(this._inventoryRecords, generalUid, spiritId, battleLocked);
        if (result.ok) this._inventoryRecords = result.records;
        return result;
    }

    /** 使用道具（PROG-2-1038）：刷新券寫回傭兵池與救美冷卻；安胎藥記下 armed，等下一次結緣才生效 */
    public useItem(itemId: string, nowMs: number): ItemUseResult {
        const result = useItemFlow(this._inventory, itemId, nowMs);
        if (!result.ok) return result;
        this._setInventory(result.inventory);
        if (result.refresh) {
            this._femaleSystem = {
                ...this._femaleSystem,
                poolRefreshedAtMs: result.refresh.femalePoolLastRefreshMs,
                rescueRefreshedAtMs: result.refresh.dungeonRescueLastRefreshMs,
            };
        }
        return result;
    }

    /** 結緣實際執行後清除安胎藥的 armed 標記（PROG-2-1038）；沒有標記時不動背包 */
    public clearFertilityArm(): void {
        this._setInventory(consumeItem(this._inventory, ITEM_FERTILITY_ARMED, 1) ?? this._inventory);
    }

    /** 統一物件庫推導的虎符與英靈卡視圖（DS-08）；讀取一律走這裡，不直接讀 _tallyCards */

    public get inventoryViews(): InventoryViews {
        return deriveInventoryViews(this._inventoryRecords);
    }

    /** 陣亡、退役或不在名冊的武將身上的一般裝備回到倉庫（兩欄清為 null），避免裝備掛在已離開的武將名下（PROG-2-0681） */
    private _releaseGearOfInactiveGenerals(): void {
        const active = new Set(this._roster.getAll()
            .filter((g) => g.status !== 'dead' && !(g as { isMentorCard?: boolean }).isMentorCard)
            .map((g) => g.id));
        let changed = false;
        const freed: string[] = [];
        const next = this._inventoryRecords.map((record): InventoryRecord => {
            if ((record.Item_Type !== 'OTHER' && record.Item_Type !== 'SPIRIT_CARD') || !record.equippedBy || active.has(record.equippedBy)) return record;
            changed = true;
            if (record.Item_Type === 'OTHER' && gearBindOn() && !freed.includes(record.equippedBy)) freed.push(record.equippedBy);
            return record.Item_Type === 'SPIRIT_CARD'
                ? { ...record, equippedBy: null, slotId: null, isPrimary: null }
                : { ...record, equippedBy: null, slotId: null };
        });
        if (changed) this._inventoryRecords = next;
        // 裝備卸不下來（?gearBind=1）：陣亡的人身上裝備回倉庫，要有一句提示（只記名字，由畫面取走）
        for (const id of freed) {
            const dead = this._roster.getAll().find((g) => g.id === id);
            if (dead?.status !== 'dead') continue; // 離隊、退役（導師卡）不是陣亡，不出這句
            this._gearReleaseNotices.push(services().i18n.tr('ui.gear_bind.released_dead', GEAR_BIND_TEXT['ui.gear_bind.released_dead'], dead.name));
        }
    }

    /** 取走「陣亡武將的裝備回倉庫」提示（?gearBind=1 才會有）；取走即清空 */
    public takeGearReleaseNotices(): string[] {
        return this._gearReleaseNotices.splice(0);
    }

    private _gearReleaseNotices: string[] = [];

    /** 退役武將身上的虎符收回倉庫（改由君主持有，不降忠誠），每張發一句提示。不存檔；tallyReclaim 關著時不做 */
    private _reclaimRetiredTallies(): void {
        if (!v66On('tallyReclaim')) return;
        let reclaimed = false;
        for (const general of this._roster.getAll()) {
            if (!(general as { isMentorCard?: boolean }).isMentorCard) continue;
            const uid = tallyOfGeneral(this._tallyHoldings, general.id);
            if (uid === null) continue;
            this._tallyHoldings = unequipTally(this._tallyHoldings, uid).state;
            this._tallyNotices.push({ key: TALLY_RETIRE_RECLAIM_KEY, args: [general.name ?? general.id] });
            reclaimed = true;
        }
        if (reclaimed) this._syncInventoryRecords();
    }

    /** 只取走「虎符收回」提示（進大廳時顯示讀檔收回的那幾句），其他提示留在佇列 */
    public takeTallyReclaimNotices(translate?: TallyTranslate): string[] {
        const mine = this._tallyNotices.filter((line) => line.key === TALLY_RETIRE_RECLAIM_KEY);
        this._tallyNotices = this._tallyNotices.filter((line) => line.key !== TALLY_RETIRE_RECLAIM_KEY);
        return mine.map((line) => formatTallyLine(line, translate));
    }

    /** 過渡期 dual-write（DS-08）：虎符寫入後重算 TALLY 列，其他類型的列保留 */
    private _syncInventoryRecords(): void {
        const others = this._inventoryRecords.filter((r) => r.Item_Type !== 'TALLY');
        this._inventoryRecords = [...others, ...buildTallyInventoryRecords(this._tallyCards, this._tallyHoldings.holders)];
    }

    private _tallyNotices: TallyLine[] = [];
    /** 名將陣亡的雙卡結算彈窗資料（SPI-12）；不存檔，顯示端取走一次 */
    private _dualCardSettlements: DualCardSettlementPayload[] = [];

    /** 取走尚未顯示的雙卡結算（英靈卡＋虎符，PROG-2-2083） */
    public consumeDualCardSettlements(): DualCardSettlementPayload[] {
        const payloads = this._dualCardSettlements;
        this._dualCardSettlements = [];
        return payloads;
    }

    /** 取走雙卡結算並組成文字列（PROG-2-2084）；沒給 translate 用繁中保底 */
    public consumeDualCardSettlementLines(translate?: TallyTranslate): string[] {
        return this.consumeDualCardSettlements().flatMap(dualCardSettlementSpecs).map((line) => formatTallyLine(line, translate));
    }


    /** 取走尚未顯示的虎符提示（產出、升星，PROG-2-1768）；戰場結算或大廳換季時顯示一次 */
    public consumeTallyNotices(translate?: TallyTranslate): string[] {
        const notices = this._tallyNotices;
        this._tallyNotices = [];
        // PROG-2-1987：存 Key＋參數，取走時由顯示端的 i18n 組字；沒給 translate 用繁中保底
        return notices.map((line) => formatTallyLine(line, translate));
    }

    private _tallyNameOf(card: TigerTallyCard): string {
        return resolveTallyName(card, (id) => this._rosterRead().find((g) => g.id === id || g.templateId === id)?.name);
    }

    /**
     * 戰後把戰鬥經驗寫回出陣的虎符卡片實例（PROG-2-0573）。
     * 只有有結果的戰鬥會結算（ongoing 不結算）；卡片不存在的 id 略過。回傳是否有卡片被改動。
     */
    private _settleTallyBattleExp(deployedTallyIds: readonly string[], result: string): boolean {
        const outcome = tallyBattleOutcome(result);
        if (!outcome) return false;
        let changed = false;
        const nextCards = { ...this._tallyCards };
        for (const uid of deployedTallyIds) {
            const card = nextCards[uid];
            if (!card) continue;
            const applied = applyBattleExpToCard(card, outcome);
            if (applied.stars > readCardStarState(card).star) {
                this.recordPlayerLog('TALLY_UPGRADE');
                this._tallyNotices.push(tallyStarUpSpec(this._tallyNameOf(card), applied.stars, troopNameOf(card)));
            }
            nextCards[uid] = { ...card, ...applied };
            changed = true;
        }
        if (changed) {
            this._tallyCards = nextCards;
            this._syncInventoryRecords();
        }
        return changed;
    }

    /** 登記君主持有的虎符卡（新取得的卡）；已登記的 uid 不會被覆蓋 */
    public async registerTallyCards(cards: readonly TigerTallyCard[]): Promise<void> {
        const holders = { ...this._tallyHoldings.holders };
        const stored = { ...this._tallyCards };
        for (const card of cards) {
            if (card.uid.length === 0 || card.uid in holders) continue;
            holders[card.uid] = null;
            stored[card.uid] = card;
        }
        this._tallyHoldings = { holders };
        this._tallyCards = stored;
        this._syncInventoryRecords();
        await this._autoSaveAfterTallyChange();
    }

    /** 已故、被俘、已退役的武將不能再裝虎符（卸下不受限）；可裝回 null */
    private _tallyGoneReason(generalId: string): TallyGoneReason | null {
        const general = this._rosterRead().find((g) => g.id === generalId);
        if (!general) return null;
        if (isGeneralDead(general)) return 'sortie.block.dead';
        if (isCaptive(general)) return 'sortie.block.captive';
        return (general as { isMentorCard?: boolean }).isMentorCard ? 'sortie.block.retiredMentor' : null;
    }

    /** 把君主持有的虎符裝到武將身上；武將不在名冊、已離隊、虎符不存在、已被持有或武將已有虎符時回傳失敗 */
    public async equipTally(cardUid: string, generalId: string): Promise<TallyHoldingsResult | null> {
        if (!this._rosterRead().some((g) => g.id === generalId)) return null;
        const gone = this._tallyGoneReason(generalId);
        if (gone !== null) return { ok: false, reason: gone, state: this._tallyHoldings };
        const card = this._tallyCards[cardUid];
        const result = equipTally(this._tallyHoldings, cardUid, generalId);
        const committed = await this._commitTallyResult(result);
        // 插卡演出（TRP-18）：紋樣 id 暫定用虎符 templateId；只有真的插上才發事件
        if (committed.ok && card) {
            services().event.emit(EVENT_NAMES.TallySpiritInserted, { cardUid, generalId, sigilPatternId: card.templateId });
        }
        return committed;
    }

    /**
     * 虎符精華突破（TRP-11 / PROG-2-1318）：3★→4★、4★→5★，成敗由外部傳入的 roll 決定。
     * 黃金與精華由呼叫端依回傳的 goldSpent、essenceSpent 扣款（失敗時扣一半材料，星級不變）。
     * 只要突破判定有效（ok:true）就存檔，包含失敗扣材料的情況，避免重新載入後材料回復；
     * 成功才寫回星級。卡不存在或條件不合時回傳 null 或 ok:false，不改動資料。
     */
    public async breakthroughTally(
        cardUid: string,
        roll: number,
        wallet: { gold: number; essence: number; guaranteeTokens: number },
    ): Promise<TallyBreakthroughResult | null> {
        const card = this._tallyCards[cardUid];
        if (!card) return null;
        const result = resolveTallyBreakthrough({
            quality: card.quality,
            star: readCardStarState(card).star,
            gold: wallet.gold,
            essence: wallet.essence,
            guaranteeTokens: wallet.guaranteeTokens,
            roll,
        });
        if (!result.ok) return result;
        if (result.success) this._tallyCards = { ...this._tallyCards, [cardUid]: { ...card, stars: result.star } };
        this._syncInventoryRecords();
        await this._autoSaveAfterTallyChange();
        return result;
    }

    /**
     * 君主沒收武將身上的虎符（TRP-08 / PROG-2-0239）：忠誠大幅下降，虎符退回君主並存檔。
     * 武將未持有虎符時回傳 null；武將不在名冊時也回傳 null。
     */
    public async confiscateTally(generalId: string, isGachaHero = false): Promise<{ cardUid: string; loyalty: number } | null> {
        if (!this._rosterRead().some((g) => g.id === generalId)) return null;
        const cardUid = tallyOfGeneral(this._tallyHoldings, generalId);
        if (cardUid === null) return null;
        const quality = this._tallyCards[cardUid]?.quality ?? 'R';
        const current = this._tallyLoyalty[generalId] ?? createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, isGachaHero);
        const next = applyTallyConfiscation(current);
        this._tallyLoyalty = { ...this._tallyLoyalty, [generalId]: next };
        if (next.loyalty < current.loyalty) this.recordPlayerLog('LOYALTY_DROP');
        this._tallyHoldings = confiscateFrom(this._tallyHoldings, generalId).state;
        this._syncInventoryRecords();
        await this._autoSaveAfterTallyChange();
        return { cardUid, loyalty: next.loyalty };
    }

    /**
     * 虎符裝上／更換（cardUid）或卸下（null）一次完成、只存一次檔：
     * 先檢查虎符歸屬與本季次數，都過了才動忠誠與持有，中途不會停在「忠誠扣了、虎符沒換」。
     * 規則同舊流程：更換只算舊虎符的卸下分。
     */
    public async commitTallyChange(generalId: string, cardUid: string | null): Promise<TallyChangeResult> {
        const invalid: TallyChangeResult = { ok: false, reason: 'INVALID' };
        if (!this._rosterRead().some((g) => g.id === generalId)) return invalid;
        const oldUid = tallyOfGeneral(this._tallyHoldings, generalId);
        const next = cardUid === null ? null : this._tallyCards[cardUid];
        if (cardUid === null ? oldUid === null : !next) return invalid;
        if (cardUid !== null && this._tallyGoneReason(generalId) !== null) return invalid;
        let holdings = this._tallyHoldings;
        if (oldUid !== null) holdings = unequipTally(holdings, oldUid).state;
        if (cardUid !== null) {
            const equipped = equipTally(holdings, cardUid, generalId);
            if (!equipped.ok || cardUid === oldUid) return invalid;
            holdings = equipped.state;
        }
        const action = oldUid !== null ? 'unequip' : 'equip';
        const quality = oldUid !== null ? this._tallyCards[oldUid]?.quality ?? 'R' : next!.quality;
        const current = this._tallyLoyalty[generalId] ?? createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, false);
        const loyalty = applyTallyLoyaltyChange(current, action, quality, this._clock.state.totalSeasonsElapsed);
        if (!loyalty.ok) return { ok: false, reason: 'SEASON_LIMIT' };
        this._tallyLoyalty = { ...this._tallyLoyalty, [generalId]: loyalty.state };
        if (loyalty.state.loyalty < current.loyalty) this.recordPlayerLog('LOYALTY_DROP');
        this._tallyHoldings = holdings;
        this._syncInventoryRecords();
        await this._autoSaveAfterTallyChange();
        if (cardUid !== null && next) {
            services().event.emit(EVENT_NAMES.TallySpiritInserted, { cardUid, generalId, sigilPatternId: next.templateId });
        }
        return { ok: true, before: current.loyalty, after: loyalty.state.loyalty };
    }

    /** 把虎符從武將身上拔回君主 */
    public async unequipTally(cardUid: string): Promise<TallyHoldingsResult> {
        return this._commitTallyResult(unequipTally(this._tallyHoldings, cardUid));
    }

    /** 武將目前持有的虎符 uid（沒有則 null） */
    public tallyOf(generalId: string): string | null {
        return tallyOfGeneral(this._tallyHoldings, generalId);
    }

    private async _commitTallyResult(result: TallyHoldingsResult): Promise<TallyHoldingsResult> {
        if (result.ok) {
            this._tallyHoldings = result.state;
            this._syncInventoryRecords();
            await this._autoSaveAfterTallyChange();
        }
        return result;
    }

    private async _autoSaveAfterTallyChange(): Promise<void> {
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 陣亡事件的虎符結算（TRP-08 / PROG-2-0236）：只處理這次才變成陣亡的武將，
     * 手上的虎符退回君主，符合條件者產出一張陣亡虎符（君主持有）。只改記憶體狀態，由呼叫端的存檔一併寫入。
     */
    /** 超齡死亡（ageGeneralsOneSeason 的 died 事件）產生戰魂碎片；亡者在季前名冊內才找得到 */
    private _recordSoulFragmentsFor(before: readonly GeneralConfig[], events: readonly AgingEvent[]): void {
        for (const event of events) {
            if (event.type !== 'died') continue;
            const dead = before.find((g) => g.id === event.generalId);
            if (!dead) continue;
            const templateId = dead.templateId ?? dead.id;
            const totalTp = (dead as GeneralConfig & { totalTp?: number }).totalTp;
            this._soulFragments = recordDeathFragment(this._soulFragments, dead.id, { templateId, bloodlineId: dead.bloodlineId ?? '', totalTp }).ledger;
        }
    }

    /** 目前戰魂碎片帳本的副本（寄宿面板列候選用，PROG-2-1058） */
    public soulFragmentLedger(): SoulFragmentLedger {
        return { ...this._soulFragments };
    }

    /**
     * 把亡者的戰魂碎片寄宿到目標武將（同 Bloodline_ID、不同版本）。成功時目標的 totalTp 增加並消耗碎片，自動存檔。
     * 目標不在名冊、或碎片不存在時回傳原因；不合規時不改任何狀態。
     */
    public async injectSoulFragment(targetId: string, deadUid: string):
        Promise<{ ok: true; amount: number } | { ok: false; reason: 'TARGET_NOT_FOUND' | 'NO_FRAGMENT' | 'SAME_TEMPLATE' | 'BLOODLINE_MISMATCH' }> {
        const roster = this._roster.getAll();
        const index = roster.findIndex((g) => g.id === targetId);
        if (index < 0) return { ok: false, reason: 'TARGET_NOT_FOUND' };
        const target = roster[index];
        const current = (target as GeneralConfig & { totalTp?: number }).totalTp ?? 0;
        const result = injectFromLedger(this._soulFragments, deadUid, {
            templateId: target.templateId ?? target.id,
            bloodlineId: target.bloodlineId ?? '',
            tp: current,
        });
        if (!result.ok) return { ok: false, reason: (result as { ok: false; reason: 'NO_FRAGMENT' | 'SAME_TEMPLATE' | 'BLOODLINE_MISMATCH' }).reason };
        this._soulFragments = result.ledger;
        const next = [...roster];
        next[index] = { ...target, totalTp: result.target.tp } as GeneralConfig;
        this._roster.replaceAll(next);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, amount: result.amount };
    }

    private _lifeTierOf(id: string, top: ReadonlySet<string>): LifeTier {
        const g = this._roster.getAll().find((x) => x.id === id) ?? this._generalTemplates.find((x) => x.id === id);
        const famed = g?.characterCategory === 'famed' || g?.characterCategory === 'mythical';
        return lifeTierFor({ famed, married: lifeSpouseOf(this._lifeBonds, id) !== null, owned: !!g || this._lifeChildren.some((c) => c.childId === id) }, top.has(id));
    }

    /** 血緣與誓約：查現有家譜與史實資料，不另存 */
    private _lifeKin(known: readonly GeneralConfig[]): KinContext {
        const byId = new Map(known.map((g) => [g.id, g as GeneralConfig & { fatherId?: string; motherId?: string }]));
        const members = this._family.members();
        const seeds = this._lifeSeeds;
        return {
            parentsOf: (id) => {
                const g = byId.get(id);
                const child = this._lifeChildren.find((c) => c.childId === id);
                const list = [g?.fatherId, g?.motherId, child?.parentA, child?.parentB, ...(members.find((m) => m.personId === id)?.parentIds ?? []), ...seeds.parentsOf(id)];
                return Array.from(new Set(list.filter((x): x is string => !!x)));
            },
            spouseOf: (id) => { const s = lifeSpouseOf(this._lifeBonds, id); return s ? [s, ...seeds.spousesOf(id)] : seeds.spousesOf(id); },
            swornOf: (id) => Array.from(new Set([...swornBrothersOf(this._swornState, id), ...seeds.swornOf(id)])),
            siblingsOf: (id) => seeds.siblingsOf(id),
            clanmatesOf: (id) => seeds.clanmatesOf(id),
            bloodlineOf: (id) => byId.get(id)?.bloodlineId ?? '',
        };
    }

    /** 短劇用的身分查詢：只讀現有家譜、盟約、人生檔案，不寫入；回傳的物件可重複查多對 */
    public lifeTheaterBonds(): { bondOf(a: string, b: string): 'family' | 'oath' | 'mentor' | null; killKin(a: string, b: string): boolean } {
        const src: TheaterBondSource = {
            state: this._lordDeeds,
            kin: this._lifeKin(this._roster.getAll().concat(this._generalTemplates)),
            seeds: this._lifeSeeds,
            severed: (a, b) => nemesesOf(this._swornState, a).indexOf(b) >= 0,
        };
        return { bondOf: (a, b) => theaterBondOf(src, a, b), killKin: (a, b) => theaterKillKin(src, a, b) };
    }

    /** 記一件大事到各人檔案；內部出錯吞掉，不影響原動作 */
    private _noteLifeEvent(ids: readonly string[], type: LifeEventType, target: string = ''): void {
        try {
            const top = new Set(topInteractionIds(this._lordDeeds));
            const season = this._clock.state.totalSeasonsElapsed;
            for (const id of ids) updateLifeProfile(this._lordDeeds, id, this._lifeTierOf(id, top), (p) => addLifeEvent(p, { type, season, target }));
        } catch {
            // 記錄失敗不影響玩法
        }
    }

    /** 年終典禮榜首記一件得獎大事；只收自家名冊的武將，同季重複呼叫不重記 */
    public noteLifeAward(generalIds: readonly string[]): void {
        const own = generalIds.filter((id) => this._roster.getAll().some((g) => g.id === id));
        this._noteLifeEvent(own, 'rewarded');
        noteEventCues(() => own.map((id) => ({ kind: 'praised' as const, speakers: [id] })));
    }

    /** 成親道賀由旁人說：主將優先，再來是名冊上其他人；新人自己不說 */
    private _noteWeddingLines(couple: readonly string[]): void {
        noteEventCues(() => {
            const lead = this._leadGeneralId ?? '';
            const others = this._roster.getAll().map((g) => g.id).filter((id) => id !== lead);
            return [{ kind: 'married', speakers: [lead, ...others].filter((id) => couple.indexOf(id) < 0) }];
        });
    }

    /** 美女大會頒獎：有名望獎的名次才記；只收自家名冊的武將，同季重複呼叫不重記 */
    public noteBeautyAward(generalId: string, rank: number): void {
        if (!((loadBeautyShowData().placeFame[rank - 1] ?? 0) > 0)) return;
        if (!this._roster.getAll().some((g) => g.id === generalId)) return;
        this._noteLifeEvent([generalId], rank === 1 ? 'beautyFirst' : 'beautyPlace');
    }

    /** 結義、結親：雙方各記一段關係與一件大事 */
    private _noteLifeOath(ids: readonly string[], kind: 'sworn' | 'married' = 'sworn'): void {
        try {
            const top = new Set(topInteractionIds(this._lordDeeds));
            const season = this._clock.state.totalSeasonsElapsed;
            for (const id of ids) {
                updateLifeProfile(this._lordDeeds, id, this._lifeTierOf(id, top), (p) => {
                    for (const other of ids) {
                        if (other === id) continue;
                        putRelation(p, { target: other, kind, strength: 80, cause: 'N', season });
                        addLifeEvent(p, { type: kind, season, target: other });
                    }
                });
            }
        } catch {
            // 記錄失敗不影響玩法
        }
    }

    /** 生子：父母記大事，子女繼承父母的仇（對折） */
    private _noteLifeBirths(births: readonly { parentA: string; parentB: string; childId: string }[]): void {
        for (const birth of births) {
            this._noteLifeEvent([birth.parentA, birth.parentB], 'childBorn', birth.childId);
            try {
                inheritGrudges(this._lordDeeds, birth.childId, [birth.parentA, birth.parentB], this._clock.state.totalSeasonsElapsed);
            } catch {
                // 記錄失敗不影響玩法
            }
            this._noteLifeNewborn(birth.childId, [birth.parentA, birth.parentB]);
            noteEventCues(() => [{ kind: 'child', speakers: [birth.parentA, birth.parentB] }]);
        }
    }

    /** 出生當下把孩子的個性記下來；只改記憶體，和出生本身同一次存檔寫入 */
    private _noteLifeNewborn(childId: string, parentIds: readonly string[]): void {
        try {
            const bio = this._computeNewborn(childId, parentIds);
            const dead = new Set(this._roster.getAll().filter((g) => isGeneralDead(g)).map((g) => g.id));
            putNewbornSnapshot(this._lordDeeds, childId, encodeNewbornSnapshot(bio), (id) => !dead.has(id));
        } catch {
            // 記錄失敗不影響玩法
        }
    }

    private _computeNewborn(childId: string, parentIds: readonly string[]): NewbornBio {
        const roster = this._roster.getAll();
        const [first, second] = parentIds.map((id) => ({ id, g: roster.find((x) => x.id === id) ?? this._generalTemplates.find((x) => x.id === id) }));
        const female = (x: typeof first | undefined): boolean => x?.g?.gender === '女' || x?.g?.gender === 'female';
        const [father, mother] = female(first) && !female(second) ? [second, first] : [first, second];
        const facts = (x: typeof first | undefined): NewbornParent | undefined => {
            if (!x?.g) return undefined;
            const view = percentView(x.g);
            const raw = view as unknown as Record<string, unknown>;
            const stat = (key: 'str' | 'int' | 'pol' | 'cha'): number | undefined => { const v = Number(raw[key] ?? view.stats?.[key]); return Number.isFinite(v) && v > 0 ? v : undefined; };
            const born = readNewbornSnapshot(this._lordDeeds, x.id);
            const own = born ? restoreNewborn(x.id, born) : null;
            return { str: stat('str'), int: stat('int'), pol: stat('pol'), cha: stat('cha'), ...(own ? { innate: own.innate, persona: own.persona, sociability: own.sociability } : {}) };
        };
        return formulaNewbornSource.plan({ childId, seed: childId, father: facts(father), mother: facts(mother) });
    }

    /** 孩子的天生個性：有出生快照照快照，沒有（舊存檔）照目前父母即時算、不寫入；不是誰的孩子回 null */
    public newbornBioOf(childId: string): NewbornBio | null {
        const snapshot = readNewbornSnapshot(this._lordDeeds, childId);
        const restored = snapshot ? restoreNewborn(childId, snapshot) : null;
        if (restored) return restored;
        const kin = this._roster.getAll().find((g) => g.id === childId) as (GeneralConfig & { fatherId?: string; motherId?: string }) | undefined;
        const bond = this._lifeChildren.find((c) => c.childId === childId);
        const born = this._breedingBirthRecords.find((r) => r.child.UID === childId);
        const parents = kin?.fatherId || kin?.motherId ? [kin.fatherId ?? '', kin.motherId ?? '']
            : bond ? [bond.parentA, bond.parentB]
                : born ? [born.session.Father_UID, born.session.Mother_UID] : null;
        return parents ? this._computeNewborn(childId, parents) : null;
    }

    /** 這次才死的人：親友記「親人過世」，知道兇手時產生仇人。不改名冊與原結果 */
    private _noteLifeDeaths(before: readonly GeneralConfig[], after: readonly GeneralConfig[], season: number, killers: ReadonlyMap<string, string> | null): void {
        try {
            const deaths = after
                .filter((g) => isGeneralDead(g) && !before.some((b) => b.id === g.id && isGeneralDead(b)))
                .map((g) => ({ victimId: g.id, killerId: killers?.get(g.id) ?? '', slain: killers !== null }));
            if (deaths.length === 0) return;
            const living = after.filter((g) => !isGeneralDead(g)).map((g) => g.id).concat(this._lifeChildren.map((c) => c.childId));
            const top = new Set(topInteractionIds(this._lordDeeds));
            const out = applyLifeDeaths(this._lordDeeds, this._lifeKin(after), deaths, Array.from(new Set(living)), season, (id) => this._lifeTierOf(id, top), this._lifeSeeds);
            this._lifeGrudgeMiss += out.missingKiller.length;
            if (out.missingKiller.length > 0) console.warn(`[lifeProfile] 查不到兇手，未產生仇人：${out.missingKiller.join(',')}`);
        } catch {
            // 記錄失敗不影響結算
        }
    }

    /** 敵將陣亡：只有和我方名冊武將有親友關係的人會記，其他不記 */
    private _noteLifeEnemyDeaths(roster: readonly GeneralConfig[], killers: ReadonlyMap<string, string>): void {
        const fallen = Array.from(killers.keys())
            .filter((id) => !roster.some((g) => g.id === id))
            .map((id) => ({ ...(this._generalTemplates.find((g) => g.id === id) ?? ({ id } as GeneralConfig)), status: GENERAL_STATUS_DEAD }));
        if (fallen.length > 0) this._noteLifeDeaths(roster, roster.concat(fallen), this._clock.state.totalSeasonsElapsed, killers);
    }

    /** 這場才戰死的人當場進英靈歸檔；歸檔失敗不能卡住戰後結算 */
    private async _archiveBattleDeaths(before: readonly GeneralConfig[], after: GeneralConfig[]): Promise<void> {
        this._pruneLivingInstructors();
        const ids = after.filter((g) => isGeneralDead(g) && !before.some((b) => b.id === g.id && isGeneralDead(b))).map((g) => g.id);
        if (ids.length === 0 || !this._lifecycle?.archiveFallen) return;
        const { currentSeason, currentYear } = this._clock.state;
        try {
            await this._lifecycle.archiveFallen(after, ids, currentSeason, currentYear);
            await this._syncLocalDeadIds();
        } catch (error) {
            console.warn('[GameSession] 戰死歸檔失敗', error);
        }
    }

    private _settleDeaths(before: readonly GeneralConfig[], after: readonly GeneralConfig[], season: number, killers: ReadonlyMap<string, string> | null = null): void {
        // 要在喪偶改寫之前記，才查得到配偶
        this._noteLifeDeaths(before, after, season, killers);
        // 生活圈配偶過世（老死、陣亡、斬首都走這裡，此時死者仍在 after 名冊）：記下過世季，供再婚等待期計算
        this._lifeBonds = [...widowLifeBonds(this._lifeBonds, (id) => after.some((g) => g.id === id && isGeneralDead(g)), season)];
        // 死亡產卡的兵種：武將資料沒有 troopType 時，由適性推出主兵種（PROG-2-0582）
        const withTroop = (general: GeneralConfig) => ({ troopType: mainTroopTypeOf(general.troopAptitude), ...general });
        const result = settleDeathTallies({ holdings: this._tallyHoldings, cards: this._tallyCards }, before.map(withTroop), after.map(withTroop), season);
        // 名將陣亡同步產英靈卡（SPI-02；同模板覆蓋不新增，非 TALLY 列不受下方同步影響）
        const spirit = settleDeathSpiritCards(this._inventoryRecords, before, after);
        // 虎符與英靈卡兩條線先都算完再一起寫入（PROG-2-1993：先退役後死亡的補發要嘛都發要嘛都不發）
        this._tallyHoldings = result.holdings;
        this._tallyCards = { ...result.cards };
        this._inventoryRecords = spirit.records;
        for (const uid of result.produced) {
            const card = this._tallyCards[uid];
            const source = after.find((g) => g.id === card?.sourceGeneralUid);
            if (card) this._tallyNotices.push(tallyProducedSpec(source?.name ?? card.sourceGeneralUid, this._tallyNameOf(card)));
        }
        // 英靈卡產出／覆蓋也進同一提示佇列，戰場結算與大廳換季時一起顯示（SPI-12 雙卡結算）
        const nameOfTemplate = (id: string) => after.find((g) => (g.templateId ?? g.id) === id)?.name ?? id;
        for (const id of spirit.produced) this._tallyNotices.push(spiritCardNoticeSpec(nameOfTemplate(id), false));
        for (const id of spirit.merged) this._tallyNotices.push(spiritCardNoticeSpec(nameOfTemplate(id), true));
        // 雙卡結算彈窗資料：兩條產出線各自獨立，只產其一時另一半為 null
        // fallen 傳全名冊即可：只有這次產出卡的武將會被列入
        this._dualCardSettlements.push(...buildDualCardSettlements({
            fallen: after,
            spiritTemplateIds: [...spirit.produced, ...spirit.merged],
            spiritRecords: this._inventoryRecords,
            producedTallies: result.produced.map((uid) => this._tallyCards[uid]).filter((card) => !!card),
        }));
        this._syncInventoryRecords();
    }

    /**
     * 虎符拔除 / 裝上對武將忠誠度的影響（TRP-09）。季編碼用 totalSeasonsElapsed（每季 +1）。
     * 只改忠誠狀態並自動存檔；虎符本身的歸屬由呼叫端決定。武將不在名冊時回傳 null。
     * 初始忠誠規格未定，暫定 50（記入待辦暫定設計）。
     */
    public async changeTallyLoyalty(
        generalId: string,
        action: TallyLoyaltyAction,
        quality: TigerTallyQuality,
        isGachaHero = false,
    ): Promise<TallyLoyaltyResult | null> {
        if (!this._rosterRead().some((g) => g.id === generalId)) return null;
        const current = this._tallyLoyalty[generalId] ?? createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, isGachaHero);
        const result = applyTallyLoyaltyChange(current, action, quality, this._clock.state.totalSeasonsElapsed);
        if (result.ok) {
            this._tallyLoyalty = { ...this._tallyLoyalty, [generalId]: result.state };
            if (result.state.loyalty < current.loyalty) this.recordPlayerLog('LOYALTY_DROP');
            if (this._autoSave && this._save) {
                await this.save();
            }
        }
        return result;
    }

    /** 目前存檔亂數的狀態種子（唯讀，不推進亂數）；天象異變以此確定性抽選 */
    public omenSeed(): number {
        return this._seeded.snapshot().state;
    }

    /** 最近結算過的戰鬥編號（讀中途暫存時比對） */
    public get lastBattleClaimId(): string | null { return this._lastBattleClaimId; }

    /** 新一場的掉寶種子：開戰準備時取；battleClaimId＝`battle-${種子}`。不推進亂數 */
    public nextBattleSeed(): number {
        return battleSeedOf(this._seeded.snapshot().state, this.clanUuid, this._lastBattleClaimId);
    }

    /** 戰鬥中途暫存重播用：把存檔亂數源撥回指定狀態（狀態值與 omenSeed 同一個） */
    public restoreRandomState(state: number): void {
        this._seeded.restore({ algorithm: 'mulberry32-v1', state });
    }

    /** 出生紀錄以子嗣 UID 去重並複製；結緣確認流程會在此之後呼叫既有 save。 */
    public recordBreedingBirth(record: BreedingBirthRecord): void {
        this._breedingBirthRecords = normalizeBreedingBirthRecords([...this._breedingBirthRecords, record]);
        this._family.recordBiologicalChild(
            record.child.UID,
            [record.session.Father_UID, record.session.Mother_UID],
            this._clock.state.totalSeasonsElapsed,
        );
        this._familySystemUnlockedFlag = true;
        this._noteLifeNewborn(record.child.UID, [record.session.Father_UID, record.session.Mother_UID]);
        noteEventCues(() => [{ kind: 'child', speakers: [record.session.Father_UID, record.session.Mother_UID] }]);
        this.recordPlayerLog('GENERAL_BORN');
        this._recordEventJournal('GENERAL_BORN', this._journalSubjects([record.session.Father_UID, record.session.Mother_UID]));
    }

    /** 結緣成功時寫入雙親心智記憶（PROG-2-9165，不扣忠誠或資源） */
    public onMarriageConceived(ctx: {
        fatherId: string;
        motherId: string;
        childId: string;
        compatibilityK: number;
        isHistoricalPair: boolean;
    }): void {
        recordBondFormedMindEvents({
            mind: this._mindWrite(),
            fatherId: ctx.fatherId,
            motherId: ctx.motherId,
            season: this._clock.state.totalSeasonsElapsed,
            compatibilityK: ctx.compatibilityK,
            isHistoricalPair: ctx.isHistoricalPair,
            childId: ctx.childId,
        });
    }

    /** 求親遭拒或冷落時寫入心智記憶（裁決 66：不扣忠誠或資源） */
    public recordMarriageRejected(generalId: string, partnerId?: string): void {
        recordMarriageRejectedMindEvent({
            mind: this._mindWrite(),
            generalId,
            partnerId,
            season: this._clock.state.totalSeasonsElapsed,
        });
    }

    /** 世家系統是否已解鎖：第一位子嗣誕生後為真；讀取舊檔時有出生紀錄也視為已解鎖。 */
    public get familySystemUnlocked(): boolean {
        return this._familySystemUnlockedFlag || this._breedingBirthRecords.length > 0;
    }

    /** 結緣媒人首次紅娘叩門是否已完成（PROG-2-9613） */
    public get matchmakerFirstVisitDone(): boolean {
        return this._matchmakerFirstVisitDone;
    }

    public setMatchmakerFirstVisitDone(done: boolean): void {
        this._matchmakerFirstVisitDone = done;
    }

    /** 阿米敗戰小教學狀態（PROG-2-10322）；回傳複本 */
    public get amiTutor(): AmiTutorSave {
        return { ...this._amiTutor };
    }

    public setAmiTutor(next: AmiTutorSave): void {
        this._amiTutor = normalizeAmiTutorSave(next);
    }

    /** 本局已記下的結緣子嗣紀錄（回傳複本，外部改動不影響內部） */
    public breedingBirthRecords(): BreedingBirthRecord[] {
        return normalizeBreedingBirthRecords(this._breedingBirthRecords);
    }

    /** 親子好感、天賦小名碎片、同窗好友旗標的唯讀複本（PROG-2-10058）；寫入只在 GameSession 內，玩法與 UI 走 family.* 命令 */
    /** 本季在茶館打聽過的武將（換季就失效） */
    public findInquiredIds(): string[] {
        return this._findInquiries.season === this._clock.state.totalSeasonsElapsed ? [...this._findInquiries.ids] : [];
    }

    public async recordFindInquiry(generalId: string): Promise<void> {
        const ids = this.findInquiredIds();
        if (ids.indexOf(generalId) >= 0) return;
        this._findInquiries = { season: this._clock.state.totalSeasonsElapsed, ids: [...ids, generalId] };
        if (this._autoSave && this._save) await this.save();
    }

    public childLedger(): BloodlineChildLedgerState {
        return cloneChildLedger(this._childLedger);
    }

    /** 子嗣成長宿主（PROG-2-10058／10059）：family.childLedger／growthEvents 讀、family.resolveGrowthEvent 選擇；入帳只在權威端 */
    public get childGrowthHost(): ChildGrowthHost {
        return {
            childLedger: () => {
                const year = this._clock.state.currentYear;
                const children = this._familyChildren();
                return {
                    favor: { ...this._childLedger.favor },
                    favorDefault: CHILD_FAVOR_DEFAULT,
                    epithetFragments: this._childLedger.epithetFragments,
                    classmateFriends: { ...this._childLedger.classmateFriends },
                    children: children.map((g) => ({ id: g.id, name: g.name, age: Math.floor((g.age ?? 0) + 1e-9) })),
                    talkedThisYear: children.filter((g) => childTalkedThisYear(this._childLedger, g.id, year)).map((g) => g.id),
                    interactionCountThisYear: childInteractionCountOf(this._childLedger, year),
                };
            },
            growthEvents: () => {
                const table = this._bloodlineEvents();
                this._queuePrenatalFamily();
                return {
                    pending: [
                        ...this._bloodlinePending.flatMap((p) => {
                            const event = table.events.find((e) => e.id === p.eventId);
                            return event ? [{ childId: p.childId, eventId: p.eventId, year: p.year, titleKey: event.titleKey, descKey: event.descKey, options: event.options.map((o) => ({ id: o.id, labelKey: o.labelKey })) }] : [];
                        }),
                        // 待產期家庭小事件（PROG-2-10327）：同一個彈窗管道，childId 放母親 id
                        ...pendingPrenatalFamilyViews(PRENATAL_FAMILY_CONFIG, this._funState.prenatalFamily, this._clock.state.currentYear),
                    ],
                };
            },
            prenatalFamilyPrepare: (motherId, eventId, optionId) => {
                const prep = preparePrenatalFamilyClaim(PRENATAL_FAMILY_CONFIG, this._funState.prenatalFamily, motherId, eventId, optionId);
                return prep.ok ? { ok: true, bundleId: prep.claim.bundleId, grantKey: prep.claim.grantKey, sourceRef: prep.claim.sourceRef, resultKey: prep.claim.option.resultKey } : prep;
            },
            prenatalFamilyCommit: (motherId) => this._commitPrenatalFamily(motherId),
            resolveGrowthEvent: (childId, eventId, optionId) => this.resolveBloodlineEvent(childId, eventId, optionId),
            talkToChild: (childId) => this.talkToChild(childId),
            infantCare: () => this.infantCareView(),
            patInfant: (childId) => this.patInfant(childId),
            prenatalStatus: () => this.prenatalStatusView(),
            prenatalBlessing: (motherId) => this.blessPrenatal(motherId),
        };
    }

    /** 親子談話話題表（首次用到才載入並驗證） */
    private _childTalkConfig(): ChildTalkConfig {
        if (!this._childTalkCfg) this._childTalkCfg = loadChildTalkConfig();
        return this._childTalkCfg;
    }

    /** 本年親子互動次數（談話與成長事件選擇；跨年自動歸零）；首年目標清單的 y1_first_talk 讀這個 */
    public get childInteractionCountThisYear(): number {
        return childInteractionCountOf(this._childLedger, this._clock.state.currentYear);
    }

    /**
     * 親子談話（PROG-2-10070）：每名孩子每年一次；話題依該孩子累計談話次數輪替，好感增量由話題表決定。
     * 入帳：好感、談話紀錄、本年互動次數；成功後存檔。
     */
    public talkToChild(childId: string): ChildTalkOutcome {
        if (!this._familyChildren().some((g) => g.id === childId)) return { ok: false, reason: 'unknown-child' };
        const year = this._clock.state.currentYear;
        if (childTalkedThisYear(this._childLedger, childId, year)) return { ok: false, reason: 'already-talked' };
        const topic = childTalkTopicFor(this._childTalkConfig(), childTalkCountOf(this._childLedger, childId));
        const before = childFavorOf(this._childLedger, childId);
        let next = addChildFavor(this._childLedger, childId, topic.favorDelta);
        next = recordChildTalk(next, childId, year);
        this._childLedger = next;
        const favor = childFavorOf(next, childId);
        // 首年目標清單：真正的親子談話一次（y1_first_talk）
        this.recordChildInteraction();
        if (this._autoSave && this._save) this._saveQuietly();
        return { ok: true, result: { childId, topicId: topic.id, lineKey: childLineKeyFor(childId, topic.lineKey), favorDelta: favor - before, favor, interactionCountThisYear: childInteractionCountOf(next, year) } };
    }

    /** 幼兒近況（PROG-2-10235）：0～4 歲子嗣、本季摸頭剩餘次數與親子好感 */
    public infantCareView(): FamilyInfantCareResult {
        const season = this._clock.state.totalSeasonsElapsed;
        const infants = this._familyChildren()
            .filter((g) => isInfant(Math.floor((g.age ?? 0) + 1e-9)))
            .map((g) => ({
                id: g.id,
                name: g.name,
                age: Math.floor((g.age ?? 0) + 1e-9),
                gender: g.gender,
                patsLeft: infantPatsLeft(this._funState.infantPats, g.id, season),
                favor: childFavorOf(this._childLedger, g.id),
            }));
        return { season, infants };
    }

    /** 摸頭：親子好感 +1（每季每名限一次），入帳後存檔 */
    public patInfant(childId: string): FamilyPatInfantResult {
        const child = this._familyChildren().find((g) => g.id === childId);
        if (!child) return { ok: false, reason: 'unknown-child', season: this._clock.state.totalSeasonsElapsed, favorGain: 0, favor: 0 };
        const season = this._clock.state.totalSeasonsElapsed;
        const age = Math.floor((child.age ?? 0) + 1e-9);
        const res = patInfantRule(this._funState.infantPats, this._childLedger, childId, age, season);
        if (!res.ok) return { ok: false, reason: res.reason, season, favorGain: 0, favor: childFavorOf(this._childLedger, childId) };
        // 親子好感不在這裡入帳：與 FUN-01 共用「每孩子每季一筆」獎勵（grantKey fun01.{childId}.{season}），由呼叫端經 reward.claim 領取，重送或重載同季只入帳一次
        this._funState = { ...this._funState, infantPats: res.state };
        this.recordChildInteraction();
        if (this._autoSave && this._save) this._saveQuietly();
        return { ok: true, season, favorGain: 0, favor: childFavorOf(this._childLedger, childId), replyKey: res.replyKey };
    }

    /** 待產倒數與祈福狀態（PROG-2-10235）：待產中的母親、剩餘季數、這次待產是否已祈福 */
    public prenatalStatusView(): FamilyPrenatalStatusResult {
        const mothers = this._rosterRead()
            .filter((g) => ((g as { pregnancySeasonsLeft?: number }).pregnancySeasonsLeft ?? 0) > 0)
            .map((g) => ({
                id: g.id,
                name: g.name,
                gender: g.gender,
                remainingSeasons: (g as { pregnancySeasonsLeft?: number }).pregnancySeasonsLeft ?? 0,
                blessed: (this._funState.prenatal[g.id]?.uses ?? 0) >= PRENATAL_BLESSING_CONFIG.maxUsesPerPregnancy,
            }));
        return { silver: this.silverLedger.silverBalance(), costSilver: PRENATAL_BLESSING_CONFIG.costSilver, mothers };
    }

    /** 胎教祈福：扣家族銀兩、每次待產限 1 次；只記祈福紀錄（小名稀有度權重增量），不直接加屬性 */
    public blessPrenatal(motherId: string): FamilyPrenatalBlessingResult {
        const mother = this._rosterRead().find((g) => g.id === motherId);
        if (!mother || ((mother as { pregnancySeasonsLeft?: number }).pregnancySeasonsLeft ?? 0) <= 0) return { ok: false, reason: 'not-pregnant', silver: this.silverLedger.silverBalance() };
        const silver = this.silverLedger.silverBalance();
        const prior = this._funState.prenatal[motherId] ?? emptyPrenatalBlessingState();
        const res = performPrenatalBlessing(prior, silver);
        if (!res.ok) return { ok: false, reason: res.reason, silver };
        if (!this.silverLedger.spendSilver(silver - res.silver)) return { ok: false, reason: 'silver-low', silver };
        this._funState = { ...this._funState, prenatal: { ...this._funState.prenatal, [motherId]: res.state } };
        if (this._autoSave && this._save) this._saveQuietly();
        return { ok: true, silver: this.silverLedger.silverBalance() };
    }

    /** 待產中的母親與剩餘季數 */
    private _pregnantMothers(): Array<{ id: string; remainingSeasons: number }> {
        return this._rosterRead()
            .map((g) => ({ id: g.id, remainingSeasons: (g as { pregnancySeasonsLeft?: number }).pregnancySeasonsLeft ?? 0 }))
            .filter((m) => m.remainingSeasons > 0);
    }

    /**
     * 待產期家庭小事件（PROG-2-10327）：待產母親本季還沒排過就抽一題進待決（同季重複呼叫不變）。
     * 待產第一季在查詢待決時補排（受孕當季），之後每季換季也會排；種子＝存檔種子，不動主亂數。
     */
    private _queuePrenatalFamily(): void {
        const mothers = this._pregnantMothers();
        if (mothers.length === 0 && Object.keys(this._funState.prenatalFamily).length === 0) return;
        const orphanIds = this._familyChildren()
            .filter((g) => { const kin = g as GeneralConfig & { fatherId?: string; motherId?: string }; return !kin.fatherId && !kin.motherId && (g.age ?? 0) < 15; })
            .map((g) => g.id).sort();
        const out = queuePrenatalFamily(PRENATAL_FAMILY_CONFIG, this._funState.prenatalFamily, { mothers, orphanIds, seasonNo: this._clock.state.totalSeasonsElapsed, seed: this.magistrateUid ?? '' });
        if (JSON.stringify(out.state) === JSON.stringify(this._funState.prenatalFamily)) return;
        this._funState = { ...this._funState, prenatalFamily: out.state };
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 獎勵已入帳後，把這件家庭小事件標成已處理 */
    private _commitPrenatalFamily(motherId: string): void {
        this._funState = { ...this._funState, prenatalFamily: commitPrenatalFamilyResolve(this._funState.prenatalFamily, motherId) };
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 獎勵框架 spouseBond 效果入帳：夫妻好感加減（沿用送禮好感 0～100），回傳實際增量 */
    public grantSpouseBond(motherId: string, delta: number): number {
        return this._addSeasonalGiftAffection(motherId, delta, 'spouseBond');
    }

    /** 獎勵框架 prenatalNickname 效果入帳：本次待產的高階小名權重增量（與胎教祈福共用同一筆紀錄） */
    public grantPrenatalNicknameWeight(motherId: string, weight: number): number {
        const prior = this._funState.prenatal[motherId] ?? emptyPrenatalBlessingState();
        const next = Math.max(0, prior.rarityWeightDelta + weight);
        this._funState = { ...this._funState, prenatal: { ...this._funState.prenatal, [motherId]: { ...prior, rarityWeightDelta: next } } };
        return next - prior.rarityWeightDelta;
    }

    /** 產後清掉不再待產的母親的祈福紀錄 */
    private _pruneFinishedPrenatal(): void {
        const pregnant = new Set(this._rosterRead().filter((g) => ((g as { pregnancySeasonsLeft?: number }).pregnancySeasonsLeft ?? 0) > 0).map((g) => g.id));
        const stale = Object.keys(this._funState.prenatal).filter((id) => !pregnant.has(id));
        const staleFamily = Object.keys(this._funState.prenatalFamily).filter((id) => !pregnant.has(id));
        if (stale.length === 0 && staleFamily.length === 0) return;
        const next = { ...this._funState.prenatal };
        for (const id of stale) delete next[id];
        const nextFamily = { ...this._funState.prenatalFamily };
        for (const id of staleFamily) delete nextFamily[id];
        this._funState = { ...this._funState, prenatal: next, prenatalFamily: nextFamily };
    }

    /**
     * 義叔贈禮（PROG-2-10235）：子嗣誕生或抓周時，雙親的結義兄弟姊妹有機會贈禮。
     * 亂數只用 childId＋階段做雜湊，不動遊戲主亂數序列；每名子嗣每階段只擲一次（紀錄在子嗣資料 oathGiftStages）。
     * 屬性禮直接加在子嗣屬性上，名頭禮只記在 oathGift；兩者都寫進子嗣資料並發 OathGiftGiven 事件。
     */
    private _rollOathGiftFor(childId: string, stage: GiftStage): void {
        const roster = this._roster.getAll();
        const child = roster.find((g) => g.id === childId) as (GeneralConfig & { fatherId?: string; motherId?: string; oathGift?: OathGift; oathGiftStages?: string[] }) | undefined;
        if (!child || child.oathGiftStages?.includes(stage)) return;
        const kin = oathKinOfParents(this._swornState, child.fatherId ?? null, child.motherId ?? null).filter((id) => roster.some((g) => g.id === id && !isGeneralDead(g)));
        let n = 0;
        const random = (): number => {
            n += 1;
            let h = 2166136261;
            for (const ch of `${childId}|${stage}|${n}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
            return ((h >>> 0) % 100000) / 100000;
        };
        const gift = rollOathGift({ stage, oathKinIds: kin, giftsGiven: child.oathGift ? 1 : 0, random });
        const updated: Record<string, unknown> = { ...child, oathGiftStages: [...(child.oathGiftStages ?? []), stage] };
        if (gift) {
            updated.oathGift = gift;
            if (gift.kind === 'stat' && gift.stat && GIFT_STAT_KEYS.includes(gift.stat) && typeof gift.bonus === 'number') {
                const key = gift.stat;
                if (statLayerOf(updated) === 'percent') {
                    const top = updated[key];
                    if (typeof top === 'number') updated[key] = top + gift.bonus;
                    const stats = updated.stats as Record<string, number> | undefined;
                    if (stats && typeof stats[key] === 'number') updated.stats = { ...stats, [key]: stats[key] + gift.bonus };
                } else {
                    Object.assign(updated, addPercentBonus(updated, key as LayeredStatKey, gift.bonus));
                }
                const layers = updated.dualLayerStats as Record<string, { base?: number; current?: number }> | undefined;
                const layer = layers?.[key];
                if (layers && layer) updated.dualLayerStats = { ...layers, [key]: { ...layer, ...(typeof layer.base === 'number' ? { base: layer.base + gift.bonus } : {}), ...(typeof layer.current === 'number' ? { current: layer.current + gift.bonus } : {}) } };
            }
        }
        this._roster.replaceAll(roster.map((g) => (g.id === childId ? (updated as unknown as GeneralConfig) : g)));
        if (!gift) return;
        const giver = roster.find((g) => g.id === gift.giverId);
        this._emit(GAME_SESSION_EVENTS.OathGiftGiven, { childId, childName: child.name, giverName: giver?.name ?? gift.giverId, giverGender: giver?.gender, gift } satisfies OathGiftGivenPayload);
    }

    /** 剛出生、玩家還沒取過名的孩子（母親已生產完）；大廳接「孩子出生」頁用 */
    public pendingChildNaming(): (ChildNameContext & { motherId: string })[] {
        const roster = this._roster.getAll() as (GeneralConfig & NamableChild)[];
        const byId = new Map(roster.map((g) => [g.id, g]));
        return roster
            .filter((g) => g.motherId && (g.age ?? 0) <= 0 && !g.namedByPlayer && !(byId.get(g.motherId)?.pregnancySeasonsLeft ?? 0))
            .map((g) => ({ childId: g.id, gender: g.gender, motherId: g.motherId!, motherName: byId.get(g.motherId!)?.name, fatherName: byId.get(g.fatherId ?? '')?.name }));
    }

    /** 幫孩子取名（只能一次）；空白＝預設名 */
    public async renameChild(childId: string, input: string): Promise<{ ok: true; name: string } | { ok: false; reason: ChildNameError | 'notFound' }> {
        const ctx = this.pendingChildNaming().find((c) => c.childId === childId);
        if (!ctx) return { ok: false, reason: 'notFound' };
        const result = resolveChildName(input, ctx);
        if (!result.ok) return result;
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === childId ? ({ ...g, name: result.name, namedByPlayer: true } as GeneralConfig) : g)));
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 本季剛出生的子嗣（母親本季待產結束）各擲一次誕生贈禮 */
    private _rollBirthOathGifts(bornMotherIds: readonly string[]): void {
        if (bornMotherIds.length === 0) return;
        const newborns = this._roster.getAll().filter((g) => bornMotherIds.includes((g as { motherId?: string }).motherId ?? '') && (g.age ?? 0) <= 1);
        for (const baby of newborns) this._rollOathGiftFor(baby.id, 'birth');
    }

    /** 家族裡活著的孩子：家族登記的非配偶成員＋名冊上有父或母的武將（歲末成長事件與親子談話共用） */
    private _familyChildren(): GeneralConfig[] {
        const roster = this._roster.getAll();
        const childIds = new Set<string>(this._family.members().filter((m) => m.kind !== 'spouse').map((m) => m.personId));
        for (const general of roster) {
            const kin = general as GeneralConfig & { fatherId?: string; motherId?: string };
            if (kin.fatherId || kin.motherId) childIds.add(general.id);
        }
        return roster.filter((g) => childIds.has(g.id) && !isGeneralDead(g));
    }

    /** 事件表（首次用到才載入並驗證；資料不合格會丟例外，開機就看得到） */
    private _bloodlineEvents(): BloodlineEventTable {
        if (!this._bloodlineTable) this._bloodlineTable = loadBloodlineY3Y5Events();
        return this._bloodlineTable;
    }

    /**
     * 歲末排程（PROG-2-10059）：家族裡每位 9～11 歲的子嗣（含 7 歲起長大的幼苗、親生、義子與家臣子）各排至多一件成長事件進待決佇列。
     * 只排佇列、不彈窗、不入帳；孩子名單＝家族登記的非配偶成員＋名冊上有父或母的武將，已過世者略過。
     */
    private _queueBloodlineGrowthEvents(year: number): PendingBloodlineEvent[] {
        const children = this._familyChildren().map((g) => ({ id: g.id, age: g.age }));
        const queued = queueBloodlineGrowthEvents(this._bloodlineEvents(), this._bloodlineEventState, this._bloodlinePending, children, year);
        this._bloodlinePending = queued.pending;
        return queued.added;
    }

    /** 待決成長事件（唯讀複本；文字只給 i18n key） */
    public pendingBloodlineEvents(): PendingBloodlineEvent[] {
        return this._bloodlinePending.map((p) => ({ ...p }));
    }

    /** 已觸發的成長事件紀錄（唯讀複本） */
    public bloodlineEventRecords(): BloodlineEventState['records'] {
        return this._bloodlineEventState.records.map((r) => ({ ...r }));
    }

    /**
     * 玩家選擇成長事件選項（PROG-2-10059）：事件必須在待決佇列，同一孩子同一事件只能選一次。
     * 入帳：五維加減（寫回名冊）、親子好感／小名碎片／同窗好友（帳本）、家族聲望、家族銀兩（走 silverLedger；餘額不足整件不生效）。
     */
    public resolveBloodlineEvent(childId: string, eventId: string, optionId: string): GrowthEventResolveOutcome {
        const out = resolvePendingBloodlineEvent(this._bloodlineEvents(), this._bloodlineEventState, this._bloodlinePending, childId, eventId, optionId, this._clock.state.currentYear);
        if (!out.ok) return { ok: false, reason: out.reason };
        const { effects } = out;
        const cost = bloodlineSilverCost(effects);
        if (cost > 0 && !this.silverLedger.spendSilver(cost)) return { ok: false, reason: 'silver-low' };
        if (typeof effects.silver === 'number' && effects.silver > 0) this.silverLedger.creditSilver(effects.silver);
        this._bloodlineEventState = out.state;
        this._bloodlinePending = out.pending;
        this._childLedger = addChildInteraction(applyBloodlineEffectsToLedger(this._childLedger, childId, effects), this._clock.state.currentYear);
        this._applyBloodlineStats(childId, effects);
        if (typeof effects.prestige === 'number' && effects.prestige !== 0) {
            const before = clanPrestigeTierOf(this._clanPrestige);
            this._clanPrestige = Math.max(0, this._clanPrestige + effects.prestige);
            const tier = clanPrestigeTierOf(this._clanPrestige);
            this._emit(GAME_SESSION_EVENTS.ClanPrestigeChanged, { generalId: childId, gain: effects.prestige, prestige: this._clanPrestige, tier, tierUp: tier > before } satisfies ClanPrestigeChangedPayload);
        }
        if (this._autoSave && this._save) this._saveQuietly();
        const applied: Record<string, number | boolean> = {};
        for (const [key, value] of Object.entries(effects)) if (typeof value === 'number' || typeof value === 'boolean') applied[key] = value;
        return { ok: true, result: { childId, eventId, optionId: out.option.id, resultKey: childLineKeyFor(childId, out.resultKey), effects: applied, ...(cost > 0 ? { silverSpent: cost } : {}) } };
    }

    private _applyBloodlineStats(childId: string, effects: Parameters<typeof applyBloodlineStatDeltas>[1]): void {
        const roster = this._roster.getAll();
        const child = roster.find((g) => g.id === childId);
        if (!child) return;
        let patched: GeneralConfig;
        if (statLayerOf(child) === 'percent') {
            const current = { str: child.str ?? child.stats?.str ?? 0, int: child.int ?? child.stats?.int ?? 0, lea: child.lea ?? child.stats?.lea ?? 0, pol: child.pol ?? child.stats?.pol ?? 0, cha: child.cha ?? child.stats?.cha ?? 0 };
            const next = applyBloodlineStatDeltas(current, effects);
            if (!next) return;
            patched = { ...child, ...next, stats: { ...(child.stats ?? {}), ...next } };
        } else {
            // 大數值層：只把事件的增減量換算後寫回（正向加成不會把超過百分制上限的原值改小）
            const deltas = Object.entries(bloodlineStatDeltas(effects)) as [LayeredStatKey, number][];
            if (deltas.length === 0) return;
            patched = deltas.reduce((g, [key, delta]) => addPercentBonus(g, key, delta, BLOODLINE_STAT_CAP), child);
        }
        this._roster.replaceAll(roster.map((g) => (g.id === childId ? patched : g)));
    }

    /** 新手樂趣四功能狀態（唯讀複本；寫入走 setFunState） */
    public funState(): FunState {
        return cloneFunState(this._funState);
    }

    public setFunState(next: FunState): void {
        this._funState = normalizeFunState(next);
        if (this._autoSave && this._save) this._saveQuietly();
    }

    /** 獎勵框架 childBond 效果入帳：親子好感加減（夾在 0～100），回傳實際增量（已到上限為 0） */
    public grantChildFavor(childId: string, delta: number): number {
        const before = childFavorOf(this._childLedger, childId);
        this._childLedger = addChildFavor(this._childLedger, childId, delta);
        return childFavorOf(this._childLedger, childId) - before;
    }

    /** 單一子嗣的親子好感（沒紀錄回預設值） */
    public childFavor(childId: string): number {
        return childFavorOf(this._childLedger, childId);
    }

    /** 解析全球征途階段（MVP-13）：指定階段已啟用就用它；未知或未啟用則回到第一個可玩階段 */
    public resolveCampaignStage(requestedId: string | undefined): CampaignStageDef {
        if (requestedId !== undefined && isCampaignStagePlayable(requestedId)) {
            return getCampaignStage(requestedId)!;
        }
        return enabledCampaignStages()[0];
    }

    /** 名士是否可用：累計占卜次數或劇情錨點（官階／遊戲年份）任一達成（PROG-2-1951） */
    public isSageUnlocked(sageId: string): boolean {
        return isSageAvailable(sageId, { divinationCount: this._oracleCount, officerTier: this._officerState.currentTier, year: this._clock.state.currentYear });
    }

    public itemCount(itemId: string): number {
        return itemCount(this._inventory, itemId);
    }

    /** 主城倉庫擴容次數（倉庫系統 §倉庫容量）；存成庫存標記道具，沿用既有庫存存檔 */
    public get warehouseExpansions(): number {
        return this.itemCount(WAREHOUSE_EXPANSION_ITEM);
    }

    /**
     * 主城倉庫已用格數：只計統一物件庫中一般倉庫列的格數（BagDomain.countGeneralBagSlots，倉庫容量規格 §2.2）。
     * 扁平道具（起始求籤令、試煉令等）不是倉庫列、倉庫面板也不列出，不計格；擴容標記同樣不計。
     * 已裝在武將身上的列（equippedBy）在武將背包，不計入倉庫（PROG-2-1360，BAG-10）。
     */
    public get warehouseUsedSlots(): number {
        const stored = this._inventoryRecords.filter((record) => !record.equippedBy);
        return countGeneralBagSlots(stored);
    }

    /**
     * 季結的定期物品發放（PROG-2-9203）：入學令每季 +1、封頂 3、溢出折 5000 金，全在權威端判定。
     * 以持久化高水位冪等；API 失敗只記警告不擋季結（下一季會依高水位補發）。
     */
    private async _settleSeasonItemGrants(seasonIndex: number): Promise<void> {
        if (!this._itemApi) return;
        try {
            const res = await this._itemApi.cmd('item.settlePeriodic', { ruleId: ADMISSION_SEASON_RULE_ID, nowIndex: seasonIndex });
            if (isApiFail(res)) console.warn(`[GameSession] 入學令季發失敗 ${res.errorCode} ${res.message}`);
        } catch (error) {
            console.warn('[GameSession] 入學令季發例外', error);
        }
    }

    /**
     * 戰後里程碑的戰法筆記（PROG-2-9205 遷移示範）：每個「武將×里程碑」領一次獎勵套件，經 reward.claim 入帳。
     * grantKey 讓重送冪等；API 失敗只記警告不擋戰後結算（里程碑已寫進戰績，不會再次觸發，屬可接受的極端情況，列入待決）。
     */
    private async _claimMilestoneNotes(entries: ReadonlyArray<{ generalId: string; newMilestones: readonly string[] }>): Promise<void> {
        if (!this._rewardApi) return;
        for (const entry of entries) {
            for (const milestoneId of entry.newMilestones) {
                if (!hasTacticNoteReward(milestoneId)) continue;
                try {
                    const res = await this._rewardApi.cmd('reward.claim', {
                        bundleId: milestoneBundleId(milestoneId),
                        grantKey: `milestone:${entry.generalId}:${milestoneId}`,
                        source: { kind: 'milestone', ref: milestoneId },
                    });
                    if (isApiFail(res)) console.warn(`[GameSession] 里程碑獎勵領取失敗 ${milestoneId} ${res.errorCode} ${res.message}`);
                } catch (error) {
                    console.warn('[GameSession] 里程碑獎勵領取例外', error);
                }
            }
        }
    }

    /**
     * 軍令狀免費來源（PROG-2-9709）：Boss 關首勝 ×1、年終守城勝 ×2、每季第一場戰鬥勝利 ×1，經 reward.claim 入帳。
     * grantKey 冪等（同關／同年／同季重送不重領），所以每場勝利都呼叫；沒綁 API 就不發，失敗只記警告、不擋戰後結算。
     */
    private async _claimQuickResolveWrits(result: BattleResult, options: RecordBattleOptions): Promise<number> {
        const clock = this._clock.state;
        const before = itemCount(this._inventory, ITEM_QUICK_RESOLVE_WRIT);
        await this._claimSupportTickets(quickResolveWritClaimsFor({
            result,
            stageId: options.stageId,
            isBossStage: isExtremeStage(options.stageId),
            isDefense: Boolean(options.defense),
            year: clock.currentYear,
            season: clock.currentSeason,
        }));
        // 重送已領過的不會入帳，所以用庫存差額當實際張數
        return Math.max(0, itemCount(this._inventory, ITEM_QUICK_RESOLVE_WRIT) - before);
    }

    /**
     * 第一次完成戰鬥的連線券（PROG-2-12389）：入帳成功（或重送回「已領過」）才記旗標並存檔，回傳這次實際新發的張數。
     * 冪等鍵固定，旗標只是快取；沒綁 API（純邏輯測試）或失敗就不記，下次進大廳／下一場會再試。
     */
    private async _claimFirstBattleTickets(): Promise<number> {
        if (this._firstBattleTicketGranted || !this._rewardApi) return 0;
        const claim = firstBattleTicketClaim();
        await this._awaitRewardReady();
        try {
            const res = await this._rewardApi.cmd('reward.claim', { bundleId: claim.bundleId, grantKey: claim.grantKey, source: claim.source });
            if (isApiFail(res)) {
                console.warn(`[GameSession] 第一場連線券領取失敗 ${res.errorCode} ${res.message}`);
                return 0;
            }
            this._firstBattleTicketGranted = true;
            const replayed = res.replayed === true || (res.result as { replayed?: boolean } | undefined)?.replayed === true;
            return replayed ? 0 : FIRST_BATTLE_TICKET_AMOUNT;
        } catch (error) {
            console.warn('[GameSession] 第一場連線券領取例外', error);
            return 0;
        }
    }

    /** 已打過戰鬥（打贏過、通關過、有戰鬥快照序號）但連線券還沒發的舊檔：進大廳時補發一次，回傳補發張數（PROG-2-12389） */
    public async backfillFirstBattleTickets(): Promise<number> {
        if (this._firstBattleTicketGranted) return 0;
        if (!this._firstBattleCleared && this._clearedStageIds.length === 0 && this._battleSerial === 0) return 0;
        const granted = await this._claimFirstBattleTickets();
        if (this._firstBattleTicketGranted && this._autoSave && this._save) await this.save();
        return granted;
    }

    /** 第一場仗連線券是否已入帳（測試與介面判斷用） */
    public get firstBattleTicketGranted(): boolean {
        return this._firstBattleTicketGranted;
    }

    /** 連線模式判斷：有遊戲伺服器位址就代表 gems 抽卡由伺服器扣款（伺服器餘額會覆蓋本機 gems）。測試可用 setDailyJadeServerProbe 換掉 */
    private _dailyJadeServerProbe: () => boolean = () => {
        try { return services().serverGachaRoll() !== null; } catch { return false; }
    };

    public setDailyJadeServerProbe(probe: () => boolean): void {
        this._dailyJadeServerProbe = probe;
    }

    /**
     * 每日靈玉入帳：逐份經 reward.claim（金額在 reward-config.json 的 BUNDLE_DAILY_JADE_*），重送回「已領過」不重複入帳；
     * 連線模式（伺服器會覆蓋本機 gems）不發；有新入帳才發 DailyJadeGranted 讓畫面出提示。失敗只記警告、不擋登入。
     */
    private async _claimDailyJade(claims: readonly SupportTicketClaim[], origin: 'login' | 'outing' = 'login'): Promise<{ ok: boolean; amount: number }> {
        // 沒有可領的（沒綁 API／無套件／連線模式）視為成功：沒有待發放的東西
        if (!this._rewardApi || claims.length === 0) return { ok: true, amount: 0 };
        if (DAILY_JADE_CONFIG.skipWhenServerLinked && this._dailyJadeServerProbe()) return { ok: true, amount: 0 };
        let amount = 0;
        let streak = false;
        let ok = true;
        // Streak bundle part of this grant only (the streak note shows it, not the day's total)
        let streakAmount = 0;
        await this._awaitRewardReady();
        for (const claim of claims) {
            try {
                const res = await this._rewardApi.cmd('reward.claim', { bundleId: claim.bundleId, grantKey: claim.grantKey, source: claim.source });
                if (isApiFail(res)) { ok = false; console.warn(`[GameSession] 每日靈玉領取失敗 ${claim.grantKey} ${res.errorCode} ${res.message}`); continue; }
                const replayed = res.replayed === true || (res.result as { replayed?: boolean } | undefined)?.replayed === true;
                if (replayed) continue;
                const got = dailyJadeAmountOf(claim.bundleId);
                amount += got;
                if (claim.bundleId === DAILY_JADE_CONFIG.streak.bundleId) { streak = true; streakAmount += got; }
            } catch (error) {
                ok = false;
                console.warn('[GameSession] 每日靈玉領取例外', error);
            }
        }
        // origin 讓畫面分辨來源：出巡來源的小提示由 ServiceLoader 略過（統一領獎畫面只顯示一次）
        if (amount > 0) this._emit(GAME_SESSION_EVENTS.DailyJadeGranted, { amount, streak, streakAmount, origin });
        return { ok, amount };
    }

    /**
     * 補發以前漏掉的登入靈玉、連登靈玉、週連線券：沿用原 grantKey，全部做完只發一次 LoginMakeupGranted。
     * 哪些可補見 LoginMakeupSources；連線模式不補靈玉（連線券照補）。失敗的下次登入再試。
     */
    private async _claimLoginMakeup(): Promise<void> {
        if (!this._rewardApi) return;
        await this._awaitRewardReady();
        const jade = DAILY_JADE_CONFIG.enabled && !(DAILY_JADE_CONFIG.skipWhenServerLinked && this._dailyJadeServerProbe());
        const claims = loginMakeupClaims(this._loginStreak, this._rewardMeta.grants, jade);
        const got: Record<string, number> = { gems: 0, mentorTickets: 0 };
        for (const claim of claims) {
            try {
                const res = await this._rewardApi.cmd('reward.claim', { bundleId: claim.bundleId, grantKey: claim.grantKey, source: claim.source });
                if (isApiFail(res)) { console.warn(`[GameSession] 登入獎勵補發失敗 ${claim.grantKey} ${res.errorCode} ${res.message}`); continue; }
                const result = res.result as { replayed?: boolean; plan?: Array<{ applied: { id?: unknown; amount?: unknown } }> } | undefined;
                if (res.replayed === true || result?.replayed === true) continue;
                for (const line of result?.plan ?? []) got[String(line.applied.id)] += Number(line.applied.amount);
            } catch (error) {
                console.warn('[GameSession] 登入獎勵補發例外', error);
            }
        }
        if (got.gems > 0 || got.mentorTickets > 0) this._emit(GAME_SESSION_EVENTS.LoginMakeupGranted, { gems: got.gems, tickets: got.mentorTickets });
    }

    /**
     * 連線券免費來源（SUP-11）：逐份經 reward.claim 入帳（張數在 reward-config.json 的 BUNDLE_SUPPORT_TICKET_*）。
     * grantKey 讓重送冪等；沒綁 API（純邏輯測試）就不發；失敗只記警告、不擋結業或登入。
     */
    /** 每天第一次完成出巡任務 +靈玉（出巡結束時呼叫）；同日第二次、連點都由 grantKey 擋下；連線模式先不發。回報發放是否成功（失敗時呼叫端保留快照待重試） */
    public async claimOutingDailyJade(epochMs: number, retreated = false): Promise<number | null> {
        const claim = dailyOutingJadeClaim(loginDayOf(epochMs), DAILY_JADE_CONFIG, retreated);
        if (!claim) return 0;
        const res = await this._claimDailyJade([claim], 'outing');
        // 失敗回 null；成功回本次實際入帳的靈玉（同日重送為 0）
        return res.ok ? res.amount : null;
    }

    /**
     * 出巡滿分盲盒入帳：經 reward.claim 的 BUNDLE_OUTING_BOX_*；冪等鍵含出巡種子，同一次出巡只入帳一次（重送回同一結果）。
     * 回實際入帳量（糧草滿倉會被截斷）；之前已入帳並回報過回 OUTING_BOX_ALREADY_CLAIMED；沒綁 API、套件不存在或失敗回 null。
     */
    /** 這趟出巡盲盒是否已在主存檔的發放紀錄裡（已領記號與入帳同一次存檔）；重開補發前先查 */
    public hasOutingBoxGrant(seed: string): boolean {
        const key = outingBoxGrantKey(seed);
        return this._rewardMeta.grants.some((g) => g.key === key);
    }

    /** 已入帳但存檔沒成功的盲盒：重送回 replayed 時仍要回報那次的入帳量 */
    private readonly _outingBoxUnsaved = new Set<string>();

    public async claimOutingBox(type: string, amount: number, seed: string, actorId = ''): Promise<number | null> {
        if (!this._rewardApi) return null;
        try {
            const key = outingBoxGrantKey(seed);
            const res = await this._rewardApi.cmd('reward.claim', {
                bundleId: outingBoxBundleId(type as BoxRewardType, amount), grantKey: key, source: { kind: 'outing', ref: type === 'generalExp' ? actorId : seed },
            });
            if (isApiFail(res)) { console.warn(`[GameSession] 出巡盲盒入帳失敗 ${res.errorCode} ${res.message}`); return null; }
            const result = res.result as { replayed?: boolean; plan?: Array<{ applied?: { amount?: unknown } }> } | undefined;
            const replayed = res.replayed === true || result?.replayed === true;
            if (replayed && !this._outingBoxUnsaved.has(key)) return OUTING_BOX_ALREADY_CLAIMED;
            const plan = result?.plan;
            const applied = plan?.[0]?.applied?.amount;
            const credited = typeof applied === 'number' ? applied : amount;
            // 入帳後立刻存檔（grant 紀錄隨 rewardMeta 存）；存檔失敗回 null，呼叫端保留待領，重送靠 grantKey 冪等不重發
            this._outingBoxUnsaved.add(key);
            if (this._autoSave && this._save) await this.save();
            this._outingBoxUnsaved.delete(key);
            return credited;
        } catch (error) {
            console.warn('[GameSession] 出巡盲盒入帳或存檔失敗', error);
            return null;
        }
    }

    private async _claimSupportTickets(claims: readonly SupportTicketClaim[], io: AcademyGraduateIo | null = null): Promise<void> {
        if (!this._rewardApi) return;
        for (const claim of claims) {
            if (io) {
                // 命令處理器裡：直呼 reward.claim 處理器；領取失敗不擋結業（與排佇列版同）
                try { await io.invoke('reward.claim', { bundleId: claim.bundleId, grantKey: claim.grantKey, source: claim.source }); } catch (error) { console.warn(`[GameSession] 連線券領取失敗 ${claim.grantKey}`, error); }
                continue;
            }
            await this._awaitRewardReady();
            try {
                const res = await this._rewardApi.cmd('reward.claim', { bundleId: claim.bundleId, grantKey: claim.grantKey, source: claim.source });
                if (isApiFail(res)) console.warn(`[GameSession] 連線券領取失敗 ${claim.grantKey} ${res.errorCode} ${res.message}`);
            } catch (error) {
                console.warn('[GameSession] 連線券領取例外', error);
            }
        }
    }

    /**
     * 玩家庫存表的唯一寫入口（PROG-2-9203）：舊玩法路徑與物品庫存 base 的家庭倉庫 port 共用，
     * 之後要掛稽核或事件只改這一處。傳入的表要是新物件（PlayerInventory 不可變）。
     */
    private _setInventory(next: PlayerInventory): void {
        this._inventory = next;
    }

    /** 入庫後把數量增加的部分寫進取得紀錄（ITM-05）；只記增加，不記扣除。 */
    private _recordGain(before: PlayerInventory, source: ItemSource): void {
        this._itemAcquisitionLog = appendAcquisitions(this._itemAcquisitionLog, diffAcquisitions(before, this._inventory, source));
    }

    /** 增加道具（商城購買、活動獎勵）並自動存檔；source 為取得來源（ITM-05），不給為 UNKNOWN */
    public async addItem(itemId: string, amount: number, source: ItemSource = 'UNKNOWN'): Promise<number> {
        const before = this._inventory;
        this._setInventory(addItem(this._inventory, itemId, amount));
        this._recordGain(before, source);
        services().audio.playUiSfx('item.acquire');
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        return this.itemCount(itemId);
    }

    public get hasSaveService(): boolean {
        return this._save !== null;
    }

    public setRosterStore(store: RosterStore): void {
        this._roster = store;
    }

    public setEventEmitter(emitter: SessionEventEmitter | null): void {
        this._events = emitter;
    }

    public setLifecycle(lifecycle: SeasonLifecycle | null): void {
        this._lifecycle = lifecycle;
    }

    /**
     * 讀檔完成後要補做的事（例如把名冊裡的子嗣補回血統圖）：任何讀檔入口都會經過，呼叫端不必記得另外補。
     * 失敗只記警告，不讓讀檔失敗。
     */
    public setPostLoadHook(hook: (() => void | Promise<void>) | null): void {
        this._postLoadHook = hook;
    }

    public setSaveService(service: SessionSaveService | null): void {
        this._save = service;
    }

    /** 綁共通 API（PROG-2-9203）：季結的定期物品發放經它走 item.settlePeriodic */
    public setItemApi(api: IApiClient | null): void {
        this._itemApi = api;
    }

    /** 綁共通 API（PROG-2-9205）：戰後里程碑獎勵經它走 reward.claim */
    public setRewardApi(api: IApiClient | null): void {
        this._rewardApi = api;
    }

    /** 獎勵表就緒等待（ServiceLoader 綁）：冷啟動讀檔當下表還沒載入，登入類 reward.claim 要先等它，否則回 E321 漏發 */
    private _rewardReady: (() => Promise<void>) | null = null;

    public setRewardReady(ready: (() => Promise<void>) | null): void {
        this._rewardReady = ready;
    }

    /** 載入失敗只記警告，後續 claim 照舊回失敗（不記 grantKey、不標已領） */
    private async _awaitRewardReady(): Promise<void> {
        if (!this._rewardReady) return;
        try { await this._rewardReady(); } catch (error) { console.warn('[GameSession] 獎勵表載入失敗', error); }
    }

    /** 任務 base 的權威狀態 port（PROG-2-9209） */
    public questAuthority(): QuestAuthority {
        return {
            state: () => this._questState,
            setState: (state) => { this._questState = state; },
        };
    }

    /** 收藏／圖鑑的權威狀態 port：collection.unlock 寫入、學府童言收錄讀取 */
    public collectionAuthority(): CollectionAuthority {
        return {
            state: () => this._collectionState,
            setState: (state) => { this._collectionState = state; },
        };
    }

    /** 獎勵 base 的權威狀態 port（PROG-2-9205）：亂數會話、保底、發放紀錄隨存檔 rewardMeta 保存 */
    public rewardAuthority(): RewardAuthority {
        return {
            meta: () => this._rewardMeta,
            holdActionSaves: () => {
                const release = this.holdActionSaves();
                // 放行會走 save.full 指令，不能在指令裡等它（會互等）
                return async () => { void release().catch((error) => console.warn('[GameSession] reward save failed', error)); };
            },
            // Claim keys are committed after the wallet/item writes saved, so save once more
            // (not awaited: this runs inside a queued command).
            setMeta: (meta) => {
                this._rewardMeta = meta;
                if (this._autoSave && this._save) void this.save().catch((error) => console.warn('[GameSession] reward save failed', error));
            },
        };
    }

    /** 劇情 base 的權威狀態 port（PROG-2-9208）：旗標、已看紀錄、打斷佇列隨存檔 storyMeta 保存 */
    public storyAuthority(): StoryAuthority {
        return {
            meta: () => this._storyMeta,
            setMeta: (meta) => { this._storyMeta = meta; },
        };
    }

    /**
     * 物品庫存的權威存放 port（PROG-2-9203）：家庭倉庫＝既有的玩家庫存表（存檔形狀不變），
     * 其他持有者尚未開放（回 null）。由 ServiceLoader 綁到本機 adapter；本類別只提供存取，規則在 ItemCommands。
     */
    public itemAuthority(): ItemAuthority {
        const isHome = (holder: HolderRef, container: string): boolean => holder.kind === 'household' && container === DEFAULT_CONTAINER_ID;
        return {
            read: (holder, container): StockTable | null => {
                if (isHome(holder, container)) return { ...this._inventory };
                if (holder.kind === 'general' && container === DEFAULT_CONTAINER_ID) return { ...(this._generalProductStock[holder.id] ?? {}) };
                return null;
            },
            write: (holder, container, next, why) => {
                if (holder.kind === 'general' && container === DEFAULT_CONTAINER_ID) {
                    // 武將成品庫存：整表寫回，空表即移除（不計取得紀錄，不動家庭倉庫）
                    const clean = normalizeGeneralProductStock({ [holder.id]: next })[holder.id];
                    const rest = { ...this._generalProductStock };
                    delete rest[holder.id];
                    this._generalProductStock = clean ? { ...rest, [holder.id]: clean } : rest;
                    if (this._autoSave && this._save) this._saveQuietly();
                    return;
                }
                if (!isHome(holder, container)) return;
                const before = this._inventory;
                this._setInventory(normalizeInventory(next));
                // 退還與消耗不算取得；其餘來源折成既有取得紀錄的 EVENT／TASK／SHOP／DROP／DECOMPOSE
                if (why.delta > 0 && why.reason !== 'REFUND') this._recordGain(before, itemSourceOf(why.reason));
                this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
            },
            meta: () => this._itemMeta,
            setMeta: (meta) => { this._itemMeta = meta; },
        };
    }

    /** 測試替身：外部 callback 的內部狀態不納入存檔。 */
    public setRandomSource(random: RandomSource): void {
        this._random = random;
    }

    /** 測試替身：指定治理事件的擲骰來源 */
    public setGovernanceEventRandom(random: RandomSource | null): void {
        this._governanceEventRandom = random;
    }

    /** 測試替身：指定換季性格事件的擲骰來源 */
    public setSeasonEventRandom(random: RandomSource | null): void {
        this._seasonEventRandom = random;
    }

    /** 測試替身：指定三國季報合成的擲骰來源 */
    public setChronicleRandom(random: RandomSource | null): void {
        this._chronicleRandom = random;
    }

    /** 測試替身：覆寫「季報出市井奇遇」資料開關（null＝用 season-chronicle-config.json 的設定，預設關） */
    public setStreetEncounterEnabled(enabled: boolean | null): void {
        this._streetEncounterOverride = enabled;
    }
    private _streetEncounterOverride: boolean | null = null;
    private _streetEncounterOn(): boolean {
        return this._streetEncounterOverride ?? SEASON_CHRONICLE_CFG.streetEncounterEnabled;
    }

    public setAutoSave(enabled: boolean): void {
        this._autoSave = enabled;
    }

    public setNurtureStatePort(port: NurtureStatePort | null): void {
        this._nurture = port;
    }

    /** 開獎的宿命建議要靠因子字典分武 / 文；沒有字典時只看五維 */
    public get factorDictionary(): FactorDictionary | undefined {
        return this._factorDictionary;
    }

    /** 世交相性 K 的滑動窗（G3 §F-2，PROG-2-1812） */
    public get familySynergy(): FamilySynergyLedger {
        return this._familySynergy;
    }

    /** 待回覆的名門提親（G4 §E #4，PROG-2-1811） */
    public get marriageProposal(): MarriageProposal | null {
        return this._marriageProposal;
    }

    /** 回覆提親：應允時對象進名冊、聘禮走 grantGold；婉拒只清掉提親。成功時存檔（若有開啟） */
    public async respondMarriageProposal(accept: boolean, grantGold: (amount: number) => void): Promise<{ ok: boolean; general?: GeneralConfig }> {
        if (this.voidStaleMarriageProposal() !== null) {
            if (this._autoSave && this._save) await this.save();
            return { ok: false };
        }
        const proposal = this._marriageProposal;
        if (!proposal) return { ok: false };
        // 當家未成年只能婉拒：提親留著，不收聘禮
        if (accept && !this.isAdultHousehold()) return { ok: false };
        const general = accept ? buildSuitorGeneral(proposal) : undefined;
        if (general) {
            if (this._familyConfig) {
                const out = this.enrollSpouse(general);
                if (!out.ok) return { ok: false };
            } else {
                this.enrollGenerals([general]);
            }
            this._marriageProposal = null;
            grantGold(proposal.giftGold);
        } else {
            this._marriageProposal = null;
        }
        if (this._autoSave && this._save) await this.save();
        return { ok: true, general };
    }

    /** 提親對象還能不能結親；已過世、離開名冊或已成家就作廢並回傳對象名，否則回 null（名冊還沒載入時不動） */
    public voidStaleMarriageProposal(): string | null {
        const proposal = this._marriageProposal;
        const roster = this._roster.getAll();
        if (!proposal || roster.length === 0) return null;
        const target = roster.find((g) => g.id === proposal.targetId);
        if (target && isYuedanCandidate(target) && !this._isMarried(target.id)) return null;
        this._marriageProposal = null;
        this._emit(GAME_SESSION_EVENTS.MarriageProposalVoided, proposal.targetName);
        return proposal.targetName;
    }

    private _isMarried(generalId: string): boolean {
        return this.isSpouse(generalId) || this._lifeKin(this._roster.getAll()).spouseOf(generalId).length > 0;
    }

    /** 配偶名額已滿：提親只能婉拒 */
    public get spouseSlotsFull(): boolean {
        return !!this._familyConfig && !this._family.canAddSpouse(this._familyConfig, 1);
    }

    public get clanTier(): ClanTier {
        return this._clanTier;
    }

    /** 家族揭露階段 M_stage；只升不降 */
    public get milestoneStage(): MilestoneStage {
        return this._milestoneStage;
    }

    /** 畫面揭露看這個；功能解鎖看 milestoneStage */
    public get displayStage(): MilestoneStage {
        return displayMilestoneStage(this._milestoneStage, this._expertView);
    }

    public get expertView(): boolean {
        return this._expertView;
    }

    public async setExpertView(enabled: boolean): Promise<void> {
        this._expertView = enabled;
        await this.save();
    }

    /** G3-M1：玩家選中有共祖的表親；已到 G3 以上時不再出句 */
    public noteKinPair(fatherName: string, motherName: string, ancestorName: string): void {
        this._raiseMilestone(kinMilestoneStage(), kinMilestoneLine(fatherName, motherName, ancestorName));
    }

    private _raiseMilestone(reached: MilestoneStage, kinLine = ''): void {
        if (reached <= this._milestoneStage) return;
        const oldStage = this._milestoneStage;
        this._milestoneStage = reached;
        const payload: MilestoneUpPayload = { oldStage, newStage: reached, lines: milestoneUnlockLines(oldStage, reached, kinLine) };
        this._emit(GAME_SESSION_EVENTS.MilestoneUp, payload);
    }

    public get clanHall(): string | null {
        return this._clanHall;
    }

    public get clanTradition(): ClanTradition | null {
        return this._clanTradition;
    }

    public setFactorDictionary(dictionary: FactorDictionary | undefined): void {
        this._baseFactorDictionary = dictionary;
        this._factorDictionary = mergeCustomFactors(dictionary, this._customFactors);
    }

    private _setCustomFactors(custom: FactorDefinition[]): void {
        this._customFactors = custom;
        this._factorDictionary = mergeCustomFactors(this._baseFactorDictionary, custom);
    }

    /** 換局次數（開新局、讀別局才遞增；同一局重讀不變）：UI 用來判斷「這一局」，同一天換局也能重新歸檔 */
    private _runSerial = 0;
    public get runSerial(): number { return this._runSerial; }

    /**
     * 換局（開新局，或讀到別局的存檔）時清掉記憶體裡屬於上一局的暫存。只放不進存檔的東西；存檔內的欄位由各自的還原流程覆蓋。
     * 同一局重讀不呼叫（呼叫端判斷 npcPlayerId）。_playerOriginId／_playerSeatId 不在此清：開局流程在 startNewGame 之前設定。
     */
    private _clearRunRuntime(): void {
        this._runSerial += 1;
        clearAttackAlerts();
        this._rumorAftermath.clear();
        this._rumorOutcomes = [];
        this._pendingPartingClaims = [];
        this._tallyNotices = [];
        this._dualCardSettlements = [];
        this._prisonerGearNotices = [];
        this._tallyFoodDiscountArmed = false;
        this._vacantLeadChecked = false;
        this._recallAsked.clear();
        this._streetEnergyRuntime = {};
        this._cityTributeSnapshot = null;
        this._hegemonNews = NO_HEGEMON_NEWS;
        this._lastLifeBondBirths = [];
        this._hallMapSavedOwners = {};
        this._victoryEpiphanyClan = null;
        this._victoryEpiphanyAskedKey = null;
    }

    /** 開新局：時鐘與卡組歸零，名冊不動（由開場流程決定初始武將） */
    public startNewGame(seed: number = Math.floor(Math.random() * 4294967296)): void {
        this._clearRunRuntime();
        this._unificationSeen = false;
        this._seeded = new SeededRandom(seed);
        this._preLifespanRoster = null;
        this._unknownSaveFields = {};
        this._worldSave = {};
        this._eraStreak = 0;
        this._cityUpgradePrompted.clear();
        this._cityOwnerCode = null;
        this._lordWorldEvents = [];
        setSavedWorldCities(null);
        publishWorldTable(null);
        this._rivalNotices = [];
        this._clock = new GameClock();
        this._deck = [];
        this._leadGeneralId = null;
        this._storyStage = null;
        this._sortieSupport = { strategistUid: null, deputyUid: null };
        this._sortiePresets = {};
        this._streetEnergyRuntime = {};
        this._travel = null;
        this._countdown = null;
        this._discoveryLevel = 1;
        this._discoveryExp = 0;
        this._setInventory({ ...STARTER_INVENTORY });
        this._oracleCount = 0;
        this._clearedStageIds = [];
        this._favoriteGeneralIds = [];
        this._hallAssignments = {};
        // 開場流程在大廳掛載之後才開新局：資料已綁定的話立刻重建任務服務與任務板，牆才不會變成空的（PROG-2-9130 建置版實測）
        this._missionPending = null;
        this._missionService = null;
        this._installMissionService();
        this.dynamicRelations.restore([]);
        this._mindWrite().reset();
        this.relationEvents.restore([]);
        FriendshipService.getInstance().loadSnapshot();
        FriendshipService.getInstance().loadPairs();
        this._friendshipActions.restore(undefined);
        this._payrollGiftLog = {};
        this._npcPlayerId = npcPlayerIdFromSeed(seed);
        this._npcMemory = createNpcMemory(this._npcPlayerId);
        this._syncMarketSellContext();
        this._lifeEncounter = new LifeEncounterModel(LIFE_ENCOUNTER_DATA);
        this._lifePractice = emptyPracticeJoinState();
        this._streetEncounter = createStreetEncounterState();
        this._tallyLoyalty = {};
        this._lifeSkills = new LifeSkillBook();
        this._practiceQuota = emptyPracticeQuota();
        this._workQuota = emptyPracticeQuota();
        this._lifeWorks = new LifeWorksLedger();
        this._groceryMarket = EMPTY_GROCERY_MARKET;
        this._stable = EMPTY_STABLE;
        this._lifeWishClaimed = [];
        this._lifeBonds = [];
        this._lordDeeds = {};
        this._lifeChildren = [];
        this._lifeStory = emptyLifeStory();
        this._lifeGossip = emptyLifeGossip();
        this._lifeStoryCause.clear();
        this._allyAid = createDefaultAllyAidSave();
        this._tallyHoldings = createTallyHoldings([]);
        this._tallyCards = {};
        this._inventoryRecords = [];
        this._femaleSources = {};
        this._gachaPity = {};
        this._femaleSystem = normalizeFemaleSystemState(undefined);
        this._hallSpotState = EMPTY_HALL_SPOT_STATE;
        this._gachaWallet = null;
        this._gachaRevision += 1;
        this._legacyCount = 0;
        this._legendaryMentoringUsedIds = [];
        this._firstMeetGeneralIds = [];
        AnnualRankingManager.getInstance().restoreSaveData(null);
        this._honorWall = migrateHonorWallSaveSlice(null);
        this._itemMeta = emptyItemMeta();
        this._rewardMeta = emptyRewardMeta();
        this._questState = emptyQuestState();
        this._collectionState = EMPTY_COLLECTION_STATE;
        this._family.reset();
        this._storyMeta = emptyStoryMeta();
        this._breedingBirthRecords = [];
        this._childLedger = emptyChildLedger();
        this._findInquiries = { season: -1, ids: [] };
        this._funState = emptyFunState();
        this._swornState = emptySwornState();
        FriendshipService.getInstance().setLockedPairs([]);
        this._bloodlineEventState = emptyBloodlineEventState();
        this._bloodlinePending = [];
        this._familySystemUnlockedFlag = false;
        this._matchmakerFirstVisitDone = false;
        this._amiTutor = { ...EMPTY_AMI_TUTOR_SAVE };
        this._openingPhase = null;
        this._openingOffers = { ...FRESH_OPENING_OFFER_STATE };
        this._enrollGrantDay = null;
        this._itemAcquisitionLog = [];
        this._aiAdaptiveStreak = { ...EMPTY_AI_ADAPTIVE_STREAK };
        this._clanPrestige = 0;
        this._infusionRecords = [];
        this._salaryLedger = createSalaryLedger();
        this._poorShare = { active: false, coefficient: 1 };
        this._grainDelist = createGrainDelistState();
        this._economy = null;
        this._marketListings = [];
        this._generalProductStock = {};
        this._generalSeasonProductSeason = null;
        this._extremeTask = createExtremeTaskState();
        this._pendingSceneGambit = null;
        this._shrineOfferingDay = null;
        this._lifeStreetDay = emptyLifeStreetDay();
        this._friendshipSeason = emptySeasonFriendshipNet();
        this._seasonFullNoticed.clear();
        this._quickResolve = emptyQuickResolveState();
        this._seasonPass = createSeasonPassState();
        this._restoreIdleProposals(undefined);
        this._setAcademyRecord(null);
        this._sevenDayJourney = createSevenDayJourneyState();
        this._officerState = initialOfficerState();
        this._officerTrial = null;
        this._officerAppointments = {};
        this._cityOwnedSeen = null;
        this._paidFeatureQuota = EMPTY_PAID_FEATURE_QUOTA;
        this._sandtableMarkerTerritories = [];
        this._sandtableUnlockHistory = [];
        this._startingTalisman = null;
        this._lastBattleClaimId = null;
        this._savedClaimId = null;
        // 開新局：上一局沒結完的戰鬥不再壓存檔
        this._dropSaveHold();
        this._dropBattles();
        this._saveHoldSeq += 1;
        this._saveWanted = false;
        this._settling = null;
        this._firstYearRework = false;
        this._governance = [];
        this._autoGovernance = false;
        this._magistrateUid = null;
        this._territoryLevel = 1;
        this._cityEconomy = { population: INITIAL_POPULATION, morale: INITIAL_MORALE };
        this.commitCityDev({}, emptyCityDevCounters(), null);
        this._pendingTerritoryLevel = null;
        this._territories = defaultKeepTerritories();
        this._journal = createEmptyJournal();
        this._farewellLetters = [];
        this._seasonDigest = [];
        this._loginStreak = { ...EMPTY_LOGIN_STREAK };
        this._dailySubsidy = null;
        this._streetEvent = emptyStreetEventState();
        this._monthlyCard = null;
        this._playerLogs = [];
        this._dailyNews = { ...EMPTY_DAILY_NEWS, news: [] };
        this._morningReport = { ...EMPTY_MORNING_REPORT, items: [] };
        this._dispatch = normalizeDispatchState(EMPTY_DISPATCH_STATE);
        this._offlineBattleSnapshots = [];
        this._offlineInteractionLog = [];
        this._tournament = null;
        this._wishPool = null;
        this._gachaMentorJournal = [];
        this._hallAssignLog = [];
        // 上一局的進度不能帶進新局（PROG-2-0660）
        this._soulFragments = emptySoulFragmentLedger();
        this._clanTier = 0;
        this._milestoneStage = 1;
        this._expertView = false;
        this._marriageProposal = null;
        this._familySynergy = emptyFamilySynergyLedger();
        this._pedigreeProbes = [];
        this._hiddenLineageProbes = [];
        this._statProbes = [];
        this._clanTradition = null;
        this._clanHall = null;
        this._setCustomFactors([]);
        this._pendingLifespanEvents = [];
        this._bondPoints = 0;
        this._borrowLedger = { records: [] };
        this._onboarding = { ...FRESH_ONBOARDING };
        this._lastAcademyGraduate = null;
        this._dojoVisits = {};
        this._dojoVisitSeason = -1;
        this._year1Goals = createEmptyYear1GoalsState();
        this._todayThree = createEmptyTodayThreeState();
        this._openingLetter = { ...FRESH_OPENING_LETTER };
        this._military = { ...STARTER_MILITARY };
        this._yearAgingEvents = [];
        this._prison = createPrisonState<GeneralConfig>();
        this._prisonerGearNotices = [];
        this._fame = 0;
        this._saveExtra = resetSaveExtraForNewWorld(this._saveExtra, this._fame);
        // 上一局的坐騎與活教官不帶進新局（留著的話，新局遇到同一位武將會被誤認成教官）
        delete this._saveExtra.mounts;
        delete this._saveExtra.livingInstructors;
        setMountState(null);
        this._mountNotices = [];
        this._mountOwnRiders = new Set();
        this._mountUnknown = [];
        this._scorePoints = 0;
        this._autoNurtureTickets = 0;
        this._mainlineNurtureClearedOnce = false;
        this._firstBattleCleared = false;
        this._firstBattleTicketGranted = false;
        // 戰鬥序號不存檔；留著會讓新檔被當成打過仗而補發首戰連線券
        this._battleSerial = 0;
        this._yearEndDefenseYear = 0;
        this._yearEndDefenseResult = null;
        this._openingRedFaceShown = false;
        this._mentorGuideDone = false;
        this._mentorUnlockPromptShown = false;
        this._yearEndCeremonySeen = false;
        this._yearSilverIncome = 0;
        this._lastCeremonyScore = null;
        this._domesticLog = { ...EMPTY_DOMESTIC_LOG };
        this._governanceEvent = null;
        this._governanceBoosts = [];
        this._seasonPersonality = { ...EMPTY_SEASON_PERSONALITY_STATE, pending: [] };
        this._seasonChronicle = copySeasonChronicle(EMPTY_SEASON_CHRONICLE);
        this._chronicleArchive = [];
        this._loginStartedNewDay = false;
        this._lineageQueue = [];
        this._factorFeedbackShownIds = [];
        this._outingBondAppliedKeys = new Set<string>();
        this._lineage = normalizeLineageSlice(undefined);
        this._rivals = this._withRivalOfficers(createRivalWorld());
        this._mercenaries = createEmptyMercenaryBundle();
        // 天下大勢季度紀錄：上一局推進到的階段不可帶進新局（漏清會讓新局略過開局季）
        this._worldStage = EMPTY_WORLD_STAGE_SAVE;
        this.intelMemo.clear();
        this.falseIntel.clear();
        // 季事件佇列與諸侯答應暫存屬於上一局，不可帶進新局
        this._worldEvents = createWorldEventQueue();
        this._pendingAlly = null;
        this._allyDroppedNotice = null;
        // 同種子開新局會撞同一個 clanUuid：丟城「看過」紀錄要跟著清掉，新局才會再跳
        clearSiegeLostSeen(siegeLostSeenStore(), this.clanUuid);
        clearLordAttackNoticeSeen(lordAttackNoticeStore(), this.clanUuid);
    }

    /**
     * 第一年新流程的存檔：只看標記 firstYearRework（六少年開局寫入、存讀後保留）；沒有標記一律舊流程。
     * 唯一例外：空名冊的開場中途（第 1 年第 1 季、沒打過仗、沒有任何進度），還沒開始玩，走新流程但不寫標記。
     */
    public isReworkSave(): boolean {
        if (!isFirstYearReworkOn()) return false;
        if (this._firstYearRework) return true;
        return this._roster.getAll().length === 0
            && this._clock.state.currentYear === 1
            && this._clock.state.currentSeason === 1
            && this._battleSerial === 0
            && this._clearedStageIds.length === 0
            && this._lastBattleClaimId === null;
    }

    /** 阿米登場了沒（唯讀，由通關紀錄推出）：新流程存檔要打贏黃巾劇情關；其餘一律算已登場 */
    public hasMetAmi(): boolean {
        return !this.isReworkSave() || this._clearedStageIds.includes(FIRST_YEAR_STORY_STAGE_ID);
    }

    /** 新流程第一年：主公還是一般百姓 */
    public isCivilianYear(): boolean {
        return this.isReworkSave() && this._clock.state.currentYear === 1;
    }

    /**
     * 打贏黃巾後、阿米名帖還沒看完時回那十封，否則 null。第一次呼叫當下就決定人選、入冊並存檔，之後內容固定。
     */
    public pendingAmiLetters(): readonly AmiTenLetter[] | null {
        if (!this.isReworkSave()) return null;
        const record = readAmiTenRecord(this._rewardMeta.grants);
        if (record) return record.seen ? null : record.letters;
        if (!isAmiLettersEarned(this.clearedStageIds)) return null;
        const generals = rollAmiLetterGenerals(this._generalTemplates, this._random);
        if (generals.length === 0) return null;
        const letters = generals.map((general): AmiTenLetter => {
            const owned = this.starUpProgress(general.id);
            return {
                id: general.id, name: general.name, rarity: amiLetterRarity(general), isNew: !owned,
                stars: owned?.stars ?? templateCardStarUpProgress(general.bloodlineUltimate?.stageCap ?? 1, general.starUpCards ?? 0)?.stars ?? 1,
            };
        });
        // 紀錄要先寫：入冊事件的聽眾可能再呼叫本方法
        this._rewardMeta = { ...this._rewardMeta, seq: this._rewardMeta.seq + 1, grants: [...this._rewardMeta.grants, amiTenGrant({ letters, seen: false })] };
        this.enrollGenerals(generals, { fromGacha: true, rebirthOnDuplicate: true });
        if (this._autoSave && this._save) void this.save().catch((error) => console.warn('[GameSession] 阿米名帖存檔失敗', error));
        return letters;
    }

    /** 名帖看完（或略過）：記進存檔，之後 pendingAmiLetters 回 null；重複呼叫無害 */
    public async finishAmiLetters(): Promise<void> {
        const record = readAmiTenRecord(this._rewardMeta.grants);
        if (!record || record.seen) return;
        const grants = this._rewardMeta.grants.map((g) => (g.key === AMI_TEN_GRANT_KEY ? amiTenGrant({ ...record, seen: true }) : g));
        this._rewardMeta = { ...this._rewardMeta, seq: this._rewardMeta.seq + 1, grants };
        this.reportYear1Goal({ type: 'ami-letters' });
        if (this._autoSave && this._save) await this.save();
    }

    /** 新流程開局：只有六位少年（youth 版、不登記義子），沒有十將、紅顏、少主。切換日取代下面的舊開局。 */
    private async _startNewGameWithSixYouths(seed: number, generals: readonly GeneralConfig[]): Promise<void> {
        const { youthIds, leadId } = firstYearFlowConfig();
        const youthConfig = getStarterYouthConfig();
        const youths = youthIds.map((id) => {
            const adult = generals.find((general) => general.id === id);
            if (!adult) throw new Error(`[GameSession] 少年 ${id} 查無成年版資料`);
            return buildStarterYouth(adult, youthConfig);
        });
        if (!youthIds.includes(leadId)) throw new Error(`[GameSession] 帶隊 ${leadId} 不在六少年內`);
        const letterBeforeNewGame = carryOpeningLetterOnNewGame(this._openingLetter);
        this.startNewGame(seed);
        this._openingLetter = letterBeforeNewGame;
        this._roster.replaceAll(normalizeRosterRoles(youths));
        // 新流程標記：開局就寫入（startNewGame 會先清成 false），之後存讀都保留
        this._firstYearRework = true;
        // 少年未結業、不能走 setLeadGeneral 的出戰檢查（只有劇情關特許）
        this._leadGeneralId = leadId;
        if (this._autoSave && this._save) await this.save();
        this._emit(GAME_SESSION_EVENTS.LeadGeneralChanged, leadId);
        this._emit(GAME_SESSION_EVENTS.RosterChanged, this.roster);
    }

    /** 開場流程選用：先驗證資料，再開新局並以六位名將替換名冊；既有 startNewGame 不變。 */
    public async startNewGameWithStarters(seed: number, generals: readonly GeneralConfig[], options: StarterRosterOptions = {}): Promise<void> {
        if (isFirstYearReworkOn()) return this._startNewGameWithSixYouths(seed, generals);
        const starters = buildStarterRoster(generals, options);
        const coreId = options.coreGeneralId ?? STARTER_CORE_GENERAL_ID;
        const core = starters.find(general => general.id === coreId)!;
        if (!checkDeployable(core, { nurturingIds: this._nurturingIds() }).eligible) throw new Error('[GameSession] 初始核心主將不可出戰');
        // 開場信在轉蛋前已讀完；startNewGame 會把它洗回未讀，這裡先記下再還原（PROG-2-9124）
        const letterBeforeNewGame = carryOpeningLetterOnNewGame(this._openingLetter);
        this.startNewGame(seed);
        this._openingLetter = letterBeforeNewGame;
        const initialRoster = [...starters];
        if (options.includeStarterYouth !== false) {
            const youthConfig = options.starterYouthConfig ?? getStarterYouthConfig();
            const youthId = options.youthGeneralId ?? youthConfig.defaultPickId;
            if (!youthConfig.candidates.some(c => c.id === youthId)) throw new Error(`[GameSession] ${youthId} 不在少年名將候選名單內`);
            const adult = generals.find(general => general.id === youthId);
            if (!adult) throw new Error(`[GameSession] 少年名將 ${youthId} 查無成年版資料`);
            // 已在名冊（例如宿命名單）就不重複送；少年版與成年版同 id，等同同一人
            if (!initialRoster.some(general => general.id === youthId)) {
                initialRoster.push(buildStarterYouth(adult, youthConfig));
                // Q-F1：開局少年是「開局義子特例」——標記義子、進家譜、可入學、不遺傳血統
                this._family.seedStarterAdoptee(youthId, this._clock.state.totalSeasonsElapsed);
            }
        }
        // 開局幼苗（PROG-2-10058）：7 歲自家孩子，與親生子嗣共用名冊武將＋家族登記；父＝核心主將，來源 starter
        if (options.includeStarterSeedling !== false) {
            const seedlingConfig = options.starterSeedlingConfig ?? getStarterSeedlingConfig();
            if (!initialRoster.some(general => general.id === seedlingConfig.childId)) {
                const seedling = buildStarterSeedling(initialRoster, { coreGeneralId: coreId, config: seedlingConfig, random: this._random });
                initialRoster.push(seedling);
                this._family.seedStarterSeedling(seedling.id, seedling.fatherId ? [seedling.fatherId] : [], this._clock.state.totalSeasonsElapsed);
                this._childLedger = seedChildFavor(this._childLedger, seedling.id, seedlingConfig.initialFavor);
            }
        }
        this._roster.replaceAll(normalizeRosterRoles(initialRoster));
        if (!this.checkDeployable(coreId).eligible) throw new Error('[GameSession] 無法設定初始核心主將');
        this._leadGeneralId = coreId;
        // 1227-c：自動存檔照發但不等（本機儲存卡住時開局要能走完）；開局呼叫端接著會再存一次並處理失敗
        if (this._autoSave && this._save) void this.save().catch(() => undefined);
        this._emit(GAME_SESSION_EVENTS.LeadGeneralChanged, coreId);
        this._emit(GAME_SESSION_EVENTS.RosterChanged, this.roster);
    }

    /** 玩家累積情報（PROG-2-1759）：目前來源為監獄產出，大廳軍事任務以此判定 Required_Intel */
    public get intel(): number {
        return this._prison.intel;
    }

    /** 敵將天生虎符（規則 8）：俘虜若帶天生虎符且玩家虎符庫還沒有同張，記下要移交的模板 id */
    private nativeTallyToTransfer(generalId: string): string | undefined {
        const tacticId = nativeTallyTacticOf(generalId);
        return tacticId && !this.playerOwnsTallyTemplate(tacticId) ? tacticId : undefined;
    }

    private playerOwnsTallyTemplate(templateId: string): boolean {
        return Object.values(this._tallyCards).some((card) => card.templateId === templateId);
    }

    /** 招降成功：天生虎符進玩家虎符庫並交給新將；同張已在庫內或新將已佩一張時不重複 */
    private grantNativeTally(tacticId: string, generalId: string): void {
        if (this.playerOwnsTallyTemplate(tacticId) || tallyOfGeneral(this._tallyHoldings, generalId) !== null) return;
        const card = buildTallyCardCatalog().get(tacticId);
        if (!card) return;
        const uid = `native-tally:${tacticId}`;
        const quality = TIGER_TALLY_SPEC_TACTICS.find((spec) => spec.tacticId === tacticId)?.quality ?? 'R';
        this._tallyCards = {
            ...this._tallyCards,
            [uid]: { uid, templateId: tacticId, sourceGeneralUid: '', quality, score: 0, source: 'surrender', producedSeason: this._clock.state.totalSeasonsElapsed, troopType: card.unitType, stars: 1, battleExp: 0 },
        };
        this._tallyHoldings = { holders: { ...this._tallyHoldings.holders, [uid]: generalId } };
        this._syncInventoryRecords();
    }

    /** 俘虜與監獄（PROG-2-0073）：待處置俘虜、關押中、名聲、情報 */
    public get prison(): PrisonState<GeneralConfig> {
        return {
            ...this._prison,
            pending: this._prison.pending.map((p) => ({ record: { ...p.record }, target: { ...p.target }, ...(p.tallyId ? { tallyId: p.tallyId } : {}), ...(p.nativeTacticId ? { nativeTacticId: p.nativeTacticId } : {}), ...captureMetaFields(p) })),
            prisoners: this._prison.prisoners.map((p) => ({ ...p })),
        };
    }

    /**
     * 戰勝後俘虜敗將：產生 POW_Record 放進待處置清單並存檔。
     * 試用傭兵豁免、已在名冊 / 已被俘 / 已關押的武將不重複俘虜，回傳 null。
     * 勸降率以出戰主將（沒有時用名冊第一位可出戰武將）的魅力與運氣計算。
     */
    /** 大牢與待處置中的俘虜 id：這些人不可從別的管道再取得 */
    public heldPrisonerIds(): ReadonlySet<string> {
        return new Set([...this._prison.pending.map((p) => p.record.targetUid), ...this._prison.prisoners.map((p) => p.targetUid)]);
    }

    /** 不管從哪條路入冊：人已經是自己的，大牢與待處置的那一筆一併註銷（不給錢、不扣錢；存檔併入呼叫端那一次） */
    private _releaseJoinedCaptives(joined: readonly GeneralConfig[]): void {
        const ids = new Set(joined.flatMap((g) => (g.templateId ? [g.id, g.templateId] : [g.id])));
        const cells = this._prison.prisoners.filter((p) => ids.has(p.targetUid));
        const waiting = this._prison.pending.filter((p) => ids.has(p.record.targetUid));
        if (cells.length === 0 && waiting.length === 0) return;
        this._prison = {
            ...this._prison,
            prisoners: this._prison.prisoners.filter((p) => !ids.has(p.targetUid)),
            pending: this._prison.pending.filter((p) => !ids.has(p.record.targetUid)),
        };
        // 待處置的人帶著兵符：比照招降成功，兵符跟著人走
        for (const p of waiting) {
            if (!p.tallyId || this._tallyHoldings.holders[p.tallyId] != null) continue;
            const moved = transferTally(this._tallyHoldings, p.tallyId, p.record.targetUid);
            if (!moved.ok) continue;
            this._tallyHoldings = moved.state;
            this._syncInventoryRecords();
        }
        for (const id of [...cells.map((p) => p.targetUid), ...waiting.map((p) => p.record.targetUid)]) {
            UCUFLogger.info(LogCategory.DATA, `[GameSession] 俘虜 ${id} 已入冊，註銷牢籍（不給錢、不扣錢）`);
        }
    }

    /** 待處置俘虜的 id 同時在名冊：回 'alive' 或 'dead'（陣亡）；否則 null。只查、不改狀態 */
    public pendingTwinStatus(targetUid: string): 'alive' | 'dead' | null {
        if (!this._prison.pending.some((p) => p.record.targetUid === targetUid)) return null;
        const twin = this._roster.getAll().find((g) => g.id === targetUid);
        if (!twin) return null;
        return isGeneralDead(twin) ? 'dead' : 'alive';
    }

    /** 待處置俘虜與名冊同 id（讀檔或舊存檔留下）：人已是我方的，只註銷待處置牢籍，不判定、不扣城市兵／黃金／虎符。回傳是否已處理 */
    private async _dropTwinCaptive(targetUid: string): Promise<boolean> {
        const twin = this._roster.getAll().find((g) => g.id === targetUid);
        if (!twin) return false;
        this._releaseJoinedCaptives([twin]);
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 舊存檔「名冊與大牢都有」：只清牢籍（不給錢、不動邦交） */
    private async _dropJoinedPrisoner(targetUid: string): Promise<boolean> {
        if (!this._roster.getAll().some((g) => g.id === targetUid)) return false;
        UCUFLogger.info(LogCategory.DATA, `[GameSession] 俘虜 ${targetUid} 已在名冊，註銷牢籍（不給錢、不扣錢）`);
        this._prison = { ...this._prison, prisoners: this._prison.prisoners.filter((p) => p.targetUid !== targetUid) };
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    /**
     * 抓不到俘虜的戰鬥裡，「原本會抓到這個人」的勝仗走這裡（不建俘虜、不動友誼）。
     * 已在名冊或大牢的人、本來就抓不到的人回 null；回物件代表替代獎勵已處理。
     */
    public async onBlockedCapture(target: GeneralConfig, grantTally = true): Promise<{ targetId: string; tallyName: string | null } | null> {
        if (this._roster.getAll().some((g) => g.id === target.id) || this.heldPrisonerIds().has(target.id)) return null;
        const record = createPowRecord(
            { ...target, cha: target.cha ?? target.stats?.cha, luk: target.luk ?? target.stats?.luk, int: target.int ?? target.stats?.int, pol: target.pol ?? target.stats?.pol } as Parameters<typeof createPowRecord>[0],
            { cha: 0, luk: 0 },
        );
        if (record === null) return null;
        // 放走頓悟改在這裡提議：回大廳後問一次（只記在記憶體，以家族識別分局）
        // 同一季最多問一次（問過就算，按「先不要」也算）
        if (this._victoryEpiphanyAskedKey !== this._victoryEpiphanyKey()) this._victoryEpiphanyClan = this.clanUuid;
        const tallyName = grantTally ? this._grantDefeatTally(target.id) : null;
        if (tallyName !== null && this._autoSave && this._save) await this.save();
        return { targetId: target.id, tallyName };
    }

    private _victoryEpiphanyClan: string | null = null;
    /** 問過頓悟的「家族＋季」；只記在記憶體 */
    private _victoryEpiphanyAskedKey: string | null = null;

    private _victoryEpiphanyKey(): string {
        return `${this.clanUuid}|${this._clock.state.totalSeasonsElapsed}`;
    }

    /** 開場引導中：這次提議作廢，不留到之後（沒問到不算問過） */
    public dropVictoryEpiphany(): void {
        this._victoryEpiphanyClan = null;
    }

    /** 取走了但小卡還沒露出就離開大廳：放回去，回大廳再問（不算問過） */
    public returnVictoryEpiphany(): void {
        if (this._victoryEpiphanyAskedKey !== this._victoryEpiphanyKey()) return;
        this._victoryEpiphanyAskedKey = null;
        this._victoryEpiphanyClan = this.clanUuid;
    }

    public get victoryEpiphanyDue(): boolean {
        return this._victoryEpiphanyClan === this.clanUuid;
    }

    /** 取走這次勝仗的頓悟提議（問過就沒了）；名冊或黃金不夠回 null。按「學」走 acceptReleaseEpiphany */
    public takeVictoryEpiphany(gold: number): { cost: number } | null {
        if (!this.victoryEpiphanyDue) return null;
        this._victoryEpiphanyClan = null;
        if (!this.releaseEpiphanyAvailable(gold)) return null;
        this._victoryEpiphanyAskedKey = this._victoryEpiphanyKey();
        return { cost: RELEASE_EPIPHANY_SUPPLY_COST };
    }

    /** 首次擊敗帶天生虎符的敵將就給那張虎符（不掛在任何人身上）；虎符庫已有同張不再給 */
    private _grantDefeatTally(generalId: string): string | null {
        const tacticId = this.nativeTallyToTransfer(generalId);
        const card = tacticId ? buildTallyCardCatalog().get(tacticId) : undefined;
        if (!tacticId || !card) return null;
        const uid = `native-tally:${tacticId}`;
        const quality = TIGER_TALLY_SPEC_TACTICS.find((spec) => spec.tacticId === tacticId)?.quality ?? 'R';
        this._tallyCards = {
            ...this._tallyCards,
            [uid]: { uid, templateId: tacticId, sourceGeneralUid: '', quality, score: 0, source: 'reward', producedSeason: this._clock.state.totalSeasonsElapsed, troopType: card.unitType, stars: 1, battleExp: 0 },
        };
        // 虎符庫要登記「君主持有」，否則裝備時會回找不到虎符
        this._tallyHoldings = { holders: { ...this._tallyHoldings.holders, [uid]: null } };
        this._syncInventoryRecords();
        return card.unitName;
    }

    public async capturePrisoner(target: GeneralConfig, tallyId?: string, prisonerGear = false): Promise<PowRecord | null> {
        const taken = new Set([
            ...this._roster.getAll().map((g) => g.id),
            ...this._prison.pending.map((p) => p.record.targetUid),
            ...this._prison.prisoners.map((p) => p.targetUid),
        ]);
        if (taken.has(target.id)) return null;
        const persuaderId = this._leadGeneralId ?? this.getDeployableGenerals()[0]?.id ?? null;
        const persuader = persuaderId ? this._percentGeneral(persuaderId) : undefined;
        const record = createPowRecord(
            { ...target, cha: target.cha ?? target.stats?.cha, luk: target.luk ?? target.stats?.luk, int: target.int ?? target.stats?.int, pol: target.pol ?? target.stats?.pol } as Parameters<typeof createPowRecord>[0],
            { cha: persuader?.cha ?? persuader?.stats?.cha ?? 0, luk: persuader?.luk ?? persuader?.stats?.luk ?? 0 },
        );
        if (!record) return null;
        const nativeTacticId = this.nativeTallyToTransfer(target.id);
        const captureMeta = captureMetaFields({
            capturedSeason: this._clock.state.totalSeasonsElapsed,
            factionId: typeof target.faction === 'string' ? target.faction : undefined,
        });
        this._prison = { ...this._prison, everCaptured: true, pending: [...this._prison.pending, { record: this._releaseFameOnce(record), target: { ...target }, ...(tallyId ? { tallyId } : {}), ...(nativeTacticId ? { nativeTacticId } : {}), ...captureMeta }] };
        // 再被俘：舊放走紀錄作廢，不可之後又因來投把他放回名冊（裝備／名聲的一次性紀錄保留）
        this._prison = supersedeReleasedPrisoner(this._prison, target.id);
        this._applyCaptureFriendship(target);
        // 裝備卸不下來（?gearBind=1）：只抓到不給，要斬首或戰場擊殺
        if (prisonerGear && !gearBindOn()) this._grantPrisonerGear(target.id);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return this._releaseFameOnce(record);
    }

    /** ?personalSortie=1：放走的名聲同一人只給一次（放走名單或已領清單裡有他就歸零） */
    private _releaseFameOnce(record: PowRecord): PowRecord {
        if (!personalSortieFlagged() && !powFourFlagged()) return record;
        // 放走名單會在他回來投靠時移除，所以另看已領清單
        const claimed = this._saveExtra.prisonerFameClaimed?.includes(record.targetUid)
            || this._prison.released.some((p) => p.targetUid === record.targetUid);
        if (!claimed) return record;
        return { ...record, options: { ...record.options, releaseFame: 0 } };
    }

    /**
     * 俘虜結算友誼（PROG-2-9954）：對每位名冊武將依「與被俘者的配對友誼」分類。
     * 配對友誼 ≥ 20 視為同伴（扣分）、≤ −20 視為她的敵人（加分）；同陣營（nationId 相同）視為同陣營成員（扣分較輕）。
     */
    private _applyCaptureFriendship(target: GeneralConfig): void {
        const service = FriendshipService.getInstance();
        const nationOf = (g: object): string | undefined => (g as { nationId?: string }).nationId;
        for (const member of this._roster.getAll()) {
            if (member.id === target.id) continue;
            const pair = service.getPair(member.id, target.id);
            if (pair >= 20) this.applyFriendshipAction('capture_her_companion', member.id);
            else if (pair <= -20) this.applyFriendshipAction('capture_enemy_of_her', member.id);
            else if (nationOf(member) && nationOf(member) === nationOf(target)) this.applyFriendshipAction('capture_her_side_member', member.id);
        }
    }

    /**
     * 處置待處置俘虜（勸降 / 招募 / 無期徒刑 / 放走）。
     * 加入麾下 → 寫進名冊；招募扣城市兵源（黃金由呼叫端依 goldSpent 從錢包扣）；關押進監獄；放走加名聲。
     * 勸降失敗俘虜仍留在待處置清單（不能再勸降，可改關押或放走）；資源不足時什麼都不扣。
     */
    /**
     * 對待處置的女俘虜送禮（PROG-2-1789）：好感與勸降成功率都寫回；非女俘虜或勸降已失敗回傳 null。
     * 黃金由呼叫端從錢包扣（與 resolvePrisoner 相同）。
     */
    public async giftPrisoner(targetUid: string, gold: number): Promise<PrisonerGiftResult | null> {
        const pending = this._prison.pending.find((p) => p.record.targetUid === targetUid);
        if (!pending || pending.target.gender !== '女' || pending.record.decision !== null) return null;
        if (await this._dropTwinCaptive(targetUid)) return null;
        const affection = this.femaleSystemState.giftAffection[targetUid] ?? 0;
        // 本季好感已滿：不扣黃金；只剩一部分就照剩餘量算勸降成功率
        const room = this.seasonFriendshipRoom(targetUid);
        if (room === 0) { this._noticeSeasonFull(targetUid); return { ok: false, reason: 'SEASON_FULL' }; }
        const full = resolvePrisonerGift(pending.record.options.persuadeRate, affection, gold);
        if (!full.ok) return full;
        const gained = Math.min(full.affectionGained, room);
        const result = { ...full, affectionGained: gained, affection: affection + gained, persuadeRate: persuadeRateAfterGift(pending.record.options.persuadeRate, affection, affection + gained) };
        this._bumpLordDeed('prison');
        this.giftFemale(targetUid, result.affectionGained);
        const record = { ...pending.record, options: { ...pending.record.options, persuadeRate: result.persuadeRate } };
        this._prison = {
            ...this._prison,
            pending: this._prison.pending.map((p) => (p === pending ? { ...p, record } : p)),
        };
        if (this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /** 已關押俘虜探望一次（12/09 裁決）：探望次數加一，招降機率隨之提高；計入主公小事「探望」 */
    public async visitPrisoner(targetUid: string): Promise<{ visits: number; line: string } | null> {
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!entry) return null;
        const visits = (entry.visits ?? 0) + 1;
        this._prison = { ...this._prison, prisoners: this._prison.prisoners.map((p) => (p.targetUid === targetUid ? { ...p, visits } : p)) };
        this._bumpLordDeed('prison');
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { visits, line: imprisonedVisitLine(entry.targetName) };
    }

    /**
     * 招降已關押俘虜（12/09 裁決）：機率 = persuadeRate（看忠誠、說客）＋探望加成。
     * 成功：離開監獄、以原武將資料入名冊（改投玩家）。失敗：探望次數歸零，需再探望才能再勸。
     * 沒有武將快照（舊存檔）回傳 NO_SNAPSHOT，不改任何資料。
     */
    public async persuadeImprisoned(targetUid: string): Promise<ImprisonedPersuadeResult | null> {
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!entry) return null;
        if (await this._dropJoinedPrisoner(targetUid)) return { ok: false, reason: 'ALREADY_JOINED', rate: 0, roll: 0, line: imprisonedAlreadyJoinedLine(entry.targetName) };
        const target = entry.target as GeneralConfig | undefined;
        if (!target) return { ok: false, reason: 'NO_SNAPSHOT', rate: 0, roll: 0, line: '' };
        if (needsVisitBeforePersuade(entry.visits)) return { ok: false, reason: 'NEEDS_VISIT', rate: 0, roll: 0, line: '' };
        const rate = this._imprisonedRate(target, entry.visits);
        const hostile = powFourFlagged() && this.holdsGrudgeAgainstPlayer(targetUid);
        // 擲點固定（存檔種子＋俘虜＋季數）：同季重勸、讀舊備份重勸都不會白拿一次新擲點
        const roll = hostile ? 100 : imprisonedPersuadeRoll(`prison-persuade|${this.clanUuid}|${targetUid}|${this._clock.state.totalSeasonsElapsed}`);
        if (roll < rate) {
            const before = this._prison;
            this._prison = { ...this._prison, prisoners: this._prison.prisoners.filter((p) => p.targetUid !== targetUid) };
            // 改投玩家：勢力換成玩家，之後可出戰、可派工
            const { added } = await this.addGenerals([{ ...target, faction: Faction.Player }]);
            if (added.length === 0) {
                this._prison = before;
                return { ok: false, reason: 'JOIN_FAILED', rate, roll, line: '' };
            }
            this._keepLoyalAsInstructor(target);
            // 原勢力邦交小扣（比釋放、贖金都輕）
            const nation = entry.factionId ? this._rivals.nations.find((n) => n.id === entry.factionId) : undefined;
            if (nation) {
                this._rivals = { nations: this._rivals.nations.map((n) => (n.id === nation.id ? { ...n, relation: relationAfterPersuade(n.relation) } : n)) };
            }
            if (this._autoSave && this._save) {
                await this.save();
            }
            return { ok: true, rate, roll, line: imprisonedPersuadeLine(entry.targetName), nationId: nation?.id, relationLoss: nation ? IMPRISONED_PERSUADE_RELATION_PENALTY : 0 };
        }
        this._prison = { ...this._prison, prisoners: this._prison.prisoners.map((p) => (p.targetUid === targetUid ? { ...p, visits: 0 } : p)) };
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: false, reason: 'PERSUADE_FAILED', rate, roll, line: hostile ? `${entry.targetName}：${POW_FAIL_TEXT.PERSUADE_GRUDGE}` : imprisonedPersuadeFailLine(entry.targetName) };
    }

    private _imprisonedRate(target: GeneralConfig, visits: number | undefined): number {
        const persuaderId = this._leadGeneralId ?? this.getDeployableGenerals()[0]?.id ?? null;
        const persuader = persuaderId ? this._percentGeneral(persuaderId) : undefined;
        return persuadeRate(
            { cha: persuader?.cha ?? persuader?.stats?.cha ?? 0, luk: persuader?.luk ?? persuader?.stats?.luk ?? 0 },
            { ...target, cha: target.cha ?? target.stats?.cha, luk: target.luk ?? target.stats?.luk, int: target.int ?? target.stats?.int, pol: target.pol ?? target.stats?.pol } as PowTarget,
            0,
            visitRateBonusOf(visits),
        );
    }

    /** 畫面顯示用：已關押俘虜目前的勸降成功率（%），和擲骰同一公式；沒有武將快照回 null，有仇回 0。只讀 */
    public imprisonedPersuadeRateOf(targetUid: string): number | null {
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        const target = entry?.target as GeneralConfig | undefined;
        if (!entry || !target) return null;
        return powFourFlagged() && this.holdsGrudgeAgainstPlayer(targetUid) ? 0 : this._imprisonedRate(target, entry.visits);
    }

    /**
     * 釋放已關押俘虜（12/09 裁決）：離開監獄，原勢力（被俘當下記下的 factionId）邦交加 releaseRelationGain。
     * 取不到原勢力時只放人、不加邦交。
     */
    public async releaseImprisoned(targetUid: string, tr?: ImprisonedTr): Promise<ImprisonedReleaseResult | null> {
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!entry) return null;
        const nation = entry.factionId ? this._rivals.nations.find((n) => n.id === entry.factionId) : undefined;
        this._prison = { ...this._prison, prisoners: this._prison.prisoners.filter((p) => p.targetUid !== targetUid) };
        if (nation) {
            this._rivals = { nations: this._rivals.nations.map((n) => (n.id === nation.id ? { ...n, relation: relationAfterRelease(n.relation) } : n)) };
        }
        if (this._autoSave && this._save) {
            await this.save();
        }
        return {
            nationId: nation?.id,
            relationGain: nation ? IMPRISONED_RELEASE_RELATION_GAIN : 0,
            line: imprisonedReleaseLine(entry.targetName, nation ? nationDef(nation.id)?.name : undefined, tr),
        };
    }

    /**
     * 贖金報價（12/09 裁決）：原勢力（被俘當下記下的 factionId）派人攜銀來贖，金額依武將身價。
     * 沒有武將快照或原勢力已不在名冊回傳 null（不會有贖金）。
     */
    public ransomOfferOf(targetUid: string): { gold: number; nationId: string; nationName: string | undefined } | null {
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!entry || !entry.target || !entry.factionId) return null;
        const nation = this._rivals.nations.find((n) => n.id === entry.factionId);
        if (!nation) return null;
        const t = entry.target as GeneralConfig;
        const gold = ransomPriceOf({ cha: t.cha ?? t.stats?.cha, luk: t.luk ?? t.stats?.luk, int: t.int ?? t.stats?.int, pol: t.pol ?? t.stats?.pol });
        return { gold, nationId: nation.id, nationName: nationDef(nation.id)?.name };
    }

    /** 收錢放人（12/09 裁決）：贖金交給 grantGold，俘虜離開監獄，原勢力邦交加 ransomRelationGain（比釋放少） */
    public async acceptRansom(targetUid: string, grantGold: (amount: number) => unknown): Promise<ImprisonedRansomResult | null> {
        const joined = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (joined && await this._dropJoinedPrisoner(targetUid)) return { ok: false, gold: 0, nationId: '', relationGain: 0, line: imprisonedAlreadyJoinedLine(joined.targetName) };
        const offer = this.ransomOfferOf(targetUid);
        if (!offer) return null;
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!entry) return null;
        // 放人和入金寫在同一筆：黃金走指令，入帳前不落盤
        await withSavesHeld(this, async () => {
            this._prison = { ...this._prison, prisoners: this._prison.prisoners.filter((p) => p.targetUid !== targetUid) };
            this._rivals = { nations: this._rivals.nations.map((n) => (n.id === offer.nationId ? { ...n, relation: relationAfterRansom(n.relation) } : n)) };
            await grantGold(offer.gold);
            if (this._autoSave && this._save) {
                await this.save();
            }
        });
        return {
            ok: true,
            gold: offer.gold,
            nationId: offer.nationId,
            relationGain: IMPRISONED_RANSOM_RELATION_GAIN,
            line: imprisonedRansomLine(entry.targetName, offer.nationName, offer.gold),
        };
    }

    /** 拒絕贖金（12/09 裁決）：俘虜繼續關押，不動任何數值；只回傳白話 */
    public refuseRansom(targetUid: string): string | null {
        const offer = this.ransomOfferOf(targetUid);
        const entry = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!offer || !entry) return null;
        return imprisonedRansomRefusedLine(entry.targetName, offer.nationName);
    }

    // ── ?powFour=1：送禮、結仇、斬首 ─────────────────────────

    /** 俘虜（待處置或在牢裡）的資料 */
    private _captiveOf(targetUid: string): { target: GeneralConfig; factionId?: string; rarity: PowRarity; name: string } | null {
        const pending = this._prison.pending.find((p) => p.record.targetUid === targetUid);
        if (pending) return { target: pending.target as GeneralConfig, factionId: pending.factionId, rarity: pending.record.rarity, name: pending.record.targetName };
        const held = this._prison.prisoners.find((p) => p.targetUid === targetUid);
        if (!held) return null;
        // 舊存檔沒有武將快照：年齡不明，不能斬
        const target = (held.target ?? { id: targetUid, name: held.targetName }) as GeneralConfig;
        return { target, factionId: held.factionId, rarity: powRarityOf((target as { rarityTier?: string }).rarityTier), name: held.targetName };
    }

    private _rulerGeneralIds(): Set<string> {
        const ids = [
            ...Object.values(this._worldSave.worldRulers ?? {}).map((r) => r.rulerId),
            ...Object.values(this._rivalRulerIds),
            ...this._rivals.nations.map((n) => nationDef(n.id)?.leaderId),
        ];
        return new Set(ids.filter((id): id is string => !!id));
    }

    public beheadBlock(targetUid: string): BeheadBlock | null {
        const captive = this._captiveOf(targetUid);
        return captive ? beheadBlockOf({ id: targetUid, age: captive.target.age }, this._rulerGeneralIds()) : 'age_unknown';
    }

    /** 這個人和玩家（帶隊主將）有沒有仇 */
    public holdsGrudgeAgainstPlayer(generalId: string): boolean {
        const player = this._leadGeneralId;
        if (!player) return false;
        const season = this._clock.state.totalSeasonsElapsed;
        return (readLifeProfile(this._lordDeeds, generalId)?.relations ?? [])
            .some((r) => r.kind === 'grudge' && r.target === player && effectiveStrength(r, season) < 0);
    }

    /** 斬了他會和玩家結仇的人：親人、結拜、師長、學生、友誼超過門檻者。只讀 */
    public grudgeHoldersIfSlain(victimId: string): { id: string; name: string; cause: LifeCause }[] {
        const player = this._leadGeneralId;
        const roster = this._roster.getAll();
        const byId = new Map<string, GeneralConfig>();
        for (const g of [...this._generalTemplates, ...roster]) byId.set(g.id, g);
        const kin = this._lifeKin(roster.concat(this._generalTemplates.filter((t) => !roster.some((g) => g.id === t.id))));
        const taughtBy = (studentId: string, mentorId: string): boolean =>
            (byId.get(studentId)?.academyGraduateHistory ?? []).some((record) => mentorId in record.mentorBonds)
            || this._lifeSeeds.feelingsOf(studentId).some((r) => r.kind === 'mentor' && r.target === mentorId)
            || (readLifeProfile(this._lordDeeds, studentId)?.relations ?? []).some((r) => r.kind === 'mentor' && r.target === mentorId);
        const causeByKin: Record<string, LifeCause> = { parent: 'P', child: 'Q', spouse: 'R', sworn: 'O', sibling: 'B', clan: 'L' };
        const friendship = FriendshipService.getInstance();
        const out: { id: string; name: string; cause: LifeCause }[] = [];
        const ids = Array.from(new Set(Array.from(byId.keys()).concat(this._lifeChildren.map((c) => c.childId))));
        for (const id of ids) {
            const general = byId.get(id);
            if (id === victimId || id === player || (general && isGeneralDead(general))) continue;
            const kind = kinKindOf(kin, id, victimId) ?? (isKnownKinPair(id, victimId) ? 'sibling' : null);
            const cause = kind ? causeByKin[kind]
                : taughtBy(id, victimId) || taughtBy(victimId, id) || friendship.getPair(id, victimId) > POW_FOUR_TUNING.grudgeFriendshipOver ? 'F' : null;
            if (cause) out.push({ id, name: general?.name ?? id, cause });
        }
        return out;
    }

    /** 斬首確認窗要列的後果 */
    public beheadPreview(targetUid: string): { name: string; block: BeheadBlock | null; fameLoss: number; relationLoss: number; nationName: string | undefined; haters: string[] } | null {
        const captive = this._captiveOf(targetUid);
        if (!captive) return null;
        const nation = captive.factionId ? this._rivals.nations.find((n) => n.id === captive.factionId) : undefined;
        return {
            name: captive.name,
            block: this.beheadBlock(targetUid),
            fameLoss: POW_FOUR_TUNING.beheadFameLoss[captive.rarity],
            relationLoss: nation ? POW_FOUR_TUNING.beheadRelationLoss : 0,
            nationName: nation ? nationDef(nation.id)?.name : undefined,
            haters: POW_FOUR_TUNING.beheadGrudge ? this.grudgeHoldersIfSlain(targetUid).map((h) => h.name) : [],
        };
    }

    /** 送禮提高勸降成功率（原招募黃金）；黃金由呼叫端扣。不保證成功 */
    public async giftCaptive(targetUid: string, gold: number): Promise<{ ok: boolean; reason?: 'GOLD_SHORT' | 'MAXED'; goldSpent: number; rate: number } | null> {
        const pending = this._prison.pending.find((p) => p.record.targetUid === targetUid);
        if (!powFourFlagged() || !pending || pending.record.decision !== null) return null;
        if (await this._dropTwinCaptive(targetUid)) return null;
        const before = pending.record.options.persuadeRate;
        const price = POW_FOUR_TUNING.giftGold[pending.record.rarity];
        const rate = rateAfterCaptiveGift(before);
        if (rate <= before) return { ok: false, reason: 'MAXED', goldSpent: 0, rate: before };
        if (gold < price) return { ok: false, reason: 'GOLD_SHORT', goldSpent: 0, rate: before };
        const record = { ...pending.record, options: { ...pending.record.options, persuadeRate: rate } };
        this._prison = { ...this._prison, pending: this._prison.pending.map((p) => (p === pending ? { ...p, record } : p)) };
        if (this._autoSave && this._save) await this.save();
        return { ok: true, goldSpent: price, rate };
    }

    /** 斬首已關押的俘虜；不能斬回 null，不動任何資料 */
    public async beheadImprisoned(targetUid: string): Promise<{ line: string; gearLines: string[] } | null> {
        if (!powFourFlagged() || this.beheadBlock(targetUid) !== null) return null;
        if (!this._prison.prisoners.some((p) => p.targetUid === targetUid) || await this._dropJoinedPrisoner(targetUid)) return null;
        const captive = this._captiveOf(targetUid)!;
        const gearLines = await this._executeCaptive(targetUid, captive.target, captive.factionId, captive.rarity);
        return { line: `${captive.name} 已斬首。`, gearLines };
    }

    /** 斬首結算：離開俘虜清單、標陣亡入冊、名聲與邦交下降、親友結仇。最後存一次檔 */
    private async _executeCaptive(targetUid: string, target: unknown, factionId: string | undefined, rarity: PowRarity, tallyId?: string): Promise<string[]> {
        const general = target as GeneralConfig;
        const season = this._clock.state.totalSeasonsElapsed;
        const haters = POW_FOUR_TUNING.beheadGrudge ? this.grudgeHoldersIfSlain(targetUid) : [];
        this._prison = {
            ...this._prison,
            pending: this._prison.pending.filter((p) => p.record.targetUid !== targetUid),
            prisoners: this._prison.prisoners.filter((p) => p.targetUid !== targetUid),
        };
        // 他身上的虎符跟著走（和放走一樣；已在我方武將手上的不動）
        if (tallyId && this._tallyHoldings.holders[tallyId] == null) {
            const moved = takeTallyAway(this._tallyHoldings, tallyId);
            if (moved.ok) {
                this._tallyHoldings = moved.state;
                const { [tallyId]: _gone, ...rest } = this._tallyCards;
                this._tallyCards = rest;
                this._syncInventoryRecords();
            }
        }
        // F 線裝備掉落（?gearBind=1）；沒有這支就沒有掉落
        const gear = (this as unknown as { grantSlainGeneralGear?(r: { generalId: string; nationId: string; season: number; fame: number; cause: 'beheaded' }): string[] })
            .grantSlainGeneralGear?.({ generalId: targetUid, nationId: factionId ?? '', season, fame: (general as { fame?: number }).fame ?? 0, cause: 'beheaded' }) ?? [];
        this._takeSlainMounts([targetUid, general.templateId]);
        // 斬首敵將不走死亡歸檔：不出英靈卡、虎符，只拿上面的裝備
        this.enrollGenerals([{ ...general, status: GENERAL_STATUS_DEAD }]);
        const nation = factionId ? this._rivals.nations.find((n) => n.id === factionId) : undefined;
        if (nation) {
            this._rivals = { nations: this._rivals.nations.map((n) => (n.id === nation.id ? { ...n, relation: Math.max(-100, n.relation - POW_FOUR_TUNING.beheadRelationLoss) } : n)) };
        }
        this.creditFame(-POW_FOUR_TUNING.beheadFameLoss[rarity]);
        const player = this._leadGeneralId;
        if (player) {
            const top = new Set(topInteractionIds(this._lordDeeds));
            for (const hater of haters) {
                updateLifeProfile(this._lordDeeds, hater.id, this._lifeTierOf(hater.id, top), (p) => {
                    addLifeEvent(p, { type: 'kinDeath', season, target: targetUid });
                    putRelation(p, { target: player, kind: 'grudge', strength: -100, cause: hater.cause, season });
                });
            }
        }
        if (this._autoSave && this._save) await this.save();
        return gear;
    }

    /**
     * options.askEpiphany：放走時不自動頓悟，改回 epiphanyOffer（花多少黃金），由呼叫端問過玩家，按「學」才呼叫 acceptReleaseEpiphany。
     * 沒給時維持原行為（直接頓悟並把花費併入 goldSpent）。
     */
    public async resolvePrisoner(targetUid: string, decision: PowDecision, options: { gold?: number; askEpiphany?: boolean } = {}): Promise<(PowResolution & { epiphany?: ReleaseEpiphanyTacticResult; epiphanyOffer?: { cost: number }; gearLines?: string[] }) | null> {
        const pending = this._prison.pending.find((p) => p.record.targetUid === targetUid);
        if (!pending) return null;
        if (await this._dropTwinCaptive(targetUid)) return null;
        // ?powFour=1：沒有花錢必定招募，黃金改走送禮提高勸降成功率
        if (powFourFlagged() && decision === 'recruit') return null;
        const resolution = resolvePowDecision(this._releaseFameOnce(pending.record), decision, {
            random: this._random,
            gold: options.gold ?? 0,
            cityTroops: this._military.cityTroops,
            prisonUsed: this._prison.prisoners.length,
            prisonSlots: prisonCapacityOf(this._territoryLevel),
            ...(powFourFlagged() ? { hostile: this.holdsGrudgeAgainstPlayer(targetUid), canBehead: this.beheadBlock(targetUid) === null } : {}),
        });
        if (resolution.executed) {
            const gearLines = await this._executeCaptive(targetUid, pending.target, pending.factionId, resolution.record.rarity, pending.tallyId);
            return { ...resolution, gearLines };
        }
        const others = this._prison.pending.filter((p) => p !== pending);
        const done = resolution.joined || resolution.imprisoned || resolution.released;
        this._prison = {
            ...this._prison,
            pending: done ? others : this._prison.pending.map((p) => (p === pending ? { ...p, record: resolution.record } : p)),
            prisoners: resolution.imprisoned
                ? [...this._prison.prisoners, {
                    targetUid,
                    targetName: pending.record.targetName,
                    imprisonedSeason: this._clock.state.totalSeasonsElapsed,
                    yieldPerSeason: { ...pending.record.options.prisonYield },
                    ...captureMetaFields(pending),
                    target: { ...pending.target },
                }]
                : this._prison.prisoners,
            fame: this._prison.fame + (powFourFlagged() ? 0 : resolution.fameGained),
            released: resolution.released
                ? [...this._prison.released, {
                    targetUid,
                    targetName: pending.record.targetName,
                    releasedSeason: this._clock.state.totalSeasonsElapsed,
                }]
                : this._prison.released,
        };
        if (powFourFlagged() && resolution.fameGained > 0) this.creditFame(resolution.fameGained);
        if (resolution.released && (personalSortieFlagged() || powFourFlagged()) && !this._saveExtra.prisonerFameClaimed?.includes(targetUid)) {
            this._saveExtra = { ...this._saveExtra, prisonerFameClaimed: [...(this._saveExtra.prisonerFameClaimed ?? []), targetUid] };
        }
        if (resolution.cityTroopsSpent > 0) {
            this._military = { ...this._military, cityTroops: Math.max(0, this._military.cityTroops - resolution.cityTroopsSpent) };
        }
        if (resolution.joined && pending.nativeTacticId) this.grantNativeTally(pending.nativeTacticId, targetUid);
        // 虎符轉移（POW-08 暫定）：勸降／招募成功 → 轉給俘虜；放走 → 虎符跟著他離開。沒有 tallyId 不動。
        // 已被我方武將持有的虎符兩者都不動（PROG-2-1336）
        const tallyHeldByGeneral = pending.tallyId !== undefined && this._tallyHoldings.holders[pending.tallyId] != null;
        if (pending.tallyId && !tallyHeldByGeneral && (resolution.joined || resolution.released)) {
            const moved = resolution.joined
                ? transferTally(this._tallyHoldings, pending.tallyId, targetUid)
                : takeTallyAway(this._tallyHoldings, pending.tallyId);
            if (moved.ok) {
                this._tallyHoldings = moved.state;
                if (resolution.released) {
                    const { [pending.tallyId]: _gone, ...rest } = this._tallyCards;
                    this._tallyCards = rest;
                }
                this._syncInventoryRecords();
            }
        }
        if (resolution.joined) {
            // 女俘虜歸入名冊時記下 CAPTIVE 來源（FEM-05 / FEM-01）
            const captiveSource = captiveFemaleSourceOf({ ...pending.target }, this._clock.state.totalSeasonsElapsed);
            if (captiveSource) {
                const giftAffinity = this.femaleSystemState.giftAffection[pending.target.id] ?? 0;
                this._femaleSources = { ...this._femaleSources, [pending.target.id]: { ...createFemaleSource('CAPTIVE', captiveSource.Quality_Grade, captiveSource.Acquired_Season), Gift_Affinity: giftAffinity } };
            }
            // addGenerals 廣播 RosterChanged；監獄狀態另外存檔
            await this.addGenerals([{ ...pending.target, faction: Faction.Player }]);
            this._keepLoyalAsInstructor(pending.target as GeneralConfig);
        }
        // 放走敵將頓悟（LVL-13，PROG-2-1996）：軍資 = 呼叫端傳入的黃金；實際花費併入 goldSpent 讓呼叫端照扣
        const offer = options.askEpiphany && resolution.released && this.releaseEpiphanyAvailable(options.gold ?? 0) ? { cost: RELEASE_EPIPHANY_SUPPLY_COST } : null;
        const epiphany = resolution.released && !options.askEpiphany ? this._applyReleaseEpiphany(options.gold ?? 0) : null;
        if (this._autoSave && this._save) {
            await this.save();
        }
        if (offer) return { ...resolution, epiphanyOffer: offer };
        return epiphany ? { ...resolution, goldSpent: resolution.goldSpent + epiphany.suppliesSpent, epiphany } : resolution;
    }

    /** 放走頓悟的門檻判斷（不動資料、不擲亂數）：存活非教官卡武將夠多、軍資（黃金）夠花 */
    public releaseEpiphanyAvailable(supplies: number): boolean {
        const living = this._roster.getAll().filter((g) => !isGeneralDead(g) && (g as GeneralConfig & { isMentorCard?: boolean }).isMentorCard !== true);
        return living.length >= RELEASE_EPIPHANY_MIN_ROSTER && supplies >= RELEASE_EPIPHANY_SUPPLY_COST;
    }

    /** 玩家按「學」之後才執行頓悟；回傳結果（suppliesSpent 由呼叫端從錢包扣）。沒觸發回 null，不動任何資料 */
    public async acceptReleaseEpiphany(supplies: number): Promise<ReleaseEpiphanyTacticResult | null> {
        const result = this._applyReleaseEpiphany(supplies);
        if (result && this._autoSave && this._save) await this.save();
        return result;
    }

    /**
     * 放走敵將的頓悟（LVL-13）：我方存活的非教官卡武將 >= 10 人且軍資足夠時，隨機一名武將習得教官專屬戰法，
     * 專屬戰法都學會了才改為既有戰法 Level +1。沒觸發回傳 null，不動任何資料。
     */
    private _applyReleaseEpiphany(supplies: number): ReleaseEpiphanyTacticResult | null {
        const all = this._roster.getAll();
        const isMentor = (g: GeneralConfig): boolean => (g as GeneralConfig & { isMentorCard?: boolean }).isMentorCard === true;
        const living = all.filter((g) => !isGeneralDead(g) && !isMentor(g));
        const mentorExclusive = Array.from(new Set(all.filter(isMentor).flatMap((g) => g.learnedTactics ?? [])));
        const result = resolveReleaseEpiphanyWithTactic({
            candidates: living.map((g) => ({ id: g.id, learned: g.learnedTactics ?? [], exp: g.tacticExp ?? {} })),
            mentorExclusive,
            supplies,
            rng: this._random,
        });
        if (!result.triggered || !result.gain || !result.winnerId) return null;
        const gain = result.gain;
        this._roster.replaceAll(all.map((g) => {
            if (g.id !== result.winnerId) return g;
            return gain.kind === 'learn'
                ? { ...g, learnedTactics: [...(g.learnedTactics ?? []), gain.tacticId] }
                : { ...g, tacticExp: { ...(g.tacticExp ?? {}), [gain.tacticId]: gain.expAfter } };
        }));
        return result;
    }

    /** 偵察面板「幫我換上」／復原（PROG-2-10135）：整組覆寫武將的戰法槽，其餘欄位不動；找不到武將回傳 false */
    public setGeneralTacticSlots(generalId: string, slots: readonly GeneralTacticSlotConfig[]): boolean {
        const all = this._roster.getAll();
        if (!all.some((g) => g.id === generalId)) return false;
        this._roster.replaceAll(all.map((g) => (g.id === generalId ? { ...g, tacticSlots: slots.map((slot) => ({ ...slot })) } : g)));
        this._emit(GAME_SESSION_EVENTS.RosterChanged, this.roster);
        return true;
    }

    /** 注入武將配置（generals.json），供俘虜來投時依 uid 重建武將 */
    public setGeneralTemplates(generals: readonly GeneralConfig[]): void {
        this._generalTemplates = generals;
        this._settleAcademyVitals(); // 讀檔時成年版資料還沒到的投靠少年，這裡補算
        registerBloodlineNames(generals);
    }

    /** 城市兵源與糧草儲備（PROG-2-0072） */
    public get fame(): number {
        return this._fame;
    }

    /** 他國現任君主（勢力 id → 武將 id）；年終守城挑來犯主將用（PROG-2-9426） */
    public get rivalRulerIds(): Readonly<Record<string, string>> {
        return this._rivalRulerIds;
    }

    /** 大廳注入州幾何（州中心＋根據地）；注入後州歸屬依最新勢力即時推算（PROG-2-10479） */
    public setHallMapGeometry(geometry: HallMapGeometry | null): void {
        this._hallMapGeometry = geometry;
    }

    /**
     * 天下勢力圖州歸屬：幾何已注入時依各勢力（含玩家）最新領地數即時推算，換季與事件後自動跟上；
     * 未注入時回傳讀檔留存的歸屬（舊存檔為空表，不報錯）。
     */
    /** 玩家出身（供勢力圖根據地；開局出身選擇完成時設定，存檔會留） */
    public get playerOriginId(): string | null { return this._playerOriginId; }
    public setPlayerOriginId(originId: string | null): void { this._playerOriginId = originId || null; }
    public get playerSeatId(): string | null { return this._playerSeatId; }
    public setPlayerSeatId(seatId: string | null): void { this._playerSeatId = seatId || null; }

    /** 玩家在勢力圖上的根據地州：照開局出身查 player-origin-seats.json，未選出身為荊州 */
    public get playerHallMapSeat(): string {
        return effectivePlayerSeat(this._playerSeatId, this._playerOriginId, this._hallMapGeometry ? new Set(this._hallMapGeometry.provinces.map((p) => p.id)) : undefined);
    }

    public get hallMapOwners(): HallMapOwnership {
        const geometry = this._hallMapGeometry;
        if (!geometry) return this._hallMapSavedOwners;
        const holders = [
            ...this.rivals.nations.map((n) => ({ id: n.id, territories: n.territories })),
            { id: PLAYER_OWNER_ID, territories: this._territories.length },
        ];
        return allocateHallMapOwnership(holders, { ...geometry, seats: { ...geometry.seats, [PLAYER_OWNER_ID]: this.playerHallMapSeat } });
    }
    /** 天下大勢季度存檔（情報預測用，只讀） */
    public get worldStageSave(): WorldStageSave { return this._worldStage; }

    /** 下一季抽天下事件時用的季序號：換季先推進時間才抽，所以是目前 +1 */
    public get nextSeasonIndex(): number { return this._clock.state.totalSeasonsElapsed + 1; }

    /** 本季打聽過的情報（鍵「季|勢力」），存檔 intelBought；同季同勢力再看不扣款 */
    public readonly intelMemo = new Map<string, IntelMemo>();

    /** 本季已見分曉的假消息（鍵勢力 id）：影響本季第一場出征；和 falseIntel 存在同一欄，用季序號區分 */
    private readonly _rumorAftermath = new Map<string, PlantedIntel>();
    private _rumorOutcomes: RumorOutcome[] = [];

    /** 取走換季時見分曉的假消息（大廳顯示一次） */
    public consumeRumorOutcomes(): RumorOutcome[] {
        const list = this._rumorOutcomes;
        this._rumorOutcomes = [];
        return list;
    }

    /** 本季對這一家放過假消息的結果；沒有回 undefined */
    public rumorAftermathOf(nationId: string): boolean | undefined {
        return this._rumorAftermath.get(nationId)?.believed;
    }

    /** 出征時敵方戰力倍率（暫定值在 intel-purchase.json） */
    public rumorEnemyFactor(nationId: string): number {
        return rumorEnemyFactorOf(this.rumorAftermathOf(nationId));
    }

    /**
     * 照現在的局勢，下一季哪些諸侯會向玩家宣戰：和換季走同一條路（勢力成長 → 城破 → 諸侯出手，同一顆種子），
     * 只讀不寫、不用本局亂數。買完情報後玩家自己改了局勢（外交、出征），結果可能不同。大地圖關著時回空。
     */
    /** 各城上繳開著時：玩家的城（大地圖城表，只讀） */
    private _playerCityList(): string[] {
        const cities = this._worldSave.worldCities;
        return cities && Object.keys(cities).length > 0
            ? Object.keys(cities).filter((id) => cities[id].ownerId === PLAYER_LORD_ID)
            : playerCityIds(this.playerHallMapSeat);
    }

    /** 國力、霸權與反制聯盟看的「玩家領地數」：?cityTribute=1 時看城數，否則照舊看根據地清單 */
    public get playerDomainCount(): number {
        return cityTributeFlagged() && worldTableOn() ? this._playerCityList().length : this._territories.length;
    }

    public previewLordRaiders(): ReadonlySet<string> {
        if (!worldTableOn()) return new Set();
        const now = syncWorldTerritories(this._rivals, this._worldSave, this.playerHallMapSeat); // 同 rivals 讀取器，但不回寫
        const player = { troops: this._military.cityTroops, food: this._military.food, gold: 0, territories: this.playerDomainCount };
        // 亂數給 1：只跳過舊式擲骰來犯（大地圖開著時本來就不出戰），勢力成長不靠亂數
        const grown = advanceRivalSeason(dropOwnedRivalOfficers(now, this._permanentlyOwnedGeneralIds()), () => 1, player, this._rivalOfficers?.context).world;
        const preempted = cityTributeFlagged() ? preemptedLords(this._worldSave.worldWars ?? [], this._clock.state.totalSeasonsElapsed) : [];
        const out = runWorldLordSeason(markFallenByCities(grown, this._worldSave), this._worldSave, this.playerHallMapSeat, this.nextSeasonIndex, this.clanUuid, preempted.length > 0 ? { lords: new Set(preempted), held: new Set() } : undefined, this._rivalSurge(), this._siegeLoss());
        return new Set(out.events.flatMap((e) => (e.kind === 'warDeclared' && e.targetLordId === PLAYER_LORD_ID ? [e.lordId] : [])));
    }

    private _stageRaiders: ReadonlySet<string> = new Set();

    /** 打聽到要打你的那幾家，換季後來了沒有；上了假消息當的由假消息那句交代 */
    private _followUpIntel(heard: readonly IntelMemo[]): void {
        if (!worldTableOn()) return;
        const season = this._clock.state.totalSeasonsElapsed;
        for (const { report } of heard) {
            if (report.season !== season || !report.reliable) continue;
            const level = report.kinds?.includes('war') ? 'war' as const : !report.kinds && report.direction === 'hostile' ? 'hostile' as const : undefined;
            if (!level || this.rumorAftermathOf(report.nationId) === true) continue;
            const attacked = this._stageRaiders.has(report.nationId)
                || this._lordWorldEvents.some((e) => e.kind === 'warDeclared' && e.lordId === report.nationId && e.targetLordId === PLAYER_LORD_ID);
            const sortied = this._rivals.nations.some((n) => n.id === report.nationId && n.campaignSeason === season - 1);
            const followup = intelFollowup(level, attacked, sortied);
            if (followup) this._rumorOutcomes.push({ nationId: report.nationId, believed: false, foiled: [], followup });
        }
    }

    /** 放出去、下一季生效的假消息（鍵勢力 id），存檔 falseIntel */
    public readonly falseIntel = new Map<string, PlantedIntel>();

    /** 他國 AI 勢力（邦交、兵力、領地）；外交畫面讀這份（PROG-2-1088） */
    public get rivals(): RivalWorld {
        // 大地圖開著時領地數以城表為準；沒有變動時回同一個物件
        if (worldTableOn()) this._rivals = syncWorldTerritories(this._rivals, this._worldSave, this.playerHallMapSeat);
        return this._rivals;
    }

    /**
     * 設定他國逐將名冊與重算情境（E-9，PROG-2-1714）：尚未有名冊的勢力立即掛上，
     * 之後每季推進會逐將重算軍力。讀檔與新遊戲也會補掛。
     */
    public setRivalOfficerContext(
        rosters: Readonly<Record<string, RivalNationRoster>>,
        context: RivalPowerContext,
        rulerIds: Readonly<Record<string, string>> = {},
    ): void {
        this._rivalOfficers = { rosters, context };
        this._rivalRulerIds = rulerIds;
        this._rivals = this._withRivalOfficers(this._rivals);
    }

    private _withRivalOfficers(world: RivalWorld): RivalWorld {
        return this._rivalOfficers ? attachRivalOfficers(world, this._rivalOfficers.rosters, this._rivalOfficers.context) : world;
    }

    /** 外交指令或出征結算後寫回勢力狀態並存檔 */
    public async setRivals(world: RivalWorld): Promise<void> {
        this._rivals = this._applyCityFalls(normalizeRivalWorld(world));
        this._dropStalePendingAlly();
        // 剛結盟的諸侯撤掉圍城
        if (worldTableOn()) this._worldSave = endWarsWithAllies(this._worldSave, this._rivals.nations, this._clock.state.totalSeasonsElapsed);
        this._releaseStaleHomeWars();
        if (this._save) {
            await this.save();
        }
    }

    /** 通商節鉞刷新令的價格預覽（OFC-12）：每日免費 1 次，超額 60 玉璧 */
    public previewRivalTradeRefresh(gems: number, epochMs: number = Date.now()): QuotaPreview {
        return previewPaidFeatureUse(this._paidFeatureQuota, QUOTA_FEATURE_OFC_REFRESH, epochMs, gems);
    }

    private _serverRivalRefresh: ServerRivalRefreshFn | null = null;

    /** 通商刷新令改問伺服器的掛鉤（PROG-2-12550）；純單機版不設，照舊本機扣玉璧 */
    public setServerRivalRefresh(fn: ServerRivalRefreshFn | null): void {
        this._serverRivalRefresh = fn;
    }

    /** 使用通商節鉞刷新令（OFC-12）：先確認這次刷新有效才計費，失敗不扣額度也不扣玉璧 */
    public async refreshRivalTrade(nationId: string, wallet: { gems: number; spend: (n: number) => void }, epochMs: number = Date.now()): Promise<TradeResult> {
        const season = this._clock.state.totalSeasonsElapsed;
        const result = refreshRivalTradePure(this._rivals, nationId, season);
        if (!result.ok) return result;
        if (this._serverRivalRefresh) {
            // 有連伺服器（PROG-2-12550）：玉璧扣款、免費次數與同季同國紀錄以伺服器為準，本機只照結果入帳
            const out = await this._serverRivalRefresh({ nationId, season });
            if (!out.ok) {
                const message = out.reason === 'offline' ? '要連線才能使用通商刷新令' : `伺服器拒絕這次刷新：${out.message ?? out.errorCode ?? ''}`;
                return { ok: false, world: this._rivals, message };
            }
            if (out.result.spent.gems > 0) wallet.spend(out.result.spent.gems);
            const local = consumePaidFeatureUse(this._paidFeatureQuota, QUOTA_FEATURE_OFC_REFRESH, epochMs, Number.MAX_SAFE_INTEGER);
            if (local.ok) this._paidFeatureQuota = local.state;
            this._rivals = result.world;
            if (this._autoSave && this._save) await this.save();
            return result;
        }
        const quota = consumePaidFeatureUse(this._paidFeatureQuota, QUOTA_FEATURE_OFC_REFRESH, epochMs, wallet.gems);
        if (!quota.ok) return { ok: false, world: this._rivals, message: '靈玉不夠，無法刷新通商' };
        if (quota.gemsSpent > 0) wallet.spend(quota.gemsSpent);
        this._paidFeatureQuota = quota.state;
        this._rivals = result.world;
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 附外交拜帖錦囊送禮（OFC-12）：沒有道具或本季次數用完時不扣黃金也不扣道具 */
    public async sendRivalGiftWithLetter(nationId: string, wallet: { gold: number; spend: (n: number) => void }): Promise<{ ok: boolean; message: string }> {
        const inventory = consumeItem(this._inventory, ITEM_DIPLOMACY_LETTER);
        if (!inventory) return { ok: false, message: '沒有外交拜帖錦囊' };
        const result = sendGiftWithLetter(this._rivals, nationId, wallet.gold, this._clock.state.totalSeasonsElapsed);
        if (!result.ok) return { ok: false, message: result.message };
        wallet.spend(result.goldSpent);
        this._setInventory(inventory);
        this._rivals = result.world;
        if (this._autoSave && this._save) await this.save();
        return { ok: true, message: result.message };
    }

    /**
     * 通商宿主（PROG-2-12551）：rival.trade 命令透過它成交；回傳成交當下是否結盟與季序，寫進命令紀錄給伺服器重演。
     */
    public get rivalTradeHost(): RivalTradeHost {
        return {
            tradeWithRival: async (nationId, routeId, amount, wallet) => {
                const allied = this._rivals.nations.find((n) => n.id === nationId)?.allied === true;
                const season = this._clock.state.totalSeasonsElapsed;
                const res = await this.tradeWithRival(nationId, routeId, amount, wallet);
                return { ok: res.ok, message: res.message, ...(res.give ? { give: res.give } : {}), ...(res.get ? { get: res.get } : {}), allied, season };
            },
        };
    }

    /**
     * 與他國交易（治理模式 E-6，PROG-2-1358）：付出資源先扣，收到資源入帳；黃金走錢包（gold 為餘額、spend／grant 為扣入）。
     * 收到後超過倉庫上限則拒絕、不變動任何資源。成功時寫回交易計數並存檔（若有開啟）。
     */
    public async tradeWithRival(nationId: string, routeId: string, amount: number, wallet: { gold: number; spend: (n: number) => void; grant: (n: number) => void }): Promise<TradeResult> {
        const stock = { food: this._military.food, gold: wallet.gold, troops: this._military.cityTroops, fame: this._fame };
        const result = tradeWithRivalPure(this._rivals, nationId, routeId, amount, stock, this._clock.state.totalSeasonsElapsed);
        if (!result.ok || !result.give || !result.get) return result;
        const caps = { food: this._military.foodCap, gold: Infinity, troops: this._military.cityTroopsCap, fame: BASE_RESOURCE_CAPS.fame };
        const after = { ...stock, [result.give.resource]: stock[result.give.resource] - result.give.amount };
        after[result.get.resource] += result.get.amount;
        if (after[result.get.resource] > caps[result.get.resource]) {
            return { ok: false, world: this._rivals, message: `${TRADE_RESOURCE_NAMES[result.get.resource]}倉庫已滿，無法收下` };
        }
        this._military = { ...this._military, food: after.food, cityTroops: after.troops };
        this._fame = after.fame;
        if (result.give.resource === 'gold') wallet.spend(result.give.amount);
        if (result.get.resource === 'gold') wallet.grant(result.get.amount);
        this._rivals = result.world;
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 回覆他國提議（§G-1，PROG-2-1770）：同意商隊時扣糧草、黃金走 grantGold；成功時存檔（若有開啟） */
    public async respondRivalProposal(nationId: string, accept: boolean, grantGold: (amount: number) => void): Promise<ProposalResponse> {
        const result = respondToRivalProposal(this._rivals, nationId, accept, this._military.food, this._clock.state.totalSeasonsElapsed);
        if (!result.ok) return result;
        this._rivals = result.world;
        // 答應使者結盟：圍城當場撤掉，不等換季（和自己求盟走 setRivals 同一步）
        if (worldTableOn()) this._worldSave = endWarsWithAllies(this._worldSave, this._rivals.nations, this._clock.state.totalSeasonsElapsed);
        this._releaseStaleHomeWars();
        this._military = { ...this._military, food: this._military.food - result.foodSpent };
        if (result.goldGained > 0) grantGold(result.goldGained);
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /** 玩家外交操作推入季事件總線（PROG-2-10480）：結盟或宣戰成功後由呼叫端呼叫；不自動存檔 */
    public recordRivalDiplomacy(kind: 'alliance' | 'war', nationId: string, message: string): void {
        this._pushWorldEvents([{ season: this._clock.state.totalSeasonsElapsed, kind, source: 'player', nationId, message }]);
    }

    /** 取走季事件總線的全部事件並清空佇列（PROG-2-10480；演出端消費） */
    public drainWorldEvents(): WorldEvent[] {
        const drained = drainWorldEventQueue(this._worldEvents);
        this._worldEvents = drained.queue;
        return drained.events;
    }

    /** 唯讀查看季事件總線（不取走、不改佇列；大廳閒聊時事用，PROG-2-11369） */
    public peekWorldEvents(): readonly WorldEvent[] {
        return this._worldEvents.events;
    }

    /** 名冊中戰力最高的 3 位在世武將：出征與迎戰的預設陣容 */
    public rivalBattleSquad(): BattleGeneral[] {
        return this.rivalBattleSquadWithIds().map(({ name, str, int, lea }) => ({ name, str, int, lea }));
    }

    /** 同上，多帶武將 id（新征伐畫面畫頭像用）；人選與順序與 rivalBattleSquad 完全相同 */
    public rivalBattleSquadWithIds(): Array<BattleGeneral & { readonly id: string }> {
        return this._roster.getAll()
            .filter((g) => g.status !== 'dead' && !this._assignBlocked(g.id, 'sortie'))
            .map((general) => percentView(general))
            .map((g) => ({ id: g.id, name: g.name, str: g.str ?? 0, int: g.int ?? 0, lea: g.lea ?? 0 }))
            .sort((a, b) => generalPower(b) - generalPower(a))
            .slice(0, 3);
    }

    /** 季度推進：勢力成長、邦交回歸；來犯的勢力用名冊前 3 強自動迎戰 */
    private _rivalNotices: string[] = [];

    /** 取走尚未顯示的他國事件句（背叛、掠奪、滅亡，PROG-2-1769）；大廳換季時顯示一次 */
    public consumeRivalNotices(): string[] {
        const notices = this._rivalNotices;
        this._rivalNotices = [];
        return notices;
    }

    /** 玩家永久擁有的武將 id：名冊（含模板 id）與已結義傭兵；試用傭兵可能離隊，不算（PROG-2-1849） */
    private _permanentlyOwnedGeneralIds(): Set<string> {
        const owned = new Set<string>();
        for (const general of this._roster.getAll()) {
            owned.add(general.id);
            if (general.templateId) owned.add(general.templateId);
        }
        for (const merc of this._mercenaries.mercenaries) {
            if (merc.status === 'Bonded' && merc.generalId) owned.add(merc.generalId);
        }
        return owned;
    }

    private _tickRivals(): AutoBattleResult[] {
        this._lordWorldEvents = []; // 佇列只留本季的：開關關掉的那季也清
        this._hegemonNews = NO_HEGEMON_NEWS;
        this._stageRaiders = new Set();
        // 上一季買到的情報（天下大勢收尾時會清掉，先留一份對照實情）
        const heardBefore = Array.from(this.intelMemo.values());
        this._rivals = dropOwnedRivalOfficers(this.rivals, this._permanentlyOwnedGeneralIds());
        // 玩家黃金不在 GameSession 內（錢包由呼叫端持有），RAI-05 暫傳 0（暫定）
        const holdersOf = (w: typeof this._rivals) => [...w.nations.map((n) => ({ id: n.id, territories: n.territories })), { id: 'player', territories: this.playerDomainCount }];
        const beforeHolders = holdersOf(this._rivals);
        const tick = advanceRivalSeason(this._rivals, this._random, { troops: this._military.cityTroops, food: this._military.food, gold: 0, territories: this.playerDomainCount }, this._rivalOfficers?.context);
        let world = tick.world;
        const battles: AutoBattleResult[] = [];
        const worldInputs: WorldEventInput[] = [];
        const season = this._clock.state.totalSeasonsElapsed;
        // 大地圖開著：舊來攻（RivalNations 擲骰）不出戰，只走新路（playerWarOpen 守次數）；關著維持舊行為
        // 上了假消息當的勢力，這一季的來犯撲空
        const holdOn = v66On('rumorHold');
        const fooled = (id: string): boolean => holdOn && this.falseIntel.get(id)?.believed === true && this.falseIntel.get(id)?.season === season;
        const due = worldTableOn() ? tick.events.filter((e) => e.kind !== 'attack') : tick.events;
        const rivalEvents = due.filter((e) => !(e.kind === 'attack' && fooled(e.nationId)));
        const foiledAttacks = new Set(due.filter((e) => e.kind === 'attack' && fooled(e.nationId)).map((e) => e.nationId));
        // 上一季對方信了、您整季沒出征：交代一句，這筆錢有下文
        const lapsed = Array.from(this._rumorAftermath.values()).filter((p) => p.believed);
        this._rumorAftermath.clear();
        this._rumorOutcomes = lapsed.map((p): RumorOutcome => ({ nationId: p.nationId, believed: true, foiled: [], followup: 'lapsed' }));
        for (const event of rivalEvents) {
            // 母國牽掛（Q-SP2）：來犯的是配偶母國時，配偶照常可出戰，但心情與忠誠下降
            this.beginHomeWar(event.nationId);
            const squad = this.rivalBattleSquad();
            const battle = autoResolveBattle(world, event.nationId, squad, this._random);
            this.endHomeWar(event.nationId);
            worldInputs.push(...battleWorldEvents({ season, source: 'ai', nationId: event.nationId, nationName: nationDef(event.nationId)?.name ?? event.nationId, battle, targetTerritories: 0 }));
            world = battle.world;
            battles.push(battle);
            this._captureCity(event.nationId, battle);
            this._recordOfflineBattle(squad, event.nationId, battle, battles.length);
        }
        this._pushWorldEvents(worldInputs);
        world = this._applyCityFalls(world);
        if (worldTableOn()) {
            const lords = new Set(Array.from(this.falseIntel.keys()).filter(fooled));
            // 搶先打下他的城：這一季他不向您宣戰（?cityTribute=1）
            if (cityTributeFlagged()) for (const id of preemptedLords(this._worldSave.worldWars ?? [], this._clock.state.totalSeasonsElapsed - 1)) lords.add(id);
            world = this._tickWorldLords(world, { lords, held: foiledAttacks });
        }
        // RAI-12：年度天下大亂評估；玩家領土數取守城領地清單長度
        this._tickEraShift(world);
        const events = resolveRivalPlayerEvents(this._rivals, this._clock.state.totalSeasonsElapsed, { troops: this._military.cityTroops, food: this._military.food }, this._random, loadWorldStageData().personalities);
        this._rivals = events.world;
        this._dropStalePendingAlly();
        this._releaseStaleHomeWars();
        this._military = { ...this._military, food: this._military.food - events.foodLost, cityTroops: this._military.cityTroops - events.troopsLost };
        this._rivalNotices.push(...events.notices);
        this._runWorldStage(foiledAttacks);
        this._followUpIntel(heardBefore);
        // 大地圖聽這個事件取走事件總線重畫城旁標記：要等本季天下大勢入列後才發，否則標記晚一季
        if (rivalEvents.length > 0) {
            const payload: RivalSeasonEventsPayload = {
                events: rivalEvents.map((event, i) => ({ nationId: event.nationId, kind: event.kind, playerWon: battles[i].win })),
            };
            this._emit(GAME_SESSION_EVENTS.RivalSeasonEvents, payload);
        }
        const risen = newAiHegemonOf(beforeHolders, holdersOf(this.rivals), 'player');
        if (risen) this._emit(GAME_SESSION_EVENTS.RivalHegemonRose, { nationId: risen });
        return battles;
    }

    /** 諸侯之間打滅的勢力：沿用既有的滅國通知與天下消息 */
    private _announceLordFalls(before: RivalWorld, after: RivalWorld): void {
        const season = this._clock.state.totalSeasonsElapsed;
        const gone = after.nations.filter((n) => n.fallen && !before.nations.find((b) => b.id === n.id)?.fallen);
        const messages = gone.map((n) => ({ nationId: n.id, message: formatNationFallen(n.id, nationDef(n.id)?.name ?? n.id) }));
        this._rivalNotices.push(...messages.map((m) => m.message));
        this._pushWorldEvents(messages.map((m): WorldEventInput => ({ season, kind: 'occupy', source: 'ai', ...m })));
    }

    /** 城全被打下的勢力判滅亡並發通知（大地圖開關打開才做） */
    private _applyCityFalls(world: RivalWorld): RivalWorld {
        if (!worldTableOn()) return world;
        const next = markFallenByCities(world, this._worldSave);
        if (next !== world) this._announceLordFalls(world, next);
        this._worldSave = endWarsOfFallen(this._worldSave, next.nations, this._clock.state.totalSeasonsElapsed);
        return next;
    }

    /** 得勝拿下領地時同步改城主（大地圖開關打開才做）；要在 _rivals 換成戰後勢力之前呼叫 */
    private _captureCity(nationId: string, battle: Pick<AutoBattleResult, 'territoryGained'>, aimed?: string): string | undefined {
        if (!battle.territoryGained) return undefined;
        if (!worldTableOn()) {
            // 開關關著：只記城主（字串），不啟動其他天下功能
            const owned = captureOwnerOnly(this._cityOwnerCode ?? startCityOwners(this.playerHallMapSeat), nationId, aimed);
            this._cityOwnerCode = owned.owners;
            if (owned.cityId) this._grantMount('city', owned.cityId);
            return owned.cityId;
        }
        const lost = aimed !== undefined ? [aimed] : this.citiesToRetake(nationId);
        const out = captureForPlayer(this._rivals, this._worldSave, this.playerHallMapSeat, this._clock.state.totalSeasonsElapsed, nationId, [], lost);
        this._worldSave = out.saved;
        setSavedWorldCities(out.saved.worldCities ?? null);
        if (out.cityId) this._grantMount('city', out.cityId);
        return out.cityId;
    }

    /** 被那一家拿走、出征時優先奪回的城（丟城開關開著才有） */
    public citiesToRetake(nationId: string): readonly string[] {
        return siegeCityFallOn() ? lostCitiesTo(this._worldSave.worldWars ?? [], this._worldSave.worldCities ?? {}, nationId) : [];
    }

    /** 現在的城主表：大地圖開關兩種情況都查得到 */
    private _sortieCities(): Readonly<Record<string, WorldCity>> {
        if (worldTableOn()) return citiesOrBackfill(this._worldSave, this.playerHallMapSeat, this._rivals.nations);
        return Object.fromEntries(Object.entries(this._cityOwnerCode ?? startCityOwners(this.playerHallMapSeat)).map(([id, ownerId]) => [id, { ownerId, garrison: 0 }]));
    }

    /**
     * 親自指揮出征：定下要打的城並產生敵方；打哪座城和自動結算同一規則。只讀，不扣次數。
     * 次數用完、沒人能出戰、那一家沒了或沒有城可打時回 null。
     */
    public planPersonalSortie(nationId: string): EncounterConfig | null {
        const season = this._clock.state.totalSeasonsElapsed;
        const world = this.rivals;
        const nation = world.nations.find((n) => n.id === nationId);
        if (!nation || nation.fallen || nation.territories <= 0 || campaignSortiesLeft(world, season) <= 0) return null;
        const leadId = this.getDeployableGenerals()[0]?.id;
        if (!leadId) return null;
        const cities = this._sortieCities();
        const cityId = captureTargetCity(cities, nationId, worldTableOn() ? this.citiesToRetake(nationId) : []);
        if (cityId === undefined) return null;
        const roster = officerIdsOf(nation);
        const away = new Set([...Object.keys(this._worldSave.worldOfficers ?? {}), ...Array.from(this._permanentlyOwnedGeneralIds()), ...Array.from(this.heldPrisonerIds())]);
        const rulerIds = [this._worldSave.worldRulers?.[nationId]?.rulerId, this._rivalRulerIds[nationId], nationDef(nationId)?.leaderId]
            .filter((id, i, all): id is string => !!id && all.indexOf(id) === i);
        return { ...buildPersonalSortieEncounter({
            nationId, cityId, season, seed: this.clanUuid, rulerIds,
            officerIds: roster.filter((id) => !away.has(id)),
            lastCity: Object.values(cities).filter((c) => c.ownerId === nationId).length === 1,
            ...sortieGroundOf(cities, cityId),
        }), playerGeneralId: leadId }; // 沒指定主將時的帶隊者
    }

    /** 親自指揮打完：套一次勝敗、占城、記次數；存檔併入這場戰鬥的那一次 */
    private _settlePersonalSortie(sortie: PersonalSortieBattle | undefined, result: BattleResult): PersonalSortieResult | null {
        if (!sortie || !aftermathOutcomeOf(result)) return null;
        const { nationId, cityId } = sortie;
        const outcome = personalSortieOutcomeOf(result, sortie.withdrawn);
        const world = this.rivals;
        const nation = world.nations.find((n) => n.id === nationId);
        if (!nation || nation.fallen || this._sortieCities()[cityId]?.ownerId !== nationId) return { outcome, stale: true };
        const season = this._clock.state.totalSeasonsElapsed;
        const done = applyPersonalSortie(world, sortie, outcome, season);
        this.endHomeWar(nationId);
        const lost = this.citiesToRetake(nationId); // 占城前先記下丟掉的城
        // 假消息只改自動結算的敵方兵力，親自指揮吃不到：不在這裡用掉，留給本季的自動出征
        const captured = this._captureCity(nationId, done, cityId);
        const battle: AutoBattleResult = { win: outcome === 'win', world: done.world, playerStrength: 0, enemyStrength: nation.troops, enemyLosses: done.enemyLosses, goldReward: done.goldReward, territoryGained: done.territoryGained, lines: [] };
        this._pushWorldEvents(battleWorldEvents({ season, source: 'player', nationId, nationName: nationDef(nationId)?.name ?? nationId, battle, targetTerritories: nation.territories }));
        this._rivals = this._applyCityFalls(normalizeRivalWorld(done.world));
        this._releaseStaleHomeWars();
        // 出征黃金併在這一場的戰後黃金一起發（_applyBattleAftermath），和場次編號同一次落盤
        return { outcome, ...(captured !== undefined ? { cityId: captured, ...(lost.includes(captured) ? { retaken: true } : {}) } : {}), ...(done.goldReward > 0 ? { gold: done.goldReward } : {}) };
    }

    /** 清空天下六欄（學府剩餘季數不屬於天下，保留） */
    /** 天下大亂重排勢力：舊的城主、戰事、盟約、情報全部作廢；玩家手上的城（新城表裡）留著 */
    private _applyEraReshuffle(cities: Record<string, WorldCity> | undefined): void {
        this._resetWorldTruth();
        this._forgetPriorRealm();
        if (!cities) return;
        this._worldSave = { ...this._worldSave, worldCities: cities };
        setSavedWorldCities(cities);
        this._rivals = syncWorldTerritories(this._withRivalOfficers(this._rivals), this._worldSave, this.playerHallMapSeat);
    }

    /** 天下大亂重排後舊勢力的情報、假消息、傳聞結果與待命盟軍全部作廢（新舊兩條分支共用） */
    private _forgetPriorRealm(): void {
        this.intelMemo.clear();
        this.falseIntel.clear();
        this._rumorAftermath.clear();
        this._pendingAlly = null;
    }

    /** 年度天下大亂：eraCities（或諸侯成長、大亂開關）開著看真正的城數；都關著時和 v65 相同 */
    private _tickEraShift(world: RivalWorld): void {
        // 玩家統一天下（城表全是玩家；城表關著看字串城主）：任何重排路徑都不動，不清城表、戰事、諸侯，也不發重排事件
        if (isUnified(this._eraCitiesNow(world))) return;
        const season = this._clock.state.totalSeasonsElapsed;
        if (!v66On('eraCities') && !rivalGrowthFlagged() && !eraChaosOn()) {
            const kept = this._playerCitiesBeforeEra(world);
            const ownersBefore = this._ownerSnapshot(world);
            this._rivals = applyEraShift(world, season, this._territories.length);
            if (this._rivals !== world) {
                this._resetWorldTruth();
                this._forgetPriorRealm();
                this._restorePlayerCities(kept);
                // 真的重排且城主表有變動才發（與新分支同一個事件，大廳顯示 ERA_SHIFT_TEXT）；讀檔不經這裡
                if (this._ownerSnapshot(this._rivals) !== ownersBefore) this._emit(GAME_SESSION_EVENTS.EraReshuffled, {});
            }
            return;
        }
        const kept = this._playerCitiesBeforeEra(world);
        const shift: EraShiftResult = applyEraShiftByCities(world, season, this._territories.length,
            worldTableOn() ? this._worldSave.worldCities : undefined, this.playerHallMapSeat, this._eraStreak);
        this._eraStreak = shift.streak;
        this._rivals = shift.world;
        if (!shift.reshuffled) return;
        this._applyEraReshuffle(shift.cities);
        this._restorePlayerCities(kept);
        this._emit(GAME_SESSION_EVENTS.EraReshuffled, {});
    }

    /** 天下大亂評估用的城表：城表開著看城表（沒有城表用開局補的城），關著看字串城主 */
    private _eraCitiesNow(world: RivalWorld): Readonly<Record<string, WorldCity>> {
        const seat = this.playerHallMapSeat;
        return worldTableOn()
            ? citiesOrBackfill(this._worldSave, seat, world.nations)
            : Object.fromEntries(Object.entries(this._cityOwnerCode ?? startCityOwners(seat)).map(([id, ownerId]) => [id, { ownerId, garrison: 0 }]));
    }

    /** 城主表快照（城 id → 城主，依 id 排序）：比對重排前後城主表有沒有動 */
    private _ownerSnapshot(world: RivalWorld): string {
        return JSON.stringify(Object.entries(this._eraCitiesNow(world)).map(([id, c]) => [id, c.ownerId]).sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)));
    }

    /**
     * 天下大亂重排前，玩家占的每一座城（城主＋守軍）。大地圖開著看城表（沒有城表用開局補的城），
     * 關著看字串城主（_cityOwnerCode）。玩家一座城都沒有回 null。
     */
    private _playerCitiesBeforeEra(world: RivalWorld): Record<string, WorldCity> | null {
        const cities = this._eraCitiesNow(world);
        const mine: Record<string, WorldCity> = {};
        for (const [id, city] of Object.entries(cities)) if (city.ownerId === PLAYER_LORD_ID) mine[id] = { ownerId: PLAYER_LORD_ID, garrison: city.garrison };
        return Object.keys(mine).length > 0 ? mine : null;
    }

    /**
     * 重排後寫回玩家重排前的城（城主＋守軍照舊）；其餘城維持重排結果。kept 為 null（沒有玩家城）就一行都不動。
     * 大地圖開著寫城表；關著寫字串城主，只把這些城改回玩家。
     */
    private _restorePlayerCities(kept: Record<string, WorldCity> | null): void {
        if (!kept) return;
        const seat = this.playerHallMapSeat;
        if (worldTableOn()) {
            const base = this._worldSave.worldCities && Object.keys(this._worldSave.worldCities).length > 0
                ? this._worldSave.worldCities : backfillWorldCities(seat, this._rivals.nations);
            const cities = this._rivalizeExtraPlayerCities(base, kept);
            this._worldSave = { ...this._worldSave, worldCities: cities };
            setSavedWorldCities(cities);
            this._rivals = syncWorldTerritories(this._withRivalOfficers(this._rivals), this._worldSave, seat);
            return;
        }
        const base = this._cityOwnerCode ?? startCityOwners(seat);
        const owned = this._rivalizeExtraPlayerCities(Object.fromEntries(Object.entries(base).map(([id, ownerId]) => [id, { ownerId, garrison: 0 }])), kept);
        this._cityOwnerCode = Object.fromEntries(Object.entries(owned).map(([id, c]) => [id, c.ownerId]));
    }

    /**
     * 重排後玩家的城數不增：重排前不是玩家的城（開局補城會把它給玩家）一律歸諸侯，歸城最多的那家（同數取先出現的）。
     * 玩家城以 kept 為準。
     */
    private _rivalizeExtraPlayerCities(cities: Readonly<Record<string, WorldCity>>, kept: Readonly<Record<string, WorldCity>>): Record<string, WorldCity> {
        const out: Record<string, WorldCity> = { ...cities, ...kept };
        const held = new Map<string, number>();
        for (const city of Object.values(out)) if (city.ownerId && city.ownerId !== PLAYER_LORD_ID) held.set(city.ownerId, (held.get(city.ownerId) ?? 0) + 1);
        const heir = Array.from(held.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? this._rivals.nations[0]?.id;
        if (heir === undefined) return out;
        for (const id of Object.keys(out)) {
            if (out[id].ownerId === PLAYER_LORD_ID && !(id in kept)) out[id] = { ownerId: heir, garrison: out[id].garrison };
        }
        return out;
    }

    /** 天下大亂門檻已連續達標幾季（不存檔，讀檔與新局歸零） */
    private _eraStreak = 0;

    private _resetWorldTruth(): void {
        this._worldSave = clearedWorldSave(this._worldSave);
        this._cityOwnerCode = null;
        this._lordWorldEvents = [];
        setSavedWorldCities(null);
    }

    private _lordWorldEvents: readonly LordWorldEvent[] = [];
    /** 本季換季丟城而作廢的待命盟軍（只給季報說明一句；不存檔，每次諸侯 tick 重算） */
    private _allyDroppedNotice: { nationId: string; generalName: string } | null = null;

    /** 丟城作廢待命盟軍的說明（季報用）；沒有回 null */
    public peekAllyDroppedNotice(): { nationId: string; generalName: string } | null {
        return this._allyDroppedNotice;
    }

    /** 最近一次換季諸侯之間真的發生的事（只讀、不存檔；讀檔後是空的）。季號＝換季後的 totalSeasonsElapsed */
    public peekLordWorldEvents(): readonly LordWorldEvent[] {
        return worldTableOn() ? this._lordWorldEvents : [];
    }

    /** 看過結局沒（存在 player.save.unificationSeen） */
    private _unificationSeen = false;

    /** 天下歸一且這次還沒看過結局時回要列的內容，否則 null */
    public pendingUnification(): UnificationSummary | null {
        // 天下表關著時判不出來，不改旗標（不然下次存檔就把「看過」洗掉）
        if (!worldTableOn()) return null;
        if (!isUnified(this._worldSave.worldCities)) {
            this._unificationSeen = false;
            return null;
        }
        if (this._unificationSeen) return null;
        return unificationSummary({
            seasonsElapsed: this._clock.state.totalSeasonsElapsed, roster: this._roster.getAll(),
            wars: this._worldSave.worldWars ?? [], journal: this._journal.entries,
        });
    }

    /** 玩家關掉結局頁後呼叫：記下並自動存檔 */
    public async markUnificationSeen(): Promise<void> {
        if (this._unificationSeen) return;
        this._unificationSeen = true;
        if (this._autoSave && this._save) await this.save();
    }

    /** 全部戰事紀錄（天下圖查本季換手的城）；只讀 */
    public peekLordWorldWars(): readonly WorldWar[] {
        return worldTableOn() ? this._worldSave.worldWars ?? [] : [];
    }

    /** 正在攻打玩家城的諸侯（含幫忙攻打的盟軍）與城；只讀，戰事收掉就沒有 */
    public peekPlayerBesiegers(): { cityId: string; nationId: string }[] {
        const cities = this._worldSave.worldCities ?? {};
        return this.peekLordWorldWars()
            .filter((w) => w.outcome === undefined && w.defenderId === PLAYER_LORD_ID && cities[w.cityId]?.ownerId === PLAYER_LORD_ID)
            .flatMap((w) => [w.attackerId, ...w.allies.filter((a) => a.side === 'attacker').map((a) => a.lordId)].map((nationId) => ({ cityId: w.cityId, nationId })));
    }

    /** 戰事紀錄（戰報查各回合折損用）；只讀 */
    public peekLordWorldWar(warId: string): WorldWar | undefined {
        return worldTableOn() ? this._worldSave.worldWars?.find((w) => w.warId === warId) : undefined;
    }

    /**
     * 諸侯打玩家城的戰果：改城主與兵力，事件排進和換季同一個佇列；存檔由呼叫端接著做。
     * 目前諸侯還不會打玩家，這是給守城戰場接的入口。查無此戰事回空陣列。
     */
    public recordLordWorldDefense(warId: string, playerWon: boolean, attackerLoss: number, defenderLoss = 0, keepCity = false): readonly LordWorldEvent[] {
        if (!worldTableOn()) return [];
        const before = this._rivals;
        const out = defendForPlayer(before, this._worldSave, this.playerHallMapSeat, this._clock.state.totalSeasonsElapsed, warId, playerWon, attackerLoss, defenderLoss, keepCity);
        if (out.events.length === 0) return out.events;
        this._rivals = out.world;
        this._worldSave = out.saved;
        setSavedWorldCities(out.saved.worldCities ?? null);
        this._announceLordFalls(before, out.world);
        this._lordWorldEvents = [...this._lordWorldEvents, ...out.events];
        this._releaseStaleHomeWars();
        return out.events;
    }

    /** 諸侯打到玩家城、還沒打的守城戰；大地圖總開關關著或沒有戰事回 null。敵將＝該勢力現任君主。skipped＝玩家先不理的戰事代號 */
    public pendingLordDefense(skipped?: ReadonlySet<string>): { warId: string; cityId: string; nationId: string; nationName: string; generalId: string } | null {
        if (!worldTableOn()) return null;
        // 真機驗收入口（只有預覽模式有效）：?worldTableOn=1&qaLordWar=1
        if (/[?&]qaLordWar=1(&|$)/.test(previewSearch())) {
            const cities = this._worldSave.worldCities ?? backfillWorldCities(this.playerHallMapSeat, this._rivals.nations);
            const seeded = withQaLordWar(this._worldSave, cities, homeCityId(this.playerHallMapSeat), this._clock.state.totalSeasonsElapsed);
            if (seeded !== this._worldSave) this.beginHomeWar('wei'); // 新塞的戰事等同宣戰
            this._worldSave = seeded;
        }
        const war = pendingPlayerDefense(this._worldSave.worldWars ?? [], this._worldSave.worldCities ?? {}, skipped);
        if (!war) return null;
        const def = nationDef(war.attackerId);
        const generalId = this._rivalRulerIds[war.attackerId] ?? def?.leaderId;
        return generalId ? { warId: war.warId, cityId: war.cityId, nationId: war.attackerId, nationName: def?.name ?? war.attackerId, generalId } : null;
    }

    /** 守城戰打完：真實戰果交給天下戰事（輸了保城），輸了扣軍糧。戰事已不在（收兵了）回 null，什麼都不扣 */
    private _settleLordDefense(battle: LordWarBattle | undefined, result: BattleResult, lostTroops: number): LordDefenseResult | null {
        if (!battle || (result !== 'player-win' && result !== 'enemy-win')) return null;
        const won = result === 'player-win';
        const war = this.peekLordWorldWar(battle.warId);
        if (!war) return null;
        const attackerTotal = war.attackerTroops + war.allies.reduce((n, a) => n + a.troops, 0);
        const attackerLoss = Math.round(attackerTotal * Math.max(0, Math.min(1, battle.enemyLossRatio)));
        if (this.recordLordWorldDefense(battle.warId, won, attackerLoss, lostTroops, true).length === 0) return null;
        const foodLost = won ? 0 : lordDefenseFoodLoss(this._military.food, battle.foodLossRatio, battle.foodLossMax);
        if (foodLost > 0) this._military = { ...this._military, food: this._military.food - foodLost };
        // 日誌一行：沿用結算畫面的守城句（軍糧數字＝實際扣的）
        this._pushWorldEvents([{ season: this._clock.state.totalSeasonsElapsed, kind: won ? 'victory' : 'defeat', source: 'ai', nationId: war.attackerId, message: lordDefenseLines({ won, foodLost })[0] ?? '', playerWon: won }]);
        return { won, foodLost };
    }

    /** 諸侯彼此的一季（大地圖總開關打開才跑）；結果和季序寫進同一份快照 */
    /** 諸侯坐大的掛勾；沒開就不給 */
    private _rivalSurge(): ((state: WorldState) => RivalSurge) | undefined {
        return rivalGrowthFlagged() ? (state) => applyRivalSurge(state, this.clanUuid) : undefined;
    }

    /** 放著不應戰會丟城；丟城開關沒開就不給 */
    private _siegeLoss(): ((war: WorldWar, state: WorldState) => boolean) | undefined {
        return siegeCityFallOn() ? siegeLossRule(homeCityId(this.playerHallMapSeat)) : undefined;
    }

    /** 本季的天下大事（?rivalGrowth=1；不存檔） */
    public peekHegemonNews(): HegemonNewsData { return this._hegemonNews; }

    private _hegemonNews: HegemonNewsData = NO_HEGEMON_NEWS;

    /** 正在圍玩家城、沒人守就會丟的仗（丟城開關開著才有；只讀） */
    public peekPlayerSieges(): PlayerSiege[] {
        if (!siegeCityFallOn() || !worldTableOn()) return [];
        const cities = this._worldSave.worldCities ?? {};
        const home = homeCityId(this.playerHallMapSeat);
        const elapsed = this._clock.state.totalSeasonsElapsed;
        return (this._worldSave.worldWars ?? []).filter((w) => cityCanFall(w, cities, home))
            .map((w) => ({ cityId: w.cityId, nationId: w.attackerId, seasonsLeft: seasonsUntilFall(w, elapsed, MAX_WAR_SEASONS) }));
    }

    /** 由存檔推：最近一季內丟掉、現在還沒奪回的城（大廳補彈用；看過沒由本機記，不存檔） */
    public peekSavedCitiesLost(): SavedCityLoss[] {
        if (!siegeCityFallOn()) return [];
        return citiesLostInSave(this._worldSave.worldWars ?? [], this._worldSave.worldCities ?? {}, this._clock.state.totalSeasonsElapsed);
    }

    /** 最近一次換季丟掉、現在還沒奪回的城（不存檔） */
    public peekCitiesLost(): CityLost[] {
        if (!siegeCityFallOn()) return [];
        return this.peekLordWorldEvents()
            .filter((e) => e.kind === 'cityCaptured' && e.targetLordId === PLAYER_LORD_ID && !!e.cityId && this._worldSave.worldCities?.[e.cityId!]?.ownerId === e.lordId)
            .map((e) => ({ cityId: e.cityId!, nationId: e.lordId }));
    }

    private _tickWorldLords(world: RivalWorld, holdBack?: { lords: ReadonlySet<string>; held: Set<string> }): RivalWorld {
        const warsBefore = this._worldSave.worldWars ?? [];
        const citiesBefore = this._worldSave.worldCities;
        const out = runWorldLordSeason(world, this._worldSave, this.playerHallMapSeat, this._clock.state.totalSeasonsElapsed, this.clanUuid, holdBack, this._rivalSurge(), this._siegeLoss(), rivalGrowthFlagged());
        // 盟友被別國找去助攻玩家的，也撤掉
        this._worldSave = endWarsWithAllies(out.saved, out.world.nations, this._clock.state.totalSeasonsElapsed);
        setSavedWorldCities(out.saved.worldCities ?? null);
        // 日誌一行：本季新來攻玩家城的諸侯
        this._pushWorldEvents(newLordAttackLogInputs(this._clock.state.totalSeasonsElapsed, warsBefore, out.saved.worldWars ?? [], (id) => nationDef(id)?.name ?? id));
        this._announceLordFalls(world, out.world);
        this._lordWorldEvents = out.events;
        // 丟了城：待命盟軍當下作廢（不寫冷卻、不寫次數）；說明留給季報
        this._allyDroppedNotice = null;
        if (out.events.some((e) => e.kind === 'cityCaptured' && e.targetLordId === PLAYER_LORD_ID) && this._pendingAlly) {
            this._allyDroppedNotice = { nationId: this._pendingAlly.nationId, generalName: this._pendingAlly.generalName };
            this._pendingAlly = null;
        }
        if (rivalGrowthFlagged() && citiesBefore) {
            this._hegemonNews = hegemonNews(citiesBefore, out.saved.worldCities ?? {}, out.events, geo, PLAYER_LORD_ID, RIVAL_GROWTH_TUNING.newsThresholds);
            if (out.antiHegemonId) this._hegemonNews = { ...this._hegemonNews, alliance: out.antiHegemonId };
        }
        // 丟了城：大廳快取的城主表作廢，城旗、城數、收益立刻照新主人算
        if (out.events.some((e) => e.kind === 'cityCaptured' && e.targetLordId === PLAYER_LORD_ID)) publishWorldTable(null);
        // 母國牽掛（Q-SP2）：諸侯向玩家宣戰當下處置配偶；戰事結束由 _releaseStaleHomeWars 解除
        for (const e of out.events) if (e.kind === 'warDeclared' && e.targetLordId === PLAYER_LORD_ID) this.beginHomeWar(e.lordId);
        return out.world;
    }

    private _offlineBattleSnapshots: OfflineBattleSnapshot[] = [];
    /** 離線互動紀錄 key（PROG-2-1193） */
    private _offlineInteractionLog: string[] = [];
    private _tournament: TournamentState | null = null;

    /** 名將挑戰賽：首次存取時開季，過季自動結算 rollover（PROG-2-1190，doc_spec_0007 §F） */
    private _tournamentAt(nowMs: number): TournamentState {
        this._tournament = rolloverTournament(this._tournament ?? createTournamentState(nowMs), nowMs);
        return this._tournament;
    }

    /** 月度場景賽歷史（PROG-2-1754）：同月只留最高分，不計入主賽積分 */
    public get monthlyScenarioHistory(): MonthlyScenarioHistoryEntry[] {
        return (this._tournament?.monthlyHistory ?? []).map((h) => ({ ...h }));
    }

    /** 打一場當月場景賽：名冊存活武將排除不合格者後取前 3；成功才寫回歷史 */
    public playMonthlyScenario(nowMs: number): MonthlyScenarioPlayResult {
        const state = this._tournamentAt(nowMs);
        const generals = this._roster.getAll().filter((g) => g.status !== 'dead');
        const result = playMonthlyScenario(state.monthlyHistory ?? [], generals, nowMs);
        if (result.ok) this._tournament = { ...state, monthlyHistory: result.history };
        return result;
    }

    /** 出戰陣容：名冊存活武將戰力前 3（與敵襲迎戰同一套戰力） */
    private _tournamentEntrants(): TournamentEntrant[] {
        return this._roster.getAll()
            .filter((g) => g.status !== 'dead')
            .map((general) => percentView(general))
            .map((g) => ({ id: g.id, power: generalPower({ name: g.name, str: g.str ?? 0, int: g.int ?? 0, lea: g.lea ?? 0 }) }))
            .sort((a, b) => b.power - a.power)
            .slice(0, 3);
    }

    public tournamentStatus(nowMs: number): TournamentStatus {
        return tournamentStatus(this._tournamentAt(nowMs), nowMs);
    }

    public get tournamentHistory(): TournamentSeasonHistory[] {
        return (this._tournament?.history ?? []).map((h) => ({ ...h }));
    }

    /** 待領賽季獎勵（PROG-2-1194） */
    public pendingTournamentRewards(nowMs: number): TournamentSeasonReward[] {
        return pendingTournamentRewards(this._tournamentAt(nowMs));
    }

    /** 領取賽季獎勵：每季黃金交給 grant 入帳；不自動存檔 */
    public claimTournamentRewards(nowMs: number, grant: (gold: number) => void): TournamentSeasonReward[] {
        const claimed = claimTournamentRewards(this._tournamentAt(nowMs));
        if (claimed.rewards.length === 0) return [];
        this._tournament = claimed.state;
        for (const reward of claimed.rewards) grant(reward.gold);
        return claimed.rewards;
    }

    /** 插旗州與本季杯賽有交情時，陣容戰力加成（PROG-2-10095） */
    private _sandtableCupEntrants(nowMs: number): ReturnType<GameSession['_tournamentEntrants']> {
        const entrants = this._tournamentEntrants();
        if (!sandtableEffectTable()) return entrants;
        const cup = tournamentVenueOf(this._tournamentAt(nowMs).seasonIndex).cupName;
        const pct = sandtableBonus(this._sandtableMarkerTerritories, undefined, cup).tournament_power_pct;
        return pct ? entrants.map((e) => ({ ...e, power: e.power * (1 + pct / 100) })) : entrants;
    }

    /** 報名／重登錄：凍結目前陣容為鏡像快照（培育期每日 1 次、競賽期整季可替換 1 次）；不自動存檔 */
    public registerTournament(nowMs: number): { ok: boolean; reason?: TournamentRegisterReason } {
        const result = registerTournamentTeam(this._tournamentAt(nowMs), this._sandtableCupEntrants(nowMs), nowMs);
        if ('reason' in result) return { ok: false, reason: result.reason };
        this._tournament = result.state;
        return { ok: true };
    }

    /** 參戰一次（五戰三勝）；免費次數用完時由 payExtra 決定是否付費；不自動存檔 */
    public playTournament(nowMs: number, payExtra?: (cost: number) => boolean): { ok: boolean; reason?: TournamentEntryReason; result?: TournamentSeriesResult } {
        const played = playTournamentSeries(this._tournamentAt(nowMs), this._tournamentEntrants(), nowMs, this._random, payExtra);
        if ('reason' in played) return { ok: false, reason: played.reason };
        this._tournament = played.state;
        return { ok: true, result: played.result };
    }

    /** 許願池（PROG-2-1198）；從未許願為 null */
    private _wishPool: WishPoolState | null = null;

    /** 許願池狀態（深拷貝） */
    public get wishPool(): WishPoolState {
        return JSON.parse(JSON.stringify(this._wishPool ?? createWishPoolState())) as WishPoolState;
    }

    /** 許願：本巡與同時進行上限內才成立；不自動存檔 */
    public startWish(itemId: string, nowMs: number): { ok: boolean; reason?: WishStartReason; wish?: ActiveWish } {
        const result = startWish(this._wishPool ?? createWishPoolState(), itemId, nowMs);
        if ('reason' in result) return { ok: false, reason: result.reason };
        this._wishPool = result.state;
        return { ok: true, wish: { ...result.wish } };
    }

    /** 使用加速卡（背包扣卡，只扣實際需要的張數）；回傳用掉幾張；不自動存檔 */
    public speedUpWish(wishId: string, cards: number, nowMs: number): number {
        if (!this._wishPool) return 0;
        const used = Math.min(speedCardsNeeded(this._wishPool, wishId, cards, nowMs), itemCount(this._inventory, ITEM_WISH_SPEED_CARD));
        const inventory = used > 0 ? consumeItem(this._inventory, ITEM_WISH_SPEED_CARD, used) : null;
        if (!inventory) return 0;
        this._setInventory(inventory);
        this._wishPool = applySpeedCards(this._wishPool, wishId, used);
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        return used;
    }

    /** 領取所有已實現的許願並入背包；不自動存檔 */
    public claimWishes(nowMs: number): ActiveWish[] {
        if (!this._wishPool) return [];
        const result = claimReadyWishes(this._wishPool, nowMs);
        if (result.claimed.length === 0) return [];
        this._wishPool = result.state;
        const beforeWish = this._inventory;
        for (const wish of result.claimed) this._setInventory(addItem(this._inventory, wish.itemId, wish.amount));
        this._recordGain(beforeWish, 'EVENT');
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        return result.claimed.map((w) => ({ ...w }));
    }

    /** 離線戰鬥快照（複本，JRN-05） */
    public get offlineBattleSnapshots(): OfflineBattleSnapshot[] {
        return this._offlineBattleSnapshots.map((s) => ({ ...s }));
    }

    /** 敵襲自動迎戰：留 AUTO_RESOLVE 快照並寫 BATTLE 日誌，日誌以 snapshotRef 指向快照（§F-4，PROG-2-1184） */
    private _recordOfflineBattle(squad: readonly unknown[], nationId: string, battle: AutoBattleResult, order: number): void {
        const clock = this._clock.state;
        this.recordAutoResolveBattle({
            battleType: 'AUTO_RESOLVE',
            seed: `${clock.currentYear}-${clock.currentSeason}-${order}`,
            lineup: squad,
            tileState: { nationId },
            tactics: [],
            win: battle.win,
            playerStrength: battle.playerStrength,
            enemyStrength: battle.enemyStrength,
        }, offlineRaidJournal(battle.win, (squad[0] as { name?: string } | undefined)?.name), []);
    }

    /** 外交出征結算：留 AUTO_RESOLVE 快照並寫 BATTLE 日誌（§F-4，PROG-2-1189）；不自動存檔，由出征後的 setRivals 帶走 */
    public recordRivalCampaign(squad: readonly unknown[], nationId: string, battle: AutoBattleResult): OfflineBattleSnapshot {
        const clock = this._clock.state;
        this.endHomeWar(nationId);
        this._rumorAftermath.delete(nationId); // 假消息只影響一場
        // 出征結算在呼叫端 setRivals 之前呼叫，這裡的 _rivals 仍是出征前狀態，攻城判定取目標國出征前領地（PROG-2-10480）
        const targetTerritories = this.rivals.nations.find((n) => n.id === nationId)?.territories ?? 0;
        const cityId = this._captureCity(nationId, battle);
        if (battle.territoryGained && this.pendingUnification()) this._emit(GAME_SESSION_EVENTS.Unified, {});
        this._pushWorldEvents(battleWorldEvents({ season: clock.totalSeasonsElapsed, source: 'player', nationId, nationName: nationDef(nationId)?.name ?? nationId, battle, targetTerritories }));
        const rule = battle.win ? CAMPAIGN_BATTLE_JOURNAL.win : CAMPAIGN_BATTLE_JOURNAL.lose;
        return this.recordAutoResolveBattle({
            battleType: 'AUTO_RESOLVE',
            seed: `${clock.currentYear}-${clock.currentSeason}-C${nationId}`,
            lineup: squad,
            tileState: cityId === undefined ? { nationId } : { nationId, cityId },
            tactics: [],
            win: battle.win,
            playerStrength: battle.playerStrength,
            enemyStrength: battle.enemyStrength,
        }, { priority: rule.priority, summary: rule.summary.replace('{Nation}', nationDef(nationId)?.name ?? nationId) }, []);
    }

    /**
     * 自動解決的戰果：快照接到同一條鏈尾，再寫一筆 BATTLE 日誌以 snapshotRef 指向快照（§F-4）。
     * 季度敵襲與戰場「自動」鈕（PROG-2-1185）共用；不自動存檔，由呼叫端的既有存檔帶走。
     */
    public recordAutoResolveBattle(input: Readonly<OfflineBattleInput>, journal: Readonly<OfflineBattleJournal>, relatedGeneralUids: readonly string[]): OfflineBattleSnapshot {
        const id = nextOfflineBattleSnapshotId(this._offlineBattleSnapshots);
        const appended = appendOfflineBattleSnapshot(this._offlineBattleSnapshots, id, input);
        this._offlineBattleSnapshots = appended.snapshots;
        this.recordJournal({
            entryId: `OFFLINE_BATTLE-${this._journal.entries.length + 1}`,
            timestamp: seasonJournalTimestamp(this._clock.state),
            category: 'BATTLE',
            relatedGeneralUids: Array.from(relatedGeneralUids),
            priority: journal.priority,
            summary: journal.summary,
            ...(journal.summaryKey !== undefined ? { summaryKey: journal.summaryKey } : {}),
            ...(journal.summaryArgs !== undefined ? { summaryArgs: [...journal.summaryArgs] } : {}),
            snapshotRef: appended.snapshot.snapshotId,
        });
        return { ...appended.snapshot };
    }

    public get domesticLog(): Readonly<DomesticSeasonLog> {
        return { ...this._domesticLog };
    }

    /** 本季生效中的治理事件；過季的事件不算 */
    public get activeGovernanceEvent(): ActiveGovernanceEvent | null {
        const event = this._governanceEvent;
        const season = this._clock.state.totalSeasonsElapsed;
        // 批准預修水利的那一季免受天災（PROG-2-2201）
        if (this._seasonPersonality.season === season && this._seasonPersonality.disasterImmune) return null;
        return event && event.season === season ? event : null;
    }

    /** 內政任務本季的產出倍率（治理事件 × 治理效率道具） */
    public domesticOutputMultiplier(taskId: string): number {
        const season = this._clock.state.totalSeasonsElapsed;
        const event = this.activeGovernanceEvent;
        return governanceOutputMultiplier(event, taskId, season)
            * governanceBoostMultiplier(this._governanceBoosts, taskId, season)
            * seasonEventFarmMultiplier(this._seasonPersonality, taskId, season);
    }

    /** 本季還沒回應的第一起武將性格事件；沒有時為 null（PROG-2-2201） */
    public get pendingSeasonEvent(): SeasonEventInstance | null {
        const state = this._seasonPersonality;
        return state.season === this._clock.state.totalSeasonsElapsed && state.pending.length > 0 ? { ...state.pending[0] } : null;
    }

    /**
     * 回應本季第一起性格事件（0 = 第一個選項，1 = 第二個）。付不起時拒絕且不變動任何資源。
     * 黃金走傳入的錢包（LocalGachaService），糧草、名聲、忠誠、武力在 session 內結算；成功時自動存檔。
     */
    public async resolveSeasonEvent(
        optionIndex: 0 | 1, wallet: { gold: () => number; spendGold: (amount: number) => boolean },
    ): Promise<{ ok: true; line: string } | { ok: false; reason: 'none' | 'shortfall'; resource?: string }> {
        const instance = this.pendingSeasonEvent;
        const def = instance ? seasonEventDef(instance.eventId) : undefined;
        if (!instance || !def) return { ok: false, reason: 'none' };
        const option = def.options[optionIndex];
        const effect = option.effect;
        const missing = seasonEventShortfall(effect, { gold: wallet.gold(), food: this._military.food });
        if (missing) return { ok: false, reason: 'shortfall', resource: missing };
        if ((effect.costGold ?? 0) > 0 && !wallet.spendGold(effect.costGold ?? 0)) return { ok: false, reason: 'shortfall', resource: '黃金' };
        if (effect.costFood) this._military = { ...this._military, food: this._military.food - effect.costFood };
        if (effect.fame) this._fame = Math.min(BASE_RESOURCE_CAPS.fame, this._fame + effect.fame);
        const general = this._roster.getAll().find((g) => g.id === instance.generalId);
        if (general && effect.loyalty) {
            const isGacha = this._tallyLoyalty[general.id]?.isGachaHero === true || general.loyaltyState?.sourceType === 'Gacha';
            if (!isGacha) {
                const current = this._tallyLoyalty[general.id] ?? createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, false);
                this._tallyLoyalty = { ...this._tallyLoyalty, [general.id]: { ...current, loyalty: Math.min(SEASON_PERSONALITY_TUNING.loyaltyMax, current.loyalty + effect.loyalty) } };
            }
        }
        if (general && effect.strExp) {
            // 加成以百分制計；大數值層由 addPercentBonus 換算後寫回（不會把原值改小）
            // 增量以戰鬥值起算（寫回的是實力層），不讓天生資質墊高的戰場外數值吃掉戰場成長
            const percent = battleStatOf(general, 'str') ?? 0;
            const gain = strAfterExp(percent, effect.strExp) - percent;
            if (gain > 0) this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === general.id ? addPercentBonus(g, 'str', gain, SEASON_PERSONALITY_TUNING.strCap) : g)));
        }
        const state = this._seasonPersonality;
        this._seasonPersonality = {
            ...state,
            pending: state.pending.slice(1),
            farmMultiplier: state.farmMultiplier * (effect.farmMultiplier ?? 1),
            disasterImmune: state.disasterImmune || effect.disasterImmune === true,
        };
        if (this._autoSave && this._save) await this.save();
        return { ok: true, line: `${def.title}・${instance.generalName}：${option.label}，${option.note}` };
    }

    /** 隊首仍有效的代際里程碑（陣亡、離隊、已抓過周的自動略過）；沒有時為 null（PROG-2-2204） */
    public get pendingLineageMilestone(): (LineageMilestone & { generalName: string }) | null {
        const roster = this._roster.getAll() as unknown as LineageGeneral[];
        const valid = this._lineageQueue.filter((m) => isMilestoneValid(m, roster));
        if (valid.length !== this._lineageQueue.length) this._lineageQueue = valid;
        const head = valid[0];
        if (!head) return null;
        const general = roster.find((g) => g.id === head.generalId);
        return { ...head, generalName: general?.name ?? head.generalId };
    }

    /** 第二代因子回饋彈窗是否已看過（PROG-2-11578） */
    public isFactorFeedbackShown(generalId: string): boolean {
        return this._factorFeedbackShownIds.includes(generalId);
    }

    /** 記下第二代因子回饋彈窗已看過；隨存檔，自動存檔開著時立即落盤 */
    public async markFactorFeedbackShown(generalId: string): Promise<void> {
        if (this._factorFeedbackShownIds.includes(generalId)) return;
        this._factorFeedbackShownIds = [...this._factorFeedbackShownIds, generalId];
        if (this._autoSave && this._save) await this.save();
    }

    /** 抓周三選一：隊首須為抓周；兩項屬性 ×1.1 寫回名冊並移出隊列，自動存檔 */
    public async chooseGrasp(itemId: GraspItemId): Promise<{ ok: true; line: string } | { ok: false; reason: 'none' }> {
        const head = this.pendingLineageMilestone;
        const def = graspItemDef(itemId);
        if (!head || head.kind !== 'grasp' || !def) return { ok: false, reason: 'none' };
        const general = this._roster.getAll().find((g) => g.id === head.generalId);
        const updated = general ? applyGraspChoice(general as unknown as LineageGeneral, itemId) : null;
        if (!general || !updated) return { ok: false, reason: 'none' };
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === general.id ? (updated as unknown as GeneralConfig) : g)));
        this._lineageQueue = this._lineageQueue.filter((m) => !(m.kind === 'grasp' && m.generalId === general.id));
        this._rollOathGiftFor(general.id, 'zhouzhua');
        if (this._autoSave && this._save) await this.save();
        return { ok: true, line: `${general.name}${def.label}，志在${def.aspiration}：${def.note}` };
    }

    /** 關掉隊首的及冠通知（送入學府或稍後）；回傳該子嗣 id */
    public async dismissComingOfAge(): Promise<string | null> {
        const head = this.pendingLineageMilestone;
        if (!head || head.kind !== 'coming-of-age') return null;
        this._lineageQueue = this._lineageQueue.slice(1);
        if (this._autoSave && this._save) await this.save();
        return head.generalId;
    }

    private _synthesizeChronicle(season: number): SeasonChronicleState {
        const random = this._chronicleRandom ?? remarkRandomOf(`chronicle|${season}|${this._seeded.snapshot().state}`);
        return synthesizeSeasonChronicle({ season, nations: this.rivals.nations, generals: this._roster.getAll() }, random, this._streetEncounterOn());
    }

    /** 本季三國季報（PROG-2-2203）；season 為 -1 表示還沒有；奇遇開關關閉時不含奇遇（存檔仍保留） */
    public get seasonChronicle(): SeasonChronicleState {
        return visibleSeasonChronicle(this._seasonChronicle, this._streetEncounterOn(), this._roster.getAll());
    }

    /** 季報歷史卷軸（複本，新的在前；PROG-2-2206）；奇遇開關關閉時不含奇遇 */
    public get chronicleArchive(): SeasonChronicleState[] {
        return this._chronicleArchive.map((entry) => visibleSeasonChronicle(entry, this._streetEncounterOn(), this._roster.getAll()));
    }

    /** 最近一次登入是不是換日後第一次 */
    public get loginStartedNewDay(): boolean {
        return this._loginStartedNewDay;
    }

    /** 本季季報還沒打開過（大廳紅點） */
    public get seasonChronicleUnread(): boolean {
        return this._seasonChronicle.season === this._clock.state.totalSeasonsElapsed && this._seasonChronicle.season >= 0 && !this._seasonChronicle.read;
    }

    /** 依時機判斷要不要自動彈出季報；戰後回大廳一律 false（規格 §三-2） */
    public chronicleShouldOpen(trigger: ChronicleTrigger): boolean {
        return chronicleShouldOpen(this.seasonChronicle, this._clock.state.totalSeasonsElapsed, trigger);
    }

    /** 季報打開過一次即已讀，紅點熄滅；有變動才存檔 */
    public async markSeasonChronicleRead(): Promise<void> {
        if (this._seasonChronicle.read) return;
        this._seasonChronicle = { ...copySeasonChronicle(this._seasonChronicle), read: true };
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 市井奇遇抉擇（0 = 積極行動，1 = 放棄）；當季只能一次，付不起時拒絕且不變動資源。
     * 黃金走傳入的錢包，糧草、木材、名聲與名冊在 session 內結算；成功時自動存檔。
     */
    public async resolveCityEncounter(
        optionIndex: 0 | 1, wallet: { gold: () => number; spendGold: (amount: number) => boolean },
    ): Promise<{ ok: true; line: string } | { ok: false; reason: 'none' | 'shortfall' | 'no-target'; resource?: string }> {
        const state = this.seasonChronicle;
        const def = cityEncounterDef(state.encounterId);
        if (!def || state.season !== this._clock.state.totalSeasonsElapsed || state.encounterChoice !== null) return { ok: false, reason: 'none' };
        const option = def.options[optionIndex];
        const effect = option.effect;
        const roster = this._roster.getAll();
        const leadId = roster.some((g) => g.id === this._leadGeneralId && g.status !== 'dead')
            ? this._leadGeneralId
            : roster.find((g) => g.status !== 'dead')?.id ?? null;
        if (cityEncounterNeedsLead(effect) && !leadId) return { ok: false, reason: 'no-target' };
        const missing = cityEncounterShortfall(effect, { gold: wallet.gold(), food: this._military.food, wood: itemCount(this._inventory, ITEM_WOOD) });
        if (missing) return { ok: false, reason: 'shortfall', resource: missing };
        if ((effect.costGold ?? 0) > 0 && !wallet.spendGold(effect.costGold ?? 0)) return { ok: false, reason: 'shortfall', resource: '黃金' };
        if (effect.costFood) this._military = { ...this._military, food: this._military.food - effect.costFood };
        if (effect.costWood) {
            this._setInventory(consumeItem(this._inventory, ITEM_WOOD, effect.costWood) ?? this._inventory);
            this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        }
        if (effect.fame) this._fame = Math.min(BASE_RESOURCE_CAPS.fame, this._fame + effect.fame);
        if (effect.leadCavalryGrades || effect.leadStr || effect.maxVitality || effect.elderLifespan) {
            this._roster.replaceAll(applyEncounterToRoster(roster, leadId, effect, (g) => g.maxVitality ?? g.vitality ?? baseVitalityMaxOf(g.gender)));
        }
        // state 是濾過的顯示版，寫回要用存檔原文
        this._seasonChronicle = { ...copySeasonChronicle(this._seasonChronicle), encounterChoice: optionIndex, read: true };
        if (this._autoSave && this._save) await this.save();
        const leadName = leadId ? roster.find((g) => g.id === leadId)?.name ?? leadId : '';
        const target = cityEncounterNeedsLead(effect) && leadName ? `（${leadName}）` : '';
        return { ok: true, line: `${def.title}：${option.label}，${option.note}${target}` };
    }

    /** 使用治理效率道具（GOV-14）：本季該任務產出提升；同任務同季不重複，被拒絕時不扣道具 */
    public async useGovernanceEfficiencyItem(itemId: string): Promise<{ ok: true } | { ok: false; reason: GovernanceBoostRejectReason | 'no-item' }> {
        const plan = planGovernanceBoost(this._governanceBoosts, itemId, this._clock.state.totalSeasonsElapsed);
        if (!plan.ok) return plan;
        const inventory = consumeItem(this._inventory, itemId);
        if (!inventory) return { ok: false, reason: 'no-item' };
        this._setInventory(inventory);
        this._governanceBoosts = plan.boosts;
        if (this._autoSave && this._save) await this.save();
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        return { ok: true };
    }

    /** 本季治理事件的提示句；沒有事件回傳 null */
    public get governanceEventNotice(): string | null {
        const event = this.activeGovernanceEvent;
        return event ? governanceEventLine(event) : null;
    }

    /**
     * 選一項內政任務，依規格當下入帳：糧草、城市兵源寫進軍備，名聲寫進 fame，黃金交給 grantGold（沿用 LocalGachaService 錢包）。
     * 同季已選過則拒絕且不變動任何資源。成功時自動存檔（若有開啟）。
     * 該任務格有指派武將時，產出依武將屬性計算（領地治理系統 §F，PROG-2-1159）。
     */
    public async chooseDomesticTask(taskId: string, grantGold: (amount: number) => void = () => {}): Promise<DomesticTaskResult> {
        const season = this._clock.state.totalSeasonsElapsed;
        const result = runDomesticTask(
            { food: this._military.food, gold: 0, fame: this._fame, cityTroops: this._military.cityTroops },
            this._domesticLog,
            season,
            taskId,
            { food: this._military.foodCap, gold: Infinity, fame: BASE_RESOURCE_CAPS.fame, cityTroops: this._military.cityTroopsCap },
            this.domesticGovernorStats(taskId),
            this.magistrateGoldBonus,
            this.domesticOutputMultiplier(taskId),
        );
        if (!result.ok) return result;
        this._military = { ...this._military, food: result.stock.food, cityTroops: result.stock.cityTroops };
        this._fame = result.stock.fame;
        this._domesticLog = result.log;
        this.reportYear1Goal({ type: 'domestic' });
        if (result.output?.resource === 'gold' && result.granted > 0) grantGold(result.granted);
        if (this._autoSave && this._save) await this.save();
        return result;
    }

    /**
     * 取出並清除「季末糧不足，下一場虎符打 8 折」的標記（兵種（虎符）系統 TRP-12）。
     * 只在戰場真正開局時呼叫一次；預覽出征編制不呼叫，避免吃掉折扣。
     * 暫定：標記只存在記憶體，讀檔後不保留（規格未定，之後若要保留再進存檔）。
     */
    public get tallyFoodDiscountArmed(): boolean {
        return this._tallyFoodDiscountArmed;
    }

    public restoreTallyFoodDiscount(armed: boolean): void {
        this._tallyFoodDiscountArmed = armed;
    }

    public consumeTallyFoodDiscount(): boolean {
        const armed = this._tallyFoodDiscountArmed;
        this._tallyFoodDiscountArmed = false;
        return armed;
    }

    public get military(): MilitaryReserve {
        return { ...this._military };
    }

    /** 錢莊府庫兌換（府庫黃金 ⇄ 府庫糧草，糧草即 military.food）：規則在 planBankExchange；成功才改數值，不寫檔，由呼叫端存檔。 */
    public exchangeTreasuryGoldFood(direction: BankExchangeDirection, amount: number, grainPerGold: number): BankExchangeResult {
        const economy = this._economy;
        if (!economy) return { ok: false, reason: 'no-treasury' };
        const plan = planBankExchange({
            direction, amount, gold: economy.treasury.gold, food: this._military.food, foodCap: this._military.foodCap, grainPerGold,
        });
        if (!plan.ok) return plan;
        this._economy = { ...economy, treasury: { ...economy.treasury, gold: plan.gold } };
        this._military = { ...this._military, food: plan.food };
        return plan;
    }

    /** 諸侯來訪互動的糧草增減（夾在 0～糧倉上限）；回傳調整後數值，不寫檔。 */
    public adjustFood(delta: number): number {
        if (!Number.isFinite(delta)) return this._military.food;
        const value = Math.max(0, Math.min(this._military.foodCap, this._military.food + Math.trunc(delta)));
        this._military = { ...this._military, food: value };
        return value;
    }

    /**
     * 測試工具 2.0（PROG-2-9858，只由偵錯宿主呼叫）：調整城市兵源或糧草，夾在 0～上限（上限是規則，讀檔會被夾回，所以不能超過）。
     * 回傳實際變動量與調整後數值；不寫檔，由呼叫端決定存檔時機。
     */
    public debugAdjustMilitary(field: 'food' | 'cityTroops', delta: number): { applied: number; value: number } {
        const cap = field === 'food' ? this._military.foodCap : this._military.cityTroopsCap;
        const before = this._military[field];
        const value = Math.max(0, Math.min(cap, before + Math.trunc(delta)));
        this._military = { ...this._military, [field]: value };
        return { applied: value - before, value };
    }

    /** 糧草入帳（grain.grant 的宿主端）：府庫軍糧加上 amount，夾在 0～糧草上限；超出部分不入帳也不折金。不寫檔，由呼叫端存檔。 */
    public creditMilitaryFood(amount: number): { applied: number; value: number } {
        const before = this._military.food;
        if (!Number.isFinite(amount)) return { applied: 0, value: before };
        const value = Math.max(0, Math.min(this._military.foodCap, before + Math.trunc(amount)));
        this._military = { ...this._military, food: value };
        return { applied: value - before, value };
    }

    /** 名聲入帳（出巡盲盒、派遣獎勵）：名聲的共用寫入點，夾在 0～名聲上限，回實際入帳量。不寫檔 */
    public creditFame(amount: number): number {
        const before = this._fame;
        if (!Number.isFinite(amount)) return 0;
        this._fame = Math.max(0, Math.min(BASE_RESOURCE_CAPS.fame, before + Math.trunc(amount)));
        return this._fame - before;
    }

    /** 城市兵源入帳（出巡盲盒）：夾在 0～兵源上限，回實際入帳量。不寫檔 */
    public creditCityTroops(amount: number): number {
        const before = this._military.cityTroops;
        if (!Number.isFinite(amount)) return 0;
        const value = Math.max(0, Math.min(this._military.cityTroopsCap, before + Math.trunc(amount)));
        this._military = { ...this._military, cityTroops: value };
        return value - before;
    }

    /** 官職經驗入帳（出巡盲盒）：照數量加，不套月卡加成（顯示與入帳一致）；可能晉升。負數不處理。不寫檔 */
    public creditOfficerExp(amount: number): number {
        const gain = Math.max(0, Math.floor(amount));
        if (gain === 0) return 0;
        const result = addOfficerExp(this._officerState, gain);
        this._officerState = result.state;
        this._recordSandtableUnlockReached();
        for (const tier of result.promotedTiers) this._seasonActivity.officerPromotions.push(rankTitleOf(tier));
        if (result.promotedTiers.length > 0) this._emit(GAME_SESSION_EVENTS.OfficerPromoted, { tiers: result.promotedTiers });
        return gain;
    }

    /** 生平功業（EP）入帳（出巡盲盒的武將經驗）：名冊只有這個欄位；滿 100 或名冊沒這位／沒有 ep 欄位回 0。不寫檔 */
    public creditGeneralEp(generalId: string, ep: number): number {
        const all = this._roster.getAll();
        const target = all.find((g) => g.id === generalId);
        if (!target || ep <= 0) return 0;
        const { general, gained } = withCareerEp(target, Math.floor(ep));
        if (gained > 0) this._roster.replaceAll(all.map((g) => (g.id === generalId ? general : g)));
        return gained;
    }

    /** 測試工具 2.0：直接設定數值（recruitRegen／woundedCamp／discoveryLevel）；不寫檔 */
    public debugSetStat(key: 'recruitRegen' | 'woundedCamp' | 'discoveryLevel', value: number): number {
        const next = Math.max(0, Math.trunc(value));
        if (key === 'discoveryLevel') {
            this._discoveryLevel = Math.max(1, next);
            return this._discoveryLevel;
        }
        this._military = { ...this._military, [key]: next };
        return next;
    }

    /**
     * 測試工具 2.0（PROG-2-9860，只由偵錯宿主呼叫）：把官職直接設為指定階位。
     * 經驗設為該階晉升門檻，解鎖歷史補到該階；可往下調（方便重測鎖定狀態）。不寫檔，由呼叫端排程存檔。
     */
    public debugSetOfficerTier(tier: number): OfficerState {
        const next = Math.min(OFFICER_TIER_MAX, Math.max(OFFICER_TIER_MIN, Math.trunc(tier)));
        const officerExp = next <= OFFICER_TIER_MIN ? 0 : (OFFICER_TIER_EXP_THRESHOLDS[next] ?? 0);
        const unlockHistory: number[] = [];
        for (let t = OFFICER_TIER_MIN; t <= next; t++) unlockHistory.push(t);
        this._officerState = { currentTier: next, officerExp, unlockHistory };
        this._recordSandtableUnlockReached();
        this._emit(GAME_SESSION_EVENTS.OfficerStateChanged, { tier: next });
        return this.officerState;
    }

    /** 太守府的治理快照：季節倍率取目前季節，與季結入帳一致 */
    public governorSnapshot(): GovernorSnapshot {
        return buildGovernorSnapshot(this._military, seasonModifiersOf(this._clock.state.currentSeason).foodMultiplier, {
            population: this._cityEconomy.population,
            morale: this._cityEconomy.morale,
            goldBase: commerceGoldBase(this._domesticLog, this._clock.state.totalSeasonsElapsed),
        });
    }

    /** 城市人口（PROG-2-9138） */
    public get cityPopulation(): number {
        return this._cityEconomy.population;
    }

    /** 城市民心 0～100（PROG-2-9138） */
    public get cityMorale(): number {
        return this._cityEconomy.morale;
    }

    /** 事件選項的民心增減（夾在 0～100）；回實際變動量。不寫檔 */
    public adjustCityMorale(delta: number): number {
        const before = this._cityEconomy.morale;
        this._cityEconomy = { ...this._cityEconomy, morale: clampMorale(before + Math.trunc(delta)) };
        return this._cityEconomy.morale - before;
    }
    /** 是否出過巡（出巡民心入帳過，只讀） */
    public get hasOutingRecord(): boolean { return this._cityEconomy.outingSeason !== undefined; }

    /** 出巡結果寫回民心（PROG-2-12586）；每季 ±10 上限的累計存在 cityEconomy.outingSeason（同一次存檔），回傳實際增減量 */
    public applyOutingMorale(delta: number, totalSeasons: number): number {
        const res = applyOutingMoraleToEconomy(this._cityEconomy, Math.trunc(delta), totalSeasons);
        this._cityEconomy = res.state;
        return res.applied;
    }

    /**
     * 出巡民心入帳並立刻存檔（本季累計 outingSeason 同一次寫入）：成功才回實際增減量。
     * 存檔失敗回 null 並退回記憶體變動，呼叫端保留快照下次重算，不會重複加。
     */
    public async commitOutingMorale(delta: number, totalSeasons: number): Promise<number | null> {
        const before = this._cityEconomy;
        const applied = this.applyOutingMorale(delta, totalSeasons);
        const after = this._cityEconomy;
        if (!this._autoSave || !this._save) return applied;
        try {
            await this.save();
            return applied;
        } catch (error) {
            console.warn('[GameSession] 出巡民心存檔失敗', error);
            if (this._cityEconomy === after) this._cityEconomy = before;
            return null;
        }
    }

    /**
     * 守城戰敗（PROG-2-9138）：民心 −3；'rout'（守城大敗）另扣人口 3%。
     * 守城戰的戰後結算（recordBattle 帶 defense，PROG-2-9425）會走同一套變動；這支給戰場外的守城結果用。
     */
    public async applyDefenseDefeat(kind: 'defeat' | 'rout' = 'defeat', penalty?: DefenseDefeatPenalty): Promise<CityEconomyState> {
        this._applyDefenseDefeatEconomy(kind, penalty);
        if (this._autoSave && this._save) await this.save();
        return { ...this._cityEconomy };
    }

    /** 守城戰敗的民心與人口變動（不存檔）；守城戰的戰後結算與 applyDefenseDefeat 共用（PROG-2-9425） */
    private _applyDefenseDefeatEconomy(kind: 'defeat' | 'rout', penalty?: DefenseDefeatPenalty): void {
        // 數值讀 data/defense-battle（PROG-2-9431）；呼叫端沒帶時用 CityEconomy 的預設
        const moraleDelta = Number.isFinite(penalty?.defeatMoraleDelta) ? Math.min(0, Math.round(penalty!.defeatMoraleDelta!)) : MORALE_DELTA.defenseDefeat;
        const morale = clampMorale(this._cityEconomy.morale + moraleDelta);
        const population = kind === 'rout' ? applyPopulationRout(this._cityEconomy.population, penalty?.routPopulationLossRatio) : this._cityEconomy.population;
        this._cityEconomy = { ...this._cityEconomy, population, morale };
    }

    /** 本季結束前要不要打年終守城：新流程第一年整年不打（不扣民心、不跳無人留守），第二年起照舊。不加存檔欄位。 */
    public isYearEndDefenseDue(): boolean {
        return !this.isCivilianYear() && isYearEndDefenseDue(this.gameTime, this._yearEndDefenseYear);
    }

    /**
     * 年終守城沒有任何武將能出戰：不開戰場，直接算失守（總PM 2026-12-26）。扣守城戰敗民心、記下今年已守過與年報結果；
     * 有人能出戰或今年不用守回 null。同步改狀態，連點第二次拿到 null，不會扣兩次。
     */
    public forfeitUndefendedYearEnd(): { moraleDelta: number } | null {
        if (!this.isYearEndDefenseDue() || this.getDeployableGenerals().length > 0) return null;
        const before = this._cityEconomy.morale;
        this._applyDefenseDefeatEconomy('defeat');
        const moraleDelta = this._cityEconomy.morale - before;
        this._yearEndDefenseYear = this._clock.state.currentYear;
        this._yearEndDefenseResult = { year: this._yearEndDefenseYear, outcome: 'defeat', moraleDelta, populationLost: 0 };
        if (this._autoSave && this._save) this._saveQuietly();
        return { moraleDelta };
    }

    /** 最近一場出征結算被地窖保護保住的糧草（PROG-2-1341）；沒觸發為 0，不存檔 */
    private _lastCellarProtectedFood = 0;

    public get lastCellarProtectedFood(): number {
        return this._lastCellarProtectedFood;
    }

    /**
     * 名冊武將出戰的出征帳本設定：帶兵上限由戰場統率推算，城市兵源與糧草取目前儲備。
     * 不在名冊或不能出戰時回傳 null（戰場維持舊版不扣軍勢）。
     */
    public getSortieInput(generalId: string, stageSortieCap?: number): CreateSortieInput | null {
        const config = this.getBattleConfig(generalId, Faction.Player);
        if (!config) return null;
        const support = this.getSortieSupportSummary(generalId);
        const foodBonus = support.deputyBonus.startingFoodBonus;
        const commander = this._roster.getAll().find((g) => g.id === generalId);
        return {
            commandCapacity: computeCommandCapacity({ lea: battleStatOf(config, 'lea') ?? 0, generalRank: commander?.generalRank, fameBonus: commander?.generalFame }),
            cityTroops: this._military.cityTroops,
            ...(stageSortieCap !== undefined ? { stageSortieCap } : {}),
            food: this._military.food,
            ...(foodBonus > 0 ? { foodBonus } : {}),
            strategistBonus: support.strategistBonus,
            formationBloodlineIds: [commander?.bloodlineId, support.strategist?.bloodlineId, support.deputy?.bloodlineId],
        };
    }

    /** 指定出戰主將；必須是目前可出戰的名冊武將，否則回傳 false 且不變 */
    public async setLeadGeneral(generalId: string | null): Promise<boolean> {
        if (generalId !== null && (!this.checkSortieDeployable(generalId).eligible || this.isNonMartialStoryLead(generalId))) {
            return false;
        }
        this._leadGeneralId = generalId;
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.LeadGeneralChanged, generalId);
        return true;
    }

    /** 收藏武將 id 清單（唯讀副本）。 */
    public get favoriteGeneralIds(): readonly string[] {
        return [...this._favoriteGeneralIds];
    }

    /** 已初見武將 id 清單（唯讀副本）。 */
    public get firstMeetGeneralIds(): readonly string[] {
        // 第一年的六少年改由大街相遇對話（FirstYearMeet）講同一句初見台詞，一般初見提示跳過他們
        return this.isCivilianYear() ? [...this._firstMeetGeneralIds, ...firstYearFlowConfig().youthIds] : [...this._firstMeetGeneralIds];
    }

    /** 記下武將已與主角初見；回傳是否為本次新增（同一武將只會成功一次）並存檔。 */
    public async markGeneralFirstMet(generalId: string): Promise<boolean> {
        if (!generalId || this._firstMeetGeneralIds.includes(generalId)) return false;
        this._firstMeetGeneralIds = [...this._firstMeetGeneralIds, generalId];
        this._reportYouthsMet();
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 官職狀態（唯讀副本）：階位、累積經驗與解鎖歷史（OFC-03）。 */
    public get officerState(): OfficerState {
        return { ...this._officerState, unlockHistory: [...this._officerState.unlockHistory] };
    }

    /** 官職權限快照（唯讀，OFC-04）：大廳、領地、沙盤與他國 AI 只經此取得權限。 */
    public get officerPermissions(): Readonly<OfficerPermissions> {
        return officerPermissionsOf(this._effectiveOfficerState());
    }

    /** 目前官職解鎖（唯讀）：由官職階位推得任務難度上限、欄位數、沙盤階段、熱點數。 */
    public get officerUnlocks(): OfficerUnlocks {
        return officerUnlocksOf(normalizeOfficerSnapshot(toOfficerSnapshot(this._effectiveOfficerState())));
    }

    /** 進行中的高階官職試用（OFC-12）；沒有或已到期為 null */
    public get activeOfficerTrial(): OfficerTrial | null {
        return activeOfficerTrial(this._officerTrial, Date.now());
    }

    /** 開始假節鉞試用（活動呼叫，OFC-12）：高一階 24 小時，到期後權限自動回到正式階位；不自動存檔 */
    public grantOfficerTrial(epochMs: number = Date.now()): OfficerTrialGrant {
        const grant = grantOfficerTrial(this._officerTrial, this._officerState.currentTier, epochMs);
        if (grant.ok) this._officerTrial = grant.trial;
        return grant;
    }

    private _effectiveOfficerState(): OfficerState {
        return effectiveOfficerState(this._officerState, this._officerTrial, Date.now());
    }

    /** 世界沙盤已放置標記數（唯讀，OFC-06）。 */
    public get sandtableMarkersPlaced(): number {
        return this._sandtableMarkerTerritories.length;
    }

    /** 已放置標記的領地 id（PROG-2-0965） */
    /** 初始虎符（OPEN-13）：回傳複本，沒有時為 null。 */
    /** 新玩家開場進行中的幕 id（PROG-2-1371）：讀檔後從該幕接續；開場結束為 null。 */
    public get openingPhase(): string | null {
        return this._openingPhase;
    }

    /** 玩家連勝／連敗計數（AIS-11）：回傳複本，開戰時給 loadEnemyScale 算自適應倍率。 */
    /** 祠堂軍功聲望累積值 */
    public get clanPrestige(): number {
        return this._clanPrestige;
    }

    /** 祠堂聲望等級 1~5 */
    public get clanPrestigeTier(): number {
        return clanPrestigeTierOf(this._clanPrestige);
    }

    /** 祠堂每日供奉數量（PM 暫定：補元散 1 顆） */
    public static readonly SHRINE_OFFERING_PILLS = 1;

    /** 今天能否領祠堂供奉：祠堂福祉含每日靈丹（Lv.5）且今天尚未領 */
    public canClaimShrineOffering(epochMs: number): boolean {
        return clanPrestigeBenefitOf(this.clanPrestigeTier).dailyShrinePill && (this._shrineOfferingDay ?? '') < loginDayOf(epochMs);
    }

    /** 已打贏過的關卡 id：一般關卡的通關紀錄＋天下征鋒 Boss 關的勝利紀錄（極速決戰「首次挑戰須親自指揮」判定用） */
    public get wonStageIds(): readonly string[] {
        return [...this._clearedStageIds, ...this._quickResolve.bossCleared];
    }

    /** 極速決戰可用與否（PROG-2-9709）：關卡條件、每日免費次數、軍令狀；不改任何狀態 */
    public checkQuickResolve(stage: QuickResolveStage | null | undefined, epochMs: number = Date.now(), duelActive = false): QuickResolveCheck {
        return checkQuickResolve({
            stage,
            clearedStageIds: this.wonStageIds,
            daily: this._quickResolve.daily,
            today: loginDayOf(epochMs),
            writCount: this.itemCount(quickResolveConfig().writItemId),
            duelActive,
        });
    }

    /**
     * 計一次極速決戰：先用免費次數，用完才扣軍令狀；條件不符回傳 false 且不改任何狀態。
     * 要在實際結算前呼叫；成功後自動存檔。
     */
    public async spendQuickResolveUse(stage: QuickResolveStage | null | undefined, epochMs: number = Date.now(), duelActive = false): Promise<boolean> {
        return this._actionLock.run('spendQuickResolveUse', () => this._spendQuickResolveUse(stage, epochMs, duelActive), false);
    }

    private async _spendQuickResolveUse(stage: QuickResolveStage | null | undefined, epochMs: number, duelActive: boolean): Promise<boolean> {
        if (!this.checkQuickResolve(stage, epochMs, duelActive).allowed) return false;
        const config = quickResolveConfig();
        const spend = spendQuickResolve(this._quickResolve.daily, loginDayOf(epochMs), config);
        if (spend.writSpent > 0) {
            // 軍令狀走共通物品 API 扣除（防繞過棘輪：不直接寫庫存）；沒綁 API 或扣除失敗一律不結算、不計次
            if (!this._itemApi) return false;
            try {
                const res = await this._itemApi.cmd('item.consume', { itemId: config.writItemId, qty: spend.writSpent, sink: 'QUICK_RESOLVE' });
                if (isApiFail(res)) return false;
            } catch (error) {
                console.warn('[GameSession] 軍令狀扣除例外', error);
                return false;
            }
        }
        this._quickResolve = { ...this._quickResolve, daily: spend.daily };
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 今日極速決戰已用次數（換日歸零；除錯與介面顯示用） */
    public quickResolveUsedToday(epochMs: number = Date.now()): number {
        return rollQuickResolveDaily(this._quickResolve.daily, loginDayOf(epochMs)).used;
    }

    /**
     * 領祠堂每日供奉（doc_spec_0310 §3 Lv.5，PROG-2-1915）：UTC+8 切日、同日一次，發補元散入背包並自動存檔。
     * 不符資格或今天已領回傳 0。
     */
    public async claimShrineOffering(epochMs: number): Promise<number> {
        if (!this.canClaimShrineOffering(epochMs)) return 0;
        const before = this._inventory;
        this._setInventory(addItem(this._inventory, ITEM_VITALITY_PILL, GameSession.SHRINE_OFFERING_PILLS));
        this._recordGain(before, 'DROP');
        this._shrineOfferingDay = loginDayOf(epochMs);
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        if (this._autoSave && this._save) await this.save();
        return GameSession.SHRINE_OFFERING_PILLS;
    }

    /** 進行中的學府修業紀錄（含入學當下時鐘）；沒有時為 null。回傳複本（PROG-2-9189） */
    public get academyRecord(): PersistedAcademyRecord | null {
        return this._academyRecord ? JSON.parse(JSON.stringify(this._academyRecord)) as PersistedAcademyRecord : null;
    }

    /** AcademyRecordPort：GameAcademySaveStore 用，同步改記憶體；落盤由呼叫端接著 save() */
    public getAcademyRecord(): PersistedAcademyRecord | null {
        return this._academyRecord;
    }

    public setAcademyRecord(record: PersistedAcademyRecord | null): void {
        this._setAcademyRecord(record ? this._applyOutingBondWrites(record) : null);
        const student = record?.committed.childId;
        if (student && this.isReworkSave() && firstYearFlowConfig().youthIds.includes(student)) this.reportYear1Goal({ type: 'academy-enroll' });
    }

    /** 存檔紀錄裡已套用過的外出好感冪等鍵（鍵扣掉尚未套用的待寫項目）（PROG-2-11578） */
    private _appliedOutingBondKeysOf(record: PersistedAcademyRecord | null): Set<string> {
        const committed = record?.committed;
        const keys = committed?.outingBondWriteKeys ?? [];
        const pending = committed?.outingBondFavorWrites?.length ?? 0;
        return new Set(keys.slice(0, Math.max(0, keys.length - pending)));
    }

    /**
     * 外出相遇好感寫入（PROG-2-11561）：快照的 outingBondFavorWrites 逐筆交給 giftToFemale 套到送禮好感，
     * 套用後從快照清空（回傳新紀錄，不改傳入物件）。寫入與冪等鍵一一對應（同一批相遇同時追加），
     * 冪等鍵已套用過者不再加分，所以重入或重複寫入不會重複加。
     */
    private _applyOutingBondWrites(record: PersistedAcademyRecord): PersistedAcademyRecord {
        const committed = record.committed;
        const writes = committed.outingBondFavorWrites;
        if (!writes || writes.length === 0) return record;
        const keys = committed.outingBondWriteKeys ?? [];
        const offset = keys.length - writes.length;
        // 已套用的鍵：目前存著的紀錄裡，待寫項目以外的冪等鍵（讀檔後重寫舊快照也擋得住）＋本場已套用的鍵
        const appliedBefore = this._appliedOutingBondKeysOf(this._academyRecord);
        writes.forEach((write, i) => {
            const key = offset >= 0 ? keys[offset + i] : `${i}|${write.generalId}|${write.giftValue}`;
            if (appliedBefore.has(key) || this._outingBondAppliedKeys.has(key)) return;
            this._outingBondAppliedKeys.add(key);
            this._addSeasonalGiftAffection(write.generalId, write.giftValue, 'outing');
        });
        return { ...record, committed: { ...committed, outingBondFavorWrites: [] } };
    }

    /** 有未結業的學府修業：外界時間凍結、大廳「下一季」被擋 */
    public get isAcademyActive(): boolean {
        return isAcademyRecordActive(this._academyRecord);
    }

    /** 學府種子與存檔用的家族識別：沿用玩家擁有者 id（同一存檔固定） */
    public get clanUuid(): string {
        return this._npcPlayerId ?? 'clan-local';
    }

    /** 季度通行證（ECO-13 Mock，裁決 11/09 第 12 題） */
    public get seasonPass(): SeasonPassState {
        return { ...this._seasonPass, claimedFree: this._seasonPass.claimedFree.slice(), claimedPremium: this._seasonPass.claimedPremium.slice() };
    }

    /** Mock 升 1 級：軍功任務追蹤尚未接上 */
    public async mockSeasonPassLevelUp(): Promise<void> {
        this._seasonPass = mockSeasonPassLevelUp(this._seasonPass);
        if (this._autoSave && this._save) await this.save();
    }

    /** Mock 解鎖黃金戰令：不扣款 */
    public async mockUnlockSeasonPassPremium(): Promise<void> {
        this._seasonPass = { ...this._seasonPass, premium: true };
        if (this._autoSave && this._save) await this.save();
    }

    /** 一鍵領取（ECO-13 §5）：有道具的進背包，遊戲還沒有的內容只記錄已領 */
    public async claimAllSeasonPass(): Promise<SeasonPassReward[]> {
        const { state, rewards } = claimAllSeasonPass(this._seasonPass);
        if (rewards.length === 0) return rewards;
        const before = this._inventory;
        for (const reward of rewards) {
            if (reward.itemId) this._setInventory(addItem(this._inventory, reward.itemId, reward.count));
        }
        this._recordGain(before, 'DROP');
        this._seasonPass = state;
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        if (this._autoSave && this._save) await this.save();
        return rewards;
    }

    public get aiAdaptiveStreak(): AiAdaptiveStreak {
        return { ...this._aiAdaptiveStreak };
    }

    /** 現在該出的開場商品（OPEN-12）；選定主將前或教學在前景時為 null */
    public nextOpeningOffer(table: Readonly<OpeningOfferTable>, tutorialBlocking: boolean, now?: number): OpeningOffer | null {
        return nextOpeningOffer(table, this._openingOffers, { leadSelected: this._leadGeneralId !== null, tutorialBlocking, now, season: this._clock.state.totalSeasonsElapsed });
    }

    /** 已模擬購買的開場商品（OPEN-12 Mock 發貨紀錄） */
    public get purchasedOpeningOffers(): string[] {
        return [...this._openingOffers.purchased];
    }

    /** 記下玩家對開場商品的回應（OPEN-12）：只記結果，不收款也不發貨；不自動存檔 */
    public resolveOpeningOffer(table: Readonly<OpeningOfferTable>, offerId: string, outcome: OpeningOfferOutcome, now?: number): boolean {
        const result = resolveOpeningOffer(table, this._openingOffers, offerId, outcome, this._leadGeneralId !== null, now, this._clock.state.totalSeasonsElapsed);
        if (result.ok) this._openingOffers = result.state;
        return result.ok;
    }

    /** 記下目前開場幕（PROG-2-1371）；有存檔服務時自動存檔，關遊戲後才接得回來。 */
    public async setOpeningPhase(phaseId: string | null): Promise<void> {
        this._openingPhase = normalizeOpeningPhaseId(phaseId);
        if (this._autoSave && this._save) await this.save();
    }

    public get startingTalisman(): StartingSpiritTalisman | null {
        return this._startingTalisman === null ? null : { ...this._startingTalisman, geneIds: [...this._startingTalisman.geneIds] };
    }

    /**
     * 英靈夢回教學戰完成（OPEN-13）：產出初始虎符並寫入會話；已有虎符時不覆蓋，回傳既有的那一張。
     * 教學戰未完成時不產生，回傳 null。
     */
    public completeTeachingBattle(spirit: TeachingSpiritInput): StartingSpiritTalisman | null {
        if (this._startingTalisman !== null) return this.startingTalisman;
        this._startingTalisman = buildStartingSpiritTalisman(spirit, true);
        return this.startingTalisman;
    }

    /** 世界沙盤解鎖歷史（HALL-08）：回傳複本，只增不減。 */
    public get sandtableUnlockHistory(): readonly SandtableStageId[] {
        return [...this._sandtableUnlockHistory];
    }

    /** 沙盤有效階段代碼（HALL-08）：官職階段與解鎖歷史中較高者，天下重組後不倒退。 */
    public get sandtableEffectiveStage(): SandtableStageId | null {
        const official = this.officerUnlocks.sandtableStage;
        return effectiveSandtableStage(official ? sandtableStageIdOf(official) : null, this._sandtableUnlockHistory);
    }

    /** 沙盤有效階段短代碼（S1/S2/S3）：標記上限、按鈕文字與開牆判定都讀這個，不讀官職原值。 */
    public get sandtableStage(): OfficerUnlocks['sandtableStage'] {
        const effective = this.sandtableEffectiveStage;
        return effective ? sandtableShortCodeOf(effective) : null;
    }

    /** 官職階段達到時寫入解鎖歷史；只增不減，重複呼叫不會產生重複階段。 */
    private _recordSandtableUnlockReached(): void {
        // 只看正式階位：試用階位不能留下永久的沙盤解鎖紀錄
        const official = officerUnlocksOf(normalizeOfficerSnapshot(toOfficerSnapshot(this._officerState))).sandtableStage;
        if (!official) return;
        this._sandtableUnlockHistory = recordSandtableUnlock(this._sandtableUnlockHistory, sandtableStageIdOf(official));
    }

    public get sandtableMarkerTerritories(): readonly string[] {
        return this._sandtableMarkerTerritories;
    }

    /** 世界沙盤還能再放的標記數（OFC-06）；未解鎖沙盤時為 0。 */
    public get sandtableRemaining(): number {
        return remainingSandtableMarkers(this.sandtableMarkersPlaced, this.sandtableStage);
    }

    /** 在指定領地放置一個標記（OFC-06 / PROG-2-0965）；上限已滿、未解鎖、領地不存在或已有標記時回傳 false，不改動狀態。 */
    public placeSandtableMarker(territoryId: string): boolean {
        if (!canPlaceSandtableMarker(this.sandtableMarkersPlaced, this.sandtableStage)) return false;
        if (!isSandtableTerritory(territoryId)) return false;
        if (this._sandtableMarkerTerritories.includes(territoryId)) return false;
        this._sandtableMarkerTerritories = [...this._sandtableMarkerTerritories, territoryId];
        return true;
    }

    // ---- 領地治理接線（GOV-04 指派 / GOV-09 主城保護 / JRN-01 日誌，PROG-2-0974）：指派隨 lifespanSaveFields 寫入存檔 ----
    private _governance: GovernanceAssignment[] = [];
    /** 太守府等級（GOV-08，Lv1–5） */
    private _territoryLevel = 1;
    /** 太守府的人口與民心（PROG-2-9138）：獨立存檔值，民心不再由名聲換算 */
    private _cityEconomy: CityEconomyState = { population: INITIAL_POPULATION, morale: INITIAL_MORALE };
    /** 城市規模與經驗（只寫有動過的城；未接入活動與季結算，見 CityDevelopment.ts） */
    private _cityDev: CityDevState = {};
    /** 同季計數器（只在記憶體的部分會編進 cityDev 字串的 `@` 段；換季即失效） */
    private _cityDevCounters: CityDevCounters = emptyCityDevCounters();
    /** 最近一次讀到或寫出的 cityDev 字串；旗標關閉時原樣寫回（沒有存過 cityDev 的存檔為 null，不寫欄位） */
    private _cityDevRaw: string | null = null;
    /** v66 底座：讀進來的選填欄位原樣保留，存檔時寫回（玩法尚未接入，不清進度）；沒有資料為空物件 */
    private _saveExtra: SaveExtraFields = {};
    /** 上次看到的玩家城（易主偵測用；null＝還沒看過，第一次只記下不清） */
    private _cityOwnedSeen: Set<string> | null = null;

    /** 存檔用的選填欄位：旗標關閉不寫城鍵；開啟時城的任命以目前任命表（已清理）為準 */
    private saveExtraForSnapshot(): SaveExtraFields {
        // 開關關著：讀進來的城記錄原樣寫回（與 cityDev 相同），免得開過預覽的任命與成長被刪掉
        if (!cityTributeFlagged()) return this._saveExtra;
        // 沒有武將資料（尚未載入）時不改寫任命，免得把有效任命誤清
        if (this._roster.getAll().length === 0) return this._saveExtra;
        return { ...this._saveExtra, cityExtra: cityExtraForSave(this._saveExtra.cityExtra ?? {}, this._keepCaptivePosts(this.officerAppointments)) };
    }

    /** 易主偵測（?cityTribute=1）：上次看到是玩家的、現在不是了，任命清掉；成長與金糧保留 */
    private syncCityOwnership(): void {
        if (!cityTributeFlagged()) return;
        const owned = new Set(this._playerCityList());
        if (this._cityOwnedSeen !== null) this._officerAppointments = clearLostCityAppointments(this._officerAppointments, owned, this._cityOwnedSeen);
        this._cityOwnedSeen = owned;
    }

    /** 打探不能做的理由（沒有就是 null）：旗標關、檔位不是 1～3、不是城、自己的城、本季次數已滿、無主之城只能 1 檔；不看黃金 */
    private cityScoutRefusal(cityId: string, level: number = 1): string | null {
        if (!cityTributeFlagged()) return 'city.scout.off';
        if (!Number.isInteger(level) || !listIntelTiers()[level - 1]) return 'city.scout.level';
        if (!cityTributeCatalog(this.cityTributeHome()).has(cityId)) return 'city.scout.unknown';
        if (this._playerCityList().includes(cityId)) return 'city.scout.own';
        if (this.cityScoutCount(cityId) >= CITY_SCOUT_TUNING.perCitySeason) return 'city.scout.limit';
        if (level !== 1 && this._scoutNationOf(cityId) === null) return 'city.scout.level';
        return null;
    }

    /** 這座城的城主勢力（大地圖城主表，與畫面看到的一致）；玩家自己、無主、滅亡或不在諸侯名冊的都回 null */
    private _scoutNationOf(cityId: string): string | null {
        const fallen = new Set(this._rivals.nations.filter((n) => n.fallen).map((n) => n.id));
        const owner = worldTableView(this.playerHallMapSeat, fallen)?.cityOwner[cityId];
        if (!owner || owner === PLAYER_LORD_ID || fallen.has(owner)) return null;
        return this._rivals.nations.some((n) => n.id === owner) ? owner : null;
    }

    /** 打探前的理由（沒有就是 null，不扣錢不記）：UI 先問這個，通過才走錢包扣檔位價，最後才呼叫 scoutCity */
    public scoutRefusal(cityId: string, level: number = 1): string | null {
        return this.cityScoutRefusal(cityId, level);
    }

    /**
     * 打探實際扣款額（唯一價格路徑，畫面顯示與 purchaseCityScout 扣款都用它）：
     * max(最低檔價, 檔位價 − 同季同國已持有情報的檔價)；無主之城持有 0。最低檔價取情報檔位表第一檔（不另設常數）。
     * 例：沒持有 25／60／120；持有 25 再買 60 → 35；持有 60 或 120 再買 60 或 25 → 25。
     */
    public cityScoutPrice(cityId: string, level: number = 1): CityScoutPriceResult {
        const refusal = this.cityScoutRefusal(cityId, level);
        if (refusal) return { ok: false, reasonKey: refusal };
        const tiers = listIntelTiers();
        const nation = this._scoutNationOf(cityId);
        const key = nation === null ? null : intelKey(this.nextSeasonIndex, nation);
        const held = key === null ? undefined : this.intelMemo.get(key);
        const heldCost = held ? (tiers.find((t) => t.id === held.tierId)?.cost ?? 0) : 0;
        return { ok: true, amount: Math.max(tiers[0].cost, tiers[level - 1].cost - heldCost) };
    }

    /** 記一次打探（不扣錢）：只在 scoutCity 通過檢查後用；回傳本季第幾次與檔位，同時記住「打探過」 */
    public recordCityScout(cityId: string, level: number = 1): CityScoutResult {
        const refusal = this.cityScoutRefusal(cityId, level);
        if (refusal) return { ok: false, reasonKey: refusal };
        const r = countScout(this._saveExtra.cityExtra ?? {}, cityId);
        this._saveExtra = { ...this._saveExtra, cityExtra: r.extra };
        return { ok: true, count: r.count, level };
    }

    /**
     * 打探他家的城（CityScreenApi.scoutCity，?cityTribute=1）：不扣錢；一次寫好「次數」與「城主的情報」（intelBought，只存本機）。
     * 檔位 1／2／3 ＝ rumor／scout／spy（25／60／120 銀）；情報用 buyIntel 同一套結果（同季同國同檔＝同一份）。
     * 同季同國已有同檔或更高的情報：不重買、不改記錄（不降級）；價格仍是檔位價，但情報部分不另收。
     * 無主之城（沒有城主勢力）只開放 1 檔，只看城、沒有城主情報。
     * 扣款由 UI port 走 wallet.spend（見 ui/city-tribute 的 purchaseCityScout），先於本方法；扣款失敗就不呼叫這裡。
     */
    public scoutCity(cityId: string, level: number = 1, text?: CityScoutText): CityScoutResult {
        const refusal = this.cityScoutRefusal(cityId, level);
        if (refusal) return { ok: false, reasonKey: refusal };
        const nation = this._scoutNationOf(cityId);
        const tier = listIntelTiers()[level - 1];
        const season = this.nextSeasonIndex;
        const key = nation === null ? null : intelKey(season, nation);
        const held = key === null ? undefined : this.intelMemo.get(key);
        const heldIndex = held ? listIntelTiers().findIndex((t) => t.id === held.tierId) : -1;
        let memo: IntelMemo | null = null;
        if (nation !== null && heldIndex < level - 1) {
            const bought = buyIntel({
                nationId: nation, tierId: tier.id, wallet: { spend: () => true }, nextSeason: season, nations: this._rivals.nations, save: this._worldStage, raiders: this.previewLordRaiders(),
            });
            if (!bought.ok) return { ok: false, reasonKey: 'city.scout.unknown' };
            const built = text ? text(bought.report, tier) : { own: [intelText('intel.season').replace('{season}', String(season))], lines: [intelText('intel.season').replace('{season}', String(season))] };
            memo = { tierId: tier.id, own: built.own.slice(), lines: built.lines.slice(), report: bought.report };
        }
        const r = this.recordCityScout(cityId, level);
        if (!r.ok) return r;
        if (memo && key !== null) this.intelMemo.set(key, memo);
        return r;
    }

    /** 本季這座城已打探幾次（換季後為 0） */
    public cityScoutCount(cityId: string): number {
        return this._saveExtra.cityExtra?.[cityId]?.scouts ?? 0;
    }

    // ── 活教官（?powFour=1）：名單在 _saveExtra.livingInstructors，人留在名冊 ──

    /** 是否為活教官；開關關閉、名冊沒這人、已陣亡一律否 */
    public isLivingInstructor(id: string): boolean {
        return this._livingInstructorIds().includes(id);
    }

    private _livingInstructorIds(): string[] {
        const listed = powFourFlagged() ? this._saveExtra.livingInstructors : undefined;
        if (!listed) return [];
        const alive = this._roster.getAll();
        return listed.filter((id) => alive.some((g) => g.id === id && !isGeneralDead(g) && !(g as { isMentorCard?: boolean }).isMentorCard));
    }

    /** 能不能改當教官：開關開、在名冊、成年（年齡不明不行）、活著、不在牢裡、還不是教官、不是帶隊主將 */
    public canBecomeLivingInstructor(id: string): boolean {
        const general = this._roster.getAll().find((g) => g.id === id);
        return powFourFlagged() && !!general && !(general as { isMentorCard?: boolean }).isMentorCard && id !== this._leadGeneralId && !this.isLivingInstructor(id)
            && canBecomeLiveTutor(general as LiveTutorSubject, this.actualAgeOf(id));
    }

    public async makeLivingInstructor(id: string): Promise<boolean> {
        if (!this.canBecomeLivingInstructor(id)) return false;
        this._saveExtra = { ...this._saveExtra, livingInstructors: [...(this._saveExtra.livingInstructors ?? []), id] };
        this._dropTutorDuties(id);
        if (this._autoSave && this._save) await this.save();
        return this.isLivingInstructor(id);
    }

    /** 忠於舊主的人只肯教書（不符教官資格的照舊入列） */
    private _keepLoyalAsInstructor(target: GeneralConfig): void {
        const loyalty = (target as { loyalty?: number | null }).loyalty;
        if (typeof loyalty !== 'number' || loyalty < POW_FOUR_TUNING.tutorOnlyLoyalty || !this.canBecomeLivingInstructor(target.id)) return;
        this._saveExtra = { ...this._saveExtra, livingInstructors: [...(this._saveExtra.livingInstructors ?? []), target.id] };
        this._dropTutorDuties(target.id);
    }

    /** 改當教官：退出出征支援，文學掾以外的官職卸下 */
    private _dropTutorDuties(id: string): void {
        const keep = (uid: string | null): string | null => (uid === id ? null : uid);
        this._sortieSupport = { strategistUid: keep(this._sortieSupport.strategistUid), deputyUid: keep(this._sortieSupport.deputyUid) };
        this._dropTutorOffices();
    }

    /** 本季勸過上陣的活教官（只放記憶體；讀檔後可再試） */
    private readonly _recallAsked = new Map<string, number>();

    public canRecallInstructor(id: string): boolean {
        return this.isLivingInstructor(id) && FriendshipService.getInstance().get(id) >= POW_FOUR_TUNING.recallFriendship
            && this._recallAsked.get(id) !== this._clock.state.totalSeasonsElapsed;
    }

    /** 再勸一次上陣：成功就移出教官名單；不能勸回 null */
    public async recallInstructor(id: string): Promise<boolean | null> {
        if (!this.canRecallInstructor(id)) return null;
        this._recallAsked.set(id, this._clock.state.totalSeasonsElapsed);
        // 成敗只看存檔擁有者 id＋累計季數＋武將代號：讀檔重來結果相同；好感只決定能不能開口、門檻多高
        const roll = remarkRandomOf(`recall|${this.clanUuid}|${this._clock.state.totalSeasonsElapsed}|${id}`)() * 100;
        if (roll >= POW_FOUR_TUNING.recallRate) return false;
        const kept = (this._saveExtra.livingInstructors ?? []).filter((x) => x !== id);
        this._saveExtra = { ...this._saveExtra, livingInstructors: kept.length > 0 ? kept : undefined };
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 學府教官來源用：活教官臨時組成教官卡，不寫進教官卡庫 */
    public livingInstructorCards(): MentorCard[] {
        const { currentYear, totalSeasonsElapsed } = this._clock.state;
        return this._livingInstructorIds().map((id) => {
            const general = this._roster.getAll().find((g) => g.id === id)!;
            return {
                uid: `tutor-${id}`,
                sourceGeneralId: id,
                name: general.name ?? id,
                faction: String(general.faction),
                retiredAge: Math.floor(this.actualAgeOf(id) ?? 0),
                retiredSeason: totalSeasonsElapsed,
                retiredYear: currentYear,
                ep_snapshot: general.ep ?? 0,
                gene_refs: (general.genes ?? []).map((g) => g.id).filter((x): x is string => !!x),
                parentUids: [(general as { fatherId?: string }).fatherId ?? '', (general as { motherId?: string }).motherId ?? ''],
                generalSnapshot: { ...general, isMentorCard: true } as GeneralConfig,
                source: 'Capture',
            };
        });
    }

    /** 死亡、離隊、名冊已沒有的人移出名單 */
    private _pruneLivingInstructors(): void {
        const listed = this._saveExtra.livingInstructors;
        if (!powFourFlagged() || !listed) return;
        const kept = this._livingInstructorIds();
        if (kept.length !== listed.length) this._saveExtra = { ...this._saveExtra, livingInstructors: kept.length > 0 ? kept : undefined };
    }

    /** ?mount=1：上次看到時是自家（在名冊、活著、沒被俘）的騎乘者 */
    private _mountOwnRiders = new Set<string>();
    /** ?mount=1：存檔裡認不得的坐騎紀錄，原樣寫回 */
    private _mountUnknown: MountRecord[] = [];

    /** 寫存檔前清理用的「已死亡」判斷（名冊裡這個人是戰死／亡故狀態） */
    public isSaveExtraPersonDead(personId: string): boolean {
        return this._rosterPersonsOf(mountPersonId(personId)).some(isGeneralDead);
    }

    private _rosterPersonsOf(who: string): GeneralConfig[] {
        return this._roster.getAll().filter((g) => mountPersonId(g.id) === who || (!!g.templateId && mountPersonId(g.templateId) === who));
    }

    /** ?mount=1：自家騎乘者死亡／離隊／被俘，馬回馬廄；結果寫進存檔欄位。開關關著什麼都不動 */
    private _syncMounts(): void {
        const state = currentMountState();
        if (!state) return;
        const gone = new Set<string>();
        const own = new Set<string>();
        for (const row of state.list) {
            const who = mountPersonId(row.h);
            if (who === STABLE_HOLDER) continue;
            const found = this._rosterPersonsOf(who);
            const usable = found.some((g) => !isGeneralDead(g) && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard);
            if (usable) own.add(who);
            // 斬首的敵將也會以亡故狀態進名冊，所以死亡要看原本是不是自家人
            else if (this._mountOwnRiders.has(who) || found.some((g) => isCaptive(g) || (g as { isMentorCard?: boolean }).isMentorCard || g.faction === Faction.Player)) gone.add(who);
        }
        this._mountOwnRiders = own;
        const next = stableMountsOf(state, gone);
        setMountState(next);
        const records = [...mountRecordsOf(next), ...this._mountUnknown];
        if (records.length > 0) this._saveExtra = { ...this._saveExtra, mounts: records };
    }

    /** ?mount=1：讀檔後用存檔的坐騎；沒有這欄就回開局 */
    private _loadMounts(): void {
        this._mountNotices = [];
        if (!mountOn()) return;
        const loaded = this._saveExtra.mounts ? mountStateOfRecords(this._saveExtra.mounts) : null;
        this._mountUnknown = loaded?.rest ?? [];
        this._mountOwnRiders = new Set();
        setMountState(loaded ? this._stableDepartedRiders(loaded.state) : null);
        this._syncMounts();
    }

    /**
     * 開關關著期間離隊的人：存檔裡的騎乘者在名冊裡找不到可用的人，馬回馬廄。
     * 仍是開局持有人的不動（分不出是敵將還是走掉的自家人）。名冊沒讀到時整個不動。
     */
    private _stableDepartedRiders(state: MountState): MountState {
        if (this._roster.getAll().length === 0) return state;
        const gone = new Set<string>();
        for (const row of state.list) {
            const who = mountPersonId(row.h);
            const opening = mountDefOf(row.k)?.openingHolder;
            if (who === STABLE_HOLDER || (opening && mountPersonId(opening) === who)) continue;
            if (!this._rosterPersonsOf(who).some((g) => !isGeneralDead(g) && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard)) gone.add(who);
        }
        return stableMountsOf(state, gone);
    }

    /** ?mount=1：目前的馬廄；開關關著回 null */
    public get mountState(): MountState | null {
        this._syncMounts();
        return currentMountState();
    }

    /** ?mount=1：等畫面顯示的得馬卡與選擇；只放記憶體，重開後同一機會的結果不變 */
    private _mountNotices: MountNotice[] = [];

    /** 這次機會的結果只由存檔擁有者 id 與來源鍵決定；沒得給回 null */
    private _rollMount(source: MountSource, key: string): MountOffer | null {
        const state = this.mountState;
        if (!state || state.list.length >= SAVE_EXTRA_LIMITS.mountMax) return null;
        let seed = 2166136261;
        for (const ch of this.clanUuid) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
        return rollMountOffer(state, { source, key, seed, season: this._clock.state.totalSeasonsElapsed });
    }

    /** 打城、戰功：直接進馬廄。不在這裡存檔，跟著呼叫端的存檔一起寫 */
    private _grantMount(source: 'city' | 'merit', key: string): void {
        if (!mountOn()) return;
        const offer = this._rollMount(source, key);
        const state = offer ? this.mountState : null;
        if (!offer || !state) return;
        setMountState(acceptMount(state, offer));
        this._syncMounts();
        this._pushMountNotice({ kind: 'got', source, k: offer.row.k });
    }

    /** ?mount=1：斬首或陣上斬殺的敵將，坐騎牽回馬廄；我方已有同名的，那匹隨原主消失、不提示。牽過就找不到，不會重給；自家人同代號的不動 */
    private _takeSlainMounts(personIds: readonly (string | null | undefined)[]): void {
        const state = this.mountState;
        if (!state) return;
        const who = new Set(personIds.filter((id): id is string => !!id).map(mountPersonId).filter((id) => !this._mountOwnRiders.has(id)));
        const taken = state.list.filter((r) => who.has(mountPersonId(r.h)));
        if (taken.length === 0) return;
        const owned = new Set(state.list.filter((r) => r.h === STABLE_HOLDER || this._mountOwnRiders.has(mountPersonId(r.h))).map((r) => r.k));
        const got: typeof taken = [];
        const dropped = new Set<string>();
        for (const row of taken) {
            if (owned.has(row.k)) dropped.add(row.id);
            else { owned.add(row.k); got.push(row); }
        }
        setMountState(stableMountsOf({ list: state.list.filter((r) => !dropped.has(r.id)) }, who));
        this._syncMounts();
        for (const row of got) this._pushMountNotice({ kind: 'got', source: 'slain', k: row.k });
    }

    /** 勝仗裡單挑斬殺的敵將；條件同斬擒裝備。呼叫端要先過「這一場只結算一次」的判斷 */
    private _takeBattleSlainMounts(result: BattleResult, options: RecordBattleOptions): void {
        if (result !== 'player-win' || !options.battleClaimId || options.offBoard || options.teachingSpirit) return;
        for (const c of options.generalCaptures ?? []) {
            if (c.capturedFaction === Faction.Player || c.tutorial || c.cause !== 'duel-slain') continue;
            this._takeSlainMounts([c.capturedTemplateId ?? c.capturedGeneralId]);
        }
    }

    /** 戰功：自家武將每升一階一次機會 */
    private _grantMeritMount(generalId: string, rank: number): void {
        if (!mountOn()) return;
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general || general.faction === Faction.Enemy || isCaptive(general) || isGeneralDead(general)) return;
        this._grantMount('merit', `${mountPersonId(generalId)}:${rank}`);
    }

    /** 商隊、偶遇：每季一次機會，先問玩家 */
    private _offerMount(source: 'caravan' | 'encounter'): void {
        if (!mountOn()) return;
        const season = this._clock.state.totalSeasonsElapsed;
        const offer = this._rollMount(source, String(season));
        if (!offer || this._mountNotices.some((n) => n.kind === 'offer' && n.offer.row.id === offer.row.id)) return;
        this._pushMountNotice({ kind: 'offer', source, k: offer.row.k, offer, ...(source === 'encounter' ? { food: MOUNT_RULES.sources.encounter.feedFood } : {}) });
    }

    private _pushMountNotice(notice: MountNotice): void {
        this._mountNotices.push(notice);
        this._emit(GAME_SESSION_EVENTS.MountNotice, undefined);
    }

    /** ?mount=1：下一張要顯示的卡；沒有錢包的畫面不接商隊。過季或已失效的選擇順手丟掉 */
    public peekMountNotice(canPay: boolean): MountNotice | undefined {
        if (!mountOn()) return undefined;
        this._mountNotices = this._mountNotices.filter((n) => n.kind === 'got' || n.offer.row.s === this._clock.state.totalSeasonsElapsed);
        return this._mountNotices.find((n) => canPay || n.source !== 'caravan');
    }

    public dropMountNotice(notice: MountNotice): void {
        this._mountNotices = this._mountNotices.filter((n) => n !== notice);
    }

    /** ?mount=1：玩家答應買下／餵養收下。偶遇扣軍糧在這裡；商隊黃金由呼叫端扣 */
    public async takeMountOffer(notice: MountNotice): Promise<'ok' | 'food_low' | 'gone'> {
        if (notice.kind !== 'offer') return 'gone';
        const now = this._rollMount(notice.source, String(notice.offer.row.s));
        if (!now || now.row.k !== notice.k || notice.offer.row.s !== this._clock.state.totalSeasonsElapsed) return 'gone';
        const food = notice.food ?? 0;
        if (this._military.food < food) return 'food_low';
        this._military = { ...this._military, food: this._military.food - food };
        if (await this.acceptMountOffer(now)) return 'ok';
        this._military = { ...this._military, food: this._military.food + food };
        return 'gone';
    }

    /** ?mount=1：收下取得的馬（付款由呼叫端處理）；收不了回 false */
    public async acceptMountOffer(offer: Readonly<MountOffer>): Promise<boolean> {
        const state = this.mountState;
        if (!state || state.list.length >= SAVE_EXTRA_LIMITS.mountMax) return false;
        const next = acceptMount(state, offer);
        if (next === state) return false;
        await this._commitMounts(next);
        return true;
    }

    /** ?mount=1：配馬／換馬（舊馬回馬廄）；開關關著回 null */
    public async assignMountTo(rowId: string, generalId: string, confirmed = false): Promise<MountAssignResult | null> {
        const state = this.mountState;
        if (!state) return null;
        const roster = this._roster.getAll()
            .filter((g) => !isGeneralDead(g) && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard)
            .flatMap((g) => (g.templateId ? [g.id, g.templateId] : [g.id]));
        const result = assignMount(state, rowId, generalId, roster, confirmed);
        if (result.ok) await this._commitMounts(result.state);
        return result;
    }

    /** ?mount=1：換下，馬回馬廄；只能換自家人的 */
    public async unassignMountOf(generalId: string): Promise<void> {
        const state = this.mountState;
        if (!state || !this._mountOwnRiders.has(mountPersonId(generalId))) return;
        await this._commitMounts(unassignMount(state, generalId));
    }

    private async _commitMounts(state: MountState): Promise<void> {
        setMountState(state);
        this._syncMounts();
        if (this._autoSave && this._save) await this.save();
    }

    /** 城資料寫入的唯一入口：同時更新記憶體狀態與要寫回存檔的字串 */
    private commitCityDev(state: CityDevState, counters: CityDevCounters, raw: string | null | undefined): void {
        this._cityDev = state;
        this._cityDevCounters = counters;
        this._cityDevRaw = raw === undefined ? encodeCityDevFull(state, counters, homeCityId(this.playerHallMapSeat)) : raw;
    }
    /** 季內行動累計（季報用，PROG-2-9155）；只放記憶體，換季後清空，讀檔後從空白重新累計 */
    private _seasonActivity: SeasonActivityLog = emptySeasonActivity();
    /** 上一次季結後的人口民心基準（季報算變化用）；沒有時以本次換季開頭的數值為基準，不存檔 */
    private _seasonEconomyBase: CityEconomyState | null = null;
    /** 已下單、等季結生效的升級目標等級（GOV-08） */
    private _pendingTerritoryLevel: number | null = null;
    private _territories: KeepTerritory[] = defaultKeepTerritories();
    private _journal: JournalState = createEmptyJournal();
    // ---- 傭兵告別信收件匣（RET-03 接線，PROG-2-0985）：離隊時寫入，隨 lifespanSaveFields 存檔 ----
    private _farewellLetters: FarewellLetter[] = [];
    // ---- 連續登入統計（RET-09，PROG-2-0987）：隨 lifespanSaveFields 存檔 ----
    private _loginStreak: LoginStreakState = { ...EMPTY_LOGIN_STREAK };

    /** 連續登入統計（唯讀副本）。 */
    public get loginStreak(): LoginStreakState {
        return { ...this._loginStreak };
    }

    /** 讀檔時的存檔時間（毫秒）；沒有讀檔為 null。 */
    private _loadedSavedAtMs: number | null = null;

    /**
     * 離線互動觸發（JRN-04）：離線時長＝現在減讀檔時的存檔時間。
     * 未讀晨報數未傳時用實際未讀數（PROG-2-1174）；衝突標籤未傳時用名冊武將間的動態關係類型（PROG-2-1193）。
     */
    public offlineInteractionDue(nowMs: number, context: { unreadMorningReport?: number; activeConflictTags?: readonly string[] } = {}): boolean {
        const savedAt = this._loadedSavedAtMs;
        if (savedAt === null || nowMs < savedAt) return false;
        return shouldTriggerOfflineInteraction({
            offlineHours: (nowMs - savedAt) / 3_600_000,
            unreadMorningReport: context.unreadMorningReport ?? unreadMorningReportCount(this._morningReport),
            activeConflictTags: context.activeConflictTags ?? offlineInteractionTags(this._offlineInteractionCandidates()),
            cooldowns: [],
        });
    }

    /** 性格離線行為（HUM-03，PROG-2-2104）：挑一位在世武將寫進日誌，晨報與人物頁氣泡都讀得到 */
    private _recordOfflineBehavior(): void {
        const entry = offlineBehaviorJournalEntry(this._roster.getAll().filter((g) => g.status !== 'dead'), this._random,
            this._journal.entries.length + 1, seasonJournalTimestamp(this._clock.state));
        if (entry) this.recordJournal(entry);
    }

    /** 離線互動候選：名冊在世武將之間的動態關係 */
    private _offlineInteractionCandidates(): OfflineInteractionCandidate[] {
        const generals = this._roster.getAll().filter((g) => g.status !== 'dead').map((g) => ({ id: g.id, name: g.name }));
        return offlineInteractionCandidates(this.dynamicRelations.snapshot(), generals);
    }

    /** 離線互動紀錄（唯讀副本） */
    public get offlineInteractionLog(): string[] {
        return this._offlineInteractionLog.slice();
    }

    /**
     * 離線互動（JRN-04，PROG-2-1193）：觸發成立時挑一組角色寫 INTERACTION 日誌；
     * 登入窗以讀檔時的存檔時間識別，同窗同一對角色只排 1 則。回傳寫入的摘要，沒寫回 null。
     */
    public runOfflineInteraction(nowMs: number): string | null {
        // 晨報改成看到才標已讀後，上一份沒看完不能因此擋掉互動：以前擷取即已讀，這個閘在這裡拿到的一直是 0
        if (!this.offlineInteractionDue(nowMs, { unreadMorningReport: 0 })) return null;
        const event = pickOfflineInteraction(this._offlineInteractionCandidates(), this._offlineInteractionLog, `W${this._loadedSavedAtMs}`,
            this._random, this._journal.entries.length + 1, seasonJournalTimestamp(this._clock.state), this._npcInteractionLimiter);
        if (!event || !this.recordJournal(event.entry).ok) return null;
        this._offlineInteractionLog = event.log;
        return event.entry.summary;
    }

    /** 每日補貼紀錄（PROG-2-1340）；從未領過為 null */
    private _dailySubsidy: DailySubsidyRecord | null = null;

    public get dailySubsidy(): DailySubsidyRecord | null {
        return this._dailySubsidy ? { ...this._dailySubsidy } : null;
    }

    /**
     * 每日補貼（ECO-06，PROG-2-1340）：UTC+8 切日，同日只領一次；糧草、城市兵源寫進軍備（依軍備上限夾制），
     * 黃金交給 grantGold（錢包）。沒有資源低於門檻時不算領取。回傳本次各項補量（沒補為空物件）；不自動存檔。
     */
    public claimDailySubsidy(epochMs: number, goldBalance: number, grantGold: (amount: number) => void = () => {}): Partial<Record<SubsidyResourceKey, number>> {
        const day = loginDayOf(epochMs);
        const dayIndex = (d: string): number => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
        const last = this._dailySubsidy ? dayIndex(this._dailySubsidy.lastClaimDay) : null;
        const result = dailySubsidyOf({ food: this._military.food, gold: goldBalance, troops: this._military.cityTroops }, last, dayIndex(day));
        if (!result.claimed) return {};
        const food = Math.max(0, Math.min(this._military.foodCap, result.resources.food) - this._military.food);
        const troops = Math.max(0, Math.min(this._military.cityTroopsCap, result.resources.troops) - this._military.cityTroops);
        const gold = result.grants.gold ?? 0;
        this._military = { ...this._military, food: this._military.food + food, cityTroops: this._military.cityTroops + troops };
        if (gold > 0) grantGold(gold);
        this._dailySubsidy = { lastClaimDay: day, foodGranted: food, goldGranted: gold, troopsGranted: troops };
        const grants: Partial<Record<SubsidyResourceKey, number>> = {};
        if (food > 0) grants.food = food;
        if (gold > 0) grants.gold = gold;
        if (troops > 0) grants.troops = troops;
        return grants;
    }

    /** 月卡（PROG-2-1359）；從未開通為 null */
    private _monthlyCard: MonthlyCardState | null = null;

    /** 月卡現況：剩餘天數（含今天）、是否即將到期、今天是否已領 */
    public monthlyCardStatus(epochMs: number): { daysLeft: number; expiring: boolean; claimedToday: boolean } {
        return {
            daysLeft: monthlyCardDaysLeft(this._monthlyCard, epochMs),
            expiring: isMonthlyCardExpiring(this._monthlyCard, epochMs),
            // 時鐘往回調：上次領取日比今天晚也算領過（與 claimMonthlyCardDaily 同一條判斷）
            claimedToday: (this._monthlyCard?.lastClaimDay ?? '') >= loginDayOf(epochMs),
        };
    }

    /** 開通或續約月卡（付費流程由呼叫端負責）；回傳剩餘天數；不自動存檔 */
    public activateMonthlyCard(epochMs: number): number {
        this._monthlyCard = activateMonthlyCard(this._monthlyCard, epochMs);
        return monthlyCardDaysLeft(this._monthlyCard, epochMs);
    }

    /** 月卡每日領取（經濟系統 F，PROG-2-1359）：效期內同日一次，加速卡進背包；回傳本次張數；不自動存檔 */
    public claimMonthlyCardDaily(epochMs: number): number {
        const claim = claimMonthlyCardDaily(this._monthlyCard, epochMs);
        if (claim.speedCards <= 0) return 0;
        this._monthlyCard = claim.state;
        const beforeMonthlyCard = this._inventory;
        this._setInventory(addItem(this._inventory, ITEM_WISH_SPEED_CARD, claim.speedCards));
        this._recordGain(beforeMonthlyCard, 'SHOP');
        return claim.speedCards;
    }

    /** 記錄一次登入（UTC+8 切日）；同日重複登入不增加天數。 */
    public recordLoginAt(epochMs: number, grantGold: (amount: number) => void = () => {}): void {
        this._loginStreak = recordLogin(this._loginStreak, epochMs);
        // 連線券來源（SUP-11）：連續登入每滿 7 天 +1；冪等鍵含日期，同日重複登入不重領
        const loginTicket = loginTicketClaim(this._loginStreak.consecutiveDays, loginDayOf(epochMs));
        const ticketDone = loginTicket ? this._claimSupportTickets([loginTicket]) : Promise.resolve();
        // 每日靈玉：登入 +50、連登每滿 7 天再 +175（grantKey 含日期，同日重開／改時間／連點只入帳一次）；連線模式先不發
        const jadeDone = this._claimDailyJade(dailyJadeClaims(this._loginStreak.consecutiveDays, loginDayOf(epochMs)));
        // 今天的份發完再補以前漏的（今天的鍵要先寫進紀錄）
        void Promise.all([ticketDone, jadeDone]).then(() => this._claimLoginMakeup()).catch((error) => console.warn('[GameSession] 登入獎勵補發例外', error));
        // 舊檔已打過第一仗卻沒領過連線券：進大廳補發一次（冪等鍵保證只入帳一次，PROG-2-12389）
        void this.backfillFirstBattleTickets().catch((error) => console.warn('[GameSession] 第一場連線券補發例外', error));
        // 每日免費入學令已退場（PROG-2-9206）：入學令只由季結的 item.settlePeriodic 發放；登入日高水位仍保留給離線行為判斷與舊存檔相容
        const today = loginDayOf(epochMs);
        // 三國季報：換日首登才算（晨報一天只產生一次，用它的產生日判斷）；本季還沒有季報（新局、舊檔）時補合成
        this._loginStartedNewDay = this._morningReport.day !== today;
        if (this._loginStartedNewDay && this._seasonChronicle.season !== this._clock.state.totalSeasonsElapsed) {
            this._chronicleArchive = archiveSeasonChronicle(this._chronicleArchive, this._seasonChronicle, this._clock.state.totalSeasonsElapsed);
            this._seasonChronicle = this._synthesizeChronicle(this._clock.state.totalSeasonsElapsed);
        }
        // 性格離線行為（HUM-03）：隔天第一次登入才有「昨晚」可寫；沿用登入日高水位（enrollGrantDay），回撥時鐘不會重發
        const offlineBehaviorDue = this._enrollGrantDay !== null && isNewEnrollGrantDay(this._enrollGrantDay, today);
        if (isNewEnrollGrantDay(this._enrollGrantDay, today)) {
            this._enrollGrantDay = today;
        }
        // 限時道具：登入切日時回收已過期的物件庫列（PROG-2-1364）
        this.sweepExpiredInventory(epochMs);
        // 三國日報：當天第一次登入依前 24h 行為紀錄生成（PROG-2-1170）
        this._dailyNews = refreshDailyNews(this._dailyNews, this._playerLogs, this._roster.getAll().map((g) => ({ name: g.name, adult: this.isAdultGeneral(g.id) })), epochMs, this._random);
        // 七天歷程（RET-12）：依登入日與事實寫入觸發點日誌；每個觸發點只寫一次
        const journey = advanceSevenDayJourney(this._sevenDayJourney, today, {
            DAILY_NEWS: this._dailyNews.lastGeneratedDay !== null,
            ...journeyFactsOf(this.breedingBirthRecords()),
        }, DEFAULT_JOURNEY_TRACK);
        this._sevenDayJourney = journey.state;
        for (const trigger of journey.fired) {
            this.recordJournal({
                entryId: `SEVEN_DAY-${this._journal.entries.length + 1}`,
                timestamp: seasonJournalTimestamp(this._clock.state),
                category: 'SYSTEM',
                relatedGeneralUids: [],
                priority: SEVEN_DAY_JOURNAL_PRIORITY,
                summary: trigger.summary,
            });
        }
        // 派遣：離線期間到期的任務先結算寫日誌，才會進這次晨報（PROG-2-1178）
        this.settleDispatchJobs(epochMs, grantGold);
        // 離線互動：寫進日誌後才產生晨報，讓晨報可挑到（PROG-2-1193）
        this.runOfflineInteraction(epochMs);
        if (offlineBehaviorDue) this._recordOfflineBehavior();
        // 晨報：上次登入後新增的日誌挑高優先條目（PROG-2-1174）；一天只產生一次，當天新日誌留到隔天（裁決 11/09 第 7 題）
        this._morningReport = refreshMorningReport(this._morningReport, this._journal.entries, this._officerState.currentTier, today);
    }

    private _playerLogs: PlayerLogEntry[] = [];
    private _dailyNews: DailyNewsState = { ...EMPTY_DAILY_NEWS, news: [] };
    private _morningReport: MorningReportState = { ...EMPTY_MORNING_REPORT, items: [] };
    private _dispatch: DispatchState = normalizeDispatchState(EMPTY_DISPATCH_STATE);
    /** 市井大街每日小事（PROG-2-12016）：今天的抽選與是否已選，隨存檔走 */
    private _streetEvent: StreetEventState = emptyStreetEventState();

    /** 市井大街每日小事狀態（複本）；寫入請用 setStreetEventState 再 save */
    public get streetEventState(): StreetEventState {
        return { ...this._streetEvent };
    }

    public setStreetEventState(state: StreetEventState): void {
        this._streetEvent = normalizeStreetEventState(state);
    }

    /** 派遣狀態（複本）：進行中、已完成、冷卻 */
    public get dispatchState(): DispatchState {
        return normalizeDispatchState(this._dispatch);
    }

    /** 大廳派遣板列（暫定清單，PROG-2-1179）：進行中在前，名冊外的武將顯示 id */
    /**
     * 派遣板列。preview 為 true 時，未進行的任務預覽人選與分數（PROG-2-1188）：
     * 帶 generalId 預覽該武將（須可派），否則預覽自動挑將的人選。
     */
    public dispatchBoardRows(nowMs: number, options: { preview?: boolean; generalId?: string } = {}): DispatchCatalogRow[] {
        const roster = this._roster.getAll();
        const preview = options.preview ? (job: Readonly<DispatchJobDef>): DispatchPreview | null => {
            if (!options.generalId) return this._bestDispatchGeneral(job, nowMs);
            const chosen = this.dispatchIdleGenerals(nowMs).find((g) => g.id === options.generalId);
            const general = chosen ? roster.find((g) => g.id === chosen.id) : undefined;
            return general ? { generalName: general.name, score: getDispatchScore(job, this._dispatchGeneralOf(general)) } : null;
        } : undefined;
        return dispatchBoardRows(this._dispatch, DISPATCH_JOB_CATALOG, (id) => roster.find((g) => g.id === id)?.name ?? id, nowMs, preview);
    }

    /** 自動挑將：分數最高、不忙碌也不在冷卻的武將（同分取名冊順序）；點列派遣與預覽共用 */
    private _bestDispatchGeneral(job: Readonly<DispatchJobDef>, nowMs: number): { id: string; generalName: string; score: number } | null {
        const idleIds = new Set(this.dispatchIdleGenerals(nowMs).map((g) => g.id));
        let best: { id: string; generalName: string; score: number } | null = null;
        for (const g of this._roster.getAll().filter((r) => idleIds.has(r.id))) {
            const score = getDispatchScore(job, this._dispatchGeneralOf(g));
            if (!best || score > best.score) best = { id: g.id, generalName: g.name, score };
        }
        return best;
    }

    /**
     * 派遣武將執行任務（JRN-03）：以 §F-2 評分快照分數；auto 為 AI 代勞時擋下高風險任務。
     * 角色標籤取 careerClass／role，日誌標籤取該武將日誌的類別（暫定）。名冊外的武將不可派遣。
     */
    public startDispatchJob(job: DispatchJobDef, generalId: string, nowMs: number, auto = false): DispatchStartResult | null {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general || !this._isDispatchable(general)) return null;
        const result = startDispatch(this._dispatch, job, generalId, this._dispatchGeneralOf(general), nowMs, auto);
        if (result.ok) this._dispatch = result.state;
        if (result.ok && !auto) this.reportTodayThree({ type: 'dispatch' });
        return result;
    }

    /** 派遣評分用的武將資料：角色標籤取 careerClass／role，日誌標籤取該武將日誌類別（暫定） */
    private _dispatchGeneralOf(general: { id: string }): DispatchGeneral {
        const raw = percentView(general) as unknown as Record<string, unknown>;
        const stats: Partial<Record<DispatchStatKey, number>> = {};
        for (const key of ['str', 'int', 'lea', 'pol', 'cha'] as DispatchStatKey[]) {
            if (typeof raw[key] === 'number') stats[key] = raw[key] as number;
        }
        const roleTags = [raw.careerClass, raw.role].filter((t): t is string => typeof t === 'string' && t.length > 0);
        const journalTags = Array.from(new Set(queryJournal(this._journal, { generalUid: general.id }).map((e) => e.category as string)));
        return { roleTags, stats, journalTags };
    }

    /** 已陣亡或退役（導師卡）的武將不可派遣（PROG-2-0686） */
    private _isDispatchable(general: { id?: string; status?: string }): boolean {
        return general.status !== 'dead' && !(general.id && this.isLivingInstructor(general.id)) && !(general.id && this.hallBusyGeneralIds().includes(general.id)) && !(general.id && this._assignBlocked(general.id, 'hallDispatch')) && !(general as { isMentorCard?: boolean }).isMentorCard && !(general as { captivity?: unknown }).captivity;
    }

    /** 目前可派遣（不忙碌也不在冷卻）的武將，名冊順序（PROG-2-1186 選將列用） */
    public dispatchIdleGenerals(nowMs: number): { id: string; name: string }[] {
        return this._roster.getAll()
            .filter((g) => this._isDispatchable(g) && !this._dispatch.active.some((a) => a.generalId === g.id) && (this._dispatch.cooldowns[g.id] ?? 0) <= nowMs)
            .map((g) => ({ id: g.id, name: g.name }));
    }

    /**
     * 派遣板點列派遣（PROG-2-1181）：從暫定清單找任務，自動挑分數最高、不忙碌也不在冷卻的武將（同分取名冊順序）。
     * 帶 generalId 時改派指定武將（PROG-2-1186），忙碌或冷卻中回報原因與姓名。
     * 玩家親自點選視同親自決策，高風險任務可派。
     */
    public dispatchJobById(jobId: string, nowMs: number, generalId?: string): DispatchClickResult {
        const job = findDispatchJob(jobId);
        if (!job) return { ok: false, reason: 'unknown-job' };
        const running = this._dispatch.active.find((a) => a.jobId === jobId);
        if (running) {
            const name = this._rosterRead().find((g) => g.id === running.generalId)?.name ?? running.generalId;
            return { ok: false, reason: 'job-active', jobName: job.name, generalName: name };
        }
        if (generalId) {
            const chosen = this._roster.getAll().find((g) => g.id === generalId);
            if (!chosen || this.isLivingInstructor(chosen.id)) return { ok: false, reason: 'no-general', jobName: job.name };
            if (this.hallBusyGeneralIds().includes(chosen.id)) {
                const back = this._missionBackSeason(chosen.id);
                return { ok: false, reason: 'on-mission', jobName: job.name, generalName: chosen.name, ...(back !== null ? { backInSeasons: back - this._clock.state.totalSeasonsElapsed } : {}) };
            }
            const result = this.startDispatchJob(job, chosen.id, nowMs);
            if (!result?.ok) return { ok: false, reason: result?.reason ?? 'no-general', jobName: job.name, generalName: chosen.name };
            return { ok: true, jobName: job.name, generalName: chosen.name };
        }
        const best = this._bestDispatchGeneral(job, nowMs);
        if (!best) return { ok: false, reason: 'no-general', jobName: job.name };
        const result = this.startDispatchJob(job, best.id, nowMs);
        if (!result?.ok) return { ok: false, reason: result?.reason ?? 'no-general', jobName: job.name };
        return { ok: true, jobName: job.name, generalName: best.generalName };
    }

    /** 結算到期的派遣，每筆寫 DISPATCH 日誌（§G 完成句）；回傳本次完成的任務。 */
    public settleDispatchJobs(nowMs: number, grantGold: (amount: number) => void = () => {}): CompletedDispatchJob[] {
        const settled = settleDueDispatches(this._dispatch, nowMs);
        this._dispatch = settled.state;
        const roster = this._roster.getAll();
        for (const job of settled.completed) {
            const name = roster.find((g) => g.id === job.generalId)?.name ?? job.generalId;
            // 先入帳再寫日誌，寫的才是實際拿到的數量
            const gained = this._grantDispatchReward(job, grantGold);
            this.recordJournal({
                entryId: `DISPATCH_JOB-${this._journal.entries.length + 1}`,
                timestamp: seasonJournalTimestamp(this._clock.state),
                category: 'DISPATCH',
                relatedGeneralUids: [job.generalId],
                priority: DISPATCH_JOURNAL_PRIORITY[job.quality],
                summary: dispatchCompleteLine(name, job.name, gained),
                summaryKey: DISPATCH_COMPLETE_KEY,
                summaryArgs: dispatchCompleteArgs(name, job.name, gained),
            });
        }
        return settled.completed;
    }

    /** 派遣完成發獎（PROG-2-1182）：糧草、名聲有上限直接入帳；黃金交呼叫端錢包（同內政任務）。回傳實際入帳的文字；清單外的任務沒有結構化獎勵，沿用原文字。 */
    private _grantDispatchReward(job: CompletedDispatchJob, grantGold: (amount: number) => void): string {
        const reward = findDispatchJob(job.jobId)?.reward;
        if (!reward) return job.rewardText;
        const amount = dispatchRewardAmount(reward, job.quality);
        if (amount <= 0) return dispatchGainText(reward.resource, 0);
        if (reward.resource === 'food') {
            const before = this._military.food;
            this._military = { ...this._military, food: Math.min(this._military.foodCap, this._military.food + amount) };
            return dispatchGainText('food', Math.max(0, this._military.food - before));
        }
        if (reward.resource === 'fame') {
            return dispatchGainText('fame', this.creditFame(amount));
        }
        grantGold(amount);
        return dispatchGainText('gold', amount);
    }

    /** 記一筆玩家行為（三國日報的素材，只留 24h 內）；其他系統的採集點也走這裡。時間預設為最近一次登入時間（未登入為 0）。 */
    public recordPlayerLog(type: PlayerLogType, resource?: string, atMs: number = this._dailyNews.lastLoginMs ?? 0, amount?: number): void {
        const entry: PlayerLogEntry = { type, at: atMs };
        if (resource) entry.resource = resource;
        if (amount !== undefined && amount > 0) entry.amount = Math.floor(amount);
        this._playerLogs = appendPlayerLog(this._playerLogs, entry);
    }

    /** 目前可復仇取回的缺口數量（RET-05）；沒有可取回的紀錄時為 0 */
    public get revengeRecoverable(): number {
        const index = this._shortageLogIndex();
        return index < 0 ? 0 : this._playerLogs[index].amount ?? 0;
    }

    /** 最近一筆帶數量的缺糧紀錄索引（RET-05），沒有時回 -1 */
    private _shortageLogIndex(): number {
        for (let i = this._playerLogs.length - 1; i >= 0; i--) {
            const log = this._playerLogs[i];
            if (log.type === 'RESOURCE_LOW' && log.amount !== undefined) return i;
        }
        return -1;
    }

    /**
     * 復仇取回（RET-05）：消耗最近一筆帶數量的缺糧紀錄，依 pct（5~20）取回糧草，不超過糧草上限。
     * 沒有可取回的紀錄時回傳 0；被消耗的紀錄不會再取回第二次。
     */
    public claimRevengeRecovery(pct: number): number {
        const index = this._shortageLogIndex();
        if (index < 0) return 0;
        const recovered = revengeRecoverAmount(this._playerLogs[index].amount ?? 0, pct);
        this._playerLogs = this._playerLogs.filter((_, i) => i !== index);
        this._military = { ...this._military, food: Math.min(this._military.foodCap, this._military.food + recovered) };
        return recovered;
    }

    /** 前 24h 的行為紀錄（複本） */
    public get playerLogs(): PlayerLogEntry[] {
        return this._playerLogs.map((log) => ({ ...log }));
    }

    /** 今日三國日報（複本） */
    public get dailyNews(): DailyNewsState {
        return {
            lastGeneratedDay: this._dailyNews.lastGeneratedDay, lastLoginMs: this._dailyNews.lastLoginMs, news: this._dailyNews.news.map((n) => ({ ...n })),
            ...(this._dailyNews.recentTemplateIds ? { recentTemplateIds: [...this._dailyNews.recentTemplateIds] } : {}),
            ...(this._dailyNews.worldNews ? { worldNews: this._dailyNews.worldNews } : {}),
            ...(this._dailyNews.seasonDeeds ? { seasonDeeds: this._dailyNews.seasonDeeds } : {}),
        };
    }

    /** 主公小事計數：本季一件行為加一次（DailyLordNews） */
    private _bumpLordDeed(key: LordDeedKey): void {
        this._dailyNews = { ...this._dailyNews, seasonDeeds: bumpSeasonDeed(this._dailyNews.seasonDeeds, this._practiceSeasonKey(), key) };
    }
    /** 外部行為（雜貨鋪買賣等）記一件主公小事 */
    public recordLordDeed(key: LordDeedKey): void {
        this._bumpLordDeed(key);
    }

    public markDailyNewsRead(indices?: readonly number[]): void {
        this._dailyNews = markDailyNewsRead(this._dailyNews, indices);
    }

    /** 晨報（複本） */
    public get morningReport(): MorningReportState {
        return copyMorningReport(this._morningReport);
    }

    /** 今天晨報之後新增、留到隔天晨報的日誌數；大廳晨報入口的紅點（裁決 11/09 第 7 題） */
    public get pendingMorningJournalCount(): number {
        return pendingMorningJournalCount(this._morningReport, this._journal.entries);
    }

    /** 打開晨報派遣板：紅點熄滅（PROG-2-2203 修正看過不熄）；不存檔，下次存檔一併寫入 */
    public markJournalHubSeen(): void {
        this._morningReport = markJournalHubSeen(this._morningReport, this._journal.entries);
    }

    /** 未讀時為 [開頭句, 每則摘要]，否則空陣列 */
    public get morningReportLines(): string[] {
        return morningReportLines(this._morningReport);
    }

    public markMorningReportRead(): void {
        this._morningReport = markMorningReportRead(this._morningReport);
    }

    /** 告別信收件匣（唯讀副本）。 */
    public get farewellLetters(): FarewellLetter[] {
        return this._farewellLetters.map(l => ({ ...l }));
    }

    /** 季報紀要信箱（唯讀副本，PROG-2-10068）。 */
    public get seasonDigest(): SeasonDigestNote[] {
        return this._seasonDigest.map((n) => ({ ...n, args: [...n.args] }));
    }

    /** 寫入紀要（同 id 不重複）；不自動存檔，由換季後的存檔帶走。回傳這次真正新增的則數。 */
    public fileSeasonDigest(notes: readonly SeasonDigestNote[]): number {
        const had = new Set(this._seasonDigest.map((n) => n.id));
        let added = 0;
        for (const note of notes) {
            if (had.has(note.id)) continue;
            had.add(note.id);
            added += 1;
            this._seasonDigest = appendSeasonDigest(this._seasonDigest, note);
        }
        return added;
    }

    /** 開信箱算看過：紅點熄滅。 */
    public markSeasonDigestRead(id: string): void {
        this._seasonDigest = markSeasonDigestRead(this._seasonDigest, id);
    }

    /** 「知道了」：紀要移出信箱。 */
    public dismissSeasonDigest(id: string): void {
        // 今天的日報紀要按「知道了」＝不看了：用日報原有的已讀欄記下，重開遊戲不再收一次
        const note = this._seasonDigest.find((n) => n.id === id);
        const d = new Date();
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (note?.kind === 'daily' && note.args[0] === today) {
            this.markDailyNewsRead();
            this.markMorningReportRead();
        }
        this._seasonDigest = this._seasonDigest.filter((n) => n.id !== id);
    }

    /** 標記告別信已讀；找不到 ID 時不變動。 */
    public readFarewellLetter(id: string): void {
        this._farewellLetters = markFarewellLetterRead(this._farewellLetters, id);
    }

    /** 內政任務格的武將指派（唯讀副本，GOV-04）。 */
    public get governanceAssignments(): GovernanceAssignment[] {
        return this._governance.map(a => ({ ...a }));
    }

    /** 指派武將到內政任務格（GOV-04）；被拒絕時不改動狀態。 */
    public assignGovernor(task: string, generalUid: string, maxSlots: number = this.maxTaskSlots): GovernanceResult {
        const general = this._roster.getAll().find((g) => g.id === generalUid);
        // 退隱轉教官卡的人還在名冊裡，但不能再當主事
        if (!general || isCaptive(general) || (general as { isMentorCard?: boolean }).isMentorCard) return { ok: false, reason: 'invalid-general', assignments: this.governanceAssignments };
        // 占用矩陣：學府修業、教官指派擋太守；哺乳、待產放行（PROG-2-9482）
        if (this._assignBlocked(generalUid, 'gov')) return { ok: false, reason: 'occupied', assignments: this.governanceAssignments };
        // SPI-13 Q51：未滿 15 歲只能做低效內政
        if (!domesticAssignmentFor(general.age, task).ok) return { ok: false, reason: 'child-only-low-efficiency', assignments: this.governanceAssignments };
        const result = assignGovernanceGeneral(this._governance, task, generalUid, maxSlots);
        if (result.ok) this._governance = result.assignments;
        return result;
    }

    /** 內政任務格指派武將的屬性（§F 產出公式用）；未指派或武將已不在名冊時回傳 null。 */
    public domesticGovernorStats(task: string): DomesticStats | null {
        const uid = this._governance.find((a) => a.task === task)?.generalUid;
        const general = uid ? this._roster.getAll().find((g) => g.id === uid) : undefined;
        if (!general) return null;
        const stats = this.domesticStatsOf(general);
        const assignment = domesticAssignmentFor(general.age, task);
        const efficiency = assignment.ok ? assignment.efficiency : 0;
        if (efficiency === 1) return stats;
        // 幼兒做低效內政：屬性打折後再進產出公式
        return { str: stats.str * efficiency, int: stats.int * efficiency, pol: stats.pol * efficiency, cha: stats.cha * efficiency };
    }

    /** 名冊武將的百分制唯讀複本（給計算用，不可寫回） */
    private _percentGeneral(generalId: string): GeneralConfig | undefined {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        return general ? percentView(general) : undefined;
    }

    /** 武將的內政用屬性（頂層欄位優先，舊資料退回 stats 子物件）。 */
    public domesticStatsOf(source: GeneralConfig): DomesticStats {
        const general = percentView(source);
        return {
            str: general.str ?? general.stats?.str ?? 0,
            int: general.int ?? general.stats?.int ?? 0,
            pol: general.pol ?? general.stats?.pol ?? 0,
            cha: general.cha ?? general.stats?.cha ?? 0,
        };
    }

    // ---- 子嗣郡城縣令（領地治理 §E #9，PROG-2-1162）----
    private _magistrateUid: string | null = null;

    /** 擔任郡城縣令的子嗣 id；沒有時為 null */
    public get magistrateUid(): string | null {
        return this._magistrateUid;
    }

    /** 指派或卸下郡城縣令；只有名冊中存活、滿 SORTIE_MIN_AGE 歲的子嗣可擔任，失敗時不改狀態 */
    public setMagistrate(uid: string | null): boolean {
        if (uid === null) {
            this._magistrateUid = null;
            return true;
        }
        const general = this._roster.getAll().find((g) => g.id === uid);
        if (!general || general.status === 'dead' || (general as { isMentorCard?: boolean }).isMentorCard || !isDescendant(general as GeneralConfig & { fatherId?: string; motherId?: string })
            || isUnderOfficeAge(general.age)) return false;
        this._magistrateUid = uid;
        return true;
    }

    /** 目前縣令的黃金產出加成比例（沒有縣令時為 0） */
    public get magistrateGoldBonus(): number {
        const general = this._magistrateUid ? this._roster.getAll().find((g) => g.id === this._magistrateUid) : undefined;
        return general ? magistrateGoldBonus(this.domesticStatsOf(general).pol) : 0;
    }

    // ---- 自動治理（領地治理 §E #4/#7 Auto_Mode，PROG-2-1161）----
    private _autoGovernance = false;

    /** 自動治理是否開啟；開啟時每季結算後自動補上空的內政任務格 */
    public get autoGovernance(): boolean {
        return this._autoGovernance;
    }

    /** 切換自動治理；開啟時立即補一次空格。回傳這次補了幾格 */
    public setAutoGovernance(on: boolean): number {
        this._autoGovernance = on;
        return on ? this._fillAutoGovernance() : 0;
    }

    /** 空格依 §F 親和度補上閒置武將（PROG-2-1160 同一規則）；已有主事的格子不動 */
    private _fillAutoGovernance(): number {
        const candidates = this._roster.getAll()
            // 自動治理不派幼兒（Q51 只許低效內政，留給玩家手動指派）
            .filter((general) => general.status !== 'dead' && !(general as { isMentorCard?: boolean }).isMentorCard && !isCaptive(general) && !this._assignBlocked(general.id, 'gov') && !(typeof general.age === 'number' && general.age < CHILD_ASSIGNMENT_AGE))
            .map((general) => ({ id: general.id, stats: this.domesticStatsOf(general) }));
        const picks = planAutoGovernance(candidates, (task) => this._governance.find((a) => a.task === task)?.generalUid ?? null);
        let filled = 0;
        for (const pick of picks) {
            const result = assignGovernanceGeneral(this._governance, pick.task, pick.generalUid, this.maxTaskSlots);
            if (!result.ok) continue;
            this._governance = result.assignments;
            filled += 1;
        }
        return filled;
    }

    /** 內政畫面與建議共用的庫存、上限，以及下一級太守府要的黃金（已滿級為 null） */
    public get domesticLedger(): { stock: DomesticStock; caps: DomesticCaps; upgradeGold: number | null } {
        const nextLevel = Math.max(this._territoryLevel, this._pendingTerritoryLevel ?? 0) + 1;
        return {
            stock: { food: this._military.food, gold: this._missionWallet?.gold() ?? 0, fame: this._fame, cityTroops: this._military.cityTroops },
            caps: { food: this._military.foodCap, gold: Infinity, fame: BASE_RESOURCE_CAPS.fame, cityTroops: this._military.cityTroopsCap },
            upgradeGold: nextLevel <= TERRITORY_MAX_LEVEL ? territoryUpgradeCost(nextLevel).gold : null,
        };
    }

    /** 這個人現在不能當主事的原因；與 assignGovernor 的擋法一致，可以派時為 null */
    public domesticBlockOf(uid: string): DomesticPickBlock | null {
        if (isCaptive(this._roster.getAll().find((g) => g.id === uid))) return 'captive';
        const kind = this._occupancy.checkAssign(uid, 'gov', MATRIX_GATED_KINDS).blockedBy?.kind;
        return !kind ? null : kind === 'academy' ? 'academy' : kind === 'mentorAssign' ? 'mentor' : 'occupied';
    }

    /**
     * 主事舉手建議這季做哪一項（PROG-2-12384）：開關開著、這季還沒做、至少一位主事在位才有。
     * 畫面的舉手條與換季自動執行共用這一份，兩邊不會講不同的答案。
     */
    public get domesticSuggestion(): DomesticSuggestion | null {
        const season = this._clock.state.totalSeasonsElapsed;
        if (!this._autoGovernance || this._domesticLog.lastSeason === season) return null;
        const uidOf = (task: DomesticTaskId): string | null => this._governance.find((a) => a.task === task)?.generalUid ?? null;
        const raiserTask = domesticRaiserTask(season, (task) => this.domesticGovernorStats(task) !== null);
        if (!raiserTask) return null;
        const pick = adviseDomesticTask({
            ...this.domesticLedger,
            outputOf: (task) => domesticOutputFor(task, this.domesticGovernorStats(task), this.magistrateGoldBonus, this.domesticOutputMultiplier(task)).amount,
            multiplierOf: (task) => this.domesticOutputMultiplier(task),
            // 錢包還沒接上時不建議賺黃金，免得收入沒地方放
            unavailable: (task) => DOMESTIC_TASK_OUTPUT[task].resource === 'gold' && !this._missionWallet,
        });
        return pick ? { ...pick, raiserUid: uidOf(raiserTask)!, governorUid: uidOf(pick.task) } : null;
    }

    /**
     * 登記「選一項內政」的執行方式：大廳傳入與手動按按鈕同一條路，黃金入帳只有那一個地方。
     * 沒登記（還沒進過大廳）時，換季不會自動做內政。
     */
    public bindDomesticRunner(run: (task: DomesticTaskId) => Promise<DomesticTaskResult>): void {
        this._domesticRunner = run;
    }

    private _domesticRunner: ((task: DomesticTaskId) => Promise<DomesticTaskResult>) | null = null;

    /**
     * 換季前呼叫：玩家整季沒理舉手，就照建議做一次。與手動選擇走同一條路，
     * 由 domesticLog 擋下同季重複，並在推進時間前先存檔，重載不會再發一次。
     */
    private async _runSuggestedDomestic(): Promise<AutoDomesticReport | undefined> {
        const suggestion = this.domesticSuggestion;
        if (!suggestion || !this._domesticRunner) return undefined;
        const nameOf = (uid: string): string => this._roster.getAll().find((g) => g.id === uid)?.name ?? uid;
        const raiserName = nameOf(suggestion.raiserUid);
        const governorName = suggestion.governorUid ? nameOf(suggestion.governorUid) : null;
        const result = await this._domesticRunner(suggestion.task);
        if (!result.ok || !result.output) return undefined;
        return { task: suggestion.task, resource: result.output.resource, amount: result.granted, raiserName, governorName };
    }

    /** 卸下內政任務格的武將（GOV-04）。 */
    public unassignGovernor(task: DomesticTaskId): void {
        this._governance = removeGovernanceAssignment(this._governance, task).assignments;
    }

    /** 太守府等級（GOV-08）。 */
    public get territoryLevel(): number {
        return this._territoryLevel;
    }

    /** 已下單、季結後生效的升級目標等級；沒有時為 null（GOV-08）。 */
    public get pendingTerritoryLevel(): number | null {
        return this._pendingTerritoryLevel;
    }

    /** 目前等級的內政任務格數（GOV-08）。 */
    public get maxTaskSlots(): number {
        return maxTaskSlotsForLevel(this._territoryLevel);
    }

    /**
     * 太守府升級下單（GOV-08）：先檢查等級、待生效與糧草，再請呼叫端錢包扣黃金；
     * 全部成功才扣糧草並記為待生效，季結時升級。被拒絕時不改動狀態。
     */
    public orderTerritoryUpgrade(spendGold: (amount: number) => boolean): TerritoryUpgradePlan {
        const plan = planTerritoryUpgrade(this._territoryLevel, this._pendingTerritoryLevel, this._military.food);
        if (!plan.ok) return plan;
        if (!spendGold(plan.cost.gold)) return { ...plan, ok: false, reason: 'insufficient-gold' };
        this._military = { ...this._military, food: this._military.food - plan.cost.food };
        this._pendingTerritoryLevel = plan.targetLevel;
        return plan;
    }

    /**
     * 沙盤插旗的每季好處（PROG-2-10095，預覽版）：沒安裝效果表時什麼都不做。
     * 兵源上限每次由太守府等級重算，不會越疊越高。
     */
    private _settleSandtableFlags(): void {
        if (!sandtableEffectTable()) return;
        const bonus = sandtableBonus(this._sandtableMarkerTerritories);
        this._military = {
            ...this._military,
            food: Math.max(this._military.food, Math.min(this._military.foodCap, this._military.food + bonus.grain_per_season)),
            cityTroopsCap: Math.floor(troopCapOfLevel(this._territoryLevel) * (1 + bonus.recruit_pct / 100)),
        };
        if (bonus.fame_per_season > 0) this.creditFame(bonus.fame_per_season);
    }

    /** 季結時套用待生效的升級（GOV-08）。 */
    private applyPendingTerritoryUpgrade(): void {
        if (this._pendingTerritoryLevel === null) return;
        this._territoryLevel = this._pendingTerritoryLevel;
        this._pendingTerritoryLevel = null;
        // 兵源上限跟著等級走；現有兵不變
        this._military = { ...this._military, cityTroopsCap: troopCapOfLevel(this._territoryLevel) };
    }

    /** 設定領地清單（含主城），供領地資料載入或測試使用（GOV-09）。 */
    public setTerritories(territories: readonly KeepTerritory[]): void {
        this._territories = territories.map(t => ({ ...t }));
    }

    /** 領地清單（唯讀副本，GOV-09）。 */
    public get territories(): KeepTerritory[] {
        return this._territories.map(t => ({ ...t }));
    }

    /** 外圍領地失守（GOV-09）；主城拒絕，被拒絕時不改動狀態。 */
    public loseTerritory(territoryId: string): TerritoryLossResult {
        const result = attemptTerritoryLoss(this._territories, territoryId);
        if (result.ok) this._territories = result.territories;
        return result;
    }

    /** 背水一戰加成（GOV-09）：領地只剩主城時防禦 ×2、兵力生產 +50%。 */
    public get lastStand(): LastStandModifiers {
        return lastStandModifiers(this._territories);
    }

    /**
     * 季結自動寫日誌（PROG-2-0976）：每個結束的季寫一筆 SYSTEM 條目，列出該季有戰損報告的武將。
     * 同一季重複結算時 ID 重複，寫入會被拒絕，不會寫兩筆。
     */
    private recordSeasonJournal(ended: GameTimeState, reports: readonly QuarterlyBattleReportRow[]): void {
        this.recordJournal({
            entryId: `SEASON-${ended.totalSeasonsElapsed}`,
            timestamp: seasonJournalTimestamp(ended),
            category: 'SYSTEM',
            relatedGeneralUids: reports.map(r => r.generalId),
            priority: SEASON_JOURNAL_PRIORITY,
            summary: `${formatSeasonLabel(ended)}結算。`,
        });
    }

    /** 名冊內的武將轉成日誌主體；名冊外（例如內建 demo 武將）略過。 */
    private _journalSubjects(uids: readonly string[]): JournalEventSubject[] {
        const roster = this._roster.getAll();
        return uids.flatMap((uid) => {
            const general = roster.find((g) => g.id === uid);
            return general ? [{ uid, name: general.name }] : [];
        });
    }

    /** 老死與燃壽死亡都算入祀絕筆（doc_spec_0312 §5.3，PROG-2-2107）；亡者要從季結移除前的名冊找 */
    private _recordDeathEpitaphs(before: readonly GeneralConfig[], events: readonly AgingEvent[]): void {
        for (const event of events) {
            const dead = event.type === 'died' ? before.find((g) => g.id === event.generalId) : undefined;
            if (dead) this._recordEpitaph(dead, 'natural');
        }
    }

    private _recordEpitaph(general: GeneralConfig, cause: 'retire' | 'natural' | 'battle'): void {
        const entry = epitaphJournalEntry(general, cause, this._journal.entries.length + 1, seasonJournalTimestamp(this._clock.state));
        if (entry) this.recordJournal(entry);
    }

    /** 立春名士占卜（doc_spec_0312 §2，PROG-2-2106）：符合門檻的子嗣各寫一則日誌，回傳換季通知要顯示的台詞 */
    private _recordChildOmens(): string[] {
        return dueChildOmens(this._roster.getAll(), this._factorDictionary).map((notice) => {
            this.recordJournal({
                entryId: `CHILD_OMEN-${this._journal.entries.length + 1}`,
                timestamp: seasonJournalTimestamp(this._clock.state),
                category: 'GROWTH',
                relatedGeneralUids: [notice.childId],
                priority: CHILD_OMEN_JOURNAL_PRIORITY,
                summary: notice.line,
            });
            return notice.line;
        });
    }

    /** 事件寫入日誌（PROG-2-1175）：時間沿用季度日誌的遊戲時間，ID 用目前條目數 +1。 */
    private _recordEventJournal(kind: JournalEventKind, subjects: readonly JournalEventSubject[]): void {
        const seq = this._journal.entries.length + 1;
        const input = buildJournalEvent(kind, subjects, seq, seasonJournalTimestamp(this._clock.state));
        if (!input) return;
        // 日誌反應（JRN-04，PROG-2-1404）：以第一位相關武將的名字與條目序號決定台詞，失敗時回退
        const reaction = journalReactionLine(input, subjects[0].name ?? '', seq, this._journalMindHint(subjects[0].uid));
        this.recordJournal({ ...input, reaction });
    }

    /** 寫入武將日誌（JRN-01）；被拒絕時不改動狀態。 */
    public recordJournal(input: JournalEntryInput): JournalWriteResult {
        const result = appendJournalEntry(this._journal, input);
        if (result.ok) this._journal = result.state;
        return result;
    }

    /** 依武將與類別查詢日誌（JRN-01），新到舊。 */
    public queryJournal(query: JournalQuery = {}): JournalEntry[] {
        return queryJournal(this._journal, query);
    }

    /**
     * 官職經驗入帳（OFC-03）：依任務結果算經驗（F-1）並晉升，回傳這次新解鎖的階位（由低到高）。
     * 只升不降；天下大亂不會動到官職（F-3）。
     */
    public gainOfficerExp(task: OfficerTaskResult, epochMs: number = Date.now()): number[] {
        const monthlyCardActive = monthlyCardDaysLeft(this._monthlyCard, epochMs) > 0;
        const result = addOfficerExp(this._officerState, boostedOfficerExp(calcOfficerExpGain(task), monthlyCardActive));
        this._officerState = result.state;
        this._recordSandtableUnlockReached();
        for (const tier of result.promotedTiers) this._seasonActivity.officerPromotions.push(rankTitleOf(tier));
        return result.promotedTiers;
    }

    /**
     * 大廳任務結算（OFC-08）：任務完成或失敗都會入帳官職經驗；晉升時發出 OfficerPromoted。
     * 無法對應的任務（未知難度或無對應牆）不入帳，回傳空陣列。
     */
    public settleHallMission(outcome: HallMissionOutcome): number[] {
        for (const pid of outcome.participantIds ?? []) {
            this._noteLordBond(pid, { kind: 'task', target: outcome.taskId ?? '', result: outcome.success ? 'success' : 'fail' });
        }
        const task = hallMissionToOfficerTask(outcome);
        if (!task) return [];
        const promoted = this.gainOfficerExp(task);
        if (promoted.length > 0) {
            this._emit(GAME_SESSION_EVENTS.OfficerPromoted, { tiers: promoted });
        }
        return promoted;
    }

    /**
     * 大廳任務派遣（暫定即時結算）：通過派遣條件後指派武將，再依成敗結算官職經驗。
     * 阻擋時不指派、不結算。
     */
    public async dispatchHallTask(
        task: HallGateTask,
        board: HallBoardKey,
        player: Readonly<HallPlayerState>,
        generalId: string | null,
        generalPower: number,
    ): Promise<HallDispatchResult> {
        const result = resolveHallDispatch(task, player, board, generalId, generalPower);
        if (!result.ok || generalId === null) return result;
        const assigned = await this.assignHallTask(task.Task_ID, generalId);
        if (!assigned) return { ok: false, reason: 'NO_GENERAL' };
        this.settleHallMission({ ...result.outcome, taskId: task.Task_ID, participantIds: [generalId] });
        // 場景戰法唯一來源是軍事任務（doc_spec_0039 B-1）：任務成功才記，下一場戰鬥判定
        const sceneGambit = result.outcome.success ? pendingSceneGambitOfTask(task) : null;
        if (sceneGambit) this._pendingSceneGambit = sceneGambit;
        this._awardGeneralFame(generalId, hallMissionFameGain(result.outcome));
        this._recordEventJournal(result.outcome.success ? 'DISPATCH_SUCCESS' : 'DISPATCH_FAIL', this._journalSubjects([generalId]));
        noteEventCues(() => [{ kind: result.outcome.success ? 'praised' : 'blamed', speakers: [generalId] }]);
        this._recordMindTask({ taskId: `hall-task:${task.Task_ID}`, generalIds: [generalId], success: result.outcome.success, label: `${MIND_BOARD_LABEL[board]}差事`, tags: [board], difficulty: task.Difficulty });
        // 任務結束：同一任務若有未結算的委任紀錄，一併結清（PROG-2-1008）
        await this.settleHallAssign(task.Task_ID, result.outcome.success ? 'success' : 'failure', new Date().toISOString());
        return result;
    }

    /** 等下一場戰鬥判定的場景戰法（SCN-04）；沒有時為 null */
    public get pendingSceneGambit(): PendingSceneGambit | null {
        return this._pendingSceneGambit ? { ...this._pendingSceneGambit } : null;
    }

    /** 出征編制的「任務戰法加成」勾選（裁決 11/09 第 12 題）；沒有待發動時回傳 false */
    public async setPendingSceneGambitArmed(armed: boolean): Promise<boolean> {
        const pending = this._pendingSceneGambit;
        if (!pending) return false;
        if (armed) delete pending.disarmed;
        else pending.disarmed = true;
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 待發動的場景戰法是否確定過不了智力／情報門檻（門檻固定、不擲骰）；只讀 */
    public sceneGambitBlocked(generalId: string): boolean {
        const pending = this._pendingSceneGambit;
        return !!pending && this._previewSceneGambit(pending.tactic, generalId, 0).kind === 'blocked';
    }

    private _previewSceneGambit(tactic: BattleTactic, generalId: string, roll: number): SceneGambitOutcome {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        return resolveSceneGambit(tactic, (general ? percentStatOf(general, 'int') : undefined) ?? 0, this.intel, roll);
    }

    /**
     * 開戰前判定場景戰法（SCN-04）：未達門檻保留到下一場，擲過骰就用掉。
     * 取消勾選時不判定、不用掉，視同本場沒有。
     * 發動者是本場主將；情報用玩家目前的情報值。沒有待發動時回傳 null。
     */
    public async resolvePendingSceneGambit(generalId: string, roll: () => number = Math.random): Promise<SceneGambitOutcome | null> {
        const pending = this._pendingSceneGambit;
        if (!pending || pending.disarmed) return null;
        const outcome = this._previewSceneGambit(pending.tactic, generalId, roll());
        if (outcome.kind === 'blocked') return outcome;
        this._pendingSceneGambit = null;
        if (this._autoSave && this._save) await this.save();
        return outcome;
    }

    // ── 大廳任務（PROG-2-9148）：規則與狀態都在 OfflineMissionService，GameSession 只當「宿主」────────
    // 宿主提供：真實名冊（含不可派原因）、錢包與糧草兵源、武將記憶、帳本入帳（資源／經驗／名聲／民心／場景戰法）、心智與日誌。

    /** 任務資料包（資料表、定義、板子規則）；LobbyScene／ServiceLoader 載入後綁定 */
    private _missionData: MissionDataBundle | null = null;
    private _missionService: OfflineMissionService | null = null;
    private _missionWallet: HallMissionWallet | null = null;
    /** 錢包還沒綁上時的戰勝黃金：只記在記憶體，綁上後補發一次；換檔／開新局作廢，關掉遊戲就沒了 */
    private _unpaidBattleGold = 0;
    /** 讀檔進來、等資料綁定後才能還原或遷移的存檔：v2 直接用；舊檔（hallMissions／hallIntel／hallWaitSeasons）綁定時遷移，進行中任務不遺失 */
    private _missionPending: { save: unknown; legacy: { hallMissions: unknown; hallIntel: unknown; hallWaitSeasons: unknown } | null } | null = null;
    /** 換季結算期間累積的實際入帳量（已截斷）與每筆任務的入帳；結算結束清空 */
    private _missionSettleGains = { grain: 0, gold: 0, silver: 0, generalExp: 0 };
    private _missionSettleByMission = new Map<string, { grain: number; gold: number; silver: number; troops: number; generalExp: number; fame: number; officerExp: number }>();
    private _missionLedgerSeen = { fame: false, morale: false, sceneGambit: false };
    /** 換季結算期間每筆任務帶來的友誼變化（任務 id → 實際寫入的友誼合計），給季報行尾顯示；結算結束清空（PROG-2-9965） */
    private _missionSettleFriendship = new Map<string, number>();
    private _missionMindCache: GeneralMindSave['ledger'] | null = null;
    private _missionRequestSeq = 0;

    /** 任務服務（資料尚未綁定時為 null）；UI 與測試一律經這個接口 */
    public get missionService(): IMissionService | null {
        return this._missionService;
    }

    /** 任務資料包（含牆別／主題標籤），給 UI 轉接用 */
    public get missionData(): Readonly<MissionDataBundle> | null {
        return this._missionData;
    }

    /** 大廳任務是否已可用（資料已綁定且服務已建立） */
    public get hallMissionsReady(): boolean {
        return this._missionService !== null;
    }

    /** 產生一個新的請求代號（冪等鍵）：同一次操作用同一個代號重送不會重複扣款 */
    public nextMissionRequestId(prefix = 'm'): string {
        this._missionRequestSeq += 1;
        return `${prefix}-${this._clock.state.totalSeasonsElapsed}-${this._missionRequestSeq}-${Math.floor(this._random() * 1e9)}`;
    }

    /**
     * 綁定任務資料包與黃金錢包，建立任務服務並還原存檔（v2 直接用、舊檔遷移、新局產生）；
     * 回傳 true 表示這次有產生或遷移任務（呼叫端可順便存檔）。重複呼叫只更新錢包。
     */
    public bindMissionData(bundle: MissionDataBundle, wallet: HallMissionWallet): boolean {
        this._missionData = bundle;
        this._missionWallet = wallet;
        const owed = this._unpaidBattleGold;
        this._unpaidBattleGold = 0;
        if (owed > 0) wallet.grant(owed);
        if (this._missionService) return false;
        return this._installMissionService();
    }

    /** 以目前的待還原存檔建立服務；沒有存檔就是新局 */
    private _installMissionService(): boolean {
        const data = this._missionData;
        if (!data) return false;
        // 任務板讀失敗（空板）：不建服務、不產生、不遷移；存檔的任務原樣保留（待還原），等下次載入成功再照常產生
        if (data.boardsDegraded) return false;
        const season = this._clock.state.totalSeasonsElapsed;
        const pending = this._missionPending;
        this._missionPending = null;
        let snapshot: MissionSaveV2 | null = pending ? normalizeMissionSave(pending.save, data.balance.recordLimit) : null;
        let changed = false;
        if (!snapshot && pending?.legacy) {
            const migrated = migrateLegacyHallMissions({
                ...pending.legacy, season, fallbackSeed: this._missionSeedNow(), legacyIndex: data.legacyIndex, defs: data.defs,
                recordLimit: data.balance.recordLimit,
            });
            snapshot = migrated.save;
            changed = true;
            // 舊的指派鏡像：進行中任務改由服務持有，鏡像條目清掉，結算後才不會殘留
            const mirrored = new Set(migrated.save.missions.map((m) => m.id));
            const kept: Record<string, string> = {};
            for (const [taskId, generalId] of Object.entries(this._hallAssignments)) if (!mirrored.has(taskId)) kept[taskId] = generalId;
            this._hallAssignments = kept;
        }
        const service = new OfflineMissionService(data, this._missionHost(), snapshot, this._missionSeedNow());
        this._missionService = service;
        // 讀回的 v2 存檔照原樣還原，不補板：板子的補充只在換季結算（refill）與新局／舊檔遷移時發生，
        // 否則派出任務後讀檔會多冒出一張任務卡，與存檔前的牆不一致
        if (!snapshot || changed) {
            if (service.ensureBoards()) changed = true;
        }
        return changed || !snapshot;
    }

    private _missionSeedNow(): number {
        return hashText(`mission|${this._seeded.snapshot().state}|${this._clock.state.totalSeasonsElapsed}`) >>> 0;
    }

    /** 任務可動用的資源庫存：糧草、城市兵源（軍備帳）、金（國家公庫，轉蛋錢包）與銀兩（家族帳本）；金與銀兩各自獨立 */
    public hallMissionStock(): { grain: number; gold: number; silver: number; troops: number } {
        return { grain: this._military.food, gold: this._missionWallet?.gold() ?? 0, silver: this.silverLedger.silverBalance(), troops: this._military.cityTroops };
    }

    /** 武將記憶累計（任務心智累計器）的快取：心智有寫入時清掉，同一次畫面查詢不重複複製整份心智 */
    private _mindWrite(): IGeneralMindService {
        this._missionMindCache = null;
        return this.mind;
    }

    private _missionLedgerOf(generalId: string): MemoryLedgerLike | undefined {
        if (!this._missionMindCache) this._missionMindCache = this.mind.snapshot().ledger;
        return this._missionMindCache[generalId] as MemoryLedgerLike | undefined;
    }

    /** 正在出任務的武將 id（出征編隊顯示「出任務中」用） */
    public hallBusyGeneralIds(): string[] {
        return this._missionService ? this._missionService.busyGeneralIds() : [];
    }

    /** 任務回來的季序；已到期或查不到回 null（不編時間） */
    private _missionBackSeason(generalId: string): number | null {
        const season = this._missionService?.returnSeasons()[generalId];
        return season !== undefined && season > this._clock.state.totalSeasonsElapsed ? season : null;
    }

    /** 「幾小時後回來」的顯示字；ServiceLoader 掛 i18n，沒掛用中文 */
    public backHoursText: (hours: number) => string = (hours) => `約 ${hours} 小時後回來`;

    /** 所有名冊武將在任務判定當下的事實：全員，不可派者附全部原因（任務中、培育中、未畢業、被囚、受傷…） */
    public missionGeneralFacts(): MissionGeneralFacts[] {
        const nurturing = this._nurturingIds();
        return this._rosterRead().map((g) => {
            const reasons = checkDeployable(g, { nurturingIds: nurturing, academyNotRequired: true }).reasons;
            const block: MissionBlock[] = [];
            if (reasons.includes('dead')) block.push('dead');
            if (reasons.includes('captive')) block.push('captive');
            if (reasons.includes('retired-mentor')) block.push('retired');
            if (reasons.includes('not-graduated')) block.push('not-graduated');
            if (reasons.includes('in-nurture')) block.push('nurturing');
            const occupied = this._occupancy.checkAssign(g.id, 'hallMission', MATRIX_GATED_KINDS);
            // 占用矩陣擋下時依占用種類給具體原因（哺乳期、教官），其餘（學府修業等）維持通用原因
            if (!occupied.allowed) block.push(occupied.blockedBy?.kind === 'nursing' ? 'nursing' : occupied.blockedBy?.kind === 'mentorAssign' ? 'mentor' : 'occupied');
            if (this._sortieSupport.strategistUid === g.id || this._sortieSupport.deputyUid === g.id) block.push('on-sortie');
            if (this._travel?.targetId === g.id) block.push('traveling');
            if (this.isLivingInstructor(g.id) && !block.includes('mentor')) block.push('mentor');
            // 派遣板打工中的不能再接任務（先接的算）；已同時進行的舊存檔兩邊照常做完
            const job = this._dispatch.active.find((a) => a.generalId === g.id && a.dueAtMs > Date.now());
            if (job) block.push('working');
            const view = percentView(g);
            const raw = view as unknown as Record<string, unknown>;
            const stat = (key: MissionStatKey): number | undefined => {
                const value = raw[key] ?? view.stats?.[key];
                return typeof value === 'number' ? value : undefined;
            };
            return {
                id: g.id,
                name: g.name,
                power: estimateSortiePower(g),
                vitality: g.vitality ?? g.maxVitality ?? baseVitalityMaxOf(g.gender),
                stats: { str: stat('str'), lea: stat('lea'), int: stat('int'), pol: stat('pol'), cha: stat('cha') },
                tags: [raw.careerClass, raw.role].filter((t): t is string => typeof t === 'string' && t.length > 0),
                block,
                adult: this.isAdultHousehold() && this.isAdultGeneral(g.id),
                ...(job ? { blockNote: this.backHoursText(Math.max(1, Math.ceil((job.dueAtMs - Date.now()) / 3600000))) } : {}),
            };
        });
    }

    /** 實作任務服務需要的宿主能力（離線：直接用 GameSession 的名冊、錢包、心智） */
    private _missionHost(): MissionHostPort {
        const themeLabel = (theme: string): string => this._missionData?.themes.get(theme)?.label ?? theme;
        const wallOfTheme = (theme: string): string | null => this._missionData?.themes.get(theme)?.wall ?? null;
        return {
            season: () => this._clock.state.totalSeasonsElapsed,
            rankTier: () => this.officerUnlocks.tier,
            visibleDifficulties: (tier) => MISSION_DIFFICULTIES.filter((d) => (HALL_DIFFICULTY_MIN_RANK[d as keyof typeof HALL_DIFFICULTY_MIN_RANK] ?? 1) <= Math.max(1, tier)),
            fame: () => this._fame,
            generals: () => this.missionGeneralFacts(),
            eagerGeneralIds: () => new Set(this._rosterRead().filter((g) => this.hallStageProfile(g.id)?.mood === VOLUNTEER_EAGER_MOOD).map((g) => g.id)),
            stock: () => this.hallMissionStock(),
            spend: (cost) => {
                const have = this.hallMissionStock();
                if (have.grain < cost.grain || have.troops < cost.troops || have.gold < cost.gold || have.silver < cost.silver) return false;
                if (cost.gold > 0 && !this._missionWallet?.spend(cost.gold)) return false;
                if (cost.silver > 0 && !this.silverLedger.spendSilver(cost.silver)) {
                    if (cost.gold > 0) this._missionWallet?.grant(cost.gold); // 銀兩扣不動就把剛扣的金退回，不留半套
                    return false;
                }
                this._military = { ...this._military, food: this._military.food - cost.grain, cityTroops: this._military.cityTroops - cost.troops };
                return true;
            },
            drainEnergy: (generalId, amount) => {
                if (amount <= 0) return;
                this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId
                    ? { ...g, vitality: Math.max(0, (g.vitality ?? g.maxVitality ?? baseVitalityMaxOf(g.gender)) - amount) } : g)));
            },
            affinityOf: (generalId, def) => {
                const mood = this.mind.moodOf(generalId, this._mindContext(generalId));
                return affinityFromLedger(this._missionLedgerOf(generalId), def.theme, wallOfTheme(def.theme), mood);
            },
            memoryHintOf: (generalId, def) => memoryHintFromLedger(this._missionLedgerOf(generalId), def.theme, themeLabel(def.theme)),
            applyLedger: (entries, info) => this._applyMissionLedger(entries, info),
            onSettled: (info) => this._onMissionSettled(info),
            // 任務牆派人也算「派一位武將去做事」（和派遣板一樣）
            onDispatched: () => this.reportTodayThree({ type: 'dispatch' }),
            persist: () => {
                if (this._autoSave && this._save) {
                    this.save().catch((error: unknown) => { UCUFLogger.warn(LogCategory.DATA, '[GameSession] 任務狀態存檔失敗', error); });
                }
            },
        };
    }

    /** 帳本入帳：資源截斷在這裡（糧草以軍備帳上限為準）；旗標、連鎖、情報、解鎖、受傷、被俘由服務自己處理 */
    private _applyMissionLedger(entries: readonly MissionLedgerEntry[], info: MissionSettlementInfo): void {
        const caps = this._missionData?.balance.resourceCaps ?? { grain: 10000, gold: 5000, silver: 5000, troops: 3000 };
        const mine = { grain: 0, gold: 0, silver: 0, troops: 0, generalExp: 0, fame: 0, officerExp: 0 };
        this._missionLedgerSeen = { fame: false, morale: false, sceneGambit: false };
        for (const e of entries) {
            switch (e.kind) {
                case 'resource': {
                    if (e.res === 'grain') {
                        if (!Number.isFinite(e.amount)) break; // NaN 不入帳，免得糧草變 NaN
                        const next = Math.max(0, Math.min(Math.min(caps.grain, this._military.foodCap), this._military.food + e.amount));
                        mine.grain += next - this._military.food;
                        this._military = { ...this._military, food: next };
                    } else if (e.res === 'gold') {
                        // 金入國家公庫（轉蛋錢包），不碰家族銀兩
                        if (e.amount > 0) { this._missionWallet?.grant(e.amount); mine.gold += e.amount; }
                        else if (e.amount < 0) { const lost = Math.min(-e.amount, this._missionWallet?.gold() ?? 0); if (lost > 0 && this._missionWallet?.spend(lost)) mine.gold -= lost; }
                    } else if (e.res === 'silver') {
                        if (e.amount > 0) { this.silverLedger.creditSilver(e.amount); mine.silver += e.amount; }
                        else if (e.amount < 0) { const lost = Math.min(-e.amount, this.silverLedger.silverBalance()); if (lost > 0 && this.silverLedger.spendSilver(lost)) mine.silver -= lost; }
                    } else {
                        // 上限看太守府等級，不用任務配表的固定值（否則高等級入帳會把兵削回 3000）
                        if (!Number.isFinite(e.amount)) break; // NaN 不入帳，免得兵源變 NaN
                        const next = Math.max(0, Math.min(this._military.cityTroopsCap, this._military.cityTroops + e.amount));
                        mine.troops += next - this._military.cityTroops;
                        this._military = { ...this._military, cityTroops: next };
                    }
                    break;
                }
                case 'generalExp': {
                    // 武將經驗：名冊目前只有生平功業 EP，每 40 點任務經驗折 1 點 EP（暫定）
                    const ep = Math.floor(e.amount / 40);
                    mine.generalExp += e.amount;
                    if (ep > 0 && e.generalId) {
                        const all = this._roster.getAll();
                        if (all.some((g) => g.id === e.generalId)) this._roster.replaceAll(all.map((g) => (g.id === e.generalId ? withCareerEp(g, ep).general : g)));
                    }
                    break;
                }
                case 'fame':
                    this._missionLedgerSeen.fame = true;
                    // 沒辦成才扣名聲，辦成了不扣；回報寫實際增減的量
                    if (!e.generalId) break;
                    if (e.amount >= 0) mine.fame += this._awardGeneralFame(e.generalId, e.amount);
                    else if (info.tier === 'fail' || info.tier === 'disaster') mine.fame -= this._deductGeneralFame(e.generalId, -e.amount);
                    break;
                case 'morale':
                    this._missionLedgerSeen.morale = true;
                    this._cityEconomy = { ...this._cityEconomy, morale: clampMorale(this._cityEconomy.morale + e.delta) };
                    break;
                case 'sceneGambit': {
                    this._missionLedgerSeen.sceneGambit = true;
                    const gambit = pendingSceneGambitOfTask({ Task_ID: e.missionId, Scene_Gambit: e.id });
                    if (gambit) this._pendingSceneGambit = gambit;
                    break;
                }
                case 'generalState':
                    // 受傷與被俘由服務記狀態（受傷季數）；精力耗盡直接扣武將精力
                    if (e.state === 'exhausted' && e.generalId) {
                        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === e.generalId ? { ...g, vitality: Math.max(0, Math.floor((g.vitality ?? 0) / 2)) } : g)));
                    }
                    break;
                default:
                    // officerExp 由 _onMissionSettled 依難度統一入帳（避免重複）；relation／trait／memoryNote 尚無宿主 handler
                    break;
            }
        }
        this._missionSettleByMission.set(info.missionId, mine);
        this._missionSettleGains = {
            grain: this._missionSettleGains.grain + mine.grain,
            gold: this._missionSettleGains.gold + mine.gold,
            silver: this._missionSettleGains.silver + mine.silver,
            generalExp: this._missionSettleGains.generalExp + mine.generalExp,
        };
    }

    /** 每筆任務結算後：官職經驗、預設名聲、民心特例、場景戰法、日誌、武將心智（任務 id、分支、成敗等級） */
    private _onMissionSettled(info: MissionSettlementInfo): void {
        const success = info.tier === 'critical' || info.tier === 'success';
        const board = (info.wall ?? 'Domestic') as HallBoardKey;
        const mine = this._missionSettleByMission.get(info.missionId);
        const officerExp = this._officerState.officerExp;
        this.settleHallMission({ difficulty: info.difficulty, board, success, taskId: info.defId, participantIds: [info.generalId] });
        if (mine) mine.officerExp = this._officerState.officerExp - officerExp;
        if (!this._missionLedgerSeen.fame) {
            const fame = hallMissionFameGain({ difficulty: info.difficulty, success });
            const gained = this._awardGeneralFame(info.generalId, fame);
            if (mine) mine.fame = gained;
        }
        // 開倉賑濟貧民任務完成：民心 +15（PROG-2-9138）；定義自己帶 morale 效果時不重複加
        if (success && info.legacyTemplateId === RELIEF_MISSION_TEMPLATE_ID && !this._missionLedgerSeen.morale) {
            this._cityEconomy = { ...this._cityEconomy, morale: clampMorale(this._cityEconomy.morale + MORALE_DELTA.reliefMissionDone) };
        }
        if (success && info.sceneGambit && !this._missionLedgerSeen.sceneGambit) {
            const gambit = pendingSceneGambitOfTask({ Task_ID: info.missionId, Scene_Gambit: info.sceneGambit });
            if (gambit) this._pendingSceneGambit = gambit;
        }
        // 友誼（PROG-2-9965）：自告奮勇獲准承擔，加上依結果的行為（大成功／成功／大失敗；一般失敗不扣）
        const friendActions: string[] = [];
        if (info.volunteered) friendActions.push('admin_volunteer_accepted');
        if (info.tier === 'critical') friendActions.push('admin_mission_critical');
        else if (info.tier === 'success') friendActions.push('admin_mission_success');
        else if (info.tier === 'disaster') friendActions.push('admin_mission_disaster');
        let friendGain = 0;
        for (const actionId of friendActions) {
            const applied = this.applyFriendshipAction(actionId, info.generalId);
            if (applied.applied) friendGain += applied.delta;
        }
        this._missionSettleFriendship.set(info.missionId, friendGain);
        this._recordEventJournal(success ? 'DISPATCH_SUCCESS' : 'DISPATCH_FAIL', this._journalSubjects([info.generalId]));
        noteEventCues(() => [{ kind: success ? 'praised' : 'blamed', speakers: [info.generalId] }]);
        const index = (HALL_MISSION_DIFFICULTIES as readonly string[]).indexOf(info.difficulty);
        this._mindWrite().onTaskSettled({
            taskId: info.missionId,
            season: info.season,
            // 心智標籤最多 4 個：主題、牆別、分支、成敗等級（記憶與委任適合度吃前兩個）
            tags: [info.theme, ...(info.wall ? [info.wall] : []), `b:${info.branchId}`, `t:${info.tier}`].slice(0, 4),
            label: info.title,
            risk: index >= 0 ? index + 1 : 2,
            intelLevelAtDispatch: intelLevelOfPercent(info.intelAtDispatch),
            generalIds: [info.generalId],
            delegated: info.delegated,
            volunteered: info.volunteered,
            outcome: success ? 'SUCCESS' : 'FAIL',
            ...(info.injuredSeasons > 0 ? { injuries: { [info.generalId]: info.injuredSeasons >= 2 ? 'SERIOUS' as const : 'LIGHT' as const } } : {}),
        });
    }

    /**
     * 換季的任務流程：到期結算 → 過期 → 連鎖 → 補板。資源、經驗、名聲、場景戰法當場入帳，
     * 回傳給季度結算彈窗的回報；沒有任務結算時回傳 undefined。資料未綁定時什麼都不做。
     */
    private async _runMissionSeason(): Promise<HallMissionSeasonReport | undefined> {
        const service = this._missionService;
        if (!service) return undefined;
        this._missionSettleGains = { grain: 0, gold: 0, silver: 0, generalExp: 0 };
        this._missionSettleByMission.clear();
        this._missionSettleFriendship.clear();
        const result = await service.advanceSeason({ requestId: this.nextMissionRequestId('season') });
        if (result.ok === false) {
            UCUFLogger.warn(LogCategory.DATA, '[GameSession] 換季任務結算失敗', result.text);
            return undefined;
        }
        const settled = result.value.settled;
        if (settled.length === 0) return undefined;
        const lines = settled.map((s) => {
            const mine = this._missionSettleByMission.get(s.missionId);
            const gained = mine ? [
                mine.grain !== 0 ? `糧草 ${mine.grain > 0 ? '+' : ''}${mine.grain}` : '',
                mine.gold !== 0 ? `金 ${mine.gold > 0 ? '+' : ''}${mine.gold}` : '',
                mine.silver !== 0 ? `銀兩 ${mine.silver > 0 ? '+' : ''}${mine.silver}` : '',
                mine.troops !== 0 ? `兵源 ${mine.troops > 0 ? '+' : ''}${mine.troops}` : '',
                mine.generalExp > 0 ? `武將經驗 +${mine.generalExp}` : '',
            ].filter((t) => t.length > 0).join('、') : '';
            const story = s.narratives.length > 0 ? s.narratives[s.narratives.length - 1] : '';
            const friend = this._missionSettleFriendship.get(s.missionId) ?? 0;
            // 成敗標籤放最前面，玩家一眼看得出大成功或大失敗；故事另起一行縮排
            const chainTag = s.chain ? `　（連續任務 ${s.chain.depth}/${s.chain.total}）` : '';
            const head = `【${MISSION_TIER_TEXT[s.tier]}】${s.generalName}・「${s.title}」${chainTag}${gained ? `　${gained}` : ''}${friend !== 0 ? `　友誼 ${friend > 0 ? '+' : ''}${friend}` : ''}`;
            return story ? `${head}
　${story}` : head;
        });
        // 整串連鎖任務走到底（成功收尾、沒再生出下一段）：另起一行特別標出（PROG-2-9966）
        for (const s of settled) {
            if (s.chain?.completed) lines.push(`★ 連續任務完結：「${s.title}」（${s.generalName}走完了這一串，共 ${s.chain.depth} 段）`);
        }
        const cards: HallMissionReportCard[] = settled.map((s) => {
            const mine = this._missionSettleByMission.get(s.missionId);
            return {
                missionId: s.missionId, title: s.title, generalId: s.generalId, generalName: s.generalName, tier: s.tier,
                gains: { grain: mine?.grain ?? 0, gold: mine?.gold ?? 0, silver: mine?.silver ?? 0, generalExp: mine?.generalExp ?? 0, troops: mine?.troops ?? 0 },
                friendship: this._missionSettleFriendship.get(s.missionId) ?? 0,
                ...(s.chain ? { chain: { ...s.chain } } : {}),
                ...(s.narratives.length > 0 ? { story: s.narratives[s.narratives.length - 1] } : {}),
                ...(s.titleRef ? { titleRef: s.titleRef } : {}),
                ...(s.scene ? { scene: s.scene } : {}),
                ...(s.keyStats ? { keyStats: { ...s.keyStats } } : {}),
                fame: mine?.fame ?? 0,
                officerExp: mine?.officerExp ?? 0,
                ...(s.injuredSeasons ? { injuredSeasons: s.injuredSeasons } : {}),
            };
        });
        return {
            lines,
            settled: settled.length,
            succeeded: settled.filter((s) => s.tier === 'critical' || s.tier === 'success').length,
            gains: { ...this._missionSettleGains },
            cards,
        };
    }

    /** 大廳任務指派（唯讀副本）：任務 id → 指派武將 id；含服務持有的進行中任務與舊式即時派遣的指派 */
    public get hallAssignments(): Readonly<Record<string, string>> {
        return { ...this._hallAssignments, ...(this._missionService ? this._missionService.activeAssignments() : {}) };
    }

    /**
     * 切換收藏。武將不在名冊時不變更，回傳 ok: false。
     * 回傳的 favorite 為切換後的狀態。
     */
    public async toggleFavorite(generalId: string): Promise<{ ok: boolean; favorite: boolean }> {
        if (!this._rosterRead().some((g) => g.id === generalId)) {
            return { ok: false, favorite: this._favoriteGeneralIds.includes(generalId) };
        }
        const favorite = !this._favoriteGeneralIds.includes(generalId);
        this._favoriteGeneralIds = favorite
            ? normalizeFavoriteGeneralIds([...this._favoriteGeneralIds, generalId])
            : this._favoriteGeneralIds.filter((id) => id !== generalId);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, favorite };
    }

    /**
     * 大廳任務接取：把任務指派給名冊內的武將（同一任務重派會覆蓋）。
     * 武將不在名冊或任務 id 為空時回傳 false，不變更。
     */
    public async assignHallTask(taskId: string, generalId: string): Promise<boolean> {
        if (taskId.length === 0 || !this._rosterRead().some((g) => g.id === generalId && !isCaptive(g))) return false;
        this._hallAssignments = { ...this._hallAssignments, [taskId]: generalId };
        this._noteLordBond(generalId, { kind: 'order', target: taskId });
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    /** 放棄或完成任務時解除指派；原本沒有指派時回傳 false。 */
    public async releaseHallTask(taskId: string): Promise<boolean> {
        if (!(taskId in this._hallAssignments)) return false;
        const next = { ...this._hallAssignments };
        delete next[taskId];
        this._hallAssignments = next;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    /** 目前大廳點位的列資料；沒刷新過時為空陣列。 */
    public get hallSpotRows(): HallSpotRow[] {
        return buildHallSpotRows(this._hallSpotState.spotIds, this.hallCandidates());
    }

    /**
     * 大廳點位刷新：未滿 60 秒沿用舊點位，到期才依收藏與指派重抽（HALL-07）。
     * nowSec 由呼叫端傳入（秒），random 回傳 [0,1)。回傳最新列資料。
     */
    public refreshHallSpots(nowSec: number, random: () => number, count = 4): HallSpotRow[] {
        this._hallSpotState = refreshHallCharacterSpots(this._hallSpotState, nowSec, this.hallCandidates(), count, random);
        return this.hallSpotRows;
    }

    /** 此刻的行蹤（大街、找人頁、大廳共用）：我方被俘、出使中，加上占用登記與趕路 */
    public whereaboutsNowOf(generalId: string): Whereabouts {
        return this._whereaboutsOfMember(generalId, this._roster.getAll().find((g) => g.id === generalId));
    }

    private _whereaboutsOfMember(generalId: string, member: GeneralConfig | undefined): Whereabouts {
        if ((member as { captivity?: unknown } | undefined)?.captivity) {
            return { ...NOT_AWAY, away: true, placeKey: 'life.where.place.captive' };
        }
        if (this.governanceAssignments.some((a) => a.generalUid === generalId && a.task === 'diplomacy')) {
            return { ...NOT_AWAY, away: true, placeKey: 'life.where.place.envoy' };
        }
        return whereaboutsOf(generalId, this.occupancyHost.service.query(generalId), this._clock.state.totalSeasonsElapsed, Date.now(), this.travel);
    }

    /**
     * HALL-07 點位候選清單：收藏與已派任務由 GameSession 既有狀態推導，不另存一份。
     * 只列名冊內、人在城裡的武將（大廳走動的小人與點位共用）。
     * 全都不在時留一位沒被俘的（主將優先），大廳不至於空無一人。
     */
    public hallCandidates(): HallCandidate[] {
        const favorites = new Set(this._favoriteGeneralIds);
        const assigned = new Set(Object.values(this._hallAssignments));
        // 陣亡的人還留在名冊（斬首的敵將也是），不上大廳
        const grown = this._roster.getAll().filter((g) => canWalkHall(g.age) && !isGeneralDead(g));
        let present = grown.filter((g) => !this._whereaboutsOfMember(g.id, g).away);
        if (present.length === 0) {
            const free = grown.filter((g) => !(g as { captivity?: unknown }).captivity);
            const keep = free.find((g) => g.id === this.leadGeneralId) ?? free[0];
            present = keep ? [keep] : [];
        }
        return present.map((g) => ({
            id: g.id,
            favorite: favorites.has(g.id),
            assigned: assigned.has(g.id),
        }));
    }

    /**
     * 大廳舞台用的武將檔案（UI-2-0140）：姓名、稱號、角色標籤（careerClass／role，同派遣評分）與情緒。
     * 情緒由武將心智依近期經歷算出（EAGER 才會有自告奮勇標記）；名冊自帶 mood 欄位時以名冊為準。
     */
    public hallStageProfile(generalId: string): HallStageProfile | null {
        const general = this._rosterRead().find((g) => g.id === generalId);
        if (!general) return null;
        const raw = general as unknown as Record<string, unknown>;
        const roleTags = [raw.careerClass, raw.role].filter((t): t is string => typeof t === 'string' && t.length > 0);
        // 心情來自武將心智（PROG-2-9146）；名冊若自帶 mood 欄位仍以名冊為準
        const mood = typeof raw.mood === 'string' && raw.mood.length > 0 ? raw.mood : this.mind.moodOf(generalId, this._mindContext(generalId));
        return { name: general.name, title: general.title ?? null, roleTags, mood };
    }

    /**
     * 唯讀名冊：只給查詢用（心情、自薦、任務候選），呼叫端不可修改回傳的武將物件。
     * 名冊來源有版本號時快取到下次寫入；沒有版本號的來源（測試替身）照舊每次讀。
     */
    private _rosterRead(): readonly GeneralConfig[] {
        const store = this._roster;
        if (typeof store.version !== 'function') return store.getAll();
        const version = store.version();
        const cache = this._rosterReadCache;
        if (cache && cache.store === store && cache.version === version) return cache.list;
        const list = store.getAll();
        this._rosterReadCache = { store, version, list };
        return list;
    }

    /** 心智讀取用的名冊現況：目前季數、忠誠、性格視圖、搭檔姓名查詢（PROG-2-9146） */
    private _mindContext(generalId: string): MindContext {
        const roster = this._rosterRead();
        const general = roster.find((g) => g.id === generalId);
        const loyalty = general?.loyaltyState;
        const rank = general?.generalRank ?? 0;
        const next = nextGeneralRankFame(rank);
        return {
            season: this._clock.state.totalSeasonsElapsed,
            ...(loyalty ? { loyalty: loyalty.value, loyaltyLocked: loyalty.isLocked } : {}),
            ...(general ? { general: general as unknown as MindContext['general'] } : {}),
            ...(general ? { fame: { rank, fame: general.generalFame ?? 0, nextFame: next } } : {}),
            nameOf: (id) => roster.find((g) => g.id === id)?.name ?? this._generalTemplates.find((g) => g.id === id)?.name,
            seasonLabel: (season) => this._mindSeasonLabel(season),
        };
    }

    /** 把季序號換成玩家看得懂的「第N年夏」（請求與台詞引用過去用，PROG-2-9150） */
    private _mindSeasonLabel(season: number): string {
        const now = this._clock.state;
        const index = now.currentYear * 4 + (now.currentSeason - 1) - (now.totalSeasonsElapsed - season);
        return `第${Math.floor(index / 4)}年${['春', '夏', '秋', '冬'][((index % 4) + 4) % 4]}`;
    }

    /**
     * 大廳小人此刻想說的一句（依心情與最近經歷，引用玩家過去的決定）；沒什麼特別想說時 text 為空字串，
     * 呼叫端應退回一般閒聊台詞。seed 由呼叫端給（例如點擊次數），同輸入同輸出。
     */
    public hallMindBark(generalId: string, seed: number): MindLine {
        return this.mind.barkFor(generalId, 'LOBBY', seed, this._mindContext(generalId));
    }

    /** 武將此刻的心情（EAGER／HIGH／NORMAL／LOW）；武將不在名冊回 undefined。台詞系統推導情緒用（PROG-2-9964） */
    public mindMoodOf(generalId: string): 'EAGER' | 'HIGH' | 'NORMAL' | 'LOW' | undefined {
        if (!this._rosterRead().some((g) => g.id === generalId)) return undefined;
        return this.mind.moodOf(generalId, this._mindContext(generalId));
    }

    /** 武將信箱（主動請求、請罪、進言、抗命信）：未回應在前；PROG-2-9150 */
    public mindMailbox(): MindRequest[] {
        return this.mind.mailbox();
    }

    /** 信箱顯示用的武將名（在隊武將優先，退回模板） */
    public mindNameOf(generalId: string): string {
        return this._mindContext(generalId).nameOf?.(generalId) ?? generalId;
    }

    public mindUnreadCount(): number {
        return this.mind.unreadRequestCount();
    }

    public markMindRequestRead(id: string): void {
        this._mindWrite().markRequestRead(id);
    }

    /** 玩家答應／拒絕武將請求：結果回寫心智事件，成功時自動存檔；回傳武將的反應句 */
    public async resolveMindRequest(id: string, accept: boolean): Promise<MindResolveResult> {
        const req = this.mind.mailbox().find((r) => r.id === id);
        if (!req) return { ok: false, reply: '', events: [] };
        const result = this._mindWrite().resolveRequest(id, accept, this._mindContext(req.generalId));
        if (result.ok) {
            // 自告奮勇（請戰）與建議：答應／拒絕各對應權重表一項（PROG-2-9954）
            if (req.kind === 'ASK_BATTLE') this.applyFriendshipAction(accept ? 'admin_volunteer_accepted' : 'admin_volunteer_rejected', req.generalId);
            else if (req.kind === 'ADVISE') this.applyFriendshipAction(accept ? 'admin_advice_adopted' : 'admin_advice_ignored', req.generalId);
        }
        if (result.ok && this._autoSave && this._save) await this.save();
        return result;
    }

    /** 載入友誼行為權重表（friendship-action-weights.json 原始內容）；壞資料視為未載入，不拋例外 */
    public setFriendshipWeights(raw: unknown): void {
        this._friendshipActions.setTable(normalizeFriendshipActionTable(raw));
    }

    /**
     * 結算一次玩家行為對武將的友誼（PROG-2-9954）：套性格倍率、每季上限與冷卻，寫入友誼表並發 FriendshipActionApplied。
     * 省略 targetId＝玩家↔武將；帶 targetId＝武將↔武將配對（只該用在與我方有接觸的配對）。
     * 其他系統（例如 Antigravity 的提親被拒 bonding_proposal_refused）直接呼叫此方法即可。
     */
    public applyFriendshipAction(actionId: string, generalId: string, targetId?: string): FriendshipActionAppliedPayload {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        const personality = general ? personalityTypeOf(general as unknown as Parameters<typeof personalityTypeOf>[0]) : undefined;
        const result = this._friendshipActions.apply({ actionId, generalId, ...(targetId ? { targetId } : {}), season: this._clock.state.totalSeasonsElapsed, ...(personality ? { personality } : {}) });
        if (!targetId && result.applied) this._topUpFirstYearTalk(result);
        if (result.reason !== 'unknown-action') this._emit(GAME_SESSION_EVENTS.FriendshipActionApplied, result);
        return result;
    }

    /**
     * 第一年新流程：認識 +10、聊三次各 +3 只到 19，聊到剛好差 1 分時多給 1 點（定案 12/27）。
     * 每人一次：記在現有的初見名單 `talk3:<id>`，不加存檔欄位。
     */
    private _topUpFirstYearTalk(result: FriendshipActionAppliedPayload): void {
        const id = result.generalId;
        const mark = `talk3:${id}`;
        if (result.actionId !== 'dialogue_choice_warm' || result.newValue !== FIRST_YEAR_FRIEND_VALUE - 1) return;
        if (!this.isCivilianYear() || !firstYearFlowConfig().youthIds.includes(id) || this._firstMeetGeneralIds.includes(mark)) return;
        result.newValue = FriendshipService.getInstance().add(id, 1, 'first-year-talk');
        result.delta += 1;
        void this.markGeneralFirstMet(mark);
    }

    /** 選將時的意見（只勸阻不抗命：successDelta 為小幅下修，由呼叫端決定要不要套進成功率）；MIND-3 的選將 UI 使用 */
    public mindOpinion(generalId: string, profile: MindTaskProfile, partnerIds?: readonly string[]): MindOpinion {
        return this.mind.queryOpinion(generalId, profile, this._mindContext(generalId), { partnerIds });
    }

    /** 日誌反應的個人化提示：該武將最近一次可引用的任務／出戰經歷；沒有則 undefined（PROG-2-9150） */
    private _journalMindHint(generalId: string): { type: ReturnType<typeof personalityTypeOf>; cite: string; outcome: 'SUCCESS' | 'FAIL' } | undefined {
        const memory = this.mind.recentMemories(generalId, 6).find((m) => m.label && m.outcome && m.outcome !== 'PARTIAL' && (m.kind === 'TASK_DONE' || m.kind === 'BATTLE_RESULT'));
        if (!memory) return undefined;
        const ctx = this._mindContext(generalId);
        return { type: personalityTypeOf(ctx.general), cite: citeOf(memory.label, memory.season, ctx.seasonLabel), outcome: memory.outcome === 'SUCCESS' ? 'SUCCESS' : 'FAIL' };
    }

    /** 戰後寫入出戰武將的記憶：勝敗（主將加重）與單挑勝負（PROG-2-9146）；戰場內部不動，只吃戰後已有的結果 */
    /**
     * 新手樂趣 FUN-03：勝仗後排一場搭話（本場出戰、成年、未被擒的武將挑一位；連兩場不同人、每季最多 3 次）。
     * 只寫存檔裡的「待播搭話」，回到大廳才由大廳演出；資料表沒載入就不排（不影響結算）。
     */
    private _queueVictoryChat(deployedIds: readonly string[], options: RecordBattleOptions): void {
        const lines = getStageLines();
        if (!lines) return;
        const roster = this._roster.getAll();
        const performance = options.performance ?? {};
        const mine = deployedIds.map((id) => roster.find((g) => g.id === id)).filter((g): g is GeneralConfig => !!g);
        if (mine.length === 0) return;
        const topKills = Math.max(0, ...mine.map((g) => performance[g.id]?.kills ?? 0));
        const hpRatios = mine.map((g) => options.hpRatioAfterBattle?.[g.id]).filter((v): v is number => typeof v === 'number');
        const lowest = hpRatios.length > 0 ? Math.min(...hpRatios) : 1;
        const candidates = mine.map((g) => ({
            id: g.id, name: g.name, gender: g.gender, age: g.age, personality: g.personality,
            highlight: (topKills > 0 && (performance[g.id]?.kills ?? 0) === topKills) || (hpRatios.length > 0 && options.hpRatioAfterBattle?.[g.id] === lowest && lowest < 0.5),
        }));
        const season = this._clock.state.totalSeasonsElapsed;
        const next = queueVictoryChat(lines, this._funState, candidates, { seasonNo: season, resultBand: victoryBandOf(hpRatios) }, this._magistrateUid ?? '');
        if (next) this._funState = next;
    }

    private _recordMindBattle(deployedIds: readonly string[], won: boolean, options: RecordBattleOptions): void {
        const season = this._clock.state.totalSeasonsElapsed;
        const roster = this._roster.getAll();
        const ids = deployedIds.filter((id) => roster.some((g) => g.id === id));
        ids.forEach((generalId, index) => {
            this._mindWrite().record({ generalId, season, kind: 'BATTLE_RESULT', outcome: won ? 'SUCCESS' : 'FAIL', tags: ['battle'], label: '出征', isLead: index === 0 });
            this._noteLordBond(generalId, { kind: 'battle', target: options.stageId ?? '', result: won ? 'success' : 'fail' });
            // 友誼：主將／編入出戰、同勝或同敗（PROG-2-9954）
            this.applyFriendshipAction(index === 0 ? 'combat_main_commander' : 'combat_deploy_in_army', generalId);
            this.applyFriendshipAction(won ? 'combat_victory_together' : 'combat_defeat_together', generalId);
        });
        for (const duel of options.duelOutcomes ?? []) {
            if (duel.tutorial) continue;
            if (duel.winner === Faction.Player && duel.winnerGeneralId) {
                this._mindWrite().record({ generalId: duel.winnerGeneralId, season, kind: 'DUEL', outcome: 'SUCCESS', tags: ['duel'], label: '單挑' });
                this._incrementCareerStat(duel.winnerGeneralId, 'duelsWon', 1);
                this._noteLordBond(duel.winnerGeneralId, { kind: 'duel', target: duel.loserGeneralId ?? '', result: 'success' });
            }
            if (duel.loser === Faction.Player && duel.loserGeneralId) {
                this._mindWrite().record({ generalId: duel.loserGeneralId, season, kind: 'DUEL', outcome: 'FAIL', tags: ['duel'], label: '單挑', ...(duel.winnerGeneralId ? { partnerId: duel.winnerGeneralId } : {}) });
                this._noteLordBond(duel.loserGeneralId, { kind: 'duel', target: duel.winnerGeneralId ?? '', result: 'fail' });
            }
        }
    }

    /** 把任務結算轉成心智 DTO 並寫入記憶（PROG-2-9146）；intelPercent 不明時視為情報充足，不替失敗開脫 */
    private _recordMindTask(args: {
        taskId: string;
        generalIds: readonly string[];
        success: boolean;
        label: string;
        tags: readonly string[];
        difficulty?: string;
        intelPercent?: number;
        delegated?: boolean;
        volunteered?: boolean;
    }): void {
        const index = args.difficulty ? (HALL_MISSION_DIFFICULTIES as readonly string[]).indexOf(args.difficulty.toUpperCase()) : -1;
        const outcome: MindOutcome = args.success ? 'SUCCESS' : 'FAIL';
        this._mindWrite().onTaskSettled({
            taskId: args.taskId,
            season: this._clock.state.totalSeasonsElapsed,
            tags: args.tags,
            label: args.label,
            risk: index >= 0 ? index + 1 : 2,
            intelLevelAtDispatch: args.intelPercent === undefined ? 3 : intelLevelOfPercent(args.intelPercent),
            generalIds: args.generalIds,
            delegated: args.delegated === true,
            volunteered: args.volunteered === true,
            outcome,
        });
    }

    /** 目前點位上的在場名單與任務標記（不觸發刷新；先呼叫 refreshHallSpots）。 */
    public hallStageCast(openTasks: readonly HallVolunteerTask[]): HallStageFeed {
        return buildHallStageFeed(this.hallSpotRows, (id) => this.hallStageProfile(id), openTasks);
    }

    /**
     * 培育學戰法（PM 2026-10-14 裁定）：TP 為武將培育中的個人 TP（NurtureSession.tp）。
     * 綠因子相符時成本 ×0.5 再 ceil；門檻 = 實際成本 ×2；通過後扣實際成本並寫入 learnedTactics。
     */
    public async learnTactic(generalId: string, tacticId: string): Promise<TacticLearnCheck> {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general) return { ok: false, blocked: 'INVALID_TACTIC', learned: [] };
        const state = this._nurture?.getState();
        const session = state?.sessions.find((s) => s.childId === generalId);
        if (!state || !session) return { ok: false, blocked: 'NOT_NURTURING', learned: [...(general.learnedTactics ?? [])] };
        // 教官系統 §F-3／§J：TP 只在畢業時兌換本場靈感觸發的戰法（PROG-2-1134）
        if (session.status !== 'completed') return { ok: false, blocked: 'NOT_GRADUATING', learned: [...(general.learnedTactics ?? [])] };
        if (!inspiredTacticIds(session).includes(tacticId)) return { ok: false, blocked: 'NOT_INSPIRED', learned: [...(general.learnedTactics ?? [])] };
        const green = hasMatchingGreenFactor(general.genes, tacticId);
        // 教官卡 TP_Bonus + 生平白因子印記折扣（5%/★，上限 15%，與綠因子合計上限 60%）+ 生平閱歷白因子折扣（PROG-2-1999、PROG-2-9162、PROG-2-9185）
        const baseMarkedCost = applyCareerMarkTpDiscountToCost(
            getTacticTpCost(tacticId),
            general.careerMarks,
            tacticTagsOf(tacticId),
            green,
        ).finalCost;
        const rawTpCost = Math.ceil(applyPassiveSave(baseMarkedCost, totalTacticTpDiscount(session.mentors)));
        const tpCost = rawTpCost > 0
            ? computeDiscountedTpCost(rawTpCost, general.genes, tacticTagsOf(tacticId)).finalCost
            : 0;
        const check = learnTacticInto(general.learnedTactics ?? [], tacticId, battleIntelligenceOf(general), session.tp, tpCost);
        if (!check.ok) return check;
        this._nurture!.restoreState({
            ...state,
            sessions: state.sessions.map((s) => (s.childId === generalId ? { ...s, tp: s.tp - tpCost } : s)),
        });
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? { ...g, learnedTactics: check.learned } : g)));
        if (this._autoSave && this._save) {
            await this.save();
        }
        return check;
    }

    /** 目前的趕路倒數（複本）；沒有趕路中的角色時為 null。 */
    public get countdown(): CountdownState | null {
        return this._countdown ? { ...this._countdown } : null;
    }

    /** 目前的回合制趕路（複本）；沒有趕路中的角色時為 null。 */
    public get travel(): TravelCountdown | null {
        return this._travel ? { ...this._travel } : null;
    }

    /** 開始回合制趕路（接取天下沙盤遠征等事件呼叫）；會覆蓋目前的趕路。 */
    public startTravel(targetId: string, turns: number): void {
        this._travel = createTravelCountdown(targetId, turns + seasonModifiersOf(this._clock.state.currentSeason).travelTurnsDelta);
        this._emit(GAME_SESSION_EVENTS.TravelChanged, this.travel);
    }

    /** 推進一季：趕路回合減一，歸零即到達並清除。沒有趕路時不動作。 */
    private _tickTravel(): void {
        if (!this._travel) return;
        const next = tickTravelCountdown(this._travel);
        this._travel = next.remainingTurns > 0 ? next : null;
        this._emit(GAME_SESSION_EVENTS.TravelChanged, this.travel);
    }

    /** 開始趕路倒數（由行軍 / 招募事件呼叫）；會覆蓋目前的倒數。 */
    public startCountdown(state: Readonly<CountdownState>): void {
        this._countdown = { ...state };
        this._emit(GAME_SESSION_EVENTS.CountdownChanged, this.countdown);
    }

    /** 清除趕路倒數（角色已抵達並由畫面確認後呼叫）。 */
    public clearCountdown(): void {
        this._countdown = null;
        this._emit(GAME_SESSION_EVENTS.CountdownChanged, null);
    }

    /** 接著打上一場：副手編制不進存檔，照暫存放回當時那兩位（不驗證、不存檔） */
    public restoreBattleSupport(support: SortieSupport): void {
        this._sortieSupport = { strategistUid: support.strategistUid, deputyUid: support.deputyUid };
    }

    public get sortieSupport(): SortieSupport {
        return { ...this._sortieSupport };
    }

    /** 編制預設（DEP-14）的目前內容；回傳副本 */
    public get sortiePresets(): Record<string, SortiePresetEntry> {
        return { ...this._sortiePresets };
    }

    /** 整批寫入編制預設（DEP-14）；有存檔服務時立刻存檔，不等下一次存檔（PROG-2-0791） */
    public async setSortiePresets(store: Readonly<Record<string, SortiePresetEntry>>): Promise<void> {
        this._sortiePresets = { ...store };
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 指定出征支援（參謀官 / 後勤官，null = 不派）。
     * 角色鎖、同名血統、可出戰檢查不通過時不變更並回傳問題清單（PROG-2-0083）。
     */
    public setSortieSupport(strategistUid: string | null, deputyUid: string | null, commanderUid: string | null = this._leadGeneralId): SortieLoadoutCheck {
        const check = this._checkSortieSupport(commanderUid, strategistUid, deputyUid);
        if (!check.ok) return check;
        this._sortieSupport = { strategistUid, deputyUid };
        this._emit(GAME_SESSION_EVENTS.SortieSupportChanged, this.sortieSupport);
        return check;
    }

    /** 某主將出征時實際生效的支援與加成；失效的支援（不能出戰、與主將撞角色或血統）視為不派 */
    public getSortieSupportSummary(commanderUid: string): SortieSupportSummary {
        const deployable = this.getSortieGenerals();
        const members = withCommanderMember(deployable.map(toSortieMember), commanderUid);
        const byId = new Map(deployable.map((g) => [g.id, battleView(g)]));
        const pick = (uid: string | null): GeneralConfig | null => (uid && uid !== commanderUid ? byId.get(uid) ?? null : null);
        const fits = (st: GeneralConfig | null, dp: GeneralConfig | null): boolean =>
            validateSortieLoadout({ commanderUid, strategistUid: st?.id ?? null, deputyUid: dp?.id ?? null }, members).ok;
        let strategist = pick(this._sortieSupport.strategistUid);
        if (strategist && !fits(strategist, null)) strategist = null;
        let deputy = pick(this._sortieSupport.deputyUid);
        if (deputy && !fits(strategist, deputy)) deputy = null;
        // 新流程劇情關至少帶一位隨行：兩格都空就由下一位少年當後勤官
        if (!strategist && !deputy && this._storyExemptIds().includes(commanderUid)) {
            deputy = deployable.map((g) => pick(g.id)).find((g) => !!g && fits(null, g)) ?? null;
        }
        return {
            strategist,
            deputy,
            strategistBonus: getStrategistBonus(strategist ? toSortieMember(strategist) : null),
            deputyBonus: getDeputyFoodBonus(deputy ? toSortieMember(deputy) : null, this._military.food),
        };
    }

    private _checkSortieSupport(commanderUid: string | null, strategistUid: string | null, deputyUid: string | null): SortieLoadoutCheck {
        const members = withCommanderMember(this.getSortieGenerals().map(toSortieMember), commanderUid);
        return validateSortieLoadout({ commanderUid: commanderUid ?? '', strategistUid, deputyUid }, members);
    }

    /** 進戰場的我軍主將：指定的主將還能出戰就用它，否則用 fallbackId（遭遇戰預設） */
    public resolveLeadGeneralId(fallbackId: string): string {
        const lead = this._leadGeneralId;
        // 新流程不退回關卡寫死的主將
        if (this.isReworkSave()) {
            const rosterIds = this._roster.getAll().map((g) => g.id);
            const canDeploy = (id: string): boolean => this.checkSortieDeployable(id).eligible;
            if (this._storyExemptIds().length > 0) return firstYearStoryLeadId(lead, rosterIds, canDeploy, this._storyStage?.storyLeadId);
            if (lead && canDeploy(lead)) return lead;
            return this.leadSubstitution()?.substitute.id ?? firstYearAbsentLeadId(lead, rosterIds);
        }
        if (!lead) return fallbackId;
        if (this.checkSortieDeployable(lead).eligible) return lead;
        // 主將在名冊但不能出戰（任務中、受傷…）：改由其他可出戰武將出戰，不退回名冊外的關卡指定主將（PROG-2-10009）
        return this.leadSubstitution()?.substitute.id ?? fallbackId;
    }

    /**
     * 主將在名冊內但目前不能出戰時的替補（PROG-2-10009）：回傳原主將與改選者（起始主將／統率最高的可出戰武將）。
     * 主將可出戰、沒有指定主將、主將不在名冊、或名冊完全無人可出戰時回傳 null（維持原有 fallback 行為）。
     */
    public leadSubstitution(): LeadSubstitution | null {
        const leadId = this._leadGeneralId;
        if (!leadId) return null;
        const lead = this._roster.getAll().find((g) => g.id === leadId);
        if (!lead || this.checkSortieDeployable(leadId).eligible) return null;
        const others = this.getSortieGenerals().filter((g) => g.id !== leadId);
        // 劇情關的替補要和實際帶隊一致（武力型優先）
        const storyId = this._storyExemptIds().length > 0 ? this.resolveLeadGeneralId(leadId) : null;
        const substitute = others.find((g) => g.id === storyId) ?? pickStartingLead(others);
        return substitute ? { lead, substitute, reasons: this.checkSortieDeployable(leadId).reasons } : null;
    }

    /** 戰場建立我軍主將時查詢：名冊內可出戰才回傳戰場用設定，否則 null（沿用內建 / JSON 武將） */
    public getBattleConfig(generalId: string, faction: GeneralConfig['faction']): GeneralConfig | null {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general || !this.checkSortieDeployable(generalId).eligible) {
            return null;
        }
        // 統軍輸入（1231c）：大廳開戰時組好，帶進戰場武將；戰鬥中斷撿回時會再由名冊組出，不另存
        return { ...buildBattleConfig(this.withHeirArt(general), faction), troopInput: troopCommandLobbyInputOf(general, this._inventoryRecords) };
    }

    /** ?heirArts=1：已啟用的家學奧義併進 inheritedUltimates（只供讀取；戰場、出征提示、武將頁同一份） */
    public withHeirArt<T extends GeneralConfig>(general: T): T {
        return heirArtsEnabled() ? withFamilyArt(general, this._lineage.familyArt?.[general.id]) : general;
    }

    /** 直接指定等級（除錯 / 劇情獎勵）；等級內經驗歸零 */
    public async setDiscoveryLevel(level: number): Promise<void> {
        const progress = normalizeDiscoveryProgress(level, 0);
        this._discoveryLevel = progress.level;
        this._discoveryExp = progress.exp;
        if (this._autoSave && this._save) {
            await this.save();
        }
    }

    /** 加覺醒經驗（戰場結算、培育畢業）；升級時廣播 DiscoveryLevelChanged，並自動存檔 */
    public async gainDiscoveryExp(source: DiscoveryExpSource, amount?: number): Promise<DiscoveryGain> {
        const gain = this._applyDiscoveryExp(source, amount);
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emitDiscoveryGain(gain);
        return gain;
    }

    /**
     * 給 NurtureService 的覺醒掛鉤：讀目前 discoveryLevel，覺醒成功時廣播 FactorAwakened。
     * 名冊已由 NurtureService 寫回，存檔交給培育流程每回合的存檔。
     */
    public nurtureAwakeningHooks(): NurtureAwakeningHooks {
        return {
            discoveryLevel: () => this._discoveryLevel,
            onAwakened: (event) => this._emit(GAME_SESSION_EVENTS.FactorAwakened, event),
        };
    }

    /**
     * 血脈歸宗（BLT-11）：V1 取得 V2 的一個因子，V2 記為已歸宗；成功扣 1 張歸宗令（PROG-2-0862）。
     * 失敗回傳原因、不改名冊、不扣歸宗令；成功才改名冊、扣令、存檔。
     */
    public async mergeBloodlineFor(
        v1Id: string,
        v2Id: string,
    ): Promise<{ ok: true; transferredFactor: string } | { ok: false; reason: BloodlineMergeRejectReason | 'NOT_FOUND' | 'NO_MERGE_TOKEN' }> {
        const roster = this._roster.getAll();
        const v1 = roster.find((g) => g.id === v1Id);
        const v2 = roster.find((g) => g.id === v2Id);
        if (!v1 || !v2) return { ok: false, reason: 'NOT_FOUND' };
        const plan = planBloodlineMergeForGenerals(v1, v2);
        if (!plan.ok) return plan;
        const inventory = consumeItem(this._inventory, ITEM_MERGE_TOKEN);
        if (!inventory) return { ok: false, reason: 'NO_MERGE_TOKEN' };
        const v2Gene = (v2.genes ?? []).find((g) => g.id === plan.transferredFactor);
        const updated = roster.map((g) => {
            if (g.id === v1Id) return { ...g, genes: [...(g.genes ?? []), ...(v2Gene ? [{ ...v2Gene }] : [])] };
            if (g.id === v2Id) return { ...g, mergedOutFactors: plan.v2MergedOut };
            return g;
        });
        this._roster.replaceAll(updated);
        this._setInventory(inventory);
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, transferredFactor: plan.transferredFactor };
    }

    /** 重複卡升星進度（PROG-2-2194）；不在名冊或已滿 ★5 回 null */
    public starUpProgress(generalId: string): { stars: number; cards: number; need: number } | null {
        const target = this._roster.getAll().find((g) => g.id === generalId);
        if (!target) return null;
        return templateCardStarUpProgress(target.bloodlineUltimate?.stageCap ?? 1, target.starUpCards ?? 0);
    }

    /**
     * 抽到已持有的武將：扣款那一筆就先入帳預設結果（能升星的記一張同名卡、滿星的復生，同第一年規則），
     * 玩家還沒選就關頁也不會什麼都沒有。選好後先 revert 再照選擇做，兩邊不會都拿到。
     */
    public reserveDuplicateCards(owned: readonly GeneralConfig[]): DuplicateReservation {
        const progress = new Map<string, { stars: number; cards: number; need: number } | null>();
        const rebirthCounts = new Map<string, number>();
        for (const general of owned) {
            progress.set(general.id, this.starUpProgress(general.id));
            rebirthCounts.set(general.id, this._roster.getAll().find((g) => g.id === general.id)?.rebirthCount ?? 1);
        }
        // 庫存已滿門檻但還沒結算的，先換算成星級再決定這張放不放得下
        const settled = (id: string) => {
            const now = progress.get(id) ?? null;
            if (!now) return null;
            let { stars, cards } = now;
            for (let p = templateCardStarUpProgress(stars, cards); p && cards >= p.need; p = templateCardStarUpProgress(stars, cards)) {
                stars += 1;
                cards -= p.need;
            }
            return templateCardStarUpProgress(stars, cards);
        };
        const undos: Array<() => void> = [];
        const routes = autoDuplicateRoutes(owned, settled);
        owned.forEach((general, index) => {
            if (routes[index].route === 'starUp') {
                this._shiftStarUpCards(general.id, 1);
                undos.push(() => this._shiftStarUpCards(general.id, -1));
                return;
            }
            const before = this._roster.getAll().find((g) => g.id === general.id);
            const bondBefore = this._bondPoints;
            this.enrollGenerals([general], { rebirthOnDuplicate: true, fromGacha: true });
            const bondGained = this._bondPoints - bondBefore;
            undos.push(() => {
                // 只還原復生動到的欄位，中間別處改過的其他欄位留著
                if (before) this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === before.id
                    ? { ...g, rebirthCount: before.rebirthCount, ultimateSlots: before.ultimateSlots, tacticSlots: before.tacticSlots, tacticExp: before.tacticExp } : g)));
                this._bondPoints = clampBondPoints(this._bondPoints - bondGained);
            });
        });
        return {
            progressOf: (id) => progress.get(id),
            rebirthCountOf: (id) => rebirthCounts.get(id),
            revert: () => { for (const undo of undos.splice(0).reverse()) undo(); },
        };
    }

    private _shiftStarUpCards(generalId: string, delta: number): void {
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? { ...g, starUpCards: Math.max(0, (g.starUpCards ?? 0) + delta) } : g)));
    }

    /** 讀檔：上次沒選完就關掉的同名卡，集滿的直接升星 */
    private _settleStarUpStock(): void {
        const roster = this._roster.getAll();
        const next = roster.map((general) => {
            let current = general;
            for (;;) {
                const p = templateCardStarUpProgress(current.bloodlineUltimate?.stageCap ?? 1, current.starUpCards ?? 0);
                if (!p || p.cards < p.need) return current;
                current = { ...raiseBloodlineUltimateCap(current, p.stars + 1), starUpCards: p.cards - p.need };
            }
        });
        if (next.some((g, i) => g !== roster[i])) this._roster.replaceAll(next);
    }

    /** 投入一張同名卡升星（PROG-2-2194）；集滿就提高星級並廣播上限提升。無法升星回 null。 */
    public async addStarUpCard(generalId: string): Promise<{ stars: number; cards: number; raised: boolean } | null> {
        const progress = this.starUpProgress(generalId);
        if (!progress) return null;
        const next = addTemplateCard(progress.stars, progress.cards);
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id === generalId ? { ...g, starUpCards: next.cards } : g)));
        if (next.raised) await this.raiseBloodlineUltimateCap(generalId, next.stars);
        else if (this._autoSave && this._save) await this.save();
        return next;
    }

    /** 升星後提高某位武將五階奧義的 Stage_Cap（PROG-2-0718）；找不到武將回傳 false，成功才改名冊並存檔；上限確實提高才廣播過場事件 */
    public async raiseBloodlineUltimateCap(generalId: string, stars: number): Promise<boolean> {
        const roster = this._roster.getAll();
        const target = roster.find((g) => g.id === generalId);
        if (!target) return false;
        const raised = raiseBloodlineUltimateCap(target, stars);
        this._roster.replaceAll(roster.map((g) => (g.id === generalId ? raised : g)));
        if (this._autoSave && this._save) {
            await this.save();
        }
        const stageCapBefore = target.bloodlineUltimate?.stageCap ?? 1;
        const stageCap = raised.bloodlineUltimate?.stageCap ?? 1;
        if (stageCap > stageCapBefore) {
            const payload: BloodlineStageCapRaisedPayload = { generalId, stageCapBefore, stageCap };
            this._emit(GAME_SESSION_EVENTS.BloodlineStageCapRaised, payload);
        }
        return true;
    }

    /** 覺醒某位武將的五階奧義下一階（PROG-2-0718）；條件不足回傳原因且不改名冊，成功才改名冊並存檔 */
    public async awakenBloodlineUltimate(
        generalId: string,
    ): Promise<{ ok: true; awakenedStage: number } | { ok: false; reason: UltimateAwakenReason | 'GENERAL_NOT_FOUND' }> {
        const roster = this._roster.getAll();
        const target = roster.find((g) => g.id === generalId);
        if (!target) return { ok: false, reason: 'GENERAL_NOT_FOUND' };
        const progress = ultimateProgressOfGeneral(target);
        const result = awakenBloodlineUltimate(target, progress);
        if (result.ok === false) return result;
        this._roster.replaceAll(roster.map((g) => (g.id === generalId ? result.general : g)));
        if (this._autoSave && this._save) {
            await this.save();
        }
        const payload: BloodlineStageAwakenedPayload = { generalId, awakenedStage: result.awakenedStage };
        this._emit(GAME_SESSION_EVENTS.BloodlineStageAwakened, payload);
        return { ok: true, awakenedStage: result.awakenedStage };
    }

    /** 設定 NPC 好友教官清單（MENT-14 MVP）；ServiceLoader 載入資料表後呼叫 */
    public setNpcFriendMentors(list: readonly NpcFriendMentor[]): void {
        this._npcFriendMentors = [...list];
    }

    public get npcFriendMentors(): readonly NpcFriendMentor[] {
        return this._npcFriendMentors;
    }

    /**
     * 借用好友的教官（MENT-14 MVP）：找不到好友回 UNKNOWN_FRIEND；規則不過回傳原因且不改紀錄；
     * 成功寫入借用紀錄並回傳原主結義點數（由呼叫端決定如何入帳）。day 由呼叫端傳入（YYYY-MM-DD）。
     */
    /** 借將畫面的可借性檢查：與 borrowFriendMentor 用同一組規則，回傳 null 代表可借，否則是擋下原因（不改紀錄） */
    public borrowBlockFor(friend: NpcFriendMentor, sessionId: string): BorrowBlockReason | null {
        const check = canBorrow(this._borrowLedger, {
            day: `S${this._clock.state.totalSeasonsElapsed}`,
            borrowerId: 'player',
            ownerId: friend.friendId,
            candidate: borrowCandidateOf(friend),
            sessionId,
            recordId: '',
        });
        if (check.ok === false) return check.blocked;
        return null;
    }

    public async borrowFriendMentor(request: { friendId: string; sessionId: string; recordId: string }):
        Promise<{ ok: true; ownerBondReward: number } | { ok: false; blocked: BorrowBlockReason | 'UNKNOWN_FRIEND' }> {
        const friend = this._npcFriendMentors.find((f) => f.friendId === request.friendId);
        if (!friend) return { ok: false, blocked: 'UNKNOWN_FRIEND' };
        const borrowRequest: BorrowRequest = {
            // 借用日由遊戲時鐘提供（PROG-2-0745，暫定：以季為一日）
            day: `S${this._clock.state.totalSeasonsElapsed}`,
            borrowerId: 'player',
            ownerId: friend.friendId,
            candidate: borrowCandidateOf(friend),
            sessionId: request.sessionId,
            recordId: request.recordId,
        };
        const check = canBorrow(this._borrowLedger, borrowRequest);
        if (check.ok === false) return { ok: false, blocked: check.blocked };
        const outcome = createBorrow(this._borrowLedger, borrowRequest);
        if (!outcome) throw new Error('canBorrow 通過後 createBorrow 不應回傳 null');
        this._borrowLedger = outcome.ledger;
        this._bondPoints = clampBondPoints(this._bondPoints + outcome.ownerBondReward);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, ownerBondReward: outcome.ownerBondReward };
    }

    /** 覺醒名冊中某位武將的鎖定因子；失敗回傳原因，成功才改名冊、存檔並廣播 */
    public async awakenFactor(
        generalId: string,
        factorId: string,
        trigger: AwakeningTrigger,
    ): Promise<{ ok: true; event: FactorAwakenedEvent } | { ok: false; reason: AwakeningFailReason }> {
        const roster = this._roster.getAll();
        const result = awakenFactor(roster.find((g) => g.id === generalId), factorId, trigger, this._discoveryLevel);
        if (!result.ok) {
            return result;
        }
        this._roster.replaceAll(roster.map((g) => (g.id === generalId ? result.general : g)));
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.FactorAwakened, result.event);
        return { ok: true, event: result.event };
    }

    /**
     * 名士占卜：依名士偏好與準確率覺醒名冊中某位武將的一個鎖定因子。
     * 沒有求籤令時不擲骰（outcome = no-token）；有擲骰（consumed）才扣 1 張求籤令並存檔，
     * 覺醒成功才改名冊並廣播 FactorAwakened。
     */
    public async divineFactor(generalId: string, sageId: string): Promise<SageDivinationResult> {
        if (!this.isSageUnlocked(sageId)) {
            return { sageId, outcome: getSage(sageId) ? 'sage-locked' : 'no-such-sage', hintColor: null, consumed: false };
        }
        if (this.itemCount(ITEM_ORACLE_TOKEN) < 1) {
            return { sageId, outcome: 'no-token', hintColor: null, consumed: false };
        }
        const roster = this._roster.getAll();
        const result = divineFactor(roster.find((g) => g.id === generalId), sageId, this._discoveryLevel, this._random);
        // 字典沒載入時事件名稱會退回因子 id；換成中文名，查不到留空（畫面端不顯示 id）
        if (result.event) result.event = { ...result.event, displayName: readableFactorName(result.event.factorId, result.event.displayName, this._factorDictionary) };
        if (result.outcome === 'awakened' && result.general) {
            const general = result.general;
            this._roster.replaceAll(roster.map((g) => (g.id === generalId ? general : g)));
        }
        if (result.consumed) {
            await this._spendOracleToken();
        }
        if (result.event) {
            this._emit(GAME_SESSION_EVENTS.FactorAwakened, result.event);
        }
        // 祖輩顯靈（ORAC-08，PROG-2-1981）：擲骰之後才附上，純敘事、不動準確率與擲骰順序
        if (result.consumed) {
            return { ...result, apparition: apparitionForDivination(roster.find((g) => g.id === generalId), roster) };
        }
        return result;
    }

    /**
     * 名士預言：結緣前依父母祖譜的因子池（BreedingService.previewFactorPool）預測子嗣的色彩傾向與關鍵詞。
     * 名士未解鎖或沒有求籤令時不擲骰；有預言才扣 1 張求籤令、累計占卜次數並存檔。
     */
    public async predictOffspring(pool: readonly FactorPoolEntry[], sageId: string): Promise<ProphecyResult> {
        if (!this.isSageUnlocked(sageId)) {
            return { sageId, outcome: getSage(sageId) ? 'sage-locked' : 'no-such-sage', consumed: false };
        }
        if (this.itemCount(ITEM_ORACLE_TOKEN) < 1) {
            return { sageId, outcome: 'no-token', consumed: false };
        }
        const result = predictOffspring(pool, sageId, this._random, this._prophecyKeywordSources());
        if (result.prophecy) {
            const keyword = readableFactorName(result.prophecy.factorId, result.prophecy.keyword, this._factorDictionary);
            result.prophecy = { ...result.prophecy, keyword: keyword === '' ? null : keyword };
        }
        if (result.consumed) {
            await this._spendOracleToken();
        }
        return result;
    }

    /** 扣 1 張求籤令、累計占卜次數、存檔並廣播庫存變動 */
    private async _spendOracleToken(): Promise<void> {
        this._setInventory(consumeItem(this._inventory, ITEM_ORACLE_TOKEN) ?? this._inventory);
        this._oracleCount += 1;
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
    }

    public isPedigreeProbed(fatherId: string, motherId: string): boolean {
        return this._pedigreeProbes.indexOf(pedigreeProbeKey(fatherId, motherId)) >= 0;
    }

    /** 譜牒密考：同一對只收一次；不是占卜，不累計占卜次數。求籤令不足時回傳 false */
    public async probePedigree(fatherId: string, motherId: string): Promise<boolean> {
        if (this.isPedigreeProbed(fatherId, motherId)) return true;
        return this._payOracleProbe(PEDIGREE_PROBE_COST, () => {
            this._pedigreeProbes = [...this._pedigreeProbes, pedigreeProbeKey(fatherId, motherId)];
        });
    }

    public isHiddenLineageProbed(fatherId: string, motherId: string): boolean {
        return this._hiddenLineageProbes.indexOf(pedigreeProbeKey(fatherId, motherId)) >= 0;
    }

    /** 隱藏血脈：與譜牒密考各自收費；同一對只收一次。求籤令不足時回傳 false（PROG-2-1833） */
    public async probeHiddenLineage(fatherId: string, motherId: string): Promise<boolean> {
        if (this.isHiddenLineageProbed(fatherId, motherId)) return true;
        return this._payOracleProbe(HIDDEN_LINEAGE_COST, () => {
            this._hiddenLineageProbes = [...this._hiddenLineageProbes, pedigreeProbeKey(fatherId, motherId)];
        });
    }

    public isStatProbed(generalId: string, stat: RumorStatKey): boolean {
        return this._statProbes.indexOf(statProbeKey(generalId, stat)) >= 0;
    }

    /** 單維細查：同一人同一維只收一次；求籤令不足時回傳 false（PROG-2-1834） */
    public async probeStat(generalId: string, stat: RumorStatKey): Promise<boolean> {
        if (this.isStatProbed(generalId, stat)) return true;
        return this._payOracleProbe(STAT_PROBE_COST, () => {
            this._statProbes = [...this._statProbes, statProbeKey(generalId, stat)];
        });
    }

    private async _payOracleProbe(cost: number, record: () => void): Promise<boolean> {
        const inventory = consumeItem(this._inventory, ITEM_ORACLE_TOKEN, cost);
        if (!inventory) return false;
        this._setInventory(inventory);
        record();
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        return true;
    }

    /** 扭曲預言借用關鍵詞的因子：字典裡可判定色系的因子 */
    private _prophecyKeywordSources(): ProphecyKeywordSource[] {
        const out: ProphecyKeywordSource[] = [];
        for (const def of Array.from(this._factorDictionary?.values() ?? [])) {
            const color = resolveFactorColor(def.id, this._factorDictionary);
            if (color) out.push({ id: def.id, color, displayName: def.displayName });
        }
        return out;
    }

    /** 整組覆寫出戰卡組（以 catalogIds 過濾未知 ID、去重、截到上限）並自動存檔 */
    public async setDeck(ids: readonly string[], catalogIds?: readonly string[]): Promise<string[]> {
        this._deck = normalizeDeck(ids, catalogIds);
        await this._commitDeck();
        return this.deck;
    }

    /** 選卡 UI 點一張卡：在卡組內就移除，否則加入（滿了不變）；有變動才存檔並廣播 */
    public async toggleDeckCard(cardId: string, catalogIds: readonly string[]): Promise<DeckToggleOutcome> {
        const result = toggleDeckCard(this._deck, cardId, catalogIds);
        if (result.outcome === 'added' || result.outcome === 'removed') {
            this._deck = result.deck;
            await this._commitDeck();
        }
        return result.outcome;
    }

    /**
     * 主動指令（培育／攻城／結緣）的壽命消耗入口：更新名冊但不存檔，由呼叫端的 persist 一併存。
     * 死亡事件暫存到下一次季結。找不到武將回傳 null。
     */
    /**
     * 20 歲轉職：扣轉職令 ×1、設定副職並存檔（PROG-2-0226）。
     * 名冊找不到武將或沒有主職資料時回傳 null；條件不符時回傳 ok=false 且不扣轉職令。
     */
    public async changeJob(generalId: string, targetSubClass: JobClass): Promise<JobChangeResult | null> {
        const orders = itemCount(this._inventory, ITEM_JOB_CHANGE_ORDER);
        const applied = applyJobChangeToRoster(this._roster.getAll() as JobWiringGeneral[], generalId, targetSubClass, orders);
        if (!applied) return null;
        if (applied.result.ok) {
            this._roster.replaceAll(applied.roster);
            this._setInventory(consumeItem(this._inventory, ITEM_JOB_CHANGE_ORDER) ?? this._inventory);
            this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        }
        if (this._autoSave && this._save) {
            await this.save();
        }
        return applied.result;
    }

    public spendLifespan(generalId: string, command: LifespanCommand): ActiveLifespanResult | null {
        const current = this._roster.getAll();
        const applied = applyActiveLifespanToRoster(current, generalId, command, this._random);
        if (!applied) return null;
        // 首年目標「第一次親子談話」的替代判定：培育互動算一次
        if (command === 'nurture') this.reportYear1Goal({ type: 'nurture' });
        this._preLifespanRoster ??= current;
        this._roster.replaceAll(applied.roster);
        for (const event of applied.result.events) {
            if (event.type === 'died') {
                this._pendingLifespanEvents.push({ type: 'died', generalId: event.generalId, age: event.age });
            }
        }
        return applied.result;
    }

    /** 動態關係互動（KIN-10）：回補親密度，有變動才自動存檔；沒有該對關係回傳空陣列 */
    public async interactDynamicRelation(uidA: string, uidB: string): Promise<DynamicRelation[]> {
        const updated = this.dynamicRelations.interact(uidA, uidB);
        if (updated.length > 0 && this._autoSave && this._save) {
            await this.save();
        }
        return updated;
    }

    /**
     * 結緣受孕後的動態關係（KIN-06 / KIN-10）：父母記為夫妻（bonding），父與母各與子嗣記為親子（parentage）。
     * 同一對同一型別只留第一筆；有新增才自動存檔。回傳三筆記錄結果（順序：夫妻、父子、母子）。
     */
    public async recordBreedingRelations(fatherUid: string, motherUid: string, childUid: string): Promise<DynamicRelationResult[]> {
        const season = this._clock.state.totalSeasonsElapsed;
        const results = [
            this.dynamicRelations.record('bonding', fatherUid, motherUid, season),
            this.dynamicRelations.record('parentage', fatherUid, childUid, season),
            this.dynamicRelations.record('parentage', motherUid, childUid, season),
        ];
        // 生下女兒時登記，年末才會長大並走及笄分流（PROG-2-1787）；子嗣出生時已在名冊
        const child = this._roster.getAll().find((g) => g.id === childUid);
        const daughterAdded = child?.gender === '女' && this._appendDaughter({ id: childUid, age: child.age ?? 0, role: null });
        if ((daughterAdded || results.some((r) => r.ok && r.created)) && this._autoSave && this._save) {
            await this.save();
        }
        return results;
    }

    /** Legacy_Count（RET-07）：跨世代成就次數，唯讀 */
    public get legacyCount(): number {
        return this._legacyCount;
    }

    /**
     * 世代成就入帳（RET-07）：獎勵加到轉蛋錢包的靈玉，次數累加，有成就才自動存檔。
     * 錢包為 null（存檔沒有）時以 STARTER_GACHA_WALLET 為基底，避免入帳後起始資源歸零。
     */
    public async applyLegacyAchievements(achievements: readonly LegacyAchievement[]): Promise<{ granted: number; legacyCount: number }> {
        if (achievements.length === 0) return { granted: 0, legacyCount: this._legacyCount };
        const { wallet, granted } = grantLegacyRewards(this._gachaWallet ?? STARTER_GACHA_WALLET, achievements);
        this._gachaWallet = normalizeGachaWalletSave(wallet);
        this._gachaRevision += 1;
        this._legacyCount += achievements.length;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { granted, legacyCount: this._legacyCount };
    }

    /** 攻城戰開戰的壽命消耗（PROG-2-0237）：扣完即存檔；武將不在名冊時回傳 null */
    public async spendSiegeLifespan(generalId: string): Promise<ActiveLifespanResult | null> {
        const result = this.spendLifespan(generalId, 'siege');
        if (result && this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /**
     * 季末民心與人口結算（PROG-2-9138）：糧草足夠 +3／糧荒 −5（沿用季末缺糧門檻），上季完成外交任務 +2；
     * 民心夾在 0～100 後，人口依新民心成長（上限依太守府等級）。開倉賑濟 +15 已在大廳任務結算時入帳。
     */
    private _settleCityEconomySeason(previousSeason: number, foodShortage: boolean): void {
        let delta = foodShortage ? MORALE_DELTA.foodShortage : MORALE_DELTA.foodEnough;
        if (this._domesticLog.lastSeason === previousSeason && this._domesticLog.lastTask === 'diplomacy') delta += MORALE_DELTA.diplomacyDone;
        const morale = clampMorale(this._cityEconomy.morale + delta);
        const population = advancePopulation(this._cityEconomy.population, morale, populationCapOf(this._territoryLevel));
        this._cityEconomy = { population, morale };
    }

    /**
     * 季報區段（PROG-2-9155，使用者裁決 69）：本季行動來自季內累計與內政紀錄，人口民心取季前後值，
     * 武將心聲取心智離線台詞（優先強烈心情或本季剛發生事件的武將，最多 3 則）。結果由純函式組出。
     */
    private _buildSeasonReportSections(season: number, economyBase: CityEconomyState, hallMissionReport: HallMissionSeasonReport | undefined, idleLines: readonly string[], autoDomestic?: AutoDomesticReport, advisorIntel = 0): SeasonReportSection[] {
        const previous = season - 1;
        const domesticLog = this._domesticLog;
        const task = domesticLog.lastSeason === previous ? domesticLog.lastTask : null;
        const grant = domesticLog.lastSeason === previous ? domesticLog.lastGrant : undefined;
        const voices: MindVoiceCandidate[] = this._roster.getAll()
            .filter((g) => g.status !== 'dead' && !(g as { isMentorCard?: boolean }).isMentorCard)
            .map((g) => {
                const ctx = this._mindContext(g.id);
                const line = this.mind.barkFor(g.id, 'MORNING', season, ctx);
                const justHappened = this.mind.recentMemories(g.id, 3).some((m) => m.season >= previous);
                return { generalId: g.id, name: g.name, mood: this.mind.moodOf(g.id, ctx), text: line.text, source: line.source, justHappened };
            });
        return buildSeasonReportSections({
            activity: this._seasonActivity,
            translate: (key) => services().i18n.t(key),
            domestic: task ? { taskName: TASK_LABEL[task], ...(grant ? { gainText: `${RESOURCE_LABEL[grant.resource]} +${grant.amount}` } : {}), ...(autoDomestic ? { auto: { governorName: autoDomestic.governorName, raiserName: autoDomestic.raiserName } } : {}) } : null,
            hallMissions: hallMissionReport ? { settled: hallMissionReport.settled, succeeded: hallMissionReport.succeeded } : null,
            idleLines,
            advisorIntel,
            rumorLines: this._rumorOutcomes.map((o) => rumorOutcomeLine(o, nationDef(o.nationId)?.name ?? o.nationId, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args), services().i18n.locale)),
            workLines: seasonWorkStoryLines(this._seasonWorkers(), previous),
            population: { before: economyBase.population, after: this._cityEconomy.population },
            morale: { before: economyBase.morale, after: this._cityEconomy.morale },
            voices,
        });
    }

    /** 上班紀事要列的人：在世、非師範卡；學府／出門／被俘的狀態沿用行蹤判斷 */
    private _seasonWorkers(): SeasonWorker[] {
        return this._roster.getAll()
            .filter((g) => g.status !== 'dead' && !(g as { isMentorCard?: boolean }).isMentorCard)
            .map((g) => {
                const at = whereaboutsOf(g.id, this.occupancyHost.service.query(g.id), this.gameTime.totalSeasonsElapsed, Date.now(), this.travel);
                const away = isCaptive(g) ? 'away' : at.kind === 'academy' ? 'academy' : at.away ? 'away' : 'none';
                return { id: g.id, name: g.name, away, age: g.age ?? Number.POSITIVE_INFINITY };
            });
    }

    /** 風雲榜殺敵榜用的敵將戰力（未縮放模板戰力，同 AiPowerMatch.evaluateAiPower）；找不到敵將回 0 */
    private _enemyPowerOf(generalId: string | null | undefined): number {
        if (!generalId) return 0;
        const g = this._generalTemplates.find((t) => t.id === generalId);
        if (!g) return 0;
        return evaluateAiPower({
            str: g.str ?? 0,
            int: g.int ?? 0,
            lea: g.lea ?? 0,
            pol: g.pol ?? 0,
            cha: g.cha ?? 0,
            luk: g.luk ?? 0,
            ageStage: aiAgeStageOf(g.age ?? 30),
            tacticTpCosts: (g.tacticSlots ?? []).map((slot) => getTacticTpCost(slot.tacticId)),
            reincarnation: g.rebirthCount ?? 1,
        });
    }

    /** 風雲榜治理記帳（PROG-2-9601）：上季內政入帳（lastGrant）歸給當時指派該任務的武將 */
    private _recordAnnualGovernance(previousSeason: number, quarter: number): void {
        const log = this._domesticLog;
        const grant = log.lastSeason === previousSeason ? log.lastGrant : undefined;
        if (!grant || !log.lastTask) return;
        for (const assignment of this._governance) {
            if (assignment.task !== log.lastTask) continue;
            AnnualRankingHook.recordGovernance({
                generalId: assignment.generalUid,
                quarter,
                taskType: assignment.task,
                output: grant.amount,
            });
        }
    }

    /** 季度治理報告（領地治理 §G）：上一季內政入帳加上季結算增加的糧草與城市兵源 */
    private _buildGovernanceReport(before: MilitaryReserve, previousSeason: number): string | null {
        const gains: Partial<Record<'food' | 'gold' | 'fame' | 'cityTroops', number>> = {
            food: Math.max(0, this._military.food - before.food),
            cityTroops: Math.max(0, this._military.cityTroops - before.cityTroops),
        };
        // 上季內政產出在選任務當下就已入帳，不屬於換季前後的差額；分開註明，提示數字才等於頂欄實際變化
        const grant = this._domesticLog.lastSeason === previousSeason ? this._domesticLog.lastGrant : undefined;
        return governanceReportLine(gains, grant ? { [grant.resource]: grant.amount } : undefined);
    }

    /** 雜貨鋪收購行情的換季上下文接收端（由 ServiceLoader 接到本機 API）。 */
    private _marketSellSink: ((ctx: { seasonIndex: number; seed: string }) => void) | null = null;
    public setMarketSellSink(sink: ((ctx: { seasonIndex: number; seed: string }) => void) | null): void {
        this._marketSellSink = sink;
        this._syncMarketSellContext();
    }
    /** 行情以季序與年份決定（每季固定，讀檔後一致）。 */
    private _syncMarketSellContext(): void {
        this._marketSellSink?.({ seasonIndex: this._clock.state.totalSeasonsElapsed, seed: lifeMarketSeedOf(this.clanUuid, this._clock.state.currentYear) });
    }

    /** 已經過完的季數（唯讀；第一季還沒結束＝0） */
    public get seasonsElapsed(): number {
        return this._clock.state.totalSeasonsElapsed;
    }

    /** 換季世界事件接收端（SeasonShowCycle；PROG-2-12278）：預設不掛，不改既有行為。換季時呼叫，帶剛結束那一季的絕對季序（第一次換季＝0，春）。 */
    private _seasonWorldSink: ((ctx: { seasonIndex: number }) => void) | null = null;
    public setSeasonWorldSink(sink: ((ctx: { seasonIndex: number }) => void) | null): void {
        this._seasonWorldSink = sink;
    }

    /** 地點偶遇：目前的偶遇模型（換季時先把次數重置）。畫面面板與結算都用這一份。 */
    /** 街上一起練的狀態（讀取用複本）；結算後用 setLifePracticeState 寫回 */
    public get lifePracticeState(): LifePracticeJoinState {
        return normalizePracticeJoinState(this._lifePractice);
    }

    public setLifePracticeState(next: LifePracticeJoinState): void {
        this._lifePractice = normalizePracticeJoinState(next);
    }

    /** 街頭奇遇狀態（讀寫由抽選函式負責；存檔由 snapshot 帶出） */
    public get streetEncounterState(): StreetEncounterState {
        return this._streetEncounter;
    }

    /** 街頭奇遇狀態寫入（抽選函式改完後呼叫；存檔隨 snapshot 帶出） */
    public setStreetEncounterState(state: StreetEncounterState): void {
        this._streetEncounter = normalizeStreetEncounterState(state);
    }

    /** 街頭武將精力（只在記憶體、不進存檔）：離開大街再進來沿用；開新局與讀檔時清空 */
    private _streetEnergyRuntime: Record<string, number> = {};

    public get streetEnergyRuntime(): Readonly<Record<string, number>> {
        return this._streetEnergyRuntime;
    }

    public setStreetEnergyRuntime(values: Record<string, number>): void {
        this._streetEnergyRuntime = { ...values };
    }

    public get lifeEncounterModel(): LifeEncounterModel {
        this._lifeEncounter.onSeasonChange(this._clock.state.totalSeasonsElapsed);
        return this._lifeEncounter;
    }

    /** 玩家選完偶遇選項後呼叫：好感進友誼服務、銀兩走呼叫端給的錢包埠（wallet.* 命令）；銀兩不夠時整件不生效。 */
    public async settleLifeEncounter(outcome: EncounterOutcome, silver: EncounterSilverPort): Promise<EncounterSettleResult> {
        // 銀兩和好感寫在同一筆
        return withSavesHeld(this, () => this._settleLifeEncounter(outcome, silver));
    }

    private async _settleLifeEncounter(outcome: EncounterOutcome, silver: EncounterSilverPort): Promise<EncounterSettleResult> {
        const result = await settleEncounterOutcome(outcome, {
            addFriendship: (generalId, delta, reason) => { FriendshipService.getInstance().add(generalId, delta, reason); },
            ...silver,
        });
        if (result.ok && result.friendship !== 0 && this._autoSave && this._save) this._saveQuietly();
        if (result.ok) this._offerMount('encounter');
        return result;
    }

    /** epochMs 用來判斷月卡是否有效（月卡期間精力回復 ×1.2，VIT-08）；預設現在時間 */
    public async advanceSeason(epochMs: number = Date.now()): Promise<SeasonAdvancedPayload> {
        this._noteOpeningAction(null);
        // 上一季還沒寫進檔：先補存，仍存不了就不往下走（丟錯，季不推進）
        if (this._saveFailing && this._autoSave && this._save) await this.save();
        let hold = 0;
        this._busy += 1;
        try {
            return await this._advanceSeason(epochMs, () => { hold = this._holdSaves(this.seasonSaveHoldMs); });
        } finally {
            if (hold === this._saveHoldSeq) this._dropSaveHold();
            this._busy -= 1;
        }
    }

    private async _advanceSeason(epochMs: number, holdSaves: () => void): Promise<SeasonAdvancedPayload> {
        // 學府修業期間外界時間凍結（PROG-2-9189）：結業流程要先清掉學府紀錄才會推進 1 季
        if (this.isAcademyActive) throw new AcademyFrozenError();
        // 第一年新流程：秋天沒打贏黃巾、冬天沒打贏夜襲都不能往下走
        const gate = this.seasonGateStageId();
        if (gate) throw new SeasonGateError(gate);
        // 第一年新流程：跨季前對一次帳，冬天最後才交到的熟人不會因為跨年而算不到
        if (this.isReworkSave()) this.syncYear1Goals();
        // 自動治理：這季還沒做內政就照建議做一次（時間推進前，算在剛結束的這一季）
        const autoDomestic = this._autoGovernance ? await this._runSuggestedDomestic() : undefined;
        // 自動內政照舊當場存檔（中斷後不重做）；之後的強制退役、道具命令也會要求存檔，整季算完才落盤
        holdSaves();
        const economyBase = this._seasonEconomyBase ?? { ...this._cityEconomy };
        const advance = this._clock.advanceSeason();
        this._syncMarketSellContext();
        this._seasonWorldSink?.({ seasonIndex: advance.previous.totalSeasonsElapsed }); // 剛結束的那一季（0 起算）
        this._tickTravel();
        // 動態關係每季衰退（KIN-10）：親密度歸 0 只是加成歸零，關係保留
        this.dynamicRelations.decaySeason();
        // 閒置提案：上一季已准的在換季時結算並釋放占用，再替新一季舉手（QLIFE-04）
        const idleSettled = this._settleIdleProposals();
        const beforeRoster = this._roster.getAll();
        // 主動扣壽命致死的武將在 beforeRoster 已是陣亡；虎符結算要用扣壽命之前的名冊才認得出「這次才死」
        const deathBaseline = this._preLifespanRoster ?? beforeRoster;
        this._preLifespanRoster = null;
        const aging = ageGeneralsOneSeason(beforeRoster, this._random);
        const agingEvents = [...this._pendingLifespanEvents, ...aging.events];
        this._pendingLifespanEvents = [];
        const unveil = unveilDueGenerals(aging.roster as UnveilingGeneral[], {
            season: advance.current.totalSeasonsElapsed,
            dictionary: this._factorDictionary,
        });
        if (unveil.events.length > 0) {
            this._raiseMilestone(2);
        }
        const recovered = recoverVitalityOneSeason(unveil.roster, advance.current.totalSeasonsElapsed - 1,
            monthlyCardVitalityMultiplier(this._monthlyCard, epochMs));
        const bred = advanceBreedingSeason(holdPregnancyVigor(unveil.roster, recovered));
        let roster: GeneralConfig[] = bred.generals;
        let lifecycle: LifecycleSettlement | undefined;
        // 生平印記要在季結歸檔前寫入，歸檔快照才帶得到（G2 §E #7）
        const newlyDead = roster
            .filter((general) => isGeneralDead(general) && !deathBaseline.some((before) => before.id === general.id && isGeneralDead(before)))
            .map((general) => general.id);
        const deathImprints = this._imprintLives(roster, newlyDead);
        roster = deathImprints.roster;
        // 季結會把死者從名冊移除，所以陣亡虎符要用移除前的名冊結算，否則真實 lifecycle 下一個都抓不到
        const rosterBeforeLifecycle = roster;
        if (this._lifecycle) {
            const settled = await this._lifecycle.settleSeason(roster, advance, agingEvents);
            roster = settled.roster;
            lifecycle = settled.settlement;
            await this._syncLocalDeadIds();
        }
        this._roster.replaceAll(roster);
        this._lineage = recordNewbornFamilyArts(this._lineage, this._roster.getAll(), bred.pregnancyEnded, advance.current.currentYear);
        this._rollBirthOathGifts(bred.pregnancyEnded);
        this._pruneFinishedPrenatal();
        this._queuePrenatalFamily();
        const nursingLines = this._settleNursing(bred.pregnancyEnded, advance.current.totalSeasonsElapsed);
        const clanStipendLine = this._grantClanStipend();
        this._emitLifeImprints(deathImprints.imprinted);
        this._clearLeadIfGone();
        this._releaseServedCaptives(advance.current.totalSeasonsElapsed);
        this._releaseGearOfInactiveGenerals();
        this._settleOpenHallAssigns(formatSeasonLabel(advance.previous));
        this._settleDeaths(deathBaseline, rosterBeforeLifecycle, advance.current.totalSeasonsElapsed);
        // 退役雙軌（SPI-01）：60 歲可主動榮譽退役；滿 65 歲仍在位的由系統強制轉教官卡
        const forcedRetirements = await this._forceRetireOverAge();
        this._settleLifeBondBirths(advance.current.totalSeasonsElapsed); // 生活圈結親生子（不靠進街）；存檔併入本次換季結尾那一次
        // 陣亡或退休的武將不再佔著內政任務格
        this._governance = this._governance.filter((a) => roster.some((general) => general.id === a.generalUid && general.status !== 'dead' && !(general as { isMentorCard?: boolean }).isMentorCard));
        if (this._autoGovernance) this._fillAutoGovernance();
        // 舊存檔任命的未滿歲數者也在這裡卸任
        if (this._magistrateUid && !roster.some((general) => general.id === this._magistrateUid && general.status !== 'dead' && !isUnderOfficeAge(general.age))) this._magistrateUid = null;
        this._vacateGonePosts();
        this._recordSoulFragmentsFor(beforeRoster, agingEvents);
        const clanTierUp = await this._refreshClanTier();
        const beforeTokens = this._inventory;
        const tokens = grantSeasonalOracleTokens(this._inventory);
        this._setInventory(tokens.inventory);
        this._recordGain(beforeTokens, 'EVENT');
        await this._settleSeasonItemGrants(advance.current.totalSeasonsElapsed);
        this._tallyFoodDiscountArmed = this._military.food < TALLY_SHORTAGE_FOOD_THRESHOLD;
        // 三國日報素材：缺糧（與虎符缺糧同一門檻，暫定）
        // 缺口 = 門檻 − 目前糧草（RET-05 復仇取回的基數，暫定）
        if (this._tallyFoodDiscountArmed) this.recordPlayerLog('RESOURCE_LOW', '糧草', undefined, TALLY_SHORTAGE_FOOD_THRESHOLD - this._military.food);
        const reserveBeforeSettle = this._military;
        const seasonFoodMultiplier = seasonModifiersOf(advance.previous.currentSeason).foodMultiplier;
        this._military = regenMilitaryOneSeason(this._military, 1, seasonFoodMultiplier);
        // 人口紅利（PROG-2-9138）：以結算前的人口、民心入帳，與太守府畫面顯示一致；黃金看上季商業任務，糧草看固定補給
        const goldBonus = populationBonusAmount(commerceGoldBase(this._domesticLog, advance.previous.totalSeasonsElapsed), this._cityEconomy.population, this._cityEconomy.morale);
        if (goldBonus > 0) this._missionWallet?.grant(goldBonus);
        const foodBonus = populationBonusAmount(Math.floor(FOOD_PER_SEASON * Math.max(0, seasonFoodMultiplier)), this._cityEconomy.population, this._cityEconomy.morale);
        if (foodBonus > 0) this._military = { ...this._military, food: Math.min(this._military.foodCap, this._military.food + foodBonus) };
        // 監獄產出：情報累積；資源暫定折成糧草（不超過糧草上限）
        const prisonYield = prisonYieldOneSeason(this._prison.prisoners);
        this._prison = { ...this._prison, intel: this._prison.intel + prisonYield.intel };
        // 開關關掉抓俘虜時，情報改由軍師回報（舊檔大牢裡的人照舊另外產出）
        const advisorIntel = !captureClosed(parseCaptureRules(captureRulesData)) ? 0 : advisorIntelOf(
            this._roster.getAll()
                .filter((g) => !isGeneralDead(g) && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard)
                .map((g) => this._percentGeneral(g.id)?.int ?? this._percentGeneral(g.id)?.stats?.int ?? 0),
            advisorIntelData.ratio,
        );
        if (advisorIntel > 0) this._prison = { ...this._prison, intel: this._prison.intel + advisorIntel };
        this._military = { ...this._military, food: Math.min(this._military.foodCap, this._military.food + prisonYield.resource) };
        this._settleSandtableFlags();
        const governanceReport = this._buildGovernanceReport(reserveBeforeSettle, advance.previous.totalSeasonsElapsed);
        const domesticOutcomeCues = buildDomesticSeasonCues({ food: Math.max(0, this._military.food - reserveBeforeSettle.food), cityTroops: Math.max(0, this._military.cityTroops - reserveBeforeSettle.cityTroops), gold: goldBonus });
        // Without a bound wallet the gold bonus was not credited, so it must not be announced
        const seasonIncome = { gold: this._missionWallet ? Math.max(0, goldBonus) : 0, food: Math.max(0, this._military.food - reserveBeforeSettle.food), troops: Math.max(0, this._military.cityTroops - reserveBeforeSettle.cityTroops) };
        this._recordAnnualGovernance(advance.previous.totalSeasonsElapsed, advance.previous.currentSeason);
        // 大廳任務：到期結算 → 過期 → 補新（PROG-2-9130，§9）；頂欄資源在這裡就已更新，彈窗關閉前即可見
        const hallMissionReport = await this._runMissionSeason();
        this._settleCityEconomySeason(advance.previous.totalSeasonsElapsed, this._tallyFoodDiscountArmed);
        // 無期徒刑傳家寶物掉落（EQP-09，機率暫定）
        const treasures = rollPrisonTreasureDonors(this._prison.prisoners, this._random);
        if (treasures.length > 0) {
            const beforeTreasure = this._inventory;
            this._setInventory(addItem(this._inventory, ITEM_TREASURE, treasures.length));
            this._recordGain(beforeTreasure, 'DROP');
        }
        // 放走俘虜的未來來投（5%）：依 uid 查配置以初始狀態入冊；查不到配置就略過並記警告
        await this._syncLocalDeadIds();
        const futureReturns = rollFutureReturns(this._prison, advance.current.totalSeasonsElapsed, this._random);
        this._prison = futureReturns.state;
        const returning: GeneralConfig[] = [];
        for (const entry of futureReturns.returned) {
            // 待歸隊期間已故（老死、陣亡）：不復活；紀錄已由 rollFutureReturns 移除，不發通知與好感
            if (this.isLocallyDead(entry.targetUid)) continue;
            const template = this._generalTemplates.find((general) => general.id === entry.targetUid);
            if (template) returning.push({ ...template });
            else console.warn(`[prison] 來投武將 ${entry.targetUid} 查無配置，略過`);
        }
        if (returning.length > 0) this.enrollGenerals(returning);

        this._yearAgingEvents.push(...agingEvents);
        let yearReport: YearReport | undefined;
        if (advance.yearEnded) {
            const unwed = listUnwedEligible(this._roster.getAll());
            yearReport = buildYearReport(advance.previous.currentYear, this._yearAgingEvents, unwed.map((general) => general.name || general.id), this._yearEndDefenseResult, unwed.map((general) => general.id));
            yearReport = { ...yearReport, ...yearHighlights(advance.previous.currentYear, advance.previous.totalSeasonsElapsed, this._journal.entries, this._roster.getAll() as readonly { id: string; graduationRating?: string; graduatedSeason?: number }[]) };
            this._yearAgingEvents = [];
        }
        const comingOfAge = advance.yearEnded ? this._liveDaughters(this._tickDaughtersOneYear()) : [];
        this.applyPendingTerritoryUpgrade();
        const quarterlyReports = buildQuarterlyBattleReportRows(this._roster.getAll());
        this.recordSeasonJournal(advance.previous, quarterlyReports);
        const rivalsBeforeTick = this._rivals;
        const rivalBattles = this._tickRivals();
        // MVP 定案：一季＝傭兵一日（PROG-2-1154，使用者裁定）
        const mercenaryDay = this._tickMercenaryDay();
        void this._flushPartingGifts();
        const departedUids = mercenaryDay.events.filter((e) => e.type === 'departed').map((e) => e.uid);
        // 用另一條由季數與目前亂數狀態導出的序列，不消耗主亂數，既有結算的結果不變
        const governanceSeason = advance.current.totalSeasonsElapsed;
        const governanceRandom = this._governanceEventRandom ?? remarkRandomOf(`governance|${governanceSeason}|${this._seeded.snapshot().state}`);
        this._governanceEvent = rollGovernanceEvent(governanceSeason, governanceRandom);
        // 武將性格自發事件（LOOP-01）：同樣用另一條序列，不消耗主亂數；上一季沒回應的作廢
        const personalityRandom = this._seasonEventRandom ?? remarkRandomOf(`personality|${governanceSeason}|${this._seeded.snapshot().state}`);
        this._seasonPersonality = rollSeasonPersonalityEvents(this._roster.getAll(), governanceSeason, personalityRandom, this.mind.experienceWeights(this._roster.getAll().map((g) => g.id), governanceSeason), this._seasonPersonality);
        // 武將心智季結算（PROG-2-9146）：冷落計數、離隊者清理；同樣用另一條序列，不消耗主亂數
        this._mindWrite().onSeasonSettle(governanceSeason, remarkRandomOf(`mind|${governanceSeason}|${this._seeded.snapshot().state}`), this._roster.getAll().filter((g) => g.status !== 'dead').map((g) => g.id), (id) => this._mindContext(id));
        processUnwedMarriageReminders({
            mind: this._mindWrite(),
            roster: this._roster.getAll(),
            season: governanceSeason,
        });
        // 三國季報（LOOP-03）：同樣用另一條序列；上一季沒抉擇的奇遇作廢
        this._chronicleArchive = archiveSeasonChronicle(this._chronicleArchive, this._seasonChronicle, governanceSeason);
        this._seasonChronicle = this._synthesizeChronicle(governanceSeason);
        // 代際傳承（LOOP-04）：本季 5 歲開獎的子嗣排入抓周，跨過 15 歲的已開獎子嗣排入及冠入學
        this._lineageQueue = enqueueLineageMilestones(this._lineageQueue, [
            ...unveil.events.map((event) => ({ kind: 'grasp' as const, generalId: event.generalId, season: governanceSeason })),
            ...comingOfAgeCrossings(beforeRoster as unknown as LineageGeneral[], this._roster.getAll() as unknown as LineageGeneral[])
                .map((generalId) => ({ kind: 'coming-of-age' as const, generalId, season: governanceSeason })),
        ]);
        const eventNotice = this.governanceEventNotice;
        const yuedanLines = advance.yearEnded ? yuedanBannerLines(this._roster.getAll()) : [];
        const omenLines = advance.yearEnded ? this._recordChildOmens() : [];
        const growthEventsQueued = advance.yearEnded ? this._queueBloodlineGrowthEvents(advance.current.currentYear) : [];
        this._recordDeathEpitaphs(rosterBeforeLifecycle, agingEvents);
        // 一次性季事件：進到該年該季時挑
        const storyEvents = this._withChildLookCard(this._seasonStoriesAt(advance.current.currentYear, advance.current.currentSeason), advance.current.currentYear, advance.current.currentSeason);
        // 去年的提親還沒回覆就保留、不擲新的；擲的話同樣不消耗主亂數
        if (advance.yearEnded) {
            this._familySynergy = finalizeAdultChildren(this._familySynergy, this._roster.getAll());
            this.voidStaleMarriageProposal();
            if (this.isAdultHousehold()) this._marriageProposal ??= rollMarriageProposal(this._roster.getAll().filter((g) => !this._isMarried(g.id)), this._clanTier, `suitor-${governanceSeason}`, remarkRandomOf(`marriage|${governanceSeason}|${this._seeded.snapshot().state}`), this._familySynergy);
        }
        // 結緣媒人導流判定（PROG-2-9613）：開場教學後首次換季（紅娘叩門）與春季常規求親導流
        let matchmakerOfferNotice: MatchmakerOfferNotice | undefined;
        const offer = this.matchmakerOffer();
        const spouseCap = this._familyConfig ? spouseCapFor(this._familyConfig, this.territoryLevel) : 2;
        const mmTrigger = checkMatchmakerTrigger({
            totalSeasonsElapsed: advance.current.totalSeasonsElapsed,
            currentSeason: advance.current.currentSeason,
            isOpeningDone: this._openingPhase === null,
            firstVisitDone: this._matchmakerFirstVisitDone,
            spouseCount: this._family.spouseCount(),
            spouseCap,
            remainingOffers: offer.remaining,
        });
        if (mmTrigger && offer.open) {
            if (mmTrigger.promptType === 'first-visit') {
                this._matchmakerFirstVisitDone = true;
            }
            matchmakerOfferNotice = {
                ...mmTrigger,
                candidates: offer.candidates,
            };
        }
        const seasonReportSections = this._buildSeasonReportSections(governanceSeason, economyBase, hallMissionReport, idleSettled.map((r) => r.text), autoDomestic, advisorIntel);
        // 與換季同一筆存檔：讀檔重來會連同換季一起重做，不會多領也不會漏領
        const diploLetterLines = diploLetterEnabled() ? await this._grantDiploLetters(advance.yearEnded, advance.current.currentYear, advance.current.currentSeason, rivalsBeforeTick) : [];
        this._seasonActivity = emptySeasonActivity();
        this._seasonEconomyBase = { ...this._cityEconomy };
        // 新一季閒置武將舉手（種子＝季＋武將 id；已有帳本不重抽）
        this._idleProposalHost().ensureSeason();
        this._offerMount('caravan');
        const payload: SeasonAdvancedPayload = { seasonReportSections, ...(idleSettled.length > 0 ? { idleProposalLines: idleSettled.map((r) => r.text) } : {}), ...(matchmakerOfferNotice ? { matchmakerOfferNotice } : {}), ...(nursingLines.length > 0 ? { nursingLines } : {}), ...(clanStipendLine ? { clanStipendLine } : {}), ...(forcedRetirements.length > 0 ? { forcedRetirements, forcedRetirementNames: forcedRetirements.map((id) => rosterBeforeLifecycle.find((general) => general.id === id)?.name ?? id) } : {}), ...(yuedanLines.length > 0 ? { yuedanLines } : {}), ...(omenLines.length > 0 ? { omenLines } : {}), ...(storyEvents.length > 0 ? { storyEvents } : {}), ...(growthEventsQueued.length > 0 ? { growthEventsQueued } : {}), ...(this._tallyFoodDiscountArmed ? { foodLowLine: FOOD_LOW_LINE } : {}), ...(treasures.length > 0 ? { prisonTreasureLines: treasures.map((entry) => prisonTreasureLine(entry.targetName, ITEM_DISPLAY_NAMES[ITEM_TREASURE])) } : {}), ...(governanceReport ? { governanceReport } : {}), ...(autoDomestic ? { autoDomestic } : {}), ...(domesticOutcomeCues.length > 0 ? { domesticOutcomeCues } : {}), ...(seasonIncome.gold > 0 || seasonIncome.food > 0 || seasonIncome.troops > 0 ? { seasonIncome } : {}),...(eventNotice ? { governanceEventLine: eventNotice } : {}), advance, agingEvents, unveilings: unveil.events, lifecycle, oracleTokensGranted: tokens.granted, yearReport, quarterlyReports, ...(hallMissionReport ? { hallMissionReport } : {}), ...(rivalBattles.length > 0 ? { rivalBattles } : {}), ...(departedUids.length > 0 ? { mercenaryDepartures: departedUids } : {}), ...(mercenaryDay.dayThreeUids.length > 0 ? { mercenaryDayThree: mercenaryDay.dayThreeUids } : {}), ...(mercenaryDay.trustUids.length > 0 ? { mercenaryTrust: mercenaryDay.trustUids } : {}) };
        if (diploLetterLines.length > 0) payload.diploLetterLines = diploLetterLines;
        this._dropSaveHold();
        this._saveWanted = false;
        if (this._autoSave && this._save) {
            // 寫不進去不丟錯：記憶體已到下一季，季末步驟要照常跑完一次；之後存成一次就完整落盤
            await this.save().catch((error) => console.warn('[GameSession] 換季存檔失敗', error));
        }

        this._emit(GAME_SESSION_EVENTS.SeasonAdvanced, payload);
        if (clanTierUp) this._emit(GAME_SESSION_EVENTS.ClanTierUp, clanTierUp);
        const eraReset = buildEraResetEvent(advance.current.totalSeasonsElapsed);
        if (eraReset) {
            // 天下大亂：官職階位、經驗與解鎖歷史保留（OFC-09，F-3）
            this._officerState = applyEraShiftToOfficerState(this._officerState);
            this._recordSandtableUnlockReached();
            this._emit(GAME_SESSION_EVENTS.EraReset, eraReset);
        }
        for (const event of unveil.events) {
            this._emit(GAME_SESSION_EVENTS.GeneralUnveiled, event);
        }
        for (const event of aging.events) {
            const source = rosterBeforeLifecycle.find((general) => general.id === event.generalId);
            this._emit(agingEventChannel(event), source ? { ...event, generalName: source.name, generalTitle: source.title } : event);
        }
        for (const card of lifecycle?.spiritCards ?? []) {
            this._emit(GAME_SESSION_EVENTS.SpiritCardCreated, card);
        }
        if (yearReport) {
            this._emit(GAME_SESSION_EVENTS.YearEnded, yearReport);
        }
        if (comingOfAge.length > 0) {
            this._emit(GAME_SESSION_EVENTS.DaughterComingOfAge, comingOfAge);
        }
        if (advance.yearEnded && this._marriageProposal) {
            this._emit(GAME_SESSION_EVENTS.MarriageProposal, this._marriageProposal);
        }
        return payload;
    }

    /** 外交拜帖錦囊來源（?diploLetter=1）：年終固定送；本年抽中時只在固定種子決定的那一季、且本季有使者新上門才送（不順延）。經 reward.claim 入帳，換季存檔一起寫 */
    private async _grantDiploLetters(yearEnded: boolean, year: number, season: number, rivalsBeforeTick: RivalWorld): Promise<string[]> {
        const lines: string[] = [];
        const claim = async (grantKey: string, line: () => string): Promise<void> => {
            if (!this._rewardApi) return;
            try {
                const res = await this._rewardApi.cmd('reward.claim', { bundleId: DIPLO_LETTER_BUNDLE_ID, grantKey, source: { kind: 'diploLetter', ref: grantKey } });
                if (isApiFail(res)) console.warn(`[GameSession] 拜帖領取失敗 ${grantKey} ${res.errorCode} ${res.message}`);
                else if (!res.replayed && !(res.result as { replayed?: boolean }).replayed) lines.push(line());
            } catch (error) {
                console.warn('[GameSession] 拜帖領取例外', error);
            }
        };
        if (yearEnded) await claim(yearEndLetterKey(year - 1), () => services().i18n.tr('ui.diplo_letter.year_end', '年終獎勵：外交拜帖錦囊 ×{0}', '1'));
        if (season === envoyLetterSeason(this.clanUuid, year) && envoyBringsLetter(this.clanUuid, year) && hasNewEnvoy(rivalsBeforeTick, this._rivals)) {
            await claim(envoyLetterKey(year), () => services().i18n.tr('ui.diplo_letter.envoy', '使者隨行帶來一份外交拜帖錦囊。'));
        }
        return lines;
    }

    /** 天下征鋒現況：本週免費次數、挑戰令、本週 BOSS 關卡、待領獎勵（PROG-2-2101） */
    public extremeTaskStatus(nowMs: number): { freeLeft: number; orders: number; stageId: string; activeStageId: string | null; pendingRewards: ExtremeTaskDrop[] } {
        return {
            freeLeft: extremeFreeAttemptsLeft(this._extremeTask, nowMs),
            orders: this.itemCount(ITEM_EXTREME_CHALLENGE_ORDER),
            stageId: extremeStageOfWeek(extremeWeekIndexOf(nowMs)),
            activeStageId: this._extremeTask.activeStageId,
            pendingRewards: this._extremeTask.rewards.map((drop) => ({ ...drop })),
        };
    }

    /** 開戰：先用每週免費次數，用完消耗 1 張極限挑戰令；開戰即扣，輸了不退。 */
    public async startExtremeTask(nowMs: number): Promise<{ ok: true; stageId: string; usedOrder: boolean } | { ok: false; reason: 'NO_ATTEMPTS' }> {
        const result = startExtremeTask(this._extremeTask, nowMs, this.itemCount(ITEM_EXTREME_CHALLENGE_ORDER));
        if (!result.ok) return result;
        if (result.usedOrder) {
            const next = consumeItem(this._inventory, ITEM_EXTREME_CHALLENGE_ORDER, 1);
            if (next === null) return { ok: false, reason: 'NO_ATTEMPTS' };
            this._setInventory(next);
            this._emit(GAME_SESSION_EVENTS.InventoryChanged, this.inventory);
        }
        this._extremeTask = result.state;
        if (this._autoSave && this._save) await this.save();
        return { ok: true, stageId: result.stageId, usedOrder: result.usedOrder };
    }

    /** 領走待領獎勵：黃金交給呼叫端的錢包，道具進背包；回傳領到的內容。 */
    public async claimExtremeTaskRewards(grantGold: (amount: number) => void): Promise<ExtremeTaskDrop[]> {
        const drops = this._extremeTask.rewards;
        if (drops.length === 0) return [];
        // 道具逐件入庫會各自存檔：整段壓住，領到一半關掉就整筆沒領
        return withSavesHeld(this, () => this._grantExtremeTaskRewards(drops, grantGold));
    }

    private async _grantExtremeTaskRewards(drops: ExtremeTaskDrop[], grantGold: (amount: number) => void): Promise<ExtremeTaskDrop[]> {
        this._extremeTask = { ...this._extremeTask, rewards: [] };
        // 黃金入帳會觸發存檔，所以放最後：存檔裡待領清單已清空時，糧草與道具一定也進帳了
        const claimed: ExtremeTaskDrop[] = [];
        for (const drop of drops) {
            if (drop.kind === 'gold') continue;
            if (drop.kind === 'item') {
                await this.addItem(drop.itemId, drop.count, 'DROP');
                claimed.push({ ...drop });
                continue;
            }
            // 糧草照勝利獎勵的規矩：超過糧倉上限的部分不入帳；回傳實收量給畫面提示
            const added = Math.max(0, Math.min(this._military.foodCap, this._military.food + drop.amount) - this._military.food);
            this._military = { ...this._military, food: this._military.food + added };
            claimed.push({ kind: 'grain', amount: added });
        }
        for (const drop of drops) {
            if (drop.kind !== 'gold') continue;
            grantGold(drop.amount);
            claimed.unshift({ ...drop });
        }
        if (this._autoSave && this._save) await this.save();
        return claimed;
    }

    /** 戰鬥結算時收尾進行中的極限戰：通關抽一次掉落，其他結果只清狀態；別的關卡不影響。 */
    private _settleExtremeTask(result: BattleResult, stageId: string | undefined): void {
        const active = this._extremeTask.activeStageId;
        if (active === null || stageId !== active) return;
        const rewards = [...this._extremeTask.rewards];
        if (result === 'player-win') {
            // 另開序列，不消耗主亂數，既有結算的結果不受影響
            rewards.push(...rollExtremeTaskDrop(remarkRandomOf(`extreme|${this._extremeTask.weekIndex}|${this._extremeTask.attempts}|${active}`)));
        }
        this._extremeTask = { ...this._extremeTask, activeStageId: null, rewards };
    }

    /** 武將連續欠薪季數（沒有欠薪回 0） */
    public salaryArrearsOf(generalId: string): number {
        return this._salaryLedger.arrears[generalId] ?? 0;
    }

    /** 武將是否已處於欠薪警告狀態（上一季結束時忠誠 ≤ 門檻且仍欠薪）（PROG-2-10838） */
    public salaryWarnedOf(generalId: string): boolean {
        return (this._salaryLedger.warned ?? []).includes(generalId);
    }

    /** 掛單表唯讀快照（PROG-2-10883） */
    public get marketListings(): readonly MarketListing[] { return this._marketListings.map((l) => ({ ...l })); }

    /** 掛單宿主（market.list.* 命令用）：穩定物件；寫入後經 autoSave 持久化（PROG-2-10883） */
    public get marketHost(): MarketHost {
        if (!this._marketHostCache) {
            const persist = (): void => { if (this._autoSave && this._save) this._saveQuietly(); };
            this._marketHostCache = {
                listings: () => this._marketListings,
                setListings: (next) => { this._marketListings = next.map((l) => ({ ...l })); persist(); },
                economy: () => this._economy ?? { treasury: { gold: 0, grain: 0 }, personalGold: {} },
                setEconomy: (next) => { this._economy = next; persist(); },
                walletParams: () => ({ ...SALE_WALLET_PARAMS }),
                currentSeason: () => this._clock.state.totalSeasonsElapsed,
            };
        }
        return this._marketHostCache;
    }

    /**
     * 季末武將成品入庫（PROG-2-10902）：有生活技能的武將依等級與性格產出少量成品，經共用 API item.grant（holder=general）入庫，
     * 之後由 planSeasonEndListings 的庫存來源掛單扣貨。同一季只執行一次；無技能武將不產出。回傳本季成功入庫的筆數。
     * 單筆入庫失敗只略過該筆（不重試，避免同季反覆入庫）。
     */
    private async _grantSeasonGeneralProducts(season: number): Promise<number> {
        const api = this._itemApi;
        if (!api || !shouldGrantGeneralSeasonProducts(this._generalSeasonProductSeason, season)) return 0;
        const inputs: GeneralSeasonInput[] = this._roster.getAll()
            .filter((g) => !isGeneralDead(g) && !(g as { isMentorCard?: boolean }).isMentorCard)
            .map((g) => ({
                generalId: g.id,
                personality: g.personality?.type ?? null,
                levels: this._lifeSkills.levels(g.id),
            }));
        let granted = 0;
        for (const grant of planGeneralSeasonProducts(inputs)) {
            const res = await api.cmd('item.grant', {
                holder: { kind: 'general', id: grant.generalId },
                itemId: grant.itemId,
                qty: grant.count,
                source: 'REWARD',
                sourceRef: `general-season:${season}:${grant.skillId}`,
            });
            if (res.ok === true) granted++;
        }
        this._generalSeasonProductSeason = season;
        if (this._autoSave && this._save) this._saveQuietly();
        return granted;
    }

    /** 季末自動掛單寫入掛單表（GeneralAutoListing 的結果，由呼叫端傳入）；同 id 已存在者略過。回傳實際新增筆數。 */
    public applySeasonEndListings(listings: readonly MarketListing[]): number {
        const merged = appendListingsUnique(this._marketListings, listings);
        this._marketListings = merged.listings;
        if (merged.added.length > 0 && this._autoSave && this._save) this._saveQuietly();
        return merged.added.length;
    }

    /**
     * 季末武將自動掛單（生活經濟落差表第 5 項，PROG-2-10897；庫存來源 PROG-2-10901）：
     * 依各武將成品庫存規劃，掛單成立時從該武將庫存經共用 API item.consume 扣貨（holder=general）；
     * 扣貨失敗或同 id 已存在者不掛。沒綁共用 API 時不掛任何武將掛單（避免掛了卻沒扣貨）。回傳本季實際新增筆數。
     */
    public async planSeasonEndListings(): Promise<number> {
        // 先補 NPC 商人掛單（無限貨源，不需共用 API；PROG-2-12534），再走武將成品掛單
        const npcAdded = this.applySeasonEndListings(this._planNpcMerchantListings());
        return npcAdded + await this._planGeneralSeasonEndListings();
    }

    /** NPC 商人本季補貨（PROG-2-12534）：各店補到 3～5 件本店產品 */
    private _planNpcMerchantListings(): MarketListing[] {
        const season = this._clock.state.totalSeasonsElapsed;
        const goods = new Map<string, NpcMerchantGood>();
        for (const good of DEFAULT_LIFE_GOODS.values()) {
            goods.set(good.id, { goodId: good.id, itemId: productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG), basePrice: good.basePrice });
        }
        return planMerchantListings({
            season,
            config: npcMerchantData as unknown as NpcMerchantConfig,
            goods,
            existing: this._marketListings,
            rng: createSeededRng(`npc-merchant:${season}`),
        });
    }

    private async _planGeneralSeasonEndListings(): Promise<number> {
        const api = this._itemApi;
        if (!api) return 0;
        const season = this._clock.state.totalSeasonsElapsed;
        // 季末第 ① 步：武將成品入庫（先入庫，下方掛單才有貨可掛）
        await this._grantSeasonGeneralProducts(season);
        const goods: TradeGoodRef[] = Array.from(DEFAULT_LIFE_GOODS.values()).map((good) => ({
            itemId: productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG),
            category: good.category,
            basePrice: good.basePrice,
        }));
        const generals = buildTradeGeneralsFromStock(this._generalProductStock, DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, {
            personalityOf: (generalId) => this._roster.getAll().find((g) => g.id === generalId)?.personality?.type ?? null,
            personalGoldOf: (generalId) => this._economy?.personalGold[generalId] ?? 0,
        });
        const ctx: TradeContext = {
            season,
            treasuryGrain: this._military.food,
            overrides: {},
            listings: this._marketListings,
            city: { cityId: 'home', specialties: [], priceOffset: {} },
            goods,
        };
        const planned = planSeasonEndAutoListing(
            generals,
            ctx,
            parseTradeDecisionParams(tradeDecisionData),
            parseAutoListingParams(autoListingData),
            createSeededRng(`auto-listing:${season}`),
        );
        const existingIds = new Set(this._marketListings.map((listing) => listing.id));
        const committed = await commitListingsWithStock(planned.listings, existingIds, async (listing) => {
            const res = await api.cmd('item.consume', {
                holder: { kind: 'general', id: listing.sellerId },
                itemId: listing.itemId,
                qty: listing.count,
                sink: 'LISTING',
            });
            return res.ok === true;
        });
        return this.applySeasonEndListings(committed.accepted);
    }

    /**
     * 季末 NPC 買家採購（PROG-2-10914）：依掛單與 npc-market-buyer 參數規劃採購，逐筆經共用 API market.list.sell 成交。
     * NPC 買方的付款池只放本季採購額（規劃完才寫入，成交後歸零），不動玩家錢包與府庫既有金額。
     * 回傳成交筆數與金額，供季報一行使用。沒綁共用 API 時不採購。
     */
    public async planSeasonEndNpcBuys(api: IApiClient | null): Promise<{ bought: number; gold: number }> {
        if (!api) return { bought: 0, gold: 0 };
        const params = parseNpcMarketBuyParams(npcMarketBuyData);
        this.splitBoardPlayerLots();
        const openBefore = new Set(this._marketListings.filter((l) => l.sellerId === PLAYER_SELLER_ID && l.settledAt === null).map((l) => l.id));
        const host = this.marketHost;
        const season = this._clock.state.totalSeasonsElapsed;
        // 收藏家先買（每季最多 1 件高價成品，算在本季件數上限內）
        const collector = planCollectorPurchase(this._marketListings, params, {
            season,
            playerUnitsLeft: playerUnitsLeft(this._marketListings, season, params),
            basePriceOf: (itemId) => Array.from(DEFAULT_LIFE_GOODS.values())
                .find((good) => productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG) === itemId)?.basePrice,
        });
        let collected = { bought: 0, gold: 0 };
        if (collector) {
            this._marketListings = collector.listings;
            const res = await settleNpcMarketPurchases({
                api,
                buyerId: COLLECTOR_BUYER_ID,
                season,
                timestamp: Date.now(),
                purchases: [collector.purchase],
                economy: () => host.economy(),
                setEconomy: (next) => host.setEconomy(next),
            });
            collected = { bought: res.bought, gold: res.gold };
        }
        const plan = planNpcMarketPurchases(this._marketListings, params, {
            citizenCount: params.defaultCitizenCount,
            priceFactor: params.priceFactor,
            playerUnitsLeft: playerUnitsLeft(this._marketListings, season, params),
            reservedUnits: collected.bought,
        });
        // 每筆先經 applyWalletDeltas 特產 NPC 注入（有 ledger、守恆），成交失敗即撤回；殘金歸府庫。空計畫也會跑一次歸零。
        const settled = await settleNpcMarketPurchases({
            api,
            buyerId: params.buyerId,
            season,
            timestamp: Date.now(),
            purchases: plan.purchases,
            economy: () => host.economy(),
            setEconomy: (next) => host.setEconomy(next),
        });
        if (settled.failed.length > 0) console.warn('[GameSession] NPC 採購未成交 ' + settled.failed.join(','));
        // 季末成交提示：收藏家上門、玩家寄售實得（季序剛換，本季成交的玩家單就是這次賣掉的）
        const notices: string[] = [];
        if (collected.bought > 0) notices.push(services().i18n.tr('life.market.collector_visit', '有人上門求作品'));
        const soldOwn = this._marketListings.filter((l) => openBefore.has(l.id) && l.settledAt !== null)
            .map((l) => ({ price: l.count * l.unitPriceGold, buyerId: l.buyerId }));
        const sale = playerSaleSilver(soldOwn, SALE_WALLET_PARAMS.marketTaxRate ?? 0);
        if (sale.silver > 0) {
            const paid = await api.cmd('wallet.earn', { currency: 'silver', amount: sale.silver, reason: 'life-consign-sale' });
            if (paid.ok === true) notices.push(services().i18n.tr('life.market.consign_sold_silver', '寄售成交：得銀兩 {0}', String(sale.silver)));
            else console.warn('[GameSession] 寄售銀兩入帳失敗 ' + String(sale.silver));
        }
        if (notices.length > 0) services().event.emit('SHOW_TOAST', { message: notices.join('\n'), duration: 4 });
        // 回傳值只算進府庫帳的成交（季報那行寫的是黃金）；玩家寄售改收銀兩，上面另行提示
        const ownGold = soldOwn.reduce((sum, l) => sum + l.price, 0);
        return {
            bought: Math.max(0, settled.bought + collected.bought - soldOwn.length),
            gold: Math.max(0, settled.gold + collected.gold - ownGold),
        };
    }

    /**
     * 季末赤字安全閥（生活經濟規格 §四，PROG-2-10985）：糧草見底時，未成交食物掛單全數下架，轉為府庫糧草。
     * 觸發條件（shouldDelistForGrain）：過第一年、軍糧低於下一季預估糧薪消耗且較上季下降，並且已武裝（觸發後糧草回升 > 0 才重新武裝）。
     * 須排在掛單、NPC 採購、發薪之後呼叫（最後一步）。回傳下架筆數（未觸發或無食物掛單為 0）。
     */
    public applySeasonEndGrainDelist(config: SeasonPayrollConfig | null): number {
        const params = parseGrainDepletionParams(grainDepletionData);
        if (!params) return 0;
        const season = this._clock.state.totalSeasonsElapsed;
        const food = this._military.food;
        const estimatedConsumption = config
            ? this.payrollPayees.reduce((sum, p) => sum + Math.max(0, Math.floor(p.rank)) * config.grainPerRank, 0)
            : 0;
        const fire = shouldDelistForGrain({ seasonsElapsed: season, seasonsPerYear: SEASONS_PER_YEAR, food, estimatedConsumption, state: this._grainDelist });
        let delistedCount = 0;
        let foodAfter = food;
        if (fire) {
            const foodGrainValue = new Map<string, number>();
            for (const good of Array.from(DEFAULT_LIFE_GOODS.values())) {
                if (!good.defaultFoodMode) continue;
                foodGrainValue.set(productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG), good.grainValue);
            }
            const result = settleSeasonEndGrainDelist({
                eventId: `grain-delist:${season}`,
                timestamp: Date.now(),
                food,
                economy: this._economy ?? { treasury: { gold: 0, grain: 0 }, personalGold: {} },
                listings: this._marketListings,
                params,
                isFood: (itemId) => foodGrainValue.has(itemId),
                itemGrainValue: (itemId) => foodGrainValue.get(itemId),
                fallbackRate: SALE_WALLET_PARAMS.foodToGrainRatePerUnit,
            });
            if (result.ok && result.delisted.length > 0) {
                this._military = { ...this._military, food: result.food };
                this._economy = result.economy;
                this._marketListings = result.listings;
                delistedCount = result.delisted.length;
                foodAfter = result.food;
            }
        }
        this._grainDelist = nextGrainDelistState(this._grainDelist, foodAfter, delistedCount > 0);
        if (this._autoSave && this._save) this._saveQuietly();
        return delistedCount;
    }

    /**
     * 季末食材換糧草（生活經濟落差表第 6 項，PROG-2-10883）：背包數量先經共用 API 讀成快照，
     * settleFoodToGrain 在快照上同步判定，成功後才經 item.consume 逐筆扣貨；扣貨途中失敗則以 REFUND 補回已扣的。
     * 沒綁共用 API 或沒有可換的食材時，軍糧原樣回傳。
     */
    private async _settleFoodStockForSeason(season: number, endedSeason: number): Promise<number> {
        const api = this._itemApi;
        const food = this._military.food;
        if (!api) return food;
        const lines: FoodStockLine[] = [];
        const counts: Record<string, number> = {};
        for (const good of Array.from(DEFAULT_LIFE_GOODS.values())) {
            if (!good.defaultFoodMode) continue;
            const itemId = productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG);
            const res = await api.cmd<{ count: number }>('item.count', { itemId });
            const count = res.ok === true ? res.result.count : 0;
            if (count <= 0) continue;
            counts[itemId] = count;
            lines.push({ goodId: good.id, count });
        }
        if (lines.length === 0) return food;
        // 季節兌換表（grain-exchange）：表缺或該成品無值時沿用舊公式
        const exchangeTable = parseGrainExchangeTable(grainExchangeData);
        const exchangeSeason = grainExchangeSeasonOf(endedSeason);
        const exchangeRateOf = (goodId: string) => exchangeSeason ? grainExchangeRateOf(exchangeTable, goodId, exchangeSeason) : undefined;
        const dispo = resolveFoodDispositions(lines, {}, DEFAULT_PRODUCT_STOCK_CONFIG, DEFAULT_LIFE_GOODS, undefined, SALE_WALLET_PARAMS.foodToGrainRatePerUnit, exchangeRateOf);
        if (!dispo.ok) return food;
        const settled = settleFoodToGrain({
            eventId: `food:${season}`,
            timestamp: Date.now(),
            state: { treasury: { gold: this._economy?.treasury.gold ?? 0, grain: food }, personalGold: { ...(this._economy?.personalGold ?? {}) } },
            inventory: createSnapshotInventoryPort(counts),
            entries: dispo.entries,
        });
        if (!settled.ok) return food;
        const done: Array<{ itemId: string; count: number }> = [];
        for (const c of settled.consumed) {
            const res = await api.cmd('item.consume', { itemId: c.itemId, qty: c.count, sink: 'SEASON_FOOD_TO_GRAIN' });
            if (res.ok !== true) {
                const lost = await refundConsumedItems(api, done, `season-food:${season}`);
                if (lost.length > 0) console.warn('[GameSession] 食材換糧草退款失敗（物品未回補）' + JSON.stringify(lost));
                return food;
            }
            done.push(c);
        }
        // 換糧紀錄（PROG-2-12551，使用者選 B）：寫一筆 food.toGrain 上傳，伺服器查匯率與件數上限；紀錄失敗不影響已完成的換糧
        const converted = dispo.entries.filter((e) => e.policy === 'toGrain').map((e) => ({ goodId: e.goodId, count: e.count }));
        if (converted.length > 0) {
            const logged = await api.cmd('food.toGrain', { season, endedSeason, lines: converted });
            if (logged.ok !== true) console.warn('[GameSession] 季末換糧紀錄寫入失敗：' + JSON.stringify(logged));
        }
        return settled.state.treasury.grain;
    }

    /** 府庫黃金；尚未建立府庫（新局或舊存檔、首次發薪前）時為 null（PROG-2-10838） */
    public get treasuryGold(): number | null {
        return this._economy?.treasury.gold ?? null;
    }

    /** 欠薪送禮紀錄（武將 id → 最後收禮的季）；說明面板用來判斷本季是否已收過（PROG-2-10998） */
    public get payrollGiftLog(): Readonly<PayrollGiftLog> {
        return this._payrollGiftLog;
    }

    /**
     * 欠薪送禮安撫（PROG-2-10998）：把庫房生活成品送給欠薪武將，回復忠誠。
     * 驗證與忠誠數值在 PayrollGiftRule；扣貨走 item.consume，扣貨失敗則不動忠誠與紀錄。不動府庫黃金（成品 → 忠誠，守恆）。
     */
    public async giftPayrollRelief(generalId: string, goodId: string): Promise<PayrollGiftPlan | { ok: false; reason: 'busy' }> {
        return this._actionLock.run('giftPayrollRelief', () => this._giftPayrollRelief(generalId, goodId), { ok: false as const, reason: 'busy' as const });
    }

    private async _giftPayrollRelief(generalId: string, goodId: string): Promise<PayrollGiftPlan> {
        const api = this._itemApi;
        const season = this._clock.state.totalSeasonsElapsed;
        const good = DEFAULT_LIFE_GOODS.get(goodId);
        const itemId = good ? productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG) : '';
        let stockCount = 0;
        if (api && good) {
            const res = await api.cmd<{ count: number }>('item.count', { itemId });
            stockCount = res.ok === true ? res.result.count : 0;
        }
        const plan = planPayrollGift({
            generalId,
            goodId,
            season,
            unpaidIds: this.payrollPayees.filter((p) => p.arrears > 0).map((p) => p.id),
            giftLog: this._payrollGiftLog,
            stockCount,
        });
        if (!plan.ok) return plan;
        if (!api) return { ok: false, reason: 'no-api' };
        const consumed = await api.cmd('item.consume', { itemId: plan.itemId, qty: 1, sink: 'PAYROLL_GIFT' });
        if (consumed.ok !== true) return { ok: false, reason: 'no-stock' };
        const current = this._tallyLoyalty[generalId] ?? createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, false);
        this._tallyLoyalty = { ...this._tallyLoyalty, [generalId]: { ...current, loyalty: Math.min(SEASON_PERSONALITY_TUNING.loyaltyMax, current.loyalty + plan.loyaltyDelta) } };
        this._payrollGiftLog = commitPayrollGift(this._payrollGiftLog, plan);
        this._noteLordBond(generalId, { kind: 'payroll', target: goodId });
        await this._autoSaveAfterTallyChange();
        return plan;
    }

    /**
     * 玩家上架（PROG-2-12510）：從庫房扣 count 件生活成品，依 unitPriceGold 掛到市集看板（賣家 PLAYER_SELLER_ID）。
     * 先檢查庫存與欄位，再 item.consume 扣貨；扣貨失敗不寫掛單。成功後寫入掛單表並存檔。
     */
    public async listPlayerGoods(goodId: string, count: number, unitPriceGold: number): Promise<{ ok: true; listingId: string } | { ok: false; reason: PlayerListRefuse | 'no-api' | 'bad-good' | 'busy' }> {
        // 扣貨和掛單同一次寫檔（中途別處存檔不掉貨）
        return this._actionLock.run('listPlayerGoods', () => withSavesHeld(this, () => this._listPlayerGoods(goodId, count, unitPriceGold)), { ok: false as const, reason: 'busy' as const });
    }

    private async _listPlayerGoods(goodId: string, count: number, unitPriceGold: number): Promise<{ ok: true; listingId: string } | { ok: false; reason: PlayerListRefuse | 'no-api' | 'bad-good' }> {
        const api = this._itemApi;
        if (!api) return { ok: false, reason: 'no-api' };
        const good = DEFAULT_LIFE_GOODS.get(goodId);
        if (!good) return { ok: false, reason: 'bad-good' };
        const itemId = productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG);
        const stockRes = await api.cmd<{ count: number }>('item.count', { itemId });
        const stock = stockRes.ok === true ? stockRes.result.count : 0;
        const season = this._clock.state.totalSeasonsElapsed;
        const ids = new Set(this._marketListings.map((listing) => listing.id));
        let seq = this._marketListings.filter((listing) => listing.id.startsWith(`${PLAYER_SELLER_ID}:${season}:`)).length + 1;
        while (ids.has(`${PLAYER_SELLER_ID}:${season}:${seq}`)) seq += 1;
        const listingId = `${PLAYER_SELLER_ID}:${season}:${seq}`;
        const plan = planPlayerListing({ listingId, itemId, count, unitPriceGold, season, stock });
        if (plan.ok === false) return { ok: false, reason: plan.reason };
        const consumed = await api.cmd('item.consume', { itemId, qty: count, sink: 'PLAYER_LIST' });
        if (consumed.ok !== true) return { ok: false, reason: 'no-stock' };
        this._marketListings = appendListingsUnique(this._marketListings, [plan.listing]).listings;
        await this._autoSaveAfterTallyChange();
        return { ok: true, listingId };
    }

    /**
     * 玩家下架寄售：未成交的貨（含分季拆出的筆）退回庫房，不收費。
     * 先同步移出掛單表再入庫，重複呼叫只退一次；入庫失敗把掛單放回。
     */
    public async delistPlayerGoods(listingId: string): Promise<{ ok: true; count: number } | { ok: false; reason: PlayerDelistRefuse | 'no-api' | 'grant-failed' }> {
        // 移掛單和退貨同一次寫檔
        return withSavesHeld(this, () => this._delistPlayerGoods(listingId));
    }

    private async _delistPlayerGoods(listingId: string): Promise<{ ok: true; count: number } | { ok: false; reason: PlayerDelistRefuse | 'no-api' | 'grant-failed' }> {
        const api = this._itemApi;
        if (!api) return { ok: false, reason: 'no-api' };
        const plan = planPlayerDelist(this._marketListings, listingId);
        if (plan.ok === false) return { ok: false, reason: plan.reason };
        this._marketListings = plan.listings;
        const granted = await api.cmd('item.grant', { itemId: plan.itemId, qty: plan.count, source: 'REFUND' });
        if (granted.ok !== true) {
            this._marketListings = appendListingsUnique(this._marketListings, plan.removed).listings;
            return { ok: false, reason: 'grant-failed' };
        }
        await this._autoSaveAfterTallyChange();
        return { ok: true, count: plan.count };
    }

    /** 本季玩家寄售還能成交的件數（武將與 NPC 買家合計）；寄售畫面顯示用。 */
    public get playerSeasonSellLeft(): number {
        return playerUnitsLeft(this._marketListings, this._clock.state.totalSeasonsElapsed, parseNpcMarketBuyParams(npcMarketBuyData));
    }

    /** 玩家可上架的庫房成品（數量 > 0），供選品面板列出（PROG-2-12510）。 */
    public async playerStockedGoods(): Promise<{ goodId: string; itemId: string; count: number; basePrice: number; name: string }[]> {
        const api = this._itemApi;
        if (!api) return [];
        const rows: { goodId: string; itemId: string; count: number; basePrice: number; name: string }[] = [];
        for (const good of DEFAULT_LIFE_GOODS.values()) {
            const itemId = productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG);
            const res = await api.cmd<{ count: number }>('item.count', { itemId });
            const count = res.ok === true ? res.result.count : 0;
            if (count > 0) rows.push({ goodId: good.id, itemId, count, basePrice: good.basePrice, name: good.name?.['zh-TW'] ?? good.name?.['zh'] ?? good.id });
        }
        return rows;
    }

    /** 花錢或給獎的動作進行中鎖（以動作名為鍵） */
    private readonly _actionLock = new InFlightLock();

    public isActionPending(action: string): boolean { return this._actionLock.has(action); }

    /**
     * 玩家用府庫黃金買進市集掛單（PROG-2-12510）：府庫扣全額付給賣家；先 item.grant 入庫，成功才改府庫與掛單。
     */
    public async buyMarketListing(listingId: string): Promise<{ ok: true; price: number } | { ok: false; reason: PlayerBuyRefuse | 'no-api' | 'grant-failed' | 'busy' }> {
        return this._actionLock.run('buyMarketListing', () => this._buyMarketListing(listingId), { ok: false as const, reason: 'busy' as const });
    }

    private async _buyMarketListing(listingId: string): Promise<{ ok: true; price: number } | { ok: false; reason: PlayerBuyRefuse | 'no-api' | 'grant-failed' }> {
        // 付款、入庫、下架寫在同一筆，否則掛單還在可以再買再扣
        return withSavesHeld(this, () => this._settleMarketBuy(listingId));
    }

    private async _settleMarketBuy(listingId: string): Promise<{ ok: true; price: number } | { ok: false; reason: PlayerBuyRefuse | 'no-api' | 'grant-failed' }> {
        const api = this._itemApi;
        if (!api) return { ok: false, reason: 'no-api' };
        const season = this._clock.state.totalSeasonsElapsed;
        const plan = planSilverPurchase({ listings: this._marketListings, economy: this._economy, silverBalance: this.silverLedger.silverBalance(), listingId, settledSeason: season });
        if (plan.ok === false) return { ok: false, reason: plan.reason };
        const granted = await api.cmd('item.grant', { itemId: plan.itemId, qty: plan.count, source: 'SHOP' });
        if (granted.ok !== true) return { ok: false, reason: 'grant-failed' };
        // 等入庫的期間府庫與掛單可能變了：用現在的狀態重算，不能成交就把貨退掉
        const latest = planSilverPurchase({ listings: this._marketListings, economy: this._economy, silverBalance: this.silverLedger.silverBalance(), listingId, settledSeason: season });
        if (latest.ok === false) {
            const refund = await api.cmd('item.consume', { itemId: plan.itemId, qty: plan.count, sink: 'REFUND' });
            if (refund.ok !== true) console.warn('[GameSession] 買進取消但退貨失敗 ' + plan.itemId);
            return { ok: false, reason: latest.reason };
        }
        // 扣銀兩走共通 API（wallet.spend）：銀兩不足回錯誤且不扣
        const paid = await api.cmd('wallet.spend', { currency: 'silver', amount: latest.price, reason: 'life-consign-buy' });
        // 等扣款的期間掛單可能被別人買走：再算一次（錢已扣，不再查餘額）
        const settle = paid.ok === true
            ? planSilverPurchase({ listings: this._marketListings, economy: this._economy, silverBalance: latest.price, listingId, settledSeason: season })
            : null;
        if (!settle || settle.ok === false) {
            if (paid.ok === true) {
                const back = await api.cmd('wallet.earn', { currency: 'silver', amount: latest.price, reason: 'life-consign-refund' });
                if (back.ok !== true) console.warn('[GameSession] 買進取消但退款失敗 ' + String(latest.price));
            }
            const refund = await api.cmd('item.consume', { itemId: plan.itemId, qty: plan.count, sink: 'REFUND' });
            if (refund.ok !== true) console.warn('[GameSession] 買進取消但退貨失敗 ' + plan.itemId);
            return { ok: false, reason: settle && settle.ok === false ? settle.reason : 'insufficient-silver' };
        }
        this._economy = settle.economy;
        this._marketListings = settle.listings;
        await this._autoSaveAfterTallyChange();
        return { ok: true, price: settle.price };
    }

    /** 本季應領薪的武將（與季末發薪同一套篩選：傭兵、陣亡、傳承師不列入）；供府庫總覽與欠薪徽章（PROG-2-10838） */
    public get payrollPayees(): readonly { id: string; name: string; rank: number; loyalty: number; arrears: number; warned: boolean }[] {
        const mercenaryIds = new Set<string>();
        for (const merc of this._mercenaries.mercenaries) {
            mercenaryIds.add(merc.uid);
            if (merc.generalId) mercenaryIds.add(merc.generalId);
        }
        return this._roster.getAll()
            .filter((g) => !isGeneralDead(g) && !(g as { isMentorCard?: boolean }).isMentorCard && !mercenaryIds.has(g.id))
            .map((g) => ({
                id: g.id,
                name: g.name,
                rank: g.generalRank ?? 0,
                loyalty: this._tallyLoyalty[g.id]?.loyalty ?? TALLY_LOYALTY_INITIAL,
                arrears: this._salaryLedger.arrears[g.id] ?? 0,
                warned: this.salaryWarnedOf(g.id),
            }));
    }

    /**
     * 每季府庫發薪（PROG-2-10651，取代 RET-10 的轉蛋錢包發薪）：薪水扣府庫黃金與軍糧，轉蛋金不動。
     * 府庫黃金尚未建立（新局或舊存檔）時，先給足 startingSeasons 季的黃金薪水再發薪。
     * 欠薪扣少量忠誠；忠誠 ≤ 門檻且仍欠薪時，第一季只警告，之後每季依機率下野（轉蛋名將與主將不離開）。
     * 同一季只結算一次，重複呼叫回傳 null。傭兵由傭兵維持費負責，退役與陣亡者不領薪。
     */
    /** 換季／季末步驟最多壓存檔這麼久（毫秒）：卡住時寧可存半套，也不能讓之後的進度寫不進去 */
    public seasonSaveHoldMs = 15000;

    /** 壓住存檔直到呼叫回傳的放行函式（期間有人要存過就補存一次）：中途關掉只會停在上一個完整狀態 */
    public holdSeasonSaves(): () => Promise<void> {
        const hold = this._holdSaves(this.seasonSaveHoldMs);
        return () => this._releaseSaves(false, hold).catch((error) => console.warn('[GameSession] 季末存檔失敗', error));
    }

    /**
     * 單一動作用的壓住存檔：已經有人壓著（換季等）就不接手，免得提早放行別人的。
     * passCommandWrites：命令處理器自己的寫入（save 的 via）照常寫——它就是那一筆完整的存檔，寫失敗也要回報。
     */
    public holdActionSaves(opts: { passCommandWrites?: boolean } = {}): () => Promise<void> {
        if (this._savesHeld) return async () => undefined;
        const release = this.holdSeasonSaves();
        if (opts.passCommandWrites) this._viaPassHold = this._saveHoldSeq;
        return release;
    }

    private _viaPassHold = -1;

    /** 本季的季末步驟（掛單、採購、發薪、下架）沒跑完：換季存檔後被關掉就會這樣 */
    public seasonEndUnsettled(): boolean {
        const total = this._clock.state.totalSeasonsElapsed;
        const last = this._salaryLedger.lastSettledSeason;
        return total > 0 && (last === null ? total === 1 : last === total - 1);
    }

    /** 補跑漏掉的季末步驟，順序同大廳換季；發薪以 lastSettledSeason 防重複。設定讀不到時不補，下次再試 */
    public async settleMissedSeasonEnd(api: IApiClient | null, config: SeasonPayrollConfig | null): Promise<void> {
        if (!config || !this.seasonEndUnsettled()) return;
        const release = this.holdSeasonSaves();
        try {
            await this.planSeasonEndListings();
            // 上次存到一半時可能已經買過：本季有 NPC 成交就不再買第二輪
            const season = this._clock.state.totalSeasonsElapsed;
            const buyers = [parseNpcMarketBuyParams(npcMarketBuyData).buyerId, COLLECTOR_BUYER_ID];
            if (!this._marketListings.some((l) => l.settledAt === season && buyers.indexOf(l.buyerId ?? '') >= 0)) await this.planSeasonEndNpcBuys(api);
            await this.settleSeasonPayroll(config);
            this.applySeasonEndGrainDelist(config);
        } finally { await release(); }
    }

    /** 讀檔進大廳、玩家還不能行動時補跑漏掉的季末步驟；任何失敗只記警告，下次換季前仍會再補 */
    public async catchUpSeasonEndOnLoad(api: IApiClient | null, loadConfig: () => Promise<SeasonPayrollConfig | null>): Promise<void> {
        try {
            if (this.seasonEndUnsettled()) await this.settleMissedSeasonEnd(api, await loadConfig());
        } catch (error) {
            console.warn('[GameSession] 讀檔補跑季末步驟失敗', error);
        }
    }

    /** 最近一次季末入帳的各城上繳（?cityTribute=1 才有；只在記憶體，不存檔） */
    private _cityTributeSnapshot: CityTributeSnapshot | null = null;

    /** 各城收益總表用：最近一次季末的各城上繳（唯讀；沒開或還沒結算過回 null） */
    public get cityTributeSnapshot(): CityTributeSnapshot | null {
        return this._cityTributeSnapshot;
    }

    /** 治所吃得到的太守府現有狀態（各城上繳用；全是既有存檔欄位） */
    /** 一城的預設城資料：首城（玩家根據地）殘破，其他城依歷史 tier（只在 ?cityTribute=1 用） */
    private cityDevFallbackOf(cityId: string): CityDevEntry {
        if (cityId === homeCityId(this.playerHallMapSeat)) return { scale: 'ruined', exp: 0, largeType: null };
        const city = cityTributeCityOf(cityId, cityTributeCatalog(this.cityTributeHome()));
        return defaultCityDevEntry(city, cityItemsOf(city, CITY_TRIBUTE_TUNING.peoplePerPoint), false);
    }

    /**
     * 記一次真正完成的活動（只在 ?cityTribute=1；旗標關閉不記）。cityId 為 null＝玩家根據地的生活圈。
     * 沒有玩家的城不在這裡記，由季末 cityDevSeasonEnd 當地累積。
     */
    public recordCityActivity(cityId: string | null, actor: CityActorKind, activityId: string, personId: string, byPlayer: boolean): void {
        if (!cityTributeFlagged()) return;
        const id = cityId ?? homeCityId(this.playerHallMapSeat);
        const r = recordActivity(this._cityDev, this._cityDevCounters, { cityId: id, actor, activityId, personId, byPlayer, season: this._clock.state.totalSeasonsElapsed }, this.cityDevFallbackOf(id));
        this.commitCityDev(r.state, r.counters, undefined);
    }

    /**
     * 出戰勝利（正式結算 player-win）：每座玩家擁有的城各記一筆，和季末固定經驗（grantPlayerSeasonExp）給的城一致。
     * 同一場只記一次靠 battleClaimId（_recordBattle 開頭的結算去重）；沒有場次號、教學戰、極速決戰不給；敗仗與平手不經此。
     * 每城每季上限是 battle_win 活動的 cap（靠既有 cityDev 計數器，不加欄位）。旗標關閉不記。
     */
    private recordBattleWinCityExp(options: RecordBattleOptions): void {
        if (!options.battleClaimId || options.teachingSpirit || options.offBoard) return;
        for (const cityId of this._playerCityList()) this.recordCityActivity(cityId, 'general', 'battle_win', 'battle', false);
    }

    /**
     * 學府一堂課（TRAIN）真的完成（academy.step 已落盤）才記一次：同一堂（子嗣＋回合）重複通知不再記（去重只在這裡，記憶體）。
     * 自動上課與玩家主將上課都走這裡；byPlayer＝子嗣就是玩家的主將。旗標關閉不記、不留鍵。
     */
    public recordAcademyLesson(childId: string, completedTurn: number): void {
        if (!cityTributeFlagged()) return;
        const key = `${childId}|${completedTurn}`;
        if (this._academyLessonsCounted.has(key)) return;
        this._academyLessonsCounted.add(key);
        this.recordCityActivity(null, 'general', 'academy_class', childId, childId === this._leadGeneralId);
    }

    /** 季末（settleSeasonPayroll 內，只入一次）：沒有玩家的城當地累積經驗，經驗夠的敵方城自動升一階 */
    private cityDevSeasonEnd(season: number): void {
        if (!cityTributeFlagged()) return;
        const catalog = cityTributeCatalog(this.cityTributeHome());
        const mine = new Set(this._playerCityList());
        let state = this._cityDev;
        let counters = this._cityDevCounters;
        for (const [cityId, city] of catalog) {
            if (mine.has(cityId)) continue;
            const fallback = this.cityDevFallbackOf(cityId);
            const mul = npcLocalsMultiplierOf(city.tier, cityItemsOf(city, CITY_TRIBUTE_TUNING.peoplePerPoint));
            const grown = localsSeasonGrowth(state, counters, cityId, season, fallback, mul);
            state = grown.state;
            counters = grown.counters;
            state = enemyAutoUpgrade(state, cityId, fallback, cityItemsOf(city, CITY_TRIBUTE_TUNING.peoplePerPoint)).state;
        }
        // 過季當下仍屬玩家的城才給（剛失去的不給）；只由季結算呼叫，lastSettledSeason 擋住重給
        state = grantPlayerSeasonExp(state, Array.from(mine), (id) => this.cityDevFallbackOf(id));
        this.commitCityDev(state, counters, undefined);
    }

    /** 城市經驗頁（CityScreenApi.cityExpView）：只有玩家的城；cityName 來自 CityZhNames（同大地圖城名保底）；lastSeason 沒有上一季來源可接（counters 換季即丟），回空陣列 */
    public cityExpView(cityId: string): CityExpView | null {
        if (!cityTributeFlagged() || !this._playerCityList().includes(cityId)) return null;
        const city = cityTributeCityOf(cityId, cityTributeCatalog(this.cityTributeHome()));
        const items = this.cityUpgradeItemsOf(city);
        return buildCityExpView(cityId, cityZhFallback(cityId), cityDevEntryOf(this._cityDev, cityId, this.cityDevFallbackOf(cityId)), items, []);
    }

    /** 升級條件與經驗頁吃的產業值：和城況同一份（含任官累積的成長） */
    private cityUpgradeItemsOf(city: CityTributeCity): ReturnType<typeof cityItemsOf> {
        return cityItemsOf(this.withDevScale(city), CITY_TRIBUTE_TUNING.peoplePerPoint);
    }

    /** 一城的升級前後數字（既有計算：規模、官職數、人口、本季金糧）；只讀 */
    private cityUpgradeSnapshotOf(cityId: string, scale: CityScale): CityUpgradeSnapshot {
        const city = this.withDevScale(cityTributeCityOf(cityId, cityTributeCatalog(this.cityTributeHome())));
        const row = cityTributeRowOf(city, this._worldSave.worldWars ?? [], this._clock.state.totalSeasonsElapsed);
        return { tier: scale, population: city.population, postCount: postCountOfScale(scale), goldPerSeason: row.gold, grainPerSeason: row.grain };
    }

    /** 升級條件（CityScreenApi.cityUpgradeCheck，只讀）：旗標關／不是玩家的城／已是都城／大城沒選類型各有代碼；條件逐項列出，不扣費 */
    public cityUpgradeCheck(cityId: string, largeType?: CityLargeType): CityUpgradeCheckView {
        if (!cityTributeFlagged()) return { ok: false, code: 'flag_off', currentTier: null, nextTier: null, conditions: [] };
        if (!this._playerCityList().includes(cityId)) return { ok: false, code: 'not_player_city', currentTier: null, nextTier: null, conditions: [] };
        const city = cityTributeCityOf(cityId, cityTributeCatalog(this.cityTributeHome()));
        const entry = cityDevEntryOf(this._cityDev, cityId, this.cityDevFallbackOf(cityId));
        const items = this.cityUpgradeItemsOf(city);
        const currentTier = { id: entry.scale, name: scaleNameOf(entry.scale) };
        const next = nextScaleOf(entry.scale);
        if (!next) return { ok: false, code: 'max_tier', currentTier, nextTier: null, conditions: [] };
        const nextTier = { id: next, name: scaleNameOf(next) };
        const conditions = cityUpgradeConditionsOf(entry, items, largeType);
        const gains: CityUpgradeAdded[] = buildCityExpView(cityId, cityZhFallback(cityId), entry, items, []).gains.map((g) => ({ code: g.id, before: g.from, after: g.to }));
        if (stepOf(entry.scale)?.largeType && !largeType) return { ok: false, code: 'large_type_not_chosen', currentTier, nextTier, conditions, gains };
        const check = checkCityUpgrade(entry, items, largeType);
        const code: CityUpgradeCheckCode = 'reason' in check ? cityUpgradeCodeOf(check.reason) : 'ok';
        return { ok: check.ok, code, currentTier, nextTier, conditions, gains };
    }

    /** 大廳「可以升級」小卡：提示過的「城:目前階」，只記在記憶體（不進存檔） */
    private readonly _cityUpgradePrompted = new Set<string>();

    private cityUpgradePromptKey(cityId: string): string {
        return `${cityId}:${this.cityExpView(cityId)?.currentTier.id ?? ''}`;
    }

    public cityUpgradePromptSeen(cityId: string): boolean {
        return this._cityUpgradePrompted.has(this.cityUpgradePromptKey(cityId));
    }

    public markCityUpgradePrompted(cityId: string): void {
        this._cityUpgradePrompted.add(this.cityUpgradePromptKey(cityId));
    }

    /** 現在該提示升級的一座城（根據地優先）；沒有、提示過或旗標關回 null。chooseType＝要先選大城類型 */
    public cityUpgradePrompt(): CityUpgradePrompt | null {
        if (!cityTributeFlagged()) return null;
        const home = homeCityId(this.playerHallMapSeat);
        for (const cityId of [...this._playerCityList()].sort((a, b) => Number(b === home) - Number(a === home))) {
            if (this.cityUpgradePromptSeen(cityId)) continue;
            const check = this.cityUpgradeCheck(cityId);
            const chooseType = check.code === 'large_type_not_chosen'
                && CITY_DEV_TUNING.largeTypes.some((t) => this.cityUpgradeCheck(cityId, t.id).ok);
            if ((check.ok || chooseType) && check.nextTier) return { cityId, nextTier: check.nextTier, chooseType };
        }
        return null;
    }

    /** 從大廳開各城收益總表用：有含這座城的季末快照就用它；讀檔後還沒換季時照現況算一份（只讀、不入帳） */
    public cityTributeTableSnapshot(cityId: string): CityTributeSnapshot {
        const kept = this._cityTributeSnapshot;
        if (kept?.outlook.actual.rows.some((r) => r.cityId === cityId)) return kept;
        const season = this._clock.state.totalSeasonsElapsed;
        const catalog = cityTributeCatalog(this.cityTributeHome());
        const plain = this._playerCityList().map((id) => this.withDevScale(cityTributeCityOf(id, catalog)));
        const cities = applyOfficerMulToCities(plain, this._officerAppointments, this.officerPostGenerals());
        const outlook = lastSeasonFromStock(cityTributeOutlookOf(cities, this._worldSave.worldWars ?? [], season, undefined, catalog, this._clock.state.currentSeason), this._saveExtra.cityExtra ?? {});
        return { season, outlook, line: cityTributeLineOf(outlook.actual, this._military.food, this._military.foodCap) };
    }

    /** 玩家按下才升一階（CityScreenApi.applyCityUpgrade）；不是玩家的城或旗標關閉都拒絕。前後數字各算一次；費用目前不收費 */
    public applyCityUpgrade(cityId: string, largeType?: CityLargeType): CityUpgradeResult {
        if (!cityTributeFlagged()) return { ok: false, success: false, code: 'flag_off', reason: '未開放' };
        if (!this._playerCityList().includes(cityId)) return { ok: false, success: false, code: 'not_player_city', reason: '不是玩家的城' };
        const city = cityTributeCityOf(cityId, cityTributeCatalog(this.cityTributeHome()));
        const fallback = this.cityDevFallbackOf(cityId);
        const items = this.cityUpgradeItemsOf(city);
        const entryBefore = cityDevEntryOf(this._cityDev, cityId, fallback);
        const before = this.cityUpgradeSnapshotOf(cityId, entryBefore.scale);
        const gains = buildCityExpView(cityId, cityZhFallback(cityId), entryBefore, items, [], largeType).gains;
        const out = applyCityDevUpgrade(this._cityDev, cityId, fallback, items, largeType);
        if ('reason' in out.result) return { ok: false, success: false, code: cityUpgradeCodeOf(out.result.reason), reason: out.result.reason };
        this.commitCityDev(out.state, this._cityDevCounters, undefined);
        const after = this.cityUpgradeSnapshotOf(cityId, out.result.scale);
        const added: CityUpgradeAdded[] = gains.map((g) => ({ code: g.id, before: g.from, after: g.to }));
        return { ok: true, success: true, scale: out.result.scale, largeType: out.result.largeType, before, after, added };
    }

    public cityTributeHome(): CityTributeHome {
        return {
            cityId: homeCityId(this.playerHallMapSeat), territoryLevel: this._territoryLevel,
            population: this._cityEconomy.population, basePopulation: INITIAL_POPULATION,
            commerceDone: commerceGoldBase(this._domesticLog, this._clock.state.totalSeasonsElapsed - 1) > 0,
        };
    }

    /** 官職任命（?cityTribute=1 才有；只在記憶體，不存檔；開新局與讀檔都清空） */
    private _officerAppointments: OfficerAppointments = {};

    /** 玩家的城（官職任命與各城上繳用的同一份；沒開或還沒有城回空陣列） */
    public officerPostCities(): OfficerPostCity[] {
        this.syncCityOwnership();
        const catalog = cityTributeCatalog(this.cityTributeHome());
        return this._playerCityList().map((id) => this.withDevScale(cityTributeCityOf(id, catalog)));
    }

    /** ?cityTribute=1 時把城市規模與存的產業成長放進城（官職開放數依規模）；旗標關閉原樣回傳 */
    private withDevScale(city: CityTributeCity): OfficerPostCity {
        if (!cityTributeFlagged()) return city;
        const grown = grownCity(city, this._saveExtra.cityExtra?.[city.cityId]?.growth);
        const fallback = this.cityDevFallbackOf(city.cityId);
        const scaled = { ...grown, devScale: cityDevEntryOf(this._cityDev, city.cityId, fallback).scale };
        return OFFICIAL_NUMBERS.keepUpgradeIncome === true ? { ...scaled, devBaseScale: fallback.scale } : scaled;
    }

    /** 全部武將的任命資料（只讀）：不能任職的原因來自死亡、關押與世界紀錄（worldOfficers：出征、受傷、出使） */
    public officerPostGenerals(): Map<string, OfficerPostGeneral> {
        const world = this._worldSave.worldOfficers ?? {};
        const out = new Map<string, OfficerPostGeneral>();
        for (const g of this._roster.getAll()) {
            if ((g as { isMentorCard?: boolean }).isMentorCard) continue;
            const stats = { str: g.str ?? g.stats?.str ?? 0, int: g.int ?? g.stats?.int ?? 0, lea: g.lea ?? g.stats?.lea ?? 0, pol: g.pol ?? g.stats?.pol ?? 0, cha: g.cha ?? g.stats?.cha ?? 0 };
            const input: OfficerRosterInput = { id: g.id, name: g.name, status: g.status, captive: !!g.captivity, age: g.age, stats };
            out.set(g.id, officerPostGeneralOf(input, Object.prototype.hasOwnProperty.call(world, g.id) ? world[g.id] : null));
        }
        return out;
    }

    /** 目前的任命表（已清理：城丟了、武將不能任職、重複的都不算；讀取不改存檔） */
    public get officerAppointments(): OfficerAppointments {
        this._dropTutorOffices();
        return liveAppointments(this._officerAppointments, this.officerPostCities(), this.officerPostGenerals());
    }

    /**
     * 未滿 18 或年齡不明的武將：在任表不算他（officerPostGenerals 已擋），但他原來的官職照樣留在記憶體表與存檔裡，不刪存檔資料。
     * 不看 vacatePosts（那只管被擒）。那一格已派給別人、或城不是玩家的了就不留。
     */
    private _keepUnfitPosts(next: OfficerAppointments): OfficerAppointments {
        const unfit = new Set(this._roster.getAll().filter((g) => !isAdultAge(g.age)).map((g) => g.id));
        if (unfit.size === 0) return next;
        const owned = new Set(this.officerPostCities().map((c) => c.cityId));
        let out = next;
        for (const [cityId, posts] of Object.entries(this._officerAppointments)) {
            if (!owned.has(cityId)) continue;
            for (const [postId, generalId] of Object.entries(posts)) {
                if (unfit.has(generalId) && !out[cityId]?.[postId] && appointmentOfGeneral(out, generalId) === null) out = { ...out, [cityId]: { ...out[cityId], [postId]: generalId } };
            }
        }
        return out;
    }

    /**
     * vacatePosts 關著：被擒要不要卸職還沒裁，寫回或存檔時把他原來的官職留著（在任表仍不算他）。
     * 那一格已派給別人、或城不是玩家的了就不留。
     */
    private _keepCaptivePosts(next: OfficerAppointments): OfficerAppointments {
        next = this._keepUnfitPosts(next);
        if (v66On('vacatePosts')) return next;
        const captive = new Set(this._roster.getAll().filter((g) => isCaptive(g) && !isGeneralDead(g)).map((g) => g.id));
        if (captive.size === 0) return next;
        const owned = new Set(this.officerPostCities().map((c) => c.cityId));
        let out = next;
        for (const [cityId, posts] of Object.entries(this._officerAppointments)) {
            if (!owned.has(cityId)) continue;
            for (const [postId, generalId] of Object.entries(posts)) {
                if (captive.has(generalId) && !out[cityId]?.[postId]) out = { ...out, [cityId]: { ...out[cityId], [postId]: generalId } };
            }
        }
        return out;
    }

    /** 活教官只能任文學掾 */
    private _dropTutorOffices(): void {
        this._dropAppointments((generalId, postId) => postId !== LIVE_TUTOR_OFFICE_ID && this.isLivingInstructor(generalId));
    }

    /**
     * 任命（或換人）一格；generalId 為 null ＝ 拿下，回到當地官吏。一人一職由 appointOfficer 處理。
     * 此人已任他職：move 為 false 時回 busy（附他現在的城與官職）；move 為 true 時從舊職拿下再任到這裡。
     */
    public setOfficerAppointment(cityId: string, postId: string, generalId: string | null, move: boolean = false): OfficerChangeResult | OfficerBusyResult {
        // 旗標關閉：不落檔，直接回失敗原因（原本回 ok 卻不寫）
        if (!cityTributeFlagged()) return { ok: false, reason: OFFICER_CLOSED_REASON };
        const live = this.officerAppointments;
        if (generalId !== null) {
            const held = appointmentOfGeneral(live, generalId);
            if (held && (held.cityId !== cityId || held.postId !== postId) && !move) {
                const heldCity = this.officerPostCities().find((c) => c.cityId === held.cityId);
                const heldPost = heldCity ? officialPostsOfCity(heldCity).find((p) => p.id === held.postId) : undefined;
                return { ok: false, reason: 'busy', city: held.cityId, post: heldPost?.id ?? held.postId };
            }
            const city = this.officerPostCities().find((c) => c.cityId === cityId);
            // 活教官只能任文學掾
            const check = officerChangeCheck(city, postId, generalId, this.officerPostGenerals(), live, CITY_TRIBUTE_TUNING, (id) => this.isLivingInstructor(id), move);
            if (!check.ok) return check;
        }
        this._officerAppointments = this._keepCaptivePosts(generalId === null ? removeOfficer(live, cityId, postId) : appointOfficer(live, cityId, postId, generalId));
        return { ok: true };
    }

    /** 城況頁（?cityTribute=1）：只讀，不存檔 */
    public cityStatusViewOf(cityId: string): CityStatusView | null {
        if (!cityTributeFlagged()) return null;
        const catalog = cityTributeCatalog(this.cityTributeHome());
        if (!catalog.has(cityId)) return null;
        const owned = this._playerCityList().includes(cityId);
        const city = this.withDevScale(cityTributeCityOf(cityId, catalog));
        const entry = cityDevEntryOf(this._cityDev, cityId, this.cityDevFallbackOf(cityId));
        const income = this.officerCityIncome(cityId);
        return buildCityStatusView({
            cityId,
            cityName: cityId,
            owned,
            scouted: isScouted(this._saveExtra.cityExtra, cityId),
            scale: entry.scale,
            largeType: entry.largeType,
            items: cityItemsOf(city, CITY_TRIBUTE_TUNING.peoplePerPoint) as Partial<Record<CityItemId, number>>,
            yearly: income ? income.after : { gold: 0, grain: 0 },
            filled: Object.keys(this.officerAppointments[cityId] ?? {}).length,
            open: officialPostsOfCity(city).length,
        });
    }

    /** 官職頁（?cityTribute=1）：開放官職依城的規模；現任、年收入 */
    public officerPostsViewOf(cityId: string): OfficerPostsView | null {
        if (!cityTributeFlagged()) return null;
        const catalog = cityTributeCatalog(this.cityTributeHome());
        if (!catalog.has(cityId)) return null;
        const city = this.withDevScale(cityTributeCityOf(cityId, catalog));
        const generals = this.officerPostGenerals();
        const here = this.officerAppointments[cityId] ?? {};
        const income = this.officerCityIncome(cityId);
        return buildOfficerPostsView({
            cityId,
            posts: officialPostsOfCity(city),
            holderOf: (postId) => {
                const gid = here[postId];
                const g = gid === undefined ? undefined : generals.get(gid);
                const post = officialPostsOfCity(city).find((p) => p.id === postId);
                if (!g || !post) return null;
                return { generalId: g.id, name: g.name, fitPercent: Math.round(officialFitOf(post, g.stats) * 100) };
            },
            cityOrder: this._playerCityList(),
            yearly: income ? income.after : { gold: 0, grain: 0 },
            yearlyAllClerks: income ? income.before : { gold: 0, grain: 0 },
        });
    }

    /** 任命選人表（?cityTribute=1） */
    public officerCandidatesOf(cityId: string, postId: string): OfficerCandidateView[] {
        if (!cityTributeFlagged()) return [];
        const city = this.officerPostCities().find((c) => c.cityId === cityId);
        const post = city ? officialPostsOfCity(city).find((p) => p.id === postId) : undefined;
        if (!city || !post) return [];
        return officerCandidateViews(officerPickerRows(city, post, Array.from(this.officerPostGenerals().values()), this.officerAppointments));
    }

    /** 畫面用的入口（CityScreenApi）：全部轉給上面既有的方法，不另存狀態 */
    public get cityScreen(): CityScreenApi {
        return {
            cityStatusView: (cityId) => this.cityStatusViewOf(cityId),
            officerPostsView: (cityId) => this.officerPostsViewOf(cityId),
            officerCandidates: (cityId, postId) => this.officerCandidatesOf(cityId, postId),
            setOfficerAppointment: (cityId, postId, generalId, move) => this.setOfficerAppointment(cityId, postId, generalId, move),
            autoAppointOfficersRealm: () => this.autoAppointOfficersRealm(),
            cityExpView: (cityId) => this.cityExpView(cityId),
            applyCityUpgrade: (cityId, largeType) => this.applyCityUpgrade(cityId, largeType),
            cityUpgradeCheck: (cityId, largeType) => this.cityUpgradeCheck(cityId, largeType),
            scoutRefusal: (cityId, level) => this.scoutRefusal(cityId, level),
            cityScoutPrice: (cityId, level) => this.cityScoutPrice(cityId, level),
            scoutCity: (cityId, level, text) => this.scoutCity(cityId, level, text),
        };
    }

    /** 全部自動任命（?cityTribute=1）：只填空位，手動任命保留；回傳這次新任命的格數（旗標關閉為 0） */
    public autoAppointOfficersRealm(): number {
        if (!cityTributeFlagged()) return 0;
        const before = this.officerAppointments;
        const r = fillEmptyOfficerPosts(this.officerPostCities(), Array.from(this.officerPostGenerals().values()), before, CITY_TRIBUTE_TUNING, (id) => this.isLivingInstructor(id));
        this._officerAppointments = this._keepCaptivePosts(r.appointments);
        return appointmentChanges(before, r.appointments);
    }

    /** 某城的收入（之前＝沒任命、之後＝目前任命；年數字，不計戰事） */
    public officerCityIncome(cityId: string): OfficerCityIncome | null {
        const city = this.officerPostCities().find((c) => c.cityId === cityId);
        return city ? officerCityIncomeOf(city, this.officerAppointments, this.officerPostGenerals()) : null;
    }

    public async settleSeasonPayroll(config: SeasonPayrollConfig): Promise<SeasonPayrollReport | null> {
        const season = this._clock.state.totalSeasonsElapsed;
        if (this._salaryLedger.lastSettledSeason === season) return null;
        // 季末第 ① 步：食材換糧草（先於發薪，換得的糧草計入本季軍糧）
        this._military = { ...this._military, food: await this._settleFoodStockForSeason(season, endedSeasonOf(this._clock.state.currentSeason)) };
        // 季末第 ①b 步：季節收成（秋收最多、冬最少）入府庫軍糧，不超過糧倉上限；收成屬於剛結束的那一季
        const harvestTable = parseSeasonalHarvestTable(seasonGrainHarvestData);
        if (harvestTable) {
            const harvest = Math.floor(harvestGrainOf(endedSeasonOf(this._clock.state.currentSeason), harvestTable) * seatBonusMultiplier(this.playerHallMapSeat, 'food')); // 根據地特產加成
            this._military = { ...this._military, food: Math.min(this._military.foodCap, this._military.food + harvest) };
        } else {
            console.warn('[GameSession] season-grain-harvest 參數缺欄位，本季不入收成');
        }
        // 季末第 ①c 步：各城上繳（?cityTribute=1）。和收成一樣跟著 lastSettledSeason 只入一次
        let tribute: CityTributeLine | undefined;
        if (cityTributeFlagged() && worldTableOn()) {
            const catalog = cityTributeCatalog(this.cityTributeHome());
            const plainCities = this._playerCityList().map((id) => this.withDevScale(cityTributeCityOf(id, catalog)));
            // 官職任命：先清掉失效的任命（城丟了、武將不能任職），再把乘數放進各城；沒有任命時乘數皆 1
            this.syncCityOwnership();
            const generals = this.officerPostGenerals();
            this._dropTutorOffices();
            const live = liveAppointments(this._officerAppointments, plainCities, generals);
            this._officerAppointments = this._keepCaptivePosts(live);
            const cities = applyOfficerMulToCities(plainCities, live, generals);
            // 季報的「上季」讀城記錄的 p（上季實收），不重算；沒有 p 的城照舊重算
            const outlook = lastSeasonFromStock(cityTributeOutlookOf(cities, this._worldSave.worldWars ?? [], season, undefined, catalog, endedSeasonOf(this._clock.state.currentSeason)), this._saveExtra.cityExtra ?? {});
            const due = cityTributeLineOf(outlook.actual, this._military.food, this._military.foodCap);
            this._military = { ...this._military, food: this._military.food + due.food };
            tribute = due;
            // 只讀快照（不存檔）：各城總表與季報的數字就是這一刻入帳的那一份
            this._cityTributeSnapshot = { season, outlook, line: due };
            // 城記錄換季（只在旗標開啟時；同一季只會走到這裡一次，見 settleSeasonPayroll 開頭的 lastSettledSeason）
            const owned = this._playerCityList();
            let extra = putSeasonStock(this._saveExtra.cityExtra ?? {}, outlook.actual, owned);
            extra = settleCityGrowthSeason(extra, catalog, owned, live, generals);
            this._saveExtra = { ...this._saveExtra, cityExtra: clearScouts(extra) };
        }
        this.cityDevSeasonEnd(season);
        const mercenaryIds = new Set<string>();
        for (const merc of this._mercenaries.mercenaries) {
            mercenaryIds.add(merc.uid);
            if (merc.generalId) mercenaryIds.add(merc.generalId);
        }
        const isGacha = (general: GeneralConfig): boolean =>
            this._tallyLoyalty[general.id]?.isGachaHero === true || general.loyaltyState?.sourceType === 'Gacha';
        const roster = this._roster.getAll();
        const payees = roster.filter((g) => !isGeneralDead(g) && !(g as { isMentorCard?: boolean }).isMentorCard && !mercenaryIds.has(g.id));
        const warnedBefore = new Set(this._salaryLedger.warned ?? []);
        const people: PayrollPerson[] = payees.map((g) => ({
            id: g.id,
            name: g.name,
            rank: g.generalRank ?? 0,
            canDesert: !isGacha(g) && g.id !== this._leadGeneralId,
            ...(this.isLivingInstructor(g.id) ? { payRate: POW_FOUR_TUNING.instructorPayRate } : {}),
            isGacha: isGacha(g),
            loyalty: this._tallyLoyalty[g.id]?.loyalty ?? TALLY_LOYALTY_INITIAL,
            arrears: this._salaryLedger.arrears[g.id] ?? 0,
            warned: warnedBefore.has(g.id),
        }));
        // 下野判定另開序列，不消耗主亂數，既有結算的結果不受影響
        const rollOf = (id: string): number => remarkRandomOf(`salary|${season}|${id}`)();
        const stored: EconomySaveSlice = this._economy ?? {
            treasury: { gold: startingTreasuryGold(people, config), grain: 0 },
            personalGold: {},
        };
        // 各城上繳的金進府庫（和存檔同一份），先入庫再發薪
        const economyBefore: EconomySaveSlice = tribute ? { ...stored, treasury: { ...stored.treasury, gold: stored.treasury.gold + tribute.gold } } : stored;
        const result = settleSeasonPayroll({
            eventId: `payroll:${season}`,
            season,
            timestamp: Date.now(),
            economy: economyBefore,
            food: this._military.food,
            people,
            config: { ...config, commerceTaxPercent: config.commerceTaxPercent * seatBonusMultiplier(this.playerHallMapSeat, 'gold') }, // 根據地特產加成（商業稅收入）
            rollOf,
        });
        this._economy = {
            ...result.economy,
            ...(economyBefore.marketListings ? { marketListings: economyBefore.marketListings } : {}),
            ...(economyBefore.marketRecords ? { marketRecords: economyBefore.marketRecords } : {}),
        };
        // 清貧共苦係數：府庫不足發薪（hardTimes）時練習效率打折；下一季發足即解除（不改欠薪忠誠規則）
        // 府庫不足即有人欠薪（與 runSeasonPayroll 的 hardTimes 定義相同）
        this._applyPoorShare(result.unpaid.length > 0);
        this._military = { ...this._military, food: result.food };
        this._salaryLedger = { arrears: result.arrears, lastSettledSeason: season, warned: result.warnedNow };
        let loyaltyDropped = false;
        const nameOf = new Map(people.map((p) => [p.id, p.name] as const));
        for (const { id, delta } of result.loyaltyDeltas) {
            const person = people.find((p) => p.id === id);
            if (!person || person.isGacha) continue;
            const current = this._tallyLoyalty[id] ?? createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, false);
            this._tallyLoyalty = { ...this._tallyLoyalty, [id]: { ...current, loyalty: Math.max(0, current.loyalty + delta) } };
            loyaltyDropped = true;
        }
        if (loyaltyDropped) this.recordPlayerLog('LOYALTY_DROP');
        const gone = new Set(result.departed);
        const departedNames = result.departed.map((id) => nameOf.get(id) ?? id);
        if (gone.size > 0) {
            this._roster.replaceAll(roster.filter((g) => !gone.has(g.id)));
            this._pruneLivingInstructors();
            for (const id of result.departed) this._tallyHoldings = confiscateFrom(this._tallyHoldings, id).state;
            this._syncInventoryRecords();
            this._releaseGearOfInactiveGenerals();
            this._vacateGonePosts();
        }
        // 武將自動上班的工錢：跟俸祿共用 lastSettledSeason 防重複，下面一起存檔
        const work = await this._grantWorkDishes(this._settleAutoWork(payees.filter((g) => !gone.has(g.id))), season);
        // 打工特技「豐年手」：府庫糧增加，不超過糧倉上限
        const farmers = work.filter((l) => l.skills?.includes('harvest')).length;
        if (farmers > 0) this._military = { ...this._military, food: Math.min(this._military.foodCap, this._military.food + farmers * WORK_SKILL_GRAIN_BONUS) };
        if (this._autoSave && this._save) await this.save();
        return {
            work,
            season,
            taxGold: result.taxGold,
            paidGold: result.paidGold,
            paidGrain: result.paidGrain,
            treasuryGold: result.economy.treasury.gold,
            foodLeft: this._military.food,
            unpaid: result.unpaid.map((u) => ({ id: u.id, name: u.name, reason: u.reason, owedGold: u.owedGold, owedGrain: u.owedGrain })),
            warnedNames: result.warned.map((id) => nameOf.get(id) ?? id),
            departedNames,
            ...(seatIncomeNote(this.playerHallMapSeat) ? { seatBonusNote: seatIncomeNote(this.playerHallMapSeat)! } : {}),
            ...(tribute ? { cityTribute: tribute } : {}),
        };
    }


    /** 換季自動工錢（打工表見 life-general-work.json）。要在 _economy 更新之後呼叫；這裡不存檔
     * 在不在外沿用 whereaboutsOf。出巡是面板裡當場走完的，換季時沒有「出巡中」狀態可查
     *（進行中快照只在本機 localStorage、不記武將），所以出巡不影響工錢。 */
    private _settleAutoWork(workers: readonly GeneralConfig[]): SeasonWorkLine[] {
        const lines: SeasonWorkLine[] = [];
        for (const g of workers) {
            const at = whereaboutsOf(g.id, this._occupancy.query(g.id), this._clock.state.totalSeasonsElapsed, Date.now(), this.travel);
            const line = seasonWorkLineOf(g.id, {
                away: at.kind === 'academy' ? 'academy' : at.away ? 'away' : 'none',
                quarrel: greetStoryFlagsOf(this._lifeStory, g.id).quarrelPending,
                age: g.age ?? Number.POSITIVE_INFINITY,
                levelOf: (skillId) => this._lifeSkills.level(g.id, skillId),
            });
            if (line) lines.push(line);
        }
        const desk = new LifeWorkDesk({
            purse: new LifePurse({ read: () => this.economySlice, commit: (next) => this.commitEconomySlice(next) }),
            rng: () => 0,
            isBusy: () => false,
            quota: () => this._workQuota,
            commit: (generalId, skillId, exp, quota) => this.commitLifeWork(generalId, skillId, exp, quota),
        });
        return desk.workAuto(applyTeamWorkSkills(lines), (paid) => this._addWorkExp(paid));
    }

    /** 打工特技「拿手菜」：抽中的人多帶一份菜入背包；沒入庫成功就不列為發動，季報不會寫假的 */
    private async _grantWorkDishes(lines: readonly SeasonWorkLine[], season: number): Promise<SeasonWorkLine[]> {
        const good = Array.from(DEFAULT_LIFE_GOODS.values()).find((x) => x.skillId === WORK_SKILLS.signature_dish.skillId);
        const out: SeasonWorkLine[] = [];
        for (const line of lines) {
            if (!line.skills?.includes('signature_dish')) { out.push(line); continue; }
            let granted = false;
            if (good && this._itemApi && dishLuck(line.generalId, season)) {
                const res = await this._itemApi.cmd('item.grant', { itemId: productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG), qty: 1, source: 'REWARD', sourceRef: `life-work-dish:${season}:${line.generalId}` });
                granted = res.ok === true;
            }
            out.push(granted ? line : { ...line, skills: line.skills.filter((s) => s !== 'signature_dish') });
        }
        return out;
    }

    /** 整批加打工經驗（清貧時打折，與 commitLifeWork 同一套），不存檔 */
    private _addWorkExp(lines: readonly SeasonWorkLine[]): void {
        let save = mergeLifeSkillsSave(this._lifeSkills.snapshot(), this._lifeWorks, this._practiceQuota, this._workQuota);
        for (const line of lines) {
            for (const [skillId, exp] of Object.entries(line.exp)) {
                const out = applyPracticeResult(save, line.generalId, skillId, { game: 'workshop', outcome: 'success', bonusRatio: 1, exp: Math.round(exp * this._poorShare.coefficient) });
                if (out.ok && out.save) save = out.save;
            }
        }
        this._lifeSkills = new LifeSkillBook(undefined, undefined, splitLifeSkillsSave(save).exp);
    }

    /**
     * 年度推進：一直推進季，直到本年年末（第 4 季結束）為止，回傳年報。
     * 從第 1 季開始會跑滿 4 季；從中間季開始則跑到該年年末。最多推進 SEASONS_PER_YEAR 季。
     */
    public async advanceYear(): Promise<YearReport> {
        for (let i = 0; i < SEASONS_PER_YEAR; i++) {
            const payload = await this.advanceSeason();
            if (payload.yearReport) return payload.yearReport;
        }
        // 季數與 GameClock 不一致時才會走到這裡；不靜默回傳假資料
        throw new Error('advanceYear：未在 4 季內遇到年末');
    }

    /**
     * 主將已退役（變教官卡）、陣亡或不在名冊時，清掉出戰主將指派，避免大廳／出征／大廳榜單繼續指向一個出不了戰的人。
     * 只處理「永久離場」；精力不足、培育中這類暫時不能出戰的不清，玩家回來還是原主將。
     */
    /**
     * 退役功業換祠堂聲望（doc_spec_0310 §3，PROG-2-1912）：將階×500＋斬敵×50＋勝場×100。
     * 斬敵暫用戰績 kills（擊破敵部隊數），規格的「斬將」尚無獨立計數。
     */
    private _addRetirePrestige(general: GeneralConfig | undefined): ClanPrestigeChangedPayload | null {
        if (!general) return null;
        const record = (general as { battleRecord?: { wins?: number; kills?: number } }).battleRecord;
        const gain = calculatePrestigeGain({ finalRank: general.generalRank ?? 0, totalKills: record?.kills ?? 0, totalWins: record?.wins ?? 0 });
        if (gain <= 0) return null;
        const before = clanPrestigeTierOf(this._clanPrestige);
        this._clanPrestige += gain;
        const tier = clanPrestigeTierOf(this._clanPrestige);
        return { generalId: general.id, gain, prestige: this._clanPrestige, tier, tierUp: tier > before };
    }

    /** 主將永久離場（亡故、退隱、被擒、投敵）就改由別人接任；沒人可換才清空。不用亂數、不另存欄位 */
    private _clearLeadIfGone(): boolean {
        const leadId = this._leadGeneralId;
        if (!leadId) return false;
        if (!this._isLeadGone(leadId)) return false;
        const next = this._pickReplacementLead(leadId);
        this._leadGeneralId = next?.id ?? null;
        // 只在記憶體：跟其他戰報提示一起由戰後結算／換季提示顯示
        if (next) this._tallyNotices.push({ key: 'ui.lobby.lead.replaced', args: [next.name ?? next.id] });
        this._emit(GAME_SESSION_EVENTS.LeadGeneralChanged, this._leadGeneralId);
        return true;
    }

    /** 名冊找不到、已轉教官、亡故或被關押 */
    private _isLeadGone(leadId: string): boolean {
        const lead = this._roster.getAll().find((g) => g.id === leadId) as (GeneralConfig & { isMentorCard?: boolean }) | undefined;
        return !lead || !!lead.isMentorCard || isGeneralDead(lead) || isCaptive(lead);
    }

    /**
     * 離開的人（名冊沒有、陣亡、被俘、轉教官卡）不再掛主事、縣令、出征支援與官職。
     * vacatePosts 關著時：城池新玩法（cityTribute）開著仍清新官職，被俘的人保留；cityTribute 關著時照 vacateDeadPosts（預設開）只清陣亡、退役、離隊、轉教官，被俘保留。
     */
    private _vacateGonePosts(): void {
        if (!v66On('vacatePosts')) {
            const captive = new Set(this._roster.getAll().filter((g) => isCaptive(g) && !isGeneralDead(g)).map((g) => g.id));
            if (cityTributeFlagged()) {
                this._dropAppointments((generalId) => !captive.has(generalId) && this._isLeadGone(generalId));
                return;
            }
            // 公開版（vacateDeadPosts）：只清陣亡、退役、離隊、轉教官；被擒者不動
            if (!v66On('vacateDeadPosts')) return;
            const gone = (id: string | null): boolean => !!id && !captive.has(id) && this._isLeadGone(id);
            this._governance = this._governance.filter((a) => !gone(a.generalUid));
            if (gone(this._magistrateUid)) this._magistrateUid = null;
            if (gone(this._sortieSupport.strategistUid)) this._sortieSupport = { ...this._sortieSupport, strategistUid: null };
            if (gone(this._sortieSupport.deputyUid)) this._sortieSupport = { ...this._sortieSupport, deputyUid: null };
            this._dropAppointments((generalId) => gone(generalId));
            return;
        }
        const keep = (id: string | null): string | null => (id && !this._isLeadGone(id) ? id : null);
        this._governance = this._governance.filter((a) => keep(a.generalUid) !== null);
        this._magistrateUid = keep(this._magistrateUid);
        this._sortieSupport = { strategistUid: keep(this._sortieSupport.strategistUid), deputyUid: keep(this._sortieSupport.deputyUid) };
        this._dropAppointments((generalId) => keep(generalId) === null);
    }

    private _dropAppointments(drop: (generalId: string, postId: string) => boolean): void {
        for (const [cityId, posts] of Object.entries(this._officerAppointments)) {
            for (const [postId, generalId] of Object.entries(posts)) {
                if (drop(generalId, postId)) this._officerAppointments = removeOfficer(this._officerAppointments, cityId, postId);
            }
        }
    }

    private _vacantLeadChecked = false;

    /**
     * 舊存檔主將空著（或指向已離場的人）：進大廳時補一次，回傳要顯示的提示。
     * 每個工作階段只看一次（不另存欄位），之後玩家自己取消主將不會馬上被補回。
     */
    public async fillVacantLead(): Promise<TallyLine | null> {
        if (this._vacantLeadChecked) return null;
        this._vacantLeadChecked = true;
        const current = this._leadGeneralId;
        if (current && !this._isLeadGone(current)) return null;
        const next = this._pickReplacementLead(current ?? '');
        if (!next) return null;
        this._leadGeneralId = next.id;
        if (this._autoSave && this._save) await this.save();
        this._emit(GAME_SESSION_EVENTS.LeadGeneralChanged, next.id);
        return { key: 'ui.lobby.lead.replaced', args: [next.name ?? next.id] };
    }

    /** 接任人選：先挑現在就能出戰的；都不行才挑只是暫時走不開的。永久離場、未結業、傭兵不算 */
    private _pickReplacementLead(goneId: string): GeneralConfig | null {
        const gone = ['dead', 'captive', 'retired-mentor', 'underage', 'not-graduated', 'instructor'];
        const mercenaries = new Set(this._mercenaries.mercenaries.map((m) => m.uid));
        const around = this._roster.getAll().filter((g) => g.id !== goneId && !mercenaries.has(g.id)
            && !(g as GeneralConfig & { isMercenary?: boolean }).isMercenary
            && !this.checkDeployable(g.id).reasons.some((reason) => gone.includes(reason)));
        // 成年人優先（暫時走不開也算）；沒有成年人才輪到少年
        const adults = around.filter((g) => isAdultAge(g.age));
        const eligible = (list: readonly GeneralConfig[]): GeneralConfig[] => list.filter((g) => this.checkDeployable(g.id).eligible);
        return pickStartingLead(eligible(adults)) ?? pickStartingLead(adults) ?? pickStartingLead(eligible(around)) ?? pickStartingLead(around);
    }

    /**
     * 退役雙軌的系統強制線（SPI-01，PROG-2-1994）：存活、尚未退役、年齡 >= 65 的武將轉教官卡。
     * 沿用 retireGeneral（不帶因子媒介與傳家裝備對象）；單一武將退役失敗不影響其他人。回傳實際退役的 id。
     */
    private async _forceRetireOverAge(): Promise<string[]> {
        if (!this._lifecycle) return [];
        const due = this._roster.getAll()
            .filter((g) => !isGeneralDead(g) && !(g as GeneralConfig & { isMentorCard?: boolean }).isMentorCard && (g.age ?? 0) >= RETIREMENT_AGE)
            .map((g) => g.id);
        const retired: string[] = [];
        for (const id of due) {
            try {
                await this.retireGeneral(id);
                retired.push(id);
            } catch (error) {
                console.warn(`[retire] 強制退役 ${id} 失敗：${(error as Error).message}`);
            }
        }
        return retired;
    }

    /**
     * 玩家讓 60 歲以上的武將榮譽退役，轉成教官傳承資料、功業換祠堂聲望並立即存檔。
     * 可選擇一位 0~5 歲、尚未開獎的子嗣，退役時注入因子媒介（PROG-2-0865）；不選則行為與原本相同。
     * 可選擇一位存活的子嗣接收一般裝備（EQP-07，PM 暫定）；不選時裝備照舊回倉庫。
     */
    public async retireGeneral(generalId: string, options?: { catalystChildId?: string; heirChildId?: string }): Promise<MentorCard> {
        if (!this._lifecycle) {
            throw new Error('[GameSession] 尚未設定 SeasonLifecycle（setLifecycle）');
        }
        const childId = options?.catalystChildId;
        if (childId !== undefined) this._assertCatalystChild(generalId, childId);
        const heirId = options?.heirChildId;
        if (heirId !== undefined) this._assertHeir(generalId, heirId);
        const retiredSubjects = this._journalSubjects([generalId]);
        // 生平印記要在產生教官卡前寫入，卡片的因子才帶得到（G2 §E #7）
        const retireImprints = this._imprintLives(this._roster.getAll(), [generalId]);
        const forged = this._forgeCustomGold(retireImprints.roster, generalId);
        const result = await this._lifecycle.retireGeneral(forged.roster, generalId, this._clock.state);
        let roster = result.roster;
        let injection: { childId: string; injectedFactorId: string | null; consumed: boolean } | null = null;
        if (childId !== undefined) {
            const retired = roster.find((g) => g.id === generalId)! as GeneralConfig & CatalystGeneral;
            const child = roster.find((g) => g.id === childId)!;
            const outcome = injectCatalystFactor(retired, child, () => this._random());
            roster = roster.map((g): GeneralConfig => {
                if (g.id === childId) return outcome.child;
                if (g.id === generalId && outcome.consumed) return markCatalystUsed(g as GeneralConfig & CatalystGeneral);
                return g;
            });
            injection = { childId, injectedFactorId: outcome.injectedFactorId, consumed: outcome.consumed };
        }
        this._roster.replaceAll(roster);
        this._clearLeadIfGone();
        this._pruneLivingInstructors();
        // 退隱當下卸任太守（v65 就有），其餘職務由 _vacateGonePosts 處理，存檔前就清掉
        const vacated = this._governance.filter((a) => a.generalUid === generalId);
        this._governance = this._governance.filter((a) => a.generalUid !== generalId);
        this._vacateGonePosts();
        if (heirId !== undefined) this._inventoryRecords = transferGearToHeir(this._inventoryRecords, generalId, heirId);
        this._releaseGearOfInactiveGenerals();
        this._reclaimRetiredTallies();
        const reason = result.card.mentorRoute?.reason;
        if (reason === 'SCHOLAR' || reason === 'DUAL_CLASS') {
            // 文職與雙職能退役發 1 份竹簡（PM 暫定）；虎符只在死亡結算發，退役不發
            const beforeSlip = this._inventory;
            this._setInventory(addItem(this._inventory, ITEM_BAMBOO_SLIP, 1));
            this._recordGain(beforeSlip, 'DROP');
        }
        // 退役不產虎符（規格 Q61=C 明文禁止，PROG-2-1020）；虎符只在陣亡結算產生
        const prestige = this._addRetirePrestige(roster.find((g) => g.id === generalId));
        if (this._autoSave && this._save) {
            await this.save();
        }
        this.recordPlayerLog('GENERAL_RETIRE');
        this._recordEventJournal('GENERAL_RETIRE', retiredSubjects);
        const retired = roster.find((g) => g.id === generalId);
        if (retired) this._recordEpitaph(retired, 'retire');
        this._emit(GAME_SESSION_EVENTS.GeneralRetired, result.card);
        if (vacated.length > 0) this._emit(GAME_SESSION_EVENTS.GovernorVacated, { name: retired?.name ?? generalId });
        if (prestige) this._emit(GAME_SESSION_EVENTS.ClanPrestigeChanged, prestige);
        this._emitLifeImprints(retireImprints.imprinted);
        if (forged.born) this._emit(GAME_SESSION_EVENTS.CustomGoldFactorBorn, forged.born);
        if (injection) this._emit(GAME_SESSION_EVENTS.GeneCatalystInjected, injection);
        return result.card;
    }

    /** 退役時凝練宗脈家傳金因子（G4 §E #2）：要在產生教官卡前寫入，卡片的因子才帶得到 */
    private _forgeCustomGold(roster: GeneralConfig[], generalId: string): { roster: GeneralConfig[]; born: CustomGoldFactorBornPayload | null } {
        const target = roster.find((general) => general.id === generalId);
        const forged = target ? forgeCustomGold(target, this._factorDictionary, this._clanTier) : null;
        if (!target || !forged) return { roster, born: null };
        this._setCustomFactors([...this._customFactors, forged.definition]);
        return {
            roster: roster.map((general) => (general.id === generalId ? forged.general : general)),
            born: { generalId, name: target.name, ep: target.ep ?? 0, factorName: forged.definition.displayName ?? forged.definition.id },
        };
    }

    /** 蓋棺論定：把生平印記寫進這些武將，回傳新名冊與要發的事件內容（G2 §E #7） */
    private _imprintLives(roster: readonly GeneralConfig[], generalIds: readonly string[]): { roster: GeneralConfig[]; imprinted: LifeImprintedPayload[] } {
        const imprinted: LifeImprintedPayload[] = [];
        const next = roster.map((general) => {
            if (!generalIds.includes(general.id)) return general;
            const result = withLifeImprints(general);
            if (result.added.length > 0) imprinted.push({ generalId: general.id, name: general.name, imprints: result.added });
            return result.general;
        });
        return { roster: next, imprinted };
    }

    /** 門第檢定：只升不降；回傳要發的升格事件，由呼叫端存檔後再發 */
    private async _refreshClanTier(): Promise<ClanTierUpPayload | null> {
        const archiver = this._lifecycle?.getArchiver?.();
        const cards = await archiver?.getAllSpiritCards() ?? [];
        const compact = await archiver?.getCompactAncestors?.() ?? [];
        const members = clanMembersOf(this._roster.getAll(), cards, this._factorDictionary, compact);
        const stats = clanStatsOf(members);
        this._raiseMilestone(milestoneStageOfClan(stats));
        const reached = clanTierOf({ ...stats, fullSynergyAllies: fullSynergyAlliesOf(this._familySynergy) });
        const payload: ClanTierUpPayload | null = reached > this._clanTier ? { oldTier: this._clanTier, newTier: reached } : null;
        if (payload) this._clanTier = reached;
        // 家風只定一次；舊存檔已是郡望世家時也在這裡補上
        if (this._clanTier >= CLAN_TRADITION_MIN_TIER && !this._clanTradition) {
            this._clanTradition = clanTraditionOf(this._roster.getAll(), this._factorDictionary);
        }
        // 堂號與家風同一階確立，也只定一次
        if (this._clanTier >= CLAN_TRADITION_MIN_TIER && !this._clanHall) {
            this._clanHall = clanHallNameOf(this._roster.getAll());
        }
        return payload;
    }

    private _emitLifeImprints(imprinted: readonly LifeImprintedPayload[]): void {
        for (const payload of imprinted) this._emit(GAME_SESSION_EVENTS.LifeImprinted, payload);
    }

    /** 裝備傳承的接收者：名冊內存活、非導師卡，且 fatherId／motherId 指向退役者（與血統圖同源） */
    private _assertHeir(generalId: string, heirId: string): void {
        const heir = this._roster.getAll().find((g) => g.id === heirId) as (GeneralConfig & { isMentorCard?: boolean; fatherId?: string; motherId?: string }) | undefined;
        const eligible = !!heir && heirId !== generalId && !heir.isMentorCard && !isGeneralDead(heir)
            && (heir.fatherId === generalId || heir.motherId === generalId);
        if (!eligible) throw new Error('[GameSession] 裝備只能傳給退役武將的存活子嗣');
    }

    /** 因子媒介的子嗣必須存在、不是退役武將本人、年齡 0~UNVEILING_AGE 且尚未開獎；不合法時拋錯，不改任何狀態 */
    private _assertCatalystChild(generalId: string, childId: string): void {
        const child = this._roster.getAll().find((g) => g.id === childId);
        const eligible = !!child
            && childId !== generalId
            && typeof child.age === 'number'
            && child.age >= 0
            && child.age <= UNVEILING_AGE
            && child.status !== GENERAL_STATUS_UNVEILED;
        if (!eligible) throw new Error('[GameSession] 因子媒介只能注入 0~5 歲、尚未開獎的子嗣');
    }

    /**
     * 抽卡 / 招募入口：把新武將寫進名冊（以 id 去重）並自動存檔。
     * 已持有的武將不會重複加入，回傳 duplicates 供 UI 提示（之後可換算成碎片）。
     */
    /** 大廳任務委任紀錄，新到舊（唯讀副本）；taskId 缺省時回傳全部 */
    public listHallAssignRecords(taskId?: string): HallAutoAssignRecord[] {
        return listAssignRecords(this._hallAssignLog, taskId);
    }

    /**
     * 委任大廳任務：由 AI 從可出戰武將中選將，寫入委任紀錄並存檔（HALL-05 / PROG-2-1006）。
     * 未開啟委任或沒有可選武將時拒絕，不寫紀錄、不存檔。
     */
    public async autoAssignHallMission(
        task: HallAutoAssignTaskInput,
        assignedAt: string,
    ): Promise<HallAutoAssignResult> {
        const candidates = this.getDeployableGenerals().map((general) => ({
            generalId: general.id,
            power: estimateSortiePower(general),
        }));
        const result = autoAssignHallTask(task, candidates, assignedAt, this._hallAssignLog);
        if (!result.ok) return result;
        this._hallAssignLog = appendAssignRecord(this._hallAssignLog, result.record);
        if (this._autoSave && this._save) {
            await this.save();
        }
        return result;
    }

    /**
     * 季結自動結算所有未結的大廳委任（PROG-2-1015，暫定）：依武將戰力判定成敗、釋放武將；
     * 紀錄帶有難度與任務牆時，同時入帳官職經驗（比照派遣即結算）。武將已不在名冊時戰力為 0，判為失敗。
     */
    private _settleOpenHallAssigns(settledAt: string): void {
        const roster = this._roster.getAll();
        const settled = settleOpenAssignsForSeason(
            this._hallAssignLog,
            (generalId) => {
                const general = roster.find((g) => g.id === generalId);
                return general ? estimateSortiePower(general) : 0;
            },
            settledAt,
        );
        this._hallAssignLog = settled.log;
        for (const entry of settled.settled) {
            this._recordEventJournal(entry.success ? 'DISPATCH_SUCCESS' : 'DISPATCH_FAIL', this._journalSubjects([entry.generalId]));
            noteEventCues(() => [{ kind: entry.success ? 'praised' : 'blamed', speakers: [entry.generalId] }]);
            this._recordMindTask({ taskId: `hall-assign:${entry.board ?? "any"}:${entry.difficulty ?? "x"}`, generalIds: [entry.generalId], success: entry.success, label: `${entry.board ? MIND_BOARD_LABEL[entry.board] : '委任'}差事`, tags: [entry.board ?? 'assign'], difficulty: entry.difficulty, delegated: true });
            this._incrementCareerStat(entry.generalId, entry.board === 'Expedition' ? 'diplomacyCount' : 'governanceSeasons', 1);
            if (entry.difficulty === undefined || entry.board === undefined) continue;
            this.settleHallMission({ difficulty: entry.difficulty, board: entry.board, success: entry.success, participantIds: [entry.generalId] });
            this._awardGeneralFame(entry.generalId, hallMissionFameGain({ difficulty: entry.difficulty, success: entry.success }));
        }
    }

    private _incrementCareerStat(generalId: string, field: 'duelsWon' | 'governanceSeasons' | 'diplomacyCount', delta: number): void {
        if (delta <= 0) return;
        this._roster.replaceAll(this._roster.getAll().map((g) => {
            if (g.id !== generalId) return g;
            const prev = (g as { battleRecord?: BattleRecordLike }).battleRecord ?? { wins: 0, losses: 0 };
            const cur = prev[field] ?? 0;
            return { ...g, battleRecord: { ...prev, [field]: cur + delta } } as GeneralConfig;
        }));
    }

    /** 結算同一任務最新一筆未結算的委任紀錄（結算結果由戰後系統傳入）；沒有未結算紀錄時回傳 false。 */
    public async settleHallAssign(taskId: string, outcome: HallAssignOutcome, settledAt: string): Promise<boolean> {
        const settled = settleLatestAssign(this._hallAssignLog, taskId, outcome, settledAt);
        if (!settled.ok) return false;
        this._hallAssignLog = settled.log;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    /** 抽卡待補教官卡的日誌（唯讀副本） */
    public get gachaMentorJournal(): readonly GachaMentorJournalEntry[] {
        return normalizeGachaMentorJournal(this._gachaMentorJournal);
    }

    /** 抽卡入冊時登記待補的教官卡；不存檔，由呼叫端與扣款、入冊同批存檔（PROG-2-1004） */
    public queueGachaMentorDraw(entry: Omit<GachaMentorJournalEntry, 'id'>): void {
        const id = `${entry.poolId ?? ''}|${entry.time.currentYear}Q${entry.time.currentSeason}|${entry.drawn.map((general) => general.id).join(',')}`;
        this._gachaMentorJournal = [...this._gachaMentorJournal, ...normalizeGachaMentorJournal([{ ...entry, id }])];
    }

    /** 教官卡已寫入：移除一筆同 id 的日誌（只移除第一筆，同批重複抽到時逐筆處理） */
    public completeGachaMentorDraw(id: string): void {
        const index = this._gachaMentorJournal.findIndex((entry) => entry.id === id);
        if (index < 0) return;
        this._gachaMentorJournal = this._gachaMentorJournal.filter((_, i) => i !== index);
    }

    /** 重複卡要跳分流彈窗的武將 id：已結義傭兵自動二轉，不在其中（MERC-09） */
    public duplicatePopupOwnedIds(): Set<string> {
        return duplicatePopupGeneralIds(
            this._roster.getAll().map((general) => general.id),
            bondedMercenaryGeneralIds(this._mercenaries.mercenaries),
        );
    }

    public async addGenerals(generals: GeneralConfig[], options: AddGeneralsOptions = {}): Promise<AddGeneralsResult> {
        const result = this.enrollGenerals(generals, options);
        if (result.added.length > 0 || result.rebirths.length > 0) {
            if (this._autoSave && this._save) {
                await this.save();
            }
        }
        return result;
    }

    /**
     * 同步入冊（不存檔）：轉蛋要把「扣款、保底、入冊」併進同一次存檔時使用，呼叫端負責存檔。
     * 入冊有新武將時發出 RosterChanged。
     */
    public enrollGenerals(generals: GeneralConfig[], options: AddGeneralsOptions = {}): AddGeneralsResult {
        const owned = new Set(this._roster.getAll().map((general) => general.id));
        const added: GeneralConfig[] = [];
        const duplicates: GeneralConfig[] = [];
        const rebirths: Array<RebirthPullResult & { id: string }> = [];
        let bondPointsGained = 0;
        for (const general of normalizeRosterRoles(generals)) {
            if (!general || typeof general.id !== 'string') {
                continue;
            }
            if (owned.has(general.id)) {
                duplicates.push(general);
                continue;
            }
            owned.add(general.id);
            const enrolled = withFamousClanBonus(general);
            added.push(options.rebirthOnDuplicate ? this._withPulledTactics({ ...enrolled }) : { ...enrolled });
        }

        if (options.rebirthOnDuplicate && duplicates.length > 0) {
            // 同一批可能抽到同名多次，逐筆依序累加轉數
            // 同一批先抽到的新武將還在 added 裡、尚未進名冊，批內第二張也要算重複（與跨批一致）
            const roster = this._roster.getAll();
            const byId = new Map([...roster, ...added].map((general) => [general.id, general]));
            const bondedMercenaries = bondedMercenaryGeneralIds(this._mercenaries.mercenaries);
            for (const duplicate of duplicates) {
                const target = byId.get(duplicate.id);
                if (!target) continue;
                const pull = applyDuplicatePull(target.rebirthCount);
                byId.set(duplicate.id, {
                    ...this._withPulledTactics(target),
                    rebirthCount: pull.rebirthCount,
                    ultimateSlots: withUltimateUnlockState(target.ultimateSlots ?? [], pull.rebirthCount),
                });
                rebirths.push(bondedMercenaries.has(duplicate.id)
                    ? { id: duplicate.id, ...pull, mercenaryStatCap: mercenaryRebirthStatCap(pull.rebirthCount) }
                    : { id: duplicate.id, ...pull });
                if (pull.overflow) {
                    bondPointsGained += overflowBondPoints(overflowRarityOf(target));
                }
            }
            if (rebirths.length > 0) {
                this._roster.replaceAll(roster.map((general) => byId.get(general.id) ?? general));
                for (let i = 0; i < added.length; i++) added[i] = byId.get(added[i].id) ?? added[i];
            }
            this._bondPoints = clampBondPoints(this._bondPoints + bondPointsGained);
        }

        if (options.fromGacha) {
            for (const general of added) {
                if (this._tallyLoyalty[general.id]) continue;
                this._tallyLoyalty = { ...this._tallyLoyalty, [general.id]: createTallyLoyaltyState(TALLY_LOYALTY_INITIAL, true) };
            }
        }
        if (added.length > 0) {
            // 任何途徑入冊：此人既有的放走紀錄作廢，之後死亡移出名冊也不會因來投復活
            this._prison = added.reduce((state, g) => supersedeReleasedPrisoner(state, g.id), this._prison);
            this._roster.replaceAll([...this._roster.getAll(), ...added]);
            this._seasonActivity.recruits.push(...added.map((general) => general.name ?? general.id));
        }
        if (added.length > 0) {
            this._emit(GAME_SESSION_EVENTS.RosterChanged, added);
            // 納配偶內部也走這裡，但那是結緣不是招募（首年目標）
            if (!this._enrollingSpouse) this.reportYear1Goal({ type: 'recruit' });
            // 新手樂趣 FUN-04：首次招募自我介紹（結緣納配偶不算招募）
            if (!this._enrollingSpouse) this._emit(GAME_SESSION_EVENTS.GeneralsRecruited, added);
        }
        this._releaseJoinedCaptives([...added, ...duplicates]);
        // 三國日報素材（暫定判定）：轉蛋抽到新武將算成功，全是重複算失敗
        if (options.rebirthOnDuplicate && (added.length > 0 || duplicates.length > 0)) {
            this.recordPlayerLog(added.length > 0 ? 'GACHA_SUCCESS' : 'GACHA_FAIL');
        }
        return { added, duplicates, rebirths, bondPointsGained };
    }

    /** 轉蛋戰法隨機化（PROG-2-1168）：每次抽到同名武將擲第 2、第 3 戰法，重複轉戰法經驗 */
    private _withPulledTactics(general: GeneralConfig): GeneralConfig {
        const pulled = randomizePulledTactics(general, this._random);
        return { ...general, tacticSlots: pulled.tacticSlots, tacticExp: pulled.tacticExp };
    }

    /** 目前名冊中可以出戰的武將（排除死亡、退役教官、未畢業子嗣、精力不足、培育中） */
    public getDeployableGenerals(): GeneralConfig[] {
        return listDeployable(this._roster.getAll(), this._deployOptions());
    }

    public checkDeployable(generalId: string): DeployCheck {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general) {
            return { eligible: false, reasons: [] };
        }
        return checkDeployable(general, this._deployOptions());
    }

    /**
     * 出戰路徑（編制、進戰場）專用：劇情關的特許只在這兩支生效。
     * 大廳任務、選主將、年終無人判定等一律用 getDeployableGenerals／checkDeployable。
     */
    public getSortieGenerals(): GeneralConfig[] {
        return listDeployable(this._roster.getAll(), this._storyDeployOptions());
    }

    public checkSortieDeployable(generalId: string): DeployCheck {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general) {
            return { eligible: false, reasons: [] };
        }
        return checkDeployable(general, this._storyDeployOptions());
    }

    /** 大廳決定要打哪一關時告知；只有帶新流程劇情標記的關卡會改變出戰判定 */
    public setStoryStage(stage: { firstYearStory?: boolean; storyMustFight?: boolean; storyLeadId?: string } | null | undefined): void {
        this._storyStage = stage ?? null;
    }

    /** 新流程存檔：帶隊者過不了出戰資格就不能開打（否則戰場退回 data/generals 的成年版）。其他存檔一律 false */
    public isReworkSortieBarred(leadId: string): boolean {
        return this.isReworkSave() && !this.checkSortieDeployable(leadId).eligible;
    }

    /** 劇情關只有武力型少年能帶隊 */
    public isNonMartialStoryLead(generalId: string): boolean {
        return this._storyExemptIds().includes(generalId) && !firstYearFlowConfig().martialLeadIds.includes(generalId);
    }

    private _storyExemptIds(): readonly string[] {
        return firstYearStoryExemptIds(this._storyStage, this.isReworkSave());
    }

    private _storyDeployOptions(): DeployOptions {
        return { ...this._deployOptions(), storyExemptIds: this._storyExemptIds(), mustFightIds: firstYearStoryMustFightIds(this._storyStage, this.isReworkSave()) };
    }

    /**
     * 目前擋住換季的劇情關 id（第一年秋＝黃巾、冬＝夜襲），不擋回 null。
     * 六少年全陣亡或被擒、又沒有別人能出戰時也回 null，換季照常，免得卡死。
     */
    public seasonGateStageId(): string | null {
        const { currentYear, currentSeason } = this.gameTime;
        const stageId = firstYearSeasonGateStageId(this.isReworkSave(), currentYear, currentSeason, this._clearedStageIds);
        if (!stageId) return null;
        const { youthIds } = firstYearFlowConfig();
        const options = { ...this._deployOptions(), storyExemptIds: youthIds, mustFightIds: youthIds };
        return this._roster.getAll().some((g) => checkDeployable(g, options).eligible) ? stageId : null;
    }

    /** 第一年冬夜襲還沒打贏（季節牌指引用） */
    public isWinterRaidDue(): boolean {
        return this.seasonGateStageId() === FIRST_YEAR_WINTER_RAID_ID;
    }

    /** 這一場是擋換季的劇情關而且沒打贏：結算不扣任何東西，可以馬上重打 */
    public isFreeRetryStoryLoss(stageId: string | undefined, result: BattleResult): boolean {
        return this.isReworkSave() && (result === 'enemy-win' || result === 'draw')
            && (stageId === FIRST_YEAR_STORY_STAGE_ID || stageId === FIRST_YEAR_WINTER_RAID_ID)
            && !this._clearedStageIds.includes(stageId);
    }

    /**
     * 本場開戰要套的關卡保護（含「輸過加厚城寨」）。敗場不另存：數本季的戰敗日誌；
     * 擋換季的劇情關沒打贏過不了季，所以本季敗場就是這一關的重打次數。
     */
    public stageProtectionFor<P extends { playerFortressHp?: number; playerFortressHpPerLoss?: number; playerFortressHpCap?: number }>(
        stage: { firstYearStory?: boolean; protection?: P } | null | undefined,
    ): P | null {
        const now = seasonJournalTimestamp(this._clock.state);
        const losses = this._journal.entries.filter((e) => e.entryId.startsWith('BATTLE_LOSE-') && e.timestamp === now).length;
        return protectionAfterLosses(firstYearStageProtection(stage, this.isReworkSave()), losses);
    }

    /** 出征資格的宿主端條件：培育中、大廳任務忙碌、占用矩陣擋出征（PROG-2-9482） */
    private _deployOptions(): DeployOptions {
        const occupiedIds = this._roster.getAll().filter((g) => this._assignBlocked(g.id, 'sortie')).map((g) => g.id);
        const abducted = this.openingAbductedId();
        const instructors = this._livingInstructorIds();
        return { nurturingIds: this._nurturingIds(), busyIds: this.hallBusyGeneralIds(), occupiedIds, ...(abducted ? { abductedIds: [abducted] } : {}), ...(instructors.length ? { instructorIds: instructors } : {}) };
    }

    /** 開場故事（?openingStory=1）：還沒救回的那位；只在讀取時判定，名冊資料不動 */
    public openingAbductedId(): string | null {
        if (!openingStoryFlagged() || !this.isReworkSave() || !this._npcPlayerId) return null;
        if (this._clearedStageIds.includes(OPENING_STORY_STAGE_ID) || this._storyMeta.seen[openingSeenId('rescue')]) return null;
        const id = openingHeroineOf(this._npcPlayerId);
        return this._roster.getAll().some((g) => g.id === id) ? id : null;
    }

    /** 開場故事現在該演的一步。城市經驗還沒實作（C 線）：做完邀約的活動就當作小鎮升級 */
    public nextOpeningStoryEvent(): OpeningEvent | null {
        if (!openingStoryFlagged() || !this.isReworkSave() || !this._npcPlayerId) return null;
        const now = seasonJournalTimestamp(this._clock.state);
        const seen = (id: string): boolean => !!this._storyMeta.seen[id];
        return nextOpeningEvent(this._npcPlayerId, {
            seen,
            female: this._roster.getAll().find((g) => g.id === this._leadGeneralId)?.gender === '女',
            activityDone: seen(openingSeenId('activity')),
            ...this._openingTown(seen(openingSeenId('activity'))),
            nextActionDayReached: seen(openingSeenId('nextday')),
            clearedStageIds: this._clearedStageIds,
            // 劇情關沒打贏過不了季：本季的敗場就是這一關
            lostOpeningBattle: !this._clearedStageIds.includes(OPENING_STORY_STAGE_ID)
                && this.seasonGateStageId() === OPENING_STORY_STAGE_ID
                && this._journal.entries.some((e) => e.entryId.startsWith('BATTLE_LOSE-') && e.timestamp === now),
            presentIds: this._roster.getAll().filter((g) => g.status !== 'dead').map((g) => g.id),
        });
    }

    /** 小鎮升級了沒：?cityTribute=1 看根據地的城市規模；沒開城市系統就以做完活動當作升級 */
    private _openingTown(activityDone: boolean): { townUpgraded: boolean; townReady: boolean } {
        if (!cityTributeFlagged()) return { townUpgraded: activityDone, townReady: false };
        const view = this.cityExpView(homeCityId(this.playerHallMapSeat));
        return { townUpgraded: !!view && view.currentTier.id !== 'ruined', townReady: !!view && view.currentTier.id === 'ruined' && view.canUpgrade };
    }

    /** 開場獎勵：根據地還是殘破小鎮才補「升小城所需－目前經驗」；不改 C 線的一般數值 */
    private _grantOpeningTownExp(): void {
        if (!openingFillsTownExp() || !cityTributeFlagged() || this._storyMeta.seen[openingSeenId('bonus')]) return;
        const home = homeCityId(this.playerHallMapSeat);
        const view = this.cityExpView(home);
        if (!view || view.currentTier.id !== 'ruined') return;
        const entry = cityDevEntryOf(this._cityDev, home, this.cityDevFallbackOf(home));
        this.commitCityDev({ ...this._cityDev, [home]: { ...entry, exp: Math.max(entry.exp, view.exp.need) } }, this._cityDevCounters, undefined);
        this._setStorySeen(openingSeenId('bonus'));
    }

    /** 做了一件事（生活練習或換季）：記活動完成，或升級之後的下一個行動日 */
    private _noteOpeningAction(skillId: string | null): void {
        if (!openingStoryFlagged() || !this.isReworkSave() || !this._npcPlayerId) return;
        const seen = (id: string): boolean => !!this._storyMeta.seen[id];
        if (seen(openingSeenId('upgrade'))) this._setStorySeen(openingSeenId('nextday'));
        else if (skillId && seen(openingSeenId('invite')) && openingActivitiesOf(openingHeroineOf(this._npcPlayerId)).includes(skillId)) {
            this._setStorySeen(openingSeenId('activity'), skillId);
            this._grantOpeningTownExp();
        }
    }

    private _setStorySeen(seenId: string, choice: string | null = null): boolean {
        if (this._storyMeta.seen[seenId]) return false;
        this._storyMeta = { ...this._storyMeta, seen: { ...this._storyMeta.seen, [seenId]: { at: Date.now(), count: 1, choice } } };
        return true;
    }

    /** 開場故事的事件做成季事件小卡（沿用現有彈窗）；沒給原文的句子顯示佔位字 */
    private _openingStoryCards(year: number, season: number): SeasonStoryCard[] {
        const event = this.nextOpeningStoryEvent();
        if (!event) return [];
        const nameOf = (id: string): string => this._roster.getAll().find((g) => g.id === id)?.name ?? '';
        const keys = event.lineKeys;
        const zh = keys.map(openingLineZh);
        // 多人說話的步驟才標名字；信不標
        const speakers = event.step === 'upgrade'
            ? keys.map((key) => nameOf(event.companionIds.find((id) => key.startsWith(`story.opening.upgrade.${id}.`)) ?? event.heroineId))
            : [];
        const activity = this._storyMeta.seen[openingSeenId('activity')]?.choice ?? '';
        const last = keys.length - 1;
        return [{
            id: event.seenId, clueId: '', year, season, generalIds: [], generalId: '',
            standInName: nameOf(event.heroineId), titleKey: `story.opening.${event.heroineId}.title`,
            bodyKey: keys[last], bodyZh: zh[last], lineKeys: keys.slice(0, last), lineZh: zh.slice(0, last), speakers,
            vars: openingLineVars(activity),
            ...(event.step === 'invite' ? { goSkillId: openingActivitiesOf(event.heroineId)[0] } : {}),
            ...(event.step === 'ready' ? { goUpgradeCityId: homeCityId(this.playerHallMapSeat) } : {}),
        }];
    }

    public async markOpeningStorySeen(seenId: string): Promise<void> {
        if (this._setStorySeen(seenId) && this._autoSave && this._save) await this.save();
    }

    /** 試用傭兵出戰：deployedIds 內的試用傭兵寫入場數與勝場；結義或到期的傭兵不動，ongoing 不計。 */
    private _recordTrialMercenaryBattles(deployedIds: readonly string[], result: BattleResult): boolean {
        const outcome = outcomeOf(result);
        if (!outcome) return false;
        let changed = false;
        const mercenaries = this._mercenaries.mercenaries.map((m) => {
            if (!deployedIds.includes(m.uid)) return m;
            const next = recordTrialBattle(m, outcome);
            if (next !== m) changed = true;
            return next;
        });
        if (changed) this._mercenaries = { ...this._mercenaries, mercenaries };
        return changed;
    }

    /** 最近一場掉的裝備，玩家還可以改拿第二件；不存檔 */
    private _pendingBattleGear: PendingBattleGear | null = null;

    private _grantBattleGear(result: BattleResult, options: RecordBattleOptions, replay: boolean): BattleGearOffer | undefined {
        if (!options.gearDrop || result !== 'player-win' || !options.battleClaimId || options.offBoard || options.teachingSpirit) return undefined;
        const granted = grantBattleGear(this._inventoryRecords, {
            claimId: options.battleClaimId, saveId: this.clanUuid,
            expansions: this.warehouseExpansions, season: this._clock.state.totalSeasonsElapsed, replay,
        });
        if (!granted) return undefined;
        this._inventoryRecords = granted.records;
        this._pendingBattleGear = granted.pending;
        return { candidates: granted.pending.candidates, overflow: granted.pending.overflow };
    }

    /** 抓到人繳獲、畫面還沒講給玩家聽的裝備；不存檔 */
    private _prisonerGearNotices: PrisonerGearNotice[] = [];

    public consumePrisonerGearNotices(): PrisonerGearNotice[] {
        return this._prisonerGearNotices.splice(0);
    }

    /** 只改記憶體；存檔併入呼叫端那一次 */
    private _grantPrisonerGear(personId: string): void {
        const granted = grantPrisonerGear(this._inventoryRecords, {
            personId, saveId: this.clanUuid, expansions: this.warehouseExpansions,
            season: this._clock.state.totalSeasonsElapsed, releasedIds: this._prison.released.map((p) => p.targetUid),
        });
        if (!granted) return;
        this._inventoryRecords = granted.records;
        this._prisonerGearNotices.push(granted.notice);
    }

    /**
     * 斬首或戰場擊殺敵將掉裝備（?gearBind=1，關著回空）。回傳要顯示的字串，沒掉就空陣列；不存檔，呼叫方帶走。
     * 同一人只掉一次：倉庫（含穿在身上）已有 gear:prisoner:<id> 就不給；那件分解掉之後認不得。
     * nationId、fame、cause 目前不影響掉落，留給呼叫端的接口。
     */
    public grantSlainGeneralGear(r: { generalId: string; nationId: string; season: number; fame: number; cause: 'beheaded' | 'battle' }): string[] {
        const notice = this._rollSlainGear(r.generalId, r.season);
        if (!notice) return [];
        const key = notice.overflow ? 'ui.gear_bind.slain_full' : 'ui.gear_bind.slain_got';
        return [services().i18n.tr(key, GEAR_BIND_TEXT[key], gearDefinitionOf(notice.gearId)?.name ?? notice.gearId)];
    }

    private _rollSlainGear(personId: string, season: number): PrisonerGearNotice | null {
        if (!gearBindOn()) return null;
        // 放走過不算掉過：以前只是抓到，沒拿過東西
        const granted = grantPrisonerGear(this._inventoryRecords, {
            personId, saveId: this.clanUuid, expansions: this.warehouseExpansions, season, releasedIds: [],
        });
        if (!granted) return null;
        this._inventoryRecords = granted.records;
        return { ...granted.notice, slain: true };
    }

    /** 勝仗裡生擒的敵將（單挑擒、力竭被擒）。呼叫端要先過「這一場只結算一次」的判斷 */
    private _grantCapturedEnemyGear(result: BattleResult, options: RecordBattleOptions): void {
        const bound = gearBindOn();
        if ((!bound && !options.prisonerGear) || result !== 'player-win' || !options.battleClaimId || options.offBoard || options.teachingSpirit) return;
        for (const c of options.generalCaptures ?? []) {
            if (c.capturedFaction === Faction.Player || c.tutorial) continue;
            const personId = c.capturedTemplateId ?? c.capturedGeneralId;
            if (!bound) { this._grantPrisonerGear(personId); continue; }
            // 裝備卸不下來：只有單挑斬殺算戰場擊殺；力竭、敗逃被擒不給
            if (c.cause !== 'duel-slain') continue;
            const notice = this._rollSlainGear(personId, this._clock.state.totalSeasonsElapsed);
            if (notice) this._prisonerGearNotices.push(notice);
        }
    }

    /** 二選一改拿第二件：只能換一次；第一件已被動過就不換 */
    public claimBattleGearSecond(): boolean {
        const pending = this._pendingBattleGear;
        this._pendingBattleGear = null;
        const records = pending ? swapBattleGear(this._inventoryRecords, pending) : null;
        if (!records) return false;
        this._inventoryRecords = records;
        if (this._autoSave && this._save) void this.save().catch((error) => console.warn('[GameSession] 改拿裝備後存檔失敗', error));
        return true;
    }

    /**
     * 戰後結算：出戰武將扣精力、記戰績與功勳，給玩家覺醒經驗，再為每位出戰武將擲一次戰場覺醒；
     * 寫回名冊並存檔。名冊裡找不到的 id（例如內建 demo 武將）略過；ongoing 不結算。
     * 覺醒用的是加完經驗後的 discoveryLevel。
     */
    public async recordBattle(
        deployedIds: readonly string[],
        result: BattleResult,
        options: RecordBattleOptions = {},
    ): Promise<BattleRecordResult> {
        // 總開關關著：不壓存檔、不等別的呼叫
        if (!battleResumeEnabled()) {
            const settling = this._recordBattle(deployedIds, result, options);
            this._busy += 1;
            const done = (): void => { this._busy -= 1; };
            void settling.then(done, done);
            return settling;
        }
        // 同一場正在結算中：等它存完再走「已結算」的早退，免得呼叫端提早清掉暫存
        const id = options.battleClaimId;
        if (id && this._settling?.id === id) await this._settling.done.catch(() => undefined);
        const before = this._saveHoldSeq;
        const epoch = this._battleEpoch;
        this._battlesInFlight += 1;
        const running = this._recordBattle(deployedIds, result, options);
        const landed = (): void => { if (epoch === this._battleEpoch) this._battlesInFlight -= 1; };
        void running.then(landed, landed);
        // _recordBattle 在第一個 await 前就決定要不要壓存檔；序號有變＝這次呼叫真的開始結算
        const hold = this._saveHoldSeq;
        if (id && hold !== before) this._settling = { id, done: running };
        try {
            return await running;
        } catch (error) {
            // 結算中途丟例外也要放行，期間別人要存的照存
            await this._closeBattle(false, hold).catch((saveError) => console.warn('[GameSession] 放行後存檔失敗', saveError));
            throw error;
        }
    }

    /** 結算期間壓住的存檔：已結算編號和全部獎懲只能同一次落盤（中途關頁不能只留一半） */
    private _savesHeld = false;
    private _saveWanted = false;
    private _saveHoldTimer: ReturnType<typeof setTimeout> | null = null;
    /** 第幾次壓存檔；放行只認自己那一次，逾時後才回來的舊結算不能解掉下一場的 */
    private _saveHoldSeq = 0;
    private _settling: { id: string; done: Promise<unknown> } | null = null;
    private _battlesInFlight = 0;
    private _battleEpoch = 0;
    /** 有一場結算還沒回來（含寫檔中）：這時不可離開、不可讓玩家帶著「存不了檔」繼續玩 */
    public get battleSettling(): boolean { return this._battlesInFlight > 0; }
    /**
     * 結算超過這麼久（毫秒）就提示「存檔中」。不放行：半套一旦落盤，重開後不是漏獎就是重複入帳；
     * 一直不存，關掉後回到打完前，暫存還在、整場重結一次。
     */
    public battleSaveHoldMs = 5000;
    /** 還沒結算完的戰鬥（值＝「存檔中」提示的計時器）；有任何一場時 save() 不落盤 */
    private _openBattles = new Map<number, ReturnType<typeof setTimeout>>();
    /** 已經寫進存檔的場次編號；和記憶體的 lastBattleClaimId 不同＝結好了但還沒寫成功 */
    private _savedClaimId: string | null = null;

    /** 暫存能不能丟只看這個：寫檔失敗的那一場仍算沒結 */
    public get savedBattleClaimId(): string | null {
        return this._autoSave && this._save ? this._savedClaimId : this._lastBattleClaimId;
    }

    /** 上一場結好了但還沒寫進存檔 */
    public get battleClaimUnsaved(): boolean {
        return battleResumeEnabled() && this.savedBattleClaimId !== this._lastBattleClaimId;
    }

    /** 把結好沒寫成功的那一場補寫進去；仍寫不進去就丟錯 */
    public async flushBattleClaim(): Promise<void> {
        if (!this.battleClaimUnsaved) return;
        await this.save();
        if (this.battleClaimUnsaved) throw new Error('[GameSession] 戰果還沒寫進存檔');
    }

    private _openBattle(): number {
        const hold = ++this._saveHoldSeq;
        this._openBattles.set(hold, setTimeout(() => {
            console.warn('[GameSession] 戰鬥結算超過時限，仍等結算完才存檔');
            try { services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.battle_resume.saving', '正在記下上一場戰果，請稍候…'), duration: 3 }); } catch { /* 提示出不來不影響結算 */ }
        }, this.battleSaveHoldMs));
        return hold;
    }

    private async _closeBattle(needed: boolean, hold: number): Promise<void> {
        clearTimeout(this._openBattles.get(hold));
        this._openBattles.delete(hold);
        await this._releaseSaves(needed, hold);
    }

    private _dropBattles(): void {
        this._pendingBattleGear = null;
        this._unpaidBattleGold = 0;
        this._battleEpoch += 1;
        this._battlesInFlight = 0;
        this._openBattles.forEach((timer) => clearTimeout(timer));
        this._openBattles.clear();
    }

    private _holdSaves(ms: number): number {
        this._dropSaveHold();
        this._savesHeld = true;
        const hold = ++this._saveHoldSeq;
        this._saveHoldTimer = setTimeout(() => {
            console.warn('[GameSession] 壓住存檔超過時限，放行');
            void this._releaseSaves(!!(this._autoSave && this._save), hold)
                .catch((error) => console.warn('[GameSession] 放行後存檔失敗', error));
        }, ms);
        return hold;
    }

    private _dropSaveHold(): void {
        if (this._saveHoldTimer !== null) clearTimeout(this._saveHoldTimer);
        this._saveHoldTimer = null;
        this._savesHeld = false;
    }

    /** 放行自己那次壓住的存檔；needed 或期間有人要存過就存一次（別場正壓著時 save() 會自己記下） */
    private async _releaseSaves(needed: boolean, hold: number): Promise<void> {
        if (hold === this._saveHoldSeq) this._dropSaveHold();
        const wanted = !this._savesHeld && this._openBattles.size === 0 && this._saveWanted;
        if (wanted) this._saveWanted = false;
        if (needed || wanted) await this.save();
    }

    private async _recordBattle(
        deployedIds: readonly string[],
        result: BattleResult,
        options: RecordBattleOptions,
    ): Promise<BattleRecordResult> {
        // 同一場只結算一次：連點、撤退、離場重複進來時不再動任何狀態
        if (options.battleClaimId && aftermathOutcomeOf(result)) {
            if (this._lastBattleClaimId === options.battleClaimId) {
                // 上次寫檔失敗：補寫成功才能回去清暫存
                await this.flushBattleClaim();
                return { roster: this._roster.getAll(), entries: [], skippedIds: [], awakenings: [], captureNotices: [], aftermathLines: [] };
            }
            this._lastBattleClaimId = options.battleClaimId;
        }
        // 親自指揮出征不是關卡：不記通關、不碰關卡規則
        if (options.personalSortie) options = { ...options, stageId: undefined };
        const hold = battleResumeEnabled() ? this._openBattle() : this._saveHoldSeq;
        // 連勝連敗計數（AIS-11）：每場正式戰鬥結算一次
        if (result === 'player-win' || result === 'enemy-win' || result === 'draw') {
            this._aiAdaptiveStreak = nextAiAdaptiveStreak(this._aiAdaptiveStreak, result);
        }
        // 擋換季的劇情關（秋黃巾、冬夜襲）輸了要能馬上重打：兵源糧草、民心、精力都不扣，自家人不被擒、不陣亡、不受戰傷
        const freeRetry = this.isFreeRetryStoryLoss(options.stageId, result);
        // 夜襲不論勝敗，自家人都不被擒、不陣亡
        const spareRaid = freeRetry || (options.stageId === FIRST_YEAR_WINTER_RAID_ID && this.isReworkSave())
            // 天下戰事守城戰：輸了只扣軍糧，不扣民心、自家人不被擒不陣亡
            || !!options.lordWar;
        // 戰後回大廳的台詞（?eventLines=1）：出戰的人依勝敗開口；被擒、單挑陣亡的不說
        noteEventCues(() => {
            const gone = new Set([
                ...(options.generalCaptures ?? []).filter((c) => c.capturedFaction === Faction.Player).map((c) => c.capturedGeneralId),
                ...(options.duelOutcomes ?? []).filter((e) => !spareRaid && e.killed && e.loser === Faction.Player).map((e) => e.loserGeneralId),
            ]);
            const support = options.sortie ? [this._sortieSupport.deputyUid, this._sortieSupport.strategistUid] : [];
            const speakers = [...deployedIds, ...support.filter((id): id is string => !!id)].filter((id) => !gone.has(id));
            const injured = new Set(spareRaid ? [] : speakers.filter((id) => isSevereWarInjury(options.hpRatioAfterBattle?.[id] ?? 1)));
            return battleEventCues(result, speakers, injured);
        });
        // 重打已過的關（年終守城、天下戰事不算）：裝備掉落每季有上限
        const stageReplay = !!options.stageId && !options.defense && !options.lordWar
            && [...this._clearedStageIds, ...this._quickResolve.bossCleared].includes(options.stageId);
        // 勝利才記通關；同一關重複通關不會重複記入
        const clearedBefore = this._clearedStageIds.length;
        const beforeRoster = this._roster.getAll();
        this._settleExtremeTask(result, options.stageId);
        if (result === 'player-win' && options.stageId && !isExtremeStage(options.stageId)) {
            this._clearedStageIds = normalizeClearedStageIds([...this._clearedStageIds, options.stageId]);
        }
        // 天下征鋒 Boss 關不進 clearedStageIds，另記勝利紀錄給極速決戰的「打贏過才可用」判定（PROG-2-9709）
        if (result === 'player-win' && options.stageId && isExtremeStage(options.stageId) && !this._quickResolve.bossCleared.includes(options.stageId)) {
            this._quickResolve = { ...this._quickResolve, bossCleared: [...this._quickResolve.bossCleared, options.stageId] };
        }
        const clearChanged = this._clearedStageIds.length !== clearedBefore;
        if (result === 'player-win' && options.teachingSpirit) this.completeTeachingBattle(options.teachingSpirit);
        const firstClear = result === 'player-win' && !this._firstBattleCleared;
        if (firstClear) this._firstBattleCleared = true;
        if (result === 'player-win') this.reportYear1Goal({ type: 'battle-win' });
        if (result === 'player-win' && options.stageId === FIRST_YEAR_STORY_STAGE_ID) this.reportYear1Goal({ type: 'story-win' });
        if (result === 'player-win' && options.stageId === FIRST_YEAR_RAID_STAGE_ID) this.reportYear1Goal({ type: 'winter-raid' });
        if (result === 'player-win') this.reportTodayThree({ type: 'battle-win' });
        if (result === 'player-win') this.recordBattleWinCityExp(options);
        // 年終守城打完（勝敗平都算）記下年份：不可重打，回到大廳後自動換年（PROG-2-9426）
        const defenseFought = Boolean(options.defense) && (result === 'player-win' || result === 'enemy-win' || result === 'draw');
        // 要在寫入年份之前讀：0＝這個存檔從沒打過（或無人出戰而失守過）年終守城
        const firstYearEndDefense = this._yearEndDefenseYear === 0;
        if (defenseFought) this._yearEndDefenseYear = this._clock.state.currentYear;
        const tallyChanged = this._settleTallyBattleExp(options.deployedTallyIds ?? [], result);
        // 戰功入帳官職經驗（官職系統 E-2，PROG-2-1619 暫定）：正式勝敗以「一般難度軍事任務」計，勝 19、敗 7
        let officerChanged = false;
        if (result === 'player-win' || result === 'enemy-win') {
            const promoted = this.gainOfficerExp({ ...BATTLE_MERIT_OFFICER_TASK, success: result === 'player-win' });
            officerChanged = true;
            if (promoted.length > 0) this._emit(GAME_SESSION_EVENTS.OfficerPromoted, { tiers: promoted });
        }
        if (result === 'player-win' || result === 'enemy-win') {
            this.recordPlayerLog(result === 'player-win' ? 'BATTLE_WIN' : 'BATTLE_LOSE');
            if (result === 'player-win') this._seasonActivity.battlesWon += 1; else this._seasonActivity.battlesLost += 1;
            this._recordEventJournal(result === 'player-win' ? 'BATTLE_WIN' : 'BATTLE_LOSE', this._journalSubjects(deployedIds));
            if (!freeRetry) this._recordMindBattle(deployedIds, result === 'player-win', options);
            if (result === 'enemy-win' && !freeRetry) this._noteLifeEvent(this._journalSubjects(deployedIds).map((x) => x.uid), 'defeat');
            if (result === 'player-win' && !options.defense) this._queueVictoryChat(deployedIds, options);
            if (isFirstBigWinDue(this._lordDeeds, this._leadGeneralId, deployedIds, result)) this._noteLifeEvent([this._leadGeneralId as string], 'bigWin');
        }
        const comradeChanged = this._recordBattleComrades(result, Boolean(options.sortie));
        const mercenaryChanged = this._recordTrialMercenaryBattles(deployedIds, result);
        let settlement = settleBattle(this._roster.getAll(), {
            deployedIds,
            result,
            season: this._clock.state.totalSeasonsElapsed,
            seasonId: pvpSeasonIdOf(this._clock.state.totalSeasonsElapsed),
            performance: options.performance,
            vitalityAfterBattle: options.vitalityAfterBattle,
        });
        if (freeRetry) settlement = withVitalityRestored(settlement, beforeRoster);
        // 新達成的里程碑發獎勵（千人斬等戰法筆記，GEN-13 / PROG-2-0817）；每個里程碑只在首次達成時發
                if (settlement.entries.length > 0) {
            const battleId = `B${++this._battleSerial}`;
            const battleDate = `${this.gameTime.currentYear}Q${this.gameTime.currentSeason}`;
            this._lastBattleSnapshots = settlement.entries.map((entry) =>
                buildBattleSnapshot(battleId, entry.generalId, entry.performance ?? EMPTY_PERFORMANCE, entry.outcome === 'win', battleDate));
        }
        // 風雲榜戰鬥記帳（PROG-2-9601）：手動、極速決戰（offBoard）、委託代打都經過這裡，口徑一致
        for (const entry of settlement.entries) {
            AnnualRankingHook.recordBattle({
                generalId: entry.generalId,
                kills: entry.performance?.kills ?? 0,
                enemyPower: this._enemyPowerOf(options.encounterEnemyGeneralId),
                battleMode: options.offBoard ? 'speed' : 'manual',
            });
        }
        await this._claimMilestoneNotes(settlement.entries);
        const quickResolveWrits = await this._claimQuickResolveWrits(result, options);
        // 第一次完成戰鬥（勝負平皆算）送連線券 5 張，與開局錢包湊成一次十連（PROG-2-12389）
        const firstBattleTickets = result === 'player-win' || result === 'enemy-win' || result === 'draw' ? await this._claimFirstBattleTickets() : 0;
        if (settlement.entries.length === 0) {
            // 主將不在名冊（或是試用傭兵）時，副將扣掉的精力仍要寫回
            const supportSpent = Object.keys(options.vitalityAfterBattle ?? {}).some((id) => !deployedIds.includes(id));
            if (supportSpent) this._roster.replaceAll(settlement.roster);
            if (firstClear) this._emit(GAME_SESSION_EVENTS.FirstBattleCleared, undefined);
            // 沒有可結算的出戰武將（名冊裡找不到主將）時，戰損與戰後獎懲仍要入帳（PROG-2-9149）
            const early = this._applySortieCost(result, options, freeRetry);
            const earlyLordDefense = this._settleLordDefense(options.lordWar, result, early.lostTroopsApplied);
            const earlySortie = this._settlePersonalSortie(options.personalSortie, result);
            const earlyAftermath = early.outcomeKind && !options.teachingSpirit ? this._applyBattleAftermath(early.outcomeKind, early.lostTroopsApplied, options.defense, early.sortieLoss, options.victoryGrant, spareRaid, earlySortie?.gold ?? 0, firstYearEndDefense) : undefined;
            const earlyGearOffer = this._grantBattleGear(result, options, stageReplay);
            this._grantCapturedEnemyGear(result, options);
            this._takeBattleSlainMounts(result, options);
            // 全部入帳完才存一次：已結算編號不能比戰損與獎懲先落盤
            await this._closeBattle(!!((supportSpent || firstBattleTickets > 0 || clearChanged || firstClear || defenseFought || tallyChanged || comradeChanged || mercenaryChanged || officerChanged || earlySortie || earlyAftermath || early.sortieCost || options.battleClaimId) && this._autoSave && this._save), hold);
            return { ...settlement, awakenings: [], captureNotices: [], aftermath: earlyAftermath, aftermathLines: earlyAftermath ? formatAftermathLines(earlyAftermath) : [], ...(earlyLordDefense ? { lordDefense: earlyLordDefense } : {}), ...(earlySortie ? { personalSortie: earlySortie } : {}), ...(firstBattleTickets > 0 ? { firstBattleTickets } : {}), ...(quickResolveWrits > 0 ? { quickResolveWrits } : {}), ...(early.sortieCost ? { military: this.military } : {}), ...(early.sortieLossApplied ? { sortieLossApplied: early.sortieLossApplied } : {}), ...(earlyGearOffer ? { gearOffer: earlyGearOffer } : {}) };
        }
        // 戰損一律回扣城市兵源（領地治理系統 2026-04-26 裁定第 2 點）：戰場有出征帳本用帳本，極速決戰用常數表推估
        const { outcomeKind, sortieCost, lostTroopsApplied, sortieLoss, sortieLossApplied } = this._applySortieCost(result, options, freeRetry);

        const lordDefense = this._settleLordDefense(options.lordWar, result, lostTroopsApplied);
        const personalSortie = this._settlePersonalSortie(options.personalSortie, result);

        // 戰場撿拾戰後入帳（關卡設計 §I-2，PROG-2-1571）：補給轉糧草、其餘轉背包材料，戰敗不入帳
        if (options.stageSalvage) {
            const beforeSalvage = this._inventory;
            const salvage = settleStageSalvage(options.stageSalvage, result !== 'enemy-win',
                this._military.food, this._military.foodCap, this._inventory);
            this._military = { ...this._military, food: salvage.food };
            this._setInventory(salvage.inventory);
            this._recordGain(beforeSalvage, 'TASK');
        }

        // 戰後獎懲（PROG-2-9149）：糧草、黃金、戰利品入帳，失敗扣民心；教學戰不結算
        const aftermath = outcomeKind && !options.teachingSpirit ? this._applyBattleAftermath(outcomeKind, lostTroopsApplied, options.defense, sortieLoss, options.victoryGrant, spareRaid, personalSortie?.gold ?? 0, firstYearEndDefense) : undefined;

        const source = battleExpSource(result);
        const discovery = source ? this._applyDiscoveryExp(source) : undefined;
        const special = new Set(options.specialActionIds ?? []);
        const dictionary = this._factorDictionary;
        const factorTags = dictionary ? (factorId: string) => dictionary.get(factorId)?.defaultTags : undefined;
        const awakenings: FactorAwakenedEvent[] = [];
        let roster = settlement.roster;
        // 里程碑隱藏因子（REC-06 / PROG-2-0711）：新達成的不敗／鐵壁／殺意，把白、紅因子寫進武將基因
        roster = roster.map((g) => {
            const entry = settlement.entries.find((e) => e.generalId === g.id);
            return entry ? awakenHiddenFactors(g, entry.newMilestones) : g;
        });
        // 第一次年終守城沒打贏（總PM 12/29 裁決，不管落在第幾年）：主將不扣押、不斬首、不被招降，壽命上限不扣；民心、軍糧等其餘懲罰照舊。
        // 人口另照下方 _applyDefenseDefeatEconomy 的年份判斷。
        const spareOwnLead = spareRaid || (!!options.defense && result !== 'player-win' && firstYearEndDefense);
        // 戰傷減損（武將壽命系統 §E-1，PROG-2-1570）：重傷的出陣武將壽命上限扣 1 年
        const hpRatios = spareOwnLead ? undefined : options.hpRatioAfterBattle;
        if (hpRatios) {
            roster = roster.map((g) => (g.id in hpRatios ? applyWarInjury(g, hpRatios[g.id]) : g));
        }
        // 武將名聲與將階（官職系統覆寫裁定，PROG-2-1898 暫定）：出陣武將勝 +15、敗 +5，達門檻自動升階
        const rankPromotions: GeneralRankPromotedPayload[] = [];
        // 斬敵將名聲（勝利結算畫面列出的 +20）只從入帳單來；戰中名聲 inBattleFame 日後若接進來，要扣掉斬將那一筆
        const fameGain = battleFameGain(result) + (result === 'player-win' ? options.victoryGrant?.slainFame ?? 0 : 0);
        if (fameGain > 0) {
            roster = roster.map((g) => {
                if (!settlement.entries.some((e) => e.generalId === g.id)) return g;
                const gained = gainGeneralFame(g, fameGain);
                gained.promotedRanks.forEach((rank) => rankPromotions.push({ generalId: g.id, rank }));
                return gained.general;
            });
        }
        // 出戰武將經驗（PROG-2-9149）：名冊的經驗只有生平功業 EP，依常數表把戰後武將經驗折成 EP
        const epBonus = aftermath?.epPerGeneral ?? 0;
        if (epBonus > 0) {
            roster = roster.map((g) => (settlement.entries.some((e) => e.generalId === g.id) ? withCareerEp(g, epBonus).general : g));
        }
        for (const entry of settlement.entries) {
            // Q52：單場戰鬥最多覺醒 1 個因子（PROG-2-1991）；額度用完後不再擲，也不消耗亂數
            if (!checkAwakeningQuota(awakenings.length)) break;
            const index = roster.findIndex((g) => g.id === entry.generalId);
            const actions = options.specialActions?.[entry.generalId] ?? [];
            const rolled = rollBattleAwakening(roster[index], {
                discoveryLevel: this._discoveryLevel,
                specialAction: special.has(entry.generalId) || actions.length > 0,
                actionTags: specialActionFactorTags(actions),
                factorTags,
                random: this._random,
            });
            if (rolled?.ok) {
                roster = roster.map((g, i) => (i === index ? rolled.general : g));
                awakenings.push(rolled.event);
            }
        }

        // 單挑戰果（doc_spec_0314 §4，PROG-2-9132）：勝方名聲 +15；被斬的己方主將標陣亡，由下方 _settleDeaths 產虎符與英靈卡
        // 單挑被斬若有對應的主將被擒紀錄（PROG-2-9140），改走君主處置，只有斬首才陣亡；沒有紀錄時維持舊行為
        const captureHandledIds = new Set((options.generalCaptures ?? [])
            .filter((c) => c.capturedFaction === Faction.Player && c.cause === 'duel-slain')
            .map((c) => c.capturedGeneralId));
        const duelEvents = (options.duelOutcomes ?? []).map((e) => (spareRaid && e.loser === Faction.Player ? { ...e, killed: false } : e));
        const duelPlan = planDuelAftermath(duelEvents, new Set(roster.map((g) => g.id)), captureHandledIds);
        const duelFame = Object.fromEntries(duelPlan.fame.map(({ generalId, gain }) => [generalId, gain]));
        const duel = applyDuelAftermath(roster, duelPlan);
        roster = duel.roster;
        duel.promotions.forEach(({ generalId, rank }) => {
            rankPromotions.push({ generalId, rank });
            this._noteLordBond(generalId, { kind: 'promoted', target: `rank-${rank}` });
        });
        this._tallyNotices.push(...duel.fameNotices);
        for (const dead of duel.fallen) {
            this._tallyNotices.push(duelFallenSpec(dead.name ?? dead.id));
            this._recordEpitaph(dead, 'battle');
        }
        const captured = this._applyGeneralCaptures(roster, options, spareOwnLead);
        roster = captured.roster;

        const record: BattleRecordResult = { ...settlement, roster, discovery, awakenings, captureNotices: captured.notices, aftermath, aftermathLines: aftermath ? formatAftermathLines(aftermath) : [], ...(lordDefense ? { lordDefense } : {}), ...(personalSortie ? { personalSortie } : {}), ...(firstBattleTickets > 0 ? { firstBattleTickets } : {}), ...(quickResolveWrits > 0 ? { quickResolveWrits } : {}), ...(duelPlan.fame.length > 0 ? { duelFame } : {}), ...(sortieCost ? { military: this.military } : {}), ...(sortieLossApplied ? { sortieLossApplied } : {}) };
        this._roster.replaceAll(roster);
        this._clearLeadIfGone();
        this._vacateGonePosts();
        this._settleDeaths(beforeRoster, roster, this._clock.state.totalSeasonsElapsed, lifeKillersOfBattle(options.duelOutcomes ?? [], captured.outcomes));
        this._noteLifeEnemyDeaths(roster, lifeEnemyDeathsOfBattle(options.duelOutcomes ?? []));
        // 裝備卸不下來：戰場上死掉的人，裝備當場回倉庫（關著時照舊等換季才回）
        if (gearBindOn()) this._releaseGearOfInactiveGenerals();
        await this._archiveBattleDeaths(beforeRoster, roster);
        const gearOffer = this._grantBattleGear(result, options, stageReplay);
        if (gearOffer) record.gearOffer = gearOffer;
        this._grantCapturedEnemyGear(result, options);
        this._takeBattleSlainMounts(result, options);
        for (const { generalId, rank } of rankPromotions) this._grantMeritMount(generalId, rank);
        await this._closeBattle(!!(this._autoSave && this._save), hold);
        this._emit(GAME_SESSION_EVENTS.BattleSettled, record);
        if (firstClear) this._emit(GAME_SESSION_EVENTS.FirstBattleCleared, undefined);
        if (discovery) this._emitDiscoveryGain(discovery);
        for (const event of awakenings) {
            this._emit(GAME_SESSION_EVENTS.FactorAwakened, event);
        }
        rankPromotions.forEach((payload) => {
            this._seasonActivity.rankUps.push({ name: this._rosterRead().find((g) => g.id === payload.generalId)?.name ?? payload.generalId, rank: payload.rank });
            this._emit(GAME_SESSION_EVENTS.GeneralRankPromoted, payload);
        });
        return record;
    }

    /** 戰損回扣城市兵源（極速決戰用常數表推估）；地窖保護只在戰敗時生效。回傳本次實際扣掉的兵數 */
    private _applySortieCost(result: BattleResult, options: RecordBattleOptions, free = false): { outcomeKind: ReturnType<typeof aftermathOutcomeOf>; sortieCost: Pick<SortieSummary, 'lostTroops' | 'foodSpent'> | null; lostTroopsApplied: number; sortieLoss: { reduced: number; woundedSent: number } | null; sortieLossApplied?: { wounded: number; killed: number } } {
        const outcomeKind = aftermathOutcomeOf(result);
        const rawCost = free ? null : options.sortie ?? (options.offBoard && outcomeKind ? quickSortieCost(outcomeKind, this._military.cityTroops) : null);
        // 新手保護（PROG-2-9717）：第 1 年敗戰才套損兵上限（陣亡＋傷兵）＝戰前城市兵源 30%；傷兵送營 60% 全年度適用
        const protection = rawCost && outcomeKind
            ? applyNoviceLossProtection(Math.min(this._military.cityTroops, Math.max(0, Math.floor(rawCost.lostTroops))), this._military.cityTroops, this._clock.state.currentYear, outcomeKind)
            : null;
        const sortieCost = rawCost && protection?.applies ? { ...rawCost, lostTroops: protection.lostTroops } : rawCost;
        const lostTroopsApplied = sortieCost ? Math.min(this._military.cityTroops, Math.max(0, Math.floor(sortieCost.lostTroops))) : 0;
        let sortieLoss: { reduced: number; woundedSent: number } | null = null;
        if (sortieCost) {
            const foodBefore = this._military.food;
            this._military = applySortieResult(this._military, sortieCost);
            const woundedSent = splitLostTroops(lostTroopsApplied).wounded;
            if (woundedSent > 0) this._military = { ...this._military, woundedCamp: (this._military.woundedCamp ?? 0) + woundedSent };
            sortieLoss = { reduced: protection?.applies ? protection.reduced : 0, woundedSent };
            // 地窖保護（ECO-06，PROG-2-1341）：戰敗時糧草不扣到 min(戰前, 保底) 以下
            this._lastCellarProtectedFood = 0;
            if (result === 'enemy-win' && CELLAR_PROTECTION.triggerAfterFailedDefense) {
                const kept = protectedAfterLoss(foodBefore, this._military.food, CELLAR_PROTECTION.foodFloor);
                this._military = { ...this._military, food: kept.after };
                this._lastCellarProtectedFood = kept.saved;
            }
        }
        // 實際入帳：傷兵＝送入傷兵營人數，陣亡＝其餘（PROG-2-11831，供結算明細顯示，不重算）
        const sortieLossApplied = sortieLoss ? { wounded: sortieLoss.woundedSent, killed: Math.max(0, lostTroopsApplied - sortieLoss.woundedSent) } : undefined;
        return { outcomeKind, sortieCost, lostTroopsApplied, sortieLoss, ...(sortieLossApplied ? { sortieLossApplied } : {}) };
    }

    /**
     * 戰後獎懲入帳（PROG-2-9149）：糧草（不超過軍備上限）、黃金（走錢包、不超過太守府等級上限）、
     * 戰利品進背包、失敗扣民心；回傳帳本給結算畫面。錢包尚未綁定（沒進過大廳）時黃金不入帳也不提示。
     */
    private _applyBattleAftermath(outcome: 'win' | 'draw' | 'loss', lostTroops: number, defense?: RecordBattleOptions['defense'], sortieLoss?: { reduced: number; woundedSent: number } | null, victoryGrant?: VictoryGrant | null, keepMorale = false, sortieGold = 0, firstYearEndDefense = false): BattleAftermathLedger {
        const wallet = this._missionWallet;
        const ledger = planBattleAftermath(outcome, {
            food: this._military.food,
            foodCap: this._military.foodCap,
            // 上限只套在府庫黃金（12/17 裁決）：不拿轉蛋錢包餘額算剩餘空間；府庫未建立時當 0
            gold: this.treasuryGold ?? 0,
            goldCap: goldCapOfLevel(this._territoryLevel),
            random: this._random,
            victory: victoryGrant ?? undefined,
        });
        // 錢包沒綁好：黃金先記著（不提示），綁上後補發
        if (!wallet) { this._unpaidBattleGold += ledger.gold + sortieGold; ledger.gold = 0; ledger.goldTruncated = 0; }
        ledger.lostTroops = lostTroops;
        if (keepMorale && ledger.morale < 0) ledger.morale = 0;
        if (sortieLoss && sortieLoss.reduced > 0) ledger.noviceProtectionReduced = sortieLoss.reduced;
        if (sortieLoss && sortieLoss.woundedSent > 0) {
            ledger.woundedSent = sortieLoss.woundedSent;
            ledger.woundedRecoveryPercent = Math.round(troopLossRules().recoveryRatio * 100);
        }
        if (ledger.food > 0) this._military = { ...this._military, food: this._military.food + ledger.food };
        if (ledger.gold > 0 || (wallet && sortieGold > 0)) wallet?.grant(ledger.gold + sortieGold);
        // 守城戰（PROG-2-9425）：失敗改走守城戰敗（民心 −3，全滅再扣人口），不疊一般戰敗民心；勝利另加民心
        const defenseOutcome = defense ? defenseOutcomeOf(outcome === 'win' ? 'player-win' : outcome === 'loss' ? 'enemy-win' : 'draw', defense.playerGeneralsDown) : null;
        if (defenseOutcome === 'defeat' || defenseOutcome === 'rout') {
            const before = this._cityEconomy;
            // 第一次年終守城（不分年份）與首年守城即使大敗也只扣民心，不扣人口；第二次起照扣
            this._applyDefenseDefeatEconomy(defenseOutcome === 'rout' && !firstYearEndDefense && this._clock.state.currentYear !== 1 ? 'rout' : 'defeat', defense ?? undefined);
            ledger.morale = this._cityEconomy.morale - before.morale;
            ledger.populationLost = before.population - this._cityEconomy.population;
        } else {
            if (defenseOutcome === 'victory') ledger.morale += Math.max(0, Math.floor(defense?.moraleOnVictory ?? 0));
            if (ledger.morale !== 0) {
                const before = this._cityEconomy.morale;
                this._cityEconomy = { ...this._cityEconomy, morale: clampMorale(before + ledger.morale) };
                if (defenseOutcome === 'victory') ledger.morale = this._cityEconomy.morale - before;
            }
        }
        // 年報要列出今年守城結果（PROG-2-9431）
        if (defenseOutcome) this._yearEndDefenseResult = { year: this._clock.state.currentYear, outcome: defenseOutcome, moraleDelta: ledger.morale, populationLost: ledger.populationLost ?? 0 };
        if (ledger.loot.length > 0) {
            const beforeLoot = this._inventory;
            for (const drop of ledger.loot) this._setInventory(addItem(this._inventory, drop.itemId, drop.quantity));
            this._recordGain(beforeLoot, 'DROP');
        }
        return ledger;
    }

    /**
     * 我方主將被擒的戰場外處置（PROG-2-9140，doc_spec_0021 §L）：依擒獲方君主的性格表擲斬首 → 投降 → 釋放／關押。
     * 斬首＝標陣亡（之後走 _settleDeaths 的虎符與英靈卡）並寫戰歿遺書進信箱；投降＝從名冊移除、虎符跟著走；
     * 關押＝寫 captivity、卸下內政指派；釋放＝只出提示。無君主、教學戰、試用傭兵整筆忽略。
     * 只回傳新名冊與提示列，存檔由呼叫端（recordBattle）負責。
     */
    private _applyGeneralCaptures(roster: GeneralConfig[], options: RecordBattleOptions, spareOwnLead = false): { roster: GeneralConfig[]; notices: TallyLine[]; outcomes: CaptureOutcome[] } {
        const records = options.generalCaptures ?? [];
        if (records.length === 0) return { roster, notices: [], outcomes: [] };
        const season = this._clock.state.totalSeasonsElapsed;
        const exempt = new Set<string>(this._mercenaries.mercenaries.map((m) => m.uid));
        for (const g of roster) if ((g as GeneralConfig & { isMercenary?: boolean }).isMercenary) exempt.add(g.id);
        const outcomes = planGeneralCaptures({
            records,
            roster: roster.map((g) => ({ ...g, loyalty: g.loyaltyState?.value })),
            nations: this._rivals.nations,
            random: this._random,
            encounterEnemyGeneralId: options.encounterEnemyGeneralId,
            sortieNationId: options.personalSortie?.nationId,
            lordStatsOf: (leaderId) => this._lordStatsOf(leaderId),
            lordNameOf: (leaderId) => this._generalTemplates.find((g) => g.id === leaderId)?.name,
            exemptIds: exempt,
        });
        const ownCapturedIds = new Set(records.filter((r) => r.capturedFaction === Faction.Player).map((r) => r.capturedGeneralId));
        const notices: TallyLine[] = [];
        let next = roster;
        // 照樣擲完處置的骰再改判獲釋，亂數順序與其他年份相同
        const applied = spareOwnLead
            ? outcomes.map((o) => (ownCapturedIds.has(o.generalId) ? { ...o, verdict: 'released' as const } : o))
            : outcomes;
        for (const outcome of applied) {
            notices.push(captureNoticeSpec(outcome.verdict, outcome.generalName, outcome.captorName));
            if (ownCapturedIds.has(outcome.generalId)) this._noteLifeEvent([outcome.generalId], 'captured');
            if (outcome.verdict === 'beheaded') {
                next = next.map((g) => (g.id === outcome.generalId ? { ...g, status: GENERAL_STATUS_DEAD } : g));
                this._farewellLetters = appendFarewellLetter(this._farewellLetters, createEpitaphLetter({
                    generalId: outcome.generalId, generalName: outcome.generalName, season, body: epitaphTextOf('BattleDeath', this.roster.find((r) => r.id === outcome.generalId)),
                }));
            } else if (outcome.verdict === 'surrendered') {
                next = next.filter((g) => g.id !== outcome.generalId);
                const taken = takeTalliesWithDefector(this._tallyHoldings, outcome.generalId);
                if (taken.taken.length > 0) {
                    this._tallyHoldings = taken.state;
                    const cards = { ...this._tallyCards };
                    for (const uid of taken.taken) delete cards[uid];
                    this._tallyCards = cards;
                    this._syncInventoryRecords();
                }
                this._governance = this._governance.filter((a) => a.generalUid !== outcome.generalId);
                if (this._magistrateUid === outcome.generalId) this._magistrateUid = null;
            } else if (outcome.verdict === 'imprisoned') {
                next = next.map((g) => (g.id === outcome.generalId ? { ...g, captivity: { nationId: outcome.nationId, sinceSeason: season } } : g));
                this._governance = this._governance.filter((a) => a.generalUid !== outcome.generalId);
                if (this._magistrateUid === outcome.generalId) this._magistrateUid = null;
            }
        }
        return { roster: next, notices, outcomes: applied };
    }

    /** 敵君主的魅力與運氣（勸降公式鏡射用）；沒注入武將配置時回傳 null，由 GeneralCaptivity 用保守值 */
    private _lordStatsOf(leaderId: string): { cha?: number; luk?: number } | null {
        const lord = this._generalTemplates.find((g) => g.id === leaderId);
        if (!lord) return null;
        return { cha: lord.cha ?? lord.stats?.cha, luk: lord.luk ?? lord.stats?.luk };
    }

    /** 被囚武將的資訊（給畫面與索要用）；沒被囚回傳 null */
    public captivityInfoOf(generalId: string): { nationId: string; nationName: string; sinceSeason: number; seasonsLeft: number; relation: number; canRansom: boolean } | null {
        const general = this._roster.getAll().find((g) => g.id === generalId);
        if (!general?.captivity) return null;
        const { nationId, sinceSeason } = general.captivity;
        const relation = this._rivals.nations.find((n) => n.id === nationId)?.relation ?? 0;
        const served = this._clock.state.totalSeasonsElapsed - sinceSeason;
        return {
            nationId, nationName: nationDef(nationId)?.name ?? nationId, sinceSeason,
            seasonsLeft: Math.max(0, CAPTIVITY_SEASONS - served), relation, canRansom: canRansomCaptive(relation),
        };
    }

    /**
     * 向關押國「索要」被囚武將（PROG-2-9140）：與該國邦交 >= 60 才可，成功立刻釋放、沒有其他處罰。
     * 目前只有公開方法，還沒有畫面入口。
     */
    public async ransomCaptive(generalId: string): Promise<{ ok: true; notice: TallyLine } | { ok: false; reason: 'not-captive' | 'relation-too-low' }> {
        const info = this.captivityInfoOf(generalId);
        if (!info) return { ok: false, reason: 'not-captive' };
        if (!info.canRansom) return { ok: false, reason: 'relation-too-low' };
        const general = this._roster.getAll().find((g) => g.id === generalId)!;
        this._freeCaptive(generalId);
        if (this._autoSave && this._save) await this.save();
        return { ok: true, notice: captiveFreedSpec(general.name ?? generalId, info.nationName, true) };
    }

    private _freeCaptive(generalId: string): void {
        this._roster.replaceAll(this._roster.getAll().map((g) => {
            if (g.id !== generalId) return g;
            const { captivity: _gone, ...rest } = g;
            return rest as GeneralConfig;
        }));
    }

    /** 換季結算：關滿 4 季的被囚武將自動釋放，提示進虎符提示佇列（大廳換季時顯示） */
    private _releaseServedCaptives(season: number): void {
        for (const general of this._roster.getAll()) {
            if (!general.captivity || !isCaptivityServed(general.captivity, season)) continue;
            const nationName = nationDef(general.captivity.nationId)?.name ?? general.captivity.nationId;
            this._freeCaptive(general.id);
            this._tallyNotices.push(captiveFreedSpec(general.name ?? general.id, nationName, false));
        }
    }

    /** 名聲入帳並依門檻升將階（PROG-2-1898），回傳實際加的量；不在名冊或沒有名聲時不動。存檔由呼叫端負責。 */
    private _awardGeneralFame(generalId: string, gain: number): number {
        if (gain <= 0) return 0;
        const all = this._roster.getAll();
        const general = all.find((g) => g.id === generalId);
        if (!general) return 0;
        const gained = gainGeneralFame(general, gain);
        this._roster.replaceAll(all.map((g) => (g.id === generalId ? gained.general : g)));
        for (const rank of gained.promotedRanks) {
            this._grantMeritMount(generalId, rank);
            this._emit(GAME_SESSION_EVENTS.GeneralRankPromoted, { generalId, rank });
        }
        return (gained.general.generalFame ?? 0) - Math.max(0, Math.floor(general.generalFame ?? 0));
    }

    /** 扣名聲，最低到 0，已升的將階不收回（PROG-2-12393）；回傳實際扣掉的量 */
    private _deductGeneralFame(generalId: string, loss: number): number {
        const all = this._roster.getAll();
        const general = all.find((g) => g.id === generalId);
        if (!general) return 0;
        const { general: next, lost } = loseGeneralFame(general, loss);
        if (lost > 0) this._roster.replaceAll(all.map((g) => (g.id === generalId ? next : g)));
        return lost;
    }

    /**
     * 共鬥（戰後）：本場有使用出征編制（options.sortie）時，出征主將與參謀官／後勤官各記一筆戰友（battle-comrade）。
     * 不等多武將出戰；未出征或 ongoing 不記。回傳是否新增了任何關係（呼叫端負責存檔）。
     */
    private _recordBattleComrades(result: BattleResult, usedSortie: boolean): boolean {
        // 劇情關非武力型掛著主將時，實際上場的是代為帶隊者
        const saved = this._leadGeneralId;
        const commander = saved && this.isNonMartialStoryLead(saved) ? this.resolveLeadGeneralId(saved) : saved;
        if (!usedSortie || !commander || result === 'ongoing') return false;
        const support = this.getSortieSupportSummary(commander);
        const pairs = battleComradePairs(commander, [support.strategist?.id ?? null, support.deputy?.id ?? null]);
        const season = this._clock.state.totalSeasonsElapsed;
        let changed = false;
        for (const [a, b] of pairs) {
            const recorded = this.dynamicRelations.record('battle-comrade', a, b, season);
            if (recorded.ok && recorded.created) changed = true;
        }
        return changed;
    }

    /** 點數（溢出轉化積分）唯讀值 */
    public get scorePoints(): number {
        return this._scorePoints;
    }

    /** 自動培育券數唯讀值（NUR-14） */
    public get autoNurtureTickets(): number {
        return this._autoNurtureTickets;
    }

    /** 第一次打贏戰鬥後為 true，之後不會再變回 false */
    /** 最近一次打完年終守城的年份；沒打過為 0（PROG-2-9426） */
    public get yearEndDefenseYear(): number {
        return this._yearEndDefenseYear;
    }

    public get firstBattleCleared(): boolean {
        return this._firstBattleCleared;
    }

    /** 第四幕紅顏該不該彈：首戰已通過且還沒展示過 */
    public get shouldShowOpeningRedFace(): boolean {
        return this._firstBattleCleared && !this._openingRedFaceShown;
    }

    /** 教官引導是否已結束 */
    public get mentorGuideDone(): boolean {
        return this._mentorGuideDone;
    }

    /** 年終頒獎典禮是否已看過（有看過才允許跳過） */
    public get yearEndCeremonySeen(): boolean {
        return this._yearEndCeremonySeen;
    }

    /**
     * 年終典禮的榜單原料（PROG-2-10050）：年收入＝本年家族銀兩入帳合計、聲望＝clanPrestige、
     * 子嗣＝家族名冊的親生／義子／家臣子嗣、配偶＝目前在本家的配偶、學府＝近 4 季結業子嗣的最高評級分。
     * 子嗣互動次數目前沒有資料來源，固定回 0（撒嬌獎暫不會觸發，待互動系統記錄後接上）。
     */
    public yearEndScoreInputs(): { scoreInput: YearEndScoreInput; context: CeremonyContext } {
        const totalSeasons = this._clock.state.totalSeasonsElapsed;
        const grades = this._roster.getAll().flatMap((g) => {
            const rating = (g as { graduationRating?: string }).graduationRating;
            const at = (g as { graduatedSeason?: number }).graduatedSeason;
            return rating && typeof at === 'number' && at > totalSeasons - 4 && at <= totalSeasons ? [rating] : [];
        });
        const members = this._family.members();
        return {
            scoreInput: {
                annualIncome: this._yearSilverIncome,
                prestige: this._clanPrestige,
                childCount: members.filter((m) => m.kind !== 'spouse').length,
                spouseCount: members.filter((m) => m.kind === 'spouse').length,
                academyScore: academyScoreOfGrades(grades),
            },
            context: { lastYearScore: this._lastCeremonyScore?.score ?? null, childInteractions: 0 },
        };
    }

    /** 典禮結算完成：記下本年分數（明年黑馬獎的比較基準）並讓年收入歸零重算；同一年重複呼叫只留第一次 */
    public async recordYearEndCeremonyScore(year: number, score: number): Promise<void> {
        if (this._lastCeremonyScore && this._lastCeremonyScore.year >= year) return;
        this._lastCeremonyScore = { year, score: Math.max(0, Math.round(score)) };
        this._yearSilverIncome = 0;
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 重開遊戲後能不能安全重送這一年的歲末賞賜：發放紀錄只留最近 REWARD_GRANT_LIMIT 筆，
     * 滿了之後「沒有鍵」不代表沒發過（重送會多發），所以只在紀錄沒滿時重送。
     */
    public canResendYearEndReward(year: number): boolean {
        const grants = this._rewardMeta.grants;
        return grants.length < REWARD_GRANT_LIMIT && !grants.some((g) => g.key === yearEndGrantKey(year, 'rank'));
    }

    public get lastCeremonyRecord(): LastCeremonyScore | null {
        return this._lastCeremonyScore ? { ...this._lastCeremonyScore } : null;
    }

    /** 已記過典禮分數的最後一年；沒有回 0（讀回舊檔後不補開還沒發生的典禮） */
    public get lastCeremonyYear(): number {
        return this._lastCeremonyScore?.year ?? 0;
    }

    /** 典禮賞賜入帳的銀兩不算明年的「年收入」：從本年計數扣回，避免獎金反過來墊高下年分數 */
    public excludeFromYearSilverIncome(amount: number): void {
        if (Number.isFinite(amount) && amount > 0) this._yearSilverIncome = Math.max(0, this._yearSilverIncome - amount);
    }

    /** 年終頒獎典禮播完：記下並存檔，下次起可跳過 */
    public async markYearEndCeremonySeen(): Promise<void> {
        if (this._yearEndCeremonySeen) return;
        this._yearEndCeremonySeen = true;
        if (this._autoSave && this._save) {
            await this.save();
        }
    }

    /**
     * 典禮播完後把風雲榜帳本換到下一年（PROG-2-10685）：典禮讀的是當年資料，所以要等播完才歸零。
     * 以帳本自己的年份當守門：已經換過（帳本年份 > 典禮年）就不再動，重複進典禮不會清兩次；換了就存檔。
     * keepProgress 只給「舊檔補做上一年典禮」用（待總PM 點頭）：本年已有戰功或治理進帳時不清帳本，只換年份（寧可多算）。
     */
    public async settleAnnualRankingYear(year: number, keepProgress = false): Promise<void> {
        const manager = AnnualRankingManager.getInstance();
        if (manager.ledger.currentYear > year) return;
        if (keepProgress && this._hasLedgerProgressThisYear()) manager.ledger.carryToYear(year + 1);
        else manager.resetForNewYear(year + 1);
        if (this._autoSave && this._save) await this.save();
    }

    /**
     * 帳本本身不分年份，改看有季別的紀錄：帳上武將本年出戰過（battleRecord.lastBattleSeason），
     * 或本年做過、且已換季入帳的內政有帳上的指派武將。
     */
    private _hasLedgerProgressThisYear(): boolean {
        const { totalSeasonsElapsed, currentSeason } = this._clock.state;
        const yearStart = totalSeasonsElapsed - (currentSeason - 1);
        const ledger = AnnualRankingManager.getInstance().ledger;
        const fought = this._roster.getAll().some((g) =>
            ((g as { battleRecord?: BattleRecordLike & { lastBattleSeason?: number } }).battleRecord?.lastBattleSeason ?? -1) >= yearStart
            && ledger.getMetric(g.id, 'kills.battleCount') > 0);
        const { lastSeason, lastTask } = this._domesticLog;
        return fought || (lastSeason !== null && lastSeason >= yearStart && lastSeason < totalSeasonsElapsed
            && this._governance.some((a) => a.task === lastTask && ledger.getMetric(a.generalUid, 'gov.totalOutput') > 0));
    }

    /** 培育解鎖提示是否已跳過 */
    public get mentorUnlockPromptShown(): boolean {
        return this._mentorUnlockPromptShown;
    }

    /** 培育解鎖提示已跳出：記下並存檔，之後不再跳 */
    public async markMentorUnlockPromptShown(): Promise<void> {
        if (this._mentorUnlockPromptShown) return;
        this._mentorUnlockPromptShown = true;
        if (this._autoSave && this._save) {
            await this.save();
        }
    }

    /** 玩家已擁有過教官：記下並存檔，培育入學畫面不再顯示引導 */
    public async markMentorGuideDone(): Promise<void> {
        if (this._mentorGuideDone) return;
        this._mentorGuideDone = true;
        if (this._autoSave && this._save) {
            await this.save();
        }
    }

    /** 第四幕紅顏已展示：記下並存檔，之後不再自動彈出 */
    public async markOpeningRedFaceShown(now: number = Date.now()): Promise<void> {
        if (this._openingRedFaceShown) return;
        this._openingRedFaceShown = true;
        // 紅顏趕來：首次展示時開始趕路倒數（OPEN-11），之後離線也照常計時
        if (!this._countdown) {
            this.startCountdown(createCountdown(OPENING_TRAVEL_TARGET_ID, now, OPENING_TRAVEL_DURATION_MS, true));
        }
        if (this._autoSave && this._save) {
            await this.save();
        }
    }

    /** 主線第一次通過培育季後為 true，之後不會再變回 false */
    public get mainlineNurtureClearedOnce(): boolean {
        return this._mainlineNurtureClearedOnce;
    }

    /**
     * 自動培育（NUR-14 接線）：解鎖 → 券 → 會話（須進行中）→ 解析排程 → 扣券 → 跑完整季 → 寫回培育狀態並自動存檔。
     * 畢業仍由玩家呼叫 graduate；自動會話的評級上限已在結算時套用。
     * manualSchedule 為上一次手動排程（缺值時平均分配到最低屬性）；random 預設走存檔亂數源（Q25）。
     */
    public async runAutoNurture(
        childId: string,
        manualSchedule?: readonly NurtureAction[],
        random: RandomSource = () => this._random(),
    ): Promise<{ ok: true; logs: NurtureRoundLog[]; rites: NurtureRiteResult[] } | { ok: false; blocked: AutoNurtureBlockReason | 'NOT_NURTURING' | 'SESSION_ENDED' }> {
        const gate = canStartAutoNurture(isAutoNurtureUnlocked(this._mainlineNurtureClearedOnce), this._autoNurtureTickets);
        if (!gate.ok) return { ok: false, blocked: gate.blocked! };
        const state = this._nurture?.getState();
        const session = state?.sessions.find((s) => s.childId === childId);
        if (!state || !session) return { ok: false, blocked: 'NOT_NURTURING' };
        if (session.status !== 'active') return { ok: false, blocked: 'SESSION_ENDED' };
        const schedule = resolveAutoSchedule(session.prowess, manualSchedule);
        const run = runAutoNurtureSeason(session, schedule, random, {
            trainingVigorMultiplier: seasonModifiersOf(this._clock.state.currentSeason).trainingStaminaMultiplier,
        });
        const next = consumeAutoNurtureTicket(this._autoNurtureTickets);
        this._autoNurtureTickets = next ?? this._autoNurtureTickets;
        this._nurture!.restoreState({
            ...state,
            sessions: state.sessions.map((s) => (s.childId === childId ? run.session : s)),
        });
        const rites = this._nurture!.performDueRites?.(childId, random) ?? [];
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, logs: run.logs, rites };
    }

    /** 入帳自動培育券（只收正整數，自動存檔） */
    public async grantAutoNurtureTickets(amount: number): Promise<number> {
        if (!Number.isInteger(amount) || amount <= 0) return this._autoNurtureTickets;
        this._autoNurtureTickets += amount;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return this._autoNurtureTickets;
    }

    /** 扣一張自動培育券（NUR-14）；券不足回傳 false 且不扣。 */
    public async consumeAutoNurtureTicket(): Promise<boolean> {
        const next = consumeAutoNurtureTicket(this._autoNurtureTickets);
        if (next === null) return false;
        this._autoNurtureTickets = next;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    /** 主線通過培育季（NUR-14 解鎖）；已解鎖時不重複存檔 */
    public async markMainlineNurtureSeasonCleared(): Promise<boolean> {
        if (this._mainlineNurtureClearedOnce) return true;
        this._mainlineNurtureClearedOnce = true;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return true;
    }

    /** 入帳點數（MENT-07 溢出轉化）；負數與非整數不入帳，自動存檔時寫回 */
    public async grantScorePoints(amount: number): Promise<number> {
        if (!Number.isInteger(amount) || amount <= 0) return this._scorePoints;
        this._scorePoints += amount;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return this._scorePoints;
    }

    /**
     * 教官卡重複抽中（MENT-07）：未滿 ★5 → 突破（不入帳）；已滿 ★5 → 溢出，依稀有度入帳積分。
     * 只做判定與入帳，不改寫教官卡星等（星等由呼叫端依 result.star 保存）。
     */
    public async resolveMentorDuplicateCard(currentStar: number | undefined, rarity: string, cardName: string): Promise<MentorDuplicateOutcome & { toast: string | null }> {
        const outcome = resolveMentorDuplicate(currentStar, rarity);
        if (outcome.scoreGain > 0) await this.grantScorePoints(outcome.scoreGain);
        const toast = outcome.result.kind === 'overflow' ? overflowToastText(cardName, outcome.scoreGain) : null;
        return { ...outcome, toast };
    }

    /** 榮譽牆切片讀寫（年末典禮歸檔與讀端共用）；回傳副本，外部改動不影響存檔狀態 */
    public honorWallSlice(): HonorWallSaveSlice {
        return migrateHonorWallSaveSlice(this._honorWall);
    }

    public setHonorWallSlice(slice: HonorWallSaveSlice): void {
        this._honorWall = migrateHonorWallSaveSlice(slice);
    }

    /**
     * 年末典禮播完後把當年紀錄正式歸檔進榮譽牆（PROG-2-11215）。
     * 同一年已有紀錄就不再寫（重複進典禮不會重複歸檔）；寫入後存檔。回傳是否真的歸檔。
     */
    public async archiveYearEndHonor(record: Omit<HonorWallYearRecord, 'isPreview'>): Promise<boolean> {
        if (this._honorWall.honorWallRecords.some((item) => item.year === record.year)) return false;
        this._honorWall = archiveYearEndHonorRecord(this._honorWall, record);
        if (this._autoSave && this._save) await this.save();
        return true;
    }

    /** 天下唯一資料（選填存檔欄）：開關關著時只保留、不更新 */
    private _worldSave: WorldSaveFields = {};

    /** 開關關著時城主的唯一記憶（由 worldCityOwners 解出）；null＝照開局表 */
    private _cityOwnerCode: CityOwnerMap | null = null;

    /** 讀進來但本版不認得的頂層區塊，存檔時原樣帶回 */
    private _unknownSaveFields: Record<string, unknown> = {};

    /** 不認得的頂層欄位名：雲端同步時留在本機不上傳（伺服器白名單不收） */
    public unknownSaveRoots(): string[] {
        return Object.keys(this._unknownSaveFields);
    }

    public createSnapshot(now?: Date): PlayerSaveSnapshot {
        const pending = this._pendingLifespanEvents.map((event) => ({ generalId: event.generalId, age: event.age }));
        return {
            ...this._unknownSaveFields,
            ...this._createBaseSnapshot(now),
            ...(worldTableOn() ? { ...emptyWorldSave(), ...this._worldSave } : this._worldSave),
            worldCityOwners: worldCityOwnersField(this._worldSave.worldCities, this.playerHallMapSeat, this._cityOwnerCode),
            ...(this._legendaryMentoringUsedIds.length > 0 ? { legendaryMentoringUsedIds: [...this._legendaryMentoringUsedIds] } : {}),
            ...(this._firstMeetGeneralIds.length > 0 ? { firstMeetGeneralIds: [...this._firstMeetGeneralIds] } : {}),
            annualRanking: AnnualRankingManager.getInstance().serialize(),
            ...(this._honorWall.honorWallRecords.length > 0 || this._honorWall.currentYearSnapshot
                ? { honorWall: migrateHonorWallSaveSlice(this._honorWall) }
                : {}),
            ...(isEmptyRewardMeta(this._rewardMeta) ? {} : { rewardMeta: normalizeRewardMeta(this._rewardMeta) }),
            ...(isEmptyQuestState(this._questState) ? {} : { questState: normalizeQuestState(this._questState) }),
            ...(isEmptyCollectionState(this._collectionState) ? {} : { collectionState: normalizeCollectionState(this._collectionState) }),
            ...(isEmptyFamilyState(this._family.snapshot()) ? {} : { familyState: this._family.snapshot() }),
            ...(isEmptyStoryMeta(this._storyMeta) ? {} : { storyMeta: normalizeStoryMeta(this._storyMeta) }),
            ...(this._itemMeta.seq > 0 || Object.keys(this._itemMeta.periodic).length > 0 || this._itemMeta.instances !== undefined ? { itemMeta: normalizeItemMeta(this._itemMeta) } : {}),
            military: this.military,
            ...(this._economy ? { economy: this._economy } : {}),
            ...(this._marketListings.length > 0 ? { marketListings: this._marketListings.map((l) => ({ ...l })) } : {}),
            ...(Object.keys(this._generalProductStock).length > 0 ? { generalProductStock: normalizeGeneralProductStock(this._generalProductStock) } : {}),
            ...(this._generalSeasonProductSeason !== null ? { generalSeasonProductSeason: this._generalSeasonProductSeason } : {}),
            yearAgingEvents: this._yearAgingEvents.map((event) => ({ ...event })),
            resources: {
                fame: this._fame,
                scorePoints: this._scorePoints,
                autoNurtureTickets: this._autoNurtureTickets,
                mainlineNurtureClearedOnce: this._mainlineNurtureClearedOnce,
                firstBattleCleared: this._firstBattleCleared,
                ...(this._firstBattleTicketGranted ? { firstBattleTicketGranted: true } : {}),
                ...(this._yearEndDefenseYear > 0 ? { yearEndDefenseYear: this._yearEndDefenseYear } : {}),
                ...(this._yearEndDefenseResult ? { yearEndDefenseResult: { ...this._yearEndDefenseResult } } : {}),
                openingRedFaceShown: this._openingRedFaceShown,
                mentorGuideDone: this._mentorGuideDone,
                mentorUnlockPromptShown: this._mentorUnlockPromptShown,
                yearEndCeremonySeen: this._yearEndCeremonySeen,
                ...(this._yearSilverIncome > 0 ? { yearSilverIncome: this._yearSilverIncome } : {}),
                ...(this._lastCeremonyScore ? { lastCeremonyScore: { ...this._lastCeremonyScore } } : {}),
            },
            domestic: { ...this._domesticLog },
            ...(this._governanceEvent ? { governanceEvent: { ...this._governanceEvent } } : {}),
            ...(this._governanceBoosts.length > 0 ? { governanceBoosts: this._governanceBoosts.map((boost) => ({ ...boost })) } : {}),
            ...(this._seasonChronicle.season >= 0 ? { seasonChronicle: copySeasonChronicle(this._seasonChronicle) } : {}),
            ...(this._chronicleArchive.length > 0 ? { seasonChronicleArchive: this._chronicleArchive.map(copySeasonChronicle) } : {}),
            ...(this._lineageQueue.length > 0 ? { lineageQueue: this._lineageQueue.map((m) => ({ ...m })) } : {}),
            ...(this._factorFeedbackShownIds.length > 0 ? { factorFeedbackShownIds: [...this._factorFeedbackShownIds] } : {}),
            lineage: normalizeLineageSlice(this._lineage),
            ...(this._seasonPersonality.season >= 0 ? { seasonPersonality: { ...this._seasonPersonality, pending: this._seasonPersonality.pending.map((e) => ({ ...e })) } } : {}),
            rivals: this._rivals,
            ...(this._worldStage.lastSeason >= 0 ? { worldStage: this._worldStage } : {}),
            ...(this.intelMemo.size > 0 ? { intelBought: Array.from(this.intelMemo.values()) } : {}),
            ...(this.falseIntel.size + this._rumorAftermath.size > 0 ? { falseIntel: [...Array.from(this.falseIntel.values()), ...Array.from(this._rumorAftermath.values())] } : {}),
            ...(this._playerOriginId ? { playerOriginId: this._playerOriginId } : {}),
            ...(this._playerSeatId ? { playerSeatId: this._playerSeatId } : {}),
            ...(Object.keys(this.hallMapOwners).length > 0 ? { hallMapOwners: { ...this.hallMapOwners } } : {}),
            prison: this.prison,
            ...(pending.length > 0 ? { pendingLifespanDeaths: pending } : {}),
            onboarding: { ...this._onboarding },
            ...(this._lastAcademyGraduate ? { lastAcademyGraduate: { ...this._lastAcademyGraduate } } : {}),
            ...(Object.keys(this._dojoVisits).length > 0 ? { dojoVisits: { ...this._dojoVisits }, dojoVisitsSeason: this._dojoVisitSeason } : {}),
            year1Goals: copyYear1GoalsState(this._year1Goals),
            todayThree: copyTodayThreeState(this._todayThree),
            openingLetter: { ...this._openingLetter },
            ...(this._unificationSeen ? { unificationSeen: true } : {}),
            bondPoints: this._bondPoints,
            friendBorrowLedger: { records: [...this._borrowLedger.records] },
            soulFragments: { ...this._soulFragments },
            clanTier: this._clanTier,
            milestoneStage: this._milestoneStage,
            expertView: this._expertView || undefined,
            marriageProposal: this._marriageProposal ?? undefined,
            seasonDigest: this._seasonDigest.length > 0 ? this.seasonDigest : undefined,
            familySynergy: this._familySynergy.finalizedIds.length > 0 ? this._familySynergy : undefined,
            pedigreeProbes: this._pedigreeProbes.length > 0 ? [...this._pedigreeProbes] : undefined,
            hiddenLineageProbes: this._hiddenLineageProbes.length > 0 ? [...this._hiddenLineageProbes] : undefined,
            statProbes: this._statProbes.length > 0 ? [...this._statProbes] : undefined,
            clanTradition: this._clanTradition ?? undefined,
            clanHall: this._clanHall ?? undefined,
            customFactors: this._customFactors.map((def) => ({ ...def })),
            femaleSystem: this.femaleSystemState,
            ...(this._travel ? { travelCountdown: { ...this._travel } } : {}),
            sortiePresets: { ...this._sortiePresets },
            ...(this._breedingBirthRecords.length > 0 ? { breedingBirthRecords: this.breedingBirthRecords() } : {}),
            ...(isEmptyChildLedger(this._childLedger) ? {} : { bloodlineChildLedger: cloneChildLedger(this._childLedger) }),
            ...(this._findInquiries.ids.length ? { findInquiries: { season: this._findInquiries.season, ids: [...this._findInquiries.ids] } } : {}),
            ...(isEmptyFunState(this._funState) ? {} : { funState: cloneFunState(this._funState) }),
            ...(isEmptySwornState(this._swornState) ? {} : { swornPacts: cloneSwornState(this._swornState) }),
            ...(isEmptyBloodlineGrowth(this._bloodlineEventState, this._bloodlinePending) ? {} : { bloodlineGrowthEvents: { records: this._bloodlineEventState.records.map((r) => ({ ...r })), pending: this._bloodlinePending.map((p) => ({ ...p })) } }),
        };
    }

    private _createBaseSnapshot(now?: Date): PlayerSaveSnapshot {
        const base = createPlayerSaveSnapshot(this._clock.state, this._roster.getAll(), now, this._nurture?.getState(), this._deck, this._leadGeneralId, this._discoveryLevel, this._seeded.snapshot(), this._discoveryExp, this._inventory, this._oracleCount, this._clearedStageIds, this._tallyLoyalty, this._tallyHoldings.holders, this._tallyCards, this._mercenaries, this._femaleSources, this._gachaPity, this._gachaWallet, this._favoriteGeneralIds, this._hallAssignments, this.dynamicRelations.snapshot(), this._legacyCount, this._officerState, this.sandtableMarkersPlaced, this._sandtableMarkerTerritories);
        const withJournal = this._gachaMentorJournal.length > 0 ? { ...base, gachaMentorJournal: normalizeGachaMentorJournal(this._gachaMentorJournal) } : base;
        const withHallLogOnly = this._hallAssignLog.length > 0 ? { ...withJournal, hallAssignLog: normalizeHallAssignLog(this._hallAssignLog) } : withJournal;
        // 任務服務存檔 v2（PROG-2-9148）：服務已建立就寫 v2；資料還沒綁定時，把讀進來的存檔原樣寫回（v2 或舊檔欄位），不遺失進行中任務
        const missionSave = this._missionService ? this._missionService.getSnapshot() : null;
        const pendingLegacy = this._missionPending?.legacy ?? null;
        const withHallMissions = missionSave ? { ...withHallLogOnly, missionSave }
            : this._missionPending?.save ? { ...withHallLogOnly, missionSave: this._missionPending.save as MissionSaveV2 }
            : pendingLegacy ? { ...withHallLogOnly, hallMissions: pendingLegacy.hallMissions as PlayerSaveSnapshot['hallMissions'], hallIntel: pendingLegacy.hallIntel as PlayerSaveSnapshot['hallIntel'], hallWaitSeasons: pendingLegacy.hallWaitSeasons as PlayerSaveSnapshot['hallWaitSeasons'] }
            : withHallLogOnly;
        // 統一物件庫列只在非空時寫入；舊檔與空狀態不多一個欄位（PROG-2-1021）
        const withInventory = this._inventoryRecords.length > 0 ? { ...withHallMissions, inventoryRecords: normalizeInventoryRecords(this._inventoryRecords) } : withHallMissions;
        const relationEventKeys = this.relationEvents.snapshot();
        const mindSave = this.mind.snapshot();
        const friendshipService = FriendshipService.getInstance();
        const friendships = friendshipService.exportSnapshot();
        const friendshipPairs = friendshipService.exportPairs();
        const friendshipActionLog = this._friendshipActions.snapshot();
        this._syncMounts();
        return {
            ...withInventory,
            ...(Object.keys(friendships).length > 0 ? { friendships } : {}),
            ...(Object.keys(friendshipPairs).length > 0 ? { friendshipPairs } : {}),
            ...(Object.keys(friendshipActionLog).length > 0 ? { friendshipActionLog } : {}),
            ...(Object.keys(this._payrollGiftLog).length > 0 ? { payrollGiftLog: this._payrollGiftLog } : {}),
            ...this.lifespanSaveFields(),
            ...saveExtraWriteFields({
                ...this.saveExtraForSnapshot(),
                prisonerFameClaimed: normalizeFameClaimed(this._saveExtra.prisonerFameClaimed, (id) => this.isSaveExtraPersonDead(id)),
            }),
            ...(this._streetEvent.day !== null ? { streetEvent: { ...this._streetEvent } } : {}),
            ...(relationEventKeys.length > 0 ? { relationEventKeys } : {}),
            ...(this._npcPlayerId ? { npcPlayerId: this._npcPlayerId } : {}),
            ...(this._npcMemory ? { npcMemory: cloneNpcMemory(this._npcMemory) } : {}),
            ...(isEmptyEncounterState(this._lifeEncounter.serialize()) ? {} : { lifeEncounter: this._lifeEncounter.serialize() }),
            ...(isEmptyPracticeJoinState(this._lifePractice) ? {} : { lifePractice: normalizePracticeJoinState(this._lifePractice) }),
            ...(isEmptyStreetEncounterState(this._streetEncounter) ? {} : { streetEncounter: normalizeStreetEncounterState(this._streetEncounter) }),
            ...(isEmptyGeneralMind(mindSave) ? {} : { generalMind: mindSave }),
            ...(this._countdown ? { countdown: { ...this._countdown } } : {}),
            ...(this._academyRecord ? { academy: JSON.parse(JSON.stringify(this._academyRecord)) as PersistedAcademyRecord } : {}),
            ...(this._occupancy.snapshot().length > 0 ? { occupancy: this._occupancy.snapshot() } : {}),
            ...(mergeLifeSkillsSave(this._lifeSkills.snapshot(), this._lifeWorks, this._practiceQuota, this._workQuota) ? { lifeSkills: mergeLifeSkillsSave(this._lifeSkills.snapshot(), this._lifeWorks, this._practiceQuota, this._workQuota) } : {}),
            ...(isAllyAidSaveEmpty(this._allyAid) ? {} : { allyAid: JSON.parse(JSON.stringify(this._allyAid)) as AllyAidSave }),
            ...(this._groceryMarket.log.length > 0 || Object.keys(this._groceryMarket.prevPrice).length > 0 ? { groceryMarket: this._groceryMarket } : {}),
        };
    }

    /** 領地治理欄位（PROG-2-0975）：只寫入非預設值，舊檔格式與預設狀態的快照不變。 */
    /** 舊存檔（沒有 cityDev）：治所規模依當下人口推定一次（CityDevelopment.legacyCityDevEntry） */
    private legacyCityDevState(): CityDevState {
        const home = homeCityId(this.playerHallMapSeat);
        const city = cityTributeCityOf(home, cityTributeCatalog(this.cityTributeHome()));
        return { [home]: legacyCityDevEntry(this._cityEconomy.population, cityItemsOf(city, CITY_TRIBUTE_TUNING.peoplePerPoint)) };
    }

    private lifespanSaveFields(): Pick<PlayerSaveSnapshot, 'friendshipSeason' | 'lifeProfile' | 'lordDict' | 'lordDeeds' | 'lordSum' | 'governanceAssignments' | 'autoGovernance' | 'magistrateUid' | 'territories' | 'journalEntries' | 'territoryLevel' | 'cityEconomy' | 'cityDev' | 'territoryUpgradePending' | 'farewellLetters' | 'loginStreak' | 'dailySubsidy' | 'monthlyCard' | 'officerTrial' | 'paidFeatureQuota' | 'openingOffers' | 'playerLogs' | 'dailyNews' | 'morningReport' | 'generalDispatch' | 'offlineBattleSnapshots' | 'tournament' | 'wishPool' | 'offlineInteractionLog' | 'sandtableUnlockHistory' | 'startingTalisman' | 'lastBattleClaimId' | 'firstYearRework' | 'familySystemUnlocked' | 'matchmakerFirstVisitDone' | 'amiTutor' | 'openingPhase' | 'enrollGrantDay' | 'aiAdaptiveStreak' | 'itemAcquisitionLog' | 'sevenDayJourney' | 'clanPrestige' | 'infusionRecords' | 'salaryLedger' | 'grainDelist' | 'extremeTask' | 'pendingSceneGambit' | 'shrineOfferingDay' | 'lifeStreetDay' | 'quickResolve' | 'seasonPass' | 'idleProposals' | 'stable' | 'lifeWishClaimed' | 'lifeBonds' | 'lifeChildren' | 'lifeStory' | 'lifeGossip'> {
        const fields: Pick<PlayerSaveSnapshot, 'friendshipSeason' | 'lifeProfile' | 'lordDict' | 'lordDeeds' | 'lordSum' | 'governanceAssignments' | 'autoGovernance' | 'magistrateUid' | 'territories' | 'journalEntries' | 'territoryLevel' | 'cityEconomy' | 'cityDev' | 'territoryUpgradePending' | 'farewellLetters' | 'loginStreak' | 'dailySubsidy' | 'monthlyCard' | 'officerTrial' | 'paidFeatureQuota' | 'openingOffers' | 'playerLogs' | 'dailyNews' | 'morningReport' | 'generalDispatch' | 'offlineBattleSnapshots' | 'tournament' | 'wishPool' | 'offlineInteractionLog' | 'sandtableUnlockHistory' | 'startingTalisman' | 'lastBattleClaimId' | 'firstYearRework' | 'familySystemUnlocked' | 'matchmakerFirstVisitDone' | 'amiTutor' | 'openingPhase' | 'enrollGrantDay' | 'aiAdaptiveStreak' | 'itemAcquisitionLog' | 'sevenDayJourney' | 'clanPrestige' | 'infusionRecords' | 'salaryLedger' | 'grainDelist' | 'extremeTask' | 'pendingSceneGambit' | 'shrineOfferingDay' | 'lifeStreetDay' | 'quickResolve' | 'seasonPass' | 'idleProposals' | 'stable' | 'lifeWishClaimed' | 'lifeBonds' | 'lifeChildren' | 'lifeStory' | 'lifeGossip'> = {};
        if (this._magistrateUid) fields.magistrateUid = this._magistrateUid;
        if (this._territoryLevel > 1) fields.territoryLevel = this._territoryLevel;
        fields.cityEconomy = { ...this._cityEconomy };
        // 旗標開：寫目前的城資料與同季計數器；旗標關：有存過 cityDev 的存檔原樣寫回，沒有的不寫欄位（位元組相同）
        if (cityTributeFlagged()) {
            this._cityDevRaw = encodeCityDevFull(this._cityDev, this._cityDevCounters, homeCityId(this.playerHallMapSeat));
            fields.cityDev = this._cityDevRaw;
        } else if (this._cityDevRaw !== null) {
            fields.cityDev = this._cityDevRaw;
        }
        if (this._pendingTerritoryLevel !== null) fields.territoryUpgradePending = this._pendingTerritoryLevel;
        if (this._governance.length > 0) fields.governanceAssignments = this.governanceAssignments;
        if (this._autoGovernance) fields.autoGovernance = true;
        if (JSON.stringify(this._territories) !== JSON.stringify(defaultKeepTerritories())) fields.territories = this.territories;
        if (this._journal.entries.length > 0) {
            fields.journalEntries = this._journal.entries.map(e => ({ ...e, relatedGeneralUids: [...e.relatedGeneralUids] }));
        }
        if (this._farewellLetters.length > 0) fields.farewellLetters = this.farewellLetters;
        if (this._loginStreak.lastLoginDay !== null) fields.loginStreak = this.loginStreak;
        if (this._dailySubsidy) fields.dailySubsidy = this.dailySubsidy!;
        if (this._monthlyCard) fields.monthlyCard = { ...this._monthlyCard };
        const trial = this.activeOfficerTrial;
        if (trial) fields.officerTrial = trial;
        if (this._paidFeatureQuota.day !== null) fields.paidFeatureQuota = this._paidFeatureQuota;
        if (this._playerLogs.length > 0) fields.playerLogs = this.playerLogs;
        if (this._dailyNews.lastLoginMs !== null) fields.dailyNews = this.dailyNews;
        if (this._sevenDayJourney.firstLoginDay !== null) fields.sevenDayJourney = this.sevenDayJourney;
        if (this._morningReport.journalMark > 0 || this._morningReport.items.length > 0) fields.morningReport = this.morningReport;
        if (this._dispatch.active.length > 0 || this._dispatch.completed.length > 0 || Object.keys(this._dispatch.cooldowns).length > 0) {
            fields.generalDispatch = this.dispatchState;
        }
        if (this._offlineBattleSnapshots.length > 0) fields.offlineBattleSnapshots = this.offlineBattleSnapshots;
        if (this._tournament) fields.tournament = JSON.parse(JSON.stringify(this._tournament)) as TournamentState;
        if (this._wishPool) fields.wishPool = this.wishPool;
        if (this._offlineInteractionLog.length > 0) fields.offlineInteractionLog = this._offlineInteractionLog.slice();
        if (this._sandtableUnlockHistory.length > 0) fields.sandtableUnlockHistory = [...this._sandtableUnlockHistory];
        if (this._startingTalisman !== null) fields.startingTalisman = this.startingTalisman!;
        if (this._lastBattleClaimId !== null && battleResumeEnabled()) fields.lastBattleClaimId = this._lastBattleClaimId;
        if (this._firstYearRework) fields.firstYearRework = true;
        if (this._familySystemUnlockedFlag) fields.familySystemUnlocked = true;
        if (this._matchmakerFirstVisitDone) fields.matchmakerFirstVisitDone = true;
        if (!isAmiTutorSaveEmpty(this._amiTutor)) fields.amiTutor = { ...this._amiTutor };
        if (this._openingPhase !== null) fields.openingPhase = this._openingPhase;
        if (this._openingOffers.declined.length > 0 || this._openingOffers.purchased.length > 0) {
            fields.openingOffers = { declined: [...this._openingOffers.declined], purchased: [...this._openingOffers.purchased] };
            if (this._openingOffers.snoozeUntil !== undefined) fields.openingOffers.snoozeUntil = this._openingOffers.snoozeUntil;
            if (this._openingOffers.declinedSeason !== undefined) fields.openingOffers.declinedSeason = this._openingOffers.declinedSeason;
        }
        if (this._enrollGrantDay !== null) fields.enrollGrantDay = this._enrollGrantDay;
        if (this._itemAcquisitionLog.length > 0) fields.itemAcquisitionLog = this._itemAcquisitionLog.slice();
        if (this._aiAdaptiveStreak.consecutiveWins > 0 || this._aiAdaptiveStreak.consecutiveLosses > 0) fields.aiAdaptiveStreak = { ...this._aiAdaptiveStreak };
        if (this._clanPrestige > 0) fields.clanPrestige = this._clanPrestige;
        if (this._infusionRecords.length > 0) fields.infusionRecords = this._infusionRecords.map((record) => ({ ...record }));
        if (this._pendingSceneGambit) fields.pendingSceneGambit = { ...this._pendingSceneGambit };
        if (this._extremeTask.weekIndex >= 0 || this._extremeTask.rewards.length > 0) fields.extremeTask = { ...this._extremeTask, rewards: this._extremeTask.rewards.map((drop) => ({ ...drop })) };
        if (this._salaryLedger.lastSettledSeason !== null) fields.salaryLedger = { arrears: { ...this._salaryLedger.arrears }, lastSettledSeason: this._salaryLedger.lastSettledSeason, ...((this._salaryLedger.warned ?? []).length > 0 ? { warned: [...(this._salaryLedger.warned ?? [])] } : {}) };
        if (this._grainDelist.lastFood !== null || !this._grainDelist.armed) fields.grainDelist = { ...this._grainDelist };
        if (this._shrineOfferingDay) fields.shrineOfferingDay = this._shrineOfferingDay;
        if (!isEmptyLifeStreetDay(this._lifeStreetDay)) fields.lifeStreetDay = this._lifeStreetDay;
        if (!isEmptySeasonFriendshipNet(this._friendshipSeason)) fields.friendshipSeason = this._friendshipSeason;
        if (!isDefaultQuickResolveState(this._quickResolve)) fields.quickResolve = quickResolveSaveOf(this._quickResolve);
        if (!isDefaultSeasonPassState(this._seasonPass)) fields.seasonPass = this.seasonPass;
        const idleSave = this._idleProposalSave();
        if (idleSave) fields.idleProposals = idleSave;
        if (!isEmptyStable(this._stable)) fields.stable = { famousHorseIds: [...this._stable.famousHorseIds] };
        if (this._lifeWishClaimed.length > 0) fields.lifeWishClaimed = [...this._lifeWishClaimed];
        if (this._lifeBonds.length > 0) fields.lifeBonds = this.lifeBonds;
        if (this._lifeChildren.length > 0) fields.lifeChildren = this.lifeChildren;
        if (!isEmptyLifeStory(this._lifeStory)) fields.lifeStory = this.lifeStory;
        if (!isEmptyLifeGossip(this._lifeGossip)) fields.lifeGossip = this.lifeGossip;
        const lordSave = normalizeLordDeedState(this._lordDeeds);
        if (lordSave.lordDict) fields.lordDict = lordSave.lordDict;
        if (lordSave.lordDeeds) fields.lordDeeds = lordSave.lordDeeds;
        if (lordSave.lordSum) fields.lordSum = lordSave.lordSum;
        const lifeProfile = normalizeLifeProfileSave(this._lordDeeds.lifeProfile);
        if (lifeProfile) fields.lifeProfile = lifeProfile;
        return fields;
    }

    /** 讀檔時還原領地治理狀態（PROG-2-0975）；缺欄位回到預設值。 */
    public restoreLifespanState(snapshot: PlayerSaveSnapshot): void {
        this._governance = normalizeGovernanceAssignments(snapshot.governanceAssignments);
        this._autoGovernance = snapshot.autoGovernance === true;
        this._magistrateUid = typeof snapshot.magistrateUid === 'string' && snapshot.magistrateUid ? snapshot.magistrateUid : null;
        this._territories = normalizeKeepTerritories(snapshot.territories);
        this._journal = { entries: normalizeJournalEntries(snapshot.journalEntries) };
        this._territoryLevel = normalizeTerritoryLevel(snapshot.territoryLevel);
        // 舊檔沒有人口、民心：民心補 60，人口用舊算法（80000 + 1500 × 季數）的當下值
        this._cityEconomy = normalizeCityEconomy(snapshot.cityEconomy, INITIAL_POPULATION + 1500 * Math.max(0, this._clock.state.totalSeasonsElapsed));
        this._saveExtra = saveExtraFieldsOf(snapshot);
        if (snapshot.cityDev !== undefined) {
            const full = decodeCityDevFull(snapshot.cityDev);
            this.commitCityDev(full.state, full.counters, typeof snapshot.cityDev === 'string' ? snapshot.cityDev : null);
        } else {
            this.commitCityDev(this.legacyCityDevState(), emptyCityDevCounters(), null);
        }
        this._pendingTerritoryLevel = normalizePendingTerritoryLevel(snapshot.territoryUpgradePending) ?? null;
        this._farewellLetters = normalizeFarewellLetters(snapshot.farewellLetters);
        this._loginStreak = normalizeLoginStreak(snapshot.loginStreak);
        this._sevenDayJourney = normalizeSevenDayJourney(snapshot.sevenDayJourney);
        this._dailySubsidy = normalizeDailySubsidyRecord(snapshot.dailySubsidy);
        this._monthlyCard = normalizeMonthlyCard(snapshot.monthlyCard);
        this._playerLogs = normalizePlayerLogs(snapshot.playerLogs);
        this._dailyNews = normalizeDailyNewsState(snapshot.dailyNews);
        this._morningReport = normalizeMorningReportState(snapshot.morningReport);
        this._dispatch = normalizeDispatchState(snapshot.generalDispatch);
        this._streetEvent = normalizeStreetEventState(snapshot.streetEvent);
        this._offlineBattleSnapshots = normalizeOfflineBattleSnapshots(snapshot.offlineBattleSnapshots);
        this._tournament = normalizeTournamentState(snapshot.tournament);
        this._wishPool = normalizeWishPoolState(snapshot.wishPool);
        this._offlineInteractionLog = normalizeOfflineInteractionLog(snapshot.offlineInteractionLog);
        this._sandtableUnlockHistory = normalizeUnlockHistory(snapshot.sandtableUnlockHistory);
        this._familySystemUnlockedFlag = snapshot.familySystemUnlocked === true;
        this._matchmakerFirstVisitDone = snapshot.matchmakerFirstVisitDone === true;
        this._amiTutor = normalizeAmiTutorSave(snapshot.amiTutor);
        this._recordSandtableUnlockReached();
        this._startingTalisman = normalizeStartingTalisman(snapshot.startingTalisman);
        this._openingPhase = normalizeOpeningPhaseId(snapshot.openingPhase);
        this._openingOffers = normalizeOpeningOfferState(snapshot.openingOffers);
        this._paidFeatureQuota = normalizePaidFeatureQuota(snapshot.paidFeatureQuota);
        this._enrollGrantDay = normalizeEnrollGrantDay(snapshot.enrollGrantDay);
        this._itemAcquisitionLog = normalizeAcquisitionLog(snapshot.itemAcquisitionLog);
        this._aiAdaptiveStreak = normalizeAiAdaptiveStreak(snapshot.aiAdaptiveStreak);
        this._clanPrestige = normalizeClanPrestige(snapshot.clanPrestige);
        this._infusionRecords = normalizeInfusionRecords(snapshot.infusionRecords);
        this._salaryLedger = normalizeSalaryLedger(snapshot.salaryLedger);
        // 清貧共苦不另存欄位：薪俸帳只留最近一次發薪欠薪的人，有欠薪紀錄就是清貧
        this._applyPoorShare(Object.keys(this._salaryLedger.arrears).length > 0);
        this._grainDelist = normalizeGrainDelistState(snapshot.grainDelist);
        this._extremeTask = normalizeExtremeTaskState(snapshot.extremeTask);
        this._pendingSceneGambit = normalizePendingSceneGambit(snapshot.pendingSceneGambit);
        this._shrineOfferingDay = normalizeShrineOfferingDay(snapshot.shrineOfferingDay);
        this._lifeStreetDay = normalizeLifeStreetDay(snapshot.lifeStreetDay);
        this._friendshipSeason = normalizeSeasonFriendshipNet(snapshot.friendshipSeason);
        this._seasonFullNoticed.clear();
        this._quickResolve = normalizeQuickResolveSave(snapshot.quickResolve);
        this._seasonPass = normalizeSeasonPassState(snapshot.seasonPass);
        this._restoreIdleProposals(snapshot.idleProposals);
        this._stable = normalizeStableSave(snapshot.stable);
        this._lifeWishClaimed = normalizeLifeWishClaimed(snapshot.lifeWishClaimed);
        this._lifeBonds = normalizeLifeBonds(snapshot.lifeBonds);
        this._lifeChildren = normalizeLifeChildren(snapshot.lifeChildren);
        this._lifeStory = normalizeLifeStory(snapshot.lifeStory);
        this._lifeGossip = normalizeLifeGossip(snapshot.lifeGossip);
        this._lifeStoryCause.clear();
        this._lordDeeds = { ...normalizeLordDeedState(snapshot), lifeProfile: normalizeLifeProfileSave(snapshot.lifeProfile) };
    }

    /**
     * 名將傳道（MENT-15）：通過判定才扣 1 張傳道令、名將記入一生一次、子嗣培育紀錄 mentoringModeLog 寫一筆。
     * 專屬奧義 id 由呼叫端提供（名將資料模型目前沒有專屬奧義欄位）。判定失敗不扣令、不寫入。
     */
    public async performLegendaryMentoringFor(
        generalId: string,
        childId: string,
        exclusiveSkillId: string | undefined,
    ): Promise<{ ok: true; skillId: string } | { ok: false; blocked: LegendaryMentoringBlock }> {
        const state = this._nurture?.getState();
        const input = {
            generalId,
            exclusiveSkillId,
            tickets: itemCount(this._inventory, ITEM_LEGENDARY_MENTORING_TICKET),
            usedGeneralIds: this._legendaryMentoringUsedIds,
            session: state?.sessions.find((s) => s.childId === childId),
        };
        const check = checkLegendaryMentoring(input);
        if (!check.ok) return { ok: false, blocked: check.blocked ?? 'NOT_NURTURING' };
        const outcome = performLegendaryMentoring(input);
        if (!state || !outcome) return { ok: false, blocked: 'NOT_NURTURING' };
        this._nurture!.restoreState({
            ...state,
            sessions: state.sessions.map((s) => (s.childId === childId ? outcome.session : s)),
        });
        this._setInventory(consumeItem(this._inventory, ITEM_LEGENDARY_MENTORING_TICKET) ?? this._inventory);
        this._legendaryMentoringUsedIds = outcome.usedGeneralIds;
        if (this._autoSave && this._save) {
            await this.save();
        }
        return { ok: true, skillId: outcome.skillId };
    }

    /**
     * 血脈灌注（PROG-2-1074）：把重複卡灌入既有英靈卡。沒有掛 SeasonLifecycle（或其 archiver）時回傳 null。
     * 灌注數值由呼叫端傳入（規格未定）。不產生新本體。
     * 裁決 2026-11-08 第 16 項：同時給現役武將全屬性 +5%、專屬虎符經驗 +150、宗族聲望 +50，並寫入 INFUSION_RECORD。
     * generalId 是拿到加成的現役武將；缺值時用英靈卡 uid 對名冊。
     */
    public async infuseSpiritCard(uid: string, duplicateCardValue: number, generalId?: string): Promise<SpiritCard | null> {
        const archiver = this._lifecycle?.getArchiver?.();
        if (!archiver) return null;
        const infused = await archiver.infuseSpiritCard(uid, duplicateCardValue);
        this._applyInfusionGrant(infused, generalId ?? uid);
        if (this._autoSave && this._save) await this.save();
        return infused;
    }

    /** 武將模板目前的虎符層級 0~5（同步，戰場端用）；來自灌注帳本 */
    public tallyInfusionLevelOf(templateId: string): number {
        return tallyInfusionLevelOf(this._infusionRecords, templateId);
    }

    public get infusionRecords(): readonly InfusionRecord[] {
        return this._infusionRecords.map((record) => ({ ...record }));
    }

    private _applyInfusionGrant(card: SpiritCard, generalId: string): void {
        const roster = this._roster.getAll();
        const general = roster.find((entry) => entry.id === generalId);
        const templateId = general?.templateId ?? generalId;
        const tally = Object.values(this._tallyCards).find((entry) => entry.templateId === templateId);
        const cardHash = `${card.uid}#${card.bloodlineLevel ?? 0}`;
        const grant = bloodlineInfusionGrant(templateId, !!tally, cardHash, Date.now());

        if (general) {
            this._roster.replaceAll(roster.map((entry) => (entry === general ? applyInfusionStats(entry) : entry)));
        }
        if (tally) {
            const before = readCardStarState(tally);
            const next = addTallyExp(before, grant.tallyExp);
            if (next.star > before.star) {
                this.recordPlayerLog('TALLY_UPGRADE');
                this._tallyNotices.push(tallyStarUpSpec(this._tallyNameOf(tally), next.star, troopNameOf(tally)));
            }
            this._tallyCards = { ...this._tallyCards, [tally.uid]: { ...tally, stars: next.star, battleExp: next.exp } };
            this._syncInventoryRecords();
        }
        const tierBefore = clanPrestigeTierOf(this._clanPrestige);
        this._clanPrestige += grant.clanReputation;
        const tier = clanPrestigeTierOf(this._clanPrestige);
        this._infusionRecords = [...this._infusionRecords, { ...grant.record, linkedTallyLevel: card.linkedTallyLevel ?? 0 }];
        this._emit(GAME_SESSION_EVENTS.ClanPrestigeChanged, {
            generalId, gain: grant.clanReputation, prestige: this._clanPrestige, tier, tierUp: tier > tierBefore,
        } satisfies ClanPrestigeChangedPayload);
    }

    /** via＝改用指定的存檔出口（命令處理器內存檔時用，避免經佇列排隊死結；見 AcademyHost.persist） */
    public async save(via?: Pick<SessionSaveService, 'save'>): Promise<PlayerSaveSnapshot> {
        // 讀檔未完成：記憶體還不是玩家的進度，不可寫檔；只記下「要存」，讀完後再補一次（不 await，避免 load 內部等自己）
        if (this._loading > 0) { this._loadSaveWanted = true; return stampSnapshot(this.createSnapshot()); }
        const service = via ?? this._requireSave();
        const snapshot = stampSnapshot(this.createSnapshot());
        const held = this._savesHeld && !(via && this._viaPassHold === this._saveHoldSeq);
        if (held || this._openBattles.size > 0) { this._saveWanted = true; return snapshot; }
        try {
            await service.save(snapshot);
        } catch (error) {
            this._saveFailing = true;
            throw error;
        }
        this._saveFailing = false;
        this._hasDocument = true;
        this._savedClaimId = snapshot.lastBattleClaimId ?? null;
        this._emit(GAME_SESSION_EVENTS.Saved, snapshot);
        return snapshot;
    }

    /** 把快照套用的結果回報給存檔服務（同步衝突取代記憶體用）；失敗後禁止存檔 */
    private _saveFailing = false;
    /** 讀檔進行中（含等主檔讀取）；>0 時 save() 不寫檔，只記下 _loadSaveWanted */
    private _loading = 0;
    /** 讀檔期間有人要求存檔；讀完後只有套用完成之後狀態又有變（或沒有舊檔）才補存一次 */
    private _loadSaveWanted = false;
    /** 讀檔套用途中必須寫的一次（舊檔補 npcPlayerId 的回寫，既有行為）；讀完照寫 */
    private _loadMustWrite = false;
    /** 這局已有存檔（讀到或寫成功過）／讀檔套用中／換季或戰鬥結算中：切背景落盤只看這三個 */
    private _hasDocument = false;
    private _applying = 0;
    private _busy = 0;
    /** 現在整份記憶體可以直接落盤（開場未建檔、讀檔中、戰鬥結算中、換季中都不行） */
    public get backgroundSaveReady(): boolean {
        return this.hasSaveService && this._autoSave && this._hasDocument && this._applying === 0 && this._busy === 0
            && !this._savesHeld && this._openBattles.size === 0 && this.openingPhase === null;
    }
    /** 最近一次寫檔失敗、之後還沒成功過：畫面要亮常駐提示，換季也先擋 */
    public get saveFailing(): boolean { return this._saveFailing; }

    /** 「再存一次」：成功回 true */
    public async retrySave(): Promise<boolean> {
        try { await this.save(); } catch (error) { console.warn('[GameSession] 再存一次仍失敗', error); }
        return !this._saveFailing;
    }

    /** 不等結果的存檔：失敗只記旗標（提示由畫面看旗標），不留沒人接的 rejection */
    private _saveQuietly(): void {
        this.save().catch((error) => console.warn('[GameSession] 存檔失敗', error));
    }

    public async reportSessionLoad(ok: boolean): Promise<void> {
        await this._save?.reportSessionLoad?.(ok);
    }

    /** 讀取存檔並套用；沒有存檔時回傳 false，狀態維持不變 */
    public async load(): Promise<boolean> {
        const save = this._requireSave();
        this._applying += 1;
        this._loading += 1;
        this._hasDocument = false;
        let baseline: string | null = null;
        let loaded = false;
        let failed = false;
        try {
            const snapshot = await save.load();
            // 讀到了就先解除封鎖：套用途中舊檔補欄位會寫回一次
            await save.reportSessionLoad?.(true);
            if (!snapshot) {
                return false;
            }
            this._streetEnergyRuntime = {};
            await this.applySnapshot(snapshot);
            await this._syncLocalDeadIds();
            this._settleStarUpStock();
            this._pruneLivingInstructors();
            if (this._roster.getAll().length > 0) this._vacateGonePosts();
            this._recallAsked.clear();
            this._hasDocument = true;
            this._applying = 1;
            resumeBackgroundSave();
            if (save.lastLoadRecoveredFromBackup()) {
                this._emit(GAME_SESSION_EVENTS.LoadRecoveredFromBackup, snapshot);
            }
            // 套用完成後的狀態當基準：之後有變才補寫（時間戳不算）
            baseline = stableSnapshotJson(this.createSnapshot());
            loaded = true;
            return true;
        } catch (error) {
            failed = true;
            this._hasDocument = false;
            await save.reportSessionLoad?.(false);
            throw error;
        } finally {
            this._applying -= 1;
            this._loading -= 1;
            // 讀完才補存（放在 try 外，補存失敗不會被當成讀檔失敗而封住存檔）；讀檔失敗時留著旗標，等下次讀檔成功再補
            if (!failed) await this._flushLoadSaveWanted(baseline);
        }
    }

    /** 讀檔期間被要求存過：讀到的檔案與現在記憶體一致就不寫；沒有舊檔或狀態有變才補寫一次 */
    private async _flushLoadSaveWanted(baseline: string | null): Promise<void> {
        if (this._loading > 0 || (!this._loadSaveWanted && !this._loadMustWrite)) return;
        const wanted = this._loadSaveWanted;
        const mustWrite = this._loadMustWrite;
        this._loadSaveWanted = false;
        this._loadMustWrite = false;
        const changed = baseline === null || stableSnapshotJson(this.createSnapshot()) !== baseline;
        if (!mustWrite && !(wanted && changed)) return;
        try {
            await this.save();
        } catch (error) {
            console.warn('[GameSession] 讀完後補存失敗', error);
        }
    }

    /**
     * 把一份存檔快照套用到記憶體（讀檔與線上同步衝突取代共用）。不從後端讀取；
     * 舊檔缺 npcPlayerId 時會寫回一次存檔。
     */
    public async applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void> {
        // 記憶體裡的進度是哪一局：同一局才沿用本次遊玩已達成的一次性旗標，換了別局就以讀入的存檔為準
        const prevNpcPlayerId = this._npcPlayerId;
        const incomingNpcPlayerId = normalizeNpcPlayerId(snapshot.npcPlayerId);
        // 只有兩邊都有識別且明確不同才算換局；舊檔沒有 npcPlayerId（incoming 為 null）無從判斷，當同一局。
        // prev 一律有值（建構子或開局／讀檔補產），故實務上只比較 incoming 與 prev 兩個明確識別。
        const sameGame = incomingNpcPlayerId === null || prevNpcPlayerId === null || incomingNpcPlayerId === prevNpcPlayerId;
        // 換了別局：上一局的記憶體暫存全部清掉；同一局重讀保留
        if (!sameGame) this._clearRunRuntime();
        // 套用到一半丟錯就一直維持「不可落盤」，下次讀檔成功才解除
        this._applying += 1;
        // 換了一份進度：上一份還沒結束的戰鬥結算不再壓存檔
        this._dropSaveHold();
        this._dropBattles();
        this._saveHoldSeq += 1;
        this._saveWanted = false;
        this._settling = null;
        this._unknownSaveFields = unknownSaveFields(snapshot);
        this._rivalNotices = [];
        const savedAtMs = Date.parse(snapshot.savedAt);
        this._loadedSavedAtMs = Number.isFinite(savedAtMs) ? savedAtMs : null;
        this._preLifespanRoster = null;
        this._clock.restore(snapshot.gameTime);
        // 學府修業進行中：外界時鐘以入學當下的快照為準，防止修業期間被改存檔刷季（PROG-2-9189）
        this._occupancy.restore(snapshot.occupancy);
        const lifeSave = splitLifeSkillsSave(guardLifeSkillsSave(snapshot.lifeSkills) as Parameters<typeof splitLifeSkillsSave>[0]);
        this._lifeSkills = new LifeSkillBook(undefined, undefined, lifeSave.exp);
        this._lifeWorks = new LifeWorksLedger(undefined, undefined, undefined, lifeSave.works);
        this._practiceQuota = lifeSave.quota;
        this._workQuota = lifeSave.workQuota;
        this._groceryMarket = normalizeGroceryMarket(snapshot.groceryMarket);
        this._allyAid = normalizeAllyAidSave(snapshot.allyAid, (allyAidTuningData as { historyLimit: number }).historyLimit).save;
        this._seasonDigest = normalizeSeasonDigest(snapshot.seasonDigest);
        // 先還原任務狀態：學府占用 refId 取自任務實例（PROG-2-9215），要在對帳學府紀錄之前就位
        this._questState = normalizeQuestState(snapshot.questState);
        this._collectionState = normalizeCollectionState(snapshot.collectionState);
        this._family.restore(snapshot.familyState);
        const academyRecord = normalizeAcademyRecord(snapshot.academy, snapshot.gameTime);
        // 外出好感冪等鍵依讀入的存檔紀錄重建，不沿用上一份存檔的記憶（PROG-2-11578）
        this._outingBondAppliedKeys = this._appliedOutingBondKeysOf(academyRecord);
        this._setAcademyRecord(academyRecord);
        if (this._academyRecord && !this._academyRecord.committed.graduated) this._clock.restore({ ...this._academyRecord.frozenGameTime });
        this._seeded.restore(snapshot.randomState ?? { algorithm: 'mulberry32-v1', state: LEGACY_RANDOM_SEED });
        this._lastBattleClaimId = typeof snapshot.lastBattleClaimId === 'string' ? snapshot.lastBattleClaimId : null;
        this._savedClaimId = this._lastBattleClaimId;
        this._firstYearRework = snapshot.firstYearRework === true;
        this._roster.replaceAll(clampRosterPregnancySeasons(backfillRosterChildAptitudes(normalizeRosterCaptivity(normalizeRosterRoles(snapshot.roster)))));
        this._settleAcademyVitals();
        this._reconcileStarterAdoptees();
        this._pendingLifespanEvents = (snapshot.pendingLifespanDeaths ?? []).map((death) => ({ type: 'died', generalId: death.generalId, age: death.age }));
        // 讀檔後沒有記憶體中的季結前名冊；待季結死亡者還原為非陣亡，虎符結算才認得出「這次才死」（PROG-2-0223）
        this._preLifespanRoster = preLifespanBaseline(snapshot.roster, (snapshot.pendingLifespanDeaths ?? []).map((death) => death.generalId));
        this._nurture?.restoreState(snapshot.nurture);
        this._onboarding = normalizeOnboardingState(snapshot.onboarding);
        this._lastAcademyGraduate = readLastGraduate(snapshot.lastAcademyGraduate);
        this._dojoVisits = normalizeDojoVisitCounts(snapshot.dojoVisits);
        this._dojoVisitSeason = typeof snapshot.dojoVisitsSeason === 'number' ? snapshot.dojoVisitsSeason : -1;
        this._year1Goals = normalizeYear1GoalsState(snapshot.year1Goals);
        this._todayThree = normalizeTodayThreeState(snapshot.todayThree);
        this._openingLetter = normalizeOpeningLetterState(snapshot.openingLetter);
        this._bondPoints = normalizeBondPoints(snapshot.bondPoints);
        this._borrowLedger = normalizeBorrowLedger(snapshot.friendBorrowLedger);
        this._soulFragments = normalizeSoulFragmentLedger(snapshot.soulFragments);
        this._clanTier = normalizeClanTier(snapshot.clanTier);
        this._milestoneStage = normalizeMilestoneStage(snapshot.milestoneStage);
        // 專家鈕已拿掉（1227-a）：存檔裡開過的人一律當作關閉；欄位與存檔版本不動
        this._expertView = false;
        this._marriageProposal = normalizeMarriageProposal(snapshot.marriageProposal);
        this._familySynergy = normalizeFamilySynergy(snapshot.familySynergy);
        this._pedigreeProbes = normalizePedigreeProbes(snapshot.pedigreeProbes);
        this._hiddenLineageProbes = normalizePedigreeProbes(snapshot.hiddenLineageProbes);
        this._statProbes = normalizePedigreeProbes(snapshot.statProbes);
        this._clanTradition = normalizeClanTradition(snapshot.clanTradition);
        this._clanHall = normalizeClanHall(snapshot.clanHall);
        this._setCustomFactors(normalizeCustomFactors(snapshot.customFactors));
        this._deck = [...snapshot.deck];
        this._leadGeneralId = snapshot.leadGeneralId ?? null;
        this._storyStage = null;
        this._sortieSupport = { strategistUid: null, deputyUid: null };
        this._sortiePresets = normalizeSortiePresets(snapshot.sortiePresets);
        this._unificationSeen = snapshot.unificationSeen === true;
        this._breedingBirthRecords = normalizeBreedingBirthRecords(snapshot.breedingBirthRecords);
        this._childLedger = normalizeChildLedger(snapshot.bloodlineChildLedger);
        this._findInquiries = { season: snapshot.findInquiries?.season ?? -1, ids: [...(snapshot.findInquiries?.ids ?? [])] };
        this._funState = normalizeFunState(snapshot.funState);
        this._swornState = normalizeSwornState(snapshot.swornPacts);
        FriendshipService.getInstance().setLockedPairs(this._swornState.severedPairs);
        const growth = normalizeBloodlineGrowthSave(snapshot.bloodlineGrowthEvents);
        this._bloodlineEventState = growth.state;
        this._bloodlinePending = growth.pending;
        this._travel = normalizeTravelCountdown(snapshot.travelCountdown);
        this._countdown = normalizeCountdownState(snapshot.countdown);
        const progress = normalizeDiscoveryProgress(snapshot.discoveryLevel, snapshot.discoveryExp);
        this._discoveryLevel = progress.level;
        this._discoveryExp = progress.exp;
        this._setInventory(normalizeInventory(snapshot.inventory));
        this._legendaryMentoringUsedIds = (snapshot.legendaryMentoringUsedIds ?? []).filter((id) => typeof id === 'string');
        this._firstMeetGeneralIds = normalizeFirstMeetGeneralIds(snapshot.firstMeetGeneralIds);
        AnnualRankingManager.getInstance().restoreSaveData(snapshot.annualRanking);
        this._honorWall = migrateHonorWallSaveSlice(snapshot.honorWall);
        this._itemMeta = normalizeItemMeta(snapshot.itemMeta);
        // 兌換到一半被中斷的教官卡，趁發放紀錄還在先補扣
        this._rewardMeta = settlePendingSupportExchange(normalizeRewardMeta(snapshot.rewardMeta));
        this._storyMeta = normalizeStoryMeta(snapshot.storyMeta);
        this._oracleCount = snapshot.oracleCount ?? 0;
        this._clearedStageIds = normalizeClearedStageIds(snapshot.clearedStageIds);
        this._favoriteGeneralIds = normalizeFavoriteGeneralIds(snapshot.favoriteGeneralIds);
        this._hallAssignments = normalizeHallAssignments(snapshot.hallAssignments);
        this.dynamicRelations.restore(snapshot.dynamicRelations ?? []);
        this.relationEvents.restore(snapshot.relationEventKeys);
        // 舊檔沒有擁有者 id：先補產，讀檔尾端存回，之後每次讀檔都是同一個 id
        const savedNpcPlayerId = normalizeNpcPlayerId(snapshot.npcPlayerId);
        const npcIdBackfilled = savedNpcPlayerId === null;
        this._npcPlayerId = savedNpcPlayerId ?? npcPlayerIdFromSeed(Math.floor(Math.random() * 4294967296));
        this._npcMemory = normalizeNpcMemory(snapshot.npcMemory, this._npcPlayerId) ?? createNpcMemory(this._npcPlayerId);
        this._syncMarketSellContext();
        this._lifeEncounter = new LifeEncounterModel(LIFE_ENCOUNTER_DATA, normalizeEncounterState(snapshot.lifeEncounter));
        this._lifePractice = normalizePracticeJoinState(snapshot.lifePractice);
        this._streetEncounter = normalizeStreetEncounterState(snapshot.streetEncounter);
        this._mindWrite().restore(snapshot.generalMind);
        FriendshipService.getInstance().loadSnapshot(snapshot.friendships);
        FriendshipService.getInstance().loadPairs(snapshot.friendshipPairs);
        this._friendshipActions.restore(snapshot.friendshipActionLog);
        this._payrollGiftLog = normalizePayrollGiftLog(snapshot.payrollGiftLog);
        this._legacyCount = normalizeLegacyCount(snapshot.legacyCount);
        this._officerState = normalizeOfficerState(snapshot.officerState);
        this._officerTrial = normalizeOfficerTrial(snapshot.officerTrial);
        this._officerAppointments = {};
        this._sandtableMarkerTerritories = normalizeSandtableMarkerTerritories(snapshot.sandtableMarkerTerritories);
        this.restoreLifespanState(snapshot);
        // 城記錄（cityExtra）讀進來後，任命表由 o 還原；易主偵測從讀檔後的第一次查詢開始
        this._officerAppointments = appointmentsOfCityExtra(this._saveExtra.cityExtra);
        this._cityOwnedSeen = null;
        this._gachaMentorJournal = normalizeGachaMentorJournal(snapshot.gachaMentorJournal);
        this._hallAssignLog = normalizeHallAssignLog(snapshot.hallAssignLog);
        // 任務存檔：v2 直接還原；舊檔（hallMissions／hallIntel／hallWaitSeasons）等資料綁定時遷移；都沒有就是新局（PROG-2-9148）
        this._missionService = null;
        this._missionPending = snapshot.missionSave !== undefined || snapshot.hallMissions !== undefined || snapshot.hallIntel !== undefined || snapshot.hallWaitSeasons !== undefined
            ? { save: snapshot.missionSave ?? null, legacy: snapshot.missionSave === undefined ? { hallMissions: snapshot.hallMissions, hallIntel: snapshot.hallIntel, hallWaitSeasons: snapshot.hallWaitSeasons } : null }
            : null;
        this._installMissionService();
        this._hallSpotState = EMPTY_HALL_SPOT_STATE;
        this._tallyLoyalty = normalizeTallyLoyaltyMap(snapshot.tallyLoyalty);
        this._tallyHoldings = { holders: normalizeTallyHoldingsMap(snapshot.tallyHoldings) };
        // 讀檔回填：舊存檔的虎符卡可能缺 troopType，依名冊武將的主兵種補上（PROG-2-0582）
        this._tallyCards = backfillTallyTroopTypes(normalizeTallyCardsMap(snapshot.tallyCards), this._roster.getAll());
        // 統一物件庫：有存列就以列為準；舊存檔沒有列時由虎符卡與持有表重建（PROG-2-1021）
        this._inventoryRecords = snapshot.inventoryRecords !== undefined
            ? normalizeInventoryRecords(snapshot.inventoryRecords)
            : buildTallyInventoryRecords(this._tallyCards, this._tallyHoldings.holders);
        this._femaleSources = normalizeFemaleSourcesMap(snapshot.femaleSources);
        this._gachaPity = normalizeGachaPityBook(snapshot.gachaPity);
        this._gachaRevision += 1;
        this._femaleSystem = normalizeFemaleSystemState(snapshot.femaleSystem);
        this._gachaWallet = snapshot.gachaWallet ? normalizeGachaWalletSave(snapshot.gachaWallet) : null;
        this._military = normalizeMilitaryReserve(snapshot.military, normalizeTerritoryLevel(snapshot.territoryLevel));
        // 讀檔修復（PROG-2-10949）：巢狀欄位負數歸零、未知品項丟棄、掛單 id 去重；正常存檔讀回不變
        this._economy = snapshot.economy !== undefined ? guardEconomySlice(snapshot.economy) : null;
        this._marketListings = guardMarketListings(snapshot.marketListings, { knownItemIds: KNOWN_PRODUCT_ITEM_IDS });
        this._generalProductStock = guardGeneralProductStock(snapshot.generalProductStock, { knownItemIds: KNOWN_PRODUCT_ITEM_IDS });
        this._generalSeasonProductSeason = typeof snapshot.generalSeasonProductSeason === 'number' ? snapshot.generalSeasonProductSeason : null;
        this._yearAgingEvents = normalizeYearAgingEvents(snapshot.yearAgingEvents);
        this._prison = normalizePrisonState<GeneralConfig>(snapshot.prison);
        this._fame = clampResource('fame', normalizeFame(snapshot.resources?.fame));
        this._scorePoints = normalizeScorePoints(snapshot.resources?.scorePoints);
        this._autoNurtureTickets = normalizeAutoNurtureTickets(snapshot.resources?.autoNurtureTickets);
        this._mainlineNurtureClearedOnce = normalizeFlag(snapshot.resources?.mainlineNurtureClearedOnce);
        // 舊檔沒有旗標：已有通關紀錄視為打過首戰，否則 false
        // 同一局內已打贏首戰就不可被較舊的存檔洗回 false：戰後存檔還在寫、玩家就回大廳時，大廳讀到的是戰前舊檔，
        // 會讓「出去逛逛」打贏後仍上鎖（PROG-2-11004）。換了別局（npcPlayerId 不同）則不沿用，以讀入的存檔為準。新局由 startNewGame 重置。
        this._firstBattleCleared = (sameGame && this._firstBattleCleared)
            || normalizeFlag(snapshot.resources?.firstBattleCleared) || this._clearedStageIds.length > 0;
        this._openingRedFaceShown = normalizeFlag(snapshot.resources?.openingRedFaceShown)
            || (snapshot.resources?.firstBattleCleared === undefined && this._clearedStageIds.length > 0);
        this._mentorGuideDone = normalizeFlag(snapshot.resources?.mentorGuideDone);
        this._firstBattleTicketGranted = (sameGame && this._firstBattleTicketGranted) || normalizeFlag(snapshot.resources?.firstBattleTicketGranted);
        this._yearEndDefenseYear = normalizeYearEndDefenseYear(snapshot.resources?.yearEndDefenseYear);
        this._yearEndDefenseResult = normalizeYearEndDefenseResult(snapshot.resources?.yearEndDefenseResult);
        this._mentorUnlockPromptShown = normalizeFlag(snapshot.resources?.mentorUnlockPromptShown);
        this._yearEndCeremonySeen = normalizeFlag(snapshot.resources?.yearEndCeremonySeen);
        this._yearSilverIncome = normalizeYearSilverIncome(snapshot.resources?.yearSilverIncome);
        this._lastCeremonyScore = normalizeLastCeremonyScore(snapshot.resources?.lastCeremonyScore);
        this._domesticLog = normalizeDomesticLog(snapshot.domestic);
        this._governanceEvent = normalizeGovernanceEvent(snapshot.governanceEvent);
        this._governanceBoosts = normalizeGovernanceBoosts(snapshot.governanceBoosts);
        this._seasonPersonality = normalizeSeasonPersonalityState(snapshot.seasonPersonality);
        this._seasonChronicle = normalizeSeasonChronicle(snapshot.seasonChronicle);
        this._chronicleArchive = normalizeChronicleArchive(snapshot.seasonChronicleArchive);
        this._lineageQueue = normalizeLineageQueue(snapshot.lineageQueue);
        this._factorFeedbackShownIds = normalizeFactorFeedbackShownIds(snapshot.factorFeedbackShownIds);
        this._lineage = normalizeLineageSlice(snapshot.lineage);
        this._worldStage = normalizeWorldStageSave(snapshot.worldStage);
        this._restoreIntel(snapshot);
        this._playerOriginId = typeof snapshot.playerOriginId === 'string' && snapshot.playerOriginId ? snapshot.playerOriginId : null;
        this._playerSeatId = typeof snapshot.playerSeatId === 'string' && snapshot.playerSeatId ? snapshot.playerSeatId : null;
        this._rivals = this._withRivalOfficers(normalizeRivalWorld(snapshot.rivals));
        this._hallMapSavedOwners = normalizeHallMapOwnership(snapshot.hallMapOwners);
        this._worldSave = normalizeWorldSaveFields(snapshot);
        this._eraStreak = 0;
        this._cityUpgradePrompted.clear();
        this._lordWorldEvents = [];
        // 上一份存檔的季事件佇列與諸侯答應暫存不可留到這一份
        this._worldEvents = createWorldEventQueue();
        this._pendingAlly = null;
        this._allyDroppedNotice = null;
        // 城主讀取順序：worldCities → 字串（worldCityOwners）→ 開局表
        const decodedOwners = decodeCityOwners(snapshot.worldCityOwners, startCityOwners(this.playerHallMapSeat));
        const loadedOwners = resolveCityOwnersOnLoad(this._worldSave, decodedOwners, (owners: CityOwnerMap) => materializeCityOwners(this.playerHallMapSeat, this._rivals.nations, owners), worldTableOn());
        if (loadedOwners.worldCities) this._worldSave = { ...this._worldSave, worldCities: loadedOwners.worldCities };
        this._cityOwnerCode = loadedOwners.ownerCode;
        setSavedWorldCities(this._worldSave.worldCities ?? null);
        // 上一份存檔發布的城主表不可留到這一份（大地圖讀 currentWorldTable 會先拿到它）
        publishWorldTable(null);
        this._mercenaries = normalizeMercenaryBundle(snapshot.mercenaries);
        this._loadMounts();
        if (this._postLoadHook) {
            try {
                await this._postLoadHook();
            } catch (error) {
                UCUFLogger.warn(LogCategory.DATA, '[GameSession] 讀檔後處理失敗，略過:', error);
            }
        }
        // 舊存檔裡已退役仍持虎符：只在記憶體收回，等玩家下一次正常存檔才寫回
        this._reclaimRetiredTallies();
        if (npcIdBackfilled) {
            // 讀檔途中不可在這裡 await save（會被讀檔閘門記成等待）：改記成讀完必寫一次
            if (this._loading > 0) this._loadMustWrite = true;
            else await this.save();
        }
        this._applying -= 1;
        this._emit(GAME_SESSION_EVENTS.Loaded, snapshot);
    }

    private async _commitDeck(): Promise<void> {
        if (this._autoSave && this._save) {
            await this.save();
        }
        this._emit(GAME_SESSION_EVENTS.DeckChanged, this.deck);
    }

    private _applyDiscoveryExp(source: DiscoveryExpSource, amount?: number): DiscoveryGain {
        const gain = gainDiscoveryExp({ level: this._discoveryLevel, exp: this._discoveryExp }, source, amount);
        this._discoveryLevel = gain.after.level;
        this._discoveryExp = gain.after.exp;
        return gain;
    }

    private _emitDiscoveryGain(gain: DiscoveryGain): void {
        if (gain.levelsGained > 0) {
            this._emit(GAME_SESSION_EVENTS.DiscoveryLevelChanged, gain);
        }
    }

    private _nurturingIds(): string[] {
        return (this._nurture?.getState().sessions ?? []).map((session) => session.childId);
    }

    private _requireSave(): SessionSaveService {
        if (!this._save) {
            throw new Error('[GameSession] 尚未設定存檔服務（setSaveService）');
        }
        return this._save;
    }

    private _emit(eventName: string, payload: unknown): void {
        this._events?.emit(eventName, payload);
    }

    /** 美女大會參賽名冊：他國女將的技能由基礎能力推算；玩家取生活技能等級最高的一位女將（沒有女將就不參加） */
    private _beautyContestInput(): { rivals: BeautyRivalEntry[]; player?: BeautyCandidate } {
        const rivals: BeautyRivalEntry[] = this._rivals.nations.filter((n) => !n.fallen && n.officerRoster).map((n) => ({
            nationId: n.id,
            candidates: (n.officerRoster?.officers ?? []).filter((o) => this.isAdultGeneral(o.generalId)).map((o) => ({
                generalId: o.generalId,
                female: this._generalTemplates.find((g) => g.id === o.generalId)?.gender === '女',
                skills: deriveStartSkills(DEFAULT_LIFE_SKILLS, { ...o.baseStats }).levels,
            })),
        }));
        const playerCandidates: BeautyCandidate[] = this._roster.getAll().filter((g) => g.gender === '女' && isAdultAge(g.age)).map((general) => percentView(general)).map((g) => ({
            generalId: g.id,
            female: true,
            skills: this._lifeSkills.levels(g.id, { str: g.str ?? 0, int: g.int ?? 0, lea: g.lea ?? 0, pol: g.pol ?? 0, cha: g.cha ?? 0 }),
        }));
        const player = pickBeautyEntrant(playerCandidates);
        return { rivals, ...(player ? { player } : {}) };
    }

    /** 舊檔缺欄位＝空；時鐘要先還原，過季的資料丟掉 */
    private _restoreIntel(snapshot: Pick<PlayerSaveSnapshot, 'intelBought' | 'falseIntel'>): void {
        const next = this.nextSeasonIndex;
        this.intelMemo.clear();
        this.falseIntel.clear();
        for (const memo of normalizeIntelBought(snapshot.intelBought, next)) this.intelMemo.set(intelKey(next, memo.report.nationId), memo);
        for (const planted of normalizeFalseIntel(snapshot.falseIntel, next)) this.falseIntel.set(planted.nationId, planted);
        this._rumorAftermath.clear();
        this._rumorOutcomes = [];
        for (const done of normalizeFalseIntel(snapshot.falseIntel, next - 1)) this._rumorAftermath.set(done.nationId, done);
    }

    /** 天下大勢季度演出（邏輯在 WorldStageDirector）：他國結算後抽事件、套效果、入佇列、發季度報告 */
    private _runWorldStage(foiledAttacks: ReadonlySet<string> = new Set()): void {
        const season = this._clock.state.totalSeasonsElapsed;
        const foiled = new Map<string, string[]>();
        const beauty = this._beautyContestInput(); // 抽完事件會改勢力，名次要用同一份名冊重抽
        const staged = runWorldStageSeason({ season, nations: this._rivals.nations, nationNames: Object.fromEntries(this._rivals.nations.map((n) => [n.id, nationDef(n.id)?.name ?? n.id])), mapOwners: this.hallMapOwners, save: this._worldStage, beauty, ...(this.falseIntel.size ? { revise: (events) => Array.from(this.falseIntel.values()).reduce((list, planted) => {
                const kept = applyFalseIntel(list, planted);
                if (planted.believed) foiled.set(planted.nationId, list.filter((e) => !kept.includes(e)).map((e) => e.kind));
                return kept;
            }, events) } : {}) });
        for (const planted of Array.from(this.falseIntel.values())) {
            if (planted.season !== season) continue;
            this._rumorAftermath.set(planted.nationId, planted);
            this._rumorOutcomes.push({ nationId: planted.nationId, believed: planted.believed, foiled: [...(foiledAttacks.has(planted.nationId) ? ['attack'] : []), ...(foiled.get(planted.nationId) ?? [])] });
        }
        this.falseIntel.clear();
        this.intelMemo.clear();
        // 諸侯聯姻提親不上門給未成年當家（提親事件本身沒有效果，拿掉不影響勢力結算）
        const out = this.isAdultHousehold() ? staged : { ...staged, inputs: staged.inputs.filter((e) => e.kind !== 'marriage') };
        this._rivals = { nations: out.nations };
        // 本季真的辦了大會且我方有派人：同一份輸入、同一季重抽結果相同，取我方名次
        if (out.inputs.some((e) => e.kind === 'beauty_show' && e.involvesPlayer)) {
            const mine = drawBeautyShow({ season, ...beauty })?.ranking.find((r) => r.side === 'player');
            if (mine) this.noteBeautyAward(mine.generalId, mine.rank);
        }
        this._stageRaiders = new Set(out.inputs.flatMap((e) => (e.kind === 'war' && e.targetNationId === PLAYER_LORD_ID && e.nationId ? [e.nationId] : [])));
        const done = finishWorldStageSeason(season, out.save, this._pushWorldEvents(out.inputs));
        this._worldStage = done.save;
        // 三國日報天下大勢段：本季事件交給日報輪流報（DailyWorldNews）
        this._dailyNews = { ...this._dailyNews, worldNews: storeSeasonWorldNews(done.report) };
        this._emit(GAME_SESSION_EVENTS.WorldSeasonReport, done.report);
    }

    /** 推入季事件總線並發出 WorldEventsQueued；空輸入不發事件（PROG-2-10480）；回傳本次入列的事件 */
    private _pushWorldEvents(inputs: readonly WorldEventInput[]): WorldEvent[] {
        if (inputs.length === 0) return [];
        const startSeq = this._worldEvents.nextSeq;
        this._worldEvents = enqueueWorldEvents(this._worldEvents, inputs);
        const payload: WorldEventsQueuedPayload = { events: this._worldEvents.events.filter((e) => e.seq >= startSeq) };
        this._emit(GAME_SESSION_EVENTS.WorldEventsQueued, payload);
        return payload.events;
    }
}
