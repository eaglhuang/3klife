// @spec-source → 效能觀察 HUD（派工 perf-hud-v65，觀察用，非正式功能）
/**
 * PerfHudFormat — 效能 HUD 的純邏輯（不依賴 cc、不碰 DOM，方便單元測試）。
 *
 * 負責：位元組換 MB、換場歸零的最高值、進場基準的增減、各行文字組字、開關網址解析、載入次數計算。
 * 不負責：取引擎數值、DOM 元素、定時器（見 PerfHud.ts）。
 */

export const PERF_HUD_REFRESH_SECONDS = 0.5;
/** sessionStorage 鍵：本分頁的載入次數 */
export const PERF_HUD_LOAD_KEY = 'perfHud.loads';

const MB = 1024 * 1024;
const MINUS = '−';
const NO_VALUE = '—';

/** 位元組換整數 MB（四捨五入） */
export function bytesToMb(bytes: number): number {
    return Math.round(bytes / MB);
}

/** 數字不是有限值（取值失敗）就顯示「—」 */
function num(n: number): string {
    return Number.isFinite(n) ? String(n) : NO_VALUE;
}

/** 帶正負號的 MB 差，例如 +2、−1、0 */
export function signedMb(deltaMb: number): string {
    if (!Number.isFinite(deltaMb)) return NO_VALUE;
    if (deltaMb > 0) return `+${deltaMb}`;
    if (deltaMb < 0) return `${MINUS}${-deltaMb}`;
    return '0';
}

/**
 * 換場歸零的最高值。reset() 在換場時呼叫；feed() 每次取樣後回傳目前最高。
 */
export class PerfPeak {
    private _value = 0;
    public reset(): void {
        this._value = 0;
    }
    public feed(sample: number): number {
        if (Number.isFinite(sample) && sample > this._value) this._value = sample;
        return this._value;
    }
    public get value(): number {
        return this._value;
    }
}

/** 貼圖＋緩衝合計位元組（進場後增減以這個合計算） */
export function totalMemBytes(textureBytes: number, bufferBytes: number): number {
    return textureBytes + bufferBytes;
}

/** 目前相對進場基準的 MB 增減（整數）；基準或目前值取不到就回 NaN */
export function deltaSinceEntryMb(baselineBytes: number, currentBytes: number): number {
    if (!Number.isFinite(baselineBytes) || !Number.isFinite(currentBytes)) return NaN;
    return Math.round((currentBytes - baselineBytes) / MB);
}

/** 第 1 行：「繪製 212 最高 340 ｜ 28 fps」 */
export function formatDrawLine(drawCalls: number, peakDrawCalls: number, fps: number): string {
    return `繪製 ${num(drawCalls)} 最高 ${num(peakDrawCalls)} ｜ ${num(fps)} fps`;
}

/**
 * 第 2 行：「貼圖 25MB 緩衝 3MB ｜ 進場後 +2MB」。
 * jsHeapBytes 為 null（iPhone 等沒有 performance.memory）時不加「JS」段，不顯示 0。
 */
export function formatMemLine(textureBytes: number, bufferBytes: number, entryDeltaMb: number, jsHeapBytes: number | null): string {
    const tex = Number.isFinite(textureBytes) ? bytesToMb(textureBytes) : NaN;
    const buf = Number.isFinite(bufferBytes) ? bytesToMb(bufferBytes) : NaN;
    const base = `貼圖 ${num(tex)}MB 緩衝 ${num(buf)}MB ｜ 進場後 ${signedMb(entryDeltaMb)}MB`;
    if (jsHeapBytes === null || !Number.isFinite(jsHeapBytes)) return base;
    return `${base} ｜ JS ${bytesToMb(jsHeapBytes)}MB`;
}

/** 第 3 行前段：「第 3 場」（本次開啟後進過幾次戰鬥） */
export function formatBattleCountLine(battleCount: number): string {
    return `第 ${num(battleCount)} 場`;
}

/** 載入次數大於 1 才顯示「重載 2 次」，否則回 null（不顯示） */
export function formatReloadLine(loadCount: number): string | null {
    return Number.isFinite(loadCount) && loadCount > 1 ? `重載 ${loadCount} 次` : null;
}

/** 讀 sessionStorage 的原始字串，回傳這次載入後的次數（取不到或壞掉視為 0，本次算 1） */
export function nextLoadCount(raw: string | null | undefined): number {
    const prev = raw == null ? 0 : parseInt(raw, 10);
    const safePrev = Number.isFinite(prev) && prev > 0 ? prev : 0;
    return safePrev + 1;
}

/**
 * 開關：網址 ?perf=0 關、?perf=1 開；沒有該參數時用預設值。
 * 非網頁環境（沒有 search）一律回傳 false。
 */
export function perfHudEnabled(search: string | null | undefined, defaultOn: boolean): boolean {
    if (typeof search !== 'string') return false;
    const m = /[?&]perf=([^&#]*)/.exec(search);
    if (m) return m[1] !== '0';
    return defaultOn;
}

/**
 * r55：正式版（isRelease = true）預設關；開發版預設開（原預設）。
 * 網址 ?perf=1 仍可開，?perf=0 關。
 */
export function perfHudEnabledForBuild(search: string | null | undefined, isRelease: boolean): boolean {
    return perfHudEnabled(search, !isRelease);
}
