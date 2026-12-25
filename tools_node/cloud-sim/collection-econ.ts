/**
 * 第 5 項（內政、商業部分）：收藏庫草案全開差多少。直接呼叫正式的內政產出與收購價函式。
 * 用法：node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/collection-econ.ts
 * 打工與節慶的加成遊戲裡還沒有接點，這裡假設「原金額×(1+加成) 無條件捨去」。
 */
import { boot, out, readJson } from './battle-core';
import { domesticOutputFor } from '../../assets/scripts/core/systems/DomesticTasks';
import { sellUnitSilver } from '../../assets/scripts/shared/item/LifeMarketSellRules';

const ROSTER = ['zhang-he', 'zhang-liao', 'cao-cao', 'guan-yu', 'liu-bei', 'zhuge-liang', 'zhou-yu', 'huang-zhong', 'ma-chao', 'taishi-ci'];
const pct = (a: number, b: number): string => `${(((b - a) / a) * 100).toFixed(2)}%`;
(async () => {
    await boot();
    const all = readJson('data/generals') as any[];
    const gov = ROSTER.map((id) => all.find((g) => g.id === id));
    for (const task of ['farming', 'commerce', 'diplomacy', 'arms', 'scouting'] as const) {
        const sum = [1, 1.05, 1.1].map((m) => gov.reduce((a, g) => a + domesticOutputFor(task, g, 0, m).amount, 0) / gov.length);
        out(`內政 ${task}: 平均每次 ${sum[0].toFixed(1)} → +5% ${sum[1].toFixed(1)} (${pct(sum[0], sum[1])}) → +10% ${sum[2].toFixed(1)} (${pct(sum[0], sum[2])})`);
    }
    const cfg = readJson('data/life-market-sell');
    const units: number[] = [];
    for (let season = 0; season < 40; season += 1) for (let seed = 0; seed < 25; seed += 1) for (const row of cfg.prices) units.push(sellUnitSilver(cfg, row.itemId, { seasonIndex: season, seed: `cloud-${20261200 + seed}` })!);
    for (const b of [0.05, 0.1]) for (const qty of [1, 10]) {
        const a = units.reduce((s, u) => s + u * qty, 0); const c = units.reduce((s, u) => s + Math.floor(u * qty * (1 + b)), 0);
        out(`賣出價 +${b * 100}%（一次賣 ${qty} 件、整筆捨去）：${pct(a, c)}`);
    }
    // 正式行情程式的價格是四捨五入（MarketPriceFluctuation.ts），另列一組對照
    for (const b of [0.05, 0.1]) for (const qty of [1, 10]) {
        const a = units.reduce((s, u) => s + u * qty, 0); const c = units.reduce((s, u) => s + Math.floor(u * qty * (1 + b) + 0.5), 0);
        out(`賣出價 +${b * 100}%（一次賣 ${qty} 件、整筆四捨五入）：${pct(a, c)}`);
    }
    for (const v of [18, 12, 4]) for (const b of [0.1, 0.2]) out(`打工 ${v} 金 +${b * 100}% 四捨五入 → ${Math.floor(v * (1 + b) + 0.5)}`);
    const jobs = readJson('data/life-work-jobs');
    for (const [k, v] of Object.entries(jobs.gold as Record<string, number>)) for (const rate of [0.1, 0.2]) out(`打工 ${k} ${v} 金 +${rate * 100}% → ${Math.floor(v * (1 + rate))}`);
    process.exit(0);
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
