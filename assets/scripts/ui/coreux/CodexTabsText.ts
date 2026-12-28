// @spec-source → 武將背包（倉庫）系統.md §E 第 10 項「寶物圖鑑」（BAG-08）：信物、裝備、名產分頁
/** CodexTabsText — 圖鑑四個分頁的文字（純 TS）；新字在 i18n-requests/dc-55-codex-tabs.json。 */
import type { GearCodexEntry, GoodsCodexEntry } from '../../core/systems/CodexCollections';
import type { TreasureCodexView } from '../../core/systems/TreasureCodex';
import { shownIds } from '../../shared/collection/KeepsakeShelfData';
import { keepsakeShelfText, SHELF, type KeepsakeFacts } from './KeepsakeShelf';
import { TREASURE_CODEX_ZH, treasureCodexText } from './TreasureCodexText';
import { uxText, type UxLookup } from './UxText';

export const CODEX_TABS_ZH = {
    'ui.bag.tab.treasure': '寶物',
    'ui.codexTabs.keepsake': '信物',
    'ui.general.ux.tab_gear': '裝備',
    'ui.codexTabs.goods': '名產',
    'ui.codexTabs.title': '{0}圖鑑（{1}／{2}）',
    'ui.bag.prev': '上一頁',
    'ui.bag.next': '下一頁',
    'ui.codexTabs.gear.got': '◆ {0}：手上有 {1} 件',
    'ui.codexTabs.gear.none': '◇ {0}：目前沒有',
    'ui.codexTabs.gear.note': '這一頁只看目前持有的裝備，沒有「曾經拿過」的紀錄。',
    'ui.codexTabs.goods.none': '◇ {0}：手上沒有，也沒有取得紀錄',
    'ui.codexTabs.goods.origin': '產地：{0}',
    'ui.codexTabs.goods.more': '{0}等 {1} 城',
    'ui.codexTabs.goods.practice': '取得方式：到生活圈練「{0}」，成功或打平得 {1} 件。',
    'ui.codexTabs.goods.market': '市集看板有人掛賣時，也能用銀兩買。',
} as const;

/** 產地最多列幾城 */
const CITY_LIMIT = 4;

export interface CodexExtras {
    keepsake: KeepsakeFacts;
    /** 收藏庫裡已寫進存檔的件：拿過就不收回 */
    collected?: readonly string[];
    gear: readonly GearCodexEntry[];
    goods: readonly GoodsCodexEntry[];
}

export interface CodexTab {
    id: 'treasure' | 'keepsake' | 'gear' | 'goods';
    label: string;
    title: string;
    /** 一筆一段，段內用換行 */
    blocks: string[];
}

/** 裝備目前全庫沒有任何取得來源（送裁中）：一整頁拿不到會像壞掉，裁定前不顯示 */
export const SHOW_GEAR_TAB = false;

export function codexTabs(codex: TreasureCodexView, extras: CodexExtras, lookup?: UxLookup): CodexTab[] {
    const t = uxText(CODEX_TABS_ZH, lookup);
    /** 查得到翻譯才用，否則回空字串 */
    const found = (key: string): string => {
        const value = lookup?.(key);
        return value && value !== key ? value : '';
    };
    const title = (label: string, got: number, total: number): string => t('ui.codexTabs.title', label, String(got), String(total));

    const treasure = treasureCodexText(codex, lookup);

    const keepsake = keepsakeShelfText(extras.keepsake, lookup, extras.collected);
    const keepsakeLabel = t('ui.codexTabs.keepsake');
    const keepsakeGot = shownIds(extras.keepsake, extras.collected).size;

    const gearLabel = t('ui.general.ux.tab_gear');
    // 同一欄位（武器、防具…）的品項排成一段
    const bySlot = new Map<string, string[]>();
    for (const entry of extras.gear) {
        const name = found(entry.nameKey) || entry.name;
        const slot = entry.id.split('_')[1];
        const line = entry.owned > 0 ? t('ui.codexTabs.gear.got', name, String(entry.owned)) : t('ui.codexTabs.gear.none', name);
        bySlot.set(slot, [...(bySlot.get(slot) ?? []), line]);
    }
    const gear = Array.from(bySlot.values(), (lines) => lines.join('\n'));

    const goodsLabel = t('ui.codexTabs.goods');
    const own = uxText(TREASURE_CODEX_ZH, lookup);
    const goods = extras.goods.map((entry) => {
        const name = found(`item.name.${entry.itemId}`) || entry.name;
        const lines = [entry.obtained ? own('ui.treasureCodex.got', name, String(entry.owned)) : t('ui.codexTabs.goods.none', name)];
        if (entry.totalAcquired > 0) lines.push(own('ui.treasureCodex.times', String(entry.totalAcquired)));
        const names = entry.cities.slice(0, CITY_LIMIT)
            .map((city) => found(`ui.cityHub.name.${city.id}`) || found(`world.city.${city.id}`) || city.name).join('、');
        lines.push(t('ui.codexTabs.goods.origin', entry.cities.length > CITY_LIMIT ? t('ui.codexTabs.goods.more', names, String(entry.cities.length)) : names));
        if (!entry.obtained) {
            const skill = entry.practice ? found(`life.skill.${entry.practice.skillId}`) : '';
            if (entry.practice && skill) lines.push(t('ui.codexTabs.goods.practice', skill, String(entry.practice.count)));
            lines.push(t('ui.codexTabs.goods.market'));
        }
        return lines.join('\n');
    });

    const tabs: CodexTab[] = [
        { id: 'treasure', label: t('ui.bag.tab.treasure'), title: treasure.title, blocks: treasure.body.split('\n\n') },
        {
            id: 'keepsake', label: keepsakeLabel, title: title(keepsakeLabel, keepsakeGot, SHELF.length),
            // 收藏庫的內文最後一行是「試看版」說明
            blocks: keepsake.body.split('\n'),
        },
        {
            id: 'gear', label: gearLabel, title: title(gearLabel, extras.gear.filter((e) => e.owned > 0).length, extras.gear.length),
            blocks: [t('ui.codexTabs.gear.note'), ...gear],
        },
        { id: 'goods', label: goodsLabel, title: title(goodsLabel, extras.goods.filter((e) => e.obtained).length, extras.goods.length), blocks: goods },
    ];
    return tabs.filter((tab) => SHOW_GEAR_TAB || tab.id !== 'gear');
}

