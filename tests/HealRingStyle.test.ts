// PROG-2-11720：治療綠環的外觀設定與觸發接線（純資料＋原始碼比對，不載入引擎）。
import { strict as assert } from 'assert';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { HEAL_RING_ARROW_UP, HEAL_RING_COLORS, HEAL_RING_TEXTURE_PATH } from '../assets/scripts/battle/shared/HealRingStyle';
import { TestSuite } from './TestRunner';

const VIEWS = join(__dirname, '..', 'assets', 'scripts', 'battle', 'views');

export function createHealRingStyleSuite(): TestSuite {
    const suite = new TestSuite('HealRingStyle');
    suite.test('治療綠環：沿用 vfx_core 的 addlife 環貼圖，顏色為綠、箭頭朝上', () => {
        assert.equal(HEAL_RING_TEXTURE_PATH, 'vfx_core:textures/rings/tex_ring_addlife');
        for (const layer of [HEAL_RING_COLORS.ring, HEAL_RING_COLORS.main, HEAL_RING_COLORS.arrow]) {
            assert.ok(layer.g > layer.r && layer.g > layer.b, '治療層要偏綠，不能與 HP− 紅環混淆');
        }
        assert.equal(HEAL_RING_ARROW_UP, true, '治療是回復，箭頭朝上');
    });
    suite.test('治療綠環：治療事件時呼叫 playHealRing（與治療光同一時機）', () => {
        const bridge = join(VIEWS, 'BattleUIBridge.ts');
        const renderer = join(VIEWS, 'UnitRenderer.ts');
        if (!existsSync(bridge) || !existsSync(renderer)) return;
        const bridgeSrc = readFileSync(bridge, 'utf8');
        const rendererSrc = readFileSync(renderer, 'utf8');
        assert.ok(/playHealLight\?\.\(live\.id\);[\s\S]{0,120}playHealRing\?\.\(live\.lane, live\.depth\)/.test(bridgeSrc), '治療事件要在治療光後播綠環');
        assert.ok(/public playHealRing\(lane: number, depth: number\)/.test(rendererSrc), 'UnitRenderer 要有 playHealRing');
        assert.ok(/healRingPool\.initialize\(\{[^)]*ringTexturePath: HEAL_RING_TEXTURE_PATH/.test(rendererSrc), '治療環 pool 要用 HEAL_RING_TEXTURE_PATH 初始化');
    });
    return suite;
}
