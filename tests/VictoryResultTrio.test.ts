// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §4；派工單 r52 結算三人（主將、參謀官、後勤官）
/**
 * VictoryResultTrio.test.ts — 勝利結算「三人區段」資料（純邏輯，不跑 cc）。
 * 驗證：三人依主將、參謀官、後勤官排列，每人有名字與職務；主將顯示功業變化；
 * 參謀與後勤只顯示精力變化、不含功業；拿不到戰前精力就只列職務（不估算）。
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

/** 假翻譯：key 加參數值，方便斷言用到哪些鍵 */
const t: VictoryTranslate = (key, params) => (params ? `${key}:${Object.values(params).join('|')}` : key);
const names: VictoryNameResolver = {
    general: (id) => `名_${id}`,
    item: (id) => `物_${id}`,
};

const commander: VictoryParticipant = { generalId: 'g_zhao', role: 'commander', level: 12, expInLevel: 60 };
const staff: VictoryParticipant = { generalId: 'g_sun', role: 'deployed', level: 5, expInLevel: 0 };
const logistics: VictoryParticipant = { generalId: 'g_li', role: 'deployed', level: 5, expInLevel: 0 };

const SUITE = 'VictoryResultTrio';
const suite = new TestSuite(SUITE);

suite.test('三人區段：依主將、參謀官、後勤官排列，每人有名字與職務', () => {
    const rewards = winRewards([commander, staff, logistics]);
    const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao', {
        trio: [
            { generalId: 'g_zhao', role: 'commander' },
            { generalId: 'g_sun', role: 'staff' },
            { generalId: 'g_li', role: 'logistics' },
        ],
    });
    assert.equals('g_zhao,g_sun,g_li', view.trio.map((c) => c.generalId).join(','));
    assert.equals('prebattle.role.commander,battle.support.role.staff,battle.support.role.logistics', view.trio.map((c) => c.roleText).join(','));
    assert.equals('名_g_zhao,名_g_sun,名_g_li', view.trio.map((c) => c.name).join(','));
});

suite.test('三人區段：主將顯示功業變化（careerEp）', () => {
    const rewards = winRewards([commander]);
    const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao', {
        careerEp: { g_zhao: { before: 100, after: 112 } },
        trio: [{ generalId: 'g_zhao', role: 'commander' }],
    });
    assert.equals('ui.result.victory.exp.career_gain:12', view.trio[0].lineText ?? '');
});

suite.test('三人區段：參謀與後勤只列職務、不含功業（v2）', () => {
    const rewards = winRewards([commander, staff, logistics]);
    const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao', {
        careerEp: { g_zhao: { before: 100, after: 112 } },
        trio: [
            { generalId: 'g_zhao', role: 'commander' },
            { generalId: 'g_sun', role: 'staff', vitality: { before: 80, after: 70 } },
            { generalId: 'g_li', role: 'logistics', vitality: { before: 60, after: 60 } },
        ],
    });
    assert.equals('', view.trio[1].lineText ?? '');
    assert.equals('', view.trio[2].lineText ?? '');
    assert.isTrue(!(view.trio[1].lineText ?? '').includes('vitality'), '參謀不應顯示精力');
    assert.isTrue(!(view.trio[2].lineText ?? '').includes('vitality'), '後勤不應顯示精力');
});

suite.test('三人區段：拿不到戰前精力就只列職務，不估算', () => {
    const rewards = winRewards([commander, staff]);
    const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao', {
        trio: [
            { generalId: 'g_zhao', role: 'commander' },
            { generalId: 'g_sun', role: 'staff' },
        ],
    });
    assert.equals(null, view.trio[1].lineText);
    assert.equals('battle.support.role.staff', view.trio[1].roleText);
});

suite.test('三人區段：沒有傳 trio 時為空陣列（既有呼叫不受影響）', () => {
    const rewards = winRewards([commander]);
    const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao');
    assert.equals(0, view.trio.length);
});

suite.test('升階標題與三人名單同時存在：兩者都出現在結果裡', () => {
    const rewards = winRewards([commander, staff]);
    const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao', {
        rankUpTitle: '將軍',
        trio: [
            { generalId: 'g_zhao', role: 'commander' },
            { generalId: 'g_sun', role: 'staff' },
        ],
    });
    assert.isTrue((view.prestige.rankUpText ?? '').includes('將軍'), '升階標題應出現');
    assert.equals('g_zhao,g_sun', view.trio.map((c) => c.generalId).join(','));
});

export function createVictoryResultTrioSuite(): TestSuite {
    return suite;
}
