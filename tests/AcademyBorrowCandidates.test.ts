/**
 * AcademyBorrowCandidates.test.ts — 學府借好友武將當支援卡：候選清單與編組驗證（教官系統（支援卡）§L-4）headless 測試
 *
 * Unity 對照：EditMode 測試，逐條驗候選清單（可借判定、排序、上限）與編組驗證（重複武將、空位數）的純函式行為。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    createEmptyAcademyBorrowLedger,
    commitBorrow,
    normalizeAcademyBorrowRules,
    type AcademyBorrowLedger,
    type AcademyBorrowRules,
    type BorrowableGeneralSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import {
    listBorrowCandidates,
    normalizeAcademyBorrowGroupRules,
    validateAcademyEnrollGroup,
    type AcademyBorrowGroupRules,
} from '../assets/scripts/core/systems/nurture/AcademyBorrowCandidates';

const RULES_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'academy-borrow-rules.json');
const RAW_JSON: unknown = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
const JSON_RULES: AcademyBorrowRules = normalizeAcademyBorrowRules(RAW_JSON);
const JSON_GROUP_RULES: AcademyBorrowGroupRules = normalizeAcademyBorrowGroupRules(RAW_JSON);

const ME = 'P_ME';

function snap(ownerId: string, generalId: string, bond: number, name = `借-${generalId}`): BorrowableGeneralSnapshot {
    return { ownerId, generalId, displayName: name, bond };
}

export function createAcademyBorrowCandidatesSuite(): TestSuite {
    const suite = new TestSuite('AcademyBorrowCandidates');

    // ---------- 規則檔 ----------

    suite.test('群組規則從同一份 academy-borrow-rules.json 讀入，缺欄位退回預設（建議值待 PM 校準）', () => {
        assert.equals(20, JSON_GROUP_RULES.candidateListLimit);
        assert.equals(0, JSON_GROUP_RULES.minOwnFilledSlots);
        assert.equals(1, JSON_GROUP_RULES.maxBorrowedSlots);
        const fallback = normalizeAcademyBorrowGroupRules({});
        assert.equals(20, fallback.candidateListLimit);
        assert.equals(0, fallback.minOwnFilledSlots);
        assert.equals(1, fallback.maxBorrowedSlots);
        const bad = normalizeAcademyBorrowGroupRules({ candidateListLimit: 'x', minOwnFilledSlots: -3 });
        assert.equals(20, bad.candidateListLimit);
        assert.equals(0, bad.minOwnFilledSlots);
    });

    // ---------- 候選清單 ----------

    suite.test('候選清單：排除自己的武將與不合法快照，其餘都列出', () => {
        const list = listBorrowCandidates(
            [snap(ME, 'G_SELF', 3), snap('', 'G_NOOWNER', 2), snap('P_A', 'G_A', 2), snap('P_B', '', 1)],
            createEmptyAcademyBorrowLedger(), JSON_RULES, JSON_GROUP_RULES, ME, 0,
        );
        assert.equals(1, list.length);
        assert.equals('G_A', list[0].generalId);
        assert.isTrue(list[0].canBorrow);
        assert.equals(null, list[0].blocked);
    });

    suite.test('候選羈絆依 bondCap 夾限，cardKey 為 borrowed:<ownerId>:<generalId>', () => {
        const list = listBorrowCandidates([snap('P_A', 'G_A', 9)], createEmptyAcademyBorrowLedger(), JSON_RULES, JSON_GROUP_RULES, ME, 0);
        assert.equals(JSON_RULES.bondCap, list[0].bond);
        assert.equals('borrowed:P_A:G_A', list[0].cardKey);
    });

    suite.test('同一原主同一武將只列一次（保留第一筆）', () => {
        const list = listBorrowCandidates(
            [snap('P_A', 'G_A', 1, '第一'), snap('P_A', 'G_A', 2, '第二')],
            createEmptyAcademyBorrowLedger(), JSON_RULES, JSON_GROUP_RULES, ME, 0,
        );
        assert.equals(1, list.length);
        assert.equals('第一', list[0].displayName);
    });

    suite.test('本學年次數已滿：候選全部標為不可借，原因 YEARLY_LIMIT', () => {
        let ledger: AcademyBorrowLedger = createEmptyAcademyBorrowLedger();
        const first = commitBorrow(ledger, JSON_RULES, { borrowerId: ME, snapshot: snap('P_A', 'G_1', 1), turn: 0 });
        assert.isTrue(first !== null);
        ledger = first!.ledger;
        const second = commitBorrow(ledger, JSON_RULES, { borrowerId: ME, snapshot: snap('P_B', 'G_2', 1), turn: 1 });
        assert.isTrue(second !== null);
        ledger = second!.ledger;
        const list = listBorrowCandidates([snap('P_C', 'G_3', 1)], ledger, JSON_RULES, JSON_GROUP_RULES, ME, 2);
        assert.equals(1, list.length);
        assert.isFalse(list[0].canBorrow);
        assert.equals('YEARLY_LIMIT', list[0].blocked);
    });

    suite.test('同一張卡冷卻中標為 COOLDOWN，冷卻過後恢復可借', () => {
        const first = commitBorrow(createEmptyAcademyBorrowLedger(), JSON_RULES, { borrowerId: ME, snapshot: snap('P_A', 'G_A', 1), turn: 5 });
        assert.isTrue(first !== null);
        const cool = listBorrowCandidates([snap('P_A', 'G_A', 1)], first!.ledger, JSON_RULES, JSON_GROUP_RULES, ME, 5 + JSON_RULES.sameCardCooldownTurns - 1);
        assert.equals('COOLDOWN', cool[0].blocked);
        const ready = listBorrowCandidates([snap('P_A', 'G_A', 1)], first!.ledger, JSON_RULES, JSON_GROUP_RULES, ME, 5 + JSON_RULES.sameCardCooldownTurns);
        assert.isTrue(ready[0].canBorrow);
        assert.equals(null, ready[0].blocked);
    });

    suite.test('候選排序：可借者在前，其次羈絆高者在前；冷卻中的卡排在最後', () => {
        // G_X 於第 0 回合借過，第 1 回合仍在冷卻中（冷卻 2 回合），本學年次數 1 < 2 尚未滿
        const first = commitBorrow(createEmptyAcademyBorrowLedger(), JSON_RULES, { borrowerId: ME, snapshot: snap('P_X', 'G_X', 1), turn: 0 });
        const list = listBorrowCandidates(
            [snap('P_X', 'G_X', 3, '甲'), snap('P_A', 'G_A', 1, '丙'), snap('P_B', 'G_B', 2, '乙')],
            first!.ledger, JSON_RULES, JSON_GROUP_RULES, ME, 1,
        );
        assert.equals('G_B', list[0].generalId);
        assert.equals('G_A', list[1].generalId);
        assert.equals('G_X', list[2].generalId);
        assert.isFalse(list[2].canBorrow);
    });

    suite.test('候選數量上限依 candidateListLimit 截斷', () => {
        const many: BorrowableGeneralSnapshot[] = [];
        for (let i = 0; i < 30; i++) many.push(snap(`P_${i}`, `G_${i}`, 1));
        const rules = { ...JSON_GROUP_RULES, candidateListLimit: 5 };
        const list = listBorrowCandidates(many, createEmptyAcademyBorrowLedger(), JSON_RULES, rules, ME, 0);
        assert.equals(5, list.length);
    });

    suite.test('列出候選不改傳入的帳本與快照', () => {
        const ledger = createEmptyAcademyBorrowLedger();
        const input = [snap('P_A', 'G_A', 9)];
        const before = JSON.stringify({ ledger, input });
        listBorrowCandidates(input, ledger, JSON_RULES, JSON_GROUP_RULES, ME, 0);
        assert.equals(before, JSON.stringify({ ledger, input }));
    });

    // ---------- 編組驗證 ----------

    suite.test('編組合法：自有 5 格（允許空位）＋第 6 格一張借用，無重複武將', () => {
        const r = validateAcademyEnrollGroup(
            { ownGeneralIds: ['G_1', null, 'G_2', null, null], borrowedGeneralIds: ['G_9'] },
            JSON_GROUP_RULES,
        );
        assert.isTrue(r.ok);
        assert.equals(0, r.errors.length);
        assert.equals(2, r.filledOwn);
        assert.equals(0, r.duplicateGeneralIds.length);
    });

    suite.test('同一位武將不能重複：自有格內重複會擋下，列出重複的武將 id', () => {
        const r = validateAcademyEnrollGroup(
            { ownGeneralIds: ['G_1', 'G_1', null, null, null], borrowedGeneralIds: [null] },
            JSON_GROUP_RULES,
        );
        assert.isFalse(r.ok);
        assert.isTrue(r.errors.indexOf('DUPLICATE_GENERAL') >= 0);
        assert.equals('G_1', r.duplicateGeneralIds[0]);
    });

    suite.test('同一位武將不能重複：借用卡的武將與自有格相同也擋下（不論來自哪位原主）', () => {
        const r = validateAcademyEnrollGroup(
            { ownGeneralIds: ['G_7', null, null, null, null], borrowedGeneralIds: ['G_7'] },
            JSON_GROUP_RULES,
        );
        assert.isFalse(r.ok);
        assert.isTrue(r.errors.indexOf('DUPLICATE_GENERAL') >= 0);
        assert.equals('G_7', r.duplicateGeneralIds[0]);
    });

    suite.test('空字串武將 id 視為空位，不算重複', () => {
        const r = validateAcademyEnrollGroup(
            { ownGeneralIds: ['', '', null, null, null], borrowedGeneralIds: [''] },
            JSON_GROUP_RULES,
        );
        assert.isTrue(r.ok);
        assert.equals(0, r.filledOwn);
    });

    suite.test('自有格數不是 5 擋下（SLOT_COUNT）', () => {
        const short = validateAcademyEnrollGroup({ ownGeneralIds: ['G_1', null], borrowedGeneralIds: [null] }, JSON_GROUP_RULES);
        assert.isFalse(short.ok);
        assert.isTrue(short.errors.indexOf('SLOT_COUNT') >= 0);
        const long = validateAcademyEnrollGroup(
            { ownGeneralIds: [null, null, null, null, null, null], borrowedGeneralIds: [null] },
            JSON_GROUP_RULES,
        );
        assert.isTrue(long.errors.indexOf('SLOT_COUNT') >= 0);
    });

    suite.test('借用格超過每局上限（maxBorrowedSlots）擋下（BORROWED_SLOT_OVERFLOW）', () => {
        const r = validateAcademyEnrollGroup(
            { ownGeneralIds: [null, null, null, null, null], borrowedGeneralIds: ['G_A', 'G_B'] },
            JSON_GROUP_RULES,
        );
        assert.isFalse(r.ok);
        assert.isTrue(r.errors.indexOf('BORROWED_SLOT_OVERFLOW') >= 0);
    });

    suite.test('自有最少上榜數 minOwnFilledSlots 生效（TOO_FEW_OWN）', () => {
        const rules = { ...JSON_GROUP_RULES, minOwnFilledSlots: 2 };
        const r = validateAcademyEnrollGroup({ ownGeneralIds: ['G_1', null, null, null, null], borrowedGeneralIds: [null] }, rules);
        assert.isFalse(r.ok);
        assert.isTrue(r.errors.indexOf('TOO_FEW_OWN') >= 0);
        const ok = validateAcademyEnrollGroup({ ownGeneralIds: ['G_1', 'G_2', null, null, null], borrowedGeneralIds: [null] }, rules);
        assert.isTrue(ok.ok);
    });

    suite.test('驗證不改傳入的陣列', () => {
        const own = ['G_1', 'G_1', null, null, null];
        const borrowed = [null];
        validateAcademyEnrollGroup({ ownGeneralIds: own, borrowedGeneralIds: borrowed }, JSON_GROUP_RULES);
        assert.equals('G_1', own[1] as string);
        assert.equals(5, own.length);
        assert.equals(1, borrowed.length);
    });

    return suite;
}
