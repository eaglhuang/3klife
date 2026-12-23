import { formulaNewbornSource, type NewbornInput, type NewbornParent } from '../assets/scripts/shared/LifeNewborn';
import { LIFE_TRAITS } from '../assets/scripts/shared/LifeProfileCodec';
import { LIFE_BYTES_LIMIT, putRelation, readLifeProfile, updateLifeProfile, type LifeProfileState } from '../assets/scripts/shared/LifeProfileStore';
import { TestSuite, assert } from './TestRunner';

const WARRIOR: NewbornParent = { str: 98, int: 35, pol: 30, cha: 45, sociability: 80 };
const SCHOLAR: NewbornParent = { str: 30, int: 98, pol: 95, cha: 80, sociability: 30 };

const plan = (extra: Partial<NewbornInput> = {}) => formulaNewbornSource.plan({ childId: 'child-1', seed: 's', father: WARRIOR, mother: SCHOLAR, ...extra });

export function createLifeNewbornSuite(): TestSuite {
    const suite = new TestSuite('LifeNewborn');

    suite.test('同輸入同輸出；換孩子或種子結果不同', () => {
        const a = JSON.stringify(plan());
        assert.equals(a, JSON.stringify(plan()), '固定種子');
        assert.isTrue(a !== JSON.stringify(plan({ childId: 'child-2' })), '不同孩子');
        assert.isTrue(a !== JSON.stringify(plan({ seed: 't' })), '不同種子');
    });

    suite.test('父母不同，傾向跟著不同', () => {
        const martial = plan({ father: WARRIOR, mother: WARRIOR });
        const learned = plan({ father: SCHOLAR, mother: SCHOLAR });
        assert.isTrue(martial.innate.martial > learned.innate.martial, '武');
        assert.isTrue(learned.innate.study > martial.innate.study, '學');
        assert.isTrue(JSON.stringify(martial.likedPlaces) !== JSON.stringify(learned.likedPlaces), '喜好地點');
    });

    suite.test('個性約 40% 像父、40% 像母', () => {
        let father = 0;
        let mother = 0;
        for (let i = 0; i < 1000; i++) {
            const p = plan({ childId: `c${i}`, father: { persona: 'P_BOLD' }, mother: { persona: 'P_CALM' } }).persona;
            if (p === 'P_BOLD') father++;
            if (p === 'P_CALM') mother++;
        }
        // 自己那 20% 也可能抽到同一種
        assert.isTrue(father > 390 && father < 510, `父 ${father}`);
        assert.isTrue(mother > 390 && mother < 510, `母 ${mother}`);
    });

    suite.test('缺父母資料也算得出來且在範圍內', () => {
        const cases: Array<Partial<NewbornInput>> = [{ father: undefined }, { mother: undefined }, { father: undefined, mother: undefined }, { father: {}, mother: { str: NaN } }];
        for (const extra of cases) {
            const bio = plan(extra);
            assert.isTrue(LIFE_TRAITS.every((t) => Number.isInteger(bio.innate[t]) && Math.abs(bio.innate[t]) <= 25), '傾向');
            assert.isTrue(bio.sociability >= 0 && bio.sociability <= 100, '外向');
            assert.equals(3, bio.likedPlaces.length, '地點');
            assert.equals(2, bio.favorTraits.length, '傾向名');
        }
    });

    suite.test('算 300 位新生兒不寫存檔，深仇原樣保留、容量不增加', () => {
        const state: LifeProfileState = {};
        updateLifeProfile(state, 'father', 'fine', (p) => putRelation(p, { target: 'enemy', kind: 'grudge', strength: -100, cause: 'P', season: 1 }));
        const before = JSON.stringify(state);
        for (let i = 0; i < 300; i++) plan({ childId: `c${i}` });
        assert.equals(before, JSON.stringify(state), '存檔不動');
        assert.equals(-100, readLifeProfile(state, 'father')!.relations[0].strength, '深仇');
        assert.isTrue(JSON.stringify(state).length <= LIFE_BYTES_LIMIT, '容量');
    });

    return suite;
}
