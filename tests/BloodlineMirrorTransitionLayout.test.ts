/** Placement rules of the transition loading page */
import { assert, TestSuite } from './TestRunner';
import { MIRROR_TRANSITION_LANDSCAPE, MIRROR_TRANSITION_PORTRAIT } from '../assets/scripts/ui/core/UIBloodlineMirrorTransitionLayout';

export function createBloodlineMirrorTransitionLayoutSuite(): TestSuite {
    const suite = new TestSuite('Bloodline mirror transition layout');
    suite.test('hero is large and centered in both orientations', () => {
        const portrait = MIRROR_TRANSITION_PORTRAIT.PublicHero;
        const landscape = MIRROR_TRANSITION_LANDSCAPE.PublicHero;
        assert.isTrue((portrait.heightRatio ?? 0) >= 0.45);
        assert.isTrue((landscape.heightRatio ?? 0) >= 0.6);
        assert.isTrue(portrait.rightRatio === undefined && landscape.rightRatio === undefined);
    });
    suite.test('landscape tip column stays clear of the hero column', () => {
        const hero = MIRROR_TRANSITION_LANDSCAPE.PublicHero;
        const panel = MIRROR_TRANSITION_LANDSCAPE.MirrorStatePanels;
        assert.isTrue(1 - (panel.rightRatio ?? 0) - (panel.widthRatio ?? 1) > 0.5 + (hero.widthRatio ?? 1) / 2);
    });
    return suite;
}
