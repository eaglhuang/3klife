// @spec-source → 武將台詞系統（PROG-2-9964）；同僚／對手閒聊對話（pairs，PROG-2-11283）
/**
 * PairDialogueService — 兩位武將之間的同僚或對手閒聊（400＋25 對，每對 1～2 組一來一往）。
 *
 * 台詞依語系拆成 data/pair-dialogues/<locale>.json（內容為 "甲__乙" → { relation, lines: [{ A, B }] }），
 * 只在第一次需要時載入該語系檔，不整包常駐（手機記憶體優先）。純邏輯：實際讀檔／釋放由注入的 loader 負責，
 * 與 LobbyLineService 相同的載入方式（缺語系退回 zh-TW）。
 * A 句為資料鍵的前一位武將所說、B 句為後一位所說；呼叫端用 pick(x, y) 時會自動依順序對調。
 * 用法：先 ensure() 預載（非同步），之後 pick(甲, 乙, 上一句) 同步取句。
 */
export type PairDialogueLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

import { isAdultId } from '../systems/AdultGate';

export const PAIR_DIALOGUE_DIR = 'data/pair-dialogues';
export const PAIR_DIALOGUE_LOCALES: readonly PairDialogueLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FALLBACK_LOCALE: PairDialogueLocale = 'zh-TW';

export interface PairExchange {
    A: string;
    B: string;
}

export interface PairEntry {
    relation: string;
    lines: PairExchange[];
}

/** 單一語系檔：「甲__乙」 → 對話組 */
export type PairDialogueFile = Record<string, PairEntry>;

export interface PairDialogueLoader {
    load(path: string): Promise<unknown | null>;
    release(path: string): void;
}

export interface PairDialogueServiceDeps {
    loader: PairDialogueLoader;
    locale: () => string;
    random?: () => number;
    /** 預設走 AdultGate；任一方未成年（或年齡不明）就當沒有這對（夫妻、約喝酒整組一起擋） */
    isAdult?: (generalId: string) => boolean;
}

/** 取到的一組：first 說 text，second 回 reply；lineId 供連點換句比對 */
export interface PairDialoguePick {
    first: string;
    second: string;
    text: string;
    reply: string;
    relation: string;
    lineId: string;
}

export function pairDialogueKey(x: string, y: string): string {
    return `${x}__${y}`;
}

export function pairDialoguePath(locale: string): string {
    return `${PAIR_DIALOGUE_DIR}/${locale}`;
}

function normalizeLocale(raw: string): PairDialogueLocale {
    return (PAIR_DIALOGUE_LOCALES as readonly string[]).includes(raw) ? (raw as PairDialogueLocale) : FALLBACK_LOCALE;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

/** 語系檔外層是 { version, locale, data }，對話表在 data；沒有外層的也收 */
function toPairFile(raw: unknown): PairDialogueFile | null {
    if (!isRecord(raw)) return null;
    const body = 'data' in raw ? raw.data : raw;
    return isRecord(body) ? (body as PairDialogueFile) : null;
}

export class PairDialogueService {
    private _data: PairDialogueFile | null = null;
    private _path: string | null = null;
    private _pending: Promise<boolean> | null = null;
    private readonly _random: () => number;

    constructor(private readonly _deps: PairDialogueServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 確保語系檔已載入（重複呼叫不重讀）。回傳是否已有可用檔。 */
    public ensure(): Promise<boolean> {
        if (this._data) return Promise.resolve(true);
        if (this._pending) return this._pending;
        this._pending = this._load().finally(() => { this._pending = null; });
        return this._pending;
    }

    /** 兩人之間的關係字串（同僚、父子…）；檔未載入或沒有這對時回 null（PROG-2-11395）。 */
    public relationOf(x: string, y: string): string | null {
        const key = this._findKey(x, y);
        return key === null || !this._data ? null : this._data[key].relation;
    }

    /** 兩人之間是否有對話（不論順序）。檔未載入時回 false。 */
    public hasPair(x: string, y: string): boolean {
        return this._findKey(x, y) !== null;
    }

    /** 同步取一組對話：檔未載入、或兩人無對話時回 null。有第二組可選時避開上一句。 */
    public pick(x: string, y: string, lastLineId: string | null = null): PairDialoguePick | null {
        const key = this._findKey(x, y);
        if (!this._data || key === null) return null;
        const entry = this._data[key];
        const usable = entry.lines
            .map((line, index) => ({ line, index }))
            .filter(({ line }) => typeof line.A === 'string' && line.A.trim() && typeof line.B === 'string' && line.B.trim());
        if (usable.length === 0) return null;
        const lineIdOf = (index: number) => `pair:${key}:${index}`;
        const candidates = usable.length > 1 && lastLineId
            ? usable.filter(({ index }) => lineIdOf(index) !== lastLineId)
            : usable;
        const pool = candidates.length > 0 ? candidates : usable;
        const chosen = pool[Math.min(pool.length - 1, Math.floor(this._random() * pool.length))];
        const firstIsX = key.startsWith(`${x}__`);
        const [first, second] = firstIsX ? [x, y] : [y, x];
        return {
            first,
            second,
            text: chosen.line.A.trim(),
            reply: chosen.line.B.trim(),
            relation: entry.relation,
            lineId: lineIdOf(chosen.index),
        };
    }

    /** 離開大廳或換語系時釋放已載入的語系檔。 */
    public releaseAll(): void {
        if (this._path) this._deps.loader.release(this._path);
        this._path = null;
        this._data = null;
    }

    private _findKey(x: string, y: string): string | null {
        if (!this._data) return null;
        if (x === y) return null;
        const adult = this._deps.isAdult ?? isAdultId;
        if (!adult(x) || !adult(y)) return null;
        if (this._data[pairDialogueKey(x, y)]) return pairDialogueKey(x, y);
        if (this._data[pairDialogueKey(y, x)]) return pairDialogueKey(y, x);
        return null;
    }

    private async _load(): Promise<boolean> {
        const want = normalizeLocale(this._deps.locale());
        const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
        for (const locale of order) {
            const path = pairDialoguePath(locale);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            const file = toPairFile(raw);
            if (file) {
                this._data = file;
                this._path = path;
                return true;
            }
        }
        return false;
    }
}
