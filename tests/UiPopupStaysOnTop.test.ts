/**
 * UiPopupStaysOnTop.test.ts — 大廳底層（HALL_BASE_LAYER_NODES）排到顯示中彈窗之上時才提彈窗；
 * 子畫面、確認框等刻意開在彈窗之上的節點不搶。教學框與系統層（POPUP_UNDER_NODES）被提起時仍在彈窗之上。
 */
import type { UiPopupView } from '../assets/scripts/ui/kit/UiKitTypes';
import { assert, TestSuite } from './TestRunner';

type Loose = Record<string, any>;

const CHILD_ADDED = 'child-added';

/** 共用替身沒有真正的兄弟順序與子節點加入事件：只在這支測試裡補，跑完還原 */
async function withTree(run: (cc: Loose) => void | Promise<void>): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cc = require('cc') as Loose;
    const undo: Array<() => void> = [];
    const patch = (target: Loose, key: string, desc: PropertyDescriptor): void => {
        const old = Object.getOwnPropertyDescriptor(target, key);
        Object.defineProperty(target, key, { configurable: true, ...desc });
        undo.push(() => { if (old) Object.defineProperty(target, key, old); else Reflect.deleteProperty(target, key); });
    };
    const method = (value: unknown): PropertyDescriptor => ({ value, writable: true });
    const nothing = method(() => undefined);
    const N = cc.Node.prototype as Loose;
    if (cc.Node.EventType.CHILD_ADDED === undefined) patch(cc.Node.EventType as Loose, 'CHILD_ADDED', { value: CHILD_ADDED, writable: true });
    patch(N, 'parent', {
        get(this: Loose) { return this.__parent ?? null; },
        set(this: Loose, next: Loose | null) {
            const old = this.__parent as Loose | undefined;
            if (old) old.children = old.children.filter((c: Loose) => c !== this);
            this.__parent = next;
            if (next) {
                next.children.push(this);
                next.emit(CHILD_ADDED, this);
            }
        },
    });
    patch(N, 'setSiblingIndex', method(function (this: Loose, index: number) {
        const list = this.__parent.children as Loose[];
        list.splice(list.indexOf(this), 1);
        list.splice(index, 0, this);
    }));
    patch(N, 'getSiblingIndex', method(function (this: Loose) { return this.__parent.children.indexOf(this); }));
    patch(N, 'setPosition', nothing);
    patch(N, 'setScale', nothing);
    patch(N, 'addChild', method(function (this: Loose, next: Loose) { next.parent = this; }));
    patch(N, 'isValid', method(true));
    patch(N, 'destroy', method(function (this: Loose) {
        if (!this.isValid) return true;
        this.isValid = false;
        for (const c of [...this.children]) (c as Loose).destroy();
        this.emit('node-destroyed');
        this.parent = null;
        return true;
    }));
    patch(cc.Color.prototype as Loose, 'fromHEX', method(function (this: object) { return this; }));
    patch(cc.Graphics.prototype as Loose, 'clear', nothing);
    patch(cc.Graphics.prototype as Loose, 'rect', nothing);
    patch(cc.Graphics.prototype as Loose, 'fill', nothing);
    patch(cc.Graphics.prototype as Loose, 'circle', nothing);
    patch(cc.Graphics.prototype as Loose, 'stroke', nothing);
    patch(cc.UITransform.prototype as Loose, 'setAnchorPoint', nothing);
    try { await run(cc); } finally { undo.reverse().forEach((f) => f()); }
}

const popupView = (key: string): UiPopupView => ({ key, size: 'small', title: { literal: key }, close: { corner: true, mask: true } });

/** 依名字找同父層的索引（找不到回 -1） */
const indexOf = (parent: Loose, name: string): number => (parent.children as Loose[]).findIndex((c) => c.name === name);

/** 底層清單與彈窗模組（同一份 require，避免測試之間模組狀態不同） */
const loadKit = (): Loose => require('../assets/scripts/ui/kit/UiPopup') as Loose;

const newHost = (cc: Loose): Loose => {
    const host = new cc.Node('LobbyHost');
    host.addComponent(cc.UITransform).setContentSize(1080, 2338);
    return host;
};

export function createUiPopupStaysOnTopSuite(): TestSuite {
    const suite = new TestSuite('UiPopupStaysOnTop');

    // 每一項底層節點各一案：後掛上蓋住彈窗時，彈窗要提到它之上
    for (const name of loadKit().HALL_BASE_LAYER_NODES as string[]) {
        suite.test(`底層 ${name} 後掛上時，顯示中的彈窗會提到它之上`, () => withTree((cc) => {
            const kit = loadKit();
            const host = newHost(cc);
            const popup = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
            const base = new cc.Node(name);
            base.parent = host;
            assert.isTrue(indexOf(host, popup.node.name) > indexOf(host, name), `彈窗應在 ${name} 之上`);
            popup.destroy();
            assert.equals<number>(-1, indexOf(host, 'UiPopup:ami_bag'), '關閉後彈窗節點應移除');
        }));
    }

    suite.test('底層無事件提前（setSiblingIndex）：下一幀把彈窗拉回底層之上，關閉後解除每幀檢查', () => withTree((cc) => {
        const kit = loadKit();
        const frames: Array<() => void> = [];
        const oldDirector = cc.director;
        cc.director = {
            on: (_event: unknown, fn: () => void) => { frames.push(fn); },
            off: (_event: unknown, fn: () => void) => { const i = frames.indexOf(fn); if (i >= 0) frames.splice(i, 1); },
            once: () => undefined,
        };
        try {
            const host = newHost(cc);
            const popup = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
            const base = new cc.Node('LobbyHallHost');
            base.parent = host;
            base.setSiblingIndex(host.children.length - 1);
            assert.isTrue(indexOf(host, 'LobbyHallHost') > indexOf(host, popup.node.name), '前置條件：底層應已被無事件提前');
            for (const fn of [...frames]) fn();
            assert.isTrue(indexOf(host, popup.node.name) > indexOf(host, 'LobbyHallHost'), '下一幀後彈窗應回到底層之上');
            popup.destroy();
            assert.equals<number>(0, frames.length, '關閉後應解除每幀檢查');
        } finally {
            cc.director = oldDirector;
        }
    }));

    suite.test('子畫面與確認框開在彈窗之上：彈窗不搶，子畫面仍在最上', () => withTree((cc) => {
        const kit = loadKit();
        const host = newHost(cc);
        const popup = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
        const sub = new cc.Node('SortieSetupHost');
        sub.parent = host;
        const confirm = new cc.Node('ConfirmModal:behead');
        confirm.parent = host;
        assert.isTrue(indexOf(host, popup.node.name) < indexOf(host, 'SortieSetupHost'), '子畫面應在彈窗之上');
        assert.isTrue(indexOf(host, 'SortieSetupHost') < indexOf(host, 'ConfirmModal:behead'), '確認框次序不變');
        assert.equals<number>(host.children.length - 1, indexOf(host, 'ConfirmModal:behead'), '確認框應仍在最上');
        popup.destroy();
    }));

    suite.test('底層之上的子畫面不被彈窗蓋過：彈窗只提到底層之上，子畫面仍最上', () => withTree((cc) => {
        const kit = loadKit();
        const host = newHost(cc);
        const popup = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
        const base = new cc.Node('LobbyHallHost');
        base.parent = host;
        const sub = new cc.Node('SortieSetupHost');
        sub.parent = host;
        assert.isTrue(indexOf(host, 'LobbyHallHost') < indexOf(host, popup.node.name), '彈窗應在底層之上');
        assert.equals<number>(host.children.length - 1, indexOf(host, 'SortieSetupHost'), '子畫面仍應在最上');
        popup.destroy();
    }));

    suite.test('後開的彈窗在上、先開的在下，兩者都在底層之上', () => withTree((cc) => {
        const kit = loadKit();
        const host = newHost(cc);
        const first = kit.mountUiPopup(host, popupView('season_report'), () => undefined);
        const second = kit.mountUiPopup(host, popupView('red_face_letter'), () => undefined);
        const base = new cc.Node('LobbyHallHost');
        base.parent = host;
        const a = indexOf(host, first.node.name);
        const b = indexOf(host, second.node.name);
        const l = indexOf(host, 'LobbyHallHost');
        assert.isTrue(l < a && a < b, `順序應為底層 < 先開 < 後開，實際 ${l} ${a} ${b}`);
        first.destroy();
        second.destroy();
    }));

    suite.test('教學框與系統層仍壓在彈窗之上（底層蓋住時一併提上來）', () => withTree((cc) => {
        const kit = loadKit();
        const host = newHost(cc);
        const popup = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
        const tutorial = new cc.Node('OnboardingTutorialHost');
        tutorial.parent = host;
        const cover = new cc.Node('RotationCover');
        cover.parent = host;
        const base = new cc.Node('LobbyHallHost');
        base.parent = host;
        const p = indexOf(host, popup.node.name);
        assert.isTrue(p < indexOf(host, 'OnboardingTutorialHost'), '教學框應在彈窗之上');
        assert.isTrue(p < indexOf(host, 'RotationCover'), '轉向遮罩應在彈窗之上');
        assert.isTrue(indexOf(host, 'LobbyHallHost') < p, '彈窗應在底層之上');
        popup.destroy();
    }));

    suite.test('同鍵再開：底層蓋住時提回；只有子畫面在上時不搶', () => withTree((cc) => {
        const kit = loadKit();
        const host = newHost(cc);
        const popup = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
        const base = new cc.Node('LobbyHallHost');
        base.parent = host;
        base.setSiblingIndex(host.children.length - 1);
        const again = kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
        assert.isTrue(again === popup, '同鍵應回傳原本那個');
        assert.isTrue(indexOf(host, popup.node.name) > indexOf(host, 'LobbyHallHost'), '再開一次後彈窗應回到底層之上');
        const sub = new cc.Node('SortieSetupHost');
        sub.parent = host;
        kit.mountUiPopup(host, popupView('ami_bag'), () => undefined);
        assert.isTrue(indexOf(host, 'SortieSetupHost') > indexOf(host, popup.node.name), '只有子畫面在上時，再開不應搶到子畫面之上');
        popup.destroy();
    }));

    return suite;
}

if (require.main === module) {
    void createUiPopupStaysOnTopSuite().run().then((results) => {
        for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.caseName}`);
        const failed = results.filter((r) => !r.passed).length;
        console.log(`${results.length - failed}/${results.length} passed`);
        if (failed > 0) process.exitCode = 1;
    });
}
