/**
 * LifeSkillPlayGroup6.test.ts — 第 6 組武藝與樂舞專屬玩法（PROG-2-12013-G6）
 * 九項：耍槍、角力、使棍、擲刀、劍舞、吹笛、擊鼓、唱曲、操偶。
 * 每項至少兩個單元測試：腳本玩家過關、閒置失敗（另加各項的純函式或特有規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { SpearDrillInstance } from '../assets/scripts/core/life/skillplay/games/SpearDrillPlay';
import { DAGGER_DRAW_HITS, DAGGER_SUCCESS_HITS, daggerHits, daggerLanding } from '../assets/scripts/core/life/skillplay/games/DaggerPlay';
import { fluePitch } from '../assets/scripts/core/life/skillplay/games/FlutePlay';
import { singCurve } from '../assets/scripts/core/life/skillplay/games/SingingPlay';
import { PUPPET_POSES } from '../assets/scripts/core/life/skillplay/games/PuppetryPlay';

const IDS = ['spear_drill', 'wrestling', 'staff', 'dagger', 'sword_dance', 'flute', 'drumming', 'singing', 'puppetry'];

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
/** 以固定步長推進；每步先讓腳本玩家操作一次 */
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance) => void, maxSec = 40, dt = 0.02): PlayResult {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    assert.isTrue(inst.finished(), 'a finished play');
    return inst.result()!;
}
function advance(inst: SkillPlayInstance, sec: number, dt = 0.02): void {
    for (let t = 0; t < sec; t += dt) inst.tick(dt);
}

export function createLifeSkillPlayGroup6Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup6 武藝與樂舞玩法 (PROG-2-12013-G6)');

    suite.test('登錄：九項武藝樂舞都以 skillId 找得到，玩法名稱與核心操作各不相同', () => {
        const names = new Set<string>();
        const ops = new Set<string>();
        for (const id of IDS) {
            const e = findSkillPlay(id);
            assert.isTrue(e !== null, `${id} 已登錄`);
            names.add(e!.def.nameKey);
            ops.add(e!.def.coreOp);
            assert.equals(`life/skill-art/popups/${id}`, e!.def.art[0].sprite ?? '', `${id} 背景用現有彈出插圖`);
        }
        assert.equals(IDS.length, names.size, '玩法名稱不重複');
        assert.equals(IDS.length, ops.size, '核心操作不重複');
    });

    suite.test('耍槍：照亮起的靶刺就刺中八回合全部過關；刺假靶不算中', () => {
        const drill = new SpearDrillInstance(makeRng('spear-a'));
        const r = run(drill, (i) => {
            const p = (i as SpearDrillInstance).peek();
            if (p.real >= 0) i.press(`stab${p.real}`, true);
        });
        assert.equals('success', r.outcome, '全中過關');
        assert.equals('clear', r.endedBy);

        const fake = new SpearDrillInstance(makeRng('spear-b'));
        const r2 = run(fake, (i) => {
            const p = (i as SpearDrillInstance).peek();
            if (p.fake >= 0) i.press(`stab${p.fake}`, true);
        });
        assert.equals('fail', r2.outcome, '只刺假靶，一次也沒中');
    });

    suite.test('耍槍：假靶會閃爍、真靶穩定亮；刺沒亮的靶算失手', () => {
        const inst = new SpearDrillInstance(makeRng('spear-c'));
        let realOff = 0, fakeOff = 0, fakeSeen = 0;
        for (let n = 0; n < 2000 && !inst.finished(); n++) {
            const p = inst.peek();
            if (p.real >= 0 && part(inst, `dummy${p.real}`).value !== 1) realOff += 1;
            if (p.fake >= 0) { fakeSeen += 1; if (part(inst, `dummy${p.fake}`).value === 0) fakeOff += 1; }
            inst.tick(0.02);
        }
        assert.equals(0, realOff, '真靶一直亮');
        assert.isTrue(fakeSeen > 0 && fakeOff > 0 && fakeOff < fakeSeen, '假靶忽明忽暗');

        const miss = new SpearDrillInstance(makeRng('spear-d'));
        while (miss.peek().real < 0) miss.tick(0.02);
        miss.press(`stab${(miss.peek().real + 1) % 3}`, true);
        assert.equals(-1, miss.peek().real, '刺錯直接結束這回合');
        assert.equals('0', miss.view().statusArgs[2], '沒有命中');
    });

    suite.test('耍槍：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('spear_drill-spam');
        const ids = findSkillPlay('spear_drill')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('spear_drill', `spear_drill-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('角力：左右交替推並在爆發時按穩住可以推出對手；閒置會被推出圈外', () => {
        const inst = mk('wrestling', 'wr-a');
        let lastSide = 0;
        let tick = 0;
        const r = run(inst, (i) => {
            if (part(i, 'burst').visible) i.press('steady', true);
            if (tick++ % 6 === 0) { lastSide = 1 - lastSide; i.press(lastSide ? 'push_right' : 'push_left', true); }
        });
        assert.equals('success', r.outcome, '交替推加穩住過關');
        assert.equals('clear', r.endedBy);

        const idle = run(mk('wrestling', 'wr-b'), () => {});
        assert.equals('fail', idle.outcome, '閒置被推出圈外');
        assert.equals('escape', idle.endedBy);
    });

    suite.test('使棍：依方位提示格擋八擊全過關；閒置八擊全失手', () => {
        const inst = mk('staff', 'st-a');
        const r = run(inst, (i) => {
            const cue = part(i, 'cue');
            if (cue.visible) {
                const side = Math.round((cue.dx ?? 0) / 0.3) + 1;
                i.press(`block${side}`, true);
            }
        });
        assert.equals('success', r.outcome, '照提示格擋過關');
        assert.isTrue(r.bonusRatio >= 0.99, '八擊全擋 bonusRatio 為 1');

        const r2 = run(mk('staff', 'st-b'), () => {});
        assert.equals('fail', r2.outcome, '不格擋全部失手');
    });

    suite.test('使棍：擋錯邊算一次失手', () => {
        const inst = mk('staff', 'st-c');
        while (!part(inst, 'cue').visible) inst.tick(0.02);
        const side = Math.round((part(inst, 'cue').dx ?? 0) / 0.3) + 1;
        inst.press(`block${(side + 1) % 3}`, true);
        assert.equals('1', inst.view().statusArgs[2], '失手 1 次');
    });

    suite.test('使棍：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('staff-spam');
        const ids = findSkillPlay('staff')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('staff', `staff-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('擲刀：落點由角度加力道偏差決定；標準力道時落點等於角度', () => {
        assert.equals(0, daggerLanding(0, 0.6), '標準力道、角度 0');
        assert.isTrue(Math.abs(daggerLanding(0.5, 0.6) - 0.5) < 1e-9, '標準力道落點＝角度');
        assert.isTrue(daggerLanding(0, 1) > 0.4, '力道大落點偏右');
        assert.isTrue(daggerHits(0.1, 0.2) && !daggerHits(0.5, 0), '半徑內中靶、外面不中');
    });

    suite.test('擲刀：三刀都擲出後結束；結果為成功、平手或失敗其中之一', () => {
        const inst = mk('dagger', 'dg-a');
        for (let k = 0; k < 3; k++) {
            inst.press('charge', true);
            advance(inst, 0.6);
            inst.press('charge', false);
            advance(inst, 0.6);
        }
        assert.isTrue(inst.finished(), '三刀後結束');
        assert.isTrue(['success', 'draw', 'fail'].includes(inst.result()!.outcome), '結果合法');
        assert.equals('clear', inst.result()!.endedBy);
    });

    suite.test('擲刀：三刀全中成功、中兩刀平手、只中一刀失敗', () => {
        const d = findSkillPlay('dagger')!.def;
        assert.equals(3, DAGGER_SUCCESS_HITS, '全中才成功');
        assert.equals(2, DAGGER_DRAW_HITS, '兩刀平手');
        assert.isTrue(d.hintKey.endsWith('hint2'), '說明已換新鍵');
    });

    suite.test('擲刀：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('dagger-spam');
        const ids = findSkillPlay('dagger')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('dagger', `dagger-spam-${k}`);
            const held: Record<string, boolean> = {};
            for (let n = 0; n < 2000 && !inst.finished(); n++) {
                if (n % 15 === 0) {
                    const id = ids[Math.floor(rng() * ids.length)];
                    held[id] = !held[id];
                    inst.press(id, held[id]);
                }
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('劍舞：拍點準時按對應方向八招全滿分過關；全按錯方向失敗', () => {
        const inst = mk('sword_dance', 'sw-a');
        const dirKeys = ['dir_up', 'dir_right', 'dir_down', 'dir_left'];
        const r = run(inst, (i) => {
            const cue = part(i, 'cue');
            const beat = part(i, 'beat');
            if (cue.visible && (beat.value ?? 0) >= 0.98) i.press(dirKeys[Math.round((cue.value ?? 0) * 4) % 4], true);
        });
        assert.equals('success', r.outcome, '準時八招過關');
        assert.isTrue(Math.abs(r.bonusRatio - 1) < 1e-9, '全滿分');

        const wrong = run(mk('sword_dance', 'sw-b'), (i) => {
            const cue = part(i, 'cue');
            const beat = part(i, 'beat');
            if (cue.visible && (beat.value ?? 0) >= 0.98) i.press(dirKeys[(Math.round((cue.value ?? 0) * 4) + 1) % 4], true);
        });
        assert.equals('fail', wrong.outcome, '全按錯方向失敗');
    });

    suite.test('劍舞：拍點附近按錯方向算一招失手', () => {
        const inst = mk('sword_dance', 'sw-c');
        const dirKeys = ['dir_up', 'dir_right', 'dir_down', 'dir_left'];
        while ((part(inst, 'beat').value ?? 0) < 0.98) inst.tick(0.02);
        const d = Math.round((part(inst, 'cue').value ?? 0) * 4) % 4;
        inst.press(dirKeys[(d + 1) % 4], true);
        assert.equals('2', inst.view().statusArgs[0], '錯招後直接換下一招');
        assert.equals('0', inst.view().statusArgs[2], '沒得分');
    });

    suite.test('劍舞：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('sword-spam');
        const ids = findSkillPlay('sword_dance')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('sword_dance', `sword-spam-${k}`);
            for (let n = 0; n < 2000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('吹笛：孔一孔二組合出四個音；跟著曲譜吹可過關，閒置失敗', () => {
        assert.equals(0, fluePitch(false, false), '無孔為 0');
        assert.equals(3, fluePitch(true, true), '兩孔皆按為 3');
        assert.equals(1, fluePitch(true, false), '孔一為 1');

        const inst = mk('flute', 'fl-a');
        let blowing = true;
        const r = run(inst, (i) => {
            const pitch = part(i, 'pitch');
            const target = Math.round((pitch.value2 ?? 0) * 3);
            i.press('hole_a', (target & 1) === 1);
            i.press('hole_b', (target & 2) === 2);
            const breath = part(i, 'flute').value ?? 0;
            blowing = blowing ? breath > 0.1 : breath >= 0.5;
            i.press('blow', blowing);
        });
        assert.equals('success', r.outcome, '跟著曲譜吹過關');

        const idle = run(mk('flute', 'fl-b'), () => {});
        assert.equals('fail', idle.outcome, '閒置失敗');
    });

    suite.test('擊鼓：拍點到判定線時敲對應鼓面，十二拍全中過關；敲錯邊全失敗', () => {
        const inst = mk('drumming', 'dr-a');
        const r = run(inst, (i) => {
            const beat = part(i, 'beat');
            if ((beat.value ?? 0) >= 0.95) i.press(beat.tint === 'item4' ? 'drum_l' : 'drum_r', true);
        });
        assert.equals('success', r.outcome, '全中過關');
        assert.equals(12, Math.round(r.bonusRatio * 12), '十二拍全中');

        const wrong = run(mk('drumming', 'dr-b'), (i) => {
            const beat = part(i, 'beat');
            if ((beat.value ?? 0) >= 0.95) i.press(beat.tint === 'item4' ? 'drum_r' : 'drum_l', true);
        });
        assert.equals('fail', wrong.outcome, '敲錯邊失敗');
    });

    suite.test('擊鼓：沒拍點時亂敲超過三次直接失敗', () => {
        const inst = mk('drumming', 'dr-c');
        for (let i = 0; i < 4; i++) inst.press('drum_l', true);
        assert.isTrue(inst.finished(), '多敲四次結束');
        assert.equals('fail', inst.result()!.outcome, '多敲失敗');
    });

    suite.test('擊鼓：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('drum-spam');
        const ids = findSkillPlay('drumming')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('drumming', `drum-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('唱曲：旋律曲線可重現；腳本玩家跟著曲線走過關，閒置不及格', () => {
        assert.equals(singCurve(1.3, 0.2, 0.7), singCurve(1.3, 0.2, 0.7), '同參數同結果');
        assert.isTrue(Math.abs(singCurve(0, 0, 0)) < 1e-9, 't=0 且相位 0 時曲線為 0');

        const inst = mk('singing', 'sg-a');
        const r = run(inst, (i) => {
            const curve = part(i, 'curve');
            const voice = part(i, 'voice');
            const target = (curve.value ?? 0.5) * 2 - 1;
            const v = (voice.value ?? 0.5) * 2 - 1;
            i.press('up', v < target - 0.03);
            i.press('down', v > target + 0.03);
            i.press('steady', part(i, 'crack').visible === true);
        }, 40);
        assert.equals('success', r.outcome, '跟著曲線過關');

        const idle = run(mk('singing', 'sg-b'), () => {});
        assert.isTrue(idle.outcome !== 'success', '閒置不會過關');
    });

    suite.test('操偶：照動作提示拉線擺出四個姿勢過關；閒置完成零段失敗', () => {
        assert.equals(4, PUPPET_POSES.length, '四個動作');
        const inst = mk('puppetry', 'pp-a');
        const r = run(inst, (i) => {
            const cue = part(i, 'cue');
            const strings = part(i, 'strings');
            if (strings.tint === 'bad') { i.press('untangle', true); return; }
            if (!cue.visible) return;
            const l = strings.value ?? 0;
            const rr = strings.value2 ?? 0;
            i.press('left', l < (cue.value ?? 0) - 0.02);
            i.press('right', rr < (cue.value2 ?? 0) - 0.02);
        }, 40);
        assert.equals('success', r.outcome, '四段動作過關');

        const idle = run(mk('puppetry', 'pp-b'), () => {});
        assert.equals('fail', idle.outcome, '閒置失敗');
    });

    return suite;
}
