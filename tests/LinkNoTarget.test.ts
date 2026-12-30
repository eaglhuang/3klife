/**
 * LinkNoTarget.test.ts — 連環計無連鎖目標時的回報（doc_spec_0363 §5 驗收條件 1，PROG-2-12072）
 *
 * 鎖住：主目標周圍（半徑 linkRadius）沒有其他敵軍時，不建立傷害連結，
 * 回報 applied=false、blockedReason='no-link-target'；沒有任何可選目標時回報 'no-target'。
 */
import { BattleSkillTargetMode, BattleSkillTiming, SkillSourceType } from '../shared/skill-runtime';
import { createDefaultBattleSkillExecutor } from '../assets/scripts/battle/skills/BattleSkillResolverFactory';
import { Faction } from '../assets/scripts/core/config/Constants';
import { TestSuite, assert } from './TestRunner';
import { createBattleSkillTestContext, createTestGeneral, createTestUnit } from './BattleSkillTestUtils';

function linkRequest(targetUnitUid?: string) {
    return {
        sourceType: SkillSourceType.SeedTactic,
        ownerUid: Faction.Player,
        generalTemplateId: `${Faction.Player}-general`,
        battleSkillId: 'lian-huan-chain',
        targetMode: BattleSkillTargetMode.EnemySingle,
        timing: BattleSkillTiming.ActiveCast,
        targetUnitUid,
    } as never;
}

export function createLinkNoTargetSuite(): TestSuite {
    const suite = new TestSuite('LinkNoTarget (連環計無連鎖目標)');

    suite.test('主目標周圍沒有其他敵軍：回報 no-link-target，不建立連結', () => {
        const executor = createDefaultBattleSkillExecutor();
        const primary = createTestUnit('enemy-primary', Faction.Enemy, 2, 3);
        const far = createTestUnit('enemy-far', Faction.Enemy, 4, 7);
        const bundle = createBattleSkillTestContext({
            playerGeneral: createTestGeneral('link-caster', Faction.Player, { int: 100 }),
            enemyGeneral: createTestGeneral('enemy-general', Faction.Enemy),
            units: [primary, far],
        });

        const result = executor.execute(linkRequest('enemy-primary'), bundle.context);

        assert.isFalse(result.applied);
        assert.equals('no-link-target', result.blockedReason);
        assert.lengthEquals(0, bundle.linkLog);
    });

    suite.test('相鄰敵軍已陣亡：視同沒有連鎖目標', () => {
        const executor = createDefaultBattleSkillExecutor();
        const primary = createTestUnit('enemy-primary', Faction.Enemy, 2, 3);
        const dead = createTestUnit('enemy-dead', Faction.Enemy, 2, 4);
        dead.takeDamage(9999);
        const bundle = createBattleSkillTestContext({
            playerGeneral: createTestGeneral('link-caster', Faction.Player, { int: 100 }),
            enemyGeneral: createTestGeneral('enemy-general', Faction.Enemy),
            units: [primary, dead],
        });

        const result = executor.execute(linkRequest('enemy-primary'), bundle.context);

        assert.isFalse(result.applied);
        assert.equals('no-link-target', result.blockedReason);
        assert.lengthEquals(0, bundle.linkLog);
    });

    suite.test('相鄰有敵軍時照常建立連結（對照組）', () => {
        const executor = createDefaultBattleSkillExecutor();
        const primary = createTestUnit('enemy-primary', Faction.Enemy, 2, 3);
        const near = createTestUnit('enemy-near', Faction.Enemy, 2, 4);
        const bundle = createBattleSkillTestContext({
            playerGeneral: createTestGeneral('link-caster', Faction.Player, { int: 100 }),
            enemyGeneral: createTestGeneral('enemy-general', Faction.Enemy),
            units: [primary, near],
        });

        const result = executor.execute(linkRequest('enemy-primary'), bundle.context);

        assert.isTrue(result.applied);
        assert.lengthEquals(1, bundle.linkLog);
    });

    return suite;
}
