// @spec-source → 美術方向-1224/tokens.json（經 assets/resources/ui-spec/ui-palette.json 同步）
/**
 * UIPalette — 四種美術風格（A 青綠山水／B 夜宴琉璃／C 春日庭園／D 生活模擬）的色票解析
 *
 * 純函式模組：不 import 'cc'，可直接單元測試。
 * UISpecLoader.loadDesignTokensForScreen() 用它把「頁面 → 風格」的色票疊到 tokens 的 palette 欄位上。
 * 預設 enabled=false 或頁面沒有對照時，回傳 null，呼叫端原樣沿用既有 tokens。
 */

export type PaletteStyleId = 'A' | 'B' | 'C' | 'D';

export const PALETTE_STYLE_IDS: readonly PaletteStyleId[] = ['A', 'B', 'C', 'D'];

/** 五維名稱，順序與 tokens.json 相同 */
export const PALETTE_FIVE_DIMENSIONS: readonly string[] = ['武', '統', '智', '政', '魅', '幸'];

/** 每種風格都必須提供的欄位；缺少時由 findMissingPaletteFields 列出 */
export const PALETTE_REQUIRED_FIELDS: readonly string[] = [
    '主色', '輔色', '描邊', '五維', '進度條', '數字', '數字描邊', '金色描邊', '材質', '底圖',
];

/** 單一風格的色票；欄位名沿用 tokens.json 的中文命名。值為 null 或未給的欄位視為缺漏 */
export interface PaletteStyle {
    名稱?: string;
    主色?: string[];
    輔色?: string[];
    描邊?: string;
    底色墨?: string;
    五維?: Record<string, string>;
    進度條?: string;
    數字?: string;
    數字描邊?: string;
    金色描邊?: string;
    材質?: string | null;
    底圖?: string | null;
    [field: string]: unknown;
}

export interface PaletteFile {
    /** false 時一律不疊色票（預設關閉，確保現有畫面外觀不變） */
    enabled: boolean;
    /** screenId → 風格代號 */
    screens: Record<string, PaletteStyleId>;
    styles: Partial<Record<PaletteStyleId, PaletteStyle>>;
}

export interface ResolvedPalette {
    styleId: PaletteStyleId;
    style: PaletteStyle;
}

/** 疊上 tokens 後 palette 欄位的形狀：風格代號加上該風格所有欄位 */
export type PaletteOverlay = PaletteStyle & { styleId: PaletteStyleId };

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readString(v: unknown): string | undefined {
    return typeof v === 'string' ? v : undefined;
}

function readNullableString(v: unknown): string | null | undefined {
    return v === null ? null : readString(v);
}

function readStringArray(v: unknown): string[] | undefined {
    if (!Array.isArray(v)) return undefined;
    return v.every(item => typeof item === 'string') ? [...v] : undefined;
}

function readStringRecord(v: unknown): Record<string, string> | undefined {
    if (!isRecord(v)) return undefined;
    const out: Record<string, string> = {};
    for (const key of Object.keys(v)) {
        const s = readString(v[key]);
        if (s !== undefined) out[key] = s;
    }
    return out;
}

function readStyle(raw: unknown): PaletteStyle | null {
    if (!isRecord(raw)) return null;
    return {
        名稱: readString(raw['名稱']),
        主色: readStringArray(raw['主色']),
        輔色: readStringArray(raw['輔色']),
        描邊: readString(raw['描邊']),
        底色墨: readString(raw['底色墨']),
        五維: readStringRecord(raw['五維']),
        進度條: readString(raw['進度條']),
        數字: readString(raw['數字']),
        數字描邊: readString(raw['數字描邊']),
        金色描邊: readString(raw['金色描邊']),
        材質: readNullableString(raw['材質']),
        底圖: readNullableString(raw['底圖']),
    };
}

function toStyleId(v: unknown): PaletteStyleId | null {
    return PALETTE_STYLE_IDS.find(id => id === v) ?? null;
}

/**
 * 解析 ui-palette.json 的內容。非物件時回 null；未知的風格代號與無效的頁面對照會被略過。
 */
export function parsePaletteFile(raw: unknown): PaletteFile | null {
    if (!isRecord(raw)) return null;

    const screens: Record<string, PaletteStyleId> = {};
    const rawScreens = raw['screens'];
    if (isRecord(rawScreens)) {
        for (const screenId of Object.keys(rawScreens)) {
            const styleId = toStyleId(rawScreens[screenId]);
            if (styleId) screens[screenId] = styleId;
        }
    }

    const styles: Partial<Record<PaletteStyleId, PaletteStyle>> = {};
    const rawStyles = raw['styles'];
    if (isRecord(rawStyles)) {
        for (const id of PALETTE_STYLE_IDS) {
            const style = readStyle(rawStyles[id]);
            if (style) styles[id] = style;
        }
    }

    return { enabled: raw['enabled'] === true, screens, styles };
}

/**
 * 查詢畫面應套用的風格。未啟用、畫面未對照、或該風格沒有資料時回 null。
 */
export function resolvePaletteForScreen(file: PaletteFile | null, screenId: string): ResolvedPalette | null {
    if (!file || !file.enabled || !screenId) return null;
    if (!Object.prototype.hasOwnProperty.call(file.screens, screenId)) return null;
    const styleId = file.screens[screenId];
    const style = file.styles[styleId];
    if (!style) return null;
    return { styleId, style };
}

/**
 * 回傳疊上 palette 欄位的新物件；不修改 base（base 可能是 JSON 快取）。
 */
export function overlayPaletteTokens<T extends object>(base: T, resolved: ResolvedPalette): T & { palette: PaletteOverlay } {
    return { ...base, palette: { styleId: resolved.styleId, ...resolved.style } };
}

function isMissingValue(v: unknown): boolean {
    if (v === undefined || v === null || v === '') return true;
    if (Array.isArray(v)) return v.length === 0;
    if (isRecord(v)) return Object.keys(v).length === 0;
    return false;
}

/**
 * 列出各風格中缺少的欄位（格式：「風格.欄位」；五維則到「風格.五維.字」）。
 * 用來在資料檔補齊前，明確知道哪些值還沒給。
 */
export function findMissingPaletteFields(file: PaletteFile): string[] {
    const missing: string[] = [];
    for (const id of PALETTE_STYLE_IDS) {
        const style = file.styles[id];
        if (!style) {
            missing.push(`${id}.*（整組）`);
            continue;
        }
        for (const field of PALETTE_REQUIRED_FIELDS) {
            if (field === '五維') {
                const dims = style.五維;
                for (const dim of PALETTE_FIVE_DIMENSIONS) {
                    if (!dims || !dims[dim]) missing.push(`${id}.五維.${dim}`);
                }
                continue;
            }
            if (isMissingValue(style[field])) missing.push(`${id}.${field}`);
        }
    }
    return missing;
}
