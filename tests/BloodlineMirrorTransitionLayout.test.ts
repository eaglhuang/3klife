/** Placement rules of the transition loading page */
import { assert, TestSuite } from './TestRunner';
import {
    MIRROR_TRANSITION_LANDSCAPE,
    MIRROR_TRANSITION_PORTRAIT,
    MIRROR_UNOWNED_TEXT_COLOR,
    mirrorTransitionSlotsFor,
} from '../assets/scripts/ui/core/UIBloodlineMirrorTransitionLayout';
import { MIRROR_RIM_GOLD, MIRROR_RIM_SCALE, MIRROR_SILHOUETTE_COLOR } from '../assets/scripts/ui/core/UIBloodlineMirrorArt';

/** Maps a 0..255 color channel to a 0..1 ratio */
function channelRatio(value: number): number {
    return value / 255;
}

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
    suite.test('rotating the screen picks the other slot table', () => {
        assert.isTrue(mirrorTransitionSlotsFor(1080, 1920) === MIRROR_TRANSITION_PORTRAIT);
        assert.isTrue(mirrorTransitionSlotsFor(1920, 1080) === MIRROR_TRANSITION_LANDSCAPE);
        assert.isTrue(mirrorTransitionSlotsFor(1920, 1080) !== mirrorTransitionSlotsFor(1080, 1920));
    });
    suite.test('silhouette multiplies RGB into the 0.05 to 0.08 band', () => {
        for (const channel of [MIRROR_SILHOUETTE_COLOR.r, MIRROR_SILHOUETTE_COLOR.g, MIRROR_SILHOUETTE_COLOR.b]) {
            const ratio = channelRatio(channel);
            assert.isTrue(ratio >= 0.05 && ratio <= 0.08);
        }
    });
    suite.test('rim is a brighter gold, scaled out far enough to read against the dark silhouette', () => {
        assert.isTrue(MIRROR_RIM_GOLD.r >= 230 && MIRROR_RIM_GOLD.g >= 200);
        assert.isTrue(MIRROR_RIM_GOLD.a === 255);
        assert.isTrue(MIRROR_RIM_SCALE >= 1.05);
    });
    suite.test('unowned text is pale gold, not near black', () => {
        assert.isTrue(MIRROR_UNOWNED_TEXT_COLOR.r >= 230 && MIRROR_UNOWNED_TEXT_COLOR.g >= 210);
    });
    return suite;
}
