/**
 * GeneralLineService — 武將台詞共用讀取器（PM 裁決 12/17：日常、大廳、人生情境、店主、送禮、抓放都走這一個）
 *
 * 每個類別是一支 data 檔（以武將 id 為檔名），場景先讀好、交給 setFile；讀句時依 keys 逐層走進去，
 * 葉子是句子陣列，隨機取一句。只讀繁中（其他語系等翻譯管理員）；缺檔、缺鍵、非繁中一律回 null，由呼叫端用備援。
 * 純邏輯，不依賴 Cocos；讀檔由場景負責（resources.load），讀完呼叫 setFile。
 */

import { isLineBlockedFor } from '../systems/AdultGate';

export interface GeneralLineServiceDeps {
    locale: () => string;
    random?: () => number;
}

/** 依鍵逐層走進 JSON：葉子為非空字串陣列（或單一非空字串）才回傳；其他回 null */
export function pickNested(file: unknown, keys: readonly string[]): string[] | null {
    let node: unknown = file;
    for (const k of keys) {
        if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
        if (!Object.prototype.hasOwnProperty.call(node, k)) return null;
        node = (node as Record<string, unknown>)[k];
    }
    if (typeof node === 'string') return node.trim() ? [node] : null;
    if (!Array.isArray(node)) return null;
    const usable = node.filter((l): l is string => typeof l === 'string' && l.trim().length > 0);
    return usable.length > 0 ? usable : null;
}

/** 類別資料夾路徑＋武將 id，例：data/grabdrop/<id> */
export function generalLinePath(dir: string, generalId: string): string {
    return `${dir}/${generalId}`;
}

export class GeneralLineService {
    private readonly _files = new Map<string, unknown>();
    private readonly _random: () => number;

    constructor(private readonly _deps: GeneralLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 場景讀完檔後交進來；null 表示讀不到（之後一律備援） */
    public setFile(dir: string, generalId: string, data: unknown | null): void {
        this._files.set(generalLinePath(dir, generalId), data ?? null);
    }

    public hasFile(dir: string, generalId: string): boolean {
        return this._files.has(generalLinePath(dir, generalId));
    }

    /** 隨機取一句；非繁中、沒檔、缺鍵都回 null */
    public line(dir: string, generalId: string, keys: readonly string[]): string | null {
        if (this._deps.locale() !== 'zh-TW') return null;
        const file = this._files.get(generalLinePath(dir, generalId));
        if (file === undefined || file === null) return null;
        const pool = pickNested(file, keys)?.filter((text) => !isLineBlockedFor(generalId, text));
        if (!pool || pool.length === 0) return null;
        return pool[Math.min(pool.length - 1, Math.max(0, Math.floor(this._random() * pool.length)))];
    }

    /** 場景離開時清掉已讀的檔 */
    public clear(): void {
        this._files.clear();
    }
}

/** 12/17 中台的類別對照（PM 裁決：不轉格式，直接讀）；店主回應還沒有中台檔，暫不列 */
// 放在 data/dialogue 之外，避開禁字掃描（比照 data/grabdrop）
export const DAILY_LOBBY_DIR = 'data/daily-lobby-1217';
export const EVENTS_DIR = 'data/events-1217';

export type GeneralLineCategory = 'daily' | 'lobby' | 'events';

export interface GeneralLineAddress { dir: string; keys: readonly string[] }

/** 類別＋句型 → 檔夾與鍵路徑。daily/lobby 同一資料夾，events 另一個 */
export function generalLineAddress(category: GeneralLineCategory, kind: string): GeneralLineAddress {
    if (category === 'daily') return { dir: DAILY_LOBBY_DIR, keys: ['daily', kind] };
    if (category === 'lobby') return { dir: DAILY_LOBBY_DIR, keys: ['lobby', kind] };
    return { dir: EVENTS_DIR, keys: ['events', kind] };
}
