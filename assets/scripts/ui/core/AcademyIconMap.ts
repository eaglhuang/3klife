// @spec-source → 學府圖示化（PROG-2-12589 卡 A 剩餘 2～4；PROG-2-12602 心情臉譜）
/**
 * AcademyIconMap — 學府圖示 id → 資源路徑的對照（純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 對照表資料驅動：圖示檔名全部寫在 assets/resources/data/academy-icon-map.json，本檔不寫死任何路徑。
 * 2. 解析：依 群組（stat／training／mood／outing）與 key 產出候選資源路徑；查不到回傳 null。
 * 3. 載入：loadAcademyIcon 包住單次載入的例外，缺檔或失敗一律回 null，呼叫端退回文字佔位，畫面不報錯。
 *
 * Unity 對照：一張 ScriptableObject 對照表＋一個只讀的 Lookup 服務；缺圖時 Sprite 留空、文字照常顯示。
 */
import iconMapJson from '../../../resources/data/academy-icon-map.json';
import { STAT_ICONS } from '../../shared/StatIconConfig';

export type AcademyIconGroup = 'stat' | 'training' | 'mood' | 'outing';

export interface AcademyIconMapData {
    readonly version: number;
    /** 圖示資料夾，相對於 assets/resources */
    readonly basePath: string;
    readonly stat: Readonly<Record<string, string>>;
    readonly training: Readonly<Record<string, string>>;
    readonly mood: Readonly<Record<string, string>>;
    readonly outing: Readonly<Record<string, string>>;
}

export const ACADEMY_ICON_GROUPS: readonly AcademyIconGroup[] = ['stat', 'training', 'mood', 'outing'];

export const ACADEMY_ICON_MAP: AcademyIconMapData = iconMapJson as AcademyIconMapData;

/** 資源路徑（cc.resources 的 SpriteFrame 子資源）：<basePath><檔名>/spriteFrame */
export function academyIconResourcePath(group: AcademyIconGroup, key: string, map: AcademyIconMapData = ACADEMY_ICON_MAP): string | null {
    const file = map[group]?.[key];
    if (!file) return null;
    return `${map.basePath}${file}/spriteFrame`;
}

/** 候選路徑清單；查不到時為空陣列，交給 loadAcademyIcon 直接回 null */
export function academyIconCandidates(group: AcademyIconGroup, key: string, map: AcademyIconMapData = ACADEMY_ICON_MAP): string[] {
    const path = academyIconResourcePath(group, key, map);
    return path ? [path] : [];
}

/**
 * 依序嘗試候選路徑載入。任何例外或空值都視為缺圖，回 null（呼叫端保留文字佔位）。
 * load 由接線端注入（實際為 cc 的 resources 載入），本函式不碰引擎。
 */
export async function loadAcademyIcon<T>(paths: readonly string[], load: (path: string) => Promise<T | null>): Promise<T | null> {
    for (const path of paths) {
        try {
            const value = await load(path);
            if (value) return value;
        } catch {
            // 缺檔或載入失敗：試下一個候選，全部失敗就回 null
        }
    }
    return null;
}

/**
 * 五屬性共用圖示的資源路徑（唯一來源：shared/StatIconConfig 的 STAT_ICONS）。
 * STAT_ICONS 的路徑帶結尾 /texture，但 SpriteFrame 載入器與大圖快取都是自己補 /spriteFrame、/texture，
 * 所以這裡去掉結尾的 /texture，回傳「stem」；查不到回傳 null。
 */
export function statIconStem(stat: string): string | null {
    const hit = STAT_ICONS.find((s) => s.id === stat);
    return hit ? hit.icon.replace(/\/texture$/, '') : null;
}
