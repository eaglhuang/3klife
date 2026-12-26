/**
 * lord-sim — 諸侯決策層 30 局×十年模擬（核心在 lord-core.ts）。
 * 參數：RUNS、SEASONS、BRAIN=rule|random|bad、SEED、OUT=<json>、DATA=<{rules,personality} 覆寫 json>
 */
import * as fs from 'fs';
import { baseRules, basePersonality, simulate, summary, IDS } from './lord-core';
import { mergeData } from './lord-merge';
const over = process.env.DATA ? JSON.parse(fs.readFileSync(process.env.DATA, 'utf8')) : {};
const rules = mergeData(baseRules, over.rules), pers = mergeData(basePersonality, over.personality);
const t0 = Date.now();
const res = simulate({ rules, personality: pers, runs: Number(process.env.RUNS ?? 30), seasons: Number(process.env.SEASONS ?? 40), seed: Number(process.env.SEED ?? 1227), brain: process.env.BRAIN ?? 'rule', log: process.env.LOG === '1', scenario: (process.env.SCEN ?? 'rival') as 'rival' | 'fixed' });
const ms = Date.now() - t0;
fs.writeFileSync(process.env.OUT ?? 'lord.json', JSON.stringify({ brain: process.env.BRAIN ?? 'rule', ids: IDS, runs: res.runs, ms, decisions: res.decisions, negatives: res.negatives }));
process.stdout.write(`ms ${ms} negatives ${res.negatives} ${JSON.stringify(summary(res.runs), (_k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)}\n`);
process.exit(0);
