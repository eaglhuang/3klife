// @spec-source → 總PM 2026-12-26：戀愛、結親、喝酒只給成年人（docs/patches/adult-only-gate-1227a.patch）
/**
 * AdultGate — 全遊戲唯一的「能不能碰戀愛／喝酒內容」判定（純 TS）。
 * 未滿 18＝未成年；年齡不明一律當未成年，不放行。
 * 年齡要用**實際年齡**（名冊上的那一筆；少年版是 15 歲起），不要拿 generals.json 的成年模板去判。
 * 新增提親、喝酒入口一律呼叫這裡；tests/AdultGate.test.ts 會掃配偶寫入點。
 */
import { ADULT_ONLY_AGE, isAdultAge } from '../../shared/rules/AgeGate';
import marksData from '../../../resources/data/minor-line-marks.json';
import teaJson from '../../../resources/data/minor-tea-lines.json';
import { isFirstYearSkippedLine } from './FirstYearLineSkip';
import { isLoopSkippedLine } from './LoopLineSkip';

export { ADULT_ONLY_AGE, isAdultAge };
/** 含酒的生活作品送禮標籤 */
export const WINE_GIFT_TAG = 'tag_wine';
/** 賭具的送禮標籤：比照酒，未成年與年齡不明不能送 */
export const GAMBLING_GIFT_TAG = 'tag_gambling';
/** 送了會擋未成年與年齡不明的禮物標籤（酒、賭具） */
export const ADULT_ONLY_GIFT_TAGS: readonly string[] = [WINE_GIFT_TAG, GAMBLING_GIFT_TAG];

/** 這組送禮標籤裡有沒有成年限定的（酒、賭具） */
export function hasAdultOnlyGiftTag(tags: readonly string[]): boolean {
    return tags.some((t) => ADULT_ONLY_GIFT_TAGS.includes(t));
}

/** 送禮閘純判定：含酒或賭具，且收禮者年齡不明或未滿 ADULT_ONLY_AGE 就擋 */
export function isAdultOnlyGiftBlocked(tags: readonly string[], age: number | undefined): boolean {
    return hasAdultOnlyGiftTag(tags) && !isAdultAge(age);
}

/** 送酒、送賭具給未成年或年齡不明的說明（依性別用「他」或「她」） */
export const GIFT_UNFIT_HIM_KEY = 'ui.gift.unfit_him';
export const GIFT_UNFIT_HIM_TEXT = '這份禮不適合送給他';
export const GIFT_UNFIT_HER_KEY = 'ui.gift.unfit_her';
export const GIFT_UNFIT_HER_TEXT = '這份禮不適合送給她';

let actualAgeSource: ((generalId: string) => number | undefined) | null = null;

/** GameSession 啟動時掛上；沒掛＝年齡不明＝不放行 */
export function setActualAgeSource(source: ((generalId: string) => number | undefined) | null): void {
    actualAgeSource = source;
}

/** 當家未成年（或年齡不明）時的說明；判定在 GameSession.isAdultHousehold */
export const HOUSEHOLD_MINOR_KEY = 'ui.marriage.household_minor';
export const HOUSEHOLD_MINOR_TEXT = '當家未滿 18 歲，還不能談婚事。';

/** 沒有帶隊主將（或百姓年裡成年人帶隊）時的中性說明：不能講成「未滿 18」 */
export const HOUSEHOLD_UNSET_KEY = 'ui.marriage.household_unset';
export const HOUSEHOLD_UNSET_TEXT = '現在還不能談婚事。';

/** 當家／對方未成年時擋下喝酒、送酒、結緣生子的說明（畫面走 i18n.tr，這裡是內建中文） */
export const HOUSEHOLD_WINE_KEY = 'ui.adult.household_wine';
export const HOUSEHOLD_WINE_TEXT = '當家未滿 18 歲，不能碰酒。';
export const GUEST_WINE_KEY = 'ui.adult.guest_wine';
export const GUEST_WINE_TEXT = '對方未滿 18 歲，不能喝酒。';
export const HOUSEHOLD_BREED_KEY = 'ui.adult.household_breed';
export const HOUSEHOLD_BREED_TEXT = '當家未滿 18 歲，還不能結緣生子';

export function isAdultId(generalId: string): boolean {
    return isAdultAge(actualAgeSource?.(generalId));
}

/**
 * 台詞的年齡閘（唯一出口）。未滿 18 或年齡不明的角色，不播 data/minor-line-marks.json 標記的句子
 * （酒、曖昧、婚嫁）；成年照常。只擋不改：原句留在原檔，呼叫端改抽同一角色的其他句，沒有就不播。
 * 新增任何「武將開口」的路徑都要呼叫 isLineBlockedFor（tests/MinorLineGate.test.ts 會掃）。
 */
interface MarkPattern { id: string; match: string; unless?: string; only?: string; flags?: string }
const MARKS = marksData as {
    patterns: MarkPattern[];
    exemptSources: string[];
    householdInvite: string[];
    lines: Record<string, string[]>;
};
const PATTERNS = MARKS.patterns.map((p) => ({
    match: new RegExp(p.match, p.flags),
    unless: p.unless ? new RegExp(p.unless, p.flags) : null,
    only: p.only ? new RegExp(p.only) : null,
}));
const MARKED: ReadonlySet<string> = new Set(([] as string[]).concat(...Object.keys(MARKS.lines).map((k) => MARKS.lines[k])));
const TEA_LINES = new Map(Object.entries(teaJson.lines as Record<string, string>));
/** 沒寫「酒」字的酒話（溫好一壺、欠我兩壺…） */
const NPC_SILENT: ReadonlySet<string> = new Set(teaJson.silent);
/** 整個職業都是醉話，對未成年不出聲 */
const DRUNK_OCCUPATION = 'drunkard';

/** 對著當家開口邀酒／請酒的句子：當家未成年時，成年人也不講 */
export const HOUSEHOLD_INVITE_LINES: ReadonlySet<string> = new Set(MARKS.householdInvite);

/** 表裡逐句或樣式標記到的句子（不看年齡） */
export function isMarkedLine(text: string): boolean {
    const line = text.trim();
    return MARKED.has(line) || HOUSEHOLD_INVITE_LINES.has(line)
        || PATTERNS.some((p) => (!p.only || p.only.test(line)) && p.match.test(line) && !(p.unless && p.unless.test(line)));
}

let householdAdultSource: (() => boolean) | null = null;

/** GameSession 啟動時掛上；沒掛＝只看說話的人 */
export function setHouseholdAdultSource(source: (() => boolean) | null): void {
    householdAdultSource = source;
}

/** 當家未滿 18 或年齡不明（沒掛來源時不判） */
export function isHouseholdMinor(): boolean {
    return householdAdultSource?.() === false;
}

/**
 * 這句台詞能不能讓這位角色講；年齡不明一律當未成年。
 * source：表裡 exemptSources 列的來源（收到酒的婉拒句）不擋。
 */
export function isLineBlockedFor(generalId: string, text: string | null | undefined, source?: string): boolean {
    if (!text) return false;
    // 每天同一時辰的句子：所有存檔都略過
    if (isLoopSkippedLine(text)) return true;
    // 第一年新流程略過的句子（不看年齡、不看來源）
    if (isFirstYearSkippedLine(text)) return true;
    if (HOUSEHOLD_INVITE_LINES.has(text.trim()) && householdAdultSource?.() === false) return true;
    if (source && MARKS.exemptSources.indexOf(source) >= 0) return false;
    return !isAdultId(generalId) && isMarkedLine(text);
}

/** 邀酒句改請茶的版本；沒有改寫的句子回 null（照舊不講） */
export function teaLineFor(text: string): string | null {
    return TEA_LINES.get(text.trim()) ?? null;
}

/**
 * 不是名冊武將的人（店主、路人）講話：當家、或聽話的武將（listenerId）未成年／年齡不明時，
 * 酒、曖昧、婚嫁句都不講
 */
export function isNpcLineBlocked(text: string, occupation?: string, listenerId?: string): boolean {
    if (isLoopSkippedLine(text)) return true;
    return (householdAdultSource?.() !== true || (listenerId !== undefined && !isAdultId(listenerId)))
        && (occupation === DRUNK_OCCUPATION || NPC_SILENT.has(text.trim()) || isMarkedLine(text));
}

/** 敘事裡有人向對方斟酒、敬酒、舉杯（地名「酒肆」這類不算） */
const SERVED_DRINK = /(斟|敬|飲|喝)[^，。！？]{0,3}酒|舉(了舉)?杯/;
export function isServedDrinkLine(text: string): boolean {
    return SERVED_DRINK.test(text);
}

/** 未滿 18 不能釀酒：烹飪技能對他就是「做菜」，不出酒類作品、不講釀酒句 */
export const BREW_SKILL_ID = 'cooking_brew';
const BREW_WORDS = /酒|釀|酿|醸|\bwines?\b|\bbrew/i;

/** 這個字串（作品名或台詞）是不是在講酒、釀酒 */
export function mentionsBrew(text: string): boolean {
    return BREW_WORDS.test(text);
}

/** 未成年的烹飪技能顯示名（主翻譯檔未收，暫用中文） */
export const BREWLESS_SKILL_NAME = '做菜';

export function isBrewBarred(generalId: string, skillId: string): boolean {
    return skillId === BREW_SKILL_ID && !isAdultId(generalId);
}
