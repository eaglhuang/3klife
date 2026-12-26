/**
 * reopenGuard — 通用守門：一個畫面「開關」20 次，監聽／訂閱／自訂數量在第 5 次與第 20 次要一樣多。
 * 新畫面要納入：在 tests/ReopenGuard.test.ts 的 CASES 加一筆（name＋setup 回傳 cycle）。
 * 假節點與假事件匯流排，不去重（與引擎相同）；不等於真 Cocos。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export class ReopenProbe {
    private readonly _live: Array<{ owner: unknown; type: unknown; fn: unknown; target: unknown }> = [];
    private readonly _gauges: Array<[string, () => number]> = [];
    private readonly _restores: Array<() => void> = [];

    private _on(owner: unknown, type: unknown, fn: unknown, target?: unknown): () => void {
        const entry = { owner, type, fn, target };
        this._live.push(entry);
        return () => {
            const i = this._live.indexOf(entry);
            if (i >= 0) this._live.splice(i, 1);
        };
    }

    private _off(owner: unknown, type: unknown, fn: unknown, target?: unknown): void {
        for (let i = this._live.length - 1; i >= 0; i--) {
            const e = this._live[i];
            if (e.owner === owner && e.type === type && e.fn === fn && e.target === target) this._live.splice(i, 1);
        }
    }

    /** 假節點：on／off 會記帳；destroy 帶走自己身上的監聽；extra 放 getChildByName 之類 */
    public node(extra: Record<string, unknown> = {}): any {
        const node: any = {
            isValid: true,
            active: true,
            getComponent: () => ({ node }),
            addComponent: () => ({ node }),
            getChildByName: () => null,
            on: (type: unknown, fn: unknown, target?: unknown) => { this._on(node, type, fn, target); },
            off: (type: unknown, fn: unknown, target?: unknown) => { this._off(node, type, fn, target); },
            destroy: () => {
                node.isValid = false;
                for (let i = this._live.length - 1; i >= 0; i--) if (this._live[i].owner === node) this._live.splice(i, 1);
            },
            ...extra,
        };
        return node;
    }

    /** 換掉某個全域物件的方法（game.on／off、事件匯流排、onLocaleChanged…），跑完自動還原 */
    public patch(target: any, key: string, value: unknown): void {
        const own = Object.getOwnPropertyDescriptor(target, key);
        Object.defineProperty(target, key, { configurable: true, writable: true, value });
        this._restores.push(() => { if (own) Object.defineProperty(target, key, own); else delete target[key]; });
    }

    /** 事件匯流排：on 回傳退訂函式，off 也記帳 */
    public watchBus(bus: object): void {
        this.patch(bus, 'on', (type: unknown, fn: unknown, target?: unknown) => this._on(bus, type, fn, target));
        this.patch(bus, 'off', (type: unknown, fn: unknown, target?: unknown) => { this._off(bus, type, fn, target); });
    }

    /** 「訂閱函式回傳退訂」的介面，例如 i18n.onLocaleChanged */
    public watchSubscribe(target: object, method: string): void {
        this.patch(target, method, (fn: unknown) => this._on(target, method, fn));
    }

    /** 監聽以外也不可增加的數量（畫面棵數、陣列長度…） */
    public gauge(name: string, read: () => number): void {
        this._gauges.push([name, read]);
    }

    public snapshot(): string {
        return [`監聽 ${this._live.length}`, ...this._gauges.map(([name, read]) => `${name} ${read()}`)].join('、');
    }

    public restore(): void {
        for (const undo of this._restores.splice(0).reverse()) undo();
    }
}

export interface ReopenCase {
    name: string;
    /** 回傳「開一次再關一次」 */
    setup(probe: ReopenProbe): (round: number) => void | Promise<void>;
}

/** 開關 20 次，回傳第 5 次與第 20 次的帳 */
export async function runReopenCase(item: ReopenCase): Promise<{ fifth: string; twentieth: string }> {
    const probe = new ReopenProbe();
    let fifth = '';
    try {
        const cycle = item.setup(probe);
        for (let round = 1; round <= 20; round++) {
            await cycle(round);
            if (round === 5) fifth = probe.snapshot();
        }
        return { fifth, twentieth: probe.snapshot() };
    } finally {
        probe.restore();
    }
}
