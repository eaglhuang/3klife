import { Graphics, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { loadGeneralPortrait } from '../assets/scripts/ui/core/GeneralAvatarLoader';
import { UxPainter } from '../assets/scripts/ui/coreux/UxPainter';
import type { UxFrame, UxImage } from '../assets/scripts/ui/coreux/UxDraw';

/**
 * 回歸：季報信箱（UxPainter）與大廳主將共用 loadGeneralPortrait 的同一個快取 key。
 * 信箱換頁或關閉時不可把大廳仍在用的立繪 SpriteFrame 銷毀（凍結查因 12/17）。
 *
 * 假服務模擬真實行為：releaseAsset 會讓 SpriteFrame 失效（真實世界是 decRef 歸零後銷毀）。
 */

interface FakeFrame { isValid: boolean; texture: object | null; name: string }

function fakeServices(): { instance: unknown; cache: Map<string, FakeFrame> } {
    const cache = new Map<string, FakeFrame>();
    const holders = new Map<string, number>();
    const resource = {
        loadJson: async (): Promise<null> => null,
        loadSpriteFrame: async (path: string): Promise<FakeFrame> => {
            let frame = cache.get(path);
            if (!frame) { frame = { isValid: true, texture: {}, name: path }; cache.set(path, frame); }
            holders.set(path, (holders.get(path) ?? 0) + 1);
            return frame;
        },
        releaseSpriteFrame: (path: string): void => {
            // 逐持有者計數：最後一位還掉才銷毀
            const left = (holders.get(path) ?? 1) - 1;
            holders.set(path, left);
            if (left <= 0) resource.releaseAsset(path);
        },
        releaseAsset: (path: string): void => {
            const frame = cache.get(path);
            if (!frame) return;
            frame.isValid = false;
            frame.texture = null;
            cache.delete(path);
        },
    };
    return { instance: { resource, session: { roster: { find: () => undefined } } }, cache };
}

/** 測試用 cc 替身缺的節點與繪圖方法補上（只補不存在的，不覆蓋既有實作）；回傳的函式把補過的拿掉 */
function patchStubNodes(): () => void {
    const added: Array<[Record<string, unknown>, string]> = [];
    const nodeProto = Object.getPrototypeOf(new Node('probe')) as Record<string, unknown>;
    const nodeDefs: Record<string, unknown> = {
        addChild(this: { children: Node[]; layer: number }, child: { parent: unknown }) { child.parent = this; this.children.push(child as unknown as Node); },
        setPosition() { /* no-op */ },
        setScale() { /* no-op */ },
        setSiblingIndex(this: { siblingIndex?: number }, idx: number) { this.siblingIndex = idx; },
    };
    for (const [key, value] of Object.entries(nodeDefs)) if (!(key in nodeProto)) { nodeProto[key] = value; added.push([nodeProto, key]); }
    if (!('isValid' in nodeProto)) { Object.defineProperty(nodeProto, 'isValid', { value: true, writable: true, configurable: true }); added.push([nodeProto, 'isValid']); }

    const gProto = Object.getPrototypeOf(new Graphics()) as Record<string, unknown>;
    for (const key of ['clear', 'stroke', 'roundRect', 'circle', 'ellipse', 'rect', 'fill']) {
        if (!(key in gProto)) { gProto[key] = () => undefined; added.push([gProto, key]); }
    }
    return () => { for (const [proto, key] of added) delete proto[key]; };
}

const FRAME: UxFrame = { portrait: false, scale: 1, w: 800, h: 600, safe: { x: 0, y: 0, w: 800, h: 600 } };

function mailHero(id: string): UxImage {
    return {
        k: 'image', x: 0, y: 0, w: 200, h: 300, path: '', bright: 1,
        portrait: { id, x: 0, y: 0, w: 200, h: 300 },
    };
}

async function flush(): Promise<void> {
    for (let i = 0; i < 40; i++) await Promise.resolve();
}

async function withFakeServices(run: (lobbyFrame: FakeFrame, painter: UxPainter) => Promise<void>): Promise<void> {
    const fake = fakeServices();
    const holder = ServiceLoader as unknown as { instance: unknown };
    const old = holder.instance;
    holder.instance = fake.instance;
    const restore = patchStubNodes();
    try {
        // 大廳主將：先載入，持有同一個快取 SpriteFrame
        const lobbyFrame = await loadGeneralPortrait('wei-yan') as unknown as FakeFrame | null;
        assert.isTrue(!!lobbyFrame && lobbyFrame.isValid, '大廳主將立繪應載入成功');
        const root = new Node('Root');
        root.addComponent(UITransform);
        const painter = new UxPainter(root, () => undefined);
        await run(lobbyFrame!, painter);
    } finally {
        restore();
        holder.instance = old;
    }
}

export function createCoreUxPortraitShareSuite(): TestSuite {
    const suite = new TestSuite('CoreUxPortraitShare（信箱與大廳共用立繪快取 PROG-2-12481）');

    suite.test('信箱關閉（clear）後，大廳主將的立繪 SpriteFrame 仍 isValid 且有貼圖', async () => {
        await withFakeServices(async (lobbyFrame, painter) => {
            painter.render(FRAME, [mailHero('wei-yan')]);
            await flush();
            painter.clear();
            assert.isTrue(lobbyFrame.isValid, '關信後大廳立繪不應被銷毀');
            assert.isTrue(lobbyFrame.texture !== null, '關信後大廳立繪貼圖不應為 null');
        });
    });

    suite.test('信箱換頁（render 空清單）後，大廳主將的立繪 SpriteFrame 仍 isValid 且有貼圖', async () => {
        await withFakeServices(async (lobbyFrame, painter) => {
            painter.render(FRAME, [mailHero('wei-yan')]);
            await flush();
            painter.render(FRAME, []);
            assert.isTrue(lobbyFrame.isValid, '換頁後大廳立繪不應被銷毀');
            assert.isTrue(lobbyFrame.texture !== null, '換頁後大廳立繪貼圖不應為 null');
        });
    });

    return suite;
}
