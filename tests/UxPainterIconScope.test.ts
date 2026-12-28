/**
 * UxPainterIconScope.test.ts — UxPainter 學府圖示範圍（UxPainterIcon）在 clear() 後要整個還掉。
 * 用真的 createResourceHub 接假底層：開關 10 次後 hub.stats() 的範圍數、資源數、借用數都要回到起點。
 * 測試內只替換 ServiceLoader.instance 與 cc 節點方法，結束時全部還原。
 */
import { Graphics, Node } from 'cc';
import { createResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import type { ResourceBackend } from '../assets/scripts/core/systems/ResourceScope';
import type { UxFrame, UxIcon } from '../assets/scripts/ui/coreux/UxDraw';
import { assert, TestSuite } from './TestRunner';

function fakeBackend(): ResourceBackend {
    return {
        load: async (req) => ({
            asset: { path: req.path, texture: {}, rect: { x: 0, y: 0, width: 64, height: 64 }, originalSize: { width: 64, height: 64 } },
            dispose: () => undefined,
        }),
        has: () => true,
        instantiate: () => { throw new Error('no spawn in this test'); },
    };
}

async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) await new Promise<void>((r) => setTimeout(r, 0));
}

/** 只補這支測試用到、cc 替身缺的節點與繪圖方法；回傳的函式把補過的拿掉 */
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

export function createUxPainterIconScopeSuite(): TestSuite {
    const suite = new TestSuite('UxPainter 學府圖示範圍歸還');
    const { UxPainter } = require('../assets/scripts/ui/coreux/UxPainter') as typeof import('../assets/scripts/ui/coreux/UxPainter');

    suite.test('開關 10 次（render → clear）後 hub.stats() 回到起點：範圍、資源、借用都歸零', async () => {
        const holder = require('../assets/scripts/core/managers/ServiceLoader').ServiceLoader as { instance: unknown };
        const prev = holder.instance;
        const hub = createResourceHub(fakeBackend());
        const base = require('../assets/scripts/core/managers/ServiceLoader').services() as object;
        holder.instance = Object.assign(Object.create(base), { resource: { scope: (name: string) => hub.scope(name), loadJson: async () => null, loadSpriteFrame: async () => null } });
        const restore = patchStubNodes();
        try {
            const start = hub.stats();
            const painter = new UxPainter(new Node('Host'), () => undefined);
            for (let i = 0; i < 10; i++) {
                painter.render(FRAME, [icon('str')]);
                await settle();
                assert.isTrue(hub.stats().scopes >= 1, `第 ${i + 1} 次開啟後應有圖示範圍`);
                painter.clear();
                const now = hub.stats();
                assert.equals(start.scopes, now.scopes, `第 ${i + 1} 次關閉後範圍數應回到起點`);
            }
            const end = hub.stats();
            assert.equals(start.scopes, end.scopes, '範圍數回到起點');
            assert.equals(start.assets, end.assets, '帳上資源回到起點');
            assert.equals(start.borrows, end.borrows, '借用筆數回到起點');
            assert.equals(start.loading, end.loading, '沒有還在載的');
        } finally {
            restore();
            holder.instance = prev;
        }
    });

    return suite;
}
