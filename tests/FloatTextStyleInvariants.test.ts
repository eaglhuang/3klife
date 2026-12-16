/**
 * FloatTextStyleInvariants.test.ts — 戰場跳字樣式表的跨類型不變式（PROG-2-11798）
 *
 * 只檢查「類型與類型之間」的關係，單一類型的細節已在 BattleHitFeedback.test.ts 守住：
 * 1. 暴擊的字級與彈出峰值在所有傷害類型中最大；存在時間不短於其他傷害類型。
 * 2. 傷害類字級落在可讀範圍（不小於 FLOAT_MIN_FONT_SIZE、不超過 80）。
 * 3. 治療（綠）與各傷害類型的填色明顯不同，不會被誤看成受傷。
 * 4. 狀態極性分色：增益、減益、控制三色兩兩不同，字級一致。
 * 5. 描邊比字色暗，所有不透明字都能在戰場背景上讀清楚（hint 為半透明提示，排除）。
 * 6. 閃避不彈出（起始＝峰值），維持灰字小字的低調外觀。
 *
 * Unity 對照：EditMode 測試 DamagePopup 樣式表的一致性（同一張表內的相對關係）。
 */
import { TestSuite, assert } from './TestRunner';
import { FLOAT_MIN_FONT_SIZE, FLOAT_TEXT_STYLES, type FloatRgba, type FloatTextType } from '../assets/scripts/core/systems/FloatTextStyle';

const DAMAGE_TYPES: FloatTextType[] = ['dmg_player', 'dmg_enemy', 'dmg_crit', 'dmg_heavy', 'dmg_burn', 'dmg_dot_poison'];
const FONT_SIZE_CEILING = 80;

/** 相對亮度（0～255 三通道的簡化加權，只用來比較大小） */
function luma(c: FloatRgba): number {
    return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}

/** 兩色的 RGB 曼哈頓距離 */
function colorDistance(a: FloatRgba, b: FloatRgba): number {
    return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
}

export function createFloatTextStyleInvariantsSuite(): TestSuite {
    const suite = new TestSuite('FloatTextStyleInvariants (跳字樣式跨類型不變式 PROG-2-11798)');

    suite.test('暴擊字級與彈出峰值在所有傷害類型中最大，存在時間不短於其他傷害類型', () => {
        const crit = FLOAT_TEXT_STYLES.dmg_crit;
        for (const t of DAMAGE_TYPES) {
            if (t === 'dmg_crit') continue;
            const s = FLOAT_TEXT_STYLES[t];
            assert.isTrue(crit.fontSize > s.fontSize, `暴擊字級應大於 ${t}`);
            assert.isTrue(crit.peakScale > s.peakScale, `暴擊彈出應大於 ${t}`);
            assert.isTrue(crit.durationMs >= s.durationMs, `暴擊存在時間不應短於 ${t}`);
        }
    });

    suite.test('傷害類字級落在可讀範圍：不小於縮字下限、不超過上限', () => {
        for (const t of DAMAGE_TYPES) {
            const size = FLOAT_TEXT_STYLES[t].fontSize;
            assert.isTrue(size >= FLOAT_MIN_FONT_SIZE, `${t} 字級過小`);
            assert.isTrue(size <= FONT_SIZE_CEILING, `${t} 字級過大`);
        }
    });

    suite.test('治療綠字與各傷害類型填色明顯不同，不會被誤看成受傷', () => {
        const heal = FLOAT_TEXT_STYLES.heal.color;
        for (const t of DAMAGE_TYPES) {
            assert.isTrue(colorDistance(heal, FLOAT_TEXT_STYLES[t].color) > 60, `治療綠與 ${t} 太接近`);
        }
    });

    suite.test('狀態極性分色：增益、減益、控制兩兩不同色，字級與彈出一致', () => {
        const buff = FLOAT_TEXT_STYLES.status_buff;
        const debuff = FLOAT_TEXT_STYLES.status_debuff;
        const control = FLOAT_TEXT_STYLES.status_control;
        assert.isTrue(colorDistance(buff.color, debuff.color) > 80, '增益與減益要分得出來');
        assert.isTrue(colorDistance(debuff.color, control.color) > 80, '減益與控制要分得出來');
        assert.isTrue(colorDistance(buff.color, control.color) > 80, '增益與控制要分得出來');
        const base = FLOAT_TEXT_STYLES.status;
        for (const s of [buff, debuff, control]) {
            assert.equals(base.fontSize, s.fontSize);
            assert.equals(base.peakScale, s.peakScale);
        }
    });

    suite.test('描邊比字色暗：所有不透明字都能在戰場背景上讀清楚（hint 半透明提示除外）', () => {
        (Object.keys(FLOAT_TEXT_STYLES) as FloatTextType[]).forEach(type => {
            if (type === 'hint') return;
            const s = FLOAT_TEXT_STYLES[type];
            assert.isTrue(luma(s.outlineColor) < luma(s.color), `${type} 描邊應比字色暗`);
        });
    });

    suite.test('閃避不彈出（起始＝峰值）、不加粗，維持低調灰字', () => {
        const miss = FLOAT_TEXT_STYLES.dmg_miss;
        assert.equals(miss.startScale, miss.peakScale);
        assert.isTrue(!miss.isBold, '閃避字不加粗');
        assert.isTrue(miss.fontSize < FLOAT_TEXT_STYLES.dmg_player.fontSize, '閃避字級應小於一般傷害');
    });

    return suite;
}
