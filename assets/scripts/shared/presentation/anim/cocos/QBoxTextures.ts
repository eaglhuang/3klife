/**
 * QBoxTextures.ts — 執行期產生的小貼圖（圓盤、圓角條），生活層 Q 大頭的框／陰影／精力條共用。
 * 全部是白底 alpha 貼圖，用 Sprite.color 上色；全隊共用同一張貼圖（圓盤一張、圓角條一張），
 * 所以框、陰影、精力條不會每位武將各斷一批。
 */
import { SpriteFrame, Texture2D } from 'cc';

let disc: SpriteFrame | null = null;
let bar: SpriteFrame | null = null;

function build(w: number, h: number, alphaAt: (x: number, y: number) => number): SpriteFrame {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = 255;
            data[i + 3] = Math.round(255 * alphaAt(x + 0.5, y + 0.5));
        }
    }
    const tex = new Texture2D();
    tex.reset({ width: w, height: h, format: Texture2D.PixelFormat.RGBA8888, mipmapLevel: 0 });
    tex.uploadData(data);
    const sf = new SpriteFrame();
    sf.texture = tex;
    // 執行期貼圖不是影像資產，動態圖集沒辦法複製它的像素；這兩張共用，自己成批即可
    sf.packable = false;
    return sf;
}

/** 圓盤（128×128，邊緣 1px 柔化）；拉成橢圓就是陰影 */
export function getDiscFrame(): SpriteFrame {
    if (!disc) {
        const n = 128;
        disc = build(n, n, (x, y) => Math.max(0, Math.min(1, n / 2 - Math.hypot(x - n / 2, y - n / 2))));
    }
    return disc;
}

/** 圓角條（64×32，橫向九宮格 15）；精力條底與填色用 */
export function getBarFrame(): SpriteFrame {
    if (!bar) {
        const w = 64;
        const h = 32;
        const r = 15;
        bar = build(w, h, (x, y) => {
            const cx = Math.max(r, Math.min(w - r, x));
            const cy = Math.max(r, Math.min(h - r, y));
            return Math.max(0, Math.min(1, r - Math.hypot(x - cx, y - cy)));
        });
        bar.insetLeft = 15;
        bar.insetRight = 15;
        bar.insetTop = 0;
        bar.insetBottom = 0;
    }
    return bar;
}
