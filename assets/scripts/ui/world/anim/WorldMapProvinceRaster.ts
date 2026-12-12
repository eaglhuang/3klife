/**
 * WorldMapProvinceRaster — 州遮罩的點陣處理（純邏輯，不依賴 cc，方便測試）。
 *
 * - growLabels：han13-mask 的州區塊只覆蓋種子附近的小塊；用「最近州優先」的廣度優先擴張，
 *   把每個州往外長 radius 個像素。兩州相遇處自然成為州界，色塊不會跨州互相疊。
 * - paintOverlay：依州色填半透明底色，並在州與州相接處（較濃）與州區塊外緣（較淡）描淡墨線。
 */

export interface Rgb {
    readonly r: number;
    readonly g: number;
    readonly b: number;
}

const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];

/** labels：每像素州序（1..N，0＝無）；回傳擴張後的新陣列。 */
export function growLabels(labels: Uint8Array, w: number, h: number, radius: number): Uint8Array {
    const out = labels.slice();
    const dist = new Uint8Array(w * h);
    let frontier: number[] = [];
    for (let i = 0; i < out.length; i++) if (out[i] !== 0) frontier.push(i);
    for (let step = 1; step <= radius && frontier.length > 0; step++) {
        const next: number[] = [];
        for (const i of frontier) {
            const x = i % w;
            const y = (i - x) / w;
            for (let k = 0; k < 4; k++) {
                const nx = x + DX[k];
                const ny = y + DY[k];
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const j = ny * w + nx;
                if (out[j] !== 0) continue;
                out[j] = out[i];
                dist[j] = step;
                next.push(j);
            }
        }
        frontier = next;
    }
    return out;
}

const INK_BORDER = { r: 70, g: 50, b: 30 };

/** 依州色（索引＝州序-1）畫 RGBA：底色 fillAlpha、州界 borderAlpha、區塊外緣 edgeAlpha。 */
export function paintOverlay(
    labels: Uint8Array,
    w: number,
    h: number,
    colors: readonly (Rgb | null)[],
    fillAlpha: number,
    borderAlpha: number,
    edgeAlpha: number,
): Uint8Array {
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = y * w + x;
            const v = labels[i];
            if (v === 0) continue;
            const c = colors[v - 1];
            if (!c) continue;
            const right = x + 1 < w ? labels[i + 1] : 0;
            const down = y + 1 < h ? labels[i + w] : 0;
            const left = x > 0 ? labels[i - 1] : 0;
            const up = y > 0 ? labels[i - w] : 0;
            let border = 0;
            for (const n of [right, down, left, up]) {
                if (n === v) continue;
                border = Math.max(border, n === 0 ? 1 : 2);
            }
            const o = i * 4;
            if (border === 2) {
                out[o] = INK_BORDER.r;
                out[o + 1] = INK_BORDER.g;
                out[o + 2] = INK_BORDER.b;
                out[o + 3] = borderAlpha;
            } else if (border === 1) {
                out[o] = INK_BORDER.r;
                out[o + 1] = INK_BORDER.g;
                out[o + 2] = INK_BORDER.b;
                out[o + 3] = edgeAlpha;
            } else {
                out[o] = c.r;
                out[o + 1] = c.g;
                out[o + 2] = c.b;
                out[o + 3] = fillAlpha;
            }
        }
    }
    return out;
}
