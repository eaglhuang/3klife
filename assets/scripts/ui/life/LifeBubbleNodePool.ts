/**
 * LifeBubbleNodePool — 大街頭上泡泡的節點池（引擎中立、有上限，照 QActorPool 的借還寫法）。
 *
 * - take：借一個；閒置的先用，沒有才 factory 新建；已借滿 max 回 null（呼叫端不顯示這一則）。
 * - give：還一個；只收「借出中」的，還過一次就不再收（不會同一節點進池兩次）；
 *         已失效（武將節點已銷毀）的不進閒置，避免之後借到死節點。
 * - 還池時呼叫 reset，把字、大小、透明度、計時、事件等狀態清回預設。
 *
 * 不碰 cc，單測直接用假節點驗證「反覆借還，建立數不增加」。
 */
export interface PoolableNode {
    readonly isValid: boolean;
}

export class LifeBubbleNodePool<N extends PoolableNode> {
    private readonly free: N[] = [];
    private readonly lent = new Set<N>();
    private made = 0;

    constructor(
        private readonly factory: () => N,
        private readonly max: number,
        private readonly reset: (node: N) => void,
    ) {}

    /** 借一個；已借滿回 null */
    take(): N | null {
        if (this.lent.size >= this.max) return null;
        let node: N | undefined;
        while (!node && this.free.length > 0) {
            const cand = this.free.pop()!;
            if (cand.isValid) node = cand;
        }
        if (!node) {
            node = this.factory();
            this.made++;
        }
        this.lent.add(node);
        return node;
    }

    /** 還一個；不是借出中的（含重複還）回 false */
    give(node: N): boolean {
        if (!this.lent.delete(node)) return false;
        if (node.isValid) {
            this.reset(node);
            this.free.push(node);
        }
        return true;
    }

    /** 這個節點是不是池借出的（還沒還） */
    isLent(node: N): boolean {
        return this.lent.has(node);
    }

    /** 目前借出中的節點（複製成陣列，方便邊走邊還） */
    lentNodes(): N[] {
        const out: N[] = [];
        this.lent.forEach((n) => out.push(n));
        return out;
    }

    /** 閒置節點全部交給 dispose 處理後清空（離開大街時用） */
    drainFree(dispose: (node: N) => void): void {
        while (this.free.length > 0) dispose(this.free.pop()!);
    }

    stats(): { created: number; inUse: number; free: number } {
        return { created: this.made, inUse: this.lent.size, free: this.free.length };
    }
}
