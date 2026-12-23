/**
 * AcademyChildOugiPin.test.ts — 孩子結業期末加點與奧義的現況釘值（PROG-2-12508 奧義改版前置）
 *
 * 孩子武將由 BreedingSystem.createChild（正式結緣流程）建立，不手造。
 * 釘住：父母沒有技能資料時，新生子嗣沒有固有技能、沒有奧義欄位，傳承奧義格是空的；S／A／B 級在沒有專屬奧義時都不會送奧義。
 */
import { assert, TestSuite } from './TestRunner';
import { battleIntelligenceSlotsOf } from '../assets/scripts/core/systems/BattleRoster';
import { inheritChildSkills } from '../assets/scripts/core/systems/ChildSkillInheritance';
import type { GeneralConfig, GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createChild, type BreedingGeneral } from '../assets/scripts/core/systems/BreedingSystem';
import {
    applyFinalAllocToGeneral,
    applyOugiFallback,
    finalAllocStateFor,
} from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { applyInheritedOugi, inheritedOugiLine, pickInheritedOugi } from '../assets/scripts/core/systems/nurture/AcademyInheritedOugi';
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

    suite.test('createChild 產生的孩子：沒有固有技能、沒有奧義欄位，傳承奧義格是空的（父母都沒有技能資料）', () => {
        const kid = realChild() as unknown as Record<string, unknown>;
        assert.isTrue(kid.skillId === undefined);
        assert.isTrue(kid.ultimateSlots === undefined);
        assert.equals('[]', JSON.stringify(kid.inheritedUltimates));
        assert.isTrue(kid.tacticSlots === undefined);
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

    const par = (id: string, rarityTier: string, rebirthCount: number, n = 5): GeneralConfig => ({
        id, name: id, rarityTier, rebirthCount,
        ultimateSlots: Array.from({ length: n }, (_, i) => ({ slot: i + 1, ultimateId: `${id}-${i + 1}`, unlockReincarnation: i + 1, isExclusive: true })),
    } as unknown as GeneralConfig);
    const pickOf = (dad: GeneralConfig | undefined, mom: GeneralConfig | undefined, grade: 'S' | 'A' | 'B' = 'S', kid = realChild()) =>
        pickInheritedOugi(kid, grade, (id) => (id === 'dad' ? dad : id === 'mom' ? mom : undefined));

    suite.test('傳承：父母各有時取稀有度高的一方，即使另一方轉數較高', () => {
        assert.equals('mom-1', pickOf(par('dad', 'epic', 5), par('mom', 'legendary', 1))!.ultimateId);
        assert.equals('dad-1', pickOf(par('dad', 'legendary', 1), par('mom', 'epic', 5))!.ultimateId);
    });

    suite.test('傳承：同級取轉數要求較高的那招，父母對調結果相同；只傳父母已經開的', () => {
        assert.equals('mom-3', pickOf(par('dad', 'legendary', 2), par('mom', 'legendary', 3))!.ultimateId);
        assert.equals('dad-3', pickOf(par('dad', 'legendary', 3), par('mom', 'legendary', 2))!.ultimateId);
    });

    suite.test('傳承：父母都沒有、不在名冊、評級不到 A 都回 null（呼叫端改走固有技能）', () => {
        assert.equals(null, pickOf(par('dad', 'legendary', 5, 0), par('mom', 'epic', 5, 0)));
        assert.equals(null, pickOf(undefined, undefined));
        assert.equals(null, pickOf(par('dad', 'legendary', 5), undefined, 'B'));
        assert.equals('dad-5', pickOf(par('dad', 'legendary', 5), undefined, 'A')!.ultimateId);
    });

    suite.test('傳承：寫進 inheritedUltimates、不改原物件、同一次結業只傳一次；培育時已覺醒的那招改選下一招', () => {
        const kid = realChild() as GeneralConfig & { inheritedUltimates?: Array<{ ultimateId: string; level: number; sourceParentUid: string }> };
        const dad = par('dad', 'legendary', 2);
        const out = applyInheritedOugi(kid, pickOf(dad, undefined, 'S', kid)!) as typeof kid;
        assert.equals('dad-2', out.inheritedUltimates![0].ultimateId);
        assert.equals('dad', out.inheritedUltimates![0].sourceParentUid);
        assert.equals(1, out.inheritedUltimates![0].level);
        assert.equals(0, kid.inheritedUltimates!.length, '不改原物件');
        const restored = JSON.parse(JSON.stringify(out)) as GeneralConfig;
        assert.equals(null, pickOf(dad, undefined, 'S', restored));
        const awakened = { ...kid, inheritedUltimates: out.inheritedUltimates } as unknown as GeneralConfig;
        assert.equals('dad-1', pickOf(dad, undefined, 'S', awakened)!.ultimateId);
    });

    const tac = (id: string, skillId: string | undefined, ...ids: string[]): GeneralConfig => ({
        id, name: id, skillId, tacticSlots: ids.map((tacticId, i) => ({ slotId: `slot-${i + 1}`, tacticId, source: 'inborn' })),
    } as unknown as GeneralConfig);

    suite.test('出生技能：父母各給一招天生戰法，重複改拿母親下一招；固有技能先父後母；傳承奧義格是空的', () => {
        const kid = inheritChildSkills(tac('dad', undefined, 'a', 'b'), tac('mom', 'mom_skill', 'a', 'c'));
        assert.equals('a,c', kid.tacticSlots!.map((x) => x.tacticId).join(','));
        assert.isTrue(kid.tacticSlots!.every((x) => x.source === 'bloodline'));
        assert.equals('mom_skill', kid.skillId);
        assert.equals(0, kid.inheritedUltimates!.length);
        const none = inheritChildSkills(tac('dad', undefined), tac('mom', undefined));
        assert.isTrue(none.tacticSlots === undefined && !('skillId' in none));
    });

    suite.test('出戰戰法：孩子自己學會的排前面，父母給的只補空位，不超過智力槽上限', () => {
        const kid = { id: 'k', int: 100, learnedTactics: ['own_1'], ...inheritChildSkills(tac('dad', undefined, 'a'), tac('mom', undefined, 'c')) } as unknown as GeneralConfig;
        const slots = battleIntelligenceSlotsOf(kid);
        assert.equals('own_1', slots[0].tacticId);
        assert.isTrue(slots.length >= 2 && slots[1].tacticId === 'a');
        const dull = battleIntelligenceSlotsOf({ ...kid, int: 1 } as unknown as GeneralConfig);
        assert.isTrue(dull.length === 0 || dull[0].tacticId === 'own_1');
    });

    suite.test('傳承文字：缺語系用繁中後備，不露鍵名', () => {
        assert.equals('傳承貂蟬的奧義：閉月傾城', inheritedOugiLine('貂蟬', '閉月傾城', (k) => k));
    });

    return suite;
}
