/** 風華祭重調：比賽函式用遊戲的 runAcademyFestivalContest；對手生成照 academyFestivalFieldOf，多一個「跟隨比例 f」與固定基準 anchor。 */
import * as fs from 'fs';
import * as crypto from 'crypto';
import { runAcademyFestivalContest, __simTune } from '../../assets/scripts/core/systems/nurture/AcademyFestivalContest';
import { academyFestivalFieldOf } from '../../assets/scripts/core/systems/nurture/AcademyFestivalClaim';

import { clampMood } from '../../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { deriveRngSeed } from '../../assets/scripts/shared/foundation/DeterministicRng';
import { AcademyRng } from '../../assets/scripts/core/systems/nurture/AcademyDeterministicRng';
const K = ['str', 'lea', 'int', 'pol', 'cha'] as const;
const NOW = { cha: 40, int: 20, lea: 15, pol: 15, str: 10 }; const EVEN = { cha: 20, int: 20, lea: 20, pol: 20, str: 20 };
const cast = { teammates: ['a', 'b', 'c'], rivals: ['d', 'e', 'f', 'g'] };
const hex = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');
function field(snap: any, f: number, anchor: number, spreadPct: number): any[] {
    const stats: any = {}; for (const k of K) stats[k] = (snap.stats[k] / 500) * 100;
    const rng = new AcademyRng(deriveRngSeed('academy-festival-field', snap.prngSeedHex, snap.childId));
    const spread = (a: number, label: string): number => rng.nextInt(2 * a + 1, label) - a;
    const npcs = [...cast.teammates, ...cast.rivals].map((id, i) => {
        const factor = (100 + spread(spreadPct, `stat-${i}`)) / 100; const own: any = {};
        for (const k of K) own[k] = Math.min(100, (f * stats[k] + (1 - f) * anchor) * factor);
        return { id, stats: own, mood: 60 + spread(10, `mood-${i}`) };
    });
    return [{ id: snap.childId, stats, mood: clampMood(snap.mood) }, ...npcs];
}
export function measure(list: any[], p: any): { first: number; top3: number; last: number } {
    __simTune(p.form, p.luck, p.w === 'even' ? EVEN : NOW);
    let first = 0; let top3 = 0; let last = 0;
    for (const s of list) {
        const r = runAcademyFestivalContest(hex(`match|${s.prngSeedHex}|${s.childId}`), field(s, p.f, p.anchor, p.spread));
        if (r.rank === 1) first += 1; if (r.rank <= 3) top3 += 1; if (r.rank === 8) last += 1;
    }
    const n = list.length; return { first: 100 * first / n, top3: 100 * top3 / n, last: 100 * last / n };
}
const say = (s: string): void => { process.stdout.write(`${s}\n`); };
const data: Record<string, any> = {}; for (const s of ['base', 'round2']) data[s] = JSON.parse(fs.readFileSync(`../o2/fest-${s}.json`, 'utf-8'));
if (process.env.CHECK) {
    // f=1、現行常數時必須和遊戲自己的 academyFestivalFieldOf 完全一致
    __simTune(14, 8, NOW); let diff = 0;
    for (const s of data.base['認真']) {
        const seed = hex(`match|${s.prngSeedHex}|${s.childId}`);
        const a = runAcademyFestivalContest(seed, academyFestivalFieldOf(s, cast)); const b = runAcademyFestivalContest(seed, field(s, 1, 0, 10));
        if (JSON.stringify(a.totals) !== JSON.stringify(b.totals)) diff += 1;
    }
    say(`與遊戲 academyFestivalFieldOf 不一致 ${diff}／${data.base['認真'].length}`);
}
const sets: any[] = process.env.SETS ? JSON.parse(process.env.SETS) : [];
if (!sets.length) for (const w of ['now', 'even']) for (const f of [1, 0.5, 0]) for (const anchor of [46, 50, 54]) for (const form of [14, 8, 4]) for (const luck of [8, 4]) for (const spread of [10, 5]) { if (f === 1 && anchor !== 50) continue; sets.push({ w, f, anchor, form, luck, spread }); }
for (const p of sets) {
    const out: any = { ...p };
    for (const seed of process.env.SETS ? ['base', 'round2'] : ['base']) for (const k of Object.keys(data[seed])) out[`${seed}|${k}`] = measure(data[seed][k], p);
    say(JSON.stringify(out));
}
