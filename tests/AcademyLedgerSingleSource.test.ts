/**
 * AcademyLedgerSingleSource.test.ts — S13 學識點單一帳本（PROG-2-11495）：
 * 以 knowledgeLedger 為唯一來源；舊 academyPoints 唯讀轉接；舊檔一次性遷移；寫入不再動 academyPoints。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import {
    createKnowledgeLedger, earnKnowledge, migrateLegacyAcademyPoints, purchaseTacticWithKnowledge,
    readKnowledgeLedger, readSnapshotKnowledgeLedger, upgradeFacilityWithKnowledge,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { academySessionPointsFields } from '../assets/scripts/core/systems/nurture/AcademyPointsViewModel';
import { applyGoddessPrayerToSnapshot, type AcademyGoddessPrayerResult } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'ls', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 48,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
}

export function createAcademyLedgerSingleSourceSuite(): TestSuite {
    const suite = new TestSuite('AcademyLedgerSingleSource (S13 單一帳本)');

    suite.test('新入學：只建統一帳本（20 點），不再寫舊 academyPoints，並標記已遷移', () => {
        const s = fresh();
        assert.equals(20, readSnapshotKnowledgeLedger(s).balance);
        assert.equals(20, s.knowledgeLedger?.earned);
        assert.isTrue(s.academyPoints === undefined, '新局不寫舊欄位');
        assert.isTrue(s.academyPointsMigrated === true);
    });

    suite.test('引擎入帳：訓練後只增加統一帳本，舊欄位不被改動', () => {
        const legacy = { balance: 7, earned: 7, spent: 0 };
        const s = { ...fresh(), academyPoints: legacy };
        const next = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'int' });
        assert.isTrue(readSnapshotKnowledgeLedger(next).balance > 20, '帳本增加');
        assert.equals(7, next.academyPoints?.balance, '舊欄位原封不動');
        assert.equals(7, next.academyPoints?.earned);
    });

    suite.test('祈禱溢出走帳本（course 明細），舊欄位不動', () => {
        const s = fresh();
        const r = { year: 1, overflowPoints: 6, statsAfter: s.stats, perStat: Object.fromEntries(Object.entries(s.stats).map(([k, v]) => [k, { before: v }])), achievements: [] } as unknown as AcademyGoddessPrayerResult;
        const next = applyGoddessPrayerToSnapshot(s, r);
        assert.equals(26, readSnapshotKnowledgeLedger(next).balance);
        const last = next.knowledgeLedger!.entries[next.knowledgeLedger!.entries.length - 1];
        assert.equals('course', last.category);
        assert.isTrue(next.academyPoints === undefined);
    });

    suite.test('買戰法與升學堂：從畫面讀到的餘額與扣款後一致（單帳本）', () => {
        const s = fresh();
        const l0 = readSnapshotKnowledgeLedger(s);
        const bought = purchaseTacticWithKnowledge(l0, 'T1', 'small', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(bought.ok);
        if (!bought.ok) return;
        const after = { ...s, knowledgeLedger: bought.ledger };
        assert.equals(l0.balance - bought.price, academySessionPointsFields(after).pointsBalance);
        const up = upgradeFacilityWithKnowledge(earnKnowledge(bought.ledger, 'course', 500).ledger, 0, 'lib');
        assert.isTrue(up.ok);
    });

    suite.test('舊檔遷移：只有 academyPoints 的存檔讀入時轉成帳本期初餘額，只轉一次', () => {
        const old = { ...fresh(), academyPoints: { balance: 14, earned: 20, spent: 6 } } as AcademyStateSnapshot;
        delete old.knowledgeLedger;
        delete old.academyPointsMigrated;
        const once = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(old)));
        assert.equals(14, once.knowledgeLedger?.balance);
        assert.equals(20, once.knowledgeLedger?.earned);
        assert.equals(6, once.knowledgeLedger?.spent);
        assert.isTrue(once.academyPointsMigrated === true);
        // 轉完後花掉 5 點，再讀一次：不可再從舊欄位重轉（防回彈）
        const spent = { ...once, knowledgeLedger: { ...once.knowledgeLedger!, balance: 9, spent: 11, entries: [] } };
        const twice = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(spent)));
        assert.equals(9, twice.knowledgeLedger?.balance, '不重轉');
    });

    suite.test('舊檔遷移：已有合格帳本時以帳本為準；帳本壞掉且未遷移時退回舊點數', () => {
        const both = { ...fresh(), academyPoints: { balance: 99, earned: 99, spent: 0 } } as AcademyStateSnapshot;
        delete both.academyPointsMigrated;
        const m = migrateLegacyAcademyPoints(both);
        assert.equals(20, m.knowledgeLedger?.balance);
        assert.isTrue(m.academyPointsMigrated === true);
        const broken = { ...fresh(), knowledgeLedger: { balance: 9, earned: 1, spent: 0 }, academyPoints: { balance: 4, earned: 4, spent: 0 } } as unknown as AcademyStateSnapshot;
        delete broken.academyPointsMigrated;
        const n = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(broken)));
        assert.equals(4, n.knowledgeLedger?.balance);
    });

    suite.test('舊檔完全沒有點數欄位：不補點、不報錯', () => {
        const old = fresh();
        delete old.knowledgeLedger;
        delete old.academyPointsMigrated;
        const n = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(old)));
        assert.equals(0, readSnapshotKnowledgeLedger(n).balance);
    });

    suite.test('L3：帳本 balance 不等於 earned−spent 時保留 earned−spent，不歸零', () => {
        const l = readKnowledgeLedger({ balance: 99, earned: 30, spent: 10, entries: [] });
        assert.equals(20, l.balance);
        assert.equals(30, l.earned);
        assert.equals(10, l.spent);
        assert.equals(0, readKnowledgeLedger({ balance: 1, earned: 2, spent: 5 }).balance, 'spent 大於 earned 無法還原，回空帳本');
        assert.equals(0, createKnowledgeLedger().balance);
    });

    return suite;
}
