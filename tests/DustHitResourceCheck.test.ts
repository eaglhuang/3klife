/**
 * DustHitResourceCheck.test.ts — PROG-2-11799：揚塵與受擊特效的設定與資源對照。
 * 1. 每個陸上兵種移動時都有揚塵（土黃粒子），騎兵揚塵較大。水軍水上不出塵（既有設計，見 MoveFeedback）。
 * 2. 每種攻擊風格的受擊特效鍵，都對應到 vfx-effects.json 裡存在的特效。
 */
import { strict as assert } from 'assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import { TerrainType, TroopType } from '../assets/scripts/shared/CommonEnums';
import { AttackStyle, attackStyleFor } from '../assets/scripts/battle/shared/AttackStyle';
import { DUST_COLOR_LIGHT, DUST_COLOR_DARK, moveDustFor } from '../assets/scripts/battle/shared/MoveFeedback';
import {
    BATTLE_FLOW_FX, BATTLE_HIT_VFX_BY_STYLE, resolveBattleUnitHitEffectKey,
} from '../assets/scripts/battle/views/BattleFlowVfx';
import { TestSuite } from './TestRunner';

const vfxEffects: Record<string, unknown> = JSON.parse(
    readFileSync(join(__dirname, '../assets/resources/data/vfx-effects.json'), 'utf8'),
).effects;
const hasEffect = (key: string): boolean => Object.prototype.hasOwnProperty.call(vfxEffects, key);

const ALL_TROOPS = Object.values(TroopType) as string[];
/** 水軍水上不出塵，其餘兵種在平地都要出塵。 */
const LAND_TROOPS = ALL_TROOPS.filter(t => t !== TroopType.Navy);
const STYLES: AttackStyle[] = ['thrust', 'shield', 'slash', 'bow', 'charge'];

export function createDustHitResourceCheckSuite(): TestSuite {
    const suite = new TestSuite('DustHitResourceCheck (揚塵與受擊特效資源對照)');

    suite.test('每個陸上兵種在平地都有揚塵，且是土黃粒子（每步至少 8 顆）', () => {
        for (const t of LAND_TROOPS) {
            const spec = moveDustFor(t, TerrainType.Plain);
            assert.equal(spec.kind, 'dust', `兵種 ${t} 應出塵`);
            assert.ok(spec.particleMin >= 8, `兵種 ${t} 每步粒子數下限應至少 8`);
            assert.ok(spec.particleMax >= spec.particleMin, `兵種 ${t} 粒子區間倒置`);
        }
        // 土黃色：R > G > B
        assert.ok(DUST_COLOR_LIGHT.r > DUST_COLOR_LIGHT.g && DUST_COLOR_LIGHT.g > DUST_COLOR_LIGHT.b, '亮端應為土黃');
        assert.ok(DUST_COLOR_DARK.r > DUST_COLOR_DARK.g && DUST_COLOR_DARK.g > DUST_COLOR_DARK.b, '暗端應為土黃');
    });

    suite.test('騎兵揚塵比步兵大、粒子更多', () => {
        const cav = moveDustFor(TroopType.Cavalry, TerrainType.Plain);
        const inf = moveDustFor(TroopType.Infantry, TerrainType.Plain);
        assert.ok(cav.scale > inf.scale, '騎兵塵粒放大倍率應大於步兵');
        assert.ok(cav.particleMin > inf.particleMin && cav.particleMax > inf.particleMax, '騎兵粒子數應多於步兵');
    });

    suite.test('水軍水上不出塵；河流格任何兵種都不出塵（既有設計）', () => {
        assert.equal(moveDustFor(TroopType.Navy, TerrainType.Plain).kind, 'none');
        for (const t of LAND_TROOPS) {
            assert.equal(moveDustFor(t, TerrainType.River).kind, 'none', `兵種 ${t} 在河流格不應出塵`);
        }
    });

    suite.test('每個兵種的攻擊風格都有定義，且非 generic 風格都在受擊特效表內', () => {
        for (const t of ALL_TROOPS) {
            const style = attackStyleFor(t);
            assert.ok(STYLES.includes(style) || style === 'generic', `兵種 ${t} 風格 ${style} 不合法`);
        }
        for (const style of STYLES) {
            const key = BATTLE_HIT_VFX_BY_STYLE[style];
            assert.ok(key, `風格 ${style} 缺少受擊特效鍵`);
            assert.ok(hasEffect(key), `風格 ${style} 的特效鍵 ${key} 在 vfx-effects.json 找不到`);
        }
        // 表內不應有多餘的鍵（武將 generic 不該出現在表裡）
        for (const k of Object.keys(BATTLE_HIT_VFX_BY_STYLE)) {
            assert.ok(STYLES.includes(k as AttackStyle), `對照表含多餘風格 ${k}`);
        }
    });

    suite.test('每種兵種的受擊特效解析結果都指向存在的特效', () => {
        for (const t of ALL_TROOPS) {
            const key = resolveBattleUnitHitEffectKey(undefined, attackStyleFor(t), hasEffect);
            assert.ok(hasEffect(key), `兵種 ${t} 解析到的受擊特效 ${key} 不存在`);
        }
    });

    suite.test('武將（generic）、未知風格回退 battle_hit_default，且該特效存在', () => {
        assert.ok(hasEffect(BATTLE_FLOW_FX.hitDefault), 'battle_hit_default 必須存在');
        assert.equal(resolveBattleUnitHitEffectKey(undefined, attackStyleFor('general'), hasEffect), BATTLE_FLOW_FX.hitDefault);
        assert.equal(resolveBattleUnitHitEffectKey(undefined, 'laser', hasEffect), BATTLE_FLOW_FX.hitDefault);
    });
    return suite;
}
