/**
 * 學府打斷彈窗：橫式版面不被直式重排改動（AcademyInterruptStroke 置中，1624×1024，不縮放）。
 * 用假節點樹（名字、子節點、UITransform、Widget 對齊旗標）真的呼叫 applyInterruptCardFit；
 * 節點樹與對齊旗標從版面 json（橫式、直式）讀出來建。
 */
import * as fs from 'fs';
import * as path from 'path';
import { ResolutionPolicy, UITransform, Widget } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { applyInterruptCardFit, interruptCardFit } from '../assets/scripts/ui/core/AcademyInterruptFit';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { LANDSCAPE_DESIGN } from '../assets/scripts/ui/core/OrientationCore';

const LAYOUT_DIR = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts');
const LANDSCAPE_JSON = path.join(LAYOUT_DIR, 'academy-interrupt-main.json');
const PORTRAIT_JSON = path.join(LAYOUT_DIR, 'academy-interrupt-main.portrait.json');

interface FakeWidget {
    isAlignLeft: boolean; isAlignRight: boolean; isAlignTop: boolean; isAlignBottom: boolean;
    isAlignHorizontalCenter: boolean; isAlignVerticalCenter: boolean;
    top: number; bottom: number; left: number; right: number;
    updateCalls: number;
    updateAlignment(): void;
}

class FakeNode {
    children: FakeNode[] = [];
    scale = 1;
    ui = { width: 0, height: 0, setContentSize(w: number, h: number): void { this.width = w; this.height = h; } };
    widget: FakeWidget | null = null;
    constructor(public name: string) {}
    setScale(x: number): void { this.scale = x; }
    getComponent(cls: unknown): unknown {
        if (cls === UITransform) return this.ui;
        if (cls === Widget) return this.widget;
        return null;
    }
}

interface LayoutNode {
    name: string;
    width?: number;
    height?: number;
    widget?: Record<string, number | boolean>;
    children?: LayoutNode[];
}

function makeWidget(w: Record<string, number | boolean>): FakeWidget {
    const num = (k: string): number => (typeof w[k] === 'number' ? (w[k] as number) : 0);
    return {
        isAlignLeft: 'left' in w, isAlignRight: 'right' in w,
        isAlignTop: 'top' in w, isAlignBottom: 'bottom' in w,
        isAlignHorizontalCenter: !!w.hCenter, isAlignVerticalCenter: !!w.vCenter,
        top: num('top'), bottom: num('bottom'), left: num('left'), right: num('right'),
        updateCalls: 0,
        updateAlignment(): void { this.updateCalls += 1; },
    };
}

function build(n: LayoutNode): FakeNode {
    const node = new FakeNode(n.name);
    node.ui.width = n.width ?? 0;
    node.ui.height = n.height ?? 0;
    node.widget = n.widget ? makeWidget(n.widget) : null;
    node.children = (n.children ?? []).map(build);
    return node;
}

function loadHost(file: string): FakeNode {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as { root: LayoutNode };
    return build(doc.root);
}

function snapshot(root: FakeNode): string {
    const out: Record<string, unknown> = {};
    const walk = (n: FakeNode): void => {
        out[n.name] = { w: n.ui.width, h: n.ui.height, scale: n.scale, top: n.widget?.top, bottom: n.widget?.bottom, left: n.widget?.left, right: n.widget?.right };
        n.children.forEach(walk);
    };
    walk(root);
    return JSON.stringify(out);
}

function pick(root: FakeNode, name: string): FakeNode {
    if (root.name === name) return root;
    for (const c of root.children) {
        const hit = c.name === name ? c : null;
        if (hit) return hit;
        try { return pick(c, name); } catch { /* 繼續找 */ }
    }
    throw new Error(`no node ${name}`);
}

const LONG_BODY = '長'.repeat(260);
const LONG_OPTION = '選項說明'.repeat(18);

/** 期中三選一、長文 */
function midTermView(): Parameters<typeof interruptCardFit>[0] {
    return {
        texts: {
            interruptTitle: '期中考核',
            interruptBody: LONG_BODY,
            interruptHint: '請選擇一項修習重點，按下確定後生效。',
            interruptOptionLabel0: LONG_OPTION,
            interruptOptionLabel1: LONG_OPTION,
            interruptOptionLabel2: LONG_OPTION,
        },
        enabled: {},
        actives: { interruptOption0: true, interruptOption1: true, interruptOption2: true },
    } as never;
}

/** 弱冠禮：短文、單一選項 */
function weakCapView(): Parameters<typeof interruptCardFit>[0] {
    return {
        texts: {
            interruptTitle: '弱冠禮',
            interruptBody: '年滿二十，行弱冠之禮，可擇一項修習。',
            interruptHint: '',
            interruptOptionLabel0: '行禮',
        },
        enabled: {},
        actives: { interruptOption0: true },
    } as never;
}

interface Rect { x: number; y: number; w: number; h: number }

/** 可見設計範圍（設計單位、原點左下）：沿用 OrientationManager.applyDesign 的同一條策略 pickResolutionPolicy，不寫死 1920×1080 */
function visibleDesignRange(frameW: number, frameH: number): Rect & { policy: number } {
    const d = LANDSCAPE_DESIGN;
    const policy = pickResolutionPolicy(frameW, frameH, d.width, d.height);
    if (policy === ResolutionPolicy.FIXED_WIDTH) return { x: 0, y: 0, w: d.width, h: (d.width * frameH) / frameW, policy };
    return { x: 0, y: 0, w: (d.height * frameW) / frameH, h: d.height, policy };
}

/** 依節點 Widget 旗標把子框算到父框裡（只實作本版面用到的：左右／上下拉伸、單邊對齊、置中） */
function place(node: FakeNode, parent: Rect): Rect {
    const wg = node.widget;
    let x = parent.x;
    let y = parent.y;
    let w = node.ui.width;
    let h = node.ui.height;
    if (wg) {
        if (wg.isAlignLeft && wg.isAlignRight) { x = parent.x + wg.left; w = parent.w - wg.left - wg.right; }
        else if (wg.isAlignLeft) x = parent.x + wg.left;
        else if (wg.isAlignRight) x = parent.x + parent.w - wg.right - w;
        else if (wg.isAlignHorizontalCenter) x = parent.x + (parent.w - w) / 2;
        if (wg.isAlignBottom && wg.isAlignTop) { y = parent.y + wg.bottom; h = parent.h - wg.bottom - wg.top; }
        else if (wg.isAlignBottom) y = parent.y + wg.bottom;
        else if (wg.isAlignTop) y = parent.y + parent.h - wg.top - h;
        else if (wg.isAlignVerticalCenter) y = parent.y + (parent.h - h) / 2;
    }
    return { x, y, w, h };
}

function inside(r: Rect, outer: Rect): boolean {
    return r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;
}

function fmtRect(r: Rect): string {
    return `[x ${r.x.toFixed(1)}~${(r.x + r.w).toFixed(1)}, y ${r.y.toFixed(1)}~${(r.y + r.h).toFixed(1)}]`;
}

/** 五個橫屏尺寸；expect 為手算的可見設計範圍（對照用，實際值由 visibleDesignRange 推算） */
const LANDSCAPE_SIZES: ReadonlyArray<{ w: number; h: number; expect: { w: number; h: number } }> = [
    { w: 1280, h: 720, expect: { w: 1920, h: 1080 } },
    { w: 1440, h: 900, expect: { w: 1920, h: 1200 } },
    { w: 1920, h: 1080, expect: { w: 1920, h: 1080 } },
    { w: 844, h: 390, expect: { w: (1080 * 844) / 390, h: 1080 } },
    { w: 1180, h: 820, expect: { w: 1920, h: (1920 * 820) / 1180 } },
];

const CONTENTS: ReadonlyArray<{ name: string; view: () => Parameters<typeof interruptCardFit>[0] }> = [
    { name: '期中三選項長文', view: midTermView },
    { name: '弱冠禮', view: weakCapView },
];

export function createAcademyInterruptLandscapeFitSuite(): TestSuite {
    const suite = new TestSuite('AcademyInterruptLandscapeFit（橫式打斷彈窗不被直式重排）');

    suite.test('橫式＋期中三選項長文：Stroke、Card、Confirm 尺寸位置完全不變', () => {
        const host = loadHost(LANDSCAPE_JSON);
        const before = snapshot(host);
        applyInterruptCardFit(host as never, midTermView());
        assert.equals(before, snapshot(host));
    });

    suite.test('橫式＋弱冠禮：所有節點尺寸位置完全不變（不縮放）', () => {
        const host = loadHost(LANDSCAPE_JSON);
        const before = snapshot(host);
        applyInterruptCardFit(host as never, weakCapView());
        assert.equals(before, snapshot(host));
        const stroke = pick(host, 'AcademyInterruptStroke');
        assert.equals(1, stroke.scale);
        assert.equals(1624, stroke.ui.width);
        assert.equals(1024, stroke.ui.height);
    });

    suite.test('橫式 Stroke 對齊旗標為置中（不是左右拉伸）', () => {
        const stroke = pick(loadHost(LANDSCAPE_JSON), 'AcademyInterruptStroke');
        assert.isFalse(!!stroke.widget && stroke.widget.isAlignLeft && stroke.widget.isAlignRight);
        assert.isTrue(!!stroke.widget && stroke.widget.isAlignHorizontalCenter && stroke.widget.isAlignVerticalCenter);
    });

    suite.test('直式：仍照 interruptCardFit 重排（Stroke 高度與確認鈕位置一致）', () => {
        const host = loadHost(PORTRAIT_JSON);
        const view = midTermView();
        const fit = interruptCardFit(view);
        applyInterruptCardFit(host as never, view);
        const stroke = pick(host, 'AcademyInterruptStroke');
        const confirm = pick(host, 'AcademyInterruptConfirm');
        assert.equals(fit.strokeHeight, stroke.ui.height);
        assert.equals(fit.rows.AcademyInterruptConfirm.top, confirm.widget!.top);
        assert.equals(1, stroke.scale);
    });

    // ---- 五種橫屏尺寸 × 兩種內容：確認鈕必須完整落在可見設計範圍內 ----

    LANDSCAPE_SIZES.forEach((size) => {
        CONTENTS.forEach((content) => {
            suite.test(`橫屏 ${size.w}×${size.h}＋${content.name}：確認鈕與 Stroke 完整在可見範圍內`, () => {
                const range = visibleDesignRange(size.w, size.h);
                const host = loadHost(LANDSCAPE_JSON);
                applyInterruptCardFit(host as never, content.view());
                const canvas: Rect = { x: 0, y: 0, w: range.w, h: range.h };
                const root = place(host, canvas);
                const stroke = place(pick(host, 'AcademyInterruptStroke'), root);
                const card = place(pick(host, 'AcademyInterruptCard'), stroke);
                const confirm = place(pick(host, 'AcademyInterruptConfirm'), card);
                const info = `視窗 ${size.w}×${size.h} 可見 ${fmtRect({ x: 0, y: 0, w: range.w, h: range.h })} Stroke ${fmtRect(stroke)} 確認鈕 ${fmtRect(confirm)}`;
                assert.isTrue(inside(confirm, canvas), `確認鈕超出可見範圍：${info}`);
                assert.isTrue(inside(stroke, canvas), `Stroke 超出可見範圍：${info}`);
            });
        });
    });

    suite.test('可見範圍依視窗比推算（不寫死 1920×1080）：1440×900 高為 1200，手機與平板依高或寬定尺寸', () => {
        LANDSCAPE_SIZES.forEach((size) => {
            const range = visibleDesignRange(size.w, size.h);
            assert.inRange(range.w, size.expect.w - 0.5, size.expect.w + 0.5, `${size.w}×${size.h} 可見寬`);
            assert.inRange(range.h, size.expect.h - 0.5, size.expect.h + 0.5, `${size.w}×${size.h} 可見高`);
        });
    });

    return suite;
}
