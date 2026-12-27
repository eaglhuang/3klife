/**
 * PasserbyQHead.ts — 路人職業對應到 Q 頭素材（純函式，可在 ts-node 測）
 *
 *  - 一張對照表（8 組）；沒有對應的職業不接圖（維持圓牌字）；
 *  - 素材路徑 life/street/npc_qheads/<檔名>/texture，讀不到由呼叫端退回圓牌字；
 *  - 8 種大頭（npc_qheads）全部上街：drunkard、songstress 也接上。
 */

/** 職業 id → 素材檔名（不含副檔名） */
export const PASSERBY_QHEAD_BY_OCCUPATION: Readonly<Record<string, string>> = {
    street_vendor: 'street_peddler',
    teahouse_keeper: 'teahouse_owner',
    blacksmith: 'blacksmith',
    student: 'scholar',
    herb_shop: 'apothecary_apprentice',
    patrol_soldier: 'yamen_constable',
    drunkard: 'drunkard',
    songstress: 'songstress',
};

/** 職業對應的素材資源路徑；沒有對應回傳 null */
export function passerbyQHeadPath(occupation: string): string | null {
    if (!Object.prototype.hasOwnProperty.call(PASSERBY_QHEAD_BY_OCCUPATION, occupation)) return null;
    return `life/street/npc_qheads/${PASSERBY_QHEAD_BY_OCCUPATION[occupation]}/texture`;
}
