/**
 * LifeSkillPlayFramework.test.ts — 生活技能專屬玩法框架與 6 項代表玩法（PROG-2-12013）
 * 驗收：登錄表以 skillId 對應；圖案元件表四種角色齊全、不是純色塊；6 套玩法操作各不相同；
 * 腳本玩家能通關、閒置會失敗；同種子可重現；企劃表 52 項齊全；缺圖清單與程式標記一致。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { withPlayFallback } from '../assets/scripts/core/life/skillplay/SkillPlayZhFallback';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { collectMissingArt, findSkillPlay, listSkillPlays } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { PRACTICE_GAME_IDS } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import { TEA_LEAVES } from '../assets/scripts/core/life/skillplay/games/TeaBrewPlay';
import { SMITH_GOOD_HI, SMITH_GOOD_LO } from '../assets/scripts/core/life/skillplay/games/SmithingPlay';
import { ARCHERY_ARROWS, archeryRingScore } from '../assets/scripts/core/life/skillplay/games/ArcheryPlay';
import { CHESS_SIZE, CHESS_WIN, chessAiMove, chessWinner } from '../assets/scripts/core/life/skillplay/games/ChessPlay';
import { COOK_STEPS } from '../assets/scripts/core/life/skillplay/games/CookingPlay';
import { DragTracker } from '../assets/scripts/core/life/skillplay/SkillPlayDrag';

const DOC_DIR = path.join(__dirname, '..', 'docs', '遊戲規格文件', '系統規格書');
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-skill-catalog.json'), 'utf8')) as { skills: { id: string }[] };

/** 52 項整合後全部都已實作 */
const DONE = catalog.skills.map((s) => s.id);

function mk(id: string, seed: string): SkillPlayInstance {
    return findSkillPlay(id)!.create(makeRng(seed));
}
function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
/** 逐格推進直到結束或上限；每格先給 bot 一次操作機會 */
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance) => void, dt = 0.02, maxSec = 40): PlayResult {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result()!;
}

export function createLifeSkillPlayFrameworkSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayFramework 專屬玩法框架 (PROG-2-12013)');

    suite.test('登錄表：6 項代表技能以 skillId 找得到，未登錄回 null', () => {
        for (const id of DONE) assert.isTrue(findSkillPlay(id) !== null, `${id} 已登錄`);
        assert.equals(DONE.length, listSkillPlays().length, '共 ' + DONE.length + ' 套');
        assert.isTrue(findSkillPlay('not_a_skill') === null, '未登錄的技能走舊機制');
        assert.isTrue(findSkillPlay('') === null && findSkillPlay(undefined) === null, '空值安全');
    });

    suite.test('每套玩法技能都存在於技能目錄，且 expGame 是舊機制之一', () => {
        const ids = catalog.skills.map((s) => s.id);
        for (const e of listSkillPlays()) {
            assert.isTrue(ids.includes(e.def.skillId), `${e.def.skillId} 在目錄`);
            assert.isTrue(PRACTICE_GAME_IDS.includes(e.def.expGame), `${e.def.skillId} expGame 合法`);
        }
    });

    suite.test('圖案元件表：背景、操作物、目標物、回饋特效四種角色齊全；位置在 0～1；不是純色塊', () => {
        for (const e of listSkillPlays()) {
            const slots = new Set(e.def.art.map((a) => a.slot));
            for (const s of ['background', 'tool', 'target', 'feedback'] as const) assert.isTrue(slots.has(s), `${e.def.skillId} 有 ${s}`);
            const ids = new Set<string>();
            for (const a of e.def.art) {
                assert.isFalse(ids.has(a.id), `${e.def.skillId} 圖案 id 不重複 ${a.id}`);
                ids.add(a.id);
                assert.isTrue(a.fx >= 0 && a.fy >= 0 && a.fx + a.fw <= 1.0001 && a.fy + a.fh <= 1.0001, `${e.def.skillId}.${a.id} 位置在畫面內`);
                assert.isTrue(a.shape !== 'button' || a.slot === 'tool', '通用按鈕形狀不當作圖案元件');
            }
            const bg = e.def.art.find((a) => a.slot === 'background')!;
            // 插圖與玩法物件是同一樣東西的四項不放背景（避免疊成兩個）；其餘用現有彈出插圖
            const noBg = ['horse_care', 'pickling', 'foraging', 'rope'].includes(e.def.skillId);
            assert.equals(noBg ? '' : `life/skill-art/popups/${e.def.skillId}`, bg.sprite ?? '', `${e.def.skillId} 背景插圖設定`);
            assert.isTrue(e.def.controls.length > 0, '有操作鈕');
        }
    });

    suite.test('操作鈕用技能相關圖形，不是全部同一種通用鈕（煮食為食材、棋藝為棋格）', () => {
        const shapes = (id: string): string[] => findSkillPlay(id)!.def.controls.map((c) => c.shape);
        assert.isTrue(shapes('cooking_brew').includes('ingredient') && shapes('cooking_brew').includes('fan'), '烹飪：食材與蒲扇');
        assert.isTrue(shapes('chess_art').every((s) => s === 'chess_cell'), '棋藝：棋格');
        const named = findSkillPlay('smithing')!.def.art.map((a) => a.shape);
        assert.isTrue(named.includes('anvil') && named.includes('hammer') && named.includes('spark'), '打鐵：鐵砧、鐵錘、火花');
        const fish = findSkillPlay('fishing')!.def.art.map((a) => a.shape);
        assert.isTrue(fish.includes('bobber') && fish.includes('fish_shadow') && fish.includes('ripple'), '釣魚：浮標、魚影、水波');
        const tea = findSkillPlay('music_tea')!.def.art.map((a) => a.shape);
        assert.isTrue(tea.includes('teapot') && tea.includes('tea_leaf') && tea.includes('thermo'), '泡茶：茶壺、茶葉、水溫刻度');
    });

    suite.test('6 套玩法的核心操作與專屬變化文字各不相同', () => {
        const ops = new Set(listSkillPlays().map((e) => e.def.coreOp));
        const twists = new Set(listSkillPlays().map((e) => e.def.twist));
        assert.equals(listSkillPlays().length, ops.size, '核心操作不重複');
        assert.equals(listSkillPlays().length, twists.size, '專屬變化不重複');
    });

    suite.test('泡茶：腳本玩家在好水溫帶按沖水三杯成功；亂按燙壞兩杯失敗；閒置逾時失敗', () => {
        const ok = run(mk('music_tea', 'tea-a'), (i) => {
            const th = part(i, 'thermo').value!; const b = i.view().parts.find((p) => p.id === 'band')!;
            if (th > b.value! + 0.02 && th < b.value2! - 0.02) i.press('pour', true);
        });
        assert.equals('success', ok.outcome, '三杯好茶成功');
        const bad = mk('music_tea', 'tea-b');
        bad.tick(0.01);
        // 水溫剛離開 0，必然不在任何茶葉的帶內
        bad.press('pour', true); bad.press('pour', true);
        assert.equals('burn', bad.result()!.endedBy, '兩杯燙壞');
        assert.equals('fail', bad.result()!.outcome, '失敗');
        assert.equals('timeout', run(mk('music_tea', 'tea-c'), () => undefined).endedBy, '閒置逾時');
        for (const l of TEA_LEAVES) assert.isTrue(l.lo < l.hi && l.hi <= 1, '茶葉帶合法');
    });

    suite.test('打鐵：趁熱敲且冷了回爐成功；冷鐵硬敲兩次裂；一直回爐燒壞', () => {
        const ok = run(mk('smithing', 'sm-a'), (i) => {
            const h = part(i, 'gauge').value!;
            i.press('reheat', h < 0.52);
            if (h >= 0.55 && h <= 0.7) i.press('hit', true);
        });
        assert.equals('success', ok.outcome, '零裂痕成功');
        const crack = mk('smithing', 'sm-b');
        for (let i = 0; i < 100 && !crack.finished(); i++) { crack.tick(0.2); if (part(crack, 'gauge').value! < SMITH_GOOD_LO) { crack.press('hit', true); } }
        assert.equals('crack', crack.result()!.endedBy, '兩裂失敗');
        const burn = mk('smithing', 'sm-c');
        burn.press('reheat', true);
        for (let i = 0; i < 200 && !burn.finished(); i++) burn.tick(0.05);
        assert.equals('burn', burn.result()!.endedBy, '燒壞');
        assert.isTrue(SMITH_GOOD_HI > SMITH_GOOD_LO, '紅熱帶合法');
    });

    suite.test('釣魚：浮標追魚影能釣到；從不收線魚跑掉', () => {
        let wins = 0;
        for (const seed of ['f1', 'f2', 'f3', 'f4', 'f5', 'f6']) {
            const r = run(mk('fishing', seed), (i) => i.press('reel', part(i, 'bobber').dy! < part(i, 'fish').dy!));
            if (r.outcome === 'success') wins += 1;
        }
        assert.isTrue(wins >= 3, `追魚影至少半數成功（實際 ${wins}/6）`);
        const idle = run(mk('fishing', 'f1'), () => undefined);
        assert.equals('fail', idle.outcome, '不收線失敗');
    });

    suite.test('射箭：環數換算；看風抓準放箭總分過門檻；閒置逾時失敗；風每箭不同', () => {
        assert.equals(10, archeryRingScore(0.05), '紅心 10');
        assert.equals(0, archeryRingScore(0.9), '脫靶 0');
        const winds = new Set<string>();
        const r = run(mk('archery', 'ar-a'), (i) => {
            const s = part(i, 'sight'); const w = (part(i, 'flag').value! * 2 - 1) * 0.3;
            winds.add(String(w.toFixed(3)));
            if (Math.hypot(s.dx! / 0.22 + w, s.dy! / 0.35) < 0.12) i.press('shoot', true);
        }, 0.005);
        assert.equals('success', r.outcome, '總分過門檻');
        assert.isTrue(winds.size >= ARCHERY_ARROWS, '每箭風不同');
        assert.equals('fail', run(mk('archery', 'ar-b'), () => undefined).outcome, '閒置失敗');
    });

    suite.test('棋藝：連四判定、對手會搶贏與擋棋；腳本對局一定結束；閒置逾時失敗', () => {
        const n = CHESS_SIZE * CHESS_SIZE;
        const b = new Array<0 | 1 | 2>(n).fill(0);
        for (let k = 0; k < CHESS_WIN; k++) b[k] = 1;
        assert.equals(1, chessWinner(b), '橫向連四');
        const win = new Array<0 | 1 | 2>(n).fill(0);
        win[0] = 2; win[1] = 2; win[2] = 2;
        assert.equals(3, chessAiMove(win, () => 0), '對手能贏就贏');
        const block = new Array<0 | 1 | 2>(n).fill(0);
        block[5] = 1; block[6] = 1; block[7] = 1;
        assert.isTrue([4, 8].includes(chessAiMove(block, () => 0)), '對手擋住玩家的三連');
        let wins = 0;
        for (let s = 0; s < 12; s++) {
            const inst = mk('chess_art', `ch${s}`);
            const r = run(inst, (i) => {
                if (i.finished()) return;
                const board = i.view().parts.filter((p) => /^c\d+$/.test(p.id)).map((p) => (p.visible === false ? 0 : p.tint === 'black' ? 2 : 1)) as (0 | 1 | 2)[];
                // 玩家用同一套選點（黑＝2 視角）；對手落子中時按了也無效
                i.press(`c${chessAiMove(board, makeRng(`bot${s}`))}`, true);
            }, 0.1);
            assert.isTrue(['success', 'draw', 'fail'].includes(r.outcome), '對局結束');
            if (r.outcome === 'success') wins += 1;
        }
        assert.isTrue(wins >= 1, `腳本玩家 12 局至少贏 1 局（實際 ${wins}）`);
        assert.equals('fail', run(mk('chess_art', 'ch-idle'), () => undefined, 0.5).outcome, '閒置失敗');
    });

    suite.test('烹飪：照菜單下鍋並搧風成功；下錯兩次失敗；不搧風燒焦', () => {
        const nextIng = (i: SkillPlayInstance): number => {
            const w = i.view().parts.filter((p) => p.id.startsWith('want') && p.visible !== false);
            return ['item0', 'item1', 'item2', 'item3'].indexOf(w[0].tint!);
        };
        const ok = run(mk('cooking_brew', 'ck-a'), (i) => {
            if (part(i, 'flame').value! > 0.5) i.press('fan', true);
            else i.press(`ing${nextIng(i)}`, true);
        }, 0.05);
        assert.equals('success', ok.outcome, '零失誤成功');
        const wrong = mk('cooking_brew', 'ck-b');
        let ing = 0;
        for (let k = 0; k < 40 && !wrong.finished(); k++) {
            const right = nextIng(wrong);
            wrong.press(`ing${(right + 1) % 4}`, true); ing += 1;
            if (part(wrong, 'flame').value! > 0.5) wrong.press('fan', true);
            wrong.tick(0.05);
            if (ing > 3) break;
        }
        assert.isTrue(wrong.view().statusArgs[2] !== '0', '下錯有記失誤');
        assert.equals('burn', run(mk('cooking_brew', 'ck-c'), () => undefined).endedBy, '不顧火燒焦');
        assert.isTrue(COOK_STEPS === 3, '三道食材');
    });

    suite.test('同種子同操作結果可重現；不同種子的隨機變化會不同', () => {
        for (const id of DONE) {
            const a = mk(id, 'same'); const b = mk(id, 'same');
            for (let k = 0; k < 30; k++) { a.tick(0.1); b.tick(0.1); }
            assert.equals(JSON.stringify(a.view()), JSON.stringify(b.view()), `${id} 可重現`);
        }
        const twists = new Set<string>();
        for (let s = 0; s < 40; s++) twists.add(mk('smithing', `tw${s}`).view().twistKey);
        assert.isTrue(twists.size >= 2, '打鐵鐵料隨機');
    });

    suite.test('所有玩法的結果型別合法、bonusRatio 在 0～1', () => {
        for (const id of DONE) {
            const r = run(mk(id, 'idle'), () => undefined, 0.5, 60);
            assert.isTrue(['success', 'draw', 'fail'].includes(r.outcome), `${id} outcome`);
            assert.isTrue(r.bonusRatio >= 0 && r.bonusRatio <= 1, `${id} bonus`);
        }
    });

    suite.test('企劃表：52 項技能都有一行；分 6 組；已實作標記與登錄表一致；已登 doc-id', () => {
        const md = fs.readFileSync(path.join(DOC_DIR, '生活技能專屬玩法企劃表.md'), 'utf8');
        assert.isTrue(md.startsWith('<!-- doc_id: doc_spec_'), '有 doc_id');
        assert.equals(52, catalog.skills.length, '目錄 52 項');
        for (const s of catalog.skills) {
            const row = md.split('\n').find((l) => l.startsWith(`| ${s.id}（`));
            assert.isTrue(!!row, `${s.id} 有企劃行`);
            const done = DONE.includes(s.id);
            assert.equals(done, row!.trimEnd().endsWith('| 已實作 |'), `${s.id} 狀態與登錄表一致`);
            assert.isTrue(row!.includes('背景：') && row!.includes('操作：') && row!.includes('目標：') && row!.includes('特效：'), `${s.id} 有需要的圖案`);
        }
        assert.equals(6, (md.match(/^### 第 \d 組/gm) ?? []).length, '六組');
    });

    suite.test('缺圖清單：程式標記的 missingArt 技能都列在清單，且有 doc-id', () => {
        const md = fs.readFileSync(path.join(DOC_DIR, '生活技能專屬玩法缺圖清單.md'), 'utf8');
        assert.isTrue(md.startsWith('<!-- doc_id: doc_spec_'), '有 doc_id');
        const missing = collectMissingArt();
        assert.isTrue(missing.length >= 6, '缺圖標記齊全');
        for (const m of missing) assert.isTrue(md.includes(m.skillId), `${m.skillId} 在缺圖清單`);
    });

    suite.test('i18n：玩法用到的鍵在四語系分檔 LIFEPLAY 齊全，且不含 AI／系統字樣', () => {
        const dir = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts');
        const keys = new Set<string>();
        for (const e of listSkillPlays()) {
            keys.add(e.def.nameKey); keys.add(e.def.hintKey);
            e.def.controls.forEach((c) => { if (c.labelKey) keys.add(c.labelKey); });
            const v = e.create(makeRng('k')).view();
            keys.add(v.statusKey); if (v.twistKey) keys.add(v.twistKey);
        }
        // 已送翻譯申請檔、等翻譯管理員併入分檔的鍵視為齊全（i18n-requests/*.json）
        const pending = new Set<string>();
        const reqDir = path.join(__dirname, '..', 'i18n-requests');
        for (const f of fs.readdirSync(reqDir)) {
            if (!f.endsWith('.json') || f.startsWith('_') || f.includes('schema')) continue;
            const r = JSON.parse(fs.readFileSync(path.join(reqDir, f), 'utf8')) as { requests?: { key: string }[] };
            (r.requests ?? []).forEach((q) => pending.add(q.key));
        }
        for (const loc of ['zh-TW', 'zh-CN', 'ja', 'en']) {
            const j = JSON.parse(fs.readFileSync(path.join(dir, `LIFEPLAY.${loc}.json`), 'utf8')) as Record<string, string>;
            for (const k of keys) assert.isTrue(pending.has(k) || (typeof j[k] === 'string' && j[k].length > 0), `${loc} 缺 ${k}`);
            for (const v of Object.values(j)) assert.isFalse(/\bAI\b|系統/.test(v), `${loc} 含禁用字樣：${v}`);
        }
    });

    suite.test('中文備援：語系檔缺鍵顯示中文並帶參數；有值時語系檔優先；未知鍵原樣回傳', () => {
        const miss = withPlayFallback((k) => k);
        assert.isTrue(miss('life.play.carving2.name') === '刀走輪廓');
        assert.isTrue(miss('life.play.carving2.status', '80').includes('80'));
        assert.isTrue(withPlayFallback((k) => (k === 'life.play.carving2.name' ? 'Carve' : k))('life.play.carving2.name') === 'Carve');
        assert.isTrue(miss('x.y.z') === 'x.y.z');
    });

    suite.test('拖曳輸入：像素換 0..1、拖出界夾邊但位移保留、只追第一根手指、放開後可再拖', () => {
        const d = new DragTracker(200, 100);
        const a = d.feed('start', 1, 50, 50)!;
        assert.isTrue(a.x === 0.25); assert.isTrue(a.y === 0.5); assert.isTrue(a.dx === 0);
        assert.isTrue(d.feed('start', 2, 0, 0) === null, '第二根手指忽略');
        assert.isTrue(d.feed('move', 2, 0, 0) === null);
        const m = d.feed('move', 1, 300, -20)!;
        assert.isTrue(m.x === 1); assert.isTrue(m.y === 0); assert.isTrue(m.dx === 1.25); assert.isTrue(m.startX === 0.25);
        assert.isTrue(d.feed('end', 1, 300, -20)!.phase === 'end');
        assert.isTrue(d.feed('move', 1, 10, 10) === null, '放開後的移動忽略');
        assert.isTrue(d.feed('start', 3, 10, 10) !== null);
        assert.isTrue(d.feed('cancel', 3, 10, 10)!.phase === 'cancel');
    });

    return suite;
}
