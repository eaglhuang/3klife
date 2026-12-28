/* eslint-disable */
/**
 * feature-density — 統計十年軌跡（TenYearPlayDriver 的 TEN_OUT JSON）每季「有選擇的事」件數。
 * 用法：node -r ts-node/register/transpile-only tools_node/cloud-sim/feature-density.ts <result1.json> [result2.json ...]
 * 只讀，不改任何遊戲資料。計數規則見 CHOICE_RULES；「有選擇」＝玩家需在兩個以上選項中決定。
 * 驅動自動代選、硬跳過的，只要 done 有記錄也算（它記的是實際發生）。
 */
import { readFileSync } from 'fs';

// done 條目前綴 → 類別；null 表示不算有選擇
const CHOICE_RULES: Array<[RegExp, string | null]> = [
    [/^內政:/, '內政(農/軍/商三選一)'],
    [/^季事件:/, '季事件抉擇'],
    [/^任務:/, '任務牆派遣'],
    [/^出征:/, '出征(選關／出兵)'],
    [/^年終守城:/, '年終守城'],
    [/^開獎:/, '子嗣開獎(宿命抉擇)'],
    [/^抓周:/, '抓周'],
    [/^入學:/, '送學府(選子嗣)'],
    [/^接受提親/, '提親(接受／拒絕)'],
    [/^主將改子嗣:/, '改派主將'],
    [/^結緣:/, '結緣(選配偶)'],
    [/^領地升級/, '領地升級'],
    [/^大街相遇/, '大街相遇'],
    [/^手藝修習/, null],
    [/^招募:|^券抽/, null],
    [/^及冠/, null],
    [/^結業:/, null],
    [/^拆阿米名帖/, null],
    [/^行會雜差/, null],
];

// 事件（非 done）中屬於有選擇的：確認框（至少兩顆鈕）
function eventCategory(ev: string): string | null {
    if (/^確認框:/.test(ev)) return '確認框(兩顆鈕以上)';
    return null;
}

function categorize(seasonRec: any): Map<string, number> {
    const m = new Map<string, number>();
    const add = (k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const d of seasonRec.done ?? []) {
        for (const [re, cat] of CHOICE_RULES) {
            if (re.test(d)) { if (cat) add(cat); break; }
        }
    }
    for (const e of seasonRec.events ?? []) {
        const c = eventCategory(e);
        if (c) add(c);
    }
    return m;
}

function main(): void {
    const files = process.argv.slice(2);
    if (!files.length) { process.stderr.write('usage: feature-density.ts <result.json> ...\n'); process.exit(1); }
    const runs = files.map((f) => {
        const r = JSON.parse(readFileSync(f, 'utf8'));
        return { file: f, fy: r.fy, seasons: (r.seasons ?? []).map((s: any) => ({ key: `${s.y}-${s.s}`, cats: categorize(s), total: [...categorize(s).values()].reduce((a, b) => a + b, 0) })) };
    });

    // 每 run 每季總數
    for (const run of runs) {
        const tot = run.seasons.map((s: any) => s.total);
        process.stdout.write(`${run.file} fy=${run.fy} seasons=${run.seasons.length} total=${tot.reduce((a: number, b: number) => a + b, 0)} min=${Math.min(...tot)} max=${Math.max(...tot)}\n`);
    }

    // 跨 run 平均（以季為鍵）
    const keys: string[] = [];
    for (const run of runs) for (const s of run.seasons) if (!keys.includes(s.key)) keys.push(s.key);
    const avg = keys.map((k) => {
        const vals = runs.map((run) => run.seasons.find((s: any) => s.key === k)?.total ?? 0);
        const cats = new Map<string, number>();
        for (const run of runs) {
            const s = run.seasons.find((x: any) => x.key === k);
            if (s) for (const [c, n] of s.cats) cats.set(c, (cats.get(c) ?? 0) + n);
        }
        return { key: k, avg: vals.reduce((a, b) => a + b, 0) / runs.length, cats };
    });
    process.stdout.write('\n季\t跨 run 平均件數\t各類別（跨 run 合計次數）\n');
    for (const a of avg) process.stdout.write(`${a.key}\t${a.avg.toFixed(2)}\t${[...a.cats].map(([c, n]) => `${c}×${n}`).join(' ')}\n`);

    const sorted = [...avg].sort((a, b) => a.avg - b.avg || keys.indexOf(a.key) - keys.indexOf(b.key));
    process.stdout.write('\n最空 5 季（平均）\n');
    for (const a of sorted.slice(0, 5)) process.stdout.write(`${a.key}\t${a.avg.toFixed(2)}\n`);
}

main();
