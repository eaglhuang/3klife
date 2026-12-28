/**
 * 出手提示線（AttackCueLine）改走 PageNodePool：每次命中不再 new Node＋Graphics。
 * 引擎節點無法在測試裡實跑，這裡只釘住原始碼接線（與 BattleAssetRelease.test.ts 同寫法）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const read = (file: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts', file), 'utf8');

export function createAttackCueLinePoolSuite(): TestSuite {
    const suite = new TestSuite('AttackCueLinePool (出手提示線節點池)');

    suite.test('出手提示線池的工廠只建一次節點與 Graphics，取出時走 acquire', () => {
        const renderer = read('battle/views/UnitRenderer.ts');
        assert.isTrue(renderer.includes("import { PageNodePool } from '../../ui/core/PageNodePool';"));
        assert.isTrue(renderer.includes("private readonly attackCuePool = new PageNodePool(() => {"));
        assert.isTrue(renderer.includes("const node = new Node('AttackCueLine');\n    node.addComponent(Graphics);"));
        assert.isTrue(renderer.includes('const lineNode = this.attackCuePool.acquire(parent);'));
        assert.isFalse(renderer.includes('lineNode.addComponent(Graphics)'));
        assert.isFalse(renderer.includes('if (lineNode.isValid) lineNode.destroy();'));
    });

    suite.test('取出後重畫：先 clear 再設線寬、顏色、路徑；層級與位置每次重設', () => {
        const renderer = read('battle/views/UnitRenderer.ts');
        const start = renderer.indexOf('const lineNode = this.attackCuePool.acquire(parent);');
        const end = renderer.indexOf('public playHitAnimation(', start);
        assert.isTrue(start > 0 && end > start, 'playAttackerCue 區段');
        const body = renderer.slice(start, end);
        const order = ['lineNode.layer = aView.worldNode.layer;', 'lineNode.setWorldPosition(from);', 'g.clear();', 'g.lineWidth = 6;', 'g.strokeColor = new Color(255, 233, 160, 230);', 'g.moveTo(0, 0);', 'g.lineTo((to.x - from.x) / s, (to.y - from.y) / s);', 'g.stroke();'];
        let last = -1;
        for (const piece of order) {
            const at = body.indexOf(piece);
            assert.isTrue(at > last, `順序錯誤或缺少：${piece}`);
            last = at;
        }
    });

    suite.test('220ms 歸還只釋放自己仍在池內的節點；戰場銷毀清空池', () => {
        const renderer = read('battle/views/UnitRenderer.ts');
        assert.isTrue(renderer.includes(
            'this.scheduler.schedule(220, () => {\n      // 戰場已銷毀（池已 clear）時節點已不在池內，直接略過\n      if (lineNode.isValid && this.attackCuePool.owns(lineNode)) this.attackCuePool.release(lineNode);\n    });',
        ));
        assert.isTrue(renderer.includes('this.scheduler.clear(); this.spFloats.clear(); this.attackCuePool.clear();'));
    });

    return suite;
}
