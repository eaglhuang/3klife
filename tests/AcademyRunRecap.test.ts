/**
 * AcademyRunRecap.test.ts — 學府結業回顧卡（台詞庫完整性、四語系、5 行重點、總評挑選）測試。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_RUN_RECAP_CONFIG,
    ACADEMY_RECAP_LANGS,
    buildRunRecap,
    pickAcademyRunRecapClosing,
    type AcademyRecapLang,
    type AcademyRunRecapInput,
} from '../assets/scripts/core/systems/nurture/AcademyRunRecap';

const GRADES = ['S', 'A', 'B', 'C'] as const;
const STAT_KEYS = ['str', 'lea', 'int', 'pol', 'cha'] as const;

/** 某評級所有無條件預設句的 id */
function defaultIdsOf(grade: (typeof GRADES)[number]): string[] {
    return ACADEMY_RUN_RECAP_CONFIG.closing
        .filter((c) => c.grade === grade && c.requires.length === 0)
        .map((c) => c.id);
}

const TITLE = { 'zh-TW': '龍門少年', 'zh-CN': '龙门少年', ja: '龍門の少年', en: 'Gate Youth' };
const MENTOR = { 'zh-TW': '諸葛瑾', 'zh-CN': '诸葛瑾', ja: '諸葛瑾', en: 'Zhuge Jin' };
const RIVAL = { 'zh-TW': '周瑜少年', 'zh-CN': '周瑜少年', ja: '周瑜の少年', en: 'Young Zhou Yu' };

function input(over: Partial<AcademyRunRecapInput> = {}): AcademyRunRecapInput {
    return {
        grade: 'A',
        titleName: TITLE,
        mentorGratitude: 60,
        topMentorName: MENTOR,
        achievementIds: ['ach.academy.first_graduation'],
        rival: null,
        topStat: { key: 'int', value: 88 },
        midtermPerfect: false,
        flawlessYear: false,
        ...over,
    };
}

export function createAcademyRunRecapSuite(): TestSuite {
    const suite = new TestSuite('AcademyRunRecap (學府結業回顧卡)');
    const cfg = ACADEMY_RUN_RECAP_CONFIG;

    suite.test('台詞庫四個評級都有 withTitle／noTitle，且四語系都有非空文字', () => {
        for (const grade of GRADES) {
            const r = cfg.rating[grade];
            for (const lang of ACADEMY_RECAP_LANGS) {
                assert.isTrue(r.withTitle[lang].trim().length > 0, `${grade} withTitle ${lang}`);
                assert.isTrue(r.noTitle[lang].trim().length > 0, `${grade} noTitle ${lang}`);
            }
        }
    });

    suite.test('五個屬性都有四語系名稱，且 en 不含中文字（真翻譯，不用佔位）', () => {
        const cjk = /[一-鿿]/;
        for (const key of STAT_KEYS) {
            const label = cfg.statLabels[key];
            assert.isTrue(label['zh-TW'].length > 0 && label.ja.length > 0, `${key} label`);
            assert.isFalse(cjk.test(label.en), `${key} en 含中文：${label.en}`);
        }
    });

    suite.test('總評台詞每個評級都有 6 句無條件預設句，id 不重複，四語系齊全', () => {
        const ids = new Set(cfg.closing.map((c) => c.id));
        assert.equals(cfg.closing.length, ids.size, 'closing id 重複');
        for (const grade of GRADES) {
            const defaults = cfg.closing.filter((c) => c.grade === grade && c.requires.length === 0);
            assert.equals(6, defaults.length, `${grade} 預設句數`);
        }
        for (const c of cfg.closing) {
            for (const lang of ACADEMY_RECAP_LANGS) {
                assert.isTrue(c.text[lang].trim().length > 0, `${c.id} ${lang}`);
            }
        }
    });

    suite.test('回顧卡固定 5 行重點與一句總評，各語系都能輸出', () => {
        for (const lang of ACADEMY_RECAP_LANGS) {
            const card = buildRunRecap(input(), lang);
            assert.equals(5, card.highlights.length, `${lang} 行數`);
            for (const line of card.highlights) assert.isTrue(line.trim().length > 0, `${lang} 空行`);
            assert.isTrue(card.summary.trim().length > 0, `${lang} summary`);
        }
    });

    suite.test('英文輸出的最高屬性行與稱號行使用英文，不含中文字', () => {
        const card = buildRunRecap(input({ grade: 'S' }), 'en');
        assert.isTrue(card.highlights[0].includes('Gate Youth'), card.highlights[0]);
        assert.isTrue(card.highlights[1].includes('Intellect'), card.highlights[1]);
        assert.isTrue(card.highlights[1].includes('88'), card.highlights[1]);
        const cjk = /[一-鿿]/;
        for (const line of [...card.highlights, card.summary]) {
            assert.isFalse(cjk.test(line), `en 含中文：${line}`);
        }
    });

    suite.test('沒有稱號時評級行改用 noTitle，不出現稱號占位', () => {
        const card = buildRunRecap(input({ grade: 'C', titleName: null }), 'zh-TW');
        assert.equals(cfg.rating.C.noTitle['zh-TW'], card.highlights[0]);
        assert.isFalse(card.highlights[0].includes('{title}'));
    });

    suite.test('沒有師恩或沒有教官時顯示 none 句，不出現占位符', () => {
        const none = buildRunRecap(input({ mentorGratitude: 0, topMentorName: null }), 'zh-TW');
        assert.equals(cfg.mentor.none['zh-TW'], none.highlights[2]);
        const some = buildRunRecap(input({ mentorGratitude: 60 }), 'zh-TW');
        assert.isTrue(some.highlights[2].includes('60') && some.highlights[2].includes('諸葛瑾'), some.highlights[2]);
    });

    suite.test('成就行：0 項用 none、1 項用 one、多項用 many 並帶首項名稱與數量', () => {
        const zero = buildRunRecap(input({ achievementIds: [] }), 'zh-TW');
        assert.equals(cfg.achievement.none['zh-TW'], zero.highlights[3]);
        const one = buildRunRecap(input({ achievementIds: ['ach.academy.first_graduation'] }), 'zh-TW');
        assert.isTrue(one.highlights[3].includes('初出茅廬'), one.highlights[3]);
        const many = buildRunRecap(
            input({ achievementIds: ['ach.academy.first_graduation', 'ach.academy.first_s_grade'] }),
            'zh-TW',
        );
        assert.isTrue(many.highlights[3].includes('2'), many.highlights[3]);
        assert.isTrue(many.highlights[3].includes('初出茅廬'), many.highlights[3]);
    });

    suite.test('不認得的成就 id 不會把原始 id 顯示給玩家', () => {
        const card = buildRunRecap(input({ achievementIds: ['ach.unknown.nope'] }), 'zh-TW');
        const text = JSON.stringify(card);
        assert.isTrue(!text.includes('ach.unknown.nope') && !/\{\w+\}/.test(text), '不可出現原始 id 或占位符');
    });

    suite.test('勁敵行：none／win／lose／draw 四種結果各自用對應句', () => {
        assert.equals(
            cfg.rival.none['zh-TW'],
            buildRunRecap(input({ rival: null }), 'zh-TW').highlights[4],
        );
        for (const result of ['win', 'lose', 'draw'] as const) {
            const card = buildRunRecap(input({ rival: { name: RIVAL, result } }), 'zh-TW');
            assert.equals(cfg.rival[result]['zh-TW'].replace('{rival}', RIVAL['zh-TW']), card.highlights[4]);
        }
    });

    suite.test('總評依評級：S 無特徵時回預設句，S 有整年零失敗時回 flawless 句', () => {
        const plain = buildRunRecap(input({ grade: 'S' }), 'zh-TW');
        assert.isTrue(defaultIdsOf('S').includes(plain.closingId), plain.closingId);
        const flawless = buildRunRecap(input({ grade: 'S', flawlessYear: true }), 'zh-TW');
        assert.equals('closing.S.flawless', flawless.closingId);
        assert.equals(cfg.closing.find((c) => c.id === 'closing.S.flawless')!.text['zh-TW'], flawless.summary);
    });

    suite.test('總評特徵優先序固定：同時有 flawless 與勁敵勝利時，S 取 flawless 句', () => {
        const card = buildRunRecap(
            input({ grade: 'S', flawlessYear: true, rival: { name: RIVAL, result: 'win' } }),
            'zh-TW',
        );
        assert.equals('closing.S.flawless', card.closingId);
        assert.isTrue(card.traits.includes('flawlessYear') && card.traits.includes('rivalWon'));
    });

    suite.test('勁敵落敗不算 rivalWon，不會挑到勝利的總評句', () => {
        const card = buildRunRecap(input({ grade: 'A', rival: { name: RIVAL, result: 'lose' } }), 'zh-TW');
        assert.isTrue(defaultIdsOf('A').includes(card.closingId), card.closingId);
        assert.isFalse(card.traits.includes('rivalWon'));
    });

    suite.test('6 句預設句會被輪流挑到，每句都可達，且同一種子永遠同一句', () => {
        const reached = new Set<string>();
        for (let seed = 0; seed < 6; seed++) {
            reached.add(pickAcademyRunRecapClosing('B', [], cfg, seed).id);
        }
        assert.equals(6, reached.size, '6 個種子應挑到 6 句不同預設句');
        for (const id of reached) assert.isTrue(defaultIdsOf('B').includes(id), id);
        assert.equals(
            pickAcademyRunRecapClosing('B', [], cfg, 7).id,
            pickAcademyRunRecapClosing('B', [], cfg, 1).id,
            '種子取模',
        );
    });

    suite.test('特徵型總評：整年沒外出時挑 neverOuting 句，不分評級', () => {
        for (const grade of GRADES) {
            const card = buildRunRecap(input({ grade, neverOuting: true }), 'zh-TW');
            assert.equals('trait.neverOuting', card.closingId, `${grade} neverOuting`);
            assert.isTrue(card.traits.includes('neverOuting'));
        }
    });

    suite.test('特徵型總評：賭一把全勝時挑 gambleAllWon 句；英文與日文也有真翻譯', () => {
        const card = buildRunRecap(input({ grade: 'B', gambleAllWon: true }), 'zh-TW');
        assert.equals('trait.gambleAllWon', card.closingId);
        assert.equals(cfg.closing.find((c) => c.id === 'trait.gambleAllWon')!.text.ja, buildRunRecap(input({ grade: 'B', gambleAllWon: true }), 'ja').summary);
        const en = buildRunRecap(input({ grade: 'B', gambleAllWon: true }), 'en').summary;
        assert.isTrue(en.includes('Took a bold shot'), en);
    });

    suite.test('優先序：有條件的評級句 > 特徵型句 > 無條件預設句', () => {
        // S 有 flawless：即使同時 neverOuting，仍取 flawless（有條件的評級句優先）
        const flawless = buildRunRecap(input({ grade: 'S', flawlessYear: true, neverOuting: true }), 'zh-TW');
        assert.equals('closing.S.flawless', flawless.closingId);
        // A 沒有任何評級條件：neverOuting 勝過預設句
        const trait = buildRunRecap(input({ grade: 'A', neverOuting: true, gambleAllWon: true }), 'zh-TW');
        assert.equals('trait.neverOuting', trait.closingId);
    });

    suite.test('特徵型與新增預設句的文字不含「AI」或「系統」，四語系皆不為空', () => {
        const banned = /AI|系統|系统/;
        for (const c of cfg.closing) {
            for (const lang of ACADEMY_RECAP_LANGS) {
                assert.isFalse(banned.test(c.text[lang]), `${c.id} ${lang}：${c.text[lang]}`);
            }
        }
    });

    suite.test('B、C 級各自挑到自己的台詞，不跨評級', () => {
        const b = buildRunRecap(input({ grade: 'B', flawlessYear: true }), 'zh-TW');
        assert.equals('closing.B.flawless', b.closingId);
        const c = buildRunRecap(input({ grade: 'C', midtermPerfect: true }), 'zh-TW');
        assert.equals('closing.C.midterm', c.closingId);
        const cDefault = pickAcademyRunRecapClosing('C', []);
        assert.equals('closing.C.default', cDefault.id);
    });

    suite.test('同樣的輸入永遠得到同樣的回顧卡（純函式、無隨機）', () => {
        const a = buildRunRecap(input({ grade: 'A', midtermPerfect: true }), 'ja');
        const b = buildRunRecap(input({ grade: 'A', midtermPerfect: true }), 'ja');
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('不傳語系時預設 zh-TW，且四語系輸出彼此不同', () => {
        const def = buildRunRecap(input());
        assert.equals(buildRunRecap(input(), 'zh-TW' as AcademyRecapLang).summary, def.summary);
        const summaries = ACADEMY_RECAP_LANGS.map((l) => buildRunRecap(input(), l).summary);
        assert.equals(ACADEMY_RECAP_LANGS.length, new Set(summaries).size, '四語系總評有重複');
    });

    return suite;
}
