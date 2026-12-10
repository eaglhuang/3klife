/**
 * AcademyBorrowedSupport.test.ts — 學府支援卡借用好友／他玩家武將（教官系統（支援卡）§L-4）headless 測試
 *
 * Unity 對照：EditMode 測試，逐條驗 Validator 的檢查順序與邊界（學年次數、冷卻、降級、不寫回原主）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { ACADEMY_YEAR_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    ACADEMY_BORROWED_SUPPORT_SCHEMA,
    DEFAULT_ACADEMY_BORROW_RULES,
    checkBorrowable,
    commitBorrow,
    createEmptyAcademyBorrowLedger,
    normalizeAcademyBorrowLedger,
    normalizeAcademyBorrowRules,
    type AcademyBorrowLedger,
    type AcademyBorrowRequest,
    type AcademyBorrowRules,
    type BorrowableGeneralSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';

const RULES_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'academy-borrow-rules.json');
const JSON_RULES: AcademyBorrowRules = normalizeAcademyBorrowRules(JSON.parse(fs.readFileSync(RULES_PATH, 'utf8')));

const FRIEND_SNAP: BorrowableGeneralSnapshot = {
    ownerId: 'P_FRIEND',
    generalId: 'GEN_ZHAO_YUN',
    displayName: '趙雲',
    bond: 5,
    hintTactics: ['TAC_A', 'TAC_B', 'TAC_C'],
};

function req(overrides: Partial<AcademyBorrowRequest> = {}): AcademyBorrowRequest {
    return { borrowerId: 'P_ME', snapshot: FRIEND_SNAP, turn: 0, ...overrides };
}

export function createAcademyBorrowedSupportSuite(): TestSuite {
    const suite = new TestSuite('AcademyBorrowedSupport');

    suite.test('JSON 規則檔可讀入，數值與預設一致', () => {
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.yearlyBorrowLimit, JSON_RULES.yearlyBorrowLimit);
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.bondCap, JSON_RULES.bondCap);
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.turnsPerYear, JSON_RULES.turnsPerYear);
    });

    suite.test('規則壞值退回預設：缺欄位、負數、非數字', () => {
        const r = normalizeAcademyBorrowRules({ yearlyBorrowLimit: -1, bondCap: 'x', turnsPerYear: 0, borrowMult: -2 });
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.yearlyBorrowLimit, r.yearlyBorrowLimit);
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.bondCap, r.bondCap);
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.turnsPerYear, r.turnsPerYear);
        assert.equals(DEFAULT_ACADEMY_BORROW_RULES.borrowMult, r.borrowMult);
    });

    suite.test('可借：空帳本、他人武將通過', () => {
        const check = checkBorrowable(createEmptyAcademyBorrowLedger(), JSON_RULES, req());
        assert.equals(true, check.ok);
    });

    suite.test('不能借自己的武將（SELF_BORROW）', () => {
        const check = checkBorrowable(createEmptyAcademyBorrowLedger(), JSON_RULES, req({ snapshot: { ...FRIEND_SNAP, ownerId: 'P_ME' } }));
        assert.equals(false, check.ok);
        assert.equals('SELF_BORROW', (check as { blocked: string }).blocked);
    });

    suite.test('同一學年借滿上限後擋下（YEARLY_LIMIT），跨學年又可借', () => {
        let ledger: AcademyBorrowLedger = createEmptyAcademyBorrowLedger();
        const rules = { ...JSON_RULES, yearlyBorrowLimit: 2, sameCardCooldownTurns: 0 };
        const other = (id: string): BorrowableGeneralSnapshot => ({ ...FRIEND_SNAP, generalId: id });
        ledger = commitBorrow(ledger, rules, req({ snapshot: other('G1'), turn: 0 }))!.ledger;
        ledger = commitBorrow(ledger, rules, req({ snapshot: other('G2'), turn: 1 }))!.ledger;
        // 學年以回合計（每年 18 回合）：第 0、17 回合同屬第一學年，第 17 回合仍擋下
        const blocked = checkBorrowable(ledger, rules, req({ snapshot: other('G3'), turn: 17 }));
        assert.equals('YEARLY_LIMIT', (blocked as { blocked: string }).blocked);
        // 第 18 回合（index 18）已是下一學年
        assert.equals(true, checkBorrowable(ledger, rules, req({ snapshot: other('G3'), turn: 18 })).ok);
    });

    suite.test('學年長度跟隨兩學年常數：預設 turnsPerYear 等於 ACADEMY_YEAR_TURNS（18），不是 4', () => {
        assert.equals(ACADEMY_YEAR_TURNS, DEFAULT_ACADEMY_BORROW_RULES.turnsPerYear);
        assert.equals(ACADEMY_YEAR_TURNS, JSON_RULES.turnsPerYear);
        assert.equals(18, JSON_RULES.turnsPerYear);
    });

    suite.test('第 4、5 回合仍在同一學年：借滿 2 次後第 4 回合即擋下（舊版以季計會誤放行）', () => {
        let ledger: AcademyBorrowLedger = createEmptyAcademyBorrowLedger();
        const rules = { ...JSON_RULES, yearlyBorrowLimit: 2, sameCardCooldownTurns: 0 };
        const other = (id: string): BorrowableGeneralSnapshot => ({ ...FRIEND_SNAP, generalId: id });
        ledger = commitBorrow(ledger, rules, req({ snapshot: other('G1'), turn: 0 }))!.ledger;
        ledger = commitBorrow(ledger, rules, req({ snapshot: other('G2'), turn: 4 }))!.ledger;
        assert.equals('YEARLY_LIMIT', (checkBorrowable(ledger, rules, req({ snapshot: other('G3'), turn: 5 })) as { blocked: string }).blocked);
    });

    suite.test('同一原主同一張卡在冷卻期內不能再借（COOLDOWN），過了冷卻可借', () => {
        const rules = { ...JSON_RULES, sameCardCooldownTurns: 2, yearlyBorrowLimit: 9 };
        const ledger = commitBorrow(createEmptyAcademyBorrowLedger(), rules, req({ turn: 0 }))!.ledger;
        assert.equals('COOLDOWN', (checkBorrowable(ledger, rules, req({ turn: 1 })) as { blocked: string }).blocked);
        assert.equals(true, checkBorrowable(ledger, rules, req({ turn: 2 })).ok);
    });

    suite.test('冷卻只針對同一張卡：同原主不同武將、不同原主同名武將都可借', () => {
        const rules = { ...JSON_RULES, sameCardCooldownTurns: 2, yearlyBorrowLimit: 9 };
        const ledger = commitBorrow(createEmptyAcademyBorrowLedger(), rules, req({ turn: 0 }))!.ledger;
        assert.equals(true, checkBorrowable(ledger, rules, req({ turn: 1, snapshot: { ...FRIEND_SNAP, generalId: 'GEN_OTHER' } })).ok);
        assert.equals(true, checkBorrowable(ledger, rules, req({ turn: 1, snapshot: { ...FRIEND_SNAP, ownerId: 'P_STRANGER' } })).ok);
    });

    suite.test('羈絆降級到 bondCap，點撥戰法最多保留兩招，卡面倍率取規則值', () => {
        const outcome = commitBorrow(createEmptyAcademyBorrowLedger(), JSON_RULES, req({ turn: 7 }))!;
        assert.equals(JSON_RULES.bondCap, outcome.card.bond);
        assert.equals(2, outcome.card.hintTactics.length);
        assert.equals(JSON_RULES.borrowMult, outcome.card.mult);
        assert.equals(ACADEMY_BORROWED_SUPPORT_SCHEMA, outcome.card.schema);
        assert.equals(7, outcome.card.borrowedAtTurn);
        assert.equals('borrowed:P_FRIEND:GEN_ZHAO_YUN', outcome.card.cardKey);
    });

    suite.test('不改輸入：借用不寫回原主快照，傳入帳本維持原樣', () => {
        const before = JSON.stringify(FRIEND_SNAP);
        const ledger = createEmptyAcademyBorrowLedger();
        const outcome = commitBorrow(ledger, JSON_RULES, req())!;
        assert.equals(before, JSON.stringify(FRIEND_SNAP));
        assert.equals(0, ledger.records.length);
        assert.equals(1, outcome.ledger.records.length);
        assert.equals(5, FRIEND_SNAP.bond);
    });

    suite.test('帳本可序列化往返，壞紀錄被丟掉', () => {
        const outcome = commitBorrow(createEmptyAcademyBorrowLedger(), JSON_RULES, req({ turn: 3 }))!;
        const raw = JSON.parse(JSON.stringify(outcome.ledger)) as unknown;
        const back = normalizeAcademyBorrowLedger({
            records: [...(raw as AcademyBorrowLedger).records, { borrowerId: 'P_ME' }, 42, null],
        });
        assert.equals(1, back.records.length);
        assert.equals(3, back.records[0].turn);
        assert.equals(0, normalizeAcademyBorrowLedger(null).records.length);
    });

    suite.test('快照缺 ownerId 或 generalId 回 INVALID_SNAPSHOT，且 commitBorrow 回 null', () => {
        const bad = { ...FRIEND_SNAP, generalId: '' };
        const check = checkBorrowable(createEmptyAcademyBorrowLedger(), JSON_RULES, req({ snapshot: bad }));
        assert.equals('INVALID_SNAPSHOT', (check as { blocked: string }).blocked);
        assert.equals(null, commitBorrow(createEmptyAcademyBorrowLedger(), JSON_RULES, req({ snapshot: bad })));
    });

    suite.test('turn 為 NaN／Infinity 回 INVALID_SNAPSHOT，不能繞過年度上限，commitBorrow 回 null', () => {
        let ledger = createEmptyAcademyBorrowLedger();
        for (const t of [0, 1]) ledger = commitBorrow(ledger, JSON_RULES, req({ turn: t, snapshot: { ...FRIEND_SNAP, generalId: 'GEN_' + t } }))!.ledger;
        for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
            const check = checkBorrowable(ledger, JSON_RULES, req({ turn: bad, snapshot: { ...FRIEND_SNAP, generalId: 'GEN_OTHER' } }));
            assert.equals(false, check.ok);
            assert.equals('INVALID_SNAPSHOT', (check as { blocked: string }).blocked);
            assert.equals(null, commitBorrow(ledger, JSON_RULES, req({ turn: bad })));
        }
    });

    return suite;
}
