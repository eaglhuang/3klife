// @spec-source → 培育36回合學府育成與外界一季時間凍結銜接規格書.md §六 結業結算順序（12/09 使用者裁定）
/**
 * AcademyGraduationSettle — 學府結業結算彙整入口（純邏輯，不依賴 cc，尚未接線）。
 *
 * 一次呼叫依固定順序做完結業要做的事，回傳一份可存檔、可給畫面逐步演出的結算結果：
 *   1. 祈禱：settleYearEndPrayer（整年累計 → 女神祈禱 → 寫回快照五維）
 *   2. 評級：academyRatingScore／academyGradeOf（吃祈禱後五維，含期中未達標扣分）
 *   3. 師恩：computeMentorGratitude（各教官羈絆 → 師恩等級與道場傳承加成）
 *   4. 因子：applyAcademyGraduation（五維、戰法、特質、因子寫回武將）；
 *      若呼叫端給了父母因子資料，另算 inheritAcademyFactors 的傳承結果，並把傳到的因子寫回子嗣的結業因子
 *
 * 不改既有函式簽名；輸入的武將與快照不會被改動；同輸入同輸出。
 * 重入保護：同學年祈禱已領過（含引擎第 36 回合末已先祈禱）不重領，祈禱前後數字改讀快照已記錄的結果；
 * 快照已有 graduatedFactors 時因子不重擲；武將身上已有同一批因子／生平印記時不重複寫入。
 * 用回傳的 general／snapshot 再呼叫一次（閃退重進），得到與第一次相同的結果。
 *
 * Unity 對照：像副本結算的一個 Coroutine 總流程，依序呼叫各步驟，最後吐出一份結算 DTO。
 */
import { applyOriginTalent } from './AcademyOriginTalent';
import type { GeneralConfig } from '../../models/GeneralUnit';
import {
    academyGradeOf,
    academyRatingScore,
    AcademyGraduationError,
    applyAcademyGraduation,
    midtermMissRatingDeduction,
    midtermPenaltyNoteOf,
    type AcademyGrade,
    type AcademyGraduationResult,
} from './AcademyGraduation';
import type { AcademyGoddessPrayerResult, AcademyPrayerMentor } from './AcademyGoddessPrayer';
import {
    computeMentorGratitude,
    readMentorGratitude,
    type AcademyMentorGratitudeState,
} from './AcademyMentorGratitude';
import {
    inheritAcademyFactors,
    mergeInheritedFactors,
    type AcademyFactorInheritanceResult,
    type AcademyFactorInheritanceSource,
} from './AcademyFactorInheritance';
import { settleYearEndPrayer } from './AcademyYearTally';
import { ACADEMY_STAT_KEYS, ACADEMY_YEARS, type AcademyStateSnapshot, type AcademyStats, type AcademyStatKey } from './AcademyTypes';
import { buildAcademyRankingRecord, type AcademyRankingRecord } from './AcademyRankingRecord';
import { applyFactorGeneration, type AcademyFactorGenerationResult } from './AcademyFactorGeneration';
import { readHeirOriginRecord } from './AcademyHeirOrigin';
import { graduationTitleIdOf } from './AcademyGraduationTitle';
import { pickTeacherGratitude, readTeacherGratitude, type AcademyTeacherGratitude } from './AcademyTeacherGratitude';

/** 結算步驟 id；順序固定，見 ACADEMY_SETTLE_ORDER */
export type AcademySettleStepId = 'prayer' | 'rating' | 'mentor' | 'factors';

/** 12/09 裁定的結算順序（畫面逐步演出、測試都以此為準） */
export const ACADEMY_SETTLE_ORDER: readonly AcademySettleStepId[] = ['prayer', 'rating', 'mentor', 'factors'];

/** 結算結果格式版本，存檔結構改動時遞增 */
export const ACADEMY_SETTLE_SCHEMA_VERSION = 1;

export interface AcademyGraduationSettleInput {
    /** 結業年是第幾學年（1 起算，決定祈禱的學年鍵）；【呼叫端必傳】 */
    year: number;
    /** 祈禱用教官（羈絆＋專長）；【呼叫端必傳，可為空陣列】 */
    prayerMentors: readonly AcademyPrayerMentor[];
    /** 師恩用：各教官羈絆（mentorId → 0～100）；省略時沿用快照已有的 mentorGratitude，兩者皆無則為 0 級 */
    mentorBonds?: Readonly<Record<string, number>>;
    /** 本學年是否零失敗訓練；缺值視為 false */
    flawlessYear?: boolean;
    /** 玩家用祈福信物改祈的維度（信物扣除由呼叫端負責） */
    overrideMainStat?: AcademyStatKey;
    /** 祈禱用心情；缺值用快照 mood */
    mood?: number;
    /** 是否為結業年；結業結算預設 true（只影響演出文字，每年都演） */
    isFinalYear?: boolean;
    /** 戰法由技能 API 寫入持有時為 true（轉給 applyAcademyGraduation） */
    tacticsGrantedBySkillApi?: boolean;
    /** 綠色因子候選戰法（已學會者自動排除） */
    greenCandidates?: readonly string[];
    /**
     * 父母因子傳承（選填）：給了才算 inheritAcademyFactors，結果放 factors.inherited；
     * existing 預設取這次結業後武將已有的因子。
     */
    inheritance?: {
        rootSeedHex: string;
        sources: readonly AcademyFactorInheritanceSource[];
        /** 承姓的傳承者 id 與出身、主傳承者出身（選填）；寫進快照供 resolveHeirOrigin 查 */
        surnameFromId?: string;
        surnameOriginId?: string;
        primaryOriginId?: string;
    };
    /** 學府名稱的 i18n 鍵（如 ui.academy.flow.name.yingchuan），給風雲榜紀錄用；存鍵不存地化字串，缺值或空白則不寫紀錄（rankingRecord 為 null） */
    academyName?: string;
}

/** 每步的說明文字鍵（畫面翻譯；本檔不寫文案、不動 i18n 主檔） */
export interface AcademySettleStepNote {
    readonly id: AcademySettleStepId;
    /** 1 起算的順序 */
    readonly order: number;
    /** 此步是否有實際動作（例如同學年已祈禱過為 false） */
    readonly applied: boolean;
    readonly noteKey: string;
    readonly noteArgs: readonly string[];
}

export interface AcademySettlePrayerPart {
    /** 祈禱結果；沒有時為 null（設定略過結業年才會） */
    readonly result: AcademyGoddessPrayerResult | null;
    /** 這次是否真的把爆發寫進了五維（同學年重入為 false） */
    readonly applied: boolean;
    readonly statsBefore: AcademyStats;
    readonly statsAfter: AcademyStats;
}

export interface AcademySettleRatingPart {
    /** 以祈禱後五維算的評價分（已扣期中分） */
    readonly score: number;
    readonly grade: AcademyGrade;
    /** 期中未達標扣分（0 代表沒扣；舊快照缺 midtermMissed 也是 0） */
    readonly deduction: number;
    /** 期中扣分說明（key＋參數）；沒扣為 null */
    readonly penaltyNote: ReturnType<typeof midtermPenaltyNoteOf>;
}

export interface AcademySettleMentorPart {
    readonly state: AcademyMentorGratitudeState;
    /** computed＝這次由 mentorBonds 重算；kept＝沿用快照既有；none＝沒有資料，視為 0 級 */
    readonly source: 'computed' | 'kept' | 'none';
}

export interface AcademySettleFactorsPart {
    /** applyAcademyGraduation 的完整結果（含寫回後的武將） */
    readonly graduation: AcademyGraduationResult;
    /** 父母因子傳承結果；沒給 inheritance 資料為 null */
    readonly inherited: AcademyFactorInheritanceResult | null;    /** 世代加成結果（第 3 代起 20% 多 1 星）；沒給 inheritance 資料為 null。世代表已寫進 snapshot.factorGenerations */
    readonly generation: AcademyFactorGenerationResult | null;
}

/** 風雲榜結業紀錄（PROG-2-11687）：同一屆只寫一次；沒有學府名稱或已寫過時的行為見 settleAcademyGraduation */
export interface AcademySettleRankingPart {
    /** 本次結算後的紀錄（已存在則沿用、不重寫）；沒有學府名稱時為 null */
    readonly record: AcademyRankingRecord | null;
    /** true＝這次新寫入；false＝沿用快照既有紀錄或沒寫 */
    readonly written: boolean;
}

/** 單一結算結果：畫面逐步演出與存檔共用；全部欄位可 JSON 序列化 */
export interface AcademyGraduationSettleResult {
    readonly schemaVersion: number;
    readonly order: readonly AcademySettleStepId[];
    /** 寫回後的武將（用它覆蓋存檔中的武將） */
    readonly general: GeneralConfig;
    /** 結算後的快照：祈禱已寫入、graduated=true、師恩與結業因子已記錄（用它覆蓋存檔） */
    readonly snapshot: AcademyStateSnapshot;
    readonly prayer: AcademySettlePrayerPart;
    readonly rating: AcademySettleRatingPart;
    readonly mentor: AcademySettleMentorPart;
    readonly factors: AcademySettleFactorsPart;
    readonly ranking: AcademySettleRankingPart;
    /** 學府結業稱號 id（依學府與評級查表）；查無（學府不在表內）為 null；已寫進 general.academyGraduationTitleId */
    readonly graduationTitleId: string | null;
    /** 師恩：羈絆最高的教官（只存 id 與羈絆）；沒有教官或最高羈絆為 0 時為 null */
    readonly teacherGratitude: AcademyTeacherGratitude | null;
    readonly steps: readonly AcademySettleStepNote[];
}

function statsOf(stats: Readonly<Record<AcademyStatKey, number>>): AcademyStats {
    const out = {} as AcademyStats;
    for (const k of ACADEMY_STAT_KEYS) out[k] = stats[k];
    return out;
}

/** 結業結算單一入口；順序見 ACADEMY_SETTLE_ORDER。快照 childId 與武將 id 不符時由 applyAcademyGraduation 拋 AcademyGraduationError。 */
export function settleAcademyGraduation(
    general: Readonly<GeneralConfig>,
    snapshot: Readonly<AcademyStateSnapshot>,
    input: AcademyGraduationSettleInput,
): AcademyGraduationSettleResult {
    const totalYears = ACADEMY_YEARS;
    if (!Number.isInteger(input.year) || input.year < 1 || input.year > totalYears) {
        throw new AcademyGraduationError(`結業年學年必須是 1～${totalYears} 的整數，收到 ${String(input.year)}`);
    }
    // 1. 祈禱（先於評級）
    let statsBefore = statsOf(snapshot.stats);
    const prayed = settleYearEndPrayer(snapshot as AcademyStateSnapshot, {
        year: input.year,
        isFinalYear: input.isFinalYear ?? true,
        mentors: input.prayerMentors,
        flawlessYear: input.flawlessYear,
        overrideMainStat: input.overrideMainStat,
        mood: input.mood,
    });
    const prayerApplied = prayed.prayer !== null && prayed.snapshot !== snapshot;
    if (prayed.prayer !== null && !prayerApplied) {
        // 該學年祈禱已入帳（引擎已先祈禱或重入）：五維已含爆發，statsBefore 改讀記錄的祈禱前五維（statsAfter 仍是現有已入帳五維），不重算不重領
        const rec = prayed.prayer;
        const before = {} as AcademyStats;
        for (const k of ACADEMY_STAT_KEYS) before[k] = rec.perStat[k].before;
        statsBefore = before;
    }

    // 2. 評級：吃祈禱後五維與期中扣分（settleYearEndPrayer 已算，這裡直接採用同一組數字）
    const deduction = midtermMissRatingDeduction(prayed.snapshot.midtermMissed);
    const score = academyRatingScore(prayed.snapshot.stats, deduction);
    const grade = academyGradeOf(prayed.snapshot.stats, deduction);

    // 3. 師恩
    let mentorState: AcademyMentorGratitudeState;
    let mentorSource: AcademySettleMentorPart['source'];
    if (input.mentorBonds) {
        mentorState = computeMentorGratitude(input.mentorBonds);
        mentorSource = 'computed';
    } else {
        const kept = readMentorGratitude(prayed.snapshot.mentorGratitude);
        mentorState = kept ?? computeMentorGratitude({});
        mentorSource = kept ? 'kept' : 'none';
    }

    // 4. 因子與結業寫回（graduated 在這裡才設為 true）
    const ready: AcademyStateSnapshot = { ...prayed.snapshot, graduated: true, mentorGratitude: mentorState };
    const graduation = applyAcademyGraduation(general, ready, {
        tacticsGrantedBySkillApi: input.tacticsGrantedBySkillApi,
        greenCandidates: input.greenCandidates,
    });
    // 風雲榜紀錄：快照已有紀錄就沿用（同一屆不重複寫入），否則依結業結果建一筆；沒有學府名稱則不寫
    const existingRanking = snapshot.academyRankingRecord;
    const academyName = input.academyName?.trim() ?? '';
    let rankingRecord: AcademyRankingRecord | null;
    let rankingWritten = false;
    if (existingRanking) {
        rankingRecord = existingRanking;
    } else if (academyName !== '') {
        rankingRecord = buildAcademyRankingRecord({
            generalId: general.id,
            year: input.year,
            academyId: snapshot.academyId,
            academyName,
            grade,
            factors: graduation.graduationFactors ?? [],
        });
        rankingWritten = true;
    } else {
        rankingRecord = null;
    }
    // 稱號：依學府與評級查表，寫進武將（道場傳承資料由 LineageAcademyBridge 讀取，接法同結業因子）
    const graduationTitleId = graduationTitleIdOf(grade, snapshot.academyId);
    // 師恩：同樣寫進武將（結業清學府紀錄後仍在）；重入時沿用武將身上既有的師恩
    const teacherGratitude = pickTeacherGratitude(mentorState.entries) ?? readTeacherGratitude(general.academyTeacherGratitude);
    const baseGeneral: GeneralConfig = {
        ...graduation.general,
        ...(graduationTitleId ? { academyGraduationTitleId: graduationTitleId } : {}),
        ...(teacherGratitude ? { academyTeacherGratitude: teacherGratitude } : {}),
    };
    const finalSnapshot: AcademyStateSnapshot = {
        ...ready,
        graduatedFactors: (graduation.graduationFactors ?? []).map((f) => ({ ...f })),
        ...(rankingRecord ? { academyRankingRecord: rankingRecord } : {}),
    };
    const inherited = input.inheritance
        ? inheritAcademyFactors({
            rootSeedHex: input.inheritance.rootSeedHex,
            childId: general.id,
            sources: input.inheritance.sources,
            existing: graduation.general.academyGraduationFactors ?? [],
            // 出身天賦：過關率外加百分點（出身記在入學快照；無出身為 0）
            passBonusPct: applyOriginTalent(finalSnapshot.stats, finalSnapshot.childOrigin).perks.factorPassPctBonus,
        })
        : null;

    // 傳承到的因子寫回子嗣（先前只放在 factors.inherited 給畫面看，子嗣身上沒有，第三代也就接不下去）
    const resultGeneral: GeneralConfig = inherited && inherited.granted.length > 0
        ? { ...baseGeneral, academyGraduationFactors: mergeInheritedFactors(baseGeneral.academyGraduationFactors, inherited.granted) }
        : baseGeneral;

    // 世代：父母世代表 +1 當子嗣世代，寫進快照（重開後第三代加成才會觸發）；只算直系來源
    const generation = input.inheritance && inherited
        ? applyFactorGeneration({
            rootSeedHex: input.inheritance.rootSeedHex,
            childId: general.id,
            granted: inherited.granted,
            sources: input.inheritance.sources.map((s) => ({ sourceId: s.sourceId, generations: s.generations })),
            parentIds: input.inheritance.sources.map((s) => s.sourceId),
        })
        : null;
    const origin = readHeirOriginRecord(input.inheritance);
    const snapshotOut: AcademyStateSnapshot = {
        ...finalSnapshot,
        ...(generation ? { factorGenerations: { ...(finalSnapshot.factorGenerations ?? {}), ...generation.generations } } : {}),
        ...origin,
    };

    const steps: AcademySettleStepNote[] = [
        { id: 'prayer', order: 1, applied: prayerApplied, noteKey: prayerApplied ? 'ui.academy.settle.prayer' : 'ui.academy.settle.prayer_done', noteArgs: [String(input.year)] },
        { id: 'rating', order: 2, applied: true, noteKey: 'ui.academy.settle.rating', noteArgs: [String(score), grade] },
        { id: 'mentor', order: 3, applied: mentorSource === 'computed', noteKey: 'ui.academy.settle.mentor', noteArgs: [String(mentorState.level), String(mentorState.bonusPct)] },
        { id: 'factors', order: 4, applied: true, noteKey: 'ui.academy.settle.factors', noteArgs: [String(graduation.graduationFactors?.length ?? 0)] },
    ];

    return {
        schemaVersion: ACADEMY_SETTLE_SCHEMA_VERSION,
        order: ACADEMY_SETTLE_ORDER,
        general: resultGeneral,
        snapshot: snapshotOut,
        prayer: { result: prayed.prayer, applied: prayerApplied, statsBefore, statsAfter: statsOf(prayed.snapshot.stats) },
        rating: { score, grade, deduction, penaltyNote: midtermPenaltyNoteOf(deduction) },
        mentor: { state: mentorState, source: mentorSource },
        factors: { graduation, inherited, generation },
        ranking: { record: rankingRecord, written: rankingWritten },
        graduationTitleId,
        teacherGratitude,
        steps,
    };
}
