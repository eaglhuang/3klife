// @spec-source → 生活技能專屬玩法企劃表 第 5 組（醫術與買賣）；PROG-2-12013
/**
 * SkillPlayShapesGroup5 — 第 5 組（草藥、針灸、接骨、接生、推拿、買賣、擺攤、估價）的向量圖形
 *
 * 與 SkillPlayShapes.ts 同一套畫法：每個圖形畫在 (0,0)～(w,h) 內，value／value2／tint 由玩法每幀回報。
 * SkillPlayShapes.ts 會把本表併入 DRAW，玩法端只認 VectorShapeId。
 */
import { Color, Graphics } from 'cc';
import type { PartTint, VectorShapeId } from '../../../core/life/skillplay/SkillPlayTypes';
import { TINT_RGB } from '../../../core/life/skillplay/SkillPlayRegistry';

interface Style { readonly value: number; readonly value2: number; readonly tint: PartTint }
type G = Graphics;

function col(r: number, g: number, b: number, a = 255): Color { return new Color(r, g, b, a); }
function tintColor(t: PartTint, a = 255): Color { const c = TINT_RGB[t]; return col(c[0], c[1], c[2], a); }
function rect(g: G, c: Color, x: number, y: number, w: number, h: number, r = 0): void {
    g.fillColor = c;
    if (r > 0) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    g.fill();
}
function disc(g: G, c: Color, x: number, y: number, r: number): void { g.fillColor = c; g.circle(x, y, r); g.fill(); }
function oval(g: G, c: Color, x: number, y: number, rx: number, ry: number): void { g.fillColor = c; g.ellipse(x, y, rx, ry); g.fill(); }
function poly(g: G, c: Color, pts: number[][]): void {
    g.fillColor = c;
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.close(); g.fill();
}
function seg(g: G, c: Color, wd: number, x1: number, y1: number, x2: number, y2: number): void {
    g.strokeColor = c; g.lineWidth = wd; g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}

export const GROUP5_SHAPE_IDS: readonly VectorShapeId[] = [
    'herb_wall', 'drawer', 'sick_tag', 'powder',
    'clinic_wall', 'body_map', 'acu_point', 'needle',
    'bone', 'bone_target', 'hand', 'palm',
    'beat_track', 'beat_marker', 'warm_glow', 'lung',
    'massage_back', 'sore_spot',
    'goods_basket', 'goods', 'coin_stack', 'stall_table', 'street_wall',
    'customer', 'shout_bubble',
    'relic', 'magnifier', 'seal_mark',
];

export const DRAW_GROUP5: Partial<Record<VectorShapeId, (g: G, w: number, h: number, s: Style) => void>> = {
    herb_wall: (g, w, h) => {
        rect(g, col(88, 62, 44), 0, 0, w, h);
        for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) rect(g, col(120, 88, 60), x * w / 6 + 4, y * h / 3 + 6, w / 6 - 8, h / 3 - 12, 3);
    },
    drawer: (g, w, h, s) => {
        rect(g, col(150, 110, 70), 0, 0, w, h, 4);
        rect(g, col(220, 190, 110), w * 0.35, h * 0.4, w * 0.3, h * 0.12, 2);
        if (s.tint !== 'none') rect(g, tintColor(s.tint, 170), 0, h * 0.8, w, h * 0.2, 3);
    },
    sick_tag: (g, w, h, s) => {
        rect(g, col(236, 214, 160), 0, 0, w, h, 6);
        seg(g, col(120, 90, 60), 2, w * 0.5, h, w * 0.5, h * 1.12);
        disc(g, col(190, 60, 50, Math.floor(60 + 195 * s.value)), w * 0.5, h * 0.5, Math.min(w, h) * 0.22);
    },
    powder: (g, w, h, s) => {
        const a = Math.floor(255 * s.value);
        for (let i = 0; i < 9; i++) disc(g, col(245, 245, 230, a), w * (0.15 + 0.17 * (i % 5)), h * (0.2 + 0.15 * Math.floor(i / 5) + 0.05 * (i % 2)), Math.min(w, h) * 0.06);
    },
    clinic_wall: (g, w, h) => {
        rect(g, col(232, 224, 206), 0, 0, w, h);
        for (let i = 1; i < 5; i++) seg(g, col(190, 180, 160), 2, 0, h * i / 5, w, h * i / 5);
        rect(g, col(140, 100, 70), 0, 0, w, h * 0.18);
    },
    body_map: (g, w, h) => {
        const skin = col(236, 206, 170);
        disc(g, skin, w * 0.5, h * 0.9, w * 0.12);
        rect(g, skin, w * 0.36, h * 0.4, w * 0.28, h * 0.4, 8);
        rect(g, skin, w * 0.2, h * 0.42, w * 0.14, h * 0.36, 6);
        rect(g, skin, w * 0.66, h * 0.42, w * 0.14, h * 0.36, 6);
        rect(g, skin, w * 0.36, 0, w * 0.13, h * 0.42, 6);
        rect(g, skin, w * 0.51, 0, w * 0.13, h * 0.42, 6);
    },
    acu_point: (g, w, h, s) => {
        const r = Math.min(w, h) * 0.22;
        disc(g, s.tint === 'none' ? col(255, 210, 90) : tintColor(s.tint), w / 2, h / 2, r);
        if (s.value > 0.5) { g.strokeColor = col(255, 240, 160); g.lineWidth = 3; g.circle(w / 2, h / 2, r * 1.8); g.stroke(); }
    },
    needle: (g, w, h) => {
        seg(g, col(200, 205, 215), 3, w * 0.1, h * 0.9, w * 0.9, h * 0.1);
        disc(g, col(255, 255, 255), w * 0.9, h * 0.1, 3);
    },
    bone: (g, w, h) => {
        const c = col(236, 226, 200);
        rect(g, c, w * 0.05, h * 0.3, w * 0.9, h * 0.4, h * 0.2);
        disc(g, c, w * 0.08, h * 0.25, h * 0.2); disc(g, c, w * 0.92, h * 0.25, h * 0.2);
        disc(g, c, w * 0.08, h * 0.75, h * 0.2); disc(g, c, w * 0.92, h * 0.75, h * 0.2);
    },
    bone_target: (g, w, h) => {
        const c = col(255, 230, 120, 220);
        for (let x = 0; x < w; x += w / 8) seg(g, c, 3, x, 0, Math.min(w, x + w / 16), 0);
        for (let x = 0; x < w; x += w / 8) seg(g, c, 3, x, h, Math.min(w, x + w / 16), h);
        seg(g, c, 3, 0, 0, 0, h); seg(g, c, 3, w, 0, w, h);
    },
    hand: (g, w, h, s) => {
        const c = s.tint === 'none' ? col(236, 200, 170) : tintColor(s.tint);
        rect(g, c, w * 0.22, h * 0.3, w * 0.56, h * 0.45, w * 0.2);
        for (let i = 0; i < 4; i++) rect(g, c, w * (0.24 + i * 0.13), h * 0.0, w * 0.1, h * 0.36, w * 0.05);
        rect(g, c, 0, h * 0.42, w * 0.3, h * 0.16, h * 0.08);
    },
    palm: (g, w, h, s) => {
        const c = s.tint === 'hot' ? col(235, 95, 70) : col(240, 205, 175);
        disc(g, c, w * 0.5, h * 0.55, w * 0.32);
        for (let i = 0; i < 5; i++) seg(g, c, w * 0.1, w * (0.2 + i * 0.15), h * 0.2, w * (0.2 + i * 0.15), h * 0.02);
    },
    beat_track: (g, w, h) => {
        rect(g, col(60, 50, 70), 0, 0, w, h, h * 0.4);
        rect(g, col(110, 200, 120, 170), w * 0.4, 0, w * 0.2, h);
    },
    beat_marker: (g, w, h, s) => { disc(g, col(255, 220, 120), w * Math.min(1, Math.max(0, s.value)), h / 2, Math.min(w, h) * 0.45); },
    warm_glow: (g, w, h, s) => {
        for (let i = 4; i >= 1; i--) disc(g, col(255, 190, 110, Math.floor(50 * s.value)), w / 2, h / 2, Math.min(w, h) * 0.12 * i);
    },
    lung: (g, w, h, s) => {
        const c = tintColor(s.tint === 'none' ? 'ok' : s.tint);
        oval(g, c, w * 0.32, h * 0.55, w * 0.2, h * 0.36);
        oval(g, c, w * 0.68, h * 0.55, w * 0.2, h * 0.36);
        seg(g, col(120, 70, 60), 4, w * 0.5, h * 0.95, w * 0.5, h * 0.4);
    },
    massage_back: (g, w, h) => {
        rect(g, col(236, 196, 160), 0, 0, w, h, h * 0.4);
        seg(g, col(180, 130, 100), 3, 0, h * 0.5, w, h * 0.5);
    },
    sore_spot: (g, w, h, s) => {
        if (s.value >= 1) disc(g, col(120, 210, 130, 220), w / 2, h / 2, Math.min(w, h) * 0.45);
        else disc(g, col(220, 70, 70, Math.floor(255 * (1 - s.value))), w / 2, h / 2, Math.min(w, h) * 0.45);
    },
    goods_basket: (g, w, h, s) => {
        poly(g, col(150, 105, 60), [[w * 0.05, h * 0.35], [w * 0.95, h * 0.35], [w * 0.82, h * 0.98], [w * 0.18, h * 0.98]]);
        rect(g, col(230, 200, 120), w * 0.15, h * 0.35, w * 0.7, h * 0.55 * Math.min(1, s.value), 2);
    },
    goods: (g, w, h, s) => {
        const c = tintColor(s.tint === 'none' ? 'item0' : s.tint);
        oval(g, c, w * 0.5, h * 0.5, w * 0.36, h * 0.36);
        seg(g, col(90, 70, 50), 3, w * 0.5, h * 0.86, w * 0.5, h * 0.98);
    },
    coin_stack: (g, w, h) => {
        for (let i = 0; i < 3; i++) oval(g, col(240, 190, 80), w * 0.5, h * (0.3 + i * 0.2), w * 0.42, h * 0.1);
    },
    stall_table: (g, w, h) => {
        rect(g, col(160, 110, 70), 0, h * 0.55, w, h * 0.45, 3);
        for (let i = 0; i < 8; i++) rect(g, i % 2 === 0 ? col(200, 60, 50) : col(245, 240, 225), i * w / 8, h * 0.1, w / 8, h * 0.45);
    },
    street_wall: (g, w, h) => {
        rect(g, col(120, 90, 70), 0, 0, w, h);
        poly(g, col(80, 60, 50), [[0, h], [w * 0.5, h * 0.8], [w, h]]);
        rect(g, col(200, 160, 90), w * 0.1, h * 0.55, w * 0.25, h * 0.12, 3);
        rect(g, col(200, 160, 90), w * 0.6, h * 0.55, w * 0.3, h * 0.12, 3);
    },
    customer: (g, w, h, s) => {
        const c = tintColor(s.tint === 'none' ? 'item2' : s.tint);
        disc(g, col(240, 210, 180), w * 0.5, h * 0.78, w * 0.2);
        poly(g, c, [[w * 0.2, 0], [w * 0.8, 0], [w * 0.9, h * 0.6], [w * 0.1, h * 0.6]]);
    },
    shout_bubble: (g, w, h, s) => {
        rect(g, col(255, 250, 230, Math.floor(120 + 135 * s.value)), 0, h * 0.2, w, h * 0.6, h * 0.25);
        poly(g, col(255, 250, 230), [[w * 0.2, h * 0.8], [w * 0.35, h * 0.8], [w * 0.2, h]]);
        for (let i = 0; i < 3; i++) disc(g, col(120, 80, 50), w * (0.25 + i * 0.25), h * 0.5, Math.min(w, h) * 0.07);
    },
    relic: (g, w, h, s) => {
        const c = s.tint === 'none' ? col(120, 170, 160) : tintColor(s.tint);
        oval(g, c, w * 0.5, h * 0.6, w * 0.38, h * 0.32);
        rect(g, c, w * 0.38, h * 0.1, w * 0.24, h * 0.22, 3);
        rect(g, col(90, 70, 50), w * 0.3, 0, w * 0.4, h * 0.1, 2);
    },
    magnifier: (g, w, h) => {
        g.strokeColor = col(200, 205, 215); g.lineWidth = Math.max(4, w * 0.1);
        g.circle(w * 0.4, h * 0.6, Math.min(w, h) * 0.3); g.stroke();
        seg(g, col(120, 80, 50), Math.max(5, w * 0.12), w * 0.6, h * 0.4, w * 0.95, h * 0.05);
    },
    seal_mark: (g, w, h, s) => {
        const c = col(200, 40, 40, Math.floor(60 + 195 * s.value));
        seg(g, c, 5, w * 0.2, h * 0.2, w * 0.8, h * 0.8);
        seg(g, c, 5, w * 0.8, h * 0.2, w * 0.2, h * 0.8);
    },
};
