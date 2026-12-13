// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A.2、§6.3；拆卡 PROG-2-11349（接線）
/**
 * KaimengRiteWithArt — 開蒙禮執行並讓家學奧義生效（不接畫面）。
 *
 * 開蒙紀錄寫入 lineage 分區時，同一次寫入把該孩子的家學奧義 activated 設為 true（規格 §4A：開蒙禮完成才生效）。
 * 只寫一次存檔；守門、缺人、年上限等失敗時不寫入，家學奧義紀錄不動。
 */

import { performKaimeng, type KaimengPerformInput, type KaimengPerformResult } from './KaimengRiteService';
import { activateFamilyArt } from '../systems/LineageFamilyArtRecord';
import { SHARED_BASE_SAVE_KEYS } from '../shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../shared-base/SharedBasePorts';

export function performKaimengWithFamilyArt(
    input: Readonly<KaimengPerformInput>,
    saveSlice: ISaveSlicePort,
): KaimengPerformResult {
    const activating: ISaveSlicePort = {
        read: <T>(key: Parameters<ISaveSlicePort['read']>[0]) => saveSlice.read<T>(key),
        write: <T>(key: Parameters<ISaveSlicePort['write']>[0], value: T) => {
            if (key !== SHARED_BASE_SAVE_KEYS.lineage) return saveSlice.write(key, value);
            return saveSlice.write(key, activateFamilyArt(value, input.childId));
        },
    };
    return performKaimeng(input, activating);
}
