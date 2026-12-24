/**
 * LifeCityEmoteArt — 城市地圖 Q 頭小人頭上的 12 種表情貼圖（用 Graphics 畫，不需要圖檔）
 *
 * 以原點為中心，s＝半徑（像素）。每次呼叫會先清掉舊的內容。
 */
import { Color, Graphics } from 'cc';
import type { CityEmote } from '../LifeCityQHeadModel';

const INK = new Color(58, 34, 22, 255);
const RED = new Color(226, 58, 62, 255);
const ORANGE = new Color(250, 150, 40, 255);
const YELLOW = new Color(255, 212, 64, 255);
const BLUE = new Color(84, 172, 240, 255);
const PURPLE = new Color(146, 96, 206, 255);
const GREEN = new Color(66, 160, 104, 255);
const WHITE = new Color(255, 255, 255, 255);

type Pt = readonly [number, number];

/** 多邊形：填色加深色描邊，在花花的地圖上才看得清楚 */
function poly(g: Graphics, pts: readonly Pt[], s: number, fill: Color): void {
    g.fillColor = fill;
    pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x * s, y * s) : g.lineTo(x * s, y * s)));
    g.close();
    g.fill();
    pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x * s, y * s) : g.lineTo(x * s, y * s)));
    g.close();
    g.stroke();
}

function dot(g: Graphics, x: number, y: number, r: number, s: number, fill: Color, outline = true): void {
    g.fillColor = fill;
    g.circle(x * s, y * s, r * s);
    g.fill();
    if (!outline) return;
    g.circle(x * s, y * s, r * s);
    g.stroke();
}

/** 線條畫兩次：深色粗底＋彩色細線 */
function line(g: Graphics, pts: readonly Pt[], s: number, color: Color, width: number): void {
    for (const [c, w] of [[INK, width + 0.18], [color, width]] as const) {
        g.strokeColor = c;
        g.lineWidth = w * s;
        pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x * s, y * s) : g.lineTo(x * s, y * s)));
        g.stroke();
    }
    g.strokeColor = INK;
    g.lineWidth = 0.1 * s;
}

/** 水滴：上尖下圓 */
function drop(cx: number, cy: number, r: number): Pt[] {
    const pts: Pt[] = [[cx, cy + r * 1.9]];
    for (let i = 0; i <= 12; i++) {
        const a = (25 - i * (230 / 12)) * (Math.PI / 180);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return pts;
}

function star(cx: number, cy: number, r: number): Pt[] {
    return Array.from({ length: 10 }, (_, i): Pt => {
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 === 0 ? r : r * 0.48;
        return [cx + Math.cos(a) * k, cy + Math.sin(a) * k];
    });
}

function heart(): Pt[] {
    return Array.from({ length: 28 }, (_, i): Pt => {
        const a = (i / 28) * Math.PI * 2;
        return [Math.sin(a) ** 3 * 0.9, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17];
    });
}

const PAINT: Record<CityEmote, (g: Graphics, s: number) => void> = {
    heart: (g, s) => poly(g, heart(), s, RED),
    anger: (g, s) => {
        poly(g, [[0, 1], [0.4, 0.45], [0.55, 0.65], [0.8, -0.1], [0.6, -0.7], [0, -0.95], [-0.6, -0.7], [-0.8, -0.1], [-0.5, 0.5], [-0.3, 0.25]], s, RED);
        poly(g, [[0, 0.25], [0.35, -0.3], [0.2, -0.75], [-0.2, -0.75], [-0.35, -0.3]], s, ORANGE);
    },
    sweat: (g, s) => { poly(g, drop(-0.25, -0.25, 0.5), s, BLUE); poly(g, drop(0.6, 0.1, 0.25), s, BLUE); },
    exclaim: (g, s) => { poly(g, [[-0.28, 0.95], [0.28, 0.95], [0.14, -0.25], [-0.14, -0.25]], s, RED); dot(g, 0, -0.7, 0.22, s, RED); },
    question: (g, s) => {
        line(g, [[-0.45, 0.45], [-0.3, 0.8], [0.1, 0.9], [0.45, 0.65], [0.4, 0.25], [0.05, 0], [0, -0.3]], s, BLUE, 0.24);
        dot(g, 0, -0.75, 0.2, s, BLUE);
    },
    music: (g, s) => {
        line(g, [[-0.35, -0.6], [-0.35, 0.65], [0.6, 0.85], [0.6, -0.4]], s, PURPLE, 0.18);
        dot(g, -0.55, -0.65, 0.28, s, PURPLE);
        dot(g, 0.4, -0.45, 0.28, s, PURPLE);
    },
    sleep: (g, s) => {
        line(g, [[-0.85, 0], [-0.1, 0], [-0.85, -0.8], [-0.1, -0.8]], s, BLUE, 0.2);
        line(g, [[0.25, 0.9], [0.8, 0.9], [0.25, 0.3], [0.8, 0.3]], s, BLUE, 0.16);
    },
    tear: (g, s) => { poly(g, drop(-0.45, -0.3, 0.36), s, BLUE); poly(g, drop(0.45, -0.3, 0.36), s, BLUE); },
    starry: (g, s) => { poly(g, star(-0.3, -0.15, 0.7), s, YELLOW); poly(g, star(0.6, 0.55, 0.4), s, YELLOW); },
    dizzy: (g, s) => {
        const pts = Array.from({ length: 34 }, (_, i): Pt => {
            const a = i * 0.45;
            const r = 0.06 + i * 0.025;
            return [Math.cos(a) * r, Math.sin(a) * r];
        });
        line(g, pts, s, PURPLE, 0.14);
    },
    hungry: (g, s) => {
        // 一碗飯
        dot(g, 0, 0.05, 0.6, s, WHITE);
        poly(g, [[-0.9, 0.1], [0.9, 0.1], [0.5, -0.75], [-0.5, -0.75]], s, GREEN);
    },
    coin: (g, s) => {
        dot(g, 0, 0, 0.88, s, YELLOW);
        poly(g, [[-0.28, 0.28], [0.28, 0.28], [0.28, -0.28], [-0.28, -0.28]], s, ORANGE);
    },
    fire: (g, s) => {
        poly(g, [[0, 0.95], [0.3, 0.4], [0.55, 0.55], [0.7, -0.15], [0.45, -0.7], [0, -0.85], [-0.45, -0.7], [-0.7, -0.15], [-0.4, 0.35], [-0.2, 0.2]], s, ORANGE);
        dot(g, 0, -0.45, 0.28, s, YELLOW, false);
    },
    snicker: (g, s) => {
        // 瞇眼偷笑的圓臉
        dot(g, 0, 0, 0.85, s, YELLOW);
        line(g, [[-0.5, 0.15], [-0.3, 0.35], [-0.1, 0.15]], s, INK, 0.06);
        line(g, [[0.1, 0.15], [0.3, 0.35], [0.5, 0.15]], s, INK, 0.06);
        line(g, [[-0.4, -0.2], [-0.1, -0.45], [0.35, -0.35], [0.5, -0.15]], s, INK, 0.06);
    },
    scroll: (g, s) => {
        // 竹簡：四片直竹片加兩道繩
        for (let i = 0; i < 4; i++) {
            const x = -0.76 + i * 0.4;
            poly(g, [[x, -0.75], [x + 0.32, -0.75], [x + 0.32, 0.75], [x, 0.75]], s, GREEN);
        }
        line(g, [[-0.85, 0.4], [0.85, 0.4]], s, RED, 0.08);
        line(g, [[-0.85, -0.4], [0.85, -0.4]], s, RED, 0.08);
    },
};

export const CITY_EMOTES = Object.keys(PAINT) as CityEmote[];

export function paintCityEmote(g: Graphics, emote: CityEmote | null, s: number): void {
    g.clear();
    if (!emote) return;
    g.strokeColor = INK;
    g.lineWidth = 0.1 * s;
    PAINT[emote](g, s);
}
