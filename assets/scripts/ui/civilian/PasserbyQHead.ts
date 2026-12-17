/**
 * PasserbyQHead.ts — 路人職業對應到 Q 頭素材（純函式，可在 ts-node 測）
 *
 *  - 只用 16:30 派工的一張對照表；沒有對應的職業不接圖（維持圓牌字）；
 *  - 素材路徑 life/street/npc_qheads/<檔名>/texture，讀不到由呼叫端退回圓牌字；
 *  - songstress、drunkard 暫不接（沒有對應職業，新職業等中台額度）。
 */

/** 職業 id → 素材檔名（不含副檔名） */
export const PASSERBY_QHEAD_BY_OCCUPATION: Readonly<Record<string, string>> = {
    street_vendor: 'street_peddler',
    teahouse_keeper: 'teahouse_owner',
    blacksmith: 'blacksmith',
    student: 'scholar',
    herb_shop: 'apothecary_apprentice',
    patrol_soldier: 'yamen_constable',
};

/** 職業對應的素材資源路徑；沒有對應回傳 null */
export function passerbyQHeadPath(occupation: string): string | null {
    if (!Object.prototype.hasOwnProperty.call(PASSERBY_QHEAD_BY_OCCUPATION, occupation)) return null;
    return `life/street/npc_qheads/${PASSERBY_QHEAD_BY_OCCUPATION[occupation]}/texture`;
}
