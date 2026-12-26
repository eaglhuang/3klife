// 副將依個性自動施放時機（PROG-2-12597）
import * as fs from 'fs';
import * as path from 'path';
import { CastJuiceFx } from '../assets/scripts/battle/views/CastJuiceFx';
import { BattleUIBridge } from '../assets/scripts/battle/views/BattleUIBridge';
import { TestSuite, assert } from './TestRunner';
import { ultimateCutinGeneralId, stepDeputyAutoCast, deputyShouldFire, playfulFireTurn, DEPUTY_PLAYFUL_MIN_TURN, DEPUTY_PLAYFUL_MAX_TURN } from '../assets/scripts/battle/shared/DeputyAutoCast';
import { batchedFrontInsertIndex, nextCastBatchId, type CastBatchMark } from '../assets/scripts/battle/shared/CastBatchOrder';

/** 模擬橋接層佇列：每招先排命中（同步推進尾端），再用 batchedFrontInsertIndex 插特寫；回傳佇列標籤 */
function simulateCasts(casts: number, batchId: number | undefined): string[] {
    const queue: Array<{ id: number; label: string }> = [];
    let seq = 0;
    let mark: CastBatchMark | null = null;
    for (let n = 1; n <= casts; n++) {
        queue.push({ id: ++seq, label: `H${n}` });
        const id = ++seq;
        const at = batchedFrontInsertIndex(queue.map((t) => t.id), mark, batchId);
        queue.splice(at, 0, { id, label: `C${n}` });
        if (batchId != null) mark = { batchId, markTaskId: id };
    }
    return queue.map((t) => t.label);
}

export function createDeputyAutoCastSuite(): TestSuite {
    const suite = new TestSuite('DeputyAutoCast (副將個性施放時機 PROG-2-12597)');

    suite.test('勇：開戰第 1 回合就放', () => {
        assert.isTrue(deputyShouldFire('Brave', { turn: 1, commanderHpRatio: 1 }, 'k'));
    });
    suite.test('智：第 3 回合起才放，之後一直成立', () => {
        assert.isFalse(deputyShouldFire('Wise', { turn: 2, commanderHpRatio: 1 }, 'k'));
        assert.isTrue(deputyShouldFire('Wise', { turn: 3, commanderHpRatio: 1 }, 'k'));
        assert.isTrue(deputyShouldFire('Wise', { turn: 9, commanderHpRatio: 1 }, 'k'));
    });
    suite.test('忠：主將血量一半以下才放', () => {
        assert.isFalse(deputyShouldFire('Loyal', { turn: 5, commanderHpRatio: 0.51 }, 'k'));
        assert.isTrue(deputyShouldFire('Loyal', { turn: 5, commanderHpRatio: 0.5 }, 'k'));
    });
    suite.test('玩：固定種子算出同一回合（2～6），不同種子可不同，且不依賴亂數', () => {
        const a = playfulFireTurn('zhang-fei:da-qiao:staff');
        assert.equals(a, playfulFireTurn('zhang-fei:da-qiao:staff'));
        assert.isTrue(a >= DEPUTY_PLAYFUL_MIN_TURN && a <= DEPUTY_PLAYFUL_MAX_TURN);
        const turns = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((k) => playfulFireTurn(k)));
        assert.isTrue(turns.size > 1);
        assert.isFalse(deputyShouldFire('Playful', { turn: a - 1, commanderHpRatio: 1 }, 'zhang-fei:da-qiao:staff'));
        assert.isTrue(deputyShouldFire('Playful', { turn: a, commanderHpRatio: 1 }, 'zhang-fei:da-qiao:staff'));
    });
    suite.test('施放步驟：時機未到不放；到了各放一次，之後不重放', () => {
        const p = { ultimateDone: false, tacticDone: false };
        let u = 0; let t = 0;
        const hooks = { castUltimate: () => { u += 1; return 'applied' as const; }, castTactic: () => { t += 1; return 'ok' as const; } };
        assert.equals(stepDeputyAutoCast(p, 'Wise', { turn: 2, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.equals(u + t, 0);
        assert.equals(stepDeputyAutoCast(p, 'Wise', { turn: 3, commanderHpRatio: 1 }, 'k', hooks), 2);
        assert.equals(stepDeputyAutoCast(p, 'Wise', { turn: 4, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.equals(`${u},${t}`, '1,1');
    });
    suite.test('施放步驟：同招去重(cooling)或沒目標(retry)時留到之後補放，補到才算一次', () => {
        const p = { ultimateDone: false, tacticDone: false };
        let tacticReplies: Array<'cooling' | 'ok'> = ['cooling', 'ok'];
        let ultReplies: Array<'retry' | 'applied'> = ['retry', 'applied'];
        const hooks = { castUltimate: () => ultReplies.shift() ?? 'applied', castTactic: () => tacticReplies.shift() ?? 'ok' };
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 1, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.isFalse(p.ultimateDone || p.tacticDone);
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks), 2);
        assert.isTrue(p.ultimateDone && p.tacticDone);
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 3, commanderHpRatio: 1 }, 'k', hooks), 0);
        tacticReplies = []; ultReplies = [];
    });
    suite.test('施放步驟：沒有奧義／沒有戰法(none、unavailable)直接算完成，不無限重試', () => {
        const p = { ultimateDone: false, tacticDone: false };
        let calls = 0;
        const hooks = { castUltimate: () => { calls += 1; return 'unavailable' as const; }, castTactic: () => { calls += 1; return 'none' as const; } };
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 1, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.isTrue(p.ultimateDone && p.tacticDone);
        stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(calls, 2);
    });
    suite.test('副將奧義分鏡：事件帶施放者 id 就播副將的，沒帶才用主將，都沒有回 undefined', () => {
        assert.equals(ultimateCutinGeneralId('dep1', 'main'), 'dep1');
        assert.equals(ultimateCutinGeneralId(undefined, 'main'), 'main');
        assert.equals(ultimateCutinGeneralId('', 'main'), 'main');
        assert.equals(ultimateCutinGeneralId(null, null), undefined);
    });
    suite.test('接線：副將放招事件帶 casterGeneralId、橋接層分鏡用 ultimateCutinGeneralId', () => {
        const fs = require('fs');
        const ctrl = fs.readFileSync('assets/scripts/battle/controllers/BattleController.ts', 'utf8');
        const bridge = fs.readFileSync('assets/scripts/battle/views/BattleUIBridge.ts', 'utf8');
        assert.contains(ctrl, 'casterGeneralId: entry.id');
        assert.contains(bridge, 'ultimateCutinGeneralId(data.casterGeneralId');
    });
    suite.test('連放四招（張苞奧義、戰法；趙雲奧義、戰法）：演出依施放順序，每招命中跟在自己的特寫後', () => {
        assert.equals(simulateCasts(4, nextCastBatchId()).join(','), 'C1,H1,C2,H2,C3,H3,C4,H4');
    });
    suite.test('單招：與修正前相同（特寫插最前面，命中在後）', () => {
        assert.equals(simulateCasts(1, nextCastBatchId()).join(','), 'C1,H1');
    });
    suite.test('玩家手動與敵方預告：沒有批次就一律插最前面，順序不變', () => {
        assert.equals(batchedFrontInsertIndex([3, 4], null, undefined), 0);
        assert.equals(batchedFrontInsertIndex([3, 4], { batchId: 7, markTaskId: 2 }, undefined), 0);
        assert.equals(simulateCasts(2, undefined).join(','), 'C2,C1,H1,H2');
    });
    suite.test('批次第一招（前一招屬於不同批次）仍插最前面', () => {
        assert.equals(batchedFrontInsertIndex([5, 6], { batchId: 1, markTaskId: 4 }, 2), 0);
    });
    suite.test('佇列已在消化中：同批次下一招插在剩下的上一招特寫之後、本招命中之前', () => {
        // 上一招特寫（id 2）已播走，只剩本招命中 id 5
        assert.equals(batchedFrontInsertIndex([5], { batchId: 9, markTaskId: 2 }, 9), 0);
        // 上一招命中 id 1、上一招特寫 id 2 還在佇列，本招命中 id 3
        assert.equals(batchedFrontInsertIndex([1, 2, 3], { batchId: 9, markTaskId: 2 }, 9), 2);
    });
    suite.test('接線：副將署名（generalName／casterGeneralId）、同批次 castBatchId、橋接層用 batchedFrontInsertIndex 入列', () => {
        const fs = require('fs');
        const ctrl = fs.readFileSync('assets/scripts/battle/controllers/BattleController.ts', 'utf8');
        const bridge = fs.readFileSync('assets/scripts/battle/views/BattleUIBridge.ts', 'utf8');
        assert.contains(ctrl, 'generalName: caster.name, casterGeneralId: caster.id');
        assert.contains(ctrl, 'activateSupportSkill(role, target, castBatchId)');
        assert.contains(ctrl, 'casterGeneralId: entry.id, generalName: entry.name, castBatchId');
        assert.contains(bridge, 'batchedFrontInsertIndex(c.combatVisualQueue.map((t) => t.id), this._castBatchMark, castBatchId)');
        assert.contains(bridge, 'strategist: commander ? { id: pg.id, name: pg.name } : null');
    });
    suite.test('同回合重複呼叫 10 次：奧義、戰法各只嘗試一次（被精力擋或冷卻中不重試，不會每次同步都跳提示）', () => {
        const p = { ultimateDone: false, tacticDone: false, ultTriedTurn: -1, tacticTriedTurn: -1 };
        let u = 0; let t = 0;
        const hooks = { castUltimate: () => { u += 1; return 'retry' as const; }, castTactic: () => { t += 1; return 'cooling' as const; } };
        for (let i = 0; i < 10; i++) stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(`${u},${t}`, '1,1');
    });
    suite.test('下一回合會再試：同一位副將隔回合後奧義、戰法各再試一次', () => {
        const p = { ultimateDone: false, tacticDone: false, ultTriedTurn: -1, tacticTriedTurn: -1 };
        let u = 0; let t = 0;
        const hooks = { castUltimate: () => { u += 1; return 'retry' as const; }, castTactic: () => { t += 1; return 'cooling' as const; } };
        for (let i = 0; i < 3; i++) stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(`${u},${t}`, '1,1');
        for (let i = 0; i < 3; i++) stepDeputyAutoCast(p, 'Brave', { turn: 3, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(`${u},${t}`, '2,2');
    });
    suite.test('無目標（no-target）不算嘗試：同回合可再試；試過一次（retry）之後同回合不再試', () => {
        const p = { ultimateDone: false, tacticDone: false, ultTriedTurn: -1, tacticTriedTurn: -1 };
        let u = 0; let t = 0;
        const hooks = { castUltimate: () => { u += 1; return u <= 2 ? 'no-target' as const : 'retry' as const; }, castTactic: () => { t += 1; return 'no-target' as const; } };
        stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(`${u},${t}`, '2,2');
        stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(`${u},${t}`, '3,3');
        stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(`${u},${t}`, '3,4');
    });
    suite.test('接線：副將用自己的資料放奧義；被精力擋只提示一次；沒目標回 no-target', () => {
        const fs = require('fs');
        const ctrl = fs.readFileSync('assets/scripts/battle/controllers/BattleController.ts', 'utf8');
        assert.contains(ctrl, 'casterGeneral: entry.unit,');
        assert.contains(ctrl, 'quietBlock: entry.vitalityNoticed,');
        assert.contains(ctrl, 'if (result.blockedReason === \'vitality-restricted\') entry.vitalityNoticed = true;');
        assert.contains(ctrl, 'if (!target) return \'no-target\';');
    });
    suite.test('副將開場招等戰場畫面打開才放，之後的刷新照常檢查；離場後重新關上', () => {
        const bridge = Object.create(BattleUIBridge.prototype) as any;
        let runs = 0;
        bridge.ctx = { ctrl: { runDeputyAutoCast: () => { runs += 1; return 0; } } };
        bridge._deputyCastOpen = false;
        bridge.openDeputyAutoCast();
        assert.equals(1, runs, '畫面打開時放一次');
        bridge.openDeputyAutoCast();
        assert.equals(1, runs, '重複打開不重放');
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(src.includes('if (this._deputyCastOpen) c.ctrl?.runDeputyAutoCast();'), '底排同步時要先看畫面開了沒');
        assert.isTrue(/hudVeil\.show\(0\);\s+this\._deputyCastOpen = false;/.test(src), '離場要關上');
        const scene = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.isTrue(scene.indexOf('subscribeEvents({') < scene.indexOf('openDeputyAutoCast()'), '要排在訂閱事件之後');
    });

    suite.test('連放：下一招特寫開始前先收掉上一招的大字與壓暗', () => {
        const fx = new CastJuiceFx(() => null, () => 0) as any;
        const node = () => ({ active: true, isValid: true });
        fx.slamNode = node(); fx.dimNode = node(); fx.slamT = 0.1; fx.dimT = 0.1;
        fx.clearUlt();
        assert.isFalse(fx.active, '兩段演出都停');
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        const at = src.indexOf('clearCastWords?.()');
        assert.isTrue(at > 0 && at < src.indexOf('this.ultCutin.play(generalId'), '要在播特寫之前收');
    });

    suite.test('奧義落點：攻擊類落對方，輔助類落自己（直拿鏡頭跟著這一側）', () => {
        const bridge = Object.create(BattleUIBridge.prototype) as any;
        bridge._castProfileOf = (id: string) => (id === 'heal' ? 'support' : 'area');
        assert.equals('enemy', String(bridge._ultLandingSide('player', 'hit')));
        assert.equals('player', String(bridge._ultLandingSide('enemy', 'hit')));
        assert.equals('player', String(bridge._ultLandingSide('player', 'heal')));
        assert.equals('enemy', String(bridge._ultLandingSide('player', undefined)));
    });

    return suite;
}
