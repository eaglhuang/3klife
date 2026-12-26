/**
 * 勝利結算獎勵入帳（使用者裁決 2026-12-22）：照畫面數字入帳、只發一份、同一場只結算一次、掉落種子固定。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { computeVictoryRewards, type BattleVictoryResultConfig } from '../assets/scripts/core/systems/BattleVictoryRewards';
import { buildVictoryBattleResult } from '../assets/scripts/core/systems/BattleVictoryFacts';
import { lostTroopsRateOf, newBattleRewardSeed, payableRewards, rewardsAsGranted, rewardsWithExtras, victoryGrantOf } from '../assets/scripts/core/systems/VictoryRewardGrant';
import { BASE_RESOURCE_CAPS } from '../assets/scripts/core/systems/ResourceCap';
import { ITEM_BATTLE_NOTE, ITEM_WOOD } from '../assets/scripts/core/systems/ItemDef';
import { buildVictoryResultPresentation } from '../assets/scripts/ui/components/VictoryResultPresenter';
import { wireLoot } from '../assets/scripts/ui/coreux/BattleResultWire';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import configJson from '../assets/resources/data/battle-victory-result.json';

const CONFIG = configJson as unknown as BattleVictoryResultConfig;

function setup(food = 500, treasuryGold = 0) {
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([{
        id: 'lead', name: '主將', faction: 'shu', gender: '男', age: 30, hp: 1000, ep: 10, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
    } as unknown as GeneralConfig]));
    session.setRandomSource(() => 0); // 舊擲骰若還在跑，木材石材寶物會全掉
    const wallet = { gold: 1000 };
    const inner = session as any;
    inner._missionWallet = { gold: () => wallet.gold, spend: () => true, grant: (n: number) => { wallet.gold += n; } };
    inner._military.food = food;
    inner._economy = { treasury: { gold: treasuryGold, grain: 0 } };
    return { session, wallet };
}

function rewardsOf(over: { slain?: number; rate?: number; random?: () => number; seed?: number } = {}) {
    const facts = buildVictoryBattleResult({
        outcome: 'win', commanderId: 'lead', commanderAlive: true, turn: 5, turnLimit: 10,
        enemyCommandersSlain: over.slain ?? 0, mvpGeneralId: 'lead', lostTroopsRate: over.rate ?? 0.1,
    });
    return computeVictoryRewards(facts, CONFIG, { seed: over.seed, random: over.random });
}

const fameOf = (s: GameSession): number => (s.roster[0] as any).generalFame ?? 0;

export function createVictoryRewardGrantSuite(): TestSuite {
    const suite = new TestSuite('VictoryRewardGrant 勝利獎勵照畫面入帳');

    suite.test('糧金、戰利品、斬將名聲照畫面入帳，且不再疊舊的一份', async () => {
        const { session, wallet } = setup();
        const rewards = rewardsOf({ slain: 1, random: () => 0 });
        await session.recordBattle(['lead'], 'player-win', { victoryGrant: victoryGrantOf(rewards) });
        const qty = (id: string) => rewards.loot.find((l) => l.id === id)?.qty ?? 0;
        assert.equals(500 + qty('food'), session.military.food);
        assert.equals(1000 + qty('gold'), wallet.gold);
        assert.equals(qty(ITEM_WOOD), session.itemCount(ITEM_WOOD));
        assert.isTrue(qty(ITEM_BATTLE_NOTE) > 0);
        assert.equals(qty(ITEM_BATTLE_NOTE), session.itemCount(ITEM_BATTLE_NOTE));
        assert.equals(rewards.prestige.fame, fameOf(session));
    });

    suite.test('畫面沒掉落時不會由舊擲骰偷給', async () => {
        const { session } = setup();
        await session.recordBattle(['lead'], 'player-win', { victoryGrant: victoryGrantOf(rewardsOf({ random: () => 0.999 })) });
        assert.equals(0, session.itemCount(ITEM_WOOD));
    });

    suite.test('同一場重複結算不再發獎；下一場照常', async () => {
        const { session, wallet } = setup();
        const victoryGrant = victoryGrantOf(rewardsOf({ slain: 1, random: () => 0 }));
        const once = { victoryGrant, battleClaimId: 'battle-1' };
        await Promise.all([session.recordBattle(['lead'], 'player-win', once), session.recordBattle(['lead'], 'player-win', once)]);
        await session.recordBattle(['lead'], 'enemy-win', once);
        const [gold, food, fame] = [wallet.gold, session.military.food, fameOf(session)];
        assert.equals(1000 + victoryGrant.gold, gold);
        assert.equals(500 + victoryGrant.food, food);
        assert.equals(35, fame);
        await session.recordBattle(['lead'], 'player-win', { victoryGrant, battleClaimId: 'battle-2' });
        assert.equals(gold + victoryGrant.gold, wallet.gold);
    });

    suite.test('敗北即使帶著入帳單也不發', async () => {
        const { session, wallet } = setup();
        await session.recordBattle(['lead'], 'enemy-win', { victoryGrant: victoryGrantOf(rewardsOf({ slain: 1, random: () => 0 })) });
        assert.equals(1000, wallet.gold);
        assert.equals(0, session.itemCount(ITEM_WOOD));
        assert.equals(5, fameOf(session));
    });

    suite.test('倉庫滿：畫面改成實際入帳值並標已滿', async () => {
        const { session } = setup(BASE_RESOURCE_CAPS.food - 50);
        const cap = session.military.foodCap;
        (session as any)._military.food = cap - 50;
        const rewards = rewardsOf({ random: () => 0.999 });
        const settled = await session.recordBattle(['lead'], 'player-win', { victoryGrant: victoryGrantOf(rewards) });
        assert.equals(cap, session.military.food);
        const granted = rewardsAsGranted(rewards, settled.aftermath!);
        const view = buildVictoryResultPresentation(granted.rewards, CONFIG, { general: (i) => i, item: (i) => i },
            (k) => (k === 'ui.result.victory.loot.capped' ? '（已滿）' : k), 'lead', { capped: granted.capped });
        assert.equals('+50（已滿）', wireLoot(view.loot).find((l) => l.id === 'food')!.value);
    });

    suite.test('掉落：同種子相同、不同種子會變；每場種子為正整數', () => {
        const drops = (seed: number) => JSON.stringify(rewardsOf({ seed }).loot);
        assert.equals(drops(77), drops(77));
        assert.isTrue(new Set(Array.from({ length: 30 }, (_, i) => drops(i + 1))).size > 1);
        assert.isTrue(newBattleRewardSeed(() => 0) > 0);
    });

    suite.test('戰損率：損兵÷出兵決定第 2 星；沒有帳本不猜', () => {
        assert.equals(0.25, lostTroopsRateOf({ lostTroops: 25, returnedTroops: 75 }));
        assert.equals(0, lostTroopsRateOf({ lostTroops: 0, returnedTroops: 0 }));
        assert.equals(undefined, lostTroopsRateOf(null));
        assert.equals(1, rewardsOf({ rate: 0.5 }).stars);
        assert.equals(3, rewardsOf({ rate: 0.4 }).stars);
    });

    suite.test('不會入帳的不顯示：教學戰戰利品、不在名冊的武將、天下影響', () => {
        const r = payableRewards(rewardsOf({ slain: 1 }), { teaching: true, commanderInRoster: false });
        assert.equals(0, r.loot.length); assert.equals(0, r.exp.length);
        assert.equals(0, r.prestige.fame); assert.equals(0, r.prestige.worldInfluence);
    });

    suite.test('經驗列顯示名冊真實功業，不顯示沒有存檔的戰鬥等級', () => {
        const view = buildVictoryResultPresentation(rewardsOf(), CONFIG, { general: (i) => i, item: (i) => i },
            (k, p) => `${k}:${p?.n ?? ''}`, 'lead', { careerEp: { lead: { before: 10, after: 12 } } });
        assert.equals('ui.result.victory.exp.career:12', view.exp[0].levelText);
        assert.equals('ui.result.victory.exp.career_gain:2', view.exp[0].gainText);
        assert.equals(null, view.exp[0].levelUpText);
    });

    suite.test('另外入帳的軍令狀、教官券、單挑名聲併進畫面；沒有就原樣', () => {
        const base = payableRewards(rewardsOf(), { teaching: true, commanderInRoster: true });
        assert.isTrue(rewardsWithExtras(base, {}, 'lead', 8) === base);
        const shown = rewardsWithExtras(base, { quickResolveWrits: 1, firstBattleTickets: 5, duelFame: { lead: 15, other: 15 } }, 'lead', 8);
        assert.equals('mentorTickets:5,ITEM_QUICK_RESOLVE_WRIT:1', shown.loot.map((l) => `${l.id}:${l.qty}`).join(','));
        assert.equals(base.prestige.fame + 15, shown.prestige.fame);
        const view = buildVictoryResultPresentation(shown, CONFIG, { general: (i) => i, item: (i) => i }, (k) => k, 'lead');
        assert.equals(null, view.lootEmptyText);
        assert.equals(2, rewardsWithExtras({ ...base, loot: Array.from({ length: 8 }, () => shown.loot[0]) }, { quickResolveWrits: 1, firstBattleTickets: 5 }, 'lead', 8).lootOverflow);
    });

    return suite;
}
