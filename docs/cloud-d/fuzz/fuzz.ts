// 亂按長跑。用法（repo 根目錄）：
//   node node_modules/ts-node/dist/bin.js --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
//        --project tsconfig.test.json docs/cloud-d/fuzz/fuzz.ts --seeds=1-5 --seasons=40 --out=<dir>
//   --replay=<trace.json>   重跑一條操作序列
//   --shrink=<trace.json>   delta debugging 縮成最短序列（寫回 <檔名>.min.json）
import * as fs from 'fs';
import { boot, dumpStore, clock, mulberry, warnings, out, World, req } from './world';
import { OPS, makeCtx, R } from './ops';
import { check, V } from './invariants';

export type Step = [string, number];
export interface Trace { seed: number; sig: string; detail: string; steps: Step[]; log?: string[] }

const arg = (k: string, d = ''): string => (process.argv.find((x) => x.startsWith('--' + k + '=')) ?? '=' + d).split('=').slice(1).join('=');

function canon(v: any): any {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canon(v[k])]));
    return v;
}
/** 存檔內容比對時排除的欄位：都是寫檔當下的時間戳／序號 */
export const EXCLUDED = ['savedAt', 'updatedAt', 'lastSavedAt', 'writtenAt', 'timestamp(存檔信封)', '*.bak（前一版備份鍵）', 'mentorIds（讀檔遷移補寫）', 'undefined/null/[] 視為相同', 'outbox/命令紀錄(_commandOutbox)', 'revision', 'rev', 'checksum'];
const SKIP = new Set(['savedAt', 'updatedAt', 'lastSavedAt', 'writtenAt', 'revision', 'rev', 'checksum', 'commandOutbox', 'outbox', 'recordSeq', 'player.save.rev', 'mentorIds']);
// 兩種玩法的長跑：市場掛單讀檔遺失是已知問題，比對時排除
const dropKnown = (e: any): any => { if (typeof e !== 'object') return e; const { marketListings, marketRecords, ...rest } = e; return rest; };
export const PROFILES: Record<string, Record<string, number>> = {
    life: { lifePractice: 8, lifeWork: 6, lifeGift: 5, marketList: 5, marketBuy: 5, marketSlot: 6, lifeSell: 4, lifeBank: 2, lifeTalk: 4, lifeBond: 4, lifeMail: 3, social: 2, save: 1, reload: 1.5 },
    academy: { academyEnroll: 6, academyPlay: 16, nurture: 1, shopBuy: 3, events: 3, save: 1, reload: 3 },
};
function strip(v: any): any {
    if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) { try { return strip(JSON.parse(v)); } catch { return v; } }
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().filter((k) => !SKIP.has(k) && !k.endsWith('.bak')).map((k) => [k, strip(k === 'economy' && v[k] && !arg('keep-known') && arg('profile') ? dropKnown(v[k]) : v[k])]));
    return v;
}
export function diffPaths(a: any, b: any, p: string, res: string[]): void {
    if (res.length > 12) return;
    if (a === b) return;
    // 讀檔正規化：缺欄位補 null／空陣列不算差異
    const empty = (v: any) => v === undefined || v === null || (Array.isArray(v) && v.length === 0);
    if (empty(a) && empty(b)) return;
    if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffPaths(a[k], b[k], p + '.' + k, res); return; }
    res.push(`${p}: ${JSON.stringify(a)?.slice(0, 80)} -> ${JSON.stringify(b)?.slice(0, 80)}`);
}

/** 存檔→重開頁面→讀檔→再存，比對兩次磁碟內容與記憶體快照 */
async function roundtrip(w: World): Promise<{ w: World; vs: V[] }> {
    await w.S.save();
    const disk1 = strip(await dumpStore(w.adapter));
    const mem1 = strip(JSON.parse(JSON.stringify(w.S.createSnapshot(new Date(0)))));
    const w2 = await boot(w.adapter, null);
    const mem2 = strip(JSON.parse(JSON.stringify(w2.S.createSnapshot(new Date(0)))));
    await w2.S.save();
    const disk2 = strip(await dumpStore(w2.adapter));
    const vs: V[] = [];
    const d1: string[] = []; diffPaths(mem1, mem2, 'mem', d1);
    for (const d of d1) vs.push([`roundtrip:${d.split(':')[0].replace(/\.\d+\b/g, '.#')}`, d]);
    const d2: string[] = []; diffPaths(disk1, disk2, 'disk', d2);
    for (const d of d2) vs.push([`rtdisk:${d.split(':')[0].replace(/\.\d+\b/g, '.#')}`, d]);
    return { w: w2, vs };
}

export interface RunResult { found: Map<string, Trace>; count: Record<string, Record<string, number>>; seasons: number; roundtrips: number; errors: Record<string, Trace & { n: number }> }

/** 執行一串步驟；gen 有給時邊跑邊產生 */
export async function execute(seed: number, steps: Step[] | null, seasons: number, stopSig?: string, progress = false): Promise<RunResult> {
    clock.now = Date.UTC(2026, 11, 25, 4);
    const main = mulberry(seed * 7919 + 17);
    Math.random = mulberry(seed ^ 0x5eed);
    let w = await boot(null, { seed });
    let ui: Record<string, any> = {};
    const done: Step[] = [], log: string[] = [];
    const res: RunResult = { found: new Map(), count: {}, seasons: 0, roundtrips: 0, errors: {} };
    const prof = PROFILES[arg('profile')];
    const weightOf = (k: string): number => (prof ? prof[k] ?? 0 : OPS[k].weight);
    const names = prof ? Object.keys(prof) : Object.keys(OPS).filter((k) => OPS[k].weight > 0);
    const total = names.reduce((a, k) => a + weightOf(k), 0);
    const gen = function* (): Generator<Step> {
        for (let s = 0; s < seasons; s++) {
            const n = 18 + Math.floor(main() * 14);
            for (let i = 0; i < n; i++) {
                let x = main() * total, k = names[0];
                for (const nm of names) { x -= weightOf(nm); if (x < 0) { k = nm; break; } }
                yield [k, Math.floor(main() * 2147483647)];
            }
            if (main() < 0.08) yield ['reload', 0];
            if (arg('profile') !== 'life') yield ['academyFinish', Math.floor(main() * 2147483647)];
            yield ['season', Math.floor(main() * 2147483647)];
            if (s % 4 === 3) yield ['reload', 0];
        }
    };
    const record = (sig: string, detail: string) => {
        if (!res.found.has(sig)) res.found.set(sig, { seed, sig, detail, steps: done.slice(), log: log.slice(-15) });
    };
    let t0 = Date.now.bind(Date); void t0;
    for (const step of (steps ?? gen())) {
        const [kind, sub] = step;
        done.push(step);
        const c = (res.count[kind] ??= { ok: 0, rej: 0, skip: 0, err: 0 });
        const notes: string[] = [];
        try {
            if (kind === 'reload') {
                const rt = await roundtrip(w); w = rt.w; ui = {}; res.roundtrips++;
                c.ok++;
                for (const [sig, d] of rt.vs) record(sig, d);
            } else {
                const before = w.S.gameTime.totalSeasonsElapsed;
                const r: R = await OPS[kind].run(makeCtx(w, sub, ui, (s) => notes.push(s)));
                c[r]++;
                if (r === 'rej' && notes.length) { const k = notes.join(';').replace(/\d+/g, '#').slice(0, 80); const why = ((c as any).why ??= {}); why[k] = (why[k] || 0) + 1; }
                const after = w.S.gameTime.totalSeasonsElapsed;
                if (kind === 'season' && r === 'ok') { res.seasons++; if (after !== before + 1) record('season:not+1', `${before} -> ${after}`); if (progress) process.stderr.write(`seed ${seed} season ${after} t=${process.uptime().toFixed(0)}s found=${res.found.size}\n`); }
                else if (after !== before) record(`season:changed-by-${kind}`, `${before} -> ${after}`);
            }
        } catch (e) {
            c.err++;
            const msg = (e as Error).message.slice(0, 140);
            const at = String((e as Error).stack).split('\n').find((l) => l.includes('assets/scripts'))?.trim().slice(-90) ?? '';
            const key = `${kind}:${msg.replace(/\d+/g, '#')}`;
            res.errors[key] ??= { seed, sig: 'throw:' + key, detail: `${msg} @ ${at}`, steps: done.slice(), n: 0 };
            res.errors[key].n++;
        }
        log.push(`${kind}#${sub} ${notes.join('；')}`);
        try { for (const [sig, d] of check(w)) record(sig, d); } catch (e) { record('check:throw', (e as Error).message); }
        await new Promise((r) => setImmediate(r));
        if (stopSig && (res.found.has(stopSig) || Object.values(res.errors).some((x) => x.sig === stopSig))) break;
    }
    return res;
}

async function reproduces(t: Trace, steps: Step[]): Promise<boolean> {
    const r = await execute(t.seed, steps, 0, t.sig);
    return r.found.has(t.sig) || Object.values(r.errors).some((x) => x.sig === t.sig);
}

export async function shrink(t: Trace, budgetMs: number): Promise<Trace> {
    let steps = t.steps.slice();
    const end = process.uptime() * 1000 + budgetMs;
    if (!(await reproduces(t, steps))) return { ...t, detail: t.detail + '（重跑無法重現）' };
    let n = 2;
    while (steps.length >= 2 && process.uptime() * 1000 < end) {
        const size = Math.ceil(steps.length / n);
        let cut = false;
        for (let i = 0; i < steps.length && process.uptime() * 1000 < end; i += size) {
            const cand = steps.slice(0, i).concat(steps.slice(i + size));
            if (cand.length && await reproduces(t, cand)) { steps = cand; n = Math.max(n - 1, 2); cut = true; break; }
        }
        if (!cut) { if (n >= steps.length) break; n = Math.min(n * 2, steps.length); }
        process.stderr.write(`shrink ${t.sig} len=${steps.length} n=${n}\n`);
    }
    const r = await execute(t.seed, steps, 0, t.sig);
    const hit = r.found.get(t.sig) ?? Object.values(r.errors).find((x) => x.sig === t.sig);
    return { ...t, steps, detail: hit?.detail ?? t.detail, log: hit?.log };
}

(async () => {
    const replay = arg('replay'), sh = arg('shrink');
    if (replay || sh) {
        const t: Trace = JSON.parse(fs.readFileSync(replay || sh, 'utf8'));
        if (sh) {
            const m = await shrink(t, Number(arg('budget', '480')) * 1000);
            fs.writeFileSync(sh.replace(/(\.min)?\.json$/, '.min.json'), JSON.stringify(m));
            out(`${m.sig} len=${m.steps.length} ${m.detail}`); out((m.log ?? []).join('\n'));
        } else {
            const r = await execute(t.seed, t.steps, 0, t.sig);
            const hit = r.found.get(t.sig) ?? Object.values(r.errors).find((x) => x.sig === t.sig);
            out(hit ? `重現：${t.sig}\n${hit.detail}\n` + (hit.log ?? []).join('\n') : `未重現：${t.sig}`);
            process.exitCode = hit ? 1 : 0;
        }
        process.exit(process.exitCode ?? 0);
    }
    const [a, b] = arg('seeds', '1').split('-').map(Number);
    const seasons = Number(arg('seasons', '40')), dir = arg('out');
    for (let seed = a; seed <= (b || a); seed++) {
        const t = process.uptime();
        for (const k of Object.keys(warnings)) delete warnings[k];
        const r = await execute(seed, null, seasons, undefined, process.argv.includes('--progress'));
        const o = { seed, seasons: r.seasons, roundtrips: r.roundtrips, secs: Math.round(process.uptime() - t), count: r.count, found: [...r.found.values()], errors: Object.values(r.errors), warnings: Object.entries(warnings).sort((x, y) => y[1] - x[1]).slice(0, 15) };
        if (dir) fs.writeFileSync(`${dir}/seed-${seed}.json`, JSON.stringify(o));
        out(JSON.stringify({ seed, seasons: r.seasons, secs: o.secs, found: [...r.found.keys()], errors: o.errors.map((e) => `${e.n}x ${e.sig}`) }));
    }
    process.exit(0);
})().catch((e) => { out('FATAL', e.stack); process.exit(2); });
