/** Placement rules of the transition loading page */
import { assert, TestSuite } from './TestRunner';
import {
    MIRROR_BODY_FONT,
    MIRROR_TRANSITION_BACKINGS,
    MIRROR_UNOWNED_TEXT_COLOR,
    mirrorCssPerDesignPx,
    mirrorTransitionFrames,
    type MirrorTransitionRect,
} from '../assets/scripts/ui/core/UIBloodlineMirrorTransitionLayout';
import { MIRROR_RIM_GOLD, MIRROR_RIM_SCALE, MIRROR_SILHOUETTE_COLOR, hasMirrorArt, mirrorArtCandidates } from '../assets/scripts/ui/core/UIBloodlineMirrorArt';

/** Maps a 0..255 color channel to a 0..1 ratio */
function channelRatio(value: number): number {
    return value / 255;
}

export function createBloodlineMirrorTransitionLayoutSuite(): TestSuite {
    const suite = new TestSuite('Bloodline mirror transition layout');
    // CSS frames: phones in both orientations, 16:9 and 4:3
    const frames: ReadonlyArray<readonly [number, number]> = [[892, 412], [412, 892], [360, 800], [800, 360], [1280, 720], [1024, 768], [768, 1024]];
    const overlaps = (a: MirrorTransitionRect, b: MirrorTransitionRect): boolean =>
        a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    suite.test('CSS scale follows the resolution policy', () => {
        assert.isTrue(Math.abs(mirrorCssPerDesignPx(892, 412) - 412 / 1080) < 1e-9);
        assert.isTrue(Math.abs(mirrorCssPerDesignPx(412, 892) - 412 / 1080) < 1e-9);
        assert.isTrue(MIRROR_BODY_FONT * mirrorCssPerDesignPx(360, 800) >= 12 - 1e-9);
    });
    suite.test('nodes stay on screen, do not overlap and keep text at 12 CSS px or more', () => {
        for (const [frameW, frameH] of frames) {
            const scale = mirrorCssPerDesignPx(frameW, frameH);
            const width = frameW / scale;
            const height = frameH / scale;
            const boxes = Object.entries(mirrorTransitionFrames(width, height));
            for (const [name, box] of boxes) {
                assert.isTrue(box.w > 0 && box.h > 0 && box.x >= 0 && box.y >= 0 && box.x + box.w <= width + 1e-6 && box.y + box.h <= height + 1e-6, `${name} off screen at ${frameW}x${frameH}`);
                if (box.font !== undefined) assert.isTrue(box.font * scale >= 12 - 1e-9 && box.h >= box.font * 1.25, `${name} too small at ${frameW}x${frameH}`);
            }
            const solid = boxes.filter(([name]) => !MIRROR_TRANSITION_BACKINGS.includes(name));
            solid.forEach(([name, box], i) => {
                for (const [other, next] of solid.slice(i + 1)) assert.isTrue(!overlaps(box, next), `${name} overlaps ${other} at ${frameW}x${frameH}`);
            });
        }
    });
    suite.test('hero height is at least 80% in landscape and 40% in portrait', () => {
        for (const [frameW, frameH] of frames) {
            const scale = mirrorCssPerDesignPx(frameW, frameH);
            const ratio = mirrorTransitionFrames(frameW / scale, frameH / scale).PublicHero.h / (frameH / scale);
            assert.isTrue(ratio >= (frameW > frameH ? 0.8 : 0.4), `hero ratio ${ratio} at ${frameW}x${frameH}`);
        }
    });
    suite.test('art falls back to bust then avatar; a general with none is left out', () => {
        assert.isTrue(mirrorArtCandidates('cao-cao').length >= 3);
        assert.isTrue(hasMirrorArt('cao-cao', (path) => path.includes('_bust')));
        assert.isTrue(hasMirrorArt('cao-cao', (path) => path.includes('_avatar')));
        assert.isTrue(!hasMirrorArt('cao-cao', () => false));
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
