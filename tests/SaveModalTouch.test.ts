/**
 * SaveModalTouch.test.ts - 存檔相關彈窗：鈕至少 44 CSS px、內文與鈕留白、直橫都放得下；共用彈窗預設不變。
 */
import { assert, TestSuite } from './TestRunner';
import { confirmTouchMetrics } from '../assets/scripts/ui/components/ConfirmModalLogic';
import { settingsConfirmScreen } from '../assets/scripts/ui/coreux/SettingsLayout';
import { uxFrame } from '../assets/scripts/ui/coreux/UxDraw';

/** [畫面設計寬高, 每設計單位幾 CSS px]：直向 390x844、412x892，橫向 844x390、812x375、667x375、568x320 */
const SCREENS = [
    [390, 844], [412, 892], [844, 390], [812, 375], [667, 375], [568, 320],
].map(([w, h]) => {
    const css = h > w ? w / 1080 : h / 1080;
    return { name: `${w}x${h}`, w: w / css, h: h / css, css };
});

export function createSaveModalTouchSuite(): TestSuite {
    const suite = new TestSuite('SaveModalTouch');

    suite.test('各尺寸：鈕高 ≥44、內文與鈕間距 ≥12、面板與每顆鈕都在畫面內', () => {
        for (const s of SCREENS) {
            for (const count of [0, 1, 2]) {
                const m = confirmTouchMetrics(s.w, s.h, s.css, count)!;
                const note = `${s.name}×${count}`;
                assert.isTrue(m.panelW <= s.w && m.panelH <= s.h, `${note} 面板超出`);
                assert.equals(count, m.buttons.length, note);
                for (const b of m.buttons) {
                    assert.isTrue(b.h * s.css >= 44, `${note} 鈕高 ${b.h * s.css}`);
                    assert.isTrue(b.w * s.css >= 120, `${note} 鈕寬 ${b.w * s.css}`);
                    assert.isTrue(Math.abs(b.x) + b.w / 2 <= m.panelW / 2 && b.y - b.h / 2 >= -m.panelH / 2, `${note} 鈕出框`);
                    assert.isTrue((m.body.y - m.body.h / 2 - (b.y + b.h / 2)) * s.css >= 12, `${note} 內文貼鈕`);
                }
                assert.isTrue(m.title.y - m.title.h / 2 >= m.body.y + m.body.h / 2, `${note} 標題壓內文`);
                assert.isTrue(m.title.y + m.title.h / 2 <= m.panelH / 2, `${note} 標題出框`);
                assert.isTrue(m.body.font * s.css >= 14, `${note} 字太小`);
            }
        }
    });

    suite.test('換算不出 CSS 倍率時回 null（沿用原版面）', () => {
        assert.equals(null, confirmTouchMetrics(1920, 1080, 0, 2));
        assert.equals(null, confirmTouchMetrics(0, 0, 0.35, 2));
    });

    suite.test('設定頁的還原／重新開始確認鈕直橫都 ≥44 CSS px', () => {
        const view = { kind: 'restore' as const, title: 't', body: 'b', ok: 'ok', again: false, current: null, backup: null, status: '', busy: false, messageOnly: false };
        for (const [w, h] of [[390, 844], [412, 892], [844, 390], [812, 375], [667, 375]]) {
            const items = settingsConfirmScreen(w, h, view, (key: string) => key).items.filter((i) => i.k === 'button' && (i.name === 'Ok' || i.name === 'Cancel'));
            assert.equals(2, items.length);
            for (const item of items) assert.isTrue(item.h * uxFrame(w, h).scale >= 44, `${w}x${h} ${item.h * uxFrame(w, h).scale}`);
        }
    });

    return suite;
}
