/**
 * LifeDistrictShapes — 積木圖還沒到時的素色幾何塊（與 tools_node/district-preview.js 同一套形狀）。
 * 座標：節點左下角為原點，畫在 d.w × d.h 的框內。
 */
import { Color, Graphics } from 'cc';
import type { DistrictDraw } from '../DistrictAssembly';
import { lifeColor } from './LifeLayerUi';

const ROOF = '#9a6a58';
const DOOR = '#8a7560';
const TRUNK = '#9a7a58';
const SHIRT = '#f2a0a0';
const SOIL = '#b08a62';
const TARGET = '#d9534f';
const WOOD = '#c49a6c';

export function drawDistrictShape(g: Graphics, d: DistrictDraw): void {
    const { w, h } = d;
    const fill = new Color().fromHEX(d.tint ?? d.color);
    if (d.kind === 'road') {
        g.lineWidth = d.thick ?? 0;
        g.lineCap = Graphics.LineCap.ROUND;
        g.strokeColor = fill;
        g.moveTo(0, 0);
        g.lineTo(w, h);
        g.stroke();
        return;
    }
    if (d.kind === 'ground') { g.fillColor = fill; g.rect(0, 0, w, h); g.fill(); return; }
    if (d.kind === 'shadow') {
        fill.a = 56;
        g.fillColor = fill;
        g.ellipse(w / 2, h / 2, w / 2, h / 2);
        g.fill();
        return;
    }
    g.lineWidth = 2;
    g.strokeColor = lifeColor('lifeWhite');
    const paint = (c: Color): void => { g.fillColor = c; g.fill(); g.stroke(); };
    /** x、y 為框內比例，y 從底邊往上 */
    const box = (x: number, y: number, bw: number, bh: number, c: Color): void => { g.rect(x * w, y * h, bw * w, bh * h); paint(c); };
    const poly = (pts: readonly (readonly [number, number])[], c: Color): void => {
        pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
        g.close();
        paint(c);
    };
    const hex = (s: string): Color => new Color().fromHEX(s);
    switch (d.shape) {
        case 'fence': box(0, 0.39, 1, 0.16, fill); [0.04, 0.27, 0.5, 0.73, 0.9].forEach((x) => box(x, 0, 0.07, 0.85, fill)); break;
        case 'laundry':
            box(0, 0, 0.05, 1, hex(TRUNK)); box(0.95, 0, 0.05, 1, hex(TRUNK)); box(0, 0.87, 1, 0.05, hex(TRUNK));
            box(0.12, 0.36, 0.22, 0.5, fill); box(0.42, 0.46, 0.18, 0.4, hex(SHIRT)); box(0.68, 0.31, 0.2, 0.55, lifeColor('lifeWhite'));
            break;
        case 'plot': box(0, 0, 1, 1, hex(SOIL)); [0.12, 0.42, 0.72].forEach((y) => box(0.05, y, 0.9, 0.16, fill)); break;
        case 'range':
            box(0, 0, 1, 1, fill);
            [0.25, 0.75].forEach((cx) => [[0.38, TARGET], [0.24, null], [0.1, TARGET]].forEach(([r, c]) => { g.circle(cx * w, h / 2, (r as number) * h); paint(c ? hex(c as string) : lifeColor('lifeWhite')); }));
            break;
        case 'arena':
            box(0, 0, 1, 0.45, fill);
            [0.02, 0.93].forEach((x) => box(x, 0.4, 0.05, 0.6, hex(TRUNK)));
            [0.62, 0.84].forEach((y) => box(0.02, y, 0.96, 0.06, hex(TARGET)));
            break;
        case 'drill':
            box(0, 0, 1, 1, fill);
            [0.2, 0.5, 0.8].forEach((x) => { box(x - 0.025, 0.1, 0.05, 0.7, hex(TRUNK)); box(x - 0.09, 0.54, 0.18, 0.1, hex(TRUNK)); g.circle(x * w, h * 0.82, h * 0.12); paint(hex(WOOD)); });
            break;
        case 'house': box(0.08, 0, 0.84, 0.6, fill); poly([[0, 0.58], [0.5, 1], [1, 0.58]], hex(ROOF)); box(0.42, 0, 0.16, 0.32, hex(DOOR)); break;
        case 'tree': box(0.43, 0, 0.14, 0.4, hex(TRUNK)); g.ellipse(w / 2, h * 0.64, w / 2, h * 0.36); g.fillColor = fill; g.fill(); break;
        case 'rock': poly([[0, 0], [0.15, 0.65], [0.5, 1], [0.85, 0.7], [1, 0]], fill); break;
        case 'tower': box(0.25, 0, 0.5, 0.7, fill); box(0.05, 0.68, 0.9, 0.22, hex(ROOF)); break;
        case 'gate': box(0.06, 0, 0.18, 0.7, fill); box(0.76, 0, 0.18, 0.7, fill); poly([[0, 0.66], [0.5, 1], [1, 0.66]], hex(ROOF)); break;
        case 'sign': box(0.44, 0, 0.12, 0.5, hex(TRUNK)); box(0, 0.45, 1, 0.55, fill); break;
        default: box(0, 0, 1, 1, fill);
    }
}
