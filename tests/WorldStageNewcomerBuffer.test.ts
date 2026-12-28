/**
 * WorldStageNewcomerBuffer.test.ts — 新手緩衝（第 2 年春、夏）不抽「未經玩家選擇就扣交情」的事件
 */
import { TestSuite, assert } from './TestRunner';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { directWorldStage, loadWorldStageData, type WorldStageData } from '../assets/scripts/core/systems/WorldStageDirector';

const nations = createRivalWorld().nations;

/** 目錄只留指定條目，讓抽籤必中 */
function only(ids: readonly string[]): WorldStageData {
    const base = loadWorldStageData();
    return {
        ...base,
        catalog: base.catalog.filter((e) => ids.includes(e.id)),
        tuning: { ...base.tuning, warDeclaration: { ...base.tuning.warDeclaration, baseChance: 1, maxChance: 1 } },
    };
}

function drawn(season: number, ids: readonly string[]): number {
    const data = only(ids);
    let total = 0;
    for (let seed = 0; seed < 20; seed++) total += directWorldStage({ season, nations, seed, data }).events.filter((e) => ids.includes(String(e.entryId))).length;
    return total;
}

export function createWorldStageNewcomerBufferSuite(): TestSuite {
    const suite = new TestSuite('WorldStage newcomer buffer');
    const declarations = ['war_declare_formal', 'war_declare_grievance'];
    const others = ['war_player_border_probe', 'assassination_player_attempt'];

    suite.test('第 2 年春、夏不下戰書、不問罪', () => {
        for (const season of [4, 5]) assert.equals(0, drawn(season, declarations), `season ${season}`);
    });
    suite.test('第 2 年春、夏不抽邊境挑釁、行刺', () => {
        for (const season of [4, 5]) assert.equals(0, drawn(season, others), `season ${season}`);
    });
    suite.test('第 2 年秋起與第 3 年照舊', () => {
        for (const season of [6, 7, 8]) {
            assert.isTrue(drawn(season, declarations) > 0, `declare ${season}`);
            assert.isTrue(drawn(season, others) > 0, `other ${season}`);
        }
    });
    return suite;
}
