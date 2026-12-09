/**
 * RematchStateReset.test.ts — 場內再戰殘留狀態重置（PROG-2-11318）
 *
 * 再戰（BattleSceneFlow.restartBattle）不經 BattleUIBridge.bind()，bind 時才會清的本場狀態要靠
 * resetForRematch() 重置；再戰也要像首開一樣，在 initBattle 之後重套 QA 指定的敵兵種布陣。
 * 這裡以原始碼接線檢查（與 AmiDefeatTutor.test.ts 同一做法）鎖住這些順序與欄位。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

/** 取出從 marker 開始、到下一個同層結束括號 `\n  }\n` 為止的方法本體 */
function methodBody(src: string, marker: string): string {
    const start = src.indexOf(marker);
    if (start < 0) return '';
    const end = src.indexOf('\n  }\n', start);
    return end < 0 ? src.slice(start) : src.slice(start, end);
}

const BRIDGE_REL = 'assets/scripts/battle/views/BattleUIBridge.ts';
const FLOW_REL = 'assets/scripts/battle/views/BattleSceneFlow.ts';
const SCENE_REL = 'assets/scripts/battle/views/BattleScene.ts';

export function createRematchStateResetSuite(): TestSuite {
    const suite = new TestSuite('RematchStateReset (場內再戰殘留狀態重置 PROG-2-11318)');

    suite.test('resetForRematch 重置自動代打、守城閘門、單挑與被擒紀錄', () => {
        const body = methodBody(read(BRIDGE_REL), 'public resetForRematch(): void');
        assert.isTrue(body.includes('this.autoPlay.stop()'), '應停止自動代打');
        assert.isTrue(body.includes('this._defenseGateOpen = false'), '應重置守城閘門');
        assert.isTrue(body.includes('this.duelOutcomes = []'), '應清空單挑紀錄');
        assert.isTrue(body.includes('this.generalCaptures = []'), '應清空被擒紀錄');
        assert.isTrue(body.includes('this._freeRetryActive = false'), '應清免費重打旗標（PROG-2-11401）');
        assert.isTrue(body.includes('this._deployNextTurnHintShown = false'), '應清本場部署提示旗標（PROG-2-11401）');
        assert.isTrue(body.includes('this._cancelResultBeat()'), '應取消待開結算窗與勝敗停頓計時器（PROG-2-11401）');
    });

    suite.test('resetForRematch 清戰功（performance／specialActions／highlights）與奧義 cut-in，免費重打不經結算也不殘留', () => {
        const body = methodBody(read(BRIDGE_REL), 'public resetForRematch(): void');
        assert.isTrue(body.includes('this.specialActions.reset()'), '應清特殊行動追蹤');
        assert.isTrue(body.includes('this.performance.reset()'), '應清戰功表現');
        assert.isTrue(body.includes('this.highlights.reset()'), '應清戰報重點');
        assert.isTrue(body.includes('this.ultCutin.resetBattle()'), '應重置奧義 cut-in 的一場一次狀態');
    });

    suite.test('resetForRematch 指派新陣列、不就地清空（已交給 recordBattle 的紀錄不被改動）', () => {
        const body = methodBody(read(BRIDGE_REL), 'public resetForRematch(): void');
        assert.isFalse(/\.length\s*=\s*0/.test(body), '不可用 length = 0 就地清空');
        assert.isFalse(/\.splice\(/.test(body), '不可用 splice 就地清空');
        assert.isFalse(/\.clear\(\)/.test(body), '不可用 clear() 就地清空');
    });

    suite.test('restartBattle 在第一個 await 之前重置 BattleUIBridge 狀態', () => {
        const body = methodBody(read(FLOW_REL), 'public async restartBattle(): Promise<boolean>');
        const resetAt = body.indexOf('this.ctx.resetBridgeForRematch()');
        const awaitAt = body.indexOf('await loadEncounter(');
        assert.isTrue(resetAt > 0, 'restartBattle 應呼叫 resetBridgeForRematch');
        assert.isTrue(awaitAt > resetAt, '重置應在載入關卡之前');
    });

    suite.test('restartBattle 在 configureAiDifficulty 之後重套 QA 指定敵兵種（與首開順序一致）', () => {
        const body = methodBody(read(FLOW_REL), 'public async restartBattle(): Promise<boolean>');
        const initAt = body.indexOf('ctrl.initBattle(');
        const diffAt = body.indexOf('ctrl.configureAiDifficulty(');
        const overrideAt = body.indexOf('ctrl.overrideEnemyDeployTroops(battleParams.enemyDeployTroops)');
        assert.isTrue(overrideAt > 0, '再戰應重套 overrideEnemyDeployTroops');
        assert.isTrue(overrideAt > initAt && overrideAt > diffAt, '應在 initBattle 與 configureAiDifficulty 之後');
        assert.isTrue(body.includes('if (battleParams?.enemyDeployTroops?.length)'), '應只在有指定兵種時重套');
    });

    suite.test('BattleScene 把 resetForRematch 接進 BattleSceneFlow 的 context', () => {
        const src = read(SCENE_REL);
        assert.isTrue(src.includes('resetBridgeForRematch: () => this.battleUIBridge?.resetForRematch()'),
            'BattleScene 應提供 resetBridgeForRematch');
    });

    return suite;
}
