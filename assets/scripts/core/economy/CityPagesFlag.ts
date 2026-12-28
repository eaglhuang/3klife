// @spec-source → v66 各城總表／城況頁開關（派工單 PROG-2-12789）
/**
 * CityPagesFlag — 各城總表、城況頁（含官員分頁）、城市升級入口的開關。純 TS。
 * 與 worldTableOn 各自獨立：worldTableOn 管大地圖與城主表，這裡只管四樣入口。
 * 開關預設關：關著時 openCityLedger／openCityStatus 回 null，入口不出現。
 * 來源：資料檔 world-city-start-owner.v1.json 的 cityPagesOn，或網址 ?cityPagesOn=1（只有預覽模式有效）。
 * Unity 對照：一個 bool 開關（ScriptableObject 欄位），搭配預覽網址覆寫。
 */
import { previewSearch } from '../systems/PreviewUrl';
import table from '../../../resources/data/world-city-start-owner.v1.json';

interface CityPagesTable {
    readonly cityPagesOn?: boolean;
}

const TABLE = table as unknown as CityPagesTable;

/** 開關覆寫：null＝照資料檔與網址 */
let forcedOn: boolean | null = null;

/** 只給測試用：強制開或關（null＝照資料檔與網址）。正式程式不呼叫。 */
export function setCityPagesOnForTest(v: boolean | null): void {
    forcedOn = v;
}

export function cityPagesOn(): boolean {
    if (forcedOn !== null) return forcedOn;
    if (TABLE.cityPagesOn === true) return true;
    return /[?&]cityPagesOn=1(&|$)/.test(previewSearch());
}
