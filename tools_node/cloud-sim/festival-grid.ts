/** 風華祭：固定學員五維與心情，只換種子，量名次（NPC＝正式 academyFestivalFieldOf） */
import { runAcademyFestivalContest } from '../../assets/scripts/core/systems/nurture/AcademyFestivalContest';
import { academyFestivalFieldOf } from '../../assets/scripts/core/systems/nurture/AcademyFestivalClaim';
const cast = { teammates: ['a', 'b', 'c'], rivals: ['d', 'e', 'f', 'g'] };
for (const stat of [150, 300, 450]) for (const mood of [5, 20, 40, 60, 80, 100]) {
    let first = 0; let top3 = 0; const N = 20000;
    for (let k = 0; k < N; k += 1) {
        const snap: any = { stats: { str: stat, lea: stat, int: stat, pol: stat, cha: stat }, mood, prngSeedHex: require('crypto').createHash('sha256').update(`f${k}`).digest('hex'), childId: `c${k}` };
        const r = runAcademyFestivalContest(require('crypto').createHash('sha256').update(`m${k}`).digest('hex'), academyFestivalFieldOf(snap, cast));
        if (r.rank === 1) first += 1; if (r.rank <= 3) top3 += 1;
    }
    process.stdout.write(`五維各${stat} 心情${mood} 冠軍${(100 * first / N).toFixed(1)} 前三${(100 * top3 / N).toFixed(1)}\n`);
}
