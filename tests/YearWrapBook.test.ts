/** YearWrapBook.test.ts — 換年年度結算冊（?yearWrap=1）。 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { lastYearResolution, openYearWrapBook, yearWrapEnabled, yearWrapPages, type YearWrapInput } from '../assets/scripts/ui/coreux/YearWrapBook';
import { visitDigestEnabled } from '../assets/scripts/ui/components/LordVisitDigest';
import type { YearReport } from '../assets/scripts/core/systems/YearReport';

const report = (more: Partial<YearReport> = {}): YearReport => ({ year: 1, seasons: 4, deaths: 0, retirementCandidates: 0, ...more });
const input = (more: Partial<YearWrapInput> = {}): YearWrapInput => ({ report: report(), income: null, hall: null, lastResolution: null, ...more });
const ids = (i: YearWrapInput): string => yearWrapPages(i, (id) => id).map((p) => p.id).join();
const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};
const tap = (root: Node, id: string): void => {
    const button = find(root, `UiButton:${id}`);
    assert.isTrue(button !== null, `找不到 ${id}`);
    button!.emit(Node.EventType.TOUCH_START);
    button!.emit(Node.EventType.TOUCH_END);
};

export function createYearWrapBookSuite(): TestSuite {
    const suite = new TestSuite('YearWrapBook (換年年度結算冊)');

    suite.test('開關只在預覽版，並一起打開諸侯來訪合頁', () => {
        assert.isTrue(yearWrapEnabled(true, '?yearWrap=1'));
        assert.isFalse(yearWrapEnabled(false, '?yearWrap=1'));
        assert.isFalse(yearWrapEnabled(true, '?yearWrap=10'));
        assert.isTrue(visitDigestEnabled(true, '?yearWrap=1'));
        assert.isFalse(visitDigestEnabled(true, ''));
    });

    suite.test('章節依當年有的事出現；沒事只留平靜頁與志向頁', () => {
        assert.equals('calm,resolve', ids(input()));
        assert.equals('battle,school,family,purse,resolve', ids(input({
            report: report({ battlesWon: 2, graduates: [{ generalId: 'a', grade: 'A' }], births: [['b']], turningFifteen: ['c'], defense: { outcome: 'victory', moraleDelta: 3, populationLost: 0 } as YearReport['defense'] }),
            income: { gold: 1, food: 2, troops: 3 },
        })));
        assert.equals('calm,resolve', ids(input({ report: report({ battlesWon: 2, graduates: [{ generalId: 'a', grade: 'A' }] }) })), '典禮會講的不重複');
        const back = yearWrapPages(input({ lastResolution: 'war', report: report({ battlesWon: 1 }) }), (id) => id);
        assert.isTrue(back.find((p) => p.id === 'lookback')!.lines[0].includes('做到了'));
        assert.isTrue(yearWrapPages(input({ lastResolution: 'school' }), (id) => id).find((p) => p.id === 'lookback')!.lines[0].includes('還沒'));
    });

    suite.test('翻到最後、立志向、闔上：回報提示並記住', () => withNodes(() => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const host = new Node('Host');
            host.addComponent(UITransform).setContentSize(w, h);
            const session = {};
            let toast: string | null | undefined;
            openYearWrapBook(host, { ...input(), session, nameOf: (id) => id, onClose: (t) => { toast = t; } });
            const popup = host.children[0];
            assert.isTrue(find(popup, 'UiButton:yearbook.prev') === null);
            tap(popup, 'yearbook.next');
            tap(popup, 'yearbook.pick.school');
            tap(popup, 'yearbook.close');
            assert.equals('新年志向：栽培後進', toast);
            assert.equals('school', lastYearResolution(session));
        }
    }));

    return suite;
}
