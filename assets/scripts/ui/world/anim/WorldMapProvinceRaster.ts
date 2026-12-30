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

/**
 * 從全尺寸遮罩 RGBA 以最近鄰取樣成 dw×dh 的州序陣列（程式自己取樣，不靠瀏覽器縮圖）。
 * 瀏覽器縮圖在部分瀏覽器（Safari）即使關掉平滑也可能混色，邊界會出現 1..N 之間的假州序。
 * 取像素中心，值不在 1..maxLabel 的視為 0。
 */
export function sampleLabelsNearest(
    rgba: ArrayLike<number>,
    sw: number,
    sh: number,
    dw: number,
    dh: number,
    maxLabel: number,
): Uint8Array {
    const out = new Uint8Array(dw * dh);
    for (let y = 0; y < dh; y++) {
        const sy = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / dh));
        for (let x = 0; x < dw; x++) {
            const sx = Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / dw));
            const v = rgba[(sy * sw + sx) * 4];
            out[y * dw + x] = v >= 1 && v <= maxLabel ? v : 0;
        }
    }
    return out;
}

/**
 * 去雜點：四連通同州序的小塊面積不足 minArea 者，改成周圍最多的州序（無鄰居則 0）。
 * 用來吃掉解碼誤差造成的孤立點與細線，州色整片平塗。
 */
export function despeckleLabels(labels: Uint8Array, w: number, h: number, minArea: number): Uint8Array {
    const out = labels.slice();
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    for (let start = 0; start < out.length; start++) {
        if (seen[start]) continue;
        const v = out[start];
        const comp: number[] = [];
        const around = new Map<number, number>();
        stack.push(start);
        seen[start] = 1;
        while (stack.length > 0) {
            const i = stack.pop() as number;
            comp.push(i);
            const x = i % w;
            const y = (i - x) / w;
            for (let k = 0; k < 4; k++) {
                const nx = x + DX[k];
                const ny = y + DY[k];
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const j = ny * w + nx;
                if (out[j] === v) {
                    if (!seen[j]) {
                        seen[j] = 1;
                        stack.push(j);
                    }
                } else {
                    around.set(out[j], (around.get(out[j]) ?? 0) + 1);
                }
            }
        }
        // 背景（0）大塊不處理；只吃小塊的州序與小洞
        if (comp.length >= minArea) continue;
        let best = 0;
        let bestN = -1;
        for (const [lab, n] of around) {
            if (n > bestN) {
                best = lab;
                bestN = n;
            }
        }
        for (const i of comp) out[i] = best;
    }
    return out;
}

/** 州序資料檔（han13-labels.json）：w×h 的州序，列優先 RLE，字串 "值:連續數,值:連續數,…"。 */
export interface LabelsData {
    w: number;
    h: number;
    n: number;
    rle: string;
}

/** 解 RLE 成州序陣列；資料壞掉（長度不符、值超範圍）回 null。完全不經過瀏覽器解圖。 */
export function decodeLabelsData(d: LabelsData | null | undefined): Uint8Array | null {
    if (!d || !(d.w > 0) || !(d.h > 0) || typeof d.rle !== 'string') return null;
    const out = new Uint8Array(d.w * d.h);
    let pos = 0;
    for (const part of d.rle.split(',')) {
        const [vs, cs] = part.split(':');
        const v = Number(vs);
        const c = Number(cs);
        if (!Number.isInteger(v) || !Number.isInteger(c) || v < 0 || v > d.n || c < 1 || pos + c > out.length) return null;
        out.fill(v, pos, pos + c);
        pos += c;
    }
    return pos === out.length ? out : null;
}
