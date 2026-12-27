/**
 * LifeTownResidents — 街坊現在誰在哪（純函式，不依賴 cc）。
 * 只回答「誰、幾點、在哪」；大頭、走動與台詞由畫面端決定。資料：life-town-residents.json。
 */
import residentsJson from '../../../resources/data/life-town-residents.json';

export interface TownResident {
    readonly id: string;
    readonly name: string;
    readonly role: string;
    /** 場景 id（life-scenes.json） */
    readonly scene: string;
    /** 出現的時段 1～7 */
    readonly slots: readonly number[];
    /** 不定期出現：預設不排 */
    readonly irregular?: boolean;
    /** 累計幾季後才登場 */
    readonly fromSeason?: number;
}

export const TOWN_RESIDENTS = (residentsJson as unknown as { residents: TownResident[] }).residents;

/** 這個時段在街上的街坊；seasonsElapsed＝遊戲累計季數 */
export function townResidentsAt(slot: number, seasonsElapsed: number, residents: readonly TownResident[] = TOWN_RESIDENTS): TownResident[] {
    return residents.filter((r) => !r.irregular && (r.fromSeason ?? 0) <= seasonsElapsed && r.slots.indexOf(slot) >= 0);
}
