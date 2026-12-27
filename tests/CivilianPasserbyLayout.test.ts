/**
 * CivilianPasserbyLayout.test.ts — 路人大頭尺寸、同畫面人數上限、落點避讓（純函式）
 *
 * 鎖住：
 *  - 路人大頭不大於武將大頭（直拿、橫拿皆然），且仍不超過 48 CSS px；
 *  - 同畫面路人直拿最多 6 位、橫拿最多 8 位；
 *  - 落點不與武將、店名等避讓框重疊，且不走出地面帶。
 */
import { assert, TestSuite } from './TestRunner';
import { CIVILIAN_STREET, passerbyCrowdCap, passerbyDiameter, passerbyMaxVisible, passerbySeatX } from '../assets/scripts/ui/civilian/CivilianStreetLayer';
import { rectsOverlap } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import type { TalkRect } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import { bigHeadSize } from '../assets/scripts/ui/life/LifeStreetStyle';

/** 直拿、橫拿各取幾組常見視窗（w, h） */
const SIZES: ReadonlyArray<readonly [number, number]> = [
    [390, 844], [412, 915], [1080, 1920],
    [844, 390], [915, 412], [1920, 1080], [2340, 1080],
];

export function createCivilianPasserbyLayoutSuite(): TestSuite {
    const suite = new TestSuite('CivilianPasserbyLayout (路人尺寸／人數上限／落點)');

    suite.test('尺寸：路人大頭不大於武將大頭（直拿、橫拿皆然）', () => {
        for (const [w, h] of SIZES) {
            const d = passerbyDiameter(w, h);
            assert.isTrue(d <= bigHeadSize(h), `${w}x${h} 路人 ${d} 不得大於武將 ${bigHeadSize(h)}`);
            assert.isTrue(d > 0, `${w}x${h} 直徑應為正數`);
        }
    });

    suite.test('尺寸：實拍畫面（直 390x844、橫 844x390）是武將圓框的 0.85～0.95 倍', () => {
        // 武將圓框實拍直徑（CSS px）
        for (const [w, h, general] of [[390, 844, 70], [844, 390, 32]]) {
            const rel = passerbyDiameter(w, h) / general;
            assert.isTrue(rel >= 0.85 && rel <= 0.95, `${w}x${h} 比例 ${rel}`);
        }
    });

    suite.test('數量：直拿最多 6 位、橫拿最多 8 位', () => {
        assert.equals(6, CIVILIAN_STREET.maxVisiblePortrait);
        assert.equals(8, CIVILIAN_STREET.maxVisibleLandscape);
        assert.equals(6, passerbyMaxVisible(390, 844));
        assert.equals(6, passerbyMaxVisible(1080, 1920));
        assert.equals(8, passerbyMaxVisible(844, 390));
        assert.equals(8, passerbyMaxVisible(2340, 1080));
        assert.equals(6, passerbyCrowdCap(20, passerbyMaxVisible(390, 844)));
        assert.equals(8, passerbyCrowdCap(20, passerbyMaxVisible(844, 390)));
        assert.equals(5, passerbyCrowdCap(5.9, 8));
        assert.equals(0, passerbyCrowdCap(-3, 8));
        assert.equals(0, passerbyCrowdCap(Number.NaN, 8));
    });

    suite.test('落點：沒有避讓框時站在原位', () => {
        const band = { x: -500, y: 0, w: 1000, h: 200 };
        assert.equals(120, passerbySeatX(120, 40, 30, band, []));
    });

    suite.test('落點：與武將、店名不重疊，且留在地面帶內', () => {
        const band = { x: -500, y: 0, w: 1000, h: 200 };
        const d = 40;
        const footY = 30;
        const avoid: TalkRect[] = [
            { x: 80, y: 20, w: 60, h: 90 },   // 武將
            { x: 150, y: 20, w: 80, h: 30 },  // 店名
        ];
        const x = passerbySeatX(110, d, footY, band, avoid);
        const me: TalkRect = { x: x - d / 2, y: footY, w: d, h: d };
        for (const r of avoid) assert.isFalse(rectsOverlap(me, r), `落點 x=${x} 壓到避讓框`);
        assert.isTrue(x - d / 2 >= band.x && x + d / 2 <= band.x + band.w, `x=${x} 走出地面帶`);
    });

    suite.test('落點：橫拿 8 位路人依序落點，彼此不重疊（同一排）', () => {
        const band = { x: -500, y: 0, w: 1000, h: 200 };
        const d = 40;
        const avoid: TalkRect[] = [{ x: -40, y: 20, w: 80, h: 90 }];
        const placed: TalkRect[] = [];
        for (let i = 0; i < CIVILIAN_STREET.maxVisibleLandscape; i++) {
            const home = -400 + i * 100;
            const x = passerbySeatX(home, d, 30, band, [...avoid, ...placed]);
            const r: TalkRect = { x: x - d / 2, y: 30, w: d, h: d };
            for (const p of placed) assert.isFalse(rectsOverlap(r, p), `第 ${i} 位與前一位重疊`);
            placed.push(r);
        }
    });

    return suite;
}

// 獨立執行入口：印出每案結果，全部通過 exit 0
if (require.main === module) {
    createCivilianPasserbyLayoutSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
