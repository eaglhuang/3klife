/**
 * LifeSmithingGlow.test.ts — 打鐵「趁熱打鐵」敲鈕外圈提示（B）
 * 火候在綠區（SMITH_GOOD_LO..SMITH_GOOD_HI）時，敲鈕外圈持續顯示；離開綠區就消失。不改判定。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { SMITH_GOOD_LO, SMITH_GOOD_HI } from '../assets/scripts/core/life/skillplay/games/SmithingPlay';

function mk(seed: string): SkillPlayInstance {
    return findSkillPlay('smithing')!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState | undefined {
    return inst.view().parts.find((p) => p.id === id);
}
function heat(inst: SkillPlayInstance): number {
    return part(inst, 'bar')!.value!;
}

export function createLifeSmithingGlowSuite(): TestSuite {
    const suite = new TestSuite('LifeSmithingGlow 打鐵敲鈕外圈提示 (B)');

    suite.test('打鐵：開局火候高於綠區，敲鈕外圈不顯示', () => {
        const inst = mk('sg-a');
        assert.isTrue(heat(inst) > SMITH_GOOD_HI, '開局在綠區之上');
        assert.isTrue(part(inst, 'hitglow')?.visible === false, '開局不顯示');
    });

    suite.test('打鐵：火候進入綠區後外圈持續顯示，離開綠區就消失', () => {
        const inst = mk('sg-b');
        for (let i = 0; i < 2000 && !(heat(inst) >= SMITH_GOOD_LO && heat(inst) <= SMITH_GOOD_HI); i++) inst.tick(0.02);
        assert.isTrue(heat(inst) >= SMITH_GOOD_LO && heat(inst) <= SMITH_GOOD_HI, '推進到綠區');
        for (let i = 0; i < 5; i++) {
            assert.isTrue(part(inst, 'hitglow')?.visible === true, `綠區內第 ${i} 次取樣仍顯示`);
            inst.tick(0.02);
        }
        for (let i = 0; i < 2000 && heat(inst) >= SMITH_GOOD_LO; i++) inst.tick(0.02);
        assert.isTrue(part(inst, 'hitglow')?.visible === false, '離開綠區後消失');
    });

    suite.test('打鐵：說明改用新鍵 life.play.smithing2.hint（指向右側火候表、敲鈕亮起時敲）', () => {
        assert.equals('life.play.smithing2.hint', findSkillPlay('smithing')!.def.hintKey, '說明鍵');
    });

    return suite;
}
