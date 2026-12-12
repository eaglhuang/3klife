/**
 * HallPairTalk.test.ts — 大廳相鄰武將互聊（PROG-2-11395）headless 測試
 *
 * 驗證：句庫解析與四語系覆蓋、關係三分類、相鄰判定、好感門檻、機率閘、
 * 語系退回、壞檔回 null。
 */
import { TestSuite, assert } from './TestRunner';
import {
    HALL_PAIR_KINDS,
    HALL_PAIR_LOCALES,
    hallPairKindOf,
    nearbyPairIds,
    parseHallPairBook,
    pickHallPairTalk,
    type HallPairBook,
} from '../assets/scripts/core/systems/HallPairTalk';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');

function loadBook(): HallPairBook {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/hall-map/hall-pair-talk.json'), 'utf8'));
    const book = parseHallPairBook(raw);
    if (!book) throw new Error('hall-pair-talk.json 解析失敗');
    return book;
}

/** 固定回傳序列的亂數（循環），讓測試可重現 */
function seq(...values: number[]): () => number {
    let i = 0;
    return () => values[i++ % values.length];
}

const REL: Record<string, string> = { 'a__b': '義兄弟', 'a__c': '宿敵', 'a__d': '同僚' };
const relationOf = (x: string, y: string): string | null => REL[[x, y].sort().join('__')] ?? null;
const friendOf = (x: string, y: string): number => ([x, y].sort().join('__') === 'a__b' ? 80 : 10);

export function createHallPairTalkSuite(): TestSuite {
    const suite = new TestSuite('HallPairTalk (大廳相鄰武將互聊 PROG-2-11395)');

    suite.test('句庫檔解析成功，三種關係 × 四語系都至少有一組一問一答', () => {
        const book = loadBook();
        assert.isTrue(book.chance > 0 && book.chance < 1);
        for (const kind of HALL_PAIR_KINDS) {
            for (const locale of HALL_PAIR_LOCALES) {
                const list = book.parts[kind][locale] ?? [];
                assert.isTrue(list.length >= 1, `${kind}/${locale} 缺句`);
                for (const ex of list) {
                    assert.isTrue(ex.A.length > 0 && ex.B.length > 0, `${kind}/${locale} 有空句`);
                }
            }
        }
    });

    suite.test('關係字串分類：結義、敵對、其餘歸同國', () => {
        assert.equals('oath', hallPairKindOf('義兄弟'));
        assert.equals('oath', hallPairKindOf('兄弟'));
        assert.equals('rival', hallPairKindOf('宿敵'));
        assert.equals('rival', hallPairKindOf('對手'));
        assert.equals('same_court', hallPairKindOf('同僚'));
        assert.equals('same_court', hallPairKindOf('父子'));
        assert.equals('same_court', hallPairKindOf(null));
    });

    suite.test('壞檔回 null：機率越界、缺 parts 或缺某一種關係', () => {
        assert.equals(null, parseHallPairBook(null));
        assert.equals(null, parseHallPairBook({ chance: 2, minDistance: 110, minFriendship: 40, parts: {} }));
        assert.equals(null, parseHallPairBook({ chance: 0.2, minDistance: 110, minFriendship: 40 }));
        assert.equals(null, parseHallPairBook({ chance: 0.2, minDistance: 110, minFriendship: 40, parts: { oath: {}, rival: {} } }));
    });

    suite.test('相鄰判定：距離以內才成對，超過的不算，結果穩定', () => {
        const pairs = nearbyPairIds([
            { id: 'b', x: 100, y: 0 },
            { id: 'a', x: 0, y: 0 },
            { id: 'c', x: 500, y: 0 },
        ], 110);
        assert.equals(1, pairs.length);
        assert.equals('a', pairs[0][0]);
        assert.equals('b', pairs[0][1]);
    });

    suite.test('機率閘沒中（random ≥ chance）回 null', () => {
        const book: HallPairBook = { ...loadBook(), chance: 0.25 };
        const pick = pickHallPairTalk({ pairs: [['a', 'b']], book, relationOf, friendshipOf: friendOf, locale: 'zh-TW', random: seq(0.9) });
        assert.equals(null, pick);
    });

    suite.test('好感不到門檻的組合不說；沒有任何合格組合回 null', () => {
        const book: HallPairBook = { ...loadBook(), chance: 1 };
        const pick = pickHallPairTalk({ pairs: [['a', 'c'], ['a', 'd']], book, relationOf, friendshipOf: friendOf, locale: 'zh-TW', random: seq(0) });
        assert.equals(null, pick);
    });

    suite.test('合格組合依關係挑句：義兄弟走結義句，同時給甲乙兩句', () => {
        const book = loadBook();
        const open: HallPairBook = { ...book, chance: 1, minFriendship: 40 };
        const pick = pickHallPairTalk({ pairs: [['a', 'b']], book: open, relationOf, friendshipOf: friendOf, locale: 'zh-TW', random: seq(0, 0) });
        assert.isTrue(pick !== null);
        assert.equals('oath', pick!.kind);
        assert.equals('a', pick!.first);
        assert.equals('b', pick!.second);
        const expected = book.parts.oath['zh-TW']![0];
        assert.equals(expected.A, pick!.firstText);
        assert.equals(expected.B, pick!.secondText);
    });

    suite.test('未知語系退回 zh-TW 句庫', () => {
        const book: HallPairBook = { ...loadBook(), chance: 1 };
        const pick = pickHallPairTalk({ pairs: [['a', 'c']], book, relationOf, friendshipOf: () => 99, locale: 'fr', random: seq(0, 0) });
        assert.equals('rival', pick!.kind);
        assert.equals(book.parts.rival['zh-TW']![0].A, pick!.firstText);
    });

    suite.test('沒有句庫（book 為 null）或沒有相鄰組合回 null', () => {
        assert.equals(null, pickHallPairTalk({ pairs: [['a', 'b']], book: null, relationOf, friendshipOf: friendOf, locale: 'zh-TW', random: seq(0) }));
        assert.equals(null, pickHallPairTalk({ pairs: [], book: loadBook(), relationOf, friendshipOf: friendOf, locale: 'zh-TW', random: seq(0) }));
    });

    return suite;
}
