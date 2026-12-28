// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 學府修業；PROG-2-9189
/**
 * AcademyFlowController — 學府入學畫面與 36 回合修業主畫面（純邏輯，不依賴 cc）
 *
 * 入學：只開潁川書院；子嗣須年滿最低入學年齡（academy-enroll-rules.json，預設 15 歲及冠），
 * 消耗 1 張入學令（沿用舊入學令來源、不限季節），教官依祠堂等級給 3~4 格。
 * 修業：每個動作先在記憶體 commit（防 SL 管理器寫入未確認紀錄），再落盤；落盤失敗就把紀錄還原、動作不生效。
 * 修業無法放棄：離開畫面只是暫離，回來由 recover() 接續同一回合；存檔、任務推進與種子都走 AcademyApi
 * （save.write／task.advance／rng.issueSeed，PROG-2-9215），本檔不認識 GameSession。
 *
 * 預留給後續卡的呼叫點：
 *   - deps.mountInterruptHost（PROG-2-9190）：期中／弱冠／結業回合打斷點的獨立彈窗宿主（AcademyInterruptView，
 *     四種打斷共用一組節點）；選項鈕呼叫 selectInterruptOption、確認鈕呼叫 confirmInterrupt。沒掛宿主時
 *     修業畫面顯示占位框，按「以預設選項繼續」走第一個選項。
 *   - deps.onInheritDraw（PROG-2-9183）：期中／弱冠結算後，取結算前後快照呼叫 showAcademyInheritDraw。
 *   - deps.onGraduated（PROG-2-9191）：快照 graduated 時呼叫，由結業卡接手結算與清除學府紀錄。
 *
 * Unity 對照：像 Presenter，View 只照單顯示（AcademyFlowView 吐 FlowView），按鈕只轉呼叫這裡的方法。
 */
import { mentorReactionLineOf } from './AcademyMentorReaction';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { awaitsAcademy } from '../../core/systems/BattleRoster';
import { unnamedTacticName } from '../../core/systems/TacticFallbackName';
import type { AcademyBorrowLedger } from '../../core/systems/nurture/AcademyBorrowedSupport';
import { normalizeOwnSupportDeck, pruneOwnSupportDeck } from '../../core/systems/nurture/AcademyOwnSupportDeck';
import { AcademyAntiSLManager } from '../../core/systems/nurture/AcademyAntiSLManager';
import { buildAcademyOutingCandidates } from '../../core/systems/nurture/AcademyOutingCandidates';
import { academyTutorBonds, isTutorBondUnlocked } from '../../core/systems/nurture/AcademyOutingMenuViewModel';
import { resolveMentorResonanceGlow } from './AcademyMentorResonanceGlow';
import { legacyHintTacticIds } from '../../core/systems/nurture/AcademyLegacyHint';
import type { MentorCard } from '../../core/models/MentorCard';
import { domesticMainText, type DomesticLookup } from './DomesticText';
import { BLOCK_REASON_TEXT } from './NurtureFlowController';
import type { NurtureBlockReason } from '../../core/services/NurtureService';
import { playerErrorText } from './PlayerErrorText';
import { ACADEMY_EVENT_POPUP_ENABLED } from './AcademyPopupWire';
import { AcademyRecordCache, completedTurnsOf, type AcademyApi } from './AcademyApi';
import { HIDDEN_EVENT_CONFIG } from '../../core/systems/nurture/AcademyHiddenEvent';
import { applyLastGraduateToSnapshot } from '../../core/systems/nurture/AcademyCohortCarryover';
import { SECRET_ROUTE_CONFIG } from '../../core/systems/nurture/AcademySecretRoutes';
import { tr } from '../world/anim/WorldMapI18n';
import { applyOriginTalent } from '../../core/systems/nurture/AcademyOriginTalent';
import { applyTrialEnrollBonus, type TrialEnrollBonus, type TrialEnrollHooks } from '../../core/systems/TenYearTrialEnrollBonus';
import { canAddToDeck, deckBlockedReason } from '../../core/systems/nurture/AcademyInstructorDeck';
import { academyEnrollRules, checkEnrollAge, enrollBlockReason, shouldRecommendAncestor } from '../../core/systems/nurture/AcademyEnrollRules';
import {
    ACADEMY_ENERGY_MAX,
    ACADEMY_STAT_KEYS,
    ACADEMY_TOTAL_TURNS,
    ACADEMY_TRAIT_SLOTS,
    academyTraitSwapOptionId,
    AcademyControlMode,
    AcademyId,
    type AcademyActionPayload,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../../core/systems/nurture/AcademyTypes';
import { academyTraitDisplayName, chronicleLineText } from './AcademyChronicleText';
import { ACADEMY_CHRONICLE_TAG_MOOD_TURN } from '../../core/systems/nurture/AcademyMoodEvents';
import { ACADEMY_MOOD_STAGES, moodTurnEventZhTw } from '../../core/systems/nurture/AcademyMood';
import { AcademyActionError, createAcademySnapshot, isAcademyMidtermMissed, startAcademySummerCamp, type AcademyAdmission } from '../../core/systems/nurture/AcademyTrainingEngine';
import {
    assignSingleMentorSeat,
    assignYingchuanMentors,
    YINGCHUAN_GIMMICK,
    YINGCHUAN_MENTOR_CATALOG,
    yingchuanStateOf,
    type YingchuanMentorDef,
    type YingchuanSeatHireDeps,
} from '../../core/systems/nurture/YingchuanAcademy';
import { applyClanPrestigeToAcademy } from '../../core/systems/MvpLoopController';
import { computeAncestralStars, type AncestorRecord } from '../../core/systems/nurture/AcademyInheritAndMarks';
import { attachAncestralStars, attachLegacySupport, extractLegendaryMentor, legendaryMentorToYingchuan, topTwoLegacyStats, type ILegendaryMentorCard } from '../../core/systems/GenerationalLegacy';
import { hintCandidatesFromCards } from '../../core/systems/nurture/AcademyHintSource';
import {
    ACADEMY_GUIDE_STEPS,
    markAcademyGuideStepSeen,
    pickAcademyGuideStep,
    readAcademyGuideProgress,
    skipAcademyGuide,
    createAcademyGuideProgress,
    type AcademyGuideStep,
} from '../../core/systems/nurture/AcademyGuideSteps';
import { ACADEMY_ONBOARDING_CONFIG, createNewOnboardingDone, markOnboardingStepDone, isOnboardingHintExpired, pickOnboardingHint, skipOnboarding, type AcademyOnboardingHint } from '../../core/systems/nurture/AcademyOnboardingGuide';
import { eatCanteenDish } from '../../core/systems/nurture/AcademyCanteenWire';
import { amiRecapOf, hasAmiArrived } from '../../core/systems/nurture/AcademyAmiRecap';
import { termThemeName, termThemeOpening } from '../../core/systems/nurture/AcademyTermTheme';
import { trainBreakthroughStatLines } from '../../core/systems/nurture/AcademyTrainBreakthrough';
import { rivalResultOf, type AcademyRivalResult } from '../../core/systems/nurture/AcademyRival';
import { isCourseBiasAvailable } from '../../core/systems/nurture/AcademyHouseLearning';
import { readSnapshotKnowledgeLedger } from '../../core/systems/nurture/AcademyKnowledgeLedger';
import { createKnowledgeShopState, upgradeHall, type KnowledgeShopPendingReplace } from '../../core/systems/nurture/AcademyKnowledgeShop';
import { academySettlePointsFields } from '../../core/systems/nurture/AcademyPointsViewModel';
import { academyMentorRarityOf } from '../../core/systems/nurture/AcademyCourseStation';
import { ancestorIdsOf, ancestorMentorsFirst, guestScholarMentorCard, isAncestorMentor, isGuestMentorCard, type LineageGeneral } from '../../core/systems/LineageMilestones';
import { attachAcademyLineageBurst, buildAcademyLineageBurst, type AcademyBurstSourceLike, type AcademyLineageBurstInput } from '../../core/systems/LineageAcademyBridge';
import { cycleMentorDeckSlot, mentorDeckCards, preferredMentorDeck, sanitizeMentorDeck, type MentorDeck } from '../../core/systems/MentorDeck';
import { findDeckDuplicatePersons } from '../../core/systems/nurture/AcademyInstructorDeck';
import {
    academyNameOf,
    academyTacticNameText,
    academyTextOf,
    debatePickCount,
    enrollView,
    nextControlMode,
    nextCourseBias,
    sessionView,
    type AcademyFlowTextLookup,
    type AcademyFlowViewState,
    type AcademySessionMode,
    academyShopViewModel,
    academySummerSelectModel,
    type AcademySettleSummary,
    type EnrollViewModel,
    type PrepUpcomingStudent, restEnergyOnly,
    guideTextOf,
} from './AcademyFlowView';

import { fastForwardAcademy, type AcademyFastForwardResult } from './AcademyQaFastForward';
import { getAcademyCourseCards, getAcademyLastTrainFx, type IAcademyTrainFx } from '../../core/systems/nurture/AcademyCoursePlacement';
import { stageModel } from './AcademyStageView';
import { academySessionExtraOf } from './AcademySessionExtra';
import { academyMobileDataOf, mentorArtIdOf } from './AcademyMobileData';
import type { AcademyRivalPageInput } from '../coreux/AcademyRivalLayout';
import { academyFestivalCast, type AcademyFestivalPageInput } from '../coreux/AcademyFestivalLayout';
import { academyFestivalAffinityGains, academyFestivalOwed, academyFestivalResultOf, claimAcademyFestivalReward } from '../../core/systems/nurture/AcademyFestivalClaim';
import { festivalRewardOfRank } from '../../core/systems/nurture/AcademyFestivalContest';
import { autumnFestivalEndTurn } from '../../core/systems/nurture/AcademyAutumnFestival';
import { academyCourseRoster } from '../../core/systems/nurture/AcademyCourseStation';
import type { AcademySessionExtra, SessionOutingResult } from '../coreux/AcademySessionPageModel';
import type { AcademyResonanceInput } from '../coreux/AcademyResonanceReward';
import { ACADEMY_INTERRUPT_OPTION_SLOTS, academyInterruptView, isChoiceInterrupt } from './AcademyInterruptView';
import { ACADEMY_EVENT_BUTTONS, ACADEMY_EVENT_HELP_BUTTON_ID } from './AcademyEventView';
import { academyOutingResultSessionView } from '../coreux/AcademyOutingResultLayout';
import type { AcademyEventPageAction, AcademyEventPageView } from '../coreux/AcademyEventPageLayout';
import { academyEventPageViewOf } from './AcademyEventPageModel';
import { studentHeadOf, studentHeroOf, studentShadowOf } from '../coreux/AcademyMobileArt';
import { academyOutingResultNeedsPopup, academyOutingMoodToastKey, type AcademyOutingResultModel } from '../../core/systems/nurture/AcademyOutingResultModel';
import { academyOutingResultPopupOf, ACADEMY_POPUP_DEFAULT_FLAGS, academyEventPickOption, academyEventPopupView, academyMidtermPopupView, academyPopupKind, type AcademyPopupKind } from './AcademyPopupWire';
import { ACADEMY_GROWTH_RULES, clampMood } from '../../core/systems/nurture/AcademyGrowthRules';
import { isMoodLowTier } from '../../core/systems/nurture/AcademyMoodNotice';
import { academyCalendarOf } from '../../core/systems/nurture/AcademyCalendar';
import type { SupportBondMentor } from '../../core/systems/nurture/AcademySupportBondChain';
import { applyAcademyStep, type AcademyStepOutput } from '../../core/systems/nurture/AcademyStepRule';
import { academyPendingCardView, academyWouldOverwritePendingCard } from './AcademyPendingCardGuard';
import { SUPPORT_MENTOR_UID_PREFIX } from '../../core/systems/SupportCardMentorBridge';
import { selectAcademyLine, type AcademyLineEvent } from '../../core/dialogue/AcademyLineSelector';
import type { AcademyLineBank, AcademyLineLocale } from '../../core/dialogue/AcademyLineBank';
import { pickAcademySummerEvent, type AcademySummerEventPick } from '../../core/systems/nurture/AcademySummerEventPicker';
import { buildAcademySummerEventPopupModel, academySummerEventPopupView, confirmAcademySummerEventPopup } from './AcademySummerEventPopupView';
import { applyAcademySummerEvent } from './AcademyFlowWiring';
import type { AcademyReplacementFlowState } from '../../core/systems/nurture/AcademyReplacementFlow';
import { applyNoticeButton, buildAcademyReplacementNoticeView, isAcademyReplacementNoticeOpen, type NoticeButton } from './AcademyReplacementNoticeModel';
import {
    academyReplacementBadgeOf,
    commitAcademyReplacementDeferrals,
    isGeneralInRosterForVacancy,
    readAcademyReplacementNoticeEnabledIn,
    runAcademyReplacementRound,
    type AcademyReplacementNoticeDeps,
} from './AcademyReplacementRound';
import { buildAcademyReplacementCandidates, type ReplacementGeneralFact } from '../../core/systems/nurture/AcademyReplacementCandidateSource';
import type { ReplacementCandidateInput } from '../../core/systems/nurture/AcademyReplacementTeacher';
import { summerCampStartTurn, type AcademySummerCampPolicy } from '../../core/systems/nurture/AcademySummerCamp';
import { ACADEMY_SUMMER_CAMP_SELECT_SLOTS, pickAcademySummerCampSelectItem } from './AcademySummerCampSelectView';
import { dispatchKnowledgeShopTap, type KnowledgeShopBuyPayload, type KnowledgeShopTab } from './AcademyKnowledgeShopView';
import { readGoddessPrayerResults, type AcademyGoddessPrayerResult } from '../../core/systems/nurture/AcademyGoddessPrayer';
import { buildAcademyGoddessPrayerView, type AcademyGoddessPrayerView } from '../../core/systems/nurture/AcademyGoddessPrayerView';
import { buildPrayerFxPlan, resultForFx, type PrayerFxPlan } from './AcademyGoddessPrayerFxAdapter';
import {
    ACADEMY_OUTING_MENU_ITEM_IDS,
    ACADEMY_OUTING_MENU_SLOTS,
    buildAcademyOutingMenuModel,
    pickAcademyOutingMenuItem,
    type AcademyOutingMenuPickId,
} from './AcademyOutingMenuView';

import { shouldShowProgressReview } from '../../core/systems/nurture/AcademyProgressReview';
import { academyProgressReviewView, buildAcademyProgressReviewViewModel, pressAcademyProgressReviewConfirm } from './AcademyProgressReviewView';
import {
    academySupportFormationView,
    applyAcademySupportBorrowClear,
    applyAcademySupportBorrowPick,
    applyAcademySupportOwnPick,
    applyAcademySupportSlotClear,
    buildAcademySupportFormationModel,
    pickAcademySupportConfirm,
    academySupportBlockNotice,
    seedAcademySupportOwn,
    ACADEMY_SUPPORT_BORROW_ROWS,
    ACADEMY_SUPPORT_OWN_ROWS,
    ACADEMY_SUPPORT_OWN_SLOTS,
    type AcademySupportFormationInput,
    type AcademySupportOwnCandidate,
    type AcademySupportFormationState,
} from './AcademySupportFormationView';
import type { FormationMentorInfo, FormationPageData } from '../coreux/AcademyFormationMobileLayout';
import type { AcademyEnrollPageData } from '../coreux/AcademyEnrollMobileLayout';
import { ACADEMY_TACTIC_REPLACE_MAX_ROWS, academyTacticReplaceView, createAcademyTacticReplaceController, type AcademyTacticReplaceController, type AcademyTacticReplaceViewState } from './AcademyTacticReplaceView';
import { resolveOpportunityReplace } from '../../core/systems/nurture/AcademyOpportunityTrigger';
import { rollKidQuoteTrigger, type AcademyKidQuoteTriggerConfig, type KidQuoteCandidate, type KidQuoteEvent } from '../../core/systems/nurture/AcademyKidQuoteTrigger';
import type { CollectionDefV1, CollectionStateV1 } from '../../shared/collection/CollectionRules';
import type { WhimsyUnlockWrite } from '../../shared/collection/AcademyWhimsyCollection';
import type { GeneralPersonalityType } from '../../core/models/GeneralUnit';
import { isLineBlockedFor } from '../../core/systems/AdultGate';

const K = 'ui.academy.flow.';
/** 換法視窗的戰法名稱鍵前綴：套用時由 tacticName 依戰法 id 轉成顯示名（換法元件的名稱走語系鍵） */
const TACTIC_NAME_KEY_PREFIX = 'academy.tacticName:';
const KID_QUOTE_PERSONALITIES: readonly string[] = ['Loyal', 'Brave', 'Wise', 'Playful'];
/** 入學畫面「還需要檢查」的舊培育擋因：年齡、季節、入學令、教官都由學府自己判斷，不看這些 */
const ENROLL_BLOCKING_REASONS: readonly string[] = [
    'child-not-found', 'child-dead', 'child-captive', 'not-unveiled', 'fate-pending', 'already-graduated', 'already-nurturing',
];

/** 第二年劇情信（實作在 scenes/lobby/Year2LetterDesk）；旗標關時 due 恆為 false */
export interface AcademyLetterDesk {
    due(turn: number): boolean;
    /** 讀信＋回信；回 null＝沒送成（中途收掉、缺文字、寫紀錄失敗） */
    deliver(turn: number): Promise<AcademyLetterOutcome | null>;
    close(): void;
}

export interface AcademyLetterOutcome {
    /** 回復的學府體力（由控制器寫進修業紀錄） */
    energy: number;
    showReply(): Promise<void>;
}

export interface AcademyHostLike {
    node: { active: boolean };
}

/** sessionReadout 的回傳（唯讀，給 coreux 修業頁） */
export interface AcademySessionReadout {
    /** 第幾季（從 1 起） */
    seasonNo: number;
    /** 本季第幾週（1～4） */
    currentWeek: number;
    mentorName: string | null;
    /** 目前修業台詞泡泡的句子（空字串＝沒有） */
    lineText: string;
    /** 泡泡的說話者；'ami'＝阿米（入學歡迎句），沒有就不給 */
    lineSpeaker?: 'ami';
    /** 已選中的課程（修習要用的 targetStat）；沒選為 null */
    selected: AcademyStatKey | null;
    canRest: boolean;
    /** 目前心情下休息只回體力（按鈕要寫明） */
    restEnergyOnly: boolean;
    canTrain: boolean;
    /** 新頁完整內容（疲勞字、課程卡、商店、事件面板）；最近一次畫面刷新時算好 */
    extra: AcademySessionExtra;
    /** 最近一次訓練的結果（唯讀）；休息或還沒訓練過為 null。修業頁用它判斷「訓練失敗／已達上限」 */
    readonly lastTrainFx: IAcademyTrainFx | null;
}

export interface AcademyButtonBinding {
    buttonId: string;
    handler: () => void;
}

/** 名冊裡的子嗣（GeneralConfig 的子集） */
export interface AcademyChildLike {
    id: string;
    name: string;
    age?: number;
    /** 本人立繪的 id（學府手機版用） */
    portraitKey?: string;
    /** 性別（學府手機版挑學生圖與剪影用） */
    gender?: string;
    status?: string;
    fatherId?: string;
    motherId?: string;
    /** 名冊上已會的戰法（學府商店擋重複購買） */
    learnedTactics?: readonly string[];
    str?: number;
    lea?: number;
    int?: number;
    pol?: number;
    cha?: number;
    fate?: { choice?: string } | null;
    /** 投靠少年名將標記（PROG-2-9194）：不走抓周宿命，只看年滿入學年齡 */
    youth?: { enrollAge: number } | null;
    /** 開局義子標記（PROG-2-9609，11/21 使用者裁決第 29 條）：趙雲、關羽、諸葛亮 */
    adoptSource?: string;
    graduationRating?: string;
    hiddenFlags?: string[];
    captivity?: unknown;
    /** 宿敵武將 id（外出相遇候選用）；缺值＝沒有宿敵資料 */
    rivalIds?: readonly string[];
    /** 家學層級與歷屆結業紀錄（舊檔缺值＝零級、無紀錄）；課程偏向選單用 */
    houseLearning?: unknown;
    academyGraduateHistory?: unknown;
}

export interface AcademyFlowDeps<H extends AcademyHostLike> {
    /** 第一次送人上學：入學不開支援編組、第一堂課點一下就練（沒接視為否） */
    firstAdmission?(): boolean;
    /** 修業畫面被關掉（closeAll）時通知宿主收起 coreux 修業頁（PROG-2-12520） */
    onSessionClosed?(): void;
    /** 第二年劇情信；沒接就沒有 */
    letters?: AcademyLetterDesk;
    mountEnrollHost(bindings: AcademyButtonBinding[]): Promise<H>;
    /** 修業畫面重畫（開啟與每次動作後）；大廳開或重畫 coreux 修業頁，操作走 sessionAction */
    renderSession(view: AcademyFlowViewState): void;
    apply(host: H, view: AcademyFlowViewState): void;
    bringToFront(host: H): void;
    lookup(): AcademyFlowTextLookup;
    /** seconds 沒給＝照接線端預設 */
    /** 課後導師說一句（預設關，見 AcademyMentorReaction） */
    mentorReaction?: boolean;
    toast(message: string, seconds?: number): void;
    /** 收掉目前的快訊（讀取中的提示讀完要收，不留在畫面上） */
    hideToast?(): void;
    // 資料來源
    /** 第一年改造：還沒開放入學的人（不列入可選名單） */
    enrollNotYet?(childId: string): boolean;
    /** 入學名單排序：數字大的排前面，同分維持名冊順序 */
    enrollPriority?(childId: string): number;
    roster(): readonly AcademyChildLike[];
    /** 舊培育系統對此子嗣的擋因（NurtureService.checkStart(...).reasons） */
    nurtureBlockReasons(childId: string): readonly string[];
    /** 查任一武將目前狀態（宿敵可能不在玩家名冊內）；回 null＝不在場。沒接時宿敵只認名冊裡找得到的 */
    generalLookup?(id: string): { id: string; status?: string; captivity?: unknown } | null;
    loadMentorCards(): Promise<MentorCard[]>;
    lockedMentorIds(childId?: string): readonly string[];
    tokensLeft(): number;
    /** 入學令不足時的「前往商城」（由大廳接線，開商城主頁） */
    openShop?: () => void;
    /** 扣 1 張入學令（走物品庫存 item.consume，PROG-2-9203）；不足回 false 且不扣 */
    consumeToken(): boolean | Promise<boolean>;
    /** 退回剛扣的 1 張（落盤失敗時用） */
    refundToken(): void | Promise<void>;
    /** 壓住其他來源的存檔到回傳的函式被呼叫；save.write 照常寫，扣令、任務、修業紀錄在那一筆一起落盤 */
    holdActionSaves?(opts: { passCommandWrites: boolean }): () => Promise<void>;
    clanUuid(): string;
    clanPrestigeTier(): number;
    /**
     * 子嗣出身（biological／orphan／reborn）；缺值或回 null 走一般出身（無天賦）。
     * 傳承專家裁決（12/12）：子嗣出身跟隨他選擇承姓的那位傳承者；沒有承姓資料就取主傳承者的出身；兩者都沒有就照現行預設（一般出身）。
     * 查傳承者的邏輯在呼叫端，這裡只吃結果。
     */
    childOrigin?(childId: string): string | null;
    /** 十歲歷練入學加成（?trialPath=1 才有；沒接就沒有加成，流程與原來相同） */
    trialEnroll?: TrialEnrollHooks;
    /** 孩子雙親已學的戰法 id（傳承提示用）；缺值＝沒有傳承提示 */
    parentTactics?(childId: string): readonly string[];
    /** 上一屆學府結業摘要（屆次傳承）；沒接或沒有就不加成 */
    lastGraduate?(): unknown;
    /** 入學當下已過幾季，進亂數種子（同一存檔固定） */
    admissionTurn(): number;
    /** 共通 API 出口：存檔（save）、36 回合任務推進（task.advance）、世界種子（rng） */
    api: AcademyApi;
    /** 有進行中（未結業）的修業 */
    isActive(): boolean;
    /** 這位子嗣正任內政主事：卸下前不能入學 */
    isGovernor?(childId: string): boolean;
    /** 狀態變動時通知宿主更新大廳入口（可選） */
    onChanged?(): void;
    /** PROG-2-9190 打斷點彈窗宿主（學府打斷宿主，見 academy-interrupt-screen）；沒有時用修業畫面的占位框 */
    mountInterruptHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** PROG-2-12595：季事件三選項彈窗宿主；沒掛或 ACADEMY_EVENT_POPUP_ENABLED 關閉時仍走打斷彈窗 */
    mountEventHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** PROG-2-12595：期中專用畫面宿主；沒掛或 ACADEMY_MIDTERM_SCREEN_ENABLED 關閉時仍走打斷彈窗 */
    mountMidtermHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** 戰法顯示名（tactic-library，查無回 undefined）；打斷彈窗的戰法選項用 */
    tacticName?(id: string): string | undefined;
    /** PROG-2-9183：期中、弱冠打斷結算後呼叫，傳結算前後快照與先祖教官名 */
    onInheritDraw?(before: Readonly<AcademyStateSnapshot>, after: Readonly<AcademyStateSnapshot>, ancestorName?: string): void;
    /** 結業結算（PROG-2-9211 暫行，PROG-2-9191 取代）：LobbyScene 接 showAcademyGraduation */
    onGraduated?(snapshot: Readonly<AcademyStateSnapshot>): void;
    /** 一堂課（TRAIN 且回合前進）權威端落盤後呼叫一次；沒接就不通知（城市經驗「上課」用） */
    onLessonCompleted?(lesson: AcademyLessonCompleted): void;
    /** 直式手機版勁敵比試結果頁：按結算確認時先演；回 null＝不演（橫屏等），false＝中途收掉、先不確認 */
    showRivalResult?(input: AcademyRivalPageInput): Promise<boolean> | null;
    /** 重大共鳴用共用領獎畫面：回 null＝顯示不了（退回打斷彈窗）；resolve true＝玩家收起，false＝被系統關掉 */
    resonancePage?: {
        show(input: AcademyResonanceInput): Promise<boolean> | null;
        close(): void;
    };
    /** 風華祭排名賽頁：第 31 回合按確認時演，看完才發獎；回 null＝顯示不了（保留，之後補演），false＝中途收掉 */
    festival?: {
        show(input: AcademyFestivalPageInput): Promise<boolean> | null;
        /** 沒在勝利舞台上領的（第 4～8 名、簡單結果頁）：已入帳存檔後開統一領獎畫面，收下才 resolve */
        reward?(knowledge: number, affinity: readonly { generalId: string; delta: number }[]): Promise<void>;
    };
    /** 校內事件／季事件的專用畫面（風華祭同一套配色）：沒接就維持原本的打斷彈窗與 A／B 鈕；render 的 onAction 收到 opt0／opt1／opt2／confirm */
    eventPage?: {
        /** 回傳 false（或丟錯）＝畫不出來，流程退回修業畫面的舊選項鈕／打斷彈窗 */
        render(view: AcademyEventPageView, onAction: (action: AcademyEventPageAction) => void): boolean | void;
        hide(): void;
    };
    /** 學府台詞庫（PROG-2-11573）：沒接就不顯示台詞；載入由宿主負責（AcademyLineBank.ensure） */
    lineBank?: Pick<AcademyLineBank, 'pickByContext'>;
    /** 學員性格（Loyal／Brave／Wise／Playful）；沒接或不在集合內時選句器退回預設性格 */
    studentPersonality?(childId: string): string;
    /** 目前語系（zh-TW／zh-CN／en／ja，code review 8 M1）：台詞取句帶這個語系；沒接或不認得時用繁中 */
    locale?(): string;
    /**
     * 女神祈禱演出（第 18、36 回合）：宿主用 AcademyGoddessPrayerFx.play(result, { sprint: plan.playOptions.sprint, onFinish })播放。
     * 演出結束必須呼叫 onFinish，結果面板才會出現；沒接這個依賴時，直接顯示結果面板。
     */
    playPrayerFx?(plan: PrayerFxPlan, result: AcademyGoddessPrayerResult, onFinish: () => void): void;
    /** 進度評量面板宿主（#3922）：第 6、12、24、30 回合結束確認後跳出；沒掛宿主就不顯示 */
    mountProgressReviewHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** 進度評量整頁版（大廳用這個，不掛舊宿主）；press＝按下確定 */
    reviewPage?: { render(view: AcademyFlowViewState, press: () => void): void; hide(): void };
    /** 入學前支援編組宿主（#3921）；要和 supportFormationInput 一起接才會出現 */
    mountSupportFormationHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** 直式手機版支援編組畫面：每次編組畫面更新時帶資料與按鈕分派（action＝按鈕 id） */
    supportFormationPage?(host: H, data: FormationPageData, press: (buttonId: string) => void): void;
    /** 直式手機版入學畫面：每次入學畫面更新時帶資料來源（切語言時重取）與按鈕分派（action＝按鈕 id） */
    enrollPage?(host: H, data: () => AcademyEnrollPageData, press: (buttonId: string) => void): void;
    /** 編組畫面的輸入（自有支援卡、可借好友、借用帳本與規則）；回 null 代表這位子嗣不走編組 */
    supportFormationInput?(childId: string, own: readonly AcademySupportOwnCandidate[]): AcademySupportFormationInput | null;
    /** 編組確定後呼叫（含借用格），入學之前；宿主在這裡登記借用 */
    /** 回 false＝借用被規則擋下沒記帳：控制器提示玩家並留紀錄（review14 #3）；回 void／true 視為成功 */
    onSupportFormationConfirm?(state: Readonly<AcademySupportFormationState>): void | boolean;
    /** 換法視窗宿主（#3929）：季初機遇抽到新戰法但戰法格已滿時開啟 */
    mountTacticReplaceHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** 換法／換特質視窗的全螢幕頁（手機尺寸）；沒給就只用宿主版面 */
    replacePage?: { render(view: AcademyTacticReplaceViewState, press: (action: string) => void): void; hide(): void };
    /** 夏訓事件彈窗宿主（summerwire #3987）：開始夏訓時抽一則事件，套數值後彈出；沒掛就不抽事件 */
    mountSummerEventHost?(bindings: AcademyButtonBinding[]): Promise<H>;
    /** 童言觸發（#3920）：回合結算後擲骰；沒接就不觸發 */
    kidQuote?: AcademyFlowKidQuoteDeps;
    /** 祈禱演出逾時保底（毫秒）：超過就強制顯示結果面板與確定鈕；缺值＝演出總長加 5 秒（建議值待 PM 校準） */
    prayerFxTimeoutMs?: number;
    /** 學府先生空位告示（開關預設關，開關與延期表走本機儲存）；沒接＝整條路徑不走、紅點不亮 */
    replacementNotice?: AcademyReplacementNoticeDeps;
}

/** 童言觸發所需的收藏資料與出口（宿主接 CollectionCommands 的 collection.unlock） */
export interface AcademyFlowKidQuoteDeps {
    state(): CollectionStateV1;
    def(): CollectionDefV1;
    candidates(): readonly KidQuoteCandidate[];
    config(): AcademyKidQuoteTriggerConfig;
    /** 解鎖對象：孩子的父母與兩位傳承師；teacherIds 是目前編成的教官（來源武將 id，依編成順序） */
    owners(childId: string, teacherIds: readonly string[]): readonly string[];
    /** 第幾世，進擲骰種子；沒接用 0 */
    incarnation?(): number;
    collect(write: WhimsyUnlockWrite): void | Promise<void>;
}

/** 快照上記錄最近出現的台詞編號，避免連續重複（選句器 lastLineId 的來源） */
type AcademySnapshotWithLines = AcademyStateSnapshot & { recentLineIds?: string[] };
/** startSummerCamp 沒指定方針時用兼修（四方針之一，數值在 academy-summer-camp.json）；玩家從方針選擇畫面選 */
const DEFAULT_SUMMER_CAMP_POLICY: AcademySummerCampPolicy = 'BALANCED';
/** 台詞庫支援的語系；其餘退回繁中 */
const ACADEMY_LINE_LOCALES: readonly AcademyLineLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
/** recentLineIds 最多留幾筆 */
const RECENT_LINE_LIMIT = 8;
/** 同一句重複時最多重取幾次 */
const LINE_RETRY_LIMIT = 8;
/** 記憶體裡記最近講過幾句（不進存檔：權威端回的紀錄不帶 recentLineIds） */
const SPOKEN_TEXT_LIMIT = 16;
/** 祈禱演出逾時保底：演出總長之外多等幾秒（建議值待 PM 校準） */
const PRAYER_FX_TIMEOUT_MARGIN_SEC = 5;
/** 台詞通知入口（買戰法、升學堂、師恩）：這些時機由別處的功能呼叫 */
export type AcademyNoticeLineKind = 'buy_skill' | 'hall_upgrade' | 'mentor_thanks';

/** 勁敵比分：PROG-2-12700 搬進純規則（AcademyRival），這裡保留轉出口給既有呼叫端 */
export { rivalResultOf };

/** 共鳴畫面的內容：有亮彩圈的名師用他的加成；否則用本回合課程加成，再沒有就用實際增加量 */
export function academyResonanceInput(snap: Readonly<AcademyStateSnapshot>, portraitKey?: string): AcademyResonanceInput {
    const mentor = snap.lastTrainMentorEffect ?? null;
    const fx = snap.lastTrainFx ?? null;
    const extra = mentor?.resonance ? mentor.bonusPct - 100 : fx?.bonusPct ?? 0;
    return {
        studentArtId: portraitKey?.trim() || snap.childId,
        mentorId: mentor?.generalId ?? fx?.mentorIds[0] ?? null,
        amount: extra > 0 ? extra : fx?.gain ?? 0,
        percent: extra > 0,
    };
}

/** 本回合師承共鳴加成：有加成（resonance 且 bonusPct > 100）才回傳欄位，沒有就不帶 */
function mentorBonusFieldsOf(next: Readonly<AcademyStateSnapshot>): { mentorBonusPct?: number } {
    const glow = resolveMentorResonanceGlow(next.lastTrainMentorEffect);
    return glow.visible && glow.bonusPct > 100 ? { mentorBonusPct: glow.bonusPct - 100 } : {};
}

function settleOf(prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>, recovered: boolean): AcademySettleSummary {
    const rival = rivalResultOf(prev, next);
    return {
        ...(rival ? { rival } : {}),
        turn: prev.currentTurn,
        gains: ACADEMY_STAT_KEYS.map((key) => ({ key, delta: next.stats[key] - prev.stats[key] })),
        energyBefore: prev.energy,
        energyAfter: next.energy,
        chronicles: next.chronicles.slice(prev.chronicles.length).map((c) => ({ kind: c.kind, title: c.title, turn: c.turn, description: c.description, descArgs: c.descArgs })),
        // 這一步剛覺醒（前一步還沒有效果）才顯示一行
        // 師承共鳴加成只在本回合真的有加成時才帶（數字用引擎實際值）
        ...mentorBonusFieldsOf(next),
        ...(next.talentAwakenEffect && !prev.talentAwakenEffect
            ? { awaken: { stat: next.talentAwakenEffect.stat, skillPoints: next.talentAwakenEffect.skillPoints, trainGainPct: next.talentAwakenEffect.trainGainPct } }
            : {}),
        ...academySettlePointsFields(prev, next),
        recovered,
        crashWarning: 0,
    };
}

/** 演勁敵比試結果頁；回 false＝頁面被收掉（呼叫端停在原地）。沒接頁面或演出出錯回 true */
async function presentRivalPage(
    deps: Pick<AcademyFlowDeps<AcademyHostLike>, 'roster' | 'showRivalResult'>, result: AcademyRivalResult, snap: Readonly<AcademyStateSnapshot>,
): Promise<boolean> {
    if (!deps.showRivalResult) return true;
    try {
        const child = deps.roster().find((g) => g.id === snap.childId);
        const shown = deps.showRivalResult({
            result, studentId: snap.childId, studentName: child?.name ?? snap.childId,
            studentArtId: child?.portraitKey?.trim() || snap.childId, studentGender: child?.gender, studentAge: child?.age,
        });
        return !shown || await shown;
    } catch (err) {
        console.warn('[AcademyFlow] 勁敵比試頁失敗，照原流程繼續', err);
        return true;
    }
}

export class AcademyFlowController<H extends AcademyHostLike> {
    private _enrollHost: H | null = null;
    /** mount() 完成前不畫修業頁 */
    private _mounted = false;
    private readonly _manager: AcademyAntiSLManager;
    /** 防 SL 管理器的同步快取；權威端是 api（save.read／save.write） */
    private readonly _store = new AcademyRecordCache();
    /** 世界種子（rng.issueSeed 簽發，入學前再取一次） */
    private _worldSeed = '';
    /** 目前修業對應的任務 id */
    private _qid: string | null = null;
    /** 有「下一次動作會再寫一次」的落盤失敗尚未補上 */
    private _unsaved = false;
    private _childIndex = 0;
    private _deck: MentorDeck | null = null;
    private _candidates: MentorCard[] = [];
    private _guest = false;
    private _ancestors: ReadonlySet<string> = new Set();
    /** 全部教官卡（含鎖定中）：退役祖先不在名冊時，從卡上快照取父母與因子 */
    private _mentorArchive: readonly MentorCard[] = [];
    private _controlMode: AcademyControlMode = AcademyControlMode.MANUAL;
    private _notice = '';
    private _mode: AcademySessionMode = 'idle';
    private _settle: AcademySettleSummary | null = null;
    private _picked: number[] = [];
    private _busy = false;
    /** 劇情信正在送 */
    private _letterBusy = false;
    /** 這一回合沒送成：同一回合不再彈，下一個停點或重新進學府再送 */
    private _letterHeldTurn: number | null = null;
    /** 已按過一次「略過導覽」、等第二次確認 */
    private _guideSkipAsk = false;
    /** 玩家最近一次按「知道了」的回合（只放記憶體）：同一回合不連彈第二個導覽框 */
    private _guideDismissTurn: number | null = null;
    /** 新手高亮各步驟第一次被提示的回合（只放記憶體；滿期後標進 onboardingDone 才落盤） */
    private _hintFirstTurn: Record<string, number> = {};
    /** 入學畫面上剛點過的未開放學府（連點防重入）；點回潁川或重開入學畫面就清掉 */
    private _soonPicked: number | null = null;
    /** 打斷彈窗宿主（沒掛宿主時為 null，改用修業畫面占位框） */
    private _interruptHost: H | null = null;
    private _resonanceKey: string | null = null;
    private _resonanceFailed = false;
    /** 打斷彈窗中玩家點選、尚未確認的選項（選擇型才會用到） */
    private _interruptPick: string | null = null;
    /** PROG-2-12595：季事件彈窗／期中畫面宿主（沒掛就為 null） */
    private _eventHost: H | null = null;
    private _midtermHost: H | null = null;
    /** 這一輪打斷點是否由季事件彈窗或期中畫面接手（接手時占位框不顯示） */
    private _popupActive = false;
    /** PROG-2-12595：季事件彈窗的「？」說明面板是否展開（每次結算後收起） */
    private _eventHelpOpen = false;
    /** 校內事件／季事件的專用畫面目前是否接手（接手時修業畫面的 A／B 占位與原彈窗都讓位） */
    private _eventPageShown = false;
    private _eventPageFailed = false;
    /** 已點選、等第二下確認的課程 */
    private _selected: AcademyStatKey | null = null;
    /** 入學時選的課程偏向（家學解鎖才生效） */
    private _courseBias: AcademyStatKey | null = null;
    /** 修業畫面台詞泡泡目前的句子；空字串＝不顯示 */
    private _line = '';
    /** 目前泡泡台詞的說話者（'ami'＝入學歡迎句；每次 _sayLine 重設） */
    private _lineSpeaker: 'ami' | undefined = undefined;
    /** 最近講過的台詞（舊到新） */
    private _spoken: string[] = [];
    private _lineKind: AcademyLineEvent['kind'] | null = null;
    /** 上次看到的學堂等級；回到修業畫面時比對，升了就說升學堂台詞（首次進來只記不說） */
    private _facilityLevelSeen: number | null = null;
    /** 學識點帳本面板是否打開 */
    private _ledgerOpen = false;
    /** 外出／療養選單是否打開（outingwire）；選完一項即收起 */
    private _outingOpen = false;
    /** 沒有換法宿主時自動放棄進行中（避免落盤失敗時重入） */
    private _replaceAutoGiveUp = false;
    private _replaceView: AcademyTacticReplaceViewState | null = null;
    /** 夏訓方針選擇是否打開（flowwire）；選完方針或關閉即收起 */
    private _summerSelectOpen = false;
    /** 已自動跳過方針選擇的回合：同一回合只跳一次，玩家關掉後不再打擾 */
    private _summerPromptTurn: number | null = null;
    /** 學識點商店：null＝收著；打開時記頁籤與頁碼（flowwire） */
    private _shop: { tab: KnowledgeShopTab; page: number } | null = null;
    /** 剛產生、尚未按確定的女神祈禱；panel＝結果面板是否已顯示（有演出時要等演出結束） */
    private _prayer: { view: AcademyGoddessPrayerView; plan: PrayerFxPlan; panel: boolean } | null = null;
    /** 結業結算被祈禱面板擋住，等玩家確認祈禱後再開 */
    private _graduationDeferred = false;
    /** 已把結業交給 onGraduated（防 QA 快進收尾重複觸發） */
    private _graduationFired = false;
    /** 修業畫面（舊 host 或新頁）目前是否開著；closeAll 關、openSession 開 */
    private _sessionOpen = false;
    /** 新修業頁用的內容（每次 _refreshSession 重算） */
    private _sessionExtra: AcademySessionExtra | null = null;
    /** 外出結果小視窗（旗標開且剛外出完才有；點關閉清掉。只存記憶體，讀檔重進不會有） */
    private _outingResult: { model: AcademyOutingResultModel; helpOpen: boolean } | null = null;
    /** 最近一次訓練各維實際增加量（新修業頁在結算確認前顯示「+N」） */
    private _trainDeltas: { stat: AcademyStatKey; amount: number }[] = [];
    /** 祈禱演出逾時保底的計時器 */
    private _prayerTimer: ReturnType<typeof setTimeout> | null = null;
    /** 進度評量面板宿主與是否顯示中（flowwire2） */
    private _reviewHost: H | null = null;
    private _reviewOpen = false;
    /** 進度評量被打斷或夏訓選擇擋住時，記下要補開的回合（M3）；沒有就是 null */
    // 單值夠用：評量只在第 6、12、24、30 回合，間隔遠大於一次夏訓選擇或打斷；補開後立刻清掉（review14 #4）
    private _pendingReviewTurn: number | null = null;
    /** 支援編組宿主與編組中的狀態；null＝沒開 */
    private _formationHost: H | null = null;
    private _formation: { state: AcademySupportFormationState; input: AcademySupportFormationInput } | null = null;
    /** 編組的暫時提示（點了被擋的列、或撞人原因）；下一次成功編輯時清掉 */
    private _formationNotice: string | null = null;
    /** 編組已確定，enroll 不再攔截（只在確定鈕觸發的那一次入學有效） */
    private _formationConfirmed = false;
    private _formationBindings: readonly AcademyButtonBinding[] = [];
    /** 換法視窗宿主與目前的選擇控制器；null＝沒開 */
    private _replaceHost: H | null = null;
    /** 學府先生空位告示的流程狀態（開關開著才有；同一回合只推算一次靠 state.round 判斷） */
    private _replacement: AcademyReplacementFlowState | null = null;
    private _summerEventHost: H | null = null;
    private _summerEventOpen = false;
    private _replace: AcademyTacticReplaceController | null = null;
    /** 換法視窗目前列出的戰法（列序＝按鈕序） */
    private _replaceCurrent: readonly string[] = [];

    /** 待收新牌的決定視窗開著時：被攔下的原動作（只放記憶體）；null＝沒開 */
    private _drawGuard: { action: AcademyActionPayload; cardId: string; confirmGiveUp: boolean; view: AcademyTacticReplaceViewState } | null = null;
    /** 手牌面板「放棄新牌」按過一次時的那張待收牌 id：再按一次才丟；null＝沒按過 */
    private _declineArmed: string | null = null;
    /** QA 快進中：不攔抽牌（沒有人可以回答視窗） */
    private _qaRunning = false;

    constructor(private readonly _deps: AcademyFlowDeps<H>) {
        this._manager = new AcademyAntiSLManager(this._store, YINGCHUAN_GIMMICK);
    }

    private get _lookup(): AcademyFlowTextLookup {
        return this._deps.lookup();
    }

    private _t(key: string, ...args: (string | number)[]): string {
        return academyTextOf(this._lookup, K + key, ...args);
    }

    /** 轉向就地重建宿主後：直式入學／支援編組頁是宿主的子節點，要重新掛上 */
    public redrawAfterRebuild(host: H): void {
        if (host === this._enrollHost) this._refreshEnroll();
        else if (host === this._formationHost) this._refreshFormation();
    }

    public get enrollHost(): H | null {
        return this._enrollHost;
    }

    public async mount(): Promise<void> {
        const enrollBindings: AcademyButtonBinding[] = [
            { buttonId: 'btnAcEnrollBack', handler: () => this.closeAll() },
            { buttonId: 'btnAcPrevChild', handler: () => { void this.selectChild(-1); } },
            { buttonId: 'btnAcNextChild', handler: () => { void this.selectChild(1); } },
            { buttonId: 'btnAcEnrollMode', handler: () => this.cycleEnrollMode() },
            { buttonId: 'btnAcEnrollBias', handler: () => this.cycleCourseBias() },
            { buttonId: 'btnAcEnrollConfirm', handler: () => { void this.enroll(); } },
            { buttonId: 'btnAcEnrollShop', handler: () => this.openShopFromEnroll() },
            ...Array.from({ length: 5 }, (_, i) => ({ buttonId: `btnAcAcademy${i}`, handler: () => this.pickAcademy(i) })),
            ...Array.from({ length: 4 }, (_, i) => ({ buttonId: `btnAcMentor${i}`, handler: () => { void this.cycleMentor(i); } })),
        ];
        const interruptBindings: AcademyButtonBinding[] = [
            ...Array.from({ length: ACADEMY_INTERRUPT_OPTION_SLOTS }, (_, i) => ({ buttonId: `interruptOption${i}`, handler: () => this.selectInterruptOption(i) })),
            { buttonId: 'interruptConfirm', handler: () => { void this.confirmInterrupt(); } },
        ];
        const reviewBindings: AcademyButtonBinding[] = [
            { buttonId: 'academyProgressConfirm', handler: () => this.closeProgressReview() },
        ];
        const formationBindings: AcademyButtonBinding[] = [
            { buttonId: 'supportFormationClose', handler: () => this.closeSupportFormation() },
            { buttonId: 'supportFormationConfirm', handler: () => { void this.confirmSupportFormation(); } },
            { buttonId: 'supportSlotBorrow', handler: () => this._editFormation((state) => applyAcademySupportBorrowClear(state)) },
            ...Array.from({ length: ACADEMY_SUPPORT_OWN_ROWS }, (_, i) => ({ buttonId: `supportPickOwn${i}`, handler: () => this.pickSupportOwn(i) })),
            ...Array.from({ length: ACADEMY_SUPPORT_BORROW_ROWS }, (_, i) => ({ buttonId: `supportPickBorrow${i}`, handler: () => this.pickSupportBorrow(i) })),
            ...Array.from({ length: ACADEMY_SUPPORT_OWN_SLOTS }, (_, i) => ({ buttonId: `supportSlot${i}`, handler: () => this._editFormation((state) => applyAcademySupportSlotClear(state, i)) })),
        ];
        this._formationBindings = formationBindings;
        const replaceBindings: AcademyButtonBinding[] = [
            { buttonId: 'tacticReplaceGiveUp', handler: () => this.giveUpTacticReplace() },
            ...Array.from({ length: ACADEMY_TACTIC_REPLACE_MAX_ROWS }, (_, i) => ({ buttonId: `tacticReplaceItem${i}`, handler: () => this.pickTacticReplace(i) })),
        ];
        await this._hydrate();
        this._enrollBindings = enrollBindings;
        this._enrollHost = await this._deps.mountEnrollHost(enrollBindings);
        if (this._deps.mountInterruptHost) this._interruptHost = await this._deps.mountInterruptHost(interruptBindings);
        // 彈窗旗標關閉時不掛宿主：掛了也不顯示，卻先載兩張場景大圖
        if (ACADEMY_EVENT_POPUP_ENABLED && this._deps.mountEventHost) this._eventHost = await this._deps.mountEventHost([
            ...ACADEMY_EVENT_BUTTONS.map((b) => ({ buttonId: b.buttonId, handler: () => { void this.pickEventPopup(b.index); } })),
            { buttonId: ACADEMY_EVENT_HELP_BUTTON_ID, handler: () => this.toggleEventHelp() },
        ]);
        if (this._deps.mountMidtermHost) this._midtermHost = await this._deps.mountMidtermHost(interruptBindings);
        if (this._deps.mountProgressReviewHost) this._reviewHost = await this._deps.mountProgressReviewHost(reviewBindings);
        if (this._deps.mountSupportFormationHost) this._formationHost = await this._deps.mountSupportFormationHost(formationBindings);
        if (this._deps.mountTacticReplaceHost) this._replaceHost = await this._deps.mountTacticReplaceHost(replaceBindings);
        if (this._deps.mountSummerEventHost) this._summerEventHost = await this._deps.mountSummerEventHost([{ buttonId: 'summerEventConfirm', handler: () => this.closeSummerEvent() }]);
        this._mounted = true;
        this.closeAll();
    }

    /** 從權威端讀回修業紀錄與種子（掛載與每次從大廳進入時；讀檔、結業清檔後快取才不會過期） */
    private async _hydrate(): Promise<void> {
        // 上一次「確認」的落盤失敗時，快取比權威端新；不要拿舊的蓋掉，等下一次動作補寫
        // 讀紀錄與領種子互不相干，同時發出，進學府少等一趟往返
        const [record, seed] = await Promise.all([this._unsaved ? null : this._deps.api.loadRecord(), this._deps.api.issueSeed()]);
        if (!this._unsaved) this._store.replace(record);
        this._worldSeed = seed;
    }

    /** 大廳「學府」入口：有進行中的修業就直接回修業畫面，否則開入學畫面 */
    public async openFromMenu(): Promise<void> {
        this._deps.toast(this._t('enroll.loading'));
        try {
            await this._hydrate();
        } catch (err) {
            // 讀取失敗（網路、存檔）：給玩家一句白話，不讓入口無聲卡住
            console.warn('[AcademyFlow] 讀取學府資料失敗', err);
            this._deps.hideToast?.();
            this._deps.toast(this._t('sess.err.generic'));
            return;
        }
        // 讀完就收掉「讀取中」，不讓它停在畫面上
        this._deps.hideToast?.();
        // 先生空位告示：開關關閉時不讀教官卡、_refreshReplacement 直接返回，不推算、不跳
        try {
            await this._loadReplacementCards();
            this._refreshReplacement();
            if (this._deps.isActive()) await this.openSession();
            else await this.openEnroll();
            this._showReplacement();
        } catch (err) {
            // 教官卡讀不到、畫面開到一半出錯：一樣要說一聲
            console.warn('[AcademyFlow] 開學府畫面失敗', err);
            this._deps.toast(this._t('sess.err.generic'));
        }
    }

    /** 學府先生空位推算（開關開著才走）：同一回合只推算一次；推算後有待補就交給告示流程 */
    private _refreshReplacement(): void {
        const dep = this._deps.replacementNotice;
        const snap = this._snapshot();
        if (!dep || !snap || snap.graduated) return;
        // 開關關著：不組人選、不推算（與現在完全相同）
        if (!readAcademyReplacementNoticeEnabledIn(dep.storage)) return;
        const res = runAcademyReplacementRound({
            storage: dep.storage,
            turn: snap.currentTurn,
            mentors: (snap.gimmickStatePayload as { mentors?: unknown }).mentors,
            isGeneralInRoster: (id) => isGeneralInRosterForVacancy(dep.generalStatusOf(id)),
            candidates: this._replacementCandidates(snap),
            prev: this._replacement,
        });
        if (!res.ran) return;
        this._replacement = res.state;
        this._deps.onChanged?.();
    }

    /** 告示開著時才讀一次教官卡（人選來源）；失敗就沿用舊的快取，不擋進學府 */
    private async _loadReplacementCards(): Promise<void> {
        const dep = this._deps.replacementNotice;
        if (!dep || !readAcademyReplacementNoticeEnabledIn(dep.storage)) return;
        try {
            this._mentorArchive = await this._deps.loadMentorCards();
        } catch (err) {
            console.warn('[AcademyFlow] 讀取教官卡失敗（先生空位人選）', err);
        }
    }

    /** 人選來源：轉蛋教官卡與退役教官，排除已任教、借調中、陣亡與不可請來的武將（規則見 AcademyReplacementCandidateSource） */
    private _replacementCandidates(snap: Readonly<AcademyStateSnapshot>): ReplacementCandidateInput[] {
        const dep = this._deps.replacementNotice;
        if (!dep) return [];
        const child = this._currentChild();
        const facts: ReadonlyMap<string, ReplacementGeneralFact> = dep.candidateGeneralFacts?.() ?? new Map<string, ReplacementGeneralFact>();
        return buildAcademyReplacementCandidates({
            cards: this._mentorArchive.map((c) => ({
                uid: c.uid,
                sourceGeneralId: c.sourceGeneralId,
                source: c.source,
                retiredAge: c.retiredAge,
                specialty: c.generalSnapshot ? topTwoLegacyStats(c.generalSnapshot)[0] : '',
            })),
            seats: (snap.gimmickStatePayload as { mentors?: unknown }).mentors,
            lockedUids: this._deps.lockedMentorIds(child?.id),
            generalFactOf: (id) => facts.get(id),
        });
    }

    /** 進學府頁時跳告示一張；戰鬥、打斷、劇情中不跳（只在修業閒置時跳） */
    private _showReplacement(): void {
        const dep = this._deps.replacementNotice;
        const state = this._replacement;
        const snap = this._snapshot();
        if (!dep?.show || !state || !snap) return;
        if (this._mode !== 'idle' || snap.pendingInterrupt) return;
        if (!isAcademyReplacementNoticeOpen(state)) return;
        const view = buildAcademyReplacementNoticeView(state, '');
        if (!view) return;
        dep.show(view, (button) => this._pressReplacement(button));
    }

    /** 告示按鈕：請人（PICK）／先請代課（SUBSTITUTE）／晚點再說（DEFER）；延期表寫回本機後收起 */
    private _pressReplacement(button: NoticeButton): void {
        const dep = this._deps.replacementNotice;
        if (!dep || !this._replacement) return;
        if (button.action === 'PICK') { void this._pickReplacement(button); return; }
        this._replacement = applyNoticeButton(this._replacement, button);
        commitAcademyReplacementDeferrals(dep.storage, this._replacement);
        dep.hide?.();
        this._deps.onChanged?.();
    }

    /**
     * 「請這位來」：先用 assignSingleMentorSeat 補進真的空位（人選函式內再驗，不回算）。
     * 失敗＝中性提示、不改任何狀態；成功＝流程記為已補、延期表寫回本機、存檔（save.write）；存檔失敗就還原。
     */
    private async _pickReplacement(button: NoticeButton): Promise<void> {
        const dep = this._deps.replacementNotice;
        const state = this._replacement;
        const record = this._store.read();
        if (!dep || !state || !state.pending || !record || this._busy || this._mode !== 'idle') return;
        // 流程不接受（已處理、或人選不在告示上）→ 不動
        const replacement = applyNoticeButton(state, button);
        if (replacement === state) return;

        const snap = record.committed as AcademyStateSnapshot;
        const mentors = yingchuanStateOf(snap).mentors ?? [];
        const departed = state.pending.departedTeacherId;
        const seat = mentors.findIndex((m) => !!m && m.generalId === departed);
        const card = this._mentorArchive.find((c) => c.uid === button.teacherId);
        const fail = (): void => { this._deps.toast(this._t('sess.err.action')); };
        if (seat < 0 || !card) { fail(); return; }

        const def = this._mentorDef(card, this._mentorArchive.indexOf(card), this._ancestors);
        const cardId = card.uid.startsWith(SUPPORT_MENTOR_UID_PREFIX) ? card.uid.slice(SUPPORT_MENTOR_UID_PREFIX.length) : null;
        const candidate = cardId !== null ? { ...def, cardId } : def;
        // 人選來源的名冊事實：來源武將陣亡、被囚、出征、任務中等一律擋（與人選清單同一規則，從嚴）
        const facts = dep.candidateGeneralFacts?.() ?? new Map<string, ReplacementGeneralFact>();
        const sourceFact = facts.get(card.sourceGeneralId);
        const unavailable = sourceFact !== undefined && (sourceFact.dead || sourceFact.unavailable);
        const locked = new Set(this._deps.lockedMentorIds(this._currentChild()?.id));
        const hireDeps: YingchuanSeatHireDeps = {
            isInRoster: (id) => isGeneralInRosterForVacancy(dep.generalStatusOf(id)),
            isCaptive: () => unavailable,
            isOnExpedition: () => unavailable,
            isBorrowed: (id) => locked.has(id) || locked.has(card.uid),
            isTeaching: (id) => mentors.some((m) => {
                if (!m) return false;
                const uid = (m as { uid?: unknown }).uid;
                return m.generalId === id || uid === id || uid === SUPPORT_MENTOR_UID_PREFIX + id;
            }),
        };

        const res = assignSingleMentorSeat(snap, seat, candidate, hireDeps);
        if (!res.ok) { fail(); return; }

        this._busy = true;
        this._store.replace({ ...record, committed: res.state });
        try {
            await this._persist();
        } catch {
            this._store.replace(record);
            this._deps.toast(this._t('sess.err.save'));
            return;
        } finally {
            this._busy = false;
        }
        this._replacement = replacement;
        commitAcademyReplacementDeferrals(dep.storage, replacement);
        dep.hide?.();
        this._refreshSession();
        this._deps.onChanged?.();
    }

    /** 大廳學府入口紅點：開關關閉恆為 false；開著時只有延期中的空位才亮 */
    public get replacementBadge(): boolean {
        const dep = this._deps.replacementNotice;
        return dep ? academyReplacementBadgeOf(this._replacement, dep.storage) : false;
    }

    public closeAll(): void {
        this._sessionOpen = false;
        this._deps.replacementNotice?.hide?.();
        this._deps.letters?.close();
        this._outingResult = null;
        this._deps.onSessionClosed?.();
        this._closeResonance();
        this._resetPrayer();
        this._line = '';
        this._ledgerOpen = false;
        this._outingOpen = false;
        this._summerSelectOpen = false;
        this._shop = null;
        if (this._enrollHost) this._enrollHost.node.active = false;
        if (this._interruptHost) this._interruptHost.node.active = false;
        this._reviewOpen = false;
        this._pendingReviewTurn = null;
        this._hideReview();
        this._formation = null;
        this._replace = null;
        this._drawGuard = null;
        this._declineArmed = null;
        this._hideReplace();
        this._summerEventOpen = false;
        for (const extra of [this._reviewHost, this._formationHost, this._replaceHost, this._summerEventHost, this._eventHost, this._midtermHost]) if (extra) extra.node.active = false;
        this._popupActive = false;
        if (this._eventPageShown) this._deps.eventPage?.hide();
        this._eventPageShown = false;
        this._eventPageFailed = false;
        this._selected = null;
    }

    /** 課程鈕：第一下選取看預估、第二下才訓練（第一次入學的第一堂課點一下就練） */
    public async tapCourse(stat: AcademyStatKey): Promise<void> {
        const firstLesson = this._tapTrains();
        if (!firstLesson && this._selected !== stat) {
            if (this._busy || this._mode !== 'idle') return;
            this._selected = stat;
            this._refreshSession();
            return;
        }
        await this.act({ actionType: 'TRAIN', targetStat: stat });
    }

    /** 第一次入學的第一堂：點一下課就訓練（修業頁要靠這個旗標排上課演出） */
    private _tapTrains(): boolean {
        return this._deps.firstAdmission?.() === true && this._snapshot()?.currentTurn === 1;
    }

    // ── 入學 ────────────────────────────────────────────

    /** 可選的子嗣：活著、已選宿命或投靠少年或開局義子、尚未結業且未被俘（PROG-2-9609，11/21 使用者裁決第 29 條） */
    public enrollChildren(): AcademyChildLike[] {
        return this._deps.roster().filter((g) => (g.status ?? '').toLowerCase() !== 'dead'
            && (!!g.fate?.choice || !!g.youth || g.adoptSource === 'starter' || !!g.hiddenFlags?.includes('seedling'))
            && (!g.graduationRating || awaitsAcademy(g as unknown as GeneralConfig)) && !g.captivity
            && !this._deps.enrollNotYet?.(g.id))
            .sort((a, b) => (this._deps.enrollPriority?.(b.id) ?? 0) - (this._deps.enrollPriority?.(a.id) ?? 0));
    }

    /** 學府籌備名單：找出尚未及冠（未滿 15 歲）且活著、未結業之門生，計算距及冠年數（升冪排序）（PROG-2-9609） */
    public prepUpcomingStudents(): PrepUpcomingStudent[] {
        const rules = academyEnrollRules();
        const minAge = rules.minEnrollAge;
        return this._deps.roster()
            .filter((g) => (g.status ?? '').toLowerCase() !== 'dead' && (!g.graduationRating || awaitsAcademy(g as unknown as GeneralConfig)) && !g.captivity)
            .filter((g) => (g.age ?? 0) < minAge)
            .map((g) => {
                const age = Math.floor(g.age ?? 0);
                const yearsUntilEnroll = Math.max(1, minAge - age);
                return {
                    id: g.id,
                    name: g.name,
                    age,
                    yearsUntilEnroll,
                };
            })
            .sort((a, b) => a.yearsUntilEnroll - b.yearsUntilEnroll);
    }

    private _currentChild(): AcademyChildLike | null {
        const list = this.enrollChildren();
        if (list.length === 0) return null;
        this._childIndex = ((this._childIndex % list.length) + list.length) % list.length;
        return list[this._childIndex];
    }

    public async openEnroll(): Promise<void> {
        const host = this._enrollHost;
        if (!host) return;
        this._notice = '';
        this._soonPicked = null;
        this._hintFirstTurn = {};
        this._controlMode = AcademyControlMode.MANUAL;
        await this._loadMentors();
        host.node.active = true;
        this._deps.bringToFront(host);
        this._refreshEnroll();
        if (!this._enrollHintShown && hasAmiArrived()) {
            this._enrollHintShown = true;
            this._deps.toast(this._t('enroll.ami_hint'));
        }
    }

    /** 入學畫面的阿米提示本次執行只講一次 */
    private _enrollHintShown = false;

    public async selectChild(step: number): Promise<void> {
        this._childIndex += step;
        this._notice = '';
        this._soonPicked = null;
        this._deck = null;
        await this._loadMentors();
        this._refreshEnroll();
    }

    public pickAcademy(index: number): void {
        if (index === 0) {
            this._notice = '';
            this._soonPicked = null;
        } else {
            // 學府選擇畫面是純函式、每次點選都回呼：連點同一所未開放學府只提示一次（防重入在這裡擋）
            if (this._soonPicked === index) return;
            this._soonPicked = index;
            const names = ['', 'youzhou', 'jiangdong', 'luoyang', 'longzhong'];
            const name = academyTextOf(this._lookup, `${K}name.${names[index]}`);
            this._notice = this._t('soon_toast', name);
            this._deps.toast(this._notice);
        }
        this._refreshEnroll();
    }

    public cycleEnrollMode(): void {
        this._controlMode = nextControlMode(this._controlMode);
        this._refreshEnroll();
    }

    /** 目前這位子嗣能不能選課程偏向（家學層級與同校稱號都夠） */
    public courseBiasAvailable(): boolean {
        const child = this._currentChild();
        return !!child && isCourseBiasAvailable(child.houseLearning, child.academyGraduateHistory, AcademyId.YINGCHUAN);
    }

    public cycleCourseBias(): void {
        if (!this.courseBiasAvailable()) return;
        this._courseBias = nextCourseBias(this._courseBias);
        this._refreshEnroll();
    }

    public async cycleMentor(slot: number): Promise<void> {
        if (this._guest) return;
        this._deck = cycleMentorDeckSlot(this._deck ?? preferredMentorDeck(this._candidates, this._ancestorUidSet()), this._candidates, slot, (uid, others) => canAddToDeck(others, uid));
        // 同一武將的另一張已在編組：該卡被跳過，告訴玩家原因
        const others = this._deck.filter((u, i) => i !== slot && u) as string[];
        this._notice = this._candidates.map((c) => c.uid).filter((u) => !others.includes(u)).map((u) => deckBlockedReason(others, u)).find((r) => r !== null) ?? '';
        this._refreshEnroll();
    }

    private _mentorSlots(): number {
        const rules = academyEnrollRules();
        // 祠堂 Lv.4 起多 1 格：沿用祠堂福祉套用函式的判斷，不在這裡重複寫門檻
        const probe = applyClanPrestigeToAcademy(createAcademySnapshot(this._probeAdmission()), this._deps.clanPrestigeTier());
        return rules.mentorSlotsBase + (probe.mentorSlots !== undefined ? 1 : 0);
    }

    private _probeAdmission(): AcademyAdmission {
        return {
            worldSeed: this._worldSeed, clanUuid: this._deps.clanUuid(), childId: 'probe', academyId: AcademyId.YINGCHUAN,
            admissionTurn: this._deps.admissionTurn(), initialStats: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 },
        };
    }

    private _ancestorUidSet(): Set<string> {
        return new Set(this._candidates.filter((c) => isAncestorMentor(c, this._ancestors as Set<string>)).map((c) => c.uid));
    }

    /** 讀可帶入的教官卡：先祖置頂；家中完全沒有教官時由客卿名儒任教 */
    private async _loadMentors(): Promise<void> {
        const child = this._currentChild();
        const locked = new Set(this._deps.lockedMentorIds(child?.id));
        this._mentorArchive = await this._deps.loadMentorCards();
        const owned = this._mentorArchive.filter((c) => !locked.has(c.uid));
        const roster = this._deps.roster() as unknown as LineageGeneral[];
        const self = child ? roster.find((g) => g.id === child.id) : undefined;
        this._ancestors = self ? ancestorIdsOf(self, roster, owned) : new Set<string>();
        this._guest = owned.length === 0 && child !== null;
        this._candidates = this._guest && child ? [guestScholarMentorCard(child.id)] : ancestorMentorsFirst(owned, this._ancestors as Set<string>);
        const base = this._deck ? sanitizeMentorDeck(this._deck, this._candidates) : preferredMentorDeck(this._candidates, this._ancestorUidSet());
        this._deck = base.every((uid) => uid === null) ? preferredMentorDeck(this._candidates, this._ancestorUidSet()) : base;
    }

    /**
     * 本次上場的支援卡（教官槽位裡 uid 帶支援卡前綴者）。
     * bondKey 用入學時寫進教官槽的 generalId（與 _buildSnapshot 同一算法），一起訓練累積的羈絆才推得動事件鏈（PROG-2-12504）。
     */
    private _supportBondMentors(): SupportBondMentor[] {
        const ancestors = this._ancestors as Set<string>;
        return this._chosenMentors()
            .map((c, i) => ({ c, i }))
            .filter(({ c }) => c.uid.startsWith(SUPPORT_MENTOR_UID_PREFIX))
            .map(({ c, i }) => ({ cardId: c.uid.slice(SUPPORT_MENTOR_UID_PREFIX.length), bondKey: this._mentorDef(c, i, ancestors).generalId }));
    }

    private _chosenMentors(): MentorCard[] {
        const slots = this._mentorSlots();
        const deck = (this._deck ?? preferredMentorDeck(this._candidates, this._ancestorUidSet())).map((uid, i) => (i < slots ? uid : null));
        return mentorDeckCards(deck, this._candidates);
    }

    /** 擋住入學的原因（培育畫面同一套白話），不把原因代碼給玩家看 */
    private _blockReasonText(child: AcademyChildLike): string {
        return this._blockReasons(child).map((r) => BLOCK_REASON_TEXT[r as NurtureBlockReason] ?? r).join('、');
    }

    private _blockReasons(child: AcademyChildLike): string[] {
        // 培育畢業、還沒念學府的：「已畢業」不擋入學
        const waiting = awaitsAcademy(child as unknown as GeneralConfig);
        return this._deps.nurtureBlockReasons(child.id)
            .filter((r) => ENROLL_BLOCKING_REASONS.indexOf(r) >= 0 && !(waiting && r === 'already-graduated'));
    }

    /** 入學資格（不含入學令與教官數量）：回傳還差幾年與其他擋因 */
    public eligibility(child: AcademyChildLike): { yearsShort: number; blocked: boolean } {
        const age = checkEnrollAge(child.age ?? 0);
        return { yearsShort: age.yearsShort, blocked: this._blockReasons(child).length > 0 };
    }

    private _enrollModel(): EnrollViewModel {
        const list = this.enrollChildren();
        const child = this._currentChild();
        const elig = child ? this.eligibility(child) : { yearsShort: 0, blocked: true };
        const chosen = this._chosenMentors();
        const slots = this._mentorSlots();
        const tokens = this._deps.tokensLeft();
        const needToken = !!child && elig.yearsShort === 0 && tokens <= 0;
        const blockReason = child ? enrollBlockReason({ age: child.age ?? 0, tokens, mentorCount: chosen.length }) : null;
        const governing = !!child && this._deps.isGovernor?.(child.id) === true;
        const blockNotice = governing ? this._t('enroll.err.governor')
            : blockReason === 'too_young' ? this._t('enroll.err.too_young', elig.yearsShort)
            : blockReason === 'no_token' ? this._t('enroll.need_token_next_season')
            : blockReason === 'no_mentor' ? this._t('enroll.err.no_mentor')
            : child && elig.blocked ? this._t('enroll.err.failed', this._blockReasonText(child)) : '';
        const mentors = Array.from({ length: slots }, (_, i) => {
            const card = chosen[i];
            return { name: card ? card.name : null, isAncestor: card ? isAncestorMentor(card, this._ancestors as Set<string>) : false };
        });
        return {
            childCount: list.length,
            child: child ? {
                id: child.id, name: child.name, age: Math.floor(child.age ?? 0),
                stats: { str: child.str ?? 0, lea: child.lea ?? 0, int: child.int ?? 0, pol: child.pol ?? 0, cha: child.cha ?? 0 },
            } : null,
            childIndex: this._childIndex,
            yearsShort: elig.yearsShort,
            ancestorRecommended: !!child && elig.yearsShort === 0 && shouldRecommendAncestor(child.age ?? 0),
            mentorSlots: slots,
            mentors,
            legacyHints: child
                ? legacyHintTacticIds(this._deps.parentTactics?.(child.id) ?? [], child.id)
                    .map((id) => this._deps.tacticName?.(id)).filter((n): n is string => !!n)
                : [],
            guestTeaching: this._guest,
            controlMode: this._controlMode,
            courseBias: { available: this.courseBiasAvailable(), stat: this._courseBias },
            tokens,
            needToken,
            notice: this._notice || blockNotice,
            canEnroll: !!child && elig.yearsShort === 0 && !elig.blocked && tokens > 0 && chosen.length > 0 && !this._deps.isActive() && !governing,
            prepUpcoming: list.length === 0 ? this.prepUpcomingStudents() : undefined,
        };
    }

    private _refreshEnroll(): void {
        if (!this._enrollHost) return;
        this._deps.apply(this._enrollHost, enrollView(this._enrollModel(), this._lookup));
        this._deps.enrollPage?.(this._enrollHost, () => this._enrollPageData(), (buttonId) => {
            this._enrollBindings.find((b) => b.buttonId === buttonId)?.handler();
        });
    }

    private _enrollBindings: AcademyButtonBinding[] = [];

    /** 直式入學畫面的資料：按鈕狀態與文字沿用 enrollView，另帶學員立繪與教官頭像欄位 */
    private _enrollPageData(): AcademyEnrollPageData {
        const vm = this._enrollModel();
        const child = this._currentChild();
        const chosen = this._chosenMentors();
        return {
            view: enrollView(vm, this._lookup),
            vm,
            student: child ? { artId: child.portraitKey?.trim() || child.id, gender: child.gender, age: child.age } : null,
            mentorArt: Array.from({ length: vm.mentorSlots }, (_, i) => {
                const card = chosen[i];
                if (!card?.sourceGeneralId) return null;
                const snapshot = card.generalSnapshot as { rarityTier?: string; gender?: string } | undefined;
                return { generalId: card.sourceGeneralId, rarityTier: snapshot?.rarityTier, gender: snapshot?.gender, stars: card.stars };
            }),
        };
    }

    /**
     * 入學：建快照 → 套祠堂與先祖傳承 → 指派教官 → 扣入學令 → 寫入並落盤；落盤失敗全部還原。
     * qa 只給 debug.fastForward 的偵錯入口（PROG-2-9192）：略過年齡與入學令檢查，其餘照走；玩家按鈕一律不帶。
     */
    public async enroll(opts: { qa?: boolean } = {}): Promise<boolean> {
        if (this._busy) return false;
        const child = this._currentChild();
        if (!child) { this._failEnroll(this._t('enroll.err.no_child')); return false; }
        if (this._deps.isActive()) { this._failEnroll(this._t('enroll.err.active')); return false; }
        const elig = this.eligibility(child);
        if (elig.yearsShort > 0 && !opts.qa) { this._failEnroll(this._t('enroll.err.too_young', elig.yearsShort)); return false; }
        if (this._deps.isGovernor?.(child.id)) { this._failEnroll(this._t('enroll.err.governor')); return false; }
        if (elig.blocked) { this._failEnroll(this._t('enroll.err.failed', this._blockReasonText(child))); return false; }
        const cards = this._chosenMentors();
        if (cards.length === 0) { this._failEnroll(this._t('enroll.err.no_mentor')); return false; }
        // 同一武將兩張（舊存檔或預設編組）：不自動刪，有編組就開編組讓玩家換掉一張；沒有編組就擋下並提示
        if (!opts.qa && findDeckDuplicatePersons(cards.map((c) => c.sourceGeneralId)).length > 0) {
            if (this.openSupportFormation()) return false;
            this._failEnroll(this._t('enroll.err.duplicate_person'));
            return false;
        }
        // 入學前先過支援編組（#3921）：有接編組才攔，確定後由 confirmSupportFormation 再呼叫一次入學
        // 第一次入學沒得挑（沒借過、沒編過）：直接用目前教官入學
        if (!opts.qa && !this._formationConfirmed && !this._deps.firstAdmission?.() && this.openSupportFormation()) return false;
        // 先佔住 busy 再等扣令（扣令是非同步命令），避免連點重複入學
        this._busy = true;
        let tokenTaken = false;
        // 紀錄已落盤＝入學成立，之後的錯誤不得退令（否則有紀錄卻沒扣令）
        let committed = false;
        // 扣令→開任務→寫紀錄之間別處要求的存檔先壓住
        const release = this._deps.holdActionSaves?.({ passCommandWrites: true });
        try {
            if (!opts.qa) {
                if (!(await this._deps.consumeToken())) { this._failEnroll(this._t('enroll.err.no_token')); return false; }
                tokenTaken = true;
            }
            this._worldSeed = await this._deps.api.issueSeed();
            // 先開學府任務（占用由任務框架登記，孩子忙碌時在這裡被擋下）；落盤失敗再撤回
            const qid = await this._deps.api.acceptTask(child.id, `academy:enroll:${child.id}:${this._deps.admissionTurn()}:${Date.now().toString(36)}`);
            const trial = this._deps.trialEnroll?.bonusFor(child.id) ?? null;
            const snapshot = this._buildSnapshot(child, cards, trial);
            this._manager.begin(snapshot);
            // 新入學：新手引導從頭開始（舊存檔缺值視為全部完成，不會被這裡影響）
            const fresh = this._store.read();
            // 第一次入學：阿米的歡迎放台詞列，不另開要按掉的框
            const welcome = this._deps.firstAdmission?.() ? ACADEMY_GUIDE_STEPS.find((step) => step.id === 'welcome') : undefined;
            if (fresh) {
                const committed = welcome ? { ...fresh.committed, academyGuide: markAcademyGuideStepSeen(readAcademyGuideProgress(fresh.committed.academyGuide), welcome.id) } : fresh.committed;
                this._store.write({ ...fresh, committed, onboardingDone: createNewOnboardingDone() });
            }
            try {
                await this._deps.api.saveRecord(this._store.read());
                committed = true;
                // 落盤成功才兌現歷練加成：失敗的入學不消耗（見 enroll 的 catch / 落盤失敗分支）
                if (trial) this._deps.trialEnroll?.consume(child.id);
                await release?.();
                this._qid = qid;
            } catch {
                this._store.replace(null);
                try { await this._deps.api.abandonTask(qid); } catch { /* 任務殘留由下次入學前的 syncTask 對齊 */ }
                await this._deps.refundToken();
                tokenTaken = false;
                this._failEnroll(this._t('enroll.err.save'));
                return false;
            }
            this._resetPrayer();
            this._notice = '';
            this._mode = 'idle';
            this._settle = null;
            this._picked = [];
            this._line = '';
            await this._sayLine({ kind: 'enroll' });
            if (welcome) { this._line = guideTextOf(this._lookup, welcome.bodyKey, welcome.zhTW.body); this._lineSpeaker = 'ami'; }
            const doneText = this._t('enroll.done', child.name, academyNameOf(this._lookup, AcademyId.YINGCHUAN));
            this._deps.toast(trial && trial.total > 0 ? `${doneText}；${this._t('enroll.trial_bonus', child.name, trial.total)}` : doneText, 1.5);
            const enrolled = this._snapshot();
            if (enrolled) this._reportTermTheme({ ...enrolled, termThemeId: undefined }, enrolled);
            this._deps.onChanged?.();
        } catch (err) {
            if (!committed) {
                this._store.replace(null);
                if (tokenTaken) await this._deps.refundToken();
                this._failEnroll(this._failText(err, 'enroll.err.failed'));
                return false;
            }
            console.warn('[AcademyFlow] 入學已成立，後續畫面處理失敗', err);
        } finally {
            await release?.();
            this._busy = false;
        }
        await this.openSession();
        return true;
    }

    /** 把快取裡的紀錄寫到權威端（save.write）；失敗要丟錯 */
    private async _advanceTask(before: Readonly<AcademyStateSnapshot>): Promise<void> {
        if (!this._qid) this._qid = (await this._deps.api.syncTask(before.childId, completedTurnsOf(before))).qid;
        await this._deps.api.advanceTurn(this._qid, completedTurnsOf(before));
    }

    private async _persist(): Promise<void> {
        await this._deps.api.saveRecord(this._store.read());
        this._unsaved = false;
    }

    /** 不影響動作結果的落盤（確認結算、補寫恢復狀態）：失敗不擋流程，記下待補 */
    private async _persistQuiet(): Promise<void> {
        try { await this._persist(); } catch { this._unsaved = true; }
    }

    /**
     * 失敗訊息給玩家看的文字：規則擋下（AcademyActionError，白話原因）照原句帶出；
     * 其他例外（網路、存檔、程式錯誤）不露出例外字串，改顯示通用說法並把原因記進主控台。
     */
    private _failText(err: unknown, key: 'sess.err.action' | 'enroll.err.failed'): string {
        // 被清談／事件擋住：講白話「請先完成清談或事件」，不顯示「操作失敗」
        if (err instanceof AcademyActionError && err.message.startsWith('須先完成學府專屬互動')) return this._t('sess.blocked');
        // 打斷點未處理：訊息帶英文列舉，改用現成的「請先完成清談或事件」
        if (err instanceof AcademyActionError && err.message.startsWith('尚有待處理的打斷點')) return this._t('sess.blocked');
        // 帶內部代號的規則訊息不照抄給玩家
        if (err instanceof AcademyActionError) {
            const reason = playerErrorText(err, '');
            if (reason) return this._t(key, reason);
        }
        console.warn('[AcademyFlow] 操作失敗', err);
        // 人正被別的事占用（大廳任務、傭兵、待產等）：講原因，不顯示籠統錯誤
        if (err instanceof Error && err.message.startsWith('E330 ')) {
            return this._t(key, domesticMainText(this._lookup as DomesticLookup, 'ui.domestic.pick.status.occupied'));
        }
        return this._t('sess.err.generic');
    }

    private _failEnroll(message: string): void {
        this._notice = message;
        this._deps.toast(message);
        this._refreshEnroll();
    }

    private _buildSnapshot(child: AcademyChildLike, cards: readonly MentorCard[], trial: TrialEnrollBonus | null = null): AcademyStateSnapshot {
        const childOrigin = this._deps.childOrigin?.(child.id) ?? null;
        const originTalent = applyOriginTalent({ str: child.str ?? 0, lea: child.lea ?? 0, int: child.int ?? 0, pol: child.pol ?? 0, cha: child.cha ?? 0 }, childOrigin);
        const admission: AcademyAdmission = {
            worldSeed: this._worldSeed, clanUuid: this._deps.clanUuid(), childId: child.id, academyId: AcademyId.YINGCHUAN,
            admissionTurn: this._deps.admissionTurn(), controlMode: this._controlMode,
            // 出身天賦（#4238）：開局五維套用出身加減；出身依傳承專家裁決（見 deps.childOrigin），取不到就沒有天賦
            initialStats: trial ? applyTrialEnrollBonus(originTalent.stats, trial) : originTalent.stats,
            childOrigin: childOrigin,
            // 校內事件（PROG-2-11179）：入學年齡；出身為 null 時孤兒向事件不抽
            childAge: Math.floor(child.age ?? 0),
            eventChains: true,
            termThemes: true,
            gamble: true,
            breakthrough: true,
            hiddenEvents: true,
            hintTacticIds: hintCandidatesFromCards(cards),
            // 傳承提示：父母已學戰法轉成起手提示（奧義不傳、同一孩子結果固定）
            legacyHintTacticIds: legacyHintTacticIds(this._deps.parentTactics?.(child.id) ?? [], child.id),
        };
        let snap = applyClanPrestigeToAcademy(createAcademySnapshot(admission, YINGCHUAN_GIMMICK), this._deps.clanPrestigeTier());
        snap.mentorSlots = this._mentorSlots();
        // 出身天賦：額外技能提示數，加在第一個提示候選戰法上
        const firstHint = admission.hintTacticIds?.[0];
        if (firstHint && originTalent.perks.skillHintCount > 0) snap.academyHintCounts = { ...(snap.academyHintCounts ?? {}), [firstHint]: (snap.academyHintCounts?.[firstHint] ?? 0) + originTalent.perks.skillHintCount };
        if (this._courseBias && this.courseBiasAvailable()) snap.courseBiasStat = this._courseBias;
        const ancestors = this._ancestors as Set<string>;
        const legends: ILegendaryMentorCard[] = cards.filter((c) => isAncestorMentor(c, ancestors))
            .map((c) => extractLegendaryMentor(c, { isBloodline: true }));
        if (legends.length > 0) snap = attachLegacySupport(snap, legends);
        // 先祖遺風看血緣，不看有沒有帶先祖教官
        snap = attachAncestralStars(snap, computeAncestralStars(child.id, (id) => this._ancestorRecord(id)));
        const defs: YingchuanMentorDef[] = cards.map((card, i) => this._mentorDef(card, i, ancestors));
        snap = attachAcademyLineageBurst(snap, this._lineageBurstOf(child, cards));
        // 屆次傳承：旗標預設關；開啟時只加心情與最高羈絆教官的起始羈絆
        return applyLastGraduateToSnapshot(assignYingchuanMentors(snap, defs), this._deps.lastGraduate?.());
    }

    /** 傳承爆發輸入：真傳承師（客卿不算）與先祖名冊；沒有傳承資料回傳 undefined，這一局不爆發 */
    private _lineageBurstOf(child: AcademyChildLike, cards: readonly MentorCard[]): AcademyLineageBurstInput | undefined {
        const teacherCards = cards.filter((c) => !isGuestMentorCard(c));
        const teachers: AcademyBurstSourceLike[] = teacherCards.map((c) => ({ sourceId: c.sourceGeneralId, stats: burstStatsOf(c.generalSnapshot) }));
        const teacherIds = new Set(teacherCards.map((c) => c.sourceGeneralId));
        const ancestors = this._ancestors as Set<string>;
        const roster = this._deps.roster() as unknown as LineageGeneral[];
        const grands: AcademyBurstSourceLike[] = roster
            .filter((g) => ancestors.has(g.id) && !teacherIds.has(g.id))
            .map((g) => ({ sourceId: g.id, stats: g.stats ?? {} }));
        return buildAcademyLineageBurst({ teachers, grands, worldSeed: this._worldSeed, childId: child.id, admissionTurn: this._deps.admissionTurn() });
    }

    /** 祖位資料：名冊優先，缺的欄位用教官卡上的武將快照補 */
    private _ancestorRecord(id: string): AncestorRecord | undefined {
        const live = this._deps.roster().find((g) => g.id === id) as AncestorRecord | undefined;
        const kept = this._mentorArchive.find((c) => c.sourceGeneralId === id)?.generalSnapshot as unknown as AncestorRecord | undefined;
        if (!live || !kept) return live ?? kept;
        return { fatherId: live.fatherId ?? kept.fatherId, motherId: live.motherId ?? kept.motherId, genes: live.genes ?? kept.genes };
    }

    /** 教官卡 → 潁川教官；卡片沒有傳授戰法（例如客卿）時，依序借用規格點名教官的系別與戰法 */
    private _mentorDef(card: MentorCard, index: number, ancestors: ReadonlySet<string>): YingchuanMentorDef {
        const legend = extractLegendaryMentor(card, { isBloodline: ancestors.has(card.sourceGeneralId) });
        // 專長課取武將最高屬性、稀有度取支援卡（PROG-2-11258）
        const traits = { specialty: topTwoLegacyStats(card.generalSnapshot)[0], rarity: academyMentorRarityOf(card.support?.rarity) };
        const def = legendaryMentorToYingchuan(legend);
        if (def) return { ...def, ...traits };
        const fallback = YINGCHUAN_MENTOR_CATALOG[index % YINGCHUAN_MENTOR_CATALOG.length];
        return { generalId: legend.mentorId, name: card.name, category: fallback.category, signatureTactic: fallback.signatureTactic, initialBond: legend.initialAffinity, ...traits };
    }

    // ── 修業 ────────────────────────────────────────────

    private _snapshot(): AcademyStateSnapshot | null {
        // 唯讀參照（不深拷貝）：呼叫端只讀、不改寫；要改寫的路徑自己用 read()
        return this._store.peek()?.committed ?? null;
    }

    private _modeOf(snap: Readonly<AcademyStateSnapshot>): AcademySessionMode {
        if (snap.graduated) return 'graduated';
        return snap.pendingInterrupt ? 'interrupt' : 'idle';
    }

    /** 進入（或回到）修業畫面：未確認的結算由 recover() 帶回，進度停在同一回合 */
    public async openSession(): Promise<void> {
        if (!this._mounted) return;
        const record = this._store.read();
        if (!record) { this._deps.toast(this._t('lobby.resume_toast')); return; }
        this._busy = true;
        try {
            this._picked = [];
            this._notice = '';
            this._settle = null;
            // 任務與紀錄對齊（舊存檔補開、暫離恢復）；任務服務出錯不擋修業畫面，下一次動作會再報錯
            try {
                this._qid = (await this._deps.api.syncTask(record.committed.childId, completedTurnsOf(record.committed))).qid;
            } catch (err) {
                this._qid = null;
                this._notice = this._failText(err, 'sess.err.action');
            }
            if (!record.acknowledged && record.before) {
                const recovered = this._manager.recover();
                const settle = settleOf(record.before, record.committed, true);
                settle.crashWarning = recovered?.warning ? (recovered.snapshot.sessionCrashCounter) : 0;
                this._settle = settle;
                this._mode = 'settling';
                await this._persistQuiet();
            } else {
                this._mode = this._modeOf(record.committed);
            }
        } finally {
            this._busy = false;
        }
        if (this._enrollHost) this._enrollHost.node.active = false;
        this._sessionOpen = true;
        this._letterHeldTurn = null;
        // 升學堂發生在別的畫面（學堂設施）；回到修業畫面時發現等級變高才說台詞
        const level = record.committed.facilityLevel ?? 0;
        const levelUp = this._facilityLevelSeen !== null && level > this._facilityLevelSeen;
        this._facilityLevelSeen = level;
        if (levelUp) await this._sayLine({ kind: 'hall_upgrade' });
        else if (!this._line) await this._sayIdleLine();
        this._maybePromptSummerCamp();
        this._refreshSession();
        this._refreshInterrupt();
        this._maybeOpenTacticReplace();
        void this._makeUpFestival();
    }

    /** 外出／療養入口：只在可操作的回合打開選單（outingwire） */
    public openOuting(): void {
        this._declineArmed = null;
        if (this._mode !== 'idle' || this._busy || !this._snapshot()) return;
        this._outingOpen = true;
        this._markOnboarding('outing');
        this._refreshSession();
    }

    public closeOuting(): void {
        this._outingOpen = false;
        this._refreshSession();
    }

    /**
     * 選單某一列：能去才會執行（判定沿用 pickAcademyOutingMenuItem）。
     * 去處走 OUTING（選定去處放 selectedOptionId），療養走 RECUPERATE；結果由 act() 統一落盤與收尾。
     */
    public async pickOuting(index: number): Promise<void> {
        const snap = this._snapshot();
        if (!this._outingOpen || !snap) return;
        const id = ACADEMY_OUTING_MENU_ITEM_IDS[index];
        if (id === undefined) return;
        // 庭園開放判定與畫面共用 isTutorBondUnlocked：教官羈絆達門檻就開，沒達標走回合保底
        const model = buildAcademyOutingMenuModel(snap, { tutorBondUnlocked: isTutorBondUnlocked(snap, academyTutorBonds(snap)) });
        pickAcademyOutingMenuItem(model, id, (picked: AcademyOutingMenuPickId) => { void this._commitOuting(picked); });
    }

    /**
     * 外出前把相遇候選名單寫進快照（沿用既有欄位 outingEncounterCandidates，不新增存檔欄位），
     * 並標記未落盤；act() 會先落盤再送權威端，兩邊用同一份名單與同一個種子抽，重播一致。
     */
    private _writeOutingCandidates(): void {
        if (!ACADEMY_MOOD_STAGES.enabled) return; // 五段心情旗標關閉時外出相遇維持 v13 行為（不寫候選名單）
        const record = this._store.read();
        if (!record) return;
        const snap = record.committed;
        const child = this._deps.roster().find((g) => g.id === snap.childId);
        const candidates = buildAcademyOutingCandidates({
            selfId: snap.childId,
            roster: this._deps.roster(),
            rivalIds: child?.rivalIds ?? [],
            lookup: this._deps.generalLookup,
        });
        const old = snap.outingEncounterCandidates ?? [];
        if (old.length === candidates.length && old.every((id, i) => id === candidates[i])) return;
        this._store.replace({ ...record, committed: { ...snap, outingEncounterCandidates: candidates } });
        this._unsaved = true;
    }

    private async _commitOuting(id: AcademyOutingMenuPickId): Promise<void> {
        this._outingOpen = false;
        if (id !== 'recuperate') this._writeOutingCandidates();
        await this.act(id === 'recuperate'
            ? { actionType: 'RECUPERATE' }
            : { actionType: 'OUTING', selectedOptionId: id });
    }

    /** 夏訓入口鈕：打開方針選擇（flowwire 接 #3890） */
    public openSummerSelect(): void {
        this._declineArmed = null;
        if (this._mode !== 'idle' || this._busy || !this._snapshot()) return;
        this._summerSelectOpen = true;
        this._markOnboarding('summer');
        this._refreshSession();
    }

    public closeSummerSelect(): void {
        this._summerSelectOpen = false;
        this._flushPendingReview();
        this._refreshSession();
    }

    /** 方針選擇某一列：能開始才會開始夏訓（判定沿用 pickAcademySummerCampSelectItem） */
    public async pickSummerPolicy(index: number): Promise<boolean> {
        const snap = this._snapshot();
        if (!this._summerSelectOpen || !snap) return false;
        const model = academySummerSelectModel(snap);
        const id = model.items[index]?.id;
        let picked: AcademySummerCampPolicy | null = null;
        if (id === undefined || !pickAcademySummerCampSelectItem(model, id, (p) => { picked = p; }) || picked === null) return false;
        return this.startSummerCamp(picked);
    }

    /**
     * 夏訓窗口（第 19～23 回合）有方針可以開始時，主畫面自動跳出方針選擇；同一回合只跳一次。
     * 其他面板（外出、商店、祈禱結果）開著時先不跳。
     */
    private _maybePromptSummerCamp(): void {
        const snap = this._snapshot();
        if (!snap || this._mode !== 'idle' || snap.graduated || this._summerSelectOpen) return;
        if (this._outingOpen || this._shop || this._prayer) return;
        if (this._summerPromptTurn === snap.currentTurn) return;
        if (!academySummerSelectModel(snap).items.some((item) => item.enabled)) return;
        this._summerPromptTurn = snap.currentTurn;
        this._summerSelectOpen = true;
    }

    /** 入學令不足：收起入學畫面，請大廳打開商城（商城關閉後由大廳呼叫 returnFromShop 回到入學畫面） */
    public openShopFromEnroll(): void {
        if (this._enrollHost) this._enrollHost.node.active = false;
        this._deps.openShop?.();
    }

    /** 商城關閉後回到入學畫面；張數與入學鈕狀態重新讀取 */
    public async returnFromShop(): Promise<void> {
        await this.openEnroll();
    }

    /** 學識點商店入口（flowwire 接 #3871）：打開停在買戰法第一頁 */
    public openShop(): void {
        this._declineArmed = null;
        if (this._mode !== 'idle' || this._busy || !this._snapshot()) return;
        this._shop = { tab: 'tactic', page: 0 };
        this._markOnboarding('shop');
        this._refreshSession();
    }

    /** 商店的頁籤、翻頁、關閉；購買邏輯另卡接線，學習／升級鈕不綁點擊 */
    public tapShop(nodeId: string): void {
        const snap = this._snapshot();
        const shop = this._shop;
        if (!snap || !shop) return;
        let bought: KnowledgeShopBuyPayload | null = null;
        let upgraded: string | null = null;
        dispatchKnowledgeShopTap(nodeId, academyShopViewModel(snap, shop.tab, shop.page, this._ownedTactics(snap.childId)), {
            onBuy: (payload) => { bought = payload; },
            onUpgrade: (payload) => { upgraded = payload.facilityId; },
            onPendingReplace: (pending) => { this._openShopReplace(nodeId, pending); },
            onTab: (tab) => { this._shop = { tab, page: 0 }; },
            onPage: (page) => { this._shop = { tab: shop.tab, page }; },
            onClose: () => { this._shop = null; },
        });
        if (bought) this._applyShopBuy(bought);
        if (upgraded !== null) this._applyShopUpgrade(upgraded);
        this._refreshSession();
    }

    private _ownedTactics(childId: string): readonly string[] {
        return this._deps.roster().find((g) => g.id === childId)?.learnedTactics ?? [];
    }

    /** 商店畫面要的狀態：頁籤、頁碼，加上這位武將名冊已會的戰法 */
    private _shopView(childId: string): { tab: KnowledgeShopTab; page: number; ownedIds: readonly string[] } | null {
        return this._shop ? { ...this._shop, ownedIds: this._ownedTactics(childId) } : null;
    }

    /** 升學堂一級：扣學識點、facilityLevel +1（既有欄位）並落盤；點數不足或已滿級不動 */
    private _applyShopUpgrade(facilityId: string): void {
        const record = this._store.read();
        if (!record) return;
        const state = createKnowledgeShopState(readSnapshotKnowledgeLedger(record.committed), record.committed.facilityLevel ?? 0);
        const res = upgradeHall(state, { turn: record.committed.currentTurn, facilityId });
        if (!res.ok) return;
        this._store.replace({ ...record, committed: { ...record.committed, knowledgeLedger: res.state.ledger, facilityLevel: res.state.facilityLevel } });
        this._deps.toast(this._t('shop.upgraded', res.state.facilityLevel, res.price));
        void this._persistQuiet();
    }

    /** 買戰法成功：把帳本、已學戰法、速學／敏學狀態寫回快照並落盤；速學升級時提示 */
    private _applyShopBuy(bought: KnowledgeShopBuyPayload): void {
        const record = this._store.read();
        const after = bought.stateAfter;
        if (!record || !after) return;
        const before = record.committed.quickLearn?.tier ?? 'NONE';
        const next = {
            ...record.committed,
            knowledgeLedger: after.ledger,
            learnedTactics: [...after.learnedTactics],
            quickLearn: bought.quickLearnAfter ?? record.committed.quickLearn,
        };
        this._store.replace({ ...record, committed: next });
        const tier = next.quickLearn?.tier ?? 'NONE';
        const name = this._deps.tacticName?.(bought.tacticId) ?? unnamedTacticName(bought.tacticId);
        this._deps.toast(this._t('shop.bought', name, bought.price));
        if (tier !== before && tier !== 'NONE') this._deps.toast(this._t('shop.quick_up', this._t(`shop.quick_tier.${tier}`)));
        void this._persistQuiet();
    }

    /**
     * 開始夏訓（PROG-2-11584）：第 19～23 回合由方針選擇畫面呼叫引擎 startAcademySummerCamp。
     * 窗口、精力、重入都由引擎判斷；不合條件或落盤失敗就提示並維持原狀。
     */
    public async startSummerCamp(policy: AcademySummerCampPolicy = DEFAULT_SUMMER_CAMP_POLICY): Promise<boolean> {
        if (this._busy || this._mode !== 'idle') return false;
        const record = this._store.read();
        if (!record) return false;
        this._busy = true;
        try {
            let next: AcademyStateSnapshot;
            let eventPick: AcademySummerEventPick | null = null;
            try {
                next = startAcademySummerCamp(record.committed, policy);
                // 有彈窗宿主才抽夏訓事件：數值與開始夏訓同一次落盤（夾限在 applyAcademySummerEvent）
                if (this._summerEventHost) {
                    const rootKey = next.inheritSeedHex ?? `${next.clanUuid}|${next.childId}|${next.academyId}`;
                    eventPick = pickAcademySummerEvent(rootKey, next.currentTurn, policy, { mood: clampMood(next.mood), energy: next.energy });
                    next = applyAcademySummerEvent(next, eventPick);
                }
            } catch (err) {
                this._notice = this._failText(err, 'sess.err.action');
                this._deps.toast(this._notice);
                this._refreshSession();
                return false;
            }
            this._store.replace({ ...record, committed: next });
            try {
                await this._persist();
            } catch {
                this._store.replace(record);
                this._notice = this._t('sess.err.save');
                this._deps.toast(this._notice);
                this._refreshSession();
                return false;
            }
            this._notice = '';
            this._summerSelectOpen = false;
            this._flushPendingReview();
            if (eventPick) this._openSummerEvent(eventPick);
            await this._sayLine({ kind: 'summer_camp' });
            this._deps.onChanged?.();
        } finally {
            this._busy = false;
        }
        this._refreshSession();
        return true;
    }

    private _openSummerEvent(pick: AcademySummerEventPick): void {
        const host = this._summerEventHost;
        if (!host) return;
        this._deps.apply(host, academySummerEventPopupView(buildAcademySummerEventPopupModel(pick), this._lookup));
        this._summerEventOpen = true;
        host.node.active = true;
        this._deps.bringToFront(host);
    }

    /** 夏訓事件彈窗的確定鍵：只收起彈窗（數值已在開始夏訓時套用並落盤） */
    public closeSummerEvent(): void {
        const host = this._summerEventHost;
        if (!host || !this._summerEventOpen) return;
        confirmAcademySummerEventPopup(() => {
            this._summerEventOpen = false;
            host.node.active = false;
        });
        this._queueLetter();
    }

    /** 夏訓事件彈窗目前是否顯示 */
    public get summerEventOpen(): boolean {
        return this._summerEventOpen;
    }

    /**
     * 打斷彈窗：mode 為 interrupt 時顯示宿主並套用目前候選與已選項；其餘情況隱藏。
     * 沒掛宿主時不做事，修業畫面的占位框（acInterruptBox）負責顯示。
     */
    private _refreshInterrupt(): void {
        const snap = this._snapshot();
        if (this._refreshPopupHost(snap)) {
            if (this._interruptHost) this._interruptHost.node.active = false;
            return;
        }
        if (this._refreshEventPage(snap)) {
            if (this._interruptHost) this._interruptHost.node.active = false;
            return;
        }
        if (this._mode === 'interrupt' && snap?.pendingInterrupt === 'RESONANCE' && this._presentResonance(snap)) {
            if (this._interruptHost) this._interruptHost.node.active = false;
            return;
        }
        const host = this._interruptHost;
        if (!host) return;
        // 校內事件的選擇由修業畫面的 A／B 按鈕處理（acGimmickBox），不走彈窗宿主；季事件彈窗現已帶兩個選項（PROG-2-11287），照常顯示
        const sessionEvent = snap?.pendingInterrupt === 'SCHOOL_EVENT' || snap?.pendingInterrupt === 'GAMBLE_EVENT';
        if (this._mode !== 'interrupt' || !snap || !snap.pendingInterrupt || sessionEvent) {
            this._interruptPick = null;
            host.node.active = false;
            return;
        }
        if (this._interruptPick !== null && snap.interruptOptions.indexOf(this._interruptPick) < 0) this._interruptPick = null;
        this._deps.apply(host, academyInterruptView({
            kind: snap.pendingInterrupt,
            options: snap.interruptOptions,
            picked: this._interruptPick,
            traitSeeds: snap.legacySupport?.traitSeeds ?? [],
            tacticName: (id) => this._deps.tacticName?.(id),
            seasonEventId: snap.seasonEventPending,
            midtermResult: snap.pendingInterrupt === 'MIDTERM' ? this._midtermResultLine(snap) : null,
        }, this._lookup));
        host.node.active = true;
        this._deps.bringToFront(host);
        // 換特質窗開著時打斷彈窗若重畫，換特質窗仍要蓋在上面
        if (this._replace && this._replaceHost?.node.active) this._raiseReplace();
    }

    /** 開共鳴畫面；收起後照原流程送出「見證」。已經開著回 true，開不了回 false */
    private _presentResonance(snap: Readonly<AcademyStateSnapshot>): boolean {
        const page = this._deps.resonancePage;
        if (!page || this._resonanceFailed) return false;
        const key = `${snap.childId}:${snap.currentTurn}`;
        if (this._resonanceKey === key) return true;
        const shown = page.show(academyResonanceInput(snap, this._deps.roster().find((g) => g.id === snap.childId)?.portraitKey));
        if (!shown) return false;
        this._resonanceKey = key;
        void shown.then(async (dismissed) => {
            if (this._resonanceKey !== key) return;
            if (dismissed) await this.confirmInterrupt();
            this._resonanceKey = null;
            // 送出沒成功：改用原本的打斷彈窗，玩家一定按得到「見證」
            if (dismissed && this._snapshot()?.pendingInterrupt === 'RESONANCE') {
                this._resonanceFailed = true;
                this._refreshInterrupt();
            }
        }).catch((error) => {
            console.error('[AcademyFlow] 共鳴畫面失敗', error);
            this._resonanceKey = null;
            this._resonanceFailed = true;
            this._refreshInterrupt();
        });
        return true;
    }

    private _closeResonance(): void {
        this._resonanceFailed = false;
        if (this._resonanceKey === null) return;
        this._resonanceKey = null;
        this._deps.resonancePage?.close();
    }

    /**
     * 校內事件（點了就結算）與季事件（先點選再確認）的專用畫面：有接 eventPage 且這次打斷是這兩種才接手。
     * 季事件只在打斷模式出現；校內事件在非結算中都可能出現（同修業畫面的 A／B 鈕）。
     */
    private _refreshEventPage(snap: Readonly<AcademyStateSnapshot> | null): boolean {
        const page = this._deps.eventPage;
        const view = this._eventPageViewNow(snap);
        if (!page || !snap || !view) {
            if (this._eventPageShown) page?.hide();
            this._eventPageShown = false;
            return false;
        }
        if (this._interruptPick !== null && snap.interruptOptions.indexOf(this._interruptPick) < 0) this._interruptPick = null;
        let ok = false;
        try {
            ok = page.render(view, (action) => { void this._onEventPageAction(action); }) !== false;
        } catch (error) {
            console.error('[AcademyFlow] 事件頁失敗', error);
        }
        if (!ok) {
            // 保底：讓修業畫面把舊的兩顆鈕畫回來，玩家一定有得選
            this._eventPageFailed = true;
            this._eventPageShown = false;
            page.hide();
            this._refreshSession();
            return false;
        }
        this._eventPageShown = true;
        return true;
    }

    /**
     * 這一刻專用畫面要顯示的內容；不該接手回 null。修業畫面沒開時不接手（快進只跑流程，不能把事件頁蓋在大廳上）。
     * 修業畫面內容（_refreshSession）比專用畫面先算，所以用這個函式判斷是否讓位，不能看上一次有沒有畫出來。
     */
    private _eventPageViewNow(snap: Readonly<AcademyStateSnapshot> | null): AcademyEventPageView | null {
        if (!this._deps.eventPage || this._eventPageFailed || !this._sessionOpen || !snap) return null;
        const season = snap.pendingInterrupt === 'SEASON_EVENT' && this._mode === 'interrupt';
        const school = snap.pendingInterrupt === 'SCHOOL_EVENT' && this._mode !== 'settling';
        if (!season && !school) return null;
        const child = this._deps.roster().find((g) => g.id === snap.childId);
        const artId = child?.portraitKey?.trim() || snap.childId;
        const target = { gender: child?.gender, age: child?.age };
        const view = academyEventPageViewOf(snap, this._lookup, this._interruptPick, studentHeroOf(artId, target), studentShadowOf(target));
        return view ? { ...view, studentName: child?.name ?? '', studentHead: studentHeadOf(artId) } : null;
    }

    /** 專用畫面的按鈕：校內事件 opt0／opt1／opt2 直接結算該選項（同 A／B 鈕）；季事件 opt 先點選、confirm 再結算（同打斷彈窗） */
    private async _onEventPageAction(action: AcademyEventPageAction): Promise<void> {
        const snap = this._snapshot();
        if (!snap) return;
        if (snap.pendingInterrupt === 'SCHOOL_EVENT') {
            if (action === 'confirm') return;
            const option = snap.interruptOptions[Number(action.slice(3))];
            if (option !== undefined) await this.resolveInterrupt(option);
            return;
        }
        if (snap.pendingInterrupt === 'SEASON_EVENT') {
            if (action === 'confirm') { await this.confirmInterrupt(); return; }
            if (action !== 'opt2') this.selectInterruptOption(action === 'opt0' ? 0 : 1);
        }
    }

    /** PROG-2-12595：季事件彈窗或期中畫面接手時回 true；未接手（旗標關、沒掛宿主、非這兩種打斷）回 false，走原打斷路徑 */
    private _refreshPopupHost(snap: Readonly<AcademyStateSnapshot> | null): boolean {
        const shown = this._mode === 'interrupt' && !!snap && !!snap.pendingInterrupt;
        if (!shown) this._interruptPick = null;
        const kind: AcademyPopupKind = snap && shown ? academyPopupKind(snap.pendingInterrupt, ACADEMY_POPUP_DEFAULT_FLAGS) : 'interrupt';
        const child = snap ? this._deps.roster().find((g) => g.id === snap.childId) : undefined;
        const eventView = kind === 'event' && snap && this._eventHost
            ? academyEventPopupView(snap, this._lookup, child?.name ?? '', this._eventHelpOpen)
            : null;
        const eventShown = this._eventHost !== null && eventView !== null;
        const midtermShown = kind === 'midterm' && snap !== null && this._midtermHost !== null;
        if (eventShown && this._eventHost && eventView) {
            this._deps.apply(this._eventHost, eventView);
            this._eventHost.node.active = true;
            this._deps.bringToFront(this._eventHost);
        } else if (this._eventHost) {
            this._eventHost.node.active = false;
        }
        if (midtermShown && snap && this._midtermHost) {
            if (this._interruptPick !== null && snap.interruptOptions.indexOf(this._interruptPick) < 0) this._interruptPick = null;
            this._deps.apply(this._midtermHost, academyMidtermPopupView(snap, this._lookup, this._interruptPick));
            this._midtermHost.node.active = true;
            this._deps.bringToFront(this._midtermHost);
        } else if (this._midtermHost) {
            this._midtermHost.node.active = false;
        }
        this._popupActive = eventShown || midtermShown;
        return this._popupActive;
    }

    /** 占位框是否要讓位：有打斷宿主或彈窗／期中畫面接手時為 true */
    private _interruptHosted(): boolean {
        return this._interruptHost !== null || this._popupActive;
    }

    /** PROG-2-12595：季事件彈窗的選項鈕；點了就結算該選項（三選項彈窗沒有確認鈕） */
    public async pickEventPopup(index: number): Promise<void> {
        const snap = this._snapshot();
        if (this._mode !== 'interrupt' || !snap || snap.pendingInterrupt !== 'SEASON_EVENT') return;
        const option = academyEventPickOption(snap.interruptOptions, index);
        if (option === null) return;
        this._eventHelpOpen = false;
        await this.resolveInterrupt(option);
    }

    /** PROG-2-12595：「？」說明鈕，開關季事件彈窗的說明面板 */
    public toggleEventHelp(): void {
        this._eventHelpOpen = !this._eventHelpOpen;
        this._refreshInterrupt();
    }

    private _refreshSession(): void {
        const snap = this._snapshot();
        if (!this._mounted || !snap) return;
        this._queueLetter();
        const child = this._deps.roster().find((g) => g.id === snap.childId);
        const onboardHint = this._onboardingHint(snap);
        const view = sessionView({
            snapshot: snap, childName: child?.name ?? snap.childId, mode: this._mode, settle: this._settle,
            notice: this._notice, pickedCards: this._picked, interruptHosted: this._interruptHosted(), eventPageHosted: this._eventPageViewNow(snap) !== null,
            tacticName: (id) => this._deps.tacticName?.(id),
            guideStep: this._guideStep(snap),
            guideSkipAsk: this._guideSkipAsk,
            highlightId: onboardHint?.highlightButtonId ?? null,
            highlightHintKey: onboardHint?.hintKey ?? null,
            lineText: this._line,
            ledgerOpen: this._ledgerOpen,
            outingOpen: this._outingOpen,
            summerSelectOpen: this._summerSelectOpen,
            shop: this._shopView(snap.childId),
            prayer: this._prayer?.panel ? { view: this._prayer.view, plan: this._prayer.plan } : null,
        }, this._lookup);
        if (this._declineArmed !== null && yingchuanStateOf(snap as AcademyStateSnapshot).pendingCard?.id === this._declineArmed) {
            view.texts.acDeclineLabel = this._t('pendingcard.give_up_confirm');
            view.actives.btnAcDeclineConfirm = true;
        }
        // 新頁（coreux）要的內容跟舊畫面同一份 view 算出，apply 之前先備好，頁面重畫時直接讀
        this._sessionExtra = { tapTrains: this._tapTrains(), ...academySessionExtraOf({
            view,
            stage: stageModel({ snapshot: snap, cards: getAcademyCourseCards(snap), selected: this._selected, mode: this._mode }, this._lookup),
            mode: this._mode,
            trainDeltas: this._mode === 'settling' ? this._trainDeltas : [],
            outingResult: this._outingResultView(),
            mobile: academyMobileDataOf({ snapshot: snap, cards: getAcademyCourseCards(snap), studentName: child?.name ?? snap.childId, studentPortraitKey: child?.portraitKey, studentGender: child?.gender, studentAge: child?.age, lookup: this._lookup }),
        }) };
        this._deps.renderSession(view);
        // 修業頁重畫後，決定視窗仍要蓋在上面
        this._renderDrawGuard();
    }

    /**
     * 執行一個修業動作：先 commit（記憶體），再落盤；落盤失敗就還原存檔紀錄、動作不生效。
     * TRAIN／REST 之後進入結算確認（未確認前離開，下次回來由 recover() 補顯示）；
     * 專屬互動與打斷點沒有結算畫面，直接確認。
     */
    public async act(action: AcademyActionPayload): Promise<boolean> {
        const allowed = this._mode === 'idle' || (action.actionType === 'RESOLVE_INTERRUPT' && this._mode === 'interrupt');
        if (this._busy || !allowed) return false;
        const before = this._store.read();
        if (!before) return false;
        if (this._holdForPendingCard(before, action)) return false;
        this._declineArmed = null;
        this._markOnboardingForAction(action, this._onboardingHint(before.committed));
        this._busy = true;
        this._line = '';
        // 外出、療養沒有結算卡：考試回合的比試頁在這一步做完後直接演
        let rivalAfterStep: AcademyRivalResult | null = null;
        try {
            let next: AcademyStateSnapshot;
            let stepped: AcademyStepOutput;
            const supportBondMentors = this._supportBondMentors();
            try {
                // 先在本機用同一份純規則試算（PROG-2-12700）：規則擋下的動作在推進任務之前就擋掉；
                // 勁敵勝場、支援羈絆事件鏈已在規則裡一起結算（使用者 2026-12-22 選 A）
                stepped = applyAcademyStep(before, { action, supportBondMentors });
                next = stepped.record.committed;
                // 剛處理完打斷彈窗的同一回合不再彈阿米導覽，避免彈窗接連出現（新手 #7）
                if (action.actionType === 'RESOLVE_INTERRUPT') this._guideDismissTurn = next.currentTurn;
            } catch (err) {
                this._notice = this._failText(err, 'sess.err.action');
                this._deps.toast(this._notice);
                this._refreshSession();
                return false;
            }
            // 回合推進走 task.advance（只要這一步用掉回合就推，含外出、療養）；先於送出這一步，失敗時動作不生效，重送冪等
            if (completedTurnsOf(next) > completedTurnsOf(before.committed)) {
                try {
                    await this._advanceTask(before.committed);
                } catch (err) {
                    this._store.replace(before);
                    this._notice = this._failText(err, 'sess.err.action');
                    this._deps.toast(this._notice);
                    this._refreshSession();
                    return false;
                }
            }
            // 這一步送權威端 academy.step：權威端套同一份規則並落盤，以它回的紀錄為準；失敗時權威端維持原狀
            try {
                if (this._unsaved) await this._persist();
                const marks = this._store.read()?.onboardingDone;
                const record = await this._deps.api.step({ action, supportBondMentors });
                // 導覽進度是畫面端狀態、不在命令參數裡：這一步之前剛標的完成步驟補回紀錄，隨後一起落盤
                const marksChanged = !!marks && JSON.stringify(marks) !== JSON.stringify(record.onboardingDone ?? null);
                this._store.replace(marksChanged ? { ...record, onboardingDone: marks } : record);
                if (marksChanged) await this._persistQuiet();
                next = record.committed;
            } catch {
                this._store.replace(before);
                this._notice = this._t('sess.err.save');
                this._deps.toast(this._notice);
                this._refreshSession();
                return false;
            }
            const lesson = academyLessonCompletedOf(before.committed, next, action);
            if (lesson) this._deps.onLessonCompleted?.(lesson);
            for (const step of stepped.bondSteps) this._deps.toast(this._t('bond.toast', academyTextOf(this._lookup, step.titleKey)));
            this._notice = '';
            this._picked = [];
            this._interruptPick = null;
            this._selected = null;
            this._reportInheritDraws(before.committed, next);
            this._reportTermTheme(before.committed, next);
            this._reportMidtermResult(action, before.committed, next);
            this._reportGamble(next);
            this._reportMoodTurn(before.committed, next);
            this._reportHiddenEvent(next);
            this._reportSecretEvent(next);
            this._reportBreakthrough(next);
            if (this._deps.mentorReaction) {
                const said = mentorReactionLineOf(before.committed, next, this._lineLocale());
                if (said) this._deps.toast(said);
            }
            const outingModel = academyOutingResultPopupOf(before.committed, next);
            // 只有「有相遇或特別事件」才跳彈窗；心情升降與其餘外出結果一律用一行浮字帶過（結業彈窗不在此處，照舊）
            if (outingModel) {
                if (academyOutingResultNeedsPopup(outingModel)) this._outingResult = { model: outingModel, helpOpen: false };
                // 每次外出結算都用一行浮字帶過：事件標題＋心情變好／變差（心情不變只顯示標題）
                const title = academyTextOf(this._lookup, outingModel.titleKey);
                const moodKey = academyOutingMoodToastKey(outingModel);
                this._deps.toast(moodKey ? this._t(moodKey, title) : title);
            }
            if (action.actionType === 'TRAIN' || action.actionType === 'REST') {
                this._settle = settleOf(before.committed, next, false);
                this._mode = 'settling';
                this._trainDeltas = action.actionType === 'TRAIN'
                    ? ACADEMY_STAT_KEYS.map((stat) => ({ stat, amount: next.stats[stat] - before.committed.stats[stat] })).filter((d) => d.amount > 0)
                    : [];
            } else {
                rivalAfterStep = rivalResultOf(before.committed, next);
                this._manager.acknowledge();
                await this._persistQuiet();
                this._settle = null;
                this._mode = this._modeOf(next);
                // 打斷點與專屬互動沒有結算畫面，學識點入帳改用提示訊息
                const { pointsBefore, pointsAfter } = academySettlePointsFields(before.committed, next);
                if (pointsAfter > pointsBefore) this._deps.toast(this._t('points_gain', pointsAfter - pointsBefore));
            }
            this._startPrayerIfNew(before.committed, next);
            if (action.actionType === 'TRAIN' || action.actionType === 'REST') {
                const recap = hasAmiArrived() ? amiRecapOf(before.committed.currentTurn, next.stats) : null;
                if (recap) this._deps.toast(this._t('ami_recap', academyTextOf(this._lookup, `ui.academy.ceremony.stat.${recap.topStat}`), recap.turnsToMidterm));
            }
            const lineEvent = this._lineEventOf(action, before.committed, next);
            if (lineEvent) await this._sayLine(lineEvent);
            else await this._sayIdleLine();
            await this._rollKidQuote(action, before.committed, next);
            this._deps.onChanged?.();
        } finally {
            this._busy = false;
        }
        const examSnap = this._snapshot();
        if (rivalAfterStep && examSnap) {
            this._rivalShowing = true;
            try {
                await presentRivalPage(this._deps, rivalAfterStep, examSnap);
            } finally {
                this._rivalShowing = false;
            }
        }
        this._afterStep();
        return true;
    }

    /** 手牌面板的「放棄新牌」：第一次只把鈕換成確認字樣（紅底），再按一次才丟 */
    public async tapDecline(): Promise<void> {
        const snap = this._snapshot();
        const pending = snap ? yingchuanStateOf(snap as AcademyStateSnapshot).pendingCard : null;
        if (this._busy || this._mode !== 'idle' || !pending) return;
        if (this._declineArmed !== pending.id) {
            this._declineArmed = pending.id;
            this._refreshSession();
            return;
        }
        await this.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DECLINE' });
    }

    /**
     * 待收新牌快被蓋掉：原動作先不做，開決定視窗（回 true＝攔下了）。
     * 沒有全螢幕頁可開就只提示，玩家到手牌面板換牌或放棄。
     */
    private _holdForPendingCard(record: NonNullable<ReturnType<AcademyRecordCache['read']>>, action: AcademyActionPayload): boolean {
        if (this._qaRunning || !academyWouldOverwritePendingCard(record, action, this._supportBondMentors())) return false;
        const g = yingchuanStateOf(record.committed);
        if (!this._deps.replacePage) {
            this._deps.toast(this._t('pendingcard.blocked'));
            return true;
        }
        this._drawGuard = { action, cardId: g.pendingCard!.id, confirmGiveUp: false, view: academyPendingCardView(g, this._lookup, false) };
        this._renderDrawGuard();
        return true;
    }

    /** 畫（或抬回最上層）決定視窗；待收牌已經不是那一張就收掉 */
    private _renderDrawGuard(): void {
        const guard = this._drawGuard;
        if (!guard) return;
        const snap = this._snapshot();
        if (this._mode !== 'idle' || !snap || yingchuanStateOf(snap as AcademyStateSnapshot).pendingCard?.id !== guard.cardId) {
            this._closeDrawGuard();
            return;
        }
        this._deps.replacePage?.render(guard.view, (press) => this._pressDrawGuard(guard, press));
    }

    private _closeDrawGuard(): void {
        this._drawGuard = null;
        this._deps.replacePage?.hide();
    }

    /** cancel＝原動作取消、牌保留；giveUp 要按兩次；item<i>＝換掉第 i 張 */
    private _pressDrawGuard(guard: NonNullable<AcademyFlowController<H>['_drawGuard']>, press: string): void {
        if (guard !== this._drawGuard || this._busy) return;
        if (press === 'cancel') {
            this._closeDrawGuard();
            this._refreshSession();
        } else if (press === 'giveUp' && !guard.confirmGiveUp) {
            const snap = this._snapshot();
            if (!snap) return;
            guard.confirmGiveUp = true;
            guard.view = academyPendingCardView(yingchuanStateOf(snap as AcademyStateSnapshot), this._lookup, true);
            this._renderDrawGuard();
        } else if (press === 'giveUp') {
            void this._decideThenResume(guard.action, 'DECLINE');
        } else if (press.startsWith('item')) {
            void this._decideThenResume(guard.action, `DISCARD:${Number(press.slice(4))}`);
        }
    }

    /** 先送玩家的決定，成功才自動接著做原本那個動作 */
    private async _decideThenResume(action: AcademyActionPayload, option: string): Promise<void> {
        this._closeDrawGuard();
        if (await this.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: option })) await this.act(action);
    }

    /**
     * 這一步該說哪一類台詞（PROG-2-11573）：弱冠、夏訓開始優先於一般的訓練與休息；其餘動作不說話。
     * 夏訓開始＝這一步讓回合跨進夏訓起點（回合數取自夏訓設定檔，不寫死）。
     */
    private _lineEventOf(action: AcademyActionPayload, prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): AcademyLineEvent | null {
        if (action.actionType === 'RESOLVE_INTERRUPT' && prev.pendingInterrupt === 'COMING_OF_AGE') return { kind: 'coming_of_age' };
        const campStart = summerCampStartTurn();
        if (!next.graduated && ((prev.currentTurn < campStart && next.currentTurn >= campStart) || (!prev.summerCamp && !!next.summerCamp))) return { kind: 'summer_camp' };
        if ((next.facilityLevel ?? 0) > (prev.facilityLevel ?? 0)) return { kind: 'hall_upgrade' };
        if (bondTotalOf(next) > bondTotalOf(prev)) return { kind: 'mentor_thanks' };
        if (action.actionType === 'TRAIN') {
            const fx = getAcademyLastTrainFx(next);
            return fx ? { kind: fx.failed ? 'training_fail' : 'training_success' } : null;
        }
        if (action.actionType === 'REST') return { kind: 'rest' };
        return null;
    }

    /**
     * 取一句台詞放進修業畫面的泡泡，並把 lineId 記進快照 recentLineIds（最多 8 筆）。
     * 沒接台詞庫、沒有進行中的修業或取不到句時泡泡清空並回 false；不丟錯。
     */
    private async _sayLine(event: AcademyLineEvent): Promise<boolean> {
        this._line = '';
        this._lineSpeaker = undefined;
        const bank = this._deps.lineBank;
        const record = this._store.read();
        if (!bank || !record) return false;
        const snap = record.committed as AcademySnapshotWithLines;
        const recent = snap.recentLineIds ?? [];
        const personality = this._deps.studentPersonality?.(snap.childId) ?? '';
        const locale = this._lineLocale();
        let pick = selectAcademyLine(bank, event, personality, { locale, lastLineId: recent.length > 0 ? recent[recent.length - 1] : null });
        // 撞到最近講過的句子就重取；整池都講過時挑最久沒講的那句
        const rank = (p: typeof pick): number => Math.max(this._spoken.lastIndexOf(p.text), p.lineId ? recent.indexOf(p.lineId) : -1);
        let next = pick;
        for (let i = 0; i < LINE_RETRY_LIMIT && next.lineId && rank(pick) >= 0; i++) {
            next = selectAcademyLine(bank, event, personality, { locale, lastLineId: next.lineId });
            if (next.text && rank(next) < rank(pick)) pick = next;
        }
        // 學員未滿 18（或年齡不明）不講標記句
        if (!pick.text || isLineBlockedFor(snap.childId, pick.text)) return false;
        this._line = pick.text;
        this._lineKind = event.kind;
        this._spoken = [...this._spoken.filter((s) => s !== pick.text), pick.text].slice(-SPOKEN_TEXT_LIMIT);
        if (pick.lineId) {
            snap.recentLineIds = [...recent.filter((id) => id !== pick.lineId), pick.lineId].slice(-RECENT_LINE_LIMIT);
            this._store.replace(record);
            await this._persistQuiet();
        }
        return true;
    }

    /** 待機時的一句：依心情與精力挑情境，讓每回合的修業畫面都有對話泡 */
    private async _sayIdleLine(): Promise<void> {
        const snap = this._snapshot();
        if (this._mode !== 'idle' || !snap || snap.graduated) return;
        const tired = snap.energy < (snap.energyMax ?? ACADEMY_ENERGY_MAX) * 0.3;
        if (isMoodLowTier(snap.mood)) await this._sayLine({ kind: 'mood', state: 'low' });
        else if (tired) await this._sayLine({ kind: 'fatigue', level: 'warn' });
        else await this._sayLine({ kind: 'mood', state: 'excellent' });
    }

    /** 台詞語系：宿主給的目前語系，不在台詞庫支援範圍就用繁中 */
    /** 新的一季換了校訓：跳一則提示（校訓名與開學致詞）；沒開校訓或沒換就不說 */
    private _reportTermTheme(prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): void {
        if (!next.termThemeId || next.termThemeId === prev.termThemeId) return;
        const lang = this._lineLocale();
        this._deps.toast(`${termThemeName(next.termThemeId, lang)}：${termThemeOpening(next.termThemeId, lang)}`);
    }

    /** 賭一把剛結算：跳結果文案與旁白（最近一次結果的回合與上一份不同才報，避免重複） */
    private _reportGamble(next: Readonly<AcademyStateSnapshot>): void {
        const r = next.gambleLastResult;
        if (!r || r.eventId === this._lastGambleShown) return;
        this._lastGambleShown = r.eventId;
        const text = academyTextOf(this._lookup, r.resultKey);
        const note = r.narrationKey ? academyTextOf(this._lookup, r.narrationKey) : '';
        this._deps.toast(note ? `${text}\n${note}` : text);
    }

    private _lastGambleShown: string | null = null;

    /** P1 每回合心情起伏：本步新增的「心情起伏」紀事，把原因句跳成浮字（缺譯退回繁中） */
    private _reportMoodTurn(prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): void {
        for (const c of next.chronicles.slice(prev.chronicles.length)) {
            if (!c.descArgs || c.descArgs[0] !== ACADEMY_CHRONICLE_TAG_MOOD_TURN) continue;
            const key = String(c.descArgs[1]);
            const localized = this._lookup(key);
            this._deps.toast(localized === key ? (moodTurnEventZhTw(key) ?? key) : localized);
        }
    }

    /** 期中打斷點出現時（獎懲已在出現時結算）：取紀事最後一筆達標／未達標，顯示在彈窗內文，玩家選方針前就看得到 */
    private _midtermResultLine(snap: Readonly<AcademyStateSnapshot>): string | null {
        for (let i = snap.chronicles.length - 1; i >= 0; i--) {
            const c = snap.chronicles[i];
            if (c.kind === 'MIDTERM_MET' || c.kind === 'MIDTERM_MISSED') return chronicleLineText(c, this._lookup);
        }
        return null;
    }

    /** 期中考三選一做完：把這次寫進紀事的期中結果（達標／未達標＋方針）跳出來，不讓玩家選完就沒下文 */
    private _reportMidtermResult(action: AcademyActionPayload, prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): void {
        if (action.actionType !== 'RESOLVE_INTERRUPT' || prev.pendingInterrupt !== 'MIDTERM') return;
        const lines = next.chronicles.slice(prev.chronicles.length)
            .filter((c) => c.kind === 'MIDTERM_MET' || c.kind === 'MIDTERM_MISSED' || c.kind === 'MIDTERM_CHOICE')
            .map((c) => chronicleLineText(c, this._lookup));
        if (lines.length > 0) this._deps.toast(lines.join('\n'));
    }

    /** 隱藏事件觸發：跳一則「名稱＋故事」；同一則只報一次（id＋回合去重） */
    private _reportHiddenEvent(next: Readonly<AcademyStateSnapshot>): void {
        const hit = next.hiddenEventLast;
        if (!hit) return;
        const key = `${hit.id}@${hit.turn}`;
        if (key === this._lastHiddenShown) return;
        this._lastHiddenShown = key;
        const def = HIDDEN_EVENT_CONFIG.events.find((e) => e.id === hit.id);
        if (!def) return;
        this._deps.toast(`${academyTextOf(this._lookup, def.nameKey)}\n${academyTextOf(this._lookup, def.textKey)}`);
    }

    private _lastHiddenShown: string | null = null;

    /** 奧義事件觸發：跳「事件名稱＋故事」；同一則只報一次 */
    private _reportSecretEvent(next: Readonly<AcademyStateSnapshot>): void {
        const hit = next.secretEventLast;
        if (!hit) return;
        const key = `${hit.id}@${hit.turn}`;
        if (key === this._lastSecretShown) return;
        this._lastSecretShown = key;
        const def = SECRET_ROUTE_CONFIG.events.find((e) => e.id === hit.id);
        if (!def) return;
        this._deps.toast(`${tr(def.nameKey, def.nameZh)}\n${tr(def.textKey, def.textZh)}`);
    }

    private _lastSecretShown: string | null = null;

    /** 這回合訓練觸發頓悟：跳提示（依科目的台詞＋這次多拿的成長）；沒觸發不說 */
    private _reportBreakthrough(next: Readonly<AcademyStateSnapshot>): void {
        const fx = next.lastTrainFx;
        if (!fx?.breakthrough) return;
        const lines = trainBreakthroughStatLines(fx.stat, this._lineLocale());
        const line = lines.length > 0 ? lines[fx.breakthrough.lineIndex % lines.length] : '';
        this._deps.toast(`${line}（+${fx.breakthrough.extraGain}）`);
    }

    private _lineLocale(): AcademyLineLocale {
        const raw = this._deps.locale?.() ?? '';
        return (ACADEMY_LINE_LOCALES as readonly string[]).indexOf(raw) >= 0 ? raw as AcademyLineLocale : 'zh-TW';
    }

    /**
     * 買戰法、升學堂、師恩：這三個時機的功能在別處（學識點商店、學堂設施、教官羈絆），
     * 它們完成後呼叫這裡，修業畫面就會顯示對應台詞。回傳有沒有顯示。
     */
    public async noticeLine(kind: AcademyNoticeLineKind): Promise<boolean> {
        const shown = await this._sayLine({ kind });
        this._refreshSession();
        return shown;
    }

    /** 訓練演出的獲得跳字：學識點增量與新師承提示 */
    private _afterStep(): void {
        this._maybeOpenTacticReplace();
        this._maybePromptSummerCamp();
        this._flushPendingReview();
        this._refreshSession();
        // 先收起打斷彈窗（結業時不能讓它壓在結業結算彈窗下面）
        this._refreshInterrupt();
        const snap = this._snapshot();
        if (!snap) return;
        if (this._mode !== 'graduated') return;
        // 結業年的祈禱還沒確認，先不開結業結算（確認後由 dismissPrayer 補開）
        if (this._prayer) this._graduationDeferred = true;
        else this._fireGraduated(snap);
    }

    /** 學識點帳本：入口鈕切換（open 有給就設為該值） */
    /**
     * 食堂：吃本回合推薦菜，套用小回復（精力或心情）。同一回合只能吃一次；失敗時還原並提示。
     * 只在可操作狀態（idle）才有效，結算與打斷點中不處理。
     */
    public async eatCanteen(): Promise<boolean> {
        const record = this._store.read();
        if (this._busy || this._mode !== 'idle' || !record) return false;
        const eaten = eatCanteenDish(record.committed);
        if (!eaten) return false;
        this._busy = true;
        try {
            this._store.write({ committed: eaten.snapshot, before: record.before, action: record.action, acknowledged: true });
            try {
                await this._persist();
            } catch {
                this._store.replace(record);
                this._notice = this._t('sess.err.save');
                this._deps.toast(this._notice);
                return false;
            }
            this._deps.toast(academyTextOf(this._lookup, eaten.dish.quipKey));
        } finally {
            this._busy = false;
        }
        this._refreshSession();
        return true;
    }

    public toggleLedger(open?: boolean): void {
        this._declineArmed = null;
        this._ledgerOpen = open ?? !this._ledgerOpen;
        if (this._ledgerOpen) this._markOnboarding('ledger');
        this._refreshSession();
    }

    /**
     * 這一步若剛完成學年末女神祈禱（第 18、36 回合），算出演出計畫並播放：
     * 有演出元件就等它結束再顯示結果面板；沒有就直接顯示面板。
     */
    private _startPrayerIfNew(prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): void {
        const before = readGoddessPrayerResults(prev);
        const after = readGoddessPrayerResults(next);
        if (after.length <= before.length) return;
        const result = after[after.length - 1];
        const priorRingCircles = before.reduce((sum, r) => sum + buildAcademyGoddessPrayerView(r).ledger.reduce((c, row) => c + row.circles, 0), 0);
        // 期中未達標的結業扣分要一起算進祈禱評級，演出與之後的結業結算才一致
        const view = buildAcademyGoddessPrayerView(result, { midtermMissed: isAcademyMidtermMissed(next) });
        const plan = buildPrayerFxPlan(view, { priorRingCircles });
        const play = this._deps.playPrayerFx;
        this._clearPrayerTimer();
        const state = { view, plan, panel: !play };
        this._prayer = state;
        if (!play) return;
        // 演出結束、演出拋例外、逾時三條路都走同一個顯示面板；重複呼叫只生效一次
        const reveal = (): void => {
            if (this._prayer !== state || state.panel) return;
            this._clearPrayerTimer();
            state.panel = true;
            this._refreshSession();
        };
        const timeoutMs = this._deps.prayerFxTimeoutMs ?? (view.totalSec + PRAYER_FX_TIMEOUT_MARGIN_SEC) * 1000;
        this._prayerTimer = setTimeout(reveal, timeoutMs);
        try {
            play(plan, resultForFx(result, plan), reveal);
        } catch {
            reveal();
        }
    }

    private _clearPrayerTimer(): void {
        if (this._prayerTimer !== null) { clearTimeout(this._prayerTimer); this._prayerTimer = null; }
    }

    /** 清掉祈禱面板與被它擋住的結業結算（離開、關畫面、入學新學員時呼叫） */
    private _resetPrayer(): void {
        this._clearPrayerTimer();
        this._prayer = null;
        this._graduationDeferred = false;
        this._graduationFired = false;
    }

    /** 把結業交給結業卡（onGraduated）並記下已觸發 */
    private _fireGraduated(snap: Readonly<AcademyStateSnapshot>): void {
        this._graduationFired = true;
        if (this._deps.festival && this._festivalOwed(snap)) void this._graduateAfterFestival(snap);
        else this._deps.onGraduated?.(snap);
    }

    /** 結業後沒有「下次」，漏掉的風華祭先補演再結算；中途收掉就先不結算，下次再來 */
    private async _graduateAfterFestival(snap: Readonly<AcademyStateSnapshot>): Promise<void> {
        if (!(await this._runMissedFestival(snap.childId))) { this._graduationFired = false; return; }
        this._deps.onGraduated?.(this._snapshot() ?? snap);
    }

    /** 漏掉的風華祭；已結業且結算過的舊紀錄不再補 */
    private _festivalOwed(snap: Readonly<AcademyStateSnapshot>): boolean {
        if (!academyFestivalOwed(snap)) return false;
        const child = this._deps.roster().find((g) => g.id === snap.childId);
        return !snap.graduated || !child?.graduationRating || awaitsAcademy(child as unknown as GeneralConfig);
    }

    /** 進學府時補演（QA 快進、顯示不了或上次中途關掉而漏掉的） */
    private async _makeUpFestival(): Promise<void> {
        const snap = this._snapshot();
        if (!snap || !this._deps.festival || this._rivalShowing || !this._festivalOwed(snap)) return;
        // 第 31 回合的結算還沒按確認：按下去時本來就會演
        if (this._mode === 'settling' && this._settle?.turn === autumnFestivalEndTurn()) return;
        if (snap.graduated) {
            if (!this._graduationFired && !this._prayer) this._fireGraduated(snap);
            return;
        }
        if (await this._runMissedFestival(snap.childId)) this._refreshSession();
    }

    /** 回 false＝這次沒領成（中途收掉、存檔失敗）；演出出錯回 true，不擋後面流程（紀錄保留） */
    private async _runMissedFestival(childId: string): Promise<boolean> {
        if (this._rivalShowing) return false;
        this._rivalShowing = true;
        try {
            return await this._playFestival(childId);
        } catch (err) {
            console.warn('[AcademyFlow] 風華祭補演失敗', err);
            return true;
        } finally {
            this._rivalShowing = false;
        }
    }

    /** 祈禱結果面板的確定鈕（演出中也可當跳過）：收起面板；被擋住的結業結算此時才開 */
    public async dismissPrayer(): Promise<void> {
        if (!this._prayer) return;
        this._clearPrayerTimer();
        this._prayer = null;
        this._refreshSession();
        const snap = this._snapshot();
        if (this._graduationDeferred && snap) {
            this._graduationDeferred = false;
            this._fireGraduated(snap);
        }
    }

    /**
     * 先祖遺風開獎（PROG-2-9183）：這一步新產生期中或弱冠回合的開獎紀錄時，呼叫一次 onInheritDraw。
     * AUTO 模式的打斷由引擎代選，畫面也從這裡拿到結果。
     */
    private _reportInheritDraws(prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): void {
        const seen = new Set((prev.ancestralInheritHistory ?? []).map((r) => r.turn));
        const fresh = (next.ancestralInheritHistory ?? []).some((r) => (r.turn === ACADEMY_GROWTH_RULES.midtermGoal.turn || r.turn === ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn) && !seen.has(r.turn));
        if (fresh) this._deps.onInheritDraw?.(prev, next, this._ancestorNameOf(next));
    }

    /** 先祖教官名：入學時記下的先祖 id 對上快照裡的教官；讀檔後先祖 id 不在記憶體，回 undefined（用預設稱呼） */
    private _ancestorNameOf(snap: Readonly<AcademyStateSnapshot>): string | undefined {
        if (this._ancestors.size === 0) return undefined;
        return yingchuanStateOf(snap as AcademyStateSnapshot).mentors.find((m) => this._ancestors.has(m.generalId))?.name;
    }

    /**
     * 補結業（PROG-2-9211）：紀錄已是 graduated 卻沒結算（舊存檔、或結業彈窗前就關掉遊戲）時，
     * 重新交給 onGraduated 結算。沒有這種紀錄回傳 false。
     */
    public settlePendingGraduation(): boolean {
        const snap = this._snapshot();
        if (!snap || !snap.graduated) return false;
        this._mode = 'graduated';
        this._fireGraduated(snap);
        return true;
    }

    /** 玩家按的「確認」：這回合有勁敵比分就先演比試結果頁，看完才走原本的 confirm（期末因此是比試→典禮→成績單→結業頁） */
    private async _confirmByPlayer(): Promise<void> {
        if (this._rivalShowing) return;
        const settle = this._mode === 'settling' && !this._busy ? this._settle : null;
        const snap = this._snapshot();
        if (settle?.rival && snap && this._deps.showRivalResult) {
            this._rivalShowing = true;
            try {
                if (!(await presentRivalPage(this._deps, settle.rival, snap))) return;
            } finally {
                this._rivalShowing = false;
            }
            if (this._settle !== settle) return;
        }
        if (settle && snap && settle.turn === autumnFestivalEndTurn() && this._deps.festival) {
            this._rivalShowing = true;
            try {
                if (!(await this._playFestival(snap.childId))) return;
            } catch (err) {
                console.warn('[AcademyFlow] 風華祭大賽頁失敗，照原流程確認', err);
            } finally {
                this._rivalShowing = false;
            }
            if (this._settle !== settle) return;
        }
        await this.confirm();
    }

    /**
     * 風華祭排名賽：先記下名次（還沒領）並落盤 → 演 → 看完才發獎落盤；已領過直接回 true。
     * 回 false＝存檔失敗或畫面中途收掉，下次再演同一名次；顯示不了（show 回 null）保留紀錄、回 true 放行。
     * 補演時五維可能已經變了：算出的名次與當初不同，就只秀定案名次的簡單結果頁，不讓人重抽。
     */
    private async _playFestival(childId: string): Promise<boolean> {
        const record = this._store.read();
        if (!record || !this._deps.festival) return true;
        const snap = record.committed;
        if (snap.festivalContest?.rewardClaimed === true) return true;
        const child = this._deps.roster().find((g) => g.id === childId);
        const artId = child?.portraitKey?.trim() || childId;
        const cast = academyFestivalCast(snap.prngSeedHex, artId);
        const fresh = academyFestivalResultOf(snap, cast);
        const rank = snap.festivalContest?.rank ?? fresh.rank;
        const result = rank === fresh.rank ? fresh : { ...fresh, rank, reward: festivalRewardOfRank(rank) };
        if (!snap.festivalContest && !(await this._saveFestival(record, { ...snap, festivalContest: { rank, rewardClaimed: false } }))) return false;
        const affinityIds = (state: Readonly<AcademyStateSnapshot>): string[] =>
            [...cast.teammates, ...academyCourseRoster(state).map((m) => mentorArtIdOf(m.id) ?? m.id)];
        let onStage = false;
        const shown = this._deps.festival.show({
            result, cast, studentId: childId, studentName: child?.name ?? childId, studentArtId: artId,
            studentGender: child?.gender, studentAge: child?.age, rewardGranted: true, resultOnly: rank !== fresh.rank,
            affinity: academyFestivalAffinityGains(snap, result, affinityIds(snap)), onStageReward: () => { onStage = true; },
        });
        if (!shown) return true;
        if (!(await shown)) return false;
        const after = this._store.read();
        if (!after || after.committed.childId !== snap.childId) return false;
        const ids = affinityIds(after.committed);
        const claimed = claimAcademyFestivalReward(after.committed, result, ids);
        if (claimed === after.committed) return true;
        if (!(await this._saveFestival(after, claimed))) return false;
        if (!onStage) {
            try {
                await this._deps.festival.reward?.(result.reward.knowledgePoints, academyFestivalAffinityGains(after.committed, result, ids));
            } catch (err) {
                console.warn('[AcademyFlow] 風華祭領獎畫面失敗（獎勵已入帳）', err);
            }
        }
        return true;
    }

    private async _saveFestival(record: NonNullable<ReturnType<AcademyRecordCache['read']>>, committed: AcademyStateSnapshot): Promise<boolean> {
        this._store.replace({ ...record, committed });
        try {
            await this._persist();
            return true;
        } catch {
            this._store.replace(record);
            this._deps.toast(this._t('sess.err.save'));
            return false;
        }
    }

    private _rivalShowing = false;

    /** 結算畫面的「確認」：確認紀錄後回到可操作狀態；已結業則關閉修業畫面 */
    public async confirm(): Promise<void> {
        if (this._busy) return;
        if (this._mode === 'graduated') { this.closeAll(); this._deps.onChanged?.(); return; }
        if (this._mode !== 'settling') return;
        this._busy = true;
        const settledTurn = this._settle?.turn ?? null;
        try {
            const snap = this._manager.acknowledge();
            await this._persistQuiet();
            this._settle = null;
            this._mode = this._modeOf(snap);
            // 休息／訓練的那句結算卡上講過了，下一回合換待機句；里程碑台詞（夏訓開始等）留著
            const routine = this._lineKind === 'rest' || this._lineKind === 'training_success' || this._lineKind === 'training_fail';
            if (this._mode === 'idle' && (!this._line || routine)) await this._sayIdleLine();
        } finally {
            this._busy = false;
        }
        this._afterStep();
        if (settledTurn !== null) this._maybeOpenProgressReview(settledTurn);
    }

    /** A／B／C 按鈕：待處理的是季事件就結算打斷點（選 A 或 B），否則照潁川事件走；C 只給三選項的校內事件 */
    public async pickEventOption(option: 'A' | 'B' | 'C'): Promise<void> {
        const snap = this._snapshot();
        if (snap?.pendingInterrupt === 'SEASON_EVENT') {
            await this.resolveInterrupt(option);
            return;
        }
        // 校內事件（PROG-2-11179）：選項 id 是事件表的 id，A／B 依序對應第 1／第 2 個選項
        if (snap?.pendingInterrupt === 'GAMBLE_EVENT') {
            await this.resolveInterrupt(option === 'A' ? 'safe' : 'gamble');
            return;
        }
        if (snap?.pendingInterrupt === 'SCHOOL_EVENT') {
            const idx = option === 'A' ? 0 : option === 'B' ? 1 : 2;
            if (option === 'C' && snap.interruptOptions.length < 3) return;
            await this.resolveInterrupt(snap.interruptOptions[idx]);
            return;
        }
        if (option === 'C') return;
        await this.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: `EVENT:${option}` });
    }

    /** 打斷點：沒有彈窗宿主時（占位框）用第一個選項繼續；帶 optionId 時照選項結算 */
    public async resolveInterrupt(optionId?: string): Promise<void> {
        const snap = this._snapshot();
        if (!snap || !snap.pendingInterrupt) return;
        const option = optionId ?? snap.interruptOptions[0];
        if (this._openRiteTraitReplace(snap, option)) return;
        await this.act({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option });
    }

    /**
     * 弱冠禮選了門風特質但特質格已滿：先開換特質窗，選定才送出打斷點。
     * 待決只放記憶體、打斷點保持未結算，離開再進來會回到弱冠禮重選。
     */
    private _openRiteTraitReplace(snap: Readonly<AcademyStateSnapshot>, option: string): boolean {
        const host = this._replaceHost;
        if (!host || snap.pendingInterrupt !== 'COMING_OF_AGE') return false;
        const seeds = snap.legacySupport?.traitSeeds ?? [];
        if (seeds.indexOf(option) < 0 || snap.learnedTraits.indexOf(option) >= 0 || snap.learnedTraits.length < ACADEMY_TRAIT_SLOTS) return false;
        if (this._replace) return true;
        this._showTacticReplace(host, { candidateId: option, currentTactics: [...snap.learnedTraits] }, (replaceId) => {
            this._replace = null;
            this._hideReplace();
            const selected = replaceId === null ? option : academyTraitSwapOptionId(option, replaceId);
            void this.act({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: selected });
        }, 'trait');
        return true;
    }

    /** 打斷彈窗的選項鈕：只在期中／弱冠／季事件（選擇型）生效，點選後高亮，等確認鈕 */
    public selectInterruptOption(index: number): void {
        const snap = this._snapshot();
        if (this._mode !== 'interrupt' || !snap || !snap.pendingInterrupt || !isChoiceInterrupt(snap.pendingInterrupt)) return;
        if (index < 0 || index >= ACADEMY_INTERRUPT_OPTION_SLOTS || index >= snap.interruptOptions.length) return;
        this._interruptPick = snap.interruptOptions[index];
        this._refreshInterrupt();
    }

    /** 打斷彈窗的確認鈕：選擇型要先有點選；單鍵型（共鳴見證、結業確認）直接送唯一選項 */
    public async confirmInterrupt(): Promise<void> {
        const snap = this._snapshot();
        if (this._mode !== 'interrupt' || !snap || !snap.pendingInterrupt) return;
        const option = isChoiceInterrupt(snap.pendingInterrupt) ? this._interruptPick : snap.interruptOptions[0];
        if (!option) return;
        await this.resolveInterrupt(option);
    }

    // ───────────── flowwire2：進度評量、支援編組、季初機遇換法、童言 ─────────────

    /** 第 6、12、24、30 回合結束（確認結算）後開進度評量面板；期中、結業回合由 shouldShowProgressReview 排除 */
    private _maybeOpenProgressReview(settledTurn: number): void {
        const host = this._reviewHost;
        const page = this._deps.reviewPage;
        const snap = this._snapshot();
        if ((!host && !page) || !snap || snap.graduated || !shouldShowProgressReview(settledTurn)) return;
        // 有打斷待處理或夏訓選擇開著時，評量面板會蓋住它們：先記下，等打斷結束／選擇關掉再補開（M3）
        if (snap.pendingInterrupt || this._mode === 'interrupt' || this._summerSelectOpen) { this._pendingReviewTurn = settledTurn; return; }
        this._pendingReviewTurn = null;
        const model = buildAcademyProgressReviewViewModel({
            currentTurn: settledTurn,
            stats: snap.stats,
            turnTotalHistory: snap.turnTotalHistory,
            midtermMissed: snap.midtermMissed,
        });
        const view = academyProgressReviewView(model, this._lookup);
        this._reviewOpen = true;
        if (page) { page.render(view, () => this.closeProgressReview()); return; }
        if (!host) return;
        this._deps.apply(host, view);
        host.node.active = true;
        this._deps.bringToFront(host);
    }

    /** 擋住的進度評量補開：只在沒有打斷、沒有夏訓選擇時開，且同一份只開一次 */
    private _flushPendingReview(): void {
        const turn = this._pendingReviewTurn;
        if (turn === null || this._summerSelectOpen || this._mode === 'interrupt') return;
        if (this._snapshot()?.pendingInterrupt) return;
        this._maybeOpenProgressReview(turn);
    }

    /** 進度評量面板的確定鍵：只收起面板，不動存檔 */
    public closeProgressReview(): void {
        if (!this._reviewOpen) return;
        pressAcademyProgressReviewConfirm(() => {
            this._reviewOpen = false;
            this._hideReview();
        });
        this._queueLetter();
    }

    /** 停在回合上、沒有其他面板開著：這時才能送劇情信；回傳目前回合，不能送回 null */
    private _letterStopTurn(): number | null {
        const snap = this._snapshot();
        if (!snap || snap.graduated || !this._mounted || !this._sessionOpen || this._busy || this._letterBusy) return null;
        if (this._mode !== 'idle' && this._mode !== 'interrupt') return null;
        if (this._summerSelectOpen || this._summerEventOpen || this._outingOpen || this._outingResult || this._shop || this._prayer) return null;
        if (this._reviewOpen || this._replace || this._rivalShowing || this._eventPageShown || this._resonanceKey !== null) return null;
        return snap.currentTurn;
    }

    /** 等這一串同步流程（含結算後的評量面板）跑完再看要不要送 */
    private _queueLetter(): void {
        if (!this._deps.letters || this._letterBusy) return;
        void Promise.resolve().then(() => this._deliverLetter());
    }

    private async _deliverLetter(): Promise<void> {
        const desk = this._deps.letters;
        const turn = this._letterStopTurn();
        if (!desk || turn === null || turn === this._letterHeldTurn || !desk.due(turn)) return;
        this._letterBusy = true;
        let sent = false;
        try {
            const out = await desk.deliver(turn);
            if (!out) { this._letterHeldTurn = turn; return; }
            sent = true;
            const record = this._store.read();
            if (record) {
                const snap = record.committed;
                const energy = Math.max(snap.energy, Math.min(snap.energyMax ?? ACADEMY_ENERGY_MAX, snap.energy + out.energy));
                this._store.replace({ ...record, committed: { ...snap, energy } });
                // 整份存檔一起落盤：看過紀錄、交情、親子好感也在裡面；失敗由下一次動作補寫
                await this._persistQuiet();
                this._refreshSession();
                this._refreshInterrupt();
            }
            await out.showReply();
        } catch (error) {
            console.warn('[AcademyFlow] 劇情信失敗', error);
            this._letterHeldTurn = turn;
        } finally {
            this._letterBusy = false;
        }
        // 同時到期的下一封
        if (sent) this._queueLetter();
    }

    private _hideReview(): void {
        if (this._reviewHost) this._reviewHost.node.active = false;
        this._deps.reviewPage?.hide();
    }

    /** 進度評量面板目前是否顯示 */
    public get progressReviewOpen(): boolean {
        return this._reviewOpen;
    }

    /**
     * 入學前開支援編組：要有編組宿主與輸入才會開，開了回 true（呼叫端據此先不入學）。
     * 初始格子帶入目前選好的教官；借用格從空開始。
     */
    public openSupportFormation(): boolean {
        const host = this._formationHost;
        const child = this._currentChild();
        const own = this._candidates.map((c) => ({ generalId: c.sourceGeneralId, displayName: c.name }));
        const input = host && child ? this._deps.supportFormationInput?.(child.id, own) ?? null : null;
        if (!host || !input) return false;
        // 照目前教官原樣放入（含撞人的，讓玩家看見並換掉）；不走 applyAcademySupportOwnPick 的擋人
        this._formation = { state: seedAcademySupportOwn(this._chosenMentors().map((card) => card.sourceGeneralId)), input };
        this._formationNotice = null;
        this._refreshFormation();
        host.node.active = true;
        this._deps.bringToFront(host);
        return true;
    }

    private _formationModel(): ReturnType<typeof buildAcademySupportFormationModel> | null {
        const f = this._formation;
        return f ? buildAcademySupportFormationModel(f.input, f.state) : null;
    }

    private _refreshFormation(): void {
        const model = this._formationModel();
        if (!this._formationHost || !model || !this._formation) return;
        const view = academySupportFormationView(model, this._lookup, this._formationNotice);
        this._deps.apply(this._formationHost, view);
        this._deps.supportFormationPage?.(this._formationHost, this._formationPageData(view, model, this._formation.state), (buttonId) => {
            this._formationBindings.find((b) => b.buttonId === buttonId)?.handler();
        });
    }

    /** 直式畫面的圖像資料：只取現有的教官卡與借用候選欄位 */
    private _formationPageData(view: FormationPageData['view'], model: ReturnType<typeof buildAcademySupportFormationModel>, state: AcademySupportFormationState): FormationPageData {
        const ancestors = this._ancestors as Set<string>;
        const own = (generalId: string): FormationMentorInfo => {
            const card = this._candidates.find((c) => c.sourceGeneralId === generalId);
            if (!card) return { generalId };
            const def = this._mentorDef(card, 0, ancestors);
            const snapshot = card.generalSnapshot as { rarityTier?: string; gender?: string } | undefined;
            return { generalId, rarityTier: snapshot?.rarityTier, gender: snapshot?.gender, stars: card.stars, statKey: def.specialty, bond: def.initialBond };
        };
        // 借來的羈絆上限只有個位數，與自有的 100 分制不同尺，不畫羈絆條
        const borrowed = (row: (typeof model.borrowRows)[number]['candidate']): FormationMentorInfo => ({ generalId: row.generalId });
        const borrowedSlot = model.borrowCandidates.find((c) => c.cardKey === state.borrowedCardKey);
        return {
            view,
            slots: [...state.ownSlots.map((gid) => (gid === null ? null : own(gid))), borrowedSlot ? borrowed(borrowedSlot) : null],
            own: model.ownRows.map((r) => own(r.generalId)),
            borrow: model.borrowRows.map((r) => borrowed(r.candidate)),
        };
    }

    private _editFormation(edit: (state: Readonly<AcademySupportFormationState>) => AcademySupportFormationState): void {
        const f = this._formation;
        if (!f) return;
        f.state = edit(f.state);
        this._formationNotice = null;
        this._refreshFormation();
    }

    /** 左欄點第 index 張自有支援卡：放進第一個空格，再點取下 */
    public pickSupportOwn(index: number): void {
        const row = this._formationModel()?.ownRows[index];
        if (!row) return;
        // 同一武將已在編組：不放入，但點了要看得到原因
        if (row.blocked) { this._showFormationNotice(academySupportBlockNotice(this._lookup, true)); return; }
        this._editFormation((state) => applyAcademySupportOwnPick(state, row.generalId));
    }

    private _showFormationNotice(text: string): void {
        this._formationNotice = text;
        this._refreshFormation();
    }

    /** 中欄點第 index 位借用候選：不能借的不動 */
    public pickSupportBorrow(index: number): void {
        const model = this._formationModel();
        const row = model?.borrowRows[index];
        if (!model || !row) return;
        if (!row.candidate.canBorrow) { this._showFormationNotice(academySupportBlockNotice(this._lookup, row.candidate.alreadyInGroup)); return; }
        this._editFormation((state) => applyAcademySupportBorrowPick(state, model, row.candidate.cardKey));
    }

    public closeSupportFormation(): void {
        this._formation = null;
        if (this._formationHost) this._formationHost.node.active = false;
    }

    /**
     * 編組確定：編組不合法不動作。合法時把自有格換成教官編成、通知宿主登記借用，再接著入學。
     * 自有格裡找不到對應教官卡的武將略過；全部對不上就沿用原本的編成。
     */
    public async confirmSupportFormation(): Promise<boolean> {
        const f = this._formation;
        const model = this._formationModel();
        if (!f || !model) return false;
        let confirmed: AcademySupportFormationState | null = null;
        if (!pickAcademySupportConfirm(model, f.state, (state) => { confirmed = state; }) || !confirmed) return false;
        const picked = (confirmed as AcademySupportFormationState).ownSlots.map((gid) => this._candidates.find((c) => c.sourceGeneralId === gid)?.uid ?? null);
        if (picked.some((uid) => uid !== null)) this._deck = sanitizeMentorDeck(picked, this._candidates);
        this.closeSupportFormation();
        this._formationConfirmed = true;
        try {
            // 借用登記放在入學成功之後：入學失敗（入學令不足等）不扣借用次數（M1）
            const enrolled = await this.enroll();
            if (enrolled && this._deps.onSupportFormationConfirm?.(confirmed) === false) {
                // 已入學並照編成帶教官，但借用沒記帳：不能靜默放過，提示玩家並留紀錄
                console.warn('[AcademyFlow] 借用被規則擋下，未記入帳本');
                this._deps.toast(this._t('sess.err.borrow'));
            }
            return enrolled;
        } finally {
            this._formationConfirmed = false;
        }
    }

    /**
     * 借用帳本寫回學府紀錄（PROG-2-11766 的存檔欄位）：宿主在借用記帳成功時呼叫；沒有進行中的紀錄就略過。
     * 落盤失敗只記警告（帳本不影響已完成的入學），下一次落盤會一併帶上。
     */
    public async recordBorrowLedger(ledger: AcademyBorrowLedger): Promise<void> {
        const record = this._store.read();
        if (!record) return;
        this._store.replace({ ...record, borrowLedger: ledger });
        try {
            await this._persist();
        } catch {
            console.warn('[AcademyFlow] 借用帳本落盤失敗，下次存檔一併寫入');
        }
    }

    /**
     * 支援卡編組自有 5 格寫回學府紀錄（可省略欄位）：壞資料不寫、回 false；沒有進行中的紀錄就略過。
     * 借用格不在這裡，照舊只走借用帳本。
     */
    public async recordOwnSupportDeck(deck: readonly (string | null)[]): Promise<boolean> {
        const normalized = normalizeOwnSupportDeck(deck);
        const record = this._store.read();
        if (!normalized || !record) return false;
        this._store.replace({ ...record, ownSupportDeck: normalized });
        try {
            await this._persist();
        } catch {
            console.warn('[AcademyFlow] 自有編組落盤失敗，下次存檔一併寫入');
        }
        return true;
    }

    /** 讀回自有 5 格：賣掉或已不存在的卡自動拿掉（該格變空）；沒有此欄位回 undefined */
    public loadOwnSupportDeck(ownedUids: ReadonlySet<string>): (string | null)[] | undefined {
        return pruneOwnSupportDeck(this._store.read()?.ownSupportDeck, ownedUids);
    }

    /** 季初機遇抽到新戰法但戰法格已滿（快照有待決替換）時，在可操作回合開換法視窗；同一份待決只開一次 */
    private _maybeOpenTacticReplace(): void {
        const host = this._replaceHost;
        const snap = this._snapshot();
        const pending = snap?.opportunityPending;
        // 保底：沒有換法宿主就沒人能回答，待決會一直擋住之後所有季初機遇；視同放棄，保留原本戰法
        if (!host && snap && pending && this._mode === 'idle' && !this._replaceAutoGiveUp) {
            this._replaceAutoGiveUp = true;
            void this._resolveOpportunityReplace(null).finally(() => { this._replaceAutoGiveUp = false; });
            return;
        }
        // 已結業的快照不再開換法窗：結業收尾（closeAll）後晚到的 _afterStep 會把它重新打開，變成半透明殘留
        if (!host || !snap || snap.graduated || !pending || this._replace || this._mode !== 'idle') return;
        this._showTacticReplace(host, pending, (replaceId) => { void this._resolveOpportunityReplace(replaceId); });
    }

    /** 換法視窗（季初機遇、商店買戰法共用） */
    private _showTacticReplace(
        host: H,
        pending: { readonly candidateId: string; readonly currentTactics: readonly string[] },
        onResolve: (replaceId: string | null) => void,
        kind: 'tactic' | 'trait' = 'tactic',
    ): void {
        const entry = (id: string): { id: string; nameKey: string } => ({ id, nameKey: TACTIC_NAME_KEY_PREFIX + id });
        const data = { candidate: entry(pending.candidateId), current: pending.currentTactics.map(entry) };
        this._replaceCurrent = pending.currentTactics;
        this._replace = createAcademyTacticReplaceController(data, onResolve);
        const lookup = this._lookup;
        const nameOf = (id: string): string => kind === 'trait' ? academyTraitDisplayName(id, lookup) ?? id : academyTacticNameText(lookup, id, this._deps.tacticName);
        const named: AcademyFlowTextLookup = (key) => key.startsWith(TACTIC_NAME_KEY_PREFIX)
            ? nameOf(key.slice(TACTIC_NAME_KEY_PREFIX.length))
            : lookup(key);
        this._replaceView = academyTacticReplaceView(data, named, kind);
        this._deps.apply(host, this._replaceView);
        host.node.active = true;
        this._raiseReplace();
    }

    /** 換法視窗抬到最上層；有全螢幕頁時它蓋在宿主上面 */
    private _raiseReplace(): void {
        const host = this._replaceHost;
        if (!host || !this._replaceView) return;
        this._deps.bringToFront(host);
        this._deps.replacePage?.render(this._replaceView, (action) => {
            if (action === 'giveUp') this.giveUpTacticReplace();
            else if (action.startsWith('item')) this.pickTacticReplace(Number(action.slice(4)));
        });
    }

    private _hideReplace(): void {
        this._replaceView = null;
        if (this._replaceHost) this._replaceHost.node.active = false;
        this._deps.replacePage?.hide();
    }

    /** 商店買戰法但格已滿：選定要換哪一招才扣點；放棄不扣。待決只放記憶體，不寫存檔 */
    private _openShopReplace(nodeId: string, pending: KnowledgeShopPendingReplace): void {
        const host = this._replaceHost;
        const shop = this._shop;
        if (!host || !shop) { this._deps.toast(this._t('shop.slot_full')); return; }
        if (this._replace) return;
        const { tab, page } = shop;
        this._showTacticReplace(host, pending, (replaceId) => {
            this._replace = null;
            this._hideReplace();
            if (replaceId !== null) this._buyWithReplace(nodeId, tab, page, replaceId);
            this._maybeOpenTacticReplace();
            this._refreshSession();
        });
    }

    /** 先空出被換那一格走一般購買規則，再把新戰法放回原位置 */
    private _buyWithReplace(nodeId: string, tab: KnowledgeShopTab, page: number, replaceId: string): void {
        const record = this._store.read();
        if (!record) return;
        const learned = record.committed.learnedTactics ?? [];
        const kept = learned.filter((id) => id !== replaceId);
        let bought: KnowledgeShopBuyPayload | null = null;
        dispatchKnowledgeShopTap(nodeId, academyShopViewModel({ ...record.committed, learnedTactics: kept }, tab, page, this._ownedTactics(record.committed.childId)), {
            onBuy: (payload) => { bought = payload; },
            onUpgrade: () => undefined,
        });
        const paid = bought as KnowledgeShopBuyPayload | null;
        if (!paid?.stateAfter) return;
        const ordered = learned.map((id) => (id === replaceId ? paid.tacticId : id));
        this._applyShopBuy({ ...paid, stateAfter: { ...paid.stateAfter, learnedTactics: ordered } });
    }

    /** 換法視窗點第 index 列：換掉那一門 */
    public pickTacticReplace(index: number): void {
        const id = this._replaceCurrent[index];
        if (id !== undefined) this._replace?.pick(id);
    }

    /** 換法視窗的放棄鈕：保留原本的戰法 */
    public giveUpTacticReplace(): void {
        this._replace?.giveUp();
    }

    /** 玩家決定後：呼叫 resolveOpportunityReplace 改寫已確認紀錄、落盤；失敗就還原並重開視窗 */
    private async _resolveOpportunityReplace(replaceTacticId: string | null): Promise<void> {
        const record = this._store.read();
        this._replace = null;
        this._hideReplace();
        if (!record) return;
        try {
            this._store.replace({ ...record, committed: resolveOpportunityReplace(record.committed, replaceTacticId) });
            await this._persist();
        } catch (err) {
            this._store.replace(record);
            this._notice = this._failText(err, 'sess.err.action');
            this._deps.toast(this._notice);
            this._maybeOpenTacticReplace();
            this._refreshSession();
            return;
        }
        this._deps.onChanged?.();
        this._refreshSession();
    }

    /** 這一步算哪一種童言事件：訓練失敗、外出、期中或結業考評；其餘不觸發 */
    private _kidQuoteEventOf(action: AcademyActionPayload, prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): KidQuoteEvent | null {
        if (action.actionType === 'OUTING') return 'outing';
        if (action.actionType === 'TRAIN') return getAcademyLastTrainFx(next)?.failed ? 'trainingFail' : null;
        if (action.actionType === 'RESOLVE_INTERRUPT' && (prev.pendingInterrupt === 'MIDTERM' || prev.pendingInterrupt === 'GRADUATION')) return 'exam';
        return null;
    }

    /** 回合結算後擲童言（#3920）；收藏是附加內容，任何失敗都不擋修業 */
    private async _rollKidQuote(action: AcademyActionPayload, prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): Promise<void> {
        const quote = this._deps.kidQuote;
        const event = quote ? this._kidQuoteEventOf(action, prev, next) : null;
        if (!quote || event === null) return;
        try {
            const raw = this._deps.studentPersonality?.(next.childId) ?? '';
            // 性格資料缺漏就略過這次童言，不偷偷當忠厚型（L3）；每個學員只警告一次
            if (KID_QUOTE_PERSONALITIES.indexOf(raw) < 0) { this._warnOnce(`kidQuote.personality:${next.childId}`, `[AcademyFlow] 童言略過：${next.childId} 性格未知（${raw || '空'}）`); return; }
            const personality = raw as GeneralPersonalityType;
            const result = rollKidQuoteTrigger(
                { event, personality, worldSeed: this._worldSeed, childId: next.childId, incarnation: quote.incarnation?.() ?? 0, round: prev.currentTurn, owners: quote.owners(next.childId, this._chosenMentors().map((c) => c.sourceGeneralId)) },
                quote.state(), quote.def(), quote.candidates(), quote.config(),
            );
            for (const write of result.writes) await quote.collect(write);
        } catch (error) {
            // 童言收錄失敗不影響修業，但留一則警告方便排查（L3）
            this._warnOnce('kidQuote.collect', `[AcademyFlow] 童言收錄失敗：${error instanceof Error ? error.message : String(error)}`);
        }
    }

    private readonly _warned = new Set<string>();
    private _warnOnce(key: string, message: string): void {
        if (this._warned.has(key)) return;
        this._warned.add(key);
        console.warn(message);
    }

    /** 暫離：結算中先確認紀錄（正常離開不算異常中斷），修業進度保留，大廳有入口可回來 */
    public async leave(): Promise<void> {
        if (this._mode === 'settling') await this.confirm();
        if (this._qid) { try { await this._deps.api.pauseTask(this._qid); } catch { /* 暫離標記失敗不擋離開，回來時 syncTask 會恢復 */ } }
        this.closeAll();
        this._deps.onChanged?.();
    }

    /** 阿米導覽目前該顯示的一步：只在可操作的回合挑，看過與略過的不再出現（PROG-2-11350） */
    private _guideStep(snap: Readonly<AcademyStateSnapshot>): AcademyGuideStep | null {
        if (this._mode !== 'idle') return null;
        return pickAcademyGuideStep(ACADEMY_GUIDE_STEPS, readAcademyGuideProgress(snap.academyGuide), {
            turn: snap.currentTurn, interruptPending: snap.pendingInterrupt !== null, graduated: snap.graduated,
            lastDismissTurn: this._guideDismissTurn ?? undefined,
            lowEnergy: snap.energy / (snap.energyMax ?? ACADEMY_ENERGY_MAX) <= ACADEMY_ONBOARDING_CONFIG.lowEnergyRatio,
        });
    }

    /** 新手按鈕高亮：目前該框哪顆按鈕（PROG-2-11725）；舊存檔 onboardingDone 缺值視為全部完成，不打擾 */
    private _onboardingHint(snap: Readonly<AcademyStateSnapshot>): AcademyOnboardingHint | null {
        if (this._mode !== 'idle') return null;
        const record = this._store.peek();
        if (!record) return null;
        // 提示滿 hintMaxTurns 回合還沒照做就視為看過（寫進 onboardingDone，重開遊戲也不再催）
        for (const [stepId, first] of Object.entries(this._hintFirstTurn)) {
            if (isOnboardingHintExpired(first, snap.currentTurn)) this._markOnboarding(stepId);
        }
        const fresh = this._store.peek() ?? record;
        const hint = pickOnboardingHint({
            turn: snap.currentTurn,
            snapshot: { energy: snap.energy, maxEnergy: snap.energyMax ?? ACADEMY_ENERGY_MAX, knowledgePoints: readSnapshotKnowledgeLedger(snap).balance },
            onboardingDone: fresh.onboardingDone as readonly string[],
            firstShownTurns: this._hintFirstTurn,
        });
        if (hint && this._hintFirstTurn[hint.stepId] === undefined) this._hintFirstTurn[hint.stepId] = snap.currentTurn;
        return hint;
    }

    /** 玩家做了該步驟要教的事：標記完成（只改記憶體紀錄，隨下次存檔落盤，不彈存檔提示） */
    private _markOnboarding(stepId: string): void {
        const record = this._store.read();
        if (!record?.onboardingDone) return;
        const next = markOnboardingStepDone(record.onboardingDone, stepId);
        if (next.length === record.onboardingDone.length) return;
        this._store.write({ ...record, onboardingDone: next });
    }

    /** 做了動作之後：訓練／休息標記對應步驟；沒有按鈕可按的說明步驟（心情條、期中條）看過一次就算完成 */
    private _markOnboardingForAction(action: AcademyActionPayload, hint: AcademyOnboardingHint | null): void {
        if (action.actionType === 'TRAIN') this._markOnboarding('train');
        else if (action.actionType === 'REST') this._markOnboarding('rest');
        if (hint && ['midterm', 'mood', 'midtermbar'].includes(hint.stepId)) this._markOnboarding(hint.stepId);
    }

    /**
     * 導覽框的「知道了」（標記這一步看過）與「略過導覽」（之後都不再顯示）：
     * 與切換控制模式同樣改寫已確認的紀錄、不推進回合，落盤失敗就還原。
     */
    public async dismissGuide(skip: boolean): Promise<void> {
        this._guideSkipAsk = false;
        const record = this._store.read();
        if (this._busy || this._mode !== 'idle' || !record) return;
        const step = this._guideStep(record.committed);
        if (!step) return;
        this._busy = true;
        try {
            const committed = JSON.parse(JSON.stringify(record.committed)) as AcademyStateSnapshot;
            const progress = readAcademyGuideProgress(committed.academyGuide);
            committed.academyGuide = skip ? skipAcademyGuide(progress) : markAcademyGuideStepSeen(progress, step.id);
            // 略過導覽連新手按鈕高亮一起關掉（review12 #3）：onboardingDone 全部標完成
            const onboardingDone = skip ? skipOnboarding() : record.onboardingDone;
            this._store.write({ committed, before: record.before, action: record.action, acknowledged: true, ...(onboardingDone ? { onboardingDone } : {}) });
            // 按「知道了」只是看過導覽，落盤失敗不跳「存檔失敗」也不還原：記下待補，下一次存檔一併寫入
            await this._persistQuiet();
            this._guideDismissTurn = committed.currentTurn;
        } finally {
            this._busy = false;
        }
        this._refreshSession();
    }

    /**
     * 「略過導覽」鈕：略過會連高亮提示一起關掉，所以第一下只改鈕上文字要玩家再按一次；
     * 第二下才真的略過。按「知道了」或導覽換步會取消確認。
     */
    public async requestSkipGuide(): Promise<void> {
        if (!this._guideSkipAsk) {
            this._guideSkipAsk = true;
            this._refreshSession();
            return;
        }
        await this.dismissGuide(true);
    }

    /**
     * 重看導覽：把導覽進度與新手高亮進度都清回新遊戲狀態（略過之後想再看一次）。
     * 只在可操作回合、有紀錄時做；落盤失敗靜默待補。
     */
    public async replayGuide(): Promise<boolean> {
        const record = this._store.read();
        if (this._busy || this._mode !== 'idle' || !record) return false;
        this._busy = true;
        try {
            const committed = JSON.parse(JSON.stringify(record.committed)) as AcademyStateSnapshot;
            committed.academyGuide = createAcademyGuideProgress();
            this._guideSkipAsk = false;
            this._guideDismissTurn = null;
            this._store.write({ committed, before: record.before, action: record.action, acknowledged: true, onboardingDone: createNewOnboardingDone() });
            await this._persistQuiet();
        } finally {
            this._busy = false;
        }
        this._refreshSession();
        return true;
    }

    /** 修業中切換控制模式：改寫已確認的紀錄（不推進回合），落盤失敗就還原 */
    public async cycleSessionMode(): Promise<void> {
        const record = this._store.read();
        if (this._busy || this._mode !== 'idle' || !record) return;
        this._busy = true;
        try {
            const committed = JSON.parse(JSON.stringify(record.committed)) as AcademyStateSnapshot;
            committed.controlMode = nextControlMode(committed.controlMode);
            this._store.write({ committed, before: record.before, action: record.action, acknowledged: true });
            try {
                await this._persist();
            } catch {
                this._store.replace(record);
                this._notice = this._t('sess.err.save');
                this._deps.toast(this._notice);
            }
        } finally {
            this._busy = false;
        }
        this._refreshSession();
    }

    /** 點手牌：清談大會是勾選出牌；有待收新牌時是換掉這張牌 */
    public async pickCard(index: number): Promise<void> {
        const snap = this._snapshot();
        if (!snap || this._mode !== 'idle') return;
        const g = yingchuanStateOf(snap);
        if (g.pendingCard && !g.debatePending) {
            await this.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: `DISCARD:${index}` });
            return;
        }
        if (!g.debatePending || index >= g.handCards.length) return;
        const at = this._picked.indexOf(index);
        if (at >= 0) this._picked.splice(at, 1);
        else if (this._picked.length < debatePickCount(g.handCards.length)) this._picked.push(index);
        this._refreshSession();
    }

    public async playDebate(): Promise<void> {
        const picks = [...this._picked].sort((a, b) => a - b);
        if (picks.length === 0) return;
        await this.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: `DEBATE:${picks.join(',')}` });
    }

    public get mode(): AcademySessionMode {
        return this._mode;
    }

    /**
     * 唯讀快照（coreux 修業頁用，PROG-2-xxxx 直屏接線）：只讀、不改狀態；沒有進行中的修業回 null。
     * 修習需要的課程是目前選中的課（tapCourse 第一下的選取）；沒選中時 canTrain 為 false。
     */
    public get sessionReadout(): AcademySessionReadout | null {
        const snap = this._snapshot();
        if (!snap || !this._sessionOpen) return null;
        const idle = this._mode === 'idle' && !this._busy;
        const cal = academyCalendarOf(snap.currentTurn);
        return {
            seasonNo: cal.seasonNo,
            currentWeek: cal.currentWeek,
            mentorName: yingchuanStateOf(snap as AcademyStateSnapshot).mentors[0]?.name ?? null,
            lineText: this._line,
            ...(this._line && this._lineSpeaker ? { lineSpeaker: this._lineSpeaker } : {}),
            selected: this._selected,
            canRest: idle,
            restEnergyOnly: restEnergyOnly(snap.mood),
            canTrain: idle && this._selected !== null,
            extra: this._sessionExtra ?? this._buildSessionExtraNow(snap),
            lastTrainFx: getAcademyLastTrainFx(snap as AcademyStateSnapshot),
        };
    }

    /** 外出結果小視窗的畫面內容；沒有就 null */
    private _outingResultView(): SessionOutingResult | null {
        const r = this._outingResult;
        return r ? academyOutingResultSessionView(r.model, (k) => this._lookup(k), r.helpOpen) : null;
    }

    /** 還沒刷新過畫面就被讀時，現算一份（極少發生：頁面在第一次 apply 之前先讀） */
    private _buildSessionExtraNow(snap: Readonly<AcademyStateSnapshot>): AcademySessionExtra {
        const child = this._deps.roster().find((g) => g.id === snap.childId);
        const view = sessionView({
            snapshot: snap, childName: child?.name ?? snap.childId, mode: this._mode, settle: this._settle,
            notice: this._notice, pickedCards: this._picked, interruptHosted: this._interruptHosted(), eventPageHosted: this._eventPageViewNow(snap) !== null,
            tacticName: (id) => this._deps.tacticName?.(id),
            lineText: this._line, shop: this._shopView(snap.childId),
            prayer: this._prayer?.panel ? { view: this._prayer.view, plan: this._prayer.plan } : null,
        }, this._lookup);
        return { tapTrains: this._tapTrains(), ...academySessionExtraOf({
            view,
            stage: stageModel({ snapshot: snap, cards: getAcademyCourseCards(snap), selected: this._selected, mode: this._mode }, this._lookup),
            mode: this._mode,
            trainDeltas: this._mode === 'settling' ? this._trainDeltas : [],
            outingResult: this._outingResultView(),
            mobile: academyMobileDataOf({ snapshot: snap, cards: getAcademyCourseCards(snap), studentName: child?.name ?? snap.childId, studentPortraitKey: child?.portraitKey, studentGender: child?.gender, studentAge: child?.age, lookup: this._lookup }),
        }) };
    }

    /**
     * 新修業頁（coreux）的按鈕動作分派（PROG-2-12520）：rest／train／shop／confirm／eventA／eventB／eventC／interrupt／
     * card:<i>／debate／skip／decline／prayerOk／course:<stat>／shop:<節點>／shopbuy:<列>。
     * 全部轉呼叫舊畫面同一批公開方法，條件檢查（可不可操作）仍在各方法裡。
     */
    public async sessionAction(action: string): Promise<void> {
        switch (action) {
            case 'rest': await this.act({ actionType: 'REST' }); return;
            case 'train': {
                const stat = this._selected;
                if (stat) await this.act({ actionType: 'TRAIN', targetStat: stat });
                return;
            }
            case 'shop': this.openShop(); return;
            case 'confirm': await this._confirmByPlayer(); return;
            case 'eventA': await this.pickEventOption('A'); return;
            case 'eventB': await this.pickEventOption('B'); return;
            case 'eventC': await this.pickEventOption('C'); return;
            case 'interrupt': await this.resolveInterrupt(); return;
            case 'debate': await this.playDebate(); return;
            case 'skip': await this.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'SKIP' }); return;
            case 'decline': await this.tapDecline(); return;
            case 'prayerOk': await this.dismissPrayer(); return;
            case 'outinghelp': if (this._outingResult) { this._outingResult.helpOpen = !this._outingResult.helpOpen; this._refreshSession(); } return;
            case 'outingresult': this._outingResult = null; this._refreshSession(); return;
            case 'outing': this.openOuting(); return;
            case 'outingclose': this.closeOuting(); return;
            case 'canteen': await this.eatCanteen(); return;
            case 'summer': this.openSummerSelect(); return;
            case 'summerclose': this.closeSummerSelect(); return;
            case 'ledger': this.toggleLedger(); return;
            case 'ledgerclose': this.toggleLedger(false); return;
            default: break;
        }
        const [kind, arg] = action.split(':');
        if (kind === 'course' && (ACADEMY_STAT_KEYS as readonly string[]).includes(arg)) { await this.tapCourse(arg as AcademyStatKey); return; }
        if (kind === 'card') { await this.pickCard(Number(arg)); return; }
        if (kind === 'shop') { this.tapShop(arg); return; }
        if (kind === 'shopbuy') { this.tapShop(`shopRowAct${arg}`); return; }
        if (kind === 'outingpick') { await this.pickOuting(Number(arg)); return; }
        if (kind === 'summerpick') await this.pickSummerPolicy(Number(arg));
    }

    /**
     * QA 快進（PROG-2-9192，只由本機 adapter 的 debug.fastForward 呼叫）：沒有進行中的修業就先以 QA 入學，
     * 再連續 commit 到「已完成 turns 回合」，最後開修業畫面（停在打斷點時由畫面彈出）。
     */
    public async qaFastForward(turns: number): Promise<AcademyFastForwardResult> {
        // 教官候選只在開入學畫面時載入；快進不經過該畫面，入學前要先載入（否則會因沒有教官被擋）
        if (!this._deps.isActive()) await this._loadMentors();
        if (!this._deps.isActive() && !(await this.enroll({ qa: true }))) return { completedTurns: 0, steps: 0, stoppedBy: 'no-record' };
        if (!this._sessionOpen) await this.openSession();
        this._qaRunning = true;
        const result = await fastForwardAcademy({
            snapshot: () => this._snapshot(),
            mode: () => this._mode,
            act: (action) => this.act(action),
            confirm: () => this.confirm(),
        }, turns, YINGCHUAN_GIMMICK).finally(() => { this._qaRunning = false; });
        await this.openSession();
        // 回合滿要自動開結業窗：祈禱面板在 QA 快進沒人按確定，等於擋住結業；這裡代按，沒擋住但沒觸發過就補觸發
        if (this._prayer) await this.dismissPrayer();
        const end = this._snapshot();
        if (end?.graduated && !this._graduationFired && !this._prayer) this._fireGraduated(end);
        return result;
    }

    public get trainStatKeys(): readonly AcademyStatKey[] {
        return ACADEMY_STAT_KEYS;
    }
}

/** 教官好感合計：動作前後比較，上升＝師恩（外出相遇、校內事件） */
/** 一堂課完成：子嗣＋完成後的已完成回合數（同一堂的去重鍵） */
export interface AcademyLessonCompleted {
    readonly childId: string;
    readonly completedTurn: number;
}

/** 這一步是不是完成一堂課：TRAIN 且回合前進才算；其餘回 null */
export function academyLessonCompletedOf(
    before: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>, action: { readonly actionType: string },
): AcademyLessonCompleted | null {
    if (action.actionType !== 'TRAIN') return null;
    if (completedTurnsOf(next) <= completedTurnsOf(before)) return null;
    return { childId: next.childId, completedTurn: completedTurnsOf(next) };
}

function bondTotalOf(snap: Readonly<AcademyStateSnapshot>): number {
    return Object.values(snap.schoolMentorBond ?? {}).reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0);
}

/** 武將五項屬性（頂層欄位）→ 爆發來源屬性；缺值視為 0 */
function burstStatsOf(g: { str?: number; lea?: number; int?: number; pol?: number; cha?: number }): AcademyBurstSourceLike['stats'] {
    return { str: g.str ?? 0, lea: g.lea ?? 0, int: g.int ?? 0, pol: g.pol ?? 0, cha: g.cha ?? 0 };
}
