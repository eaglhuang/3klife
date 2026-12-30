// 小兵受擊特效依攻擊風格分組：slash／thrust／bow／shield／charge 各有專屬命中特效，
// 武將（generic）、未知風格、特效表缺鍵時回退 battle_hit_default；夜襲先機維持夜襲特效。
import { strict as assert } from 'assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
    BATTLE_FLOW_FX, BATTLE_HIT_VFX_BY_STYLE, resolveBattleUnitHitEffectKey,
} from '../assets/scripts/battle/views/BattleFlowVfx';
import { VFX_BLOCK_REGISTRY } from '../assets/scripts/core/config/vfx-block-registry';
import { TestSuite } from './TestRunner';

const EXPECTED: Record<string, string> = {
    slash: 'battle_hit_slash',
    thrust: 'battle_hit_thrust',
    bow: 'battle_hit_bow',
    shield: 'battle_hit_shield',
    charge: 'battle_hit_charge',
};

export function createBattleHitVfxStyleSuite(): TestSuite {
    const suite = new TestSuite('BattleHitVfxStyle (受擊特效依攻擊風格)');

    suite.test('各攻擊風格對應正確的命中特效鍵', () => {
        for (const [style, key] of Object.entries(EXPECTED)) {
            assert.equal(resolveBattleUnitHitEffectKey(undefined, style), key, `風格 ${style}`);
            assert.equal(BATTLE_HIT_VFX_BY_STYLE[style], key, `對照表 ${style}`);
        }
        assert.equal(Object.keys(BATTLE_HIT_VFX_BY_STYLE).length, 5, '只有五種風格有專屬命中特效');
    });

    suite.test('武將（generic）、未知風格、空值回退 battle_hit_default', () => {
        assert.equal(resolveBattleUnitHitEffectKey(undefined, 'generic'), BATTLE_FLOW_FX.hitDefault);
        assert.equal(resolveBattleUnitHitEffectKey(undefined, 'laser'), BATTLE_FLOW_FX.hitDefault);
        assert.equal(resolveBattleUnitHitEffectKey(undefined, null), BATTLE_FLOW_FX.hitDefault);
        assert.equal(resolveBattleUnitHitEffectKey(undefined), BATTLE_FLOW_FX.hitDefault);
        assert.equal(resolveBattleUnitHitEffectKey('', 'slash'), 'battle_hit_slash', '非夜襲來源仍依風格');
    });

    suite.test('特效表缺該鍵時回退 battle_hit_default', () => {
        const none = () => false;
        for (const style of Object.keys(EXPECTED)) {
            assert.equal(resolveBattleUnitHitEffectKey(undefined, style, none), BATTLE_FLOW_FX.hitDefault, `風格 ${style}`);
        }
        const onlySlash = (key: string) => key === 'battle_hit_slash';
        assert.equal(resolveBattleUnitHitEffectKey(undefined, 'slash', onlySlash), 'battle_hit_slash');
        assert.equal(resolveBattleUnitHitEffectKey(undefined, 'thrust', onlySlash), BATTLE_FLOW_FX.hitDefault);
    });

    suite.test('夜襲先機維持夜襲特效，不受攻擊風格影響', () => {
        for (const style of [...Object.keys(EXPECTED), 'generic', null]) {
            assert.equal(
                resolveBattleUnitHitEffectKey('night-raid-opening-strike', style),
                BATTLE_FLOW_FX.hitNightRaid,
                `風格 ${String(style)}`,
            );
        }
    });

    suite.test('五組風格特效都在 vfx-effects.json 且每一層都有 prefab', () => {
        const effects = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/vfx-effects.json'), 'utf8')).effects as Record<string, {
            blockId?: string; lifetime?: number; blocks?: Array<{ blockId: string; delay: number; duration?: number; scale?: number; tintHex?: string }>;
        }>;
        const registry = new Map(VFX_BLOCK_REGISTRY.map(block => [block.id, block] as const));
        for (const key of Object.values(EXPECTED)) {
            const def = effects[key];
            assert.ok(def, `${key} 不在特效表`);
            assert.ok(def.blocks && def.blocks.length >= 1, `${key} 應有積木序列`);
            for (const block of def.blocks!) {
                assert.ok(registry.get(block.blockId)?.prefabPath, `${key} 的積木 ${block.blockId} 沒有 prefab`);
            }
        }
    });

    return suite;
}
