/** lord-tune — 隨機搜尋資料檔參數。N＝組數、SEED、OUT */
import * as fs from 'fs';
import { baseRules, basePersonality, simulate, summary } from './lord-core';
import { mergeData } from './lord-merge';
import { seededRandom } from '../../assets/scripts/shared/lords/WorldState';

const SPACE: Record<string, number[]> = {
    'exec.defenseBonus': [1.1, 1.2, 1.35, 1.5, 1.7], 'exec.roundWinRatio': [1.05, 1.15, 1.3, 1.5], 'exec.loserLoss': [0.2, 0.3, 0.4, 0.5],
    'exec.winnerLoss': [0.05, 0.1, 0.2], 'exec.captureShare': [0.2, 0.35, 0.5, 0.7], 'exec.minWarTroops': [500, 800, 1200, 1800], 'exec.maxWarSeasons': [3, 4, 6, 8],
    'exec.besiegeBonus': [1.05, 1.1, 1.3], 'exec.borderFriction': [8, 12, 18, 25, 35, 50], 'exec.foodPerTroop': [0.05, 0.1], 'exec.goldPerTroop': [0.5, 1, 1.5],
    'exec.allyRelation': [10, 20, 30], 'exec.truceSeasons': [2, 4, 8], 'exec.aidShare': [0.3, 0.5],
    'war.minTroopRatio': [0.8, 1.0, 1.3, 1.6], 'war.restSeasonsAfterWar': [2, 3, 5, 8], 'war.maxSimultaneousWars': [3, 4], 'war.minFoodSeasons': [1, 2, 3],
    'pace.minSeasons': [4, 6, 8, 10], 'cunningScale': [1, 0.6, 0.3],
};
export function toData(cfg: Record<string, number>): { rules: any; personality: any } {
    const rules: any = {}; let cunning = 1;
    for (const [k, v] of Object.entries(cfg)) { if (k === 'cunningScale') { cunning = v; continue; } const [a, b] = k.split('.'); (rules[a] ??= {})[b] = v; }
    const nations: any = {};
    if (cunning !== 1) for (const [id, n] of Object.entries(basePersonality.nations as Record<string, any>)) nations[id] = { personality: { cunning: Math.round(n.personality.cunning * cunning) } };
    return { rules, personality: { nations } };
}
const out = (x: number, lo: number, hi: number, scale: number): number => (x < lo ? (lo - x) / scale : x > hi ? (x - hi) / scale : 0);
export function score(s: Record<string, number>): number {
    return out(s.capture, 0.38, 0.48, 0.08) + out(s.fall, 1.3, 2.5, 0.5) + out(s.fall13, 0.8, 1, 0.2) + out(s.wars, 40, 54, 8) + out(s.quiet, 0.22, 0.38, 0.07)
        + out(s.repelled + s.withdrawn, 0.2, 0.55, 0.1) + out(s.peace, 0.1, 0.4, 0.15) + out(s.stalemate, 0.15, 0.6, 0.1) + out(s.topMax, 0, 0.45, 0.05) + out(s.top10, 0, 0.35, 0.06)
        + out(s.le3, 0.95, 1, 0.03) + out(s.ally, 8, 60, 8) + out(s.weakAlly, 0.3, 1, 0.1) + out(s.envoy, 0, 0.3, 0.15);
}
export function evaluate(cfg: Record<string, number>, runs: number, seed: number, scenario: 'rival' | 'fixed' = 'rival'): { s: Record<string, number>; score: number } {
    const d = toData(cfg);
    const s = summary(simulate({ rules: mergeData(baseRules, d.rules), personality: mergeData(basePersonality, d.personality), runs, seed, scenario }).runs);
    return { s, score: score(s) };
}
if (process.env.TUNE === '1') {
    const rnd = seededRandom(Number(process.env.TSEED ?? 1));
    const pick = (): Record<string, number> => Object.fromEntries(Object.entries(SPACE).map(([k, v]) => [k, v[Math.floor(rnd() * v.length)]]));
    const best: { cfg: any; score: number; s: any }[] = [];
    const t0 = Date.now(); let tried = 0; const budget = Number(process.env.MIN ?? 8) * 60000;
    while (Date.now() - t0 < budget) {
        // 前四成時間亂撒，之後在最好的幾組附近改 1～3 個值
        let cfg = pick();
        // 一半的亂撒只改少數幾項
        if (rnd() < 0.5) { const base: any = baseRules; cfg = Object.fromEntries(Object.keys(SPACE).map((k) => { const [a, b] = k.split('.'); return [k, b === undefined ? 1 : base[a][b]]; }));
            const keys = Object.keys(SPACE); for (let i = 0; i < 2 + Math.floor(rnd() * 7); i++) { const k = keys[Math.floor(rnd() * keys.length)]; cfg[k] = SPACE[k][Math.floor(rnd() * SPACE[k].length)]; } }
        if (best.length >= 5 && Date.now() - t0 > budget * 0.4) {
            cfg = { ...best[Math.floor(rnd() * 5)].cfg };
            const keys = Object.keys(SPACE);
            for (let i = 0; i <= Math.floor(rnd() * 3); i++) { const k = keys[Math.floor(rnd() * keys.length)]; cfg[k] = SPACE[k][Math.floor(rnd() * SPACE[k].length)]; }
        }
        const r = evaluate(cfg, 10, 1227); tried += 1;
        if (process.env.BOTH === '1') { const f = evaluate(cfg, 10, 1227, 'fixed'); r.score = (r.score + f.score) / 2 + Math.max(r.score, f.score) / 2; }
        // 改得越少越好
        const BASE: any = { rules: baseRules }; let changed = 0;
        for (const [k, v] of Object.entries(cfg)) { if (k === 'cunningScale') { if (v !== 1) changed += 3; continue; } const [a, b] = k.split('.'); if (BASE.rules[a][b] !== v) changed += 1; }
        r.score += 0.03 * changed;
        best.push({ cfg, score: r.score, s: r.s }); best.sort((a, b) => a.score - b.score); if (best.length > 20) best.pop();
        if (tried % 20 === 0) fs.writeFileSync(process.env.OUT!, JSON.stringify({ tried, best }));
    }
    fs.writeFileSync(process.env.OUT!, JSON.stringify({ tried, best }));
    process.exit(0);
}
