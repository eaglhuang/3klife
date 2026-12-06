// @spec-source → 生活圈地點偶遇（PROG-2-10822）；資料見 resources/data/life-encounter-events.json
/**
 * LifeEncounterModel — 地點偶遇的抽選、季內次數、選項結算與存檔狀態（純邏輯，不依賴 cc）
 *
 * 流程：進場景 → encounter(sceneId) 抽一位在場武將＋台詞（扣本季該地點次數）→ 玩家點選項 → choose(choiceId)
 *       回傳好感／銀兩的變化量，由呼叫端套用（友誼服務、錢包）。
 * 規則：每季每地點最多 limits.perSeasonPerLocation 次；換季整季重置；有未選完的偶遇時不能再開新的。
 * 存檔：serialize() 回傳可 JSON 化的狀態，restore 用同一份狀態重建（重新整理遊戲不會退次數）。
 * 不負責：銀兩扣款／加錢（呼叫端）、好感寫入（呼叫端）、武將名稱查表（呼叫端傳入 name 替換 {name}）。
 */

export interface EncounterEffect {
    /** 對該武將的好感變化（小幅，通常 −5～+5） */
    readonly friendship?: number;
    /** 銀兩變化（正＝得到，負＝花費） */
    readonly silver?: number;
}

export interface EncounterChoice {
    readonly id: string;
    /** 玩家看到的選項文字（白話繁中） */
    readonly label: string;
    /** 選後的回應，可含 {name} */
    readonly reply: string;
    readonly effect: EncounterEffect;
}

export interface EncounterLocation {
    readonly sceneId: string;
    /** 可能遇到的在場武將 uid（抽一位） */
    readonly pool: readonly string[];
    /** 開場台詞，可含 {name} */
    readonly line: string;
    readonly choices: readonly EncounterChoice[];
}

export interface EncounterData {
    readonly schema: string;
    readonly limits: { readonly perSeasonPerLocation: number };
    readonly locations: readonly EncounterLocation[];
}

export interface PendingEncounter {
    readonly sceneId: string;
    readonly generalId: string;
}

export interface EncounterState {
    seasonIndex: number;
    /** 本季各地點已開過的次數（key＝sceneId） */
    usedBySeason: Record<string, number>;
    pending: PendingEncounter | null;
}

/** 進入地點時畫面要的資料 */
export interface EncounterView {
    readonly sceneId: string;
    readonly generalId: string;
    readonly line: string;
    readonly choices: readonly { readonly id: string; readonly label: string }[];
}

export interface EncounterOutcome {
    readonly sceneId: string;
    readonly generalId: string;
    readonly reply: string;
    readonly effect: EncounterEffect;
}

export type EncounterBlock = 'unknown' | 'exhausted' | 'pending';

/** 只做結構檢查：schema、欄位、選項數 2～3、效果數值範圍、重複 id；sceneId 是否存在要傳入 knownSceneIds。 */
export function validateEncounterData(data: EncounterData, knownSceneIds?: ReadonlySet<string>): string[] {
    const errors: string[] = [];
    if (data.schema !== 'life-encounter-events.v1') errors.push(`unexpected schema ${data.schema}`);
    if (!(data.limits?.perSeasonPerLocation >= 1)) errors.push('perSeasonPerLocation must be >= 1');
    const seen = new Set<string>();
    for (const loc of data.locations) {
        if (seen.has(loc.sceneId)) errors.push(`duplicate location ${loc.sceneId}`);
        seen.add(loc.sceneId);
        if (knownSceneIds && !knownSceneIds.has(loc.sceneId)) errors.push(`unknown sceneId ${loc.sceneId}`);
        if (loc.pool.length < 1) errors.push(`${loc.sceneId} has empty pool`);
        if (!loc.line) errors.push(`${loc.sceneId} missing line`);
        if (loc.choices.length < 2 || loc.choices.length > 3) errors.push(`${loc.sceneId} needs 2-3 choices`);
        const ids = new Set<string>();
        for (const c of loc.choices) {
            if (ids.has(c.id)) errors.push(`${loc.sceneId} duplicate choice ${c.id}`);
            ids.add(c.id);
            if (!c.label || !c.reply) errors.push(`${loc.sceneId}/${c.id} missing text`);
            const f = c.effect.friendship ?? 0;
            const s = c.effect.silver ?? 0;
            if (Math.abs(f) > 5) errors.push(`${loc.sceneId}/${c.id} friendship out of range`);
            if (Math.abs(s) > 50) errors.push(`${loc.sceneId}/${c.id} silver out of range`);
        }
    }
    return errors;
}

export function emptyEncounterState(): EncounterState {
    return { seasonIndex: 0, usedBySeason: {}, pending: null };
}

export class LifeEncounterModel {
    private readonly _byScene = new Map<string, EncounterLocation>();
    private _state: EncounterState;

    public constructor(private readonly _data: EncounterData, state?: EncounterState) {
        for (const loc of _data.locations) this._byScene.set(loc.sceneId, loc);
        this._state = state
            ? { seasonIndex: state.seasonIndex, usedBySeason: { ...state.usedBySeason }, pending: state.pending ? { ...state.pending } : null }
            : emptyEncounterState();
    }

    public get state(): Readonly<EncounterState> { return this._state; }

    public hasLocation(sceneId: string): boolean { return this._byScene.has(sceneId); }

    public remainingAt(sceneId: string): number {
        const used = this._state.usedBySeason[sceneId] ?? 0;
        return Math.max(0, this._data.limits.perSeasonPerLocation - used);
    }

    /** 能否在此地點開偶遇；回 null 表示可以，否則回阻擋原因。 */
    public blockedReason(sceneId: string): EncounterBlock | null {
        if (!this._byScene.has(sceneId)) return 'unknown';
        if (this._state.pending) return 'pending';
        if (this.remainingAt(sceneId) <= 0) return 'exhausted';
        return null;
    }

    /**
     * 開一次偶遇：rng 回傳 [0,1)，用來從 pool 抽一位武將。
     * 成功會扣本季該地點次數並記下待選的偶遇；被擋下回 null 且不改狀態。
     */
    public encounter(sceneId: string, rng: () => number): EncounterView | null {
        if (this.blockedReason(sceneId) !== null) return null;
        const loc = this._byScene.get(sceneId)!;
        if (loc.pool.length === 0) return null; // 空池沒人可遇，不扣次數、不留待選
        const idx =Math.min(loc.pool.length - 1, Math.floor(rng() * loc.pool.length));
        const generalId = loc.pool[idx];
        this._state.usedBySeason[sceneId] = (this._state.usedBySeason[sceneId] ?? 0) + 1;
        this._state.pending = { sceneId, generalId };
        return {
            sceneId,
            generalId,
            line: loc.line,
            choices: loc.choices.map((c) => ({ id: c.id, label: c.label })),
        };
    }

    /** 玩家選一個選項；沒有待選偶遇或選項 id 不存在回 null。 */
    public choose(choiceId: string): EncounterOutcome | null {
        const pending = this._state.pending;
        if (!pending) return null;
        const loc = this._byScene.get(pending.sceneId);
        const choice = loc?.choices.find((c) => c.id === choiceId);
        if (!loc || !choice) return null;
        this._state.pending = null;
        return { sceneId: pending.sceneId, generalId: pending.generalId, reply: choice.reply, effect: { ...choice.effect } };
    }

    /** 換季：季序號變大才重置次數；同季或倒退不處理。待選中的偶遇保留。 */
    public onSeasonChange(seasonIndex: number): boolean {
        if (seasonIndex <= this._state.seasonIndex) return false;
        this._state = { seasonIndex, usedBySeason: {}, pending: this._state.pending };
        return true;
    }

    public serialize(): EncounterState {
        return { seasonIndex: this._state.seasonIndex, usedBySeason: { ...this._state.usedBySeason }, pending: this._state.pending ? { ...this._state.pending } : null };
    }
}

/** 把台詞裡的 {name} 換成武將名（呼叫端查表後傳入）。 */
export function fillEncounterName(text: string, name: string): string {
    return text.split('{name}').join(name);
}
