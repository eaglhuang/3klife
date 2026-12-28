/** 提親、婚配、情話與情書一律滿 18，門檻只有 AgeGate 一個（使用者 2026-12-28 裁定） */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { ADULT_ONLY_AGE } from '../assets/scripts/shared/rules/AgeGate';
import { BREEDING_MIN_AGE, checkBreedingEligibility } from '../assets/scripts/core/systems/BreedingSystem';
import { JOB_CHANGE_MIN_AGE } from '../assets/scripts/core/systems/JobChange';
import { LIFE_BONDS_CONFIG } from '../assets/scripts/core/life/LifeBonds';
import { BOND_STAGES_CONFIG } from '../assets/scripts/core/life/LifeBondStages';
import { DUO100_ROMANCE_MIN_AGE } from '../assets/scripts/core/life/LifeDuo100';
import { LIFE_SPOUSE_ADULT_AGE } from '../assets/scripts/core/life/MilestonePick';
import { DEFAULT_THROW_CONFIG } from '../assets/scripts/core/life/throw/LifeThrow';

export function createMarriageAge18Suite(): TestSuite {
    const suite = new TestSuite('MarriageAge18');

    suite.test('所有婚戀門檻都等於共用的滿 18', () => {
        assert.equals(18, ADULT_ONLY_AGE);
        for (const age of [BREEDING_MIN_AGE, LIFE_BONDS_CONFIG.marriageMinAge, BOND_STAGES_CONFIG.romanceMinAge,
            DUO100_ROMANCE_MIN_AGE, LIFE_SPOUSE_ADULT_AGE, DEFAULT_THROW_CONFIG.limits.romanceMinAge]) {
            assert.equals(ADULT_ONLY_AGE, age);
        }
    });

    suite.test('滿 18 可結緣；17 歲、沒有年齡都擋下，任一方不足都不行', () => {
        const reasons = (father?: number, mother?: number): string => checkBreedingEligibility(
            { id: 'f', name: 'f', gender: '男', age: father } as never, { id: 'm', name: 'm', gender: '女', age: mother } as never,
        ).reasons.filter((r) => /underage/.test(r)).join(',');
        assert.equals('', reasons(18, 18));
        assert.equals('father-underage', reasons(17, 18));
        assert.equals('mother-underage', reasons(18, 17));
        assert.equals('father-underage,mother-underage', reasons(undefined, undefined));
    });

    suite.test('資料檔不得再各自放婚戀年齡', () => {
        for (const name of ['life-bonds', 'life-bond-stages', 'life-throw-events']) {
            const text = readFileSync(join(__dirname, `../assets/resources/data/${name}.json`), 'utf8');
            assert.isFalse(/"(romance|marriage)MinAge"/.test(text), name);
        }
    });

    suite.test('20 歲成人禮轉職不跟著改', () => { assert.equals(20, JOB_CHANGE_MIN_AGE); });

    return suite;
}
