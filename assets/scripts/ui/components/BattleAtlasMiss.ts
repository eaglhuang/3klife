/**
 * BattleAtlasMiss — 戰場圖集（ui/battle-atlas）載入失敗時的提示。
 *
 * 圖載不到時畫面會靜靜退回舊畫法（Graphics），玩家看不出來，主控台也沒有線索。
 * 這裡每張圖只警告一次（一行），方便找出漏打包的圖。純函式，不依賴 cc。
 */

export const BATTLE_ATLAS_PREFIX = 'ui/battle-atlas/';

/** 是否為戰場圖集內的路徑（只有這些路徑的失敗才需要警告） */
export function isBattleAtlasPath(path: string): boolean {
    return path.startsWith(BATTLE_ATLAS_PREFIX);
}

/** 警告那一行的文字 */
export function battleAtlasMissLine(path: string): string {
    return `[battle-atlas] 圖 ${path} 載入失敗，改用舊畫法（請確認已打包進 assets/resources/ui/battle-atlas）`;
}

/**
 * 建立一個「同一路徑只送一次」的回報器。
 * 回傳 true 代表這次真的送出警告，false 代表非圖集路徑或已經警告過。
 */
export function createBattleAtlasMissReporter(sink: (line: string) => void): (path: string) => boolean {
    const seen = new Set<string>();
    return (path: string): boolean => {
        if (!isBattleAtlasPath(path) || seen.has(path)) return false;
        seen.add(path);
        sink(battleAtlasMissLine(path));
        return true;
    };
}

const reporter = createBattleAtlasMissReporter((line) => console.warn(line));

/** 戰場圖集某張圖載不到時呼叫；全場次每張圖只會印一行 */
export function reportBattleAtlasMiss(path: string): boolean {
    return reporter(path);
}
