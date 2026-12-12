/**
 * AcademyKnowledgeShop 單元測試：學識點花用（買戰法、升學堂）與花用明細。
 * 規格來源：學府培育機制拆解_賽馬娘對照.md §3.1、§7；使用者裁定 12/09（學識點買戰法與升學堂共用一種點數）；
 * 奧義擋下沿用 tacticBlockReason（A12）；戰法格滿照 #3899 回傳 pendingReplace、不自動寫入。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    buyTactic,
    createKnowledgeShopState,
    spendingDetails,
    upgradeHall,
    type KnowledgeShopState,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeShop';
import {
    createKnowledgeLedger,
    earnKnowledge,
    type AcademyKnowledgeLedger,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { quickLearnDiscountPct } from '../assets/scripts/core/systems/nurture/AcademyQuickLearnTrait';
import { quoteTacticPrice } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';

const ROOT = path.resolve(__dirname, '..');
const SHOP_JSON = path.join(ROOT, 'assets/resources/data/academy-knowledge-shop.json');
const SECRET = 'tactic-tpl-cao-cao-ult-control';

function fundedLedger(points: number): AcademyKnowledgeLedger {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('test setup: earn failed');
    return r.ledger;
}

function stateWith(points: number, patch: Partial<KnowledgeShopState> = {}): KnowledgeShopState {
    return {
        ...createKnowledgeShopState(fundedLedger(points)),
        ...patch,
    };
}

function spendSum(ledger: AcademyKnowledgeLedger): number {
    return ledger.entries.filter((e) => e.kind === 'spend').reduce((s, e) => s + e.amount, 0);
}

export function createAcademyKnowledgeShopSuite(): TestSuite {
    const suite = new TestSuite('AcademyKnowledgeShop');

    suite.test('買戰法：扣學識點、學會清單加上新戰法、明細記為戰法用途', () => {
        const s = stateWith(500);
        const price = quoteTacticPrice('small', { purchasesThisSeason: 0 });
        const r = buyTactic(s, { tacticId: 'tactic-a', tier: 'small', turn: 3 });
        assert.isTrue(r.ok, '應買成功');
        if (!r.ok) return;
        assert.equals(price, r.price, '價格與計價函式一致');
        assert.equals(500 - price, r.state.ledger.balance, '餘額扣除學費');
        assert.equals(price, spendSum(r.state.ledger), '明細花費加總等於扣點');
        assert.isTrue(r.state.learnedTactics.includes('tactic-a'), '學會清單含新戰法');
        assert.equals(1, r.state.purchasesThisSeason, '同季購買次數 +1');
        assert.equals(price, r.state.spentThisSeason, '同季花費 +學費');
        assert.equals('tactic-a', r.receipt.id, '收據帶戰法 id');
        assert.equals('tactic', r.receipt.kind, '收據用途為戰法');
        assert.equals(3, r.receipt.turn as number, '收據帶回合');
    });

    suite.test('奧義一律擋下（A12，沿用 tacticBlockReason），不扣點、不寫入', () => {
        const s = stateWith(500);
        const r = buyTactic(s, { tacticId: SECRET, tier: 'large' });
        assert.isFalse(r.ok, '奧義不可買');
        if (r.ok) return;
        assert.equals('secret', r.reason, '原因為奧義');
        assert.equals(500, r.state.ledger.balance, '餘額不變');
        assert.isFalse(r.state.learnedTactics.includes(SECRET), '未寫入學會清單');
    });

    suite.test('呼叫端傳入的奧義名單也會擋下', () => {
        const r = buyTactic(stateWith(500), { tacticId: 'tactic-x', tier: 'small', secretIds: ['tactic-x'] });
        assert.isFalse(r.ok, '應擋下');
        if (!r.ok) assert.equals('secret', r.reason, '原因為奧義');
    });

    suite.test('已學會的戰法擋下，不扣點', () => {
        const s = stateWith(500, { learnedTactics: ['tactic-a'] });
        const r = buyTactic(s, { tacticId: 'tactic-a', tier: 'small' });
        assert.isFalse(r.ok, '已學會不可再買');
        if (!r.ok) {
            assert.equals('learned', r.reason, '原因為已學會');
            assert.equals(500, r.state.ledger.balance, '餘額不變');
        }
    });

    suite.test('點數不足：回 insufficient，帳本與學會清單都不變', () => {
        const s = stateWith(0);
        const r = buyTactic(s, { tacticId: 'tactic-a', tier: 'small' });
        assert.isFalse(r.ok, '點數不足不可買');
        if (!r.ok) {
            assert.equals('insufficient', r.reason, '原因為點數不足');
            assert.lengthEquals(0, r.state.learnedTactics, '學會清單不變');
        }
    });

    suite.test('戰法格滿：回 slot-full＋pendingReplace（候選與目前已學），不自動寫入、不扣點', () => {
        const s = stateWith(500, { learnedTactics: ['t1', 't2', 't3'] });
        const r = buyTactic(s, { tacticId: 'tactic-new', tier: 'small' });
        assert.isFalse(r.ok, '格滿不直接寫入');
        if (r.ok) return;
        assert.equals('slot-full', r.reason, '原因為戰法格滿');
        assert.isTrue(r.pendingReplace !== null, '回傳 pendingReplace');
        if (r.pendingReplace) {
            assert.equals('tactic-new', r.pendingReplace.candidateId, '候選為要買的戰法');
            assert.equals('t1,t2,t3', r.pendingReplace.currentTactics.join(','), '列出目前已學戰法');
        }
        assert.equals(500, r.state.ledger.balance, '格滿時不扣點');
        assert.lengthEquals(3, r.state.learnedTactics, '學會清單不變');
        assert.equals(0, spendSum(r.state.ledger), '不產生花費明細');
    });

    suite.test('戰法格滿但點數不足：先回 insufficient，不進入 pendingReplace', () => {
        const s = stateWith(0, { learnedTactics: ['t1', 't2', 't3'] });
        const r = buyTactic(s, { tacticId: 'tactic-new', tier: 'small' });
        assert.isFalse(r.ok, '不可買');
        if (!r.ok) {
            assert.equals('insufficient', r.reason, '原因為點數不足');
            assert.isTrue(r.pendingReplace === null, '不給替換候選');
        }
    });

    suite.test('戰法格滿時奧義仍擋下，不進入 pendingReplace', () => {
        const s = stateWith(500, { learnedTactics: ['t1', 't2', 't3'] });
        const r = buyTactic(s, { tacticId: SECRET, tier: 'large' });
        assert.isFalse(r.ok, '奧義不可買');
        if (!r.ok) {
            assert.equals('secret', r.reason, '原因為奧義');
            assert.isTrue(r.pendingReplace === null, '不給替換候選');
        }
    });

    suite.test('同季單季花費上限：超過 perSeasonSpendCap 回 season-cap', () => {
        const s = stateWith(100000, { spentThisSeason: 1000000 });
        const r = buyTactic(s, { tacticId: 'tactic-a', tier: 'large' });
        assert.isFalse(r.ok, '超過上限不可買');
        if (!r.ok) assert.equals('season-cap', r.reason, '原因為單季上限');
    });

    suite.test('升學堂：0 級升 1 級扣 JSON 價格，回傳新等級與收據', () => {
        const cfg = JSON.parse(fs.readFileSync(SHOP_JSON, 'utf8')) as { facilityUpgradeCost: Record<string, number> };
        const s = stateWith(500, { facilityLevel: 0 });
        const r = upgradeHall(s, { turn: 5 });
        assert.isTrue(r.ok, '應升級成功');
        if (!r.ok) return;
        assert.equals(cfg.facilityUpgradeCost['1'], r.price, '價格來自 academy-knowledge-shop.json');
        assert.equals(1, r.state.facilityLevel, '等級 +1');
        assert.equals(500 - cfg.facilityUpgradeCost['1'], r.state.ledger.balance, '餘額扣除升級費');
        assert.equals('facility', r.receipt.kind, '收據用途為學堂');
        assert.equals(1, r.receipt.level as number, '收據帶升級後等級');
    });

    suite.test('升學堂：已滿級、等級不合法、點數不足都不扣點', () => {
        const max = upgradeHall(stateWith(500, { facilityLevel: 5 }));
        assert.isFalse(max.ok, '滿級不可升');
        if (!max.ok) assert.equals('max-level', max.reason, '原因為滿級');

        const bad = upgradeHall(stateWith(500, { facilityLevel: 1.5 }));
        assert.isFalse(bad.ok, '等級不合法不可升');
        if (!bad.ok) assert.equals('invalid-level', bad.reason, '原因為等級不合法');

        const poor = upgradeHall(stateWith(0, { facilityLevel: 0 }));
        assert.isFalse(poor.ok, '點數不足不可升');
        if (!poor.ok) {
            assert.equals('insufficient', poor.reason, '原因為點數不足');
            assert.equals(0, poor.state.ledger.balance, '餘額不變');
            assert.equals(0, poor.state.facilityLevel, '等級不變');
        }
    });

    suite.test('花用明細：買戰法與升學堂各一筆，依發生順序列出，合計等於已花費', () => {
        let s = stateWith(500);
        const b = buyTactic(s, { tacticId: 'tactic-a', tier: 'small', turn: 2 });
        assert.isTrue(b.ok, '買戰法成功');
        if (!b.ok) return;
        s = b.state;
        const u = upgradeHall(s, { turn: 4 });
        assert.isTrue(u.ok, '升學堂成功');
        if (!u.ok) return;
        const rows = spendingDetails(u.state.ledger);
        assert.lengthEquals(2, rows, '兩筆花用');
        assert.equals('tactic', rows[0].category, '第一筆為戰法');
        assert.equals('tactic-a', rows[0].refId as string, '第一筆帶戰法 id');
        assert.equals(2, rows[0].turn as number, '第一筆帶回合');
        assert.equals('facility', rows[1].category, '第二筆為學堂');
        assert.equals(u.state.ledger.spent, rows.reduce((t, x) => t + x.amount, 0), '明細合計等於 spent');
        assert.equals(u.state.ledger.balance, rows[1].balanceAfter, '最後一筆餘額等於現餘額');
    });

    suite.test('所有函式不修改傳入的狀態與帳本', () => {
        const s = stateWith(500, { learnedTactics: ['t1'] });
        const before = JSON.stringify(s);
        buyTactic(s, { tacticId: 'tactic-a', tier: 'small' });
        upgradeHall(s);
        spendingDetails(s.ledger);
        assert.equals(before, JSON.stringify(s), '傳入狀態不變');
    });

    suite.test('價格檔含 1～5 級學堂價格，且宣告戰法格滿行為 pendingReplace', () => {
        const cfg = JSON.parse(fs.readFileSync(SHOP_JSON, 'utf8')) as {
            tacticSlotFullBehavior: string;
            facilityUpgradeCost: Record<string, number>;
        };
        for (const lv of ['1', '2', '3', '4', '5']) {
            assert.isTrue(typeof cfg.facilityUpgradeCost[lv] === 'number', `第 ${lv} 級有價格`);
        }
        assert.equals('pendingReplace', cfg.tacticSlotFullBehavior, '戰法格滿行為');
    });

    suite.test('敏學：有提示買戰法記點，連買到敏學後學費打折，無提示不記點', () => {
        let s = stateWith(5000);
        const base = quoteTacticPrice('small', { purchasesThisSeason: 0, hintLevel: 1 });
        // 無提示買一個：不記點
        const plain = buyTactic(s, { tacticId: 'p0', tier: 'small' });
        assert.isTrue(plain.ok, '無提示可買');
        if (!plain.ok) return;
        assert.equals(0, plain.state.quickLearn?.points ?? 0, '無提示不記點');
        // 有提示連買：點數累計，tier 升級
        s = stateWith(5000);
        let tier = 'NONE';
        for (let i = 0; i < 8; i++) {
            const r = buyTactic({ ...s, purchasesThisSeason: 0, spentThisSeason: 0 }, { tacticId: 'h' + i, tier: 'small', hintLevel: 1, slotCap: 99 });
            assert.isTrue(r.ok, '有提示可買');
            if (!r.ok) return;
            s = { ...r.state, learnedTactics: [] };
            tier = r.state.quickLearn?.tier ?? 'NONE';
        }
        assert.equals('SHARP', tier, '連買 8 次有提示戰法成敏學');
        const pct = quickLearnDiscountPct('SHARP');
        const after = buyTactic({ ...s, purchasesThisSeason: 0, spentThisSeason: 0 }, { tacticId: 'z', tier: 'small', hintLevel: 1, slotCap: 99 });
        assert.isTrue(after.ok, '敏學後可買');
        if (!after.ok) return;
        assert.isTrue(after.price < base, '敏學後學費低於原價');
        assert.isTrue(pct > 0, '敏學折扣大於 0');
    });

    suite.test('敏學：舊狀態缺 quickLearn 時價格與舊版相同', () => {
        const a = buyTactic(stateWith(500), { tacticId: 'old', tier: 'small' });
        assert.isTrue(a.ok, '可買');
        if (!a.ok) return;
        assert.equals(quoteTacticPrice('small', { purchasesThisSeason: 0 }), a.price, '無特質不打折');
    });

    return suite;
}
