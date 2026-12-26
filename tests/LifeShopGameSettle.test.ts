/**
 * LifeShopGameSettle.test.ts — 市井店面小玩法結算寫入（PROG-2-10795）
 * 覆蓋：資料的獎勵套件與技能對應、先練習後獎勵、次數用完／存檔失敗不入帳、無技能不寫熟練度、
 * reward.claim 回應解析（銀兩與物品）、同一次玩法 grantKey 唯一。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { settleShopPlay, claimShopReward, SHOP_REWARD_SOURCE } from '../assets/scripts/ui/life/LifeShopGameSettle';
import { ShopStreak } from '../assets/scripts/ui/life/LifeShopGameLogic';
import type { ShopBonusCfg, ShopSettlePorts, ShopSettleDef, ShopRewardOutcome } from '../assets/scripts/ui/life/LifeShopGameSettle';
import type { ApplyPracticeOutcome } from '../assets/scripts/core/life/LifeSkillPracticeSave';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PROTAGONIST_PRACTICE_ID } from '../assets/scripts/core/life/LifeSkills';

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
        quota: () => true,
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

    suite.test('沒有技能的店（裁縫、雜貨鋪）也吃每季次數：扣不到就不領獎勵', async () => {
        const { ports, calls } = fakePorts({ ok: true } as ApplyPracticeOutcome);
        let used = 0;
        const limited: ShopSettlePorts = { ...ports, quota: () => ++used <= 2 };
        const def: ShopSettleDef = { ...DEF, sceneId: 'mkt_tailor', skill: null };
        for (let i = 1; i <= 3; i++) {
            const r = await settleShopPlay(limited, def, 'good', 'g1', `p${i}`, { bonus: null });
            assert.equals(i === 3, r.refused);
            assert.equals(i === 3, r.quotaExhausted === true);
        }
        assert.equals(2, calls.claim.length);
        assert.equals(0, calls.practice.length);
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

    // ---- 連擊與每日首次加成 ----
    const BONUS: ShopBonusCfg = {
        shops: ['mkt_grocery'], minTier: 'ok',
        streak: [{ from: 4, bundleId: 'S4' }, { from: 2, bundleId: 'S2' }],
        dailyBundleId: 'DAILY',
    };
    const GROCERY: ShopSettleDef = { ...DEF, sceneId: 'mkt_grocery', skill: null };
    const bonusPorts = (): { ports: ShopSettlePorts; ids: string[] } => {
        const ids: string[] = [];
        const ports: ShopSettlePorts = {
            practice: async () => practiceOk(0),
            quota: () => true,
            claim: async (b) => { ids.push(b); return { ok: true, silver: b === 'DAILY' ? 15 : b === 'S2' ? 8 : b === 'S4' ? 20 : 30, items: [] }; },
        };
        return { ports, ids };
    };

    suite.test('資料：bonus 設定的套件都存在、來源允許、銀兩為正', () => {
        const bonus = (JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-shop-games.json'), 'utf8')) as { bonus: ShopBonusCfg }).bonus;
        const ids = [bonus.dailyBundleId, ...bonus.streak.map((s) => s.bundleId)];
        for (const id of ids) {
            const b = rewardCfg.bundles.find((x) => x.id === id);
            assert.isTrue(!!b, `找不到套件 ${id}`);
            assert.isTrue(b!.sources.includes(SHOP_REWARD_SOURCE));
            assert.isTrue((b!.effects.find((e) => e.id === 'silver')?.amount ?? 0) > 0);
        }
        for (const s of bonus.shops) assert.isTrue(!!shopsCfg.shops[s], `${s} 不是店面`);
    });

    suite.test('加成：第一把只有每日首次，連擊從第二把起才有；之後同日不再給每日首次', async () => {
        const { ports, ids } = bonusPorts();
        const streak = new ShopStreak(() => 'd1');
        const opts = { bonus: BONUS, streak };
        const r1 = await settleShopPlay(ports, GROCERY, 'good', 'g', 'p1', opts);
        assert.equals(1, r1.bonus!.streak);
        assert.equals(0, r1.bonus!.streakSilver);
        assert.equals(15, r1.bonus!.dailySilver);
        const r2 = await settleShopPlay(ports, GROCERY, 'ok', 'g', 'p2', opts);
        assert.equals(2, r2.bonus!.streak);
        assert.equals(8, r2.bonus!.streakSilver);
        assert.equals(0, r2.bonus!.dailySilver);
        assert.equals(1, ids.filter((x) => x === 'DAILY').length);
        assert.isTrue(ids.indexOf('S2') >= 0);
    });

    suite.test('加成：未成歸零連擊；連擊 4 拿高一檔；grantKey 含日期與玩法 id', async () => {
        const keys: string[] = [];
        const ports: ShopSettlePorts = {
            practice: async () => practiceOk(0),
            claim: async (b, k) => { keys.push(`${b}|${k}`); return { ok: true, silver: 1, items: [] }; },
            quota: () => true,
        };
        const streak = new ShopStreak(() => 'd1');
        const opts = { bonus: BONUS, streak };
        for (const [i, tier] of (['ok', 'ok', 'ok', 'ok'] as const).entries()) await settleShopPlay(ports, GROCERY, tier, 'g', `p${i}`, opts);
        assert.isTrue(keys.some((k) => k === 'S4|life_shop_streak:mkt_grocery:p3'));
        assert.isTrue(keys.some((k) => k === 'DAILY|life_shop_daily:mkt_grocery:d1'));
        const bad = await settleShopPlay(ports, GROCERY, 'bad', 'g', 'p9', opts);
        assert.equals(0, bad.bonus!.streak);
        assert.equals(0, bad.bonus!.streakSilver);
    });

    suite.test('加成：非指定店面、關閉設定、獎勵未入帳時都沒有加成', async () => {
        const { ports, ids } = bonusPorts();
        const r = await settleShopPlay(ports, DEF, 'good', 'g', 'p1', { bonus: BONUS, streak: new ShopStreak(() => 'd1') });
        assert.equals(null, r.bonus);
        const off = await settleShopPlay(ports, GROCERY, 'good', 'g', 'p2', { bonus: null });
        assert.equals(null, off.bonus);
        assert.equals(2, ids.length);
        const failPorts: ShopSettlePorts = { practice: async () => practiceOk(0), claim: async () => ({ ok: false, silver: 0, items: [] }), quota: () => true };
        const f = await settleShopPlay(failPorts, GROCERY, 'good', 'g', 'p3', { bonus: BONUS, streak: new ShopStreak(() => 'd1') });
        assert.equals(null, f.bonus);
    });

    return suite;
}

export function createLifeShopPlayQuotaSuite(): TestSuite {
    const suite = new TestSuite('店面小玩法每季次數（GameSession）');

    suite.test('主角每季 6 次、其他武將 3 次；和練習共用同一組次數', () => {
        const session = new GameSession();
        const times = (id: string): number => { let n = 0; while (n < 20 && session.consumeShopPlayQuota(id)) n++; return n; };
        assert.equals(3, times('zhang-fei'));
        assert.equals(6, times(PROTAGONIST_PRACTICE_ID));
        assert.equals(0, session.practiceRemaining('zhang-fei'));
    });

    return suite;
}
