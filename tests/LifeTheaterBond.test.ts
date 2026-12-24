/** LifeTheaterBond 測試 — 只照紀錄認親子／結義／師徒；查無資料不上場。 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { normalizeLifeTheaterData, pickTheater } from '../assets/scripts/core/life/LifeTheater';
import { adaptRelationSeeds } from '../assets/scripts/shared/HeroRelationSeeds';
import { theaterBondOf, theaterKillKin, type KinContext, type TheaterBondSource } from '../assets/scripts/shared/LifeProfileStore';

const ROOT = path.resolve(__dirname, '..');

function source(seedRows: unknown[], kin: Partial<KinContext> = {}, severed = false): TheaterBondSource {
    return {
        state: {},
        kin: { parentsOf: () => [], spouseOf: () => [], swornOf: () => [], bloodlineOf: () => '', ...kin },
        seeds: adaptRelationSeeds({ seeds: seedRows }, null),
        severed: () => severed,
    };
}

export function createLifeTheaterBondSuite(): TestSuite {
    const suite = new TestSuite('LifeTheaterBond');

    suite.test('沒有紀錄回 null', () => {
        assert.equals(theaterBondOf(source([]), 'a', 'b'), null);
        assert.isFalse(theaterKillKin(source([]), 'a', 'b'));
    });

    suite.test('親子、結義、師徒各照紀錄', () => {
        assert.equals(theaterBondOf(source([], { parentsOf: (id) => (id === 'b' ? ['a'] : []) }), 'a', 'b'), 'family');
        assert.equals(theaterBondOf(source([], { swornOf: (id) => (id === 'a' ? ['b'] : []) }), 'a', 'b'), 'oath');
        const mentor = source([{ fromId: 'b', toId: 'a', type: '師徒', baseIntensity: 60 }]);
        assert.equals(theaterBondOf(mentor, 'a', 'b'), 'mentor');
    });

    suite.test('割袍不算身分關係', () => {
        assert.equals(theaterBondOf(source([], { swornOf: () => ['b'] }, true), 'a', 'b'), null);
    });

    suite.test('15 齣身分短劇有紀錄才上場', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/life-theater-30.json'), 'utf8'));
        const list = normalizeLifeTheaterData(raw).filter((t) => t.relation === 'mentor' || t.relation === 'family' || t.relation === 'oath');
        assert.equals(list.length, 15);
        for (const t of list) {
            const ids = ['a', 'b', 'c'].slice(0, t.headcount.min);
            const others = (id: string): string[] => ids.filter((x) => x !== id);
            const src = t.relation === 'family' ? source([], { siblingsOf: others })
                : t.relation === 'oath' ? source([], { swornOf: others })
                    : source([{ fromId: 'a', toId: 'b', type: '師徒', baseIntensity: 60 }]);
            const input = (s: TheaterBondSource) => ({
                sceneId: t.sceneId, presentIds: ids, lordPresent: true, playedPairKeysToday: [],
                relationOf: (a: string, b: string) => theaterBondOf(s, a, b), killKinOf: (a: string, b: string) => theaterKillKin(s, a, b),
            });
            assert.isTrue(pickTheater([t], input(src)) !== null, t.id + ' 應上場');
            assert.isTrue(pickTheater([t], input(source([]))) === null, t.id + ' 無紀錄不上場');
        }
    });

    return suite;
}
