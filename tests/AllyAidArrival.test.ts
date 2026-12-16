import * as fs from 'fs';
import * as path from 'path';
/**
 * AllyAidArrival.test.ts — 盟軍援軍戰場到場（PROG-2-12167）
 *
 * 鎖住：第 2 回合才到、只到一次、挑路分散到我方最少的路、全滅算休養。
 */
import { TestSuite, assert } from './TestRunner';
import { allyLaneScore, pickLaneByScore, allyAidStatusFromUnits, isAllyArrivalDue, loadAllyAidBattleTuning, pickAllyArrivalLanes } from '../assets/scripts/core/systems/diplomacy/AllyAidArrival';

export function createAllyAidArrivalSuite(): TestSuite {
    const suite = new TestSuite('AllyAidArrival (盟軍援軍戰場到場 PROG-2-12167)');
    const tuning = loadAllyAidBattleTuning();

    suite.test('第 2 回合才到場；第 1 回合不到；到過就不再到', () => {
        assert.equals(2, tuning.arrivalTurn);
        assert.isFalse(isAllyArrivalDue(1, false, tuning));
        assert.isTrue(isAllyArrivalDue(2, false, tuning));
        assert.isTrue(isAllyArrivalDue(5, false, tuning), '晚一點檢查也要補到');
        assert.isFalse(isAllyArrivalDue(3, true, tuning));
    });

    suite.test('挑路：先走我方最少的路，三隊盡量分散', () => {
        const lanes = pickAllyArrivalLanes([0, 1, 2, 3, 4], [3, 0, 2, 0, 1], 3, () => 0);
        assert.equals(3, lanes.length);
        assert.equals(3, new Set(lanes).size, '三隊不重複路');
        assert.isTrue(lanes.includes(1) && lanes.includes(3), '空路先補');
    });

    suite.test('開放路不足時只出能出的隊數；沒有開放路就空', () => {
        assert.equals(1, pickAllyArrivalLanes([2], [0, 0, 0, 0, 0], 3, () => 0).length);
        assert.equals(0, pickAllyArrivalLanes([], [0, 0, 0, 0, 0], 3, () => 0).length);
    });

    suite.test('狀態：沒到場或有人活著算完好；到場後全滅算受傷休養', () => {
        assert.equals('intact', allyAidStatusFromUnits(false, 0));
        assert.equals('intact', allyAidStatusFromUnits(true, 2));
        assert.equals('defeated', allyAidStatusFromUnits(true, 0));
    });

    suite.test('定案數值：強度不打折、第 2 回合、挑路依 §5.11（使用者 12/12 本人確認）', () => {
        assert.isFalse(tuning.militia, '不打折');
        assert.equals(2, tuning.arrivalTurn);
        assert.equals('laneScore', tuning.lanePick);
        assert.equals(1.0, tuning.laneWeights.pressure);
        assert.equals(0.8, tuning.laneWeights.gap);
        assert.equals(0.6, tuning.laneWeights.danger);
    });

    suite.test('§5.11 算分：好戰愛壓力路、謹慎躲危險路、同分取中路', () => {
        const w = tuning.laneWeights;
        const hot = { pressure: 1, gap: 0, danger: 0 }, cold = { pressure: 0, gap: 0, danger: 0 };
        assert.isTrue(allyLaneScore(hot, { aggression: 90 }, w) > allyLaneScore(hot, { aggression: 10 }, w));
        const risky = { pressure: 0, gap: 0, danger: 1 };
        assert.isTrue(allyLaneScore(risky, { caution: 90 }, w) < allyLaneScore(risky, { caution: 10 }, w));
        assert.equals(2, pickLaneByScore([0, 1, 2, 3, 4], [cold, cold, cold, cold, cold], {}, w, 5)!, '全同分取中路');
        assert.equals(0, pickLaneByScore([0, 1, 2], [hot, cold, cold], { aggression: 80 }, w, 3)!);
        assert.isTrue(pickLaneByScore([], [], {}, w, 5) === null);
    });

    suite.test('到場標記要等真的生成單位：一隊都沒生成不算到場，且到場提示帶路號並通知畫面（PROG-2-12237）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'battle', 'controllers', 'BattleController.ts'), 'utf-8');
        const body = src.slice(src.indexOf('private maybeArriveAlly'));
        const spawnAt = body.indexOf('allyAidUnits.push');
        const arrivedAt = body.indexOf('this.allyAidArrived = true');
        assert.isTrue(spawnAt > 0 && arrivedAt > spawnAt, '到場旗標必須在生成之後才設');
        assert.isTrue(/allyAidUnits\.length === 0\) return/.test(body), '沒生成就返回，下回合再試');
        assert.isTrue(body.includes('battle.ally.arrived_lanes') && body.includes('onAllyAidChanged'));
    });

    return suite;
}
