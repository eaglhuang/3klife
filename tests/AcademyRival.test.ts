/**
 * AcademyRival.test.ts — 同窗勁敵：每校一位、成長單調、勝負判定、台詞鍵與四語系齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_RIVAL_RULES,
    getAcademyRival,
    resolveRivalExam,
    rivalScoreAtRound,
    rivalStatsAtRound,
} from '../assets/scripts/core/systems/nurture/AcademyRival';

const SCHOOLS = ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_JIANGDONG', 'ACAD_LUOYANG', 'ACAD_LONGZHONG'];
const LOCALES = ['zh-TW', 'zh-CN', 'ja', 'en'];

function loadPart(loc: string): Record<string, string> {
    const p = path.resolve(__dirname, '../assets/resources/i18n/parts', `ACADRIVAL.${loc}.json`);
    return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function createAcademyRivalSuite(): TestSuite {
    const suite = new TestSuite('AcademyRival');

    suite.test('五間學府各有一位勁敵', () => {
        for (const s of SCHOOLS) assert.isTrue(!!getAcademyRival(s), `${s} 有勁敵`);
        assert.equals(5, Object.keys(ACADEMY_RIVAL_RULES.rivals).length, '剛好五位');
        assert.isTrue(getAcademyRival('ACAD_NONE') === null, '未知學府為 null');
    });

    suite.test('勁敵分數隨回合單調不減、期末高於期中', () => {
        for (const s of SCHOOLS) {
            let prev = -1;
            for (let r = 0; r <= 40; r += 4) {
                const sc = rivalScoreAtRound(s, r, 'midterm');
                assert.isTrue(sc >= prev, `${s} 第 ${r} 回合不倒退`);
                prev = sc;
            }
            assert.isTrue(rivalScoreAtRound(s, 10, 'final') > rivalScoreAtRound(s, 10, 'midterm'), `${s} 期末加成`);
        }
    });

    suite.test('五維不超過上限，負回合以 0 計', () => {
        const st = rivalStatsAtRound('ACAD_LONGZHONG', 9999)!;
        for (const v of Object.values(st)) assert.isTrue(v <= ACADEMY_RIVAL_RULES.statCap, '不超過上限');
        assert.equals(rivalScoreAtRound('ACAD_YINGCHUAN', -5, 'midterm'), rivalScoreAtRound('ACAD_YINGCHUAN', 0, 'midterm'), '負回合同 0');
        assert.equals(0, rivalScoreAtRound('ACAD_NONE', 3, 'final'), '未知學府分數 0');
    });

    suite.test('勝負判定：高分贏、低分輸、差距在平手範圍內為平手', () => {
        const rs = rivalScoreAtRound('ACAD_YOUZHOU', 12, 'midterm');
        const m = ACADEMY_RIVAL_RULES.drawMargin;
        assert.equals('win', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs + m + 1)!.outcome, '贏');
        assert.equals('lose', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs - m - 1)!.outcome, '輸');
        assert.equals('draw', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs + m)!.outcome, '平手（上緣）');
        assert.equals('draw', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs - m)!.outcome, '平手（下緣）');
        assert.isTrue(resolveRivalExam('ACAD_NONE', 1, 'final', 500) === null, '未知學府 null');
    });

    suite.test('台詞鍵依考試與勝負對應，且四語系都有字、不含 AI／系統字樣', () => {
        const parts = LOCALES.map(loadPart);
        for (const s of SCHOOLS) {
            for (const exam of ['midterm', 'final'] as const) {
                const rs = rivalScoreAtRound(s, 8, exam);
                for (const [score, outcome] of [[rs + 50, 'win'], [rs - 50, 'lose'], [rs, 'draw']] as const) {
                    const r = resolveRivalExam(s, 8, exam, score)!;
                    assert.equals(outcome, r.outcome, `${s} ${exam} ${outcome}`);
                    assert.isTrue(r.lineKey.endsWith(`${exam}_${outcome}`), '鍵含考試與勝負');
                    for (let i = 0; i < parts.length; i++) {
                        const text = parts[i][r.lineKey];
                        assert.isTrue(typeof text === 'string' && text.length > 0, `${LOCALES[i]} 缺 ${r.lineKey}`);
                        assert.isTrue(!/AI|系統|系统/.test(text), `${r.lineKey} 不出現 AI／系統`);
                    }
                    assert.isTrue(!!parts[0][r.rivalNameKey], '有名字鍵');
                }
            }
        }
    });

    suite.test('en 分檔不含中日文字', () => {
        for (const [k, v] of Object.entries(loadPart('en'))) {
            assert.isTrue(!/[\u3040-\u30ff\u3400-\u9fff]/.test(v), `en ${k} 不含中日文`);
        }
    });

    suite.test('四語系分檔鍵集合一致', () => {
        const keys = LOCALES.map(l => Object.keys(loadPart(l)).sort().join('|'));
        for (const k of keys) assert.equals(keys[0], k, '鍵集合一致');
    });

    suite.test('每位勁敵台詞池：勝 4、落 4、平 2，鍵四語齊全且不重複', () => {
        const parts = LOCALES.map(loadPart);
        const seen = new Set<string>();
        for (const s of SCHOOLS) {
            const pools = getAcademyRival(s)!.linePools;
            assert.isTrue(!!pools, `${s} 有台詞池`);
            assert.equals(4, pools!.win.length, `${s} 勝利 4 句`);
            assert.equals(4, pools!.lose.length, `${s} 落敗 4 句`);
            assert.equals(2, pools!.draw.length, `${s} 平手 2 句`);
            for (const outcome of ['win', 'lose', 'draw'] as const) {
                for (const key of pools![outcome]) {
                    assert.isTrue(!seen.has(key), `${key} 不重複`);
                    seen.add(key);
                    for (let i = 0; i < parts.length; i++) {
                        const text = parts[i][key];
                        assert.isTrue(typeof text === 'string' && text.length > 0, `${LOCALES[i]} 缺 ${key}`);
                        assert.isTrue(!/AI|系統|系统/.test(text), `${key} 不出現 AI／系統`);
                    }
                }
            }
        }
        assert.equals(5 * 10, seen.size, '共 50 句');
    });

    return suite;
}
