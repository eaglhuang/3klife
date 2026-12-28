/**
 * TallyCardPainterRelease.test.ts — 虎符卡面畫法（paintTallyCard）的借用歸還測試。
 * 驗證：同一張卡重畫多次，借用筆數不會越積越多；後到的舊畫法與已銷毀節點的圖不寫入、並歸還；
 * 同時觸發兩次畫（後一次蓋掉前一次）不漏還。
 * 測試內只替換 ServiceLoader.instance 與 cc 節點／繪圖方法，結束時全部還原。
 */
import { Graphics, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';

interface FakeLease { asset: { path: string; texture: object; rect: unknown; originalSize: unknown }; path: string; release(): void }
interface PendingLoad { path: string; ok(): void; fail(): void }

function fakeHub() {
    const pending: PendingLoad[] = [];
    const st = { outstanding: 0 };
    const scope = (name: string) => {
        const held = new Set<FakeLease>();
        let disposed = false;
        return {
            name,
            get disposed() { return disposed; },
            load(path: string): Promise<FakeLease | null> {
                if (disposed) return Promise.resolve(null);
                return new Promise<FakeLease | null>((resolve, reject) => pending.push({
                    path,
                    ok: () => {
                        if (disposed) { resolve(null); return; }
                        let done = false;
                        const asset = { path, texture: {}, rect: { x: 0, y: 0, width: 64, height: 64 }, originalSize: { width: 64, height: 64 } };
                        const lease: FakeLease = { asset, path, release: () => {
                            if (done) return;
                            done = true; held.delete(lease); st.outstanding--;
                        } };
                        held.add(lease); st.outstanding++;
                        resolve(lease);
                    },
                    fail: () => reject(new Error(`fail ${path}`)),
                }));
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                for (const l of [...held]) l.release();
            },
        };
    };
    const wait = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) await Promise.resolve(); };
    /** 讓已排隊的載入全部完成（依排隊順序），再讓後續 then 鏈跑完 */
    const flush = async (): Promise<void> => {
        await wait(30);
        pending.splice(0).forEach((p) => p.ok());
        await wait(30);
    };
    return { resource: { scope, loadSpriteFrame: async () => null, loadJson: async () => THEME }, pending, st, flush };
}

const THEME = require('../assets/resources/ui-spec/tiger-tally-card-theme.json');

/** 測試用 cc 節點／繪圖方法補上（只補不存在的；回傳的函式把補過的拿掉） */
function patchStubNodes(): () => void {
    const added: Array<[Record<string, unknown>, string]> = [];
    const nodeProto = Object.getPrototypeOf(new Node('probe')) as Record<string, unknown>;
    const nodeDefs: Record<string, unknown> = {
        addChild(this: { children: Node[] }, child: { parent: unknown }) { child.parent = this; this.children.push(child as unknown as Node); },
        setPosition() { /* no-op */ },
        setScale() { /* no-op */ },
        setSiblingIndex() { /* no-op */ },
    };
    for (const [key, value] of Object.entries(nodeDefs)) if (!(key in nodeProto)) { nodeProto[key] = value; added.push([nodeProto, key]); }
    const gProto = Object.getPrototypeOf(new Graphics()) as Record<string, unknown>;
    for (const key of ['clear', 'stroke', 'roundRect', 'circle', 'ellipse', 'rect', 'fill']) {
        if (!(key in gProto)) { gProto[key] = () => undefined; added.push([gProto, key]); }
    }
    const { Widget, Color } = require('cc') as { Widget: { prototype: Record<string, unknown> }; Color: any };
    if (!('updateAlignment' in Widget.prototype)) { Widget.prototype.updateAlignment = () => undefined; added.push([Widget.prototype, 'updateAlignment']); }
    const addedWhite = !Color.WHITE;
    if (addedWhite) Color.WHITE = new Color(255, 255, 255, 255);
    const addedClone = !('clone' in Color.prototype);
    if (addedClone) Color.prototype.clone = function (this: { r: number; g: number; b: number; a: number }) { return new Color(this.r, this.g, this.b, this.a); };
    return () => {
        for (const [proto, key] of added) delete proto[key];
        if (addedWhite) delete Color.WHITE;
        if (addedClone) delete Color.prototype.clone;
    };
}

/** 一張有尺寸的卡節點（直式） */
function cardHost(): Node {
    const host = new Node('Card');
    host.addComponent(UITransform).setContentSize(224, 287);
    return host;
}

/** 直接呼叫畫法（模組用 require 取得，避免靜態匯入） */
const paintCard = (host: Node) => require('../assets/scripts/ui/components/TallyCardPainter').paintTallyCard(host, SOURCE, OPTIONS) as Promise<void>;

/** 排隊畫一次，等載入排好後一次放行，再等畫完 */
async function paintAndSettle(fake: ReturnType<typeof fakeHub>, host: Node): Promise<void> {
    const painting = paintCard(host);
    await fake.flush();
    await painting;
}

const SOURCE = { unitName: '步兵', unitType: 'infantry', rarity: 'R', cost: 3, stars: '★★', artResource: 'ui/tiger-tally/card-art/test/spriteFrame' } as never;
const OPTIONS = { font: 30 };

async function withFake<T>(run: (fake: ReturnType<typeof fakeHub>) => Promise<T>): Promise<T> {
    const holder = require('../assets/scripts/core/managers/ServiceLoader').ServiceLoader as { instance: unknown };
    const prev = holder.instance;
    const fake = fakeHub();
    holder.instance = { resource: fake.resource, i18n: { tr: (_k: string, d: string) => d, t: (k: string) => k } };
    const restore = patchStubNodes();
    try {
        return await run(fake);
    } finally {
        restore();
        holder.instance = prev;
    }
}

export function createTallyCardPainterReleaseSuite(): TestSuite {
    const suite = new TestSuite('虎符卡面畫法借用歸還');

    suite.test('同一張卡重畫 10 次，借用筆數維持在第一次畫完的水準（不累積）', async () => {
        await withFake(async (fake) => {
            const host = cardHost();
            await paintAndSettle(fake, host);
            const base = fake.st.outstanding;
            assert.isTrue(base > 0, '第一次畫完應有借用');
            for (let i = 0; i < 10; i++) {
                await paintAndSettle(fake, host);
                assert.equals(base, fake.st.outstanding, `第 ${i + 2} 次重畫後借用數應與第一次相同`);
            }
        });
    });

    suite.test('同時觸發兩次畫（後一次蓋掉前一次）：先到的舊畫法被作廢，不漏還', async () => {
        await withFake(async (fake) => {
            const host = cardHost();
            const first = paintCard(host);
            const second = paintCard(host);
            await fake.flush();
            await Promise.all([first, second]);
            const afterBoth = fake.st.outstanding;
            await paintAndSettle(fake, host);
            assert.equals(afterBoth, fake.st.outstanding, '兩次同時觸發後的借用數與單次重畫一致');
        });
    });

    suite.test('畫到一半節點已銷毀：晚到的圖不寫入，借用全部歸還', async () => {
        await withFake(async (fake) => {
            const host = cardHost();
            const painting = paintCard(host);
            await Promise.resolve();
            Object.defineProperty(host, 'isValid', { value: false, configurable: true });
            await fake.flush();
            await painting;
            assert.equals(0, fake.st.outstanding, '銷毀後不可留下借用');
            assert.equals(0, host.children.length, '不可在已銷毀的節點上建子節點');
        });
    });

    suite.test('畫完之後節點銷毀：最後一次借的圖要還', async () => {
        await withFake(async (fake) => {
            const host = cardHost();
            let onDestroyed: (() => void) | null = null;
            (host as unknown as { once: (type: string, cb: () => void) => void }).once = (type, cb) => { if (type === 'node-destroyed') onDestroyed = cb; };
            await paintAndSettle(fake, host);
            assert.isTrue(fake.st.outstanding > 0, '畫完應該還借著圖（測試前提）');
            assert.isTrue(!!onDestroyed, '應該掛上銷毀監聽');
            (onDestroyed as unknown as () => void)();
            assert.equals(0, fake.st.outstanding, '節點銷毀後不可留下借用');
        });
    });

    return suite;
}
