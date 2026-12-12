/**
 * BattleLogLines — 戰報行的純邏輯整理（戰報可讀性 12/12 盤點 #4/#5/#6，不含顯示）
 *
 * - 連續兩行完全相同：合併成一行並加「 ×N」（四語系共用符號，不需翻譯鍵）。
 * - 單行過長：依字寬截斷並加「…」，避免窄版面一行佔 2～3 行。
 * 只整理文字，不碰戰場規則與數值。
 */

/** 單行寬度上限：全形字算 2、半形字算 1；120 約等於 60 個中日文字或 120 個英文字母 */
export const BATTLE_LOG_MAX_WIDTH = 120;

const REPEAT_SUFFIX = /^([\s\S]*) ×(\d+)$/;

/** 字元寬度：全形（CJK、全形符號）2，其餘 1 */
export function logCharWidth(ch: string): number {
    const code = ch.codePointAt(0) ?? 0;
    const wide = (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf)
        || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff)
        || (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff00 && code <= 0xff60)
        || (code >= 0xffe0 && code <= 0xffe6) || code >= 0x20000;
    return wide ? 2 : 1;
}

/** 超過寬度上限就截斷並補「…」（結果寬度不超過上限）；未超過原樣回傳 */
export function clampLogLine(text: string, maxWidth = BATTLE_LOG_MAX_WIDTH): string {
    const chars = Array.from(text);
    let total = 0;
    for (const ch of chars) total += logCharWidth(ch);
    if (total <= maxWidth) return text;
    let width = 0;
    let out = '';
    for (const ch of chars) {
        const w = logCharWidth(ch);
        if (width + w > maxWidth - 1) break;
        width += w;
        out += ch;
    }
    return `${out.trimEnd()}…`;
}

/**
 * 把新行加進行列表：與最後一行相同（含已有 ×N 標記）就改成 ×(N+1)，否則 push。
 * 回傳 true 表示是合併而非新增。
 */
export function pushLogLine(lines: string[], text: string, maxWidth = BATTLE_LOG_MAX_WIDTH): boolean {
    const line = clampLogLine(text, maxWidth);
    const last = lines.length > 0 ? lines[lines.length - 1] : undefined;
    if (last !== undefined) {
        const m = REPEAT_SUFFIX.exec(last);
        const base = m ? m[1] : last;
        const count = m ? Number(m[2]) : 1;
        if (base === line) {
            lines[lines.length - 1] = `${base} ×${count + 1}`;
            return true;
        }
    }
    lines.push(line);
    return false;
}
