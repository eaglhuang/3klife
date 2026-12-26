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

/**
 * 流亡君主的小頭像標記與說明（PROG-2-12301 後續，純邏輯）。
 *
 * - 原城＝所在州的州城（城表 capital=true，且該州恰好一座）；查不到就整個標記不畫。
 * - 投靠對象＝pledges（勢力 id → 投靠的勢力 id）；沒有真實紀錄就不畫，不猜、不給預設值。
 * - 兩者缺一即回傳 null（標記不顯示）。
 */
export interface ExileNote {
    readonly nationId: string;
    /** 標記畫在這座城（原城） */
    readonly originCityId: string;
    readonly pledgeNationId: string;
}

export function exileNotesOf(
    lords: readonly ExiledLord[],
    cities: ReadonlyArray<{ id: string; province: string; capital?: boolean }>,
    pledges: Readonly<Record<string, string>>,
): ExileNote[] {
    const out: ExileNote[] = [];
    for (const lord of lords) {
        const origins = cities.filter((c) => c.province === lord.seatProvince && c.capital === true);
        if (origins.length !== 1) continue;
        const pledge = pledges[lord.nationId];
        if (!pledge || pledge === lord.nationId) continue;
        out.push({ nationId: lord.nationId, originCityId: origins[0].id, pledgeNationId: pledge });
    }
    return out;
}
