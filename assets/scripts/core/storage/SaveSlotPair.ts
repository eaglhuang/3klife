/**
 * SaveSlotPair — 本機存兩份輪流寫＋檢查碼（純函式，不接呼叫端；20261228-1612 v2 第 4 點）。
 * 一次只寫一格，且絕不寫在唯一的好檔上；檢查碼只防寫壞，不是防改檔。
 */
import { saveChecksum } from '../services/PlayerSaveExport';

export interface SaveSlotRecord {
    /** 寫入代數，大的較新 */
    gen: number;
    checksum: string;
    payload: string;
}

/** 兩格的原始內容（讀出什麼放什麼，可能是壞的） */
export interface SaveSlots {
    a: unknown;
    b: unknown;
}

export type SaveSlotName = keyof SaveSlots;

export interface SaveSlotPick {
    /** both-bad＝有寫過但兩格都壞，不可當成新玩家 */
    state: 'ok' | 'empty' | 'both-bad';
    slot: SaveSlotName | null;
    record: SaveSlotRecord | null;
}

export function makeSlot(gen: number, payload: string): SaveSlotRecord {
    return { gen, checksum: saveChecksum(`${gen}:${payload}`), payload };
}

function readSlot(raw: unknown): SaveSlotRecord | null {
    const r = raw as Partial<SaveSlotRecord> | null | undefined;
    if (!r || typeof r.gen !== 'number' || typeof r.payload !== 'string') return null;
    return saveChecksum(`${r.gen}:${r.payload}`) === r.checksum ? (r as SaveSlotRecord) : null;
}

export function pickSlot(slots: SaveSlots): SaveSlotPick {
    const a = readSlot(slots.a);
    const b = readSlot(slots.b);
    if (a && (!b || a.gen >= b.gen)) return { state: 'ok', slot: 'a', record: a };
    if (b) return { state: 'ok', slot: 'b', record: b };
    const written = [slots.a, slots.b].some((raw) => raw !== null && raw !== undefined);
    return { state: written ? 'both-bad' : 'empty', slot: null, record: null };
}

/** 下一次該寫哪一格、寫什麼 */
export function planSlotWrite(slots: SaveSlots, payload: string): { slot: SaveSlotName; record: SaveSlotRecord } {
    const best = pickSlot(slots);
    return { slot: best.slot === 'a' ? 'b' : 'a', record: makeSlot((best.record?.gen ?? 0) + 1, payload) };
}
