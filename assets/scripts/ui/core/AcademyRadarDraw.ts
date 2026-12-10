/**
 * AcademyRadarDraw
 *
 * 學府「五維能力」面板的雷達圖與色條繪製（UX 草稿 01-academy-home 中央面板）。
 *
 * - 五個軸依序為：力（上）、智（右上）、統（右下）、政（左下）、魅（左上），順時針。
 * - 單維上限 500；超過上限以上限計算並標示「上限」。
 * - 幾何與評級計算皆為純函式（不依賴 cc），可直接單元測試。
 * - 節點重用：建構時一次建立，之後只 clear 與重畫，不重建節點。
 * - 數值與評級門檻為暫定佔位，集中在 RADAR_GRADE_TABLE 與 RADAR_MAX_VALUE。
 */
import { Color, Graphics, Label, Node, UITransform, Vec3 } from 'cc';

export interface RadarPoint {
    x: number;
    y: number;
}

export interface RadarGradeStep {
    /** 數值下限（含）。 */
    minValue: number;
    grade: string;
}

/** 單維上限（暫定）。 */
export const RADAR_MAX_VALUE = 500;

/** 軸數（力、智、統、政、魅）。 */
export const RADAR_AXIS_COUNT = 5;

/** 評級門檻（暫定，由高到低排列）。 */
export const RADAR_GRADE_TABLE: readonly RadarGradeStep[] = [
    { minValue: 450, grade: 'S' },
    { minValue: 350, grade: 'A' },
    { minValue: 250, grade: 'B' },
    { minValue: 150, grade: 'C' },
    { minValue: 50, grade: 'D' },
    { minValue: 0, grade: 'E' },
];

/** 五軸顏色（與草稿 .c-str 等 class 對齊）。 */
export const RADAR_AXIS_COLORS: readonly string[] = ['#b5402a', '#2f5d8a', '#7a5c3a', '#3f7a6b', '#9a4f8a'];

/** 五軸名稱（與草稿一致）。 */
export const RADAR_AXIS_NAMES: readonly string[] = ['力', '智', '統', '政', '魅'];

// ─── 純函式 ─────────────────────────────────────────────────────────────

/** 把數值夾在 [0, max] 之間；NaN 視為 0。 */
export function clampRadarValue(value: number, max: number = RADAR_MAX_VALUE): number {
    if (!Number.isFinite(value) || value < 0) return 0;
    if (max <= 0) return 0;
    return value > max ? max : value;
}

/** 數值占上限的比例，0~1。 */
export function radarRatio(value: number, max: number = RADAR_MAX_VALUE): number {
    if (max <= 0) return 0;
    return clampRadarValue(value, max) / max;
}

/**
 * 第 index 軸的單位方向（y 軸朝上；第 0 軸指向正上方，之後順時針）。
 * 回傳的向量長度為 1。
 */
export function radarAxisDirection(index: number, count: number = RADAR_AXIS_COUNT): RadarPoint {
    const theta = (index * 2 * Math.PI) / count;
    return { x: Math.sin(theta), y: Math.cos(theta) };
}

/** 數值多邊形的頂點（每軸 r = radius × ratio）。 */
export function computeRadarValuePoints(
    values: readonly number[],
    radius: number,
    max: number = RADAR_MAX_VALUE,
): RadarPoint[] {
    return values.map((v, i) => {
        const dir = radarAxisDirection(i, values.length);
        const r = radius * radarRatio(v, max);
        return { x: dir.x * r, y: dir.y * r };
    });
}

/** 格線環（level 0~1，1 為外框）的頂點。 */
export function computeRadarGridRing(
    level: number,
    count: number = RADAR_AXIS_COUNT,
    radius: number = 1,
): RadarPoint[] {
    const r = radius * Math.min(Math.max(level, 0), 1);
    const pts: RadarPoint[] = [];
    for (let i = 0; i < count; i++) {
        const dir = radarAxisDirection(i, count);
        pts.push({ x: dir.x * r, y: dir.y * r });
    }
    return pts;
}

/** 軸名標籤位置（放在 labelRadius 外側）。 */
export function computeRadarLabelPoints(
    count: number = RADAR_AXIS_COUNT,
    labelRadius: number,
): RadarPoint[] {
    return computeRadarGridRing(1, count, labelRadius);
}

/** 評級字母：回傳第一個 value >= minValue 的評級；門檻表為空時回傳空字串。 */
export function gradeLetterForValue(
    value: number,
    table: readonly RadarGradeStep[] = RADAR_GRADE_TABLE,
): string {
    const v = clampRadarValue(value, Number.MAX_SAFE_INTEGER);
    for (const step of table) {
        if (v >= step.minValue) return step.grade;
    }
    return '';
}

/** 色條填滿寬度（像素）。 */
export function computeRadarBarWidths(
    values: readonly number[],
    maxWidth: number,
    max: number = RADAR_MAX_VALUE,
): number[] {
    return values.map((v) => radarRatio(v, max) * maxWidth);
}

/** 是否達單維上限（顯示「上限」標示用）。 */
export function isRadarAtCap(value: number, max: number = RADAR_MAX_VALUE): boolean {
    return Number.isFinite(value) && value >= max;
}

// ─── 繪製 ───────────────────────────────────────────────────────────────

export interface AcademyRadarDrawOptions {
    /** 雷達外框半徑（像素）。 */
    radius: number;
    /** 色條最大寬度（像素）。 */
    barMaxWidth: number;
}

export class AcademyRadarDraw {
    private readonly _shape: Graphics;
    private readonly _bars: Graphics;
    private readonly _axisLabels: Label[] = [];
    private readonly _valueLabels: Label[] = [];
    private readonly _options: AcademyRadarDrawOptions;

    constructor(host: Node, options: AcademyRadarDrawOptions) {
        this._options = options;
        if (!host.getComponent(UITransform)) host.addComponent(UITransform);

        const shapeNode = new Node('RadarShape');
        host.addChild(shapeNode);
        this._shape = shapeNode.addComponent(Graphics);

        const barsNode = new Node('RadarBars');
        host.addChild(barsNode);
        this._bars = barsNode.addComponent(Graphics);

        const labelRadius = options.radius + 18;
        const axisPoints = computeRadarLabelPoints(RADAR_AXIS_COUNT, labelRadius);
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const labelNode = new Node(`AxisLabel${i}`);
            host.addChild(labelNode);
            labelNode.setPosition(new Vec3(axisPoints[i].x, axisPoints[i].y, 0));
            const label = labelNode.addComponent(Label);
            label.string = RADAR_AXIS_NAMES[i];
            label.fontSize = 14;
            label.lineHeight = 16;
            label.color = toCocosColor(RADAR_AXIS_COLORS[i]);
            this._axisLabels.push(label);
        }

        // 色條右側的數值與評級字母（每軸一個，節點重用）
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const valueNode = new Node(`ValueLabel${i}`);
            host.addChild(valueNode);
            valueNode.setPosition(new Vec3(options.barMaxWidth / 2 + 16, barRowY(i), 0));
            const label = valueNode.addComponent(Label);
            label.fontSize = 14;
            label.lineHeight = 16;
            this._valueLabels.push(label);
        }
    }

    /** 以新的五維數值重畫（values 長度需為 5，缺值視為 0）。 */
    update(values: readonly number[]): void {
        const safe: number[] = [];
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            safe.push(clampRadarValue(values[i] ?? 0));
        }
        this._drawShape(safe);
        this._drawBars(safe);
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const v = safe[i];
            const grade = gradeLetterForValue(v);
            const capTag = isRadarAtCap(v) ? ' 上限' : '';
            this._valueLabels[i].string = `${Math.round(v)} ${grade}${capTag}`;
        }
    }

    private _drawShape(values: readonly number[]): void {
        const g = this._shape;
        const r = this._options.radius;
        g.clear();

        // 格線：25% / 50% / 75% / 100% 四圈
        for (const level of [0.25, 0.5, 0.75, 1]) {
            const ring = computeRadarGridRing(level, RADAR_AXIS_COUNT, r);
            g.lineWidth = 1;
            g.strokeColor = new Color(184, 160, 122, 255);
            polygon(g, ring);
            g.stroke();
        }
        // 軸線
        g.strokeColor = new Color(210, 193, 156, 255);
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const dir = radarAxisDirection(i, RADAR_AXIS_COUNT);
            g.moveTo(0, 0);
            g.lineTo(dir.x * r, dir.y * r);
            g.stroke();
        }

        // 數值多邊形
        const pts = computeRadarValuePoints(values, r, RADAR_MAX_VALUE);
        g.lineWidth = 2;
        g.strokeColor = new Color(181, 64, 42, 255);
        g.fillColor = new Color(181, 64, 42, 64);
        polygon(g, pts);
        g.fill();
        polygon(g, pts);
        g.stroke();
    }

    private _drawBars(values: readonly number[]): void {
        const g = this._bars;
        const widths = computeRadarBarWidths(values, this._options.barMaxWidth, RADAR_MAX_VALUE);
        g.clear();
        const barHeight = 12;
        const barX = -this._options.barMaxWidth / 2;
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const y = barRowY(i);
            // 底軌
            g.fillColor = new Color(224, 211, 178, 255);
            g.rect(barX, y - barHeight / 2, this._options.barMaxWidth, barHeight);
            g.fill();
            // 填色
            if (widths[i] > 0) {
                g.fillColor = toCocosColor(RADAR_AXIS_COLORS[i]);
                g.rect(barX, y - barHeight / 2, widths[i], barHeight);
                g.fill();
            }
        }
    }
}

// ─── 內部小工具 ─────────────────────────────────────────────────────────

/** 色條第 i 列的 y 座標（由上往下，間距 32）。 */
function barRowY(i: number): number {
    return -i * 32;
}

function polygon(g: Graphics, pts: readonly RadarPoint[]): void {
    if (pts.length === 0) return;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
        g.lineTo(pts[i].x, pts[i].y);
    }
    g.close();
}

function toCocosColor(hex: string): Color {
    const n = parseInt(hex.replace('#', ''), 16);
    return new Color((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff, 255);
}
