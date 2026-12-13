/**
 * LifeSkillPlayGroup2.test.ts — 生活技能專屬玩法第 2 組（灶台與茶酒）：做點心、豆腐、醃菜、拉麵、炒茶、煎藥（PROG-2-12013）
 * 驗收：腳本玩家能通關、閒置或操作錯誤會照規則失敗、同種子可重現、隨機變化會出現不同結果。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { SNACK_SHAPE_TOL, SNACK_STYLES, STEAM_MAX } from '../assets/scripts/core/life/skillplay/games/SnacksPlay';
import { TOFU_GREEN } from '../assets/scripts/core/life/skillplay/games/TofuPlay';
import { PICK_NEED, SALT_GREEN } from '../assets/scripts/core/life/skillplay/games/PicklingPlay';
import { NOODLE_READY } from '../assets/scripts/core/life/skillplay/games/NoodlesPlay';
import { ROAST_KINDS } from '../assets/scripts/core/life/skillplay/games/TeaRoastPlay';
import { DECO_RECIPES } from '../assets/scripts/core/life/skillplay/games/DecoctionPlay';

const DT = 0.02;

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
/** 逐格推進：每格先讓 bot 操作一次再 tick；到達上限秒數仍未結束就回傳 null */
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance) => void, dt = DT, maxSec = 40): PlayResult | null {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result();
}

export function createLifeSkillPlayGroup2Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup2 灶台與茶酒玩法 (PROG-2-12013)');

    suite.test('做點心：腳本捏到樣式、入籠、蒸熟時揭蓋成功；閒置逾時失敗；太早揭蓋是生的', () => {
        const snackBot = (i: SkillPlayInstance): void => {
            const st = part(i, 'steam');
            if (st.visible) {
                const sec = st.value! * STEAM_MAX;
                if (sec >= 4.5 && sec <= 5.5) i.press('lift', true);
                return;
            }
            const d = part(i, 'dough').value!;
            const target = part(i, 'mold').value!;
            i.press('pinch', d < target - 0.02);
            if (Math.abs(d - target) <= SNACK_SHAPE_TOL) i.press('steam', true);
        };
        assert.equals('success', run(mk('snacks', 'sn-a'), snackBot)!.outcome, '捏對形狀並揭蓋成功');
        assert.equals('timeout', run(mk('snacks', 'sn-b'), () => undefined)!.endedBy, '閒置逾時');
        const raw = mk('snacks', 'sn-c');
        const tgt = part(raw, 'mold').value!;
        raw.press('pinch', true);
        for (let k = 0; k < 2000 && part(raw, 'dough').value! < tgt - 0.02; k++) raw.tick(DT);
        raw.press('pinch', false);
        raw.press('steam', true);
        raw.press('lift', true);
        assert.equals('raw', raw.result()?.endedBy, '入籠後立刻揭蓋是生的');
        assert.equals(SNACK_STYLES.length, 3, '三種點心樣式');
    });

    suite.test('做點心：捏錯形狀退回麵團並記失誤；失誤三次碎掉；樣式隨機', () => {
        const inst = mk('snacks', 'sn-m');
        // 捏到 1.0 必定超出任何樣式的容許範圍（最大目標 0.85）
        inst.press('pinch', true);
        for (let k = 0; k < 200; k++) inst.tick(DT);
        inst.press('pinch', false);
        inst.press('steam', true);
        assert.equals(0, part(inst, 'dough').value!, '捏錯後麵團退回');
        assert.isTrue(!inst.finished(), '第一次失誤還在進行');
        for (let k = 0; k < 2; k++) { inst.press('pinch', true); for (let j = 0; j < 200; j++) inst.tick(DT); inst.press('pinch', false); inst.press('steam', true); }
        assert.equals('ruined', inst.result()!.endedBy, '失誤三次碎掉');
        const styles = new Set<string>();
        for (let s = 0; s < 30; s++) styles.add(mk('snacks', `sty${s}`).view().twistKey);
        assert.isTrue(styles.size >= 2, '點心樣式會隨機');
    });

    suite.test('豆腐：按住壓到綠區再成型成功；壓過頭崩碎；閒置逾時失敗', () => {
        const tofuBot = (i: SkillPlayInstance): void => {
            const w = part(i, 'water').value!;
            if (w >= TOFU_GREEN[0] && w <= TOFU_GREEN[1]) i.press('set', true);
            else i.press('press', w < TOFU_GREEN[0]);
        };
        assert.equals('success', run(mk('tofu', 'tf-a'), tofuBot)!.outcome, '綠區成型成功');
        const crush = mk('tofu', 'tf-b');
        for (let k = 0; k < 2000 && !crush.finished(); k++) { crush.press('press', true); crush.tick(DT); }
        assert.equals('crushed', crush.result()!.endedBy, '壓過頭崩碎');
        assert.equals('timeout', run(mk('tofu', 'tf-c'), () => undefined)!.endedBy, '閒置逾時');
    });

    suite.test('醃菜：挑對偏好配料並把鹽量停在綠區封缸成功；鹽加過頭發苦；挑錯配料封缸失敗', () => {
        const pickBot = (i: SkillPlayInstance): void => {
            const want = i.view().parts.filter((p) => /^want\d$/.test(p.id) && p.visible !== false);
            if (want.length) {
                const ing = ['item0', 'item1', 'item2', 'item3', 'item4'].indexOf(want[0].tint!);
                i.press(`ing${ing}`, true);
                return;
            }
            const s = part(i, 'salt').value!;
            i.press('salt', s < 0.6);
            if (s >= SALT_GREEN[0] && s <= SALT_GREEN[1]) i.press('seal', true);
        };
        assert.equals('success', run(mk('pickling', 'pk-a'), pickBot)!.outcome, '配料與鹽量都對');
        const bitter = mk('pickling', 'pk-b');
        for (let k = 0; k < 1500 && !bitter.finished(); k++) { bitter.press('salt', true); bitter.tick(DT); }
        assert.equals('bitter', bitter.result()!.endedBy, '鹽過多發苦');
        const wrong = mk('pickling', 'pk-c');
        const prefs = wrong.view().parts.filter((p) => /^want\d$/.test(p.id)).map((p) => p.tint);
        const others = ['item0', 'item1', 'item2', 'item3', 'item4'].filter((t) => !prefs.includes(t as never));
        for (const t of others.slice(0, PICK_NEED)) wrong.press(`ing${['item0', 'item1', 'item2', 'item3', 'item4'].indexOf(t)}`, true);
        wrong.press('seal', true);
        assert.equals('fail', wrong.result()!.outcome, '配料全挑錯、沒加鹽封缸失敗');
    });

    suite.test('拉麵：拉到綠線、踩拍子對折六次成功；拉過頭麵條斷；閒置逾時失敗', () => {
        const noodleBot = (i: SkillPlayInstance): void => {
            const st = part(i, 'noodle').value!;
            i.press('pull', st < NOODLE_READY);
            const beat = part(i, 'beat').value!;
            if (st >= NOODLE_READY && Math.min(beat, 1 - beat) <= 0.1) i.press('fold', true);
        };
        const ok = run(mk('noodles', 'nd-a'), noodleBot, DT, 120);
        assert.equals('success', ok!.outcome, '踩拍對折六次');
        const snap = mk('noodles', 'nd-b');
        for (let k = 0; k < 500 && !snap.finished(); k++) { snap.press('pull', true); snap.tick(DT); }
        assert.equals('snapped', snap.result()!.endedBy, '拉過頭斷掉');
        assert.equals('timeout', run(mk('noodles', 'nd-c'), () => undefined)!.endedBy, '閒置逾時');
    });

    suite.test('炒茶：一直翻炒並在過熱時撤火，溫度留綠區成功；不翻炒會焦；茶種隨機', () => {
        let tapped = false;
        const roastBot = (i: SkillPlayInstance): void => {
            i.press('stir', true);
            const h = part(i, 'heat').value!;
            if (h > 0.62 && !tapped) { i.press('cool', true); tapped = true; }
            if (h < 0.5) tapped = false;
        };
        assert.equals('success', run(mk('tea_roast', 'tr-a'), roastBot)!.outcome, '溫度留綠區');
        assert.equals('scorch', run(mk('tea_roast', 'tr-b'), () => undefined)!.endedBy, '沒翻炒就焦');
        const kinds = new Set<string>();
        for (let s = 0; s < 30; s++) kinds.add(mk('tea_roast', `tk${s}`).view().twistKey);
        assert.equals(ROAST_KINDS.length, kinds.size, '三種茶種都會出現');
    });

    suite.test('煎藥：把火守在藥方區間、水少就加水、濃度到綠區出鍋成功；水乾見底失敗', () => {
        let calls = 0;
        let nextWater = 4;
        const decoBot = (i: SkillPlayInstance): void => {
            calls += 1;
            const f = part(i, 'fire').value!;
            const z = part(i, 'zone');
            i.press('fan', f < (z.value! + z.value2!) / 2);
            if (calls * DT >= nextWater) { i.press('water', true); nextWater += 4; }
            const d = part(i, 'pot').value!;
            if (d >= 0.62 && d <= 0.78) i.press('pour', true);
        };
        assert.equals('success', run(mk('decoction', 'dc-a'), decoBot)!.outcome, '火候守住、濃度到綠區');
        assert.equals('dry', run(mk('decoction', 'dc-b'), () => undefined)!.endedBy, '不加水水乾見底');
        assert.equals(DECO_RECIPES.length, 3, '三種藥方');
    });

    return suite;
}
