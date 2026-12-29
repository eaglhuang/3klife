/**
 * GachaInfoLandscapeFont.test.ts — 轉蛋「詳情」彈窗橫屏內文至少 11 CSS px；直屏與 1280×720 以上不變（不碰價格、機率數字）
 *
 * 起因：844×390 手機橫屏，設計單位 1920×1080 縮到 0.361 倍，內文字級 18 只剩約 6.5 CSS px，讀不到。
 * 修法：橫屏依實際每設計單位幾 CSS px 算字級，不足 11 px 才放大；字變大後清單本來就可捲動。
 *
 * 只測純函式（core/gacha/GachaListModalSize.ts），不靜態 import GachaDevOverlay（會拉進 UIScreenPreviewHost）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { gachaListModalSize, gachaLandscapeFont, GACHA_LIST_MIN_CSS_PX } from '../assets/scripts/core/gacha/GachaListModalSize';

const OVERLAY = path.join(__dirname, '..', 'assets/scripts/ui/dev/GachaDevOverlay.ts');
const LANDSCAPE_DESIGN_H = 1080;

export function createGachaInfoLandscapeFontSuite(): TestSuite {
    const suite = new TestSuite('GachaInfoLandscapeFont');

    suite.test('最小 CSS 字級常數為 11', () => {
        assert.isTrue(GACHA_LIST_MIN_CSS_PX === 11, `got ${GACHA_LIST_MIN_CSS_PX}`);
    });

    suite.test('844×390 橫屏：內文換算成 CSS px 至少 11', () => {
        const cpu = 390 / LANDSCAPE_DESIGN_H;
        const font = gachaLandscapeFont(cpu);
        assert.isTrue(font * cpu >= 11, `font ${font} * ${cpu.toFixed(3)} = ${(font * cpu).toFixed(2)} css px`);
        assert.isTrue(gachaListModalSize(false, LANDSCAPE_DESIGN_H, cpu).font === font, 'size.font 要用同一個字級');
    });

    suite.test('橫屏窄高（例 1280×600）也放大到 11 css px', () => {
        const cpu = 600 / LANDSCAPE_DESIGN_H;
        assert.isTrue(gachaLandscapeFont(cpu) * cpu >= 11, 'css px 不足 11');
    });

    suite.test('1280×720 與 1920×1080 橫屏字級不變（18）', () => {
        assert.isTrue(gachaLandscapeFont(720 / LANDSCAPE_DESIGN_H) === 18, `720 got ${gachaLandscapeFont(720 / LANDSCAPE_DESIGN_H)}`);
        assert.isTrue(gachaLandscapeFont(1) === 18, '1080 got not 18');
        assert.isTrue(gachaListModalSize(false, LANDSCAPE_DESIGN_H, 720 / LANDSCAPE_DESIGN_H).font === 18, 'size.font 不該變');
    });

    suite.test('沒給縮放（0、負、NaN）退回原字級 18', () => {
        assert.isTrue(gachaLandscapeFont(0) === 18, 'zero');
        assert.isTrue(gachaLandscapeFont(-1) === 18, 'negative');
        assert.isTrue(gachaLandscapeFont(Number.NaN) === 18, 'NaN');
        assert.isTrue(gachaListModalSize(false, LANDSCAPE_DESIGN_H).font === 18, 'default arg');
    });

    suite.test('直屏尺寸與字級完全不變', () => {
        const a = gachaListModalSize(true, 1920);
        assert.isTrue(a.font === 34 && a.rowW === 976 && a.titleFont === 44 && a.panelH === 1560, JSON.stringify(a));
        assert.isTrue(JSON.stringify(gachaListModalSize(true, 1920, 0.2)) === JSON.stringify(a), '直屏不吃縮放');
    });

    suite.test('橫屏其餘尺寸（面板、標題）不變', () => {
        const s = gachaListModalSize(false, LANDSCAPE_DESIGN_H, 390 / LANDSCAPE_DESIGN_H);
        assert.isTrue(s.panelW === 1180 && s.panelH === 760 && s.rowW === 1050 && s.titleFont === 24, JSON.stringify(s));
    });

    suite.test('覆寫檔有接線：彈窗以 cssPerUnit 算橫屏字級，橫屏列高依字級重算', () => {
        const src = fs.readFileSync(OVERLAY, 'utf8');
        assert.isTrue(/view\.getScaleX\(\)/.test(src), '要用 view.getScaleX() 取縮放');
        assert.isTrue(/devicePixelRatio/.test(src), '要除回 devicePixelRatio');
        assert.isTrue(/gachaListModalSize\(peekOrientation\(\) === 'portrait', canvasHeight, [^)]*\)/.test(src), 'listModalSize 要把縮放傳進去');
        assert.isTrue(/portrait \|\| size\.font > 18 \? gachaListRowHeight|size\.font > 18/.test(src), '橫屏放大後列高要用 gachaListRowHeight');
    });

    return suite;
}
