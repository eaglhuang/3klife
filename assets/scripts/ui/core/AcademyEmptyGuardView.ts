/**
 * AcademyEmptyGuardView.ts
 *
 * 學府空轉防護與首年新手引導純函式模組 (PROG-2-9614)
 *
 * 規格依據：
 * 1. 入學年齡讀取規則配表（預設 minEnrollAge: 15），嚴禁寫死。
 * 2. 當家族無人達到入學年齡時，點擊學府不顯示空白列表假死，
 *    而是輸出詼諧口語之引導 ViewState，並提供導流動作（如前往結緣成家）。
 * 3. 尚未入學的剩餘時間以「季」計，依 GeneralAging 的每季成長量（AGE_PER_SEASON）推算，不寫死。
 */

import { AGE_PER_SEASON } from '../../core/systems/GeneralAging';
import { firstYearFlowConfig } from '../../core/systems/FirstYearFlow';
import { isAcademyClosedThisYear } from './FirstYearAcademyGate';

export interface AcademyEmptyGuardQuery {
    /** 家族中所有子嗣/候選人之年齡清單（可為小數，單位為歲） */
    candidateAges: readonly number[];
    /** 入學最低年齡（由 academy-enroll-rules.json 提供，預設 15） */
    minEnrollAge?: number;
    /** 當前主角或世家稱謂（可選，如主公） */
    leaderTitleKey?: string;
}

export interface AcademyEmptyGuardViewState {
    /** 是否允許進入正常學府報名畫面 */
    canOpenEnrollView: boolean;
    /** 提示標題 i18n 鍵值 */
    titleKey?: string;
    /** 詼諧現代口語提示內文 i18n 鍵值 */
    messageKey?: string;
    /** 內文變數替換（如差幾年及冠、所需年齡等） */
    messageParams?: Record<string, string | number>;
    /** 導流按鈕文字鍵值 */
    actionButtonTextKey?: string;
    /** 導流目標路由代碼（nurture＝回府培育，即子嗣頁） */
    actionRedirectRoute?: 'matchmaker' | 'shrine' | 'marriage';
}

/**
 * 建構學府空轉防護 ViewState
 *
 * @param query 查詢條件
 * @returns ViewState
 */
export function buildAcademyEmptyGuardViewState(query: AcademyEmptyGuardQuery): AcademyEmptyGuardViewState {
    const minAge = query.minEnrollAge ?? 15;
    const ages = query.candidateAges ?? [];

    const hasEligibleCandidate = ages.some((age) => age >= minAge);
    if (hasEligibleCandidate) {
        return {
            canOpenEnrollView: true,
        };
    }

    // 若無任何子嗣
    if (ages.length === 0) {
        return {
            canOpenEnrollView: false,
            titleKey: 'ui.academy.empty_guard.no_child_title',
            messageKey: 'ui.academy.empty_guard.no_child_desc',
            messageParams: { minAge },
            actionButtonTextKey: 'ui.academy.empty_guard.btn_go_matchmaker',
            actionRedirectRoute: 'matchmaker',
        };
    }

    // 有子嗣但全體尚未達及冠/入學年齡
    const maxAge = Math.max(...ages);
    const yearsRemaining = Math.max(1, minAge - maxAge);
    const seasonsRemaining = Math.max(1, Math.ceil((minAge - maxAge) / AGE_PER_SEASON));

    return {
        canOpenEnrollView: false,
        titleKey: 'ui.academy.empty_guard.too_young_title',
        messageKey: 'ui.academy.empty_guard.too_young_home_desc',
        messageParams: {
            currentAge: Math.round(maxAge * 10) / 10,
            minAge,
            yearsRemaining,
            seasonsRemaining,
        },
        actionButtonTextKey: 'ui.academy.empty_guard.btn_go_family',
        actionRedirectRoute: 'shrine',
    };
}
/** 名冊中判斷入學候選所需的最小欄位 */
export interface AcademyRosterEntry {
    id: string;
    age?: number;
    status?: string;
    captivity?: unknown;
}

export interface AcademyEnrollCandidateInput {
    roster: readonly AcademyRosterEntry[];
    /** 家族登記表成員（FamilyService.members()）：親生、義子（含開局義子）、家臣子嗣；配偶不可入學 */
    familyMembers: readonly { personId: string; kind: string }[];
    /** 結緣出生紀錄的子嗣 id（BreedingBirthRecord.child.UID），親生子嗣尚未登記家族表時以此補上 */
    birthChildIds: readonly string[];
    /** 第一年改造存檔的六少年 id：他們不登記家族表，另以名單放行；一般流程不傳 */
    youthIds?: readonly string[];
}

/**
 * 學府入學候選年齡（裁決 11/21：只收子嗣，含親生、義子、家臣子；成年家臣武將與配偶不算）。
 * 例外：第一年改造存檔另收 youthIds 裡的六少年。
 * 子嗣＝家族登記表中 kind 非 spouse 的成員，或結緣出生紀錄中的子嗣；再排除已歿與被俘者。
 */
export function academyEnrollCandidateAges(input: AcademyEnrollCandidateInput): number[] {
    const offspringIds = new Set<string>([...input.birthChildIds, ...(input.youthIds ?? [])]);
    for (const member of input.familyMembers) {
        if (member.kind !== 'spouse') offspringIds.add(member.personId);
    }
    return input.roster
        .filter((g) => offspringIds.has(g.id) && (g.status ?? '').toLowerCase() !== 'dead' && !g.captivity)
        .map((g) => g.age ?? 0);
}

/** 取候選名單需要的 session 能力 */
export interface AcademyDoorSessionPort {
    readonly roster: readonly AcademyRosterEntry[];
    readonly familyHost: { service: { members(): readonly { personId: string; kind: string }[] } };
    breedingBirthRecords(): readonly { child: { UID: string } }[];
    readonly currentYear: number;
    isReworkSave(): boolean;
}

/** 大廳學府入口的候選年齡；其他要判斷「入口開不開」的地方請共用這個，避免兩邊不一致 */
export function sessionAcademyCandidateAges(session: AcademyDoorSessionPort): number[] {
    return academyEnrollCandidateAges({
        roster: session.roster,
        familyMembers: session.familyHost.service.members(),
        birthChildIds: session.breedingBirthRecords().map((r) => r.child.UID),
        // 六少年第二年起才開放入學
        youthIds: session.isReworkSave() && !isAcademyClosedThisYear(session) ? firstYearFlowConfig().youthIds : [],
    });
}
