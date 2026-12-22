/**
 * FoodGrainRecord.test.ts — 季末食物換糧草寫成 B 級紀錄 food.toGrain（PROG-2-12551，使用者 12/20 選 B「只查範圍與上限」）。
 *
 * 匯率照季節兌換表（grain-exchange）；每種食物一季最多換 MAX_FOOD_TO_GRAIN_PER_GOOD 件；不認得的成品、非食物、重複列都拒絕。
 * 本機算摘要與伺服器重演用同一個 foodToGrainOutput。
 *
 * Unity 對照：EditMode Test，驗純函式與本機 adapter 的紀錄，不開 Scene。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerFoodGrainCommands } from '../assets/scripts/core/api/localserver/FoodGrainCommands';
import { foodGrainRateFor, foodToGrainOutput, MAX_FOOD_TO_GRAIN_PER_GOOD } from '../assets/scripts/core/economy/FoodGrainRecord';
import { commandResultHash } from '../assets/scripts/shared/api/CommandResultHash';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

export function createFoodGrainRecordSuite(): TestSuite {
    const suite = new TestSuite('FoodGrainRecord (季末食物換糧草紀錄 PROG-2-12551)');

    suite.test('匯率照季節兌換表：鮮魚肉春 10、冬比秋高；季序不在 1～4 退回 grainValue', () => {
        const spring = foodGrainRateFor('good_fishing', 1);
        const autumn = foodGrainRateFor('good_fishing', 3);
        const winter = foodGrainRateFor('good_fishing', 4);
        assert.equals(10, spring);
        assert.isTrue((winter ?? 0) > (autumn ?? 0));
        assert.equals(10, foodGrainRateFor('good_fishing', 0));
        assert.equals(undefined, foodGrainRateFor('good_smithing', 1), '非食物不能換糧');
        assert.equals(undefined, foodGrainRateFor('nope', 1));
    });

    suite.test('foodToGrainOutput：糧草＝數量×匯率加總；超過單項上限、重複、非食物、多欄位都丟錯', () => {
        const out = foodToGrainOutput({ season: 9, endedSeason: 1, lines: [{ goodId: 'good_fishing', count: 3 }, { goodId: 'good_tofu', count: 2 }] });
        assert.equals(9, out.season);
        assert.equals(3 * 10 + 2 * (foodGrainRateFor('good_tofu', 1) ?? 0), out.grain);
        assert.throws(() => foodToGrainOutput({ season: 9, endedSeason: 1, lines: [{ goodId: 'good_fishing', count: MAX_FOOD_TO_GRAIN_PER_GOOD + 1 }] }));
        assert.throws(() => foodToGrainOutput({ season: 9, endedSeason: 1, lines: [{ goodId: 'good_fishing', count: 1 }, { goodId: 'good_fishing', count: 1 }] }));
        assert.throws(() => foodToGrainOutput({ season: 9, endedSeason: 1, lines: [{ goodId: 'good_smithing', count: 1 }] }));
        assert.throws(() => foodToGrainOutput({ season: 9, endedSeason: 1, lines: [{ goodId: 'good_fishing', count: 1, rate: 99 }] }));
        assert.throws(() => foodToGrainOutput({ season: 9, endedSeason: 1, lines: [], grain: 500 }));
        assert.throws(() => foodToGrainOutput({ season: -1, endedSeason: 1, lines: [] }));
    });

    suite.test('food.toGrain 命令：只記錄不改狀態，寫一筆 B 級紀錄，摘要等於共用函式；參數不合法不寫紀錄', async () => {
        const records: CommandRecord[] = [];
        const api = new LocalApiAdapter({ onCommandRecord: (r) => records.push(r), configVer: () => 'cv1' });
        registerFoodGrainCommands(api);
        const args = { season: 9, endedSeason: 2, lines: [{ goodId: 'good_fishing', count: 4 }] };
        assert.isTrue(!isApiFail(await api.cmd('food.toGrain', args)));
        assert.equals(1, records.length);
        assert.equals(commandResultHash('food.toGrain', foodToGrainOutput(args)), records[0].localResultHash);
        assert.isTrue(isApiFail(await api.cmd('food.toGrain', { ...args, lines: [{ goodId: 'good_smithing', count: 1 }] })));
        assert.equals(1, records.length);
    });

    return suite;
}
