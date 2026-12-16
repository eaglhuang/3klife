/**
 * 安全收尾：換場景時節點先被銷毀，dispose 不能丟錯，其餘清理照做，重複呼叫也安全
 *（線上版換季後出戰進不了戰場：SeasonShowLayer.dispose 讀 Graphics.node.isValid 時 node 已是 null）。
 */
import { assert, TestSuite } from '../TestRunner';
import { destroyAlive, isAlive, runAllSafely } from '../../assets/scripts/core/world/SafeTeardown';

class FakeNode {
    public isValid = true;
    public destroyed = 0;
    public active = true;
    public destroy(): void {
        this.destroyed++;
        this.isValid = false;
    }
}

/** 仿 SeasonShowLayer：Graphics 元件的 node 在元件被銷毀後是 null */
class FakeLayer {
    public readonly heads = new FakeNode();
    public readonly ui = new FakeNode();
    public marker: { node: FakeNode | null; isValid: boolean };
    public fx: { node: FakeNode | null; isValid: boolean };
    public runner: object | null = {};
    public released = 0;
    private _destroyed = false;

    public constructor() {
        this.marker = { node: new FakeNode(), isValid: true };
        this.fx = { node: new FakeNode(), isValid: true };
    }

    public stop(): void {
        runAllSafely([
            () => { this.released++; },
            () => { if (isAlive(this.marker) && isAlive(this.marker.node)) this.marker.node.active = false; },
            () => { if (isAlive(this.ui)) this.ui.active = false; },
        ]);
        this.runner = null;
    }

    public dispose(): void {
        if (this._destroyed) return;
        this._destroyed = true;
        this.stop();
        destroyAlive([this.heads, this.marker?.node, this.fx?.node, this.ui]);
    }
}

export function createSafeTeardownSuite(): TestSuite {
    const suite = new TestSuite('SafeTeardown');

    suite.test('元件 node 已是 null（引擎先銷毀）：dispose 不丟錯，_runner 照樣清掉', () => {
        const l = new FakeLayer();
        l.marker.node = null;
        l.marker.isValid = false;
        l.fx.node = null;
        l.ui.isValid = false;
        l.dispose();
        assert.isTrue(l.runner === null, 'runner 清掉');
        assert.equals(1, l.released, 'Q 頭歸還有執行');
        assert.equals(1, l.heads.destroyed, '還活著的節點照常銷毀');
    });

    suite.test('節點全部先銷毀再 dispose：不丟錯、不重複銷毀', () => {
        const l = new FakeLayer();
        [l.heads, l.ui, l.marker.node as FakeNode, l.fx.node as FakeNode].forEach((n) => n.destroy());
        l.dispose();
        assert.equals(1, l.heads.destroyed);
        assert.equals(1, l.ui.destroyed);
    });

    suite.test('重複呼叫 dispose 安全；正常情況每個節點只銷毀一次', () => {
        const l = new FakeLayer();
        l.dispose();
        l.dispose();
        assert.equals(1, l.heads.destroyed);
        assert.equals(1, (l.fx.node as FakeNode).destroyed);
    });

    suite.test('runAllSafely：某步丟例外，後面的步驟照跑，回傳吞掉的數量', () => {
        const ran: number[] = [];
        const swallowed = runAllSafely([() => ran.push(1), () => { throw new TypeError('x'); }, () => ran.push(3)]);
        assert.equals(1, swallowed);
        assert.equals('1,3', ran.join(','));
    });

    suite.test('isAlive／destroyAlive：null、undefined、isValid=false 都略過', () => {
        const a = new FakeNode();
        const b = new FakeNode();
        b.isValid = false;
        assert.isFalse(isAlive(null));
        assert.isFalse(isAlive(undefined));
        assert.isFalse(isAlive(b));
        assert.isTrue(isAlive(a));
        assert.equals(1, destroyAlive([a, b, null, undefined]));
    });

    return suite;
}
