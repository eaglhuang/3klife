/**
 * CityLedgerLayout.test.ts — 各城總表（v66）假資料、排序、箭頭、節點池的純邏輯測試
 */
import { assert, TestSuite } from './TestRunner';
import {
    arrowOf,
    buildFakeLedger,
    formatLedgerNum,
    growthRateOf,
    hasTrouble,
    ledgerPoolSize,
    LEDGER_CITY_ROW_H,
    ledgerDelta,
    ledgerTotals,
    LEDGER_POOL_BUFFER,
    sortLedgerRows,
    troubleCount,
    type CityLedgerRow,
} from '../assets/scripts/core/economy/CityLedgerFake';

const VIEW_H = 502;

function firstNonTroubleIndex(rows: readonly CityLedgerRow[]): number {
    const i = rows.findIndex((r) => !hasTrouble(r));
    return i < 0 ? rows.length : i;
}

export function createCityLedgerLayoutSuite(): TestSuite {
    const suite = new TestSuite('CityLedgerLayout');

    suite.test('假資料：至少 34 城、id 不重複、中文名不是拼音 id', () => {
        const snap = buildFakeLedger();
        assert.greaterOrEqual(34, snap.rows.length, '城數應 ≥ 34');
        const ids = new Set(snap.rows.map((r) => r.id));
        assert.equals(snap.rows.length, ids.size, 'id 不可重複');
        snap.rows.forEach((r) => {
            assert.isTrue(r.name.length > 0 && r.name !== r.id, `城名應為中文：${r.id}`);
        });
    });

    suite.test('假資料：同一份種子每次產生一樣', () => {
        assert.equals(JSON.stringify(buildFakeLedger()), JSON.stringify(buildFakeLedger()));
    });

    suite.test('排序 收入高：有狀況的城排前面，其餘依金收入由大到小', () => {
        const sorted = sortLedgerRows(buildFakeLedger().rows, 'income');
        const cut = firstNonTroubleIndex(sorted);
        assert.isTrue(cut > 0 && cut < sorted.length, '應同時有有狀況與無狀況的城');
        for (let i = cut; i < sorted.length; i++) assert.isFalse(hasTrouble(sorted[i]), `第 ${i} 城不應有狀況`);
        for (let i = 1; i < cut; i++) assert.isTrue(sorted[i - 1].income >= sorted[i].income, '有狀況組內應依收入排');
        for (let i = cut + 1; i < sorted.length; i++) assert.isTrue(sorted[i - 1].income >= sorted[i].income, '一般組內應依收入排');
    });

    suite.test('排序 成長快：有狀況的城仍排前面，其餘依人口成長率由大到小', () => {
        const sorted = sortLedgerRows(buildFakeLedger().rows, 'growth');
        const cut = firstNonTroubleIndex(sorted);
        for (let i = 0; i < cut; i++) assert.isTrue(hasTrouble(sorted[i]), `第 ${i} 城應為有狀況`);
        for (let i = cut + 1; i < sorted.length; i++) {
            assert.isTrue(growthRateOf(sorted[i - 1]) >= growthRateOf(sorted[i]), '一般組內應依成長率排');
        }
    });

    suite.test('排序 有狀況：狀況數多的排前，同數以 id 穩定', () => {
        const sorted = sortLedgerRows(buildFakeLedger().rows, 'trouble');
        for (let i = 1; i < sorted.length; i++) {
            const a = sorted[i - 1];
            const b = sorted[i];
            const ta = troubleCount(a.trouble);
            const tb = troubleCount(b.trouble);
            assert.isTrue(ta >= tb, '狀況數應由多到少');
            if (ta === tb) assert.isTrue(a.id <= b.id, '同數應依 id 排');
        }
        assert.isTrue(hasTrouble(sorted[0]), '第一城應有狀況');
    });

    suite.test('排序 不改動傳入的陣列', () => {
        const rows = buildFakeLedger().rows;
        const before = rows.map((r) => r.id).join(',');
        sortLedgerRows(rows, 'income');
        assert.equals(before, rows.map((r) => r.id).join(','));
    });

    suite.test('箭頭：只有差額不為 0 才有箭頭', () => {
        assert.equals(null, arrowOf(0));
        assert.equals('up', arrowOf(5));
        assert.equals('down', arrowOf(-3));
        const rows = buildFakeLedger().rows;
        let withArrow = 0;
        let withoutArrow = 0;
        rows.forEach((r) => {
            const d = ledgerDelta(r.now, r.lastYear);
            [d.pop, d.gold, d.grain].forEach((v) => {
                if (v === 0) {
                    assert.equals(null, arrowOf(v));
                    withoutArrow++;
                } else {
                    assert.isTrue(arrowOf(v) !== null, '有差額就要有箭頭');
                    withArrow++;
                }
            });
        });
        assert.isTrue(withArrow > 0, '假資料應有有差額的箭頭');
        assert.isTrue(withoutArrow > 0, '假資料應有沒變的欄位（不放箭頭）');
    });

    suite.test('總計：下季預估 = 本季 + 比上季；比上季 = 本季 − 上季加總', () => {
        const rows = buildFakeLedger().rows;
        const t = ledgerTotals(rows);
        const sumPop = rows.reduce((s, r) => s + r.now.pop, 0);
        const sumLastPop = rows.reduce((s, r) => s + r.lastSeason.pop, 0);
        assert.equals(sumPop, t.now.pop);
        assert.equals(sumPop - sumLastPop, t.vsLastSeason.pop);
        assert.equals(t.now.gold + t.vsLastSeason.gold, t.nextEstimate.gold);
    });

    suite.test('節點池：數量不超過可見列數＋緩衝，34 城以上也不會每城一個', () => {
        const visible = Math.ceil(VIEW_H / LEDGER_CITY_ROW_H);
        const pool = ledgerPoolSize(34, VIEW_H, LEDGER_CITY_ROW_H);
        assert.isTrue(pool > 0, '池不可為 0');
        assert.isTrue(pool <= visible + LEDGER_POOL_BUFFER, `池 ${pool} 超過 可見 ${visible}＋緩衝 ${LEDGER_POOL_BUFFER}`);
        assert.isTrue(pool < 34, '34 城時池應小於城數');
        assert.equals(3, ledgerPoolSize(3, VIEW_H, LEDGER_CITY_ROW_H), '城數少於池時以城數為準');
        assert.equals(0, ledgerPoolSize(0, VIEW_H, LEDGER_CITY_ROW_H));
    });

    suite.test('數字縮寫：萬以上用 X.X萬', () => {
        assert.equals('1.2萬', formatLedgerNum(12345));
        assert.equals('987', formatLedgerNum(987.4));
        assert.equals('-1.0萬', formatLedgerNum(-10000));
    });

    return suite;
}
