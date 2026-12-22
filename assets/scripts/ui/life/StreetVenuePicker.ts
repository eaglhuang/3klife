/**
 * StreetVenuePicker.ts — 街頭武將下一站挑店的優先順序（純邏輯，不依賴 cc）
 *
 * 順序（只決定先問誰，數值與機率都沿用各自的設定檔）：
 *   1. 玩家指令（抓放指派）            永遠最優先
 *   2. 低於門檻的需求 → 對應店          life-need.json
 *   3. 個性偏好                        life-persona-venue.json 的機率閘；沒過就往下
 *   4. 作息表                          life-schedule-config.json（每個時段區都有 anchor，所以只要不是前三項就會落在這）
 *   5. 精力偏向／隨機                  作息表查無時才會用到
 * 之前作息表排在需求與個性前面，因為它永遠有值，後面三項從未執行。
 */
import { DEFAULT_LIFE_ENERGY } from '../../core/life/LifeEnergy';
import { pickRestBias } from '../../core/life/LifeEnergyVenueBias';
import type { EnergyLevel } from '../../core/life/LifeEnergy';
import { pickNeedVenue } from './StreetNeedBook';
import type { NeedKey, StreetNeedConfig } from './StreetNeedBook';
import { pickPersonaVenue } from './StreetPersonaVenue';
import type { PersonaVenueConfig } from './StreetPersonaVenue';

export type VenuePickSource = 'command' | 'need' | 'persona' | 'schedule' | 'rest';

export interface VenuePickInput {
    generalId: string;
    /** 玩家指令指派的店（已確認存在於場景）；沒有給 null */
    ordered: string | null;
    /** 可去的店（已排除目前所在店） */
    keys: string[];
    /** 目前最低且低於門檻的需求；沒有給 undefined */
    lowNeed: NeedKey | undefined;
    needCfg: StreetNeedConfig;
    /** 挑需求店用的 [0,1) 值 */
    needRoll: number;
    personaCfg: PersonaVenueConfig;
    /** 個性偏好的亂數（機率閘與加權各取一次） */
    personaRng: () => number;
    /** 作息表結果（已換成這張場景有的店）；查無給 null。用函式是為了前面幾項命中時不必算 */
    scheduled: () => string | null;
    energyLevel: EnergyLevel;
    /** 精力偏向用的 [0,1) 值 */
    restRoll: number;
}

export interface VenuePickResult {
    venue: string;
    source: VenuePickSource;
}

export function pickVenueByPriority(input: VenuePickInput): VenuePickResult {
    if (input.ordered) return { venue: input.ordered, source: 'command' };
    if (input.lowNeed) {
        const needVenue = pickNeedVenue(input.lowNeed, input.keys, () => input.needRoll, input.needCfg);
        if (needVenue) return { venue: needVenue, source: 'need' };
    }
    const persona = pickPersonaVenue(input.generalId, input.keys, input.personaRng, input.personaCfg);
    if (persona) return { venue: persona, source: 'persona' };
    const scheduled = input.scheduled();
    if (scheduled) return { venue: scheduled, source: 'schedule' };
    return { venue: pickRestBias(input.keys, input.energyLevel, () => input.restRoll, DEFAULT_LIFE_ENERGY), source: 'rest' };
}
