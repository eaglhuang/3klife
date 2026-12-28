// @spec-source → ACAD_CORE_學府培育總控與防SL確定性引擎規格書.md (doc_spec_0302) §1.1 36 回合時鐘、§3 三態代管與高光打斷、§5 TC-CORE-03（PROG-2-1902）
/**
 * AcademyTrainingEngine — 學府 36 回合修業狀態機（純函式，不依賴 cc）。
 *
 * - resolveAcademyAction(快照, 動作) → 新快照；輸入快照不會被改動，同一輸入永遠得到同一輸出。
 * - 所有隨機都從快照內的種子鏈取樣，結果寫回 prngSeedHex / stepIndex。
 * - 打斷點：第 18、27 回合開始前（期中考評、弱冠禮）、重大共鳴（Gimmick 倍率 ≥180% 或教官首次彩圈）、第 36 回合後結業。
 *   打斷未處理前只接受 RESOLVE_INTERRUPT；學府 Gimmick 可另以 blockingInteraction 擋住訓練（PROG-2-1903）。
 *   AUTO 模式兩者都由引擎代選。
 * - 訓練基礎值等規格未給數字，先放在 ACADEMY_TUNING（暫定，PROG-2-1902）；精力區間在 academy-growth-rules.json 的 energy。
 *
 * Unity 對照：像一個純 C# 的 StateMachine.Step(state, input)，MonoBehaviour 只負責顯示。
 */
import { applyOriginTalent } from './AcademyOriginTalent';
import type { IAcademyTrainFx } from './AcademyCoursePlacement';
import {
    ACADEMY_COURSE_CONFIG,
    academyCourseRoster,
    academyTurnRng,
    applyAcademyCourseBonds,
    rainbowGuaranteed,
    stationAcademyCourses,
    type AcademyBondApplied,
    type AcademyCourseStation,
} from './AcademyCourseStation';
import { AcademyRng, deriveAcademyRootSeed } from './AcademyDeterministicRng';
import { applyAptitudeGain, aptitudeGainCeiling, isAcademyAptitudeEnabled, rollAcademyAptitude, type AcademyAptitude } from './AcademyAptitude';
import { readAcademyFatigue, recordTurn, seasonFatigueFailBonusPct, settleSeasonFatigue } from './AcademyFatigue';
import { academyGradeOf, midtermMissRatingDeduction } from './AcademyGraduation';
import { pickAcademyOutingEvent } from './AcademyOutingEventPick';
import { ACADEMY_OUTING_ENCOUNTER_RULES, rollAcademyOutingEncounter } from './AcademyOutingEncounter';
import {
    injuryBaseTriggerPctOf,
    injuryFailBonusPct,
    injuryGrowthMulPct,
    isInjured,
    createInjury,
    readAcademyInjury,
    restAtInfirmary,
    rollSprain,
    tickInjuryTurn,
} from './AcademyInjury';
import { ACADEMY_CHRONICLE_TAG_EXAM, ACADEMY_CHRONICLE_TAG_MOOD_TURN, ACADEMY_CHRONICLE_TAG_OUTING, moodActivityForPlace, pickAcademyMoodEvent } from './AcademyMoodEvents';
import { ACADEMY_EXAM_ANECDOTE_DATA, pickAcademyExamAnecdoteKey } from './AcademyExamAnecdote';
import { ACADEMY_MOOD_STAGES, applyMoodToFailRate, applyMoodToSprainRoll, moodAfterTrainFail, moodAfterTrainSuccessP1, moodAfterTurnEventP1, moodStageGainPct, moodStageOf, pickMoodTurnEvent, recoverOnRestP1, shiftMoodStages } from './AcademyMood';
import { hasGoddessPrayerFor, type AcademyPrayerMentor } from './AcademyGoddessPrayer';
import { resetYearTally, settleYearEndPrayer, tallyYearRing, tallyYearTrain } from './AcademyYearTally';
import {
    applySummerCampGain,
    canStartSummerCamp,
    isSummerCampComplete,
    readSummerCampState,
    recordSummerCampTurn,
    startSummerCamp,
    summerCampRules,
    summerCampStartTurn,
    type AcademySummerCampPolicy,
} from './AcademySummerCamp';
import {
    applyOuting,
    applyRecuperate,
    fatigueActionFor,
    normalizeNegativeStatuses,
    normalizeOutingUsedSeasons,
    type OutingRecuperateAction,
} from './AcademyOutingRecuperate';
import { hintLevelFor, pickHintOffer } from './AcademyHintSource';
import { buildOpportunityChronicle, triggerSeasonOpportunity } from './AcademyOpportunityTrigger';
import { createOpportunityState } from './AcademyOpportunitySkill';
import { rollAncestralInheritEvent, rollGraduationCareerMark } from './AcademyInheritAndMarks';
import {
    ACADEMY_GROWTH_RULES,
    academyMidtermGoalTotal,
    clampMood,
    dueSeasonEventIndex,
    midtermGoalMet,
    moodGainPct,
    seasonIndexOf,
} from './AcademyGrowthRules';
import { facilityBonusForTraining, failRateReductionOf } from './AcademyFacilityBonus';
import { applyBurstRound, createBurstState, isBurstRound } from '../LineageBurst';
import { planAcademyEncounterBond } from './AcademyEncounterBond';
import familyConfigJson from '../../../../resources/data/family-config.json';
import { ACADEMY_GRADUATION_EVENTS, ACADEMY_SUMMER_GRAD_CONFIG, findSummerGradEvent, isGraduationEventId, summerEventsForSeason } from './AcademySummerGradEvents';
import { findAcademyChainSegment, nextAcademyChainEvent } from './AcademyEventChain';
import { legacyHintCounts } from './AcademyLegacyHint';
import { resetSeason } from './AcademyQuickLearnTrait';
import { findHiddenEvents } from './AcademyHiddenEvent';
import { findSecretRoute } from './AcademySecretRoutes';
import { ACADEMY_TACTIC_TIER_TABLE } from './AcademyGraduationPurchase';
import { challengeTrainGainPct } from './AcademyChallengeAffix';
import { ACADEMY_MIDTERM_HINT_CONFIG, addHintLevel, pickLearnedHintOffer } from './AcademyMidtermHint';
import { gambleNarrationKeys, getGambleEvent, listGambleEvents, resolveGamble, type GambleEffects } from './AcademyGambleOption';
import { applyBreakthroughGrowth, rollBreakthrough } from './AcademyTrainBreakthrough';
import { settleOutingLinkage } from './AcademyOutingLinkage';
import { applyTermPct, pickTermTheme, termModifiersOf } from './AcademyTermTheme';
import { earnKnowledge, createKnowledgeLedger, earnSnapshotKnowledge, readSnapshotKnowledgeLedger, type KnowledgeSource } from './AcademyKnowledgeLedger';
import { ACADEMY_SKILL_POINT_CONFIG } from './AcademySkillPointLedger';
import {
    ACADEMY_TALENT_AWAKEN_EFFECT_RULES,
    clampAwakenTrainGainPct,
    readTalentAwakenState,
    rollTalentAwaken,
    talentAwakenPrimaryStat,
} from './AcademyTalentAwaken';
import {
    SCHOOL_EVENT_SEASONS,
    SchoolEventContext,
    SchoolRandomEvent,
    parseSchoolRandomEvents,
    pickSchoolRandomEvent,
    settleSchoolEvent,
} from './AcademySchoolEventEngine';
import { isAdultAge, mentionsBrew } from '../AdultGate';
import lifeSchoolEventsJson from '../../../../resources/data/life-school-random-events.json';
import campusEventsJson from '../../../../resources/data/academy-campus-events.json';
import {
    ACADEMY_COMING_OF_AGE_TURN,
    ACADEMY_CONTROL_EFFICIENCY_PCT,
    ACADEMY_ENERGY_MAX,
    ACADEMY_STAT_BIAS_PCT,
    ACADEMY_STAT_CAP,
    ACADEMY_STAT_KEYS,
    ACADEMY_STAT_TOTAL_CAP,
    ACADEMY_TACTIC_SLOTS,
    ACADEMY_TRAIT_SLOTS,
    parseAcademyTraitSwap,
    ACADEMY_TOTAL_TURNS,
    ACADEMY_YEAR_TURNS,
    isAcademyYearEnd,
    academyYearOf,
    academyStatTotal,
    clampAcademyStats,
    AcademyActionPayload,
    AcademyControlMode,
    AcademyId,
    AcademyInterruptKind,
    AcademyMentorTrainEffect,
    AcademyMidtermPolicy,
    AcademyStateSnapshot,
    AcademyStatKey,
    AcademyStats,
    AcademyTrainResult,
    ACADEMY_SCHEDULE_VERSION,
    IAcademyGimmickHandler,
    IDeterministicRng,
    academyChronicleTitleKey,
    academyChronicleDescKey,
    chronicleKindOf,
    scheduledInterruptAt,
} from './AcademyTypes';

/** 暫定數值（規格未給，PROG-2-1902） */
export const ACADEMY_TUNING = {
    trainBaseGain: 12,
    trainVarianceRange: 5,
    resonanceThresholdPct: 180,
    midtermStrengthPrimaryPct: 120,
    midtermStrengthOtherPct: 90,
    midtermBalanceLowestPct: 130,
    midtermBalanceExtraEnergy: 5,
    midtermNourishEnergyPerTurn: 10,
    abuseFloorGain: 5,
    abuseEnergyPenalty: 20,
    abuseResonanceLockTurns: 2,
    /** 先祖門風特質列入弱冠禮候選的機率（doc_spec_0310 §2.1） */
    legacyTraitSeedPct: 60,
} as const;

export const ACADEMY_MIDTERM_POLICIES: readonly AcademyMidtermPolicy[] = ['STRENGTH', 'BALANCE', 'NOURISH'];
export const ACADEMY_RESONANCE_WITNESS = 'WITNESS';
export const ACADEMY_GRADUATION_CONFIRM = 'CONFIRM';
/** 弱冠禮通用候選（學府 Gimmick 未提供時使用，暫定 id） */
export const ACADEMY_GENERIC_RITE_OPTIONS: readonly string[] = ['TACTIC_GENERIC_VALOR', 'TACTIC_GENERIC_STRATEGY', 'TACTIC_GENERIC_COMMAND'];

export class AcademyActionError extends Error {}

export interface AcademyAdmission {
    worldSeed: string;
    clanUuid: string;
    childId: string;
    academyId: AcademyId;
    admissionTurn: number;
    initialStats: AcademyStats;
    controlMode?: AcademyControlMode;
    initialEnergy?: number;
    /** 入學年齡（校內事件篩選，PROG-2-11179）；未提供則不抽校內事件 */
    childAge?: number;
    /** 入學血統（校內事件篩選，PROG-2-11179）；未提供視為 null */
    childOrigin?: string | null;
    /** 五維適性；未提供則依入學種子抽一組 */
    aptitude?: AcademyAptitude;
    /** 師承提示候選戰法 id（支援卡 hintTactics 合併結果）；入學時固定進快照 */
    hintTacticIds?: readonly string[];
    /** 傳承提示（legacyHintTacticIds 的結果）：併入提示候選，並以起手提示級數入快照；缺值＝無 */
    legacyHintTacticIds?: readonly string[];
    /** 這一局開啟跨季連鎖事件（快照記下 eventChainTriggered 空陣列；缺值＝舊存檔或不開，只抽一般季事件） */
    eventChains?: boolean;
    /** 這一局開校訓（開學與每季抽一條，修正文類／武類訓練收穫與休息回復）；缺值＝不開 */
    termThemes?: boolean;
    /** 這一局開賭一把事件（每季至多一則，二選一）；缺值＝不開 */
    gamble?: boolean;
    /** 這一局開隱藏事件（條件成立時悄悄加成並報喜）；缺值＝不開，實際還要 academy-hidden-events.json 的旗標開啟 */
    hiddenEvents?: boolean;
    /** 這一局開奧義事件（條件成立時事件送奧義）；缺值＝不開，實際還要 academy-secret-grant-events.json 的旗標開啟 */
    secretEvents?: boolean;
    /** 這一局開頓悟（訓練時低機率爆發，當次成長加倍）；缺值＝不開 */
    breakthrough?: boolean;
}

// 夾限函式搬到 AcademyTypes（避免與祈禱模組循環引用），這裡轉出給舊呼叫端
export { academyStatTotal, clampAcademyStats };

/** 把成長加到單項上，受單項與總量上限約束；回傳實際加到的點數 */
export function addAcademyStatCapped(stats: AcademyStats, key: AcademyStatKey, delta: number): number {
    const room = Math.min(ACADEMY_STAT_CAP - stats[key], ACADEMY_STAT_TOTAL_CAP - academyStatTotal(stats));
    const applied = Math.max(0, Math.min(Math.floor(delta), room));
    stats[key] += applied;
    return applied;
}

/**
 * 雙年開獎／結業印記專用種子（PROG-2-9182）：由入學根種子單向派生，與訓練路徑無關，
 * 所以同一入學重修（即使訓練選擇不同）也重播同一份開獎骰值，無法靠換打法刷結果。
 */
function deriveInheritSeedHex(rootSeedHex: string): string {
    const rng = new AcademyRng(rootSeedHex);
    rng.nextUint32('inherit-marks-root');
    return rng.seedHex;
}

/** 開獎專用 RNG：有 inheritSeedHex 時以事件鍵（回合）定位固定骰流；舊快照退回路徑種子鏈 */
function inheritRngFor(state: AcademyStateSnapshot, eventKey: number, fallback: IDeterministicRng): IDeterministicRng {
    return state.inheritSeedHex ? new AcademyRng(state.inheritSeedHex, eventKey) : fallback;
}

export function createAcademySnapshot(admission: AcademyAdmission, gimmick?: IAcademyGimmickHandler): AcademyStateSnapshot {
    const seed = deriveAcademyRootSeed(admission.worldSeed, admission.clanUuid, admission.childId, admission.academyId, admission.admissionTurn);
    return {
        schemaVersion: 1,
        academyScheduleVersion: ACADEMY_SCHEDULE_VERSION,
        clanUuid: admission.clanUuid,
        childId: admission.childId,
        academyId: admission.academyId,
        currentTurn: 1,
        energy: clampEnergy(admission.initialEnergy ?? ACADEMY_ENERGY_MAX),
        controlMode: admission.controlMode ?? AcademyControlMode.MANUAL,
        prngSeedHex: seed,
        stepIndex: 0,
        inheritSeedHex: deriveInheritSeedHex(seed),
        sessionCrashCounter: 0,
        stats: clampAcademyStats(admission.initialStats),
        learnedTactics: [],
        learnedTraits: [],
        gimmickStatePayload: gimmick ? gimmick.initGimmickState(seed) : {},
        chronicles: [],
        courseResidentBonds: {},
        pendingInterrupt: null,
        interruptOptions: [],
        midtermPolicy: null,
        resonanceLockTurns: 0,
        graduated: false,
        mood: ACADEMY_GROWTH_RULES.mood.initial,
        seasonEventsDrawn: [],
        seasonEventPending: null,
        seasonEventDoneIds: [],
        ...(admission.eventChains ? { eventChainTriggered: [] } : {}),
        ...(admission.termThemes ? termThemeFieldsFor(deriveInheritSeedHex(seed), admission.academyId, 0, []) : {}),
        ...(admission.gamble ? { gambleBigWinCount: 0, gambleDoneIds: [], gambleSeasonsDrawn: [] } : {}),
        ...(admission.breakthrough ? { breakthroughCount: 0 } : {}),
        ...(admission.hiddenEvents ? { hiddenEventSeenIds: [], hiddenEventLast: null } : {}),
        ...(admission.secretEvents ? { secretEventSeenIds: [], secretEventLast: null } : {}),
        schoolEventsDrawn: [],
        schoolEventPending: null,
        schoolEventDoneIds: [],
        childOrigin: admission.childOrigin ?? null,
        // 五維適性：入學時依快照種子固定；admission 指定了就用指定值（出身等來源）
        aptitude: admission.aptitude ?? rollAcademyAptitude(seed),
        aptitudeEnabled: isAcademyAptitudeEnabled(),
        ...(admission.childAge !== undefined ? { childAge: admission.childAge } : {}),
        knowledgeLedger: earnKnowledge(createKnowledgeLedger(), 'course', ACADEMY_SKILL_POINT_CONFIG.startingPoints, { refId: 'starting-points' }).ledger,
        academyPointsMigrated: true,
        academyHintCandidates: Array.from(new Set([...(admission.hintTacticIds ?? []), ...(admission.legacyHintTacticIds ?? [])])),
        academyHintCounts: legacyHintCounts(admission.legacyHintTacticIds ?? []),
        // 啟用 #3744 引擎掛接：缺值就不啟動，新入學一律帶初值（舊檔補值見 GameAcademySaveStore）
        injury: createInjury(),
        yearTrainByStat: {},
        yearRingByStat: {},
    };
}

// ---- 校內隨機事件（PROG-2-11179）----
// 事件表：assets/resources/data/life-school-random-events.json（12 件，PROG-2-10500）。
// 表內屬性 key 是武／統御／智／政／魅，學府五維是 str／lea／int／pol／cha，這裡先對應再進引擎。
const SCHOOL_EVENT_STAT_KEY_MAP: Readonly<Record<string, AcademyStatKey>> = {
    martial: 'str',
    command: 'lea',
    intellect: 'int',
    politics: 'pol',
    charm: 'cha',
};

function mapSchoolEventStats(src: Readonly<Record<string, number>>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const key of Object.keys(src)) {
        if (!Object.prototype.hasOwnProperty.call(SCHOOL_EVENT_STAT_KEY_MAP, key)) continue;
        const mapped = SCHOOL_EVENT_STAT_KEY_MAP[key];
        out[mapped] = (out[mapped] ?? 0) + src[key];
    }
    return out;
}

function toAcademySchoolEvent(event: SchoolRandomEvent): SchoolRandomEvent {
    return {
        ...event,
        trigger: {
            ...event.trigger,
            minStats: event.trigger.minStats ? mapSchoolEventStats(event.trigger.minStats) : undefined,
        },
        options: event.options.map((o) => ({
            ...o,
            statDelta: mapSchoolEventStats(o.statDelta),
            check: o.check ? {
                ...o.check,
                stat: SCHOOL_EVENT_STAT_KEY_MAP[o.check.stat] ?? o.check.stat,
                success: { ...o.check.success, statDelta: mapSchoolEventStats(o.check.success.statDelta) },
                fail: { ...o.check.fail, statDelta: mapSchoolEventStats(o.check.fail.statDelta) },
            } : undefined,
        })),
    };
}

// 校園事件 30 則與原事件表同格式，併成一個候選池
const SCHOOL_EVENT_PARSED = parseSchoolRandomEvents({ events: [...lifeSchoolEventsJson.events, ...campusEventsJson.events] });
/** 格式錯的事件已被略過，錯誤內容見 ACADEMY_SCHOOL_EVENT_ERRORS */
export const ACADEMY_SCHOOL_EVENTS: readonly SchoolRandomEvent[] = SCHOOL_EVENT_PARSED.events.map(toAcademySchoolEvent);
export const ACADEMY_SCHOOL_EVENT_ERRORS: readonly string[] = SCHOOL_EVENT_PARSED.errors;

/**
 * 校內事件的抽選回合：季首 + 6（回合 7、16、25、34）。
 * 季事件在季首 + 4（5、14、23、32），期中／弱冠在 18、27，兩者都不撞，平時不會互相順延。
 */
export const SCHOOL_EVENT_DRAW_OFFSET_IN_SEASON = 6;

export function schoolEventDrawTurn(seasonIndex: number): number {
    return seasonIndex * ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason + 1 + SCHOOL_EVENT_DRAW_OFFSET_IN_SEASON;
}

/** 在 turn 這回合開始前，尚未抽過的校內事件季槽已到期（含順延）；回傳最早到期的季序，沒有則 null */
export function dueSchoolEventIndex(turn: number, drawn: readonly number[] | undefined): number | null {
    const current = seasonIndexOf(turn);
    for (let s = 0; s <= current; s++) {
        if (drawn && drawn.indexOf(s) >= 0) continue;
        if (turn >= schoolEventDrawTurn(s)) return s;
    }
    return null;
}

function schoolEventContextOf(state: AcademyStateSnapshot, season: string): SchoolEventContext {
    return {
        season,
        // 缺值時 age=0，不在 15～18 歲範圍內，等於不抽（舊存檔沒有 childAge）
        age: state.childAge ?? 0,
        childOrigin: state.childOrigin ?? null,
        doneEventIds: state.schoolEventDoneIds ?? [],
        mentorBond: state.schoolMentorBond ?? {},
        stats: state.stats,
        mood: state.mood,
        knowledgePoints: readSnapshotKnowledgeLedger(state).balance,
    };
}

/**
 * 抽一件校內事件（同一修業期不重複），掛成 SCHOOL_EVENT 打斷點。
 * 沒有合格事件時不掛打斷點，但該季槽位仍記為已抽（與季事件池抽空的做法一致）。
 */
function drawSchoolEvent(state: AcademyStateSnapshot, slot: number, rng: IDeterministicRng): boolean {
    state.schoolEventsDrawn = [...(state.schoolEventsDrawn ?? []), slot];
    const event = pickSchoolRandomEvent(
        ACADEMY_SCHOOL_EVENTS,
        schoolEventContextOf(state, SCHOOL_EVENT_SEASONS[slot]),
        rng,
        `school-event-${slot}`,
    );
    if (!event) {
        state.schoolEventPending = null;
        state.pendingInterrupt = null;
        state.interruptOptions = [];
        return false;
    }
    state.schoolEventPending = event.id;
    state.pendingInterrupt = 'SCHOOL_EVENT';
    state.interruptOptions = event.options.filter((o) => !o.adultOnly || isAdultAge(state.childAge)).map((o) => o.id);
    return true;
}

/** 校內事件選項結算：好感寫入 schoolMentorBond，屬性依學府五維上限夾限，事件進已完成清單，寫一條紀錄 */
function applySchoolEventOption(state: AcademyStateSnapshot, optionId: string): void {
    const event = ACADEMY_SCHOOL_EVENTS.find((e) => e.id === state.schoolEventPending);
    if (!event) throw new AcademyActionError(`校內事件 ${state.schoolEventPending} 不存在`);
    const settled = settleSchoolEvent(event, optionId, schoolEventContextOf(state, SCHOOL_EVENT_SEASONS[seasonIndexOf(state.currentTurn)]));
    const option = event.options.find((o) => o.id === optionId);
    state.schoolMentorBond = settled.mentorBond;
    state.stats = clampAcademyStats(settled.stats as AcademyStats);
    state.schoolEventDoneIds = settled.doneEventIds;
    // 心情與學識點：只有選項真的帶了變動才寫回，舊事件與舊存檔的欄位保持缺值
    if (settled.moodApplied !== 0) state.mood = settled.mood;
    if (settled.knowledgeApplied > 0) {
        state.knowledgeLedger = earnSnapshotKnowledge(state, 'course', settled.knowledgeApplied, { refId: `school-event:${event.id}`, turn: state.currentTurn });
        state.academyPointsMigrated = true;
    }
    state.schoolEventPending = null;
    state.chronicles.push({
        turn: state.currentTurn,
        kind: 'SCHOOL_EVENT', title: academyChronicleTitleKey('SCHOOL_EVENT'),
        description: academyChronicleDescKey('event_pair'),
        // 有成敗判定的事件記「標題鍵＋結果鍵」，顯示端換語系（AcademyChronicleText）
        descArgs: settled.outcome && event.titleKey
            ? [event.titleKey, settled.outcome.textKey]
            : [zhTwOf(event.title), option ? zhTwOf(option.label) : optionId],
        highlightScore: 1,
    });
}

function zhTwOf(map: Readonly<Record<string, string>>): string {
    return map['zh-TW'] ?? Object.values(map)[0] ?? '';
}

export function cloneAcademySnapshot(snapshot: AcademyStateSnapshot): AcademyStateSnapshot {
    return JSON.parse(JSON.stringify(snapshot)) as AcademyStateSnapshot;
}

/** 推進一步：回傳新快照，輸入不變 */
export function resolveAcademyAction(
    snapshot: AcademyStateSnapshot, action: AcademyActionPayload, gimmick?: IAcademyGimmickHandler,
): AcademyStateSnapshot {
    const state = cloneAcademySnapshot(snapshot);
    const rng = new AcademyRng(state.prngSeedHex, state.stepIndex);
    applyAction(state, action, rng, gimmick);
    if (state.controlMode === AcademyControlMode.AUTO) {
        for (let guard = 0; guard < 16 && !state.graduated; guard++) {
            if (state.pendingInterrupt) {
                applyAction(state, autoResolveChoice(state), rng, gimmick);
            } else if (gimmick?.blockingInteraction?.(state) && gimmick.autoInteraction) {
                applyAction(state, { actionType: 'GIMMICK_INTERACT', selectedOptionId: gimmick.autoInteraction(state) }, rng, gimmick);
            } else {
                break;
            }
        }
    }
    state.prngSeedHex = rng.seedHex;
    state.stepIndex = rng.stepIndex;
    return state;
}

/** 抽一條校訓：回要寫進快照的欄位（目前校訓、本局抽過的不同校訓） */
function termThemeFieldsFor(rootKey: string, academyId: string, seasonIndex: number, drawn: readonly string[]): { termThemeId: string; termThemeIds: string[] } {
    const pick = pickTermTheme(rootKey, academyId, seasonIndex);
    return { termThemeId: pick.id, termThemeIds: drawn.indexOf(pick.id) >= 0 ? [...drawn] : [...drawn, pick.id] };
}

const TERM_WEN_STATS: readonly AcademyStatKey[] = ['int', 'pol', 'cha'];

/** 校訓修正：訓練多（少）拿幾成收穫、休息多（少）回幾成精力；只在這一局開了校訓時才動 */
function applyTermThemeEffects(state: AcademyStateSnapshot, pre: { stats: Readonly<AcademyStats>; energy: number }, action: AcademyActionPayload, gainCeiling: number = Number.POSITIVE_INFINITY): void {
    if (!state.termThemeId) return;
    const mod = termModifiersOf(state.termThemeId);
    if (action.actionType === 'TRAIN' && action.targetStat) {
        const gain = state.stats[action.targetStat] - pre.stats[action.targetStat];
        if (gain <= 0) return;
        const pct = TERM_WEN_STATS.indexOf(action.targetStat) >= 0 ? mod.wenTrainPct : mod.wuTrainPct;
        // 校訓加成也受總倍率封頂：本回合總成長不超過 ceiling
        const extra = Math.min(applyTermPct(gain, pct), Math.max(gain, gainCeiling)) - gain;
        // 加成走上限夾限；減成最多減到這回合訓練前的值（不會把原本的數值扣掉）
        if (extra > 0) addAcademyStatCapped(state.stats, action.targetStat, extra);
        else state.stats[action.targetStat] = Math.max(pre.stats[action.targetStat], state.stats[action.targetStat] + extra);
    } else if (action.actionType === 'REST') {
        const extra = Math.round(Math.max(0, state.energy - pre.energy) * mod.restRecoverPct / 100);
        state.energy = clampEnergy(state.energy + extra, state.energyMax);
    }
}

function applyAction(state: AcademyStateSnapshot, action: AcademyActionPayload, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): void {
    if (state.graduated) throw new AcademyActionError('已結業，不能再推進');
    if (action.actionType === 'RESOLVE_INTERRUPT') {
        resolveInterrupt(state, action.selectedOptionId, rng, gimmick);
        return;
    }
    if (state.pendingInterrupt) {
        throw new AcademyActionError(`尚有待處理的打斷點 ${state.pendingInterrupt}`);
    }
    if (action.actionType === 'GIMMICK_INTERACT') {
        if (!gimmick?.onInteract) throw new AcademyActionError('此學府沒有專屬互動');
        gimmick.onInteract(state, action.selectedOptionId, rng);
        return;
    }
    const blocking = gimmick?.blockingInteraction?.(state);
    if (blocking) {
        throw new AcademyActionError(`須先完成學府專屬互動 ${blocking}`);
    }
    gimmick?.onTurnStart(state, rng);
    applyLineageBurstAtTurn(state);
    let resonance = false;
    let gainCeiling = Number.POSITIVE_INFINITY;
    let injuredNow = false;
    const hadCamp = activeSummerCamp(state) !== null;
    state.lastTrainMentorEffect = null;
    state.lastTrainFx = null;
    const preTerm = { stats: { ...state.stats }, energy: state.energy };
    if (action.actionType === 'TRAIN') {
        if (!action.targetStat) throw new AcademyActionError('TRAIN 必須指定 targetStat');
        const outcome = applyTrain(state, action.targetStat, rng, gimmick);
        state.seasonTrainTurns = (state.seasonTrainTurns ?? 0) + 1;
        const byStat = state.seasonTrainByStat ?? {};
        state.seasonTrainByStat = { ...byStat, [action.targetStat]: (byStat[action.targetStat] ?? 0) + 1 };
        // 學識點：失敗的訓練也給（預算表以訓練回合計）
        grantPoints(state, pointsForTrain(action.targetStat));
        resonance = outcome.resonance;
        gainCeiling = outcome.gainCeiling;
        state.lastTrainMentorEffect = outcome.mentor;
        state.lastTrainFx = outcome.fx;
        const moodRules = ACADEMY_GROWTH_RULES.mood;
        if (ACADEMY_MOOD_STAGES.enabled && outcome.failed) state.mood = moodAfterTrainFail(clampMood(state.mood)); // 五段心情：失敗 -1 段（PROG-2-12602）
        else state.mood = clampMood(clampMood(state.mood) + (outcome.failed ? moodRules.trainFailDelta : moodRules.trainSuccessDelta));
        if (ACADEMY_MOOD_STAGES.enabled && !outcome.failed) state.mood = moodAfterTrainSuccessP1(clampMood(state.mood), moodP1Roll(state, 'train')); // P1：成功後 20% 額外掉 1 段
        injuredNow = rollTrainSprain(state, action.targetStat, preTerm.energy);
        tallyYearAfterTrain(state, action.targetStat, outcome.fx.rainbow);
    } else if (action.actionType === 'OUTING' || action.actionType === 'RECUPERATE') {
        const moodBeforeOuting = clampMood(state.mood);
        applyOutingOrRecuperate(state, action.actionType, rng, action.selectedOptionId);
        // 五段心情：外出固定 +1 段，取代出遊事件的心情數值（PROG-2-12602）
        if (ACADEMY_MOOD_STAGES.enabled && action.actionType === 'OUTING') state.mood = shiftMoodStages(moodBeforeOuting, 1);
        if (ACADEMY_MOOD_STAGES.enabled && action.actionType === 'OUTING') applyOutingMoodEvent(state, action.selectedOptionId);
        if (hadCamp && action.actionType === 'OUTING') consumeSummerCampOuting(state);
        if (action.actionType === 'RECUPERATE') cureInjuryAtInfirmary(state);
    } else {
        state.energy = clampEnergy(state.energy + rollEnergyRange(ACADEMY_GROWTH_RULES.energy.restGain, rng, 'rest-energy'), state.energyMax);
        state.mood = ACADEMY_MOOD_STAGES.enabled ? recoverOnRestP1(clampMood(state.mood), moodP1Roll(state, 'rest')) : clampMood(clampMood(state.mood) + ACADEMY_GROWTH_RULES.mood.restDelta);
        cureInjuryAtInfirmary(state);
    }
    if (ACADEMY_MOOD_STAGES.enabled) applyMoodTurnEventP1(state); // P1：每回合相遇或事件 +1／-1 段（有升降才寫紀事，浮字讀紀事）
    applyTermThemeEffects(state, preTerm, action, gainCeiling);
    if (!injuredNow) tickInjuryAtTurnEnd(state);
    if (hadCamp) advanceSummerCamp(state);
    const fatigueAct = action.actionType === 'OUTING' || action.actionType === 'RECUPERATE'
        ? fatigueActionFor(action.actionType) : action.actionType === 'TRAIN' ? 'TRAIN' : 'REST';
    if (fatigueAct) state.academyFatigue = recordTurn(readAcademyFatigue(state.academyFatigue), fatigueAct);
    gimmick?.onTurnEnd(state, rng);
    endTurn(state, resonance, rng, gimmick);
    mountOutingChainSegment(state);
}

/** P1 心情擲骰：[0,100)，用該局種子按回合與用途取（同局同回合同結果，不動引擎種子鏈） */
function moodP1Roll(state: Readonly<AcademyStateSnapshot>, purpose: string): number {
    const label = `mood-p1-${purpose}`;
    return academyTurnRng(state, label).nextInt(100, label);
}

/**
 * P1 每回合心情起伏：10% 升 1 段、10% 降 1 段（同一擲骰）。段位真的有變才寫一則紀事（附原因句 key），
 * 畫面層讀這則紀事跳浮字；已在頂／底段推不動時不寫。
 */
function applyMoodTurnEventP1(state: AcademyStateSnapshot): void {
    const before = clampMood(state.mood);
    const after = moodAfterTurnEventP1(before, moodP1Roll(state, 'turn'));
    state.mood = after;
    const diff = moodStageOf(after) - moodStageOf(before);
    if (diff === 0) return;
    const ev = pickMoodTurnEvent(diff > 0 ? 'up' : 'down', moodP1Roll(state, 'turn-line'));
    if (!ev) return;
    state.chronicles.push({ turn: state.currentTurn, kind: 'SCHOOL_EVENT', title: academyChronicleTitleKey('SCHOOL_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [ACADEMY_CHRONICLE_TAG_MOOD_TURN, ev.lineKey], highlightScore: 0 });
}

/**
 * 結業時補一則考場趣聞進紀事（academy-exam-anecdotes.json 的 enabled 預設 false，關閉時什麼都不做）。
 * 成績等級用結業評級（academyGradeOf），學府用 academyId，種子取結業回合的 exam-anecdote 標籤；整局只會在結業結算一次。
 */
function pushGraduationExamAnecdote(state: AcademyStateSnapshot): void {
    if ((ACADEMY_EXAM_ANECDOTE_DATA as unknown as { enabled?: boolean }).enabled !== true) return;
    const grade = academyGradeOf(state.stats, midtermMissRatingDeduction(state.midtermMissed));
    const key = pickAcademyExamAnecdoteKey(state.academyId, grade, academyTurnRng(state, 'exam-anecdote').nextUint32('exam-anecdote'));
    if (key === null) return;
    state.chronicles.push({ turn: state.currentTurn, kind: 'SCHOOL_EVENT', title: academyChronicleTitleKey('SCHOOL_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [ACADEMY_CHRONICLE_TAG_EXAM, key], highlightScore: 0 });
}

/**
 * 五段心情開啟時，外出後再抽一則心情事件（依去處選池，茶館＝聽戲；種子＝本回合 mood-event 標籤，同局同回合必同結果）。
 * 效果只有五維（正值受上限約束、負值不低於 0）與一筆紀事；心情一律只靠外出固定 +1 段（總PM 12/22 裁定：不疊加），
 * 事件資料裡的 stageDelta／moodDelta 保留在資料檔，但外出流程不套用。每次外出只呼叫一次。
 */
function applyOutingMoodEvent(state: AcademyStateSnapshot, placeId?: string): void {
    const ev = pickAcademyMoodEvent(moodActivityForPlace(placeId), academyTurnRng(state, 'mood-event').nextUint32('mood-event'));
    if (!ev) return;
    for (const key of ACADEMY_STAT_KEYS) {
        const d = ev.statDelta[key] ?? 0;
        if (d > 0) addAcademyStatCapped(state.stats, key, d);
        else if (d < 0) state.stats[key] = Math.max(0, state.stats[key] + d);
    }
    state.chronicles.push({ turn: state.currentTurn, kind: 'SCHOOL_EVENT', title: academyChronicleTitleKey('SCHOOL_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [ACADEMY_CHRONICLE_TAG_OUTING, ev.lineKey], highlightScore: 0 });
}

/** 出遊觸發的連鎖段：回合收尾後沒有其他打斷點時，掛成季事件打斷點（彈窗）；有別的打斷點就留到下次。 */
function mountOutingChainSegment(state: AcademyStateSnapshot): void {
    const id = state.outingChainPending;
    if (!id || state.graduated || state.pendingInterrupt) return;
    const segment = findAcademyChainSegment(id);
    state.outingChainPending = undefined;
    if (!segment) return;
    state.seasonEventPending = id;
    state.pendingInterrupt = 'SEASON_EVENT';
    state.interruptOptions = segment.options.map((o) => o.id);
}

// ---- 受傷／夏訓掛接（PROG-2-11471）：state.injury、state.summerCamp 缺值時全部不啟動 ----

/** 訓練後擲扭傷：injury 欄位有值（已啟用）才擲；亂數取本回合獨立種子，不動引擎種子鏈。preEnergy＝練習前精力（受傷依精力開關用）。回傳本回合是否新受傷 */
function rollTrainSprain(state: AcademyStateSnapshot, target: AcademyStatKey, preEnergy: number): boolean {
    if (state.injury === undefined) return false;
    let roll = academyTurnRng(state, `sprain|${target}`).nextInt(FAILURE_RATE_DENOMINATOR, 'sprain-roll') / FAILURE_RATE_DENOMINATOR;
    if (ACADEMY_MOOD_STAGES.enabled) roll = applyMoodToSprainRoll(roll, state.mood); // 極差 x2／差 x1.5（PROG-2-12602）
    const result = rollSprain(readAcademyInjury(state.injury), roll, injuryBaseTriggerPctOf(preEnergy));
    if (!result.injuredNow) return false;
    state.injury = result.state;
    state.chronicles.push({ turn: state.currentTurn, kind: 'TRAIN_SPRAIN', title: academyChronicleTitleKey('TRAIN_SPRAIN'), description: academyChronicleDescKey('train_sprain'), descArgs: [target], highlightScore: 0 });
    return true;
}

// ---- 學年累計與女神祈禱掛接（PROG-2-11471，審查 H1／H2）：yearTrainByStat 缺值（舊存檔、未啟用）時全部不啟動 ----

/** 每回合訓練記一次該維；彩圈訓練另記彩圈 */
function tallyYearAfterTrain(state: AcademyStateSnapshot, target: AcademyStatKey, rainbow: boolean): void {
    if (state.yearTrainByStat === undefined) return;
    state.yearTrainByStat = tallyYearTrain(state, target).yearTrainByStat;
    if (rainbow) state.yearRingByStat = tallyYearRing(state, target).yearRingByStat;
}

/** 學年末（第 18／36 回合結束）：先女神祈禱、五維改為祈禱後值，結業評級才用祈禱後的五維；已祈禱過不重領 */
function settleYearEndAtTurnEnd(state: AcademyStateSnapshot): void {
    if (state.yearTrainByStat === undefined) return;
    if (!isAcademyYearEnd(state.currentTurn)) return;
    const year = academyYearOf(state.currentTurn);
    if (hasGoddessPrayerFor(state, year)) return;
    const mentors: AcademyPrayerMentor[] = academyCourseRoster(state).map((m) => ({ id: m.id, bond: m.bond, specialty: m.specialty }));
    const yearStart = state.currentTurn - ACADEMY_YEAR_TURNS;
    const flawlessYear = !state.chronicles.some((c) => chronicleKindOf(c) === 'TRAIN_FAILED' && c.turn > yearStart);
    const outcome = settleYearEndPrayer(state, { year, isFinalYear: state.currentTurn >= ACADEMY_TOTAL_TURNS, mentors, flawlessYear });
    if (!outcome.prayer) return;
    state.stats = outcome.snapshot.stats;
    if (outcome.snapshot.knowledgeLedger) {
        state.knowledgeLedger = outcome.snapshot.knowledgeLedger;
        state.academyPointsMigrated = true;
    }
    state.goddessPrayer = outcome.snapshot.goddessPrayer;
    const reset = resetYearTally(state);
    state.yearTrainByStat = reset.yearTrainByStat;
    state.yearRingByStat = reset.yearRingByStat;
    state.chronicles.push({ turn: state.currentTurn, kind: 'GODDESS_PRAYER', title: academyChronicleTitleKey('GODDESS_PRAYER'), description: academyChronicleDescKey('goddess_prayer'), descArgs: [year, outcome.grade, outcome.ratingScore], highlightScore: 2 });
}

/** 休息／療養＝保健室歇息：受傷中立即痊癒（restClearsInjury 為 false 時不處理） */
function cureInjuryAtInfirmary(state: AcademyStateSnapshot): void {
    if (state.injury === undefined) return;
    const result = restAtInfirmary(readAcademyInjury(state.injury));
    if (!result.ok) return;
    state.injury = result.state;
    state.chronicles.push({ turn: state.currentTurn, kind: 'INJURY_HEALED', title: academyChronicleTitleKey('INJURY_HEALED'), description: academyChronicleDescKey('injury_healed_rest'), highlightScore: 0 });
}

/** 回合末推進傷勢；受傷當回合不扣，所以持續回合數指「之後」受影響的回合 */
function tickInjuryAtTurnEnd(state: AcademyStateSnapshot): void {
    if (state.injury === undefined) return;
    const current = readAcademyInjury(state.injury);
    if (!isInjured(current)) return;
    const result = tickInjuryTurn(current);
    state.injury = result.state;
    if (result.healed) {
        state.chronicles.push({ turn: state.currentTurn, kind: 'INJURY_HEALED', title: academyChronicleTitleKey('INJURY_HEALED'), description: academyChronicleDescKey('injury_healed_time'), highlightScore: 0 });
    }
}

/** 夏訓期間外出：用掉一次夏訓附帶的外出事件（次數來自 academy-summer-camp.json），沒有剩餘就不動 */
function consumeSummerCampOuting(state: AcademyStateSnapshot): void {
    const camp = readSummerCampState(state.summerCamp);
    if (!camp || camp.outingEventsLeft <= 0) return;
    state.summerCamp = { ...camp, outingEventsLeft: camp.outingEventsLeft - 1 };
}

/**
 * 夏訓開始（PROG-2-11574）：回傳帶夏訓狀態的新快照，輸入不變；不合條件丟 AcademyActionError。
 * 窗口＝夏訓起點回合 ～ 弱冠回合 − 夏訓回合數（目前 19～23），確保四回合練完不跨過弱冠；精力須夠扣完全程仍不低於下限。
 * 快照已有夏訓狀態（進行中或已練完）一律拒絕：存檔重入不會重開，同一次夏訓加成只算一遍。
 */
export function startAcademySummerCamp(state: Readonly<AcademyStateSnapshot>, policy: AcademySummerCampPolicy): AcademyStateSnapshot {
    if (state.graduated) throw new AcademyActionError('已結業，不能開始夏訓');
    const first = summerCampStartTurn();
    const last = ACADEMY_COMING_OF_AGE_TURN - summerCampRules().turns;
    if (state.currentTurn < first || state.currentTurn > last) {
        throw new AcademyActionError(`夏訓只能在第 ${first}～${last} 回合開始，現在是第 ${state.currentTurn} 回合`);
    }
    if (readSummerCampState(state.summerCamp)) throw new AcademyActionError('這個學年的夏訓已經開始或結束，不能再開');
    if (!canStartSummerCamp(state.energy).ok) throw new AcademyActionError('精力不足，不能開始夏訓');
    const next = cloneAcademySnapshot(state as AcademyStateSnapshot);
    next.summerCamp = startSummerCamp(policy);
    return next;
}

/** 夏訓進行中的回合結束：記一回合，練完留下紀事 */
function advanceSummerCamp(state: AcademyStateSnapshot): void {
    const camp = readSummerCampState(state.summerCamp);
    if (!camp) return;
    const next = recordSummerCampTurn(camp);
    state.summerCamp = next;
    if (isSummerCampComplete(next)) {
        state.chronicles.push({ turn: state.currentTurn, kind: 'SUMMER_CAMP_END', title: academyChronicleTitleKey('SUMMER_CAMP_END'), description: academyChronicleDescKey('summer_camp_end'), highlightScore: 1 });
    }
}

/**
 * 外出後抽相遇：outingEncounterCandidates 有候選才抽。先以好感 0 定出相遇對象（同種子必同人），
 * 再用該武將現有好感重算增量後好感；好感寫入 schoolMentorBond。
 */
function applyOutingEncounter(state: AcademyStateSnapshot, rootKey: string, placeKey: string, mood: number): void {
    const candidates = state.outingEncounterCandidates ?? [];
    if (candidates.length === 0) return;
    const input = {
        rootKey,
        turn: state.currentTurn,
        seasonIndex: seasonIndexOf(state.currentTurn),
        placeId: placeKey.slice(placeKey.lastIndexOf('.') + 1),
        mood,
        currentFavor: 0,
        candidateIds: candidates,
    };
    const first = rollAcademyOutingEncounter(input);
    if (!first.encountered || first.generalId === null) {
        state.lastOutingEncounter = null;
        return;
    }
    const bonds = { ...(state.schoolMentorBond ?? {}) };
    const favorNow = Math.max(ACADEMY_OUTING_ENCOUNTER_RULES.favor.min, Math.floor(bonds[first.generalId] ?? 0));
    const done = rollAcademyOutingEncounter({ ...input, currentFavor: favorNow });
    bonds[first.generalId] = done.newFavor;
    state.schoolMentorBond = bonds;
    state.lastOutingEncounter = {
        turn: state.currentTurn,
        generalId: first.generalId,
        titleKey: done.titleKey ?? '',
        lineKey: done.lineKey ?? '',
        favorDelta: done.favorDelta,
        newFavor: done.newFavor,
        bondCandidate: done.bondCandidate,
    };
    recordAcademyOutingBond(state);
}

/**
 * 把最近一次外出相遇轉成結緣好感寫入指令，記進快照（outingBondFavorWrites／WriteKeys／Candidates）。
 * 冪等：同一筆相遇（同季、同學員、同武將、同回合）的鍵已記過就不再追加，重入安全。
 * 就地修改傳入快照並回傳同一物件；沒有相遇紀錄時原樣不動。
 */
export function recordAcademyOutingBond<T extends AcademyStateSnapshot>(state: T): T {
    const rec = state.lastOutingEncounter;
    if (!rec) return state;
    const plan = planAcademyEncounterBond(
        [{
            pupilId: state.childId,
            turn: rec.turn,
            seasonIndex: seasonIndexOf(rec.turn),
            result: {
                encountered: true,
                generalId: rec.generalId,
                titleKey: rec.titleKey,
                lineKey: rec.lineKey,
                favorDelta: rec.favorDelta,
                newFavor: rec.newFavor,
                bondCandidate: rec.bondCandidate,
                chancePct: 0,
            },
        }],
        { bondAffinityToMarry: familyConfigJson.bondAffinityToMarry },
        state.outingBondWriteKeys ?? [],
    );
    if (plan.favorWrites.length > 0) {
        state.outingBondFavorWrites = [...(state.outingBondFavorWrites ?? []), ...plan.favorWrites];
        state.outingBondWriteKeys = [...(state.outingBondWriteKeys ?? []), ...plan.writeKeys];
    }
    if (plan.candidates.length > 0) {
        const known = state.outingBondCandidates ?? [];
        const fresh = plan.candidates.filter(
            (c) => !known.some((k) => k.pupilId === c.pupilId && k.generalId === c.generalId && k.seasonIndex === c.seasonIndex),
        );
        if (fresh.length > 0) state.outingBondCandidates = [...known, ...fresh];
    }
    return state;
}

/** 目前的負面狀態：通用欄位與潁川舊欄位（gimmickStatePayload.negativeTraits）聯集（G15） */
export function academyNegativeStatuses(state: Readonly<AcademyStateSnapshot>): string[] {
    const legacy = normalizeNegativeStatuses(undefined, state.gimmickStatePayload as { negativeTraits?: unknown });
    return normalizeNegativeStatuses([...normalizeNegativeStatuses(state.negativeStatuses), ...legacy]);
}

/** 出遊／療養：數值由 AcademyOutingRecuperate 判定，精力與心情夾限在這裡做（G15） */
function applyOutingOrRecuperate(state: AcademyStateSnapshot, kind: OutingRecuperateAction, rng: IDeterministicRng, placeId?: string): void {
    const base = { outingUsedSeasons: normalizeOutingUsedSeasons(state.outingUsedSeasons), negativeStatuses: academyNegativeStatuses(state) };
    let result;
    try {
        result = kind === 'OUTING' ? applyOuting(base, seasonIndexOf(state.currentTurn) + 1, rng) : applyRecuperate(base, rng);
    } catch (e) {
        throw new AcademyActionError((e as Error).message);
    }
    state.outingUsedSeasons = [...result.state.outingUsedSeasons];
    state.negativeStatuses = [...result.state.negativeStatuses];
    const payload = state.gimmickStatePayload as { negativeTraits?: unknown };
    if (Array.isArray(payload.negativeTraits)) payload.negativeTraits = [...result.state.negativeStatuses];
    let energyGain = result.energyGain;
    let moodDelta = result.moodDelta;
    let eventRecord: { turn: number; titleKey: string; lineKey: string; placeKey?: string } =
        { turn: state.currentTurn, titleKey: result.eventTitleKey, lineKey: result.eventLineKey };
    if (kind === 'OUTING') {
        // 出遊事件依季節從 academy-outing-events.json 抽（確定性種子：根種子鍵＋回合）；數值改採事件本身的範圍
        const rootKey = state.inheritSeedHex ?? `${state.clanUuid}|${state.childId}|${state.academyId}`;
        const pick = pickAcademyOutingEvent(rootKey, state.currentTurn, seasonIndexOf(state.currentTurn), placeId);
        energyGain = pick.energyGain;
        moodDelta = pick.moodDelta;
        eventRecord = { turn: state.currentTurn, titleKey: pick.titleKey, lineKey: pick.lineKey, placeKey: pick.placeKey };
        applyOutingEncounter(state, rootKey, pick.placeKey, clampMood(state.mood));
        // 出遊事件帶的勁敵互動與連鎖段：結算寫回快照；連鎖段等回合收尾後掛成打斷點（彈窗）
        const linked = settleOutingLinkage({
            eventId: pick.id,
            playerSchoolId: state.academyId,
            seasonIndex: seasonIndexOf(state.currentTurn),
            rivalRecords: state.rivalRecords,
            chainTriggered: state.eventChainTriggered,
            seasonEventDoneIds: state.seasonEventDoneIds,
        });
        state.rivalRecords = { ...linked.rivalRecords };
        if (linked.chainSegmentId && state.eventChainTriggered) {
            state.eventChainTriggered = [...linked.chainTriggered];
            state.outingChainPending = linked.chainSegmentId;
        }
    }
    state.energy = clampEnergy(state.energy + energyGain, state.energyMax);
    state.mood = clampMood(clampMood(state.mood) + moodDelta);
    state.lastOutingEvent = eventRecord;
}

/** 單次訓練結算結果：resonance 供打斷點判定；mentor／fx 供畫面演出（PROG-2-10496／11258） */
export interface AcademyTrainOutcome {
    resonance: boolean;
    mentor: AcademyMentorTrainEffect | null;
    /** 本次訓練是否失敗（失敗率判定） */
    failed: boolean;
    fx: IAcademyTrainFx;
    /** 本次訓練的總倍率封頂值（無適性資料為 Infinity）；頓悟與校訓加成共用 */
    gainCeiling: number;
}

/** 失敗率曲線的起點（精力 ≥ 此值為 0%）。provisional，待數值 PM 核定（PROG-2-12570） */
export const FAIL_CURVE_KNEE_VIGOR = 70;
/** 精力 0 時的失敗率上限。provisional，待數值 PM 核定（PROG-2-12570） */
export const FAIL_CURVE_MAX_RATE = 0.6;

/**
 * 訓練失敗率（精力連續曲線，PROG-2-12570）。取代舊的精力分段（30/70 跳變）。
 * 精力 ≥ 70 為 0%；70 以下以 MAX × ((70 − 精力) / 70)² 平滑上升，精力 0 為 60%。
 * 值域連續、單調不增（精力越低失敗率越高），在 70 處斜率為 0，無跳變。
 */
export function failureRateForVigor(vigor: number): number {
    if (vigor >= FAIL_CURVE_KNEE_VIGOR) return 0;
    const t = (FAIL_CURVE_KNEE_VIGOR - Math.max(0, vigor)) / FAIL_CURVE_KNEE_VIGOR;
    return FAIL_CURVE_MAX_RATE * t * t;
}

/** 失敗率換成萬分比整數，供確定性 RNG 擲骰（規格的失敗率為小數，取到萬分位即足夠） */
const FAILURE_RATE_DENOMINATOR = 10000;


/** 在區間內擲骰（含頭尾）：規格 §27-28 的精力隨機區間用 */
function rollEnergyRange(range: { min: number; max: number }, rng: IDeterministicRng, salt: string): number {
    return range.min + rng.nextInt(range.max - range.min + 1, salt);
}

/** 學府 Gimmick 沒有額外倍率時的值 */
const NEUTRAL_PCT = 100;

/** 彩圈倍率：Gimmick 倍率 × 教官加成，惡意中斷鎖定期間最多 100% */
function trainBonusPct(state: Readonly<AcademyStateSnapshot>, gimmickPct: number, courseBonusPct: number): number {
    const raw = Math.floor((gimmickPct * (NEUTRAL_PCT + courseBonusPct)) / NEUTRAL_PCT);
    return state.resonanceLockTurns > 0 ? Math.min(NEUTRAL_PCT, raw) : raw;
}

/** 失敗率 0～1：精力分段 + 上一季末結算的疲勞加成 */
function trainFailRate(state: Readonly<AcademyStateSnapshot>): number {
    // 受傷加成：injury 缺值（舊存檔、未啟用）時為 0
    const injuryPct = injuryFailBonusPct(readAcademyInjury(state.injury));
    const raw = Math.min(1, failureRateForVigor(state.energy) + seasonFatigueFailBonusPct(readAcademyFatigue(state.academyFatigue)) / 100 + injuryPct / 100);
    // 學堂減失敗率（PROG-2 enginewire2，#3782）：百分點，缺值＝0 級不變，下限 0
    const base = Math.max(0, raw - failRateReductionOf(state.facilityLevel ?? 0) / 100);
    return ACADEMY_MOOD_STAGES.enabled ? applyMoodToFailRate(base, state.mood) : base;
}

/** 訓練成功時的收益（未受屬性上限截斷）；浮動值依回合固定，預覽與結算一致 */
function trainGainParts(state: Readonly<AcademyStateSnapshot>, target: AcademyStatKey, bonusPct: number): { gain: number; ceiling: number; challengeBoosted: boolean; challengeCapped: 'aptitude' | null } {
    const variance = academyTurnRng(state, `gain|${target}`).nextInt(ACADEMY_TUNING.trainVarianceRange, 'train-variance');
    const efficiency = ACADEMY_CONTROL_EFFICIENCY_PCT[state.controlMode];
    const bias = 100 + (ACADEMY_STAT_BIAS_PCT[state.academyId][target] ?? 0);
    const policy = midtermPolicyPct(state, target);
    const legacy = 100 + (state.legacySupport?.statBonusPct[target] ?? 0);
    const moodPct = ACADEMY_MOOD_STAGES.enabled ? moodStageGainPct(clampMood(state.mood)) : moodGainPct(state.mood); // 五段用專用表，關閉時走舊三段表
    // 天賦覺醒後到結業的訓練增益；未覺醒為 100，收益不變
    const awakenPct = state.talentAwakenEffect?.trainGainPct ?? NEUTRAL_PCT;
    const baseGain = Math.floor(Math.floor(((ACADEMY_TUNING.trainBaseGain + variance) * efficiency * bias * bonusPct * policy * legacy) / 10000000000) * moodPct * awakenPct / 10000);
    // 五維適性：擅長的維度成長高、不擅長的低；快照沒有適性欄位（舊存檔）時原值不變
    // 入學時適性關著的局（含舊檔）之後旗標再開也不生效：aptitudeEnabled 明確為 false 就當沒有適性
    const aptitude = state.aptitudeEnabled === false ? undefined : state.aptitude;
    const rawGain = applyAptitudeGain(baseGain, aptitude, target);
    // 學堂加成（PROG-2-11044）：0 級時 facilityBonusForTraining 回傳原值，既有收益不變
    const facilityGain = facilityBonusForTraining(state.facilityLevel ?? 0, rawGain);
    // 適性疊上學堂等倍率後的總封頂（不分適性等級）；頓悟與校訓加成也以同一個 ceiling 封頂
    const ceiling = aptitudeGainCeiling(baseGain, aptitude);
    // 學年挑戰課程成長（季挑戰＋輪替詞綴合併後的單一百分比）：乘在本次訓練收益上、四捨五入，之後才過適性封頂與屬性上限（呼叫端 addAcademyStatCapped）；0 時原值不動
    const scaled = applyInjuryAndSummerCamp(state, target, facilityGain);
    const challengePct = challengeTrainGainPct(state.currentTurn, target);
    const withChallenge = challengePct === 0 ? scaled : Math.round((scaled * (NEUTRAL_PCT + challengePct)) / NEUTRAL_PCT);
    // 結算旗標（僅挑戰加成為正、且被適性封頂截掉時才標記；旗標關閉或未截斷時不標）
    const challengeBoosted = challengePct > 0;
    const challengeCapped = challengeBoosted && withChallenge > ceiling ? 'aptitude' as const : null;
    return { gain: Math.min(withChallenge, ceiling), ceiling, challengeBoosted, challengeCapped };
}

function trainSuccessGain(state: Readonly<AcademyStateSnapshot>, target: AcademyStatKey, bonusPct: number): number {
    return trainGainParts(state, target, bonusPct).gain;
}

/** 進行中的夏訓；缺值、無法辨識或已練完都回 null（舊存檔不啟動） */
function activeSummerCamp(state: Readonly<AcademyStateSnapshot>) {
    const camp = readSummerCampState(state.summerCamp);
    return camp && !isSummerCampComplete(camp) && state.currentTurn < ACADEMY_COMING_OF_AGE_TURN ? camp : null;
}

/** 受傷成長打折、夏訓方針倍率；兩者都缺值時原值回傳（PROG-2-11471） */
function applyInjuryAndSummerCamp(state: Readonly<AcademyStateSnapshot>, target: AcademyStatKey, gain: number): number {
    let result = gain;
    const mulPct = injuryGrowthMulPct(readAcademyInjury(state.injury), target);
    if (mulPct !== 100) result = Math.floor((result * mulPct) / 100);
    const camp = activeSummerCamp(state);
    if (camp) result = applySummerCampGain(result, camp.policy, target);
    return result;
}

/** 課程卡預覽：成功時實際加到的點數與失敗率（不改快照、不消耗引擎亂數） */
export function previewAcademyTrain(state: Readonly<AcademyStateSnapshot>, target: AcademyStatKey, courseBonusPct: number): { gain: number; failRate: number } {
    const bonusPct = trainBonusPct(state, NEUTRAL_PCT, courseBonusPct);
    const gain = addAcademyStatCapped({ ...state.stats }, target, trainSuccessGain(state, target, bonusPct));
    return { gain, failRate: trainFailRate(state) };
}

/** 同格彩圈教官中有人第一次亮（記入 rainbowResonanceDoneIds），回傳 true */
function claimFirstRainbow(state: AcademyStateSnapshot, station: AcademyCourseStation): boolean {
    if (!ACADEMY_COURSE_CONFIG.firstRainbowResonance) return false;
    const done = state.rainbowResonanceDoneIds ?? [];
    const fresh = station.mentors.filter((m) => m.rainbow && done.indexOf(m.id) < 0).map((m) => m.id);
    if (fresh.length === 0) return false;
    state.rainbowResonanceDoneIds = [...done, ...fresh];
    return true;
}

/** 代表教官：彩圈優先，其次專長課；寫入既有的 lastTrainMentorEffect */
function leadMentorEffect(
    station: AcademyCourseStation, bonds: readonly AcademyBondApplied[], target: AcademyStatKey, failed: boolean,
): AcademyMentorTrainEffect | null {
    const lead = station.mentors.find((m) => m.rainbow) ?? station.mentors.find((m) => m.isSpecialty) ?? station.mentors[0];
    if (!lead) return null;
    const bond = bonds.find((b) => b.id === lead.id)!;
    return {
        generalId: lead.id,
        name: lead.name,
        position: target,
        bondGain: bond.after - bond.before,
        bondAfter: bond.after,
        resonance: lead.rainbow && !failed,
        bonusPct: NEUTRAL_PCT + lead.bonusPct,
    };
}

/** 學識點入帳（只賺不花），一律走統一帳本；舊快照缺帳本時由 readSnapshotKnowledgeLedger 轉接舊 academyPoints 當期初餘額，之後不再動舊欄位（S13） */
function grantPoints(state: AcademyStateSnapshot, amount: number, source: KnowledgeSource = 'course'): void {
    if (!Number.isInteger(amount) || amount < 0) return;
    state.knowledgeLedger = earnSnapshotKnowledge(state, source, amount, { turn: state.currentTurn });
    state.academyPointsMigrated = true;
}

/** 一次訓練給的學識點：武、智各自一欄，統／政／魅算其他 */
function pointsForTrain(stat: AcademyStatKey): number {
    const cfg = ACADEMY_SKILL_POINT_CONFIG.pointsPerTraining;
    if (stat === 'str') return cfg.STRENGTH;
    if (stat === 'int') return cfg.INTELLECT;
    return cfg.OTHER;
}

/** 給一次師承提示：從入學固定的候選中挑一個還沒學會的戰法；沒有可挑時不做事 */
function grantHint(state: AcademyStateSnapshot, rng: IDeterministicRng): void {
    const offer = pickHintOffer(
        state.academyHintCandidates ?? [],
        new Set(state.learnedTactics),
        () => rng.nextInt(1_000_000, 'hint-pick') / 1_000_000,
    );
    if (offer === null) return;
    const counts = { ...(state.academyHintCounts ?? {}) };
    counts[offer] = (counts[offer] ?? 0) + 1;
    state.academyHintCounts = counts;
    state.chronicles.push({ turn: state.currentTurn, kind: 'MASTER_HINT', title: academyChronicleTitleKey('MASTER_HINT'), description: academyChronicleDescKey('master_hint'), descArgs: [offer, hintLevelFor(counts, offer)], highlightScore: 1 });
}

/** 期中達標／結業的技能提示：從本屆已學戰法挑一個加一級（排除奧義、封頂 maxHintLevel）；沒有可挑時不做事 */
function grantLearnedHint(state: AcademyStateSnapshot, rng: IDeterministicRng): void {
    const offer = pickLearnedHintOffer(
        state.learnedTactics,
        state.academyHintCounts ?? {},
        ACADEMY_TACTIC_TIER_TABLE.secretTacticIds,
        (n) => rng.nextInt(n, 'learned-hint-pick'),
    );
    if (offer === null) return;
    const counts = addHintLevel(state.academyHintCounts ?? {}, offer);
    state.academyHintCounts = counts;
    state.chronicles.push({ turn: state.currentTurn, kind: 'MASTER_HINT', title: academyChronicleTitleKey('MASTER_HINT'), description: academyChronicleDescKey('master_hint'), descArgs: [offer, hintLevelFor(counts, offer)], highlightScore: 1 });
}

/**
 * 本回合訓練的師承提示：重大共鳴必給，否則同格有教官時擲機率；同一回合最多一次。
 * 用本回合獨立的亂數，不動引擎種子鏈（prngSeedHex／stepIndex）。
 */
function rollTrainHint(state: AcademyStateSnapshot, target: AcademyStatKey, mentorPresent: boolean, resonance: boolean): void {
    const rng = academyTurnRng(state, `hint|${target}`);
    if (resonance || (mentorPresent && rng.chance(ACADEMY_SKILL_POINT_CONFIG.mentorHintChancePct, 100, 'hint-mentor'))) {
        grantHint(state, rng);
    }
}

/** 本次訓練裡教官帶來的點數（實際增益減掉同一狀態沒有教官的增益）；只留在記憶體，不進存檔 */
let lastMentorGain: { turn: number; stat: AcademyStatKey; gain: number; mentorGain: number } | null = null;

/** 這筆訓練結果的教官增益；對不上（重開遊戲、別筆結果）回 null */
export function academyMentorGainOf(fx: Pick<IAcademyTrainFx, 'turn' | 'stat' | 'gain'> | null | undefined): number | null {
    const last = lastMentorGain;
    return fx && last && last.turn === fx.turn && last.stat === fx.stat && last.gain === fx.gain ? last.mentorGain : null;
}

function applyTrain(state: AcademyStateSnapshot, target: AcademyStatKey, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): AcademyTrainOutcome {
    const baseEnergyCost = rollEnergyRange(ACADEMY_GROWTH_RULES.energy.trainCost, rng, 'train-energy');
    // 站位與失敗率都取行動當下的狀態（Gimmick 與好感結算之前），才會和課程卡預覽一致
    const station = stationAcademyCourses(state)[target];
    const failRate = trainFailRate(state);
    const result: AcademyTrainResult = gimmick ? gimmick.onTrain(state, target, rng, baseEnergyCost) : { statBonusPct: NEUTRAL_PCT, extraEnergyCost: 0, gimmickLogs: [] };
    const bonusPct = trainBonusPct(state, result.statBonusPct, station.bonusPct);
    // 精力充足且無疲勞（失敗率 0）時不擲骰
    const guaranteedRainbow = station.rainbowCount > 0 && rainbowGuaranteed(state);
    const failed = !guaranteedRainbow && failRate > 0 && rng.chance(Math.round(failRate * FAILURE_RATE_DENOMINATOR), FAILURE_RATE_DENOMINATOR, 'train-failure');
    // 失敗＝零增益，但精力照常扣（規格 §4）
    const parts = trainGainParts(state, target, bonusPct);
    // 同一狀態拿掉教官再算一次（機制倍率照舊）；要在屬性加上去之前算，屬性上限才一致
    const statsBefore = { ...state.stats };
    const alone = trainGainParts(state, target, trainBonusPct(state, result.statBonusPct, 0));
    let aloneRaw = alone.gain;
    const gain = failed ? 0 : addAcademyStatCapped(state.stats, target, parts.gain);
    // 屬性上限截掉挑戰加成（適性封頂已標記者優先保留 'aptitude'）
    const challengeCapped: 'aptitude' | 'stat' | null = failed ? null : parts.challengeCapped
        ?? (parts.challengeBoosted && gain < parts.gain ? 'stat' : null);
    if (failed) {
        state.chronicles.push({ turn: state.currentTurn, kind: 'TRAIN_FAILED', title: academyChronicleTitleKey('TRAIN_FAILED'), description: academyChronicleDescKey('train_failed'), descArgs: [target], highlightScore: 0 });
    }
    const policyEnergy = state.midtermPolicy === 'BALANCE' ? ACADEMY_TUNING.midtermBalanceExtraEnergy : 0;
    state.energy = clampEnergy(state.energy - baseEnergyCost - result.extraEnergyCost - policyEnergy, state.energyMax);
    const bonds = applyAcademyCourseBonds(state, station.mentors);
    const firstRainbow = !failed && claimFirstRainbow(state, station);
    // 重大共鳴：學府專屬機制倍率達門檻，或有教官第一次亮彩圈（之後的彩圈只加成、不打斷）
    const resonance = !failed && state.resonanceLockTurns === 0
        && (result.statBonusPct >= ACADEMY_TUNING.resonanceThresholdPct || firstRainbow);
    if (!failed) rollTrainHint(state, target, station.mentors.length > 0, resonance);
    if (!failed && station.rainbowCount > 0) {
        state.rainbowLastTurn = { ...(state.rainbowLastTurn ?? {}), [target]: state.currentTurn };
        state.rainbowTotalCount = (state.rainbowTotalCount ?? 0) + 1;
    }
    const streak = state.trainStreakStat === target ? (state.trainStreakCount ?? 0) + 1 : 1;
    state.trainStreakStat = target;
    state.trainStreakCount = streak;
    let breakthrough: IAcademyTrainFx['breakthrough'];
    let totalGain = gain;
    if (!failed && state.breakthroughCount !== undefined) {
        const bondMax = bonds.reduce((m, b) => Math.max(m, b.after), 0);
        const seed = `${state.inheritSeedHex ?? `${state.clanUuid}|${state.childId}|${state.academyId}`}|bt|${state.currentTurn}`;
        const roll = rollBreakthrough({ mood: clampMood(state.mood), bondMax, sameStatStreak: streak }, seed);
        if (roll.triggered) {
            // 多個加成只取最大、不相乘：頓悟的倍率只吃不含教官／彩圈加成的基礎收益，
            // 最後取「彩圈加成後的收益」與「頓悟加倍後的收益」較大者
            const plain = alone.gain;
            aloneRaw = Math.min(Math.max(plain, applyBreakthroughGrowth(plain, roll)), alone.ceiling);
            // 頓悟加倍後也要過總倍率封頂（以實際訓練的 baseGain 為基準）
            const boosted = Math.min(Math.max(gain, applyBreakthroughGrowth(plain, roll)), parts.ceiling);
            const extraGain = addAcademyStatCapped(state.stats, target, boosted - gain);
            state.breakthroughCount += 1;
            breakthrough = { extraGain, lineIndex: state.currentTurn };
            totalGain = gain + extraGain;
        }
    }
    lastMentorGain = failed ? null : {
        turn: state.currentTurn, stat: target, gain: totalGain,
        mentorGain: Math.max(0, totalGain - addAcademyStatCapped(statsBefore, target, aloneRaw)),
    };
    const fx: IAcademyTrainFx = {
        turn: state.currentTurn,
        stat: target,
        gain: totalGain,
        rainbow: !failed && station.rainbowCount > 0,
        rainbowCount: failed ? 0 : station.rainbowCount,
        mentorIds: station.mentors.map((m) => m.id),
        failed,
        setback: result.statBonusPct < NEUTRAL_PCT,
        bonusPct: station.bonusPct,
        bondChanges: bonds,
        resonance,
        ...(breakthrough ? { breakthrough } : {}),
        ...(challengeCapped ? { challengeCapped } : {}),
    };
    return { resonance, mentor: leadMentorEffect(station, bonds, target, failed), failed, fx, gainCeiling: parts.ceiling };
}

function midtermPolicyPct(state: AcademyStateSnapshot, target: AcademyStatKey): number {
    if (state.midtermPolicy === 'STRENGTH') {
        return target === extremeStat(state.stats, 1) ? ACADEMY_TUNING.midtermStrengthPrimaryPct : ACADEMY_TUNING.midtermStrengthOtherPct;
    }
    if (state.midtermPolicy === 'BALANCE') {
        return target === extremeStat(state.stats, -1) ? ACADEMY_TUNING.midtermBalanceLowestPct : 100;
    }
    return 100;
}

/** sign = 1 取最高、-1 取最低；同分取 ACADEMY_STAT_KEYS 順序較前者 */
function extremeStat(stats: AcademyStats, sign: 1 | -1): AcademyStatKey {
    let best = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        if ((stats[key] - stats[best]) * sign > 0) best = key;
    }
    return best;
}

const TURN_TOTAL_HISTORY_MAX = 36;

/**
 * 季初機遇習得（G11，PROG-2-11615）：目前回合是季首（推進進入新季時）才判定，且同一季只判定一次。
 * 結果寫進 learnedTactics、opportunitySkill（季次紀錄）與編年；判定後記下 opportunityTriggeredSeason。
 * 純邏輯，依快照種子決定性抽選；存檔讀回後重入不會重判。
 */
export function applyAcademySeasonOpportunity(state: AcademyStateSnapshot): void {
    if ((state.currentTurn - 1) % ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason !== 0) return;
    const season = seasonIndexOf(state.currentTurn);
    if (state.opportunityTriggeredSeason === season) return;
    // 上一次的替換候選還沒決定時不另判（等玩家決定後再說）
    if (state.opportunityPending) return;
    const result = triggerSeasonOpportunity({
        state: state.opportunitySkill ?? createOpportunityState(),
        seasonIndex: season,
        learnedTactics: state.learnedTactics,
        rootSeedHex: state.prngSeedHex,
    });
    state.opportunityTriggeredSeason = season;
    state.opportunitySkill = result.state;
    state.learnedTactics = result.learnedTactics;
    if (result.pendingReplace) state.opportunityPending = result.pendingReplace;
    const chronicle = buildOpportunityChronicle(result, state.currentTurn);
    if (chronicle) state.chronicles.push(chronicle);
}

function endTurn(state: AcademyStateSnapshot, resonance: boolean, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): void {
    if (state.midtermPolicy === 'NOURISH') {
        state.energy = clampEnergy(state.energy + ACADEMY_TUNING.midtermNourishEnergyPerTurn, state.energyMax);
    }
    if (state.resonanceLockTurns > 0) state.resonanceLockTurns -= 1;
    if (resonance) {
        state.resonanceHitCount = (state.resonanceHitCount ?? 0) + 1;
        state.chronicles.push({ turn: state.currentTurn, kind: 'RESONANCE', title: academyChronicleTitleKey('RESONANCE'), description: academyChronicleDescKey('resonance'), highlightScore: 3 });
    }
    if (isSeasonEndTurn(state.currentTurn)) {
        settleTalentAwakenAtSeasonEnd(state);
        // 疲勞在季末結算定級，下一季的失敗率才受影響（PM 裁定 12/07）
        state.academyFatigue = settleSeasonFatigue(readAcademyFatigue(state.academyFatigue)).state;
    }
    settleYearEndAtTurnEnd(state);
    appendTurnTotal(state);
    if (state.currentTurn >= ACADEMY_TOTAL_TURNS) {
        // 結業事件（PROG-2-12607，flag 預設關）：進結業確認前先抽一則，結算後才回到結業打斷點再 graduated = true
        if (drawGraduationEvent(state, rng)) return;
        setInterrupt(state, 'GRADUATION', rng, gimmick);
        return;
    }
    state.currentTurn += 1;
    // 新的一季開學：速學／敏學的點數歸零（等級保留）
    if (state.quickLearn && (state.currentTurn - 1) % ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason === 0) {
        state.quickLearn = resetSeason(state.quickLearn);
    }
    // 新的一季開學：換一條校訓（只有這一局開了校訓才換）
    if (state.termThemeId && (state.currentTurn - 1) % ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason === 0) {
        const rootKey = state.inheritSeedHex ?? `${state.clanUuid}|${state.childId}|${state.academyId}`;
        Object.assign(state, termThemeFieldsFor(rootKey, state.academyId, seasonIndexOf(state.currentTurn), state.termThemeIds ?? []));
    }
    applyAcademySeasonOpportunity(state);
    if (resonance) {
        setInterrupt(state, 'RESONANCE', rng, gimmick);
    } else {
        setScheduledInterrupt(state, rng, gimmick);
    }
}

/**
 * 傳承爆發：回合落在 lineage-burst-config.json 的 burstRounds（現為第 10、28 回合，12/11 使用者裁定）、
 * 快照帶有爆發資料且該回合還沒爆發過時結算一次。每個觸發者給單一屬性 +N，上限同五維上限。
 * 沒有爆發資料（舊快照）完全不動；擲骰另用存檔種子衍生，不吃引擎訓練亂數。
 */
function applyLineageBurstAtTurn(state: AcademyStateSnapshot): void {
    const input = state.lineageBurst;
    if (!input || !isBurstRound(state.currentTurn)) return;
    const prior = state.burstState ?? createBurstState();
    if (prior.done.includes(state.currentTurn)) return;
    const { state: next, result } = applyBurstRound(
        prior, { round: state.currentTurn, policy: input.policy, contributors: input.contributors, saveSeed: input.saveSeed, childKey: input.childKey, chanceBonusPct: input.chanceBonusPct ?? applyOriginTalent(state.stats, state.childOrigin).perks.legacyBurstPctBonus }, false,
    );
    state.burstState = next;
    for (const hit of result.hits) {
        if ((ACADEMY_STAT_KEYS as readonly string[]).includes(hit.attr)) addAcademyStatCapped(state.stats, hit.attr as AcademyStatKey, hit.stat);
    }
    state.chronicles.push({
        turn: state.currentTurn,
        kind: 'LINEAGE_BURST', title: academyChronicleTitleKey('LINEAGE_BURST'),
        description: academyChronicleDescKey(result.hits.length > 0 ? 'lineage_burst' : 'lineage_burst_none'),
        descArgs: result.hits.length > 0 ? [result.hits.length, result.totalStat] : [],
        highlightScore: result.hits.length > 0 ? 2 : 0,
    });
}

/** 回合結束記一筆五維總分（最新在尾端，上限 36 筆）；舊檔缺值從空開始 */
function appendTurnTotal(state: AcademyStateSnapshot): void {
    const total = ACADEMY_STAT_KEYS.reduce((sum, key) => sum + state.stats[key], 0);
    state.turnTotalHistory = [...(state.turnTotalHistory ?? []), total].slice(-TURN_TOTAL_HISTORY_MAX);
}

/** 季末回合（含第 36 回合結業前）：季序將換到下一季，或已是最後一回合 */
function isSeasonEndTurn(turn: number): boolean {
    return turn >= ACADEMY_TOTAL_TURNS || seasonIndexOf(turn) !== seasonIndexOf(turn + 1);
}

/**
 * 季末天賦覺醒擲骰（PROG-2-11044）。種子由快照的 prngSeedHex 首 8 位與季序導出，
 * 不消耗引擎 RNG 步數，既有打斷點與數值的骰流不受影響。
 */
function settleTalentAwakenAtSeasonEnd(state: AcademyStateSnapshot): void {
    const season = seasonIndexOf(state.currentTurn);
    const head = parseInt(state.prngSeedHex.slice(0, 8), 16);
    const base = Number.isFinite(head) ? head : 0;
    const result = rollTalentAwaken(readTalentAwakenState(state.talentAwaken), {
        trainingTurnsThisSeason: state.seasonTrainTurns ?? 0,
        seed: (base + (season + 1) * 7919) % 2147483647,
    });
    state.talentAwaken = result.state;
    const trainByStat = state.seasonTrainByStat;
    state.seasonTrainTurns = 0;
    state.seasonTrainByStat = {};
    if (result.awakened) {
        applyTalentAwakenEffect(state, trainByStat);
        state.chronicles.push({ turn: state.currentTurn, kind: 'TALENT_AWAKEN', title: academyChronicleTitleKey('TALENT_AWAKEN'), description: academyChronicleDescKey('talent_awaken'), highlightScore: 2 });
    }
}

/** 覺醒效果（暫定數值）：主修屬性與學識點一次性給付，訓練增益記在快照上到結業 */
function applyTalentAwakenEffect(state: AcademyStateSnapshot, trainByStat: Partial<AcademyStats> | undefined): void {
    const rules = ACADEMY_TALENT_AWAKEN_EFFECT_RULES;
    const stat = talentAwakenPrimaryStat(trainByStat, state.stats);
    const statDelta = addAcademyStatCapped(state.stats, stat, rules.primaryStatDelta);
    grantPoints(state, rules.skillPointBonus);
    state.talentAwakenEffect = {
        turn: state.currentTurn,
        stat,
        statDelta,
        skillPoints: rules.skillPointBonus,
        trainGainPct: clampAwakenTrainGainPct(rules.trainGainPctAfterAwaken),
    };
}

function setScheduledInterrupt(state: AcademyStateSnapshot, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): void {
    applyHiddenEvent(state);
    applySecretEvent(state);
    // 期中考評與弱冠的回合以 JSON midtermGoal.turn／comingOfAgeTurn 為準
    const scheduled = scheduledInterruptAt(state.currentTurn, ACADEMY_GROWTH_RULES.midtermGoal.turn, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn);
    // 舊三學年制存檔已發生過的期中／弱冠不再重掛（PROG-2-11568）
    const kind = (scheduled === 'MIDTERM' && state.midtermDone) || (scheduled === 'COMING_OF_AGE' && state.comingOfAgeDone) ? null : scheduled;
    if (kind) {
        setInterrupt(state, kind, rng, gimmick);
        return;
    }
    // 季隨機事件：到期（含前面被共鳴打斷而順延的）才抽；與固定打斷點不衝突時才會掛上。
    // 校內事件（PROG-2-11179）與季事件同一回合互斥：一次只掛一個打斷點，季事件優先。
    // 同回合季事件已掛上 → 校內事件順延到下一個結算點（schoolEventsDrawn 不記入，槽位仍到期），
    // 下一回合結算時再抽。季事件池抽空時不算掛上，校內事件照常接著判斷。
    const due = dueSeasonEventIndex(state.currentTurn, state.seasonEventsDrawn);
    if (due !== null && drawSeasonEvent(state, due, rng)) return;
    const schoolDue = dueSchoolEventIndex(state.currentTurn, state.schoolEventsDrawn);
    if (schoolDue !== null && drawSchoolEvent(state, schoolDue, rng)) return;
    const gambleDue = dueGambleIndex(state);
    if (gambleDue !== null && drawGambleEvent(state, gambleDue, rng)) return;
    state.pendingInterrupt = null;
    state.interruptOptions = [];
}

/**
 * 隱藏事件（學府深度稽核第 2 項）：每回合結算時比對條件，成立就把第一則的五維加成寫進來，
 * 記進已見清單並留下 hiddenEventLast 供畫面報喜；不掛打斷點。這局沒開或設定旗標關閉時什麼都不做。
 * 勁敵落敗次數＝見過勁敵的總次數減去勝場；外出次數＝已外出的季數。
 */
function applyHiddenEvent(state: AcademyStateSnapshot): void {
    if (state.hiddenEventSeenIds === undefined) return;
    const meets = Object.values(state.rivalRecords ?? {}).reduce((sum, r) => sum + (r.meetCount ?? 0), 0);
    const [event] = findHiddenEvents({
        origin: state.childOrigin ?? undefined,
        stats: state.stats,
        round: state.currentTurn,
        rivalLosses: Math.max(0, meets - (state.rivalWinTurns?.length ?? 0)),
        outingCount: state.outingUsedSeasons?.length ?? 0,
    }, state.hiddenEventSeenIds);
    if (!event) return;
    for (const key of ACADEMY_STAT_KEYS) {
        const delta = event.statDelta[key] ?? 0;
        if (delta !== 0) addAcademyStatCapped(state.stats, key, delta);
    }
    state.hiddenEventSeenIds = [...state.hiddenEventSeenIds, event.id];
    state.hiddenEventLast = { id: event.id, turn: state.currentTurn };
}

/**
 * 奧義事件：每回合結算時比對條件，成立就把奧義加進已學戰法（奧義只能由事件取得）並留下 secretEventLast 供畫面報喜。
 * 不掛打斷點；這局沒開或設定旗標關閉時什麼都不做。
 */
function applySecretEvent(state: AcademyStateSnapshot): void {
    if (state.secretEventSeenIds === undefined) return;
    const meets = Object.values(state.rivalRecords ?? {}).reduce((sum, r) => sum + (r.meetCount ?? 0), 0);
    const hit = findSecretRoute({
        ctx: {
            origin: state.childOrigin ?? undefined,
            stats: state.stats,
            round: state.currentTurn,
            rivalLosses: Math.max(0, meets - (state.rivalWinTurns?.length ?? 0)),
            outingCount: state.outingUsedSeasons?.length ?? 0,
        },
        learned: state.learnedTactics,
        seenIds: state.secretEventSeenIds,
        secretIds: ACADEMY_TACTIC_TIER_TABLE.secretTacticIds,
        slotCap: ACADEMY_TACTIC_SLOTS,
    });
    if (!hit) return;
    state.learnedTactics = hit.learnedAfter;
    state.secretEventSeenIds = [...state.secretEventSeenIds, hit.def.id];
    state.secretEventLast = { id: hit.def.id, turn: state.currentTurn };
}

/** 賭一把的抽選回合：季首 + 2（回合 3、12、21、30）；不撞季事件（+4）、校內事件（+6）與期中、弱冠 */
export const GAMBLE_DRAW_OFFSET_IN_SEASON = 2;

/** 這一局開了賭一把時，到期而還沒抽的季序（每季至多一則）；沒開或都抽過回 null */
function dueGambleIndex(state: Readonly<AcademyStateSnapshot>): number | null {
    if (state.gambleBigWinCount === undefined) return null;
    const per = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
    const current = seasonIndexOf(state.currentTurn);
    for (let s = 0; s <= current; s++) {
        if ((state.gambleSeasonsDrawn ?? []).indexOf(s) >= 0) continue;
        if (state.currentTurn >= s * per + 1 + GAMBLE_DRAW_OFFSET_IN_SEASON) return s;
    }
    return null;
}

/** 抽一則賭一把事件（同一局不重複），掛成 GAMBLE_EVENT 打斷點；事件抽空回傳 false */
function drawGambleEvent(state: AcademyStateSnapshot, season: number, rng: IDeterministicRng): boolean {
    state.gambleSeasonsDrawn = [...(state.gambleSeasonsDrawn ?? []), season];
    const done = state.gambleDoneIds ?? [];
    const pool = listGambleEvents().filter((e) => done.indexOf(e.id) < 0);
    if (pool.length === 0) return false;
    const event = pool[rng.pickWeighted(pool.map(() => 1), `gamble-event-${season}`)];
    state.gambleEventPending = event.id;
    state.pendingInterrupt = 'GAMBLE_EVENT';
    state.interruptOptions = ['safe', 'gamble'];
    return true;
}

/** 賭一把效果：growth 加在目前最高的屬性上（受上限約束），心情與精力夾限，受傷走既有扭傷狀態 */
function applyGambleEffects(state: AcademyStateSnapshot, fx: GambleEffects): void {
    if (fx.growth > 0) addAcademyStatCapped(state.stats, extremeStat(state.stats, 1), fx.growth);
    state.mood = clampMood(clampMood(state.mood) + fx.mood);
    state.energy = clampEnergy(state.energy + fx.energy, state.energyMax);
    if (fx.injured && state.injury !== undefined) {
        const hurt = rollSprain(readAcademyInjury(state.injury), 0);
        if (hurt.injuredNow) state.injury = hurt.state;
    }
}

/** 賭一把選項結算：safe 固定結果；gamble 用確定性種子開獎，大成功記進 gambleBigWinCount */
function applyGambleOption(state: AcademyStateSnapshot, optionId: string): void {
    const event = getGambleEvent(state.gambleEventPending ?? '');
    if (optionId === 'safe') {
        applyGambleEffects(state, event.safe.effects);
        state.gambleLastResult = { eventId: event.id, choice: 'safe', outcome: 'safe', resultKey: event.safe.resultKey };
    } else {
        const root = state.inheritSeedHex ?? `${state.clanUuid}|${state.childId}|${state.academyId}`;
        const res = resolveGamble(event, new AcademyRng(deriveInheritSeedHex(root), state.currentTurn).seedHex);
        applyGambleEffects(state, res.effects);
        if (res.outcome === 'bigSuccess') state.gambleBigWinCount = (state.gambleBigWinCount ?? 0) + 1;
        const lines = gambleNarrationKeys(res.outcome);
        state.gambleLastResult = {
            eventId: event.id, choice: 'gamble', outcome: res.outcome, resultKey: res.resultKey,
            ...(lines.length > 0 ? { narrationKey: lines[state.currentTurn % lines.length] } : {}),
        };
    }
    state.gambleDoneIds = [...(state.gambleDoneIds ?? []), event.id];
    state.gambleEventPending = null;
    state.chronicles.push({ turn: state.currentTurn, kind: 'SEASON_EVENT', title: academyChronicleTitleKey('SEASON_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [event.titleKey, optionId === 'safe' ? event.safe.labelKey : event.gamble.labelKey], highlightScore: 1 });
}

/** 結業事件：從 5 則抽 1（決定性種子），掛成 SEASON_EVENT 打斷點；未啟用或已抽過回傳 false */
function drawGraduationEvent(state: AcademyStateSnapshot, rng: IDeterministicRng): boolean {
    if (!ACADEMY_SUMMER_GRAD_CONFIG.enabled || state.graduationEventDone) return false;
    const event = ACADEMY_GRADUATION_EVENTS[rng.pickWeighted(ACADEMY_GRADUATION_EVENTS.map(() => 1), 'graduation-event')];
    state.seasonEventPending = event.id;
    state.pendingInterrupt = 'SEASON_EVENT';
    state.interruptOptions = event.options.map((o) => o.id);
    return true;
}

/** 抽一件季隨機事件（同一件不重複），掛成 SEASON_EVENT 打斷點；池子抽空回傳 false */
function drawSeasonEvent(state: AcademyStateSnapshot, season: number, rng: IDeterministicRng): boolean {
    state.seasonEventsDrawn = [...(state.seasonEventsDrawn ?? []), season];
    // 跨季連鎖：已開頭的連鎖接下一段一定出；新連鎖的第 1 段只有一半機率開頭，其餘季節仍抽一般季事件
    const chain = state.eventChainTriggered ? nextAcademyChainEvent(state.eventChainTriggered, season, state.seasonEventDoneIds) : null;
    if (chain && (chain.step > 1 || rng.chance(1, 2, `chain-start-${season}`))) {
        state.eventChainTriggered = [...(state.eventChainTriggered ?? []), { segmentId: chain.id, seasonIndex: season }];
        state.seasonEventPending = chain.id;
        state.pendingInterrupt = 'SEASON_EVENT';
        state.interruptOptions = chain.options.map((o) => o.id);
        return true;
    }
    const done = state.seasonEventDoneIds ?? [];
    const basePool: Array<{ id: string; weight: number; options: ReadonlyArray<{ id: string }> }> = ACADEMY_GROWTH_RULES.seasonEvent.pool;
    // 夏訓事件（PROG-2-12607）：flag 開且夏季才併池，其餘季節與 flag 關時池子與原來完全相同
    const summerPool = summerEventsForSeason(season).map((e) => ({ id: e.id, weight: 1, options: e.options }));
    const pool = [...basePool, ...summerPool].filter((e) => done.indexOf(e.id) < 0);
    if (pool.length === 0) {
        // 池子抽空時不掛打斷點；清掉殘留的打斷（例如共鳴剛結算完）
        state.pendingInterrupt = null;
        state.interruptOptions = [];
        return false;
    }
    let event = pool[rng.pickWeighted(pool.map((e) => e.weight), `season-event-${season}`)];
    // 未滿 18（或年齡不明）抽到講酒、釀酒的事件就改抽別件；沒抽到時亂數序列與原本相同
    if (!isAdultAge(state.childAge) && mentionsBrew(JSON.stringify(event))) {
        const dry = pool.filter((e) => !mentionsBrew(JSON.stringify(e)));
        if (dry.length === 0) return false;
        event = dry[rng.pickWeighted(dry.map((e) => e.weight), `season-event-${season}-dry`)];
    }
    state.seasonEventPending = event.id;
    state.pendingInterrupt = 'SEASON_EVENT';
    state.interruptOptions = event.options.map((o) => o.id);
    return true;
}

/** 第 18 回合期中達標：達標給獎勵，未達標輕懲罰；在打斷點出現時就結算，玩家看得到結果 */
function applyMidtermGoal(state: AcademyStateSnapshot): void {
    const goal = ACADEMY_GROWTH_RULES.midtermGoal;
    const moodRules = ACADEMY_GROWTH_RULES.mood;
    if (midtermGoalMet(state.stats)) {
        for (const key of ACADEMY_STAT_KEYS) addAcademyStatCapped(state.stats, key, goal.metReward.statDelta);
        state.mood = clampMood(clampMood(state.mood) + moodRules.midtermGoalMetDelta);
        // 期中達標給技能提示（本屆戰法，12/15 裁決：1 個）；未達標不給
        if (ACADEMY_MIDTERM_HINT_CONFIG.enabled) {
            for (let i = 0; i < ACADEMY_MIDTERM_HINT_CONFIG.midtermMetHints; i++) {
                grantLearnedHint(state, academyTurnRng(state, `midterm-hint|${i}`));
            }
        }
        state.chronicles.push({ turn: state.currentTurn, kind: 'MIDTERM_MET', title: academyChronicleTitleKey('MIDTERM_MET'), description: academyChronicleDescKey('midterm_met'), descArgs: [academyMidtermGoalTotal(), goal.metReward.statDelta], highlightScore: 2 });
    } else {
        state.energy = clampEnergy(state.energy + goal.missPenalty.energyDelta, state.energyMax);
        state.mood = clampMood(clampMood(state.mood) + moodRules.midtermGoalMissDelta);
        // 不補考；結業評級分固定扣分（applyAcademyGraduation 讀 midtermMissed），此處只記旗標與紀錄
        state.midtermMissed = true;
        const deduction = ACADEMY_GROWTH_RULES.rating.midtermMissDeduction;
        state.chronicles.push({ turn: state.currentTurn, kind: 'MIDTERM_MISSED', title: academyChronicleTitleKey('MIDTERM_MISSED'), description: academyChronicleDescKey('midterm_missed'), descArgs: [academyMidtermGoalTotal(), goal.missPenalty.energyDelta, deduction], highlightScore: 0 });
    }
}

/** 季事件選項結算：屬性依 statDelta（受上限約束）、心情依 moodDelta */
function applySeasonEventOption(state: AcademyStateSnapshot, optionId: string, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): void {
    const segment = findAcademyChainSegment(state.seasonEventPending);
    if (segment) {
        const choice = segment.options.find((o) => o.id === optionId);
        if (!choice) throw new AcademyActionError(`連鎖事件 ${segment.id} 找不到選項 ${optionId}`);
        for (const key of ACADEMY_STAT_KEYS) {
            const delta = choice.statDelta[key] ?? 0;
            if (delta) addAcademyStatCapped(state.stats, key, delta);
        }
        state.mood = clampMood(clampMood(state.mood) + choice.moodDelta);
        state.seasonEventPending = null;
        state.chronicles.push({ turn: state.currentTurn, kind: 'SEASON_EVENT', title: academyChronicleTitleKey('SEASON_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [segment.titleKey, choice.labelKey], highlightScore: 1 });
        grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.seasonEventPoints);
        return;
    }
    const summerGrad = findSummerGradEvent(state.seasonEventPending);
    if (summerGrad) {
        const choice = summerGrad.options.find((o) => o.id === optionId);
        if (!choice) throw new AcademyActionError(`夏訓／結業事件 ${summerGrad.id} 找不到選項 ${optionId}`);
        for (const key of ACADEMY_STAT_KEYS) {
            const delta = choice.statDelta[key] ?? 0;
            if (delta) addAcademyStatCapped(state.stats, key, delta);
        }
        state.mood = clampMood(clampMood(state.mood) + choice.moodDelta);
        state.seasonEventPending = null;
        state.chronicles.push({ turn: state.currentTurn, kind: 'SEASON_EVENT', title: academyChronicleTitleKey('SEASON_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [summerGrad.titleKey, choice.labelKey], highlightScore: 1 });
        if (isGraduationEventId(summerGrad.id)) {
            // 結業事件：結算完回到結業確認打斷點，不重複給季事件技能點
            state.graduationEventDone = true;
            setInterrupt(state, 'GRADUATION', rng, gimmick);
        } else {
            state.seasonEventDoneIds = [...(state.seasonEventDoneIds ?? []), summerGrad.id];
            grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.seasonEventPoints);
        }
        return;
    }
    const event = ACADEMY_GROWTH_RULES.seasonEvent.pool.find((e) => e.id === state.seasonEventPending);
    const option = event?.options.find((o) => o.id === optionId);
    if (!event || !option) throw new AcademyActionError(`季事件 ${state.seasonEventPending} 找不到選項 ${optionId}`);
    // 賭注選項：依機率決定套成功（option 本身的數值）或失敗結果；同種子同回合結果固定，防 SL
    const failed = option.gamble !== undefined && !rng.chance(option.gamble.successPercent, 100, `season-gamble-${state.currentTurn}`);
    const effect = failed && option.gamble ? option.gamble.failure : option;
    for (const key of ACADEMY_STAT_KEYS) {
        const delta = effect.statDelta[key] ?? 0;
        if (delta) addAcademyStatCapped(state.stats, key, delta);
    }
    state.mood = clampMood(clampMood(state.mood) + effect.moodDelta);
    state.seasonEventDoneIds = [...(state.seasonEventDoneIds ?? []), event.id];
    state.seasonEventPending = null;
    state.chronicles.push({ turn: state.currentTurn, kind: 'SEASON_EVENT', title: academyChronicleTitleKey('SEASON_EVENT'), description: academyChronicleDescKey('event_pair'), descArgs: [event.title, option.label], highlightScore: 1 });
    grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.seasonEventPoints);
}

function isLegacyTraitSeed(state: AcademyStateSnapshot, optionId: string): boolean {
    return (state.legacySupport?.traitSeeds ?? []).indexOf(optionId) >= 0;
}

/** 先祖門風特質：未學過的種子各擲一次，中選者排到最前面，候選總數不變 */
function withLegacyTraitSeeds(state: AcademyStateSnapshot, options: string[], rng: IDeterministicRng): string[] {
    const seeds = (state.legacySupport?.traitSeeds ?? [])
        .filter((seed) => state.learnedTraits.indexOf(seed) < 0 && options.indexOf(seed) < 0)
        .filter((seed) => rng.chance(ACADEMY_TUNING.legacyTraitSeedPct, 100, `legacy-trait-${seed}`));
    if (seeds.length === 0) return options;
    return [...seeds, ...options].slice(0, Math.max(options.length, seeds.length));
}

function setInterrupt(state: AcademyStateSnapshot, kind: AcademyInterruptKind, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): void {
    state.pendingInterrupt = kind;
    if (kind === 'MIDTERM') {
        applyMidtermGoal(state);
        state.interruptOptions = [...ACADEMY_MIDTERM_POLICIES];
    } else if (kind === 'COMING_OF_AGE') {
        const options = gimmick?.comingOfAgeOptions ? gimmick.comingOfAgeOptions(state, rng) : [...ACADEMY_GENERIC_RITE_OPTIONS];
        state.interruptOptions = withLegacyTraitSeeds(state, options, rng);
    } else if (kind === 'RESONANCE') {
        state.interruptOptions = [ACADEMY_RESONANCE_WITNESS];
    } else {
        state.interruptOptions = [ACADEMY_GRADUATION_CONFIRM];
    }
}

function resolveDefaultPrimaryStat(academyId: AcademyId): AcademyStatKey {
    const bias = ACADEMY_STAT_BIAS_PCT[academyId] ?? {};
    let best: AcademyStatKey = 'str';
    let bestVal = -Infinity;
    for (const key of ACADEMY_STAT_KEYS) {
        const val = bias[key] ?? 0;
        if (val > bestVal) {
            bestVal = val;
            best = key;
        }
    }
    return best;
}

/**
 * 期中是否未達標（唯一判斷來源）：優先讀快照 midtermMissed；
 * 舊存檔沒有此旗標時，改看編年紀錄有沒有「期中未達標」一筆（舊版同樣會寫這筆紀錄）。
 * 以前用「期中回合先祖傳承沒觸發」當期中未達標，兩邊會互相矛盾，已統一。
 */
export function isAcademyMidtermMissed(state: Readonly<AcademyStateSnapshot>): boolean {
    if (typeof state.midtermMissed === 'boolean') return state.midtermMissed;
    return (state.chronicles ?? []).some((c) => chronicleKindOf(c) === 'MIDTERM_MISSED');
}

function applyAncestralInheritAtTurn(state: AcademyStateSnapshot, turn: number, rng: IDeterministicRng): void {
    const legacy = state.legacySupport;
    if (!legacy || legacy.weightedBlueStars === undefined) return;
    const history = state.ancestralInheritHistory ?? [];
    if (history.some((r) => r.turn === turn)) return;
    const missedMidterm = turn === ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn && isAcademyMidtermMissed(state);
    const targetStat = legacy.primaryStat ?? resolveDefaultPrimaryStat(state.academyId);
    const record = rollAncestralInheritEvent({
        turn,
        weightedBlueStars: legacy.weightedBlueStars,
        targetStat,
        midtermMissedBonus: missedMidterm,
        pinkStars: legacy.pinkStars ?? 0,
        pinkAptitudeTarget: legacy.pinkAptitudeTarget,
    }, inheritRngFor(state, turn, rng));
    state.ancestralInheritHistory = [...history, record];
    if (!record.triggered) return;
    addAcademyStatCapped(state.stats, record.targetStat, record.statDelta);
    if (record.aptitudeBoostTarget) {
        state.pendingAptitudeBoosts = [...(state.pendingAptitudeBoosts ?? []), record.aptitudeBoostTarget];
    }
    state.chronicles.push({
        turn,
        kind: turn === ACADEMY_GROWTH_RULES.midtermGoal.turn ? 'ANCESTRAL_MIDTERM' : 'ANCESTRAL_COMING_OF_AGE',
        title: academyChronicleTitleKey(turn === ACADEMY_GROWTH_RULES.midtermGoal.turn ? 'ANCESTRAL_MIDTERM' : 'ANCESTRAL_COMING_OF_AGE'),
        description: academyChronicleDescKey(record.aptitudeBoostTarget ? 'ancestral_apt' : 'ancestral'),
        descArgs: record.aptitudeBoostTarget
            ? [record.targetStat.toUpperCase(), record.statDelta, record.aptitudeBoostTarget]
            : [record.targetStat.toUpperCase(), record.statDelta],
        highlightScore: 2,
    });
}

/**
 * 弱冠禮選定戰法：有空格直接領悟；戰法格滿時掛到既有的換法待決（opportunityPending），
 * 由玩家選換掉哪一招或保留原招（resolveOpportunityReplace 依紀事認出是弱冠禮），紀事照實寫。
 */
function takeRiteTactic(state: AcademyStateSnapshot, tacticId: string): void {
    const full = state.learnedTactics.length >= ACADEMY_TACTIC_SLOTS && state.learnedTactics.indexOf(tacticId) < 0;
    const entry = (desc: 'coming_of_age_tactic' | 'coming_of_age_tactic_full', highlightScore: number): void => {
        state.chronicles.push({ turn: state.currentTurn, kind: 'COMING_OF_AGE', title: academyChronicleTitleKey('COMING_OF_AGE'), description: academyChronicleDescKey(desc), descArgs: [tacticId], highlightScore });
    };
    if (!full) {
        if (state.learnedTactics.length < ACADEMY_TACTIC_SLOTS) state.learnedTactics.push(tacticId);
        entry('coming_of_age_tactic', 2);
        return;
    }
    // 待決欄位只放得下一筆：更早的季初機緣還沒回答時，以這次親手選的為準，舊的照實記為放棄
    const older = state.opportunityPending;
    if (older) {
        state.chronicles.push({ turn: state.currentTurn, kind: 'OPPORTUNITY_MISSED', title: academyChronicleTitleKey('OPPORTUNITY_MISSED'), description: academyChronicleDescKey('opportunity_missed'), descArgs: [older.candidateId], highlightScore: 0 });
    }
    state.opportunityPending = { candidateId: tacticId, currentTactics: [...state.learnedTactics] };
    entry('coming_of_age_tactic_full', 0);
}

/** 弱冠禮門風特質：有空格直接承襲；格滿時依玩家選擇換掉一個（replaceTraitId），沒指定就照實記未承襲 */
function takeRiteTrait(state: AcademyStateSnapshot, traitId: string, replaceTraitId?: string): void {
    const owned = state.learnedTraits.indexOf(traitId) >= 0;
    const full = !owned && state.learnedTraits.length >= ACADEMY_TRAIT_SLOTS;
    let desc: 'coming_of_age_trait' | 'coming_of_age_trait_full' | 'coming_of_age_trait_swapped' = full ? 'coming_of_age_trait_full' : 'coming_of_age_trait';
    const descArgs = [traitId];
    if (replaceTraitId !== undefined) {
        const index = state.learnedTraits.indexOf(replaceTraitId);
        if (!full || index < 0) throw new AcademyActionError(`不能用 ${traitId} 換下 ${replaceTraitId}`);
        state.learnedTraits = state.learnedTraits.map((id, i) => (i === index ? traitId : id));
        desc = 'coming_of_age_trait_swapped';
        descArgs.push(replaceTraitId);
    } else if (!owned && !full) {
        state.learnedTraits.push(traitId);
    }
    state.chronicles.push({ turn: state.currentTurn, kind: 'COMING_OF_AGE', title: academyChronicleTitleKey('COMING_OF_AGE'), description: academyChronicleDescKey(desc), descArgs, highlightScore: desc === 'coming_of_age_trait_full' ? 0 : 2 });
}

function resolveInterrupt(state: AcademyStateSnapshot, selected: string | undefined, rng: IDeterministicRng, gimmick?: IAcademyGimmickHandler): void {
    const kind = state.pendingInterrupt;
    if (!kind) throw new AcademyActionError('目前沒有待處理的打斷點');
    const swap = kind === 'COMING_OF_AGE' && selected ? parseAcademyTraitSwap(selected) : null;
    const optionId = swap ? swap.traitId : selected;
    if (swap && !isLegacyTraitSeed(state, swap.traitId)) throw new AcademyActionError(`${swap.traitId} 不是門風特質，不能換特質`);
    if (!optionId || state.interruptOptions.indexOf(optionId) < 0) {
        throw new AcademyActionError(`選項 ${optionId} 不在 ${kind} 的候選中`);
    }
    if (kind === 'MIDTERM') {
        state.midtermPolicy = optionId as AcademyMidtermPolicy;
        state.chronicles.push({ turn: state.currentTurn, kind: 'MIDTERM_CHOICE', title: academyChronicleTitleKey('MIDTERM_CHOICE'), description: academyChronicleDescKey('midterm_choice'), descArgs: [optionId], highlightScore: 1 });
        grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.midtermPoints, 'midterm');
        applyAncestralInheritAtTurn(state, ACADEMY_GROWTH_RULES.midtermGoal.turn, rng);
    } else if (kind === 'COMING_OF_AGE' && isLegacyTraitSeed(state, optionId)) {
        takeRiteTrait(state, optionId, swap?.replaceTraitId);
        grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.comingOfAgePoints);
        applyAncestralInheritAtTurn(state, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn, rng);
    } else if (kind === 'COMING_OF_AGE') {
        takeRiteTactic(state, optionId);
        grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.comingOfAgePoints);
        applyAncestralInheritAtTurn(state, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn, rng);
    } else if (kind === 'GRADUATION') {
        gimmick?.onGraduate?.(state);
        if (state.graduatedCareerMark === undefined) {
            const grade = academyGradeOf(state.stats, midtermMissRatingDeduction(state.midtermMissed));
            state.graduatedCareerMark = rollGraduationCareerMark({
                academyId: state.academyId,
                grade,
                resonanceHits: state.resonanceHitCount ?? 0,
            }, inheritRngFor(state, ACADEMY_TOTAL_TURNS, rng));
            if (state.graduatedCareerMark) {
                state.chronicles.push({
                    turn: state.currentTurn,
                    kind: 'MARK_FORGED', title: academyChronicleTitleKey('MARK_FORGED'),
                    description: academyChronicleDescKey('mark_forged'),
                    descArgs: [state.graduatedCareerMark.id, state.graduatedCareerMark.stars],
                    highlightScore: 2,
                });
            }
        }
        pushGraduationExamAnecdote(state);
        // 結業給技能提示（12/15 裁決：2 個，本屆戰法）
        if (ACADEMY_MIDTERM_HINT_CONFIG.enabled) {
            for (let i = 0; i < ACADEMY_MIDTERM_HINT_CONFIG.graduationHints; i++) {
                grantLearnedHint(state, academyTurnRng(state, `graduation-hint|${i}`));
            }
        }
        grantPoints(state, ACADEMY_SKILL_POINT_CONFIG.graduationBonus);
        state.graduated = true;
        state.chronicles.push({ turn: state.currentTurn, kind: 'GRADUATION', title: academyChronicleTitleKey('GRADUATION'), description: academyChronicleDescKey('graduation'), highlightScore: 2 });
    }
    if (kind === 'SEASON_EVENT') applySeasonEventOption(state, optionId, rng, gimmick);
    if (kind === 'SCHOOL_EVENT') applySchoolEventOption(state, optionId);
    if (kind === 'GAMBLE_EVENT') applyGambleOption(state, optionId);
    if (kind === 'RESONANCE') {
        setScheduledInterrupt(state, rng, gimmick);
    } else if (kind === 'SEASON_EVENT' && state.pendingInterrupt === 'GRADUATION') {
        // 結業事件剛結算完，已回到結業確認打斷點，不清除
    } else {
        state.pendingInterrupt = null;
        state.interruptOptions = [];
    }
}

/** AUTO 模式代選：一律取第一個候選 */
function autoResolveChoice(state: AcademyStateSnapshot): AcademyActionPayload {
    return { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] };
}

function clampEnergy(value: number, max: number = ACADEMY_ENERGY_MAX): number {
    return Math.max(0, Math.min(max, Math.floor(value)));
}
