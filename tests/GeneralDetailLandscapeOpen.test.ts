/**
 * GeneralDetailLandscapeOpen.test.ts — 橫拿直接點武將也開藍色新詳情，能力分頁看得到六項能力（PROG-2-12785）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { bondRects, clipText, generalDetailLayout, infoRects, statsRects, WIDE_INFO, wideLineageRects, widePickerRects } from '../assets/scripts/ui/general-detail/GeneralDetailLayout';

const read = (file: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui', file), 'utf8');

export function createGeneralDetailLandscapeOpenSuite(): TestSuite {
    const suite = new TestSuite('橫拿武將詳情');

    suite.test('開頁不看方向，舊畫面顯示後一律蓋上新畫面', () => {
        const wire = read('general-detail/GeneralDetailPortraitWire.ts');
        const open = wire.slice(wire.indexOf('export async function openGeneralDetailPortraitScreen('));
        assert.isFalse(/isPortraitScreen|getVisibleSize|peekOrientation/.test(open));
        assert.isTrue(read('components/GeneralDetailComposite.ts').includes('void openGeneralDetailPortraitScreen(this, config)'));
    });

    suite.test('橫拿能力分頁畫六項能力，不再落到生活技能', () => {
        assert.isTrue(read('general-detail/GeneralDetailScreen.ts').includes("else if (this._page === 'stats') this._renderStats(L, ctx, t);"));
    });

    suite.test('橫拿每一項能力手指點得到（44 css px 以上）', () => {
        for (const [w, h] of [[812, 375], [844, 390], [932, 430]]) {
            const L = generalDetailLayout(w, h);
            for (const r of statsRects(L).stats) assert.isTrue(r.h * L.scale >= 44 && r.w * L.scale >= 44, `${w}x${h} ${r.h * L.scale}`);
        }
    });

    suite.test('橫拿有資料分頁：分頁鈕、子分頁、英靈卡鈕、看全部關係都 44 css 以上，內容塞得下', () => {
        for (const [w, h] of [[812, 375], [844, 390], [932, 430]]) {
            const L = generalDetailLayout(w, h);
            const tall = (r: { w: number; h: number }): boolean => Math.min(r.w, r.h) * L.scale >= 44;
            const info = infoRects(L);
            assert.equals(6, L.tabs.length);
            assert.equals(null, info.old);
            const line = wideLineageRects(info.body, 4, 5);
            const pick = widePickerRects(info.body, 6);
            assert.isTrue([...L.tabs, ...info.subs, line.buttons, bondRects(L).all, ...pick.rows, ...pick.foot].every(tall), `${w}x${h}`);
            const bottom = info.body.y + info.body.h;
            assert.isTrue(info.subs[3].y + info.subs[3].h <= L.panel.y + L.panel.h);
            assert.isTrue(line.genes[4].y + line.genes[4].h <= line.spirit.y && line.spirit.y + line.spirit.h <= line.buttons.y);
            assert.isTrue(pick.rows[5].y + pick.rows[5].h <= pick.foot[0].y && pick.foot[4].x + pick.foot[4].w <= info.body.x + info.body.w + 0.01);
            assert.isTrue(info.body.y + WIDE_INFO.headH + 7 * WIDE_INFO.aptStep <= bottom - WIDE_INFO.preferH, '七種兵種放不下');
            assert.isTrue(WIDE_INFO.small * L.scale >= 14);
            const careerRow = (info.body.h - 160 - WIDE_INFO.buttonH - 10) / 3;
            assert.isTrue(careerRow - 8 >= WIDE_INFO.value * 1.25, `生涯三列太擠 ${careerRow}`);
            assert.isTrue(L.loyaltyTag.y + 25 + 52.5 <= L.prev.y, '忠誠小籤的點擊區壓到上一位鈕');
        }
    });

    suite.test('生平只放開頭，剪掉的收成刪節號；短的原樣', () => {
        assert.equals('一二三四…', clipText('一二三四五六', 90, 30, 2));
        assert.equals('一二三四', clipText('一二三四', 90, 30, 2));
    });

    return suite;
}
