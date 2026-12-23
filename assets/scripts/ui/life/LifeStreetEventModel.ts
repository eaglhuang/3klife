// @spec-source → 武將生活圈「市井大街每日小事件」（肉鴿式三選一）；資料見 resources/data/life-street-events.json
/**
 * LifeStreetEventModel — 每日街頭小事的抽選、選項結算與存檔狀態（純邏輯，不依賴 cc）
 *
 * 規則：
 *  - 每個自然日（呼叫端給 dayKey，格式 YYYY-MM-DD）最多一件；同一天重複進入會拿到同一件，不能重抽。
 *  - 抽選用種子亂數：seed 預設由 dayKey 雜湊而來，同一天、同一種子永遠抽到一樣的事件（測試可重現）。
 *  - 事件有 3 個選項；選一個就結算、當天記為已處理。沒選就離開的話，下次進來仍是同一件（不能免費重抽）。
 *  - 效果可能是銀兩、好感（對抽到的武將）、技能經驗；實際套用由呼叫端（LifeProtoScene／GameSession）做。
 * 存檔：serialize() 回傳可 JSON 化的狀態，normalizeStreetEventState 讀回（壞資料一律當作全新）。
 * 不負責：畫面（cocos/LifeStreetEventPanel）、銀兩扣款、好感寫入、技能經驗寫入、武將名稱查表。
 */

import { realGeneralKeyOf } from '../../core/life/LifeWorks';

export interface StreetEventSkillGain {
    readonly id: string;
    readonly exp: number;
}

export interface StreetEventEffect {
    /** 銀兩變化（正＝得到，負＝花費） */
    readonly silver?: number;
    /** 對抽到的武將的好感變化 */
    readonly friendship?: number;
    /** 技能經驗（對抽到的武將） */
    readonly skill?: StreetEventSkillGain;
}

export interface StreetEventChoice {
    readonly id: string;
    /** 選項文字的 i18n 鍵 */
    readonly labelKey: string;
    /** 選後回應的 i18n 鍵 */
    readonly replyKey: string;
    readonly effect: StreetEventEffect;
}

export interface StreetEvent {
    readonly id: string;
    /** 可能遇到的武將 id（抽一位） */
    readonly pool: readonly string[];
    /** 開場台詞的 i18n 鍵 */
    readonly lineKey: string;
    readonly choices: readonly StreetEventChoice[];
}

export interface StreetEventLimits {
    readonly maxSilver: number;
    readonly maxFriendship: number;
    readonly maxSkillExp: number;
}

export interface StreetEventData {
    readonly schema: string;
    readonly limits: StreetEventLimits;
    readonly events: readonly StreetEvent[];
}

export interface StreetEventState {
    /** 最近一次抽選的日期（dayKey）；從沒抽過為 null */
    day: string | null;
    eventId: string | null;
    generalId: string | null;
    /** 當天選項是否已選定 */
    resolved: boolean;
}

/** 畫面要的資料（抽到之後、尚未選項） */
export interface StreetEventView {
    readonly eventId: string;
    readonly generalId: string;
    readonly lineKey: string;
    readonly choices: readonly { readonly id: string; readonly labelKey: string }[];
}

/** 選項結算後交給呼叫端套用的結果 */
export interface StreetEventOutcome {
    readonly eventId: string;
    readonly generalId: string;
    readonly replyKey: string;
    readonly effect: StreetEventEffect;
}

export const STREET_EVENT_SCHEMA = 'life-street-events.v1';
export const STREET_EVENT_KEY_PREFIX = 'life.street_event.';

/** 日期字串（本地時間 YYYY-MM-DD）；呼叫端用它當每日 key */
export function dayKeyOf(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * 街頭小事卡的縮放比：卡片整張落在可視區（留邊 margin）內，不放大、只縮小。
 * 可視區寬高為 0 或未知時回傳 1（維持原尺寸）。
 */
export function streetPanelFitScale(visibleW: number, visibleH: number, panelW: number, panelH: number, margin = 0.92): number {
    if (!(visibleW > 0) || !(visibleH > 0) || !(panelW > 0) || !(panelH > 0)) return 1;
    return Math.min(1, (visibleW * margin) / panelW, (visibleH * margin) / panelH);
}

/** FNV-1a 32 位元雜湊：字串 → 種子（同字串永遠得到同種子） */
export function hashSeed(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** mulberry32：固定種子 → 回傳 [0,1) 的亂數函式 */
export function makeSeededRng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 結構檢查：schema、每件 3 個選項、id 不重複、i18n 鍵前綴、效果數值在上限內。回傳錯誤清單（空＝合法）。 */
export function validateStreetEventData(data: StreetEventData): string[] {
    const errors: string[] = [];
    if (data.schema !== STREET_EVENT_SCHEMA) errors.push(`unexpected schema ${data.schema}`);
    const lim = data.limits;
    if (!(lim?.maxSilver >= 0) || !(lim?.maxFriendship >= 0) || !(lim?.maxSkillExp >= 1)) errors.push('limits invalid');
    if (!Array.isArray(data.events) || data.events.length === 0) errors.push('events empty');
    const seen = new Set<string>();
    for (const ev of data.events ?? []) {
        if (!ev.id) errors.push('event missing id');
        if (seen.has(ev.id)) errors.push(`duplicate event ${ev.id}`);
        seen.add(ev.id);
        if (!ev.pool || ev.pool.length < 1) errors.push(`${ev.id} has empty pool`);
        if (!ev.lineKey?.startsWith(STREET_EVENT_KEY_PREFIX)) errors.push(`${ev.id} bad lineKey`);
        if (!ev.choices || ev.choices.length !== 3) errors.push(`${ev.id} needs exactly 3 choices`);
        const cids = new Set<string>();
        for (const c of ev.choices ?? []) {
            if (cids.has(c.id)) errors.push(`${ev.id} duplicate choice ${c.id}`);
            cids.add(c.id);
            if (!c.labelKey?.startsWith(STREET_EVENT_KEY_PREFIX) || !c.replyKey?.startsWith(STREET_EVENT_KEY_PREFIX)) {
                errors.push(`${ev.id}/${c.id} bad i18n key`);
            }
            const s = c.effect.silver ?? 0;
            const f = c.effect.friendship ?? 0;
            if (Math.abs(s) > lim.maxSilver) errors.push(`${ev.id}/${c.id} silver out of range`);
            if (Math.abs(f) > lim.maxFriendship) errors.push(`${ev.id}/${c.id} friendship out of range`);
            if (c.effect.skill) {
                if (!c.effect.skill.id) errors.push(`${ev.id}/${c.id} skill id empty`);
                if (!(c.effect.skill.exp >= 1 && c.effect.skill.exp <= lim.maxSkillExp)) errors.push(`${ev.id}/${c.id} skill exp out of range`);
            }
        }
    }
    return errors;
}

/** 銀兩夠不夠選這個效果：花費（silver 負值）超過餘額時回 false，選項要灰掉不能點 */
export function canAffordStreetEffect(effect: StreetEventEffect, silverBalance: number): boolean {
    const cost = Math.max(0, -(effect.silver ?? 0));
    return silverBalance >= cost;
}

export function emptyStreetEventState(): StreetEventState {
    return { day: null, eventId: null, generalId: null, resolved: false };
}

/** 讀存檔：格式不對或缺欄位一律當作全新 */
export function normalizeStreetEventState(raw: unknown): StreetEventState {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyStreetEventState();
    const r = raw as Partial<StreetEventState>;
    const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
    const day = str(r.day);
    const eventId = str(r.eventId);
    const rawGeneralId = str(r.generalId);
    const generalId = rawGeneralId ? realGeneralKeyOf(rawGeneralId) : null;
    if (!day || !eventId || !generalId) return emptyStreetEventState();
    return { day, eventId, generalId, resolved: r.resolved === true };
}

export class LifeStreetEventModel {
    private readonly _byId = new Map<string, StreetEvent>();
    private _state: StreetEventState;

    public constructor(private readonly _data: StreetEventData, state?: StreetEventState) {
        for (const ev of _data.events) this._byId.set(ev.id, ev);
        this._state = state ? { ...state, generalId: state.generalId ? realGeneralKeyOf(state.generalId) : null } : emptyStreetEventState();
    }

    public get state(): Readonly<StreetEventState> { return this._state; }

    /**
     * 取得 dayKey 當天的事件。
     *  - 當天還沒抽過：用 seed（預設由 dayKey 雜湊）抽一件與一位武將，記下狀態。
     *  - 當天抽過且還沒選：回同一件（不重抽）。
     *  - 當天已選過：回 null。
     */
    public drawForDay(dayKey: string, seed?: number): StreetEventView | null {
        if (this._state.day === dayKey) {
            if (this._state.resolved) return null;
            return this.viewOf();
        }
        if (this._data.events.length === 0) return null;
        const rng = makeSeededRng(seed ?? hashSeed(dayKey));
        const ev = this._data.events[Math.min(this._data.events.length - 1, Math.floor(rng() * this._data.events.length))];
        const generalId = realGeneralKeyOf(ev.pool[Math.min(ev.pool.length - 1, Math.floor(rng() * ev.pool.length))]);
        this._state = { day: dayKey, eventId: ev.id, generalId, resolved: false };
        return this.viewOf();
    }

    /** 選一個選項：回傳結算用的結果並標記當天已處理；沒有待選事件或選項不存在回 null。 */
    public choose(choiceId: string): StreetEventOutcome | null {
        const { eventId, generalId } = this._state;
        if (this._state.resolved || !eventId || !generalId) return null;
        const ev = this._byId.get(eventId);
        const choice = ev?.choices.find((c) => c.id === choiceId);
        if (!ev || !choice) return null;
        this._state = { ...this._state, resolved: true };
        return { eventId: ev.id, generalId, replyKey: choice.replyKey, effect: choice.effect };
    }

    /** 套用失敗時還原：當天改回尚未處理（只動記憶體；已存檔的狀態本來就沒被標成已處理） */
    public reopen(): void {
        if (this._state.eventId && this._state.generalId) this._state = { ...this._state, resolved: false };
    }

    /** 目前待選事件中某選項的效果；沒有待選事件或選項不存在回 null */
    public effectOf(choiceId: string): StreetEventEffect | null {
        if (this._state.resolved) return null;
        const ev = this._state.eventId ? this._byId.get(this._state.eventId) : undefined;
        return ev?.choices.find((c) => c.id === choiceId)?.effect ?? null;
    }

    public serialize(): StreetEventState {
        return { ...this._state };
    }

    private viewOf(): StreetEventView | null {
        const ev = this._state.eventId ? this._byId.get(this._state.eventId) : undefined;
        if (!ev || !this._state.generalId) return null;
        return {
            eventId: ev.id,
            generalId: this._state.generalId,
            lineKey: ev.lineKey,
            choices: ev.choices.map((c) => ({ id: c.id, labelKey: c.labelKey })),
        };
    }
}
