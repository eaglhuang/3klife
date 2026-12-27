// @spec-source → 總PM：「你就是主角吧？」這類台詞第一年先略過、不刪（docs/patches/first-year-text-age-1228b.md 第 3 項）
/**
 * FirstYearLineSkip — 第一年新流程存檔略過的台詞（稱對方「主角」、打破第四面牆）。
 * 名單在 resources/data/first-year-skip-lines.json；原句留在原檔，舊存檔與第二年起照播。
 * 台詞的出口不要直接查這裡，一律走 AdultGate.isLineBlockedFor。
 */
import skipData from '../../../resources/data/first-year-skip-lines.json';

const SOURCES = skipData.sources as Record<string, Record<string, string[]>>;
const LINES = new Set<string>();
Object.keys(SOURCES).forEach((source) => Object.keys(SOURCES[source]).forEach((locale) => {
    SOURCES[source][locale].forEach((line) => LINES.add(line));
}));

let firstYearSource: (() => boolean) | null = null;

/** GameSession 啟動時掛上；沒掛＝不略過 */
export function setFirstYearLineSkipSource(source: (() => boolean) | null): void {
    firstYearSource = source;
}

/** 現在是不是第一年新流程存檔（呼叫端決定要不要改用通用句） */
export function isFirstYearLineSkipActive(): boolean {
    return firstYearSource?.() === true;
}

export function isFirstYearSkippedLine(text: string): boolean {
    return isFirstYearLineSkipActive() && LINES.has(text.trim());
}
