/**
 * InstructorReactionLines.test.ts — 教官即時反應台詞（靈感閃光、賭一把）資料與純函式驗證：
 * 四語系皆有、句數正確（靈感 10、大成功 8、失敗 8）、句子不重複、禁用字不出現、
 * en／ja 確實是翻譯而非中文佔位，以及抽台詞函式的邊界。
 */
import { assert, TestSuite } from './TestRunner';
import reactionData from '../assets/resources/data/instructor-reaction-lines.json';
import {
    INSTRUCTOR_REACTION_KINDS,
    INSTRUCTOR_REACTION_LOCALES,
    InstructorReactionKind,
    InstructorReactionLocale,
    listInstructorReactionLines,
    pickInstructorReactionLine,
} from '../assets/scripts/core/systems/MentorReactionLines';

const EXPECTED_COUNTS: Record<InstructorReactionKind, number> = {
    inspiration: 10,
    gambleBigSuccess: 8,
    gambleFail: 8,
};
const BANNED = ['AI', '系統'];
const CJK = /[一-鿿]/;
const KANA = /[぀-ヿ]/;

type RawTable = Record<string, Record<string, string[]>>;
const RAW = (reactionData as { lines: RawTable }).lines;

export function createInstructorReactionLinesSuite(): TestSuite {
    const suite = new TestSuite('InstructorReactionLines (教官反應台詞資料與抽台詞)');

    suite.test('四語系都存在，且與程式的語系清單一致', () => {
        assert.equals(4, INSTRUCTOR_REACTION_LOCALES.length, '語系數');
        for (const locale of INSTRUCTOR_REACTION_LOCALES) {
            assert.isTrue(locale in RAW, `${locale} 語系要存在於資料檔`);
        }
        assert.equals(Object.keys(RAW).length, INSTRUCTOR_REACTION_LOCALES.length, '資料檔不多不少四語');
    });

    suite.test('每語系每情境句數正確：靈感 10、大成功 8、失敗 8', () => {
        assert.equals(3, INSTRUCTOR_REACTION_KINDS.length, '情境數');
        for (const locale of INSTRUCTOR_REACTION_LOCALES) {
            for (const kind of INSTRUCTOR_REACTION_KINDS) {
                const n = RAW[locale][kind].length;
                assert.equals(EXPECTED_COUNTS[kind], n, `${locale}/${kind} 句數`);
                assert.equals(n, listInstructorReactionLines(kind, locale).length, `${locale}/${kind} 函式讀到的句數`);
            }
        }
    });

    suite.test('句子非空、同一情境內不重複', () => {
        for (const locale of INSTRUCTOR_REACTION_LOCALES) {
            for (const kind of INSTRUCTOR_REACTION_KINDS) {
                const lines = RAW[locale][kind];
                const seen = new Set<string>();
                for (const line of lines) {
                    assert.isTrue(line.trim().length > 0, `${locale}/${kind} 不可為空句`);
                    assert.isFalse(seen.has(line), `${locale}/${kind} 不可重複：${line}`);
                    seen.add(line);
                }
            }
        }
    });

    suite.test('台詞不出現禁用字（AI、系統）', () => {
        for (const locale of INSTRUCTOR_REACTION_LOCALES) {
            for (const kind of INSTRUCTOR_REACTION_KINDS) {
                for (const line of RAW[locale][kind]) {
                    for (const word of BANNED) {
                        assert.isFalse(line.includes(word), `${locale}/${kind} 含禁用字 ${word}：${line}`);
                    }
                }
            }
        }
    });

    suite.test('en 與 ja 是真的翻譯：en 不含中文字，ja 每句都含假名，且不照抄 zh-TW', () => {
        for (const kind of INSTRUCTOR_REACTION_KINDS) {
            const zh = RAW['zh-TW'][kind];
            RAW.en[kind].forEach((line, i) => {
                assert.isFalse(CJK.test(line), `en/${kind}[${i}] 不可含中文字：${line}`);
                assert.isFalse(line === zh[i], `en/${kind}[${i}] 不可照抄中文`);
            });
            RAW.ja[kind].forEach((line, i) => {
                assert.isTrue(KANA.test(line), `ja/${kind}[${i}] 應含假名：${line}`);
                assert.isFalse(line === zh[i], `ja/${kind}[${i}] 不可照抄中文`);
            });
        }
    });

    suite.test('抽台詞：roll=0 取第一句、接近 1 取最後一句、超出範圍會夾回合法索引', () => {
        const locale: InstructorReactionLocale = 'zh-TW';
        const kind: InstructorReactionKind = 'inspiration';
        const lines = RAW[locale][kind];
        assert.equals(lines[0], pickInstructorReactionLine(kind, locale, 0), 'roll=0');
        assert.equals(lines[lines.length - 1], pickInstructorReactionLine(kind, locale, 0.9999999), 'roll≈1');
        assert.equals(lines[0], pickInstructorReactionLine(kind, locale, -5), 'roll 負數夾回 0');
        assert.equals(lines[lines.length - 1], pickInstructorReactionLine(kind, locale, 99), 'roll 過大夾回末句');
        assert.equals(lines[0], pickInstructorReactionLine(kind, locale, NaN), 'roll NaN 取第一句');
    });

    suite.test('抽台詞：同一 roll 結果固定，且每句都能被抽到', () => {
        for (const locale of INSTRUCTOR_REACTION_LOCALES) {
            for (const kind of INSTRUCTOR_REACTION_KINDS) {
                const lines = RAW[locale][kind];
                const hit = new Set<string>();
                const n = lines.length;
                for (let i = 0; i < n; i++) {
                    const roll = (i + 0.5) / n;
                    hit.add(pickInstructorReactionLine(kind, locale, roll));
                    assert.equals(
                        pickInstructorReactionLine(kind, locale, roll),
                        pickInstructorReactionLine(kind, locale, roll),
                        `${locale}/${kind} 同 roll 應相同`,
                    );
                }
                assert.equals(n, hit.size, `${locale}/${kind} 應可抽到全部 ${n} 句`);
            }
        }
    });

    return suite;
}
