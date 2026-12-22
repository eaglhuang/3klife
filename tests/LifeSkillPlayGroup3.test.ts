/**
 * LifeSkillPlayGroup3.test.ts — 生活技能專屬玩法第 3 組（山野水澤）：養馬、種田、打獵、砍柴、養蜂、採野菜、看星、撐船（PROG-2-12013）
 * 驗收：每項至少 2 個單元測試（腳本玩家能通關；閒置會失敗），並確認已登錄到登錄表。
 */
import { TestSuite, assert } from './TestRunner';
import { FERRY_DOCK_X } from '../assets/scripts/core/life/skillplay/games/FerryingPlay';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PlayResult, SkillPlayInstance, PartState } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { FARM_CELLS, FARM_ROW_Y, FARM_TRAY } from '../assets/scripts/core/life/skillplay/games/FarmingPlay';
import { STAR_SLOTS } from '../assets/scripts/core/life/skillplay/games/StargazingPlay';

const GROUP3 = ['horse_care', 'farming', 'hunting', 'woodcutting', 'beekeeping', 'foraging', 'stargazing', 'ferrying'];

type Bot = (i: SkillPlayInstance) => void;

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState | undefined {
    return inst.view().parts.find((p) => p.id === id);
}
/** 逐格推進直到結束或上限；每格先給 bot 一次操作機會 */
function run(inst: SkillPlayInstance, bot: Bot, dt = 0.02, maxSec = 60): PlayResult {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result()!;
}

/** 按下、沿路拖過各點、在最後一點放手 */
function dragPath(i: SkillPlayInstance, id: string, pts: number[][]): void {
    const [sx, sy] = pts[0];
    pts.forEach(([x, y], k) => {
        i.drag!(id, { phase: k === 0 ? 'start' : 'move', x, y, startX: sx, startY: sy, dx: 0, dy: 0 });
    });
    const [ex, ey] = pts[pts.length - 1];
    i.drag!(id, { phase: 'end', x: ex, y: ey, startX: sx, startY: sy, dx: 0, dy: 0 });
}

/** 各項的腳本玩家（只讀畫面狀態，不偷看內部變數） */
const BOTS: Record<string, Bot> = {
    horse_care: (i) => {
        const ag = part(i, 'agitation')!.value!;
        if (ag >= 0.55) { i.press('brush', false); i.press('pat', true); } else i.press('brush', true);
    },
    farming: (i) => {
        for (let k = 0; k < FARM_CELLS; k++) {
            const c = part(i, `cell${k}`)!;
            if (!c.visible || c.value) continue;
            dragPath(i, 'field', [[FARM_TRAY.x, FARM_TRAY.y], [0.5 + c.dx!, FARM_ROW_Y]]);
            return;
        }
    },
    hunting: (i) => {
        const v = i.view();
        const dist = Number(v.statusArgs[0]) / 100;
        const watching = part(i, 'prey')!.tint === 'bad';
        if (dist <= 0.19) { i.press('sneak', false); i.press('shoot', true); }
        else i.press('sneak', !watching);
    },
    woodcutting: (() => {
        let pressed = false;
        return (i) => {
            const axe = part(i, 'axe')!.dx! / 0.5 + 0.5;
            const grain = part(i, 'log')!.value!;
            const inWindow = Math.abs(axe - grain) <= 0.05;
            if (inWindow && !pressed) { pressed = true; i.press('chop', true); }
            if (!inWindow) pressed = false;
        };
    })(),
    beekeeping: (i) => {
        const calm = part(i, 'calm')!.value!;
        i.press('smoke', calm < 0.7);
        if (part(i, 'comb')!.visible && calm >= 0.6) i.press('harvest', true);
    },
    foraging: (i) => {
        for (let k = 0; k < 6; k++) {
            const p = part(i, `patch${k}`)!;
            if (p.visible && p.tint === 'green') i.press(`patch${k}`, true);
        }
    },
    stargazing: (i) => {
        const stars = STAR_SLOTS.map((p, k) => ({ ...p, s: part(i, `star${k}`)! }));
        const a = stars.find((p) => p.s.value === 1)!;
        const b = stars.find((p) => p.s.tint === 'good');
        const cl = part(i, 'cloud')!;
        const cloud = { x: 0.5 + cl.dx!, y: 0.5 + cl.dy! };
        if (!b || !b.s.visible) return;
        const clear = (p: number[], q: number[]): boolean => Array.from({ length: 41 }, (_, k) => k / 40).every((f) => {
            const x = p[0] + (q[0] - p[0]) * f, y = p[1] + (q[1] - p[1]) * f;
            if (Math.abs(x - cloud.x) < 0.15 && Math.abs(y - cloud.y) < 0.11) return false;
            return stars.every((s) => s.s.tint !== 'none' || Math.hypot(s.x - x, s.y - y) > 0.06);
        });
        // 直線不通就繞一個中間點
        const mids = [[a.x, a.y], [0.5, 0.42], [0.5, 0.95], [0.5, 0.08], [0.05, 0.45], [0.92, 0.5], [0.4, 0.68], [0.66, 0.66]];
        const mid = mids.find((m) => clear([a.x, a.y], m) && clear(m, [b.x, b.y]));
        if (mid) dragPath(i, 'sky', [[a.x, a.y], mid, [b.x, b.y]]);
    },
    ferrying: (i) => {
        const boat = part(i, 'boat')!;
        const x = 0.5 + boat.dx!, progress = boat.dy! / 0.68;
        const ahead = [0, 1, 2].find((k) => [0.3, 0.52, 0.74][k] > progress);
        // 目標：閃開下一個障礙；沒有障礙就對準渡口
        let goal = FERRY_DOCK_X;
        if (ahead !== undefined) {
            const h = 0.5 + part(i, `hazard${ahead}`)!.dx!;
            goal = h > 0.5 ? h - 0.22 : h + 0.22;
        }
        const dx = Math.max(-0.4, Math.min(0.4, (x - goal) * 2));
        i.drag!('river', { phase: 'end', x: 0.5, y: 0.2, startX: 0.5, startY: 0.5, dx, dy: -0.2 });
    },
};

export function createLifeSkillPlayGroup3Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup3 山野水澤八項玩法 (PROG-2-12013)');

    suite.test('第 3 組八項都已登錄，且各自有圖案元件與操作鈕', () => {
        for (const id of GROUP3) {
            const e = findSkillPlay(id);
            assert.isTrue(e !== null, `${id} 已登錄`);
            assert.isTrue(e!.def.art.some((a) => a.slot === 'target'), `${id} 有目標物`);
            assert.isTrue(e!.def.art.some((a) => a.slot === 'feedback'), `${id} 有回饋特效`);
            assert.isTrue(e!.def.controls.length > 0, `${id} 有操作鈕`);
        }
    });

    for (const id of GROUP3) {
        suite.test(`${id}：腳本玩家能通關（兩個種子都成功）`, () => {
            for (const seed of ['g3-a', 'g3-b']) {
                const r = run(mk(id, seed), BOTS[id]);
                assert.equals('success', r.outcome, `${id} seed=${seed} 結果（endedBy=${r.endedBy}）`);
                assert.isTrue(r.bonusRatio >= 0 && r.bonusRatio <= 1, `${id} bonus 在 0～1`);
            }
        });

        suite.test(`${id}：閒置不操作會失敗，且同種子可重現`, () => {
            const idle = run(mk(id, 'g3-idle'), () => undefined);
            assert.isTrue(idle.outcome !== 'success', `${id} 閒置不應通關（endedBy=${idle.endedBy}）`);
            const x = mk(id, 'same'); const y = mk(id, 'same');
            for (let k = 0; k < 20; k++) { x.tick(0.1); y.tick(0.1); }
            assert.equals(JSON.stringify(x.view()), JSON.stringify(y.view()), `${id} 同種子可重現`);
        });
    }

    suite.test('刷馬：按著刷子拍、或馬還平靜時拍會受驚；放開後過線再拍才有用', () => {
        const ag = (i: SkillPlayInstance): number => part(i, 'agitation')!.value!;
        const calm = mk('horse_care', 'pat-calm');
        const before = ag(calm);
        calm.press('pat', true);
        assert.isTrue(ag(calm) > before, '平靜時拍：焦躁上升');
        const held = mk('horse_care', 'pat-held');
        for (; ag(held) < 0.5;) { held.press('brush', true); held.tick(0.05); }
        const high = ag(held);
        held.press('pat', true);
        assert.isTrue(ag(held) > high, '按著刷子拍：焦躁上升');
        held.press('brush', false);
        const top = ag(held);
        held.press('pat', true);
        assert.isTrue(ag(held) < top, '放開刷子再拍：焦躁下降');
        const mash = run(mk('horse_care', 'mash'), (i) => { i.press('brush', true); i.press('pat', true); });
        assert.equals('fail', mash.outcome, '邊刷邊狂拍不能過關');
    });

    suite.test('撐船：往前推不算撐篙；撞沉或偏離時仍有小收穫', () => {
        const still = mk('ferrying', 'push');
        still.drag!('river', { phase: 'end', x: 0.5, y: 0.8, startX: 0.5, startY: 0.5, dx: 0, dy: 0.3 });
        assert.equals(0, still.view().progress);
        const inst = mk('ferrying', 'lost');
        for (let k = 0; k < 40 && !inst.finished(); k++) {
            inst.drag!('river', { phase: 'end', x: 0.9, y: 0.2, startX: 0.5, startY: 0.5, dx: 0.4, dy: -0.2 });
            inst.tick(0.5);
        }
        const r = inst.result()!;
        assert.isTrue(r.outcome !== 'success' && r.bonusRatio > 0, '失敗也有小收穫');
    });

    suite.test('種田：放歪與放到種過的格子算失誤；沒拖到田裡不算', () => {
        const inst = mk('farming', 'drop');
        const misses = (): string => inst.view().statusArgs[2];
        const k = Array.from({ length: FARM_CELLS }, (_, n) => n).find((n) => part(inst, `cell${n}`)!.visible)!;
        const x = 0.5 + part(inst, `cell${k}`)!.dx!;
        const tray = [FARM_TRAY.x, FARM_TRAY.y];
        dragPath(inst, 'field', [[0.6, 0.2], [x, FARM_ROW_Y]]);
        dragPath(inst, 'field', [tray, [x, 0.3]]);
        assert.equals('0', inst.view().statusArgs[0], '沒從秧把拿、沒拖到田裡：都沒種下');
        assert.equals('0', misses(), '也不算失誤');
        dragPath(inst, 'field', [tray, [x + 0.1, FARM_ROW_Y]]);
        assert.equals('1', misses(), '放在兩格中間：歪一次');
        dragPath(inst, 'field', [tray, [x, FARM_ROW_Y]]);
        assert.equals('1', inst.view().statusArgs[0], '放在正中央：種下一株');
        dragPath(inst, 'field', [tray, [x, FARM_ROW_Y]]);
        assert.equals('2', misses(), '放在種過的格子：再歪一次');
    });

    suite.test('看星：放錯地方線會斷；拖回起點只是取消；手指被雲碰到線會斷', () => {
        const at = (i: SkillPlayInstance): number[] => { const k = STAR_SLOTS.findIndex((_, n) => part(i, `star${n}`)!.value === 1); return [STAR_SLOTS[k].x, STAR_SLOTS[k].y]; };
        const inst = mk('stargazing', 'snap');
        const a = at(inst);
        dragPath(inst, 'sky', [a, a]);
        assert.equals('0', inst.view().statusArgs[2], '原地放手不算失誤');
        dragPath(inst, 'sky', [a, [a[0], a[1] - 0.12]]);
        assert.equals('1', inst.view().statusArgs[2], '放在空處：線斷');
        assert.equals('1', inst.view().statusArgs[0], '沒有連上');
        // 手指停在雲的路上等雲飄過來
        const wait = mk('stargazing', 'cloud');
        const s = at(wait);
        const y = 0.5 + part(wait, 'cloud')!.dy!;
        wait.drag!('sky', { phase: 'start', x: s[0], y: s[1], startX: s[0], startY: s[1], dx: 0, dy: 0 });
        wait.drag!('sky', { phase: 'move', x: 0.98, y, startX: s[0], startY: s[1], dx: 0, dy: 0 });
        const before = Number(wait.view().statusArgs[2]);
        for (let n = 0; n < 1100; n++) wait.tick(0.02);
        assert.isTrue(before === 1 || Number(wait.view().statusArgs[2]) === 1, '雲飄到手指上：線斷一次');
    });

    suite.test('種田、看星：不看畫面亂拖，過關不到兩成', () => {
        const rng = makeRng('drag-spam');
        for (const [id, area] of [['farming', 'field'], ['stargazing', 'sky']]) {
            let pass = 0;
            for (let k = 0; k < 200; k++) {
                const inst = mk(id, `${id}-spam-${k}`);
                for (let n = 0; n < 2100 && !inst.finished(); n++) {
                    // 起點給對（最寬鬆的亂拖）：秧把，或任一顆星；終點隨機
                    if (n % 25 === 0) {
                        const st = STAR_SLOTS[Math.floor(rng() * 6)], en = STAR_SLOTS[Math.floor(rng() * 6)];
                        dragPath(inst, area, id === 'farming' ? [[FARM_TRAY.x, FARM_TRAY.y], [rng(), rng()]] : [[st.x, st.y], [en.x, en.y]]);
                    }
                    inst.tick(0.02);
                }
                if (inst.result()?.outcome !== 'fail') pass += 1;
            }
            assert.isTrue(pass <= 40, `${id} 亂拖 200 局過關 ${pass} 局`);
        }
    });

    suite.test('撐船：不看畫面亂拖，過關不到兩成', () => {
        const rng = makeRng('ferry-spam');
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('ferrying', `ferry-spam-${k}`);
            for (let n = 0; n < 2100 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.drag!('river', { phase: 'end', x: 0.5, y: 0.5, startX: 0.5, startY: 0.5, dx: rng() * 0.8 - 0.4, dy: rng() * 0.8 - 0.4 });
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂拖 300 局過關 ${pass} 局`);
    });

    suite.test('養蜂：沒有蜜格亂伸手會被叮；取蜜後要再燻；一直燻不放不能過關', () => {
        const calm = (i: SkillPlayInstance): number => part(i, 'calm')!.value!;
        const early = mk('beekeeping', 'early');
        early.press('harvest', true);
        assert.equals('1', early.view().statusArgs[2], '沒有蜜格時伸手：被叮一次');
        const inst = mk('beekeeping', 'take');
        for (let k = 0; k < 2000 && !(part(inst, 'comb')!.visible && calm(inst) >= 0.6); k++) { inst.press('smoke', calm(inst) < 0.68); inst.tick(0.02); }
        const ready = calm(inst);
        inst.press('harvest', true);
        assert.equals('1', inst.view().statusArgs[0], '取到一格蜜');
        assert.isTrue(calm(inst) < ready, '取蜜後安靜度下降');
        const hold = mk('beekeeping', 'hold');
        const r = run(hold, (i) => { i.press('smoke', true); if (part(i, 'comb')!.visible) i.press('harvest', true); });
        assert.isTrue(r.outcome !== 'success', '一直燻不放不能過關');
        assert.equals('hot', part(hold, 'calm')!.tint, '燻過頭量條要變色');
    });

    suite.test('採野菜：採滿 9 株且誤採不超過 1 次成功，誤採第 2 次就失敗', () => {
        const inst = mk('foraging', 'fg-rule');
        const pick = (tint: string): boolean => {
            for (let k = 0; k < 6; k++) { const p = part(inst, `patch${k}`)!; if (p.visible && (tint === 'green' ? p.tint === 'green' : p.tint !== 'green')) { inst.press(`patch${k}`, true); return true; } }
            return false;
        };
        for (let n = 0; n < 2000 && !pick('poison'); n++) inst.tick(0.02);
        assert.isTrue(!inst.finished(), '誤採一次還沒失敗');
        for (let n = 0; n < 2000 && !pick('poison'); n++) inst.tick(0.02);
        inst.tick(0.02);
        assert.equals('fail', inst.result()!.outcome, '誤採第二次失敗');
        const ok = mk('foraging', 'fg-rule2');
        for (let n = 0; n < 4000 && !ok.finished(); n++) {
            for (let k = 0; k < 6; k++) { const p = part(ok, `patch${k}`)!; if (p.visible && p.tint === 'green') ok.press(`patch${k}`, true); }
            ok.tick(0.02);
        }
        assert.equals('success', ok.result()!.outcome, '全採可食者成功');
        assert.equals('9', ok.view().statusArgs[1], '目標 9 株');
    });

    suite.test('採野菜：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('fg-spam');
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('foraging', `fg-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(`patch${Math.floor(rng() * 6)}`, true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('養蜂：不看畫面亂點（按住放開隨機切換），過關不到兩成', () => {
        const rng = makeRng('bee-spam');
        const cs = findSkillPlay('beekeeping')!.def.controls;
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('beekeeping', `bee-spam-${k}`);
            const held: Record<string, boolean> = {};
            for (let n = 0; n < 3000 && !inst.finished(); n++) {
                if (n % 40 === 0) {
                    const c = cs[Math.floor(rng() * cs.length)];
                    if (c.kind === 'hold') { held[c.id] = !held[c.id]; inst.press(c.id, held[c.id]); } else { inst.press(c.id, true); inst.press(c.id, false); }
                }
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    return suite;
}
