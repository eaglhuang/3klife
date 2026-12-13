// 奧義鏡頭震動資料檢查：vfx-effects.json 內每個奧義特效（battle_ult_<武將> 與共用的 battle_skill_ultimate）都要有 cameraShake，
// 且 strength／duration 為正數、落在輕中重可用範圍內，避免新增武將時漏設震動。
import { strict as assert } from 'assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite } from './TestRunner';

type Shake = { strength: number; duration: number };

export function createUltCameraShakeDataSuite(): TestSuite {
    const suite = new TestSuite('UltCameraShakeData');
    const effects = JSON.parse(
        readFileSync(join(__dirname, '../assets/resources/data/vfx-effects.json'), 'utf8'),
    ).effects as Record<string, { cameraShake?: Shake } | string>;

    const ultKeys = Object.keys(effects).filter((k) => k.startsWith('battle_ult_') || k === 'battle_skill_ultimate');

    suite.test('每個奧義特效都有 cameraShake 設定', () => {
        const missing = ultKeys.filter((k) => {
            const def = effects[k];
            return typeof def !== 'object' || !def.cameraShake;
        });
        assert.deepEqual(missing, [], `缺少 cameraShake 的奧義：${missing.join(', ')}`);
    });

    suite.test('奧義震動 strength 與 duration 為正數且在輕中重範圍內', () => {
        for (const k of ultKeys) {
            const cs = (effects[k] as { cameraShake: Shake }).cameraShake;
            assert.ok(cs.strength > 0 && cs.strength <= 0.3, `${k} strength=${cs.strength} 超出範圍`);
            assert.ok(cs.duration > 0 && cs.duration <= 0.5, `${k} duration=${cs.duration} 超出範圍`);
        }
    });

    suite.test('奧義數量不為零（確認資料掃描有效）', () => {
        assert.ok(ultKeys.length >= 19, `奧義特效只找到 ${ultKeys.length} 筆`);
    });

    return suite;
}
