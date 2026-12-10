/**
 * AcademyReportCards.test.ts — 學府結業成績單的保留／重修／定型、舊存檔讀取、歷屆名冊列（純邏輯單元測試，尚未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildAcademyRecordRow,
    buildAcademyReportCard,
    checkAcademyRetake,
    commitAcademyReportCard,
    keepAcademyReportCard,
    readAcademyReportBooks,
    type AcademyReportBooks,
    type AcademyReportCardInput,
} from '../assets/scripts/core/systems/nurture/AcademyReportCards';
import type { AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { nurtureGraduationRows, parseGraduationTags } from '../assets/scripts/ui/core/NurtureGraduationView';

function statsOf(str: number, lea: number, int: number, pol: number, cha: number): AcademyStats {
    return { str, lea, int, pol, cha };
}

function inputOf(childId: string, startSeason: number, stats: AcademyStats = statsOf(160, 160, 160, 160, 160)): AcademyReportCardInput {
    return { childId, academyId: 'ACAD_YINGCHUAN', stats, startSeason, endSeason: startSeason + 36 };
}

export function createAcademyReportCardsSuite(): TestSuite {
    const suite = new TestSuite('AcademyReportCards (G16 報告卡／名冊)');

    suite.test('評級邊界沿用學府門檻（S>=602、A>=569、B>=530；兩學年 12/10 依模擬報告校準）', () => {
        // 前四維固定 200（各 100 分），第五維 >200 時 100 + floor((stat-200)/4)
        const grade = (stats: AcademyStats) => buildAcademyReportCard(inputOf('c', 1, stats)).grade;
        assert.equals('S', grade(statsOf(200, 200, 200, 200, 624)));  // 606
        assert.equals('A', grade(statsOf(200, 200, 200, 200, 623)));  // 605
        assert.equals('A', grade(statsOf(200, 200, 200, 200, 488)));  // 572
        assert.equals('B', grade(statsOf(200, 200, 200, 200, 487)));  // 571
        assert.equals('B', grade(statsOf(200, 200, 200, 200, 280)));  // 520
        assert.equals('B', grade(statsOf(200, 200, 200, 200, 280)));  // 520
        assert.equals('C', grade(statsOf(200, 200, 200, 200, 279)));  // 519
    });

    suite.test('RatingScore 每維 200 內 floor(stat/2)、200 以上每 4 點 1 分，總和與 statTotal 正確', () => {
        const card = buildAcademyReportCard(inputOf('c', 1, statsOf(999, 200, 61, 0, 40)));
        assert.equals((100 + 199) + 100 + 30 + 0 + 20, card.ratingScore);   // 999 → 100 + floor(799/4)=299
        assert.equals(999 + 200 + 61 + 0 + 40, card.statTotal);
    });

    suite.test('標籤取實力層最高兩項，職能路線另加一個；不修改輸入', () => {
        const stats = statsOf(300, 200, 10, 0, 0);
        const plain = buildAcademyReportCard(inputOf('c', 1, stats));
        assert.equals('猛將預備', plain.tags[0]);
        assert.equals('統帥預備', plain.tags[1]);
        assert.lengthEquals(2, plain.tags);
        const warrior = buildAcademyReportCard({ ...inputOf('c', 1, stats), careerClass: 'Warrior' });
        assert.lengthEquals(3, warrior.tags);
        assert.equals('武官路線', warrior.tags[2]);
        assert.equals(300, stats.str);
        assert.isTrue(plain.stats !== stats);
    });

    suite.test('保留成績單 FIFO 上限 3 份，超過丟最舊的', () => {
        let books: AcademyReportBooks = {};
        for (const season of [1, 2, 3, 4]) {
            books = keepAcademyReportCard(books, buildAcademyReportCard(inputOf('kid', season)));
        }
        const cards = books.kid.cards;
        assert.lengthEquals(3, cards);
        assert.equals(2, cards[0].startSeason);
        assert.equals(4, cards[2].startSeason);
        assert.isFalse(books.kid.committed);
    });

    suite.test('重修需要保留中的成績單；沒有或已定型都拒絕', () => {
        assert.equals('no-card', (() => {
            const r = checkAcademyRetake({}, 'kid');
            return r.ok ? 'ok' : r.reason;
        })());
        const kept = keepAcademyReportCard({}, buildAcademyReportCard(inputOf('kid', 1)));
        assert.isTrue(checkAcademyRetake(kept, 'kid').ok);
        const { books: locked } = commitAcademyReportCard(kept, 'kid', 0);
        const denied = checkAcademyRetake(locked, 'kid');
        assert.isFalse(denied.ok);
        assert.equals('committed', denied.ok ? 'ok' : denied.reason);
    });

    suite.test('定型後不能再保留或再定型；索引不合法拋錯', () => {
        let books: AcademyReportBooks = keepAcademyReportCard({}, buildAcademyReportCard(inputOf('kid', 1)));
        books = keepAcademyReportCard(books, buildAcademyReportCard(inputOf('kid', 2)));
        assert.throws(() => commitAcademyReportCard(books, 'kid', 2));
        const { card, books: locked } = commitAcademyReportCard(books, 'kid', 1);
        assert.equals(2, card.startSeason);
        assert.isTrue(locked.kid.committed);
        assert.lengthEquals(0, locked.kid.cards);
        assert.throws(() => keepAcademyReportCard(locked, buildAcademyReportCard(inputOf('kid', 3))));
        assert.throws(() => commitAcademyReportCard(locked, 'kid', 0));
    });

    suite.test('定型只影響該子嗣，其他子嗣的簿子不動', () => {
        let books: AcademyReportBooks = keepAcademyReportCard({}, buildAcademyReportCard(inputOf('a', 1)));
        books = keepAcademyReportCard(books, buildAcademyReportCard(inputOf('b', 1)));
        const { books: after } = commitAcademyReportCard(books, 'a', 0);
        assert.isTrue(after.a.committed);
        assert.isFalse(after.b.committed);
        assert.lengthEquals(1, after.b.cards);
    });

    suite.test('舊存檔沒有成績單欄位時視為空，不報錯', () => {
        assert.lengthEquals(0, Object.keys(readAcademyReportBooks(undefined)));
        assert.lengthEquals(0, Object.keys(readAcademyReportBooks(null)));
        assert.lengthEquals(0, Object.keys(readAcademyReportBooks('壞掉的字串')));
        assert.lengthEquals(0, Object.keys(readAcademyReportBooks([])));
        const card = buildAcademyReportCard(inputOf('kid', 1));
        const books = readAcademyReportBooks({
            kid: { cards: [card, { bogus: true }, null], committed: false },
            other: 'bad',
            ghost: { committed: true, cards: [card] },
        });
        assert.lengthEquals(1, books.kid.cards);
        assert.isFalse('other' in books);
        assert.isTrue(books.ghost.committed);
        assert.lengthEquals(0, books.ghost.cards);
        assert.isTrue(checkAcademyRetake(books, 'kid').ok);
    });

    suite.test('存檔往返後成績單保持不變', () => {
        const books = keepAcademyReportCard({}, buildAcademyReportCard(inputOf('kid', 5)));
        const reloaded = readAcademyReportBooks(JSON.parse(JSON.stringify(books)));
        assert.equals(JSON.stringify(books), JSON.stringify(reloaded));
    });

    suite.test('歷屆名冊列標 source=academy，欄位與培育格式對齊，可被既有檢視列讀取', () => {
        const card = buildAcademyReportCard(inputOf('kid', 7, statsOf(200, 200, 200, 200, 680)));
        const row = buildAcademyRecordRow(card);
        assert.equals('academy', row.source ?? '');
        assert.equals('S', row.rating);
        assert.equals('kid', row.child_uid);
        assert.equals(7, row.start_season);
        assert.equals(43, row.end_season);
        assert.equals(null, row.tp_total);
        assert.equals(null, row.revelation_level);
        assert.equals(JSON.stringify(card.stats), row.final_stats_json);
        assert.equals(JSON.stringify(card.tags), row.graduation_tags_json);
        assert.equals(JSON.stringify(card.tags), JSON.stringify(parseGraduationTags(row.graduation_tags_json)));
        const views = nurtureGraduationRows([row]);
        assert.lengthEquals(1, views);
        assert.equals('評級 S', views[0].ratingText);
    });

    return suite;
}
