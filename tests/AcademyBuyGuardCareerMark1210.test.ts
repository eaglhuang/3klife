/**
 * AcademyBuyGuardCareerMark1210.test.ts — 12/10 派工 buyguard 兩件：
 * 1) 學識點買戰法（purchaseTacticWithKnowledge）與結業版共用同一個身分檢查：擋奧義與已學會，不扣點。
 * 2) careerMark 去重：同 id 只留最高星級；同星級留先出現的那筆。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    ACADEMY_TACTIC_TIER_TABLE,
    purchaseTacticFromKnowledge,
    tacticBlockReason,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import {
    createKnowledgeLedger,
    earnKnowledge,
    purchaseTacticWithKnowledge,
    type AcademyKnowledgeLedger,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { applyAcademyGraduation, dedupeCareerMarks } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { ACADEMY_YEARS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';

function fundedLedger(points: number): AcademyKnowledgeLedger {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('earn failed');
    return r.ledger;
}

const CTX = { purchasesThisSeason: 0, spentThisSeason: 0 };

export function createAcademyBuyGuardCareerMark1210Suite(): TestSuite {
    const suite = new TestSuite('AcademyBuyGuardCareerMark1210 (買戰法身分檢查共用＋careerMark 去重)');

    suite.test('學識點買戰法擋奧義：不扣點、帳本原物件不變，原因為 secret', () => {
        const secretId = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
        assert.isTrue(typeof secretId === 'string', '靜態表要有奧義 id');
        const ledger = fundedLedger(999);
        const r = purchaseTacticWithKnowledge(ledger, secretId, 'small', { ...CTX });
        assert.isTrue(!r.ok && r.reason === 'secret', '奧義應擋下');
        assert.isTrue(r.ledger === ledger, '帳本原物件不變');
    });

    suite.test('學識點買戰法擋已學會：不扣點，原因為 learned', () => {
        const ledger = fundedLedger(999);
        const r = purchaseTacticWithKnowledge(ledger, 'T-HAVE', 'small', { ...CTX, learnedIds: ['T-HAVE'] });
        assert.isTrue(!r.ok && r.reason === 'learned', '已學會應擋下');
        assert.isTrue(r.ledger === ledger, '帳本原物件不變');
    });

    suite.test('學識點買戰法與結業版共用同一身分檢查：同輸入回同一原因', () => {
        const secretId = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
        assert.equals('secret', tacticBlockReason(secretId, {}) ?? '');
        assert.equals('learned', tacticBlockReason('T-HAVE', { learnedIds: ['T-HAVE'] }) ?? '');
        assert.equals(null, tacticBlockReason('T-FREE', { learnedIds: ['T-HAVE'] }));
        const graduation = purchaseTacticFromKnowledge(fundedLedger(999), 'T-HAVE', 'small', { ...CTX, learnedIds: ['T-HAVE'] });
        const ledgerSide = purchaseTacticWithKnowledge(fundedLedger(999), 'T-HAVE', 'small', { ...CTX, learnedIds: ['T-HAVE'] });
        assert.equals(graduation.ok ? 'ok' : graduation.reason, ledgerSide.ok ? 'ok' : ledgerSide.reason);
    });

    suite.test('學識點買戰法一般情況仍可買（不被誤擋）', () => {
        const r = purchaseTacticWithKnowledge(fundedLedger(999), 'T-FREE', 'small', { ...CTX });
        assert.isTrue(r.ok, '未學會的一般戰法應可買');
    });

    suite.test('careerMark 去重：同 id 只留最高星級', () => {
        const out = dedupeCareerMarks([{ id: 'M', stars: 1 }, { id: 'N', stars: 2 }, { id: 'M', stars: 3 }]);
        assert.equals('N:2,M:3', out.map((m) => `${m.id}:${m.stars}`).join(','));
    });

    suite.test('careerMark 去重：同星級留先出現的那筆', () => {
        const out = dedupeCareerMarks([{ id: 'M', stars: 2 }, { id: 'M', stars: 2 }]);
        assert.equals(1, out.length);
        assert.equals(2, out[0].stars);
    });

    suite.test('careerMark 去重：不改傳入陣列', () => {
        const input = [{ id: 'M', stars: 1 as const }, { id: 'M', stars: 3 as const }];
        dedupeCareerMarks(input);
        assert.equals(2, input.length);
    });

    suite.test('結業寫回：既有同 id 低星級，新結業更高星級 → 只剩一筆且為高星級', () => {
        const child = { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [], careerMarks: [{ id: 'MARK_X', stars: 1 }] } as unknown as GeneralConfig;
        const base = createAcademySnapshot({
            worldSeed: 'buyguard-1210', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN,
            admissionTurn: 1, initialStats: { str: 150, lea: 150, int: 150, pol: 150, cha: 150 }, controlMode: AcademyControlMode.MANUAL,
        });
        let t = base;
        for (let i = 0; i < 6; i++) t = tallyYearTrain(t, 'str');
        t = tallyYearRing(t, 'str');
        const snapshot: AcademyStateSnapshot = {
            ...t, graduated: true, learnedTactics: [], learnedTraits: [],
            graduatedCareerMark: { id: 'MARK_X', stars: 3 },
        } as AcademyStateSnapshot;
        const r = applyAcademyGraduation(child, snapshot);
        const marks = (r.general.careerMarks ?? []).filter((m) => m.id === 'MARK_X');
        assert.equals(1, marks.length);
        assert.equals(3, marks[0].stars);
    });

    return suite;
}
