/**
 * ConfirmModalRotate.test.ts — 轉向後、重建前按了確認：回呼只算一次、窗不再冒出來（假節點，不等於真 Cocos）。
 * 假引擎照真引擎：destroy() 只排定銷毀，幀末才生效；isValid(x, true) 會把排定銷毀的也算無效。
 */
import { assert, TestSuite } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */
const cc = require('cc');

function withFakeEngine(body: (api: { parent: any; resize: () => void; frame: () => void; modal: () => any; click: () => void; endFrame: () => void }) => void): void {
    const proto = cc.Node.prototype;
    const resizers: Array<() => void> = [];
    const queue: Array<() => void> = [];
    const pending: any[] = [];
    // 原本沒有的屬性要刪掉、不是設成 undefined，否則後面的測試看到的假引擎會不一樣
    const touched: Array<[any, string, PropertyDescriptor | undefined]> = [
        ...['parent', 'isValid', 'setPosition', 'setSiblingIndex', 'setScale', 'destroy', 'removeFromParent'].map((k) => [proto, k] as const),
        ...['isValid', 'director', 'Director', 'view'].map((k) => [cc, k] as const),
        [cc.Button, 'Transition'] as const, [cc.Button, 'EventType'] as const,
    ].map(([target, key]) => [target, key, Object.getOwnPropertyDescriptor(target, key)]);
    const detach = (node: any): void => { const p = node._p; if (p) p.children = p.children.filter((c: any) => c !== node); node._p = null; };
    Object.defineProperty(proto, 'parent', {
        configurable: true,
        get(this: any) { return this._p ?? null; },
        set(this: any, v: any) { detach(this); this._p = v; if (v) v.children.push(this); },
    });
    Object.defineProperty(proto, 'isValid', { configurable: true, get(this: any) { return !this._destroyed; }, set() { /* 由 _destroyed 決定 */ } });
    proto.setPosition = () => undefined;
    proto.setSiblingIndex = () => undefined;
    proto.setScale = () => undefined;
    proto.removeFromParent = function (this: any) { detach(this); };
    proto.destroy = function (this: any) { this._toDestroy = true; pending.push(this); };
    cc.isValid = (o: any, strict?: boolean) => !!o && !o._destroyed && !(strict && o._toDestroy);
    cc.Director = { EVENT_BEFORE_UPDATE: 'director_before_update' };
    cc.director = {
        once: (_e: string, fn: () => void) => { queue.push(fn); },
        off: (_e: string, fn: () => void) => { const i = queue.indexOf(fn); if (i >= 0) queue.splice(i, 1); },
    };
    cc.view = {
        on: (_e: string, fn: () => void) => { resizers.push(fn); },
        off: (_e: string, fn: () => void) => { const i = resizers.indexOf(fn); if (i >= 0) resizers.splice(i, 1); },
        getVisibleSize: () => ({ width: 1920, height: 1080 }), getScaleX: () => 1,
    };
    cc.Button.Transition = { NONE: 0 };
    cc.Button.EventType = { CLICK: 'click' };
    try {
        const parent = new cc.Node('canvas');
        const modal = (): any => parent.children.find((c: any) => !c._toDestroy) ?? null;
        body({
            parent,
            modal,
            resize: () => { resizers.slice().forEach((fn) => fn()); },
            frame: () => { queue.splice(0).forEach((fn) => fn()); },
            click: () => { modal().children.find((c: any) => c.name === 'Panel').getChildByName('Button0').emit('click'); },
            endFrame: () => {
                pending.splice(0).forEach((node) => { node._destroyed = true; node.emit('node-destroyed'); detach(node); });
            },
        });
    } finally {
        for (const [target, key, descriptor] of touched) {
            if (descriptor) Object.defineProperty(target, key, descriptor);
            else delete target[key];
        }
    }
}

export function createConfirmModalRotateSuite(): TestSuite {
    const suite = new TestSuite('ConfirmModalRotate');
    const open = (parent: any, clicked: () => void): void => {
        const { showConfirmModal } = require('../assets/scripts/ui/components/ConfirmModal');
        showConfirmModal(parent, { key: 'rotate', touch: true, title: '確認', body: '花費 100', buttons: [{ label: '確定', primary: true, onClick: clicked }] });
    };

    suite.test('轉向後、下一幀重建前按確認：回呼一次，窗不再出現', () => withFakeEngine((api) => {
        let calls = 0;
        open(api.parent, () => { calls += 1; });
        api.resize();
        api.click();
        api.frame();
        assert.equals(1, calls);
        assert.isTrue(api.modal() === null, '確認過的窗不可再冒出來');
        api.endFrame();
        api.resize();
        api.frame();
        assert.isTrue(api.modal() === null);
    }));

    suite.test('別處銷毀了窗（還沒到幀末）：排定的重建不再開', () => withFakeEngine((api) => {
        open(api.parent, () => undefined);
        api.resize();
        api.modal().destroy();
        api.frame();
        assert.isTrue(api.modal() === null);
    }));

    suite.test('沒按就轉向：下一幀只重建一次，按鈕照常只回呼一次', () => withFakeEngine((api) => {
        let calls = 0;
        open(api.parent, () => { calls += 1; });
        const first = api.modal();
        api.resize();
        api.resize();
        assert.isTrue(api.modal() === first);
        api.frame();
        api.endFrame();
        assert.isTrue(api.modal() !== null && api.modal() !== first);
        assert.equals(1, api.parent.children.length);
        api.click();
        assert.equals(1, calls);
    }));

    suite.test('沒開觸控版面的確認窗：轉向也重排，不替玩家按任何鈕', () => withFakeEngine((api) => {
        const { showConfirmModal } = require('../assets/scripts/ui/components/ConfirmModal');
        let calls = 0;
        showConfirmModal(api.parent, { key: 'plain', title: '確認', body: '放走俘虜', buttons: [{ label: '確定', primary: true, onClick: () => { calls += 1; } }] });
        const first = api.modal();
        api.resize();
        api.frame();
        api.endFrame();
        assert.isTrue(api.modal() !== null && api.modal() !== first, '轉向後要照新尺寸重建');
        assert.equals(1, api.parent.children.length);
        assert.equals(0, calls);
        api.click();
        assert.equals(1, calls);
    }));

    suite.test('靈酒確認窗轉向重建後按返回：收掉的是畫面上那一個', () => withFakeEngine((api) => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const { showConfirmModal } = require('../assets/scripts/ui/components/ConfirmModal');
        const scene = Object.create(LobbyScene.prototype);
        Object.defineProperty(scene, 'node', { value: api.parent });
        void scene._trackWineBondConfirm((done: (ok: boolean) => void) => showConfirmModal(api.parent, {
            key: 'wine', touch: true, title: '結義', body: '用靈酒', buttons: [{ label: '確定', onClick: () => done(true) }],
        }));
        api.resize();
        api.frame();
        api.endFrame();
        scene._cancelWineBond();
        api.endFrame();
        assert.isTrue(api.modal() === null, '取消後畫面上不可留著確認窗');
    }));

    return suite;
}
