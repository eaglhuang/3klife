import { TestSuite, assert } from './TestRunner';

/** 小兵外殼（陣營環、木筏）走共用池（假節點；真 Cocos 的模型重用沒在這裡驗） */
export function createUnitShellPoolSuite(): TestSuite {
    const suite = new TestSuite('UnitShellPool');

    let made = 0;
    class FakeNode {
        isValid = true; active = true; parent: any = null; children: any[] = []; angle = 0;
        material: unknown = null; scale: unknown = null; position: number[] = [];
        private readonly mr: any = { mesh: null, setSharedMaterial: (m: unknown) => { this.material = m; } };
        getComponent() { return this.mr; }
        addChild(c: FakeNode) { c.removeFromParent(); c.parent = this; this.children.push(c); }
        removeFromParent() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
        setScale(v: unknown) { this.scale = v; }
        setPosition(x: number, y: number, z: number) { this.position = [x, y, z]; }
        destroy() { this.isValid = false; this.removeFromParent(); }
    }

    function renderer(): any {
        const { UnitRenderer } = require('../assets/scripts/battle/views/UnitRenderer');
        const { PageNodePool } = require('../assets/scripts/ui/core/PageNodePool');
        const self = Object.create(UnitRenderer.prototype);
        const factory = () => { made += 1; return new FakeNode() as any; };
        Object.assign(self, {
            unitHeight: 1, ringMesh: {}, cubeMesh: {}, discMesh: {},
            getFactionRingMaterial: (f: string) => `ring-${f}`, getFloodRaftMaterial: () => 'raft',
            ringShells: new PageNodePool(factory, 24), raftShells: new PageNodePool(factory, 24),
        });
        return self;
    }

    suite.test('30 回合增援與陣亡，節點只建同時在場的量；換陣營不殘留', () => {
        made = 0;
        const self = renderer();
        for (let turn = 0; turn < 30; turn++) {
            const faction = turn % 2 ? 'enemy' : 'player';
            const live = [0, 1, 2, 3].map(() => { const world = new FakeNode(); return { world, ...self.mountUnitShell(world, faction) }; });
            for (const v of live) {
                assert.equals(v.ringNode.material, `ring-${faction}`);
                assert.equals(v.raftNode.active, false);
                assert.equals(v.raftNode.position.join(), '0,0,0');
                assert.equals(v.world.children.length, 2);
                v.raftNode.active = true;
                v.raftNode.setPosition(1, 2, 3);
                self.releaseUnitShell(v);
                assert.equals(v.world.children.length, 0);
                v.world.destroy();
                assert.isTrue(v.ringNode.isValid && v.raftNode.isValid);
            }
        }
        assert.equals(made, 8);
    });

    suite.test('連打 3 場：每場結束清池，節點不累積', () => {
        for (let battle = 0; battle < 3; battle++) {
            made = 0;
            const self = renderer();
            const world = new FakeNode();
            const shell = self.mountUnitShell(world, 'player');
            self.releaseUnitShell(shell);
            self.ringShells.clear();
            self.raftShells.clear();
            assert.equals(made, 2);
            assert.isFalse(shell.ringNode.isValid || shell.raftNode.isValid);
        }
    });

    suite.test('接線：兩個銷毀點先歸還外殼，離場清池', () => {
        const source: string = require('fs').readFileSync(require('path').join(__dirname, '../assets/scripts/battle/views/UnitRenderer.ts'), 'utf8').replace(/\r/g, '');
        assert.equals(source.split(/this\.releaseUnitShell\(view\);\n\s*view\.worldNode\.destroy\(\);/).length - 1, 2);
        assert.isTrue(source.includes('this.ringShells.clear(); this.raftShells.clear();'));
    });

    return suite;
}
