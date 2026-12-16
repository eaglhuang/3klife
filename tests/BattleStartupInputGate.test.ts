// @spec-source → PROG-2-11130（戰場載入期間的輸入閘門）
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';
// Cocos view 模組使用 CLI register-cc-test-stub
const { BattleStartupInputGate, GATE_MAX_LIFETIME_MS } = require('../assets/scripts/battle/views/BattleStartupInputGate');

/** 只模擬閘門用到的節點行為：排序、停用、銷毀 */
function fakeCanvas(): { siblings: any[]; node: any; destroyed: () => number } {
    const siblings: any[] = [];
    let destroyed = 0;
    const node: any = {
        isValid: true,
        active: true,
        parent: { children: siblings },
        getSiblingIndex: () => siblings.indexOf(node),
        setSiblingIndex: (index: number) => { siblings.splice(siblings.indexOf(node), 1); siblings.splice(index, 0, node); },
        destroy: () => { destroyed++; node.isValid = false; },
    };
    siblings.push(node);
    return { siblings, node, destroyed: () => destroyed };
}

export function createBattleStartupInputGateSuite(): TestSuite {
    const suite = new TestSuite('BattleStartupInputGate (戰場載入期間擋住 HUD 按鈕 PROG-2-11130)');

    suite.test('載入中新掛的面板排到上面時，下一幀閘門回到最上層', () => {
        const rig = fakeCanvas();
        const gate = new BattleStartupInputGate();
        gate.node = rig.node;
        rig.siblings.push({ name: 'HUD' }, { name: 'ActionCommandPanel' });
        gate.lateUpdate();
        assert.equals(rig.siblings.length - 1, rig.siblings.indexOf(rig.node));
    });

    suite.test('release 立刻停用並銷毀，重複呼叫不重複銷毀', () => {
        const rig = fakeCanvas();
        const gate = new BattleStartupInputGate();
        gate.node = rig.node;
        gate.release();
        gate.release();
        assert.isFalse(rig.node.active);
        assert.equals(1, rig.destroyed());
    });

    suite.test('逾時保險：超過最長存活自動放行，放行後 lateUpdate 不再動作', () => {
        const rig = fakeCanvas();
        const gate = new BattleStartupInputGate();
        gate.node = rig.node;
        const warn = console.warn;
        console.warn = () => undefined;
        try {
            gate.bornAtMs = Date.now() - GATE_MAX_LIFETIME_MS - 1;
            gate.lateUpdate();
        } finally { console.warn = warn; }
        assert.isFalse(rig.node.active);
        assert.equals(1, rig.destroyed());
        rig.node.isValid = true;
        rig.siblings.push({ name: 'Late' });
        gate.lateUpdate();
        assert.equals(1, rig.destroyed());
        assert.equals(0, rig.siblings.indexOf(rig.node));
    });

    suite.test('未逾時仍維持最上層', () => {
        const rig = fakeCanvas();
        const gate = new BattleStartupInputGate();
        gate.node = rig.node;
        rig.siblings.push({ name: 'X' });
        gate.lateUpdate();
        assert.isTrue(rig.node.active);
        assert.equals(1, rig.siblings.indexOf(rig.node));
    });

    suite.test('慢網路載入 60 秒仍擋著：不可在事件訂閱前放行而吃掉點擊', () => {
        const rig = fakeCanvas();
        const gate = new BattleStartupInputGate();
        gate.node = rig.node;
        gate.bornAtMs = Date.now() - 60000;
        gate.lateUpdate();
        assert.isTrue(rig.node.active);
        assert.equals(0, rig.destroyed());
    });

    suite.test('BattleScene：訂閱事件並揭露畫面後才放行，失敗路徑由 finally 放行', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8').replace(/\r\n/g, '\n');
        assert.isTrue(src.indexOf('BattleStartupInputGate.attach(canvas)') < src.indexOf('async start()'));
        const subscribe = src.indexOf('this.battleUIBridge?.subscribeEvents({');
        const release = src.indexOf('this._releaseStartupGate();');
        assert.isTrue(subscribe > 0 && subscribe < release, '放行必須在事件訂閱之後');
        assert.isTrue(src.indexOf('this._startupOpacity.opacity = 255') < release, '放行在畫面揭露時');
        assert.isTrue(/\} finally \{\n[^\n]*\n\s*this\._releaseStartupGate\(\);/.test(src), 'start() 的 finally 要放行');
    });

    return suite;
}
