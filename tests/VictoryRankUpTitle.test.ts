// @spec-source → 勝利結算畫面規格書.md §4（聲望列將階提示）、PROG-2-1898（名聲達門檻升將階）
/**
 * VictoryRankUpTitle.test.ts — 勝利結算升將階提示接線（純邏輯，不跑 cc）。
 * 驗證：升階事件轉成將階名稱（取本將最高一階、只認主將）；
 * 有升階時 presentation.prestige.rankUpText 非空且含將階名；無升階時為 null。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    BattleVictoryResultConfig,
    VictoryBattleResult,
    VictoryParticipant,
    computeVictoryRewards,
} from '../assets/scripts/core/systems/BattleVictoryRewards';
import { generalRankTitle, isPlayerRankUp, rankUpTitleFromPromotions } from '../assets/scripts/core/systems/GeneralRankProgress';
import { RankUpSubscription } from '../assets/scripts/core/systems/RankUpSubscription';
import {
    VictoryNameResolver,
    VictoryTranslate,
    buildVictoryResultPresentation,
} from '../assets/scripts/ui/components/VictoryResultPresenter';

const cfg = JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data/battle-victory-result.json'), 'utf8')) as BattleVictoryResultConfig;

function winRewards() {
    const commander: VictoryParticipant = { generalId: 'g_zhao', role: 'commander', level: 12, expInLevel: 60 };
    const battle: VictoryBattleResult = {
        outcome: 'win',
        participants: [commander],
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

/** 假翻譯：key 加參數值 */
const t: VictoryTranslate = (key, params) => (params ? `${key}:${Object.values(params).join('|')}` : key);
const names: VictoryNameResolver = {
    general: (id) => `名_${id}`,
    item: (id) => `物_${id}`,
};

export function createVictoryRankUpTitleSuite(): TestSuite {
    const suite = new TestSuite('VictoryRankUpTitle 勝利結算升將階提示');

    suite.test('升階事件：取主將本場最高一階的將階名稱', () => {
        const title = rankUpTitleFromPromotions(
            [{ generalId: 'g_zhao', rank: 1 }, { generalId: 'g_zhao', rank: 2 }],
            'g_zhao',
        );
        assert.equals(generalRankTitle(2), title ?? '', '應取到第 2 階將階名稱');
    });

    suite.test('升階事件：他將的升階不顯示在主將的結算提示', () => {
        const title = rankUpTitleFromPromotions([{ generalId: 'other', rank: 1 }], 'g_zhao');
        assert.equals(undefined, title, '他將升階不應出現');
    });

    suite.test('有升階：presentation 的 rankUpText 非空且含將階名稱', () => {
        const title = rankUpTitleFromPromotions([{ generalId: 'g_zhao', rank: 1 }], 'g_zhao');
        const view = buildVictoryResultPresentation(winRewards(), cfg, names, t, 'g_zhao', { rankUpTitle: title });
        const text = view.prestige.rankUpText ?? '';
        assert.isTrue(text !== '', 'rankUpText 不可為空');
        assert.isTrue(text.includes(generalRankTitle(1)), `rankUpText 應含將階名「${generalRankTitle(1)}」，實際：${text}`);
    });

    suite.test('訂閱過濾：敵將與非本場玩家武將的升階不進提示', () => {
        assert.isFalse(isPlayerRankUp({ generalId: 'enemy_cao' }, ['g_zhao']), '敵將升階不可收');
        assert.isFalse(isPlayerRankUp({ generalId: 'g_li' }, ['g_zhao']), '未出陣的玩家武將不可收');
        assert.isTrue(isPlayerRankUp({ generalId: 'g_zhao' }, ['g_zhao']), '本場主將要收');
    });

    suite.test('連續兩場：第二場沒有升階時提示為空（不殘留第一場）', () => {
        const first = rankUpTitleFromPromotions([{ generalId: 'g_zhao', rank: 1 }], 'g_zhao');
        assert.equals(generalRankTitle(1), first ?? '');
        const second = rankUpTitleFromPromotions([], 'g_zhao');
        assert.equals(undefined, second, '第二場不可帶第一場的提示');
    });

    suite.test('無升階：presentation 的 rankUpText 為 null', () => {
        const title = rankUpTitleFromPromotions([], 'g_zhao');
        const view = buildVictoryResultPresentation(winRewards(), cfg, names, t, 'g_zhao', { rankUpTitle: title });
        assert.equals(null, view.prestige.rankUpText);
    });

    return suite;
}

export function createRankUpSubscriptionSuite(): TestSuite {
    const suite = new TestSuite('RankUpSubscription 單場升將階訂閱');

    suite.test('連打兩場：第一場的提示不殘留到第二場', () => {
        const a = new RankUpSubscription(['g_zhao'], 'battle-1');
        a.start();
        a.feed({ generalId: 'g_zhao', rank: 1 });
        assert.equals(generalRankTitle(1), a.text() ?? '');
        a.stop();
        const b = new RankUpSubscription(['g_zhao'], 'battle-2');
        b.start();
        assert.equals(undefined, b.text(), '第二場沒有升階不可帶第一場提示');
        b.stop();
    });

    suite.test('敵將與未出陣武將的升階被擋', () => {
        const s = new RankUpSubscription(['g_zhao'], 'battle-3');
        s.start();
        s.feed({ generalId: 'enemy_cao', rank: 3 });
        s.feed({ generalId: 'g_li', rank: 2 });
        assert.equals(undefined, s.text(), '他將升階不可進提示');
        s.stop();
    });

    suite.test('本場主將的升階組出含將階名稱的字串（取最高一階）', () => {
        const s = new RankUpSubscription(['g_zhao'], 'battle-4');
        s.start();
        s.feed({ generalId: 'g_zhao', rank: 1 });
        s.feed({ generalId: 'g_zhao', rank: 2 });
        assert.equals(generalRankTitle(2), s.text() ?? '');
        s.stop();
    });

    suite.test('stop 後 feed 不再影響 text()；未 start 的 feed 也不收', () => {
        const s = new RankUpSubscription(['g_zhao'], 'battle-5');
        s.feed({ generalId: 'g_zhao', rank: 1 });
        assert.equals(undefined, s.text(), '未 start 不收');
        s.start();
        s.feed({ generalId: 'g_zhao', rank: 1 });
        s.stop();
        s.feed({ generalId: 'g_zhao', rank: 2 });
        assert.equals(undefined, s.text(), 'stop 後不再收，也不殘留');
    });

    return suite;
}
