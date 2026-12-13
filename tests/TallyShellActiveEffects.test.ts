/**
 * TallyShellActiveEffects — 殼戰法落地：神威符（強擊突刺）、都督符（火燒連營）（PROG-2-10886）
 *
 * 神威符：衝鋒距離每多 1 格傷害 +8%，累計上限 +40%（沿用衝鋒管線 DamageResolver.applyCharge）。
 * 都督符：施放後目標燃燒 2 回合，每回合 3% 最大 HP（沿用毒的 DotSkillResolver，比例改讀 burnMaxHpRatio）。
 *
 * Unity 對照：技能 ScriptableObject 上的數值欄位，由共用的傷害／持續效果元件讀取。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { capChargeTotal, chargeStepMultiplier } from '../assets/scripts/battle/skills/BattleSkillDamageResolver';
import { isBattleSkillImplemented, resolveBattleSkillProfile } from '../assets/scripts/battle/skills/BattleSkillProfiles';
import { DotSkillResolver } from '../assets/scripts/battle/skills/resolvers/DotSkillResolver';
import type { BattleSkillExecutionContext } from '../assets/scripts/battle/skills/BattleSkillResolver';
import type { BattleSkillRequest } from '../assets/scripts/shared/SkillRuntimeContract';
import { TestSuite, assert } from './TestRunner';

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

export function createTallyShellActiveEffectsSuite(): TestSuite {
    const suite = new TestSuite('TallyShellActiveEffects (神威符／都督符殼落地 PROG-2-10886)');

    suite.test('chargeStepMultiplier：第 1 格不加成，每多 1 格 +8%，累計上限 +40%', () => {
        const profile = { chargeStepBonus: 0.08, chargeStepCap: 0.4 };
        assert.equals(1, chargeStepMultiplier(profile, 1));
        assert.equals(1.16, round2(chargeStepMultiplier(profile, 3)));
        assert.equals(1.4, round2(chargeStepMultiplier(profile, 9)), '超過上限後不再增加');
    });

    suite.test('chargeStepMultiplier：未設定步進或距離不足時為 1', () => {
        assert.equals(1, chargeStepMultiplier({}, 5));
        assert.equals(1, chargeStepMultiplier({ chargeStepBonus: 0.08 }, 0));
    });

    suite.test('神威符 profile 已實作，帶衝鋒步進參數 +8% / 上限 +40%', () => {
        assert.isTrue(isBattleSkillImplemented('tally-shen-wei'));
        const profile = resolveBattleSkillProfile('tally-shen-wei');
        assert.isDefined(profile);
        assert.equals(0.08, profile!.chargeStepBonus);
        assert.equals(0.4, profile!.chargeStepCap);
        assert.equals(1, profile!.coefficient);
    });

    suite.test('都督符 profile 已實作：dot 效果、燃燒 2 回合、每回合 3%', () => {
        assert.isTrue(isBattleSkillImplemented('tally-du-du-fu'));
        const profile = resolveBattleSkillProfile('tally-du-du-fu');
        assert.isDefined(profile);
        assert.equals('dot', profile!.effectKind);
        assert.equals(0.03, profile!.burnMaxHpRatio);
        assert.equals(2, profile!.statusTurns);
    });

    suite.test('DotSkillResolver：都督符以 3%、2 回合套上 dot；毒箭仍用既有 5%', () => {
        const target = new TroopUnit('enemy-1', TroopType.Infantry, Faction.Enemy, { hp: 100, attack: 10, defense: 5, moveRange: 1, attackRange: 1 });
        const applied: Array<{ id: string; ratio: number; turns: number }> = [];
        const context = {
            addUnitDot: (unit: TroopUnit, ratio: number, turns: number) => applied.push({ id: unit.id, ratio, turns }),
            emitSkillEffect: () => undefined,
        } as unknown as BattleSkillExecutionContext;
        const selector = { selectTargets: () => [target] } as never;
        const resolver = new DotSkillResolver(selector);

        const burn = resolver.execute({ ownerUid: Faction.Player, battleSkillId: 'tally-du-du-fu' } as unknown as BattleSkillRequest, context);
        assert.isTrue(burn.applied, '都督符施放應成功');
        assert.equals(1, applied.length);
        assert.equals(0.03, applied[0].ratio);
        assert.equals(2, applied[0].turns);

        applied.length = 0;
        const poison = resolver.execute({ ownerUid: Faction.Player, battleSkillId: 'tally-poison-arrow' } as unknown as BattleSkillRequest, context);
        assert.isTrue(poison.applied, '毒箭施放應成功');
        assert.equals(0.05, applied[0].ratio, '毒箭不應因燃燒欄位改變');
    });

    suite.test('capChargeTotal：總倍率超過上限時封頂 ×1.8，未超過時原值通過', () => {
        assert.equals(1.8, round2(capChargeTotal(1.6 * 1.4, 1.8)), '1.6 × 1.4 = 2.24 封頂為 1.8');
        assert.equals(1.2, round2(capChargeTotal(1.2, 1.8)));
        assert.equals(2.24, round2(capChargeTotal(2.24)), '無上限設定時維持原值（精銳突擊既有行為）');
    });

    suite.test('神威符 profile 帶總倍率上限 1.8', () => {
        assert.equals(1.8, resolveBattleSkillProfile('tally-shen-wei')!.chargeTotalCap);
    });

    suite.test('DotSkillResolver：都督符以 burn 種類施加，毒箭為 poison', () => {
        const target = new TroopUnit('enemy-2', TroopType.Infantry, Faction.Enemy, { hp: 100, attack: 10, defense: 5, moveRange: 1, attackRange: 1 });
        const kinds: string[] = [];
        const context = {
            addUnitDot: (_unit: TroopUnit, _ratio: number, _turns: number, kind: string) => kinds.push(kind),
            emitSkillEffect: () => undefined,
        } as unknown as BattleSkillExecutionContext;
        const resolver = new DotSkillResolver({ selectTargets: () => [target] } as never);
        resolver.execute({ ownerUid: Faction.Player, battleSkillId: 'tally-du-du-fu' } as unknown as BattleSkillRequest, context);
        resolver.execute({ ownerUid: Faction.Player, battleSkillId: 'tally-poison-arrow' } as unknown as BattleSkillRequest, context);
        assert.equals('burn', kinds[0]);
        assert.equals('poison', kinds[1]);
    });

    return suite;
}
