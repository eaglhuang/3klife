import { TestSuite, assert } from './TestRunner';
import { DS3_RIGHT_COLUMN_WIDTH, ds3BloodlineLayout, type Ds3BloodlineScreen } from '../assets/scripts/ui/components/character-ds3/Ds3BloodlineTreeGeometry';
import { LINEAGE_PORTRAIT_MIN_FONT, lineageCellCenter, lineagePageMetrics } from '../assets/scripts/ui/components/lineage/LineageTreeCellLayout';
import { buildHousePageLayout } from '../assets/scripts/ui/components/lineage/LineageHousePageLayout';
import { coverSize } from '../assets/scripts/ui/core/ScreenBackdrop';
import { PHONES, phoneCanvas } from './helpers/PortraitPhoneScale';

const NO_INSETS = { left: 0, right: 0, top: 0, bottom: 0 };

function screen(viewWidth: number, viewHeight: number, over: Partial<Ds3BloodlineScreen> = {}): Ds3BloodlineScreen {
    return { viewWidth, viewHeight, insets: NO_INSETS, hostX: 0, hostY: 0, hostScale: 1, ...over };
}

/** 左區在畫布座標（中心原點）的四邊 */
function edges(s: Ds3BloodlineScreen): { left: number; right: number; top: number; bottom: number } {
    const l = ds3BloodlineLayout(s);
    const cx = s.hostX + l.x * s.hostScale;
    const cy = s.hostY + l.y * s.hostScale;
    const w = l.width * l.scale * s.hostScale;
    const h = l.height * l.scale * s.hostScale;
    return { left: cx - w / 2, right: cx + w / 2, top: cy + h / 2, bottom: cy - h / 2 };
}

export function createCharacterDs3BloodlineTreeBoundsSuite(): TestSuite {
    const suite = new TestSuite('CharacterDs3BloodlineTreeBounds');

    suite.test('橫拿：左區貼左緣、右緣貼右欄、上下撐滿', () => {
        for (const w of [1920, 2009, 2338]) {
            const e = edges(screen(w, 1080));
            assert.equals(-w / 2, e.left);
            assert.equals(w / 2 - DS3_RIGHT_COLUMN_WIDTH, e.right);
            assert.equals(540, e.top);
            assert.equals(-540, e.bottom);
        }
    });

    suite.test('直拿：左區蓋滿安全區，上下不超出畫面', () => {
        const insets = { left: 0, right: 0, top: 120, bottom: 90 };
        const s = screen(1080, 2338, { insets });
        const e = edges(s);
        assert.equals('portrait', ds3BloodlineLayout(s).orientation);
        assert.equals(-540, e.left);
        assert.equals(540, e.right);
        assert.equals(2338 / 2 - 120, e.top);
        assert.equals(-2338 / 2 + 90, e.bottom);
    });

    suite.test('宿主被整頁縮放又偏移：左區仍在畫面內，內容維持畫布尺寸', () => {
        const s = screen(1080, 2338, { hostScale: 0.5625, hostX: 0, hostY: 700 });
        const l = ds3BloodlineLayout(s);
        assert.equals(1080, l.width);
        assert.equals(2338, l.height);
        const e = edges(s);
        assert.isTrue(Math.abs(e.top - 1169) < 0.01 && Math.abs(e.bottom + 1169) < 0.01, `top ${e.top} bottom ${e.bottom}`);
    });

    suite.test('直橫來回：同一宿主重算，結果只跟目前畫布有關', () => {
        const first = ds3BloodlineLayout(screen(1080, 2338));
        const rotated = edges(screen(2338, 1080));
        assert.isTrue(rotated.top <= 540 && rotated.bottom >= -540, '橫拿不超出上下緣');
        assert.equals(first.height, ds3BloodlineLayout(screen(1080, 2338)).height);
    });

    suite.test('底色鋪滿整個畫布（安全區外不露出底下舊畫面）', () => {
        const s = screen(1080, 2338, { insets: { left: 0, right: 0, top: 120, bottom: 0 } });
        const l = ds3BloodlineLayout(s);
        assert.equals(1080, l.backdrop.width);
        assert.equals(2338, l.backdrop.height);
        assert.equals(60, l.backdrop.y);
    });

    suite.test('直拿字級 14px、按鈕高 60px（手機等效）', () => {
        for (const [w, h] of PHONES) {
            const canvas = phoneCanvas(w, h);
            const m = lineagePageMetrics(canvas.width, canvas.height);
            assert.isTrue(m.portrait, `${w}x${h}`);
            const fonts = [m.cell.subFont, m.cell.nameFont, m.footerFont, m.hintFont, LINEAGE_PORTRAIT_MIN_FONT];
            for (const font of fonts) assert.isTrue(font * canvas.scale >= 14, `${w}x${h} font ${font * canvas.scale}`);
            for (const height of [m.tabButtonH, m.footerButtonH, m.pagerH]) {
                // 390 以上 60px；360×640 畫布只有 1920 高，按比例放寬到 56px
                assert.isTrue(height * canvas.scale >= (h >= 800 ? 60 : 56), `${w}x${h} button ${height * canvas.scale}`);
            }
        }
    });

    suite.test('直拿傳承／道場卡片在左右邊界內、各排與換批鈕不重疊', () => {
        for (const [W, H] of [[1080, 1920], [1080, 2338]]) {
            const m = lineagePageMetrics(W, H);
            const bodyH = H - m.tabH - m.footerH;
            const names = ['甲', '乙', '丙', '丁', '戊'].map((name) => ({ name, gender: 'male' as const, kindLabel: { key: 'k' } }));
            const layout = buildHousePageLayout({ self: names[0], parents: [null, null], spouses: names, children: names, spousesEmpty: null, childrenEmpty: null } as never, 0, 0);
            const boxes = layout.cards.map((c) => ({ ...lineageCellCenter(c.xFrac, c.yFrac, W, bodyH, m.reserve), w: m.cell.width, h: m.cell.height }))
                .concat(layout.pagers.map((p) => ({ ...lineageCellCenter(p.xFrac, p.yFrac, W, bodyH, m.reserve), w: m.cell.width * 1.4, h: m.pagerH })));
            for (const [i, a] of boxes.entries()) {
                assert.isTrue(Math.abs(a.x) + a.w / 2 <= W / 2, `${W}x${H} x ${a.x}`);
                assert.isTrue(Math.abs(a.y) + a.h / 2 <= bodyH / 2, `${W}x${H} y ${a.y}`);
                for (const b of boxes.slice(i + 1)) {
                    assert.isFalse(Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2, `${W}x${H} overlap ${a.x},${a.y} / ${b.x},${b.y}`);
                }
            }
        }
    });

    suite.test('橫拿分頁鈕整顆在頁面內', () => {
        const m = lineagePageMetrics(1618, 1080);
        assert.isFalse(m.portrait);
        assert.isTrue(m.tabButtonH <= m.tabH && m.footerButtonH <= m.footerH, '鈕不超出所在列');
        assert.isTrue(m.tabButtonH >= 116, `tab ${m.tabButtonH}`);
    });

    suite.test('底圖 cover：主體比設計寬時，底圖仍蓋滿主體（不留兩側）', () => {
        const fit = coverSize(1024, 768, 2009, 1080);
        assert.isTrue(fit.width >= 2009, `width ${fit.width} < 2009`);
        assert.isTrue(fit.height >= 1080, `height ${fit.height} < 1080`);
    });

    return suite;
}
