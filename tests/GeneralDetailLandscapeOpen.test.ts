/**
 * GeneralDetailLandscapeOpen.test.ts — 橫拿直接點武將也開藍色新詳情，能力分頁看得到六項能力（PROG-2-12785）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { generalDetailLayout, statsRects } from '../assets/scripts/ui/general-detail/GeneralDetailLayout';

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

    return suite;
}
