// issue 5478（方案甲）：開場「六位少年」頁不可用成年立繪，改用現成 Q 版頭像；沒有就用非成年的暫代像。
// 純邏輯，不依賴 cc（載圖由呼叫端注入 YouthArtSource）。圖路徑規則與 data/general-art-paths.json 一致。

/** 六位少年（順序同 data/first-year-flow.json 的 youthIds） */
export const YOUTH_PORTRAIT_IDS: readonly string[] = ['zhao-yun', 'huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang'];

/** 少年頁的框（直屏，同 SHOWCASE_ROW_PORTRAIT_SPEC） */
export const YOUTH_FRAME_WIDTH = 280;
export const YOUTH_FRAME_HEIGHT = 380;

import { fitTextToBox } from './EventModalQueue';
import { generalArtCandidates, type GeneralArtKind } from './GeneralArtPaths';

/**
 * 每位要借的武將圖種類（只列非成年的 Q 版；空 = 沒有可用 Q 版，呼叫端畫寫名字的暫代像）。
 * 實際取圖一律經 GeneralArt（GeneralArtPaths 管路徑），不在這裡寫死路徑。
 * - 趙雲、黃月英：現成 Q 版頭像（qhead）
 * - 蔡琰：現成 Q 版全身（chibi，呼叫端要裁臉）
 * - 魯肅：qhead 是鬍鬚年長相，不用 → 空
 * - 郭嘉、孫尚香：沒有 Q 版 → 空
 * 不再用剪影暫代圖。
 */
const CHAIN_KINDS: Readonly<Record<string, readonly GeneralArtKind[]>> = {
    'zhao-yun': ['qhead'],
    'huang-yue-ying': ['qhead'],
    'guo-jia': [],
    'cai-yan': ['chibi'],
    'lu-su': [],
    'sun-shang-xiang': [],
};

/** 成年立繪／頭像／半身像／戰鬥圖的路徑特徵（少年頁一律不可取這些） */
const ADULT_PATTERN = /_portrait|\/avatars\/|_avatar|\/cropped\/|_bust|\/bust\/|_battle/;

/** 是不是六位少年之一 */
export function isYouthId(id: string): boolean {
    return YOUTH_PORTRAIT_IDS.includes(id);
}

/** 少年要借的圖種類（依序；不含載圖）。未列名的 id 回空陣列，呼叫端照舊。 */
export function youthPortraitKinds(id: string): readonly GeneralArtKind[] {
    return CHAIN_KINDS[id] ?? [];
}

/** 少年的圖路徑鏈（由種類經 GeneralArtPaths 算出，不含載圖）。未列名的 id 回空陣列。 */
export function youthPortraitChain(id: string): readonly string[] {
    return youthPortraitKinds(id).flatMap((kind) => generalArtCandidates(id, kind));
}

/** 這條路徑是不是成年立繪／頭像類（少年頁禁用） */
export function isAdultArtPath(path: string): boolean {
    return ADULT_PATTERN.test(path);
}

/**
 * 取第一張存在的 Q 版路徑。exists 由呼叫端供；全部失敗（或空鏈）回 null，
 * 呼叫端改畫寫名字的暫代像。絕不退回成年立繪。
 */
export function resolveYouthPortraitPath(id: string, exists: (path: string) => boolean): string | null {
    for (const path of youthPortraitChain(id)) {
        if (exists(path)) return path;
    }
    return null;
}

/** 寫名字暫代像的字級：沿用 r62 季末事件的縮字規則（fitTextToBox），長名字縮到框寬內 */
export function youthStandInFontPx(name: string, boxWidthPx: number, desiredPx: number): number {
    return fitTextToBox(name, boxWidthPx, desiredPx).fontPx;
}

/** Q 版全身（chibi）裁臉：上緣置中的正方形，邊長 = min(寬, 高×0.48)。不是 chibi 回 null。 */
export function youthFaceCrop(path: string, width: number, height: number): { x: number; y: number; size: number } | null {
    if (path.indexOf('/chibi/') < 0) return null;
    const size = Math.round(Math.min(width, height * 0.48));
    return { x: Math.floor((width - size) / 2), y: 0, size };
}

/**
 * contain 縮放：等比縮到框內。回傳的 x,y 是相對框中心的位置（節點錨點在中心，0,0 即置中）。
 * 寬高比不變、不超框、不裁頭、不拉長。
 */
export function fitContainToFrame(
    imageWidth: number, imageHeight: number, frameWidth: number, frameHeight: number,
): { width: number; height: number; x: number; y: number } {
    if (imageWidth <= 0 || imageHeight <= 0) return { width: frameWidth, height: frameHeight, x: 0, y: 0 };
    const scale = Math.min(frameWidth / imageWidth, frameHeight / imageHeight);
    return { width: imageWidth * scale, height: imageHeight * scale, x: 0, y: 0 };
}

/** 一張已借到的正式圖（frame 與它的資源路徑；歸還用路徑）。 */
export interface LoadedYouthArt<F> {
    readonly frame: F;
    readonly path: string;
}

/** 載圖來源（cc 版由 YouthPortraitLoader 注入，經 GeneralArt；測試用假的）。缺圖回 null，不丟例外。 */
export interface YouthArtSource<F> {
    load(id: string, kind: GeneralArtKind): Promise<LoadedYouthArt<F> | null>;
    release(loaded: LoadedYouthArt<F>): void;
    /** 只有 chibi 會呼叫：從整張全身取臉（另做一份，不動原圖） */
    face(frame: F, path: string): F;
}

export interface BorrowedYouthArt<F> {
    readonly path: string;
    readonly frame: F;
    release(): void;
}

/**
 * 依種類借一張少年 Q 版圖。載到第一張就停；全部失敗回 null（呼叫端畫寫名字的暫代像）。
 * 永不回成年圖：種類只有 qhead／chibi；未列名的 id 回 null。
 */
export async function borrowYouthArt<F>(id: string, source: YouthArtSource<F>): Promise<BorrowedYouthArt<F> | null> {
    for (const kind of youthPortraitKinds(id)) {
        const loaded = await source.load(id, kind).catch(() => null);
        if (!loaded) continue;
        if (isAdultArtPath(loaded.path)) { source.release(loaded); continue; } // 防禦：不借成年圖
        const shown = loaded.path.indexOf('/chibi/') >= 0 ? source.face(loaded.frame, loaded.path) : loaded.frame;
        return { path: loaded.path, frame: shown, release: () => source.release(loaded) };
    }
    return null;
}

/** 少年頁直屏框（280×380）的 contain 位置與大小 */
export function youthFrameFit(imageWidth: number, imageHeight: number): { width: number; height: number; x: number; y: number } {
    return fitContainToFrame(imageWidth, imageHeight, YOUTH_FRAME_WIDTH, YOUTH_FRAME_HEIGHT);
}

/**
 * 寫名字暫代像的名字：依序查各來源（roster、名將資料）；都沒有回空字串。
 * 絕不回 id（內部代號不可印到畫面）；拿不到名字時只畫圓底。
 */
export function youthNameFrom(id: string, ...sources: ReadonlyArray<ReadonlyArray<{ readonly id: string; readonly name?: string }>>): string {
    for (const list of sources) {
        const hit = list.find((general) => general.id === id)?.name;
        if (hit) return hit;
    }
    return '';
}
