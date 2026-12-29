// @spec-source → 派工單 r52 結算三人（主將、參謀官、後勤官）v2：三人走經驗格多人模式
/**
 * VictoryResultTrioRender.test.ts — 結算經驗格的文字來源（純邏輯，不跑 cc）。
 * VictoryResultComposite 寫進 expCell 的內容就是 expSlotsWithTrio 的輸出，這裡斷言：
 * 三個名字都在；參謀與後勤只有職務、沒有精力文字、沒有進度條。
 */
import { assert, TestSuite } from './TestRunner';
import {
    BattleVictoryResultConfig,
    VictoryBattleResult,
    VictoryParticipant,
    computeVictoryRewards,
} from '../assets/scripts/core/systems/BattleVictoryRewards';
import {
    VictoryNameResolver,
    VictoryTranslate,
    buildVictoryResultPresentation,
    expSlotsWithTrio,
} from '../assets/scripts/ui/components/VictoryResultPresenter';
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..');
const cfg = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/battle-victory-result.json'), 'utf8')) as BattleVictoryResultConfig;

function winRewards(participants: VictoryParticipant[]) {
    const battle: VictoryBattleResult = {
        outcome: 'win',
        participants,
        ourAvgLevel: 10,
        enemyAvgLevel: 10,
        lostTroopsRate: 0.3,
        commanderAlive: true,
        roundsUsedRatio: 0.5,
        generalsFallen: 0,
        enemyCommandersSlain: 1,
        cityCaptured: true,
    };
    return computeVictoryRewards(battle, cfg, { random: () => 0.99 });
}

const t: VictoryTranslate = (key, params) => (params ? `${key}:${Object.values(params).join('|')}` : key);
const names: VictoryNameResolver = {
    general: (id) => `名_${id}`,
    item: (id) => `物_${id}`,
};

const commander: VictoryParticipant = { generalId: 'g_zhao', role: 'commander', level: 12, expInLevel: 60 };
const staff: VictoryParticipant = { generalId: 'g_sun', role: 'deployed', level: 5, expInLevel: 0 };
const logistics: VictoryParticipant = { generalId: 'g_li', role: 'deployed', level: 5, expInLevel: 0 };

const suite = new TestSuite('VictoryResultTrioRender');

suite.test('結算經驗格：三個名字都在，參謀與後勤沒有精力文字與進度條', () => {
    // 與 BattleUIBridge 相同：經驗列只留主將（有功業資料的）
    const rewards = winRewards([commander, staff, logistics]);
    const onlyCommander = { ...rewards, exp: rewards.exp.filter((e) => e.generalId === 'g_zhao') };
    const view = buildVictoryResultPresentation(onlyCommander, cfg, names, t, 'g_zhao', {
        careerEp: { g_zhao: { before: 100, after: 112 } },
        trio: [
            { generalId: 'g_zhao', role: 'commander' },
            { generalId: 'g_sun', role: 'staff', vitality: { before: 80, after: 70 } },
            { generalId: 'g_li', role: 'logistics', vitality: { before: 60, after: 60 } },
        ],
    });
    const cells = expSlotsWithTrio(view);
    const texts = cells.flatMap((c) => [c.name, c.levelText, c.gainText ?? '']).join('\n');

    assert.isTrue(texts.includes('名_g_zhao'), '主將名字要在畫面文字裡');
    assert.isTrue(texts.includes('名_g_sun'), '參謀官名字要在畫面文字裡');
    assert.isTrue(texts.includes('名_g_li'), '後勤官名字要在畫面文字裡');

    const sun = cells.find((c) => c.generalId === 'g_sun');
    const li = cells.find((c) => c.generalId === 'g_li');
    assert.equals('battle.support.role.staff', sun?.levelText ?? '');
    assert.equals('battle.support.role.logistics', li?.levelText ?? '');
    for (const c of [sun, li]) {
        assert.isTrue(c !== undefined && c.roleOnly, '參謀與後勤是只列職務的格');
        assert.isTrue(!(c?.gainText ?? '').includes('vitality'), '參謀與後勤不寫精力');
        assert.isTrue(!(c?.levelText ?? '').includes('vitality'), '職務欄不寫精力');
    }
});

suite.test('結算經驗格：主將格照舊有功業與精力，沒有參謀或後勤時不補格', () => {
    const view = buildVictoryResultPresentation(winRewards([commander]), cfg, names, t, 'g_zhao', {
        careerEp: { g_zhao: { before: 100, after: 112 } },
        trio: [{ generalId: 'g_zhao', role: 'commander' }],
    });
    const cells = expSlotsWithTrio(view);
    assert.equals(1, cells.length);
    assert.isTrue(!cells[0].roleOnly, '主將格不是只列職務');
});

export function createVictoryResultTrioRenderSuite(): TestSuite {
    return suite;
}
