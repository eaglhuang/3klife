/**
 * DrawCallProbeFormat — 繪製次數量測工具的純邏輯（不依賴 cc、不碰 DOM，方便單元測試）。
 *
 * 負責：網址開關解析、門檻判斷、每秒序列的環狀保留、超標快照的組字、
 * 節點樹走訪統計（圖層 × 可渲染元件數 × 貼圖名分布）、匯出 JSON。
 *
 * 注意：「各佔幾次」是推估值（每個已啟用的可渲染元件以 1 次計），實際批次合併會讓真實 draw call 更少。
 */

/** 預設門檻：draw call 超過此數才記下快照（可在 DrawCallProbe.ts 的常數改） */
export const DRAW_PROBE_THRESHOLD = 500;
/** 取樣間隔（毫秒） */
export const DRAW_PROBE_SAMPLE_MS = 1000;
/** 每秒序列最多保留筆數（超過丟最舊的；1800 筆約 30 分鐘） */
export const DRAW_PROBE_MAX_SERIES = 1800;
/** 超標快照最多保留筆數 */
export const DRAW_PROBE_MAX_RECORDS = 200;
/** 每筆快照貼圖分布只留前幾名 */
export const DRAW_PROBE_TOP_TEXTURES = 30;

/** 網址開關參數名：?qaDrawProbe=1 才啟用（預設關，正式包行為不變） */
export const DRAW_PROBE_QUERY_KEY = 'qaDrawProbe';

/** 網址是否要求啟用。只有 1／true 算開，其餘（含沒帶）都關。 */
export function drawProbeEnabled(search: string | null | undefined): boolean {
    if (!search) return false;
    const body = search.charAt(0) === '?' ? search.slice(1) : search;
    for (const part of body.split('&')) {
        const eq = part.indexOf('=');
        const key = eq < 0 ? part : part.slice(0, eq);
        const value = eq < 0 ? '' : part.slice(eq + 1);
        if (key !== DRAW_PROBE_QUERY_KEY) continue;
        const v = value.toLowerCase();
        return v === '1' || v === 'true';
    }
    return false;
}

/** 超過門檻才算超標（嚴格大於） */
export function isOverThreshold(draw: number, threshold: number = DRAW_PROBE_THRESHOLD): boolean {
    return Number.isFinite(draw) && draw > threshold;
}

/** 節點樹走訪用的最小介面（cc.Node 轉換後的形狀，測試用假節點也用這個） */
export interface ProbeRenderable {
    /** 'ui'（UIRenderer 系：Sprite／Label 等）或 'mesh'（MeshRenderer） */
    kind: 'ui' | 'mesh';
    /** 元件是否實際啟用（含父節點啟用狀態） */
    enabled: boolean;
    /** 貼圖名（取不到就給空字串） */
    texture: string;
}

export interface ProbeNodeLike {
    name: string;
    children: ProbeNodeLike[];
    renderables: ProbeRenderable[];
}

/** 一個可渲染元件在某圖層下的紀錄 */
export interface RenderRow {
    layer: string;
    kind: 'ui' | 'mesh';
    texture: string;
}

/** 走訪：每個頂層節點名稱當圖層名，底下所有已啟用的可渲染元件都歸到該圖層 */
export function collectRows(topLevel: ProbeNodeLike[]): RenderRow[] {
    const rows: RenderRow[] = [];
    const walk = (node: ProbeNodeLike, layer: string): void => {
        for (const r of node.renderables) {
            if (!r.enabled) continue;
            rows.push({ layer, kind: r.kind, texture: r.texture || '(無貼圖名)' });
        }
        for (const c of node.children) walk(c, layer);
    };
    for (const top of topLevel) walk(top, top.name || '(無名)');
    return rows;
}

export interface LayerStat {
    layer: string;
    renderables: number;
    /** 推估 draw call（每個元件 1 次，未計批次合併） */
    estDraws: number;
}

export interface TextureStat {
    texture: string;
    count: number;
    /** 推估 draw call（同上） */
    estDraws: number;
}

export interface DrawSnapshot {
    /** 取樣時間（Date.now 毫秒） */
    t: number;
    draw: number;
    threshold: number;
    /** 固定寫明：各佔幾次為推估 */
    note: string;
    totalRenderables: number;
    byLayer: LayerStat[];
    byTexture: TextureStat[];
}

export const DRAW_PROBE_NOTE = '各佔幾次為推估（每個已啟用可渲染元件以 1 次計，未計批次合併）';

/** 把走訪結果整理成快照：圖層與貼圖各自依推估次數由大到小排 */
export function buildSnapshot(t: number, draw: number, rows: RenderRow[], threshold: number = DRAW_PROBE_THRESHOLD): DrawSnapshot {
    const layerMap = new Map<string, number>();
    const texMap = new Map<string, number>();
    for (const r of rows) {
        layerMap.set(r.layer, (layerMap.get(r.layer) ?? 0) + 1);
        texMap.set(r.texture, (texMap.get(r.texture) ?? 0) + 1);
    }
    const byLayer: LayerStat[] = [...layerMap.entries()]
        .map(([layer, n]) => ({ layer, renderables: n, estDraws: n }))
        .sort((a, b) => b.estDraws - a.estDraws || a.layer.localeCompare(b.layer));
    const byTexture: TextureStat[] = [...texMap.entries()]
        .map(([texture, n]) => ({ texture, count: n, estDraws: n }))
        .sort((a, b) => b.count - a.count || a.texture.localeCompare(b.texture))
        .slice(0, DRAW_PROBE_TOP_TEXTURES);
    return {
        t,
        draw,
        threshold,
        note: DRAW_PROBE_NOTE,
        totalRenderables: rows.length,
        byLayer,
        byTexture,
    };
}

export interface SeriesPoint {
    t: number;
    draw: number;
}

/** 環狀保留：超過上限丟最舊的（回傳新陣列，不改原陣列） */
export function capTail<T>(list: T[], max: number): T[] {
    return list.length > max ? list.slice(list.length - max) : list.slice();
}

/**
 * 量測資料本體：每秒序列 + 超標快照。
 * sample() 只在超標時才呼叫 rowsFactory（走節點樹很貴，平時不做）。
 */
export class DrawCallProbeStore {
    private _series: SeriesPoint[] = [];
    private _records: DrawSnapshot[] = [];
    private _overCount = 0;
    private _samples = 0;

    constructor(
        public readonly threshold: number = DRAW_PROBE_THRESHOLD,
        private readonly maxSeries: number = DRAW_PROBE_MAX_SERIES,
        private readonly maxRecords: number = DRAW_PROBE_MAX_RECORDS,
    ) {}

    /** 記一筆取樣。回傳是否超標（超標且有給 rowsFactory 時才會產生快照）。 */
    sample(t: number, draw: number, rowsFactory: () => RenderRow[]): boolean {
        if (!Number.isFinite(draw)) return false;
        this._samples += 1;
        this._series.push({ t, draw });
        if (this._series.length > this.maxSeries) this._series = capTail(this._series, this.maxSeries);
        if (!isOverThreshold(draw, this.threshold)) return false;
        this._overCount += 1;
        this._records.push(buildSnapshot(t, draw, rowsFactory(), this.threshold));
        if (this._records.length > this.maxRecords) this._records = capTail(this._records, this.maxRecords);
        return true;
    }

    get samples(): number { return this._samples; }
    get overCount(): number { return this._overCount; }
    get series(): SeriesPoint[] { return this._series.slice(); }
    get records(): DrawSnapshot[] { return this._records.slice(); }

    clear(): void {
        this._series = [];
        this._records = [];
        this._overCount = 0;
        this._samples = 0;
    }

    /** 匯出 JSON 字串（給 console：copy(__qaDrawProbe.exportJson())） */
    toJson(exportedAt: number): string {
        return JSON.stringify({
            exportedAt,
            threshold: this.threshold,
            sampleMs: DRAW_PROBE_SAMPLE_MS,
            samples: this._samples,
            overCount: this._overCount,
            series: this._series,
            records: this._records,
        }, null, 2);
    }
}
