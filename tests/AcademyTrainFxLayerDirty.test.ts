/**
 * AcademyTrainFxLayer — 遮罩 dirty flag：連續兩幀內容沒變就不重畫 Graphics（效能審查 H1）
 */
import { assert, TestSuite } from './TestRunner';
import { Graphics, Node, Texture2D, UITransform } from 'cc';
import type { TrainFxScript } from '../assets/scripts/ui/core/AcademyStageView';

function script(tier: TrainFxScript['tier']): TrainFxScript {
    return {
        tier, durationSec: 10, sparks: 4, rays: 6, rings: 2, shakePx: 0, sounds: [], title: 't', statLabel: 'STR',
        gain: 3, from: 10, to: 13, notes: [], reward: '', skipText: 's',
    };
}

/** CLI 的 cc 替身節點缺少本測試要用的方法時補上（只補沒有的）；回傳還原函式，避免汙染其他測試（如 UnitRenderer 的 siblingIndex） */
function patchNode(): () => void {
    const proto = Node.prototype as unknown as Record<string, unknown>;
    const added: string[] = [];
    const fill = (name: string, fn: unknown): void => { if (typeof proto[name] !== 'function') { proto[name] = fn; added.push(name); } };
    fill('addChild', function (this: Node, c: Node) { c.parent = this; this.children.push(c); });
    fill('setScale', function () { /* 測試不看縮放 */ });
    fill('setPosition', function () { /* 同上 */ });
    fill('setSiblingIndex', function () { /* 同上 */ });
    const tex = Texture2D as unknown as { PixelFormat?: unknown };
    const hadPixelFormat = !!tex.PixelFormat;
    if (!hadPixelFormat) tex.PixelFormat = { RGBA8888: 0 };
    const tfp = UITransform.prototype as unknown as Record<string, unknown>;
    const hadSetAnchor = typeof tfp.setAnchorPoint === 'function';
    if (!hadSetAnchor) tfp.setAnchorPoint = (): void => { /* 同上 */ };
    fill('on', function () { /* 同上 */ });
    return (): void => {
        for (const n of added) delete proto[n];
        if (!hadSetAnchor) delete tfp.setAnchorPoint;
        if (!hadPixelFormat) delete tex.PixelFormat;
    };
}

export function createAcademyTrainFxLayerDirtySuite(): TestSuite {
    const suite = new TestSuite('AcademyTrainFxLayerDirty');

    suite.test('連續兩幀遮罩沒變：不再 clear／fill 全螢幕 Graphics', () => {
        const proto = Graphics.prototype as unknown as { clear(): void; fill(): void };
        const gp = proto as unknown as Record<string, unknown>;
        const hadClear = typeof gp.clear === 'function';
        const hadFill = typeof gp.fill === 'function';
        if (!hadClear) proto.clear = (): void => { /* stub 沒有 clear */ };
        const origClear = proto.clear;
        const origFill = proto.fill;
        let clears = 0;
        let fills = 0;
        proto.clear = (): void => { clears++; };
        proto.fill = (): void => { fills++; };
        const restoreNode = patchNode();
        try {
            const parent = new Node('parent');
            parent.addComponent(UITransform).setContentSize(1280, 720);
            const node = new Node('fx');
            node.addComponent(UITransform);
            parent.addChild(node);
            // require 而非 import：不把層級元件拉進測試用 tsc（mock cc 型別缺 Sprite.node 等欄位）
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const { AcademyTrainFxLayer } = require('../assets/scripts/ui/core/AcademyTrainFxLayer') as { AcademyTrainFxLayer: new () => { node: Node; play(s: TrainFxScript, t: Node | null): void } };
            const layer = new AcademyTrainFxLayer();
            layer.node = node;
            // 一般跳字：Dim 透明度 40*fadeOut，durationSec 很長時中段 fadeOut=1 → 數值固定
            layer.play(script('normal'), null);
            const afterPlay = clears;
            const update = (layer as unknown as { update(dt: number): void }).update.bind(layer);
            update(0.5);
            const afterFirst = clears;
            update(0.5);
            update(0.5);
            assert.equals(afterFirst, clears);
            assert.equals(true, afterPlay >= 1);
            assert.equals(true, fills >= 1);
        } finally {
            restoreNode();
            if (hadClear) proto.clear = origClear; else delete gp.clear;
            if (hadFill) proto.fill = origFill; else delete gp.fill;
        }
    });

    suite.test('快取的遮罩節點失效：使用前重新查找並設 dirty，下一幀會重畫', () => {
        const proto = Graphics.prototype as unknown as { clear(): void; fill(): void };
        const gp = proto as unknown as Record<string, unknown>;
        const hadClear = typeof gp.clear === 'function';
        const hadFill = typeof gp.fill === 'function';
        if (!hadClear) proto.clear = (): void => { /* stub 沒有 clear */ };
        const origClear = proto.clear;
        const origFill = proto.fill;
        let clears = 0;
        proto.clear = (): void => { clears++; };
        proto.fill = (): void => { /* 本測試不計 fill */ };
        const restoreNode = patchNode();
        try {
            const parent = new Node('parent');
            parent.addComponent(UITransform).setContentSize(1280, 720);
            const node = new Node('fx');
            node.addComponent(UITransform);
            parent.addChild(node);
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const { AcademyTrainFxLayer } = require('../assets/scripts/ui/core/AcademyTrainFxLayer') as { AcademyTrainFxLayer: new () => { node: Node; play(s: TrainFxScript, t: Node | null): void } };
            const layer = new AcademyTrainFxLayer();
            layer.node = node;
            layer.play(script('normal'), null);
            const update = (layer as unknown as { update(dt: number): void }).update.bind(layer);
            update(0.5);
            update(0.5);
            const beforeInvalid = clears;
            update(0.5);
            assert.equals(beforeInvalid, clears);
            // 模擬遮罩節點被銷毀：isValid 變 false
            const dim = (layer as unknown as { _dim: Graphics })._dim;
            Object.defineProperty(dim, 'isValid', { value: false, configurable: true });
            update(0.5);
            assert.equals(true, clears > beforeInvalid);
        } finally {
            restoreNode();
            if (hadClear) proto.clear = origClear; else delete gp.clear;
            if (hadFill) proto.fill = origFill; else delete gp.fill;
        }
    });

    return suite;
}
