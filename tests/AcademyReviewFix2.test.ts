/**
 * AcademyReviewFix2.test.ts — 12/10 學府程式碼審查 M3 與低優先項目的回歸測試：
 * 期中未達標單一判斷、師恩設定一致、舊存檔不補駐院名師、學識點轉接讀取、存檔旗標正規化、折扣 NaN。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import { academyCourseRoster } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { isAcademyMidtermMissed, createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_MENTOR_GRATITUDE_CONFIG, readMentorGratitude } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import { createKnowledgeLedger, earnKnowledge, readSnapshotKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { previewSeasonPrice } from '../assets/scripts/core/systems/nurture/AcademySkillBuyEntry';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: 'rf2', clanUuid: 'clan-xun', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = [{ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === 'guo-jia')!, initialBond: 0 }];
    return assignYingchuanMentors(base, defs);
}

export function createAcademyReviewFix2Suite(): TestSuite {
    const suite = new TestSuite('AcademyReviewFix2 (12/10 審查回歸)');

    suite.test('M3：期中達標但先祖傳承沒觸發，不算期中未達標', () => {
        const s = fresh();
        s.midtermMissed = false;
        s.ancestralInheritHistory = [{ turn: 12, triggered: false } as never];
        assert.isFalse(isAcademyMidtermMissed(s), 'midtermMissed=false 時以旗標為準');
    });

    suite.test('M3：期中未達標但先祖傳承有觸發，仍算未達標', () => {
        const s = fresh();
        s.midtermMissed = true;
        s.ancestralInheritHistory = [{ turn: 12, triggered: true } as never];
        assert.isTrue(isAcademyMidtermMissed(s), 'midtermMissed=true 時以旗標為準');
    });

    suite.test('M3：舊存檔沒有旗標，改看編年紀錄的「期中未達標」', () => {
        const s = fresh();
        delete s.midtermMissed;
        assert.isFalse(isAcademyMidtermMissed(s), '沒旗標也沒紀錄＝達標');
        s.chronicles.push({ turn: 12, title: '期中未達標', description: '舊檔', highlightScore: 0 });
        assert.isTrue(isAcademyMidtermMissed(s), '舊檔有未達標紀錄＝未達標');
    });

    suite.test('L1：師恩各級加成不高於上限；0 級存檔不能帶加成', () => {
        for (const rule of ACADEMY_MENTOR_GRATITUDE_CONFIG.levels) {
            assert.isTrue(rule.bonusPct <= ACADEMY_MENTOR_GRATITUDE_CONFIG.bonusCapPct, `${rule.level} 級加成 ${rule.bonusPct} 高於上限`);
        }
        const tampered = readMentorGratitude({ level: 0, totalPoints: 0, bonusPct: 6, entries: [] });
        assert.equals(0, tampered!.bonusPct);
        const one = readMentorGratitude({ level: 1, totalPoints: 120, bonusPct: 6, entries: [] });
        assert.equals(ACADEMY_MENTOR_GRATITUDE_CONFIG.levels.find((r) => r.level === 1)!.bonusPct, one!.bonusPct);
    });

    suite.test('L2：新局有駐院名師；進行到一半且沒有 courseResidentBonds 的舊檔不補', () => {
        const s = fresh();
        assert.isTrue(academyCourseRoster(s).some((m) => m.resident), '新局補駐院名師');
        const legacy: AcademyStateSnapshot = { ...s, currentTurn: 5 };
        delete legacy.courseResidentBonds;
        assert.isFalse(academyCourseRoster(legacy).some((m) => m.resident), '舊檔進度中不補駐院名師');
        const legacyT1: AcademyStateSnapshot = { ...s, currentTurn: 1 };
        delete legacyT1.courseResidentBonds;
        assert.isTrue(academyCourseRoster(legacyT1).some((m) => m.resident), '第 1 回合視為新局');
    });

    suite.test('L3：轉接讀取優先用統一帳本，壞掉或缺值退回舊 academyPoints', () => {
        const ledger = earnKnowledge(createKnowledgeLedger(), 'course', 30).ledger;
        const both = readSnapshotKnowledgeLedger({ knowledgeLedger: ledger, academyPoints: { balance: 5, earned: 5, spent: 0 } });
        assert.equals(30, both.balance, '有統一帳本以它為準');
        const legacyOnly = readSnapshotKnowledgeLedger({ academyPoints: { balance: 7, earned: 10, spent: 3 } });
        assert.equals(7, legacyOnly.balance);
        assert.equals(10, legacyOnly.earned);
        const broken = readSnapshotKnowledgeLedger({ knowledgeLedger: { balance: 9, earned: 1, spent: 0 }, academyPoints: { balance: 4, earned: 4, spent: 0 } });
        assert.equals(4, broken.balance, '帳本壞掉退回舊點數');
        assert.equals(0, readSnapshotKnowledgeLedger({}).balance, '都沒有回空帳本');
    });

    suite.test('L4：存檔正規化處理字串旗標、壞帳本與壞師恩', () => {
        const s = fresh() as unknown as Record<string, unknown>;
        s.midtermMissed = 'false';
        s.knowledgeLedger = { balance: 9, earned: 1, spent: 0 };
        s.mentorGratitude = 'bad';
        s.injury = { kind: 'sprain', turnsLeft: -3 };
        const n = normalizeAcademySnapshotP2(s as never) as unknown as AcademyStateSnapshot;
        assert.isTrue(n.midtermMissed === false, '字串 false 轉成布林 false');
        assert.isTrue(n.knowledgeLedger === undefined, '壞帳本丟掉');
        assert.isTrue(n.mentorGratitude === undefined, '壞師恩丟掉');
        assert.equals('none', n.injury!.kind);
        const t = normalizeAcademySnapshotP2({ ...fresh(), midtermMissed: 'true' } as never) as unknown as AcademyStateSnapshot;
        assert.isTrue(t.midtermMissed === true);
        const u = normalizeAcademySnapshotP2({ ...fresh(), midtermMissed: 'oops' } as never) as unknown as AcademyStateSnapshot;
        assert.isTrue(u.midtermMissed === undefined, '無法辨識的值丟掉，視為達標');
    });

    suite.test('L4：折扣為 NaN 時預覽價不變成 NaN', () => {
        assert.equals(100, previewSeasonPrice(100, Number.NaN));
        assert.equals(80, previewSeasonPrice(100, 20));
    });

    return suite;
}
