/**
 * MoraleUnrestWarning — 民心預警的純邏輯（只給畫面看，不改任何規則、不寫存檔）。
 * 門檻與季數在 data/morale-unrest-warning.json（暫定，民變規則尚未裁定）。
 */
export interface MoraleUnrestRule { threshold: number; unrestSeasons: number; warnAtSeasons: number }

export interface MoraleUnrestView {
    level: 'low' | 'warn' | 'due';
    morale: number;
    /** 連續低於門檻的季數；沒有歷季紀錄就是 null */
    streak: number | null;
    /** 再幾季會出事；不知道連續季數就是 null */
    seasonsLeft: number | null;
    threshold: number;
    /** 用假資料試看 */
    demo: boolean;
}

/** 由舊到新的歷季末民心，算最後面連續幾季低於門檻；沒有紀錄回 null */
export function lowMoraleStreakOf(history: readonly number[] | null | undefined, threshold: number): number | null {
    if (!history || history.length === 0) return null;
    let n = 0;
    for (let i = history.length - 1; i >= 0 && history[i] < threshold; i--) n++;
    return n;
}

/** 民心沒低於門檻回 null（畫面照舊） */
export function moraleUnrestViewOf(
    morale: number | null, history: readonly number[] | null | undefined, rule: MoraleUnrestRule, demo = false,
): MoraleUnrestView | null {
    if (morale === null || !(morale < rule.threshold)) return null;
    const streak = lowMoraleStreakOf(history, rule.threshold);
    const level = streak === null || streak < rule.warnAtSeasons ? 'low' : streak < rule.unrestSeasons ? 'warn' : 'due';
    const seasonsLeft = streak === null ? null : Math.max(0, rule.unrestSeasons - streak);
    return { level, morale, streak, seasonsLeft, threshold: rule.threshold, demo };
}

/** 只有預覽版：?moraleWarn=1 開；?moraleWarnDemo=1 用假資料看第 2 季警告 */
export function moraleWarnMode(isPreview: boolean, search: string | null | undefined): 'off' | 'on' | 'demo' {
    if (isPreview !== true) return 'off';
    if (/(?:^|[?&])moraleWarnDemo=1(?:&|$)/.test(search ?? '')) return 'demo';
    return /(?:^|[?&])moraleWarn=1(?:&|$)/.test(search ?? '') ? 'on' : 'off';
}
