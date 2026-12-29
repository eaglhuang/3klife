// @spec-source → 武將生活系統 QLIFE-01／QSOC-01 第 4 章；工作包 WP1～WP5；PROG-2-10214
/**
 * LifeProtoScene — 生活層第一個「看得到」的原型（佔位市井大街）
 *
 * 把 WP1～WP5 底層接成畫面：
 *  - WP3 作息引擎（core/life）：10 位假武將每個時段挑市井大街的場景，換時段、換季重挑；
 *  - WP1 Q 動畫管理器：走路（walk／run）、待機（idle）、睡覺（sit），單一 update 迴圈；
 *  - WP2 頭上生活符號：依當下活動（睡、練武、喝酒、讀書、喝茶、發呆）＋同場景兩人聊天符號；
 *  - WP5 日夜四季調色：底圖、建築依時段與季節乘色，光源／星空／積雪疊層走 OverlayLifecycle；
 *  - WP4 場景切換面板：地圖、最近、收藏、找人四分頁，左下地圖鈕、右上時段徽章。
 * 底圖全是純色方塊（Codex 大圖還沒交）。節點全部重用：Q 頭走物件池、符號走子精靈池、列表列走列池。
 * 除錯：左上兩顆按鈕切時段、切季節；右上下方一行統計（Q 頭數、符號數）。
 */
import { attachMountCards } from '../../general-detail/MountCards';
import { featureIntroLabel, featureIntroOpened } from '../../shared/FeatureIntroUi';
import { confirmSeasonGift } from './LifeGiftSeasonConfirm';
import { isRingBlocked } from '../LifeRingGate';
import { BREWLESS_SKILL_NAME, isAdultId, isBrewBarred, isLineBlockedFor } from '../../../core/systems/AdultGate';
import { isFirstYearLineSkipActive } from '../../../core/systems/FirstYearLineSkip';
import { firstYearOnlyMeetLineText, meetLookupFrom } from '../../../core/dialogue/FirstYearMeetLines';
import { bindUiBackRequested } from '../../core/LobbyGlobalEventBridge';
import { _decorator, Color, Component, EventTouch, Graphics, JsonAsset, Label, Mask, Node, resources, Sprite, SpriteFrame, sys, Texture2D, Tween, UIOpacity, UITransform, Vec3, view, Widget } from 'cc';
import { LifeFirstVisitHintView } from './LifeFirstVisitHintView';
import { LifeTeahouseOpeningView } from './LifeTeahouseOpeningView';
import { LifeFirstGuideView } from './LifeFirstGuideView';
import { streetFirstVisitBlocksGuide } from '../LifeFirstGuide';
import { HOWTO_CARD_NODE, closeOpenHowToCards } from './LifeHowToCard';
import { LifeTreasuryBar } from './LifeTreasuryBar';
import { LifeStreetTopBar } from './LifeStreetTopBar';
import { rotateStreetPages, streetHoldsRotation } from '../StreetPanelsRotate';
import { markSelfRedrawing } from '../../core/SelfRedrawingScreens';
import { applyPracticeSpotIcon } from './PracticeSpotIcon';
import { LifeMarriagePage } from './LifeMarriagePage';
import { banquetLines } from '../../../core/dialogue/AntigravityLines';
import { BondingSuccessService } from '../../../core/systems/BondingSuccessService';
import { bondingRuntimeFor, courtshipStatus, proposalChance } from '../../../core/life/LifeMarriage';
import { oathMatchmakerBonus } from '../../../core/systems/MarriageOathMatchmaker';
import bondingConfig from '../../../../resources/data/master/bonding-config.json';
import {
    clampPan, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, PAN_TAP_SLOP, PORTRAIT_STREET_ART, portraitStreetWidth, storyCameraX, shopsOffRight, squeezeToWalkBand,
} from '../LifeStreetPortrait';
import { openLifeRingGiftBar } from './LifeRingGiftBar';
import { wineGiftRefusalText } from './LifeGiftWindow';
import { pickGiftPracticeSkill } from '../StreetGiftPractice';
import { findSkillPlay } from '../../../core/life/skillplay/SkillPlayRegistry';
import lifeSkillWorksJson from '../../../../resources/data/life-skill-works.json';
import bodyScaleJson from '../../../../resources/data/life-chibi-body-scale.json';
import { chibiBodyFit, type ChibiBodyFile } from '../LifeChibiBodyScale';
import { LifeStreetEncounter } from './LifeStreetEncounter';
import { encounterTimeOfDay } from '../../../core/life/StreetEncounterPlay';
import { homeCityId, homeCityName } from '../../../core/world/CityStartOwners';
import { sceneArtPath } from '../../../core/life/LifeSceneArt';
import { greetMoodKeyOf, greetMoodOf, greetStoryFlagsOf, pickGreetText, usableGreetText } from '../../../core/life/LifeGreetLine';
import { bondSpouseSuccessLine } from '../../../core/life/BondSpouseEnrollHint';
import type { GreetMood } from '../../../core/life/LifeGreetLine';
import { PROTAGONIST_PRACTICE_ID } from '../../../core/life/LifeSkills';
import { applyStreetEventOutcome } from '../LifeStreetEventApply';
import type { StreetEventApplyResult } from '../LifeStreetEventApply';
import { realGeneralKeyOf, workDisplayName } from '../../../core/life/LifeWorks';
import streetJson from '../../../../resources/data/life-proto-street.json';
import shopNamesJson from '../../../../resources/data/life-shop-names.json';
import { parseShopNames, shopTitleOf } from '../LifeShopNameModel';
import { layoutLordChoice } from '../LifeLordStepIn';
import buildingSignsJson from '../../../../resources/data/life-building-signs.json';
import duoLinesJson from '../../../../resources/data/life-duo-lines.json';
import { planShopScene, type ShopScenePerson } from '../LifeShopScene';
import { LifeVenueCardHost } from './LifeVenueCardHost';
import { LIFE_SHOP_SCENE_ZH } from './LifeShopSceneZh';
import type { DuoLine } from '../LifeDuoLines';
import { BuildingSignsPanel } from './BuildingSignsPanel';
import { moveAbove } from '../../core/SiblingOrder';
import { listenCountsAfter, listenToast, practiceExpHint } from './LifePracticeHint';
import type { BuildingSignConfig } from '../BuildingSignModel';
import symbolJson from '../../../../resources/data/q-symbol-groups.json';
import clipsJson from '../../../../resources/data/q-motion-clips.json';
import budgetJson from '../../../../resources/data/q-anim-budget.json';
import lightingJson from '../../../../resources/data/life-lighting.json';
import profileJson from '../../../../resources/data/life-profile.json';
import factorsJson from '../../../../resources/data/life-factors.json';
import scenesJson from '../../../../resources/data/life-scenes.json';
import rosterJson from '../../../../resources/data/life-roster.json';
import { LIFE_GENERAL_PREFS } from '../../../core/life/GeneralPrefsLoader';
import generalsJson from '../../../../resources/data/generals.json';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { QAnimManager } from '../../../shared/presentation/anim/QAnimManager';
import { INVALID_HANDLE } from '../../../shared/presentation/anim/types';
import type { ActorHandle, QAnimBudget, QClipLibrary } from '../../../shared/presentation/anim/types';
import { createQHeadPool } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { loadWalkSheetTexture, releaseWalkSheetTextures } from '../../../shared/presentation/anim/cocos/WalkSheetView';
import { findWalkSheet, type WalkSheetConfig, type WalkSheetManifest } from '../../../shared/presentation/anim/WalkSheetModel';
import walkSheetsJson from '../../../../resources/data/life-walk-sheets.json';
import { LifeWalkSheetFigure } from './LifeWalkSheetFigure';
import { bigHeadSize, bigHeadTagPx, STREET_TAP_CSS, lifeStreetStyle, longStreetFeetBand, longStreetWorldWidth } from '../LifeStreetStyle';
import { bigHeadPathOf, LifeStreetBigHead } from './LifeStreetBigHead';
import { LifeStreetLongArt } from './LifeStreetLongArt';
import { camMaxY, clampCamY, entryCamY, screenToWorldPoint, screenToWorldRect, streetCamZoom } from '../LifeStreetCamera';
import type { QHeadView } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { parseSymbolData } from '../../../shared/presentation/symbol/QSymbolData';
import { QSymbolView } from '../../../shared/presentation/symbol/QSymbolView';
import { parseLightingTable } from '../../../shared/presentation/lighting/LightingTable';
import type { LightingSeason } from '../../../shared/presentation/lighting/LightingTable';
import { OverlayLifecycle } from '../../../shared/presentation/lighting/OverlayLifecycle';
import type { IOverlayLoader } from '../../../shared/presentation/lighting/OverlayLifecycle';
import { SceneLightingController } from '../../../shared/presentation/lighting/SceneLightingController';
import type { ILightingTintTarget } from '../../../shared/presentation/lighting/SceneLightingController';
import { OpacityLightTarget } from '../../../shared/presentation/lighting/SpriteTintTarget';
import { defaultStatesFromRoster } from '../../../core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../../../core/life/LifeScheduleProvider';
import type { ScheduleProvider } from '../../../core/life/LifeScheduleProvider';
import { services } from '../../../core/managers/ServiceLoader';
import { sendHallBleed, streetBleedState } from '../../core/HallBleed';
import { peekOrientation } from '../../core/OrientationManager';
import { STREET_PAIR_MENU_EVENT, buildPairMenuPayload } from '../StreetPairMenuEvents';
import { LifeStreetSocialHost } from './LifeStreetSocialHost';
import { LifeStoryHost } from './LifeStoryHost';
import { theaterRelationFromAffinity } from '../../../core/life/LifeTheater';
import type { StoryHostActor } from './LifeStoryHost';
import type { LifeHappeningWeight } from '../../../core/life/LifeHappening';
import { actualPastScenes, whereaboutsOf } from '../../../core/life/LifeWhereabouts';
import { LifePurse } from '../../../core/life/work/LifePurse';
import { LifeWorkDesk, workHappening } from '../../../core/life/work/LifeWorkDesk';
import { GUILD_VENUE_ID, guildErrandSilver } from '../../../core/life/work/GuildErrand';
import { FirstYearPancakeEntry } from '../FirstYearPancakeEntry';
import type { LifeWorkOutcome, LifeWorkRequest } from '../../../core/life/work/LifeWorkDesk';
import { workActSteps } from '../../../core/life/work/LifeWork';
import type { LifeWorkResult, LifeWorker } from '../../../core/life/work/LifeWork';
import { ownedLivingGenerals } from '../../core/OwnedRosterSource';
import { LifeWorkActView } from './LifeWorkActView';
import { LIFE_WORK_ENTER_ZH, workZhOf } from './LifeWorkZh';
import { LIFE_STORY_LINES_ZH } from './LifeStoryLinesZh';
import { LIFE_WHY_FALLBACK_ZH } from './LifeWhyFallbackZh';
import { seasonKeyOf } from '../../../core/life/LifeSkillPracticeQuota';
import { isWorkVenue, workBlockKey, workButtonRel, workButtonText, workUsesMiniGame, workEnterText, playButtonKey, workRewardExtra } from '../LifeWorkButtonPlan';
import { openWorkMiniGame } from '../work/WorkMiniGame';
import { isSocialBlocked, orderCityPeople } from '../LifeStreetSocialModel';
import { buildLineBubblePayload, emitLineBubble, hasLineBubbleListener, shouldDrawFallbackBubble, STREET_REACTION_SFX } from '../StreetBubbleEvents';
import { ACTOR_CHAT_LINE_COUNT } from '../LifeActorHead';
import { bubbleLocalCenter } from './LifeBubbleSpace';
import { placeCornerBadge, shopScreenWidth, streetFixedRects } from '../LifeBubblePlace';

/** 鐵匠鋪（mkt_smithy）在長街地圖的寬（life-market-map.json） */
const SMITHY_SHOP_MAP_W = 144;
import { LIFE_HEAD_BUBBLE_SEC, anyLifeBubbleShown, cancelLifeBubbleWaiters, hasLifeBubble, keepBubblesInView, removeLifeBubbles, removeLifeHeadBubble, setBubbleView, showLifeHeadBubble, whenLifeBubblesClear } from './LifeHeadBubble';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import type { WalletBalanceResult } from '../../../shared/api/ApiCommands';
import type { EncounterSilverPort } from '../../../core/life/LifeEncounterSettlement';
import { pickFirstMeetGeneral } from '../../../core/dialogue/FirstMeet';
import { loadRecruitLine } from '../../../core/dialogue/RecruitLineSpeech';
import { absoluteLifeSeason, dayOfSeq, seasonOfQuarter, slotOfSeq, SLOTS_PER_DAY } from '../../../core/life/LifeClock';
import type { LifeData, LifeGeneralState, LifeSnapshot } from '../../../core/life/types';
import { actorChatKey, pickHeadWithParents, type HeadPick } from '../LifeActorHead';
import { isFemaleGender } from '../../../core/systems/GeneralArtPaths';
import { paintCityEmote } from './LifeCityEmoteArt';
import { loadReduceMotionPref } from '../../../core/systems/BattleSettingsView';
import miniJson from '../../../../resources/data/life-mini-interactions.json';
import { itemsAt, miniBeats, pickMini, type MiniFile, type MiniPick, MINI_WEATHER_GAP_SEC, MINI_HABIT_GAP_SEC, dueHabit, habitsOf, pickTimedMini, pickWorkMini, timedItemsAt, type HabitSkip, weatherPoolOf } from '../LifeMiniModel';
import { demureOps, MINI_PASSERBY_GAP_SEC, passerbyItemsAt, periodOfSlot, pickPasserbySkit, traitOf, type MiniPasserbyItem } from '../LifeMiniModel';
import { LifeMiniPlayer, type MiniPanelHost, type MiniStageActor } from './LifeMiniPlayer';
import { LifeDuo100Player } from './LifeDuo100Player';
import { setMaterialScope } from '../../core/MaterialPlateLogic';
import { mountUiButton, type UiButtonHandle } from '../../kit/UiButton';
import { currentScreenCssScale } from '../../core/ReadableText';
import type { UiButtonId, UiButtonView } from '../../kit/UiKitTypes';
import { uiNode } from '../../kit/UiKitNodes';
import { LifeChatter, pickPairLines, sceneLineText, unwrapPairFile, type ChatterLine, type LifeChatterHost } from '../../../core/life/LifeChatter';
import { PairDialogueService } from '../../../core/dialogue/PairDialogueService';
import { LifeChatVoice } from '../../../core/life/LifeChatLine';
import affinityStagesJson from '../../../../resources/data/affinity-line-stages.json';
import type { AffinityStageTable } from '../../../core/dialogue/AffinityLineService';
import { createResourcesLifeSkillLineLoader } from '../../../core/dialogue/LifeSkillLineLoader';
import duo100Json from '../../../../resources/data/life-duo100.json';
import streetActsJson from '../../../../resources/data/street-acts.json';
import { duo100PersonOf, duo100QuotaAllows, duo100QuotaUse, pickDuo100, type Duo100Item, type Duo100Person, type Duo100Quota } from '../../../core/life/LifeDuo100';
import { lifePairKey } from '../../../core/life/LifeStorySave';
import { duo100Facts, duo100Script } from '../LifeDuo100Stage';
import { compileActs, type ActData } from '../LifeStreetAct';
import { personalityFrom } from '../LifeStoryFlow';
import { relationKindOf } from '../StreetPairMenuModel';
import { REST_POSE } from '../LifeMiniModel';
import type { CityEmote } from '../LifeCityQHeadModel';
import { HABIT_BOUGHT_SEC, HABIT_BROWSE_SEC, HABIT_REST_SEC, cancelHabit, createHabitState, tickHabit } from '../LifeStreetHabits';
import type { HabitEvent } from '../LifeStreetHabits';
import { pickFigureAt, spreadStreetPeople, STREET_FIGURE_FRAC, STAGE_GAP_BODY, STREET_PASSERBY_READY, streetFigureHeight } from '../LifeStreetFigure';
import { landscapeHeadBand, spreadLandscapeFigures, spreadLandscapeHeads, spreadPortraitHeads, PORTRAIT_HEAD_GAP_REL } from '../LifeStreetSpread';
import { MaterialPlate } from '../../components/MaterialPlate';
import { CHAT_BYE_SEC, createMotionState, fillViewTargets, planStrolls, portraitHeadField, settleStopped, streetMotionField, tickChat } from '../LifeStreetMotion';
import { shouldAvoidEachOther } from '../../../core/life/LifeQuarrelAvoid';
import type { ChatEvent, MotionField, MotionPerson } from '../LifeStreetMotion';
import { LifeDailyActsRunner } from '../LifeDailyActsRunner';
import { DAILY_ACT_THOUGHTS } from '../LifeDailyActs';
import { playRingAct, type RingActHandle } from './LifeRingAct';
import { openRingReply } from './LifeRingReply';
import type { ResourceScope } from '../../../core/systems/ResourceScope';
import { openLifeRingMenu, type LifeRingMenu, type RingFigure } from './LifeRingMenu';
import { createLocalRingDialogue, RING_ZH, type RingDialogue } from './LifeRingData';
import { swornEntryState, swornEntryVisible, swornRiteLines, swornRosterRows } from '../LifeSwornModel';
import { uiConfirm, type UiPopupHandle } from '../../kit/UiPopup';
import { SWORN_ZH } from './LifeSwornZh';
import { RING_MAX, ringZoomedHeads, type RingActionId, ringFixedRects } from '../LifeRingMenuModel';
import { LifeDailyActIcons } from './LifeDailyActIcons';
import { LifeStreetActPlayer, type StreetActHost } from './LifeStreetActPlayer';
import { ACT_FIRST_WAIT_SEC, ACT_GAP_MAX_SEC, ACT_GAP_MIN_SEC, ACT_QA_GAP_SEC, actQaOf, pickActPair, pickActScript } from '../LifeStreetActTrigger';
import { canLeaveStreet, streetFillIds, STREET_FILL_LANDSCAPE_TARGET, STREET_FILL_PORTRAIT_TARGET } from '../StreetVisitorPool';
import { LifeVenueRosterRailView } from './LifeVenueRosterRailView';
import { SceneRegistry } from '../SceneRegistry';
import { SceneSwitchService } from '../SceneSwitchService';
import type { SceneSwitchResult } from '../SceneSwitchService';
import { FindPersonResolver, backKeyOf } from '../FindPersonResolver';
import { buildAwayFindRoster, buildFindRoster } from '../FindPersonFacts';
import { LifeFindButton } from './LifeFindButton';
import type { LifeFindButtonHandle } from './LifeFindButton';
import { theaterBadge } from './LifeTheaterBadge';
import { LIFE_WEEK_PAGE, LifeWeekEntry } from './LifeWeekEntry';
import { LIFE_WEEK_ZH_TEXT } from '../../coreux/LifeWeekView';
import { LifeWorkSendPage } from './LifeWorkSendPage';
import { DEFAULT_LIFE_CATALOG } from '../../../core/life/LifeSkillCatalog';
import { workJobOf } from '../../../core/life/work/LifeWork';
import { layoutBottomRow, layoutFindButton, unitOf, type Rect as FindRect } from '../LifeFindButtonLayout';
import { layoutMailEnvelope } from '../LifeMailEnvelopeLayout';
import { findLayerTarget, topPageToClose, venueCardLeftFor, venueEnvelopeClearOfBack, type VenueCardLayout } from '../LifeVenueCardLayout';
import { rosterRailLayout } from '../LifeVenueRosterRail';
import { MindRequestPanel } from '../../components/mind/MindRequestPanel';
import { LifeLettersPage } from './LifeLettersPage';
import { buildThreads, LifeChatReadMemory, LifeLetterReplies, replyToLetter, type LifeChatLines, type LifeChatSource } from '../LifeChatModel';
import { FIND_BUTTON_SHOW_PAGES, findButtonVisible, findPagesToClose, planVisit, visitSceneOf } from '../LifeFindButtonPages';
import { LIFE_WHEREABOUTS_ZH } from './LifeWhereaboutsZh';
import { LifeListingBoardPanel } from './LifeListingBoardPanel';
import type { FindPersonFacts } from '../FindPersonFacts';
import type { FindPersonEntry } from '../FindPersonResolver';
import { infoPanelLayout } from '../LifeLayoutMetrics';
import { SlotPacer, canSkipSlot, canWatchStory, placeSlotSkipButton, slotSkipBlockedRects, storySkipRect, cssUnit } from '../LifeSlotSkip';
import type { SlotSkipState } from '../LifeSlotSkip';
import { LifeSlotSkipView } from './LifeSlotSkipView';
import { resolveLifeUiLayout, ScenePanelController, sceneLobbyBackVisible } from '../ScenePanelController';
import { runLifeMarketSlot, runLifeSkillUpPraise } from '../LifeMarketRunner';
import {
    activityOf, cellOf, countByScene, createWalker, filterStreetData, isStationary, layoutStreet, nameTagRect,
    setWalkTarget, standPoint, stepWalker,
} from '../LifeStreetModel';
import type { Rect, StreetConfig, StreetLayout, WalkerState } from '../LifeStreetModel';
import { LifePanelView } from './LifePanelView';
import { LifeSkillPracticePanel } from './LifeSkillPracticePanel';
import { isPortrait, uiUnitH } from '../LifePortraitLayout';
import { GroceryShopPanel } from './GroceryShopPanel';
import { LifeStreetEventPanel } from './LifeStreetEventPanel';
import type { StreetEventStore } from './LifeStreetEventPanel';
import type { StreetEventOutcome } from '../LifeStreetEventModel';
import { WalletHud } from './WalletHud';
import { GroceryShopController } from '../../../core/economy/GroceryShopController';
import type { GroceryBuyFilter } from '../../../core/economy/GroceryShopModel';
import { worldWeatherDay } from '../../../core/systems/WorldWeather';
import { festivalToday, grocerySeasonOf } from '../../../core/economy/GroceryStock';
import { GroceryWalletPort, parseGroceryShopConfig, walletLines } from '../../../core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../../../core/economy/SeasonalPriceDrift';
import groceryShopJson from '../../../../resources/data/grocery-shop.json';
import seasonalPriceJson from '../../../../resources/data/seasonal-price-drift.provisional.json';
import { LifeWorksPanel } from './LifeWorksPanel';
import { LifeFindPage } from './LifeFindPage';
import { LifeCityPeopleList } from './LifeCityPeopleList';
import { LIFE_PROFILE_PAGE, LifeProfilePage, type LifeProfileData, type ProfileBondView } from './LifeProfilePage';
import { bestRelation, profileEventPublic, profileEvents, relationReasonKey, worstRelation, type ProfileRelation } from '../LifeProfilePageModel';
import { findSentence } from './LifeFindSentence';
import { LIFE_PROFILE_ZH } from './LifeProfileZh';
import { LifeCityMapPanel } from './LifeCityMapPanel';
import { PageNodePool } from '../../core/PageNodePool';
import { StreetWeather, mapWeatherEffects, mapWeatherRains, mountStreetWeather, pinToScreen } from './LifeMapWeather';
import type { MapWeatherState } from './LifeMapWeather';
import { FESTIVAL_ACTS, festivalDecor, lifeFestivalOf } from '../LifeFestival';
import type { LifeFestivalId } from '../LifeFestival';
import { LifeFestivalDecor } from './LifeFestivalDecor';
import { LifeFestivalGame } from './LifeFestivalGame';
import type { FestivalGameHost } from './LifeFestivalGame';
import type { AmbientKind } from '../../../core/systems/AmbientWeatherFx';
import { hallWeatherDateKey } from '../../../core/systems/HallWeather';
import { createRoutineScheduleProvider } from '../../../core/life/LifeRoutine';
import type { RoutineFacts, RoutineFile } from '../../../core/life/LifeRoutine';
import routinesJson from '../../../../resources/data/life-hero-routines.json';
import pilotRoutinesJson from '../../../../resources/data/life-hero-routines-40.json';
import pilotDaysJson from '../../../../resources/data/life-ordinary-days-30.json';
import pilotConfigJson from '../../../../resources/data/life-routine-pilot.json';
import { PILOT_HOME_SCENE, createPilotScheduleProvider, pilotCapacityOf, planGoHome, pilotDaily, pilotFallbackTexts, pilotHeroOf, pilotMeetSlot, pilotRoutinesOf, pilotStartDayOffset, type PilotData, type PilotPerson } from '../../../core/life/LifeRoutinePilot';
import { resolveProfile } from '../../../core/life/LifeFactors';
import scheduleJson from '../../../../resources/data/life-schedule-config.json';
import type { LayerPerson } from '../LifeLayerModel';
import { LifeShopGamePanel, shopGameOf } from './LifeShopGamePanel';
import type { ShopGameDef } from './LifeShopGamePanel';
import { LifeMarketSellPanel } from './LifeMarketSellPanel';
import { openLifeGranary } from './LifeGranaryPanel';
import { LIFE_GRANARY_ENABLED } from '../LifeGranaryModel';
import { openLifeMarketBoard } from './LifeMarketBoardPanel';
import { MARKET_BOARD_ENABLED } from '../LifeMarketBoardModel';
import { MARKET_BOARD_ZH, fillMarketBoardArgs } from './LifeMarketBoardZh';
import { LifeHorseEventPanel } from './LifeHorseEventPanel';
import { captureHorseHintKey } from '../LifeHorseEventModel';
import { LIFE_HORSE_CAPTURE_ZH } from './LifeHorseCaptureZh';
import { LifeStablePanel } from './LifeStablePanel';
import { parseFamousHorseData } from '../../../core/systems/riding/FamousHorseEvents';
import { ownedFamousHorseIds } from '../../../core/systems/riding/HorseStable';
import horseJson from '../../../../resources/data/riding/famous-horses.json';
import { LifeTeaPanel } from './LifeTeaPanel';
import teaJson from '../../../../resources/data/life/tea-brewing.json';
import { applyTeaInvite, type TeaInviteConfig } from '../LifeTeaInviteModel';
import { teaBrewEnabled } from '../../../core/systems/life/TeaBrewFlag';
import { recordTeaBrew, teaBrewIsFirst, teaSeasonFriendship } from '../TeaBrewWiring';
import type { TeaBrewConfig, TeaRating } from '../../../core/systems/life/TeaBrewing';
import type { GiftTag } from '../../../core/dialogue/GiftReactionService';
import { openListingBoardNode } from './LifeListingBoardPanel';
import { LifeEncounterPanel } from './LifeEncounterPanel';
import encounterDataJson from '../../../../resources/data/life-encounter-events.json';
import type { ShopTier } from '../LifeShopGameLogic';
import { claimShopReward, settleShopPlay } from '../LifeShopGameSettle';
import type { ShopSettlePorts, ShopSettleResult } from '../LifeShopGameSettle';
import practiceSpotsJson from '../../../../resources/data/life-practice-hotspots.json';
import { venueListButtonRect, venueMenuSheet } from '../LifeVenueSpotLayout';
import { LIFE_VENUE_HOTSPOT_ZH } from './LifeVenueHotspotZh';
import { PRACTICE_GAME_IDS } from '../../../core/life/LifeSkillPracticeEngine';
import { figureStoryPlan } from './LifeFigureStoryPlan';
import { LifeFigureStoryPage } from './LifeFigureStoryPage';
import type { FigureStoryAction } from '../LifeFigureStoryView';
import { figureStoryPageEnabled } from '../LifeFigureStoryFlag';
import type { FigureStoryPlan } from './LifeFigureStoryPlan';
import { generalHeadArtPaths } from '../../core/GeneralAvatarLoader';
import { PREVIEW } from 'cc/env';
import { LifeTimeTint } from './LifeTimeTint';
import type { PracticeGameId } from '../../../core/life/LifeSkillPracticeEngine';
import type { Translate } from './LifePanelView';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox, setBoxColor, onTapButton } from './LifeUiKit';
import { uxNeedsLatinWrap } from '../../coreux/UxDraw';
import { SwipeHintShapeCache, swipeHintRadius } from '../LifeSwipeHintShape';
import { SpriteTintTargetBox } from './LifeTintTargets';
import { StreetFirstVisitHud } from './StreetFirstVisitHud';
import { DEFAULT_STREET_FIRST_VISIT_CONFIG, streetLineKey } from '../StreetFirstVisit';
import type { StreetFirstVisit, StreetCandidate } from '../StreetFirstVisit';
import { saveStreetFirstVisit } from '../StreetEntry';
import type { StreetRewardOutcome, StreetRoster } from '../StreetEntry';
import type { StreetOpenFacts } from '../StreetOpenGate';
import { CivilianStreetLayer, passerbyDiameter, passerbyMaxVisible, passerbyReserve, residentCrowdCap } from '../../civilian/CivilianStreetLayer';
import { passerbyFrameColor } from '../../civilian/CivilianNpcView';
import { lifeColor } from './LifeLayerUi';
import { parseStreetPasserbyBackfillConfig, planStreetPasserbyVisible } from '../../civilian/StreetPasserbyBackfill';
import { PasserbyTalkLayer } from '../../civilian/PasserbyTalkLayer';
import { passerbyOccupation, rectsOverlap, type PasserbyTalkConfig, type TalkRect } from '../../civilian/PasserbyTalkModel';
import { passerbyQHeadPath } from '../../civilian/PasserbyQHead';
import { hasMinorResident, pickStreetResidents } from '../StreetResidents';
import { StreetResidentCrowd, type ResidentTalkSetup } from './StreetResidentCrowd';
import { CROWD_ROAM_REL, generalYardRect, placeStreetCrowd, roadSpots, rectHeadCircles, dogRoadFilter, splitCrowdSpots, topBarAvoid, walkBandAvoid } from '../StreetCrowdPlacement';
import { streetTopBarH } from '../LifePortraitLayout';
import { isMinorAge, passerbyFreeFromMinor, passerbyShownIn, passerbyZhOnly } from '../../civilian/PasserbyZhOnly';
import { shopkeeperSpeaker, type ShopkeeperGeneralLines } from '../../../core/dialogue/ShopkeeperLines';
import { UxPage } from '../../coreux/UxPage';
import { SHOP_ROSTER_FIGURE_MAX, shopRosterPlayIcon, shopRosterScreen, type ShopRosterDirect, type ShopRosterView } from '../../coreux/ShopRosterLayout';
import { shopEntryFlags, shopEntryIconOf, shopEntryItems, shopEntryPages, shopRosterMode, shopRosterRoute, setStorytellerSeasonSource, storytellerRuleOf, type StorytellerRule, type ShopEntryItem, type ShopRosterRoute } from '../LifeShopEntryKinds';
import { weddingGuestActions, weddingGuestWindow } from '../../coreux/WeddingGuestLayout';
import { SHOP_ROSTER_ENABLED, shopRoster } from '../LifeShopRoster';
import {
    classifyGrabDrop, GRAB_IDLE, grabLineSituation, pairKey, stepGrabGesture,
    type GrabCandidate, type GrabDropConfig, type GrabGesture, type GrabOutcome,
    gambleLineBarred, scheduledSceneFor,
} from '../LifeGrabDrop';
import lifeGrabDropJson from '../../../../resources/data/life-grab-drop.json';
import lifeGrabTargetsJson from '../../../../resources/data/life-grab-targets.json';
import lifeShopConsumeJson from '../../../../resources/data/life-shop-consume.json';
import lifeWorkshopJson from '../../../../resources/data/life-workshop-labor.json';
import lifeMarketTradeJson from '../../../../resources/data/life-market-trade.json';
import lifeBankExchangeJson from '../../../../resources/data/life-bank-exchange.json';

/** 錢莊兌換規則（life-bank-exchange.json）；開關關著回 null */
/** 表情符號節點池上限（同時冒出的表情數；超過就收掉最早的一個再借） */
const GESTURE_POOL_MAX = 16;

function bankExchangeRuleOf(venueId: string): Record<string, never> | null {
    const file = lifeBankExchangeJson as { enabled: boolean; venues: Record<string, Record<string, never>> };
    if (!file.enabled) return null;
    return file.venues[venueId] ?? null;
}

/** 市場商鋪買賣規則（life-market-trade.json）；開關關著回 null，畫面與原本一樣 */
function marketTradeRuleOf(venueId: string): Record<string, never> | null {
    const file = lifeMarketTradeJson as { enabled: boolean; venues: Record<string, Record<string, never>> };
    if (!file.enabled) return null;
    return file.venues[venueId] ?? null;
}

/** 工坊打工規則（life-workshop-labor.json）；開關關著時回 null，畫面與原本一樣 */
type WorkshopRule = { skillId: string; actionPointCost: number; actionPointsPerSeason: number; goldReward: number; exp: number };
function workshopRuleOf(venueId: string): WorkshopRule | null {
    const file = lifeWorkshopJson as { enabled: boolean; venues: Record<string, WorkshopRule> };
    if (!file.enabled) return null;
    return file.venues[venueId] ?? null;
}

setStorytellerSeasonSource(() => {
    const session = services().session;
    return session.isReworkSave?.() === true && session.gameTime.currentYear === 1 ? session.gameTime.currentSeason : null;
});

/** 店面消費規則（life-shop-consume.json）；kind 決定選單動詞（food 吃東西、tea 品茶） */
type ConsumeShopRule = ShopConsumeRule & { kind?: string };
function consumeRuleOf(venueId: string): ConsumeShopRule | null {
    return (lifeShopConsumeJson as { shops: Record<string, ConsumeShopRule> }).shops[venueId] ?? null;
}
import { firstYearFlowConfig } from '../../../core/systems/FirstYearFlow';
import { clampMood, consumeAtShop, type ShopConsumeRule } from '../../../core/life/ShopConsume';
import cookingShopJson from '../../../../resources/data/life-cooking-shop.json';
import { cookingRewardOf, cookingShopOf, type CookingShopCfg, type CookingShopFile } from '../../../core/life/cooking/CookingShopBridge';
import { LifeCookingShopPanel, type LifeCookingShopHandle } from './LifeCookingShopPanel';
import { shopKeeperBusyFallback, shopKeeperSurname } from './LifeShopKeeperText';
import type { PasserbyLineService } from '../../../core/dialogue/PasserbyLineService';
import passerbyTalkJson from '../../../../resources/data/street-passerby-talk.json';
import shopEntryJson from '../../../../resources/data/life-shop-entry.json';
import venueSlotsJson from '../../../../resources/data/life-venue-slots.json';
import { LifeVenueFigureLayer, type VenueFigureEntry, type VenueFigureRect } from './LifeVenueFigureLayer';
import { RewardScreen } from '../../core/RewardScreen';
import { workWageNotice } from '../../../core/reward/RewardScreenLogic';
import { holdUnshownWork, takeUnshownWork, type UnshownWork } from '../LifeUnshownWork';
import { chibiPathOf, pickVenueFigurePath } from '../LifeVenueFigureArt';
import { EMPTY_DUTY, offDutyScene, planDuty, shiftIconPath, type DutyBoard } from '../LifeShiftView';
import { venueCommands } from '../LifeVenueCommand';
import { syncCommandMarker } from './LifeCommandMarker';
import { venueArtRect, type VenueSlotsFile } from '../LifeVenueSlots';
import { FriendshipService, friendshipTierOf } from '../../../core/services/FriendshipService';
import { createVenueFillCache, isShopOpenAt, pickBackfill, VENUE_FILL_MIN, venueFillOnEnter, type VenueFillCandidate, type VenueFillInput } from '../LifeVenueFill';
import { BloodlineGraph } from '../../../core/services/BloodlineGraph';
import type { FriendshipActionAppliedPayload } from '../../../core/systems/FriendshipActionEngine';
import { shopEntryOf, type ShopEntryFile } from '../LifeShopEntry';
import { figureStoryScreen, type FigureStoryView } from '../../coreux/FigureStoryLayout';
import { shopEntryScreen, type ShopEntryView } from '../../coreux/ShopEntryLayout';
import { DAILY_LOBBY_DIR, GeneralLineService, generalLineAddress, generalLinePath } from '../../../core/dialogue/GeneralLineService';
import { UCUFLogger, LogCategory } from '../../../core/utils/UCUFLogger';
/** 抓放台詞資料夾（中台 #4871）：data/grabdrop/<武將 id> */
const GRAB_LINES_DIR = 'data/grabdrop';
import streetPasserbyJson from '../../../../resources/data/street-passerby-backfill.provisional.json';

const { ccclass } = _decorator;
/** 信箱面板的節點名（與 FIND_BUTTON_SHOW_PAGES 一致） */
const MIND_MAILBOX_PANEL = 'MindMailboxPanel';
const LIFE_LETTERS_PAGE = 'LifeLettersPage';
/** 讀信已讀只放記憶體（重開遊戲就重來） */
const LETTER_READ = new LifeChatReadMemory();
/** 每封信的回覆（知道了／送點錢／叫他回來）只放記憶體 */
const LETTER_REPLIES = new LifeLetterReplies();
/** 小互動 100 當天出過哪些場所：只在記憶體，離開生活圈再進來仍算數 */
let duo100Quota: Duo100Quota = { day: -1, places: [] };
/** 玩家放手幾秒後才算沒在操作 */
const DUO100_IDLE_SEC = 1.5;

/**
 * 玩家名冊武將的等級（與武將詳情頁同欄位 level）。
 * 名冊條目的靜態型別是 GeneralConfig，沒有 level；只在執行期有此欄位，故用 `in` 收窄，不做強制轉型。
 * 沒有或非數字時回 undefined（角落不畫數字）。
 */
function rosterLevelOf(entry: GeneralConfig | undefined): number | undefined {
    if (!entry || !('level' in entry)) return undefined;
    const lv: unknown = entry.level;
    return typeof lv === 'number' ? lv : undefined;
}

/** 本機偏好（首次提示的已看進度）；localStorage 不可用時回 null，提示照常顯示但不記錄 */
export function lifeHintStorage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | null {
    try {
        return sys.localStorage;
    } catch {
        return null;
    }
}

/** 夜空星點（白點）預設關閉：使用者要求畫面乾淨 */
const STAR_COUNT = 0;
/** 店家夜間發光點（白點）預設關閉 */
const GLOW_DOTS = false;
/** 雜貨鋪所在場景（life-area-maps／life-practice-hotspots 的 sceneId） */
const GROCERY_SCENE_ID = 'mkt_grocery';
const STREET_SCENE_ID = 'mkt_street';
const PILOT: PilotData = {
    ...({ config: pilotConfigJson, routines: pilotRoutinesJson, days: pilotDaysJson } as unknown as Pick<PilotData, 'config' | 'routines' | 'days'>),
    openSlots: Object.fromEntries(scenesJson.scenes.filter((s) => s.area === 'mkt').map((s) => [s.id, s.openSlots])),
    capacity: Object.fromEntries(scenesJson.scenes.filter((s) => s.area === 'mkt').map((s) => [s.id, s.capacity])),
    personOf: pilotPersonOf,
};

/** 個性取人生檔、職務取武將表；未滿 13 歲沿用原本的兒童作息 */
function pilotPersonOf(realId: string): PilotPerson | null {
    const g = (generalsJson as unknown as { id: string; age?: number; gender?: string; role?: string }[]).find((x) => x.id === realId);
    if (!g || (g.age !== undefined && g.age < 13)) return null;
    const p = resolveProfile(profileJson as unknown as LifeData['profiles'], realId.replace(/-/g, '_'));
    const roleCat = g.gender === '女' ? 'female_general' : /Combat|Commander|Warrior/.test(g.role ?? '') ? 'warrior' : /Advisor|Planner/.test(g.role ?? '') ? 'strategist' : 'official';
    return { soc: p.sociability, stub: p.stubbornness, roleCat };
}
const PILOT_MOOD_EVERY_SEC = 9;
const PILOT_MOOD_SEC = 3;
/** 第二層長街底圖（左半張；UxPainter 格式，不含 /spriteFrame） */
const LONG_STREET_BG = 'life/mkt/mkt_L1_left_seamfix';
const STREET_DAILY_ACTS: boolean = false;
const PASSERBY_TALK = passerbyTalkJson as PasserbyTalkConfig;
/** 新版「走過去聊」換掉現有聊天入口（預設關，PM 12/17） */
/** 新版「賓客互動」小窗接在喜酒入口前（預設關，PM 12/17） */
const LIFE_NEW_WEDDING_GUEST = false;
/** 劇情站位：目的地、面向、剩餘走路秒數、反應動作、原位 */
/** 小劇場鏡頭放大倍率 */
const STORY_ZOOM = 1.3;
/** 點人時鏡頭推近的比例 */
const RING_ZOOM = 0.06;
/** 選單按鈕中心離頭中心的上限（CSS px）：貼近本人 */
const RING_MAX_R_CSS = 100;

interface StoryHold {
    x: number; y: number; dir: number; left: number;
    react: 'shake' | 'hop' | null; reactT: number;
    homeX: number; homeY: number;
}

/** 大街上大頭照欄的上緣（佔畫面高）。數字是為了避開大街的店招（店招在 life-building-signs.json，直式是 portraitSigns；直式排在店招上方，才不蓋店門）與上方尋人提示，不是排版需要；店內不給，用預設。測試 LifeVenueRosterRail.test.ts 的招牌用例需同步 */
const STREET_RAIL_TOP_PORTRAIT = 0.13;
const STREET_RAIL_TOP_LANDSCAPE = 0.34;
/** 頭頂動作符號（書、茶杯、聊天等）的正式圖還沒入庫，現在的圖集是程式畫的方塊與圓點，先不顯示；圖集換成正式圖再改 true */
const SYMBOL_ART_READY: boolean = false;
/** 開：施工中佔位板的場景上，練習熱點移到最上層，不被蓋板擋住（造紙、刻章等；預設關）。 */
const PRACTICE_SPOT_ABOVE_PLACEHOLDER = false;
/** 開：練習熱點改用該技能既有的 icon（life/skill-art/<skillId>），沒有圖的仍留色塊；12/20 PM 裁定打開。 */
const PRACTICE_SPOT_ICON = true;
/** 婚禮賓客 Q 頭（四位，素材在 life/wedding/guest_qheads/）；讀不到的略過 */
const WEDDING_GUEST_QHEADS = ['guest_older_man', 'guest_older_woman', 'guest_young_man', 'guest_young_woman'] as const;
/** 街上建築的場所 id（與 buildBoxes 的順序相同） */
function cfgVenueIds(cfg: { venues: string[] }): string[] { return cfg.venues; }
/** 大街武將頭上「有故事／有戲」泡泡：原尺寸的一半，掛在頭像右上角 */
const STREET_BADGE_SCALE = 0.5;
const SLOT_COUNT = 7;
/** 街上店家小面板／練習無人提示面板的節點名 */
/** 找人鈕要避開的頁面按鈕節點名（關閉、返回、主要操作鈕；面板本體不算） */
const FIND_AVOID_BUTTON_NAMES: readonly string[] = ['Close', 'Back', 'EmptyBack', 'Confirm', 'Sell', 'Give', 'SellOne', 'SellAll', 'Buy', 'Enter', 'Here', 'Go', 'GuideBtn', 'PracticeBtn', 'Btn'];
const SHOP_PANEL = 'LifeShopPanel';
/** 店面小玩法面板的節點名（LifeShopGamePanel.open 建立時使用同名根節點） */
const SHOP_GAME_PANEL = 'LifeShopGame';
/** 雜貨鋪收購面板與地點偶遇面板的節點名；偶遇只掛在有偶遇資料的地點 */
const MARKET_SELL_PANEL = 'LifeMarketSell';
const LISTING_BOARD_PANEL = 'LifeListingBoard';
const ENCOUNTER_PANEL = 'LifeEncounter';
/** 馬市名駒事件面板與馬廄小面板的節點名 */
const HORSE_PANEL = 'LifeHorseEvent';
const STABLE_PANEL = 'LifeStable';
/** QA 旗標：網址帶 ?horseQa=1 強制觸發名駒事件（供截圖） */
function horseQaOn(): boolean {
    try { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('horseQa') === '1'; } catch { return false; }
}
const ENCOUNTER_SCENES = new Set<string>(
    (encounterDataJson as unknown as { locations: { sceneId: string }[] }).locations.map((l) => l.sceneId),
);
/** 玩家畫面不顯示 Q 頭／符號統計列；要除錯時改 true */
const SHOW_DEBUG_STATS = false;

/** 文字可讀性：半透明深色底條＋黑色描邊（亮色底圖上淺色字才看得清）。 */
const LABEL_BACKING_COLOR = new Color(0, 0, 0, 150);
const LABEL_OUTLINE_COLOR = new Color(0, 0, 0, 255);
const LABEL_OUTLINE_WIDTH = 3;

function outlineLabel(lb: Label): void {
    lb.enableOutline = true;
    lb.outlineColor = LABEL_OUTLINE_COLOR;
    lb.outlineWidth = LABEL_OUTLINE_WIDTH;
}

/** 從大廳「出去逛逛」進來時帶的真實資料（沒帶＝舊的開發原型，用假名冊） */
export interface StreetSceneOptions {
    /** 真實名冊（玩家家臣＋他國遊歷訪客）；沒帶用 life-roster.json */
    roster?: StreetRoster;
    /** 首訪任務；沒帶就不跑任務 */
    visit?: StreetFirstVisit;
    /** 開放條件事實（開始帶路用） */
    facts?: StreetOpenFacts;
    /** 任務完成時發獎（走共用獎勵框架）；回傳領到的銀兩 */
    claimReward?: () => Promise<StreetRewardOutcome>;
    /** 玩家目前所在城市 id（市場價格與街頭稱讚用）；沒帶退回城市資料第一座 */
    cityId?: string;
    /** 「找人」要的存檔事實（交情、結緣、官職、情報）；沒帶＝開發原型 */
    find?: FindPersonFacts;
    /** 「某武將某時段在哪」的排程來源；沒帶＝預設作息引擎（行為不變） */
    schedule?: ScheduleProvider;
}

interface Actor {
    id: string;
    index: number;
    view: QHeadView;
    handle: ActorHandle;
    symId: number;
    walker: WalkerState;
    sceneId: string;
    cellIndex: number;
    activity: string | null;
    /** 已走到目標場景（換時段時先清掉符號，到了才顯示新活動） */
    arrived: boolean;
    clip: string;
    dir: 1 | -1;
    /** Q 版全身圖路徑（含 /texture）；null＝沒有圖，不站進場景，改列左側頭像欄 */
    figure: string | null;
    /** 大街上自己的走動範圍（散開站位時指定） */
    yard: Rect | null;
}

/** 疊層 id → 畫面層：載入＝顯示、卸載＝隱藏（節點重用，不反覆建立） */
class LayerOverlayLoader implements IOverlayLoader {
    public readonly log: string[] = [];
    public constructor(private readonly layers: Record<string, Node>) {}
    public load(id: string): void {
        this.log.push(`+${id}`);
        const n = this.layers[id];
        if (n) n.active = true;
    }
    public unload(id: string): void {
        this.log.push(`-${id}`);
        const n = this.layers[id];
        if (n) n.active = false;
    }
}

/** 開發旗標：網址帶 ?lifeProto 才為開（與 LifeProtoEntry 的判斷一致）；無 location 的平台視為關 */
function lifeProtoDevFlagOn(): boolean {
    try {
        const search = typeof location !== 'undefined' ? location.search : '';
        return new URLSearchParams(search).has('lifeProto');
    } catch {
        return false;
    }
}

/** 茶館開場開關（預設關）：網址帶 ?teahouseOpening 才演；與 lifeProtoDevFlagOn 同一寫法 */
function teahouseOpeningFlagOn(): boolean {
    try {
        const search = typeof location !== 'undefined' ? location.search : '';
        return new URLSearchParams(search).has('teahouseOpening');
    } catch {
        return false;
    }
}

/** 練習熱區的資料列（life-practice-hotspots.json） */
interface PracticeSpot {
    readonly id: string;
    /** 生活技能 id（life-skill-catalog.json），面板以此開練 */
    readonly skillId: string;
    readonly sceneId: string;
    readonly game: PracticeGameId;
    readonly labelKey: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

/** 店家入口（舊對話框與店門頁共用）：play＝進店玩一次、look＝進店看看、extra＝其他入口、close＝關閉 */
type ShopEntry = { id?: string; kind: 'play' | 'look' | 'extra' | 'close'; label: string; onTap?: () => void };

/** 店內「這裡能做什麼」清單的「免費練習」鈕：與店門頁同一判定（有小玩法），且只給打工店（字樣同 playButtonKey） */
export function shouldShowFreePractice(venueId: string): boolean {
    return shopEntryFlags(venueId).game && isWorkVenue(venueId) && playButtonKey(venueId) === 'life.shop_game.free_practice';
}

/** 手指移動超過這麼多（設計單位）就當拖曳 */
const TAP_SLOP = 30;

@ccclass('LifeProtoScene')
export class LifeProtoScene extends Component {
    private readonly cfg = streetJson as unknown as StreetConfig;
    /** 店名候選（life-shop-names.json）；讀不到時沿用 life.scene.<id> 舊文字 */
    private readonly shopNames = parseShopNames(shopNamesJson);
    private t: Translate = (k) => k;
    private onExit: () => void = () => undefined;
    private built = false;
    private opts: StreetSceneOptions = {};
    /** 作息來源：大街、行程、找人、補位都經過它 */
    private scheduleProvider: ScheduleProvider = DEFAULT_SCHEDULE_PROVIDER;
    private hud: StreetFirstVisitHud | null = null;
    private firstHint: LifeFirstVisitHintView | null = null;
    private firstGuide: LifeFirstGuideView | null = null;
    private firstGuideAcc = 0;
    private firstGuideShown = false;
    /** 吵架／和好中被帶到一起的兩人 */
    private storyHold: Record<string, StoryHold> = Object.create(null);
    /** 點人打招呼：停步、轉向點擊處、跳一下，幾秒後恢復原本行程 */
    private greeting: Record<string, { dir: -1 | 1 | 0; t: number }> = Object.create(null);
    private readonly greetSec = 3;
    private readonly greetHopSec = 0.6;
    /** 玩家大街：誰在走、站哪、兩人聊天（純邏輯在 LifeStreetMotion） */
    private readonly motion = createMotionState();
    /** 剛進街的這幾秒：鏡頭內人數不足直接擺進來（之後用走的） */
    private viewSnapSec = 0;
    /** 頭上的小動作與表情符號（道別、生活感） */
    private gestures: Record<string, { clip: string | null; left: number; node: Node; habit: boolean }> = Object.create(null);
    /** 表情節點有上限的重用池（還池不 destroy；離開大街才銷毀閒置） */
    private readonly gesturePool = new PageNodePool(() => newUiNode('LifeGesture', null), GESTURE_POOL_MAX);
    private readonly habits = createHabitState();
    /** 日常動作（吃、買、下棋、練武、結伴、招手） */
    private readonly dailyActs = new LifeDailyActsRunner();
    private readonly dailyActIcons = new LifeDailyActIcons();
    /** 點人的圓形選單（第一次點人時才建） */
    private ring: { menu: LifeRingMenu; id: string; size: string; pan: number; camY: number; moved: Record<string, { x: number; y: number }> } | null = null;
    /** 選單開著時暫時收起的泡泡，收起選單時恢復 */
    private ringHidden: Node[] = [];
    private ringTalk: RingDialogue | null = null;
    private ringAct: RingActHandle | null = null;
    /** 選完到演完（含回話、送禮）被點的人停在原地 */
    private actHold: string | null = null;
    /** 鏡頭輕推近：整個世界層（背景、人、招牌熱區都在裡面）以被點的人頭部為不動點放大 */
    private readonly ringZoom = { x: 0, y: 0, t: 0 };
    private ringReply: Node | null = null;
    /** 正在店裡（暫時看不到、點不到、不被排進劇情） */
    private insideId: string | null = null;
    private avoidAge = 0;
    private avoidCache: Record<string, boolean> = Object.create(null);
    /** 聊天中跳一下的剩餘秒數（lifeId → 秒） */
    private chatHop: Record<string, number> = Object.create(null);
    /** 小互動演出（大街或店內同時只有一場） */
    private mini: {
        player: Pick<LifeMiniPlayer, 'tick' | 'stop' | 'done'>; street: boolean; scene: string; slotSeq: number;
        /** 小互動 100：等主公選，閒聊與點泡泡不搶 */
        duo?: boolean;
        /** 天氣行為／日常片段：天氣池與演員 */
        ambient?: { pool: string | null; ids: readonly string[]; habit?: boolean };
        /** 打工情境演完（含被打斷）要做的事 */
        onDone?: () => void;
        /** 路人小片段：上場的路人編號 */
        passerby?: readonly number[];
        /** 自然演完才接著做（被打斷不做） */
        next?: () => void;
    } | null = null;
    /** 街上目前畫出的天氣粒子；沒畫天氣層時是空的 */
    private streetWeatherFx: readonly AmbientKind[] = [];
    /** 上一幀天氣層的 key（變了才重算粒子與街上行為用的天氣） */
    private streetWeatherKey = '';
    private weatherClock = 0;
    private weatherWait = MINI_WEATHER_GAP_SEC;
    private readonly weatherLastAt: Record<string, number> = Object.create(null);
    private habitWait = MINI_HABIT_GAP_SEC;
    /** 各人各習慣下次可做的時刻；不進存檔 */
    private readonly habitDue: Record<string, number> = Object.create(null);
    /** 剛滑過街道的剩餘秒數：滑動中不開新的天氣行為 */
    private panQuiet = 0;
    private miniRecent: string[] = [];
    /** 兩人自演的小段子（不加好感、不出台詞） */
    private readonly streetActs = new LifeStreetActPlayer(this.streetActHost());
    private streetActWait = ACT_FIRST_WAIT_SEC;
    private streetActQaTurn = 0;
    private passerbySkitWait = 12;
    private passerbySkitLastAt: Record<string, number> = Object.create(null);
    private shopMiniIn = 0;
    /** 小互動 100：這次進場的場景、距下次嘗試的秒數（null＝這次進場出過了） */
    private duoScene = '';
    private duoIn: number | null = null;
    /** 距玩家上次觸控的秒數 */
    private touchIdle = 0;
    private readonly duoActs = compileActs(streetActsJson as unknown as ActData);
    private chatLine = 0;
    /** 大街閒聊的本人台詞（core/life/LifeChatLine） */
    private readonly chatVoice = new LifeChatVoice({
        loader: createResourcesLifeSkillLineLoader(),
        locale: () => services().i18n.currentLocale,
        stages: (affinityStagesJson as unknown as { stages: AffinityStageTable }).stages,
    });
    private readonly bubbleViewFn = () => this.bubbleView();
    /** 小劇場鏡頭：以 (x, y) 為定點把街景放大；null＝沒在帶近 */
    private storyZoom: { x: number; y: number; t: number } | null = null;
    private escortActor: Actor | null = null;
    /** 抓起武將丟過去：開關（PM 裁示預設開）；操作狀態與被抓的人 */
    private grabEnabled = true;
    private grab: GrabGesture = GRAB_IDLE;
    private grabPressUi = { x: 0, y: 0 };
    private grabPending: Actor | null = null;
    private grabbedActor: Actor | null = null;
    private grabOrigin = { x: 0, y: 0 };
    private grabClock = 0;
    /** 長按抓起那一下的手指放開不算丟下 */
    private grabIgnoreEnd = false;
    private grabCooldowns = new Map<string, number>();
    /** 中台的抓放台詞檔（每人一檔）：null＝讀不到，用備援 */
    /** 武將台詞共用讀取器（抓放、店舖進入…）；只讀繁中，讀不到用備援 */
    private readonly generalLines = new GeneralLineService({ locale: () => services().i18n.currentLocale });
    private btnBack: Node | null = null;
    /** 右上角府庫條（黃金、銀兩）；設定讀取失敗時為 null */
    private treasuryBar: LifeTreasuryBar | null = null;
    private btnBackLabel: Label | null = null;
    private btnWorks: Node | null = null;
    private btnWorksLabel: Label | null = null;
    /** 市集行情入口（kit 按鈕）；預設關，MARKET_BOARD_ENABLED 才建 */
    private btnMarketBoard: UiButtonHandle | null = null;
    private marketBoard: UiPopupHandle | null = null;
    private btnCityMap: Node | null = null;
    private btnCityMapLabel: Label | null = null;

    // 引擎
    private lifeData!: LifeData;
    private states: LifeGeneralState[] = [];
    private snapshot: LifeSnapshot | null = null;
    private quarter = 1;
    private startQuarter = 1;
    private slotSeq = 0;
    private readonly streetWeather = new StreetWeather();
    private readonly festivalLayer = new StreetWeather();
    private readonly festivalArt = new LifeFestivalDecor();
    private readonly festivalGame = new LifeFestivalGame(this.festivalArt);
    /** 大街補位名單（進街與換時段時重算，同一時段內不變） */
    private streetFillSet = new Set<string>();
    /** 玩家在店內時段跨到打烊：等面板關了再回大街；倒數中則是先顯示「打烊了」 */
    private closedPending = false;
    private closedLeaveLeft = 0;
    /** 橫式大街超過 6 位的人：不站出來，改列頭像欄 */
    private streetOverflow = new Set<string>();
    /** 時段計時與市集計時分開（跳過時段只動時段計時，市集照真實 90 秒） */
    private readonly pacer = new SlotPacer();
    private slotSkip: LifeSlotSkipView | null = null;
    private slotSkipShown = false;
    private anim!: QAnimManager;
    private headPool!: ReturnType<typeof createQHeadPool>;
    private symbols!: QSymbolView;
    private lighting!: SceneLightingController;
    /** 時段光線（傍晚淡橘、夜深藍）：蓋在底圖與小人之上、介面之下 */
    private timeTint?: LifeTimeTint;
    private overlays!: OverlayLifecycle;
    private overlayLoader!: LayerOverlayLoader;
    private registry!: SceneRegistry;
    private service!: SceneSwitchService;
    private panelCtrl!: ScenePanelController;
    private panel!: LifePanelView;

    // 畫面
    private w = 0;
    private h = 0;
    private layout!: StreetLayout;
    private worldNode!: Node;
    /** 世界層寬度：直式大街比螢幕寬，其他情況等於畫面寬 */
    private worldW = 0;
    private panX = 0;
    /** 橫拿大街鏡頭的上下位移（其他情況恆為 0） */
    private camY = 0;
    private panLastY = 0;
    /** 目前版面有沒有套大街的走動帶 */
    private streetBandOn = false;
    private panMoved = 0;
    private panLastX = 0;
    private swipeHint: Label | null = null;
    private swipeHintBg: Node | null = null;
    private swipeHintKey = '';
    /** 「往右滑」底板目前的矩形（畫面座標）；隱藏時為 null */
    private swipeHintRect: Rect | null = null;
    /** 圓角底板：子節點 Graphics；只在尺寸或半徑改變時重畫 */
    private swipeHintRound: Node | null = null;
    private swipeHintShape = new SwipeHintShapeCache();
    private skyBox!: Node;
    private groundBox!: Node;
    /** 場景底圖（生活場景背景圖）；缺圖時隱藏，保留既有佔位色塊 */
    private artNode!: Node;
    private artSprite!: Sprite;
    private artPath = '';
    private artFrame: SpriteFrame | null = null;
    private artToken = 0;
    private actorLayer!: Node;
    private civilians: CivilianStreetLayer | null = null;
    /** 店內全身小人層（PROG-2-12532） */
    private venueFigures: LifeVenueFigureLayer | null = null;
    private venueCard: LifeVenueCardHost | null = null;
    /** 左側頭像欄：在場但沒有全身圖（或站位滿了）的武將 */
    private avatarColumn: LifeVenueRosterRailView | null = null;
    private passerbyTalk: PasserbyTalkLayer | null = null;
    private pancake: FirstYearPancakeEntry | null = null;
    private residents: StreetResidentCrowd | null = null;
    /** 長街武將站位（街坊排位要避開） */
    private generalSpots: ReturnType<typeof spreadStreetPeople>[string][] = [];
    private generalSpotKey = '';
    private crowdDirty = false;
    private glowLayer!: Node;
    private starsLayer!: Node;
    private snowLayer!: Node;
    private tint = new SpriteTintTargetBox();
    private readonly yardBoxes: Node[] = [];
    private readonly buildBoxes: Node[] = [];
    private readonly roofBoxes: Node[] = [];
    private readonly glowBoxes: Node[] = [];
    private readonly nameLabels: Label[] = [];
    private signs: BuildingSignsPanel | null = null;
    private readonly nameBgs: Node[] = [];
    private nameLayer!: Node;
    private readonly starBoxes: Node[] = [];
    private highlightBox!: Node;
    private highlightLeft = 0;
    private fadeBox!: Node;
    private fadeOpacity!: UIOpacity;
    private fadeLeft = 0;
    private fadeTotal = 0.5;
    private placeholder!: Node;
    private placeholderTitle!: Label;
    private placeholderTag!: Label;
    private placeholderHint!: Label;
    /** 進場景時的場景台詞條（一般台詞挑句） */
    private sceneLineLabel!: Label;
    private sceneLineBg!: Node;
    private sceneLineLeft = 0;
    private sceneLineToken = 0;
    /** 清單按「進去」時暫時略過清單，直接走原本的店面流程 */
    private rosterBypass = false;
    /** 店主台詞服務：整段大街共用一份，記得同一店主最近幾句；離開大街時才釋放 */
    private shopLines: PasserbyLineService | null = null;
    private shopGeneralLines: ShopkeeperGeneralLines | null = null;
    /** 每次換場景加一，晚到的店主台詞知道自己過期 */
    private shopGreetEpoch = 0;
    private btnSlot!: Node;
    private btnSeason!: Node;
    private btnSlotLabel!: Label;
    private btnSeasonLabel!: Label;
    /** 進店補位快取與本時段玩家進過的店（PROG-2-12761；只在記憶體，換時段清空） */
    private venueFillCache = createVenueFillCache();
    private venueFillKey = '';
    private venueEntered: string[] = [];
    /** 補位派進各店的人（不含玩家拖的）；後備調人時只從這裡調 */
    private venueFillOwned: Record<string, string[]> = {};
    /** 練習熱區（場景內可點，依 sceneId 顯示；PROG-2-10555） */
    private practiceSpots: { node: Node; label: Label; spot: PracticeSpot; hit: Node; base?: FindRect }[] = [];
    /** 目前場景切換到的 sceneId，決定哪些熱區可見 */
    private practiceSceneId = '';
    /** 直拿店內的熱點全收進這裡：「這裡能做什麼」圓鈕與它清單裡的項目 */
    private spotListBtn: Node | null = null;
    private spotListLabel: Label | null = null;
    /** 圓鈕目前的矩形（小面板貼著它展開）；圓鈕沒顯示是 null */
    private spotListRect: FindRect | null = null;
    private spotListRest: PracticeSpot[] = [];
    /** 開著的「這裡能做什麼」清單的收合；沒開是 null */
    private closeSpotList: (() => void) | null = null;
    private walletHud: WalletHud | null = null;
    private topBar: LifeStreetTopBar | null = null;
    /** 人際選單／結親／需求條控制器（PROG-2-12680） */
    private social: LifeStreetSocialHost | null = null;
    /** 武將自己過日子（事件簿只在記憶體） */
    private story: LifeStoryHost | null = null;
    /** 派去打工的人：walk＝在路上，work＝到店等開工；只在記憶體，換時段就作廢 */
    private workSend: { id: string; venueId: string; slotSeq: number; phase: 'walk' | 'work'; left: number } | null = null;
    /** 玩家點了看戲：等走到場景、畫面清空就開演 */
    private pendingShow: { sceneId: string; left: number } | null = null;
    private showBadge: Node | null = null;
    private showBadgeKey = '';
    private showBadgeWait = 0;
    private marriagePage: LifeMarriagePage | null = null;
    private weddingGuest: UxPage | null = null;
    private streetEncounter: LifeStreetEncounter | null = null;
    private streetGift: { readonly node: Node; close(): void } | null = null;
    /** 共用找人鈕（大街與店內；由 refreshFindButton 依開著的頁面決定顯示） */
    private findBtn: LifeFindButtonHandle | null = null;
    /** 店內「來打工」鈕（玩家大街的工作店、店裡有自己的家臣時才顯示；與找人鈕同一列，在它左邊） */
    private workBtn: Node | null = null;
    private workLabel: Label | null = null;
    /** 上次算好的按鈕文字狀態；沒變就不重設文字 */
    /** 打工目前收在「這裡能做什麼」清單裡 */
    private workListed = false;
    private workBtnKey = '';
    /** 打工演出中的武將（演出時站定，不能重按，找人鈕隱藏）；null＝沒在演 */
    private workActing: Actor | null = null;
    /** 工錢已入帳、結果還沒給玩家看的那一筆 */
    private unshownWork: UnshownWork | null = null;
    private unshownChecked = false;
    /** 開著的打工領獎畫面 */
    private workReward: RewardScreen | null = null;
    /** 打工用的暫時節點：小遊戲畫面，或演出用的頭部錨點（掛在武將節點底下）；完了清掉 */
    private workAnchor: Node | null = null;
    /** 本時段已在店裡打過工的武將（換時段清空）；店內據此改做端茶、打鐵等動作 */
    private readonly workedHere = new Set<string>();
    private workDeskCache: LifeWorkDesk | null = null;
    private findShown = false;
    /** 疊層頁面的關閉方法（節點名 → close），「帶我去」時照這裡關，不直接 destroy */
    private pageClosers: Record<string, () => void> = {};
    /** 轉向時用同樣的參數重開子頁（rotateStreetPages） */
    private pageReopeners: Record<string, () => void> = {};
    /** 一週劇情入口（大街上劇中人頭上掛「有故事」） */
    private readonly lifeWeek = new LifeWeekEntry();
    private lifeWeekBadge: Node | null = null;
    private lifeWeekBadgeOn = '';
    private lifeWeekWait = 0;
    /** 開著的做菜面板（找人頁蓋上來時暫停；找人「帶我去」時收工） */
    private cookingPanel: LifeCookingShopHandle | null = null;
    /** 目前找人鈕避讓的矩形（疊著要放的頁面時，頁面按鈕的位置） */
    private findAvoid: FindRect[] = [];
    private findAvoidKey = '';
    /** 武將信箱（大街才有）：面板本體由本場景建，入口自己的信封鈕在下面（PROG-2-12771 接大街） */
    private mindPanel: MindRequestPanel | null = null;
    private letters: LifeLettersPage | null = null;
    private mailBtn: Node | null = null;
    private mailUi: UiButtonHandle | null = null;
    private mailUnread = false;
    private mailKey = '';
    private mailAcc = 0;
    private statsLabel!: Label;
    private statsAcc = 0;
    private sortAcc = 0;

    private actors: Actor[] = [];
    private pairIds: Array<{ id: number; a: Actor; b: Actor }> = [];
    private sizeW = 0;
    private sizeH = 0;
    private maxPairs = 0;
    private pilotMoodWait = 0;

    /** 由 LifeProtoEntry 呼叫：傳入翻譯函式與離開回呼，然後建好全部節點 */
    public init(t: Translate, onExit: () => void, options: StreetSceneOptions = {}): void {
        this.t = t;
        this.onExit = onExit;
        this.opts = options;
        // 注入的行程以它為準；預設行程才疊武將作息範本
        this.scheduleProvider = options.schedule ?? DEFAULT_SCHEDULE_PROVIDER;
        if (!options.schedule) this.scheduleProvider = createRoutineScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, routinesJson as unknown as RoutineFile, (id) => this.routineFactsOf(id));
        // 試行武將照新作息（疊最上層）
        if (!options.schedule) this.scheduleProvider = createPilotScheduleProvider(this.scheduleProvider, PILOT, () => this.pilotSeason(), (id) => this.realIdOfActor(id), () => ({
            max: this.isStreetPortrait() ? STREET_FILL_PORTRAIT_TARGET : STREET_FILL_LANDSCAPE_TARGET,
            canStand: (id) => pickVenueFigurePath(this.realIdOfActor(id), (q) => resources.getInfoWithPath(`${q}/texture`, Texture2D) !== null) !== null,
        }));
        this.buildAll();
    }

    // ───────────────────────────── 建構 ─────────────────────────────

    private offMountCards: (() => void) | null = null;

    private buildAll(): void {
        // ?mount=1：偶遇收馬的卡要蓋在生活圈上（商隊留給大廳）
        this.offMountCards?.();
        this.offMountCards = attachMountCards(this.node);
        const cfg = this.cfg;
        const root = this.node;
        // The street re-lays itself out from the new size (update tick -> relayout), so the lobby may apply a rotation while it is open
        // Held while a panel with progress is open: the old design size stays (letterboxed) until it is closed
        markSelfRedrawing(root, () => !streetHoldsRotation(this.node.children));
        const ui = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        ui.setAnchorPoint(0.5, 0.5);
        const widget = root.getComponent(Widget) ?? root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;
        widget.alignMode = Widget.AlignMode.ALWAYS;
        widget.updateAlignment();
        const size = ui.contentSize;
        this.w = size.width || 1920;
        this.h = size.height || 1080;

        this.lifeData = filterStreetData({
            profiles: profileJson as unknown as LifeData['profiles'],
            factors: factorsJson as unknown as LifeData['factors'],
            scenes: scenesJson as unknown as LifeData['scenes'],
            roster: this.opts.roster
                ? { schema: 'life-roster.v1', includeKinds: ['retainer', 'visitor'], generals: this.opts.roster.lifeRoster }
                : rosterJson as unknown as LifeData['roster'],
            prefs: LIFE_GENERAL_PREFS,
        }, cfg.venues);
        this.states = defaultStatesFromRoster(this.lifeData);
        this.restoreShopMood();
        this.quarter = cfg.clock.startQuarter;
        this.startQuarter = cfg.clock.startQuarter;
        this.slotSeq = cfg.clock.startSlotSeq + this.startDayOffset() * SLOTS_PER_DAY;
        this.pacer.resetAll(this.slotSeq);

        // 世界層（以畫面中心為原點）
        this.worldNode = newUiNode('LifeWorld', root);
        this.worldNode.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        // 子節點的觸控會往上冒泡，從招牌或地面起手都能滑
        this.worldNode.on(Node.EventType.TOUCH_START, (e: EventTouch) => { this.panMoved = 0; this.panLastX = e.getUILocation().x; this.panLastY = e.getUILocation().y; this.onGrabPress(e); });
        this.worldNode.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => { this.onGrabMove(e); this.onStreetPan(e); });
        // 抓著時點到建築或武將身上也要能丟下：子節點先處理，這裡最後接手（已處理過的會是閒置狀態）
        this.worldNode.on(Node.EventType.TOUCH_END, (e: EventTouch) => { this.consumeGrabTouchEnd(e); });
        // 任何觸控（含子節點）都重新起算閒置
        const touched = (): void => { this.touchIdle = 0; };
        this.node.on(Node.EventType.TOUCH_START, touched, this, true);
        this.node.on(Node.EventType.TOUCH_END, touched, this, true);
        this.artNode = makeBox(this.worldNode, 'SceneArt', new Color(255, 255, 255, 255));
        this.artSprite = this.artNode.getComponent(Sprite)!;
        this.artNode.active = false;
        this.skyBox = makeBox(this.worldNode, 'Sky', hexToColor('CFE6F5'));
        this.skyBox.on(Node.EventType.TOUCH_START, () => undefined); // 擋住底下大廳的點擊
        this.skyBox.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.onStreetTap(e));
        this.groundBox = makeBox(this.worldNode, 'Ground', hexToColor(cfg.ground.spring));
        this.tint.add(this.skyBox, hexToColor('CFE6F5'));
        this.tint.add(this.groundBox, hexToColor(cfg.ground.spring));

        this.symbols = new QSymbolView(this.worldNode, parseSymbolData(symbolJson), cfg.tier);
        const dotFrame = this.symbols.frameOf('dot');
        // 讓符號層在最上面：先建底圖，再把符號層與角色層排在後面
        this.buildVenues(dotFrame);
        this.starsLayer = this.makeLayer('Stars');
        // 星點（白點）已拿掉：畫面保持乾淨（STAR_COUNT 設 0 即不建）
        for (let i = 0; i < STAR_COUNT; i++) this.starBoxes.push(makeBox(this.starsLayer, `Star${i}`, new Color(255, 255, 240, 230), dotFrame));
        this.snowLayer.setSiblingIndex(this.worldNode.children.length - 1);
        this.glowLayer.setSiblingIndex(this.worldNode.children.length - 1);
        if (this.isBigHeadStreet()) this.buildLongArt();
        this.actorLayer = newUiNode('Actors', this.worldNode);
        this.venueFigures = new LifeVenueFigureLayer(this.worldNode);
        this.symbols.container.active = SYMBOL_ART_READY;
        this.symbols.container.setSiblingIndex(this.worldNode.children.length - 1);

        this.highlightBox = makeBox(this.worldNode, 'Highlight', new Color(255, 240, 120, 0));
        this.highlightBox.addComponent(UIOpacity).opacity = 0;
        this.highlightBox.active = false;

        // 疊層＋調色
        const table = parseLightingTable(lightingJson);
        this.overlayLoader = new LayerOverlayLoader({
            lights_atlas: this.glowLayer,
            stars: this.starsLayer,
            overlay_winter_snow: this.snowLayer,
        });
        this.overlays = new OverlayLifecycle(table, this.overlayLoader);
        const lightTargets = [
            new OpacityLightTarget(this.glowLayer.getComponent(UIOpacity)!),
            new OpacityLightTarget(this.starsLayer.getComponent(UIOpacity)!),
        ];
        this.lighting = new SceneLightingController(table, {
            tintTargets: [this.tint as ILightingTintTarget],
            lightTargets,
            lifecycle: this.overlays,
        });
        this.timeTint = new LifeTimeTint(this.worldNode, table);
        // 店招要在夜色與燈圈之上，夜裡才讀得清楚
        moveAbove(this.worldNode.getChildByName('BuildingSigns'), this.worldNode.getChildByName('TimeTint'));

        // 動畫管理器、Q 頭
        const budget = budgetJson as unknown as QAnimBudget;
        this.anim = new QAnimManager(clipsJson as unknown as QClipLibrary, budget, { tier: cfg.tier });
        this.headPool = createQHeadPool(budget.tiers[cfg.tier].maxActors + budget.poolSpare);
        // 排班只算畫面上生得出來的人
        this.states = this.states.slice(0, budget.tiers[cfg.tier].maxActors + budget.poolSpare);

        // 場景面板（WP4）
        this.registry = new SceneRegistry();
        this.service = new SceneSwitchService(this.registry);
        this.panelCtrl = new ScenePanelController({
            registry: this.registry,
            service: this.service,
            resolver: new FindPersonResolver(this.registry),
            roster: () => this.findRoster(false),
            t: (k) => this.t(k),
            intel: () => this.opts.find?.intel() ?? cfg.intel,
            onBackToLobby: () => this.onExit(),
        });
        // 開場切到預設場景：結果留到 panel 與街景節點建好後再走 onSwitched（同一條路徑）
        const initialSwitch = this.service.switchTo(this.registry.defaultSceneId, { slot: slotOfSeq(this.slotSeq) - 1 });

        // 佔位底圖（非市井大街場景）與淡入淡出蓋板
        this.buildPlaceholder();
        this.panel = new LifePanelView(root, this.panelCtrl, {
            t: this.t,
            onSwitched: (r) => this.onSwitched(r),
            onOpenChange: (open) => {
                // 抽屜開著時底部按鈕會蓋住分頁與清單，先收起
                for (const b of [this.btnBack, this.btnWorks, this.btnCityMap, this.btnMarketBoard?.node]) if (b) b.active = sceneLobbyBackVisible(open);
                this.refreshFindButton();
            },
        });
        this.buildDebugBar();
        if (!this.opts.visit) this.buildLobbyBack();
        void LifeTreasuryBar.mount(this.node).then((bar) => { this.treasuryBar = bar; this.layoutTreasuryBar(); this.showMoneyFor(this.practiceSceneId); });
        if (this.opts.visit) this.slotSkip = new LifeSlotSkipView(this.node, { tr: (k, f, ...a) => this.tr(k, f, ...a), onPress: () => this.onSlotSkipPress() });
        this.fadeBox = makeBox(root, 'Fade', new Color(0, 0, 0, 255));
        this.fadeOpacity = this.fadeBox.addComponent(UIOpacity);
        this.fadeOpacity.opacity = 0;
        this.fadeBox.active = false;

        // 進入生活層：以當下時段與季度直接生成快照（不補算過去）
        this.snapshot = this.scheduleProvider.snapshot({ data: this.lifeData, quarter: this.quarter, slotSeq: this.slotSeq, states: this.states });
        this.relayout(true);
        this.spawnActors();
        // 市井路人（P23-N04）：排在角色層底下，地面帶上緩步走動
        // 只放有現成 Q 圖的路人（使用者 12/22：灰圓圈拿掉，沒圖就不出現）
        if (STREET_PASSERBY_READY) {
            // 醉漢、歌女只在繁中出現：其他語系不給圓牌字與頭像，節點不上場（不露出中文）
            const locale = services().i18n.currentLocale;
            this.civilians = CivilianStreetLayer.create(this.worldNode, passerbyDiameter(this.w, this.h), undefined, this.actorLayer,
                (i) => { const occ = passerbyOccupation(PASSERBY_TALK, i); return passerbyShownIn(occ, locale) ? PASSERBY_TALK.glyph[occ] ?? '' : ''; },
                (i) => { const occ = passerbyOccupation(PASSERBY_TALK, i); return passerbyShownIn(occ, locale) ? passerbyQHeadPath(occ) : null; }, passerbyFrameColor());
            this.placePasserby();
            this.buildPasserbyTalk();
            this.backfillPasserby();
        }
        this.refreshAvatarColumn();
        this.lighting.enter(this.viewQuarter(), slotOfSeq(this.slotSeq));
        this.refreshTimeTint();
        this.applyGround();
        this.refreshStreetFill();
        this.applySnapshot(true);
        this.meetFirstTimeGeneral();
        this.syncClockUi();
        this.panel.setSize(this.w, this.h);
        if (this.opts.visit) this.panel.hidePrototypeChrome();
        this.buildStreetExtras();
        this.buildSocialHost();
        this.buildStoryHost();
        this.buildWorksButton();
        if (MARKET_BOARD_ENABLED) this.buildMarketBoardButton();
        this.buildCityMapButton();
        this.onSwitched(initialSwitch);
        this.built = true;
        this.startFirstVisit();
        // 首次進入生活圈的 4 步輕量提示（有街景首訪時讓位給 StreetFirstVisitHud）
        if (!this.opts.visit) {
            // 新玩家先演茶館開場（阿米、店家、茶客）；播完會把首訪提示標為已看過，不會雙跳。預設關，見 teahouseOpeningFlagOn
            let openingPlayed = false;
            if (teahouseOpeningFlagOn()) {
                const opening = new LifeTeahouseOpeningView(this.node, lifeHintStorage(), services().i18n.currentLocale);
                opening.layout(this.w, this.h);
                openingPlayed = opening.play();
            }
            if (!openingPlayed) {
                this.firstHint = new LifeFirstVisitHintView(this.node, this.t, lifeHintStorage());
                this.firstHint.layout(this.w, this.h);
                this.firstHint.show();
            }
        }
        // 三步引導：街景首訪也建立，但首訪帶路／尋找中由 tickFirstGuide 擋住，完成後才出現（已看過或略過則不再出現）
        this.firstGuide = new LifeFirstGuideView(this.node, (k, f) => this.tr(k, f), lifeHintStorage());
        this.firstGuide.layout(this.w, this.h);
        // 每天第一次進生活圈：市井大街小事（三選一；同一天不重抽）
        if (!this.opts.visit) {
            this.pageClosers['LifeStreetEventPanel'] = () => eventPanel?.node.destroy();
            const eventPanel = LifeStreetEventPanel.openToday(this.node, {
                t: this.t,
                store: this.streetEventStore(),
                silverBalance: () => this.encounterSilverPort().silverBalance(),
                nameOf: (id) => services().session.roster.find((g) => g.id === realGeneralKeyOf(id))?.name ?? id,
                onOutcome: (o) => this.applyStreetEvent(o),
            });
        }
        (globalThis as Record<string, unknown>)['__lifeProto'] = {
            stats: () => this.stats(),
            civilians: () => this.civilians?.visibleCount() ?? 0,
            scene: this,
        };
    }

    /** 第二層版面：長街底圖墊在最底下，店名牌在小人下面 */
    private buildLongArt(): void {
        this.longArt = new LifeStreetLongArt(this.worldNode, {
            nameOf: (spot) => {
                const key = this.cfg.venues.indexOf(spot) >= 0 ? `life.scene.${spot}` : this.registry?.getScene(spot)?.nameKey;
                if (!key) return null;
                const text = this.t(key);
                return text === key ? null : text;
            },
            closedText: () => this.tr('life.sign.closed_tag', '打烊'),
            onTap: (spot, e) => this.onShopPlate(spot, e),
        });
        this.longArt.art.setSiblingIndex(this.artNode.getSiblingIndex() + 1);
    }

    /** 點店名牌：牌子上站著人就算點人，否則進店 */
    private onShopPlate(spot: string, e: EventTouch): void {
        const ui = this.node.getComponent(UITransform)!;
        const loc = e.getUILocation();
        const local = ui.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
        const at = this.toStreetPoint(local);
        if (this.grab.phase !== 'idle' || this.actorAt(at.x, at.y)) { this.onStreetTap(e); return; }
        if (this.streetGift || this.marriagePage || this.streetEncounter?.busy || this.panMoved > PAN_TAP_SLOP) return;
        if (this.social?.isPanelOpen()) { this.social.dismiss(); return; }
        if (this.cfg.venues.indexOf(spot) >= 0) this.onBuildingTap(spot);
        else if (this.registry.getScene(spot)) this.enterScene(spot);
    }

    private makeLayer(name: string): Node {
        const n = newUiNode(name, this.worldNode);
        n.addComponent(UIOpacity).opacity = 0;
        n.active = false;
        return n;
    }

    /** 店名：目前固定取第一個候選；讀不到資料退回 life.scene.<id> */
    private shopNameOf(venueId: string): string {
        return shopTitleOf(this.shopNames, venueId, services().i18n.currentLocale, this.tr(`life.scene.${venueId}`, venueId));
    }

    private buildVenues(dotFrame: ReturnType<QSymbolView['frameOf']>): void {
        const cfg = this.cfg;
        const t = this.t;
        this.snowLayer = this.makeLayer('Snow');
        this.snowLayer.getComponent(UIOpacity)!.opacity = 255;
        this.glowLayer = this.makeLayer('Glow');
        for (let i = 0; i < cfg.venues.length; i++) {
            const id = cfg.venues[i];
            const yard = makeBox(this.worldNode, `Yard_${id}`, hexToColor(cfg.roadColor));
            this.tint.add(yard, hexToColor(cfg.roadColor));
            this.yardBoxes.push(yard);
            const base = hexToColor(cfg.buildingColors[i % cfg.buildingColors.length]);
            const body = makeBox(this.worldNode, `Body_${id}`, base);
            this.tint.add(body, base);
            // 街上的店：點建築本體（屋頂、招牌也算）就有反應；不是只有天空能點
            body.on(Node.EventType.TOUCH_END, () => this.onBuildingTap(id));
            this.buildBoxes.push(body);
            const roofColor = new Color(Math.round(base.r * 0.7), Math.round(base.g * 0.7), Math.round(base.b * 0.7), 255);
            const roof = makeBox(this.worldNode, `Roof_${id}`, roofColor);
            this.tint.add(roof, roofColor);
            roof.on(Node.EventType.TOUCH_END, () => this.onBuildingTap(id));
            this.roofBoxes.push(roof);
            if (GLOW_DOTS) this.glowBoxes.push(makeBox(this.glowLayer, `Glow_${id}`, new Color(255, 214, 110, 255), dotFrame));
        }
        // 建築名稱標籤放在所有建築與屋頂之後的獨立層，鄰棟色塊不會蓋住字；位置在 relayout 依版面算
        this.nameLayer = newUiNode('Names', this.worldNode);
        for (const id of cfg.venues) {
            this.nameBgs.push(makeBox(this.nameLayer, `NameBg_${id}`, LABEL_BACKING_COLOR));
            const lb = makeLabel(this.nameLayer, `Name_${id}`, 26, new Color(255, 255, 255, 255));
            outlineLabel(lb);
            lb.string = this.shopNameOf(id);
            this.nameLabels.push(lb);
        }
        // 建築上方招牌（圖示＋兩字名）：點招牌同樣進店
        this.signs = BuildingSignsPanel.create(this.worldNode, { cfg: buildingSignsJson as unknown as BuildingSignConfig, t, onTap: (id) => this.onBuildingTap(id) });
    }

    /** 店門前的「這裡有誰」清單：店名、每位一列，「進去」「離開」；沒人在店裡寫店主在忙什麼 */
    /** 丟到店：開店舖進入頁（資料缺就不開，只留說話） */
    private openShopEntry(venueId: string): void {
        const data = shopEntryOf(shopEntryJson as ShopEntryFile, venueId);
        if (!data || this.node.getChildByName('ShopEntry')) return;
        const view: ShopEntryView = {
            bg: `life/scenes/${venueId}`,
            shopName: data.name,
            keeperName: data.keeper,
            line: data.line,
            actions: data.actions,
            leaveLabel: this.tr('life.shop_roster.leave', '離開'),
        };
        this.pageClosers['ShopEntry'] = () => { page.hide(); page.node.destroy(); };
        const page = new UxPage(this.node, 'ShopEntry', ({ width, height, insets }) => shopEntryScreen(width, height, view, insets), (action) => this.onShopEntryAction(action, page));
        page.show();
        page.render();
    }

    /** 店舖進入頁的按鈕：離開就關頁；其他行動玩法還沒做，給一句提示 */
    private onShopEntryAction(action: string, page: Pick<UxPage, 'hide' | 'node'>): void {
        if (action === 'leave') {
            page.hide();
            page.node.destroy();
            return;
        }
        services().event.emit('SHOW_TOAST', { message: this.tr('life.street_shop.closed', '尚未開張'), duration: 2 });
    }

    private openShopRoster(venueId: string): void {
        if (this.node.getChildByName('ShopRoster')) return;
        const rows = shopRoster(this.actors.map((a) => ({
            id: a.id,
            name: this.nameOf(a.id),
            sceneId: a.sceneId,
            arrived: a.arrived,
            activity: a.activity ? this.tr(`life.activity.${a.activity}`, LIFE_SHOP_SCENE_ZH[`life.activity.${a.activity}`] ?? '') || null : null,
        })), venueId);
        const shopName = this.shopNameOf(venueId);
        const view: ShopRosterView = {
            bg: `life/scenes/${venueId}`,
            shopName,
            sub: rows.length > 0 ? this.tr('life.shop_roster.count', '店裡有 {0} 位', String(rows.length)) : this.tr('life.shop_roster.no_acquaintance', '沒有熟人在店裡'),
            rows: rows.map((r) => ({ id: r.id, name: r.name, activity: r.activity })),
            keeperLine: this.tr(`life.shop_roster.keeper_busy.${venueId}`, shopKeeperBusyFallback(venueId)),
            keeperSurname: shopKeeperSurname(this.tr(`life.scene.${venueId}`, venueId)),
            more: (n) => this.tr('life.shop_roster.more', '還有 {0} 位', String(n)),
            idle: this.tr('life.shop_roster.idle', '在店裡閒坐'),
            enterLabel: this.tr('life.shop_roster.enter', '進去'),
            leaveLabel: this.tr('life.shop_roster.leave', '離開'),
        };
        // 上方空場景站出店裡的人（有自己全身圖的才站）；點小人＝進店並打開那個人
        const canVisit = !!this.registry.getScene(venueId)?.hasArt;
        view.figures = rows.map((r) => ({ id: r.id, path: chibiPathOf(this.realIdOfActor(r.id)) }))
            .filter((f) => resources.getInfoWithPath(`${f.path}/texture`, Texture2D) !== null)
            .slice(0, SHOP_ROSTER_FIGURE_MAX)
            .map((f) => ({ path: f.path, action: canVisit ? `person:${f.id}` : undefined }));
        // 店門頁：有任何入口就在店門頁放按鈕，不跳舊對話框。
        // 額外入口 ≤2：玩一次／看看放大按鈕（有示意圖）、其他入口與關閉並排在最下一列；
        // 額外入口 ≥3：分頁附圖大按鈕（一頁 4 顆，「更多」換頁，玩一次／看看排第一頁最前面）
        const entries = this.shopEntryButtons(venueId);
        const hasArt = !!this.registry.getScene(venueId)?.hasArt;
        const list = entries ? entries.filter((e) => e.kind !== 'close') : null;
        const items: ShopEntryItem[] | null = list ? list.map((e) => ({ id: e.id ?? '', kind: e.kind === 'close' ? 'extra' : e.kind })) : null;
        const tapList: (() => void)[] = list ? list.map((e) => e.onTap ?? (() => undefined)) : [() => this.enterScene(venueId)];
        const kinds: ShopEntry['kind'][] = list ? list.map((e) => e.kind) : ['look'];
        const labels: string[] = list ? list.map((e) => e.label) : [view.enterLabel];
        // 打工店：「進店」那顆改寫成打工賺錢（進店後按「來打工」）
        const workLabel = this.workEnterLabel(venueId);
        const lookAt = kinds.indexOf('look');
        if (workLabel && lookAt >= 0) labels[lookAt] = workLabel;
        // 打工鈕寫「要先派一位家臣進店」時灰階（店裡沒有自家家臣）
        const workNoHand = !!workLabel && !this.workEnterHand(venueId);
        const iconOf = (i: number): string => {
            const e = list?.[i];
            if (e?.kind === 'play') return shopRosterPlayIcon(venueId) ?? view.bg;
            return (e?.id ? shopEntryIconOf(e.id) : null) ?? view.bg;
        };
        const tilesOf = (pg: number[]): ShopRosterDirect[] => pg.map((i) => ({ action: `entry:${i}`, label: labels[i], icon: iconOf(i), disabled: workNoHand && kinds[i] === 'look' }));
        let pagedPages: number[][] = [];
        let pagedNo = 0;
        const routeDirect = this.shopRosterRouteOf(venueId, entries, hasArt) === 'direct';
        if (routeDirect && items && shopRosterMode(items) === 'paged') {
            pagedPages = shopEntryPages(items);
            view.paged = { tiles: tilesOf(pagedPages[0]), page: 0, pages: pagedPages.length, moreLabel: this.t('ui.general.ux.more', '更多') };
            view.closeLabel = this.t('life.street_shop.close');
        } else if (routeDirect) {
            const heroes = kinds.map((k, i) => ({ k, i })).filter((x) => x.k === 'play' || x.k === 'look');
            const extras = kinds.map((k, i) => ({ k, i })).filter((x) => x.k === 'extra');
            const single = heroes.length === 1 && extras.length === 0;
            const acts: ShopRosterDirect[] = [
                ...heroes.map(({ k, i }) => ({ action: `entry:${i}`, label: single && !workLabel ? view.enterLabel : labels[i], icon: k === 'play' ? (shopRosterPlayIcon(venueId) ?? view.bg) : view.bg, disabled: workNoHand && k === 'look' })),
                ...extras.map(({ i }) => ({ action: `entry:${i}`, label: labels[i] })),
            ];
            if (acts.length > 0) {
                view.direct = acts;
                view.closeLabel = this.t('life.street_shop.close');
            }
        }
        this.pageClosers['ShopRoster'] = () => { page.hide(); page.node.destroy(); };
        const page = new UxPage(this.node, 'ShopRoster', ({ width, height, insets }) => shopRosterScreen(width, height, view, insets), (action) => {
            // 換頁：不關頁，只換 tiles 重畫（UxPainter 會放掉上一頁沒用到的圖）
            if (action === 'more' && view.paged) {
                pagedNo = (pagedNo + 1) % pagedPages.length;
                view.paged = { ...view.paged, tiles: tilesOf(pagedPages[pagedNo]), page: pagedNo };
                page.render();
                return;
            }
            page.hide();
            page.node.destroy();
            if (action.indexOf('person:') === 0) {
                this.enterScene(venueId);
                if (this.practiceSceneId === venueId) this.onAvatarTap(action.slice(7));
            }
            else if (action.indexOf('entry:') === 0) tapList[Number(action.slice(6))]?.();
            else if (action === 'enter') {
                this.rosterBypass = true;
                try { this.onBuildingTap(venueId); } finally { this.rosterBypass = false; }
            }
        });
        page.show();
        page.render();
    }

    /** 點店面：切到該場景（有底圖就顯示底圖、有練習熱區就出現）；沒有內容給一句提示 */
    private onVenueTap(sceneId: string): void {
        if (this.venueClosedNow(sceneId)) { this.showClosedLine(); return; }
        const r = this.service.switchTo(sceneId, { slot: slotOfSeq(this.slotSeq) - 1 });
        if (!r.ok) {
            this.sceneLineLabel.string = this.t('life.scene.underConstruction');
            this.sceneLineLabel.node.active = true;
            this.sceneLineBg.active = true;
            this.sceneLineLeft = 3;
            return;
        }
        this.onSwitched(r);
        this.greetShopkeeper(sceneId);
    }

    /** 大街上的店這時段打烊（openSlots 沒有這一時段）；街道本身與沒有資料的場景不算 */
    private venueClosedNow(sceneId: string): boolean {
        if (sceneId === STREET_SCENE_ID || this.cfg.venues.indexOf(sceneId) < 0) return false;
        if (!this.lifeData.scenes.scenes.some((s) => s.id === sceneId)) return false;
        return !isShopOpenAt(this.lifeData, sceneId, slotOfSeq(this.slotSeq));
    }

    /** 大街招牌：這時段打烊的店招牌變暗、掛小牌；開門就恢復（只在大街才有招牌，其他場景無作用） */
    private refreshSignClosed(): void {
        if (!this.signs || !this.cfg || !this.lifeData) return;
        this.longArt?.setClosed((id) => this.venueClosedNow(id));
        this.signs.setClosed(this.cfg.venues.filter((id: string) => this.venueClosedNow(id)));
    }

    /** 打烊提示：沿用既有鍵 life.pickplace.closed，走場景提示列 */
    private showClosedLine(): void {
        this.sceneLineLabel.string = this.t('life.pickplace.closed');
        this.sceneLineLabel.node.active = true;
        this.sceneLineBg.active = true;
        this.sceneLineLeft = 3;
    }

    /** 換時段後玩家還在店裡、店打烊：記下待回大街（不中斷任何面板） */
    private checkClosedAfterSlot(): void {
        if (this.practiceSceneId && this.venueClosedNow(this.practiceSceneId)) this.closedPending = true;
    }

    /** 打烊回大街：先等面板關完，顯示「打烊了」、倒數 1.5 秒，再回大街；倒數中又開面板就暫停回去 */
    private tickClosedLeave(dt: number): void {
        if (!this.closedPending && this.closedLeaveLeft <= 0) return;
        // 等待期間玩家自己離開，或店又開門了：不用再趕
        if (!this.practiceSceneId || !this.venueClosedNow(this.practiceSceneId)) { this.closedPending = false; this.closedLeaveLeft = 0; return; }
        if (this.closedPending && !this.anyOverlayOpen()) {
            this.closedPending = false;
            this.showClosedLine();
            this.closedLeaveLeft = 1.5;
        }
        if (this.closedLeaveLeft > 0) {
            if (this.anyOverlayOpen()) { this.closedLeaveLeft = 0; this.closedPending = true; return; }
            this.closedLeaveLeft -= dt;
            if (this.closedLeaveLeft <= 0) { this.closedLeaveLeft = 0; this.enterScene(STREET_SCENE_ID); }
        }
    }

    /** 有面板、對話、結親、劇情等疊層開著（開著時不把人趕回大街） */
    private anyOverlayOpen(): boolean {
        const panels = ['LifeCityPeople', 'LifeFindPage', 'LifeWorkSendPage', LIFE_PROFILE_PAGE, 'LifeWorksPanel', 'LifeCityMapPanel', 'LifeSkillPractice', LIFE_LETTERS_PAGE, 'ShopRoster', SHOP_PANEL, SHOP_GAME_PANEL,
            'GroceryShopPanel', 'CookingShopPanel', 'FigureStory', LIFE_WEEK_PAGE, HORSE_PANEL, STABLE_PANEL, MARKET_SELL_PANEL, LISTING_BOARD_PANEL, ENCOUNTER_PANEL, 'LifeTea'];
        return !!this.marketBoard || !!this.streetGift || !!this.workReward || !!this.marriagePage || !!this.weddingGuest || !!this.streetEncounter?.busy
            || !!this.social?.isPanelOpen() || panels.some((n) => this.node.getChildByName(n)?.active === true);
    }

    /** 大街返回鈕專用的完整清單：暫停清單（anyOverlayOpen）＋ 4 項（進店卡、每日街頭事件、導覽卡、信箱）。節慶／天氣／自動離街等暫停處不要用這個 */
    private backOverlayOpen(): boolean {
        return this.anyOverlayOpen() || this.mindPanelOpen()
            || ['ShopEntry', 'LifeStreetEventPanel', HOWTO_CARD_NODE].some((n) => this.node.getChildByName(n)?.active === true);
    }

    /** 返回鈕不離開大街、也不關的進行中流程（不進 anyOverlayOpen，免得改到找人鈕等別處）：節慶小遊戲（中途關會丟掉這局，無現成確認文字故不問）、轉盤選單、名片、劇情演出與跳過確認、確認框 */
    private backFlowBusy(): boolean {
        return this.festivalGame.busy || !!this.ring || !!this.ringAct || !!this.ringReply?.isValid || !!this.workActing || !!this.venueCard?.cardShown
            || !!this.storyZoom || !!this.story?.isPerforming() || this.slotSkipConfirmOpen()
            || this.node.children.some((c) => c.active && c.name.indexOf('UiPopup:') === 0);
    }

    /** 進店：店主說一句（沒有店主的店不說）；同一店主不重複最近 3 句 */
    private greetShopkeeper(venueId: string): void {
        const who = shopkeeperSpeaker(venueId);
        if (!who) return;
        const epoch = this.shopGreetEpoch;
        if (!this.shopLines) {
            this.shopLines = services().dialogue.passerbyLineSource(() => services().i18n.currentLocale, { maxLoaded: 2, recentLimit: 3 });
        }
        const lines = this.shopLines;
        lines.open();
        const show = (text: string | null): void => {
            if (epoch !== this.shopGreetEpoch || !text || !this.sceneLineLabel) return;
            this.sceneLineLabel.string = text;
            this.sceneLineLabel.node.active = true;
            this.sceneLineBg.active = true;
            this.sceneLineLeft = 4;
        };
        // 帶上聽話的人：未成年武將在場，店主不邀酒
        const speak = (listener = this.actors.find((a) => a.sceneId === venueId)): void => {
            const listenerId = listener ? this.realIdOfActor(listener.id) : undefined;
            void lines.line({ ...who, listenerId }, 'greet', 'normal').then(show);
        };
        // 武將在店裡先說，店主隔 2.5 秒後對他說（12/17 店主檔有這家店的句就用，沒有退回路人池）
        const generalLines = this.shopGeneralLines ?? (this.shopGeneralLines = services().dialogue.shopkeeperGeneralLineSource());
        const greetWith = (present: Actor): void => {
            show(this.nextChatLine(present));
            const sayToGeneral = (): void => {
                if (epoch !== this.shopGreetEpoch) return;
                void generalLines.line(this.realIdOfActor(present.id), venueId)
                    .then((text) => (text ? show(text) : speak(present)));
            };
            this.scheduleOnce(sayToGeneral, 2.5);
        };
        // 武將還在走進店裡：等他到位再用武將專屬句（不先出通用句）；最多等 6 秒，等不到才退回通用句
        const watch = (left: number): void => {
            if (epoch !== this.shopGreetEpoch) return;
            const present = this.actors.find((a) => a.arrived && a.sceneId === venueId);
            if (present) { greetWith(present); return; }
            const coming = this.actors.some((a) => !a.arrived && a.sceneId === venueId);
            if (coming && left > 0) { this.scheduleOnce(() => watch(left - 1), 0.5); return; }
            speak();
        };
        watch(12);
    }

    /** 換場景（離店或進別的店）：作廢還在等的店主台詞；離開大街時才釋放台詞檔 */
    private leaveShop(): void {
        this.shopGreetEpoch += 1;
    }

    private buildPlaceholder(): void {
        this.placeholder = makeBox(this.node, 'LifePlaceholder', new Color(58, 64, 82, 255));
        this.placeholder.on(Node.EventType.TOUCH_START, () => undefined);
        this.placeholder.on(Node.EventType.TOUCH_END, () => undefined);
        this.placeholderTitle = makeLabel(this.placeholder, 'Title', 44, new Color(255, 255, 255, 255));
        this.placeholderTag = makeLabel(this.placeholder, 'Tag', 36, new Color(255, 214, 120, 255));
        this.placeholderHint = makeLabel(this.placeholder, 'Hint', 26, new Color(190, 200, 220, 255));
        this.placeholder.active = false;
        this.sceneLineBg = makeBox(this.node, 'SceneLineBg', LABEL_BACKING_COLOR);
        this.sceneLineBg.active = false;
        this.sceneLineLabel = makeLabel(this.node, 'SceneLine', 30, new Color(255, 240, 190, 255));
        outlineLabel(this.sceneLineLabel);
        this.sceneLineLabel.node.active = false;
    }

    private buildDebugBar(): void {
        // 除錯鈕只在網址帶 ?lifeProto 開發旗標時顯示（與 LifeProtoEntry 同一條件），正式玩家看不到
        const devOn = lifeProtoDevFlagOn();
        const mk = (name: string, onTap: () => void): { box: Node; label: Label } => {
            const box = makeBox(this.node, name, new Color(70, 110, 170, 235));
            const label = makeLabel(box, 'Text', 24, new Color(255, 255, 255, 255));
            box.on(Node.EventType.TOUCH_END, onTap);
            return { box, label };
        };
        const a = mk('LifeDbgSlot', () => this.advanceSlot(true));
        const b = mk('LifeDbgSeason', () => this.advanceSeason());
        this.btnSlot = a.box;
        this.btnSlotLabel = a.label;
        this.btnSeason = b.box;
        this.btnSeasonLabel = b.label;
        a.box.active = devOn;
        b.box.active = devOn;
        // 生活技能練習熱區（PROG-2-10555）：人物所在的設施上可點，依資料檔配置
        this.practiceSpots = (practiceSpotsJson as unknown as { hotspots: PracticeSpot[] }).hotspots.map((spot) => {
            // 實心木牌：半透明色塊在淺色底圖上看不清字
            const node = makeBox(this.node, 'LifePractice_' + spot.id, new Color(120, 82, 46, 240));
            if (PRACTICE_SPOT_ICON) {
                const art = this.streetArt();
                applyPracticeSpotIcon(node, spot.skillId, (path, cb) => resources.load(path, SpriteFrame, (err, frame) => {
                    if (!err && frame) art.hold(frame);
                    cb(err, frame);
                }));
            }
            const label = makeLabel(node, 'Text', 22, new Color(255, 240, 190, 255));
            label.string = this.t(spot.labelKey);
            node.active = false;
            // 觸控範圍另用透明子節點（至少 44 CSS px），木牌外觀不變
            const hit = newUiNode('Hit', node);
            // 雜貨鋪熱區先開三分頁面板；做豆腐改在面板的「練手藝」分頁（PROG-2-11275）
            hit.on(Node.EventType.TOUCH_END, (e?: EventTouch) => {
                if (this.tapFigureUnder(e)) return;
                this.openSpot(spot);
            });
            return { node, label, spot, hit };
        });
        this.buildSpotListButton();
        this.refreshWalletHud();
        const sbox = newUiNode('LifeStats', this.node);
        sbox.active = devOn;
        this.statsLabel = makeLabel(sbox, 'Text', 20, new Color(255, 255, 255, 235), 'left');
        sbox.active = SHOW_DEBUG_STATS;
    }

    // ───────────────────────────── 武將 ─────────────────────────────

    private spawnActors(): void {
        this.viewSnapSec = 1.5;
        const cfg = this.cfg;
        const ids = this.states.map((s) => s.generalId);
        ids.forEach((id, i) => {
            const view = this.headPool.acquire();
            if (!view) return;
            for (const n of [view.root, view.shadow, view.head]) n.layer = this.worldNode.layer;
            view.seed = (i + 1) * 7919 + 13;
            view.focusDistance = i;
            view.setup(hexToColor(cfg.headColors[i % cfg.headColors.length]), this.layout.headH);
            // 色塊占位小人不顯示：全身圖載入後（applyActorFigure）才現身；沒有全身圖的一直不站出來
            view.root.active = false;
            this.actorLayer.addChild(view.root);
            const handle = this.anim.register(view);
            if (handle === INVALID_HANDLE) {
                this.headPool.release(view);
                return;
            }
            this.anim.play(handle, 'idle');
            const symId = this.symbols.system.addHead({ x: 0, y: 0, size: this.layout.headH, activity: null, seed: id });
            this.actors.push({
                id, index: i, view, handle, symId, walker: createWalker(0, 0), sceneId: '', cellIndex: 0,
                activity: null, arrived: true, clip: 'idle', dir: 1, figure: this.figurePathOf(id), yard: null,
            });
            // 全身圖改按需載入（syncStreetFigures）：spawn 時不先載
        });
        // 兩人聊天符號：最多每個場景一個，預留池（想同時有幾組由人數決定）
        this.maxPairs = Math.floor(this.actors.length / 2);
    }

    /** 依快照決定每個人站哪個場景；initial＝直接站定，之後＝走過去 */
    private applySnapshot(initial: boolean): void {
        const snap = this.snapshot;
        if (!snap) return;
        const slot = slotOfSeq(this.slotSeq);
        const byScene: Record<string, Actor[]> = {};
        for (const a of this.actors) {
            const sceneId = this.venueChoiceOf(a.id, snap) ?? this.cfg.venues[0];
            if (sceneId === PILOT_HOME_SCENE) { this.sendHome(a, initial); continue; }
            const cell = cellOf(this.layout, sceneId) ?? this.layout.cells[0];
            const sid = cell.sceneId;
            (byScene[sid] = byScene[sid] ?? []).push(a);
        }
        const spots = this.streetSpots(this.actors.map((a) => ({
            id: a.id, sceneId: Object.keys(byScene).find((sid) => byScene[sid].indexOf(a) >= 0) ?? a.sceneId, shown: !!a.figure,
        })));
        for (const sid of Object.keys(byScene)) {
            const group = byScene[sid].slice().sort((x, y) => (x.id < y.id ? -1 : 1));
            const cell = cellOf(this.layout, sid)!;
            group.forEach((a, gi) => {
                const p = spots[a.id] ?? standPoint(cell.yard, this.layout.headH, gi, group.length, a.id);
                a.yard = spots[a.id]?.yard ?? null;
                const moved = a.sceneId !== sid;
                a.sceneId = sid;
                a.cellIndex = cell.index;
                if (initial) {
                    a.walker = createWalker(p.x, p.y);
                    a.arrived = true;
                } else if (moved) {
                    setWalkTarget(a.walker, p.x, p.y);
                    a.arrived = false;
                } else if (spots[a.id] && !this.streetBandOn) {
                    setWalkTarget(a.walker, p.x, p.y); // 有人來去後重新散開，免得疊在一起
                }
                const act = activityOf(this.cfg, sid, slot, this.adultActor(a.id));
                if (a.arrived) this.setActivity(a, act);
                else this.setActivity(a, null);
                syncCommandMarker(a.view.root, venueCommands.venueOf(a.id) !== null, this.layout.headH, this.bodyH(a) * 0.9);
            });
        }
        this.refreshPairs();
    }

    private pilotSeason(): number {
        try { return this.absSeason(); } catch { return this.quarter; /* 開發原型沒有存檔服務 */ }
    }

    /** 讀檔起始日偏移（生活日數）：用已存的本季打工次數；沒有存檔服務就是 0 */
    private startDayOffset(): number {
        try {
            const session = services().session;
            const t = session.gameTime;
            return pilotStartDayOffset(session.lifeWorkQuota, seasonKeyOf(t.currentYear, t.currentSeason));
        } catch { return 0; }
    }

    /** 試行武將這時段照作息該在的店；其他人、占用中、注入行程時回 undefined */
    private pilotVenueOf(id: string, snap: LifeSnapshot | null, meetOnly = false): string | undefined {
        const c = snap?.choices[id];
        if (!snap || !c || c.reason === 'occupied' || this.opts.schedule || !pilotRoutinesOf(PILOT, this.realIdOfActor(id)).length) return undefined;
        // 碰面時段只有指定武將壓過打工與社交改道
        return meetOnly && (!pilotHeroOf(PILOT, this.realIdOfActor(id)) || slotOfSeq(snap.slotSeq) !== pilotMeetSlot(PILOT, this.pilotSeason(), dayOfSeq(snap.slotSeq))) ? undefined : c.sceneId;
    }

    /** 試行武將閒著時隔一陣子做自己的招牌動作與表情 */
    private stepPilotMoods(dt: number): void {
        this.pilotMoodWait -= dt;
        if (this.pilotMoodWait > 0) return;
        this.pilotMoodWait = PILOT_MOOD_EVERY_SEC;
        for (const a of this.actors) {
            const hero = pilotHeroOf(PILOT, this.realIdOfActor(a.id));
            if (!hero || !a.view.root.active || this.gestures[a.id] || hasLifeBubble(a.view.root)) continue;
            this.startGesture(a, hero.clip, hero.emote as CityEmote, PILOT_MOOD_SEC);
        }
    }

    /** 每幀會問，記起來；年齡只在換季時變，大街換季會重開 */
    private readonly adultCache = new Map<string, boolean>();

    private adultActor(lifeId: string): boolean {
        let adult = this.adultCache.get(lifeId);
        if (adult === undefined) {
            adult = isAdultId(this.realIdOfActor(lifeId));
            this.adultCache.set(lifeId, adult);
        }
        return adult;
    }

    /** 作息範本要看的現況；讀不到的項目留空（不觸發改道） */
    private routineFactsOf(lifeId: string): RoutineFacts {
        const realId = this.realIdOfActor(lifeId);
        const facts: RoutineFacts = {
            age: (generalsJson as unknown as { id: string; age?: number }[]).find((g) => g.id === realId)?.age,
            archetype: (scheduleJson as unknown as { generals: Record<string, { archetype?: string }> }).generals[lifeId]?.archetype,
            lowMood: (this.states.find((s) => s.generalId === lifeId)?.mood ?? 0) < 0,
        };
        try {
            const session = services().session;
            facts.age = session.actualAgeOf(realId) ?? facts.age; // 少年版、子女用名冊年齡，不是成年模板
            facts.rain = mapWeatherRains(this.weatherState(), new Date(), typeof location === 'undefined' ? null : location.search);
            facts.lowMood = facts.lowMood || session.mindMoodOf(realId) === 'LOW';
            const season = this.absSeason();
            const events = session.lifeFileOf(realId).events.filter((e) => e.season === season);
            facts.quarrel = events.some((e) => e.type === 'quarrel');
            facts.sworn = events.some((e) => e.type === 'sworn');
        } catch { /* 開發原型沒有存檔服務 */ }
        return facts;
    }

    /** 收工回家：人不在街上也不在店裡（syncStreetFigures 會收掉全身圖） */
    private sendHome(a: Actor, initial: boolean): void {
        a.sceneId = PILOT_HOME_SCENE;
        a.arrived = true;
        a.yard = null;
        if (initial) {
            const p = standPoint(this.layout.cells[0].yard, this.layout.headH, 0, 1, a.id);
            a.walker = createWalker(p.x, p.y);
        }
        this.setActivity(a, null);
    }

    /** 武將這時段要去的店：玩家指令 > 低需求走店 > 原本 snapshot 選擇（兩處讀取都走這裡） */
    private venueChoiceOf(id: string, snap: LifeSnapshot | null): string | undefined {
        if (this.goneHome.has(id) && venueCommands.venueOf(id) === null && !this.duty.on.has(id)) return PILOT_HOME_SCENE;
        const scene = venueCommands.venueOf(id) ?? this.pilotVenueOf(id, snap, true) ?? this.duty.on.get(id)?.sceneId ?? this.social?.venueOverrideOf(id) ?? this.pilotVenueOf(id, snap) ?? (this.streetFillSet.has(id) ? STREET_SCENE_ID : undefined)
            ?? offDutyScene(this.duty, id, this.scheduleProvider.sceneOf(snap, id), STREET_SCENE_ID);
        return scheduledSceneFor(scene, !isAdultId(this.realIdOfActor(id)), STREET_SCENE_ID);
    }

    private duty: DutyBoard = EMPTY_DUTY;

    /** 這時段因為店滿收工的人（改道與大街補位算完才決定） */
    private goneHome = new Set<string>();

    private refreshGoneHome(): void {
        const snap = this.snapshot;
        if (!snap || this.opts.schedule) return;
        const slot = slotOfSeq(this.slotSeq);
        this.goneHome = new Set(planGoHome({
            ids: this.actors.map((a) => a.id),
            venueOf: (id) => this.venueChoiceOf(id, snap) ?? this.cfg.venues[0],
            exempt: (id) => venueCommands.venueOf(id) !== null || this.duty.on.has(id),
            capacityOf: (sceneId) => {
                const scene = this.lifeData.scenes.scenes.find((s) => s.id === sceneId);
                return scene && pilotCapacityOf(sceneId, slot, scene.capacity);
            },
            street: STREET_SCENE_ID,
            season: this.pilotSeason(),
            realIdOf: (id) => this.realIdOfActor(id),
        }));
    }

    /** 打工表（進街與換時段各算一次）：當班的人去上班的店；這裡不發錢，領錢只走「來打工」 */
    private refreshDuty(): void {
        if (!this.opts.roster) return;
        const lifeIdOf = new Map(this.actors.map((a) => [this.realIdOfActor(a.id), a.id]));
        const ages = generalsJson as unknown as { id: string; age?: number }[];
        this.duty = planDuty(Array.from(lifeIdOf, ([realId, lifeId]) => ({ lifeId, realId })), {
            seasonIndex: this.absSeason(),
            dayKey: Math.floor(this.slotSeq / SLOTS_PER_DAY),
            slot: slotOfSeq(this.slotSeq),
            awayOf: (realId) => {
                const session = services().session;
                const at = whereaboutsOf(realId, session.occupancyHost.service.query(realId), session.gameTime.totalSeasonsElapsed, Date.now(), session.travel);
                return at.kind === 'academy' ? 'academy' : at.away ? 'away' : 'none';
            },
            moodOf: (realId) => this.states.find((s) => s.generalId === lifeIdOf.get(realId))?.mood ?? 0,
            ageOf: (realId) => ages.find((g) => g.id === realId)?.age ?? Number.POSITIVE_INFINITY,
        }, (sceneId) => sceneId !== STREET_SCENE_ID && !!cellOf(this.layout, sceneId) && !this.venueClosedNow(sceneId), this.duty);
    }

    /** 店內頭上的工作圖：只有在自己當班的店、而且圖存在才有 */
    private dutyIconOf(lifeId: string, venueId: string): string | undefined {
        const post = this.duty.on.get(lifeId);
        if (post?.sceneId !== venueId) return undefined;
        const path = shiftIconPath(post.skillId);
        return resources.getInfoWithPath(`${path}/texture`, Texture2D) !== null ? path : undefined;
    }

    /** 人際選單／需求條不能和既有面板、首訪流程、抓取操作疊在一起；allowTalk＝說話頁不算（點武將時需求條與說話頁同時出現） */
    private socialBlocked(allowTalk: boolean): boolean {
        const panels = ['LifeCityPeople', 'LifeFindPage', 'LifeWorkSendPage', LIFE_PROFILE_PAGE, 'LifeWorksPanel', 'LifeCityMapPanel', 'LifeSkillPractice', LIFE_LETTERS_PAGE, SHOP_PANEL, SHOP_GAME_PANEL, MARKET_SELL_PANEL, LISTING_BOARD_PANEL, ENCOUNTER_PANEL, HORSE_PANEL, STABLE_PANEL];
        const visit = this.opts.visit;
        return isSocialBlocked({
            overlayOpen: !!this.marriagePage || !!this.weddingGuest || !!this.streetEncounter?.busy
                || panels.some((n) => this.node.getChildByName(n)?.active === true),
            firstVisitActive: !!this.escortActor || (!!visit && (visit.phase === 'escort' || visit.phase === 'searching')),
            grabbing: this.grab.phase !== 'idle' || !!this.grabbedActor,
            offStreet: !!this.practiceSceneId && this.practiceSceneId !== STREET_SCENE_ID,
        });
    }

    private buildSocialHost(): void {
        this.social = new LifeStreetSocialHost({
            parent: this.node,
            t: this.t,
            nameOf: (id) => this.nameOf(id),
            realIdOf: (id) => this.realIdOfActor(id),
            presentLifeIds: () => this.actors.map((a) => a.id),
            actorRoot: (id) => this.actors.find((a) => a.id === id)?.view.root ?? null,
            headH: () => this.layout.headH,
            isBlocked: () => this.socialBlocked(false),
            isBlockedForNeeds: () => this.socialBlocked(true),
            menuOpen: () => !!this.ring,
            corner: () => this.cornerRects(),
        });
        this.social.layout(this.w, this.h);
    }

    /** 大街補位（進街與換時段各算一次）：街上不到 5 位才從店裡抓回有圖的人；之後同一時段不動 */
    private refreshStreetFill(): void {
        this.streetFillSet = new Set<string>();
        this.goneHome = new Set<string>();
        this.refreshDuty();
        const snap = this.snapshot;
        if (!snap || !this.opts.roster) { this.refreshGoneHome(); return; }
        const figured = new Set(this.actors.filter((a) => !!a.figure).map((a) => a.id));
        const max = this.isStreetPortrait() ? STREET_FILL_PORTRAIT_TARGET : STREET_FILL_LANDSCAPE_TARGET;
        const add = streetFillIds(this.actors.map((a) => a.id), (id) => this.venueChoiceOf(id, snap) ?? this.cfg.venues[0],
            // 社交改道去店裡的人抓不回來（覆寫順序在補位之前），不列入可補名單
            (id) => figured.has(id) && !this.duty.on.has(id) && this.pilotVenueOf(id, snap) === undefined && (this.social?.venueOverrideOf(id) ?? STREET_SCENE_ID) === STREET_SCENE_ID, STREET_SCENE_ID, max);
        add.forEach((id) => this.streetFillSet.add(id));
        this.refreshGoneHome();
    }

    // ───────────────────────────── 武將自己過日子 ─────────────────────────────

    private rosterPersonalityOf(lifeId: string): string | undefined {
        try { return services().session.roster.find((g) => g.id === this.realIdOfActor(lifeId))?.personality?.type; } catch { return undefined; }
    }

    private buildStoryHost(): void {
        this.story?.dispose();
        const find = (id: string): Actor | undefined => this.actors.find((a) => a.id === id);
        this.story = new LifeStoryHost({
            voiceLine: (speaker, partner, turn) => this.duoLine(speaker, partner, turn),
            tr: (key, fallback) => this.tr(key, fallback),
            actors: () => this.actors.map((a): StoryHostActor => ({
                lifeId: a.id,
                realId: this.realIdOfActor(a.id),
                sceneId: a.sceneId,
                root: a.view.root,
                busy: !a.figure || !a.arrived || a === this.grabbedActor || a === this.escortActor || this.streetOverflow.has(a.id) || a.id === this.insideId || a.sceneId === PILOT_HOME_SCENE,
                onStage: a.view.root.active && a !== this.grabbedActor && a !== this.escortActor && !this.streetOverflow.has(a.id) && a.id !== this.insideId,
                arrived: a.arrived,
                rawPersonality: this.rosterPersonalityOf(a.id),
                mood: this.states.find((s) => s.generalId === a.id)?.mood ?? 0,
                needs: this.social?.needsOf(a.id) ?? { hunger: 100, sleep: 100, fun: 100, social: 100 },
            })),
            openScenes: () => this.cfg.venues.filter((id: string) => !this.venueClosedNow(id)),
            // 能跳過時段的條件（沒有疊層、劇情、小遊戲、練習、彈窗、抓人、奇遇、首訪、確認頁）＋人在大街或店內
            watching: () => this.built && !!this.practiceSceneId && canWatchStory(this.slotSkipState()),
            openingState: () => ({
                clear: this.built && !!this.practiceSceneId && !this.isShopInterior() && canWatchStory(this.slotSkipState(true)),
                escorting: !!this.escortActor || this.opts.visit?.phase === 'escort',
            }),
            bringOnStage: (count) => this.actors
                .filter((a) => !!a.figure && !a.view.root.active && a !== this.grabbedActor && a !== this.escortActor && a.sceneId !== STREET_SCENE_ID && a.sceneId !== PILOT_HOME_SCENE)
                .slice(0, count)
                .forEach((a) => this.storyWalkTo(a, STREET_SCENE_ID)),
            interrupted: (ids) => !!this.streetGift || !!this.marriagePage || !!this.weddingGuest
                || this.node.getChildByName('FigureStory')?.active === true
                || (!!this.grabbedActor && ids.indexOf(this.grabbedActor.id) >= 0) || this.grab.phase !== 'idle',
            season: () => this.absSeason(),
            slotSeq: () => this.slotSeq,
            affinityOf: (a, b) => services().session.pairAffinity(a, b),
            relationOf: (a, b) => this.theaterBonds().bondOf(a, b)
                ?? theaterRelationFromAffinity(services().session.pairAffinity(a, b)),
            killKinOf: (a, b) => this.theaterBonds().killKin(a, b)
                || services().session.pairAffinity(a, b) <= -60,
            applyFriendship: (id, a, b) => { services().session.applyFriendshipAction(id, a, b); },
            purseOf: (id) => { const e = services().session.economySlice; return e ? e.personalGold[id] ?? 0 : null; },
            readStory: () => services().session.lifeStory,
            recordStory: (h) => services().session.recordLifeStory(h),
            lordLayer: () => this.lordLayer(),
            nameOf: (id) => this.nameOf(id),
            stage: {
                begin: (a, b, zoom) => this.beginStoryStage(find(a), find(b), zoom),
                react: (id, kind) => { const h = this.storyHold[id]; if (h) { h.react = kind; h.reactT = 0; } },
                end: (partWays) => this.endStoryStage(partWays),
            },
            addMood: (lifeId, delta) => {
                const st = this.states.find((s) => s.generalId === lifeId);
                if (st) st.mood = clampMood((st.mood ?? 0) + delta);
            },
            walkTo: (lifeId, sceneId) => this.storyWalkTo(find(lifeId), sceneId),
            bodyH: (lifeId) => { const a = find(lifeId); return a ? this.bodyH(a) : 0; },
            headH: () => this.layout.headH,
        });
    }

    /** 有戲可看的地方：打烊的店、店內畫面（小人收起，演了看不到）不算；目前場景只算人在畫面上的，排第一，再來大街 */
    private showSpots(): { sceneId: string; leadLifeId: string }[] {
        const rank = (id: string): number => (id === this.practiceSceneId ? 0 : id === STREET_SCENE_ID ? 1 : 2);
        const here = this.practiceSceneId;
        const onStage = (this.story?.theaterSpots(true) ?? []).filter((s) => s.sceneId === here);
        const away = (this.story?.theaterSpots(false) ?? []).filter((s) => s.sceneId !== here);
        return onStage.concat(away)
            .filter((s) => s.sceneId === STREET_SCENE_ID || (!sceneArtPath(s.sceneId) && !this.venueClosedNow(s.sceneId)))
            .sort((a, b) => rank(a.sceneId) - rank(b.sceneId));
    }

    private noShowHint(): void {
        services().event.emit('SHOW_TOAST', { message: this.tOrZh('life.theater.none', '現在沒有戲可看'), duration: 2 });
    }

    /** 看戲：leadLifeId 有給就去他那裡，沒給挑第一個有戲的地方 */
    private watchShow(leadLifeId?: string): void {
        // 先收掉疊著的來信等頁面：沒戲可看也要回到畫面看得到提示，不能停在來信頁
        this.closeFindStack();
        const spots = this.showSpots();
        const spot = spots.filter((s) => s.leadLifeId === leadLifeId)[0] ?? spots[0];
        if (!spot) { this.noShowHint(); return; }
        // 看戲過去時不開奇遇面板，不然面板蓋住、戲演不起來
        if (spot.sceneId !== this.practiceSceneId && !this.visitLife(spot.leadLifeId, true, spot.sceneId)) return;
        this.pendingShow = { sceneId: spot.sceneId, left: 4 };
    }

    /** 每半秒：有可看的一週劇情、劇中人在目前場景且沒有「有戲」泡泡時，掛「有故事」 */
    private tickLifeWeek(dt: number): void {
        this.lifeWeekWait -= dt;
        if (this.lifeWeekWait > 0 || !this.built || !this.opts.visit) return;
        this.lifeWeekWait = 0.5;
        void this.lifeWeek.load();
        const week = this.lifeWeek.isOpen || this.showBadge
            ? null : this.lifeWeek.available(this.actors.map((x) => this.realIdOfActor(x.id)));
        const cast = week ? Object.keys(week.cast).map((k) => week.cast[k].generalId) : [];
        const a = canWatchStory(this.slotSkipState())
            ? this.actors.find((x) => x.arrived && x.sceneId === this.practiceSceneId && cast.indexOf(this.realIdOfActor(x.id)) >= 0)
            : undefined;
        const key = week && a ? `${week.id}|${a.id}|${this.practiceSceneId}` : '';
        if (key === this.lifeWeekBadgeOn && (!key || this.lifeWeekBadge?.isValid)) return;
        this.lifeWeekBadgeOn = key;
        if (this.lifeWeekBadge?.isValid) this.lifeWeekBadge.destroy();
        this.lifeWeekBadge = null;
        if (!week || !a) return;
        const u = unitOf(this.w, this.h);
        this.lifeWeekBadge = theaterBadge(a.view.root, this.tOrZh('ui.life_week.badge', LIFE_WEEK_ZH_TEXT['ui.life_week.badge']), this.bodyH(a) + 27 * u, u, () => {
            this.pageClosers[LIFE_WEEK_PAGE] = () => this.lifeWeek.close();
            this.lifeWeek.open(this.node, week);
            this.refreshFindButton();
        }, STREET_BADGE_SCALE);
    }

    /** 每幀：接手待演的戲；每半秒更新目前場景的「有戲」泡泡 */
    private tickShowEntry(dt: number): void {
        const story = this.story;
        if (!story || !this.opts.visit) return;
        const want = this.pendingShow;
        if (want) {
            want.left -= dt;
            if (this.practiceSceneId === want.sceneId && story.playTheater(want.sceneId)) this.pendingShow = null;
            else if (want.left <= 0) { this.pendingShow = null; this.noShowHint(); }
        }
        this.showBadgeWait -= dt;
        if (this.showBadgeWait > 0 && !story.isPerforming()) return;
        this.showBadgeWait = 0.5;
        const spot = !story.isPerforming() && canWatchStory(this.slotSkipState())
            ? story.theaterSpots(true).filter((s) => s.sceneId === this.practiceSceneId)[0] : undefined;
        const a = spot ? this.actors.find((x) => x.id === spot.leadLifeId) : undefined;
        const key = a ? `${a.id}|${this.practiceSceneId}` : '';
        if (key === this.showBadgeKey && (!a || this.showBadge?.isValid)) return;
        this.showBadgeKey = key;
        if (this.showBadge?.isValid) this.showBadge.destroy();
        this.showBadge = null;
        if (!a) return;
        const u = unitOf(this.w, this.h);
        this.showBadge = theaterBadge(a.view.root, this.tOrZh('life.theater.has_show', '有戲'), this.bodyH(a) + 27 * u, u,
            () => this.watchShow(a.id), STREET_BADGE_SCALE);
    }

    private theaterBondCache: { seq: number; src: ReturnType<ReturnType<typeof services>['session']['lifeTheaterBonds']> } | null = null;
    /** 短劇挑戲時會逐對查關係，身分紀錄每個時段取一次 */
    private theaterBonds(): ReturnType<ReturnType<typeof services>['session']['lifeTheaterBonds']> {
        if (this.theaterBondCache?.seq !== this.slotSeq) this.theaterBondCache = { seq: this.slotSeq, src: services().session.lifeTheaterBonds() };
        return this.theaterBondCache.src;
    }

    /** 主公插手吵架的版面：只在大街（非店內）、畫面已建好時給；avoid 含找人鈕與其他浮層，三選一不可蓋住 */
    private lordLayer(): { node: Node; w: number; h: number; avoid: FindRect[] } | null {
        if (!this.built || this.isShopInterior()) return null;
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        return { node: this.node, w: this.w, h: this.h, avoid: [...this.findAvoid, { x: find.x, y: find.y, w: find.w, h: find.h }] };
    }

    /** 小劇場：兩人走到畫面中間（三選一上方）面對面；只在大街。回傳兩人站定範圍（畫面座標） */
    private beginStoryStage(a: Actor | undefined, b: Actor | undefined, zoom = true): FindRect | null {
        const layer = this.lordLayer();
        if (!a || !b || !layer) return null;
        this.endStoryStage();
        const panel = layoutLordChoice(this.w, this.h, layer.avoid).panel;
        const camK = this.camK();
        const screenY = Math.min(this.h * 0.04, Math.max(((a.walker.y + b.walker.y) / 2) * camK + this.camY, panel.y + panel.h + 4));
        const y = (screenY - this.camY) / camK;
        const bodyH = this.streetBandOn ? streetFigureHeight(this.h, this.isStreetPortrait(), y) : this.layout.headH * 2;
        const gap = bodyH * STAGE_GAP_BODY;
        const lo = (-this.w / 2 - this.panX) / camK + gap;
        const hi = (this.w / 2 - this.panX) / camK - gap;
        const cx = Math.max(lo, Math.min(hi, (a.walker.x + b.walker.x) / 2));
        const pair = a.walker.x <= b.walker.x ? [a, b] : [b, a];
        // 招呼、手邊小動作會蓋過站位：兩人與站在場子裡的路人都先收掉，才走得開
        for (const x of this.actors) {
            if (x !== a && x !== b && Math.abs(x.walker.x - cx) > gap * 1.5) continue;
            delete this.greeting[x.id];
            if (this.gestures[x.id]) this.endGesture(x.id);
        }
        if (this.insideId === a.id) this.setInside(a, false);
        if (this.insideId === b.id) this.setInside(b, false);
        pair.forEach((p, i) => {
            const dir = i === 0 ? 1 : -1;
            this.storyHold[p.id] = { x: cx - dir * gap / 2, y, dir, left: 1.2, react: null, reactT: 0, homeX: p.walker.x, homeY: p.walker.y };
        });
        this.firstGuideAcc = 0.5; // 下一幀就收教學條
        if (zoom) {
            this.storyZoom = { x: cx, y, t: 0 };
            this.layoutSlotSkip();
        }
        const k = zoom ? this.storyK() : camK;
        const screenX = zoom ? cx * k + this.storyCamX(cx) : cx * camK + this.panX;
        return { x: screenX - gap * 1.2 * k, y: y * camK + this.camY - bodyH * 0.15 * k, w: gap * 2.4 * k, h: bodyH * 2.1 * k };
    }

    private endStoryStage(partWays = false): void {
        const held = this.actors.filter((a) => !!this.storyHold[a.id]).sort((a, b) => a.walker.x - b.walker.x);
        // 吵完架：左邊的往左、右邊的往右，走的方向就是背對對方
        const apart = partWays && this.streetBandOn && held.length === 2
            ? this.motionField() : null;
        held.forEach((a, i) => {
            const hold = this.storyHold[a.id];
            if (a === this.grabbedActor) return;
            if (apart) {
                const x = a.walker.x + (i === 0 ? -1 : 1) * apart.bodyW(a.walker.y) * 2.5;
                setWalkTarget(a.walker, Math.max(apart.x0, Math.min(apart.x1, x)), a.walker.y);
            } else {
                setWalkTarget(a.walker, hold.homeX, hold.homeY);
            }
        });
        this.storyHold = Object.create(null);
        if (this.storyZoom) {
            this.storyZoom = null;
            this.placeWorld();
            this.layoutSlotSkip();
        }
    }

    /** 小劇場拉近後世界層的水平位置：兩人置中 */
    private storyCamX(x: number): number {
        return storyCameraX(x, this.storyK(), Math.max(this.w, this.worldW), this.w);
    }

    private stepStoryZoom(dt: number): void {
        const z = this.storyZoom;
        if (!z) return;
        z.t = Math.min(1, z.t + dt / 0.6);
        const camK = this.camK();
        const k = camK + (this.storyK() - camK) * z.t;
        this.worldNode.setScale(k, k, 1);
        this.worldNode.setPosition(this.panX + (this.storyCamX(z.x) - this.panX) * z.t, this.camY - z.y * (k - camK), 0);
    }

    private stepStoryHold(a: Actor, hold: StoryHold, dt: number): void {
        const moving = hold.left > 0;
        if (moving) {
            const k = Math.min(1, dt / hold.left);
            a.walker.x += (hold.x - a.walker.x) * k;
            a.walker.y += (hold.y - a.walker.y) * k;
            hold.left -= dt;
        }
        const clip = moving ? 'walk' : 'idle';
        if (a.clip !== clip) { a.clip = clip; this.anim.play(a.handle, clip); }
        const dir = moving && Math.abs(hold.x - a.walker.x) > 1 ? (hold.x < a.walker.x ? -1 : 1) : hold.dir;
        if (a.dir !== dir) { a.dir = dir as typeof a.dir; this.anim.setFacing(a.handle, a.dir); }
        const bodyH = this.bodyH(a);
        let ox = 0;
        let oy = 0;
        if (hold.react && hold.reactT < 0.8) {
            hold.reactT += dt;
            if (hold.react === 'shake') ox = Math.sin(hold.reactT * 40) * bodyH * 0.05;
            else oy = Math.abs(Math.sin(hold.reactT * 10)) * bodyH * 0.14;
        }
        a.view.root.setPosition(a.walker.x + ox, a.walker.y + oy, 0);
        a.view.setFullBodyHeight(bodyH);
        this.symbols.system.move(a.symId, a.walker.x, a.walker.y + bodyH + this.layout.headH * 0.45, this.headIconH(a));
    }

    /** 劇情走位：沿用 applySnapshot 的走法（走過去、不瞬移）；沒有這個場景的格子回 false */
    private storyWalkTo(a: Actor | undefined, sceneId: string): boolean {
        const cell = a ? cellOf(this.layout, sceneId) : null;
        if (!a || !cell) return false;
        if (a.sceneId === cell.sceneId) return true;
        // 走掉會讓大街少於目標人數：留在原地講
        const onStreet = this.actors.filter((x) => !!x.figure && x.sceneId === STREET_SCENE_ID).length;
        const target = this.isStreetPortrait() ? STREET_FILL_PORTRAIT_TARGET : STREET_FILL_LANDSCAPE_TARGET;
        if (this.streetBandOn && a.sceneId === STREET_SCENE_ID && !canLeaveStreet(onStreet, target)) return true;
        a.sceneId = cell.sceneId;
        a.cellIndex = cell.index;
        const spots = this.streetSpots(this.actors.map((x) => ({ id: x.id, sceneId: x.sceneId, shown: !!x.figure })));
        const p = spots[a.id] ?? standPoint(cell.yard, this.layout.headH, 0, 1, a.id);
        a.yard = spots[a.id]?.yard ?? null;
        setWalkTarget(a.walker, p.x, p.y);
        a.arrived = false;
        this.setActivity(a, null);
        if (this.isShopInterior()) { this.refreshVenueFigures(); this.refreshAvatarColumn(); }
        return true;
    }

    /** 點小人：另外顯示一句「為什麼」（最近一件事或正在做的事的原因）；沒有就不顯示 */
    private showStoryWhy(a: Actor): void {
        const text = this.story?.whyLineFor(a.id, this.realIdOfActor(a.id));
        if (text) services().event.emit('SHOW_TOAST', { message: `${this.nameOf(a.id)}：${text}`, duration: 3 });
    }

    /** 唯讀：目前演出階段與最近 10 件事（驗收用） */
    public debugStory(): { phase: string; recent: Array<{ id: string; kind: string; weight: string; actorId: string; targetId: string | null; outcome: string; sceneId: string; reason: string; causeId: string | null; atSec: number }> } {
        return this.story?.debugView() ?? { phase: 'off', recent: [] };
    }

    /** 只給開發測試：立即排一件小事或大事；沒有合適的事回 false */
    public debugStoryFire(weight: LifeHappeningWeight): boolean {
        return this.story?.fireNow(weight) ?? false;
    }

    /** 只給開發測試：直接排一對吵架（quarrel）或和好（reconcile），不靠隨機；大街上沒有兩個不忙的人回 false */
    public debugStoryPair(kind: 'quarrel' | 'reconcile'): boolean {
        return this.story?.fireDebugPair(kind) ?? false;
    }

    /** 只給開發測試：替正在等的主公插手三選一直接選（stop／watch／fan）；沒有在等回 false */
    public debugLordPick(choice: 'stop' | 'watch' | 'fan'): boolean {
        if (!this.story?.isLordPending()) return false;
        this.story.resolveLord(choice);
        return true;
    }

    /** 換時段：需求衰減、低需求者改去對應店、到店回升（snapshot 已算好、尚未套用時呼叫） */
    private planSocialSlot(): void {
        const snap = this.snapshot;
        if (!this.social || !snap) return;
        const venues = this.cfg.venues;
        const scenes = this.lifeData.scenes.scenes
            .filter((sc) => venues.indexOf(sc.id) >= 0)
            .map((sc) => ({ id: sc.id, capacity: sc.capacity, openSlots: sc.openSlots }));
        this.social.planSlot(
            this.actors.map((a) => {
                const baseVenue = this.scheduleProvider.sceneOf(snap, a.id) ?? venues[0];
                // 原本就排在大街或已回家的人這時段不改道
                return { id: a.id, baseVenue, ordered: venueCommands.venueOf(a.id) !== null || baseVenue === STREET_SCENE_ID || baseVenue === PILOT_HOME_SCENE };
            }),
            scenes, slotOfSeq(this.slotSeq), `${this.quarter}:${this.slotSeq}`,
        );
    }

    private setActivity(a: Actor, activity: string | null): void {
        // 閒置的「三個彈跳小白點」不顯示：畫面乾淨
        if (activity === 'idle') activity = null;
        if (a.activity === activity) return;
        a.activity = activity;
        // 還沒有真頭像（色塊已隱藏）的人不冒符號，否則符號零件會單獨浮在畫面上
        this.symbols.system.setHeadActivity(a.symId, a.view.root.active ? activity : null);
    }

    private refreshPairs(): void {
        for (const p of this.pairIds) this.symbols.system.remove(p.id);
        this.pairIds = [];
        const slot = slotOfSeq(this.slotSeq);
        const scenes: Record<string, string> = {};
        for (const a of this.actors) if (a.arrived && a.view.root.active) scenes[a.id] = a.sceneId;
        const counts = countByScene(scenes);
        for (const sid of Object.keys(counts)) {
            if (counts[sid] < 2 || this.pairIds.length >= this.maxPairs) continue;
            if (activityOf(this.cfg, sid, slot, true) !== this.cfg.defaultActivity) continue; // 這裡只問場景有沒有事做
            const group = this.actors.filter((a) => a.arrived && a.view.root.active && a.sceneId === sid);
            const id = this.symbols.system.addPair(this.cfg.pairKind, 0, 0, this.layout.headH);
            this.pairIds.push({ id, a: group[0], b: group[1] });
        }
    }

    /** 找人名單；withItinerary 時每人附本日行程（開找人頁時算一次，搜尋不重算）；不在街上的家臣接在後面 */
    private findRoster(withItinerary = true): FindPersonEntry[] {
        const snap = this.snapshot;
        // 下一時段的落點用同一套作息引擎先算一次（不動目前的快照）
        const next = snap && this.scheduleProvider.snapshot({
            data: this.lifeData, quarter: this.quarter, slotSeq: this.slotSeq + 1, states: this.states, previous: snap,
        });
        const symbolOf = (act: string): string => symbolJson.activities[act as keyof typeof symbolJson.activities]?.symbol ?? 'S50';
        const roster = buildFindRoster(this.actors.map((a) => ({
            id: a.id,
            name: this.nameOf(a.id),
            faction: this.lifeData.roster.generals.find((g) => g.id === a.id)?.faction
                ?? this.opts.roster?.lifeRoster.find((g) => g.id === a.id)?.faction ?? '',
            sceneId: this.venueChoiceOf(a.id, snap) ?? a.sceneId,
            activityId: symbolOf(activityOf(this.cfg, a.sceneId, slotOfSeq(this.slotSeq), this.adultActor(a.id))),
            nextSceneId: this.scheduleProvider.sceneOf(next, a.id),
        })), this.opts.find);
        if (withItinerary) {
            roster.forEach((e) => {
                e.itinerary = this.scheduleProvider.itinerary({
                    data: this.lifeData, quarter: this.quarter, states: this.states, personId: e.generalId,
                    currentSlotSeq: this.slotSeq, currentSceneId: e.sceneId || null,
                });
            });
        }
        const roster2 = this.opts.roster;
        return roster.concat(buildAwayFindRoster(roster2?.awayIds ?? [], roster2?.names ?? {}, roster2?.awayFaction ?? {}, this.opts.find));
    }

    // ───────────────────────────── 首訪任務（大廳「出去逛逛」入口） ─────────────────────────────

    /** 絕對季序（遊戲時鐘的 totalSeasonsElapsed ＋ debug 換季偏移）；奇遇、市集、稱讚、消費次數的「季」都用它，不用場景內只在 init 設 1 的 quarter */
    /**
     * 畫面上的季（副標、燈光、地面、天氣）跟著主遊戲；quarter 只是生活層自己的鐘（開場固定春），排程與亂數照舊用它。
     * 場景內除錯換季的差額照樣疊加。
     */
    private viewQuarter(): number {
        try { return services().session.gameTime.currentSeason + (this.quarter - this.startQuarter); } catch { return this.quarter; /* 開發原型沒有存檔服務 */ }
    }

    private absSeason(): number {
        return absoluteLifeSeason(services().session.gameTime.totalSeasonsElapsed, this.quarter - this.startQuarter);
    }

    private nameOf(id: string): string {
        return this.opts.roster?.names[id] ?? this.cfg.names[id] ?? id;
    }

    private candidateOf(id: string): StreetCandidate | undefined {
        return this.opts.roster?.candidates.find((c) => c.id === id);
    }

    /** 玩家畫面底部：找人鈕固定右下角；城市地圖、我的作品由它往左排（同一列、同高） */
    private layoutPlayerButtons(w: number, h: number): void {
        const p = isPortrait(w, h); // 直式：按鈕加寬，高度跟找人鈕一致
        // 工作店裡多一顆「來打工」：排在城市地圖、我的作品的左邊，同一列（有無家臣都先留位，免得一進店就跳動）
        const workOn = this.workSlotOn() && !this.workInSpotList();
        const rels = [p ? 0.36 : 0.17, p ? 0.3 : 0.105];
        if (workOn) rels.push(workButtonRel(p));
        // 市集行情鈕（預設關）排在同一列最左邊
        const boardAt = this.btnMarketBoard ? rels.push(p ? 0.3 : 0.105) - 1 : -1;
        const row = layoutBottomRow(w, h, rels);
        const boardRect = boardAt >= 0 ? row.others[boardAt] : undefined;
        if (boardRect) this.btnMarketBoard?.place(boardRect.x, boardRect.y, boardRect.w, boardRect.h);
        this.findBtn?.relayout(w, h, this.findAvoid);
        if (workOn && this.workBtn && this.workLabel) {
            const wr = row.others[2];
            if (wr) {
                placeBox(this.workBtn, wr.x, wr.y, wr.w, wr.h);
                this.workLabel.fontSize = Math.round(wr.h * 0.27);
                this.workLabel.lineHeight = Math.round(wr.h * 0.34);
                fitLabel(this.workLabel, wr.w, wr.h, 6);
            }
        }
        const pairs: [Node | null, Label | null][] = [[this.btnCityMap, this.btnCityMapLabel], [this.btnWorks, this.btnWorksLabel]];
        pairs.forEach((pair, i) => {
            const btn = pair[0];
            const label = pair[1];
            const r = row.others[i];
            if (!btn || !label || !r) return;
            placeBox(btn, r.x, r.y, r.w, r.h);
            label.fontSize = Math.round(r.h * 0.33);
            label.lineHeight = Math.round(r.h * 0.4);
            const pad = btn === this.btnWorks ? Math.round(r.w * 0.12) : 6;
            if (btn === this.btnWorks) {
                // 字寬照字數估（半形算 0.55 字），左右留內距，不貼框
                const chars = Array.from(label.string).reduce((s, c) => s + (c.charCodeAt(0) < 128 ? 0.55 : 1), 0);
                label.fontSize = Math.min(label.fontSize, Math.floor((r.w - pad * 2) / Math.max(1, chars)));
            }
            fitLabel(label, r.w, r.h, pad);
        });
    }

    /** 府庫條貼在時段徽章正下方（同一份版面解析，不會蓋到徽章） */
    private layoutTreasuryBar(): void {
        if (!this.treasuryBar) return;
        this.treasuryBar.layout(this.w, this.h, resolveLifeUiLayout(this.w, this.h).slotBadge);
        this.layoutSlotSkip();
    }

    /** 生活層原型（非市井大街）的返回大廳鈕；位置由 relayout 放在右下角 */
    private buildLobbyBack(): void {
        const btn = makeBox(this.node, 'LifeBackToLobby', new Color(70, 110, 170, 235));
        const label = makeLabel(btn, 'Text', 26, new Color(255, 255, 255, 255));
        label.string = this.t('life.entry.back');
        btn.on(Node.EventType.TOUCH_END, () => this.onExit());
        this.btnBack = btn;
        this.btnBackLabel = label;
    }

    /** 給大廳入口用（LifeStreetEntry）：場景建好且沒有進行中的流程才開找人頁 */
    public openFindPerson(): boolean {
        if (!this.built || !this.opts.visit) return false;
        if (this.findBlocked()) { this.tellFindBusy(); return false; }
        this.closeFindStack();
        this.openFind();
        return true;
    }

    /** 給別組呼叫（大廳走 openStreetLifeProfile）：正式武將 id（如 zhang-fei）開人生檔案 */
    public openLifeProfile(generalId: string): boolean {
        if (!this.built) return false;
        if (this.findBlocked()) { this.tellFindBusy(); return false; }
        this.closeFindStack();
        this.openProfile(this.lifeIdOf(generalId));
        return true;
    }

    /** 大廳要找人／看人生檔案，但街上手邊的事還沒做完：說一聲，免得人到了大街卻什麼都沒開 */
    private tellFindBusy(): void {
        services().event.emit('SHOW_TOAST', { message: this.tr('life.find.busy', '手邊的事做完，才能找人'), duration: 2.5 });
    }

    private openProfile(lifeId: string): void {
        if (this.node.getChildByName(LIFE_PROFILE_PAGE)) return;
        const realId = this.realIdOfActor(lifeId);
        // 行程與行蹤只在開頁時算一次
        const entry = this.findRoster(true).find((e) => e.generalId === lifeId);
        // 本頁的作息連今天走過的一起列
        if (entry && this.actors.some((a) => a.id === lifeId)) {
            // 今天走過的格子：有實際事件（打工、大事等）的時段以實際地點為準，其餘照公式
            const actualPast = actualPastScenes(this.story?.actualSpotsOf(lifeId, realId) ?? [], this.absSeason(), this.slotSeq);
            entry.itinerary = this.scheduleProvider.itinerary({
                data: this.lifeData, quarter: this.quarter, states: this.states, personId: lifeId,
                currentSlotSeq: this.slotSeq, currentSceneId: entry.sceneId || null, includePast: true, actualPast,
            });
        }
        const close = (): void => { delete this.pageClosers[LIFE_PROFILE_PAGE]; page.close(); };
        const page: LifeProfilePage = LifeProfilePage.open(this.node, this.w, this.h, {
            t: this.t,
            data: () => this.profileData(lifeId, entry),
            thought: (show) => this.profileThought(lifeId, show),
            go: (sceneId) => {
                if (sceneId === PILOT_HOME_SCENE) { this.findHint('life.find.visit.away'); return; }
                if (this.venueClosedNow(sceneId)) { this.showClosedLine(); return; }
                this.closeFindStack();
                if (sceneId === this.venueChoiceOf(lifeId, this.snapshot)) this.visitLife(lifeId);
                else { this.closeTalk(); this.enterScene(sceneId); }
            },
            find: this.actors.some((a) => a.id === lifeId) ? () => { this.visitLife(lifeId); } : undefined,
            giftHidden: () => this.opts.visit?.phase === 'searching',
            openOther: (otherId) => {
                if (otherId === realId) return;
                close();
                this.openProfile(this.lifeIdOf(otherId));
            },
            onClose: () => { delete this.pageClosers[LIFE_PROFILE_PAGE]; this.refreshFindButton(); },
        });
        this.pageClosers[LIFE_PROFILE_PAGE] = close;
        this.pageReopeners[LIFE_PROFILE_PAGE] = () => this.openProfile(lifeId);
        this.refreshFindButton();
    }

    private profileData(lifeId: string, entry: FindPersonEntry | undefined): LifeProfileData {
        const session = services().session;
        const realId = this.realIdOfActor(lifeId);
        const nameById = (id: string): string => session.roster.find((g) => g.id === id)?.name
            ?? (generalsJson as unknown as GeneralConfig[]).find((g) => g.id === id)?.name ?? this.nameOf(this.lifeIdOf(id));
        const sceneName = (id: string): string => {
            const key = this.registry.getScene(id)?.nameKey;
            return key ? this.t(key) : '';
        };
        // 他此刻在哪、在做什麼永遠看得到；找人頁的判斷只用來知道他是否不在街上
        const view = entry && new FindPersonResolver(this.registry).resolve(entry, this.opts.find?.intel() ?? this.cfg.intel);
        let place: LifeProfileData['place'] = null;
        let awayText = '';
        if (view?.away) awayText = findSentence(view, (k, ...a) => this.t(k, ...a), (k, f, ...a) => this.tr(k, f, ...a)).short;
        else if (entry?.sceneId) place = { sceneId: entry.sceneId, sceneName: sceneName(entry.sceneId) };
        const file = session.lifeFileOf(realId);
        const bond = (r: ProfileRelation | null): ProfileBondView | null =>
            r ? { target: r.target, name: nameById(r.target), reasonKey: relationReasonKey(r) } : null;
        const mood = session.mindMoodOf(realId);
        const eventsNeed = session.lifeUnlockNeed(realId, 'events');
        // 這一季沒大事才給小日常一句
        const season = this.absSeason();
        const daily = file.events.some((e) => e.season === season) ? null : pilotDaily(PILOT, realId, season, dayOfSeq(this.slotSeq));
        return {
            daily,
            activityZh: pilotFallbackTexts(PILOT, realId),
            realId,
            name: nameById(realId),
            moodKey: mood ? `life.file.mood.${mood}` : null,
            moodZh: mood ? LIFE_PROFILE_ZH[`life.file.mood.${mood}`] : '',
            place,
            awayText,
            figure: pickVenueFigurePath(realId, (q) => resources.getInfoWithPath(`${q}/texture`, Texture2D) !== null),
            timeline: (entry?.itinerary ?? []).map((i) => ({ activityKey: i.activityKey, sceneId: i.sceneId, sceneName: sceneName(i.sceneId), slot: i.slot, current: i.current, past: i.past })),
            timelineNeed: session.lifeUnlockNeed(realId, 'places'),
            events: profileEvents(file.events).map((e) => ({ type: e.type, target: e.target, targetName: e.target ? nameById(e.target) : '', locked: !profileEventPublic(e.type) && !!eventsNeed })),
            eventsNeed,
            best: bond(bestRelation(file.relations)),
            bestNeed: session.lifeUnlockNeed(realId, 'bonds'),
            worst: bond(worstRelation(file.relations)),
            worstNeed: session.lifeUnlockNeed(realId, 'grudges'),
        };
    }

    /** 心聲：先提最近的事，其次中台日常問候檔，最後點人台詞；都是現有台詞 */
    private profileThought(lifeId: string, show: (line: string) => void): void {
        const realId = this.realIdOfActor(lifeId);
        const recalled = this.story?.recallLineFor(realId);
        if (recalled) { show(recalled); return; }
        const addr = generalLineAddress('daily', 'greet');
        const fallback = this.ownLine(realId, 'greet') ?? this.t(actorChatKey(lifeId, 0));
        const pick = (): void => show(this.generalLines.line(addr.dir, realId, addr.keys) ?? fallback);
        if (this.generalLines.hasFile(DAILY_LOBBY_DIR, realId)) { pick(); return; }
        resources.load(generalLinePath(DAILY_LOBBY_DIR, realId), JsonAsset, (err, asset) => {
            if (!err && asset) this.generalLines.setFile(DAILY_LOBBY_DIR, realId, asset.json);
            pick();
        });
    }

    /** 在城的人（在家／外出的不算） */
    private cityActors(): Actor[] {
        return this.actors.filter((a) => a.sceneId !== PILOT_HOME_SCENE);
    }

    private isSearching(): boolean {
        return this.opts.visit?.phase === 'searching';
    }

    /** 練習面板的返回：同面板自己的關閉鈕（leave），照常結算 */
    private registerPractice(panel: LifeSkillPracticePanel): LifeSkillPracticePanel {
        this.pageClosers['LifeSkillPractice'] = () => panel.close();
        return panel;
    }

    /** 找人鈕點開的名單：有故事／有戲／有事找你／首訪要找的人排最前並標記 */
    private openCityPeople(): void {
        if (this.node.getChildByName('LifeCityPeople')) return;
        this.pageReopeners['LifeCityPeople'] = () => this.openCityPeople();
        const visit = this.opts.visit;
        const marked: string[] = this.isSearching() ? visit!.state.targetIds.slice() : [];
        const week = this.lifeWeek.available(this.actors.map((x) => this.realIdOfActor(x.id)));
        const cast = week ? Object.keys(week.cast).map((k) => week.cast[k].generalId) : [];
        for (const a of this.actors) {
            if (cast.indexOf(this.realIdOfActor(a.id)) >= 0 || (this.showBadge?.isValid && this.showBadge.parent === a.view.root)) marked.push(a.id);
        }
        // 有事找你＝信箱裡還沒回應的武將請求
        const asking = services().session.mindMailbox().filter((r) => r.status === 'PENDING').map((r) => r.generalId);
        const people = orderCityPeople(this.cityActors(), marked, asking, (id) => this.realIdOfActor(id)).map(({ actor: a, mark }) => {
            const hp = this.headPickOf(a.id);
            return { id: a.id, name: this.nameOf(a.id), artId: hp.sourceId ?? this.realIdOfActor(a.id), badge: hp.borrowed ? this.tr('life.rail.child_badge', '子') : undefined, mark };
        });
        this.pageClosers['LifeCityPeople'] = () => cityList?.close();
        const cityList: LifeCityPeopleList | null = new LifeCityPeopleList(this.node, {
            w: this.w, h: this.h, people,
            title: this.tr('life.find.city.count', '在城 {0} 人').replace('{0}', String(people.length)),
            footer: this.isSearching() ? undefined : { text: this.tr('life.find.city.map', '地圖找人'), onTap: () => this.openFind() },
            onPick: (id) => this.pickCityPerson(id),
            onClose: () => this.refreshFindButton(),
        });
        this.refreshFindButton();
    }

    /** 沒站在街上的人（原名冊欄的人）直接開互動，其餘鏡頭帶過去 */
    private pickCityPerson(id: string): void {
        const a = this.actors.find((x) => x.id === id);
        if (!a) return;
        const here = a.sceneId === this.practiceSceneId;
        const unlisted = this.isShopInterior() ? here && !this.figureShown.has(a.id) : here && (!a.figure || this.streetOverflow.has(a.id));
        if (unlisted) this.onAvatarTap(id); else this.visitLife(id);
    }

    /** 找人鈕右上角的在城人數 */
    private refreshFindCount(): void {
        const node = this.findBtn?.node;
        const size = node?.getComponent(UITransform)?.contentSize;
        if (!node || !size) return;
        let dot = node.getChildByName('CountDot');
        if (!dot) {
            dot = makeBox(node, 'CountDot', new Color(214, 72, 96, 255));
            makeLabel(dot, 'Text', 26, new Color(255, 255, 255, 255));
        }
        const d = size.height * 0.5;
        placeBox(dot, size.width - d, size.height - d * 0.6, d, d);
        const label = dot.getChildByName('Text')!.getComponent(Label)!;
        label.string = String(this.cityActors().length);
        label.fontSize = Math.round(d * 0.6);
        label.lineHeight = Math.round(d * 0.7);
        placeBox(label.node, 0, 0, d, d);
    }

    private openFind(): void {
        if (this.node.getChildByName('LifeFindPage')) return;
        this.pageReopeners['LifeFindPage'] = () => this.openFind();
        const resolver = new FindPersonResolver(this.registry);
        // 行程只在開頁時算一次；搜尋每打一字都用這一份
        const roster = this.findRoster(true);
        this.pageClosers['LifeFindPage'] = () => findPage?.close();
        const findPage = LifeFindPage.open(this.node, this.w, this.h, {
            t: this.t,
            search: (q) => resolver.search(roster, q, this.opts.find?.intel() ?? this.cfg.intel, (k) => this.t(k)),
            realIdOf: (id) => this.realIdOfActor(id),
            generalOf: (realId) => (generalsJson as unknown as GeneralConfig[]).find((g) => g.id === realId),
            levelOf: (realId) => rosterLevelOf(services().session.roster.find((g) => g.id === realId)),
            inquire: this.opts.find ? (id) => this.opts.find!.inquire(id) : undefined,
            go: (_sceneId, lifeId) => { this.cookingPanel?.close(); this.visitLife(lifeId); },
            openFile: (lifeId) => { this.cookingPanel?.close(); this.openProfile(lifeId); },
            onClose: () => this.cookingPanel?.resumeAfterFind(),
            watchShow: this.opts.visit ? () => { this.cookingPanel?.close(); this.watchShow(); } : undefined,
        });
        this.refreshFindButton();
    }

    /** 做菜面板上的找人鈕：暫停計時，開找人頁（關掉後接著做） */
    private openFindFromCooking(): void {
        if (!this.cookingPanel || this.node.getChildByName('LifeFindPage')) return;
        this.cookingPanel.pauseForFind();
        this.openFind();
    }

    /** 武將信箱（大街）：面板由本場景建、入口自己的面板入口隱藏；回應走 session，來信先不接（武將來信本版不上） */
    private buildMailEntry(): void {
        this.mindPanel = new MindRequestPanel({
            hideEntry: true,
            mailbox: () => services().session.mindMailbox(),
            nameOf: (id) => services().session.mindNameOf(id),
            markRead: (id) => services().session.markMindRequestRead(id),
            resolve: (id, accept) => {
                // TODO lordDeeds 呼叫點（等大地圖組介面）
                return services().session.resolveMindRequest(id, accept);
            },
            bringToFront: (node) => { node.setSiblingIndex(this.node.children.length - 1); },
            lookup: (key, ...args) => services().i18n.t(key, ...args),
            onFind: (generalId) => { this.visitGeneral(generalId); },
        }, this.node);
        // 和大廳信箱同一顆共用按鈕（白瓷釉細金邊）
        this.mailUnread = false;
        this.mailUi = mountUiButton(this.node, this.mailView(false), () => this.onMailTap());
        this.mailBtn = this.mailUi.node;
        this.mailBtn.name = 'LifeMailEnvelope';
        setMaterialScope(this.mailBtn, 'porcelain');
        this.mailBtn.active = false;
        this.refreshMailEntry();
    }

    /** 右下信件鈕目前的矩形（畫面中心為原點）；沒顯示時 null */
    private mailRect: { x: number; y: number; w: number; h: number } | null = null;
    /** 節慶互動進行中（收掉泡泡、橫條、信封） */
    private festivalQuiet = false;

    private mindPanelOpen(): boolean {
        return !!this.mindPanel?.isOpen || !!this.letters;
    }

    private letterSource(): LifeChatSource {
        return {
            story: () => services().session.lifeStory,
            live: () => this.story?.soloEvents() ?? [],
            requests: () => services().session.mindMailbox(),
        };
    }

    private letterLines(): LifeChatLines {
        const zhOf = (key: string): string => {
            if (key.indexOf('life.work.') === 0) { const z = workZhOf(key); return z === key ? '' : z; }
            return LIFE_STORY_LINES_ZH[key] ?? LIFE_WHY_FALLBACK_ZH[key] ?? '';
        };
        return { has: (key) => !!zhOf(key), line: (key) => this.tr(key, zhOf(key)) };
    }

    private openLetters(): void {
        if (this.letters) return;
        this.pageClosers[LIFE_LETTERS_PAGE] = () => this.letters?.close();
        this.letters = LifeLettersPage.open(this.node, this.w, this.h, {
            t: this.t,
            source: this.letterSource(),
            lines: this.letterLines(),
            memory: LETTER_READ,
            replies: LETTER_REPLIES,
            answer: (bubble, reply) => replyToLetter(services().session, bubble, reply, LETTER_REPLIES, services().wallet),
            nameOf: (id) => services().session.roster.find((g) => g.id === id)?.name ?? this.nameOf(this.lifeIdOf(id)),
            nowSeason: () => this.absSeason(),
            markRequestRead: (id) => services().session.markMindRequestRead(id),
            resolve: (id, accept) => services().session.resolveMindRequest(id, accept),
            meet: (id) => { this.visitGeneral(id); },
            openMailbox: () => this.openMindPanel(),
            onClose: () => {
                this.letters = null;
                this.layoutSlotSkip();
                this.refreshMailEntry();
                this.refreshFindButton();
            },
        });
        this.layoutSlotSkip();
        this.refreshFindButton();
    }

    private onMailTap(): void {
        const panel = this.mindPanel;
        if (!panel) return;
        if (panel.isOpen) { this.closeMindPanel(); return; }
        this.openLetters();
    }

    private openMindPanel(): void {
        const panel = this.mindPanel;
        if (!panel) return;
        // 登記成「帶我去會關掉」的頁面（closeFindStack 用完會清掉，所以每次開都登記）
        this.pageClosers[MIND_MAILBOX_PANEL] = () => this.closeMindPanel();
        panel.open();
        this.layoutSlotSkip();
        this.refreshMailEntry();
        this.refreshFindButton();
    }

    private closeMindPanel(): void {
        this.mindPanel?.close();
        this.layoutSlotSkip();
        this.refreshMailEntry();
        this.refreshFindButton();
    }

    /** 每秒（與開關頁時）刷新紅點；紅點＝有待回應請求或未讀紀要 */
    private refreshMailEntry(): void {
        const panel = this.mindPanel;
        if (!panel || !this.mailUi) return;
        const unread = panel.mailState.unread > 0
            || buildThreads(this.letterSource(), this.letterLines()).some((t) => LETTER_READ.unread(t) > 0);
        if (this.mailUnread === unread) return;
        this.mailUnread = unread;
        this.mailUi.update(this.mailView(unread));
        this.readableButtonCaption(this.mailUi);
    }

    /** kit 按鈕字級偏小（平板約 12px）：放大到至少 18 CSS px；kit 每次 draw 會重設，所以 place／update 後都要重套 */
    private readableButtonCaption(handle: UiButtonHandle): void {
        const cap = handle.node.getChildByName('Caption')?.getComponent(Label);
        if (!cap) return;
        cap.fontSize = Math.ceil(18 / Math.max(0.01, currentScreenCssScale()));
        cap.lineHeight = Math.ceil(cap.fontSize * 1.3);
    }

    private mailView(unread: boolean): UiButtonView {
        return { id: 'life.mail.entry', role: 'secondary', text: { key: 'life.mail.entry', zhTW: '信箱' }, ...(unread ? { badge: { kind: 'dot' as const } } : {}) };
    }

    /** 每次找人鈕刷新時同步：位置（直式較大、避開找人鈕與開著的頁面）、顯示條件（找人鈕顯示、信箱沒開、放得下） */
    private syncMailEntry(): void {
        const btn = this.mailBtn;
        if (!btn || !btn.isValid || !this.built || !this.mindPanel) return;
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        const bar = this.streetEncounter?.barRect() ?? null;
        const shop = this.isShopInterior();
        const box = shop ? { ...this.venueEnvelope(), fits: true }
            : layoutMailEnvelope(this.w, this.h, find, [...this.findAvoid, ...(bar ? [bar] : []), ...this.topRightAvoid()]);
        const show = this.findShown && box.fits && !this.mindPanelOpen() && !this.festivalGame.busy;
        const key = `${box.x}|${box.y}|${box.w}`;
        if (key !== this.mailKey) {
            this.mailKey = key;
            // kit 的 place 以中心為原點，box 是左下角
            this.mailUi?.place(box.x + box.w / 2, box.y + box.h / 2, box.w, box.h);
            if (this.mailUi) this.readableButtonCaption(this.mailUi);
        }
        const toggled = btn.active !== show;
        if (toggled) btn.active = show;
        this.mailRect = show ? box : null;
        if (toggled) this.layoutSlotSkip();
    }

    /** 找人「帶我去」與之後信箱共用：正式武將 id（如 zhang-fei）→ 找出他目前場所並切過去；回傳是否成功 */
    public visitGeneral(generalId: string): boolean {
        return this.visitLife(this.lifeIdOf(generalId));
    }

    private lifeIdOf(generalId: string): string {
        const map = this.opts.roster?.realIdOf ?? {};
        const hit = Object.keys(map).find((k) => map[k] === generalId);
        return hit ?? generalId.replace(/-/g, '_');
    }

    private findHint(key: string): void {
        this.showHintLine(this.tOrZh(key, LIFE_WHEREABOUTS_ZH[key] ?? key));
    }

    /** toScene＝看戲時戲所在的場景：一定切到那裡（不再依領頭人的店選擇改去別處，否則戲演不起來） */
    private visitLife(lifeId: string, forShow = false, toScene?: string): boolean {
        const plan = planVisit(lifeId, this.actors.map((x) => ({ id: x.id, sceneId: x.sceneId })),
            (id) => this.venueChoiceOf(id, this.snapshot), this.opts.roster?.awayIds ?? []);
        if (plan.kind === 'away') { this.findHint('life.find.visit.away'); return false; }
        if (plan.kind === 'none') { this.findHint('life.find.visit.none'); return false; }
        const sceneId = visitSceneOf(plan, toScene);
        if (sceneId === PILOT_HOME_SCENE) { this.findHint('life.find.visit.away'); return false; }
        if (this.venueClosedNow(sceneId)) { this.showClosedLine(); return false; }
        // 切過去前先關掉下面疊著的頁面（找人頁自己已關）
        this.closeFindStack();
        this.closeTalk();
        const r = this.service.switchTo(sceneId, { slot: slotOfSeq(this.slotSeq) - 1, focus: 'actor', focusGeneralId: lifeId });
        if (!r.ok) { this.findHint('life.find.visit.failed'); return false; }
        this.onSwitched(r);
        this.panel.refresh();
        if (!forShow && ENCOUNTER_SCENES.has(sceneId)) this.openEncounter(sceneId);
        this.refreshFindButton();
        return true;
    }

    /** 關掉疊著、找人鈕會蓋住的頁面：只走各頁自己的 close（沒登記關閉方法的頁面不動） */
    private closeFindStack(): void {
        const names = findPagesToClose(this.openPageNames());
        names.forEach((n) => {
            const close = this.pageClosers[n];
            delete this.pageClosers[n];
            if (close) close();
        });
    }

    private openPageNames(): string[] {
        return this.node.children.filter((c) => c.active).map((c) => c.name);
    }

    /** 找人鈕是否被進行中的流程擋住（結親、奇遇、首訪護送、跳過確認、抓人） */
    private findBlocked(allowSearching = false): boolean {
        const visit = this.opts.visit;
        return !!this.marriagePage || !!this.weddingGuest || !!this.streetEncounter?.busy || !!this.workActing
            || !!this.escortActor || (!!visit && (visit.phase === 'escort' || (!allowSearching && visit.phase === 'searching')))
            || this.slotSkipConfirmOpen() || this.grab.phase !== 'idle' || !!this.grabbedActor || !!this.workReward;
    }

    /** 大街右上返回鈕：有視窗開著就先關最上層（大街、室內都一樣）；沒有才照舊返回 */
    private onStreetTopBack(): void {
        if (this.closeTopPage()) return;
        if (this.practiceSceneId !== STREET_SCENE_ID) { this.enterScene(STREET_SCENE_ID); return; }
        if (this.backOverlayOpen() || this.backFlowBusy()) return;
        this.onExit();
    }

    /** 關掉最上層的視窗；有關閉函式才算關掉（回傳是否關了一層） */
    private closeTopPage(): boolean {
        if (this.closeSpotList) { this.closeSpotList(); return true; }
        if (closeOpenHowToCards(this.node)) return true;
        const name = topPageToClose(this.node.children.map((c) => c.name), (n) => this.node.getChildByName(n)?.activeInHierarchy === true, Object.keys(this.pageClosers));
        if (!name) return false;
        const close = this.pageClosers[name];
        delete this.pageClosers[name];
        if (!close) return false;
        close();
        return true;
    }

    /** 返回鈕以外、信封要避開的右上返回鈕矩形（沒有頂列就不避） */
    private topRightAvoid(): FindRect[] {
        const b = this.topBar?.backRect();
        return b ? [b] : [];
    }

    /** 找人鈕的層：降到第一個開著的頁面正下方，不蓋在視窗上；沒有視窗就放最上面 */
    private placeFindLayer(node: Node): void {
        const kids = this.node.children;
        const names = kids.map((c) => (c.active ? c.name : ''));
        const at = findLayerTarget(names, node.getSiblingIndex(), FIND_BUTTON_SHOW_PAGES) ?? kids.length - 1;
        if (node.getSiblingIndex() !== at) node.setSiblingIndex(at);
    }

    /** 每幀依目前開著的頁面決定找人鈕顯示；顯示時移到最上層（蓋在要放的頁面上） */
    private refreshFindButton(): void {
        const btn = this.findBtn;
        if (!btn || !this.built) return;
        const shown = findButtonVisible({
            street: !!this.opts.visit,
            // 首訪找人階段也要能開名單（原名冊欄的人只剩這個入口）
            blocked: !!this.streetGift || this.findBlocked(this.isSearching()),
            drawerOpen: this.panelCtrl.getView().open,
            openNames: this.openPageNames(),
        });
        if (shown !== this.findShown) {
            this.findShown = shown;
            btn.setVisible(shown);
        }
        if (shown) {
            this.placeFindLayer(btn.node);
            this.refreshFindCount();
            const avoid: FindRect[] = [];
            this.openPageNames().forEach((n) => {
                const page = this.node.getChildByName(n);
                if (page && FIND_BUTTON_SHOW_PAGES.indexOf(n) >= 0) this.collectButtonRects(page, avoid);
            });
            if (this.mindPanelOpen() && this.mindPanel) avoid.push(...this.mindPanel.occupiedRects());
            // 店內的練習木牌貼近底部，找人鈕讓開不蓋住
            if (this.isShopInterior()) {
                for (const ps of this.practiceSpots) {
                    const ut = ps.node.getComponent(UITransform);
                    if (ut && ps.node.active) avoid.push({ x: ps.node.position.x + this.panX, y: ps.node.position.y, w: ut.contentSize.width, h: ut.contentSize.height });
                }
            }
            const key = JSON.stringify(avoid);
            if (key !== this.findAvoidKey) {
                this.findAvoidKey = key;
                this.findAvoid = avoid;
                btn.relayout(this.w, this.h, avoid);
            }
        }
        this.syncMailEntry();
    }

    /** 收集節點底下（含子節點）名為頁面按鈕的矩形，換算成場景座標（中心為原點，x、y 為左下角） */
    private collectButtonRects(node: Node, out: FindRect[]): void {
        node.children.forEach((c) => {
            if (!c.active) return;
            const ut = c.getComponent(UITransform);
            if (ut && FIND_AVOID_BUTTON_NAMES.indexOf(c.name) >= 0) {
                // 沿父節點累加位移到場景根（與 passerbyAvoidRects 同一套座標）
                let ox = 0;
                let oy = 0;
                let p: Node | null = c;
                while (p && p !== this.node) {
                    ox += p.position.x;
                    oy += p.position.y;
                    p = p.parent;
                }
                const cs = ut.contentSize;
                out.push({ x: ox - cs.width * ut.anchorX, y: oy - cs.height * ut.anchorY, w: cs.width, h: cs.height });
            }
            this.collectButtonRects(c, out);
        });
    }

    private openWorks(): void {
        if (this.node.getChildByName('LifeWorksPanel')) return;
        this.pageReopeners['LifeWorksPanel'] = () => this.openWorks();
        const panel = LifeWorksPanel.open(this.node, this.w, this.h, {
            t: this.t,
            nameOf: (id) => services().session.roster.find((g) => g.id === id)?.name ?? this.nameOf(id),
            people: () => this.actors.map((a) => ({ id: this.realIdOfActor(a.id), name: this.nameOf(a.id) })),
            gift: async (id, uid) => ((await confirmSeasonGift(this.node, id, uid)) ? services().session.giftLifeWork(id, uid) : null),
            refusal: wineGiftRefusalText,
            onSell: () => this.openMarketSell(),
            onClose: () => undefined,
        });
        this.pageClosers['LifeWorksPanel'] = () => panel.close();
    }

    /** 「我的作品」入口：開作品清單與同步按鈕（LifeWorksPanel） */
    private buildWorksButton(): void {
        const btn = makeBox(this.node, 'LifeWorksEntry', new Color(78, 54, 38, 245));
        const label = makeLabel(btn, 'Text', 26, new Color(255, 255, 255, 255));
        label.string = this.t('life.works.entry');
        btn.on(Node.EventType.TOUCH_END, () => this.openWorks());
        this.btnWorks = btn;
        this.btnWorksLabel = label;
        MaterialPlate.attach(btn, { material: 'porcelain', kind: 'sub' });
        this.relayout();
    }

    /** 「市集行情」入口（只顯示）：預設關，由 MARKET_BOARD_ENABLED 決定是否建立 */
    private buildMarketBoardButton(): void {
        const entry = { key: 'life.market_board.entry', zhTW: MARKET_BOARD_ZH['life.market_board.entry'] };
        this.btnMarketBoard = mountUiButton(this.node, { id: 'life.market_board', role: 'secondary', text: entry }, (ev) => {
            if (ev.type === 'press') this.openMarketBoard();
        });
        this.relayout();
    }

    /** 「城市地圖」入口：大地圖→分區→景點三層導航（LifeCityMapPanel） */
    private buildCityMapButton(): void {
        const player = !!this.opts.visit;
        const btn = makeBox(this.node, 'LifeCityMapEntry', player ? new Color(232, 188, 92, 255) : new Color(60, 110, 80, 235));
        const label = makeLabel(btn, 'Text', 26, player ? new Color(52, 32, 12, 255) : new Color(255, 255, 255, 255));
        const key = this.t('life.citymap.title');
        label.string = key && key !== 'life.citymap.title' ? key : '城市地圖';
        btn.on(Node.EventType.TOUCH_END, () => this.openCityMap());
        this.btnCityMap = btn;
        this.btnCityMapLabel = label;
        MaterialPlate.attach(btn, { material: 'porcelain', kind: 'main' });
        this.relayout();
    }

    private openCityMap(): void {
        if (this.node.getChildByName('LifeCityMapPanel')) return;
        this.pageReopeners['LifeCityMapPanel'] = () => this.openCityMap();
        const map = LifeCityMapPanel.open(this.node, this.t, {
            layer: {
                people: () => this.layerPeople(),
                slot: () => slotOfSeq(this.slotSeq),
                seasonSeq: () => this.absSeason(),
                t: (key, ...args) => this.t(key, ...args),
                realIdOf: (id) => this.realIdOfActor(id),
                showLeads: () => this.showSpots().map((s) => s.leadLifeId),
                watchShow: this.opts.visit ? (id) => this.watchShow(id) : undefined,
                giftHidden: () => this.opts.visit?.phase === 'searching',
                openFile: (id) => this.openProfile(id),
                chat: (id) => {
                    const who = this.actors.find((a) => a.id === id);
                    if (!who) return false;
                    this.closeFindStack();
                    this.openRing(who);
                    return true;
                },
            },
            canEnter: (id) => !!this.registry.getScene(id),
            weather: () => this.weatherState(),
            cityName: () => homeCityName(services().session.playerHallMapSeat, (key) => this.t(key)),
            // 進景點只換場景，不自動彈視窗；讓玩家先看到畫面，點熱區才開技能面板
            onEnter: (id) => { this.enterScene(id); },
            money: () => {
                const session = services().session;
                return `${this.t('ui.resource.silver')} ${session.silverLedger.silverBalance()}`;
            },
        }, () => this.topBar?.setVisible(true));
        this.topBar?.setVisible(false); // 地圖自己有地名、時辰與錢數
        this.pageClosers['LifeCityMapPanel'] = () => map.close();
    }

    private weatherState(): MapWeatherState {
        return {
            seasonIndex: ['spring', 'summer', 'autumn', 'winter'].indexOf(seasonOfQuarter(this.viewQuarter())) + 1,
            seatId: services().session.playerHallMapSeat,
            gameYear: services().session.gameTime.currentYear,
            slotSeq: this.slotSeq,
        };
    }

    /** 本季此刻的節慶（跟天氣同一份年份與季節） */
    private festivalNow(): LifeFestivalId | null {
        const s = this.weatherState();
        return lifeFestivalOf(s.gameYear!, s.seasonIndex, new Date(), this.slotSeq);
    }

    /** 節慶布置只在戶外大街；換季、撞現實節日就拆掉 */
    private syncFestivalDecor(): void {
        const id = this.isPlayerStreet() ? this.festivalNow() : null;
        const key = id ? `${id}|${this.w}|${this.h}|${this.worldW}` : '';
        this.festivalLayer.sync(!!id, key, () => this.festivalArt.mount(this.worldNode, festivalDecor(id!, this.layout.ground, this.h)));
    }

    /** 天氣只在戶外大街；進店、對話、小遊戲或任何疊層開著就拆掉 */
    /** 節慶三選一：只在大街、畫面沒被佔住時出現 */
    private tickFestivalGame(dt: number): void {
        const open = this.isPlayerStreet() && !this.anyOverlayOpen() && canWatchStory(this.slotSkipState())
            && !this.story?.isPerforming() && !this.storyZoom && !this.ring && Object.keys(this.storyHold).length === 0;
        const released = this.festivalGame.tick(dt, open ? this.festivalNow() : null, services().session.gameTime.currentYear, () => this.festivalHost());
        for (const id of released) {
            const a = this.actors.find((x) => x.id === id);
            if (a) a.clip = '';
        }
        this.hushForFestival(this.festivalGame.busy);
        this.syncCornerSkip();
    }

    /** 互動進行中收掉對話泡泡、習慣與路人演出、事件橫條與信封；結束後放回 */
    private hushForFestival(busy: boolean): void {
        // 圓形選單開著時事件列也先收起
        this.streetEncounter?.setHidden(busy || !!this.ring);
        if (busy) {
            this.passerbyTalk?.hideAll();
            this.residents?.hideAll();
            for (const a of this.actors) removeLifeBubbles(a.view.root);
            if (!this.festivalQuiet) {
                this.playHabit(cancelHabit(this.habits));
                if (this.mini?.ambient) this.stopMini();
            }
        }
        if (busy !== this.festivalQuiet) {
            this.festivalQuiet = busy;
            this.syncMailEntry();
        }
    }

    /** 右下那一欄（找人、信封、節慶入口）與事件列現在佔的位置 */
    private cornerRects(): FindRect[] {
        const find = this.findShown ? layoutFindButton(this.w, this.h, this.findAvoid) : null;
        return [find, this.mailRect, this.festivalGame.entryRect(), this.streetEncounter?.barRect() ?? null].filter((r): r is FindRect => !!r);
    }

    private festivalHost(): FestivalGameHost {
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        return {
            parent: this.node, w: this.w, h: this.h, bottom: find.y + find.h + 12, mail: this.mailRect, reduceMotion: loadReduceMotionPref(),
            cast: () => this.freeStreetActors(this.motionField())
                .filter((a) => !this.inAmbientMini(a.id))
                .map((a) => {
                    const stage = this.streetStageActor(a);
                    return { id: a.id, stage: { ...stage, pose: (pose, facing) => { if (pose) { a.clip = 'idle'; this.anim.play(a.handle, 'idle'); } stage.pose(pose, facing); } } };
                }),
        };
    }

    private syncStreetWeather(): void {
        const show = this.isPlayerStreet() && !this.anyOverlayOpen();
        const now = new Date();
        const key = show ? `${this.festivalNow()}|${seasonOfQuarter(this.viewQuarter())}|${hallWeatherDateKey(now)}|${worldWeatherDay(now.getTime())}|${this.w}|${this.h}` : '';
        // 粒子與街上行為用同一份結果；只在 key 變了（含重新顯示）時重算
        if (!show) this.streetWeatherFx = [];
        else if (key !== this.streetWeatherKey) this.streetWeatherFx = mapWeatherEffects(this.weatherState(), now, typeof location === 'undefined' ? null : location.search);
        this.streetWeatherKey = key;
        const node = this.streetWeather.sync(show, key, () => mountStreetWeather(this.worldNode, this.streetWeatherFx, this.w, this.h));
        if (node) pinToScreen(node, this.worldNode);
    }

    /** 第一、二層地圖上的重要武將：此刻在哪、在做什麼 */
    private layerPeople(): LayerPerson[] {
        const slot = slotOfSeq(this.slotSeq);
        return this.actors.map((a): LayerPerson => {
            const sceneId = this.venueChoiceOf(a.id, this.snapshot) ?? a.sceneId;
            const nameKey = this.registry.getScene(sceneId)?.nameKey;
            const hp = this.headPickOf(a.id);
            return {
                id: a.id, realId: this.realIdOfActor(a.id), name: this.nameOf(a.id),
                female: this.candidateOf(a.id)?.gender === 'f',
                sceneId, place: nameKey ? this.t(nameKey) : '',
                activity: activityOf(this.cfg, sceneId, slot, this.adultActor(a.id)), avatar: hp.path,
                mood: this.greetMoodFor(this.realIdOfActor(a.id)),
            };
        });
    }

    /** 回大廳鈕與首訪 HUD（只有從大廳進來才有） */
    private buildStreetExtras(): void {
        if (!this.opts.visit) return;
        this.topBar = new LifeStreetTopBar(this.node, () => this.onStreetTopBack());
        this.findBtn = LifeFindButton.mount(this.node, this.w, this.h, { t: this.t, onTap: () => this.openCityPeople() });
        this.buildMailEntry();
        this.workBtn = makeBox(this.node, 'LifeWorkButton', new Color(150, 100, 50, 245));
        this.workLabel = makeLabel(this.workBtn, 'Text', 26, new Color(255, 246, 226, 255));
        this.workBtn.active = false;
        onTapButton(this.workBtn, () => this.onWorkTap());
        MaterialPlate.attach(this.workBtn, { material: 'porcelain', kind: 'sub' });
        MaterialPlate.attach(this.findBtn.node, { material: 'porcelain', kind: 'main', keep: ['Icon', 'CountDot'] });
        this.hud = new StreetFirstVisitHud(this.node, this.opts.visit, this.t);
        this.hud.setRailSource(() => this.hudRailTopY());
        this.relayout();
        this.refreshFindButton();
        // 淡入蓋板留在最上面
        this.fadeBox.setSiblingIndex(this.node.children.length - 1);
    }

    private startFirstVisit(): void {
        const visit = this.opts.visit;
        const hud = this.hud;
        const roster = this.opts.roster;
        if (!visit || !hud || !roster) return;
        if (visit.phase === 'locked' && this.opts.facts) visit.tryStartEscort(this.opts.facts, this.guideCandidates(roster.candidates));
        if (visit.phase === 'escort') this.beginEscort(visit, hud, roster);
        this.refreshFirstVisitHud();
        saveStreetFirstVisit(visit);
    }

    private beginEscort(visit: StreetFirstVisit, hud: StreetFirstVisitHud, roster: StreetRoster): void {
        const guide = this.actors.find((a) => a.id === visit.state.guideId);
        if (!guide || !guide.figure) {
            // 帶路的人這次沒排進畫面，或沒有全身圖站不出來：直接當逛完
            this.finishEscort(visit, hud, roster);
            return;
        }
        const points: Vec3[] = [];
        for (const stop of DEFAULT_STREET_FIRST_VISIT_CONFIG.escort.stops) {
            const cell = cellOf(this.layout, stop);
            if (cell) points.push(new Vec3(cell.yard.x + cell.yard.w / 2, cell.yard.y + cell.yard.h * 0.4, 0));
        }
        const gender = this.candidateOf(guide.id)?.gender ?? 'm';
        hud.showLine(this.t(streetLineKey('life.street_first.guide_intro', gender)));
        this.escortActor = guide;
        guide.arrived = true;
        this.setActivity(guide, null);
        hud.startEscort(guide.view.root, points, () => this.finishEscort(visit, hud, roster));
    }

    private finishEscort(visit: StreetFirstVisit, hud: StreetFirstVisitHud, roster: StreetRoster): void {
        const guide = this.escortActor;
        this.escortActor = null;
        if (guide) {
            guide.walker = createWalker(guide.view.root.position.x, guide.view.root.position.y);
            guide.clip = '';
            guide.arrived = true;
        }
        const done = visit.finishEscort(roster.candidates);
        saveStreetFirstVisit(visit);
        this.refreshFirstVisitHud();
        if (done) this.onVisitCompleted(visit, hud);
    }

    /** 點到大街上的武將：目標且還沒找到的算「找到」，其他只顯示一句提示 */
    private onStreetTap(e: EventTouch): void {
        if (this.consumeGrabTouchEnd(e)) return;
        if (this.panMoved > PAN_TAP_SLOP) return;
        const ui = this.node.getComponent(UITransform);
        if (this.streetGift) { this.closeStreetGift(); return; }
        if (!ui || this.marriagePage || this.streetEncounter?.busy) return; // 說話頁開著時，冒泡上來的點擊不再挑下面的人
        if (this.social?.isPanelOpen()) { this.social.dismiss(); return; } // 人際選單／結親面板開著：點空白處只關面板
        const loc = e.getUILocation();
        const local = ui.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
        const at = this.toStreetPoint(local);
        const hit = this.actorAt(at.x, at.y);
        if (this.ringAct) { this.ringAct.skip(); return; }
        this.closeReply();
        const open = this.ring?.id;
        this.closeRing();
        if (hit && hit.id === open) return;
        if (!hit) { if (open === undefined && !this.residents?.tap(at.x, at.y)) this.passerbyTalk?.tap(at.x, at.y); return; }
        this.onPersonTapped(hit, at.x);
    }

    /** 首訪找人：玩家在街上或店裡認出本人（點到）才算一次；同一人不重複。回傳是否新算到。完成時走共用獎勵流程。 */
    private recordFirstVisitFound(id: string, a?: Actor): boolean {
        const visit = this.opts.visit;
        const hud = this.hud;
        if (!visit || !hud || visit.phase !== 'searching' || !visit.state.targetIds.includes(id)) return false;
        const res = visit.markFound(id);
        if (!res.newlyFound) return false;
        const gender = this.candidateOf(id)?.gender ?? 'm';
        hud.showLine(this.t(streetLineKey('life.street_first.found', gender), this.nameOf(id)));
        this.refreshFirstVisitHud();
        // 店裡的人不在街上，閃光要畫在街的座標上，所以只在街上閃
        if (a && !this.isShopInterior()) this.flashActor(a);
        saveStreetFirstVisit(visit);
        // 完成只更新 hud 文字與獎勵入帳，不開畫面，所以不擋劇情頁
        if (res.completed) this.onVisitCompleted(visit, hud);
        return true;
    }

    /** 首訪 HUD 刷新：還差幾人，每位未找到者附上可能地點（店名或「大街上」）。只在換店、換時段、找到人時呼叫，不每幀呼叫 */
    private refreshFirstVisitHud(): void {
        this.hud?.refresh((id) => this.nameOf(id), (id) => this.firstVisitPlaceOf(id));
    }

    /** 首訪目標的可能地點：有店（cfg.venues 內）給店名；在大街上、在家、拿不到都給「大街上」 */
    private firstVisitPlaceOf(id: string): string {
        const sceneId = this.venueChoiceOf(id, this.snapshot) ?? this.actors.find((x) => x.id === id)?.sceneId;
        if (sceneId && this.cfg.venues.indexOf(sceneId) >= 0) return this.shopNameOf(sceneId);
        return this.tr('life.street_first.where_street', '大街上');
    }

    /** 點到一位武將（街上的全身小人或左側頭像欄，流程相同）；tapX 為點擊處（街上點人才有，頭像欄不轉身） */
    private onPersonTapped(hit: Actor, tapX?: number): void {
        this.streetActs.stopActor(hit.id);
        const visit = this.opts.visit;
        const hud = this.hud;
        // 首訪找人：只有「還沒找到的目標」走找人分支（原行為）
        if (visit && hud && visit.phase === 'searching' && visit.state.targetIds.includes(hit.id) && !visit.state.foundIds.includes(hit.id)) {
            this.recordFirstVisitFound(hit.id, hit);
            return;
        }
        // 找人階段的非目標：先照舊出一句 not_target 提示（頂部提示列，不蓋打招呼泡泡）
        if (visit && hud && visit.phase === 'searching' && !visit.state.foundIds.includes(hit.id)) hud.showLine(this.t('life.street_first.not_target', this.nameOf(hit.id)));
        // 其餘（非首訪、已完成、非目標、已找到者）：點 Q 頭跳一句台詞泡泡（同一人連點換句），再開環形選單
        this.firstGuide?.notify('actor_opened');
        this.greetActor(hit, tapX);
        const opened = this.openRing(hit);
        // 劇情畫面開著時不顯示需求條（會蓋到對話框、頭像欄）；先用 fallback，storyFreeRect 暫不接
        this.social?.showNeeds(hit.id);
        this.showStoryWhy(hit);
        if (opened) this.ring?.menu.root.setSiblingIndex(this.node.children.length - 1);
    }

    /** 劇情、送禮、打工、帶路中不開選單 */
    private ringBlocked(a: Actor): boolean {
        return isRingBlocked({
            viewActive: a.view.root.active, onStreet: this.practiceSceneId === STREET_SCENE_ID,
            giftOpen: !!this.streetGift, marriageOpen: !!this.marriagePage,
            encounterBusy: !!this.streetEncounter?.busy, storyBlocks: !!this.story?.blocksMenu(a.id), storyHeld: !!this.storyHold[a.id],
            grabbed: a === this.grabbedActor, working: a === this.workActing, escorting: a === this.escortActor,
        });
    }

    private ringFigure(a: Actor): RingFigure {
        const h = this.bodyH(a);
        const big = this.isBigHeadStreet();
        return { id: a.id, node: a.view.root, headY: h * (big ? 0.5 : 0.8), headR: h * (big ? 0.56 : 0.28) };
    }

    /** 節點 space 內一點 → 本節點座標 */
    private toRingSpace(space: Node, x: number, y: number): Vec3 {
        const world = space.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(x, y, 0));
        return this.node.getComponent(UITransform)!.convertToNodeSpaceAR(world);
    }

    /** 選單不可蓋住的：頂列、底欄、角落按鈕、事件條、跳過鈕與名冊欄（本節點座標，左下角＋寬高）；泡泡不算，選單開時收起 */
    private ringKeepOut(): Rect[] {
        const out: Rect[] = [...this.cornerRects(), ...this.streetOverlayRects()];
        const skip = this.slotSkipRect; // 這個是左下原點
        if (skip) out.push({ x: skip.x - this.w / 2, y: skip.y - this.h / 2, w: skip.w, h: skip.h });
        if (this.storyZoom) out.push(storySkipRect(this.w, this.h, layoutFindButton(this.w, this.h, this.findAvoid).h));
        return ringFixedRects(this.w, this.h, [...out, ...(this.avatarColumn?.rects() ?? [])]);
    }

    /** 旁人、街坊、路人、大黃犬的頭（本節點座標，圓）：按鈕不壓到。全部都列，選單擠到遠處時也不蓋人 */
    private ringKeepOutHeads(target: Actor): { x: number; y: number; r: number }[] {
        const heads: { x: number; y: number; r: number }[] = [];
        for (const a of this.actors) {
            if (a === target || !a.view.root.active) continue;
            a.view.root.setPosition(a.walker.x, a.walker.y, 0); // 避讓照走位現況，不吃上一幀的節點位置
            const f = this.ringFigure(a);
            const p = this.toRingSpace(a.view.root.parent!, a.view.root.position.x, a.view.root.position.y + f.headY);
            heads.push({ x: p.x, y: p.y, r: f.headR * (this.worldNode.scale?.x || 1) });
        }
        const civ = this.civilians;
        const rects: TalkRect[] = civ ? civ.shownIndexes().map((i) => civ.rectOf(i)) : [];
        rects.push(...(this.residents?.rects() ?? []));
        const dog = this.residents?.dogRect();
        if (dog) rects.push(dog);
        for (const c of rectHeadCircles(rects)) {
            const p = this.toRingSpace(this.worldNode, c.x, c.y);
            heads.push({ x: p.x, y: p.y, r: c.r * (this.worldNode.scale?.x || 1) });
        }
        const f = this.ringFigure(target);
        const center = this.toRingSpace(target.view.root.parent!, target.view.root.position.x, target.view.root.position.y + f.headY);
        return ringZoomedHeads(heads, center, 1 + RING_ZOOM);
    }

    /** 選單範圍內（頭周圍一圈）的泡泡先收起：被點的人一定收，旁人的泡泡只收落在範圍內的；路人的泡泡同樣規則 */
    private hideRingBubbles(target: Actor, unit: number): void {
        const head = this.headPointOf(target);
        const reach = (RING_MAX_R_CSS + 60) * unit;
        const nearRing = (node: Node): boolean => {
            const at = bubbleLocalCenter(node, this.node);
            return Math.hypot(at.x - head.x, at.y - head.y) <= reach;
        };
        this.passerbyTalk?.setMuted(true, nearRing);
        this.residents?.setMuted(true, nearRing);
        for (const a of this.actors) {
            if (!a.view.root.active) continue;
            for (const name of ['LifeHeadBubble', 'LifeStoryBubble']) {
                const box = a.view.root.getChildByName?.(name);
                if (!box?.isValid || !box.active) continue;
                const at = bubbleLocalCenter(box, this.node);
                if (a !== target && Math.hypot(at.x - head.x, at.y - head.y) > reach) continue;
                box.active = false;
                this.ringHidden.push(box);
            }
        }
    }

    private restoreRingBubbles(): void {
        for (const box of this.ringHidden) if (box.isValid) box.active = true;
        this.ringHidden = [];
        this.passerbyTalk?.setMuted(false);
        this.residents?.setMuted(false);
    }

    private ringDialogue(): RingDialogue {
        return this.ringTalk ??= createLocalRingDialogue((id, action) => {
            const a = this.actors.find((x) => x.id === id);
            if (!a) return '';
            if (action === 'talk') return this.nextChatLine(a);
            return this.ownLine(this.realIdOfActor(id), 'greet') ?? this.tr('life.ring.done', RING_ZH['life.ring.done']);
        });
    }

    private openRing(a: Actor): boolean {
        this.closeRing();
        this.resetRingZoom();
        if (this.ringBlocked(a)) return false;
        this.layoutSlotSkip(); // 先排好跳過鈕，選單開著時它不再移動或冒出來
        a.view.root.setPosition(a.walker.x, a.walker.y, 0); // 選單照節點位置排，先和走位同步
        const realId = this.realIdOfActor(a.id);
        const actions = this.ringDialogue().actionsFor({
            id: a.id, bond: FriendshipService.getInstance().get(realId), family: services().session.isSpouse(realId),
        });
        if (this.courtship(realId).status === 'ready') actions.splice(Math.min(actions.length, RING_MAX - 1), 1, 'propose');
        if (swornEntryVisible(services().session.leadGeneralId, realId, isAdultId)) actions.splice(Math.min(actions.length, RING_MAX - 2), 1, 'sworn');
        // 首訪找人階段不放送禮（只看 phase，不看 giftUnlocked）；店內頭像環與人物檔案送禮不受影響
        if (this.opts.visit?.phase === 'searching') {
            const gi = actions.indexOf('gift');
            if (gi >= 0) actions.splice(gi, 1);
        }
        const unit = cssUnit(this.w, this.h);
        const moved: Record<string, { x: number; y: number }> = Object.create(null);
        const others = this.actors.filter((x) => x !== a && x.view.root.active);
        const camK = this.camK(); // 選單位移是畫面單位，走位是街的單位
        this.hideRingBubbles(a, unit);
        const menu = openLifeRingMenu({
            parent: this.node,
            person: this.ringFigure(a),
            neighbors: others.map((x) => this.ringFigure(x)),
            // 可站立範圍：扣掉頂列與底欄
            area: { x: -this.w / 2, y: -this.h / 2 + this.h * 0.16, w: this.w, h: this.h * 0.7 },
            unit,
            actions,
            keepOut: this.ringKeepOut(),
            keepOutCircles: this.ringKeepOutHeads(a),
            maxR: RING_MAX_R_CSS * unit,
            label: (id) => this.tr(`life.ring.${id}`, RING_ZH[`life.ring.${id}`]),
            onPick: (id) => this.pickRing(a.id, id),
            shift: (id, dx, dy) => {
                const x = others.find((o) => o.id === id);
                if (!x) return;
                const last = moved[id] ?? { x: 0, y: 0 };
                x.walker.x += dx / camK - last.x;
                x.walker.y += dy / camK - last.y;
                x.view.root.setPosition(x.walker.x, x.walker.y, 0);
                moved[id] = { x: dx / camK, y: dy / camK };
            },
        });
        this.ringZoom.x = a.walker.x;
        this.ringZoom.y = a.walker.y + this.ringFigure(a).headY;
        this.ring = { menu, id: a.id, size: `${this.w}x${this.h}`, pan: this.panX, camY: this.camY, moved };
        for (const x of others) this.dimActor(x, 150);
        return true;
    }

    private dimActor(a: Actor, opacity: number): void {
        if (!a.view.root.isValid) return;
        (a.view.root.getComponent(UIOpacity) ?? a.view.root.addComponent(UIOpacity)).opacity = opacity;
    }

    private closeRing(): void {
        const ring = this.ring;
        if (!ring) return;
        this.ring = null;
        this.restoreRingBubbles();
        ring.menu.close();
        // 收起：讓開的人直接歸位
        for (const a of this.actors) {
            this.dimActor(a, 255);
            const m = ring.moved[a.id];
            if (!m) continue;
            a.walker.x -= m.x;
            a.walker.y -= m.y;
            a.view.root.setPosition(a.walker.x, a.walker.y, 0);
        }
        if (this.built) this.layoutSlotSkip();
    }

    /** 結拜：規則全在 SwornPact（與結義堂同一套）；不能結時顯示原因與現有名單 */
    private async swearBrotherhood(generalId: string): Promise<void> {
        const session = services().session;
        const lead = session.leadGeneralId;
        if (!lead || !swornEntryVisible(lead, generalId, isAdultId)) return;
        const t = (key: string, ...args: string[]): string => args.reduce((s, v, i) => s.split(`{${i}}`).join(v), this.tr(key, SWORN_ZH[key]));
        const nameOf = (id: string): string => this.nameOf(id);
        const hint = swornEntryState({
            leadId: lead, targetId: generalId, state: session.swornState(), config: session.oathConfig,
            pairAffinity: (a, b) => session.pairAffinity(a, b), nameOf,
        }, t).hint;
        const title = { literal: t('life.sworn.title') };
        const close = { key: 'life.actor_menu.close', zhTW: SWORN_ZH['life.actor_menu.close'] };
        const tell = (lines: readonly string[]) => uiConfirm(this.node, { key: 'life-sworn-note', title, body: { literal: lines.join('\n') }, confirm: close });
        let reason = hint;
        if (!reason) {
            // 對方同意＝好感達門檻（SwornPact 檢查）；玩家同意＝這裡按確定
            const answer = await uiConfirm(this.node, {
                key: 'life-sworn-ask', title, body: { literal: t('life.sworn.ask', nameOf(lead), nameOf(generalId)) },
                confirm: { key: 'life.ring.sworn', zhTW: '結拜' }, cancel: close,
            });
            if (answer !== 'confirm' || !this.isValid) return;
            const result = await session.formSwornPact([lead, generalId]);
            if (!this.isValid) return;
            if (result.ok) { await tell(swornRiteLines(nameOf(lead), nameOf(generalId), t)); return; }
            reason = t('life.sworn.hint.generic');
        }
        await tell([reason, ...swornRosterRows(session.swornState(), nameOf, t)]);
    }

    private pickRing(lifeId: string, action: RingActionId): void {
        const a = this.actors.find((x) => x.id === lifeId);
        this.closeRing();
        if (!a) return;
        this.social?.hideNeeds();
        const realId = this.realIdOfActor(lifeId);
        if (action === 'gift') { this.openStreetGift(a, realId); return; }
        if (action === 'propose') { this.openProposal(a, realId); return; }
        if (action === 'sworn') { void this.swearBrotherhood(realId); return; }
        this.greeting[a.id] = { dir: 0, t: 0 };
        this.actHold = a.id;
        void this.ringDialogue().talk({ id: lifeId, bond: FriendshipService.getInstance().get(realId) }, action).then((reply) => {
            if (!this.isValid || !a.view.root.isValid) return;
            const line = reply.line.startsWith('life.') ? '' : reply.line;
            const session = services().session;
            const r = reply.friendshipId ? session.applyFriendshipAction(reply.friendshipId, realId) : null;
            if (r?.applied && session.hasSaveService) void session.save().catch(() => undefined);
            const head = this.headPointOf(a);
            this.ringAct = playRingAct({
                parent: this.node, x: head.x, y: head.y, unit: cssUnit(this.w, this.h), action, delta: r?.applied ? r.delta : 0,
                onDone: () => {
                    this.ringAct = null;
                    if (!this.isValid || !a.view.root.isValid) return;
                    this.startGesture(a, null, reply.mood === 'angry' ? 'anger' : reply.mood === 'calm' ? 'sweat' : 'heart', this.greetSec);
                    if (line) showLifeHeadBubble(a.view.root, a.id, line, this.bodyH(a) + 4);
                    if (action === 'talk' && line) this.openReply(a);
                    else this.actHold = null;
                },
            });
        });
    }

    /** 對方頭頂（本節點座標） */
    private headPointOf(a: Actor): Vec3 {
        const p = a.view.root.position;
        const world = a.view.root.parent!.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(p.x, p.y + this.bodyH(a), 0));
        return this.node.getComponent(UITransform)!.convertToNodeSpaceAR(world);
    }

    private openReply(a: Actor): void {
        this.closeReply();
        this.actHold = a.id;
        this.ringReply = openRingReply(this.node, -this.h * 0.24, cssUnit(this.w, this.h), (pick) => {
            this.closeReply();
            if (pick === 'end' || !a.view.root.isValid) return;
            const line = this.nextChatLine(a);
            this.startGesture(a, null, pick === 'tease' ? 'snicker' : 'heart', this.greetSec);
            if (line && !line.startsWith('life.')) showLifeHeadBubble(a.view.root, a.id, line, this.bodyH(a) + 4);
        });
    }

    private closeReply(): void {
        this.actHold = null;
        if (this.ringReply?.isValid) this.ringReply.destroy();
        this.ringReply = null;
    }

    private ringHeld(id: string): boolean {
        return this.ring?.id === id || this.actHold === id;
    }

    private stopAct(): void {
        this.ringAct?.close();
        this.ringAct = null;
        this.closeReply();
    }

    /** 選單開著時本人停步、讓開的人不走；被打斷、拖街景、轉向就收掉 */
    private tickRing(): void {
        const ring = this.ring;
        if (!ring) return;
        const a = this.actors.find((x) => x.id === ring.id);
        if (!a || this.ringBlocked(a) || ring.size !== `${this.w}x${this.h}` || ring.pan !== this.panX || ring.camY !== this.camY) { this.closeRing(); return; }
        for (const id of [ring.id, ...Object.keys(ring.moved)]) {
            const g = this.greeting[id] ?? (this.greeting[id] = { dir: 0, t: this.greetHopSec });
            g.t = Math.min(g.t, this.greetHopSec);
        }
    }

    private readonly chatTaps = new Map<string, number>();
    private readonly headTextures: Texture2D[] = [];
    /** 按需載入：每位武將目前掛著的貼圖（離開大街就 decRef 放掉）與已在大街載入的人 */
    private readonly actorTex = new Map<string, Texture2D>();
    private readonly figureLoaded = new Set<string>();
    /** 大街上已換成走路格圖的武將（離場時 destroy） */
    private readonly walkFigures = new Map<string, LifeWalkSheetFigure>();
    /** 第二層版面：彈跳大頭與商店街長街（lifeStreetStyle.bigHead） */
    private readonly bigHeads = new Map<string, LifeStreetBigHead>();
    private longArt: LifeStreetLongArt | null = null;
    /** 大街是否正送出長街邊底圖（離開時要還原成收掉） */
    private streetBleedOn = false;

    /** 點人：停步、（街上點人時）轉向點擊處、跳一下；greetSec 秒後由 stepGreet 恢復行程 */
    private greetActor(a: Actor, tapX?: number): void {
        if (this.greeting[a.id]) { this.greeting[a.id].t = 0; return; }
        const dir: -1 | 1 | 0 = tapX === undefined ? 0 : (tapX < a.walker.x ? -1 : 1);
        this.greeting[a.id] = { dir, t: 0 }; // 站在原地：挪人會讓環形選單和人分家
        if (dir !== 0 && a.dir !== dir) { a.dir = dir as typeof a.dir; this.anim.setFacing(a.handle, a.dir); }
        if (a.clip !== 'idle') { a.clip = 'idle'; this.anim.play(a.handle, 'idle'); }
        this.sayGreet(a);
    }

    /** 大街上在這裡停下：和走不開的人（招呼、做事、聊天、頭上有泡泡）太擠就挪到旁邊；其他人會自己讓開 */
    private settleActor(a: Actor): void {
        if (!this.streetBandOn || this.practiceSceneId !== STREET_SCENE_ID || a.sceneId !== STREET_SCENE_ID) return;
        const chat = this.motion.chat;
        const others: { x: number; y: number }[] = [];
        for (const o of this.actors) {
            if (o === a || !o.view.root.active || o.sceneId !== STREET_SCENE_ID || this.streetOverflow.has(o.id)) continue;
            const stopped = !!this.greeting[o.id];
            if (!stopped && o.id !== this.habits.active?.id && o.id !== chat?.aId && o.id !== chat?.bId && !hasLifeBubble(o.view.root)) continue;
            const w = o.walker;
            others.push(w.phase === 'walk' && !stopped ? { x: w.tx, y: w.ty } : { x: w.x, y: w.y });
        }
        settleStopped(this.motionField(), a.walker, others);
    }

    /** 打招呼的一句：心情×好感×往事挑已翻譯的句；都沒有就退回 nextChatLine（不露 key、不空泡泡） */
    private sayGreet(a: Actor): void {
        // 先用和大街其他場景台詞同一套一般台詞挑句；缺句才退回原本的心情×好感×往事挑句
        const shared = usableGreetText(this.venueCardHost().lineFor(a.id));
        const text = shared ?? usableGreetText(this.greetFallbackLine(a));
        if (!text || isLineBlockedFor(this.realIdOfActor(a.id), text)) return; // 沒有譯文就不顯示空泡泡或 key
        const payload = buildLineBubblePayload(a.id, text);
        emitLineBubble(payload);
        if (shouldDrawFallbackBubble(hasLineBubbleListener(), payload)) showLifeHeadBubble(a.view.root, a.id, text, this.bodyH(a) + 4);
    }

    /** 打招呼與地圖狀態卡共用的心情規則 */
    private greetMoodFor(realId: string): GreetMood {
        const flags = greetStoryFlagsOf(services().session.lifeStory, realId);
        return greetMoodOf({ friendship: FriendshipService.getInstance().get(realId), quarrelPending: flags.quarrelPending, drunk: flags.drunk });
    }

    /** 缺一般台詞時的原本挑句：心情→往事→好感→退回 nextChatLine */
    private greetFallbackLine(a: Actor): string | null {
        const realId = this.realIdOfActor(a.id);
        const friendship = FriendshipService.getInstance().get(realId);
        const mood = this.greetMoodFor(realId);
        const affinity = services().dialogue.affinityLineSource(() => services().i18n.currentLocale);
        void affinity.ensure('greet');
        return pickGreetText(mood, {
            moodLine: (m) => {
                const key = greetMoodKeyOf(m);
                if (!key) return null;
                const text = this.t(key);
                return text && text !== key ? text : null;
            },
            recallLine: () => this.story?.recallLineFor(realId) ?? null,
            affinityLine: () => affinity.pick(realId, 'greet', friendship)?.text ?? null,
        }) ?? this.nextChatLine(a);
    }

    /** 打招呼中：站定、跳一下，時間到就移除，讓主迴圈恢復走路 */
    private stepGreet(a: Actor, g: { dir: -1 | 1 | 0; t: number }, dt: number): void {
        g.t += dt;
        const bodyH = this.bodyH(a);
        const hop = g.t < this.greetHopSec ? Math.abs(Math.sin(g.t * 10)) * bodyH * 0.14 : 0;
        a.view.root.setPosition(a.walker.x, a.walker.y + hop, 0);
        a.view.setFullBodyHeight(bodyH);
        this.symbols.system.move(a.symId, a.walker.x, a.walker.y + bodyH + this.layout.headH * 0.45, this.headIconH(a));
        if (g.t >= this.greetSec) delete this.greeting[a.id];
    }

    private courtship(realId: string): ReturnType<typeof courtshipStatus> {
        const session = services().session;
        const threshold = session.bondMarriageThreshold(realId);
        return courtshipStatus({ eligible: threshold !== null, married: session.isSpouse(realId), bond: session.bondAffinityOf(realId), threshold: threshold ?? 0 });
    }

    private courtshipNote(realId: string): string | undefined {
        const c = this.courtship(realId);
        const session = services().session;
        if (c.status === 'none' && !session.isAdultHousehold() && session.isAdultGeneral(realId)
            && session.roster.some((g) => g.id === realId && g.gender === '女')) {
            const notice = session.householdMarriageNotice();
            return this.tr(notice.key, notice.text);
        }
        if (c.status === 'building') return this.tr('life.marriage.missing', '還差 {0} 就可以提親', String(c.missing));
        if (c.status === 'ready') return this.tr('life.marriage.ready', '交情夠了，可以提親');
        return c.status === 'married' ? this.tr('life.marriage.married', '你的家人') : undefined;
    }

    /** 提親頁：送出後照結緣公式擲一次；答應就接喜酒頁，沒答應扣交情 */
    private openProposal(a: Actor, realId: string): void {
        const session = services().session;
        if (!session.isAdultGeneral(realId)) return; // 提親與喜酒只給成年人
        if (!session.isAdultHousehold()) return;
        const name = this.nameOf(a.id);
        const file = realId.replace(/-/g, '_');
        this.closeTalk();
        const close = (): void => { this.marriagePage?.close(); this.marriagePage = null; };
        const page = new LifeMarriagePage(this.node, this.w, this.h,
            [`sprites/generals/${file}_portrait/texture`, `sprites/generals/avatars/${file}_avatar/texture`], close);
        this.marriagePage = page;
        const runtime = bondingRuntimeFor(session);
        const when = { year: session.gameTime.currentYear, season: session.gameTime.currentSeason };
        const state = runtime.proposalStateFor(realId, session.bondAffinityOf(realId), false);
        const bonus = oathMatchmakerBonus(session.swornState(), realId, session.roster.filter((g) => g.id !== realId).map((g) => g.id)).bonusPct;
        const back = `‹ ${this.t('life.sign.mkt_street')}`;
        let sent = false;
        page.show({
            back,
            title: this.tr('life.marriage.propose', '提親'),
            subtitle: this.tr('life.marriage.propose_to', '把玉佩送給{0}', name),
            bg: 'life/scenes/mkt_street/texture',
            decor: ['life/wedding/wedding_jade_pendant/texture'],
            speaker: name,
            line: this.tr('life.marriage.propose_line', '你手裡拿的是什麼？怎麼笑得那麼奇怪。'),
            notes: [
                this.tr('life.marriage.jade', '一對玉佩：一人一塊，收下就算說定了'),
                this.tr('life.marriage.chance', '{0}答應的機會 {1}%', name, String(proposalChance(state, when, 0, bonus))),
                this.tr('life.marriage.fail_hint', '沒答應的話，交情會少 {0}', String(-bondingConfig.rejectFavorDelta)),
            ],
            secondary: { title: this.tr('life.marriage.later', '再想想'), onTap: close },
            primary: {
                title: this.tr('life.marriage.send', '送出玉佩'),
                onTap: () => {
                    if (sent) return;
                    sent = true;
                    const res = BondingSuccessService.attemptBondingProposal(state, { ...when, compatibilityK: 0, matchmakerBonus: bonus, rollPercent: Math.floor(Math.random() * 100) });
                    runtime.commitProposal(realId, res.nextState);
                    const enroll = res.success ? session.enrollBondSpouse(realId) : null;
                    const joined = enroll?.ok === true;
                    if (!res.success && !res.isMatchmakerFallback) session.giftFemale(realId, bondingConfig.rejectFavorDelta);
                    if (joined && session.hasSaveService) void session.save().catch(() => undefined);
                    const weddingLines = banquetLines((k: string): string | undefined => this.tr(k, '') || undefined);
                    const weddingPair = weddingLines.couple;
                    const showResult = (): void => page.show(joined ? {
                        back,
                        bg: this.h > this.w ? 'life/scenes/wedding_hall_portrait/texture' : 'life/scenes/wedding_hall_landscape/texture',
                        decor: ['life/wedding/wedding_red_silk', 'life/wedding/wedding_petals', 'life/wedding/wedding_wine_cup']
                            .map((p) => `${p}/texture`),
                        guests: WEDDING_GUEST_QHEADS.map((n) => `life/wedding/guest_qheads/${n}/texture`),
                        title: this.tr('life.marriage.wedding', '喜酒'),
                        subtitle: this.tr('life.marriage.wedding_sub', '今天辦喜事'),
                        speaker: this.tr('life.marriage.guest', '賓客'),
                        line: weddingLines.blessing,
                        notes: [
                            this.tr('life.marriage.joined', '{0}成為你的家人了', name),
                            `${weddingPair.a.speaker}：${weddingPair.a.text}`,
                            `${weddingPair.b.speaker}：${weddingPair.b.text}`,
                        ],
                        primary: { title: this.tr('life.marriage.go_home', '一起回家'), onTap: close },
                    } : {
                        back,
                        title: this.tr('life.marriage.propose', '提親'),
                        subtitle: this.tr('life.marriage.not_yet', '這次沒成'),
                        speaker: name,
                        line: res.success
                            ? bondSpouseSuccessLine(enroll?.reason, name, (k, f, ...a) => this.tr(k, f, ...a), this.tr('life.marriage.no_room', '家裡現在住不下，改天再說吧。'))
                            : this.tr('life.marriage.declined', '我還想再看看。下次可別又空著手來！'),
                        notes: res.success || res.isMatchmakerFallback ? [] : [this.tr('life.marriage.lost', '交情少了 {0}', String(-bondingConfig.rejectFavorDelta))],
                        primary: { title: this.tr('life.marriage.ok', '知道了'), onTap: close },
                    });
                    if (joined && LIFE_NEW_WEDDING_GUEST) this.openWeddingGuest(name, weddingLines.blessing, showResult);
                    else showResult();
                },
            },
        });
    }

    /** 新版大街「走過去聊」：一頁兩張卡，聊鈕換下一句；返回關頁 */
    /** 新版喜宴賓客小窗：祝賀、敬酒、聊天；離開後呼叫 onDone（接回喜酒頁） */
    private openWeddingGuest(name: string, blessing: string, onDone: () => void): void {
        this.weddingGuest?.node.destroy();
        let text = blessing;
        const close = (): void => {
            page.hide();
            page.node.destroy();
            if (this.weddingGuest === page) this.weddingGuest = null;
            onDone();
        };
        const page: UxPage = new UxPage(this.node, 'WeddingGuest', ({ width, height, insets }) => weddingGuestWindow(width, height, {
            title: this.tr('life.wedding_guest.title', '賓客・{0}', name),
            line: text,
            actions: weddingGuestActions([
                { action: 'bless', label: this.tr('life.wedding_guest.bless', '祝賀') },
                { action: 'toast', label: this.tr('life.wedding_guest.toast', '敬酒') },
                { action: 'chat', label: this.tr('life.wedding_guest.chat', '聊天') },
            ], services().session.isAdultHousehold()),
            closeLabel: this.tr('life.wedding_guest.leave', '離開'),
        }, insets), (action) => {
            if (action === 'close') { close(); return; }
            if (action === 'bless') text = this.tr('life.wedding_guest.bless_line', '恭喜恭喜，祝你白頭偕老！');
            else if (action === 'toast') text = this.tr('life.wedding_guest.toast_line', '乾了這杯！');
            else text = this.tr('life.wedding_guest.chat_line', '今天人多，茶都不夠喝。');
            page.render();
        });
        this.weddingGuest = page;
        page.show();
        page.render();
    }

    private closeTalk(): void {
        this.closeRing();
        this.stopAct();
        this.actHold = null;
        this.resetRingZoom();
        this.closeStreetGift();
        this.social?.hideNeeds();
    }

    private bondRatio(realId: string): number {
        return services().session.bondAffinityOf(realId) / 100;
    }

    private nextChatLine(a: Actor): string {
        const n = this.chatTaps.get(a.id) ?? 0;
        this.chatTaps.set(a.id, n + 1);
        const recalled = this.story?.recallLineFor(this.realIdOfActor(a.id)); // 提起最近和誰發生的事
        if (recalled) return recalled;
        return this.ownLine(this.realIdOfActor(a.id), 'chat') ?? this.t(actorChatKey(a.id, n));
    }

    /** 本人台詞；沒載好或沒句回 null（呼叫端用通用句） */
    private ownLine(realId: string, occasion: 'chat' | 'greet'): string | null {
        void this.chatVoice.prepare();
        return this.chatVoice.line(realId, occasion, FriendshipService.getInstance().get(realId));
    }

    /** 兩位武將搭話時說話那位的本人台詞 */
    private duoLine(speakerId: string, partnerId: string, turn: number): string | null {
        const speaker = this.realIdOfActor(speakerId);
        const partner = this.realIdOfActor(partnerId);
        void this.chatVoice.prepare();
        return this.chatVoice.duo(speaker, partner, turn, services().session.pairAffinity(speaker, partner));
    }

    /** 缺譯時顯示中文（四語系由翻譯管理員依 i18n-requests 補） */
    private tr(key: string, fallback: string, ...args: string[]): string {
        const text = this.t(key, ...args);
        return text && text !== key ? text : args.reduce((s, v, i) => s.replace(`{${i}}`, v), fallback);
    }

    /** 大街送禮：下方滑出禮物列 */
    private openStreetGift(a: Actor, realId: string): void {
        this.closeStreetGift();
        const head = this.headPointOf(a);
        this.actHold = a.id;
        this.streetGift = openLifeRingGiftBar({
            parent: this.node,
            generalId: realId,
            w: this.w, h: this.h, unit: cssUnit(this.w, this.h),
            target: { x: head.x, y: head.y },
            // 讓開最下排的找人／城市地圖鈕與事件條
            floor: Math.max(0, ...[layoutFindButton(this.w, this.h, this.findAvoid), this.streetEncounter?.barRect()].map((r) => (r ? r.y + r.h + this.h / 2 : 0))),
            t: this.t,
            onMake: () => this.openGiftPractice(realId),
            onBack: () => this.closeStreetGift(),
            onSent: () => this.closeStreetGift(),
            onResult: ({ line }) => {
                if (this.isValid && a.view.root.isValid) showLifeHeadBubble(a.view.root, a.id, line, this.bodyH(a) + 4);
            },
        });
    }

    /** 「去做一件」：直接開對方喜歡的那項練習；關掉練習回大街。沒有對應才開總頁 */
    private openGiftPractice(realId: string): void {
        if (this.node.getChildByName('LifeSkillPractice')) return;
        this.closeStreetGift();
        const spots = this.practiceSpots.map((p) => p.spot).filter((sp) => PRACTICE_GAME_IDS.includes(sp.game));
        const made = Object.keys(lifeSkillWorksJson.skills);
        const skillId = pickGiftPracticeSkill(realId, made.filter((id) => !!findSkillPlay(id) || spots.some((sp) => sp.skillId === id)));
        if (!skillId) { this.openSkillPractice(); return; }
        const game: PracticeGameId = spots.find((sp) => sp.skillId === skillId)?.game ?? 'timing';
        const generalId = this.pickStandInGeneral()?.id ?? PROTAGONIST_PRACTICE_ID;
        const levelBefore = services().session.lifeSkills.levels(generalId)[skillId] ?? 0;
        this.registerPractice(LifeSkillPracticePanel.open(this.node, this.t, (practiced) => this.onPracticeClosed(generalId, skillId, levelBefore, practiced), { generalId, game, skillId, storage: lifeHintStorage() }));
    }

    private closeStreetGift(): void {
        this.streetGift?.close();
        this.streetGift = null;
        this.actHold = null;
    }

    private figurePathOf(id: string): string | null {
        const p = pickVenueFigurePath(this.realIdOfActor(id), (q) => resources.getInfoWithPath(`${q}/texture`, Texture2D) !== null);
        return p ? `${p}/texture` : null;
    }

    /** 按需載全身圖（每幀輕量檢查）：只有目前在大街上、有圖的人才載；離開大街就放掉自己那一份引用（店內共用同一張貼圖，靠引用計數） */
    private syncStreetFigures(): void {
        this.actors.forEach((a) => {
            const want = a.sceneId === STREET_SCENE_ID && !!a.figure && !this.streetOverflow.has(a.id);
            if (want && !this.figureLoaded.has(a.id)) {
                this.figureLoaded.add(a.id);
                this.applyActorFigure(a);
            } else if (!want && this.figureLoaded.has(a.id)) {
                this.figureLoaded.delete(a.id);
                this.releaseActorFigure(a);
            }
        });
    }

    private releaseActorFigure(a: Actor): void {
        const wf = this.walkFigures.get(a.id);
        if (wf) { this.walkFigures.delete(a.id); wf.destroy(); }
        a.view.root.active = false;
        this.bigHeads.get(a.id)?.destroy();
        this.bigHeads.delete(a.id);
        const tex = this.actorTex.get(a.id);
        if (!tex) return;
        this.actorTex.delete(a.id);
        const i = this.headTextures.indexOf(tex);
        if (i >= 0) this.headTextures.splice(i, 1);
        if (a.view.root.isValid) a.view.clearFaceFrames(); // 先讓節點放手，再還圖
        tex.decRef();
    }

    /** 換上 Q 版全身圖；沒有圖的人不站出來（改列左側頭像欄），不再畫圓形 Q 頭 */
    private applyActorFigure(a: Actor): void {
        if (!a.figure) return;
        const walk = this.isBigHeadStreet() ? null : this.walkSheetOf(a.id);
        if (!walk) { this.applyFullBodyFigure(a); return; }
        // 有走路格圖：先用格圖；載失敗（或設定不合法）才退回全身圖
        void loadWalkSheetTexture(walk).then((tex) => {
            if (!this.isValid) return;
            if (tex) this.attachWalkFigure(a, tex, walk);
            else this.applyFullBodyFigure(a);
        });
    }

    /** 這位武將的走路格圖設定（沒有或不合法＝null，維持原樣） */
    private walkSheetOf(lifeId: string): WalkSheetConfig | null {
        return findWalkSheet(walkSheetsJson as unknown as WalkSheetManifest, this.realIdOfActor(lifeId));
    }

    /** 掛上走路格圖（與全身圖互斥；仍在大街上、還沒掛過才掛） */
    private attachWalkFigure(a: Actor, tex: Texture2D, cfg: WalkSheetConfig): void {
        if (!this.isValid || !a.view.root.isValid) return;
        if (!this.figureLoaded.has(a.id) || this.walkFigures.has(a.id) || this.actorTex.has(a.id)) return;
        this.walkFigures.set(a.id, LifeWalkSheetFigure.attach(a.view, tex, cfg, this.bodyH(a)));
        a.view.root.active = true;
        this.symbols.system.setHeadActivity(a.symId, a.activity);
    }

    /** 每幀（anim 之後）同步走路格圖：走／停、朝向、身高、影子 */
    private syncWalkFigures(dt: number): void {
        if (this.walkFigures.size === 0) return;
        for (const a of this.actors) {
            const wf = this.walkFigures.get(a.id);
            if (wf) wf.follow(a.walker.x, a.walker.y, this.bodyH(a), dt);
        }
    }

    /** 拆掉全部走路格圖（離場或場景銷毀前）；節點已銷毀時只放掉記錄 */
    private artScope: ResourceScope | null = null;

    /** 大街直接 resources.load 的圖掛在這裡，onDestroy 時一起歸還 */
    private streetArt(): ResourceScope {
        return this.artScope ??= services().resource.scope('LifeStreet');
    }

    private clearWalkFigures(): void {
        const all = Array.from(this.walkFigures.values());
        this.walkFigures.clear();
        for (const wf of all) wf.destroy();
    }

    /** 全身圖（既有做法）；沒有格圖、或格圖載失敗時走這裡 */
    private applyFullBodyFigure(a: Actor): void {
        if (!a.figure) return;
        const headPath = this.isBigHeadStreet() ? bigHeadPathOf(this.realIdOfActor(a.id)) : null;
        const path = headPath ?? a.figure;
        const art = this.streetArt();
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex) return;
            art.hold(tex); // 離開大街時歸還；載入途中已離開（範圍已關）也會讓它可被釋放
            if (!this.isValid || !a.view.root.isValid) return;
            // 載入途中已離開大街，或已掛過：不重複 addRef
            if (!this.figureLoaded.has(a.id) || this.actorTex.has(a.id)) return;
            tex.addRef();
            this.headTextures.push(tex);
            this.actorTex.set(a.id, tex);
            if (headPath) {
                const realId = this.realIdOfActor(a.id);
                this.bigHeads.set(a.id, LifeStreetBigHead.attach(a.view, tex, headPath,
                    { realId, name: this.nameOf(a.id), female: this.candidateOf(a.id)?.gender === 'f' }, this.layout.headH, this.bodyH(a), cssUnit(this.w, this.h)));
                a.view.motionRefH = this.motionRef();
                a.view.root.active = true;
                this.symbols.system.setHeadActivity(a.symId, a.activity);
                return;
            }
            const f = new SpriteFrame();
            f.texture = tex;
            const aspect = tex.height > 0 ? tex.width / tex.height : 0.6;
            a.view.setFullBody(f, aspect, this.layout.headH, this.bodyH(a), chibiBodyFit(bodyScaleJson as unknown as ChibiBodyFile, a.figure ?? ''));
            a.view.motionRefH = this.motionRef();
            a.view.root.active = true;
            this.symbols.system.setHeadActivity(a.symId, a.activity);
        });
    }

    /** 這位武將現在該畫多高：玩家的大街依遠近，原型街固定 */
    private bodyH(a: Actor): number {
        if (!this.streetBandOn) return this.layout.headH * 2;
        // 大頭版面固定大小（跟店門一樣高）；全身版面才近大遠小
        return this.isBigHeadStreet() ? bigHeadSize(this.h) : streetFigureHeight(this.h, this.isStreetPortrait(), a.walker.y);
    }

    /** 頭上圖示大小：大頭版面不能比大頭還大 */
    private headIconH(a: Actor): number {
        return this.isBigHeadStreet() ? Math.min(this.layout.headH, this.bodyH(a)) : this.layout.headH;
    }

    /** 玩家的大街用第二層版面（開關關掉就回舊版全身大街） */
    private isBigHeadStreet(): boolean {
        return !!this.opts.visit && lifeStreetStyle.bigHead;
    }

    /** 大頭版面的長街腳站帶（畫面座標，y 向上）；舊版或不是玩家的大街回 undefined（沿用原本的走動帶） */
    private feetBand(worldW: number): { bottom: number; top: number } | undefined {
        if (!this.isBigHeadStreet() || !this.isPlayerStreet()) return undefined;
        // 橫拿：長街路面在畫面最下緣，會被按鈕列與事件橫條蓋住，改用橫拿大頭帶
        if (!this.isStreetPortrait()) return landscapeHeadBand(this.h);
        return longStreetFeetBand(worldW, this.h, bigHeadTagPx(this.w, this.h), true);
    }

    /** 路人跟武將用同一條腳站帶（直拿＝中段空地）；沒有長街帶時沿用版面地面 */
    private placePasserby(): void {
        if (!this.civilians) return;
        const worldW = this.streetWorldW();
        const f = this.feetBand(worldW);
        const d = passerbyDiameter(this.w, this.h);
        this.syncResidents();
        // 街坊優先：路人與街坊合計不超過上限
        this.civilians.setMaxVisible(passerbyMaxVisible(this.w, this.h) - (this.residents?.count ?? 0));
        const avoid = this.passerbyAvoidRects();
        const band = f ? { x: -worldW / 2, y: f.bottom, w: worldW, h: f.top - f.bottom } : this.layout.ground;
        this.crowdDirty = false;
        if (f) { this.placeCrowdSpots(worldW, d); return; }
        this.residents?.layer.place(band, !!f, d, avoid);
        this.civilians.place(band, !!f, d, avoid.concat(this.residents?.rects() ?? []));
    }

    /** 長街：街坊、路人、狗一次排好，彼此不疊、不壓武將與店名，進街看得到的範圍優先 */
    private placeCrowdSpots(worldW: number, d: number): void {
        const portrait = this.isStreetPortrait();
        const k = this.camK();
        const pan = clampPan(portrait ? worldW : 0, worldW * k, this.w);
        const camY = this.entryCamera(k); // 進街鏡位
        const residents = this.residents?.count ?? 0;
        const tap = STREET_TAP_CSS * cssUnit(this.w, this.h);
        const size = bigHeadSize(this.h);
        const tag = bigHeadTagPx(this.w, this.h);
        // 畫面上的浮層在進街鏡位換算成街的座標
        const avoid: TalkRect[] = this.passerbyAvoidRects().concat(
            topBarAvoid(this.h, k, camY, streetTopBarH(this.w, this.h)),
            this.streetOverlayRects().map((r) => screenToWorldRect(r, pan, camY, k)),
            this.generalSpots.map((s) => generalYardRect(s, size, tag, tap)),
            portrait && this.isBigHeadStreet() ? [walkBandAvoid(this.feetBand(worldW)!, size, tag)] : [],
            // 名字牌不可壓店名招牌
            this.longArt?.plateRects() ?? []);
        const fontSize = Math.max(18, Math.round(d * 0.3));
        const spots = placeStreetCrowd({
            count: passerbyMaxVisible(this.w, this.h) + 1, d, fontSize, avoid, named: portrait ? residents : 0, // 橫拿路面點較密，名字落在兩排之間的空隙
            view: { x: (-this.w / 2 - pan) / k, w: this.w / k }, points: roadSpots(portrait, worldW, this.h),
        });
        const roam = d * CROWD_ROAM_REL;
        // 順序：街坊、狗、路人；路人保留名額先扣下，街坊與狗不可占走
        const part = splitCrowdSpots(spots, residents, passerbyReserve(this.w, this.h), dogRoadFilter(portrait, worldW, this.h));
        this.residents?.placeAt(part.residents, d, roam, part.dog);
        this.civilians?.placeAt(part.passerby, d, roam);
    }

    /** 依時段與季數換街坊（名單、直徑、語系沒變就不動）；回傳有沒有換 */
    private syncResidents(): boolean {
        if (!this.civilians) return false;
        const list = pickStreetResidents(slotOfSeq(this.slotSeq), this.absSeason(), residentCrowdCap(this.w, this.h));
        const locale = services().i18n.currentLocale;
        const d = passerbyDiameter(this.w, this.h);
        const key = list.map((r) => r.id).join() + '|' + locale + '|' + Math.round(d);
        if (key === this.residents?.key) return false;
        this.residents?.destroy();
        this.residents = new StreetResidentCrowd(key, list, this.worldNode, this.actorLayer, d, locale, passerbyFrameColor(), this.residentTalk(),
            (key) => services().i18n.t(key));
        const minor = hasMinorResident(list);
        this.civilians.blocked = (i) => minor && passerbyZhOnly(passerbyOccupation(PASSERBY_TALK, i));
        return true;
    }

    /** 鏡頭倍率：只有橫拿的玩家大街會拉近 */
    private camK(): number {
        return this.isPlayerStreet() && this.isBigHeadStreet() ? streetCamZoom(this.w, this.h) : 1;
    }

    /** 進街鏡位的上下位移：上排店名牌完整落在標題列下方 */
    private entryCamera(k: number): number {
        return entryCamY(this.h, k, streetTopBarH(this.w, this.h), this.longArt?.plateRects() ?? []);
    }

    private clampStreetPan(x: number): number {
        return clampPan(x, this.worldW * this.camK(), this.w);
    }

    private placeWorld(): void {
        const k = this.camK();
        this.worldNode.setScale(k, k, 1);
        this.worldNode.setPosition(this.panX, this.camY, 0);
        this.hud?.setPlateRects(this.hudPlateRects());
    }

    /** 店內左側頭像欄的上緣（畫面中心為原點的 y）：首訪小標要在它上方讓出空隙；大街沒有欄回傳 undefined */
    private hudRailTopY(): number | undefined {
        if (!this.isShopInterior()) return undefined;
        const lay = rosterRailLayout(1, this.avatarRailView(true));
        const tops = lay.slots.concat(lay.prev ? [lay.prev] : []).map((r) => r.y + r.h);
        return tops.length > 0 ? Math.max(...tops) : undefined;
    }

    /** 店名牌在畫面上的框（螢幕座標）：首訪任務條要避開 */
    private hudPlateRects(): { x: number; y: number; w: number; h: number }[] {
        const k = this.camK();
        return (this.longArt?.plateRects() ?? []).map((r) => ({ x: this.panX + r.x * k, y: this.camY + r.y * k, w: r.w * k, h: r.h * k }));
    }

    private motionField(): ReturnType<typeof streetMotionField> {
        const field = streetMotionField(this.layout, this.w, this.h, this.panX, this.camK());
        // 直拿大頭比全身寬：走動、聊天的間距改用大頭算；兩排都算擠（不設 depth），走動才不會疊到另一排的頭上
        if (this.isStreetPortrait() && this.isBigHeadStreet()) return portraitHeadField(field, bigHeadSize(this.h) * PORTRAIT_HEAD_GAP_REL);
        return field;
    }

    /** 小劇場的倍率：不比大街鏡頭遠 */
    private storyK(): number {
        return Math.max(STORY_ZOOM, this.camK());
    }

    /** 大街世界層寬度（relayout 與換場景判斷共用） */
    /** 直屏路人泡泡寬不大於鐵匠鋪店面寬（地圖寬 144，同 life-market-map.json 的 smithy）；橫屏不設 */
    private chatterOpts(): { maxWidthPx: number } | undefined {
        if (!this.isStreetPortrait()) return undefined;
        return { maxWidthPx: shopScreenWidth(SMITHY_SHOP_MAP_W, this.streetWorldW(), this.h, this.camK()) };
    }

    private streetWorldW(): number {
        const base = this.isStreetPortrait() ? portraitStreetWidth(this.w, this.h) : this.w;
        return this.isBigHeadStreet() && this.isPlayerStreet() ? longStreetWorldWidth(base, this.h) : base;
    }

    /** 大街上會蓋住小人的浮層（找人鈕、信封鈕、路上事件橫條）；站位要讓開它們（畫面座標，原點在中心） */
    private streetOverlayRects(): Rect[] {
        const out: Rect[] = [];
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        out.push({ x: find.x, y: find.y, w: find.w, h: find.h });
        const bar = this.streetEncounter?.barRect() ?? null;
        if (bar) out.push({ x: bar.x, y: bar.y, w: bar.w, h: bar.h });
        const box = layoutMailEnvelope(this.w, this.h, find, [...this.findAvoid, ...(bar ? [bar] : []), ...this.topRightAvoid()]);
        if (box.fits) out.push({ x: box.x, y: box.y, w: box.w, h: box.h });
        if (this.swipeHintRect) out.push(this.swipeHintRect);
        return out;
    }

    /** 玩家大街的散開站位（只排站得出來的人）；原型街回空物件，沿用各店門前的站位 */
    private streetSpots(people: readonly { id: string; sceneId: string; shown: boolean }[]): ReturnType<typeof spreadStreetPeople> {
        this.streetOverflow = new Set<string>();
        if (!this.streetBandOn) return {};
        const band = this.isStreetPortrait() ? this.feetBand(this.streetWorldW()) : undefined;
        if (band) {
            const onStreet = people.filter((p) => p.shown && p.sceneId === STREET_SCENE_ID).map((p) => p.id);
            const spots = spreadPortraitHeads(onStreet, this.w, this.h, this.streetWorldW(), band);
            this.keepGeneralSpots(spots);
            onStreet.forEach((id) => { if (!spots[id]) this.streetOverflow.add(id); });
            return spots;
        }
        const wide = this.feetBand(this.streetWorldW());
        if (wide) {
            const onStreet = people.filter((p) => p.shown && p.sceneId === STREET_SCENE_ID).map((p) => p.id);
            const spots = spreadLandscapeHeads(onStreet, this.streetWorldW(), this.h, wide);
            this.keepGeneralSpots(spots);
            onStreet.forEach((id) => { if (!spots[id]) this.streetOverflow.add(id); });
            return spots;
        }
        // 橫式只排「站在大街上」的人；店裡的人不佔格（否則街上的人會擠在左邊）
        if (!this.layout.portrait) {
            const onStreet = people.filter((p) => p.shown && p.sceneId === STREET_SCENE_ID).map((p) => p.id);
            const spots = spreadLandscapeFigures(onStreet, this.w, this.h, this.feetBand(this.streetWorldW()), this.streetOverlayRects());
            // 排不下的（超過上限）不站出來，改列頭像欄
            onStreet.forEach((id) => { if (!spots[id]) this.streetOverflow.add(id); });
            return spots;
        }
        // 只排站在大街上的人：店裡的人不佔格，不然街上的人會擠在一邊
        // 浮層是畫面固定的，街景可平移：站位以「開場鏡位」換算成世界座標避讓（不做跟隨）
        const panOpen = clampPan(this.worldW, this.worldW, this.w);
        const avoid = this.streetOverlayRects().map((r) => ({ x: r.x - panOpen, y: r.y, w: r.w, h: r.h }));
        return spreadStreetPeople(people.filter((p) => p.shown && (!this.streetBandOn || p.sceneId === STREET_SCENE_ID)), this.layout, this.h, avoid);
    }

    /** 記下武將站位；有變就在下一幀重排街坊與路人 */
    private keepGeneralSpots(spots: ReturnType<typeof spreadStreetPeople>): void {
        const next = Object.keys(spots).map((k) => spots[k]);
        const key = JSON.stringify(next);
        if (key === this.generalSpotKey) return;
        this.generalSpotKey = key;
        this.generalSpots = next;
        this.crowdDirty = true;
    }

    /** 帶路家臣優先挑站得出來（有全身圖）的；一位都沒有就照原名單 */
    private guideCandidates(all: readonly StreetCandidate[]): readonly StreetCandidate[] {
        const shown = all.filter((c) => this.figurePathOf(c.id) !== null);
        return shown.some((c) => c.kind === 'retainer') ? shown : all;
    }

    /** 左側頭像欄（只在店內）：列「在店裡但沒站出來」的人 */
    private refreshAvatarColumn(): void {
        if (!this.opts.visit) return;
        const inShop = this.isShopInterior();
        // 大街不放名冊條（改由找人名單進入）；只有店內留
        if (!inShop) { this.avatarColumn?.hide(); return; }
        const list = this.actors.filter((a) => a.sceneId === this.practiceSceneId && !this.figureShown.has(a.id));
        if (!this.avatarColumn) {
            // 排在街景之上、其他面板與按鈕之下
            const host = newUiNode('RosterRailHost', this.node);
            this.avatarColumn = new LifeVenueRosterRailView(host);
            host.setSiblingIndex(this.worldNode.getSiblingIndex() + 1);
        }
        const targets = this.opts.visit.phase === 'searching' ? this.opts.visit.state.targetIds : [];
        const rank = (a: Actor): number => (targets.indexOf(a.id) >= 0 ? 0 : 1);
        this.avatarColumn.show(list.slice().sort((x, y) => rank(x) - rank(y) || x.index - y.index).map((a) => {
            const hp = this.headPickOf(a.id);
            // 借來父母的臉時角落加「子」字；名字仍是孩子自己的
            return { id: a.id, name: this.nameOf(a.id), avatarPath: hp.path ?? '', badge: hp.borrowed ? this.tr('life.rail.child_badge', '子') : undefined };
        }), this.avatarRailView(inShop), (id) => this.onAvatarTap(id));
    }

    /** 頭像欄排版參數；大街要避開招牌，店內用預設 */
    private avatarRailView(inShop: boolean): { w: number; h: number; portrait: boolean; topFrac?: number } {
        const portrait = this.h > this.w;
        const base = { w: this.w, h: this.h, portrait };
        if (inShop) return base;
        return { ...base, topFrac: portrait ? STREET_RAIL_TOP_PORTRAIT : STREET_RAIL_TOP_LANDSCAPE };
    }

    private onAvatarTap(id: string): void {
        const a = this.actors.find((x) => x.id === id);
        if (!a || this.streetGift || this.marriagePage || this.streetEncounter?.busy) return;
        if (this.ringAct) { this.ringAct.skip(); return; } // 和點街景一樣：演出中點頭像先收尾
        if (this.isShopInterior()) this.onVenueFigureTap(id); else this.onPersonTapped(a);
    }

    /** 目前在某家店裡（有店景底圖，不是大街） */
    private isShopInterior(): boolean {
        return !!this.practiceSceneId && this.practiceSceneId !== STREET_SCENE_ID && !!sceneArtPath(this.practiceSceneId);
    }

    /** 食物店消費（PM 12/18）：花黃金、心情 +1、每季上限；友誼不變。沒有消費規則的店直接略過。
     * 跳字走 SHOW_TOAST（與友誼回饋同一條路）；錢不夠／次數用完各有一句台詞 ID。 */
    private consumeAtVenue(a: Actor, venueId: string): void {
        const rule = (lifeShopConsumeJson as { shops: Record<string, ShopConsumeRule> }).shops[venueId];
        if (!rule) return;
        const port = this.groceryWalletPort();
        const st = this.states.find((s) => s.generalId === a.id);
        const session = services().session;
        const season = this.absSeason();
        // 扣款、次數、心情寫在同一筆
        const release = session.holdActionSaves();
        const r = consumeAtShop({
            rule,
            wallet: { balance: (c) => port.balance(c), spend: (c, amt) => port.spend(c, amt) },
            countSoFar: session.lifeStreetDay(season).visits[a.id]?.[venueId] ?? 0,
            mood: st?.mood ?? 0,
        });
        if (r.ok) session.recordLifeStreetVisit(season, a.id, venueId, r.count, r.newMood - (st?.mood ?? 0));
        void release();
        UCUFLogger.info(LogCategory.UI, `[life-shop] consume ${JSON.stringify({ actor: a.id, venue: venueId, ok: r.ok, ...(r.ok ? { silverSpent: r.silverSpent, newMood: r.newMood, count: r.count } : { reason: (r as { reason?: string }).reason }) })}`);
        if (!r.ok) {
            const reason = (r as { reason?: string }).reason;
            const msg = reason === 'poor'
                ? this.tr('life.shop.consume.poor', '錢不夠。')
                : reason === 'limit' ? this.tr('life.shop.consume.limit', '這季來太多次了，先歇歇。')
                : this.tr('life.shop.consume.failed', '這次沒付成，再試一次。');
            services().event.emit('SHOW_TOAST', { message: `${this.nameOf(a.id)}：${msg}`, duration: 2.5 });
            return;
        }
        if (st) st.mood = r.newMood;
        services().event.emit('SHOW_TOAST', { message: this.tr('life.shop.consume.done_silver', '花了 {0} 銀，心情 +{1}', String(r.silverSpent), String(r.moodDelta)), duration: 2.5 });
        this.refreshWalletHud();
    }

    /** 友誼回饋（12/18 PM 裁示）：玩家看得到的一行小字（有變化才顯示）＋一行 console debug 供驗證。
     * 五階名 key：life.friend.tier.*；缺譯時退回中文 fallback。 */
    private showFriendshipGain(a: Actor, targetId: string, fr: FriendshipActionAppliedPayload): void {
        UCUFLogger.info(LogCategory.UI, `[life-grab] friendship ${JSON.stringify({ actor: a.id, target: targetId, applied: fr.applied, delta: fr.delta, value: fr.newValue, reason: fr.reason ?? null })}`);
        if (!fr.applied || fr.delta === 0) return;
        const tier = friendshipTierOf(fr.newValue);
        const tierFallback: Record<string, string> = { stranger: '陌生', acquaintance: '認識', friend: '朋友', sworn_close: '至交', golden_orchid: '金蘭' };
        const tierName = this.tr(`life.friend.tier.${tier}`, tierFallback[tier]);
        const sign = fr.delta > 0 ? '+' : '';
        // 大對白收掉再出，不疊在對白上
        whenLifeBubblesClear(() => services().event.emit('SHOW_TOAST', { message: this.tr('life.friend.gain', '友誼 {0}（{1}）', `${sign}${fr.delta}`, tierName), duration: 2.5 }));
    }

    private flashActor(a: Actor): void {
        if (!a.view.root.active) return; // 從頭像欄點的人不在街上，沒有東西可閃
        const h = this.bodyH(a);
        placeBox(this.highlightBox, a.walker.x - h * 0.35, a.walker.y - h * 0.05, h * 0.7, h * 1.1);
        setBoxColor(this.highlightBox, new Color(255, 240, 120, 255));
        this.highlightBox.active = true;
        this.highlightLeft = 1.6;
    }

    private actorAt(x: number, y: number): Actor | null {
        if (!this.actorLayer.active) return null; // 在店裡：街上的人收起來了
        const tap = this.isBigHeadStreet() ? STREET_TAP_CSS * cssUnit(this.w, this.h) : 0;
        const standing = this.actors.filter((a) => a.view.root.active && a.id !== this.insideId)
            .map((a) => ({ actor: a, x: a.walker.x, y: a.walker.y, h: Math.max(this.bodyH(a), tap) }));
        return pickFigureAt(x, y, standing, Math.max(this.h * 0.03, tap / 2))?.actor ?? null;
    }

    /** 走路晃動的參考身高：大街最近處的身高（直橫式各一個比例），晃幅隨遠近縮放 */
    private motionRef(): number {
        const frac = this.isStreetPortrait() ? STREET_FIGURE_FRAC.portrait : STREET_FIGURE_FRAC.landscape;
        return this.isBigHeadStreet() ? bigHeadSize(this.h) : this.h * frac.near;
    }

    private onVisitCompleted(visit: StreetFirstVisit, hud: StreetFirstVisitHud): void {
        hud.showComplete();
        const claim = this.opts.claimReward;
        const guideGender = this.candidateOf(visit.state.guideId ?? '')?.gender ?? 'm';
        const giftLine = this.t(streetLineKey('life.street_first.gift_unlocked', guideGender));
        if (!claim) { hud.showLine(giftLine); return; }
        void claim().then((r) => {
            if (r.ok && !r.replayed && r.silver > 0) hud.showLine(this.t('life.street_entry.reward', String(r.silver)));
            hud.showLine(giftLine);
        });
    }

    // ───── 抓起武將丟過去（PM 17:35）：點一下說話（既有）、長按抓起、點目的地或拖過去放手＝丟下 ─────

    private grabCfg(): GrabDropConfig {
        return lifeGrabDropJson as GrabDropConfig;
    }

    /** UI 座標 → 街道座標（與 actorAt 同一套：扣掉平移） */
    private streetPointOf(e: EventTouch): { x: number; y: number } {
        const ui = this.node.getComponent(UITransform);
        const loc = e.getUILocation();
        const local = ui ? ui.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0)) : new Vec3(loc.x, loc.y, 0);
        return this.toStreetPoint(local);
    }

    /** 本節點座標 → 街的座標（扣平移與推近） */
    private toStreetPoint(local: { x: number; y: number }): { x: number; y: number } {
        const z = this.ringZoom;
        const camK = this.camK();
        const k = camK * (1 + RING_ZOOM * z.t);
        return { x: (local.x - this.panX - (camK - k) * z.x) / k, y: (local.y - this.camY - (camK - k) * z.y) / k };
    }

    private tickRingZoom(dt: number): void {
        const z = this.ringZoom;
        if (this.storyZoom) { z.t = 0; return; } // 劇情鏡頭優先
        const on = !!this.ring || !!this.actHold;
        if (!on && z.t === 0) return;
        z.t = Math.max(0, Math.min(1, z.t + (on ? dt : -dt) / 0.18));
        this.applyRingZoom();
    }

    private applyRingZoom(): void {
        const z = this.ringZoom;
        const camK = this.camK();
        const k = camK * (1 + RING_ZOOM * z.t);
        this.worldNode.setScale(k, k, 1);
        this.worldNode.setPosition(this.panX + (camK - k) * z.x, this.camY + (camK - k) * z.y, 0);
    }

    private resetRingZoom(): void {
        if (this.ringZoom.t === 0) return;
        this.ringZoom.t = 0;
        this.applyRingZoom();
    }

    private onGrabPress(e: EventTouch): void {
        if (!this.grabEnabled || !this.built || this.social?.isPanelOpen()) return;
        const p = this.streetPointOf(e);
        this.grabPressUi = { x: p.x, y: p.y };
        const hit = this.actorAt(p.x, p.y);
        this.grabPending = hit;
        if (!hit) return;
        this.grab = stepGrabGesture(this.grab, { type: 'press' }, this.grabCfg()).state;
    }

    private onGrabMove(e: EventTouch): void {
        if (this.grab.phase === 'idle') return;
        const p = this.streetPointOf(e);
        const dist = Math.hypot(p.x - this.grabPressUi.x, p.y - this.grabPressUi.y);
        const r = stepGrabGesture(this.grab, { type: 'move', dist }, this.grabCfg());
        this.grab = r.state;
        if (this.grabbedActor && (this.grab.phase === 'grabbed' || this.grab.phase === 'dragging')) this.placeGrabbed(p.x, p.y);
    }

    /** 抓著的人跟著手指（頭中心在手指下方） */
    private placeGrabbed(x: number, y: number): void {
        const a = this.grabbedActor;
        if (!a) return;
        a.walker.x = x;
        a.walker.y = y - this.bodyH(a) * 0.6;
        a.view.root.setPosition(a.walker.x, a.walker.y, 0);
    }

    /** 在 onStreetTap／onBuildingTap 前呼叫：抓著時的點擊＝丟下；回傳 true 表示已處理 */
    private consumeGrabTouchEnd(e: EventTouch): boolean {
        if (this.grab.phase === 'idle') return false;
        if (this.grab.phase === 'pressing') {
            this.grab = GRAB_IDLE; // 一般點擊：交回原本的說話流程
            return false;
        }
        if (this.grab.phase === 'grabbed' && this.grabIgnoreEnd) {
            this.grabIgnoreEnd = false; // 長按抓起的手指放開：只是抓住，不丟
            return true;
        }
        const p = this.streetPointOf(e);
        const event = this.grab.phase === 'dragging' ? { type: 'release' as const } : { type: 'tap_destination' as const };
        const r = stepGrabGesture(this.grab, event, this.grabCfg());
        this.grab = r.state;
        if (r.action === 'drop_drag' || r.action === 'drop_tap') this.dropGrabbed(p.x, p.y);
        return r.action === 'drop_drag' || r.action === 'drop_tap' || r.action === 'cancel';
    }

    /** 每幀：長按計時、抓起搖晃、取消計時、冷卻倒數 */
    private tickGrab(dt: number): void {
        for (const [k, v] of this.grabCooldowns) {
            const left = v - dt;
            if (left <= 0) this.grabCooldowns.delete(k); else this.grabCooldowns.set(k, left);
        }
        if (!this.grabEnabled || this.grab.phase === 'idle') return;
        const r = stepGrabGesture(this.grab, { type: 'tick', dt }, this.grabCfg());
        this.grab = r.state;
        if (r.action === 'grab' && this.grabPending) this.beginGrab(this.grabPending);
        if (r.action === 'cancel') this.cancelGrab();
        if (this.grabbedActor) {
            this.grabClock += dt;
            this.grabbedActor.view.root.setRotationFromEuler(0, 0, Math.sin(this.grabClock * 14) * 8);
        }
    }

    /** 第一次引導：每 0.5 秒檢查一次有無武將／店家與是否被其他視窗擋住（只讀狀態，不改玩法） */
    private tickFirstGuide(dt: number): void {
        const g = this.firstGuide;
        // 教學泡泡出現／收起（含按略過）時重排跳過鈕
        if (!!g?.visible !== this.firstGuideShown) { this.firstGuideShown = !!g?.visible; this.layoutSlotSkip(); }
        if (!g || g.done) return;
        this.firstGuideAcc += dt;
        if (this.firstGuideAcc < 0.5) return;
        this.firstGuideAcc = 0;
        const parent = this.node.parent;
        const overlayOpen = !!(this.streetGift || this.marriagePage || this.streetEncounter?.busy || this.story?.isDrama()
            || this.node.getChildByName('LifeStreetEventPanel')?.active || this.node.getChildByName(HOWTO_CARD_NODE)?.active
            || parent?.children.some((c) => c !== this.node && c.active && /letter/i.test(c.name)));
        g.tick(
            { hasActor: this.actors.length > 0, hasVenue: Object.keys((lifeGrabTargetsJson as { venues: Record<string, unknown> }).venues).length > 0 },
            { streetFirstVisit: streetFirstVisitBlocksGuide(this.opts.visit?.phase ?? null), firstHintVisible: !!this.firstHint?.visible, overlayOpen, dragging: this.grabbedActor !== null },
        );
    }

    private beginGrab(a: Actor): void {
        this.closeRing();
        this.stopAct();
        this.actHold = null;
        this.resetRingZoom();
        this.loadGrabFile(this.realIdOfActor(a.id));
        this.streetActs.stopActor(a.id);
        this.grabbedActor = a;
        this.grabOrigin = { x: a.walker.x, y: a.walker.y };
        this.grabClock = 0;
        this.grabIgnoreEnd = true;
        this.firstGuide?.notify('grabbed');
        a.view.root.setScale(1.15, 1.15, 1);
        this.flashActor(a);
        const pu = this.grabLine(a, 'picked_up', null);
        if (pu) services().event.emit('SHOW_TOAST', { message: `${this.nameOf(a.id)}：${pu}`, duration: 2.0 });
    }

    /** 讀中台的抓放台詞檔：data/grabdrop/<武將 id>；讀不到記為 null，之後一律用備援 */
    private loadGrabFile(realId: string): void {
        if (!this.generalLines.hasFile(GRAB_LINES_DIR, realId)) {
            this.generalLines.setFile(GRAB_LINES_DIR, realId, null);
            resources.load(generalLinePath(GRAB_LINES_DIR, realId), JsonAsset, (err, asset) => {
                if (err || !asset) return;
                this.generalLines.setFile(GRAB_LINES_DIR, realId, asset.json);
            });
        }
        // 日常台詞（中台 daily-lobby-1217）：丟到人時的中間備援
        if (!this.generalLines.hasFile(DAILY_LOBBY_DIR, realId)) {
            this.generalLines.setFile(DAILY_LOBBY_DIR, realId, null);
            resources.load(generalLinePath(DAILY_LOBBY_DIR, realId), JsonAsset, (err, asset) => {
                if (err || !asset) return;
                this.generalLines.setFile(DAILY_LOBBY_DIR, realId, asset.json);
            });
        }
    }

    /** 丟到人時的日常問候：讀中台日常檔（只繁中，缺就 null） */
    private dailyGreet(a: Actor): string | null {
        const addr = generalLineAddress('daily', 'greet');
        return this.generalLines.line(addr.dir, this.realIdOfActor(a.id), addr.keys);
    }

    /** 抓放台詞：有檔用檔，沒有用備援（備援寫在 cocos 層，不寫死在純邏輯） */
    private grabLine(a: Actor, situation: string | null, fallback: string | null): string | null {
        const picked = situation ? this.generalLines.line(GRAB_LINES_DIR, this.realIdOfActor(a.id), ['lines', situation]) : null;
        return picked ?? fallback;
    }

    private endGrabVisual(): void {
        this.grabIgnoreEnd = false;
        const a = this.grabbedActor;
        this.grabbedActor = null;
        if (!a) return;
        a.view.root.setScale(1, 1, 1);
        a.view.root.setRotationFromEuler(0, 0, 0);
    }

    private cancelGrab(): void {
        const a = this.grabbedActor;
        if (a) {
            const line = this.grabLine(a, 'cancelled', null);
            if (line) services().event.emit('SHOW_TOAST', { message: `${this.nameOf(a.id)}：${line}`, duration: 2.0 });
            a.walker.x = this.grabOrigin.x;
            a.walker.y = this.grabOrigin.y;
            a.view.root.setPosition(a.walker.x, a.walker.y, 0);
        }
        this.endGrabVisual();
        this.grab = GRAB_IDLE;
    }

    /** 丟下：找落點附近的對象，依判定結果演出 */
    private dropGrabbed(x: number, y: number): void {
        const a = this.grabbedActor;
        if (!a) return;
        const cands: GrabCandidate[] = [];
        for (const o of this.actors) {
            if (o === a || !o.arrived || !o.view.root.active) continue;
            cands.push({ kind: 'general', id: o.id, dist: Math.hypot(o.walker.x - x, (o.walker.y + this.bodyH(o) * 0.6) - (y)), relation: 'neutral', busy: false });
        }
        cfgVenueIds(this.cfg).forEach((venueId, i) => {
            // 第二層版面丟到畫面上的店名牌；其他版面丟到建築色塊
            const box = this.longArt ? this.longArt.plateCenter(venueId) : this.buildBoxes[i]?.position;
            if (!box) return;
            const occupant = this.actors.find((o) => o.arrived && o.sceneId === venueId && o !== a);
            cands.push({ kind: 'venue', id: venueId, dist: Math.hypot(box.x - x, box.y - y), occupantId: occupant?.id ?? null });
        });
        const source = { id: a.id, busy: false, venuePref: {}, itemPref: {}, minor: !isAdultId(this.realIdOfActor(a.id)) };
        const cool = (targetId: string) => this.grabCooldowns.get(pairKey(a.id, targetId)) ?? 0;
        const outcome = classifyGrabDrop(source, cands, this.grabCfg(), cool);
        this.applyGrabOutcome(a, outcome, x, y);
    }

    private applyGrabOutcome(a: Actor, o: GrabOutcome, x: number, y: number): void {
        const cfg = this.grabCfg();
        // 同時：頭上泡泡（事件匯流，街上 overlay 開著才看得到）＋原本的 toast＋反應音效
        const say = (who: Actor, line: string) => {
            if (isLineBlockedFor(this.realIdOfActor(who.id), line)) return;
            services().event.emit('SHOW_TOAST', { message: `${this.nameOf(who.id)}：${line}`, duration: 2.5 });
            const payload = buildLineBubblePayload(who.id, line, { sfx: STREET_REACTION_SFX });
            const hasReceiver = hasLineBubbleListener();
            emitLineBubble(payload);
            // 街上沒開（沒有 StreetQHeadProto 接收）時，直接畫在武將頭上；toast 已照常顯示
            if (shouldDrawFallbackBubble(hasReceiver, payload)) showLifeHeadBubble(who.view.root, who.id, line, this.bodyH(who) + 4);
        };
        const n = this.chatTaps.get(a.id) ?? 0;
        const home = () => { a.walker.x = this.grabOrigin.x; a.walker.y = this.grabOrigin.y; a.view.root.setPosition(a.walker.x, a.walker.y, 0); };
        const stay = () => { a.walker.x = x; a.walker.y = y - this.bodyH(a) * 0.6; this.settleActor(a); a.view.root.setPosition(a.walker.x, a.walker.y, 0); };
        this.endGrabVisual();
        this.grab = GRAB_IDLE;
        switch (o.kind) {
            case 'talk': {
                const target = this.actors.find((t) => t.id === o.targetId);
                this.chatTaps.set(a.id, n + 1);
                stay();
                say(a, this.grabLine(a, grabLineSituation(o, o.relation), this.dailyGreet(a) ?? this.ownLine(this.realIdOfActor(a.id), 'greet') ?? this.t(actorChatKey(a.id, n))) ?? '');
                if (target) {
                    this.flashActor(target);
                    this.grabCooldowns.set(pairKey(a.id, o.targetId), cfg.pairCooldownSec);
                    // 友誼累計：玩家把武將丟到人旁、對方開口，記在玩家↔被丟的武將（權重表 life_grab_talk，每季上限在表內）
                    const fr = services().session.applyFriendshipAction('life_grab_talk', this.realIdOfActor(a.id));
                    this.showFriendshipGain(a, o.targetId, fr);
                    // 抓放到彼此旁邊：請街上 overlay 開人際選單（沒開 overlay 時沒人接，無影響）
                    // 直接叫控制器（id 在控制器內轉成名冊 id）；沒有控制器時才發事件給別的 overlay
                    if (this.social) this.social.openPairMenu(a.id, o.targetId);
                    else {
                        const pm = buildPairMenuPayload(this.realIdOfActor(a.id), this.realIdOfActor(o.targetId));
                        if (pm) services().event.emit(STREET_PAIR_MENU_EVENT, pm);
                    }
                }
                return;
            }
            case 'venue_refuse':
                home();
                say(a, this.grabLine(a, grabLineSituation(o), this.tr('life.grab.venue.refuse', '這地方我不去，你們慢慢逛。')) ?? '');
                return;
            case 'venue_enter': {
                stay();
                // 互動表（life-grab-targets.json）：店的進店台詞 ID；沒有台詞時退回通用句
                const enterKey = (lifeGrabTargetsJson as { venues: Record<string, { lineIds: { enter: string } }> }).venues[o.venueId]?.lineIds.enter ?? 'life.grab.venue.enter';
                const line = this.grabLine(a, grabLineSituation(o), this.tr(enterKey, '進去看看。')) ?? '';
                say(a, line);
                venueCommands.assign(a.id, o.venueId);
                this.applySnapshot(false);
                this.firstGuide?.notify('dropped_venue');
                this.openVenueChoice(a, o.venueId);
                return;
            }
            case 'venue_meet': {
                stay();
                const other = this.actors.find((t) => t.id === o.occupantId);
                say(a, this.tr('life.grab.venue.meet', '咦，你也在這兒。'));
                if (other) this.flashActor(other);
                venueCommands.assign(a.id, o.venueId);
                this.applySnapshot(false);
                this.firstGuide?.notify('dropped_venue');
                // 第一年夏天拖少年進茶館：裡面有人也要能開選單聽書
                if (storytellerRuleOf(o.venueId)?.firstYearSeason !== undefined && this.isFirstYearYouth(a.id)) this.openVenueChoice(a, o.venueId);
                return;
            }
            case 'item_look':
            case 'entrance_pass':
                stay();
                say(a, this.tr('life.grab.item.look', '這個啊，我看看。'));
                return;
            case 'busy_target':
                home();
                say(a, this.tr('life.grab.general.busy', '他正忙，改天再說。'));
                return;
            case 'none':
                if (o.reason === 'no_target') { stay(); say(a, this.grabLine(a, grabLineSituation(o), this.tr('life.grab.nothing', '放在這兒了。')) ?? ''); return; }
                home();
                return;
        }
    }

    /** 驗收用：武將目前在畫面上的位置（UI 座標：原點左下，與 EventTouch.getUILocation 同一套） */
    public debugActorUiPoint(id: string): { x: number; y: number } | null {
        const a = this.actors.find((x) => x.id === id);
        if (!a) return null;
        return { x: a.walker.x * this.camK() + this.panX + this.w / 2, y: (a.walker.y + this.bodyH(a) * 0.6) * this.camK() + this.camY + this.h / 2 };
    }

    /** 驗收用：首訪任務目前狀態與提示字 */
    public debugVisit(): { phase: string; found: number; required: number; targets: string[]; foundIds: string[]; guide: string | null; toast: string } | null {
        const v = this.opts.visit;
        if (!v) return null;
        const s = v.state;
        return { phase: s.phase, found: s.foundIds.length, required: s.targetIds.length, targets: [...s.targetIds], foundIds: [...s.foundIds], guide: s.guideId, toast: this.hud?.toastText ?? '' };
    }

    // ───────────────────────────── 時鐘、切換 ─────────────────────────────

    /** 換時段。withMarket＝false 時不跑市集（跳過、或市集計時還沒滿）；除錯手動換段維持舊行為：換段同時結算市集 */
    private advanceSlot(manual: boolean, withMarket = manual): void {
        this.slotSeq++;
        this.recompute(manual);
        this.refreshSignClosed();
        if (withMarket) {
            this.pacer.resetBoth();
            this.tickMarket();
        }
    }

    /** 市場時段推進：在市場的武將依決策買賣；有街頭稱讚就用底部台詞條顯示 */
    private tickMarket(): void {
        const actors = this.actors.map((a) => ({ realId: this.realIdOfActor(a.id), sceneId: a.sceneId }));
        const text = runLifeMarketSlot({ season: this.absSeason(), slotSeq: this.pacer.nextMarketSeq(), actors, cityId: this.opts.cityId ?? homeCityId(services().session.playerHallMapSeat) });
        if (text) this.showHintLine(text);
    }

    /** 路人補位（進街、季度與時段刷新時）：街上武將＋路人數不足目標人數才補 */
    private backfillPasserby(): void {
        if (!this.civilians) return;
        if (this.syncResidents()) this.placePasserby();
        const config = parseStreetPasserbyBackfillConfig(streetPasserbyJson);
        const walkingGenerals = this.actors.filter((a) => a.walker.phase === 'walk').length;
        // 早午晚人潮不同：直接設定此時段的可見路人數（多的隱藏、不足補建）
        this.civilians.setCrowd(planStreetPasserbyVisible({
            cityId: config.defaultCityId,
            slot: slotOfSeq(this.slotSeq),
            walkingGenerals,
        }, config));
    }

    /** 街坊說話：同路人台詞庫與避讓；不自己冒話（paused 恆真，點了才說） */
    private residentTalk(): ResidentTalkSetup | null {
        if (!this.opts.visit) return null;
        return {
            lines: services().dialogue.passerbyLineSource(() => services().i18n.currentLocale,
                { maxLoaded: PASSERBY_TALK.maxLoadedFiles, recentLimit: PASSERBY_TALK.recentLimit }),
            cfg: PASSERBY_TALK,
            host: {
                view: () => screenToWorldRect({ x: -this.w / 2 + 12, y: -this.h * 0.35, w: this.w - 24, h: this.h * 0.65 }, this.panX, this.camY, this.camK()),
                avoid: () => this.passerbyAvoidRects().concat(this.streetFaces()),
                portrait: () => this.isStreetPortrait(),
                paused: () => true,
                clock: () => ({ slotSeq: this.slotSeq, slot: slotOfSeq(this.slotSeq) }),
            },
            onStreet: this.isPlayerStreet(),
        };
    }

    /** 路人說話（玩家的大街才有）：泡泡排在武將層底下，避開武將、招牌與按鈕 */
    private buildPasserbyTalk(): void {
        if (!this.opts.visit || !this.civilians) return;
        const bubbles = newUiNode('PasserbyTalk', this.worldNode);
        bubbles.setSiblingIndex(this.actorLayer.getSiblingIndex() + 1);
        const lines = services().dialogue.passerbyLineSource(() => services().i18n.currentLocale,
            { maxLoaded: PASSERBY_TALK.maxLoadedFiles, recentLimit: PASSERBY_TALK.recentLimit });
        this.passerbyTalk = new PasserbyTalkLayer(bubbles, this.civilians, lines, PASSERBY_TALK, {
            view: () => screenToWorldRect({ x: -this.w / 2 + 12, y: -this.h * 0.35, w: this.w - 24, h: this.h * 0.65 }, this.panX, this.camY, this.camK()),
            avoid: () => this.passerbyAvoidRects().concat(this.streetFaces()),
            portrait: () => this.isStreetPortrait(),
            paused: () => !!(this.streetGift || this.marriagePage || this.streetEncounter?.busy) || this.festivalGame.busy,
            clock: () => ({ slotSeq: this.slotSeq, slot: slotOfSeq(this.slotSeq) }),
        });
    }

    private passerbyAvoidRects(): TalkRect[] {
        const out: TalkRect[] = [];
        for (const a of this.actors) {
            // 頭上有圖示時連圖示一起避開
            if (a.view.root.active) {
                const b = this.bodyH(a);
                out.push({ x: a.walker.x - b * 0.3, y: a.walker.y, w: b * 0.6, h: b + (a.activity ? this.layout.headH : 0) });
            }
        }
        out.push(...(this.signs?.signRects() ?? []));
        // 這些掛在畫面上、不跟著街滑動，換算成街的座標
        for (const n of [this.btnCityMap, this.findBtn?.node ?? null, this.btnWorks, this.sceneLineBg, this.swipeHintBg]) {
            if (!n?.active) continue;
            const s = n.getComponent(UITransform)!.contentSize;
            out.push(screenToWorldRect({ x: n.position.x, y: n.position.y, w: s.width, h: s.height }, this.panX, this.camY, this.camK()));
        }
        return out;
    }

    private slotSkipConfirmOpen(): boolean {
        return !!this.slotSkip?.confirmOpen;
    }

    /** 目前能不能跳過（劇情、小玩法、練習、彈窗、抓著人、奇遇進行中都不行） */
    private slotSkipAllowed(): boolean {
        return canSkipSlot(this.slotSkipState());
    }

    private slotSkipState(ignoreVisit = false): SlotSkipState {
        const visit = this.opts.visit;
        const has = (n: string): boolean => this.node.getChildByName(n)?.active === true;
        return {
            ready: this.built && !!visit && this.cfg.clock.autoAdvance && !!this.slotSkip,
            storyOpen: !!(this.streetGift || this.marriagePage || this.weddingGuest) || has('FigureStory') || has(LIFE_WEEK_PAGE),
            performing: !!this.storyZoom || !!this.story?.isPerforming(),
            shopGameOpen: has(SHOP_GAME_PANEL),
            practiceOpen: has('LifeSkillPractice'),
            panelOpen: this.anyOverlayOpen() || has('ShopEntry') || !!this.panelCtrl.getView().open || this.mindPanelOpen(),
            grabbing: this.grab.phase !== 'idle' || !!this.grabbedActor,
            encounterBusy: !!this.streetEncounter?.busy,
            firstVisitActive: !ignoreVisit && (!!this.escortActor || (!!visit && (visit.phase === 'escort' || visit.phase === 'searching'))),
            confirmOpen: this.slotSkipConfirmOpen(),
        };
    }

    /** 排跳過鈕：不可跳過時收起；位置避開徽章、府庫條、頂欄、頭像欄、底部列 */
    private layoutSlotSkip(): void {
        const view = this.slotSkip;
        if (!view) return;
        // 選單開著：選單是照開啟當下的鈕位排的，只准收起，不准搬動或冒出
        if (this.ring && this.slotSkipAllowed()) return;
        const rects = this.treasuryBar?.rects;
        let rect = null;
        if (rects && this.slotSkipAllowed()) {
            const find = layoutFindButton(this.w, this.h, this.findAvoid);
            // 右側直排：疊在最上面那顆（節慶入口、信封、找人）的正上方
            const top = [this.festivalGame.entryRect(), this.mailRect, find].reduce<FindRect>((a, r) => (r && r.y + r.h > a.y + a.h ? r : a), find);
            rect = placeSlotSkipButton({
                above: this.isShopInterior() ? null : { x: find.x + this.w / 2, y: top.y + this.h / 2, w: find.w, h: top.h },
                aboveGap: 8 * unitOf(this.w, this.h),
                viewW: this.w, viewH: this.h, badge: resolveLifeUiLayout(this.w, this.h).slotBadge,
                bar: rects.bar, arrears: rects.arrears,
                blocked: [...slotSkipBlockedRects(this.w, this.h), ...this.cornerSkipBlocked(), ...(this.firstGuide?.visible ? [this.firstGuide.bubbleRect] : []), ...this.storySkipBlocked()],
            });
        }
        this.slotSkipRect = rect;
        this.slotSkipShown = !!rect;
        view.layoutButton(this.w, this.h, rect);
        // 店內信封掛在跳過鈕下方，跟著重排
        if (this.isShopInterior()) this.syncMailEntry();
    }

    /** 右下角的信封、節慶入口、路上事件橫條與「往右滑」提示：時段跳過鈕不疊上去（換成左下原點） */
    private cornerSkipBlocked(): FindRect[] {
        // 店內信封跟著跳過鈕走，不能反過來擋它
        return [this.isShopInterior() ? null : this.mailRect, this.festivalGame.entryRect(), this.swipeHintRect, this.streetEncounter?.barRect() ?? null]
            .filter((r): r is FindRect => !!r)
            .map((r) => ({ x: r.x + this.w / 2, y: r.y + this.h / 2, w: r.w, h: r.h }));
    }

    private cornerKey = '';

    /** 節慶入口或滑動提示出現、消失、換位置時，跳過鈕重排一次 */
    private syncCornerSkip(): void {
        const key = JSON.stringify([this.festivalGame.entryRect(), this.swipeHintRect, this.streetEncounter?.barRect() ?? null]);
        if (key === this.cornerKey) return;
        this.cornerKey = key;
        this.layoutSlotSkip();
    }

    /** 小劇場開演中：時段跳過鈕讓開劇場的跳過鈕（換成左下原點） */
    private storySkipBlocked(): FindRect[] {
        if (!this.storyZoom) return [];
        const r = storySkipRect(this.w, this.h, layoutFindButton(this.w, this.h, this.findAvoid).h);
        return [{ x: r.x + this.w / 2, y: r.y + this.h / 2, w: r.w, h: r.h }];
    }

    private onSlotSkipPress(): void {
        const view = this.slotSkip;
        if (!view || !this.slotSkipAllowed()) return;
        const slotName = (n: number): string => this.t(`life.panel.slot.${n - 1}`);
        view.openConfirm(slotOfSeq(this.slotSeq), slotName, () => this.confirmSlotSkip(), () => view.closeConfirm());
        view.layoutButton(this.w, this.h, null);
    }

    /** 確認跳過：走同一個換段流程，但不跑市集；冷卻內重複確認只算一次 */
    private confirmSlotSkip(): void {
        this.slotSkip?.closeConfirm();
        if (!this.slotSkipAllowed()) return;
        if (!this.pacer.confirmSkip()) return;
        this.advanceSlot(false, false);
        this.layoutSlotSkip();
    }

    private advanceSeason(): void {
        this.quarter++;
        this.slotSeq = slotOfSeq(this.slotSeq) - 1; // 換季時段序號歸零，但保留目前時段讓畫面不跳
        this.lighting.setQuarter(this.viewQuarter());
        this.refreshTimeTint();
        this.backfillPasserby();
        this.applyGround();
        this.pacer.resetAll(this.slotSeq);
        this.recompute(true, true);
        this.refreshSignClosed();
    }

    private recompute(manual: boolean, seasonChanged = false): void {
        venueCommands.clear(); // 換時段：玩家指令到期
        this.workedHere.clear(); // 換時段：打工的人回到平常的動作
        this.story?.onSlotChanged(); // 還在演的事取消
        this.snapshot = this.scheduleProvider.snapshot({
            data: this.lifeData, quarter: this.quarter, slotSeq: this.slotSeq, states: this.states, previous: this.snapshot,
        });
        this.refreshFirstVisitHud(); // 時段換了，人可能換店
        this.planSocialSlot();
        this.refreshStreetFill();
        if (!seasonChanged) this.lighting.setSlot(slotOfSeq(this.slotSeq), manual);
        this.refreshTimeTint();
        this.pacer.resetSlot();
        this.backfillPasserby();
        this.applySnapshot(false);
        this.fillVenueOnEnter(); // 玩家還在店裡時換時段：上一批補位的指令已到期，重新補，店裡才不會突然沒人
        // 玩家在店裡、這時段打烊：等面板關了再回大街（不中斷練習、劇情、對話、結親）
        this.checkClosedAfterSlot();
        this.refreshVenueFigures();
        this.refreshAvatarColumn();
        this.syncClockUi();
    }

    private syncClockUi(): void {
        const season = (seasonOfQuarter(this.viewQuarter()) as LightingSeason);
        const seasonNo = ['spring', 'summer', 'autumn', 'winter'].indexOf(season) + 1;
        this.panelCtrl.setClock(seasonNo, slotOfSeq(this.slotSeq) - 1);
        this.panel.refresh();
        this.btnSlotLabel.string = this.t('life.proto.btn.slot', this.t(`life.panel.slot.${slotOfSeq(this.slotSeq) - 1}`));
        this.btnSeasonLabel.string = this.t('life.proto.btn.season', this.t(`life.panel.season.${seasonNo}`));
    }

    private applyGround(): void {
        const season = seasonOfQuarter(this.viewQuarter());
        this.longArt?.setSeason(season); // 長街底圖跟著換季
        this.syncStreetBleed();
        this.tint.setBase(this.groundBox, hexToColor(this.cfg.ground[season]));
    }

    private onSwitched(r: SceneSwitchResult): void {
        this.leaveShop();
        this.chatter.reset();
        this.releasePairTalk();
        const area = r.areaId;
        this.practiceSceneId = r.sceneId;
        this.refreshFirstVisitHud(); // 換店後 HUD 的地點跟著更新
        this.passerbyTalk?.setOnStreet(this.isPlayerStreet());
        this.residents?.setOnStreet(this.isPlayerStreet());
        if (!this.isPlayerStreet()) { this.shopLines?.close(); this.shopLines = null; this.shopGeneralLines = null; }
        this.panMoved = 0;
        // 進出直式大街時世界寬度會變，重排一次
        const wantW = this.streetWorldW();
        if (wantW !== this.worldW || this.isPlayerStreet() !== this.streetBandOn) { this.relayout(); this.reseatActors(); }
        this.refreshPracticeSpots();
        this.showSceneLine(r.sceneId);
        this.fadeTotal = Math.max(0.1, r.transitionSec);
        this.fadeLeft = this.fadeTotal;
        this.fadeBox.active = true;
        this.fadeOpacity.opacity = 200;
        if (area === 'mkt') {
            this.placeholder.active = false;
            const cell = cellOf(this.layout, r.sceneId);
            if (cell) this.flashCell(cell.index);
        } else {
            this.placeholder.active = true;
            this.placeholderTitle.string = this.t(`life.scene.${r.sceneId}`);
            this.placeholderTag.string = this.t('life.scene.underConstruction');
            this.placeholderHint.string = this.t('life.scene.placeholderHint');
        }
        // 放在佔位判斷之後：有底圖（同步快取或已載入）時蓋過佔位板
        this.applySceneArt(r.sceneId);
        this.fillVenueOnEnter();
        this.refreshVenueFigures();
        this.refreshAvatarColumn();
    }

    /**
     * 進店補位（PROG-2-12761）：店內全身小人不足 2 位，就從 actors 裡有圖、不在大街、沒被指令派到別家的人補。
     * 只呼叫 venueCommands.assign（同拖人進店的底層），不加好感、任務進度、提示、練習次數；指令只在記憶體、到下一時段清掉。
     * 玩家本時段進過的店，裡面的人不抽。
     */
    private fillVenueOnEnter(): void {
        const sid = this.practiceSceneId;
        if (!sid || sid === STREET_SCENE_ID || !this.isShopInterior()) return;
        // 打烊就不補人（也不從別家後備調人進來）
        if (!isShopOpenAt(this.lifeData, sid, slotOfSeq(this.slotSeq))) return;
        const key = `${this.absSeason()}|${this.slotSeq}`;
        if (this.venueFillKey !== key) {
            this.venueFillKey = key;
            this.venueEntered = [];
            this.venueFillOwned = {};
        }
        if (this.venueEntered.indexOf(sid) < 0) this.venueEntered.push(sid);
        const snap = this.snapshot;
        const inShop: string[] = [];
        const streetIds: string[] = [];
        const candidates: VenueFillCandidate[] = [];
        for (const a of this.actors) {
            const where = this.venueChoiceOf(a.id, snap);
            const hasFig = this.figurePathOf(a.id) !== null;
            if (where === sid) {
                if (hasFig) inShop.push(a.id);
                continue;
            }
            if (where === PILOT_HOME_SCENE) continue;
            if (where === undefined || where === STREET_SCENE_ID) { streetIds.push(a.id); continue; }
            if (!hasFig || venueCommands.venueOf(a.id) !== null) continue;
            if (this.venueEntered.indexOf(where) >= 0) continue;
            candidates.push({
                id: a.id,
                faction: this.states.find((s) => s.generalId === a.id)?.faction ?? 'neutral',
                intimacy: FriendshipService.getInstance().get(this.realIdOfActor(a.id)),
                hasFigure: true,
            });
        }
        const input: VenueFillInput = {
            data: this.lifeData, quarter: this.quarter, slotSeq: this.slotSeq, shopId: sid,
            candidates, inShopFigureIds: inShop, busyIds: streetIds,
        };
        const ok = (id: string, shop: string): boolean => {
            const c = venueCommands.venueOf(id);
            return c === null || c === shop;
        };
        const ids = venueFillOnEnter(this.venueFillCache, input, [], ok);
        const need = VENUE_FILL_MIN - inShop.length;
        let backfill: { id: string; from: string }[] = [];
        if (ids.length < need) {
            // 後備：候選用完，依進店先後先調最早那家的補位者（玩家拖來的不動）
            const sources = this.venueEntered.filter((s) => s !== sid).map((s) => ({
                shopId: s, ids: (this.venueFillOwned[s] ?? []).filter((id) => venueCommands.venueOf(id) === s),
            }));
            backfill = pickBackfill(sources, need - ids.length);
        }
        const moved = ids.concat(backfill.map((b) => b.id));
        if (moved.length === 0) return;
        backfill.forEach((b) => { this.venueFillOwned[b.from] = (this.venueFillOwned[b.from] ?? []).filter((x) => x !== b.id); });
        moved.forEach((id) => {
            venueCommands.assign(id, sid);
            const mine = this.venueFillOwned[sid] ?? [];
            if (mine.indexOf(id) < 0) mine.push(id);
            this.venueFillOwned[sid] = mine;
        });
        this.applySnapshot(false);
    }

    /**
     * 練習熱區：座標是底圖的 0～1 比例。店內直式底圖等比放大、左右裁掉，所以要用 venueArtRect 的矩形換算（否則偏離物件）。
     * 字不縮：字級至少 24 畫布單位且至少 12 CSS px（CSS px＝短邊／390）；木牌放不下字就加寬，觸控範圍至少 44 CSS px；不出畫面。
     */
    private layoutPracticeSpots(ww: number, h: number): void {
        const rect = this.isShopInterior()
            ? venueArtRect(venueSlotsJson as unknown as VenueSlotsFile, this.practiceSceneId, this.w, this.h)
            : { x: -ww / 2, y: -h / 2, w: ww, h, viewW: this.w };
        const css = Math.min(this.w, this.h) / 390;
        const fontPx = Math.max(24, Math.ceil(12 * css));
        const pad = fontPx * 0.6;
        const hitMin = 44 * css;
        for (const ps of this.practiceSpots) {
            const sx = rect.x + ps.spot.x * rect.w;
            const sy = rect.y + ps.spot.y * rect.h;
            const sw = ps.spot.w * rect.w;
            const sh = ps.spot.h * rect.h;
            const text = ps.label.string;
            const textW = fontPx * Array.from(text).length + pad * 2;
            const boxW = Math.min(this.w, Math.max(sw, textW));
            const boxH = Math.max(sh, fontPx * 2.2);
            const cx = Math.min(this.w / 2 - boxW / 2, Math.max(-this.w / 2 + boxW / 2, sx + sw / 2));
            const bx = cx - boxW / 2;
            const by = sy + sh / 2 - boxH / 2;
            placeBox(ps.node, bx, by, boxW, boxH);
            ps.base = { x: bx, y: by, w: boxW, h: boxH };
            this.spotKey = '';
            ps.label.fontSize = fontPx;
            ps.label.lineHeight = Math.ceil(fontPx * 1.25);
            ps.label.overflow = Label.Overflow.NONE;
            fitLabel(ps.label, boxW, boxH, 0);
            const hitW = Math.max(boxW, hitMin);
            const hitH = Math.max(boxH, hitMin);
            placeBox(ps.hit, (boxW - hitW) / 2, (boxH - hitH) / 2, hitW, hitH);
        }
    }

    /** 擺底圖：店內直式等比放大、左右裁掉（不拉長），小人層用同一個矩形；大街鋪滿整條街 */
    private placeSceneArt(): VenueFigureRect {
        const ww = this.worldW;
        const r = this.isShopInterior()
            ? venueArtRect(venueSlotsJson as unknown as VenueSlotsFile, this.practiceSceneId, this.w, this.h)
            : { x: -ww / 2, y: -this.h / 2, w: ww, h: this.h };
        placeBox(this.artNode, r.x, r.y, r.w, r.h);
        this.artBaseY = r.y;
        return r;
    }

    private artBaseY = 0;
    /** 開著的店內狀態卡版面；null＝沒開 */
    private venueCardAt: VenueCardLayout | null = null;
    private slotSkipRect: FindRect | null = null;
    private spotKey = '';

    /** 開卡：底圖和小人一起上移讓位，信封改到右上；收卡復位 */
    private onVenueCard(at: VenueCardLayout | null): void {
        this.venueCardAt = at;
        const dy = this.venueFigures?.lift(at?.blockTop ?? null) ?? 0;
        if (this.artNode?.isValid) this.artNode.setPosition(this.artNode.position.x, this.artBaseY + dy, 0);
        this.syncMailEntry();
    }

    private openSpot(spot: PracticeSpot): void {
        if (spot.skillId === 'tofu') this.openGroceryShop(spot);
        else this.onPracticeSpot(spot);
    }

    private buildSpotListButton(): void {
        const btn = newUiNode('LifeSpotList', this.node);
        btn.addComponent(Graphics);
        const label = makeLabel(btn, 'Text', 24, new Color(255, 240, 190, 255));
        label.enableWrapText = true;
        btn.active = false;
        onTapButton(btn, (e?: EventTouch) => { if (!this.tapFigureUnder(e)) this.openSpotList(); });
        this.spotListBtn = btn;
        this.spotListLabel = label;
    }

    private openSpotList(): void {
        if (this.node.getChildByName(SHOP_PANEL) || this.node.getChildByName('LifeSkillPractice')) return;
        const w = this.w;
        const h = this.h;
        this.refreshWorkButton();
        const work = this.workListed ? this.workLabel?.string.replace('\n', '　') ?? '' : '';
        const anchor = this.spotListRect;
        if (!anchor) return;
        const venueId = this.practiceSceneId;
        const free = shouldShowFreePractice(venueId);
        const S = venueMenuSheet(w, h, this.spotListRest.length + (work ? 1 : 0) + (free ? 1 : 0), anchor);
        const font = Math.round(18 * unitOf(w, h));
        const u = unitOf(w, h);
        const panel = newUiNode(SHOP_PANEL, this.node);
        const close = (): void => {
            offBack();
            if (this.closeSpotList === close) this.closeSpotList = null;
            if (panel.isValid) panel.destroy();
        };
        // 返回鍵只收清單
        const offBack = bindUiBackRequested(services().event, () => { close(); return true; });
        this.closeSpotList = close;
        // 整屏透明只負責「點外面就收」；壓暗拿掉，場景看得到。圓鈕在它上面，再點圓鈕也是收
        const scrim = makeBox(panel, 'Scrim', new Color(0, 0, 0, 0));
        placeBox(scrim, -w / 2, -h / 2, w, h);
        onTapButton(scrim, close);
        // 白瓷釉底＋細金邊（金邊是外層一塊金色，白底內縮一點）
        const gold = makeBox(panel, 'GoldEdge', new Color(201, 166, 98, 255));
        placeBox(gold, S.panel.x, S.panel.y, S.panel.w, S.panel.h);
        onTapButton(gold, () => undefined);
        const edge = Math.max(1, Math.round(1.5 * u));
        const card = makeBox(panel, 'Card', new Color(250, 247, 240, 255));
        placeBox(card, S.panel.x + edge, S.panel.y + edge, S.panel.w - edge * 2, S.panel.h - edge * 2);
        onTapButton(card, () => undefined);
        MaterialPlate.attach(card, { material: 'porcelain', kind: 'info' });
        const title = makeLabel(card, 'Title', font, new Color(18, 34, 60, 255));
        fitLabel(title, S.title.w, S.title.h, 0);
        title.node.setPosition(S.title.x - S.panel.x - edge, S.title.y - S.panel.y - edge, 0); // newUiNode 錨點在左下角，要給左下角座標，不是中心
        title.string = this.tr('life.venue_hotspot.what_here', LIFE_VENUE_HOTSPOT_ZH['life.venue_hotspot.what_here']);
        // 右上關閉鈕（卡的座標原點在左下；鈕的錨點在中心）；按了走同一個 close
        const cardW = S.panel.w - edge * 2;
        const cardH = S.panel.h - edge * 2;
        const closeW = Math.round(96 * u);
        const closeH = Math.round(44 * u);
        const closeMargin = Math.round(10 * u);
        const closeBtn = mountUiButton(card, { id: 'life.venue_spot.close', role: 'secondary', text: { key: 'ui.close', zhTW: '關閉' } }, (ev) => {
            if (ev.type === 'press') close();
        });
        closeBtn.place(cardW - closeMargin - closeW / 2, cardH - closeMargin - closeH / 2, closeW, closeH);
        // 項目字：kit 預設 14 css px 在平板上太小，放大到 18 css px（超出框仍由 SHRINK 收）
        const capFont = Math.ceil(18 / Math.max(0.01, currentScreenCssScale()));
        // 項目放在可視窗裡：clip 只露出可視窗，content 的中心在可視窗中心，超過時拖曳上下捲
        const clip = newUiNode('Clip', card);
        placeBox(clip, S.view.x - S.panel.x - edge, S.view.y - S.panel.y - edge, S.view.w, S.view.h);
        clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        const content = uiNode(clip, 'Content');
        const cx = S.view.w / 2;
        const cy = S.view.h / 2;
        const maxScroll = Math.max(0, S.contentH - S.view.h);
        let scroll = 0;
        const place = (): void => { content.setPosition(cx, cy + scroll, 0); };
        place();
        const actions = new Map<string, () => void>();
        const addSpotRow = (i: number, label: string, onTap: () => void): void => {
            const id: UiButtonId = `life.venue_spot.item${i}`;
            actions.set(id, onTap);
            const r = S.items[i];
            const btn = mountUiButton(content, { id, role: 'tertiary', text: { literal: label } }, (ev) => {
                if (ev.type !== 'press') return;
                const act = actions.get(ev.id);
                close();
                act?.();
            });
            // kit 的位置以父節點中心為原點；content 中心＝可視窗中心
            btn.place(r.x + r.w / 2 - S.view.x - cx, r.y + r.h / 2 - S.view.y - cy, r.w, r.h);
            const cap = btn.node.getChildByName('Caption')?.getComponent(Label);
            if (cap) { cap.fontSize = capFont; cap.lineHeight = Math.ceil(capFont * 1.3); }
        };
        this.spotListRest.forEach((sp, i) => addSpotRow(i, this.t(sp.labelKey), () => this.openSpot(sp)));
        if (free) addSpotRow(this.spotListRest.length, this.tOrZh(playButtonKey(venueId), '免費練習'), () => this.openShopGame(venueId));
        if (work) addSpotRow(this.spotListRest.length + (free ? 1 : 0), work, () => this.onWorkTap());
        if (S.scrollable) {
            // 拖曳捲動（卡上任何位置都可拖）；位置夾在 0～maxScroll
            card.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
                scroll = Math.max(0, Math.min(maxScroll, scroll - e.getUIDelta().y));
                place();
            });
        }
    }

    private hideSpotList(): void {
        this.spotListRect = null;
        if (this.spotListBtn?.isValid) this.spotListBtn.active = false;
    }

    private placeSpotListButton(r: FindRect | null): void {
        const btn = this.spotListBtn;
        const label = this.spotListLabel;
        if (!btn?.isValid || !label) return;
        btn.active = !!r;
        this.spotListRect = r;
        if (!r) return;
        placeBox(btn, r.x, r.y, r.w, r.h);
        const g = btn.getComponent(Graphics)!;
        g.clear();
        g.fillColor = new Color(120, 82, 46, 240);
        g.strokeColor = new Color(255, 214, 120, 255);
        g.lineWidth = Math.max(2, r.w * 0.04);
        g.circle(r.w / 2, r.h / 2, r.w / 2 - g.lineWidth / 2);
        g.fill();
        g.stroke();
        label.string = this.tr('life.venue_hotspot.what_here', LIFE_VENUE_HOTSPOT_ZH['life.venue_hotspot.what_here']);
        // 中文六字分兩行
        // 橫拿字至少 18
        const wide = this.w > this.h;
        label.fontSize = Math.floor(r.w * (wide ? 0.27 : 0.24));
        label.lineHeight = Math.ceil(label.fontSize * 1.2);
        label.overflow = Label.Overflow.SHRINK;
        label.node.getComponent(UITransform)!.setContentSize(r.w * (wide ? 0.86 : 0.74), label.lineHeight * 2);
        label.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        label.node.setPosition(r.w / 2, r.h / 2, 0);
    }

    /**
     * 店內：不直接擺熱點，全部收進「這裡能做什麼」圓鈕清單。
     * 鈕的矩形用「不讓位」的預設位置算，避免與找人鈕、信封互相讓來讓去。
     */
    private keepSpotsInList(): void {
        const find = layoutFindButton(this.w, this.h);
        const bar = this.streetEncounter?.barRect() ?? null;
        const mail = layoutMailEnvelope(this.w, this.h, find, bar ? [bar] : []);
        const buttons = [...this.practiceSpotObstacles(), find, mail];
        const unshown = this.opts.visit ? this.actors.filter((a) => a.sceneId === this.practiceSceneId && !this.figureShown.has(a.id)).length : 0;
        if (unshown > 0) {
            const lay = rosterRailLayout(unshown, this.avatarRailView(true));
            buttons.push(...lay.slots, ...(lay.prev ? [lay.prev] : []), ...(lay.next ? [lay.next] : []));
        }
        const spots = this.practiceSpots.filter((p) => p.spot.sceneId === this.practiceSceneId);
        for (const ps of spots) ps.node.active = false;
        const figures = this.venueFigures?.hitRects() ?? [];
        const key = JSON.stringify([this.practiceSceneId, this.w, this.h, buttons, this.workListed, figures]);
        if (key === this.spotKey) return;
        this.spotKey = key;
        this.spotListRest = spots.map((p) => p.spot);
        const u = unitOf(this.w, this.h);
        const free = shouldShowFreePractice(this.practiceSceneId);
        this.placeSpotListButton(spots.length > 0 || this.workListed || free ? venueListButtonRect(this.w, this.h, mail, buttons, 68 * u, 6 * u, figures) : null);
    }

    /** 店內直橫都不在場景上擺熱點字牌（會蓋到道具和小人），全收進清單 */
    private keepSpotsOffFigures(): void {
        if (this.isShopInterior()) this.keepSpotsInList();
        else this.hideSpotList();
    }

    /**
     * 熱點不可壓的東西：底部鈕與求助條，開卡時再加卡和六顆互動鈕。
     * 找人鈕不算（它本來就會讓開熱點，兩邊互讓會來回跳）。
     */
    private practiceSpotObstacles(): FindRect[] {
        const out: FindRect[] = [];
        for (const n of [this.btnCityMap, this.btnWorks, this.workBtn]) {
            const ut = n?.isValid && n.active ? n.getComponent(UITransform) : null;
            if (n && ut) out.push({ x: n.position.x, y: n.position.y, w: ut.contentSize.width, h: ut.contentSize.height });
        }
        const bar = this.streetEncounter?.barRect() ?? null;
        if (bar) out.push(bar);
        if (this.mailRect && this.isShopInterior()) out.push(this.mailRect);
        const at = this.venueCardAt;
        if (at) {
            const d = at.radial.d;
            out.push(at.card, ...at.radial.buttons.map((b) => ({ x: b.x - d / 2, y: b.y - d / 2, w: d, h: d })));
        }
        return out;
    }

    /** 熱點和人物重疊（實在挪不開）時，點擊算點人（離手指近的人） */
    private tapFigureUnder(e?: EventTouch): boolean {
        const at = e?.getUILocation?.();
        if (!at || !this.isShopInterior()) return false;
        const x = at.x - this.w / 2;
        const y = at.y - this.h / 2;
        const hit = this.venueFigures?.pickAt(x, y);
        if (!hit) return false;
        this.onVenueFigureTap(hit);
        return true;
    }

    /** 選單開著時點到另一個人：直接換人。點卡片、空白、原本那位回 false（只關選單） */
    private switchFigure(e?: EventTouch): boolean {
        const at = e?.getUILocation?.();
        if (!at || !this.isShopInterior()) return false;
        // 拖曳後放開不算點
        const from = e?.getUIStartLocation?.();
        if (from && Math.hypot(at.x - from.x, at.y - from.y) > TAP_SLOP) return false;
        const x = at.x - this.w / 2;
        const y = at.y - this.h / 2;
        // 卡、底部鈕與信封蓋在小人上：那裡只關選單
        const blocked = [...this.venueCardObstacles(), ...(this.venueCardAt ? [this.venueCardAt.card] : []), ...(this.mailRect ? [this.mailRect] : [])];
        if (blocked.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) return false;
        // 頭像欄畫在小人上面，先查它；箭頭算按鈕
        if (this.avatarColumn?.onArrow(x, y)) return false;
        const avatar = this.avatarColumn?.pickAt(x, y);
        const hit = avatar ?? this.venueFigures?.pickAt(x, y);
        if (!hit || hit === this.venueCard?.selectedId) return false;
        if (avatar) this.onAvatarTap(avatar); else this.onVenueFigureTap(hit);
        return true;
    }

    /** 畫面下方的鈕（找人、城市地圖、我的作品、來打工、求助條） */
    private venueCardObstacles(): FindRect[] {
        const out: FindRect[] = [];
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        if (this.findShown) out.push({ x: find.x, y: find.y, w: find.w, h: find.h });
        for (const n of [this.btnCityMap, this.btnWorks, this.workBtn]) {
            const ut = n?.isValid && n.active ? n.getComponent(UITransform) : null;
            if (n && ut) out.push({ x: n.position.x, y: n.position.y, w: ut.contentSize.width, h: ut.contentSize.height });
        }
        const bar = this.streetEncounter?.barRect() ?? null;
        if (bar) out.push(bar);
        return out;
    }

    /** 橫拿店內：左側頭像欄（與 refreshAvatarColumn 同一份人與排版）右緣之後才放卡；其餘回 null */
    private venueCardLeftX(): number | null {
        if (!this.isShopInterior() || !this.opts.visit) return null;
        const n = this.actors.filter((a) => a.sceneId === this.practiceSceneId && !this.figureShown.has(a.id)).length;
        if (n === 0) return null;
        const lay = rosterRailLayout(n, this.avatarRailView(true));
        return venueCardLeftFor(this.w, this.h, [...lay.slots, ...(lay.prev ? [lay.prev] : []), ...(lay.next ? [lay.next] : [])]);
    }

    /** 店內信封的位置：右上「跳過」鈕正下方；開卡時讓開圓形互動鈕 */
    private venueEnvelope(): FindRect {
        const rects = this.treasuryBar?.rects;
        const skip = this.slotSkipRect;
        const header = [resolveLifeUiLayout(this.w, this.h).slotBadge, rects?.bar, rects?.arrears, skip];
        const bottom = Math.min(...header.map((r) => (r ? r.y - this.h / 2 : this.h / 2)));
        const at = this.venueCardAt;
        const d = at?.radial.d ?? 0;
        const avoid: FindRect[] = at ? at.radial.buttons.map((b) => ({ x: b.x - d / 2, y: b.y - d / 2, w: d, h: d })) : [];
        for (const r of [this.festivalGame.entryRect(), this.streetEncounter?.barRect() ?? null]) if (r) avoid.push(r);
        return venueEnvelopeClearOfBack(this.w, this.h, bottom, avoid, skip ? { x: skip.x - this.w / 2, y: skip.y - this.h / 2, w: skip.w, h: skip.h } : null, this.topBar?.backRect() ?? null);
    }

    /** 目前真的站在店裡的人（其餘列在左側頭像欄） */
    private figureShown = new Set<string>();

    /**
     * 店內全身小人（PROG-2-12532）：進非大街的店，把在店裡且有 Q 版全身圖的武將畫在站位上，近大遠小。
     * 沒圖或站位滿了的人改列左側頭像欄；街上的小人與頭上符號在店裡一律收起來。
     */
    private refreshVenueFigures(): void {
        const layer = this.venueFigures;
        if (!layer) return;
        this.stopMini();
        this.shopMiniIn = 0;
        layer.onBubbleTap = (id) => this.startShopMini(id);
        layer.chatterBlocked = () => !!this.venueCard?.cardShown;
        layer.hide();
        this.venueCard?.close();
        this.figureShown = new Set<string>();
        const inShop = this.isShopInterior();
        const onStreet = !this.opts.visit || this.isPlayerStreet();
        this.actorLayer.active = onStreet && !inShop;
        this.symbols.container.active = SYMBOL_ART_READY && onStreet && !inShop;
        const art = this.placeSceneArt();
        if (!inShop) return;
        const entries: VenueFigureEntry[] = [];
        const people: ShopScenePerson[] = [];
        const slotNow = slotOfSeq(this.slotSeq);
        for (const a of this.actors) {
            if (a.sceneId !== this.practiceSceneId) continue;
            const own = a.figure ? null : this.headPickOf(a.id); // 沒全身圖：本人大頭坐桌後（借來的臉不用）
            const art = a.figure ?? (own && !own.borrowed ? own.path : null);
            if (!art) continue;
            const marked = this.isSearching() && (this.opts.visit?.state.targetIds ?? []).indexOf(a.id) >= 0;
            entries.push({ id: a.id, path: art.replace(/\/texture$/, ''), sortKey: this.realIdOfActor(a.id), walk: a.figure ? this.walkSheetOf(a.id) : null, seated: !a.figure, jobIcon: this.dutyIconOf(a.id, this.practiceSceneId), name: this.nameOf(a.id), isTarget: marked });
            people.push({ id: a.id, realId: this.realIdOfActor(a.id), activity: activityOf(this.cfg, this.practiceSceneId, slotNow, this.adultActor(a.id)), working: this.workedHere.has(a.id) });
        }
        const duoLines = (duoLinesJson as unknown as { lines: DuoLine[] }).lines;
        const plan = planShopScene(this.practiceSceneId, people, duoLines, (k) => LIFE_SHOP_SCENE_ZH[k] ?? k);
        const shown = layer.show(this.practiceSceneId, entries, art, this.h > this.w,
            venueSlotsJson as unknown as VenueSlotsFile, (id) => this.onVenueFigureTap(id), (key, zh) => this.tr(key, zh), plan);
        for (const id of shown) this.figureShown.add(id);
        if (shown.length >= 2) this.shopMiniIn = 3;
        // 店裡沒人：給一句說明（有人但沒全身圖的，人在左側頭像欄，不算沒人）
        if (!this.actors.some((a) => a.sceneId === this.practiceSceneId)) {
            layer.showHint(this.tr('life.shop.empty_hint', LIFE_SHOP_SCENE_ZH['life.shop.empty_hint']), art, this.findAvoid);
        }
    }

    /** 點店內小人：進劇情畫面（PROG-2-12533）：店景當底、武將名與一句話、做事／搭話／離開 */
    private onVenueFigureTap(id: string): void {
        const a = this.actors.find((x) => x.id === id);
        if (!a) return;
        // 首訪找人：店裡點到本人也算找到（之後照常開狀態卡）
        this.recordFirstVisitFound(id, a);
        // 一次一焦點：狀態卡出來就不冒泡
        this.venueFigures?.hush();
        this.venueCardHost().open(id);
    }

    /** 建築內的圓形選單、狀態卡與挑句（LifeVenueCardHost） */
    private venueCardHost(): LifeVenueCardHost {
        return this.venueCard ??= new LifeVenueCardHost({
            parent: this.node,
            size: () => ({ w: this.w, h: this.h }),
            tr: (key, fallback, ...args) => this.tr(key, fallback, ...args),
            realIdOf: (id) => this.realIdOfActor(id),
            nameOf: (id) => this.nameOf(id),
            headPath: (id) => this.headPickOf(id).path,
            personality: (id) => this.rosterPersonalityOf(id),
            mood: (id) => this.states.find((s) => s.generalId === id)?.mood ?? 0,
            needs: (id) => this.social?.needsOf(id) ?? null,
            presentIds: () => this.actors.filter((a) => a.sceneId === this.practiceSceneId).map((a) => a.id),
            openFile: (id) => this.openProfile(id),
            venueId: () => this.practiceSceneId,
            slot: () => slotOfSeq(this.slotSeq),
            season: () => String(seasonOfQuarter(this.viewQuarter())),
            doingOf: (id) => this.venueFigures?.doingOf(id),
            obstacles: () => this.venueCardObstacles(),
            cardX: () => this.venueCardLeftX(),
            onCard: (at) => this.onVenueCard(at),
            onOutside: (e) => this.switchFigure(e),
            giftHidden: () => this.opts.visit?.phase === 'searching',
            say: (id, text) => { this.venueCard?.hideCard(); this.venueFigures?.say(id, text); },
            perform: (id, act) => { this.venueFigures?.playPair(id, act); },
            openStory: (id, line) => {
                const who = this.actors.find((x) => x.id === id);
                if (who && this.isShopInterior()) this.openFigureStory(who, this.practiceSceneId, line);
            },
            storyOpen: () => !!this.node.getChildByName('FigureStory')?.active,
        });
    }

    /** 依目前季度與時段更新時段光線（大街與店內共用；轉向後 relayout 會再呼叫） */
    private refreshTimeTint(): void {
        this.timeTint?.apply(seasonOfQuarter(this.viewQuarter()) as LightingSeason, slotOfSeq(this.slotSeq));
    }

    /** 店內小人劇情頁的練習熱區：該店第一個可開練習的熱區（不含豆腐、烹飪類入口——煮菜入口刻意關閉）；沒有回 null */
    private figureStorySpot(venueId: string): PracticeSpot | null {
        for (const { spot } of this.practiceSpots) {
            if (spot.sceneId !== venueId || spot.skillId === 'tofu' || spot.skillId.startsWith('cooking')) continue;
            if (PRACTICE_GAME_IDS.includes(spot.game)) return spot;
        }
        return null;
    }

    /** 撿回的劇情模式畫面（dc-30）：預設關，只有預覽版 ?figureStory=1 */
    private figurePage: LifeFigureStoryPage | null = null;

    private openFigureStoryPage(a: Actor, venueId: string, line: string, plan: FigureStoryPlan, spot: PracticeSpot | null): void {
        const inShop = this.actors.filter((x) => x.sceneId === venueId);
        const people = inShop.indexOf(a) >= 0 ? inShop : [a, ...inShop];
        const page = new LifeFigureStoryPage(this.node, this.tr('ui.back', '返回'));
        this.figurePage = page;
        const close = (): void => {
            delete this.pageClosers['FigureStory'];
            if (this.figurePage === page) this.figurePage = null;
            page.destroy();
        };
        this.pageClosers['FigureStory'] = close;
        const actions: FigureStoryAction[] = plan.labels.map((label, i) => ({ id: plan.kinds[i] === 'talk' ? 'talk' : 'do', label }));
        actions.push({ id: 'leave', label: this.tr('life.shop_roster.leave', '離開') });
        void Promise.all(people.map(async (x) => {
            const found = (await generalHeadArtPaths(this.storyHeadId(x.id))).find((c) => !!resources.getInfoWithPath?.(`${c.path}/texture`, Texture2D));
            return { id: x.id, name: this.nameOf(x.id), avatarPath: found?.path ?? '' };
        })).then((cast) => {
            if (this.figurePage !== page) return;
            page.show({ bgPath: `life/scenes/${venueId}`, placeName: this.tr(`life.scene.${venueId}`, venueId), speakerId: a.id, speakerName: this.nameOf(a.id), line, cast, actions }, {
                action: (id) => {
                    close();
                    if (id === 'leave') return;
                    if (id === 'talk') this.venueCardHost().story(a.id);
                    else if (spot) this.onPracticeSpot(spot);
                    else this.openVenueChoice(a, venueId);
                },
                pick: (castId) => {
                    if (castId === a.id) return;
                    close();
                    this.venueCardHost().story(castId);
                },
            }, { w: this.w, h: this.h });
        });
    }

    private openFigureStory(a: Actor, venueId: string, line: string): void {
        this.figurePage?.destroy();
        this.figurePage = null;
        this.node.getChildByName('FigureStory')?.destroy();
        const canDo = this.venueChoiceButtons(a, venueId).length > 0;
        const spot = canDo ? null : this.figureStorySpot(venueId);
        const plan = figureStoryPlan(canDo, spot ? this.t(spot.labelKey) : null, this.tr('life.figure.do', '做事'), this.tr('life.figure.talk', '搭話'));
        if (figureStoryPageEnabled(PREVIEW, typeof location === 'undefined' ? '' : location.search)) {
            this.openFigureStoryPage(a, venueId, line, plan, spot);
            featureIntroOpened('figure_story');
            return;
        }
        const actions = plan.labels;
        const inShop = this.actors.filter((x) => x.sceneId === venueId);
        const view: FigureStoryView = {
            bg: `life/scenes/${venueId}`,
            shopName: this.tr(`life.scene.${venueId}`, venueId),
            people: (inShop.indexOf(a) >= 0 ? inShop : [a, ...inShop]).map((x) => ({ id: x.id, headId: this.storyHeadId(x.id), name: this.nameOf(x.id) })),
            speakerId: a.id,
            line,
            actions,
            leaveLabel: this.tr('life.shop_roster.leave', '離開'),
        };
        const page = new UxPage(this.node, 'FigureStory', ({ width, height, insets }) => figureStoryScreen(width, height, view, insets), (action) => {
            page.hide();
            page.node.destroy();
            if (action.startsWith('who:')) {
                const other = this.actors.find((x) => x.id === action.slice(4)) ?? a;
                this.venueCardHost().story(other.id);
                return;
            }
            if (action === 'leave') return;
            const idx = Number(action.replace('action:', ''));
            const kind = plan.kinds[idx];
            if (kind === 'do') this.openVenueChoice(a, venueId);
            else if (kind === 'practice' && spot) this.onPracticeSpot(spot);
            else this.venueCardHost().story(a.id);
        });
        page.show();
        page.render();
        // 關閉＝與故事頁「離開」同一段邏輯
        this.pageClosers['FigureStory'] = () => { page.hide(); page.node.destroy(); };
    }

    /** 進場景：場景內有武將就用一般台詞挑句（同打招呼那套）；缺句就不顯示。技能台詞只在練該技能時播（LifeSkillPracticePanel）。 */
    private showSceneLine(sceneId: string): void {
        const present = this.actors.find((a) => a.arrived && a.sceneId === sceneId);
        this.hideSceneLine();
        this.sceneLineLeft = 0;
        if (!present) return;
        const host = this.venueCardHost();
        const token = ++this.sceneLineToken;
        void host.prepare().then(() => {
            if (token !== this.sceneLineToken) return;
            const text = host.lineFor(present.id).trim();
            if (!text) return;
            this.sceneLineLabel.string = text;
            this.sceneLineLabel.node.active = true;
            this.sceneLineBg.active = true;
            this.sceneLineLeft = 4;
        });
    }

    /** 臨時提示：借用底部場景台詞條顯示一句話（約 4 秒後由既有計時收掉） */
    private showHintLine(text: string): void {
        this.sceneLineLabel.string = text;
        const lineW = this.sceneLineLabel.node.getComponent(UITransform)?.width ?? 0;
        this.sceneLineLabel.enableWrapText = lineW > 0 && uxNeedsLatinWrap(text, this.sceneLineLabel.fontSize, lineW);
        this.sceneLineLabel.node.active = true;
        this.sceneLineBg.active = true;
        this.sceneLineLeft = 4;
    }

    private hideSceneLine(): void {
        this.sceneLineLabel.enableWrapText = false;
        this.sceneLineLabel.node.active = false;
        this.sceneLineBg.active = false;
    }

    private flashCell(index: number): void {
        const cell = this.layout.cells[index];
        placeBox(this.highlightBox, cell.cell.x, cell.cell.y, cell.cell.w, cell.cell.h);
        setBoxColor(this.highlightBox, new Color(255, 240, 120, 255));
        this.highlightBox.active = true;
        this.highlightLeft = 1.6;
    }

    // ───────────────────────────── 版面 ─────────────────────────────

    private relayout(first = false): void {
        const w = this.w;
        const h = this.h;
        this.figurePage?.resize({ w, h });
        const portrait = this.isStreetPortrait();
        const ww = this.streetWorldW();
        const widened = ww !== this.worldW;
        this.worldW = ww;
        // 剛進直式大街先看最左邊（雜貨鋪），往右滑看其他店
        const camK = this.camK();
        this.panX = widened ? clampPan(portrait ? ww : 0, ww * camK, w) : clampPan(this.panX, ww * camK, w);
        this.camY = widened ? camMaxY(h, camK) : clampCamY(this.camY, h, camK);
        const base = layoutStreet(ww, h, this.cfg);
        this.streetBandOn = this.isPlayerStreet();
        const feet = this.feetBand(ww);
        const from = feet ? (feet.bottom + h / 2) / h : undefined;
        const to = feet ? (feet.top + h / 2) / h : undefined;
        this.layout = portrait ? (from !== undefined && to !== undefined ? squeezeToWalkBand(base, h, from, to) : squeezeToWalkBand(base, h))
            : this.streetBandOn ? squeezeToWalkBand(base, h, from ?? LANDSCAPE_WALK_BOTTOM, to ?? LANDSCAPE_WALK_TOP) : base;
        const L = this.layout;
        this.placeWorld();
        this.placeSceneArt();
        placeBox(this.skyBox, -ww / 2, -h / 2, ww, h);
        this.timeTint?.setSize(ww, h);
        this.refreshTimeTint();
        placeBox(this.groundBox, L.ground.x, L.ground.y, L.ground.w, L.ground.h);
        this.placePasserby();
        this.passerbyTalk?.hideAll();
        this.residents?.hideAll();
        L.cells.forEach((c, i) => {
            placeBox(this.yardBoxes[i], c.yard.x, c.yard.y, c.yard.w, c.yard.h);
            const b = c.building;
            placeBox(this.buildBoxes[i], b.x, b.y, b.w, b.h);
            // 名字放建築上半、夾在整條街之內；深色底條與文字同一矩形
            const tag = nameTagRect(b, L.ground);
            placeBox(this.nameBgs[i], tag.x, tag.y, tag.w, tag.h);
            placeBox(this.nameLabels[i].node, tag.x, tag.y, tag.w, tag.h);
            fitLabel(this.nameLabels[i], tag.w, tag.h, 0);
            this.nameLabels[i].node.setPosition(tag.x, tag.y, 0);
            const roofH = b.h * 0.22;
            placeBox(this.roofBoxes[i], b.x - b.w * 0.04, b.y + b.h - roofH, b.w * 1.08, roofH);
            const g = Math.min(b.w, b.h) * 0.28;
            if (this.glowBoxes[i]) placeBox(this.glowBoxes[i], b.x + b.w / 2 - g / 2, b.y + b.h * 0.1, g, g);
        });
        this.signs?.relayout(ww, h, portrait);
        this.longArt?.relayout(ww, h);
        this.syncStreetBleed();
        // 店名牌定位後才知道進街要下移多少
        if (widened) { this.camY = this.entryCamera(camK); this.placeWorld(); }
        this.crowdDirty = true; // 店名牌剛換位置，街坊下一幀照新位置重排
        this.refreshSignClosed();
        this.starBoxes.forEach((s, i) => {
            const u = ((i * 0.6180339) % 1);
            const v = ((i * 0.3819660 + 0.11) % 1);
            const sz = 6 + (i % 3) * 3;
            placeBox(s, -w / 2 + u * w, h / 2 - h * 0.1 * v - sz, sz, sz);
        });
        this.symbols.system.setFocus(0, 0, ww);
        if (!first) {
            for (const a of this.actors) a.view.setFullBodyHeight(this.bodyH(a));
        }
        for (const a of this.actors) a.view.motionRefH = this.motionRef();
        // 全屏蓋板
        placeBox(this.placeholder, -w / 2, -h / 2, w, h);
        fitLabel(this.placeholderTitle, w, h * 0.12, 0);
        this.placeholderTitle.node.setPosition(0, h * 0.56, 0);
        fitLabel(this.placeholderTag, w, h * 0.1, 0);
        this.placeholderTag.node.setPosition(0, h * 0.44, 0);
        fitLabel(this.placeholderHint, w, h * 0.08, 0);
        this.placeholderHint.node.setPosition(0, h * 0.36, 0);
        // 台詞條：置中於畫面下方，寬 84%、高 6.5%，底條與文字同矩形
        const lineW = w * 0.84;
        const lineH = h * 0.065;
        const lineY = this.opts.visit ? h * 0.24 : -h * 0.4; // 玩家畫面放上方，不蓋住人
        const lineFont = Math.round(Math.max(30, 17 * cssUnit(w, h)));
        this.sceneLineLabel.fontSize = lineFont;
        this.sceneLineLabel.lineHeight = Math.round(lineFont * 1.2);
        placeBox(this.sceneLineBg, -lineW / 2, lineY - lineH / 2, lineW, lineH);
        fitLabel(this.sceneLineLabel, lineW, lineH, 0);
        this.sceneLineLabel.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        this.sceneLineLabel.node.setPosition(0, lineY, 0);
        if (this.fadeBox) placeBox(this.fadeBox, -w / 2, -h / 2, w, h);
        this.layoutPracticeSpots(ww, h);
        this.hud?.layout(w, h, this.hudPlateRects());
        this.firstHint?.layout(w, h);
        this.social?.layout(w, h);
        this.firstGuide?.layout(w, h);
        this.layoutTreasuryBar();
        this.layoutSlotSkip();
        if (this.btnBack && this.btnBackLabel) {
            // 右下角（手機拇指點得到）：寬高隨畫面比例，不低於 56
            const bw = Math.max(180, Math.min(w * 0.14, 260));
            const bh = Math.max(56, h * 0.07);
            placeBox(this.btnBack, w / 2 - bw - w * 0.02, -h / 2 + h * 0.03, bw, bh);
            fitLabel(this.btnBackLabel, bw, bh, 6);
        }
        this.topBar?.layout(w, h);
        if (this.opts.visit) {
            this.layoutPlayerButtons(w, h);
        } else if (this.btnWorks && this.btnWorksLabel) {
            // 緊靠回大廳鈕左側（同一排，手機拇指可點）
            const bw = Math.max(180, Math.min(w * 0.14, 260));
            const bh = Math.max(56, h * 0.07);
            placeBox(this.btnWorks, w / 2 - bw * 2 - w * 0.04, -h / 2 + h * 0.03, bw, bh);
            fitLabel(this.btnWorksLabel, bw, bh, 6);
        }
        if (!this.opts.visit && this.btnMarketBoard) {
            // 城市地圖鈕左側（同一排）
            const bw = Math.max(180, Math.min(w * 0.14, 260));
            const bh = Math.max(56, h * 0.07);
            this.btnMarketBoard.place(w / 2 - bw * 4 - w * 0.08, -h / 2 + h * 0.03, bw, bh);
        }
        if (!this.opts.visit && this.btnCityMap && this.btnCityMapLabel) {
            const bw = Math.max(180, Math.min(w * 0.14, 260));
            const bh = Math.max(56, h * 0.07);
            placeBox(this.btnCityMap, w / 2 - bw * 3 - w * 0.06, -h / 2 + h * 0.03, bw, bh);
            fitLabel(this.btnCityMapLabel, bw, bh, 6);
        }
        // 除錯按鈕：左上，高 ≥ 56
        const bh = Math.max(56, h * 0.06);
        const bw = Math.max(220, Math.min(w * 0.22, 300));
        const gap = 10;
        const x0 = -w / 2 + w * 0.02;
        const y0 = h / 2 - h * 0.03 - bh;
        if (this.btnSlot) {
            placeBox(this.btnSlot, x0, y0, bw, bh);
            fitLabel(this.btnSlotLabel, bw, bh, 6);
            placeBox(this.btnSeason, x0 + bw + gap, y0, bw, bh);
            fitLabel(this.btnSeasonLabel, bw, bh, 6);
            const sb = this.statsLabel.node.parent!;
            placeBox(sb, x0, y0 - 40, Math.max(300, w * 0.4), 34);
            fitLabel(this.statsLabel, Math.max(300, w * 0.4), 34, 4);
        }
        this.refreshSwipeHint();
    }

    private isPlayerStreet(): boolean {
        return !!this.opts.visit && this.practiceSceneId === STREET_SCENE_ID;
    }

    private isStreetPortrait(): boolean {
        return this.isPlayerStreet() && this.h > this.w;
    }

    private onStreetPan(e: EventTouch): void {
        const camK = this.camK();
        if (this.worldW * camK <= this.w) return;
        if (this.grab.phase === 'grabbed' || this.grab.phase === 'dragging') return; // 抓著武將時不平移街道
        const x = e.getUILocation().x;
        const dx = x - this.panLastX;
        this.panLastX = x;
        const y = e.getUILocation().y;
        const dy = camK > 1 ? y - this.panLastY : 0;
        this.panLastY = y;
        this.panMoved += Math.abs(dx) + Math.abs(dy);
        if (this.panMoved > PAN_TAP_SLOP) this.panQuiet = 1;
        if (this.panMoved <= PAN_TAP_SLOP) return;
        if (this.storyZoom) return; // 小劇場鏡頭固定
        this.panX = this.clampStreetPan(this.panX + dx);
        this.camY = clampCamY(this.camY + dy, this.h, camK);
        this.worldNode.setPosition(this.panX, this.camY, 0);
        this.refreshSwipeHint();
    }

    /** 「往右滑還有 N 家」：只在直式大街、右邊還有店時出現 */
    private refreshSwipeHint(): void {
        const cfg = (buildingSignsJson as unknown as BuildingSignConfig).storefronts;
        const xs = this.longArt ? this.longArt.shopXs() : (cfg.portraitSigns ?? []).map((e) => e.x);
        const n = this.isStreetPortrait() ? shopsOffRight(xs, this.worldW, this.w, this.panX) : 0;
        // 疊層（店門確認、劇情、說話、練習等）開著時隱藏
        if (!n || this.anyOverlayOpen()) {
            if (this.swipeHint) this.swipeHint.node.active = false;
            if (this.swipeHintBg) this.swipeHintBg.active = false;
            this.swipeHintRect = null;
            return;
        }
        // 每幀都會進來：家數、尺寸、文字沒變就只把它顯示出來
        const text = this.tOrZh('life.street.swipe_more', '往右滑還有 {0} 家 ›').replace('{0}', String(n));
        // 底欄（有路上事件橫條就在橫條）上緣單獨一行；置中，寬時往左讓開右側直排鈕
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        const bar = this.streetEncounter?.barRect() ?? null;
        const lineY = Math.max(find.y + find.h, bar ? bar.y + bar.h : -this.h / 2) + 8 * unitOf(this.w, this.h);
        const key = `${text}|${this.w}|${this.h}|${lineY}`;
        if (key === this.swipeHintKey && this.swipeHint && this.swipeHintBg) {
            this.swipeHintBg.active = true;
            this.swipeHint.node.active = true;
            return;
        }
        this.swipeHintKey = key;
        if (!this.swipeHint || !this.swipeHintBg) {
            this.swipeHintBg = makeBox(this.node, 'SwipeHintBg', new Color(0, 0, 0, 150));
            // 矩形 Sprite 關掉，改由子節點 Graphics 畫圓角（底板節點的尺寸與位置不變）
            const rect = this.swipeHintBg.getComponent(Sprite);
            if (rect) rect.enabled = false;
            this.swipeHintRound = newUiNode('SwipeHintRound', this.swipeHintBg);
            this.swipeHintRound.addComponent(Graphics);
            this.swipeHint = makeLabel(this.swipeHintBg, 'SwipeHint', 30, new Color(255, 244, 214, 255), 'center');
            outlineLabel(this.swipeHint);
        }
        const css = Math.min(this.w, this.h) / 390;
        const fontPx = Math.max(14, Math.ceil(14 * css));
        this.swipeHint.fontSize = fontPx;
        this.swipeHint.lineHeight = Math.ceil(fontPx * 1.25);
        this.swipeHint.overflow = Label.Overflow.NONE;
        this.swipeHint.string = text;
        const pad = fontPx * 0.6;
        const bgW = Math.min(this.w * 0.9, fontPx * Array.from(text).length + pad * 2);
        const bgH = fontPx * 2;
        // 不攔觸控
        const columnLeft = find.x + find.w - 80 * css - 8 * unitOf(this.w, this.h);
        const bgX = Math.max(-this.w / 2 + this.w * 0.02, Math.min(-bgW / 2, columnLeft - bgW));
        const bgY = lineY;
        placeBox(this.swipeHintBg, bgX, bgY, bgW, bgH);
        this.swipeHintRect = { x: bgX, y: bgY, w: bgW, h: bgH };
        // 圓角只在尺寸或半徑改變時重畫（文字變化不重畫）
        const radius = swipeHintRadius(bgH, css);
        if (this.swipeHintRound && this.swipeHintShape.update(bgW, bgH, radius)) {
            placeBox(this.swipeHintRound, 0, 0, bgW, bgH);
            const g = this.swipeHintRound.getComponent(Graphics);
            if (g) {
                g.clear();
                g.fillColor = new Color(0, 0, 0, 150);
                g.roundRect(0, 0, bgW, bgH, radius);
                g.fill();
            }
        }
        this.swipeHintBg.active = true;
        this.swipeHint.node.active = true;
        fitLabel(this.swipeHint, bgW, bgH, 0);
    }

    /** 開發旗標用（LifeDevOpen）：直接打開街上的面板；回傳是否已開 */
    public devOpen(name: string): boolean {
        if (name === 'grocery') {
            const spot = this.practiceSpots.find((p) => p.spot.sceneId === GROCERY_SCENE_ID)?.spot;
            if (!spot) return false;
            this.openGroceryShop(spot);
        } else if (name === 'market') this.openMarketSell();
        else if (name === 'listing' || name === 'notice') this.openListingBoard();
        else if (name === 'event') this.openEncounter(Array.from(ENCOUNTER_SCENES)[0]);
        else return false;
        return true;
    }

    /** 雜貨鋪面板（買、賣、練手藝）；交易後刷新右上角錢包 */
    private openGroceryShop(tofuSpot: PracticeSpot, buyFilter?: GroceryBuyFilter): void {
        if (this.node.getChildByName('GroceryShopPanel')) return;
        const svc = services();
        const close = (): void => { this.node.getChildByName('GroceryShopPanel')?.destroy(); };
        this.pageClosers['GroceryShopPanel'] = close;
        this.pageReopeners['GroceryShopPanel'] = () => this.openGroceryShop(tofuSpot, buyFilter);
        const controller = this.makeGroceryController();
        GroceryShopPanel.open(this.node, {
            t: this.t,
            controller,
            buyFilter,
            workName: (uid) => { const w = svc.lifeWorks.allWorks().find((x) => x.uid === uid); return w ? workDisplayName(w) : uid; },
            onPractice: () => { close(); this.onPracticeSpot(tofuSpot); },
            onClose: close,
            onChanged: () => this.refreshWalletHud(),
        });
    }

    /** 雜貨鋪用的錢包埠：讀餘額失敗（未綁權威錢包）時當 0，不讓面板開不起來 */
    private groceryWalletPort(): GroceryWalletPort {
        const w = services().wallet;
        return {
            balance: (c) => { try { return w.balance(c); } catch { return 0; } },
            spend: (c, a) => w.spend(c, a),
            credit: (c, a) => w.credit(c, a),
        };
    }

    /** 生活圈右上角錢包 HUD：建立一次，之後只重畫數字 */
    private refreshWalletHud(): void {
        const lines = walletLines(this.groceryWalletPort());
        if (this.walletHud) this.walletHud.setLines(lines);
        else this.walletHud = WalletHud.attach(this.node, this.t, lines);
        this.showMoneyFor(this.practiceSceneId);
    }

    /** 玩家畫面的錢數只在標題列出現一份；原型的錢包與府庫條只留給開發網址 */
    private showMoneyFor(sceneId: string): void {
        const player = !!this.opts.visit;
        if (this.walletHud) this.walletHud.node.active = !player;
        if (this.treasuryBar) this.treasuryBar.node.active = !player;
        this.refreshTopBar(sceneId);
    }

    /** 標題列：黃金一律讀實際被扣的錢包（與大廳頂列同一本） */
    private refreshTopBar(sceneId: string = this.practiceSceneId): void {
        if (!this.topBar) return;
        const street = sceneId === STREET_SCENE_ID;
        const session = services().session;
        const shop = sceneId === GROCERY_SCENE_ID;
        const port = this.groceryWalletPort();
        const silver = shop ? port.balance('silver') : session.silverLedger.silverBalance();
        const season = ['spring', 'summer', 'autumn', 'winter'].indexOf(seasonOfQuarter(this.viewQuarter())) + 1;
        const place = this.t(street ? 'life.sign.mkt_street' : `life.scene.${sceneId}`);
        this.topBar.refresh({
            back: `‹ ${this.t(street ? 'life.street_entry.back' : 'life.practice.backToStreet')}`,
            title: `${homeCityName(session.playerHallMapSeat, (key) => this.t(key))}・${place}`,
            subtitle: `${this.t('ui.season.display', String(session.gameTime.currentYear), this.t(`life.panel.season.${season}`))}　${this.t(`life.panel.slot.${slotOfSeq(this.slotSeq) - 1}`)}`,
            money: `${this.t('ui.resource.silver')} ${silver}`,
        });
    }

    /** 練習入口按鈕名：在場代練的是未成年時，烹飪叫做菜 */
    private spotLabel(spot: PracticeSpot): string {
        const present = this.actors.find((a) => a.arrived && a.sceneId === spot.sceneId);
        const id = present ? this.realIdOfActor(present.id) : this.pickStandInGeneral()?.id;
        return id && isBrewBarred(id, spot.skillId) ? BREWLESS_SKILL_NAME : this.t(spot.labelKey);
    }

    /** 點練習熱區：以該場景內在場的武將開練（同時只開一個；無人在場不開） */
    private onPracticeSpot(spot: PracticeSpot): void {
        if (this.node.getChildByName('LifeSkillPractice')) return;
        if (!PRACTICE_GAME_IDS.includes(spot.game)) return;
        // 優先用場景內在場的武將；場景無人時退回存檔名冊第一位（PROG-2-10555 驗收補強）；名冊也空就由主角自己練（人人可練，含主角）
        const present = this.actors.find((a) => a.arrived && a.sceneId === spot.sceneId);
        // 練習一律記在正式名冊 id 下（zhang-fei），不用生活層 id（zhang_fei），避免同一人分兩筆經驗與次數
        const stand = present ? null : this.pickStandInGeneral();
        const generalId = present ? this.realIdOfActor(present.id) : (stand?.id ?? PROTAGONIST_PRACTICE_ID);
        // 沒有武將在場時，提示條說清楚這次是誰在練、經驗記給誰
        if (!present) this.showHintLine(stand ? this.t('life.practice.standIn', stand.name ?? stand.id) : this.t('life.practice.soloHint'));
        const levelBefore = services().session.lifeSkills.levels(generalId)[spot.skillId] ?? 0;
        this.registerPractice(LifeSkillPracticePanel.open(this.node, this.t, (practiced) => this.onPracticeClosed(generalId, spot.skillId, levelBefore, practiced), { generalId, game: spot.game, skillId: spot.skillId, storage: lifeHintStorage() }));
    }

    /** 場景無人時代練的武將：名冊中第一位「沒死、沒被出征／傳承／學府等占用」的；都不行回 null（交給主角） */
    private pickStandInGeneral(): { id: string; name?: string } | null {
        const session = services().session;
        const busy = session.occupiedGeneralIds();
        const g = session.roster.find((x) => x.status !== 'dead' && !busy.has(x.id));
        return g ? { id: g.id, name: g.name } : null;
    }

    /** 練習面板關閉：技能升階時路人可能稱讚一句 */
    private onPracticeClosed(generalId: string, skillId: string, levelBefore: number, practiced: boolean): void {
        if (!practiced) return; // 沒實際練就關掉：不說話
        const lv = services().session.lifeSkills.levels(generalId)[skillId] ?? 0;
        const text = lv > levelBefore ? runLifeSkillUpPraise(generalId, skillId, lv, this.absSeason()) : null;
        // 有稱讚就只出稱讚；否則本人頭上說一句場景台詞
        if (text) this.showHintLine(text);
        else this.chatter.queue(generalId, this.practiceSceneId);
    }

    private isFirstYearYouth(lifeId: string): boolean {
        return firstYearFlowConfig().youthIds.includes(this.realIdOfActor(lifeId));
    }

    /** 店家入口清單（舊對話框與店門頁共用，順序與內容同舊版）。kind：play＝進店玩一次、look＝進店看看、extra＝其他入口、close＝關閉；不屬於這個分支回傳 null */
    private shopEntryButtons(venueId: string): ShopEntry[] | null {
        const hasArt = !!this.registry.getScene(venueId)?.hasArt;
        const here = this.actors.filter((x) => x.arrived && x.sceneId === venueId);
        // 茶館聽書開著時，店裡有少年就算在少年身上
        const youth = storytellerRuleOf(venueId)?.firstYearSeason !== undefined ? here.find((x) => this.isFirstYearYouth(x.id)) : undefined;
        const person = youth ?? here[0] ?? null;
        const spots = this.practiceSpots.filter(({ spot }) => spot.sceneId === venueId && spot.skillId !== 'tofu');
        // 入口種類與順序由純函式決定（同一份設定；店門頁路線也用它）；這裡只負責把每顆接上動作
        const items = shopEntryItems({ venueId, hasPerson: !!person, hasArt, practiceSpotIds: spots.map(({ spot }) => spot.skillId) });
        if (items === null) return null;
        const f = shopEntryFlags(venueId);
        const buttons: ShopEntry[] = [];
        // 茶館泡茶（預設關；只有預覽版 ?teaBrew=1）
        if (venueId === 'mkt_teahouse' && teaBrewEnabled(PREVIEW, typeof location === 'undefined' ? '' : location.search)) buttons.push({ id: 'tea_brew', kind: 'extra', label: this.tOrZh('life.tea.brew', '泡茶'), onTap: () => this.openTeaPanel() });
        if (f.game) buttons.push({ id: 'play', kind: 'play', label: this.tOrZh(playButtonKey(venueId), '免費練習'), onTap: () => this.openShopGame(venueId) });
        // 雜貨鋪：「出售成品」入口（收購行情走 life-market-sell.json）
        if (f.sellHere) buttons.push({ id: 'market_sell', kind: 'extra', label: this.t('life.market_sell.title'), onTap: () => this.openMarketSell() });
        if (f.sellHere && LIFE_GRANARY_ENABLED) buttons.push({ id: 'granary', kind: 'extra', label: featureIntroLabel('granary', this.tOrZh('life.granary.entry', '糧倉')), onTap: () => { featureIntroOpened('granary'); openLifeGranary(this.node); } });
        // 雜貨鋪：「看市集」唯讀掛單看板（market.list.query）
        if (f.sellHere) buttons.push({ id: 'listing_board', kind: 'extra', label: this.t('life.listing_board.title'), onTap: () => this.openListingBoard() });
        // 店內選單（與拖武將進店的小選單同一組按鈕）
        if (f.sellHere || f.consume || f.story || f.work || f.trade || f.bank) {
            for (const b of this.venueChoiceButtons(person, venueId)) buttons.push({ ...b, kind: 'extra' });
        }
        if (f.stableHere) buttons.push({ id: 'horse_market', kind: 'extra', label: this.tOrZh('life.horse.title', '馬市'), onTap: () => this.openHorsePanel() });
        if (f.stableHere) buttons.push({ id: 'stable', kind: 'extra', label: this.tOrZh('life.stable.title', '馬廄'), onTap: () => this.openStable() });
        // 臨時入口（PROG-2-12397）：大街不擺練習方塊後，行商議價等直接列在雜貨鋪選單
        if (f.sellHere) {
            spots.forEach(({ spot }) => buttons.push({ id: `spot:${spot.skillId}`, kind: 'extra', label: this.spotLabel(spot), onTap: () => this.onPracticeSpot(spot) }));
        }
        if (hasArt) buttons.push({ id: 'look', kind: 'look', label: this.t('life.shop_game.enter'), onTap: () => this.enterScene(venueId) });
        buttons.push({ id: 'close', kind: 'close', label: this.t('life.street_shop.close') });
        // 保險：按鈕順序與純函式不一致時回報（按鈕仍照實際組出來的顯示）
        const built = buttons.filter((b) => b.kind !== 'close').map((b) => b.id).join('|');
        if (built !== items.map((x) => x.id).join('|')) console.warn(`[shopEntry] ${venueId} 按鈕與入口清單不一致`);
        return buttons;
    }

    /** 店門頁路線：用純函式判斷（direct＝店門頁直接放大按鈕；legacy＝「進去」→ 舊對話框） */
    private shopRosterRouteOf(venueId: string, entries: ShopEntry[] | null, hasArt: boolean): ShopRosterRoute {
        const items = entries ? entries.filter((e) => e.kind !== 'close').map((e) => ({ id: e.id ?? '', kind: e.kind === 'close' ? 'extra' as const : e.kind })) : null;
        return shopRosterRoute(items, hasArt);
    }

    /** 點街上的店：有美術的場景直接進；尚未開張（無美術）的跳小面板，說明與台詞都走資料檔與 i18n */
    private onBuildingTap(venueId: string): void {
        if (this.grab.phase !== 'idle' && this.grab.phase !== 'pressing') return; // 抓著時點建築＝丟下，不進店（丟下由 onStreetTap 處理）
        if (this.panMoved > PAN_TAP_SLOP) return;
        // 打烊的店：在店門確認頁之前就擋下（不進店、不開確認頁）
        if (this.venueClosedNow(venueId)) { this.showClosedLine(); return; }
        if (this.node.getChildByName(SHOP_PANEL) || this.node.getChildByName('LifeSkillPractice')) return;
        if (this.node.getChildByName(SHOP_GAME_PANEL)) return;
        // 進店前先看店裡有誰（開關關著就直接進原本的店面選單）；「進去」再回到這裡走原流程
        if (SHOP_ROSTER_ENABLED && !this.rosterBypass) {
            this.openShopRoster(venueId);
            return;
        }
        const hasArt = !!this.registry.getScene(venueId)?.hasArt;
        const cfg = this.cfg;
        // 有店面小玩法的店優先給「進店玩一次」（即使已有美術，否則小玩法走不到）；有美術者另給「進店看看」
        // 雜貨鋪（mkt_grocery）同時有小玩法與出售入口：兩者併在同一面板，不能因小玩法分支提前 return 而漏掉「出售成品」
        const game = shopGameOf(venueId);
        const sellHere = venueId === 'mkt_grocery';
        // 馬市：另給「馬廄」入口（已收服的名駒）與名駒事件
        const stableHere = venueId === 'mkt_horse';
        const storyHere = !!storytellerRuleOf(venueId);
        const workHere = !!workshopRuleOf(venueId);
        const tradeHere = !!marketTradeRuleOf(venueId);
        const bankHere = !!bankExchangeRuleOf(venueId);
        if (game || sellHere || stableHere || storyHere || workHere || tradeHere || bankHere) {
            const entries = this.shopEntryButtons(venueId) ?? [];
            this.openInfoPanel(SHOP_PANEL, {
                title: this.t(`life.scene.${venueId}`),
                body: this.t(game?.lineKey ?? cfg.shopLines?.[venueId] ?? cfg.shopDefaultLine ?? 'life.street_shop.default'),
                buttons: entries.map(({ label, onTap }) => ({ label, onTap })),
            });
            return;
        }
        if (hasArt) {
            this.enterScene(venueId);
            return;
        }
        // 沒有場景美術但有技能熱區的店（書肆、戲園、醫館…）：直接列出可做的事，點了開對應小遊戲，不再只顯示「尚未開張」
        const shopSpots = this.practiceSpots.map((p) => p.spot).filter((sp) => sp.sceneId === venueId);
        if (shopSpots.length > 0) {
            const buttons = shopSpots.map((sp) => ({ label: this.spotLabel(sp), onTap: () => this.onPracticeSpot(sp) }));
            buttons.push({ label: this.t('life.street_shop.close'), onTap: () => undefined });
            this.openInfoPanel(SHOP_PANEL, {
                title: this.t(`life.scene.${venueId}`),
                body: this.tOrZh('life.street_shop.pick_skill', '這裡可以做這些事，挑一項吧。'),
                buttons,
            });
            return;
        }
        const lineKey = cfg.shopLines?.[venueId] ?? cfg.shopDefaultLine ?? 'life.street_shop.default';
        this.openInfoPanel(SHOP_PANEL, {
            title: this.t(`life.scene.${venueId}`),
            body: this.t(lineKey),
            status: this.t('life.street_shop.closed'),
            buttons: [{ label: this.t('life.street_shop.close') }],
        });
    }

    /**
     * 在街上進店玩一次小玩法（#3116 移植，數值見 life-shop-games.json）。
     * 練習人選與點練習熱區相同：場景內在場的武將，無人則用名冊第一位。
     */
    /** 雜貨鋪的小選單按鈕（不含離開）：花錢吃東西（要有武將才算在他身上）、進去做菜（開關開著才有） */
    private venueChoiceButtons(a: Actor | null, venueId: string): { label: string; onTap?: () => void; id: string }[] {
        const out: { label: string; onTap?: () => void; id: string }[] = [];
        const rule = consumeRuleOf(venueId);
        if (rule && a) {
            // 動詞依店型（food 吃東西、tea 品茶）；數值與店型都在 life-shop-consume.json
            const verb = rule.kind === 'tea'
                ? this.tr('life.shop.consume.verb.tea', '品茶')
                : this.tr('life.shop.consume.verb.food', '吃東西');
            const label = this.tr('life.shop.consume.menu_silver', '花 {0} 銀{1}（心情+{2}）', String(rule.silverCost), verb, String(rule.moodDelta));
            out.push({ id: 'consume', label, onTap: () => this.consumeAtVenue(a, venueId) });
        }
        const cooking = cookingShopOf(cookingShopJson as unknown as CookingShopFile, venueId);
        if (cooking) out.push({ id: 'cooking', label: this.tOrZh('life.cooking.enter', '進去做菜'), onTap: () => this.openCookingShop(venueId, cooking) });
        const story = storytellerRuleOf(venueId);
        if (story) {
            if (a) {
                const label = this.tOrZh('life.storyteller.listen', '聽書（說書說唱經驗 +{0}）').replace('{0}', String(story.exp));
                out.push({ id: 'story_listen', label, onTap: () => this.listenStory(a, venueId, story) });
            }
            if (story.lecture !== false) out.push({ id: 'story_enter', label: this.tOrZh('life.storyteller.enter', '進去講書'), onTap: () => this.onStorytellerEnter() });
        }
        const work = workshopRuleOf(venueId);
        if (work) {
            // 打工改走「來打工」鈕（LifeWorkDesk）；這裡不再有工坊勞動的入口，免得兩條路都能領錢
            out.push({ id: 'work_play', label: this.tOrZh('life.workshop.play', '進去玩技能玩法'), onTap: () => this.onWorkshopPlay(venueId, work) });
        }
        if (marketTradeRuleOf(venueId)) {
            out.push({ id: 'trade_shop', label: this.tOrZh('life.market_trade.shop', '逛街買東西'), onTap: () => this.openMarketTradeShop() });
            out.push({ id: 'trade_talk', label: this.tOrZh('life.market_trade.talk', '進去談買賣'), onTap: () => this.onMarketTalkHook() });
        }
        if (bankExchangeRuleOf(venueId)) {
            out.push({ id: 'bank_talk', label: this.tOrZh('life.bank.talk', '進去談事'), onTap: () => this.onBankTalkHook() });
        }
        return out;
    }

    /** 進去談事：最簡佔位對話，不接府庫；玩法本體之後再做 */
    private onBankTalkHook(): void {
        this.openInfoPanel(SHOP_PANEL, {
            title: this.t('life.scene.mkt_bank'),
            body: this.tOrZh('life.bank.talk_body', '掌櫃：錢莊的帳目還在整理，改日再來談事吧。'),
            buttons: [{ label: this.t('life.street_shop.close') }],
        });
    }

    /** 逛街買東西：直接用雜貨鋪既有的商店面板與控制器（商品資料 grocery-shop.json），不另造 */
    private openMarketTradeShop(): void {
        const grocerySpot = this.practiceSpots.map((p) => p.spot).find((sp) => sp.sceneId === GROCERY_SCENE_ID);
        if (!grocerySpot) { services().event.emit('SHOW_TOAST', { message: this.tOrZh('life.market_trade.talk_soon', '買賣玩法尚未開放'), duration: 2 }); return; }
        // 茶館只給茶葉類（tag tea）；品項資料由 grocery-shop.json 的 tags 決定
        this.openGroceryShop(grocerySpot, { tag: 'tea' });
    }

    /** 進去談買賣：hook，玩法本體未做，目前只給佔位提示 */
    private onMarketTalkHook(): void {
        services().event.emit('SHOW_TOAST', { message: this.tOrZh('life.market_trade.talk_soon', '買賣玩法尚未開放'), duration: 2 });
    }

    // ───────────────────────────── 店內打工（「來打工」鈕） ─────────────────────────────

    /** 這一刻工作鈕的位置要不要先留（玩家大街、停在工作店）；有沒有家臣都先留，免得進店就跳動 */
    private workSlotOn(): boolean {
        return !!this.opts.visit && this.workOpenAt(this.practiceSceneId);
    }

    /** 打工結算台（場景建一次）：工錢走武將私房錢（LifePurse 沒經濟資料時不收不付），次數與經驗走 session */
    private workDesk(): LifeWorkDesk {
        if (this.workDeskCache) return this.workDeskCache;
        const purse = new LifePurse({
            read: () => services().session.economySlice,
            commit: (next) => services().session.commitEconomySlice(next),
        });
        this.workDeskCache = new LifeWorkDesk({
            purse,
            rng: Math.random,
            isBusy: (realId) => this.workAwayOf(realId),
            quota: () => services().session.lifeWorkQuota,
            commit: (g, sk, exp, q) => services().session.commitLifeWork(g, sk, exp, q),
            hold: () => services().session.holdActionSaves(),
            errand: { silver: () => this.errandSilver(), pay: (silver) => { services().wallet.credit('silver', silver); this.refreshWalletHud(); return true; } },
        });
        return this.workDeskCache;
    }

    /** 行蹤：人不在街上（出征、出任務、學府上課…）就不能打工；與街上名單、找人頁共用同一份判斷 */
    private workAwayOf(realId: string): boolean {
        const session = services().session;
        return whereaboutsOf(realId, session.occupancyHost.service.query(realId),
            session.gameTime.totalSeasonsElapsed, Date.now(), session.travel).away;
    }

    /** 店裡能打工的人：已走到店裡、有圖、且是玩家自己的家臣（正式名冊、活著）；沒有就 null（訪客不能叫來打工） */
    private workPerson(): Actor | null {
        if (!this.workSlotOn() || !this.built) return null;
        const owned = ownedLivingGenerals(services().session.roster);
        const here = this.actors.filter((x) => x.arrived && x.sceneId === this.practiceSceneId && !!x.figure
            && owned.some((g) => g.id === this.realIdOfActor(x.id)));
        return here.find((x) => x.id === this.workSend?.id) ?? here[0] ?? null;
    }

    private workerOf(a: Actor, realId: string): LifeWorker {
        const session = services().session;
        return {
            generalId: realId,
            personality: this.rosterPersonalityOf(a.id) as LifeWorker['personality'],
            levelOf: (skillId) => session.lifeSkills.levels(realId)[skillId] ?? 0,
        };
    }

    private workRequest(a: Actor, venueId: string = this.practiceSceneId): LifeWorkRequest {
        const realId = this.realIdOfActor(a.id);
        const t = services().session.gameTime;
        return { venueId, worker: this.workerOf(a, realId), seasonKey: seasonKeyOf(t.currentYear, t.currentSeason) };
    }

    /** 店門頁打工鈕文字；不是打工店（或不是可打工的大街）回 null。次數看店裡第一位自家家臣 */
    private workEnterLabel(venueId: string): string | null {
        if (!this.opts.visit || !this.workOpenAt(venueId)) return null;
        const realId = this.workEnterHand(venueId);
        const t = services().session.gameTime;
        const left = realId ? this.workDesk().left(realId, seasonKeyOf(t.currentYear, t.currentSeason), venueId) : null;
        const fixed = venueId === GUILD_VENUE_ID ? this.errandSilver() ?? undefined : undefined;
        return workEnterText(venueId, left, (k) => this.tOrZh(k, LIFE_WORK_ENTER_ZH[k] ?? k), fixed);
    }

    /** 店裡第一位自家家臣的真實 id；沒有回 null */
    private workEnterHand(venueId: string): string | null {
        const owned = ownedLivingGenerals(services().session.roster);
        return this.actors.filter((x) => x.arrived && x.sceneId === venueId)
            .map((x) => this.realIdOfActor(x.id))
            .find((id) => owned.some((g) => g.id === id)) ?? null;
    }

    private errandSilver(): number | null {
        const session = services().session;
        return guildErrandSilver(session.isCivilianYear(), session.gameTime.currentSeason);
    }

    /** 行會只有第一年春夏有雜差可接 */
    private workOpenAt(venueId: string): boolean {
        return isWorkVenue(venueId) && (venueId !== GUILD_VENUE_ID || this.errandSilver() !== null);
    }

    private workText(key: string): string {
        return this.tOrZh(key, workZhOf(key));
    }

    /** 這家打工店裡沒有自家家臣（走到一半的也算有，避免鈕跳字） */
    private workNeedsHand(): boolean {
        if (!this.workSlotOn() || !this.built) return false;
        const owned = ownedLivingGenerals(services().session.roster);
        return !this.actors.some((x) => x.sceneId === this.practiceSceneId && owned.some((g) => g.id === this.realIdOfActor(x.id)));
    }

    /** 每次狀態可能變時重算：有家臣在店裡顯示打工（被擋就顯示原因，否則本季剩幾次）；沒人就顯示「派人來打工」 */
    private refreshWorkButton(): void {
        if (this.opts.visit && this.built) {
            this.pancake ??= new FirstYearPancakeEntry(this.node, (panel) => this.openInfoPanel(SHOP_PANEL, panel));
            this.pancake.sync(this.practiceSceneId === STREET_SCENE_ID, this.w, this.h);
        }
        const btn = this.workBtn;
        const label = this.workLabel;
        if (!btn || !label || !btn.isValid || !this.built) return;
        const a = this.workPerson();
        const send = !a && this.workNeedsHand();
        const show = (!!a || send) && !this.workActing;
        let key = show ? 'show' : 'hide';
        if (send) {
            key = 'send';
            if (key !== this.workBtnKey) label.string = this.workText('life.work.send');
        }
        if (a) {
            const req = this.workRequest(a);
            const desk = this.workDesk();
            const blocked = desk.blockOf(req);
            const text = workButtonText(blocked, desk.left(req.worker.generalId, req.seasonKey, req.venueId), (k) => this.workText(k));
            key = `${a.id}|${blocked ?? 'ok'}|${text.sub}`;
            if (key !== this.workBtnKey) label.string = `${text.title}\n${text.sub}`;
        }
        if (key !== this.workBtnKey) this.workBtnKey = key;
        const listed = show && this.workInSpotList();
        this.workListed = listed;
        if (btn.active !== (show && !listed)) btn.active = show && !listed;
    }

    /** 店內：打工鈕不排在底列（字會太小），收進「這裡能做什麼」清單 */
    private workInSpotList(): boolean {
        return this.isShopInterior();
    }

    /** 按「來打工」：先過 LifeWorkDesk（擋下就說原因），過了就發工錢、記次數與經驗，再演出 */
    private onWorkTap(): void {
        const a = this.workPerson();
        // 店裡沒人：挑一位家臣派過來
        if (!a && !this.workActing && this.workNeedsHand()) { this.openWorkSend(); return; }
        if (!a || this.workActing) return;
        const req = this.workRequest(a);
        const desk = this.workDesk();
        if (!workUsesMiniGame(req.venueId)) { this.settleWork(a, desk.work(req)); return; }
        const blocked = desk.blockOf(req);
        if (blocked) { this.settleWork(a, { ok: false, reason: blocked }); return; }
        this.workActing = a; // 玩的時候人站定、不能重按
        this.refreshFindButton();
        this.refreshWorkButton();
        openWorkMiniGame(this.node, { shopId: req.venueId, generalId: req.worker.generalId }, (played) => {
            if (this.workActing !== a) return;
            this.workActing = null;
            this.workAnchor = null; // 小遊戲畫面自己銷毀
            const out = this.workDesk().workMini(req, played);
            if (out) { this.settleWork(a, out); return; }
            this.refreshFindButton();
            this.refreshWorkButton();
        });
        this.workAnchor = this.node.getChildByName('WorkMiniGame');
    }

    /** 結算結果：擋下就說原因；成功就記事件、演一段再給結果 */
    private settleWork(a: Actor, out: LifeWorkOutcome): void {
        if (out.ok === false) {
            services().event.emit('SHOW_TOAST', { message: this.workText(workBlockKey(out.reason)), duration: 2 });
            this.refreshWorkButton();
            return;
        }
        const r = out.result;
        this.workedHere.add(a.id);
        this.unshownWork = { generalId: this.realIdOfActor(a.id), name: this.nameOf(a.id), result: r };
        // 工錢已在 desk 入帳；這裡只記事件（不再加錢）
        this.story?.emitSettled(workHappening(r, { season: this.absSeason(), slotSeq: this.slotSeq, atSec: 0 }));
        // 人已離場，或店內畫面（街上小人收起、演出不會走）：直接給結果
        // 有情境資料的店：店內人形演一段，演完再給結果
        if (a.view.root.isValid && !this.actorLayer.active && this.playWorkMini(a, r)) return;
        if (!a.view.root.isValid || !this.actorLayer.active) { this.finishWork(a, r); return; }
        this.workActing = a;
        const anchor = newUiNode('LifeWorkAnchor', a.view.root);
        anchor.setPosition(0, this.bodyH(a) - this.layout.headH * 0.5, 0); // 頭的中心
        this.workAnchor = anchor;
        this.refreshFindButton();
        this.refreshWorkButton();
        LifeWorkActView.play(anchor, workActSteps(r.act), this.layout.headH, {
            onClip: (clip) => { if (a.view.root.isValid) this.anim.play(a.handle, clip); },
            onDone: () => this.finishWork(a, r),
        });
    }

    /** 演完：清掉錨點、還原動作，再把結果（台詞、故事、工錢）給玩家看 */
    private finishWork(a: Actor, r: LifeWorkResult): void {
        this.cancelWork();
        if (a.view.root.isValid) a.clip = ''; // 下一幀照走路或站著的動作接回來
        this.refreshFindButton();
        this.refreshWorkButton();
        if (!this.built) return;
        this.unshownWork = null;
        this.showWorkResult({ generalId: this.realIdOfActor(a.id), name: this.nameOf(a.id), result: r });
    }

    /** 打工結果走統一領獎畫面（只顯示；工錢與經驗已在 LifeWorkDesk 入帳） */
    private showWorkResult(work: UnshownWork): void {
        // 畫面開著時不開第二個：先留著，關掉後再補看
        if (this.workReward) { holdUnshownWork(work); this.unshownChecked = false; return; }
        const notice = workWageNotice(work.generalId, work.name, work.result.gold,
            workRewardExtra(work.result, work.name, (key) => this.workText(key)));
        if (!notice) return;
        const i18n = services().i18n;
        const screen = new RewardScreen(this.node, {
            tr: (key, zhTW, ...args) => i18n.tr(key, zhTW, ...args),
            onLocaleChanged: (handler) => i18n.onLocaleChanged(handler),
        });
        this.workReward = screen;
        this.chatter.queue(work.generalId, this.practiceSceneId); // 領獎畫面關掉後才會說
        this.refreshFindButton();
        void screen.show(notice).then(() => {
            screen.destroy();
            if (this.workReward === screen) this.workReward = null;
        });
    }

    /** 上次沒看到的打工結果補看一次（工錢當時已入帳，這裡只顯示） */
    private flushUnshownWork(): void {
        if (!this.built || !this.isPlayerStreet() || this.anyOverlayOpen()) return;
        const work = takeUnshownWork(ownedLivingGenerals(services().session.roster).map((g) => g.id));
        this.unshownChecked = true;
        if (work) this.showWorkResult(work);
    }

    /** 選人派去打工：列出自家家臣、這份工用的技能、心情；不能派的寫原因 */
    private openWorkSend(): void {
        const venueId = this.practiceSceneId;
        if (this.node.getChildByName('LifeWorkSendPage')) return;
        if (this.venueClosedNow(venueId)) { this.showClosedLine(); return; }
        const session = services().session;
        const owned = ownedLivingGenerals(session.roster);
        const skills = workJobOf(venueId)?.skillIds ?? [];
        const rows = this.actors
            .filter((a) => !!a.figure && a !== this.grabbedActor && a !== this.escortActor && owned.some((g) => g.id === this.realIdOfActor(a.id)))
            .map((a) => {
                const req = this.workRequest(a, venueId);
                const best = skills.slice().sort((x, y) => req.worker.levelOf(y) - req.worker.levelOf(x))[0] ?? '';
                const def = DEFAULT_LIFE_CATALOG.skills.find((s) => s.id === best);
                const skill = isBrewBarred(req.worker.generalId, best) ? BREWLESS_SKILL_NAME : def ? this.tOrZh(def.nameKey ?? `life.skill.${best}`, def.name ?? best) : best;
                const blocked = this.workDesk().blockOf(req);
                return {
                    id: a.id, name: this.nameOf(a.id), head: this.headPickOf(a.id).path,
                    skill: this.workText('life.work.send.skill').replace('{0}', skill).replace('{1}', String(req.worker.levelOf(best))),
                    mood: this.workText(`life.work.send.mood.${this.greetMoodFor(req.worker.generalId)}`),
                    blocked: blocked ? this.missionBusyText(req.worker.generalId) ?? this.workText(workBlockKey(blocked)) : null,
                };
            })
            // 出任務的家臣不在街上，仍列出並寫明何時有空
            .concat(owned.filter((g) => !this.actors.some((a) => this.realIdOfActor(a.id) === g.id)).flatMap((g) => {
                const busy = this.missionBusyText(g.id);
                return busy ? [{ id: g.id, name: this.nameOf(g.id), head: this.headPickOf(g.id).path, skill: '', mood: '', blocked: busy }] : [];
            }))
            .sort((x, y) => Number(!!x.blocked) - Number(!!y.blocked));
        const close = (): void => { delete this.pageClosers['LifeWorkSendPage']; page.close(); };
        const page = LifeWorkSendPage.open(this.node, this.w, this.h, this.t, {
            title: this.workText('life.work.send.title'), back: this.workText('life.work.send.back'),
            empty: this.workText('life.work.send.none'), more: this.workText('life.work.send.more'),
            go: this.workText('life.work.send.go'), rows,
        }, (id) => { close(); this.sendToWork(id, venueId); }, close);
        this.pageClosers['LifeWorkSendPage'] = close;
        this.pageReopeners['LifeWorkSendPage'] = () => this.openWorkSend();
    }

    /** 出任務中的家臣：「正在出任務」＋何時回來；不在任務中回 null */
    private missionBusyText(realId: string): string | null {
        const session = services().session;
        const records = session.occupancyHost.service.query(realId).filter((r) => r.kind === 'hallMission');
        if (records.length === 0) return null;
        const at = whereaboutsOf(realId, records, session.gameTime.totalSeasonsElapsed, Date.now());
        const back = backKeyOf(at);
        return `${this.workText('life.work.block.on_mission')}，${this.tOrZh(back.backKey, LIFE_WHEREABOUTS_ZH[back.backKey] ?? '').replace('{0}', back.backArgs[0] ?? '')}`;
    }

    /** 街上有這家店就回大街看他走過去；沒有（城外的店）就直接開工 */
    private sendToWork(id: string, venueId: string): void {
        const a = this.actors.find((x) => x.id === id);
        if (!a) return;
        services().event.emit('SHOW_TOAST', { message: this.workText('life.work.send.going').replace('{0}', this.nameOf(id)), duration: 2 });
        if (!cellOf(this.layout, venueId)) { this.startWork(a, venueId); return; }
        this.enterScene(STREET_SCENE_ID);
        venueCommands.assign(id, venueId);
        this.applySnapshot(false);
        this.workSend = { id, venueId, slotSeq: this.slotSeq, phase: 'walk', left: 40 };
    }

    /** 每幀：鏡頭跟著走路的人，到店後進店開工；換時段或玩家走去別處就不再自動接手 */
    private tickWorkSend(dt: number): void {
        const job = this.workSend;
        if (!job) return;
        job.left -= dt;
        const a = this.actors.find((x) => x.id === job.id);
        const here = this.practiceSceneId;
        if (!a || job.left <= 0 || job.slotSeq !== this.slotSeq || (here !== STREET_SCENE_ID && here !== job.venueId)) { this.workSend = null; return; }
        if (job.phase === 'walk') {
            if (here === STREET_SCENE_ID && this.worldW * this.camK() > this.w && !this.storyZoom && this.panMoved <= PAN_TAP_SLOP) {
                const k = this.camK();
                this.panX = this.clampStreetPan(-a.walker.x * k);
                this.camY = clampCamY(-a.walker.y * k, this.h, k);
                this.worldNode.setPosition(this.panX, this.camY, 0);
            }
            if (!a.arrived || a.sceneId !== job.venueId) return;
            job.phase = 'work';
            job.left = 10;
            if (here !== job.venueId) this.enterScene(job.venueId);
            return;
        }
        if (here !== job.venueId || !canWatchStory(this.slotSkipState()) || this.workPerson()?.id !== job.id) return;
        this.onWorkTap();
        this.workSend = null;
    }

    /** 不用走路直接開工（城外的店） */
    private startWork(a: Actor, venueId: string): void {
        const req = this.workRequest(a, venueId);
        const desk = this.workDesk();
        const blocked = desk.blockOf(req);
        if (blocked || !workUsesMiniGame(venueId)) { this.settleWork(a, desk.work(req)); return; }
        this.workActing = a;
        openWorkMiniGame(this.node, { shopId: venueId, generalId: req.worker.generalId }, (played) => {
            if (this.workActing !== a) return;
            this.workActing = null;
            this.workAnchor = null;
            const out = this.workDesk().workMini(req, played);
            if (out) this.settleWork(a, out);
        });
        this.workAnchor = this.node.getChildByName('WorkMiniGame');
    }

    /** 清掉演出中的錨點與狀態（離場或演完都呼叫；錨點掛在武將底下，武將先清也不會留殘） */
    private cancelWork(): void {
        const anchor = this.workAnchor;
        this.workAnchor = null;
        this.workActing = null;
        if (anchor && anchor.isValid) anchor.destroy();
    }

    /** 進去玩技能玩法：接技能玩法組既有入口（同技能的練習點）；沒有就給佔位提示 */
    private onWorkshopPlay(venueId: string, rule: WorkshopRule): void {
        const spot = this.practiceSpots.map((p) => p.spot).find((sp) => sp.sceneId === venueId && sp.skillId === rule.skillId);
        if (spot) { this.onPracticeSpot(spot); return; }
        services().event.emit('SHOW_TOAST', { message: this.tOrZh('life.workshop.play_soon', '技能玩法尚未開放'), duration: 2 });
    }

    /** 讀回本季在店裡加的心情 */
    private restoreShopMood(): void {
        const bonus = services().session.lifeStreetDay(this.absSeason()).mood;
        for (const st of this.states) {
            const add = bonus[st.generalId];
            if (add) st.mood = clampMood((st.mood ?? 0) + add);
        }
    }

    /** 聽書：加說書說唱經驗（免費），每季次數有上限；次數和消費同存 lifeStreetDay（店名帶 listen 前綴） */
    private listenStory(a: Actor, venueId: string, rule: StorytellerRule): void {
        const season = this.absSeason();
        const soFar = services().session.lifeStreetDay(season).visits[a.id]?.[`listen:${venueId}`] ?? 0;
        if (soFar >= rule.perSeasonLimit) {
            services().event.emit('SHOW_TOAST', { message: this.tOrZh('life.storyteller.limit', '這季聽書的次數已滿'), duration: 2 });
            return;
        }
        // 先入帳；只有真的加到經驗才扣該季次數（失敗不扣）
        const tr = (k: string, zh: string): string => this.tOrZh(k, zh);
        const out = services().session.applyLifeSkillPractice(this.realIdOfActor(a.id), rule.skillId, { game: 'storytelling', outcome: 'success', bonusRatio: 1, exp: rule.exp }, 'storytelling');
        const hint = practiceExpHint(out, tr);
        const after = listenCountsAfter(soFar, hint);
        if (after !== soFar) services().session.recordLifeStreetVisit(season, a.id, `listen:${venueId}`, after);
        services().event.emit('SHOW_TOAST', { message: listenToast(out.gained, hint, tr), duration: 2.5 });
    }

    /** 進去講書：玩法入口留空，目前只給佔位提示 */
    private onStorytellerEnter(): void {
        services().event.emit('SHOW_TOAST', { message: this.tOrZh('life.storyteller.enter.soon', '講書玩法尚未開放'), duration: 2 });
    }

    /** 拖武將放進雜貨鋪：小選單二選一（花錢吃東西／進去做菜）；兩者都沒有的店退回原本的店面選單 */
    private openVenueChoice(a: Actor, venueId: string): void {
        const choices = this.venueChoiceButtons(a, venueId);
        if (choices.length === 0) { this.openShopEntry(venueId); return; }
        this.openInfoPanel(SHOP_PANEL, {
            title: this.t(`life.scene.${venueId}`),
            body: `${this.tr('life.shop.choice.body', '要做什麼？')}\n${this.tr('life.wallet.held_silver', '持有銀兩 {0}', String(this.groceryWalletPort().balance('silver')))}`,
            buttons: [...choices, { label: this.t('life.street_shop.close') }],
        });
    }

    /** 食物店烹飪小遊戲：在店裡的人（沒有就用替身武將）做菜；結束後依成績入帳 */
    private openCookingShop(venueId: string, cfg: CookingShopCfg): void {
        if (this.node.getChildByName('CookingShopPanel')) return;
        const present = this.actors.find((a) => a.arrived && a.sceneId === venueId);
        const generalId = present ? this.realIdOfActor(present.id) : (this.pickStandInGeneral()?.id ?? PROTAGONIST_PRACTICE_ID);
        const find = this.opts.visit ? { t: this.t, onTap: () => this.openFindFromCooking() } : undefined;
        this.pageClosers['CookingShopPanel'] = () => this.cookingPanel?.close();
        this.cookingPanel = LifeCookingShopPanel.open(this.node, this.w, this.h, cfg, (k, fb) => this.tOrZh(k, fb), (result) => {
            this.cookingPanel = null;
            if (!result) return;
            this.applyCookingReward(present?.id ?? null, generalId, cookingRewardOf(result, cfg));
        }, () => this.groceryWalletPort().balance('silver'), lifeHintStorage(), find);
    }

    /** 烹飪獎勵入帳：金幣走錢包、心情走該武將狀態（夾在 ±50）、烹飪經驗走 applyLifeSkillPractice */
    private applyCookingReward(actorId: string | null, generalId: string | undefined, reward: { gold: number; mood: number; exp: number }): void {
        if (reward.gold > 0) services().wallet.credit('silver', reward.gold);
        const st = actorId ? this.states.find((s) => s.generalId === actorId) : undefined;
        if (st && reward.mood !== 0) st.mood = clampMood((st.mood ?? 0) + reward.mood);
        if (generalId && reward.exp > 0) {
            services().session.applyLifeSkillPractice(generalId, 'cooking', { game: 'cooking', outcome: 'success', bonusRatio: 1, exp: reward.exp }, 'cooking_brew');
        }
        this.refreshWalletHud();
        services().event.emit('SHOW_TOAST', {
            message: this.tOrZh('life.cooking.reward_silver', '銀兩 +{0}，心情 +{1}，烹飪經驗 +{2}')
                .replace('{0}', String(reward.gold)).replace('{1}', String(reward.mood)).replace('{2}', String(reward.exp)),
            duration: 2.5,
        });
    }

    /** 茶館泡茶面板（feat/life-tea-panel-1212）。泡過幾次記在現有 lifeStreetDay，不加存檔欄位 */
    private openTeaPanel(): void {
        if (this.node.getChildByName('LifeTea')) return;
        const root = newUiNode('LifeTea', this.node);
        root.getComponent(UITransform)!.setContentSize(this.w, this.h);
        const guests = this.actors.filter((a) => a.arrived && a.sceneId === 'mkt_teahouse').map((a) => ({ id: this.realIdOfActor(a.id), name: this.nameOf(a.id) }));
        const session = services().session;
        const cfg = teaJson as unknown as TeaBrewConfig;
        const port = {
            season: () => this.absSeason(),
            lifeStreetDay: (season: number) => session.lifeStreetDay(season),
            recordLifeStreetVisit: (season: number, id: string, venue: string, count: number) => session.recordLifeStreetVisit(season, id, venue, count),
        };
        root.addComponent(LifeTeaPanel).open({
            t: this.t, onClose: () => { delete this.pageClosers['LifeTea']; },
            isFirstBrew: teaBrewIsFirst(port, cfg),
            guests,
            onBrewed: (guestIds) => {
                // 本季第一杯給在場武將好感（不分好壞），經 FriendshipService.add 走每季 20 上限；再記泡茶次數
                const outcome = teaSeasonFriendship(port, cfg, guestIds, (id, delta, reason) => FriendshipService.getInstance().add(id, delta, reason));
                recordTeaBrew(port, cfg, cfg.rewards.ok);
                if (outcome === 'granted' && session.hasSaveService) void session.save().catch((error) => console.warn('[LifeTea] save failed', error));
                return outcome;
            },
            onInvite: (guestId, rating) => this.inviteTea(guestId, rating),
        });
        this.pageClosers['LifeTea'] = () => { if (root.isValid) root.destroy(); delete this.pageClosers['LifeTea']; };
    }

    private async inviteTea(guestId: string, rating: TeaRating): Promise<string> {
        const cfg = (teaJson as unknown as { invite: TeaInviteConfig }).invite;
        const tag = cfg.tag as GiftTag;
        const i18n = services().i18n;
        const source = services().dialogue.giftReactionSource(() => i18n.currentLocale);
        await source.ensureTag(tag);
        const res = applyTeaInvite({
            levelOf: (id) => source.levelOf(id, tag),
            pickLine: (id, level) => source.pick(id, tag, level)?.text ?? null,
            addFriendship: (id, delta, reason) => { FriendshipService.getInstance().add(id, delta, reason); },
        }, guestId, rating, cfg);
        const session = services().session;
        if (res.delta && session.hasSaveService) await session.save().catch((error) => console.warn('[LifeTea] save failed', error));
        return res.line ?? this.tr('life.tea.invite.thanks', '他喝完茶，好感 +{0}', String(res.delta));
    }

    private openShopGame(venueId: string): void {
        if (this.node.getChildByName(SHOP_GAME_PANEL)) return;
        const def = shopGameOf(venueId);
        if (!def) return;
        const present = this.actors.find((a) => a.arrived && a.sceneId === venueId);
        const generalId = present ? this.realIdOfActor(present.id) : (this.pickStandInGeneral()?.id ?? PROTAGONIST_PRACTICE_ID);
        LifeShopGamePanel.open(this.node, this.t, venueId, () => undefined, (tier, playId) => this.settleShopGame(venueId, def, tier, generalId, playId));
    }

    /** 店面小玩法結算：熟練度走 applyLifeSkillPractice，銀兩與物品走 reward.claim；入帳後存檔 */
    private settleShopGame(venueId: string, def: ShopGameDef, tier: ShopTier, generalId: string | undefined, playId: string): Promise<ShopSettleResult> {
        const session = services().session;
        const api = services().api;
        const ports: ShopSettlePorts = {
            practice: async (gid, skillId, exp) => session.applyLifeSkillPractice(gid, skillId, {
                // 帳本只讀 exp（skillId 另外傳入），game 欄位僅為型別相容
                game: skillId as PracticeGameId, outcome: 'success', bonusRatio: 1, exp,
            }, 'street_stall'),
            claim: async (bundleId, grantKey, sourceRef) => {
                const r = await claimShopReward(api, bundleId, grantKey, sourceRef);
                if (r.ok) await session.save();
                return r;
            },
            lordDeed: () => session.recordLordDeed('trade'),
            quota: (gid) => session.consumeShopPlayQuota(gid),
            holdActionSaves: () => session.holdActionSaves(),
        };
        return settleShopPlay(ports, { sceneId: venueId, skill: def.skill ?? null, gain: def.gain }, tier, generalId, playId);
    }

    /** 切進指定場景（與地圖面板同一條切換路徑） */
    private enterScene(sceneId: string): void {
        if (this.venueClosedNow(sceneId)) { this.showClosedLine(); return; }
        this.closeTalk();
        const r = this.service.switchTo(sceneId, { slot: slotOfSeq(this.slotSeq) - 1 });
        if (r.ok && sceneId !== STREET_SCENE_ID) cancelLifeBubbleWaiters(); // 離開大街：等著的浮字丟掉
        if (r.ok) this.onSwitched(r);
        this.panel.refresh();
        if (r.ok && ENCOUNTER_SCENES.has(sceneId)) this.openEncounter(sceneId);
    }

    /** 缺譯時退回中文備援 */
    private tOrZh(key: string, zh: string): string {
        const s = this.t(key);
        return s === key ? zh : s;
    }

    /** 馬市名駒事件面板（?horseQa=1 強制觸發供截圖）；沒有事實就是無線索引導 */
    private openHorsePanel(): void {
        if (this.node.getChildByName(HORSE_PANEL)) return;
        const root = newUiNode(HORSE_PANEL, this.node);
        this.pageClosers[HORSE_PANEL] = () => { if (root.isValid) root.destroy(); };
        root.getComponent(UITransform)!.setContentSize(this.w, this.h);
        root.setPosition(-this.w / 2, -this.h / 2, 0); // 場景根節點原點在中心，面板自己以左下為原點
        let tier = 0;
        let owned = new Set<string>();
        try {
            for (const g of services().session.roster) tier = Math.max(tier, (g as { ridingTier?: number }).ridingTier ?? 0);
            owned = ownedFamousHorseIds(services().session.stable);
        } catch { tier = 0; }
        root.addComponent(LifeHorseEventPanel).open({
            t: this.t, onClose: () => undefined, riderTier: tier, facts: [], force: horseQaOn(), owned,
            onCaptured: (id) => {
                let hint: string | null = null;
                try {
                    const key = captureHorseHintKey(services().session.captureFamousHorseReason(id, parseFamousHorseData(horseJson)));
                    if (key) hint = this.tOrZh(key, LIFE_HORSE_CAPTURE_ZH[key] ?? key);
                } catch { /* 存檔失敗不擋面板 */ }
                if (hint) services().event.emit('SHOW_TOAST', { message: hint, duration: 2.5 });
            },
        });
    }

    /** 馬廄小面板：唯讀列出已收服的名駒（存檔欄位 stable） */
    private openStable(): void {
        if (this.node.getChildByName(STABLE_PANEL)) return;
        this.pageReopeners[STABLE_PANEL] = () => this.openStable();
        const root = newUiNode(STABLE_PANEL, this.node);
        root.getComponent(UITransform)!.setContentSize(this.w, this.h);
        root.setPosition(-this.w / 2, -this.h / 2, 0); // 場景根節點原點在中心，面板自己以左下為原點
        const stable = root.addComponent(LifeStablePanel);
        stable.open({ t: this.t, onClose: () => { if (root.isValid) root.destroy(); }, stable: services().session.stable });
        this.pageClosers[STABLE_PANEL] = () => stable.close();
    }

    /** 市集行情面板（只顯示）：買價與收購價用雜貨鋪同一個控制器與權威端函式算；彈窗走 kit */
    private openMarketBoard(): void {
        if (this.marketBoard) return;
        const t = (key: string, ...args: string[]): string => fillMarketBoardArgs(this.tr(key, MARKET_BOARD_ZH[key] ?? key), args);
        const controller = this.makeGroceryController();
        this.marketBoard = openLifeMarketBoard(this.node, {
            t,
            buyRows: () => controller.buyRows(),
            onClose: () => { this.marketBoard = null; delete this.pageClosers['LifeMarketBoard']; },
        });
        this.pageClosers['LifeMarketBoard'] = () => { this.marketBoard?.destroy(); this.marketBoard = null; };
    }

    /** 雜貨鋪與市集行情共用的買賣控制器（同一份設定與存檔掛鉤） */
    private makeGroceryController(): GroceryShopController {
        const svc = services();
        const port = this.groceryWalletPort();
        return new GroceryShopController({
            holdActionSaves: () => svc.session.holdActionSaves(),
            cfg: parseGroceryShopConfig(groceryShopJson),
            seasonCfg: parseSeasonalPriceConfig(seasonalPriceJson),
            wallet: port,
            season: () => grocerySeasonOf(svc.session.gameTime),
            getSave: () => svc.session.groceryMarket,
            setSave: (save) => svc.session.setGroceryMarket(save),
            // 入庫失敗（回 fail 或拋錯）時控制器會退回銀兩
            grantItem: async (itemId, count) => !isApiFail(await svc.api.cmd('item.grant', { itemId, qty: count, source: 'SHOP' })),
            removeWork: (uid) => svc.lifeWorks.removeWork(uid),
            works: () => svc.lifeWorks.allWorks().map((w) => ({ uid: w.uid, recipeId: w.recipeId, quality: w.quality, heirloom: w.heirloom })),
            festival: () => festivalToday(new Date()),
        });
    }

    /** 雜貨鋪收購面板：節點現建，行情與銀兩由面板讀權威端 */
    private openMarketSell(): void {
        if (this.node.getChildByName(MARKET_SELL_PANEL)) return;
        this.pageReopeners[MARKET_SELL_PANEL] = () => this.openMarketSell();
        const root = newUiNode(MARKET_SELL_PANEL, this.node);
        root.getComponent(UITransform)!.setContentSize(this.w, this.h);
        root.setPosition(-this.w / 2, -this.h / 2, 0); // 場景根節點原點在中心，面板自己以左下為原點
        const panel = root.addComponent(LifeMarketSellPanel);
        // 庫房沒成品時，空狀態的「去看生活技能」：面板先關閉，再開生活技能練習選項頁（PROG-2-11030 接線）
        panel.open({ t: this.t, onClose: () => { if (root.isValid) root.destroy(); }, onGoSkills: () => this.openSkillPractice() });
        this.pageClosers[MARKET_SELL_PANEL] = () => panel.close();
    }

    /** 生活技能入口（無指定玩法，停在選項頁）：練習人選與熱區相同，名冊第一位；名冊空則給「無人可練」引導 */
    private openSkillPractice(): void {
        if (this.node.getChildByName('LifeSkillPractice')) return;
        const generalId = this.pickStandInGeneral()?.id ?? PROTAGONIST_PRACTICE_ID;
        LifeSkillPracticePanel.open(this.node, this.t, () => undefined, { generalId, storage: lifeHintStorage() });
    }

    /** 市集掛單看板（唯讀）：節點現建，資料由面板重讀 market.list.query */
    private openListingBoard(): void {
        if (this.node.getChildByName(LISTING_BOARD_PANEL)) return;
        this.pageReopeners[LISTING_BOARD_PANEL] = () => this.openListingBoard();
        const root = openListingBoardNode(this.node, LISTING_BOARD_PANEL, this.t);
        this.pageClosers[LISTING_BOARD_PANEL] = () => root.getComponent(LifeListingBoardPanel)?.close();
    }

    /** 地點偶遇：在場武將的一次對話，結果（好感、銀兩）由面板回傳，這裡只顯示 */
    private openEncounter(sceneId: string): void {
        let root = this.node.getChildByName(ENCOUNTER_PANEL);
        if (!root) {
            const fresh = newUiNode(ENCOUNTER_PANEL, this.node);
            root = fresh;
            fresh.getComponent(UITransform)!.setContentSize(this.w, this.h);
            fresh.setPosition(-this.w / 2, -this.h / 2, 0);
            const panel = fresh.addComponent(LifeEncounterPanel);
            panel.build(fresh, {
                t: this.t,
                nameOf: (id) => services().session.roster.find((g) => g.id === id)?.name ?? id,
                // 選完即結算：好感進友誼服務、銀兩進家族帳本；銀兩不夠時面板提示未生效
                onOutcome: (outcome) => {
                    void services().session.settleLifeEncounter(outcome, this.encounterSilverPort())
                        .then((result) => panel.showSettle(result, this.encounterNotAppliedText()));
                },
                onClose: () => { if (fresh.isValid) fresh.active = false; },
            });
        }
        const panel = root.getComponent(LifeEncounterPanel);
        if (!panel) return;
        // 每次開啟都用權威端模型（讀檔後模型會被換掉）
        panel.useModel(services().session.lifeEncounterModel);
        panel.open(sceneId);
    }

    /** 偶遇銀兩收支走共通 API 的 wallet.* 命令（不直接碰家族帳本） */
    private encounterSilverPort(): EncounterSilverPort {
        const api = services().api;
        return {
            silverBalance: async () => {
                const r = await api.query<WalletBalanceResult>('wallet.balance', { currency: 'silver' });
                return isApiFail(r) ? 0 : (r.result.silver ?? 0);
            },
            payOutSilver: async (amount) => !isApiFail(await api.cmd('wallet.spend', { currency: 'silver', amount, reason: 'life-encounter' })),
            payInSilver: async (amount) => { await api.cmd('wallet.earn', { currency: 'silver', amount, reason: 'life-encounter' }); },
        };
    }

    /** 偶遇「未生效」提示：走 i18n（四語系已有鍵） */
    private encounterNotAppliedText(): string {
        const key = 'life.encounter.not_applied';
        const text = this.t(key);
        return text;
    }

    /** 街頭小事狀態接到 GameSession 存檔（PROG-2-12016），不再用 localStorage */
    private streetEventStore(): StreetEventStore {
        const session = services().session;
        return {
            load: () => session.streetEventState,
            save: (state) => { session.setStreetEventState(state); void session.save(); },
        };
    }

    /** 街頭小事結算：銀兩與好感走偶遇同一條路徑（銀兩不夠整件不生效），技能經驗走修習入帳 */
    private applyStreetEvent(o: StreetEventOutcome): Promise<StreetEventApplyResult> {
        const session = services().session;
        return applyStreetEventOutcome(o, {
            hasGeneral: (id) => session.roster.some((g) => g.id === id),
            settle: ({ generalId, friendship, silver }) => session.settleLifeEncounter({ sceneId: 'street', generalId, reply: '', effect: { friendship, silver } }, this.encounterSilverPort()),
            practice: (generalId, skillId, exp) => session.applyLifeSkillPractice(generalId, skillId, { game: skillId as PracticeGameId, outcome: 'success', bonusRatio: 1, exp }),
            save: async () => { await session.save(); },
        });
    }

    /** 置中小面板：標題、內文、可選狀態字、底部按鈕列；按任一鈕關閉，按鈕可帶動作；點外面不關 */
    private openInfoPanel(name: string, opt: {
        title: string; body: string; status?: string; buttons: { label: string; onTap?: () => void }[];
    }): void {
        const w = this.w;
        const h = this.h;
        const panel = newUiNode(name, this.node);
        this.pageClosers[name] = () => { if (panel.isValid) panel.destroy(); };
        const scrim = makeBox(panel, 'Scrim', new Color(0, 0, 0, 150));
        placeBox(scrim, -w / 2, -h / 2, w, h);
        scrim.on(Node.EventType.TOUCH_START, () => undefined);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        // 版面一次算好（純函式，tests 鎖住不重疊）：標題在上、內文在中、狀態字在按鈕列上方、按鈕列在最下，按鈕多時分列
        const L = infoPanelLayout(w, h, opt.buttons.length, !!opt.status);
        const cardW = L.cardW;
        const cardH = L.cardH;
        const card = makeBox(panel, 'Card', new Color(44, 30, 22, 245));
        placeBox(card, -cardW / 2, -cardH / 2, cardW, cardH);
        card.on(Node.EventType.TOUCH_END, () => undefined);
        // 文字節點的錨點在左下：直接 placeBox 定位與尺寸；不能再呼叫 fitLabel（它會把位置重設成 0,0，字就掉到卡片左下角壓住按鈕）
        const title = makeLabel(card, 'Title', 40, new Color(255, 214, 120, 255));
        placeBox(title.node, L.title.x, L.title.y, L.title.w, L.title.h);
        title.string = opt.title;
        const body = makeLabel(card, 'Body', 28, new Color(240, 236, 228, 255));
        body.enableWrapText = true; // 內文可能一兩句：先換行，放不下才縮字
        placeBox(body.node, L.body.x, L.body.y, L.body.w, L.body.h);
        body.string = opt.body;
        if (opt.status && L.status) {
            const status = makeLabel(card, 'Status', 30, new Color(200, 170, 120, 255));
            placeBox(status.node, L.status.x, L.status.y, L.status.w, L.status.h);
            status.string = opt.status;
        }
        opt.buttons.forEach((b, i) => {
            const r = L.buttons[i];
            const box = makeBox(card, 'Btn' + i, new Color(70, 110, 170, 235));
            placeBox(box, r.x, r.y, r.w, r.h);
            const lb = makeLabel(box, 'Text', 28, new Color(255, 255, 255, 255));
            fitLabel(lb, r.w, r.h, 6);
            lb.string = b.label;
            // 共用掛法（onTapButton）：TOUCH_START 空監聽 + TOUCH_END，避免真實點擊落到 Scrim 直接關面板
            onTapButton(box, () => {
                if (panel.isValid) panel.destroy();
                b.onTap?.();
            });
        });
    }

    /** 初見台詞（PROG-2-11305）：在場第一位尚未與主角初見的武將說一句，每人一生一次；取不到句子只記下不顯示 */
    private meetFirstTimeGeneral(): void {
        const session = services().session;
        const generalId = pickFirstMeetGeneral(session.firstMeetGeneralIds, this.actors.map((a) => this.realIdOfActor(a.id)));
        if (!generalId) return;
        void session.markGeneralFirstMet(generalId);
        void loadRecruitLine(services().dialogue.recruitLineSource(() => services().i18n.currentLocale), generalId, 'first_meet_protagonist')
            .then((pick) => {
                // 第一年略過後本人沒有別句：改用通用招呼
                const skipActive = isFirstYearLineSkipActive();
                const lookup = meetLookupFrom((k) => services().i18n.t(k));
                const text = firstYearOnlyMeetLineText(generalId, pick !== null, skipActive, lookup) ?? pick?.text ?? (skipActive ? services().i18n.t('story.first_year_meet.fallback') : '');
                if (text && this.isValid) services().event.emit('SHOW_TOAST', { message: text, duration: 3 });
            });
    }

    /** 生活層 id → 正式名冊 id（有名冊對照表優先） */
    private realIdOfActor(lifeId: string): string {
        return this.opts.roster?.realIdOf[lifeId] ?? realGeneralKeyOf(lifeId);
    }

    /** 未滿 18 歲的武將（花名冊查不到年齡當未成年） */
    private isMinorActor(a: Actor): boolean {
        const realId = this.realIdOfActor(a.id);
        return isMinorAge(services().session.roster.find((g) => g.id === realId)?.age);
    }

    /** 街上可見的未成年武將水平位置（與路人同一座標） */
    private minorStreetXs(): number[] {
        const out: number[] = [];
        this.actors.forEach((a) => {
            if (a.view.root.active && a.sceneId === STREET_SCENE_ID && this.isMinorActor(a)) out.push(a.walker.x);
        });
        return out;
    }

    /** 頭像來源：本人 → 孩子的父／母（只有孩子有血脈資料會借）→ null（畫面層用通用圖） */
    private headPickOf(lifeId: string): HeadPick {
        const realId = this.realIdOfActor(lifeId);
        let parents: { father: string | null; mother: string | null } | null = null;
        try { parents = BloodlineGraph.getInstance().getParents(realId); } catch { parents = null; }
        let female = this.candidateOf(lifeId)?.gender === 'f';
        try { female = female || isFemaleGender(BloodlineGraph.getInstance().getPerson(realId)?.gender); } catch { /* 血脈圖未就緒 */ }
        return pickHeadWithParents(realId, parents, (p) => resources.getInfoWithPath(p, Texture2D) !== null, female);
    }

    /** 劇情大頭照的 headId：自己有圖用自己；缺圖又借到父母的臉，就用同一位父母的 id */
    private storyHeadId(lifeId: string): string {
        return this.headPickOf(lifeId).sourceId ?? this.realIdOfActor(lifeId);
    }

    private refreshPracticeSpots(): void {
        this.layoutPracticeSpots(this.worldW, this.h); // 每家店的底圖對位不同，換店要重算
        // 直拿進出工作店不一定重排版面：底列（含打工鈕）在這裡排，打工鈕才不會停在畫面中央
        if (this.opts.visit && this.h > this.w) this.layoutPlayerButtons(this.w, this.h);
        this.refreshWorkButton();
        // 玩家的大街不擺練習方塊（出城逛逛 UX：練習在店內做）
        const hideOnStreet = !!this.opts.visit && this.practiceSceneId === STREET_SCENE_ID;
        for (const ps of this.practiceSpots) {
            ps.node.active = !hideOnStreet && ps.spot.sceneId === this.practiceSceneId;
            if (PRACTICE_SPOT_ABOVE_PLACEHOLDER && ps.node.active) ps.node.setSiblingIndex(this.node.children.length - 1);
        }
        this.signs?.setScene(this.longArt && this.practiceSceneId === STREET_SCENE_ID ? '' : this.practiceSceneId);
        this.longArt?.setVisible(this.practiceSceneId === STREET_SCENE_ID);
        this.refreshSignClosed();
        this.refreshStreetEncounter();
        this.showMoneyFor(this.practiceSceneId);
    }

    /** 大街奇遇只給玩家；第一次逛街還在找人時先不冒出來 */
    private refreshStreetEncounter(): void {
        const visit = this.opts.visit;
        if (!visit) return;
        this.streetEncounter ??= new LifeStreetEncounter({
            parent: this.node,
            size: () => ({ w: this.w, h: this.h }),
            tr: (key, fallback) => this.tr(key, fallback),
            t: this.t,
            storage: lifeHintStorage(),
        });
        const onStreet = this.practiceSceneId === STREET_SCENE_ID && visit.phase !== 'searching';
        this.streetEncounter.setOnStreet(onStreet, this.absSeason(), this.slotSeq, encounterTimeOfDay(slotOfSeq(this.slotSeq) - 1));
    }

    /** 回到某格的站位（換尺寸時） */
    private reseatActors(): void {
        const byScene: Record<string, Actor[]> = {};
        for (const a of this.actors) (byScene[a.sceneId] = byScene[a.sceneId] ?? []).push(a);
        const spots = this.streetSpots(this.actors.map((a) => ({ id: a.id, sceneId: a.sceneId, shown: !!a.figure })));
        for (const sid of Object.keys(byScene)) {
            const cell = cellOf(this.layout, sid);
            if (!cell) continue;
            const group = byScene[sid].slice().sort((x, y) => (x.id < y.id ? -1 : 1));
            group.forEach((a, gi) => {
                const p = spots[a.id] ?? standPoint(cell.yard, this.layout.headH, gi, group.length, a.id);
                a.yard = spots[a.id]?.yard ?? null;
                a.cellIndex = cell.index;
                a.walker = createWalker(p.x, p.y);
                a.arrived = true;
            });
        }
    }

    // ───────────────────────────── 每幀 ─────────────────────────────

    public update(dt: number): void {
        this.refreshFindButton();
        this.topBar?.raiseBack();
        this.mailAcc += dt;
        if (this.mailAcc >= 1) { this.mailAcc = 0; this.refreshMailEntry(); }
        this.syncStreetFigures();
        if (this.sceneLineLeft > 0) {
            this.sceneLineLeft -= dt;
            if (this.sceneLineLeft <= 0) this.hideSceneLine();
        }
        if (!this.built) return;
        dt = Math.min(dt, 0.1);
        this.tickClosedLeave(dt);
        if (!this.unshownChecked) this.flushUnshownWork();
        this.social?.tick(dt);
        const ui = this.node.getComponent(UITransform)!;
        const cs = ui.contentSize;
        if (cs.width > 0 && cs.height > 0 && (Math.abs(cs.width - this.w) > 0.5 || Math.abs(cs.height - this.h) > 0.5)) {
            this.w = cs.width;
            this.h = cs.height;
            this.streetActs.stopAll();
            this.closeSpotList?.();
            if (this.streetGift) this.closeStreetGift(); // 送禮列按舊尺寸排的，轉向直接收起（沒開就別動停步狀態）
            this.relayout();
            this.reseatActors();
            if (this.practiceSceneId) this.applySceneArt(this.practiceSceneId); // 直橫切換要換底圖
            this.refreshVenueFigures();
            this.refreshAvatarColumn();
            this.streetEncounter?.relayout();
            if (this.letters) { this.letters.close(); this.openLetters(); }
            this.panel.setSize(this.w, this.h);
            this.syncClockUi();
            this.slotSkip?.relayout();
            rotateStreetPages(this.node.children, this.pageClosers, this.pageReopeners);
            this.refreshFindButton();
        }

        // 自動換時段（規格：生活層每時段 90 秒）
        if (this.cfg.clock.autoAdvance) {
            const pt = this.pacer.tick(dt, this.slotSkipConfirmOpen() || this.lifeWeek.isOpen); // 看劇時不換時段
            if (pt.advance) this.advanceSlot(false, false);
            if (pt.market) this.tickMarket(); // 與舊版同序：先換段、再結算市集；不跳過時兩者同一幀滿
        }

        this.hud?.tick(dt);
        this.tickGrab(dt);
        this.tickFirstGuide(dt);
        this.stepActors(dt);
        this.story?.tickStory(dt);
        this.tickMini(dt);
        this.tickDuo100(dt);
        this.chatter.tick(dt);
        this.tickAmbientMini(dt);
        this.tickHeroHabit(dt);
        this.tickPasserbySkit(dt);
        this.tickShowEntry(dt);
        this.tickLifeWeek(dt);
        this.tickWorkSend(dt);
        this.stepStoryZoom(dt);
        if (this.crowdDirty) this.placePasserby();
        this.civilians?.tick(dt);
        this.residents?.tick(dt);
        this.passerbyTalk?.tick(dt);
        this.anim.update(dt);
        this.syncWalkFigures(dt);
        for (const a of this.actors) this.bigHeads.get(a.id)?.follow(this.bodyH(a), dt, cssUnit(this.w, this.h));
        this.tickStreetActs(dt);
        this.venueFigures?.tick(dt);
        this.keepSpotsOffFigures();
        this.venueCard?.tick(dt, !this.isShopInterior() || !!this.node.getChildByName('FigureStory')?.active);
        this.symbols.tick(dt);
        this.lighting.update(dt);
        this.refreshSwipeHint();
        this.updateOverlays(dt);
        this.syncStreetWeather();
        this.syncFestivalDecor();
        this.tickFestivalGame(dt);

        this.sortAcc += dt;
        if (this.sortAcc > 0.3) {
            this.sortAcc = 0;
            this.refreshTopBar();
            this.layoutSlotSkip();
            this.sortActors();
            // 大廳後掛的面板（開場信等）會被拉到最上層；生活層是全螢幕疊層，要一直留在最上面
            const parent = this.node.parent;
            if (parent && this.node.getSiblingIndex() !== parent.children.length - 1) this.node.setSiblingIndex(parent.children.length - 1);
        }
        this.statsAcc += dt;
        if (this.statsAcc > 0.4) {
            this.statsAcc = 0;
            const s = this.stats();
            this.statsLabel.string = this.t('life.proto.stats', String(s.headsAlive), String(s.symbolHeads), String(s.symbolSprites));
        }
    }

    private stepActors(dt: number): void {
        const L = this.layout;
        const cfg = this.cfg;
        const slot = slotOfSeq(this.slotSeq);
        let arrivedAny = false;
        setBubbleView(this.bubbleViewFn);
        void this.chatVoice.prepare();
        keepBubblesInView();
        this.placeStreetBadges();
        this.stepGestures(dt);
        this.stepPilotMoods(dt);
        this.tickRing();
        this.tickRingZoom(dt);
        if (this.sceneLineLeft > 0) {
            const free = !this.firstGuide?.visible;
            this.sceneLineLabel.node.active = free;
            this.sceneLineBg.active = free;
        }
        const motion = this.stepStreetMotion(dt);
        for (const a of this.actors) {
            if (a === this.grabbedActor) continue; // 被抓著時位置由手指決定
            const greet = this.greeting[a.id];
            if (greet && a !== this.workActing && a !== this.escortActor) { this.stepGreet(a, greet, dt); continue; }
            if (greet) delete this.greeting[a.id]; // 打工／帶路中不打招呼，直接結束
            if (a === this.workActing) {
                // 打工演出中：站定不走，動作由 LifeWorkActView 播
                this.symbols.system.move(a.symId, a.walker.x, a.walker.y + this.bodyH(a) + L.headH * 0.45, this.headIconH(a));
                continue;
            }
            if (a === this.escortActor) {
                // 帶路中：位置由首訪 HUD 控制，這裡只同步走路動作與符號位置
                const p = a.view.root.position;
                if (p.x !== a.walker.x) a.dir = p.x < a.walker.x ? -1 : 1;
                a.walker.x = p.x;
                a.walker.y = p.y;
                if (a.clip !== 'walk') { a.clip = 'walk'; this.anim.play(a.handle, 'walk'); }
                this.anim.setFacing(a.handle, a.dir);
                this.symbols.system.move(a.symId, p.x, p.y + this.bodyH(a) + L.headH * 0.45, this.headIconH(a));
                continue;
            }
            const hold = this.storyHold[a.id];
            if (hold) { this.stepStoryHold(a, hold, dt); continue; }
            if (this.streetActs.isActing(a.id)) {
                // 自演中：不走、不縮放、不換日常動作，位置由互動播放器控制
                if (a.clip !== 'idle') { a.clip = 'idle'; this.anim.play(a.handle, 'idle'); }
                this.symbols.system.move(a.symId, a.walker.x, a.walker.y + this.bodyH(a) + L.headH * 0.45, this.headIconH(a));
                continue;
            }
            if (this.inAmbientMini(a.id)) {
                // 天氣行為／日常片段中：站定，位置由小互動播放器控制
                this.symbols.system.move(a.symId, a.walker.x, a.walker.y + this.bodyH(a) + L.headH * 0.45, this.headIconH(a));
                continue;
            }
            const cell = L.cells[a.cellIndex];
            const stationary = isStationary(activityOf(cfg, a.sceneId, slot, true)) && a.arrived;
            const before = a.walker.phase;
            const directed = motion.directed[a.id] === true; // 目標由 LifeStreetMotion 派，不自己閒晃
            stepWalker(a.walker, dt, {
                speed: motion.speeds[a.id] ?? (a.arrived ? cfg.walk.speedPxPerSec : cfg.walk.transitSpeedPxPerSec),
                idleMinSec: cfg.walk.idleMinSec,
                idleMaxSec: cfg.walk.idleMaxSec,
                stationary: stationary || directed,
                yard: a.yard ?? cell.yard,
                headH: a.yard ? Math.min(L.headH, a.yard.h * 0.3) : L.headH,
                wanderPx: cell.cell.w * cfg.walk.wanderRel,
                seed: a.id,
            });
            if (!a.arrived && before === 'walk' && a.walker.phase === 'idle') {
                a.arrived = true;
                arrivedAny = true;
                this.setActivity(a, activityOf(cfg, a.sceneId, slot, this.adultActor(a.id)));
            }
            const wantClip = a.walker.phase === 'walk' ? (a.arrived ? 'walk' : 'run') : (this.gestures[a.id]?.clip ?? (stationary ? 'sit' : 'idle'));
            if (wantClip !== a.clip) {
                a.clip = wantClip;
                this.anim.play(a.handle, wantClip);
            }
            if (a.walker.dir !== a.dir) {
                a.dir = a.walker.dir;
                this.anim.setFacing(a.handle, a.dir);
            }
            let hop = 0;
            if (this.chatHop[a.id] > 0) {
                this.chatHop[a.id] -= dt;
                hop = Math.abs(Math.sin(this.chatHop[a.id] * 10)) * this.bodyH(a) * 0.12;
            }
            a.view.root.setPosition(a.walker.x, a.walker.y + hop, 0);
            a.view.setFullBodyHeight(this.bodyH(a)); // 走遠變小、走近變大
            this.symbols.system.move(a.symId, a.walker.x, a.walker.y + this.bodyH(a) + L.headH * 0.45, this.headIconH(a));
        }
        this.syncDailyActIcons();
        if (arrivedAny) this.refreshPairs();
        this.refreshWorkButton();
        for (const p of this.pairIds) {
            const mx = (p.a.walker.x + p.b.walker.x) / 2;
            const my = Math.max(p.a.walker.y + this.bodyH(p.a), p.b.walker.y + this.bodyH(p.b)) + L.headH * 1.4;
            this.symbols.system.move(p.id, mx, my, L.headH);
        }
    }

    /** 玩家的大街：派人走動、安排雙人聊天；回傳哪些人由它指揮、走近時的走速 */
    /** 畫面上看得到的範圍（街的座標，扣掉頂欄）；小劇場拉近時用拉近後的範圍 */
    private bubbleView(): { l: number; r: number; b: number; t: number; zoom: number; font: number; crowd: TalkRect[] } {
        const z = this.storyZoom;
        const camK = this.camK();
        const k = z ? this.storyK() : camK;
        const px = z ? this.storyCamX(z.x) : this.panX;
        const py = z ? this.camY - z.y * (k - camK) : this.camY;
        // 和劇情泡泡同一套字級（跟畫面大小走，不跟人物遠近）
        const font = Math.round(layoutFindButton(this.w, this.h).h * 0.36);
        const view = { l: (-this.w / 2 - px) / k, r: (this.w / 2 - px) / k, b: (-this.h / 2 - py) / k, t: (this.h * 0.36 - py) / k, zoom: k, font, crowd: this.streetFaces() };
        if (this.practiceSceneId !== STREET_SCENE_ID) return view;
        const rail = this.avatarColumn?.rects() ?? [];
        // 橫式名冊欄直排在左側：可視範圍左緣直接讓到欄右，泡泡跟著人移動也不會進欄
        if (this.w > this.h) for (const r of rail) view.l = Math.max(view.l, (r.x + r.w - px) / k);
        // 固定介面（角落鈕、底列、事件條、跳過鈕、名冊欄）泡泡都不蓋
        for (const r of this.ringKeepOut().concat(rail)) view.crowd.push(screenToWorldRect(r, px, py, k));
        // 陳伯餅攤的牌子、長街的店名牌（世界座標）也是街上固定物：泡泡不蓋它們
        const sign = this.pancake?.signRect();
        view.crowd.push(...streetFixedRects(sign ? screenToWorldRect(sign, px, py, k) : null, this.longArt?.plateRects() ?? []));
        return view;
    }

    /** 每幀：「有故事／有戲」泡泡掛在頭像右上角，避開別人的臉與固定介面 */
    private placeStreetBadges(): void {
        for (const badge of [this.lifeWeekBadge, this.showBadge]) {
            if (!badge?.isValid) continue;
            const a = this.actors.find((x) => x.view.root === badge.parent);
            const size = badge.getComponent(UITransform)?.contentSize;
            if (!a || !size) continue;
            const self = a.view.root.scale.x || 1;
            const f = this.ringFigure(a);
            const ax = a.walker.x;
            const ay = a.walker.y;
            const view = this.bubbleView();
            const w = size.width * self;
            const h = size.height * self;
            // 人在畫面外：照右上角放，不把泡泡夾進畫面
            const seen = Math.abs(ax * view.zoom + (this.storyZoom ? this.storyCamX(this.storyZoom.x) : this.panX)) <= this.w / 2;
            const at = placeCornerBadge(ax, ay + f.headY * self, f.headR * self, w, h,
                seen ? view : { l: -1e6, r: 1e6, b: -1e6, t: 1e6 },
                seen ? view.crowd.filter((c) => (c as { owner?: Node }).owner !== a.view.root) : []);
            badge.setPosition((at.x + w / 2 - ax) / self, (at.y + h / 2 - ay) / self, 0);
        }
    }

    /** 大街上所有的臉（武將、路人、街坊含名字牌、大黃犬）：泡泡不蓋；不在大街上是空的 */
    private streetFaces(): (TalkRect & { owner?: Node })[] {
        if (this.practiceSceneId !== STREET_SCENE_ID) return [];
        const out: (TalkRect & { owner?: Node })[] = [];
        for (const a of this.actors) {
            if (!a.view.root.active) continue;
            const f = this.ringFigure(a);
            out.push({ x: a.walker.x - f.headR, y: a.walker.y - f.headR * 0.5, w: f.headR * 2, h: f.headY + f.headR * 1.5, owner: a.view.root });
        }
        const civ = this.civilians;
        const rects: TalkRect[] = civ ? civ.shownIndexes().map((i) => civ.rectOf(i)) : [];
        rects.push(...(this.residents?.rects() ?? []));
        for (const r of rects) out.push({ x: r.x, y: r.y - r.h * 0.2, w: r.w, h: r.h * 1.2 });
        const dog = this.residents?.dogRect();
        if (dog) out.push(dog);
        return out;
    }

    private stepStreetMotion(dt: number): { directed: Record<string, boolean>; speeds: Record<string, number> } {
        const directed: Record<string, boolean> = Object.create(null);
        if (!this.streetBandOn || this.practiceSceneId !== STREET_SCENE_ID) {
            this.playHabit(cancelHabit(this.habits));
            this.dailyActs.clear();
            return { directed, speeds: Object.create(null) };
        }
        const chat = this.motion.chat;
        const people: MotionPerson[] = [];
        for (const a of this.actors) {
            if (!a.view.root.active || a.sceneId !== STREET_SCENE_ID || this.streetOverflow.has(a.id)) continue;
            const chatting = !!chat && (a.id === chat.aId || a.id === chat.bId);
            const held = !a.arrived || !!this.ring || a === this.grabbedActor || a === this.escortActor || a === this.workActing
                || this.ringHeld(a.id) || !!this.greeting[a.id] || !!this.storyHold[a.id] || this.inAmbientMini(a.id) || this.streetActs.isActing(a.id) || (!chatting && hasLifeBubble(a.view.root));
            if (a.arrived) directed[a.id] = true;
            const stopped = !!this.ring || this.ringHeld(a.id) || !!this.greeting[a.id] || !!this.storyHold[a.id] || a === this.workActing || this.inAmbientMini(a.id) || this.streetActs.isActing(a.id);
            people.push({ id: a.id, walker: a.walker, held, stopped });
        }
        const field = this.motionField();
        const z = this.storyZoom;
        if (z) {
            const reach = field.bodyW(z.y) * 2;
            field.keepOut = { x0: z.x - reach, x1: z.x + reach };
        } else if (this.mailRect && (!this.isStreetPortrait() || this.mailRect.y + this.mailRect.h > field.y0)) {
            // 信件鈕下面不站人；聊天與生活感也只挑它左邊
            const half = field.bodyW(field.y0) / 2;
            const mail = screenToWorldRect(this.mailRect, this.panX, this.camY, this.camK());
            field.keepOut = { x0: mail.x - half, x1: mail.x + mail.w + half };
            field.viewR = Math.min(field.viewR, mail.x);
        }
        // 沒拉近的演出也讓路人讓開
        const held = this.actors.filter((x) => !!this.storyHold[x.id]);
        if (!z && held.length === 2) {
            const reach = field.bodyW(this.storyHold[held[0].id].y) * 2;
            const mid = (this.storyHold[held[0].id].x + this.storyHold[held[1].id].x) / 2;
            field.keepOut = { x0: mid - reach, x1: mid + reach };
        }
        field.avoid = this.avoidPair(dt);
        const rnd = Math.random;
        const blocked = this.festivalGame.busy || !!this.streetGift || !!this.story?.isPerforming() || Object.keys(this.storyHold).length > 0;
        // 生活感：同一時間一位（聊天中的兩人不挑）；做事中的人其他走動邏輯當障礙物
        const talking = this.motion.chat;
        this.playHabit(tickHabit(this.habits, field, people.map((p) => (talking && (p.id === talking.aId || p.id === talking.bId) ? { ...p, held: true } : p)), dt, { blocked, rnd }));
        const habitId = this.habits.active?.id;
        for (let i = 0; i < people.length; i++) if (people[i].id === habitId) people[i] = { ...people[i], held: true };
        const step = tickChat(this.motion, field, people, dt, {
            blocked,
            walkSpeed: this.cfg.walk.speedPxPerSec,
            rnd,
            scoreOf: (x, y) => this.pickMiniFor(STREET_SCENE_ID, [x, y])?.score ?? 0,
            hold: !!this.mini?.street,
        });
        for (const e of step.events) this.playChat(e);
        planStrolls(this.motion, field, people, dt, rnd);
        this.stepDailyActs(dt, field, people, blocked || !!z || this.grab.phase !== 'idle' || !!this.grabbedActor);
        // 鏡頭內至少 4 人（聊天中的兩人不挪）
        this.viewSnapSec = Math.max(0, this.viewSnapSec - dt);
        if (!blocked && !z) {
            const chatNow = this.motion.chat;
            const movable = people.map((p) => (chatNow && (p.id === chatNow.aId || p.id === chatNow.bId) ? { ...p, held: true } : p));
            for (const m of fillViewTargets(field, movable, rnd)) {
                const p = people.find((x) => x.id === m.id)!;
                if (this.viewSnapSec > 0) { p.walker.x = m.x; p.walker.y = m.y; }
                setWalkTarget(p.walker, m.x, m.y);
                step.speeds[m.id] = this.cfg.walk.speedPxPerSec * 2;
            }
        }
        // 讓場子的路人快步走
        if (z) for (const p of people) if (!p.held && p.walker.phase === 'walk') step.speeds[p.id] = this.cfg.walk.speedPxPerSec * 2;
        return { directed, speeds: step.speeds };
    }

    private stepDailyActs(dt: number, field: MotionField, people: MotionPerson[], blocked: boolean): void {
        // 大街的全身人物不演吃、買、下棋；第二層改由大頭小事件呈現，全身版留給建築內
        if (!STREET_DAILY_ACTS) { this.dailyActs.clear(); return; }
        const greets = this.dailyActs.step(dt, {
            field, people, motion: this.motion, blocked, habitId: this.habits.active?.id,
            slot: slotOfSeq(this.slotSeq), rng: Math.random,
            affinity: (a, b) => services().session.pairAffinity(this.realIdOfActor(a), this.realIdOfActor(b)),
        });
        for (const g of greets) {
            const a = this.actors.find((x) => x.id === g.id);
            if (a) this.startGesture(a, 'nod', 'music', g.sec);
        }
    }

    /** 持物圖示：過期、被佔住、看不到的一律清掉 */
    private syncDailyActIcons(): void {
        for (const a of this.actors) {
            const show = a.view.root.active && a !== this.grabbedActor && a.id !== this.insideId
                && !this.greeting[a.id] && !this.storyHold[a.id];
            const bodyH = this.bodyH(a);
            this.dailyActIcons.sync(a.id, a.view.root, show ? this.dailyActs.iconOf(a.id) : null,
                bodyH * 0.3, bodyH * 0.4, Math.max(16, bodyH * 0.24));
            // 念頭小圖：有泡泡或手勢表情時讓開
            const act = show && !this.gestures[a.id] && !hasLifeBubble(a.view.root) ? this.dailyActs.actOf(a.id) : null;
            const r = Math.max(8, bodyH * 0.1);
            this.dailyActIcons.syncThought(a.id, a.view.root, act ? DAILY_ACT_THOUGHTS[act.act] : null, -bodyH * 0.3, bodyH + r, r);
        }
    }

    private playHabit(events: HabitEvent[]): void {
        for (const e of events) {
            const a = this.actors.find((x) => x.id === e.id);
            if (!a) continue;
            if (e.kind === 'enter') this.setInside(a, true);
            else if (e.kind === 'exit') { this.setInside(a, false); this.startGesture(a, null, 'coin', HABIT_BOUGHT_SEC); }
            else if (e.kind === 'browse') this.startGesture(a, 'nod', 'question', HABIT_BROWSE_SEC, true);
            else if (e.kind === 'rest') this.startGesture(a, 'sit', 'sleep', HABIT_REST_SEC, true);
            else {
                if (this.insideId === a.id) this.setInside(a, false);
                if (this.gestures[a.id]?.habit) this.endGesture(a.id);
            }
        }
    }

    private setInside(a: Actor, inside: boolean): void {
        this.insideId = inside ? a.id : null;
        if (!a.view.root.isValid) return;
        const op = a.view.root.getComponent(UIOpacity) ?? a.view.root.addComponent(UIOpacity);
        op.opacity = inside ? 0 : 255;
    }

    private startGesture(a: Actor, clip: string | null, emote: CityEmote, sec: number, habit = false): void {
        this.endGesture(a.id);
        // 借滿：收掉最早的一個表情再借
        if (this.gesturePool.liveCount >= GESTURE_POOL_MAX) {
            const oldest = Object.keys(this.gestures)[0];
            if (oldest) this.endGesture(oldest);
        }
        const node = this.gesturePool.acquire(a.view.root);
        // 重用的節點：透明度與畫的圖回到預設
        const fade = node.getComponent(UIOpacity);
        if (fade) fade.opacity = 255;
        node.getComponent(Graphics)?.clear();
        const r = Math.max(10, this.layout.headH * 0.35);
        node.setPosition(0, this.bodyH(a) + r * 1.2, 0);
        paintCityEmote(node.getComponent(Graphics) ?? node.addComponent(Graphics), emote, r);
        this.gestures[a.id] = { clip, left: sec, node, habit };
    }

    private endGesture(id: string): void {
        const g = this.gestures[id];
        if (!g) return;
        delete this.gestures[id];
        if (this.gesturePool.owns(g.node)) this.gesturePool.release(g.node);
        else if (g.node.isValid) g.node.destroy();
    }

    /** 離開大街：表情全收掉，節點銷毀 */
    private clearGestures(): void {
        Object.keys(this.gestures).forEach((id) => this.endGesture(id));
        this.gesturePool.clear();
    }

    private stepGestures(dt: number): void {
        for (const id of Object.keys(this.gestures)) {
            this.gestures[id].left -= dt;
            if (this.gestures[id].left <= 0) this.endGesture(id);
        }
    }

    /** 吵架未和好的兩人（lifeStory 判斷）；每秒重讀一次 */
    private avoidPair(dt: number): (a: string, b: string) => boolean {
        this.avoidAge -= dt;
        if (this.avoidAge <= 0) {
            this.avoidAge = 1;
            this.avoidCache = Object.create(null);
        }
        return (a, b) => {
            const key = a < b ? `${a}|${b}` : `${b}|${a}`;
            if (this.avoidCache[key] === undefined) {
                this.avoidCache[key] = shouldAvoidEachOther(services().session.lifeStory, this.realIdOfActor(a), this.realIdOfActor(b));
            }
            return this.avoidCache[key];
        };
    }

    /** 聊天演出：輪流說一句已翻譯的街頭閒聊、說話的人跳一下；道別時兩人一起跳一下 */
    private playChat(e: ChatEvent): void {
        const find = (id: string): Actor | undefined => this.actors.find((a) => a.id === id);
        if (e.kind === 'meet') {
            this.chatLine = Math.floor(Math.random() * ACTOR_CHAT_LINE_COUNT);
            void this.chatVoice.prepare();
            this.startStreetMini(e.aId, e.bId);
        } else if (e.kind === 'line') {
            if (this.mini?.street || this.mini?.duo) return;
            const a = find(e.speakerId);
            if (!a) return;
            const key = `life.street.chat.${(this.chatLine + e.turn) % ACTOR_CHAT_LINE_COUNT}`;
            const text = this.duoLine(e.speakerId, e.listenerId, e.turn) ?? this.t(key);
            const other = find(e.listenerId);
            if (other) removeLifeHeadBubble(other.id);
            this.chatHop[a.id] = 0.6;
            if (text && text !== key && !isLineBlockedFor(this.realIdOfActor(a.id), text)) {
                const emote = (['music', 'question', 'exclaim'] as const)[e.turn % 3];
                showLifeHeadBubble(a.view.root, a.id, text, this.bodyH(a) + 4, emote, () => this.peekStreetChat(e.speakerId, e.listenerId), LIFE_HEAD_BUBBLE_SEC, { maxLines: 2, maxWidthFrac: 0.45 });
            }
        } else if (e.kind === 'bye') {
            // 道別：不說台詞，兩人點點頭、冒個開心的符號
            for (const id of [e.aId, e.bId]) {
                removeLifeHeadBubble(id);
                const p = find(id);
                if (p) this.startGesture(p, 'nod', 'music', CHAT_BYE_SEC);
            }
        } else if (e.aborted) {
            if (this.mini?.street) this.stopMini();
            // 被劇情打斷：收掉閒聊泡泡；點人打招呼的泡泡留著
            for (const id of [e.aId, e.bId]) if (!this.greeting[id]) removeLifeHeadBubble(id);
        }
    }

    // ───────────────────────────── 小互動 ─────────────────────────────

    private pickMiniFor(place: string, ids: readonly string[]): MiniPick | null {
        const file = miniJson as unknown as MiniFile;
        return pickMini(
            itemsAt(file, place, slotOfSeq(this.slotSeq)),
            ids.map((id) => ({ id, personality: personalityFrom(this.rosterPersonalityOf(id)) })),
            (a, b) => relationKindOf(services().session.pairAffinity(this.realIdOfActor(a), this.realIdOfActor(b))),
            Math.random, this.miniRecent,
        );
    }

    private miniPanelHost(): MiniPanelHost {
        const find = layoutFindButton(this.w, this.h, this.findAvoid);
        return {
            parent: this.node, w: this.w, h: this.h,
            avoid: [...this.findAvoid, { x: find.x, y: find.y, w: find.w, h: find.h }],
            tr: (key, zh) => this.tr(key, zh),
        };
    }

    private streetStageActor(a: Actor): MiniStageActor {
        let moved = false;
        return {
            bubbleAt: () => (a.view.root.isValid
                ? { node: a.view.root, topY: this.bodyH(a) + 4, size: Math.max(28, Math.round(this.layout.headH * 0.8)) }
                : null),
            pose: (pose, facing) => {
                if (!a.view.root.isValid) return;
                const p = pose ?? REST_POSE;
                if (pose || moved) {
                    const bodyH = this.bodyH(a);
                    a.view.root.setPosition(a.walker.x + p.dx * bodyH * 0.4 * facing, a.walker.y + p.dy * bodyH, 0);
                    a.view.root.setScale(p.sx, p.sy, 1);
                }
                if (pose) {
                    moved = true;
                    this.anim.setFacing(a.handle, (p.away ? -facing : facing) as 1 | -1);
                    a.dir = a.walker.dir;
                } else if (moved) {
                    moved = false;
                    this.anim.setFacing(a.handle, a.walker.dir);
                }
            },
        };
    }

    private playMini(
        a: MiniStageActor, b: MiniStageActor, facingA: 1 | -1, pick: MiniPick, street: boolean, play: boolean,
    ): LifeMiniPlayer {
        this.stopMini();
        const player = new LifeMiniPlayer({
            a, b, facingA,
            beats: play ? miniBeats(pick.item, pick.relation) : [],
            reactions: pick.item.reactions,
            reduceMotion: loadReduceMotionPref(),
            panel: () => this.miniPanelHost(),
        });
        this.mini = { player, street, scene: this.practiceSceneId, slotSeq: this.slotSeq };
        if (this.venueFigures) this.venueFigures.quiet = !street;
        if (play) this.miniRecent = this.miniRecent.concat(pick.item.id).slice(-6);
        return player;
    }

    /** 兩人走到一起：這個時段有適合的小互動就演，沒有就照舊閒聊 */
    private startStreetMini(aId: string, bId: string): void {
        if (this.festivalGame.busy || this.mini?.duo || (this.mini?.ambient && !this.mini.ambient.habit)) return;
        const pick = this.pickMiniFor(STREET_SCENE_ID, [aId, bId]);
        const a = this.actors.find((x) => x.id === pick?.a);
        const b = this.actors.find((x) => x.id === pick?.b);
        if (!pick || !a || !b) return;
        this.playMini(this.streetStageActor(a), this.streetStageActor(b), a.walker.x <= b.walker.x ? 1 : -1, pick, true, true);
    }

    /** 點街上閒聊泡泡：直接出三選一 */
    private peekStreetChat(aId: string, bId: string): void {
        const pick = this.pickMiniFor(STREET_SCENE_ID, [aId, bId]);
        const a = this.actors.find((x) => x.id === pick?.a);
        const b = this.actors.find((x) => x.id === pick?.b);
        if (this.festivalGame.busy || this.mini?.duo) return;
        if (this.mini?.ambient || this.mini?.passerby) this.stopMini(); // 玩家點的優先
        if (!pick || !a || !b || this.mini) return;
        const player = this.playMini(this.streetStageActor(a), this.streetStageActor(b), a.walker.x <= b.walker.x ? 1 : -1, pick, true, false);
        if (!player.ask()) this.stopMini();
        else removeLifeHeadBubble(aId);
    }

    /** 店內：play＝演一場；否則是點台詞泡泡直接出三選一 */
    private startShopMini(speaker?: string): void {
        const layer = this.venueFigures;
        if (this.mini?.duo) return;
        if (this.mini?.ambient) this.stopMini();
        if (!layer || this.mini || !this.isShopInterior()) return;
        const shown = layer.shownIds();
        const pick = this.pickMiniFor(this.practiceSceneId, speaker ? [speaker, ...shown.filter((id) => id !== speaker).slice(0, 1)] : shown);
        const a = pick ? layer.stageActor(pick.a) : null;
        const b = pick ? layer.stageActor(pick.b) : null;
        if (!pick || !a || !b) return;
        const player = this.playMini(a, b, layer.facingOf(pick.a, pick.b), pick, false, !speaker);
        if (speaker && !player.ask()) this.stopMini();
    }

    /** 打工／練習後冒一句、同店兩人閒聊：畫面端（節奏在 core/life/LifeChatter） */
    private readonly chatter = new LifeChatter(this.chatterHost());
    private chatterQuiet = false;
    /** 兩人閒聊語系檔：店裡要聊時才載，離店釋放 */
    private pairTalk: { svc: PairDialogueService; locale: string } | null = null;
    private pairLastId: string | null = null;

    private chatterPairLines(): ChatterLine[] | null {
        const locale = services().i18n.currentLocale;
        if (this.pairTalk && this.pairTalk.locale !== locale) this.releasePairTalk();
        if (!this.pairTalk) {
            const raw = createResourcesLifeSkillLineLoader();
            const svc = new PairDialogueService({
                loader: { load: async (path) => unwrapPairFile(await raw.load(path)), release: (path) => raw.release(path) },
                locale: () => locale,
            });
            this.pairTalk = { svc, locale };
        }
        const svc = this.pairTalk.svc;
        // 載入中就離店：載完立刻放掉
        void svc.ensure().then(() => { if (this.pairTalk?.svc !== svc) svc.releaseAll(); });
        const people = (this.venueFigures?.shownIds() ?? []).map((id) => ({ actorId: id, realId: this.realIdOfActor(id) }));
        if (people.some((p) => gambleLineBarred(this.practiceSceneId, !isAdultId(p.realId)))) return null;
        const got = pickPairLines(people, svc, Math.random, this.pairLastId);
        if (got) this.pairLastId = got.lineId;
        return got?.lines ?? null;
    }

    private releasePairTalk(): void {
        this.pairTalk?.svc.releaseAll();
        this.pairTalk = null;
    }

    private chatterHost(): LifeChatterHost {
        const actorOf = (id: string): Actor | undefined => this.actors.find((x) => x.id === id);
        return {
            sceneId: () => this.practiceSceneId,
            clear: () => this.chatterClear(),
            speakerOf: (generalId) => this.actors.find((a) => a.arrived && a.sceneId === this.practiceSceneId && this.realIdOfActor(a.id) === generalId
                && (this.figureShown.has(a.id) || (this.actorLayer.active && a.view.root.active)))?.id ?? null,
            lineOf: (actorId, generalId) => {
                if (gambleLineBarred(this.practiceSceneId, !isAdultId(generalId))) return null;
                const text = sceneLineText({
                    sceneId: this.practiceSceneId,
                    personality: personalityFrom(this.rosterPersonalityOf(actorId)),
                    skillLevels: services().session.lifeSkills.levels(generalId),
                }, (k) => this.t(k), Math.random);
                return isLineBlockedFor(generalId, text) ? null : text;
            },
            say: (actorId, text, seconds, onTap) => {
                const a = actorOf(actorId);
                const inFigure = this.figureShown.has(actorId);
                const anchor = inFigure ? this.venueFigures?.speechAnchor(actorId) : a?.view.root;
                if (!anchor?.isValid || (!inFigure && !a)) return false;
                if (this.venueFigures) { this.venueFigures.hush(); this.venueFigures.quiet = true; this.chatterQuiet = true; }
                showLifeHeadBubble(anchor, 'life-chatter', text, inFigure || !a ? 4 : this.bodyH(a) + 4, undefined, onTap, seconds, this.chatterOpts());
                return true;
            },
            hush: () => {
                removeLifeHeadBubble('life-chatter');
                if (this.chatterQuiet && this.venueFigures && !this.mini) this.venueFigures.quiet = false;
                this.chatterQuiet = false;
            },
            pairReady: () => this.isShopInterior() && (this.venueFigures?.shownIds().length ?? 0) >= 2,
            pairLines: () => this.chatterPairLines(),
        };
    }

    /** 冒台詞前：除了演出共同條件，卡片、小互動、打工小遊戲、新手提示都要沒有 */
    private chatterClear(): boolean {
        return !this.mini && !this.venueCard?.cardShown && !this.workActing && this.grab.phase === 'idle' && !this.grabbedActor
            && !this.firstHint?.visible && !this.firstGuide?.visible && !this.node.getChildByName('WorkMiniGame') && this.stageFree();
    }

    /** 小互動 100：進場後最多出一次（另受每日限次）；條件不齊就每秒再試，直到離開 */
    private tickDuo100(dt: number): void {
        this.touchIdle += dt;
        if (this.duoScene !== this.practiceSceneId) {
            this.duoScene = this.practiceSceneId;
            this.duoIn = 1.5;
        }
        if (this.duoIn === null) return;
        this.duoIn -= dt;
        if (this.duoIn > 0) return;
        this.duoIn = 1;
        if (this.startDuo100()) this.duoIn = null;
    }

    private startDuo100(): boolean {
        const day = Math.floor(this.slotSeq / SLOTS_PER_DAY);
        if (!duo100QuotaAllows(duo100Quota, day, this.practiceSceneId)) return false;
        // 玩家在操作、有人在說話、卡片選單或其他窗開著：都不出
        if (this.touchIdle < DUO100_IDLE_SEC || this.panQuiet > 0 || this.sceneLineLeft > 0 || anyLifeBubbleShown() || !!this.venueFigures?.talking
            || this.chatter.queued || !this.chatterClear() || !this.ambientStageClear()) return false;
        const inShop = this.isShopInterior();
        const layer = this.venueFigures;
        const ids = inShop ? layer?.shownIds() ?? []
            : this.freeStreetActors(this.motionField())
                .filter((a) => !this.streetActBusy(a.id)).map((a) => a.id);
        if (ids.length < 2) return false;
        const session = services().session;
        const ages = generalsJson as unknown as GeneralConfig[];
        const people: Duo100Person[] = [];
        for (let i = 0; i < ids.length; i++) {
            const realId = this.realIdOfActor(ids[i]);
            const base = ages.find((g) => g.id === realId);
            const general = session.roster.find((g) => g.id === realId) ?? base;
            if (!general) continue;
            const at = whereaboutsOf(realId, session.occupancyHost.service.query(realId), session.gameTime.totalSeasonsElapsed, Date.now(), session.travel);
            people.push({ ...duo100PersonOf(general, base?.age ?? null, at.kind === 'academy'), id: ids[i] });
        }
        const records = FriendshipService.getInstance().exportPairs();
        const story = session.lifeStory.pairs;
        const pick = pickDuo100(
            (duo100Json as unknown as { items: Duo100Item[] }).items, this.practiceSceneId,
            periodOfSlot(miniJson as unknown as MiniFile, slotOfSeq(this.slotSeq)), this.absSeason(), people,
            (x, y) => {
                const a = this.realIdOfActor(x);
                const b = this.realIdOfActor(y);
                const key = a < b ? `${a}|${b}` : `${b}|${a}`;
                return duo100Facts(this.theaterBonds().bondOf(a, b), records[key] ?? null, (story[lifePairKey(a, b)]?.length ?? 0) > 0);
            },
        );
        if (!pick) return false;
        const actorA = this.actors.find((x) => x.id === pick.a);
        const actorB = this.actors.find((x) => x.id === pick.b);
        if (!actorA || !actorB) return false;
        // 腳本的 A 側是畫面左邊那位
        const aLeft = inShop ? layer!.facingOf(pick.a, pick.b) === 1 : actorA.walker.x <= actorB.walker.x;
        const left = aLeft ? actorA : actorB;
        const right = aLeft ? actorB : actorA;
        const script = duo100Script(aLeft ? pick.item.gestureA : pick.item.gestureB, aLeft ? pick.item.gestureB : pick.item.gestureA, this.duoActs);
        const a = inShop ? layer!.stageActor(left.id) : this.streetStageActor(left);
        const b = inShop ? layer!.stageActor(right.id) : this.streetStageActor(right);
        if (!script || !a || !b) return false;
        removeLifeHeadBubble(left.id);
        removeLifeHeadBubble(right.id);
        const player = new LifeDuo100Player({
            a, b, facingA: 1, script, item: pick.item, figureId: this.realIdOfActor(left.id),
            reduceMotion: loadReduceMotionPref(), panel: () => this.miniPanelHost(),
        });
        this.mini = { player, street: false, scene: this.practiceSceneId, slotSeq: this.slotSeq, duo: true, ambient: { pool: null, ids: [left.id, right.id], habit: true } };
        this.shopMiniIn = 0;
        if (inShop) layer!.quiet = true;
        duo100Quota = duo100QuotaUse(duo100Quota, day, this.practiceSceneId);
        return true;
    }

    private tickMini(dt: number): void {
        if (this.shopMiniIn > 0) {
            this.shopMiniIn -= dt;
            if (this.shopMiniIn <= 0) this.startShopMini();
        }
        const m = this.mini;
        if (!m) return;
        if (m.scene !== this.practiceSceneId || m.slotSeq !== this.slotSeq) { this.stopMini(); return; }
        // 路人片段讓位：畫面被佔住、拖曳長按中、路人被點來說話或收掉
        if (m.passerby && (!this.ambientStageClear() || this.grab.phase !== 'idle'
            || m.passerby.some((i) => !this.civilians?.isShown(i) || this.civilians.isTalking(i)))) { this.stopMini(); return; }
        m.player.tick(dt);
        if (!m.player.done) return;
        this.mini = null;
        if (this.venueFigures) this.venueFigures.quiet = false;
        this.afterMini(m);
        m.next?.();
        const chat = this.motion.chat;
        if (m.street && chat && chat.phase === 'talk') { chat.phase = 'bye'; chat.t = CHAT_BYE_SEC; }
    }

    private stopMini(): void {
        const m = this.mini;
        this.mini = null;
        m?.player.stop();
        if (this.venueFigures) this.venueFigures.quiet = false;
        if (m) this.afterMini(m);
    }

    private afterMini(m: NonNullable<LifeProtoScene['mini']>): void {
        for (const id of m.ambient?.ids ?? []) {
            const a = this.actors.find((x) => x.id === id);
            if (a) a.clip = ''; // 下一幀接回走路或站著的動作
        }
        for (const i of m.passerby ?? []) this.civilians?.setActing(i, false);
        m.onDone?.();
    }

    /** 大街上正在演天氣行為／日常片段而站定的人 */
    private inAmbientMini(id: string): boolean {
        if (this.festivalGame.holds(id)) return true;
        return !!this.mini?.ambient && this.practiceSceneId === STREET_SCENE_ID && this.mini.ambient.ids.indexOf(id) >= 0;
    }

    /** 打工演出：依結果播一則；沒有資料或人沒畫出來回 false */
    private playWorkMini(a: Actor, r: LifeWorkResult): boolean {
        const layer = this.venueFigures;
        const item = pickWorkMini((miniJson as unknown as MiniFile).work, r.venueId, r.grade);
        if (!layer || !item || this.practiceSceneId !== r.venueId) return false;
        const me = layer.stageActor(a.id);
        if (!me) return false;
        // 雙人情境：店裡有好友優先；只有自己就演單人那一側
        const friendly = (id: string): number => Number(relationKindOf(services().session.pairAffinity(this.realIdOfActor(a.id), this.realIdOfActor(id))) === 'friend');
        const mateId = item.actors === 2 ? layer.shownIds().filter((id) => id !== a.id).sort((x, y) => friendly(y) - friendly(x))[0] : undefined;
        const mate = mateId ? layer.stageActor(mateId) : null;
        this.stopMini();
        this.workActing = a;
        const player = new LifeMiniPlayer({
            a: me, b: mate ?? undefined, facingA: mateId ? layer.facingOf(a.id, mateId) : 1,
            beats: item.beats, reduceMotion: loadReduceMotionPref(), panel: () => null,
        });
        this.mini = {
            player, street: false, scene: this.practiceSceneId, slotSeq: this.slotSeq,
            onDone: () => { if (this.workActing === a) this.finishWork(a, r); },
        };
        layer.quiet = true;
        this.refreshFindButton();
        this.refreshWorkButton();
        return true;
    }

    /** 大街或店裡現在可以演天氣行為／日常片段嗎（拖曳、長按、彈窗、劇情中都不行） */
    private ambientStageClear(): boolean {
        return !this.chatter.busy && this.stageFree();
    }

    private stageFree(): boolean {
        return !this.festivalGame.busy && (this.isPlayerStreet() || this.isShopInterior()) && !this.anyOverlayOpen() && canWatchStory(this.slotSkipState())
            && !this.story?.isPerforming() && !this.storyZoom && !this.ring && Object.keys(this.storyHold).length === 0;
    }

    /** 大街上沒在忙、畫面裡看得到的人 */
    private freeStreetActors(field: MotionField): Actor[] {
        const chat = this.motion.chat;
        return this.actors.filter((a) => a.view.root.active && a.sceneId === STREET_SCENE_ID && a.arrived
            && !this.streetOverflow.has(a.id) && a.id !== this.insideId && a.id !== this.habits.active?.id && !this.streetActs.isActing(a.id)
            && a !== this.grabbedActor && a !== this.escortActor && a !== this.workActing
            && !this.greeting[a.id] && !this.gestures[a.id] && a.id !== chat?.aId && a.id !== chat?.bId
            && !hasLifeBubble(a.view.root) && a.walker.x >= field.viewL && a.walker.x <= field.viewR);
    }

    /** 習慣小動作：一次一人，照各自的 intervalSec 與略過狀況；零台詞、不給獎勵、不存檔 */
    private tickHeroHabit(dt: number): void {
        if (this.mini || this.panQuiet > 0 || this.shopMiniIn > 0 || !this.ambientStageClear()) return;
        this.habitWait -= dt;
        if (this.habitWait > 0) return;
        this.habitWait = 1;
        const inShop = this.isShopInterior();
        const scene = this.practiceSceneId;
        const field = inShop ? null : this.motionField();
        const free = field ? this.freeStreetActors(field) : [];
        const ids = inShop ? this.venueFigures?.shownIds() ?? [] : free.map((a) => a.id);
        const file = miniJson as unknown as MiniFile;
        for (const id of ids) {
            const a = this.actors.find((x) => x.id === id);
            if (!a || a === this.workActing) continue;
            // 旁邊的人（店裡＝同店任何人；大街＝兩個身寬內）
            const mate = field
                ? free.find((o) => o !== a && Math.abs(o.walker.x - a.walker.x) <= field.bodyW(a.walker.y) * 2)?.id
                : ids.find((o) => o !== id);
            const spots = new Set<string>([scene]);
            if (field) {
                const reach = field.bodyW(a.walker.y) * 1.5;
                if (field.doors.some((x) => Math.abs(x - a.walker.x) <= reach)) spots.add('door');
                for (const c of this.layout.cells) if (Math.abs(c.cell.x + c.cell.w / 2 - a.walker.x) <= reach) spots.add(c.sceneId);
            } else spots.add('door');
            const habit = dueHabit(habitsOf(file, this.habitPersonOf(a)), id, this.habitFactsOf(a, !!mate), spots, !!mate,
                this.weatherClock, this.habitDue, Math.random);
            if (!habit) continue;
            const stage = field ? this.streetStageActor(a) : this.venueFigures?.stageActor(id);
            if (!stage) continue;
            if (field) { a.clip = 'idle'; this.anim.play(a.handle, 'idle'); }
            const other = mate ? this.actors.find((x) => x.id === mate) : undefined;
            const facing: 1 | -1 = !mate ? (field ? a.dir : 1)
                : field && other ? (a.walker.x <= other.walker.x ? 1 : -1) : this.venueFigures!.facingOf(id, mate);
            const player = new LifeMiniPlayer({ a: stage, facingA: facing, beats: habit.beats, reduceMotion: loadReduceMotionPref(), panel: () => null });
            this.mini = { player, street: false, scene, slotSeq: this.slotSeq, ambient: { pool: null, ids: [id], habit: true } };
            if (inShop) this.venueFigures!.quiet = true;
            this.habitDue[`${id}|${habit.id}`] = this.weatherClock + habit.intervalSec;
            this.habitWait = MINI_HABIT_GAP_SEC;
            return;
        }
    }

    private habitPersonOf(a: Actor): Parameters<typeof habitsOf>[1] {
        const realId = this.realIdOfActor(a.id);
        const g = (generalsJson as unknown as { id: string; age?: number; gender?: string; role?: string; str?: number; int?: number; pol?: number }[])
            .find((x) => x.id === realId);
        let skills: Readonly<Record<string, number>> | undefined;
        try { skills = services().session.lifeSkills.levels(realId); } catch { /* 開發原型沒有存檔服務 */ }
        return {
            id: realId, personality: personalityFrom(this.rosterPersonalityOf(a.id)),
            age: g?.age, female: g?.gender === '女', role: g?.role, str: g?.str, int: g?.int, pol: g?.pol, skills,
        };
    }

    private habitFactsOf(a: Actor, hasMate: boolean): Set<HabitSkip> {
        const facts = this.routineFactsOf(a.id);
        const scene = this.practiceSceneId;
        const on = new Set<HabitSkip>();
        const add = (k: HabitSkip, hit: boolean | undefined): void => { if (hit) on.add(k); };
        const night = slotOfSeq(this.slotSeq) === 7;
        add('quarrel', facts.quarrel);
        add('sworn', facts.sworn);
        add('rain', facts.rain);
        add('thunder', this.streetWeatherFx.indexOf('lightning') >= 0);
        add('running', !this.isShopInterior() && a.clip === 'run');
        add('resting', a.clip === 'sit');
        add('night', night);
        add('sleeping', night && a.clip === 'sit');
        add('alone', !hasMate);
        add('bookshop', scene === 'mkt_bookshop');
        add('tavern', scene === 'mkt_tavern');
        add('home', scene.indexOf('home_') === 0);
        add('study', scene === 'gov_library');
        add('praying', scene.indexOf('temple') >= 0 || scene.indexOf('shrine') >= 0);
        try {
            const season = this.absSeason();
            add('mourning', services().session.lifeFileOf(this.realIdOfActor(a.id)).events.some((e) => e.season === season && e.type === 'kinDeath'));
        } catch { /* 開發原型沒有存檔服務 */ }
        return on;
    }

    /** 照冷卻偶爾演一次：大街＝天氣行為＋大街日常；店裡＝該店日常（在場沒人就不演） */
    private tickAmbientMini(dt: number): void {
        this.weatherClock += dt;
        if (this.panQuiet > 0) this.panQuiet -= dt;
        const scene = this.practiceSceneId;
        const inShop = this.isShopInterior();
        const pool = inShop ? null : weatherPoolOf(this.streetWeatherFx);
        const running = this.mini?.ambient;
        if (running) {
            // 天氣換了、畫面被佔住、演員被點或被帶走：立刻收掉
            const shown = inShop ? this.venueFigures?.shownIds() ?? [] : null;
            const taken = running.ids.some((id) => (shown ? shown.indexOf(id) < 0
                : !!this.greeting[id] || !this.actors.some((a) => a.id === id && a.view.root.active)));
            if ((!running.habit && running.pool !== pool) || taken || !this.ambientStageClear()) this.stopMini();
            return;
        }
        if (this.mini || this.panQuiet > 0 || !this.ambientStageClear()) return;
        const festival = inShop ? null : this.festivalNow();
        const items = timedItemsAt(miniJson as unknown as MiniFile, scene, pool).concat(festival ? FESTIVAL_ACTS[festival] : []);
        if (items.length === 0 || (inShop && this.shopMiniIn > 0)) return;
        this.weatherWait -= dt;
        if (this.weatherWait > 0) return;
        this.weatherWait = 1; // 這次挑不到人，一秒後再看
        const field = inShop ? null : this.motionField();
        const free = field ? this.freeStreetActors(field) : [];
        const of = (id: string): Actor => free.find((a) => a.id === id)!;
        const ids = inShop ? this.venueFigures?.shownIds() ?? [] : free.map((a) => a.id);
        const pick = pickTimedMini(
            items, ids.map((id) => ({ id, personality: personalityFrom(this.rosterPersonalityOf(id)) })),
            (x, y) => relationKindOf(services().session.pairAffinity(this.realIdOfActor(x), this.realIdOfActor(y))),
            (x, y) => !field || Math.abs(of(x).walker.x - of(y).walker.x) <= field.bodyW(of(x).walker.y) * 3,
            this.weatherClock, this.weatherLastAt, Math.random,
        );
        if (!pick) return;
        const who = pick.b ? [pick.a, pick.b] : [pick.a];
        let stage: (MiniStageActor | null)[];
        let facing: 1 | -1;
        if (!field) {
            const layer = this.venueFigures!;
            stage = who.map((id) => layer.stageActor(id));
            facing = pick.b ? layer.facingOf(pick.a, pick.b) : 1;
        } else {
            const people = who.map(of);
            for (const p of people) { p.clip = 'idle'; this.anim.play(p.handle, 'idle'); }
            stage = people.map((p) => this.streetStageActor(p));
            facing = people[1] ? (people[0].walker.x <= people[1].walker.x ? 1 : -1) : people[0].dir;
        }
        const [me, mate] = stage;
        if (!me || (pick.b && !mate)) return;
        const player = new LifeMiniPlayer({
            a: me, b: mate ?? undefined, facingA: facing,
            beats: pick.item.beats, reduceMotion: loadReduceMotionPref(), panel: () => null,
        });
        this.mini = { player, street: false, scene, slotSeq: this.slotSeq, ambient: { pool, ids: who } };
        if (inShop) this.venueFigures!.quiet = true;
        this.weatherLastAt[pick.item.id] = this.weatherClock;
        this.weatherWait = MINI_WEATHER_GAP_SEC;
    }

    /** 大街路人小片段：全街一次一段；零台詞、不給獎勵、不改好感、不存檔 */
    private tickPasserbySkit(dt: number): void {
        const people = this.civilians;
        if (!people || this.mini || this.panQuiet > 0 || !this.isPlayerStreet() || this.grab.phase !== 'idle' || !this.ambientStageClear()) return;
        this.passerbySkitWait -= dt;
        if (this.passerbySkitWait > 0) return;
        this.passerbySkitWait = 1; // 這次挑不到人，一秒後再看
        const file = miniJson as unknown as MiniFile;
        const items = passerbyItemsAt(file.passerby, this.streetWeatherFx, periodOfSlot(file, slotOfSeq(this.slotSeq)));
        // 只挑整個人（含頭上圖示與走位）都沒碰到武將、招牌、浮層按鈕的路人
        const avoid = this.passerbyAvoidRects();
        const left = (-this.w / 2 - this.panX) / this.camK();
        const viewW = this.w / this.camK();
        const minorXs = this.minorStreetXs();
        const free = people.shownIndexes().filter((i) => {
            const r = people.rectOf(i);
            const box = { x: r.x - r.w * 0.6, y: r.y, w: r.w * 2.2, h: r.h * 1.9 };
            // 醉漢、歌女不與未滿 18 歲的武將相鄰
            const adultOk = passerbyFreeFromMinor(passerbyOccupation(PASSERBY_TALK, i), r.x + r.w / 2, minorXs, r.w);
            return adultOk && !people.isBusy(i) && box.x >= left && box.x + box.w <= left + viewW && !avoid.some((a) => rectsOverlap(a, box));
        });
        const near = (a: number, b: number): boolean => {
            const p = people.rectOf(a);
            const gap = Math.abs(p.x - people.rectOf(b).x);
            return gap >= p.w * 0.8 && gap <= p.w * 4;
        };
        const pick = pickPasserbySkit(items, free, (i) => people.artOf(i), near, this.weatherClock, this.passerbySkitLastAt, Math.random);
        if (!pick) return;
        const [a, b] = pick.who;
        const me = people.stageActor(a);
        const mate = b === undefined ? null : people.stageActor(b);
        if (!me || (b !== undefined && !mate)) return;
        for (const i of pick.who) people.setActing(i, true);
        const player = new LifeMiniPlayer({
            a: me, b: mate ?? undefined, facingA: b === undefined || people.rectOf(a).x <= people.rectOf(b).x ? 1 : -1,
            beats: pick.item.beats, beatSec: (pick.item.sec - 0.8) / pick.item.beats.length,
            reduceMotion: loadReduceMotionPref(), panel: () => null,
        });
        // 片段裡有醉漢、歌女時，武將反應不配對未成年
        const adultOnly = pick.who.some((i) => passerbyZhOnly(passerbyOccupation(PASSERBY_TALK, i)));
        this.mini = {
            player, street: false, scene: this.practiceSceneId, slotSeq: this.slotSeq, passerby: pick.who,
            next: () => this.playPasserbyHero(pick.item, a, adultOnly),
        };
        this.passerbySkitLastAt[pick.item.id] = this.weatherClock;
        this.passerbySkitWait = MINI_PASSERBY_GAP_SEC;
    }

    /** 片段演完：旁邊有同個性的閒著武將就做一下反應 */
    private playPasserbyHero(item: MiniPasserbyItem, walker: number, adultOnly = false): void {
        const hero = item.hero;
        const people = this.civilians;
        if (!hero || !people || !this.ambientStageClear()) return;
        const file = miniJson as unknown as MiniFile;
        const field = this.motionField();
        const r = people.rectOf(walker);
        const x = r.x + r.w / 2;
        const who = this.freeStreetActors(field).find((o) => Math.abs(o.walker.x - x) <= field.bodyW(o.walker.y) * 3
            && !(adultOnly && this.isMinorActor(o))
            && traitOf(file, this.realIdOfActor(o.id), personalityFrom(this.rosterPersonalityOf(o.id))) === hero.trait);
        if (!who) return;
        who.clip = 'idle';
        this.anim.play(who.handle, 'idle');
        const ops = demureOps(this.habitPersonOf(who), file.habitLords, hero.ops);
        const player = new LifeMiniPlayer({
            a: this.streetStageActor(who), facingA: who.walker.x <= x ? 1 : -1,
            beats: [{ a: ops, b: [], ia: '', ib: '' }], reduceMotion: loadReduceMotionPref(), panel: () => null,
        });
        this.mini = { player, street: false, scene: this.practiceSceneId, slotSeq: this.slotSeq, ambient: { pool: null, ids: [who.id], habit: true } };
    }

    private streetActHost(): StreetActHost {
        const find = (id: string): Actor | undefined => this.actors.find((a) => a.id === id);
        return {
            layer: () => this.actorLayer,
            node: (id) => find(id)?.view.root ?? null,
            person: (id) => {
                const a = find(id);
                if (!a) return null;
                const field = this.motionField();
                return { id, x: a.walker.x, y: a.walker.y, bodyW: field.bodyW(a.walker.y), bodyH: this.bodyH(a), facing: a.dir };
            },
            setFacing: (id, facing) => {
                const a = find(id);
                if (!a) return;
                a.dir = facing;
                this.anim.setFacing(a.handle, facing);
                this.walkFigures.get(id)?.setFacing(facing);
            },
            release: (id, x, y, facing) => {
                const a = find(id);
                if (!a || a === this.grabbedActor) return;
                // 別處已派了走路目標就照走，只改起點
                if (a.walker.phase === 'walk') { a.walker.x = x; a.walker.y = y; return; }
                a.walker = createWalker(x, y);
                a.walker.dir = a.dir = facing;
                this.anim.setFacing(a.handle, facing);
                a.clip = '';
            },
            world: () => {
                const field = this.motionField();
                const mail = this.mailRect;
                const screen = [...this.cornerRects(), ...this.findAvoid, ...this.streetOverlayRects()];
                return {
                    viewL: field.viewL,
                    viewR: mail && !this.isStreetPortrait() ? Math.min(field.viewR, screenToWorldPoint(mail, this.panX, this.camY, this.camK()).x) : field.viewR,
                    viewTop: this.bubbleView().t,
                    avoid: [...screen.map((r) => screenToWorldRect(r, this.panX, this.camY, this.camK())), ...(this.longArt?.plateRects() ?? [])],
                    isBusy: (id) => this.streetActBusy(id),
                };
            },
        };
    }

    /** 點擊、拖拉、短劇、打工、聊天、走路中的人不自演 */
    private streetActBusy(id: string): boolean {
        const a = this.actors.find((x) => x.id === id);
        const chat = this.motion.chat;
        return !a || !a.view.root.active || !a.arrived || a.sceneId !== STREET_SCENE_ID || a.walker.phase === 'walk'
            || this.streetOverflow.has(id) || id === this.insideId || !!this.greeting[id] || !!this.storyHold[id] || this.inAmbientMini(id)
            || a === this.grabbedActor || (a === this.grabPending && this.grab.phase !== 'idle') || a === this.escortActor || a === this.workActing
            || this.workSend?.id === id || !!this.gestures[id] || this.habits.active?.id === id || chat?.aId === id || chat?.bId === id
            || hasLifeBubble(a.view.root);
    }

    private tickStreetActs(dt: number): void {
        const onStreet = this.isPlayerStreet() && this.practiceSceneId === STREET_SCENE_ID && !this.anyOverlayOpen()
            && !this.festivalGame.busy && !this.story?.isPerforming() && !this.storyZoom;
        if (!onStreet) { this.streetActs.stopAll(); return; }
        this.streetActs.update(dt);
        // 自演中的人跟著移動後的位置，點得到、圖示跟著走
        for (const a of this.actors) if (this.streetActs.isActing(a.id)) a.walker.x = a.view.root.position.x;
        this.streetActWait -= dt;
        if (this.streetActWait > 0 || !this.ambientStageClear()) return;
        const qa = actQaOf(typeof location === 'undefined' ? null : location.search);
        this.streetActWait = qa ? ACT_QA_GAP_SEC : ACT_GAP_MIN_SEC + Math.random() * (ACT_GAP_MAX_SEC - ACT_GAP_MIN_SEC);
        const field = this.motionField();
        const free = this.freeStreetActors(field).filter((a) => !this.streetActBusy(a.id))
            .map((a) => ({ id: a.id, x: a.walker.x, y: a.walker.y, bodyW: field.bodyW(a.walker.y) }));
        const pair = pickActPair(free, Math.random, !!qa);
        if (!pair) { this.streetActWait = ACT_QA_GAP_SEC; return; }
        const list = this.streetActs.list();
        const kind = relationKindOf(services().session.pairAffinity(this.realIdOfActor(pair[0]), this.realIdOfActor(pair[1])));
        const script = !qa ? pickActScript(list, kind, Math.random) : qa === '1' ? list[this.streetActQaTurn++ % list.length].id : qa;
        if (script) this.streetActs.play(script, pair[0], pair[1]);
    }

    private sortActors(): void {
        // 小劇場的主角永遠畫在最前；其次是頭上有泡泡的人（泡泡要蓋在別人的頭像與名字之上）
        const talks = (a: Actor): boolean => hasLifeBubble(a.view.root) || !!a.view.root.getChildByName?.('LifeSocialBubble')?.isValid;
        const lead = (a: Actor): number => (this.storyHold[a.id] ? 2 : talks(a) ? 1 : 0);
        const sorted = this.actors.slice().sort((x, y) => lead(x) - lead(y) || y.walker.y - x.walker.y);
        sorted.forEach((a, i) => { if (a.view.root.getSiblingIndex() !== i) a.view.root.setSiblingIndex(i); });
    }

    private updateOverlays(dt: number): void {
        if (this.highlightLeft > 0) {
            this.highlightLeft -= dt;
            const k = Math.max(0, this.highlightLeft / 1.6);
            const pulse = 0.5 + 0.5 * Math.sin(this.highlightLeft * 10);
            this.highlightBox.getComponent(UIOpacity)!.opacity = Math.round(150 * k * pulse);
            if (this.highlightLeft <= 0) this.highlightBox.active = false;
        }
        if (this.fadeLeft > 0) {
            this.fadeLeft -= dt;
            const k = Math.max(0, this.fadeLeft / this.fadeTotal);
            this.fadeOpacity.opacity = Math.round(200 * k);
            if (this.fadeLeft <= 0) this.fadeBox.active = false;
        }
    }

    // ───────────────────────────── 證據用統計 ─────────────────────────────

    public stats(): {
        headsAlive: number; headsWalking: number; symbolHeads: number; symbolSprites: number; symbolPoolCreated: number;
        headPoolCreated: number; pairs: number; rowNodes: number; shownRows: number; overlaysHeld: string[];
        season: string; slot: number; quarter: number; scenes: Record<string, number>; activities: Record<string, number>;
    } {
        let walking = 0;
        let symbolHeads = 0;
        let sprites = 0;
        const scenes: Record<string, number> = {};
        const activities: Record<string, number> = {};
        for (const a of this.actors) {
            if (a.walker.phase === 'walk') walking++;
            if (a.activity) {
                symbolHeads++;
                activities[a.activity] = (activities[a.activity] ?? 0) + 1;
            }
            sprites += this.symbols.system.spriteCountOf(a.symId);
            scenes[a.sceneId] = (scenes[a.sceneId] ?? 0) + 1;
        }
        for (const p of this.pairIds) sprites += this.symbols.system.spriteCountOf(p.id);
        return {
            headsAlive: this.anim.stats.alive,
            headsWalking: walking,
            symbolHeads,
            symbolSprites: sprites,
            symbolPoolCreated: this.symbols.system.pool.created,
            headPoolCreated: this.anim.getPoolInfo().created,
            pairs: this.pairIds.length,
            rowNodes: this.panel.rowNodeCount,
            shownRows: this.panel.shownRowCount,
            overlaysHeld: this.overlays.held(),
            season: seasonOfQuarter(this.viewQuarter()),
            slot: slotOfSeq(this.slotSeq),
            quarter: this.quarter,
            scenes,
            activities,
        };
    }

    /** 除錯／驗收用：直接設定時段（1～7）與季度 */
    public debugSet(slot: number, quarter: number): void {
        if (quarter !== this.quarter) {
            this.quarter = quarter;
            this.lighting.setQuarter(this.viewQuarter());
            this.applyGround();
        }
        this.slotSeq = slot - 1;
        this.pacer.resetAll(this.slotSeq);
        this.refreshTimeTint();
        this.recompute(true, false);
        this.refreshSignClosed();
    }

    /**
     * 依 sceneId 載入底圖。已載同一張就直接沿用；換場景時釋放上一張。
     * 缺圖或 sceneId 不合法時退回既有佔位背景，不報錯。
     * 底圖載入後：隱藏佔位色塊（天空、地面、院落、建物），並蓋掉全屏佔位板。
     */
    private applySceneArt(sceneId: string): void {
        const token = ++this.artToken;
        this.longArt?.setVisible(sceneId === STREET_SCENE_ID);
        this.syncStreetBleed();
        if (this.longArt && sceneId === STREET_SCENE_ID) { this.clearSceneArt(); this.setArtVisible(true); return; }
        const path = sceneId === STREET_SCENE_ID && this.isStreetPortrait() ? PORTRAIT_STREET_ART : sceneArtPath(sceneId);
        if (!path) { this.clearSceneArt(); return; }
        if (path === this.artPath) { this.setArtVisible(true); return; }
        resources.load(path, SpriteFrame, (err, frame) => {
            if (!this.isValid || token !== this.artToken) {
                // 沒被採用：只在沒人持有時才釋放（別的畫面，例如城市地圖，可能還拿著同一張）
                if (!err && frame) { frame.addRef(); frame.decRef(); }
                return;
            }
            if (err || !frame) { this.clearSceneArt(); return; }
            this.releaseSceneArt();
            this.artPath = path;
            frame.addRef(); // 自己借自己還；不再用 resources.release 強制銷毀，免得連城市地圖正在用的同一張一起放掉
            this.artFrame = frame;
            this.artSprite.spriteFrame = frame;
            this.setArtVisible(true);
        });
    }

    /** 直拿且長街看得到時，邊底圖用同一支 sendHallBleed 接到上下安全區；否則還原（收掉） */
    private syncStreetBleed(): void {
        const art = this.longArt?.art;
        const size = art?.getComponent(UITransform)?.contentSize;
        if (!this.isValid || !art || !size || !art.activeInHierarchy || peekOrientation() !== 'portrait') { this.releaseStreetBleed(); return; }
        const season = services().session.gameTime.currentSeason;
        const state = streetBleedState(view.getVisibleSize(), { width: size.width, height: size.height, y: art.position.y }, season);
        if (!state) { this.releaseStreetBleed(); return; }
        this.streetBleedOn = true;
        sendHallBleed(state);
    }

    /** 離開大街（或不再顯示長街）：只在自己送過時才收掉，不動別人的設定 */
    private releaseStreetBleed(): void {
        if (!this.streetBleedOn) return;
        this.streetBleedOn = false;
        sendHallBleed(null);
    }

    private clearSceneArt(): void {
        this.releaseSceneArt();
        this.setArtVisible(false);
    }

    private releaseSceneArt(): void {
        if (!this.artPath) return;
        this.artPath = '';
        this.artSprite.spriteFrame = null;
        this.artFrame?.decRef();
        this.artFrame = null;
    }

    /** 底圖顯示時關掉佔位色塊的繪製（節點保留，點擊區域不變）；底圖隱藏時還原。 */
    private setArtVisible(on: boolean): void {
        this.artNode.active = on;
        // 街上建築名稱是獨立的 Names 層（不屬於色塊），底圖顯示時一併隱藏，否則會蓋在別的場景上
        // 玩家從大廳進來時，原型的色塊房子與店名格永遠不露出、也不接點擊（沒有底圖只留天空與地面）
        const player = !!this.opts.visit;
        if (this.nameLayer) this.nameLayer.active = !on && !player;
        if (on && this.placeholder) this.placeholder.active = false;
        for (const n of [...this.yardBoxes, ...this.buildBoxes, ...this.roofBoxes]) if (n) n.active = !player;
        const blocks = [this.skyBox, this.groundBox, ...this.yardBoxes, ...this.buildBoxes, ...this.roofBoxes];
        for (const n of blocks) {
            const sp = n?.getComponent(Sprite);
            if (sp) sp.enabled = !on;
        }
    }

    /**
     * 離開大廳（場景銷毀）：每個清理步驟各自隔開，一步出錯只記 console.error（附步驟名）並繼續後面的步驟，
     * 不靜默吞掉，也不往外拋（否則後面的貼圖釋放、還池都不會做，且每幀重發）。
     * 節點已銷毀（isValid 為 false）的頭像不還池、不再碰節點；貼圖 decRef 每張只做一次。
     */
    public onDestroy(): void {
        this.closeSpotList?.();
        const step = (name: string, fn: () => void): void => {
            try { fn(); } catch (e) { console.error(`[LifeProtoScene.onDestroy] ${name} 失敗`, e); }
        };
        step('mountCards.off', () => { this.offMountCards?.(); this.offMountCards = null; });
        step('streetBleed', () => this.releaseStreetBleed());
        step('bubbleView.clear', () => setBubbleView(null));
        step('gesture.clear', () => this.clearGestures());
        step('findBtn.destroy', () => this.findBtn?.destroy());
        step('lifeWeek.close', () => this.lifeWeek.close());
        step('mindPanel.clear', () => { this.mindPanel = null; this.letters = null; this.mailBtn = null; this.mailUi = null; });
        step('workResult.hold', () => { if (this.unshownWork) holdUnshownWork(this.unshownWork); this.unshownWork = null; });
        step('workAct.cancel', () => this.cancelWork());
        step('workBtn.destroy', () => { if (this.workBtn && this.workBtn.isValid) this.workBtn.destroy(); this.workBtn = null; this.workLabel = null; });
        this.findBtn = null;
        step('story.dispose', () => this.story?.dispose());
        this.story = null;
        step('social.dispose', () => this.social?.dispose());
        this.social = null;
        step('slotSkip.destroy', () => { if (this.node.isValid) this.slotSkip?.destroy(); });
        this.slotSkip = null;
        step('closeTalk', () => this.closeTalk());
        step('streetEncounter.close', () => this.streetEncounter?.close());
        step('passerbyTalk.dispose', () => this.passerbyTalk?.dispose());
        this.passerbyTalk = null;
        step('residents.destroy', () => this.residents?.destroy());
        this.residents = null;
        step('releaseSceneArt', () => this.releaseSceneArt());
        step('festivalGame.stop', () => this.festivalGame.stop());
        step('festivalArt.release', () => this.festivalArt.release());
        step('mini.stop', () => this.stopMini());
        step('chatter.stop', () => this.chatter.stop());
        step('pairTalk.release', () => this.releasePairTalk());
        step('chatVoice.release', () => this.chatVoice.release());
        step('venueFigures.hide', () => this.venueFigures?.hide());
        step('venueCard.destroy', () => { this.venueCard?.destroy(); this.venueCard = null; });
        step('streetActs.stopAll', () => this.streetActs.stopAll());
        step('dailyActIcons.clear', () => this.dailyActIcons.clear());
        step('streetArt.dispose', () => this.streetArt().dispose());
        step('ring.close', () => this.closeRing());
        step('walkFigures.clear', () => this.clearWalkFigures());
        step('walkSheets.release', () => releaseWalkSheetTextures());
        step('bigHeads.destroy', () => { for (const a of this.actors) if (a.view.root.isValid) this.bigHeads.get(a.id)?.destroy(); this.bigHeads.clear(); });
        step('longArt.dispose', () => this.longArt?.dispose());
        this.longArt = null;
        step('avatarColumn.destroy', () => this.avatarColumn?.destroy());
        this.avatarColumn = null;
        for (const a of this.actors) step(`clearFaceFrames:${a.id}`, () => { if (a.view.root.isValid) a.view.clearFaceFrames(); });
        // 先清空清單與對照，再逐張 decRef：每張只放一次
        const texs = this.headTextures.splice(0, this.headTextures.length);
        this.actorTex.clear();
        for (const tex of texs) step('headTexture.decRef', () => tex.decRef());
        const g = globalThis as Record<string, unknown>;
        if (g['__lifeProto'] && (g['__lifeProto'] as { scene?: unknown }).scene === this) delete g['__lifeProto'];
        for (const a of this.actors) {
            const alive = a.view.root.isValid;
            step(`system.remove:${a.id}`, () => this.symbols?.system.remove(a.symId));
            step(`anim.unregister:${a.id}`, () => this.anim?.unregister(a.handle));
            if (alive) step(`root.removeFromParent:${a.id}`, () => a.view.root.removeFromParent());
            // 已銷毀的頭像不還池（節點不能再被重用）
            if (alive) step(`headPool.release:${a.id}`, () => this.headPool?.release(a.view));
        }
        this.actors.length = 0;
        step('overlays.releaseAll', () => this.overlays?.releaseAll());
        step('symbols.dispose', () => this.symbols?.dispose());
    }
}
