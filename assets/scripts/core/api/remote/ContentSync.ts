// @spec-source → 命令上傳與伺服器重演同步協定規格書.md (doc_spec_1609) §7 內容下行（PROG-2-11670）
/**
 * ContentSync — 依 /api/v1/content/manifest 的回應決定要下載哪些內容包。
 * 伺服器已只回版本不同的包；這裡再用 MD5 比對本機快取（沿用 CloudSyncGuard 的 diffConfigManifest），
 * 並只接受 https 位址（下載走 CDN）。下載完成後把 `have` 存起來，下次請求帶上。
 */
import { diffConfigManifest, type ConfigManifest } from '../../storage/CloudSyncGuard';
import type { ContentVersions, ManifestResponse } from '../../../shared/api/ServerProtocol';

export type ManifestDownload = ManifestResponse['downloads'][number];

export interface LocalPackInfo { md5: string; bytes: number; }

export interface ContentDownloadPlan {
    downloads: ManifestDownload[];
    downloadBytes: number;
    /** 全部下載成功後要記下的版本 */
    have: ContentVersions;
}

export function planContentDownloads(res: Readonly<ManifestResponse>, local: Partial<Record<keyof ContentVersions, LocalPackInfo>>): ContentDownloadPlan {
    const usable = res.downloads.filter(d => d.url.startsWith('https://'));
    const remote: ConfigManifest = { manifestVersion: '', files: {} };
    const localManifest: ConfigManifest = { manifestVersion: '', files: {} };
    for (const d of usable) remote.files[d.kind] = { md5: d.md5, sizeBytes: d.bytes };
    for (const [kind, info] of Object.entries(local)) {
        if (info) localManifest.files[kind] = { md5: info.md5, sizeBytes: info.bytes };
    }
    const diff = diffConfigManifest(localManifest, remote);
    const wanted = new Set(diff.download);
    return {
        downloads: usable.filter(d => wanted.has(d.kind)),
        downloadBytes: diff.downloadBytes,
        have: { ...res.latest },
    };
}
