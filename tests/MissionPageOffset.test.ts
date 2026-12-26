/**
 * MissionPageOffset.test.ts - full pages stay centred whatever the parent's anchor is.
 */
import { pageOffsetInParent } from '../assets/scripts/ui/mission/MissionPageOffset';
import { assert, TestSuite } from './TestRunner';

export function createMissionPageOffsetSuite(): TestSuite {
    const suite = new TestSuite('MissionPageOffset');

    suite.test('centre anchor needs no move', () => {
        const at = pageOffsetInParent(1080, 1920, 0.5, 0.5);
        assert.equals(0, at.x);
        assert.equals(0, at.y);
    });

    suite.test('other anchors move the page to the parent centre, also after rotation', () => {
        const portrait = pageOffsetInParent(1080, 1920, 0, 0);
        assert.equals(540, portrait.x);
        assert.equals(960, portrait.y);
        const landscape = pageOffsetInParent(1920, 1080, 0, 1);
        assert.equals(960, landscape.x);
        assert.equals(-540, landscape.y);
    });

    suite.test('a missing anchor keeps the old position', () => {
        const at = pageOffsetInParent(1080, 1920, Number.NaN, Number.NaN);
        assert.equals(0, at.x);
        assert.equals(0, at.y);
    });

    return suite;
}
