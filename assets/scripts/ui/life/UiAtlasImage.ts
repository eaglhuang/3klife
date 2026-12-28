/**
 * UiAtlasImage.ts — 大街統一取圖函式（PROG-2-12785）。
 *
 * 規則：
 * - UI_ATLAS_STREET_ENABLED 為 false 時，行為與原本 resources.load(path, SpriteFrame) 完全相同（直接走散圖）。
 * - 開關為 true：先查 StreetAtlasIndex；命中就從大街圖集切出子矩形；未命中退回散圖（經 ResourceManager）。
 * - RECORD_FALLBACK 為 true 時，退回散圖的圖名存進 streetFallbackNames() 回傳的陣列（不用 console）。
 *   取得清單：打開旗標、進大街跑一輪，再由開發面板或除錯程式呼叫 streetFallbackNames()。
 * - 退回散圖一律經 ResourceManager（標籤 STREET_ATLAS_TAG，離開大街一併釋放）；呼叫端可傳自己的 fallback。
 */
import { Rect, Size, SpriteFrame } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import {
    STREET_ATLAS_DIR,
    STREET_ATLAS_TAG,
    recordStreetFallback,
    streetAtlasRouteOf,
    type StreetAtlasManifest,
} from './StreetAtlasIndex';
import streetAtlasJson from '../../../resources/ui-atlas/street/street_atlas.json';

/** 總開關：預設關閉。 */
export const UI_ATLAS_STREET_ENABLED = false;
/** 組字串取圖時記錄退回散圖的圖名。預設關閉。 */
export const RECORD_FALLBACK = false;

const MANIFEST = streetAtlasJson as unknown as StreetAtlasManifest;
const fallbackNames: string[] = [];
const sheetFrames = new Map<string, SpriteFrame>();

/** 目前記到的退回散圖圖名（副本）。 */
export function streetFallbackNames(): string[] {
    return fallbackNames.slice();
}

export function clearStreetFallbackNames(): void {
    fallbackNames.length = 0;
}

/**
 * 取大街圖。resPath 為 resources 相對路徑（例 life/skill-art/archery/spriteFrame）。
 * fallback 為呼叫端原本的散圖載入（開關關閉時直接呼叫，與改動前相同）。
 */
export function loadStreetSpriteFrame(
    resPath: string,
    cb: (err: unknown, frame: SpriteFrame | null) => void,
    fallback: (path: string, cb: (err: unknown, frame: SpriteFrame | null) => void) => void =
        (p, done) => services().resource.loadSpriteFrame(p, { tags: [STREET_ATLAS_TAG] }).then(
            (f) => done(null, f),
            (e: unknown) => done(e, null),
        ),
): void {
    if (!UI_ATLAS_STREET_ENABLED && !RECORD_FALLBACK) { fallback(resPath, cb); return; }
    const route = streetAtlasRouteOf(MANIFEST, resPath);
    if (route.kind === 'fallback') {
        recordStreetFallback(fallbackNames, resPath, RECORD_FALLBACK);
        fallback(resPath, cb);
        return;
    }
    if (!UI_ATLAS_STREET_ENABLED) { fallback(resPath, cb); return; }
    const sheetPath = `${STREET_ATLAS_DIR}/${route.sheet.replace(/\.png$/i, '')}`;
    const { x, y, w, h } = route.frame;
    const cut = (sheet: SpriteFrame): SpriteFrame => {
        const sf = new SpriteFrame();
        sf.texture = sheet.texture;
        sf.rect = new Rect(x, y, w, h);
        sf.originalSize = new Size(w, h);
        return sf;
    };
    const cached = sheetFrames.get(sheetPath);
    if (cached) { cb(null, cut(cached)); return; }
    services().resource.loadSpriteFrame(sheetPath, { tags: [STREET_ATLAS_TAG] }).then(
        (sheet) => {
            sheetFrames.set(sheetPath, sheet);
            cb(null, cut(sheet));
        },
        (err: unknown) => {
            // 圖集讀不到：退回散圖，不影響畫面
            fallback(resPath, cb);
            void err;
        },
    );
}
