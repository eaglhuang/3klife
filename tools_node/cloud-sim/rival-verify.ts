/** 把建議的潁川勁敵值放進記憶體，用遊戲的 resolveRivalExam 判兩批學員快照的勝負（只量不改）。 */
import * as fs from 'fs';
import { ACADEMY_RIVAL_RULES as R, resolveRivalExam, rivalScoreAtRound } from '../../assets/scripts/core/systems/nurture/AcademyRival';
const K = ['str', 'lea', 'int', 'pol', 'cha'] as const;
const base = [74.1, 83.3, 129.6, 111.1, 101.9]; const per = [3.37, 4.04, 8.75, 6.73, 5.39];
R.statCap = 450;
K.forEach((k, i) => { R.rivals.ACAD_YINGCHUAN.curve[k] = { base: base[i], perRound: per[i] }; });
console.log = (...a: unknown[]) => process.stdout.write(`${a.join(' ')}\n`);
console.log('勁敵分', rivalScoreAtRound('ACAD_YINGCHUAN', 18, 'midterm'), rivalScoreAtRound('ACAD_YINGCHUAN', 36, 'final'));
for (const f of ['metric-1226.json', 'metric-r2.json']) {
    const d = JSON.parse(fs.readFileSync(`../o2/${f}`, 'utf-8'));
    for (const name of Object.keys(d)) for (const [exam, round] of [['midterm', 18], ['final', 36]] as const) {
        const n = d[name].length; const win = d[name].filter((s: any) => resolveRivalExam('ACAD_YINGCHUAN', round, exam, s[exam].reduce((a: number, b: number) => a + b, 0), () => 0)!.outcome === 'win').length;
        console.log(f, name, exam, n, (100 * win / n).toFixed(1));
    }
}
