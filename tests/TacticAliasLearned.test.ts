/** 同一招有兩個代號（培育 TAC_HASTE／戰法庫 tactic-insp-haste）：學過其一，另一個不可再賣、再給、再學 */
import { assert, TestSuite } from './TestRunner';
import { INSPIRED_TACTIC_MAP } from '../assets/scripts/core/systems/InspiredTacticMap';
import { learnTacticInto } from '../assets/scripts/core/systems/TacticLearning';
import { applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { planGraduationTactics, tacticBlockReason } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { createKnowledgeLedger, earnKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';
import type { MentorHoldingsButtonBinding } from '../assets/scripts/ui/core/MentorHoldingsController';

export function createTacticAliasLearnedSuite(): TestSuite {
    const suite = new TestSuite('TacticAliasLearned（同一招兩個代號只算學一次）');
    /** 培育結業用 TP 兌換靈感戰法 */
    const trained = () => learnTacticInto([], 'TAC_HASTE', 90, 999, 80).learned;

    suite.test('培育兌換後，學府結業不再把同一招當新戰法給', () => {
        const stats = { str: 50, int: 50, lea: 50, pol: 50, cha: 50 };
        const result = applyAcademyGraduation(
            { id: 'g1', name: '小曹', learnedTactics: trained() } as never,
            { graduated: true, childId: 'g1', stats, learnedTactics: ['tactic-insp-haste'], learnedTraits: [], chronicle: [] } as never,
        );
        assert.equals('', result.newTactics.join());
        assert.equals('TAC_HASTE', (result.general.learnedTactics ?? []).join());
    });
    suite.test('結業清單與買戰法判定：另一個代號算已學會', () => {
        const plan = planGraduationTactics(['tactic-insp-haste'], new Set(trained()));
        assert.equals(0, plan.purchasable.length + (plan.autoLearned ? 1 : 0));
        assert.equals('learned', tacticBlockReason('tactic-insp-haste', { learnedIds: trained() }));
        assert.equals(null, tacticBlockReason('tactic-insp-shield', { learnedIds: trained() }));
    });
    suite.test('結業後買戰法頁：培育學過的不上架，也買不到', async () => {
        const texts: Record<string, string> = {};
        let bindings: MentorHoldingsButtonBinding[] = [];
        const granted: string[] = [];
        const earned = earnKnowledge(createKnowledgeLedger(), 'course', 999);
        if (!earned.ok) throw new Error('入帳失敗');
        const ctrl = new AcademyGraduationController({
            mountHost: async (b) => {
                bindings = b;
                return { node: { active: true }, binder: { setTexts: (t: Record<string, string>) => { Object.assign(texts, t); }, setActives: () => undefined } };
            },
            graduate: async () => ({ general: { id: 'g1', name: '小曹', learnedTactics: trained() }, grade: 'A', statTotal: 0, newTactics: [], traits: [] }) as never,
            view: () => ({ tacticName: (id: string) => id }),
            toast: () => undefined,
            shop: {
                candidates: () => [{ id: 'tactic-insp-haste', tier: 'medium' as const, hintLevel: 0 }, { id: 'tactic-insp-shield', tier: 'medium' as const, hintLevel: 0 }],
                grantTactic: async (_g, id) => { granted.push(id); return true; },
                saveLedger: async () => undefined,
            },
        });
        await ctrl.mount();
        await ctrl.show('g1', { graduated: true, childId: 'g1', knowledgeLedger: earned.ledger, learnedTactics: [] } as never);
        assert.isTrue(texts.academyGradShopRow0.indexOf('tactic-insp-haste') < 0, texts.academyGradShopRow0);
        await bindings.find((b) => b.buttonId === 'btnAcademyGradBuy0')?.handler();
        assert.equals('tactic-insp-shield', granted.join());
    });
    suite.test('反向：學府學過的，培育不能再花 TP 學', () => {
        assert.equals('ALREADY_LEARNED', learnTacticInto(['tactic-insp-haste'], 'TAC_HASTE', 90, 999, 80).blocked);
    });
    suite.test('20 招、兩個方向都不會重複學', () => {
        const codes = Object.keys(INSPIRED_TACTIC_MAP);
        assert.equals(20, codes.length);
        const stats = { str: 50, int: 50, lea: 50, pol: 50, cha: 50 };
        for (const code of codes) {
            const lib = INSPIRED_TACTIC_MAP[code].libraryId;
            // 先兌換、後學府
            const first = learnTacticInto([], code, 90, 999, 80).learned;
            assert.equals('learned', tacticBlockReason(lib, { learnedIds: first }), code);
            assert.equals(0, planGraduationTactics([lib], new Set(first)).purchasable.length, code);
            const grad = applyAcademyGraduation(
                { id: 'g1', learnedTactics: first } as never,
                { graduated: true, childId: 'g1', stats, learnedTactics: [lib], learnedTraits: [], chronicle: [] } as never,
            );
            assert.equals(code, (grad.general.learnedTactics ?? []).join(), code);
            assert.equals('', grad.newTactics.join(), code);
            // 先學府、後兌換
            const after = learnTacticInto([lib], code, 90, 999, 80);
            assert.equals('ALREADY_LEARNED', after.blocked, code);
            assert.equals(lib, after.learned.join(), code);
        }
    });
    return suite;
}
