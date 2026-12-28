/**
 * StatMerge — 培育＋學府都念完的人，戰場值逐項取兩份較高者（只有預覽版網址帶 ?statMerge=1 才生效）。
 * 只在讀取時合併，存檔不寫合併後的值。Unity 對照：純函式。
 */
import { previewSearch } from './PreviewUrl';

export function statMergeFlagged(search: string = previewSearch()): boolean {
    return /[?&]statMerge=1(&|$)/.test(search);
}

/** nurtureRaw、回傳值都是未截頂的戰鬥值；academyStored 是名冊上的學府大數值 */
export function mergeAcademyRaw(nurtureRaw: number, academyStored: number | undefined, powerPerBattleStat: number): number {
    return academyStored === undefined ? nurtureRaw : Math.max(nurtureRaw, academyStored / powerPerBattleStat);
}
