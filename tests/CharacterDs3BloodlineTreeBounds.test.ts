import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { dojoCandidateLines } from '../assets/scripts/ui/components/lineage/LineageDojoCandidates';
import { ds3BloodlineLayout, type Ds3BloodlineScreen } from '../assets/scripts/ui/components/character-ds3/Ds3BloodlineTreeGeometry';
import { LINEAGE_PORTRAIT_MIN_FONT, lineageCellCenter, lineageHouseRows, lineagePageMetrics } from '../assets/scripts/ui/components/lineage/LineageTreeCellLayout';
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

    suite.test('橫拿：左區撐滿整個畫面，右邊不留黑', () => {
        for (const w of [1920, 2009, 2338]) {
            const e = edges(screen(w, 1080));
            assert.equals(-w / 2, e.left);
            assert.equals(w / 2, e.right);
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
                assert.isTrue(height * canvas.scale >= 60 - 1e-6, `${w}x${h} button ${height * canvas.scale}`);
            }
        }
    });

    suite.test('直拿道場卡片在左右邊界內、同一排不重疊（上下排見下方堆疊測試）', () => {
        const names = ['甲', '乙', '丙', '丁', '戊'].map((name) => ({ name, gender: 'male' as const, kindLabel: { key: 'k' } }));
        const layout = buildHousePageLayout({ self: names[0], parents: [null, null], spouses: names, children: names, spousesEmpty: null, childrenEmpty: null } as never, 0, 0);
        const W = 1080;
        const m = lineagePageMetrics(W, 1920, true);
        for (const card of layout.cards) {
            const x = lineageCellCenter(card.xFrac, card.yFrac, W, 1000, m.reserve).x;
            assert.isTrue(Math.abs(x) + m.cell.width / 2 <= W / 2, `${card.nodeName} x ${x}`);
            for (const other of layout.cards) {
                if (other === card || other.yFrac !== card.yFrac) continue;
                const ox = lineageCellCenter(other.xFrac, other.yFrac, W, 1000, m.reserve).x;
                assert.isTrue(Math.abs(x - ox) >= m.cell.width, `${card.nodeName} / ${other.nodeName}`);
            }
        }
    });

    suite.test('道場頁找人鈕：直橫都在頁面內，不蓋按鈕列、卡片區，並掛在左區自己身上', () => {
        for (const [W, H] of [[1080, 1920], [1080, 2338], [1618, 1080], [1200, 1080]]) {
            const m = lineagePageMetrics(W, H, true);
            const strip = m.portrait ? [{ x: -W / 2, y: -H / 2, w: W, h: m.footerButtonY * 2 }] : [];
            const f = layoutFindButton(W, H, strip);
            assert.isTrue(f.fits, `${W}x${H} fits`);
            // 整顆落在頁尾分區內，所以不會蓋到內容區
            assert.isTrue(f.y >= -H / 2 && f.y + f.h <= -H / 2 + m.footerH, `${W}x${H} y ${f.y} h ${f.h} footer ${m.footerH}`);
            assert.isTrue(f.x >= -W / 2 && f.x + f.w <= W / 2, `${W}x${H} x`);
            if (m.portrait) assert.isTrue(f.y >= -H / 2 + m.footerButtonY + m.footerButtonH / 2, '在按鈕列上方');
        }
        const pages = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/components/lineage/LineagePagesView.ts'), 'utf8');
        const lobby = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(pages.indexOf('LifeFindButton.mount(root') >= 0 && pages.indexOf('handle.toFront()') >= 0, '掛在左區並置頂');
        assert.isTrue(lobby.indexOf('onFindPerson:') >= 0, '大廳接線');
    });

    suite.test('道場頁：換批鈕 360×640 有 60px；父母、本人、子女、換批、候補名單上下不重疊', () => {
        const phone = phoneCanvas(360, 640);
        const small = lineagePageMetrics(phone.width, phone.height, true);
        assert.isTrue(small.pagerH * phone.scale >= 60 - 1e-6, `pager ${small.pagerH * phone.scale}`);
        for (const [W, H] of [[1080, 1920], [1080, 2338], [1618, 1080]]) {
            const m = lineagePageMetrics(W, H, true);
            const bodyH = H - m.tabH - m.footerH;
            const candidatesH = m.portrait ? Math.round(m.hintFont * 1.3) * dojoCandidateLines(5, 2) : 0;
            for (const [spouse, child] of [[false, false], [true, false], [false, true], [true, true]]) {
                const r = lineageHouseRows(bodyH, m.cell.height, m.pagerH, spouse, child, candidatesH);
                const stack: Array<[number, number]> = [[r.parentY, r.cardH], [r.selfY, r.cardH]];
                if (spouse) stack.push([r.spousePagerY, m.pagerH]);
                stack.push([r.childY, r.cardH]);
                if (child) stack.push([r.childPagerY, m.pagerH]);
                if (candidatesH) stack.push([r.candidatesY, candidatesH]);
                for (let i = 1; i < stack.length; i++) {
                    assert.isTrue(stack[i - 1][0] - stack[i - 1][1] / 2 >= stack[i][0] + stack[i][1] / 2, `${W}x${H} ${spouse}/${child} row ${i}`);
                }
                assert.isTrue(stack[0][0] + stack[0][1] / 2 <= bodyH / 2 + 1e-6, '上緣');
                const last = stack[stack.length - 1];
                assert.isTrue(last[0] - last[1] / 2 >= -bodyH / 2 - 1e-6, '下緣');
                // 直拿卡片四行字仍有 14px
                if (m.portrait) assert.isTrue(r.cardH / 4 / 1.3 * (360 / 1080) >= 14 - 0.1 || H > 1920, `card ${r.cardH}`);
            }
        }
    });

    suite.test('橫拿分頁鈕整顆在頁面內', () => {
        const m = lineagePageMetrics(1618, 1080);
        assert.isFalse(m.portrait);
        assert.isTrue(m.tabButtonH <= m.tabH && m.footerButtonH <= m.footerH, '鈕不超出所在列');
        assert.isTrue(m.tabButtonH >= 116, `tab ${m.tabButtonH}`);
    });

    suite.test('返回鈕直橫都有：這頁蓋滿畫面，沒有返回就出不去', () => {
        const pages = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/components/lineage/LineagePagesView.ts'), 'utf8');
        assert.isTrue(pages.indexOf('backButton.active = !!state.content.onBack;') >= 0);
        // 手機橫拿：畫布高 1080 對 375 css，頁尾鈕至少 36 css 高（道場頁 110、傳承頁 108）
        for (const find of [false, true]) assert.isTrue(lineagePageMetrics(2338, 1080, find).footerButtonH * 375 / 1080 >= 36);
    });

    suite.test('底圖 cover：主體比設計寬時，底圖仍蓋滿主體（不留兩側）', () => {
        const fit = coverSize(1024, 768, 2009, 1080);
        assert.isTrue(fit.width >= 2009, `width ${fit.width} < 2009`);
        assert.isTrue(fit.height >= 1080, `height ${fit.height} < 1080`);
    });

    return suite;
}
