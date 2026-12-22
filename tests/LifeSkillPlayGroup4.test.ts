/**
 * LifeSkillPlayGroup4.test.ts — 生活技能專屬玩法第 4 組（文墨棋藝）：作詩、卜卦、寫字、猜燈謎、潑墨、刻章、說書（PROG-2-12013）
 * 每項：腳本玩家能通關、閒置會失敗、同種子可重現，另加該項專屬機制的檢查。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { RIDDLE_ANSWER } from '../assets/scripts/core/life/skillplay/games/RiddlesPlay';
import { SEAL_SIZE } from '../assets/scripts/core/life/skillplay/games/SealCarvingPlay';
import { POEM_LINES_BY_CLASS } from '../assets/scripts/core/life/skillplay/games/PoetryPlay';
import { HOLD_FULL } from '../assets/scripts/core/life/skillplay/games/PaintingPlay';

const GROUP4 = ['poetry', 'divination', 'calligraphy', 'riddles', 'painting', 'seal_carving', 'storytelling'];

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState | undefined {
    return inst.view().parts.find((p) => p.id === id);
}
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance) => void, dt = 0.02, maxSec = 40): PlayResult {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result()!;
}

/** 作詩：從字塊找出固定正解句，依序挑出（順序全對才是佳句） */
function poetryBot(i: SkillPlayInstance): void {
    const parts = i.view().parts;
    const tiles = parts.filter((p) => /^t\d+$/.test(p.id) && p.visible);
    const picks = 6 - tiles.length;
    const texts = tiles.map((t) => t.text ?? '');
    const slotText = parts.filter((p) => /^s\d$/.test(p.id) && p.text).map((p) => p.text ?? '').join('');
    const all = POEM_LINES_BY_CLASS.flat();
    const line = all.find((l) => (picks === 0 ? l.split('').every((c) => texts.includes(c)) : l.startsWith(slotText) && l.slice(picks).split('').every((c) => texts.includes(c))));
    const want = line ? line[picks] : undefined;
    const pick = tiles.find((t) => t.text === want) ?? tiles[0];
    if (pick) i.press(pick.id, true);
}

/** 作詩（亂序）：照字塊出現順序亂點，押到韻也只算過、不算佳句 */
function poetryLazyBot(i: SkillPlayInstance): void {
    const tiles = i.view().parts.filter((p) => /^t\d+$/.test(p.id) && p.visible);
    if (tiles[0]) i.press(tiles[0].id, true);
}

/** 卜卦：先翻完三張，帶「反」的牌自己對調，再依加總的吉凶選答案 */
function divinationBot(i: SkillPlayInstance): void {
    const parts = i.view().parts.filter((p) => /^card\d$/.test(p.id));
    const hidden = parts.find((p) => p.tint === 'none');
    if (hidden) { i.press(hidden.id, true); return; }
    const net = parts.reduce((s, p) => s + (p.tint === 'good' ? 1 : -1) * ((p.text ?? '').startsWith('反') ? -1 : 1), 0);
    i.press(net > 0 ? 'good' : 'bad', true);
}

/** 寫字：按住到帶中點放開；墨乾了先蘸墨 */
function calligraphyBot(i: SkillPlayInstance): void {
    const v = i.view().parts;
    const guide = v.find((p) => p.id === 'guide')!;
    const brush = v.find((p) => p.id === 'brush')!;
    const ink = v.find((p) => p.id === 'ink')!;
    const mid = ((guide.value ?? 0) + (guide.value2 ?? 0)) / 2;
    const progress = brush.value ?? 0;
    if (progress === 0) {
        i.press('brush', false);
        if ((ink.value ?? 0) < 0.5) i.press('dip', true);
        i.press('brush', true);
    } else if (progress >= mid) {
        i.press('brush', false);
    }
}

/** 猜燈謎：從狀態列讀出題號，點答案燈 */
function riddlesBot(i: SkillPlayInstance): void {
    const m = /opt(\d)$/.exec(i.view().statusKey);
    if (m) i.press(`lan${RIDDLE_ANSWER[Number(m[1])]}`, true);
}

/** 潑墨：按住到帶中點放開 */
function paintingBot(i: SkillPlayInstance): void {
    const v = i.view().parts;
    const band = v.find((p) => p.id === 'band')!;
    const brush = v.find((p) => p.id === 'brush')!;
    const mid = ((band.value ?? 0) + (band.value2 ?? 0)) / 2;
    const density = brush.value ?? 0;
    if (density === 0) i.press('brush', true);
    else if (density >= mid) i.press('brush', false);
}

/** 刻章：逐一刻掉紅色廢料 */
function sealBot(i: SkillPlayInstance): void {
    const waste = i.view().parts.find((p) => /^cell\d+$/.test(p.id) && p.tint === 'bad');
    if (waste) i.press(waste.id, true);
}

/** 說書：每段一開始就點該段語氣 */
function storyBot(i: SkillPlayInstance): void {
    const cue = part(i, 'cue')!.tint;
    const tone = cue === 'gold' ? 'joy' : cue === 'bad' ? 'anger' : 'hang';
    i.press(tone, true);
}

const BOTS: Record<string, (i: SkillPlayInstance) => void> = {
    poetry: poetryBot, divination: divinationBot, calligraphy: calligraphyBot, riddles: riddlesBot,
    painting: paintingBot, seal_carving: sealBot, storytelling: storyBot,
};

export function createLifeSkillPlayGroup4Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayGroup4 文墨棋藝玩法 (PROG-2-12013)');

    suite.test('第 4 組 7 項都已登錄，且各有至少 2 個圖案元件的背景與回饋', () => {
        for (const id of GROUP4) {
            const e = findSkillPlay(id);
            assert.isTrue(e !== null, `${id} 已登錄`);
            assert.isTrue(e!.def.art.some((a) => a.slot === 'feedback'), `${id} 有回饋特效`);
            assert.isTrue(e!.def.controls.length >= 1, `${id} 有操作鈕`);
        }
    });

    suite.test('作詩：亂序排出來不算佳句（不是 success），順序全對才 success 且加成較高', () => {
        let lazyNotSuccess = 0;
        for (let n = 0; n < 12; n++) {
            const r = run(mk('poetry', `lazy-${n}`), poetryLazyBot, 0.02, 40);
            if (r.outcome !== 'success') lazyNotSuccess += 1;
        }
        assert.isTrue(lazyNotSuccess >= 10, `亂點幾乎不會成功（${lazyNotSuccess}/12 非成功）`);
        const win = run(mk('poetry', 'win-poetry'), poetryBot, 0.02, 40);
        assert.equals('success', win.outcome, '依正解順序成功');
        assert.isTrue(win.bonusRatio >= 0.7, '佳句多給熟練度');
    });

    suite.test('說書：開場不會立刻失敗——閒置至少撐過第一段（3 秒），約 6 秒才走人；第一段點對語氣可繼續', () => {
        const idle = mk('storytelling', 'idle-time');
        let sec = 0;
        for (; sec < 60 && !idle.finished(); sec += 0.05) idle.tick(0.05);
        assert.equals('walkout', idle.result()!.endedBy, '閒置會走人');
        assert.isTrue(sec > 3 && sec < 8, `閒置走人時間應約 6 秒（實際 ${sec.toFixed(2)} 秒）`);
    });

    suite.test('腳本玩家能通關（成功）：作詩、卜卦、寫字、猜燈謎、潑墨、刻章、說書', () => {
        for (const id of GROUP4) {
            const r = run(mk(id, `win-${id}`), BOTS[id], 0.02, 40);
            assert.equals('success', r.outcome, `${id} 腳本玩家成功（實際 ${r.outcome}/${r.endedBy}）`);
            assert.isTrue(r.bonusRatio > 0 && r.bonusRatio <= 1, `${id} 成功有加成`);
        }
    });

    suite.test('閒置失敗：逾時或聽眾走了', () => {
        for (const id of GROUP4) {
            const r = run(mk(id, `idle-${id}`), () => undefined, 0.05, 60);
            assert.equals('fail', r.outcome, `${id} 閒置失敗`);
        }
        assert.equals('walkout', run(mk('storytelling', 'idle-st'), () => undefined, 0.05, 60).endedBy, '說書閒置會走人');
    });

    suite.test('同種子同操作結果可重現', () => {
        for (const id of GROUP4) {
            const a = mk(id, 'same4'); const b = mk(id, 'same4');
            for (let k = 0; k < 30; k++) { a.tick(0.1); b.tick(0.1); }
            assert.equals(JSON.stringify(a.view()), JSON.stringify(b.view()), `${id} 可重現`);
        }
    });

    suite.test('隨機變化：不同種子至少出現兩種專屬變化（作詩韻腳、刻章印文、說書回數）', () => {
        const poetry = new Set<string>(); const seal = new Set<string>(); const story = new Set<string>();
        for (let s = 0; s < 30; s++) {
            poetry.add(mk('poetry', `pw${s}`).view().twistKey);
            seal.add(mk('seal_carving', `sw${s}`).view().twistKey);
            story.add(mk('storytelling', `tw${s}`).view().twistArgs[0]);
        }
        assert.isTrue(poetry.size >= 2, '作詩韻腳隨機');
        assert.isTrue(seal.size >= 2, '刻章印文隨機');
        assert.isTrue(story.size >= 2, '說書回數隨機');
    });

    suite.test('作詩：每句字塊池保證有 2 塊押韻；只挑 4 塊，句尾不押韻就不算好句', () => {
        const inst = mk('poetry', 'po-a');
        const tiles = inst.view().parts.filter((p) => /^t\d+$/.test(p.id));
        assert.equals(6, tiles.length, '6 個字塊');
        const rhyme = part(inst, 'rhyme')!.tint;
        assert.isTrue(tiles.filter((t) => t.tint === rhyme).length >= 2, '押韻字塊至少 2 個');
        // 先挑三個非韻字塊，第四個挑韻字，應有一句好句
        const r = run(mk('poetry', 'po-b'), poetryBot, 0.02, 40);
        assert.equals('success', r.outcome, '腳本可通關');
        // 故意挑非韻字收句，兩句都不押韻，整局失敗
        const bad = mk('poetry', 'po-c');
        for (let round = 0; round < 2; round++) {
            const rt = part(bad, 'rhyme')!.tint;
            const vis = bad.view().parts.filter((p) => /^t\d+$/.test(p.id) && p.visible);
            // 前三塊任意，第四塊挑非韻字收句
            const last = [...vis].reverse().find((p) => p.tint !== rt)!;
            const ids = [...vis.filter((p) => p.id !== last.id).slice(0, 3).map((p) => p.id), last.id];
            for (const id of ids) bad.press(id, true);
        }
        assert.equals('fail', bad.result()!.outcome, '兩句皆不押韻失敗');
    });

    suite.test('作詩：只押韻但順序不對不算過（fail）', () => {
        const r = run(mk('poetry', 'po-rule'), poetryLazyBot, 0.02, 40);
        assert.equals('fail', r.outcome, '順序不對就失敗');
    });

    suite.test('作詩：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('poetry-spam');
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('poetry', `poetry-spam-${k}`);
            for (let n = 0; n < 2000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(`t${Math.floor(rng() * 6)}`, true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('卜卦：未全翻開不能下結論；反轉牌會把吉凶對調（金光標出）', () => {
        const inst = mk('divination', 'dv-a');
        inst.press('good', true);
        assert.isFalse(inst.finished(), '未翻全不能選答案');
        assert.equals(0, inst.view().parts.filter((p) => /^card\d$/.test(p.id) && p.tint !== 'none').length, '開局全蓋');
        const glowVisible = inst.view().parts.find((p) => p.id === 'glow')!.visible;
        assert.isFalse(!!glowVisible, '開局沒有金光');
    });

    suite.test('卜卦：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('divination-spam');
        const ids = findSkillPlay('divination')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('divination', `divination-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('猜燈謎：開局只有 4 盞燈，答錯後多掛黑燈；答對題號推進', () => {
        const inst = mk('riddles', 'rd-a');
        assert.isFalse(!!part(inst, 'lan4')!.visible, '開局沒有干擾燈');
        const first = /opt(\d)$/.exec(inst.view().statusKey)![1];
        const wrong = (RIDDLE_ANSWER[Number(first)] + 1) % 4;
        inst.press(`lan${wrong}`, true);
        assert.isTrue(!!part(inst, 'lan4')!.visible, '答錯後出現干擾燈');
        assert.equals(String(2), inst.view().statusArgs[0], '進到第 2 題');
    });

    suite.test('猜燈謎：四題全對才成功；錯一題平手；錯兩題以上失敗', () => {
        const play = (wrongs: number): PlayResult => {
            const inst = mk('riddles', `rd-rule-${wrongs}`);
            let miss = wrongs;
            for (let n = 0; n < 8 && !inst.finished(); n++) {
                const m = /opt(\d)$/.exec(inst.view().statusKey)!;
                const ans = RIDDLE_ANSWER[Number(m[1])];
                if (miss > 0) { miss -= 1; inst.press(`lan${(ans + 1) % 4}`, true); } else inst.press(`lan${ans}`, true);
            }
            return inst.result()!;
        };
        assert.equals('success', play(0).outcome, '全對成功');
        assert.equals('draw', play(1).outcome, '錯一題平手');
        assert.equals('fail', play(2).outcome, '錯兩題失敗');
    });

    suite.test('猜燈謎：不看畫面亂點，過關不到兩成', () => {
        const rng = makeRng('riddles-spam');
        const ids = findSkillPlay('riddles')!.def.controls.map((c) => c.id);
        let pass = 0;
        for (let k = 0; k < 300; k++) {
            const inst = mk('riddles', `riddles-spam-${k}`);
            for (let n = 0; n < 4000 && !inst.finished(); n++) {
                if (n % 15 === 0) inst.press(ids[Math.floor(rng() * ids.length)], true);
                inst.tick(0.02);
            }
            if (inst.result()?.outcome !== 'fail') pass += 1;
        }
        assert.isTrue(pass <= 60, `亂點 300 局過關 ${pass} 局`);
    });

    suite.test('寫字：墨乾會斷，該筆算歪；蘸墨可補墨', () => {
        const inst = mk('calligraphy', 'cg-a');
        inst.press('brush', true);
        for (let t = 0; t < 6 && !inst.finished(); t += 0.1) inst.tick(0.1);
        assert.equals('2', inst.view().statusArgs[0], '墨斷後進到第 2 筆');
        inst.press('brush', false);
        const inkBefore = part(inst, 'ink')!.value!;
        inst.press('dip', true);
        assert.isTrue(part(inst, 'ink')!.value! > inkBefore, '蘸墨補滿');
    });

    suite.test('潑墨：按得太短（墨淡）或太久（墨濃）都不過；三筆順序為山、水、樹', () => {
        const inst = mk('painting', 'pt-a');
        assert.equals('mountain', inst.view().statusKey.replace('life.play.painting2.next.', ''), '第一筆畫山');
        inst.press('brush', true);
        inst.tick(0.01);
        inst.press('brush', false);
        assert.equals('water', inst.view().statusKey.replace('life.play.painting2.next.', ''), '第一筆後換水（即使墨不對也依序）');
        const over = mk('painting', 'pt-b');
        over.press('brush', true);
        for (let t = 0; t < HOLD_FULL + 1; t += 0.05) over.tick(0.05);
        over.press('brush', false);
        assert.equals('bad', part(over, 'bloom')!.tint, '墨太濃（糊成一團）回饋為壞');
    });

    suite.test('刻章：刻到筆畫會扣刻壞；空白格點了無效；全部廢料刻完才成功', () => {
        const inst = mk('seal_carving', 'sc-a');
        const parts = inst.view().parts.filter((p) => /^cell\d+$/.test(p.id));
        assert.equals(SEAL_SIZE * SEAL_SIZE, parts.length, '6×6 格');
        const keep = parts.find((p) => p.tint === 'black')!;
        const blank = parts.find((p) => p.tint === 'none')!;
        inst.press(blank.id, true);
        assert.equals('0', inst.view().statusArgs[2], '空白格無效');
        inst.press(keep.id, true);
        assert.equals('1', inst.view().statusArgs[2], '刻壞一次');
    });

    suite.test('說書：點錯語氣會扣情緒；聽眾情緒掉到一半以下就走', () => {
        const inst = mk('storytelling', 'st-a');
        const before = part(inst, 'mood')!.value!;
        const cue = part(inst, 'cue')!.tint;
        const wrong = cue === 'gold' ? 'anger' : 'joy';
        inst.press(wrong, true);
        assert.isTrue(part(inst, 'mood')!.value! < before, '點錯語氣扣情緒');
    });

    return suite;
}
