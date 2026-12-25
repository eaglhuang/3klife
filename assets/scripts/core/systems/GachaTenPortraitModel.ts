/**
 * GachaTenPortraitModel — pure rules of the portrait ten-pull result page: subtitle, light colour
 * and the two confirm dialogs. No cc dependency.
 *
 * Texts go through translation keys with these zh-TW fallbacks
 * (request file i18n-requests/gacha-ten-portrait-1224.json).
 */

export const GACHA_TEN_TEXT_ZH_TW = {
    'ui.gacha.ten.subtitle': '十連全收結果',
    'ui.gacha.ten.subtitle_single': '召喚結果',
    'ui.gacha.ten.top': '{0}・最高 {1}',
    'ui.gacha.ten.reroll_title': '要重轉嗎？',
    'ui.gacha.ten.reroll_message': '這批 {0} 位會全部換掉',
    'ui.gacha.ten.reroll_warning': '包含 {0} {1}，換掉後無法找回',
    'ui.gacha.ten.reroll_keep': '保留 {0} {1}',
    'ui.gacha.ten.reroll_no': '不重轉',
    'ui.gacha.ten.reroll_new': '換一批新的 {0} 位',
    'ui.gacha.ten.reroll_yes': '重轉',
    'ui.gacha.ten.reroll_foot': '重轉免費，不限次數',
    'ui.gacha.ten.leave_title': '收下並離開？',
    'ui.gacha.ten.leave_message': '這批 {0} 位會全部收下',
    'ui.gacha.ten.leave_warning': '離開後就不能再重轉',
    'ui.gacha.ten.leave_stay': '留在這裡看',
    'ui.gacha.ten.leave_no': '再看一下',
    'ui.gacha.ten.leave_go': '回到遊戲',
    'ui.gacha.ten.leave_yes': '收下離開',
} as const;

export type GachaTenTextKey = keyof typeof GACHA_TEN_TEXT_ZH_TW;
export type GachaTenTranslate = (key: string, ...args: string[]) => string;

export function gachaTenText(t: GachaTenTranslate | undefined, key: GachaTenTextKey, ...args: string[]): string {
    const text = t?.(key, ...args);
    if (text && text !== key) return text;
    return GACHA_TEN_TEXT_ZH_TW[key].replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? '');
}

/** A batch whose best is R or N is not worth boasting about: silver light and no "top" wording */
export function isPlainBatch(topLabel: string): boolean {
    return topLabel === 'R' || topLabel === 'N' || topLabel === '';
}

export function gachaTenSubtitle(t: GachaTenTranslate | undefined, count: number, topLabel: string): string {
    const base = gachaTenText(t, count > 1 ? 'ui.gacha.ten.subtitle' : 'ui.gacha.ten.subtitle_single');
    return isPlainBatch(topLabel) ? base : gachaTenText(t, 'ui.gacha.ten.top', base, topLabel);
}

export interface GachaTenConfirmSide {
    readonly caption: string;
    /** Button word as key plus fallback: the shared button translates it itself */
    readonly button: { readonly key: GachaTenTextKey; readonly zhTW: string };
}

export interface GachaTenConfirm {
    readonly title: string;
    readonly message: string;
    readonly warning: string;
    /** Left, the safe choice */
    readonly no: GachaTenConfirmSide;
    /** Right, goes ahead */
    readonly yes: GachaTenConfirmSide;
    readonly foot: string;
}

function buttonText(key: GachaTenTextKey): GachaTenConfirmSide['button'] {
    return { key, zhTW: GACHA_TEN_TEXT_ZH_TW[key] };
}

export function rerollConfirm(t: GachaTenTranslate | undefined, count: number, topLabel: string, topName: string): GachaTenConfirm {
    const tx = (key: GachaTenTextKey, ...args: string[]): string => gachaTenText(t, key, ...args);
    return {
        title: tx('ui.gacha.ten.reroll_title'),
        message: tx('ui.gacha.ten.reroll_message', String(count)),
        warning: tx('ui.gacha.ten.reroll_warning', topLabel, topName),
        no: { caption: tx('ui.gacha.ten.reroll_keep', topLabel, topName), button: buttonText('ui.gacha.ten.reroll_no') },
        yes: { caption: tx('ui.gacha.ten.reroll_new', String(count)), button: buttonText('ui.gacha.ten.reroll_yes') },
        foot: tx('ui.gacha.ten.reroll_foot'),
    };
}

/** `freeReroll`: leaving gives up the free rerolls, so say so */
export function leaveConfirm(t: GachaTenTranslate | undefined, count: number, freeReroll: boolean): GachaTenConfirm {
    const tx = (key: GachaTenTextKey, ...args: string[]): string => gachaTenText(t, key, ...args);
    return {
        title: tx('ui.gacha.ten.leave_title'),
        message: tx('ui.gacha.ten.leave_message', String(count)),
        warning: freeReroll ? tx('ui.gacha.ten.leave_warning') : '',
        no: { caption: tx('ui.gacha.ten.leave_stay'), button: buttonText('ui.gacha.ten.leave_no') },
        yes: { caption: tx('ui.gacha.ten.leave_go'), button: buttonText('ui.gacha.ten.leave_yes') },
        foot: '',
    };
}
