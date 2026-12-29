/**
 * SiegeText — 圍城倒數與丟城的畫面文字（城卡、季報、大地圖、失守彈窗共用；?rivalGrowth=1）。
 */
import { nationDef } from './RivalNations';
import { cityZhFallback } from '../world/CityZhNames';

export interface PlayerSiege { readonly cityId: string; readonly nationId: string; readonly seasonsLeft: number }
export interface CityLost { readonly cityId: string; readonly nationId: string }

export type SiegeTr = (key: string, zhTW: string, ...args: string[]) => string;

export const siegeCityName = (cityId: string, tr: SiegeTr): string => tr(`world.city.${cityId}`, cityZhFallback(cityId));
export const siegeLordName = (nationId: string): string => nationDef(nationId)?.name ?? nationId;

export function siegeReportLines(sieges: readonly PlayerSiege[], lost: readonly CityLost[], tr: SiegeTr): string[] {
    return [
        ...lost.map((c) => tr('ui.siege.lost_report', '{0}被{1}拿下；可到征伐奪回', siegeCityName(c.cityId, tr), siegeLordName(c.nationId))),
        ...sieges.map((s) => tr('ui.siege.report', '{0}被{1}圍攻：還剩 {2} 季，不應戰會丟城', siegeCityName(s.cityId, tr), siegeLordName(s.nationId), String(s.seasonsLeft))),
    ];
}

/** 丟城作廢待命盟軍的一句說明（季報）；沒有就空陣列 */
export function allyDroppedReportLines(dropped: { readonly nationId: string; readonly generalName: string } | null, tr: SiegeTr): string[] {
    return dropped ? [tr('ui.siege.ally_dropped_report', '丟了城，答應來援的{0}（{1}）已撤回，這場不再出兵', dropped.generalName, siegeLordName(dropped.nationId))] : [];
}

/** 城 id → 城卡要加的行 */
export function siegeCardLines(sieges: readonly PlayerSiege[], lost: readonly CityLost[], tr: SiegeTr): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    const add = (id: string, line: string): void => { (out[id] ??= []).push(line); };
    for (const c of lost) add(c.cityId, tr('ui.siege.lost_card', '本季被{0}拿下；可到征伐奪回', siegeLordName(c.nationId)));
    for (const s of sieges) add(s.cityId, tr('ui.siege.card', '圍城中（{0}）：還剩 {1} 季，不應戰會丟城', siegeLordName(s.nationId), String(s.seasonsLeft)));
    return out;
}

/** 守城窗內文（?rivalGrowth=1）：這筆仗到期會丟城才寫期限；主城與最後一城不在 sieges 裡，照實寫不會丟 */
export function siegeDefenseBody(war: { readonly cityId: string; readonly nationId: string }, sieges: readonly PlayerSiege[], tr: SiegeTr): string {
    const city = siegeCityName(war.cityId, tr);
    const siege = sieges.find((s) => s.cityId === war.cityId && s.nationId === war.nationId);
    return siege
        ? tr('battle.lordwar.body_siege', '打贏敵軍就退；打輸不丟城，只被掠走一些軍糧，敵軍收兵。{0}須在 {1} 季內應戰，到期沒守會丟這座城。', city, String(siege.seasonsLeft))
        : tr('battle.lordwar.body_siege_safe', '打贏敵軍就退；打輸不丟城，只被掠走一些軍糧，敵軍收兵。{0}是主城或最後一座城，不應戰也不會丟，到期敵軍自己收兵。', city);
}

/** 大地圖標題；沒有圍城回空字串 */
export function siegeMapTitle(sieges: readonly PlayerSiege[], tr: SiegeTr): string {
    if (sieges.length === 0) return '';
    const cities = new Set(sieges.map((s) => s.cityId)).size;
    return tr('ui.siege.map_title', '{0}城被圍・剩{1}季', String(cities), String(Math.min(...sieges.map((s) => s.seasonsLeft))));
}

/** 大地圖要顯示的文字與狀態（畫面接線由大地圖那邊做；這裡不碰 cc） */
export interface SiegeMapView {
    /** besieged：有城被圍；lost：只有剛丟的城；quiet：什麼都不用顯示 */
    readonly state: 'besieged' | 'lost' | 'quiet';
    /** 取代大地圖標題；空字串＝用原標題 */
    readonly title: string;
    /** 城 id → 城卡最上面要加的行 */
    readonly cardLines: Readonly<Record<string, readonly string[]>>;
}

export function siegeMapView(sieges: readonly PlayerSiege[], lost: readonly CityLost[], tr: SiegeTr): SiegeMapView {
    return {
        state: sieges.length > 0 ? 'besieged' : lost.length > 0 ? 'lost' : 'quiet',
        title: siegeMapTitle(sieges, tr),
        cardLines: siegeCardLines(sieges, lost, tr),
    };
}
