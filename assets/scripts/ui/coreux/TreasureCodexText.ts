// @spec-source → 武將背包（倉庫）系統.md §E 第 10 項「寶物圖鑑」（BAG-08）
/** TreasureCodexText — 寶物圖鑑的文字（純 TS）；翻譯申請檔 i18n-requests/dc-51-treasure-codex.json 與備援表同值。 */
import { ITEM_TREASURE } from '../../core/systems/ItemDef';
import type { TreasureCodexEntry, TreasureCodexView } from '../../core/systems/TreasureCodex';
import { uxText, type UxLookup } from './UxText';

export const TREASURE_CODEX_ZH = {
    'ui.treasureCodex.entry': '寶物圖鑑 {0}/{1}',
    'ui.treasureCodex.title': '寶物圖鑑（{0}／{1}）',
    'ui.treasureCodex.got': '◆ {0}：手上有 {1} 個',
    'ui.treasureCodex.times': '紀錄內取得過 {0} 個',
    'ui.treasureCodex.no_record': '曾取得，但沒有留下取得次數',
    'ui.treasureCodex.locked': '◇ {0}：還沒拿到過',
    'ui.treasureCodex.how.ITEM_TREASURE': '打勝仗有機會拿到，無期徒刑的俘虜也可能交出。',
    'common.close': '關閉',
} as const;

/** 有查得到取得管道的寶物才寫；新寶物沒列就不寫 */
const HOW: Readonly<Record<string, keyof typeof TREASURE_CODEX_ZH>> = {
    [ITEM_TREASURE]: 'ui.treasureCodex.how.ITEM_TREASURE',
};

export function treasureCodexEntryLabel(view: TreasureCodexView, lookup?: UxLookup): string {
    return uxText(TREASURE_CODEX_ZH, lookup)('ui.treasureCodex.entry', String(view.obtainedCount), String(view.totalCount));
}

function entryLines(entry: TreasureCodexEntry, lookup?: UxLookup): string[] {
    const t = uxText(TREASURE_CODEX_ZH, lookup);
    const key = `item.name.${entry.itemId}`;
    const found = lookup?.(key);
    const name = found && found !== key ? found : entry.name;
    const head = entry.obtained ? t('ui.treasureCodex.got', name, String(entry.owned)) : t('ui.treasureCodex.locked', name);
    const times = !entry.obtained ? [] : [entry.totalAcquired > 0 ? t('ui.treasureCodex.times', String(entry.totalAcquired)) : t('ui.treasureCodex.no_record')];
    const how = HOW[entry.itemId];
    return [head, ...times, ...(how ? [t(how)] : [])];
}

export function treasureCodexText(view: TreasureCodexView, lookup?: UxLookup): { title: string; body: string } {
    const t = uxText(TREASURE_CODEX_ZH, lookup);
    return {
        title: t('ui.treasureCodex.title', String(view.obtainedCount), String(view.totalCount)),
        body: view.entries.map((entry) => entryLines(entry, lookup).join('\n')).join('\n\n'),
    };
}
