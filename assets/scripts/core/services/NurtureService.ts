// @spec-source → 培育系統.md (doc_spec_0026) §E #1 #2 #3 #9 §N、教官系統（支援卡）.md (doc_spec_0027) §E #5 #6
/**
 * NurtureService — 培育會話管理與名冊接線（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 開場檢查：已開獎且選過宿命、未畢業、沒在培育、教官沒被別場鎖定、入學令夠、季度模式正確
 *   - 持有進行中的 NurtureSession，提供 train() / graduate() / abandon()
 *   - 畢業時把實力層寫回名冊；教官在會話結束前不能同時任職另一場
 *   - getState() / restoreState() 讓存檔帶著進行中的培育
 *
 * 外界時間：36 回合都在同一個培育季內完成，回合本身不推進 GameClock；
 * 只有「開場」被限定在培育模式的季度，並每季限量入學令。
 *
 * Unity 對照：像 NurtureManager（單例 service），UI 只呼叫 Start / Train / Graduate，
 * 並從 session 讀取目前回合、精力與教官站位來更新畫面。
 */
import { NEEDS_ACADEMY_FLAG } from '../systems/BattleRoster';
import { academyEnrollRules } from '../systems/nurture/AcademyEnrollRules';
import { performNurtureRite, ritesDue, type NurtureRiteResult } from '../systems/EnrollmentRites';
import { performBloodlineResonance, type BloodlineResonanceResult } from '../systems/BloodlineResonance';
import type { MentorCard } from '../models/MentorCard';
import type { RosterStore } from '../managers/GameSession';
import { GameTimeMode } from '../systems/GameClock';
import type { RandomSource } from '../systems/GeneralAging';
import {
    createNurtureSession,
    executeRound,
    graduate as graduateSession,
    mentorFromCard,
    GraduationResult,
    TrainingMentor,
    NURTURE_MENTOR_SLOTS,
    NURTURE_TOTAL_ROUNDS,
    NurtureAction,
    NurtureError,
    NurtureRoundLog,
    NurtureSession,
    spendRoundsWithoutTraining,
    TRAINING_KINDS,
    TrainingKind,
} from '../systems/NurtureSystem';
import { buildNurtureRecordRow, revelationLevelOf, type NurtureRecordDraft } from '../systems/NurtureRecordRow';
import { UNVEILING_AGE, UnveilingGeneral } from '../systems/Unveiling';
import type { GeneralConfig } from '../models/GeneralUnit';
import { isYouthGeneral, promoteYouthToAdult, youthCanEnroll } from './StarterYouthService';
import {
    childUltimateCandidates,
    childUltimateAwakenProbability,
    unlockInheritedUltimate,
    type ChildUltimateDefinition,
    type ChildUltimateParent,
    type InheritedUltimate,
} from '../systems/ChildUltimateAwaken';
import { INSPIRE_BURST_RATE_BONUS, InspireContext, rollInspireRound } from '../systems/MentorInspiration';
import { isBloodlineGuaranteedRound, isBloodlineMatch } from '../systems/BloodlineGuarantee';
import { GENERAL_STATUS_DEAD } from '../systems/GeneralAging';
import { FactorAwakenedEvent, nurturePeekChance, rollNurtureAwakening } from '../systems/FactorAwakening';
import { getMarriageVitalityRules } from '../systems/MarriageVitality';
import { mentorPeekLine, previewLockedFactorDirections } from '../systems/SageFactorPreview';
import type { FactorDictionary, InheritedFactor } from '../systems/FactorInheritance';
import { hybridSourcesFromParents } from '../systems/HybridSkill';
import { revealStat, RevealedStat, RevelationLevel } from '../systems/StatRevelation';
import { commitReportCard, emptyReportCardBook, keepReportCard, ReportCardBook } from '../systems/ReportCardBook';
import { mentorBoundaryViolations, MentorBoundaryViolation } from '../systems/MentorBoundary';
import { familyStudyBlock, familyStudyCandidates, type FamilyStudyBlock, type FamilyStudyCandidate } from '../systems/FamilyStudy';
import { applyStudyCandidate, atavismCandidates, mergeStudyCandidates, studyRoundCost } from '../systems/Atavism';
import { maternalCandidates } from '../systems/MaternalStudy';
import { findDeckDuplicatePersons } from '../systems/nurture/AcademyInstructorDeck';

/** 每季入學令數量；規格只說「每季限 N 張」，暫定 2 */
export const DEFAULT_ADMISSIONS_PER_SEASON = 2;

export type NurtureBlockReason =
    | 'child-not-found'
    | 'child-dead'
    | 'child-captive'
    | 'child-underage'
    | 'not-unveiled'
    | 'fate-pending'
    | 'already-graduated'
    | 'already-nurturing'
    | 'wrong-season-mode'
    | 'no-admission-token'
    | 'too-many-mentors'
    | 'duplicate-mentor'
    | 'duplicate-person'
    | 'mentor-locked';

export interface NurtureEligibility {
    eligible: boolean;
    reasons: NurtureBlockReason[];
    /** 因為正在別場培育而不能指派的教官 id */
    lockedMentorIds: string[];
}

/** 可存檔的培育狀態 */
export interface NurtureState {
    sessions: NurtureSession[];
    /** 當季已用的入學令；季度變了就視為重置 */
    admission: { season: number; used: number };
    /** 每位子嗣保留的畢業成績單（最多 3 份）；舊存檔沒有此欄位視為空 */
    reportBooks?: Record<string, ReportCardBook<GraduationResult>>;
    /** 畢業培育紀錄（NUR-15 MVP 存檔欄位，見 NurtureRecordRow）；舊存檔沒有此欄位視為空 */
    graduationRecords?: NurtureRecordDraft[];
}

/** 父母各自的繼承因子；用來推導混種戰法來源，沒提供就不擲混種 */
export interface NurtureParentFactors {
    father?: readonly InheritedFactor[];
    mother?: readonly InheritedFactor[];
}

export interface NurtureServiceOptions {
    random?: RandomSource;
    /** 目前的 totalSeasonsElapsed */
    currentSeason?: () => number;
    /** 目前的季度模式；提供時，開場限定在培育模式 */
    currentMode?: () => GameTimeMode;
    /** 目前季節的訓練體力消耗倍率（夏 ×1.25）；沒提供視為 1 */
    seasonTrainingVigorMod?: () => number;
    requireNurtureMode?: boolean;
    admissionsPerSeason?: number;
    /** 培育回合的因子覺醒（PROG-2-0044）；沒提供就不擲骰，回合結果與舊版完全相同 */
    awakening?: NurtureAwakeningHooks;
    /** 子嗣奧義覺醒（ULT-15）：訓練回合依父方奧義與子嗣綠色因子擲覺醒；沒提供就不擲骰 */
    childUltimate?: { definitions: () => readonly ChildUltimateDefinition[] };
    /** 少年名將結業還原用：回傳該名將的成年版史實資料（PROG-2-9194）；沒提供就不還原 */
    adultTemplateOf?: (generalId: string) => GeneralConfig | undefined;
    /** 畢業後通知（例如給玩家 discoveryLevel 經驗） */
    onGraduated?: (result: GraduationResult) => void;
    /** 因子字典；用來推導混種戰法領域（defaultTags），沒提供則退回因子 id */
    factorDictionary?: FactorDictionary;
    /** 家族的郡望家風維度（G4 §F-1）；有父母紀錄的子嗣入學時帶入 */
    clanTraditionKind?: () => TrainingKind | undefined;
    /** 世交太傅伴讀（G3 §F-2）；未提供時沒有加成 */
    synergyTutorBonus?: (mentors: readonly TrainingMentor[]) => number;
    /** 雙親門風契合度 K ∈ [0, 15]（PROG-2-9170）；未提供時視為 0 */
    compatibilityBonusForChild?: (child: UnveilingGeneral, roster: readonly UnveilingGeneral[]) => number;
}

export interface NurtureAwakeningHooks {
    /** 玩家目前的 discoveryLevel（GameSession 持有） */
    discoveryLevel: () => number;
    /** 覺醒成功、名冊已寫回之後呼叫（例如廣播 FactorAwakened） */
    onAwakened?: (event: FactorAwakenedEvent) => void;
}

/** 子嗣 LUK：頂層欄位優先，沒有則讀 stats（與 NurtureSystem.statOf 一致） */
function lukOf(general: UnveilingGeneral | undefined): number {
    if (!general) return 0;
    const top = (general as unknown as Record<string, unknown>).luk;
    return typeof top === 'number' ? top : general.stats?.luk ?? 0;
}

export interface NurtureChildUltimate {
    ultimateId: string;
    fromFather: boolean;
}

export interface NurtureTrainResult {
    session: NurtureSession;
    log: NurtureRoundLog;
    /** 本回合覺醒的因子；沒有則省略 */
    awakening?: FactorAwakenedEvent;
    /** 教官窺探句；沒有則省略（PROG-2-1785） */
    peekHint?: string;
    /** 本回合覺醒的家傳奧義；沒有則省略（PROG-2-1780） */
    childUltimates?: NurtureChildUltimate[];
    /** 本回合辦的開蒙禮、加冠禮；沒有則省略（PROG-2-1821） */
    rites?: NurtureRiteResult[];
    /** 本回合觸發的血脈共鳴事件（PROG-2-9170）；沒觸發或非節點則省略 */
    bloodlineResonance?: BloodlineResonanceResult;
    /** 本回合新觸發的戰法靈感；沒有則省略 */
    inspirations?: NurtureInspiration[];
    /** 教學邊界違規（MENT-11）：教官加成回寫了子嗣因子；正常情況省略 */
    boundaryViolations?: MentorBoundaryViolation[];
}

/**
 * 培育畢業不等於可出戰，之後還要念學府。
 * 這次之前就能出戰的不收回：舊存檔已畢業（重修）或投靠少年，沒有旗標就不補。
 */
function markNeedsAcademy<T extends GeneralConfig>(before: GeneralConfig & { youth?: unknown; graduationRating?: string }, after: T): T {
    const flags = before.hiddenFlags ?? [];
    if (!flags.includes(NEEDS_ACADEMY_FLAG) && (before.graduationRating || before.youth)) return after;
    return { ...after, hiddenFlags: Array.from(new Set([...(after.hiddenFlags ?? []), NEEDS_ACADEMY_FLAG])) };
}

/** 戰法靈感觸發紀錄（給畫面與之後的戰法授予用） */
export interface NurtureInspiration {
    mentorId: string;
    eventId: string;
    tacticId: string;
}

export function createEmptyNurtureState(): NurtureState {
    return { sessions: [], admission: { season: -1, used: 0 } };
}

export class NurtureService {
    private _state: NurtureState = createEmptyNurtureState();

    constructor(
        private readonly _roster: RosterStore,
        private readonly _options: NurtureServiceOptions = {},
    ) {}

    // ── 存檔 ───────────────────────────────────────────────────────────────

    getState(): NurtureState {
        return JSON.parse(JSON.stringify(this._state)) as NurtureState;
    }

    restoreState(state: NurtureState | null | undefined): void {
        if (!state) {
            this._state = createEmptyNurtureState();
            return;
        }
        if (!Array.isArray(state.sessions) || !state.admission) {
            throw new NurtureError('培育存檔格式錯誤');
        }
        this._state = JSON.parse(JSON.stringify(state)) as NurtureState;
    }

    // ── 查詢 ───────────────────────────────────────────────────────────────

    /** 最近一次培育畢業紀錄的 prowess（final_stats_json）；學府紀錄不算。StatLayers 用它算畢業後的事件增量 */
    graduationStatsJsonOf(childId: string): string | undefined {
        const records = this._state.graduationRecords ?? [];
        for (let i = records.length - 1; i >= 0; i--) {
            if (records[i].child_uid === childId && records[i].source !== 'academy') return records[i].final_stats_json;
        }
        return undefined;
    }

    /** 子嗣的分層揭露視圖：各屬性依 levels 決定可見程度；沒給的屬性預設 HIDDEN（不洩漏數值） */
    revealedStats(childId: string, levels: Partial<Record<TrainingKind, RevelationLevel>>): Partial<Record<TrainingKind, RevealedStat>> {
        const child = this._find(childId);
        if (!child) throw new NurtureError(`找不到子嗣 ${childId}`);
        const view: Partial<Record<TrainingKind, RevealedStat>> = {};
        for (const kind of TRAINING_KINDS) {
            const level = levels[kind] ?? 'HIDDEN';
            view[kind] = revealStat(Number(child[kind] ?? 0), level);
        }
        return view;
    }

    /** 目前保留的成績單份數（0~3），給畫面顯示用 */
    reportCardCount(childId: string): number {
        return this._state.reportBooks?.[childId]?.cards.length ?? 0;
    }

    getSession(childId: string): NurtureSession | null {
        return this._state.sessions.find((s) => s.childId === childId && s.status !== 'abandoned') ?? null;
    }

    getActiveSessions(): NurtureSession[] {
        return this._state.sessions.map((s) => ({ ...s }));
    }

    /** 進行中會話鎖定的教官；exceptSessionId 給重修用，排除要被取代的那一場舊會話 */
    lockedMentorIds(exceptSessionId?: string): string[] {
        return this._state.sessions
            .filter((s) => s.sessionId !== exceptSessionId)
            .flatMap((s) => s.mentors.map((m) => m.id));
    }

    /**
     * 這個子嗣重修時可選的教官：只排除「他自己那場已完成、留有成績單」的舊會話（那場即將被重修取代），
     * 別人的會話與他自己進行中的會話照常鎖定。沒有符合的舊會話時等同 lockedMentorIds()。
     */
    lockedMentorIdsForRetake(childId: string | null | undefined): string[] {
        const old = childId ? this._state.sessions.find((s) => s.childId === childId && s.status === 'completed') : undefined;
        const kept = old && childId ? (this._state.reportBooks?.[childId]?.cards.length ?? 0) > 0 : false;
        return this.lockedMentorIds(kept ? old?.sessionId : undefined);
    }

    admissionsLeft(): number {
        const season = this._season();
        const used = this._state.admission.season === season ? this._state.admission.used : 0;
        return Math.max(0, (this._options.admissionsPerSeason ?? DEFAULT_ADMISSIONS_PER_SEASON) - used);
    }

    /**
     * 學府入學消耗 1 張入學令（PROG-2-9189，沿用舊入學令來源、不限季節）。
     * 當季沒有剩餘時回傳 false、不扣；成功回傳 true。落盤失敗時呼叫 refundAdmissionToken 退回。
     */
    consumeAdmissionToken(): boolean {
        if (this.admissionsLeft() <= 0) return false;
        const season = this._season();
        const used = this._state.admission.season === season ? this._state.admission.used : 0;
        this._state.admission = { season, used: used + 1 };
        return true;
    }

    /** 退回最近一張入學令（學府入學落盤失敗時用）；本季沒有已用的令時無事 */
    refundAdmissionToken(): void {
        const season = this._season();
        if (this._state.admission.season !== season || this._state.admission.used <= 0) return;
        this._state.admission = { season, used: this._state.admission.used - 1 };
    }

    /** ignoreSessionId 只給重修：該場舊會話的教官不算鎖定，其他會話照常鎖 */
    checkStart(childId: string, mentors: readonly TrainingMentor[] = [], ignoreSessionId?: string): NurtureEligibility {
        const reasons: NurtureBlockReason[] = [];
        const child = this._find(childId);
        if (!child) {
            return { eligible: false, reasons: ['child-not-found'], lockedMentorIds: [] };
        }
        if ((child.status ?? '').toLowerCase() === GENERAL_STATUS_DEAD) reasons.push('child-dead');
        if ((child as { captivity?: unknown }).captivity) reasons.push('child-captive');
        if (isYouthGeneral(child)) {
            // 投靠少年名將（PROG-2-9194）：不走抓周開獎與宿命，只看年滿可入學年齡
            if (!youthCanEnroll(child)) reasons.push('child-underage');
        } else {
            // 滿入學年齡（15）才能培育
            if ((child.age ?? 0) < academyEnrollRules().minEnrollAge) reasons.push('child-underage');
            // 開局少主沒有開獎（沒有 status），不要求宿命
            const starterSeedling = child.status === undefined && !!child.hiddenFlags?.includes('seedling');
            if (!starterSeedling) {
                if (!child.fate) reasons.push('not-unveiled');
                else if (!child.fate.choice) reasons.push('fate-pending');
            }
        }
        if ((child as { graduationRating?: string }).graduationRating) reasons.push('already-graduated');
        if (this.getSession(childId)) reasons.push('already-nurturing');

        const requireMode = this._options.requireNurtureMode ?? true;
        if (requireMode && this._options.currentMode && this._options.currentMode() !== GameTimeMode.Nurture) {
            reasons.push('wrong-season-mode');
        }
        if (this.admissionsLeft() <= 0) reasons.push('no-admission-token');

        if (mentors.length > NURTURE_MENTOR_SLOTS) reasons.push('too-many-mentors');
        if (new Set(mentors.map((m) => m.id)).size !== mentors.length) reasons.push('duplicate-mentor');
        // 同一武將（personId）的兩張教官卡不能同時上場（PROG-2-12620）；只擋新的開始，進行中的舊會話不重查
        if (findDeckDuplicatePersons(mentors.map((m) => m.id)).length > 0) reasons.push('duplicate-person');
        const locked = new Set(this.lockedMentorIds(ignoreSessionId));
        const lockedMentorIds = mentors.filter((m) => locked.has(m.id)).map((m) => m.id);
        if (lockedMentorIds.length > 0) reasons.push('mentor-locked');

        return { eligible: reasons.length === 0, reasons, lockedMentorIds };
    }

    // ── 動作 ───────────────────────────────────────────────────────────────

    /** 以退役教官卡（LegacyService.getMentorCards）開場；換算規則見 mentorFromCard */
    startWithCards(childId: string, cards: readonly MentorCard[]): NurtureSession {
        return this.start(childId, cards.map((card) => mentorFromCard(card)));
    }

    /** 消耗 1 張入學令，建立鏡像快照並鎖定教官；不合格時拋 NurtureError */
    start(childId: string, mentors: readonly TrainingMentor[] = [], parents?: NurtureParentFactors): NurtureSession {
        const check = this.checkStart(childId, mentors);
        if (!check.eligible) {
            throw new NurtureError(`${childId} 不能進入培育：${check.reasons.join(', ')}`);
        }
        const child = this._find(childId) as UnveilingGeneral;
        const season = this._season();
        const session = createNurtureSession({
            sessionId: `nurture-${childId}-s${season}`,
            child,
            mentors,
            startSeason: season,
            random: this._rng(),
            hybridSources: hybridSourcesFromParents(parents, this._options.factorDictionary),
            factorDictionary: this._options.factorDictionary,
            clanTraditionKind: child.fatherId || child.motherId ? this._options.clanTraditionKind?.() : undefined,
            synergyTutorBonus: this._options.synergyTutorBonus?.(mentors) || undefined,
        });
        const used = this._state.admission.season === season ? this._state.admission.used : 0;
        this._state.admission = { season, used: used + 1 };
        this._state.sessions.push(session);
        return session;
    }

    /**
     * 執行一回合；第 36 回合後會話變 completed，等待 graduate()。
     * 有掛 awakening 時，訓練回合結束後再擲一次覺醒（亂數接在回合之後，沒有候選因子就不擲）。
     */
    train(childId: string, action: NurtureAction): NurtureTrainResult {
        const current = this._requireSession(childId);
        const result: NurtureTrainResult = executeRound(current, action, this._rng(), {
            trainingVigorMultiplier: this._options.seasonTrainingVigorMod?.(),
        });
        const genesBefore = this._roster.getAll().find((g) => g.id === childId)?.genes;
        const inspired = action === 'rest' ? { session: result.session, triggered: [] } : this._rollInspirations(childId, result.session, current.mentorSlots);
        result.session = inspired.session;
        if (inspired.triggered.length > 0) result.inspirations = inspired.triggered;
        const violations = mentorBoundaryViolations(genesBefore, this._roster.getAll().find((g) => g.id === childId)?.genes);
        if (violations.length > 0) result.boundaryViolations = violations;
        this._replace(result.session);
        const awakening = this._rollAwakening(childId, result.session, result.log);
        if (awakening) result.awakening = awakening;
        else {
            const peekHint = this._rollMentorPeek(childId, result.session, result.log);
            if (peekHint) result.peekHint = peekHint;
        }
        const childUltimates = this._rollChildUltimate(childId, result.log);
        if (childUltimates.length > 0) result.childUltimates = childUltimates;
        const rites = this.performDueRites(childId);
        if (rites.length > 0) {
            result.rites = rites;
            result.session = this._requireSession(childId);
        }
        const resonance = this.performDueBloodlineResonance(childId);
        if (resonance?.triggered) {
            result.bloodlineResonance = resonance;
        }
        if (resonance) {
            result.session = this._requireSession(childId);
        }
        return result;
    }

    /** 第 12 / 24 回合血脈共鳴檢定（PROG-2-9170）；讀檔或重修不重複觸發 */
    performDueBloodlineResonance(childId: string, random: () => number = this._rng()): BloodlineResonanceResult | null {
        const session = this._requireSession(childId);
        const child = this._find(childId);
        if (!child) return null;
        const roster = this._roster.getAll();
        const compatibilityK = this._options.compatibilityBonusForChild?.(child, roster) ?? 0;
        const res = performBloodlineResonance(child, session.round, {
            lookup: (id) => roster.find((g) => g.id === id),
            compatibilityK,
            dictionary: this._options.factorDictionary,
            random,
            sessionRoundsDone: session.resonanceRoundsDone,
        });
        if (!res) return null;
        // 培育期間名冊本體（stats / genes / troopAptitude）不變；只把首次鎖定結果表存於名冊防重修刷黃金，
        // 屬性加成寫進 session.prowess，因子與適性突破存進 session.resonancePending，畢業時才一併寫回名冊。
        const rosterChild: UnveilingGeneral = {
            ...child,
            bloodlineResonanceRoundsDone: res.general.bloodlineResonanceRoundsDone,
            bloodlineResonanceOutcomes: res.general.bloodlineResonanceOutcomes,
        };
        this._roster.replaceAll(roster.map((g) => (g.id === childId ? rosterChild : g)));
        const nextProwess = { ...session.prowess };
        for (const [statKey, delta] of Object.entries(res.statGains ?? {})) {
            if (typeof delta === 'number' && delta > 0 && statKey in nextProwess) {
                const key = statKey as TrainingKind;
                nextProwess[key] += delta;
            }
        }
        const nextPending = res.triggered
            ? [...(session.resonancePending ?? []), res.lockedOutcome]
            : (session.resonancePending ?? []);
        const nextRounds = Array.from(new Set([...(session.resonanceRoundsDone ?? []), res.round]));
        this._replace({
            ...session,
            prowess: nextProwess,
            resonanceRoundsDone: nextRounds,
            ...(nextPending.length > 0 ? { resonancePending: nextPending } : {}),
        });
        return res;
    }

    /** 補上到期的開蒙禮、加冠禮（G1 §E #3、#5）；親手培育與太傅代管共用，亂數接在回合之後 */
    performDueRites(childId: string, random: () => number = this._rng()): NurtureRiteResult[] {
        const hooks = this._options.awakening;
        const session = this._requireSession(childId);
        // 'kaimeng'（新服務寫入）不在舊典禮種類內；舊 enrollment 自動行為本卡不變，切換點在卡 B
        const doneOld = (session.ritesDone ?? []).filter((k): k is 'enrollment' | 'capping' => k !== 'kaimeng');
        const due = ritesDue(doneOld, session.round);
        const rites: NurtureRiteResult[] = [];
        for (const kind of due) {
            const child = this._find(childId);
            if (!child) break;
            const roster = this._roster.getAll();
            const rite = performNurtureRite(child, kind, {
                lookup: (id) => roster.find((g) => g.id === id),
                discoveryLevel: hooks?.discoveryLevel() ?? 0,
                random,
            });
            this._roster.replaceAll(roster.map((g) => (g.id === childId ? rite.general : g)));
            if (rite.awakening) hooks?.onAwakened?.(rite.awakening);
            rites.push(rite);
        }
        if (rites.length > 0) {
            this._replace({ ...session, ritesDone: [...(session.ritesDone ?? []), ...rites.map((rite) => rite.kind)] });
        }
        return rites;
    }

    /** 家學研習目前能不能做、能補哪些因子（G2 §E #4）；隔代復興共用名額，一起列出（G3 §F-3 途徑④） */
    familyStudyStatus(childId: string): { blocked: FamilyStudyBlock | null; candidates: FamilyStudyCandidate[] } {
        const session = this._requireSession(childId);
        const child = this._roster.getAll().find((g) => g.id === childId);
        const used = !!child?.familyStudyUsed;
        const maternal = maternalCandidates(session.round, !!child?.maternalStudyUsed, child?.genes, child?.maternalLine, session.mentors[0]?.lineage);
        const candidates = [
            ...(used ? [] : mergeStudyCandidates(
                familyStudyCandidates(child?.genes, this._options.factorDictionary),
                atavismCandidates(session.round, NURTURE_TOTAL_ROUNDS, child?.genes, child?.atavismSeeds),
            )),
            ...maternal,
        ];
        return { blocked: familyStudyBlock(session, NURTURE_TOTAL_ROUNDS, used && maternal.length === 0, candidates.length), candidates };
    }

    /** 家學研習、隔代復興或母門擇承：寫入因子、記已用、走回合。已用記在武將身上，重修也不能再來一次 */
    familyStudy(childId: string, geneId: string): FamilyStudyCandidate {
        const { blocked, candidates } = this.familyStudyStatus(childId);
        if (blocked) throw new NurtureError(`${childId} 不能家學研習：${blocked}`);
        const candidate = candidates.find((c) => c.geneId === geneId);
        if (!candidate) throw new NurtureError(`${childId} 的因子 ${geneId} 不能補救`);
        this._roster.replaceAll(this._roster.getAll().map((g) => (g.id !== childId ? g : {
            ...g,
            ...(candidate.maternalFrom ? { maternalStudyUsed: true } : { familyStudyUsed: true }),
            genes: applyStudyCandidate(g.genes, candidate, candidate.maternalFrom ? g.maternalLine?.factors : g.atavismSeeds),
        })));
        this._replace(spendRoundsWithoutTraining(this._requireSession(childId), studyRoundCost(candidate), this._rng()));
        return candidate;
    }

    /** 少年名將定型時還原成年完整值（沒有成年版資料時維持原樣） */
    private _promoteIfYouth<T extends GeneralConfig>(before: GeneralConfig, graduated: T): T {
        if (!isYouthGeneral(before)) return graduated;
        const adult = this._options.adultTemplateOf?.(before.id);
        return adult ? promoteYouthToAdult(graduated, before, adult) as T : graduated;
    }

    /** 畢業結算：實力層寫回名冊、會話移除（教官同時解鎖） */
    graduate(childId: string): GraduationResult {
        const session = this._requireSession(childId);
        const roster = this._roster.getAll() as UnveilingGeneral[];
        const index = roster.findIndex((g) => g.id === childId);
        if (index < 0) throw new NurtureError(`名冊中找不到 ${childId}`);
        const result = graduateSession(session, roster[index], this._season());
        result.general = markNeedsAcademy(roster[index], this._promoteIfYouth(roster[index], result.general));
        const next = [...roster];
        next[index] = result.general;
        this._roster.replaceAll(next);
        this._state.sessions = this._state.sessions.filter((s) => s.sessionId !== session.sessionId);
        this._dropReportBook(childId);
        const { row } = buildNurtureRecordRow(session, { ...result, revelationLevel: revelationLevelOf(result.general) }, this._season());
        this._state.graduationRecords = [...(this._state.graduationRecords ?? []), row];
        this._options.onGraduated?.(result);
        return result;
    }

    /** 畢業後保留成績單（不寫入名冊，最多 3 份，超過丟最舊的）；會話保留為 completed */
    keepReport(childId: string): GraduationResult {
        const session = this._requireSession(childId);
        const roster = this._roster.getAll() as UnveilingGeneral[];
        const child = roster.find((g) => g.id === childId);
        if (!child) throw new NurtureError(`名冊中找不到 ${childId}`);
        const result = graduateSession(session, child, this._season());
        result.general = markNeedsAcademy(child, result.general);
        const books = this._state.reportBooks ?? {};
        const book = books[childId] ?? emptyReportCardBook<GraduationResult>();
        this._state.reportBooks = { ...books, [childId]: keepReportCard(book, result) };
        return result;
    }

    /**
     * 保留並重修：清掉已完成的會話、重新開場（照常消耗入學令與教官鎖定）。
     * 已保留的成績單不會丟；補腦湯 ×1 的扣除由上層處理（RETAKE_ITEM_COST）。
     */
    retake(childId: string, mentors: readonly TrainingMentor[] = []): NurtureSession {
        const session = this._requireSession(childId);
        if (session.status !== 'completed') throw new NurtureError(`${childId} 尚未完成，不能重修`);
        const book = this._state.reportBooks?.[childId];
        if (!book || book.cards.length === 0) throw new NurtureError(`${childId} 沒有保留的成績單`);
        // 舊會話（已完成、仍鎖著教官）要排除在教官鎖定之外，否則同一位教官無法重修；檢查失敗時不動舊會話與成績單
        const blocking = this.checkStart(childId, mentors, session.sessionId).reasons.filter((reason) => reason !== 'already-nurturing');
        if (blocking.length > 0) throw new NurtureError(`${childId} 不能重修：${blocking.join(', ')}`);
        this._state.sessions = this._state.sessions.filter((s) => s.sessionId !== session.sessionId);
        return this.start(childId, mentors);
    }

    /** 定型：從保留的成績單選一份正式畢業，寫入名冊，其餘成績單與會話一併銷毀 */
    commitReport(childId: string, index: number): GraduationResult {
        const book = this._state.reportBooks?.[childId];
        if (!book) throw new NurtureError(`${childId} 沒有保留的成績單`);
        const { card } = commitReportCard(book, index);
        const roster = this._roster.getAll() as UnveilingGeneral[];
        const rosterIndex = roster.findIndex((g) => g.id === childId);
        if (rosterIndex < 0) throw new NurtureError(`名冊中找不到 ${childId}`);
        card.general = this._promoteIfYouth(roster[rosterIndex], card.general);
        const next = [...roster];
        next[rosterIndex] = card.general;
        this._roster.replaceAll(next);
        this._state.sessions = this._state.sessions.filter((s) => s.childId !== childId);
        const rest = { ...(this._state.reportBooks ?? {}) };
        delete rest[childId];
        this._state.reportBooks = rest;
        this._options.onGraduated?.(card);
        return card;
    }

    /** 中途放棄：本體不變、入學令不退、教官解鎖 */
    abandon(childId: string): void {
        const session = this._requireSession(childId);
        this._state.sessions = this._state.sessions.filter((s) => s.sessionId !== session.sessionId);
        this._dropReportBook(childId);
    }

    /** 離開培育（正式畢業／放棄）時銷毀保留的成績單，避免殘卡被下一輪培育誤用 */
    private _dropReportBook(childId: string): void {
        if (!this._state.reportBooks?.[childId]) return;
        const rest = { ...this._state.reportBooks };
        delete rest[childId];
        this._state.reportBooks = rest;
    }

    // ── 內部 ───────────────────────────────────────────────────────────────

    /**
     * 子嗣奧義覺醒（ULT-15）：只在訓練回合擲；父方在名冊內才有候選。
     * 覺醒的奧義寫入子嗣的 inheritedUltimates（level 1、Is_Inherited、Source_Parent_UID）。
     */
    private _rollChildUltimate(childId: string, log: NurtureRoundLog): NurtureChildUltimate[] {
        const definitions = this._options.childUltimate?.definitions();
        if (!definitions || log.action === 'rest') return [];
        const roster = this._roster.getAll() as Array<UnveilingGeneral & { fatherId?: string; motherId?: string; inheritedUltimates?: InheritedUltimate[] }>;
        const index = roster.findIndex((g) => g.id === childId);
        if (index < 0) return [];
        const child = roster[index];
        const parents: ChildUltimateParent[] = [child.fatherId, child.motherId]
            .map((pid) => roster.find((g) => g.id === pid))
            .filter((p): p is NonNullable<typeof p> => p !== undefined)
            .map((p) => ({ parentUid: p.id, ultimateIds: (p.ultimateSlots ?? []).map((slot) => slot.ultimateId) }));
        const candidates = childUltimateCandidates({ genes: child.genes as never }, parents, definitions);
        let owned = child.inheritedUltimates ?? [];
        const awakened: NurtureChildUltimate[] = [];
        for (const candidate of candidates) {
            if (owned.some((u) => u.ultimateId === candidate.ultimateId)) continue;
            // doc_spec_0340 §2.1（使用者 2026-11-07 裁決改用新公式）：保底 5% + 等級 × 5%，上限 80%。
            // 培育流程尚無雙親親密度來源，先帶 0（不給 +10%），接上親密度後再傳入。
            if (!(this._rng()() < childUltimateAwakenProbability(candidate.greenGeneLevel, 0))) continue;
            owned = unlockInheritedUltimate(owned, candidate.ultimateId, candidate.sourceParentUid).list;
            awakened.push({ ultimateId: candidate.ultimateId, fromFather: candidate.sourceParentUid === child.fatherId });
        }
        if (awakened.length === 0) return awakened;
        const next = [...roster];
        next[index] = { ...child, inheritedUltimates: owned };
        this._roster.replaceAll(next);
        return awakened;
    }

    private _rollAwakening(childId: string, session: NurtureSession, log: NurtureRoundLog): FactorAwakenedEvent | undefined {
        const hooks = this._options.awakening;
        if (!hooks || log.action === 'rest') return undefined;
        const roster = this._roster.getAll();
        const index = roster.findIndex((g) => g.id === childId);
        if (index < 0) return undefined;
        const mentorRank = session.mentors.reduce((max, m) => Math.max(max, m.stars ?? 0), 0);
        const earlyAwakenTurns = getMarriageVitalityRules().epithets.twin_stars.earlyAwakenTurns;
        const extraAwakenChance = session.round <= earlyAwakenTurns ? (session.earlyAwakenBonusPct ?? 0) : 0;
        const result = rollNurtureAwakening(roster[index], {
            discoveryLevel: hooks.discoveryLevel(),
            mentorRank,
            mentorOnSlot: log.mentorsOnSlot.length > 0,
            luk: lukOf(roster[index]),
            extraAwakenChance,
            random: this._rng(),
        });
        if (!result?.ok) return undefined;
        const next = [...roster];
        next[index] = result.general;
        this._roster.replaceAll(next);
        hooks.onAwakened?.(result.event);
        return result.event;
    }

    /**
     * 教官窺探（因子解鎖系統 §G，PROG-2-1785）。
     * 暫定：機率沿用窺探率；這回合已覺醒就不說；方向取探索等級還沒到的第一個；教官取星等最高的。
     */
    private _rollMentorPeek(childId: string, session: NurtureSession, log: NurtureRoundLog): string | undefined {
        const hooks = this._options.awakening;
        if (!hooks || log.action === 'rest' || session.mentors.length === 0) return undefined;
        const child = this._roster.getAll().find((g) => g.id === childId);
        const directions = previewLockedFactorDirections(child, hooks.discoveryLevel());
        if (directions.length === 0) return undefined;
        const mentor = session.mentors.reduce((best, m) => ((m.stars ?? 0) > (best.stars ?? 0) ? m : best));
        if (!(this._rng()() < nurturePeekChance(mentor.stars ?? 0))) return undefined;
        return mentorPeekLine(mentor.name ?? mentor.id, directions[0]);
    }

    private _rng(): RandomSource {
        return this._options.random ?? Math.random;
    }

    private _season(): number {
        return this._options.currentSeason?.() ?? 0;
    }

    private _find(id: string): UnveilingGeneral | undefined {
        return (this._roster.getAll() as UnveilingGeneral[]).find((g) => g.id === id);
    }

    private _requireSession(childId: string): NurtureSession {
        const session = this.getSession(childId);
        if (!session) throw new NurtureError(`${childId} 沒有進行中的培育`);
        return session;
    }

    /**
     * 本回合戰法靈感：只有帶支援卡資料的教官才擲骰；沒有就不碰亂數，行為與舊版相同。
     * 觸發鍵寫回會話的 inspiredKeys，同場同一事件不會再次觸發。
     * trainedSlots 是剛訓練那一回合的站格（executeRound 已替下一回合重骰），站在擅長格即爆發，靈感率加成（§F-8）。
     */
    private _rollInspirations(childId: string, session: NurtureSession, trainedSlots: NurtureSession['mentorSlots']): { session: NurtureSession; triggered: NurtureInspiration[] } {
        const mentors = session.mentors.filter((m) => m.inspire);
        if (mentors.length === 0) return { session, triggered: [] };
        const child = this._roster.getAll().find((g) => g.id === childId) as UnveilingGeneral | undefined;
        const childLuk = lukOf(child);
        const childBloodlines = child?.bloodlineId ? [child.bloodlineId] : [];
        const confirmed = new Set(session.inspiredKeys ?? []);
        const random = this._rng();
        const triggered: NurtureInspiration[] = [];
        for (const mentor of mentors) {
            const inspire = mentor.inspire!;
            const maxStar = inspire.friendshipBonusByStar.length - 1;
            const star = Math.min(maxStar, Math.max(0, mentor.stars ?? 0));
            const prefix = `${mentor.id}:`;
            const keyed = inspire.events.map((event) => ({ ...event, eventId: prefix + event.eventId }));
            const ctx: InspireContext = {
                mentorStar: star,
                friendshipBonus: inspire.friendshipBonusByStar[star] ?? 0,
                childLuk,
                childBloodlines,
                burstRateBonus: trainedSlots[mentor.id] === mentor.specialty ? INSPIRE_BURST_RATE_BONUS : 0,
            };
            const guaranteed = isBloodlineMatch(child?.name, mentor.familyName) && isBloodlineGuaranteedRound(session.round);
            for (const key of rollInspireRound(keyed, session.round, ctx, confirmed, random, { guaranteed })) {
                confirmed.add(key);
                const event = inspire.events.find((e) => prefix + e.eventId === key)!;
                triggered.push({ mentorId: mentor.id, eventId: event.eventId, tacticId: event.tacticId });
            }
        }
        if (triggered.length === 0) return { session, triggered };
        return { session: { ...session, inspiredKeys: Array.from(confirmed) }, triggered };
    }

    private _replace(session: NurtureSession): void {
        this._state.sessions = this._state.sessions.map((s) => (s.sessionId === session.sessionId ? session : s));
    }
}
