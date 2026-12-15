/**
 * 換季自動演出的開關（PROG-2-12294）：預設開。
 * 關掉後換季照常推進，只是不自動開季末天下演出；大地圖上的「自動演出」鈕切換。
 * 目前只存在記憶體（本次執行期間有效）；若要跨次保存，需總 PM 核准把本檔加入 api-bypass 豁免清單後再接本機儲存。
 */
let autoOn = true;

export function isSeasonAutoShowOn(): boolean {
    return autoOn;
}

export function setSeasonAutoShowOn(on: boolean): void {
    autoOn = on;
}
