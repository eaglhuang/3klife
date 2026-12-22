/**
 * LifeSkillPlayGroup1.test.ts — 生活技能專屬玩法第 1 組（火與手工）八項（PROG-2-12013）
 * 織布、木匠、雕刻、染布、燒陶、編繩、琢玉、造紙：每項一支腳本玩家（依畫面狀態操作）能通關，
 * 另一個情境（閒置或亂按）會失敗。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PlayResult, PartState, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { WEAVE_COLS, WEAVE_ROWS } from '../assets/scripts/core/life/skillplay/games/WeavingPlay';
import { JOINT_SLOTS, JOINT_TRAY, KNOCK_ZONE, jointUpright } from '../assets/scripts/core/life/skillplay/games/CarpentryPlay';
import { dyeRecipe } from '../assets/scripts/core/life/skillplay/games/DyeingPlay';
import { jadeCell, jadeFaces } from '../assets/scripts/core/life/skillplay/games/JadeCarvingPlay';

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
/** 逐格推進：每格先讓 bot 看畫面操作一次，再推進時間 */
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance, tick: number) => void, dt = 0.02, maxSec = 40): PlayResult {
    let tick = 0;
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) {
        bot(inst, tick);
        inst.tick(dt);
        tick += 1;
    }
    return inst.result()!;
}

export function createLifeSkillPlayGroup1Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup1 火與手工八項玩法 (PROG-2-12013)');

    // ---- 織布 ----
    suite.test('織布：梭子對準目標格就投梭，織滿 8 列且零斷線成功', () => {
        const r = run(mk('weaving', 'wv-a'), (i) => {
            const x = part(i, 'shuttle').dx! / 0.76;
            const col = Math.min(WEAVE_COLS - 1, Math.floor(x * WEAVE_COLS));
            const target = Math.round(part(i, 'pattern').value! * (WEAVE_COLS - 1));
            if (col === target) i.press('throw', true);
        });
        assert.equals('success', r.outcome, '零斷線織滿');
        assert.equals(WEAVE_ROWS, Number(mk('weaving', 'wv-a').view().statusArgs[1]), '列數常數');
    });

    suite.test('織布：一直亂投梭會斷線到 3 次而失敗（閒置則逾時失敗）', () => {
        const broke = run(mk('weaving', 'wv-b'), (i) => {
            const x = part(i, 'shuttle').dx! / 0.76;
            const col = Math.min(WEAVE_COLS - 1, Math.floor(x * WEAVE_COLS));
            const target = Math.round(part(i, 'pattern').value! * (WEAVE_COLS - 1));
            if (col !== target) i.press('throw', true);
        });
        assert.equals('break', broke.endedBy, '斷線 3 次整匹廢掉');
        assert.equals('fail', broke.outcome, '失敗');
        assert.equals('timeout', run(mk('weaving', 'wv-c'), () => undefined).endedBy, '閒置逾時');
    });

    // ---- 木匠 ----
    const dragTo = (inst: SkillPlayInstance, x0: number, y0: number, x1: number, y1: number): void => {
        const base = { startX: x0, startY: y0, dx: 0, dy: 0 };
        inst.drag!('bench', { ...base, phase: 'start', x: x0, y: y0 });
        inst.drag!('bench', { ...base, phase: 'move', x: x1, y: y1 });
        inst.drag!('bench', { ...base, phase: 'end', x: x1, y: y1 });
    };
    const mid = (b: { x: number; y: number; w: number; h: number }): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
    /** 轉到正向再拖進榫眼 */
    const seat = (inst: SkillPlayInstance, p: number): void => {
        for (let k = 0; k < 4 && !jointUpright(p, Math.round(part(inst, `p${p}`).value! * 4)); k++) dragTo(inst, ...mid(JOINT_TRAY[p]), ...mid(JOINT_TRAY[p]));
        dragTo(inst, ...mid(JOINT_TRAY[p]), ...mid(JOINT_SLOTS[p]));
    };
    const knockInZone = (inst: SkillPlayInstance): void => {
        for (let k = 0; k < 400; k++) {
            const v = part(inst, 'meter').value!;
            if (v > KNOCK_ZONE[0] + 0.02 && v < KNOCK_ZONE[1] - 0.02) break;
            inst.tick(0.02);
        }
        inst.press('knock', true);
    };

    suite.test('木匠：轉正、拖進榫眼、抓節拍敲緊，三件全緊即成功', () => {
        for (const seed of ['cp-a', 'cp-b', 'cp-c']) {
            const inst = mk('carpentry', seed);
            for (const p of [0, 1, 2]) { seat(inst, p); knockInZone(inst); }
            assert.isTrue(inst.result()?.outcome === 'success', seed);
        }
    });

    suite.test('木匠：方向不對裝不進去且記失誤，四次散架；不動就逾時失敗', () => {
        const inst = mk('carpentry', 'cp-a');
        for (let k = 0; k < 4; k++) dragTo(inst, ...mid(JOINT_TRAY[0]), ...mid(JOINT_SLOTS[0]));
        assert.isTrue(inst.result()?.endedBy === 'broken', '凳腳起始必定歪著');
        const r = run(mk('carpentry', 'cp-b'), () => undefined);
        assert.isTrue(r.outcome === 'fail' && r.endedBy === 'timeout', '閒置');
    });

    // ---- 雕刻 ----
    suite.test('雕刻：按住刻刀並用左右移把刀拉回中線，刻滿輪廓成功', () => {
        const r = run(mk('carving', 'cv-a'), (i) => {
            i.press('carve', true);
            const err = part(i, 'blade').dx! / 0.35;
            i.press('left', err > 0.05);
            i.press('right', err < -0.05);
        });
        assert.equals('success', r.outcome, '有效刻線比例達 80%');
        assert.equals('done', r.endedBy, '刻滿');
    });

    suite.test('雕刻：完全不刻或不修正會失敗', () => {
        assert.equals('timeout', run(mk('carving', 'cv-b'), () => undefined).endedBy, '閒置逾時');
        const r = run(mk('carving', 'cv-c'), (i) => i.press('carve', true));
        assert.isTrue(r.outcome !== 'success', '只按刻、不拉回中線，不能成功');
    });

    // ---- 染布 ----
    suite.test('染布：依樣布配比點三缸、浸到指定秒數後撈起，成功', () => {
        const seed = 'dy-a';
        const recipe = dyeRecipe(makeRng(seed));
        const added = [0, 0, 0];
        const ids = ['red', 'blue', 'yellow'];
        let stage: 'mix' | 'dip' | 'lift' = 'mix';
        const r = run(mk('dyeing', seed), (i) => {
            if (stage === 'mix') {
                const k = [0, 1, 2].find((c) => added[c] < recipe.target[c]);
                if (k === undefined) stage = 'dip';
                else { added[k] += 1; i.press(ids[k], true); return; }
            }
            if (stage === 'dip') {
                const soak = parseFloat(i.view().statusArgs[1]);
                if (soak < recipe.soak - 0.02) i.press('dip', true);
                else { i.press('dip', false); stage = 'lift'; }
            }
            if (stage === 'lift') i.press('lift', true);
        });
        assert.equals('success', r.outcome, '配比與深淺都接近樣布');
        assert.equals('lift', r.endedBy, '撈起結束');
    });

    suite.test('染布：沒加染料就撈起算空缸失敗，閒置逾時失敗', () => {
        assert.equals('empty', run(mk('dyeing', 'dy-b'), (i) => { if (!i.finished()) i.press('lift', true); }).endedBy, '空缸撈起');
        assert.equals('timeout', run(mk('dyeing', 'dy-c'), () => undefined).endedBy, '閒置逾時');
    });

    // ---- 燒陶 ----
    suite.test('燒陶：按住拉坯並隨時扶正，拉到目標高度成功', () => {
        const r = run(mk('pottery', 'pt-a'), (i, tick) => {
            i.press('pull', true);
            const lean = part(i, 'clay').dx! / 0.12;
            if (tick % 5 === 0) {
                if (lean > 0.12) i.press('left', true);
                else if (lean < -0.12) i.press('right', true);
            }
        });
        assert.equals('success', r.outcome, '高度達標且歪斜不久');
        assert.equals('done', r.endedBy, '拉到目標');
    });

    suite.test('燒陶：不拉坯會逾時失敗', () => {
        const r = run(mk('pottery', 'pt-b'), () => undefined);
        assert.equals('fail', r.outcome, '閒置失敗');
        assert.isTrue(r.endedBy === 'timeout' || r.endedBy === 'collapse', '逾時或坯身垮掉');
    });

    suite.test('燒陶：坯身歪過頭拉不動，要先扶正', () => {
        const inst = mk('pottery', 'pt-d');
        inst.press('pull', true);
        let tilted = false;
        for (let k = 0; k < 400 && !tilted; k++) { inst.tick(0.02); tilted = Math.abs(part(inst, 'clay').dx! / 0.12) > 0.3; }
        assert.isTrue(tilted, '不扶會歪過頭');
        const h = part(inst, 'clay').value!;
        inst.tick(0.1);
        assert.isTrue(Math.abs(part(inst, 'clay').value! - h) < 1e-9, '歪過頭時高度不增加');
    });

    suite.test('燒陶：不看畫面亂點，300 局過關不到兩成', () => {
        const rng = makeRng('pot-spam');
        const ids = findSkillPlay('pottery')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('pottery', `pot-spam-${k}`);
            for (let n = 0; n < 2000 && !inst.finished(); n++) {
                if (n % 20 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    // ---- 編繩 ----
    suite.test('編繩：左右交替點並在斷股時補股，搓完成功', () => {
        let last: 'left' | 'right' = 'right';
        const r = run(mk('rope', 'rp-a'), (i, tick) => {
            if (tick % 10 !== 0) return;
            const broken = part(i, 'fiber').visible === true;
            if (broken) { i.press('mend', true); return; }
            last = last === 'left' ? 'right' : 'left';
            i.press(last, true);
        });
        assert.equals('success', r.outcome, '斷股都補上');
        assert.equals('done', r.endedBy, '搓完');
    });

    suite.test('編繩：斷股不補會斷到第 2 次而崩斷', () => {
        let last: 'left' | 'right' = 'right';
        const r = run(mk('rope', 'rp-b'), (i, tick) => {
            if (tick % 10 !== 0) return;
            last = last === 'left' ? 'right' : 'left';
            i.press(last, true);
        });
        assert.equals('snap', r.endedBy, '斷股兩次崩斷');
        assert.equals('fail', r.outcome, '失敗');
    });

    suite.test('編繩：連點同一顆會打結倒退', () => {
        const inst = mk('rope', 'rp-c');
        for (const id of ['left', 'right', 'left', 'right']) inst.press(id, true);
        const before = inst.view().progress!;
        inst.press('right', true);
        assert.isTrue(inst.view().progress! < before, '進度倒退');
    });

    suite.test('編繩：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('rope-spam');
        const ids = findSkillPlay('rope')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('rope', `rope-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    // ---- 琢玉 ----
    const hold = (inst: SkillPlayInstance, cell: number, sec: number): void => {
        const b = jadeCell(cell), x = b.x + b.w / 2, y = b.y + b.h / 2;
        inst.drag!('grind', { phase: 'start', x, y, startX: x, startY: y, dx: 0, dy: 0 });
        for (let t = 0; t < sec; t += 0.05) inst.tick(0.05);
        inst.drag!('grind', { phase: 'end', x, y, startX: x, startY: y, dx: 0, dy: 0 });
    };

    suite.test('琢玉：三個面的雜質磨乾淨且不碰玉心，成功', () => {
        for (const seed of ['jd-a', 'jd-b', 'jd-c']) {
            const inst = mk('jade_carving', seed);
            for (const face of jadeFaces(makeRng(seed))) { for (const c of face.impure) hold(inst, c, 0.6); inst.press('turn', true); }
            assert.isTrue(inst.result()?.outcome === 'success', seed);
        }
    });

    suite.test('琢玉：磨玉心兩次就裂；磨掉一部分仍有小收穫；閒置逾時失敗', () => {
        const faces = jadeFaces(makeRng('jd-b'));
        const inst = mk('jade_carving', 'jd-b');
        hold(inst, faces[0].impure[0], 0.6);
        hold(inst, faces[0].vein, 0.6); hold(inst, faces[0].vein, 0.6);
        const r = inst.result()!;
        assert.isTrue(r.endedBy === 'crack' && r.outcome === 'fail' && r.bonusRatio > 0, '失敗也有小收穫');
        assert.equals('timeout', run(mk('jade_carving', 'jd-c'), () => undefined).endedBy, '閒置逾時');
    });

    // ---- 造紙 ----
    const shake = (inst: SkillPlayInstance): void => {
        const at = (phase: 'start' | 'move' | 'end', x: number, y: number) => inst.drag!('shake', { phase, x, y, startX: 0.5, startY: 0.5, dx: 0, dy: 0 });
        at('start', 0.5, 0.5);
        for (const [x, y] of [[0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7]]) at('move', x, y);
        at('end', 0.5, 0.7);
    };

    suite.test('造紙：晃勻到過標線再起簾成功', () => {
        for (const seed of ['pm-a', 'pm-b', 'pm-c']) {
            const inst = mk('paper_making', seed);
            assert.isTrue(inst.view().progress! < 0.65, `起始不均 ${seed}`);
            // 沒過標線就晃；過了就停手等長條變綠
            for (let k = 0; k < 900 && !inst.finished() && part(inst, 'meter')!.tint !== 'good'; k++) {
                if (k % 20 === 0 && inst.view().progress! < 0.86) shake(inst);
                inst.tick(0.02);
            }
            inst.press('lift', true);
            assert.isTrue(inst.result()?.outcome === 'success', seed);
        }
    });

    suite.test('造紙：沒晃就起簾失敗但有小收穫；閒置逾時失敗', () => {
        const inst = mk('paper_making', 'pm-a');
        inst.press('lift', true);
        assert.isTrue(inst.result()!.outcome === 'fail' && inst.result()!.bonusRatio > 0, '失敗也有小收穫');
        assert.equals('timeout', run(mk('paper_making', 'pm-c'), () => undefined).endedBy, '閒置逾時');
    });

    suite.test('造紙：漿還在晃就起簾算失敗', () => {
        const inst = mk('paper_making', 'pm-b');
        for (let k = 0; k < 20 && inst.view().progress! < 0.86; k++) shake(inst);
        inst.press('lift', true);
        assert.equals('fail', inst.result()!.outcome, '剛晃完就起簾');
    });

    suite.test('造紙：不看畫面亂拖亂點，300 局過關不到兩成', () => {
        const rng = makeRng('paper-spam');
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('paper_making', `paper-spam-${k}`);
            let px = 0.5, py = 0.5;
            inst.drag!('shake', { phase: 'start', x: px, y: py, startX: px, startY: py, dx: 0, dy: 0 });
            for (let n = 0; n < 1100 && !inst.finished(); n++) {
                if (n % 15 === 0) {
                    const x = rng(), y = rng();
                    inst.drag!('shake', { phase: 'move', x, y, startX: 0.5, startY: 0.5, dx: x - px, dy: y - py });
                    px = x; py = y;
                    if (rng() < 0.15) inst.press('lift', true);
                }
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    return suite;
}
