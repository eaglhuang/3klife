// @spec-source → side-session-notes hub-v2/art-brief「銜接規則」（迴廊簷、月門牆、石階）
/**
 * UiHubSeam — 據點段與段接縫上的建築過渡，讓整條看起來是一座院子。沒有專屬圖，用 Graphics 畫；不接點擊。
 * 直拿蓋在上下兩段的接縫上；橫拿一律用廊柱。
 *
 * Unity 對照：接縫上蓋一個裝飾 Prefab。
 */
import { Color, Graphics, Node } from 'cc';
import type { HubSeam } from './UiHubTypes';
import { uiNode, uiPlace, uiPx } from './UiKitNodes';

const TILE = new Color(72, 80, 88, 255);
const TILE_DARK = new Color(46, 52, 60, 255);
const TILE_EDGE = new Color(122, 132, 138, 255);
const WALL = new Color(176, 160, 138, 255);
const WALL_SHADE = new Color(140, 124, 104, 255);
const STONE = new Color(150, 144, 134, 255);
const STONE_LIGHT = new Color(196, 188, 174, 255);
const WOOD = new Color(122, 46, 36, 255);
const WOOD_LIGHT = new Color(168, 74, 52, 255);
const SHADOW = new Color(20, 14, 10, 70);
const MIST = new Color(236, 238, 236, 255);

function rect(g: Graphics, color: Color, x: number, y: number, w: number, h: number): void {
    g.fillColor = color;
    g.rect(x, y, w, h);
    g.fill();
}

/** 瓦片屋脊：一排筒瓦加瓦當，y 是下緣 */
function tiles(g: Graphics, width: number, y: number, h: number): void {
    const px = uiPx;
    rect(g, TILE, -width / 2, y, width, h);
    const step = px(14);
    for (let x = -width / 2; x < width / 2; x += step) {
        rect(g, TILE_DARK, x + step * 0.7, y, step * 0.3, h);
        g.fillColor = TILE_EDGE;
        g.circle(x + step * 0.35, y, px(4));
        g.fill();
    }
    rect(g, TILE_DARK, -width / 2, y + h - px(5), width, px(5));
}

/** 月門牆：中間開一個圓門（門洞透空）、瓦頂、門下兩級石階 */
function moonGate(g: Graphics, width: number): void {
    const px = uiPx;
    const top = px(30);
    const bottom = -px(44);
    const r = px(48);
    const cy = -px(22);
    rect(g, WALL, -width / 2, bottom, width / 2 - r, top - bottom);
    rect(g, WALL, r, bottom, width / 2 - r, top - bottom);
    const slices = 24;
    const step = (r * 2) / slices;
    for (let i = 0; i < slices; i++) {
        const x = -r + i * step;
        const mid = x + step / 2;
        const up = cy + Math.sqrt(Math.max(0, r * r - mid * mid));
        if (up < top) rect(g, WALL, x, up, step, top - up);
    }
    rect(g, WALL_SHADE, -width / 2, bottom, width / 2 - r, px(12));
    rect(g, WALL_SHADE, r, bottom, width / 2 - r, px(12));
    g.lineWidth = px(7);
    g.strokeColor = STONE_LIGHT;
    g.arc(0, cy, r, -0.45, Math.PI + 0.45, true);
    g.stroke();
    rect(g, STONE, -px(40), bottom, px(80), px(9));
    rect(g, STONE_LIGHT, -px(30), bottom + px(9), px(60), px(8));
    tiles(g, width, top - px(4), px(18));
}

function eave(g: Graphics, width: number): void {
    const px = uiPx;
    rect(g, SHADOW, -width / 2, -px(40), width, px(12));
    rect(g, WOOD, -width / 2, -px(28), width, px(14));
    rect(g, WOOD_LIGHT, -width / 2, -px(18), width, px(3));
    tiles(g, width, -px(14), px(40));
}

function steps(g: Graphics, width: number): void {
    const px = uiPx;
    for (let i = 0; i < 4; i++) {
        const w = width * (0.66 + i * 0.09);
        const y = px(14 - i * 16);
        rect(g, STONE, -w / 2, y, w, px(12));
        rect(g, STONE_LIGHT, -w / 2, y + px(12), w, px(4));
    }
}

function mist(g: Graphics, width: number): void {
    const px = uiPx;
    for (let i = 0; i < 9; i++) {
        g.fillColor = new Color(MIST.r, MIST.g, MIST.b, i % 2 ? 120 : 170);
        g.ellipse(-width / 2 + (width / 8) * i, px(i % 3 * 6 - 6), width / 7, px(20 + (i % 2) * 8));
        g.fill();
    }
}

/** 橫拿的段間廊柱 */
function pillar(g: Graphics, height: number): void {
    const px = uiPx;
    rect(g, SHADOW, -px(18), -height / 2, px(36), height);
    rect(g, WOOD, -px(13), -height / 2, px(26), height);
    rect(g, WOOD_LIGHT, -px(6), -height / 2, px(5), height);
    rect(g, STONE, -px(18), -height / 2, px(36), px(22));
    rect(g, STONE_LIGHT, -px(16), -height / 2 + px(22), px(32), px(6));
    rect(g, TILE_DARK, -px(18), height / 2 - px(16), px(36), px(16));
}

/** boundary 是接縫在捲動方向上的位置；cross 是另一邊的長度 */
export function drawHubSeam(content: Node, seam: HubSeam, boundary: number, cross: number, landscape: boolean): Node {
    const node = uiNode(content, `HubSeam:${seam}`);
    uiPlace(node, landscape ? { x: boundary, y: 0, w: uiPx(36), h: cross } : { x: 0, y: -boundary, w: cross, h: uiPx(88) });
    const g = node.addComponent(Graphics);
    if (landscape) pillar(g, cross);
    else if (seam === 'eave') eave(g, cross);
    else if (seam === 'moongate') moonGate(g, cross);
    else if (seam === 'steps') steps(g, cross);
    else mist(g, cross);
    return node;
}
