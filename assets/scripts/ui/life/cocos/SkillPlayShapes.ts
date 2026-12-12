// @spec-source → 生活技能專屬玩法企劃表；PROG-2-12013
/**
 * SkillPlayShapes — 生活技能專屬玩法的向量圖形庫（Graphics 繪製）
 *
 * 缺正式圖時用這裡畫出「看得出是什麼」的形狀（茶壺、鐵砧、浮標、箭靶…），不用純色方塊。
 * 每個圖形畫在 (0,0)～(w,h) 的矩形內；value（0～1）與 tint 由玩法每幀回報。
 */
import { Color, Graphics } from 'cc';
import type { PartTint, VectorShapeId } from '../../../core/life/skillplay/SkillPlayTypes';
import { TINT_RGB } from '../../../core/life/skillplay/SkillPlayRegistry';

export interface ShapeStyle {
    readonly value: number;
    readonly value2: number;
    readonly tint: PartTint;
}

function col(r: number, g: number, b: number, a = 255): Color { return new Color(r, g, b, a); }
function tintColor(t: PartTint, a = 255): Color { const c = TINT_RGB[t]; return col(c[0], c[1], c[2], a); }

type G = Graphics;
function fillRect(g: G, c: Color, x: number, y: number, w: number, h: number, r = 0): void {
    g.fillColor = c;
    if (r > 0) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    g.fill();
}
function fillCircle(g: G, c: Color, x: number, y: number, r: number): void { g.fillColor = c; g.circle(x, y, r); g.fill(); }
function fillEllipse(g: G, c: Color, x: number, y: number, rx: number, ry: number): void { g.fillColor = c; g.ellipse(x, y, rx, ry); g.fill(); }
function fillPoly(g: G, c: Color, pts: number[][]): void {
    g.fillColor = c;
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.close();
    g.fill();
}
function line(g: G, c: Color, wd: number, x1: number, y1: number, x2: number, y2: number): void {
    g.strokeColor = c; g.lineWidth = wd; g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}
/** 直式量條：外框＋依 value 由下往上填色 */
function vGauge(g: G, w: number, h: number, v: number, fill: Color): void {
    fillRect(g, col(30, 34, 46), 0, 0, w, h, w * 0.3);
    fillRect(g, fill, w * 0.15, w * 0.15, w * 0.7, Math.max(0, (h - w * 0.3) * Math.min(1, Math.max(0, v))), w * 0.2);
}
function cellWood(g: G, w: number, h: number, base: Color): void {
    fillRect(g, base, 0, 0, w, h);
    for (let i = 1; i < 6; i++) line(g, col(base.r - 25, base.g - 25, base.b - 20, 120), 1, 0, h * i / 6, w, h * i / 6 + 3);
}

const DRAW: Record<VectorShapeId, (g: G, w: number, h: number, s: ShapeStyle) => void> = {
    tea_table: (g, w, h) => {
        fillRect(g, col(58, 44, 36), 0, 0, w, h);
        fillRect(g, col(150, 105, 70), 0, 0, w, h * 0.34);
        line(g, col(110, 75, 50), 3, 0, h * 0.34, w, h * 0.34);
    },
    teapot: (g, w, h, s) => {
        fillEllipse(g, s.tint === 'hot' ? col(200, 120, 90) : col(170, 110, 80), w * 0.45, h * 0.42, w * 0.34, h * 0.32);
        fillRect(g, col(140, 90, 65), w * 0.3, h * 0.66, w * 0.3, h * 0.1, 4);
        fillCircle(g, col(120, 75, 55), w * 0.45, h * 0.84, h * 0.07);
        fillPoly(g, col(170, 110, 80), [[w * 0.74, h * 0.42], [w * 0.98, h * 0.7], [w * 0.92, h * 0.74], [w * 0.7, h * 0.3]]);
        g.strokeColor = col(120, 75, 55); g.lineWidth = 6; g.arc(w * 0.1, h * 0.42, h * 0.2, -1.2, 1.2, true); g.stroke();
    },
    tea_leaf: (g, w, h, s) => {
        const c = tintColor(s.tint === 'none' ? 'green' : s.tint);
        fillEllipse(g, c, w * 0.5, h * 0.5, w * 0.42, h * 0.22);
        fillEllipse(g, c, w * 0.32, h * 0.62, w * 0.22, h * 0.14);
        line(g, col(40, 60, 30), 2, w * 0.12, h * 0.5, w * 0.88, h * 0.5);
    },
    thermo: (g, w, h, s) => {
        fillRect(g, col(236, 226, 200), 0, 0, w, h, w * 0.3);
        for (let i = 0; i <= 10; i++) line(g, col(90, 70, 50), i % 5 === 0 ? 3 : 1, w * 0.1, h * (0.04 + 0.92 * i / 10), w * (i % 5 === 0 ? 0.5 : 0.35), h * (0.04 + 0.92 * i / 10));
        const y = h * (0.04 + 0.92 * s.value);
        fillPoly(g, col(210, 50, 40), [[w * 0.55, y], [w * 1.0, y + h * 0.03], [w * 1.0, y - h * 0.03]]);
        line(g, col(210, 50, 40), 3, w * 0.1, y, w * 0.6, y);
    },
    thermo_band: (g, w, h, s) => {
        const y1 = h * (0.04 + 0.92 * s.value);
        fillRect(g, col(110, 200, 120, 170), w * 0.05, y1, w * 0.9, Math.max(4, h * 0.92 * (s.value2 - s.value)), 3);
    },
    tea_cup: (g, w, h, s) => {
        const body = s.tint === 'good' ? col(150, 220, 150) : s.tint === 'ok' ? col(240, 210, 120) : s.tint === 'bad' ? col(220, 110, 90) : col(235, 235, 230);
        fillPoly(g, body, [[w * 0.1, h * 0.9], [w * 0.9, h * 0.9], [w * 0.7, h * 0.15], [w * 0.3, h * 0.15]]);
        fillRect(g, col(120, 90, 60), w * 0.25, 0, w * 0.5, h * 0.1, 3);
    },
    steam: (g, w, h, s) => {
        const a = Math.floor(80 + 120 * s.value);
        for (let i = 0; i < 3; i++) { g.strokeColor = col(240, 240, 240, a); g.lineWidth = 4; g.moveTo(w * (0.2 + i * 0.3), 0); g.bezierCurveTo(w * (0.0 + i * 0.3), h * 0.35, w * (0.4 + i * 0.3), h * 0.65, w * (0.2 + i * 0.3), h); g.stroke(); }
    },
    smithy_wall: (g, w, h) => {
        fillRect(g, col(48, 40, 38), 0, 0, w, h);
        for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) fillRect(g, col(66 + (x + y) % 3 * 6, 54, 48), x * w / 8 + (y % 2) * 6, y * h / 6 + 14, w / 8 - 4, h / 6 - 4, 2);
        fillRect(g, col(70, 60, 55), 0, 0, w, h * 0.22);
    },
    anvil: (g, w, h) => {
        fillPoly(g, col(88, 92, 104), [[0, h * 0.7], [w, h * 0.7], [w * 0.88, h], [w * 0.18, h], [w * 0.08, h * 0.88]]);
        fillRect(g, col(70, 74, 86), w * 0.25, 0, w * 0.5, h * 0.4, 3);
        line(g, col(170, 175, 190), 3, w * 0.12, h * 0.96, w * 0.86, h * 0.96);
    },
    iron_bar: (g, w, h, s) => {
        const c = s.tint === 'hot' ? col(255, 190, 80) : s.tint === 'ok' ? col(240, 110, 50) : col(130, 130, 140);
        fillRect(g, c, 0, 0, w, h, h * 0.3);
        fillRect(g, col(255, 255, 255, Math.floor(70 * s.value)), w * 0.05, h * 0.55, w * 0.9, h * 0.25, 2);
    },
    hammer: (g, w, h) => {
        line(g, col(130, 90, 55), Math.max(6, w * 0.08), w * 0.9, h * 0.9, w * 0.32, h * 0.2);
        fillRect(g, col(100, 104, 118), 0, h * 0.05, w * 0.62, h * 0.3, 4);
    },
    furnace: (g, w, h, s) => {
        fillRect(g, col(120, 90, 80), 0, 0, w, h, 8);
        fillRect(g, col(30, 20, 20), w * 0.18, h * 0.12, w * 0.64, h * 0.5, 8);
        fillPoly(g, col(255, Math.floor(110 + 90 * s.value), 40), [[w * 0.25, h * 0.14], [w * 0.5, h * (0.3 + 0.3 * s.value)], [w * 0.75, h * 0.14]]);
    },
    spark: (g, w, h, s) => {
        for (let i = 0; i < 7; i++) {
            const a = i / 7 * 6.28 + 0.4;
            line(g, col(255, 220, 110, Math.floor(255 * s.value)), 3, w / 2, h / 2, w / 2 + Math.cos(a) * w * 0.45, h / 2 + Math.sin(a) * h * 0.45);
        }
    },
    heat_gauge: (g, w, h, s) => {
        vGauge(g, w, h, s.value, s.value > 0.78 ? col(255, 210, 90) : s.value >= 0.45 ? col(240, 100, 50) : col(120, 120, 140));
        fillRect(g, col(255, 255, 255, 90), 0, h * 0.45, w, h * 0.33);
    },
    pond: (g, w, h) => {
        fillRect(g, col(48, 110, 140), 0, 0, w, h);
        for (let i = 0; i < 5; i++) line(g, col(150, 205, 225, 120), 2, w * 0.05, h * (0.15 + 0.18 * i), w * 0.35, h * (0.15 + 0.18 * i));
        fillRect(g, col(70, 120, 70), 0, h * 0.94, w, h * 0.06);
    },
    lane: (g, w, h) => { fillRect(g, col(30, 80, 110, 160), 0, 0, w, h, w * 0.3); },
    bobber: (g, w, h) => {
        line(g, col(230, 230, 230), 1, w / 2, h * 0.5, w / 2, h);
        fillCircle(g, col(235, 235, 235), w / 2, h * 0.3, w * 0.34);
        fillRect(g, col(220, 60, 50), w * 0.16, h * 0.3, w * 0.68, h * 0.2);
        fillCircle(g, col(220, 60, 50), w / 2, h * 0.42, w * 0.3);
    },
    fish_shadow: (g, w, h) => {
        fillEllipse(g, col(20, 50, 70, 220), w * 0.45, h * 0.5, w * 0.38, h * 0.3);
        fillPoly(g, col(20, 50, 70, 220), [[w * 0.8, h * 0.5], [w, h * 0.9], [w, h * 0.1]]);
    },
    ripple: (g, w, h, s) => {
        for (let i = 0; i < 3; i++) { g.strokeColor = col(230, 245, 250, Math.floor(200 - i * 50)); g.lineWidth = 2; g.ellipse(w / 2, h / 2, w * (0.18 + 0.16 * i + 0.1 * s.value), h * (0.12 + 0.1 * i + 0.06 * s.value)); g.stroke(); }
    },
    catch_gauge: (g, w, h, s) => { vGauge(g, w, h, s.value, s.tint === 'good' ? col(110, 210, 130) : col(230, 130, 90)); },
    range_field: (g, w, h) => {
        fillRect(g, col(150, 200, 230), 0, h * 0.4, w, h * 0.6);
        fillRect(g, col(90, 150, 80), 0, 0, w, h * 0.4);
    },
    archery_target: (g, w, h) => {
        const cx = w / 2; const cy = h / 2;
        const cols = [col(240, 240, 235), col(30, 30, 36), col(60, 140, 200), col(220, 60, 50), col(250, 210, 70)];
        for (let i = 0; i < 5; i++) fillEllipse(g, cols[i], cx, cy, w * 0.5 * (1 - i * 0.18), h * 0.5 * (1 - i * 0.18));
    },
    crosshair: (g, w, h) => {
        g.strokeColor = col(255, 60, 60); g.lineWidth = 3; g.ellipse(w / 2, h / 2, w * 0.4, h * 0.3); g.stroke();
        line(g, col(255, 60, 60), 3, 0, h / 2, w, h / 2);
        line(g, col(255, 60, 60), 3, w / 2, 0, w / 2, h);
    },
    wind_flag: (g, w, h, s) => {
        line(g, col(90, 70, 50), 4, w * 0.15, 0, w * 0.15, h);
        const lean = (s.value - 0.5) * 2;
        const tip = w * (0.55 + 0.4 * lean);
        fillPoly(g, s.tint === 'bad' ? col(220, 80, 70) : col(110, 190, 120), [[w * 0.15, h], [tip, h * 0.82], [w * 0.15, h * 0.62]]);
    },
    arrow_mark: (g, w, h, s) => {
        line(g, col(120, 80, 50), 3, w / 2, h / 2, w * 0.1, h);
        fillPoly(g, s.tint === 'good' ? col(250, 220, 90) : col(220, 220, 220), [[w * 0.1, h], [w * 0.0, h * 0.8], [w * 0.2, h * 0.8]]);
        fillCircle(g, col(60, 60, 60), w / 2, h / 2, Math.max(2, w * 0.1));
    },
    breath_gauge: (g, w, h, s) => { vGauge(g, w, h, s.value, col(120, 190, 230)); },
    chess_board: (g, w, h) => {
        cellWood(g, w, h, col(190, 150, 90));
    },
    chess_stone: (g, w, h, s) => {
        const white = s.tint === 'white';
        fillCircle(g, white ? col(240, 240, 235) : col(28, 28, 34), w / 2, h / 2, Math.min(w, h) * 0.42);
        fillCircle(g, white ? col(255, 255, 255) : col(90, 90, 100), w * 0.4, h * 0.6, Math.min(w, h) * 0.12);
    },
    chess_cell: (g, w, h) => {
        g.strokeColor = col(90, 60, 30); g.lineWidth = 2;
        g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    },
    move_glow: (g, w, h) => { g.strokeColor = col(255, 90, 60); g.lineWidth = 4; g.circle(w / 2, h / 2, Math.min(w, h) * 0.46); g.stroke(); },
    kitchen_wall: (g, w, h) => {
        fillRect(g, col(70, 50, 44), 0, 0, w, h);
        for (let x = 0; x < 10; x++) for (let y = 0; y < 6; y++) fillRect(g, col(200, 190, 170, 120), x * w / 10 + 2, h * 0.5 + y * h / 12, w / 10 - 4, h / 12 - 4, 2);
        fillRect(g, col(90, 60, 45), 0, 0, w, h * 0.3);
    },
    wok: (g, w, h, s) => {
        fillPoly(g, col(40, 40, 46), [[0, h * 0.8], [w, h * 0.8], [w * 0.82, h * 0.1], [w * 0.18, h * 0.1]]);
        fillEllipse(g, col(60, 60, 68), w / 2, h * 0.8, w * 0.5, h * 0.12);
        fillEllipse(g, col(230, 150, 70), w / 2, h * 0.8, w * (0.1 + 0.3 * s.value), h * 0.07);
        line(g, col(110, 80, 55), 8, w, h * 0.6, w * 1.2, h * 0.4);
    },
    flame: (g, w, h, s) => {
        for (let i = 0; i < 5; i++) {
            const x = w * (0.1 + 0.2 * i);
            fillPoly(g, s.tint === 'hot' ? col(255, 90, 40) : col(250, 180, 60), [[x - w * 0.09, 0], [x + w * 0.09, 0], [x, h * (0.3 + 0.7 * s.value)]]);
        }
    },
    ingredient: (g, w, h, s) => {
        const c = tintColor(s.tint === 'none' ? 'item0' : s.tint);
        fillCircle(g, c, w / 2, h * 0.45, Math.min(w, h) * 0.36);
        fillRect(g, col(70, 140, 60), w * 0.42, h * 0.72, w * 0.16, h * 0.2, 3);
        fillCircle(g, col(255, 255, 255, 110), w * 0.4, h * 0.55, Math.min(w, h) * 0.1);
    },
    recipe_ticket: (g, w, h) => {
        fillRect(g, col(236, 214, 160), 0, 0, w, h, 6);
        line(g, col(150, 100, 60), 3, w * 0.04, h * 0.86, w * 0.96, h * 0.86);
        fillCircle(g, col(190, 60, 50), w * 0.92, h * 0.9, 5);
    },
    burn_gauge: (g, w, h, s) => { vGauge(g, w, h, s.value, s.tint === 'bad' ? col(70, 40, 36) : col(240, 150, 70)); },
    fan: (g, w, h) => {
        fillPoly(g, col(245, 235, 200), [[w * 0.5, h * 0.1], [w * 0.95, h * 0.85], [w * 0.05, h * 0.85]]);
        line(g, col(150, 100, 60), 4, w * 0.5, h * 0.1, w * 0.5, h * 0.0);
        for (let i = 1; i < 4; i++) line(g, col(200, 170, 120), 2, w * 0.5, h * 0.1, w * (0.1 + 0.27 * i), h * 0.85);
    },
<<<<<<< HEAD
    steamer: (g, w, h) => {
        fillRect(g, col(170, 120, 80), w * 0.04, h * 0.02, w * 0.92, h * 0.96, w * 0.08);
        for (let i = 1; i < 3; i++) line(g, col(120, 80, 50), 3, w * 0.06, h * (0.02 + 0.32 * i), w * 0.94, h * (0.02 + 0.32 * i));
        fillEllipse(g, col(235, 225, 200), w * 0.5, h * 0.9, w * 0.4, h * 0.05);
    },
    dough: (g, w, h, s) => {
        const c = col(246, 232, 200);
        fillEllipse(g, c, w * 0.5, h * 0.42, w * (0.3 + 0.12 * s.value), h * (0.3 + 0.08 * (1 - s.value)));
        fillEllipse(g, col(220, 200, 160, 140), w * 0.46, h * 0.36, w * 0.12, h * 0.07);
    },
    hand: (g, w, h) => {
        fillEllipse(g, col(240, 200, 170), w * 0.5, h * 0.62, w * 0.3, h * 0.24);
        for (let i = 0; i < 4; i++) fillRect(g, col(240, 200, 170), w * (0.18 + i * 0.16), h * 0.1, w * 0.12, h * 0.48, w * 0.06);
    },
    mold: (g, w, h, s) => {
        fillRect(g, col(120, 90, 60), 0, 0, w, h, 4);
        fillRect(g, col(80, 60, 40), w * 0.06, h * 0.06, w * 0.88, h * 0.88, 4);
        line(g, col(255, 230, 170, Math.floor(140 + 100 * s.value)), 3, w * 0.12, h * 0.2, w * 0.88, h * 0.2);
    },
    press_plate: (g, w, h) => {
        fillRect(g, col(150, 110, 70), w * 0.1, h * 0.4, w * 0.8, h * 0.22, 6);
        fillRect(g, col(110, 80, 50), w * 0.44, 0, w * 0.12, h * 0.4);
        fillRect(g, col(90, 60, 40), w * 0.2, h * 0.02, w * 0.6, h * 0.12, 4);
    },
    drop: (g, w, h) => {
        fillPoly(g, col(140, 200, 240), [[w * 0.5, 0], [w * 0.92, h * 0.6], [w * 0.5, h], [w * 0.08, h * 0.6]]);
        fillCircle(g, col(255, 255, 255, 150), w * 0.38, h * 0.55, w * 0.1);
    },
    jar: (g, w, h) => {
        fillRect(g, col(110, 140, 110), w * 0.1, h * 0.25, w * 0.8, h * 0.7, w * 0.2);
        fillRect(g, col(70, 90, 70), w * 0.14, 0, w * 0.72, h * 0.22, 4);
        line(g, col(200, 230, 190, 120), 3, w * 0.22, h * 0.4, w * 0.22, h * 0.8);
    },
    bubble: (g, w, h) => {
        fillCircle(g, col(230, 245, 255, 170), w * 0.35, h * 0.35, w * 0.2);
        fillCircle(g, col(230, 245, 255, 170), w * 0.7, h * 0.65, w * 0.14);
        fillCircle(g, col(230, 245, 255, 120), w * 0.6, h * 0.25, w * 0.09);
    },
    salt_spoon: (g, w, h) => {
        fillEllipse(g, col(190, 190, 200), w * 0.5, h * 0.32, w * 0.32, h * 0.22);
        fillRect(g, col(120, 90, 60), w * 0.46, h * 0.5, w * 0.08, h * 0.48, 3);
        fillCircle(g, col(255, 255, 255), w * 0.5, h * 0.3, w * 0.12);
    },
    noodle: (g, w, h) => {
        for (let i = 0; i < 4; i++) {
            const y = h * (0.2 + i * 0.2);
            line(g, col(245, 215, 120), 5, w * 0.08, y, w * 0.92, y + (i % 2 ? h * 0.06 : -h * 0.06));
        }
    },
    beat_bar: (g, w, h, s) => {
        fillRect(g, col(40, 44, 58), 0, h * 0.4, w, h * 0.2, h * 0.1);
        fillCircle(g, col(255, 200, 80), w * Math.min(0.96, Math.max(0.04, s.value)), h * 0.5, h * 0.3);
    },
    flour: (g, w, h) => {
        for (let i = 0; i < 6; i++) fillCircle(g, col(250, 248, 240, 150 + i * 15), w * (0.15 + 0.13 * i), h * (0.3 + 0.2 * (i % 3)), Math.min(w, h) * 0.08);
    },
    spatula: (g, w, h) => {
        fillRect(g, col(120, 90, 60), w * 0.44, h * 0.45, w * 0.12, h * 0.55, 4);
        fillRect(g, col(170, 170, 178), w * 0.1, 0, w * 0.8, h * 0.5, w * 0.12);
    },
    medicine_pot: (g, w, h) => {
        fillRect(g, col(80, 60, 50), w * 0.08, h * 0.3, w * 0.84, h * 0.66, w * 0.3);
        fillEllipse(g, col(60, 44, 36), w * 0.5, h * 0.32, w * 0.42, h * 0.12);
        fillRect(g, col(150, 90, 60), w * 0.42, 0, w * 0.16, h * 0.22, 4);
=======
    horse: (g, w, h) => {
        fillEllipse(g, col(110, 70, 45), w * 0.45, h * 0.5, w * 0.36, h * 0.22);
        fillPoly(g, col(110, 70, 45), [[w * 0.7, h * 0.45], [w * 0.8, h * 0.05], [w * 0.9, h * 0.1], [w * 0.86, h * 0.5]]);
        fillEllipse(g, col(110, 70, 45), w * 0.9, h * 0.22, w * 0.08, h * 0.08);
        fillPoly(g, col(40, 25, 18), [[w * 0.72, h * 0.45], [w * 0.66, h * 0.05], [w * 0.74, h * 0.1]]);
        fillPoly(g, col(40, 25, 18), [[w * 0.1, h * 0.5], [w * 0.02, h * 0.85], [w * 0.14, h * 0.6]]);
        for (const x of [0.24, 0.34, 0.6, 0.7]) line(g, col(80, 50, 32), 4, w * x, h * 0.66, w * x, h * 0.95);
    },
    brush: (g, w, h) => {
        fillRect(g, col(150, 100, 60), 0, h * 0.55, w * 0.45, h * 0.3, 4);
        fillRect(g, col(230, 220, 200), w * 0.42, h * 0.2, w * 0.58, h * 0.6, 6);
        for (let i = 1; i < 5; i++) line(g, col(180, 160, 130), 2, w * (0.42 + 0.11 * i), h * 0.25, w * (0.42 + 0.11 * i), h * 0.75);
    },
    sweat: (g, w, h) => {
        fillCircle(g, col(150, 210, 240, 220), w * 0.5, h * 0.35, Math.min(w, h) * 0.22);
        fillPoly(g, col(150, 210, 240, 220), [[w * 0.5, 0], [w * 0.3, h * 0.36], [w * 0.7, h * 0.36]]);
    },
    hand: (g, w, h) => {
        fillRect(g, col(240, 200, 170), w * 0.2, h * 0.3, w * 0.6, h * 0.55, w * 0.2);
        for (let i = 0; i < 4; i++) fillRect(g, col(240, 200, 170), w * (0.22 + 0.16 * i), h * 0.05, w * 0.12, h * 0.4, w * 0.06);
    },
    seedling: (g, w, h) => {
        line(g, col(90, 150, 70), 3, w * 0.5, 0, w * 0.5, h * 0.8);
        fillPoly(g, col(110, 190, 90), [[w * 0.5, h * 0.5], [w * 0.1, h * 0.35], [w * 0.5, h * 0.25]]);
        fillPoly(g, col(120, 200, 100), [[w * 0.5, h * 0.65], [w * 0.9, h * 0.5], [w * 0.5, h * 0.4]]);
    },
    paddy_cell: (g, w, h) => {
        fillRect(g, col(90, 140, 150), 0, 0, w, h, 4);
        for (let i = 1; i < 4; i++) line(g, col(70, 100, 80), 2, w * 0.1, h * i / 4, w * 0.9, h * i / 4);
    },
    mud_splash: (g, w, h) => {
        for (const [x, y, r] of [[0.5, 0.5, 0.2], [0.25, 0.7, 0.12], [0.75, 0.3, 0.14], [0.3, 0.25, 0.08]]) fillCircle(g, col(120, 85, 55, 200), w * x, h * y, Math.min(w, h) * r);
    },
    prey: (g, w, h) => {
        fillEllipse(g, col(150, 110, 70), w * 0.45, h * 0.45, w * 0.32, h * 0.25);
        fillCircle(g, col(150, 110, 70), w * 0.8, h * 0.6, h * 0.14);
        fillPoly(g, col(120, 85, 55), [[w * 0.76, h * 0.72], [w * 0.7, h * 0.95], [w * 0.84, h * 0.75]]);
        fillPoly(g, col(120, 85, 55), [[w * 0.1, h * 0.4], [w * 0.0, h * 0.25], [w * 0.2, h * 0.4]]);
    },
    grass_tuft: (g, w, h) => {
        for (let i = 0; i < 5; i++) fillPoly(g, col(70 + i * 8, 140 + i * 6, 70), [[w * (0.1 + 0.18 * i), h], [w * (0.2 + 0.18 * i), h * 0.1], [w * (0.28 + 0.18 * i), h]]);
    },
    footprint: (g, w, h) => {
        fillEllipse(g, col(60, 45, 30, 200), w * 0.35, h * 0.35, w * 0.16, h * 0.28);
        fillEllipse(g, col(60, 45, 30, 200), w * 0.65, h * 0.7, w * 0.16, h * 0.28);
    },
    bow: (g, w, h) => {
        g.strokeColor = col(120, 80, 50); g.lineWidth = 5; g.arc(w * 0.3, h * 0.5, h * 0.45, -1.2, 1.2, true); g.stroke();
        line(g, col(230, 230, 220), 2, w * 0.3 + Math.cos(1.2) * h * 0.45, h * 0.5 + Math.sin(1.2) * h * 0.45, w * 0.3 + Math.cos(-1.2) * h * 0.45, h * 0.5 + Math.sin(-1.2) * h * 0.45);
    },
    leaf: (g, w, h) => {
        fillEllipse(g, col(120, 180, 90, 230), w * 0.5, h * 0.5, w * 0.45, h * 0.25);
        line(g, col(70, 120, 60), 2, w * 0.05, h * 0.5, w * 0.95, h * 0.5);
    },
    log: (g, w, h) => {
        fillRect(g, col(150, 100, 60), 0, h * 0.15, w, h * 0.7, 6);
        fillEllipse(g, col(210, 170, 110), w * 0.85, h * 0.5, w * 0.12, h * 0.4);
        g.strokeColor = col(120, 80, 45); g.lineWidth = 2; g.ellipse(w * 0.85, h * 0.5, w * 0.07, h * 0.25); g.stroke();
    },
    axe: (g, w, h) => {
        line(g, col(120, 80, 50), 6, w * 0.5, h, w * 0.5, h * 0.25);
        fillPoly(g, col(180, 185, 195), [[w * 0.5, h * 0.05], [w * 0.95, h * 0.2], [w * 0.95, h * 0.45], [w * 0.5, h * 0.3]]);
    },
    chip: (g, w, h) => {
        fillPoly(g, col(230, 190, 120), [[w * 0.1, h * 0.2], [w * 0.4, h * 0.1], [w * 0.3, h * 0.45]]);
        fillPoly(g, col(230, 190, 120), [[w * 0.6, h * 0.6], [w * 0.9, h * 0.5], [w * 0.7, h * 0.9]]);
    },
    smoker: (g, w, h, s) => {
        fillRect(g, col(120, 120, 128), 0, h * 0.1, w * 0.7, h * 0.6, 8);
        fillRect(g, col(90, 90, 96), w * 0.7, h * 0.4, w * 0.3, h * 0.12);
        fillCircle(g, col(200, 200, 205, s.tint === 'gray' ? 200 : 60), w * 0.9, h * 0.7, Math.min(w, h) * 0.2);
    },
    hive: (g, w, h) => {
        fillRect(g, col(170, 120, 70), 0, 0, w, h, 6);
        for (let i = 1; i < 5; i++) line(g, col(120, 80, 45), 3, 0, h * i / 5, w, h * i / 5);
        fillRect(g, col(90, 60, 35), w * 0.1, h * 0.05, w * 0.8, h * 0.08);
    },
    honey_drip: (g, w, h, s) => {
        const c = s.tint === 'bad' ? col(200, 80, 60) : col(240, 180, 60);
        fillCircle(g, c, w * 0.3, h * 0.35, w * 0.14);
        fillPoly(g, c, [[w * 0.16, h * 0.35], [w * 0.44, h * 0.35], [w * 0.3, h * 0.98]]);
        fillCircle(g, c, w * 0.72, h * 0.3, w * 0.1);
    },
    honeycomb: (g, w, h, s) => {
        const c = s.tint === 'bad' ? col(150, 110, 70) : col(240, 190, 70);
        for (let r = 0; r < 2; r++) for (let q = 0; q < 3; q++) {
            const cx = w * (0.2 + 0.3 * q + (r ? 0.15 : 0)); const cy = h * (0.3 + 0.4 * r);
            fillPoly(g, c, [[cx - w * 0.12, cy], [cx - w * 0.06, cy + h * 0.18], [cx + w * 0.06, cy + h * 0.18], [cx + w * 0.12, cy], [cx + w * 0.06, cy - h * 0.18], [cx - w * 0.06, cy - h * 0.18]]);
        }
    },
    basket: (g, w, h) => {
        fillPoly(g, col(180, 140, 80), [[0, 0], [w, 0], [w * 0.85, h], [w * 0.15, h]]);
        for (let i = 1; i < 4; i++) line(g, col(120, 90, 50), 2, w * (i / 4), 0, w * (0.15 + 0.7 * i / 4), h);
    },
    star_point: (g, w, h, s) => {
        const c = s.tint === 'none' ? col(200, 200, 220) : tintColor(s.tint);
        const pts: number[][] = [];
        for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? 0.5 : 0.22;
            const a = -Math.PI / 2 + i * Math.PI / 5;
            pts.push([w / 2 + Math.cos(a) * w * r, h / 2 + Math.sin(a) * h * r]);
        }
        fillPoly(g, c, pts);
    },
    constellation_line: (g, w, h, s) => {
        for (let i = 0; i < 10; i++) {
            const x = w * (i / 10);
            if (x > w * s.value) break;
            fillCircle(g, col(255, 230, 150, 230), x + w * 0.04, h / 2, Math.max(2, h * 0.25));
        }
    },
    cloud: (g, w, h) => {
        fillCircle(g, col(240, 240, 250, 150), w * 0.3, h * 0.55, h * 0.3);
        fillCircle(g, col(240, 240, 250, 150), w * 0.55, h * 0.45, h * 0.36);
        fillCircle(g, col(240, 240, 250, 150), w * 0.8, h * 0.6, h * 0.28);
    },
    star_chart: (g, w, h) => {
        fillEllipse(g, col(150, 110, 60), w / 2, h / 2, w * 0.5, h * 0.5);
        g.strokeColor = col(230, 190, 110); g.lineWidth = 3; g.ellipse(w / 2, h / 2, w * 0.4, h * 0.4); g.stroke();
        line(g, col(230, 190, 110), 2, w * 0.1, h / 2, w * 0.9, h / 2);
        line(g, col(230, 190, 110), 2, w / 2, h * 0.1, w / 2, h * 0.9);
    },
    boat: (g, w, h) => {
        fillPoly(g, col(140, 95, 55), [[w * 0.5, 0], [w * 0.9, h * 0.6], [w * 0.75, h], [w * 0.25, h], [w * 0.1, h * 0.6]]);
        line(g, col(90, 60, 35), 3, w * 0.5, h * 0.2, w * 0.5, h * 0.9);
    },
    dock: (g, w, h) => {
        fillRect(g, col(130, 90, 55), 0, 0, w, h, 2);
        for (let i = 1; i < 4; i++) line(g, col(90, 60, 35), 2, 0, h * i / 4, w, h * i / 4);
    },
    whirlpool: (g, w, h) => {
        g.strokeColor = col(60, 120, 170); g.lineWidth = 3;
        for (let i = 0; i < 3; i++) { g.ellipse(w / 2, h / 2, w * (0.15 + 0.12 * i), h * (0.2 + 0.2 * i)); g.stroke(); }
    },
    pole: (g, w, h, s) => {
        line(g, tintColor(s.tint === 'none' ? 'oolong' : s.tint), 6, w * 0.5, 0, w * 0.5, h);
    },
    splash: (g, w, h) => {
        g.strokeColor = col(220, 240, 255, 220); g.lineWidth = 3;
        for (let i = 0; i < 3; i++) { g.arc(w / 2, h, h * (0.3 + 0.2 * i), Math.PI * 1.1, Math.PI * 1.9, false); g.stroke(); }
        fillCircle(g, col(230, 245, 255), w * 0.2, h * 0.6, 3);
        fillCircle(g, col(230, 245, 255), w * 0.8, h * 0.6, 3);
>>>>>>> origin/feat/skillplay-group3
    },
    button: (g, w, h, s) => {
        fillRect(g, col(40, 40, 50), 0, 0, w, h, h * 0.3);
        fillRect(g, tintColor(s.tint === 'none' ? 'gold' : s.tint), w * 0.03, h * 0.08, w * 0.94, h * 0.84, h * 0.26);
        fillRect(g, col(255, 255, 255, 60), w * 0.06, h * 0.52, w * 0.88, h * 0.34, h * 0.16);
    },
    // ---- 第 1 組（火與手工）：織布、木匠、雕刻、染布、燒陶、編繩、琢玉、造紙 ----
    craft_wall: (g, w, h) => {
        fillRect(g, col(92, 70, 52), 0, 0, w, h);
        for (let i = 1; i < 5; i++) line(g, col(60, 44, 32, 200), 3, 0, h * i / 5, w, h * i / 5);
        for (let i = 0; i < 4; i++) line(g, col(120, 92, 66, 160), 2, w * (i + 0.5) / 4, 0, w * (i + 0.5) / 4, h);
    },
    loom: (g, w, h) => {
        fillRect(g, col(120, 84, 56), 0, 0, w, h, 6);
        for (let i = 1; i < 6; i++) line(g, col(235, 220, 190), 2, w * i / 6, h * 0.05, w * i / 6, h * 0.95);
        for (let i = 1; i < 5; i++) line(g, col(200, 150, 90), 2, w * 0.05, h * i / 5, w * 0.95, h * i / 5);
    },
    shuttle: (g, w, h, s) => {
        fillPoly(g, col(150, 100, 60), [[0, h * 0.5], [w * 0.2, h * 0.1], [w * 0.8, h * 0.1], [w, h * 0.5], [w * 0.8, h * 0.9], [w * 0.2, h * 0.9]]);
        line(g, tintColor(s.tint === 'none' ? 'item0' : s.tint), 3, w * 0.25, h * 0.5, w * 0.75, h * 0.5);
    },
    cloth_strip: (g, w, h, s) => {
        fillRect(g, col(70, 60, 110), 0, 0, w, h, 4);
        const n = Math.round(clamp01(s.value) * 8);
        for (let i = 0; i < n; i++) line(g, col(200, 170, 230), 2, 0, h * (i + 0.5) / 8, w, h * (i + 0.5) / 8);
    },
    pattern_card: (g, w, h, s) => {
        fillRect(g, col(245, 232, 200), 0, 0, w, h, 6);
        const hi = Math.round(clamp01(s.value) * 4);
        for (let i = 0; i < 5; i++) fillRect(g, i === hi ? col(230, 90, 70) : col(190, 170, 140), w * (0.06 + i * 0.19), h * 0.2, w * 0.15, h * 0.6, 3);
    },
    saw: (g, w, h) => {
        fillRect(g, col(150, 150, 160), 0, h * 0.3, w * 0.72, h * 0.3, 4);
        fillRect(g, col(120, 80, 50), w * 0.72, h * 0.1, w * 0.28, h * 0.8, 6);
        for (let i = 0; i < 6; i++) fillPoly(g, col(200, 200, 210), [[w * (0.05 + i * 0.11), h * 0.6], [w * (0.1 + i * 0.11), h * 0.9], [w * (0.15 + i * 0.11), h * 0.6]]);
    },
    ink_line: (g, w, h, s) => {
        const amp = h * 0.4 * Math.max(0.1, clamp01(s.value));
        g.strokeColor = col(40, 30, 30); g.lineWidth = 3;
        for (let i = 0; i <= 24; i++) {
            const x = w * i / 24;
            const y = h / 2 + amp * Math.sin(i / 24 * Math.PI * 4);
            if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
    },
    knot: (g, w, h) => {
        fillEllipse(g, col(90, 56, 34), w / 2, h / 2, w * 0.45, h * 0.4);
        fillEllipse(g, col(60, 36, 20), w / 2, h / 2, w * 0.2, h * 0.18);
    },
    wood_chip: (g, w, h) => {
        fillPoly(g, col(225, 190, 130), [[w * 0.1, h * 0.8], [w * 0.4, h * 0.2], [w * 0.6, h * 0.5]]);
        fillPoly(g, col(200, 160, 100), [[w * 0.55, h * 0.9], [w * 0.8, h * 0.4], [w * 0.95, h * 0.7]]);
    },
    carving_block: (g, w, h) => {
        fillRect(g, col(196, 150, 96), 0, 0, w, h, 8);
        for (let i = 0; i < 6; i++) line(g, col(160, 110, 66, 170), 2, w * 0.05, h * (0.15 + i * 0.14), w * 0.95, h * (0.18 + i * 0.14));
    },
    outline: (g, w, h, s) => {
        const n = 48;
        const p = clamp01(s.value);
        for (let i = 0; i < n; i++) {
            const a0 = i / n * Math.PI * 2;
            const a1 = (i + 1) / n * Math.PI * 2;
            g.strokeColor = i / n < p ? col(255, 210, 80) : col(250, 240, 220, 110);
            g.lineWidth = 4;
            g.moveTo(w / 2 + Math.cos(a0) * w * 0.46, h / 2 + Math.sin(a0) * h * 0.44);
            g.lineTo(w / 2 + Math.cos(a1) * w * 0.46, h / 2 + Math.sin(a1) * h * 0.44);
            g.stroke();
        }
    },
    chisel: (g, w, h) => {
        fillRect(g, col(160, 160, 170), w * 0.35, 0, w * 0.3, h * 0.6, 3);
        fillRect(g, col(120, 80, 50), w * 0.3, h * 0.6, w * 0.4, h * 0.4, 6);
    },
    dye_vat: (g, w, h, s) => {
        fillRect(g, col(70, 66, 60), 0, 0, w, h, w * 0.2);
        fillEllipse(g, tintColor(s.tint === 'none' ? 'black_tea' : s.tint), w / 2, h * 0.82, w * 0.4, h * 0.1);
    },
    bamboo_pole: (g, w, h) => {
        fillRect(g, col(170, 150, 80), w * 0.42, 0, w * 0.16, h, 4);
        for (let i = 1; i < 4; i++) line(g, col(110, 95, 45), 2, w * 0.42, h * i / 4, w * 0.58, h * i / 4);
        fillRect(g, col(140, 120, 60), w * 0.3, h * 0.2, w * 0.4, h * 0.05, 2);
    },
    sample_cloth: (g, w, h, s) => {
        fillRect(g, tintColor(s.tint === 'none' ? 'item2' : s.tint), 0, 0, w, h, 6);
        for (let i = 1; i < 4; i++) line(g, col(255, 255, 255, 60), 2, w * i / 4, 0, w * i / 4, h);
    },
    pottery_wheel: (g, w, h, s) => {
        fillEllipse(g, col(120, 100, 90), w / 2, h / 2, w * 0.46, h * 0.36);
        fillEllipse(g, col(160, 140, 120), w / 2, h / 2, w * 0.3, h * 0.24);
        const a = clamp01(s.value) * Math.PI * 2;
        line(g, col(70, 55, 45), 4, w / 2, h / 2, w / 2 + Math.cos(a) * w * 0.3, h / 2 + Math.sin(a) * h * 0.24);
    },
    clay_vase: (g, w, h, s) => {
        const top = h * Math.max(0.05, clamp01(s.value));
        fillPoly(g, col(180, 110, 70), [[w * 0.4, 0], [w * 0.1, h * 0.3], [w * 0.2, h * 0.5], [w * 0.4, top], [w * 0.6, top], [w * 0.8, h * 0.5], [w * 0.9, h * 0.3], [w * 0.6, 0]]);
    },
    mud_splash: (g, w, h) => {
        for (let i = 0; i < 7; i++) fillCircle(g, col(120, 84, 56, 220), w * (0.15 + (i * 37 % 70) / 100), h * (0.2 + (i * 53 % 60) / 100), Math.min(w, h) * (0.06 + (i % 3) * 0.03));
    },
    rope_strand: (g, w, h, s) => {
        for (let i = 0; i < 3; i++) {
            const y = h * (0.3 + i * 0.2);
            line(g, col(200 - i * 20, 170 - i * 20, 110 - i * 20), Math.max(3, h * 0.2), 0, y, w, y + (clamp01(s.value) - 0.5) * h * 0.2);
        }
    },
    rope_ring: (g, w, h, s) => {
        const r = Math.min(w, h) * 0.42;
        g.strokeColor = col(90, 60, 40, 120); g.lineWidth = Math.max(4, w * 0.08);
        g.circle(w / 2, h / 2, r); g.stroke();
        g.strokeColor = col(200, 150, 80); g.lineWidth = Math.max(4, w * 0.08);
        g.arc(w / 2, h / 2, r, Math.PI / 2, Math.PI / 2 + Math.PI * 2 * clamp01(s.value), false);
        g.stroke();
    },
    hemp_fiber: (g, w, h) => {
        for (let i = 0; i < 9; i++) {
            line(g, col(215, 190, 140, 220), 2, w * (0.1 + (i * 29 % 80) / 100), h * (0.1 + (i * 41 % 70) / 100), w * (0.2 + (i * 29 % 80) / 100), h * (0.4 + (i * 41 % 50) / 100));
        }
    },
    jade_block: (g, w, h) => {
        fillRect(g, col(150, 205, 170), 0, 0, w, h, Math.min(w, h) * 0.18);
        fillRect(g, col(200, 235, 215, 120), w * 0.1, h * 0.55, w * 0.8, h * 0.12, 10);
    },
    jade_speck: (g, w, h, s) => {
        if (s.tint && s.tint !== 'none') fillCircle(g, tintColor(s.tint), w / 2, h / 2, Math.min(w, h) * 0.3);
        g.strokeColor = col(40, 90, 60, 200); g.lineWidth = 3;
        g.circle(w / 2, h / 2, Math.min(w, h) * 0.34); g.stroke();
    },
    paper_screen: (g, w, h) => {
        fillRect(g, col(120, 90, 60), 0, 0, w, h, 4);
        for (let i = 1; i < 8; i++) line(g, col(200, 180, 150, 180), 2, w * i / 8, h * 0.08, w * i / 8, h * 0.92);
        for (let i = 1; i < 8; i++) line(g, col(200, 180, 150, 180), 2, w * 0.08, h * i / 8, w * 0.92, h * i / 8);
    },
    pulp_vat: (g, w, h, s) => {
        fillRect(g, col(80, 70, 60), 0, 0, w, h, 8);
        fillRect(g, col(200, 190, 170, 230), w * 0.06, h * 0.08, w * 0.88, h * (0.3 + 0.5 * clamp01(s.value)), 6);
    },
    water_drop: (g, w, h) => {
        fillEllipse(g, col(120, 180, 240, 220), w / 2, h * 0.4, w * 0.3, h * 0.36);
        fillPoly(g, col(120, 180, 240, 220), [[w / 2, h], [w * 0.2, h * 0.45], [w * 0.8, h * 0.45]]);
    },
    paper_sheet: (g, w, h, s) => {
        fillRect(g, col(245, 240, 225), 0, 0, w, h * Math.max(0.05, clamp01(s.value)), 4);
    },
};

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }

/** 把圖形畫進 Graphics（會先 clear） */
export function drawShape(g: Graphics, shape: VectorShapeId, w: number, h: number, style: ShapeStyle): void {
    g.clear();
    DRAW[shape](g, w, h, style);
}
