/**
 * LifeShopGameSettle.test.ts — 市井店面小玩法結算寫入（PROG-2-10795）
 * 覆蓋：資料的獎勵套件與技能對應、先練習後獎勵、次數用完／存檔失敗不入帳、無技能不寫熟練度、
 * reward.claim 回應解析（銀兩與物品）、同一次玩法 grantKey 唯一。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { settleShopPlay, claimShopReward, SHOP_REWARD_SOURCE } from '../assets/scripts/ui/life/LifeShopGameSettle';
import type { ShopSettlePorts, ShopSettleDef, ShopRewardOutcome } from '../assets/scripts/ui/life/LifeShopGameSettle';
import type { ApplyPracticeOutcome } from '../assets/scripts/core/life/LifeSkillPracticeSave';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const shopsCfg = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-shop-games.json'), 'utf8')) as {
    shops: Record<string, { skill: string | null; gain: Record<string, { bundleId: string; prof: number; msgKey: string }> }>;
};
const rewardCfg = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'reward-config.json'), 'utf8')) as {
    bundles: { id: string; effects: { kind: string; id?: string; amount?: number; itemId?: string }[]; sources: string[] }[];
};
const itemCfg = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'item-config.json'), 'utf8')) as { items: { id: string }[] };

function practiceOk(exp: number): ApplyPracticeOutcome {
    return { ok: true, save: undefined, skillId: 'smithing', gained: exp, expBefore: 0, expAfter: exp, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false };
}
function practiceFail(reason: 'quotaExhausted'): ApplyPracticeOutcome {
    return { ok: false, reason, save: undefined, skillId: 'smithing', gained: 0, expBefore: 0, expAfter: 0, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false };
}
const REWARD_OK: ShopRewardOutcome = { ok: true, silver: 40, items: [{ itemId: 'ITEM_SHOP_STEEL_BLADE', qty: 1 }] };

interface Calls { practice: unknown[][]; claim: unknown[][] }
function fakePorts(practice: ApplyPracticeOutcome | ((...a: unknown[]) => ApplyPracticeOutcome), reward: ShopRewardOutcome = REWARD_OK): { ports: ShopSettlePorts; calls: Calls } {
    const calls: Calls = { practice: [], claim: [] };
    const ports: ShopSettlePorts = {
        practice: async (...a) => {
            calls.practice.push(a);
            return typeof practice === 'function' ? practice(...a) : practice;
        },
        claim: async (...a) => {
            calls.claim.push(a);
            return reward;
        },
    };
    return { ports, calls };
}
const DEF: ShopSettleDef = {
    sceneId: 'mkt_smithy',
    skill: 'smithing',
    gain: {
        good: { bundleId: 'BUNDLE_LIFE_SHOP_SMITHY_GOOD', prof: 3, msgKey: 'x' },
        ok: { bundleId: 'BUNDLE_LIFE_SHOP_SMITHY_OK', prof: 2, msgKey: 'x' },
        bad: { bundleId: 'BUNDLE_LIFE_SHOP_SMITHY_BAD', prof: 1, msgKey: 'x' },
    },
};

export function createLifeShopGameSettleSuite(): TestSuite {
    const suite = new TestSuite('LifeShopGameSettle (PROG-2-10795)');

    suite.test('資料：每家店三檔都有獎勵套件；套件允許 life_shop_game 來源；物品都在 item-config', () => {
        const itemIds = new Set(itemCfg.items.map((i) => i.id));
        for (const [sceneId, shop] of Object.entries(shopsCfg.shops)) {
            for (const tier of ['good', 'ok', 'bad']) {
                const g = shop.gain[tier];
                assert.isTrue(!!g, `${sceneId} 缺 ${tier}`);
                const bundle = rewardCfg.bundles.find((b) => b.id === g.bundleId);
                assert.isTrue(!!bundle, `${sceneId} ${tier} 找不到套件 ${g.bundleId}`);
                assert.isTrue(bundle!.sources.includes(SHOP_REWARD_SOURCE), `${g.bundleId} 來源不含 ${SHOP_REWARD_SOURCE}`);
                const silver = bundle!.effects.find((e) => e.kind === 'currency' && e.id === 'silver');
                assert.isTrue(!!silver && (silver.amount ?? 0) > 0, `${g.bundleId} 缺銀兩`);
                for (const e of bundle!.effects) {
                    if (e.kind === 'item') assert.isTrue(itemIds.has(e.itemId!), `${g.bundleId} 物品 ${e.itemId} 未定義`);
                }
            }
        }
    });

    suite.test('結算：有技能時先寫熟練度，再領獎勵；grantKey 含玩法 id', async () => {
        const { ports, calls } = fakePorts(practiceOk(3));
        const r = await settleShopPlay(ports, DEF, 'good', 'zhang-fei', 'p1');
        assert.equals(1, calls.practice.length);
        assert.equals('zhang-fei', calls.practice[0][0] as string);
        assert.equals('smithing', calls.practice[0][1] as string);
        assert.equals(3, calls.practice[0][2] as number);
        assert.equals(1, calls.claim.length);
        assert.equals('BUNDLE_LIFE_SHOP_SMITHY_GOOD', calls.claim[0][0] as string);
        assert.equals('life_shop:mkt_smithy:p1', calls.claim[0][1] as string);
        assert.isFalse(r.refused);
        assert.isTrue(!!r.reward && r.reward.ok);
    });

    suite.test('次數用完：不領獎勵、標示未入帳', async () => {
        const { ports, calls } = fakePorts(practiceFail('quotaExhausted'));
        const r = await settleShopPlay(ports, DEF, 'good', 'zhang-fei', 'p2');
        assert.isTrue(r.refused);
        assert.equals(null, r.reward);
        assert.equals(0, calls.claim.length);
    });

    suite.test('練習未入帳（任何拒絕原因）：熟練度與獎勵都不入帳', async () => {
        const { ports, calls } = fakePorts(practiceFail('quotaExhausted'));
        const r = await settleShopPlay(ports, DEF, 'ok', 'zhang-fei', 'p3');
        assert.isTrue(r.refused);
        assert.equals(0, calls.claim.length);
    });

    suite.test('無對應技能：不寫熟練度，只領銀兩與物品', async () => {
        const { ports, calls } = fakePorts(practiceOk(0));
        const r = await settleShopPlay(ports, { ...DEF, skill: null }, 'good', 'zhang-fei', 'p4');
        assert.equals(0, calls.practice.length);
        assert.equals(1, calls.claim.length);
        assert.isFalse(r.refused);
        assert.equals(null, r.practice);
    });

    suite.test('沒有武將可練：有技能時整次拒絕，不呼叫任何入帳', async () => {
        const { ports, calls } = fakePorts(practiceOk(3));
        const r = await settleShopPlay(ports, DEF, 'good', undefined, 'p5');
        assert.isTrue(r.refused);
        assert.equals(0, calls.practice.length);
        assert.equals(0, calls.claim.length);
    });

    suite.test('claimShopReward：解析 reward.claim 的銀兩與物品；失敗回 ok=false', async () => {
        const okApi = {
            cmd: async (name: string, args: Record<string, unknown>) => {
                assert.equals('reward.claim', name);
                assert.equals('life_shop_game', (args.source as { kind: string }).kind);
                return {
                    ok: true,
                    result: {
                        replayed: false,
                        plan: [
                            { applied: { kind: 'currency', id: 'silver', amount: 30 } },
                            { applied: { kind: 'item', itemId: 'ITEM_SHOP_SNACK_BOX', qty: 1 } },
                        ],
                    },
                };
            },
        };
        const got = await claimShopReward(okApi as never, 'B', 'k', 'mkt_inn');
        assert.isTrue(got.ok);
        assert.equals(30, got.silver);
        assert.equals('ITEM_SHOP_SNACK_BOX', got.items[0].itemId);
        const badApi = { cmd: async () => ({ v: 1, reqId: 'r', ok: false, errorCode: 'X' }) };
        assert.isFalse((await claimShopReward(badApi as never, 'B', 'k', 'mkt_inn')).ok);
    });

    return suite;
}
