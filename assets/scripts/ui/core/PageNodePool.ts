// @spec-source → docs/reports/pool-and-lease-audit.md「前置」：程式建的畫面節點共用池
/**
 * PageNodePool — 反覆出現又消失的畫面節點（泡泡、飄字）重用，不每次新建。
 * 取出時重置縮放與角度；歸還時停 tween、解觸控、摘下父節點；離開頁面 clear() 全部銷毀。
 */
import { Node, Tween, Vec3 } from 'cc';

export class PageNodePool {
    private _free: Node[] = [];
    private _live: Node[] = [];

    constructor(private readonly _factory: () => Node, private readonly _maxFree = 8) {}

    get liveCount(): number { return this._live.length; }
    get freeCount(): number { return this._free.length; }

    acquire(parent: Node): Node {
        // 掛在別人身上的節點可能已隨父節點銷毀
        this._live = this._live.filter((node) => node.isValid !== false);
        let node = this._free.pop();
        while (node && node.isValid === false) node = this._free.pop();
        node ??= this._factory();
        node.setScale(new Vec3(1, 1, 1));
        node.angle = 0;
        node.active = true;
        parent.addChild(node);
        this._live.push(node);
        return node;
    }

    owns(node: Node): boolean { return this._live.indexOf(node) >= 0; }

    release(node: Node): void {
        const at = this._live.indexOf(node);
        if (at < 0) return;
        this._live.splice(at, 1);
        if (node.isValid === false) return;
        Tween.stopAllByTarget(node);
        node.off?.(Node.EventType.TOUCH_START);
        node.off?.(Node.EventType.TOUCH_END);
        node.off?.(Node.EventType.TOUCH_CANCEL);
        node.removeFromParent();
        if (this._free.length >= this._maxFree) { node.destroy(); return; }
        node.active = false;
        this._free.push(node);
    }

    clear(): void {
        for (const node of this._live.splice(0).concat(this._free.splice(0))) {
            if (node.isValid === false) continue;
            Tween.stopAllByTarget(node);
            node.removeFromParent();
            node.destroy();
        }
    }
}
