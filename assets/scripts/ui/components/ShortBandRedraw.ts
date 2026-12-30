/**
 * 缺額帶重畫判斷（PROG-2-10697）。純函式、不依賴 cc，方便無引擎環境測試。
 * 兵糧每次變動都會整批重刷卡面；幾何鍵（寬×高）沒變時，Graphics 內容其實相同，就不 clear 重畫。
 */

/** 只需要 clear() 的繪圖目標（Cocos Graphics 的子集） */
export interface ClearableGraphics {
    clear(): void;
}

/**
 * 幾何鍵與上次相同就什麼都不做；不同（或首次）才 clear 後呼叫 draw，並記下新鍵。
 * @returns true 表示實際執行了 clear＋重畫
 */
export function redrawIfDrawKeyChanged<G extends ClearableGraphics>(
    lastKeys: WeakMap<G, string>,
    g: G,
    drawKey: string,
    draw: (g: G) => void,
): boolean {
    if (lastKeys.get(g) === drawKey) return false;
    g.clear();
    draw(g);
    lastKeys.set(g, drawKey);
    return true;
}
