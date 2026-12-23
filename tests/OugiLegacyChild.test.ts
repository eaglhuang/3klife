/**
 * OugiLegacyChild.test.ts — 舊存檔孩子戰力不變＋學府送奧義重演一致（PROG-2-12508）
 *
 * 1. 沒有 inheritedUltimates 欄位的舊孩子：併入傳承奧義後奧義欄位不變、戰場選招不變、出征提示不變。
 * 2. 同樣的武將、同樣的評級與送法跑兩次，結果逐欄位一致（送奧義不擲骰，伺服器重演才對得上）。
 */
import { assert, TestSuite } from './TestRunner';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GeneralUnit, type GeneralConfig, type GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import { resolveUltimateChoices } from '../assets/scripts/core/systems/UltimateChoice';
import { withInheritedUltimates, grantNextExclusiveUltimate } from '../assets/scripts/core/systems/UltimateSlotUnlock';
import { applyFinalAllocToGeneral, finalAllocStateFor } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { createKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { sortieSkillHintOf } from '../assets/scripts/ui/core/SortieSkillHint';

const slots = (): GeneralUltimateSlotConfig[] => [1, 2, 3].map((n) => ({ slot: n, ultimateId: `ex_${n}`, unlockReincarnation: n, isExclusive: true }));

function legacyKid(): GeneralConfig {
    // 舊存檔：沒有 inheritedUltimates 欄位
    return {
        id: 'kid', name: 'kid', faction: Faction.Player, hp: 100, maxSp: 100, skillId: 'p', str: 50, lea: 40, int: 30, pol: 20, cha: 10,
        rebirthCount: 2, ultimateSlots: slots(), academyKnowledgeLedger: createKnowledgeLedger(),
    } as unknown as GeneralConfig;
}

export function createOugiLegacyChildSuite(): TestSuite {
    const suite = new TestSuite('OugiLegacyChild (舊存檔孩子戰力不變／送奧義重演一致)');

    suite.test('舊孩子沒有傳承欄位：併入後奧義欄位逐項相同、不寫回', () => {
        const kid = legacyKid();
        const before = JSON.stringify(kid);
        assert.equals(JSON.stringify(kid.ultimateSlots), JSON.stringify(withInheritedUltimates(kid.ultimateSlots, undefined)));
        assert.equals(JSON.stringify(kid.ultimateSlots), JSON.stringify(withInheritedUltimates(kid.ultimateSlots, [])));
        assert.equals(before, JSON.stringify(kid), '輸入不被改');
    });

    suite.test('舊孩子的戰場選招與出征提示，和補上空傳承欄位的同一個孩子相同', () => {
        const legacy = legacyKid();
        const withEmpty = { ...legacyKid(), inheritedUltimates: [] } as unknown as GeneralConfig;
        const defs = new Map([['ex_1', { battleSkillId: 's1' }], ['ex_2', { battleSkillId: 's2' }], ['ex_3', { battleSkillId: 's3' }]]);
        const pick = (g: GeneralConfig) => resolveUltimateChoices(new GeneralUnit(g), defs, 'generic').map((c) => `${c.skillId}:${c.ultimateId}`).join(',');
        assert.equals(pick(withEmpty), pick(legacy));
        assert.equals(sortieSkillHintOf(withEmpty).ultimateIds.join(','), sortieSkillHintOf(legacy).ultimateIds.join(','));
    });

    suite.test('重演一致：同樣的孩子與評級送兩次，結果逐欄位相同', () => {
        const run = () => applyFinalAllocToGeneral(legacyKid(), finalAllocStateFor(legacyKid()), 'S', grantNextExclusiveUltimate);
        const a = run();
        const b = run();
        assert.equals(JSON.stringify(a.general), JSON.stringify(b.general));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    return suite;
}
