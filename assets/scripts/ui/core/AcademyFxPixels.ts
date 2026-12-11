// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547)；使用者要求：特效要漸層收尖、不用扁圓盤（PROG-2-11272）
/**
 * AcademyFxPixels — 修業特效用的小貼圖像素（純邏輯，不依賴 cc）
 *
 * 全部程式產生，不新增圖檔：柔光點、四芒星、收尖光束、彩虹光環。尺寸刻意做小（手機記憶體），
 * 顏色用白色讓 Sprite 染色（彩虹光環例外，本身帶色相）。
 */
export interface FxPixels {
    width: number;
    height: number;
    /** RGBA8888 */
    data: Uint8Array;
}

function make(width: number, height: number, shade: (u: number, v: number) => [number, number, number, number]): FxPixels {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            // u、v 為 -1～1 的中心座標
            const [r, g, b, a] = shade(((x + 0.5) / width) * 2 - 1, ((y + 0.5) / height) * 2 - 1);
            const i = (y * width + x) * 4;
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
        }
    }
    return { width, height, data };
}

/** 色相 0～360 轉 RGB（飽和度、明度固定偏亮） */
export function hueRgb(hue: number): [number, number, number] {
    const h = (((hue % 360) + 360) % 360) / 60;
    const x = 1 - Math.abs((h % 2) - 1);
    const [r, g, b] = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
    const lift = (c: number): number => Math.round(80 + c * 175);
    return [lift(r), lift(g), lift(b)];
}

export function glowPixels(size = 64): FxPixels {
    return make(size, size, (u, v) => {
        const d = Math.sqrt(u * u + v * v);
        return [255, 255, 255, Math.pow(Math.max(0, 1 - d), 1.8)];
    });
}

export function sparkPixels(size = 64): FxPixels {
    return make(size, size, (u, v) => {
        const arm = (a: number, b: number): number => Math.max(0, 1 - Math.abs(a)) * Math.max(0, 1 - Math.abs(b) / (0.14 * (1 - Math.abs(a)) + 0.001));
        const core = Math.pow(Math.max(0, 1 - Math.sqrt(u * u + v * v) * 2.6), 2);
        return [255, 255, 255, Math.max(arm(u, v), arm(v, u), core)];
    });
}

/** 由下（圓心端）往上收尖的光束；寬度往尖端縮到 0，亮度同步淡出 */
export function rayPixels(width = 32, height = 128): FxPixels {
    return make(width, height, (u, v) => {
        // 貼圖第 0 列在上方：t = 0 尖端、1 根部
        const t = (v + 1) / 2;
        const half = 0.08 + 0.92 * t;
        const side = Math.max(0, 1 - Math.abs(u) / half);
        const fade = Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 6 + 0.35);
        return [255, 255, 255, Math.pow(side, 1.4) * fade];
    });
}

export function rainbowRingPixels(size = 192): FxPixels {
    return make(size, size, (u, v) => {
        const d = Math.sqrt(u * u + v * v);
        const edge = (d - 0.82) / (d < 0.82 ? 0.22 : 0.1);
        const alpha = Math.exp(-edge * edge * 2.2) * (d <= 1 ? 1 : 0);
        const [r, g, b] = hueRgb((Math.atan2(v, u) * 180) / Math.PI);
        return [r, g, b, alpha];
    });
}
