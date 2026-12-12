/**
 * AcademyGraduationSpeech 單元測試：學府結業典禮致詞台詞庫（純資料，未接畫面）。
 * 1. S／A／B／C 各 4 句，每句四語系（zh-TW、zh-CN、ja、en）都有非空字串
 * 2. 每句在各語系之間不重複，同一評級內也不重複
 * 3. 玩家可見文字不出現「AI」「系統」字樣
 * 4. en 不含中日文字；ja 含假名（確認真的有翻譯，不是照抄中文）
 * 5. ja／en 與 zh-TW 不相同
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const GRADES = ['S', 'A', 'B', 'C'] as const;
const LANGS = ['zh-TW', 'zh-CN', 'ja', 'en'] as const;
const FORBIDDEN = ['AI', '系統', '系统'];

interface SpeechLine {
    'zh-TW': string;
    'zh-CN': string;
    ja: string;
    en: string;
}

interface SpeechData {
    schemaVersion: number;
    speeches: Record<string, SpeechLine[]>;
}

function loadSpeeches(): SpeechData {
    const file = path.join(__dirname, '..', 'assets', 'resources', 'data', 'academy-graduation-speech.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as SpeechData;
}

export function createAcademyGraduationSpeechSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationSpeech');

    suite.test('S／A／B／C 各 4 句，四語系都有非空字串', () => {
        const data = loadSpeeches();
        assert.equals(1, data.schemaVersion, 'schemaVersion');
        assert.equals(
            [...GRADES].sort().join(','),
            Object.keys(data.speeches).sort().join(','),
            '評級應剛好是 S／A／B／C',
        );
        for (const grade of GRADES) {
            const lines = data.speeches[grade];
            assert.equals(4, lines.length, `${grade} 應有 4 句`);
            for (const line of lines) {
                for (const lang of LANGS) {
                    assert.isTrue(
                        typeof line[lang] === 'string' && line[lang].trim().length > 0,
                        `${grade} 缺 ${lang} 文字`,
                    );
                }
            }
        }
    });

    suite.test('同評級內、同語系內的句子不重複', () => {
        const data = loadSpeeches();
        const seen = new Set<string>();
        for (const grade of GRADES) {
            const perGrade = new Set<string>();
            for (const line of data.speeches[grade]) {
                for (const lang of LANGS) {
                    assert.isTrue(!perGrade.has(line[lang]), `${grade} 有重複句：${line[lang]}`);
                    perGrade.add(line[lang]);
                    seen.add(`${lang}:${line[lang]}`);
                }
            }
        }
        assert.equals(GRADES.length * 4 * LANGS.length, seen.size, '全表文字應互不相同');
    });

    suite.test('玩家可見文字不含「AI」「系統」', () => {
        const data = loadSpeeches();
        for (const grade of GRADES) {
            for (const line of data.speeches[grade]) {
                for (const lang of LANGS) {
                    for (const word of FORBIDDEN) {
                        assert.isTrue(
                            !line[lang].includes(word),
                            `${grade}/${lang} 含禁用字「${word}」`,
                        );
                    }
                }
            }
        }
    });

    suite.test('en 不含中日文字；ja 含假名（真的有翻譯）', () => {
        const data = loadSpeeches();
        const cjk = /[぀-ヿ㐀-鿿]/;
        const kana = /[぀-ヿ]/;
        for (const grade of GRADES) {
            for (const line of data.speeches[grade]) {
                assert.isTrue(!cjk.test(line.en), `${grade} en 含中日文字：${line.en}`);
                assert.isTrue(kana.test(line.ja), `${grade} ja 沒有假名，疑似照抄中文：${line.ja}`);
            }
        }
    });

    suite.test('ja／en 與 zh-TW 不相同', () => {
        const data = loadSpeeches();
        for (const grade of GRADES) {
            for (const line of data.speeches[grade]) {
                assert.isTrue(line.ja !== line['zh-TW'], `${grade} ja 照抄 zh-TW`);
                assert.isTrue(line.en !== line['zh-TW'], `${grade} en 照抄 zh-TW`);
            }
        }
    });

    return suite;
}
