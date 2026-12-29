/**
 * MountCardDualHost.test.ts — ?mount=1 大廳（有商隊）與大街（無商隊）同時掛著 attachMountCards 時：
 *   ① 同一張 notice 不可被兩個 host 各確認一次（不可扣兩次、給兩次）
 *   ② 第二個 host 的 notice 不可接到第一個 host 的確認答案
 *
 * uiConfirm 以 view.key 快取 pending（UiPopup.ts:199–200、231）。此處的 uiConfirm 替身照抄同一套快取語意，
 * 不開真的彈窗，只驗 MountCards 的 drain 邏輯。
 */
import { TestSuite, assert } from './TestRunner';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';

declare const require: (id: string) => any;
const req = (path: string): any => require(`../assets/scripts/${path}`);

const flush = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await new Promise<void>((r) => setTimeout(r, 0));
};

const caravan = (k: string, price: number): any => ({ kind: 'offer', source: 'caravan', k, offer: { row: { k, s: 0 }, price } });
const encounter = (k: string, food: number): any => ({ kind: 'offer', source: 'encounter', k, offer: { row: { k, s: 0 }, price: 0 }, food });
const host = (name: string): any => ({ name, isValid: true, activeInHierarchy: true });

interface Pending { k: string; key: string; resolve: (answer: string) => void }

interface Rig {
    queue: any[];
    shown: string[];
    open: Pending[];
    byKey: Map<string, { promise: Promise<string>; pending: Pending }>;
    takes: string[];
    spends: number[];
    restore: () => void;
}

function rig(queue: any[]): Rig {
    const ui = req('ui/kit/UiPopup');
    const l = req('core/managers/ServiceLoader').services();
    const origUi = ui.uiConfirm;
    const origSession = l.session;
    const g = globalThis as { location?: unknown };
    const origLocation = g.location;
    const r: Rig = {
        queue, shown: [], open: [], byKey: new Map(), takes: [], spends: [],
        restore: () => {
            ui.uiConfirm = origUi;
            l.session = origSession;
            delete l.api;
            g.location = origLocation;
            setPreviewUrlSwitches(false);
        },
    };
    const byKey = r.byKey;
    ui.uiConfirm = (_parent: any, view: any): Promise<string> => {
        r.shown.push(String(view.body?.args?.[0]));
        const hit = byKey.get(view.key);
        if (hit) return hit.promise; // 同鍵已開著：回舊 promise（同 UiPopup.ts:199–200）
        let resolve!: (answer: string) => void;
        const promise = new Promise<string>((res) => { resolve = res; });
        const pending: Pending = { k: String(view.body?.args?.[0]), key: view.key, resolve };
        byKey.set(view.key, { promise, pending });
        r.open.push(pending);
        return promise;
    };
    l.session = {
        peekMountNotice: (canPay: boolean) => r.queue.find((n) => canPay || n.source !== 'caravan'),
        dropMountNotice: (n: any) => { r.queue = r.queue.filter((x) => x !== n); },
        takeMountOffer: async (n: any) => { r.takes.push(n.k); return 'ok'; },
    };
    Object.defineProperty(l, 'api', {
        configurable: true,
        value: {
            cmd: async (name: string, args: any) => {
                if (name === 'wallet.spend') r.spends.push(args.amount);
                return { ok: true };
            },
        },
    });
    g.location = { search: '?mount=1' };
    setPreviewUrlSwitches(true);
    return r;
}

/** 按下第 i 張仍開著的卡（先從 open 拿掉，再 resolve，同 UiPopup.ts:231 的順序） */
function answer(r: Rig, i: number, result: string): void {
    const [p] = r.open.splice(i, 1);
    r.byKey.delete(p.key); // 彈窗關掉時才清快取（同 UiPopup.ts:231）
    p.resolve(result);
}

export function createMountCardDualHostSuite(): TestSuite {
    const attach = (): { attachMountCards: (h: any, onPaid?: () => void) => () => void } => req('ui/general-detail/MountCards');
    return new TestSuite('MountCardDualHost')
        .test('①（真實呼叫點）大廳先開一張不可用 host 的贈馬卡：大街後掛上時同一張不可再確認一次', async () => {
            const r = rig([encounter('horse-b', 2)]);
            const off: Array<() => void> = [];
            try {
                off.push(attach().attachMountCards(host('lobby'), () => {}));
                await flush();
                assert.equals(r.open.length, 1, '大廳應先開出一張卡');
                off.push(attach().attachMountCards(host('life')));
                await flush();
                answer(r, 0, 'confirm');
                await flush();
                assert.equals(r.takes.length, 1, `同一張 notice 被牽馬 ${r.takes.length} 次（應為 1）`);
            } finally {
                off.forEach((f) => f());
                r.restore();
            }
        })
        .test('①b（假設兩邊都能付款）商隊同一張：黃金只扣一次、只牽一次', async () => {
            const r = rig([caravan('horse-a', 100)]);
            const off: Array<() => void> = [];
            try {
                off.push(attach().attachMountCards(host('lobby'), () => {}));
                await flush();
                off.push(attach().attachMountCards(host('life2'), () => {}));
                await flush();
                answer(r, 0, 'confirm');
                await flush();
                assert.equals(r.spends.length, 1, `黃金扣了 ${r.spends.length} 次（應為 1）`);
                assert.equals(r.takes.length, 1, `牽馬 ${r.takes.length} 次（應為 1）`);
            } finally {
                off.forEach((f) => f());
                r.restore();
            }
        })
        .test('②大廳開商隊卡時大街掛上：大街的 notice 不可接到大廳卡的答案，須自己跳卡', async () => {
            const r = rig([caravan('horse-a', 100), encounter('horse-b', 2)]);
            const off: Array<() => void> = [];
            try {
                off.push(attach().attachMountCards(host('lobby'), () => {}));
                await flush();
                assert.equals(r.open.length, 1, '大廳應先開出商隊卡');
                off.push(attach().attachMountCards(host('life')));
                await flush();
                answer(r, 0, 'confirm');
                await flush();
                await flush();
                assert.equals(r.takes.join(','), 'horse-a', `大街的 horse-b 被 A 的答案接走了（takes=${r.takes.join(',')}）`);
                assert.isTrue(r.open.some((p) => p.k === 'horse-b'), '大街的 horse-b 應自己跳卡等答案');
            } finally {
                off.forEach((f) => f());
                r.restore();
            }
        });
}
