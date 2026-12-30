// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§5 區域資料檔)
import { services } from '../../core/managers/ServiceLoader';
import { validateRegionFile, type RegionFile } from './OrientationRegions';

const cache = new Map<string, RegionFile>();

/** 載入 resources/ui-spec/regions/<screenId>.regions.json；驗證不過就丟錯（錯誤訊息列出所有問題） */
export async function loadRegionFile(screenId: string): Promise<RegionFile> {
    const hit = cache.get(screenId);
    if (hit) return hit;
    const raw = await services().resource.loadJson<unknown>(`ui-spec/regions/${screenId}.regions`, { tags: ['UISpec'] });
    const errors = validateRegionFile(raw);
    if (errors.length > 0) throw new Error(`[OrientationRegionLoader] ${screenId}: ${errors.join('; ')}`);
    const file = raw as RegionFile;
    cache.set(screenId, file);
    return file;
}
