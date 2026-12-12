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
import { inkAt, sawSetup } from '../assets/scripts/core/life/skillplay/games/CarpentryPlay';
import { dyeRecipe } from '../assets/scripts/core/life/skillplay/games/DyeingPlay';
import { carveLayout } from '../assets/scripts/core/life/skillplay/games/CarvingPlay';
import { JADE_DIRS } from '../assets/scripts/core/life/skillplay/games/JadeCarvingPlay';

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
    suite.test('木匠：鋸片跟著墨線微調，按住拉鋸推完整條墨線成功', () => {
        const seed = 'cp-a';
        const curve = sawSetup(makeRng(seed));
        const r = run(mk('carpentry', seed), (i, tick) => {
            i.press('saw', true);
            const x = part(i, 'saw').dx! / 0.7;
            const h = -part(i, 'saw').dy! / 0.25;
            const diff = inkAt(curve, x) - h;
            if (tick % 8 === 0 && Math.abs(diff) > 0.1) i.press(diff > 0 ? 'down' : 'up', true);
        });
        assert.equals('success', r.outcome, '墨線鋸完且卡鋸不超過一次');
        assert.equals('done', r.endedBy, '完整鋸完');
    });

    suite.test('木匠：沒按拉鋸就會逾時失敗', () => {
        const r = run(mk('carpentry', 'cp-b'), () => undefined);
        assert.equals('fail', r.outcome, '閒置失敗');
        assert.equals('timeout', r.endedBy, '逾時');
    });

    // ---- 雕刻 ----
    /** 雕刻腳本玩家：先點亮起的落刀點，再選對深淺 */
    const carveBot = (i: SkillPlayInstance): void => {
        const p = (i as unknown as { peek(): { point: number; depth: number; picked: boolean } }).peek();
        if (!p.picked) i.press(`pt${p.point}`, true);
        else i.press(p.depth === 0 ? 'shallow' : 'deep', true);
    };

    suite.test('雕刻：先點對落刀點、再選對深淺，六刀全中成功', () => {
        const r = run(mk('carving', 'cv-a'), carveBot);
        assert.equals('success', r.outcome, '六刀全中');
        assert.equals('done', r.endedBy, '刻完');
        assert.isTrue(r.bonusRatio >= 0.99, 'bonusRatio 為 1');
    });

    suite.test('雕刻：點錯點、刀法選反、或閒置都會失手', () => {
        const wrongDepth = run(mk('carving', 'cv-b'), (i) => {
            const p = (i as unknown as { peek(): { point: number; depth: number; picked: boolean } }).peek();
            if (!p.picked) i.press(`pt${p.point}`, true);
            else i.press(p.depth === 0 ? 'deep' : 'shallow', true);
        });
        assert.equals('fail', wrongDepth.outcome, '刀法全選反失敗');
        const idle = run(mk('carving', 'cv-c'), () => undefined, 0.05);
        assert.equals('fail', idle.outcome, '閒置失敗');
        const inst = mk('carving', 'cv-d');
        const p = (inst as unknown as { peek(): { point: number } }).peek();
        inst.press(`pt${(p.point + 1) % 6}`, true);
        assert.equals(1, Number(inst.view().statusArgs[3]), '點錯點記一次失手');
    });

    suite.test('雕刻：不同種子的落刀順序不同（專屬變化）', () => {
        const orders = new Set<string>();
        for (let n = 0; n < 12; n++) orders.add(JSON.stringify(carveLayout(makeRng(`cvl${n}`))));
        assert.isTrue(orders.size >= 3, '落刀順序與深淺隨機');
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
        assert.equals('timeout', r.endedBy, '逾時');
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

    // ---- 轉玉找紋 ----
    type JadePeek = { peek(): { vein: number; angle: number } };
    /** 轉到紋路方向（走最短方向）再下刀 */
    const jadeBot = (i: SkillPlayInstance): void => {
        const p = (i as unknown as JadePeek).peek();
        if (p.angle === p.vein) { i.press('cut', true); return; }
        const cw = (p.vein - p.angle + JADE_DIRS) % JADE_DIRS;
        i.press(cw <= JADE_DIRS / 2 ? 'rotR' : 'rotL', true);
    };

    suite.test('轉玉找紋：轉到紋路方向再下刀，三塊全切開成功', () => {
        const r = run(mk('jade_carving', 'jd-a'), jadeBot, 0.05);
        assert.equals('success', r.outcome, '三塊順紋切開');
        assert.equals('done', r.endedBy, '切完');
    });

    suite.test('轉玉找紋：沒對準就下刀崩裂三次失敗；照光時不能轉；閒置逾時失敗', () => {
        const r = run(mk('jade_carving', 'jd-b'), (i) => {
            const p = (i as unknown as JadePeek).peek();
            if (p.angle !== p.vein) i.press('cut', true);
            else i.press('rotR', true);
        }, 0.05);
        assert.equals('crack', r.endedBy, '崩裂三次');
        assert.equals('fail', r.outcome, '失敗');
        assert.equals('timeout', run(mk('jade_carving', 'jd-c'), () => undefined, 0.05).endedBy, '閒置逾時');
        const inst = mk('jade_carving', 'jd-d');
        const before = (inst as unknown as JadePeek).peek().angle;
        inst.press('light', true);
        inst.press('rotR', true);
        assert.equals(before, (inst as unknown as JadePeek).peek().angle, '照光中不能轉');
        assert.isTrue(part(inst, 'stone').value! >= 0, '照光時顯示貼合度');
        inst.press('light', false);
        assert.equals(0, part(inst, 'stone').value ?? 0, '放開後不顯示貼合度');
    });

    // ---- 造紙 ----
    suite.test('造紙：紙簾最高點按上、最低點按下、上下交替，抖夠次數成功', () => {
        let last: 'up' | 'down' | null = null;
        const r = run(mk('paper_making', 'pm-a'), (i) => {
            const w = part(i, 'screen').dy! / 0.04;
            if (w >= 0.95 && last !== 'up') { i.press('up', true); last = 'up'; }
            else if (w <= -0.95 && last !== 'down') { i.press('down', true); last = 'down'; }
        }, 0.01);
        assert.equals('success', r.outcome, '抖夠且濺水不超過一次');
        assert.equals('done', r.endedBy, '抖夠');
    });

    suite.test('造紙：一直連按上會濺水而不成紙，閒置逾時失敗', () => {
        const spam = run(mk('paper_making', 'pm-b'), (i) => i.press('up', true), 0.05);
        assert.equals('fail', spam.outcome, '連按失敗');
        assert.equals('timeout', spam.endedBy, '無法完成則逾時');
        assert.equals('timeout', run(mk('paper_making', 'pm-c'), () => undefined).endedBy, '閒置逾時');
    });

    return suite;
}
