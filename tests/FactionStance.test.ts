/**
 * FactionStance.test.ts — 勢力關係判定與色票常數（PROG-2-12576）
 */
import { TestSuite, assert } from './TestRunner';
import type { RelationTier } from '../assets/scripts/core/systems/RivalNations';
import { stanceFromRelationTier, stanceOfGeneral } from '../assets/scripts/core/faction/FactionStance';
import { PLATE_COLORS, resolvePlateColor } from '../assets/scripts/shared/presentation/FactionPlateColor';

export function createFactionStanceSuite(): TestSuite {
    const suite = new TestSuite('FactionStance (勢力關係判定與色票 PROG-2-12576)');
    suite.test('關係階級映射為色票立場', () => {
        const tiers: RelationTier[] = ['ally', 'friendly', 'neutral', 'cold', 'hostile', 'nemesis'];
        assert.equals('ally,ally,neutral,neutral,hostile,hostile', tiers.map(stanceFromRelationTier).join(','));
    });
    suite.test('同國為 self；異國依階級；查不到為 neutral', () => {
        const table: Record<string, RelationTier> = { wei: 'ally', wu: 'hostile' };
        const lookup = (id: string): RelationTier | undefined => table[id];
        assert.equals('self', stanceOfGeneral('shu', 'shu', lookup));
        assert.equals('ally', stanceOfGeneral('wei', 'shu', lookup));
        assert.equals('hostile', stanceOfGeneral('wu', 'shu', lookup));
        assert.equals('neutral', stanceOfGeneral('jin', 'shu', lookup));
    });
    suite.test('四色常數 alpha 為 255 且互異，resolvePlateColor 取值一致', () => {
        const colors = Object.values(PLATE_COLORS);
        assert.equals('255,255,255,255', colors.map((c) => c.a).join(','));
        const keys = new Set(colors.map((c) => `${c.r},${c.g},${c.b}`));
        assert.equals(4, keys.size);
        assert.equals(PLATE_COLORS.hostile.r, resolvePlateColor('hostile').r);
    });
    return suite;
}
