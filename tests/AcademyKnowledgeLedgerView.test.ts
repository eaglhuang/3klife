/**
 * AcademyKnowledgeLedgerView 單元測試：學識點明細畫面模型（純函式，不接畫面）。
 * 規格來源：學府培育機制拆解_賽馬娘對照.md §3.1、§7；PROG-2-11506。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    AcademyKnowledgeLedger,
    createKnowledgeLedger,
    earnKnowledge,
    facilityUpgradePrice,
    spendKnowledge,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import {
    PENDING_I18N_KEYS,
    buildKnowledgeLedgerView,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedgerView';

function earn(ledger: AcademyKnowledgeLedger, source: 'course' | 'outing' | 'midterm' | 'summer', amount: number, options: { refId?: string; turn?: number } = {}): AcademyKnowledgeLedger {
    const r = earnKnowledge(ledger, source, amount, options);
    if (!r.ok) throw new Error('test setup: earn failed');
    return r.ledger;
}

function spend(ledger: AcademyKnowledgeLedger, use: 'tactic' | 'facility', amount: number, turn?: number): AcademyKnowledgeLedger {
    const r = spendKnowledge(ledger, use, amount, { turn });
    if (!r.ok) throw new Error('test setup: spend failed');
    return r.ledger;
}

function incomeOf(view: ReturnType<typeof buildKnowledgeLedgerView>, group: string): number {
    const row = view.income.find((r) => r.group === group);
    if (!row) throw new Error(`缺少入帳分組 ${group}`);
    return row.amount;
}

function collectKeys(view: ReturnType<typeof buildKnowledgeLedgerView>): string[] {
    const keys: string[] = [view.titleKey, view.balanceKey, view.incomeSectionKey, view.spendSectionKey, view.recentSectionKey];
    for (const r of view.income) keys.push(r.labelKey);
    for (const r of view.spend) keys.push(r.labelKey);
    for (const r of view.recent) keys.push(r.kindKey, r.categoryKey);
    if (view.nextFacility) keys.push(view.nextFacility.needKey, view.nextFacility.statusKey);
    return keys;
}

export function createAcademyKnowledgeLedgerViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyKnowledgeLedgerView');

    suite.test('空存檔：餘額 0、各分組皆 0、最近無明細，下一級學堂為第 1 級', () => {
        const v = buildKnowledgeLedgerView(undefined);
        assert.equals(0, v.balance, '餘額');
        assert.equals(0, v.yearEarned, '本學年入帳合計');
        assert.equals(0, v.spentTotal, '花費合計');
        assert.lengthEquals(5, v.income, '入帳分組固定五組（課程、祈禱溢出、外出、期中、夏訓）');
        assert.lengthEquals(2, v.spend, '花費分組固定兩組（買戰法、升學堂）');
        assert.lengthEquals(0, v.recent, '最近明細');
        assert.isDefined(v.nextFacility, '下一級學堂');
        assert.equals(1, v.nextFacility!.level, '下一級等級');
        assert.equals(facilityUpgradePrice(1), v.nextFacility!.price, '下一級價格取自價格表');
        assert.isFalse(v.nextFacility!.affordable, '零點不足');
        assert.equals(facilityUpgradePrice(1), v.nextFacility!.shortBy, '差額即價格');
    });

    suite.test('壞帳本經 readKnowledgeLedger 修正：餘額取 earned − spent，不歸零', () => {
        const raw = { balance: 5, earned: 10, spent: 3, entries: [] };
        const v = buildKnowledgeLedgerView(raw);
        assert.equals(7, v.balance, '餘額 = earned − spent');
    });

    suite.test('本學年入帳依來源分組，只計 yearTurnRange 內的明細', () => {
        let l = createKnowledgeLedger();
        l = earn(l, 'course', 3, { turn: 2 });
        l = earn(l, 'outing', 4, { turn: 5 });
        l = earn(l, 'midterm', 6, { turn: 9 });
        l = earn(l, 'summer', 2, { turn: 12 });
        const v = buildKnowledgeLedgerView(l, { yearTurnRange: { fromTurn: 1, toTurn: 9 } });
        assert.equals(3, incomeOf(v, 'course'), '課程');
        assert.equals(4, incomeOf(v, 'outing'), '外出');
        assert.equals(6, incomeOf(v, 'midterm'), '期中');
        assert.equals(0, incomeOf(v, 'summer'), '第 12 回合的夏訓不在本學年');
        assert.equals(13, v.yearEarned, '本學年入帳合計');
        assert.equals(15, v.balance, '餘額不受學年篩選影響（全部明細之和）');
    });

    suite.test('未傳 yearTurnRange 時，全部入帳明細都算本學年', () => {
        let l = createKnowledgeLedger();
        l = earn(l, 'course', 3, { turn: 2 });
        l = earn(l, 'summer', 2, { turn: 40 });
        const v = buildKnowledgeLedgerView(l);
        assert.equals(3, incomeOf(v, 'course'), '課程');
        assert.equals(2, incomeOf(v, 'summer'), '夏訓');
        assert.equals(5, v.yearEarned, '合計');
    });

    suite.test('祈禱溢出（course＋refId goddess-prayer）拆成獨立一組，不混入課程', () => {
        let l = createKnowledgeLedger();
        l = earn(l, 'course', 2, { turn: 3 });
        l = earn(l, 'course', 5, { refId: 'goddess-prayer', turn: 18 });
        const v = buildKnowledgeLedgerView(l);
        assert.equals(2, incomeOf(v, 'course'), '課程只算一般課程');
        assert.equals(5, incomeOf(v, 'prayer'), '祈禱溢出獨立一組');
        assert.equals(7, v.yearEarned, '合計仍含祈禱溢出');
    });

    suite.test('花費依用途分組：買戰法與升學堂各自加總與筆數', () => {
        let l = createKnowledgeLedger();
        l = earn(l, 'course', 30);
        l = spend(l, 'tactic', 3, 4);
        l = spend(l, 'tactic', 4, 6);
        l = spend(l, 'facility', 5, 7);
        const v = buildKnowledgeLedgerView(l);
        const tactic = v.spend.find((r) => r.group === 'tactic');
        const facility = v.spend.find((r) => r.group === 'facility');
        assert.equals(7, tactic!.amount, '買戰法合計');
        assert.equals(2, tactic!.count, '買戰法筆數');
        assert.equals(5, facility!.amount, '升學堂合計');
        assert.equals(1, facility!.count, '升學堂筆數');
        assert.equals(12, v.spentTotal, '花費總計');
        assert.equals(18, v.balance, '餘額 = 30 − 12');
    });

    suite.test('最近明細最多 10 筆，新到舊排列', () => {
        let l = createKnowledgeLedger();
        for (let i = 1; i <= 12; i++) l = earn(l, 'course', i, { turn: i });
        const v = buildKnowledgeLedgerView(l);
        assert.lengthEquals(10, v.recent, '最近筆數');
        assert.equals(12, v.recent[0].amount, '第一筆是最新');
        assert.equals(3, v.recent[9].amount, '第十筆是第 3 筆入帳');
        assert.equals(12, v.recent[0].turn, '保留回合資訊');
    });

    suite.test('下一級學堂：點數足夠時 affordable 為真、shortBy 為 0', () => {
        const need = facilityUpgradePrice(2);
        const l = earn(createKnowledgeLedger(), 'course', need);
        const v = buildKnowledgeLedgerView(l, { facilityLevel: 1 });
        assert.equals(2, v.nextFacility!.level, '下一級為第 2 級');
        assert.equals(need, v.nextFacility!.price, '價格');
        assert.isTrue(v.nextFacility!.affordable, '足夠');
        assert.equals(0, v.nextFacility!.shortBy, '不差點數');
    });

    suite.test('下一級學堂：點數不足時 shortBy 為差額', () => {
        const need = facilityUpgradePrice(2);
        const l = earn(createKnowledgeLedger(), 'course', need - 4);
        const v = buildKnowledgeLedgerView(l, { facilityLevel: 1 });
        assert.isFalse(v.nextFacility!.affordable, '不足');
        assert.equals(4, v.nextFacility!.shortBy, '差 4 點');
        assert.equals('ui.academy.ledger.next.short', v.nextFacility!.statusKey, '狀態鍵為不足');
    });

    suite.test('學堂已達上限（第 5 級）時 nextFacility 為 null', () => {
        const v = buildKnowledgeLedgerView(earn(createKnowledgeLedger(), 'course', 999), { facilityLevel: 5 });
        assert.equals(null, v.nextFacility, '沒有下一級');
    });

    suite.test('學堂等級不合法（小數、負數、超過上限）時 nextFacility 為 null', () => {
        const l = earn(createKnowledgeLedger(), 'course', 999);
        assert.equals(null, buildKnowledgeLedgerView(l, { facilityLevel: 1.5 }).nextFacility, '小數');
        assert.equals(null, buildKnowledgeLedgerView(l, { facilityLevel: -1 }).nextFacility, '負數');
        assert.equals(null, buildKnowledgeLedgerView(l, { facilityLevel: 9 }).nextFacility, '超過上限');
    });

    suite.test('不修改傳入的存檔物件', () => {
        const l = spend(earn(createKnowledgeLedger(), 'course', 10, { turn: 1 }), 'tactic', 2, 2);
        const before = JSON.stringify(l);
        buildKnowledgeLedgerView(l, { yearTurnRange: { fromTurn: 1, toTurn: 5 }, facilityLevel: 0 });
        assert.equals(before, JSON.stringify(l), '原物件不變');
    });

    suite.test('畫面文字只用 ui.academy.ledger.* 鍵；缺的鍵全列在 PENDING_I18N_KEYS', () => {
        const l = spend(earn(createKnowledgeLedger(), 'course', 999, { refId: 'goddess-prayer', turn: 1 }), 'facility', 1, 2);
        const v = buildKnowledgeLedgerView(l, { facilityLevel: 0 });
        const zhTW = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/i18n/zh-TW.json'), 'utf8')) as Record<string, string>;
        for (const key of collectKeys(v)) {
            assert.isTrue(key.startsWith('ui.academy.ledger.'), `鍵必須在 ui.academy.ledger.* 下：${key}`);
            const exists = Object.prototype.hasOwnProperty.call(zhTW, key);
            const pending = PENDING_I18N_KEYS.indexOf(key) !== -1;
            assert.isTrue(exists || pending, `鍵既不在語系檔也不在缺鍵清單：${key}`);
        }
        for (const key of PENDING_I18N_KEYS) {
            assert.isFalse(Object.prototype.hasOwnProperty.call(zhTW, key), `缺鍵清單的鍵其實已存在：${key}`);
        }
    });

    return suite;
}
