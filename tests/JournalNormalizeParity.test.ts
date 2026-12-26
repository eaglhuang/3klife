/**
 * JournalNormalizeParity.test.ts - 日誌讀檔校正改成一次掃描後，輸出要與舊實作逐字相同。
 * 舊實作（逐筆 appendJournalEntry、每筆整份重拷貝）留在本檔當對照。
 */
import { assert, TestSuite } from './TestRunner';
import { appendJournalEntry, createEmptyJournal, type JournalEntry } from '../assets/scripts/core/systems/JournalLog';
import { normalizeJournalEntries } from '../assets/scripts/core/systems/LifespanSave';

function legacyNormalize(raw: unknown): JournalEntry[] {
    if (!Array.isArray(raw)) return [];
    let state = createEmptyJournal();
    for (const item of raw) {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
        const result = appendJournalEntry(state, item as unknown as Parameters<typeof appendJournalEntry>[1]);
        if (result.ok) state = result.state;
    }
    return state.entries;
}

/** JSON.stringify 會漏掉值為 undefined 的鍵，另外把鍵名與順序一起比 */
function exact(entries: JournalEntry[]): string {
    return JSON.stringify(entries) + '|' + entries.map((e) => Object.keys(e).join(',')).join(';');
}

function entry(i: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        entryId: `JR_${i}`,
        timestamp: `2026-04-11T06:00:${String(i % 60).padStart(2, '0')}`,
        category: ['BATTLE', 'DISPATCH', 'INTERACTION', 'GROWTH', 'SYSTEM'][i % 5],
        relatedGeneralUids: [`G${i % 7}`],
        priority: i % 101,
        summary: `第 ${i} 筆`,
        ...extra,
    };
}

function same(raw: unknown): void {
    const before = JSON.stringify(raw);
    assert.equals(exact(legacyNormalize(raw)), exact(normalizeJournalEntries(raw)));
    assert.equals(before, JSON.stringify(raw), '輸入不可被改');
}

export function createJournalNormalizeParitySuite(): TestSuite {
    const suite = new TestSuite('JournalNormalizeParity');

    suite.test('non-array input', () => {
        for (const raw of [undefined, null, 'x', 3, {}]) same(raw);
    });

    suite.test('duplicate ids keep the first accepted one, a rejected one does not reserve its id', () => {
        const raw = [entry(1), entry(1, { summary: '重複' }), entry(2, { priority: 500 }), entry(2), entry(2, { summary: '再重複' })];
        same(raw);
        assert.equals(2, normalizeJournalEntries(raw).length);
    });

    suite.test('bad data', () => {
        same([
            null, 7, 'text', [], {},
            entry(1, { entryId: '' }), entry(2, { entryId: 5 }), entry(3, { timestamp: 'yesterday' }), entry(4, { category: 'NOPE' }),
            entry(5, { priority: NaN }), entry(6, { summary: '   ' }), entry(7, { sourceActionSeqRange: [3, 1] }), entry(8, { sourceActionSeqRange: [1] }),
            entry(9, { reaction: { text: '', source: 'TEMPLATE' } }), entry(10, { reaction: { text: '好', source: 'OTHER' } }),
            entry(11, { reaction: { text: '好', source: 'PERSONAL', extra: 1 } }), entry(12, { summaryKey: '', summaryArgs: ['a'] }),
            entry(13, { summaryKey: 'k', summaryArgs: [1] }), entry(14, { summaryArgs: ['orphan'] }),
            entry(15, { summaryKey: 'k', summaryArgs: ['a', 'b'], sourceActionSeqRange: [1, 4], visibility: 'HIDDEN', snapshotRef: 's1', unknownField: { n: 1 } }),
            { summary: '鍵順序不同', priority: 1, relatedGeneralUids: 'ab', category: 'SYSTEM', timestamp: '2026-01-01T00:00:00', entryId: 'ORDER', visibility: undefined },
            entry(16),
        ]);
    });

    suite.test('priority limits are cut the same way', () => {
        const raw = [entry(1, { priority: -1 }), entry(2, { priority: 0 }), entry(3, { priority: 100 }), entry(4, { priority: 101 })];
        same(raw);
        assert.equals(2, normalizeJournalEntries(raw).length);
    });

    suite.test('missing relatedGeneralUids throws in both', () => {
        const raw = [entry(1, { relatedGeneralUids: undefined })];
        const throws = (job: () => unknown): boolean => { try { job(); return false; } catch { return true; } };
        assert.isTrue(throws(() => legacyNormalize(raw)));
        assert.isTrue(throws(() => normalizeJournalEntries(raw)));
    });

    suite.test('800 entries match and are all kept (no length cap)', () => {
        const raw = Array.from({ length: 800 }, (_, i) => entry(i, i % 9 === 0 ? { entryId: `JR_${i - 1}`, sourceActionSeqRange: [i, i + 1] } : {}));
        same(raw);
    });

    suite.test('20000 entries are handled in one pass', () => {
        const raw = Array.from({ length: 20000 }, (_, i) => entry(i));
        const started = Date.now();
        assert.equals(20000, normalizeJournalEntries(raw).length);
        assert.isTrue(Date.now() - started < 5000, '舊作法在這個量要幾分鐘');
    });

    return suite;
}
