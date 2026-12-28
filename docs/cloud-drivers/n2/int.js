// 隨機中斷測試。cwd＝工作樹。環境：CUTS(200) SPLITS(60) SEED(20261227) YEARS(10) OUT LIMIT_S ONLY=id
const fs = require('fs'), path = require('path');
const WT = process.cwd(), OUT = process.env.OUT, YEARS = +(process.env.YEARS || 10), SEED = +(process.env.SEED || 20261227);
process.env.TEN_FY = '1'; process.env.RR_LIB = process.env.RR_LIB || path.join(__dirname, '../rerun/lib');
let clock = Date.UTC(2026, 11, 27);
const seeded = (a) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const real = { log: process.stdout.write.bind(process.stdout) };
const copyDisk = (d) => ({ a: new Map(d.a), ls: new Map(d.ls) });
function diskAt(journal, n, k) {
    const d = { a: new Map(), ls: new Map() };
    const put = (e, ops) => { for (const [key, v] of ops) v === null ? d[e.t].delete(key) : d[e.t].set(key, v); };
    for (let i = 0; i < n; i++) put(journal[i], journal[i].ops);
    if (k) put(journal[n], journal[n].ops.slice(0, k));
    return d;
}
let epoch = 0;
const pool = new Map(), intern = (v) => pool.get(v) ?? (pool.set(v, v), v);
async function makeGame(disk, resume, mark, journal) {
    const my = ++epoch;
    for (const k of Object.keys(require.cache)) if (k.startsWith(WT + '/assets') || k.startsWith(WT + '/tests')) delete require.cache[k];
    // 父模組的 children 會留住舊實例，清掉才放得掉記憶體
    for (const m of [module, ...Object.values(require.cache)]) if (m.children) m.children.length = 0;
    const W = require(WT + '/assets/scripts/core/world/CityStartOwners'); W.setWorldTableOnForTest(true);
    const live = () => my === epoch;
    const write = (t, ops) => { if (!live()) return; for (const [k, v] of ops) v === null ? disk[t].delete(k) : disk[t].set(k, v); if (journal) journal.push({ t, ops: ops.map(([k, v]) => [k, v === null ? null : intern(v)]) }); };
    const ls = require('cc').sys.localStorage;
    ls.getItem = (k) => disk.ls.has(k) ? disk.ls.get(k) : null;
    ls.setItem = (k, v) => write('ls', [[k, String(v)]]);
    ls.removeItem = (k) => { if (disk.ls.has(k)) write('ls', [[k, null]]); };
    const P = require(WT + '/assets/scripts/core/storage/MemoryStorageAdapter').MemoryStorageAdapter.prototype;
    P.get = async (k) => disk.a.has(k) ? JSON.parse(disk.a.get(k)) : null;
    P.set = async (k, v) => write('a', [[k, JSON.stringify(v)]]);
    P.delete = async (k) => { if (disk.a.has(k)) write('a', [[k, null]]); };
    // 一次 setIfMatches＝IndexedDB 的一個交易＝一個寫入點；多鍵切斷另外用 ops 前綴模擬
    P.setIfMatches = async (k, ok, entries) => { if (!ok(disk.a.has(k) ? JSON.parse(disk.a.get(k)) : null)) return false; write('a', entries.map(([x, y]) => [x, JSON.stringify(y)])); return true; };
    const D = require(WT + '/tests/zzIntDrv');
    const g = await D.makeGame({ seed: SEED, resume, mark: async (m) => { if (live()) await mark(m, g); },
        boot: async (s, session, data) => {
            await s.loadRewardConfig();
            const { AnnualRankingManager } = require(WT + '/assets/scripts/core/systems/annual_ranking/AnnualRankingManager');
            AnnualRankingManager.getInstance().setConfig(data('data/annual-ranking-config'));
            session.setRosterStore(s.rosterStore); session.setAutoSave(true); session.setGeneralTemplates(data('data/generals')); session.configureFamily(data('data/family-config'));
            if (resume) {
                const { LocalGachaService } = require(WT + '/assets/scripts/core/services/LocalGachaService');
                const { GachaWalletPort } = require(WT + '/assets/scripts/core/api/localserver/GachaWalletPort');
                const gacha = new LocalGachaService({ readPity: () => session.gachaPityBook, writePity: (b) => session.setGachaPityBook(b), readWallet: () => session.gachaWalletSave, writeWallet: (w) => session.setGachaWalletSave(w), revision: () => session.gachaRevision, enroll: () => undefined });
                s.bindWalletAuthority(new GachaWalletPort(gacha));
                if (!await session.load()) throw new Error('load() false');
            }
        } });
    if (resume) await g.ceremony();
    return g;
}
const strip = (o) => JSON.stringify(o, (k, v) => /^(savedAt|updatedAt|timestamp|lastSeen|ts|at)$|At$|AtMs$/.test(k) ? undefined : v);
function view(g) {
    const v = JSON.parse(strip(g.session.createSnapshot(new Date(0))));
    v._honor = g.session.honorWallSlice().honorWallRecords.map((r) => r.year);
    return v;
}
function diff(a, b, p = '', out = []) {
    if (out.length >= 40 || JSON.stringify(a) === JSON.stringify(b)) return out;
    if (a && b && typeof a === 'object' && typeof b === 'object') for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p ? p + '.' + k : k, out);
    else out.push(`${p}: ${String(JSON.stringify(a)).slice(0, 60)} -> ${String(JSON.stringify(b)).slice(0, 60)}`);
    return out;
}
const groups = (d) => [...new Set(d.map((x) => x.split(':')[0].split('.').slice(0, x.startsWith('resources') || x.startsWith('rewardMeta') ? 2 : 1).join('.')))].sort();
const season = (g) => ({ y: g.session.gameTime.currentYear, s: g.session.gameTime.currentSeason });
async function playTo(g, stopYear, skip) {
    let n = 0, stuck = null;
    while (g.session.gameTime.currentYear < stopYear && !stuck && n++ < stopYear * 4 + 8) { stuck = await g.playSeason(skip); skip = 0; }
    return stuck;
}
function invariants(g) {
    const snap = g.session.createSnapshot(new Date(0)), cur = g.session.gameTime.currentYear, bad = [];
    const keys = (snap.rewardMeta?.grants ?? []).map((x) => x.key);
    if (new Set(keys).size !== keys.length) bad.push('領獎鍵重複');
    const honor = g.session.honorWallSlice().honorWallRecords.map((r) => r.year);
    if (new Set(honor).size !== honor.length) bad.push('榮譽牆重複');
    for (let y = 1; y < cur; y++) { if (!honor.includes(y)) bad.push('榮譽牆缺Y' + y); if (!keys.some((k) => /year.?end/i.test(k) && new RegExp('(^|\\D)' + y + '(\\D|$)').test(k))) bad.push('歲末鍵缺Y' + y); }
    return { bad, yearKeys: keys.filter((k) => /year.?end/i.test(k)) };
}
async function main() {
    const t0 = performance.now();
    console.log = console.info = console.debug = console.warn = console.error = () => {};
    process.on('unhandledRejection', (e) => real.log('UNHANDLED ' + String(e && e.message).slice(0, 200) + '\n'));
    const R = OUT + '/ref.data';
    let journal = [], marks = [], info;
    if (!fs.existsSync(R)) {
    // ── 不中斷的參考局：記下每個寫入與每個動作交界 ──
    const disk = { a: new Map(), ls: new Map() };
    const ref = await makeGame(disk, false, async (m, g) => { marks.push({ ...m, idx: journal.length, view: strip(view(g)) }); }, journal);
    const refStuck = await playTo(ref, YEARS + 1, 0);
    const info = { refStuck, writes: journal.length, marks: marks.length, refSec: (performance.now() - t0) / 1000, byKey: {}, errors: ref.errors.slice(0, 5), refBad: invariants(ref) };
    for (const e of journal) { const k = e.t + ':' + e.ops.map((o) => o[0]).join('+'); info.byKey[k] = (info.byKey[k] || 0) + 1; }
    fs.writeFileSync(OUT + '/ref.json', JSON.stringify(info, null, 1));
    real.log(JSON.stringify(info) + '\n');
        const ids = new Map(), strs = [], id = (v) => { if (v === null) return -1; if (!ids.has(v)) { ids.set(v, strs.length); strs.push(v); } return ids.get(v); };
        const w = fs.openSync(R + '.tmp', 'w'), line = (o) => fs.writeSync(w, JSON.stringify(o) + '\n');
        const J = journal.map((e) => [e.t, e.ops.map(([k, v]) => [k, id(v)])]);
        for (const x of strs) line(['s', x]);
        for (const x of J) line(['j', x]);
        for (const x of marks) line(['m', x]);
        line(['i', info]); fs.closeSync(w); fs.renameSync(R + '.tmp', R);
        process.exit(3);
    }
    {
        const strs = [], fd = fs.openSync(R, 'r'), buf = Buffer.alloc(1 << 24); let rest = [];
        for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) {
            let from = 0, i;
            while ((i = buf.indexOf(10, from)) >= 0 && i < n) {
                rest.push(Buffer.from(buf.subarray(from, i))); const [t, x] = JSON.parse(Buffer.concat(rest).toString()); rest = []; from = i + 1;
                if (t === 's') strs.push(x); else if (t === 'j') journal.push({ t: x[0], ops: x[1].map(([k, v]) => [k, v < 0 ? null : strs[v]]) }); else if (t === 'm') marks.push(x); else info = x;
            }
            if (from < n) rest.push(Buffer.from(buf.subarray(from, n)));
        }
        fs.closeSync(fd);
    }
    // ── 抽中斷點：一半落在換季／守城／典禮階段 ──
    const markOf = (n) => { let i = 0; while (i + 1 < marks.length && marks[i + 1].idx < n) i++; return i; }; // 寫入 n（1 起算）落在 marks[i] 與 marks[i+1] 之間
    const first = marks[0].idx + 1, all = []; for (let n = first; n <= journal.length; n++) all.push(n);
    const rnd = seeded(SEED), shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const phase = (n) => marks[markOf(n)].name;
    const hot = shuffle(all.filter((n) => ['advance', 'rollover', 'ceremony'].includes(phase(n)))), cold = shuffle(all.filter((n) => !['advance', 'rollover', 'ceremony'].includes(phase(n))));
    const want = +(process.env.CUTS || 200), h = Math.min(hot.length, Math.floor(want / 2));
    const atom = [...hot.slice(0, h), ...cold.slice(0, want - h)].map((n) => ({ id: 'W' + n, n, k: 0 }));
    const multi = shuffle(all.filter((n) => journal[n - 1].ops.length > 1));
    const split = multi.slice(0, +(process.env.SPLITS || 60)).map((n) => { const k = 1 + Math.floor(rnd() * (journal[n - 1].ops.length - 1)); return { id: `S${n}.${k}`, n, k }; });
    // 兩類交錯跑，時間到也各有樣本
    let cuts = []; for (let i = 0; i < Math.max(atom.length, split.length * 4); i++) { if (atom[i]) cuts.push(atom[i]); if (i % 4 === 0 && split[i / 4]) cuts.push(split[i / 4]); }
    if (process.env.ONLY) cuts = process.env.ONLY.split(',').map((id) => { const m = /^([WS])(\d+)(?:\.(\d+))?$/.exec(id); return { id, n: +m[2], k: +(m[3] || 0) }; });
    info.multiOps = multi.length;
    const ctl = new Map(), recCache = new Map();
    const resumeRun = async (d, m, stopYear, useBlock, loaded) => {
        const g = loaded || await makeGame(d, true, async () => {});
        g.setMem(marks[m].mem);
        const at = season(g), skip = at.y === marks[m].y && at.s === marks[m].s ? useBlock : 0;
        const rec = view(g);
        const stuck = await playTo(g, stopYear ?? at.y + 1, skip);
        return { g, at, rec, stuck };
    };
    const recovered = async (m) => { if (!recCache.has(m)) recCache.set(m, await disk_(OUT + `/ctl/rec${m}.json`, async () => { const g = await makeGame(diskAt(journal, marks[m].idx), true, async () => {}); return { v: view(g), at: season(g) }; })()); return recCache.get(m); };
    const control = async (m, stopYear) => {
        const key = m + ':' + stopYear;
        if (!ctl.has(key)) ctl.set(key, await disk_(OUT + `/ctl/c${m}_${stopYear}.json`, async () => { const r = await resumeRun(diskAt(journal, marks[m].idx), m, stopYear, marks[m].block); return { v: view(r.g), inv: invariants(r.g), stuck: r.stuck }; })());
        return ctl.get(key);
    };
    // 磁碟內容（去掉時間戳、備份鍵、版本戳、裝置碼）相同＋起始區塊相同 → 續玩結果必然相同，重用
    const seen = new Map();
    const hashDisk = (d) => require('crypto').createHash('sha1').update(['a', 'ls'].map((t) => [...d[t].keys()].filter((k) => !/\.bak$|\.rev$|CLIENT_DEVICE_ID/.test(k)).sort().map((k) => k + '=' + String(d[t].get(k)).replace(/"(savedAt|updatedAt|timestamp|lastSeen|ts|at|\w+At|\w+AtMs)":("[^"]*"|\d+)/g, '')).join('\n')).join('|')).digest('hex');
    const C = OUT + '/cuts.jsonl', prev = fs.existsSync(C) ? fs.readFileSync(C, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    for (const r of prev) if (r.hk && !r.sameDiskAs) seen.set(r.hk, r);
    const had = new Set(prev.map((r) => r.id));
    let done = prev.length;
    const put = (r) => { fs.appendFileSync(C, JSON.stringify(r) + '\n'); done++; };
    fs.mkdirSync(OUT + '/ctl', { recursive: true });
    const disk_ = (file, make) => async () => { if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')); const v = await make(); fs.writeFileSync(file, JSON.stringify(v)); return v; };
    let mine = 0;
    for (const c of cuts) {
        if (had.has(c.id)) continue;
        if (mine >= 1 && process.memoryUsage().heapUsed > 4.5e9) process.exit(3);
        mine++;
        if (process.env.DEADLINE && (global.__RealDate || Date).now() / 1000 > +process.env.DEADLINE) break;
        const r = { id: c.id, n: c.n, k: c.k };
        try {
            // c.k>0：第 n 筆交易只落地前 k 鍵；否則第 n 筆寫完就關（＝第 n+1 筆沒落地）
            const b = markOf(c.n), a = marks[b + 1] ? b + 1 : b;
            r.phase = marks[b].name; r.y = marks[b].y; r.s = marks[b].s;
            r.keys = journal[c.n - 1].ops.map((o) => o[0]).join('+');
            const d = () => c.k ? diskAt(journal, c.n - 1, c.k) : diskAt(journal, c.n);
            const hk = b + ':' + hashDisk(d()); r.hk = hk;
            if (seen.has(hk)) { Object.assign(r, seen.get(hk), { id: c.id, n: c.n, k: c.k, keys: journal[c.n - 1].ops.map((o) => o[0]).join('+'), sameDiskAs: seen.get(hk).id }); put(r); continue; }
            const ra = await recovered(a), rb = await recovered(b);
            const probe = await makeGame(d(), true, async () => {}); // 之後到續玩結束前不可再開別的實例
            const rv = view(probe), at = season(probe);
            const same = (x) => JSON.stringify(x) === JSON.stringify(rv);
            r.state = same(ra.v) ? 'after' : same(rb.v) ? 'before' : 'mid';
            const use = r.state === 'after' ? a : b;
            const stopYear = at.y + 1;
            const run = await resumeRun(null, use, stopYear, marks[use].block, probe);
            const fv = view(run.g); r.stuck = run.stuck; r.inv = invariants(run.g).bad;
            const cu = await control(use, stopYear);
            let df = diff(cu.v, fv);
            if (df.length && use !== a) { const ca = await control(a, stopYear), d2 = diff(ca.v, fv); if (d2.length < df.length) { df = d2; r.vs = 'after'; } }
            r.ctlInv = cu.inv.bad; if (process.env.DUMP) fs.writeFileSync(OUT + '/dump_' + c.id + '.json', JSON.stringify({ rv, fv, cu: cu.v })); r.groups = groups(df); r.diff = df.slice(0, 8);
            if (r.state === 'mid') r.mid = groups(diff(rb.v, rv)).slice(0, 12);
            // 交界本身：記憶體有、讀檔後沒有的
            r.lost = groups(diff(JSON.parse(marks[b].view), rb.v));
            r.errs = run.g.errors.slice(0, 3);
            seen.set(hk, r);
        } catch (e) { r.crash = String(e.stack).slice(0, 700); }
        put(r);
        if (done % 10 === 1) real.log(`${done}/${cuts.length} heap=${(process.memoryUsage().heapUsed / 1e6).toFixed(0)}M ${((performance.now() - t0) / 1000).toFixed(0)}s ${r.id} ${r.phase} ${r.state} ${JSON.stringify(r.groups)} ${r.crash || ''}\n`);
    }
    real.log(`done ${done}/${cuts.length} multiOps=${multi.length} ${((performance.now() - t0) / 1000).toFixed(0)}s\n`); process.exit(0);
}
main().catch((e) => { real.log('FATAL ' + e.stack + '\n'); process.exit(2); });
