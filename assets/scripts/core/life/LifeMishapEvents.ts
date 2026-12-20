// @spec-source → 生活圈「意外小劇場」武將間隨機事件（線4 第一步：純邏輯，尚未接畫面）；資料見 resources/data/life-mishap-events.json
/**
 * LifeMishapEvents — 武將與武將之間的隨機小劇場（吵架／比武／醉倒／走錯店）純邏輯（不依賴 cc）
 *
 * 規則：
 *  - 結果由「日期 + 兩位武將（排序後）」的固定種子決定，同一天、同一對武將永遠得到同一結果（防 SL 重抽）。
 *  - pairA／pairB 對調結果相同（先排序再組種子）。
 *  - 先用 chanceBase 決定「是否發生」，發生才依權重抽「哪一件」。chance=0 永不發生，=1 必發生。
 *  - 效果只有好感（-2..+2）與銀兩（v1 固定為 0）；實際套用由呼叫端做。
 * 不進存檔：本模組不寫任何狀態；結果每次由種子重算。
 * 不負責：畫面、i18n 文字（lineKey 只是鍵）、好感寫入、銀兩扣款。
 */
import { makeRng, pickWeighted } from './LifeSeedRng';

export const MISHAP_EVENTS_SCHEMA = 'life-mishap-events.v1';
export const MISHAP_KEY_PREFIX = 'life.mishap.';
export const MISHAP_ICONS: readonly string[] = ['✖', '⚔', '☁', '？'];
export const MISHAP_FRIENDSHIP_LIMIT = 2;
export const MISHAP_CHANCE_BASE = 0.15;

export interface MishapEffect {
    /** 好感變化（-2..+2） */
    readonly friendship: number;
    /** 銀兩變化（v1 固定 0） */
    readonly silver: number;
}

export interface MishapEvent {
    readonly id: string;
    /** 通用符號：✖ ⚔ ☁ ？ */
    readonly icon: string;
    /** 文字的 i18n 鍵（前綴 life.mishap.） */
    readonly lineKey: string;
    readonly effect: MishapEffect;
    /** 抽選權重（需 > 0） */
    readonly weight: number;
}

export interface MishapEventData {
    readonly schema: string;
    readonly events: readonly MishapEvent[];
}

/** 結構檢查：schema、id 不重複、icon 合法、lineKey 前綴、好感範圍、銀兩固定 0、權重 > 0。回傳錯誤清單（空＝合法）。 */
export function validateMishapData(data: MishapEventData): string[] {
    const errors: string[] = [];
    if (!data || data.schema !== MISHAP_EVENTS_SCHEMA) errors.push(`unexpected schema ${data?.schema}`);
    if (!Array.isArray(data?.events) || data.events.length === 0) {
        errors.push('events empty');
        return errors;
    }
    const seen = new Set<string>();
    for (const ev of data.events) {
        if (!ev.id) errors.push('event missing id');
        if (seen.has(ev.id)) errors.push(`duplicate event ${ev.id}`);
        seen.add(ev.id);
        if (!MISHAP_ICONS.includes(ev.icon)) errors.push(`${ev.id} bad icon`);
        if (!ev.lineKey?.startsWith(MISHAP_KEY_PREFIX)) errors.push(`${ev.id} bad lineKey`);
        const f = ev.effect?.friendship;
        if (!Number.isInteger(f) || Math.abs(f) > MISHAP_FRIENDSHIP_LIMIT) errors.push(`${ev.id} friendship out of range`);
        if (ev.effect?.silver !== 0) errors.push(`${ev.id} silver must be 0 in v1`);
        if (!(ev.weight > 0)) errors.push(`${ev.id} weight must be > 0`);
    }
    return errors;
}

/** 組固定種子字串：日期 + 排序後的兩位武將（對調順序結果相同） */
export function mishapSeedKey(dayKey: string, pairA: string, pairB: string): string {
    const [a, b] = [pairA, pairB].sort();
    return `${dayKey}:${a}:${b}`;
}

/**
 * 決定 dayKey 當天 pairA／pairB 之間有沒有意外，有的話是哪一件。
 * 沒有發生回 null。同種子同結果，可重現。
 */
export function rollMishap(
    dayKey: string,
    pairA: string,
    pairB: string,
    data: MishapEventData,
    chanceBase: number = MISHAP_CHANCE_BASE,
): MishapEvent | null {
    if (!data || !Array.isArray(data.events) || data.events.length === 0) return null;
    const rng = makeRng(mishapSeedKey(dayKey, pairA, pairB));
    const chance = Math.min(1, Math.max(0, chanceBase));
    const happens = rng() < chance;
    if (!happens) return null;
    const idx = pickWeighted(data.events.map((e) => e.weight), rng);
    return idx < 0 ? null : data.events[idx];
}
