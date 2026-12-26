/**
 * run.ts — 平行跑模擬並彙整。用法（倉庫根目錄）：
 *   node tools_node/cloud-sim/sim.js <實驗名> [--n 每格場數] [--seed 起始種子] [--workers 4] [--out 檔案.json]
 * 每個實驗在 exp-<名稱>.ts，輸出 jobs(n, seed)：一列工作＝一格（cell）＋一場戰鬥設定。
 * 同一實驗的不同格用同一組種子，可成對比較。
 */
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { boot, caps, installCaps, multLog, out, runBattle, wilson, type BattleOutcome, type BattleSpec } from './battle-core';

export interface Job { cell: string; spec: BattleSpec; cap?: { attack: number; defense: number; noTileAttack?: boolean }; log?: boolean }
interface Row { i: number; r: BattleOutcome; a?: number[]; d?: number[]; h: number; t: number }

export interface Cell {
    cell: string; n: number; win: number; ci: [number, number]; turns: number; timeUp: number;
    ultRate: number; ultTurn: number; deputy: number; cappedPct: number; bits: string; bitsNow?: string; dP?: number; dE?: number; dInit?: number;
    atkQ?: number[]; defQ?: number[]; ults?: number; alive?: number; blocked?: number; squads?: number; gdie?: number; ghp?: number; sorted?: number;
}

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const quant = (v: number[]): number[] | undefined => {
    if (!v.length) return undefined;
    v.sort((x, y) => x - y);
    return [0.5, 0.9, 0.99, 1].map((q) => +v[Math.min(v.length - 1, Math.floor(q * v.length))].toFixed(2));
};

async function main(): Promise<void> {
    const exp = process.argv[2];
    const n = Number(arg('n', '100')); const seed = Number(arg('seed', '20261200')); const W = Number(arg('workers', '4'));
    const mod = require(path.join(__dirname, `exp-${exp}`));
    const jobs: Job[] = mod.jobs(n, seed);
    const shard = arg('shard', '');
    if (shard) {
        await boot(); installCaps();
        const s = Number(shard); const buf: string[] = [];
        for (let i = s; i < jobs.length; i += W) {
            const j = jobs[i];
            caps.attack = j.cap?.attack ?? Infinity; caps.defense = j.cap?.defense ?? Infinity; caps.noTileAttack = !!j.cap?.noTileAttack;
            multLog.on = !!j.log; multLog.attack = []; multLog.defense = []; multLog.capped = 0; multLog.total = 0;
            const r = await runBattle(j.spec);
            const thin = (v: number[]): number[] => v.map((x) => +x.toFixed(3));
            buf.push(JSON.stringify({ i, r, h: multLog.capped, t: multLog.total, ...(j.log ? { a: thin(multLog.attack), d: thin(multLog.defense) } : {}) }));
        }
        fs.writeFileSync(arg('part', ''), buf.join('\n'));
        process.exit(0);
    }
    const t0 = Date.now(); const base = arg('out', path.join(process.cwd(), 'temp', `cloud-sim-${exp}.json`));
    fs.mkdirSync(path.dirname(base), { recursive: true });
    const parts = Array.from({ length: W }, (_, k) => `${base}.part${k}`);
    await Promise.all(parts.map((p, k) => new Promise<void>((ok, bad) => {
        const c = spawn(process.execPath, [path.join(__dirname, 'sim.js'), ...process.argv.slice(2), '--shard', String(k), '--part', p], { stdio: ['ignore', 'ignore', 'inherit'] });
        c.on('exit', (code) => (code === 0 ? ok() : bad(new Error(`分片 ${k} 失敗（${code}）`))));
    })));
    const rows: Row[] = [];
    for (const p of parts) { for (const l of fs.readFileSync(p, 'utf-8').split('\n')) if (l) { const r = JSON.parse(l); rows[r.i] = r; } fs.unlinkSync(p); }
    const cells = new Map<string, Row[]>();
    jobs.forEach((j, i) => { if (!rows[i]) throw new Error(`第 ${i} 場沒有結果`); (cells.get(j.cell) ?? cells.set(j.cell, []).get(j.cell)!).push(rows[i]); });
    const table: Cell[] = [];
    for (const [cell, rs] of cells) {
        const win = rs.filter((x) => x.r.result === 'player-win').length; const cast = rs.filter((x) => x.r.playerUltTurn);
        const hits = rs.reduce((s, x) => s + x.t, 0);
        table.push({
            cell, n: rs.length, win: win / rs.length, ci: wilson(win, rs.length), turns: rs.reduce((s, x) => s + x.r.turns, 0) / rs.length,
            timeUp: rs.filter((x) => x.r.cause === 'time-up').length / rs.length, ultRate: cast.length / rs.length,
            ultTurn: cast.length ? cast.reduce((s, x) => s + x.r.playerUltTurn, 0) / cast.length : 0,
            deputy: rs.reduce((s, x) => s + x.r.deputyUlts, 0) / rs.length, cappedPct: hits ? rs.reduce((s, x) => s + x.h, 0) / hits : 0,
            bits: rs.map((x) => (x.r.result === 'player-win' ? '1' : '0')).join(''), bitsNow: rs.map((x) => (x.r.result === 'player-win' && x.r.cause !== 'time-up' ? '1' : '0')).join(''),
            dP: rs.reduce((s, x) => s + (x.r.dP ?? 0), 0) / rs.length, dE: rs.reduce((s, x) => s + (x.r.dE ?? 0), 0) / rs.length, dInit: rs.reduce((s, x) => s + (x.r.dInit ?? 0), 0) / rs.length,
            // 主將生命歸零＝遊戲裡的「力竭被擒」／單挑落敗被擒
            gdie: rs.filter((x) => x.r.playerHp <= 0).length / rs.length, ghp: rs.reduce((s, x) => s + Math.max(0, x.r.playerHp), 0) / rs.length,
            sorted: rs.filter((x) => x.r.sortieTurn).length / rs.length,
            ults: rs.reduce((s, x) => s + (x.r.ults ?? 0), 0) / rs.length, tallyUses: rs.reduce((s, x) => s + ((x.r as any).tallyUses ?? 0), 0) / rs.length, alive: rs.reduce((s, x) => s + (x.r.alive ?? 0), 0) / rs.length,
            blocked: rs.reduce((s, x) => s + (x.r.blocked ?? 0), 0) / rs.length, squads: rs.reduce((s, x) => s + (x.r.dP ?? 0), 0) / rs.length,
            atkQ: quant(rs.flatMap((x) => x.a ?? [])), defQ: quant(rs.flatMap((x) => x.d ?? [])),
        });
    }
    fs.writeFileSync(base, JSON.stringify({ exp, n, seed, battles: jobs.length, seconds: (Date.now() - t0) / 1000, table }, null, 1));
    out(mod.report ? mod.report(table) : table.map((c) => `${c.cell}\t${c.n}\t${(c.win * 100).toFixed(1)}%\t(${c.ci.map((x) => (x * 100).toFixed(1)).join('~')})\t回合${c.turns.toFixed(1)}\t超時${(c.timeUp * 100).toFixed(0)}%\t主招${(c.ultRate * 100).toFixed(0)}%@${c.ultTurn.toFixed(1)}\t副招${c.deputy.toFixed(2)}\t封頂${(c.cappedPct * 100).toFixed(1)}%${c.atkQ ? `\t攻${c.atkQ.join('/')} 防${c.defQ?.join('/')}` : ''}`).join('\n'));
    out(`共 ${jobs.length} 場，${((Date.now() - t0) / 1000).toFixed(0)} 秒，資料：${base}`);
    process.exit(0);
}
main().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
