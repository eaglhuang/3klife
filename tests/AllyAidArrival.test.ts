/**
 * AllyAidArrival.test.ts — 盟軍援軍戰場到場（PROG-2-12167）
 *
 * 鎖住：第 2 回合才到、只到一次、挑路分散到我方最少的路、全滅算休養、四語系提示齊全。
 */
import { TestSuite, assert } from './TestRunner';
import { allyAidStatusFromUnits, isAllyArrivalDue, loadAllyAidBattleTuning, pickAllyArrivalLanes } from '../assets/scripts/core/systems/diplomacy/AllyAidArrival';
import * as fs from 'fs';
import * as path from 'path';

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

    suite.test('到場提示四語系都有', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const p = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts', `ALLYAID.${loc}.json`);
            const d = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, string>;
            assert.isTrue(typeof d['battle.ally.arrived'] === 'string' && d['battle.ally.arrived'].includes('{0}'), loc);
        }
    });

    return suite;
}
