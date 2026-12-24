/**
 * LifeMapWeather — 天氣粒子掛到全城圖與市井街（畫面用 AmbientWeatherLayer，不收觸控）
 *
 * 天氣選用規則與大廳同一套：出身地州別＋遊戲季節＋當天日期；網址 ?weather= 可指定。
 * 節點掛在呼叫端的內容層底下，換頁重畫時跟著整層拆掉。
 */
import { Node } from 'cc';
import { parseForcedWeather, resolveAmbientPlan } from '../../../core/systems/AmbientWeatherFx';
import type { AmbientKind } from '../../../core/systems/AmbientWeatherFx';
import { deriveHallWeather, hallWeatherDateKey, hallWeatherProvince } from '../../../core/systems/HallWeather';
import { AmbientWeatherLayer } from '../../components/AmbientWeatherLayer';
import { newUiNode } from './LifeUiKit';

export interface MapWeatherState {
    /** 遊戲季節 1~4 */
    readonly seasonIndex: number;
    /** 出身地（GameSession.playerHallMapSeat） */
    readonly seatId: string | null;
}

export function mapWeatherEffects(state: MapWeatherState, now: Date, search: string | null): readonly AmbientKind[] {
    const dateKey = hallWeatherDateKey(now);
    const { seasonIndex, seatId } = state;
    const weather = deriveHallWeather({ province: hallWeatherProvince(seatId), seasonIndex, dateKey });
    return resolveAmbientPlan({ weather, seasonIndex, dateKey, forced: parseForcedWeather(search) }).effects;
}

/** 在 parent 目前最上層加一個置中於 (w/2, h/2) 的天氣層；沒有天氣就不建節點 */
export function mountMapWeather(parent: Node, effects: readonly AmbientKind[], w: number, h: number): Node | null {
    if (effects.length === 0) return null;
    const node = newUiNode('MapWeatherFx', parent);
    node.setPosition(w / 2, h / 2, 0);
    node.addComponent(AmbientWeatherLayer).show(effects, w, h);
    return node;
}
