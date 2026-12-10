/**
 * AcademyKnowledgeLedger 單元測試：統一學識點帳本（入帳來源、花費用途、升學堂、買戰法、轉接與存檔讀回）。
 * 規格來源：學府培育機制拆解_賽馬娘對照.md §3.1、§7；使用者裁定 12/09（學識點買戰法與升學堂共用）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyKnowledgeLedger,
    createKnowledgeLedger,
    earnKnowledge,
    facilityUpgradePrice,
    fromSkillPointLedger,
    purchaseTacticWithKnowledge,
    readKnowledgeLedger,
    spendKnowledge,
    toSkillPointLedger,
    upgradeFacilityWithKnowledge,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { createLedger } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { purchaseTactic, purchaseTacticFromKnowledge } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';

function sumOf(ledger: AcademyKnowledgeLedger, kind: 'earn' | 'spend'): number {
    return ledger.entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0);
}

function fundedLedger(points: number): AcademyKnowledgeLedger {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('test setup: earn failed');
    return r.ledger;
}

export function createAcademyKnowledgeLedgerSuite(): TestSuite {
    const suite = new TestSuite('AcademyKnowledgeLedger');

    suite.test('空帳本為 0 點，沒有明細', () => {
        const l = createKnowledgeLedger();
        assert.equals(0, l.balance, '餘額');
        assert.equals(0, l.earned, '累計獲得');
        assert.equals(0, l.spent, '累計花費');
        assert.lengthEquals(0, l.entries, '明細筆數');
    });

    suite.test('四種來源都能入帳，餘額與累計獲得同步增加，明細記錄來源與餘額', () => {
        let l = createKnowledgeLedger();
        for (const [src, amt] of [['course', 2], ['outing', 3], ['midterm', 8], ['summer', 5]] as const) {
            const r = earnKnowledge(l, src, amt, { turn: 4 });
            assert.isTrue(r.ok, `來源 ${src} 應入帳成功`);
            if (r.ok) l = r.ledger;
        }
        assert.equals(18, l.balance, '餘額');
        assert.equals(18, l.earned, '累計獲得');
        assert.equals(4, l.entries.length, '明細筆數');
        assert.equals('summer', l.entries[3].category, '最後一筆為夏訓');
        assert.equals(18, l.entries[3].balanceAfter, '最後一筆餘額');
        assert.equals(4, l.entries[3].turn as number, '回合有記錄');
    });

    suite.test('入帳拒絕非整數、負數與非有限數，帳本不變', () => {
        const base = fundedLedger(3);
        for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            const r = earnKnowledge(base, 'course', bad);
            assert.isFalse(r.ok, `金額 ${bad} 應被拒絕`);
            assert.equals(base, r.ledger, `金額 ${bad} 時帳本應保持原物件`);
        }
    });

    suite.test('未知來源或用途一律拒絕', () => {
        const base = fundedLedger(10);
        const e = earnKnowledge(base, 'gift' as never, 1);
        assert.isFalse(e.ok, '未知來源');
        const s = spendKnowledge(base, 'gamble' as never, 1);
        assert.isFalse(s.ok, '未知用途');
    });

    suite.test('花費：餘額足夠時扣點、累計花費增加，餘額永不為負', () => {
        const base = fundedLedger(10);
        const r = spendKnowledge(base, 'facility', 4, { refId: 'LETTERS' });
        assert.isTrue(r.ok, '餘額足夠應成功');
        if (r.ok) {
            assert.equals(6, r.ledger.balance, '餘額');
            assert.equals(4, r.ledger.spent, '累計花費');
            assert.equals(10, r.ledger.earned, '累計獲得不變');
        }
        const over = spendKnowledge(base, 'tactic', 11);
        assert.isFalse(over.ok, '超額花費應失敗');
        assert.equals(base, over.ledger, '失敗時帳本不變');
        assert.isTrue(over.ok === false && over.reason === 'insufficient', '原因為 insufficient');
    });

    suite.test('明細加總與累計獲得、累計花費一致（入帳與花費混合）', () => {
        let l = fundedLedger(12);
        const spent = spendKnowledge(l, 'tactic', 5);
        assert.isTrue(spent.ok, '花費應成功');
        if (spent.ok) l = spent.ledger;
        const more = earnKnowledge(l, 'midterm', 8);
        if (more.ok) l = more.ledger;
        assert.equals(l.earned, sumOf(l, 'earn'), '明細入帳加總 = 累計獲得');
        assert.equals(l.spent, sumOf(l, 'spend'), '明細花費加總 = 累計花費');
        assert.equals(l.balance, l.earned - l.spent, '餘額 = 獲得 − 花費');
    });

    suite.test('升學堂價格依等級遞增，超出範圍丟錯', () => {
        assert.equals(4, facilityUpgradePrice(1), '升到 1 級');
        assert.equals(8, facilityUpgradePrice(2), '升到 2 級');
        assert.equals(20, facilityUpgradePrice(5), '升到 5 級');
        assert.throws(() => facilityUpgradePrice(0), '0 級不是升級目標');
        assert.throws(() => facilityUpgradePrice(6), '超過上限丟錯');
    });

    suite.test('升學堂：有點數時升一級並扣對應學識點，回傳新等級', () => {
        const base = fundedLedger(10);
        const r = upgradeFacilityWithKnowledge(base, 0, 'LETTERS', { turn: 5 });
        assert.isTrue(r.ok, '0 → 1 應成功');
        if (r.ok) {
            assert.equals(1, r.level, '新等級');
            assert.equals(4, r.price, '價格');
            assert.equals(6, r.ledger.balance, '餘額');
            assert.equals('facility', r.ledger.entries[1].category, '明細用途為學堂');
            assert.equals('LETTERS', r.ledger.entries[1].refId as string, '明細關聯學堂 id');
        }
    });

    suite.test('升學堂：點數不足、已滿級、等級不合法時皆拒絕，帳本不變', () => {
        const poor = fundedLedger(3);
        const insufficient = upgradeFacilityWithKnowledge(poor, 0, 'LETTERS');
        assert.isTrue(insufficient.ok === false && insufficient.reason === 'insufficient', '點數不足');
        assert.equals(poor, insufficient.ledger, '不足時帳本不變');

        const full = upgradeFacilityWithKnowledge(fundedLedger(99), 5, 'LETTERS');
        assert.isTrue(full.ok === false && full.reason === 'max-level', '已滿 5 級');

        const bad = upgradeFacilityWithKnowledge(fundedLedger(99), 9, 'LETTERS');
        assert.isTrue(bad.ok === false && bad.reason === 'invalid-level', '等級超界');
    });

    suite.test('買戰法：價格與 purchaseTactic 相同，成功時同步扣點並記入用途 tactic', () => {
        const base = fundedLedger(40);
        const ctx = { purchasesThisSeason: 0, spentThisSeason: 0 };
        const legacy = purchaseTactic(createLedger(40), 'small', ctx);
        const r = purchaseTacticWithKnowledge(base, 'TAC_A', 'small', { ...ctx, turn: 7 });
        assert.isTrue(r.ok, '買得起應成功');
        if (r.ok && legacy.ok) {
            assert.equals(legacy.price, r.price, '價格沿用 purchaseTactic');
            assert.equals(40 - legacy.price, r.ledger.balance, '餘額與既有扣點一致');
            assert.equals('tactic', r.ledger.entries[1].category, '用途為戰法');
            assert.equals(7, r.ledger.entries[1].turn as number, '回合有記錄');
        }
    });

    suite.test('買戰法：點數不足或超過季上限時失敗，帳本不變', () => {
        const poor = fundedLedger(1);
        const r1 = purchaseTacticWithKnowledge(poor, 'TAC_B', 'small', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(r1.ok === false && r1.reason === 'insufficient', '點數不足');
        assert.equals(poor, r1.ledger, '不足時帳本不變');

        const rich = fundedLedger(500);
        const r2 = purchaseTacticWithKnowledge(rich, 'TAC_C', 'large', { purchasesThisSeason: 0, spentThisSeason: 999 });
        assert.isTrue(r2.ok === false && r2.reason === 'season-cap', '季上限優先');
        assert.equals(rich, r2.ledger, '超上限時帳本不變');
    });

    suite.test('轉接：toSkillPointLedger 只取 balance／earned／spent，既有 AcademySkillPointLedger 可直接使用', () => {
        const l = fundedLedger(9);
        const legacy = toSkillPointLedger(l);
        assert.equals(9, legacy.balance, '餘額');
        assert.equals(9, legacy.earned, '累計獲得');
        assert.equals(0, legacy.spent, '累計花費');
        assert.isFalse('entries' in legacy, '不帶明細');
    });

    suite.test('轉接：fromSkillPointLedger 保留既有數字，明細加總與 earned／spent 對得上', () => {
        const old = { balance: 12, earned: 20, spent: 8 };
        const l = fromSkillPointLedger(old);
        assert.equals(12, l.balance, '餘額保留');
        assert.equals(20, l.earned, '累計獲得保留');
        assert.equals(8, l.spent, '累計花費保留');
        assert.equals(20, sumOf(l, 'earn'), '入帳明細加總 = earned');
        assert.equals(8, sumOf(l, 'spend'), '花費明細加總 = spent');
    });

    suite.test('存檔讀回：完整帳本原樣還原（JSON 來回一次不變）', () => {
        let l = fundedLedger(15);
        const sp = spendKnowledge(l, 'facility', 4, { refId: 'LETTERS', turn: 9 });
        if (sp.ok) l = sp.ledger;
        const back = readKnowledgeLedger(JSON.parse(JSON.stringify(l)));
        assert.equals(JSON.stringify(l), JSON.stringify(back), '來回一次後內容相同');
    });

    suite.test('存檔讀回：缺欄或型別錯回空帳本；balance ≠ earned − spent 時保留 earned − spent，不補點', () => {
        const empty = createKnowledgeLedger();
        assert.equals(JSON.stringify(empty), JSON.stringify(readKnowledgeLedger(undefined)), 'undefined → 空');
        assert.equals(JSON.stringify(empty), JSON.stringify(readKnowledgeLedger(null)), 'null → 空');
        assert.equals(3, readKnowledgeLedger({ balance: 5, earned: 3, spent: 0 }).balance, '帳對不上 → 保留 earned−spent，不歸零也不多給');
        assert.equals(JSON.stringify(empty), JSON.stringify(readKnowledgeLedger({ balance: 0, earned: 1, spent: 3 })), '花費大於入帳無法還原 → 空');
        assert.equals(JSON.stringify(empty), JSON.stringify(readKnowledgeLedger({ balance: -1, earned: 0, spent: 1 })), '負數 → 空');
        assert.equals(JSON.stringify(empty), JSON.stringify(readKnowledgeLedger('oops')), '非物件 → 空');
    });

    suite.test('買戰法：AcademyGraduationPurchase.purchaseTacticFromKnowledge 與 purchaseTacticWithKnowledge 結果完全相同（單一實作，不分叉）', () => {
        const cases: Array<{ points: number; tier: 'small' | 'medium' | 'large'; opts: { purchasesThisSeason: number; spentThisSeason: number; hintLevel?: number; seasonDiscountPct?: number; turn?: number } }> = [
            { points: 500, tier: 'small', opts: { purchasesThisSeason: 0, spentThisSeason: 0 } },
            { points: 500, tier: 'medium', opts: { purchasesThisSeason: 2, spentThisSeason: 10, hintLevel: 1, seasonDiscountPct: 5, turn: 7 } },
            { points: 1, tier: 'large', opts: { purchasesThisSeason: 0, spentThisSeason: 0 } },
            { points: 9999, tier: 'large', opts: { purchasesThisSeason: 0, spentThisSeason: 99999 } },
        ];
        for (const c of cases) {
            const ledger = fundedLedger(c.points);
            const a = purchaseTacticFromKnowledge(ledger, 'T-X', c.tier, c.opts);
            const b = purchaseTacticWithKnowledge(ledger, 'T-X', c.tier, c.opts);
            assert.equals(JSON.stringify(b), JSON.stringify(a), `${c.tier}/${c.points} 兩條路徑結果須一致`);
        }
    });

    suite.test('存檔讀回：明細中不合法的筆數略過，其餘保留', () => {
        const raw = {
            balance: 4,
            earned: 4,
            spent: 0,
            entries: [
                { kind: 'earn', category: 'course', amount: 4, balanceAfter: 4 },
                { kind: 'earn', category: 'gift', amount: 2, balanceAfter: 6 },
                { kind: 'spend', category: 'tactic', amount: 'x', balanceAfter: 4 },
                null,
            ],
        };
        const l = readKnowledgeLedger(raw);
        assert.equals(4, l.balance, '餘額保留');
        assert.lengthEquals(1, l.entries, '只留下合法的一筆');
    });

    return suite;
}
