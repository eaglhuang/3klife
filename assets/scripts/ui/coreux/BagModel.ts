// @spec-source → 道具系統（付費免費道具）.md §道具背包 UI；背包新畫面（PROG-2-12430）
/**
 * BagModel — 背包要畫的內容（純 TS）：分頁籤、格子、右邊說明、選武將、確認視窗。
 * 使用規則沿用 useItem／generalTargetUses，數量與規則不在這裡算。
 * Unity 對照：像 ViewModel，Layout 只負責排版。
 */
import { ITEM_CATEGORIES, ITEM_ADMISSION_TOKEN, ITEM_DIPLOMACY_LETTER, ITEM_FERTILITY, ITEM_JOB_CHANGE_ORDER, ITEM_LEGENDARY_MENTORING_TICKET, ITEM_LONGEVITY_PILL, ITEM_MERGE_TOKEN, ITEM_ORACLE_TOKEN, ITEM_PREMIUM_VITALITY_PILL, ITEM_REFRESH, ITEM_TRIAL_TICKET, ITEM_VITALITY_PILL, ITEM_WISH_SPEED_CARD, type ItemCategory } from '../../core/systems/ItemDef';
import { LONGEVITY_PILL_YEARS } from '../../core/systems/LongevityPill';
import type { ItemBagRow } from '../../core/systems/ItemBagView';
import { itemIconPath } from '../core/ItemIconArt';
import type { BagT, BagTextKey } from './BagText';

/** 能在背包裡直接用的道具 */
export const BAG_USABLE_ITEMS: readonly string[] = [ITEM_REFRESH, ITEM_FERTILITY, ITEM_LONGEVITY_PILL];

/** 不能在背包用的道具，說明要去哪用（只寫程式裡查得到實際用途的） */
const WHERE: Readonly<Record<string, BagTextKey>> = {
    [ITEM_ORACLE_TOKEN]: 'ui.bag.where.oracle',
    [ITEM_ADMISSION_TOKEN]: 'ui.bag.where.admission',
    [ITEM_JOB_CHANGE_ORDER]: 'ui.bag.where.job',
    [ITEM_VITALITY_PILL]: 'ui.bag.where.pill',
    [ITEM_PREMIUM_VITALITY_PILL]: 'ui.bag.where.pill',
    [ITEM_TRIAL_TICKET]: 'ui.bag.where.trial',
    [ITEM_DIPLOMACY_LETTER]: 'ui.bag.where.diplomacy',
    [ITEM_MERGE_TOKEN]: 'ui.bag.where.merge',
    [ITEM_LEGENDARY_MENTORING_TICKET]: 'ui.bag.where.mentoring',
    [ITEM_WISH_SPEED_CARD]: 'ui.bag.where.wishSpeed',
};

/** 分頁籤：第 0 個是全部，之後依五大分類 */
export const BAG_TABS: readonly (ItemCategory | null)[] = [null, ...ITEM_CATEGORIES];
const TAB_KEYS: readonly BagTextKey[] = ['ui.academy.ux.deck_filter_all', 'ui.bag.tab.consumable', 'ui.bag.tab.material', 'ui.bag.tab.special', 'ui.bag.tab.currency', 'ui.bag.tab.treasure'];

export interface BagGeneral { id: string; name: string; age: number }
export interface BagTile { id: string; name: string; count: number; icon: string | null; on: boolean }
export interface BagDetail {
    id: string; name: string; icon: string | null; owned: string;
    about: string; note: string; notice: string;
    use: { label: string; disabled: boolean };
}
export interface BagPickView {
    title: string; people: readonly { id: string; name: string; age: string; on: boolean }[];
    page: number; pages: number; go: { label: string; sub: string } | null; none: string;
}
export interface BagConfirmView { title: string; lines: readonly string[]; no: string; yes: string }
export interface BagView {
    title: string; sub: string; wish: string;
    tabs: readonly { label: string; on: boolean }[];
    tiles: readonly BagTile[];
    page: number; pages: number;
    empty: { title: string; sub: string; go: string } | null;
    detail: BagDetail | null;
    pick: BagPickView | null;
    confirm: BagConfirmView | null;
    /** 寶物頁籤上的圖鑑入口文字；沒有就不留位置 */
    codex?: string;
}

export function bagTab(rows: readonly ItemBagRow[], tab: number): ItemBagRow[] {
    const cat = BAG_TABS[tab] ?? null;
    return rows.filter((r) => !cat || r.category === cat);
}

export function bagTile(row: ItemBagRow, on: boolean): BagTile {
    return { id: row.itemId, name: row.name, count: row.count, icon: itemIconPath(row.itemId), on };
}

/** 右邊說明：用途一句、能不能用一句；用完的結果（notice）蓋掉第二句 */
export function bagDetail(row: ItemBagRow, notice: string, t: BagT, academyNextYear = false): BagDetail {
    const usable = BAG_USABLE_ITEMS.includes(row.itemId);
    const where = WHERE[row.itemId];
    let about: string;
    if (row.itemId === ITEM_LONGEVITY_PILL) about = t('ui.bag.about.longevity', String(LONGEVITY_PILL_YEARS));
    else if (row.itemId === ITEM_FERTILITY) about = t('ui.bag.about.fertility');
    else if (row.itemId === ITEM_REFRESH) about = t('ui.bag.about.refresh');
    else if (where) about = t(where);
    else about = t(row.category === '材料' ? 'ui.bag.about.keep' : 'ui.bag.about.other');
    // 第一年學府還不收人：先講什麼時候用得到
    if (row.itemId === ITEM_ADMISSION_TOKEN && academyNextYear) about += t('ui.bag.where.admission_next_year');
    const note = usable ? t(row.itemId === ITEM_LONGEVITY_PILL ? 'ui.bag.note.pick' : 'ui.bag.note.use') : t('ui.bag.note.cannot');
    const use = usable
        ? { label: t(row.itemId === ITEM_LONGEVITY_PILL ? 'ui.bag.pickWho' : 'ui.bag.use'), disabled: false }
        : { label: t('ui.bag.cannotUse'), disabled: true };
    return { id: row.itemId, name: row.name, icon: itemIconPath(row.itemId), owned: t('shopChoose.owned', String(row.count)), about, note, notice, use };
}

export function bagTabLabels(t: BagT, tab: number): { label: string; on: boolean }[] {
    return TAB_KEYS.map((key, i) => ({ label: t(key), on: i === tab }));
}
