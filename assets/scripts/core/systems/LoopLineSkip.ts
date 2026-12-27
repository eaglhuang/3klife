// @spec-source → 總PM：「每天這個時辰」的台詞先略過、不刪（docs/reports/loop-text-audit.md 第一節，cloud/B-intel）
/**
 * LoopLineSkip — 寫成「每天同一時辰」的台詞，所有年份、所有存檔都略過。
 * 重複的是整個三國時代，不是每一天。名單在 resources/data/loop-skip-lines.json；原句留在原檔，重寫後從名單拿掉。
 * 台詞的出口不要直接查這裡，一律走 AdultGate.isLineBlockedFor／isNpcLineBlocked。
 */
import skipData from '../../../resources/data/loop-skip-lines.json';

const SOURCES = skipData.sources as Record<string, Record<string, string[]>>;
const LINES = new Set<string>();
Object.keys(SOURCES).forEach((source) => Object.keys(SOURCES[source]).forEach((locale) => {
    SOURCES[source][locale].forEach((line) => LINES.add(line));
}));

export function isLoopSkippedLine(text: string): boolean {
    return LINES.has(text.trim());
}
