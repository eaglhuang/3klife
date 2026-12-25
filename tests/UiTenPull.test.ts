// Ten-pull show: order, taps, skip and layout
import { assert, TestSuite } from './TestRunner';
import { uiSafeInsets, type UiBox } from '../assets/scripts/ui/kit/UiKitLogic';
import { tenPullFlipped, tenPullHeroTitle, tenPullLayout, tenPullSkip, tenPullSteps, tenPullTap } from '../assets/scripts/ui/kit/UiTenPullLogic';

const RARITY = ['R', 'SSR', 'SR', 'R', 'N', 'SSR', 'R', 'SR', 'R', 'R'];
const cards = RARITY.map((rarity, i) => ({ rarity, isNew: i === 5 }));

export function createUiTenPullSuite(): TestSuite {
    const suite = new TestSuite('UiTenPull (ten-pull show)');

    suite.test('every card flips once, low rarity first, each SSR shown right after its flip', () => {
        const steps = tenPullSteps(cards);
        const flips = steps.flatMap((s) => (s.kind === 'flip' ? [RARITY[s.card]] : []));
        assert.equals('N,R,R,R,R,R,SR,SR,SSR,SSR', flips.join(','));
        assert.equals('summon,deal', steps.slice(0, 2).map((s) => s.kind).join(','));
        assert.equals('flip,spotlight,flip,spotlight,overview', steps.slice(-5).map((s) => s.kind).join(','));
        const end = steps.length - 1;
        assert.isTrue(cards.every((_, i) => tenPullFlipped(steps, end, i) && !tenPullFlipped(steps, 1, i)));
    });

    suite.test('a tap goes one step on, but not in the first 0.6 s of a close-up', () => {
        const steps = tenPullSteps(cards);
        const hero = steps.findIndex((s) => s.kind === 'spotlight');
        assert.equals(3, tenPullTap(steps, 2, 0));
        assert.equals(hero, tenPullTap(steps, hero, 0.5));
        assert.equals(hero + 1, tenPullTap(steps, hero, 0.7));
        assert.equals(steps.length - 1, tenPullTap(steps, steps.length - 1, 9));
    });

    suite.test('skip still stops once at the newly owned SSR, then goes to the overview', () => {
        const steps = tenPullSteps(cards);
        const at = tenPullSkip(steps, 0, 0, cards);
        const step = steps[at];
        assert.isTrue(step.kind === 'spotlight' && step.card === 5);
        assert.equals(at, tenPullSkip(steps, at, 0.3, cards));
        assert.equals(steps.length - 1, tenPullSkip(steps, at, 1, cards));
        const plain = cards.map(() => ({ rarity: 'R', isNew: true }));
        assert.equals(tenPullSteps(plain).length - 1, tenPullSkip(tenPullSteps(plain), 0, 0, plain));
    });

    for (const [name, w, h, cols] of [['upright', 375, 812, 2], ['sideways', 812, 375, 5], ['small', 320, 568, 2]] as const) {
        suite.test(`${name}: cards inside the safe area, apart from the buttons, buttons tall enough`, () => {
            const css = 375 / 1080;
            const host = { width: w / css, height: h / css };
            const insets = uiSafeInsets(host, { left: 0, right: 0, top: 0, bottom: 0 }, css);
            for (const extra of [false, true]) {
                const box = tenPullLayout(host, insets, css, 10, { back: extra, notice: extra, again: true });
                const inside = (b: UiBox): boolean => b.x - b.w / 2 >= -host.width / 2 + insets.left - 0.5 && b.x + b.w / 2 <= host.width / 2 - insets.right + 0.5
                    && b.y + b.h / 2 <= host.height / 2 - insets.top + 0.5 && b.y - b.h / 2 >= -host.height / 2 + insets.bottom - 0.5;
                const again = box.again ?? box.keep;
                assert.isTrue([...box.cards, box.keep, again, box.skip, box.title, box.hero.line, box.hero.name].every(inside), 'inside');
                assert.equals(cols, new Set(box.cards.map((c) => Math.round(c.x))).size);
                const low = Math.min(...box.cards.map((c) => c.y - c.h / 2));
                assert.isTrue((low - box.keep.y - box.keep.h / 2) * css >= 12, 'gap above the buttons');
                assert.isTrue([box.keep, again, box.skip].every((b) => b.h * css >= 43.9 && b.w * css >= 44), 'touch size');
                assert.isTrue(again.x + again.w / 2 < box.keep.x - box.keep.w / 2, 'buttons apart');
                assert.isTrue(Math.abs(box.title.x - (insets.left - insets.right) / 2) < 0.5, 'title centred');
                assert.isTrue(box.cards[0].h * css >= 52, 'card height');
            }
        });
    }

    suite.test('hero title drops its brackets', () => {
        assert.equals('燕人', tenPullHeroTitle('【燕人】', '張飛'));
        assert.equals('', tenPullHeroTitle('【諸葛亮】', '諸葛亮'));
    });
    return suite;
}
