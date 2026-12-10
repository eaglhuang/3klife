/**
 * ReviveSkillResolver.test.ts — 復活奧義的解析器直接測試（ult-cao-cao-2 唯才是舉，PROG-2-1334）
 *
 * 鎖住：只接受 effectKind 為 revive 的技能；施放者陣營決定復活哪一方；
 * 有陣亡友軍時以 50% HP 復活並發出效果事件；沒有陣亡友軍時不生效、不發事件。
 *
 * Unity 對照：技能解析器的 PlayMode 單元測試，直接餵 mock context 檢查結果。
 */
import { Faction } from '../assets/scripts/core/config/Constants';
import type { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import type { BattleSkillExecutionContext } from '../assets/scripts/battle/skills/BattleSkillResolver';
import { ReviveSkillResolver } from '../assets/scripts/battle/skills/resolvers/ReviveSkillResolver';
import { BattleSkillTargetMode, BattleSkillTiming, SkillSourceType, type BattleSkillRequest } from '../shared/skill-runtime';
import { assert, TestSuite } from './TestRunner';

const REVIVE_SKILL_ID = 'cao-cao-ult-revive';

function request(ownerUid: string, battleSkillId: string = REVIVE_SKILL_ID): BattleSkillRequest {
    return {
        sourceType: SkillSourceType.Ultimate,
        ownerUid,
        battleSkillId,
        targetMode: BattleSkillTargetMode.Self,
        timing: BattleSkillTiming.ActiveCast,
    };
}

interface Probe {
    context: BattleSkillExecutionContext;
    reviveCalls: Array<{ faction: Faction; ratio: number }>;
    effectCalls: Array<{ skillId: string; faction: Faction }>;
}

function probe(revived: { id: string; currentHp: number } | null): Probe {
    const reviveCalls: Probe['reviveCalls'] = [];
    const effectCalls: Probe['effectCalls'] = [];
    const context = {
        reviveFallenFriendly: (faction: Faction, ratio: number) => {
            reviveCalls.push({ faction, ratio });
            return revived as unknown as TroopUnit | null;
        },
        emitSkillEffect: (skillId: string, faction: Faction) => {
            effectCalls.push({ skillId, faction });
        },
    } as unknown as BattleSkillExecutionContext;
    return { context, reviveCalls, effectCalls };
}

export function createReviveSkillResolverSuite(): TestSuite {
    const suite = new TestSuite('ReviveSkillResolver (復活奧義解析器)');

    suite.test('只接受 revive 類技能', () => {
        const resolver = new ReviveSkillResolver();
        assert.isTrue(resolver.canResolve(request(Faction.Player)));
        assert.isFalse(resolver.canResolve(request(Faction.Player, 'diao-chan-charm')));
    });

    suite.test('玩家施放：以 50% HP 復活玩家陣營陣亡兵並發出效果事件', () => {
        const resolver = new ReviveSkillResolver();
        const p = probe({ id: 'ally-7', currentHp: 500 });
        const result = resolver.execute(request(Faction.Player), p.context);

        assert.isTrue(result.applied);
        assert.equals(null, result.blockedReason ?? null);
        assert.equals(`${Faction.Player}:${REVIVE_SKILL_ID}`, result.requestId);
        assert.equals(1, result.deltas.length);
        assert.equals('ally-7', result.deltas[0].unitUid);
        assert.equals(1, p.reviveCalls.length);
        assert.equals(Faction.Player, p.reviveCalls[0].faction);
        assert.equals(0.5, p.reviveCalls[0].ratio);
        assert.equals(1, p.effectCalls.length);
        assert.equals(Faction.Player, p.effectCalls[0].faction);
    });

    suite.test('敵方施放：復活的是敵方陣營，非敵方 ownerUid 一律視為玩家', () => {
        const resolver = new ReviveSkillResolver();
        const enemy = probe({ id: 'foe-3', currentHp: 300 });
        resolver.execute(request(Faction.Enemy), enemy.context);
        assert.equals(Faction.Enemy, enemy.reviveCalls[0].faction);
        assert.equals(Faction.Enemy, enemy.effectCalls[0].faction);

        const other = probe({ id: 'ally-1', currentHp: 100 });
        resolver.execute(request('some-random-owner'), other.context);
        assert.equals(Faction.Player, other.reviveCalls[0].faction);
    });

    suite.test('沒有陣亡友軍可復活時不生效、不發事件', () => {
        const resolver = new ReviveSkillResolver();
        const p = probe(null);
        const result = resolver.execute(request(Faction.Player), p.context);

        assert.isFalse(result.applied);
        assert.equals('no-target', result.blockedReason ?? '');
        assert.equals(0, result.deltas.length);
        assert.equals(0, p.effectCalls.length);
    });

    return suite;
}
