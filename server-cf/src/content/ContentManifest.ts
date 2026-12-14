/**
 * ContentManifest：內容包版本比對（SRV-01 doc_spec_1609 第 7 章；SRV-06 doc_spec_1614 第 5.5 節）。PROG-2-11670
 *
 * 營運發布內容包時把檔案放 R2／CDN，並把版本清單寫進 KV `content:manifest`。
 * Worker 只比對版本、回下載位址；檔案本身由 CDN 送，不算 Worker 請求。
 * 客戶端下載後再用 MD5 驗（沿用 core/storage/CloudSyncGuard.ts）。
 *
 * Unity 對照：像 Addressables 的 catalog 比對，只回 hash 變了的 bundle 位址。
 */
import type { ContentVersions, ManifestResponse } from '../../../assets/scripts/shared/api/ServerProtocol';

export const CONTENT_MANIFEST_KV_KEY = 'content:manifest';
export const CONTENT_KINDS: ReadonlyArray<keyof ContentVersions> = ['config', 'dialogue', 'strategy', 'snapshotPool'];

export interface ContentPackEntry { version: string; md5: string; bytes: number; }
export type ContentCatalog = Partial<Record<keyof ContentVersions, ContentPackEntry>>;

/** 版本字串只允許英數與 . _ -，避免拼出別的路徑 */
const SAFE_VERSION = /^[A-Za-z0-9._-]{1,64}$/;

function validEntry(e: unknown): e is ContentPackEntry {
    if (!e || typeof e !== 'object') return false;
    const r = e as Record<string, unknown>;
    return typeof r.version === 'string' && SAFE_VERSION.test(r.version) && !r.version.includes('..')
        && typeof r.md5 === 'string' && /^[0-9a-fA-F]{1,64}$/.test(r.md5)
        && typeof r.bytes === 'number' && Number.isFinite(r.bytes) && r.bytes >= 0;
}

export function parseHave(raw: unknown): Partial<ContentVersions> | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Partial<ContentVersions> = {};
    for (const kind of CONTENT_KINDS) {
        const v = (raw as Record<string, unknown>)[kind];
        if (v === undefined) continue;
        if (typeof v !== 'string') return undefined;
        out[kind] = v;
    }
    return out;
}

export function parseCatalog(raw: unknown): ContentCatalog {
    const out: ContentCatalog = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const kind of CONTENT_KINDS) {
        const e = (raw as Record<string, unknown>)[kind];
        if (validEntry(e)) out[kind] = e;
    }
    return out;
}

export function diffContentManifest(have: Partial<ContentVersions>, catalog: ContentCatalog, cdnBase: string): Omit<ManifestResponse, 'serverTime'> {
    const base = cdnBase.replace(/\/+$/, '');
    const latest: Partial<ContentVersions> = {};
    const downloads: ManifestResponse['downloads'] = [];
    for (const kind of CONTENT_KINDS) {
        const e = catalog[kind];
        if (!validEntry(e)) continue;
        latest[kind] = e.version;
        if (have[kind] === e.version) continue;
        downloads.push({ kind, version: e.version, url: `${base}/${kind}/${e.version}.json`, md5: e.md5, bytes: e.bytes });
    }
    return { latest: latest as ContentVersions, downloads };
}
