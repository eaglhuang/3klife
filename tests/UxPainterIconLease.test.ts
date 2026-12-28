/**
 * UxPainterIconLease.test.ts — 學府圖示（UxPainter 的 icon 槽）借用與歸還的測試。
 * 驗證：開關 10 次後借用筆數歸零；關閉後才到的圖不寫入、並歸還；同槽連續觸發兩次不漏還。
 * 測試內只替換 ServiceLoader.instance 與 cc 節點方法，結束時全部還原。
 */
import { Graphics, Node } from 'cc';
import { assert, TestSuite } from './TestRunner';
import type { UxFrame, UxIcon } from '../assets/scripts/ui/coreux/UxDraw';

interface FakeLease { asset: { path: string }; path: string; release(): void }
interface PendingLoad { path: string; ok(): void; fail(): void }

function fakeHub() {
    const pending: PendingLoad[] = [];
    const st = { outstanding: 0, loads: 0 };
    const scope = (name: string) => {
        const held = new Set<FakeLease>();
        let disposed = false;
        return {
            name,
            get disposed() { return disposed; },
            load(path: string): Promise<FakeLease | null> {
                st.loads++;
                if (disposed) return Promise.resolve(null);
                return new Promise<FakeLease | null>((resolve, reject) => pending.push({
                    path,
                    ok: () => {
                        if (disposed) { resolve(null); return; }
                        let done = false;
                        const lease: FakeLease = { asset: { path }, path, release: () => {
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
    return { resource: { scope }, pending, st, flush };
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
    return () => { for (const [proto, key] of added) delete proto[key]; };
}

const FRAME: UxFrame = { portrait: false, scale: 1, w: 800, h: 600, safe: { x: 0, y: 0, w: 800, h: 600 } };
const icon = (key: string): UxIcon => ({ k: 'icon', x: 0, y: 0, w: 64, h: 64, group: 'stat', key });

/** 取第 i 個圖示槽的 Sprite 上目前的 spriteFrame */
function iconFrameOf(painter: { node: Node }, i: number): unknown {
    const { Sprite } = require('cc') as { Sprite: new () => unknown };
    const holder = painter.node.children.filter((c) => c.name === 'Icon')[i];
    const img = holder?.getChildByName('Img');
    return img ? (img.getComponent(Sprite as never) as unknown as { spriteFrame: unknown }).spriteFrame : undefined;
}

async function withFake<T>(run: (fake: ReturnType<typeof fakeHub>) => Promise<T>): Promise<T> {
    const holder = require('../assets/scripts/core/managers/ServiceLoader').ServiceLoader as { instance: unknown };
    const prev = holder.instance;
    const fake = fakeHub();
    holder.instance = { resource: fake.resource };
    const restore = patchStubNodes();
    try {
        return await run(fake);
    } finally {
        restore();
        holder.instance = prev;
    }
}

export function createUxPainterIconLeaseSuite(): TestSuite {
    const suite = new TestSuite('UxPainter 學府圖示借用歸還');
    const { UxPainter } = require('../assets/scripts/ui/coreux/UxPainter') as typeof import('../assets/scripts/ui/coreux/UxPainter');

    suite.test('開關 10 次後借用筆數回到起點（0）', async () => {
        await withFake(async (fake) => {
            const parent = new Node('Host');
            const painter = new UxPainter(parent, () => undefined);
            for (let i = 0; i < 10; i++) {
                painter.render(FRAME, [icon('str')]);
                await fake.flush();
                assert.equals(1, fake.st.outstanding, `第 ${i + 1} 次開啟後應借 1 筆`);
                painter.clear();
                assert.equals(0, fake.st.outstanding, `第 ${i + 1} 次關閉後應歸零`);
            }
        });
    });

    suite.test('關閉後才到的圖不寫入畫面，並把這次借的還掉', async () => {
        await withFake(async (fake) => {
            const painter = new UxPainter(new Node('Host'), () => undefined);
            painter.render(FRAME, [icon('str')]);
            painter.clear();
            await fake.flush();
            assert.equals(0, fake.st.outstanding);
            assert.equals(null, iconFrameOf(painter, 0) as null);
        });
    });

    suite.test('同一槽連續觸發兩次（換圖）：舊的晚到就還掉，最後只留一筆', async () => {
        await withFake(async (fake) => {
            const painter = new UxPainter(new Node('Host'), () => undefined);
            painter.render(FRAME, [icon('str')]);
            painter.render(FRAME, [icon('int')]);
            painter.render(FRAME, [icon('str')]);
            await fake.flush();
            assert.equals(1, fake.st.outstanding, '三次觸發只能剩一筆借用');
            painter.clear();
            assert.equals(0, fake.st.outstanding, 'clear 後不漏還');
        });
    });

    return suite;
}
