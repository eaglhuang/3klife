// @spec-source → 學府培育事件台詞庫規格書（PROG-2-11449）；武將台詞系統（PROG-2-9964）
/**
 * AcademyLineBank — 學府培育事件台詞庫的本機 adapter（純邏輯，不依賴 cc）。
 *
 * 台詞庫用「中台台詞庫匯入格式」（3klife-dialogue-library v1）存放，與中台是同一份資料：
 * - 快取鍵 = 分桶欄位（排序鍵 JSON）的 SHA-256 前 24 碼，與 3klife-npc-brain 的 compute_cache_key 完全一致，
 *   所以「本機用鍵取句」與「中台用鍵取句」拿到的是同一組句子。
 * - 取句規則與中台相同：同鍵多句時挑「已出現次數最少」的，平手隨機（中台 DialogueLibrary.pick）。
 * - 單機版走本機檔（resources 的 JSON），連線版同一把鍵送中台；兩邊格式不用轉換。
 *
 * 學員不是特定武將，所以台詞放在共用武將鍵（ACADEMY_SHARED_GENERAL_ID）下，性格（Loyal／Brave／Wise／Playful）分桶。
 * 用法：先 ensure() 載入（非同步），之後 pickByContext／pickByKey 同步取句。離開學府時 releaseAll() 釋放。
 *
 * Unity 對照：像一個 ScriptableObject 台詞表加一個 Dictionary<鍵, 句子清單>，載入後用鍵查表。
 */
import { sha256, toHex, utf8Encode } from '../../shared/foundation/Sha256';

export const ACADEMY_LINES_PATH = 'data/academy-lines/academy-lines.library';
export const ACADEMY_SHARED_GENERAL_ID = '*';
export const DIALOGUE_LIBRARY_FORMAT = '3klife-dialogue-library';
export const DIALOGUE_BUCKET_VERSION = 3;

export type AcademyLineLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

/** 中台台詞庫的分桶欄位（與 npc-brain DialogueBuckets.as_dict 同形；targetId 只有對象是武將時才有） */
export interface DialogueLibraryBucket {
    bucketVersion: number;
    generalId: string;
    personality: string;
    mood: string;
    relationBucket: number;
    worldPhase: string;
    interactionType: string;
    scene: string;
    contextTag: string;
    targetId?: string;
}

/** 匯入格式的一列（欄位名同中台匯出／匯入） */
export interface DialogueLibraryLine {
    key: string;
    generalId: string;
    bucket: DialogueLibraryBucket;
    textZhTw: string;
    textEn?: string | null;
    textJa?: string | null;
    textZhCn?: string | null;
    model?: string | null;
    createdAt?: string;
    promptVersion?: string | null;
    qualityScore?: number | null;
    extra?: Record<string, unknown>;
    status: 'active' | 'retired';
    servedCount?: number;
}

export interface DialogueLibraryPayload {
    format: string;
    version: number;
    count?: number;
    lines: DialogueLibraryLine[];
}

/** 取到的一句：lineId 為 `<鍵>:<句序>`，供連續取句時避開上一句 */
export interface AcademyLinePick {
    text: string;
    key: string;
    lineId: string;
}

/** 讀檔／釋放介面（與 createResourcesLifeSkillLineLoader 同形，可直接共用） */
export interface AcademyLineLoader {
    load(path: string): Promise<unknown | null>;
    release(path: string): void;
}

/** 排序鍵 JSON：與 Python json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False) 輸出相同 */
export function sortedBucketJson(bucket: DialogueLibraryBucket): string {
    const src = bucket as unknown as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(src).sort()) {
        if (src[k] !== undefined) sorted[k] = src[k];
    }
    return JSON.stringify(sorted);
}

/** 中台快取鍵（SHA-256 前 24 碼） */
export function dialogueLibraryKey(bucket: DialogueLibraryBucket): string {
    return toHex(sha256(utf8Encode(sortedBucketJson(bucket)))).slice(0, 24);
}

/** 學員台詞的分桶（情境來自 academy-line-contexts.json，其餘固定） */
export function academyLineBucket(ctx: {
    contextKey: string; personality: string; mood: string; relationBucket: number; interactionType: string; scene: string;
}, worldPhase = 'tripartite'): DialogueLibraryBucket {
    return {
        bucketVersion: DIALOGUE_BUCKET_VERSION,
        generalId: ACADEMY_SHARED_GENERAL_ID,
        personality: ctx.personality,
        mood: ctx.mood,
        relationBucket: ctx.relationBucket,
        worldPhase,
        interactionType: ctx.interactionType,
        scene: ctx.scene,
        contextTag: ctx.contextKey,
    };
}

export function isDialogueLibraryPayload(raw: unknown): raw is DialogueLibraryPayload {
    const p = raw as Partial<DialogueLibraryPayload> | null;
    return !!p && typeof p === 'object' && p.format === DIALOGUE_LIBRARY_FORMAT && Array.isArray(p.lines);
}

function textOf(line: DialogueLibraryLine, locale: AcademyLineLocale): string {
    const localized = locale === 'en' ? line.textEn : locale === 'ja' ? line.textJa : locale === 'zh-CN' ? line.textZhCn : line.textZhTw;
    const text = (localized ?? '').trim();
    return text.length > 0 ? text : (line.textZhTw ?? '').trim();
}

export class AcademyLineBank {
    private readonly _byKey = new Map<string, DialogueLibraryLine[]>();
    private readonly _byContext = new Map<string, string>();
    private readonly _served = new Map<string, number>();
    private _pending: Promise<boolean> | null = null;
    private _loaded = false;

    constructor(
        private readonly _loader: AcademyLineLoader,
        private readonly _random: () => number = Math.random,
        private readonly _path: string = ACADEMY_LINES_PATH,
    ) {}

    /** 直接餵一份已讀好的匯入檔（測試或中台回傳時用）；只收 active 句，壞資料回 false */
    public load(raw: unknown): boolean {
        if (!isDialogueLibraryPayload(raw)) return false;
        this._byKey.clear();
        this._byContext.clear();
        for (const line of raw.lines) {
            if (!line || line.status === 'retired' || typeof line.key !== 'string' || !line.textZhTw?.trim()) continue;
            const list = this._byKey.get(line.key) ?? [];
            list.push(line);
            this._byKey.set(line.key, list);
            const b = line.bucket;
            if (b && typeof b.contextTag === 'string') this._byContext.set(`${b.contextTag}|${b.personality}`, line.key);
        }
        this._loaded = this._byKey.size > 0;
        return this._loaded;
    }

    /** 確保台詞檔已載入（重複呼叫不重讀）。回傳是否可用。 */
    public ensure(): Promise<boolean> {
        if (this._loaded) return Promise.resolve(true);
        if (this._pending) return this._pending;
        this._pending = this._loadFromLoader().finally(() => { this._pending = null; });
        return this._pending;
    }

    public get ready(): boolean {
        return this._loaded;
    }

    /** 所有鍵（測試與除錯用） */
    public keys(): string[] {
        return Array.from(this._byKey.keys());
    }

    /** 某鍵目前可用的句數 */
    public countFor(key: string): number {
        return this._byKey.get(key)?.length ?? 0;
    }

    /** 情境＋性格換鍵；沒有這個情境回 null */
    public keyOfContext(contextKey: string, personality: string): string | null {
        return this._byContext.get(`${contextKey}|${personality}`) ?? null;
    }

    /**
     * 用中台快取鍵取一句（與中台 DialogueLibrary.pick 同規則：已出現次數最少者優先，平手隨機）。
     * lastLineId 有第二句可選時避開。沒有這把鍵回 null。
     */
    public pickByKey(key: string, locale: AcademyLineLocale = 'zh-TW', lastLineId: string | null = null): AcademyLinePick | null {
        const lines = this._byKey.get(key);
        if (!lines || lines.length === 0) return null;
        const indexed = lines.map((line, index) => ({ line, index, id: `${key}:${index}`, text: textOf(line, locale) })).filter((x) => x.text.length > 0);
        if (indexed.length === 0) return null;
        const open = indexed.length > 1 && lastLineId ? indexed.filter((x) => x.id !== lastLineId) : indexed;
        const pool = open.length > 0 ? open : indexed;
        const lowest = Math.min(...pool.map((x) => this._served.get(x.id) ?? 0));
        const least = pool.filter((x) => (this._served.get(x.id) ?? 0) === lowest);
        const chosen = least[Math.min(least.length - 1, Math.floor(this._random() * least.length))];
        this._served.set(chosen.id, lowest + 1);
        return { text: chosen.text, key, lineId: chosen.id };
    }

    /** 情境＋性格取一句（培育事件觸發點的主要入口） */
    public pickByContext(contextKey: string, personality: string, locale: AcademyLineLocale = 'zh-TW', lastLineId: string | null = null): AcademyLinePick | null {
        const key = this.keyOfContext(contextKey, personality);
        return key ? this.pickByKey(key, locale, lastLineId) : null;
    }

    public releaseAll(): void {
        if (this._loaded) this._loader.release(this._path);
        this._byKey.clear();
        this._byContext.clear();
        this._served.clear();
        this._loaded = false;
    }

    private async _loadFromLoader(): Promise<boolean> {
        let raw: unknown | null = null;
        try { raw = await this._loader.load(this._path); } catch { raw = null; }
        return this.load(raw);
    }
}
