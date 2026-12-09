/**
 * AcademyTacaHints.test.ts — 學府支援卡點撥戰法 TACA_01～16（PROG-2-11324，接續 PROG-2-11259）
 *
 * 證明：候選不再因缺檔位或缺技能定義而被排除（可買清單非空）；買到會經 skill.grant 授予並扣點；
 * 免費自動學的 tier1 會被併入結業授予清單。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_TACTIC_TIER_TABLE,
    planGraduationTactics,
    purchaseTactic,
    withGraduationAutoTactic,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { academySeasonEndFor } from '../assets/scripts/core/systems/nurture/AcademyGraduateLedger';
import { createLedger } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { createDefaultSkillRegistry } from '../assets/scripts/core/systems/skill/SkillCatalog';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const TACA_IDS = Array.from({ length: 16 }, (_, i) => `TACA_${String(i + 1).padStart(2, '0')}`);

export function createAcademyTacaHintsSuite(): TestSuite {
    const suite = new TestSuite('AcademyTacaHints');

    suite.test('支援卡候選 TACA_01～16 都有檔位（不再落入 unclassified）', () => {
        const plan = planGraduationTactics(TACA_IDS, new Set(), ACADEMY_TACTIC_TIER_TABLE);
        assert.equals('', plan.unclassified.join(','), '16 張點撥戰法都要有檔位');
    });

    suite.test('可買清單非空：除了免費自動學的一個，其餘 TACA 都列為可購買', () => {
        const plan = planGraduationTactics(TACA_IDS, new Set(), ACADEMY_TACTIC_TIER_TABLE);
        assert.equals(true, plan.purchasable.length > 0, '可買清單不可為空');
        assert.equals(TACA_IDS.length - 1, plan.purchasable.length, '16 個候選扣掉自動學的一個，其餘都可買');
        assert.equals(false, plan.purchasable.some((o) => o.id === plan.autoLearned), '自動學的不在可買清單');
    });

    suite.test('每個 TACA 都有技能定義，授予時才認得（skill.grant 不會回 unknown）', () => {
        const registry = createDefaultSkillRegistry();
        const missing = TACA_IDS.filter((id) => !registry.has(id));
        assert.equals('', missing.join(','), '缺技能定義的 TACA id');
    });

    suite.test('tier1 免費自動學：第一個未學的 small 進授予清單，且不重複', () => {
        const plan = planGraduationTactics(TACA_IDS, new Set(), ACADEMY_TACTIC_TIER_TABLE);
        assert.equals('TACA_01', plan.autoLearned, '第一個 small 為 TACA_01');
        const granted = withGraduationAutoTactic(['TACA_05'], TACA_IDS, [], ACADEMY_TACTIC_TIER_TABLE);
        assert.equals('TACA_05,TACA_01', granted.join(','), '修業所學＋自動學的 tier1');
        const again = withGraduationAutoTactic(['TACA_01'], TACA_IDS, [], ACADEMY_TACTIC_TIER_TABLE);
        assert.equals('TACA_01', again.join(','), '自動學的已在清單中不重複');
    });

    suite.test('tier1 已學會時改學下一個 small，已學的不再自動發', () => {
        const granted = withGraduationAutoTactic([], TACA_IDS, ['TACA_01'], ACADEMY_TACTIC_TIER_TABLE);
        assert.equals('TACA_04', granted.join(','), 'TACA_01 已學，自動學改為 TACA_04');
    });

    suite.test('買到：經 skill.grant 授予、扣點、記為已學會', () => {
        const registry = createDefaultSkillRegistry();
        let general: GeneralConfig = {
            id: 'g1',
            learnedTactics: [],
            academyLedger: { points: createLedger(100), season: 1, purchasesThisSeason: 0, spentThisSeason: 0, hintCounts: {}, poolIds: ['TACA_02'] },
        } as unknown as GeneralConfig;
        const port = {
            find: () => general,
            replace: (g: GeneralConfig) => { general = g; },
            grant: async (_id: string, tacticId: string) => {
                if (registry.has(tacticId)) general = { ...general, learnedTactics: [...(general.learnedTactics ?? []), tacticId] } as GeneralConfig;
            },
            season: () => 1,
            persist: async () => {},
        };
        const deps = academySeasonEndFor(port, 'g1');
        const state = deps.state();
        const paid = purchaseTactic(state.ledger, 'medium', { purchasesThisSeason: 0, spentThisSeason: 0, hintLevel: 0 });
        assert.equals(true, paid.ok, '餘額足夠應可購買');
        return Promise.resolve(deps.commit({ tacticId: 'TACA_02', price: paid.price, ledger: paid.ok ? paid.ledger : state.ledger, purchasesThisSeason: 1, spentThisSeason: paid.price }))
            .then((ok) => {
                assert.equals(true, ok === true, '授予成功才回 true');
                assert.equals(true, (general.learnedTactics ?? []).includes('TACA_02'), '授予後持有 TACA_02');
                assert.equals(100 - paid.price, general.academyLedger?.points.balance, '扣點');
            });
    });

    suite.test('授予失敗（無技能定義）時不扣點、不記為已學會', () => {
        let general: GeneralConfig = {
            id: 'g2',
            learnedTactics: [],
            academyLedger: { points: createLedger(100), season: 1, purchasesThisSeason: 0, spentThisSeason: 0, hintCounts: {}, poolIds: ['TACA_99'] },
        } as unknown as GeneralConfig;
        const port = {
            find: () => general,
            replace: (g: GeneralConfig) => { general = g; },
            grant: async () => {},
            season: () => 1,
            persist: async () => {},
        };
        const deps = academySeasonEndFor(port, 'g2');
        const state = deps.state();
        const paid = purchaseTactic(state.ledger, 'medium', { purchasesThisSeason: 0, spentThisSeason: 0, hintLevel: 0 });
        return Promise.resolve(deps.commit({ tacticId: 'TACA_99', price: paid.price, ledger: paid.ok ? paid.ledger : state.ledger, purchasesThisSeason: 1, spentThisSeason: paid.price }))
            .then((ok) => {
                assert.equals(false, ok === true, '未授予不算成交');
                assert.equals(100, general.academyLedger?.points.balance, '未授予不扣點');
            });
    });

    return suite;
}
