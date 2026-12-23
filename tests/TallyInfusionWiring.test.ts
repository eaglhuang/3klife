/**
 * TallyInfusionWiring.test.ts — 虎符灌注進戰場的接線測試（修：灌注加成進戰場）。
 *
 * 鎖住：出陣讀虎符時（BattleScene.tallyInfoOf）會把卡的模板 id 送進灌注查詢，
 * 查到的層級帶進 infusionLevel；沒有查詢函式時視為 0。
 * BattleScene 本身載不進 headless 測試，所以接線邏輯抽成 tallyBattleInfoWithInfusion 測。
 */
import { TestSuite, assert } from './TestRunner';
import type { TigerTallyCard } from '../assets/scripts/core/models/TigerTallyCard';
import { tallyBattleInfoWithInfusion } from '../assets/scripts/core/systems/TigerTallyStar';

const card = (templateId: string): TigerTallyCard => ({
    uid: 'card-1', templateId, sourceGeneralUid: 'gen-1', quality: 'SR', score: 0, source: 'reward', producedSeason: 1, stars: 3,
} as unknown as TigerTallyCard);

export function createTallyInfusionWiringSuite(): TestSuite {
    const suite = new TestSuite('TallyInfusionWiring（虎符灌注進戰場接線）');

    suite.test('出陣讀虎符會用卡的模板 id 查灌注層級並帶入', () => {
        const asked: string[] = [];
        const info = tallyBattleInfoWithInfusion(card('tiger-tally-long-dan'), (id) => { asked.push(id); return 3; });
        assert.equals('tiger-tally-long-dan', asked[0]);
        assert.equals(3, info.infusionLevel);
        assert.equals('tiger-tally-long-dan', info.templateId);
        assert.equals(3, info.star);
    });

    suite.test('沒有灌注查詢函式時視為 0（舊行為）', () => {
        assert.equals(0, tallyBattleInfoWithInfusion(card('tiger-tally-long-dan'), null).infusionLevel);
        assert.equals(0, tallyBattleInfoWithInfusion(card('tiger-tally-long-dan'), undefined).infusionLevel);
    });

    return suite;
}
