import { TestSuite, assert } from './TestRunner';
import { runningBarRects, RUNNING_BAR_BOTTOM } from '../assets/scripts/shared/RunningBarLayout';
import { mailboxEntryAnchor, mailboxEntrySize, PORTRAIT_ACTION_ROW_BOTTOM, PORTRAIT_ACTION_ROW_HEIGHT } from '../assets/scripts/ui/core/LobbyOverlayRules';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets/scripts', p), 'utf8');
type R = { x: number; y: number; w: number; h: number };
const overlap = (a: R, b: R): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createRunningBarLayoutSuite(): TestSuite {
    const suite = new TestSuite('RunningBarLayout');

    suite.test('直拿兩支手機：小條、信箱、推進一季那排、小人名牌最低處彼此不重疊，都夠好按', () => {
        for (const [w, h] of [[390, 844], [375, 812]]) {
            const px = 1080 / w;
            const canvasH = h * px;
            const { bar, items } = runningBarRects(1080, px, 6);
            const row = { x: 0, y: PORTRAIT_ACTION_ROW_BOTTOM, w: 1080, h: PORTRAIT_ACTION_ROW_HEIGHT };
            const size = mailboxEntrySize(true);
            const anchor = mailboxEntryAnchor(true);
            const mail = { x: 1080 - anchor.right - size.width, y: anchor.bottom, w: size.width, h: Math.max(size.height, Math.ceil(44 * px)) };
            assert.isTrue(!overlap(bar, mail) && !overlap(bar, row) && !overlap(mail, row), `${w}x${h}`);
            assert.isTrue(bar.h >= 44 * px && RUNNING_BAR_BOTTOM >= PORTRAIT_ACTION_ROW_BOTTOM + PORTRAIT_ACTION_ROW_HEIGHT);
            // 名牌最低：走道下緣 933、人群下移 5%、名牌在腳下 20、字 48、最多錯開 3 列
            const tagBottom = canvasH / 2 + (540 - 933) - canvasH * 0.05 - 20 - 27 - 3 * 54;
            assert.isTrue(bar.y + bar.h <= tagBottom && mail.y + mail.h <= tagBottom, `${w}x${h} ${tagBottom}`);
            items.forEach((r, i) => {
                assert.isTrue(r.y >= bar.y + bar.h && r.y + r.h < canvasH, `item ${i}`);
                if (i) assert.isFalse(overlap(r, items[i - 1]));
            });
        }
    });

    suite.test('接線：直拿合成一條、橫拿照舊；信箱入口改共用按鈕', () => {
        const binder = read('ui/core/LobbyHallScreenBinder.ts');
        assert.isTrue(binder.includes('new UiRunningBar(this._screenRoot'));
        assert.isTrue(binder.includes('this._runningBar?.nodeOf(missionId)'));
        const mail = read('ui/components/mind/MindRequestPanel.ts');
        assert.isTrue(mail.includes('mountUiButton(this.entry'));
        assert.isFalse(mail.includes('new Color(120, 70, 30, 230)'));
    });

    return suite;
}
