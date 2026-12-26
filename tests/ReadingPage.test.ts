// 閱讀頁（spec-1227b 第四節）：版面尺寸與三個畫面的資料整理
import { TestSuite, assert } from './TestRunner';
import { READING, readingClamp, readingLayout, readingRowBox, type ReadingData } from '../assets/scripts/ui/reading/ReadingPageModel';
import { seasonReportReading } from '../assets/scripts/ui/reading/SeasonReportReading';

export function createReadingPageSuite(): TestSuite {
    const suite = new TestSuite('ReadingPage');
    const data: ReadingData = {
        sub: '副標', columns: [{ id: 'a', label: '甲', rows: [] }, { id: 'b', label: '乙', rows: [] }],
        back: { node: 'BtnClose', id: 'x.close', action: 'close', label: '返回' },
        buttons: [{ node: 'B1', id: 'x.one', action: '1', label: '一' }, { node: 'B2', id: 'x.two', action: '2', label: '二', primary: true }],
        pager: { page: 0, pages: 2 },
    };

    suite.test('直版用分頁籤高 48；橫版兩欄並排；返回在左下、底列高 56、翻頁鈕 ≥44、都在內容區內', () => {
        for (const [w, h] of [[343, 660], [700, 270]]) {
            const l = readingLayout(w, h, 1, data, 1);
            const portrait = h > w;
            assert.equals(portrait ? 2 : 0, l.tabs.length);
            if (portrait) assert.equals(48, l.tabs[0].h);
            assert.equals(portrait ? '1' : '0,1', l.columns.map((c) => c.index).join());
            assert.equals(56, l.back.h);
            assert.isTrue(l.back.x < l.buttons[0].x && l.buttons[0].x < l.buttons[1].x);
            assert.isTrue(l.pager !== null && l.pager.prev.w >= 44);
            const all = [l.back, ...l.buttons, ...l.tabs, ...l.columns.map((c) => c.body), l.pager!.prev, l.pager!.next];
            for (const b of all) assert.isTrue(Math.abs(b.x) + b.w / 2 <= w / 2 + 0.01 && Math.abs(b.y) + b.h / 2 <= h / 2 + 0.01, `${w}x${h}`);
            for (const c of l.columns) assert.isTrue(c.body.h >= 100 && c.body.y - c.body.h / 2 >= l.back.y + l.back.h / 2 && (!portrait || c.body.y - c.body.h / 2 >= l.pager!.page.y + l.pager!.page.h / 2), `${w}x${h} 捲動區`);
        }
    });

    suite.test('列：頭像 56、內文最多三行，超過用刪節號', () => {
        const long = '很'.repeat(200);
        const box = readingRowBox({ id: 'r', head: 'g', name: '甲', text: long }, 343, 1);
        assert.equals(56, box.face);
        assert.equals(3 * READING.line, box.textHeight);
        assert.isTrue(box.text.endsWith('…'));
        assert.equals('短句', readingClamp('短句', 10).text);
        assert.equals(2, readingClamp('一二三四五六', 3).lines);
    });

    suite.test('季度戰報：空區段不出、心聲帶頭像、精力提示保留', () => {
        const words = { back: '返回', hall: '大廳任務', bond: '結緣名單' };
        const full = seasonReportReading({
            seasonLabel: '第 1 年 春', reports: [{ generalName: '趙雲', vitalityPct: 90, bondRecommended: true } as never],
            sections: [{ id: 'actions', title: '本季行動', lines: [] }, { id: 'voices', title: '武將心聲', lines: ['趙雲：想出城'] }],
        }, words, () => 'g1');
        const rows = full.columns[0].rows;
        assert.equals('voices,voices0,bond,bond0,bondHint', rows.map((r) => r.id).join());
        assert.equals('g1|趙雲|想出城', `${rows[1].head}|${rows[1].name}|${rows[1].text}`);
        const quiet = seasonReportReading({ seasonLabel: '', reports: [] }, words, () => undefined);
        assert.equals('quiet', quiet.columns[0].rows.map((r) => r.id).join());
    });

    return suite;
}
