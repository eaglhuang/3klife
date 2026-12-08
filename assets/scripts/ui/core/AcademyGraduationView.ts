// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 畢業審定、CP-07；PROG-2-1956
/**
 * AcademyGraduationView — 學府結業結算的畫面文字（純邏輯，不依賴 cc）
 *
 * 把 AcademyGraduationResult 轉成結算彈窗要顯示的字：評級、五維總和、新學戰法、新解鎖特質。
 * 戰法／特質名稱由宿主注入，查不到時退回 id；文案缺 key 時退回 zh-TW 預設。
 */
import type { AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import { formatCareerMarkBadge } from './AcademyInheritView';

export const ACADEMY_GRADUATION_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.graduation.title': '學府結業',
    'ui.academy.graduation.grade': '評級 {0}',
    'ui.academy.graduation.stat_total': '五維總和 {0}',
    'ui.academy.graduation.tactics': '新學戰法：{0}',
    'ui.academy.graduation.tactics_none': '新學戰法：無',
    'ui.academy.graduation.traits': '新解鎖特質：{0}',
    'ui.academy.graduation.traits_none': '新解鎖特質：無',
    'ui.academy.graduation.career_mark': '生平印記：{0}',
    'ui.academy.graduation.career_mark_none': '生平印記：本輪尚無凝練印記',
    'ui.academy.graduation.failed': '結業失敗，請確認學府修業已完成',
    'ui.academy.season_end.title': '期末加點',
    'ui.academy.season_end.balance': '學識點：{0}',
    'ui.academy.season_end.buy': '{0} 點',
    'ui.academy.season_end.buy_discount': '{0} 點（提示 −{1}%）',
    'ui.academy.season_end.blocked_secret': '奧義不可用學識點購買',
    'ui.academy.season_end.blocked_learned': '已學會',
    'ui.academy.season_end.blocked_insufficient': '學識點不足',
    'ui.academy.season_end.blocked_season_cap': '本季花費已達上限',
    'ui.academy.season_end.blocked_invalid': '無法計價',
    'ui.academy.season_end.none': '本輪沒有可購買的戰法',
    'ui.academy.season_end.bought': '已學會 {0}，花費 {1} 點',
    'ui.academy.season_end.buy_failed': '購買失敗：{0}',
};

export type AcademyGraduationTextLookup = (key: string) => string;
export type AcademyGraduationNameLookup = (id: string) => string | undefined;

const IDENTITY_LOOKUP: AcademyGraduationTextLookup = (key) => key;

/** 取文字：先查語系表，缺鍵退回 zh-TW 預設，再代入 {0} {1} 參數。 */
export function academyGraduationText(lookup: AcademyGraduationTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_GRADUATION_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

export interface AcademyGraduationViewDeps {
    lookup?: AcademyGraduationTextLookup;
    tacticName?: AcademyGraduationNameLookup;
    traitName?: AcademyGraduationNameLookup;
    /** 武將顯示名；查無時只顯示標題 */
    generalName?: string;
}

/** 結算彈窗的欄位文字，key 對應 academy-graduation-main.json 的 id */
export interface AcademyGraduationViewTexts {
    academyGradTitle: string;
    academyGradGrade: string;
    academyGradStatTotal: string;
    academyGradTactics: string;
    academyGradTraits: string;
    academyGradCareerMark: string;
}

function namesText(ids: readonly string[], nameOf: AcademyGraduationNameLookup | undefined): string {
    return ids.map((id) => nameOf?.(id) ?? id).join('、');
}

export function academyGraduationTexts(result: Readonly<AcademyGraduationResult>, deps: AcademyGraduationViewDeps = {}): AcademyGraduationViewTexts {
    const lookup = deps.lookup ?? IDENTITY_LOOKUP;
    const title = academyGraduationText(lookup, 'ui.academy.graduation.title');
    return {
        academyGradTitle: deps.generalName ? `${title}　${deps.generalName}` : title,
        academyGradGrade: academyGraduationText(lookup, 'ui.academy.graduation.grade', result.grade),
        academyGradStatTotal: academyGraduationText(lookup, 'ui.academy.graduation.stat_total', result.statTotal),
        academyGradTactics: result.newTactics.length > 0
            ? academyGraduationText(lookup, 'ui.academy.graduation.tactics', namesText(result.newTactics, deps.tacticName))
            : academyGraduationText(lookup, 'ui.academy.graduation.tactics_none'),
        academyGradTraits: result.traits.length > 0
            ? academyGraduationText(lookup, 'ui.academy.graduation.traits', namesText(result.traits, deps.traitName))
            : academyGraduationText(lookup, 'ui.academy.graduation.traits_none'),
        academyGradCareerMark: result.careerMark
            ? academyGraduationText(lookup, 'ui.academy.graduation.career_mark', formatCareerMarkBadge(result.careerMark, lookup))
            : academyGraduationText(lookup, 'ui.academy.graduation.career_mark_none'),
    };
}

/** 結業失敗時顯示的提示文字 */
export function academyGraduationFailedText(lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string {
    return academyGraduationText(lookup, 'ui.academy.graduation.failed');
}
