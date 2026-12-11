// @spec-source → 轉蛋系統.md §B-1 雙池分工敘事、§雙池定位導覽（GCH-10）、§死亡傳承提示（PROG-2-0563）
/**
 * GachaPoolGuide — 雙池定位文案與死亡傳承提示（純邏輯，不依賴 cc）
 *
 * - 名將池明示「血統種子」，支援卡池明示「培育深度」，降低新手把支援卡誤認成可上陣角色。
 * - 名將詳情提示「死亡後會留下英靈卡與虎符卡」，但明確說明不會在抽卡結果中掉落。
 * - 只提供文案，畫面（卡池頁、新手引導、詳情頁）由 UI 端引用。
 *
 * Unity 對照：像 Localization 表的 key → 字串，UI 只讀字串、不自己拼。
 */

export const GENERAL_POOL_GUIDE = '三國名將池：血統種子（抽到的名將可直接培養與上陣）';
export const SUPPORT_POOL_GUIDE = '支援卡池：培育深度（抽到的教官用於培育，不可上陣）';
export const DEATH_LEGACY_HINT = '死亡後會留下英靈卡與虎符卡；這些遺產不會在抽卡結果中掉落。';

/**
 * 保底進度文字（PROG-2-11143 / T11）：純函式，不依賴 cc。
 *
 * 四種狀態：剛開始或中途（進度＋再抽幾次）、臨界（差 1 抽，下一抽必出）、剛出貨歸零（justHit）。
 * 各池的計數由各池自己的保底狀態給入，這裡不做任何跨池合併。
 * 數字與機率不在這裡算，只把既有保底計數寫成白話。
 */

/** 查表函式：查不到時回 undefined 或鍵本身，都會改用內建繁中保底句 */
export type GachaPityLookup = (key: string) => string | undefined;

/** 內建繁中保底句；四語系分檔 assets/resources/i18n/parts/T11.*.json 與這裡同鍵 */
export const GACHA_PITY_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.gacha.pity.progress': '保底進度 {0} / {1}：再抽 {2} 次必出 {3}',
    'ui.gacha.pity.next': '保底進度 {0} / {1}：下一抽必出 {2}',
    'ui.gacha.pity.reset': '已出 {0}，保底進度歸零：再抽 {1} 次必出 {0}',
    'ui.gacha.pity.target.ssr': 'SSR',
    'ui.gacha.pity.target.sr_up': 'SR 以上',
    'ui.gacha.destiny.progress': '👑 天命值 {0} / {1}：再抽 {2} 次可兌換限定 SSR（與小保底分開算）',
    'ui.gacha.destiny.ready': '👑 天命值已滿：可到天命商店兌換限定 SSR',
};

export interface GachaPityProgressInput {
    /** 目前累計（小保底為距上次必出的抽數；限定池為天命值） */
    current: number;
    /** 門檻（小保底為必出抽數；限定池為天命值上限） */
    max: number;
    /** 保底目標稀有度，已是畫面文字（SSR／SR 以上）；由 gachaPityTargetKey 決定 */
    targetKey: 'ui.gacha.pity.target.ssr' | 'ui.gacha.pity.target.sr_up';
    /** 剛出貨、計數剛歸零（畫面在出貨後才為 true） */
    justHit?: boolean;
}

/** 小保底的目標稀有度：與十連小字同一套規則（SR 系進度條寫 SR 以上，其餘寫 SSR） */
export function gachaPityTargetKey(label: string | undefined): GachaPityProgressInput['targetKey'] {
    return /^SR/.test(label ?? '') ? 'ui.gacha.pity.target.sr_up' : 'ui.gacha.pity.target.ssr';
}

function pityText(lookup: GachaPityLookup | undefined, key: string, ...args: (string | number)[]): string {
    const localized = lookup?.(key);
    const template = localized && localized !== key ? localized : (GACHA_PITY_FALLBACK_ZH_TW[key] ?? key);
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 小保底進度一行文字；max 不為正數時回空字串（畫面隱藏） */
export function pityProgressLine(input: GachaPityProgressInput, lookup?: GachaPityLookup): string {
    if (!(input.max > 0)) return '';
    const current = Math.min(input.max, Math.max(0, Math.floor(input.current)));
    const remaining = input.max - current;
    const target = pityText(lookup, input.targetKey);
    if (input.justHit) return pityText(lookup, 'ui.gacha.pity.reset', target, input.max);
    if (remaining <= 1) return pityText(lookup, 'ui.gacha.pity.next', current, input.max, target);
    return pityText(lookup, 'ui.gacha.pity.progress', current, input.max, remaining, target);
}

/** 限定池天命值一行文字；滿額時改寫可兌換 */
export function destinyProgressLine(current: number, max: number, lookup?: GachaPityLookup): string {
    if (!(max > 0)) return '';
    const cur = Math.min(max, Math.max(0, Math.floor(current)));
    if (cur >= max) return pityText(lookup, 'ui.gacha.destiny.ready');
    return pityText(lookup, 'ui.gacha.destiny.progress', cur, max, max - cur);
}
