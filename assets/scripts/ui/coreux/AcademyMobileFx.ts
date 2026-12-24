// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileFx — 蓄勢爆發的動態：陪練 Q 頭與該課圓鈕上的小頭像旁，各一團淡淡的七彩氣流（不畫彩虹圓圈）。
 * 蓄勢中的陪練頭像本身也輕微縮放晃動：這一顆由本檔自己的節點畫（UxPainter 不畫，池化節點無法單獨晃動）。
 *
 * 做法：每個錨點一組節點——氣流（三段短弧，粉、黃、青，半透明，tween 呼吸縮放）與頭像（sway，tween 微縮放微搖）。
 * 重畫時只搬位置；頭像內容只在 id／尺寸變了才重畫這一顆，不重建、不每幀重畫整頁；錨點消失就銷毀；離頁 destroy() 一次停光。
 * 「減少動態」開著時只畫靜態氣流與靜止頭像，不跑 tween。
 */
import { Color, Graphics, Label, LabelOutline, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { UxPainter } from './UxPainter';
import type { UxFrame, UxHead } from './UxDraw';
import type { MobileFxAnchor } from './AcademyMobileLayout';
import {
    LESSON_ACT_FX_COUNT, LESSON_REACT_FX_COUNT, createLessonActPose, createLessonFxPose,
    lessonActFxAt, lessonActPoseAt, lessonPropSpec, lessonReactFxAt, lessonReactShapes,
} from './AcademyLessonActs';
import type { LessonActPose, LessonFxPose, LessonOutcome, LessonPropSpec, LessonShape } from './AcademyLessonActs';
import type { AcademyStatKey } from './AcademyMobileTypes';

interface FxSlot { node: Node; size: number; sig: string; sway: Node | null; painter: UxPainter | null; headKey: string }

const WISPS: readonly { color: [number, number, number]; from: number }[] = [
    { color: [255, 170, 214], from: 0 }, { color: [255, 236, 140], from: 120 }, { color: [140, 232, 255], from: 240 },
];

function paintWisps(g: Graphics, r: number): void {
    g.clear();
    g.lineWidth = Math.max(2, r * 0.14);
    for (const w of WISPS) {
        g.strokeColor = new Color(w.color[0], w.color[1], w.color[2], 120);
        const a0 = (w.from * Math.PI) / 180;
        g.arc(0, 0, r, a0, a0 + (70 * Math.PI) / 180, true);
        g.stroke();
    }
}

export class MobileRainbowFx {
    private readonly _root: Node;
    private readonly _slots = new Map<string, FxSlot>();

    constructor(parent: Node) {
        this._root = new Node('MobileRainbowFx');
        this._root.layer = parent.layer;
        this._root.addComponent(UITransform);
        parent.addChild(this._root);
    }

    /** 對齊 UxPainter 的座標換算；只搬位置與縮放，新錨點才建節點 */
    public sync(frame: UxFrame, anchors: readonly MobileFxAnchor[]): void {
        this._root.setScale(frame.scale, frame.scale, 1);
        const keep = new Set<string>();
        for (const a of anchors) {
            keep.add(a.key);
            const size = Math.round(Math.min(a.w, a.h));
            const sig = `${size}|${a.head?.id ?? ''}|${a.text ?? ''}`;
            let slot = this._slots.get(a.key);
            if (!slot || slot.sig !== sig) {
                if (slot) this._drop(slot);
                slot = a.kind === 'pop' ? this._createPop(a) : this._create(size, a.head !== undefined);
                slot.sig = sig;
                this._slots.set(a.key, slot);
            }
            const x = a.x + a.w / 2 - frame.w / 2;
            const y = frame.h / 2 - a.y - a.h / 2;
            slot.node.setPosition(x, y, 0);
            if (slot.sway) {
                slot.sway.setPosition(x, y, 0);
                if (a.head) this._paintHead(slot, a.head, size);
            }
        }
        for (const [key, slot] of this._slots) {
            if (keep.has(key)) continue;
            this._drop(slot);
            this._slots.delete(key);
        }
    }

    public destroy(): void {
        for (const slot of this._slots.values()) this._stop(slot);
        this._slots.clear();
        if (this._root.isValid) this._root.destroy();
    }

    /** 頭像內容：只在 id 或尺寸變了才重畫這一顆 */
    private _paintHead(slot: FxSlot, head: UxHead, size: number): void {
        if (!slot.painter) return;
        const key = `${head.id}|${head.bond ?? ''}|${head.square ? 1 : 0}|${head.bust ? 1 : 0}|${size}`;
        if (key === slot.headKey) return;
        slot.headKey = key;
        const frame: UxFrame = { portrait: true, scale: 1, w: size, h: size, safe: { x: 0, y: 0, w: size, h: size } };
        slot.painter.render(frame, [{ ...head, x: 0, y: 0, w: size, h: size }]);
    }

    private _stop(slot: FxSlot): void {
        Tween.stopAllByTarget(slot.node);
        if (slot.sway) Tween.stopAllByTarget(slot.sway);
        if (slot.painter) { try { slot.painter.clear(); } catch { /* 節點已銷毀 */ } }
    }

    private _drop(slot: FxSlot): void {
        this._stop(slot);
        if (slot.node.isValid) slot.node.destroy();
        if (slot.sway?.isValid) slot.sway.destroy();
    }

    /** 結算卡的「+N」：出現時彈一下就停住（減少動態時直接停在原大小） */
    private _createPop(a: MobileFxAnchor): FxSlot {
        const node = new Node('GainPop');
        node.layer = this._root.layer;
        node.addComponent(UITransform).setContentSize(a.w, a.h);
        this._root.addChild(node);
        const label = node.addComponent(Label);
        label.string = a.text ?? '';
        label.fontSize = a.size ?? 24;
        label.lineHeight = (a.size ?? 24) + 2;
        label.isBold = true;
        label.color = new Color().fromHEX(a.color ?? '#333333');
        const outline = node.addComponent(LabelOutline);
        outline.color = new Color(255, 255, 255, 255);
        outline.width = 2;
        if (!loadReduceMotionPref()) {
            node.setScale(0.3, 0.3, 1);
            tween(node)
                .to(0.22, { scale: new Vec3(1.45, 1.45, 1) }, { easing: 'sineOut' })
                .to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'sineIn' })
                .start();
        }
        return { node, size: Math.round(Math.min(a.w, a.h)), sig: '', sway: null, painter: null, headKey: '' };
    }

    private _create(size: number, withHead: boolean): FxSlot {
        const node = new Node('Wisp');
        node.layer = this._root.layer;
        node.addComponent(UITransform).setContentSize(size, size);
        paintWisps(node.addComponent(Graphics), size / 2 + 3);
        this._root.addChild(node);
        const reduce = loadReduceMotionPref();
        if (!reduce) {
            tween(node)
                .repeatForever(tween(node)
                    .to(0.9, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'sineInOut' })
                    .to(0.9, { scale: new Vec3(0.96, 0.96, 1) }, { easing: 'sineInOut' }))
                .start();
        }
        let sway: Node | null = null;
        let painter: UxPainter | null = null;
        if (withHead) {
            // 頭像節點：與氣流同位置，微縮放與微搖（1.2 秒一輪）；減少動態時靜止
            sway = new Node('MobileRainbowHead');
            sway.layer = this._root.layer;
            sway.addComponent(UITransform).setContentSize(size, size);
            this._root.addChild(sway);
            painter = new UxPainter(sway, () => { /* 頭像不接收點擊 */ });
            if (!reduce) {
                const s = new Vec3(1.06, 1.06, 1);
                const one = new Vec3(1, 1, 1);
                tween(sway)
                    .repeatForever(tween(sway)
                        .to(0.3, { scale: s, angle: 3 }, { easing: 'sineInOut' })
                        .to(0.3, { scale: one, angle: 0 }, { easing: 'sineInOut' })
                        .to(0.3, { scale: s, angle: -3 }, { easing: 'sineInOut' })
                        .to(0.3, { scale: one, angle: 0 }, { easing: 'sineInOut' }))
                    .start();
            }
        }
        return { node, size, sig: '', sway, painter, headKey: '' };
    }
}

// ── 上課場景的道具與反應（圖元與時間都在 AcademyLessonActs；這裡只建一次節點、之後只改變形）──

function paintShapes(g: Graphics, shapes: readonly LessonShape[], h: number): void {
    g.lineCap = Graphics.LineCap.ROUND;
    g.lineJoin = Graphics.LineJoin.ROUND;
    for (const s of shapes) {
        const color = new Color(s.c[0], s.c[1], s.c[2], s.c[3]);
        const p = s.p;
        if (s.k === 'circle') {
            g.fillColor = color;
            g.circle(p[0] * h, p[1] * h, p[2] * h);
            g.fill();
            continue;
        }
        g.moveTo(p[0] * h, p[1] * h);
        for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * h, p[i + 1] * h);
        if (s.k === 'line') {
            g.lineWidth = s.w * h;
            g.strokeColor = color;
            g.stroke();
        } else {
            g.fillColor = color;
            g.close();
            g.fill();
        }
    }
}

interface RigPart { node: Node; op: UIOpacity }

/**
 * 一位角色的道具與反應：rig 與角色同層、放在角色腳底，面向左時水平鏡射。
 * pose() 每幀呼叫一次並回傳姿態（身體變形由呼叫端套用）；重複使用同一組物件。
 */
export class LessonActRig {
    public readonly root: Node;
    private readonly _spec: LessonPropSpec;
    private readonly _tool: RigPart;
    private readonly _part: RigPart;
    private readonly _fx: RigPart[] = [];
    private readonly _react: RigPart[] = [];
    private readonly _pose: LessonActPose = createLessonActPose();
    private readonly _fxPose: LessonFxPose = createLessonFxPose();

    constructor(
        parent: Node,
        private readonly _stat: AcademyStatKey,
        private readonly _outcome: LessonOutcome,
        private readonly _order: number,
        private readonly _h: number,
        x: number,
        y: number,
        side: number,
    ) {
        this.root = new Node('ActRig');
        this.root.layer = parent.layer;
        this.root.addComponent(UITransform);
        parent.addChild(this.root);
        this.root.setPosition(x, y, 0);
        this.root.setScale(side, 1, 1);
        this._spec = lessonPropSpec(_stat);
        this._make('PropBase', this._spec.base);
        this._tool = this._make('PropTool', this._spec.tool.shapes);
        this._part = this._make('PropPart', this._spec.part.shapes);
        for (let i = 0; i < LESSON_ACT_FX_COUNT[_stat]; i++) this._fx.push(this._make('ActFx', this._spec.fx));
        for (let i = 0; i < LESSON_REACT_FX_COUNT[_outcome]; i++) this._react.push(this._make('ReactFx', lessonReactShapes(_outcome, i)));
    }

    public pose(sceneMs: number): LessonActPose {
        const p = lessonActPoseAt(this._stat, sceneMs, this._outcome, this._order, this._pose);
        const h = this._h;
        const tool = this._spec.tool;
        const part = this._spec.part;
        const tk = tool.follow ? 1 : 0;
        const pk = part.follow ? 1 : 0;
        const joined = this._stat === 'lea' || this._stat === 'int';
        this._tool.node.setPosition((tool.at[0] + p.tx + p.dx * tk) * h, (tool.at[1] + p.ty + p.dy * tk) * h, 0);
        this._tool.node.setRotationFromEuler(0, 0, p.tr);
        this._set(this._tool.op, p.ta);
        this._part.node.setPosition((part.at[0] + p.ux + p.dx * pk + (joined ? p.tx : 0)) * h, (part.at[1] + p.uy + p.dy * pk + (joined ? p.ty : 0)) * h, 0);
        // 旗面跟著旗桿、書頁跟著書；其他副道具保持正的
        this._part.node.setRotationFromEuler(0, 0, joined ? p.tr : 0);
        this._part.node.setScale(p.usx, 1, 1);
        this._set(this._part.op, p.ua);
        for (let i = 0; i < this._fx.length; i++) this._place(this._fx[i], lessonActFxAt(this._stat, p, i, this._fxPose));
        for (let i = 0; i < this._react.length; i++) this._place(this._react[i], lessonReactFxAt(this._outcome, sceneMs, i, this._fxPose));
        return p;
    }

    private _place(v: RigPart, f: LessonFxPose): void {
        v.node.setPosition(f.x * this._h, f.y * this._h, 0);
        v.node.setRotationFromEuler(0, 0, f.rot);
        v.node.setScale(f.sx, f.sy, 1);
        this._set(v.op, f.alpha);
    }

    private _set(op: UIOpacity, a: number): void {
        op.opacity = a <= 0 ? 0 : a >= 1 ? 255 : Math.round(a * 255);
    }

    private _make(name: string, shapes: readonly LessonShape[]): RigPart {
        const node = new Node(name);
        node.layer = this.root.layer;
        node.addComponent(UITransform);
        this.root.addChild(node);
        const op = node.addComponent(UIOpacity);
        if (shapes.length > 0) paintShapes(node.addComponent(Graphics), shapes, this._h);
        return { node, op };
    }
}
