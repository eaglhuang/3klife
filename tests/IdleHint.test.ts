/** IdleHint.test.ts — 大廳「很久沒用」提示（?idleHints=1）。 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { idleHintEnabled, lastCampaignSeason, offerIdleHint, otherHintActive, pickIdleFeature, type IdleFeature, type IdleHintState } from '../assets/scripts/ui/coreux/IdleHint';

const state = (extra: Partial<IdleHintState> = {}): IdleHintState => ({
    season: 8, inFirstYear: false, lastUsed: { campaign: null, domestic: null }, unlocked: () => true, otherHint: false, ...extra,
});
const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};
const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };

export function createIdleHintSuite(): TestSuite {
    const suite = new TestSuite('IdleHint (很久沒用的功能提示)');

    suite.test('開關與別的提示：預覽版 idleHints=1；功能引導開著、民心偏低時不出聲', () => {
        assert.isTrue(idleHintEnabled(true, '?idleHints=1'));
        assert.isFalse(idleHintEnabled(false, '?idleHints=1'));
        assert.isFalse(idleHintEnabled(true, '?idleHints=10'));
        assert.isTrue(otherHintActive('?featureIntro=1', 90));
        assert.isTrue(otherHintActive('?moraleWarn=1', 1));
        assert.isFalse(otherHintActive('?moraleWarn=1', 90));
        assert.isFalse(otherHintActive('', 1));
    });

    suite.test('滿 4 季沒用、已解鎖、第一年過後才挑', () => {
        const none = new Set<IdleFeature>();
        assert.equals('campaign', pickIdleFeature(state(), none));
        assert.equals(null, pickIdleFeature(state({ inFirstYear: true }), none));
        assert.equals(null, pickIdleFeature(state({ season: 3 }), none));
        assert.equals(null, pickIdleFeature(state({ otherHint: true }), none));
        assert.equals('domestic', pickIdleFeature(state({ lastUsed: { campaign: 5, domestic: 4 } }), none));
        assert.equals(null, pickIdleFeature(state({ lastUsed: { campaign: 5, domestic: 5 } }), none));
        assert.equals('domestic', pickIdleFeature(state({ unlocked: (f) => f === 'domestic' }), none));
        assert.equals(null, pickIdleFeature(state(), new Set<IdleFeature>(['campaign', 'domestic'])));
        assert.equals(7, lastCampaignSeason([{ campaignSeason: 2 }, {}, { campaignSeason: 7 }]));
        assert.equals(null, lastCampaignSeason([{}]));
    });

    suite.test('一季一則、同功能只提一次；帶我去走到對的功能，知道了不走', () => withNodes(() => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const game = {};
            const went: IdleFeature[] = [];
            const screen = (): Node => { const n = new Node('Host'); n.addComponent(UITransform).setContentSize(w, h); return n; };
            const run = (season: number, host: Node) => offerIdleHint(game, host, state({ season }), (f) => went.push(f));
            const first = screen();
            assert.equals('campaign', run(8, first));
            assert.equals(null, run(8, screen()));
            const popup = first.children[first.children.length - 1];
            const content = find(popup, 'Content')!.getComponent(UITransform)!;
            const body = find(popup, 'Text')!.getComponent(UITransform)!;
            assert.isTrue(body.width <= content.width && body.height <= content.height, `${w} 內文超框`);
            tap(find(popup, 'UiButton:idle_hint.go')!);
            assert.equals('campaign', went.join());
            const second = screen();
            assert.equals('domestic', run(9, second));
            tap(find(second.children[second.children.length - 1], 'UiButton:idle_hint.later')!);
            assert.equals('campaign', went.join());
            assert.equals(null, run(10, screen()));
        }
    }));

    return suite;
}
