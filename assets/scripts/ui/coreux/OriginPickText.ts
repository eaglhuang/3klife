// @spec-source → 選地區、選出身新畫面（總 PM 2026-12-17 審過 core-ux6 第 1～5 頁）
/**
 * OriginPickText — 選地區、選出身畫面的繁中備援表。正式文字以四語系檔為準；
 * 新鍵的申請檔 i18n-requests/PROG-2-12295-origin-region.json 與此同值。各州介紹與出身台詞來自 origin-region-copy.json。
 */
import copyRaw from '../../../resources/data/origin/origin-region-copy.json';
import { uxText, type UxLookup } from './UxText';

export interface OriginRegionCopy {
    readonly regions: Readonly<Record<string, { intro: string; famous: string; scene: string; special: string; trouble: string; play: string }>>;
    readonly origins: Readonly<Record<string, { scene: string; picker: string; line: string; line2?: string; intro?: string; slip?: string }>>;
}

export const ORIGIN_REGION_COPY: OriginRegionCopy = copyRaw as OriginRegionCopy;

const FLOW_TEXT: Record<string, string> = {
    'ui.origin.flow.title': '你是在哪裡醒來的？',
    'ui.origin.flow.step1': '第 1 步，共 2 步．選你的根據地',
    'ui.origin.flow.title2': '醒來時，你說你是誰？',
    'ui.origin.flow.step2': '第 2 步，共 2 步．選一個身分',
    'ui.origin.flow.settle': '就在{0}落腳',
    'ui.origin.flow.local': '本地多',
    'ui.origin.flow.reselect': '重選地區',
    'ui.origin.flow.famous': '出名的是{0}',
    'ui.origin.flow.cover': '露餡風險 {0}',
    'ui.origin.flow.gift': '身上帶著：{0}',
    'ui.origin.flow.gift_silver': '銀兩 {0}',
    'ui.origin.flow.gift_items': '道具 {0} 件',
    'ui.origin.flow.say_as': '就說是{0}',
    'ui.origin.flow.confirm_title': '就說是{0}？',
    'ui.origin.flow.confirm_line1': '根據地在{0}，出身是{1}。',
    'ui.origin.flow.confirm_line2': '選了就不能改。',
    'ui.origin.flow.no': '再想想',
    'ui.origin.flow.yes': '就這樣',
    'ui.origin.flow.prev': '上一州',
    'ui.origin.flow.next': '下一州',
};

export type OriginPickT = (key: string, ...args: string[]) => string;

/** 出身選擇的人名與開場白，跟開局畫面 ui.origin.opening.* 是同一個人同一句；自己的鍵沒有時改查那一邊 */
const OPENING_ID: Readonly<Record<string, string>> = { teacher: 'scholar' };

function openingAlias(key: string): string | null {
    const m = /^ui\.origin\.([a-z-]+)\.(picker|line)$/.exec(key);
    if (!m) return null;
    const id = OPENING_ID[m[1]] ?? m[1].replace(/-/g, '_');
    return `ui.origin.opening.${id}.${m[2] === 'picker' ? 'npc' : 'find1'}`;
}

const BIRTH_KEY = /^ui\.origin\.region\.[a-z]+\.(special|trouble|play)$/;

/**
 * 查表順序：四語系檔 → 本檔備援 → 各州／出身文案檔 → 原鍵（缺譯顯示中文，不顯示鍵）。
 * 例外：出生城三行介紹。birthReady 回 false（目前語系還沒翻）就回空字串，畫面維持原本的介紹，不露繁中。
 */
export function originPickText(lookup?: UxLookup, birthReady?: (key: string) => boolean): OriginPickT {
    const flow = uxText(FLOW_TEXT, lookup);
    return (key, ...args) => {
        if (key in FLOW_TEXT) return flow(key, ...args);
        if (birthReady && BIRTH_KEY.test(key) && !birthReady(key)) return '';
        const found = lookup ? lookup(key, ...args) : key;
        if (found && found !== key) return found;
        const alias = openingAlias(key);
        if (alias && lookup) {
            const shared = lookup(alias, ...args);
            if (shared && shared !== alias) return shared;
        }
        const fallback = copyFallback(key);
        return (fallback ?? key).replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
    };
}

function copyFallback(key: string): string | null {
    let m = /^ui\.origin\.region\.([a-z]+)\.(intro|famous|special|trouble|play)$/.exec(key);
    if (m) return ORIGIN_REGION_COPY.regions[m[1]]?.[m[2] as 'intro' | 'famous' | 'special' | 'trouble' | 'play'] ?? null;
    m = /^ui\.origin\.([a-z-]+)\.(picker|line)$/.exec(key);
    if (m) return ORIGIN_REGION_COPY.origins[m[1]]?.[m[2] as 'picker' | 'line'] ?? null;
    return null;
}
