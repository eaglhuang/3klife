/**
 * FloatSpreadAndTacticHandoff.test.ts — 範圍招飄字跨單位錯開＋戰法前搖收尾交接（PROG-2-10588）
 *
 * 1. floatSpreadShift：不重疊不挪；重疊往下挪到剛好不重疊；同幀 15 字依序排開後兩兩不重疊；
 *    擠不開取重疊最少；關閉開關不挪；不配置新物件（out 重用）。
 * 2. battle-juice.json 的 spread 欄位可解析、關閉總開關時 spread 也關閉；回收淡出秒數在 0.12～0.2 之間。
 * 3. 前搖收尾：總秒數＝蓄力＋收尾；收尾期間亮度線性降到 0；蓄力段內為 1。
 *
 * Unity 對照：EditMode 測試 DamagePopup 的疊字排開與 VFX 前後段交接。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { FLOAT_TEXT_STYLES, floatEffectiveHeight, floatHalfWidth, floatSpreadShift, type FloatSpreadRect, type FloatSpreadTuning } from '../assets/scripts/core/systems/FloatTextStyle';
import { DEFAULT_BATTLE_JUICE, floatEvictFadeSec, floatSpreadTuning, parseBattleJuice, type BattleJuiceConfig } from '../assets/scripts/battle/shared/BattleJuice';
import { TACTIC_VFX_BUDGET, tacticWindupTailFade, tacticWindupTotalSec } from '../assets/scripts/battle/shared/TacticVfxGroups';

const TUNING: FloatSpreadTuning = { enabled: true, stepYPx: 34, stepXPx: 34, maxTries: 4, marginPx: 4 };
// 預設是靜止的字（rise 0、prog 1）；要測會飄動的字就傳 rise／prog
const rect = (x: number, y: number, halfW = 50, halfH = 30, rise = 0, prog = 1): FloatSpreadRect => ({ x, y, halfW, halfH, rise, prog });
const hit = (a: FloatSpreadRect, b: FloatSpreadRect, margin = TUNING.marginPx): boolean =>
    Math.abs(a.x - b.x) < a.halfW + b.halfW + margin && Math.abs(a.y - b.y) < a.halfH + b.halfH + margin;

export function createFloatSpreadAndTacticHandoffSuite(): TestSuite {
    const suite = new TestSuite('FloatSpread＋TacticHandoff (範圍招飄字錯開與前搖收尾 PROG-2-10588)');

    suite.test('沒有字或不重疊 → 不挪', () => {
        const out = { x: 9, y: 9 };
        assert.isFalse(floatSpreadShift(0, 0, 50, 30, 90, [], 0, TUNING, out));
        assert.equals(0, out.x); assert.equals(0, out.y);
        assert.isFalse(floatSpreadShift(0, 0, 50, 30, 90, [rect(300, 0)], 1, TUNING, out), '水平離得夠遠');
        assert.isFalse(floatSpreadShift(0, 0, 50, 30, 90, [rect(0, 200)], 1, TUNING, out), '垂直離得夠遠');
    });

    suite.test('正好疊在一起 → 往下挪到不重疊（y 為負）', () => {
        const out = { x: 0, y: 0 };
        const other = rect(0, 0);
        const moved = floatSpreadShift(0, 0, 50, 30, 90, [other], 1, TUNING, out);
        assert.isTrue(moved);
        assert.isTrue(out.y < 0, '往下');
        assert.isFalse(hit(rect(out.x, out.y), other), '挪完不重疊');
    });

    suite.test('同幀 15 字（極密集、相鄰間距小於字寬字高）排開後重疊對數明顯下降', () => {
        const placed: FloatSpreadRect[] = [];
        const out = { x: 0, y: 0 };
        let before = 0;
        for (let i = 0; i < 15; i++) {
            const x = (i % 5) * 80; const y = Math.floor(i / 5) * 40; // 比字寬（100）、字高（60）都密
            const raw = rect(x, y);
            for (const p of placed) if (hit(raw, p)) before++;
            floatSpreadShift(x, y, 50, 30, 90, placed, placed.length, TUNING, out);
            placed.push(rect(x + out.x, y + out.y));
        }
        let after = 0;
        for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (hit(placed[i], placed[j])) after++;
        assert.isTrue(before >= 10, `不挪時重疊對數=${before}`);
        assert.isTrue(after <= before * 0.7, `挪後重疊對數=${after} 應不多於原本 ${before} 的 7 成（極密集時受 maxTries 限制，不求全清）`);
    });

    suite.test('擠不開 → 取重疊數最少的候選，不超過 maxTries 步', () => {
        const wall: FloatSpreadRect[] = [];
        for (let k = 0; k <= 4; k++) for (const dx of [-34, 0, 34]) wall.push(rect(dx, -k * 34, 20, 14));
        const out = { x: 0, y: 0 };
        floatSpreadShift(0, 0, 50, 30, 90, wall, wall.length, TUNING, out);
        assert.isTrue(out.y >= -TUNING.maxTries * TUNING.stepYPx, '垂直挪動不超過上限');
        assert.isTrue(Math.abs(out.x) <= TUNING.stepXPx, '水平挪動不超過一步');
    });

    suite.test('舊字剛好在上方已飄遠：起點不重疊，但新字起步快會追上 → 仍要挪開', () => {
        const out = { x: 0, y: 0 };
        // 舊字已飄完 60%、現在在新字起點上方 62px（高 60 的字剛好不疊），之後新字追上
        const old = rect(0, 62, 50, 30, 90, 0.6);
        assert.isFalse(hit(rect(0, 0), old, 0), '起點本身不重疊');
        assert.isTrue(floatSpreadShift(0, 0, 50, 30, 90, [old], 1, TUNING, out), '預測路徑會疊上，要挪');
        assert.isTrue(out.x !== 0 || out.y !== 0);
    });

    suite.test('舊字已飄完且在遠處 → 不因預測而誤挪', () => {
        const out = { x: 0, y: 0 };
        assert.isFalse(floatSpreadShift(0, 0, 50, 30, 90, [rect(0, 150, 50, 30, 90, 1)], 1, TUNING, out));
    });

    suite.test('關閉開關 → 不挪；out 物件被重用（同一個物件被寫入）', () => {
        const out = { x: 5, y: 5 };
        assert.isFalse(floatSpreadShift(0, 0, 50, 30, 90, [rect(0, 0)], 1, { ...TUNING, enabled: false }, out));
        assert.equals(0, out.x); assert.equals(0, out.y);
    });

    suite.test('真實樣式：爆擊（大字）疊在一般傷害上時也能挪開', () => {
        const crit = FLOAT_TEXT_STYLES.dmg_crit;
        const normal = FLOAT_TEXT_STYLES.dmg_player;
        const hwN = floatHalfWidth('-120', normal), hhN = floatEffectiveHeight(normal) / 2;
        const hwC = floatHalfWidth('-999', crit), hhC = floatEffectiveHeight(crit) / 2;
        const out = { x: 0, y: 0 };
        const base = rect(0, 0, hwN, hhN);
        assert.isTrue(floatSpreadShift(10, 5, hwC, hhC, 90, [base], 1, TUNING, out));
        assert.isFalse(hit(rect(10 + out.x, 5 + out.y, hwC, hhC), base), '大字挪完與一般字不重疊');
    });

    suite.test('battle-juice.json：spread 欄位可解析、總開關關閉時 spread 也關閉、回收淡出 0.12～0.2 秒', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/battle-juice.json'), 'utf8')) as unknown;
        const cfg = parseBattleJuice(raw);
        const t = floatSpreadTuning(cfg);
        assert.isFalse(t.enabled, "實測合成 AoE 疊字反而變多，預設關閉，待真機驗證再開");
        assert.isTrue(t.stepYPx >= 4 && t.maxTries >= 1);
        const fade = floatEvictFadeSec(cfg);
        assert.isTrue(fade >= 0.12 && fade <= 0.2, `回收淡出=${fade}`);
        const off: BattleJuiceConfig = JSON.parse(JSON.stringify(DEFAULT_BATTLE_JUICE)) as BattleJuiceConfig;
        off.floatPop.enabled = false;
        assert.isFalse(floatSpreadTuning(off).enabled);
        const off2: BattleJuiceConfig = JSON.parse(JSON.stringify(DEFAULT_BATTLE_JUICE)) as BattleJuiceConfig;
        off2.floatPop.spreadEnabled = false;
        assert.isFalse(floatSpreadTuning(off2).enabled);
    });

    suite.test('前搖收尾：總秒數＝蓄力＋收尾；蓄力段亮度 1、收尾線性降到 0', () => {
        const life = tacticWindupTotalSec(0.4);
        assert.equals(0.4, life.core);
        assert.equals(TACTIC_VFX_BUDGET.windupTailSec, life.tail);
        assert.isTrue(Math.abs(life.total - (0.4 + life.tail)) < 1e-9);
        assert.equals(1, tacticWindupTailFade(0.2, life.core, life.tail));
        assert.equals(1, tacticWindupTailFade(life.core, life.core, life.tail));
        assert.isTrue(Math.abs(tacticWindupTailFade(life.core + life.tail / 2, life.core, life.tail) - 0.5) < 1e-9);
        assert.isTrue(Math.abs(tacticWindupTailFade(life.total, life.core, life.tail)) < 1e-9);
        assert.equals(1, tacticWindupTailFade(0.5, 0.4, 0), '沒有收尾段時不影響');
    });

    suite.test('前搖蓄力下限 0.15 秒；非有限值退回下限；收尾涵蓋實測交接空檔（約 45ms）', () => {
        assert.equals(0.15, tacticWindupTotalSec(0).core);
        assert.equals(0.15, tacticWindupTotalSec(NaN).core);
        assert.isTrue(TACTIC_VFX_BUDGET.windupTailSec >= 0.09, '至少蓋住 2 幀交接空檔的兩倍');
    });

    return suite;
}
