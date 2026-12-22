/** FigureStory — 店內劇情模式版面（PROG-2-12766） */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { figureStoryScreen, storyFreeRect, storyPeopleShown, type FigureStoryView } from '../assets/scripts/ui/coreux/FigureStoryLayout';

const people = ['典韋', '甘寧', '張飛', '張郃', '夏侯惇之少主', '曹操', '步練師'].map((name, i) => ({ id: `p${i}`, headId: 'zhang-fei', name }));
const view = (over: Partial<FigureStoryView> = {}): FigureStoryView => ({
    bg: 'life/scenes/mkt_smithy', shopName: '鐵匠鋪', people, speakerId: 'p6',
    line: '這爐火燒得正旺，大哥的長矛還差一道淬火，誰來搭把手？', actions: ['做事', '搭話'], leaveLabel: '離開', ...over,
});

export function createFigureStorySuite(): TestSuite {
    const suite = new TestSuite('FigureStory（店內劇情模式）');
    suite.test('所有測試螢幕上無出界、重疊、太小；一位或七位都成立', () => {
        for (const s of UX_TEST_SIZES) for (const v of [view(), view({ people: people.slice(6), actions: ['搭話'] })]) {
            const { frame, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const errors = checkUxScreen(s, frame, items);
            assert.equals('', errors.slice(0, 3).join(' | '));
            const tiles = items.filter((d) => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
            const panel = items.find((d) => d.k === 'box' && d.style === 'panel')!;
            for (const t of tiles) assert.isTrue(t.x + t.w <= panel.x || t.y + t.h <= panel.y, `${s.w}x${s.h} 頭像被對話框蓋到`);
            assert.isTrue(tiles.some((t) => t.k === 'button' && t.action === 'who:p6' && t.style === 'rowOn'), '說話的人一定在頭像欄');
        }
    });
    suite.test('背景比店舖頁暗', () => {
        const bg = figureStoryScreen(844, 390, view()).items.find((d) => d.k === 'image');
        assert.isTrue(!!bg && bg.k === 'image' && bg.bright < 0.6);
    });
    suite.test('大街劇情：名牌旁有交情小字，三個選項加離開時版面不出錯、頭像不被蓋到', () => {
        const v = view({ people: people.slice(6), speakerId: 'p6', actions: ['閒聊', '送禮', '提親'], note: '交情 60　還差 40 就可以提親' });
        for (const s of UX_TEST_SIZES) {
            const { frame, items } = figureStoryScreen(s.w, s.h, v, s.insets);
            const errors = checkUxScreen(s, frame, items);
            assert.equals('', errors.slice(0, 3).join(' | '));
            const btns = items.filter((d) => d.k === 'button' && d.name.startsWith('BtnStory') && !d.name.startsWith('BtnStoryWho'));
            assert.equals(4, btns.length);
            const tiles = items.filter((d) => d.k === 'button' && d.name.startsWith('BtnStoryWho'));
            const panel = items.find((d) => d.k === 'box' && d.style === 'panel')!;
            for (const t of tiles) assert.isTrue(t.x + t.w <= panel.x || t.y + t.h <= panel.y, `${s.w}x${s.h} 頭像被對話框蓋到`);
            assert.isTrue(items.some((d) => d.k === 'text' && d.text === v.note), '交情小字要畫出來');
        }
    });
    suite.test('需求條的空處不和標題列、對話框、頭像重疊（回 null 也可以）', () => {
        const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
            a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        for (const s of UX_TEST_SIZES) {
            const { frame, items } = figureStoryScreen(s.w, s.h, view(), s.insets);
            const r = storyFreeRect(items, frame);
            if (!r) continue;
            const others = items.filter((d) => (d.k === 'box' && (d.style === 'header' || d.style === 'panel')) || (d.k === 'button' && d.action.startsWith('who:')));
            assert.isTrue(others.length > 0, '應有標題列、對話框與頭像');
            for (const o of others) assert.isTrue(!hit(r, o), `${s.w}x${s.h} 空處蓋到 ${o.k}`);
        }
    });
    suite.test('放不下時保留說話的人，其餘照原順序', () => {
        assert.equals('p0,p1,p6', storyPeopleShown(people, 'p6', 3).map((q) => q.id).join(','));
        assert.equals('p0,p1,p2', storyPeopleShown(people, 'p1', 3).map((q) => q.id).join(','));
    });
    return suite;
}
