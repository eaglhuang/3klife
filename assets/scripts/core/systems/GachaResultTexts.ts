/**
 * GachaResultTexts — 單頁招募結果的文字與「新／重複」標記（PROG-2-12392）。純邏輯，不依賴 cc。
 *
 * 文字走翻譯 ID，缺譯時用這裡的繁中保底（申請檔 i18n-requests/PROG-2-12392-single-page.json）。
 */

export const GACHA_RESULT_TEXT_ZH_TW = {
    'ui.gacha.result.title': '招募結果',
    'ui.gacha.result.count_new': '新武將 {0} 位',
    'ui.gacha.result.count_dup': '重複 {0} 位',
    'ui.gacha.result.badge_new': '新',
    'ui.gacha.result.badge_dup': '重複',
    'ui.gacha.result.tap_hint': '點「新」武將的頭像，聽他說話',
    'ui.gacha.result.back_lobby': '回大廳',
    'ui.gacha.result.repull_ten': '再抽十連',
    'ui.gacha.result.repull_cost': '花 {0}｜剩 {1}',
    'ui.gacha.result.view_star_up': '看升星',
    'ui.gacha.result.unsummoned': '未召喚',
    'ui.gacha.result.enter_lobby': '進入大廳',
    'ui.gacha.result.repull_once': '再{0}一次',
    'ui.gacha.result.summary': '{0}結果 ({1}/{2})',
    'ui.gacha.result.summary_top': '· 最高 {0} {1}',
    'ui.gacha.result.hero_none': '絕世名將',
    'ui.gacha.result.hero_desc_default': '名揚四海 · 天下歸心',
    'ui.gacha.result.hero_desc_fallback': '義薄雲天 · 威震華夏 · 萬世流芳',
    'ui.gacha.result.ssr_debut': '{0} · 絕世登場',
    'ui.gacha.err.history': '讀取紀錄失敗',
    'ui.gacha.err.gold': '黃金召喚失敗',
    'ui.gacha.err.tickets': '召喚券失敗',
    'ui.gacha.err.heroine': '紅顏池召喚失敗',
    'ui.gacha.err.mentor': '支援卡召喚失敗',
    'ui.gacha.err.limited': '限定池召喚失敗',
    'ui.gacha.err.hero': '單機轉蛋失敗',
} as const;

export type GachaResultTextKey = keyof typeof GACHA_RESULT_TEXT_ZH_TW;
export type Translate = (key: string, ...args: string[]) => string;

/** 查翻譯；缺譯（回傳 key 本身或空字串）時用繁中保底 */
export function gachaResultText(t: Translate | undefined, key: GachaResultTextKey, ...args: string[]): string {
    const text = t?.(key, ...args);
    if (text && text !== key) return text;
    return GACHA_RESULT_TEXT_ZH_TW[key].replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? '');
}

export type GachaResultBadge = 'new' | 'dup';

/** 每張卡是新是重複；同一批抽到同一位新武將兩張時，第二張起算重複。newIds 為 null（支援卡、宿命池）時不標。 */
export function gachaResultBadges(ids: readonly string[], newIds: ReadonlySet<string> | null): GachaResultBadge[] | null {
    if (!newIds) return null;
    const seen = new Set<string>();
    return ids.map((id) => {
        const fresh = newIds.has(id) && !seen.has(id);
        seen.add(id);
        return fresh ? 'new' : 'dup';
    });
}

/** 標題列：招募結果　新武將 9 位　重複 1 位（數量是 0 的不寫） */
export function gachaResultTitle(t: Translate | undefined, badges: readonly GachaResultBadge[]): string {
    const fresh = badges.filter((badge) => badge === 'new').length;
    const dup = badges.length - fresh;
    const parts = [gachaResultText(t, 'ui.gacha.result.title')];
    if (fresh > 0) parts.push(gachaResultText(t, 'ui.gacha.result.count_new', String(fresh)));
    if (dup > 0) parts.push(gachaResultText(t, 'ui.gacha.result.count_dup', String(dup)));
    return parts.join('　');
}
