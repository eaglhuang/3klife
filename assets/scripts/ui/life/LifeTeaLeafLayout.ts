/**
 * LifeTeaLeafLayout — 泡茶面板茶葉鈕的排版（純函式，不依賴 cc）
 *
 * 固定 4 欄；超過 4 顆就換行（最多 2 列，8 顆）。直向、橫向都在卡片內、彼此不重疊。
 * 座標：卡片左下角為原點、單位同卡片寬高；按鈕高度＝卡高 × 0.16（原本最小值），不縮。
 */
export interface TeaLeafBox { x: number; y: number; w: number; h: number }

const COLS = 4;
const MARGIN_X = 0.06;
const GAP_X = 0.03;
const GAP_Y = 0.04;
/** 茶葉區頂緣（卡高比例）；頂端留給「水溫／浸泡」之下的提示列 */
const TOP = 0.58;
export const TEA_LEAF_MIN_H = 0.16;

export function teaLeafGrid(cw: number, ch: number, count: number): TeaLeafBox[] {
    const n = Math.max(0, Math.floor(count));
    const gapX = cw * GAP_X;
    const gapY = ch * GAP_Y;
    const bw = (cw * (1 - MARGIN_X * 2) - gapX * (COLS - 1)) / COLS;
    const bh = ch * TEA_LEAF_MIN_H;
    const out: TeaLeafBox[] = [];
    for (let i = 0; i < n; i++) {
        const row = Math.floor(i / COLS);
        const col = i % COLS;
        out.push({
            x: cw * MARGIN_X + col * (bw + gapX),
            y: ch * TOP - (row + 1) * bh - row * gapY,
            w: bw,
            h: bh,
        });
    }
    return out;
}
