/**
 * AcademyChildOugiPin.test.ts — 孩子結業期末加點與奧義的現況釘值（PROG-2-12508 奧義改版前置）
 *
 * 孩子武將由 BreedingSystem.createChild（正式結緣流程）建立，不手造。
 * 釘住：新生子嗣沒有固有技能、沒有奧義欄位；S／A／B 級在沒有專屬奧義時都不會送奧義。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig, GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createChild, type BreedingGeneral } from '../assets/scripts/core/systems/BreedingSystem';
import {
    applyFinalAllocToGeneral,
    applyOugiFallback,
    finalAllocStateFor,
} from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { createKnowledgeLedger, earnKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';

function parent(id: string, gender: string): Record<string, unknown> {
    return {
        id, name: id, faction: 'shu', gender, age: 40, ep: 90, role: 'Combat', vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40, hp: 1000, genes: [],
    };
}

/** 正式結緣：createChild 產生孩子（父母為最小欄位，足以跑完整個 createChild） */
export function realChild(): GeneralConfig {
    const child = createChild({
        id: 'kid', father: parent('dad', '男') as unknown as BreedingGeneral, mother: parent('mom', '女') as unknown as BreedingGeneral,
        ep: { ep: 80 } as never, factors: [], pedigree: {} as never, random: () => 0.5, diversity: 1,
    } as never);
    const ledger = earnKnowledge(createKnowledgeLedger(), 'course', 10);
    if (!ledger.ok) throw new Error('ledger');
    return { ...child, academyKnowledgeLedger: ledger.ledger } as unknown as GeneralConfig;
}

export function createAcademyChildOugiPinSuite(): TestSuite {
    const suite = new TestSuite('AcademyChildOugiPin (孩子結業奧義現況)');

    suite.test('createChild 產生的孩子：沒有固有技能、沒有奧義欄位、沒有 inheritedUltimates', () => {
        const kid = realChild() as unknown as Record<string, unknown>;
        assert.isTrue(kid.skillId === undefined);
        assert.isTrue(kid.ultimateSlots === undefined);
        assert.isTrue(kid.inheritedUltimates === undefined);
        assert.isTrue(kid.rebirthCount === undefined);
    });

    suite.test('S／A／B 級、沒有固有與專屬奧義：加點照樣套用，奧義不送', () => {
        for (const grade of ['S', 'A', 'B'] as const) {
            const kid = realChild();
            const out = applyFinalAllocToGeneral(kid, finalAllocStateFor(kid), grade);
            assert.equals(false, out.ougi.unlocked);
            assert.equals(grade === 'B' ? 'grade_too_low' : 'no_skill', out.ougi.reason);
            assert.equals(false, out.ougiApplied);
            assert.equals(null, out.innateUpgradeSkillId);
            assert.isTrue(out.general.ultimateSlots === undefined);
            assert.equals(false, applyOugiFallback(out.general).applied);
        }
    });

    suite.test('改版前現況（已在 A 段釘住）：舊版 S 級會無視轉數直接解鎖專屬格；改版後預設不送（未接線）', () => {
        const slots: GeneralUltimateSlotConfig[] = [
            { slot: 1, ultimateId: 'ex_1', unlockReincarnation: 3, isExclusive: true },
        ];
        const kid = { ...realChild(), rebirthCount: 1, ultimateSlots: slots } as unknown as GeneralConfig;
        const out = applyFinalAllocToGeneral(kid, finalAllocStateFor(kid), 'S');
        assert.equals('exclusive_skill', out.ougi.kind);
        assert.equals(false, out.ougiApplied);
        assert.isTrue(out.general.ultimateSlots![0].isUnlocked === undefined);
    });

    return suite;
}
