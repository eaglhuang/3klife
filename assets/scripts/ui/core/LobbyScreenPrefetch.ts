// @spec-source → 1227-b 大廳阻擋畫面規格一次預抓
/**
 * 掛大廳畫面前先把規格（screen／layout／skin）一起抓進 UISpecLoader 快取，省掉逐件往返。
 * 任何一份抓失敗都吞掉：之後掛載時照舊自己載（失敗結果不進快取）。
 */
import type { Orientation } from './OrientationRegions';

export interface ScreenSpecSource {
    loadFullScreen(screenId: string, orientation: Orientation): Promise<unknown>;
}

export async function prefetchScreenSpecs(loader: ScreenSpecSource, screenIds: readonly string[], orientation: Orientation): Promise<void> {
    await Promise.all(screenIds.map(async (id) => {
        try {
            await loader.loadFullScreen(id, orientation);
        } catch {
            // 掛載時會再載一次並照舊回報
        }
    }));
}
