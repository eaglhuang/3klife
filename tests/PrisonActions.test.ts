/**
 * PrisonActions.test.ts — 監獄招降／釋放（純邏輯＋控制器）
 */
import { TestSuite, assert } from './TestRunner';
import { PRISON_ACTIONS, imprisonSnapshotOf, recruitBlockReason, recruitRateOf, rollImprisonedRecruit } from '../assets/scripts/core/systems/PrisonActions';
import { adjustNationRelation, createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { PrisonCellController } from '../assets/scripts/ui/core/PrisonCellController';

const cfg = PRISON_ACTIONS.recruit;
const fixed = (v: number) => () => v;

export function createPrisonActionsSuite(): TestSuite {
    const suite = new TestSuite('PrisonActions (監獄招降與釋放)');

    suite.test('招降成功率：忠誠越高越低、探望越多越高，夾在上下限內', () => {
        assert.equals(cfg.minPercent, recruitRateOf({ loyalty: 100, visits: 0, general: {} }));
        assert.equals(cfg.basePercent + cfg.visitBonusCap * cfg.perVisitPercent, recruitRateOf({ loyalty: 0, visits: 99, general: {} }));
        const low = recruitRateOf({ loyalty: 80, visits: 1, general: {} });
        const high = recruitRateOf({ loyalty: 80, visits: 4, general: {} });
        assert.isTrue(high > low);
        assert.isTrue(recruitRateOf({ loyalty: 40, visits: 2, general: {} }) > recruitRateOf({ loyalty: 70, visits: 2, general: {} }));
    });

    suite.test('探望加成有上限，超過上限次數不再加；缺忠誠走預設', () => {
        const capped = recruitRateOf({ loyalty: 20, visits: cfg.visitBonusCap, general: {} });
        assert.equals(capped, recruitRateOf({ loyalty: 20, visits: cfg.visitBonusCap + 50, general: {} }));
        assert.equals(recruitRateOf({ loyalty: 60, visits: 2, general: {} }), recruitRateOf({ general: {}, visits: 2 }));
    });

    suite.test('沒有武將快照不能招降；冷卻中不能招降，冷卻過了才可以', () => {
        assert.equals('NO_GENERAL_DATA', recruitBlockReason({ visits: 3 }, 5));
        assert.equals('COOLDOWN', recruitBlockReason({ general: {}, recruitCooldownUntil: 7 }, 6));
        assert.equals(null, recruitBlockReason({ general: {}, recruitCooldownUntil: 7 }, 7));
    });

    suite.test('擲骰：被擋時不擲骰；成功不寫冷卻；失敗寫入冷卻截止季', () => {
        let called = 0;
        const spy = () => { called++; return 0; };
        const blocked = rollImprisonedRecruit({ general: {}, recruitCooldownUntil: 9 }, 8, spy);
        assert.equals('COOLDOWN', blocked.blockedBy);
        assert.equals(0, called);

        const win = rollImprisonedRecruit({ general: {}, loyalty: 0, visits: 6 }, 3, fixed(0));
        assert.isTrue(win.ok);
        assert.equals(undefined, win.cooldownUntil);

        const lose = rollImprisonedRecruit({ general: {}, loyalty: 100 }, 3, fixed(0.999));
        assert.isFalse(lose.ok);
        assert.equals(3 + cfg.failCooldownSeasons, lose.cooldownUntil);
    });

    suite.test('關押快照：記下武將與忠誠、探望從 0 開始；非物件就不記武將', () => {
        const snap = imprisonSnapshotOf({ id: 'g1', loyalty: 35 });
        assert.equals(35, snap.loyalty);
        assert.equals(0, snap.visits);
        assert.equals('g1', (snap.general as { id: string }).id);
        const none = imprisonSnapshotOf(undefined);
        assert.equals(undefined, none.general);
        assert.equals(undefined, none.loyalty);
    });

    suite.test('釋放加好感：寫回 RivalNations，夾在 -100~100；未知勢力不變', () => {
        const world = createRivalWorld();
        const before = world.nations.find((n) => n.id === 'wei')!.relation;
        const after = adjustNationRelation(world, 'wei', PRISON_ACTIONS.release.relationGain);
        assert.equals(before + PRISON_ACTIONS.release.relationGain, after.nations.find((n) => n.id === 'wei')!.relation);
        const capped = adjustNationRelation(world, 'shu', 500);
        assert.equals(100, capped.nations.find((n) => n.id === 'shu')!.relation);
        assert.equals(world, adjustNationRelation(world, 'nope', 10));
    });

    suite.test('控制器：招降成功、失敗、冷卻與資料不全各有通知；釋放帶出勢力名', async () => {
        const prisoners = [
            { targetUid: 'A', targetName: '甲', imprisonedSeason: 1, yieldPerSeason: { intel: 1, resource: 1 }, factionId: 'wu', general: {}, loyalty: 0, visits: 6 },
            { targetUid: 'B', targetName: '乙', imprisonedSeason: 1, yieldPerSeason: { intel: 1, resource: 1 } },
        ];
        const session = {
            prison: { pending: [], prisoners, slots: 3, fame: 0, intel: 0, released: [] },
            gameTime: { totalSeasonsElapsed: 4 },
            recruitImprisoned: async (uid: string) => (uid === 'A' ? { ok: true, rate: 90, roll: 1, blockedBy: null } : { ok: false, rate: 0, roll: 0, blockedBy: 'NO_GENERAL_DATA' as const }),
            releaseImprisoned: async () => ({ nationId: 'wu' }),
        };
        const c = new PrisonCellController({ session: session as never, translate: (k) => (k === 'prison.recruitOk' ? '{name} joins.' : undefined) });
        assert.equals('甲 joins.', await c.recruit('A'));
        assert.equals('乙的資料不全，沒辦法談。', await c.recruit('B'));
        assert.equals('放了甲，吳對我們的印象好了一些。', await c.release('A'));
    });

    suite.test('控制器：沒有招降介面時按鈕不亮；有資料且不在冷卻才亮招降', () => {
        const prisoners = [
            { targetUid: 'A', targetName: '甲', imprisonedSeason: 1, yieldPerSeason: { intel: 1, resource: 1 }, general: {}, recruitCooldownUntil: 10 },
            { targetUid: 'B', targetName: '乙', imprisonedSeason: 1, yieldPerSeason: { intel: 1, resource: 1 }, general: {} },
        ];
        const base = { prison: { pending: [], prisoners, slots: 3, fame: 0, intel: 0, released: [] }, gameTime: { totalSeasonsElapsed: 4 } };
        const noActions = new PrisonCellController({ session: base as never }).getView();
        assert.equals(false, noActions.enabled.btnPrisonRecruit0);
        assert.equals(false, noActions.enabled.btnPrisonRelease0);

        const withActions = new PrisonCellController({ session: { ...base, recruitImprisoned: async () => null, releaseImprisoned: async () => null } as never }).getView();
        assert.equals(false, withActions.enabled.btnPrisonRecruit0);
        assert.equals(true, withActions.enabled.btnPrisonRecruit1);
        assert.equals(true, withActions.enabled.btnPrisonRelease1);
        assert.equals('招降', withActions.texts.prisonRecruitLabel1);
        assert.equals('釋放', withActions.texts.prisonReleaseLabel1);
    });

    return suite;
}
