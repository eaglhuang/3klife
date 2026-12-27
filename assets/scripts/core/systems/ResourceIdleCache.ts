/**
 * ResourceIdleCache — 正式版的閒置快取與記憶體預算。純邏輯，執行期不依賴 cc。
 *
 * 夾在帳目層（ResourceHubCore）與真正的載入器之間：帳目歸零時不立刻還給引擎，先留在閒置區，
 * 再借到就直接用；超過預算、張數或時限，從最久沒用的開始還。
 *
 * 只透過載入當下拿到的 LoadedAsset.dispose() 歸還，每份恰好一次；估算大小只讀不放。
 * 同一路徑的併發合併由帳目層負責，所以同一把 key 在這裡不會同時有兩份。
 */
import type { AssetRequest, DirItem, LoadedAsset, ResourceBackend, ResKind } from './ResourceScope';

export interface MemoryBudget {
    /** 使用中＋閒置的估算上限；只會擠掉閒置的，使用中的不動 */
    totalBytes: number;
    /** 閒置區上限；0＝不留閒置，歸零立刻放 */
    idleBytes: number;
    /** 閒置區最多幾份 */
    idleEntries: number;
    /** 閒置多久就放；在載入、歸還與 sweep() 時檢查，沒有計時器 */
    idleMs: number;
    /** 分類上限（使用中＋閒置＋外部快取）；超過時只擠掉該類閒置的。不給就不分類限制 */
    categoryBytes?: Partial<Record<MemCategory, number>>;
}

/** texture＝顯示用貼圖；image＝解碼後留著的原圖；audio；other＝資料、字型等 */
export type MemCategory = 'texture' | 'image' | 'audio' | 'other';
export const MEM_CATEGORIES: readonly MemCategory[] = ['texture', 'image', 'audio', 'other'];

export function categoryOf(kind: ResKind): MemCategory {
    if (kind === 'image' || kind === 'audio') return kind;
    return kind === 'json' || kind === 'font' || kind === 'effect' || kind === 'material' ? 'other' : 'texture';
}

export type MemoryTier = 'mobile' | 'desktop';

const MB = 1024 * 1024;

/** 起始值，尚未用實機量測校正 */
export const MEMORY_BUDGETS: Readonly<Record<MemoryTier, Readonly<MemoryBudget>>> = {
    // 規格「記憶體與貼圖」2026-12-27 暫定：顯示貼圖 120、其中可留快取 40、解碼原圖 15、音訊 20
    mobile: {
        totalBytes: 155 * MB, idleBytes: 40 * MB, idleEntries: 48, idleMs: 60_000,
        categoryBytes: { texture: 120 * MB, image: 15 * MB, audio: 20 * MB },
    },
    desktop: { totalBytes: 512 * MB, idleBytes: 128 * MB, idleEntries: 200, idleMs: 300_000 },
};

/** 佔記憶體的物件 → 估算位元組。用物件當 key，同一張貼圖被多張小圖共用時只算一次 */
export type MeasuredUnits = Map<unknown, number>;
export type MeasureAsset = (req: AssetRequest, asset: unknown) => MeasuredUnits;

/** 量不到大小的種類給的固定估值 */
const NOMINAL_BYTES: Readonly<Record<ResKind, number>> = {
    sprite: 64 * 1024, texture: 64 * 1024, image: 64 * 1024, atlas: 64 * 1024, spine: 256 * 1024,
    json: 128 * 1024, prefab: 64 * 1024, font: 2 * MB, audio: 512 * 1024, material: 4 * 1024, effect: 16 * 1024,
};

/** 解碼後的聲音：44.1 kHz、雙聲道、每點 4 bytes */
const AUDIO_BYTES_PER_SECOND = 44100 * 2 * 4;

/** 一張圖佔多少：ASTC 依區塊算（每塊 16 bytes），其他一律當 RGBA。formats＝引擎的 Texture2D.PixelFormat（名稱對數值） */
export function textureBytes(image: any, formats?: Record<string, unknown> | null): number {
    const w = Number(image?.width ?? 0), h = Number(image?.height ?? 0);
    if (!(w > 0 && h > 0)) return 0;
    const format = image.getPixelFormat?.() ?? image.format;
    if (formats && format !== undefined) {
        const name = Object.keys(formats).find((k) => formats[k] === format && /ASTC_\d+x\d+/.test(k));
        const block = name?.match(/ASTC_(\d+)x(\d+)/);
        if (block) return Math.ceil(w / Number(block[1])) * Math.ceil(h / Number(block[2])) * 16;
    }
    return w * h * 4;
}

let pixelFormats: Record<string, unknown> | null = null;
/** 接引擎時給一次（本檔不依賴 cc）；沒給就都當未壓縮，只會早一點淘汰 */
export function setPixelFormats(formats: Record<string, unknown> | null): void { pixelFormats = formats; }

function addPixels(units: MeasuredUnits, image: any): void {
    const bytes = textureBytes(image, pixelFormats);
    if (bytes > 0) units.set(image, bytes);
}

function addFrame(units: MeasuredUnits, frame: any): void {
    // 引擎合圖後 texture 會指到共用的大圖，原圖留在 original
    addPixels(units, frame?.original?._texture ?? frame?.texture);
}

function addAsset(units: MeasuredUnits, kind: ResKind, asset: any): void {
    const before = units.size;
    let known = false;
    if (kind === 'sprite') addFrame(units, asset);
    else if (kind === 'texture' || kind === 'image') addPixels(units, asset);
    else if (kind === 'atlas') (asset?.getSpriteFrames?.() ?? []).forEach((f: unknown) => addFrame(units, f));
    else if (kind === 'spine') (asset?.textures ?? []).forEach((t: unknown) => addPixels(units, t));
    else if (kind === 'audio') {
        const seconds = Number(asset?.getDuration?.() ?? 0);
        if (seconds > 0) { units.set(asset, Math.ceil(seconds * AUDIO_BYTES_PER_SECOND)); known = true; }
    }
    if (!known && units.size === before) units.set(asset, NOMINAL_BYTES[kind]);
}

export const measureAsset: MeasureAsset = (req, asset) => {
    const units: MeasuredUnits = new Map();
    if (req.dir) itemsOf(asset).forEach((item) => addAsset(units, req.kind, item.asset));
    else addAsset(units, req.kind, asset);
    return units;
};

/** 去重後的位元組合計 */
class Meter {
    public bytes = 0;
    public sizeOf(unit: unknown): number | undefined { return this.counts.get(unit)?.bytes; }
    private readonly counts = new Map<unknown, { n: number; bytes: number }>();

    public add(units: MeasuredUnits): void {
        units.forEach((bytes, unit) => {
            const row = this.counts.get(unit);
            if (row) { row.n++; return; }
            this.counts.set(unit, { n: 1, bytes });
            this.bytes += bytes;
        });
    }

    public remove(units: MeasuredUnits): void {
        units.forEach((_, unit) => {
            const row = this.counts.get(unit);
            if (!row || --row.n > 0) return;
            this.counts.delete(unit);
            this.bytes -= row.bytes;
        });
    }
}

interface Held {
    readonly key: string;
    readonly req: AssetRequest;
    readonly loaded: LoadedAsset;
    readonly units: MeasuredUnits;
    idleSince: number;
}

export interface IdleCacheStats {
    usedEntries: number;
    idleEntries: number;
    /** 估算值，不是引擎實測 */
    usedBytes: number;
    idleBytes: number;
    /** 閒置全清掉仍超過總預算 */
    overBudget: boolean;
    hits: number;
    misses: number;
    evictions: number;
}

export interface IdleCacheOptions {
    budget: MemoryBudget;
    measure?: MeasureAsset;
    /** 留著也省不了載入的（例如底層本來就常駐）回 true，歸零直接還 */
    skipIdle?: (req: AssetRequest) => boolean;
    now?: () => number;
    /** 引擎物件還能不能用；預設只看 isValid === false */
    isAlive?: (engineObject: unknown) => boolean;
}

const keyOf = (r: AssetRequest): string => `${r.bundle ?? 'resources'}|${r.kind}|${r.dir ? 'dir' : 'one'}|${r.path}`;

const itemsOf = (asset: unknown): DirItem[] => (Array.isArray(asset) ? asset : []);

const stillValid = (x: any): boolean => x?.isValid !== false;

export class ResourceIdleCache implements ResourceBackend {
    /** 依閒置先後排，第一個最久沒用 */
    private readonly idle = new Map<string, Held>();
    private readonly all = new Meter();
    private readonly used = new Meter();
    private readonly byCategory = new Map<MemCategory, Meter>(MEM_CATEGORIES.map((c) => [c, new Meter()]));
    /** 使用中與閒置的每一份（查某筆借用佔多少） */
    private readonly live = new Map<string, Held>();
    /** 不經本快取的佔用（BigImage 等），算進分類上限 */
    private externalBytes: (category: MemCategory) => number = () => 0;
    private usedEntries = 0;
    private hits = 0;
    private misses = 0;
    private evictions = 0;
    private budget: MemoryBudget;
    private readonly measure: MeasureAsset;
    private readonly now: () => number;
    private readonly alive: (engineObject: unknown) => boolean;

    constructor(private readonly backend: ResourceBackend, private readonly opts: IdleCacheOptions) {
        this.budget = { ...opts.budget };
        this.measure = opts.measure ?? measureAsset;
        this.now = opts.now ?? Date.now;
        this.alive = opts.isAlive ?? stillValid;
    }

    public async load(req: AssetRequest): Promise<LoadedAsset> {
        const key = keyOf(req);
        const hit = this.idle.get(key);
        if (hit) {
            this.idle.delete(key);
            if (this.isAlive(hit)) {
                this.hits++;
                return this.lend(hit);
            }
            // 帳目層還在登記這筆借用，先讓它登記完，免得還的時候重入
            await null;
            this.giveUp(hit);
        }
        this.misses++;
        const loaded = await this.backend.load(req);
        let units: MeasuredUnits;
        try {
            units = this.measure(req, loaded.asset);
        } catch (e) {
            console.warn('[ResourceIdleCache] measure failed', req.path, e);
            units = new Map([[loaded.asset, NOMINAL_BYTES[req.kind]]]);
        }
        // 同一物件兩次量到不同大小時沿用第一次的，兩本帳才對得起來
        units.forEach((bytes, unit) => { units.set(unit, this.all.sizeOf(unit) ?? bytes); });
        const held: Held = { key, req, loaded, units, idleSince: 0 };
        this.all.add(units);
        this.byCategory.get(categoryOf(req.kind))!.add(units);
        this.live.set(key, held);
        const lent = this.lend(held);
        this.sweep();
        return lent;
    }

    public has(req: AssetRequest): boolean { return this.backend.has(req); }

    public instantiate(source: Parameters<ResourceBackend['instantiate']>[0]): ReturnType<ResourceBackend['instantiate']> {
        return this.backend.instantiate(source);
    }

    private lend(held: Held): LoadedAsset {
        this.used.add(held.units);
        this.usedEntries++;
        let returned = false;
        return {
            asset: held.loaded.asset,
            dispose: () => {
                if (returned) return;
                returned = true;
                this.used.remove(held.units);
                this.usedEntries--;
                this.park(held);
            },
        };
    }

    private park(held: Held): void {
        let size = 0;
        held.units.forEach((bytes) => { size += bytes; });
        // 單份就超過閒置上限的直接還，免得先把其他閒置的全擠掉
        if (size > this.budget.idleBytes || this.budget.idleBytes <= 0
            || this.opts.skipIdle?.(held.req) || this.idle.has(held.key) || !this.isAlive(held)) {
            this.giveUp(held);
        } else {
            held.idleSince = this.now();
            this.idle.set(held.key, held);
        }
        this.sweep();
    }

    /** 被別處強制銷毀過的不能再借出去 */
    private isAlive(held: Held): boolean {
        if (held.req.kind === 'json') return true;   // 純資料，沒有引擎物件
        const parts = held.req.dir ? itemsOf(held.loaded.asset).map((item) => item.asset) : [held.loaded.asset];
        return parts.concat(Array.from(held.units.keys())).every((x) => this.alive(x));
    }

    /** 還給引擎；呼叫前必須已不在閒置區，也沒有人在用 */
    private giveUp(held: Held): void {
        this.all.remove(held.units);
        this.byCategory.get(categoryOf(held.req.kind))!.remove(held.units);
        if (this.live.get(held.key) === held) this.live.delete(held.key);
        try { held.loaded.dispose(); } catch (e) { console.warn('[ResourceIdleCache] dispose failed', held.req.path, e); }
    }

    private evictOldest(): void {
        const held = this.idle.values().next().value as Held;
        this.idle.delete(held.key);
        this.evictions++;
        this.giveUp(held);
    }

    private idleBytes(): number { return this.all.bytes - this.used.bytes; }

    public setExternalBytes(read: (category: MemCategory) => number): void { this.externalBytes = read; }

    /** 這個分類目前佔多少（含外部快取） */
    public bytesIn(category: MemCategory): number { return this.byCategory.get(category)!.bytes + this.externalBytes(category); }

    /** 某一筆借用估算佔多少；查不到回 0 */
    public bytesOf(bundle: string, kind: ResKind, path: string): number {
        const held = this.live.get(keyOf({ bundle, kind, path, dir: false })) ?? this.live.get(keyOf({ bundle, kind, path, dir: true }));
        let size = 0;
        held?.units.forEach((bytes) => { size += bytes; });
        return size;
    }

    /** 某一類的閒置全放（切畫面時放掉解碼原圖） */
    public trimCategory(category: MemCategory, maxBytes = 0): void {
        for (const [key, held] of Array.from(this.idle)) {
            if (maxBytes > 0 && this.bytesIn(category) <= maxBytes) return;
            if (categoryOf(held.req.kind) !== category) continue;
            this.idle.delete(key);
            this.evictions++;
            this.giveUp(held);
        }
    }

    /** 依預算與時限淘汰；可由定時器或切場景時呼叫 */
    public sweep(): void {
        const b = this.budget;
        MEM_CATEGORIES.forEach((category) => {
            const cap = b.categoryBytes?.[category];
            if (cap !== undefined && this.bytesIn(category) > cap) this.trimCategory(category, cap);
        });
        const now = this.now();
        while (this.idle.size > 0) {
            const oldest = this.idle.values().next().value as Held;
            if (this.idle.size <= b.idleEntries && this.idleBytes() <= b.idleBytes && this.all.bytes <= b.totalBytes
                && now - oldest.idleSince < b.idleMs) return;
            this.evictOldest();
        }
    }

    /** 閒置區縮到指定大小以下；不給就全清（記憶體警告、切大場景） */
    public trimIdle(maxBytes = 0): void {
        while (this.idle.size > 0 && (maxBytes <= 0 || this.idleBytes() > maxBytes)) this.evictOldest();
    }

    public setBudget(budget: Partial<MemoryBudget>): void {
        const next: Record<string, unknown> = { ...this.budget };
        Object.entries(budget).forEach(([k, v]) => { if (v !== undefined) next[k] = v; });
        this.budget = next as unknown as MemoryBudget;
        this.sweep();
    }

    public getBudget(): MemoryBudget { return { ...this.budget }; }

    public stats(): IdleCacheStats {
        return {
            usedEntries: this.usedEntries, idleEntries: this.idle.size,
            usedBytes: this.used.bytes, idleBytes: this.idleBytes(),
            overBudget: this.used.bytes > this.budget.totalBytes,
            hits: this.hits, misses: this.misses, evictions: this.evictions,
        };
    }
}
