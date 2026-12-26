/**
 * BattleLogRetranslate — 戰報行的「鍵＋參數」來源，語系切換時重新翻譯已在畫面上的行（純邏輯，不依賴 cc）。
 *
 * 戰報行原本是定稿字串；改用 appendTr 的行會另存一份來源（鍵、繁中預設、參數），
 * 語系變更時用同一組來源重譯，並保留行尾的 ×N 重複標記。
 * 沒有來源的行（數字、玩家輸入等）原樣保留。
 */

export interface LogLineSource {
    readonly key: string;
    readonly fallback: string;
    readonly args: readonly (string | number)[];
}

export type LogTranslate = (key: string, fallback: string, ...args: (string | number)[]) => string;

const REPEAT_TAIL = / ×\d+$/;

/**
 * 依來源重譯 lines（原地修改）。srcs 與 lines 逐格對齊；回傳是否有行被改動。
 */
export function retranslateLogLines(
    lines: string[],
    srcs: readonly (LogLineSource | null)[],
    tr: LogTranslate,
): boolean {
    let changed = false;
    const n = Math.min(lines.length, srcs.length);
    for (let i = 0; i < n; i++) {
        const src = srcs[i];
        if (!src) continue;
        const tail = REPEAT_TAIL.exec(lines[i]);
        const next = tr(src.key, src.fallback, ...src.args) + (tail ? tail[0] : '');
        if (next !== lines[i]) {
            lines[i] = next;
            changed = true;
        }
    }
    return changed;
}
