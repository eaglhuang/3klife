/**
 * LifeMishapSlot — 街頭「每時段最多一則」小劇場抽選（純邏輯，不依賴 cc）
 *
 * 規則：
 *  - 每個時段先用一道閘（slotChance）決定本時段要不要冒泡；閘沒過就整段不出。
 *  - 閘過了，二選一：史實小事件（history，需要其所有 actors 都在街上）或武將兩兩的日常意外（events）。
 *  - 只回傳「誰頭上冒哪一句」，不改好感、不扣銀兩、不寫存檔。
 *  - 種子：dayKey + slotSeq 固定，同一時段重算結果一致；測試可注入 rng。
 */
import { makeRng, pickWeighted } from './LifeSeedRng';
import { MISHAP_ICONS, MISHAP_KEY_PREFIX } from './LifeMishapEvents';

export const MISHAP_SLOT_CHANCE = 0.4;
export const MISHAP_HISTORY_SHARE = 0.5;

export interface MishapSlotEvent {
    readonly id: string;
    readonly icon: string;
    readonly lineKey: string;
    readonly weight: number;
}

export interface MishapHistoryEntry {
    readonly id: string;
    readonly icon: string;
    readonly lineKey: string;
    /** 需要的武將 id；全部都在街上才可能出現 */
    readonly actors: readonly string[];
    readonly weight: number;
}

export interface MishapSlotData {
    readonly events: readonly MishapSlotEvent[];
    readonly history?: readonly MishapHistoryEntry[];
}

export interface SlotMishap {
    readonly kind: 'pair' | 'history';
    /** 泡泡要冒在這位武將頭上（pair 取排序後較小的那位） */
    readonly actorId: string;
    readonly eventId: string;
    readonly icon: string;
    readonly lineKey: string;
}

export interface PickSlotMishapOptions {
    readonly dayKey: string;
    readonly slotSeq: number;
    /** 本時段在街上的武將 id（可重複，內部會去重排序） */
    readonly present: readonly string[];
    readonly data: MishapSlotData;
    readonly slotChance?: number;
    readonly historyShare?: number;
    /** 注入的亂數（測試用）；未給就用固定種子 */
    readonly rng?: () => number;
}

/** 結構檢查：id 不重複、icon 合法、lineKey 前綴、actors 非空、權重 > 0。回傳錯誤清單（空＝合法）。 */
export function validateMishapHistory(list: readonly MishapHistoryEntry[] | undefined): string[] {
    const errors: string[] = [];
    if (!list) return errors;
    const seen = new Set<string>();
    for (const h of list) {
        if (!h.id) errors.push('history missing id');
        if (seen.has(h.id)) errors.push(`duplicate history ${h.id}`);
        seen.add(h.id);
        if (!MISHAP_ICONS.includes(h.icon)) errors.push(`${h.id} bad icon`);
        if (!h.lineKey?.startsWith(MISHAP_KEY_PREFIX)) errors.push(`${h.id} bad lineKey`);
        if (!Array.isArray(h.actors) || h.actors.length === 0) errors.push(`${h.id} actors empty`);
        if (!(h.weight > 0)) errors.push(`${h.id} weight must be > 0`);
    }
    return errors;
}

/** 決定單一時段要不要冒小劇場，以及是哪一則。沒有就回 null。 */
export function pickSlotMishap(opts: PickSlotMishapOptions): SlotMishap | null {
    const { dayKey, slotSeq, data } = opts;
    const chance = opts.slotChance ?? MISHAP_SLOT_CHANCE;
    const historyShare = opts.historyShare ?? MISHAP_HISTORY_SHARE;
    const rng = opts.rng ?? makeRng(`${dayKey}:${slotSeq}:street-mishap`);

    if (!(rng() < chance)) return null;

    const ids = Array.from(new Set(opts.present)).sort();
    const history = (data.history ?? []).filter(
        (h) => h.weight > 0 && h.actors.length > 0 && h.actors.every((a) => ids.includes(a)),
    );
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]]);
    }
    const events = data.events.filter((e) => e.weight > 0);
    const canHistory = history.length > 0;
    const canPair = pairs.length > 0 && events.length > 0;
    if (!canHistory && !canPair) return null;

    const useHistory = canHistory && (!canPair || rng() < historyShare);
    if (useHistory) {
        const idx = pickWeighted(history.map((h) => h.weight), rng);
        if (idx < 0) return null;
        const h = history[idx];
        return { kind: 'history', actorId: h.actors[0], eventId: h.id, icon: h.icon, lineKey: h.lineKey };
    }

    const pi = Math.min(pairs.length - 1, Math.floor(rng() * pairs.length));
    const ei = pickWeighted(events.map((e) => e.weight), rng);
    if (ei < 0) return null;
    const ev = events[ei];
    return { kind: 'pair', actorId: pairs[pi][0], eventId: ev.id, icon: ev.icon, lineKey: ev.lineKey };
}
