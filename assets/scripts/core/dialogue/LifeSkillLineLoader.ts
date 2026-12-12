// @spec-source → 生活技能台詞接遊戲（PROG-2-11199）
/**
 * LifeSkillLineLoader — LifeSkillLineService 的 Cocos 讀檔端：resources.load JsonAsset，
 * 載入時 addRef、釋放時 decRef，讓整份技能台詞檔在離開練習後回收（手機記憶體優先）。
 */
import { JsonAsset, resources } from 'cc';
import type { LifeSkillLineLoader } from './LifeSkillLineService';

export function createResourcesLifeSkillLineLoader(): LifeSkillLineLoader {
    const held = new Map<string, JsonAsset[]>();
    return {
        load(path: string): Promise<unknown | null> {
            return new Promise((resolve) => {
                resources.load(path, JsonAsset, (err, asset) => {
                    if (err || !asset) { resolve(null); return; }
                    asset.addRef();
                    const list = held.get(path) ?? [];
                    list.push(asset);
                    held.set(path, list);
                    resolve(asset.json);
                });
            });
        },
        release(path: string): void {
            const asset = held.get(path)?.pop();
            if (asset) asset.decRef();
        },
    };
}
