/**
 * 大地圖上流亡君主的標記位置（PROG-2-12301，純邏輯，不依賴 cc）。
 *
 * 每位流亡君主在所在州的第一座城上標一面破損的旗（畫在城的左上）。
 * 州內沒有城的不標（exiledLordsOf 本來就只回傳州座有城的君主）。
 */
import type { ExiledLord } from './ExiledLords';

export interface ExiledMark {
    readonly nationId: string;
    readonly cityId: string;
}

export function exiledMarksOf(
    lords: readonly ExiledLord[],
    cities: ReadonlyArray<{ id: string; province: string }>,
): ExiledMark[] {
    const out: ExiledMark[] = [];
    for (const lord of lords) {
        const city = cities.find((c) => c.province === lord.seatProvince);
        if (city) out.push({ nationId: lord.nationId, cityId: city.id });
    }
    return out;
}
