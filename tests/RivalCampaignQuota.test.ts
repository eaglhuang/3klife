/**
 * RivalCampaignQuota.test.ts — 征伐每季 2 次（PROG-2-12437）
 * 驗證：兩次後被擋、換季歸零、取消不扣、舊存檔可讀、次數放資料 JSON、第一場不被擋、不影響宣戰。
 */
import { TestSuite, assert } from './TestRunner';
import { RivalDiplomacyController } from '../assets/scripts/ui/core/RivalDiplomacyController';
import { createRivalWorld, declareWar, normalizeRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { campaignSortiesLeft, campaignSortiesPerSeason, campaignSortiesUsed, recordCampaignSortie } from '../assets/scripts/core/systems/RivalCampaignQuota';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const SQUAD = [{ name: '關羽', str: 97, int: 75, lea: 95 }, { name: '張飛', str: 98, int: 30, lea: 85 }];

function harness(season = { value: 1 }) {
    const state = { world: createRivalWorld() as RivalWorld, gold: 0, battles: 0 };
    const controller = new RivalDiplomacyController({
        world: () => state.world,
        setWorld: async (w) => { state.world = w; },
        squad: () => SQUAD,
        gold: () => state.gold,
        spendGold: () => false,
        grantGold: (n) => { state.gold += n; },
        random: () => 0.5,
        season: () => season.value,
        recordBattle: () => { state.battles++; },
    });
    return { state, controller, season };
}

export function createRivalCampaignQuotaSuite(): TestSuite {
    const suite = new TestSuite('RivalCampaignQuota');

    suite.test('次數 2 放資料 JSON，不寫死', () => {
        const file = path.resolve(__dirname, '../assets/resources/data/world-stage/campaign-quota-tuning.json');
        const json = JSON.parse(fs.readFileSync(file, 'utf8')) as { sortiesPerSeason: number };
        assert.equals(2, json.sortiesPerSeason);
        assert.equals(json.sortiesPerSeason, campaignSortiesPerSeason());
        const world = createRivalWorld();
        assert.equals(5, campaignSortiesLeft(world, 1, 5));
    });

    suite.test('同一季打兩次後第三次被擋，按鈕變灰且給白話說明、不開戰', async () => {
        const { state, controller } = harness();
        assert.equals(true, controller.getFlowView().enabled.btnCampaign, '第一場不被擋');
        controller.select(5);
        await controller.campaign();
        assert.equals(1, controller.sortiesLeft());
        await controller.campaign();
        assert.equals(0, controller.sortiesLeft());
        const goldAfterTwo = state.gold;
        await controller.campaign();
        assert.equals(2, state.battles, '第三次沒有開戰');
        assert.equals(goldAfterTwo, state.gold, '第三次沒有發黃金');
        const view = controller.getFlowView();
        assert.equals(false, view.enabled.btnCampaign);
        assert.isTrue(view.texts.campaignLimitLabel.includes('下一季再來'), view.texts.campaignLimitLabel);
        assert.isTrue(view.texts.resultLabel.includes('下一季再來'), view.texts.resultLabel);
    });

    suite.test('次數不分勢力，全部加總；換季歸零', async () => {
        const { controller, season, state } = harness();
        controller.select(5);
        await controller.campaign();
        controller.select(4);
        await controller.campaign();
        assert.equals(2, campaignSortiesUsed(state.world, 1));
        assert.equals(0, controller.sortiesLeft());
        season.value = 2;
        assert.equals(2, controller.sortiesLeft());
        assert.equals(true, controller.getFlowView().enabled.btnCampaign);
        await controller.campaign();
        assert.equals(1, controller.sortiesLeft());
    });

    suite.test('取消不扣：沒呼叫 campaign 就沒有記錄；宣戰不算征伐', async () => {
        const { controller, state } = harness();
        controller.getFlowView();
        assert.equals(2, controller.sortiesLeft());
        const war = declareWar(state.world, 'wei');
        assert.equals(2, campaignSortiesLeft(war.world, 1));
        const rec = recordCampaignSortie(state.world, 'wei', 1);
        assert.equals(1, campaignSortiesLeft(rec, 1));
        assert.equals(2, campaignSortiesLeft(state.world, 1), '原世界不變');
    });

    suite.test('舊存檔沒有欄位視為 0 次；新欄位存檔來回保留；JSON 不含新頂層欄位', async () => {
        const legacy = normalizeRivalWorld(JSON.parse(JSON.stringify(createRivalWorld())));
        assert.equals(0, campaignSortiesUsed(legacy, 1));
        assert.equals(2, campaignSortiesLeft(legacy, 1));
        const { controller, state } = harness();
        controller.select(5);
        await controller.campaign();
        const saved = JSON.parse(JSON.stringify(state.world)) as Record<string, unknown>;
        assert.equals('nations', Object.keys(saved).join(','), 'rivals 仍只有 nations，不新增欄位');
        const loaded = normalizeRivalWorld(saved);
        assert.equals(1, campaignSortiesUsed(loaded, 1));
        assert.equals(0, campaignSortiesUsed(loaded, 2));
    });

    suite.test('沒傳季序的舊呼叫端不受限制', async () => {
        const state = { world: createRivalWorld() as RivalWorld };
        const controller = new RivalDiplomacyController({
            world: () => state.world, setWorld: async (w) => { state.world = w; }, squad: () => SQUAD,
            gold: () => 0, spendGold: () => false, grantGold: () => undefined, random: () => 0.5,
        });
        assert.equals(null, controller.sortiesLeft());
        await controller.campaign(); await controller.campaign(); await controller.campaign();
        assert.equals(true, controller.getFlowView().enabled.btnCampaign);
    });

    return suite;
}
