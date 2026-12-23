/**
 * LifeStreetTopBarFit — 大街頂列「回上一頁」鈕：左右內距 ≥ 8 CSS px、縮字不低於 12 CSS px、放不下才加寬
 * 驗收含直式 1080x2337、橫式 1688x780／1920x887，以及四語長字；接線守衛確認 LifeStreetTopBar 每次換字都重算。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { STREET_BACK_MIN_FONT_CSS, STREET_BACK_PAD_CSS, fitStreetBackButton, textEmWidth } from '../assets/scripts/ui/life/LifeStreetTopBarFit';

const ROOT = path.resolve(__dirname, '..');
const TOPBAR = 'assets/scripts/ui/life/cocos/LifeStreetTopBar.ts';

const SCREENS = [
    { w: 1080, h: 2337 },
    { w: 1688, h: 780 },
    { w: 1920, h: 887 },
];
const LABELS = ['回大街', '回大廳', 'Back to Lobby', 'Return to the Main Lobby', 'ラウンジへ戻る', '로비로 돌아가기', '返回大厅到主要街道区域的长字'];

/** 估算字寬的 em 合計（與 fit 同式）乘上字號，換算回 CSS px */
function cssOf(v: number, unit: number): number {
    return v / unit;
}

export function createLifeStreetTopBarFitSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetTopBarFit（大街頂列回上一頁鈕）');

    suite.test('能放下的字不改動：按鈕寬與字號維持原值；放不下才縮字', () => {
        let fitCases = 0;
        for (const s of SCREENS) {
            const unit = Math.min(s.w, s.h) / 390;
            const baseW = Math.max(150, s.w * 0.093);
            const bh = 120;
            const cap = Math.min(bh * 0.32, bh * 0.8 * 0.6);
            const fitsAtCap = textEmWidth('回大街') * cap + 2 * STREET_BACK_PAD_CSS * unit <= baseW;
            const r = fitStreetBackButton('回大街', baseW, bh * 0.8, bh * 0.32, unit);
            if (fitsAtCap) {
                fitCases++;
                assert.isTrue(Math.abs(r.btnW - baseW) < 1e-6 && Math.abs(r.size - cap) < 1e-6, `${s.w}x${s.h} 能放下卻被改`);
            } else {
                assert.isTrue(r.size < cap && r.size >= STREET_BACK_MIN_FONT_CSS * unit - 1e-6, `${s.w}x${s.h} 應縮字到 ≥12 CSS px`);
            }
        }
        assert.isTrue(fitCases >= 1, '至少一種畫布要走「能放下不改」分支');
    });

    suite.test('左右內距各 ≥ 8 CSS px（含長字、四語、三種畫布）', () => {
        const errs: string[] = [];
        for (const s of SCREENS) for (const text of LABELS) {
            const unit = Math.min(s.w, s.h) / 390;
            const baseW = Math.max(150, s.w * 0.093);
            const bh = s.w > s.h ? 90 : 150;
            const btnH = bh * 0.8;
            const r = fitStreetBackButton(text, baseW, btnH, bh * 0.32, unit);
            const textW = textEmWidth(text) * r.size;
            const padCss = cssOf((r.btnW - textW) / 2, unit);
            if (padCss < STREET_BACK_PAD_CSS - 1e-6) errs.push(`${s.w}x${s.h} ${text} 內距 ${padCss.toFixed(1)}`);
            if (r.size < STREET_BACK_MIN_FONT_CSS * unit - 1e-6 && r.size < bh * 0.32 - 1e-6) errs.push(`${s.w}x${s.h} ${text} 字太小`);
            if (r.size > btnH * 0.6 + 1e-6) errs.push(`${s.w}x${s.h} ${text} 字超過按鈕高`);
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });

    suite.test('縮字到底仍放不下才加寬；加寬後標題右移（btnW 不小於原寬）', () => {
        const unit = 1080 / 390;
        const baseW = 150;
        const long = 'Return to the Main Lobby of the Whole Street District';
        const r = fitStreetBackButton(long, baseW, 120, 40, unit);
        assert.isTrue(r.btnW > baseW, '長字應加寬');
        assert.isTrue(Math.abs(r.size - STREET_BACK_MIN_FONT_CSS * unit) < 1e-6, '應先縮到最小字號');
        assert.isTrue(r.btnW >= baseW, '不縮寬');
    });

    suite.test('接線守衛：LifeStreetTopBar 用 fitStreetBackButton；換字後重算版面（標題跟著右移）', () => {
        const src = fs.readFileSync(path.join(ROOT, TOPBAR), 'utf8');
        assert.isTrue(src.indexOf("import { fitStreetBackButton } from '../LifeStreetTopBarFit';") >= 0, 'import');
        assert.isTrue(src.indexOf('const back = fitStreetBackButton(this.backText') >= 0, '回上一頁鈕用 fit');
        assert.isTrue(src.indexOf('const btnW = back.btnW;') >= 0, '按鈕寬取自 fit');
        assert.isTrue(src.indexOf('const col = topBarTextColumns(w, h, bx + btnW - left);') >= 0, '標題欄位依按鈕右緣');
        assert.isTrue(src.indexOf('if (this.lastW > 0) this.layout(this.lastW, this.lastH);') >= 0, 'refresh 後重排');
    });

    return suite;
}
