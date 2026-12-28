// @spec-source → 羈絆收藏懷念館總規格（1226）第二部收藏庫（規格檔不在本倉）；7 件清單與名稱為暫定（resources/data/keepsake-shelf.provisional.json）
/**
 * KeepsakeShelfData — 信物收藏庫（7 件）的純資料與規則（不 import cc）。
 *
 * - 清單只有一份：resources/data/keepsake-shelf.provisional.json（id、名稱、取得方式、來歷句）。
 * - 取得條件（CONDITIONS）照現有紀錄現算；一旦寫進收藏（collectionState.unlocked）就不收回。
 * - 寫入走既有 COL 框架（collection.unlock）；不新增存檔欄位，不發獎勵、加成為 0、不進戰鬥。
 * - 旗標（預覽＋?keepsake=1）由呼叫端傳入；本檔不讀網址。
 */
import shelfJson from '../../../resources/data/keepsake-shelf.provisional.json';
import { type CollectionDefV1, type CollectionStateV1 } from './CollectionRules';
import { buildKeepsakeCollections, planKeepsakeUnlocks, type KeepsakeThemeDef, type KeepsakeUnlockWrite } from './KeepsakeCollection';

/** 只有預覽建置（呼叫端傳入）且網址帶 keepsake=1 才開；其餘一律關 */
export function keepsakeShelfEnabled(preview: boolean, search = ''): boolean {
    return preview && /[?&]keepsake=1(&|#|$)/.test(search);
}

export interface KeepsakeFacts {
    readonly anyWin: boolean;
    /** 結過義（含後來割袍的） */
    readonly sworn: boolean;
    /** 最近一次結業的評級；沒結業過是 null */
    readonly grade: string | null;
    readonly outing: boolean;
    readonly worked: boolean;
    readonly traded: boolean;
}

export const KEEPSAKE_SHELF_ID = 'keepsake_shelf';

interface RawItem { id: string; nameKey: string; nameZh: string; howKey: string; howZh: string; storyKey: string; storyZh: string }
export interface KeepsakeShelfItem extends RawItem { readonly owned: (f: KeepsakeFacts) => boolean }

/** 取得條件（與清單的 id 一一對應；缺條件的件數由測試擋下） */
const CONDITIONS: Readonly<Record<string, (f: KeepsakeFacts) => boolean>> = {
    sworn_book: (f) => f.sworn,
    first_win: (f) => f.anyWin,
    graduate_cap: (f) => f.grade !== null,
    top_list: (f) => f.grade === 'S' || f.grade === 'A',
    village_tag: (f) => f.outing,
    apron: (f) => f.worked,
    first_coin: (f) => f.traded,
};

const RAW = shelfJson as unknown as { themeId: string; items: RawItem[] };

/** 7 件（順序照資料檔）；條件找不到的件一律視為未得 */
export const SHELF: readonly KeepsakeShelfItem[] = RAW.items.map((i) => ({ ...i, owned: CONDITIONS[i.id] ?? (() => false) }));

export function ownedNow(facts: KeepsakeFacts): string[] {
    return SHELF.filter((item) => item.owned(facts)).map((item) => item.id);
}

/** 收藏框架的一本主冊（entry 的 unlockOn 就是件的 id；沒有階梯獎勵） */
export function keepsakeShelfTheme(): KeepsakeThemeDef {
    return {
        themeId: KEEPSAKE_SHELF_ID,
        entries: SHELF.map((i) => ({ entryId: i.id, rarity: 'common', unlockOn: i.id })),
        halfRewardId: '',
        fullRewardId: '',
        fullBonuses: [],
    };
}

/** 併入 CollectionPorts.config 的分類（旗標關時呼叫端不要併） */
export function keepsakeShelfCollectionDefs(): CollectionDefV1[] {
    return buildKeepsakeCollections([keepsakeShelfTheme()]);
}

/** 現有紀錄推得出、但收藏裡還沒有的件，要交給 collection.unlock（已收的不重寫；不會收回） */
export function planShelfSync(facts: KeepsakeFacts, collectedIds: readonly string[]): KeepsakeUnlockWrite[] {
    const state: CollectionStateV1 = { unlocked: { [KEEPSAKE_SHELF_ID]: [...collectedIds] }, claimed: {} };
    const writes: KeepsakeUnlockWrite[] = [];
    for (const id of ownedNow(facts)) writes.push(...planKeepsakeUnlocks([keepsakeShelfTheme()], state, id));
    return writes;
}

/** 顯示用：收藏裡的件 ∪ 現有紀錄推得出的件（拿過的件即使紀錄變了也留著） */
export function shownIds(facts: KeepsakeFacts, collectedIds: readonly string[] = []): Set<string> {
    return new Set([...collectedIds, ...ownedNow(facts)]);
}
