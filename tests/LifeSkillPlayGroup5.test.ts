/**
 * LifeSkillPlayGroup5.test.ts — 生活技能專屬玩法 第 5 組（醫術與買賣）：草藥、針灸、接骨、接生、推拿、採買、擺攤、鑑定（PROG-2-12013）
 * 每項至少兩個單元測試：腳本玩家（用畫面回報的狀態操作）能通關；閒置或做錯會失敗；另加同種子可重現與圖形齊全。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay, listSkillPlays } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { HERB_DRAWERS, HERB_PAN, herbMarkX } from '../assets/scripts/core/life/skillplay/games/HerbalPlay';
import { GROUP5_SHAPE_IDS } from '../assets/scripts/ui/life/cocos/SkillPlayShapesGroup5';

const G5 = ['herbal', 'acupuncture', 'bonesetting', 'midwife', 'massage', 'trading', 'street_stall', 'appraisal'];

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
function step(inst: SkillPlayInstance, sec: number, dt = 0.02): void {
    for (let t = 0; t < sec && !inst.finished(); t += dt) inst.tick(dt);
}

export function createLifeSkillPlayGroup5Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup5 醫術與買賣玩法 (PROG-2-12013)');

    suite.test('登錄：第 5 組 8 項都已登錄，且圖形名單都在圖形庫', () => {
        for (const id of G5) assert.isTrue(findSkillPlay(id) !== null, `${id} 已登錄`);
        for (const e of listSkillPlays()) {
            if (!G5.includes(e.def.skillId)) continue;
            for (const a of e.def.art) assert.isTrue((GROUP5_SHAPE_IDS as readonly string[]).includes(a.shape) || a.shape === 'spark' || a.shape === 'steam' || a.shape === 'heat_gauge' || a.shape === 'breath_gauge' || ['rx_slip', 'herb_icon', 'steelyard_beam', 'steelyard_pan', 'steelyard_weight', 'powder'].includes(a.shape), `${e.def.skillId}.${a.id} 圖形合法`);
        }
        assert.equals(GROUP5_SHAPE_IDS.length, new Set(GROUP5_SHAPE_IDS).size, '第 5 組圖形名稱不重複');
    });

    suite.test('同種子可重現：8 項跑相同操作後畫面狀態一致', () => {
        for (const id of G5) {
            const a = mk(id, 'g5-same'); const b = mk(id, 'g5-same');
            for (let k = 0; k < 50; k++) { a.tick(0.1); b.tick(0.1); }
            assert.equals(JSON.stringify(a.view()), JSON.stringify(b.view()), `${id} 可重現`);
        }
    });

    /** 拖曳腳本玩家：從 (x0,y0) 拖到 (x1,y1) */
    const drag = (inst: SkillPlayInstance, x0: number, y0: number, x1: number, y1: number): void => {
        const base = { startX: x0, startY: y0, dx: 0, dy: 0 };
        inst.drag!('scale', { ...base, phase: 'start', x: x0, y: y0 });
        inst.drag!('scale', { ...base, phase: 'move', x: x1, y: y1 });
        inst.drag!('scale', { ...base, phase: 'end', x: x1, y: y1 });
    };
    const mid = (b: { x: number; y: number; w: number; h: number }): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
    const addHerb = (inst: SkillPlayInstance, h: number): void => drag(inst, ...mid(HERB_DRAWERS[h]), ...mid(HERB_PAN));
    const setMark = (inst: SkillPlayInstance, m: number): void => drag(inst, herbMarkX(1), 0.2, herbMarkX(m), 0.2);
    const herbOf = (inst: SkillPlayInstance, rx: number): number => ['item0', 'item1', 'item2', 'item3', 'item4', 'gold'].indexOf(part(inst, `rx${rx}`).tint!);

    suite.test('草藥：照藥籤調秤砣、抓藥到持平、包起來，兩味都成即通關（抓過頭倒掉重抓）', () => {
        for (const seed of ['herb-a', 'herb-b', 'herb-c', 'herb-d']) {
            const inst = mk('herbal', seed);
            for (const rx of [0, 1]) {
                const herb = herbOf(inst, rx), qian = Number(part(inst, `rx${rx}`).text);
                setMark(inst, qian);
                assert.equals(String(qian), part(inst, 'weight').text, '秤砣停在藥籤錢數');
                for (let k = 0; k < 60 && part(inst, 'beam').tint !== 'good'; k++) {
                    addHerb(inst, herb);
                    if (part(inst, 'beam').value! > 0.5) drag(inst, ...mid(HERB_PAN), ...mid(HERB_DRAWERS[0]));
                }
                inst.press('wrap', true);
            }
            assert.equals('success', inst.result()!.outcome, seed);
        }
    });

    suite.test('草藥：禁藥上秤當場失敗；沒持平就包三次失敗；閒置逾時失敗', () => {
        const p = mk('herbal', 'herb-a');
        addHerb(p, herbOf(p, 2));
        assert.equals('poison', p.result()!.endedBy, '禁藥');
        const w = mk('herbal', 'herb-a');
        setMark(w, 6);
        for (let k = 0; k < 3; k++) { addHerb(w, herbOf(w, 0)); w.press('wrap', true); }
        assert.equals('wrong', w.result()!.endedBy);
        const idle = mk('herbal', 'herb-idle');
        step(idle, 40);
        assert.equals('timeout', idle.result()!.endedBy);
        assert.equals('fail', idle.result()!.outcome);
    });

    suite.test('針灸：照亮起的目標穴逐一按住下針（深度適中）可中三穴成功；亂下針喊痛失敗', () => {
        const inst = mk('acupuncture', 'acu-a');
        const targets = [0, 1, 2, 3, 4, 5].filter((i) => part(inst, `pt${i}`).value === 1);
        assert.equals(3, targets.length, '一局 3 個目標穴');
        for (const i of targets) {
            inst.press(`p${i}`, true); inst.press('needle', true);
            step(inst, 0.55); inst.press('needle', false);
        }
        assert.equals('success', inst.result()!.outcome, '三穴中且無痛成功');
        const bad = mk('acupuncture', 'acu-b');
        for (let k = 0; k < 6 && !bad.finished(); k++) {
            bad.press(`p${k % 6}`, true); bad.press('needle', true); step(bad, 1.5); bad.press('needle', false);
        }
        assert.equals('pain', bad.result()!.endedBy, '下錯穴喊痛三次失敗');
    });

    suite.test('接骨：按住拉鈕把骨頭牽到虛線附近鬆手即接正；一直鬆手沒對準三次失敗', () => {
        const inst = mk('bonesetting', 'bone-a');
        let dir = 0;
        for (let k = 0; k < 4000 && !inst.finished(); k++) {
            const x = part(inst, 'bone').dx!; const tgt = part(inst, 'target').dx!;
            const diff = tgt - x;
            const want = Math.abs(diff) <= 0.02 ? 0 : Math.sign(diff);
            if (want !== dir) {
                if (dir === -1) inst.press('pull_l', false);
                if (dir === 1) inst.press('pull_r', false);
                if (want === -1) inst.press('pull_l', true);
                if (want === 1) inst.press('pull_r', true);
                dir = want;
            }
            inst.tick(0.02);
        }
        assert.equals('success', inst.result()!.outcome, '接正成功');
        const idle = mk('bonesetting', 'bone-b');
        for (let k = 0; k < 3 && !idle.finished(); k++) { idle.press('pull_r', true); step(idle, 0.2); idle.press('pull_r', false); }
        assert.isTrue(idle.finished(), '三次鬆手沒接正就結束');
        assert.isTrue(idle.result()!.outcome !== 'success', '沒對準不能算成功');
    });

    suite.test('接生：跟著節拍在拍點按對吸吐（吸吐交替）可成功；全程亂按失敗', () => {
        const inst = mk('midwife', 'mid-a');
        let last = -1; let k = 0; let pressedK = -1;
        for (let t = 0; t < 40 && !inst.finished(); t += 0.02) {
            const v = part(inst, 'marker').value!;
            if (v < last - 0.5) k += 1;
            last = v;
            if (v >= 0.95 && pressedK !== k) { inst.press(k % 2 === 0 ? 'in' : 'out', true); pressedK = k; }
            inst.tick(0.02);
        }
        assert.equals('success', inst.result()!.outcome, '十拍以上按對成功');
        const bad = mk('midwife', 'mid-b');
        for (let t = 0; t < 40 && !bad.finished(); t += 0.02) { bad.press('in', true); bad.tick(0.02); }
        assert.isTrue(bad.result()!.outcome !== 'success', '亂按不能成功');
    });

    suite.test('推拿：沿背推行到痠痛點，按壓每處舒緩（一次不超過 1.2 秒）可成功；全程不按失敗', () => {
        const inst = mk('massage', 'mas-a');
        const spots = [0, 1, 2].map((i) => part(inst, `s${i}`).dx! / 0.84);
        for (let k = 0; k < 6000 && !inst.finished(); k++) {
            const pos = part(inst, 'palm').dx! / 0.84;
            const zone = spots.findIndex((s, i) => part(inst, `s${i}`).value! < 1 && Math.abs(pos - s) <= 0.04);
            if (zone >= 0) {
                inst.press('stroke', false);
                inst.press('press', true);
                step(inst, 1.0);
                inst.press('press', false);
            } else {
                inst.press('stroke', true);
            }
            inst.tick(0.02);
        }
        assert.equals('success', inst.result()!.outcome, '三處舒緩且喊痛不超過一次');
        const idle = mk('massage', 'mas-b');
        step(idle, 45);
        assert.equals('fail', idle.result()!.outcome, '閒置失敗');
    });

    suite.test('推拿：手掌中心對到痠痛點中心時可以按；快喊痛前手掌會變紅', () => {
        const inst = mk('massage', 'mas-align');
        const art = findSkillPlay('massage')!.def.art;
        const center = (id: string): number => { const a = art.find((x) => x.id === id)!; return a.fx + a.fw / 2 + part(inst, id).dx!; };
        inst.press('stroke', true);
        for (let k = 0; k < 2000 && center('palm') < center('s0'); k++) inst.tick(0.02);
        inst.press('stroke', false);
        inst.press('press', true);
        step(inst, 0.5);
        assert.isTrue(part(inst, 's0').value! > 0, '看起來對準就按得到');
        assert.equals('none', part(inst, 'palm').tint, '剛按還沒變色');
        step(inst, 0.5);
        assert.equals('hot', part(inst, 'palm').tint, '快喊痛前先變紅');
        assert.equals('0', inst.view().statusArgs[2], '變紅時還沒喊痛');
    });

    suite.test('推拿、釣魚、刷馬：不看畫面亂點，過關不到兩成', () => {
        for (const id of ['massage', 'fishing', 'horse_care']) {
            const rng = makeRng(`${id}-spam`);
            const cs = findSkillPlay(id)!.def.controls;
            let pass = 0;
            for (let k = 0; k < 300; k++) {
                const inst = mk(id, `${id}-spam-${k}`);
                const held: Record<string, boolean> = {};
                for (let n = 0; n < 2100 && !inst.finished(); n++) {
                    if (n % 15 === 0) {
                        const c = cs[Math.floor(rng() * cs.length)];
                        if (c.kind === 'hold') { held[c.id] = !held[c.id]; inst.press(c.id, held[c.id]); } else inst.press(c.id, true);
                    }
                    inst.tick(0.02);
                }
                if (inst.result()?.outcome !== 'fail') pass += 1;
            }
            assert.isTrue(pass <= 60, `${id} 亂點 300 局過關 ${pass} 局`);
        }
    });

    suite.test('採買：籃子裝滿最佳組合後成交即成功；不裝直接成交失敗', () => {
        const seed = 'trade-a';
        let solved = false;
        for (let mask = 1; mask < 16 && !solved; mask++) {
            const inst = mk('trading', seed);
            for (let i = 0; i < 4; i++) if (mask & (1 << i)) inst.press(`g${i}`, true);
            inst.press('sell', true);
            if (inst.result()?.outcome === 'success') solved = true;
        }
        assert.isTrue(solved, '存在一組貨品能成交成功');
        const empty = mk('trading', seed);
        empty.press('sell', true);
        assert.equals('fail', empty.result()!.outcome, '空籃成交失敗');
        const over = mk('trading', seed);
        for (let i = 0; i < 4; i++) over.press(`g${i}`, true);
        assert.isTrue(Number(over.view().statusArgs[5]) <= 5, '籃子不超過容量');
    });

    suite.test('擺攤：窗口內點對應那側吆喝可成交五筆成功；不吆喝熱度降到零失敗', () => {
        const inst = mk('street_stall', 'stall-a');
        for (let k = 0; k < 4000 && !inst.finished(); k++) {
            const c0 = part(inst, 'c0'); const c1 = part(inst, 'c1');
            const pos0 = c0.visible ? c0.dx! / 0.3 : -1;
            const pos1 = c1.visible ? -c1.dx! / 0.3 : -1;
            const p0 = c0.tint === 'item3' ? [0.8, 0.9] : [0.45, 0.85];
            const p1 = c1.tint === 'item3' ? [0.8, 0.9] : [0.45, 0.85];
            if (pos0 >= p0[0] && pos0 <= p0[1]) inst.press('call_0', true);
            if (pos1 >= p1[0] && pos1 <= p1[1]) inst.press('call_1', true);
            inst.tick(0.02);
        }
        assert.equals('success', inst.result()!.outcome, '五筆成交');
        const idle = mk('street_stall', 'stall-b');
        step(idle, 40);
        assert.equals('fail', idle.result()!.outcome, '閒置失敗');
    });

    suite.test('鑑定：按住放大鏡細看，找到贗品（看得到破綻）後標記定案成功；亂標失敗', () => {
        const inst = mk('appraisal', 'app-a');
        let fake = -1;
        for (let i = 0; i < 3 && fake < 0; i++) {
            inst.press(`r${i}`, true);
            inst.press('lens', true);
            step(inst, 2.1, 0.1);
            inst.press('lens', false);
            if (part(inst, 'flaw').visible) fake = i;
        }
        assert.isTrue(fake >= 0, '細看能看出贗品破綻');
        inst.press(`r${fake}`, true);
        inst.press('mark', true);
        inst.press('confirm', true);
        assert.equals('success', inst.result()!.outcome, '標中贗品且細看成功');
        const bad = mk('appraisal', 'app-b');
        bad.press('r0', true); bad.press('mark', true); bad.press('confirm', true);
        assert.isTrue(bad.result()!.outcome !== 'success', '沒細看就標不能算成功');
    });

    return suite;
}
