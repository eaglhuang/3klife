// @spec-source → 天下大地圖點城說明卡 直屏版（WorldMapPanel._showCard，PROG-2-12300 流亡君主字樣）
/**
 * CityCardLayout — 點城說明卡的直屏排版（純 TS，開關預設關、尚未接線）。
 * 標題列：城名（副標「城池說明」）＋返回鍵；資料併成一列（持有、州、流亡君主有才列）；
 * 下面一塊是易主與邊境紀錄，字太多就往小字縮，縮到最小還放不下才會在測試裡報錯。
 */
import { CHRONICLE_BG } from './ChronicleLayout';
import type { CityCardView } from './CityCardModel';
import { UX_LINE, UX_MIN, uxBackdrop, uxFitText, uxHeader, uxLineCount, uxPhoneFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const CITY_CARD_BG = CHRONICLE_BG;

export function cityCardScreen(width: number, height: number, view: CityCardView, back: string, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxPhoneFrame(width, height, insets);
    const out = uxBackdrop(f, CITY_CARD_BG, 0.5);
    const { x, y, w, h } = f.safe;
    const pad = 12;
    const gap = 8;
    const top = uxHeader(f, out, { back, backName: 'BtnCityCardBack', title: view.name, sub: view.sub });

    // 資料併成一列：持有、州、流亡君主（有才列）並排，一個框、小標在上、值在下
    const rowH = 62;
    let cy = top;
    const cells = view.rows.length;
    const cellW = (w - pad * 4) / Math.max(1, cells);
    out.push({ k: 'box', style: 'row', x: x + pad, y: cy, w: w - pad * 2, h: rowH });
    view.rows.forEach((row, i) => {
        const cx = x + pad * 2 + cellW * i;
        // 小標 16：小視窗實測約 10 CSS px 偏小，調到約 12 CSS px 以上（12/19 PM 裁決）
        out.push({ k: 'text', text: row.label, size: 16, color: 'dim', x: cx, y: cy + 4, w: cellW - 8, h: 22 });
        const fit = uxFitText(row.value, cellW - 8, rowH - 30, 17, UX_MIN.portrait.font);
        out.push({ k: 'text', text: row.value, size: fit.size, bold: true, color: 'cream', x: cx, y: cy + 28, w: cellW - 8, h: rowH - 30 });
    });
    cy += rowH + gap;

    // 紀錄框：占剩下的高度；沒有紀錄就不畫框
    if (view.lines.length > 0) {
        const panelY = cy + 4;
        const panelH = y + h - pad - panelY;
        if (panelH > 40) {
            out.push({ k: 'box', style: 'panel', x: x + pad, y: panelY, w: w - pad * 2, h: panelH });
            // 放不下就從最舊的開始省略，保留最新的；省略幾則要寫出來
            const maxH = panelH - pad * 2 - 22;
            const textOf = (n: number): string => {
                const hidden = view.lines.length - n;
                const shown = view.lines.slice(hidden);
                return (hidden > 0 ? [view.older.split('{n}').join(String(hidden))] : []).concat(shown).join('\n');
            };
            let n = view.lines.length;
            let fit = uxFitText(textOf(n), w - pad * 4, maxH, 15, UX_MIN.portrait.font);
            while (!fit.fits && n > 1) { n -= 1; fit = uxFitText(textOf(n), w - pad * 4, maxH, 15, UX_MIN.portrait.font); }
            // 一則一個文字塊，不靠字串裡的換行（各端對 \n 的處理不同）
            out.push({ k: 'text', text: view.history, size: 13, bold: true, color: 'hi', x: x + pad * 2, y: panelY + pad, w: w - pad * 4, h: 18 });
            let ly = panelY + pad + 22;
            for (const line of textOf(n).split('\n')) {
                const lh = Math.ceil(uxLineCount(line, fit.size, w - pad * 4) * fit.size * UX_LINE);
                out.push({ k: 'text', text: line, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: x + pad * 2, y: ly, w: w - pad * 4, h: lh });
                ly += lh;
            }
        }
    }
    return { frame: f, items: out };
}
