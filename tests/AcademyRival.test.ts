/**
 * AcademyRival.test.ts — 同窗勁敵：每校一位、成長單調、勝負判定、台詞鍵與四語系齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_RIVAL_RULES,
    getAcademyRival,
    pickRivalLineKey,
    resolveRivalExam,
    rivalScoreAtRound,
    rivalStatsAtRound,
    shapedRivalScore,
} from '../assets/scripts/core/systems/nurture/AcademyRival';
import { AcademyRng } from '../assets/scripts/core/systems/nurture/AcademyDeterministicRng';
import { deriveRngSeed } from '../assets/scripts/shared/foundation/DeterministicRng';

const SCHOOLS = ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_JIANGDONG', 'ACAD_LUOYANG', 'ACAD_LONGZHONG'];
const LOCALES = ['zh-TW', 'zh-CN', 'ja', 'en'];
/** 測試用固定 rng（呼叫端必須注入，不再有 Math.random 預設值） */
const FIXED_RNG = (): number => 0.5;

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
        assert.equals('win', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs + m + 1, FIXED_RNG)!.outcome, '贏');
        assert.equals('lose', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs - m - 1, FIXED_RNG)!.outcome, '輸');
        assert.equals('draw', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs + m, FIXED_RNG)!.outcome, '平手（上緣）');
        assert.equals('draw', resolveRivalExam('ACAD_YOUZHOU', 12, 'midterm', rs - m, FIXED_RNG)!.outcome, '平手（下緣）');
        assert.isTrue(resolveRivalExam('ACAD_NONE', 1, 'final', 500, FIXED_RNG) === null, '未知學府 null');
    });

    suite.test('台詞鍵依考試與勝負對應，且四語系都有字、不含 AI／系統字樣', () => {
        const parts = LOCALES.map(loadPart);
        for (const s of SCHOOLS) {
            for (const exam of ['midterm', 'final'] as const) {
                const rs = rivalScoreAtRound(s, 8, exam);
                for (const [score, outcome] of [[rs + 50, 'win'], [rs - 50, 'lose'], [rs, 'draw']] as const) {
                    const r = resolveRivalExam(s, 8, exam, score, FIXED_RNG)!;
                    assert.equals(outcome, r.outcome, `${s} ${exam} ${outcome}`);
                    const fromPool = exam === 'final' && outcome !== 'draw' && r.lineKey.includes(`final_pool_${outcome}_`);
                    assert.isTrue(r.lineKey.endsWith(`${exam}_${outcome}`) || fromPool, '鍵含考試與勝負');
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

    suite.test('期末加料台詞：每位勁敵勝 2、落 2，四語齊全', () => {
        const parts = LOCALES.map(loadPart);
        for (const s of SCHOOLS) {
            const pools = getAcademyRival(s)!.finalLinePools;
            assert.isTrue(!!pools, `${s} 有期末台詞池`);
            assert.equals(2, pools!.win.length, `${s} 期末勝 2 句`);
            assert.equals(2, pools!.lose.length, `${s} 期末落 2 句`);
            for (const key of [...pools!.win, ...pools!.lose]) {
                for (let i = 0; i < parts.length; i++) {
                    const text = parts[i][key];
                    assert.isTrue(typeof text === 'string' && text.length > 0, `${LOCALES[i]} 缺 ${key}`);
                    assert.isTrue(!/AI|系統|系统/.test(text), `${key} 不出現 AI／系統`);
                }
            }
        }
    });

    suite.test('期末加料台詞不與 #4102 台詞池或既有期末台詞重複（逐字比對 zh-TW）', () => {
        const zh = loadPart('zh-TW');
        const taken = new Map<string, string>();
        for (const [k, v] of Object.entries(zh)) {
            if (k.includes('.pool_') || k.endsWith('.final_win') || k.endsWith('.final_lose')) taken.set(v, k);
        }
        const seen = new Set<string>();
        for (const s of SCHOOLS) {
            const pools = getAcademyRival(s)!.finalLinePools!;
            for (const key of [...pools.win, ...pools.lose]) {
                const text = zh[key];
                assert.isTrue(!taken.has(text), `${key} 與 ${taken.get(text)} 重複`);
                assert.isTrue(!seen.has(text), `${key} 與其他期末台詞重複`);
                seen.add(text);
            }
        }
        assert.equals(5 * 4, seen.size, '期末加料共 20 句');
    });

    suite.test('確定性：同種子重跑台詞選擇一致；不同種子可能不同（防 SL 重抽）', () => {
        const rival = getAcademyRival('ACAD_YINGCHUAN')!;
        const rootSeed = deriveRngSeed('a'.repeat(64), 'test-world', 'child-1');
        const pickWith = (seed: string): string[] => {
            const session = new AcademyRng(deriveRngSeed(seed, 'academy-rival', 10, 'final'));
            const rng = (): number => session.nextUint32('rival-line') / 0x100000000;
            const out: string[] = [];
            for (let i = 0; i < 6; i++) out.push(pickRivalLineKey(rival, 'final', 'win', rng));
            return out;
        };
        const first = pickWith(rootSeed);
        const replay = pickWith(rootSeed);
        assert.equals(first.join('|'), replay.join('|'), '同種子重跑結果一致');
        const cands = [rival.lineKeys['final_win'], ...(rival.finalLinePools?.win ?? [])];
        for (const k of first) assert.isTrue(cands.includes(k), `${k} 屬期末勝候選`);
    });

    suite.test('期末勝負會抽到加料台詞；期中與平手不受影響', () => {
        const rs = rivalScoreAtRound('ACAD_YINGCHUAN', 10, 'final');
        const pools = getAcademyRival('ACAD_YINGCHUAN')!.finalLinePools!;
        const winCands = [getAcademyRival('ACAD_YINGCHUAN')!.lineKeys['final_win'], ...pools.win];
        const seenWin = new Set<string>();
        for (let i = 0; i < winCands.length; i++) {
            const rng = () => (i + 0.5) / winCands.length;
            seenWin.add(resolveRivalExam('ACAD_YINGCHUAN', 10, 'final', rs + 50, rng)!.lineKey);
        }
        assert.equals(winCands.length, seenWin.size, '期末勝三句都抽得到');
        for (const k of winCands) assert.isTrue(seenWin.has(k), `${k} 會被抽到`);
        const loseCands = [getAcademyRival('ACAD_YINGCHUAN')!.lineKeys['final_lose'], ...pools.lose];
        const seenLose = new Set<string>();
        for (let i = 0; i < loseCands.length; i++) {
            seenLose.add(resolveRivalExam('ACAD_YINGCHUAN', 10, 'final', rs - 50, () => (i + 0.5) / loseCands.length)!.lineKey);
        }
        for (const k of loseCands) assert.isTrue(seenLose.has(k), `${k} 會被抽到`);
        const mid = resolveRivalExam('ACAD_YINGCHUAN', 10, 'midterm', rs + 50, () => 0.99)!;
        assert.equals('ui.academy.rival.yingchuan.midterm_win', mid.lineKey, '期中不用加料池');
        const draw = resolveRivalExam('ACAD_YINGCHUAN', 10, 'final', rs, () => 0.99)!;
        assert.equals('ui.academy.rival.yingchuan.final_draw', draw.lineKey, '期末平手不用加料池');
    });

    suite.test('同代曲線旗標關閉：對手分數與現制逐位相同（五校 × 0～36 回合 × 期中期末）', () => {
        assert.isTrue(ACADEMY_RIVAL_RULES.shapeCurves?.enabled === false, '預設關閉');
        for (const school of SCHOOLS) {
            for (let r = 0; r <= 36; r++) {
                for (const exam of ['midterm', 'final'] as const) {
                    assert.equals(rivalScoreAtRound(school, r, exam), shapedRivalScore(school, r, exam), `${school} ${r} ${exam}`);
                }
            }
        }
    });

    suite.test('同代曲線旗標開啟：期中對早熟（+8）、期末兩位取高等於現制單一對手', () => {
        const cfg = ACADEMY_RIVAL_RULES.shapeCurves!;
        const prev = cfg.enabled;
        cfg.enabled = true;
        try {
            for (const school of SCHOOLS) {
                for (let r = 0; r <= 36; r++) {
                    const base = rivalScoreAtRound(school, r, 'midterm');
                    assert.equals(base + cfg.early.midtermDelta, shapedRivalScore(school, r, 'midterm'), `${school} ${r} 期中`);
                    const fin = rivalScoreAtRound(school, r, 'final');
                    assert.equals(fin, shapedRivalScore(school, r, 'final'), `${school} ${r} 期末`);
                }
            }
        } finally {
            cfg.enabled = prev;
        }
    });

    suite.test('同代曲線偏移三種平均為 0，大器晚成期末不高於穩定', () => {
        const cfg = ACADEMY_RIVAL_RULES.shapeCurves!;
        const sum = cfg.early.midtermDelta + cfg.early.finalDelta + cfg.late.midtermDelta + cfg.late.finalDelta;
        assert.equals(0, sum, '三種（早熟、大器晚成、穩定＝0）偏移總和為 0');
        assert.isTrue(cfg.late.finalDelta <= 0, '大器晚成期末偏移 ≤ 0');
    });

    return suite;
}
