import burstConfigRaw from '../assets/resources/data/lineage-burst-config.json';
import {
    applyBurstRound,
    applyOrphanTopUp,
    createBurstState,
    isSecondAwakened,
    loadLineageBurstConfig,
    pickBetterRoll,
    resolveGraduationAwaken,
    rollBurst,
    triggerChance,
    type BurstContributor,
    type BurstRollResult,
} from '../assets/scripts/core/systems/LineageBurst';
import { TestSuite, assert } from './TestRunner';

// 純擲骰邏輯測試要連續兩次爆發，回合清單在這裡固定成 13／25；正式設定（第 19 回合）由 AcademyEngineHooks 測試驗證
const config = { ...loadLineageBurstConfig(burstConfigRaw), burstRounds: [13, 25] };

const teacher = (over: Partial<BurstContributor> = {}): BurstContributor => ({
    sourceId: 'T1', role: 'teacher', attr: 'str', compatTotal: 0, hasSecret: true, ...over,
});
const grand = (over: Partial<BurstContributor> = {}): BurstContributor => ({
    sourceId: 'G1', role: 'grand', attr: 'int', compatTotal: 0, hasSecret: false, ...over,
});

const fixed = (v: number): (() => number) => () => v;

export function createLineageBurstSuite(): TestSuite {
    const suite = new TestSuite('LineageBurst (學府傳承爆發 PROG-2-10463)');

    suite.test('觸發機率：師傅基礎 0.25、祖代 0.12，相性修正後夾在 pMin～pMax', () => {
        assert.equals(0.25, triggerChance(teacher(), 'steady', config));
        assert.equals(0.12, triggerChance(grand(), 'steady', config));
        assert.equals(0.45, triggerChance(teacher({ compatTotal: 0.2 }), 'steady', config));
        assert.inRange(triggerChance(teacher({ compatTotal: -0.2 }), 'steady', config), 0.0499, 0.0501);
        // 相性超過 ±0.20 會先夾限
        assert.equals(0.45, triggerChance(teacher({ compatTotal: 0.9 }), 'steady', config));
        assert.equals(config.pMax, triggerChance(teacher({ compatTotal: 0.2 }), 'risk', { ...config, base: { teacher: 0.9, grand: 0.12 } }));
    });

    suite.test('方針：risk 乘 pMul；odd 只對鎖定傳承師乘 focusPMul', () => {
        assert.equals(0.25 * 1.3, triggerChance(teacher(), 'risk', config));
        assert.equals(0.25 * 1.5, triggerChance(teacher({ focus: true }), 'odd', config));
        assert.equals(0.25, triggerChance(teacher(), 'odd', config));
    });

    suite.test('擲骰：rng 固定 0 時全部觸發，屬性取下限，有奧義者給奧義提示', () => {
        const r = rollBurst({ round: 13, policy: 'steady', contributors: [teacher(), grand()] }, fixed(0), config);
        assert.equals(2, r.hits.length);
        assert.equals(config.reward.statMin, r.hits[0].stat);
        assert.equals('secret', r.hits[0].hint);
        assert.equals('skill', r.hits[1].hint, '無奧義來源只給技能提示');
        assert.equals(config.reward.statMin * 2, r.totalStat);
    });

    suite.test('擲骰：rng 固定 0.999 時無人觸發，steady 保底補一次（取機率最高者）', () => {
        const r = rollBurst(
            { round: 13, policy: 'steady', contributors: [grand(), teacher({ sourceId: 'T2' })] },
            fixed(0.999),
            config,
        );
        assert.equals(1, r.hits.length);
        assert.equals('T2', r.hits[0].sourceId, '師傅機率 0.25 高於祖代 0.12');
        assert.inRange(r.hits[0].stat, config.reward.statMin, Math.floor((config.reward.statMin + config.reward.statMax) / 2), 'steady 屬性取偏低區間');
    });

    suite.test('擲骰：risk 方針無保底，rng 0.999 時零觸發', () => {
        const r = rollBurst({ round: 25, policy: 'risk', contributors: [grand()] }, fixed(0.999), config);
        assert.equals(0, r.hits.length);
        assert.equals(0, r.totalStat);
    });

    suite.test('兩次擲骰取佳：屬性總和與觸發數較高者勝出', () => {
        const low: BurstRollResult = { round: 13, policy: 'steady', hits: [], totalStat: 0 };
        const high: BurstRollResult = { round: 13, policy: 'steady', hits: [], totalStat: 9 };
        assert.equals(9, pickBetterRoll(low, high).totalStat);
        assert.equals(9, pickBetterRoll(high, low).totalStat);
    });

    suite.test('爆發結算：同種子同結果、不修改傳入 state、累計觸發數相加', () => {
        const input = { round: 13, policy: 'steady' as const, contributors: [teacher(), grand()], saveSeed: 12345, childKey: 'kid#1' };
        const s0 = createBurstState();
        const a = applyBurstRound(s0, input, false, config);
        const b = applyBurstRound(s0, input, false, config);
        assert.equals(JSON.stringify(a.result), JSON.stringify(b.result), '同種子結果相同');
        assert.equals(0, s0.triggered, '原 state 不變');
        assert.equals(a.result.hits.length, a.state.triggered);
        assert.equals(1, a.state.history.length);
    });

    suite.test('爆發回合守門：非爆發回合或重複爆發丟錯', () => {
        const input = { round: 5, policy: 'steady' as const, contributors: [teacher()], saveSeed: 1, childKey: 'kid#1' };
        assert.throws(() => applyBurstRound(createBurstState(), input, false, config));
        const once = applyBurstRound(createBurstState(), { ...input, round: 13 }, false, config).state;
        assert.throws(() => applyBurstRound(once, { ...input, round: 13 }, false, config));
    });

    suite.test('重擲：每次爆發最多一次，三年共最多 2 次，計入 rerolls', () => {
        const base = { policy: 'steady' as const, contributors: [teacher(), grand()], saveSeed: 7, childKey: 'kid#2' };
        const s1 = applyBurstRound(createBurstState(), { ...base, round: 13 }, true, config);
        assert.equals(1, s1.state.rerolls);
        assert.isTrue(s1.state.history[0].rerolled);
        const s2 = applyBurstRound(s1.state, { ...base, round: 25 }, true, config);
        assert.equals(2, s2.state.rerolls);
        assert.throws(() => applyBurstRound(s2.state, { ...base, round: 25 }, true, config));
    });

    suite.test('第二段甦醒：累計 ≥3 達標；未達標畢業仍給完整第二段，達標者 +2 秒', () => {
        const hit = { sourceId: 'T1', role: 'teacher' as const, attr: 'str', stat: 9, hint: 'skill' as const };
        const reached = { ...createBurstState(), triggered: 3, history: [{ round: 13, hits: [hit], rerolled: false }] };
        const short = { ...createBurstState(), triggered: 1 };
        assert.isTrue(isSecondAwakened(reached, config));
        assert.isFalse(isSecondAwakened(short, config));
        const gReached = resolveGraduationAwaken(reached, config);
        assert.equals(2, gReached.reachBonusSec);
        assert.equals(1, gReached.effectMul);
        const gShort = resolveGraduationAwaken(short, config);
        assert.isTrue(gShort.secondStage);
        assert.equals(config.graduationPity.effectMul, gShort.effectMul);
        assert.equals(0, gShort.reachBonusSec);
    });

    suite.test('首年孤兒保護：累計不足時補足至 awakenNeed，已達標則不動', () => {
        assert.equals(config.awakenNeed, applyOrphanTopUp(createBurstState(), config).triggered);
        const done = { ...createBurstState(), triggered: 5 };
        assert.equals(5, applyOrphanTopUp(done, config).triggered);
    });

    suite.test('配置 fail-fast：缺欄位丟錯', () => {
        assert.throws(() => loadLineageBurstConfig({ burstRounds: [13] }));
        assert.throws(() => loadLineageBurstConfig({ ...burstConfigRaw, pMax: undefined }));
    });

    return suite;
}
