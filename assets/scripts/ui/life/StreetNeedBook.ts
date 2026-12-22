/**
 * StreetNeedBook.ts — 市井大街武將四需求（飽食／精力／名望／志向；內部 id 仍為 hunger/sleep/social/fun）0..100，隨時段衰減；低於門檻時挑對應店（純邏輯，不依賴 cc）
 *
 * 職責：需求值帳本（記憶體）、時段衰減、進店回升、挑最低需求、依需求挑店。
 * 不負責：存檔（需求值不進存檔）、頭上圖示繪製（StreetQHeadProto 讀 lowest）。
 */
import needData from '../../../resources/data/life-need.json';

export type NeedKey = 'hunger' | 'sleep' | 'fun' | 'social';

/** 固定順序：同值時依此排序取最低 */
export const NEED_KEYS: readonly NeedKey[] = ['hunger', 'sleep', 'fun', 'social'];

export interface StreetNeedConfig {
    schema: string;
    max: number;
    startDefault: number;
    lowThreshold: number;
    satisfyAmount: number;
    decayPerSlot: Record<NeedKey, number>;
    needScenes: Record<NeedKey, string[]>;
    icons: Record<NeedKey, string>;
    /** 顯示名稱的 i18n 鍵（中文後備在 cocos/ 層） */
    labelKeys: Record<NeedKey, string>;
}

export const DEFAULT_STREET_NEED: StreetNeedConfig = needData as unknown as StreetNeedConfig;

export type NeedValues = Record<NeedKey, number>;

function clampNeed(cfg: StreetNeedConfig, v: number): number {
    return Math.max(0, Math.min(cfg.max, v));
}

export class StreetNeedBook {
    private readonly _v = new Map<string, NeedValues>();

    public constructor(private readonly _cfg: StreetNeedConfig = DEFAULT_STREET_NEED) {}

    private row(actorId: string): NeedValues {
        let r = this._v.get(actorId);
        if (!r) {
            r = { hunger: this._cfg.startDefault, sleep: this._cfg.startDefault, fun: this._cfg.startDefault, social: this._cfg.startDefault };
            this._v.set(actorId, r);
        }
        return r;
    }

    /** 經過 slots 個時段，每項需求依 decayPerSlot 下降（不低於 0） */
    public tick(actorId: string, slots: number, cfg: StreetNeedConfig = this._cfg): void {
        if (slots <= 0) return;
        const r = this.row(actorId);
        for (const k of NEED_KEYS) r[k] = clampNeed(cfg, r[k] - cfg.decayPerSlot[k] * slots);
    }

    /** 目前四項需求的複本 */
    public get(actorId: string): NeedValues {
        return { ...this.row(actorId) };
    }

    /** 低於門檻的需求中數值最低的一項；都不低於門檻則回 undefined */
    public lowest(actorId: string, cfg: StreetNeedConfig = this._cfg): { need: NeedKey; value: number } | undefined {
        const r = this.row(actorId);
        let best: { need: NeedKey; value: number } | undefined;
        for (const k of NEED_KEYS) {
            if (r[k] >= cfg.lowThreshold) continue;
            if (!best || r[k] < best.value) best = { need: k, value: r[k] };
        }
        return best;
    }

    /** 進店滿足某需求：回升 amount（不超過 max） */
    public satisfy(actorId: string, need: NeedKey, amount: number, cfg: StreetNeedConfig = this._cfg): void {
        if (amount <= 0) return;
        const r = this.row(actorId);
        r[need] = clampNeed(cfg, r[need] + amount);
    }
}

/** 人在某家店：該店對得上的每項需求回升一次 satisfyAmount（進店與不走動的喝酒、跳舞者每時段結算共用） */
export function satisfyNeedsAtVenue(book: StreetNeedBook, actorId: string, venue: string, cfg: StreetNeedConfig = DEFAULT_STREET_NEED): void {
    for (const k of NEED_KEYS) {
        if (cfg.needScenes[k].indexOf(venue) >= 0) book.satisfy(actorId, k, cfg.satisfyAmount, cfg);
    }
}

/**
 * 依低需求挑店：只從 availableKeys 內挑；該需求無對應店（或皆不在 availableKeys）回 undefined。
 * 每次呼叫只呼叫一次 rng()。
 */
export function pickNeedVenue(lowNeed: NeedKey, availableKeys: readonly string[], rng: () => number, cfg: StreetNeedConfig = DEFAULT_STREET_NEED): string | undefined {
    const cands = (cfg.needScenes[lowNeed] ?? []).filter((k) => availableKeys.indexOf(k) >= 0);
    if (cands.length === 0) return undefined;
    const r = Math.min(0.999999999, Math.max(0, rng()));
    return cands[Math.floor(r * cands.length)];
}
