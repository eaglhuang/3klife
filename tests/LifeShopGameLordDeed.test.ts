/**
 * LifeShopGameLordDeed.test.ts — 採買小玩法成功計入主公小事 trade（PROG-2-11526）
 * 覆蓋：雜貨鋪（mkt_grocery）成功入帳才通知一次；bad 檔、練習被拒、獎勵未入帳都不計；
 * 其他店面不計；每次玩法一筆；未提供 lordDeed 時不影響結算。
 */
import { assert, TestSuite } from './TestRunner';
import { settleShopPlay, PURCHASE_GAME_SCENE_ID } from '../assets/scripts/ui/life/LifeShopGameSettle';
import type { ShopSettleDef, ShopSettlePorts, ShopRewardOutcome } from '../assets/scripts/ui/life/LifeShopGameSettle';
import type { ApplyPracticeOutcome } from '../assets/scripts/core/life/LifeSkillPracticeSave';

const GROCERY: ShopSettleDef = {
    sceneId: PURCHASE_GAME_SCENE_ID,
    skill: null,
    gain: {
        good: { bundleId: 'G', prof: 0, msgKey: 'x' },
        ok: { bundleId: 'O', prof: 0, msgKey: 'x' },
        bad: { bundleId: 'B', prof: 0, msgKey: 'x' },
    },
};
const SMITHY: ShopSettleDef = {
    sceneId: 'mkt_smithy',
    skill: 'smithing',
    gain: {
        good: { bundleId: 'SG', prof: 3, msgKey: 'x' },
        ok: { bundleId: 'SO', prof: 2, msgKey: 'x' },
        bad: { bundleId: 'SB', prof: 1, msgKey: 'x' },
    },
};
const REWARD_OK: ShopRewardOutcome = { ok: true, silver: 10, items: [] };
const REWARD_FAIL: ShopRewardOutcome = { ok: false, silver: 0, items: [] };
const PRACTICE_OK: ApplyPracticeOutcome = { ok: true, save: undefined, skillId: 'smithing', gained: 3, expBefore: 0, expAfter: 3, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false };
const PRACTICE_REFUSED: ApplyPracticeOutcome = { ok: false, reason: 'quotaExhausted', save: undefined, skillId: 'smithing', gained: 0, expBefore: 0, expAfter: 0, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false };

function portsWith(reward: ShopRewardOutcome, practice: ApplyPracticeOutcome = PRACTICE_OK): { ports: ShopSettlePorts; deeds: { n: number } } {
    const deeds = { n: 0 };
    const ports: ShopSettlePorts = {
        practice: async () => practice,
        claim: async () => reward,
        quota: () => true,
        lordDeed: () => { deeds.n += 1; },
    };
    return { ports, deeds };
}

export function createLifeShopGameLordDeedSuite(): TestSuite {
    const suite = new TestSuite('LifeShopGameLordDeed (PROG-2-11526)');

    suite.test('採買店面代號是 mkt_grocery', () => {
        assert.equals('mkt_grocery', PURCHASE_GAME_SCENE_ID);
    });

    suite.test('採買 good／ok 入帳成功：各通知一次', async () => {
        for (const tier of ['good', 'ok'] as const) {
            const { ports, deeds } = portsWith(REWARD_OK);
            await settleShopPlay(ports, GROCERY, tier, 'g1', `p-${tier}`, { bonus: null });
            assert.equals(1, deeds.n);
        }
    });

    suite.test('採買 bad 檔不計主公小事', async () => {
        const { ports, deeds } = portsWith(REWARD_OK);
        await settleShopPlay(ports, GROCERY, 'bad', 'g1', 'p-bad', { bonus: null });
        assert.equals(0, deeds.n);
    });

    suite.test('採買獎勵未入帳不計主公小事', async () => {
        const { ports, deeds } = portsWith(REWARD_FAIL);
        await settleShopPlay(ports, GROCERY, 'good', 'g1', 'p-fail', { bonus: null });
        assert.equals(0, deeds.n);
    });

    suite.test('其他店面（非採買）即使成功也不計主公小事', async () => {
        const { ports, deeds } = portsWith(REWARD_OK);
        await settleShopPlay(ports, SMITHY, 'good', 'g', 'p-smithy', { bonus: null });
        assert.equals(0, deeds.n);
    });

    suite.test('練習被拒（次數用完）時不領獎勵、也不計主公小事', async () => {
        const { ports, deeds } = portsWith(REWARD_OK, PRACTICE_REFUSED);
        const groceryWithSkill: ShopSettleDef = { ...GROCERY, skill: 'smithing', gain: { ...GROCERY.gain, good: { bundleId: 'G', prof: 1, msgKey: 'x' } } };
        const r = await settleShopPlay(ports, groceryWithSkill, 'good', 'g', 'p-refused', { bonus: null });
        assert.isTrue(r.refused);
        assert.equals(0, deeds.n);
    });

    suite.test('每次玩法一筆：連玩三次計三筆；未提供 lordDeed 時結算照常', async () => {
        const { ports, deeds } = portsWith(REWARD_OK);
        for (let i = 0; i < 3; i += 1) await settleShopPlay(ports, GROCERY, 'ok', 'g1', `p${i}`, { bonus: null });
        assert.equals(3, deeds.n);

        const bare: ShopSettlePorts = { practice: async () => PRACTICE_OK, claim: async () => REWARD_OK, quota: () => true };
        const r = await settleShopPlay(bare, GROCERY, 'good', 'g1', 'p-bare', { bonus: null });
        assert.equals(false, r.refused);
        assert.isTrue(r.reward !== null && r.reward.ok);
    });

    return suite;
}
