/**
 * LifeWalkSheetFigure — 生活圈武將走路格圖轉接（大街）
 * 有格圖掛上（head 隱藏、影子保留）、無格圖／載入失敗退回、走停與朝向切換、身高與影子、銷毀還原。
 */
import { Graphics, Node, SpriteFrame, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { QHeadView } from '../assets/scripts/shared/presentation/anim/cocos/QAnimCocosView';
import { loadWalkSheetTexture, releaseWalkSheetTextures } from '../assets/scripts/shared/presentation/anim/cocos/WalkSheetView';
import { findWalkSheet, isValidWalkSheet, type WalkSheetConfig, type WalkSheetManifest } from '../assets/scripts/shared/presentation/anim/WalkSheetModel';
import { LifeWalkSheetFigure } from '../assets/scripts/ui/life/cocos/LifeWalkSheetFigure';

const GUAN: WalkSheetConfig = {
    image: 'life/walk/guan_yu_walk_sheet/texture',
    cellW: 200, cellH: 300, cols: 5, footY: 296, centerX: 100, bodyH: 256,
    clips: { idle: { start: 0, count: 6, fps: 3 }, walk: { start: 6, count: 8, fps: 6.67 } },
};

const MANIFEST: WalkSheetManifest = { version: 1, sheets: { guan_yu: GUAN } };

/** 測試用貼圖：只要是物件就行（WalkSheetView 只存引用、設給 SpriteFrame） */
const FAKE_TEX = {} as never;

/**
 * 測試用 cc stub 的 Node 只有欄位，沒有樹狀與縮放 API；這裡暫時補上最小行為，跑完還原，不影響其他測試。
 */
function withNodeApi(fn: () => void): void {
    const proto = (Node as unknown as { prototype: Record<string, unknown> }).prototype;
    const saved = new Map<string, PropertyDescriptor | undefined>();
    const def = (k: string, d: PropertyDescriptor): void => {
        saved.set(k, Object.getOwnPropertyDescriptor(proto, k));
        Object.defineProperty(proto, k, { configurable: true, ...d });
    };
    def('addChild', { value: function (this: any, c: any) { c.parent = this; this.children.push(c); } });
    def('removeFromParent', { value: function (this: any) {
        if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null;
    } });
    def('destroy', { value: function (this: any) {
        if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null; this._destroyed = true; return true;
    } });
    def('setPosition', { value: function (this: any, x: number, y: number, z: number) { this._pos = { x, y, z }; } });
    def('setScale', { value: function (this: any, x: number, y: number, z: number) { this._scale = { x, y, z }; } });
    def('isValid', { get: function (this: any) { return !this._destroyed; } });
    def('scale', { get: function (this: any) { return this._scale ?? { x: 1, y: 1, z: 1 }; } });
    const gproto = (Graphics as unknown as { prototype: Record<string, unknown> }).prototype;
    const uproto = (UITransform as unknown as { prototype: Record<string, unknown> }).prototype;
    const addedG: string[] = [];
    for (const m of ['ellipse', 'circle', 'roundRect', 'moveTo', 'lineTo', 'close', 'stroke', 'clear']) {
        if (!(m in gproto)) { gproto[m] = function () { /* stub */ }; addedG.push(m); }
    }
    const sfproto = (SpriteFrame as unknown as { prototype: Record<string, unknown> }).prototype;
    const addedS = !('destroy' in sfproto);
    if (addedS) sfproto.destroy = function () { /* stub */ };
    const addedU: string[] = [];
    if (!('setAnchorPoint' in uproto)) { uproto.setAnchorPoint = function () { /* stub */ }; addedU.push('setAnchorPoint'); }
    try { fn(); } finally {
        for (const [k, d] of saved) { if (d) Object.defineProperty(proto, k, d); else delete proto[k]; }
        for (const m of addedG) delete gproto[m];
        for (const m of addedU) delete uproto[m];
        if (addedS) delete sfproto.destroy;
    }
}

function countWalkNodes(view: QHeadView): number {
    return view.root.children.filter((c) => c.name === 'WalkSheet').length;
}

export function createLifeWalkSheetFigureSuite(): TestSuite {
    const suite = new TestSuite('LifeWalkSheetFigure (生活圈走路格圖轉接)');
    const nodeTest = (name: string, fn: () => void): void => { suite.test(name, () => withNodeApi(fn)); };

    nodeTest('有格圖：掛上後 head 隱藏、根節點下多一個格圖節點、影子保留', () => {
        const view = new QHeadView();
        const shadowBefore = view.root.children.indexOf(view.shadow);
        const fig = LifeWalkSheetFigure.attach(view, FAKE_TEX, GUAN, 150);
        assert.isFalse(view.head.active, 'head 應隱藏');
        assert.equals(1, countWalkNodes(view));
        assert.equals(shadowBefore, view.root.children.indexOf(view.shadow), '影子位置不變');
        assert.equals('idle', fig.currentMotion);
        assert.equals(1, fig.currentFacing);
        fig.destroy();
    });

    suite.test('無格圖：查不到或設定不合法就回 null，呼叫端退回全身圖', () => {
        assert.equals(null, findWalkSheet(MANIFEST, 'zhang_fei'), '沒有設定的武將');
        assert.equals(null, findWalkSheet(null, 'guan_yu'), '沒有清單');
        const bad = { ...GUAN, cols: 0 };
        assert.isFalse(isValidWalkSheet(bad), '欄數 0 不合法');
        assert.equals(null, findWalkSheet({ version: 1, sheets: { guan_yu: bad } }, 'guan_yu'), '不合法設定不用');
        assert.isTrue(findWalkSheet(MANIFEST, 'guan-yu') === GUAN, '連字號與底線視為相同');
    });

    suite.test('載入失敗：載不到的格圖回 null，且不快取（下次還會再試）', async () => {
        const cfg = { ...GUAN, image: 'life/walk/no_such_sheet/texture' };
        assert.equals(null, await loadWalkSheetTexture(cfg));
        assert.equals(null, await loadWalkSheetTexture(cfg));
        releaseWalkSheetTextures();
    });

    nodeTest('走停與朝向：有位移才走，停下回 idle；往左翻向、往右翻回', () => {
        const view = new QHeadView();
        const fig = LifeWalkSheetFigure.attach(view, FAKE_TEX, GUAN, 150);
        fig.follow(0, 0, 150, 0.016); // 第一幀只記位置
        assert.equals('idle', fig.currentMotion);
        fig.follow(5, 0, 150, 0.016);
        assert.equals('walk', fig.currentMotion);
        assert.equals(1, fig.currentFacing);
        fig.follow(-5, 0, 150, 0.016);
        assert.equals('walk', fig.currentMotion);
        assert.equals(-1, fig.currentFacing, '往左走要翻向');
        fig.follow(-5, 0, 150, 0.016);
        assert.equals('idle', fig.currentMotion, '停下要換 idle');
        assert.equals(-1, fig.currentFacing, '停下不改朝向');
        fig.follow(10, 0, 150, 0.016);
        assert.equals(1, fig.currentFacing);
        fig.destroy();
    });

    nodeTest('身高與影子：依身高縮放影子，0 或負數身高忽略', () => {
        const view = new QHeadView();
        const fig = LifeWalkSheetFigure.attach(view, FAKE_TEX, GUAN, 150);
        fig.follow(0, 0, 200, 0.016);
        const k = (200 * 0.24) / 26;
        assert.isTrue(Math.abs(view.shadow.scale.x - k) < 1e-6, `影子倍率應為 ${k}，實際 ${view.shadow.scale.x}`);
        fig.follow(0, 0, 0, 0.016);
        fig.follow(0, 0, -3, 0.016);
        assert.isTrue(Math.abs(view.shadow.scale.x - k) < 1e-6, '0 或負數身高不改影子');
        fig.destroy();
    });

    nodeTest('銷毀：head 還原、格圖節點拆掉、重複呼叫與銷毀後的更新都無效', () => {
        const view = new QHeadView();
        const fig = LifeWalkSheetFigure.attach(view, FAKE_TEX, GUAN, 150);
        fig.follow(0, 0, 150, 0.016);
        fig.follow(4, 0, 150, 0.016);
        fig.destroy();
        assert.isTrue(view.head.active, 'head 要還原，池裡的頭下次可用全身圖');
        assert.equals(0, countWalkNodes(view), '格圖節點要拆掉');
        assert.isTrue(fig.isDestroyed);
        fig.follow(-9, 0, 150, 0.016);
        fig.setMotion('idle');
        fig.setFacing(-1);
        assert.equals('walk', fig.currentMotion, '銷毀後不再改動作');
        assert.equals(1, fig.currentFacing, '銷毀後不再改朝向');
        fig.destroy(); // 第二次不應丟例外
    });

    return suite;
}
