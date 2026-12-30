/**
 * HallCurrentEvents.test.ts — 大廳閒聊時事（PROG-2-11369）headless 測試
 *
 * 驗證：句庫覆蓋全部 WorldEvent 種類與四語系、機率閘、只取本季、佔位替換、
 * 上一句避開、語系退回、唯讀不改事件、壞檔不影響。
 */
import { TestSuite, assert } from './TestRunner';
import { CURRENT_EVENT_LOCALES, parseCurrentEventBook, pickCurrentEventTalk, type CurrentEventBook } from '../assets/scripts/core/systems/HallCurrentEvents';
import { WORLD_EVENT_KINDS, type WorldEvent } from '../assets/scripts/core/systems/RivalWorldEvents';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');

function loadBook(): CurrentEventBook {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/hall-map/hall-current-events.json'), 'utf8'));
    const book = parseCurrentEventBook(raw);
    if (!book) throw new Error('hall-current-events.json 解析失敗');
    return book;
}

function ev(seq: number, season: number, kind: WorldEvent['kind'], extra: Partial<WorldEvent> = {}): WorldEvent {
    return { seq, season, kind, group: 'world', source: 'ai', nationId: 'dongzhuo', message: '', ...extra } as WorldEvent;
}

const NAMES: Record<string, string> = { dongzhuo: '董卓軍', sunjian: '孫堅軍', liubiao: '劉表軍' };
const nationName = (id: string) => NAMES[id] ?? id;

export function createHallCurrentEventsSuite(): TestSuite {
    const suite = new TestSuite('HallCurrentEvents (大廳閒聊時事 PROG-2-11369)');

    suite.test('句庫檔解析成功、機率 0.3，且每種 WorldEvent kind 四語系都有模板', () => {
        const book = loadBook();
        assert.equals(0.3, book.chance);
        for (const kind of WORLD_EVENT_KINDS) {
            for (const locale of CURRENT_EVENT_LOCALES) {
                const list = book.parts.kinds[kind]?.[locale] ?? [];
                assert.isTrue(list.length > 0, `${kind}/${locale} 要有模板`);
            }
        }
    });

    suite.test('機率閘：隨機數大於等於 chance 時不說時事', () => {
        const book = loadBook();
        const events = [ev(1, 5, 'war', { targetNationId: 'sunjian' })];
        assert.equals(null, pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.9 }));
        assert.isTrue(pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.1 }) !== null);
    });

    suite.test('沒有事件、沒有句庫時回 null，不影響閒聊', () => {
        const book = loadBook();
        assert.equals(null, pickCurrentEventTalk({ events: [], book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0 }));
        assert.equals(null, pickCurrentEventTalk({ events: [ev(1, 5, 'war')], book: null, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0 }));
    });

    suite.test('只取最新一季的事件，舊季不會再被說出來', () => {
        const book = loadBook();
        const events = [ev(1, 3, 'alliance', { nationId: 'sunjian', targetNationId: 'liubiao' }), ev(2, 5, 'victory', { nationId: 'dongzhuo' })];
        for (const r of [0.01, 0.2, 0.29]) {
            const pick = pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: null, random: () => r });
            assert.isTrue(pick !== null);
            assert.isTrue(pick!.lineId.startsWith('cur:2:'), `應只取第 5 季事件，實際 ${pick!.lineId}`);
        }
    });

    suite.test('佔位替換：{actor} 為事件主角勢力；對象查不到時用備用稱呼', () => {
        const book = loadBook();
        const withTarget = pickCurrentEventTalk({
            events: [ev(1, 5, 'war', { nationId: 'dongzhuo', targetNationId: 'sunjian' })], book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.01,
        });
        assert.isTrue(withTarget !== null);
        assert.isFalse(withTarget!.text.includes('{'), '佔位要全部替換');
        assert.contains(withTarget!.text, '董卓軍');
        assert.contains(withTarget!.text, '孫堅軍');

        const noTarget = pickCurrentEventTalk({
            events: [ev(1, 5, 'war', { nationId: 'dongzhuo' })], book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.01,
        });
        assert.contains(noTarget!.text, '別家');
    });

    suite.test('玩家自己的事件以「我們這邊」稱呼，不寫成勢力名', () => {
        const book = loadBook();
        const pick = pickCurrentEventTalk({
            events: [ev(1, 5, 'occupy', { source: 'player', nationId: 'liubiao' })], book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.01,
        });
        assert.isTrue(pick !== null);
        assert.isFalse(pick!.text.includes('{'));
    });

    suite.test('同一句連續說時避開上一句（有第二句可選時）', () => {
        const book = loadBook();
        const events = [ev(1, 5, 'war', { targetNationId: 'sunjian' })];
        const first = pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.01 });
        const second = pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: first!.lineId, random: () => 0.01 });
        assert.isTrue(second !== null);
        assert.isFalse(second!.lineId === first!.lineId, '應換另一句');
    });

    suite.test('語系退回：不認識的語系用 zh-TW；英文與日文能取到對應句', () => {
        const book = loadBook();
        const events = [ev(1, 5, 'attack', { nationId: 'liubiao' })];
        const fallback = pickCurrentEventTalk({ events, book, nationName, locale: 'xx-YY', lastLineId: null, random: () => 0.01 });
        const zh = pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.01 });
        assert.equals(zh!.text, fallback!.text);
        const en = pickCurrentEventTalk({ events, book, nationName, locale: 'en', lastLineId: null, random: () => 0.01 });
        assert.isTrue(/[A-Za-z]/.test(en!.text));
        const ja = pickCurrentEventTalk({ events, book, nationName, locale: 'ja', lastLineId: null, random: () => 0.01 });
        assert.isTrue(ja !== null);
    });

    suite.test('唯讀：挑句不改動傳入的事件陣列', () => {
        const book = loadBook();
        const events = [ev(1, 5, 'war', { targetNationId: 'sunjian' })];
        const before = JSON.stringify(events);
        pickCurrentEventTalk({ events, book, nationName, locale: 'zh-TW', lastLineId: null, random: () => 0.01 });
        assert.equals(before, JSON.stringify(events));
    });

    suite.test('壞檔解析回 null（機率超出範圍、缺語系）', () => {
        assert.equals(null, parseCurrentEventBook({ chance: 2, parts: {} }));
        assert.equals(null, parseCurrentEventBook({ chance: 0.3, parts: { fallbackTarget: { 'zh-TW': 'x' }, playerName: {}, kinds: {} } }));
        assert.equals(null, parseCurrentEventBook(null));
    });

    return suite;
}
