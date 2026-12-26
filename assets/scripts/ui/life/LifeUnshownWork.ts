// @spec-source → 打工演出中途離開生活畫面，結果下次進來補看（工錢已入帳，這裡只留顯示資料、不存檔）
import type { LifeWorkResult } from '../../core/life/work/LifeWork';

export interface UnshownWork { generalId: string; name: string; result: LifeWorkResult }

/** 只放記憶體（本次開遊戲有效）；不是存檔欄位 */
let held: UnshownWork | null = null;

export function holdUnshownWork(work: UnshownWork): void {
    held = work;
}

/** 取一次就清掉；那位武將已不在名下（換存檔）就丟掉 */
export function takeUnshownWork(ownedIds: readonly string[]): UnshownWork | null {
    const work = held;
    held = null;
    return work && ownedIds.indexOf(work.generalId) >= 0 ? work : null;
}
