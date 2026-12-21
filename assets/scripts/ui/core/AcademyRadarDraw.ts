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
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';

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

/**
 * 軸名的呈現方式（純函式）：有圖示就只畫圖，文字收進「？說明鈕」；缺圖保留文字佔位。
 */
export function radarNameMode(hasIcon: boolean): 'icon' | 'text' {
    return hasIcon ? 'icon' : 'text';
}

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

/**
 * 畫面上多邊形用的顯示曲線指數（<1 讓小數值也看得清楚；0 與 100% 端點不變）。
 * 色條與評級仍用原始比例，只有雷達多邊形套用。
 */
export const RADAR_SHAPE_GAMMA = 0.7;

/** 數值多邊形的頂點（每軸 r = radius × ratio^gamma；gamma 預設 1＝線性）。 */
export function computeRadarValuePoints(
    values: readonly number[],
    radius: number,
    max: number = RADAR_MAX_VALUE,
    gamma: number = 1,
): RadarPoint[] {
    return values.map((v, i) => {
        const dir = radarAxisDirection(i, values.length);
        const ratio = radarRatio(v, max);
        const r = radius * (gamma > 0 && gamma !== 1 ? Math.pow(ratio, gamma) : ratio);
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
    /** 雷達中心相對 host 原點的位置；預設 (0,0)。 */
    radarCenter?: RadarPoint;
    /** 色條左緣 x 與第一列中心 y（相對 host 原點）；預設色條置中、第一列 y=0。 */
    barLeft?: number;
    barTop?: number;
    /** 色條列距；預設 32。 */
    rowGap?: number;
    /** 文字字級；預設 14（舊版）。畫面用 30 以上。 */
    fontSize?: number;
    /** 五軸名稱（在地化）；預設 RADAR_AXIS_NAMES。 */
    axisNames?: readonly string[];
    /** 文字色（數值）；預設深棕。 */
    valueColor?: string;
    /** 色條高度；預設 12。 */
    barHeight?: number;
}

export class AcademyRadarDraw {
    private readonly _host: Node;
    private readonly _shape: Graphics;
    private readonly _bars: Graphics;
    private readonly _axisLabels: Label[] = [];
    private readonly _valueLabels: Label[] = [];
    private readonly _nameLabels: Label[] = [];
    private readonly _deltaLabels: Label[] = [];
    private readonly _capLabels: Label[] = [];
    private readonly _deltaNodes: Node[] = [];
    /** 每軸的圖示節點（位置與色條左側軸名相同）；未設圖時隱藏 */
    private readonly _iconNodes: Node[] = [];
    private readonly _iconSprites: Sprite[] = [];
    private readonly _capNodes: Node[] = [];
    private readonly _nodes: Node[] = [];
    private readonly _options: AcademyRadarDrawOptions;

    constructor(host: Node, options: AcademyRadarDrawOptions) {
        this._options = options;
        this._host = host;
        if (!host.getComponent(UITransform)) host.addComponent(UITransform);
        const font = options.fontSize ?? 14;
        const names = options.axisNames ?? RADAR_AXIS_NAMES;
        const center = options.radarCenter ?? { x: 0, y: 0 };
        const barLeft = options.barLeft ?? -options.barMaxWidth / 2;
        const rowY = (i: number): number => this._rowY(i);

        this._shape = this._make('RadarShape').addComponent(Graphics);
        this._bars = this._make('RadarBars').addComponent(Graphics);

        const axisPoints = computeRadarLabelPoints(RADAR_AXIS_COUNT, options.radius + font + 4);
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const node = this._make(`AxisLabel${i}`);
            node.setPosition(new Vec3(center.x + axisPoints[i].x, center.y + axisPoints[i].y, 0));
            this._axisLabels.push(this._label(node, names[i], font, RADAR_AXIS_COLORS[i], true));
        }
        // 色條左側的軸名、右側的數值與評級字母（每軸一個，節點重用）
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const nameNode = this._make(`NameLabel${i}`);
            nameNode.setPosition(new Vec3(barLeft - font * 1.2, rowY(i), 0));
            this._nameLabels.push(this._label(nameNode, names[i], font, RADAR_AXIS_COLORS[i], true));
            const iconNode = this._make(`NameIcon${i}`);
            iconNode.setPosition(new Vec3(barLeft - font * 1.2, rowY(i), 0));
            const iconSprite = iconNode.addComponent(Sprite);
            iconSprite.sizeMode = Sprite.SizeMode.CUSTOM;
            (iconNode.getComponent(UITransform) ?? iconNode.addComponent(UITransform)).setContentSize(font * 1.6, font * 1.6);
            iconNode.active = false;
            this._iconNodes.push(iconNode);
            this._iconSprites.push(iconSprite);
            const valueNode = this._make(`ValueLabel${i}`);
            (valueNode.getComponent(UITransform) ?? valueNode.addComponent(UITransform)).setAnchorPoint(0, 0.5);
            valueNode.setPosition(new Vec3(barLeft + options.barMaxWidth + 10, rowY(i), 0));
            this._valueLabels.push(this._label(valueNode, '', font, options.valueColor ?? '#2B2118', false));
            // 數值右邊的「+N」與截斷小字（訓練後短暫顯示；節點建構時一次建好，之後只改字與顯示）
            const deltaNode = this._make(`DeltaLabel${i}`);
            (deltaNode.getComponent(UITransform) ?? deltaNode.addComponent(UITransform)).setAnchorPoint(0, 0.5);
            deltaNode.setPosition(new Vec3(barLeft + options.barMaxWidth + 10 + font * 3.6, rowY(i), 0));
            const deltaLabel = this._label(deltaNode, '', font, '#2F7A52', true);
            deltaNode.active = false;
            this._deltaLabels.push(deltaLabel);
            this._deltaNodes.push(deltaNode);
            const capNode = this._make(`DeltaCap${i}`);
            (capNode.getComponent(UITransform) ?? capNode.addComponent(UITransform)).setAnchorPoint(0, 0.5);
            capNode.setPosition(new Vec3(barLeft + options.barMaxWidth + 10 + font * 3.6 + font * 1.9, rowY(i), 0));
            const capLabel = this._label(capNode, '', Math.round(font * 0.62), '#9A6A00', false);
            capNode.active = false;
            this._capLabels.push(capLabel);
            this._capNodes.push(capNode);
        }
    }

    /**
     * 訓練後的五維「+N」與截斷小字：傳入五列槽位（順序同五軸）；不可見的列隱藏。
     * 只改既有 Label 的字與 active，不建立節點。
     */
    setDeltas(slots: readonly { visible: boolean; deltaText: string; capText: string }[]): void {
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const slot = slots[i];
            const on = !!slot?.visible;
            this._deltaNodes[i].active = on;
            this._capNodes[i].active = on && !!slot.capText;
            if (on) {
                this._deltaLabels[i].string = slot.deltaText;
                this._capLabels[i].string = slot.capText;
            }
        }
    }

    /**
     * 設定五軸圖示（順序同五軸）；null 或缺項保留文字軸名。有圖的軸隱藏雷達外圈與色條旁的文字。
     * 只改既有節點的 spriteFrame 與 active，不建立節點。
     */
    setIcons(frames: readonly (SpriteFrame | null)[]): void {
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const frame = frames[i] ?? null;
            const mode = radarNameMode(!!frame);
            this._iconSprites[i].spriteFrame = frame;
            this._iconNodes[i].active = mode === 'icon';
            this._nameLabels[i].node.active = mode === 'text';
            this._axisLabels[i].node.active = mode === 'text';
        }
    }

    /** 以新的五維數值重畫（values 長度需為 5，缺值視為 0）；grades 可傳顯示用評級字母（缺值用內建門檻表）。 */
    update(values: readonly number[], grades?: readonly string[]): void {
        const safe: number[] = [];
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            safe.push(clampRadarValue(values[i] ?? 0));
        }
        this._drawShape(safe);
        this._drawBars(safe);
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const v = safe[i];
            const grade = grades?.[i] ?? gradeLetterForValue(v);
            this._valueLabels[i].string = `${Math.round(v)} ${grade}`;
        }
    }

    /** 移除自己建立的所有節點（畫面尺寸改變要重建時用）。 */
    destroy(): void {
        for (const node of this._nodes) if (node.isValid) node.destroy();
        this._nodes.length = 0;
    }

    private _rowY(i: number): number {
        return (this._options.barTop ?? 0) - i * (this._options.rowGap ?? 32);
    }

    private _make(name: string): Node {
        const node = new Node(name);
        node.layer = this._host.layer;
        this._host.addChild(node);
        this._nodes.push(node);
        return node;
    }

    private _label(node: Node, text: string, size: number, color: string, bold: boolean): Label {
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.2);
        label.isBold = bold;
        label.color = toCocosColor(color);
        return label;
    }

    private _drawShape(values: readonly number[]): void {
        const g = this._shape;
        const r = this._options.radius;
        const c = this._options.radarCenter ?? { x: 0, y: 0 };
        g.clear();

        // 格線：25% / 50% / 75% / 100% 四圈
        for (const level of [0.25, 0.5, 0.75, 1]) {
            const ring = computeRadarGridRing(level, RADAR_AXIS_COUNT, r).map((p) => ({ x: p.x + c.x, y: p.y + c.y }));
            g.lineWidth = 1;
            g.strokeColor = new Color(184, 160, 122, 255);
            polygon(g, ring);
            g.stroke();
        }
        // 軸線
        g.strokeColor = new Color(210, 193, 156, 255);
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const dir = radarAxisDirection(i, RADAR_AXIS_COUNT);
            g.moveTo(c.x, c.y);
            g.lineTo(c.x + dir.x * r, c.y + dir.y * r);
            g.stroke();
        }

        // 數值多邊形
        const pts = computeRadarValuePoints(values, r, RADAR_MAX_VALUE, RADAR_SHAPE_GAMMA).map((p) => ({ x: p.x + c.x, y: p.y + c.y }));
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
        const barHeight = this._options.barHeight ?? 12;
        const barX = this._options.barLeft ?? -this._options.barMaxWidth / 2;
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const y = this._rowY(i);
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
