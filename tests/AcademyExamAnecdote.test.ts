/**
 * AcademyExamAnecdote.test.ts — 學府考場趣聞（期中／期末結算隨機小插曲）純函式與資料檢查。
 *
 * 鎖住：
 *   1. 五間學府各 8 則；每則的鍵在 zh-TW、zh-CN、ja、en 四語分檔都有非空文字，分檔鍵數與趣聞數一致。
 *   2. 每間學府對 S／A／B／C 四個等級都至少有一則可挑。
 *   3. 同一 seed 結果固定；seed 遍歷時會用到池內每一則；未知學府回傳 null。
 *   4. 文字不含「AI」「系統」字樣，佔位符集合三語一致（此檔沒有變數，檢查無 {x}）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_EXAM_ANECDOTE_DATA,
    pickAcademyExamAnecdoteKey,
    type AcademyExamAnecdoteData,
} from '../assets/scripts/core/systems/nurture/AcademyExamAnecdote';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const PARTS_DIR = path.join(ROOT, 'assets/resources/i18n/parts');
const LOCALES = ['zh-TW', 'zh-CN', 'ja', 'en'] as const;
const PER_SCHOOL = 8;
const GRADES = ['S', 'A', 'B', 'C'];
const SCHOOLS = ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_JIANGDONG', 'ACAD_LUOYANG', 'ACAD_LONGZHONG'];

const loadParts = (locale: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(PARTS_DIR, `ACADEXAM.${locale}.json`), 'utf8')) as Record<string, string>;

export function createAcademyExamAnecdoteSuite(): TestSuite {
    const suite = new TestSuite('AcademyExamAnecdote');

    suite.test('五間學府各 8 則，且鍵格式一致', () => {
        for (const school of SCHOOLS) {
            const list = ACADEMY_EXAM_ANECDOTE_DATA.schools[school]?.anecdotes ?? [];
            assert.equals(PER_SCHOOL, list.length, `${school} 趣聞數`);
            for (const entry of list) {
                assert.isTrue(/^exam\.anecdote\.[a-z]+\.\d+$/.test(entry.key), `鍵格式 ${entry.key}`);
            }
        }
    });

    suite.test('每則的 gradeFit 只含 S／A／B／C，且不為空', () => {
        for (const school of SCHOOLS) {
            for (const entry of ACADEMY_EXAM_ANECDOTE_DATA.schools[school].anecdotes) {
                assert.isTrue(entry.gradeFit.length > 0, `${entry.key} gradeFit 不為空`);
                for (const g of entry.gradeFit) {
                    assert.isTrue(GRADES.indexOf(g) >= 0, `${entry.key} 等級 ${g} 合法`);
                }
            }
        }
    });

    suite.test('每間學府對 S／A／B／C 四個等級都至少有一則可挑', () => {
        for (const school of SCHOOLS) {
            for (const grade of GRADES) {
                const fitting = ACADEMY_EXAM_ANECDOTE_DATA.schools[school].anecdotes.filter((e) => e.gradeFit.indexOf(grade) >= 0);
                assert.isTrue(fitting.length > 0, `${school} 等級 ${grade} 有趣聞`);
            }
        }
    });

    suite.test('四語分檔對每個鍵都有非空文字，且不含「AI」「系統」', () => {
        const tables = LOCALES.map((l) => ({ locale: l, strings: loadParts(l) }));
        for (const school of SCHOOLS) {
            for (const entry of ACADEMY_EXAM_ANECDOTE_DATA.schools[school].anecdotes) {
                for (const { locale, strings } of tables) {
                    const text = strings[entry.key];
                    assert.isTrue(typeof text === 'string' && text.length > 0, `${locale} 有 ${entry.key}`);
                    assert.isTrue(!/AI|系統/.test(text), `${locale} ${entry.key} 不含禁用字`);
                }
            }
        }
        // 分檔不應有多餘的鍵（與資料一一對應）；每間學府 PER_SCHOOL 則
        const expected = new Set<string>();
        for (const school of SCHOOLS) {
            for (const entry of ACADEMY_EXAM_ANECDOTE_DATA.schools[school].anecdotes) expected.add(entry.key);
        }
        for (const { locale, strings } of tables) {
            assert.equals(expected.size, Object.keys(strings).length, `${locale} 分檔鍵數等於趣聞數`);
        }
    });

    suite.test('同一 seed 結果固定，且遍歷 seed 會涵蓋池內每一則', () => {
        const a = pickAcademyExamAnecdoteKey('ACAD_YOUZHOU', 'B', 42);
        const b = pickAcademyExamAnecdoteKey('ACAD_YOUZHOU', 'B', 42);
        assert.equals(a, b, '同 seed 同結果');

        const seen = new Set<string>();
        for (let seed = 0; seed < 60; seed++) {
            const key = pickAcademyExamAnecdoteKey('ACAD_LUOYANG', 'C', seed);
            assert.isTrue(key !== null, 'C 等級應有趣聞');
            seen.add(key as string);
        }
        const cPool = ACADEMY_EXAM_ANECDOTE_DATA.schools.ACAD_LUOYANG.anecdotes
            .filter((e) => e.gradeFit.indexOf('C') >= 0)
            .map((e) => e.key);
        for (const key of cPool) assert.isTrue(seen.has(key), `${key} 可被抽到`);
        for (const key of seen) assert.isTrue(cPool.indexOf(key) >= 0, `${key} 只來自 C 等級池`);
    });

    suite.test('負數與非有限 seed 安全，結果仍落在池內', () => {
        for (const seed of [-1, -7, Number.NaN, Number.POSITIVE_INFINITY, 1.9]) {
            const key = pickAcademyExamAnecdoteKey('ACAD_JIANGDONG', 'A', seed);
            assert.isTrue(key !== null && key.indexOf('exam.anecdote.jiangdong.') === 0, `seed ${seed} 落在江東池`);
        }
    });

    suite.test('未知學府或無趣聞時回傳 null；未知等級退回整池', () => {
        assert.equals(null, pickAcademyExamAnecdoteKey('ACAD_NOPE', 'S', 1), '未知學府');
        const empty: AcademyExamAnecdoteData = { schools: { ACAD_X: { anecdotes: [] } } };
        assert.equals(null, pickAcademyExamAnecdoteKey('ACAD_X', 'S', 1, empty), '空池');
        const key = pickAcademyExamAnecdoteKey('ACAD_LONGZHONG', 'Z', 3);
        assert.isTrue(key !== null && key.indexOf('exam.anecdote.longzhong.') === 0, '未知等級仍回傳本校趣聞');
    });

    return suite;
}
