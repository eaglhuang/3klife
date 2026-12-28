import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { battleStatOf, percentStatOf } from '../assets/scripts/core/systems/StatLayers';
import { mergeAcademyRaw } from '../assets/scripts/core/systems/StatMerge';
import { statOf } from '../assets/scripts/core/systems/BreedingSystem';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { assert, TestSuite } from './TestRunner';

/** 培育只練武、學府全項有成長的結業生 */
const graduate = () => ({ id: 'kid', str: 230, int: 243, lea: 145, pol: 500, cha: 154, prowess: { str: 317, int: 7, lea: 112, pol: 7, cha: 0 }, graduationRating: 'C', academyGradSettled: true });
const KEYS = ['str', 'int', 'lea', 'pol', 'cha'] as const;

function withSearch<T>(search: string, run: () => T): T {
    const g = globalThis as { location?: { search: string } };
    const was = g.location;
    g.location = { search };
    setPreviewUrlSwitches(true);
    try { return run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

export function createStatMergeSuite(): TestSuite {
    const suite = new TestSuite('StatMerge');

    suite.test('逐項取高；沒有學府值就照培育值', () => {
        assert.equals(100, mergeAcademyRaw(4, 300, 3));
        assert.equals(150, mergeAcademyRaw(150, 300, 3));
        assert.equals(4, mergeAcademyRaw(4, undefined, 3));
    });

    suite.test('開關關著照舊；開著每項不低於原值、沒練的項目補回來；不改名冊、戰場外百分值不變', () => {
        const man = graduate();
        const before = JSON.stringify(man);
        const off = withSearch('', () => KEYS.map((k) => battleStatOf(man, k)!));
        const percentOff = withSearch('', () => KEYS.map((k) => percentStatOf(man, k)));
        const on = withSearch('?statMerge=1', () => KEYS.map((k) => battleStatOf(man, k)!));
        on.forEach((v, i) => assert.isTrue(v >= off[i], `${KEYS[i]} ${v} < ${off[i]}`));
        assert.isTrue(on[1] > off[1], '智力沒練，要讀到學府的');
        assert.equals(percentOff.join(), withSearch('?statMerge=1', () => KEYS.map((k) => percentStatOf(man, k))).join());
        assert.equals(before, JSON.stringify(man));
    });

    suite.test('還沒念完學府的培育生不合併', () => {
        const man = { ...graduate(), academyGradSettled: undefined };
        assert.equals(withSearch('', () => battleStatOf(man, 'int')), withSearch('?statMerge=1', () => battleStatOf(man, 'int')));
    });

    suite.test('遺傳：開著讀出生天賦；沒有天賦紀錄或沒開照舊', () => {
        const man = { ...graduate(), dualLayerStats: { int: { base: 56, current: 56 } } } as unknown as GeneralConfig;
        const off = withSearch('', () => statOf(man, 'int'));
        assert.equals(56, withSearch('?statMerge=1', () => statOf(man, 'int')));
        assert.isTrue(off !== 56);
        assert.equals(withSearch('', () => statOf(man, 'str')), withSearch('?statMerge=1', () => statOf(man, 'str')));
    });

    return suite;
}
