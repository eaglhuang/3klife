/**
 * UnitBodyLayer.test.ts — 戰場部隊兵身共用層（降繪製次數）
 * 建立、移動（同層內重排）、移除單位後，uiRoot 下的各層節點數與順序要正確：
 * 地面層 → UnitBodyLayer（兵身）→ UnitHudRoot（血條、徽章、文字）→ 其他節點。
 */
import * as fs from 'fs';
import * as path from 'path';
import { Node } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { ensureUnitBodyLayer, UNIT_BODY_LAYER_NAME } from '../assets/scripts/battle/views/UnitBodyLayer';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

/** 測試用 cc stub 的 Node 沒有兄弟排序；這裡補上最小行為（樹狀、排序、名稱查找），測完還原 */
function withSiblingApi(fn: () => void): void {
    const proto = (Node as unknown as { prototype: Record<string, unknown> }).prototype;
    const saved: Array<[string, PropertyDescriptor | undefined]> = [];
    const put = (k: string, d: PropertyDescriptor): void => {
        saved.push([k, Object.getOwnPropertyDescriptor(proto, k)]);
        Object.defineProperty(proto, k, { ...d, configurable: true });
    };
    const def = (k: string, v: unknown): void => put(k, { value: v, writable: true });
    def('addChild', function (this: any, c: any) {
        if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1);
        c.parent = this; this.children.push(c);
    });
    def('destroy', function (this: any) {
        if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null; this._destroyed = true; return true;
    });
    def('getChildByName', function (this: any, name: string) { return this.children.find((c: any) => c.name === name) ?? null; });
    def('getSiblingIndex', function (this: any) { return this.parent ? this.parent.children.indexOf(this) : 0; });
    def('setSiblingIndex', function (this: any, idx: number) {
        if (!this.parent) return;
        const list = this.parent.children;
        list.splice(list.indexOf(this), 1);
        list.splice(Math.max(0, Math.min(idx, list.length)), 0, this);
    });
    put('isValid', { get: function (this: any) { return !this._destroyed; }, set: () => { /* 測試不寫入 */ } });
    try { fn(); } finally {
        for (const [k, d] of saved.reverse()) { if (d) Object.defineProperty(proto, k, d); else delete (proto as any)[k]; }
    }
}

const names = (n: Node): string[] => (n as unknown as { children: Node[] }).children.map(c => c.name);

export function createUnitBodyLayerSuite(): TestSuite {
    const suite = new TestSuite('UnitBodyLayer (戰場兵身共用層 降繪製次數)');

    suite.test('建立：同一個 uiRoot 只建一層，重複取得回同一節點', () => withSiblingApi(() => {
        const root = new Node('UnitOverlayRoot');
        const a = ensureUnitBodyLayer(root);
        const b = ensureUnitBodyLayer(root);
        assert.isTrue(a === b);
        assert.equals(1, names(root).filter(n => n === UNIT_BODY_LAYER_NAME).length);
        assert.isTrue(a.parent === root);
    }));

    suite.test('層序：兵身層排在 HUD 之下；先有 HUD 再補兵身層，兵身層也會退到 HUD 之下', () => withSiblingApi(() => {
        const root = new Node('UnitOverlayRoot');
        const effect = new Node('Effect');
        root.addChild(effect);
        const hud = new Node('UnitHudRoot');
        root.addChild(hud);
        hud.setSiblingIndex(0);
        const body = ensureUnitBodyLayer(root, 1, hud);
        assert.isTrue(body.getSiblingIndex() < hud.getSiblingIndex());
        assert.equals(UNIT_BODY_LAYER_NAME, names(root)[0]);
        assert.equals('UnitHudRoot', names(root)[1]);
        assert.equals('Effect', names(root)[2]);
    }));

    suite.test('建立單位：兵身節點都掛在兵身層底下，中間不夾其他層節點', () => withSiblingApi(() => {
        const root = new Node('UnitOverlayRoot');
        const hud = new Node('UnitHudRoot');
        root.addChild(hud);
        const body = ensureUnitBodyLayer(root, 1, hud);
        for (const id of ['a', 'b', 'c']) body.addChild(new Node(`SpineUnit_${id}`));
        assert.equals(3, body.children.length);
        assert.equals('UnitHudRoot', names(root)[root.children.length - 1]);
        assert.equals(0, names(root).findIndex(n => n === UNIT_BODY_LAYER_NAME));
        assert.equals(1, names(root).findIndex(n => n === 'UnitHudRoot'));
    }));

    suite.test('移動：同層內重排後順序照新的排序，層節點數不變', () => withSiblingApi(() => {
        const root = new Node('UnitOverlayRoot');
        const hud = new Node('UnitHudRoot');
        root.addChild(hud);
        const body = ensureUnitBodyLayer(root, 1, hud);
        const a = new Node('SpineUnit_a');
        const b = new Node('SpineUnit_b');
        body.addChild(a); body.addChild(b);
        b.setSiblingIndex(0);
        assert.equals('SpineUnit_b', names(body)[0]);
        assert.equals('SpineUnit_a', names(body)[1]);
        assert.equals(2, names(root).length);
        assert.equals(UNIT_BODY_LAYER_NAME, names(root)[0]);
    }));

    suite.test('移除：單位節點銷毀後兵身層只少一個子節點，其餘順序不變', () => withSiblingApi(() => {
        const root = new Node('UnitOverlayRoot');
        const hud = new Node('UnitHudRoot');
        root.addChild(hud);
        const body = ensureUnitBodyLayer(root, 1, hud);
        const a = new Node('SpineUnit_a');
        const b = new Node('SpineUnit_b');
        const c = new Node('SpineUnit_c');
        body.addChild(a); body.addChild(b); body.addChild(c);
        b.destroy();
        assert.equals(2, body.children.length);
        assert.equals('SpineUnit_a', names(body)[0]);
        assert.equals('SpineUnit_c', names(body)[1]);
        assert.equals('UnitHudRoot', names(root)[1]);
    }));

    suite.test('接線：UnitRenderer 把兵身層接到 SpineUnitOverlay，地面層仍釘在最底', () => {
        const renderer = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(renderer.includes('this.spineUnits.setBodyParent(() => this.ensureBodyLayerNode());'));
        const spine = read('assets/scripts/battle/views/SpineGeneralOverlay.ts');
        // 地面層仍以 getParent()（uiRoot）為準釘底；兵身節點改掛 spineParent()
        assert.isTrue(spine.includes('const parent = this.spineParent();'));
        assert.isTrue(spine.includes('const body = this.bodyParent();'));
    });

    return suite;
}
