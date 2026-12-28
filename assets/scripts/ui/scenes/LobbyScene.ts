import { hegemonNewsLines } from '../../core/systems/HegemonNews';
import { isAbducted, openingStoryFlagged } from '../../core/systems/OpeningStory';
import { openHegemonBorder } from '../coreux/HegemonBorderPopup';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import { openUnification } from '../coreux/UnificationPage';
import { siegeDefenseBody, siegeReportLines } from '../../core/systems/SiegeText';
import { rivalGrowthFlagged } from '../../core/systems/RivalGrowth';
import { openSiegeLost } from '../coreux/SiegeLostPopup';
import { cityTributeFlagged, cityTributeReportLines } from '../../core/systems/CityTribute';
import { rumorOutcomeLine } from '../../core/systems/RumorOutcome';
import { createSeasonMarkerFeed } from '../core/SeasonMarkerFeed';
import { saveFailedHintText, showSeasonUnsaved } from '../components/SaveFailedNotice';
import { featureIntroLabel, featureIntroOpened } from '../shared/FeatureIntroUi';
import { intelEchoes } from '../../core/systems/IntelEcho';
import { intelEchoFlagged } from '../coreux/IntelPurchaseModel';
import { lordExtraWrites, lordFixMode } from '../core/LordFixRules';
import { mentorReactionEnabled } from '../core/AcademyMentorReaction';
import type { DuplicateReservation } from '../../core/managers/GameSession';
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { coalesceSave } from '../../core/systems/CoalesceSave';
import { watchBattleSettlement } from '../components/BattleStuckNotice';
import { LifeWeekEntry } from '../life/cocos/LifeWeekEntry';
import { unnamedTacticName } from '../../core/systems/TacticFallbackName';
import { buildRematchEncounter, parseRematchId, rematchBaseId, rematchIdFor, type RematchConfig } from '../../core/systems/StageRematch';
import { outingCandidates } from '../../core/outing/OutingCandidates';
import { battleResumeEnabled } from '../../core/config/BattleResumeSwitch';
import { playerErrorText } from '../core/PlayerErrorText';
import { prefetchScreenSpecs } from '../core/LobbyScreenPrefetch';
import { tapGuard } from '../../core/systems/TapGuardCore';
import { resolveHeirOrigin } from '../../core/systems/nurture/AcademyHeirOrigin';
import { installOrientationAuto, installOrientationDebugHook, peekOrientation, peekOrientationManager, setOrientationReloadGate } from '../core/OrientationManager';
import { coverDeadline, lobbyCoverDeadline } from '../../shared/CoverDeadline';
import { installBuildUpdatePrompt } from '../components/BuildUpdatePrompt';
import { consumeOrientationReload, flushPendingOrientationReload, markOrientationBuilt, orientationReloadGaveUp, rebuildOnRotate } from '../core/OrientationSceneReload';
import { LobbyMoreButton } from './lobby/LobbyMoreButton';
import { dressCityHubSubMenu } from '../core/LobbyMaterialSkin';
import { LobbyCoreUxWire } from './lobby/LobbyCoreUxWire';
import { formatTallyLine } from '../../core/systems/TallyLineSpec';
import { LobbyRivalWire } from './lobby/LobbyRivalWire';
import { cityZhFallback } from '../../core/world/CityZhNames';
import { buildingText } from './lobby/LobbyCoreUxModel';
import { RotateToLandscapeOverlay } from '../core/RotateToLandscapeOverlay';
import { SCREEN_TIERS, findLandscapeOnlyHost, tierOf, isHallIdle, mayApplyHallOrientation, mayRotateDuringOpening, decideHallRotation } from '../core/ScreenOrientationTier';
import { confirmModalNodeName } from '../components/ConfirmModalLogic';
import { redrawsOnResize, withWidePageReturn } from '../core/SelfRedrawingScreens';
import { fitLandscapeHost } from '../core/PortraitScaleFit';
import { buildPortraitMissionSections, portraitMissionBadgeCount, type PortraitMissionSection } from '../core/LobbyPortraitMissionListData';
import { showSettingsAbout } from '../dev/SettingsAboutModal';
import { installUiKitShowcase } from '../dev/UiKitShowcase';
import { isQaSortieRequested } from '../../core/systems/QaBattleHooks';
import { houseLearningLevel, readHouseLearningState } from '../../core/systems/nurture/AcademyHouseLearning';
import { buildAcademyRunRecapText } from '../../core/systems/nurture/AcademyRunRecapWire';
import { getAcademyRival } from '../../core/systems/nurture/AcademyRival';
import { replacementFactOfBlocks, type ReplacementGeneralFact } from '../../core/systems/nurture/AcademyReplacementCandidateSource';
import { academyRunCountersOf, settleAcademyAchievements } from '../../core/systems/nurture/AcademyAchievementSettle';
import type { AcademyGrade } from '../../core/systems/nurture/AcademyGraduation';
import { academyTraitDisplayName } from '../core/AcademyChronicleText';
import { applyFinalAllocToGeneral, applyOugiFallback, finalAllocStateFor, generalStatsOf, resolveOugiFor, shouldOpenFinalAlloc, finalAllocSkillName } from '../../core/systems/nurture/AcademyFinalAllocApply';
import { heirArtsNotice, heirUltimateName, type HeirArtsGraduation } from '../core/HeirArtsNotice';
import { openAcademyFinalAllocOverlay } from '../core/AcademyFinalAllocOverlay';
import { studentHeroOf, studentShadowOf } from '../coreux/AcademyMobileArt';
import type { AcademyFinalAllocState } from '../../core/systems/nurture/AcademyFinalAllocation';
import { SceneLoadProgress, sceneLoadState } from '../../shared/SceneLoadProgress';
import { LobbyMountScheduler, normalizeLobbyMountConfig, type LobbyMountConfig, type LobbyMountEntry, type LobbyMountEnv } from '../core/LobbyMountScheduler';
// @spec-source → 見 docs/cross-reference-index.md
import { openingLetterBodyWithFunLine } from '../../core/systems/FunLineLibrary';
import { firstYearOpeningLetterBody, LETTER_REPLY_OPTIONS, letterReplyResponseOf } from '../../core/systems/OpeningLetter';
import { placeTutorialTarget } from '../core/OnboardingTargetHighlight';
import { dressOnboardingCard, moveOnboardingCardClear } from '../core/OnboardingCardSkin';
import { PRISONER_PLATES, QUICK_SORTIE_PLATES, SCOUT_PLATES } from '../core/BattlePopupMaterialPlan';
import { dressBattlePopup } from '../core/BattlePopupMaterialSkin';
import { onboardingActionIdAt, resolveTutorialTargets } from '../core/OnboardingTargetResolver';
import { onboardingCardStep } from '../core/OnboardingFlowController';
import { STREET_ENTRY_NODE } from '../core/FirstYearOnboardingCard';
import { SortieHintController } from '../core/SortieHintController';
import { SortieHintPulseView } from '../core/SortieHintPulseView';
import { findUcufNode } from '../core/UcufNodeLookup';
import { seasonPlateCard } from '../core/SeasonPlateCardModel';
import { mountSeasonPlateHit } from '../core/SeasonPlateHit';
import { amiTenLettersPending, type AmiLetterSource } from '../core/AmiLetterBagGate';
import { amiTenLettersJob } from '../coreux/AmiLetterBag';
import { ERA_SHIFT_TEXT, formatHegemonRise } from '../../core/systems/RivalRulerLines';
import { nationDef } from '../../core/systems/RivalNations';
import type { SkinSlot } from '../core/UISpecTypes';
import type { RivalRostersConfig } from '../../core/systems/RivalOfficers';
import { buildRivalOfficerSetup, type RivalOfficerSetupInput, type RivalSetupGeneral } from '../../core/systems/RivalOfficerSetup';
import { inspiredTacticName } from '../../core/systems/InspiredTacticMap';
import { skillNameOf } from '../../core/systems/skill/SkillCatalog';
import { parseLimitedPoolRates, parseLimitedPoolWindows } from '../../core/systems/LimitedPoolSchedule';
import { expandLimitedPoolRotations, parseLimitedPoolRotations } from '../../core/systems/LimitedPoolRotation';
import { _decorator, assetManager, AudioClip, BlockInputEvents, Button, Canvas, Color, Component, director, JsonAsset, Label, LabelOutline, Mask, Node, Sprite, SpriteFrame, sys, Texture2D, tween, Tween, UIOpacity, UITransform, Widget, resources, input, Input, EventKeyboard, KeyCode, game, Game } from 'cc';
import { view as ccView, Vec3 } from 'cc';
import { isChildSpeaker, pickChildLine } from '../../core/systems/HallChildLines';
import { MindRequestPanel } from '../components/mind/MindRequestPanel';
import { installAdaptiveResolution } from '../core/AdaptiveResolution';
import { createRotationCover, ROTATION_COVER_MAX_SEC, ROTATION_COVER_NAME } from '../kit/UiRotationCover';
import { clearHeldOpeningNotices } from '../core/HeldOpeningNotices';
import { computeSubMenuCenterX, LobbyHallScreenBinder, type HallActorTapView, type LobbyHallDockId } from '../core/LobbyHallScreenBinder';
import { hallFestivalIdOf, mainLobbyBackdropOf, resolveHallTheme as resolveHallSceneTheme, type HallThemeConfig } from '../../core/systems/HallTheme';
import { releaseLobbyBackgrounds, whenLobbyBackgroundsReady } from '../core/LobbyHallThemeNodeView';
import { LobbyBackdrop } from '../core/LobbyBackdrop';
import { gambitReplacesTerrain, gambitReplaceTexts, gambitHeldTexts, sceneGambitNotice } from '../core/HallSceneGambitText';
import type { HallSeasonFxConfig } from '../../core/systems/HallSeasonFx';
import type { HallStageDecor } from '../../core/systems/HallStageCrowdPose';
import type { HallMapEventCatalog } from '../../core/systems/HallMapEventMapper';
import { boardToHub, findCard, missionRowStatusText, type WallOfTheme } from '../mission/MissionBoardPresenter';
import { MISSION_BLOCK_TEXT, type MissionBlock } from '../../core/mission/MissionTypes';
import { missionContextOf } from '../mission/MissionContext';
import { MissionHallScreens } from '../mission/MissionHallScreens';
import { buildMissionDialogState, candidateOptions, intelGainFloatText, type MissionDialogState } from '../mission/MissionDetailPresenter';
import { hallMapEventsOf, type HallMapProvinceSource } from '../../core/systems/HallMapSeasonTurn';
import type { HallMapSourceEvent } from '../../core/systems/HallMapEventMapper';
import { buildHallMapOwnerMarks } from '../../core/systems/HallMapOwnership';
import type { HallStageLayout } from '../../core/systems/HallStagePlanner';
import { parseHallWanderData, spinePathFor, type HallWanderData } from '../../shared/lobby/wanderSupport';
import { filterStageable, INITIAL_WALKER_STATE, planHallWalkers, type WalkerPlanState } from '../../core/systems/HallWalkerPlan';
import { chibiPathOf } from '../life/LifeVenueFigureArt';
import { HallChatStore, parseChatBook } from '../../core/systems/HallChatLines';
import {
    createHttpChatBookFetcher,
    createLobbyDialogueProvider,
    parseCloudDialogueConfig,
    periodOfHour,
    pickDialogueLine,
    type LobbyDialogueContext,
    type LobbyDialogueEvent,
    type LobbyDialogueProvider,
} from '../../core/systems/LobbyDialogueProvider';
import { displayTitleOf } from '../../core/systems/HallStageFeed';
import type { HallStageCast } from '../../core/systems/HallStageDirector';
import { UIID, LayerType } from '../../core/config/UIConfig';
import type { GeneralConfig, GeneralDetailDefaultTab } from '../../core/models/GeneralUnit';
import type { GameTimeState } from '../../core/systems/GameClock';
import { services } from '../../core/managers/ServiceLoader';
import { percentStatOf } from '../../core/systems/StatLayers';
import { LifeProtoEntry } from '../life/cocos/LifeProtoEntry';
import { watchSkyDay } from '../life/SkyDayWatch';
import { idleHintEnabled, lastCampaignSeason, offerIdleHint, otherHintActive } from '../coreux/IdleHint';
import { keepsakeFactsOf, keepsakeShelfEnabled, liveKeepsakeStore, mountKeepsakeEntry } from '../coreux/KeepsakeShelf';
import { lastYearResolution, openYearWrapBook, yearWrapEnabled, type YearWrapBookView } from '../coreux/YearWrapBook';
import { PROPOSAL_REPLY_HINT } from '../../core/systems/RivalPlayerEvents';
import { pendingRivalProposal } from '../../core/systems/RivalProposals';
import { rivalProposalCard } from '../core/RivalProposalCardModel';
import { fullBleedSide } from '../core/FullBleedInsets';
import { coversHallBleed, sendHallBleed, setLobbyFrame } from '../core/HallBleed';
import { syncHallBleed } from './lobby/HallBleedSync';
import { LifeStreetEntryButton, openStreetFindPerson, LAYER_NODE as STREET_LAYER_NODE } from '../life/cocos/LifeStreetEntry';
import { LifeFindButton, type LifeFindButtonHandle } from '../life/cocos/LifeFindButton';
import { isDetailFindButtonVisible } from '../components/general-detail/DetailFindButtonRule';
import { FriendshipService } from '../../core/services/FriendshipService';
import { formatSeasonArrearsNotices, formatSeasonPayrollNotices, mergePayrollIntoSeasonSections, parseSeasonPayrollConfig, type SeasonPayrollConfig } from '../../core/economy/SeasonPayrollRule';
import { seasonEndListingLines } from '../../core/economy/GeneralAutoListing';
import { summarizeWarSeason } from '../../core/systems/WorldWarSummary';
import { mountWorldDigestEntry } from '../components/WorldDigestEntry';
import type { SeasonWorldReport } from '../../core/systems/WorldStageTypes';
import { seasonEndNpcBuyLines } from '../../core/economy/NpcMarketBuyer';
import { seasonEndGrainDelistLines } from '../../core/economy/GrainDepletionDelist';
import type { IUIManagedController } from '../../shared/interfaces/IUIInterfaces';
import { SceneName, TROOP_COUNTER_MAP } from '../../core/config/Constants';
import { IBattleEntryParams, DEFAULT_BATTLE_ENTRY_PARAMS, EncounterConfig, firstBattleOpensLoadout, isTutorialBattle, SortieLoadoutGate, shouldAskScoutBeforeSortie } from '../../shared/BattleEntryParams';
import { Weather } from '../../shared/CommonEnums';
import { attackNoticeLines, attackToastText, noteSeasonAttacks, unseenAttackCount } from '../../core/systems/LobbyAttackAlert';
import { validateBattleWeatherSeasonTable, type BattleWeatherSeasonTable } from '../../core/systems/BattleWeatherRoll';
import { resolveEncounterWeather } from '../../core/systems/BattleSharedWeather';
import type { WorldWeatherTable } from '../../core/systems/WorldWeather';
import worldWeatherJson from '../../../resources/data/world-weather.v1.json';
import { weatherPreBattleLine } from '../../core/systems/WeatherEffectText';
import { BattleTactic } from '../../core/config/Constants';
import { GeneralListComposite } from '../components/GeneralListComposite';
import { showConfirmModal } from '../components/ConfirmModal';
import { academyLobbyTips } from '../core/AcademyLobbyTip';
import { defaultKeyValueStore } from '../../core/api/remote/ServerLink';
import { lordAttackNoticeSeen, markLordAttackNoticeSeen } from '../../core/world/LordAttackNotice';
import type { SeenStorage } from '../../core/world/WarShowSeen';

const lordAttackMemory = new Map<string, string>();
import { reloadApp } from '../../core/services/SaveRestartRunner';
import { warnVolatileSaveOnce } from '../components/VolatileSaveNotice';
import { installSavePausedHint } from '../components/SavePausedHint';
import { remindEvictionOnce } from '../components/SaveEvictionNotice';
import { EVENT_SAVE_APPLY_FAILED } from '../../core/managers/CloudSaveSync';
import { isLoadTimeoutError, SESSION_LOAD_TIMEOUT_MS, withTimeout } from '../../core/utils/LoadTimeout';
import { GeneralDetailComposite } from '../components/GeneralDetailComposite';
import { canOpenSoulInject, SOUL_INJECT_REASON_I18N_KEY, soulInjectCandidatesFor, type SoulInjectCandidate } from '../../core/systems/SoulInjectCandidates';
import { EliteTroopCodexComposite, type EliteTroopCodexOpenPayload } from '../components/EliteTroopCodexComposite';
import { LobbyMissionDetailDialogComposite, type LobbyMissionActionKey, type LobbyMissionDetailDialogOpenPayload, type MissionGeneralOption } from '../components/LobbyMissionDetailDialogComposite';
import { missionText, type MissionTr } from '../core/HallDetailActionStates';
import { LobbyLeaderboardComposite, type LobbyLeaderboardOpenPayload } from '../components/LobbyLeaderboardComposite';
import { SeasonReportComposite, type SeasonReportOpenPayload } from '../components/SeasonReportComposite';
import { SandtableTerritoryComposite, type SandtableTerritoryOpenPayload } from '../components/SandtableTerritoryComposite';
import { LocalGachaService, type LocalGachaResultEntry } from '../../core/services/LocalGachaService';
import type { DestinyShopBlockReason } from '../../core/systems/DestinyShop';
import type { RewardGrantResult, RewardTallyView } from '../../shared/api/ApiCommands';
import { PlayerRosterService } from '../../core/services/PlayerRosterService';
import type { BloodlineStageAwakenedPayload, BloodlineStageCapRaisedPayload } from '../../core/managers/GameSession';
import { GAME_SESSION_EVENTS, GameSession, type AddGeneralsResult, type ClanPrestigeChangedPayload, type OathGiftGivenPayload, type ClanTierUpPayload, type DaughterAwaitingRoute, type MilestoneUpPayload, type CustomGoldFactorBornPayload, type LifeImprintedPayload, type RivalSeasonEventsPayload } from '../../core/managers/GameSession';
import { buildSageRemarks, remarkRandomOf } from '../../core/systems/SageRemarks';
import { SAGES } from '../../core/systems/SageDivination';
import { hallTimeLabelText, seasonDisplayText, seasonStartText } from '../core/SeasonTexts';
import { TreasuryStatusController } from '../core/TreasuryStatusController';
import { buildSandtableStatusLabel } from '../../core/systems/SandtableStatus';
import type { YearReport } from '../../core/systems/YearReport';
import { YearReportController } from '../core/YearReportController';
import { reflowMarriageProposal } from '../components/MarriageProposalReflow';
import { LobbyWindowQueue } from '../../core/systems/LobbyWindowQueue';
import { mountOpeningLetterPage } from '../components/OpeningLetterPage';
import type { OpeningLetterPageHandle } from '../components/OpeningLetterPage';
import { seasonWrapOf } from '../../core/systems/SeasonWrapFill';
import { LobbySeasonWrap, seasonWrapSettleOf, type SeasonWrapAdvanceResult } from './lobby/LobbySeasonWrap';
import { mountSeasonWrapPage } from '../season-wrap/SeasonWrapPage';
import { uiString } from '../kit/UiKitNodes';
import { unwatchedCeremonyYear } from '../../core/systems/YearEndSettlement';
import { renderYearReportPage } from '../components/YearReportPage';
import { isStageUnlocked } from '../../core/systems/StageChainProgress';
import { FIRST_YEAR_ENTRUSTED_CHILD, firstYearCurrentStages, firstYearFlowConfig, visibleStages, firstYearStageProtection, FIRST_YEAR_WINTER_RAID_ID } from '../../core/systems/FirstYearFlow';
import { saveBattleControlPrefs } from '../../core/systems/BattleSettingsView';
import { DEFAULT_YEAR_END_DEFENSE, isYearEndRolloverPending, parseYearEndDefenseConfig, YEAR_END_RESUME_MOUNT_IDS, strongestInvader, yearEndDefenseTierFor, type YearEndDefenseConfig } from '../../core/systems/YearEndDefense';
import { isStageSeasonOpen, parseStageSeasonSchedule, seasonLockedHint, stageOpenSeason, type StageSeasonSchedule } from '../../core/systems/StageSeasonSchedule';
import { buildBattlefieldReconForEncounter } from '../../core/systems/BattlefieldRecon';
import { buildEnvScoutLines } from '../core/EnvScoutPresenter';
import { lifespanCommandForBattleKind } from '../../core/systems/LifespanWiring';
import { createSortieState } from '../../core/systems/SortieDeploy';
import { resolveEnemyReserve } from '../../core/systems/QuickResolveGate';
import type { UnveilingEvent } from '../../core/systems/Unveiling';
import { type AgingEvent } from '../../core/systems/GeneralAging';
import { ownedLivingGenerals } from '../core/OwnedRosterSource';
import type { NurtureAction } from '../../core/systems/NurtureSystem';
import { TRAINING_KINDS } from '../../core/systems/NurtureSystem';
import { MENTOR_DECK_SIZE } from '../../core/systems/MentorDeck';
import { attachSupportToCards, MENTOR_POOL_ID, parseSupportCatalog, SupportCatalog } from '../../core/systems/MentorSupportCatalog';
import { friendMentorCard } from '../../core/systems/NpcFriendMentor';
import { NurtureFlowController } from '../core/NurtureFlowController';
import { VitalityPillController } from '../core/VitalityPillController';
import { MentorCardDetailController } from '../core/MentorCardDetailController';
import { GeneralVersionGalleryController } from '../core/GeneralVersionGalleryController';
import { HonorWallCollectionController } from '../core/HonorWallCollectionController';
import { isUnderCover, setNodeDrawn } from '../core/DrawVeil';
import { holdsLobbyPopups, holdsLobbyToasts, isLobbySubpageOpen, isFullscreenPageOpen, isLobbyPanelNode, isLobbyPanelOpen, LOBBY_OVERLAY_NODE_NAMES } from '../core/FullscreenPageGate';
import { installLeftoverCheck } from '../core/LeftoverCheckCc';
import { missionScreenOpen, offerMayOpen, streetEntryGate, year1BarStep } from '../core/LobbyOverlayRules';
import { buildYearEndHonorRecord, migrateHonorWallSaveSlice } from '../../core/systems/HonorWallModel';
import type { GeneralVersionRecord } from '../../core/models/GeneralVersion';
import { GALLERY_GROUP_SLOTS } from '../../core/systems/GeneralVersionGallery';
import { galleryInputsFromGenerals } from '../../core/systems/ProvisionalGeneralVersions';
import { buildFactorHexView, factorHexInputsFromGenes, newlyLitFactorColors, type FactorHexInput } from '../../core/systems/FactorHexPanel';
import { FactorHexGraphic } from '../components/FactorHexGraphic';
import type { MentorCardData, MentorCardTab } from '../../core/systems/MentorCardTabs';
import { applyFlowView, applyNurtureFlowView } from '../core/NurtureFlowViewApplier';
import { KaimengPopupController, kaimengDue } from '../core/KaimengFlowController';
import { kaimengPopupSources, type KaimengHostSource } from '../core/KaimengHostData';
import { BondingSetupController } from '../core/BondingSetupController';
import { withBreedFallback, type BreedTextLookup } from '../core/BreedingTexts';
import { BloodlineTreePanel } from '../panels/BloodlineTreePanel';
import { JobChangeController } from '../core/JobChangeController';
import { jobChangeEntryState, JOB_CHANGE_ENTRY_LABEL } from '../../core/systems/JobChangeEntry';
import type { JobWiringGeneral } from '../../core/systems/JobChangeWiring';
import { OverlayCandidate, pickTopOverlay } from '../core/OverlayStack';
import { bindLobbyShowToast, bindUiBackRequested, requestUiBack } from '../core/LobbyGlobalEventBridge';
import { autoDomesticLine, DomesticPanelController } from '../core/DomesticPanelController';
import { DomesticMainModel } from '../core/DomesticMainModel';
import { domesticSessionDeps } from '../core/DomesticSessionDeps';
import { DomesticScreenBinder } from '../components/DomesticScreenBinder';
import { FAST_FORWARD_MAX_SEASONS, FAST_FORWARD_REASON_TEXT, fastForwardSeasons } from '../../core/systems/SeasonFastForward';
import { BREEDING_MIN_AGE } from '../../core/systems/BreedingSystem';
import { JOB_CHANGE_MIN_AGE } from '../../core/systems/JobChange';
import { borrowGeneralPortrait, borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { PortraitBorrows } from '../core/PortraitBorrows';
import { borrowInto, dropSpriteBorrow } from '../core/AvatarBorrows';
import { bindAvatarTalk, setAvatarTalkProvider, showAvatarBubbleText, showAvatarTalk } from '../core/AvatarTalkBubble';
import { LobbyAvatarTalkController } from '../core/LobbyAvatarTalkController';
import { tryHallPairTalk } from '../core/HallPairTalkRunner';
import { LobbyMountNoticeController } from '../core/LobbyMountNoticeController';
import { LobbyRankingBoardController } from '../core/LobbyRankingBoardController';
import { LobbyRankingBoardView } from '../../core/systems/annual_ranking/LobbyRankingBoardView';
import { skipRecruitIntros, startFunLobbyDirector, tellRecruitIntro } from '../fun/FunLobbyDirector';
import { SeasonNewsPopup, type SeasonNewsView } from '../components/SeasonNewsPopup';
import { settleEntrustedChild } from './lobby/FirstYearEntrust';
import { LobbyEventModals } from './lobby/LobbyEventModals';
import { SeasonPopupSkipButton } from '../components/SeasonPopupSkipButton';
import { AUTO_POPUP_CAP, AutoPopupRun, SeasonPopupQueue, YEAR_CHANGE_POPUP_CAP, type AutoPopupStep, canOfferSkipAll, planSeasonFrontPopups, type SeasonPopupKind } from '../../core/systems/SeasonPopupQueue';
import {
    DEFAULT_SEASON_NEWS_RULES, buildSeasonNews, collectSeasonNewsFacts, parseSeasonGazettePool, parseSeasonNewsRules, seasonJournalStamp, seasonNewsSpokenLine, formatSeasonNewsHeadline,
    type SeasonGazettePool, type SeasonNewsRules,
} from '../../core/systems/SeasonNews';
import { buildSeasonReportPanelTexts, SEASON_REPORT_ACTIONS_LABEL_PATH, SEASON_REPORT_POPULATION_LABEL_PATH, SEASON_REPORT_HALL_LABEL_PATH } from '../../core/systems/SeasonReportPanel';
import { popupVoiceOf } from '../../core/systems/PopupSpeakerLine';
import {
    buildPinnedMissions, fallbackLineKey, missionContextKey, resolveCardLines, MISSION_LINE_TIMEOUT_MS,
    type HallMissionReportCard, type HallMissionReportCardWithLine,
} from '../../core/mission/MissionReactionCards';
import { setPlaceholderBackdropVisible } from '../core/PlaceholderBackdrop';
import { RELATION_GRAPH_SLOTS, RelationGraphController } from '../core/RelationGraphController';
import { RelationGraphRenderer } from '../core/RelationGraphRenderer';
import { overflowToastText } from '../../core/systems/MentorOverflow';
import { AGING_CIVIL_LINE } from '../../core/systems/PeakCurve';
import { DISPATCH_MAX_ROWS, JournalHubController, OFFLINE_INTERACTION_MAX_LINES } from '../core/JournalHubController';
import { journalSummaryText, type JournalTextLookup } from '../core/JournalTexts';
import { GeneralJournalController } from '../core/GeneralJournalController';
import { BattleReviewController } from '../core/BattleReviewController';
import { TournamentPanelController, tournamentSeasonCardLines } from '../core/TournamentPanelController';
import { buildTournamentPrepHints, TOURNAMENT_PREP_TABLE } from '../../core/systems/TournamentPrepHints';
import { extremeRewardToast, extremeTaskFlowView } from '../core/ExtremeTaskPanelController';
import { dispatchClickMessage, dispatchSettleToast } from '../../core/systems/DispatchCatalog';

/** 倉庫擴容費用：規格（doc_spec_0017）只寫「付費或任務解鎖」，暫定每次 5000 黃金 */
import type { SeasonAdvancedPayload } from '../../core/managers/GameSession';
import { peekSeasonWorldNews } from '../../core/world/SeasonWorldNews';
import { publishWorldTable, worldTableCityCounts, worldTableView } from '../../core/world/CityStartOwners';
import { bloodlineBirthLines } from '../../core/systems/BloodlineBirthLines';
import type { DiscoveryGain } from '../../core/systems/DiscoveryProgress';
import { discoveryPhaseUnlockLines } from '../../core/systems/DiscoveryProgress';
import { factorAwakeningLines, type FactorAwakenedEvent } from '../../core/systems/FactorAwakening';
import { GACHA_SHOWCASE_TOAST_KEY, showcaseBannerLines } from '../core/GachaShowcaseBanner';
import { femaleSourcePresentationOf } from '../../core/systems/FemaleSourcePresenter';
import { daughterComingOfAgeToast, type DaughterRoute } from '../../core/systems/DaughterComingOfAge';
import { DaughterRoutePopupController } from '../core/DaughterRoutePopupController';
import { MarriageProposalPopupController } from '../core/MarriageProposalPopupController';
import { HallBoardPanelController } from '../core/HallBoardPanelController';
import { hallPlayerOf, officerPromotionScriptLines, OFFICER_ERA_KEPT_LINE } from '../../core/systems/OfficerSnapshot';
import { loadLobbyHub } from '../../core/systems/HallMissionBoardPresenter';
import { officerDisplayOf } from '../../core/systems/OfficerDisplay';
import type { ZhTr } from '../../shared/ZhTr';
import { LOBBY_ACTION_NOT_OPEN_TEXT, LOBBY_CATEGORIES, LOBBY_SUB_SLOTS, actionAt, lobbyActionName, buildLobbyCityHubView, categoryButtonId, computeSubMenuLayout, SUB_MENU_BTN_W, SUB_MENU_BTN_W_PORTRAIT, SUB_MENU_MAX_W, cityHubCityInput, nextCityHubView, toggleCategory, categoryShortcut, type LobbyActionId, type SubMenuLayout, type LobbyCategoryId } from '../core/LobbyCityHubController';
import { parseCityProfileFile, type CityProfile } from '../../core/city/CityProfile';
import cityProfilesJson from '../../../resources/data/city-profiles.provisional.json';
import { mountNurtureHub, type NurtureHubHandle } from '../components/NurtureHubPage';
import { isAcademyClosedThisYear } from '../core/FirstYearAcademyGate';
import { buildOrDiscard } from '../../core/utils/BuildOrDiscard';
import { countPendingFate, type NurtureHubAction } from '../core/NurtureHubModel';
import { watchHubReturn } from '../core/NurtureHubReturn';
import { nurtureGraduationRows } from '../core/NurtureGraduationView';
import { pageSliceOf } from '../core/FixedSlotPager';
import { MentorHoldingsController } from '../core/MentorHoldingsController';
import { MentorBorrowController } from '../core/MentorBorrowController';
import { GraduationRecordController } from '../core/GraduationRecordController';
import { AcademyGraduationController } from '../core/AcademyGraduationController';
import { AcademyGradResultPage } from '../coreux/AcademyGradResultPage';
import { AcademyGradSeqPage } from '../coreux/AcademyGradSeqPage';
import { AcademyRivalPage } from '../coreux/AcademyRivalPage';
import { AcademyFestivalPage } from '../coreux/AcademyFestivalPage';
import { AcademyEventPage } from '../coreux/AcademyEventPage';
import { AcademyFestivalReward } from '../coreux/AcademyFestivalReward';
import { AcademyResonanceReward } from '../coreux/AcademyResonanceReward';
import { ACADEMY_TACTIC_TIER_TABLE } from '../../core/systems/nurture/AcademyGraduationPurchase';
import { AcademyFlowController } from '../core/AcademyFlowController';
import { AcademyReplacementNoticeHost, ACADEMY_REPLACEMENT_NOTICE_HOST_NAME } from '../core/AcademyReplacementNoticeHost';
import { mountAcademyReplacementNoticeSurface } from '../core/AcademyReplacementNoticeMount';
import { academyReplacementStorageOf, isAcademyMentorNoticeUrlOn } from '../core/AcademyReplacementRound';
import { OutingFlow } from '../outing/OutingFlow';
import { resultToDelta, type StatDelta } from '../../core/outing/OutingWriteback';
import { retreatDelta, retreatEventMorale, voluntaryRetreatDelta } from '../../core/outing/OutingRetreat';
import { outingRewardPlan, type OutingRewardPlan } from '../../core/outing/OutingRewardPlan';
import { seasonWorkReportLines } from '../../core/life/work/SeasonWorkReport';
import { clearInflight, forcedCloseSettle, peekInflight, saveInflight } from '../../core/outing/OutingInflight';
import { resolvePendingOnResume } from '../../core/outing/OutingBoxGate';
import { outingTabGuard } from '../../core/outing/OutingTabLock';
import { installSeasonFriendshipFullToast } from '../components/SeasonFriendshipFullToast';
import { outingInflightStore } from '../../core/api/clientstorage/OutingInflightStorage';
import { createBorrowRecorder, createKidQuoteDeps, createSupportFormationInput, npcFriendSnapshots } from '../core/AcademyFlowWiring';
import { academyWhimsyConfig } from '../../core/systems/nurture/AcademyWhimsy';
import { ACADEMY_KID_QUOTE_TRIGGER_JSON, normalizeKidQuoteTriggerConfig } from '../../core/systems/nurture/AcademyKidQuoteTrigger';
import { normalizeAcademyBorrowGroupRules } from '../../core/systems/nurture/AcademyBorrowCandidates';
import { normalizeAcademyBorrowRules } from '../../core/systems/nurture/AcademyBorrowedSupport';
import { buildAcademyWhimsyCollectionDef } from '../../shared/collection/AcademyWhimsyCollection';
import { parseQaAcademyParams } from '../core/AcademyQaFastForward';
import { fastForwardFamily, parseQaFamilyParams } from '../core/FamilyQaFastForward';
import { AcademyApiClient } from '../core/AcademyApi';
import { ancestralInheritToastText, newAncestralInheritViews } from '../core/AcademyInheritView';
import { firstYearYouthCandidates, firstYearYouthVisitor } from '../core/FirstYearAcademy';
import { buildAcademyEmptyGuardViewState, sessionAcademyCandidateAges, type AcademyEmptyGuardViewState } from '../core/AcademyEmptyGuardView';
import { academyEnrollRules } from '../../core/systems/nurture/AcademyEnrollRules';
import { ClanShrineController } from '../core/ClanShrineController';
import { ChildGrowthPopupController, growthParentId, type ChildGrowthResolveOutcome } from '../core/ChildGrowthPopupController';
import { isTenYearTrialPreviewOn, isTrialAge, TrialRewardLedger } from '../../core/systems/TenYearTrialFlow';
import { readTrialStatsFrom } from '../../core/systems/TenYearTrialFeedback';
import { previewSearch } from '../../core/systems/PreviewUrl';
import { loadTrialConfig, deriveTrialSeed } from '../../core/systems/TenYearTrialConfig';
import trialConfigJson from '../../../resources/data/ten-year-trial.json';
import trialEnrollDataJson from '../../../resources/data/ten-year-trial-enroll.json';
import { makeTrialEnrollHooks, type TrialEnrollBonusData, type TrialEnrollHooks } from '../../core/systems/TenYearTrialEnrollBonus';
import { mountTenYearTrialPage, type TenYearTrialPageHandle } from '../core/TenYearTrialPage';
import { paintChildGrowthArt } from '../core/ChildGrowthPopupArt';
import { BloodlineGraph } from '../../core/services/BloodlineGraph';
import type { FamilyChildLedgerResult, FamilyInfantCareResult, FamilyPatInfantResult, FamilyPrenatalBlessingResult, FamilyPrenatalStatusResult, FamilyGrowthEventsResult, FamilyResolveGrowthEventResult, FamilyTalkToChildResult } from '../../shared/api/ApiCommands';
import { claimToddlerBond, normalizeToddlerPool, TODDLER_POOL_JSON } from '../../core/fun/FunToddlerBark';
import { oathGiftLine } from '../../core/systems/BloodlineOathGift';
import { oathMatchmakerBonus, oathMatchmakerLine } from '../../core/systems/MarriageOathMatchmaker';
import { SeasonEventPopupController } from '../core/SeasonEventPopupController';
import type { SeasonEventModalHost } from '../core/SeasonEventModalHost';
import { Year2LetterDesk, year2LetterSurface } from './lobby/Year2LetterDesk';
import { canShowSeasonChronicle, SeasonChroniclePopupController } from '../core/SeasonChroniclePopupController';
import { holdDailySubsidyNotice, peekDailySubsidyNotice, releaseDailySubsidyNotice, shouldPresentDailySubsidy } from '../core/DailySubsidyPopupGate';
import { LineageMilestonePopupController } from '../core/LineageMilestonePopupController';
import { FactorInheritFeedbackPopupController } from '../core/FactorInheritFeedbackPopupController';
import { AcademyLineBank } from '../../core/dialogue/AcademyLineBank';
import { createResourcesLifeSkillLineLoader } from '../../core/dialogue/LifeSkillLineLoader';
import { ACADEMY_LINES_PATH } from '../../core/dialogue/AcademyLineBank';
import { QuickSortiePopupController, resolveQuickSortie, type QuickSortieRequest, type QuickSortieResolution } from '../core/QuickSortieController';
import { FIELD_AUTO_BATTLE_JOURNAL } from '../../core/systems/OfflineBattleSnapshot';
import { cityEncounterDef, type ChronicleTrigger } from '../../core/systems/SeasonChronicle';
import { isReturnFromBattle, clearReturnFromBattle, entryPopupAction } from '../../core/systems/PostBattleQuietGate';
import { gateUnfinishedBattle, type UnfinishedGate } from '../../battle/views/BattleResumeSession';
import { buildChronicleDigestNote, buildDailyDigestNote, buildMissionDigestNote, buildSheetDigestNote, buildWrapDigestNote, planSeasonAdvanceFlow, seasonOutcomeCues, type SeasonDigestNote } from '../../core/systems/SeasonDigest';
import { digestText, SEASON_DIGEST_TEXTS } from '../components/mind/SeasonDigestView';
import { SeasonPassController } from '../core/SeasonPassController';
import type { AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { mentorBorrowRows, type MentorBorrowRow } from '../core/MentorBorrowView';
import { OfficerPanelsController } from '../core/OfficerPanelsController';
import { BLOODLINE_VIGNETTE_CELL_COUNT, bloodlineVignetteOpenLabel, bloodlineVignetteViewOf } from '../core/BloodlineVignetteText';
import { installOfficerTierTable, type OfficerTierRow } from '../../core/systems/OfficerTierTable';
import { fitSpanInside, pityLabelLeft } from '../core/GachaFitRules';
import { MENTOR_TEN_PULL_TICKETS } from '../../core/systems/SupportTicketSources';
import { shouldShowMentorUnlockPrompt } from '../../core/systems/MentorGuidance';
import { buildPromotionHallGuide, buildRankUnlockPopupView, installOfficerFeatureUnlocks, lobbyActionLock, type LobbyActionLock, lockedActionToast, nextRankPreviewLine, PromotionHallGuide } from '../../core/systems/OfficerFeatureUnlocks';
import { buildLockReason, lockReasonText } from '../../core/systems/Year1ProgressHint';
import { loadRecruitLine } from '../../core/dialogue/RecruitLineSpeech';
import { meetLookupFrom } from '../../core/dialogue/FirstYearMeetLines';
import { seeGeneralFirstMet } from '../../core/dialogue/FirstMeetLobby';
import { playYouthMeetsBeforeSummer } from '../coreux/FirstYearMeetPage';
import type { RecruitLineSituation } from '../../core/dialogue/RecruitLineService';
import { LobbyGuideQueue, type LobbyGuideItem } from '../core/LobbyGuideQueue';
import { MATCHMAKER_FIRST_VISIT_SPEECH, MATCHMAKER_SPRING_VISIT_SPEECH } from '../../core/systems/MatchmakerGuideManager';
import { MatchmakerDialogPresenter } from '../family/MatchmakerDialogPresenter';
import { openMatchmakerDialog } from '../family/MatchmakerDialog';
import { GUEST_WINE_KEY, GUEST_WINE_TEXT, HOUSEHOLD_MINOR_KEY, HOUSEHOLD_MINOR_TEXT, HOUSEHOLD_WINE_KEY, HOUSEHOLD_WINE_TEXT } from '../../core/systems/AdultGate';
import type { MatchmakerOfferNotice } from '../../core/managers/GameSession';
import { installSageProgressTable } from '../../core/systems/SageFavor';
import { installSandtableTerritories, sandtableTerritories } from '../../core/systems/SandtableTerritories';
import { installSandtableEffects, parseSandtableEffects, sandtableEffectTable, sandtableEntryState, sandtableYearLocked, type SandtableEffectTable } from '../../core/systems/SandtableEffects';
import { openSandtableFlagPage, openSandtableGuide, sandtableV2Enabled } from '../coreux/SandtableFlagPage';
import { OFFICER_PROMOTION_FREEZE_TIMING, officerPromotionFreezeTitles, officerPromotionNoticeOf, officerPromotionRewardTotal } from '../../core/systems/HallMissionSettlement';
import { playTitleFreeze } from '../core/TitleFreezeOverlay';
import type { LobbyHub } from '../../core/systems/LobbyHubSchema';
import { HALL_EMPTY_THEME_CATALOG, resolveHallTheme, type HallThemeFrame } from '../../core/systems/LobbyThemeResolver';
import type { HallBoardKey } from '../../core/systems/HallMissionBoard';
import { MercenaryPanelController, MERC_PANEL_MAX_ROWS, fallenOwnerLabel } from '../core/MercenaryPanelController';
import { OathHallController, OATH_HALL_MAX_ROWS, oathHallText } from '../core/OathHallController';
import { rivalRulerIds } from '../../core/systems/FallenOfficerMarket';
import { rarityOfTemplate } from '../../core/systems/MercenaryRoster';
import { buildOathRitual, oathText, swornPartnerOf, type OathRitualStep } from '../../core/systems/MercenaryOath';
import { RED_FACE_SHOW_MAX_ROWS, RedFaceGalleryController, RedFaceShowcaseController, RedFaceShowcaseDeps, toRedFaceTabFlowView } from '../core/RedFaceShowcaseController';
import { GACHA_NODES, GACHA_POOL_INDEX, GACHA_POOLS, GachaPoolDef, RED_FACE_SECTION_ROW_BUTTON } from '../core/GachaScreenNodes';
import { LocalGachaApi } from '../../core/gacha/LocalGachaApi';
import { migrateLegacyPity } from '../../core/gacha/GachaPityMigration';
import { PREVIEW } from 'cc/env';
import { previewOnlySearch } from '../../core/systems/PreviewUrl';
import { gachaRewardEnabled, limitedHardPityEnabled } from '../../core/gacha/GachaRewardFlag';
import { RewardGachaPort, type RewardGachaPullOutcome } from '../../core/gacha/RewardGachaPull';
import { supportCardItemMembers } from '../../core/gacha/SupportCardGachaView';
import { buildRateTableRows } from '../../core/gacha/GachaRateTable';
import { findSupportCard } from '../../shared/support/SupportCardConfig';
import { buildRewardPools, currencyPoolIdsOf, legacyPityPoolsOf, legacyPoolIdsOf, type RosterMember } from '../../shared/reward/RewardRoster';
import { GachaWalletPort } from '../../core/api/localserver/GachaWalletPort';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { ItemListResult } from '../../shared/api/ApiCommands';
import type { MentorCard } from '../../core/models/MentorCard';
import { mergeMentorCards, supportRowsAsMentorCards } from '../../core/systems/SupportCardMentorBridge';
import { ADMISSION_TOKEN_ID } from '../../shared/item/ItemConfig';
import { gachaCostFor, parseGachaMainPools, pickPullCurrency, type GachaApi, type GachaCurrencyId, type GachaMainPoolConfig, type GachaWalletDto } from '../../core/gacha/GachaApi';
import { gachaApiView, gachaAutoSizeNodes, gachaHeroIdOf, gachaLoadingView, gachaWalletLabelTexts } from '../core/GachaApiTexts';
import { gachaPityTargetKey, pityProgressLine } from '../../core/systems/GachaPoolGuide';
import { buildPoolDetailRows, summonRateRow, checkGachaAffordable, describeGachaSpend, planGachaButton, syncMainPoolCosts, type GachaButtonKind } from '../../core/gacha/GachaButtonRules';
import { GachaSpendConfirmGate } from '../../core/gacha/GachaSpendConfirmGate';
import { describeRedFacePayment, pickRedFaceCurrency } from '../../core/systems/GachaCurrency';
import { buildInstructorRatePage, instructorRatePageEnabled } from '../../core/gacha/InstructorRatePage';
import { cardsInPool, type InstructorCardsFile } from '../../core/gacha/InstructorCardCatalog';
import type { InstructorGachaRules } from '../../core/gacha/InstructorGachaRules';
import { bindGachaPoolDetail, syncInstructorRateEntry, setGachaTexts, textLabelOf, updateGachaWalletStrip, raiseGachaWalletStrip, createGachaPlainButton } from '../core/GachaScreenExtras';
import { dressGachaPage } from '../core/PremiumPageSkin';
import { currentScreenCssScale } from '../core/ReadableText';
import { GachaPoolSwitcher } from '../core/GachaPoolSwitcher';
import { InstructorGachaController } from '../core/InstructorGachaController';
import { INSTRUCTOR_GACHA_RESULT_POOL_ID, routeQuote, composePullPort } from '../../core/gacha/InstructorGachaScreen';
import { PORTRAIT_GALLERY_PAGE_SIZE } from '../core/PortraitGallery';
import { FaceMarks, PORTRAIT_FRAME_SPEC, PortraitBodyCenterDoc, PortraitFrameSpec, SHOWCASE_ROW_PORTRAIT_SPEC, buildPortraitHeadReference, fitPortraitByHead, fitPortraitInFrame, fitSilhouetteToFrame, mergeBodyCenters } from '../core/PortraitFrameFit';
import { LobbyOpeningPanels } from '../core/LobbyOpeningPanels';
import { INTRO_TICK_SEC, OpeningIntroController } from '../core/OpeningIntroController';
import { InitialShowcaseController } from '../core/InitialShowcaseController';
import { PortraitSwapGuard } from '../core/PortraitSwapGuard';
import { INITIAL_SHOWCASE_ENTRIES, youthShowcaseEntries, type InitialShowcaseEntry } from '../../core/systems/InitialGeneralShowcase';
import { isFirstYearReworkOn } from '../../core/systems/FirstYearFlow';
import { recruitLinePath } from '../../core/dialogue/RecruitLineService';
import { isFirstYearPopupCapOn, lobbyPopupBudget } from '../../core/systems/LobbyAutoPopupBudget';
import { INVITE_VENUE_ID, inviteModelOfHeroine, inviteVisibleFromStory, invitePopupOpen, OPENING_STORY_STAGE_ID, openingHeroineOf, openingSeenId, openingStoryFlagged, shouldClearInviteVisitAfterAdvance } from '../../core/systems/OpeningStory';
import { letterHintVisible, letterLineFor, nextAfterInviteClosed, nextAfterLobbySync, openingLetterFlagged } from '../../core/systems/OpeningStory';
import { shouldClearInviteRoute } from '../../core/systems/OpeningTofuCompletion';
import { openingInviteVisit, openOpeningInviteCard, relayoutOpeningInviteCard, resetOpeningInviteVisit } from '../life/cocos/OpeningInviteCard';
import { openOpeningLetterHintCard, relayoutOpeningLetterHintCard } from '../life/cocos/OpeningLetterHintCard';
import { createNewPlayerOpeningFlow, INTRO_PANELS, OPENING_INTRO_DONE, SHOWCASE_DONE_EVENT, shouldMountOpeningFirst, introPanelsFor } from '../../core/systems/NewPlayerOpening';
import { OPENING_BEAUTY_POOL_ID, openingBeautyCandidates } from '../../core/systems/OpeningBeauty';
import type { OpeningFlowController } from '../../core/systems/OpeningFlowController';
import type { GachaConfig } from '../../core/models/GachaConfig';
import { normalizeGachaPoolType } from '../../core/models/GachaConfig';
import type { RedFaceCardLike } from '../../core/systems/RedFaceShowcase';
import { parseRedFaceCopy, redFaceTravelCopy } from '../../core/systems/RedFaceCopy';
import { validateSupportPool } from '../../core/systems/SupportPoolValidator';
import type { DomesticTaskId } from '../../core/systems/DomesticTasks';
import { parseDomesticUx } from '../../core/systems/DomesticGovernorView';
import { ITEM_JOB_CHANGE_ORDER, ITEM_TRIAL_TICKET } from '../../core/systems/PlayerInventory';
import { ITEM_ORACLE_TOKEN, ITEM_WOOD } from '../../core/systems/ItemDef';
import { JOB_CHANGE_ORDER_OFFER } from '../../core/systems/ItemShopPricing';
import { PrisonerDisposalController } from '../core/PrisonerDisposalController';
import { uiConfirm } from '../kit/UiPopup';
import { sceneArtPath } from '../../core/life/LifeSceneArt';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { battleTr } from '../../core/managers/BattleTr';
import { isOnboardingComplete } from '../../core/systems/OnboardingTutorial';
import { prisonMenuView } from '../core/LobbyPrisonEntry';
import { PrisonCellPanel, type PrisonCellButtonBinding } from '../core/PrisonCellPanel';
import { PRISON_PAGE_SIZE } from '../core/PrisonCellController';
import { dressPortraitPopup } from '../core/PortraitPopupSkin';
import { DUPLICATE_INFUSION_VALUE, infusionTargetsOf, rebirthTargetsOf, splitOwnedDuplicates, starUpTargetsOf, type DuplicatePullChoice, type DuplicatePullEntry } from '../core/DuplicatePullPopupController';
import { buildLobbyScout, ScoutPanelController, type LobbyScout, scoutTroopsOf } from '../core/ScoutPanelController';
import { resolveOwnedTacticIds } from '../../core/systems/ScoutGapOwners';
import type { TacticCounterTagTable } from '../../core/systems/LoadoutCheck';
import { battleIntelligenceOf, COMMON_TACTIC_ID, SORTIE_MIN_AGE } from '../../core/systems/BattleRoster';
import { DEFAULT_AUTOFILL_RULES, parseAutofillRules, type TacticAutofillRules } from '../../core/systems/TacticAutofill';
import { buildScoutAutofillHooks, effectiveTacticSlots } from '../core/ScoutAutofillBinding';
import { spiritSlotViewOf } from '../../core/systems/SpiritSlotState';
import { DestinyShopController } from '../core/DestinyShopController';
import { SupportExchangePage } from '../coreux/SupportExchangePage';
import { exchangeSupportCard, loadSupportExchange } from '../../core/gacha/SupportExchange';
import { INSTRUCTOR_CARD_ART_MAP_JSON, type InstructorCardArtEntry } from '../../core/systems/InstructorCardArt';
import { dressDestinyShopPortrait, releaseDestinyShopArt } from '../core/DestinyShopPortrait';
import { ComboRosterPanel } from '../components/ComboRosterPanel';
import { COMBO_ULTIMATE_MULTIPLIER, COMBO_ULTIMATE_PAIRS } from '../../battle/shared/ComboUltimate';
import { comboHandSources, listCombos } from '../../core/systems/ComboRoster';
import { LEAD_BUSY_NOTICE_KEY, SortieSetupController, type SortieDeckCardInfo, type SortieRole, type SortieStripCell } from '../core/SortieSetupController';
import { parsePreBattleWeights, type PreBattleWeights } from '../../core/systems/PreBattleRecommend';
import { OracleCouple, SageOracleController } from '../core/SageOracleController';
import { buildRetireReviewTexts, RETIRE_REVIEW_OPEN_EVENT, withRetireReviewFallback, type RetireReviewOpenPayload } from '../core/RetireReviewController';
import { formatDeathNotice, formatForcedRetirementNotice } from '../core/LifeVitalityPresenter';
import { buildSpiritCodexTexts, spiritCodexDetailButtonStates, spiritRelicsNewestFirst, SPIRIT_CODEX_MAX_ROWS, withSpiritCodexFallback } from '../core/SpiritCodexController';
import { UltimateCodexController } from '../core/UltimateCodexController';
import { withSpiritCardDetailFallback } from '../core/SpiritCardDetailTexts';
import { SPIRIT_TALLY_DETAIL_SCREEN_ID } from '../core/SpiritTallyDetailView';
import { spiritTallyChainView } from '../core/SpiritTallyChain';
import type { SpiritCard } from '../../core/models/SpiritCard';
import { lifeImprintLine } from '../../core/systems/LifeImprint';
import { CLAN_TIER_NAMES, clanHighGateLine, clanTierUpLine } from '../../core/systems/ClanTier';
import { clanHallLine } from '../../core/systems/ClanHall';
import { customGoldBornLine } from '../../core/systems/CustomGoldFactor';
import { CLAN_TRADITION_MIN_TIER as CLAN_TRADITION_TOAST_TIER, clanTitleText, clanTraditionLine } from '../../core/systems/ClanTradition';
import { lifeScriptCopy, type LifeScriptEvent } from '../../core/systems/LifeScriptCopy';
import { buildTallyCardCatalog, getTallyCardSummaries } from '../../core/config/TallyCardCatalog';
import { DeckSelectController } from '../core/DeckSelectController';
import { LeadSelectController } from '../core/LeadSelectController';
import { UIScreenPreviewHost } from '../components/UIScreenPreviewHost';
import { BondingAndEpithetPanel } from '../components/BondingAndEpithetPanel';
import { JealousyPopupPanel } from '../components/JealousyPopupPanel';
import { BondingJealousyRuntime, pairSynergyK, seedOfText } from '../../core/systems/BondingJealousyRuntime';
import { YearEndCeremonyPanel } from '../components/YearEndCeremonyPanel';
import { buildYearEndCeremonyResult } from '../../core/systems/YearEndCeremonyRuntime';
import { mayRaiseAboveCeremony, shouldFallbackOpenCeremony } from '../../core/systems/YearEndCeremonyOrder';
import { pickCeremonyCrowd, type CeremonyCrowdConfig } from '../../core/systems/YearEndCeremonyCrowd';
import { buildFameBoard, type CeremonyBoard } from '../../core/systems/YearEndCeremonyPodium';
import { claimYearEndRewards } from '../../core/systems/YearEndCeremonyReward';
import { Year1GoalsPanel } from '../components/Year1GoalsPanel';
import { TodayThreeTasksCard } from '../components/TodayThreeTasksCard';
import { buildTodayThreeView } from '../../core/systems/TodayThreeTasks';
import { Year1GoalsController, type Year1GoalsSessionPort } from '../core/Year1GoalsController';
import * as seasonPanels from './lobby/LobbySeasonPanels';
import * as seasonPopups from './lobby/LobbySeasonPopups';
import * as seasonHud from './lobby/LobbySeasonHud';
import * as sortieSetup from './lobby/LobbySortieSetup';
import type { LobbySeasonPopupsContext } from './lobby/LobbySeasonPopups';
import type { LobbySeasonHudContext } from './lobby/LobbySeasonHud';
import type { LobbySortieSetupContext } from './lobby/LobbySortieSetup';
import type { LobbySeasonPanelsContext } from './lobby/LobbySeasonPanels';
import { AmiLetterDeferred } from '../core/AmiLetterDeferred';
import { FIRST_YEAR_MOMENT_POPUP_PREFIX, firstYearYearEndCardDue, playDueFirstYearMoments, playFirstYearYearEndCard } from './lobby/FirstYearMomentsFlow';
import { claimYear1GoalReward } from '../../core/systems/Year1GoalsReward';
import { domesticRewardAmounts, bindLoginMakeupReward, rewardNotice, type RewardNotice, type RewardResource } from '../../core/reward/RewardScreenLogic';
import { shouldShowDailyJadeNotice } from '../../core/reward/DailyJadeNoticePolicy';
import { holdDailyJadeNotice, peekDailyJadeNotice, releaseDailyJadeNotice, shouldPresentDailyJade } from '../core/DailyJadePopupGate';
import { RewardScreen } from '../core/RewardScreen';
import type { YearEndRankingResult } from '../../core/systems/YearEndRankingService';
import ceremonyRankingConfig from '../../../resources/data/master/year-end-ranking-config.json';
import ceremonyCrowdConfig from '../../../resources/data/master/ceremony-crowd-lines.json';
import { swornBrothersOf } from '../../core/systems/SwornPact';
import { BloodlineEpithetService } from '../../core/systems/BloodlineEpithetService';
import { JealousyAndDynastyService } from '../../core/systems/JealousyAndDynastyService';
import bondingConfig from '../../../resources/data/master/bonding-config.json';
import { effectiveLayerChildren, isPopupCovered, planEntryAboveBase, planPopupsAboveHall } from './LobbyPopupLayer';
import { isLobbyFirstYearTutorial } from '../core/LobbyPopupGuards';
import { LobbyScreenRetention } from './LobbyScreenRetention';
import { settleEpiphanyOffer } from '../core/PrisonerEpiphanyAsk';
import { LordInteractionHost } from '../components/LordInteractionHost';
import { lordTextFallback } from '../core/LordInteractionController';
import { lordVisitStoreOf } from '../core/LordVisitStore';
import { LordLineService } from '../../core/dialogue/LordLineService';
import { applyPlayerDeltaHeld, applyNationDeltaToWorld, applyNationEffectToWorld } from '../core/LordInteractionResources';
import { lordProfileOf } from '../core/LordPersonality';
import { canCyclePool, cycleNavPool } from '../../core/systems/GeneralPoolCycle';
import { SolidBackground } from '../components/SolidBackground';
import { ToastMessage } from '../components/ToastMessage';
import { materialForScreenHost, setMaterialScope } from '../core/MaterialPlateLogic';
import { MaterialPlate } from '../components/MaterialPlate';
import { byName, LOBBY_MATERIAL } from '../core/LobbyMaterialSkin';
import { showLobbyGuideSpeech, cancelLobbyGuideSpeech } from '../core/LobbyGuideSpeech';
import { installCssTouchTarget } from '../core/TouchTargetHitArea';
import { V66_TOP_RES_TAP, v66TopResTexts } from '../core/V66TopResTap';
import { mountV66TopRes, releaseV66TopResAtlas } from '../core/V66TopResTapView';
import { applyUIPreviewBinderState } from '../core/UIPreviewStateApplicator';
import { hideEmptyMirrorPlaceholders } from '../core/UIBloodlineMirrorPlaceholders';
import { buildSpiritFamilyOverviewDisplayModel, type SpiritFamilyOverviewOpenPayload, type SpiritFamilyOverviewStoryCell } from '../core/SpiritFamilyOverviewRoute';
import { buildSpiritFamilyOverviewRows, spiritFamilyOverviewSummaryTexts } from '../core/SpiritFamilyOverviewSummary';
import { buildMirrorFateStrip } from '../../core/systems/MirrorFateStrip';
import { BLOODLINE_MIRROR_LOADING_TIPS_PATH, LoadingTipsContent, pickLoadingTips } from '../../core/systems/LoadingTips';
import { provisionalTeachingSpirit } from '../../core/systems/TeachingSpiritProvisional';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { startMirrorAmbientMotion } from '../core/UIMirrorAmbientMotion';
import { runMirrorInfusion } from '../core/UIBloodlineMirrorInfusion';
import { buildStageAwakenedTexts, buildStageCapRaisedTexts, type MirrorStageResultTexts } from '../core/UIBloodlineMirrorStageResult';
import { autoDuplicateNotice, autoDuplicateRoutes } from '../../core/systems/FirstYearDuplicateRoutes';
import { starUpAutoOpens, summarizeStarUpBatch, type StarUpBatchEntry, type StarUpBatchSummary } from '../../core/systems/StarUpBatch';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { restoreLobbyMainUi } from '../core/LobbyHallReturn';
import { warnGeneralSchemaOnLoad } from '../../core/models/GeneralSchema';
import { coreFieldCoverage, formatCoreFieldCoverage } from '../../core/systems/GeneralCoreFields';
import { PortraitBounds, PortraitBoundsDoc, placePortraitOnBaseline } from '../core/GachaPortraitBaseline';
import { DEFAULT_POOL_ID as GACHA_GENERAL_POOL_ID, GachaFlowCoordinator, GACHA_PULL_RESULT_SCREEN_ID, GACHA_SCREEN_ID } from '../core/GachaFlowCoordinator';
import { buildDestinyOpeningResults } from '../core/DestinyOpeningResult';
import type { DestinyPoolView, StarterYouthOption } from '../core/DestinyOpeningController';
import { bindGachaActions, GACHA_ACTION_NODES } from '../core/GachaActionBindings';
import { formatGeneralDisplayName } from '../../core/models/GeneralTitle';
import { attachEventLines, generalLinePath } from '../../core/dialogue/GeneralLineService';
import type { ResourceScope } from '../../core/systems/ResourceScope';
import { buildMissionGeneralOptions } from '../../core/systems/MissionGeneralOptions';
import { clanPerkVisible, treeGenerationVisible } from '../../core/systems/FamilyMilestone';
import { isDevToolEnabled } from '../../core/dev/DevToolGate';
import { attachCurrencyCheatPanel, detachCurrencyCheatPanel, detachRosterClearButton, ensureGlobalDevOverlay, refreshCurrencyDisplay, showGachaInfoModal } from '../dev/GachaDevOverlay';
import { DailyReportController } from '../core/DailyReportController';
import { dailySubsidyText } from '../core/DailySubsidyNotice';
import type { TabKey } from '../components/character-ds3/GeneralDetailChromePresenter';
import { ensureDs3SideAction, ensureDs3SideLabel, setDs3SideActionEnabled } from '../components/character-ds3/Ds3SideActions';
import { NetworkStatusIndicator } from '../components/NetworkStatusIndicator';
import { shouldShowNetworkStatus } from '../core/LobbyEntryController';
import { openLifeGiftWindow, type LifeGiftWindow } from '../life/cocos/LifeGiftWindow';
import { LifeSkillPracticePanel } from '../life/cocos/LifeSkillPracticePanel';
import { PROTAGONIST_PRACTICE_ID } from '../../core/life/LifeSkills';
import { findSkillPlay } from '../../core/life/skillplay/SkillPlayRegistry';
import { ensureDs3JournalPeek } from '../components/character-ds3/Ds3JournalPeek';
import { characterJournalPeekText } from '../core/CharacterJournalPeek';
import { SUITABILITY_BADGE_LABEL, suitabilityBadgeText } from '../../core/systems/HallSuitability';
import { BLOODLINE_SPEAKER_PLACEMENT, BLOODLINE_SPEAKER_SLOT, DS3_BLOODLINE_TREE_NODE_NAME, ensureDs3BloodlineTree, showDs3LineageTreePage } from '../components/character-ds3/Ds3BloodlineTree';
import { lineageTreeViewModelFor, openLineageDojoBrowse } from '../components/lineage/LineagePagesView';
import { YOUTH_ROW_SPEAKER_PLACEMENT, YOUTH_ROW_SPEAKER_SLOT, SAGE_SPEAKER_PLACEMENT, SAGE_SPEAKER_SLOT, findPopupNode, showPopupSpeaker } from '../core/PopupGeneralSpeaker';
import { SAGE_VOICE, popupSpeakerLine, popupSpeakerLineForGeneral } from '../../core/systems/PopupSpeakerLine';
import { getStarterYouthConfig } from '../../core/services/StarterYouthService';
import { BLOODLINE_TREE_OPEN_LINE } from '../../core/systems/BloodlineTreeSlots';
import { delegateSchedule } from '../../core/systems/AutoNurture';
import { AnnualRankingManager } from '../../core/systems/annual_ranking/AnnualRankingManager';
import type { AnnualRankingConfig } from '../../core/systems/annual_ranking/AnnualRankingTypes';

import { mountUiLoading } from '../kit/UiStatus';
import { LIMITED_POOL_ID, LOBBY_LOADING_HINT_TEXT, LOBBY_BACKGROUND_LOAD_PHASE, LOBBY_OPENER_MOUNT_IDS, LOBBY_LOADING_HINT_FONT_SIZE, LOBBY_LOADING_HINT_SIZE, FACTOR_HEX_NODE_NAME, FACTOR_HEX_RADIUS, FACTOR_HEX_POSITION, GALLERY_ENTRY_NODE_NAME, CHARACTER_DS3_SIDE_ACTION_INDEX, GIFT_ENTRY_NODE_NAME, JOB_CHANGE_ENTRY_NODE_NAME, VOLUNTEER_TASK_NODE_NAME, PROMOTION_MARK_STYLE, JOURNAL_PEEK_NODE_NAME, TOTAL_TP_NODE_NAME, GeneralDetailRuntimeTab, GeneralDetailEntrySmokeSource, CHARACTER_DS3_PREVIEW_TAB_BUTTONS, CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS, CHARACTER_DS3_PREVIEW_TAB_ORDER, CHARACTER_DS3_PREVIEW_SLOT_CANDIDATES, GeneralListOpenPayload, ScreenButtonBinding, GachaPoolConfigLike } from './lobby/LobbyConstants';
import { LobbyCodexPanels } from './lobby/LobbyCodexPanels';
import { LobbyShopPanels } from './lobby/LobbyShopPanels';
import { LobbyWishOfferPanels } from './lobby/LobbyWishOfferPanels';
import { LobbyBagPanels } from './lobby/LobbyBagPanels';
import { LobbyStorageWire } from './lobby/LobbyStorageWire';
import { needsOriginPick, openOriginRegionPick } from '../coreux/OriginRegionOpening';
import type { OriginPickPage } from '../coreux/OriginPickPage';
import { EpiphanyCardPage } from '../coreux/EpiphanyCardPage';
import type { EpiphanyCardView } from '../coreux/EpiphanyCardLayout';
import { openAcademySessionPage } from '../coreux/AcademySessionPage';
import { ACADEMY_MOBILE_UI_ON } from '../coreux/AcademyMobileTypes';
import { applyInterruptCardFit } from '../core/AcademyInterruptFit';
import { anyAcademyHostOpen, hostNeedsScaleFit, isAcademyHostName, redrawAcademyHost, rememberAcademyView } from '../core/AcademyRotateRedraw';
import { AcademyFormationPage } from '../coreux/AcademyFormationPage';
import { AcademyReplacePage } from '../coreux/AcademyReplacePage';
import { AcademyProgressReviewPage } from '../coreux/AcademyProgressReviewPage';
import { AcademyEnrollPage } from '../coreux/AcademyEnrollPage';
import { academySessionInputOf } from '../coreux/AcademySessionPageModel';
import type { UxPage } from '../coreux/UxPage';
import { RecruitPage } from '../coreux/RecruitPage';
import { AlbumPage, instructorAlbumDemoEnabled, instructorAlbumEnabled } from '../coreux/AlbumPage';
import { albumDemoSource, albumSourceFromSaves, type AlbumData, type AlbumItemRow } from '../../core/gacha/InstructorAlbumModel';
import { lifeAreaOf, lifeSnapshotNow } from '../coreux/RecruitAreas';
import { createRecruitHost } from '../coreux/RecruitLobbyWire';
import { slotFromHour } from '../../core/life/LifeClock';
import { DEFAULT_LIFE_ENERGY } from '../../core/life/LifeEnergy';
import type { LifeData } from '../../core/life/types';
import { LongevityPillController } from '../core/LongevityPillController';
import { LobbyRecordsPanels } from './lobby/LobbyRecordsPanels';
import { breedText, toastPregnantMother, seasonClockOf, seasonText, applySubMenuLayout, alignSubMenuToHall } from './lobby/LobbySceneHelpers';
import { DOJO_ENTRY_ENABLED } from '../../core/api/dojo/DojoBrowseModel';
import { battleStatOf, percentView } from '../../core/systems/StatLayers';
const { ccclass } = _decorator;




/** 結緣／祠堂彈窗的底部按鈕列高度（占彈窗高的比例）；找人鈕讓開這一列，落在它上方靠右 */
const FIND_ABOVE_BOTTOM_ROW = 0.16;

/** 這次執行裡已經收過信箱的日報日期（大廳重載也要記得） */
let quietDailyFiled = '';

const LOBBY_HIDDEN_TIMEOUT_MS = 45000;

/** 阻擋掛載一定會建的畫面（順序無關）；少列只是少省一趟，不影響掛載。條件式彈窗與點開才建的不列 */
function lobbyBlockingScreens(orientation: string): string[] {
    return [
        orientation === 'portrait' ? 'shop-choose-screen' : 'shop-main-screen', GACHA_SCREEN_ID,
        'bloodline-mirror-loading-screen', 'bloodline-mirror-awakening-screen', 'bloodline-mirror-ascension-screen', 'bloodline-mirror-unowned-screen',
        'lobby-city-hub-screen', 'lobby-officer-page-screen', 'rank-progress-screen', 'lobby-officer-hud-screen',
        'nurture-flow-screen', 'lobby-hall-screen', 'year1-goals-screen',
        'daughter-route-screen', 'marriage-proposal-screen', 'prisoner-disposal-screen',
    ];
}

/** 多久看一次培育院開出去的功能頁關了沒（秒） */
const NURTURE_RETURN_TICK = 0.2;
/** 子選單／分類名稱的翻譯（給 lobbyActionName 用，不依賴建構時的服務） */
const lobbyNameTr = (key: string, zh: string): string => services().i18n.tr(key, zh);
/** 轉蛋畫面文字的翻譯（缺譯退回繁中原文） */
const gachaTr = (key: string, zh: string, ...args: string[]): string => services().i18n.tr(key, zh, ...args);

/** 教學後那句傳令停幾秒 */
const FIRST_GUIDE_SEC = 6;

/** 大堂打開時整片蓋在這些宿主上面 */
const COVERED_BY_HALL_HOSTS = ['CityHubHost', 'LeadSelectHost', 'DeckSelectHost'] as const;

/** 快轉時最多留幾季的季報 */
const FAST_FORWARD_SHEET_SEASONS = 4;
interface FastForwardSheet { season: number; report: SeasonReportOpenPayload; arrears: string[] }

@ccclass('LobbyScene')
export class LobbyScene extends Component {

    private _generals: GeneralConfig[] = [];
    /** 武將資料載入（只發一次）；開場優先時提早與面板掛載並行，宿命轉蛋只等它（PROG-2-2223） */
    private _generalsLoad: Promise<GeneralConfig[]> | null = null;
    private _lobbyLoadingHint: Node | null = null;
    private _hiddenWatchdog: ReturnType<typeof setTimeout> | undefined;
    private _lobbyEncounters: EncounterConfig[] = [];
    /** 舊地新戰敵將池；讀不到就沒有這一仗 */
    private _rematchConfig: RematchConfig | null = null;
    private _dormWeek: LifeWeekEntry | null = null;
    /** 大廳開戰清單（含戰前編制、快速出戰）：每次讀都依目前存檔濾掉第一年劇情關 */
    private get _encounters(): EncounterConfig[] {
        return visibleStages(this._lobbyEncounters, services().session.isReworkSave());
    }
    /** 一年六關按季開放的排程（PROG-2-9421）；載入失敗時為 null，代表不設季節閘門 */
    private _stageSeasonSchedule: StageSeasonSchedule | null = null;
    /** 天下征鋒的 BOSS 關（PROG-2-2101）；不混進連環破與大廳開戰關卡 */
    private _extremeEncounters: EncounterConfig[] = [];
    /** 年終守城遭遇（PROG-2-9426）：不進開戰清單，第 4 季結束時依年度選一檔 */
    private _defenseEncounters: EncounterConfig[] = [];
    private _yearEndDefense: YearEndDefenseConfig = DEFAULT_YEAR_END_DEFENSE;
    private _extremeTaskHost: UIScreenPreviewHost | null = null;
    /** 提親機率面板（結緣畫面按鈕開啟，PROG-2-10043） */
    private _bondingProposalHost: UIScreenPreviewHost | null = null;
    private _bondingProposalPanel: BondingAndEpithetPanel | null = null;
    private _bondingProposalTargetId: string | null = null;
    /** 吃醋三選項彈窗（換季時由配偶事件觸發，PROG-2-10043） */
    private _jealousyHost: UIScreenPreviewHost | null = null;
    private _jealousyPanel: JealousyPopupPanel | null = null;
    private _jealousySpouseId: string | null = null;
    private readonly _bondingJealousy = new BondingJealousyRuntime();
    /** 年終頒獎典禮（PROG-2-10046）：畫面、元件、以及年報出現後等季報關閉才開的待播年份（0 = 沒有待播） */
    private _ceremonyHost: UIScreenPreviewHost | null = null;
    private _ceremonyPanel: YearEndCeremonyPanel | null = null;
    private _pendingCeremonyYear = 0;
    /** 換季後一次只開一個的自動跳窗（彈窗排隊） */
    private _autoPopups: AutoPopupRun | null = null;
    /** 換季結算中收到的年度總結：併進年終流程，不搶先跳 */
    private _pendingYearReport: YearReport | null = null;
    /** 年度結算冊（?yearWrap=1）：開著（或排隊中）時，換年流程要等它闔上 */
    private _yearBookOpen = false;
    private _yearBookIncome: Pick<YearWrapBookView, 'income' | 'hall'> = { income: null, hall: null };
    private _seasonArrears: string[] = [];
    /** 同一份欠薪提醒用現在的語言重組（換季合一頁用） */
    private _seasonArrearsAgain: () => string[] = () => [];
    private _ceremonyResult: YearEndRankingResult | null = null;
    private _ceremonyClaiming = false;
    /** 換季彈窗流程（季報 → 小報 → 典禮）進行中；走完前換年補開典禮不可搶先（PROG-2-10356） */
    private _seasonFlowPending = false;
    /** 換年要等俘虜處置頁收起才接著跑（PROG-2-12475） */
    private _rolloverWaitsForPrisoner = false;
    /** 換年在等頓悟小卡回答（或排隊中的小卡），由巡檢接著跑 */
    private _rolloverWaitsForEpiphany = false;
    /** 首年目標進度條與領獎結算（PROG-2-10062）；Toast 排隊逐則播，避免一次完成多項互相蓋掉 */
    private _year1Goals: Year1GoalsController | null = null;
    private _year1Panel: Year1GoalsPanel | null = null;
    private _todayThreeCard: TodayThreeTasksCard | null = null;
    private _year1ToastQueue: string[] = [];
    private _year1ToastDraining = false;
    private _extremeTaskMessage = '';
    private _listPanel: GeneralListComposite | null = null;
    private _detailPanel: GeneralDetailComposite | null = null;
    /** Find-person button on the general detail panel; shown only on the Bloodline main tab's dojo page */
    private _detailFindButton: LifeFindButtonHandle | null = null;
    /** Whether the lineage dojo page is currently shown inside the detail panel */
    private _detailDojoPageShown = false;
    /** UIID.LobbyMain 的空節點：只當城池層（季節 HUD、城池底欄）的開關，沒有自己的畫面 */
    private _cityLayerNode: Node | null = null;
    private _gachaHost: UIScreenPreviewHost | null = null;
    /** 府庫常駐小條（PROG-2-10838） */
    private _treasuryStatus: TreasuryStatusController | null = null;
    private _cityHubHost: UIScreenPreviewHost | null = null;
    private _cityHubCategory: LobbyCategoryId | null = null;
    /** 上次套用子選單版面的節點與可見數量；節點或數量變動才重算 */
    private _cityHubSubMenuAppliedCount = -1;
    private _cityHubSubMenuAppliedNode: Node | null = null;
    /** 城池子選單的原父節點與順序（大廳開著時暫時搬到大廳上層） */
    private _cityHubSubMenuHome: { parent: Node; index: number } | null = null;
    private _cityHubAvatarId: string | null = null;
    /** 城池卡目前檢視的城（PROG-M2 兩城切換）；null＝玩家的城 */
    private _cityHubCityId: string | null = null;
    private _cityHubCityList: CityProfile[] | null = null;
    private _officerPanels: OfficerPanelsController<UIScreenPreviewHost> | null = null;
    private _bloodlineVignetteHost: UIScreenPreviewHost | null = null;
    /** officer-tiers.json 驗證通過的階位列（官職進度開窗用）；未載入時開窗用內建備援 */
    private _officerTierRows: OfficerTierRow[] | null = null;
    private _graduation: GraduationRecordController<UIScreenPreviewHost> | null = null;
    /** 學府結業結算彈窗（PROG-2-1956） */
    private _academyGraduation: AcademyGraduationController<UIScreenPreviewHost> | null = null;
    /** 結業結算進行中（防重入，PROG-2-9211） */
    private _academyGraduating = false;
    private _academyTacticNames: ReadonlyMap<string, string> | null = null;
    /** 學府上課直屏（coreux）頁；旗標關時恆為 null */
    private _academySessionPage: UxPage | null = null;
    private readonly _academyRivalPage = new AcademyRivalPage();
    private readonly _academyFestivalPage = new AcademyFestivalPage();
    /** 校內事件／季事件的專用畫面（風華祭同一套配色） */
    private readonly _academyEventPage = new AcademyEventPage();
    private readonly _academyReplacePage = new AcademyReplacePage();
    private readonly _academyReviewPage = new AcademyProgressReviewPage();
    private readonly _academyFestivalReward = new AcademyFestivalReward();
    private readonly _academyResonance = new AcademyResonanceReward();
    /** 學府入學與 36 回合修業畫面（PROG-2-9189） */
    private _academyFlow: AcademyFlowController<UIScreenPreviewHost> | null = null;
    /** 學府入學的「前往商城」開著商城中（關閉時回入學畫面） */
    private _academyShopPending = false;
    /** 學府台詞庫（PROG-2-11578）：入學、修業台詞由此取句，資料於 _mountAcademyFlow 載入 */
    private readonly _academyLines = new AcademyLineBank(createResourcesLifeSkillLineLoader(), Math.random, ACADEMY_LINES_PATH);
    /** 祠堂聲望畫面（PROG-2-1958） */
    private _clanShrine: ClanShrineController<UIScreenPreviewHost> | null = null;
    private _seasonEventPopup: SeasonEventPopupController<SeasonEventModalHost> | null = null;
    /** 武將信箱面板（PROG-2-9150）：右上角入口＋請求列表 */
    private _mindPanel: MindRequestPanel | null = null;
    private _seasonChroniclePopup: SeasonChroniclePopupController<UIScreenPreviewHost> | null = null;
    /** 換年待決的孩子成長小事彈窗（PROG-2-10070） */
    private _childGrowthPopup: ChildGrowthPopupController<UIScreenPreviewHost> | null = null;
    /** 十歲歷練（?trialPath=1 預覽）：一趟記憶體帳本與目前開著的頁 */
    private readonly _trialLedger = new TrialRewardLedger();
    private _trialPage: TenYearTrialPageHandle | null = null;
    private _lineagePopup: LineageMilestonePopupController<UIScreenPreviewHost> | null = null;
    private _quickSortiePopup: QuickSortiePopupController<UIScreenPreviewHost> | null = null;
    private _seasonPassPanel: SeasonPassController<UIScreenPreviewHost> | null = null;
    private _mentorBorrow: MentorBorrowController<UIScreenPreviewHost> | null = null;
    /** 「我的教官卡」列表（PROG-2-1097）：重用 mentor-borrow-screen 版面 */
    private _mentorHoldings: MentorHoldingsController<UIScreenPreviewHost> | null = null;
    /** 趕路倒數（時間單位為毫秒）；目前尚無趕路來源接入，為 null 時圖示隱藏（PROG-2-0469） */
    private _nurtureFlowHost: UIScreenPreviewHost | null = null;
    private _nurtureFlow: NurtureFlowController | null = null;
    /** 名將挑戰賽「去培育」這一下帶來的本屆推薦兵種；開培育畫面時取走並清空（PROG-2-10096） */
    private _nurturePrepCodes: readonly string[] | null = null;
    private _kaimeng: KaimengPopupController<UIScreenPreviewHost> | null = null;
    /** G2 §G 長老句只在這次進大廳第一次打開族譜時顯示 */
    private _bloodlineTreeLineShown = false;
    /** 教官卡詳情（MENT-13）：頁籤與目前卡的狀態 */
    private _mentorCardHost: UIScreenPreviewHost | null = null;
    private readonly _mentorCardDetail = new MentorCardDetailController();
    /** Records panels (gallery, ranking board, honor wall) live in lobby/LobbyRecordsPanels.ts */
    private readonly _records = new LobbyRecordsPanels({
        mountPreviewScreenHost: (hostName, screenId, bindings, retain) => this._mountPreviewScreenHost(hostName, screenId, bindings, retain),
        bringNodeToFront: (node) => this._bringNodeToFront(node),
        generals: () => this._generals,
        showNotOpenYet: () => this._showNotOpenYet(),
    });
    /** 大廳面板點不開時說白話原因（PROG-2-11238） */
    private readonly _mountNotice = new LobbyMountNoticeController();
    /** 大廳武將閒晃／心情／送禮時自己開口（PROG-2-11238） */
    private _avatarTalk: LobbyAvatarTalkController | null = null;
    private _supportCatalog: SupportCatalog | null = null;
    private _bondingHost: UIScreenPreviewHost | null = null;
    private _bonding: BondingSetupController | null = null;
    private _fatherTree: BloodlineTreePanel | null = null;
    private _motherTree: BloodlineTreePanel | null = null;
    private _jobChangeHost: UIScreenPreviewHost | null = null;
    private _domesticHost: UIScreenPreviewHost | null = null;
    /** 各列表頭像載入序號，避免舊的非同步載入蓋掉新內容 */
    private readonly _avatarSeq = new Map<string, number>();
    /** 立繪框換人時，新圖載完前先藏舊圖（PROG-2-2236） */
    private readonly _portraitSwap = new PortraitSwapGuard();
    private _fastForwarding = false;
    private _advancingSeason = false;
    /** 招賢館頁（PROG-2-12452） */
    private _recruitPage: RecruitPage | null = null;
    private _lifeDataForRecruit: Promise<LifeData | null> | null = null;
    private _journalHub: JournalHubController | null = null;
    private _journalHubHost: UIScreenPreviewHost | null = null;
    private _generalJournal: GeneralJournalController | null = null;
    private _generalJournalHost: UIScreenPreviewHost | null = null;
    private _battleReview: BattleReviewController | null = null;
    /** 子面板是從晨報派遣板開的：晨報板已先收起，子面板關閉時要接回（PROG-2-9136） */
    private _journalHubReturn = false;
    private _battleReviewHost: UIScreenPreviewHost | null = null;
    private _tournament: TournamentPanelController | null = null;
    private _tournamentHost: UIScreenPreviewHost | null = null;
    /** 登入讀檔時擷取的未讀日報／晨報；面板掛好後開啟（PROG-2-1192） */
    private _dailyReport: DailyReportController | null = null;
    /** 全畫面頁（學府修業）開著時延後的日報，關閉後補開（FullscreenPageGate） */
    private _dailyReportDeferred = false;
    /** 自動開的窗排隊：有別的窗開著就等 _tickOverlayRules 補開 */
    private readonly _windows = new LobbyWindowQueue(() => this._openWindowIds());
    /** 戰鬥暫存詢問排在所有進場彈窗之前；核心沒註冊＝永遠 false */
    private _battleResumePending = false;
    /** 換季合一頁（開關關著時全部不動作） */
    private readonly _seasonWrap = new LobbySeasonWrap({
        session: () => services().session,
        hold: (open) => this._windows.hold('seasonWrap', open),
        seasonLabel: () => seasonText(services().session.gameTime),
        file: (season, lines) => {
            const session = services().session;
            if (session.fileSeasonDigest([buildWrapDigestNote(season, seasonText(session.gameTime), lines)]) === 0) return;
            void session.save().catch(() => undefined);
            this._mindPanel?.refresh();
        },
        mount: (view) => mountSeasonWrapPage(this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node, {
            seasonLabel: seasonText(services().session.gameTime),
            items: seasonWrapOf(services().session).current?.items ?? [],
            pending: this._pendingDecisionCount(),
            ...view,
        }, uiString),
    });
    private _seasonNewsView: SeasonNewsView | null = null;
    /** 本季信箱戰報摘要的句子（合一頁共用） */
    private _seasonSheetLines: string[] = [];
    /** Daily supply is settled once per scene load, when the lobby is entered (not at load: a new game resets it) */
    private _subsidySettled = false;
    /** 全畫面頁開著時被收起的大廳浮層名（關閉時只還原這些） */
    private readonly _suppressedOverlayNames = new Set<string>();
    private readonly _watchedPanelNodes = new Set<Node>();
    /** 外交、征伐、太守府新畫面（PROG-2-12441）；取代舊 rival-diplomacy-screen 與 governor-hall-screen */
    private _rivalWire: LobbyRivalWire | null = null;
    private _storageWire: LobbyStorageWire | null = null;
    private _originPick: OriginPickPage | null = null;
    private _epiphanyCard: EpiphanyCardPage | null = null;
    /** 幕府大廳（UI-2-0149）：另開入口，與主大廳並存 */
    private _lobbyHallHost: UIScreenPreviewHost | null = null;
    private _lobbyHall: LobbyHallScreenBinder | null = null;
    /** 教學結束後「去出征」提示（PROG-2-10067）：只管教學結束到第一戰這一段 */
    private _sortieHint: SortieHintController | null = null;
    private _hallThemeConfig: HallThemeConfig | null = null;
    private _lobbyBackdrop: LobbyBackdrop | null = null;
    private _lobbyBackdropConfig: HallThemeConfig | null = null;
    /** 勢力圖州色重畫（PROG-2-10479）；大廳資料載入後注入 */
    private _refreshHallMapOwners: (() => void) | null = null;
    private _hallBoard: HallBoardPanelController | null = null;
    /** 大廳輪替走動的當班名單狀態（60 秒換一批）與聊天台詞庫（Issue #2135） */
    private _hallWalkerState: WalkerPlanState = INITIAL_WALKER_STATE;
    /** 大廳通用導流隊列（PROG-2-9613）：晉升、媒人、年終典禮通用引導隊列 */
    private readonly _guideQueue: LobbyGuideQueue = new LobbyGuideQueue();
    private _youthVisitorId: string | null = null;
    /** 晉升解鎖大廳導流（PROG-2-9610）：晉升完成後若有新機能解鎖，由大廳武將頂金色驚嘆號引導並提供捷徑 */
    private _pendingPromotionGuide: PromotionHallGuide | null = null;
    /** 晉升導流「！」掛在哪位武將頭上；只有點這位才出導流泡泡，標記與泡泡必須同一人 */
    private _promotionGuideGeneralId: string | null = null;
    /** 大廳台詞：內建底稿＋本機快取（store），對外只經由 LobbyDialogueProvider 取台詞 */
    private _hallChatStore: HallChatStore | null = null;
    private _hallDialogue: LobbyDialogueProvider | null = null;
    /** 每位武將、每種事件上一句說的是哪句，連點時避開同一句 */
    private readonly _hallChatLast = new Map<string, string>();
    private _mercPanelHost: UIScreenPreviewHost | null = null;
    /** 結義堂（桃園結義、名酒宴飲、割袍斷義，PROG-2-10207）：入口在傭兵面板的「結義堂」鈕 */
    private _oathHall: OathHallController | null = null;
    private _oathHallHost: UIScreenPreviewHost | null = null;
    private _mercPanel: MercenaryPanelController | null = null;
    private _relationGraphHost: UIScreenPreviewHost | null = null;
    private _relationGraph: RelationGraphController | null = null;
    private _relationGraphRenderer: RelationGraphRenderer | null = null;
    /** 名將池武將 id（gacha-config hero-pool）；招賢館與傭兵試用招募共用 */
    private _heroPoolIds: readonly string[] = [];
    private _redFaceHost: UIScreenPreviewHost | null = null;
    private _redFace: RedFaceGalleryController | null = null;
    private _faceMarks: Promise<Record<string, FaceMarks>> | null = null;
    private _openingPanels: LobbyOpeningPanels | null = null;
    /** 開場沒有讀到存檔＝新玩家，需要先走宿命轉蛋 */
    private _isNewPlayer = false;
    /** 諸侯來訪宿主：換季前段佇列輪到 lord-visit 時呼叫 showPending()（PROG-2-11845） */
    private _lordInteractionHost: LordInteractionHost | null = null;
    private _introHost: UIScreenPreviewHost | null = null;
    private _intro: OpeningIntroController | null = null;
    /** 宿命轉蛋面板開不起來時為 true，此時開場不再擋住大廳 */
    private _openingUnavailable = false;
    /** 所有開場面板與大廳尚未掛載完成前，季報只能排隊（PROG-2-2208）。 */
    private _openingUiReady = false;
    /** 新手樂趣小劇場排程的解除函式（離開大廳時呼叫） */
    private _funDirectorStop: (() => void) | null = null;
    private _introTickScheduled = false;
    private _showcase: InitialShowcaseController | null = null;
    private _showcaseHost: UIScreenPreviewHost | null = null;
    /** 名將亮相借的六張立繪，離開亮相頁就還 */
    private readonly _showcaseArt = new PortraitBorrows(borrowGeneralPortrait);
    private _openingFlow: OpeningFlowController | null = null;
    private _jobChange: JobChangeController | null = null;
    private _domestic: DomesticScreenBinder | null = null;
    private _lobbyHub: LobbyHub | null = null;
    private _oracleHost: UIScreenPreviewHost | null = null;
    /** Codex panels (retire review, spirit codex, ultimate codex) live in lobby/LobbyCodexPanels.ts */
    private readonly _shop = new LobbyShopPanels({
        mountPreviewScreenHost: (hostName, screenId, bindings, retain) => this._mountPreviewScreenHost(hostName, screenId, bindings, retain),
        bringNodeToFront: (node) => this._bringNodeToFront(node),
        showNotOpenYet: () => this._showNotOpenYet(),
        returnToLobbyHall: () => this.returnToLobbyHall(),
        refreshWalletPreviewState: () => this._refreshWalletPreviewState(),
        gems: () => this._localGachaService.getCurrencyAmount('gems'),
        spendGems: (amount) => this._localGachaService.spendCurrency('gems', amount),
        grantItem: (itemId, quantity, source) => services().session.addItem(itemId, quantity, source),
    });
    private readonly _bag = new LobbyBagPanels({
        mountPreviewScreenHost: (hostName, screenId, bindings, retain) => this._mountPreviewScreenHost(hostName, screenId, bindings, retain),
        bringNodeToFront: (node) => this._bringNodeToFront(node),
        showNotOpenYet: () => this._showNotOpenYet(),
        applyFramePortraits: (binder, prefix, keys, nodeIds, spec, fillSilhouette) => this._applyFramePortraits(binder, prefix, keys, nodeIds, spec, fillSilhouette),
    });
    private readonly _wishOffer = new LobbyWishOfferPanels({
        mountPreviewScreenHost: (hostName, screenId, bindings, retain) => this._mountPreviewScreenHost(hostName, screenId, bindings, retain),
        bringNodeToFront: (node) => this._bringNodeToFront(node),
        refreshWalletPreviewState: () => this._refreshWalletPreviewState(),
        canRetainFlowHosts: () => this._canRetainFlowHosts(),
        closeJournalHubChild: (child) => this._closeJournalHubChild(child),
        hideHallBubble: () => { this._lobbyHall?.hideBubble(); },
        isReady: () => this._ready,
        isOtherPanelOpen: () => this._overlayChildren().some((c) => c.name !== 'OpeningOfferHost' && c.activeInHierarchy && isLobbyPanelNode(c.name)),
        refreshMindPanel: () => { this._mindPanel?.refresh(); },
        addSessionUnsubscriber: (unsubscribe) => { this._sessionEventUnsubscribers.push(unsubscribe); },
        gems: () => this._localGachaService.getCurrencyAmount('gems'),
        spendGems: (amount) => this._localGachaService.spendCurrency('gems', amount),
        grantItem: (itemId, quantity, source) => services().session.addItem(itemId, quantity, source),
    });
    private readonly _codex = new LobbyCodexPanels({
        mountPreviewScreenHost: (hostName, screenId, bindings, retain) => this._mountPreviewScreenHost(hostName, screenId, bindings, retain),
        bringNodeToFront: (node) => this._bringNodeToFront(node),
        showNotOpenYet: () => this._showNotOpenYet(),
        generals: () => this._generals,
        addSessionUnsubscriber: (unsubscribe) => { this._sessionEventUnsubscribers.push(unsubscribe); },
    });
    private _oracle: SageOracleController | null = null;
    private _prisonerHost: UIScreenPreviewHost | null = null;
    private _daughterRouteHost: UIScreenPreviewHost | null = null;
    private _daughterRoute: DaughterRoutePopupController | null = null;
    private _marriageProposalHost: UIScreenPreviewHost | null = null;
    private _marriageProposal: MarriageProposalPopupController | null = null;
    private _yearReport: YearReportController<{ node: Node }> | null = null;
    private _prisoner: PrisonerDisposalController | null = null;
    private _prisonerArt: BigImageHandle<SpriteFrame> | null = null;
    /** 監獄列表彈窗與大廳入口（PROG-2-11639）：列表、三鈕規則都在 PrisonCellPanel */
    private _prisonCell: PrisonCellPanel<UIScreenPreviewHost> | null = null;
    /** 官職晉升解鎖彈窗（PROG-2-9151）：晉升後列出新開放的功能與下一階預告 */
    private _rankUnlockHost: UIScreenPreviewHost | null = null;
    private _scoutPanelHost: UIScreenPreviewHost | null = null;
    private readonly _scoutPanel = new ScoutPanelController((key, ...args) => services().i18n.t(key, ...args));
    private _tacticCounterTags: TacticCounterTagTable | null = null;
    private _tacticAutofillRules: TacticAutofillRules | null = null;
    /** 季節天氣機率表（PROG-2-9735，data/battle-weather-season）；載入前或載入失敗時抽天氣一律退回晴天 */
    private _weatherSeasonTable: BattleWeatherSeasonTable | null = null;
    private _destinyShopHost: UIScreenPreviewHost | null = null;
    private _destinyShop: DestinyShopController | null = null;
    private _sortieHost: UIScreenPreviewHost | null = null;
    private _sortie: SortieSetupController | null = null;
    private _comboRoster: ComboRosterPanel | null = null;
    private _deckSelect: DeckSelectController<UIScreenPreviewHost> | null = null;
    private _leadSelect: LeadSelectController<UIScreenPreviewHost> | null = null;
    private readonly _sessionEventUnsubscribers: Array<() => void> = [];

    /** 訂閱語系切換，大廳銷毀時退訂（i18n 是全域單例，不退會一直累積） */
    private _subscribeLocaleForLobby(handler: () => void): () => void {
        const off = services().i18n.onLocaleChanged(handler);
        this._sessionEventUnsubscribers.push(off);
        return off;
    }
    private _spiritFamilyOverviewHost: UIScreenPreviewHost | null = null;
    private _hallThemeFrame: HallThemeFrame | null = null;
    private _bloodlineMirrorLoadingHost: UIScreenPreviewHost | null = null;
    /** Re-applies the runtime texts of a mirror page after its layout is rebuilt */
    private readonly _mirrorRedraw = new Map<UIScreenPreviewHost, () => void>();
    private _bloodlineMirrorAwakeningHost: UIScreenPreviewHost | null = null;
    private _bloodlineMirrorAscensionHost: UIScreenPreviewHost | null = null;
    private _bloodlineMirrorUnownedHost: UIScreenPreviewHost | null = null;
    private _characterDs3Host: UIScreenPreviewHost | null = null;
    /** 每位武將上次顯示的因子狀態，用來判斷這次新亮起的顏色（只在同一武將的二次檢視才播解鎖特效） */
    private readonly _factorHexInputsByGeneral = new Map<string, FactorHexInput[]>();
    private _eliteTroopCodexPanel: EliteTroopCodexComposite | null = null;
    private _missionDetailDialogPanel: LobbyMissionDetailDialogComposite | null = null;
    private _leaderboardPanel: LobbyLeaderboardComposite | null = null;
    private _seasonReportPanel: SeasonReportComposite | null = null;
    private _sandtableTerritoryPanel: SandtableTerritoryComposite | null = null;
    /** 人物頁目前分頁；DS3 分頁切換會帶 Record 等非預覽分頁，所以用完整的 TabKey */
    private _characterDs3ActiveTab: TabKey = 'Overview';
    /** 命分頁時收起的能力頁側欄是否由我們收的（離開命分頁再還原，不動其他地方藏的鈕） */
    private _ds3StatsSideHidden = false;
    /** 目前人物頁顯示的武將（寄宿戰魂用，PROG-2-1058） */
    private _characterDs3General: GeneralConfig | null = null;
    private _giftPanel: LifeGiftWindow | null = null;
    /** 人物頁 < > 翻頁清單：只等於開頁時傳入的來源清單；null＝不可翻（隱藏按鈕），不可退回全武將表 */
    private _characterNavPool: readonly GeneralConfig[] | null = null;
    /** 寄宿戰魂兩段確認：第一次點按後記下待確認的亡者 uid */
    private _soulInjectArmedDeadUid: string | null = null;
    private _isCharacterDs3TabSwitching = false;
    /** 轉蛋畫面切池（各池共用同一畫面，PROG-2-2237） */
    private _gachaPoolSwitcher: GachaPoolSwitcher | null = null;
    /** 下次進轉蛋要停在哪個池（教官引導用）；用過即清（PROG-2-9160） */
    private _gachaOpenAtPoolIndex: number | null = null;
    /** 從教官引導進轉蛋：返回大廳後把培育入學畫面再開回來，抽到的教官直接帶入（PROG-2-9160） */
    private _reopenNurtureAfterGacha = false;
    /** 目前 switcher 綁定的畫面 binder；畫面重建後 binder 會換新，才需要重綁按鈕（PROG-2-9037） */
    private _gachaCarouselBinder: object | null = null;
    /** 轉蛋紅顏池的五列展示（掛在紅顏池橫幅上） */
    private _gachaRedFace: RedFaceShowcaseController | null = null;
    private get _gachaPoolIndex(): number { return this._gachaPoolSwitcher?.index ?? GACHA_POOL_INDEX.general; }
    private _characterDs3TabBindRetryCount = 0;
    private readonly _singlePlayerModeToggleHandles: Array<{ root: Node; label: Label }> = [];
    private readonly _localGachaService = new LocalGachaService({
        // 保底與錢包存進存檔（PROG-2-0337 / 0338）；寫入後順手存檔，失敗不影響抽卡
        readPity: () => services().session.gachaPityBook,
        writePity: (book) => {
            services().session.setGachaPityBook(book);
            this._saveGachaState();
        },
        readWallet: () => services().session.gachaWalletSave,
        writeWallet: (wallet) => {
            services().session.setGachaWalletSave(wallet);
            this._saveGachaState();
        },
        revision: () => services().session.gachaRevision,
        // 抽卡結果入冊不存檔，由 batch 統一存一次（PROG-2-1003）
        enroll: (results) => {
            // 支援卡池只發教官卡，不把武將收進名冊（PROG-2-1085）
            this._gachaOwnedDuplicates = [];
            this._gachaEnrollResult = results[0]?.poolId === MENTOR_POOL_ID
                ? { added: [], duplicates: [], rebirths: [] } as unknown as AddGeneralsResult
                : this._enrollGachaGenerals(results.map((entry) => entry.general));
            // 支援卡教官卡同批登記；實際寫入在入冊存檔後由 _applyGachaMentorJournal 補上（PROG-2-1004）
            services().session.queueGachaMentorDraw({
                drawn: results.map((entry) => entry.general),
                time: { ...services().session.gameTime },
                poolId: results[0]?.poolId,
            });
        },
        batch: (fn) => this._batchGachaSave(fn),
    }, () => services().session.randomSource());
    /** 最近一次抽卡的入冊結果（由 enroll 寫入，_onGachaPullSuccess 讀取做提示） */
    private _gachaEnrollResult: AddGeneralsResult | null = null;
    /** 最近一次抽卡入冊＋重複分流是否做完（結果畫面的提示橫幅要等它） */
    private _gachaPullSettled: Promise<void> = Promise.resolve();
    private _gachaSaveBatching = false;

    /** DUP-05: duplicates already owned before this pull wait for the route popup; the rest enroll as before. */
    private _gachaOwnedDuplicates: GeneralConfig[] = [];
    /** 同一次招募的升星結果先收集，迴圈結束後合併成一頁（StarUpBatch）；null 表示沒在收集 */
    private _starUpBatchBuffer: StarUpBatchEntry[] | null = null;
    /** 第一年不自動跳頁時暫存的升星摘要，等玩家在招募結果頁點「看升星」才開；下一次招募換新的 */
    private _pendingStarUpBatch: StarUpBatchSummary | null = null;
    /** 升星頁是從招募結果頁點開的：關掉要回結果頁，不回大廳 */
    private _starUpFromGacha = false;

    private _gachaDuplicateReservation: DuplicateReservation | null = null;
    private _deferredInfusionShows: Array<() => Promise<void>> | null = null;
    private _pendingDuplicateReservations: Array<{ count: number; reservation: DuplicateReservation }> = [];

    /** 一次抽卡可能拆兩份扣款（券＋靈玉）：取屬於這次結果的那幾筆；更早沒結果的維持預設入帳 */
    private _takeDuplicateReservation(duplicateCount: number): DuplicateReservation | null {
        const parts: DuplicateReservation[] = [];
        const pending = this._pendingDuplicateReservations.splice(0);
        for (let left = duplicateCount; left > 0 && pending.length > 0; ) {
            const last = pending.pop()!;
            parts.unshift(last.reservation);
            left -= last.count;
        }
        if (parts.length === 0) return null;
        return {
            progressOf: (id) => parts.map((p) => p.progressOf(id)).find((v) => v !== undefined) ?? null,
            rebirthCountOf: (id) => parts.map((p) => p.rebirthCountOf(id)).find((v) => v !== undefined),
            revert: () => { for (const part of [...parts].reverse()) part.revert(); },
        };
    }

    private _enrollGachaGenerals(generals: GeneralConfig[]): AddGeneralsResult {
        const ownedIds = services().session.duplicatePopupOwnedIds();
        const { owned, rest } = splitOwnedDuplicates(generals, ownedIds);
        this._gachaOwnedDuplicates = owned;
        const result = services().session.enrollGenerals(rest, { rebirthOnDuplicate: true, fromGacha: true });
        this._gachaDuplicateReservation = owned.length > 0 ? services().session.reserveDuplicateCards(owned) : null;
        return result;
    }

    /** DUP-05: ask rebirth / infusion for owned duplicates, then merge rebirths into the enroll result. */
    private async _routeGachaOwnedDuplicates(shown: Promise<void>): Promise<void> {
        const owned = this._gachaOwnedDuplicates;
        this._gachaOwnedDuplicates = [];
        const reservation = this._gachaDuplicateReservation;
        this._gachaDuplicateReservation = null;
        if (owned.length === 0) return;
        const cards = new Map<string, SpiritCard | null>();
        for (const general of owned) {
            if (!cards.has(general.id)) cards.set(general.id, await this._spiritCardForInfusion(general.id));
        }
        // 第一年不問：能升星就升星，滿星走復生，最後一行字告知；第二年起才開三選一
        const session = services().session;
        const progressBefore = (id: string) => reservation ? reservation.progressOf(id) ?? null : session.starUpProgress(id);
        const auto = starUpAutoOpens(session.currentYear) ? null : autoDuplicateRoutes(owned, progressBefore);
        const starsBefore = new Map(owned.map((general) => [general.id, progressBefore(general.id)?.stars ?? null]));
        if (!auto) await shown; // 三選一等結果頁出來才開
        const choices = auto ?? await this.askDuplicatePullRoutes(owned.map((general) => ({
            id: general.id,
            name: general.name,
            infusionAvailable: cards.get(general.id) !== null,
            starUp: progressBefore(general.id),
            ...(general.title ? { title: general.title } : {}),
            rarity: general.rarityTier === 'legendary' || general.rarityTier === 'mythic' ? 'SSR' : general.rarityTier === 'epic' ? 'SR' : 'R',
            rebirthCount: reservation?.rebirthCountOf(general.id) ?? services().session.roster.find((owned) => owned.id === general.id)?.rebirthCount ?? 1,
        })));
        // 收回預設、照選擇入帳寫在同一筆
        const release = session.holdActionSaves();
        const infusions: Array<() => Promise<void>> = [];
        this._deferredInfusionShows = infusions;
        let batch: StarUpBatchSummary | null = null;
        try {
        reservation?.revert();
        const rebirth = await services().session.addGenerals(rebirthTargetsOf(owned, choices), { rebirthOnDuplicate: true, fromGacha: true });
        const base = this._gachaEnrollResult ?? { added: [], duplicates: [], rebirths: [], bondPointsGained: 0 };
        this._gachaEnrollResult = {
            added: base.added,
            duplicates: [...base.duplicates, ...rebirth.duplicates],
            rebirths: [...base.rebirths, ...rebirth.rebirths],
            bondPointsGained: (base.bondPointsGained ?? 0) + rebirth.bondPointsGained,
        };
        this._starUpBatchBuffer = [];
        try {
            for (const general of starUpTargetsOf(owned, choices)) {
                const result = await services().session.addStarUpCard(general.id);
                if (auto) continue;
                if (result?.raised) void this._recruitLineToast(general.id, 'star_up').then((line) => this._showToast(line ?? services().i18n.tr('ui.lobby.toast.star_up', '{0} 升至 ★{1}', general.name, String(result.stars))));
                else if (result) this._showToast(services().i18n.tr('ui.lobby.toast.duplicate_card', '{0} 同名卡 +1', general.name));
            }
        } finally {
            batch = summarizeStarUpBatch(this._starUpBatchBuffer ?? []);
            this._starUpBatchBuffer = null;
        }
        if (auto) {
            this._gachaFlowCoordinator?.setResultNotice(autoDuplicateNotice(auto, (id) => owned.find((general) => general.id === id)?.name ?? id,
                (id) => starsBefore.get(id) ?? null, (id) => session.starUpProgress(id), (key, ...args) => services().i18n.t(key, ...args)), this._pendingStarUpBatch !== null);
        }
        for (const general of infusionTargetsOf(owned, choices)) {
            const card = cards.get(general.id);
            if (card) await this.openBloodlineInfusionResult(card, DUPLICATE_INFUSION_VALUE, general.id);
        }
        } finally {
            this._deferredInfusionShows = null;
            await release();
            await this._presentStarUpBatch(batch);
        }
        for (const show of infusions) await show();
    }

    /** Spirit card equipped in the general's destiny slot (provisional: record Bound_General_UID is the card uid). */
    private async _spiritCardForInfusion(generalId: string): Promise<SpiritCard | null> {
        const uid = spiritSlotViewOf(services().session.inventoryRecords, generalId, false).card?.Bound_General_UID;
        if (!uid) return null;
        return (await services().legacy?.getArchiver().getSpiritCard(uid)) ?? null;
    }

    /** 扣款、保底、入冊併成一次存檔：批次中途不寫，結束時只存一次 */
    private _batchGachaSave<T>(fn: () => T): T {
        this._gachaSaveBatching = true;
        try {
            return fn();
        } finally {
            this._gachaSaveBatching = false;
            this._saveGachaState();
        }
    }

    /** 扣款常先於效果：延到這個動作做完再寫，關頁時不會只剩扣款 */
    private readonly _queueGachaSave = coalesceSave(() => { void services().session.save().catch(() => undefined); });

    private _saveGachaState(): void {
        if (this._gachaSaveBatching) return;
        this._queueGachaSave();
    }
    private _gachaFlowCoordinator: GachaFlowCoordinator | null = null;
    private _gachaApi: GachaApi | null = null;
    private _gachaMainPools: GachaMainPoolConfig[] = [];
    private readonly _gachaCandidatesCache = new Map<string, GeneralConfig[]>();
    private _gachaPullPending = false;
    /** 按鈕同時聽 click 與 touch-end，同一次點擊會進來兩次；短時間內只算一次（PROG-2-9117） */
    private _lastGachaTapMs = 0;
    /** 抽卡確認（名將池、紅顏池）：第一次按只顯示扣款內容，短時間內再按同一顆才真的抽 */
    private readonly _gachaConfirmGate = new GachaSpendConfirmGate();
    private _ready = false;
    /** 大廳出現後才背景掛載的面板（PROG-2-9040） */
    private _deferredMounts: LobbyMountEntry[] = [];
    /** 背景面板排程器（PROG-2-9196）：換場景時 cancel，點到未建好的介面時 demand */
    private _mountScheduler: LobbyMountScheduler | null = null;
    /** 玩家最後一次操作時間（毫秒，performance.now 時間軸），排程器用來判斷閒置 */
    private _lastInputAt = 0;
    private _mountInputTouch: (() => void) | null = null;
    /** 回大廳不重建：去戰鬥前停放已掛的介面（Issue #2120） */
    private readonly _retention = new LobbyScreenRetention(() => services().i18n.currentLocale);
    private _offBeforeSwitch: (() => void) | null = null;
    private _offSkyWatch: (() => void) | null = null;
    private _offLobbyBridges: Array<() => void> = [];

    /** 等待 LobbyScene 資料初始化完成（供 headless smoke route 使用） */
    public async waitForReady(timeoutMs = 8000): Promise<boolean> {
        const start = Date.now();
        while (!this._ready && Date.now() - start < timeoutMs) {
            await new Promise<void>((r) => setTimeout(r, 80));
        }
        return this._ready;
    }

    async start() {
        SceneLoadProgress.begin(services().i18n.tr('ui.lobby.loading.preparing', '正在準備大廳'), 100);
        // 從這裡起算到大廳亮出：任何一步（讀檔、開場面板、預載、掛面板）不回來，到時都有重試與重新整理
        lobbyCoverDeadline.arm();
        try {
        setLobbyFrame(true); // 在任何版面計算之前
        installAdaptiveResolution();
        installOrientationDebugHook(); // 僅 ?orient= 測試參數才生效，預設關閉
        installOrientationAuto(); // 僅 ?orient=auto 才啟用自動偵測（直屏總開關，預設關閉）
        // A rotation reloads the hall. While mounting, or with a sub screen / popup open, the current design size is
        // kept (no overlap, no lost state) and the change is applied once the hall is idle again.
        markOrientationBuilt(peekOrientation());
        this._installReloadGate();
        // 讀存檔前先備妥服務（存檔後端、名冊、生命週期）；否則 load() 因未設定存檔服務而失敗，每次重開都被當成新玩家
        services().initialize(this.node);
        this._watchLobbyPanels();
        // 共通 API（PROG-2-9201）：本場景的錢包服務是單機權威，綁給本機 adapter 的 wallet.* 命令
        services().bindWalletAuthority(new GachaWalletPort(this._localGachaService));
        this._offBeforeSwitch = services().scene.onBeforeSwitch((target) => { this._cancelMountScheduler(); this._retention.onBeforeSwitch(target); });
        input.on(Input.EventType.KEY_UP, this._onEscapeKeyUp, this);
        this._offLobbyBridges = [
            bindLobbyShowToast(services().event),
            bindUiBackRequested(services().event, () => this._closeTopLobbyOverlay()),
            services().event.on(EVENT_SAVE_APPLY_FAILED, () => { this._setLobbyHidden(false); this._showSaveApplyRetry(); }),
        ];
        void this._loadLimitedPoolSchedule();
        // 為 LobbyScene 大背板生成穩定的組件背景
        const bgNode = this.node.getChildByName('Background');
        if (bgNode) {
            const bg = bgNode.getComponent(SolidBackground) || bgNode.addComponent(SolidBackground);
            bg.color = new Color(15, 20, 25, 255);
        }

        // 初始化子系統（列表與彈窗）
        const listNode = this.node.getChildByName('GeneralListPanel');
        this._listPanel = listNode?.getComponent(GeneralListComposite) || listNode?.addComponent(GeneralListComposite) || null;

        this._ensureWidget(listNode);

        const detailNode = this.node.getChildByName('GeneralDetailComposite');
        this._detailPanel = detailNode?.getComponent(GeneralDetailComposite) || detailNode?.addComponent(GeneralDetailComposite) || null;
        if (detailNode) setMaterialScope(detailNode, 'titan');
        this._ensureWidget(detailNode);
        // 武將詳情（傳承／道場分頁）的找人鈕：先關詳情面板，再走大街找人
        if (detailNode) {
            this._detailFindButton = this._mountFindPersonButton(detailNode, () => this._detailPanel?.hide());
            this._refreshDetailFindButton();
        }

        installSavePausedHint(() => { const blocked = services().saveBlocked; if (blocked) this._setLobbyHidden(false); return blocked || services().session.saveFailing; }, () => services().saveBlocked ? this._savePausedText() : saveFailedHintText(), {
            stale: () => outingTabGuard.blocked || services().saveStaleTab,
            copy: () => ({ body: outingTabGuard.blocked
                ? this._saveLoadText('ui.save_paused.other_tab_outing', '另一個分頁正在出巡，請回那一頁走完，再重新整理')
                : this._saveLoadText('ui.save_paused.other_tab', '另一個分頁有較新的進度，請重新整理'), button: this._saveLoadText('ui.save_paused.reload', '重新整理') }),
            reload: () => { reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { (game as unknown as { restart(): void }).restart(); }); },
        });
        lobbyPopupBudget.begin(() => isFirstYearPopupCapOn(services().session));
        installSeasonFriendshipFullToast();
        // 別的分頁出巡到一半：本頁不讀檔、不存檔（否則會替它結算撤退，它自己也存不回去）
        outingTabGuard.blocked = await outingTabGuard.heldElsewhere();
        if (outingTabGuard.blocked || !this.node?.isValid) return;
        this._isNewPlayer = !(await this._loadPlayerSave());
        if (!this._isNewPlayer) await this._catchUpSeasonEnd();
        if (!this.node?.isValid) return; // PROG-2-9196: scene already destroyed (switched away), stop quietly
        warnVolatileSaveOnce(this.node);
        // 新玩家開場不打擾，下次開啟再提醒
        if (!this._isNewPlayer) void remindEvictionOnce(this.node);
        // 開場優先（PROG-2-2223）：新玩家或讀檔接回開場時先掛開場面板、立刻顯示旁白，其餘面板之後再掛；
        // 後掛的面板一律放在最上層，所以每掛一個就把開場面板拉回最上層。舊玩家照原順序。
        const openingFirst = shouldMountOpeningFirst(this._isNewPlayer, services().session.openingPhase);
        if (openingFirst) {
            void this._loadGenerals().catch(() => undefined);
            await this._mountOpeningPanels();
            if (!this.node?.isValid) return;
            // 開場已在畫面上、有得按：看劇情的時間不算卡住；大廳到演完還沒好會重新起算
            if (this._isOpeningInProgress() && !this._destinyWaiting) lobbyCoverDeadline.done();
        }
        this._mountNotice.begin();
        // 轉向重載不重播進場彈窗（日報、季報、開場商品）；仍可從 ☰ 開
        this._fromRotate = consumeOrientationReload();
        if (!this._fromRotate) clearHeldOpeningNotices();
        // 邀約本次記憶（跳過、已收過）：每次進大廳（戰後、季推進、重開）清回空白；轉向重載不清
        if (!this._fromRotate) resetOpeningInviteVisit();
        // 有你的信小卡：本次大廳收掉（稍後）就不再掛；每次進大廳清回未收（不存檔）
        if (!this._fromRotate) this._letterHintDismissed = false;
        const mounts: Array<() => Promise<void>> = [
            () => this._mountCityLayer(),
            () => this._mountLobbyBackdrop(),
            () => this._mountSecondaryMainHubs(),
            () => this._mountSeasonHud(),
            () => this._mountCityHub(),
            () => this._mountOfficerHud(),
            () => this._mountNurtureFlow(),
            () => this._mountOpeningOffer(),
            () => this._mountSeasonChroniclePopup(),
            () => this._mountLordInteraction(),
            () => this._mountLobbyHall(),
            // 任務牆與詳情窗跟著大廳一起掛（PROG-2-9130）：資料是小 json，不必排在 40 多個背景介面之後，
            // 否則玩家進大廳時牆上沒有真任務、點了也開不出詳情
            () => this._mountHallBoard(),
            () => this._mountYear1Goals(),
            () => this._mountTodayThree(),
            async () => { await this._mountLobbyMissionDetailDialogPanel(); this._registerOwnedUi(UIID.LobbyMissionDetailDialog, this._createLobbyMissionDetailDialogController()); },
            // 紅顏展示只有「這次進大廳要自動開」才擋在載入前，其餘排到背景、點到再補建
            ...(services().session.shouldShowOpeningRedFace ? [() => this._mountRedFaceShowcase()] : []),
            ...(openingFirst ? [] : [() => this._mountOpeningPanels()]),
            () => this._mountDaughterRoutePopup(),
            () => this._mountMarriageProposalPopup(),
            () => this._mountPrisonerPopup(),
            async () => { this._offerAmiTenLetters(); },
        ];
        // 只在玩家點開時才用得到的彈窗／子畫面：大廳出現後再於背景掛載（PROG-2-9040）。
        // 大廳預先掛載數從 10 月的 6 個長到 60 多個，全部擋在載入遮罩前會讓進大廳越來越慢。
        this._deferredMounts = [
            // 點開才用的選將／出陣／人物介紹／圖鑑類（PROG-2-9046）：排最前面，大廳出現後最先補齊；
            // UIManager 控制器掛好才註冊，註冊前被點到時 open 回傳 false，不會當機
            { id: 'DuplicatePullPopup', run: () => this._bag.ensureDuplicatePullPopup() },
            { id: 'RankUnlockPopup', run: () => this._mountRankUnlockPopup() },
            { id: 'DeckSelect', run: () => this._mountDeckSelect() },
            { id: 'LeadSelect', run: () => this._mountLeadSelect() },
            { id: 'SortieSetup', run: () => this._mountSortieSetup() },
            { id: 'CharacterDs3Host', run: () => this._mountCharacterDs3Host() },
            { id: 'EliteTroopCodex', uiId: UIID.EliteTroopCodex, run: async () => { await this._mountEliteTroopCodexPanel(); this._registerOwnedUi(UIID.EliteTroopCodex, this._createEliteTroopCodexController()); } },
            { id: 'LobbyLeaderboard', uiId: UIID.LobbyLeaderboard, run: async () => { await this._mountLobbyLeaderboardPanel(); this._registerOwnedUi(UIID.LobbyLeaderboard, this._createLobbyLeaderboardController()); } },
            { id: 'SeasonReport', uiId: UIID.SeasonReport, run: async () => { await this._mountSeasonReportPanel(); this._registerOwnedUi(UIID.SeasonReport, this._createSeasonReportController()); } },
            { id: 'SandtableTerritory', uiId: UIID.SandtableTerritory, run: async () => { await this._mountSandtableTerritoryPanel(); this._registerOwnedUi(UIID.SandtableTerritory, this._createSandtableTerritoryController()); } },
            { id: 'GraduationRecord', run: () => this._mountGraduationRecord() },
            { id: 'AcademyGraduation', run: () => this._mountAcademyGraduation() },
            { id: 'AcademyFlow', run: () => this._mountAcademyFlow() },
            { id: 'ClanShrine', run: () => this._mountClanShrine() },
            { id: 'SeasonEventPopup', run: () => this._mountSeasonEventPopup() },
            { id: 'MindMailbox', run: () => this._mountMindMailbox() },
            { id: 'LineagePopup', run: () => this._mountLineagePopup() },
            { id: 'FactorFeedbackPopup', run: () => this._mountFactorFeedbackPopup() },
            { id: 'QuickSortiePopup', run: () => this._mountQuickSortiePopup() },
            { id: 'SeasonPass', run: () => this._mountSeasonPass() },
            { id: 'MentorBorrow', run: () => this._mountMentorBorrow() },
            { id: 'MentorHoldings', run: () => this._mountMentorHoldings() },
            { id: 'Kaimeng', run: () => this._mountKaimeng() },
            { id: 'MentorCardDetail', run: () => this._mountMentorCardDetail() },
            { id: 'GeneralVersionGallery', run: () => this._mountGeneralVersionGallery() },
            { id: 'HonorWall', run: () => this._mountHonorWall() },
            { id: 'NetworkStatus', run: () => this._mountNetworkStatus() },
            { id: 'LobbyRankingBoard', run: () => this._mountLobbyRankingBoard() },
            { id: 'BondingSetup', run: () => this._mountBondingSetup() },
            { id: 'BondingProposal', run: () => this._mountBondingProposal() },
            { id: 'JealousyPopup', run: () => this._mountJealousyPopup() },
            { id: 'ChildGrowthPopup', run: () => this._mountChildGrowthPopup() },
            { id: 'TenYearTrialPreview', run: () => this._mountTenYearTrialPreview() },
            { id: 'YearEndCeremony', run: () => this._mountYearEndCeremony() },
            { id: 'JobChange', run: () => this._mountJobChange() },
            { id: 'Domestic', run: () => this._mountDomestic() },
            { id: 'SpiritFamilyOverview', uiId: UIID.SpiritFamilyOverview, demandOnly: true, run: () => this._mountMirrorOnDemand(() => this._mountSpiritFamilyOverviewOnDemand()) },
            { id: 'BloodlineMirrorLoading', uiId: UIID.BloodlineMirrorLoading, demandOnly: true, run: () => this._mountMirrorOnDemand(() => this._mountBloodlineMirrorLoadingOnDemand()) },
            { id: 'RecruitHall', run: () => this._loadHeroPoolIds() },
            { id: 'RivalDiplomacy', run: () => this._mountRivalDiplomacy() },
            { id: 'JournalHub', run: () => this._mountJournalHub() },
            { id: 'GeneralJournal', run: () => this._mountGeneralJournal() },
            { id: 'BattleReview', run: () => this._mountBattleReview() },
            { id: 'Tournament', run: () => this._mountTournament() },
            { id: 'WishAltar', run: () => this._mountWishAltar() },
            { id: 'ExtremeTask', run: () => this._mountExtremeTask() },
            { id: 'MercenaryPanel', run: () => this._mountMercenaryPanel() },
            { id: 'RelationGraph', run: () => this._mountRelationGraph() },
            { id: 'SageOracle', run: () => this._mountSageOracle() },
            { id: 'RetireReview', run: () => this._mountRetireReview() },
            { id: 'SpiritCodex', run: () => this._mountSpiritCodex() },
            { id: 'UltimateCodex', run: () => this._mountUltimateCodex() },
            { id: 'ScoutPanel', run: () => this._mountScoutPanel() },
            { id: 'DestinyShop', run: () => this._mountDestinyShop() },
            { id: 'YearReport', run: () => this._mountYearReport() },
        ];
        // 條件項目事後插到最前面（在陣列裡展開條件陣列，完整型別檢查會推不出型別）
        if (!services().session.shouldShowOpeningRedFace) this._deferredMounts.unshift({ id: 'RedFaceShowcase', run: () => this._mountRedFaceShowcase() });
        await prefetchScreenSpecs(services().specLoader, lobbyBlockingScreens(peekOrientation()), peekOrientation());
        if (!this.node?.isValid) return;
        // 掛面板期間整個大廳不顯示，只留載入條；開場故事要邊看邊載，不蓋
        if (!openingFirst) this._setLobbyHidden(true);
        for (let index = 0; index < mounts.length; index++) {
            const mount = mounts[index];
            // 單一面板掛載失敗（舊存檔資料、畫面規格載入錯誤）只記錄並跳過，
            // 不可中斷整串掛載，否則「幕府大堂整備中」遮罩永遠收不起來（PROG-2-9035）
            try {
                await mount();
            } catch (error) {
                // PROG-2-9196: scene destroyed mid-mount is a normal abort, not a mount failure
                if (!this.node?.isValid) return;
                this._mountNotice.markFailed(`blocking-${index}`);
                UCUFLogger.error(LogCategory.UI, `[LobbyScene] 第 ${index} 個面板掛載失敗，已略過`, error);
            }
            if (!this.node?.isValid) return;
            if (openingFirst) this._keepOpeningOnTop();
            this._keepTodayThreeOnTop();
            // 掛面板佔前 80%，其後讀資料到大廳開好
            SceneLoadProgress.report(Math.floor(((index + 1) / mounts.length) * 80), 100);
        }
        if (!this.node?.isValid) return;
        await this._ensureAnnualRankingConfig();
        this._registerUIControllers();
        await services().ui.open(UIID.LobbyMain);
        if (!this.node?.isValid) return; // PROG-2-9196: scene already destroyed (switched away), stop quietly
        this._openingUiReady = true;
        // 開場優先掛載（PROG-2-2223）：大廳掛完才收起整備提示、顯示新手引導（引導要指向大廳按鈕）
        this._lobbyLoadingHint?.destroy();
        this._lobbyLoadingHint = null;
        this._openingPanels?.refreshOnboarding();
        this._refreshPopupAvailability();
        // 轉手機重載大廳：還沒收下的換季頁補開
        this._seasonWrap.show();
        // 首勝紅顏展示開著時先不彈俘虜窗，等紅顏關閉再彈（PROG-2-1129）
        if (!this._redFaceHost?.node.active) {
            this._openDaughterRoutePopupIfPending();
            this._openPrisonerPopupIfPending();
            this._openMarriageProposalPopupIfPending();
        }
        this._askVictoryEpiphanyIfPending();
        // 看小卡前關掉遊戲（或換場、轉向重載）：同一季還沒看過的補出
        this._noteStories(services().session.pendingSeasonStories());
        this._eventModals.story(services().session.pendingSeasonStories());
        this._bindSaveRecoveryToast();
        void this._applyGachaMentorJournal();
        // 新手樂趣 FUN-02／03／04（滿月酒、勝仗搭話、首次招募自我介紹；開場進行中不播，PROG-2-10185）
        if (!this._isNewPlayer && !this._isOpeningInProgress()) this._funDirectorStop = startFunLobbyDirector(this.node,
            () => isLobbyPanelOpen(this.node.children) || (lobbyPopupBudget.active && (!lobbyPopupBudget.hasRoom('fun') || !this._eventModals.isIdle())),
            () => lobbyPopupBudget.force('fun'));

        setMaterialScope(this.node, LOBBY_MATERIAL);
        // 動態注入輕提示系統 (Toast)
        const toastNode = new Node('ToastContainer');
        toastNode.layer = this.node.layer;
        toastNode.parent = this.node;
        this._ensureWidget(toastNode);
        toastNode.addComponent(ToastMessage);

        // 載入武將、技能與特效資料
        try {
            await Promise.all([
                services().loadSkills(),
                services().loadVfxEffects(),
                services().loadSeasonModifiers(),
                services().loadStarterYouthConfig(),
                services().loadStarterSeedlingConfig()
            ]);
            // 舊進度補給歲末託付的孩子：等輕提示掛好（下一幀才收得到）與幼苗設定讀完
            this.scheduleOnce(() => {
                if (settleEntrustedChild((message) => this._showToast(message)) && services().session.hasSaveService) void services().session.save();
            }, 0.1);
            
            this._generals = await this._loadGenerals();
            // 武將資料格式檢查（MVP-01）：只警告，不中斷大廳載入
            // 重載時掛面板那一步名單可能還抽不出來，模板注入後再查一次（已排著就不重排）
            queueMicrotask(() => { if (this.node?.isValid) this._offerAmiTenLetters(); });
            warnGeneralSchemaOnLoad(this._generals, 'LobbyScene data/generals');
            // 核心欄位覆蓋率（GDP-05）：只記一行摘要，不擋大廳載入
            UCUFLogger.info(LogCategory.DATA, `[GeneralCoreFields] ${formatCoreFieldCoverage(coreFieldCoverage(this._generals))}`);
            // 俘虜來投需要依 uid 查回武將配置（POW-07）
            services().session.setGeneralTemplates(this._generals);
            // 出巡快照結算放在 session／獎勵服務就緒後（發放成功才清快照）
            void this._settleInflightOuting();
            // 五份設定一起讀（原本一件接一件各一次往返）；後四份讀不到各自用預設，不擋大廳
            const optional = (path: string): Promise<{ raw?: unknown; error?: unknown }> =>
                services().resource.loadJson<unknown>(path, { tags: ['LobbyScene'] }).then((raw) => ({ raw }), (error: unknown) => ({ error }));
            const [encounterEnvelope, defenseData, newsData, gazetteData, scheduleData, rematchData] = await Promise.all([
                services().resource.loadJson<{ encounters: EncounterConfig[] }>('data/encounters', { tags: ['LobbyScene'] }),
                optional('data/year-end-defense'),
                optional('data/season-news-rules'),
                optional('data/season-gazette-pool'),
                optional('data/stage-season-schedule'),
                optional('data/stage-rematch'),
            ]);
            this._rematchConfig = (rematchData.raw as RematchConfig | undefined) ?? null;
            const allEncounters = encounterEnvelope.encounters ?? [];
            // 守城戰（PROG-2-9425）由年終流程開打，不進大廳開戰清單
            this._lobbyEncounters = allEncounters.filter((e) => !e.extreme && e.battleKind !== 'defense');
            this._extremeEncounters = allEncounters.filter((e) => e.extreme);
            this._defenseEncounters = allEncounters.filter((e) => e.battleKind === 'defense');
            // 年終守城三檔（PROG-2-9426）：讀不到用預設檔位
            try {
                if (defenseData.error) throw defenseData.error;
                this._yearEndDefense = parseYearEndDefenseConfig(defenseData.raw);
            } catch (defenseError) {
                this._yearEndDefense = DEFAULT_YEAR_END_DEFENSE;
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 年終守城設定載入失敗，改用預設檔位', defenseError);
            }
            // 季末小報規則（PROG-2-10150）：讀不到或壞掉用內建預設，不擋大廳
            try {
                if (newsData.error) throw newsData.error;
                this._seasonNewsRules = parseSeasonNewsRules(newsData.raw);
            } catch (newsError) {
                this._seasonNewsRules = DEFAULT_SEASON_NEWS_RULES;
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 季末小報規則載入失敗，改用預設', newsError);
            }
            // 三國小報頭條／吐槽池（PROG-2-gazette）：讀不到就沿用固定句，不擋大廳
            try {
                if (gazetteData.error) throw gazetteData.error;
                this._seasonGazettePool = parseSeasonGazettePool(gazetteData.raw);
            } catch (gazetteError) {
                this._seasonGazettePool = null;
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 三國小報池載入失敗，沿用固定句', gazetteError);
            }
            // 季節關卡排程（PROG-2-9421）：讀不到就不設季節閘門，不擋大廳
            try {
                if (scheduleData.error) throw scheduleData.error;
                this._stageSeasonSchedule = parseStageSeasonSchedule(scheduleData.raw);
            } catch (scheduleError) {
                this._stageSeasonSchedule = null;
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 季節關卡排程載入失敗，改為不設季節閘門', scheduleError);
            }
        } catch (error) {
            if (!this.node?.isValid) return;
            UCUFLogger.error(LogCategory.DATA, '[LobbyScene] 載入資料失敗:', error);
        }
        if (!this.node?.isValid) return;
        await this._setupRivalOfficers();
        if (!this.node?.isValid) return; // PROG-2-9196: scene already destroyed (switched away), stop quietly

        this._ready = true;
        this._startLobbyWire();
        this._bindYearEndReward();
        void this._fillVacantLead();
        this._battleResumePending = battleResumeEnabled();
        const entryAction = entryPopupAction(isReturnFromBattle(), this._fromRotate);
        // 載入遮罩收起後補檢查開場商品：載入中收到的 BattleSettled／Loaded 事件已被略過（PROG-2-9119）
        const offerPopup = this._wishOffer.openingOfferPopup;
        if (entryAction === 'mailbox') this._wishOffer.fileQuietOfferNote(); // 戰後靜默閘：紅顏來信收進信箱
        else if (entryAction === 'openNow') this._openOpeningOffer();
        ensureGlobalDevOverlay(this._localGachaService, undefined, () => { PlayerRosterService.clear(); }, () => {
            this._refreshWalletPreviewState();
        });
        // 生活層入口鈕（PROG-2-10472）：大廳左下「生活」鈕無條件常駐；網址帶 ?lifeProto 時另外自動打開生活層（PROG-2-10214）
        try { LifeProtoEntry.install(this.node); } catch (error) { UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] 生活層入口安裝失敗', error); }
        // 大廳右下「出去逛逛」圖片按鈕（PROG-2-10256）：照 StreetOpenGate 開放，未開放顯示鎖頭
        try { LifeStreetEntryButton.install(this.node); } catch (error) { UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] 出去逛逛入口安裝失敗', error); }

        // 共用元件展示頁：網址帶 ?uiKit=頁名 才打開（PROG-2-12785）
        installUiKitShowcase(this.node);

        // 核心架構合一：幕府政廳即為主大廳，登入後直接坐鎮大堂；新玩家開場走完才開（PROG-2-2222）
        if (!this._isOpeningInProgress()) this._openLobbyHall();
        this._setLobbyHidden(false);
        await whenLobbyBackgroundsReady(); // 底圖離開大廳時放掉了，載入畫面等它載好才收，不閃黑
        if (!this.node?.isValid) return;
        SceneLoadProgress.complete();
        lobbyCoverDeadline.done();
        // 載入進度完全收起後再刷新開場信件，避免舊玩家在 loading 期間看到信件疊在進度條上
        this._refreshLetterAfterLoad();
        // 載入遮罩完整關閉後再視條件開啟日報，避免日報浮在 loading progress 畫面上（Issue #2159）
        if (entryAction === 'openNow') this._openDailyReportIfPending();
        else if (entryAction === 'mailbox') this._quietDailyReport(); // 戰後靜默閘：日報收進信箱
        this._attachEventLines();
        if (this._battleResumePending) void this._askBattleResume();
        // 1226-f：進大廳與切回分頁時比對版本；大廳忙就晚點再跳
        this._offBuildUpdate = installBuildUpdatePrompt(this.node, {
            t: (key) => services().i18n.t(key),
            canShow: () => !services().saveStaleTab && this._isHallSafeToReload(),
            save: async () => { try { await services().session.save(); return true; } catch { return false; } },
        });
        // QA 快進（PROG-2-9582）：只靠共通 API 與已載入的存檔，不等背景面板，所以在背景掛載之前就啟動
        this._installQaSortieHook();
        void this._startQaFamily();
        void this._runDeferredMounts();
        } catch (error) {
            // 大廳開好前就失敗：不亮出半成品，停在載入頁（失敗字樣＋重新載入鈕）
            clearTimeout(this._hiddenWatchdog);
            SceneLoadProgress.fail();
            lobbyCoverDeadline.fail();
            UCUFLogger.error(LogCategory.LIFECYCLE, '[LobbyScene] 初始化失敗', error);
        }
    }

    /**
     * 背景掛載非必要面板（PROG-2-9040、PROG-2-9196）：
     * 熱門項目先建、其餘等玩家閒置且畫面不卡才建、玩家點到就立刻補建、換場景立刻取消。
     * 清單與預算在 data/lobby-mount-config.json。
     */
    private async _runDeferredMounts(): Promise<void> {
        const entries = this._deferredMounts;
        this._deferredMounts = [];
        const config = await this._loadLobbyMountConfig();
        if (!this.node?.isValid) return;
        const showProgress = config.showBackgroundProgress;
        // 預設不顯示右下角進度條，免得遮到信箱；設定檔打開才顯示
        if (showProgress) SceneLoadProgress.beginBackground(LOBBY_BACKGROUND_LOAD_PHASE, entries.length);
        const ownsProgress = () => showProgress && sceneLoadState.active && sceneLoadState.phase === LOBBY_BACKGROUND_LOAD_PHASE;
        const scheduler = new LobbyMountScheduler(entries, config, this._createMountEnv(), (done, total) => {
            if (ownsProgress()) SceneLoadProgress.report(done, total);
            if (this._isOpeningInProgress()) this._keepOpeningOnTop();
            this._keepTodayThreeOnTop();
        });
        this._mountScheduler = scheduler;
        this._installMountDemandHooks(scheduler);
        // 守城打完回大廳還停在第 4 季：不等其餘面板，先補建換年會用到的面板就自動換年（PROG-2-10163）
        if (isYearEndRolloverPending(services().session.gameTime, services().session.yearEndDefenseYear)) {
            void this._resumeYearEndRolloverEarly(scheduler);
        }
        await scheduler.runAll((id, error) => {
            // 玩家在背景掛載途中離開大廳（例如直接出征）時節點已銷毀、欄位讀到 null，屬正常中止不算錯誤（PROG-2-9108）
            if (!this.node?.isValid) return;
            this._mountNotice.markFailed(id);
            UCUFLogger.error(LogCategory.UI, `[LobbyScene] 背景面板 ${id} 掛載失敗，已略過`, error);
        });
        // 背景掛載途中離開大廳時節點已銷毀，不再收尾提示
        if (this.node?.isValid) { this._mountNotice.finish(); this._hallMountsDone = true; }
        if (scheduler.cancelled || !this.node?.isValid) return;
        if (ownsProgress()) SceneLoadProgress.complete();
        this._keepOpeningOnTop();
        this._reopenUnwatchedCeremony();
        this._maybeShowUnification();
        // 年終守城打完回到大廳（PROG-2-9426）：季報窗等背景面板掛好了才自動換年
        void this._resumeYearEndRollover();
    }

    private async _loadLobbyMountConfig(): Promise<LobbyMountConfig> {
        try {
            return normalizeLobbyMountConfig(await services().resource.loadJson<unknown>('data/lobby-mount-config', { tags: ['LobbyScene'] }));
        } catch {
            return normalizeLobbyMountConfig(null);
        }
    }

    private _createMountEnv(): LobbyMountEnv {
        // 先拆掉上一輪的排程與輸入監聽，避免重複呼叫時舊的 touch 監聽拆不掉（只靠 _mountInputTouch 覆寫會漏）
        this._cancelMountScheduler();
        const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        this._lastInputAt = now();
        const touch = () => { this._lastInputAt = now(); };
        this._mountInputTouch = touch;
        input.on(Input.EventType.TOUCH_START, touch, this);
        input.on(Input.EventType.MOUSE_DOWN, touch, this);
        input.on(Input.EventType.MOUSE_MOVE, touch, this);
        input.on(Input.EventType.KEY_DOWN, touch, this);
        const sleep = (sec: number) => new Promise<void>((resolve) => this.scheduleOnce(() => resolve(), sec));
        // 新玩家開場進行中維持原本逐幀掛載：開場旁白期間不節流，掛載也不跨進宿命轉蛋與少年挑選畫面（開場面板每次掛載後會被拉回最上層）
        const opening = () => this._isOpeningInProgress();
        return {
            now,
            nextFrame: () => sleep(0),
            wait: (ms) => sleep(opening() ? 0 : ms / 1000),
            lastFrameMs: () => (opening() ? 0 : director.getDeltaTime() * 1000),
            lastInputAt: () => (opening() ? -1e9 : this._lastInputAt),
        };
    }

    /** 玩家點到尚未建好的介面：UIManager 走補建，直接開面板的入口先補建再開 */
    private _installMountDemandHooks(scheduler: LobbyMountScheduler): void {
        services().ui.setMissingResolver(async (uiId) => {
            const id = scheduler.idForUi(uiId);
            if (id) await scheduler.demand(id);
        });
        for (const [method, id] of LOBBY_OPENER_MOUNT_IDS) {
            const self = this as unknown as Record<string, unknown>;
            const original = self[method];
            if (typeof original !== 'function') continue;
            const call = (args: unknown[]) => (original as (...a: unknown[]) => unknown).apply(this, args);
            self[method] = (...args: unknown[]) => {
                if (scheduler.isMounted(id) || scheduler.cancelled) return call(args);
                return scheduler.demand(id).then(() => call(args));
            };
        }
    }

    /** 取消背景建構並拆掉輸入監聽（換場景、onDestroy 呼叫） */
    private _cancelMountScheduler(): void {
        this._mountScheduler?.cancel();
        this._mountScheduler = null;
        services().ui.setMissingResolver(null);
        if (this._mountInputTouch) {
            input.off(Input.EventType.TOUCH_START, this._mountInputTouch, this);
            input.off(Input.EventType.MOUSE_DOWN, this._mountInputTouch, this);
            input.off(Input.EventType.MOUSE_MOVE, this._mountInputTouch, this);
            input.off(Input.EventType.KEY_DOWN, this._mountInputTouch, this);
            this._mountInputTouch = null;
        }
    }


    /** 他國逐將名冊與重算情境（E-9，PROG-2-1715）；失敗時他國照舊以兵力計軍力 */
    private async _setupRivalOfficers(): Promise<void> {
        if (this._generals.length === 0) return;
        try {
            const [rosters, troops, difficultyTable] = await Promise.all([
                services().resource.loadJson<RivalRostersConfig>('data/rival-rosters', { tags: ['LobbyScene'] }),
                services().resource.loadJson<RivalOfficerSetupInput['troops']>('data/troops', { tags: ['LobbyScene'] }),
                services().resource.loadJson<unknown>('data/ai-difficulty', { tags: ['LobbyScene'] }),
            ]);
            const session = services().session;
            const setup = buildRivalOfficerSetup({
                rosters,
                generals: this._generals as unknown as RivalSetupGeneral[],
                troops,
                difficultyTable,
                playerOwnedIds: new Set(session.roster.map((g) => g.templateId ?? g.id)),
            });
            session.setRivalOfficerContext(setup.rosters, setup.context, rivalRulerIds(rosters));
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 他國名冊載入失敗，軍力改以兵力計:', error);
        }
    }

    /** 本場景實例登記到 UIManager 的控制器；UIManager 是程序共用服務，離開場景時要逐一取消登記 */
    private readonly _ownedUi: { uiId: UIID; controller: IUIManagedController }[] = [];

    private _registerOwnedUi(uiId: UIID, controller: IUIManagedController): void {
        services().ui.register(uiId, controller);
        this._ownedUi.push({ uiId, controller });
    }

    /** 離開場景：只移除仍是本實例登記的控制器（新場景若已同名登記則保留） */
    private _unregisterOwnedUi(): void {
        for (const { uiId, controller } of this._ownedUi.splice(0)) {
            services().ui.unregister(uiId, controller);
        }
    }

    protected onEnable(): void {
        installLeftoverCheck();
    }

    /** 武將人生情境台詞（?eventLines=1，預設關）：大廳亮出後開始講，離開大廳清掉 */
    private _detachEventLines: (() => void) | null = null;

    private _attachEventLines(): void {
        this._detachEventLines?.();
        // 台詞檔借在自己的範圍裡，離開大廳一次還清；開關沒開就不會開範圍、不讀檔
        let res: ResourceScope | null = null;
        const detach = attachEventLines({
            locale: () => services().i18n.currentLocale,
            nameOf: (id) => services().session.roster.find((g) => g.id === id)?.name ?? null,
            load: async (dir, id) => {
                const path = generalLinePath(dir, id);
                res ??= services().resource.scope('LobbyEventLines');
                if (!res.has(path, 'json')) return null;
                return (await res.load<unknown>(path, 'json').catch(() => null))?.asset ?? null;
            },
            say: (name, line) => { services().event.emit('SHOW_TOAST', { message: `${name}：${line}`, duration: 3, lobby: true }); },
        });
        this._detachEventLines = detach && (() => { detach(); res?.dispose(); });
    }

    protected onDestroy(): void {
        this._seasonWrap.dispose();
        this._cancelMountScheduler();
        this._detachEventLines?.();
        this._detachEventLines = null;
        // 傳令播到一半就換場景：橫幅暫停要放掉
        if (this._guideSpeaking) { this._guideSpeaking = false; this._holdBanners('sortieHint', false); }
        sendHallBleed(null);
        setLobbyFrame(false);
        this._lobbyBackdrop?.dispose();
        releaseLobbyBackgrounds();
        lobbyCoverDeadline.done();
        cancelLobbyGuideSpeech();
        clearTimeout(this._hiddenWatchdog);
        SceneLoadProgress.block(false);
        this._outingFlow?.dispose();
        clearReturnFromBattle();
        // 還沒回答就離開大廳：立刻收掉，提議放回去
        this._epiphanyCard?.cancel();
        this.unschedule(this._tickRotateGate);
        this.unschedule(this._tickOverlayRules);
        setOrientationReloadGate(null);
        this._rotateGate?.hide();
        this._rotateGate = null;
        this._eventModals.dispose();
        this._showcaseArt.releaseAll();
        // 在子頁裡離開大廳：提示不能一直收著
        this._holdLobbyNews(false);
        this._holdBanners('subpage', false);
        this._rewardScreen?.destroy();
        this._rewardScreen = null;
        this._seasonNewsPopup.dispose();
        this._missionScreensRef?.destroy();
        this._missionScreensRef = null;
        this._domestic?.detach();
        // 離開大廳（例如進戰場）要停掉站位輪換計時器，否則回大廳時舊場景的計時器仍在跑，讀到已銷毀的欄位（PROG-2-9103）
        this._lobbyHall?.stopStageTicking();
        // v66 頂欄資源點擊監聽（PROG-2-12786）：離開大廳即取消，避免事件重複累積
        this._lobbyHall?.releaseV66ResTap();
        releaseV66TopResAtlas();
        this._lobbyHall = null;
        this._offSkyWatch?.();
        this._offSkyWatch = null;
        this._offBeforeSwitch?.();
        this._offBeforeSwitch = null;
        this._funDirectorStop?.();
        this._funDirectorStop = null;
        this._offBuildUpdate?.();
        this._offBuildUpdate = null;
        this._unwatchLobbyPanels();
        input.off(Input.EventType.KEY_UP, this._onEscapeKeyUp, this);
        for (const unbind of this._offLobbyBridges) unbind();
        this._offLobbyBridges = [];
        for (const unsubscribe of this._sessionEventUnsubscribers) {
            unsubscribe();
        }
        this._sessionEventUnsubscribers.length = 0;
        void services().ui.closeAll();
        this._unregisterOwnedUi();
        detachCurrencyCheatPanel();
        detachRosterClearButton();
    }

    private _offBuildUpdate: (() => void) | null = null;

    /** 同一時間只保留一個未完成的讀檔請求，逾時重試時不疊加新的 IndexedDB 讀取（PROG-2-12295） */
    private _saveLoadInFlight: Promise<boolean> | null = null;

    private _startSaveLoad(): Promise<boolean> {
        if (!this._saveLoadInFlight) {
            const pending = services().session.load();
            this._saveLoadInFlight = pending;
            void pending.then(() => undefined, () => undefined).then(() => {
                if (this._saveLoadInFlight === pending) this._saveLoadInFlight = null;
            });
        }
        return this._saveLoadInFlight;
    }

    private _saveLoadText(key: string, fallback: string): string {
        const text = services().i18n.t(key);
        return text === key ? fallback : text;
    }

    /** 視窗在等玩家按：載入幕倒數暫停，按了接著數 */
    private _waitingForPlayer<T>(answer: Promise<T>): Promise<T> {
        lobbyCoverDeadline.hold();
        return answer.then((value) => { lobbyCoverDeadline.resume(); return value; });
    }

    /** 讀檔逾時：跳出提示，等玩家按「重試」才 resolve */
    private _waitSaveLoadRetry(): Promise<boolean> {
        return this._waitingForPlayer(new Promise<boolean>((resolve) => {
            showConfirmModal(this.node, {
                touch: true,
                key: 'lobby.save-load-timeout',
                title: this._saveLoadText('ui.save_load_timeout.title', '存檔讀取逾時'),
                body: this._saveLoadText('ui.save_load_timeout.body', '讀取存檔花太久，可能是瀏覽器的本機儲存被卡住。請按重試再試一次。'),
                buttons: [{ label: this._saveLoadText('ui.save_load_timeout.retry', '重試'), primary: true, onClick: () => { if (!coverDeadline.retry()) resolve(true); } }, // 整頁重來：原本的讀檔請求可能永遠不回
                    { label: this._saveLoadText('ui.save_paused.reload', '重新整理'), onClick: () => { if (!coverDeadline.retry()) resolve(true); } }],
            });
        }));
    }

    /** 目前的抽池重試視窗名（_keepOpeningOnTop 要把它蓋回最上層） */
    private _destinyRollPrompt = '';
    private _destinyRollPrompts = 0;

    /** 抽宿命池太久：提示連線慢、可再等；等過一次仍逾時多給「重新整理」（存檔佇列卡死時只有重載丟得掉） */
    private _askDestinyRollRetry(retried: boolean): Promise<void> {
        // 鈕按下後視窗要到本幀結束才移除，key 帶次數避免拿到上一個正在銷毀的視窗
        const key = `lobby.destiny-roll-retry.${++this._destinyRollPrompts}`;
        this._destinyRollPrompt = confirmModalNodeName(key);
        return new Promise<void>((resolve) => {
            const retry = { label: this._saveLoadText('ui.destiny_roll_slow.wait', '再等等'), primary: true, onClick: () => resolve() };
            const reload = {
                label: this._saveLoadText('ui.save_paused.reload', '重新整理'),
                onClick: () => {
                    // 重載成功就不再往下；失敗才回去再提示
                    if (!reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { (game as unknown as { restart(): void }).restart(); })) resolve();
                },
            };
            showConfirmModal(this.node, {
                touch: true,
                key,
                title: this._saveLoadText('ui.destiny_roll_slow.title', '連線較慢'),
                body: this._saveLoadText('ui.destiny_roll_slow.body', '連線有點慢，正在等結果…'),
                buttons: retried ? [reload, retry] : [retry],
            });
        });
    }

    private _openingRetryPrompts = 0;

    /** 開局失敗：只有一顆重試鈕 */
    private _askOpeningRetry(): Promise<void> {
        // key 帶次數，避免拿到上一個正在銷毀的視窗
        const key = `lobby.opening-retry.${++this._openingRetryPrompts}`;
        return new Promise<void>((resolve) => {
            showConfirmModal(this.node, {
                touch: true,
                key,
                title: this._saveLoadText('ui.retry', '重試'),
                body: this._saveLoadText('ui.battle_resume.failed', '剛才沒有成功，請再試一次。'),
                buttons: [{ label: this._saveLoadText('ui.retry', '重試'), primary: true, onClick: () => resolve() }],
            });
        });
    }

    private _saveLoadFailures = 0;

    /** 常駐提示的字；換場景後仍會被呼叫，只用全域服務 */
    private _savePausedText(): string {
        return this._saveLoadText('ui.save_paused.hint', '進度暫停儲存，回大廳重試');
    }

    /** 讀檔出錯（非逾時）：重試（主要）或重新開始 */
    private _askSaveLoadFailed(): Promise<'retry' | 'restart'> {
        // 鈕按下後視窗要到本幀結束才移除，key 帶次數避免拿到上一個正在銷毀的視窗
        const key = `lobby.save-load-failed.${++this._saveLoadFailures}`;
        return this._waitingForPlayer(new Promise<'retry' | 'restart'>((resolve) => {
            showConfirmModal(this.node, {
                touch: true,
                key,
                title: this._saveLoadText('ui.save_load_failed.title', '存檔讀取失敗'),
                body: this._saveLoadText('ui.save_load_failed.body', '舊進度還在，這次沒有讀出來。\n請按重試；一直失敗請重新開啟遊戲。'),
                buttons: [
                    { label: this._saveLoadText('ui.save_load_failed.restart', '重新開始'), onClick: () => resolve('restart') },
                    { label: this._saveLoadText('ui.save_load_failed.retry', '重試'), primary: true, onClick: () => resolve('retry') },
                ],
            });
        }));
    }

    /** 重新開始的二次確認 */
    private _confirmAbandonSave(): Promise<boolean> {
        const key = `lobby.save-load-abandon.${this._saveLoadFailures}`;
        return this._waitingForPlayer(new Promise<boolean>((resolve) => {
            showConfirmModal(this.node, {
                touch: true,
                key,
                title: this._saveLoadText('ui.save_load_failed.confirm_title', '確定要重新開始？'),
                body: this._saveLoadText('ui.save_load_failed.confirm_body', '舊進度讀不出來，遊戲裡將無法還原。\n原始資料會另存一份。'),
                buttons: [
                    { label: this._saveLoadText('ui.save_load_failed.confirm_ok', '確定重新開始'), onClick: () => resolve(true) },
                    { label: this._saveLoadText('ui.cancel', '取消'), primary: true, onClick: () => resolve(false) },
                ],
            });
        }));
    }

    /** 放棄讀不出的舊檔並重新載入；備份沒寫成回 false。成功後不再返回（等重新載入或玩家重開遊戲） */
    private async _abandonSaveAndReload(): Promise<boolean> {
        if (!(await services().abandonUnreadableSave())) return false;
        PlayerRosterService.clear();
        services().session.setAutoSave(false);
        if (!reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { (game as unknown as { restart(): void }).restart(); })) {
            showConfirmModal(this.node, {
                touch: true,
                key: 'lobby.save-load-reload-fail',
                title: this._saveLoadText('ui.save_load_failed.confirm_title_done', '請重新開啟遊戲'),
                body: this._saveLoadText('save.reload.fail', '重新載入沒有成功，請重新開啟遊戲。'),
                buttons: [],
            });
        }
        return new Promise<boolean>(() => { /* 舊記憶體不可再往下跑 */ });
    }

    /** 同步衝突套用失敗：存檔已停，請玩家重試；仍失敗就再問一次 */
    private _showSaveApplyRetry(): void {
        if (!this.node?.isValid) return;
        showConfirmModal(this.node, {
            touch: true,
            key: `lobby.save-apply-failed.${++this._saveLoadFailures}`,
            title: this._saveLoadText('ui.save_apply_failed.title', '同步存檔失敗'),
            body: this._saveLoadText('ui.save_apply_failed.body', '新進度沒有套用成功，已暫停存檔。\n請按重試；一直失敗請重新開啟遊戲。'),
            buttons: [{
                label: this._saveLoadText('ui.save_load_failed.retry', '重試'), primary: true,
                onClick: () => { void services().cloudSave?.retryApply(); },
            }],
        });
    }

    /** 開場讀檔：只有確實沒有存檔才是新局；逾時或任何讀檔錯誤都停在提示，不往下走 */
    private async _loadPlayerSave(): Promise<boolean> {
        for (;;) {
            try {
                const loaded = await withTimeout(this._startSaveLoad(), SESSION_LOAD_TIMEOUT_MS, 'session.load');
                return this._applyLoadedSave(loaded);
            } catch (error) {
                if (!this.node?.isValid) return false;
                if (isLoadTimeoutError(error)) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 讀取玩家存檔逾時，等待玩家重試', error);
                    await this._waitSaveLoadRetry();
                } else {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 讀取玩家存檔失敗，等待玩家處理', error);
                    if (await this._askSaveLoadFailed() === 'restart' && await this._confirmAbandonSave()) {
                        await this._abandonSaveAndReload();
                    }
                }
                if (!this.node?.isValid) return false;
            }
        }
    }

    /** 上次換季後、季末步驟跑完前被關掉：大廳還沒開、玩家不能行動時先補上（年終典禮的補看在面板掛完後，排在這之後） */
    private async _catchUpSeasonEnd(): Promise<void> {
        await services().session.catchUpSeasonEndOnLoad(services().api, () => withTimeout((async () => {
            await services().loadBloodlineRuleTables(); // 物品表與占用規則要先載好，掛單與採購才扣得到貨
            return this._loadSeasonPayrollConfig();
        })(), SESSION_LOAD_TIMEOUT_MS, 'season-end.config'));
    }

    private _applyLoadedSave(loaded: boolean): boolean {
        UCUFLogger.info(LogCategory.DATA, loaded ? '[LobbyScene] 已讀取玩家存檔' : '[LobbyScene] 沒有玩家存檔，從新局開始');
        // 登入（連續登入 PROG-2-0987、三國日報 PROG-2-1170、離線互動 PROG-2-1193）：讀檔後記一次，當天第一次登入會生成日報
        const session = services().session;
        // Daily jade is credited asynchronously (login and first outing of the day), so listen before the login is recorded
        this._sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.DailyJadeGranted, (payload: { amount: number; streak: boolean; streakAmount: number; origin?: string }) => {
            // 出巡來源的靈玉已列在出巡領獎畫面，不另跳
            if (!shouldShowDailyJadeNotice(payload)) return;
            // Streak bonus is shown as a small note under the gems row, reusing the old toast.daily_jade_streak key.
            // The arg is only the streak part, so the note does not read as the whole daily grant.
            const notes = payload.streak ? { gems: { key: 'toast.daily_jade_streak', zhTW: '連登滿七天　靈玉 +{0}', arg: String(payload.streakAmount) } } : undefined;
            const notice = rewardNotice('daily_jade', { gems: payload.amount }, [], 'town', [], notes);
            // 新玩家：開場第一畫面還在，先存住，等開場與大廳都好再跳（_refreshPopupAvailability 會放行）；老帳號照舊立刻跳
            if (this._isNewPlayer || this._isOpeningInProgress()) {
                if (notice) holdDailyJadeNotice(notice);
                this._flushPendingDailyJade();
                return;
            }
            this._autoReward(`dailyJade:${payload.origin ?? 'login'}`, notice);
        }));
        this._sessionEventUnsubscribers.push(bindLoginMakeupReward(services().event, GAME_SESSION_EVENTS.LoginMakeupGranted,
            (notice) => { this._autoReward('loginMakeup', notice); }));
        const foodBefore = session.military.food;
        let loginGold = 0;
        session.recordLoginAt(Date.now(), (amount) => { this._localGachaService.grantCurrency('gold', amount); loginGold += amount; });
        this._autoReward('loginDispatch', rewardNotice('dispatch', { gold: loginGold, grain: session.military.food - foodBefore }));
        this._showDailyNews();
        return loaded;
    }

    private _rewardScreen: RewardScreen | null = null;

    /** Mission gains as a reward notice; the faces are those who brought something back */
    private _missionRewardNotice(cards: readonly HallMissionReportCard[]): RewardNotice | null {
        const sum = (pick: (card: HallMissionReportCard) => number): number => cards.reduce((total, card) => total + Math.max(0, pick(card)), 0);
        const earners = cards.filter((card) => card.gains.grain > 0 || card.gains.gold > 0 || card.gains.silver > 0).map((card) => card.generalId);
        return rewardNotice('mission', { gold: sum((c) => c.gains.gold), grain: sum((c) => c.gains.grain), silver: sum((c) => c.gains.silver) }, earners);
    }

    /** Shared reward screen, built on first use */
    private _rewards(): RewardScreen {
        return this._rewardScreen ??= new RewardScreen(this.node, {
            tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
            onLocaleChanged: (handler) => services().i18n.onLocaleChanged(handler),
            flyTarget: (res) => this._lobbyHall?.resourceNode(res) ?? null,
            refreshBar: () => { if (this.isValid) this._refreshWalletPreviewState(); },
        });
    }

    /** 每日補貼（ECO-06，PROG-2-1340）：登入後低資源才補；黃金入錢包，有補才跳領獎畫面並存檔 */
    private _claimDailySubsidy(): void {
        // Once per scene load, and only once the opening is over: a new game started by the opening resets the record
        if (this._subsidySettled || !this._openingUiReady || this._isOpeningInProgress()) return;
        this._subsidySettled = true;
        const gacha = this._localGachaService;
        const session = services().session;
        const grants = session.claimDailySubsidy(Date.now(), gacha.getCurrencyAmount('gold'), (amount) => { gacha.grantCurrency('gold', amount); });
        if (!dailySubsidyText(grants)) return;
        void session.save().catch(() => undefined);
        // Already credited and saved above; only the screen is held until the opening and its popups are done
        holdDailySubsidyNotice(rewardNotice('daily_supply', { gold: grants.gold, grain: grants.food, troops: grants.troops }, [], 'yamen'));
        // 入帳同一段就扣住頂欄，不然數字會先跳上去、開窗時掉回來、收下再升
        // 第一年有連跳上限：可能這次輪不到，等開窗前才扣，免得頂欄一直少顯示
        if (!lobbyPopupBudget.active) this._reserveSubsidy();
        this._flushPendingSubsidy();
    }

    /** 本場景已扣住頂欄的補給通知：同一筆只扣一次；換場景是新的 RewardScreen，扣住的量跟著舊場景消失 */
    private _reservedSubsidy: RewardNotice | null = null;

    private _reserveSubsidy(): void {
        const notice = peekDailySubsidyNotice();
        if (!notice || notice === this._reservedSubsidy || !this.node?.isValid) return;
        this._reservedSubsidy = notice;
        this._rewards().reserve(notice);
    }

    /** Opens the held daily-supply screen once the lobby is up and no opening step, letter or tutorial is on screen */
    private _flushPendingSubsidy(): void {
        const notice = peekDailySubsidyNotice();
        if (!notice || !this.node?.isValid) return;
        this._sortieHint?.refresh(); // 傳令排在前面
        if (this._guideSpeaking) return;
        const session = services().session;
        const open = shouldPresentDailySubsidy({
            pending: true,
            openingUiReady: this._openingUiReady,
            openingInProgress: this._isOpeningInProgress(),
            onboarding: session.onboarding,
            openingLetter: session.openingLetter,
        });
        if (!open || !lobbyPopupBudget.take('dailySupply')) return;
        // 上一個場景領的、這裡還沒扣過的要先扣，收下時的釋放才對得上
        this._reserveSubsidy();
        releaseDailySubsidyNotice();
        void this._eventModals.reservedReward(notice);
    }

    /**
     * 三國日報（PROG-2-1173）與晨報（PROG-2-1174）：讀檔時擷取未讀內容，由日報頁顯示（PROG-2-12399）；
     * 擷取後只存檔（剛生成的日報要留住），已讀等日報頁真的畫出來才標
     */
    /** 舊存檔主將空著：進大廳補一次並告知；開場還沒走完（含新玩家）不動，主將由開場指定 */
    private async _fillVacantLead(): Promise<void> {
        if (this._isNewPlayer || this._isOpeningInProgress()) return;
        try {
            const line = await services().session.fillVacantLead();
            if (!line || !this.isValid) return;
            const message = formatTallyLine(line, (key, ...args) => services().i18n.t(key, ...args));
            services().event.emit('SHOW_TOAST', { message, duration: 3, lobby: true });
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 補主將失敗', error);
        }
    }

    private _showDailyNews(): void {
        const session = services().session;
        // 復仇取回（RET-05）：日報有帶百分比的復仇且有可取回的缺糧才顯示按鈕；面板內容在此定下
        const revengeAvailable = session.revengeRecoverable > 0 && session.dailyNews.news.some((item) => item.type === 'REVENGE' && item.pct !== undefined);
        this._dailyReport = DailyReportController.capture(session.dailyNews, session.morningReport, new Date(), revengeAvailable, (key, ...args) => services().i18n.t(key, ...args), (name) => { const general = session.roster.find((g) => g.name === name); return general ? { id: general.id, gender: general.gender } : null; });
        if (!this._dailyReport) return;
        void session.save().catch(() => undefined);
    }

    /** 官職區塊（OFC-08 顯示段）：以 UCUF JSON（lobby-officer-hud-screen）顯示階位與經驗，資料來自 officerDisplayOf */
    private async _mountOfficerHud(): Promise<void> {
        this._officerPanels = new OfficerPanelsController<UIScreenPreviewHost>({
            mountHost: (hostName, screenId, bindings) => this._mountPreviewScreenHost(hostName, screenId, bindings),
            officerState: () => services().session.officerState,
            tierRows: () => this._officerTierRows,
            lookup: (key: string, ...args: string[]): string => services().i18n.t(key, ...args),
        });
        await this._officerPanels.mount();
        rebuildOnRotate(this._officerPanels.pageHost, () => { this._officerPanels?.refresh(); });
        const refresh = (): void => { this._refreshOfficerHud(); };
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.Loaded, refresh),
            services().event.on(GAME_SESSION_EVENTS.OfficerPromoted, (payload: { tiers: number[] }) => {
                refresh();
                // 晉升一次性獎勵（PROG-2-1197）：同一階只會發一次晉升事件
                const gold = officerPromotionRewardTotal(payload.tiers);
                if (gold > 0) this._localGachaService.grantCurrency('gold', gold);
                const promotionToasts = [...officerPromotionNoticeOf(payload.tiers), ...officerPromotionScriptLines(payload.tiers)];
                for (const message of promotionToasts) {
                    services().event.emit('SHOW_TOAST', { message, duration: 2, lobby: true });
                }
                const toastsEndAt = Date.now() + promotionToasts.length * 2200;
                // 晉升大廳導流（PROG-2-9610）：若有新解鎖功能，設置武將頭頂金色「！」與導流泡泡
                // 只有新解鎖功能帶有大廳入口時才導流，避免「立即前往」找不到目的地；僅存記憶體，重進大廳即清除
                const hallGuide = buildPromotionHallGuide(payload.tiers, (k, ...args) => services().i18n.t(k, ...args));
                this._pendingPromotionGuide = hallGuide?.primaryFeature.lobbyAction ? hallGuide : null;
                this._promotionGuideGeneralId = null;
                if (this._pendingPromotionGuide && hallGuide) {
                    const actionId = hallGuide.primaryFeature.lobbyAction as LobbyActionId;
                    this._guideQueue.enqueue({
                        id: 'officer-promotion',
                        priority: 'officer-promotion',
                        markStyle: PROMOTION_MARK_STYLE,
                        guideSpeech: hallGuide.guideSpeech,
                        acceptLabel: hallGuide.acceptLabel,
                        declineLabel: hallGuide.declineLabel,
                        actionId,
                        onAccept: () => {
                            this._pendingPromotionGuide = null;
                            this._promotionGuideGeneralId = null;
                            this._guideQueue.dequeue('officer-promotion');
                            this._lobbyHall?.refreshStage(Date.now() / 1000);
                            this._runCityHubAction(actionId);
                        },
                        onDecline: () => {
                            this._pendingPromotionGuide = null;
                            this._promotionGuideGeneralId = null;
                            this._guideQueue.dequeue('officer-promotion');
                            this._lobbyHall?.refreshStage(Date.now() / 1000);
                        },
                    });
                    this._lobbyHall?.refreshStage(Date.now() / 1000);
                }
                // 升官動畫（官職系統 E-6，PROG-2-1859）：每升一階播一次大字定格
                // 晉升解鎖彈窗（PROG-2-9151）：定格動畫播完再列出這次新開放的功能
                // 提示（朝議已定…）會蓋住彈窗標題，等提示播完才跳彈窗
                void this._playOfficerPromotionFreeze(payload.tiers)
                    .then(() => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, toastsEndAt - Date.now()))))
                    .then(() => {
                        // The scene may be gone by now; the gold was credited before the animation
                        if (!this.isValid) return;
                        services().event.emit('HIDE_TOAST'); // 還沒播完的提示直接收掉，避免蓋住彈窗標題
                        this._showRankUnlockPopup(payload.tiers);
                        const lead = services().session.leadGeneralId;
                        void this._eventModals.reward(rewardNotice('promotion', { gold }, lead ? [lead] : []));
                    });
            }),
            services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => {
                const session = services().session;
                const translate = (key: string, ...args: string[]) => services().i18n.t(key, ...args);
                // 雙卡結算（SPI-12，PROG-2-2084）：大廳換季時陣亡名將的英靈卡與虎符細項接在虎符提示後
                // 他國提議要能當場過去回覆：改開小卡；其他通知照舊用提示
                const rival = session.consumeRivalNotices().filter((notice) => !this._offerRivalProposal(notice));
                const rumors = session.consumeRumorOutcomes().map((o) => rumorOutcomeLine(o, nationDef(o.nationId)?.name ?? o.nationId, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args), services().i18n.locale));
                for (const message of [...rumors, ...rival, ...session.consumeTallyNotices(translate), ...session.consumeDualCardSettlementLines(translate)]) {
                    services().event.emit('SHOW_TOAST', { message, duration: 3, lobby: true });
                }
            }),
        );
    }

    private _refreshOfficerHud(): void {
        this._officerPanels?.refresh();
    }

    /** 畢業紀錄畫面（PROG-2-0746）：固定 5 列、分頁按鈕；資料來自培育服務的畢業紀錄，每次打開都重算 */
    private async _mountGraduationRecord(): Promise<void> {
        this._graduation = new GraduationRecordController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('GraduationRecordHost', 'nurture-graduation-screen', bindings),
            rows: () => nurtureGraduationRows(services().nurture.getState().graduationRecords ?? [], (key: string): string => services().i18n.t(key)),
        });
        await this._graduation.mount();
    }

    private _setGraduationOpen(open: boolean): void {
        this._graduation?.setOpen(open);
    }

    /** 祠堂聲望畫面（PROG-2-1958）：聲望值、階層稱號、福祉與每日供奉；升階時提示 */
    private async _mountClanShrine(): Promise<void> {
        const shrine = new ClanShrineController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('ClanShrineHost', 'clan-shrine-screen', bindings),
            apply: (host, view) => { if (host.binder) applyFlowView(host.binder, view); },
            prestige: () => services().session.clanPrestige,
            tier: () => services().session.clanPrestigeTier,
            canClaim: (epochMs) => services().session.canClaimShrineOffering(epochMs),
            claim: (epochMs) => services().session.claimShrineOffering(epochMs),
            offeringPills: GameSession.SHRINE_OFFERING_PILLS,
            now: () => Date.now(),
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); },
            // 親子談話（PROG-2-10070）：讀家族孩子走 family.childLedger，談話走 family.talkToChild；好感與次數由權威端入帳
            child: {
                snapshot: async () => {
                    const res = await services().api.query<FamilyChildLedgerResult>('family.childLedger', {});
                    return isApiFail(res) ? null : res.result;
                },
                talk: async (childId) => {
                    const res = await services().api.cmd<FamilyTalkToChildResult>('family.talkToChild', { childId });
                    if (!isApiFail(res)) return { ok: true, result: res.result };
                    return { ok: false, reason: res.reason === 'FAMILY_CHILD_TALKED' ? 'already-talked' : res.reason === 'FAMILY_CHILD_UNKNOWN' ? 'unknown-child' : 'error' };
                },
                t: this._panelT,
                // 幼兒近況與摸頭、待產倒數與胎教祈福（PROG-2-10235）：全走 family.* 命令，次數與扣款由權威端判定
                care: {
                    infantCare: async () => {
                        const res = await services().api.query<FamilyInfantCareResult>('family.infantCare', {});
                        return isApiFail(res) ? null : res.result;
                    },
                    patInfant: async (childId) => {
                        const res = await services().api.cmd<FamilyPatInfantResult>('family.patInfant', { childId });
                        if (isApiFail(res)) return null;
                        if (!res.result.ok) return res.result;
                        // 親子好感與 FUN-01 點頭像共用「每孩子每季一筆」獎勵（同 grantKey），兩個入口同季只入帳一次
                        const pool = normalizeToddlerPool(await services().resource.loadJson(TODDLER_POOL_JSON));
                        if (!pool) return res.result;
                        const bond = await claimToddlerBond(services().api, pool, childId, res.result.season);
                        return { ...res.result, favorGain: bond.ok && !bond.replayed ? bond.applied : 0 };
                    },
                    prenatalStatus: async () => {
                        const res = await services().api.query<FamilyPrenatalStatusResult>('family.prenatalStatus', {});
                        return isApiFail(res) ? null : res.result;
                    },
                    prenatalBlessing: async (motherId) => {
                        const res = await services().api.cmd<FamilyPrenatalBlessingResult>('family.prenatalBlessing', { motherId });
                        return isApiFail(res) ? null : res.result;
                    },
                },
            },
        });
        await shrine.mount();
        this._clanShrine = shrine;
        if (shrine.host) this._mountFindPersonButton(shrine.host.node, () => shrine.setOpen(false), FIND_ABOVE_BOTTOM_ROW);
        rebuildOnRotate(shrine.host, () => { shrine.refresh(); });
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.ClanPrestigeChanged, (payload: ClanPrestigeChangedPayload) => { shrine.onPrestigeChanged(payload); }),
            services().event.on(GAME_SESSION_EVENTS.Loaded, () => { shrine.refresh(); }),
            // 義叔贈禮：子嗣誕生或抓周時彈通知（贈禮已由權威端寫入子嗣資料）
            services().event.on(GAME_SESSION_EVENTS.OathGiftGiven, (payload: OathGiftGivenPayload) => {
                const lookup = (key: string): string => services().i18n.t(key);
                this._showToast(oathGiftLine(lookup, payload.gift, payload.giverGender, payload.childName));
            }),
        );
    }

    /**
     * 開場商品彈窗（OPEN-12 本地 Mock，裁決 11/09 第 11 題，PROG-2-2198）：
     * 教學戰打完才出；讀檔進大廳與每場戰鬥結算後各檢查一次。只記錄回應，不收款。
     */
    private async _mountOpeningOffer(): Promise<void> {
        await this._wishOffer.mountOpeningOffer();
    }

    /** 換季武將性格事件彈窗（LOOP-01，PROG-2-2201）：手動換季、快進結束與讀檔後對齊本季待回應事件 */
    private async _mountSeasonEventPopup(): Promise<void> { return seasonPopups.mountSeasonEventPopup(this._seasonPopupsCtx); }

    /** 武將信箱（PROG-2-9150）：程式碼建節點，換季與讀檔後重畫入口數字 */
    private _mountMindMailbox(): void {
        const session = services().session;
        const scene = this;
        this._mindPanel = new MindRequestPanel({
            // 開場整段不出現季報信箱入口與紅點，走完才出現（1227-a）
            get hideEntry(): boolean { return scene._hideMailboxForOpening(); },
            mailbox: () => session.mindMailbox(),
            nameOf: (id) => session.mindNameOf(id),
            markRead: (id) => session.markMindRequestRead(id),
            resolve: (id, accept) => session.resolveMindRequest(id, accept),
            bringToFront: (node) => {
                if (!mayRaiseAboveCeremony(Boolean(this._ceremonyHost?.node.active))) return;
                this._bringNodeToFront(node);
                // 日報開著時入口不可浮在報紙上（會蓋住「派人出去」）
                const daily = this._coreUx?.openDailyNode();
                if (daily) this._bringNodeToFront(daily);
            },
            // 季報紀要（首年前幾季的任務回報、市井奇遇併進信箱，PROG-2-10068）
            digest: () => session.seasonDigest,
            lookup: (key, ...args) => services().i18n.t(key, ...args),
            encounterOpen: (note) => this._digestEncounterOpen(note),
            markDigestRead: (id) => { session.markSeasonDigestRead(id); },
            dismissDigest: (id) => { session.dismissSeasonDigest(id); void session.save().catch(() => undefined); },
            openDigest: (id) => { this._openDigestNote(id); },
        }, this.node);
        this._sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.Loaded, () => { this._mindPanel?.refresh(); }));
        // 入口剛掛在最上層：已開著的彈窗要抬回它上面
        this._raisePopupsAboveHall();
    }

    /**
     * 玩家視角驗收用的測試入口（自動試玩從頁面呼叫，正常遊玩不會用到）：替在隊武將補上幾筆任務經歷，
     * 讓試玩能看到「引用過去任務的泡泡」與換季後的武將來信；來信的產生、措辭、回應仍全走正式程式。回傳補了幾筆。
     */
    public qaInjectMindHistory(): number {
        const session = services().session;
        const season = session.gameTime.totalSeasonsElapsed;
        let n = 0;
        // 走正式的任務結算入口（不是直接寫事件），學習表才會更新，之後換季才會產生請求
        session.roster.forEach((general, index) => {
            const failed = index % 2 === 0;
            for (let i = 0; i < 3; i++) {
                session.mind.onTaskSettled({
                    taskId: `qa-mind:${general.id}:${i}`, season: Math.max(0, season - 2 + i), tags: ['hebei'], label: '河北押運', risk: 3, intelLevelAtDispatch: 3,
                    generalIds: [general.id], delegated: false, volunteered: false, outcome: failed ? 'FAIL' : 'SUCCESS',
                });
                n += 1;
            }
        });
        return n;
    }

    /** 玩家視角驗收用：回報信箱現況（封數、入口是否顯示），自動試玩找不到入口時用來判斷是沒信還是被擋 */
    public qaMindState(): { mailbox: number; pending: number; entryActive: boolean; entryInHierarchy: boolean } {
        const box = services().session.mindMailbox();
        const entry = this._mindPanel?.entry;
        return { mailbox: box.length, pending: box.filter((r) => r.status === 'PENDING').length, entryActive: Boolean(entry?.active), entryInHierarchy: Boolean(entry?.activeInHierarchy) };
    }

    private _syncSeasonEventPopup(): void { return seasonPopups.syncSeasonEventPopup(this._seasonPopupsCtx); }

    /**
     * 三國季報彈窗（LOOP-03，PROG-2-2203）：只在換季與換日首登時自動開；戰後回大廳同一天再進場不開（規格 §三-2）。
     * 掛在性格事件彈窗之前，兩者同時開時性格事件在上層。
     */
    private async _mountSeasonChroniclePopup(): Promise<void> { return seasonPopups.mountSeasonChroniclePopup(this._seasonPopupsCtx); }

    /** 代際傳承彈窗（LOOP-04，PROG-2-2204）：換季、快進結束與讀檔後依序處理抓周與及冠入學 */
    private async _mountLineagePopup(): Promise<void> {
        const popup = new LineageMilestonePopupController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('LineageMilestoneHost', 'lineage-milestone-screen', bindings),
            apply: (host, view) => { if (host.binder) applyFlowView(host.binder, view); },
            next: () => services().session.pendingLineageMilestone,
            chooseGrasp: async (itemId) => {
                const result = await services().session.chooseGrasp(itemId);
                if (result.ok) this._refreshNurtureFlow();
                return result;
            },
            dismissComingOfAge: () => services().session.dismissComingOfAge(),
            translate: (key, zhTW) => services().i18n.tr(key, zhTW),
            // 「送入學府」要開學府（含年齡守門），不是血脈命鏡培育；預選該子嗣日後再加
            openAcademy: () => { this._openAcademyFlow(); },
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 3 }); },
        });
        await popup.mount();
        this._lineagePopup = popup;
        this._sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.Loaded, () => { this._syncLineagePopup(); }));
        this._syncLineagePopup();
    }

    /** 出征雙軌選擇（PROG-2-2205）：按「出戰」先選親自指揮或極速決戰 */
    private async _mountQuickSortiePopup(): Promise<void> {
        const popup = new QuickSortiePopupController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('QuickSortieHost', 'quick-sortie-screen', bindings),
            apply: (host, view) => {
                if (!host.binder) return;
                applyFlowView(host.binder, view);
                dressBattlePopup(host.binder, QUICK_SORTIE_PLATES);
            },
        });
        await popup.mount();
        this._quickSortiePopup = popup;
        rebuildOnRotate(popup.host, () => { popup.rerender(); });
        void services().loadQuickResolveConfig();
    }

    /** 出征編制「本次已確認」旗標（只在記憶體，PROG-2-11953） */
    private _loadoutGate = new SortieLoadoutGate();
    /** 目前開著的編制視窗是否由戰前入口開啟（確認鈕才會進戰場） */
    private _sortieFromBattleEntry = false;
    /** 正在準備年終守城：編制頁顯示的對手就是這一場；確認後開打，取消清掉 */
    private _yearEndPrep: EncounterConfig | null = null;
    /** _yearEndPrep 是天下戰事守城戰時的戰事代號（同一套守城關卡與編制流程） */
    private _lordWarPrep: string | null = null;
    /** 玩家這次選了「先不理」的戰事：本次大廳不再問（其他家的照問） */
    private readonly _lordWarSkipped = new Set<string>();
    /** 目前開著的守城提示窗（換季提示用來判斷還開不開著） */
    private _lordDefenseModal: Node | null = null;

    /** 這次出征可不可以極速決戰；只有從「出戰」進來才給，進戰場流程讀一次就清掉 */
    private _quickOffer: QuickSortieRequest | null = null;

    /** 出戰：新手首戰先開戰前編成視窗（PROG-2-9912）；接著只看一頁戰前偵查（親自出征或極速決戰都在那一頁按） */
    private _chooseSortieMode(): void {
        const yearEnd = this._yearEndPrep;
        if (yearEnd) {
            void tapGuard.runExclusive(() => this._launchYearEndDefense(yearEnd));
            return;
        }
        if (this._askLordDefense()) return;
        const encounter = this._currentEncounter();
        // 第一年新流程：帶隊者這一戰還出不了征 → 一句話說明，不進編制
        if (this._blockFirstYearSortieEntry(encounter)) return;
        // 本季關卡都打完、下一關要等下一季（PROG-2-9421）：提示玩家，這次出戰是重打已通關的關卡
        const lockedHint = this._seasonLockedNextHint();
        if (lockedHint) services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.locked_replay', '{0}；本季可重打已通關的關卡', lockedHint), duration: 3 });
        // 有關卡且本次還沒確認編制 → 先開編制視窗（PROG-2-11953）；確認後旗標為 true，模式彈窗返回不會重開
        if (this._loadoutGate.needsLoadout(encounter?.id)) {
            this._sortieFromBattleEntry = true;
            void this._openFirstBattleLoadout();
            return;
        }
        // 主將被派去大廳任務等不能出戰：戰場改由其他可出戰武將出戰（resolveLeadGeneralId），跳提示說明（PROG-2-10009）
        const substitution = services().session.leadSubstitution();
        if (substitution) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.t(LEAD_BUSY_NOTICE_KEY, substitution.lead.name, substitution.substitute.name), duration: 3 });
        }
        if (!encounter || !this._quickSortiePopup?.host || isTutorialBattle(services().session.clearedStageIds)) {
            void this._enterBattle();
            return;
        }
        const enemyName = this._generals.find((g) => g.id === encounter.enemyGeneralId)?.name ?? encounter.enemyGeneralId;
        this._quickOffer = {
            stageName: encounter.name,
            enemyName,
            // 極速決戰可用條件（PROG-2-9709）：首次挑戰劇情關／守城／單挑／次數用完沒軍令狀 → 按鈕灰掉並顯示原因
            gate: services().session.checkQuickResolve(encounter),
            command: () => { void this._enterBattle(); },
            quick: () => this._runQuickSortie(encounter),
        };
        void this._enterBattle();
    }

    /**
     * 極速決戰（doc_spec_1170 §三-1，PROG-2-2205）：不切場景，主將五維直接推演；
     * 戰後照戰場流程寫 AUTO_RESOLVE 快照與 recordBattle（通關、戰績、官職、虎符、覺醒）。
     */
    private async _runQuickSortie(encounter: EncounterConfig): Promise<{ resolution: QuickSortieResolution; details: string[] } | null> {
        const session = services().session;
        const pgId = session.resolveLeadGeneralId(encounter.playerGeneralId);
        // 先計次（免費次數或軍令狀）：偵查詢問按了返回的取消不計次；條件不符（換日、道具被用掉）直接不結算
        if (!(await session.spendQuickResolveUse(encounter))) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.quick_resolve_unavailable', '極速決戰不可用：{0}', session.checkQuickResolve(encounter).reason || services().i18n.tr('ui.lobby.toast.count_short', '次數不足')), duration: 3 });
            return null;
        }
        const siege = lifespanCommandForBattleKind(encounter.battleKind);
        if (siege && pgId) await session.spendSiegeLifespan(pgId);
        const player = session.roster.find((g) => g.id === pgId) ?? this._generals.find((g) => g.id === pgId) ?? null;
        const enemy = this._generals.find((g) => g.id === encounter.enemyGeneralId) ?? null;
        // 整支出征部隊：我方預備兵力＝出征帳本的兵源池（還沒上場全算預備）；敵方用設定的固定預備兵力（暫定）
        const sortieInput = pgId ? session.getSortieInput(pgId) : null;
        let playerReserve = 0;
        try { playerReserve = sortieInput ? createSortieState(sortieInput).poolMax : 0; } catch { playerReserve = 0; }
        const resolution = resolveQuickSortie(player, enemy, session.firstBattleCleared, Math.random, { playerTroops: playerReserve, enemyTroops: resolveEnemyReserve(encounter, 0) },
            firstYearStageProtection(encounter, session.isReworkSave()) !== null);
        const clock = session.gameTime;
        const kind = resolution.result === 'player-win' ? 'win' : resolution.result === 'enemy-win' ? 'lose' : 'draw';
        session.recordAutoResolveBattle({
            battleType: 'AUTO_RESOLVE',
            seed: `${clock.currentYear}-${clock.currentSeason}-${encounter.id}`,
            lineup: [player ? { id: player.id, str: battleStatOf(player, 'str'), int: battleStatOf(player, 'int'), lea: battleStatOf(player, 'lea'), currentHp: player.hp, maxHp: player.hp } : null],
            tileState: { encounterId: encounter.id, offBoard: true },
            tactics: [],
            win: resolution.result === 'player-win',
            playerStrength: resolution.playerPower,
            enemyStrength: resolution.enemyPower,
        }, FIELD_AUTO_BATTLE_JOURNAL[kind], pgId ? [pgId] : []);
        const details: string[] = [];
        if (pgId) {
            const recording = session.recordBattle([pgId], resolution.result, { stageId: encounter.id, offBoard: true });
            watchBattleSettlement(recording, () => this.node?.isValid ? this.node : null);
            const settlement = await recording;
            const entry = settlement.entries[0];
            if (entry) details.push(services().i18n.tr('ui.lobby.detail.vitality_merit', '{0} 精力 {1}→{2}，功勳 +{3}{4}', player?.name ?? pgId, String(entry.vitalityBefore), String(entry.vitalityAfter), String(entry.meritGained), entry.epGained > 0 ? services().i18n.tr('ui.lobby.detail.ep_gain', '，EP +{0}', String(entry.epGained)) : ''));
            details.push(...settlement.awakenings.flatMap(factorAwakeningLines));
            // 戰後獎懲（糧草／黃金／武將經驗／戰利品／兵源回扣／民心）一併列在結算（PROG-2-9149）
            details.push(...settlement.aftermathLines);
            this._refreshWalletPreviewState();
        }
        return { resolution, details };
    }

    private _syncLineagePopup(): void {
        if (this._autoPopups?.holds('lineage')) return;
        if (this._windows.hold('lineage', () => this._syncLineagePopup())) return;
        const popup = this._lineagePopup;
        if (popup?.host && popup.tryOpen()) this._bringNodeToFront(popup.host.node);
    }

    /** 第二代因子回饋彈窗（PROG-2-11327）：季末出現及冠隊首時開一次 */
    private async _mountFactorFeedbackPopup(): Promise<void> {
        const popup = new FactorInheritFeedbackPopupController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('FactorFeedbackHost', 'factor-inherit-feedback-screen', bindings),
            apply: (host, view) => { if (host.binder) applyFlowView(host.binder, view); },
            translate: (key, fallback) => { const text = services().i18n.t(key); return text && text !== key ? text : fallback; },
        });
        await popup.mount();
        const show = (): void => {
            const session = services().session;
            const head = session.pendingLineageMilestone;
            if (head?.kind !== 'coming-of-age' || session.isFactorFeedbackShown(head.generalId)) return;
            if (this._windows.hold('factor', show)) return;
            const child = session.roster.find((g) => g.id === head.generalId);
            if (popup.open(head.generalName, child?.genes, session.factorDictionary)) void session.markFactorFeedbackShown(head.generalId);
        };
        this._sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, show));
    }

    private _openSeasonChronicle(trigger: ChronicleTrigger): void { return seasonPopups.openSeasonChronicle(this._seasonPopupsCtx, trigger); }

    /** 這則紀要對應的市井奇遇是否還能抉擇（只有本季季報可抉擇，往期已逝） */
    private _digestEncounterOpen(note: SeasonDigestNote): boolean {
        if (note.id.startsWith('waiting-')) return this._waitingOpen(note.id);
        if (note.kind === 'report') return this._seasonSheets?.season === note.season;
        if (note.kind === 'news') return this._seasonSheets?.season === note.season && this._seasonSheets.news !== null;
        return seasonPopups.digestEncounterOpen(this._seasonPopupsCtx, note);
    }

    /** 目前這一季的戰報與小報版面資料（只在記憶體；讀檔後信箱仍看得到紀要文字） */
    private _seasonSheets: { season: number; report: SeasonReportOpenPayload; news: SeasonNewsView | null } | null = null;

    /** 信箱「去看看」：依紀要種類開對應的窗（日報／紅顏來信／三國季報） */
    private _openDigestNote(id: string): void {
        const note = services().session.seasonDigest.find((n) => n.id === id);
        if (!note || note.kind === 'chronicle' || note.kind === 'mission') { this._openChronicleFromDigest(id); return; }
        services().session.markSeasonDigestRead(id);
        this._mindPanel?.close();
        if (note.id.startsWith('waiting-')) { this._openWaiting(note.id); return; }
        if (note.kind === 'report' || note.kind === 'news') {
            const sheets = this._seasonSheets;
            if (!sheets || sheets.season !== note.season) return;
            if (note.kind === 'report') {
                // 關閉要走 UIManager，遮罩與堆疊才會一起收（PROG-2-9122）
                void services().ui.open(UIID.SeasonReport, { ...sheets.report, onRequestClose: () => { void services().ui.close(UIID.SeasonReport); } });
            } else if (sheets.news) {
                void this._showSeasonNews(sheets.news);
            }
        } else if (note.kind === 'daily') {
            this._openDailyReportIfPending();
        } else {
            const popup = this._wishOffer.openingOfferPopup;
            if (popup?.host && popup.tryOpen()) this._bringNodeToFront(popup.host.node);
        }
    }

    /** 收起信箱、開三國季報（可抉擇奇遇）；看過就算已讀 */
    private _openChronicleFromDigest(id: string): void { return seasonPopups.openChronicleFromDigest(this._seasonPopupsCtx, id); }

    /**
     * 把純資訊報表（任務回報、三國季報／市井奇遇）寫進信箱紀要（PROG-2-10068）。
     * 只寫純資訊的；需要玩家選擇的性格事件、血統里程碑照舊彈窗，不經這裡。有新增才提示一次。
     */
    private _fileSeasonDigest(missionReport: { settled: number; succeeded: number; lines: readonly string[] } | null | undefined): void { return seasonPopups.fileSeasonDigest(this._seasonPopupsCtx, missionReport); }

    /** 季度通行證面板（ECO-13 Mock，PROG-2-2197） */
    private async _mountSeasonPass(): Promise<void> { return seasonPopups.mountSeasonPass(this._seasonPopupsCtx); }

    private _openSeasonPass(): void { return seasonPopups.openSeasonPass(this._seasonPopupsCtx); }

    private _openClanShrine(): void {
        const shrine = this._clanShrine;
        if (!shrine?.host) { this._showNotOpenYet(); return; }
        shrine.setOpen(true);
        this._bringNodeToFront(shrine.host.node);
    }

    /** 學府結業結算彈窗（PROG-2-1956）：結業時呼叫 GameSession.graduateFromAcademy，顯示評級、新戰法、新特質 */
    private async _mountAcademyGraduation(): Promise<void> {
        const gradPage = new AcademyGradResultPage();
        const gradSeq = new AcademyGradSeqPage();
        this._academyGraduation = new AcademyGraduationController<UIScreenPreviewHost>({
            // 藍白風結業頁（直、橫各一套；ACADEMY_MOBILE_UI_ON 關時不畫，照舊彈窗）
            mobilePage: (page, press) => { gradPage.sync(this.node, page, press); gradSeq.raise(); },
            // 直式時結業後先演典禮、成績單，看完或跳過露出結業頁（橫屏與旗標關不演）
            onSequence: (result, snapshot) => {
                gradSeq.start(this.node, result, snapshot, {
                    lookup: (key: string): string => services().i18n.t(key),
                    onLocaleChanged: (handler) => services().i18n.onLocaleChanged(handler),
                });
            },
            mountHost: (bindings) => this._mountPreviewScreenHost('AcademyGraduationHost', 'academy-graduation-result-screen', bindings),
            // 結業改送 academy.graduate（PROG-2-12701）：快照取自權威端修業紀錄，畫面端只帶學員
            graduate: async (generalId) => {
                const result = await new AcademyApiClient(services().api).graduate(generalId);
                heirArtsNotice(result, (message) => services().event.emit('SHOW_TOAST', { message, duration: 3 }), (key) => services().i18n.t(key));
                return result;
            },
            view: () => ({
                lookup: (key: string): string => services().i18n.t(key),
                tacticName: (id) => skillNameOf(id) ?? this._academyTacticNames?.get(id) ?? inspiredTacticName(id),
                traitName: (id) => academyTraitDisplayName(id, (key) => services().i18n.t(key)),
            }),
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); },
            // 結業後用剩餘學識點買戰法（PROG-2-11575）：候選取自檔位表（奧義、已學會由控制器擋），授予走 skill.grant
            shop: {
                candidates: () => Object.entries(ACADEMY_TACTIC_TIER_TABLE.tiers).map(([id, tier]) => ({ id, tier, hintLevel: 0 })),
                saveLedger: async (generalId, ledger) => { await services().session.saveGraduateKnowledgeLedger(generalId, ledger); },
                grantTactic: async (generalId, tacticId) => !isApiFail(await services().api.cmd('skill.grant', {
                    holder: { kind: 'general', id: generalId }, skillIds: [tacticId], source: 'academy',
                }, { idemKey: `skill.grant:academy-buy:${generalId}:${tacticId}` })),
            },
            // 期末加點（PROG-2-12508）：結業寫回後先跳加點畫面，確定後套用加點與奧義並存檔
            finalAlloc: async (result) => {
                const general = result.general;
                const state = finalAllocStateFor(general);
                // ?heirArts=1：這次贈送了家傳奧義就改顯示它（親生子沒有固有技能與專屬欄）
                const heirGift = (result as HeirArtsGraduation).heirArts?.giftUltimateId ?? null;
                const baseOugi = resolveOugiFor(general, result.grade);
                const ougi = heirGift && baseOugi.kind !== 'innate_upgrade'
                    ? { unlocked: true, kind: 'exclusive_skill' as const, skillId: heirGift, reason: null }
                    : baseOugi;
                if (!shouldOpenFinalAlloc(state, ougi)) return null;
                // 加點視窗開著時提示條先收著排隊，視窗關掉後依序補播，內容不丟
                this._holdBanners('academyFinalAlloc', true);
                let chosen: AcademyFinalAllocState;
                try {
                    chosen = await openAcademyFinalAllocOverlay(this.node, {
                        stats: generalStatsOf(general), state, ougi,
                        studentPaths: studentHeroOf(general.id, general), studentShadow: studentShadowOf(general),
                        lookup: (key: string): string => services().i18n.t(key),
                        skillName: (id) => finalAllocSkillName(id, (x) => (x === heirGift ? heirUltimateName(x) : skillNameOf(x)), (key) => services().i18n.t(key)),
                    });
                } finally {
                    this._holdBanners('academyFinalAlloc', false);
                }
                const applied = applyFinalAllocToGeneral(general, chosen, result.grade);
                let finalGeneral = applied.general;
                if (applied.innateUpgradeSkillId) {
                    // 固有技能升級走技能 API；升不了（經驗門檻等）改給專屬奧義，兩者都不行才記警告並提示原因
                    const res = await services().api.cmd('skill.upgrade', {
                        holder: { kind: 'general', id: general.id }, skillId: applied.innateUpgradeSkillId,
                    }, { idemKey: `skill.upgrade:academy-ougi:${general.id}:${applied.innateUpgradeSkillId}` });
                    if (isApiFail(res)) {
                        const fb = applyOugiFallback(finalGeneral);
                        if (fb.applied) {
                            finalGeneral = fb.general;
                        } else {
                            console.warn('[LobbyScene] 學府奧義：固有升級失敗且無專屬奧義', res.reason);
                            services().event.emit('SHOW_TOAST', { message: services().i18n.t('ui.academy.finalalloc.ougi.locked_no_skill'), duration: 3 });
                        }
                    }
                }
                const saved = await services().session.saveAcademyFinalAllocGeneral(finalGeneral);
                return saved ? finalGeneral : null;
            },
        });
        await this._academyGraduation.mount();
    }

    /** 學府修業的語系文字；語系缺鍵時用傳入的 zh-TW 預設 */
    /** 武將不可接任務的原因（哺乳期、教官、出征中…）：走 i18n，缺字才退回程式內預設 */
    private readonly _missionBlockLabel = (block: MissionBlock): string => this._academyText(`ui.mission.block.${block}`, MISSION_BLOCK_TEXT[block]);

    private _academyText(key: string, fallback: string): string {
        const text = services().i18n.t(key);
        return text === key ? fallback : text;
    }

    /** 學府先生告示宿主控制：程式建宿主（不用預製體），告示排進大廳彈窗佇列；建立失敗不跳、不佔名額 */
    private _academyNoticeCtl: AcademyReplacementNoticeHost | null = null;
    private _academyNotice(): AcademyReplacementNoticeHost {
        if (!this._academyNoticeCtl) {
            this._academyNoticeCtl = new AcademyReplacementNoticeHost({
                mount: () => {
                    const surface = mountAcademyReplacementNoticeSurface(this.node, (key, fallback, params) => this._academyText(key, fallback).replace(/\{(\w+)\}/g, (whole, name: string) => (params && params[name] !== undefined ? String(params[name]) : whole)));
                    const hostNode = this.node.getChildByName(ACADEMY_REPLACEMENT_NOTICE_HOST_NAME);
                    if (hostNode) this._bringNodeToFront(hostNode);
                    return surface;
                },
                enqueue: (job) => this._eventModals.academyNotice(job),
                onError: (error) => { console.warn('[LobbyScene] 學府先生告示失敗', error); },
            });
        }
        return this._academyNoticeCtl;
    }

    /** 學府修業中外界時間凍結：擋下「下一季」與快進，跳置中確認視窗請玩家回學府（PROG-2-9189、PROG-2-12366） */
    private _blockedByAcademy(): boolean {
        if (!services().session.isAcademyActive) return false;
        const tips = this._academyTipLines();
        showConfirmModal(this.node, {
            key: 'academy.frozen',
            title: this._academyText('ui.academy.frozen_modal.title', '還在學府修業中'),
            body: [this._academyText('ui.academy.frozen_modal.body', '學府修業中，外界時間靜止，念完這段時間才會往前走。'), ...tips].join('\n'),
            // 多了提醒行就用觸控版面：內文框較高，字不會被擠小
            touch: tips.length > 0,
            buttons: [
                { label: this._academyText('ui.academy.frozen_modal.resume', '回學府繼續'), primary: true, onClick: () => { this._openAcademyFlow(); } },
                { label: this._academyText('ui.academy.opportunity.confirm', '知道了') },
            ],
        });
        return true;
    }

    /** 進行中修業的提醒行（精力低、學堂可升）；沒狀況回空陣列 */
    private _academyTipLines(): string[] {
        const record = services().session.getAcademyRecord();
        if (!record) return [];
        return academyLobbyTips(record.committed).map((tip) => services().i18n.tr(tip.key, tip.zhTW, ...tip.args));
    }

    /** 借用規則設定檔；讀不到回 null（編組不接，童言不受影響），並記警告 */
    private async _loadAcademyBorrowConfig(): Promise<{ rules: ReturnType<typeof normalizeAcademyBorrowRules>; groupRules: ReturnType<typeof normalizeAcademyBorrowGroupRules> } | null> {
        try {
            const raw = await services().resource.loadJson<unknown>('data/academy-borrow-rules', { tags: ['LobbyScene'] });
            return { rules: normalizeAcademyBorrowRules(raw), groupRules: normalizeAcademyBorrowGroupRules(raw) };
        } catch (err) {
            console.warn('[LobbyScene] 學府借用規則讀取失敗，支援編組不接', err);
            return null;
        }
    }

    /** 童言觸發設定檔；讀不到回 null（童言不接，編組不受影響），並記警告 */
    private async _loadAcademyKidQuoteConfig(): Promise<ReturnType<typeof normalizeKidQuoteTriggerConfig> | null> {
        try {
            return normalizeKidQuoteTriggerConfig(await services().resource.loadJson<unknown>(ACADEMY_KID_QUOTE_TRIGGER_JSON, { tags: ['LobbyScene'] }));
        } catch (err) {
            console.warn('[LobbyScene] 學府童言設定讀取失敗，童言收錄不接', err);
            return null;
        }
    }

    /** 學府入學與修業畫面（PROG-2-9189）：入口在培育類別的「學府」 */
    private async _mountAcademyFlow(): Promise<void> {
        // 任務／獎勵／劇情／物品定義表只在這支載入（原本只有開結緣畫面才載）；入學走 task.accept 要有 ACADEMY_36，否則回 E350。重複呼叫不會重載
        await services().loadBloodlineRuleTables();
        // 打斷彈窗的戰法選項要顯示戰法名，先載戰法庫（與學府結業共用快取）
        await this._ensureTacticNames();
        await this._academyLines.ensure();
        const session = services().session;
        // 支援編組（借好友教官）與童言收錄的設定檔；讀不到就不接（編組與童言不出現，修業照常）
        const borrowConfig = await this._loadAcademyBorrowConfig();
        const quoteConfig = await this._loadAcademyKidQuoteConfig();
        // 借用判定的回合：有進行中的學府紀錄就用真實修業回合，入學前編組還沒有紀錄時為第 1 回合
        const academyTurn = (): number => session.getAcademyRecord()?.committed.currentTurn ?? 1;
        const borrow = borrowConfig ? createBorrowRecorder({
            rules: borrowConfig.rules, snapshots: () => npcFriendSnapshots(session.npcFriendMentors),
            borrowerId: () => 'player', turn: academyTurn,
            // 帳本接學府存檔（PROG-2-11766）：讀檔帶入；記帳成功寫回學府紀錄
            initial: session.getAcademyRecord()?.borrowLedger,
            onChange: (ledger) => { void this._academyFlow?.recordBorrowLedger(ledger); },
        }) : null;
        const formationPage = new AcademyFormationPage();
        const enrollPage = new AcademyEnrollPage({ lookup: (key) => services().i18n.t(key), onLocaleChanged: (handler) => this._subscribeLocaleForLobby(handler) });
        this._academyFlow = new AcademyFlowController<UIScreenPreviewHost>({
            mentorReaction: mentorReactionEnabled(PREVIEW, typeof location === 'undefined' ? '' : location.search),
            // 學府台詞（PROG-2-11573／11578）：沒接就不顯示台詞；性格取入學武將，查不到回空字串由選句器退回預設
            lineBank: this._academyLines,
            // 子嗣出身依承姓者→主傳承者（resolveHeirOrigin）；舊檔沒有欄位就沒有出身天賦
            childOrigin: (childId) => resolveHeirOrigin(session.roster.find((g) => g.id === childId)) ?? null,
            parentTactics: (childId) => {
                const child = session.roster.find((g) => g.id === childId);
                return [child?.fatherId, child?.motherId].flatMap((pid) => (pid ? session.roster.find((g) => g.id === pid)?.learnedTactics ?? [] : []));
            },
            lastGraduate: () => session.lastAcademyGraduate,
            // 上課完成記城市經驗（?cityTribute=1 才記；GameSession 內去重）
            onLessonCompleted: (lesson) => { session.recordAcademyLesson(lesson.childId, lesson.completedTurn); },
            // 十歲歷練入學加成（?trialPath=1 才接；沒開時 makeTrialEnrollHooks 回 undefined，流程不變）
            trialEnroll: this._trialEnrollHooks(),
            studentPersonality: (childId) => session.roster.find((g) => g.id === childId)?.personality?.type ?? '',
            mountEnrollHost: (bindings) => this._mountPreviewScreenHost('AcademyEnrollHost', 'academy-enroll-screen', bindings),
            // 藍白風入學畫面（直、橫各一套；旗標關時維持原版）
            enrollPage: ACADEMY_MOBILE_UI_ON ? (host, data, press) => { enrollPage.sync(host.node, data, press); } : undefined,
            renderSession: () => { this._syncAcademySessionPage(); },
            // 直式版面受 ACADEMY_MOBILE_UI_ON 控制：關閉時一律用原版（橫屏版面）
            mountInterruptHost: (bindings) => this._mountPreviewScreenHost('AcademyInterruptHost', 'academy-interrupt-screen', bindings, true, !ACADEMY_MOBILE_UI_ON),
            // PROG-2-12595：季事件三選項彈窗、期中專用畫面宿主；旗標預設關閉，宿主掛著但不顯示
            mountEventHost: (bindings) => this._mountPreviewScreenHost('AcademyEventHost', 'academy-event-screen', bindings),
            // 直式版面受 ACADEMY_MOBILE_UI_ON 控制：關閉時一律用原版（橫屏版面）
            mountMidtermHost: (bindings) => this._mountPreviewScreenHost('AcademyMidtermHost', 'academy-midterm-screen', bindings, true, !ACADEMY_MOBILE_UI_ON),
            // 進度評量、支援編組、換法三個視窗（PROG-2-11726）：沒掛換法宿主，戰法格滿的季初機遇會一直待決
            reviewPage: {
                render: (view, press) => { this._academyReviewPage.render(this.node, view, press, (node) => this._bringNodeToFront(node)); },
                hide: () => { this._academyReviewPage.hide(); },
            },
            // 直式版面受 ACADEMY_MOBILE_UI_ON 控制：關閉時一律用原版（橫屏版面）
            mountSupportFormationHost: (bindings) => this._mountPreviewScreenHost('AcademySupportFormationHost', 'academy-support-formation-screen', bindings, true, !ACADEMY_MOBILE_UI_ON),
            // 直式手機版支援編組畫面（旗標關就維持原版）
            supportFormationPage: ACADEMY_MOBILE_UI_ON ? (host, data, press) => { formationPage.sync(host.node, data, press); } : undefined,
            mountTacticReplaceHost: (bindings) => this._mountPreviewScreenHost('AcademyTacticReplaceHost', 'academy-tactic-replace-screen', bindings),
            replacePage: {
                render: (data, press) => { this._academyReplacePage.render(this.node, data, press, (node) => this._bringNodeToFront(node)); },
                hide: () => { this._academyReplacePage.hide(); },
            },
            mountSummerEventHost: (bindings) => this._mountPreviewScreenHost('AcademySummerEventHost', 'academy-summer-event-popup-screen', bindings),
            ...(borrowConfig && borrow ? {
                supportFormationInput: createSupportFormationInput({
                    rules: borrowConfig.rules, groupRules: borrowConfig.groupRules, ledger: borrow.ledger,
                    snapshots: () => npcFriendSnapshots(session.npcFriendMentors), borrowerId: () => 'player', turn: academyTurn,
                }),
                onSupportFormationConfirm: borrow.onConfirm,
            } : {}),
            ...(quoteConfig ? {
                kidQuote: createKidQuoteDeps({
                    state: () => session.collectionAuthority().state(),
                    def: buildAcademyWhimsyCollectionDef(academyWhimsyConfig().collectionId, academyWhimsyConfig().entries),
                    entries: academyWhimsyConfig().entries,
                    config: quoteConfig,
                    parentIdsOf: (childId) => { const c = session.roster.find((g) => g.id === childId) as { fatherId?: string; motherId?: string } | undefined; return [c?.fatherId, c?.motherId]; },
                    unlock: async (write) => {
                        // 收藏設定缺失時 unlock 會被拒絕：記警告就好，不讓童言收錄拖垮修業流程（review13 #4）
                        try { await services().api.cmd('collection.unlock', { ...write }); } catch (err) { console.warn('[LobbyScene] 童言收錄失敗', err); }
                    },
                }),
            } : {}),
            tacticName: (id) => skillNameOf(id) ?? this._academyTacticNames?.get(id) ?? inspiredTacticName(id),
            onInheritDraw: (before, after, ancestorName) => { this.showAcademyInheritDraw(before, after, ancestorName); },
            apply: (host, view) => {
                rememberAcademyView(host, view);
                if (host.binder) applyFlowView(host.binder, view);
                // 直式打斷彈窗：卡片高度貼內容（橫式版面沒有對應節點，不動）
                if (host.node.name === 'AcademyInterruptHost') applyInterruptCardFit(host.node, view);
            },
            bringToFront: (host) => this._bringNodeToFront(host.node),
            lookup: () => (key: string): string => services().i18n.t(key),
            toast: (message, seconds) => { const v = ccView.getVisibleSize(); services().event.emit('SHOW_TOAST', { message, duration: seconds && ACADEMY_MOBILE_UI_ON && v.height > v.width ? seconds : 2.5 }); },
            hideToast: () => { services().event.emit('HIDE_TOAST', {}); },
            roster: () => session.roster,
            nurtureBlockReasons: (childId) => services().nurture.checkStart(childId).reasons,
            loadMentorCards: async () => await this._loadAllMentorCards(),
            // 學府先生空位告示：開關走網址參數 ?academyMentorNotice=1（預設關，關著時 storage 為 null，整條路徑不走）
            replacementNotice: {
                storage: academyReplacementStorageOf(sys.localStorage, isAcademyMentorNoticeUrlOn(typeof location !== 'undefined' ? location.search : '')),
                show: (view, press) => this._academyNotice().show(view, press),
                hide: () => this._academyNotice().hide(),
                generalStatusOf: (id) => {
                    const general = session.roster.find((g) => g.id === id);
                    return general ? { status: general.status } : null;
                },
                // 人選來源的名冊事實（陣亡、出征、趕路、任務中等）：一次彙整，不逐個重算
                candidateGeneralFacts: () => {
                    const facts = new Map<string, ReplacementGeneralFact>();
                    for (const f of session.missionGeneralFacts()) facts.set(f.id, replacementFactOfBlocks(f.block));
                    return facts;
                },
            },
            lockedMentorIds: (childId) => services().nurture.lockedMentorIdsForRetake(childId),
            // 入學令改走物品庫存（PROG-2-9203）：家庭倉庫的 ITEM_ADMISSION_TOKEN；NurtureService.admission 只留給舊培育入口
            tokensLeft: () => session.itemCount(ADMISSION_TOKEN_ID),
            openShop: () => { this._academyShopPending = true; this._openUIOnNextTick(UIID.ShopMain); },
            consumeToken: async () => !isApiFail(await services().api.cmd('item.consume', { itemId: ADMISSION_TOKEN_ID, qty: 1, sink: 'ENROLL' })),
            refundToken: async () => { await services().api.cmd('item.grant', { itemId: ADMISSION_TOKEN_ID, qty: 1, source: 'REFUND' }); },
            holdActionSaves: (opts) => session.holdActionSaves(opts),
            clanUuid: () => session.clanUuid,
            clanPrestigeTier: () => session.clanPrestigeTier,
            admissionTurn: () => session.gameTime.totalSeasonsElapsed,
            // 存檔（save.write）、36 回合任務推進（task.advance）、世界種子（rng.issueSeed）一律走共通 API（PROG-2-9215）
            api: new AcademyApiClient(services().api),
            isActive: () => session.isAcademyActive,
            firstAdmission: () => this._neverGraduated(),
            isGovernor: (childId) => session.governanceAssignments.some((a) => a.generalUid === childId),
            onChanged: () => { this._refreshCityHub(); },
            onSessionClosed: () => { this._academyRivalPage.close(); this._academyFestivalPage.close(); this._academyFestivalReward.close(); this._academyResonance.close(); this._academyEventPage.hide(); this._closeAcademySessionPage(); },
            eventPage: {
                // 校內／季事件專用頁開著時，「阿米：…」等提示條先收著排隊（不蓋人物臉），頁面收掉後依序補播，內容不丟
                render: (view, onAction) => {
                    const ok = this._academyEventPage.render(this.node, view, onAction, (node) => this._bringNodeToFront(node));
                    this._holdBanners('academyEventPage', ok);
                    return ok;
                },
                hide: () => {
                    this._holdBanners('academyEventPage', false);
                    this._academyEventPage.hide();
                },
            },
            // 第二年劇情信（data/year2-letters.json 旗標，預設關）
            letters: new Year2LetterDesk(year2LetterSurface(() => this.node, (node) => this._bringNodeToFront(node))),
            // 重大共鳴：共用領獎畫面（只呈現）
            resonancePage: {
                show: (input) => this._academyResonance.show(this.node, input, {
                    tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
                    onLocaleChanged: (handler) => services().i18n.onLocaleChanged(handler),
                }),
                close: () => { this._academyResonance.close(); },
            },
            // 期中／期末結算按確認時，直式先演勁敵比試結果頁
            showRivalResult: (input) => this._academyRivalPage.show(this.node, input, {
                lookup: (key: string): string => services().i18n.t(key),
                onLocaleChanged: (handler) => services().i18n.onLocaleChanged(handler),
            }),
            // 第 31 回合結算按確認時演風華祭排名賽（直式完整演出；橫屏或旗標關是簡單結果頁）
            festival: {
                show: (input) => this._academyFestivalPage.show(this.node, input, {
                    lookup: (key: string): string => services().i18n.t(key),
                    onLocaleChanged: (handler) => services().i18n.onLocaleChanged(handler),
                }),
                reward: (knowledge, affinity) => this._academyFestivalReward.show(this.node, knowledge, affinity, {
                    tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
                    onLocaleChanged: (handler) => services().i18n.onLocaleChanged(handler),
                }),
            },
            onGraduated: (snapshot) => { void this._settleAcademyGraduation(snapshot); },
            enrollNotYet: (childId) => isAcademyClosedThisYear(session) && firstYearFlowConfig().youthIds.includes(childId),
            enrollPriority: (childId) => (session.isReworkSave() ? FriendshipService.getInstance().get(childId) : 0),
        });
        await this._academyFlow.mount();
        this._sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => { this._offerFirstYearYouthVisit(); }));
        this._offerFirstYearYouthVisit();
        // 舊存檔補結業（PROG-2-9211）：紀錄已 graduated 卻沒結算，進大廳自動補
        this._academyFlow.settlePendingGraduation();
        if (session.isAcademyActive) {
            const tips = this._academyTipLines();
            const message = [this._academyText('ui.academy.flow.lobby.resume_toast', '學府修業進行中，請回到學府繼續'), ...tips].join('\n');
            services().event.emit('SHOW_TOAST', { message, duration: tips.length > 0 ? 5 : 3 });
        }
        this._startQaAcademy();
    }

    /** QA 出征編制掛鉤（網址 qaSortie=1 才掛）：globalThis.__qaOpenSortie() 走與大廳按鈕相同的路徑開出征編制 */
    private _installQaSortieHook(): void {
        const search = (globalThis as { window?: { location?: { search?: string } } }).window?.location?.search ?? '';
        if (!isQaSortieRequested(search)) return;
        (globalThis as { __qaOpenSortie?: () => boolean }).__qaOpenSortie = () => { this._openSortieSetupFromLobby(); return true; };
    }

    /**
     * QA 快進（PROG-2-9582）：網址帶 qaFamily=spouse|nursing 才介入；納入首子系統配偶（family.enrollSpouse），
     * nursing 再走 occupancy.acquire 進哺乳占用。結果掛 window.__qaFamily 供 QA 腳本讀取。沒帶參數時完全不動。
     */
    private async _startQaFamily(): Promise<void> {
        const scenario = parseQaFamilyParams((globalThis as { window?: { location?: { search?: string } } }).window?.location?.search);
        if (!scenario) return;
        const publish = (value: unknown): void => { (globalThis as { __qaFamily?: unknown }).__qaFamily = value; };
        publish({ state: 'running', scenario });
        try {
            const api = services().api;
            const result = await fastForwardFamily({
                cmd: async (name, args) => {
                    const res = await api.cmd(name, args);
                    return isApiFail(res) ? { ok: false, reason: res.reason } : { ok: true, result: res.result };
                },
            }, scenario);
            publish({ state: 'done', result });
        } catch (err) {
            publish({ state: 'error', message: (err as Error)?.message ?? String(err) });
        }
    }

    /**
     * QA 快進（PROG-2-9192）：網址帶 qaAcademy=<回合> 才介入。綁定偵錯宿主後呼叫共通 API 的 debug.fastForward，
     * 由修業控制器入學並連續 commit 到指定回合；沒帶參數時完全不動，不影響一般玩家流程。
     */
    private _startQaAcademy(): void {
        const flow = this._academyFlow;
        const qa = parseQaAcademyParams((globalThis as { window?: { location?: { search?: string } } }).window?.location?.search);
        // 測試工具開啟時也綁定（時間分頁的學府快轉），但不自動啟動快進；PROG-2-9858
        if (!flow || (!qa && !isDevToolEnabled())) return;
        // 結果掛在 window.__qaAcademy，供 QA 腳本與人工在主控台查看（done 帶快進結果，error 帶原因）
        const publish = (value: unknown): void => { (globalThis as { __qaAcademy?: unknown }).__qaAcademy = value; };
        services().extendDebugHost({
            fastForwardAcademy: async (turns) => {
                publish({ state: 'running', turns });
                try {
                    const result = await flow.qaFastForward(turns);
                    publish({ state: 'done', result });
                    return result;
                } catch (err) {
                    publish({ state: 'error', message: (err as Error)?.message ?? String(err) });
                    throw err;
                }
            },
        });
        if (!qa) return;
        // 命令只回「已啟動」（串行佇列不能等快進跑完），失敗時記警告
        void services().api.cmd('debug.fastForward', { target: 'academy', turns: qa.turns }).then((res) => {
            if (isApiFail(res)) {
                UCUFLogger.warn(LogCategory.UI, `[LobbyScene] qaAcademy 快進失敗：${res.reason}`);
                publish({ state: 'failed', reason: res.reason });
            }
        });
    }

    /**
     * 修業結業後結算（PROG-2-9211，暫行，PROG-2-9191 取代）：寫回武將、清修業紀錄（graduateFromAcademy 內一次存檔），
     * 開結業結算彈窗。失敗時保留紀錄（不凍結外界時間），下次進大廳會再補一次。
     * 新學戰法已改走 skill.grant（PROG-2-9204，在 GameSession.graduateFromAcademy 內）；戰法顯示名取自技能定義庫。
     * TODO(PROG-2-9191)：整段結算改走 task.settle → reward.grant → skill.grant 單一交易。
     */
    private async _settleAcademyGraduation(snapshot: Readonly<AcademyStateSnapshot>): Promise<void> {
        if (this._academyGraduating) return;
        this._academyGraduating = true;
        try {
            const result = await this.showAcademyGraduation(snapshot.childId, snapshot);
            const host = this._academyGraduation?.host;
            if (result) this._academyFlow?.closeAll(); // 修業畫面收起，只留結業結算彈窗
            if (result && host) this._bringNodeToFront(host.node);
            if (result) this._academyGraduation?.refreshPage(); // 手機版結業頁要壓在彈窗上面
            if (result) {
                const fresh = await this._settleAcademyAchievements(snapshot, result.grade, houseLearningLevel(readHouseLearningState(result.general.houseLearning)));
                this._showAcademyRunRecap(snapshot, result.grade, fresh);
            }
        } finally {
            this._academyGraduating = false;
            this._refreshCityHub();
        }
    }

    /** 結業判定學府成就並跳提示；寫入失敗只記警告，不影響結業流程（PROG-2-11817） */
    private async _settleAcademyAchievements(snapshot: Readonly<AcademyStateSnapshot>, grade: AcademyGrade, houseLevel = 0): Promise<string[]> {
        try {
            const api = services().api;
            const fresh = await settleAcademyAchievements(snapshot, grade, {
                unlocked: async (collectionId) => {
                    const res = await api.query<{ entries: { entryId: string; unlocked: boolean }[] }>('collection.get', { collectionId });
                    return isApiFail(res) ? [] : res.result.entries.filter((e) => e.unlocked).map((e) => e.entryId);
                },
                unlock: async (collectionId, entryId) => {
                    const res = await api.cmd('collection.unlock', { collectionId, entryId });
                    if (isApiFail(res)) throw new Error(res.reason);
                },
            }, academyRunCountersOf(snapshot, houseLevel));
            // 新解鎖成就由結業摘要（_showAcademyRunRecap）列出；這裡不再跳提示，免得壓在結業畫面文字上
            return fresh;
        } catch (err) {
            console.warn('[LobbyScene] 學府成就判定失敗', err);
            return [];
        }
    }

    /** 結業回顧卡（五行重點＋總評）寫進結業結算彈窗；算不出來不擋結業 */
    private _showAcademyRunRecap(snapshot: Readonly<AcademyStateSnapshot>, grade: AcademyGrade, achievementIds: readonly string[]): void {
        try {
            const locale = services().i18n.currentLocale;
            const lang = locale === 'zh-CN' || locale === 'ja' || locale === 'en' ? locale : 'zh-TW';
            const rival = getAcademyRival(snapshot.academyId);
            const rivalName = rival ? this._academyText(rival.nameKey, '') : '';
            const text = buildAcademyRunRecapText(snapshot, grade, achievementIds, lang, rivalName ? { rivalName } : {});
            this._academyGraduation?.setRecap(text);
        } catch (err) {
            console.warn('[LobbyScene] 結業回顧卡產生失敗', err);
        }
    }

    private _outingFlow: OutingFlow | null = null;

    /** 出巡卡局最小版入口（文字面板；旗標預設開，結果暫不寫回州郡） */
    /** 上次出巡中途強制關遊戲：自動撤退結算一次（已得獎勵×0.7、不給盲盒）；結算成功才清，只結算一次 */
    private async _settleInflightOuting(): Promise<void> {
        // 上次錦囊還沒領（關閉、強制關閉後）：重開時補發一次，走同一條領獎顯示；領後清待領，只發一次
        const pending = resolvePendingOnResume(outingInflightStore(), (seed) => services().session.hasOutingBoxGrant(seed));
        if (pending && !this._outingFlow) {
            const resume = new OutingFlow(this.node, [], 'lobby', 'resume', () => undefined, undefined,
                (box, seed, actorId) => this._claimOutingBox(box, seed, actorId));
            resume.setBoxStore(outingInflightStore());
            resume.resumePendingBox(pending);
        }
        const snap = peekInflight(outingInflightStore());
        if (!snap) return;
        try {
            const ok = await this._applyOutingResult(snap.season, forcedCloseSettle(snap));
            if (!ok) return; // 發放失敗：保留快照，下次進大廳再結算
        } catch (err) {
            // 發放失敗：保留快照，下次進大廳再結算
            console.warn('[LobbyScene] 出巡快照結算失敗，保留待下次', err);
            return;
        }
        clearInflight(outingInflightStore());
        outingTabGuard.release();
    }

    /** 開盲盒入帳：獎勵套件在 reward-config 裡，重開遊戲直接進大廳時可能還沒載入，先載再入帳（載過就直接回） */
    private async _claimOutingBox(box: { type: string; amount: number }, seed: string, actorId: string): Promise<number | null> {
        await services().loadBloodlineRuleTables();
        return services().session.claimOutingBox(box.type, box.amount, seed, actorId);
    }

    private _openOuting(): void {
        this._outingFlow?.dispose();
        const season = services().session.gameTime.totalSeasonsElapsed;
        // 五維經 StatLayers 換算（百分制值），不直接讀欄位
        // 只列自家名冊裡派得出去的人（data/generals 是全武將圖鑑，不可拿來派）
        const session = services().session;
        const owned = ownedLivingGenerals(session.roster);
        const roster = outingCandidates(owned, (id) => session.checkDeployable(id)).map((g) => ({ id: g.id, name: g.name, personality: g.personality,
            str: percentStatOf(g, 'str'), lea: percentStatOf(g, 'lea'), int: percentStatOf(g, 'int'), cha: percentStatOf(g, 'cha'), pol: percentStatOf(g, 'pol') }));
        // 本次實得盲盒（只計入帳成功的，重送同一份不重複計）
        const boxKeys = new Set<string>();
        this._outingNoticePending = null;
        this._outingPlan = { amounts: {}, moraleDrop: 0, hasReward: false, eventMorale: 0 };
        this._outingFlow = new OutingFlow(this.node, roster, 'lobby', 'season' + season, () => { this._outingFlow = null; outingTabGuard.release(); }, (r) => this._applyOutingResult(season, r, boxKeys.size),
            // 滿分盲盒真的入帳（reward.claim，冪等鍵含出巡種子）；顯示的就是入帳的
            (box, seed, actorId) => this._claimOutingBox(box, seed, actorId).then((n) => {
                if (n !== null && n > 0) boxKeys.add(`${seed}|${actorId}|${box.type}`);
                return n;
            }),
            // 進行中快照：每過一段存（強制關遊戲時大廳會自動撤退結算）；結算成功才清（OutingFlow 等 onFinished 回 true 才呼叫 clear）
            { save: (p) => { outingTabGuard.hold(); saveInflight(outingInflightStore(), { season, ...p }); }, clear: () => { clearInflight(outingInflightStore()); outingTabGuard.release(); } });
        this._outingFlow.setHasOwnGenerals(owned.length > 0);
        this._outingFlow.setWaitingForAdults(session.isCivilianYear() && !session.hasMetAmi()
            && owned.every((g) => firstYearFlowConfig().youthIds.includes(g.id)));
        this._outingFlow.setBoxClaimed((seed) => services().session.hasOutingBoxGrant(seed));
        this._outingFlow.setBoxStore(outingInflightStore());
        // 總結頁按「看獎勵」才顯示統一領獎畫面（結算若還沒完成，完成時再顯示）
        // OutingFlow 會先等結算完成才呼叫：有領獎才顯示，並回傳這趟實得呈現給總結頁後續判斷
        this._outingFlow.setStoryDone(() => { this._flushOutingNotice(); return this._outingPlan; });
        void this._outingFlow.open();
    }

    /** 出巡結束：結果換變動量，套每季 ±10 上限後寫回民心（其他欄位待州層欄位） */
    /** 出巡總結頁：領獎畫面等玩家按下總結頁才顯示（只顯示，不影響入帳） */
    private _outingNoticePending: NonNullable<ReturnType<typeof rewardNotice>> | null = null;
    /** 這趟結算的領獎呈現（只列正的實得量；民心扣減走總結頁小字；全零不出領獎） */
    private _outingPlan: OutingRewardPlan = { amounts: {}, moraleDrop: 0, hasReward: false, eventMorale: 0 };

    private _flushOutingNotice(): void {
        const notice = this._outingNoticePending;
        this._outingNoticePending = null;
        if (notice) void this._eventModals.reward(notice);
    }

    private async _applyOutingResult(season: number, r: { wins: number; stages: number; rewardMult: number; perfect: boolean; retreated?: boolean; voluntary?: boolean; eventMorale?: number; route?: readonly unknown[] }, boxes = 0): Promise<boolean> {
        const session = services().session;
        // 每天第一次完成出巡任務 +靈玉（同日第二次不給；連線模式先不發）
        // 撤退時靈玉也 ×0.7（總PM：已得獎勵保留七成）
        // 發放失敗就整筆不寫回（回 false），呼叫端保留快照，下次再結算，避免寫回一半
        const gems = await session.claimOutingDailyJade(Date.now(), r.retreated === true);
        if (gems === null) return false;
        // 撤退只保留七成（不給盲盒，寫回也折）；全程跑完維持原量
        const fullDelta = resultToDelta(r.wins, r.stages, r.rewardMult, r.perfect);
        const retreatedDelta = r.retreated ? retreatDelta(fullDelta) : fullDelta;
        // 主動撤退不扣民心（總PM 裁定）；被迫返回照原本寫回
        const baseDelta = r.voluntary ? voluntaryRetreatDelta(retreatedDelta) : retreatedDelta;
        // 路上事件民心（中+1、大+2，一趟合計最多+2）與整趟結算合併成一次入帳；撤退事件部分向下取整
        const eventRaw = Math.max(0, Math.trunc(r.eventMorale ?? 0));
        const eventPart = r.retreated ? retreatEventMorale(eventRaw) : eventRaw;
        const delta: StatDelta = { ...baseDelta, morale: (baseDelta.morale ?? 0) + eventPart };
        // 每季 ±10 上限的累計在 cityEconomy.outingSeason，與民心同一次存檔
        // 先存檔成功才回 true（呼叫端才清進行中快照）；總結頁重整／關閉不會遺失
        const real = await session.commitOutingMorale(delta.morale ?? 0, season);
        if (real === null) return false;
        // 城市經驗（只在 ?cityTribute=1；一趟出巡記一次，歸玩家根據地）
        if (cityTributeFlagged()) session.recordCityActivity(null, 'general', 'outing', 'outing', true);
        // 民心不另跳 toast：數字只在統一領獎畫面出現一次
        // 統一領獎畫面：只顯示，入帳已在上面完成（民心可負、靈玉只在發放成功且有入帳時才有值）
        const plan = outingRewardPlan({ morale: real, gems, blindbox: boxes, eventMorale: eventPart });
        this._outingPlan = plan;
        const notice = plan.hasReward ? rewardNotice('outing', plan.amounts, [], 'town') : null;
        if (!notice) return true;
        // 有總結頁（有路線）：先存著，玩家按下總結頁的「看獎勵」才顯示；沒有路線（自動撤退結算）照舊立即顯示
        if (r.route && r.route.length > 0) {
            this._outingNoticePending = notice;
            return true;
        }
        void this._eventModals.reward(notice);
        return true;
    }

    /** 底欄／分類鈕「培育」：第一次送人上學直接到入學畫面，其他開培育院整頁 */
    private _openNurtureEntry(): void {
        const { session } = services();
        this._collapseCityHubSubMenu();
        const tokens = session.itemCount(ADMISSION_TOKEN_ID);
        if (!isAcademyClosedThisYear(session) && categoryShortcut('nurture', this._isFirstAdmission(), tokens) === 'academy' && !lobbyActionLock('academy', session.officerState.currentTier).locked) {
            this._openAcademyFlow();
            return;
        }
        this._openNurtureHub();
    }

    /** 從培育院開功能：記住開之前畫面上有什麼，新開的頁面全關掉後回培育院同一段 */
    private _enterFromNurtureHub(action: NurtureHubAction): void {
        this._closeNurtureHub();
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        const shown = (): Node[] => [...canvas.children, ...(canvas === this.node ? [] : this.node.children)]
            .filter((node) => node.isValid && node.activeInHierarchy && node.name !== 'ToastContainer');
        const before = new Set(shown());
        const watch = watchHubReturn();
        const tick = (): void => {
            const open = services().ui.isOpen(UIID.GeneralList) || shown().some((node) => !before.has(node));
            const next = watch.step(open, NURTURE_RETURN_TICK);
            if (next === 'wait') return;
            this._stopNurtureReturn();
            if (next === 'reopen') this._openNurtureHub(action);
        };
        this._nurtureReturn = tick;
        this.schedule(tick, NURTURE_RETURN_TICK);
        this._runCityHubAction(action);
    }

    private _stopNurtureReturn(): void {
        if (this._nurtureReturn) this.unschedule(this._nurtureReturn);
        this._nurtureReturn = null;
    }

    private _openNurtureHub(openAt?: string): void {
        const parent = this._lobbyHallHost?.node.parent ?? this.node;
        this._stopNurtureReturn();
        this._closeNurtureHub();
        this._closeSecondaryOverlayHosts();
        // 培育院整頁蓋住大廳：由共用的大廳子頁機制（FullscreenPageGate.isLobbySubpageOpen，節點名 NurtureHubPage）藏大廳與還原
        this._nurtureHub = buildOrDiscard(parent, () => mountNurtureHub(parent, {
            read: () => {
                const { session } = services();
                const wallet = this._localGachaService.getWalletSnapshot();
                const academy = session.academyRecord;
                const tier = session.officerState.currentTier;
                return {
                    // 與大廳開獎紅點同一來源（待選宿命名單）；舊寫法只數名冊，會漏掉
                    unveilCount: services().unveiling.getPendingFate().length,
                    academyTurn: session.isAcademyActive && academy ? academy.committed.currentTurn : null,
                    shrineReady: session.canClaimShrineOffering(Date.now()),
                    lockTitle: (action) => lobbyActionLock(action, tier).requiredTitle,
                    academyNextYear: isAcademyClosedThisYear(session),
                    gold: wallet.gold,
                    gems: wallet.gems,
                    food: session.military.food,
                    missionCount: portraitMissionBadgeCount(this._portraitMissionSections()),
                    menuDot: this._coreUxWire().hasDot(),
                };
            },
            enter: (action) => this._enterFromNurtureHub(action),
            dock: (id) => { this._closeNurtureHub(); this._lobbyDock?.(id); },
            menu: () => { this._closeNurtureHub(); this._coreUxWire().openMore(); this._moreButton?.refresh(); },
            back: () => this._closeNurtureHub(),
        }, openAt));
        this._bringNodeToFront(this._nurtureHub.node);
    }

    private _closeNurtureHub(): void {
        if (!this._nurtureHub) return;
        this._nurtureHub.destroy();
        this._nurtureHub = null;
    }

    private _isFirstAdmission(): boolean {
        const { session } = services();
        return this._neverGraduated() && !session.isAcademyActive;
    }

    /** 沒結業過任何人（舊存檔沒有 lastAcademyGraduate，改看名冊上的結業評等） */
    private _neverGraduated(): boolean {
        const { session } = services();
        return !session.lastAcademyGraduate && !session.roster.some((g) => !!(g as { graduationRating?: string }).graduationRating);
    }

    private _openAcademyFlow(): void {
        // 第一年新流程：明年春天才入學，講清楚時間，不開空畫面
        if (isAcademyClosedThisYear(services().session)) {
            this._showToast(services().i18n.tr('ui.hub.nurture.academy_next_year', '明年春天開放'));
            return;
        }
        const flow = this._academyFlow;
        if (!flow?.enrollHost) { this._showNotOpenYet(); return; }

        const session = services().session;
        const candidateAges = sessionAcademyCandidateAges(session);
        const minEnrollAge = academyEnrollRules().minEnrollAge;
        const guard = buildAcademyEmptyGuardViewState({ candidateAges, minEnrollAge });

        // 修業中一定回得去：候選名單沒收到這位學員時，不能改導去找子嗣
        if (!guard.canOpenEnrollView && !session.isAcademyActive) {
            this._enqueueAcademyEmptyGuide(guard);
            return;
        }

        void flow.openFromMenu().then(() => this._playDormWeek());
    }

    /**
     * 宿舍兩段（第 2 年春）：大街上的徽章要自己點才看得到，學府修業中再播一次保底。
     * 看過與否、能不能看沿用週劇情自己的旗標和條件，一次只播一則。
     */
    private async _playDormWeek(): Promise<void> {
        if (!services().session.isAcademyActive) return;
        const entry = (this._dormWeek ??= new LifeWeekEntry());
        await entry.load();
        if (!this.isValid || entry.isOpen) return;
        const week = entry.available(firstYearFlowConfig().youthIds);
        if (week && week.id.startsWith('opening_roommates_')) entry.open(this.node, week);
    }

    /** 改造第二年春天：交情最深的少年主動來找（不記存檔；春天內回大廳重建會再提，過季或已入學就撤卡） */
    private _offerFirstYearYouthVisit(): void {
        const youth = firstYearYouthVisitor(services().session, (id) => FriendshipService.getInstance().get(id));
        if (!youth) {
            if (this._guideQueue.dequeue('first-year-youth-visit')) this._lobbyHall?.refreshStage(Date.now() / 1000);
            return;
        }
        this._youthVisitorId = youth.id;
        const i18n = services().i18n;
        const close = (): void => {
            this._guideQueue.dequeue('first-year-youth-visit');
            this._lobbyHall?.refreshStage(Date.now() / 1000);
        };
        this._guideQueue.enqueue({
            id: 'first-year-youth-visit',
            priority: 'academy-empty',
            markStyle: PROMOTION_MARK_STYLE,
            guideSpeech: i18n.tr('ui.academy.first_year.youth_visit', '{0}主動來找你，想進學府。', youth.name),
            acceptLabel: i18n.tr('ui.academy.first_year.youth_visit_go', '去學府'),
            declineLabel: i18n.tr('ui.academy.first_year.youth_visit_later', '晚點再說'),
            actionId: 'first-year-youth-visit',
            onAccept: () => { close(); this._openAcademyFlow(); },
            onDecline: close,
        });
        this._lobbyHall?.refreshStage(Date.now() / 1000);
    }

    /** 來訪卡排最前時回傳來訪少年 id；他已不用來了（過季、從別的入口入學）就只撤掉這張卡 */
    private _liveYouthVisitorId(): string | null {
        if (this._guideQueue.peek()?.id !== 'first-year-youth-visit') return null;
        const id = this._youthVisitorId;
        if (id && firstYearYouthCandidates(services().session).some((g) => g.id === id)) return id;
        this._guideQueue.dequeue('first-year-youth-visit');
        return null;
    }

    /** 學府空狀態：不開空列表、不只跳 toast；排入大廳導流卡（說明還差幾季＋導引鈕，PROG-2-11284） */
    private _enqueueAcademyEmptyGuide(guard: AcademyEmptyGuardViewState): void {
        const i18n = services().i18n;
        const params = guard.messageParams ?? {};
        const speech = guard.messageKey === 'ui.academy.empty_guard.too_young_home_desc'
            ? i18n.tr(guard.messageKey, '孩子目前約 {0} 歲，入學需滿 {1} 歲。每 4 季長 1 歲，大約還要 {2} 季才能報名。別急，先回府陪陪他們吧！', String(params.currentAge ?? 0), String(params.minAge ?? 0), String(params.seasonsRemaining ?? 1))
            : i18n.t(guard.messageKey ?? 'ui.academy.empty_guard.no_child_desc', String(params.minAge ?? 0));
        // 導流卡要點到掛「！」的武將才看得到：按下學府的當下先把原因說出來，不讓按鈕看起來沒反應
        services().event.emit('SHOW_TOAST', { message: speech, duration: 4 });
        const route = guard.actionRedirectRoute;
        this._guideQueue.enqueue({
            id: 'academy-empty-guide',
            priority: 'academy-empty',
            markStyle: PROMOTION_MARK_STYLE,
            guideSpeech: speech,
            acceptLabel: guard.actionButtonTextKey === 'ui.academy.empty_guard.btn_go_family' ? i18n.tr(guard.actionButtonTextKey, '回府陪孩子')
                : guard.actionButtonTextKey ? i18n.t(guard.actionButtonTextKey) : services().i18n.tr('ui.lobby.btn.ok', '知道了'),
            declineLabel: services().i18n.tr('ui.lobby.btn.later', '稍後再議'),
            actionId: 'academy-empty-guide',
            onAccept: () => {
                this._guideQueue.dequeue('academy-empty-guide');
                this._lobbyHall?.refreshStage(Date.now() / 1000);
                if (route === 'shrine') {
                    this._openClanShrine();
                } else if (route === 'matchmaker') {
                    this._openMatchmakerDialog({ promptType: 'first-visit' });
                }
            },
            onDecline: () => {
                this._guideQueue.dequeue('academy-empty-guide');
                this._lobbyHall?.refreshStage(Date.now() / 1000);
            },
        });
        this._lobbyHall?.refreshStage(Date.now() / 1000);
    }

    /**
     * 學府結業入口（PROG-2-1956）：寫回武將並彈出結算；結業失敗回傳 null。
     * 學府修業畫面在快照 graduated 時呼叫本方法。
     */
    public async showAcademyGraduation(generalId: string, snapshot: Readonly<AcademyStateSnapshot>): Promise<AcademyGraduationResult | null> {
        if (!this._academyTacticNames) {
            const names = new Map<string, string>();
            try {
                const library = await services().resource.loadJson<{ data?: { id: string; displayName?: string }[] }>('data/master/tactic-library', { tags: ['LobbyScene'] });
                for (const t of library?.data ?? []) if (t.displayName) names.set(t.id, t.displayName);
            } catch (error) {
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 戰法庫載入失敗，結業結算改顯示戰法 id', error);
            }
            this._academyTacticNames = names;
        }
        return (await this._academyGraduation?.show(generalId, snapshot)) ?? null;
    }

    /**
     * 學府雙年先祖遺風開獎演出（PROG-2-9183）：學府修業畫面在第 12 回合期中／第 24 回合弱冠打斷點結算後呼叫，
     * 傳入結算前後快照；有新開獎就用既有 toast 節點顯示先祖名、觸發與否、五維加值、適性升階，
     * 未觸發顯示安慰句、第 24 回合保底生效顯示提示。回傳顯示過的筆數。
     */
    public showAcademyInheritDraw(before: Readonly<AcademyStateSnapshot> | null, after: Readonly<AcademyStateSnapshot>, ancestorName?: string): number {
        const views = newAncestralInheritViews(before, after, {
            ancestorName,
            lookup: (key: string): string => services().i18n.t(key),
        });
        for (const view of views) {
            services().event.emit('SHOW_TOAST', { message: ancestralInheritToastText(view), duration: 4 });
        }
        return views.length;
    }

    /** 借將畫面（PROG-2-0726，PM 裁定採 A）：從養成流程的借將按鈕打開，固定 5 列加分頁；選列後呼叫 borrowFriendMentor */
    private async _mountMentorBorrow(): Promise<void> {
        this._mentorBorrow = new MentorBorrowController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('MentorBorrowHost', 'mentor-borrow-screen', bindings),
            rows: () => this._mentorBorrowRowsNow(),
            select: (row) => this._selectBorrowedMentor(row),
            openRecord: () => this._setGraduationOpen(true),
            bringToFront: (host) => this._bringNodeToFront(host.node),
            ensureLoaded: async () => {
                if (services().session.npcFriendMentors.length === 0) await services().loadNpcFriendMentors();
            },
            notifyEmpty: () => services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.no_friend_instructor', '目前沒有可借用的好友教官'), duration: 2 }),
        });
        await this._mentorBorrow.mount();
    }

    /**
     * 可用的教官卡全清單（培育、學府、教官卡清單共用，PROG-2-9871）：
     * 舊存檔的教官卡（退役、舊轉蛋）＋教官池抽到、存在物品庫存的學府支援卡（SUP_*）。庫存是唯一真相，每次重讀重算、不寫回存檔。
     */
    private async _loadAllMentorCards(): Promise<MentorCard[]> {
        const legacy = attachSupportToCards((await services().legacy?.getMentorCards()) ?? [], await this._loadSupportCatalog());
        try {
            const res = await services().api.query<ItemListResult>('item.list', {});
            if (isApiFail(res)) return legacy;
            return mergeMentorCards(legacy, supportRowsAsMentorCards(services().supportCardsConfig(), res.result.rows));
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 讀庫存支援卡失敗，只列舊教官卡', error);
            return legacy;
        }
    }

    private async _mountMentorHoldings(): Promise<void> {
        this._mentorHoldings = new MentorHoldingsController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('MentorHoldingsHost', 'mentor-borrow-screen', bindings),
            loadCards: async () => await this._loadAllMentorCards(),
            breedText,
            openDetail: (card, title) => this.openMentorCardDetail(card, title),
            bringToFront: (host) => this._bringNodeToFront(host.node),
            toast: (message) => services().event.emit('SHOW_TOAST', { message, duration: 2.5 }),
        });
        await this._mentorHoldings.mount();
    }

    /** 新玩家缺教官引導（PROG-2-9160）：直接開轉蛋並切到教官池；抽完回到入學畫面時由 _runSupportSummon 重讀教官 */
    private _openGachaAtMentorPool(): void {
        this._gachaOpenAtPoolIndex = GACHA_POOL_INDEX.support;
        this._reopenNurtureAfterGacha = true;
        this.onClickGachaMain();
    }

    /** 結緣無可用女將引導（PROG-2-9177）：關閉結緣視窗並直接開轉蛋切到紅顏天香池 */
    private _openGachaAtBeautyPool(): void {
        this._closeBondingSetup();
        this._gachaOpenAtPoolIndex = GACHA_POOL_INDEX.redFace;
        this.onClickGachaMain();
    }

    /** 入學前的好友借用（§L-2，PROG-2-1138）：已選時再點一次取消，否則開借將清單 */
    private _onClickStartBorrow(): void {
        const flow = this._nurtureFlow;
        if (!flow) return;
        if (flow.borrowedMentor) {
            flow.setBorrowedMentor(null);
            this._refreshNurtureFlow();
            return;
        }
        void this._mentorBorrow?.open();
    }

    /** 目前的借將列表（全部好友，依借用檢查結果標示）；每次刷新都重算，避免打開後狀態過期 */
    private _mentorBorrowRowsNow(): MentorBorrowRow[] {
        const lookup = (key: string): string => services().i18n.t(key);
        // 入學前還沒有 sessionId：只檢查 SSR／每日上限，入學後才以實際 sessionId 寫紀錄
        return mentorBorrowRows(services().session.npcFriendMentors, (friend) => services().session.borrowBlockFor(friend, ''), lookup);
    }

    /** 選定好友教官：設為入學的第 6 位教官（借用紀錄等入學成功才寫） */
    private async _selectBorrowedMentor(row: MentorBorrowRow): Promise<boolean> {
        const friend = services().session.npcFriendMentors.find((f) => f.friendId === row.friendId);
        if (!friend || !this._nurtureFlow) return false;
        const card = friendMentorCard(friend, await this._loadSupportCatalog(), this._generals);
        if (!card) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.friend_card_missing', '找不到這位好友教官的支援卡資料'), duration: 2 });
            return false;
        }
        this._nurtureFlow.setBorrowedMentor(friend.friendId, card);
        services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.friend_instructor_enter', '{0} ★{1} 將作為第 6 位教官入學', card.name, String(card.stars ?? 0)), duration: 2 });
        this._refreshNurtureFlow();
        return true;
    }

    /** 入學成功後寫入借用紀錄（每日 1 張），原主結義點數入帳 */
    private async _commitFriendBorrow(friendId: string, sessionId: string): Promise<{ ok: boolean; message?: string }> {
        const result = await services().session.borrowFriendMentor({
            friendId,
            sessionId,
            recordId: `borrow-${sessionId}-${friendId}-${Date.now()}`,
        });
        if (result.ok === false) return { ok: false, message: services().i18n.t(`ui.general.mentor.borrow.blocked.${result.blocked}`) };
        services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.friend_borrow_done', '好友借用完成，結義點數 +{0}', String(result.ownerBondReward)), duration: 2 });
        return { ok: true };
    }

    /** 常駐資源狀態與城池選單刷新（見 lobby/LobbySeasonHud） */
    private async _mountSeasonHud(): Promise<void> { return seasonHud.mountSeasonHud(this._seasonHudCtx); }

    /** 存檔從備份還原時提示玩家（PROG-2-1000）：文案走 i18n，事件由 GameSession.load() 發出 */
    private _bindSaveRecoveryToast(): void {
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.LoadRecoveredFromBackup, () => {
                const message = services().i18n.t('toast.save_recovered_from_backup');
                services().event.emit('SHOW_TOAST', { message, duration: 3 });
            }),
        );
    }

    private _refreshSeasonHud(): void { return seasonHud.refreshSeasonHud(this._seasonHudCtx); }

    /**
     * 城池主視覺（PROG-2-1148）：頂列君主與資源、都市卡、底部五類功能收納。
     * 規則在 LobbyCityHubController（純邏輯）；這裡只把子功能 id 接到既有流程。
     */
    private async _mountCityHub(): Promise<void> {
        this._cityHubHost = await this._mountPreviewScreenHost('CityHubHost', 'lobby-city-hub-screen', [
            { buttonId: 'btnCitySwitch', handler: () => this._onCitySwitchTap() },
            ...LOBBY_CATEGORIES.map((c) => ({ buttonId: categoryButtonId(c.id), handler: () => {
                this._stopNurtureReturn();
                if (c.id === 'nurture') { this._openNurtureEntry(); return; }
                this._cityHubCategory = toggleCategory(this._cityHubCategory, c.id);
                this._refreshCityHub();
            } })),
            ...Array.from({ length: LOBBY_SUB_SLOTS }, (_, i) => ({ buttonId: `btnSub${i}`, handler: () => {
                const action = actionAt(this._cityHubCategory, i, this._prisonHiddenActions());
                // 未解鎖的功能只給提示、不關選單，讓玩家看得到目標（PROG-2-9151）
                const lock = action ? lobbyActionLock(action, services().session.officerState.currentTier) : null;
                if (action && lock?.locked) {
                    this._showLockReason(action, lock);
                    return;
                }
                this._cityHubCategory = null;
                this._refreshCityHub();
                if (action) this._runCityHubAction(action);
            } })),
        ]);
        this._refreshCityHub();
        const refresh = (): void => { this._refreshCityHub(); };
        const event = services().event;
        this._sessionEventUnsubscribers.push(
            event.on(GAME_SESSION_EVENTS.LeadGeneralChanged, refresh),
            event.on(GAME_SESSION_EVENTS.OfficerPromoted, refresh),
            event.on(GAME_SESSION_EVENTS.OfficerStateChanged, refresh),
            event.on(GAME_SESSION_EVENTS.BattleSettled, refresh),
            event.on(GAME_SESSION_EVENTS.InventoryChanged, refresh),
        );
    }

    private _cityHubCityProfiles(): CityProfile[] {
        if (!this._cityHubCityList) {
            const parsed = parseCityProfileFile(cityProfilesJson);
            this._cityHubCityList = parsed.ok ? parsed.cities : [];
        }
        return this._cityHubCityList;
    }

    /** 城池卡換城：玩家的城 → 有城市資料的別城 → 回玩家的城（規則在 nextCityHubView） */
    private _onCitySwitchTap(): void {
        this._cityHubCityId = nextCityHubView(this._cityHubCityProfiles(), services().session.playerHallMapSeat, this._cityHubCityId);
        this._refreshCityHub();
    }

    private _runCityHubAction(action: LobbyActionId): void {
        if (this._pendingPromotionGuide && this._pendingPromotionGuide.primaryFeature.lobbyAction === action) {
            this._pendingPromotionGuide = null;
            this._promotionGuideGeneralId = null;
            this._lobbyHall?.refreshStage(Date.now() / 1000);
        }
        this._closeSecondaryOverlayHosts();
        const run: Record<LobbyActionId, () => void> = {
            battle: () => this.onClickEnterBattle(),
            rival: () => this._openRivalDiplomacy(),
            floodBattle: () => this.onClickFloodBattle(),
            outing: () => this._openOuting(),
            generalList: () => this.onClickGeneralList(),
            mercenary: () => { featureIntroOpened('sworn'); this.openMercenaryPanel(); },
            bonding: () => { void this._openBondingSetup(); },
            jobChange: () => this._openJobChange(),
            spiritCodex: () => { void this._openSpiritCodex(); },
            honorWall: () => this.openHonorWall(),
            prison: () => { void this._openPrisonCell(); },
            domestic: () => this._openDomestic(),
            governorHall: () => this.openGovernorHall(),
            itemBag: () => this.openItemBag(),
            relationGraph: () => { void this._openRelationGraph(); },
            recruitHall: () => this._openRecruitHall(),
            hallBoard: () => this._openHallBoard(),
            sandtable: () => this._onClickOpenSandtable(),
            nurture: () => this._openNurtureFlow(),
            academy: () => this._openAcademyFlow(),
            supportCard: () => this.onClickSupportCard(),
            shrine: () => this._openClanShrine(),
            seasonPass: () => this._openSeasonPass(),
            gacha: () => this.onClickGachaMain(),
            shop: () => this.onClickShopMain(),
            warehouse: () => this._openWarehouse(),
            dojoOverview: () => { if (DOJO_ENTRY_ENABLED) this._onClickDojoBrowse(); },
        };
        run[action]();
    }

    /**
     * 幕府大廳全螢幕蓋在城池上；子選單展開且大廳開著時，把子選單節點搬到大廳最上層（保留世界座標），
     * 收起或大廳關閉就搬回城池原位。只移動既有節點，不另建一份選單。
     */
    private _syncCityHubSubMenuLayer(menu: Node | null): void {
        if (!menu) return;
        const home = this._cityHubSubMenuHome ??= { parent: menu.parent!, index: menu.getSiblingIndex() };
        const hall = this._lobbyHallHost?.node;
        const overHall = !!hall && hall.activeInHierarchy && menu.active;
        const target = overHall ? hall : home.parent;
        if (menu.parent !== target) menu.setParent(target, true);
        menu.setSiblingIndex(overHall ? target.children.length - 1 : home.index);
        alignSubMenuToHall(menu, hall, overHall, this._cityHubCategory, this._lobbyHall);
        menu.getComponent(Widget)?.updateAlignment();
        this._lobbyHall?.setCrowdTagsVisible(!overHall);
        // 出去逛逛鈕在大廳上層，子選單展開時要讓開，不然點倉庫、背包正中央會被鈕吃掉（第 12 版修錯 1）
        streetEntryGate.set('cityhub-submenu', overHall);
    }

    private _refreshCityHub(): void {
        const binder = this._cityHubHost?.binder;
        if (!binder) return;
        // 換城鈕畫面上只有約 58×32：點擊區補到 44×44，外觀不變
        const citySwitch = binder.getNode('btnCitySwitch');
        if (citySwitch) installCssTouchTarget(citySwitch, 44);
        const session = services().session;
        const wallet = this._localGachaService.getWalletSnapshot();
        const leadId = session.leadGeneralId;
        const prisonView = this._prisonMenuView();
        // 連線券湊滿十連時，商城與轉蛋項亮紅點（PROG-2-12389）
        const mentorTenPullReady = this._localGachaService.getWalletSnapshot().mentorTickets >= MENTOR_TEN_PULL_TICKETS;
        const sandtable = sandtableEntryState(session.gameTime.totalSeasonsElapsed, session.sandtableRemaining);
        const sandtableBase = buildSandtableStatusLabel(session.sandtableStage, session.sandtableMarkersPlaced);
        const sandtableLabel = sandtable?.locked ? services().i18n.tr('ui.sandflag.entry_locked', '天下沙盤・第二年開張')
            : sandtable?.dot ? `${sandtableBase} ●` : sandtableBase;
        const view = buildLobbyCityHubView({
            ...cityHubCityInput(this._cityHubCityProfiles(), session.playerHallMapSeat, this._cityHubCityId),
            leadName: session.roster.find((g) => g.id === leadId)?.name ?? services().i18n.tr('ui.lobby.lead.choose', '請選主將'),
            officerRank: officerDisplayOf(session.officerState, null, this._zhTr).rankName,
            gold: wallet.gold,
            gems: wallet.gems,
            silver: session.silverLedger.silverBalance(),
            food: session.military.food,
            cityTroops: session.military.cityTroops,
            cityTroopsCap: session.military.cityTroopsCap,
            woundedCamp: session.military.woundedCamp,
            totalSeasonsElapsed: session.gameTime.totalSeasonsElapsed,
            fame: session.fame,
            population: session.cityPopulation,
            morale: session.cityMorale,
            territoryCount: session.territories.length,
            cityCount: worldTableCityCounts(session.playerHallMapSeat, session.rivals.nations)?.player,
            rivals: session.rivals,
            translate: (key, fallback) => this._academyText(key, fallback),
            openCategory: this._cityHubCategory,
            actionLabels: {
                mercenary: featureIntroLabel('sworn', services().i18n.tr('ui.lobby.action.mercenary', '傭兵結義')),
                sandtable: sandtableLabel,
                prison: prisonView.dot ? `${lobbyActionName('prison', lobbyNameTr)} ●` : lobbyActionName('prison', lobbyNameTr),
                ...(mentorTenPullReady ? { gacha: `${this._academyText('ui.lobby.menu.gacha', '轉蛋')} ●` } : {}),
                // 學府先生空位紅點：只有延期中的空位才亮（開關關閉恆不亮）
                academy: (session.isAcademyActive ? this._academyText('ui.academy.flow.lobby.menu_resume', '學府修業中') : this._academyText('ui.academy.flow.lobby.menu', '學府')) + (this._academyFlow?.replacementBadge ? ' ●' : ''),
            },
            categoryBadges: {
                ...(session.isAcademyActive ? { nurture: ' ●' } : {}),
                ...(prisonView.dot || sandtable?.dot ? { domestic: ' ●' } : {}),
                ...(mentorTenPullReady ? { shop: ' ●' } : {}),
            },
            hiddenActions: prisonView.visible ? undefined : new Set<LobbyActionId>(['prison']),
            officerTier: session.officerState.currentTier,
        });
        binder.setTexts(view.texts);
        // v66 頂欄三格（開關關閉時不動）：過萬用「萬」格式、掛圖示與點擊範圍
        if (V66_TOP_RES_TAP) {
            const tr = (key: string, fallback: string): string => this._academyText(key, fallback);
            binder.setTexts(v66TopResTexts(true,
                { grain: tr('ui.lobby.res.food', '糧草'), gold: tr('ui.lobby.res.gold', '金'), silver: tr('ui.lobby.res.silver', '銀兩') },
                { grain: session.military.food, gold: wallet.gold, silver: session.silverLedger.silverBalance() },
            ));
            mountV66TopRes(binder);
        }
        binder.setActives(view.actives);
        const subMenuNode = binder.getNode('subMenu');
        const subMenuUi = subMenuNode?.getComponent(UITransform);
        if (subMenuUi && view.visibleSubCount > 0) {
            if (subMenuNode && (this._cityHubSubMenuAppliedCount !== view.visibleSubCount || this._cityHubSubMenuAppliedNode !== subMenuNode)) {
                const layout = computeSubMenuLayout(view.visibleSubCount, SUB_MENU_MAX_W, peekOrientation() === 'portrait' ? SUB_MENU_BTN_W_PORTRAIT : SUB_MENU_BTN_W);
                subMenuUi.setContentSize(layout.width, subMenuUi.height);
                applySubMenuLayout(subMenuNode, layout);
                this._cityHubSubMenuAppliedCount = view.visibleSubCount;
                this._cityHubSubMenuAppliedNode = subMenuNode;
            }
        }
        this._refreshLobbyHallTopbar();
        dressCityHubSubMenu(subMenuNode);
        this._syncCityHubSubMenuLayer(subMenuNode);
        if (leadId && leadId !== this._cityHubAvatarId) {
            this._cityHubAvatarId = leadId;
            const holder = binder.getNode('lordAvatarMask');
            const sprite = binder.getSprite('lordAvatar');
            if (holder && sprite) {
                if (!holder.getComponent(Mask)) holder.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
                bindAvatarTalk(holder, leadId);
                void borrowInto(sprite.node, () => borrowGeneralAvatar(leadId)).then((frame) => {
                    if (frame && leadId === this._cityHubAvatarId && sprite.isValid) {
                        sprite.spriteFrame = frame;
                        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                    }
                });
            }
        }
    }

    /** 限定池排程（data/limited-pool-schedule.json）：讀取失敗或沒有設定時沒有任何限定池（GCH-12） */
    private async _loadLimitedPoolSchedule(): Promise<void> {
        const raw = await new Promise<unknown>((resolve) => {
            resources.load<JsonAsset>('data/limited-pool-schedule', JsonAsset, (err, asset) => {
                resolve(err || !asset ? null : asset.json);
            });
        });
        // 逐期 windows ＋ 每週輪替 rotations 展開（PROG-2-9024）
        this._localGachaService.setLimitedPoolWindows([...parseLimitedPoolWindows(raw), ...expandLimitedPoolRotations(parseLimitedPoolRotations(raw), Date.now())]);
        // 限定池機率由排程檔 rates 提供（12/11 裁決）；不合法時退回共用名將池機率
        this._localGachaService.setLimitedPoolRates(parseLimitedPoolRates(raw));
        this._localGachaService.setLimitedHardPity(limitedHardPityEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search));
    }

    /** 教官支援卡目錄（mentor-support-cards.json）：只讀一次；讀取失敗視為空目錄，不擋培育 */
    private async _loadSupportCatalog(): Promise<SupportCatalog> {
        if (this._supportCatalog) return this._supportCatalog;
        const raw = await new Promise<unknown>((resolve) => {
            resources.load<JsonAsset>('data/mentor-support-cards', JsonAsset, (err, asset) => {
                resolve(err || !asset ? null : asset.json);
            });
        });
        this._supportCatalog = parseSupportCatalog(raw ?? []);
        return this._supportCatalog;
    }

    /**
     * 開獎與培育畫面：以 UCUF JSON（nurture-flow-screen）執行期組裝。
     * 規則全在 NurtureFlowController（純邏輯），這裡只綁按鈕、套 FlowView。
     */
    private async _mountNurtureFlow(): Promise<void> {
        // 靈感提示用戰法中文名；載入失敗就退回顯示 id
        const tacticNames = new Map<string, string>();
        try {
            const library = await services().resource.loadJson<{ data?: { id: string; displayName?: string }[] }>('data/master/tactic-library', { tags: ['LobbyScene'] });
            for (const t of library?.data ?? []) if (t.displayName) tacticNames.set(t.id, t.displayName);
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 戰法庫載入失敗，靈感提示改顯示戰法 id', error);
        }
        const flow = new NurtureFlowController({
            roster: { getAll: () => services().session.roster },
            emptyHint: () => (services().session.isCivilianYear()
                ? services().i18n.tr('ui.nurture.flow_empty_first_year', '這裡培育的是自家生的子嗣，現在沒有可培育的。身邊的少年第 2 年春起到「學府」念書。')
                : null),
            unveiling: services().unveiling,
            nurture: services().nurture,
            familyStudy: services().nurture,
            loadMentorCards: async () => await this._loadAllMentorCards(),
            text: breedText(),
            persist: async () => {
                if (services().session.hasSaveService) {
                    await services().session.save();
                }
            },
            spendLifespan: (generalId, command) => services().session.spendLifespan(generalId, command),
            autoNurture: (childId, policy) => services().session.runAutoNurture(childId, delegateSchedule(policy)),
            performLegendaryMentoring: (generalId, childId, exclusiveSkillId) => services().session.performLegendaryMentoringFor(generalId, childId, exclusiveSkillId),
            showToast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2 }); },
            tacticName: (id) => tacticNames.get(id) ?? inspiredTacticName(id),
            learnTactic: (childId, tacticId) => services().session.learnTactic(childId, tacticId),
            commitFriendBorrow: (friendId, sessionId) => this._commitFriendBorrow(friendId, sessionId),
            mentorGuide: {
                isDone: () => services().session.mentorGuideDone,
                markDone: () => { void services().session.markMentorGuideDone(); },
                tickets: () => this._localGachaService.getWalletSnapshot().mentorTickets,
            },
        });
        this._nurtureFlow = flow;

        const act = (task: () => Promise<unknown>): (() => void) => () => {
            void task()
                .catch((error) => {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 開獎 / 培育動作失敗', error);
                    services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.op_failed', '操作失敗')), duration: 2.5 });
                })
                .finally(() => { this._refreshNurtureFlow(); });
        };
        const trainBindings = TRAINING_KINDS.map((kind) => ({
            buttonId: `btnTrain_${kind}`,
            handler: act(() => flow.train(kind as NurtureAction)),
        }));
        this._nurtureFlowHost = await this._mountPreviewScreenHost('NurtureFlowHost', 'nurture-flow-screen', [
            { buttonId: 'btnCloseFlow', handler: () => { this._closeNurtureFlow(); } },
            { buttonId: 'btnKaimeng', handler: () => { this._openKaimeng(); } },
            { buttonId: 'btnPrevChild', handler: () => { flow.selectNext(-1); this._refreshNurtureFlow(); } },
            { buttonId: 'btnNextChild', handler: () => { flow.selectNext(1); this._refreshNurtureFlow(); } },
            { buttonId: 'btnFateAccept', handler: act(() => flow.chooseFate('accept')) },
            { buttonId: 'btnFateDefy', handler: act(() => flow.chooseFate('defy')) },
            { buttonId: 'btnStartNurture', handler: act(() => flow.startNurture()) },
            ...Array.from({ length: MENTOR_DECK_SIZE }, (_, i) => ({
                buttonId: `btnDeckSlot${i}`,
                handler: () => { flow.cycleDeckSlot(i); this._refreshNurtureFlow(); },
            })),
            { buttonId: 'btnAutoNurture', handler: act(() => flow.autoNurture()) },
            { buttonId: 'btnDelegatePolicy', handler: () => { flow.cycleDelegatePolicy(); this._refreshNurtureFlow(); } },
            { buttonId: 'btnMentorDetail', handler: () => {
                const detail = flow.mentorDetail();
                if (detail) { this.openMentorCardDetail(detail.card, detail.title); }
            } },
            ...trainBindings,
            { buttonId: 'btnLegendaryCard', handler: act(() => flow.cycleLegendaryCard()) },
            { buttonId: 'btnLegendaryMentor', handler: act(() => flow.legendaryMentor()) },
            { buttonId: 'btnStartBorrow', handler: () => { this._onClickStartBorrow(); } },
            { buttonId: 'btnMentorGuide', handler: () => { this._openGachaAtMentorPool(); } },
            { buttonId: 'btnRest', handler: act(() => flow.train('rest')) },
            { buttonId: 'btnUsePill', handler: () => { void this._usePillOnNurtureChild(flow); } },
            { buttonId: 'btnFamilyStudy', handler: act(() => flow.familyStudy()) },
            { buttonId: 'btnNextStudyFactor', handler: () => { flow.cycleStudyFactor(); this._refreshNurtureFlow(); } },
            { buttonId: 'btnPrevTactic', handler: () => { flow.cycleTactic(-1); this._refreshNurtureFlow(); } },
            { buttonId: 'btnNextTactic', handler: () => { flow.cycleTactic(1); this._refreshNurtureFlow(); } },
            { buttonId: 'btnLearnTactic', handler: act(() => flow.learnSelectedTactic()) },
            { buttonId: 'btnAbandon', handler: act(() => flow.abandon()) },
            { buttonId: 'btnGraduate', handler: act(() => flow.graduate()) },
            { buttonId: 'btnKeepReport', handler: act(() => flow.keepReport()) },
            { buttonId: 'btnRetake', handler: act(() => flow.retake()) },
            { buttonId: 'btnCommitReport', handler: act(() => flow.commitReport()) },
            { buttonId: 'btnDismissReport', handler: () => { flow.dismissReport(); this._refreshNurtureFlow(); } },
            { buttonId: 'btnViewGraduationRecord', handler: () => { this._setGraduationOpen(true); } },
        ]);

        const event = services().event;
        this._sessionEventUnsubscribers.push(
            event.on(GAME_SESSION_EVENTS.GeneralUnveiled, (payload?: unknown) => {
                const unveiled = payload as UnveilingEvent | undefined;
                const unveiledGeneral = services().session.roster.find((g) => g.id === unveiled?.generalId);
                const name = unveiledGeneral ? formatGeneralDisplayName(unveiledGeneral.name, unveiledGeneral.title) : services().i18n.tr('ui.lobby.name.heir', '子嗣');
                services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.nurture.unveil_toast', '{0} 滿 5 歲，天賦揭曉！請到「開獎・培育」選宿命（滿 15 歲可培育）', name), duration: 3, level: 'important', lobby: true });
                this._refreshNurtureFlow();
            }),
            event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => { this._refreshNurtureFlow(); }),
            event.on(GAME_SESSION_EVENTS.Unified, () => { this._maybeShowUnification(); }),
            event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => { this._maybeShowUnification(); }),
            // G-1 天下大亂文案（doc_spec_0020，PROG-2-1708）
            event.on(GAME_SESSION_EVENTS.EraReshuffled, () => {
                services().event.emit('SHOW_TOAST', { message: ERA_SHIFT_TEXT, duration: 4, level: 'important', lobby: true });
                services().event.emit('SHOW_TOAST', { message: OFFICER_ERA_KEPT_LINE, duration: 3, lobby: true });
            }),
            // 因子階段解鎖（因子解鎖系統 §H，PROG-2-1779）；戰場的升級由 BattleUIBridge 寫進結算
            event.on(GAME_SESSION_EVENTS.DiscoveryLevelChanged, (payload?: unknown) => {
                for (const message of discoveryPhaseUnlockLines(payload as DiscoveryGain)) {
                    services().event.emit('SHOW_TOAST', { message, duration: 3, lobby: true });
                }
            }),
            // 五階奧義升星／覺醒成功過場（BML-06，PROG-2-2126）
            event.on(GAME_SESSION_EVENTS.BloodlineStageAwakened, (payload?: unknown) => {
                const { generalId, awakenedStage } = payload as BloodlineStageAwakenedPayload;
                const name = services().session.roster.find((g) => g.id === generalId)?.name ?? generalId;
                void this._showBloodlineStageResult(UIID.BloodlineMirrorAwakening, this._bloodlineMirrorAwakeningHost, buildStageAwakenedTexts((key, ...args) => services().i18n.t(key, ...args), name, awakenedStage));
            }),
            event.on(GAME_SESSION_EVENTS.BloodlineStageCapRaised, (payload?: unknown) => {
                const { generalId, stageCapBefore, stageCap } = payload as BloodlineStageCapRaisedPayload;
                const name = services().session.roster.find((g) => g.id === generalId)?.name ?? generalId;
                // 抽卡升星迴圈中：先收集，迴圈結束後由 _presentStarUpBatch 合併成一頁
                if (this._starUpBatchBuffer) {
                    this._starUpBatchBuffer.push({ generalId, name, rarityRank: this._rarityRankOf(generalId), capBefore: stageCapBefore, capAfter: stageCap });
                    return;
                }
                void this._showBloodlineStageResult(UIID.BloodlineMirrorAscension, this._bloodlineMirrorAscensionHost, buildStageCapRaisedTexts((key, ...args) => services().i18n.t(key, ...args), name, stageCapBefore, stageCap));
            }),
            // 因子爆發系統 §G 覺醒提示（PROG-2-1783）：培育、名士占卜都走這個事件
            event.on(GAME_SESSION_EVENTS.FactorAwakened, (payload?: unknown) => {
                for (const message of factorAwakeningLines(payload as FactorAwakenedEvent)) {
                    services().event.emit('SHOW_TOAST', { message, duration: 3, lobby: true });
                }
            }),
            // G-1 AI 稱霸提示（doc_spec_0020，PROG-2-1710）
            event.on(GAME_SESSION_EVENTS.RivalHegemonRose, (payload?: unknown) => {
                const nationId = (payload as { nationId?: string } | undefined)?.nationId ?? '';
                services().event.emit('SHOW_TOAST', { message: formatHegemonRise(nationDef(nationId)?.name ?? nationId), duration: 4, lobby: true });
            }),
            event.on(GAME_SESSION_EVENTS.Loaded, () => { this._refreshNurtureFlow(); }),
            // 壽命 UI（PROG-2-0074）：武將辭世時提示 UI_DEATH_NOTIFY
            event.on(GAME_SESSION_EVENTS.GeneralDied, (payload?: unknown) => {
                const died = payload as AgingEvent | undefined;
                if (!died) return;
                const diedGeneral = services().session.roster.find((g) => g.id === died.generalId);
                const diedName = died.generalName ?? diedGeneral?.name;
                const name = diedName ? formatGeneralDisplayName(diedName, died.generalTitle ?? diedGeneral?.title) : died.generalId;
                // 死亡通知與劇本句合併成一則 toast，避免兩則重疊（PM 裁示，PROG-2-0800）
                const script = this._lifeScriptText('death', name, died.age);
                services().event.emit('SHOW_TOAST', { message: `${formatDeathNotice(name, died.age)}\n${script}`, duration: 4, lobby: true });
            }),
            // 成長階段劇本句（LIFE-13，PROG-2-0800）：少年、壯年、老年跨入時顯示
            event.on(GAME_SESSION_EVENTS.GeneralGrowthStage, (payload?: unknown) => {
                const grown = payload as AgingEvent | undefined;
                if (!grown?.stage) return;
                const grownGeneral = services().session.roster.find((g) => g.id === grown.generalId);
                const name = grownGeneral ? formatGeneralDisplayName(grownGeneral.name, grownGeneral.title) : grown.generalId;
                this._showLifeScriptToast(grown.stage, name);
            }),
            // 老而彌堅（G2 §H UI_G2_AGING_CIVIL，PROG-2-1822）：培育武將剛過巔峰窗
            event.on(GAME_SESSION_EVENTS.GeneralPassedPeak, (payload?: unknown) => {
                const passed = payload as AgingEvent | undefined;
                const general = services().session.roster.find((g) => g.id === passed?.generalId);
                if (!general) return;
                services().event.emit('SHOW_TOAST', { message: `${formatGeneralDisplayName(general.name, general.title)}：${AGING_CIVIL_LINE}`, duration: 4, lobby: true });
            }),
            event.on(GAME_SESSION_EVENTS.GovernorVacated, (payload?: unknown) => {
                const name = (payload as { name?: string } | undefined)?.name ?? '';
                event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.domestic.governor_vacant', '{0} 退隱，太守出缺', name), duration: 3, lobby: true });
            }),
            // 退役劇本句（LIFE-13，PROG-2-0800）：玩家確認退役後顯示
            event.on(GAME_SESSION_EVENTS.GeneralRetired, (payload?: unknown) => {
                const card = payload as { name?: string } | undefined;
                if (!card?.name) return;
                this._showLifeScriptToast('retire', card.name);
            }),
            // 血統傳承 G2 §E #7 蓋棺論定（PROG-2-1794）
            event.on(GAME_SESSION_EVENTS.LifeImprinted, (payload?: unknown) => {
                const imprinted = payload as LifeImprintedPayload;
                event.emit('SHOW_TOAST', { message: lifeImprintLine(imprinted.name, imprinted.imprints), duration: 3, lobby: true });
            }),
            event.on(GAME_SESSION_EVENTS.CustomGoldFactorBorn, (payload?: unknown) => {
                const { name, ep, factorName } = payload as CustomGoldFactorBornPayload;
                event.emit('SHOW_TOAST', { message: customGoldBornLine(name, ep, factorName), duration: 4, lobby: true });
            }),
            event.on(GAME_SESSION_EVENTS.MilestoneUp, (payload?: unknown) => {
                (payload as MilestoneUpPayload).lines.forEach((message) => event.emit('SHOW_TOAST', { message, duration: 4, lobby: true }));
            }),
            event.on(GAME_SESSION_EVENTS.ClanTierUp, (payload?: unknown) => {
                const { oldTier, newTier } = payload as ClanTierUpPayload;
                event.emit('SHOW_TOAST', { message: clanTierUpLine(oldTier, newTier), duration: 3, lobby: true });
                const tradition = services().session.clanTradition;
                const hall = services().session.clanHall;
                // 一次跳過郡望世家直接到天下高門時，堂號句也要出現
                if (oldTier < CLAN_TRADITION_TOAST_TIER && newTier >= CLAN_TRADITION_TOAST_TIER && hall) event.emit('SHOW_TOAST', { message: clanHallLine(hall), duration: 3, lobby: true });
                if (newTier === CLAN_TRADITION_TOAST_TIER && tradition) event.emit('SHOW_TOAST', { message: clanTraditionLine(tradition), duration: 3, lobby: true });
                if (newTier === 3) event.emit('SHOW_TOAST', { message: clanHighGateLine(hall), duration: 4, lobby: true });
            }),
        );
    }

    /** 壽命劇本句：Key 與參數由 LifeScriptCopy 決定，這裡只經 i18n 查字串（PROG-2-0800） */
    private _lifeScriptText(event: LifeScriptEvent, name: string, age?: number): string {
        const copy = lifeScriptCopy(event, name, age);
        return services().i18n.t(copy.key, ...copy.args);
    }

    private _showLifeScriptToast(event: LifeScriptEvent, name: string, age?: number, duration = 3): void {
        services().event.emit('SHOW_TOAST', { message: this._lifeScriptText(event, name, age), duration, lobby: true });
    }

    /**
     * 教官卡詳情畫面（MENT-13 cc 接線）：以 UCUF JSON（mentor-card-detail-screen）組裝，
     * 狀態在 MentorCardDetailController，這裡只綁按鈕與套 view。
     */
    private async _mountMentorCardDetail(): Promise<void> {
        const select = (tab: MentorCardTab): (() => void) => () => {
            this._mentorCardDetail.selectTab(tab);
            this._refreshMentorCardDetail();
        };
        this._mentorCardHost = await this._mountPreviewScreenHost('MentorCardDetailHost', 'mentor-card-detail-screen', [
            { buttonId: 'btnCloseMentorCard', handler: () => { this._closeMentorCardDetail(); } },
            { buttonId: 'btnTabEffects', handler: select('effects') },
            { buttonId: 'btnTabEvents', handler: select('events') },
            { buttonId: 'btnTabStory', handler: select('story') },
        ]);
    }

    /** 開啟某張教官卡的詳情（入口由名冊 / 教官列表接，之後的卡） */
    public openMentorCardDetail(card: MentorCardData, title: string): void {
        const host = this._mentorCardHost;
        if (!host) {
            this._showNotOpenYet();
            return;
        }
        this._mentorCardDetail.open(card, title);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshMentorCardDetail();
    }

    private async _mountGeneralVersionGallery(): Promise<void> {
        await this._records.mountGeneralVersionGallery();
    }

    public openGeneralVersionGallery(table: GeneralVersionRecord[], owned: ReadonlySet<string>): void {
        this._records.openGeneralVersionGallery(table, owned);
    }





    /**
     * 大廳就緒後的接線（PROG-2-11238）：武將偶爾自己開口（閒晃／心情）、放風雲榜入口鈕。
     * 邏輯在 LobbyAvatarTalkController／LobbyRankingBoardController，這裡只提供資料來源與畫面動作。
     */
    private _startLobbyWire(): void {
        const session = services().session;
        this._avatarTalk = new LobbyAvatarTalkController({
            nowMs: () => Date.now(),
            random: () => session.randomSource(),
            onStageIds: () => this._lobbyHall?.talkableIds() ?? [],
            pairTalk: () => (this._lobbyHall ? tryHallPairTalk(this._lobbyHall) : false),
            canTalk: () => this._canLobbyTalk(),
            mindMoodOf: (id) => session.mindMoodOf(id),
            talk: (id, situation) => this._lobbySpeak(id, situation),
        });
        // 每 15 秒擲一次骰（機率與間隔在 controller），一分鐘內最多一句
        this.schedule(this._tickAvatarTalk, 15);
    }

    private _avatarTalkFailed = false;

    private readonly _tickAvatarTalk = (): void => {
        if (!this.isValid) return;
        try {
            this._avatarTalk?.tick();
        } catch (e) {
            // 出錯只記一次，不讓同一個錯每輪重跑刷屏（PROG-2-11238 大廳閒聊）
            if (!this._avatarTalkFailed) {
                this._avatarTalkFailed = true;
                UCUFLogger.warn(LogCategory.UI, `[LobbyScene] 大廳閒聊 tick 失敗：${String(e)}`);
            }
        }
    };

    /** 大廳殿內開著、開場結束、沒有任何彈窗（吃點擊的宿主）開著才說話 */
    private _canLobbyTalk(): boolean {
        if (!this._openingUiReady || this._isOpeningInProgress()) return false;
        const hall = this._lobbyHallHost?.node;
        if (!hall?.active) return false;
        return !this.node.children.some((c) => c.active && c !== hall && !!c.getComponent(BlockInputEvents));
    }

    private _lobbySpeak(generalId: string, situation: 'idle' | 'happy' | 'tired' | 'gift_thanks'): boolean {
        const anchor = this._lobbyHall?.talkAnchorOf(generalId);
        if (!anchor) return false;
        return showAvatarTalk(anchor, generalId, situation).kind !== 'cooldown';
    }

    /** 送禮成功：俘虜窗的頭像旁說謝謝（沒有頭像節點就略過，不影響送禮） */
    private _thankForGift(generalId: string): void {
        const anchor = this._prisonerHost?.binder?.getNode('dispPortraitMask') ?? null;
        if (!anchor || !anchor.isValid) return;
        showAvatarTalk(anchor, generalId, 'gift_thanks');
    }

    private async _mountLobbyRankingBoard(): Promise<void> {
        await this._records.mountLobbyRankingBoard();
    }

    private _openRankingBoard(): void {
        this._records.openRankingBoard();
    }



    private async _mountHonorWall(): Promise<void> {
        await this._records.mountHonorWall();
    }

    /** 網路狀態指示器：只在線上模式（已設定同步伺服器）顯示，單機模式隱藏（PROG-2-11285） */
    private async _mountNetworkStatus(): Promise<void> {
        const host = await this._mountPreviewScreenHost('NetworkStatusHost', 'network-status-screen', [], false);
        const iconNode = host.node.getChildByName('statusIcon') ?? host.node;
        if (!iconNode.getComponent(NetworkStatusIndicator)) iconNode.addComponent(NetworkStatusIndicator);
        host.node.active = shouldShowNetworkStatus(services().sync.isServerConfigured());
    }

    public openHonorWall(): void {
        this._records.openHonorWall();
    }



    private _closeMentorCardDetail(): void {
        this._mentorCardDetail.close();
        if (this._mentorCardHost) {
            this._mentorCardHost.node.active = false;
        }
    }

    private _refreshMentorCardDetail(): void {
        const binder = this._mentorCardHost?.binder;
        if (!binder) {
            return;
        }
        const view = this._mentorCardDetail.getView();
        applyFlowView(binder, { texts: view.texts, actives: view.actives, enabled: {} });
    }

    private _openNurtureFlow(): void {
        // 只有這次是從名將挑戰賽進來才帶推薦；取走即清空，其他入口一律原本順序、不標記
        const prepCodes = this._nurturePrepCodes;
        this._nurturePrepCodes = null;
        this._nurtureFlow?.setPrepRecommend(prepCodes);
        const host = this._nurtureFlowHost;
        if (!host) {
            this._showNotOpenYet();
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshNurtureFlow();
        void this._nurtureFlow?.loadDeck().then(() => { this._refreshNurtureFlow(); });
    }

    private _closeNurtureFlow(): void {
        this._nurtureFlow?.setPrepRecommend(null);
        if (this._nurtureFlowHost) {
            this._nurtureFlowHost.node.active = false;
        }
    }

    /** 培育畫面的補元散鈕：對目前選中的子嗣使用一顆補元散，結果以劇本 toast 顯示（PROG-2-0733） */
    private async _usePillOnNurtureChild(flow: NurtureFlowController): Promise<void> {
        const childId = flow.selectedId;
        if (!childId) return;
        const name = services().session.roster.find((g) => g.id === childId)?.name ?? '';
        const pill = new VitalityPillController({ session: services().session, text: breedText() });
        const message = await pill.use(childId, 'vitalityPill', name);
        services().event.emit('SHOW_TOAST', { message, duration: 2 });
        this._refreshNurtureFlow();
    }

    private _refreshNurtureFlow(): void {
        const binder = this._nurtureFlowHost?.binder;
        if (!binder || !this._nurtureFlow) {
            return;
        }
        applyNurtureFlowView(binder, this._nurtureFlow.getView());
        // 開蒙禮入口（PROG-2-11178）：選中的子嗣到期且尚未開蒙才顯示
        const child = this._kaimengSource();
        binder.setTexts({ kaimengEntryLabel: services().i18n.t('ui.kaimeng.title') });
        binder.setActives({ btnKaimeng: !!child.childId && kaimengDue({ childId: child.childId, round: child.round }, services().session.lineageSlicePort) });
    }

    private _kaimengSource(): KaimengHostSource {
        const session = services().session;
        const childId = this._nurtureFlow?.selectedId ?? null;
        const busyIds = new Set<string>();
        session.occupiedGeneralIds().forEach((id) => busyIds.add(id));
        session.hallBusyGeneralIds().forEach((id) => busyIds.add(id));
        return {
            roster: session.roster, childId, year: session.gameTime.currentYear, leadId: session.leadGeneralId,
            round: childId ? services().nurture.getSession(childId)?.round ?? 0 : 0,
            family: childId ? session.familyHost.service.get(childId) : undefined,
            busyIds,
            friendshipOf: (id) => FriendshipService.getInstance().get(id),
        };
    }

    private async _mountKaimeng(): Promise<void> {
        const session = services().session;
        this._kaimeng = new KaimengPopupController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('KaimengHost', 'kaimeng-screen', bindings),
            apply: (host, view) => { if (host.binder) applyFlowView(host.binder, view); },
            t: (key) => services().i18n.t(key),
            ...kaimengPopupSources(() => this._kaimengSource()),
            saveSlice: session.lineageSlicePort,
            silver: () => session.silverLedger.silverBalance(),
            holdActionSaves: () => services().session.holdActionSaves(),
            payFee: async (amount) => (await services().api.cmd('wallet.spend', { currency: 'silver', amount, reason: 'KAIMENG_FEE' })).ok,
            refundFee: async (amount) => (await services().api.cmd('wallet.earn', { currency: 'silver', amount, reason: 'KAIMENG_FEE_REFUND' })).ok,
            persist: async () => { if (session.hasSaveService) await session.save(); },
            toast: (message) => { this._showToast(message); },
            onPerformed: () => { this._refreshNurtureFlow(); },
        });
        await this._kaimeng.mount();
    }

    private _openKaimeng(): void {
        const host = this._kaimeng?.host;
        if (!host || !this._kaimeng?.open()) { this._showNotOpenYet(); return; }
        this._bringNodeToFront(host.node);
    }

    /**
     * 結緣配置畫面：以 UCUF JSON（bonding-setup-screen）執行期組裝。
     * 挑父母、資格、受孕率、EP 預估都在 BondingSetupController（純邏輯），這裡只綁按鈕、套 view。
     */
    private async _mountBondingSetup(): Promise<void> {
        const bonding = new BondingSetupController({
            roster: { getAll: () => services().session.roster },
            breeding: services().breeding,
            hasHead: () => !!services().session.leadGeneralId,
            prepare: () => services().prepareBreeding(),
            persist: async () => {
                if (services().session.hasSaveService) {
                    await services().session.save();
                }
            },
            spendLifespan: (generalId, command) => services().session.spendLifespan(generalId, command),
            playerDiscoveryLevel: () => services().session.discoveryLevel,
            factorDictionary: () => services().session.factorDictionary,
            announce: (message) => services().event.emit('SHOW_TOAST', { message, duration: 4, lobby: true }),
            noteKinPair: (fatherName, motherName, ancestorName) => services().session.noteKinPair(fatherName, motherName, ancestorName),
            milestoneStage: () => services().session.displayStage,
            unlockStage: () => services().session.milestoneStage,
            familySynergy: () => services().session.familySynergy,
            gold: () => this._localGachaService.getCurrencyAmount('gold'),
            spendGold: (amount) => this._localGachaService.spendCurrency('gold', amount),
            omenSeed: () => services().session.omenSeed(),
            oracleTokens: () => services().session.itemCount(ITEM_ORACLE_TOKEN),
            isPedigreeProbed: (fatherId, motherId) => services().session.isPedigreeProbed(fatherId, motherId),
            probePedigree: (fatherId, motherId) => services().session.probePedigree(fatherId, motherId),
            isHiddenLineageProbed: (fatherId, motherId) => services().session.isHiddenLineageProbed(fatherId, motherId),
            probeHiddenLineage: (fatherId, motherId) => services().session.probeHiddenLineage(fatherId, motherId),
            isStatProbed: (generalId, stat) => services().session.isStatProbed(generalId, stat),
            probeStat: (generalId, stat) => services().session.probeStat(generalId, stat),
            tagName: (tag) => services().session.factorDictionary?.get(tag)?.displayName,
            recordBreeding: (record) => services().session.recordBreedingBirth(record),
            sageRemarks: (fatherId, motherId) => {
                const pool = services().breeding.previewFactorPool(fatherId, motherId);
                const unlocked = Object.keys(SAGES).filter((id) => services().session.isSageUnlocked(id));
                return buildSageRemarks(pool, unlocked, remarkRandomOf(`${fatherId}|${motherId}`));
            },
            text: breedText(),
        });
        this._bonding = bonding;

        this._bondingHost = await this._mountPreviewScreenHost('BondingSetupHost', 'bonding-setup-screen', [
            { buttonId: 'btnCloseBond', handler: () => { this._closeBondingSetup(); } },
            { buttonId: 'btnProposalOdds', handler: () => { this._openBondingProposal(); } },
            { buttonId: 'btnGoBeautyGacha', handler: () => { this._openGachaAtBeautyPool(); } },
            { buttonId: 'btnYuedanFilter', handler: () => { bonding.toggleYuedanFilter(); this._refreshBondingSetup(); } },
            { buttonId: 'btnRumorRoute', handler: () => { bonding.cycleRumorRoute(); this._refreshBondingSetup(); } },
            { buttonId: 'btnCompact', handler: () => { bonding.cycleCompact(); this._refreshBondingSetup(); } },
            { buttonId: 'btnPotential', handler: () => { bonding.togglePotential(); this._refreshBondingSetup(); } },
            { buttonId: 'btnPrevFather', handler: () => { bonding.cycleFather(-1); this._refreshBondingSetup(); } },
            { buttonId: 'btnNextFather', handler: () => { bonding.cycleFather(1); this._refreshBondingSetup(); } },
            { buttonId: 'btnPrevMother', handler: () => { bonding.cycleMother(-1); this._refreshBondingSetup(); toastPregnantMother(bonding); } },
            { buttonId: 'btnNextMother', handler: () => { bonding.cycleMother(1); this._refreshBondingSetup(); toastPregnantMother(bonding); } },
            { buttonId: 'btnConfirmBond', handler: () => { void this._onClickConfirmBond(); } },
            { buttonId: 'btnProbePedigree', handler: () => { void bonding.probePedigree().then(() => this._refreshBondingSetup()); } },
            { buttonId: 'btnProbeHidden', handler: () => { void bonding.probeHiddenLineage().then(() => this._refreshBondingSetup()); } },
            { buttonId: 'btnCycleProbeStat', handler: () => { bonding.cycleProbeStat(); this._refreshBondingSetup(); } },
            { buttonId: 'btnProbeFatherStat', handler: () => { void bonding.probeStat('father').then(() => this._refreshBondingSetup()); } },
            { buttonId: 'btnProbeMotherStat', handler: () => { void bonding.probeStat('mother').then(() => this._refreshBondingSetup()); } },
            {
                buttonId: 'btnOpenOracle',
                handler: () => {
                    const couple = bonding.fatherId && bonding.motherId
                        ? { fatherId: bonding.fatherId, motherId: bonding.motherId }
                        : null;
                    this._openSageOracle(bonding.fatherId, couple);
                },
            },
        ]);

        this._mountFindPersonButton(this._bondingHost.node, () => this._closeBondingSetup(), FIND_ABOVE_BOTTOM_ROW);

        // 父方在左、母方在右，各掛一棵 3 代祖先樹（版面節點 FatherTree / MotherTree）
        this._fatherTree = this._mountTreePanel(this._bondingHost.node, 'FatherTree');
        this._motherTree = this._mountTreePanel(this._bondingHost.node, 'MotherTree');

        const refresh = (): void => { this._refreshBondingSetup(); };
        const event = services().event;
        this._sessionEventUnsubscribers.push(
            event.on(GAME_SESSION_EVENTS.SeasonAdvanced, refresh),
            event.on(GAME_SESSION_EVENTS.Loaded, refresh),
            event.on(GAME_SESSION_EVENTS.RosterChanged, refresh),
        );
    }

    /**
     * 成人禮轉職畫面：以 UCUF JSON（job-change-screen）執行期組裝。
     * 名單、副職選項、資格都在 JobChangeController（純邏輯），這裡只綁按鈕、套 view。
     */
    private async _mountJobChange(): Promise<void> {
        const jobChange = new JobChangeController({
            roster: { getAll: () => services().session.roster },
            ordersOwned: () => services().session.itemCount(ITEM_JOB_CHANGE_ORDER),
            changeJob: (generalId, subClass) => services().session.changeJob(generalId, subClass),
            gems: () => this._localGachaService.getCurrencyAmount('gems'),
            // 示範遷移（PROG-2-9201）：扣靈玉改走共通 API 的 wallet.spend；餘額不足由權威端回 E301 且不扣
            buyOrder: async () => withSavesHeld(services().session, async () => {
                const paid = await services().api.cmd('wallet.spend', { currency: 'gems', amount: JOB_CHANGE_ORDER_OFFER.price, reason: 'JOB_CHANGE_ORDER' });
                if (!paid.ok) return false;
                await services().session.addItem(ITEM_JOB_CHANGE_ORDER, 1, 'SHOP');
                return true;
            }),
        });
        this._jobChange = jobChange;
        this._jobChangeHost = await this._mountPreviewScreenHost('JobChangeHost', 'job-change-screen', [
            { buttonId: 'btnCloseJob', handler: () => { this._closeJobChange(); } },
            { buttonId: 'btnBuyOrder', handler: () => { void tapGuard.runExclusive(() => this._onClickBuyJobOrder(jobChange)); } },
            { buttonId: 'btnPrevGeneral', handler: () => { jobChange.cycleGeneral(-1); this._refreshJobChange(); } },
            { buttonId: 'btnNextGeneral', handler: () => { jobChange.cycleGeneral(1); this._refreshJobChange(); } },
            { buttonId: 'btnSubWarrior', handler: () => { jobChange.selectSubClass('Warrior'); this._refreshJobChange(); } },
            { buttonId: 'btnSubScholar', handler: () => { jobChange.selectSubClass('Scholar'); this._refreshJobChange(); } },
            { buttonId: 'btnConfirmJob', handler: () => { void this._onClickConfirmJob(); } },
        ]);
        this._jobChangeHost.node.active = false;
    }

    /**
     * 大廳內政畫面：以 UCUF JSON（domestic-screen）執行期組裝。
     * 規則在 DomesticTasks / GameSession，內容在 DomesticMainModel，重畫在 DomesticScreenBinder，這裡只接線。
     */
    private async _mountDomestic(): Promise<void> {
        const gacha = this._localGachaService;
        // 手動按按鈕與換季自動做（自動治理）共用這一條入帳路徑（PROG-2-12384）
        const choose = (taskId: DomesticTaskId) => services().session.chooseDomesticTask(taskId, (amount) => { gacha.grantCurrency('gold', amount); });
        services().session.bindDomesticRunner(choose);
        const ux = await services().resource.loadJson<unknown>('data/domestic-ux', { tags: ['LobbyScene'] }).catch(() => null);
        const tuning = parseDomesticUx(ux);
        // Only the panel presents its gain; the automatic choice at season end keeps using `choose`
        let gained: RewardNotice | null = null;
        const chooseInPanel = async (taskId: DomesticTaskId) => {
            const result = await choose(taskId);
            gained = rewardNotice('domestic', domesticRewardAmounts(result.output?.resource, result.granted), [], 'yamen');
            return result;
        };
        const deps = domesticSessionDeps(services().session, { choose: chooseInPanel, tuning: () => tuning, t: (key, ...args) => services().i18n.t(key, ...args.map(String)) });
        const domestic = new DomesticPanelController(deps);
        const leave = (go: () => void) => () => { this._closeDomestic(); go(); };
        const host = this._domesticHost = await this._mountPreviewScreenHost('DomesticHost', 'domestic-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeDomestic(); } },
            { buttonId: 'btnFastForward', handler: () => { void this._onClickFastForward(); } },
            { buttonId: 'btnOpenRecruit', handler: leave(() => this._openRecruitHall()) },
            { buttonId: 'btnOpenRival', handler: leave(() => this._openRivalDiplomacy()) },
            { buttonId: 'btnOpenWarehouse', handler: leave(() => this._openWarehouse()) },
            { buttonId: 'btnOpenJournalHub', handler: leave(() => this._openJournalHub()) },
            { buttonId: 'btnOpenRedFace', handler: leave(() => this._openRedFaceOnDemand()) },
        ]);
        const toast = (message: string) => services().event.emit('SHOW_TOAST', { message, duration: 2.5 });
        const ui = this._domestic = new DomesticScreenBinder(new DomesticMainModel(deps, domestic), {
            toast,
            onDone: () => {
                const cue = domestic.takeOutcomeCue();
                if (cue) this._eventModals.domestic([cue]);
                // Queued after the outcome show; rewardNotice is null when nothing was credited
                void this._eventModals.reward(gained);
                gained = null;
                this._refreshLobbyHallTopbar();
            },
            onError: (error) => {
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 內政任務失敗', error);
                toast(playerErrorText(error, services().i18n.tr('ui.lobby.err.domestic_mission', '內政任務失敗')));
            },
            eventLine: () => deps.eventLine?.() ?? this._intelWarningLine(),
            journalPending: () => (deps.journalPending?.() ?? 0) > 0,
        });
        const attach = () => { if (host.binder) ui.attach(host.node, host.binder); };
        attach();
        const rebind = host.onOrientationRebuilt;
        host.onOrientationRebuilt = (...args) => { rebind?.(...args); attach(); this._refreshDomestic(); };
        host.rebuildWhileVisible = true;
        host.node.active = false;
    }

    /** 主城倉庫：新畫面（PROG-2-12446）；容量與擴容價規則在 WarehouseCapacity，大廳資料轉接在 LobbyStorageModel */
    private _openWarehouse(): void {
        this._storageUx().openWarehouse();
    }

    /**
     * 晨報與派遣板（JRN-06，PROG-2-1180）：晨報取今日晨報條目（已讀仍可回看），派遣列取暫定清單。
     * 點擊派遣列選將派遣未做；入口在內政頁。
     */
    private async _mountJournalHub(): Promise<void> {
        const lookupJournal: JournalTextLookup = (key, ...args) => services().i18n.t(key, ...args);
        this._journalHub = new JournalHubController({
            morningLines: () => services().session.morningReport.items.map((item) => journalSummaryText(lookupJournal, item)),
            dispatchRows: () => services().session.dispatchBoardRows(Date.now(), { preview: true, generalId: this._journalHub?.pickedGeneralId() }),
            dispatchGenerals: () => services().session.dispatchIdleGenerals(Date.now()),
            lookup: lookupJournal,
            offlineInteractionLines: () => services().session.queryJournal({ category: 'INTERACTION' })
                .slice(0, OFFLINE_INTERACTION_MAX_LINES).map((entry) => journalSummaryText(lookupJournal, entry)),
        });
        this._journalHubHost = await this._mountPreviewScreenHost('JournalHubHost', 'journal-hub-screen', [
            { buttonId: 'btnClose', handler: () => { if (this._journalHubHost) this._journalHubHost.node.active = false; } },
            { buttonId: 'btnOpenGeneralJournal', handler: () => { this._openFromJournalHub(() => this.openGeneralJournal(), this._generalJournalHost); } },
            { buttonId: 'btnOpenBattleReview', handler: () => { this._openFromJournalHub(() => this._openBattleReview(), this._battleReviewHost); } },
            { buttonId: 'btnOpenTournament', handler: () => { this._openFromJournalHub(() => this._openTournament(), this._tournamentHost); } },
            { buttonId: 'btnOpenWishAltar', handler: () => { this._openFromJournalHub(() => this._openWishAltar(), this._wishOffer.wishAltarHost); } },
            { buttonId: 'btnPrevDispatchGeneral', handler: () => { this._journalHub?.cyclePick(-1); this._openJournalHub(); } },
            { buttonId: 'btnNextDispatchGeneral', handler: () => { this._journalHub?.cyclePick(1); this._openJournalHub(); } },
            ...Array.from({ length: DISPATCH_MAX_ROWS }, (_, i) => ({ buttonId: `dispatchRow${i}`, handler: () => { this._onClickDispatchRow(i); } })),
        ]);
        this._journalHubHost.node.active = false;
    }

    /**
     * 從晨報派遣板開子面板：子面板卡片比晨報板矮，疊著會露出底下的標題，所以沿用內政頁開子面板的做法先收起父層，
     * 子面板關閉時再接回（PROG-2-9136）。子面板沒開成功時不動晨報板。
     */
    private _openFromJournalHub(open: () => void, child: UIScreenPreviewHost | null): void {
        open();
        const hub = this._journalHubHost;
        if (!hub || !child?.node.active) return;
        hub.node.active = false;
        this._journalHubReturn = true;
    }

    /** 關閉晨報板的子面板；若是從晨報板開的就回到晨報板（其他入口開的照舊只關自己） */
    private _closeJournalHubChild(child: UIScreenPreviewHost | null): void {
        if (child) child.node.active = false;
        if (!this._journalHubReturn) return;
        this._journalHubReturn = false;
        if (this._journalHubHost) this._journalHubHost.node.active = true;
    }

    /** 點派遣列：派出選將列指定的武將，未指定時自動挑最適合的（PROG-2-1181／1186），提示結果並刷新面板。 */
    private _onClickDispatchRow(index: number): void {
        const row = this._journalHub?.dispatchRows()[index];
        if (!row) return;
        const session = services().session;
        const result = session.dispatchJobById(row.id, Date.now(), this._journalHub?.pickedGeneralId());
        services().event.emit('SHOW_TOAST', { message: dispatchClickMessage(result), duration: 2 });
        if (result.ok) void session.save().catch(() => undefined);
        this._openJournalHub();
    }

    /**
     * 武將日誌回看抽屜（doc_spec_0015 範圍 #6，PROG-2-1183）：名冊武將可上一位／下一位切換。
     * 入口：晨報派遣板，以及人物頁 Overview 的「武將日誌」按鈕（PROG-2-1723）。
     */
    private async _mountGeneralJournal(): Promise<void> {
        const journal = new GeneralJournalController({
            generals: () => services().session.roster.map((g) => ({ id: g.id, name: g.name })),
            entries: (generalId) => services().session.queryJournal({ generalUid: generalId }),
            lookup: (key, ...args) => services().i18n.t(key, ...args),
        });
        this._generalJournal = journal;
        this._generalJournalHost = await this._mountPreviewScreenHost('GeneralJournalHost', 'general-journal-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeJournalHubChild(this._generalJournalHost); } },
            { buttonId: 'btnPrevGeneral', handler: () => { journal.prev(); this._refreshGeneralJournal(); } },
            { buttonId: 'btnNextGeneral', handler: () => { journal.next(); this._refreshGeneralJournal(); } },
        ]);
        this._generalJournalHost.node.active = false;
    }

    /** 打開武將日誌；指定武將時切到該武將，否則沿用上次選擇 */
    public openGeneralJournal(generalId?: string): void {
        const host = this._generalJournalHost;
        if (!host || !this._generalJournal) {
            this._showNotOpenYet();
            return;
        }
        if (generalId) this._generalJournal.select(generalId);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshGeneralJournal();
    }

    /** 戰報：離線戰鬥快照回看（doc_spec_0015 §F-4，PROG-2-1187），入口在晨報派遣板 */
    private async _mountBattleReview(): Promise<void> {
        const review = new BattleReviewController({
            snapshots: () => services().session.offlineBattleSnapshots,
            journal: () => services().session.queryJournal({ category: 'BATTLE' }),
            lookup: (key, ...args) => services().i18n.t(key, ...args),
        });
        this._battleReview = review;
        this._battleReviewHost = await this._mountPreviewScreenHost('BattleReviewHost', 'battle-review-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeJournalHubChild(this._battleReviewHost); } },
            { buttonId: 'btnPrevPage', handler: () => { review.prevPage(); this._refreshBattleReview(); } },
            { buttonId: 'btnNextPage', handler: () => { review.nextPage(); this._refreshBattleReview(); } },
        ]);
        this._battleReviewHost.node.active = false;
    }

    /** 名將挑戰賽彈窗（doc_spec_0007，PROG-2-1191）：入口暫放晨報派遣板；額外參戰扣錢包黃金，賽季獎勵入錢包黃金（PROG-2-1194）；成功後存檔 */
    private async _mountTournament(): Promise<void> {
        const gacha = this._localGachaService;
        const tournament = new TournamentPanelController({
            now: () => Date.now(),
            status: (nowMs) => services().session.tournamentStatus(nowMs),
            register: (nowMs) => services().session.registerTournament(nowMs),
            play: (nowMs) => services().session.playTournament(nowMs, (cost) => gacha.spendCurrency('gold', cost)),
            generalName: (id) => this._generals.find((g) => g.id === id)?.name,
            pendingRewards: (nowMs) => services().session.pendingTournamentRewards(nowMs),
            tallies: () => Object.values(services().session.tallyCards),
            claimRewards: (nowMs) => {
                let claimed = 0;
                const rewards = services().session.claimTournamentRewards(nowMs, (gold) => { gacha.grantCurrency('gold', gold); claimed += gold; });
                // The panel saves right after this returns; the screen only presents the gold
                void this._eventModals.reward(rewardNotice('tournament', { gold: claimed }));
                return rewards;
            },
            playMonthly: (nowMs) => services().session.playMonthlyScenario(nowMs),
            monthlyHistory: () => services().session.monthlyScenarioHistory,
            tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
            generalAptitude: (id) => services().session.roster.find((g) => g.id === id)?.troopAptitude,
        });
        this._tournament = tournament;
        const afterAction = (ok: boolean): void => {
            if (ok) void services().session.save().catch(() => undefined);
            this._refreshTournament();
        };
        this._tournamentHost = await this._mountPreviewScreenHost('TournamentHost', 'tournament-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeJournalHubChild(this._tournamentHost); } },
            { buttonId: 'btnRegister', handler: () => { afterAction(tournament.register()); } },
            { buttonId: 'btnPlay', handler: () => { afterAction(tournament.play()); } },
            { buttonId: 'btnPrepare', handler: () => { this._tournamentGoPrepare(); } },
            { buttonId: 'btnClaim', handler: () => { afterAction(tournament.claim()); } },
            { buttonId: 'btnMonthly', handler: () => { afterAction(tournament.playMonthly()); } },
        ]);
        this._tournamentHost.node.active = false;
    }

    /**
     * 監看所有會蓋住大廳的面板（名單在 FullscreenPageGate）：顯示狀態一變，下一幀同步大廳浮層與報表讓位（同幀切換不閃）。
     * 掛在子節點加入事件上，不論面板由誰、何時掛上都會監看到，不必每個掛載點各寫一次（PROG-2-12383）。
     */
    private _watchLobbyPanels(): void {
        for (const child of this.node.children) this._watchLobbyPanel(child);
        this.node.on(Node.EventType.CHILD_ADDED, this._watchLobbyPanel, this);
    }

    private _watchLobbyPanel(child: Node): void {
        if (!isLobbyPanelNode(child.name) || this._watchedPanelNodes.has(child)) return;
        this._watchedPanelNodes.add(child);
        child.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, this._scheduleFullscreenSync, this);
    }

    /** 停放重用的面板節點會活過場景切換，離開時要解除，避免叫到已銷毀的大廳 */
    private _unwatchLobbyPanels(): void {
        if (this.node?.isValid) this.node.off(Node.EventType.CHILD_ADDED, this._watchLobbyPanel, this);
        for (const node of this._watchedPanelNodes) {
            if (node.isValid) node.off(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, this._scheduleFullscreenSync, this);
        }
        this._watchedPanelNodes.clear();
        this._coverWatchedHall = null;
    }

    private _scheduleFullscreenSync(): void {
        if (!this.isValid || !this.node?.isValid) return;
        this.unschedule(this._syncFullscreenPages);
        this.scheduleOnce(this._syncFullscreenPages, 0);
    }

    private readonly _syncFullscreenPages = (): void => {
        if (!this.node?.isValid) return;
        this._syncSubpage();
        if (isLobbySubpageOpen(this.node.children)) {
            // 全畫面頁開著：首年目標面板與榮譽牆收起，日報顯示中就延後到回大廳再開
            this._suppressLobbyOverlays(true);
            if (this._coreUx?.openDailyNode()) {
                this._coreUx.hideDaily();
                this._dailyReportDeferred = true;
            }
            return;
        }
        this._suppressLobbyOverlays(false);
        // 回大廳（或只開著一般彈窗）：首年目標卡與今天三件事小卡由各自的刷新決定顯示與否；延後的日報與季報依序補開
        void this._settleYear1Goals();
        this._refreshTodayThree();
        if (this._dailyReportDeferred) {
            this._dailyReportDeferred = false;
            if (isReturnFromBattle()) this._quietDailyReport(); // 戰後靜默閘：日報收進信箱
            else this._openDailyReportIfPending();
        }
    };

    /** 子頁開著：大廳殿內整個透明（底欄、引導一起藏，節點不停用），培育與學府連提示一起收著 */
    private _lobbyNewsHeld = false;

    private _holdLobbyNews(on: boolean): void {
        if (on === this._lobbyNewsHeld) return;
        this._lobbyNewsHeld = on;
        services().event.emit('TOAST_HOLD_LOBBY', { on });
    }

    private _syncSubpage(children: readonly Node[] = this._overlayChildren()): void {
        const open = isLobbySubpageOpen(children);
        // 大廳整層藏起：大廳本體與城池底欄（舊紅底五格）都要透明，否則子頁開著時底欄會從子頁底下透出（PROG-2-12785 培育院）
        for (const node of [this.node.getChildByName('LobbyHallHost'), this._cityHubHost?.node ?? this.node.getChildByName('CityHubHost')]) {
            const veil = node?.getComponent(UIOpacity) ?? (open ? node?.addComponent(UIOpacity) : null);
            if (veil) veil.opacity = open ? 0 : 255;
        }
        // 子頁開著時出去逛逛鈕也收起，不然它會從整頁底下透出來
        streetEntryGate.set('lobby-subpage', open);
        this._syncCoveredHosts(open);
        this._holdLobbyNews(holdsLobbyPopups(children));
        // 名帖被彈窗上限擠掉的：開過整頁、回到大廳時補（一般彈窗開關不算，免得繞過上限）
        if (open) this._amiDeferred.leftHall();
        else if (this._amiDeferred.takeOnReturn()) this._showAmiTenLettersNow();
        this._holdBanners('subpage', holdsLobbyToasts(children));
    }

    /** 收起／還原大廳浮層（首年目標面板、榮譽牆全頁與入口）。首年面板還原交給 _settleYear1Goals 依進度決定 */
    private _suppressLobbyOverlays(hide: boolean): void {
        if (hide) {
            for (const name of LOBBY_OVERLAY_NODE_NAMES) {
                const node = this.node.getChildByName(name);
                if (node?.active) { node.active = false; this._suppressedOverlayNames.add(name); }
            }
            return;
        }
        for (const name of this._suppressedOverlayNames) {
            if (name !== 'Year1GoalsHost' && name !== 'TodayThreeHost') {
                const overlay = this.node.getChildByName(name);
                if (overlay) overlay.active = true;
            }
        }
        this._suppressedOverlayNames.clear();
    }

    /** 諸侯來訪互動（PROG-2-11255）：掛載宿主並綁定台詞、玩家資源與諸侯邦交寫回；面板維持隱藏，季報來了才顯示 */
    private _mountLordInteraction(): void {
        const hostNode = this.node.getChildByName('LordInteractionHost') ?? new Node('LordInteractionHost');
        if (!hostNode.parent) hostNode.parent = this.node;
        hostNode.active = false;
        const host = hostNode.getComponent(LordInteractionHost) ?? hostNode.addComponent(LordInteractionHost);
        this._lordInteractionHost = host;
        const gacha = this._localGachaService;
        host.bind({
            lines: new LordLineService({ loader: createResourcesLifeSkillLineLoader(), locale: () => services().i18n.currentLocale }),
            table: { player: { gold: gacha.getCurrencyAmount('gold'), food: services().session.military.food } },
            nameOf: (id) => nationDef(id)?.name ?? id,
            profileOf: (nationId) => lordProfileOf(nationId, nationDef(nationId)?.name ?? nationId),
            t: (key) => services().i18n.tr(key, lordTextFallback(key, services().i18n.currentLocale)),
            applyPlayerDelta: (delta) => applyPlayerDeltaHeld(delta, {
                goldOwned: () => gacha.getCurrencyAmount('gold'),
                grantGold: (amount) => services().api.cmd('wallet.earn', { currency: 'gold', amount, reason: 'WORLD_LORD_INTERACTION' }),
                spendGold: (amount) => services().api.cmd('wallet.spend', { currency: 'gold', amount, reason: 'WORLD_LORD_INTERACTION' }),
                adjustFood: (delta) => { services().session.adjustFood(delta); },
                ...lordExtraWrites(lordFixMode(), services().session),
            }, () => services().session.holdActionSaves()),
            fix: { mode: lordFixMode(), tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args) },
            applyNationDelta: (factionId, stat, delta) => {
                const session = services().session;
                const write = lordFixMode() === 'write' ? applyNationEffectToWorld : applyNationDeltaToWorld;
                const next = write(session.rivals, factionId, stat, delta);
                if (next !== session.rivals) void session.setRivals(next);
            },
            bestAllyOf: (excludeNationId) => {
                let best: { id: string; relation: number } | null = null;
                for (const nation of services().session.rivals.nations) {
                    if (nation.id === excludeNationId) continue;
                    if (!best || nation.relation > best.relation) best = { id: nation.id, relation: nation.relation };
                }
                return best?.id ?? null;
            },
            pendingStore: () => lordVisitStoreOf(services().session.clanUuid),
            // PROG-2-11844：季報開著、或新手首年期間，來訪面板不顯示（避免疊在小報／季報上擋住關閉鈕）
            isManagedPopupOpen: () => services().ui.isOpen(UIID.SeasonReport),
            isFirstYearTutorial: () => isLobbyFirstYearTutorial(services().session),
        });
    }

    /** 諸侯來訪被別的窗擋下：這一步先記著，之後由 _retryLordVisit 補開 */
    private _showLordVisit(): Promise<void> {
        const host = this._lordInteractionHost;
        if (!host) return Promise.resolve();
        // 被別的窗擋下（或面板自己讓位給季節事件、季報）時報告還在，之後由 _retryLordVisit 補開
        if (this._windows.blocked('lord')) return Promise.resolve();
        if (host.hasPending()) lobbyPopupBudget.force('lordVisit');
        return host.showPending();
    }

    private _retryLordVisit(): void {
        // 看存放處而不是記旗標：大廳重建（轉向、戰場回來）後沒抉擇的來訪一樣補得開
        if (!this._lordInteractionHost?.hasPending() || this._advancingSeason || this._seasonPopupQueue !== null) return;
        if (isHallIdle(this._activeCanvasHostNames())) void this._showLordVisit();
    }

    /** ?idleHints=1（僅預覽版）：大廳閒著時提示一次很久沒用的功能 */
    private _offerIdleHint(): void {
        const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
        if (!idleHintEnabled(PREVIEW, search) || !this._isHallSafeToReload()) return;
        if (this._advancingSeason || this._seasonFlowPending || this._seasonPopupQueue !== null || !this._eventModals.isIdle()) return;
        const session = services().session;
        if (session.pendingSeasonEvent || this._lordInteractionHost?.hasPending()) return;
        offerIdleHint(session, this.node, {
            season: session.seasonsElapsed,
            inFirstYear: isLobbyFirstYearTutorial(session),
            lastUsed: { campaign: lastCampaignSeason(session.rivals.nations), domestic: session.domesticLog.lastSeason },
            unlocked: (f) => !lobbyActionLock(f === 'campaign' ? 'governorHall' : 'domestic', session.officerState.currentTier).locked,
            otherHint: otherHintActive(search, session.cityMorale),
        }, (f) => {
            if (f === 'campaign') this._rivalUx().openCampaign();
            else this._openDomestic();
        }, (key, ...args) => services().i18n.t(key, ...args));
    }

    /** ?keepsake=1（僅預覽版）：大廳的信物收藏入口（只讀） */
    private _mountKeepsakeEntry(hall: Node): void {
        if (!keepsakeShelfEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search)) return;
        mountKeepsakeEntry(hall, this.node, () => keepsakeFactsOf(services().session), (key, ...args) => services().i18n.t(key, ...args), liveKeepsakeStore());
    }

    /** 開場商品：有別的窗開著就排隊 */
    private _openOpeningOffer(): void {
        const popup = this._wishOffer?.openingOfferPopup;
        if (!popup?.host || this._windows.hold('offer', () => this._openOpeningOffer())) return;
        if (popup.tryOpen()) this._bringNodeToFront(popup.host.node);
    }

    /** 在載入遮罩完全收起後視新舊玩家與開場狀態開啟待讀日報（Issue #2159） */
    private _openDailyReportIfPending(): void {
        // 新玩家／開場進行中不開日報（issue #2099 第 10 項）：首日日報只是「首次生成」，疊在開場與載入上反而擋路
        const report = this._isNewPlayer || this._isOpeningInProgress() ? null : this._dailyReport;
        // 學府修業等全畫面頁開著：日報延後，關閉全畫面頁回大廳後再開（FullscreenPageGate）
        if (report && isFullscreenPageOpen(this.node.children)) {
            this._dailyReportDeferred = true;
            return;
        }
        // 要操作的窗開著：日報排隊，關窗後由 _tickOverlayRules 補開
        if (report && this._windows.hold('daily', () => this._openDailyReportIfPending())) return;
        // 俘虜處置等決定型彈窗開著：日報不蓋上去，收進信箱（共用判斷在 LobbyPopupLayer.isDecisionPopupOpen，PROG-2-12442）
        // 第一年連跳有上限：輪不到就收進信箱
        if (report && !lobbyPopupBudget.take('daily')) { this._quietDailyReport(); return; }
        if (report && !this._coreUxWire().openDaily()) this._quietDailyReport();
    }

    /** 戰後靜默閘：有待讀日報就收進信箱（玩家點「去看看」才翻開），日報面板維持隱藏 */
    private _quietDailyReport(): void {
        this._coreUx?.hideDaily();
        if (!this._dailyReport || this._isNewPlayer || this._isOpeningInProgress()) return;
        const session = services().session;
        const d = new Date();
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        // 沒看完的日報每次戰後回大廳都還在：同一天只收一次信箱，玩家把紀要清掉後不再冒出來（只記在這次執行，不進存檔）
        if (quietDailyFiled === dateKey) return;
        quietDailyFiled = dateKey;
        if (session.fileSeasonDigest([buildDailyDigestNote(session.gameTime.totalSeasonsElapsed, dateKey)]) === 0) return;
        void session.save().catch(() => undefined);
        this._mindPanel?.refresh();
    }

    /** 復仇取回（RET-05）：扣掉缺糧紀錄、依擲出的百分比加回糧草，存檔後按鈕隱藏 */
    private _claimRevenge(): void {
        const session = services().session;
        if (!this._dailyReport) return;
        // 百分比取日報條目裡的值，與面板文字一致
        const pct = session.dailyNews.news.find((item) => item.type === 'REVENGE' && item.pct !== undefined)?.pct ?? 0;
        const recovered = session.claimRevengeRecovery(pct);
        this._dailyReport = this._dailyReport.withoutRevenge();
        void session.save().catch(() => undefined);
        this._showToast(recovered > 0 ? services().i18n.tr('ui.lobby.toast.revenge_recovered', '復仇取回糧草 {0}', String(recovered)) : services().i18n.tr('ui.lobby.toast.nothing_to_recover', '沒有可取回的糧草'));
    }

    /** 大廳許願祭壇（doc_spec_0002 §E-7，PROG-2-1199）：入口暫放晨報派遣板；許願／加速／領取成功後存檔 */
    private async _mountWishAltar(): Promise<void> {
        await this._wishOffer.mountWishAltar();
    }

    private _openWishAltar(): void {
        if (!this._wishOffer.wishAltarHost) { this._showNotOpenYet(); return; }
        this._wishOffer.openWishAltar();
    }

    private _refreshWishAltar(): void {
        this._wishOffer.refreshWishAltar();
    }


    private _openTournament(): void {
        const host = this._tournamentHost;
        if (!host || !this._tournament) {
            this._showNotOpenYet();
            return;
        }
        this._tournament.reset();
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshTournament();
    }

    /** 名將挑戰賽卡培育期「去培育」：關掉彈窗，直接開培育院（培育分類沒有子選單，點了就是這頁）（PROG-2-10096） */
    private _tournamentGoPrepare(): void {
        if (this._tournamentHost) this._tournamentHost.node.active = false;
        const venue = services().session.tournamentStatus(Date.now()).venue;
        this._nurturePrepCodes = buildTournamentPrepHints(venue, TOURNAMENT_PREP_TABLE).troops.map((p) => p.id);
        this._runCityHubAction('nurture');
        this._nurturePrepCodes = null;
    }

    private _refreshTournament(): void {
        const binder = this._tournamentHost?.binder;
        if (!binder || !this._tournament) {
            return;
        }
        applyFlowView(binder, this._tournament.getFlowView());
    }

    private _openBattleReview(): void {
        const host = this._battleReviewHost;
        if (!host || !this._battleReview) {
            this._showNotOpenYet();
            return;
        }
        this._battleReview.reset();
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshBattleReview();
    }

    private _refreshBattleReview(): void {
        const binder = this._battleReviewHost?.binder;
        if (!binder || !this._battleReview) {
            return;
        }
        applyFlowView(binder, this._battleReview.getFlowView());
    }

    private _refreshGeneralJournal(): void {
        const binder = this._generalJournalHost?.binder;
        if (!binder || !this._generalJournal) {
            return;
        }
        applyFlowView(binder, this._generalJournal.getFlowView());
    }

    private _openJournalHub(): void {
        const host = this._journalHubHost;
        if (!host || !this._journalHub) {
            this._showNotOpenYet();
            return;
        }
        // 遊戲中到期的派遣也在開板時結算發獎（PROG-2-1182）
        const session = services().session;
        // 打開即熄紅點（PROG-2-2203）；本季季報還沒看過時一併疊在上層打開
        session.markJournalHubSeen();
        const done = session.settleDispatchJobs(Date.now(), (amount) => { this._localGachaService.grantCurrency('gold', amount); });
        if (done.length > 0) {
            const roster = session.roster;
            const message = dispatchSettleToast(done, (id) => roster.find((g) => g.id === id)?.name ?? id);
            services().event.emit('SHOW_TOAST', { message, duration: 2, lobby: true });
            void session.save().catch(() => undefined);
        }
        this._journalHubReturn = false;
        host.node.active = true;
        this._bringNodeToFront(host.node);
        if (host.binder) {
            applyFlowView(host.binder, this._journalHub.getFlowView());
        }
        const chronicle = this._seasonChroniclePopup;
        if (session.seasonChronicleUnread) chronicle?.open();
    }

    /**
     * 新手 3 段式引導：首次進大廳且未看完時顯示（PROG-2-0229）。
     * 進度存在 GameSession，每段確認後自動存檔。開場流程本身不在這裡（OPEN-01）。
     */
    private _getOpeningPanels(): LobbyOpeningPanels {
        if (!this._openingPanels) {
            this._openingPanels = new LobbyOpeningPanels({
                session: () => services().session,
                generals: () => this._generals,
                // 讀檔接回未播完的開場也算：信件與教學要等開場走到該幕才出現，不疊在開場上（PROG-2-1635）
                isNewPlayer: () => this._isNewPlayer || this._isOpeningInProgress(),
                lobbyReady: () => this._openingUiReady,
                loadGachaConfig: async () => await this._loadDataJson<GachaConfig[]>('data/gacha-config') ?? [],
                mountHost: async (name, screen, bindings) => {
                    const host = await this._mountPreviewScreenHost(name, screen, bindings, false);
                    // 宿命轉蛋是選核心主將前的強制步驟：遮罩下的大廳按鈕不能點
                    if (screen === 'destiny-opening-screen') host.node.addComponent(BlockInputEvents);
                    this._rebuildOpeningHost(host, () => {
                        if (screen === 'onboarding-tutorial-screen') this._openingPanels?.refreshOnboarding();
                    });
                    return host;
                },
                bringToFront: node => this._bringNodeToFront(node),
                refreshSeasonHud: () => this._refreshSeasonHud(),
                canNotifyBeauty: () => canShowSeasonChronicle({
                    openingUiReady: this._openingUiReady,
                    openingInProgress: this._isOpeningInProgress(),
                    onboarding: services().session.onboarding,
                    openingLetter: services().session.openingLetter,
                }),
                notifyBeauty: name => services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.beauty_arrived', '紅顏 {0} 前來相會，已加入名冊，可到「武將 → 結緣」配對', name), duration: 4, level: 'important', lobby: true }),
                notifyStarterYouth: name => services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.opening.starter_academy_hint', '少年名將「{0}」前來投靠！現在就能入學府，結業後才能出戰。', name), duration: 6, lobby: true }),
                pickStarterYouth: options => this._pickStarterYouth(options),
                advanceOpening: event => { this._advanceOpening(event); },
                rollDestinyRound: () => this._rollDestinyRound(),
                presentDestinyPool: (view, actions) => this._presentDestinyPool(view, actions),
                askDestinyRollRetry: retried => this._askDestinyRollRetry(retried),
                askOpeningRetry: () => this._askOpeningRetry(),
                closeDestinyPool: () => { this._hideDestinyPrelude(); if (this._destinyPoolHost) this._destinyPoolHost.node.active = false; },
                onOverlayChanged: () => { this._refreshPopupAvailability(); },
                onOnboardingRefreshed: () => { this._sortieHint?.refresh(); },
                openingLetterText: () => (services().session.isCivilianYear()
                    ? { title: services().i18n.t('copy.letter.opening.title'), body: firstYearOpeningLetterBody(services().i18n.t('copy.letter.opening.body'), services().i18n.tr('copy.letter.opening.ending_first_year', '六位少年已經在門口吵著誰先報到。準備好了，就按下：推開大門。')), button: services().i18n.tr('copy.letter.opening.button_first_year', '推開大門') }
                    : { title: services().i18n.t('copy.letter.opening.title'), body: openingLetterBodyWithFunLine(services().i18n.t('copy.letter.opening.body'), services().session.magistrateUid ?? ''), button: services().i18n.t('copy.letter.opening.button') }),
                // 整頁彈窗直接掛在大廳節點，轉向由彈窗自己重排
                openingLetterPage: (text, onClose) => mountOpeningLetterPage(this.node, { ...text, button: text.button || services().i18n.t('ui.close') }, onClose),
                warn: (message, error) => UCUFLogger.warn(LogCategory.DATA, message, error),
                // 幕府大堂開著時城市畫面被整個蓋住：改框大堂上的同功能入口（PROG-2-2226）
                focusTutorial: (host) => {
                    const binder = host.node.getComponent(UIScreenPreviewHost)?.binder;
                    if (binder) dressOnboardingCard(binder);
                    this._focusTutorialTarget();
                    // 轉向後大堂比引導框晚重建，當下量不到目標：稍後再對兩次
                    for (const delay of [0.5, 1.5]) this.scheduleOnce(() => this._focusTutorialTarget(), delay);
                },
            });
        }
        return this._openingPanels;
    }

    /** 依目前引導步驟把框與箭頭套到眼前的入口上 */
    private _focusTutorialTarget(): void {
        const host = this._openingPanels?.onboardingHost;
        if (!host?.node.isValid || !host.node.active) return;
        // 第一年新流程的卡指向「出去逛逛」
        if (services().session.isReworkSave()) {
            const street = this.node.getChildByName(STREET_ENTRY_NODE);
            const binder = host.node.getComponent(UIScreenPreviewHost)?.binder ?? null;
            placeTutorialTarget(binder, street ? [street] : []);
            moveOnboardingCardClear(binder);
            return;
        }
        // 教學只出一張卡，框指同一段的入口（一般模式＝出征）
        const actionId = onboardingActionIdAt(onboardingCardStep(services().session.isReworkSave()));
        const hall = this._lobbyHallHost?.node ?? null;
        const targets = actionId ? resolveTutorialTargets(actionId, {
            hallRoot: hall?.isValid && hall.activeInHierarchy ? hall : null,
            cityTarget: name => this._cityHubHost?.binder?.getNode(name) ?? null,
        }) : [];
        const binder = host.node.getComponent(UIScreenPreviewHost)?.binder ?? null;
        placeTutorialTarget(binder, targets);
        moveOnboardingCardClear(binder);
    }

    /**
     * Opening pages rebuild in place on rotation (the scene reload is deferred until the opening ends).
     * Hidden ones rebuild too: they are mounted up front and shown in a later step.
     */
    private _rebuildOpeningHost(host: UIScreenPreviewHost, redraw: () => void): void {
        host.rebuildWhileHidden = true;
        rebuildOnRotate(host, () => { redraw(); this._keepOpeningOnTop(); });
    }

    /** 宿命池結果畫面的宿主（重轉時沿用） */
    private _destinyPoolHost: UIScreenPreviewHost | null = null;

    /**
     * 宿命池（PROG-2-2243）：轉蛋系統的一池，用十連結果畫面顯示本輪，另開宿主蓋在開場上；
     * 重轉／確定由 LobbyOpeningPanels 接回 DestinyOpeningController。
     */
    private async _presentDestinyPool(view: DestinyPoolView, actions: { reroll: () => void; confirm: () => void }): Promise<Node | null> {
        const results = buildDestinyOpeningResults(view.rolledIds, this._generals);
        if (results.length === 0) return null;
        const host = await this._ensureDestinyPoolHost();
        if (!host.node.getComponent(BlockInputEvents)) host.node.addComponent(BlockInputEvents);
        await this._getGachaFlowCoordinator().presentDestinyPool(host, results, {
            heroId: view.coreId, quote: view.quote, message: view.message, resets: view.resets,
            onReroll: actions.reroll, onConfirm: actions.confirm,
        });
        host.node.active = true;
        this._hideDestinyPrelude();
        return host.node;
    }

    /** 宿命池結果畫面宿主：名將亮相時就先預載，揭曉時不必再等下載與建構；只建一次（失敗時清掉重來）。 */
    private _destinyPoolHostLoad: Promise<UIScreenPreviewHost> | null = null;

    private _ensureDestinyPoolHost(): Promise<UIScreenPreviewHost> {
        this._destinyPoolHostLoad ??= (this._destinyPoolHost
            ? Promise.resolve(this._destinyPoolHost)
            : this._mountPreviewScreenHost('DestinyPoolHost', GACHA_PULL_RESULT_SCREEN_ID, [], false))
            .then(host => {
                if (this._openingFlow && !this._isOpeningInProgress()) { host.node.destroy(); return host; }
                this._destinyPoolHost = host;
                rebuildOnRotate(host, () => { void this._openingPanels?.redrawDestiny().then(() => this._keepOpeningOnTop()); });
                return host;
            })
            .catch(error => { this._destinyPoolHostLoad = null; throw error; });
        return this._destinyPoolHostLoad;
    }

    /** 少年名將三選一畫面的宿主與目前選項（PROG-2-9194） */
    private _youthPickHost: UIScreenPreviewHost | null = null;
    private _youthPickOptions: readonly StarterYouthOption[] = [];
    private _youthPickResolve: ((id: string) => void) | null = null;

    /** 宿命池按確定後、開新局前：三位 14 歲少年名將挑一位（重用開場信件同款面板版型）。 */
    private async _pickStarterYouth(options: readonly StarterYouthOption[]): Promise<string> {
        this._youthPickOptions = options;
        let host = this._youthPickHost;
        if (!host) {
            const mounted = await this._mountPreviewScreenHost(
                'YouthPickHost', 'youth-pick-screen',
                [0, 1, 2, 3, 4].map(i => ({ buttonId: `btnYouthPick${i}`, handler: () => { this._resolveYouthPick(i); } })),
                false,
            );
            this._rebuildOpeningHost(mounted, () => { this._renderYouthPick(mounted); });
            host = this._youthPickHost = mounted;
        }
        this._renderYouthPick(host);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        return await new Promise<string>(resolve => { this._youthPickResolve = resolve; });
    }

    private _renderYouthPick(host: UIScreenPreviewHost): void {
        const options = this._youthPickOptions;
        const i18n = services().i18n;
        const texts: Record<string, string> = {
            youthPickTitle: i18n.t('ui.opening.youth_pick.title'),
            youthPickSubtitle: `${i18n.t('ui.opening.youth_pick.lead')}${i18n.t('ui.opening.youth_pick.subtitle')}`,
        };
        [0, 1, 2, 3, 4].forEach(i => {
            const option = options[i];
            // 名單可由 JSON 換人：有寫趣味介紹就用，沒有就顯示「姓名＋稱號」
            const blurbKey = option ? `ui.opening.youth_pick.card.${option.id}` : '';
            const blurb = option ? i18n.t(blurbKey) : '';
            const intro = option && blurb !== blurbKey ? blurb : option ? `${option.name} ${option.title}` : '';
            // 第二行改由少年自己說一句（自稱依性別、性格、14 歲代入），頭像掛在這一列左側（PROG-2-10129）
            const line = option ? popupSpeakerLineForGeneral('youth-pick', option.id, popupVoiceOf(this._generals.find(g => g.id === option.id), { age: getStarterYouthConfig().age }), key => i18n.t(key)) : '';
            texts[`youthPickLabel${i}`] = option ? `【${i18n.t(`ui.opening.youth_pick.career.${option.career}`)}】${intro}${line ? `
「${line}」` : ''}` : '';
            const button = host.binder?.getNode(`btnYouthPick${i}`);
            if (button) {
                button.active = !!option;
                if (option) showPopupSpeaker(button, `${YOUTH_ROW_SPEAKER_SLOT}${i}`, { generalId: option.id, line: '' }, YOUTH_ROW_SPEAKER_PLACEMENT);
            }
        });
        host.binder?.setTexts(texts);
    }

    private _resolveYouthPick(index: number): void {
        const option = this._youthPickOptions[index];
        const resolve = this._youthPickResolve;
        if (!option || !resolve) return;
        this._youthPickResolve = null;
        if (this._youthPickHost) this._youthPickHost.node.active = false;
        resolve(option.id);
    }

    private async _mountOnboardingTutorial(): Promise<void> {
        const panels = this._getOpeningPanels();
        await panels.mountOnboarding();
        // The tutorial is the first thing a new player sees: rebuild it in place on a rotation, then re-apply the
        // step from the session state (refreshOnboarding), so the step is not reset and no step is skipped
        // Chained behind the mount's own handler: that one binds the new "next" button after the rebuild
        rebuildOnRotate(panels.onboardingHost?.node.getComponent(UIScreenPreviewHost), () => { this._getOpeningPanels().refreshOnboarding(); });
    }

    private async _mountOpeningLetter(): Promise<void> {
        await this._getOpeningPanels().mountOpeningLetter();
    }

    /**
     * 大廳任務牆（HALL-03）與武將點位（HALL-07）：以 UCUF JSON（hall-board-screen）執行期組裝。
     * 任務資料載入或驗證失敗時不掛載，HUD 入口保留但開不起來（會在 log 留下原因）。
     */
    private async _mountHallBoard(): Promise<void> {
        await this._loadOfficerTiers();
        await this._loadSandtableTerritories();
        await this._loadSageProgress();
        const hub = await this._loadLobbyHub();
        if (!hub) {
            return;
        }
        this._lobbyHub = hub;
        this._applyHallThemeFrame(resolveHallTheme(hub.Current_Theme, HALL_EMPTY_THEME_CATALOG));
        // 真實任務：模板與數值表綁進 GameSession（新局在此產生），牆與詳情都讀 GameSession 的任務（PROG-2-9130）
        await this._bindHallMissions();
        this._hallBoard = new HallBoardPanelController({
            hub: () => this._hallMissionHub(hub),
            statusText: (taskId) => this._hallRowStatus(taskId),
            player: () => hallPlayerOf(services().session.officerUnlocks, services().session.intel),
            assignments: () => services().session.hallAssignments,
            leadGeneralId: () => services().session.leadGeneralId,
            assign: (taskId, generalId) => this._dispatchHallTask(taskId, generalId),
            refreshSpots: () => services().session.refreshHallSpots(Date.now() / 1000, Math.random),
            displayName: (generalId) => services().session.roster.find((g) => g.id === generalId)?.name ?? generalId,
        });
        // 任務資料是大廳出現後才補掛載的：牆面要在這裡補套真實任務，否則一直顯示設計稿文字（PROG-2-9123）
        this._refreshLobbyHallMissions();
    }

    /** 天下征鋒彈窗（PROG-2-2101）：入口在任務牆；戰後回大廳時順便發放待領獎勵 */
    private async _mountExtremeTask(): Promise<void> {
        this._extremeTaskHost = await this._mountPreviewScreenHost('ExtremeTaskHost', 'extreme-task-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeExtremeTask(); } },
            { buttonId: 'btnChallenge', handler: () => { void tapGuard.runExclusive(() => this._onClickExtremeChallenge()); } },
        ]);
        this._extremeTaskHost.node.active = false;
        await this._claimExtremeRewards();
    }

    /** 從任務牆開啟時，關閉後要回到任務牆 */
    private _extremeReturnsToHall = false;

    private _closeExtremeTask(): void {
        if (this._extremeTaskHost) this._extremeTaskHost.node.active = false;
        if (this._extremeReturnsToHall) this._openHallBoard();
        this._extremeReturnsToHall = false;
    }

    private _openExtremeTask(): void {
        const host = this._extremeTaskHost;
        if (!host) { this._showNotOpenYet(); return; }
        this._extremeReturnsToHall = this._missionScreens.boardOpen;
        this._missionScreens.closeBoard();
        this._extremeTaskMessage = '';
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshExtremeTask();
    }

    private _extremeEncounterOf(stageId: string): EncounterConfig | undefined {
        return this._extremeEncounters.find((e) => e.id === stageId);
    }

    private _refreshExtremeTask(): void {
        const binder = this._extremeTaskHost?.binder;
        if (!binder) return;
        const status = services().session.extremeTaskStatus(Date.now());
        const enemyId = this._extremeEncounterOf(status.stageId)?.enemyGeneralId;
        const bossName = this._generals.find((g) => g.id === enemyId)?.name ?? enemyId ?? services().i18n.tr('ui.lobby.state.not_open', '尚未開放');
        applyFlowView(binder, extremeTaskFlowView({ freeLeft: status.freeLeft, orders: status.orders, bossName }, this._extremeTaskMessage));
    }

    private async _claimExtremeRewards(): Promise<void> {
        const gacha = this._localGachaService;
        const drops = await services().session.claimExtremeTaskRewards((amount) => { gacha.grantCurrency('gold', amount); });
        if (drops.length > 0) services().event.emit('SHOW_TOAST', { message: extremeRewardToast(drops), duration: 3 });
    }

    private async _onClickExtremeChallenge(): Promise<void> {
        if (await this._yieldToUnfinishedBattle()) return;
        const session = services().session;
        const encounter = this._extremeEncounterOf(session.extremeTaskStatus(Date.now()).stageId);
        if (!encounter) {
            this._extremeTaskMessage = services().i18n.tr('ui.lobby.extreme.boss_load_failed', '本週的 BOSS 關卡資料讀取失敗');
            this._refreshExtremeTask();
            return;
        }
        // 先擋再計次
        if (this._blockReworkSortie(encounter)) return;
        const started = await session.startExtremeTask(Date.now());
        if (!started.ok) {
            this._extremeTaskMessage = services().i18n.tr('ui.lobby.extreme.no_attempts', '本週次數已用完，也沒有極限挑戰令');
            this._refreshExtremeTask();
            return;
        }
        await this._ensureWeatherSeasonTable();
        const params = this._buildBattleEntryParams(undefined, encounter);
        void this._sortieHint?.complete();
        services().scene.switchScene(SceneName.Battle, { ...params, tutorial: false, teachingSpirit: null });
    }

    /** 傭兵面板（MERC-07）：隱藏掛載，入口在城池主選單「武將 → 傭兵結義」（PROG-2-1152），對外提供 openMercenaryPanel()。 */
    private async _mountMercenaryPanel(): Promise<void> {
        // 結義參數（好感門檻、名酒路線、離隊留念分級）來自 oath-config.json；缺檔用預設
        services().session.setOathConfig(await this._loadDataJson<unknown>('data/oath-config'));
        this._mercPanel = new MercenaryPanelController({
            mercenaries: () => services().session.mercenaries.mercenaries,
            info: (state) => {
                const general = this._generals.find(g => g.id === state.generalId);
                return {
                    // 滅亡國殘部顯示舊國（PROG-2-1848），其餘原主尚無正式來源（暫定）；稀有度與實際結義扣點同源（rarityOfTemplate，PROG-2-1153）
                    originalOwnerName: fallenOwnerLabel(services().session.fallenOfficerNationName(state.generalId)),
                    generalName: general?.name ?? state.generalId ?? services().i18n.tr('ui.lobby.name.unknown_general', '未知武將'),
                    rarity: (general ? rarityOfTemplate(general) : undefined) ?? 'R',
                };
            },
            bondPoints: () => services().session.bondPoints,
            payment: (state) => {
                const template = this._generals.find(g => g.id === state.generalId);
                const plan = template ? services().session.bondPaymentPlan(template) : null;
                const wineName = plan?.ok && plan.path === 'wine' ? services().i18n.t(`item.name.${plan.itemId}`, plan.itemId) : '';
                return { plan, wineName };
            },
            confirmWine: (body) => this._trackWineBondConfirm((done) => showConfirmModal(this.node, {
                touch: true,
                key: 'lobby.merc-bond-wine',
                title: this._oathText('panelTitle'),
                body,
                buttons: [
                    { label: services().i18n.t('common.cancel', '取消'), onClick: () => done(false) },
                    { label: services().i18n.t('common.confirm', '確認'), primary: true, onClick: () => done(true) },
                ],
            })),
            bond: async (uid, allowWine) => {
                const state = services().session.mercenaries.mercenaries.find(m => m.uid === uid);
                const template = this._generals.find(g => g.id === state?.generalId);
                if (!template) return false;
                const result = await services().session.bondMercenaryToRoster(uid, template, allowWine);
                return result.ok;
            },
            trialTickets: () => services().session.itemCount(ITEM_TRIAL_TICKET),
            hire: async () => {
                return this._hireMercenaryFrom(services().session.trialHirePoolIds(this._heroPoolIds));
            },
            femalePool: () => {
                const { ids, remainingMs } = services().session.femalePoolStatus(this._generals, Date.now());
                return { count: ids.length, remainingMs };
            },
            hireFemale: () => this._hireMercenaryFrom(services().session.femalePoolStatus(this._generals, Date.now()).ids),
            lookup: (key, ...args) => services().i18n.t(key, ...args),
            swornPartnerName: (state) => this._swornPartnerNameOf(state.generalId),
            wineRefusal: (generalId) => {
                const why = services().session.wineRefusal(generalId);
                if (!why) return null;
                return why === 'household' ? services().i18n.tr(HOUSEHOLD_WINE_KEY, HOUSEHOLD_WINE_TEXT) : services().i18n.tr(GUEST_WINE_KEY, GUEST_WINE_TEXT);
            },
        });
        const rowBindings = Array.from({ length: MERC_PANEL_MAX_ROWS }, (_, i) => ({
            buttonId: `btnMercRow${i}`,
            handler: () => { this._selectMercenary(i); },
        }));
        this._mercPanelHost = await this._mountPreviewScreenHost('MercenaryPanelHost', 'mercenary-panel-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeMercenaryPanel(); } },
            { buttonId: 'btnMercBond', handler: () => { void this._onClickMercenaryBond(); } },
            { buttonId: 'btnOpenOathHall', handler: () => { this.openOathHall(); } },
            { buttonId: 'btnMercHire', handler: () => { void this._mercPanel?.hireTrial().then(() => this._refreshMercenaryPanel()); } },
            { buttonId: 'btnMercHireFemale', handler: () => { void this._mercPanel?.hireFemale().then(() => this._refreshMercenaryPanel()); } },
            ...rowBindings,
        ]);
        this._mercPanelHost.node.active = false;
        await this._mountOathHall();
    }

    /** 結義堂：隱藏掛載，資料來自 GameSession（盟約狀態、配對好感、名酒庫存）；規則在 SwornPact／WineBanquet。 */
    private _householdNoticeText(): string {
        const notice = services().session.householdMarriageNotice();
        return services().i18n.tr(notice.key, notice.text);
    }

    private async _mountOathHall(): Promise<void> {
        const session = (): ReturnType<typeof services>['session'] => services().session;
        const nameOf = (id: string): string => this._generals.find((g) => g.id === id)?.name ?? session().roster.find((g) => g.id === id)?.name ?? id;
        this._oathHall = new OathHallController({
            lead: () => session().leadGeneralId,
            nameOf,
            candidates: () => {
                const lead = session().leadGeneralId;
                return session().roster
                    .filter((g) => g.id !== lead && g.status !== 'dead')
                    .map((g) => ({ id: g.id, name: g.name ?? g.id }))
                    .sort((a, b) => (lead ? session().pairAffinity(lead, b.id) - session().pairAffinity(lead, a.id) : 0) || a.id.localeCompare(b.id));
            },
            affinity: (a, b) => session().pairAffinity(a, b),
            sworn: () => session().swornState(),
            isAdult: (id) => session().isAdultGeneral(id),
            isFemale: (id) => (session().roster.find((g) => g.id === id) ?? this._generals.find((g) => g.id === id))?.gender === '女',
            householdAdult: () => session().isAdultHousehold(),
            config: () => session().oathConfig,
            itemCount: (itemId) => session().itemCount(itemId),
            formPact: (ids) => session().formSwornPact(ids),
            sever: (offender, victim) => session().severSwornTies(offender, victim),
            banquet: (wine, host, guest) => session().holdWineBanquet(wine, host, guest),
            ritual: (kind, lines) => this._playOathHallRitual(kind, lines),
            lookup: (key, ...args) => services().i18n.t(key, ...args),
        });
        const rows = Array.from({ length: OATH_HALL_MAX_ROWS }, (_, i) => ({ buttonId: `btnOathRow${i}`, handler: () => { this._oathHall?.select(i); this._refreshOathHall(); } }));
        const act = (run: () => Promise<unknown> | void): (() => void) => () => { void Promise.resolve(run()).catch((e) => UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 結義堂操作失敗', e)).finally(() => this._refreshOathHall()); };
        this._oathHallHost = await this._mountPreviewScreenHost('OathHallHost', 'oath-hall-screen', [
            { buttonId: 'btnClose', handler: () => { if (this._oathHallHost) this._oathHallHost.node.active = false; } },
            { buttonId: 'btnOathWine', handler: act(() => this._oathHall?.cycleWine()) },
            { buttonId: 'btnOathBanquet', handler: act(() => this._oathHall?.banquet()) },
            { buttonId: 'btnOathPact', handler: act(() => this._oathHall?.formPact()) },
            { buttonId: 'btnOathSever', handler: act(() => this._oathHall?.sever()) },
            ...rows,
        ]);
        this._oathHallHost.node.active = false;
    }

    public openOathHall(): void {
        const host = this._oathHallHost;
        if (!host || !this._oathHall) {
            this._showNotOpenYet();
            return;
        }
        this._oathHall.reset();
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshOathHall();
    }

    private _refreshOathHall(): void {
        const binder = this._oathHallHost?.binder;
        if (!binder || !this._oathHall) return;
        const view = this._oathHall.getView();
        applyFlowView(binder, view);
    }

    /** 結義堂儀式（桃園結義／割袍斷義）：沿用結義儀式的全螢幕節點，逐句淡入淡出，點擊略過。 */
    private _playOathHallRitual(kind: 'pact' | 'sever', lines: string[]): Promise<void> {
        const title = oathHallText((k, ...a) => services().i18n.t(k, ...a), kind === 'pact' ? 'ritualPactTitle' : 'ritualSeverTitle');
        return this._playRitualSteps(title, lines.map((text) => ({ text, ms: 2200 })));
    }

    /** 從候選武將隨機招一位試用傭兵：成功回傳武將名，沒有候選或招募失敗回傳 null */
    private async _hireMercenaryFrom(pool: readonly string[]): Promise<string | null> {
        const template = this._generals.find(g => g.id === pool[Math.floor(Math.random() * pool.length)]);
        if (!template) return null;
        const result = await services().session.hireTrialMercenary(`merc-${Date.now()}-${template.id}`, template);
        return result.ok ? template.name : null;
    }

    /** 面板用翻譯：走 i18n 四語系（沒有鍵時回鍵名，驗收會抓到） */
    private readonly _panelT = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);

    private _sortieSetupCtxCache: LobbySortieSetupContext | null = null;

    /** Narrow context for lobby/LobbySortieSetup.ts (replaces `this`); accessors forward to the fields that stay on the scene. */
    private get _sortieSetupCtx(): LobbySortieSetupContext {
        if (this._sortieSetupCtxCache) return this._sortieSetupCtxCache;
        const scene = this;
        this._sortieSetupCtxCache = {
            get generals() { return scene._generals; },
            get encounters() { const c = scene._currentEncounter(); return c && parseRematchId(c.id) ? [...scene._encounters, c] : scene._encounters; },
            get sessionEventUnsubscribers() { return scene._sessionEventUnsubscribers; },
            get deckSelect() { return scene._deckSelect; },
            get leadSelect() { return scene._leadSelect; },
            get loadoutGate() { return scene._loadoutGate; },
            currentEncounter: () => scene._currentEncounter(),
            encounterWeather: (encounter) => scene._resolveEncounterWeather(encounter),
            ensureWeatherTable: () => scene._ensureWeatherSeasonTable(),
            mountPreviewScreenHost: (hostName, screenId, bindings, retain) => scene._mountPreviewScreenHost(hostName, screenId, bindings, retain),
            bringNodeToFront: (node) => scene._bringNodeToFront(node),
            enterBattle: () => scene._enterBattle(),
            onClickEnterBattle: () => scene.onClickEnterBattle(),
            demandSortieMount: () => scene._mountScheduler?.demand('SortieSetup') ?? Promise.resolve(),
            get sortieFromBattleEntry() { return scene._sortieFromBattleEntry; }, set sortieFromBattleEntry(v) { scene._sortieFromBattleEntry = v; },
            onSortieCancelled: () => { scene._yearEndPrep = null; },
            get sortieHost() { return scene._sortieHost; }, set sortieHost(v) { scene._sortieHost = v; },
            get sortie() { return scene._sortie; }, set sortie(v) { scene._sortie = v; },
            get comboRoster() { return scene._comboRoster; }, set comboRoster(v) { scene._comboRoster = v; },
        };
        return this._sortieSetupCtxCache;
    }

    private _seasonHudCtxCache: LobbySeasonHudContext | null = null;

    /** Narrow context for lobby/LobbySeasonHud.ts (replaces `this`); accessors forward to the fields that stay on the scene. */
    private get _seasonHudCtx(): LobbySeasonHudContext {
        if (this._seasonHudCtxCache) return this._seasonHudCtxCache;
        const scene = this;
        this._seasonHudCtxCache = {
            get node() { return scene.node; },
            get sessionEventUnsubscribers() { return scene._sessionEventUnsubscribers; },
            refreshCityHub: () => scene._refreshCityHub(),
            ensureWidget: (node) => scene._ensureWidget(node),
            get treasuryStatus() { return scene._treasuryStatus; }, set treasuryStatus(v) { scene._treasuryStatus = v; },
            get seasonReportPanel() { return scene._seasonReportPanel; }, set seasonReportPanel(v) { scene._seasonReportPanel = v; },
        };
        return this._seasonHudCtxCache;
    }

    private _seasonPopupsCtxCache: LobbySeasonPopupsContext | null = null;

    /** 這次進大廳是轉向重載：不重播進場彈窗 */
    private _fromRotate = false;

    /** Narrow context for lobby/LobbySeasonPopups.ts (replaces `this`); accessors forward to the fields that stay on the scene. */
    private get _seasonPopupsCtx(): LobbySeasonPopupsContext {
        if (this._seasonPopupsCtxCache) return this._seasonPopupsCtxCache;
        const scene = this;
        this._seasonPopupsCtxCache = {
            goldWallet: { gold: () => scene._localGachaService.getCurrencyAmount('gold'), spendGold: (amount) => scene._localGachaService.spendCurrency('gold', amount) },
            get sessionEventUnsubscribers() { return scene._sessionEventUnsubscribers; },
            get childGrowthPopup() { return scene._childGrowthPopup; },
            // 大廳還沒就緒（俘虜頁等決定窗尚未開出）或換季流程進行中，季報先等著
            holdWindow: (id, open, manual) => scene._windows.hold(id, open, id === 'chronicle' && !manual && scene._entryPopupsBusy()),
            get skipEntryPopups() { return scene._fromRotate; },
            get mindPanel() { return scene._mindPanel; },
            get openingUiReady() { return scene._openingUiReady; },
            mountPreviewScreenHost: (hostName, screenId, bindings, retain) => scene._mountPreviewScreenHost(hostName, screenId, bindings, retain),
            refreshDomestic: () => scene._refreshDomestic(),
            refreshLobbyHallTopbar: () => scene._refreshLobbyHallTopbar(),
            bringNodeToFront: (node) => scene._bringNodeToFront(node),
            isOpeningInProgress: () => scene._isOpeningInProgress(),
            showNotOpenYet: () => scene._showNotOpenYet(),
            get seasonEventPopup() { return scene._seasonEventPopup; }, set seasonEventPopup(v) { scene._seasonEventPopup = v; },
            get eventModals() { return scene._eventModals; },
            get seasonChroniclePopup() { return scene._seasonChroniclePopup; }, set seasonChroniclePopup(v) { scene._seasonChroniclePopup = v; },
            get seasonPassPanel() { return scene._seasonPassPanel; }, set seasonPassPanel(v) { scene._seasonPassPanel = v; },
        };
        return this._seasonPopupsCtxCache;
    }

    private _seasonPanelsCtxCache: LobbySeasonPanelsContext | null = null;

    /** Narrow context for lobby/LobbySeasonPanels.ts (replaces `this`); accessors forward to the fields that stay on the scene. */
    private get _seasonPanelsCtx(): LobbySeasonPanelsContext {
        if (this._seasonPanelsCtxCache) return this._seasonPanelsCtxCache;
        const scene = this;
        this._seasonPanelsCtxCache = {
            get node() { return scene.node; },
            panelT: scene._panelT,
            get generals() { return scene._generals; },
            get sessionEventUnsubscribers() { return scene._sessionEventUnsubscribers; },
            get childGrowthPopup() { return scene._childGrowthPopup; },
            mountPreviewScreenHost: (hostName, screenId, bindings, retain) => scene._mountPreviewScreenHost(hostName, screenId, bindings, retain),
            showToast: (message) => scene._showToast(message),
            runCityHubAction: (action) => scene._runCityHubAction(action),
            openNurtureHub: () => scene._openNurtureHub(),
            advanceSeason: () => { void scene._onClickAdvanceSeason(); },
            showAmiLetters: () => scene._showAmiTenLettersNow(),
            bringNodeToFront: (node) => scene._bringNodeToFront(node),
            isOpeningInProgress: () => scene._isOpeningInProgress(),
            showLockReason: (action, lock) => scene._showLockReason(action, lock),
            queueYear1Toast: (message) => scene._queueYear1Toast(message),
            settleYear1Goals: () => scene._settleYear1Goals(),
            get ceremonyHost() { return scene._ceremonyHost; }, set ceremonyHost(v) { scene._ceremonyHost = v; },
            get ceremonyPanel() { return scene._ceremonyPanel; }, set ceremonyPanel(v) { scene._ceremonyPanel = v; },
            get ceremonyResult() { return scene._ceremonyResult; }, set ceremonyResult(v) { scene._ceremonyResult = v; },
            get ceremonyClaiming() { return scene._ceremonyClaiming; }, set ceremonyClaiming(v) { scene._ceremonyClaiming = v; },
            get pendingCeremonyYear() { return scene._pendingCeremonyYear; }, set pendingCeremonyYear(v) { scene._pendingCeremonyYear = v; },
            get year1Goals() { return scene._year1Goals; }, set year1Goals(v) { scene._year1Goals = v; },
            get year1Panel() { return scene._year1Panel; }, set year1Panel(v) { scene._year1Panel = v; },
            get todayThreeCard() { return scene._todayThreeCard; }, set todayThreeCard(v) { scene._todayThreeCard = v; },
        };
        return this._seasonPanelsCtxCache;
    }

    private async _mountBondingProposal(): Promise<void> {
        const host = await this._mountPreviewScreenHost('BondingProposalHost', 'bonding-proposal-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeBondingProposal(); } },
            { buttonId: 'btnPropose', handler: () => { this._onClickBondingPropose(); } },
            { buttonId: 'btnAge8', handler: () => { this._bondingProposalPanel?.onSelectEpithetAge(8); } },
            { buttonId: 'btnAge12', handler: () => { this._bondingProposalPanel?.onSelectEpithetAge(12); } },
            { buttonId: 'btnAge15', handler: () => { this._bondingProposalPanel?.onSelectEpithetAge(15); } },
        ]);
        const labelOf = (id: string): Label | null => host.binder.getNode(id)?.getComponent(Label) ?? null;
        const panel = host.node.addComponent(BondingAndEpithetPanel);
        panel.titleLabel = labelOf('bpTitle');
        panel.breakdownLabel = labelOf('bpBreakdown');
        panel.epithetStageLabel = labelOf('bpEpithet');
        const theme = await services().specLoader.getThemeService().catch(() => null);
        panel.setServices(this._panelT, theme);
        host.binder.setTexts({
            btnProposeLabel: this._panelT('ui.bonding.proposal.propose'),
            btnCloseLabel: this._panelT('ui.bonding.proposal.close'),
            btnAge8Label: this._panelT('ui.bonding.proposal.age', '8'),
            btnAge12Label: this._panelT('ui.bonding.proposal.age', '12'),
            btnAge15Label: this._panelT('ui.bonding.proposal.age', '15'),
        });
        this._bondingProposalHost = host;
        this._bondingProposalPanel = panel;
        host.node.active = false;
    }

    /** 結緣畫面的「提親機率」：用目前選的父母算真實好感 F、世交相性 K，顯示成功率分項與小名揭曉 */
    private _openBondingProposal(): void {
        const host = this._bondingProposalHost;
        const panel = this._bondingProposalPanel;
        const bonding = this._bonding;
        if (!host || !panel || !bonding) {
            this._showNotOpenYet();
            return;
        }
        const session = services().session;
        const motherId = bonding.motherId;
        const mother = motherId ? session.roster.find((g) => g.id === motherId) : undefined;
        if (!motherId || !mother) {
            this._showToast(this._panelT('ui.bonding.proposal.none'));
            return;
        }
        const father = bonding.fatherId ? session.roster.find((g) => g.id === bonding.fatherId) : undefined;
        this._bondingProposalTargetId = motherId;
        const state = this._bondingJealousy.proposalStateFor(motherId, session.bondAffinityOf(motherId), session.isSpouse(motherId));
        const k = pairSynergyK(session.familySynergy, father as { familyUid?: string } | undefined, mother as { familyUid?: string });
        const epithet = BloodlineEpithetService.drawBirthEpithet(seedOfText(`${bonding.fatherId ?? ''}|${motherId}`));
        panel.bindProposalData(state, k, epithet, 8);
        // 義兄作媒（PROG-2-10235）：提親對象的結義兄弟姊妹在我方名冊內，成功率 +10%
        const rosterIds = session.roster.filter((g) => g.id !== motherId).map((g) => g.id);
        const matchmaker = oathMatchmakerBonus(session.swornState(), motherId, rosterIds);
        panel.setMatchmakerBonus(matchmaker.bonusPct);
        const mediator = session.roster.find((g) => g.id === matchmaker.mediatorIds[0]);
        const matchmakerLine = mediator ? oathMatchmakerLine((key: string): string => services().i18n.t(key), matchmaker, mediator.name, mediator.gender) : '';
        host.binder.setTexts({
            bpTarget: this._panelT('ui.bonding.proposal.target', mother.name),
            bpMessage: matchmakerLine,
        });
        host.node.active = true;
        this._bringNodeToFront(host.node);
    }

    private _closeBondingProposal(): void {
        if (this._bondingProposalHost) this._bondingProposalHost.node.active = false;
    }

    /** 提親：擲骰結果真的寫回好感（被拒 -12）與家族名單（成功且符合納配偶條件才入族） */
    private _onClickBondingPropose(): void {
        const panel = this._bondingProposalPanel;
        const host = this._bondingProposalHost;
        const targetId = this._bondingProposalTargetId;
        if (!panel || !host || !targetId) return;
        const session = services().session;
        const name = session.roster.find((g) => g.id === targetId)?.name ?? targetId;
        const setMessage = (text: string): void => host.binder.setTexts({ bpMessage: text });
        if (session.isSpouse(targetId)) {
            setMessage(this._panelT('ui.bonding.proposal.result.partner', name));
            return;
        }
        const clock = session.gameTime;
        const roll = Math.floor(Math.random() * 100);
        if (!session.isAdultGeneral(targetId)) { setMessage(this._panelT('ui.bonding.proposal.result.enrollBlocked', name)); return; }
        if (!session.isAdultHousehold()) { setMessage(this._householdNoticeText()); return; }
        const res = panel.onClickPropose(clock.currentYear, clock.currentSeason, roll);
        this._bondingJealousy.commitProposal(targetId, panel.proposalState);
        let text: string;
        if (res.isMatchmakerFallback) {
            text = this._panelT('ui.bonding.proposal.result.fallback', name, String(roll), String(res.rateUsed));
        } else if (res.success) {
            text = this._panelT('ui.bonding.proposal.result.success', name, String(roll), String(res.rateUsed));
        } else {
            session.giftFemale(targetId, bondingConfig.rejectFavorDelta);
            text = this._panelT('ui.bonding.proposal.result.fail', name, String(roll), String(res.rateUsed));
        }
        if (res.success) {
            const enrolled = session.enrollBondSpouse(targetId);
            if (!enrolled.ok) text = this._panelT('ui.bonding.proposal.result.enrollBlocked', name);
            else if (session.hasSaveService) void session.save().catch(() => undefined);
        }
        setMessage(text);
        this._refreshBondingSetup();
    }

    private async _mountJealousyPopup(): Promise<void> {
        const host = await this._mountPreviewScreenHost('JealousyPopupHost', 'jealousy-popup-screen', [
            { buttonId: 'btnJealousyClose', handler: () => { this._closeJealousyPopup(); } },
            { buttonId: 'btnOptionA', handler: () => { this._onSelectJealousyOption('A'); } },
            { buttonId: 'btnOptionB', handler: () => { this._onSelectJealousyOption('B'); } },
            { buttonId: 'btnOptionC', handler: () => { this._onSelectJealousyOption('C'); } },
        ]);
        const labelOf = (id: string): Label | null => host.binder.getNode(id)?.getComponent(Label) ?? null;
        const panel = host.node.addComponent(JealousyPopupPanel);
        panel.bodyLabel = labelOf('jpBody');
        panel.titleUnlockedLabel = labelOf('jpTitleUnlocked');
        const theme = await services().specLoader.getThemeService().catch(() => null);
        panel.setServices(this._panelT, theme);
        host.binder.setTexts({
            jpTitle: this._panelT('ui.jealousy.popup.title'),
            btnJealousyCloseLabel: this._panelT('ui.jealousy.popup.close'),
        });
        this._jealousyHost = host;
        this._jealousyPanel = panel;
        host.node.active = false;
    }

    /** 十歲歷練入學加成接線：讀設定與換算表，帳本是本場記憶體的 _trialLedger */
    private _trialEnrollHooks(): TrialEnrollHooks | undefined {
        const loaded = loadTrialConfig(trialConfigJson);
        if (!loaded.ok) return undefined;
        return makeTrialEnrollHooks({ search: previewSearch(), ledger: this._trialLedger, config: loaded.config, data: trialEnrollDataJson as TrialEnrollBonusData });
    }

    /** 十歲歷練預覽：只有預覽開關（previewSearch，公開版為空字串）且 ?trialPath=1 才會做事；找第一名 10 歲且本場還沒歷練的孩子開頁 */
    private async _mountTenYearTrialPreview(): Promise<void> {
        if (!isTenYearTrialPreviewOn(previewSearch())) return;
        if (this._trialPage) return;
        const loaded = loadTrialConfig(trialConfigJson);
        if (!loaded.ok) return;
        const res = await services().api.query<FamilyChildLedgerResult>('family.childLedger', {});
        if (isApiFail(res) || !this.isValid) return;
        const child = res.result.children.find((c) => isTrialAge(c.age) && !this._trialLedger.isClaimed(c.id));
        if (!child) return;
        // 五維只讀自名冊上的子嗣（幼苗產生時寫入的 stats）；讀不到時頁面會說明且不開始
        const session = services().session;
        const stats = readTrialStatsFrom(session.roster.find((g) => g.id === child.id)?.stats);
        // 世界種子：session 目前沒有獨立的世界種子出口，先以 clanUuid 當 HMAC 金鑰，並以 clanUuid＋子嗣 id 推導
        const clan = session.clanUuid;
        this._trialPage = mountTenYearTrialPage(this.node, {
            config: loaded.config,
            ledger: this._trialLedger,
            child: { id: child.id, name: child.name, age: child.age },
            seedHex: deriveTrialSeed(clan, clan, child.id, 0),
            childStats: stats,
            t: (key, zh) => lobbyNameTr(key, zh),
            onClosed: () => { this._trialPage = null; },
        });
    }

    /** 孩子成長小事可不可以彈：開場、教學、信件結束，季報、典禮、吃醋與季度推進都沒在進行，且沒有開著其他整頁或彈窗（例如出征編制） */
    private _canShowChildGrowthPopup(): boolean {
        const session = services().session;
        return canShowSeasonChronicle({
            openingUiReady: this._openingUiReady,
            openingInProgress: this._isOpeningInProgress(),
            onboarding: session.onboarding,
            openingLetter: session.openingLetter,
        }) && !this._advancingSeason && !this._seasonChroniclePopup?.isOpen && !this._ceremonyHost?.node.active && !this._jealousyHost?.node.active
            && !isLobbyPanelOpen(this._overlayChildren().filter((c) => c.name !== 'ChildGrowthPopupHost'));
    }

    /** 開場、季報等遮擋狀態變動時一併重查（季報彈窗與孩子成長小事彈窗都有待開請求） */
    private _refreshPopupAvailability(): void {
        this._claimDailySubsidy();
        this._seasonChroniclePopup?.refreshAvailability();
        void this._childGrowthPopup?.refreshAvailability();
        this._flushPendingSubsidy();
        this._flushPendingDailyJade();
    }

    /** 新玩家的每日靈玉畫面：開場、信、導覽都走完且大廳掛好後才開；只開一次（開前即釋放） */
    private _flushPendingDailyJade(): void {
        const notice = peekDailyJadeNotice();
        if (!notice || !this.node?.isValid) return;
        this._sortieHint?.refresh();
        if (this._guideSpeaking) return;
        const session = services().session;
        const open = shouldPresentDailyJade({
            pending: true,
            openingUiReady: this._openingUiReady,
            openingInProgress: this._isOpeningInProgress(),
            onboarding: session.onboarding,
            openingLetter: session.openingLetter,
        });
        if (!open || !lobbyPopupBudget.take('dailyJade')) return;
        releaseDailyJadeNotice();
        void this._eventModals.reward(notice);
    }

    /**
     * 孩子成長小事彈窗（PROG-2-10070）：UCUF 畫面＋ChildGrowthPopupController；待決事件讀 family.growthEvents，
     * 玩家選 A／B 經 family.resolveGrowthEvent 入帳（五維、好感、銀兩、聲望、碎片、同窗好友），Toast 回報結果。
     */
    private async _mountChildGrowthPopup(): Promise<void> {
        const popup = new ChildGrowthPopupController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('ChildGrowthPopupHost', 'child-growth-popup-screen', bindings),
            apply: (host, view) => { if (host.binder) { applyFlowView(host.binder, view); paintChildGrowthArt(host.binder, view.art); } },
            pending: async () => {
                const res = await services().api.query<FamilyGrowthEventsResult>('family.growthEvents', {});
                return isApiFail(res) ? [] : res.result.pending;
            },
            childInfo: (childId) => {
                const child = services().session.roster.find((g) => g.id === childId);
                return child ? { name: child.name, age: Math.floor((child.age ?? 0) + 1e-9), parentId: growthParentId(child, BloodlineGraph.getInstance().getParents(childId), services().session.roster) } : null;
            },
            resolve: async (childId, eventId, optionId): Promise<ChildGrowthResolveOutcome> => {
                const res = await services().api.cmd<FamilyResolveGrowthEventResult>('family.resolveGrowthEvent', { childId, eventId, optionId });
                if (!isApiFail(res)) {
                    this._refreshLobbyHallTopbar();
                    return { ok: true, resultKey: res.result.resultKey };
                }
                if (res.reason === 'INSUFFICIENT_BALANCE') return { ok: false, reason: 'silver-low' };
                if (res.reason === 'FAMILY_GROWTH_NOT_PENDING') return { ok: false, reason: 'gone' };
                return { ok: false, reason: 'error' };
            },
            t: this._panelT,
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 3 }); },
            canOpen: () => this._canShowChildGrowthPopup(),
            onOpened: (host) => this._bringNodeToFront(host.node),
        });
        await popup.mount();
        this._childGrowthPopup = popup;
        // 讀檔進大廳時若有上次沒選的待決事件，也補問一次（守衛不允許就等遮擋解除）
        void popup.open();
    }

    /** 年終頒獎典禮（PROG-2-10046）：UCUF 畫面＋YearEndCeremonyPanel；名單與獎勵由 YearEndRankingService 以真實聲望結算 */
    private async _mountYearEndCeremony(): Promise<void> { return seasonPanels.mountYearEndCeremony(this._seasonPanelsCtx); }

    /** 首年目標（PROG-2-10062）：進度條掛在大廳上方中央；完成就領獎、跳 Toast，進度條隨事件刷新 */
    /** 今天三件事小卡（PROG-2-10752）：第一場勝利後出現在大廳左側；狀態走 session.todayThree，規則在 TodayThreeTasks.ts */
    private _mountTodayThree(): void { return seasonPanels.mountTodayThree(this._seasonPanelsCtx); }

    /** 依 session.todayThree 刷新小卡；開場期間（信、名將登場、宿命轉蛋）先不顯示 */
    private _refreshTodayThree(): void { return seasonPanels.refreshTodayThree(this._seasonPanelsCtx); }

    /**
     * 小卡在大廳節點的排序要在後掛的面板（紅顏展示、開場面板、背景掛載的彈窗）之上，否則會被蓋住看不到（PROG-2-10752 實拍）。
     * 只在小卡顯示時才拉到最上層。
     */
    private _keepTodayThreeOnTop(): void { return seasonPanels.keepTodayThreeOnTop(this._seasonPanelsCtx); }

    /** 小卡項目點擊：推進一季只提示位置（下一季按鈕在大廳右下角，不替玩家代按）；其餘跳到對應大廳功能 */
    private _onTodayThreeItem(target: string): void { return seasonPanels.onTodayThreeItem(this._seasonPanelsCtx, target); }

    /** 上鎖原因白話提示（PROG-2-11028）：走 lobby.lock.reason* 鍵與參數，不寫死中文 */
    private _showLockReason(action: string, lock: LobbyActionLock): void {
        const reason = buildLockReason(lobbyActionName(action, lobbyNameTr), lock, services().session.officerState.officerExp);
        const text = lockReasonText(reason, this._panelT);
        if (text) this._showToast(text);
    }

    private async _mountYear1Goals(): Promise<void> { return seasonPanels.mountYear1Goals(this._seasonPanelsCtx); }

    /** 城市層與主將／卡組小卡被子頁或大堂整片蓋住時不畫；每次照現況重算，不記旗標 */
    private _syncCoveredHosts(subpage: boolean): void {
        const hall = this.node.getChildByName('LobbyHallHost');
        const hallShown = !!hall?.active && (hall.getComponent(UIOpacity)?.opacity ?? 255) === 255;
        for (const name of COVERED_BY_HALL_HOSTS) {
            const host = this.node.getChildByName(name);
            if (!host) continue;
            const covered = isUnderCover({ subpage, hallShown, hallIndex: hall?.getSiblingIndex() ?? -1, hostIndex: host.getSiblingIndex() });
            setNodeDrawn(host, !covered);
        }
        // 大堂收起或打開當幀就重算，不等巡檢
        if (hall && this._coverWatchedHall !== hall) {
            this._coverWatchedHall = hall;
            hall.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, this._scheduleFullscreenSync, this);
            this._watchedPanelNodes.add(hall);
        }
    }
    private _coverWatchedHall: Node | null = null;

    /** 進度條要畫在大廳殿內（LobbyHallHost）之上，否則被殿內底圖蓋住；殿內還沒掛好就稍後再試（最多 30 次） */
    private _raiseYear1Host(): void {
        const host = this.node.getChildByName('Year1GoalsHost');
        const hall = this.node.getChildByName('LobbyHallHost');
        if (!host) return;
        if (!hall) {
            if (this._year1RaiseTries++ < 30) { this.unschedule(this._retryYear1Goals); this.scheduleOnce(this._retryYear1Goals, 1); }
            return;
        }
        if (host.getSiblingIndex() < hall.getSiblingIndex()) host.setSiblingIndex(hall.getSiblingIndex());
    }

    private _year1RaiseTries = 0;

    private readonly _retryYear1Goals = (): void => { void this._settleYear1Goals(); };

    /** 對帳（補判已打贏、已有配偶）→ 刷新進度條 → 領獎；領獎完成再刷一次 */
    private async _settleYear1Goals(): Promise<void> {
        const goals = this._year1Goals;
        const panel = this._year1Panel;
        if (!goals || !panel) return;
        // 任何面板開著時不顯示、也不領獎跳提示；回大廳後由同步流程再刷新（教學步驟條掛在面板底下，一起收）
        // 記下是整頁收掉的，巡檢才會在關頁後叫回來
        if (isLobbyPanelOpen(this.node.children) || this._seasonNewsShowing) { panel.node.active = false; this._year1HiddenByPanel = true; return; }
        // 新玩家開場（信、名將登場、宿命轉蛋）期間不顯示進度條也不領獎；開場結束後再接手
        if (this._isOpeningInProgress() || services().session.openingPhase !== null) {
            panel.node.active = false;
            this.unschedule(this._retryYear1Goals);
            this.scheduleOnce(this._retryYear1Goals, 1);
            return;
        }
        services().session.syncYear1Goals();
        this._raiseYear1Host();
        panel.refresh(goals.getView());
        await goals.settle();
        // 領獎途中可能已打開面板：不把卡片叫回來，關掉後同步流程會再刷新
        if (this.node?.isValid && !isLobbyPanelOpen(this.node.children)) {
            panel.refresh(goals.getView());
            void playDueFirstYearMoments(this.node);
        }
    }

    /** 「下一步」按鈕：未解鎖只給提示，已解鎖就開對應功能 */
    private _runYear1GoalsNext(): void { return seasonPanels.runYear1GoalsNext(this._seasonPanelsCtx); }

    /** Toast 排隊：一次完成多項時逐則播，每則 2.4 秒 */
    private _queueYear1Toast(message: string): void {
        this._year1ToastQueue.push(message);
        if (this._year1ToastDraining) return;
        this._year1ToastDraining = true;
        const next = (): void => {
            const text = this._year1ToastQueue.shift();
            if (text === undefined || !this.node?.isValid) {
                this._year1ToastDraining = false;
                this._year1ToastQueue.length = 0;
                return;
            }
            services().event.emit('SHOW_TOAST', { message: text, duration: 2.2 });
            // 每次包新函式：引擎對「同一函式還在執行中」的再排只改間隔，下一則會掉
            this.scheduleOnce(() => next(), 2.4);
        };
        next();
    }

    /** 有待播年份就開典禮；回傳是否真的開了。第 1 次看不給跳過，播完（或跳過）才記下「已看過」存檔 */
    private _openYearEndCeremony(): boolean {
        if (this._windows.hold('ceremony', () => { this._openYearEndCeremony(); })) return false;
        return seasonPanels.openYearEndCeremony(this._seasonPanelsCtx);
    }

    private _closeYearEndCeremony(): void { return seasonPanels.closeYearEndCeremony(this._seasonPanelsCtx); }

    /**
     * 「收下賞賜」：經 reward.claim 入帳銀兩與玉璧（grantKey 防重領，重按或重開遊戲都不會重發），
     * 成功後顯示入帳結果，停一下再關閉；失敗保留視窗讓玩家再按一次。
     */
    private async _claimYearEndCeremonyReward(): Promise<void> { return seasonPanels.claimYearEndCeremonyReward(this._seasonPanelsCtx); }

    /** 換季時的配偶事件：至少兩位配偶、且有人今年還沒哄過才吃醋（每位配偶每年一次由判定服務把關） */
    private _maybeTriggerJealousy(): void {
        const session = services().session;
        if (this._jealousyHost?.node.active) return;
        if (this._windows.hold('jealousy', () => this._maybeTriggerJealousy())) return;
        const spouseId = this._bondingJealousy.pickJealousySpouse(session.spouseIds(), session.gameTime.currentYear);
        if (spouseId && services().session.isAdultHousehold()) this._openJealousyPopup(spouseId);
    }

    private _jealousyRealState(spouseId: string) {
        const session = services().session;
        return this._bondingJealousy.jealousyStateFor({
            favor: session.bondAffinityOf(spouseId),
            stamina: 0,
            silver: session.silverLedger.silverBalance(),
        });
    }

    private _openJealousyPopup(spouseId: string): void {
        const host = this._jealousyHost;
        const panel = this._jealousyPanel;
        if (!host || !panel) return;
        const session = services().session;
        const name = session.roster.find((g) => g.id === spouseId)?.name ?? spouseId;
        this._jealousySpouseId = spouseId;
        panel.setSpouseName(name);
        panel.bindJealousyState(this._jealousyRealState(spouseId));
        const labels = panel.getOptionLabels(session.gameTime.currentYear);
        host.binder.setTexts({
            jpSpouse: this._panelT('ui.jealousy.popup.spouse', name),
            jpHint: this._panelT('ui.jealousy.popup.hint', name),
            btnOptionALabel: labels.A,
            btnOptionBLabel: labels.B,
            btnOptionCLabel: labels.C,
            jpBody: '',
            jpTitleUnlocked: '',
        });
        host.node.active = true;
        this._bringNodeToFront(host.node);
    }

    private _closeJealousyPopup(): void {
        if (this._jealousyHost) this._jealousyHost.node.active = false;
        this._jealousySpouseId = null;
        void this._childGrowthPopup?.refreshAvailability();
    }

    /** 選項結算：好感寫回真實好感系統、厚禮賠罪真的扣銀兩（不夠就不扣、不結算） */
    private _onSelectJealousyOption(option: 'A' | 'B' | 'C'): void {
        const panel = this._jealousyPanel;
        const host = this._jealousyHost;
        const spouseId = this._jealousySpouseId;
        if (!panel || !host || !spouseId) return;
        const session = services().session;
        const year = session.gameTime.currentYear;
        panel.bindJealousyState(this._jealousyRealState(spouseId));
        if (option === 'B') {
            const price = JealousyAndDynastyService.getOptionBPrice(year);
            if (session.silverLedger.silverBalance() < price) {
                this._showToast(this._panelT('ui.jealousy.popup.noSilver', String(price)));
                return;
            }
        }
        const silverBefore = panel.state.gold;
        const out = panel.onSelectOption(option, year, spouseId, Math.floor(Math.random() * 100));
        const res = out.resolution;
        const silverGain = res.nextState.gold - silverBefore + res.goldCost;
        if (!res.blockedByYearlyLimit) {
            if (res.goldCost > 0) session.silverLedger.spendSilver(res.goldCost);
            if (silverGain > 0) session.silverLedger.creditSilver(silverGain);
            if (res.favorDelta !== 0) session.giftFemale(spouseId, res.favorDelta);
            this._bondingJealousy.commitJealousy(panel.state);
            if (session.hasSaveService) void session.save().catch(() => undefined);
        }
        host.binder.setTexts({
            jpHint: res.blockedByYearlyLimit
                ? ''
                : this._panelT('ui.jealousy.popup.outcome', String(res.favorDelta), String(silverGain - res.goldCost)),
        });
    }

    /** 太守府新畫面（PROG-2-12441）；升級扣款走大廳錢包，成功才存檔 */
    public openGovernorHall(): void {
        this._rivalUx().openGovernor();
    }

    /** 道具背包：新畫面（PROG-2-12430）；選武將、使用、許願與商店入口都在新畫面內 */
    public openItemBag(): void {
        this._storageUx().openBag();
    }

    /** 背包與倉庫新畫面的大廳 context（資料與動作的規則在 LobbyStorageModel，有單元測試） */
    private _storageUx(): LobbyStorageWire {
        if (this._storageWire) return this._storageWire;
        const gacha = this._localGachaService;
        this._storageWire = new LobbyStorageWire({
            node: this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node,
            session: () => services().session,
            lookup: (key, ...args) => services().i18n.t(key, ...args),
            bringToFront: (node) => this._bringNodeToFront(node),
            gems: () => gacha.getCurrencyAmount('gems'),
            spendGems: (amount) => gacha.spendCurrency('gems', amount),
            grantItem: (itemId, quantity, source) => services().session.addItem(itemId, quantity, source),
            now: () => Date.now(),
            useLongevityPill: (target) => new LongevityPillController({ session: services().session }).use(target.id, target.name),
            openWish: () => this._openWishAltar(),
            openShop: () => this.onClickShopMain(),
            refresh: () => { this._refreshWalletPreviewState(); },
        });
        return this._storageWire;
    }


    /** 關係圖鑑（KIN-07）：隱藏掛載；開啟時先選中心武將，選定後才顯示圖。 */
    private async _mountRelationGraph(): Promise<void> {
        this._relationGraph = new RelationGraphController({
            table: () => services().historicalPairTable(),
            relations: () => services().session.dynamicRelations.snapshot(),
            nameOf: (id) => services().session.roster.find((g) => g.id === id)?.name
                ?? this._generals.find((g) => g.id === id)?.name
                ?? id,
        });
        const nodeBindings = Array.from({ length: RELATION_GRAPH_SLOTS }, (_, slot) => ({
            buttonId: `relationNode${slot}`,
            handler: () => { this._tapRelationNode(slot); },
        }));
        const host = await this._mountPreviewScreenHost('RelationGraphHost', 'relation-graph-screen', [
            { buttonId: 'btnClose', handler: () => { host.node.active = false; } },
            ...nodeBindings,
        ]);
        if (!host.node.getComponent(BlockInputEvents)) host.node.addComponent(BlockInputEvents);
        host.node.active = false;
        this._relationGraphHost = host;
        rebuildOnRotate(host, () => { this._refreshRelationGraph('open'); });
    }

    private async _openRelationGraph(): Promise<void> {
        const generals = ownedLivingGenerals(services().session.roster);
        if (generals.length === 0) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.no_general_to_view', '目前沒有可查看的武將'), duration: 2 });
            return;
        }
        if (!services().historicalPairTable()) await services().loadHistoricalPairs();
        void services().ui.open(UIID.GeneralList, {
            generals,
            onSelectGeneral: async (config: GeneralConfig) => {
                if (services().ui.isOpen(UIID.GeneralList)) {
                    await services().ui.closeCurrentUI();
                } else {
                    this._listPanel?.hide();
                }
                this._showRelationGraph(config.id);
            },
            options: { factionFilter: 'all', pickerMode: true },
        } satisfies GeneralListOpenPayload);
    }

    private _showRelationGraph(centerId: string): void {
        const host = this._relationGraphHost;
        if (!host || !this._relationGraph) return;
        this._relationGraph.open(centerId);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshRelationGraph('open');
    }

    private _tapRelationNode(slot: number): void {
        const result = this._relationGraph?.tapNode(slot);
        if (result === 'peek' || result === 'recenter') this._refreshRelationGraph(result);
    }

    private _refreshRelationGraph(reason: 'open' | 'peek' | 'recenter'): void {
        const binder = this._relationGraphHost?.binder;
        const graph = this._relationGraph;
        if (!binder || !graph) return;
        applyFlowView(binder, { enabled: {}, ...graph.getFlowView() });
        this._relationGraphRenderer ??= new RelationGraphRenderer(binder);
        if (reason === 'peek') this._relationGraphRenderer.renderPeek(graph);
        else this._relationGraphRenderer.render(graph, reason === 'recenter');
    }

    public openMercenaryPanel(): void {
        const host = this._mercPanelHost;
        if (!host) {
            this._showNotOpenYet();
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshMercenaryPanel();
    }

    /** 傭兵名牌點擊：先依 uid 選取，再開面板；uid 不在名單時不開。名牌位置由 cc 端決定（PROG-2-0476）。 */
    public openMercenaryPanelFromNameplate(uid: string): void {
        if (!this._mercPanel?.selectUid(uid)) {
            return;
        }
        this.openMercenaryPanel();
    }

    private _closeMercenaryPanel(): void {
        if (this._mercPanelHost) {
            this._mercPanelHost.node.active = false;
        }
    }

    private _selectMercenary(index: number): void {
        this._mercPanel?.select(index);
        this._refreshMercenaryPanel();
    }

    private _cancelWineBond: (() => void) | null = null;

    /** 開名酒結義確認窗，並記住怎麼從返回鍵取消它 */
    private _trackWineBondConfirm(open: (done: (ok: boolean) => void) => Node): Promise<boolean> {
        return new Promise<boolean>((resolve) => {
            const done = (ok: boolean): void => {
                this._cancelWineBond = null;
                resolve(ok);
            };
            const dialog = open(done);
            this._cancelWineBond = () => {
                // 轉向後確認窗是重建過的新節點：依名稱找畫面上那一個
                const live = this.node?.getChildByName?.(dialog.name) ?? dialog;
                if (live.isValid) live.destroy();
                done(false);
            };
        });
    }

    private async _onClickMercenaryBond(): Promise<void> {
        if (!this._mercPanel) {
            return;
        }
        try {
            const name = this._mercPanel.selectedGeneralName();
            const generalId = this._mercPanel.selected()?.generalId;
            const ok = await this._mercPanel.bondSelected();
            if (ok === null) return;
            if (!ok) {
                services().event.emit('SHOW_TOAST', { message: this._oathText('bondFailedToast'), duration: 2.5 });
            } else if (name) {
                // 結果已寫入名冊與存檔；儀式只是演出，可點擊略過（PROG-2-10201）
                this._refreshMercenaryPanel();
                await this._playOathRitual(name, this._swornPartnerNameOf(generalId), !!generalId && !services().session.wineRefusal(generalId));
                services().event.emit('SHOW_TOAST', { message: this._oathText('bondedLine', name), duration: 3 });
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 傭兵結義失敗', error);
        } finally {
            this._refreshMercenaryPanel();
        }
    }

    private _oathText(key: Parameters<typeof oathText>[1], ...args: Array<string | number>): string {
        return oathText((k, ...a) => services().i18n.t(k, ...a), key, ...args);
    }

    /** 武將的義兄弟名字（DYNAMIC_SWORN／SWORN）；沒有義兄弟回傳 null。 */
    private _swornPartnerNameOf(generalId: string | undefined): string | null {
        if (!generalId) return null;
        const partnerId = swornPartnerOf(generalId, services().session.dynamicRelations.listFor(generalId));
        if (!partnerId) return null;
        return this._generals.find((g) => g.id === partnerId)?.name
            ?? services().session.roster.find((g) => g.id === partnerId)?.name
            ?? partnerId;
    }

    /** 結義儀式（只建一個節點重複使用）：焚香、對飲、立誓、完成，逐句淡入淡出，點擊任意處略過。 */
    private _oathRitualUi: { node: Node; title: Label; line: Label; hint: Label; opacity: UIOpacity } | null = null;
    private _oathWake: (() => void) | null = null;
    private _oathSkipped = false;
    /** QA 探針：最近一次儀式播放的句子（PROG-2-10201 驗收用） */
    public readonly oathRitualTrace: string[] = [];

    private _ensureOathRitualUi(): { node: Node; title: Label; line: Label; hint: Label; opacity: UIOpacity } {
        if (this._oathRitualUi) return this._oathRitualUi;
        const node = new Node('OathRitual');
        node.layer = this.node.layer;
        node.parent = this.node;
        node.addComponent(UITransform);
        const widget = node.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;
        node.addComponent(BlockInputEvents);
        // 全螢幕暗幕（SolidBackground，同 UIManager 遮罩做法）
        const veil = new Node('Veil');
        veil.layer = node.layer;
        veil.parent = node;
        veil.addComponent(UITransform);
        const veilWidget = veil.addComponent(Widget);
        veilWidget.isAlignLeft = veilWidget.isAlignRight = veilWidget.isAlignTop = veilWidget.isAlignBottom = true;
        veilWidget.left = veilWidget.right = veilWidget.top = veilWidget.bottom = 0;
        const fill = veil.addComponent('SolidBackground') as unknown as { color: Color } | null;
        if (fill) fill.color = new Color(14, 8, 6, 235);
        const makeLabel = (name: string, size: number, y: number, color: Color): Label => {
            const child = new Node(name);
            child.layer = node.layer;
            child.parent = node;
            child.setPosition(0, y, 0);
            child.addComponent(UITransform).setContentSize(1500, size * 2 + 24);
            const label = child.addComponent(Label);
            label.fontSize = size;
            label.lineHeight = size + 14;
            label.color = color;
            label.overflow = Label.Overflow.SHRINK;
            return label;
        };
        const title = makeLabel('Title', 96, 150, new Color(245, 210, 122, 255));
        const line = makeLabel('Line', 44, -30, new Color(240, 232, 214, 255));
        const hint = makeLabel('Hint', 28, -330, new Color(190, 176, 150, 255));
        const opacity = line.node.addComponent(UIOpacity);
        node.on(Node.EventType.TOUCH_END, () => { this._oathSkipped = true; this._oathWake?.(); }, this);
        node.active = false;
        this._oathRitualUi = { node, title, line, hint, opacity };
        return this._oathRitualUi;
    }

    private _oathWait(seconds: number): Promise<void> {
        return new Promise<void>((resolve) => {
            const done = (): void => { this._oathWake = null; this.unschedule(done); resolve(); };
            this._oathWake = done;
            this.scheduleOnce(done, seconds);
        });
    }

    private async _playOathRitual(generalName: string, partnerName: string | null, withWine: boolean): Promise<void> {
        const steps: OathRitualStep[] = buildOathRitual(generalName, partnerName, (k, ...a) => services().i18n.t(k, ...a), withWine);
        await this._playRitualSteps(this._oathText('ritualTitle'), steps);
    }

    /** 儀式逐句播放（結義、桃園結義、割袍斷義共用同一個全螢幕節點）。 */
    private async _playRitualSteps(title: string, steps: ReadonlyArray<{ text: string; ms: number }>): Promise<void> {
        const ui = this._ensureOathRitualUi();
        this._oathSkipped = false;
        this.oathRitualTrace.length = 0;
        ui.title.string = title;
        ui.hint.string = this._oathText('ritualSkip');
        ui.node.active = true;
        this._bringNodeToFront(ui.node);
        const fade = 0.35;
        try {
            for (const step of steps) {
                if (this._oathSkipped) break;
                ui.line.string = step.text;
                this.oathRitualTrace.push(step.text);
                ui.opacity.opacity = 0;
                Tween.stopAllByTarget(ui.opacity);
                tween(ui.opacity).to(fade, { opacity: 255 }).start();
                await this._oathWait(Math.max(0.2, step.ms / 1000 - fade));
                if (this._oathSkipped) break;
                tween(ui.opacity).to(fade, { opacity: 0 }).start();
                await this._oathWait(fade);
            }
        } finally {
            Tween.stopAllByTarget(ui.opacity);
            ui.node.active = false;
        }
    }

    private _refreshMercenaryPanel(): void {
        const binder = this._mercPanelHost?.binder;
        if (!binder || !this._mercPanel) {
            return;
        }
        applyFlowView(binder, this._mercPanel.getFlowView());
    }

    /** 紅顏展示（OPEN-10）：隱藏掛載，入口在內政導覽列「紅顏」（PROG-2-1124）。 */
    private async _mountRedFaceShowcase(): Promise<void> {
        const gachaConfig = await this._loadDataJson<GachaPoolConfigLike[]>('data/gacha-config');
        const supportCards = await this._loadDataJson<RedFaceCardLike[]>('data/support-cards');
        const pools = Array.isArray(gachaConfig) ? gachaConfig : [];
        const supportPool = pools.find(pool => normalizeGachaPoolType(pool.poolType) === 'heroine') ?? null;
        const heroPoolIds = pools
            .filter(pool => pool.poolType === 'hero')
            .flatMap(pool => pool.candidateIds ?? []);
        // 資料檢查只列警告不擋畫面：紅顏池資料有缺時，玩家仍能看到已能顯示的卡
        const poolConfigs = pools.map(pool => ({ poolId: pool.poolId, poolType: pool.poolType, candidateIds: pool.candidateIds ?? [] }));
        for (const issue of validateSupportPool(poolConfigs, supportCards ?? [])) {
            console.warn(`[SupportPoolValidator] ${issue.path}: ${issue.message}`);
        }
        const redFaceCopy = parseRedFaceCopy(await this._loadDataJson<unknown>('data/copy/red-face-copy'));
        if (redFaceCopy.ok === false) {
            console.warn(`[RedFaceCopy] ${redFaceCopy.reason}`);
        }
        const redFaceDeps: RedFaceShowcaseDeps = {
            pool: () => (supportPool ? { candidateIds: supportPool.candidateIds ?? [] } : null),
            cards: () => supportCards ?? [],
            generalPoolIds: () => heroPoolIds,
            travelCopy: () => (redFaceCopy.ok ? redFaceTravelCopy(redFaceCopy.table, services().session.countdown, Date.now()) : null),
        };
        this._redFace = new RedFaceGalleryController(redFaceDeps);
        // 轉蛋紅顏池的展示列用同一份資料（PROG-2-2237）
        this._gachaRedFace = new RedFaceShowcaseController(redFaceDeps);
        const redFace = this._redFace;
        const frameBindings = Array.from({ length: PORTRAIT_GALLERY_PAGE_SIZE }, (_, i) => ({
            buttonId: `btnFrame${i}`,
            handler: () => { this._selectRedFace(i); },
        }));
        this._redFaceHost = await this._mountPreviewScreenHost('RedFaceShowcaseHost', 'red-face-showcase-screen', [
            { buttonId: 'btnClose', handler: () => { this._closeRedFaceShowcase(); } },
            ...frameBindings,
            { buttonId: 'btnPrev', handler: () => { redFace.prev(); this._refreshRedFaceShowcase(); } },
            { buttonId: 'btnNext', handler: () => { redFace.next(); this._refreshRedFaceShowcase(); } },
        ]);
        rebuildOnRotate(this._redFaceHost, () => { this._refreshRedFaceShowcase(); });
        // 遮罩下的大廳按鈕不能點
        this._redFaceHost.node.addComponent(BlockInputEvents);
        this._redFaceHost.node.active = false;
        // 新手開場第四幕：首戰通過後第一次回大廳自動展示紅顏；展示時就記下，不重複彈
        if (services().session.shouldShowOpeningRedFace) {
            // 戰後首次回大廳靜默閘：紅顏池展示不自動彈（記成已展示，不會之後補彈；大廳入口仍可手動開）
            if (isReturnFromBattle()) void services().session.markOpeningRedFaceShown();
            else this._autoOpenRedFaceShowcase();
        }
    }

    /** 進大廳自動開的季報與紅顏展示要先讓路：大廳未就緒、換季換年流程中、俘虜頁還在排隊 */
    private _entryPopupsBusy(): boolean {
        return !this._ready || this._battleResumePending || this._advancingSeason || this._seasonPopupQueue !== null || this._autoPopups !== null || this._rolloverWaitsForEpiphany
            || this._rolloverWaitsForPrisoner || this._windows.isWaiting('prisoner')
            || this._seasonWrap.showing;
    }

    /** 開場自動展示：排在其他窗之後、人在大廳本頁才開（手動按鈕不經這裡） */
    private _autoOpenRedFaceShowcase(): void {
        if (!services().session.shouldShowOpeningRedFace) return; // 排隊中已手動看過
        const busy = this._entryPopupsBusy() || this._isOpeningInProgress() || isLobbyPanelOpen(this._overlayChildren())
            || ['chronicle', 'daughter', 'marriage'].some((id) => this._windows.isWaiting(id));
        if (this._windows.hold('redFace', () => this._autoOpenRedFaceShowcase(), busy)) return;
        this.openRedFaceShowcase();
        // 新手引導與開場信件要壓在展示之上
        this._openingPanels?.refreshOnboarding();
        this._openingPanels?.refreshOpeningLetter();
    }

    /** 手動開紅顏展示：背景還沒掛到就先補建 */
    private _openRedFaceOnDemand(): void {
        if (this._redFaceHost) this.openRedFaceShowcase();
        else void this._mountScheduler?.demand('RedFaceShowcase').then(() => { if (this.node?.isValid) this.openRedFaceShowcase(); }).catch(() => undefined);
    }

    public openRedFaceShowcase(): void {
        const host = this._redFaceHost;
        if (!host) {
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshRedFaceShowcase();
        // 真的開出來才記「已展示」（手動開也算看過）
        if (services().session.shouldShowOpeningRedFace) void services().session.markOpeningRedFaceShown();
    }

    private _closeRedFaceShowcase(): void {
        if (this._redFaceHost) {
            this._redFaceHost.node.active = false;
        }
        this._dropFramePortraits('redFace', this._redFaceHost, [0, 1, 2, 3, 4].map((i) => `frame${i}Portrait`));
        this._openDaughterRoutePopupIfPending();
        // 俘虜頁先開，提議窗由 _marriageHeld 擋到俘虜頁收起後（PROG-2-12475）
        this._openPrisonerPopupIfPending();
        this._openMarriageProposalPopupIfPending();
    }

    private _selectRedFace(index: number): void {
        this._redFace?.select(index);
        this._refreshRedFaceShowcase();
    }

    private _refreshRedFaceShowcase(): void {
        const binder = this._redFaceHost?.binder;
        if (!binder || !this._redFace) {
            return;
        }
        applyFlowView(binder, this._redFace.getFlowView());
        // 紅顏展示：以身體中線（頸胸腰）對齊卡片中線，不看頭與飾品（PROG-2-12382）
        this._applyFramePortraits(binder, 'redFace', this._redFace.framePortraitKeys(), undefined, undefined, false, true);
    }

    /** 語系字串＋開場面板（宿命轉蛋、信件、第一幕、新手引導）；開場優先時最先掛（PROG-2-2223）。 */
    private async _mountOpeningPanels(): Promise<void> {
        // 語系字串從沒被載入過，信件/教學等 t(key) 都回傳鍵名（PROG-2-1623）；開場面板前先載好
        try {
            await services().i18n.setLocale(services().i18n.locale);
        } catch (error) {
            console.warn('[LobbyScene] 語系字串載入失敗', error);
        }
        await this._mountDestinyOpening();
        // 信件先掛：讀檔接回名將登場幕時要先開信（PROG-2-2222）
        await this._mountOpeningLetter();
        await this._mountOpeningIntro();
        await this._mountOnboardingTutorial();
    }

    /** 開場優先掛載期間，把正在顯示的開場面板拉回最上層，後掛的面板不會蓋住旁白（PROG-2-2223）。 */
    private _keepOpeningOnTop(): void {
        // 少年挑選（PROG-2-9194）出現時宿命池節點仍未收起，必須排在最後拉到最上層，否則被宿命池結果面板蓋住點不到（PROG-2-9214）
        const nodes = [this._introHost?.node, this._showcaseHost?.node, ...(this._openingPanels?.activeHostNodes() ?? []), this._youthPickHost?.node];
        for (const node of nodes) {
            if (node?.active) this._bringNodeToFront(node);
        }
        // 抽宿命池的重試視窗要蓋在開場畫面上，否則按不到
        const retry = this.node.getChildByName?.(this._destinyRollPrompt);
        if (retry) this._bringNodeToFront(retry);
    }

    /**
     * 新局宿命轉蛋（OPEN-05）：新玩家（沒有存檔）進大廳時先開，鎖定後開新局並存檔。
     * 規則全在 DestinyOpeningController（純邏輯），這裡只綁按鈕、套 FlowView。
     */
    private async _mountDestinyOpening(): Promise<void> {
        await this._getOpeningPanels().mountDestiny();
    }

    /** 宿命池要出現前的等待中（只有光字，沒有可按的東西） */
    private _destinyWaiting = false;

    private _destinyShown(): void {
        if (!this._destinyWaiting) return;
        this._destinyWaiting = false;
        lobbyCoverDeadline.done();
    }

    public openDestinyOpening(): void {
        // 抽籤、結果畫面準備期間先放「宿命降臨」光字，不讓玩家對著黑畫面空等（PROG-2-10064，稽核 B2）
        if (!services().session.isReworkSave()) this._showDestinyPrelude(); // 第一年新流程不抽，沒有「名將靠近」
        if (this._openingPanels?.openDestiny()) { this._destinyShown(); return; }
        // 面板沒掛上（例如網路慢、轉蛋設定第一次沒載到）先重掛一次，不要直接跳過新手十連抽（issue #2099）
        void this._mountDestinyOpening()
            .catch(error => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 宿命轉蛋重掛失敗', error); })
            .then(() => {
                if (this._openingPanels?.openDestiny()) { this._destinyShown(); return; }
                // 重掛仍開不起來（例如轉蛋設定缺失）：不讓玩家卡在空畫面，照舊顯示大廳（PROG-2-1620）
                this._openingUnavailable = true;
                // 開場放不出來、大廳還在掛：回到有上限的等待
                this._destinyWaiting = false;
                if (!this._openingUiReady) lobbyCoverDeadline.arm();
                this._syncOpeningOverlays();
                this._hideDestinyPrelude();
                void services().ui.open(UIID.LobbyMain);
            });
    }

    /** 宿命降臨前導節點：只建一個，結果畫面準備好就收掉。不露抽到誰的名字與立繪，保留開獎驚喜。 */
    private _destinyPrelude: { node: Node; title: Label; sub: Label } | null = null;

    private _showDestinyPrelude(): void {
        let prelude = this._destinyPrelude;
        if (!prelude) {
            const node = new Node('DestinyPrelude');
            node.layer = this.node.layer;
            node.parent = this.node;
            node.addComponent(UITransform).setContentSize(1600, 360);
            const widget = node.addComponent(Widget);
            widget.isAlignHorizontalCenter = true; widget.horizontalCenter = 0;
            widget.isAlignVerticalCenter = true; widget.verticalCenter = 0;
            const makeLabel = (name: string, size: number, y: number, color: Color): Label => {
                const child = new Node(name);
                child.layer = node.layer;
                child.parent = node;
                child.setPosition(0, y, 0);
                child.addComponent(UITransform).setContentSize(1600, size + 16);
                const label = child.addComponent(Label);
                label.fontSize = size;
                label.lineHeight = size + 12;
                label.color = color;
                return label;
            };
            const title = makeLabel('Title', 112, 40, new Color(245, 210, 122, 255));
            const sub = makeLabel('Sub', 36, -90, new Color(232, 226, 210, 255));
            const opacity = node.addComponent(UIOpacity);
            tween(opacity).repeatForever(tween().to(0.8, { opacity: 120 }).to(0.8, { opacity: 255 })).start();
            prelude = this._destinyPrelude = { node, title, sub };
        }
        prelude.title.string = '✦';
        prelude.sub.string = services().i18n.tr('ui.opening.destiny.approaching', '有一位宿命名將正在靠近……');
        prelude.node.active = true;
        this._bringNodeToFront(prelude.node);
    }

    private _hideDestinyPrelude(): void {
        const prelude = this._destinyPrelude;
        if (!prelude) return;
        this._destinyPrelude = null;
        const opacity = prelude.node.getComponent(UIOpacity);
        if (opacity) Tween.stopAllByTarget(opacity);
        prelude.node.destroy();
    }

    /**
     * 新玩家開場第一幕（情懷定錨）：沒有存檔時先走 intro 逐頁，翻完開信、六名將登場，最後宿命轉蛋。
     * 幕序在 NewPlayerOpening，這裡只綁按鈕、套 FlowView，並依目前幕開關兩個面板。
     */
    private async _mountOpeningIntro(): Promise<void> {
        const i18n = services().i18n;
        // 四段原文在語系檔有對應 key；查不到（回傳鍵名）就用 INTRO_PANELS 原文
        const panels = introPanelsFor(services().session.isReworkSave(), (key, zh) => i18n.tr(key, zh));
        this._intro = new OpeningIntroController(panels, { texts: panels.map((panel) => panel.text), skipLabel: i18n.t('ui.opening.intro.skip') });
        this._openingFlow = createNewPlayerOpeningFlow();
        // 開場已看完的存檔不掛長卷（沒有未完成的幕）
        if (this._isNewPlayer || services().session.openingPhase !== null) {
            this._introHost = await this._mountPreviewScreenHost('OpeningIntroHost', 'opening-intro-screen', [
                { buttonId: 'btnIntroNext', handler: () => { this._onClickIntroNext(); } },
            ], false);
            this._rebuildOpeningHost(this._introHost, () => { this._refreshIntro(); });
        }
        if (this._isNewPlayer) {
            this._openingFlow.start();
            this._recordOpeningPhase();
            this._showIntro();
        } else {
            this._resumeOpening();
        }
        // 浮動入口可能比開場先掛好：依目前幕重算要不要藏
        this._syncOpeningOverlays();
    }

    /** 推進新玩家開場並記下目前幕（PROG-2-1371），之後才處理該幕的畫面。 */
    private _advanceOpening(event: { type: string }): void {
        const wasInProgress = this._isOpeningInProgress();
        this._openingFlow?.advance(event);
        this._recordOpeningPhase();
        this._onOpeningPhaseAdvanced();
        // 開場最後一幕結束才把大廳打開（PROG-2-1620）
        // 開場優先掛載（PROG-2-2223）時大廳可能還沒掛完：先顯示整備提示，交給 start() 掛完後開大廳
        if (wasInProgress && !this._isOpeningInProgress()) this._disposeOpeningHosts();
        if (wasInProgress && !this._isOpeningInProgress() && !this._openingUiReady) {
            this._showLobbyLoadingHint();
        } else if (wasInProgress && !this._isOpeningInProgress()) {
            // 先開城市層（LobbyMain.show 會把城市畫面、選卡等拉到最前）再開大堂，與 start() 同順序；
            // 順序反了大堂會被城市層整片蓋住，新手引導也框到底下的入口（PROG-2-2226）
            void services().ui.open(UIID.LobbyMain).then(() => {
                if (this._ready) this._openLobbyHall();
                this._refreshPopupAvailability();
            });
        } else {
            this._refreshPopupAvailability();
        }
    }

    /** 開場只播一次：結束就拆掉開場專用畫面，節點銷毀時借的立繪跟著歸還 */
    private _disposeOpeningHosts(): void {
        this.unschedule(this._tickIntro);
        this._introTickScheduled = false;
        if (this._showcaseHost) this._releaseShowcaseArt();
        for (const host of [this._introHost, this._showcaseHost, this._destinyPoolHost, this._youthPickHost]) {
            if (host?.node?.isValid) host.node.destroy();
        }
        this._introHost = this._showcaseHost = this._destinyPoolHost = this._youthPickHost = null;
        this._destinyPoolHostLoad = null;
    }

    /** 新玩家開場是否還在某一幕（intro／destiny／showcase）；大廳主畫面在此期間不顯示 */
    /** 開場、十連會改轉蛋／許願台的呈現；只有舊玩家且不在開場時才停放這些宿主（Issue #2120）。 */
    private _canRetainFlowHosts(): boolean {
        return !this._isNewPlayer && !this._isOpeningInProgress();
    }

    private _isOpeningInProgress(): boolean {
        return !this._openingUnavailable && (this._openingFlow?.current() ?? null) !== null;
    }

    /** 大廳浮動入口（季報信箱、出去逛逛）依開場狀態收起或放回 */
    private _syncOpeningOverlays(): void {
        streetEntryGate.set('new-player-opening', this._hideMailboxForOpening());
        this._mindPanel?.refresh();
    }

    /** 新玩家還在開場（含流程尚未建好的那一段）時，浮動入口要藏 */
    private _hideMailboxForOpening(): boolean {
        return this._isOpeningInProgress() || (this._isNewPlayer && !this._openingFlow);
    }

    /** 把目前幕寫進存檔；開場結束時寫入 null，讀檔後就不再接續。 */
    private _recordOpeningPhase(): void {
        this._syncOpeningOverlays();
        void services().session.setOpeningPhase(this._openingFlow?.current()?.id ?? null).catch(() => undefined);
    }

    /**
     * 讀檔後有未完成的開場幕：接回該幕，不從頭播（PROG-2-1371）。
     * 幕 id 認不得時視為開場已結束，存檔欄位會清成 null。
     */
    private _resumeOpening(): void {
        const phaseId = services().session.openingPhase;
        if (phaseId === null) return;
        if (!this._openingFlow?.restoreAt(phaseId)) {
            this._recordOpeningPhase();
            return;
        }
        switch (phaseId) {
            case 'intro':
                this._showIntro();
                break;
            case 'destiny':
                this._enterOpeningPhase(phaseId);
                break;
            case 'showcase':
                // 重新整理回來：信已看過，還沒選完地區出身就直接回選擇那一步
                this._enterOpeningPhase(phaseId, true);
                break;
        }
    }

    /** 進入名將登場或宿命轉蛋幕：名將登場前先讀完開場信（PROG-2-2222：信 → 六名將 → 轉蛋）。 */
    private _enterOpeningPhase(phaseId: string, resumed = false): void {
        if (phaseId === 'showcase') {
            // 順序：開場信 → 選地區 → 選出身 → 名將登場；沒選完出身就停在選擇那一步（存檔幕仍是 showcase）
            const show = () => { void this._showInitialShowcase(); };
            const pick = () => {
                if (!needsOriginPick(services().session.playerOriginId)) { show(); return; }
                if (this._originPick?.isOpen) return;
                this._originPick = openOriginRegionPick(this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node, () => {
                    this._originPick?.node?.destroy();
                    this._originPick = null;
                    show();
                }, message => this._showToast(message));
            };
            if (resumed && needsOriginPick(services().session.playerOriginId)) pick();
            else if (this._openingPanels) this._openingPanels.openLetterThen(pick);
            else pick();
        } else if (phaseId === 'destiny') {
            // 開場優先掛載（PROG-2-2223）時武將資料可能還沒載完；轉蛋抽武將要用，只等武將資料
            if (this._generals.length > 0) {
                this.openDestinyOpening();
                return;
            }
            // 停在「宿命降臨」光字等武將資料：沒有可按的東西，要有上限
            this._destinyWaiting = true;
            lobbyCoverDeadline.arm();
            void this._loadGenerals()
                .then(generals => {
                    if (this._generals.length === 0) this._generals = generals;
                    services().session.setGeneralTemplates(this._generals);
                })
                .catch(error => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 宿命轉蛋前武將資料載入失敗', error); })
                .then(() => { this.openDestinyOpening(); });
        }
    }

    /** 開場走完但大廳還沒掛完時的整備提示，避免黑畫面（PROG-2-2223）；大廳掛完即移除。 */
    private _setLobbyHidden(hidden: boolean): void {
        if (!this.node?.isValid) return;
        const opacity = this.node.getComponent(UIOpacity) ?? (hidden ? this.node.addComponent(UIOpacity) : null);
        if (opacity) opacity.opacity = hidden ? 0 : 255;
        SceneLoadProgress.block(hidden);
        clearTimeout(this._hiddenWatchdog);
        // 讀檔卡住不回應時不能一直黑著：給重新載入鈕；之後載完仍照常亮出
        if (hidden) this._hiddenWatchdog = setTimeout(() => SceneLoadProgress.fail(), LOBBY_HIDDEN_TIMEOUT_MS);
    }

    private _showLobbyLoadingHint(): void {
        if (this._lobbyLoadingHint || this._openingUiReady) return;
        lobbyCoverDeadline.arm(); // 開場演完大廳還沒好：起算
        const node = new Node('LobbyLoadingHint');
        node.layer = this.node.layer;
        node.parent = this.node;
        node.addComponent(UITransform).setContentSize(LOBBY_LOADING_HINT_SIZE.width, LOBBY_LOADING_HINT_SIZE.height);
        const label = node.addComponent(Label);
        label.string = services().i18n.tr('ui.lobby.loading.hint', LOBBY_LOADING_HINT_TEXT);
        label.fontSize = LOBBY_LOADING_HINT_FONT_SIZE;
        label.lineHeight = LOBBY_LOADING_HINT_FONT_SIZE + 8;
        label.color = new Color(232, 200, 120, 255);
        this._bringNodeToFront(node);
        this._lobbyLoadingHint = node;
    }

    private _loadGenerals(): Promise<GeneralConfig[]> {
        if (!this._generalsLoad) {
            this._generalsLoad = services().resource.loadJson<GeneralConfig[]>('data/generals', { tags: ['LobbyScene'] });
        }
        return this._generalsLoad;
    }

    private _showIntro(): void {
        const host = this._introHost;
        if (!host) {
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        // 開場故事已能看，大廳在背景續載；進度條縮到右下角小條，不蓋故事又能觀察（#2107-7、PROG-2-9046）
        SceneLoadProgress.minimize();
        this._refreshIntro();
        this._scheduleIntroTick();
    }

    private _scheduleIntroTick(): void {
        if (this._introTickScheduled) {
            return;
        }
        this._introTickScheduled = true;
        this.schedule(this._tickIntro, INTRO_TICK_SEC);
    }

    /** 第一幕長卷每步推進；播完自動進下一幕。 */
    private _tickIntro(dt?: number): void {
        if (!this._intro?.autoPlaying) {
            return;
        }
        // 用實際經過時間推進：背景載入拖慢幀率時，長卷不會被拉長（#2107-7）
        const stepSec = typeof dt === 'number' && dt > 0 ? dt : INTRO_TICK_SEC;
        const shown = this._intro.revealedCount;
        if (this._intro.tick(stepSec * 1000)) {
            this._finishIntro();
            return;
        }
        // 只有多浮現一段文字時才重畫，不必每步都套 FlowView
        if (this._intro.revealedCount !== shown) this._refreshIntro();
    }

    /** 幕切換後開對應畫面：第一幕後開信再名將登場，名將登場後進宿命轉蛋。 */
    private _onOpeningPhaseAdvanced(): void {
        const phaseId = this._openingFlow?.current()?.id;
        if (phaseId) this._enterOpeningPhase(phaseId);
    }

    private async _showInitialShowcase(): Promise<void> {
        const youth = isFirstYearReworkOn();
        const entries = youth ? await this._youthShowcaseEntries() : INITIAL_SHOWCASE_ENTRIES;
        this._showcase = new InitialShowcaseController(entries, {
            heading: youth ? services().i18n.tr('ui.opening.showcase.heading_first_year', '六位少年，今年跟著你') : services().i18n.t('ui.opening.showcase.heading'),
            buttonLabel: youth ? services().i18n.tr('ui.opening.showcase.btn_first_year', '開始第一年') : services().i18n.t('ui.opening.showcase.btn'),
        });
        // 六位的立繪先預載，亮相一頁同時要畫六張（PROG-2-2236）
        for (const entry of entries) void this._showcaseArt.load(entry.generalId);
        // 宿命池結果畫面趁亮相時間先建好，揭曉時不再黑畫面空等（PROG-2-10064）
        void this._ensureDestinyPoolHost().catch(error => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 宿命池結果畫面預載失敗', error); });
        if (!this._showcaseHost) {
            this._showcaseHost = await this._mountPreviewScreenHost('InitialShowcaseHost', 'initial-showcase-screen', [
                { buttonId: 'btnShowcaseNext', handler: () => { this._onClickShowcaseNext(); } },
            ], false);
            this._rebuildOpeningHost(this._showcaseHost, () => { this._refreshShowcase(); });
        }
        this._showcaseHost.node.active = true;
        this._bringNodeToFront(this._showcaseHost.node);
        this._refreshShowcase();
    }

    private async _youthShowcaseEntries(): Promise<InitialShowcaseEntry[]> {
        const load = <T>(path: string, fallback: T): Promise<T> =>
            services().resource.loadJson<T>(path, { tags: ['LobbyScene'] }).catch(() => fallback);
        const [generals, lines] = await Promise.all([
            this._loadGenerals(),
            load(recruitLinePath(services().i18n.currentLocale, 'recruit_intro'), null as Record<string, string[]> | null)
                .then((found) => found ?? load(recruitLinePath('zh-TW', 'recruit_intro'), {} as Record<string, string[]>)),
        ]);
        return youthShowcaseEntries(firstYearFlowConfig().youthIds,
            (id) => generals.find((g) => g.id === id)?.name ?? id, (id) => lines[id]?.[0] ?? '');
    }

    private _onClickShowcaseNext(): void {
        if (!this._showcase?.next()) {
            this._refreshShowcase();
            return;
        }
        // 名將登場結束：離開展示，流程進入宿命轉蛋
        if (this._showcaseHost) {
            this._showcaseHost.node.active = false;
        }
        this._releaseShowcaseArt();
        this._advanceOpening({ type: SHOWCASE_DONE_EVENT });
    }

    private _releaseShowcaseArt(): void {
        // 還沒載完的那幾格作廢，畫面上的引用先拿掉再還圖
        this._avatarSeq.set('showcase', (this._avatarSeq.get('showcase') ?? 0) + 1);
        const binder = this._showcaseHost?.node?.isValid ? this._showcaseHost.binder : null;
        for (let i = 0; i < (this._showcase?.entries.length ?? 0); i++) {
            const sprite = binder?.getSprite(`showcasePortrait${i}`);
            if (sprite?.isValid) { sprite.spriteFrame = null; sprite.enabled = false; }
            this._portraitSwap.clear(`showcase:${i}`);
        }
        this._showcaseArt.releaseAll();
        // 隱藏的亮相頁轉向時也會重建重畫：清掉資料才不會又借回來
        this._showcase = null;
    }

    private _refreshShowcase(): void {
        const binder = this._showcaseHost?.binder;
        if (!binder || !this._showcase) {
            return;
        }
        applyFlowView(binder, this._showcase.getFlowView());
        // 六位名將立繪（UI-2-0160）：臉部標記對齊，框外裁掉；沒立繪時退回剪影頭像
        this._applyFramePortraits(binder, 'showcase', this._showcase.entries.map(entry => entry.generalId),
            i => [`showcasePortraitMask${i}`, `showcasePortrait${i}`], SHOWCASE_ROW_PORTRAIT_SPEC, false, false,
            (key) => this._showcaseArt.load(key));
    }

    private _onClickIntroNext(): void {
        if (!this._intro?.next()) {
            this._refreshIntro();
            return;
        }
        this._finishIntro();
    }

    /** 第一幕結束：停止自動播放計時，離開 intro；流程進名將登場幕，由 _onOpeningPhaseAdvanced 先開信。 */
    private _finishIntro(): void {
        this.unschedule(this._tickIntro);
        this._introTickScheduled = false;
        if (this._introHost) {
            this._introHost.node.active = false;
        }
        this._advanceOpening({ type: OPENING_INTRO_DONE });
    }

    private _refreshIntro(): void {
        const binder = this._introHost?.binder;
        if (!binder || !this._intro) {
            return;
        }
        applyFlowView(binder, this._intro.getFlowView());
    }

    /**
     * 主大廳背景（UI-2-0159）：沿用幕府大廳的季節／節慶背景，夜間疊夜色，再疊 hall-theme.json 的壓暗層。
     * 設定檔沒載到時維持 Background 原本的純色底；換季時重套。
     */
    private async _mountLobbyBackdrop(): Promise<void> {
        const bgNode = this.node.getChildByName('Background');
        const config = await this._loadDataJson<HallThemeConfig>('data/hall-map/hall-theme');
        if (!this.node?.isValid || !bgNode || !config) return; // 讀設定檔時已離場：不要再借圖
        this._lobbyBackdropConfig = config;
        this._lobbyBackdrop = new LobbyBackdrop(bgNode, { width: 1920, height: 1080 });
        this._refreshLobbyBackdrop();
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => this._refreshLobbyBackdrop()),
            services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => this._refreshLobbyHallSeason()),
        );
    }

    private _refreshLobbyBackdrop(): void {
        const config = this._lobbyBackdropConfig;
        if (!this._lobbyBackdrop || !config) return;
        const theme = resolveHallSceneTheme({
            seasonIndex: services().session.gameTime.currentSeason,
            hour: new Date().getHours(),
            festivalId: hallFestivalIdOf(this._lobbyHub?.Current_Theme.Festival_Theme_ID),
            // 直拿用直式圖（和殿內同一張）：橫圖被蓋住看不到，卻多佔約 11MB
            portrait: peekOrientation() === 'portrait',
        }, config);
        this._lobbyBackdrop.apply(mainLobbyBackdropOf(theme, config));
    }

    private _loadDataJson<T>(path: string): Promise<T | null> {
        return new Promise((resolve) => {
            resources.load<JsonAsset>(path, JsonAsset, (err, asset) => {
                if (err || !asset) {
                    UCUFLogger.warn(LogCategory.DATA, `[LobbyScene] 資料載入失敗：${path}`, err);
                    resolve(null);
                    return;
                }
                resolve(asset.json as T);
            });
        });
    }

    /** 官職階位資料檔（OFC-01）：驗證通過才覆寫晉升門檻；失敗保留內建備援並記 log。 */
    private _loadOfficerTiers(): Promise<void> {
        return new Promise((resolve) => {
            resources.load<JsonAsset>('data/officer-tiers', JsonAsset, (err, asset) => {
                if (err || !asset) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 官職階位資料載入失敗，沿用內建門檻', err);
                    resolve();
                    return;
                }
                const result = installOfficerTierTable(asset.json);
                if (result.ok) {
                    this._officerTierRows = result.rows;
                } else {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 官職階位資料驗證失敗，沿用內建門檻', (result as { ok: false; issues: string[] }).issues);
                }
                resolve();
            });
        }).then(() => this._loadOfficerFeatureUnlocks());
    }

    /** 官職功能解鎖表（PROG-2-9151）：載入或驗證失敗時所有功能視為已開放，不把玩家鎖在外面。 */
    private _loadOfficerFeatureUnlocks(): Promise<void> {
        return new Promise((resolve) => {
            resources.load<JsonAsset>('data/officer-feature-unlocks', JsonAsset, (err, asset) => {
                if (err || !asset) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 官職功能解鎖表載入失敗，功能全部開放', err);
                } else {
                    const result = installOfficerFeatureUnlocks(asset.json);
                    if (!result.ok) UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 官職功能解鎖表驗證失敗，功能全部開放', (result as { ok: false; issues: string[] }).issues);
                }
                this._refreshCityHub();
                resolve();
            });
        });
    }

    /** 官職晉升解鎖彈窗（PROG-2-9151）：內容由 OfficerFeatureUnlocks 算好，這裡只掛畫面與顯示。 */
    private async _mountRankUnlockPopup(): Promise<void> {
        this._rankUnlockHost = await this._mountPreviewScreenHost('RankUnlockPopupHost', 'rank-unlock-popup-screen', [
            { buttonId: 'btnRankUnlockOk', handler: () => { if (this._rankUnlockHost) this._rankUnlockHost.node.active = false; } },
            // 培育解鎖提示的按鈕（PROG-2-9167）：關彈窗，直接開轉蛋並切到教官池
            { buttonId: 'btnRankUnlockMentor', handler: () => { if (this._rankUnlockHost) this._rankUnlockHost.node.active = false; this._openGachaAtMentorPool(); } },
        ]);
    }

    private _showRankUnlockPopup(tiers: readonly number[]): void {
        if (tiers.length === 0) return;
        if (this._windows.hold('rankUnlock', () => this._showRankUnlockPopup(tiers))) return;
        // 晉升縣府佐官那一次，彈窗多一句教官提醒與去教官池的按鈕；旗標記住只跳一次（PROG-2-9167）
        const mentorPrompt = shouldShowMentorUnlockPrompt(tiers, services().session.mentorUnlockPromptShown);
        const view = buildRankUnlockPopupView(Math.min(...tiers) - 1, Math.max(...tiers), {
            mentorPrompt,
            imperialDecree: true,
            lookup: (key: string, ...args: (string | number)[]) => services().i18n.t(key, ...args),
        });
        const host = this._rankUnlockHost;
        if (!view || !host?.binder) return;
        if (mentorPrompt) void services().session.markMentorUnlockPromptShown();
        host.binder.setTexts(view.texts);
        host.binder.setActives(view.actives);
        host.node.active = true;
        this._bringNodeToFront(host.node);
    }

    /** 名士好感與劇情解鎖資料檔（PROG-2-1951）：驗證通過才覆寫；失敗沿用內建暫定值並記 log。 */
    private _loadSageProgress(): Promise<void> {
        return new Promise((resolve) => {
            resources.load<JsonAsset>('data/sage-progress', JsonAsset, (err, asset) => {
                if (err || !asset) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 名士好感資料載入失敗，沿用內建暫定值', err);
                    resolve();
                    return;
                }
                const result = installSageProgressTable(asset.json);
                if (!result.ok) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 名士好感資料驗證失敗，沿用內建暫定值', (result as { ok: false; issues: string[] }).issues);
                }
                resolve();
            });
        });
    }

    /** 沙盤領地資料檔（PROG-2-0965）：驗證通過才覆寫清單；失敗沿用內建清單並記 log。 */
    private _loadSandtableTerritories(): Promise<void> {
        return new Promise((resolve) => {
            resources.load<JsonAsset>('data/sandtable-territories', JsonAsset, (err, asset) => {
                if (err || !asset) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 沙盤領地資料載入失敗，沿用內建清單', err);
                    resolve();
                    return;
                }
                const result = installSandtableTerritories(asset.json);
                installSandtableEffects(this._sandtableV2On() ? parseSandtableEffects(asset.json) : null);
                if (!result.ok) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 沙盤領地資料驗證失敗，沿用內建清單', (result as { ok: false; issues: string[] }).issues);
                }
                resolve();
            });
        });
    }

    /** 大廳主題（HALL-09）：節慶未啟用時維持預設畫面；節慶層的節點掛載待美術卡。 */
    private _applyHallThemeFrame(frame: HallThemeFrame): void {
        this._hallThemeFrame = frame;
        if (!frame.festivalActive) {
            return;
        }
        UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 節慶主題已啟用，但節慶層節點尚未掛載', frame.layers);
    }

    private _loadLobbyHub(): Promise<LobbyHub | null> {
        return new Promise((resolve) => {
            resources.load<JsonAsset>('data/lobby-hub', JsonAsset, (err, asset) => {
                if (err || !asset) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 大廳任務資料載入失敗', err);
                    resolve(null);
                    return;
                }
                const result = loadLobbyHub(asset.json);
                if (!result.ok) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 大廳任務資料驗證失敗', result.issues);
                    resolve(null);
                    return;
                }
                resolve(result.hub);
            });
        });
    }

    /** 任務榜、進行中、任務回報（PROG-2-12393） */
    private _missionScreensRef: MissionHallScreens | null = null;
    private get _missionScreens(): MissionHallScreens {
        return this._missionScreensRef ??= new MissionHallScreens({
            parent: this.node,
            reportParent: () => this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node,
            context: () => missionContextOf(services().session, this._missionTr),
            wallOfTheme: (theme) => this._wallOfTheme()(theme),
            extremeLeft: () => {
                const status = services().session.extremeTaskStatus(Date.now());
                return this._extremeEncounterOf(status.stageId) ? status.freeLeft + status.orders : 0;
            },
            openDetail: (missionId) => this._openHallDetailById(missionId),
            openExtreme: () => this._openExtremeTask(),
            raised: (node) => this._bringNodeToFront(node),
            boardOnTop: (on) => this._holdBanners('missions', on),
        });
    }

    /** 開啟任務榜；傳入 board 時直接切到該分頁（天下沙盤入口走 Expedition）。 */
    private _openHallBoard(board?: HallBoardKey): void {
        this._lobbyHall?.hideBubble();
        if (board) this._hallBoard?.switchBoard(board);
        if (!this._missionScreens.openBoard(board)) this._showNotOpenYet();
    }

    private _sandtableV2On(): boolean {
        return sandtableV2Enabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);
    }

    /** 本次開遊戲教過沒有（不加存檔欄位；插過旗就不再教） */
    private _sandtableGuideShown = false;

    /** 預覽版插旗頁：第 1 年不開；沒插過旗時先教一次 */
    private _openSandtableV2(table: SandtableEffectTable): void {
        const session = services().session;
        const toast = (message: string): void => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); };
        const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        if (sandtableYearLocked(session.gameTime.totalSeasonsElapsed, table)) {
            toast(services().i18n.tr('ui.sandflag.year_locked', '天下沙盤第二年才開張，今年先把家裡顧好'));
            return;
        }
        const host = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        const open = (): void => openSandtableFlagPage(host, {
            territories: sandtableTerritories(), table, stage: session.sandtableStage,
            markers: () => session.sandtableMarkerTerritories,
            nameOf: (id) => services().i18n.t(`territory.${id}.name`),
            onPlace: (id) => this._placeSandtableMarker(id),
            onToast: toast,
        }, t);
        if (this._sandtableGuideShown || session.sandtableMarkerTerritories.length > 0) { open(); return; }
        this._sandtableGuideShown = true;
        openSandtableGuide(host, open, t);
    }

    /** 天下沙盤入口：官職未達沙盤階段（S1 起於階位 3）時只提示，不開牆 */
    private _onClickOpenSandtable(): void {
        const session = services().session;
        if (!session.sandtableStage) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.sandtable_locked', '官職尚未達沙盤階段，暫時無法進入天下沙盤'), duration: 2.5 });
            return;
        }
        const table = sandtableEffectTable();
        if (table) { this._openSandtableV2(table); return; }
        const payload: SandtableTerritoryOpenPayload = {
            stage: session.sandtableStage,
            markerTerritories: session.sandtableMarkerTerritories,
            nameOf: (territoryId: string) => services().i18n.t(`territory.${territoryId}.name`),
            onPlace: (territoryId: string) => this._placeSandtableMarker(territoryId),
            seasonCard: tournamentSeasonCardLines(session.tournamentStatus(Date.now()), (id) => this._generals.find((g) => g.id === id)?.name, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)),
        };
        void services().ui.open(UIID.SandtableTerritory, payload);
    }

    /** 在領地放置沙盤標記（PROG-2-0967）：成功後存檔並刷新季度 HUD；失敗給提示 */
    private _placeSandtableMarker(territoryId: string): boolean {
        const placed = services().session.placeSandtableMarker(territoryId);
        if (!placed) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.marker_blocked', '無法在此領地放置標記'), duration: 2 });
            return false;
        }
        this._refreshSeasonHud();
        services().session.save().catch((error: unknown) => {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 沙盤標記存檔失敗', error);
        });
        return true;
    }

    private _refreshHallBoard(): void {
        this._missionScreensRef?.refresh();
        this._refreshLobbyHallMissions();
    }


    /** 目前任務牆用的 hub：任務牆換成任務服務的真實任務（PROG-2-9148）；還沒就緒時三面牆都是空的，不顯示任何設計稿任務 */
    private _hallMissionHub(base: LobbyHub): LobbyHub {
        const service = services().session.missionService;
        if (service) return boardToHub(base, service, this._wallOfTheme(), (key, ...args) => services().i18n.t(key, ...args));
        const empty = { Tasks: [], Last_Refresh_At: '' };
        return { ...base, Mission_Boards: { Military: empty, Domestic: empty, Expedition: empty } };
    }

    /** 主題 → 牆別（資料包的主題登錄）；沒登錄的主題歸內政 */
    private _wallOfTheme(): WallOfTheme {
        const themes = services().session.missionData?.themes;
        return (theme) => (themes?.get(theme)?.wall as HallBoardKey | undefined) ?? 'Domestic';
    }

    /** 任務列狀態文字：進行中為「進行中，還有 N 季・武將名」，未接取為空 */
    private _hallRowStatus(missionId: string): string {
        const service = services().session.missionService;
        const board = service?.getBoard();
        const card = board && board.ok ? findCard(board.value, missionId) : undefined;
        return card ? missionRowStatusText(card, this._hallSeason()) : '';
    }

    /** 載入通用任務資料包並綁定到 GameSession；新局或舊檔會在這裡立即產生或遷移任務 */
    private async _bindHallMissions(): Promise<boolean> {
        const gacha = this._localGachaService;
        const service = await services().bindMissionData({
            gold: () => gacha.getCurrencyAmount('gold'),
            spend: (amount) => gacha.spendCurrency('gold', amount),
            grant: (amount) => { gacha.grantCurrency('gold', amount); },
        });
        return service !== null;
    }

    /** 任務牆目前可見資料的目前季（totalSeasonsElapsed） */
    private _hallSeason(): number {
        return services().session.gameTime.totalSeasonsElapsed;
    }

    /** 派出當下：武將在牆上置頂的頭像旁說一句（台詞系統「mission_dispatch」，不通用本機預設；PROG-2-9966） */
    private async _showDispatchBubble(missionId: string, generalId: string | undefined): Promise<void> {
        if (!generalId) return;
        const text = await this._missionLineText('dispatch', generalId, undefined, this._hallSeason() + missionId.length);
        const anchor = this._lobbyHall?.activeChipOf(missionId);
        if (anchor) showAvatarBubbleText(anchor, text);
    }

    /**
     * 派出任務（執行／委任／任務牆接取共用）：成功時顯示明確的派出提示，失敗時顯示原因並回傳 false。
     * generalId 為 null 表示委任（系統依武將記憶選人）。
     */
    private async _dispatchHallMission(missionId: string, generalId: string | null): Promise<boolean> {
        const session = services().session;
        const service = session.missionService;
        if (!service) { this._showToast(this._missionText('mission.detail.toast.busy', '任務資料整理中，請稍後再試')); return false; }
        const result = await service.dispatch({
            requestId: session.nextMissionRequestId('dispatch'),
            missionId,
            generalIds: generalId === null ? 'delegate' : [generalId],
        });
        if (result.ok === false) {
            this._showToast(result.text);
            return false;
        }
        const v = result.value;
        const board = service.getBoard();
        const card = board.ok ? findCard(board.value, missionId) : undefined;
        const name = session.roster.find((g) => g.id === v.generalIds[0])?.name ?? v.generalIds[0];
        const mt = (key: string, fallback: string, ...args: Array<string | number>): string => this._missionText(key, fallback, ...args);
        const spent = [
            v.cost.grain > 0 ? mt('mission.detail.toast.cost.grain', '糧草 -{0}', v.cost.grain) : '',
            v.cost.troops > 0 ? mt('mission.detail.toast.cost.troops', '兵源 -{0}', v.cost.troops) : '',
            v.cost.gold > 0 ? mt('ui.mission.cost.gold', '金 -{0}', v.cost.gold) : '',
            v.cost.silver > 0 ? mt('ui.mission.cost.silver', '銀兩 -{0}', v.cost.silver) : '',
        ].filter((text) => text.length > 0).join(mt('mission.detail.sep', '、'));
        const duration = Math.max(1, v.returnSeason - this._hallSeason());
        services().event.emit('SHOW_TOAST', {
            message: mt(v.delegated ? 'mission.detail.toast.dispatched_delegate' : 'mission.detail.toast.dispatched',
                v.delegated ? '已派出（委任）{0}執行「{1}」，{2} 季後回報\n{3}' : '已派出{0}執行「{1}」，{2} 季後回報\n{3}',
                name, card?.title ?? missionId, duration, spent),
            duration: 3,
        });
        this._lobbyHall?.reactToDispatch((card?.difficulty ?? 'EASY') as Parameters<NonNullable<typeof this._lobbyHall>['reactToDispatch']>[0]);
        this._refreshLobbyHallTopbar();
        this._refreshLobbyHallMissions();
        void this._showDispatchBubble(missionId, v.generalIds[0]);
        return true;
    }

    /** 任務牆「接取」：用出戰主將派出（HallBoardPanelController.assign） */
    private _dispatchHallTask(taskId: string, generalId: string): Promise<boolean> {
        return this._dispatchHallMission(taskId, generalId);
    }

    /** 任務詳情的白話導讀：把「再探」「情報 N%」翻成人話（PROG-2-10068；四語系 ui.mission.jargon_guide） */
    private _missionJargonGuide(missionId: string): string {
        const detail = services().session.missionService?.getDetail(missionId, {});
        const intel = detail && detail.ok ? detail.value.intel : 0;
        const key = 'ui.mission.jargon_guide';
        const text = services().i18n.t(key, String(Math.round(intel)));
        return text === key ? `白話版：「再探」＝再派探子溜過去偷看一次（要吃糧草）；情報 ${Math.round(intel)}%＝你摸清了對方 ${Math.round(intel)}% 的底細，越高越不會踩雷。` : text;
    }

    /** 組詳情視窗用的 state（§5、§6）：直接讀任務服務的投影（PROG-2-9152）；沒有該任務時回傳 null */
    private _hallDialogStateFor(missionId: string, selectedGeneralId: string | null): MissionDialogState | null {
        const session = services().session;
        const service = session.missionService;
        const data = session.missionData;
        if (!service || !data) return null;
        return buildMissionDialogState(service, missionId, this._wallOfTheme(), {
            season: this._hallSeason(),
            stock: session.hallMissionStock(),
            reconGrainCost: data.balance.recon.grainCost,
            reconCap: data.balance.recon.cap,
            hiddenRevealIntel: data.balance.hiddenRevealIntel,
            intelBands: data.balance.intelBands,
            selectedGeneralId,
            jargonGuide: this._missionJargonGuide(missionId),
            tr: this._missionTr,
        });
    }

    /**
     * 動作之後把詳情視窗重新套上最新的任務資料（情報度、成功率、按鈕可用與原因、候選分組）。
     * 已派出的任務：已選武將顯示為執行者，內容鎖定。
     */
    private _refreshHallDialog(missionId: string, selectedGeneralId: string | null): void {
        const panel = this._missionDetailDialogPanel;
        const service = services().session.missionService;
        const next = this._hallDialogStateFor(missionId, selectedGeneralId);
        if (!panel || !service || !next) return;
        const cands = service.getCandidates(missionId);
        const board = service.getBoard();
        const card = board.ok ? findCard(board.value, missionId) : undefined;
        const patch: Parameters<LobbyMissionDetailDialogComposite['applyStatePatch']>[0] = {
            ...next,
            ...(cands.ok ? { availableGenerals: candidateOptions(cands.value, this._missionBlockLabel) } : {}),
        };
        if (next.locked && card?.executorName) patch.selectedGeneralLabel = card.executorName;
        panel.applyStatePatch(patch);
    }

    /** 任務列「詳情」：開啟任務詳情視窗，內容全部來自該筆任務（PROG-2-1007、PROG-2-9130）。 */
    private _onClickHallDetail(index: number): void {
        const task = this._hallBoard?.taskAt(index);
        if (!task) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.cell_no_mission', '此格目前沒有任務'), duration: 2.5 });
            return;
        }
        this._openHallDetailById(task.Task_ID);
    }

    /** 已派出的任務開「正在進行」，其他開詳情 */
    private _openHallDetailById(missionId: string): void {
        if (this._missionScreens.openRunning(missionId)) return;
        const session = services().session;
        const service = session.missionService;
        if (!service) {
            this._showToast(this._missionText('mission.detail.toast.busy', '任務資料整理中，請稍後再試'));
            return;
        }
        // 清單＝真實名冊全員：可派的在前；不可派者（出任務中、受傷、被囚、未畢業…）灰掉並附原因（PROG-2-9148）
        const cands = service.getCandidates(missionId);
        if (!cands.ok) { this._showToast(this._missionText('mission.detail.toast.not_found', '此任務已不存在')); return; }
        const candidates = cands.value;
        const eligible = candidates.filter((c) => c.block.length === 0);
        const lead = session.leadGeneralId;
        const selected = eligible.find((c) => c.generalId === lead) ?? eligible[0] ?? null;
        const state = this._hallDialogStateFor(missionId, selected?.generalId ?? null);
        if (!state) return;
        // 已派出的任務：視窗顯示鎖定內容，選取欄顯示執行者
        const board = service.getBoard();
        const openCard = board.ok ? findCard(board.value, missionId) : undefined;
        const lockedExecutor = state.locked ? openCard?.executorName : undefined;
        void services().ui.open(UIID.LobbyMissionDetailDialog, {
            missionId,
            state,
            availableGenerals: candidateOptions(candidates, this._missionBlockLabel),
            selectedGeneralId: lockedExecutor ? undefined : selected?.generalId,
            ...(lockedExecutor ? { selectedGeneralLabel: lockedExecutor } : {}),
            onGeneralSelected: (option) => { this._refreshHallDialog(missionId, option.id); },
            onActionSelected: (action, snapshot) => this._onHallMissionAction(action, missionId, snapshot),
        } satisfies LobbyMissionDetailDialogOpenPayload).then((opened) => { if (!opened) this._showNotOpenYet(); });
    }

    /**
     * 詳情視窗四鈕（doc_spec_1178 §6）：再探＝扣糧草 50、情報到 100；等待＝期限 +1 季、情報 +25；
     * 執行＝用所選武將派出；委任＝系統選將派出。結果一律以提示呈現；回傳 false 表示行動沒成功（先再探後執行流程用）。
     */
    private async _onHallMissionAction(action: LobbyMissionActionKey, missionId: string, snapshot: { selectedGeneralId: string | null }): Promise<boolean | void> {
        const session = services().session;
        const service = session.missionService;
        const board = service?.getBoard();
        const card = board && board.ok ? findCard(board.value, missionId) : undefined;
        if (!service || !card) { this._showToast(this._missionText('mission.detail.toast.not_found', '此任務已不存在')); return false; }
        if (card.status === 'ACTIVE') { this._showToast(missionRowStatusText(card, this._hallSeason())); return false; }
        try {
            if (action === 're-scout') {
                const result = await service.recon({ requestId: session.nextMissionRequestId('recon'), missionId });
                if (result.ok === false) { this._showToast(result.text); return false; }
                this._showToast(this._missionText('mission.detail.toast.recon_done', '再探完成，情報 +{0}，目前 {1}%', result.value.gained, result.value.intel));
                this._refreshHallDialog(missionId, snapshot.selectedGeneralId);
                this._missionDetailDialogPanel?.showIntelGain(intelGainFloatText(result.value.gained, result.value.intel, this._missionTr));
                return true;
            }
            if (action === 'wait') {
                const result = await service.wait({ requestId: session.nextMissionRequestId('wait'), missionId });
                if (result.ok === false) { this._showToast(result.text); return false; }
                this._showToast(this._missionText('mission.detail.toast.wait_done', '等待一季：期限延長，情報 +{0}，目前 {1}%', result.value.gained, result.value.intel));
                this._refreshHallDialog(missionId, snapshot.selectedGeneralId);
                this._missionDetailDialogPanel?.showIntelGain(intelGainFloatText(result.value.gained, result.value.intel, this._missionTr));
                return true;
            }
            const delegate = action === 'assign';
            const ok = await this._dispatchHallMission(missionId, delegate ? null : snapshot.selectedGeneralId);
            // 派出後視窗不關：切到鎖定狀態（情報、分支、成功率凍結，顯示預計回報季），玩家自己關閉
            this._refreshHallDialog(missionId, snapshot.selectedGeneralId);
            return ok;
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 大廳任務行動失敗', error);
            this._showToast(this._missionText('mission.detail.toast.failed', '任務行動失敗，請稍後再試'));
            return false;
        } finally {
            this._refreshHallBoard();
            this._refreshLobbyHallTopbar();
        }
    }

    private async _onClickBuyJobOrder(jobChange: JobChangeController): Promise<void> {
        try {
            await jobChange.buyOrder();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 購買轉職令失敗', error);
        } finally {
            this._refreshJobChange();
        }
    }

    /** focusGeneralId 有值＝從武將詳情頁進來，只轉該武將；沒值＝成人禮名單 */
    private _openJobChange(focusGeneralId: string | null = null): void {
        const host = this._jobChangeHost;
        if (!host || !this._jobChange) {
            this._showNotOpenYet();
            return;
        }
        this._jobChange.focusGeneral(focusGeneralId);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshJobChange();
    }

    /** 名將池 id（招賢館與傭兵試用雇用共用） */
    private async _loadHeroPoolIds(): Promise<void> {
        const gachaConfig = await this._loadDataJson<GachaConfig[]>('data/gacha-config');
        const heroPool = (Array.isArray(gachaConfig) ? gachaConfig : []).find(pool => pool.poolId === 'hero-pool');
        this._heroPoolIds = heroPool?.candidateIds ?? [];
    }

    private async _mountLobbyHall(): Promise<void> {
        const [themeConfig, fxConfig, stageLayout, stageDecor, wanderRaw, chatRaw, mapCatalog, provinceFile] = await Promise.all([
            this._loadDataJson<HallThemeConfig>('data/hall-map/hall-theme'),
            this._loadDataJson<HallSeasonFxConfig>('data/hall-map/hall-season-fx'),
            this._loadDataJson<HallStageLayout>('data/hall-map/hall-stage-spots'),
            this._loadDataJson<HallStageDecor>('data/hall-map/hall-stage-decor'),
            this._loadDataJson<unknown>('data/hall-map/hall-wander'),
            this._loadDataJson<unknown>('data/hall-map/hall-chat-lines'),
            this._loadDataJson<HallMapEventCatalog>('data/hall-map/hall-map-events'),
            this._loadDataJson<{ provinces: HallMapProvinceSource[] }>('data/hall-map/han13-provinces'),
        ]);
        const session = services().session;
        this._hallThemeConfig = themeConfig;
        const wander = parseHallWanderData(wanderRaw);
        // 內建台詞當離線底稿，本機快取（連線時同步來的新台詞）疊在上面
        const chatStore = new HallChatStore(
            parseChatBook(chatRaw) ?? { version: 0, generic: [], generals: {} },
            { get: (key) => sys.localStorage.getItem(key), set: (key, value) => sys.localStorage.setItem(key, value) },
        );
        this._hallChatStore = chatStore;
        // 台詞接口：本地底稿為準；雲端開關預設關閉，開了也只在背景同步、失敗就退回本地
        this._hallDialogue = createLobbyDialogueProvider(chatRaw, chatStore, {
            fetcher: createHttpChatBookFetcher(parseCloudDialogueConfig(chatRaw).endpoint),
        });
        // 全遊戲頭像點擊說話共用同一個台詞接口（PROG-2-9885）
        setAvatarTalkProvider(this._hallDialogue);
        const host = await this._mountPreviewScreenHost('LobbyHallHost', 'lobby-hall-screen');
        this._lobbyHallHost = host;
        mountWorldDigestEntry(host.node, this.node, () => services().session);
        this._mountKeepsakeEntry(host.node);
        // 大廳底欄與城池底欄同一套分類：點了展開城池子選單（轉蛋等入口都在裡面），不再各自直達單一功能
        const dockCategory: Record<LobbyHallDockId, LobbyCategoryId> = {
            sortie: 'sortie', generals: 'generals', domestic: 'domestic', training: 'nurture', shop: 'shop',
        };
        const dock = (id: LobbyHallDockId): void => {
            this._stopNurtureReturn();
            if (id === 'sortie') this._completeSortieHintOnTap();
            this._lobbyHall?.hideBubble();
            // 底欄第三格是「任務」（內政收進 ☰），直橫同一套：直接開任務榜，不展開城池子選單
            if (id === 'domestic') { this._cityHubCategory = null; this._refreshCityHub(); this._openHallBoard(); return; }
            if (dockCategory[id] === 'nurture') { this._openNurtureEntry(); return; }
            this._cityHubCategory = toggleCategory(this._cityHubCategory, dockCategory[id]);
            this._refreshCityHub();
        };
        // 停在大廳跨日、從大街（疊層）或背景回來：天氣對一次，不同才重畫
        this._offSkyWatch?.();
        this._offSkyWatch = watchSkyDay(() => this._lobbyHall?.refreshSkyIfChanged(), {
            returns: [
                (check) => { game.on(Game.EVENT_SHOW, check); return () => { game.off(Game.EVENT_SHOW, check); }; },
                (check) => {
                    this.node.on(Node.EventType.CHILD_REMOVED, check);
                    return () => { if (this.node?.isValid) this.node.off(Node.EventType.CHILD_REMOVED, check); };
                },
            ],
        });
        this._lobbyDock = dock;
        this._lobbyHall = new LobbyHallScreenBinder(host.node, {
            themeConfig,
            fxConfig,
            // 大廳不會關閉，右上角原本的「返回」沒有作用；改成換季入口（PROG-2-9116）
            onAdvanceSeason: () => { void this._onClickAdvanceSeason(); },
            onDock: dock,
            // 名牌顯示「請選主將」時點它直接開出征編組，在那裡指定主帥就是主將
            onNameplate: () => {
                const session = services().session;
                if (!session.roster.some((g) => g.id === session.leadGeneralId)) this._openSortieSetupFromLobby();
            },
            // 進行中任務條：點一件開該任務詳情（PROG-2-9966）
            onRunningMission: (missionId) => this._openHallDetailById(missionId),
            // Q 版武將人群（UI-2-0150）：只有毛遂自薦者與輪替的 2~3 位我方武將會在場（Issue #2135）
            stage: stageLayout && stageDecor
                ? {
                    layout: stageLayout,
                    decor: stageDecor,
                    refreshSpots: (nowSec) => { session.refreshHallSpots(nowSec, session.randomSource); },
                    cast: () => this._buildHallCast(wander),
                    nowSec: () => Date.now() / 1000,
                    wander,
                    onActorTap: (generalId) => this._onHallActorTap(generalId),
                    canPairTalk: () => this._canLobbyTalk(),
                }
                : null,
        });
        host.node.active = false;
        this._mountMoreMenu(host.node);
        this._bindSeasonPlate(host.node);
        this._mountPortraitIcons();
        this._mountRotateGate();
        this._sortieHint = this._createSortieHint(host.node);
        // 頂欄先用真資料，不讓設計稿的年季文字閃一下（PROG-2-9130）
        this._refreshLobbyHallTopbar();
        // 天下大地圖的州色與城旁標記（UI-2-0151、PROG-2-10479）
        if (mapCatalog && provinceFile?.provinces) {
            const config = { catalog: { ...mapCatalog, playerSeat: services().session.playerHallMapSeat }, provinces: provinceFile.provinces, nationName: (id: string) => nationDef(id)?.name };
            // 州歸屬依最新勢力推算（PROG-2-10479）：注入州中心與根據地，之後換季、事件後讀取即最新
            const centroids = provinceFile.provinces.filter((p) => Array.isArray(p.centroid)).map((p) => ({ id: p.id, centroid: p.centroid! }));
            services().session.setHallMapGeometry({ provinces: centroids, seats: mapCatalog.nationSeats });
            this._refreshHallMapOwners = (): void => {
                const session = services().session;
                // 天下征戰開局城主表（預設關，關著時 table 是 null，照舊用領地數分州）
                const table = publishWorldTable(worldTableView(session.playerHallMapSeat, new Set((session.rivals?.nations ?? []).filter((n) => n.fallen).map((n) => n.id))));
                this._lobbyHall?.refreshMapOwners(buildHallMapOwnerMarks(table?.provinceOwner ?? session.hallMapOwners, centroids, mapCatalog.worldMapColors ?? {}));
            };
            this._refreshHallMapOwners();
            // PROG-2-12560：大廳關閉期間累積的季事件留在總線上，重開時唯讀補一次城旁標記（不取走，讓演出端照常消費）
            this._lobbyHall?.refreshCityEvents(hallMapEventsOf(services().session.peekWorldEvents(), config));
            // 有他國來犯才有 RivalSeasonEvents；沒來犯的季度靠天下大勢季報補畫
            const feed = createSeasonMarkerFeed<HallMapSourceEvent>({
                season: () => services().session.gameTime.totalSeasonsElapsed,
                drain: () => services().session.drainWorldEvents(),
                refresh: (events) => {
                    this._refreshHallMapOwners?.();
                    this._lobbyHall?.refreshCityEvents(hallMapEventsOf(events, config));
                },
            });
            this._sessionEventUnsubscribers.push(
                services().event.on(GAME_SESSION_EVENTS.RivalSeasonEvents, (payload?: unknown) => {
                    feed((payload as RivalSeasonEventsPayload | undefined)?.events);
                }),
                services().event.on(GAME_SESSION_EVENTS.WorldSeasonReport, () => { feed(); }),
            );
        }
        // 殿內是背景才掛上來的，晚於季報／日報等彈窗；掛好後把已開的彈窗抬回殿內之上（PROG-2-11137）
        this._raisePopupsAboveHall();
    }

    /**
     * 已啟用的彈窗宿主若排在任何底層宿主（殿內、城池、選將等）之下就整批抬到最上層，看不見又擋點擊的彈窗不再發生（PROG-2-11137）。
     * 只用 setSiblingIndex 不呼叫 _bringNodeToFront，避免互相遞迴；抬完把提示條放回最上層。
     */
    private _raisePopupsAboveHall(): void {
        // 回大廳時殿內／主畫面被抬到最上層，季報信箱入口要跟著回到它們上面，否則看不到
        const entryAt = planEntryAboveBase(this._lobbyLayerChildren(), 'BtnMindMailbox');
        if (entryAt >= 0) this.node.getChildByName('BtnMindMailbox')?.setSiblingIndex(entryAt);
        const names = planPopupsAboveHall(this._lobbyLayerChildren());
        if (names.length === 0) return;
        const top = (): number => this.node.children.length - 1;
        for (const name of names) {
            this.node.getChildByName(name)?.setSiblingIndex(top());
        }
        this.node.getChildByName('ToastContainer')?.setSiblingIndex(top());
    }

    /**
     * 大廳此刻在場的武將（Issue #2135）：有任務可毛遂自薦的（頭上掛「!」）一定在場，
     * 其餘從我方擁有的武將輪替 2~3 位出來走動；沒有骨架（不會走）的武將排在後面。
     */
    private _buildHallCast(wander: HallWanderData | null): HallStageCast {
        // 舊大廳已銷毀但計時器還在：回空名單，不再碰已清空的欄位（PROG-2-9103）
        if (!this.isValid) return { generals: [], taskMarkIds: new Set<string>() };
        const session = services().session;
        // 沒有骨架也沒有 Q 版全身圖的武將不排進大廳（PROG-2-12770）；不改 hallCandidates，收藏與指派照舊
        const owned = filterStageable(session.hallCandidates().filter((c) => !isAbducted(c.id)).map(c => ({
            id: c.id,
            favorite: c.favorite,
            assigned: c.assigned,
            walkable: !!wander && spinePathFor(wander, c.id) !== null,
        })), (id) => resources.getInfoWithPath(`${chibiPathOf(id)}/texture`, Texture2D) !== null);
        // 「！」只給本季真的有任務可自薦的人（門檻與名額同任務牆）與閒置舉手的人
        // 任務牆只算一次再逐位查（逐位重算整面牆會讓大廳每 5 秒卡一次）
        const volunteerOf = this._hallBoard?.volunteerTaskLookup() ?? null;
        // 閒置武將季初舉手（QLIFE-04）：本季還沒回覆的人優先上場並掛「！」；技能與場景名稱走 i18n
        session.idleNameResolver = (kind, id) => services().i18n.t(`life.${kind}.${id}`);
        const idleIds = new Set(session.idleProposalIds());
        // 孩童點下去只講孩童閒聊（見 _onHallActorTap），不給他掛點了沒有按鈕的「！」
        const isChild = (id: string): boolean => isChildSpeaker(session.roster.find((g) => g.id === id)?.age);
        const volunteerIds = owned.filter(c => !c.assigned && !isChild(c.id) && (volunteerOf?.(c.id) || idleIds.has(c.id))).map(c => c.id);
        const plan = planHallWalkers({
            state: this._hallWalkerState,
            nowSec: Date.now() / 1000,
            owned,
            volunteerIds,
            random: session.randomSource,
        });
        this._hallWalkerState = plan.state;
        // 來訪的少年一定上場（加在最後，不擠掉自薦與舉手的人）；沒有大廳小人圖的人不在 owned 裡，加不進來
        const visitorId = this._liveYouthVisitorId();
        const castIds = visitorId && !plan.ids.includes(visitorId) && owned.some((c) => c.id === visitorId) ? [...plan.ids, visitorId] : plan.ids;
        const generals: HallStageCast['generals'] = castIds.flatMap((id) => {
            const profile = session.hallStageProfile(id);
            if (!profile) return [];
            const title = displayTitleOf(profile.title, profile.name);
            return [title ? { id, name: profile.name, title } : { id, name: profile.name }];
        });
        const taskMarks = new Set(plan.volunteerIds);
        const markStyleById = new Map<string, string>();
        // PROG-2-9610 / PROG-2-9613：大廳通用導流（晉升、媒人叩門等），挑一位在場走動的武將頭頂掛大金色「！」；
        // 已選的人還在場就沿用（輪替不換人，玩家看到的標記與點到的泡泡才是同一位）
        // 少年來訪卡例外：來訪者本人點下去就是那張卡（見 _onHallActorTap 的 visitCard），照樣可以掛
        const visitCard = this._guideQueue.peek()?.id === 'first-year-youth-visit';
        const speakers = generals.filter((g) => !isChild(g.id) || (visitCard && g.id === visitorId));
        if (this._guideQueue.hasPending && speakers.length > 0) {
            // 「！」掛在來訪者本人頭上；他上不了場（沒有圖、人不在城裡）才由在場的人代為轉告
            if (visitorId && speakers.some((g) => g.id === visitorId)) this._guideQueue.setAnchorGeneralId(visitorId);
            const anchorId = this._guideQueue.bindAnchorGeneral(speakers);
            if (anchorId) {
                this._promotionGuideGeneralId = anchorId;
                taskMarks.add(anchorId);
                markStyleById.set(anchorId, this._guideQueue.peek()?.markStyle ?? PROMOTION_MARK_STYLE);
            }
        } else if (this._pendingPromotionGuide && speakers.length > 0) {
            const kept = speakers.find(g => g.id === this._promotionGuideGeneralId);
            this._promotionGuideGeneralId = (kept ?? speakers[0]).id;
            taskMarks.add(this._promotionGuideGeneralId);
            markStyleById.set(this._promotionGuideGeneralId, PROMOTION_MARK_STYLE);
        }
        return { generals, taskMarkIds: taskMarks, markStyleById };
    }

    /**
     * 點到大廳武將：自薦中的顯示任務提案與「交給你／再議」（交給你→打開任務牆與詳情，由玩家確認接取）；
     * 其餘是聊天，依友誼挑一句，連點不重複同一句。
     */
    private _onHallActorTap(generalId: string): HallActorTapView | null {
        // 場景已銷毀（引擎會把欄位清成 null）就不處理；正常不會走到，是保留畫面殘留舊回呼的最後防線（PROG-2-9994）
        if (!this.isValid) return null;
        const session = services().session;
        const profile = session.hallStageProfile(generalId);
        if (!profile) return null;
        seeGeneralFirstMet({ session, source: services().dialogue.recruitLineSource(() => services().i18n.currentLocale), show: (text) => services().event.emit('SHOW_TOAST', { message: text, duration: 3 }), fallback: () => services().i18n.t('story.first_year_meet.fallback'), lookup: meetLookupFrom((k) => services().i18n.t(k)), isAlive: () => this.isValid }, generalId);
        // 來訪卡只有一句旁白（不含成年內容），入學下限 15 歲低於孩童線 16 歲，所以掛標記者要先接到卡
        this._liveYouthVisitorId();
        const visitCard = this._guideQueue.peek()?.id === 'first-year-youth-visit' && generalId === this._guideQueue.anchorGeneralId;
        // 孩童（未滿 16 歲）不講成年台詞：任務自薦、心智記憶、中台成年句都跳過，走孩童版短句
        if (!visitCard && isChildSpeaker(session.roster.find((g) => g.id === generalId)?.age)) {
            return { name: profile.name, text: pickChildLine(this._mindBarkTaps++, generalId === FIRST_YEAR_ENTRUSTED_CHILD.id) };
        }
        // 大廳通用導流隊列（PROG-2-9613）：若有待引導項（晉升、媒人叩門等），掛標記者優先出導流泡泡
        const activeGuide = this._guideQueue.peek();
        if (activeGuide && generalId === (this._guideQueue.anchorGeneralId ?? this._promotionGuideGeneralId)) {
            return {
                name: profile.name,
                text: activeGuide.guideSpeech,
                volunteer: {
                    acceptLabel: activeGuide.acceptLabel,
                    declineLabel: activeGuide.declineLabel,
                    onAccept: () => {
                        activeGuide.onAccept?.();
                    },
                    onDecline: () => {
                        activeGuide.onDecline?.();
                    },
                },
            };
        }
        // 晉升解鎖導流（PROG-2-9610，相容備援）
        if (this._pendingPromotionGuide && generalId === this._promotionGuideGeneralId) {
            const guide = this._pendingPromotionGuide;
            const text = guide.guideSpeech;
            const actionId = guide.primaryFeature.lobbyAction as LobbyActionId;
            return {
                name: profile.name,
                text,
                volunteer: {
                    acceptLabel: guide.acceptLabel,
                    declineLabel: guide.declineLabel,
                    onAccept: () => {
                        this._pendingPromotionGuide = null;
                        this._promotionGuideGeneralId = null;
                        this._lobbyHall?.refreshStage(Date.now() / 1000);
                        this._runCityHubAction(actionId);
                    },
                },
            };
        }
        const volunteer = this._hallBoard?.volunteerTaskFor(generalId) ?? null;
        if (volunteer) {
            const text = this._speakLobby(generalId, 'volunteer', { task: volunteer.taskTitle });
            if (text === null) return null;
            return {
                name: profile.name,
                text,
                volunteer: { onAccept: () => { this.openVolunteerTask(generalId); } },
            };
        }
        // 閒置武將提案（QLIFE-04）：准了＝整季占用並結算，下次吧＝無懲罰、同季不再問
        const idle = session.idleProposalView(generalId);
        if (idle) {
            return {
                name: profile.name,
                text: idle.text,
                volunteer: {
                    acceptLabel: idle.acceptLabel,
                    declineLabel: idle.declineLabel,
                    onAccept: () => { void this._answerIdleProposal(generalId, true); },
                    onDecline: () => { void this._answerIdleProposal(generalId, false); },
                },
            };
        }
        // 武將心智（PROG-2-9146）：有可說的記憶或心情就先說，引用玩家過去的決定；沒什麼特別想說才走一般閒聊
        const bark = session.hallMindBark(generalId, this._mindBarkTaps++);
        if (bark.text) return { name: profile.name, text: bark.text };
        // 中台 v2 台詞：本機快取有符合目前心情與好感的句子就說；同時背景補句給下次（PROG-2-9964）
        const v2 = services().dialogue.cachedLine(generalId, 'lobby-idle');
        services().dialogue.prefetch(generalId, 'lobby-idle');
        if (v2) return { name: profile.name, text: v2.text };
        const text = this._speakLobby(generalId, 'tap', {});
        return text === null ? null : { name: profile.name, text };
    }

    /** 點擊大廳武將的累計次數，當武將心智台詞的 seed（換句用，同次序同結果） */
    private _mindBarkTaps = 0;

    /**
     * 從台詞接口取一句（連點避開上一句）。台詞文字內可用 {key} 佔位，由 vars 代入。
     * 接口沒有任何可用台詞時回傳 null，呼叫端就不開泡泡。
     */
    private _speakLobby(generalId: string, event: LobbyDialogueEvent, vars: Record<string, string>): string | null {
        const dialogue = this._hallDialogue;
        if (!dialogue) return null;
        const context: LobbyDialogueContext = {
            friendship: this._hallFriendshipOf(generalId),
            period: periodOfHour(new Date().getHours()),
            event,
        };
        const key = `${generalId}:${event}`;
        const line = pickDialogueLine(dialogue.getLines(generalId, context), this._hallChatLast.get(key) ?? null, services().session.randomSource);
        if (!line) return null;
        this._hallChatLast.set(key, line.id);
        return line.text.replace(/\{(\w+)\}/g, (whole, name: string) => vars[name] ?? whole);
    }

    /** 回覆閒置武將提案：成功就顯示武將一句反應並刷新頭頂標記；準了卻因對方忙碌失敗時說明 */
    private async _answerIdleProposal(generalId: string, accept: boolean): Promise<void> {
        const result = await services().session.answerIdleProposal(generalId, accept);
        if (!this.isValid) return;
        const name = services().session.hallStageProfile(generalId)?.name ?? '';
        if (result.ok && result.reply) this._showToast(`${name}：${result.reply}`);
        else if (!result.ok && result.reason === 'quota') this._showToast(services().i18n.t('ui.idleProposal.noQuota'));
        else if (!result.ok && result.reason) this._showToast(services().i18n.t('ui.idleProposal.busy'));
        // 被拜訪者在大廳回一句（依其性別選句）
        if (result.ok && result.visitReply) {
            const vName = services().session.hallStageProfile(result.visitReply.generalId)?.name ?? '';
            this.scheduleOnce(() => { if (this.isValid) this._showToast(`${vName}：${result.visitReply!.text}`); }, 1.6);
        }
        this._lobbyHall?.refreshStage(Date.now() / 1000);
    }

    /** 武將友誼值（PROG-2-9601 PR3 接通真實第8框架友誼服務） */
    private _hallFriendshipOf(generalId: string): number {
        return FriendshipService.getInstance().get(generalId);
    }

    /**
     * 連線時同步大廳聊天台詞：fetcher 由呼叫端接伺服器（目前沒有伺服器介面，沒人呼叫）。
     * 成功就寫入本機快取，下次離線也能用；失敗或沒有新版回傳 false，不影響現有台詞。
     */
    public syncHallChatLines(fetcher: (() => Promise<unknown>) | null): Promise<boolean> {
        return this._hallChatStore ? this._hallChatStore.sync(fetcher) : Promise.resolve(false);
    }

    /** 大廳的季節（窗外背景、天氣、粒子）：開大廳與換季時都要刷新，否則停在大廳裡換季會慢一季。 */
    private _refreshLobbyHallSeason(): void {
        // 晝夜依裝置當地時間，季節依遊戲時鐘（1 春～4 冬）
        // 節慶跟隨 lobby-hub 目前主題（UI-2-0155），hall-theme.json 查不到該節慶時維持平常畫面
        this._lobbyHall?.refresh(
            services().session.gameTime.currentSeason,
            new Date().getHours(),
            hallFestivalIdOf(this._lobbyHub?.Current_Theme.Festival_Theme_ID),
        );
    }

    private _openLobbyHall(): void {
        const host = this._lobbyHallHost;
        if (!host) {
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshLobbyHallSeason();
        this._refreshLobbyHallTopbar();
        this._refreshLobbyHallMissions();
        this._lobbyHall?.openStage();
        // 新手引導未看完時維持在大堂之上（PROG-2-2222：大堂改在開場結束才開，不能蓋住引導）
        this._openingPanels?.refreshOnboarding();
        // 大堂剛啟用的這一幀 Widget 尚未對齊，下一幀再定位一次聚焦框（PROG-2-2226）
        this.scheduleOnce(() => { this._openingPanels?.refreshOnboarding(); }, 0);
        this._sortieHint?.refresh();
    }

    /** 教學結束後出征鈕脈動＋史小境一句提示；脈動節點掛在大廳底欄出征鈕下，重用不重建（PROG-2-10067） */
    /** 第一年新流程：目前這一關沒有人能出戰 */
    private _reworkSortieBarredNow(): boolean {
        // 第一年秋季前不叫人按出征：就算招到成年武將、打得了一般關卡也一樣
        const { session } = services();
        if (!openingStoryFlagged() && session.isCivilianYear() && session.gameTime.currentSeason < 3) return true;
        return services().session.isReworkSave() && this._reworkBarredLead(this._currentEncounter()) !== null;
    }

    /** 點底欄「出征」：打得了才算看過提示，否則秋季黃巾關出現時還要提示 */
    private _completeSortieHintOnTap(): void {
        if (!this._reworkSortieBarredNow()) void this._sortieHint?.complete();
    }

    private _createSortieHint(hallRoot: Node): SortieHintController {
        const pulse = new SortieHintPulseView(() => findUcufNode(hallRoot, 'lobby-hall-screen.dock-sortie') as Node | null);
        return new SortieHintController({
            onboarding: () => services().session.onboarding,
            clearedStageCount: () => services().session.clearedStageIds.length,
            // 開場面板（信、宿命轉蛋、教學）還蓋著時不提示
            // 新流程按出征會被擋的季節也不提示
            hallVisible: () => hallRoot.active && (this._openingPanels?.activeHostNodes().length ?? 0) === 0
                && this._eventModals?.isIdle() !== false // 補給畫面開著時不出聲，關了再說
                && !this._reworkSortieBarredNow(),
            setPulse: on => pulse.setPulse(on),
            say: () => { this._sayFirstGuide(hallRoot); },
            markDone: async () => {
                try {
                    await services().session.completeSortieHint();
                } catch (error) {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 出征提示存檔失敗', error);
                }
            },
        });
    }

    /** 第一次進大廳一次只出一個：傳令在播時，每日補給與橫幅（含它的暗底）都等它 */
    private _guideSpeaking = false;

    private _sayFirstGuide(hall: Node): void {
        this._guideSpeaking = true;
        this._holdBanners('sortieHint', true);
        // 用時間收尾，不靠泡泡回呼：泡泡開不起來或提早點掉，都不會卡住後面
        this.scheduleOnce(this._endFirstGuide, FIRST_GUIDE_SEC + 0.2);
        showLobbyGuideSpeech(hall, [this._year1Panel?.progressLabel?.node.parent ?? null, this._todayThreeCard?.node ?? null], services().i18n.t('ui.onboarding.sortie_hint'), FIRST_GUIDE_SEC);
    }

    private _endFirstGuide = (): void => {
        if (!this._guideSpeaking) return;
        this._guideSpeaking = false;
        try {
            this._refreshPopupAvailability(); // 先開補給（它自己會壓住橫幅）
        } finally {
            this._holdBanners('sortieHint', false);
        }
    };

    /** 大廳上的任務資訊：底欄「任務」件數與進行中任務條；任務資料沒載到時不動 */
    private _refreshLobbyHallMissions(): void {
        if (!this._hallBoard || !this._lobbyHall) return;
        const session = services().session;
        if (!session.hallMissionsReady) return;
        const boardView = session.missionService?.getBoard();
        const cards = boardView && boardView.ok ? boardView.value.missions : [];
        this._lobbyHall.setActiveMissions(buildPinnedMissions(cards, this._hallSeason()));
        this._refreshMissionBadge();
    }

    /** 牆上列的獎勵提示：任務卡目前看得到的獎勵字（情報不足為「糧草／武將經驗？」），查不到回空字串改走官階字 */
    private _rewardHintOf(missionId: string): string {
        const board = services().session.missionService?.getBoard();
        const card = board && board.ok ? findCard(board.value, missionId) : undefined;
        return card?.reward?.text ?? '';
    }


    /** 季末小報（PROG-2-10150）：節點只建一次、之後重用；規則來自 data/season-news-rules */
    private readonly _seasonNewsPopup = new SeasonNewsPopup();
    /** Season events, domestic outcomes (PROG-2-11293) and reward screens open one at a time */
    private readonly _eventModals = new LobbyEventModals({
        node: () => this.node,
        rewards: () => this._rewards(),
        season: () => services().session.gameTime.totalSeasonsElapsed,
        bringNodeToFront: (node) => this._bringNodeToFront(node),
        holdBanners: (on) => { if (!on) this._sortieHint?.refresh(); this._holdBanners('eventModals', on); },
        isBlocked: () => this._choiceWindowOpen(),
        toast: (message) => this._showToast(message),
        openPractice: (skillId) => this._openStoryPractice(skillId),
        upgradeCity: (cityId) => { void this._upgradeStoryCity(cityId); },
    });

    /** 劇情卡的「升級」：升完存檔，接著出升級那張卡 */
    private async _upgradeStoryCity(cityId: string): Promise<void> {
        const session = services().session;
        if (!session.applyCityUpgrade(cityId).ok) return;
        if (session.hasSaveService) await session.save();
        if (this.node?.isValid) this._eventModals.story(session.pendingSeasonStories());
    }

    /** 邀約卡的「前往」：直接開那項生活技能練習；關掉後接著出下一張劇情卡 */
    private _openStoryPractice(skillId: string): void {
        const panel = LifeSkillPracticePanel.open(this.node, (key, ...args) => services().i18n.t(key, ...args), () => {
            if (this.node?.isValid) this._eventModals.story(services().session.pendingSeasonStories().filter((card) => card.id.startsWith('OPENING_')));
        }, { generalId: PROTAGONIST_PRACTICE_ID, game: findSkillPlay(skillId)?.def.expGame ?? 'timing', skillId, storage: null });
        this._bringNodeToFront(panel.node);
    }

    /**
     * 現在開著的窗。有任何一個開著，事件彈窗佇列（領獎、內政成果、季事件）與自動開的窗都先排隊。
     * 這些窗的按鈕不等佇列裡的畫面，所以窗內操作發的獎勵關窗後就出，不會互卡。
     */
    /** 天下歸一的結局：打下最後一城時跳；沒看到就下次進大廳補看 */
    private _maybeShowUnification(): void {
        const session = services().session;
        const summary = session.pendingUnification();
        if (!summary || this._unificationOpen) return;
        if (this._windows.hold('unification', () => this._maybeShowUnification())) return;
        this._unificationOpen = true;
        openUnification(this.node, summary, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args), () => {
            this._unificationOpen = false;
            session.markUnificationSeen();
        });
    }

    private _unificationOpen = false;

    /** 開場邀約小卡（PROG-2-12792）：旗標開、進到「邀約」那一步、還沒關過才掛；掛上後只重排，不重建 */
    private _syncOpeningInvite(): void {
        this._syncOpeningInviteRoute();
        if (!openingStoryFlagged()) return;
        this._syncPlaceholderUpgrade();
        if (this._inviteNode?.isValid) { relayoutOpeningInviteCard(this._inviteNode); return; }
        const s = services().session;
        const visit = openingInviteVisit();
        // 本次已收過（關或跳過）不再掛；掛不掛的規則只在 inviteVisibleFromStory 一處
        if (visit.settled || !inviteVisibleFromStory(s.openingSeenDict(), visit.skipped)) return;
        const ev = s.nextOpeningStoryEvent();
        if (ev?.step !== 'invite') return;
        if (this._windows.hold('opening_invite', () => this._syncOpeningInvite())) return;
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node;
        if (!canvas?.isValid) return;
        const outcome = s.clearedStageIds.includes(OPENING_STORY_STAGE_ID) ? 'rescued' : 'escaped';
        this._inviteNode = openOpeningInviteCard(
            canvas,
            inviteModelOfHeroine(ev.heroineId, outcome, INVITE_VENUE_ID),
            () => { this._inviteNode = null; this._afterInviteClosed(); },
        );
    }

    /** 殘留進店路線清除（PM 裁定）：街道曾開又關、且沒做完豆腐 → 清路線。街道還在載入（沒開過）不清；旗標關不跑 */
    private _syncOpeningInviteRoute(): void {
        if (!openingLetterFlagged()) return;
        const s = services().session;
        const streetOpenNow = this._overlayChildren().some((c) => c.activeInHierarchy && c.name === STREET_LAYER_NODE);
        s.observeOpeningStreetOpen(streetOpenNow);
        if (shouldClearInviteRoute({ routeSet: s.openingInviteRouteSet(), streetOpenedSinceSet: s.openingStreetOpenedSinceSet(), streetOpenNow })) s.clearOpeningInviteRoute();
    }

    /** 開場邀約小卡的根節點；跳過、關閉或完成時由卡片清回 null（卡已 destroy，_openWindowIds 就不再佔格） */
    private _inviteNode: Node | null = null;

    /** 占位城市升級（路徑 2b）：大廳同步時，邀約已完成（OPENING_inviteDone）且還沒升級 → 寫 OPENING_upgrade。街道層開著時不寫（只在回大廳） */
    private _syncPlaceholderUpgrade(): void {
        if (!openingLetterFlagged()) return;
        if (this._overlayChildren().some((c) => c.activeInHierarchy && c.name === STREET_LAYER_NODE)) return;
        const s = services().session;
        // 占位：只寫 seen 鍵，沒有升級全屏；之後換成天下大地圖的城市升級
        if (nextAfterLobbySync(s.openingSeenDict(), true) === 'placeholder_upgrade') void s.markOpeningStorySeen(openingSeenId('upgrade'));
    }

    /** 占位城市升級（路徑 2a）：邀約在大廳被跳過、卡收掉之後寫；前往（進街）不寫。旗標開才跑 */
    private _afterInviteClosed(): void {
        if (!openingLetterFlagged()) return;
        const s = services().session;
        // 占位：只寫 seen 鍵，沒有升級全屏；之後換成天下大地圖的城市升級
        if (nextAfterInviteClosed(s.openingSeenDict(), true, openingInviteVisit().skipped) === 'placeholder_upgrade') {
            void s.markOpeningStorySeen(openingSeenId('upgrade'));
        }
    }

    /** 有你的信小卡（PROG-2-12794）：非模態，只在 letterHintVisible 為真時掛；不進 hold 佇列，也不擋推進一季與前往 */
    private _syncOpeningLetterHint(): void {
        if (!openingLetterFlagged()) return;
        // 自己的 id 不算擋住自己（blocked 已排除）；讀信頁開著也不掛
        const pageOpen = this._letterPageHandle !== null;
        const otherOpen = this._windows.blocked('opening_letter_hint') || pageOpen;
        const canOperate = this.node?.isValid === true && this.node.active;
        const visible = !this._letterHintDismissed && letterHintVisible(services().session.openingSeenDict(), true, otherOpen, canOperate);
        const shown = this._letterHintNode?.isValid === true;
        if (!visible) {
            if (shown) this._letterHintNode!.destroy();
            this._letterHintNode = null;
            return;
        }
        if (shown) { relayoutOpeningLetterHintCard(this._letterHintNode!); return; }
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node;
        if (!canvas?.isValid) return;
        this._letterHintNode = openOpeningLetterHintCard(canvas, {
            onOpen: () => this._openOpeningLetter(),
            onClose: () => { this._letterHintDismissed = true; },
        });
    }

    /** 有你的信小卡的根節點（卡自己收掉時 isValid 為 false）；只在可見時佔 _openWindowIds 的 opening_letter_hint */
    private _letterHintNode: Node | null = null;
    /** 本次大廳已按「稍後」收掉（不存檔；每次進大廳清回 false） */
    private _letterHintDismissed = false;
    /** 讀信頁（占位信文＋回一句選項）開著時的句柄；關閉時記 OPENING_letterRead */
    private _letterPageHandle: OpeningLetterPageHandle | null = null;

    /** 點「有你的信」：開讀信頁。信文與選項都是占位；關閉（不論有沒有選回一句）記 OPENING_letterRead */
    private _openOpeningLetter(): void {
        if (this._letterPageHandle !== null || !this.node?.isValid) return;
        const s = services().session;
        const heroineId = openingHeroineOf(s.clanUuid);
        const name = this._roster.getAll().find((g) => g.id === heroineId)?.name ?? '';
        this._letterPageHandle = mountOpeningLetterPage(this.node, {
            title: name ? `${name}的來信` : '來信',
            body: letterLineFor(heroineId),
            button: services().i18n.tr('ui.opening.letter.close', '收下'),
            reply: { options: LETTER_REPLY_OPTIONS, responseOf: letterReplyResponseOf },
            // 占位信箋樣式（貼圖之後才套用）
            paper: 'plum_petal_b',
        }, () => {
            this._letterPageHandle?.destroy();
            this._letterPageHandle = null;
            void s.markOpeningLetterRead();
        });
    }

    private _openWindowIds(): string[] {
        if (!this.node?.isValid) return [];
        const hosts: ReadonlyArray<readonly [string, { node: Node } | null | undefined]> = [
            ['prisoner', this._prisonerHost], ['daughter', this._daughterRouteHost], ['marriage', this._marriageProposalHost],
            ['jealousy', this._jealousyHost], ['ceremony', this._ceremonyHost], ['lineage', this._lineagePopup?.host],
            ['rankUnlock', this._rankUnlockHost], ['redFace', this._redFaceHost], ['offer', this._wishOffer?.openingOfferPopup?.host],
        ];
        const ids = hosts.filter(([, host]) => host?.node?.isValid === true && host.node.active).map(([id]) => id);
        if (this._battleResumePending) ids.push('battleResume');
        if (this._unificationOpen) ids.push('unification');
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node;
        for (const [id, name] of [['yearReport', 'YearReportHost'], ['yearReport', 'UiPopup:year_wrap_book'], ['factor', 'FactorFeedbackHost'], ['chronicle', 'SeasonChronicleHost']]) {
            if (canvas?.getChildByName(name)?.active === true) ids.push(id);
        }
        if (this._lordInteractionHost?.panelVisible === true) ids.push('lord');
        if (this._childGrowthPopup?.isOpen === true) ids.push('childGrowth');
        if (this._seasonWrap.isOpen) ids.push('seasonWrap');
        if (invitePopupOpen('shown', this._inviteNode?.isValid === true, this._inviteNode?.activeInHierarchy === true)) ids.push('opening_invite');
        // 有你的信小卡：只在可見時佔位（非模態；收掉即釋放）
        if (this._letterHintNode?.isValid === true && this._letterHintNode.activeInHierarchy) ids.push('opening_letter_hint');
        if (this._epiphanyCard?.asking === true) ids.push('epiphany');
        if (this._coreUx?.openDailyNode()) ids.push('daily');
        // 第一年時刻卡（歲末盤點等）開著：日報等自動窗排在它後面，不蓋上去
        if (this.node.children.some((c) => c.name.startsWith(FIRST_YEAR_MOMENT_POPUP_PREFIX))) ids.push('firstYearMoment');
        if (services().ui.isOpen(UIID.SeasonReport)) ids.push('seasonReport');
        if (!this._eventModals.isIdle()) ids.push('modals');
        if (holdsLobbyPopups(this._overlayChildren())) ids.push('subpage');
        return ids;
    }

    /** 事件彈窗佇列自己（modals）不算擋住自己 */
    private _choiceWindowOpen(): boolean {
        return this._windows.blocked('modals');
    }

    /** 換季結算後播放每個有產出的內政項目（PROG-2-11293）；同季排隊中的合併成一張 */
    private _playDomesticSeasonCues(cues: ReadonlyArray<{ taskId: DomesticTaskId; label: string; resourceLabel: string; amount: number }>): void {
        this._eventModals.domestic(cues);
    }
    /** 換季前段彈窗佇列（任務回報疊 → 季報 → 季末小報，PROG-2-11020）；換季流程進行中才有 */
    private _seasonPopupQueue: SeasonPopupQueue | null = null;
    /** 目前顯示中的前段彈窗要怎麼收起（略過全部用）；沒有可收的（例如任務回報疊）為 null */
    private _seasonPopupCloser: (() => void) | null = null;
    private readonly _seasonSkipButton = new SeasonPopupSkipButton();
    private _seasonNewsRules: SeasonNewsRules = DEFAULT_SEASON_NEWS_RULES;
    /** 三國小報頭條／吐槽池（data/season-gazette-pool）；null＝沿用固定句 */
    private _seasonGazettePool: SeasonGazettePool | null = null;

    /** 任務回報／派出台詞：先問台詞系統（本機快取或中台，限時），不通就用本機預設（i18n），玩家看不出差別 */
    private _missionLineText(kind: 'dispatch' | 'return', generalId: string, tier: HallMissionReportCard['tier'] | undefined, pick: number): Promise<string> {
        const t = (key: string) => services().i18n.t(key);
        const fallback = t(fallbackLineKey(kind, tier, pick));
        return services().dialogue.missionLine(generalId, missionContextKey(kind, tier), MISSION_LINE_TIMEOUT_MS)
            .then((line) => line ?? fallback)
            .catch(() => fallback);
    }

    /** 把這一季（或快轉累積）的回報卡合成一疊顯示，看完或全部略過才回來 */
    private async _showMissionReportStack(cards: readonly HallMissionReportCard[]): Promise<void> {
        if (cards.length === 0 || !this.node?.isValid) return;
        const fetcher = (card: HallMissionReportCard) => services().dialogue.missionLine(card.generalId, missionContextKey('return', card.tier), MISSION_LINE_TIMEOUT_MS);
        const lines: HallMissionReportCardWithLine[] = await resolveCardLines(
            cards, fetcher,
            (card, index) => services().i18n.t(fallbackLineKey('return', card.tier, index + card.missionId.length)),
        );
        if (!this.node?.isValid) return;
        await this._missionScreens.showReport(lines);
    }

    /** 一次性小卡過了這一季就不再出現：一定出，只照算連跳名額 */
    private _noteStories(cards: ReadonlyArray<{ id: string }> | undefined): void {
        for (const card of cards ?? []) lobbyPopupBudget.force(`story:${card.id}`);
    }

    /** 系統自己跳的領獎畫面（已入帳）：沒名額就只出一行提示 */
    private _autoReward(key: string, ...notices: ReadonlyArray<RewardNotice | null>): void {
        if (!notices.some((notice) => notice !== null)) return;
        if (lobbyPopupBudget.take(key)) { void this._eventModals.reward(...notices); return; }
        this._showToast(services().i18n.tr('ui.first_year.reward_quiet', '本次獎勵已入帳'));
    }

    private readonly _amiDeferred = new AmiLetterDeferred();

    /** 玩家自己要看、或欠著的名帖該補了：不受彈窗名額限制 */
    private _showAmiTenLettersNow(): void {
        lobbyPopupBudget.force('amiLetters');
        this._offerAmiTenLetters();
    }

    /** 打贏黃巾後阿米灑十封名帖（抽取與入冊在 GameSession；接口沒接上時什麼都不做） */
    private _offerAmiTenLetters(): void {
        const source = services().session as unknown as AmiLetterSource;
        const letters = amiTenLettersPending(source);
        if (!letters) return;
        // 要玩家決定的窗比名帖晚開，先幫它們佔名額
        if (this._prisoner?.hasPending()) lobbyPopupBudget.force('prisoner');
        if (services().session.victoryEpiphanyDue) lobbyPopupBudget.force('epiphany');
        if (!lobbyPopupBudget.take('amiLetters')) { this._amiDeferred.defer(); return; }
        this._eventModals.amiTenLetters(amiTenLettersJob(
            () => this.node, letters,
            async () => { await source.finishAmiLetters?.(); this._refreshLobbyHallTopbar(); },
            (error) => { UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] ami ten letters failed', error); },
        ));
    }

    /** 季節牌（大廳左上「幕府大廳」牌）點開本季效果與趕路倒數 */
    private _bindSeasonPlate(hall: Node): void {
        const plate = findUcufNode(hall, 'lobby-hall-screen.hall-title') as Node | null;
        if (!plate) return;
        const hit = mountSeasonPlateHit(plate);
        hit?.on(Node.EventType.TOUCH_END, () => {
            const session = services().session;
            this._eventModals.seasonCard(seasonPlateCard({
                time: session.gameTime, countdown: session.countdown, travel: session.travel,
                now: Date.now(), leadGeneralId: session.leadGeneralId, winterRaidDue: session.isWinterRaidDue(),
            }, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)));
        });
    }

    private readonly _zhTr: ZhTr = (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args);

    /** 同步幕府大廳頂列的資源數、官職主將與年季晝夜 */
    private _refreshLobbyHallTopbar(): void {
        if (!this._lobbyHall) return;
        this._refreshHallMapOwners?.();
        const session = services().session;
        const wallet = this._localGachaService.getWalletSnapshot();
        const leadName = session.roster.find((g) => g.id === session.leadGeneralId)?.name ?? services().i18n.tr('ui.lobby.lead.choose', '請選主將');
        const rankName = officerDisplayOf(session.officerState, null, this._zhTr).rankName || this._zhTr('ui.officer.tier_1.title', '鄉里義士');
        const hour = new Date().getHours();
        const isNight = this._hallThemeConfig
            ? resolveHallSceneTheme({ seasonIndex: session.gameTime.currentSeason, hour }, this._hallThemeConfig).daypart === 'night'
            : (hour >= 18 || hour < 6);
        // Rewards still on screen are not counted yet; their numbers roll in when collected
        const hold = this._rewardScreen?.hold;
        const shown = (res: RewardResource, actual: number): number => hold?.shown(res, actual) ?? actual;
        this._lobbyHall.setTopbar({
            gold: shown('gold', wallet.gold),
            silver: shown('silver', session.silverLedger.silverBalance()),
            gems: shown('gems', wallet.gems),
            food: shown('grain', session.military.food),
            troops: shown('troops', session.military.cityTroops),
            officerSubtitle: this._zhTr('ui.lobby.officer.lead_line', '官職 {0} · 主將 {1}', rankName, leadName),
            portraitLeadName: leadName,
            portraitOfficerLine: this._zhTr('ui.lobby.officer.faction_line', '官職 {0} · {1}', rankName, this._academyText('world.nation.player', '我軍')),
            factionName: this._academyText('world.nation.player', '我軍'),
            timeLabel: hallTimeLabelText((key, ...args) => services().i18n.t(key, ...args), session.gameTime, isNight),
        });
        this._moreButton?.refresh();
        this._refreshMissionBadge();
    }

    /** 大廳 ☰「更多」整頁（橫直屏共用）：☰ 鈕與接線（PROG-2-12439） */
    private _moreButton: LobbyMoreButton | null = null;
    private _coreUx: LobbyCoreUxWire | null = null;
    /** 培育院整頁（蓋在大廳上）與大廳底欄的接線 */
    private _nurtureHub: NurtureHubHandle | null = null;
    /** 培育院開著時被藏起來的大廳節點；關閉時還原 */
    private _lobbyDock: ((id: LobbyHallDockId) => void) | null = null;
    private _nurtureReturn: (() => void) | null = null;

    /** 直屏底欄「任務」的件數：軍務、內政未接取的任務 */
    private _portraitMissionSections(): PortraitMissionSection[] {
        const board = this._hallBoard;
        if (!board || !services().session.hallMissionsReady) return buildPortraitMissionSections([], []);
        const toRows = (key: HallBoardKey) => board.rowsFor(key)
            .filter((row) => this._hallRowStatus(row.taskId).length === 0)
            .map((row) => ({
                taskId: row.taskId,
                title: row.title,
                difficultyText: row.difficultyText,
                subText: this._rewardHintOf(row.taskId) || row.requiredRankText,
            }));
        return buildPortraitMissionSections(toRows('Military'), toRows('Domestic'));
    }

    /** 直屏面板（☰、任務清單）開著時，橫幅提示（趙雲投靠、史小境等）先排隊，全部關掉再依序播 */
    private readonly _bannerHolds = new Set<string>();
    private _holdBanners(source: string, on: boolean): void {
        const before = this._bannerHolds.size > 0;
        if (on) this._bannerHolds.add(source); else this._bannerHolds.delete(source);
        const after = this._bannerHolds.size > 0;
        if (before !== after) services().event.emit('TOAST_SUPPRESS', { on: after });
    }

    private _refreshMissionBadge(): void {
        if (!this._lobbyHall) return;
        this._lobbyHall.setDockBadge('domestic', portraitMissionBadgeCount(this._portraitMissionSections()));
    }

    /** 左側小圖示鈕（許願、勢力圖），直橫都掛 */
    private _mountPortraitIcons(): void {
        if (!this._lobbyHall) return;
        this._lobbyHall.mountPortraitIcons({
            t: (key) => services().i18n.t(key),
            onWish: () => this._openWishAltar(),
        }, () => unseenAttackCount(services().session.clanUuid), () => attackNoticeLines(services().session.clanUuid));
    }

    private _rotateGate: RotateToLandscapeOverlay | null = null;

    /**
     * 直拿時「需橫式」畫面的遮罩（總 PM 12/16）：每 0.3 秒看 Canvas 上啟用中的宿主，依 screen-orientation-tiers.json 分級；
     * 有需橫式的就蓋遮罩（只給「返回大廳」），轉橫或關掉那個畫面後自動消失。
     */
    private _mountRotateGate(): void {
        if (this._rotateGate || !peekOrientationManager()) return;
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        this._rotateGate = new RotateToLandscapeOverlay({
            canvas,
            t: (key) => services().i18n.t(key),
            onBack: () => {
                this.returnToLobbyHall();
                // 保險：返回樞紐沒關到的需橫式宿主直接收起，避免遮罩卡死
                for (const c of canvas.children) if (c.active && tierOf(c.name) === 'landscape') c.active = false;
                this._rotateGate?.hide();
            },
        });
        this.schedule(this._tickRotateGate, 0.3);
        this.schedule(this._tickOverlayRules, 0.4);
    }

    private _hallMountsDone = false;

    /** 開著時會自己換版面的宿主：不需要為它按住舊設計尺寸（否則收不到方向改變，停在舊的窄版面） */
    private _hostRebuildsOnRotate(name: string): boolean {
        // 虎符總覽不換版面，但編制頁重建時會把它收掉
        if (name === 'TallyOverviewPortrait') return true;
        // 季事件窗尺寸一變就保留內容重排（EventModalView）；按住舊版面的話，卡片會大過畫面被切掉
        if (name === 'SeasonEventHost') return true;
        if (name === 'SeasonStoryHost') return true;
        const host = this.node.scene?.getComponentInChildren(Canvas)?.node.getChildByName(name)?.getComponent(UIScreenPreviewHost);
        return !!host?.rebuildWhileVisible && host.hasPortraitVariant;
    }

    /** Installed before any mount: rotating during the opening must defer the scene reload, or the current step is lost.
     *  Top-layer-only rule (battle group): only the topmost open screen decides; opening steps still defer. */
    private _refreshLetterAfterLoad(): void {
        if (!this._battleResumePending) this._openingPanels?.refreshOpeningLetter();
    }

    /** 有沒打完的戰鬥就直接接著打，不跳詢問；true＝本次出戰到此為止（已進戰場或留在大廳） */
    private async _yieldToUnfinishedBattle(): Promise<boolean> {
        if ((await this._unfinishedGate()) === 'free') return false;
        // 這次出征到此為止：親自指揮的準備不留著，免得下次按出戰打錯場
        if (this._yearEndPrep?.personalSortie) {
            this._yearEndPrep = null;
            this._loadoutGate.reset();
        }
        return true;
    }

    private async _unfinishedGate(): Promise<UnfinishedGate> {
        if (!battleResumeEnabled()) return 'free';
        return gateUnfinishedBattle((entry) => services().scene.switchScene(SceneName.Battle, entry as IBattleEntryParams));
    }

    private async _askBattleResume(): Promise<void> {
        // 只有真的進了戰場才停；留在大廳（接不起來已收掉、戰果還沒存好）要放行，否則領獎與季事件會一直排隊
        if (await this._unfinishedGate() === 'entered') return;
        if (!this.node?.isValid) return;
        this._battleResumePending = false;
        this._openingPanels?.refreshOpeningLetter();
    }

    private _installReloadGate(): void {
        const decide = (to?: 'portrait' | 'landscape'): boolean => {
            // The reward screen hangs under the lobby node, not the canvas, so it must be counted here;
            // otherwise the design size changes under an open card and the orientation is never redone on close
            const names = this._hallHostNames();
            // Mission-family screens (reward card, mission detail, ...) lay themselves out again on a size change, so they
            // may stay open while the design size follows; the hall behind reloads once they are closed (flushPendingOrientationReload)
            const redrawing = new Set<string>();
            for (const child of this._overlayChildren()) {
                if (!child.activeInHierarchy || !redrawsOnResize(child) || redrawing.has(child.name)) continue;
                redrawing.add(child.name);
                names.push(child.name);
            }
            const rebuilds = (name: string): boolean => redrawing.has(name) || this._hostRebuildsOnRotate(name);
            // 確認窗尺寸一變會自己重建：換版面只看它底下的頁面。重載（沒帶方向）會連回呼一起丟掉，照舊擋住
            if (to) {
                for (let i = names.length - 1; i >= 0; i--) if (names[i].startsWith(confirmModalNodeName(''))) names.splice(i, 1);
            }
            // 大廳本頁閒置就直接換：背景面板還在掛也換，重載會取消排程，不必等掛完
            const move = decideHallRotation({
                hallShown: this._ready,
                openingInProgress: this._isOpeningInProgress(),
                flowBusy: this._isHallFlowBusy(),
                activeHostNames: names,
            });
            if (move !== 'rules') return move === 'switch';
            // 開場中不重載大廳（會丟掉目前步驟）；最上面那頁自己會換版面時才讓畫面跟著轉
            if (this._isOpeningInProgress()) return !!to && mayRotateDuringOpening(names, rebuilds);
            // Every open blocker re-lays itself out: apply in place. Otherwise fall back to the topmost-screen rule.
            const allRedraw = names.filter((n) => !isHallIdle([n])).every(rebuilds);
            if (to && this._hallMountsDone && allRedraw) return true;
            return to ? mayApplyHallOrientation(this._hallMountsDone, names, to, undefined, rebuilds) : this._hallMountsDone && isHallIdle(names);
        };
        this._canReloadHall = () => decide();
        setOrientationReloadGate(withWidePageReturn(() => this._overlayChildren(), (to) => {
            const ok = decide(to);
            // 換版面到重載完成之間，畫面上是舊方向版面被放大：先蓋住。蓋不蓋用跟能不能重載同一個判斷，
            // 不會重載（例如開著確認窗、更新提示）就不蓋；關掉後由 flushPendingOrientationReload 補重載
            if (to) {
                if (to === this._builtOrientation || (ok && decide())) this._coverForRotation(to);
                else this._dropRotationCover();
            }
            return ok;
        }));
    }

    private _canReloadHall: () => boolean = () => false;

    private _rotationCover: Node | null = null;
    private _builtOrientation = peekOrientation();

    /** 這次轉向（目標方向）與它的硬上限是否已到；轉回原方向才算下一次 */
    private _coverTarget: 'portrait' | 'landscape' | null = null;
    private _coverDeadline: { expired: boolean } | null = null;

    /**
     * 轉到跟這份大廳不同的方向：整面蓋住直到重載換掉場景；又轉回來就掀開。
     * 上限從這次轉向第一次蓋上起算，掀開再蓋不會重新計時，超過就不再為這次轉向蓋。
     */
    private _coverForRotation(to: 'portrait' | 'landscape'): void {
        if (to === this._builtOrientation) {
            this._coverTarget = null;
            this._dropRotationCover();
            return;
        }
        if (this._coverTarget !== to) {
            this._dropRotationCover();
            this._coverTarget = to;
            const deadline: { expired: boolean } = { expired: false };
            this._coverDeadline = deadline;
            this.scheduleOnce(() => {
                deadline.expired = true;
                if (this._coverDeadline === deadline) this._dropRotationCover();
            }, ROTATION_COVER_MAX_SEC);
        }
        if (this._coverDeadline?.expired || this._rotationCover) return;
        const parent = this.node?.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        if (!parent?.isValid) return;
        this._rotationCover = createRotationCover(parent);
    }

    private _dropRotationCover(): void {
        this._rotationCover?.destroy();
        this._rotationCover = null;
    }

    /** 轉向重載與新版重整共用：成長小事查詢中、換季彈窗兩步之間畫面看似閒置，重載會丟掉記憶體裡的年報與典禮 */
    private _isHallFlowBusy(): boolean {
        return !this._eventModals.isIdle() || this._advancingSeason || this._seasonPopupQueue !== null
            || this._seasonFlowPending || this._autoPopups !== null
            // 頓悟小卡延遲出現中重載會把這次提議洗掉
            || this._epiphanyCard?.asking === true;
    }

    /** 開賞畫面掛在大廳節點下不在畫布下，要另外算進來 */
    private _hallHostNames(): string[] {
        // 教學框不算擋住大廳：步驟記在存檔，轉向時整個大廳照常重載、框在新大廳接回（否則只有框換版面，大廳停在舊方向）
        // 轉向遮罩也不算：不然它會擋住自己在等的那次重載
        const names = this._activeCanvasHostNames().filter((n) => n !== 'OnboardingTutorialHost' && n !== ROTATION_COVER_NAME);
        if (this._rewardScreen?.isOpen) names.push('RewardScreen');
        return names;
    }

    private _isHallSafeToReload(): boolean {
        return this._ready && !this._battleResumePending && !this._isOpeningInProgress() && !this._isHallFlowBusy() && isHallIdle(this._hallHostNames())
            // 與主公互動面板不是整頁，名單看不到
            && !this._lordInteractionHost?.panelVisible
            && !this._overlayChildren().some((child) => child.activeInHierarchy && redrawsOnResize(child));
    }

    private _activeCanvasHostNames(): string[] {
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node;
        const names: string[] = [];
        if (canvas?.isValid) for (const c of canvas.children) if (c.active) names.push(c.name);
        return names;
    }

    /** 畫在大廳上的整頁與視窗：LobbyScene 節點與 Canvas 兩邊都看（新畫面掛在 Canvas 下） */
    private _overlayChildren(): readonly Node[] {
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node;
        return canvas?.isValid && canvas !== this.node ? [...this.node.children, ...canvas.children] : this.node.children;
    }

    private _year1HiddenByPanel = false;
    private _seasonNewsShowing = false;

    /**
     * 浮層讓位巡檢（第 12 版修錯 5、7）：
     * 首年目標條只在大廳本頁出現，開任何整頁（含背包、倉庫、外交等新畫面）就收起，關了再叫回來；
     * 紅顏來信被俘虜處置等視窗擋住時讓路，對方關了再補開，進大廳一次只跳一個。
     */
    private readonly _tickOverlayRules = (): void => {
        this._pumpAutoPopups();
        this._yearReport?.flush();
        this._windows.flush();
        this._resumeRolloverAfterEpiphany();
        this._retryLordVisit();
        this._offerIdleHint();
        this._syncOpeningInvite();
        this._syncOpeningLetterHint();
        const children = this._overlayChildren();
        this._syncSubpage(children);
        const panelOpen = isLobbyPanelOpen(children);
        // 培育院整頁開著時黑邊也要接上大廳背景（不算整頁遮住）；其他整頁照舊收掉
        const bleedPanelOpen = isLobbyPanelOpen(children.filter((c) => c.name !== 'NurtureHubPage'));
        syncHallBleed(this._lobbyHallHost?.node, bleedPanelOpen || this._lordInteractionHost?.panelVisible === true || children.some((c) => c.activeInHierarchy && (c.name === STREET_LAYER_NODE || coversHallBleed(c.name))));
        streetEntryGate.set('mission-screen', missionScreenOpen(children));
        const panel = this._year1Panel;
        if (panel?.node?.isValid) {
            const step = year1BarStep(panelOpen, panel.node.active, this._year1HiddenByPanel);
            if (step === 'hide') { panel.node.active = false; this._year1HiddenByPanel = true; }
            else if (step === 'show') { this._year1HiddenByPanel = false; void this._settleYear1Goals(); }
        }
        if (!panelOpen) void this._childGrowthPopup?.refreshAvailability(); // 被整頁擋下的孩子小事，關掉後補開
        const popup = this._wishOffer?.openingOfferPopup;
        if (!popup?.host) return;
        const othersOpen = children.some((c) => c !== popup.host!.node && c.activeInHierarchy && isLobbyPanelNode(c.name));
        if (popup.host.node.active && othersOpen) popup.yieldToOthers();
        else if (popup.deferred && offerMayOpen({ ready: this._ready, otherPanelOpen: othersOpen || this._windows.blocked('offer') }) && popup.tryOpen()) this._bringNodeToFront(popup.host.node);
    };

    private readonly _tickRotateGate = (): void => {
        const gate = this._rotateGate;
        if (!gate) return;
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node;
        if (!canvas?.isValid) return;
        const names = this._activeCanvasHostNames();
        // 蓋上之後才跳出確認窗、這次重載不成了：掀開，別蓋住它
        if (this._rotationCover && (!this._canReloadHall() || orientationReloadGaveUp())) this._dropRotationCover();
        // 確認窗剛關、這一拍補重載：一樣先蓋住，存檔到換場之間不露出放大的舊版面
        if (flushPendingOrientationReload()) this._coverForRotation(peekOrientation());
        // 不是經 _mountPreviewScreenHost 掛的畫面（武將詳情等）：資料檔明列 scalable 的在這裡補縮放
        if (peekOrientation() === 'portrait') {
            for (const c of canvas.children) {
                if (c.active && SCREEN_TIERS[c.name] === 'scalable' && !c.getComponent(UIScreenPreviewHost) && c.scale.x === 1) fitLandscapeHost(c);
            }
        }
        const blocking = findLandscapeOnlyHost(names, peekOrientation());
        if (blocking) gate.show(); else if (gate.isShown()) gate.hide();
    };

    /** 新畫面接大廳用的 context：每一格去哪、資料從哪取（規則在 LobbyCoreUxModel，有單元測試） */
    private _coreUxWire(): LobbyCoreUxWire {
        if (this._coreUx) return this._coreUx;
        const lookup = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        const building = (): void => { this._showToast(buildingText(lookup)); };
        /** 該畫面的宿主還沒掛好或這版沒有時，說「還在蓋」，不留死按鈕 */
        const orBuilding = (ready: () => boolean, open: () => void) => (): void => { if (ready()) open(); else building(); };
        this._coreUx = new LobbyCoreUxWire({
            node: this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node,
            session: () => services().session,
            lookup,
            bringToFront: (node) => this._bringNodeToFront(node),
            toast: (message) => this._showToast(message),
            nameOf: (id) => this._generals.find((g) => g.id === id)?.name,
            runAction: (action) => this._runCityHubAction(action),
            showLockReason: (action, lock) => this._showLockReason(action, lock),
            open: {
                prison: () => { void this._openPrisonCell(); },
                honorWall: () => this.openHonorWall(),
                rankingBoard: () => this._openRankingBoard(),
                // 更多「道場總覽」（MoreMenuModel 的 clan）：走道場瀏覽；入口旗標關時退回原世家總覽
                clan: () => { if (DOJO_ENTRY_ENABLED) this._onClickDojoBrowse(); else this.onClickSpiritFamilyOverview(); },
                battleReview: orBuilding(() => !!this._battleReviewHost && !!this._battleReview, () => this._openBattleReview()),
                settings: () => { showSettingsAbout(this.node); },
                tournament: orBuilding(() => !!this._tournamentHost && !!this._tournament, () => this._openTournament()),
            },
            prisonView: () => { const v = this._getPrisonCellPanel().entryView(); return { visible: v.visible, dot: v.visible }; },
            // 亮點條件（總 PM 12/16 核准）：內政本季還沒選；剛晉升解鎖的功能還沒點；沙盤只在剛解鎖沒點過時亮
            dotOf: (id) => {
                const session = services().session;
                const action = ({ domestic: 'domestic', recruitHall: 'recruitHall', sandtable: 'sandtable', governorHall: 'governorHall' } as const)[id as 'domestic'];
                if (action && lobbyActionLock(action, session.officerState.currentTier).locked) return false;
                const guided = !!action && this._pendingPromotionGuide?.primaryFeature.lobbyAction === action;
                if (id === 'domestic') return guided || session.domesticLog.lastSeason !== session.gameTime.totalSeasonsElapsed;
                return guided;
            },
            report: () => this._dailyReport,
            claimRevenge: () => this._claimRevenge(),
            grantGold: (amount) => { this._localGachaService.grantCurrency('gold', amount); },
            holdBanners: (on) => this._holdBanners('menu', on),
        });
        return this._coreUx;
    }

    /** ☰ 鈕：直屏與橫屏都建；按下開「更多」整頁，關掉後重判亮點 */
    private _mountMoreMenu(hallNode: Node): void {
        const wire = this._coreUxWire();
        this._moreButton = new LobbyMoreButton(hallNode, peekOrientation() === 'portrait', () => wire.hasDot(), () => { wire.openMore(); this._moreButton?.refresh(); });
        this._moreButton.mount();
    }

    /** 大廳次級覆蓋彈窗清單（切頁收起與 ESC 關閉共用） */
    private _secondaryOverlayHosts(): Array<UIScreenPreviewHost | null> {
        return [
            this._wishOffer.wishAltarHost,
            this._domesticHost,
            this._nurtureFlowHost,
            this._bondingHost,
            this._bondingProposalHost,
            this._jealousyHost,
            this._jobChangeHost,
            this._mercPanelHost,
            this._relationGraphHost,
            this._journalHubHost,
            this._generalJournalHost,
            this._battleReviewHost,
            this._tournamentHost,
            this._extremeTaskHost,
            this._codex.spiritCodexHost,
            this._scoutPanelHost,
            this._destinyShopHost,
        ];
    }

    /**
     * ESC 關最上層彈窗（PROG-2-9164，使用者 2026-11-19 裁決）：一次一層，沒有彈窗開著時不做事。
     * 彈窗清單 = 次級覆蓋彈窗 + 圖鑑／教官卡等可自行關閉的面板；最上層由節點階層順序判定（OverlayStack）。
     */
    private _onEscapeKeyUp(event: EventKeyboard): void {
        if (event.keyCode !== KeyCode.ESCAPE) return;
        requestUiBack(services().event);
    }

    /** UiBackRequested 的處理端：關最上層大廳彈窗；沒有彈窗開著回傳 false（PROG-2-11249） */
    private _closeTopLobbyOverlay(): boolean {
        // 確認窗蓋在最上面：返回鍵只取消它，底下面板不動
        if (this._cancelWineBond) {
            this._cancelWineBond();
            return true;
        }
        const hosts = [
            ...this._secondaryOverlayHosts(),
            this._mentorCardHost,
            this._records.galleryHost,
            this._codex.spiritCardDetailHost,
            this._spiritFamilyOverviewHost,
            this._deckSelect?.host,
            this._leadSelect?.host,
            this._childGrowthPopup?.host,
        ];
        const byId = new Map<string, () => void>();
        const candidates: OverlayCandidate[] = [];
        const targets = [
            ...hosts.flatMap((host) => (host?.node?.isValid ? [{ node: host.node, close: () => { host.node.active = false; } }] : [])),
            ...(this._missionScreensRef?.backTargets() ?? []),
            ...(this._nurtureHub ? [{ node: this._nurtureHub.node, close: () => this._closeNurtureHub() }] : []),
        ];
        for (const target of targets) {
            const node = target.node;
            const order: number[] = [];
            for (let cur: Node | null = node; cur?.parent; cur = cur.parent) order.unshift(cur.getSiblingIndex());
            byId.set(node.uuid, target.close);
            candidates.push({ id: node.uuid, active: node.activeInHierarchy, order });
        }
        const top = pickTopOverlay(candidates);
        if (!top) return false;
        byId.get(top.id)!();
        return true;
    }

    /** 切換功能頁面或回到主政廳前，統一收起所有大廳次級覆蓋彈窗，避免遮擋或攔截點擊 */
    private _closeSecondaryOverlayHosts(): void {
        for (const host of this._secondaryOverlayHosts()) {
            if (host?.node?.isValid) host.node.active = false;
        }
        this._missionScreensRef?.closeAll();
        this._rivalWire?.closeAll();
        this._storageWire?.closeAll();
        this._journalHubReturn = false;
        this._seasonPassPanel?.setOpen(false);
        this._clanShrine?.setOpen(false);
        this._codex.closeUltimateCodex();
    }

    /** 生活層資料（只為了招賢館傳聞的所在地）；載不齊就回 null，傳聞改說不帶地點的句子 */
    private _loadLifeDataForRecruit(): Promise<LifeData | null> {
        this._lifeDataForRecruit ??= Promise.all([
            this._loadDataJson<LifeData['profiles']>('data/life-profile'),
            this._loadDataJson<LifeData['factors']>('data/life-factors'),
            this._loadDataJson<LifeData['scenes']>('data/life-scenes'),
            this._loadDataJson<LifeData['roster']>('data/life-roster'),
        ]).then(([profiles, factors, scenes, roster]) => (profiles && factors && scenes && roster
            ? { profiles, factors, scenes, roster, energy: DEFAULT_LIFE_ENERGY } as LifeData : null)).catch(() => null);
        return this._lifeDataForRecruit;
    }

    private async _openRecruitPage(): Promise<void> {
        if (this._recruitPage?.isOpen) return;
        const session = services().session;
        const lifeData = await this._loadLifeDataForRecruit();
        const lookup = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        const snapshot = lifeData ? lifeSnapshotNow(lifeData, session.gameTime.totalSeasonsElapsed + 1, slotFromHour(new Date().getHours())) : null;
        const gacha = this._localGachaService;
        const host = createRecruitHost({
            heroPoolIds: () => this._heroPoolIds,
            generals: () => this._generals,
            rosterIds: () => session.roster.map((g) => g.id),
            heldIds: () => services().session.heldPrisonerIds(),
            gold: () => gacha.getCurrencyAmount('gold'),
            spendGold: (amount) => gacha.spendCurrency('gold', amount),
            addGenerals: (generals) => session.addGenerals(generals),
            officer: () => { const o = session.officerState; return { tier: o.currentTier, exp: o.officerExp }; },
            rescueLastMs: () => session.dungeonRescueRefreshedAtMs,
            performRescue: async (nowMs) => {
                const result = await session.performDungeonRescue(nowMs);
                return result.ok
                    ? { ok: true, outcome: result.outcome, general: result.general, qualityTag: femaleSourcePresentationOf(result.source)?.qualityTag ?? '' }
                    : { ok: false, remainingMs: result.remainingMs };
            },
            now: () => Date.now(),
            lookup,
            areaOf: lifeAreaOf(snapshot, lookup),
            openGeneral: (id) => { const config = this._generals.find((g) => g.id === id); if (config) void this._openGeneralDetailDirect(config); },
            openOfficer: () => { this._officerPanels?.setPageOpen(true); },
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 3 }); },
        });
        const parent = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        this._recruitPage?.node.destroy();
        this._recruitPage = new RecruitPage(parent, {
            ...host,
            bringToFront: (node) => this._bringNodeToFront(node),
            onError: (error) => {
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 招賢館操作失敗', error);
                services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.op_failed', '操作失敗')), duration: 2.5 });
            },
        });
        this._recruitPage.open();
    }

    /** 官職不到時，招賢館頁自己顯示「還沒開放」 */
    private _openRecruitHall(): void {
        void this._openRecruitPage();
    }

    /** 臉部標記（general-avatar-crops.json crops[id].face），六框立繪對齊用；只載一次 */
    private _loadFaceMarks(): Promise<Record<string, FaceMarks>> {
        this._faceMarks ??= this._loadDataJson<{ crops?: Record<string, { face?: FaceMarks }> }>('data/general-avatar-crops')
            .then((data) => {
                const out: Record<string, FaceMarks> = {};
                for (const [id, crop] of Object.entries(data?.crops ?? {})) if (crop.face) out[id] = crop.face;
                return out;
            })
            .catch(() => ({}));
        return this._faceMarks;
    }

    /** 六框全身立繪（PROG-2-1126）：臉高統一、眼睛同高、臉置中；框外裁掉。沒立繪的用剪影頭像。 */
    /** 關窗時還掉卡框立繪；序號往前推，還在載的那批回來也不會再套上去 */
    private _dropFramePortraits(prefix: string, host: UIScreenPreviewHost | null | undefined, ids: readonly string[]): void {
        this._avatarSeq.set(prefix, (this._avatarSeq.get(prefix) ?? 0) + 1);
        for (const id of ids) dropSpriteBorrow(host?.binder?.getSprite(id));
    }

    private _applyFramePortraits(
        binder: NonNullable<UIScreenPreviewHost['binder']>,
        prefix: string,
        keys: readonly string[],
        nodeIds: (i: number) => readonly [mask: string, portrait: string] = (i) => [`frame${i}Mask`, `frame${i}Portrait`],
        spec: PortraitFrameSpec = PORTRAIT_FRAME_SPEC,
        fillSilhouette = false,
        alignBody = false,
        loadPortrait?: (key: string) => Promise<SpriteFrame | null>,
    ): void {
        const seq = (this._avatarSeq.get(prefix) ?? 0) + 1;
        this._avatarSeq.set(prefix, seq);
        keys.forEach((key, i) => {
            const [maskId, portraitId] = nodeIds(i);
            const holder = binder.getNode(maskId);
            const sprite = binder.getSprite(portraitId);
            if (!holder || !sprite) return;
            if (!holder.getComponent(Mask)) holder.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
            bindAvatarTalk(holder, key.replace(/_portrait$/, '').replace(/_/g, '-'));
            // 換成另一位：新圖載完前不顯示上一位或版面預設的剪影（issue #2086：孫策甘寧同圖、張飛「?」）
            const slot = `${prefix}:${i}`;
            if (this._portraitSwap.begin(slot, key)) {
                this._portraitSwap.clear(slot);
                sprite.enabled = false;
            }
            void (async () => {
                const id = key.replace(/_portrait$/, '').replace(/_/g, '-');
                const [portrait, marks, headBounds, bodyCenters] = await Promise.all([loadPortrait ? loadPortrait(key) : borrowInto(sprite.node, () => borrowGeneralPortrait(key)), this._loadFaceMarks(), this._loadPortraitBounds(), alignBody ? this._loadBodyCenters() : Promise.resolve(null)]);
                const bounds = alignBody ? mergeBodyCenters(headBounds, bodyCenters) : headBounds;
                // 這一格已換人就停手：過期的呼叫再借一次，會把新的那次作廢
                if (seq !== this._avatarSeq.get(prefix) || !sprite.isValid) return;
                const frame = portrait ?? await borrowInto(sprite.node, () => borrowGeneralAvatar(key));
                if (seq !== this._avatarSeq.get(prefix) || !sprite.isValid) return;
                // 真的沒有任何圖：才露出版面預設的剪影
                if (!frame) { sprite.enabled = true; return; }
                sprite.trim = false;
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                sprite.spriteFrame = frame;
                const size = frame.originalSize;
                // 沒立繪：剪影頭像放在頭部位置，不拉成全身比例
                // 優先用頭頂量測資料：每位頭頂同高、身高同比例（PROG-2-9156）；沒量測才退回臉部標記
                const headRef = portrait ? buildPortraitHeadReference(bounds, spec) : null;
                const headFit = headRef && bounds[id] ? fitPortraitByHead(bounds[id], headRef, spec, alignBody) : null;
                const place = portrait
                    ? headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)
                    : fillSilhouette
                        ? fitSilhouetteToFrame(size.width, size.height, spec.frameWidth, spec.frameHeight)
                        : { width: 200, height: 200, x: 0, y: spec.frameHeight / 2 - 40 - 100 };
                sprite.node.getComponent(UITransform)?.setContentSize(place.width, place.height);
                sprite.node.setPosition(place.x, place.y);
                sprite.enabled = true;
                this._portraitSwap.shown(slot, key);
            })();
        });
    }

    /** 列表左側的圓形小人頭；路徑規則在 data/general-art-paths.json（正式頭像 → 自動裁切 → 剪影） */
    private _applyRowAvatars(binder: NonNullable<UIScreenPreviewHost['binder']>, prefix: string, ids: readonly string[]): void {
        const seq = (this._avatarSeq.get(prefix) ?? 0) + 1;
        this._avatarSeq.set(prefix, seq);
        ids.forEach((id, i) => {
            const holder = binder.getNode(`${prefix}AvatarMask${i}`);
            const sprite = binder.getSprite(`${prefix}Avatar${i}`);
            if (!holder || !sprite) return;
            if (!holder.getComponent(Mask)) holder.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
            bindAvatarTalk(holder, id);
            void borrowInto(sprite.node, () => borrowGeneralAvatar(id)).then((frame) => {
                if (frame && seq === this._avatarSeq.get(prefix) && sprite.isValid) {
                    sprite.spriteFrame = frame;
                    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                }
            });
        });
    }

    /**
     * 外交・出征畫面（PROG-2-1088）：以 UCUF JSON（rival-diplomacy-screen）執行期組裝。
     * 邦交與自動戰鬥規則在 RivalNations，這裡只綁按鈕、套 view；他國來犯的結算用大廳提示條（點了才收）。
     */
    private async _mountRivalDiplomacy(): Promise<void> {
        const gacha = this._localGachaService;
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, (payload: SeasonAdvancedPayload) => {
                // 換季開場提示（遊戲時間系統 §G，PROG-2-1718）：先於來犯、離隊提示
                if (payload?.advance) {
                    const message = seasonStartText((key, ...args) => services().i18n.t(key, ...args), payload.advance.current);
                    services().event.emit('SHOW_TOAST', { message, duration: 3 });
                }
                // 季度治理報告與治理事件（領地治理 §G，PROG-2-1773）
                if (payload?.autoDomestic) services().event.emit('SHOW_TOAST', { message: autoDomesticLine((key, ...args) => services().i18n.t(key, ...args.map(String)), payload.autoDomestic), duration: 4 });
                if (payload?.governanceReport) services().event.emit('SHOW_TOAST', { message: payload.governanceReport, duration: 3 });
                const outcomeCues = seasonOutcomeCues(payload);
                const inWrap = (this._advancingSeason || this._fastForwarding) && this._seasonWrap.takeDomestic(outcomeCues);
                if (outcomeCues.length && !inWrap) this._playDomesticSeasonCues(outcomeCues);
                if (payload?.governanceEventLine) services().event.emit('SHOW_TOAST', { message: payload.governanceEventLine, duration: 3 });
                // 年度月旦評放榜（血統傳承 G4 §G，PROG-2-1803）
                for (const message of payload?.yuedanLines ?? []) services().event.emit('SHOW_TOAST', { message, duration: 4 });
                for (const message of payload?.nursingLines ?? []) services().event.emit('SHOW_TOAST', { message, duration: 4 });
                if (payload?.clanStipendLine) services().event.emit('SHOW_TOAST', { message: payload.clanStipendLine, duration: 4 });
                // 立春子嗣天象（doc_spec_0312 §2，PROG-2-2106）
                for (const message of payload?.omenLines ?? []) services().event.emit('SHOW_TOAST', { message, duration: 4 });
                // 糧草告急（經濟 §G）、囚犯交出傳家寶（道具 §G，PROG-2-1774）
                if (payload?.foodLowLine) services().event.emit('SHOW_TOAST', { message: payload.foodLowLine, duration: 3 });
                for (const line of payload?.prisonTreasureLines ?? []) services().event.emit('SHOW_TOAST', { message: line, duration: 3 });
                const attackLines = (payload?.rivalBattles ?? []).map((battle) => attackToastText((key, line) => services().i18n.t(key, line), battle.lines[2]));
                noteSeasonAttacks(services().session.clanUuid, attackLines, this._fastForwarding);
                this._lobbyHall?.refreshMapAlert();
                for (const battle of payload?.rivalBattles ?? []) {
                    if (battle.goldReward > 0) gacha.grantCurrency('gold', battle.goldReward);
                }
                const mercName = (uid: string): string => {
                    const merc = services().session.mercenaries.mercenaries.find((m) => m.uid === uid);
                    return this._generals.find((g) => g.id === merc?.generalId)?.name ?? services().i18n.tr('ui.lobby.name.mercenary', '傭兵');
                };
                // 試用第 3 日對話（傭兵 §G 日常互動，PROG-2-1771）
                for (const uid of payload?.mercenaryDayThree ?? []) {
                    services().event.emit('SHOW_TOAST', { message: this._oathText('dayThreeLine', mercName(uid)), duration: 3 });
                }
                // 插畫第 4 階段「信任」（留存 §G，PROG-2-1777）
                for (const uid of payload?.mercenaryTrust ?? []) {
                    services().event.emit('SHOW_TOAST', { message: this._oathText('trustLine', mercName(uid)), duration: 3 });
                }
                // 傭兵試用期滿離隊告別（傭兵 §G 退場告別，PROG-2-1154、PROG-2-1771）
                for (const uid of payload?.mercenaryDepartures ?? []) {
                    const farewellId = services().session.mercenaries.mercenaries.find((m) => m.uid === uid)?.generalId;
                    void this._recruitLineToast(farewellId, 'farewell_short').then((line) => services().event.emit('SHOW_TOAST', { message: line ?? this._oathText('farewellLine', mercName(uid)), duration: 3 }));
                }
                if (payload?.matchmakerOfferNotice) {
                    this._enqueueMatchmakerGuide(payload.matchmakerOfferNotice);
                }
                this._refreshMercenaryPanel();
            }),
        );
    }

    /** 結緣媒人導流排入大廳隊列（PROG-2-9613） */
    private _enqueueMatchmakerGuide(notice: MatchmakerOfferNotice): void {
        const isFirst = notice.promptType === 'first-visit';
        const fallbackSpeech = isFirst ? MATCHMAKER_FIRST_VISIT_SPEECH : MATCHMAKER_SPRING_VISIT_SPEECH;
        const key = isFirst ? 'MATCHMAKER_FIRST_VISIT_SPEECH' : 'MATCHMAKER_SPRING_VISIT_SPEECH';
        const speech = services().i18n.t(key, fallbackSpeech);
        this._guideQueue.enqueue({
            id: 'matchmaker-guide',
            priority: 'matchmaker',
            markStyle: PROMOTION_MARK_STYLE,
            guideSpeech: speech,
            acceptLabel: services().i18n.t('MATCHMAKER_ACTION_ACCEPT', '立即相看'),
            declineLabel: services().i18n.t('MATCHMAKER_ACTION_DECLINE', '稍後再議'),
            actionId: 'family-matchmaker',
            payload: notice,
            onAccept: () => {
                this._guideQueue.dequeue('matchmaker-guide');
                this._lobbyHall?.refreshStage(Date.now() / 1000);
                this._openMatchmakerDialog(notice);
            },
            onDecline: () => {
                this._guideQueue.dequeue('matchmaker-guide');
                this._lobbyHall?.refreshStage(Date.now() / 1000);
            },
        });
        this._lobbyHall?.refreshStage(Date.now() / 1000);
    }

    private _openMatchmakerDialog(notice: Pick<MatchmakerOfferNotice, 'promptType'>): void {
        const session = services().session;
        // 用當下的狀態開窗：通知排隊期間名額、家主都可能變了
        const offer = session.matchmakerOffer();
        if (!offer.open) {
            this._showToast(session.isAdultHousehold() ? offer.notice : this._householdNoticeText());
            return;
        }
        const price = session.familyConfig?.matchmakerPrice ?? 100;
        const presenter = new MatchmakerDialogPresenter({
            promptType: notice.promptType,
            candidates: offer.candidates,
            price,
            silverBalance: session.silverLedger.silverBalance(),
            remainingOffers: offer.remaining,
            onEnroll: async (pickIndex) => {
                const res = await session.spouseHost.enrollMatchmaker(pickIndex);
                if (res.ok) {
                    this._showToast(services().i18n.tr('ui.lobby.toast.bond_formed', '良緣締結！{0}已成為主公家眷。', res.generalId ? (session.roster.find((g) => g.id === res.generalId)?.name ?? '') : ''));
                    this._refreshWalletPreviewState();
                } else if (!session.isAdultHousehold()) {
                    this._showToast(this._householdNoticeText());
                } else if (res.reason === 'silver-low') {
                    this._showToast(services().i18n.tr('ui.lobby.toast.dowry_insufficient', '家族銀兩不足，媒婆說她不賒帳'));
                } else if (res.reason === 'cap-reached') {
                    this._showToast(services().i18n.tr('ui.matchmaker.full', '家中眷屬已滿，這回沒能成親'));
                }
                return res;
            },
            onGotoCommerce: () => {
                this._runCityHubAction('hallBoard');
            },
        });
        const popup = openMatchmakerDialog(this.node, presenter, (key, ...args) => services().i18n.t(key, ...args));
        if (!popup) this._showToast(services().i18n.tr('ui.matchmaker.none', '這回沒有合適的人選，改日再來'));
    }

    /** 預覽入口（外交畫面 QA 截圖）：直接開啟外交新畫面 */
    public previewRivalDiplomacy(): void {
        this._openRivalDiplomacy();
    }

    private _offerRivalProposal(notice: string): boolean {
        if (!notice.endsWith(PROPOSAL_REPLY_HINT)) return false;
        const pending = pendingRivalProposal(services().session.rivals);
        if (!pending) return false;
        this._eventModals.proposal(
            rivalProposalCard(pending, this._zhTr),
            () => pendingRivalProposal(services().session.rivals)?.nationId === pending.nationId,
            () => { this._openRivalDiplomacy(); },
        );
        return true;
    }

    private _openRivalDiplomacy(): void {
        this._rivalUx().openDiplomacy();
    }

    /** 外交、征伐、太守府新畫面的大廳 context（資料與動作的規則在 LobbyRivalModel，有單元測試） */
    private _rivalUx(): LobbyRivalWire {
        if (this._rivalWire) return this._rivalWire;
        const gacha = this._localGachaService;
        this._rivalWire = new LobbyRivalWire({
            node: this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node,
            session: () => services().session,
            lookup: (key, ...args) => services().i18n.t(key, ...args),
            bringToFront: (node) => this._bringNodeToFront(node),
            nameOf: (id) => this._generals.find((g) => g.id === id)?.name,
            gold: () => gacha.getCurrencyAmount('gold'),
            spendGold: (amount) => gacha.spendCurrency('gold', amount),
            grantGold: (amount) => { gacha.grantCurrency('gold', amount); },
            random: Math.random,
            openDomestic: () => this._openDomestic(),
            commandSortie: (nationId) => this._startPersonalSortie(nationId),
            refresh: () => { this._refreshWalletPreviewState(); this._refreshCityHub(); },
        });
        return this._rivalWire;
    }

    /** 打聽到下一季有人衝著你來：內政畫面的提醒行（?intelEcho=1） */
    private _intelWarningLine(): string | null {
        if (!intelEchoFlagged()) return null;
        const session = services().session;
        const names = Object.entries(intelEchoes(session.intelMemo, session.nextSeasonIndex))
            .filter(([, tone]) => tone === 'hostile').map(([id]) => nationDef(id)?.name ?? id);
        return names.length ? services().i18n.tr('ui.intel.echo_domestic', '探子回報：{0}下一季衝著你來', names.join('、')) : null;
    }

    private _openDomestic(): void {
        const host = this._domesticHost;
        if (!host) {
            this._showNotOpenYet();
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        // 上次可能是被返回鍵直接收起，選人列先關掉
        this._domestic?.close();
        this._refreshDomestic();
    }

    private _closeDomestic(): void {
        this._domestic?.close();
        if (this._domesticHost) {
            this._domesticHost.node.active = false;
        }
    }

    /** 沒開著就不重畫，免得背後載頭像 */
    private _refreshDomestic(): void {
        if (this._domesticHost?.node.active) this._domestic?.refresh();
    }

    private _closeJobChange(): void {
        if (this._jobChangeHost) {
            this._jobChangeHost.node.active = false;
        }
        this._jobChange?.focusGeneral(null);
        this._refreshCharacterDs3JobChange();
    }

    private _refreshJobChange(): void {
        const binder = this._jobChangeHost?.binder;
        if (!binder || !this._jobChange) {
            return;
        }
        applyFlowView(binder, this._jobChange.getFlowView());
    }

    private async _onClickConfirmJob(): Promise<void> {
        if (!this._jobChange) {
            return;
        }
        try {
            await this._jobChange.confirm();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 轉職失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.job_change', '轉職失敗')), duration: 2.5 });
        } finally {
            this._refreshJobChange();
            this._refreshCharacterDs3JobChange();
        }
    }

    private async _openBondingSetup(): Promise<void> {
        const host = this._bondingHost;
        if (!host || !this._bonding) {
            this._showNotOpenYet();
            return;
        }
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshBondingSetup();
        await this._bonding.open();
        this._refreshBondingSetup();
    }

    /** 彈窗右下角的找人鈕（共用 LifeFindButton）：點了先關自己的彈窗，再走大街找人 */
    private _mountFindPersonButton(host: Node, closeSelf: () => void, bottomReserve = 0): LifeFindButtonHandle | null {
        if (host.getChildByName('LifeFindButton')) return null;
        const size = host.getComponent(UITransform);
        return LifeFindButton.mount(host, size?.width || 1920, size?.height || 1080, {
            t: (key) => services().i18n.t(key),
            bottomReserve,
            onTap: () => {
                closeSelf();
                void openStreetFindPerson(this.node);
            },
        });
    }

    /** Detail panel find button: visible only on the Bloodline main tab while the dojo page is shown */
    private _refreshDetailFindButton(dojoPageShown?: boolean): void {
        if (dojoPageShown !== undefined) this._detailDojoPageShown = dojoPageShown;
        const mainTab = this._detailPanel?.activeTab ?? null;
        this._detailFindButton?.setVisible(isDetailFindButtonVisible(mainTab, this._detailDojoPageShown));
    }

    private _closeBondingSetup(): void {
        const wasOpen = this._bondingHost?.node.active === true;
        if (this._bondingHost) {
            this._bondingHost.node.active = false;
        }
        // 配對完成關窗回大廳：待產當季的家庭小事件在這裡補開（走同一個 open，不重抽、不重複開；PROG-2-10334）
        if (wasOpen) void this._childGrowthPopup?.open();
    }

    private _refreshBondingSetup(): void {
        const binder = this._bondingHost?.binder;
        if (!binder || !this._bonding) {
            return;
        }
        if (this._bondingHost?.node.active) this._bonding.announcePairWarning();
        const view = this._bonding.getView();
        applyFlowView(binder, view);
        this._syncTreePanel(this._fatherTree, view.fatherId);
        this._syncTreePanel(this._motherTree, view.motherId);
        // 父母大頭照、名士批語小頭像（PROG-2-1131）
        const avatars: Array<[mask: string, sprite: string, id: string | null]> = [
            ['fatherAvatarMask', 'fatherAvatar', view.fatherId],
            ['motherAvatarMask', 'motherAvatar', view.motherId],
            ...view.sageIds.map((id, i): [string, string, string] => [`sageIcon${i}Mask`, `sageIcon${i}`, id]),
        ];
        const seq = (this._avatarSeq.get('bonding') ?? 0) + 1;
        this._avatarSeq.set('bonding', seq);
        for (const [maskId, spriteId, id] of avatars) {
            const holder = binder.getNode(maskId);
            const sprite = binder.getSprite(spriteId);
            if (!holder || !sprite || !id) continue;
            if (!holder.getComponent(Mask)) holder.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
            bindAvatarTalk(holder, id);
            void borrowInto(sprite.node, () => borrowGeneralAvatar(id)).then((frame) => {
                if (!frame || seq !== this._avatarSeq.get('bonding') || !sprite.isValid) return;
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                sprite.spriteFrame = frame;
            });
        }
    }

    /** 在版面節點上掛 BloodlineTreePanel，並把 Gen1~3 容器接上；找不到節點時回傳 null（不擋畫面） */
    private _mountTreePanel(root: Node, nodeName: string): BloodlineTreePanel | null {
        const treeRoot = this._findChildByName(root, nodeName);
        if (!treeRoot) return null;
        let panel = treeRoot.getComponent(BloodlineTreePanel);
        if (!panel) panel = treeRoot.addComponent(BloodlineTreePanel);
        panel.gen3Container = this._findChildByName(treeRoot, 'Gen3Container');
        panel.gen2Container = this._findChildByName(treeRoot, 'Gen2Container');
        panel.gen1Container = this._findChildByName(treeRoot, 'Gen1Container');
        panel.clear();
        return panel;
    }

    private _syncTreePanel(panel: BloodlineTreePanel | null, uid: string | null): void {
        if (!panel) return;
        if (uid) {
            void panel.loadForGeneral(uid);
        } else {
            panel.clear();
        }
    }

    private _findChildByName(root: Node, name: string): Node | null {
        for (const child of root.children) {
            if (child.name === name) return child;
            const found = this._findChildByName(child, name);
            if (found) return found;
        }
        return null;
    }

    private async _onClickConfirmBond(): Promise<void> {
        if (!this._bonding) {
            return;
        }
        try {
            const result = await this._bonding.confirm();
            if (result.outcome === 'conceived' && result.child) {
                // 血統提示（血統理論 §G、§H，PROG-2-1775）：通知欄只有一行，改用 toast
                for (const message of bloodlineBirthLines(
                    result,
                    (uid) => services().breeding.ancestorName(uid),
                    (key, ...args) => services().i18n.t(key, ...args),
                )) {
                    services().event.emit('SHOW_TOAST', { message, duration: 3 });
                }
                // 結緣的動態關係（夫妻、親子）：KIN-06，有新增才自動存檔
                await services().session.recordBreedingRelations(result.father.id, result.mother.id, result.child.id);
                // 子嗣加入名冊：出戰清單與培育畫面跟著刷新
                this._refreshLeadSelect();
                this._refreshNurtureFlow();
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 結緣失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.bonding', '結緣失敗')), duration: 2.5 });
        } finally {
            this._refreshBondingSetup();
        }
    }

    /**
     * 名士占卜畫面：以 UCUF JSON（sage-oracle-screen）執行期組裝，從結緣畫面開啟並預選父方。
     * 挑對象、換名士、求籤令檢查都在 SageOracleController（純邏輯），這裡只綁按鈕、套 view。
     */
    private async _mountSageOracle(): Promise<void> {
        const oracle = new SageOracleController({
            roster: { getAll: () => services().session.roster },
            session: services().session,
            breeding: services().breeding,
        });
        this._oracle = oracle;

        this._oracleHost = await this._mountPreviewScreenHost('SageOracleHost', 'sage-oracle-screen', [
            { buttonId: 'btnCloseOracle', handler: () => { this._closeSageOracle(); } },
            { buttonId: 'btnPrevTarget', handler: () => { oracle.cycleTarget(-1); this._refreshSageOracle(); } },
            { buttonId: 'btnNextTarget', handler: () => { oracle.cycleTarget(1); this._refreshSageOracle(); } },
            { buttonId: 'btnPrevSage', handler: () => { oracle.cycleSage(-1); this._refreshSageOracle(); } },
            { buttonId: 'btnNextSage', handler: () => { oracle.cycleSage(1); this._refreshSageOracle(); } },
            { buttonId: 'btnDivine', handler: () => { void this._onClickDivine(); } },
            { buttonId: 'btnPredict', handler: () => { void this._onClickPredict(); } },
        ]);

        const refresh = (): void => { this._refreshSageOracle(); };
        const event = services().event;
        this._sessionEventUnsubscribers.push(
            event.on(GAME_SESSION_EVENTS.SeasonAdvanced, refresh),
            event.on(GAME_SESSION_EVENTS.Loaded, refresh),
            event.on(GAME_SESSION_EVENTS.RosterChanged, refresh),
            event.on(GAME_SESSION_EVENTS.InventoryChanged, refresh),
        );
    }

    /**
     * 俘虜四選一彈窗（PROG-2-0082）：戰勝帶回的俘虜在回到大廳時跳出處置；「稍後」關掉，下次進大廳再問。
     * 選項能否按、扣黃金都在 PrisonerPopupController（純邏輯），這裡只綁按鈕、套 view。
     */
    /** 女兒及笄選路線（可結緣女性來源系統 §E #5，PROG-2-1787）：年末剛滿 14 歲時彈出，「稍後」則下次進大廳再問 */
    private async _mountDaughterRoutePopup(): Promise<void> {
        const controller = new DaughterRoutePopupController({ session: services().session });
        this._daughterRoute = controller;
        const choose = (route: DaughterRoute): void => { void this._onClickDaughterRoute(route); };
        this._daughterRouteHost = await this._mountPreviewScreenHost('DaughterRouteHost', 'daughter-route-screen', [
            { buttonId: 'btnCloseDr', handler: () => { if (this._daughterRouteHost) this._daughterRouteHost.node.active = false; } },
            { buttonId: 'btnPrevDr', handler: () => { controller.cycle(-1); this._refreshDaughterRoutePopup(); } },
            { buttonId: 'btnNextDr', handler: () => { controller.cycle(1); this._refreshDaughterRoutePopup(); } },
            { buttonId: 'btnFrontline', handler: () => { choose('frontline'); } },
            { buttonId: 'btnPalace', handler: () => { choose('palace'); } },
            { buttonId: 'btnInstructor', handler: () => { choose('instructor'); } },
        ]);
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.DaughterComingOfAge, (payload?: unknown) => {
                // 先存成具名變數再迴圈：Cocos 建置用的 Babel 遇到 for-of 裡「型別斷言 ?? []」會崩，tsc 抓不到
                const daughters: DaughterAwaitingRoute[] = (payload as DaughterAwaitingRoute[] | undefined) ?? [];
                for (const daughter of daughters) {
                    services().event.emit('SHOW_TOAST', { message: daughterComingOfAgeToast(daughter.name), duration: 3 });
                }
                this._openDaughterRoutePopupIfPending();
            }),
        );
    }

    private _openDaughterRoutePopupIfPending(): void {
        if (this._advancingSeason || this._autoPopups?.holds('daughter')) return;
        const host = this._daughterRouteHost;
        if (!host || !this._daughterRoute?.hasPending()) {
            return;
        }
        if (this._windows.hold('daughter', () => this._openDaughterRoutePopupIfPending())) return;
        lobbyPopupBudget.force('daughter');
        this._daughterRoute.open();
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshDaughterRoutePopup();
    }

    private _refreshDaughterRoutePopup(): void {
        const binder = this._daughterRouteHost?.binder;
        if (binder && this._daughterRoute) {
            applyFlowView(binder, this._daughterRoute.getView());
        }
    }

    private async _onClickDaughterRoute(route: DaughterRoute): Promise<void> {
        if (!this._daughterRoute) {
            return;
        }
        try {
            await this._daughterRoute.choose(route);
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 女兒擇路失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.daughter_path', '女兒擇路失敗')), duration: 2.5 });
        } finally {
            this._refreshDaughterRoutePopup();
        }
    }

    /** 名門求親（血統傳承 G4 §E #4，PROG-2-1811）：年末有提親時彈出，「稍後」則下次進大廳再問 */
    private async _mountMarriageProposalPopup(): Promise<void> {
        const gacha = this._localGachaService;
        const controller = new MarriageProposalPopupController({
            translate: (key, fallback) => { const v = services().i18n.t(key); return v && v !== key ? v : fallback; },
            session: services().session,
            grantGold: (amount) => { gacha.grantCurrency('gold', amount); },
        });
        this._marriageProposal = controller;
        const respond = (accept: boolean): void => { void this._onClickMarriageProposal(accept); };
        this._marriageProposalHost = await this._mountPreviewScreenHost('MarriageProposalHost', 'marriage-proposal-screen', [
            { buttonId: 'btnCloseMp', handler: () => {
                if (this._marriageProposalHost) this._marriageProposalHost.node.active = false;
                // 沒回就關掉：信箱留一則「有人前來提親」亮紅點，點「去看看」再開
                if (this._marriageProposal?.hasPending()) {
                    this._dropMarriageWaitingNotes();
                    this._fileWaitingNote(['marriage']);
                }
            } },
            { buttonId: 'btnAcceptMp', handler: () => { respond(true); } },
            { buttonId: 'btnDeclineMp', handler: () => { respond(false); } },
            { buttonId: 'btnCycleMpStat', handler: () => { controller.cycleProbeStat(); this._refreshMarriageProposalPopup(); } },
            { buttonId: 'btnProbeMpStat', handler: () => { void controller.probeSuitorStat().then(() => this._refreshMarriageProposalPopup()); } },
        ]);
        this._marriageProposalHost.node.on(Node.EventType.SIZE_CHANGED, this._reflowMarriageProposal, this);
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.MarriageProposal, () => { this._openMarriageProposalPopupIfPending(); }),
            services().event.on(GAME_SESSION_EVENTS.MarriageProposalVoided, (payload?: unknown) => {
                if (this._marriageProposalHost) this._marriageProposalHost.node.active = false;
                const text = services().i18n.t('ui.marriage.voided', String(payload ?? ''));
                this._showToast(text && text !== 'ui.marriage.voided' ? text : services().i18n.tr('ui.lobby.toast.proposal_withdrawn', '{0}已不在議親之列，這門提親作罷。', String(payload ?? '')));
            }),
        );
    }

    private _openMarriageProposalPopupIfPending(): void {
        if (this._marriageHeld()) return;
        const host = this._marriageProposalHost;
        if (!host || !this._marriageProposal?.refreshPending()) {
            return;
        }
        if (this._windows.hold('marriage', () => this._openMarriageProposalPopupIfPending())) return;
        lobbyPopupBudget.force('marriage');
        this._marriageProposal.open();
        this._dressMarriageProposalPopup();
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshMarriageProposalPopup();
    }

    /** 名門求親小窗白瓷釉（PROG-2-1811）：只給此小窗的卡與按鈕套 MaterialPlate，不動其他畫面 */
    private _reflowMarriageProposal(): void {
        const host = this._marriageProposalHost;
        if (host?.binder) reflowMarriageProposal(host.node, (id) => host.binder?.getNode(id));
    }

    private _dressMarriageProposalPopup(): void {
        const binder = this._marriageProposalHost?.binder;
        if (!binder) return;
        const plates: ReadonlyArray<readonly [string, 'panel' | 'main' | 'sub']> = [
            ['mpCard', 'panel'], ['btnCloseMp', 'sub'], ['btnCycleMpStat', 'sub'], ['btnProbeMpStat', 'sub'], ['btnAcceptMp', 'main'], ['btnDeclineMp', 'sub'],
        ];
        for (const [id, kind] of plates) {
            const node = binder.getNode(id);
            if (node) MaterialPlate.attach(node, { kind, material: 'porcelain' });
        }
        this._reflowMarriageProposal();
    }

    private _refreshMarriageProposalPopup(): void {
        const binder = this._marriageProposalHost?.binder;
        if (binder && this._marriageProposal) {
            applyFlowView(binder, this._marriageProposal.getView());
        }
    }

    /** 清掉舊的「有人前來提親」紀要：回覆後不留，稍後再關時重新亮紅點 */
    private _dropMarriageWaitingNotes(): void {
        const session = services().session;
        for (const note of session.seasonDigest) {
            if (note.id.startsWith('waiting-marriage-')) session.dismissSeasonDigest(note.id);
        }
        this._mindPanel?.refresh();
    }

    private async _onClickMarriageProposal(accept: boolean): Promise<void> {
        if (!this._marriageProposal) {
            return;
        }
        try {
            if (await this._marriageProposal.respond(accept)) {
                this._dropMarriageWaitingNotes();
                void services().session.save().catch(() => undefined);
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 回覆提親失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.reply_proposal', '回覆提親失敗')), duration: 2.5 });
        } finally {
            this._refreshMarriageProposalPopup();
        }
    }

    /** 監獄入口在大廳選單「內政」裡（PROG-2-12385）：抓到第一位俘虜後才出現，有人待處置或有人來贖時亮紅點 */
    private _prisonMenuView(): { visible: boolean; dot: boolean } {
        const session = services().session;
        return prisonMenuView({ prison: session.prison, hasRansomOffer: (uid) => session.ransomOfferOf(uid) !== null });
    }

    private _prisonHiddenActions(): ReadonlySet<LobbyActionId> | undefined {
        return this._prisonMenuView().visible ? undefined : new Set<LobbyActionId>(['prison']);
    }

    private _getPrisonCellPanel(): PrisonCellPanel<UIScreenPreviewHost> {
        if (!this._prisonCell) {
            this._prisonCell = new PrisonCellPanel<UIScreenPreviewHost>({
                session: services().session,
                translate: (k) => { const v = services().i18n.t(k); return v && v !== k ? v : undefined; },
                grantGold: (amount) => services().api.cmd('wallet.earn', { currency: 'gold', amount, reason: 'PRISON_RANSOM' }),
                mountHost: async (hostName, screenId, bindings: PrisonCellButtonBinding[]) => {
                    const host = await this._mountPreviewScreenHost(hostName, screenId, bindings);
                    host.rebuildWhileHidden = true;
                    rebuildOnRotate(host, () => { this._prisonCell?.relayout(); });
                    return host;
                },
                decorate: (binder) => { dressPortraitPopup(binder, ['btnClosePrison', 'btnPrisonPrev', 'btnPrisonNext', ...Array.from({ length: PRISON_PAGE_SIZE }, (_, i) => `btnPrisonVisit${i}`)]); },
                bringToFront: (node) => this._bringNodeToFront(node),
                confirmDanger: (view) => this._confirmBehead(view),
            });
        }
        return this._prisonCell;
    }

    private async _openPrisonCell(): Promise<void> {
        const panel = this._getPrisonCellPanel();
        await panel.open();
        this._refreshCityHub();
    }

    private _askEpiphanyCard(offer: EpiphanyCardView): Promise<boolean> {
        const root = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        if (!this._epiphanyCard) this._epiphanyCard = new EpiphanyCardPage(root, (key, ...args) => services().i18n.t(key, ...args));
        this._bringNodeToFront(this._epiphanyCard.node);
        return this._epiphanyCard.ask(offer);
    }

    /** 抓俘虜關閉時的頓悟提議：走大廳的窗排隊，不疊在別的窗上 */
    private _askVictoryEpiphanyIfPending(): void {
        const session = services().session;
        if (!this.node?.isValid || !session.victoryEpiphanyDue) return;
        // 開場引導中不問，也不留到之後
        if (this._isNewPlayer || this._isOpeningInProgress() || session.openingPhase !== null) { session.dropVictoryEpiphany(); return; }
        if (this._windows.hold('epiphany', () => this._askVictoryEpiphanyIfPending())) return;
        const gacha = this._localGachaService;
        const offer = session.takeVictoryEpiphany(gacha.getCurrencyAmount('gold'));
        if (!offer) return;
        lobbyPopupBudget.force('epiphany');
        void settleEpiphanyOffer({
            session,
            wallet: { gold: () => gacha.getCurrencyAmount('gold'), spendGold: (amount) => gacha.spendCurrency('gold', amount) },
            askEpiphany: async (card) => {
                const answer = this._askEpiphanyCard({ ...card, from: 'win' });
                const page = this._epiphanyCard;
                const learn = await answer;
                // 沒回答就被收掉（離開大廳，卡露出過也算）：放回去，回大廳再問
                if (page && !page.answered) session.returnVictoryEpiphany();
                return learn;
            },
            onEpiphanyNothing: () => this._showToast(services().i18n.t('ui.epiphany.none') === 'ui.epiphany.none' ? '這次沒有新領悟，沒有扣錢' : services().i18n.t('ui.epiphany.none')),
        }, offer).catch((error) => UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 戰勝頓悟失敗', error));
    }

    /** 斬首不能反悔：先問一次，預設鈕是取消 */
    private async _confirmBehead(view: { title: string; body: string; confirm: string; cancel: string }): Promise<boolean> {
        const root = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        const text = (literal: string): { literal: string } => ({ literal });
        return await uiConfirm(root, { key: 'prisoner.behead', tone: 'danger', title: text(view.title), body: text(view.body), confirm: text(view.confirm), cancel: text(view.cancel) }) === 'confirm';
    }

    private async _mountPrisonerPopup(): Promise<void> {
        const gacha = this._localGachaService;
        const prisoner = new PrisonerDisposalController({
            session: services().session,
            wallet: {
                gold: () => gacha.getCurrencyAmount('gold'),
                spendGold: (amount) => gacha.spendCurrency('gold', amount),
            },
            translate: (key, fallback, ...args) => battleTr(key, fallback, ...args),
            onEpiphanyNothing: () => this._showToast(services().i18n.t('ui.epiphany.none') === 'ui.epiphany.none' ? '這次沒有新領悟，沒有扣錢' : services().i18n.t('ui.epiphany.none')),
            // 放走後的頓悟先問再扣：小卡按「學」才扣 500 黃金（PROG-2-12450）
            askEpiphany: (offer) => this._askEpiphanyCard(offer),
        });
        this._prisoner = prisoner;

        // 先選再按確定：選項只改選擇，金鈕才執行；灰掉的按鈕（view.enabled=false）一律不處理
        const act = (id: string, fn: () => void | Promise<unknown>): { buttonId: string; handler: () => void } => ({
            buttonId: id,
            handler: () => {
                if (!this._prisonerPopupUsable()) return;
                if (this._prisoner?.getView().enabled[id] === false) return;
                void Promise.resolve(fn()).catch((error) => {
                    UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 俘虜處置失敗', error);
                    services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.captive', '俘虜處置失敗')), duration: 2.5 });
                }).finally(() => {
                    this._refreshPrisonerPopup();
                    // 頓悟要等玩家回答才扣款：回答完再重畫一次黃金
                    void prisoner.whenEpiphanySettled().then(() => this._refreshPrisonerPopup());
                });
            },
        });
        this._prisonerHost = await this._mountPreviewScreenHost('PrisonerPopupHost', 'prisoner-disposal-screen', [
            act('btnDispBack', () => this._closePrisonerPopup()),
            act('btnOptPersuade', () => { prisoner.select('persuade'); }),
            act('btnOptRecruit', () => { prisoner.select('recruit'); }),
            act('btnOptImprison', () => { prisoner.select('imprison'); }),
            act('btnOptRelease', () => { prisoner.select('release'); }),
            act('btnDispGift', () => this._onClickPrisonerGift()),
            act('btnDispPrimary', async () => {
                if (prisoner.phase === 'choose') {
                    const danger = prisoner.beheadConfirm();
                    if (!danger || await this._confirmBehead(danger)) await prisoner.confirm();
                    return;
                }
                if (!prisoner.next()) this._closePrisonerPopup();
            }),
            act('btnDispSecondary', () => {
                if (prisoner.phase === 'choose') { prisoner.cycle(1); return; }
                const id = prisoner.joinedGeneralId;
                const config = id ? this._generals.find((g) => g.id === id) : null;
                if (config) void this._openGeneralDetailDirect(config);
            }),
        ]);
        rebuildOnRotate(this._prisonerHost, () => { this._refreshPrisonerPopup(); });
    }

    /** DUP-01: duplicate pull popup (rebirth / infusion). Choice logic lives in DuplicatePullPopupController. */
    /** DUP-01: ask the player to route each duplicate pull; resolves with one choice per entry. */
    public askDuplicatePullRoutes(entries: DuplicatePullEntry[]): Promise<DuplicatePullChoice[]> {
        return this._bag.askDuplicatePullRoutes(entries);
    }

    /** LVL-03: pre-battle scout panel (four intel blocks, sortie or quick resolve). Rules live in ScoutPanelController. */
    private async _mountScoutPanel(): Promise<void> {
        const close = (): void => { if (this._scoutPanelHost) this._scoutPanelHost.node.active = false; };
        const refresh = (): void => {
            const binder = this._scoutPanelHost?.binder;
            if (!binder) return;
            applyFlowView(binder, this._scoutPanel.getView());
            dressBattlePopup(binder, SCOUT_PLATES);
        };
        this._scoutPanelHost = await this._mountPreviewScreenHost('ScoutPanelHost', 'scout-panel-screen', [
            { buttonId: 'btnScoutSortie', handler: () => { this._scoutPanel.sortie(); close(); } },
            { buttonId: 'btnScoutQuick', handler: () => { if (this._scoutPanel.quickSortie()) close(); } },
            { buttonId: 'btnScoutAutofill', handler: () => { this._scoutPanel.autofill(); refresh(); } },
            { buttonId: 'btnScoutCancel', handler: () => { this._scoutPanel.cancel(); close(); } },
        ]);
        rebuildOnRotate(this._scoutPanelHost, refresh);
    }

    /** LVL-03: show the scout panel before sortie; false when the player backs out. No host or encounter never blocks. */
    private async _askScoutBeforeSortie(quick: QuickSortieRequest | null = null): Promise<boolean> {
        const encounter = this._currentEncounter();
        const host = this._scoutPanelHost;
        if (!encounter || !host) return true;
        // 首戰教學戰直接開打，不跳偵查面板（PROG-2-10741）
        if (!shouldAskScoutBeforeSortie(services().session.clearedStageIds)) return true;
        await this._ensureWeatherSeasonTable();
        const enemy = this._generals.find((g) => g.id === encounter.enemyGeneralId);
        const leadId = services().session.resolveLeadGeneralId(encounter.playerGeneralId);
        const lead = services().session.roster.find((g) => g.id === leadId) ?? this._generals.find((g) => g.id === leadId);
        const tagTable = await this._loadTacticCounterTags();
        const rules = await this._loadTacticAutofillRules();
        const tacticNames = await this._ensureTacticNames();
        // 學會戰法的中文名反查戰法庫 id（查無對應的名稱不猜，見 resolveOwnedTacticIds）
        const tacticNameToId = new Map<string, string>([...tacticNames].map(([id, name]) => [name, id]));
        const weatherLine = weatherPreBattleLine(this._resolveEncounterWeather(encounter));
        const enemyLeader = enemy ? { name: enemy.name, ...(enemy.title ? { title: enemy.title } : {}) } : null;
        const currentLead = (): GeneralConfig | null => services().session.roster.find((g) => g.id === leadId) ?? lead ?? null;
        const leadIntelligence = (): number | undefined => { const g = currentLead(); return g ? battleIntelligenceOf(g) : undefined; };
        // 戰法槽沿用戰場組隊規則（tacticSlots 或已習得戰法），再加上不佔槽的通用計謀，與戰場端的推薦檢核一致
        const rebuild = (): LobbyScout => buildLobbyScout(
            encounter,
            enemyLeader,
            [...effectiveTacticSlots(currentLead()).map((slot) => slot.tacticId), COMMON_TACTIC_ID],
            tagTable,
            weatherLine,
            leadIntelligence(),
            // 缺口擁有者：名冊已學戰法（規格 id）＋戰法槽（戰法庫 id）；占用沿用 session.checkDeployable
            {
                sources: services().session.roster.map((g) => ({
                    id: g.id,
                    name: g.name,
                    tacticIds: [...resolveOwnedTacticIds(g.learnedTactics ?? [], tacticNameToId).ids, ...(g.tacticSlots ?? []).map((slot) => slot.tacticId)].filter((id) => !!id && id !== COMMON_TACTIC_ID),
                    deploy: services().session.checkDeployable(g.id),
                })),
                nameOf: (id) => tacticNames.get(id) ?? inspiredTacticName(id) ?? unnamedTacticName(id),
            },
        );
        const hooks = buildScoutAutofillHooks({
            encounter,
            currentLead,
            tagTable,
            rules,
            nameOf: (id) => tacticNames.get(id) ?? inspiredTacticName(id) ?? unnamedTacticName(id),
            writeSlots: (generalId, slots) => services().session.setGeneralTacticSlots(generalId, slots),
            rebuild,
        });
        const result = this._scoutPanel.ask(rebuild(), hooks, quick?.gate ?? null, scoutTroopsOf(leadId ? services().session.getSortieInput(leadId) : null, encounter));
        host.node.active = true;
        this._bringNodeToFront(host.node);
        if (host.binder) {
            applyFlowView(host.binder, this._scoutPanel.getView());
            dressBattlePopup(host.binder, SCOUT_PLATES);
        }
        return result;
    }

    /** 載入史境天下風雲榜配置（PROG-2-9601）；失敗時榜單沒有啟用項目，看板不顯示任何數字 */
    private async _ensureAnnualRankingConfig(): Promise<void> {
        if (AnnualRankingManager.getInstance().getConfig()) return;
        try {
            const data = await services().resource.loadJson<AnnualRankingConfig>('data/annual-ranking-config', { tags: ['LobbyScene'] });
            AnnualRankingManager.getInstance().setConfig(data);
        } catch {
            // 配置缺失：風雲榜以停用狀態運作，不影響大廳
        }
    }

    /** 載入季節天氣機率表；戰前偵查與開戰前都先等它，兩處才會讀到同一個天氣 */
    private async _ensureWeatherSeasonTable(): Promise<void> {
        if (this._weatherSeasonTable) return;
        try {
            const data = await services().resource.loadJson<BattleWeatherSeasonTable>('data/battle-weather-season', { tags: ['LobbyScene'] });
            this._weatherSeasonTable = validateBattleWeatherSeasonTable(data);
        } catch {
            this._weatherSeasonTable = null;
        }
    }

    /**
     * 本場天氣（使用者 19 點裁決）：關卡 weather 有值就固定；沒值依本季機率抽。
     * 種子 = 年-季-關卡，同一季同一關永遠同一種，戰前顯示與戰場必定一致。
     */
    private _resolveEncounterWeather(encounter: EncounterConfig): Weather {
        const time = services().session.gameTime;
        return resolveEncounterWeather(worldWeatherJson as unknown as WorldWeatherTable, {
            encounter, regionId: services().session.playerHallMapSeat, year: time.currentYear, season: time.currentSeason,
            seasonTable: this._weatherSeasonTable,
        });
    }

    /** 「幫我換上」的挑選規則（data/tactic-autofill-rules）；載入失敗用預設排序、不看兵種加權 */
    private async _loadTacticAutofillRules(): Promise<TacticAutofillRules> {
        if (this._tacticAutofillRules) return this._tacticAutofillRules;
        try {
            this._tacticAutofillRules = parseAutofillRules(await services().resource.loadJson<unknown>('data/tactic-autofill-rules', { tags: ['LobbyScene'] }));
        } catch {
            return DEFAULT_AUTOFILL_RULES;
        }
        return this._tacticAutofillRules;
    }

    /** 戰法庫 id → 顯示名（與學府結業共用同一份快取） */
    private async _ensureTacticNames(): Promise<ReadonlyMap<string, string>> {
        if (!this._academyTacticNames) {
            const names = new Map<string, string>();
            try {
                const library = await services().resource.loadJson<{ data?: { id: string; displayName?: string }[] }>('data/master/tactic-library', { tags: ['LobbyScene'] });
                for (const t of library?.data ?? []) if (t.displayName) names.set(t.id, t.displayName);
            } catch (error) {
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 戰法庫載入失敗，換上預覽改顯示戰法 id', error);
            }
            this._academyTacticNames = names;
        }
        return this._academyTacticNames;
    }

    private async _loadTacticCounterTags(): Promise<TacticCounterTagTable> {
        if (this._tacticCounterTags) return this._tacticCounterTags;
        try {
            const data = await services().resource.loadJson<{ tags?: TacticCounterTagTable }>('data/tactic-counter-tags', { tags: ['LobbyScene'] });
            this._tacticCounterTags = data.tags ?? {};
        } catch {
            return {};
        }
        return this._tacticCounterTags;
    }

    /** 俘虜處置頁此刻開著：季報、提議、威脅等窗都要排在它之後（PROG-2-12475） */
    private _prisonerShowing(): boolean {
        return this._prisonerHost?.node.active === true;
    }

    /** 提議窗要等換季佇列走完、俘虜頁收起才能開（一次只開一個窗） */
    private _marriageHeld(): boolean {
        return (this._autoPopups?.holds('marriage') ?? false) || this._seasonPopupQueue !== null || this._advancingSeason || this._prisonerShowing();
    }

    /** 俘虜頁收起後：有等待中的換年先接著跑（它會自己開季報佇列），否則照常開提議窗 */
    private _afterPrisonerClosed(): void {
        if (this._rolloverWaitsForPrisoner) {
            this._rolloverWaitsForPrisoner = false;
            void this._resumeYearEndRollover();
            return;
        }
        this._openMarriageProposalPopupIfPending();
    }

    private _openPrisonerPopupIfPending(): void {
        const host = this._prisonerHost;
        if (!host || !this._prisoner?.hasPending()) {
            return;
        }
        if (this._windows.hold('prisoner', () => this._openPrisonerPopupIfPending())) return;
        lobbyPopupBudget.force('prisoner');
        this._prisoner.open();
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshPrisonerPopup();
    }

    private _closePrisonerPopup(): void {
        if (this._prisonerHost) {
            this._prisonerHost.node.active = false;
        }
        const sprite = this._prisonerHost?.binder?.getSprite('dispBackdrop');
        if (sprite?.isValid) sprite.spriteFrame = null;
        this._prisonerArt?.release();
        this._prisonerArt = null;
        this._dropFramePortraits('prisoner', this._prisonerHost, ['dispPortrait']);
        // 按「稍後」：俘虜仍在待處置清單（已存檔），大廳留縮圖提醒（PROG-2-12381）
        this._afterPrisonerClosed();
    }

    /**
     * 天命商店（轉蛋系統 §E #7，PROG-2-1158）：轉蛋頁左上角入口開啟，本池每累計 200 抽可任選一位 SSR。
     * 選人、兩段確認、資格計算都在 DestinyShopController（純邏輯），這裡只綁按鈕、套 view。
     */
    private async _mountDestinyShop(): Promise<void> {
        const gacha = this._localGachaService;
        const shop = new DestinyShopController({
            // 天命商店文案走翻譯鍵；zh-TW 後備由控制器提供
            tr: (key, zhTW) => services().i18n.tr(key, zhTW),
            // 已走共通 API 的池（名將池）：額度讀 reward.pity 累計計數（開店與兌換後刷新快取）；其餘池仍讀舊保底表
            credits: (poolId) => this._destinyTallies.get(poolId)?.credits ?? gacha.getDestinyShopCredits(poolId),
            pullsToNext: (poolId) => this._destinyTallies.get(poolId)?.toNext ?? gacha.getPullsToNextDestinyCredit(poolId),
            exchange: (poolId, targetId) => {
                const generals = this._destinyPoolGenerals.get(poolId) ?? [];
                const finish = (entry: LocalGachaResultEntry | null, reason: DestinyShopBlockReason | null): { reason: DestinyShopBlockReason | null } => {
                    if (entry) {
                        void this._onGachaPullSuccess([entry]);
                        this._refreshWalletPreviewState();
                    }
                    return { reason };
                };
                const port = this._gachaRewardPort;
                if (!port || !port.handles(poolId)) {
                    const { entry, reason } = gacha.exchangeDestinyShop(poolId, generals, targetId);
                    return finish(entry, reason);
                }
                return (async () => {
                    const blocked = gacha.checkDestinyTarget(generals, targetId);
                    if (blocked) return finish(null, blocked);
                    if (!(await port.redeem(poolId, undefined, targetId))) return finish(null, 'no-credit');
                    const { entry, reason } = gacha.exchangeDestinyShop(poolId, generals, targetId, true);
                    await this._refreshDestinyTally(poolId);
                    return finish(entry, reason);
                })();
            },
        });
        this._destinyShop = shop;
        this._destinyShopHost = await this._mountPreviewScreenHost('DestinyShopHost', 'destiny-shop-screen', [
            { buttonId: 'btnCloseDestiny', handler: () => {
                if (!this._destinyShopHost) return;
                this._destinyShopHost.node.active = false;
                if (this._destinyShopHost.binder) releaseDestinyShopArt(this._destinyShopHost.binder);
            } },
            { buttonId: 'btnPrevDestiny', handler: () => { shop.cycle(-1); this._refreshDestinyShop(); } },
            { buttonId: 'btnNextDestiny', handler: () => { shop.cycle(1); this._refreshDestinyShop(); } },
            { buttonId: 'btnExchangeDestiny', handler: () => {
                const done = shop.exchange();
                this._refreshDestinyShop();
                void Promise.resolve(done).then(() => this._refreshDestinyShop());
            } },
        ]);
    }

    /** 天命商店額度快取（reward.pity 的累計計數，池 id → 進度）；同步的畫面讀它，開店與兌換後刷新 */
    private readonly _destinyTallies = new Map<string, RewardTallyView>();

    private async _refreshDestinyTally(poolId: string): Promise<void> {
        const port = this._gachaRewardPort;
        const tally = port && port.handles(poolId) ? await port.tally(poolId) : null;
        if (tally) this._destinyTallies.set(poolId, tally);
        else this._destinyTallies.delete(poolId);
        this._refreshDestinyShop();
    }

    /** 各池兌換用的候選名單（與抽卡同一份），開店時填入 */
    private readonly _destinyPoolGenerals = new Map<string, GeneralConfig[]>();

    /** 轉蛋輪播序號 → 天命商店池；紅顏池（召喚券）不累計天命值 */
    private _destinyPoolOf(index: number): { poolId: string; title: string } | null {
        if (index === GACHA_POOL_INDEX.general) return { poolId: GACHA_GENERAL_POOL_ID, title: services().i18n.tr('ui.lobby.pool.general', '名將池') };
        if (index === GACHA_POOL_INDEX.limited) return { poolId: LIMITED_POOL_ID, title: services().i18n.tr('ui.lobby.pool.limited', '限定池') };
        if (index === GACHA_POOL_INDEX.support) return { poolId: MENTOR_POOL_ID, title: services().i18n.tr('ui.lobby.pool.mentor', '教官池') };
        return null;
    }

    private async _openDestinyShop(): Promise<void> {
        const host = this._destinyShopHost;
        const pool = this._destinyPoolOf(this._gachaPoolIndex);
        if (!host || !this._destinyShop) { this._showNotOpenYet(); return; }
        if (!pool) {
            this._showToast(services().i18n.tr('ui.lobby.toast.hongyan_no_fate', '紅顏池不累計天命值，請切到名將池或限定池。'));
            return;
        }
        // 教官池走自己的兌換頁（1228-a）：抽支援卡，不是天命商店的武將
        if (pool.poolId === MENTOR_POOL_ID) { await this._openSupportExchange(); return; }
        const generals = pool.poolId === MENTOR_POOL_ID ? await this._supportPoolGenerals() : this._generals;
        this._destinyPoolGenerals.set(pool.poolId, generals);
        const candidates = this._localGachaService.getDestinyShopCandidates(generals).map((g) => ({ id: g.id, name: g.name }));
        this._destinyShop.open(pool.poolId, pool.title, candidates);
        await this._refreshDestinyTally(pool.poolId);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshDestinyShop();
    }

    private _supportExchange: SupportExchangePage | null = null;

    /** 教官兌換（總PM 12/26）：POOL_SUPPORT 每累計 200 抽任選一張 SSR 教官卡；規則在 core/gacha/SupportExchange */
    private async _openSupportExchange(): Promise<void> {
        await this._ensureGachaRewardPools();
        const host = this._gachaHost?.node;
        const loader = services();
        const unavailable = (): void => this._showToast(loader.i18n.tr('ui.support_exchange.unavailable', '現在無法兌換，請稍後再試'));
        if (!host || !this._gachaRewardPort) { unavailable(); return; }
        this._supportExchange ??= new SupportExchangePage(host, {
            load: async () => {
                const art = await loader.resource.loadJson(INSTRUCTOR_CARD_ART_MAP_JSON).catch(() => null) as { entries?: InstructorCardArtEntry[] } | null;
                return loadSupportExchange(loader.api, loader.supportCardsConfig().cards, art?.entries ?? []);
            },
            rules: () => loader.supportRulesConfig(),
            exchange: (cardId) => this._redeemSupportCard(cardId),
        });
        if (!(await this._supportExchange.open())) unavailable();
    }

    private async _redeemSupportCard(cardId: string): Promise<void> {
        const loader = services();
        const i18n = loader.i18n;
        const card = findSupportCard(loader.supportCardsConfig(), cardId);
        const out = await exchangeSupportCard(loader.api, cardId);
        if (out.ok === false) {
            this._showToast(out.reason === 'no-credit' ? i18n.tr('ui.support_exchange.no_credit', '累計抽數不足')
                : out.reason === 'settled-previous' ? i18n.tr('ui.support_exchange.settled', '上一次兌換的卡已在卡冊，這次沒有另外兌換')
                    : i18n.tr('ui.support_exchange.failed', '兌換沒有完成，請再試一次'));
            return;
        }
        void loader.session.save().catch(() => undefined);
        if (!card) return;
        // 領獎畫面蓋在整頁之上：先收掉兌換頁，收下後再開
        this._supportExchange?.close();
        const name = i18n.tr(card.nameKey, card.name);
        const notice = rewardNotice('exchange', {}, [], 'town', [], undefined, [{ kind: 'product', nameKey: card.nameKey, nameZh: card.name, count: 1 }]);
        await this._rewards().show(notice && { ...notice, subtitle: out.note ? `${name}：${out.note}` : name });
        if (this.isValid) await this._supportExchange?.open();
    }

    private _refreshDestinyShop(): void {
        const binder = this._destinyShopHost?.binder;
        if (binder && this._destinyShop) {
            applyFlowView(binder, this._destinyShop.getView());
            void dressDestinyShopPortrait(binder, this._destinyShop);
        }
        this._refreshDestinyBrief();
    }

    /** 轉蛋頁左上角入口：顯示目前輪播池的天命值（UI_PITY_BIG） */
    /** 左上說明框依原稿顯示各池說明（由 _applyGachaApiTexts 填）；天命進度在限定池天命值條與橫幅保底標籤（PROG-2-9025） */
    private _refreshDestinyBrief(): void {
        const pool = this._gachaPoolSwitcher?.pool;
        if (pool) void this._applyGachaApiTexts(pool);
    }

    /** 年報整頁的宿主：畫面由 YearReportPage 用程式畫，節點名沿用 YearReportHost（排隊與整頁判斷認這個名字） */
    private _mountYearReportHost(): { node: Node } {
        const hostNode = this.node.getChildByName('YearReportHost') ?? new Node('YearReportHost');
        hostNode.active = false;
        hostNode.layer = this.node.layer;
        setMaterialScope(hostNode, 'porcelain');
        if (!hostNode.parent) hostNode.parent = this.node;
        this._ensureWidget(hostNode);
        if (BlockInputEvents && !hostNode.getComponent(BlockInputEvents)) hostNode.addComponent(BlockInputEvents);
        return { node: hostNode };
    }

    private _yearBookOn(): boolean {
        return yearWrapEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);
    }

    /** 換年時開年度總結；預覽版開關打開時改開年度結算冊 */
    private _openYearReport(report: YearReport | undefined): void {
        if (!report || !this._yearBookOn()) { this._yearReport?.open(report); return; }
        this._yearBookOpen = true;
        const open = (): void => {
            if (this._windows.hold('yearReport', open)) return;
            const session = services().session;
            openYearWrapBook(this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node, {
                report, ...this._yearBookIncome, session, lastResolution: lastYearResolution(session),
                nameOf: (id) => (this._generals.find((g) => g.id === id) ?? session.roster.find((g) => g.id === id))?.name ?? id,
                onClose: (toast) => {
                    this._yearBookOpen = false;
                    this._yearBookIncome = { income: null, hall: null };
                    if (toast) this._showToast(toast);
                },
            }, (key, ...args) => services().i18n.t(key, ...args));
        };
        open();
    }

    /** 年報畫面（UI_YEAR_REPORT，TIME-07）：年末 YearEnded 時彈出，文字缺翻譯時退回 zh-TW */
    private async _mountYearReport(): Promise<void> {
        const personOf = (id: string): GeneralConfig | undefined => this._generals.find((g) => g.id === id) ?? services().session.roster.find((g) => g.id === id);
        this._yearReport = new YearReportController<{ node: Node }>({
            mountHost: async () => this._mountYearReportHost(),
            translate: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
            nameOf: (id) => personOf(id)?.name ?? id,
            render: (host, model, onConfirm) => renderYearReportPage(host.node, model, onConfirm, personOf),
            bringToFront: (host) => this._bringNodeToFront(host.node),
            isBlocked: () => this._windows.blocked('yearReport'),
        });
        await this._yearReport.mount();
        this._sessionEventUnsubscribers.push(
            services().event.on(GAME_SESSION_EVENTS.YearEnded, (payload?: unknown) => {
                if (this._advancingSeason) this._pendingYearReport = (payload as YearReport | undefined) ?? null;
                else this._openYearReport(payload as YearReport | undefined);
                // 歲末結算完成：記下本年，等季報關閉後開頒獎典禮
                const year = (payload as YearReport | undefined)?.year ?? 0;
                if (year > 0) this._pendingCeremonyYear = year;
            }),
        );
    }

    private _refreshPrisonerPopup(): void {
        const binder = this._prisonerHost?.binder;
        if (!binder || !this._prisoner) {
            return;
        }
        const view = this._prisoner.getView();
        applyFlowView(binder, view);
        dressBattlePopup(binder, PRISONER_PLATES);
        this._loadPrisonerBackdrop(binder);
        // 俘虜立繪：放大貼滿左側框；框的尺寸取實際節點，臉部對齊規格依框高等比放大
        if (view.targetUid) {
            // 框高跟著螢幕高度走：先對齊外層再量，不然第一次會量到版面檔的舊值
            for (const id of ['dispContent', 'dispPortraitFrame', 'dispPortraitMask']) binder.getNode(id)?.getComponent(Widget)?.updateAlignment();
            const t = binder.getNode('dispPortraitMask')?.getComponent(UITransform);
            const h = t && t.height > 0 ? t.height : 920;
            const w = t && t.width > 0 ? t.width : 600;
            const k = h / PORTRAIT_FRAME_SPEC.frameHeight;
            this._applyFramePortraits(binder, 'prisoner', [view.targetUid], () => ['dispPortraitMask', 'dispPortrait'], {
                frameWidth: w, frameHeight: h, faceHeight: PORTRAIT_FRAME_SPEC.faceHeight * k, eyeFromTop: PORTRAIT_FRAME_SPEC.eyeFromTop * k,
            });
        }
    }

    /** 底圖用監獄場景（gov_prison），填滿不留邊；關窗時放開 */
    private _loadPrisonerBackdrop(binder: NonNullable<UIScreenPreviewHost['binder']>): void {
        if (this._prisonerArt) return;
        const sprite = binder.getSprite('dispBackdrop');
        const path = sceneArtPath('gov_prison');
        if (!sprite || !path) return;
        this._prisonerArt = getBigImageCache().acquire(path.replace(/\/spriteFrame$/, ''), {
            onFull: (frame) => {
                if (!sprite.isValid) return;
                sprite.spriteFrame = frame;
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                const parent = sprite.node.parent?.getComponent(UITransform);
                const t = sprite.node.getComponent(UITransform);
                if (!parent || !t) return;
                const k = Math.max(parent.width / frame.originalSize.width, parent.height / frame.originalSize.height);
                t.setContentSize(frame.originalSize.width * k, frame.originalSize.height * k);
                sprite.node.getComponent(Widget)?.destroy();
                sprite.node.setPosition(0, 0);
            },
        });
    }

    private async _onClickPrisonerGift(): Promise<void> {
        if (!this._prisonerPopupUsable()) return;
        try {
            const giftTargetId = this._prisoner?.getView().targetUid ?? null;
            const giftResult = await this._prisoner?.gift();
            if (giftResult?.ok && giftTargetId) this._thankForGift(giftTargetId);
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 送禮失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.gift', '送禮失敗')), duration: 2.5 });
        } finally {
            this._refreshPrisonerPopup();
        }
    }

    /**
     * 俘虜窗的按鈕現在能不能處理點擊：窗要開著、而且沒被大廳等底層宿主壓住。
     * 看不見的窗不能被點到（第 9 版實拍：窗被大廳蓋住，點空地卻把俘虜關進大牢）；
     * 被壓住時順手把彈窗抬回最上層，這次點擊不算。
     */
    private _prisonerPopupUsable(): boolean {
        const host = this._prisonerHost;
        if (!host || !host.node.active) return false;
        if (!isPopupCovered(this._lobbyLayerChildren(), host.node.name)) return true;
        this._raisePopupsAboveHall();
        return false;
    }

    /** 大廳子節點的「看得見」狀態：諸侯來訪宿主常駐啟用，要看面板實際開著才算擋（PROG-2-12475） */
    private _lobbyLayerChildren(): { name: string; active: boolean }[] {
        const raw = this.node.children.map((c) => ({ name: c.name, active: c.active }));
        return effectiveLayerChildren(raw, (name) => name === 'LordInteractionHost' && this._lordInteractionHost?.panelVisible === true);
    }

    private async _mountRetireReview(): Promise<void> {
        await this._codex.mountRetireReview();
    }

    private _openRetireReview(general: GeneralConfig): void {
        this._codex.openRetireReview(general);
    }

    private async _mountSpiritCodex(): Promise<void> {
        await this._codex.mountSpiritCodex();
    }

    private async _mountUltimateCodex(): Promise<void> {
        await this._codex.mountUltimateCodex();
    }

    private _openUltimateCodex(): void {
        this._codex.openUltimateCodex();
    }

    private async _openSpiritCodex(): Promise<void> {
        await this._codex.openSpiritCodex();
    }




    private _closeRetireReview(): void {
        this._codex.closeRetireReview();
    }

    private _openSageOracle(preferredTargetId: string | null, couple: OracleCouple | null = null): void {
        const host = this._oracleHost;
        if (!host || !this._oracle) {
            this._showNotOpenYet();
            return;
        }
        this._oracle.open(preferredTargetId, couple);
        host.node.active = true;
        this._bringNodeToFront(host.node);
        this._refreshSageOracle();
    }

    private _closeSageOracle(): void {
        if (this._oracleHost) {
            this._oracleHost.node.active = false;
        }
    }

    private _refreshSageOracle(): void {
        const binder = this._oracleHost?.binder;
        if (!binder || !this._oracle) {
            return;
        }
        const view = this._oracle.getView();
        applyFlowView(binder, view);
        // 目前這位名士的大頭像＋一句台詞（PROG-2-10129）
        const column = findPopupNode(this._oracleHost!.node, 'SageColumn');
        if (column) {
            showPopupSpeaker(column, SAGE_SPEAKER_SLOT, {
                generalId: view.sageId,
                line: popupSpeakerLine('sage-oracle', SAGE_VOICE[view.sageId] ?? {}, key => services().i18n.t(key)),
            }, SAGE_SPEAKER_PLACEMENT);
        }
    }

    private async _onClickDivine(): Promise<void> {
        if (!this._oracle) {
            return;
        }
        try {
            await this._oracle.divine();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 名士占卜失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.fortune', '名士占卜失敗')), duration: 2.5 });
        } finally {
            this._refreshSageOracle();
        }
    }

    private async _onClickPredict(): Promise<void> {
        if (!this._oracle) {
            return;
        }
        try {
            await this._oracle.predict();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 預言子嗣失敗', error);
            services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.err.prophecy', '預言子嗣失敗')), duration: 2.5 });
        } finally {
            this._refreshSageOracle();
        }
    }

    /** 最小選卡 UI：以 UCUF JSON（lobby-deck-select-screen）執行期組裝，點卡加入 / 移除出戰卡組 */
    private async _mountDeckSelect(): Promise<void> {
        this._deckSelect = new DeckSelectController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('DeckSelectHost', 'lobby-deck-select-screen', bindings),
            deck: () => services().session.deck,
            cards: () => getTallyCardSummaries(),
            toggle: (cardId, catalogIds) => { this._sortie?.clearRecommendation(); return services().session.toggleDeckCard(cardId, catalogIds); },
            toast: (message, duration) => services().event.emit('SHOW_TOAST', { message, duration }),
            warn: (message, error) => UCUFLogger.warn(LogCategory.DATA, message, error),
        });
        await this._deckSelect.mount();
        rebuildOnRotate(this._deckSelect.host, () => { this._deckSelect?.refresh(); });
        const refresh = (): void => { this._refreshDeckSelect(); };
        const event = services().event;
        this._sessionEventUnsubscribers.push(
            event.on(GAME_SESSION_EVENTS.DeckChanged, refresh),
            event.on(GAME_SESSION_EVENTS.Loaded, refresh),
        );
    }

    private _refreshDeckSelect(): void {
        this._deckSelect?.refresh();
    }

    /** 選主將 UI：以 UCUF JSON（lobby-lead-select-screen）執行期組裝，列出可出戰武將，點選指定 / 再點取消 */
    private async _mountLeadSelect(): Promise<void> {
        this._leadSelect = new LeadSelectController<UIScreenPreviewHost>({
            mountHost: (bindings) => this._mountPreviewScreenHost('LeadSelectHost', 'lobby-lead-select-screen', bindings),
            deployable: () => services().session.getDeployableGenerals(),
            leadId: () => services().session.leadGeneralId,
            setLead: (id) => { this._sortie?.clearRecommendation(); return services().session.setLeadGeneral(id); },
            openSortie: () => this._openSortieSetupFromLobby(),
            rejectedMessage: (id) => (services().session.isNonMartialStoryLead(id) ? services().i18n.tr('sortie.firstYear.martialLead', '這一戰只能由武力型少年帶隊') : null),
            toast: (message, duration) => services().event.emit('SHOW_TOAST', { message, duration }),
            warn: (message, error) => UCUFLogger.warn(LogCategory.DATA, message, error),
        });
        await this._leadSelect.mount();
        rebuildOnRotate(this._leadSelect.host, () => { this._leadSelect?.refresh(); });
        const refresh = (): void => { this._refreshLeadSelect(); };
        const event = services().event;
        this._sessionEventUnsubscribers.push(
            event.on(GAME_SESSION_EVENTS.LeadGeneralChanged, refresh),
            event.on(GAME_SESSION_EVENTS.BattleSettled, refresh),
            event.on(GAME_SESSION_EVENTS.SeasonAdvanced, refresh),
            event.on(GAME_SESSION_EVENTS.RosterChanged, refresh),
            event.on(GAME_SESSION_EVENTS.Loaded, refresh),
        );
    }

    private async _mountSortieSetup(): Promise<void> { return sortieSetup.mountSortieSetup(this._sortieSetupCtx); }
    private _openSortieSetupFromLobby(): void { return sortieSetup.openSortieSetupFromLobby(this._sortieSetupCtx); }
    private _openSortieSetup(): void { return sortieSetup.openSortieSetup(this._sortieSetupCtx); }
    private async _openFirstBattleLoadout(): Promise<void> { return sortieSetup.openFirstBattleLoadout(this._sortieSetupCtx); }
    private _confirmSortieSetup(): void { return sortieSetup.confirmSortieSetup(this._sortieSetupCtx); }
    private _cancelSortieSetup(): void { return sortieSetup.cancelSortieSetup(this._sortieSetupCtx); }
    private _closeSortieSetup(): void { return sortieSetup.closeSortieSetup(this._sortieSetupCtx); }
    private _refreshSortieSetup(): void { return sortieSetup.refreshSortieSetup(this._sortieSetupCtx); }

    private _refreshLeadSelect(): void {
        this._leadSelect?.refresh();
    }

    /**
     * 快進至下個事件（PROG-2-1090）：連續推進季度，遇到開獎、離世、有人成年就停，最多 5 年。
     * 中間不跳季度戰報，只在最後提示停下的原因。
     */
    private async _onClickFastForward(): Promise<void> {
        if (this._fastForwarding || this._advancingSeason) return;
        if (this._epiphanyPending()) return;
        if (this._blockedByAcademy()) return;
        // 第一年秋天沒打贏黃巾、冬天沒打贏夜襲：不能往下走
        if (this._askSeasonGate()) return;
        // 年終守城還沒打時不能跨年（PROG-2-9426）：一季都還沒推就被擋，直接開打守城
        if (this._isYearEndDefenseDue()) {
            if (this._askUndefendedYearEnd()) return;
            await this._startYearEndDefense();
            return;
        }
        this._fastForwarding = true;
        lobbyPopupBudget.begin(() => isFirstYearPopupCapOn(services().session));
        try {
            // 冬天按快轉也會跨過歲末
            if (firstYearYearEndCardDue()) {
                await playFirstYearYearEndCard(this.node);
                if (!this.node?.isValid) return;
            }
            const met: unknown = await playYouthMeetsBeforeSummer(this.node);
            // 併頁開到一半大廳被收掉：不接著換季
            if (met === false) return;
            const session = services().session;
            const adultIds = (): Set<string> => new Set(session.roster
                .filter((g) => g.status !== 'dead' && (g.age ?? 0) >= JOB_CHANGE_MIN_AGE)
                .map((g) => g.id));
            let adults = adultIds();
            const hall = { settled: 0, succeeded: 0, grain: 0, gold: 0, silver: 0, generalExp: 0 };
            const hallCards: HallMissionReportCard[] = [];
            const income = { gold: 0, grain: 0, troops: 0 };
            const skipped: FastForwardSheet[] = [];
            const result = await fastForwardSeasons(async () => {
                const payload = await this._advanceSeasonWithSalaries();
                income.gold += payload.seasonIncome?.gold ?? 0;
                income.grain += payload.seasonIncome?.food ?? 0;
                income.troops += payload.seasonIncome?.troops ?? 0;
                const report = payload.hallMissionReport;
                if (report) {
                    hall.settled += report.settled; hall.succeeded += report.succeeded;
                    hallCards.push(...report.cards);
                    hall.grain += report.gains.grain; hall.gold += report.gains.gold; hall.silver += report.gains.silver; hall.generalExp += report.gains.generalExp;
                }
                // 快轉的每一季也要留季報（上繳、坐大、圍城倒數、欠薪），不然查不回來；沒有小報。停下來才一起寄
                const season = payload.advance.current.totalSeasonsElapsed;
                skipped.push({ season, arrears: this._seasonArrears, report: this._seasonReportOf(payload.advance, payload, planSeasonAdvanceFlow(season)) });
                this._collectSeasonWrap(payload, null);
                return payload;
            }, () => {
                const now = adultIds();
                const grew = Array.from(now).some((id) => !adults.has(id));
                adults = now;
                return grew;
            }, FAST_FORWARD_MAX_SEASONS, () => services().session.seasonGateStageId() !== null || this._isYearEndDefenseDue());
            this._fileFastForwardSheets(skipped);
            // 快進至少推進一季才算換季成功；首季就丟（reason error、seasons 0）不清
            this.onSeasonAdvanceSucceeded(result.seasons > 0);
            const where = result.last ? seasonText(result.last.advance.current) : seasonText(session.gameTime);
            const gate = result.reason === 'year-end-defense' ? session.seasonGateStageId() : null;
            const reason = gate
                ? gate === FIRST_YEAR_WINTER_RAID_ID
                    ? services().i18n.tr('story.first_year.winter_raid.fast_forward_v2', '黃巾夜襲還沒打，打贏才能跨年')
                    : session.gameTime.currentSeason < 3
                        ? services().i18n.tr('story.opening.gate.fast_forward', '城郊黃巾還沒打贏，打贏才能進入下一季')
                        : services().i18n.tr('story.first_year.autumn_gate.fast_forward', '城郊黃巾還沒打贏，打贏才能進入冬天')
                : result.reason === 'story'
                ? services().i18n.tr('ui.season_story.fast_forward_reason', FAST_FORWARD_REASON_TEXT.story)
                : FAST_FORWARD_REASON_TEXT[result.reason];
            services().event.emit('SHOW_TOAST', {
                message: services().i18n.tr('ui.lobby.toast.fast_forward', '快轉 {0} 季，來到{1}：{2}', String(result.seasons), where, reason),
                duration: 3,
            });
            // 快轉沒有季度結算窗：大廳任務的成敗與入帳總額用提示補上（PROG-2-9130）
            if (hall.settled > 0) {
                // Resources go to the reward screen below; only the experience total stays in the toast
                const gained = hall.generalExp > 0 ? services().i18n.tr('ui.lobby.toast.general_exp', '武將經驗 +{0}', String(hall.generalExp)) : '';
                services().event.emit('SHOW_TOAST', {
                    message: services().i18n.tr('ui.lobby.toast.hall_report', '大廳任務回報 {0} 件：成功 {1}、失敗 {2}{3}', String(hall.settled), String(hall.succeeded), String(hall.settled - hall.succeeded), gained ? services().i18n.tr('ui.lobby.toast.hall_report_gain', '\n入帳 {0}', gained) : ''),
                    duration: 3.5,
                });
            }
            const wrapOn = this._seasonWrap.enabled;
            if (!wrapOn) this._autoReward('seasonIncome', rewardNotice('season_income', income, [], 'yamen'), this._missionRewardNotice(hallCards));
            this._refreshLobbyHallTopbar();
            this._refreshHallBoard();
            // 快轉停在一次性季事件：看完小卡再出合一頁或回報卡，免得疊在一起
            this._noteStories(result.last?.storyEvents);
            this._eventModals.story(result.last?.storyEvents);
            if (result.last?.storyEvents) await this._eventModals.whenIdle();
            // 快轉期間累積的回報卡合成一疊，最後一次看（逐季不彈窗；PROG-2-9966）；合一頁開啟時回報列在頁面裡
            if (wrapOn) this._seasonWrap.show(); else await this._showMissionReportStack(hallCards);
        } finally {
            this._fastForwarding = false;
            // 快轉期間只收事件，停下來合演一次
            this._lobbyHall?.playWorldWar();
            this._refreshDomestic();
            this._openSeasonChronicle('season-advance');
            this._syncSeasonEventPopup();
            this._syncLineagePopup();
            // 快轉跨年時沒有季報：歲末結算記下的年份在這裡補開頒獎典禮
            this._openYearEndCeremony();
        }
    }

    /**
     * 季末小報（PROG-2-10150，doc_spec_1345）：把既有數據（日誌、心智事件、官階、名冊增減）整理成三行大事＋一句吐槽。
     * 組稿失敗（資料異常等）一律略過不擋後續彈窗；Promise 在小報收起後完成。
     */
    private _buildSeasonNewsView(
        advance: { previous: GameTimeState; current: GameTimeState },
        before: { tier: number; roster: readonly GeneralConfig[] },
    ): SeasonNewsView | null {
        try {
            const session = services().session;
            const after = session.roster;
            const names = new Map<string, string>();
            for (const g of [...before.roster, ...after]) names.set(g.id, g.name);
            const beforeIds = new Set(before.roster.map((g) => g.id));
            const isAdult = (g: GeneralConfig): boolean => (g.age ?? 0) >= 16 && g.status !== 'dead' && !(g as { isMentorCard?: boolean }).isMentorCard;
            const mind = after.flatMap((g) => session.mind.recentMemories(g.id, 12).map((m) => ({
                generalId: g.id, kind: m.kind, season: m.season,
                // 結緣事件的 id 以 bond-marriage: 開頭（MindMarriage），當作「婚嫁」標記
                tags: m.id.startsWith('bond-marriage:') ? ['marriage'] : [],
            })));
            const nowTier = session.officerState.currentTier;
            const facts = collectSeasonNewsFacts({
                journal: session.queryJournal(),
                sinceTimestamp: seasonJournalStamp(advance.previous.currentYear, advance.previous.currentSeason),
                mind,
                mindSinceSeason: advance.previous.totalSeasonsElapsed,
                promotion: nowTier > before.tier ? { rankName: officerDisplayOf(session.officerState, null, this._zhTr).rankName || '', generalId: session.leadGeneralId ?? undefined } : null,
                recruits: after.filter((g) => !beforeIds.has(g.id) && isAdult(g)).map((g) => ({ id: g.id, name: g.name })),
                nameOf: (id) => names.get(id),
            }, this._seasonNewsRules);
            const rosterIds = new Set(after.map((g) => g.id));
            const issue = buildSeasonNews(facts, this._seasonNewsRules, {
                seasonIndex: advance.current.totalSeasonsElapsed,
                // 主將優先，其次成年武將，最後連少年（開局只有幼苗）也行：小報一定有人吐槽
                fallbackRoasterIds: [session.leadGeneralId ?? '', ...after.filter(isAdult).map((g) => g.id), ...after.filter((g) => g.status !== 'dead' && !(g as { isMentorCard?: boolean }).isMentorCard).map((g) => g.id)],
                rosterIds,
                worldNews: peekSeasonWorldNews(session.clanUuid, advance.previous.totalSeasonsElapsed),
                gazette: this._seasonGazettePool ? { pool: this._seasonGazettePool, seasonOfYear: advance.previous.currentSeason } : undefined,
            });
            const t = (key: string): string => services().i18n.t(key);
            const roaster = after.find((g) => g.id === issue.roasterId);
            return {
                headlines: issue.headlines,
                issueNo: advance.current.totalSeasonsElapsed,
                seasonLabel: seasonText(advance.previous),
                roasterId: roaster ? roaster.id : null,
                roastLine: roaster ? seasonNewsSpokenLine(roaster.id, issue.tone, popupVoiceOf(roaster), t, advance.current.totalSeasonsElapsed, issue.gazetteQuip) : '',
            };
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 季末小報組稿失敗，略過', error);
            return null;
        }
    }

    private async _showSeasonNews(view: SeasonNewsView): Promise<void> {
        if (!this.node?.isValid) return;
        try {
            const host = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
            // 小報開著時先收起首年目標卡，免得壓住小報標題（總 PM 12/16 第 2 段順手修）
            const year1Host = this.node.getChildByName('Year1GoalsHost');
            const year1WasOn = !!year1Host?.active;
            if (year1Host) year1Host.active = false;
            this._seasonNewsShowing = true;
            try {
            await this._seasonNewsPopup.show(host, view);
            } finally {
                this._seasonNewsShowing = false;
                if (year1Host?.isValid) year1Host.active = year1WasOn;
                // 小報期間巡檢可能想叫回卡片而被擋下：讓下一輪巡檢再叫一次
                if (!year1WasOn) this._year1HiddenByPanel = true;
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 季末小報開啟失敗', error);
        }
    }

    /** 換季結果組成季報版面資料（手動換季與快轉共用） */
    private _seasonReportOf(
        advance: { current: Parameters<typeof seasonText>[0] },
        from: {
            quarterlyReports?: SeasonReportOpenPayload['reports'];
            hallMissionReport?: { lines?: SeasonReportOpenPayload['hallMissionLines'] } | null;
            seasonReportSections?: SeasonReportOpenPayload['sections'];
        },
        limits: Pick<SeasonReportOpenPayload, 'bondRowLimit'>,
    ): SeasonReportOpenPayload {
        return {
            seasonLabel: seasonText(advance.current),
            reports: from.quarterlyReports ?? [],
            hallMissionLines: from.hallMissionReport?.lines ?? [],
            sections: from.seasonReportSections ?? [],
            // 各城上繳那一行的原文（?cityTribute=1 才有）：季報點它開各城收益總表
            cityTributeLine: cityTributeReportLines(services().session.cityTributeSnapshot?.line, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args))[0],
            rankPreviewLine: nextRankPreviewLine(services().session.officerState.currentTier),
            bondRowLimit: limits.bondRowLimit,
            onRequestClose: () => undefined,
        };
    }

    /** 快轉經過的季報寄進信箱：只寄最近一年，信箱紀要有上限，全寄會把其他未讀擠掉 */
    private _fileFastForwardSheets(sheets: readonly FastForwardSheet[]): void {
        for (const sheet of sheets.slice(-FAST_FORWARD_SHEET_SEASONS)) this._fileSeasonSheets(sheet.season, sheet.report, null, sheet.arrears);
    }

    /** 本季戰報與小報寫進信箱（紅點）；本次遊玩期間可從信箱點開完整版面 */
    private _fileSeasonSheets(season: number, report: SeasonReportOpenPayload, news: SeasonNewsView | null, arrears: string[] = this._seasonArrears): void {
        const session = services().session;
        this._seasonSheets = { season, report, news };
        const texts = buildSeasonReportPanelTexts(report.seasonLabel, report.reports, report.hallMissionLines, '', report.sections);
        // 只存前幾行：欠薪提醒最前、接著人口與民心
        const body = [texts[SEASON_REPORT_POPULATION_LABEL_PATH], texts[SEASON_REPORT_ACTIONS_LABEL_PATH], texts[SEASON_REPORT_HALL_LABEL_PATH]];
        this._seasonSheetLines = [texts[SEASON_REPORT_POPULATION_LABEL_PATH]];
        const notes = [buildSheetDigestNote('report', season, report.seasonLabel, [...arrears, ...body])];
        // 欠薪另外一則未讀，紅點不會跟著戰報看過就消失
        if (arrears.length > 0) notes.push({ ...buildSheetDigestNote('report', season, report.seasonLabel, arrears), id: `arrears-${season}` });
        if (news) {
            const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
            notes.push(buildSheetDigestNote('news', season, news.seasonLabel, news.headlines.map((h) => formatSeasonNewsHeadline(h, t))));
        }
        if (session.fileSeasonDigest(notes) === 0) return;
        void session.save().catch(() => undefined);
        this._mindPanel?.refresh();
    }

    /** 本季結果交件進換季清單；快轉沒有戰報與小報，news 傳 null */
    private _collectSeasonWrap(
        payload: SeasonWrapAdvanceResult, news: SeasonNewsView | null,
        before?: { tier: number; roster: readonly GeneralConfig[] },
    ): void {
        if (!this._seasonWrap.enabled) return;
        const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        const again = this._seasonArrearsAgain;
        this._seasonWrap.collect(seasonWrapSettleOf(payload, {
            arrears: this._seasonArrears.map((text, i) => () => again()[i] ?? text),
            sheet: news ? this._seasonSheetLines : [],
            headlines: news?.headlines.map((h) => () => formatSeasonNewsHeadline(h, t)) ?? [],
            highlights: before ? this._seasonHighlights(before) : [],
        }));
    }

    /** 本季新加入的成年武將與官階晉升 */
    private _seasonHighlights(before: { tier: number; roster: readonly GeneralConfig[] }): Array<{ kind: 'recruit' | 'promotion'; generalId?: string; name: string }> {
        const session = services().session;
        const had = new Set(before.roster.map((g) => g.id));
        const recruits = session.roster
            .filter((g) => !had.has(g.id) && g.status !== 'dead' && (g.age ?? 0) >= BREEDING_MIN_AGE)
            .map((g) => ({ kind: 'recruit' as const, generalId: g.id, name: g.name }));
        const rank = session.officerState.currentTier > before.tier ? officerDisplayOf(session.officerState, null, this._zhTr).rankName : '';
        return rank ? [{ kind: 'promotion', generalId: session.leadGeneralId ?? undefined, name: rank }, ...recruits] : recruits;
    }

    /** 合一頁底下「收下後還有幾件事要決定」 */
    private _pendingDecisionCount(): number {
        const session = services().session;
        return [
            this._lordInteractionHost?.hasPending() === true, !!session.pendingSeasonEvent, this._daughterRoute?.hasPending() === true,
            this._marriageProposal?.hasPending() === true, !!session.pendingLineageMilestone, session.shouldShowOpeningRedFace,
        ].filter(Boolean).length;
    }

    /** 讀取季末發薪參數（PROG-2-10651）；缺欄位或讀取失敗回傳 null，本季略過發薪並提示 */
    private async _loadSeasonPayrollConfig(): Promise<SeasonPayrollConfig | null> {
        try {
            const config = parseSeasonPayrollConfig(await services().resource.loadJson<unknown>('data/season-payroll.provisional'));
            if (!config) UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] season-payroll 參數缺欄位，本季略過發薪');
            return config;
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] season-payroll 參數讀取失敗，本季略過發薪', error);
            return null;
        }
    }

    /** 換季推進成功的共用收尾：清本次邀約記憶（跳過旗標）。正常換季與快進換季都只走這裡 */
    private onSeasonAdvanceSucceeded(ok: boolean): void {
        if (shouldClearInviteVisitAfterAdvance({ ok })) resetOpeningInviteVisit();
    }

    /** 推進一季並府庫發薪（PROG-2-10651）：薪水扣府庫黃金與軍糧、轉蛋金不動；稅入、發薪、欠薪與警告合併成換季提示 */
    private async _advanceSeasonWithSalaries() {
        const session = services().session;
        // 換季時天下大勢會發季度報告；暫時監聽，只讀事件取征戰戰果摘要（PROG-2-11323）
        let worldReport: SeasonWorldReport | null = null;
        const offWorldReport = services().event.on<SeasonWorldReport>(GAME_SESSION_EVENTS.WorldSeasonReport, (r) => { worldReport = r; });
        let payload: Awaited<ReturnType<GameSession['advanceSeason']>>;
        try {
            // 上一季換季後、季末步驟跑完前被關掉：先補上再往下走
            if (session.seasonEndUnsettled?.()) await session.settleMissedSeasonEnd(services().api, await this._loadSeasonPayrollConfig());
            payload = await session.advanceSeason();
        } finally {
            offWorldReport();
        }
        const warLines = worldReport
            ? [summarizeWarSeason(worldReport, (key, ...args) => services().i18n.t(key, ...args), { nameOf: (id) => nationDef(id)?.name ?? id })].filter((l): l is string => l !== null)
            : [];
        session.reportTodayThree({ type: 'advance-season' });
        this._refreshTodayThree();
        this._lobbyHall?.playWorldWar(this._fastForwarding);
        // 季末四步一次落盤：中途被關掉就停在換季剛完成的狀態，下次換季前整套補跑，不會重複發
        const releaseSaves = session.holdSeasonSaves?.();
        // 季末第 ① 步：武將成品掛單（PROG-2-10897，庫存來源 PROG-2-10901）：依各武將成品庫存規劃並扣貨
        const listingAdded = await session.planSeasonEndListings();
        const listingLines = seasonEndListingLines(listingAdded, (key, ...args) => services().i18n.t(key, ...args));
        // 季末第 ② 步：NPC 買家採購（PROG-2-10914）：可買到本季新掛單，成交金額計入府庫黃金
        const npcBuy = await session.planSeasonEndNpcBuys(services().api);
        const npcBuyLines = seasonEndNpcBuyLines(npcBuy.bought, npcBuy.gold, (key, ...args) => services().i18n.t(key, ...args));
        // 季末第 ③ 步：府庫發薪（PROG-2-10651）
        const config = await this._loadSeasonPayrollConfig();
        const report = config ? await session.settleSeasonPayroll(config) : null;
        this._treasuryStatus?.setLastReport(report);
        // 發薪明細（稅入、發薪、府庫餘額、欠薪、警告、下野）併進季報「本季行動」，換季後在季報看得到
        const payrollLines = report && config
            ? formatSeasonPayrollNotices(report, config.unpaidLoyaltyPenalty, (key, ...args) => services().i18n.t(key, ...args))
            : [];
        // 武將打工段併進季報（錢已在發薪時入帳，這裡只顯示）
        const workLines = report
            ? seasonWorkReportLines(report.work, report.season, (id) => session.roster.find((g) => g.id === id)?.name ?? id,
                (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args))
            : [];
        // 同一季的人事消息合併成一則，避免 toast 互相重疊
        const notices: string[] = [];
        if (payload.forcedRetirementNames?.length) {
            notices.push(formatForcedRetirementNotice(payload.forcedRetirementNames));
        }
        if (!config) {
            notices.push(services().i18n.t('ui.payroll.config_failed'));
        }
        if (notices.length > 0) {
            services().event.emit('SHOW_TOAST', { message: notices.join('\n'), duration: 3 });
        }
        // 季末第 ④ 步：赤字安全閥（PROG-2-10980，PROG-2-10985 接線）：糧草見底時未成交食物下架轉糧草（最後一步）
        const delisted = session.applySeasonEndGrainDelist(config);
        await releaseSaves?.();
        if (session.saveFailing) showSeasonUnsaved(this.node);
        const delistLines = seasonEndGrainDelistLines(delisted, (key, ...args) => services().i18n.t(key, ...args));
        this._seasonArrearsAgain = () => (report && config
            ? formatSeasonArrearsNotices(report, config.unpaidLoyaltyPenalty, (key, ...args) => services().i18n.t(key, ...args))
            : []);
        this._seasonArrears = this._seasonArrearsAgain();
        // 強鄰剛接壤：提醒一次
        const border = session.peekHegemonNews().border;
        if (border) {
            this.scheduleOnce(() => openHegemonBorder(this.node, border, PLAYER_LORD_ID, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
                (nationId) => this._rivalUx().openDiplomacy(nationId)), 0);
        }
        // 丟了城：彈一次，能直接去征伐奪回（征伐沒開放就只告知）
        const lost = session.peekCitiesLost();
        if (lost.length > 0) {
            this.scheduleOnce(() => openSiegeLost(this.node, lost, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
                lobbyActionLock('governorHall', session.officerState.currentTier).locked ? undefined : (nationId) => this._rivalUx().openCampaign(nationId)), 0);
        }
        return { ...payload, seasonReportSections: mergePayrollIntoSeasonSections(payload.seasonReportSections ?? [], [...hegemonNewsLines(session.peekHegemonNews(), PLAYER_LORD_ID, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)), ...siegeReportLines(session.peekPlayerSieges(), session.peekCitiesLost(), (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)), ...warLines, ...cityTributeReportLines(report?.cityTribute, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)), ...npcBuyLines, ...payrollLines, ...workLines, ...listingLines, ...delistLines]) };
    }

    /** 今年的年終守城還沒打、而且守城遭遇資料有讀到（讀不到時不擋換季，PROG-2-9426） */
    private _isYearEndDefenseDue(): boolean {
        const session = services().session;
        return this._defenseEncounters.length > 0 && session.isYearEndDefenseDue();
    }

    /** 第一年秋／冬的劇情關沒打贏：換季前說明原因並可直接前往開打；回 true 表示這次不換季 */
    private _askSeasonGate(): boolean {
        const stageId = services().session.seasonGateStageId();
        if (!stageId) return false;
        const i18n = services().i18n;
        const raid = stageId === FIRST_YEAR_WINTER_RAID_ID;
        showConfirmModal(this.node, {
            key: 'story.season-gate',
            title: raid
                ? i18n.tr('story.first_year.winter_raid.due.title_v2', '年關夜襲')
                : i18n.tr('story.first_year.autumn_gate.title_v2', '黃巾還在城郊'),
            body: raid
                ? i18n.tr('story.first_year.winter_raid.due.body_v2', '黃巾殘部摸到城郊。打贏才能進第二年。輸了不扣任何東西，可馬上再打。')
                : services().session.gameTime.currentSeason < 3
                    ? i18n.tr('story.opening.gate.body', '打贏城郊這一仗，才能進入下一季。輸了不扣任何東西，可以馬上再打。')
                    : i18n.tr('story.first_year.autumn_gate.body', '打贏城郊這一仗，才能進入冬天。輸了不扣任何東西，可以馬上再打。'),
            buttons: [
                { label: i18n.tr('story.first_year.season_gate.go', '前往'), primary: true, onClick: () => { this._chooseSortieMode(); } },
                { label: i18n.tr('story.first_year.winter_raid.due.later', '先回大廳') },
            ],
        });
        return true;
    }

    /** 年終守城沒有任何人能出戰：換季前先提醒，確定才直接算輸、照樣跨年；有人能出戰回 false */
    private _askUndefendedYearEnd(): boolean {
        const session = services().session;
        if (session.getDeployableGenerals().length > 0) return false;
        const i18n = services().i18n;
        showConfirmModal(this.node, {
            key: 'yearend.undefended',
            title: i18n.tr('battle.yearend.undefended.title', '城裡沒人留守'),
            body: i18n.tr('battle.yearend.undefended.body', '今年的年終守城沒有任何武將能出戰。現在換季就直接算守城失敗，民心會下降。'),
            buttons: [
                {
                    label: i18n.tr('battle.yearend.undefended.confirm', '照樣換季'), primary: true, onClick: () => {
                        const lost = session.forfeitUndefendedYearEnd();
                        if (!lost) return;
                        services().event.emit('SHOW_TOAST', { message: i18n.tr('battle.yearend.undefended.lost', '沒人守城，年終守城失敗，民心 {0}', String(lost.moraleDelta)), duration: 4 });
                        void this._onClickAdvanceSeason();
                    },
                },
                { label: i18n.tr('battle.yearend.undefended.cancel', '先回大廳') },
            ],
        });
        return true;
    }

    /**
     * 年終守城開打（PROG-2-9426，使用者 11/20 裁決）：依年度選檔，最強鄰國的君主來攻；
     * 我方主將與牌組沿用大廳出戰設定（同一般出征）。來犯主將不在武將資料裡時沿用遭遇預設的敵將。
     */
    private async _startYearEndDefense(): Promise<void> {
        const session = services().session;
        const tier = yearEndDefenseTierFor(session.gameTime.currentYear, this._yearEndDefense);
        const encounter = this._defenseEncounters.find((e) => e.id === tier.encounterId) ?? this._defenseEncounters[0];
        if (!encounter) return;
        const invader = strongestInvader(session.rivals, session.rivalRulerIds);
        const knownInvader = invader && this._generals.some((g) => g.id === invader.generalId) ? invader : null;
        this._lordWarPrep = null;
        // 先停在編制頁：看得到對手、能換人換兵；取消就回大廳補兵，下次推進再打（年份進度不動）
        this._yearEndPrep = knownInvader ? { ...encounter, enemyGeneralId: knownInvader.generalId } : encounter;
        this._sortieFromBattleEntry = true;
        services().event.emit('SHOW_TOAST', {
            message: services().i18n.tr('battle.yearend.prepare', '{0}壓境！先編好隊伍再出戰；要補兵可按取消回大廳', knownInvader ? services().i18n.tr('ui.lobby.invader.nation_army', '{0}大軍', knownInvader.nationName) : services().i18n.tr('ui.lobby.invader.unknown', '敵軍')),
            duration: 4,
        });
        await this._openFirstBattleLoadout();
    }

    /** 有諸侯打到城下：出戰前問要不要迎戰。不理就照原本出征，戰事到期對方自己收兵。回 true 表示已開窗 */
    private _askLordDefense(onLater?: () => void): boolean {
        const war = services().session.pendingLordDefense(this._lordWarSkipped);
        if (!war || this._defenseEncounters.length === 0) return false;
        const i18n = services().i18n;
        const tr = (key: string, zhTW: string, ...args: string[]): string => i18n.tr(key, zhTW, ...args);
        this._lordDefenseModal = showConfirmModal(this.node, {
            key: 'lordwar.defense',
            title: i18n.tr('battle.lordwar.title', '{0}圍城', war.nationName),
            body: rivalGrowthFlagged()
                ? siegeDefenseBody(war, services().session.peekPlayerSieges(), tr)
                : i18n.tr('battle.lordwar.body', '打贏敵軍就退。輸了城不會丟，只會被掠走一些軍糧。不理會，敵軍久了也會自己收兵。'),
            buttons: [
                { label: i18n.tr('battle.lordwar.fight', '迎戰'), primary: true, onClick: () => { void tapGuard.runExclusive(() => this._startLordDefense(war)); } },
                { label: i18n.tr('battle.lordwar.later', '先不理'), onClick: () => { this._lordWarSkipped.add(war.warId); if (onLater) onLater(); else this._chooseSortieMode(); } },
            ],
        });
        return true;
    }

    /** 換季提示：這一季還沒跳過、而且有待守的諸侯來攻（同一套守城窗，先不理只記本次大廳不再問） */
    private _lordAttackDue(): boolean {
        const session = services().session;
        if (!this._lordDefenseDue()) return false;
        return !lordAttackNoticeSeen(this._lordAttackStore(), session.clanUuid, session.gameTime.totalSeasonsElapsed);
    }

    /** 守城窗是否還該問（不管是換季提示或出征前的問）：有待守戰事、沒選過先不理、有守城關卡 */
    private _lordDefenseDue(): boolean {
        const war = services().session.pendingLordDefense(this._lordWarSkipped);
        return !!war && this._defenseEncounters.length > 0;
    }

    /** 來攻提示的已看紀錄：本機存放；拿不到本機儲存時退回記憶體（同 WorldWarShowLayer） */
    private _lordAttackStore(): SeenStorage {
        return defaultKeyValueStore() ?? { getItem: (k) => lordAttackMemory.get(k) ?? null, setItem: (k, v) => { lordAttackMemory.set(k, v); } };
    }

    /** 換季提示開窗：先記下這一季已跳過，再用守城窗；先不理後接回自動跳窗佇列 */
    private _openLordAttackNotice(): void {
        const session = services().session;
        markLordAttackNoticeSeen(this._lordAttackStore(), session.clanUuid, session.gameTime.totalSeasonsElapsed);
        this._askLordDefense(() => this._pumpAutoPopups());
    }

    /** 沿用年終守城的關卡、守軍編法與編制流程，敵將換成宣戰的諸侯 */
    private async _startLordDefense(war: { warId: string; generalId: string }): Promise<void> {
        const tier = yearEndDefenseTierFor(services().session.gameTime.currentYear, this._yearEndDefense);
        const encounter = this._defenseEncounters.find((e) => e.id === tier.encounterId) ?? this._defenseEncounters[0];
        if (!encounter) return;
        const known = this._generals.some((g) => g.id === war.generalId);
        this._yearEndPrep = known ? { ...encounter, enemyGeneralId: war.generalId } : encounter;
        this._lordWarPrep = war.warId;
        this._sortieFromBattleEntry = true;
        await this._openFirstBattleLoadout();
    }

    /** 大地圖出征「親自指揮」：先停在編制頁，確認才開打；取消不扣次數（次數在打完時才記） */
    private async _startPersonalSortie(nationId: string): Promise<boolean> {
        const session = services().session;
        const plan = session.planPersonalSortie(nationId);
        const sortie = plan?.personalSortie;
        if (!plan || !sortie || this._blockReworkSortie(plan)) return false;
        const i18n = services().i18n;
        const city = i18n.tr(`world.city.${sortie.cityId}`, cityZhFallback(sortie.cityId));
        this._yearEndPrep = { ...plan, name: i18n.tr('battle.personal_sortie.name', '{0}之戰', city) };
        this._lordWarPrep = null;
        this._sortieFromBattleEntry = true;
        this._rivalWire?.closeAll();
        await this._openFirstBattleLoadout();
        return true;
    }

    /** 編制頁按下確認後才真的開打；自動代打一律先關，讓玩家自己指揮這一仗 */
    private async _launchYearEndDefense(encounter: EncounterConfig): Promise<void> {
        if (await this._yieldToUnfinishedBattle()) return;
        const lordWarId = this._lordWarPrep;
        this._yearEndPrep = null;
        this._lordWarPrep = null;
        this._loadoutGate.reset();
        saveBattleControlPrefs({ autoPlay: false });
        await this._ensureWeatherSeasonTable();
        const params = this._buildBattleEntryParams(undefined, encounter);
        void this._sortieHint?.complete();
        services().scene.switchScene(SceneName.Battle, {
            ...params,
            ...(lordWarId ? { lordWarId } : {}),
            ...(encounter.personalSortie ? { runtimeEncounter: encounter } : {}),
            // 盟軍正好是要打的那一家：不會來幫忙打自己
            ...(encounter.personalSortie && params.allyAid?.ref?.nationId === encounter.personalSortie.nationId ? { allyAid: undefined } : {}),
            enemyGeneralId: encounter.enemyGeneralId,
            tutorial: false,
            teachingSpirit: null,
        });
    }

    /** 先補建換年用面板再換年；其餘背景面板照排程繼續掛（PROG-2-10163） */
    private async _resumeYearEndRolloverEarly(scheduler: LobbyMountScheduler): Promise<void> {
        try {
            for (const id of YEAR_END_RESUME_MOUNT_IDS) await scheduler.demand(id);
        } catch (error) {
            UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 換年用面板補建失敗，仍嘗試自動換年', error);
        }
        await this._resumeYearEndRollover();
    }

    /** 賞賜在歲末結算當下入帳：掛在大廳就緒時，不等背景的年報面板 */
    private _bindYearEndReward(): void {
        this._sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.YearEnded, (payload?: unknown) => {
            const year = (payload as YearReport | undefined)?.year ?? 0;
            if (year > 0) seasonPanels.settleYearEndReward(this._seasonPanelsCtx, year);
        }));
    }

    /** 畫面重建前還沒看完的典禮：背景面板掛好後補開（有別的窗開著就排隊） */
    private _reopenUnwatchedCeremony(): void {
        const session = services().session;
        // 上次典禮沒走完就被關掉：先裝回結果（要在補送之前）
        seasonPanels.restoreUnfinishedCeremony(this._seasonPanelsCtx);
        // 上一次入帳沒成功的話先補送（同一 grantKey 不重複發）
        void seasonPanels.retryYearEndReward(this._seasonPanelsCtx).catch(() => undefined);
        const year = unwatchedCeremonyYear(session.clanUuid);
        if (year <= 0 || year > session.lastCeremonyYear) return;
        this._pendingCeremonyYear = year;
        this._openYearEndCeremony();
    }

    /** 年終守城打完回到大廳時還停在第 4 季：自動換到下一年（勝敗都換，PROG-2-9426） */
    private async _resumeYearEndRollover(): Promise<void> {
        const session = services().session;
        if (!this.node?.isValid || !isYearEndRolloverPending(session.gameTime, session.yearEndDefenseYear)) return;
        // 俘虜處置頁還開著：換季彈窗（戰報、季報、威脅…）排到它收起之後，不疊在它上面（PROG-2-12475）
        if (this._prisonerShowing()) { this._rolloverWaitsForPrisoner = true; return; }
        // 頓悟小卡開著或還在排隊：回答完再換年
        if (this._epiphanyPending()) { this._rolloverWaitsForEpiphany = true; return; }
        await this._onClickAdvanceSeason();
        // 守城後回大廳換年：季報若沒走到關閉回呼，待播年份仍在，這裡再補一次（沒有待播年份時什麼都不做）
        this._openCeremonyIfMissed();
    }

    private _epiphanyPending(): boolean {
        return this._epiphanyCard?.asking === true || this._windows?.isWaiting('epiphany') === true;
    }

    /** 小卡沒了（回答、作廢、沒出卡都算）就把等著的換年接著跑 */
    private _resumeRolloverAfterEpiphany(): void {
        if (!this._rolloverWaitsForEpiphany || this._epiphanyPending()) return;
        this._rolloverWaitsForEpiphany = false;
        void this._resumeYearEndRollover();
    }

    /** 有待播的典禮、沒在播、也沒有流程會接手時補開一次 */
    private _openCeremonyIfMissed(): void {
        if (shouldFallbackOpenCeremony({ pendingCeremonyYear: this._pendingCeremonyYear, ceremonyActive: Boolean(this._ceremonyHost?.node.active), seasonFlowPending: this._seasonFlowPending || Boolean(this._autoPopups?.holds('yearEnd')) })) this._openYearEndCeremony();
    }

    /** 換季彈窗流程中途出錯：放掉旗標後補判典禮，不然沒有人會再開它 */
    private _abortSeasonFlow(error: unknown): void {
        this._seasonFlowPending = false;
        UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 換季彈窗流程中斷', error);
        if (this.isValid) this._openCeremonyIfMissed();
    }

    /** 換季前段佇列的「略過全部」：清掉排隊中的純資訊彈窗，顯示中的若可略過就收起（PROG-2-11020） */
    private _onSeasonSkipAll(): void {
        const queue = this._seasonPopupQueue;
        if (!queue) return;
        const result = queue.skipAll();
        if (result.closeCurrent) this._seasonPopupCloser?.();
        this._refreshSeasonSkipAll();
    }

    /** 佇列有 2 則以上純資訊彈窗（含顯示中）才露出「略過全部」鈕（PROG-2-11020） */
    private _refreshSeasonSkipAll(): void {
        if (!this.node?.isValid) return;
        const host = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        const queue = this._seasonPopupQueue;
        this._seasonSkipButton.setVisible(host, !!queue && canOfferSkipAll(queue), () => this._onSeasonSkipAll());
    }

    /** 換季前段佇列結束：清掉佇列與略過鈕 */
    private _startAutoPopups(alreadyShown: number, openChronicle: boolean): void {
        // 季報換季時只收信箱、不開窗，不進排隊
        if (openChronicle) this._openSeasonChronicle('season-advance');
        // 成長小事要查詢才知道有沒有：查完才排隊，避免空排或跟別的窗疊在一起
        // 查詢期間旗標要舉著，不然典禮補開會搶在年度總結前面；查成查敗、排好或出錯都要放掉
        this._seasonFlowPending = true;
        const growth = this._childGrowthPopup?.hasPending() ?? Promise.resolve(false);
        void growth.catch(() => false)
            .then((hasGrowth) => { if (this.isValid) this._runAutoPopups(alreadyShown, hasGrowth); })
            .then(() => { this._seasonFlowPending = false; }, (error) => this._abortSeasonFlow(error));
    }

    private _runAutoPopups(alreadyShown: number, hasGrowth: boolean): void {
        const session = services().session;
        const active = (host: { node: Node } | null | undefined): boolean => Boolean(host?.node?.isValid && host.node.active);
        const yearReport = this._pendingYearReport;
        this._pendingYearReport = null;
        const yearChange = yearReport !== null || this._pendingCeremonyYear > 0;
        let reportUp = false;
        let growing = false;
        const reportHost = (): Node | null => this.node.scene?.getComponentInChildren(Canvas)?.node.getChildByName('YearReportHost') ?? null;
        const steps: AutoPopupStep[] = [
            {
                // 諸侯來攻玩家城：守城提示（同季一次），排在一般訊息前面
                // 換年時排到年度總結、典禮、其他獎勵窗之後（選迎戰會離開大廳，之後補不回來）
                id: 'lordAttack', decision: true, expires: true, last: yearChange,
                pending: () => this._lordAttackDue(),
                open: () => this._openLordAttackNotice(),
                isOpen: () => this._lordDefenseModal?.isValid === true && this._lordDefenseModal.active,
            },
            {
                // 年度總結 → 年終典禮（名門榜、回顧）是同一個流程，只算一個窗
                id: 'yearEnd', decision: true, expires: true,
                pending: () => yearReport !== null || this._pendingCeremonyYear > 0,
                open: () => {
                    if (yearReport) { this._openYearReport(yearReport); reportUp = true; } else this._openYearEndCeremony();
                },
                isOpen: () => {
                    if (reportUp && (this._yearBookOpen || reportHost()?.active || this._yearReport?.isPending)) return true;
                    if (reportUp) { reportUp = false; this._openYearEndCeremony(); }
                    return this._windows.isWaiting('ceremony') || active(this._ceremonyHost);
                },
            },
            { id: 'daughter', decision: true, expires: false, pending: () => this._daughterRoute?.hasPending() === true, open: () => this._openDaughterRoutePopupIfPending(), isOpen: () => this._windows.isWaiting('daughter') || active(this._daughterRouteHost) },
            { id: 'marriage', decision: true, expires: true, pending: () => this._marriageProposal?.hasPending() === true, open: () => this._openMarriageProposalPopupIfPending(), isOpen: () => this._windows.isWaiting('marriage') || active(this._marriageProposalHost) },
            { id: 'lineage', decision: true, expires: false, pending: () => session.pendingLineageMilestone !== null && session.pendingLineageMilestone !== undefined, open: () => this._syncLineagePopup(), isOpen: () => this._windows.isWaiting('lineage') || active(this._lineagePopup?.host) },
            { id: 'jealousy', decision: true, expires: false, pending: () => !yearChange && Boolean(this._jealousyHost && this._jealousyPanel) && this._bondingJealousy.pickJealousySpouse(session.spouseIds(), session.gameTime.currentYear) !== null, open: () => this._maybeTriggerJealousy(), isOpen: () => this._windows.isWaiting('jealousy') || active(this._jealousyHost) },
            { id: 'childGrowth', decision: true, expires: false, pending: () => hasGrowth, open: () => { growing = true; void this._childGrowthPopup?.open().catch(() => false).then(() => { growing = false; }); }, isOpen: () => growing || this._childGrowthPopup?.isOpen === true },
        ];
        // 第一年：只剩這一串的名額；換年至少留年度總結那一個
        const capped = lobbyPopupBudget.active;
        const left = Math.max(yearChange || this._marriageProposal?.hasPending() === true ? 1 : 0, lobbyPopupBudget.remaining());
        this._autoPopups = new AutoPopupRun(steps, capped ? left : yearChange ? YEAR_CHANGE_POPUP_CAP : AUTO_POPUP_CAP, capped ? 0 : alreadyShown, (ids) => this._fileWaitingNote(ids));
        this._pumpAutoPopups();
    }

    private _pumpAutoPopups(): void {
        const run = this._autoPopups;
        if (!run || !this.isValid) return;
        run.pump(!this._eventModals.isIdle() || this._prisonerShowing() || this._epiphanyCard?.asking === true || !isHallIdle(this._activeCanvasHostNames()));
        if (run.done) this._autoPopups = null;
    }

    /** 超過上限的窗不跳：每件事一則信箱紀要亮紅點，點「去看看」直接開那個窗 */
    private _fileWaitingNote(ids: readonly string[]): void {
        const session = services().session;
        const season = session.gameTime.totalSeasonsElapsed;
        const i18n = services().i18n;
        // lordAttack 沒有待辦專屬字串，沿用守城窗標題「{0}圍城」（缺戰事時用後備字）
        const textOf = (id: string): string => id === 'lordAttack'
            ? i18n.tr('battle.lordwar.title', '{0}圍城', session.pendingLordDefense()?.nationName ?? '敵軍')
            : i18n.t(`ui.season_digest.waiting.${id}`);
        const notes = ids.map((id) => ({ ...buildSheetDigestNote('report', season, seasonText(session.gameTime), [textOf(id)]), id: `waiting-${id}-${season}` }));
        if (session.fileSeasonDigest(notes) === 0) return;
        void session.save().catch(() => undefined);
        this._mindPanel?.refresh();
    }

    /** 那件事現在還能不能開（讀檔後也查得到；過期或辦完就沒有「去看看」） */
    private _waitingOpen(noteId: string): boolean {
        const session = services().session;
        switch (noteId.split('-')[1]) {
            case 'marriage': return this._marriageProposal?.hasPending() === true;
            case 'daughter': return this._daughterRoute?.hasPending() === true;
            case 'lineage': return Boolean(session.pendingLineageMilestone);
            case 'childGrowth': return Boolean(this._childGrowthPopup);
            case 'jealousy': return this._bondingJealousy.pickJealousySpouse(session.spouseIds(), session.gameTime.currentYear) !== null;
            case 'lordAttack': return this._lordDefenseDue();
            case 'yearEnd': return this._pendingCeremonyYear > 0;
            default: return false;
        }
    }

    private _openWaiting(noteId: string): void {
        if (!this._waitingOpen(noteId)) {
            // 事情已辦完或過期：待辦清掉，不留一則按了沒反應的「去看看」
            services().session.dismissSeasonDigest(noteId);
            this._saveDroppedWaiting();
            return;
        }
        switch (noteId.split('-')[1]) {
            case 'lordAttack': this._askLordDefense(() => undefined); break;
            case 'yearEnd': this._openYearEndCeremony(); break;
            case 'marriage': this._openMarriageProposalPopupIfPending(); break;
            case 'daughter': this._openDaughterRoutePopupIfPending(); break;
            case 'lineage': this._syncLineagePopup(); break;
            case 'childGrowth': void this._openWaitingGrowth(noteId); break;
            case 'jealousy': this._maybeTriggerJealousy(); break;
        }
    }

    private _saveDroppedWaiting(): void {
        this._mindPanel?.refresh();
        void services().session.save().catch(() => undefined);
    }

    /** 孩子小事：有沒有待決要問過才知道；已經沒有就清掉待辦，不留按了沒反應的「去看看」 */
    private async _openWaitingGrowth(noteId: string): Promise<void> {
        const popup = this._childGrowthPopup;
        if (!popup?.host) return;
        try {
            if (await popup.hasPending()) await popup.open();
            else {
                services().session.dismissSeasonDigest(noteId);
                this._saveDroppedWaiting();
            }
        } catch {
            // 查詢失敗：待辦留著，下次再按
        }
    }

    private _endSeasonPopupQueue(): void {
        this._seasonPopupQueue = null;
        this._seasonPopupCloser = null;
        this._refreshSeasonSkipAll();
    }

    /** 收起大廳出征子選單（若開著），換季彈窗才不會疊在子選單上（新手缺口 2026-12-07） */
    private _collapseCityHubSubMenu(): void {
        if (this._cityHubCategory === null) return;
        this._cityHubCategory = null;
        this._refreshCityHub();
    }

    private async _onClickAdvanceSeason(): Promise<void> {
        // 換季結算是非同步的，連點不重入（PROG-2-9116：大廳右上角也接這個入口）
        if (this._advancingSeason || this._fastForwarding) return;
        // 頓悟小卡排隊中或延遲露出中：先換季的話小卡會蓋在換季畫面上
        if (this._epiphanyPending()) return;
        if (this._blockedByAcademy()) return;
        // 第一年秋天沒打贏黃巾、冬天沒打贏夜襲：不能往下走
        if (this._askSeasonGate()) return;
        lobbyPopupBudget.begin(() => isFirstYearPopupCapOn(services().session));
        // 第一年改造流程的冬天：換季前先看歲末盤點
        if (firstYearYearEndCardDue()) {
            this._advancingSeason = true;
            try { await playFirstYearYearEndCard(this.node); } finally { this._advancingSeason = false; }
            // 卡開著時大廳被收掉（切場景）就不接著換季
            if (!this.node?.isValid) return;
        }
        // 第 4 季結束時今年還沒守城：先打年終守城，打完回大廳再換年（PROG-2-9426）
        if (this._isYearEndDefenseDue()) {
            if (this._askUndefendedYearEnd()) return;
            await this._startYearEndDefense();
            return;
        }
        this._advancingSeason = true;
        try {
            // 第一年春天要結束了：還沒在大街認識的少年先補完
            const met: unknown = await playYouthMeetsBeforeSummer(this.node);
            // 併頁開到一半大廳被收掉：不接著換季
            if (met === false) return;
            // 小報要比對換季前後的官階與名冊（PROG-2-10150）
            const newsBefore = { tier: services().session.officerState.currentTier, roster: [...services().session.roster] };
            const { advance, agingEvents, quarterlyReports, hallMissionReport, seasonReportSections, seasonIncome, storyEvents } = await this._advanceSeasonWithSalaries();
            // 換季成功才清邀約跳過記憶（不在按鈕按下時清）；推進丟錯到不了這行。payload 無 ok 欄，成功即傳 ok: true
            this.onSeasonAdvanceSucceeded(true);
            const died = agingEvents.filter((event) => event.type === 'died').length;
            const suffix = died > 0 ? services().i18n.tr('ui.lobby.toast.died_suffix', '（{0} 位武將離世）', String(died)) : '';
            services().event.emit('SHOW_TOAST', {
                message: services().i18n.tr('ui.lobby.toast.enter_season', '進入{0}{1}', seasonText(advance.current), suffix),
                duration: 2,
            });
            // Show what this season brought before the other popups. With the mission report stack off, mission
            // gains would otherwise arrive silently, so they join this screen.
            const incomeNotice = seasonIncome ? rewardNotice('season_income', { gold: seasonIncome.gold, grain: seasonIncome.food, troops: seasonIncome.troops }, [], 'yamen') : null;
            const missionNotice = this._missionRewardNotice(hallMissionReport?.cards ?? []);
            const wrapOn = this._seasonWrap.enabled;
            // 過季就沒的小卡與性格事件先佔名額，收入畫面才看剩不剩
            this._noteStories(storyEvents);
            if (services().session.pendingSeasonEvent) lobbyPopupBudget.force('seasonEvent');
            // 第一年跨年那一串已有歲末卡與年度總結，收入只出提示
            const inBook = this._pendingYearReport !== null && this._yearBookOn();
            if (inBook) {
                // 換年的收入與大廳任務併進年度結算冊，不另開領獎窗
                this._yearBookIncome = { income: seasonIncome ?? null, hall: hallMissionReport ?? null };
            } else if (!wrapOn) {
                const quiet = (!!incomeNotice || !!missionNotice) && ((lobbyPopupBudget.active && advance.current.currentSeason === 1) || !lobbyPopupBudget.take('seasonIncome'));
                if (quiet) this._showToast(services().i18n.tr('ui.first_year.reward_quiet', '本次獎勵已入帳'));
                else void this._eventModals.reward(incomeNotice, missionNotice);
            }
            // 一次性季事件小卡：排在領獎後；下面的換季彈窗等佇列清空才出場
            this._eventModals.story(storyEvents);
            // 大廳任務結算已在換季時入帳：頂欄資源先更新，彈窗一出現數字就是最新的（doc_spec_1178 §9）
            this._refreshLobbyHallTopbar();
            this._refreshHallBoard();
            // 換季彈窗出場前先收起出征子選單，不然彈窗會蓋在子選單上（新手缺口 2026-12-07）
            this._collapseCityHubSubMenu();
            // 首年前 2 季只彈戰報＋決策事件：任務回報與市井奇遇併進信箱，第 3 季起恢復完整流程（PROG-2-10068）
            const flow = planSeasonAdvanceFlow(services().session.gameTime.totalSeasonsElapsed);
            if (flow.fileDigest) this._fileSeasonDigest(hallMissionReport);
            // 季度戰報與三國小報不自動跳窗，改進信箱亮紅點；換季自動跳窗只留收入畫面與需要選擇的事件
            this._fileSeasonSheets(advance.current.totalSeasonsElapsed,
                this._seasonReportOf(advance, { quarterlyReports, hallMissionReport, seasonReportSections }, { bondRowLimit: flow.bondRowLimit }),
                this._seasonNewsView = this._buildSeasonNewsView(advance, newsBefore));
            this._collectSeasonWrap({ advance, seasonIncome, hallMissionReport, quarterlyReports, yearReport: this._pendingYearReport ?? undefined }, this._seasonNewsView, newsBefore);
            // 收入畫面（或合一頁）、諸侯來訪、性格事件也算進自動跳窗上限
            const frontShown = (wrapOn ? Number(this._seasonWrap.hasPage) : incomeNotice || missionNotice ? 1 : 0) + (this._lordInteractionHost?.hasPending() === true ? 1 : 0) + (services().session.pendingSeasonEvent ? 1 : 0);
            const afterNews = (): void => {
                // 彈窗佇列收完時大廳可能已經離場（切場景），之後的彈窗與 session 都不能再碰
                if (!this.isValid) return;
                try {
                    this._endSeasonPopupQueue();
                    this._collapseCityHubSubMenu();
                    const rest = (): void => {
                        this._syncSeasonEventPopup();
                        this._startAutoPopups(frontShown, flow.openChronicle);
                    };
                    // 諸侯來訪之後是合一頁，收下才接後面的窗
                    if (!this._seasonWrap.show(rest)) rest();
                } catch (error) {
                    this._abortSeasonFlow(error);
                }
            };
            // 前段佇列：只剩有選項的諸侯來訪
            const queue = new SeasonPopupQueue();
            for (const kind of planSeasonFrontPopups({ showLordVisit: this._lordInteractionHost?.hasPending() === true })) queue.enqueue(kind);
            this._seasonPopupQueue = queue;
            const runStep = (_kind: SeasonPopupKind): Promise<void> => this._showLordVisit();
            const drain = async (): Promise<void> => {
                for (let entry = queue.next(); entry; entry = queue.next()) {
                    // A scene change resolves the open popup; the rest has no lobby left to show on
                    if (!this.isValid) return;
                    this._seasonPopupCloser = null;
                    this._refreshSeasonSkipAll();
                    const stepDone = runStep(entry.kind);
                    // 彈窗剛掛上或拉到最前面：略過全部鈕再拉回最上層，不然被彈窗遮罩蓋住點不到
                    this._seasonSkipButton.raise();
                    await stepDone;
                    queue.done();
                }
            };
            // The season popups start once the queued modals (domestic outcomes, rewards) are done
            const modalsOpen = !this._eventModals.isIdle();
            // 前段彈窗（含來訪）走完到自動彈窗排好之前，典禮補開一律讓路
            this._seasonFlowPending = true;
            void (modalsOpen ? this._eventModals.whenIdle().then(() => (this.isValid ? drain() : undefined)) : drain()).then(afterNews, (error) => {
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 換季前段彈窗佇列失敗，略過直接進後續流程', error);
                afterNews();
            });
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 推進季度失敗', error);
            if (this._pendingYearReport) { this._openYearReport(this._pendingYearReport); this._pendingYearReport = null; }
            this._seasonFlowPending = false;
            if (services().session.saveFailing) showSeasonUnsaved(this.node);
            else services().event.emit('SHOW_TOAST', { message: playerErrorText(error, services().i18n.tr('ui.lobby.toast.advance_failed', '推進季度失敗')), duration: 2 });
        } finally {
            this._advancingSeason = false;
        }
    }

    /**
     * 把日誌裡待補的 Gacha 教官卡寫進 legacy 存檔（PROG-2-0506 PM 裁定：只有支援卡池才會產生）。
     * 寫完一筆移除一筆並存檔；中途強關時日誌還在，下次進大廳會補寫（addMentorToHoldings 以 uid 去重，重複執行無害）。
     */
    private async _applyGachaMentorJournal(emitToast = true): Promise<string[]> {
        const legacy = services().legacy;
        if (!legacy) return [];
        const pending = services().session.gachaMentorJournal;
        if (pending.length === 0) return [];
        const notes: string[] = [];
        try {
            const catalog = await this._loadSupportCatalog();
            for (const entry of pending) {
                // 重複教官卡：未滿星自動升星，已滿 ★5 轉積分入帳（PROG-2-1095，教官系統 §M）
                await legacy.addGachaMentors(entry.drawn, catalog, entry.time, entry.poolId, (event) => {
                    if (event.kind === 'overflow') {
                        this._localGachaService.grantCurrency('scorePoints', event.scoreGain);
                        notes.push(overflowToastText(event.name, event.scoreGain));
                    } else {
                        notes.push(services().i18n.tr('ui.lobby.toast.breakthrough', '{0} 突破 ★{1} → ★{2}', event.name, String(event.fromStar), String(event.toStar)));
                    }
                });
                services().session.completeGachaMentorDraw(entry.id);
                await services().session.save();
            }
            if (emitToast && notes.length > 0) {
                services().event.emit('SHOW_TOAST', { message: notes.join('\n'), duration: 3 });
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 補寫抽卡教官卡失敗，留待下次進大廳重試', error);
        }
        return notes;
    }

    /** 抽卡成功：新武將寫進名冊並存檔，重複的只提示不重複加入 */
    private async _onGachaPullSuccess(results: LocalGachaResultEntry[], shown: Promise<void> = Promise.resolve()): Promise<void> {
        try {
            skipRecruitIntros(results.map((entry) => entry.general.id));
            const mentorNotes = await this._applyGachaMentorJournal(false);
            if (results[0]?.poolId === MENTOR_POOL_ID) {
                const names = results.map((entry) => entry.general.name).join('、');
                // 升星／積分提示併進同一則，避免被「獲得教官卡」蓋掉（PROG-2-1095）
                const message = [services().i18n.tr('ui.lobby.toast.mentor_card_got', '獲得教學投影卡：{0}（學府修業可編入）', names), ...mentorNotes].join('\n');
                services().event.emit('SHOW_TOAST', { message, duration: 3 });
                return;
            }
            await this._routeGachaOwnedDuplicates(shown);
            const { duplicates, rebirths } = this._gachaEnrollResult ?? { duplicates: [], rebirths: [] };
            // 新武將幾位與自我介紹都在結果頁上，不再另外飄字
            const parts: string[] = [];
            if (rebirths.length > 0) {
                const overflow = rebirths.filter((entry) => entry.overflow).length;
                parts.push(services().i18n.tr('ui.lobby.summary.rebirth', '{0} 位轉生', String(rebirths.length - overflow)));
                if (overflow > 0) parts.push(services().i18n.tr('ui.lobby.summary.overflow', '{0} 位滿轉溢出', String(overflow)));
            } else if (duplicates.length > 0) {
                parts.push(services().i18n.tr('ui.lobby.summary.owned', '{0} 位已持有', String(duplicates.length)));
            }
            if (parts.length > 0) {
                services().event.emit('SHOW_TOAST', { message: parts.join('，'), duration: 2.2 });
            }
            // 與武將綁定的提示（女將登場／史實名門／轉生台詞／轉生突破／奧義覺醒）不在這裡整批丟 toast，
            // 改在結果畫面展示該武將時才跳（bannerLinesOf，PROG-2-9143）；這裡只先載好奧義母表供它取名
            if (rebirths.length > 0) await services().loadUltimateDefinitions();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 抽卡結果寫入名冊 / 存檔失敗', error);
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.save_failed', '武將存檔失敗，請稍後再試'), duration: 2.5 });
        }
    }

    private async _mountCityLayer(): Promise<void> {
        const node = this.node.getChildByName('LobbyMainHost') ?? new Node('LobbyMainHost');
        node.layer = this.node.layer;
        if (!node.parent) node.parent = this.node;
        node.active = false;
        this._cityLayerNode = node;
    }

    /** 百寶閣：精元買道具（經濟系統 §道具定價，PROG-2-2120） */
    private async _mountShopMain(): Promise<void> {
        await this._shop.mountShopMain();
    }

    private _refreshShopMain(): void {
        this._shop.refreshShopMain();
    }

    private async _mountSecondaryMainHubs(): Promise<void> {
        await this._mountShopMain();

        this._gachaHost = await this._mountPreviewScreenHost('GachaHost', GACHA_SCREEN_ID, [], this._canRetainFlowHosts());
        attachCurrencyCheatPanel(this._localGachaService, undefined, () => { PlayerRosterService.clear(); }, () => {
            this._refreshWalletPreviewState();
        });
        this._refreshWalletPreviewState();

        this._bloodlineMirrorAwakeningHost = await this._mountPreviewScreenHost('BloodlineMirrorAwakeningHost', 'bloodline-mirror-awakening-screen', [
            { buttonId: 'PrimaryActionButton', handler: () => { this.returnToLobbyHall(); } },
        ]);

        this._bloodlineMirrorAscensionHost = await this._mountPreviewScreenHost('BloodlineMirrorAscensionHost', 'bloodline-mirror-ascension-screen', [
            { buttonId: 'PrimaryActionButton', handler: () => { this._closeStarUpPage(); } },
        ]);

        this._bloodlineMirrorUnownedHost = await this._mountPreviewScreenHost('BloodlineMirrorUnownedHost', 'bloodline-mirror-unowned-screen', [
            { buttonId: 'PrimaryActionButton', handler: () => { this.returnToLobbyHall(); } },
        ]);

        // Rotation while a mirror page is open (or before it is shown): rebuild in place and restore its runtime texts
        for (const host of [this._bloodlineMirrorAwakeningHost, this._bloodlineMirrorAscensionHost, this._bloodlineMirrorUnownedHost]) {
            if (!host) continue;
            this._watchMirrorRotation(host);
            // 命鏡低頻動效（BMV3-04）：霧化、呼吸光、英靈淡閃
            startMirrorAmbientMotion(host);
        }
    }

    private _watchMirrorRotation(host: UIScreenPreviewHost): void {
        host.rebuildWhileHidden = true;
        rebuildOnRotate(host, () => { this._mirrorRedraw.get(host)?.(); });
    }

    /** 兩個命鏡版面帶整張秋景底圖，點開才掛；掛的期間擋住點擊並顯示載入 */
    private async _mountMirrorOnDemand(mount: () => Promise<void>): Promise<void> {
        const cover = mountUiLoading(this.node, {
            scope: 'screen', delayMs: 0,
            state: { kind: 'loading', text: { key: 'ui.loading', zhTW: '載入中...' } },
        }, () => undefined);
        try {
            await mount();
        } finally {
            cover.destroy();
        }
    }

    private async _mountSpiritFamilyOverviewOnDemand(): Promise<void> {
        const host = await this._mountPreviewScreenHost('SpiritFamilyOverviewHost', 'bloodline-mirror-loading-screen', [
            { buttonId: 'PrimaryActionButton', handler: () => { this.returnToLobbyHall(); } },
        ]);
        if (!this.node?.isValid) return;
        this._spiritFamilyOverviewHost = host;
        this._watchMirrorRotation(host);
        this._registerOwnedUi(UIID.SpiritFamilyOverview, this._createSpiritFamilyOverviewController());
    }

    private async _mountBloodlineMirrorLoadingOnDemand(): Promise<void> {
        const host = await this._mountPreviewScreenHost('BloodlineMirrorLoadingHost', 'bloodline-mirror-loading-screen', [
            { buttonId: 'PrimaryActionButton', handler: () => { this.returnToLobbyHall(); } },
        ]);
        if (!this.node?.isValid) return;
        this._bloodlineMirrorLoadingHost = host;
        this._watchMirrorRotation(host);
        startMirrorAmbientMotion(host);
        this._registerOwnedUi(UIID.BloodlineMirrorLoading, this._createPreviewScreenController(host, 'bloodline-mirror-loading-screen'));
    }

    private async _mountEliteTroopCodexPanel(): Promise<void> {
        const panelNode = this.node.getChildByName('EliteTroopCodexComposite') ?? new Node('EliteTroopCodexComposite');
        panelNode.layer = this.node.layer;
        if (!panelNode.parent) {
            panelNode.parent = this.node;
        }

        this._ensureWidget(panelNode);
        const backgroundIndex = this.node.getChildByName('Background')?.getSiblingIndex() ?? -1;
        panelNode.setSiblingIndex(Math.max(backgroundIndex + 1, panelNode.getSiblingIndex()));

        this._eliteTroopCodexPanel = panelNode.getComponent(EliteTroopCodexComposite) ?? panelNode.addComponent(EliteTroopCodexComposite);
        panelNode.active = false;
    }

    private async _mountLobbyLeaderboardPanel(): Promise<void> {
        const panelNode = this.node.getChildByName('LobbyLeaderboardComposite') ?? new Node('LobbyLeaderboardComposite');
        panelNode.layer = this.node.layer;
        if (!panelNode.parent) {
            panelNode.parent = this.node;
        }

        this._ensureWidget(panelNode);
        panelNode.setSiblingIndex(this.node.children.length - 1);

        this._leaderboardPanel = panelNode.getComponent(LobbyLeaderboardComposite) ?? panelNode.addComponent(LobbyLeaderboardComposite);
        panelNode.active = false;
    }

    private async _mountSandtableTerritoryPanel(): Promise<void> {
        const panelNode = this.node.getChildByName('SandtableTerritoryComposite') ?? new Node('SandtableTerritoryComposite');
        panelNode.layer = this.node.layer;
        if (!panelNode.parent) {
            panelNode.parent = this.node;
        }

        this._ensureWidget(panelNode);
        panelNode.setSiblingIndex(this.node.children.length - 1);

        this._sandtableTerritoryPanel = panelNode.getComponent(SandtableTerritoryComposite) ?? panelNode.addComponent(SandtableTerritoryComposite);
        panelNode.active = false;
    }

    private async _mountSeasonReportPanel(): Promise<void> { return seasonHud.mountSeasonReportPanel(this._seasonHudCtx); }

    private async _mountLobbyMissionDetailDialogPanel(): Promise<void> {
        const panelNode = this.node.getChildByName('LobbyMissionDetailDialogComposite') ?? new Node('LobbyMissionDetailDialogComposite');
        panelNode.layer = this.node.layer;
        if (!panelNode.parent) {
            panelNode.parent = this.node;
        }

        this._ensureWidget(panelNode);
        const backgroundIndex = this.node.getChildByName('Background')?.getSiblingIndex() ?? -1;
        panelNode.setSiblingIndex(Math.max(backgroundIndex + 1, panelNode.getSiblingIndex()));

        this._missionDetailDialogPanel = panelNode.getComponent(LobbyMissionDetailDialogComposite) ?? panelNode.addComponent(LobbyMissionDetailDialogComposite);
        panelNode.active = false;
    }

    /**
     * 學府上課用 coreux 頁（AcademySessionPage）。流程每次刷新（開啟、動作後）都會經 renderSession 進來：
     * 第一次開頁，之後重畫。動作一律走流程公開方法，沒選課的修習按鈕由 canTrain=false 擋住。
     */
    /** 修業畫面被流程關掉（結業、離開、回入學）時收起 coreux 頁 */
    private _closeAcademySessionPage(): void {
        if (!this._academySessionPage) return;
        this._academySessionPage.hide();
        this._academySessionPage.node.destroy();
        this._academySessionPage = null;
    }

    private _syncAcademySessionPage(): void {
        const flow = this._academyFlow;
        if (!flow) return;
        if (!flow.sessionReadout) {
            if (this._academySessionPage) { this._academySessionPage.hide(); this._academySessionPage.node.destroy(); this._academySessionPage = null; }
            return;
        }
        if (this._academySessionPage) { this._academySessionPage.render(); return; }
        this._academySessionPage = buildOrDiscard(this.node, () => openAcademySessionPage(this.node, {
            load: () => academySessionInputOf(flow.sessionReadout),
            lastTrain: () => flow.sessionReadout?.lastTrainFx ?? null,
            audio: services().audio,
            lookup: (key) => { const v = services().i18n.t(key); return v && v !== key ? v : undefined; },
            onAct: (action) => { void flow.sessionAction(action); },
            onLeave: () => { void flow.leave(); },
            onClosed: () => { this._academySessionPage = null; },
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); },
            bringToFront: (node) => this._bringNodeToFront(node),
        }, true));
    }

    private async _mountPreviewScreenHost(
        hostName: string,
        screenId: string,
        bindings: ScreenButtonBinding[] = [],
        retain = true,
        landscapeOnly = false,
    ): Promise<UIScreenPreviewHost> {
        // 戰鬥回來先取停放的節點（Issue #2120）；拿到就不重建，只重綁按鈕
        const restored = retain ? this._retention.take(hostName, this.node) : null;
        const hostNode = restored ?? this.node.getChildByName(hostName) ?? new Node(hostName);
        hostNode.active = false; // 先隱藏，避免 showScreen 期間閃屏
        hostNode.layer = this.node.layer;
        setMaterialScope(hostNode, materialForScreenHost(hostName));
        if (!hostNode.parent) {
            hostNode.parent = this.node;
        }

        this._ensureWidget(hostNode);
        // 城池主視覺（CityHubHost）整頁透明，吃點擊會蓋住上方 HUD 與底欄推進鈕；只有它的按鈕要收點擊
        // 彈窗／全螢幕 host 必須吃掉點擊，避免點空白或按鈕邊緣穿透到底層大廳與武將
        // 選主將／選卡組是大廳底層的小卡，不是彈窗：整頁透明 host 若吃點擊，會蓋住左上主將頭像等底下可點的東西（頭像點擊說話 PROG-2-9885）
        const nonBlockingHosts = new Set(['LobbyHallHost', 'LobbyMainHost', 'CityHubHost', 'Year1GoalsHost', 'LeadSelectHost', 'DeckSelectHost', 'NetworkStatusHost']);
        if (BlockInputEvents && !nonBlockingHosts.has(hostName) && !hostNode.getComponent(BlockInputEvents)) {
            hostNode.addComponent(BlockInputEvents);
        }
        const backgroundIndex = this.node.getChildByName('Background')?.getSiblingIndex() ?? -1;
        hostNode.setSiblingIndex(Math.max(backgroundIndex + 1, hostNode.getSiblingIndex()));

        const host = hostNode.getComponent(UIScreenPreviewHost) ?? hostNode.addComponent(UIScreenPreviewHost);
        // 沒有直屏版面的畫面直拿時整頁縮放：建完版面、確認沒有直屏版面才套（有直屏版面的套了會縮太小）
        const portraitAtMount = peekOrientation() === 'portrait';
        host.landscapeOnly = landscapeOnly;
        const academy = isAcademyHostName(hostName);
        if (academy) host.rebuildWhileReloadDeferred = () => !!this._academySessionPage || anyAcademyHostOpen(this.node.children);
        if (!restored || !host.binder) await host.showScreen(screenId);
        if (hostNeedsScaleFit(hostName, portraitAtMount, tierOf(hostName), host.hasPortraitVariant)) fitLandscapeHost(hostNode);
        this._bindScreenButtons(host, bindings);
        // 方向切換後畫面以直／橫變體重建：按鈕要重綁（只有有直屏變體且管理器啟用才會觸發）
        host.onOrientationRebuilt = () => {
            try { this._bindScreenButtons(host, bindings); } catch (e) { console.warn(`[LobbyScene] ${hostName} 方向重建後重綁失敗`, e); }
            if (academy) redrawAcademyHost(host, this._academyFlow);
        };
        hostNode.active = false;
        if (retain) this._retention.register(hostName, hostNode);
        // 新掛或取回的宿主可能壓在已開彈窗之上：統一把彈窗抬回最上層，不靠掛載先後（PROG-2-11137）
        this._raisePopupsAboveHall();
        return host;
    }

    private async _mountCharacterDs3Host(): Promise<void> {
        this._characterDs3Host = await this._mountPreviewScreenHost('CharacterDs3Host', 'character-ds3-main');
        this._bindCharacterDs3PreviewTabRouting();
        // 立繪左右箭頭（pool.prev／pool.next）：在武將清單中切到上一位／下一位，停留目前分頁
        this._characterDs3Host?.node.off(UIScreenPreviewHost.EVENT_POOL_CYCLE, this._cycleCharacterDs3General, this);
        this._characterDs3Host?.node.on(UIScreenPreviewHost.EVENT_POOL_CYCLE, this._cycleCharacterDs3General, this);
        this._bloodlineVignetteHost = await this._mountPreviewScreenHost('BloodlineVignetteHost', 'general-bloodline-vignette-screen', [
            { buttonId: 'btnCloseVignette', handler: () => this._setBloodlineVignetteOpen(false) },
        ]);
    }

    /** Overview 分頁的按鈕，切回 Overview 都重綁 */
    private _bindCharacterDs3OverviewButtons(): void {
        this._bindCharacterDs3JournalEntry();
    }

    /** 版面有該按鈕就用版面的；character_v3 沒有位置，改掛立繪左側 */
    private _characterDs3ActionButton(id: string, text: string, index: number): Button | null {
        const surface = this._characterDs3Surface();
        const button = surface?.binder?.getButton(id);
        if (button) return button;
        return surface?.node ? ensureDs3SideAction(surface.node, id, text, index) : null;
    }

    /**
     * 武將日誌入口（doc_spec_0015 §E-6 人物頁故事回看掛點，PROG-2-1723）：
     * 點了打開目前這位武將的日誌抽屜，疊在人物頁上。
     */
    private _bindCharacterDs3JournalEntry(): void {
        const button = this._characterDs3Surface()?.binder?.getButton('btnGeneralJournal')
            ?? this._characterDs3ActionButton('btnGeneralJournal', services().i18n.t('UI_JOURNAL_TITLE'), CHARACTER_DS3_SIDE_ACTION_INDEX.journal);
        if (!button) {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 journal button missing', { buttonNode: 'btnGeneralJournal' });
            return;
        }
        button.node.off(Button.EventType.CLICK, this._onCharacterDs3JournalClick, this);
        button.node.on(Button.EventType.CLICK, this._onCharacterDs3JournalClick, this);
    }

    private _onCharacterDs3JournalClick(): void {
        const general = this._characterDs3General;
        if (!general) return;
        this.openGeneralJournal(general.id);
    }

    /** 血統小傳按鈕（PROG-2-1428）：character_v3 綁在命分頁的標題列，切回命分頁都重綁 */
    private _bindCharacterDs3BloodlineVignette(): void {
        const button = this._characterDs3Surface()?.binder?.getButton('btnBloodlineVignette');
        if (!button) {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 bloodline vignette button missing', { buttonNode: 'btnBloodlineVignette' });
            return;
        }
        button.node.off(Button.EventType.CLICK, this._onBloodlineVignetteClick, this);
        button.node.on(Button.EventType.CLICK, this._onBloodlineVignetteClick, this);
        const label = this._characterDs3Surface()?.binder?.getLabel('bloodlineVignetteLabel') ?? button.getComponentInChildren(Label);
        if (label) label.cacheMode = Label.CacheMode.NONE;
        if (label) label.string = bloodlineVignetteOpenLabel((key, ...args) => services().i18n.t(key, ...args));
    }

    private _onBloodlineVignetteClick(): void {
        this._setBloodlineVignetteOpen(true);
    }

    /** 血統小傳開窗：疊在人物頁上；內容每次打開都依目前武將重算 */
    private _setBloodlineVignetteOpen(open: boolean): void {
        const host = this._bloodlineVignetteHost;
        if (!host) return;
        if (open) {
            const general = this._characterDs3General;
            if (!general) return;
            const view = bloodlineVignetteViewOf(general, (key, ...args) => services().i18n.t(key, ...args));
            const texts: Record<string, string> = {
                vignetteTitle: view.title,
                vignetteRumor: view.rumor,
                vignetteProgress: view.progress,
                closeVignetteLabel: view.closeLabel,
            };
            for (let i = 0; i < BLOODLINE_VIGNETTE_CELL_COUNT; i++) {
                texts[`vignetteCell${i}`] = view.cells[i]?.line ?? '';
            }
            host.binder?.setTexts(texts);
            this._bringNodeToFront(host.node);
        }
        host.node.active = open;
    }

    private _bindCharacterDs3PreviewTabRouting(): void {
        const host = this._characterDs3Host;
        const binder = host?.binder;
        if (!host) {
            return;
        }

        if (!binder) {
            if (this._characterDs3TabBindRetryCount < 8) {
                this._characterDs3TabBindRetryCount += 1;
                this.scheduleOnce(() => {
                    this._bindCharacterDs3PreviewTabRouting();
                }, 0.12);
            }
            return;
        }

        let boundCount = 0;

        const bindTab = (tab: GeneralDetailRuntimeTab): void => {
            const button = binder.getButton(CHARACTER_DS3_PREVIEW_TAB_BUTTONS[tab]);
            if (!button) {
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 tab button missing', {
                    tab,
                    buttonNode: CHARACTER_DS3_PREVIEW_TAB_BUTTONS[tab],
                });
                return;
            }

            boundCount += 1;

            const onTabInput = (): void => {
                void this._handleCharacterDs3PreviewTabClick(tab);
            };

            button.node.off(Button.EventType.CLICK, undefined, this);
            button.node.off(Node.EventType.TOUCH_END, undefined, this);
            button.node.on(Button.EventType.CLICK, onTabInput, this);
            button.node.on(Node.EventType.TOUCH_END, onTabInput, this);
        };

        bindTab('Overview');
        bindTab('Stats');
        bindTab('Tactics');
        bindTab('Bloodline');
        bindTab('Equip');
        bindTab('Aptitude');

        UCUFLogger.info(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 tab routing bound', {
            boundCount,
            expectedCount: CHARACTER_DS3_PREVIEW_TAB_ORDER.length,
            retryCount: this._characterDs3TabBindRetryCount,
        });

        if (boundCount < CHARACTER_DS3_PREVIEW_TAB_ORDER.length && this._characterDs3TabBindRetryCount < 8) {
            this._characterDs3TabBindRetryCount += 1;
            this.scheduleOnce(() => {
                this._bindCharacterDs3PreviewTabRouting();
            }, 0.12);
            return;
        }

        this._characterDs3TabBindRetryCount = 0;

        this._syncCharacterDs3PreviewTabVisualState();
    }

    private async _handleCharacterDs3PreviewTabClick(tab: GeneralDetailRuntimeTab): Promise<void> {
        const host = this._characterDs3Host;
        if (!host || this._isCharacterDs3TabSwitching) {
            return;
        }

        this._isCharacterDs3TabSwitching = true;

        try {
            const switchedSlotId = await this._switchCharacterDs3SlotFragment(host, CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS[tab]);
            if (!switchedSlotId) {
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 tab switch failed', {
                    tab,
                    slotCandidates: [...CHARACTER_DS3_PREVIEW_SLOT_CANDIDATES],
                    fragment: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS[tab],
                });
                return;
            }

            this._characterDs3ActiveTab = tab;
            this._syncCharacterDs3PreviewTabVisualState();
            if (tab === 'Overview') this._bindCharacterDs3OverviewButtons();
            if (tab === 'Bloodline') this._bindCharacterDs3BloodlineVignette();

            UCUFLogger.info(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 tab switched', {
                tab,
                slotId: switchedSlotId,
                fragment: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS[tab],
            });
        } finally {
            this._isCharacterDs3TabSwitching = false;
        }
    }

    private async _switchCharacterDs3SlotFragment(host: UIScreenPreviewHost, fragmentId: string): Promise<string | null> {
        await host.applyTabRegionsForFragment(fragmentId);
        for (const slotId of CHARACTER_DS3_PREVIEW_SLOT_CANDIDATES) {
            const switched = await host.switchLazySlot(slotId, fragmentId);
            if (switched) {
                return slotId;
            }
        }
        return null;
    }

    /** HUM-06: latest journal entry bubble on the character page; click opens the general's journal. */
    private _refreshCharacterDs3JournalPeek(): void {
        const host = this._characterDs3Surface()?.node;
        if (!host) return;
        const general = this._characterDs3General;
        const text = general ? characterJournalPeekText({ entries: services().session.queryJournal({ generalUid: general.id }) }, general.id) : null;
        if (!text) {
            const existing = host.getChildByName(JOURNAL_PEEK_NODE_NAME);
            if (existing) existing.active = false;
            return;
        }
        const peek = ensureDs3JournalPeek(host, JOURNAL_PEEK_NODE_NAME);
        peek.label.string = text;
        peek.button.node.active = true;
        peek.button.node.off(Button.EventType.CLICK, this._onCharacterDs3JournalClick, this);
        peek.button.node.on(Button.EventType.CLICK, this._onCharacterDs3JournalClick, this);
    }

    /** HUM-07: volunteer badge on the character page; hidden when the general has no open volunteer task. */
    private _bindCharacterDs3Volunteer(): void {
        const host = this._characterDs3Surface()?.node;
        if (!host) return;
        const general = this._characterDs3General;
        const target = general ? this._hallBoard?.volunteerTaskFor(general.id) ?? null : null;
        const button = host.getChildByName(VOLUNTEER_TASK_NODE_NAME)?.getComponent(Button)
            ?? (target ? ensureDs3SideAction(host, VOLUNTEER_TASK_NODE_NAME, SUITABILITY_BADGE_LABEL, CHARACTER_DS3_SIDE_ACTION_INDEX.volunteer) : null);
        if (!button) return;
        button.node.active = target !== null;
        button.node.off(Button.EventType.CLICK, this._onCharacterDs3VolunteerClick, this);
        button.node.on(Button.EventType.CLICK, this._onCharacterDs3VolunteerClick, this);
    }

    /**
     * 人物頁「轉職」鈕（PROG-2-9166，裁決 89）：現成武將滿 20 歲、尚無副職即可用轉職令轉職；
     * 未滿 20 歲或已陣亡不顯示，已有副職顯示為灰階。開的是成人禮同一個轉職畫面。
     */
    private _bindCharacterDs3JobChange(): void {
        const host = this._characterDs3Surface()?.node;
        if (!host) return;
        const button = host.getChildByName(JOB_CHANGE_ENTRY_NODE_NAME)?.getComponent(Button)
            ?? ensureDs3SideAction(host, JOB_CHANGE_ENTRY_NODE_NAME, JOB_CHANGE_ENTRY_LABEL, CHARACTER_DS3_SIDE_ACTION_INDEX.jobChange);
        button.node.off(Button.EventType.CLICK, this._onCharacterDs3JobChangeClick, this);
        button.node.on(Button.EventType.CLICK, this._onCharacterDs3JobChangeClick, this);
        this._refreshCharacterDs3JobChange();
    }

    private _refreshCharacterDs3JobChange(): void {
        const host = this._characterDs3Surface()?.node;
        const button = host?.getChildByName(JOB_CHANGE_ENTRY_NODE_NAME)?.getComponent(Button);
        if (!button) return;
        const current = this._characterDs3General;
        const fresh = current ? services().session.roster.find((g) => g.id === current.id) ?? current : null;
        if (fresh) this._characterDs3General = fresh;
        const state = fresh ? jobChangeEntryState(fresh as JobWiringGeneral) : { visible: false, enabled: false, hint: null };
        button.node.active = state.visible;
        setDs3SideActionEnabled(button, state.enabled);
    }

    /** 送禮鈕（PROG-2-11334）：放在動作欄第 7 格，點開選禮面板。 */
    private _bindCharacterDs3Gift(): void {
        const host = this._characterDs3Surface()?.node;
        if (!host) return;
        const button = host.getChildByName(GIFT_ENTRY_NODE_NAME)?.getComponent(Button)
            ?? ensureDs3SideAction(host, GIFT_ENTRY_NODE_NAME, services().i18n.t('ui.gift.button'), CHARACTER_DS3_SIDE_ACTION_INDEX.gift);
        button.node.off(Button.EventType.CLICK, this._onCharacterDs3GiftClick, this);
        button.node.on(Button.EventType.CLICK, this._onCharacterDs3GiftClick, this);
    }

    private readonly _onCharacterDs3GiftClick = (): void => {
        const general = this._characterDs3General;
        if (general) this._openGiftPanel(general.id);
    };

    /** 共用送禮窗：選作品、結算、反應台詞都在窗內，這裡只顯示那句回應 */
    private _openGiftPanel(generalId: string): void {
        const host = this._characterDs3Surface()?.node;
        if (!host) return;
        this._giftPanel?.close();
        this._giftPanel = openLifeGiftWindow(host, { generalId, onResult: ({ line }) => this._showToast(line) });
    }

    private readonly _onCharacterDs3JobChangeClick = (): void => {
        const general = this._characterDs3General;
        if (!general) return;
        const state = jobChangeEntryState(general as JobWiringGeneral);
        if (!state.enabled) {
            if (state.hint) this._showToast(state.hint);
            return;
        }
        this._openJobChange(general.id);
    };

    private _onCharacterDs3VolunteerClick(): void {
        const general = this._characterDs3General;
        if (general) this.openVolunteerTask(general.id);
    }

    /** HUM-07: open the hall wall at the general's volunteer task and show its detail dialog. */
    public openVolunteerTask(generalId: string): boolean {
        const target = this._hallBoard?.volunteerTaskFor(generalId);
        if (!target) return false;
        this._openHallBoard(target.board);
        this._onClickHallDetail(target.index);
        this._showToast(suitabilityBadgeText(target.taskTitle));
        return true;
    }

    /** 寄宿戰魂按鈕：綁定點按，並依可否寄宿設定灰階（PROG-2-1058） */
    private _bindCharacterDs3SoulInject(): void {
        this._bindCharacterDs3Volunteer();
        this._bindCharacterDs3JobChange();
        this._bindCharacterDs3Gift();
        this._refreshCharacterDs3JournalPeek();
        const button = this._characterDs3SoulInjectButton();
        if (!button) {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 soul inject button missing', { buttonNode: 'btnSoulInject' });
            return;
        }
        button.node.off(Button.EventType.CLICK, this._onCharacterDs3SoulInjectClick, this);
        button.node.on(Button.EventType.CLICK, this._onCharacterDs3SoulInjectClick, this);
        this._refreshCharacterDs3SoulInject();
    }

    private _characterDs3SoulInjectButton(): Button | null {
        return this._characterDs3Surface()?.binder?.getButton('btnSoulInject')
            ?? this._characterDs3ActionButton('btnSoulInject', services().i18n.t('ui.general.soul_inject.open'), CHARACTER_DS3_SIDE_ACTION_INDEX.soulInject);
    }

    private _refreshCharacterDs3SoulInject(): void {
        const button = this._characterDs3SoulInjectButton();
        if (!button) return;
        setDs3SideActionEnabled(button, canOpenSoulInject(this._soulInjectCandidates()));
        this._refreshCharacterDs3TotalTp();
    }

    /** 人物頁總 TP（寄宿戰魂會加總到 totalTp）；寄宿後重讀名冊，避免顯示舊值（PROG-2-1070） */
    private _refreshCharacterDs3TotalTp(): void {
        const hostNode = this._characterDs3Surface()?.node;
        const general = this._characterDs3General as (GeneralConfig & { totalTp?: number }) | null;
        if (!hostNode || !general) return;
        const label = ensureDs3SideLabel(hostNode, TOTAL_TP_NODE_NAME, CHARACTER_DS3_SIDE_ACTION_INDEX.totalTp);
        label.string = services().i18n.t('ui.general.soul_inject.total_tp', String(general.totalTp ?? 0));
    }

    private _soulInjectCandidates(): SoulInjectCandidate[] {
        const general = this._characterDs3General;
        if (!general) return [];
        const withTp = general as GeneralConfig & { totalTp?: number };
        return soulInjectCandidatesFor(services().session.soulFragmentLedger(), {
            templateId: general.templateId ?? general.id,
            bloodlineId: general.bloodlineId ?? '',
            tp: withTp.totalTp ?? 0,
        });
    }

    private readonly _onCharacterDs3SoulInjectClick = (): void => {
        void this._runCharacterDs3SoulInject();
    };

    /** 第一次點按列出可寄宿的候選；第二次點按確認寄宿第一筆（候選選單另卡） */
    private async _runCharacterDs3SoulInject(): Promise<void> {
        const general = this._characterDs3General;
        const enabled = this._soulInjectCandidates().filter((candidate) => candidate.enabled);
        if (!general || enabled.length === 0) {
            this._showToast(services().i18n.tr('ui.lobby.toast.no_soul_to_lodge', '沒有可寄宿的戰魂'));
            return;
        }
        const first = enabled[0];
        if (this._soulInjectArmedDeadUid !== first.deadUid) {
            this._soulInjectArmedDeadUid = first.deadUid;
            const list = enabled.map((candidate) => `${candidate.deadUid}（+${candidate.tp} TP）`).join('、');
            this._showToast(services().i18n.tr('ui.lobby.toast.lodge_confirm', '可寄宿：{0}，再點一次確認寄宿第一筆', list));
            return;
        }
        this._soulInjectArmedDeadUid = null;
        const result = await services().session.injectSoulFragment(general.id, first.deadUid);
        const refreshed = services().session.roster.find((g) => g.id === general.id);
        if (refreshed) this._characterDs3General = refreshed;
        // cc 設定沒開 strictNullChecks，union 不會依 .ok 收斂
        const failure = result as { ok: false; reason: string };
        const reasonText = result.ok ? '' : services().i18n.t(SOUL_INJECT_REASON_I18N_KEY[failure.reason] ?? 'ui.general.soul_inject.reason.unknown');
        this._showToast(result.ok ? services().i18n.tr('ui.lobby.toast.lodge_ok', '寄宿成功，+{0} TP', String((result as { ok: true; amount: number }).amount)) : services().i18n.t('ui.general.soul_inject.failed', reasonText));
        this._refreshCharacterDs3SoulInject();
    }

    /** 命分頁左區血統樹：蓋住立繪，徽章下的動作按鈕與六角圖留在上層（UI-2-0168） */
    private _refreshCharacterDs3BloodlineTree(): void {
        const hostNode = this._characterDs3Surface()?.node;
        const general = this._characterDs3General;
        if (!hostNode || !general) return;
        const stage = services().session.displayStage;
        const panel = ensureDs3BloodlineTree(hostNode, general.name, clanTitleText(CLAN_TIER_NAMES[services().session.clanTier], services().session.clanTradition, services().session.clanHall, clanPerkVisible(stage)), stage, {
            onBack: () => this._detailPanel?.requestClose(),
            onFindPerson: () => {
                this._detailPanel?.hide();
                void openStreetFindPerson(this.node);
            },
            // 直拿左區蓋滿畫面：原本疊在上面的六角圖只屬於右欄，一起收起來
            onLayout: (portrait) => {
                const hex = hostNode.getChildByName(FACTOR_HEX_NODE_NAME);
                if (hex) hex.active = !portrait && this._characterDs3ActiveTab === 'Bloodline';
            },
        });
        // 命分頁預設改畫傳承 7 格（取代舊 14 人樹；PROG-2-10688）
        showDs3LineageTreePage(panel, lineageTreeViewModelFor(general), key => services().i18n.t(key), shown => this._refreshDetailFindButton(shown));
        panel.onCardPeek = (view) => this._showToast(`${view.title}：${view.tendency}`);
        panel.node.active = true;
        // 本代武將的大頭像＋一句台詞（PROG-2-10129）
        showPopupSpeaker(panel.node, BLOODLINE_SPEAKER_SLOT, {
            generalId: general.id,
            line: popupSpeakerLine('bloodline-tree', popupVoiceOf(general), key => services().i18n.t(key)),
        }, BLOODLINE_SPEAKER_PLACEMENT);
        for (const name of [FACTOR_HEX_NODE_NAME, 'btnGeneralJournal', 'btnSoulInject', JOB_CHANGE_ENTRY_NODE_NAME, GALLERY_ENTRY_NODE_NAME, TOTAL_TP_NODE_NAME]) {
            hostNode.getChildByName(name)?.setSiblingIndex(hostNode.children.length - 1);
        }
        void panel.loadForGeneral(general.id);
        if (!this._bloodlineTreeLineShown && treeGenerationVisible(stage, 3)) {
            this._bloodlineTreeLineShown = true;
            services().event.emit('SHOW_TOAST', { message: BLOODLINE_TREE_OPEN_LINE, duration: 4 });
        }
    }

    /** 子選單項目的畫面還沒就緒時，至少讓玩家知道不是壞掉（PROG-2-9121） */
    private _showNotOpenYet(): void {
        this._showToast(this._mountNotice.message((key) => services().i18n.t(key), services().i18n.tr('ui.lobby.toast.feature_not_open', LOBBY_ACTION_NOT_OPEN_TEXT)));
    }

    /** 任務詳情流程用的翻譯函式與取字（查不到鍵退回繁中原文） */
    private readonly _missionTr: MissionTr = (key, ...args) => services().i18n.t(key, ...args.map(String));
    private _missionText(key: string, fallback: string, ...args: Array<string | number>): string {
        return missionText(this._missionTr, key, fallback, ...args);
    }

    private _showToast(message: string): void {
        services().event.emit('SHOW_TOAST', { message, duration: 2 });
    }

    /** 招募／升星／外派情境台詞（PROG-2-11247）：取到句子回文字，取不到回 null 由呼叫端退回既有文案 */
    private async _recruitLineToast(generalId: string | null | undefined, situation: RecruitLineSituation): Promise<string | null> {
        if (!generalId) return null;
        const pick = await loadRecruitLine(services().dialogue.recruitLineSource(() => services().i18n.currentLocale), generalId, situation);
        return pick?.text ?? null;
    }

    private _syncCharacterDs3PreviewTabVisualState(): void {
        // 因子六角圖是程式掛在 host 上的暫定節點，放在總覽會壓到立繪與右欄；
        // 只在血脈分頁顯示（PROG-2-1625）
        const hostNode = this._characterDs3Surface()?.node;
        const onBloodline = this._characterDs3ActiveTab === 'Bloodline';
        const tree = hostNode?.getChildByName(DS3_BLOODLINE_TREE_NODE_NAME);
        if (tree) tree.active = onBloodline;
        const hex = hostNode?.getChildByName(FACTOR_HEX_NODE_NAME);
        if (hex) hex.active = onBloodline;
        // 左區排版時會依直橫再收放上面的六角圖，所以放在它之後
        if (onBloodline) this._refreshCharacterDs3BloodlineTree();
        // 能力頁的左側側欄（武將日誌、版本圖鑑、禮物、調職、志願、總 TP…）在命分頁不屬於這一頁，收起來讓傳承／道場左欄撐滿
        if (onBloodline !== this._ds3StatsSideHidden) {
            for (const name of ['btnGeneralJournal', 'btnSoulInject', GALLERY_ENTRY_NODE_NAME, GIFT_ENTRY_NODE_NAME, JOB_CHANGE_ENTRY_NODE_NAME, VOLUNTEER_TASK_NODE_NAME, TOTAL_TP_NODE_NAME]) {
                const n = hostNode?.getChildByName(name);
                if (n) n.active = !onBloodline;
            }
            this._ds3StatsSideHidden = onBloodline;
        }
        const binder = this._characterDs3Host?.binder;
        if (!binder) {
            return;
        }

        for (const tab of CHARACTER_DS3_PREVIEW_TAB_ORDER) {
            const button = binder.getButton(CHARACTER_DS3_PREVIEW_TAB_BUTTONS[tab]);
            if (!button) {
                continue;
            }

            const sprite = button.node.getComponent(Sprite);
            const stateMap = (button as Button & {
                _buttonSkinStateMap?: Record<string, unknown>;
            })._buttonSkinStateMap ?? (button.node as Node & {
                _buttonSkinStateMap?: Record<string, unknown>;
            })._buttonSkinStateMap;
            if (!sprite || !stateMap) {
                continue;
            }

            const targetState = tab === this._characterDs3ActiveTab ? 'selected' : 'normal';
            const frame = stateMap[targetState] ?? stateMap.normal;
            if (frame) {
                sprite.spriteFrame = frame as Sprite['spriteFrame'];
            }
        }
    }

    private _bindScreenButtons(host: UIScreenPreviewHost, bindings: ScreenButtonBinding[]): void {
        const binder = host.binder;
        if (!binder) {
            throw new Error(`[LobbyScene] ${host.node.name} 尚未建立 binder，無法綁定按鈕`);
        }

        for (const { buttonId, handler } of bindings) {
            const button = binder.getButton(buttonId);
            if (!button) {
                throw new Error(`[LobbyScene] ${host.node.name} 缺少 ${buttonId} 綁定`);
            }

            button.node.off(Button.EventType.CLICK, handler, this);
            button.node.on(Button.EventType.CLICK, handler, this);
        }
    }

    private _registerUIControllers(): void {
        services().ui.setupLayers({
            [LayerType.UI]: this.node,
            [LayerType.PopUp]: this.node,
            [LayerType.Dialog]: this.node,
        });

        const lobbyMainController = this._createLobbyMainController();
        const generalListController = this._createGeneralListController();
        const generalDetailController = this._createGeneralDetailController();
        const shopMainController = this._createPreviewScreenController(this._shop.shopMainHost, this._shop.shopScreenId, () => {
            this._shop.openShopMain();
            this._refreshShopMain();
        });
        const gachaController = this._createPreviewScreenController(this._gachaHost, GACHA_SCREEN_ID, () => {
            this._applyGachaFlowPresentation(this._gachaHost, true);
            this._refreshWalletPreviewState();
        });
        const bloodlineMirrorAwakeningController = this._createPreviewScreenController(this._bloodlineMirrorAwakeningHost, 'bloodline-mirror-awakening-screen');
        const bloodlineMirrorAscensionController = this._createPreviewScreenController(this._bloodlineMirrorAscensionHost, 'bloodline-mirror-ascension-screen');
        const bloodlineMirrorUnownedController = this._createPreviewScreenController(this._bloodlineMirrorUnownedHost, 'bloodline-mirror-unowned-screen');

        this._registerOwnedUi(UIID.LobbyMain, lobbyMainController);
        this._registerOwnedUi(UIID.GeneralList, generalListController);
        this._registerOwnedUi(UIID.GeneralDetail, generalDetailController);
        this._registerOwnedUi(UIID.ShopMain, shopMainController);
        this._registerOwnedUi(UIID.GachaMain, gachaController);
        this._registerOwnedUi(UIID.Gacha, gachaController);
        this._registerOwnedUi(UIID.BloodlineMirrorAwakening, bloodlineMirrorAwakeningController);
        this._registerOwnedUi(UIID.BloodlineMirrorAscension, bloodlineMirrorAscensionController);
        this._registerOwnedUi(UIID.BloodlineMirrorUnowned, bloodlineMirrorUnownedController);
        // 精兵圖鑑、任務詳情、排行榜、季報、沙盤的控制器在背景掛好後才註冊（PROG-2-9046）
    }

    private _createEliteTroopCodexController(): IUIManagedController {
        if (!this._eliteTroopCodexPanel) {
            throw new Error('[LobbyScene] EliteTroopCodexComposite 尚未初始化，無法註冊至 UIManager');
        }

        return {
            node: this._eliteTroopCodexPanel.node,
            show: async (payload?: unknown) => {
                await this._eliteTroopCodexPanel!.show(payload as EliteTroopCodexOpenPayload | undefined);
            },
            hide: () => {
                this._eliteTroopCodexPanel!.hide();
            },
        };
    }

    private _createLobbyLeaderboardController(): IUIManagedController {
        if (!this._leaderboardPanel) {
            throw new Error('[LobbyScene] LobbyLeaderboardComposite cannot be registered before mount');
        }

        return {
            node: this._leaderboardPanel.node,
            show: async (payload?: unknown) => {
                await this._leaderboardPanel!.show(payload as LobbyLeaderboardOpenPayload | undefined);
            },
            hide: () => {
                this._leaderboardPanel!.hide();
            },
        };
    }

    private _createSandtableTerritoryController(): IUIManagedController {
        if (!this._sandtableTerritoryPanel) {
            throw new Error('[LobbyScene] SandtableTerritoryComposite cannot be registered before mount');
        }

        return {
            node: this._sandtableTerritoryPanel.node,
            show: async (payload?: unknown) => {
                await this._sandtableTerritoryPanel!.show(payload as SandtableTerritoryOpenPayload);
            },
            hide: () => {
                this._sandtableTerritoryPanel!.hide();
            },
        };
    }

    private _createSeasonReportController(): IUIManagedController { return seasonHud.createSeasonReportController(this._seasonHudCtx); }

    private _createLobbyMissionDetailDialogController(): IUIManagedController {
        if (!this._missionDetailDialogPanel) {
            throw new Error('[LobbyScene] LobbyMissionDetailDialogComposite cannot be registered before mount');
        }

        return {
            node: this._missionDetailDialogPanel.node,
            show: async (payload?: unknown) => {
                const dialogPayload = payload as LobbyMissionDetailDialogOpenPayload | undefined;
                const availableGenerals = dialogPayload?.availableGenerals?.length
                    ? dialogPayload.availableGenerals
                    : this._buildMissionDetailGeneralOptions();
                const resolvedGeneral = this._resolveMissionDetailSmokeGeneral(
                    dialogPayload?.previewVariant ?? '',
                    availableGenerals,
                    dialogPayload,
                );

                await this._missionDetailDialogPanel!.show({
                    ...dialogPayload,
                    availableGenerals,
                    selectedGeneralId: dialogPayload?.selectedGeneralId ?? resolvedGeneral?.id,
                    selectedGeneralLabel: dialogPayload?.selectedGeneralLabel ?? resolvedGeneral?.label,
                    selectedGeneralVolunteer: dialogPayload?.selectedGeneralVolunteer ?? resolvedGeneral?.volunteer,
                });
            },
            hide: () => {
                this._missionDetailDialogPanel!.hide();
            },
        };
    }

    private _createGeneralDetailController(): IUIManagedController {
        if (!this._detailPanel) {
            throw new Error('[LobbyScene] GeneralDetailComposite 尚未初始化，無法註冊至 UIManager');
        }

        return {
            node: this._detailPanel.node,
            show: async (payload?: unknown) => {
                const config = payload as GeneralConfig | undefined;
                if (!config) {
                    throw new Error('[LobbyScene] GeneralDetail 開啟時缺少 GeneralConfig payload');
                }
                this._detailPanel!.onRequestClose = null;
                await this._detailPanel!.show(config);
            },
            hide: () => {
                this._detailPanel!.hide();
            },
        };
    }

    private _createPreviewScreenController(
        host: UIScreenPreviewHost | null,
        screenId: string,
        onShown?: () => void,
    ): IUIManagedController {
        if (!host) {
            throw new Error(`[LobbyScene] ${screenId} host 尚未初始化，無法註冊至 UIManager`);
        }

        return {
            node: host.node,
            show: async () => {
                host.node.active = true;
                // 全螢幕畫面要吃掉點擊：否則會穿透點到底下大廳的按鈕（#2148 後續回報）
                if (!host.node.getComponent(BlockInputEvents)) host.node.addComponent(BlockInputEvents);
                this._bringNodeToFront(host.node);
                await host.showScreen(screenId);
                onShown?.();
            },
            hide: () => {
                host.node.active = false;
            },
        };
    }

    private _createSpiritFamilyOverviewController(): IUIManagedController {
        if (!this._spiritFamilyOverviewHost) {
            throw new Error('[LobbyScene] SpiritFamilyOverviewHost 尚未初始化，無法註冊至 UIManager');
        }

        return {
            node: this._spiritFamilyOverviewHost.node,
            show: async (payload?: unknown) => {
                const host = this._spiritFamilyOverviewHost!;
                host.node.active = true;
                this._bringNodeToFront(host.node);
                await host.showScreen('bloodline-mirror-loading-screen');
                const overviewPayload = payload as SpiritFamilyOverviewOpenPayload | undefined;
                const redraw = async (): Promise<void> => {
                    this._applySpiritFamilyOverviewState(host.binder, overviewPayload);
                    await this._applyBloodlineMirrorTip(host.binder, overviewPayload);
                };
                this._mirrorRedraw.set(host, () => { void redraw(); });
                await redraw();
            },
            hide: () => {
                this._spiritFamilyOverviewHost!.node.active = false;
            },
        };
    }

    private _applyGachaFlowPresentation(host: UIScreenPreviewHost | null, _flowMode: boolean): void {
        if (!host?.binder) {
            return;
        }
        // gacha-ds3 uses BannerSlide nodes; legacy node names (PoolTabBar etc.) no longer exist
        this._setupGachaPoolCarousel(host);
        this._ensureGachaReturnButton(host);
        this._ensureMercenaryEntry(host);
        this._dressGachaPage(host);
    }

    /** Premium art only; events and texts stay as bound. */
    private _dressGachaPage(host: UIScreenPreviewHost): void {
        void dressGachaPage(host.node, (name) => host.binder?.getNode(name) ?? null);
    }

    /** PROG-2-0115：只讀入口；自建平面按鈕（不複製返回鈕），不新增 spec 或存檔資料。 */
    private _ensureMercenaryEntry(host: UIScreenPreviewHost): void {
        const returnSize = host.node.getChildByName('GachaReturnToLobby')?.getComponent(UITransform);
        if (!returnSize) throw new Error('Mercenary entry requires the gacha return button');
        let entry = host.node.getChildByName('GachaMercenaryEntry');
        if (!entry) {
            entry = createGachaPlainButton(host.node, 'GachaMercenaryEntry', services().i18n.tr('ui.lobby.name.mercenary', '傭兵'), returnSize.width, returnSize.height);
            const entryWidget = entry.getComponent(Widget)!;
            entryWidget.isAlignLeft = true;
            entryWidget.left = 220;
        }
        entry.off(Button.EventType.CLICK, undefined, this);
        entry.on(Button.EventType.CLICK, () => {
            let panel = host.node.getChildByName('MercenaryPoolPanel');
            if (!panel) {
                panel = createGachaPlainButton(host.node, 'MercenaryPoolPanel', '', 620, 480);
                panel.getComponent(Button)!.destroy();
                const widget = panel.getComponent(Widget)!;
                widget.isAlignLeft = true;
                widget.left = 24 + fullBleedSide();
                widget.top = 90;
                const body = panel.getChildByName('Label')!;
                body.name = 'MercenaryPoolText';
                body.getComponent(UITransform)!.setContentSize(560, 350);
                body.setPosition(0, -20, 0);
                const label = body.getComponent(Label)!;
                label.fontSize = 22;
                label.lineHeight = 32;
                label.horizontalAlign = Label.HorizontalAlign.LEFT;
                label.verticalAlign = Label.VerticalAlign.TOP;
                label.overflow = Label.Overflow.SHRINK;
                const back = createGachaPlainButton(panel, 'MercenaryPoolBack', services().i18n.tr('ui.lobby.btn.back_gacha', '返回轉蛋'), 180, 68);
                const backWidget = back.getComponent(Widget)!;
                backWidget.isAlignRight = true;
                backWidget.right = 20;
                backWidget.top = 16;
                back.on(Button.EventType.CLICK, () => { panel!.active = false; }, this);
            }
            const rows = services().session.mercenaryPoolRows((id) => this._generals.find((g) => g.id === id)?.name);
            const label = panel.getChildByName('MercenaryPoolText')!.getComponent(Label)!;
            label.string = rows.length === 0 ? services().i18n.tr('ui.lobby.mercenary.empty', '傭兵池\n\n目前沒有傭兵') : services().i18n.tr('ui.lobby.mercenary.pool_head', '傭兵池\n\n') + rows.map(row =>
                services().i18n.tr('ui.lobby.mercenary.row', '{0}　{1}\n{2}　結義進度 {3}%', row.displayName, row.statusText, row.daysLeftText, String(Math.round(row.bondProgress * 100)))).join('\n');
            panel.active = true;
            panel.setSiblingIndex(host.node.children.length - 1);
            this._dressGachaPage(host);
        }, this);
        entry.setSiblingIndex(host.node.children.length - 1);
    }

    /** Unity 對照：執行期補 Button，返回仍由既有 UI navigation stack 管理。 */
    private _ensureGachaReturnButton(host: UIScreenPreviewHost): void {
        const node = host.node.getChildByName('GachaReturnToLobby') ?? new Node('GachaReturnToLobby');
        node.layer = host.node.layer;
        if (!node.parent) node.parent = host.node;
        const transform = node.getComponent(UITransform) ?? node.addComponent(UITransform);
        // At least 44 css px high, capped so it stays above the shop entry below it.
        const height = Math.min(68, Math.max(52, Math.ceil(44 / currentScreenCssScale())));
        transform.setContentSize(180, height);
        const widget = node.getComponent(Widget) ?? node.addComponent(Widget);
        // Leave button is fixed to the top-right corner.
        widget.isAlignLeft = false;
        widget.isAlignRight = true;
        widget.isAlignTop = true;
        widget.right = 24 + fullBleedSide();
        widget.top = 24;
        widget.alignMode = Widget.AlignMode.ALWAYS;
        const background = node.getComponent(SolidBackground) ?? node.addComponent(SolidBackground);
        background.color = new Color(36, 44, 62, 235);
        const button = node.getComponent(Button) ?? node.addComponent(Button);
        button.transition = Button.Transition.NONE;
        node.off(Button.EventType.CLICK, undefined, this);
        node.on(Button.EventType.CLICK, () => { this.returnToLobbyHall(); }, this);
        node.off('touch-end', undefined, this);
        node.on('touch-end', () => { this.returnToLobbyHall(); }, this);
        const labelNode = node.getChildByName('Label') ?? new Node('Label');
        labelNode.layer = node.layer;
        if (!labelNode.parent) labelNode.parent = node;
        const labelTransform = labelNode.getComponent(UITransform) ?? labelNode.addComponent(UITransform);
        labelTransform.setContentSize(180, height);
        const label = labelNode.getComponent(Label) ?? labelNode.addComponent(Label);
        label.overflow = Label.Overflow.SHRINK;
        label.string = services().i18n.tr('ui.lobby.btn.back_hall', '‹ 返回政廳');
        label.fontSize = 22;
        label.color = Color.WHITE;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        node.setSiblingIndex(host.node.children.length - 1);
    }

    private _setupGachaPoolCarousel(host: UIScreenPreviewHost | null): void {
        if (!host?.binder) {
            return;
        }
        // 從結果頁回來會重建畫面，保留原本所在的池（PROG-2-9024）
        const keepIndex = this._gachaOpenAtPoolIndex ?? this._gachaPoolSwitcher?.index ?? GACHA_POOL_INDEX.general;
        this._gachaOpenAtPoolIndex = null;
        // 同一畫面再次進入：重用既有 switcher 與已綁定的按鈕，只切回原池。
        // 每次都重綁會疊加監聽器，一次點擊同時驅動多個舊 switcher，右側面板就會疊成兩層（PROG-2-9037）
        const binder = host.binder;
        const reuse = this._gachaPoolSwitcher !== null && this._gachaCarouselBinder === binder;
        // 三池共用轉蛋畫面：切池一次換橫幅、右側內容、橫幅區塊與該池附加區塊（PROG-2-2237）
        const switcher = reuse && this._gachaPoolSwitcher
            ? this._gachaPoolSwitcher
            : new GachaPoolSwitcher({
                setActives: (actives) => host.binder?.setActives(actives),
                setTexts: (texts) => host.binder?.setTexts(texts),
                switchLazySlot: (slot, fragment) => host.switchLazySlot(slot, fragment),
                applyTabRegionsForFragment: (fragment) => host.applyTabRegionsForFragment(fragment),
                mountSection: (anchor, fragment, replace) => host.mountSection(anchor, fragment, replace),
                translate: gachaTr,
            }, GACHA_POOLS, (pool) => this._onGachaPoolShown(host, pool), undefined, (pool) => this._applyGachaLoadingState(host, pool));
        if (!reuse) {
            // 畫面已重建：作廢舊 switcher 在途的切換，避免它把舊池內容掛回新畫面
            this._gachaPoolSwitcher?.cancel();
            this._gachaPoolSwitcher = switcher;
            this._gachaCarouselBinder = binder;
        }
        // 限定池期間外不出現在輪播（PROG-2-9024）
        switcher.setHidden((pool) => pool.key === 'limited' && !this._localGachaService.getOpenLimitedWindow(LIMITED_POOL_ID));
        void switcher.show(keepIndex);
        if (reuse) return;

        bindGachaActions((name) => host.binder!.getNode(name), (node) => {
            const button = node.getComponent(Button) ?? node.addComponent(Button);
            button.interactable = true;
        }, {
            previous: () => { void switcher.step(-1); },
            next: () => { void switcher.step(1); },
            history: () => { void this._showGachaHistory(); },
            destiny: () => { void this._openDestinyShop(); },
            single: () => { void this._runGachaAction('single'); },
            ten: () => { void this._runGachaAction('ten'); },
            gold: () => { void this._runGachaAction('gold'); },
            ticket: () => { void this._runGachaAction('ticket'); },
        }, this, Button.EventType.CLICK, { stamp: () => director.getTotalFrames(), window: 1 });
        // 池圓點也走同一個切池流程（宿主只會換右側內容，不換橫幅與附加區塊）
        GACHA_POOLS.forEach((pool, index) => {
            // 圓點節點名是原稿的池 id（layoutKey），不是程式用的 key：限定池是 PoolDot_legendary、紅顏池是 PoolDot_heroine
            const dot = host.binder?.getNode(`PoolDot_${pool.layoutKey}`);
            if (!dot) return;
            dot.off(Node.EventType.TOUCH_END, undefined, this);
            dot.on(Node.EventType.TOUCH_END, () => { void switcher.show(index); }, this);
        });
        // 「‹ 返回大廳」是宿主後加的鈕，會蓋住左上角的天命商店入口；入口往下移一列並放大字（原稿字高 12px 看不清，PROG-2-1158）
        const destinyEntry = host.binder.getNode(GACHA_ACTION_NODES.destiny);
        const destinyWidget = destinyEntry?.getComponent(Widget);
        if (destinyEntry && destinyWidget) {
            destinyWidget.isAlignBottom = false;
            destinyWidget.isAlignRight = false;
            destinyWidget.top = 92;
            destinyWidget.updateAlignment();
        }
    }

    private readonly _gachaColumnHome = new WeakMap<Node, { pos: Vec3; scale: Vec3 }>();

    /**
     * 轉蛋畫面不超出畫面（PROG-2-12389）：保底條的字留在軌道內；右側欄的落點超出可視寬度右緣就整欄推回來。
     * 算式在 GachaFitRules（純函式、有單測）；這裡只量節點與套位移，量不到就略過。
     */
    private _fitGachaScreenToCanvas(binder: UITemplateBinder): void {
        try {
            const trackNode = binder.getNode(GACHA_NODES.pityTrack);
            const fillNode = binder.getNode(GACHA_NODES.pityFill);
            const labelNode = binder.getNode(GACHA_NODES.pityFillLabel);
            const track = trackNode?.getComponent(UITransform);
            const fill = fillNode?.getComponent(UITransform);
            const label = labelNode?.getComponent(UITransform);
            if (trackNode && track && fill && labelNode && label) {
                const trackLeft = trackNode.worldPosition.x - track.width * track.anchorX;
                const left = trackLeft + pityLabelLeft(track.width, fill.width, label.width);
                const p = labelNode.worldPosition;
                labelNode.setWorldPosition(left + label.width * label.anchorX, p.y, p.z);
            }
            const column = binder.getNode('RightPanel');
            if (!column) return;
            // 先還原上一次的修正（切池後內容重載，從原位重新量），否則位移會越推越多
            let home = this._gachaColumnHome.get(column);
            if (!home) { home = { pos: column.position.clone(), scale: column.scale.clone() }; this._gachaColumnHome.set(column, home); }
            column.setPosition(home.pos);
            column.setScale(home.scale);
            const visible = ccView.getVisibleSize();
            let right = -Infinity;
            let leftEdge = Infinity;
            const walk = (node: Node): void => {
                const ui = node.getComponent(UITransform);
                if (ui && node.activeInHierarchy && node !== column) {
                    const box = ui.getBoundingBoxToWorld();
                    right = Math.max(right, box.xMax);
                    leftEdge = Math.min(leftEdge, box.xMin);
                }
                node.children.forEach(walk);
            };
            walk(column);
            if (!isFinite(right) || !isFinite(leftEdge)) return;
            const fit = fitSpanInside({ left: leftEdge, right }, 0, visible.width, 8);
            if (fit.dx === 0 && fit.scale === 1) return;
            const wp = column.worldPosition;
            column.setWorldPosition(new Vec3(wp.x + fit.dx, wp.y, wp.z));
            if (fit.scale < 1) column.setScale(column.scale.x * fit.scale, column.scale.y * fit.scale, column.scale.z);
        } catch (error) {
            UCUFLogger.warn(LogCategory.UI, '[LobbyScene] 轉蛋畫面邊界修正略過', error);
        }
    }

    /** 資料載入前把模板寫死的保底進度與機率蓋成載入狀態，保底條歸零（#2811 第 6 項） */
    private _applyGachaLoadingState(host: UIScreenPreviewHost, pool: GachaPoolDef): void {
        const binder = host.binder;
        if (!binder) return;
        const view = gachaLoadingView(pool, gachaTr);
        setGachaTexts(binder, view.texts);
        const track = binder.getNode(GACHA_NODES.pityTrack)?.getComponent(UITransform);
        const fill = binder.getNode(GACHA_NODES.pityFill)?.getComponent(UITransform);
        if (track && fill) fill.setContentSize(0, fill.height);
    }

    /** 切池完成（內容已載入）：刷新天命入口、餘額，以及該池的附加區塊資料。 */
    private _onGachaPoolShown(host: UIScreenPreviewHost, pool: GachaPoolDef): void {
        this._refreshWalletPreviewState();
        this._dressGachaPage(host);
        // 右側內容每次切池重新載入，「詳情 ›」要重綁
        bindGachaPoolDetail((name) => host.binder?.getNode(name) ?? null, () => { void this._showGachaPoolDetail(); }, this);
        this._syncInstructorRateButton(host, pool);
        void this._applyGachaApiTexts(pool);
        // 紅顏池的展示列靠紅顏展示那批資料：還沒掛到就先補建，好了再畫一次
        if (pool.section && !this._gachaRedFace) {
            void this._mountScheduler?.demand('RedFaceShowcase').then(() => {
                if (this.node?.isValid && this._gachaRedFace && this._gachaHost === host) this._onGachaPoolShown(host, pool);
            }).catch(() => undefined);
        }
        if (pool.section && this._gachaRedFace && host.binder) {
            for (let i = 0; i < RED_FACE_SHOW_MAX_ROWS; i++) {
                const button = host.binder.getButton(RED_FACE_SECTION_ROW_BUTTON(i));
                if (!button) continue;
                button.node.off(Button.EventType.CLICK, undefined, this);
                button.node.on(Button.EventType.CLICK, () => {
                    this._gachaRedFace?.select(i);
                    this._refreshGachaRedFace();
                }, this);
            }
            this._refreshGachaRedFace();
        }
    }

    private _refreshGachaRedFace(): void {
        const binder = this._gachaHost?.binder;
        if (binder && this._gachaRedFace) applyFlowView(binder, toRedFaceTabFlowView(this._gachaRedFace.getFlowView()));
    }

    /**
     * 轉蛋按鈕的統一入口（PROG-2-9117）：先決定這顆鈕在目前這個池做什麼，再查餘額，
     * 不能按或不夠付就明講原因，不再默默失敗或改扣別種貨幣。
     */
    private async _runGachaAction(kind: GachaButtonKind): Promise<void> {
        if (this._gachaPullPending) return;
        const nowMs = Date.now();
        if (nowMs - this._lastGachaTapMs < 250) return;
        this._lastGachaTapMs = nowMs;
        const poolIndex = this._gachaPoolIndex;
        const pool = GACHA_POOLS[poolIndex];
        const plan = planGachaButton(pool.key, kind);
        this._gachaPullPending = true;
        try {
            // 教官池新抽卡路徑（測試旗標）：餘額檢查與確認都由新路徑自己做，不走舊價格表
            if (poolIndex === GACHA_POOL_INDEX.support && plan.run === 'pool' && await this._getInstructorGacha().ensure()) {
                await this._runSupportSummon(plan.count);
                return;
            }
            await this._loadGachaMainPools();
            const config = this._gachaMainPools.find((entry) => entry.poolId === pool.poolId) ?? null;
            const wallet = await this._getGachaApi().getWallet();
            // 開發用自動補款開著時不擋，維持原本預覽行為
            const check = plan.run === 'blocked' || !this._localGachaService.isDevAutoTopUpEnabled()
                ? checkGachaAffordable(plan, config, wallet) : { ok: true as const };
            if (!check.ok) {
                this._showToast(check.message);
                return;
            }
            // 名將池、紅顏池抽前確認：先顯示扣款內容，再按一次才抽（describeGachaSpend／describeRedFacePayment）
            const spendText = plan.run === 'pool' ? this._gachaSpendText(poolIndex, plan.count, config, wallet) : null;
            if (spendText) {
                const tap = this._gachaConfirmGate.tap(`${poolIndex}:${plan.count}`);
                if (tap === 'prompt') services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.confirm_spend', '{0}，確定？再按一次確定', spendText), duration: 5 });
                if (tap !== 'confirm') return;
            }
            // One paid pull at a time (tap guard)
            await tapGuard.runExclusive(async () => {
            if (plan.run === 'gold') await this._runGoldSummon();
            else if (plan.run === 'ticket') await this._runTicketSummon();
            else if (plan.run === 'pool') {
                // 名將池走一般轉蛋；紅顏池扣靈玉入名冊；支援卡池抽教官卡；限定池只收靈玉（PROG-2-1086／1085／9024）
                if (poolIndex === GACHA_POOL_INDEX.redFace) await this._runBeautySummon(plan.count);
                else if (poolIndex === GACHA_POOL_INDEX.support) await this._runSupportSummon(plan.count);
                else if (poolIndex === GACHA_POOL_INDEX.limited) await this._runLimitedSummon(plan.count);
                else await this._runLocalGacha(plan.count);
            }
            });
        } finally { this._gachaPullPending = false; }
    }

    /** 抽前確認文字：紅顏池用券＋靈玉拆分；名將池用單一貨幣或拆分；其他池不需確認（回 null） */
    private _gachaSpendText(
        poolIndex: number,
        drawCount: number,
        config: GachaMainPoolConfig | null,
        wallet: GachaWalletDto,
    ): string | null {
        if (poolIndex === GACHA_POOL_INDEX.redFace) {
            const payment = pickRedFaceCurrency(drawCount, { tickets: wallet.tickets ?? 0, gems: wallet.gems ?? 0 });
            return payment ? describeRedFacePayment(drawCount, payment) : null;
        }
        if (poolIndex === GACHA_POOL_INDEX.general && config) {
            const pick = pickPullCurrency(config, drawCount, wallet);
            return pick.ok ? describeGachaSpend(drawCount, pick) : null;
        }
        return null;
    }

    /** 「詳情 ›」：列出目前這個池的費用、持有、機率、保底（PROG-2-9117） */
    private async _showGachaPoolDetail(): Promise<void> {
        const pool = this._gachaPoolSwitcher?.pool;
        if (!pool) return;
        await this._loadGachaMainPools();
        const api = this._getGachaApi();
        const [pools, wallet] = await Promise.all([api.listPools(), api.getWallet()]);
        const dto = pools.find((entry) => entry.poolId === pool.poolId);
        if (!dto) { this._showToast(services().i18n.tr('ui.lobby.toast.pool_closed', '這個卡池目前未開放。')); return; }
        const tr = (key: string, fallback: string, ...args: string[]): string => services().i18n.tr(key, fallback, ...args);
        const rows = buildPoolDetailRows(dto, wallet, tr);
        // 走共通 API 的池另附完整機率表（逐張機率與保底，機率說明；與抽樣同一份資料）
        const view = await (api as LocalGachaApi).rateView(pool.poolId);
        const tally = view ? await services().api.query<{ tallies?: Array<{ creditEvery: number }> }>('reward.pity', { poolId: pool.poolId }) : null;
        const every = tally && tally.ok === true ? tally.result.tallies?.[0]?.creditEvery : undefined;
        if (view) rows.push(...buildRateTableRows(view, (nameKey, entryId) => this._gachaEntryName(nameKey, entryId), (key, ...args) => services().i18n.t(key, ...args), every));
        const summon = dto.summonPity ? this._localGachaService.summonPity() : null;
        if (summon) rows.push(summonRateRow(summon, tr));
        showGachaInfoModal(services().i18n.tr('ui.lobby.gacha.detail_title', '{0} 詳情', dto.name), dto.sub, rows);
    }

    /** 教官池機率說明頁旗標：預設關（線上教官池還沒接新規則，PROG-2-12618）；網址 ?instructorRatePage=1 才開 */
    private _instructorRatePageOn(): boolean {
        return instructorRatePageEnabled(previewOnlySearch(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search)) || this._getInstructorGacha().enabled();
    }

    /** 教官池新抽卡路徑（測試旗標 ?instructorGachaTest=1，預設關；記憶體版、不寫存檔，PROG-2-12643） */
    private _instructorGacha: InstructorGachaController | null = null;
    private _getInstructorGacha(): InstructorGachaController {
        this._instructorGacha ??= new InstructorGachaController({
            loadJson: <T>(path: string) => this._loadDataJson<T>(path),
            getWallet: () => this._localGachaService.getWalletSnapshot(),
            getUiParent: () => this.node,
            refreshPool: () => { const p = this._gachaPoolSwitcher?.pool; if (p) void this._applyGachaApiTexts(p); },
            textOf: (key, ...args) => services().i18n.t(key, ...args),
            poolId: MENTOR_POOL_ID,
            getSearch: () => previewOnlySearch(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search),
        });
        return this._instructorGacha;
    }

    /** 教官池（support）切池後放「機率」入口；其他池或旗標關就藏起來。資源列稍後才建，延後一拍再量空位避免重疊 */
    private _syncInstructorRateButton(host: UIScreenPreviewHost, pool: GachaPoolDef): void {
        const show = pool.key === 'support' && this._instructorRatePageOn();
        const apply = (): void => {
            if (this._gachaPoolSwitcher?.pool !== pool) return;
            syncInstructorRateEntry(this._gachaHost?.node ?? null, show, services().i18n.t('instructor.gacha.rates.entry') === 'instructor.gacha.rates.entry' ? '機率' : services().i18n.t('instructor.gacha.rates.entry'), () => { void this._showInstructorRatePage(); }, this);
        };
        if (!show) { apply(); return; }
        this.scheduleOnce(apply, 0.4);
    }

    /** 教官池機率說明頁：機率、單張機率、天井與剩餘抽數、十連保底、費用、重複升星與碎片；數字全來自規則檔 */
    private async _showInstructorRatePage(): Promise<void> {
        const [rules, cards] = await Promise.all([
            this._loadDataJson<InstructorGachaRules>('data/instructor-gacha-rules'),
            this._loadDataJson<InstructorCardsFile>('data/instructor-cards'),
        ]);
        if (!rules || !cards) { this._showToast(services().i18n.tr('ui.lobby.toast.rates_load_failed', '機率資料載入失敗。')); return; }
        // 「還差幾抽」只讀新抽卡服務的天井狀態；服務旗標關閉時不顯示這一行（不可用舊教官池的保底計數配 50 抽）
        await this._getInstructorGacha().ensure();
        const page = buildInstructorRatePage(rules, cardsInPool(rules.pool, cards), this._getInstructorGacha().pullsSinceTop(), (key, ...args) => services().i18n.t(key, ...args));
        showGachaInfoModal(page.title, page.summary, page.rows);
    }

    /** 機率表的項目名稱：武將項目（general.<id>）查名冊，支援卡項目（nameKey）查卡表；查不到顯示 id */
    private _gachaEntryName(nameKey: string | null, entryId: string): string {
        if (nameKey?.startsWith('general.')) return this._generals.find((g) => g.id === entryId)?.name ?? entryId;
        return services().supportCardsConfig().cards.find((c) => c.nameKey === nameKey)?.name ?? entryId;
    }

    private _openUIOnNextTick(uiId: UIID): void {
        this.scheduleOnce(() => {
            void services().ui.open(uiId);
        }, 0);
    }

    /**
     * 集中管理的大廳返回樞紐（Single Source of Truth）。
     * 確保所有子系統（轉蛋、武將、內政、出征、商城等）返回時，100% 穩定回到幕府主政廳。
     */
    public returnToLobbyHall(): void {
        // 從學府入學「前往商城」開的商城：關閉後回到入學畫面（張數重新讀取），不回大廳主畫面
        if (this._academyShopPending) {
            this._academyShopPending = false;
            if (this._shop.shopMainHost) this._shop.shopMainHost.node.active = false;
            void this._academyFlow?.returnFromShop();
            return;
        }
        if (this._gachaHost) this._gachaHost.node.active = false;
        this._releaseGachaRewardPools();
        if (this._shop.shopMainHost) this._shop.shopMainHost.node.active = false;
        this._closeSecondaryOverlayHosts();
        this._openLobbyHall();
        this._restoreLobbyMainUi();
        if (this._reopenNurtureAfterGacha) {
            this._reopenNurtureAfterGacha = false;
            void (this._lobbyMainRestore ?? Promise.resolve(true)).then(() => { this._openNurtureFlow(); });
        }
    }

    /** 進行中的「UI 堆疊回到 LobbyMain」；返回鈕同時聽 click 與 touch-end，同一次返回只跑一輪 */
    private _lobbyMainRestore: Promise<boolean> | null = null;

    /**
     * 子畫面（轉蛋、商城…）是 UIManager 替換式打開的，開的時候收掉了 LobbyMain（城池底欄 BtnCat*、季節 HUD）。
     * 只關宿主不關 UI 堆疊的話 LobbyMain 不會回來，UIManager 也還停在子畫面（PROG-2-9106），這裡把堆疊一路關回 LobbyMain；
     * LobbyMain 顯示時若大堂開著，會自己把大堂拉回城池層之上。
     */
    private _restoreLobbyMainUi(): void {
        if (this._lobbyMainRestore) return;
        this._lobbyMainRestore = restoreLobbyMainUi(services().ui, UIID.LobbyMain)
            .catch((error) => {
                UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] 返回政廳時 UI 堆疊回不到大廳主頁', error);
                return false;
            })
            .finally(() => { this._lobbyMainRestore = null; });
    }

    private async _goBackToLobby(): Promise<void> {
        await services().ui.goBack();
        this.returnToLobbyHall();
    }

    private _applySpiritFamilyOverviewState(
        binder: UITemplateBinder | null,
        payload?: SpiritFamilyOverviewOpenPayload,
    ): void {
        if (!binder) {
            return;
        }

        const displayModel = buildSpiritFamilyOverviewDisplayModel(payload);
        applyUIPreviewBinderState(binder, {
            // SPI-12: the lobby entry lists the collected spirit cards grouped by family
            texts: payload?.origin === 'general-detail' ? displayModel.texts : { ...displayModel.texts, ...this._spiritFamilySummaryTexts() },
            actives: {
                UnownedVeil: false,
                PublicHero: true,
                SpiritHero: true,
            },
        });

        const storyPathMap = {
            origin: 'StoryStrip/StoryCellOrigin',
            bloodline: 'StoryStrip/StoryCellBloodline',
            trial: 'StoryStrip/StoryCellTrial',
            awakening: 'StoryStrip/StoryCellAwakening',
            future: 'StoryStrip/StoryCellFuture',
        } as const;

        // 從武將命頁進入且武將有故事條時，改用該武將的 5 格命運帶（STORY-04）；否則維持世家預設文字
        const fateCells = this._fateStripOf(payload?.generalId);
        Object.entries(storyPathMap).forEach(([key, basePath], index) => {
            const storyCell = fateCells?.[index] ?? displayModel.storyCells[key as keyof typeof storyPathMap];
            binder.setTextsByPath({
                [`${basePath}/StoryTitle`]: storyCell.title,
                [`${basePath}/StoryBody`]: storyCell.body,
            });
        });
    }

    /** SPI-12: family-grouped summary of collected spirit cards (main card, destiny slot / relic counts). */
    private _spiritFamilySummaryTexts(): Record<string, string> {
        const cards = Object.values(services().session.inventoryViews.spiritCards);
        const nameOf = (templateId: string): string | undefined => this._generals.find((g) => g.id === templateId)?.name;
        return spiritFamilyOverviewSummaryTexts(buildSpiritFamilyOverviewRows(cards, nameOf));
    }

    /** 依武將 id 取 5 格命運帶；找不到武將或沒有故事條時回傳 null。 */
    private _fateStripOf(generalId: string | undefined): SpiritFamilyOverviewStoryCell[] | null {
        if (!generalId) {
            return null;
        }
        const config = services().session.roster.find((general) => general.id === generalId);
        if (!config?.storyStripCells?.length) {
            return null;
        }
        return buildMirrorFateStrip(config.storyStripCells).map((cell) => ({ title: services().i18n.t(cell.titleKey), body: cell.body }));
    }

    /**
     * 血脈命鏡提示（PROG-2-1378，LT-03 暫接）：從 TipBody 位置抽一條提示。
     * 暫定：payload 為 general-detail（指定已持有的武將分支）視為已持有，否則視為未持有。
     * 讀檔失敗時保留版面原本的文字，只記 warn，不影響畫面開啟。
     */
    private async _applyBloodlineMirrorTip(binder: UITemplateBinder | null, payload?: SpiritFamilyOverviewOpenPayload): Promise<void> {
        if (!binder) {
            return;
        }
        try {
            const content = await services().resource.loadJson<LoadingTipsContent>(BLOODLINE_MIRROR_LOADING_TIPS_PATH, {
                tags: ['BloodlineMirrorLoading'],
            });
            const [tip] = pickLoadingTips(content, {
                owned: payload?.origin === 'general-detail',
                count: 1,
                random: Math.random,
            });
            if (tip) {
                binder.setTexts({ TipBody: tip });
            }
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 血脈命鏡提示載入失敗，保留預設文字', error);
        }
    }

    private _bringNodeToFront(node: Node): void {
        if (node?.name === 'LobbyHallHost' || (COVERED_BY_HALL_HOSTS as readonly string[]).includes(node?.name)) this._scheduleFullscreenSync();
        const parent = node.parent;
        if (!parent) {
            return;
        }
        node.setSiblingIndex(parent.children.length - 1);
        if (parent === this.node && node.name !== 'ToastContainer') {
            const toastNode = this.node.getChildByName('ToastContainer');
            if (toastNode) {
                toastNode.setSiblingIndex(parent.children.length - 1);
            }
        }
        // 任何節點被抬到最上層後，彈窗仍必須壓在底層宿主之上（PROG-2-11137 延伸）
        if (parent === this.node) this._raisePopupsAboveHall();
    }

    private _refreshWalletPreviewState(): void {
        const wallet = this._localGachaService.getWalletSnapshot();
        const hold = this._rewardScreen?.hold;

        // 轉蛋畫面頂部資源列：全部可消耗資源；該池的「我的餘額」由 _applyGachaApiTexts 依池填（PROG-2-9117）
        // 結果畫面共用同一個宿主，只有轉蛋主畫面（有十連鈕）才畫資源列
        updateGachaWalletStrip(this._gachaHost?.binder?.getNode(GACHA_NODES.pullTen) ? this._gachaHost.node : null, wallet);
        // 同一份快照也刷新「持有 N」與「我的餘額」，避免只有資源列變、這兩處停在舊值（PROG-2-9176）
        if (this._gachaHost?.binder?.getNode(GACHA_NODES.pullTen) && this._gachaBalanceCurrency) {
            setGachaTexts(this._gachaHost.binder, gachaWalletLabelTexts(wallet, this._gachaBalanceCurrency, gachaTr));
        }
        this._refreshLobbyHallTopbar();
        // 抽完、回轉蛋頁都會走這裡；天命值跟著刷新（PROG-2-1158）
        this._refreshDestinyBrief();
    }

    /** 開命鏡結果頁並蓋上結果文字；按鈕沿用 goBack，回到開啟前的畫面。 */
    private async _showBloodlineStageResult(uiId: UIID, host: UIScreenPreviewHost | null, texts: MirrorStageResultTexts): Promise<void> {
        await services().ui.open(uiId);
        if (!host) return;
        const draw = (): void => { host.binder?.setTexts(texts); if (host.binder) hideEmptyMirrorPlaceholders(host.binder); };
        this._mirrorRedraw.set(host, draw);
        draw();
    }

    /** 本次升星合併成一頁：第二年起自動開；第一年只暫存，等玩家點「看升星」才開。 */
    private async _presentStarUpBatch(batch: StarUpBatchSummary | null): Promise<void> {
        this._pendingStarUpBatch = null;
        if (!batch) return;
        if (!starUpAutoOpens(services().session.currentYear)) {
            this._pendingStarUpBatch = batch;
            return;
        }
        await this._openStarUpBatch(batch);
    }

    /** 「看升星」入口呼叫：打開第一年暫存的升星頁；沒有暫存時不動作。 */
    public async openPendingStarUpBatch(): Promise<boolean> {
        const batch = this._pendingStarUpBatch;
        if (!batch) return false;
        this._starUpFromGacha = true;
        await this._openStarUpBatch(batch);
        return true;
    }

    private _closeStarUpPage(): void {
        if (!this._starUpFromGacha) { this.returnToLobbyHall(); return; }
        this._starUpFromGacha = false;
        void services().ui.close(UIID.BloodlineMirrorAscension);
    }

    private async _openStarUpBatch(batch: StarUpBatchSummary): Promise<void> {
        const s = batch.speaker;
        await this._showBloodlineStageResult(UIID.BloodlineMirrorAscension, this._bloodlineMirrorAscensionHost, buildStageCapRaisedTexts((key, ...args) => services().i18n.t(key, ...args), s.name, s.capBefore, s.capAfter));
    }

    private _rarityRankOf(generalId: string): number {
        const tier = services().session.roster.find((g) => g.id === generalId)?.rarityTier;
        return tier === 'mythic' ? 4 : tier === 'legendary' ? 3 : tier === 'epic' ? 2 : 1;
    }

    /** DUP-04: infuse a duplicate into the spirit card, then show the result on the mirror ascension page. */
    public async openBloodlineInfusionResult(card: SpiritCard, duplicateCardValue: number, generalId?: string): Promise<boolean> {
        const texts = await runMirrorInfusion(services().session, card, duplicateCardValue, generalId, (key, zhTW) => services().i18n.tr(key, zhTW));
        if (!texts) return false;
        const show = () => this._showBloodlineStageResult(UIID.BloodlineMirrorAscension, this._bloodlineMirrorAscensionHost, texts);
        // 重複卡分流壓著存檔時，先灌注、放行後才開結果頁
        if (this._deferredInfusionShows) this._deferredInfusionShows.push(show);
        else await show();
        return true;
    }

    private _createLobbyMainController(): IUIManagedController {
        const layer = this._cityLayerNode;
        if (!layer) {
            throw new Error('[LobbyScene] 城池層尚未建立，無法註冊至 UIManager');
        }

        return {
            node: layer,
            show: async () => {
                // 新玩家開場（intro／宿命轉蛋／名將登場）未走完前不顯示大廳，開場面板維持最上層；走完由 _advanceOpening 再開（PROG-2-1620）
                if (this._isOpeningInProgress()) {
                    layer.active = false;
                    return;
                }
                layer.active = true;
                this._bringNodeToFront(layer);
                this._refreshWalletPreviewState();
                    this._refreshSeasonHud();
                if (this._cityHubHost) {
                    this._cityHubHost.node.active = true;
                    this._bringNodeToFront(this._cityHubHost.node);
                    this._refreshCityHub();
                }
                const deckSelectHost = this._deckSelect?.host;
                if (deckSelectHost) {
                    deckSelectHost.node.active = true;
                    this._bringNodeToFront(deckSelectHost.node);
                    this._refreshDeckSelect();
                }
                const leadSelectHost = this._leadSelect?.host;
                if (leadSelectHost) {
                    leadSelectHost.node.active = true;
                    this._bringNodeToFront(leadSelectHost.node);
                    this._refreshLeadSelect();
                }
                // 從子畫面返回大廳時，若幕府大廳處於開啟狀態，需拉回城池層之上並重新同步子選單層級（Issue #2159）
                if (this._lobbyHallHost?.node.active) {
                    this._bringNodeToFront(this._lobbyHallHost.node);
                    this._syncCityHubSubMenuLayer(this._cityHubHost?.binder?.getNode('subMenu') ?? null);
                }
                // 進場時先掛好的日報面板（有未讀才開）也要壓回大廳之上，不然字會疊在大廳上（PROG-2-1625）
                const dailyNode = this._coreUx?.openDailyNode();
                if (dailyNode) this._bringNodeToFront(dailyNode);
                // 季報、日報、紅顏來信、首年目標等彈窗一律壓在殿內之上（PROG-2-11137）
                this._raisePopupsAboveHall();
                // 大廳 HUD 拉到最前後，新手教學／開場信件要再壓回最上層，不能被大廳蓋住（PROG-2-1624）
                this._openingPanels?.refreshOnboarding();
                        this._openingPanels?.refreshOpeningLetter();
                this._refreshPopupAvailability();
                if (this._seasonChroniclePopup?.isOpen) this._bringNodeToFront(this._seasonChroniclePopup.host!.node);
            },
            hide: () => {
                layer.active = false;
                if (this._cityHubHost) {
                    this._cityHubCategory = null;
                    this._refreshCityHub(); // 子選單若暫放在大廳上層，收起並搬回
                    this._cityHubHost.node.active = false;
                }
                this._closeNurtureFlow();
                this._closeBondingSetup();
                this._closeSageOracle();
                this._closeRetireReview();
                this._closeSortieSetup();
                this._yearEndPrep = null;
                this._lordWarPrep = null;
                const deckSelectHost = this._deckSelect?.host;
                if (deckSelectHost) {
                    deckSelectHost.node.active = false;
                }
                const leadSelectHost = this._leadSelect?.host;
                if (leadSelectHost) {
                    leadSelectHost.node.active = false;
                }
            },
        };
    }

    private _createGeneralListController(): IUIManagedController {
        if (!this._listPanel) {
            throw new Error('[LobbyScene] GeneralListComposite 尚未初始化，無法註冊至 UIManager');
        }

        let lastPayload: GeneralListOpenPayload | null = null;
        this._listPanel.onRequestClose = () => {
            void services().ui.closeCurrentUI();
        };

        return {
            node: this._listPanel.node,
            show: async (payload?: unknown) => {
                const nextPayload = payload as GeneralListOpenPayload | undefined;
                if (nextPayload) {
                    lastPayload = nextPayload;
                }

                // 無 payload 的備援也用玩家名冊，不退回全武將圖鑑（PROG-2-9147）
                const fallbackOwned = ownedLivingGenerals(services().session.roster);
                const activePayload = lastPayload ?? {
                    generals: fallbackOwned,
                    onSelectGeneral: (config: GeneralConfig) => this._openGeneralDetailDirect(config, fallbackOwned),
                    options: { factionFilter: 'all' },
                };

                this._listPanel!.onSelectGeneral = activePayload.onSelectGeneral;
                this._bringNodeToFront(this._listPanel!.node);
                await this._listPanel!.show(activePayload.generals, activePayload.options?.factionFilter ?? 'all', {
                    npcDialogueDevControls: activePayload.options?.npcDialogueDevControls,
                    npcDialogueSaveId: activePayload.options?.npcDialogueSaveId ?? services().sync.getMemorySaveId(),
                    pickerMode: activePayload.options?.pickerMode,
                });
            },
            hide: () => {
                this._listPanel!.node.active = false;
            },
        };
    }

    private _ensureWidget(node: Node | null | undefined) {
        if (!node) return;
        node.layer = this.node.layer;
        const ut = node.getComponent(UITransform) || node.addComponent(UITransform);
        ut.setContentSize(1920, 1080);
        const widget = node.getComponent(Widget) || node.addComponent(Widget);
        widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        widget.top = widget.bottom = widget.left = widget.right = 0;
    }

    // ──────────────────────────────────────────
    // Button Click Event 回呼（由 scene-flow-builder 或 Inspector 綁定）
    // ──────────────────────────────────────────

    private async _showGeneralListWithHandler(
        onSelectGeneral: (config: GeneralConfig) => void | Promise<void>,
        options: NonNullable<GeneralListOpenPayload['options']> = { factionFilter: 'all' },
    ): Promise<void> {
        // smoke / 預覽專用入口：刻意顯示全武將圖鑑，不代表玩家名冊；正式入口見 onClickGeneralList
        await services().ui.open(UIID.GeneralList, {
            generals: this._generals,
            onSelectGeneral,
            options,
        } satisfies GeneralListOpenPayload);
    }

    /**
     * 正式產品入口：Lobby -> GeneralList -> 點武將，一律進 DS3 人物頁。
     * Unity 對照：等同把 roster item click 統一路由到新版 Character Detail scene/prefab host。
     */
    private async _openGeneralDetailDirect(config: GeneralConfig, navPool: readonly GeneralConfig[] | null = null): Promise<void> {
        seeGeneralFirstMet({ session: services().session, source: services().dialogue.recruitLineSource(() => services().i18n.currentLocale), show: (text) => services().event.emit('SHOW_TOAST', { message: text, duration: 3 }), fallback: () => services().i18n.t('story.first_year_meet.fallback'), lookup: meetLookupFrom((k) => services().i18n.t(k)), isAlive: () => this.isValid }, config.id);
        await this._openCharacterFormalPanel(config, navPool);
    }

    /** 人物頁目前的承載面：正式面板開著時用它，否則用舊的 DS3 host（PROG-2-1686） */
    private _characterDs3Surface(): { node: Node; binder: UITemplateBinder | null } | null {
        const panel = this._detailPanel;
        const panelBinder = panel?.node.active ? panel.ds3Binder : null;
        if (panel && panelBinder) {
            return { node: panel.node, binder: panelBinder };
        }
        const host = this._characterDs3Host;
        return host ? { node: host.node, binder: host.binder ?? null } : null;
    }

    /** 大廳改開正式武將面板（ds3 版型），箭頭換武將、切分頁後重綁附加按鈕（PROG-2-1686） */
    private async _openCharacterFormalPanel(config: GeneralConfig, navPool: readonly GeneralConfig[] | null = null): Promise<void> {
        const panel = this._detailPanel;
        if (!panel) {
            throw new Error('[LobbyScene] GeneralDetailComposite 尚未初始化，無法開啟人物頁');
        }
        (globalThis as { __UCUF_GENERAL_DETAIL_VARIANT?: string }).__UCUF_GENERAL_DETAIL_VARIANT = 'ds3';
        // 返回要回到進來的地方：名冊進來的重開名冊（排序由名冊自己留著，捲動列在這裡記），其他入口照舊只收詳情
        const fromList = services().ui.isOpen(UIID.GeneralList);
        const listRow = fromList ? this._listPanel?.scrollRow() ?? 0 : 0;
        if (fromList) {
            await services().ui.closeCurrentUI();
        } else {
            this._listPanel?.hide();
        }
        if (this._characterDs3Host) {
            this._characterDs3Host.node.active = false;
        }
        // 名冊在詳情底下透明建好才收詳情，否則建列那段時間會露出大廳
        let returning = false;
        panel.onRequestClose = async () => {
            if (!fromList) { panel.hide(); return; }
            if (returning) return;
            returning = true;
            try {
                this._listPanel?.conceal();
                await services().ui.open(UIID.GeneralList);
                this._listPanel?.scrollToRow(listRow);
            } finally {
                this._listPanel?.revealNow();
                panel.hide();
                returning = false;
            }
        };
        this._characterNavPool = navPool;
        panel.onRequestCycle = (step: number) => {
            const next = cycleNavPool(this._characterNavPool, this._characterDs3General?.id, step);
            if (next && next.id !== this._characterDs3General?.id) {
                void this._showCharacterFormalGeneral(next);
            }
        };
        panel.onDs3TabSwitched = (tab) => {
            this._characterDs3ActiveTab = tab;
            this._syncCharacterDs3PreviewTabVisualState();
            if (tab === 'Overview') {
                this._bindCharacterDs3SoulInject();
                this._bindCharacterDs3OverviewButtons();
            }
            if (tab === 'Bloodline') this._bindCharacterDs3BloodlineVignette();
            this._refreshDetailFindButton();
        };
        await this._showCharacterFormalGeneral(config);
    }

    private async _showCharacterFormalGeneral(config: GeneralConfig): Promise<void> {
        this._characterDs3General = config;
        this._soulInjectArmedDeadUid = null;
        this._setBloodlineVignetteOpen(false);
        await this._detailPanel?.show(config);
        this._detailPanel?.setCycleVisible(canCyclePool(this._characterNavPool));
        this._refreshGalleryEntry();
        this._refreshFactorHex(config);
        this._syncCharacterDs3PreviewTabVisualState();
        this._bindCharacterDs3SoulInject();
        this._bindCharacterDs3OverviewButtons();
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LobbyScene] character formal panel shown', { generalId: config.id });
    }

    /**
     * 舊版 GeneralDetailComposite 保留為備援 smoke/debug 路徑，避免直接刪除造成測試斷鏈。
     */
    private async _openGeneralDetailLegacy(config: GeneralConfig): Promise<void> {
        if (!this._detailPanel) {
            throw new Error('[LobbyScene] GeneralDetailComposite 尚未初始化，無法直接開啟武將詳情');
        }
        this._detailPanel.onRequestClose = () => {
            this._detailPanel?.hide();
        };
        await this._detailPanel.show(config);
    }

    private async _playOfficerPromotionFreeze(tiers: readonly number[]): Promise<void> {
        for (const title of officerPromotionFreezeTitles(tiers)) {
            await playTitleFreeze(this.node, title, OFFICER_PROMOTION_FREEZE_TIMING, 'OfficerPromotionFreeze');
        }
    }

    private async _openCharacterDs3FromListSelection(config: GeneralConfig, navPool: readonly GeneralConfig[] | null = null): Promise<void> {
        if (!this._characterDs3Host) {
            // 人物頁改在大廳出現後背景掛載（PROG-2-9046）；剛進大廳一兩秒內點到只略過，不丟例外
            UCUFLogger.warn(LogCategory.UI, '[LobbyScene] CharacterDs3Host 仍在背景載入，暫不開啟人物頁');
            return;
        }
        this._characterDs3General = config;
        this._characterNavPool = navPool;
        this._soulInjectArmedDeadUid = null;
        this._setBloodlineVignetteOpen(false);

        if (services().ui.isOpen(UIID.GeneralList)) {
            await services().ui.closeCurrentUI();
        } else {
            this._listPanel?.hide();
        }

        this._characterDs3Host.node.active = true;
        this._bringNodeToFront(this._characterDs3Host.node);
        await this._characterDs3Host.showScreen('character-ds3-main');
        for (const arrow of ['CharacterDs3Main_button_1', 'CharacterDs3Main_button_2']) {
            const arrowButton = this._characterDs3Host.binder?.getButton(arrow);
            if (arrowButton) arrowButton.node.active = canCyclePool(navPool);
        }
        this._bindCharacterDs3PreviewTabRouting();

        // 診斷鉤子：在 host 層直接綁定 tab 點擊，繞開 LobbyScene 事件路徑
        let hookCount = 0;
        for (const slotId of CHARACTER_DS3_PREVIEW_SLOT_CANDIDATES) {
            hookCount += this._characterDs3Host.installTabSwitchHook(
                slotId,
                {
                    CharacterDs3Main_button_4: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Overview,
                    CharacterDs3Main_button_5: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Stats,
                    CharacterDs3Main_button_6: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Bloodline,
                    CharacterDs3Main_button_7: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Tactics,
                    CharacterDs3Main_button_8: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Equip,
                    CharacterDs3Main_button_9: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Aptitude,
                },
            );
        }

        this._refreshGalleryEntry();
        this._refreshFactorHex(config);

        UCUFLogger.info(LogCategory.LIFECYCLE, '[LobbyScene] CharacterDs3 smoke selection opened screen host', {
            generalId: config.id,
            generalName: config.name,
            screenId: 'character-ds3-main',
            diagHookCount: hookCount,
        });

        // 寄宿戰魂按鈕在 Overview 分頁（PROG-2-1058），切回後再綁定。
        this._bindCharacterDs3SoulInject();

        // 每次由正式入口打開人物頁都回到 Overview，避免沿用前一次停留 tab。
        const resetSlotId = await this._switchCharacterDs3SlotFragment(
            this._characterDs3Host,
            CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Overview,
        );
        if (resetSlotId) {
            this._characterDs3ActiveTab = 'Overview';
            this._syncCharacterDs3PreviewTabVisualState();
            this._bindCharacterDs3OverviewButtons();
        } else {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] Character DS3 default tab reset failed', {
                tab: 'Overview',
                slotCandidates: [...CHARACTER_DS3_PREVIEW_SLOT_CANDIDATES],
                fragment: CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS.Overview,
            });
        }
    }

    /**
     * 命紋靈獸摘要（GDUI-09 cc 接線）：依暫定綁定取得靈獸，以一段文字掛在 CharacterDs3Host 下。
     * 靈獸清單與綁定規則都是暫定，見 BloodlineBeast.PROVISIONAL_BEAST_CATALOG。
     */
    private _cycleCharacterDs3General(step: number): void {
        const next = cycleNavPool(this._characterNavPool, this._characterDs3General?.id, step);
        if (!next || next.id === this._characterDs3General?.id) return;
        this._characterDs3General = next;
        this._setBloodlineVignetteOpen(false);
        this._refreshGalleryEntry();
        this._refreshFactorHex(next);
        UCUFLogger.info(LogCategory.LIFECYCLE, '[LobbyScene] CharacterDs3 general cycled', {
            step,
            generalId: next.id,
            generalName: next.name,
        });
    }

    /**
     * 六色因子六角圖（OPEN-08 cc 接線）：依武將基因算出六個頂點，掛在 CharacterDs3Host 下重畫。
     * 同一武將在本次執行中第二次以後檢視時，新亮起的顏色會播一次解鎖特效。
     */
    private _refreshFactorHex(config: GeneralConfig): void {
        const hostNode = this._characterDs3Surface()?.node;
        if (!hostNode) {
            return;
        }
        let hexNode = hostNode.getChildByName(FACTOR_HEX_NODE_NAME);
        if (!hexNode) {
            hexNode = new Node(FACTOR_HEX_NODE_NAME);
            hexNode.layer = hostNode.layer;
            hexNode.parent = hostNode;
            hexNode.setPosition(FACTOR_HEX_POSITION.x, FACTOR_HEX_POSITION.y, 0);
        }
        const graphic = hexNode.getComponent(FactorHexGraphic) ?? hexNode.addComponent(FactorHexGraphic);
        graphic.setup(FACTOR_HEX_RADIUS);

        const inputs = factorHexInputsFromGenes(config.genes ?? []);
        const before = this._factorHexInputsByGeneral.get(config.id);
        const freshColors = before ? newlyLitFactorColors(before, inputs) : [];
        const visibleColors = services().session.visibleFactorColors();
        graphic.render(buildFactorHexView(inputs), visibleColors);
        graphic.playUnlockFlash(freshColors.filter((color) => visibleColors.includes(color)));
        this._factorHexInputsByGeneral.set(config.id, inputs);
    }

    /**
     * 版本圖鑑入口（GDUI-07 cc 接線）：掛在立繪左側，點擊後開啟圖鑑。
     * 版本表與已擁有集合的來源見 galleryInputsFromGenerals（暫定）。
     */
    private _refreshGalleryEntry(): void {
        const hostNode = this._characterDs3Surface()?.node;
        if (!hostNode) {
            return;
        }
        if (hostNode.getChildByName(GALLERY_ENTRY_NODE_NAME)) {
            return;
        }
        const button = ensureDs3SideAction(hostNode, GALLERY_ENTRY_NODE_NAME, services().i18n.tr('ui.lobby.btn.version_codex', '版本圖鑑'), CHARACTER_DS3_SIDE_ACTION_INDEX.gallery);
        button.node.on(Button.EventType.CLICK, () => this._openGalleryFromDetail(), this);
    }

    private _openGalleryFromDetail(): void {
        // 玩家擁有的武將走 session.roster（見 OwnedRosterSource 說明），不直讀 PlayerRosterService
        const { table, owned } = galleryInputsFromGenerals(this._generals, services().session.roster);
        this.openGeneralVersionGallery(table, owned);
    }

    /**
     * 「武將名冊」按鈕：顯示玩家已取得武將。
     * 來源必須是 session.roster（與關係列表同源）；不可直讀 PlayerRosterService，
     * 否則 QA 暫時狀態模式或兩邊不同步時會顯示舊存檔，更不可在空名冊時退回全武將圖鑑（PROG-2-9147）。
     */
    public onClickGeneralList() {
        services().session.reportTodayThree({ type: 'roster-view' });
        this._refreshTodayThree();
        const owned = ownedLivingGenerals(services().session.roster);
        if (owned.length === 0) {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.lobby.toast.no_general_to_view', '目前沒有可查看的武將'), duration: 2 });
            return;
        }
        void services().ui.open(UIID.GeneralList, {
            generals: owned,
            onSelectGeneral: (config: GeneralConfig) => this._openGeneralDetailDirect(config, owned),
            options: {
                factionFilter: 'all',
                npcDialogueSaveId: services().sync.getMemorySaveId(),
            },
        } satisfies GeneralListOpenPayload);
    }

    /** 供 LoadingScene / headless preview 使用的武將列表 smoke route。 */
    public async previewGeneralListSmoke(): Promise<void> {
        await this._showGeneralListWithHandler((config: GeneralConfig) => this._openGeneralDetailDirect(config, this._generals), {
            factionFilter: 'all',
            npcDialogueSaveId: services().sync.getMemorySaveId(),
        });
    }

    public async previewGeneralListNpcDialogueSmoke(previewGeneralId = 'zhang-fei'): Promise<void> {
        await this._showGeneralListWithHandler((config: GeneralConfig) => this._openGeneralDetailDirect(config, this._generals), {
            factionFilter: 'all',
            npcDialogueDevControls: true,
            npcDialogueSaveId: services().sync.getMemorySaveId(),
        });

        if (!this._listPanel) {
            throw new Error('[LobbyScene] GeneralListComposite 尚未初始化，無法執行 NPC dialogue smoke route');
        }

        await this._listPanel.previewNpcDialogueDevSmoke(previewGeneralId || 'zhang-fei', true);
    }

    public async previewGeneralDetailEntrySmoke(source: GeneralDetailEntrySmokeSource, previewVariant = ''): Promise<void> {
        if (!this._listPanel) {
            throw new Error('[LobbyScene] GeneralListComposite 尚未初始化，無法執行正式入口 smoke route');
        }

        const smokeGeneral = this._resolveGeneralDetailSmokeGeneral(previewVariant || 'zhang-fei');
        if (!smokeGeneral) {
            throw new Error(`[LobbyScene] 正式入口 smoke route 找不到目標武將 variant=${previewVariant || '(default)'}`);
        }

        this._ensureSmokeGeneralInPlayerRoster(smokeGeneral);
        this._openGeneralListFromSmokeEntry(source);

        const opened = await this._waitForManagedUIOpen(UIID.GeneralList, this._listPanel.node);
        if (!opened) {
            throw new Error(`[LobbyScene] 正式入口 smoke route 未能從 ${source} 開啟 GeneralList`);
        }

        const selected = await this._selectRenderedGeneralById(smokeGeneral.id);
        if (!selected) {
            throw new Error(`[LobbyScene] 正式入口 smoke route failed to click general row: ${smokeGeneral.id}`);
        }

        UCUFLogger.info(LogCategory.LIFECYCLE, '[LobbyScene] formal general detail entry smoke selected general', {
            source,
            generalId: smokeGeneral.id,
            generalName: smokeGeneral.name,
        });
    }

    private _ensureSmokeGeneralInPlayerRoster(config: GeneralConfig): void {
        const roster = PlayerRosterService.getAll();
        if (roster.some((item) => item.id === config.id)) {
            return;
        }

        PlayerRosterService.replaceAll([
            config,
            ...roster.filter((item) => item.id !== config.id),
        ]);
        UCUFLogger.info(LogCategory.DATA, '[LobbyScene] formal general detail smoke seeded target general into preview roster', {
            generalId: config.id,
            generalName: config.name,
        });
    }

    private async _selectRenderedGeneralById(generalId: string, timeoutMs = 3000): Promise<boolean> {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (this._listPanel?.hasRenderedGeneralById(generalId)) {
                return this._listPanel.selectGeneralById(generalId);
            }
            await new Promise<void>((resolve) => setTimeout(resolve, 80));
        }
        return false;
    }

    private _openGeneralListFromSmokeEntry(_source: GeneralDetailEntrySmokeSource): void {
        this.onClickGeneralList();
    }

    public async previewCharacterDs3Smoke(previewVariant = ''): Promise<void> {
        const smokeGeneral = this._resolveCharacterDs3SmokeGeneral(previewVariant);
        if (!smokeGeneral) {
            throw new Error(`[LobbyScene] CharacterDs3 smoke route 找不到目標武將 variant=${previewVariant || '(default)'}`);
        }

        this._ensureSmokeGeneralInPlayerRoster(smokeGeneral);
        // smoke 專用：刻意以全武將表當翻頁清單，不代表正式入口
        await this._openCharacterDs3FromListSelection(smokeGeneral, this._generals);

        await this._waitForCharacterDs3HostVisualReady(smokeGeneral);
    }

    /**
     * 正式入口 smoke route 專用：外部呼叫後等待 DS3 人物頁視覺元素到齊。
     */
    public async waitForCharacterDs3VisualReady(previewVariant = '', timeoutMs = 4000): Promise<void> {
        const smokeGeneral = this._resolveCharacterDs3SmokeGeneral(previewVariant || 'zhang-fei');
        if (!smokeGeneral) {
            throw new Error(`[LobbyScene] CharacterDs3 visual-ready wait 找不到目標武將 variant=${previewVariant || '(default)'}`);
        }
        await this._waitForCharacterDs3HostVisualReady(smokeGeneral, timeoutMs);
    }

    /** 供 LoadingScene / headless preview 使用的大廳轉蛋 smoke route。 */
    public async previewGachaMainSmoke(): Promise<void> {
        this.onClickGachaMain();
        const opened = await this._waitForManagedUIOpen(UIID.GachaMain, this._gachaHost?.node ?? null);
        if (!opened) {
            throw new Error('[LobbyScene] GachaMain smoke route did not open UIID.GachaMain within timeout');
        }
    }

    public async previewMissionDetailSmoke(previewVariant = ''): Promise<void> {
        if (!this._missionDetailDialogPanel) {
            throw new Error('[LobbyScene] LobbyMissionDetailDialogComposite 尚未初始化，無法直接開啟大廳任務詳情');
        }

        const availableGenerals = this._buildMissionDetailGeneralOptions();
        const selectedGeneral = this._resolveMissionDetailSmokeGeneral(previewVariant, availableGenerals);
        // 環境偵察面板（PROG-2-0405）：用大廳目前關卡的真實地形與天氣
        const encounter = this._currentEncounter();
        await this._ensureWeatherSeasonTable();
        // 天氣用與開戰相同的抽取結果（PROG-2-9735），預報與天氣行都以它為準
        const weather = encounter ? this._resolveEncounterWeather(encounter) : null;
        const scout = encounter && weather ? buildEnvScoutLines(buildBattlefieldReconForEncounter({ ...encounter, weather })) : null;

        await services().ui.open(UIID.LobbyMissionDetailDialog, {
            previewVariant,
            state: scout && weather ? { envScoutTerrainLine: scout.terrainLine, envScoutWeatherLine: weatherPreBattleLine(weather) } : undefined,
            availableGenerals,
            selectedGeneralId: selectedGeneral?.id,
            selectedGeneralLabel: selectedGeneral?.label,
            selectedGeneralVolunteer: selectedGeneral?.volunteer,
        } satisfies LobbyMissionDetailDialogOpenPayload);
    }

    /** 「商城」按鈕 */
    public onClickShopMain() {
        this._openUIOnNextTick(UIID.ShopMain);
    }

    /** 「轉蛋」按鈕 */
    public onClickGachaMain() {
        this._openUIOnNextTick(UIID.GachaMain);
    }

    private async _waitForManagedUIOpen(uiId: UIID, hostNode: Node | null, timeoutMs = 2000): Promise<boolean> {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (services().ui.isOpen(uiId) && (!hostNode || hostNode.active)) {
                return true;
            }
            await new Promise<void>((resolve) => setTimeout(resolve, 80));
        }
        return false;
    }

    private async _waitForCharacterDs3HostVisualReady(config: GeneralConfig, timeoutMs = 4000): Promise<void> {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (this._isCharacterDs3HostVisualReady(config)) {
                return;
            }
            await new Promise<void>((resolve) => setTimeout(resolve, 80));
        }

        throw new Error(`[LobbyScene] CharacterDs3 smoke route timed out waiting for visual ready: ${config.id}`);
    }

    private _isCharacterDs3HostVisualReady(config: GeneralConfig): boolean {
        const hostNode = this._characterDs3Host?.node ?? null;
        if (!hostNode?.activeInHierarchy) {
            return false;
        }

        return this._hasDescendantLabelText(hostNode, config.name)
            && this._hasDescendantLabelText(hostNode, 'BIOGRAPHY')
            && this._hasDescendantLabelText(hostNode, '燕人武聖');
    }

    private _hasDescendantLabelText(root: Node, expectedText: string): boolean {
        const expected = expectedText.trim();
        if (!expected) {
            return false;
        }

        const label = root.getComponent(Label);
        if (label?.string.includes(expected)) {
            return true;
        }

        for (const child of root.children) {
            if (this._hasDescendantLabelText(child, expected)) {
                return true;
            }
        }

        return false;
    }

    private _mountSinglePlayerModeToggle(host: UIScreenPreviewHost | null): void {
        if (!host) {
            return;
        }

        const rootName = 'SinglePlayerModeToggle';
        const root = host.node.getChildByName(rootName) ?? new Node(rootName);
        root.layer = host.node.layer;
        if (!root.parent) {
            root.parent = host.node;
        }

        const transform = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        transform.setContentSize(280, 56);
        const widget = root.getComponent(Widget) ?? root.addComponent(Widget);
        widget.isAlignTop = true;
        widget.top = 140;
        widget.isAlignRight = true;
        widget.right = 24;
        widget.isAlignLeft = false;
        widget.isAlignBottom = false;

        const background = root.getComponent(SolidBackground) ?? root.addComponent(SolidBackground);
        const button = root.getComponent(Button) ?? root.addComponent(Button);
        button.transition = Button.Transition.NONE;
        button.node.off(Button.EventType.CLICK, this.onClickSinglePlayerModeToggle, this);
        button.node.on(Button.EventType.CLICK, this.onClickSinglePlayerModeToggle, this);

        const labelNode = root.getChildByName('Label') ?? new Node('Label');
        labelNode.layer = host.node.layer;
        if (!labelNode.parent) {
            labelNode.parent = root;
        }
        const labelTransform = labelNode.getComponent(UITransform) ?? labelNode.addComponent(UITransform);
        labelTransform.setContentSize(260, 36);
        const labelWidget = labelNode.getComponent(Widget) ?? labelNode.addComponent(Widget);
        labelWidget.isAlignHorizontalCenter = true;
        labelWidget.horizontalCenter = 0;
        labelWidget.isAlignVerticalCenter = true;
        labelWidget.verticalCenter = 0;
        const label = labelNode.getComponent(Label) ?? labelNode.addComponent(Label);
        label.fontSize = 22;
        label.lineHeight = 28;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;

        this._singlePlayerModeToggleHandles.push({ root, label });
        this._syncSinglePlayerModeToggleVisual(root, label, background);
    }

    private _syncSinglePlayerModeToggleVisual(root: Node, label: Label, background: SolidBackground): void {
        const enabled = this._localGachaService.isSinglePlayerModeEnabled();
        label.string = enabled ? services().i18n.tr('ui.lobby.single_mode.on', '單機模式：ON') : services().i18n.tr('ui.lobby.single_mode.off', '單機模式：OFF');
        label.color = enabled ? new Color(240, 255, 240, 255) : new Color(255, 230, 220, 255);
        background.color = enabled ? new Color(52, 92, 58, 220) : new Color(96, 60, 54, 220);
        root.active = true;
    }

    private _refreshSinglePlayerModeToggleVisuals(): void {
        for (const handle of this._singlePlayerModeToggleHandles) {
            const background = handle.root.getComponent(SolidBackground);
            if (!background) continue;
            this._syncSinglePlayerModeToggleVisual(handle.root, handle.label, background);
        }
    }

    public onClickSinglePlayerModeToggle(): void {
        const enabled = this._localGachaService.toggleSinglePlayerModeEnabled();
        this._refreshSinglePlayerModeToggleVisuals();
        services().event.emit('SHOW_TOAST', {
            message: enabled ? services().i18n.tr('ui.lobby.single_mode.toast_on', '單機模式已開啟') : services().i18n.tr('ui.lobby.single_mode.toast_off', '單機模式已關閉'),
            duration: 1.6,
        });
    }

    private async _showGachaHistory(): Promise<void> {
        await this._getGachaFlowCoordinator().showHistory(30);
    }

    private async _runGoldSummon(): Promise<void> {
        await this._getGachaFlowCoordinator().runGoldSummon();
    }

    private async _runBeautySummon(drawCount = 1): Promise<void> {
        const gachaConfig = await this._loadDataJson<GachaConfig[]>('data/gacha-config');
        const pool = (Array.isArray(gachaConfig) ? gachaConfig : []).find((entry) => entry.poolId === OPENING_BEAUTY_POOL_ID);
        const ids = new Set(openingBeautyCandidates(pool, this._generals));
        const generals = this._generals.filter((general) => ids.has(general.id));
        await this._getGachaFlowCoordinator().runBeautySummon(OPENING_BEAUTY_POOL_ID, generals, drawCount);
    }

    private async _runLimitedSummon(drawCount = 1): Promise<void> {
        await this._getGachaFlowCoordinator().runLimitedSummon(LIMITED_POOL_ID, await this._gachaCandidates(LIMITED_POOL_ID), drawCount);
    }

    /** 池設定 candidateIds 對應的武將；沒寫候選時用全部武將 */
    private async _gachaCandidates(poolId: string): Promise<GeneralConfig[]> {
        if (poolId === MENTOR_POOL_ID) return this._supportPoolGenerals();
        const gachaConfig = await this._loadDataJson<GachaConfig[]>('data/gacha-config');
        const pool = (Array.isArray(gachaConfig) ? gachaConfig : []).find((entry) => entry.poolId === poolId);
        if (poolId === OPENING_BEAUTY_POOL_ID) {
            const ids = new Set(openingBeautyCandidates(pool, this._generals));
            return this._generals.filter((general) => ids.has(general.id));
        }
        const ids = pool?.candidateIds ?? [];
        return ids.length > 0 ? this._generals.filter((general) => ids.includes(general.id)) : this._generals;
    }

    /** 轉蛋抽取走共通 API（reward.roll）的轉接；null＝旗標關閉或獎池尚未載入／已釋放，走舊路徑（GCH-R4） */
    private _gachaRewardPort: RewardGachaPort | null = null;
    private _gachaRewardLoading: Promise<void> | null = null;

    private _gachaRewardOn(): boolean {
        return gachaRewardEnabled((globalThis as { location?: { search?: string } }).location?.search);
    }

    /**
     * 開啟轉蛋畫面時才載入獎池：精簡名冊（只取 id、稀有度、性別）依名單檔展開成逐角色項目，換入共通 API 的獎池設定。
     * 精簡名冊只是展開時的暫存，展開完就丟；離開轉蛋畫面時整批獎池釋放（_releaseGachaRewardPools）。
     */
    private async _ensureGachaRewardPools(): Promise<void> {
        if (this._gachaRewardPort || !this._gachaRewardOn()) return;
        if (!this._gachaRewardLoading) {
            this._gachaRewardLoading = (async () => {
                const raw = await this._loadDataJson<unknown>('data/gacha-reward-pools');
                if (!raw || this._generals.length === 0) return;
                const loader = services();
                const pools = buildRewardPools(raw, this._compactRoster(), supportCardItemMembers(loader.supportCardsConfig().cards));
                if (pools.length === 0) return;
                loader.setGachaRewardPools(pools);
                loader.bindGeneralGrantHost({
                    resolve: (id) => this._cloneGeneralById(id),
                    enroll: (general) => ({ duplicate: loader.session.enrollGenerals([general], { fromGacha: true }).duplicates.length > 0 }),
                });
                // 舊保底存檔一次性轉成 reward.pity 階梯與累計計數（GCH-R5）；已轉過的池不重複
                const authority = loader.session.rewardAuthority();
                // 紅顏池舊紀錄轉到 POOL_HEROINE（之後交給伺服器，PROG-2-12542）
                const migration = migrateLegacyPity(this._localGachaService.readPityBook(), authority.meta(), pools, legacyPityPoolsOf(raw));
                if (migration.migrated.length > 0) authority.setMeta(migration.meta);
                this._gachaRewardPort = new RewardGachaPort(loader.api, legacyPoolIdsOf(raw), {
                    resolveGeneral: (id) => this._cloneGeneralById(id),
                    resolveSupportCard: (id) => findSupportCard(loader.supportCardsConfig(), id),
                    holdActionSaves: () => loader.session.holdActionSaves(),
                    afterPull: (info) => {
                        if (info.duplicates.length > 0) this._pendingDuplicateReservations.push({ count: info.duplicates.length, reservation: loader.session.reserveDuplicateCards(info.duplicates) });
                        this._localGachaService.recordExternalPull(info.poolId, info.currency as 'gems' | 'bronze', info.cost, info.results);
                        loader.session.queueGachaMentorDraw({ drawn: info.results.map((r) => r.general), time: { ...loader.session.gameTime }, poolId: info.poolId });
                        this._saveGachaState();
                    },
                }, Date.now, true).withCurrencyPools(currencyPoolIdsOf(raw)).withServerRoll(loader.serverGachaRoll())
                    .withServerRedeem(loader.serverGachaRedeem())
                    .withLegacyPityImport(loader.serverLegacyPityImport(), pools.filter((p) => p.acceptsLegacyPity).map((p) => p.id));
            })().catch((error) => {
                UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 轉蛋獎池載入失敗，改走舊路徑', error);
            }).finally(() => { this._gachaRewardLoading = null; });
        }
        await this._gachaRewardLoading;
    }

    /** 精簡名冊：只留 id、稀有度、性別、名單別名要的欄位，不把整份武將資料交給獎池展開 */
    private _compactRoster(): RosterMember[] {
        return this._generals.map((g) => ({ id: g.id, gender: g.gender, rarityTier: g.rarityTier, characterCategory: g.characterCategory }));
    }

    private _destinyRoundSeq = 0;

    /**
     * 開場宿命池抽一輪（GCH-R7）：走共通 API 的 reward.roll（POOL_DESTINY，draw.slots：1 位宿命名將＋9 位一般武將，不重複）。
     * 只取得 id，不入冊（按「確定」才由開新局一次入冊）；獎池與發武將入口只在這一抽期間存在，抽完釋放。
     * 旗標關閉、資料沒載入或 API 失敗回 null，由呼叫端退回本機抽法。
     */
    private async _rollDestinyRound(): Promise<readonly string[] | null> {
        if (!this._gachaRewardOn() || this._generals.length === 0) return null;
        const raw = await this._loadDataJson<unknown>('data/gacha-reward-pools');
        if (!raw) return null;
        const pools = buildRewardPools(raw, this._compactRoster());
        if (!pools.some((p) => p.id === 'POOL_DESTINY')) return null;
        const loader = services();
        const keepPools = this._gachaRewardPort !== null;
        loader.setGachaRewardPools(pools);
        loader.bindGeneralGrantHost({ resolve: (id) => this._cloneGeneralById(id), enroll: () => ({ duplicate: false }) });
        try {
            this._destinyRoundSeq += 1;
            const res = await loader.api.cmd<RewardGrantResult>('reward.roll', {
                poolId: 'POOL_DESTINY', count: 1, grantKey: `opening:destiny:${Date.now()}-${this._destinyRoundSeq}`, source: { kind: 'opening', ref: 'destiny' },
            });
            if (isApiFail(res)) return null;
            return res.result.plan.map((line) => String(line.applied.generalId ?? ''));
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 宿命池走共通 API 失敗，改用本機抽法', error);
            return null;
        } finally {
            if (!keepPools) {
                loader.setGachaRewardPools(null);
                loader.bindGeneralGrantHost(null);
            }
        }
    }

    /** 離開轉蛋畫面：釋放展開後的獎池與發武將入口（下次開畫面再載） */
    private _releaseGachaRewardPools(): void {
        if (!this._gachaRewardPort) return;
        this._gachaRewardPort = null;
        this._destinyTallies.clear();
        services().setGachaRewardPools(null);
        services().bindGeneralGrantHost(null);
    }

    private _cloneGeneralById(id: string): GeneralConfig | null {
        const found = this._generals.find((g) => g.id === id);
        return found ? (JSON.parse(JSON.stringify(found)) as GeneralConfig) : null;
    }

    /** 走共通 API 抽卡前的報價：依價格表與餘額挑貨幣；不足時丟錯（開發自動補款開著則補到夠） */
    private async _quoteGachaReward(poolId: string, drawCount: number): Promise<{ currency: GachaCurrencyId; cost: number; tickets?: number }> {
        await this._loadGachaMainPools();
        const config = this._gachaMainPools.find((entry) => entry.poolId === poolId);
        if (!config) throw new Error('找不到這個卡池的價格設定');
        const wallet = await this._getGachaApi().getWallet();
        const pick = pickPullCurrency(config, drawCount, wallet);
        if (pick.ok) return { currency: pick.currency, cost: pick.cost, tickets: pick.tickets };
        const miss = pick as { error: string; shortfall: number };
        if (miss.error === 'INSUFFICIENT_CURRENCY' && this._localGachaService.devTopUp(config.currencies[0], gachaCostFor(config, config.currencies[0], drawCount))) {
            return { currency: config.currencies[0], cost: gachaCostFor(config, config.currencies[0], drawCount) };
        }
        throw new Error(miss.error === 'CURRENCY_NOT_ALLOWED' ? '這個卡池不收這種貨幣' : `餘額不足，還差 ${miss.shortfall}`);
    }

    /**
     * 走共通 API 的抽卡結果：記下入冊結果給提示用（舊路徑由 enroll 回呼寫入）。
     * 重複卡不自動轉 bundle：交回既有重複卡彈窗流程（_routeGachaOwnedDuplicates：復生重練／血脈灌注／升星），與舊路徑一致。
     */
    private _onGachaRewardPulled(outcome: RewardGachaPullOutcome): void {
        this._gachaOwnedDuplicates = outcome.duplicates;
        this._gachaDuplicateReservation = this._takeDuplicateReservation(outcome.duplicates.length);
        this._gachaEnrollResult = { added: outcome.added, duplicates: [], rebirths: [], bondPointsGained: 0 };
    }

    /** 轉蛋標準 API（本機實作；日後換伺服器實作，畫面不改，PROG-2-9024） */
    private _getGachaApi(): GachaApi {
        if (this._gachaApi) return this._gachaApi;
        const coordinator = this._getGachaFlowCoordinator();
        this._gachaApi = new LocalGachaApi({
            system: coordinator.system,
            service: this._localGachaService,
            pools: () => this._gachaMainPools,
            candidates: (poolId) => this._gachaCandidatesCache.get(poolId) ?? [],
            reward: () => this._gachaRewardPort,
            // 教官池 UP 卡 → 橫幅展示該卡所投影的武將（教學投影不是武將本人，但畫面主角用投影對象）
            showcaseOfUp: (entryId) => findSupportCard(services().supportCardsConfig(), entryId)?.projectionOf ?? null,
        });
        return this._gachaApi;
    }

    private async _loadGachaMainPools(): Promise<void> {
        await this._ensureGachaRewardPools();
        if (this._gachaMainPools.length > 0) return;
        // 價格以抽卡規則實際扣的為準（紅顏池靈玉計價，PROG-2-9117）
        this._gachaMainPools = syncMainPoolCosts(
            parseGachaMainPools(await this._loadDataJson<unknown>('data/gacha-main-pools')),
            await this._loadDataJson<GachaConfig[]>('data/gacha-config'),
        );
        for (const pool of this._gachaMainPools) this._gachaCandidatesCache.set(pool.poolId, await this._gachaCandidates(pool.poolId));
    }

    /** 切池後用 API 的池資料蓋上價格、餘額、焦點武將與保底（PROG-2-9024） */
    private async _applyGachaApiTexts(pool: GachaPoolDef): Promise<void> {
        await this._loadGachaMainPools();
        const api = this._getGachaApi();
        const [pools, wallet, variants] = await Promise.all([api.listPools(), api.getWallet(), this._loadGachaSkinVariants()]);
        const dto = pools.find((p) => p.poolId === pool.poolId);
        if (!dto || this._gachaPoolSwitcher?.pool !== pool) return;
        const nameOf = (id: string): string => this._generals.find((g) => g.id === id)?.name ?? id;
        const host = this._gachaHost;
        const binder = host?.binder;
        if (!host || !binder) return;
        // 各池整頁配色（原稿切池改 body[data-pool]，轉換器依分頁產生變體；沒有變體＝原配色）：只重套變色的 slot（PROG-2-9025）
        await host.applySkinVariant(pool.layoutKey, variants?.[pool.layoutKey]?.slots ?? null);
        if (this._gachaPoolSwitcher?.pool !== pool) return;
        let view = gachaApiView(pool, dto, wallet, nameOf, Date.now(), gachaTr);
        if (pool.key === 'support' && await this._getInstructorGacha().ensure()) {
            if (this._gachaPoolSwitcher?.pool !== pool) return;
            view = this._getInstructorGacha().poolView(view, pool, (current, max) => pityProgressLine({ current, max, targetKey: gachaPityTargetKey(dto.pity.label) }), dto.series.replace(/常設$/, ''));
        }
        // 動態文字：依內容撐開，並關掉字元快取（CHAR 模式下原稿沒出現過的字畫不出來）
        for (const name of [...gachaAutoSizeNodes(pool), GACHA_NODES.balance]) {
            const node = binder.getNode(name);
            const label = textLabelOf(node);
            if (!label) continue;
            label.cacheMode = Label.CacheMode.NONE;
            // 「我的餘額」值框原稿只有約 104 寬，「靈玉 1,280」放進去會被縮到看不清；放寬到 170 並維持置中
            if (name === GACHA_NODES.balance) {
                const ui = label.node.getComponent(UITransform);
                if (ui && ui.width < 170) ui.setContentSize(170, ui.height);
                label.horizontalAlign = Label.HorizontalAlign.CENTER;
                label.fontSize = 30;
                label.lineHeight = 36;
            }
            // 外框（panel）裡的 Label 維持原稿尺寸，只有節點本身是 Label 的才依內容撐開
            if (name !== GACHA_NODES.balance && node?.getComponent(Label) === label) label.overflow = Label.Overflow.NONE;
        }
        this._gachaBalanceCurrency = view.mainCurrency;
        setGachaTexts(binder, view.texts);
        binder.setActives(view.actives);
        // 保底條：填色寬度＝外框寬 × 進度
        const track = binder.getNode(GACHA_NODES.pityTrack)?.getComponent(UITransform);
        const fill = binder.getNode(GACHA_NODES.pityFill)?.getComponent(UITransform);
        if (track && fill) fill.setContentSize(Math.max(0, track.width * view.pityRatio), fill.height);
        this._fitGachaScreenToCanvas(binder);
        const heroId = gachaHeroIdOf(pool, dto);
        if (heroId) this._applyGachaBannerPortrait(binder.getNode(pool.art), heroId);
        raiseGachaWalletStrip(host.node);
    }

    /** 轉蛋畫面「我的餘額」目前顯示的貨幣；抽完後輕量刷新用（PROG-2-9176） */
    private _gachaBalanceCurrency: GachaCurrencyId | null = null;

    private _gachaSkinVariants: Record<string, { slots: Record<string, SkinSlot> }> | null = null;

    /** 轉蛋各池配色變體（tools_node/build-ucuf-skin-variants.js 產出） */
    private async _loadGachaSkinVariants(): Promise<Record<string, { slots: Record<string, SkinSlot> }> | null> {
        if (this._gachaSkinVariants) return this._gachaSkinVariants;
        const doc = await new Promise<{ variants?: Record<string, { slots: Record<string, SkinSlot> }> } | null>((resolve) => {
            resources.load(`ui-spec/screens/${GACHA_SCREEN_ID}.skin-variants`, JsonAsset, (err, asset) => resolve(err || !asset ? null : asset.json as any));
        });
        this._gachaSkinVariants = doc?.variants ?? {};
        return this._gachaSkinVariants;
    }

    /** 橫幅立繪：藏起原稿「立繪佔位」字樣，主角立繪等比放大到畫面高度並貼齊框底 */
    private _applyGachaBannerPortrait(artNode: Node | null, generalId: string): void {
        if (!artNode) return;
        const box = artNode.getComponent(UITransform);
        if (!box) return;
        for (const child of artNode.children) if (child.name !== 'GachaBannerPortrait') child.active = false;
        let portrait = artNode.getChildByName('GachaBannerPortrait');
        if (!portrait) {
            portrait = new Node('GachaBannerPortrait');
            portrait.layer = artNode.layer;
            portrait.addComponent(UITransform);
            artNode.addChild(portrait);
        }
        const sprite = portrait.getComponent(Sprite) ?? portrait.addComponent(Sprite);
        const seq = (this._gachaBannerPortraitSeq = (this._gachaBannerPortraitSeq ?? 0) + 1);
        if ((portrait as any)._gachaGeneralId === generalId && sprite.spriteFrame) {
            setPlaceholderBackdropVisible(artNode, false);
            return;
        }
        sprite.enabled = false;
        void Promise.all([borrowInto(portrait, () => borrowGeneralPortrait(generalId)), this._loadPortraitBounds()]).then(([frame, bounds]) => {
            if (seq !== this._gachaBannerPortraitSeq || !sprite.isValid) return;
            // 有立繪才收掉原稿佔位框；載入不到就留著框
            setPlaceholderBackdropVisible(artNode, !frame);
            if (!frame) return;
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.trim = false;
            sprite.spriteFrame = frame;
            // 統一腳底基準線＋統一身高比例（PROG-2-9037）：腳底貼原框底，頭頂上限為畫面頂端留邊
            const canvas = artNode.scene?.getComponentInChildren(Canvas)?.node.getComponent(UITransform) ?? null;
            const topLocal = canvas ? canvas.node.worldPosition.y + canvas.height * (1 - canvas.anchorY) - artNode.worldPosition.y : box.height * (1 - box.anchorY);
            const baseline = placePortraitOnBaseline(
                bounds?.[generalId] ?? { w: frame.originalSize.width, h: frame.originalSize.height, top: 0, bottom: frame.originalSize.height, cx: frame.originalSize.width / 2 },
                { baselineY: -box.height * box.anchorY, headLimitY: topLocal - 24, centerX: box.width * (0.5 - box.anchorX) },
            );
            const ui = portrait!.getComponent(UITransform)!;
            ui.setContentSize(baseline.width, baseline.height);
            portrait!.setPosition(baseline.x, baseline.y, 0);
            (portrait as any)._gachaGeneralId = generalId;
            sprite.enabled = true;
        }).catch(() => { setPlaceholderBackdropVisible(artNode, true); });
    }

    private _gachaBannerPortraitSeq = 0;

    /** 立繪不透明邊界（tools_node/measure-gacha-portrait-bounds.js 產出）；只載一次 */
    private _loadPortraitBounds(): Promise<Record<string, PortraitBounds>> {
        this._portraitBounds ??= this._loadDataJson<PortraitBoundsDoc>('data/general-portrait-bounds')
            .then((doc) => doc?.portraits ?? {})
            .catch(() => ({}));
        return this._portraitBounds;
    }
    private _portraitBounds: Promise<Record<string, PortraitBounds>> | null = null;

    /** 身體中線資料（data/general-body-centers.json，PROG-2-12382）；只載一次，缺檔就回 null（維持頭中線算法） */
    private _loadBodyCenters(): Promise<PortraitBodyCenterDoc | null> {
        this._bodyCenters ??= this._loadDataJson<PortraitBodyCenterDoc>('data/general-body-centers').catch(() => null);
        return this._bodyCenters;
    }
    private _bodyCenters: Promise<PortraitBodyCenterDoc | null> | null = null;

    private async _runSupportSummon(drawCount = 1): Promise<void> {
        await this._getGachaFlowCoordinator().runSupportSummon(MENTOR_POOL_ID, await this._supportPoolGenerals(), drawCount);
        // 抽到的教官要能直接帶入培育入學（PROG-2-9160）
        void this._nurtureFlow?.loadDeck().then(() => { this._refreshNurtureFlow(); });
    }

    /** 支援卡池候選：池設定 candidateIds 且在教官卡目錄內（抽卡與天命商店共用） */
    private async _supportPoolGenerals(): Promise<GeneralConfig[]> {
        const gachaConfig = await this._loadDataJson<GachaConfig[]>('data/gacha-config');
        const pool = (Array.isArray(gachaConfig) ? gachaConfig : []).find((entry) => entry.poolId === MENTOR_POOL_ID);
        const catalog = await this._loadSupportCatalog();
        const ids = new Set(pool?.candidateIds ?? []);
        return this._generals.filter((general) => ids.has(general.id) && catalog.byGeneralId.has(general.id));
    }

    private async _runTicketSummon(): Promise<void> {
        await this._getGachaFlowCoordinator().runTicketSummon();
    }

    private async _runLocalGacha(drawCount: number): Promise<void> {
        await this._getGachaFlowCoordinator().runLocalGacha(drawCount);
    }

    private _getGachaFlowCoordinator(): GachaFlowCoordinator {
        if (this._gachaFlowCoordinator) {
            return this._gachaFlowCoordinator;
        }

        this._gachaFlowCoordinator = new GachaFlowCoordinator({
            gachaService: this._localGachaService,
            getHost: () => this._gachaHost,
            getGenerals: () => this._generals,
            // 模板的 faction 是魏／蜀／吳等歷史陣營，不是名冊的持有狀態。
            factionFilter: 'all',
            tenPullHeaderText: services().i18n.tr('ui.lobby.gacha.local_ten_header', '本地轉蛋結果 · 十連抽'),
            // 各池呈現（標題、貨幣、再抽方式）讀池設定，所有抽卡走轉蛋系統（PROG-2-9020）
            loadPools: () => this._loadDataJson<GachaConfig[]>('data/gacha-config'),
            onAfterPullSuccess: (results, shown) => {
                // 教官池新路徑（測試旗標）：不走舊教官卡入帳／提示，只在結果頁告知列標明測試
                if (results[0]?.poolId === INSTRUCTOR_GACHA_RESULT_POOL_ID) { this._getGachaFlowCoordinator().setResultNotice(this._getInstructorGacha().takeNotice()); return; }
                this._gachaPullSettled = this._onGachaPullSuccess(results, shown); },
            newIdsOf: (results) => results[0]?.poolId === MENTOR_POOL_ID || results[0]?.poolId === INSTRUCTOR_GACHA_RESULT_POOL_ID ? null : new Set((this._gachaEnrollResult?.added ?? []).map((general) => general.id)),
            introOf: (generalId) => tellRecruitIntro(generalId),
            translate: (key, ...args) => services().i18n.t(key, ...args),
            onViewStarUp: () => { void this.openPendingStarUpBatch(); },
            onBackToLobby: () => { services().event.emit('HIDE_TOAST', { key: GACHA_SHOWCASE_TOAST_KEY }); this.returnToLobbyHall(); },
            rewardPull: () => composePullPort(this._gachaRewardPort, this._instructorGacha?.port ?? null),
            rewardQuote: (poolId, drawCount) => routeQuote(poolId, drawCount, this._instructorGacha?.port ?? null, { currency: 'gems' as const, cost: 0 }, (id, n) => this._quoteGachaReward(id, n)),
            onRewardPulled: (outcome) => this._onGachaRewardPulled(outcome),
            // 展示到哪位武將才跳哪位的提示（PROG-2-9143）；等入冊與重複分流都做完才算得出轉生結果
            bannerLinesOf: async (generalId) => {
                await this._gachaPullSettled;
                const result = this._gachaEnrollResult;
                if (!result) return [];
                const known = [...result.added, ...result.duplicates];
                const general = known.find((item) => item.id === generalId);
                if (!general) return [];
                return showcaseBannerLines(general, {
                    addedIds: new Set(result.added.map((item) => item.id)),
                    rebirths: result.rebirths,
                    generalOf: (id) => known.find((item) => item.id === id),
                    ultimateNameOf: (id) => services().ultimateNameOf(id),
                });
            },
            onShowBanner: (message) => services().event.emit('SHOW_TOAST', { message, duration: 3, key: GACHA_SHOWCASE_TOAST_KEY }),
            onClearBanner: () => services().event.emit('HIDE_TOAST', { key: GACHA_SHOWCASE_TOAST_KEY }),
            onWalletChanged: () => {
                this._refreshSinglePlayerModeToggleVisuals();
                this._refreshWalletPreviewState();
                refreshCurrencyDisplay();
            },
            onShowError: (message) => {
                services().event.emit('SHOW_TOAST', { message, duration: 2.5 });
            },
            onBackToGacha: async () => {
                await this._gachaHost?.showScreen(GACHA_SCREEN_ID);
                this._applyGachaFlowPresentation(this._gachaHost, true);
                this._refreshWalletPreviewState();
            },
            onRepullTen: () => this._runLocalGacha(10),
        });

        return this._gachaFlowCoordinator;
    }

    /** 「支援卡」按鈕 */
    /** 「支援」：開我的教官卡列表（ui/support-card 預製件不存在，PROG-2-1097） */
    public onClickSupportCard() {
        if (instructorAlbumEnabled((globalThis as { location?: { search?: string } }).location?.search, PREVIEW)) { void this._openInstructorAlbum(); return; }
        this.scheduleOnce(() => {
            if (!this._mentorHoldings) this._showNotOpenYet();
            void this._mentorHoldings?.open();
        }, 0);
    }

    /** 圖鑑的「支援卡」鈕：疊開原本的持有清單；圖鑑留在底下，清單關掉就回到圖鑑（沒有卡時 open() 自己提示） */
    private _openSupportListOverAlbum(): void {
        if (!this._mentorHoldings) this._showNotOpenYet();
        void this._mentorHoldings?.open();
    }

    /** 教官卡圖鑑（唯讀，PROG-2-12645）：旗標 INSTRUCTOR_ALBUM_ON／?instructorAlbum=1 才進來；擁有與星等讀物品庫存與舊教官卡存檔，不寫回 */
    private async _openInstructorAlbum(): Promise<void> {
        const [cards, aliases, art, academy, mentor] = await Promise.all([
            this._loadDataJson<AlbumData['cards']>('data/instructor-cards'),
            this._loadDataJson<AlbumData['aliases']>('data/instructor-card-aliases'),
            this._loadDataJson<{ entries: AlbumData['artEntries'] }>('data/instructor-card-art-map'),
            this._loadDataJson<{ cards: AlbumData['academyCards'] }>('data/academy-support-cards'),
            this._loadDataJson<AlbumData['mentorCards']>('data/mentor-support-cards'),
        ]);
        if (!cards || !aliases) { this._showToast(services().i18n.tr('ui.lobby.toast.instructor_codex_failed', '教官圖鑑資料載入失敗。')); return; }
        const data: AlbumData = { cards, aliases, artEntries: art?.entries ?? [], academyCards: academy?.cards ?? [], mentorCards: mentor ?? [] };
        const demo = instructorAlbumDemoEnabled((globalThis as { location?: { search?: string } }).location?.search, PREVIEW);
        let rows: AlbumItemRow[] = [];
        if (!demo) try {
            const res = await services().api.query<ItemListResult>('item.list', {});
            if (!isApiFail(res)) rows = res.result.rows as AlbumItemRow[];
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] 圖鑑讀庫存失敗', error);
        }
        const source = demo ? albumDemoSource(cards) : albumSourceFromSaves(cards, aliases, rows, (await services().legacy?.getMentorCards()) ?? []);
        const parent = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        const page = new AlbumPage(parent, {
            data, source, demo, lookup: (key, ...args) => services().i18n.t(key, ...args),
            bringToFront: (node) => this._bringNodeToFront(node),
            onSupportList: () => this._openSupportListOverAlbum(),
            onClosed: () => { page.node.destroy(); },
        });
        page.open();
    }

    /** ☰道場總覽：改導到「看其他道場」（武將命頁的道場分頁）。以領頭武將開人物頁並切到命頁；無武將時只說一聲。 */
    private _onClickDojoBrowse(): void {
        const leadId = services().session.leadGeneralId;
        const config = this._generals.find((g) => g.id === leadId) ?? this._generals[0];
        if (!config) { this._showToast(services().i18n.t('mission.detail.no_candidate')); return; }
        this._lobbyHall?.hideBubble();
        this.scheduleOnce(() => {
            void this._openCharacterFormalPanel(config)
                .then(() => this._detailPanel?.showLegacyTab(this._resolveGeneralDetailRuntimeTab('Bloodline')))
                .then(() => this._showDojoBrowsePage());
        }, 0);
    }

    /** 命頁左區畫好後切到「看其他道場」；分頁預設停在傳承，不切就去錯地方 */
    private _showDojoBrowsePage(): void {
        const tree = this._characterDs3Surface()?.node.getChildByName(DS3_BLOODLINE_TREE_NODE_NAME);
        if (tree) openLineageDojoBrowse(tree);
    }

    public onClickSpiritFamilyOverview() {
        this._lobbyHall?.hideBubble();
        this.scheduleOnce(() => {
            void services().ui.open(UIID.SpiritFamilyOverview, {
                origin: 'lobby',
            } satisfies SpiritFamilyOverviewOpenPayload);
        }, 0);
    }

    /** 「虎符圖鑑」按鈕 / 入口 */
    public onClickEliteTroopCodex() {
        void this._openEliteTroopCodex();
    }

    /** 「進入戰鬥」按鈕 */
    /** 最小 smoke route：走既有武將列表 callback 鏈，驗證 General Detail 指定 tab。 */
    public async onClickGeneralDetailOverviewSmoke(previewVariant = '') {
        await this._openGeneralDetailSmoke('Overview', previewVariant);
    }

    public async onClickGeneralDetailStatsSmoke(previewVariant = '') {
        await this._openGeneralDetailSmoke('Stats', previewVariant);
    }

    public async onClickGeneralDetailSkillsSmoke(previewVariant = '') {
        await this._openGeneralDetailSmoke('Skills', previewVariant);
    }

    public async onClickGeneralDetailBloodlineSmoke(previewVariant = '') {
        await this._openGeneralDetailSmoke('Bloodline', previewVariant);
    }

    public async onClickGeneralDetailBasicsSmoke(previewVariant = '') {
        await this._openGeneralDetailSmoke('Basics', previewVariant);
    }

    public async onClickGeneralDetailAptitudeSmoke(previewVariant = '') {
        await this._openGeneralDetailSmoke('Aptitude', previewVariant);
    }

    /** 供 LoadingScene / headless preview 使用的虎符圖鑑 smoke route。 */
    public async onClickEliteTroopCodexSmoke(previewVariant = ''): Promise<void> {
        await this._openEliteTroopCodex(this._resolveEliteTroopCodexSmokeIndex(previewVariant));
    }

    private async _openEliteTroopCodex(selectedIndex?: number): Promise<void> {
        const payload = typeof selectedIndex === 'number'
            ? { selectedIndex }
            : undefined;
        await services().ui.open(UIID.EliteTroopCodex, payload);
    }

    private _resolveEliteTroopCodexSmokeIndex(previewVariant: string): number | undefined {
        const trimmed = previewVariant.trim();
        if (!trimmed) {
            return undefined;
        }

        if (/^\d+$/.test(trimmed)) {
            const selectedIndex = Math.max(0, parseInt(trimmed, 10) - 1);
            return selectedIndex;
        }

        return undefined;
    }

    private _buildMissionDetailGeneralOptions(): MissionGeneralOption[] {
        // 只列玩家名冊中可派遣的武將（PROG-2-2112，大廳系統 §E-9）；不再列整本圖鑑（約 240 位）
        return buildMissionGeneralOptions(
            services().session.getDeployableGenerals(),
            (config) => this._isMissionDetailVolunteerGeneral(config),
        );
    }

    private _resolveMissionDetailSmokeGeneral(
        previewVariant: string,
        options: MissionGeneralOption[],
        payload?: LobbyMissionDetailDialogOpenPayload,
    ): MissionGeneralOption | null {
        const requestedId = payload?.selectedGeneralId?.trim() ?? '';
        const requestedLabel = payload?.selectedGeneralLabel?.trim() ?? '';
        const matchedById = requestedId ? options.find((item) => item.id === requestedId) ?? null : null;
        const matchedByLabel = requestedLabel ? options.find((item) => item.label === requestedLabel) ?? null : null;
        const matchedByVariant = this._matchMissionDetailGeneralByVariant(previewVariant, options);

        return matchedById
            ?? matchedByLabel
            ?? matchedByVariant
            ?? options[0]
            ?? null;
    }

    private _matchMissionDetailGeneralByVariant(
        previewVariant: string,
        options: MissionGeneralOption[],
    ): MissionGeneralOption | null {
        const requested = previewVariant.trim().toLowerCase();
        if (!requested) {
            return null;
        }

        const normalized = requested.replace(/[\s_-]/g, '');
        const preferredTokens: string[] = [];

        if (requested === 'guan-yu' || normalized === 'guanyu' || requested === 'smoke-guan-yu' || requested === '關羽') {
            preferredTokens.push('guan-yu', 'guanyu', '關羽');
        } else if (requested === 'zhao-yun' || normalized === 'zhaoyun') {
            preferredTokens.push('zhao-yun', 'zhaoyun', '趙雲');
        } else if (requested === 'zhang-fei' || normalized === 'zhangfei') {
            preferredTokens.push('zhang-fei', 'zhangfei', '張飛');
        } else if (requested !== 'default' && requested !== 'military' && requested !== 'domestic' && requested !== 'partial' && requested !== 'revealed' && requested !== 'full' && requested !== '50' && requested !== '50%' && requested !== '100' && requested !== '100%') {
            preferredTokens.push(requested, normalized);
        }

        if (preferredTokens.length === 0) {
            return null;
        }

        return options.find((option) => {
            const optionText = `${option.id} ${option.label}`.toLowerCase();
            return preferredTokens.some((token) => token && optionText.includes(token.toLowerCase()));
        }) ?? null;
    }

    private _isMissionDetailVolunteerGeneral(config: GeneralConfig): boolean {
        const text = [config.id, config.name, ...(config.alias ?? [])].join(' ').toLowerCase();
        return text.includes('guan-yu') || text.includes('guanyu') || text.includes('關羽');
    }

    private async _openGeneralDetailSmoke(defaultTab: GeneralDetailDefaultTab, previewVariant = '') {
        if (!this._detailPanel) {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] GeneralDetailOverview smoke 失敗：detail panel 未就緒');
            return;
        }
        if (this._generals.length === 0) {
            UCUFLogger.warn(LogCategory.DATA, '[LobbyScene] GeneralDetailOverview smoke 失敗：尚未載入武將資料');
            return;
        }

        const smokeGeneral = this._resolveGeneralDetailSmokeGeneral(previewVariant);
        if (!smokeGeneral) {
            UCUFLogger.warn(LogCategory.DATA, `[LobbyScene] GeneralDetailOverview smoke 失敗：找不到對應武將 variant=${previewVariant || '(default)'}`);
            return;
        }

        await this._openGeneralDetailLegacy({
            ...smokeGeneral,
            profilePresentation: {
                ...smokeGeneral.profilePresentation,
                defaultTab,
            },
        });

        await this._detailPanel.switchTab(this._resolveGeneralDetailRuntimeTab(defaultTab));
    }

    private _resolveGeneralDetailRuntimeTab(defaultTab: GeneralDetailDefaultTab): GeneralDetailRuntimeTab {
        switch (defaultTab) {
        case 'Overview':
        case 'Stats':
        case 'Bloodline':
        case 'Aptitude':
            return defaultTab;
        case 'Basics':
            return 'Equip';
        case 'Skills':
            return 'Tactics';
        case 'Extended':
            return 'Aptitude';
        default:
            return 'Overview';
        }
    }

    private _resolveGeneralDetailSmokeGeneral(previewVariant: string): GeneralConfig | null {
        const requested = previewVariant.trim().toLowerCase();
        let preferredId: string | null = null;

        if (requested === 'zhen-ji' || requested === 'zhenji' || requested === 'smoke-zhen-ji') {
            preferredId = 'zhen-ji';
        } else if (requested === 'zhao-yun' || requested === 'zhaoyun') {
            preferredId = 'zhao-yun';
        } else if (requested === 'zhang-fei' || requested === 'zhangfei' || requested === 'smoke-zhang-fei') {
            preferredId = 'zhang-fei';
        } else if (requested && requested !== 'default' && requested !== 'zhang-fei' && requested !== 'zhangfei' && requested !== 'smoke-zhang-fei') {
            preferredId = requested;
        }

        return (preferredId ? this._generals.find((item) => item.id === preferredId) : null)
            ?? this._generals[0]
            ?? null;
    }

    private _resolveCharacterDs3SmokeGeneral(previewVariant: string): GeneralConfig | null {
        const requested = previewVariant.trim().toLowerCase();
        if (requested && requested !== 'default' && requested !== 'ds3' && requested !== 'zhang-fei' && requested !== 'zhangfei' && requested !== 'smoke-zhang-fei') {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[LobbyScene] CharacterDs3 smoke route currently renders the DS3 Zhang Fei capture target only; fallback to zhang-fei', {
                previewVariant,
            });
        }

        return this._resolveGeneralDetailSmokeGeneral('zhang-fei');
    }

    public onClickEnterBattle() {
        this._chooseSortieMode();
    }

    public onClickFloodBattle() {
        void this._enterBattle(BattleTactic.FloodAttack);
    }

    /** 開戰：攻城戰先扣主將的攻城壽命（存檔後才切場景），其餘直接切場景 */
    private async _enterBattle(battleTactic?: BattleTactic): Promise<void> {
        await tapGuard.runExclusive(() => this._startBattle(battleTactic));
    }

    private async _startBattle(battleTactic?: BattleTactic): Promise<void> {
        if (await this._yieldToUnfinishedBattle()) return;
        if (this._yearEndPrep) {
            await this._launchYearEndDefense(this._yearEndPrep);
            return;
        }
        const quick = this._quickOffer;
        this._quickOffer = null;
        if (this._blockReworkSortie(this._currentEncounter())) return;
        await this._ensureWeatherSeasonTable();
        if (!(await this._askScoutBeforeSortie(quick))) return;
        const popup = this._quickSortiePopup;
        if (quick && this._scoutPanel.choseQuick && popup?.host) {
            this._bringNodeToFront(popup.host.node);
            await popup.runQuick(quick);
            return;
        }
        const params = this._buildBattleEntryParams(battleTactic ?? await this._resolveSceneGambit());
        const siege = lifespanCommandForBattleKind(this._currentEncounter()?.battleKind);
        if (siege && params.playerGeneralId) {
            await services().session.spendSiegeLifespan(params.playerGeneralId);
        }
        void this._sortieHint?.complete();
        services().scene.switchScene(SceneName.Battle, params);
    }

    /** 新流程存檔這一關沒有人能出戰：回帶隊者 id；能打或其他存檔回 null */
    private _reworkBarredLead(encounter: EncounterConfig | undefined): string | null {
        const session = services().session;
        session.setStoryStage(encounter);
        if (!session.isReworkSave()) return null;
        const leadId = session.resolveLeadGeneralId(encounter?.playerGeneralId ?? '');
        return session.isReworkSortieBarred(leadId) ? leadId : null;
    }

    /** 第一年新流程：這一關沒有人能出戰就不開打，提示原因並回 true；其他存檔一律 false */
    private _blockReworkSortie(encounter: EncounterConfig | undefined): boolean {
        const session = services().session;
        const leadId = this._reworkBarredLead(encounter);
        if (leadId === null) return false;
        const reasons = session.checkSortieDeployable(leadId).reasons;
        const message = reasons.includes('underage')
            ? services().i18n.tr('sortie.block.underage', '未滿 {0} 歲', String(SORTIE_MIN_AGE))
            : reasons.includes('not-graduated')
                ? services().i18n.tr('sortie.block.needsAcademy', '學府未結業')
                : services().i18n.tr('sortie.firstYear.noOne', '目前沒有人能出戰');
        services().event.emit('SHOW_TOAST', { message, duration: 3 });
        return true;
    }

    /** 第一年新流程：按出征時帶隊者出不了征（判斷同 _blockReworkSortie）→ 只說一句話、不進編制；未滿歲數照舊說明 */
    private _blockFirstYearSortieEntry(encounter: EncounterConfig | undefined): boolean {
        // 只有第一年春、夏（尚未開放出征）才說「秋天才來鬧事」；其他時候交給 _blockReworkSortie 講真正原因
        const { currentYear, currentSeason } = services().session.gameTime;
        if (currentYear !== 1 || currentSeason >= 3 || openingStoryFlagged()) return this._blockReworkSortie(encounter);
        const leadId = this._reworkBarredLead(encounter);
        if (leadId === null) return false;
        const underage = services().session.checkSortieDeployable(leadId).reasons.includes('underage');
        const message = underage
            ? services().i18n.tr('sortie.block.underage', '未滿 {0} 歲', String(SORTIE_MIN_AGE))
            : services().i18n.tr('sortie.firstYear.notYet', '秋天黃巾才會來鬧事，先在城裡安頓下來吧。');
        services().event.emit('SHOW_TOAST', { message, duration: 3 });
        return true;
    }

    /**
     * 大廳目前的開戰關卡（連環破，PROG-2-0215）：取主鏈上第一個已解鎖且未通關的關卡；
     * 全部通關或沒有可用關卡時回到清單第一關。獨立關卡（沒有 chainId）永遠視為已解鎖。
     */
    private _currentEncounter(): EncounterConfig | undefined {
        if (this._yearEndPrep) {
            services().session.setStoryStage(this._yearEndPrep);
            return this._yearEndPrep;
        }
        const cleared = new Set(services().session.clearedStageIds);
        const season = services().session.gameTime.currentSeason;
        // 一年六關按季開放（PROG-2-9421）：連環破前置與季節都要過；本季都打完時照舊回到清單第一關（可重打）
        // 第一年新流程：黃巾關打贏前，秋季起只回這一關
        const session = services().session;
        const stages = firstYearCurrentStages(this._encounters, session.isReworkSave(), session.gameTime.currentYear, season, cleared);
        const pending = stages.find((e) => !cleared.has(e.id)
            && isStageUnlocked(e.id, stages, cleared)
            && isStageSeasonOpen(this._stageSeasonSchedule, e.id, season));
        const current = pending ?? this._rematchEncounter(cleared) ?? stages[0];
        services().session.setStoryStage(current);
        return current;
    }

    /** 本季的舊地新戰；不該出現時回傳 undefined */
    private _rematchEncounter(cleared: ReadonlySet<string>): EncounterConfig | undefined {
        if (!this._rematchConfig) return undefined;
        const session = services().session;
        const time = session.gameTime;
        const id = rematchIdFor({
            config: this._rematchConfig,
            year: time.currentYear,
            season: time.currentSeason,
            totalSeasons: time.totalSeasonsElapsed,
            cleared,
            unavailable: new Set([...session.roster.flatMap((g) => [g.id, g.templateId ?? g.id]), ...session.heldPrisonerIds()]),
        });
        if (!id) return undefined;
        const base = this._encounters.find((e) => e.id === rematchBaseId(id));
        if (!base) return undefined;
        const translated = services().i18n.t('stage.rematch.name', base.name);
        const name = translated === 'stage.rematch.name' ? undefined : translated;
        return buildRematchEncounter(id, this._encounters, this._rematchConfig, name) ?? undefined;
    }

    /** 下一關被季節鎖住時的提示（PROG-2-9421）；沒有被季節鎖住的下一關時回傳 null */
    private _seasonLockedNextHint(): string | null {
        const schedule = this._stageSeasonSchedule;
        if (!schedule) return null;
        const cleared = new Set(services().session.clearedStageIds);
        const season = services().session.gameTime.currentSeason;
        const stages = firstYearCurrentStages(this._encounters, services().session.isReworkSave(), services().session.gameTime.currentYear, season, cleared);
        const next = stages.find((e) => !cleared.has(e.id) && isStageUnlocked(e.id, stages, cleared));
        if (!next || isStageSeasonOpen(schedule, next.id, season)) return null;
        return seasonLockedHint(next.name, stageOpenSeason(schedule, next.id) ?? 5);
    }

    /** 軍事任務帶來的場景戰法（SCN-04）：教學戰不判定；只有發動成功才回傳戰法 */
    private async _resolveSceneGambit(): Promise<BattleTactic | undefined> {
        const session = services().session;
        const encounter = this._currentEncounter();
        if (!encounter || isTutorialBattle(session.clearedStageIds)) return undefined;
        const pending = session.pendingSceneGambit;
        // 本關不發動任務戰法（博望坡）：不判定、不用掉，只告訴玩家原因
        if (encounter.holdSceneGambit) {
            if (pending && !pending.disarmed) await this._noticeGambitHeld(pending.tactic);
            return undefined;
        }
        const terrain = encounter.battleTactic;
        const leadId = session.resolveLeadGeneralId(encounter.playerGeneralId);
        // 條件確定不足就不問（反正發動不了）；選保留地利：本場不判定，任務戰法留到下一場
        if (pending && terrain && gambitReplacesTerrain(terrain, pending) && !session.sceneGambitBlocked(leadId)
            && !(await this._askGambitReplacesTerrain(terrain, pending.tactic))) return undefined;
        const outcome = await session.resolvePendingSceneGambit(leadId);
        if (!outcome) return undefined;
        services().event.emit('SHOW_TOAST', { message: sceneGambitNotice(outcome), duration: 3 });
        return outcome.kind === 'triggered' ? outcome.tactic : undefined;
    }

    private _noticeGambitHeld(tactic: BattleTactic): Promise<void> {
        const texts = gambitHeldTexts((key) => services().i18n.t(key), tactic);
        return new Promise((resolve) => {
            showConfirmModal(this.node, {
                touch: true,
                key: 'lobby.gambit-held',
                title: texts.title,
                body: texts.body,
                buttons: [{ label: texts.ok, primary: true, onClick: () => resolve() }],
            });
        });
    }

    /** 任務戰法會取代本關地利時先問；true＝照帶 */
    private _askGambitReplacesTerrain(terrain: BattleTactic, tactic: BattleTactic): Promise<boolean> {
        const texts = gambitReplaceTexts((key) => services().i18n.t(key), terrain, tactic);
        return new Promise((resolve) => {
            showConfirmModal(this.node, {
                touch: true,
                key: 'lobby.gambit-replaces-terrain',
                title: texts.title,
                body: texts.body,
                buttons: [
                    { label: texts.use, onClick: () => resolve(true) },
                    { label: texts.keep, primary: true, onClick: () => resolve(false) },
                ],
            });
        });
    }

    private _buildBattleEntryParams(battleTactic?: BattleTactic, encounter: EncounterConfig | undefined = this._currentEncounter()): IBattleEntryParams {
        // 出戰特許跟著實際開打的這一關走（BOSS、守城帶入自己的關，不沿用大廳目前關卡）
        services().session.setStoryStage(encounter);
        if (!encounter) {
            return {
                ...DEFAULT_BATTLE_ENTRY_PARAMS,
                // 新流程不用預設參數裡寫死的主將
                ...(services().session.isReworkSave() ? { playerGeneralId: services().session.resolveLeadGeneralId('') } : {}),
                entrySource: 'lobby',
                selectedCardIds: services().session.deck,
                battleTactic: battleTactic ?? DEFAULT_BATTLE_ENTRY_PARAMS.battleTactic,
            };
        }

        // 出征編制「邀請」答應的盟軍：開戰時才 commit 冷卻並帶進戰場（教學戰不帶，一場只一位）
        const tutorialBattle = isTutorialBattle(services().session.clearedStageIds);
        // 第一年黃巾關保護不帶盟軍：不取用，邀請留到下一場
        const ally = tutorialBattle || firstYearStageProtection(encounter, services().session.isReworkSave())
            ? null : services().session.takePendingAlly();
        return {
            ...(ally ? { allyAid: { generalName: ally.generalName, nationName: ally.nationName, troop: ally.troop, ref: ally.ref } } : {}),
            entrySource: 'lobby',
            encounterId: encounter.id,
            playerGeneralId: services().session.resolveLeadGeneralId(encounter.playerGeneralId),
            enemyGeneralId: encounter.enemyGeneralId,
            playerEquipment: [...(encounter.playerEquipment ?? [])],
            enemyEquipment: [...(encounter.enemyEquipment ?? [])],
            selectedCardIds: services().session.deck,
            weather: this._resolveEncounterWeather(encounter),
            battleTactic: battleTactic ?? encounter.battleTactic ?? DEFAULT_BATTLE_ENTRY_PARAMS.battleTactic,
            backgroundId: battleTactic === BattleTactic.FloodAttack ? undefined : encounter.backgroundId,
            campaignStageId: services().session.resolveCampaignStage(encounter.campaignStage).id,
            tutorial: isTutorialBattle(services().session.clearedStageIds),
            teachingSpirit: isTutorialBattle(services().session.clearedStageIds) ? provisionalTeachingSpirit() : null,
        };
    }
}
