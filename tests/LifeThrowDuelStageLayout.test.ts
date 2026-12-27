/** LifeThrowDuelStageLayout：丟擲單挑舞台在直式／橫式與設計解析度對應值下不出界、不蓋固定鈕、頭／血條／跳字不互疊 */
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_DUEL_CONFIG } from '../assets/scripts/core/life/duel/DuelSim';
import { layoutBottomRow, layoutFindButton, rectsOverlap, unitOf, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { throwDuelStageLayout, throwDuelStageRect, throwDuelStageHitsAny } from '../assets/scripts/ui/life/LifeThrowDuelStageLayout';

const RATIOS = {
    standoffH: DEFAULT_DUEL_CONFIG.playback.standoffH,
    knockbackH: DEFAULT_DUEL_CONFIG.playback.knockbackH,
    floatRiseH: DEFAULT_DUEL_CONFIG.playback.floatRiseH,
};

/** 與 LifeProtoScene.layoutPlayerButtons 同樣的固定鈕（含「來打工」最壞情況） */
function fixedButtons(w: number, h: number): Rect[] {
    const p = h > w;
    const row = layoutBottomRow(w, h, [p ? 0.36 : 0.17, p ? 0.3 : 0.105, p ? 0.36 : 0.17]);
    const find = layoutFindButton(w, h, []);
    return [row.find, ...row.others, { x: find.x, y: find.y, w: find.w, h: find.h }];
}

const VIEWS: ReadonlyArray<readonly [string, number, number]> = [
    ['直式 390×844', 390, 844],
    ['橫式 844×390', 844, 390],
    ['設計解析度直式對應 499×1080（高 1080 定高）', 499, 1080],
    ['設計解析度橫式 1920×1080', 1920, 1080],
];

export function createLifeThrowDuelStageLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowDuelStageLayout (丟擲單挑舞台版面)');

    for (const [name, w, h] of VIEWS) {
        suite.test(`${name}：舞台在畫面內、不蓋固定鈕、可演出`, () => {
            const obs = fixedButtons(w, h);
            const l = throwDuelStageLayout(w, h, obs, RATIOS);
            assert.isTrue(l.fits, '應可演出（頭高未低於下限）');
            assert.isTrue(l.headH >= 36 * unitOf(w, h));
            const r = throwDuelStageRect(l);
            assert.isTrue(r.x >= -w / 2 && r.x + r.w <= w / 2, '舞台橫向超出畫面');
            assert.isTrue(r.y >= -h / 2 && r.y + r.h <= h / 2, '舞台縱向超出畫面');
            assert.isFalse(throwDuelStageHitsAny(l, obs), '舞台蓋到固定按鈕');
            for (const o of obs) assert.isFalse(rectsOverlap(r, o), '舞台與固定鈕重疊');
        });

        suite.test(`${name}：頭（含擊退）、血條、跳字都在舞台內，左右不互疊`, () => {
            const l = throwDuelStageLayout(w, h, fixedButtons(w, h), RATIOS);
            const H = l.headH;
            const halfW = l.w / 2;
            const bottomLocal = -l.anchorY * l.h;
            const topLocal = (1 - l.anchorY) * l.h;
            // 頭（含擊退外推＋半寬）
            const headOuter = l.headX + RATIOS.knockbackH * H + H / 2;
            assert.isTrue(headOuter <= halfW + 1e-6, `擊退後的頭超出舞台：${headOuter} > ${halfW}`);
            // 血條：左右兩條各自在舞台內，且不跨過中線
            const barL = { lo: -l.headX - l.barW / 2, hi: -l.headX + l.barW / 2 };
            const barR = { lo: l.headX - l.barW / 2, hi: l.headX + l.barW / 2 };
            assert.isTrue(barL.lo >= -halfW && barR.hi <= halfW, '血條超出舞台');
            assert.isTrue(barL.hi < barR.lo, '左右血條互疊');
            assert.isTrue(l.barY + 4 <= topLocal, '血條超出舞台上緣');
            // 跳字：左右標籤不跨中線（不互疊），整個上升過程在舞台內
            assert.isTrue(l.headX - l.labelHalfW > 0, '跳字跨過中線，左右互疊');
            assert.isTrue(l.headX + l.labelHalfW <= halfW, '跳字超出舞台橫向');
            assert.isTrue(l.floatTopY + l.labelHalfH <= topLocal + 1e-6, '跳字上升超出舞台上緣');
            assert.isTrue(-H * 0.6 >= bottomLocal, '頭超出舞台下緣');
        });
    }

    suite.test('頭高不超過基準、寬度不足時自動縮小（直式 390 寬不會超出）', () => {
        const big = throwDuelStageLayout(1920, 1080, fixedButtons(1920, 1080), RATIOS);
        const narrow = throwDuelStageLayout(390, 844, fixedButtons(390, 844), RATIOS);
        assert.isTrue(big.headH <= 80 * unitOf(1920, 1080) + 1e-6);
        assert.isTrue(narrow.headH < 80, '直式窄寬應縮小頭高');
        assert.isTrue(narrow.w <= 390 - 2 * 12 + 1e-6, '直式舞台寬超過窄寬扣邊距');
    });

    suite.test('固定鈕佔滿高度時 fits＝false，由呼叫端不演出', () => {
        // 固定鈕幾乎佔滿整個畫面高度，舞台沒有可用的垂直空間
        const wall: Rect = { x: -195, y: -100, w: 390, h: 190 };
        const l = throwDuelStageLayout(390, 200, [wall], RATIOS);
        assert.isFalse(l.fits);
    });

    return suite;
}
