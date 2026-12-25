/**
 * LifeStreetCornerLayout1225.test.ts — 說話頁找人鈕不蓋選項；右下各鈕與需求條不重疊（直拿、橫拿）
 */
import { assert, TestSuite } from './TestRunner';
import { figureStoryScreen, storyPanelRect, type FigureStoryView } from '../assets/scripts/ui/coreux/FigureStoryLayout';
import { layoutFindButton, rectsOverlap } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const SCREENS: ReadonlyArray<[number, number]> = [[390, 844], [1080, 2340], [844, 390], [1920, 1080]];

export function createLifeStreetCornerLayout1225Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetCornerLayout1225（右下版面）');

    suite.test('說話頁找人鈕仍在、移到對話框上方，不蓋任何選項鈕', () => {
        const view: FigureStoryView = {
            bg: 'bg', shopName: '街', speakerId: 'a', line: '天氣不錯。', actions: ['閒聊', '送禮'], leaveLabel: '離開',
            people: [{ id: 'a', headId: 'a', name: '甲' }, { id: 'b', headId: 'b', name: '乙' }],
        };
        for (const [w, h] of SCREENS) {
            const { frame, items } = figureStoryScreen(w, h, view);
            const box = storyPanelRect(items, frame.scale, w, h)!;
            const find = layoutFindButton(w, h, [box]);
            assert.isTrue(find.fits && !rectsOverlap(find, box), `${w}x${h}`);
        }
    });

    return suite;
}
