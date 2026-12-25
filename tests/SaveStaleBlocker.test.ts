/**
 * SaveStaleBlocker.test.ts - 舊分頁的全畫面阻擋層：吃掉輸入、蓋在彈窗之上、只有一顆重新整理鈕。
 */
import { BlockInputEvents, Button, Label, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';

interface Copy { body: string; button: string }
/** 用 require 載入：cc 測試替身的型別沒有畫面元件的全部欄位 */
function mod(): {
    syncSaveStaleBlocker(canvas: Node | null, stale: boolean, copy: () => Copy, reload: () => void): void;
    swallowKeysWhile(target: unknown, blocked: () => boolean): void;
} {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../assets/scripts/ui/components/SavePausedHint');
}

/** 全域替身節點沒有排序方法：掛到畫布上的節點自己補上 */
function canvas(): Node {
    const node = new Node('Canvas');
    node.addComponent(UITransform).setContentSize(390, 844);
    return node;
}
/** 本測試期間補上排序、位置、縮放、移除，跑完還原 */
function withSiblingOrder(run: () => void): void {
    const proto = Node.prototype as unknown as Record<string, unknown>;
    const patch: Record<string, unknown> = {
        setSiblingIndex(this: Node, index: number): void {
            const list = this.parent!.children;
            list.splice(list.indexOf(this), 1);
            list.splice(index, 0, this);
        },
        setPosition(): void { /* 不驗位置 */ },
        // 建構子的 this.parent = null 也會走這裡
        get parent(): unknown { return (this as { _up?: unknown })._up ?? null; },
        set parent(value: unknown) {
            const self = this as { _up?: { children: unknown[] } | null };
            if (self._up) self._up.children.splice(self._up.children.indexOf(this), 1);
            self._up = value as { children: unknown[] } | null;
            if (self._up && self._up.children.indexOf(this) < 0) self._up.children.push(this);
        },
        setScale(): void { /* 不驗縮放 */ },
    };
    const before = Object.keys(patch).map((key) => [key, Object.getOwnPropertyDescriptor(proto, key)] as const);
    Object.defineProperties(proto, Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(patch)).map(([key, d]) => [key, { ...d, configurable: true }])));
    // 執行時的 cc 替身沒有 Button 的常數
    const button = Button as unknown as Record<string, unknown>;
    const statics = [button.Transition, button.EventType];
    button.Transition ??= { NONE: 0 };
    button.EventType ??= { CLICK: 'click' };
    try { run(); } finally {
        [button.Transition, button.EventType] = statics;
        for (const [key, descriptor] of before) {
            if (descriptor) Object.defineProperty(proto, key, descriptor);
            else delete proto[key];
        }
    }
}

const COPY = (): Copy => ({ body: '另一個分頁', button: '重試' });
const all = (node: Node): Node[] => [node, ...node.children.flatMap(all)];

export function createSaveStaleBlockerSuite(): TestSuite {
    const suite = new TestSuite('SaveStaleBlocker');

    suite.test('沒落後就什麼都不建；落後時只建一層、擋輸入、唯一一顆鈕按了就重新整理', () => withSiblingOrder(() => {
        const scene = canvas();
        let reloads = 0;
        mod().syncSaveStaleBlocker(scene, false, COPY, () => { reloads++; });
        assert.equals(0, scene.children.length);
        mod().syncSaveStaleBlocker(scene, true, COPY, () => { reloads++; });
        mod().syncSaveStaleBlocker(scene, true, COPY, () => { reloads++; });
        assert.equals(1, scene.children.length, 'layers');
        const root = scene.children[0];
        assert.isTrue(!!root.getComponent(BlockInputEvents));
        const size = root.getComponent(UITransform)!;
        assert.isTrue(size.width === 390 && size.height === 844);
        const buttons = all(root).filter((n) => n.getComponent(Button));
        assert.equals(1, buttons.length, 'buttons');
        assert.isTrue(all(root).some((n) => n.getComponent(Label)?.string === '另一個分頁'));
        buttons[0].emit('click');
        assert.equals(1, reloads, 'reloads');
    }));

    suite.test('之後開的彈窗蓋不住它', () => withSiblingOrder(() => {
        const scene = canvas();
        mod().syncSaveStaleBlocker(scene, true, COPY, () => undefined);
        const blocker = scene.children[0];
        new Node('LaterPopup').parent = scene;
        mod().syncSaveStaleBlocker(scene, true, COPY, () => undefined);
        assert.isTrue(scene.children[scene.children.length - 1] === blocker);
    }));

    suite.test('鍵盤事件在擷取階段就攔下；沒落後時放行', () => {
        const listeners: Array<{ type: string; fn: (e: unknown) => void; capture: boolean }> = [];
        let blocked = false;
        mod().swallowKeysWhile({ addEventListener: (type: string, fn: (e: unknown) => void, capture: boolean) => { listeners.push({ type, fn, capture }); } }, () => blocked);
        assert.equals('keydown,keypress,keyup', listeners.map((l) => l.type).sort().join(','));
        assert.isTrue(listeners.every((l) => l.capture));
        let stopped = 0;
        const event = { stopImmediatePropagation: () => { stopped++; } };
        listeners.forEach((l) => l.fn(event));
        blocked = true;
        listeners.forEach((l) => l.fn(event));
        assert.equals(3, stopped);
    });

    return suite;
}
