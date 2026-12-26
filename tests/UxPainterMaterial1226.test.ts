/** UxButton.material：只有帶 material 的按鈕套白瓷，且和一般按鈕分開用節點 */
import { assert, TestSuite } from './TestRunner';
import { Button, Color, Graphics, Node, UITransform } from 'cc';
import { MaterialPlate } from '../assets/scripts/ui/components/MaterialPlate';
import { UxPainter } from '../assets/scripts/ui/coreux/UxPainter';
import { uxFrame, type UxButton } from '../assets/scripts/ui/coreux/UxDraw';

/** 測試用 cc 替身缺的節點與繪圖方法補上（只補不存在的） */
function patchStubNodes(): void {
    const nodeProto = Object.getPrototypeOf(new Node('probe')) as Record<string, unknown>;
    const nodeDefs: Record<string, unknown> = {
        addChild(this: { children: Node[] }, child: { parent: unknown }) { child.parent = this; this.children.push(child as unknown as Node); },
        setPosition() { /* no-op */ },
        setScale() { /* no-op */ },
        setSiblingIndex() { /* no-op */ },
    };
    for (const [key, value] of Object.entries(nodeDefs)) if (!(key in nodeProto)) nodeProto[key] = value;
    const button = Button as unknown as { Transition?: unknown; EventType?: unknown };
    button.Transition ??= { NONE: 0, SCALE: 1 };
    button.EventType ??= { CLICK: 'click' };
    const color = Color.prototype as unknown as { fromHEX?: () => unknown };
    color.fromHEX ??= function (this: unknown) { return this; };
    const gProto = Object.getPrototypeOf(new Graphics()) as Record<string, unknown>;
    for (const key of ['clear', 'stroke', 'roundRect', 'circle', 'rect', 'fill', 'moveTo', 'lineTo', 'close']) {
        if (!(key in gProto)) gProto[key] = () => undefined;
    }
}

export function createUxPainterMaterial1226Suite(): TestSuite {
    const suite = new TestSuite('UxPainterMaterial1226');

    suite.test('material 按鈕呼叫 MaterialPlate（porcelain、停用狀態照傳）；一般按鈕不套也不共用節點', () => {
        const calls: Array<{ node: unknown; kind: string; material?: string; disabled?: boolean }> = [];
        const real = MaterialPlate.attach;
        MaterialPlate.attach = ((node: unknown, o: { kind: string }) => { calls.push({ node, ...o }); return null; }) as typeof MaterialPlate.attach;
        try {
            patchStubNodes();
            const root = new Node('root');
            root.addComponent(UITransform);
            const painter = new UxPainter(root, () => undefined);
            const b = (name: string, material?: UxButton['material'], disabled?: boolean): UxButton =>
                ({ k: 'button', name, action: name, style: 'row', label: name, material, disabled, x: 0, y: 0, w: 120, h: 50 });
            painter.render(uxFrame(390, 844), [b('A', 'main', true), b('B')]);
            assert.equals(1, calls.length);
            assert.isTrue(calls[0].kind === 'main' && calls[0].material === 'porcelain' && calls[0].disabled === true);
            painter.render(uxFrame(390, 844), [b('C')]);
            assert.equals(1, calls.length, '一般按鈕不套材質');
            const dressed = calls[0].node as Node;
            assert.isFalse(dressed.active, '沒用到的材質按鈕要藏起來');
        } finally {
            MaterialPlate.attach = real;
        }
    });

    return suite;
}
