/**
 * TallyDetailPortraitRelease.test.ts — 虎符詳情頁立繪借用的開關與晚到載入測試。
 * 驗證：開關 10 次後借用筆數回到起點；關閉後才到的圖不寫入、並歸還；重複關閉不漏還。
 * 測試內只替換 ServiceLoader.instance 與 cc 節點方法，結束時全部還原。
 */
import { Graphics, Node } from 'cc';
import { assert, TestSuite } from './TestRunner';

interface FakeLease { asset: { path: string; originalSize: { width: number; height: number } }; path: string; release(): void }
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
                        const lease: FakeLease = { asset: { path, originalSize: { width: 10, height: 10 } }, path, release: () => {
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
    const flush = async (): Promise<void> => {
        pending.splice(0).forEach((p) => p.ok());
        for (let i = 0; i < 10; i++) await Promise.resolve();
    };
    return { resource: { scope, loadSpriteFrame: async () => null, loadJson: async () => null }, pending, st, flush };
}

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
    const { Widget } = require('cc') as { Widget: { prototype: Record<string, unknown> } };
    if (!('updateAlignment' in Widget.prototype)) { Widget.prototype.updateAlignment = () => undefined; added.push([Widget.prototype, 'updateAlignment']); }
    // 漸層背景元件依賴引擎的繪製，測試只需要它「不出錯」：兩個設定方法換成空實作，結束時還原
    const gradient = require('../assets/scripts/ui/components/GradientBackground').GradientBackground.prototype as Record<string, unknown>;
    const saved: Array<[string, unknown]> = [];
    for (const key of ['setRadialGradient', 'setLinearGradient']) {
        saved.push([key, gradient[key]]);
        gradient[key] = () => undefined;
    }
    return () => {
        for (const [key, value] of saved) gradient[key] = value;
        for (const [proto, key] of added) delete proto[key];
    };
}

const CONTENT = { title: '甲', sub: '乙', stats: [], sections: [], lore: null };
const SIZE = { width: 1080, height: 1920 };

/** 找出 host 下的立繪 Sprite 目前的 spriteFrame（節點名 Art 底下的 Art） */
function artFrameOf(root: Node): unknown {
    const { Sprite } = require('cc') as { Sprite: new () => unknown };
    const find = (n: Node): Node | null => {
        if (n.name === 'Art' && n.getChildByName('Art')) return n.getChildByName('Art');
        for (const c of n.children) { const hit = find(c); if (hit) return hit; }
        return null;
    };
    const art = find(root);
    return art ? (art.getComponent(Sprite as never) as unknown as { spriteFrame: unknown }).spriteFrame : null;
}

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

export function createTallyDetailPortraitReleaseSuite(): TestSuite {
    const suite = new TestSuite('虎符詳情頁立繪借用歸還');
    const { TallyDetailPortraitPage } = require('../assets/scripts/ui/components/TallyDetailPortraitPage') as typeof import('../assets/scripts/ui/components/TallyDetailPortraitPage');
    const open = (parent: Node) => new TallyDetailPortraitPage(parent, SIZE, CONTENT, { art: ['ui/tiger-tally/card-art/x/spriteFrame'] }, () => undefined);

    suite.test('開關 10 次後借用筆數回到起點（0）', async () => {
        await withFake(async (fake) => {
            const parent = new Node('Host');
            for (let i = 0; i < 10; i++) {
                const page = open(parent);
                await fake.flush();
                assert.equals(1, fake.st.outstanding, `第 ${i + 1} 次開啟後應借 1 筆`);
                page.close();
                assert.equals(0, fake.st.outstanding, `第 ${i + 1} 次關閉後應歸零`);
            }
        });
    });

    suite.test('關閉後才到的立繪不寫入，並把這次借的還掉', async () => {
        await withFake(async (fake) => {
            const parent = new Node('Host');
            const page = open(parent);
            page.close();
            await fake.flush();
            assert.equals(0, fake.st.outstanding, '晚到的借用要歸還');
            assert.equals(null, artFrameOf(parent) as null, '不可寫入已關閉的畫面');
        });
    });

    suite.test('同時觸發兩次關閉（與晚到載入交錯）不漏還、也不重複還', async () => {
        await withFake(async (fake) => {
            const parent = new Node('Host');
            const page = open(parent);
            page.close();
            page.close();
            await fake.flush();
            assert.equals(0, fake.st.outstanding);
        });
    });

    return suite;
}
