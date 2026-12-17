// @spec-source → 道場總覽（總 PM 12/17 16:00 改版：一列一個道場）
/**
 * DojoOverviewText — 道場總覽的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12295-dojo-overview.json 與這張表同值（測試會比對）。
 * 不是 ui.dojo 開頭的是沿用的既有文字。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const DOJO_OVERVIEW_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.more.item.dojo': '道場總覽',
    'ui.dojo.sub': '傳承者開的道場，點一下進去看',
    'ui.dojo.row.name': '{0}道場',
    'ui.dojo.row.disciples': '{0} 位弟子',
    'ui.dojo.row.rarity': '最高 {0}',
    'ui.dojo.rarity.common': '普通',
    'ui.dojo.rarity.rare': '稀有',
    'ui.dojo.rarity.epic': '史詩',
    'ui.dojo.rarity.legendary': '傳說',
    'ui.dojo.rarity.mythic': '神話',
    'ui.dojo.empty': '還沒有道場。收集英靈卡、由傳承者開門收徒，就會出現在這裡。',
    'ui.dojo.go': '去學府',
} as const);

export type DojoOverviewTextKey = keyof typeof DOJO_OVERVIEW_TEXT;
export type DojoOverviewT = UxT<DojoOverviewTextKey>;

export function dojoOverviewText(lookup?: UxLookup): DojoOverviewT {
    return uxText(DOJO_OVERVIEW_TEXT, lookup);
}
