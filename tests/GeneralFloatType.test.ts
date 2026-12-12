/**
 * GeneralFloatType.test.ts — 武將受傷飄字依傷害類型分流（PROG-2-11810）
 *
 * 武將路徑 playGeneralValueChange 與小兵路徑共用 unitValueFloatType。
 * 這裡守住武將實際會用到的呼叫組合（陣營、暴擊、重擊、燃燒、中毒），
 * 確保燃燒橘紅、中毒紫綠、重擊橘中大字不會被一般樣式吃掉。純邏輯，不依賴 cc 引擎。
 */
import { unitValueFloatType } from '../assets/scripts/battle/shared/DamageFloatType';
import { executeBattleTileEffectPhase, type BattleTileEffectPhaseContext } from '../assets/scripts/battle/runtime/phases/BattleTileEffectPhase';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TestSuite, assert } from './TestRunner';

interface AvatarStub {
    id: string;
    faction: Faction;
    lane: number;
    depth: number;
    grade: 'D';
    maxHp: number;
    morale: number;
    moraleTurns: number;
    isDead(): boolean;
}

interface DotHit {
    unitId: string;
    damage: number;
    damageSource: string | undefined;
}

/** 主將化身（部隊 TroopUnit）在己方回合結算燃燒或中毒，收集實際送進 applyUnitDamage 的來源 */
function runGeneralAvatarTickPhase(setup: { burns?: boolean; dots?: boolean }): DotHit[] {
    services().initialize();
    const avatar: AvatarStub = {
        id: 'player-general-avatar', faction: Faction.Player, lane: 0, depth: 0, grade: 'D',
        maxHp: 1000, morale: 0, moraleTurns: 0, isDead: () => false,
    };
    const hits: DotHit[] = [];
    const unitBurns = new Map<string, { unitId: string; stacks: number; remainingTurns: number }>();
    const unitDots = new Map<string, { unitId: string; ratio: number; remainingTurns: number; kind: 'poison' }>();
    if (setup.burns) unitBurns.set(avatar.id, { unitId: avatar.id, stacks: 1, remainingTurns: 2 });
    if (setup.dots) unitDots.set(avatar.id, { unitId: avatar.id, ratio: 0.05, remainingTurns: 2, kind: 'poison' });
    const state = {
        units: new Map([[avatar.id, avatar]]),
        unitDots,
        unitBurns,
        tileEffects: new Map(),
        formationZones: new Map(),
        getTileEffect: () => null,
        getGeneral: () => null,
    };
    const context = {
        state,
        actingFaction: Faction.Player,
        playerGeneralUnitId: avatar.id,
        enemyGeneralUnitId: null,
        applyUnitDamage: (unit: AvatarStub, damage: number, _attackerFaction: Faction | null, options: { damageSource?: string }) => {
            hits.push({ unitId: unit.id, damage, damageSource: options.damageSource });
        },
        onGeneralUnitKilled: () => {},
        onUnitKilled: () => {},
    } as unknown as BattleTileEffectPhaseContext;
    executeBattleTileEffectPhase(context);
    return hits;
}

export function createGeneralFloatTypeSuite(): TestSuite {
    const suite = new TestSuite('GeneralFloatType (武將飄字分流 PROG-2-11810)');

    suite.test('武將一般受傷：我方、敵方各自用一般色', () => {
        assert.equals('dmg_player', unitValueFloatType('damage', true, false, false, undefined));
        assert.equals('dmg_enemy', unitValueFloatType('damage', false, false, false, undefined));
    });

    suite.test('武將燃燒：橘紅樣式，不論陣營、暴擊或重擊', () => {
        assert.equals('dmg_burn', unitValueFloatType('damage', true, false, false, 'burn'));
        assert.equals('dmg_burn', unitValueFloatType('damage', false, false, false, 'burn'));
        assert.equals('dmg_burn', unitValueFloatType('damage', false, true, true, 'burn'));
    });

    suite.test('武將中毒：紫綠樣式，與燃燒不同色', () => {
        assert.equals('dmg_dot_poison', unitValueFloatType('damage', true, false, false, 'poison'));
        assert.equals('dmg_dot_poison', unitValueFloatType('damage', false, true, true, 'poison'));
        assert.notEquals(unitValueFloatType('damage', true, false, false, 'burn'), unitValueFloatType('damage', true, false, false, 'poison'));
    });

    suite.test('武將重擊：橘中大字；暴擊仍優先', () => {
        assert.equals('dmg_heavy', unitValueFloatType('damage', true, false, true, undefined));
        assert.equals('dmg_heavy', unitValueFloatType('damage', false, false, true, undefined));
        assert.equals('dmg_crit', unitValueFloatType('damage', false, true, true, undefined));
    });

    suite.test('武將治療不受傷害類型影響', () => {
        assert.equals('heal', unitValueFloatType('heal', false, false, true, 'burn'));
    });

    suite.test('主將化身受燃燒：結算帶 burn 來源，跳字為 dmg_burn', () => {
        const hits = runGeneralAvatarTickPhase({ burns: true });
        assert.equals(1, hits.length);
        assert.equals('burn', hits[0].damageSource);
        assert.isTrue(hits[0].damage > 0);
        assert.equals('dmg_burn', unitValueFloatType('damage', true, false, false, hits[0].damageSource));
    });

    suite.test('主將化身中毒：結算帶 poison 來源，跳字為 dmg_dot_poison', () => {
        const hits = runGeneralAvatarTickPhase({ dots: true });
        assert.equals(1, hits.length);
        assert.equals('poison', hits[0].damageSource);
        assert.isTrue(hits[0].damage > 0);
        assert.equals('dmg_dot_poison', unitValueFloatType('damage', true, false, false, hits[0].damageSource));
    });

    return suite;
}
