/**
 * BigHeadUnitRenderer.test.ts — 直屏大頭版靜態單位顯示：有圖走大頭、缺圖走字牌、節點重用、關閉全隱藏、離場後釋放。
 */
import { assert, TestSuite } from './TestRunner';
import { Vec3 } from 'cc';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc = require('cc');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const serviceLoader = require('../assets/scripts/core/managers/ServiceLoader');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BigHeadUnitRenderer } = require('../assets/scripts/battle/views/BigHeadUnitRenderer');

/** 假節點：補上 cc 測試樁缺的 addChild／setWorldPosition／destroy 等，好讓渲染器照真實流程跑。 */
class FakeNode {
    children: FakeNode[] = [];
    parent: FakeNode | null = null;
    active = true;
    layer = 0;
    worldPos: { x: number; y: number } = { x: 0, y: 0 };
    private _comps = new Map<unknown, any>();
    destroyed = false;
    constructor(public name = 'Node') {}
    addChild(n: FakeNode): void { n.parent = this; this.children.push(n); }
    getChildByName(name: string): FakeNode | null { return this.children.find((c) => c.name === name) ?? null; }
    setWorldPosition(v: { x: number; y: number }): void { this.worldPos = { x: v.x, y: v.y }; }
    addComponent(Ctor: new () => any): any {
        const c = new Ctor();
        c.node = this;
        this._comps.set(Ctor, c);
        return c;
    }
    getComponent(Ctor: unknown): any { return this._comps.get(Ctor) ?? null; }
    destroy(): void { this.destroyed = true; }
}

function flush(): Promise<void> { return new Promise((r) => setTimeout(r, 0)); }

/** 換上假節點與假資源服務；結束後照原樣還原。 */
async function withFakes(body: (env: { root: FakeNode; res: any; frames: Record<string, unknown> }) => Promise<void>): Promise<void> {
    const origNode = cc.Node;
    const origServices = serviceLoader.services;
    const frames: Record<string, unknown> = {};
    const res = {
        loads: [] as string[],
        releases: [] as Array<{ path: string; frame: unknown }>,
        loadSpriteFrame(path: string): Promise<unknown> {
            this.loads.push(path);
            return Promise.resolve(frames[path] ?? null);
        },
        releaseSpriteFrame(path: string, frame: unknown): void { this.releases.push({ path, frame }); },
    };
    cc.Node = FakeNode;
    serviceLoader.services = () => ({ resource: res });
    try {
        const root = new FakeNode('Canvas');
        await body({ root, res, frames });
    } finally {
        cc.Node = origNode;
        serviceLoader.services = origServices;
    }
}

const pos = (x: number, y: number): Vec3 => new Vec3(x, y, 0);
const unit = (key: string, extra: Record<string, unknown> = {}) => ({
    key, label: '關羽軍', isEnemy: false, worldPos: pos(10, 20), ...extra,
});
function nodeOf(renderer: any, key: string): FakeNode {
    return renderer._used.get(key).node;
}

export function createBigHeadUnitRendererSuite(): TestSuite {
    const suite = new TestSuite('BigHeadUnitRenderer (直屏大頭靜態顯示)');

    suite.test('有圖走大頭：圖載入後顯示 Face、隱藏字牌，定位到 worldPos', async () => {
        await withFakes(async ({ root, res, frames }) => {
            const frame = { tag: 'guan_yu' };
            frames['ui/bighead/battle_bighead_guan_yu'] = frame;
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a', { generalId: 'guan_yu' })]);
            await flush();
            const n = nodeOf(r, 'a');
            assert.equals('ui/bighead/battle_bighead_guan_yu', res.loads[0]);
            assert.isTrue(n.getChildByName('Face')!.active, '有圖要顯示 Face');
            assert.isFalse(n.getChildByName('Plate')!.active, '有圖不顯示色塊');
            assert.isFalse(n.getChildByName('Text')!.active, '有圖不顯示字');
            assert.isTrue(n.getChildByName('Face')!.getComponent(cc.Sprite).spriteFrame === frame);
            assert.equals(10, n.worldPos.x);
            assert.equals(20, n.worldPos.y);
            r.destroy();
        });
    });

    suite.test('缺圖走字牌：沒有 generalId 或載入失敗都顯示色塊與前兩字，敵紅我藍', async () => {
        await withFakes(async ({ root, res }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([
                unit('ally', { label: '張飛軍' }),
                unit('enemy', { label: '曹操軍', isEnemy: true, generalId: 'missing' }),
            ]);
            await flush();
            assert.equals(1, res.loads.length, '沒有 generalId 的不載圖');
            const ally = nodeOf(r, 'ally');
            const enemy = nodeOf(r, 'enemy');
            assert.isFalse(ally.getChildByName('Face')!.active);
            assert.isTrue(ally.getChildByName('Plate')!.active);
            assert.equals('張飛', ally.getChildByName('Text')!.getComponent(cc.Label).string);
            assert.isFalse(enemy.getChildByName('Face')!.active, '載入失敗不顯示圖');
            assert.equals('曹操', enemy.getChildByName('Text')!.getComponent(cc.Label).string);
            assert.isTrue(enemy.getChildByName('Plate')!.getComponent(cc.Graphics) !== null);
            r.destroy();
        });
    });

    suite.test('節點重用：離場再進場不增節點；沒出現的單位隱藏', async () => {
        await withFakes(async ({ root }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a'), unit('b'), unit('c')]);
            const rootNode = root.children[0];
            assert.equals(3, rootNode.children.length);
            r.sync([unit('a')]);
            assert.equals(1, rootNode.children.filter((c) => c.active).length);
            r.sync([unit('d'), unit('e'), unit('a')]);
            assert.equals(3, rootNode.children.length, '重用舊節點，不新增');
            assert.equals(3, rootNode.children.filter((c) => c.active).length);
            r.destroy();
        });
    });

    suite.test('關閉全隱藏：setActive(false) 所有節點不顯示，開回來恢復', async () => {
        await withFakes(async ({ root }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a'), unit('b')]);
            r.setActive(false);
            const rootNode = root.children[0];
            assert.isFalse(rootNode.active);
            assert.isTrue(rootNode.children.every((c) => !c.active), '每個節點都要隱藏');
            r.setActive(true);
            assert.isTrue(rootNode.active);
            assert.equals(2, rootNode.children.filter((c) => c.active).length);
            r.destroy();
        });
    });

    suite.test('離場後釋放：單位離場時釋放它載過的圖；destroy 釋放其餘已載的圖', async () => {
        await withFakes(async ({ root, res, frames }) => {
            const luBu = { tag: 'lu_bu' };
            const zhao = { tag: 'zhao_yun' };
            frames['ui/bighead/battle_bighead_lu_bu'] = luBu;
            frames['ui/bighead/battle_bighead_zhao_yun'] = zhao;
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('x', { generalId: 'lu_bu' }), unit('y', { generalId: 'zhao_yun' })]);
            await flush();
            r.sync([unit('y', { generalId: 'zhao_yun' })]);
            assert.equals(1, res.releases.length, 'x 離場要放掉它的圖');
            assert.equals('ui/bighead/battle_bighead_lu_bu', res.releases[0].path);
            assert.isTrue(res.releases[0].frame === luBu);
            r.destroy();
            assert.equals(2, res.releases.length, 'destroy 再放掉 y 的圖');
            assert.isTrue(res.releases[1].frame === zhao);
        });
    });

    suite.test('兵種圖：非武將單位有試作兵種圖用圖，沒有就字牌', async () => {
        await withFakes(async ({ root, res, frames }) => {
            frames['ui/battle-atlas/battle_bighead_troop_cavalry_blue'] = { tag: 'cav' };
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('c', { troopType: 'cavalry' }), unit('z', { troopType: 'wagon', label: '輜重' })]);
            await flush();
            assert.equals('ui/battle-atlas/battle_bighead_troop_cavalry_blue', res.loads[0]);
            assert.equals(1, res.loads.length, '不認得的兵種不載圖');
            assert.isTrue(nodeOf(r, 'c').getChildByName('Face')!.active);
            assert.isTrue(nodeOf(r, 'z').getChildByName('Text')!.active);
            assert.equals('輜重', nodeOf(r, 'z').getChildByName('Text')!.getComponent(cc.Label).string);
            r.destroy();
        });
    });

    suite.test('前進撞擊退回：攻擊者位移、受擊者閃動，結束歸位（真實 struck）', async () => {
        await withFakes(async ({ root }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a', { worldPos: pos(0, 0) }), unit('b', { worldPos: pos(100, 0), isEnemy: true })]);
            const q: Array<() => void> = [];
            r.setScheduler((cb) => { q.push(cb); });
            r.strike('a', 'b', true);
            const a = nodeOf(r, 'a');
            const b = nodeOf(r, 'b');
            let maxX = 0; let maxFlash = 0;
            while (q.length > 0) {
                const cb = q.shift()!;
                cb();
                maxX = Math.max(maxX, a.worldPos.x);
                maxFlash = Math.max(maxFlash, (b.getChildByName('Face')!.getComponent(cc.Sprite).color as any).g < 255 ? 1 : 0);
            }
            assert.isTrue(maxX > 0, '攻擊者要往目標前進');
            assert.isTrue(maxX < 100 + 60 * 0.5, '撞擊點最多越過目標半格（hold 回推）');
            assert.equals(1, maxFlash, '撞擊時受擊者要閃動');
            assert.equals(0, a.worldPos.x, '結束要歸位');
            assert.equals(0, a.worldPos.y);
            assert.equals(255, (b.getChildByName('Face')!.getComponent(cc.Sprite).color as any).g, '閃動結束要還原');
            r.destroy();
        });
    });

    suite.test('閃避（struck=false）：位置照走，受擊者不閃動', async () => {
        await withFakes(async ({ root }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a', { worldPos: pos(0, 0) }), unit('b', { worldPos: pos(100, 0), isEnemy: true })]);
            const q: Array<() => void> = [];
            r.setScheduler((cb) => { q.push(cb); });
            r.strike('a', 'b', false);
            let moved = false; let flashed = false;
            while (q.length > 0) {
                q.shift()!();
                if (nodeOf(r, 'a').worldPos.x > 0) moved = true;
                if ((nodeOf(r, 'b').getChildByName('Face')!.getComponent(cc.Sprite).color as any).g < 255) flashed = true;
            }
            assert.isTrue(moved, '位置照走');
            assert.isFalse(flashed, '未受擊不閃動');
            r.destroy();
        });
    });

    suite.test('演出安全：隱藏中不播；跳過立即歸位並作廢排程；離場後舊排程不作用', async () => {
        await withFakes(async ({ root }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a', { worldPos: pos(0, 0) }), unit('b', { worldPos: pos(100, 0), isEnemy: true })]);
            const q: Array<() => void> = [];
            r.setScheduler((cb) => { q.push(cb); });
            r.setActive(false);
            r.strike('a', 'b', true);
            assert.equals(0, q.length, '隱藏時不排程');
            r.setActive(true);
            r.strike('a', 'b', true);
            q.shift()!(); q.shift()!();
            assert.isTrue(nodeOf(r, 'a').worldPos.x !== 0, '演出中有位移');
            r.settleStrikes();
            assert.equals(0, nodeOf(r, 'a').worldPos.x, '跳過歸位');
            const pending = q.length;
            while (q.length > 0) q.shift()!();
            assert.equals(0, nodeOf(r, 'a').worldPos.x, '作廢後的排程不再移動');
            assert.isTrue(pending >= 1);
            r.strike('a', 'b', true);
            r.sync([unit('b', { worldPos: pos(100, 0), isEnemy: true })]);
            while (q.length > 0) q.shift()!();
            assert.isTrue(q.length === 0, '離場後不再排程');
            r.destroy();
        });
    });

    suite.test('沒注入排程或 destroy 後 strike 不作用', async () => {
        await withFakes(async ({ root }) => {
            const r = new BigHeadUnitRenderer(root);
            r.sync([unit('a', { worldPos: pos(0, 0) }), unit('b', { worldPos: pos(100, 0) })]);
            r.strike('a', 'b', true);
            assert.equals(0, nodeOf(r, 'a').worldPos.x);
            r.destroy();
            r.strike('a', 'b', true);
        });
    });

    return suite;
}
