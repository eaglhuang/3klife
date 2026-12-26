// @spec-source → 學府手機版選課頁「生活模擬風」（使用者定案 2026-12-24；色票 tokens-v2.json 生活模擬）
/**
 * AcademyMobileSkin — 學府手機版「生活模擬風」的色票、圓角、卡片與向量小圖示（純常數與純函式，不依賴 cc）。
 * 選課頁與上課頁共用；版面元件不散寫色碼，一律從這裡取。
 * 圓角與框線是 UxStyle 單位（直式除以 2）；PILL＝半圓端。
 */
import paletteJson from '../../../resources/ui-spec/ui-palette.json';
import { parsePaletteFile } from '../core/UIPalette';
import type { UxButton, UxPaintSpec, UxRect, UxShape } from './UxDraw';
import type { AcademyStatKey } from './AcademyMobileTypes';

export const PILL = 999;

/** 共用色票入口（ui-palette.json）的「生活模擬」套；不看入口的 enabled 開關（那只管 design tokens 疊色） */
const LIFE = parsePaletteFile(paletteJson)?.styles.D;
/** 入口的值形如「#3fb6e6 天藍」，只取色碼；讀不到時用後面的備援值 */
const hex = (value: string | undefined, fallback: string): string => /#[0-9a-fA-F]{6}/.exec(value ?? '')?.[0] ?? fallback;
const dimColor = (name: string, fallback: string): string => hex(LIFE?.五維?.[name], fallback);

/** 色票入口沒有的色（dim、panel、深淺變化、底槽、心情等）直接寫在這裡 */
export const SKIN = {
    ink: hex(LIFE?.底色墨, '#1d4457'),
    dim: '#5f7f8c',
    white: hex(LIFE?.主色?.[2], '#ffffff'),
    /** 面板白 95% */
    panel: '#fffffff2',
    wood: hex(LIFE?.輔色?.[2], '#d9aa6a'),
    sky: hex(LIFE?.主色?.[0], '#3fb6e6'),
    teal: hex(LIFE?.主色?.[1], '#2fb89a'), tealDeep: '#14806a', mint: '#d8f7ee',
    gold: hex(LIFE?.輔色?.[0], '#f7c948'), goldDeep: '#8a5a00', goldPale: '#fff3c4',
    pink: hex(LIFE?.輔色?.[1], '#ff9bb8'),
    coral: '#e0574a',
    slate: '#33566a',
    track: '#d5e6ee',
    shadow: '#143a5033',
    gloss: '#ffffff55',
    /** 蓋在場景上的薄霧：讓人物最清楚 */
    mist: '#eaf7ff38',
    offFill: '#c9d5da', offText: '#5f737d',
    /** 五維色（武紅、統藍、智紫、政青綠、魅粉） */
    stat: {
        str: dimColor('武', '#e0574a'), lea: dimColor('統', '#2c9fdc'), int: dimColor('智', '#8b6bd8'),
        pol: dimColor('政', '#2fb89a'), cha: dimColor('魅', '#f2799c'),
    } as Readonly<Record<AcademyStatKey, string>>,
    /** 五維淡底（選中的屬性格） */
    statPale: { str: '#fde6e3', lea: '#def1fb', int: '#ece5fa', pol: '#ddf5ef', cha: '#fde6ed' } as Readonly<Record<AcademyStatKey, string>>,
    mood: { EXCELLENT: '#2fb86a', GOOD: '#3cc47c', NORMAL: '#f7c948', LOW: '#f0913e', VERY_LOW: '#e0574a' } as Readonly<Record<string, string>>,
} as const;

/** 白底圓角面板 */
export const CARD: UxPaintSpec = { fill: SKIN.panel, edge: SKIN.white, line: 5, radius: 48 };
export const CHIP: UxPaintSpec = { fill: SKIN.panel, edge: SKIN.white, line: 5, radius: PILL };
export function flat(fill: string, radius: number = PILL): UxPaintSpec { return { fill, line: 0, radius }; }

type ButtonPaint = NonNullable<UxButton['paint']>;
const glossy = (fill: string, text: string = SKIN.white): ButtonPaint => ({ fill, edge: SKIN.white, line: 6, radius: PILL, text, sub: text });
/** 亮面圓鈕／膠囊鈕：藍＝一般、綠＝確認、白＝次要、金＝休息 */
export const BUTTON = {
    blue: glossy(SKIN.sky),
    green: glossy(SKIN.teal),
    white: glossy(SKIN.white, SKIN.ink),
    gold: glossy(SKIN.gold, SKIN.ink),
    off: glossy(SKIN.offFill, SKIN.offText),
} as const;

/**
 * 藍釉主鈕：與大廳主鈕（白瓷 porcelain 的 main）同一支釉色與字色。
 * 大廳那張底圖上半是淺藍，白字對比不到 4.5；這裡取同一支釉的深色端（tools_node/bake-porcelain-atlas.py 的 primary），
 * 字色同 premium-kit-default.json 的 porcelain.main。
 */
export const MAIN_GLAZE: ButtonPaint = { fill: '#1f6f8e', edge: '#d9b45a', line: 3, radius: PILL, text: '#fffaf0', sub: '#fffaf0' };

/** 危險鈕按過一次後的「確定」樣式：紅底白字 */
export const CONFIRM_RED: ButtonPaint = { fill: '#b8332e', edge: '#7c1d1a', line: 3, radius: PILL, text: '#ffffff', sub: '#ffffff' };
/** 同上，套白瓷材質的鈕：把同一張白瓷圖染紅（MaterialPlate 的 tint），不另畫 */
export const CONFIRM_TINT = { plate: '#d8403a', ink: '#ffffff', shadow: '#6b1512' } as const;

/** 向量小圖示：折線座標是 0～1（左上原點）；line＝描線、fill＝填滿 */
type GlyphDef = { line?: number[][]; fill?: number[][] };
function ring(cx: number, cy: number, r: number, n = 20): number[] {
    const out: number[] = [];
    for (let i = 0; i <= n; i++) out.push(cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2));
    return out;
}
const PETALS = [0, 1, 2, 3, 4].map((i) => {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
    return ring(0.5 + 0.23 * Math.cos(a), 0.5 + 0.23 * Math.sin(a), 0.14, 14);
});
const EYES = [ring(0.35, 0.39, 0.065, 10), ring(0.65, 0.39, 0.065, 10)];
const GLYPH = {
    /** 武：交叉雙劍 */
    str: { line: [[0.18, 0.18, 0.8, 0.8], [0.82, 0.18, 0.2, 0.8], [0.58, 0.86, 0.86, 0.58], [0.14, 0.58, 0.42, 0.86]] },
    /** 統：令旗 */
    lea: { line: [[0.26, 0.12, 0.26, 0.9], [0.26, 0.18, 0.82, 0.18, 0.66, 0.37, 0.82, 0.56, 0.26, 0.56]] },
    /** 智：攤開的書 */
    int: { line: [[0.5, 0.3, 0.14, 0.18, 0.14, 0.72, 0.5, 0.84, 0.86, 0.72, 0.86, 0.18, 0.5, 0.3, 0.5, 0.84]] },
    /** 政：官印 */
    pol: { line: [[0.34, 0.5, 0.34, 0.28, 0.44, 0.17, 0.56, 0.17, 0.66, 0.28, 0.66, 0.5], [0.2, 0.5, 0.8, 0.5, 0.8, 0.84, 0.2, 0.84, 0.2, 0.5], [0.38, 0.67, 0.62, 0.67]] },
    /** 魅：花 */
    cha: { line: PETALS, fill: [ring(0.5, 0.5, 0.09, 12)] },
    clock: { line: [ring(0.5, 0.5, 0.36), [0.5, 0.28, 0.5, 0.5, 0.66, 0.6]] },
    flag: { line: [[0.3, 0.14, 0.3, 0.88]], fill: [[0.3, 0.16, 0.8, 0.3, 0.3, 0.52]] },
    /** 食堂：冒熱氣的碗 */
    bowl: { line: [[0.36, 0.14, 0.42, 0.26, 0.36, 0.38], [0.6, 0.14, 0.66, 0.26, 0.6, 0.38]], fill: [[0.12, 0.5, 0.88, 0.5, 0.82, 0.68, 0.68, 0.82, 0.32, 0.82, 0.18, 0.68]] },
    /** 清談手牌類型：天時（日）、地利（山）、人和（兩人） */
    sky: { line: [[0.5, 0.06, 0.5, 0.18], [0.5, 0.82, 0.5, 0.94], [0.06, 0.5, 0.18, 0.5], [0.82, 0.5, 0.94, 0.5], [0.19, 0.19, 0.28, 0.28], [0.72, 0.72, 0.81, 0.81], [0.81, 0.19, 0.72, 0.28], [0.28, 0.72, 0.19, 0.81]], fill: [ring(0.5, 0.5, 0.22, 16)] },
    earth: { line: [[0.08, 0.82, 0.38, 0.28, 0.54, 0.56, 0.68, 0.38, 0.92, 0.82, 0.08, 0.82]] },
    people: { line: [[0.1, 0.84, 0.14, 0.62, 0.32, 0.54, 0.5, 0.62, 0.54, 0.84], [0.46, 0.84, 0.5, 0.62, 0.68, 0.54, 0.86, 0.62, 0.9, 0.84]], fill: [ring(0.32, 0.34, 0.12, 14), ring(0.68, 0.34, 0.12, 14)] },
    check: { line: [[0.16, 0.52, 0.4, 0.76, 0.86, 0.26]] },
    /** 課程卡：右下箭頭、不能選的鎖 */
    next: { line: [[0.34, 0.16, 0.72, 0.5, 0.34, 0.84]] },
    lock: { line: [[0.3, 0.48, 0.3, 0.3, 0.4, 0.16, 0.6, 0.16, 0.7, 0.3, 0.7, 0.48]], fill: [[0.16, 0.46, 0.84, 0.46, 0.84, 0.9, 0.16, 0.9]] },
    /** 對話框小尖角（朝下） */
    tail: { fill: [[0, 0, 1, 0, 0.5, 1]] },
    faceHappy: { line: [[0.28, 0.6, 0.36, 0.71, 0.5, 0.76, 0.64, 0.71, 0.72, 0.6]], fill: EYES },
    faceFlat: { line: [[0.32, 0.68, 0.68, 0.68]], fill: EYES },
    faceSad: { line: [[0.3, 0.74, 0.38, 0.65, 0.5, 0.62, 0.62, 0.65, 0.7, 0.74]], fill: EYES },
} satisfies Record<string, GlyphDef>;
export type GlyphName = keyof typeof GLYPH;

/** 產生一個圖示的畫面清單項目（填滿一筆、線條一筆）；weight＝線寬占邊長比例 */
export function glyph(name: GlyphName, r: UxRect, color: string, weight = 0.1): UxShape[] {
    const def: GlyphDef = GLYPH[name];
    const out: UxShape[] = [];
    if (def.fill) out.push({ k: 'shape', color, paths: def.fill, ...r });
    if (def.line) out.push({ k: 'shape', color, paths: def.line, stroke: Math.max(1.5, Math.min(r.w, r.h) * weight), ...r });
    return out;
}

export function moodFace(id: string): GlyphName {
    if (id === 'NORMAL') return 'faceFlat';
    return id === 'LOW' || id === 'VERY_LOW' ? 'faceSad' : 'faceHappy';
}
