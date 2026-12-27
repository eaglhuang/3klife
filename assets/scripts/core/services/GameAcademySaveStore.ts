// @spec-source → 學府修業畫面與接線設計.md (doc_spec_1179) §2 資料契約、§5 外界凍結；PROG-2-9189
/**
 * GameAcademySaveStore — 學府修業存檔介面的正式實作（純邏輯，不依賴 cc）。
 *
 * AcademyAntiSLManager 只認 IAcademySaveStore；這裡把紀錄存進 GameSession 的 academyRecord，
 * 隨 PlayerSaveSnapshot.academy 一起落盤（缺值代表沒有進行中的修業，舊存檔相容）。
 *
 * - write 先驗證紀錄結構，不合格就丟錯（不得靜默），存檔維持原狀。
 * - 紀錄另帶「入學當下的外界時鐘」frozenGameTime（doc_spec_0524 的 frozenGameTime）：
 *   入學那一筆（before 為 null）取目前時鐘，之後每筆沿用，讀檔還原時以它為準，防止修業中刷季。
 *
 * Unity 對照：像把 SaveData 的一個欄位包成 ISaveSlot，讓學府引擎不必知道玩家存檔長什麼樣子。
 */
import savingCaps from '../../../resources/data/academy-save-caps.json';
import type { AcademyActionPayload, AcademyChronicle, AcademyStateSnapshot } from '../systems/nurture/AcademyTypes';
import type { AcademySaveRecord, IAcademySaveStore } from '../systems/nurture/AcademyAntiSLManager';
import { ACADEMY_COMING_OF_AGE_TURN, ACADEMY_MIDTERM_TURN, ACADEMY_SCHEDULE_VERSION, ACADEMY_TOTAL_TURNS, ACADEMY_YEARS, ACADEMY_YEAR_TURNS, chronicleKindOf } from '../systems/nurture/AcademyTypes';
import type { AcademyGoddessPrayerResult } from '../systems/nurture/AcademyGoddessPrayer';
import { ACADEMY_RIVAL_ROSTER_SIZE, getAcademyRival } from '../systems/nurture/AcademyRival';
import type { GameTimeState } from '../systems/GameClock';
import { decodeLearnedSet } from '../systems/nurture/AcademyLearnedSetCodec';
import { readQuickLearnTrait } from '../systems/nurture/AcademyQuickLearnTrait';
import { readTalentAwakenEffect, readTalentAwakenState } from '../systems/nurture/AcademyTalentAwaken';
import { readOpportunityState } from '../systems/nurture/AcademyOpportunitySkill';
import { readOpportunityPending } from '../systems/nurture/AcademyOpportunityTrigger';
import { readAcademyGuideProgress } from '../systems/nurture/AcademyGuideSteps';
import { readAcademyFatigue } from '../systems/nurture/AcademyFatigue';
import { readAcademyPoints } from '../systems/nurture/AcademySkillPointLedger';
import { createInjury, readAcademyInjury } from '../systems/nurture/AcademyInjury';
import { isKnowledgeLedgerShape, migrateLegacyAcademyPoints, readKnowledgeLedger } from '../systems/nurture/AcademyKnowledgeLedger';
import { readSummerCampState } from '../systems/nurture/AcademySummerCamp';
import { readMentorGratitude } from '../systems/nurture/AcademyMentorGratitude';
import { FACILITY_MAX_LEVEL } from '../systems/nurture/AcademyFacilityLevel';
import { createEmptyAcademyBorrowLedger, normalizeAcademyBorrowLedger, type AcademyBorrowLedger } from '../systems/nurture/AcademyBorrowedSupport';
import { createNewOnboardingDone, normalizeOnboardingDone } from '../systems/nurture/AcademyOnboardingGuide';
import { normalizeOwnSupportDeck, type OwnSupportDeck } from '../systems/nurture/AcademyOwnSupportDeck';
import { readHeirOriginRecord } from '../systems/nurture/AcademyHeirOrigin';
import { readFactorGenerationMap } from '../systems/nurture/AcademyFactorGeneration';
import { ACADEMY_RANKING_RECORD_SCHEMA, type AcademyRankingRecord } from '../systems/nurture/AcademyRankingRecord';

/** 落盤的學府紀錄：引擎的 AcademySaveRecord 加上入學當下的外界時鐘 */
export interface PersistedAcademyRecord extends AcademySaveRecord {
    frozenGameTime: GameTimeState;
    /** 新手引導已完成步驟 id（已套用 normalizeOnboardingDone；跳過 = 全部步驟） */
    onboardingDone: string[];
    /** 好友教官借用帳本（同學年次數與同卡冷卻靠它；舊存檔缺值 → 空帳本；PROG-2-11766） */
    borrowLedger: AcademyBorrowLedger;
    /** 支援卡編組自有 5 格的卡片代號（可省略；舊存檔沒有就照舊行為；PROG-2-支援編組存檔） */
    ownSupportDeck?: OwnSupportDeck;
}

/** GameSession 提供給存檔實作的最小介面（同步讀寫記憶體中的紀錄） */
export interface AcademyRecordPort {
    getAcademyRecord(): PersistedAcademyRecord | null;
    setAcademyRecord(record: PersistedAcademyRecord | null): void;
    /** 目前的外界時鐘 */
    readonly gameTime: GameTimeState;
}

const STAT_KEYS = ['str', 'lea', 'int', 'pol', 'cha'] as const;

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** 快照最基本的結構檢查：缺欄位或型別不對就視為壞檔 */
export function isValidAcademySnapshot(value: unknown): value is AcademyStateSnapshot {
    const s = value as Partial<AcademyStateSnapshot> | null;
    if (!s || typeof s !== 'object') return false;
    if (s.schemaVersion !== 1 && s.schemaVersion !== 2) return false;
    if (typeof s.childId !== 'string' || s.childId.length === 0) return false;
    if (typeof s.clanUuid !== 'string' || typeof s.academyId !== 'string' || typeof s.prngSeedHex !== 'string') return false;
    if (!Number.isInteger(s.currentTurn) || s.currentTurn! < 1 || s.currentTurn! > ACADEMY_TOTAL_TURNS) return false;
    if (!isFiniteNumber(s.energy) || !isFiniteNumber(s.stepIndex)) return false;
    if (!s.stats || typeof s.stats !== 'object') return false;
    for (const key of STAT_KEYS) if (!isFiniteNumber(s.stats[key])) return false;
    if (!Array.isArray(s.learnedTactics) || !Array.isArray(s.learnedTraits) || !Array.isArray(s.chronicles)) return false;
    if (!Array.isArray(s.interruptOptions) || typeof s.graduated !== 'boolean') return false;
    return !!s.gimmickStatePayload && typeof s.gimmickStatePayload === 'object';
}

function isValidGameTime(value: unknown): value is GameTimeState {
    const t = value as Partial<GameTimeState> | null;
    return !!t && typeof t === 'object'
        && isFiniteNumber(t.currentYear) && isFiniteNumber(t.currentSeason)
        && isFiniteNumber(t.totalSeasonsElapsed) && typeof t.currentMode === 'string';
}

const PROTECTED_CHRONICLE_KINDS: ReadonlySet<string> = new Set<string>(savingCaps.chroniclesProtectedKinds);

function copyJson<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/** 駐院名師好感：只留 0～100 的有限數字 */
function readCourseResidentBonds(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [id, bond] of Object.entries(raw as Record<string, unknown>)) {
        if (isFiniteNumber(bond)) out[id] = Math.max(0, Math.min(100, Math.floor(bond)));
    }
    return out;
}

/** 風雲榜紀錄：結構不合格丟掉（視為尚未寫入），合格原樣保留 */
function readRankingRecordOrDrop(raw: unknown): AcademyRankingRecord | undefined {
    const r = raw as Partial<AcademyRankingRecord> | null | undefined;
    if (!r || typeof r !== 'object' || Array.isArray(r)) return undefined;
    if (r.schema !== ACADEMY_RANKING_RECORD_SCHEMA) return undefined;
    if (typeof r.generalId !== 'string' || r.generalId.trim() === '') return undefined;
    // academyName 存的是 i18n 鍵（非地化字串），顯示端用 rankingAcademyLabel 翻譯
    if (typeof r.academyName !== 'string' || r.academyName.trim() === '') return undefined;
    if (typeof r.academyId !== 'string') return undefined;
    if (!Number.isSafeInteger(r.year) || (r.year as number) < 1) return undefined;
    if (typeof r.grade !== 'string' || !['S', 'A', 'B', 'C'].includes(r.grade)) return undefined;
    if (!Array.isArray(r.factors)) return undefined;
    return copyJson(r as AcademyRankingRecord);
}

/** 師承提示次數：只留非負整數 */
function readHintCounts(raw: object): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, count] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) out[id] = count;
    }
    return out;
}

/** 本季各科訓練回合數：只留五維的非負整數 */
function readTrainByStat(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const key of STAT_KEYS) {
        const count = (raw as Record<string, unknown>)[key];
        if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) out[key] = count;
    }
    return out;
}

/**
 * 12/10 前的舊三學年制（每年 12 回合）的里程碑回合：只用來判斷舊存檔「已經發生過什麼」，不是現行規則。
 * 現行回合一律讀 AcademyTypes 常數與 academy-growth-rules.json。
 */
const LEGACY_SCHEDULE = { midtermTurn: 12, comingOfAgeTurn: 24 } as const;

/**
 * 舊三學年制特徵判斷：存檔本身有舊制才會留下的痕跡才算；判斷不出來一律當新制（不改里程碑）。
 * 12/10～12/11（#3840 加版本欄位前）新制存檔也沒有版本欄位，不能只看欄位缺值。
 * 特徵（任一成立）：
 * - 祈禱紀錄有第 3 學年以上（新制只有兩學年）。
 * - 期中相關紀事發生在新期中回合之前、弱冠相關紀事發生在新弱冠回合之前（舊期中第 12、舊弱冠第 24 回合）。
 * - 已標期中完成卻還沒到新期中回合、已標弱冠完成卻還沒到新弱冠回合。
 */
function looksLikeLegacyThreeYearSave(state: Record<string, unknown>): boolean {
    const turn = state.currentTurn;
    const prayer = state.goddessPrayer as { results?: unknown } | undefined;
    if (prayer && Array.isArray(prayer.results)) {
        for (const r of prayer.results as Array<{ year?: unknown } | null>) {
            if (r && typeof r.year === 'number' && r.year > ACADEMY_YEARS) return true;
        }
    }
    if (Array.isArray(state.chronicles)) {
        for (const c of state.chronicles as Array<AcademyChronicle | null>) {
            if (!c || typeof c.turn !== 'number' || typeof c.title !== 'string') continue;
            const kind = chronicleKindOf(c);
            if ((kind === 'MIDTERM_CHOICE' || kind === 'MIDTERM_MET' || kind === 'MIDTERM_MISSED' || kind === 'ANCESTRAL_MIDTERM')
                && c.turn < ACADEMY_MIDTERM_TURN) return true;
            if ((kind === 'COMING_OF_AGE' || kind === 'ANCESTRAL_COMING_OF_AGE') && c.turn < ACADEMY_COMING_OF_AGE_TURN) return true;
        }
    }
    if (typeof turn === 'number') {
        if (state.midtermDone === true && turn < ACADEMY_MIDTERM_TURN) return true;
        if (state.comingOfAgeDone === true && turn < ACADEMY_COMING_OF_AGE_TURN) return true;
    }
    return false;
}

/**
 * 學制遷移（PROG-2-11568）：缺學制版本或版本低於現行的存檔，先用存檔內容判斷是不是舊三學年制（looksLikeLegacyThreeYearSave）。
 * 是舊制才做：
 * - 舊期中（第 12 回合）、舊弱冠（第 24 回合）已到的標 midtermDone／comingOfAgeDone，引擎不再重掛打斷點、不重領獎懲。
 * - 舊祈禱紀錄（第 N 學年）換算成新祈禱回合 N × 學年回合數（18、36）；學年超過兩年的（舊第三年）併入末年，同學年只留一筆。
 *   已領過的不再領（引擎依學年擋重領），沒領過的照新制演。
 * 判斷不出來當新制：里程碑與祈禱紀錄原樣保留，只補現行版本。
 * 冪等：版本已是現行就原樣返回。
 */
function migrateAcademySchedule<T extends AcademyStateSnapshot>(state: T & Record<string, unknown>): void {
    const version = state.academyScheduleVersion;
    if (typeof version === 'number' && Number.isFinite(version) && version >= ACADEMY_SCHEDULE_VERSION) return;
    if (!looksLikeLegacyThreeYearSave(state)) {
        state.academyScheduleVersion = ACADEMY_SCHEDULE_VERSION;
        return;
    }
    const turn = state.currentTurn;
    if (typeof turn === 'number' && Number.isSafeInteger(turn)) {
        if (turn >= LEGACY_SCHEDULE.midtermTurn) state.midtermDone = true;
        if (turn >= LEGACY_SCHEDULE.comingOfAgeTurn) state.comingOfAgeDone = true;
    }
    const prayer = state.goddessPrayer;
    if (prayer && Array.isArray(prayer.results)) {
        const byYear = new Map<number, AcademyGoddessPrayerResult>();
        for (const r of prayer.results) {
            if (!r || typeof r.year !== 'number' || !Number.isSafeInteger(r.year) || r.year < 1) continue;
            const year = Math.min(r.year, ACADEMY_YEARS);
            byYear.set(year, { ...r, year, turn: year * ACADEMY_YEAR_TURNS });
        }
        state.goddessPrayer = { ...prayer, results: Array.from(byYear.values()).sort((a, b) => a.year - b.year) };
    }
    state.academyScheduleVersion = ACADEMY_SCHEDULE_VERSION;
}

/** 學府快照現行版號（schema v2：同代宿敵 usedRivalIds、rivalRoster）。 */
export const ACADEMY_SNAPSHOT_SCHEMA_VERSION = 2;

/** 讀成 id 清單：只留非空字串、去重、保留順序、截到 max 筆；非陣列回空陣列。 */
function readRivalIdList(raw: unknown, max: number): string[] {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    for (const id of raw) {
        if (typeof id === 'string' && id.trim().length > 0 && !out.includes(id)) out.push(id);
    }
    return out.slice(0, max);
}

/**
 * schema v1 → v2 轉換（12/27 裁定）。冪等：已是 v2 只正規化兩個宿敵欄位。
 * - 只動 schemaVersion、usedRivalIds、rivalRoster 三項；其餘玩家資料（能力、編年、rivalWinTurns…）原樣保留。
 * - 舊檔進行中（未結業）：名冊＝原本那位學府勁敵（getAcademyRival），並寫入 usedRivalIds，不在半途重抽。
 * - 舊檔已結業或學府未知：名冊為空、usedRivalIds 為空。
 * - 轉換在讀取時做、不先落盤；中斷只會留下「部分快照已轉」的狀態，重讀時逐份再轉，結果一致、不重複。
 */
export function migrateAcademySnapshotToV2<T extends AcademyStateSnapshot>(snapshot: T): T {
    const state = snapshot as T & { usedRivalIds?: unknown; rivalRoster?: unknown };
    if (state.schemaVersion === 1) {
        const legacy = !state.graduated && typeof state.academyId === 'string' ? getAcademyRival(state.academyId) : null;
        const used = readRivalIdList(state.usedRivalIds, Number.MAX_SAFE_INTEGER);
        if (!Array.isArray(state.rivalRoster)) {
            state.rivalRoster = legacy ? [legacy.id] : [];
        }
        if (legacy && !used.includes(legacy.id)) used.push(legacy.id);
        state.usedRivalIds = used;
        state.schemaVersion = ACADEMY_SNAPSHOT_SCHEMA_VERSION;
    }
    if (state.schemaVersion === ACADEMY_SNAPSHOT_SCHEMA_VERSION) {
        state.usedRivalIds = readRivalIdList(state.usedRivalIds, Number.MAX_SAFE_INTEGER);
        state.rivalRoster = readRivalIdList(state.rivalRoster, ACADEMY_RIVAL_ROSTER_SIZE);
    }
    return snapshot;
}

/**
 * 學府 P2 新欄位的存檔正規化（PROG-2-11044）。
 * 例外（PROG-2 snapinit）：injury／yearTrainByStat／yearRingByStat 缺值補預設（無傷、空統計），讓 #3744 掛接在舊檔中途也能啟動；其餘舊檔缺欄一律不補值：缺的欄位不寫回快照，讀取端自行採預設（無加成、未覺醒、空紀錄、空帳本），不補發點數。
 * 壞值由各 read* 函式回預設，不拖垮整份紀錄。學會戰法集合經 codec 去重並保留原順序。
 */
export function normalizeAcademySnapshotP2<T extends AcademyStateSnapshot>(snapshot: T): T {
    const state = snapshot as T & Record<string, unknown>;
    migrateAcademySnapshotToV2(snapshot);
    migrateAcademySchedule(state);
    // 舊檔沒有入學旗標：舊檔是在適性關閉時玩的，補成 false，之後旗標開了也不改變進行中的舊局
    if (typeof state.aptitudeEnabled !== 'boolean') state.aptitudeEnabled = false;
    if (Array.isArray(state.learnedTactics)) {
        state.learnedTactics = Array.from(decodeLearnedSet(state.learnedTactics));
    }
    if (state.facilityLevel !== undefined) {
        const level = state.facilityLevel;
        if (typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= FACILITY_MAX_LEVEL) {
            state.facilityLevel = level;
        } else {
            delete state.facilityLevel;
        }
    }
    if (state.seasonTrainTurns !== undefined) {
        const turns = state.seasonTrainTurns;
        if (typeof turns === 'number' && Number.isSafeInteger(turns) && turns >= 0) {
            state.seasonTrainTurns = turns;
        } else {
            delete state.seasonTrainTurns;
        }
    }
    if (state.quickLearn !== undefined) state.quickLearn = readQuickLearnTrait(state.quickLearn);
    if (state.talentAwaken !== undefined) state.talentAwaken = readTalentAwakenState(state.talentAwaken);
    if (state.seasonTrainByStat !== undefined) state.seasonTrainByStat = readTrainByStat(state.seasonTrainByStat);
    if (state.yearTrainByStat === undefined) {
        // 12/10 審查：舊檔缺學年累計。存檔不能直接歸零（祈禱會偏弱），
        // 一律以本季訓練紀錄（seasonTrainByStat，季末才歸零）當保守下限；學年交界（第 18、36 回合）訓練前存檔也一樣，沒有紀錄就從空開始（PROG-2-11568）。
        state.yearTrainByStat = readTrainByStat(state.seasonTrainByStat);
    } else {
        state.yearTrainByStat = readTrainByStat(state.yearTrainByStat);
    }
    state.yearRingByStat = readTrainByStat(state.yearRingByStat);
    // 五維總分歷史：缺值或壞值回空陣列；只留有限非負數，截成最新 36 筆
    const history: unknown = state.turnTotalHistory;
    state.turnTotalHistory = Array.isArray(history)
        ? history.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0).slice(-36)
        : [];
    state.injury = state.injury === undefined ? createInjury() : readAcademyInjury(state.injury);
    // 夏訓（PROG-2-11574）：缺值或壞值補成 null＝未開始；有效狀態原樣保留，重入不重開、不重算
    state.summerCamp = readSummerCampState(state.summerCamp);
    if (state.talentAwakenEffect !== undefined) {
        const effect = readTalentAwakenEffect(state.talentAwakenEffect);
        if (effect) state.talentAwakenEffect = effect;
        else delete state.talentAwakenEffect;
    }
    if (state.opportunitySkill !== undefined) state.opportunitySkill = readOpportunityState(state.opportunitySkill);
    // 季初機遇判定季序：只認非負整數，壞值丟掉（缺值＝尚未判定）
    if (state.opportunityTriggeredSeason !== undefined && !(Number.isInteger(state.opportunityTriggeredSeason) && state.opportunityTriggeredSeason >= 0)) {
        delete state.opportunityTriggeredSeason;
    }
    // 待決定的機遇替換：壞值丟掉（缺值＝無待決定）
    if (state.opportunityPending !== undefined) {
        const pending = readOpportunityPending(state.opportunityPending);
        if (pending) state.opportunityPending = pending;
        else delete state.opportunityPending;
    }
    if (state.academyGuide !== undefined) state.academyGuide = readAcademyGuideProgress(state.academyGuide);
    // 12/10 審查：期中旗標被存成字串時 truthy 會誤扣分；只認布林與 'true'／'false'，其他丟掉（缺值視為達標）
    if (state.midtermMissed !== undefined && typeof state.midtermMissed !== 'boolean') {
        const flag: unknown = state.midtermMissed;
        if (flag === 'true') state.midtermMissed = true;
        else if (flag === 'false') state.midtermMissed = false;
        else delete state.midtermMissed;
    }
    // 帳本壞掉就丟掉，讓轉接讀取退回舊 academyPoints，不用空帳本蓋掉有效點數
    if (state.knowledgeLedger !== undefined) {
        if (isKnowledgeLedgerShape(state.knowledgeLedger)) state.knowledgeLedger = readKnowledgeLedger(state.knowledgeLedger);
        else delete state.knowledgeLedger;
    }
    if (state.mentorGratitude !== undefined) {
        const gratitude = readMentorGratitude(state.mentorGratitude);
        if (gratitude) state.mentorGratitude = gratitude;
        else delete state.mentorGratitude;
    }
    if (state.academyPoints !== undefined) state.academyPoints = readAcademyPoints(state.academyPoints);
    // S13：學識點唯一來源是 knowledgeLedger；舊檔第一次讀入把 academyPoints 轉成期初餘額並打旗標，之後不再重轉
    if (state.academyPointsMigrated !== undefined && typeof state.academyPointsMigrated !== 'boolean') delete state.academyPointsMigrated;
    Object.assign(state, migrateLegacyAcademyPoints(state as unknown as AcademyStateSnapshot));
    if (state.academyHintCandidates !== undefined) {
        const ids: unknown = state.academyHintCandidates;
        if (Array.isArray(ids)) {
            state.academyHintCandidates = Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)));
        } else {
            delete state.academyHintCandidates;
        }
    }
    if (state.academyHintCounts !== undefined) {
        const counts: unknown = state.academyHintCounts;
        if (counts && typeof counts === 'object' && !Array.isArray(counts)) {
            state.academyHintCounts = readHintCounts(counts);
        } else {
            delete state.academyHintCounts;
        }
    }
    // 風雲榜紀錄（PROG-2-11687）：壞值丟掉，缺值保持缺（尚未寫入，結業時再寫）
    if (state.academyRankingRecord !== undefined) {
        const ranking = readRankingRecordOrDrop(state.academyRankingRecord);
        if (ranking) state.academyRankingRecord = ranking;
        else delete state.academyRankingRecord;
    }
    // 傳承因子世代表：缺值保持缺（舊檔＝第 1 代），壞項丟掉
    if (state.factorGenerations !== undefined) state.factorGenerations = readFactorGenerationMap(state.factorGenerations);
    // 承姓者與出身：舊檔缺值保持 undefined，壞值丟掉
    for (const key of ['surnameFromId', 'surnameOriginId', 'primaryOriginId'] as const) {
        const v = readHeirOriginRecord({ [key]: state[key] })[key];
        if (v === undefined) delete state[key]; else state[key] = v;
    }
    if (state.academyFatigue !== undefined) state.academyFatigue = readAcademyFatigue(state.academyFatigue);
    if (state.courseResidentBonds !== undefined) state.courseResidentBonds = readCourseResidentBonds(state.courseResidentBonds);
    if (state.rainbowResonanceDoneIds !== undefined) {
        state.rainbowResonanceDoneIds = Array.isArray(state.rainbowResonanceDoneIds)
            ? state.rainbowResonanceDoneIds.filter((id): id is string => typeof id === 'string') : [];
    }
    if (state.rainbowTotalCount !== undefined) {
        state.rainbowTotalCount = isFiniteNumber(state.rainbowTotalCount) ? Math.max(0, Math.floor(state.rainbowTotalCount)) : 0;
    }
    // 成就計數用的清單：只留字串、去重；非陣列整欄丟掉（缺值＝0）
    for (const key of ['termThemeIds', 'affixIdsSeen', 'canteenSeasonsEaten'] as const) {
        const raw: unknown = state[key];
        if (raw === undefined) continue;
        state[key] = Array.isArray(raw) ? Array.from(new Set(raw.filter((v): v is string => typeof v === 'string'))) : [];
    }
    // 演出資料壞掉只丟掉這一欄，不影響修業進度（PROG-2-11258）
    if (state.lastTrainFx && (!Array.isArray(state.lastTrainFx.mentorIds) || !Array.isArray(state.lastTrainFx.bondChanges))) delete state.lastTrainFx;
    return state;
}

/**
 * 存檔瘦身：編年紀錄與外出好感冪等鍵只增不減，這裡依 academy-save-caps.json 封頂（讀檔、寫檔都套用，舊存檔超量也會裁）。
 * - chronicles：超過上限從最舊的剔除；重要類別（結業、傳承、期中、弱冠…）優先保留，保留後仍超量才剔重要的最舊者。
 * - outingBondWriteKeys：尾端是「尚未套用」的待寫鍵，一定保留；其餘已套用的過期鍵只留最近上限筆。
 * 直接改傳入的快照（呼叫端已是複本）。
 */
export function capAcademySnapshotGrowth(snapshot: AcademyStateSnapshot): void {
    const state = snapshot as AcademyStateSnapshot & { outingBondWriteKeys?: unknown };
    const chronicles = state.chronicles;
    const max = savingCaps.chroniclesMax;
    if (Array.isArray(chronicles) && chronicles.length > max) {
        const isProtected = (c: AcademyChronicle): boolean => {
            const kind = c ? chronicleKindOf(c) : undefined;
            return kind !== undefined && PROTECTED_CHRONICLE_KINDS.has(kind);
        };
        let drop = chronicles.length - max;
        // 先從最舊的一般紀錄剔除；一般紀錄剔光仍超量，才剔最舊的重要紀錄（原地一趟完成，不再配置第二個陣列）
        let w = 0;
        for (let r = 0; r < chronicles.length; r++) {
            const c = chronicles[r];
            if (drop > 0 && !isProtected(c)) { drop--; continue; }
            chronicles[w++] = c;
        }
        chronicles.length = w;
        if (drop > 0) chronicles.splice(0, drop);
    }
    const keys = state.outingBondWriteKeys;
    if (Array.isArray(keys)) {
        const pending = Array.isArray(state.outingBondFavorWrites) ? state.outingBondFavorWrites.length : 0;
        const keep = Math.max(savingCaps.outingBondWriteKeysMax, pending);
        if (keys.length > keep) state.outingBondWriteKeys = keys.slice(keys.length - keep) as string[];
    }
}

/**
 * 讀檔正規化：結構不合格回傳 null（視為沒有進行中的修業）。
 * 缺 frozenGameTime 的紀錄以 fallbackTime（存檔當下時鐘）補上，不讓玩家丟掉修業進度。
 */
export function normalizeAcademyRecord(raw: unknown, fallbackTime: GameTimeState | undefined): PersistedAcademyRecord | null {
    const record = raw as Partial<PersistedAcademyRecord> | null | undefined;
    if (!record || typeof record !== 'object' || !isValidAcademySnapshot(record.committed)) return null;
    const before = record.before !== null && record.before !== undefined && isValidAcademySnapshot(record.before) ? normalizeAcademySnapshotP2(copyJson(record.before)) : null;
    const action = record.action && typeof record.action === 'object' && typeof (record.action as AcademyActionPayload).actionType === 'string'
        ? copyJson(record.action as AcademyActionPayload) : null;
    const frozenGameTime = isValidGameTime(record.frozenGameTime) ? { ...record.frozenGameTime } : fallbackTime ? { ...fallbackTime } : null;
    if (!frozenGameTime) return null;
    const ownSupportDeck = normalizeOwnSupportDeck(record.ownSupportDeck);
    return {
        committed: capped(normalizeAcademySnapshotP2(copyJson(record.committed))),
        before: before ? capped(before) : null,
        action: before ? action : null,
        acknowledged: record.acknowledged !== false,
        frozenGameTime,
        // 舊存檔缺欄位 → normalize 補成全部已完成（不打擾舊玩家）
        onboardingDone: normalizeOnboardingDone(record.onboardingDone),
        // 舊存檔缺帳本 → 空帳本；壞紀錄逐筆丟掉
        borrowLedger: normalizeAcademyBorrowLedger(record.borrowLedger),
        // 可省略欄位：舊存檔缺、或壞資料 → 不寫進紀錄（照舊行為）
        ...(ownSupportDeck !== undefined ? { ownSupportDeck } : {}),
    };
}

function capped<T extends AcademyStateSnapshot>(snapshot: T): T {
    capAcademySnapshotGrowth(snapshot);
    return snapshot;
}

/** 有進行中（尚未結業）的學府紀錄 */
export function isAcademyRecordActive(record: Readonly<PersistedAcademyRecord> | null): boolean {
    return !!record && !record.committed.graduated;
}

export class GameAcademySaveStore implements IAcademySaveStore {
    constructor(private readonly _port: AcademyRecordPort) {}

    /**
     * onboardingDone 未帶入時沿用既有紀錄的狀態（引導進度不因學府紀錄改寫而回退）；
     * 沒有既有紀錄時從新遊戲的空進度開始。
     */
    public write(record: AcademySaveRecord & { readonly onboardingDone?: readonly string[]; readonly borrowLedger?: AcademyBorrowLedger; readonly ownSupportDeck?: OwnSupportDeck }): void {
        if (!record || !isValidAcademySnapshot(record.committed)) {
            throw new Error('學府存檔格式錯誤：committed 快照不合格');
        }
        if (record.before !== null && !isValidAcademySnapshot(record.before)) {
            throw new Error('學府存檔格式錯誤：before 快照不合格');
        }
        const existing = this._port.getAcademyRecord();
        // 入學那一筆（before 為 null）取目前時鐘；之後沿用，確保「入學當下」不被後續寫入覆蓋
        const frozenGameTime = record.before === null || !existing
            ? { ...this._port.gameTime }
            : { ...existing.frozenGameTime };
        const onboardingDone = record.onboardingDone !== undefined
            ? normalizeOnboardingDone(record.onboardingDone)
            : existing ? normalizeOnboardingDone(existing.onboardingDone) : createNewOnboardingDone();
        this._port.setAcademyRecord({
            committed: capped(copyJson(record.committed)),
            before: record.before ? capped(copyJson(record.before)) : null,
            action: record.action ? copyJson(record.action) : null,
            acknowledged: record.acknowledged,
            frozenGameTime,
            onboardingDone,
            // 帳本未帶入時沿用既有紀錄的帳本（引擎寫入不帶帳本，不能把借用紀錄洗掉）
            borrowLedger: record.borrowLedger !== undefined
                ? normalizeAcademyBorrowLedger(record.borrowLedger)
                : existing ? normalizeAcademyBorrowLedger(existing.borrowLedger) : createEmptyAcademyBorrowLedger(),
            // 自有編組同理：引擎寫入不帶時沿用既有紀錄；沒有就不寫這個欄位（舊存檔行為）
            ...(() => {
                const deck = record.ownSupportDeck !== undefined ? normalizeOwnSupportDeck(record.ownSupportDeck) : existing?.ownSupportDeck;
                return deck !== undefined ? { ownSupportDeck: deck } : {};
            })(),
        });
    }

    public read(): PersistedAcademyRecord | null {
        const record = this._port.getAcademyRecord();
        return record ? copyJson(record) : null;
    }

    /**
     * 唯讀參照（不拷貝）：只給「讀了就丟、不改寫、不往外傳」的呼叫端用；
     * 要改寫或長期持有請用 read()（深拷貝）。
     */
    public peek(): Readonly<PersistedAcademyRecord> | null {
        return this._port.getAcademyRecord();
    }

    /** 結業清檔或放棄；沒有紀錄時無事 */
    public clear(): void {
        this._port.setAcademyRecord(null);
    }

    /** 落盤失敗時把紀錄還原成寫入前的樣子（含入學時鐘）；null 代表原本沒有紀錄 */
    public restore(record: PersistedAcademyRecord | null): void {
        this._port.setAcademyRecord(record ? copyJson(record) : null);
    }
}
