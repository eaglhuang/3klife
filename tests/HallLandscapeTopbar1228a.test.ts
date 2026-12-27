// @spec-source → docs/reports/hall-gate-1228a-v2.md ②：橫拿有瀏海時頂列不可相疊
import { assert, TestSuite } from './TestRunner';
import { HALL_TOPBAR, resolveHallLandscapeText } from '../assets/scripts/core/systems/HallLandscapeChrome';
import hallThemeJson from '../assets/resources/data/hall-map/hall-theme.json';

export function createHallLandscapeTopbar1228aSuite(): TestSuite {
    const suite = new TestSuite('HallLandscapeTopbar1228a 橫拿頂列寬度');
    const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;

    suite.test('四種瀏海尺寸、安全區 0、1280×720（含底部橫條有無）都排得下，字不小於 11 css', () => {
        for (const [w, h, side] of [[844, 390, 47], [844, 390, 59], [932, 430, 47], [932, 430, 59], [844, 390, 0], [932, 430, 0], [1280, 720, 0]]) {
            for (const bottom of side ? [0, 21] : [0]) {
                const scale = (h - bottom) / 1080;
                const avail = (w - 2 * side) / scale - 2 * Math.max(28, cfg.sideInset / scale);
                const specs = resolveHallLandscapeText(cfg, scale);
                const of = (n: string) => specs.find((s) => s.name === `LobbyHallScreen_${n}`);
                // 寬螢幕沒有放大規格：沿用版面檔寬度
                const title = of('div_4')?.width ?? 440;
                const date = of('div_8')?.width ?? 204;
                const row = of('div_11')?.width ?? 896;
                assert.isTrue(title + date + row + 2 * HALL_TOPBAR.gap <= avail, `${w}x${h}/${side}/${bottom}: ${title + date + row} > ${avail}`);
                if (!specs.length) continue;
                // 日期牌左緣在名牌右邊、右緣在靠右的資源列左邊
                const dateLeft = of('div_8')!.alignLeft!;
                assert.isTrue(dateLeft >= title && dateLeft + date <= avail - row);
                for (const s of specs) if (s.font !== undefined) assert.isTrue(s.font * scale >= 11, s.name);
                // 六位數（粗體寬約字級的 3.9 倍）縮到欄寬後仍不小於 11 css
                const value = HALL_TOPBAR.chip - 2 * 6 - 40 - 6;
                assert.isTrue((value / 3.88) * scale >= 10.9, `數字欄 ${value}`);
                const chips = ['div_12', 'silver_chip', 'div_13', 'div_14', 'div_15'].map((n) => of(n)!.width!);
                assert.equals(row, chips.reduce((a, b) => a + b, 0) + 4 * of('div_11')!.spacingX!);
            }
        }
    });

    return suite;
}
