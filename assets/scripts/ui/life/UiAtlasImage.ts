/**
 * UiAtlasImage.ts — 介面圖集統一取圖函式（PROG-2-12785）。大街與武將詳情共用，依頁別切換 tag／圖集。
 *
 * 規則：
 * - 各頁開關為 false 時，行為與原本 resources.load(path, SpriteFrame) 完全相同（直接走散圖）。
 *   大街：UI_ATLAS_STREET_ENABLED；武將詳情：UI_ATLAS_GENERAL_DETAIL_ENABLED；大廳：UI_ATLAS_LOBBY_ENABLED。
 * - 開關為 true：先查該頁索引；命中就從圖集切出子矩形；未命中退回散圖（經 ResourceManager）。
 * - RECORD_FALLBACK 為 true 時，大街退回散圖的圖名存進 streetFallbackNames() 回傳的陣列（不用 console）。
 * - 退回散圖一律經 ResourceManager（各頁 tag，離開該頁一併釋放）；呼叫端可傳自己的 fallback。
 * - 離開武將詳情：releaseGeneralDetailAtlas(services().resource)，只 releaseByTag，不銷毀（不帶自動銷毀參數）。
 */
import { Rect, Size, SpriteFrame } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import {
    STREET_ATLAS_DIR,
    STREET_ATLAS_TAG,
    recordStreetFallback,
    streetAtlasRouteOf,
    type StreetAtlasFrame,
    type StreetAtlasManifest,
} from './StreetAtlasIndex';
import { SHARED_ATLAS_DIR, SHARED_ATLAS_TAG } from './SharedAtlasIndex';
import { findUiAtlasRoute } from './UiAtlasRoute';
import sharedAtlasJson from '../../../resources/ui-atlas/shared/shared_atlas.json';
import {
    GENERAL_DETAIL_ATLAS_DIR,
    GENERAL_DETAIL_ATLAS_TAG,
} from './GeneralDetailAtlasIndex';
import {
    LOBBY_ATLAS_DIR,
    LOBBY_ATLAS_TAG,
} from './LobbyAtlasIndex';
import streetAtlasJson from '../../../resources/ui-atlas/street/street_atlas.json';
import generalDetailAtlasJson from '../../../resources/ui-atlas/general-detail/general_detail_atlas.json';
import lobbyAtlasJson from '../../../resources/ui-atlas/lobby/lobby_atlas.json';

/** 大街總開關：預設關閉。 */
export const UI_ATLAS_STREET_ENABLED = false;
/** 武將詳情總開關：預設關閉。關閉時畫面與改動前相同（直接走散圖）。 */
export const UI_ATLAS_GENERAL_DETAIL_ENABLED = false;
/** 大廳總開關：預設關閉。大廳圖集常駐，離開大廳不釋放。 */
export const UI_ATLAS_LOBBY_ENABLED = false;
/** 組字串取圖時記錄退回散圖的圖名。預設關閉。 */
export const RECORD_FALLBACK = false;

export type UiAtlasPage = 'street' | 'general-detail' | 'lobby';
type FrameCb = (err: unknown, frame: SpriteFrame | null) => void;
type FrameFallback = (path: string, cb: FrameCb) => void;

interface PageConfig {
    enabled: () => boolean;
    record: () => boolean;
    manifest: StreetAtlasManifest;
    dir: string;
    tag: string;
}

const PAGES: Record<UiAtlasPage, PageConfig> = {
    street: {
        enabled: () => UI_ATLAS_STREET_ENABLED,
        record: () => RECORD_FALLBACK,
        manifest: streetAtlasJson as unknown as StreetAtlasManifest,
        dir: STREET_ATLAS_DIR,
        tag: STREET_ATLAS_TAG,
    },
    'general-detail': {
        enabled: () => UI_ATLAS_GENERAL_DETAIL_ENABLED,
        record: () => false,
        manifest: generalDetailAtlasJson as unknown as StreetAtlasManifest,
        dir: GENERAL_DETAIL_ATLAS_DIR,
        tag: GENERAL_DETAIL_ATLAS_TAG,
    },
    lobby: {
        enabled: () => UI_ATLAS_LOBBY_ENABLED,
        record: () => false,
        manifest: lobbyAtlasJson as unknown as StreetAtlasManifest,
        dir: LOBBY_ATLAS_DIR,
        tag: LOBBY_ATLAS_TAG,
    },
};

const fallbackNames: string[] = [];
const sheetFrames = new Map<string, SpriteFrame>();

/** 目前記到的退回散圖圖名（副本）。 */
export function streetFallbackNames(): string[] {
    return fallbackNames.slice();
}

export function clearStreetFallbackNames(): void {
    fallbackNames.length = 0;
}

/** 預設退回：經 ResourceManager 載散圖，標籤為該頁 tag。 */
function defaultFallback(page: UiAtlasPage): FrameFallback {
    return (p, done) => services().resource.loadSpriteFrame(p, { tags: [PAGES[page].tag] }).then(
        (f) => done(null, f),
        (e: unknown) => done(e, null),
    );
}

/**
 * 依頁別取圖。resPath 為 resources 相對路徑（例 life/skill-art/archery/spriteFrame）。
 * fallback 為呼叫端原本的散圖載入（開關關閉時直接呼叫，與改動前相同）。
 */
export function loadUiAtlasSpriteFrame(
    page: UiAtlasPage,
    resPath: string,
    cb: FrameCb,
    fallback: FrameFallback = defaultFallback(page),
): void {
    const cfg = PAGES[page];
    const on = cfg.enabled();
    const rec = cfg.record();
    if (!on && !rec) { fallback(resPath, cb); return; }
    const route = streetAtlasRouteOf(cfg.manifest, resPath);
    if (route.kind === 'fallback') {
        // 頁面圖集沒有：開關開啟時再查共用圖集（同一張圖只在一張圖集）
        const shared = on ? streetAtlasRouteOf(sharedAtlasJson as unknown as StreetAtlasManifest, resPath) : null;
        if (shared && shared.kind === 'atlas') {
            cutFromSheet(SHARED_ATLAS_DIR, SHARED_ATLAS_TAG, shared.sheet, shared.frame, resPath, cb, fallback);
            return;
        }
        recordStreetFallback(fallbackNames, resPath, rec);
        fallback(resPath, cb);
        return;
    }
    if (!on) { fallback(resPath, cb); return; }
    cutFromSheet(cfg.dir, cfg.tag, route.sheet, route.frame, resPath, cb, fallback);
}

/** 從圖集檔切出子矩形（sheetFile 為圖集檔名）；讀不到圖集就退回散圖。 */
function cutFromSheet(
    dir: string,
    tag: string,
    sheetFile: string,
    frameRect: StreetAtlasFrame,
    resPath: string,
    cb: FrameCb,
    fallback: FrameFallback,
): void {
    const sheetPath = `${dir}/${sheetFile.replace(/\.png$/i, '')}`;
    const { x, y, w, h } = frameRect;
    const cut = (sheet: SpriteFrame): SpriteFrame => {
        const sf = new SpriteFrame();
        sf.texture = sheet.texture;
        sf.rect = new Rect(x, y, w, h);
        sf.originalSize = new Size(w, h);
        return sf;
    };
    const cached = sheetFrames.get(sheetPath);
    if (cached) { cb(null, cut(cached)); return; }
    services().resource.loadSpriteFrame(sheetPath, { tags: [tag] }).then(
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

/** 大街取圖（保留原介面）。 */
export function loadStreetSpriteFrame(resPath: string, cb: FrameCb, fallback: FrameFallback = defaultFallback('street')): void {
    loadUiAtlasSpriteFrame('street', resPath, cb, fallback);
}

/** 武將詳情取圖（Promise 版）。開關關閉時等同 resource.loadSpriteFrame(path)，失敗回 null。 */
export function loadGeneralDetailSpriteFrame(resPath: string, opts: { preferTextureFallback?: boolean } = {}): Promise<SpriteFrame | null> {
    return new Promise<SpriteFrame | null>((resolve) => {
        loadUiAtlasSpriteFrame(
            'general-detail',
            resPath,
            (_err, frame) => resolve(frame),
            (p, done) => services().resource.loadSpriteFrame(p, { tags: [GENERAL_DETAIL_ATLAS_TAG], preferTextureFallback: opts.preferTextureFallback }).then(
                (f) => done(null, f),
                (e: unknown) => done(e, null),
            ),
        );
    });
}

/**
 * 共用＋各頁圖集統一查詢（UISkinResolver 用，依 tag 載入）。
 * 命中回傳圖集切片；未命中或圖集讀不到回傳 null，呼叫端退回散圖。
 */
export function lookupUiAtlasSpriteFrame(resPath: string): Promise<SpriteFrame | null> {
    const hit = findUiAtlasRoute(resPath);
    if (!hit) return Promise.resolve(null);
    return new Promise<SpriteFrame | null>((resolve) => {
        cutFromSheet(hit.dir, hit.tag, hit.sheet, hit.frame, resPath, (_e, f) => resolve(f), (_p, done) => done(null, null));
    });
}

/** 離開武將詳情：釋放本頁標籤借用的圖集與退回散圖。不銷毀（不帶自動銷毀參數）。 */
export function releaseGeneralDetailAtlas(res: { releaseByTag(tag: string): void }): void {
    res.releaseByTag(GENERAL_DETAIL_ATLAS_TAG);
    for (const k of Array.from(sheetFrames.keys())) {
        if (k.startsWith(`${GENERAL_DETAIL_ATLAS_DIR}/`)) sheetFrames.delete(k);
    }
}
