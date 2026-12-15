/**
 * AcademySeasonEndViewModel 單元測試：期末加點畫面 view-model。
 * 驗證可買判斷（餘額、季上限、奧義）、價格沿用 purchaseTactic 計價（累計次數、提示折扣）、
 * 不修改傳入的帳本、rows 依傳入順序輸出。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildSeasonEndViewModel,
    type SeasonEndCandidate,
    type SeasonEndViewModel,
} from '../assets/scripts/core/systems/nurture/AcademySeasonEndViewModel';
import {
    ACADEMY_SKILL_POINT_CONFIG,
    createLedger,
} from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import * as ledgerModule from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';

const SECRET_ID = 'tactic-test-secret-ultimate';

export function createAcademySeasonEndViewModelSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonEndViewModel');

    const small: SeasonEndCandidate = { id: 'tactic-test-small', tier: 'small', hintLevel: 0 };
    const medium: SeasonEndCandidate = { id: 'tactic-test-medium', tier: 'medium', hintLevel: 0 };
    const large: SeasonEndCandidate = { id: 'tactic-test-large', tier: 'large', hintLevel: 0 };

    suite.test('餘額足夠：可買，價格等於 Lv1 首購學費，blockedReason 為 none', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [small],
            secretIds: [],
        });
        const row = vm.rows[0];
        // 手算：small 基礎 15 × Lv1 倍率 1.0 = 15；已買 0 次 → 15 × (100 + 10 × 0) / 100 = 15
        assert.equals(15, row.price, '價格 = small Lv1 首購學費 15');
        assert.isTrue(row.affordable, '餘額足夠可買');
        assert.equals<string>('none', row.blockedReason, '無阻擋原因');
        assert.equals(1000, vm.balance, '餘額欄位沿用帳本');
    });

    suite.test('餘額不足：affordable 為 false，blockedReason 為 insufficient', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(0),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [medium],
            secretIds: [],
        });
        const row = vm.rows[0];
        assert.isFalse(row.affordable, '0 點買不起');
        assert.equals<string>('insufficient', row.blockedReason, '阻擋原因為餘額不足');
        assert.isTrue(row.price > 0, '價格仍回報實際學費，供畫面顯示');
    });

    suite.test('季上限：本季已花到上限附近，再買超過上限時 blockedReason 為 season-cap', () => {
        const cap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: cap - 1,
            candidates: [small],
            secretIds: [],
        });
        const row = vm.rows[0];
        assert.isFalse(row.affordable, '超過季上限不可買');
        assert.equals<string>('season-cap', row.blockedReason, '阻擋原因為季上限');
        assert.equals(cap, vm.seasonCap, 'seasonCap 來自設定表');
        assert.equals(cap - 1, vm.seasonSpent, 'seasonSpent 為傳入值');
        assert.equals(1, vm.seasonRemaining, '剩餘額度 = 上限 − 已花');
    });

    suite.test('季上限優先於餘額不足：兩者同時不過時回報 season-cap（與 purchaseTactic 順序一致）', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(0),
            purchasesThisSeason: 0,
            spentThisSeason: ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap,
            candidates: [small],
            secretIds: [],
        });
        assert.equals<string>('season-cap', vm.rows[0].blockedReason, '季上限先判');
    });

    suite.test('奧義：列為 secret，價格 0、不可買，即使餘額充足', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(100000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [{ id: SECRET_ID, tier: 'large', hintLevel: 5 }],
            secretIds: [SECRET_ID],
        });
        const row = vm.rows[0];
        assert.equals<string>('secret', row.blockedReason, '阻擋原因為奧義');
        assert.equals(0, row.price, '奧義價格為 0');
        assert.isFalse(row.affordable, '奧義不可買');
    });

    suite.test('提示折扣反映在價格：提示級數越高，學費越低，且等於手算折扣值（30 → 27 / 18）', () => {
        // 手算：medium 基礎 30 × Lv1 倍率 1.0 = 30；已買 0 次 → 30。
        // Lv1 折扣 10%：30 × (100 − 10) / 100 = 27；Lv5 折扣 40%：30 × (100 − 40) / 100 = 18。
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [
                { ...medium, hintLevel: 0 },
                { ...medium, id: 'tactic-test-medium-h1', hintLevel: 1 },
                { ...medium, id: 'tactic-test-medium-h5', hintLevel: 5 },
            ],
            secretIds: [],
        });
        assert.equals(30, vm.rows[0].price, '未提示不給折扣，價格 30');
        assert.equals(27, vm.rows[1].price, 'Lv1 提示折扣 30 × 90% = 27');
        assert.equals(18, vm.rows[2].price, 'Lv5 提示折扣 30 × 60% = 18');
        assert.isTrue(vm.rows[2].price < vm.rows[1].price, '提示級數高者較便宜');
        assert.isTrue(vm.rows[1].price < vm.rows[0].price, '有提示者較未提示便宜');
    });

    suite.test('累計次數影響價格：同季已買越多次，下一次學費越貴', () => {
        const vm0 = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [small],
            secretIds: [],
        });
        const vm2 = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 2,
            spentThisSeason: 0,
            candidates: [small],
            secretIds: [],
        });
        // 手算：small Lv1 基礎 15；已買 2 次 → 15 × (100 + 10 × 2) / 100 = 15 × 1.20 = 18
        assert.equals(18, vm2.rows[0].price, '價格 = 15 × 1.20 = 18（已買 2 次）');
        assert.isTrue(vm2.rows[0].price > vm0.rows[0].price, '已買 2 次比 0 次貴');
    });

    suite.test('不修改傳入的帳本：建立 view-model 前後 balance／earned／spent 不變', () => {
        const ledger = createLedger(500);
        const before = JSON.stringify(ledger);
        buildSeasonEndViewModel({
            ledger,
            purchasesThisSeason: 1,
            spentThisSeason: 0,
            candidates: [small, medium, large],
            secretIds: [SECRET_ID],
        });
        assert.equals(before, JSON.stringify(ledger), '帳本內容未變');
        assert.equals(500, ledger.balance, '餘額未扣');
        assert.equals(0, ledger.spent, '花費未增');
    });

    suite.test('空候選：rows 為空，帳本與季額度欄位仍正確', () => {
        const cap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(42),
            purchasesThisSeason: 0,
            spentThisSeason: 5,
            candidates: [],
            secretIds: [SECRET_ID],
        });
        assert.equals(0, vm.rows.length, '沒有候選列');
        assert.equals(42, vm.balance, '餘額');
        assert.equals(cap, vm.seasonCap, '季上限');
        assert.equals(5, vm.seasonSpent, '已花');
        assert.equals(cap - 5, vm.seasonRemaining, '剩餘額度');
    });

    suite.test('rows 依傳入順序輸出，不排序', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [large, small, medium],
            secretIds: [],
        });
        const ids = vm.rows.map((r) => r.id);
        assert.equals(large.id, ids[0], '第一列為 large');
        assert.equals(small.id, ids[1], '第二列為 small');
        assert.equals(medium.id, ids[2], '第三列為 medium');
    });

    suite.test('季剩餘額度不為負：已花超過上限時 seasonRemaining 為 0', () => {
        const cap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(0),
            purchasesThisSeason: 0,
            spentThisSeason: cap + 10,
            candidates: [],
            secretIds: [],
        });
        assert.equals(0, vm.seasonRemaining, '剩餘額度夾在 0');
    });

    suite.test('已學會：learnedIds（Set）內的列為 learned、價格 0、不可買，其他列照常', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [small, medium],
            secretIds: [],
            learnedIds: new Set([small.id]),
        });
        const learnedRow = vm.rows[0];
        assert.equals<string>('learned', learnedRow.blockedReason, '已學會阻擋原因');
        assert.equals(0, learnedRow.price, '已學會價格為 0');
        assert.isFalse(learnedRow.affordable, '已學會不可買');
        assert.equals<string>('none', vm.rows[1].blockedReason, '未學會的列不受影響');
        assert.isTrue(vm.rows[1].affordable, '未學會且餘額足夠仍可買');
    });

    suite.test('已學會：learnedIds 以陣列傳入同樣生效', () => {
        const vm = buildSeasonEndViewModel({
            ledger: createLedger(1000),
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [medium],
            secretIds: [],
            learnedIds: [medium.id],
        });
        assert.equals<string>('learned', vm.rows[0].blockedReason, '陣列形式同樣排除已學會');
        assert.equals(0, vm.rows[0].price, '已學會價格為 0');
    });

    suite.test('計價異常（invalid-amount）只影響該列：標為 invalid、價格 0，其他列照常產生且不丟錯', () => {
        // 現行計價恆為整數，invalid-amount 無法由正常輸入觸發；此處暫時替換 spendKnowledge（統一帳本扣點）讓第一次扣款回 invalid-amount，結束後還原。
        const mod = ledgerModule as unknown as Record<string, unknown>;
        const original = mod.spendKnowledge as (...args: unknown[]) => unknown;
        let calls = 0;
        mod.spendKnowledge = (...args: unknown[]): unknown => {
            calls += 1;
            if (calls === 1) {
                return { ok: false, ledger: args[0], reason: 'invalid-amount' };
            }
            return original(...args);
        };
        let vm: SeasonEndViewModel;
        try {
            vm = buildSeasonEndViewModel({
                ledger: createLedger(1000000),
                purchasesThisSeason: 0,
                spentThisSeason: 0,
                candidates: [small, medium, large],
                secretIds: [],
            });
        } finally {
            mod.spendKnowledge = original;
        }
        const bad = vm.rows[0];
        assert.equals<string>('invalid', bad.blockedReason, '第一列標為 invalid');
        assert.equals(0, bad.price, 'invalid 列價格為 0');
        assert.isFalse(bad.affordable, 'invalid 列不可買');
        assert.equals(3, vm.rows.length, '其他列照常產生，總列數不變');
        assert.isTrue(vm.rows[1].blockedReason !== 'invalid', '第二列不受影響');
        assert.isTrue(vm.rows[2].blockedReason !== 'invalid', '第三列不受影響');
        assert.equals<string>(small.id, vm.rows[0].id, 'invalid 列仍保留 id 與順序');
    });

    return suite;
}
