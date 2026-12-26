/**
 * LifeMapWeather — 天氣粒子掛到全城圖、市井街與戶外大街（畫面用 AmbientWeatherLayer，不收觸控）
 *
 * 天氣讀全遊戲同一份（core/systems/WorldWeather）：出身地州別＋遊戲年、季＋共用的日；網址 ?weather= 可指定。
 * 節點掛在呼叫端的內容層底下，換頁重畫時跟著整層拆掉。
 */
import { Node } from 'cc';
import { parseForcedWeather, resolveAmbientPlan } from '../../../core/systems/AmbientWeatherFx';
import type { AmbientKind } from '../../../core/systems/AmbientWeatherFx';
import { hallWeatherDateKey } from '../../../core/systems/HallWeather';
import { currentWorldWeather, isRainyWeather, validateWorldWeatherTable } from '../../../core/systems/WorldWeather';
import type { WorldWeatherTable } from '../../../core/systems/WorldWeather';
import { Weather } from '../../../shared/CommonEnums';
import worldWeatherJson from '../../../../resources/data/world-weather.v1.json';
import { AmbientWeatherLayer } from '../../components/AmbientWeatherLayer';
import { FESTIVAL_WEATHER, lifeFestivalOf } from '../LifeFestival';
import { newUiNode } from './LifeUiKit';

export interface MapWeatherState {
    /** 遊戲季節 1~4 */
    readonly seasonIndex: number;
    /** 出身地（GameSession.playerHallMapSeat） */
    readonly seatId: string | null;
    /** 遊戲年份；有給才算節慶 */
    readonly gameYear?: number;
    /** 本季內時段序號；不給當作季初 */
    readonly slotSeq?: number;
}

const WORLD_TABLE = validateWorldWeatherTable(worldWeatherJson as unknown as WorldWeatherTable);

export function mapWeatherEffects(state: MapWeatherState, now: Date, search: string | null): readonly AmbientKind[] {
    const dateKey = hallWeatherDateKey(now);
    const { seasonIndex, seatId } = state;
    const forced = parseForcedWeather(search);
    // 節慶天氣最高優先（網址 ?weather= 是測試用，仍可蓋過）
    const festival = forced === null && state.gameYear !== undefined ? lifeFestivalOf(state.gameYear, seasonIndex, now, state.slotSeq ?? 0) : null;
    if (festival) return FESTIVAL_WEATHER[festival];
    if (forced !== null) return resolveAmbientPlan({ weather: 'clear', seasonIndex, dateKey, forced }).effects;
    const { weather } = currentWorldWeather(WORLD_TABLE, { regionId: seatId ?? '', year: state.gameYear ?? 1, season: seasonIndex }, now.getTime());
    if (isRainyWeather(weather)) return weather === Weather.Thunder ? ['rain', 'lightning'] : ['rain'];
    if (weather === Weather.Snow) return ['snow'];
    if (weather === Weather.Fog) return ['fog'];
    // 晴、大風、風沙沒有自己的粒子：照季節放花瓣或楓葉
    return resolveAmbientPlan({ weather: 'clear', seasonIndex, dateKey }).effects;
}

/** 大街此刻畫面上有沒有下雨；作息躲雨與畫面粒子同一份結果 */
export function mapWeatherRains(state: MapWeatherState, now: Date, search: string | null): boolean {
    return mapWeatherEffects(state, now, search).indexOf('rain') >= 0;
}

/** 在 parent 目前最上層加一個置中於 (w/2, h/2) 的天氣層；沒有天氣就不建節點 */
export function mountMapWeather(parent: Node, effects: readonly AmbientKind[], w: number, h: number): Node | null {
    if (effects.length === 0) return null;
    const node = newUiNode('MapWeatherFx', parent);
    node.setPosition(w / 2, h / 2, 0);
    node.addComponent(AmbientWeatherLayer).show(effects, w, h);
    return node;
}

/** 大街上帶字的層：天氣要疊在它們下面 */
const STREET_TEXT_LAYERS: readonly string[] = ['Names', 'BuildingSigns', 'LongStreetPlates', 'PasserbyTalk', 'Actors'];

/** 戶外大街的天氣層：同一時間最多一個；不顯示時整個拆掉 */
export class StreetWeather {
    private node: Node | null = null;
    private key = '';

    /** key 沒變就沿用；show 為 false 時拆掉 */
    public sync(show: boolean, key: string, build: () => Node | null): Node | null {
        const want = show ? key : '';
        if (want !== this.key) {
            if (this.node?.isValid) {
                this.node.removeFromParent();
                this.node.destroy();
            }
            this.key = want;
            this.node = want ? build() : null;
        }
        return this.node;
    }
}

/** 掛進街景世界層：背景圖之上、招牌人頭泡泡之下 */
export function mountStreetWeather(world: Node, effects: readonly AmbientKind[], w: number, h: number): Node | null {
    const node = mountMapWeather(world, effects, w, h);
    if (!node) return null;
    const above = STREET_TEXT_LAYERS.map((n) => world.getChildByName(n)).filter((n): n is Node => !!n).map((n) => n.getSiblingIndex());
    if (above.length > 0) node.setSiblingIndex(Math.min(...above));
    return node;
}

/** 世界層平移、推近時反向抵銷，粒子固定鋪滿畫面 */
export function pinToScreen(node: Node, world: Node): void {
    const { x, y } = world.position;
    const k = world.scale.x || 1;
    node.setScale(1 / k, 1 / k, 1);
    node.setPosition(-x / k, -y / k, 0);
}
