// 合併分段結果（final-difficulty-sim.ts 的 --start 分段）：只加總計數，重算勝率與 Wilson 95% 區間。
// 用法：node merge.js <分段json>... > merged.json
// 分段的種子、期末加分、平手邊界、覆蓋檔若不一致會印警告（仍會合併，請自行確認）。
'use strict';
const fs = require('fs');

const files = process.argv.slice(2);
if (files.length === 0) {
    process.stderr.write('用法：node merge.js <分段json>...\n');
    process.exit(1);
}

function wilson(win, n) {
    if (n === 0) return [0, 0];
    const z = 1.96;
    const p = win / n;
    const d = 1 + (z * z) / n;
    const c = (p + (z * z) / (2 * n)) / d;
    const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
}

const byStyle = {};
const metas = new Set();
for (const f of files) {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    metas.add(JSON.stringify([j.seed, j.effectiveFinalScoreBonus, j.effectiveDrawMargin, j.override]));
    for (const [style, v] of Object.entries(j.styles)) {
        if (!byStyle[style]) byStyle[style] = Object.fromEntries(Object.keys(v.counts).map((k) => [k, 0]));
        for (const k of Object.keys(byStyle[style])) byStyle[style][k] += v.counts[k];
    }
}
if (metas.size > 1) process.stderr.write('警告：分段的種子或覆蓋值不一致，請確認\n');

const styles = {};
for (const [style, c] of Object.entries(byStyle)) {
    const decided = c.n - c.error - c.noFinal;
    const [lo, hi] = wilson(c.win, decided);
    styles[style] = {
        counts: c,
        winRate: decided ? +(100 * c.win / decided).toFixed(2) : null,
        wilson95: decided ? [+(100 * lo).toFixed(2), +(100 * hi).toFixed(2)] : null,
        drawRate: decided ? +(100 * c.draw / decided).toFixed(2) : null,
        loseRate: decided ? +(100 * c.lose / decided).toFixed(2) : null,
        midtermWinRate: c.midN ? +(100 * c.midWin / c.midN).toFixed(2) : null,
        avgPlayerTotal: decided ? +(c.sumTotal / decided).toFixed(1) : null,
        avgRivalFinal: decided ? +(c.sumRival / decided).toFixed(1) : null,
    };
}
process.stdout.write(JSON.stringify({ tool: 'final-difficulty-sim-merged', chunks: files.length, meta: [...metas], styles }, null, 2) + '\n');
