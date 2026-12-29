/**
 * LifeCarpentryGuide.test.ts — 木匠「榫卯拼裝」起點提示（A 項）
 * 開局還沒有抓過任何零件時，三個可拖零件要亮「金」提示；第一次抓起後提示熄掉。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { JOINT_TRAY } from '../assets/scripts/core/life/skillplay/games/CarpentryPlay';

function mk(seed: string): SkillPlayInstance {
    return findSkillPlay('carpentry')!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
const mid = (b: { x: number; y: number; w: number; h: number }): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];

export function createLifeCarpentryGuideSuite(): TestSuite {
    const suite = new TestSuite('LifeCarpentryGuide 木匠起點提示 (A)');

    suite.test('木匠：開局未抓過時三個零件都亮起點提示（tint gold）', () => {
        const inst = mk('cg-a');
        for (const p of [0, 1, 2]) assert.equals('gold', part(inst, `p${p}`).tint, `零件 p${p} 開局要亮`);
    });

    suite.test('木匠：第一次抓起任一零件後提示熄掉，之後其他零件不再亮', () => {
        const inst = mk('cg-b');
        const [x, y] = mid(JOINT_TRAY[0]);
        const base = { startX: x, startY: y, dx: 0, dy: 0 };
        inst.drag!('bench', { ...base, phase: 'start', x, y });
        inst.drag!('bench', { ...base, phase: 'cancel', x, y });
        for (const p of [0, 1, 2]) assert.equals('none', part(inst, `p${p}`).tint, `抓過後 p${p} 不再亮`);
    });

    suite.test('木匠：操作說明改用新鍵 life.play.carpentry3.hint（寫明從哪抓、何時敲）', () => {
        assert.equals('life.play.carpentry3.hint', findSkillPlay('carpentry')!.def.hintKey, '說明鍵');
    });

    return suite;
}
