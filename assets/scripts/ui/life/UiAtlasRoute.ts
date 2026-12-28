/**
 * UiAtlasRoute.ts — 跨圖集查詢（無 cc 相依，供測試）。
 *
 * 依序查：共用圖集 → 大街 → 武將詳情 → 大廳。同一張小圖只會在一張圖集（gen 腳本保證），命中即回傳。
 * 未命中回傳 null，呼叫端退回散圖（經 ResourceManager）。
 */
import {
    SHARED_ATLAS_DIR,
    SHARED_ATLAS_TAG,
} from './SharedAtlasIndex';
import {
    STREET_ATLAS_DIR,
    STREET_ATLAS_TAG,
    streetAtlasRouteOf,
    type StreetAtlasFrame,
    type StreetAtlasManifest,
} from './StreetAtlasIndex';
import {
    GENERAL_DETAIL_ATLAS_DIR,
    GENERAL_DETAIL_ATLAS_TAG,
} from './GeneralDetailAtlasIndex';
import {
    LOBBY_ATLAS_DIR,
    LOBBY_ATLAS_TAG,
} from './LobbyAtlasIndex';
import sharedAtlasJson from '../../../resources/ui-atlas/shared/shared_atlas.json';
import streetAtlasJson from '../../../resources/ui-atlas/street/street_atlas.json';
import generalDetailAtlasJson from '../../../resources/ui-atlas/general-detail/general_detail_atlas.json';
import lobbyAtlasJson from '../../../resources/ui-atlas/lobby/lobby_atlas.json';

export interface UiAtlasHit {
    source: 'shared' | 'street' | 'general-detail' | 'lobby';
    dir: string;
    tag: string;
    sheet: string;
    frame: StreetAtlasFrame;
}

const SOURCES: Array<{ source: UiAtlasHit['source']; dir: string; tag: string; manifest: StreetAtlasManifest }> = [
    { source: 'shared', dir: SHARED_ATLAS_DIR, tag: SHARED_ATLAS_TAG, manifest: sharedAtlasJson as unknown as StreetAtlasManifest },
    { source: 'street', dir: STREET_ATLAS_DIR, tag: STREET_ATLAS_TAG, manifest: streetAtlasJson as unknown as StreetAtlasManifest },
    { source: 'general-detail', dir: GENERAL_DETAIL_ATLAS_DIR, tag: GENERAL_DETAIL_ATLAS_TAG, manifest: generalDetailAtlasJson as unknown as StreetAtlasManifest },
    { source: 'lobby', dir: LOBBY_ATLAS_DIR, tag: LOBBY_ATLAS_TAG, manifest: lobbyAtlasJson as unknown as StreetAtlasManifest },
];

/** resources 相對路徑 → 命中的圖集（含目錄與 tag）；未命中回傳 null。 */
export function findUiAtlasRoute(resPath: string): UiAtlasHit | null {
    for (const s of SOURCES) {
        const r = streetAtlasRouteOf(s.manifest, resPath);
        if (r.kind === 'atlas') return { source: s.source, dir: s.dir, tag: s.tag, sheet: r.sheet, frame: r.frame };
    }
    return null;
}
