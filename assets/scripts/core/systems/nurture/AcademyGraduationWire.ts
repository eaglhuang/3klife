/**
 * AcademyGraduationWire — GameSession 結業接線用的純函式（不依賴 cc）。
 *
 * 把「快照 → settleAcademyGraduation 輸入」的換算集中在這裡：
 *   - 結業學年由快照回合除以每學年回合數換算（讀常數，不寫死學制）
 *   - 教官名冊、羈絆、零失敗年與引擎第 N 學年末祈禱（settleYearEndAtTurnEnd）同一組規則
 * 只有帶年度累計（yearTrainByStat）的新快照才走結算入口；舊存檔沒有累計，維持直接結業，不補祈禱。
 *
 * Unity 對照：像把存檔 DTO 轉成結算請求的 Mapper，不含任何遊戲狀態。
 */
import * as AcademyTypes from './AcademyTypes';
import type { AcademyStateSnapshot } from './AcademyTypes';
import { academyCourseRoster } from './AcademyCourseStation';
import type { AcademyGraduationSettleInput, AcademySettleStepNote } from './AcademyGraduationSettle';
import type { AcademyGraduationResult } from './AcademyGraduation';

/** GameSession.graduateFromAcademy 的回傳：原本的結業結果，走結算入口時多帶結算後快照與步驟 */
export type AcademyGraduationWireResult = AcademyGraduationResult & {
    readonly snapshot?: AcademyStateSnapshot;
    readonly steps?: readonly AcademySettleStepNote[];
};

/**
 * 每學年回合數。學制常數搬到 AcademyTypes（兩學年核心卡）後自動讀到新值；
 * 在那之前退回 ACADEMY_TOTAL_TURNS / 3（舊三學年制），確保兩邊合併順序不影響。
 */
export function academyYearTurns(): number {
    const declared = (AcademyTypes as unknown as { ACADEMY_YEAR_TURNS?: number }).ACADEMY_YEAR_TURNS;
    return typeof declared === 'number' && declared > 0 ? declared : AcademyTypes.ACADEMY_TOTAL_TURNS / 3;
}

/** 結業年是第幾學年（1 起算）；回合缺值或超出視為最後一年 */
export function academyGraduationYear(snapshot: Readonly<Pick<AcademyStateSnapshot, 'currentTurn'>>): number {
    const perYear = academyYearTurns();
    const lastYear = Math.max(1, Math.round(AcademyTypes.ACADEMY_TOTAL_TURNS / perYear));
    const turn = snapshot.currentTurn;
    if (typeof turn !== 'number' || !Number.isFinite(turn) || turn < 1) return lastYear;
    return Math.min(lastYear, Math.max(1, Math.ceil(turn / perYear)));
}

/** 是否走結算入口：快照帶年度累計才算（與引擎學年末祈禱同一道門檻） */
export function usesGraduationSettle(snapshot: Readonly<AcademyStateSnapshot>): boolean {
    return snapshot.yearTrainByStat !== undefined;
}

/** 學府名稱的 i18n 鍵（與畫面端 ui.academy.flow.name.<slug> 同一組；slug 為學府 id 去掉 ACAD_ 前綴後小寫） */
export function academyNameKeyOf(academyId: string): string {
    return `ui.academy.flow.name.${String(academyId).replace(/^ACAD_/, '').toLowerCase()}`;
}

/** 由快照組出結算輸入；inheritance 需父母因子資料，不在快照內，由呼叫端另給 */
export function buildGraduationSettleInput(snapshot: Readonly<AcademyStateSnapshot>): AcademyGraduationSettleInput {
    const roster = academyCourseRoster(snapshot);
    const yearStart = (snapshot.currentTurn ?? AcademyTypes.ACADEMY_TOTAL_TURNS) - academyYearTurns();
    const input: AcademyGraduationSettleInput = {
        year: academyGraduationYear(snapshot),
        prayerMentors: roster.map((m) => ({ id: m.id, bond: m.bond, specialty: m.specialty })),
        flawlessYear: !(snapshot.chronicles ?? []).some((c) => AcademyTypes.chronicleKindOf(c) === 'TRAIN_FAILED' && c.turn > yearStart),
        tacticsGrantedBySkillApi: true,
        greenCandidates: snapshot.academyHintCandidates,
        // 風雲榜紀錄需要學府名稱：存 i18n 鍵（畫面端翻譯），不存在地化字串，換語系不會前後不一致
        academyName: academyNameKeyOf(snapshot.academyId),
    };
    // 沒有教官時不傳，師恩沿用快照已有的 mentorGratitude
    if (roster.length > 0) input.mentorBonds = Object.fromEntries(roster.map((m) => [m.id, m.bond]));
    return input;
}
